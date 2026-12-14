/**
 * The course planner page (course-planner/PLAN.md, step 4): the week grid (PlannerPage.html), with the rule engine
 * (Rules.gs) and the grid's view (PlannerView.gs) sent as JSON text. ?page=planner&check=1 serves the page check
 * (PlannerCheck.html) that ran first on the deployed page:
 *   1. the rule engine reaches the page, sent two ways (written into a script, and as escaped text), and gives the
 *      same results there as on the server;
 *   2. the email of a visitor who is not the owner reaches the script, and the planner editors list works.
 * Who may do what (Ben, 13 December 2026): anyone the deployment lets in (UW accounts) may view the planner; only the
 * account the script runs as, and the people on the Settings tab's [Planner editors] list, may change courses, each on
 * the sheets listed for them. The planning sheets themselves are shared by a link open to all of UW, so their sharing
 * list cannot say who should edit through the planner.
 * doGet in Code.gs serves the page at ?page=planner. getPlannerData returns the plan (PlanModel.gs). savePlannerFields
 * writes a section's # TAs and # Readers to its planning sheet (step 6, first part), and savePlannerMoves writes days and
 * times as the planner's cards move (step 6, second part). Removals and courses added in the planner are not written.
 */

/* The planner page for doGet's parameters: the grid, or with check=1 the page check. */
function plannerPage_(params) {
  const dept = settings_().department;
  if (params && params.check === '1') return plannerCheckPage_(dept);
  const tpl = HtmlService.createTemplateFromFile('PlannerPage');
  tpl.engineJson = plannerEngineJson_();
  tpl.viewJson = plannerViewJson_();
  return tpl.evaluate()
    .setTitle((dept ? dept + ' ' : '') + 'Course Planner')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* The page check, with the engine and a few made-up sections written into it. */
function plannerCheckPage_(dept) {
  const tpl = HtmlService.createTemplateFromFile('PlannerCheck');
  const sample = plannerSample_();
  tpl.engineSource = plannerEngineSource_();
  tpl.engineJson = plannerEngineJson_();
  tpl.sampleJson = cfSafeJsonForScript_(sample);
  tpl.expectedJson = cfSafeJsonForScript_(rules_().scheduleChecks(sample.sections, sample.settings));
  return tpl.evaluate()
    .setTitle((dept ? dept + ' ' : '') + 'Course Planner Check')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* The engine as JavaScript source, for a <script> block: "(function planRules_() {...})". */
function plannerEngineSource_() {
  return '(' + planRules_.toString() + ')';
}

/*
 * The engine as JSON text, for a <script type="application/json"> block. Every "/" is written as /, so the text
 * has no "//" for Google's comment stripping to cut; "<", ">" and "&" are escaped as for any data in a page.
 */
function plannerEngineJson_() {
  return cfSafeJsonForScript_(planRules_.toString()).replace(/\//g, '\\u002f');
}

/* The grid's view (PlannerView.gs) as JSON text, written the same way. */
function plannerViewJson_() {
  return cfSafeJsonForScript_(planView_.toString()).replace(/\//g, '\\u002f');
}

/*
 * Made-up sections that break P1 (a 50-minute class at 9:00), P2 (300 seats on M/W), O1 and O4 (two 200-level
 * courses of different prefixes in one room at once) and O5 (one instructor teaching two sections at once).
 */
function plannerSample_() {
  const mwf = ['X', '', 'X', '', 'X'], mw = ['X', '', 'X', '', ''], tth = ['', 'X', '', 'X', ''];
  const sec = function(id, prefix, number, days, start, end, seats, room, instructor) {
    return { id: id, quarter: 'AU', year: 2027, prefix: prefix, number: String(number), fullName: prefix + ' ' + number,
      days: days, start: start, end: end, joint: '', seats: seats, exempt: false, room: room, rooms: [room],
      roomRequested: false, instructor: instructor };
  };
  return {
    sections: [
      sec('s1', 'ARCHY', 205, mwf, 540, 590, 60, 'DEN 256', 'Instructor A'),
      sec('s2', 'ARCHY', 269, mw, 600, 680, 300, 'KNE 120', 'Instructor B'),
      sec('s3', 'ANTH', 215, mwf, 510, 560, 40, 'DEN 256', 'Instructor C'),
      sec('s4', 'ARCHY', 469, tth, 600, 680, 25, 'DEN 403', 'Instructor D'),
      sec('s5', 'ARCHY', 482, tth, 630, 680, 25, 'DEN 213', 'Instructor D')
    ],
    settings: { options: [['ARCHY 469', 'ASCI', true, false]] }
  };
}

/*
 * Who is asking: the email the script sees, and the planning sheets that email may change. The account the script runs
 * as may change every planning sheet; anyone else, the sheets listed for their email under [Planner editors] on the
 * Settings tab (All, or no prefix, means every sheet). A blank email (the visitor's address hidden) may change nothing.
 * Prefixes on the list that name no planning sheet are ignored.
 */
function plannerAccess_() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const runsAs = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  const out = { email: email, isScriptUser: !!email && email === runsAs, sheets: [], editor: false };
  if (!email) return out;
  const s = settings_();
  const labels = planningSources_(SpreadsheetApp.getActiveSpreadsheet()).sheets.map(function(x) { return x.label; });
  let wanted = [];
  if (out.isScriptUser) wanted = labels;
  (s.plannerEditors || []).forEach(function(row) {
    if (row.email !== email) return;
    wanted = wanted.concat(row.sheets.length ? row.sheets.map(function(p) { return canonicalPrefix_(p, s.prefixes); }) : labels);
  });
  out.sheets = labels.filter(function(l) { return wanted.indexOf(l) > -1; });
  out.editor = out.sheets.length > 0;
  return out;
}

/*
 * Called by the planner page, with { prefix, year } from its address (both optional; buildPlan_ checks them). Returns
 * who the script sees and the sheets they may change, the plan (PlanModel.gs) for every visitor, and how long it took.
 * It never returns sheet IDs or anyone else's address. When the plan cannot be read, the reply says so in plain words
 * and the reason goes to the script's executions log, for the owner.
 */
function getPlannerData(request) {
  const started = Date.now();
  const access = plannerAccess_();
  const out = { access: access, plan: null, error: '', ms: 0 };
  try {
    out.plan = buildPlan_(SpreadsheetApp.getActiveSpreadsheet(), request && typeof request === 'object' ? request : {}, access);
  } catch (e) {
    Logger.log('Planner: the plan was not read: ' + (e && e.stack ? e.stack : e));
    out.error = 'The plan could not be read. The script owner can see why in the script\u2019s executions log.';
  }
  out.ms = Date.now() - started;
  return out;
}

// ---------- Writing to the planning sheets (step 6, first part) ----------

/* The planning-sheet fields the planner may change, with their headings: # TAs and # Readers first (Ben, 14 December
   2026). Each is blank or a whole number of 0 or more, as the planning sheets' entry rules allow (PlanningRules.gs). */
const PLANNER_FIELDS_ = { tas: '# TAs', readers: '# Readers' };

/* The forecast spreadsheet's tab that records every change made through the planner, with the email of the person who
   made it. The script runs as its owner, so a planning sheet's version history shows every such change as the owner's. */
const PLANNER_LOG_TAB_ = 'Planner changes';
const PLANNER_LOG_HEADINGS_ = ['When', 'Who', 'Sheet', 'Tab', 'Row', 'Course', 'Field', 'Was', 'Now'];

/* The end of a message that asks for a reload, when the page's row numbers or its picture of a row are out of date. */
const PLANNER_RELOAD_ = ' Reload the page to read the planning sheet again. A reload loses what the planner has not saved: courses added or removed in it, and this change.';

/* Adds rows to PLANNER_LOG_TAB_, making the tab with its headings first if it is missing: each row is [sheet, tab, row,
   course, field, was, now], logged with the time and email. Text that would start a formula is written as text. Returns
   '' or, when the log could not be written, a sentence for the reply; the reason goes to the executions log. */
function plannerLog_(ss, email, rows) {
  try {
    const log = ss.getSheetByName(PLANNER_LOG_TAB_) || ss.insertSheet(PLANNER_LOG_TAB_);
    if (log.getLastRow() === 0) log.appendRow(PLANNER_LOG_HEADINGS_);
    rows.forEach(function(r) { log.appendRow([new Date(), email].concat(r.map(cfSanitizeCell_))); });
    return '';
  } catch (e) {
    Logger.log('Planner: a change was saved but not recorded on ' + PLANNER_LOG_TAB_ + ': ' + (e && e.stack ? e.stack : e));
    return ' It was not recorded on the ' + PLANNER_LOG_TAB_ + ' tab; the script owner can see why in the executions log.';
  }
}

/* What the planner compares before it writes: a row's course (quarter, prefix, number, section, read as PlanModel.gs
   reads them) and its # TAs and # Readers, from the cells as the sheet shows them. */
function plannerRowFacts_(shown) {
  const C = PLAN_COLS_;
  const cell = function(k) { return String(shown[k] == null ? '' : shown[k]); };
  return {
    quarter: cell(C.quarter).trim().toUpperCase(), prefix: cell(C.prefix).replace(/\s+/g, ' ').trim(),
    number: cell(C.course).replace(/\.0$/, '').trim(), section: cell(C.section).trim(),
    tas: cell(C.tas).trim(), readers: cell(C.readers).trim()
  };
}

/* "2 TAs", "1 reader", "no readers": a field's value in a sentence. */
function plannerCountText_(field, text) {
  const one = field === 'tas' ? 'TA' : 'reader';
  if (text === '') return 'no ' + one + 's';
  return text + ' ' + one + (text === '1' ? '' : 's');
}

/**
 * Called by the planner page to change # TAs or # Readers of one row of a planning sheet. request: { sheet (a planning
 * sheet's label, such as ARCHY), tab (one of the Dashboard's academic years, such as 2027-28), row (2 or more), expect:
 * { quarter, prefix, number, section, tas, readers } (the row as the page read it), values: { tas, readers } (one or
 * both: blank, or a whole number of 0 or more) }. The sheet is found by its label; the page never sends an ID.
 * It refuses unless plannerAccess_ lets the signed-in email change that sheet, and refuses a row past the end of the tab
 * or with no prefix, number or title. Holding the script lock, it reads the row again and writes only if the row still
 * names the same course and still has the # TAs and # Readers the page read: row numbers change when rows are added or
 * deleted, so this check stops a write to the wrong course. Otherwise it writes nothing (conflict). When only the numbers
 * differ (sameCourse), the reply has them, so the page can take them and save again without a reload, which would lose
 * what the page has not saved. Each change is recorded on PLANNER_LOG_TAB_.
 * Returns { ok, conflict, sameCourse, message, row: null or { tas, readers, sheetRow } }, with no sheet ID or Google
 * error text; those go to the executions log.
 */
function savePlannerFields(request) {
  const refuse = function(message) { return { ok: false, conflict: false, sameCourse: false, message: message, row: null }; };
  const q = request && typeof request === 'object' ? request : {};
  const access = plannerAccess_();
  if (!access.email) return refuse('The planner cannot see which account you are signed in with, so it saved nothing.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = planningSources_(ss);
  const label = typeof q.sheet === 'string' ? q.sheet : '';
  const source = src.sheets.filter(function(x) { return x.label === label; })[0];
  if (!source) return refuse('No planning sheet has that name, so nothing was saved.');
  if (access.sheets.indexOf(label) === -1) {
    return refuse('You can view this plan but not change it. To change ' + label + ' courses, your email must be on the Planner editors list on the forecast spreadsheet\u2019s Settings tab.');
  }
  const tab = typeof q.tab === 'string' ? q.tab : '';
  if (src.years.indexOf(tab) === -1) return refuse('The planner changes only the tabs of the academic years on the Dashboard, so nothing was saved.');
  const row = q.row;
  if (typeof row !== 'number' || row !== Math.floor(row) || row < 2) return refuse('That is not a course row, so nothing was saved.');
  const values = q.values && typeof q.values === 'object' ? q.values : {};
  const fields = Object.keys(values);
  if (!fields.length) return refuse('There was nothing to save.');
  const wanted = {};
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (!Object.prototype.hasOwnProperty.call(PLANNER_FIELDS_, f)) return refuse('The planner cannot change that field yet, so nothing was saved.');
    const v = values[f];
    const text = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : null;
    if (text === null || !(text === '' || /^\d{1,3}$/.test(text))) return refuse(PLANNER_FIELDS_[f] + ' must be blank or a whole number such as 2, so nothing was saved.');
    wanted[f] = text === '' ? '' : Number(text);
  }
  const expect = q.expect && typeof q.expect === 'object' ? q.expect : null;
  if (!expect) return refuse('The page did not say which course it read, so nothing was saved.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return refuse('Another change is being saved. Try again in a moment.');
  try {
    const sheet = SpreadsheetApp.openById(source.id).getSheetByName(tab);
    if (!sheet) return refuse('The ' + label + ' planning sheet has no tab named ' + tab + ', so nothing was saved.');
    const width = Math.max(PLAN_WIDTH_ + 1, sheet.getLastColumn());
    const headings = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    if (!hasReadersColumn_(headings)) return refuse(noReadersColumnMessage_(label, tab) + ' Nothing was saved.');
    const reload = PLANNER_RELOAD_;
    if (row > sheet.getLastRow()) return refuse('Row ' + row + ' is past the end of the ' + tab + ' tab, so rows have been deleted since the planner read it. Nothing was saved.' + reload);
    const rowNow = function() {
      const shown = sheet.getRange(row, 1, 1, width).getDisplayValues()[0];
      const facts = plannerRowFacts_(shown);
      return { shown: shown, facts: facts, reply: { tas: facts.tas, readers: facts.readers, sheetRow: planSheetRow_(headings, shown) } };
    };
    const before = rowNow();
    const now = before.facts;
    // A row with no prefix, number or title is not a course row (PlanModel.gs skips it), whatever the page expected.
    if (!now.prefix && !now.number && !String(before.shown[PLAN_COLS_.title] == null ? '' : before.shown[PLAN_COLS_.title]).trim()) {
      return refuse('Row ' + row + ' of the ' + tab + ' tab is not a course row, so nothing was saved.' + reload);
    }
    const expected = function(k) { return String(expect[k] == null ? '' : expect[k]).trim(); };
    const named = function(x) { return [x('prefix'), x('number'), x('section')].filter(String).join(' '); };
    const course = named(function(k) { return now[k]; });
    if (!['quarter', 'prefix', 'number', 'section'].every(function(k) { return now[k] === expected(k); })) {
      return { ok: false, conflict: true, sameCourse: false, row: null,
        message: 'Row ' + row + ' of the ' + tab + ' tab now has ' + now.quarter + ' ' + course + ', where the planner read ' + expected('quarter') + ' ' + named(expected) +
          ': rows have been added or deleted since. Nothing was saved.' + reload };
    }
    if (!['tas', 'readers'].every(function(k) { return now[k] === expected(k); })) {
      return { ok: false, conflict: true, sameCourse: true, row: before.reply,
        message: 'The planning sheet\u2019s numbers for ' + course + ' changed since the planner read them: it now has ' + plannerCountText_('tas', now.tas) +
          ' and ' + plannerCountText_('readers', now.readers) + '. Nothing was saved. The planner now has those numbers; save again to replace them with yours.' };
    }
    // # TAs and # Readers are next to each other: both go in one write.
    const C = PLAN_COLS_;
    if (fields.length === 2) sheet.getRange(row, C.tas + 1, 1, 2).setValues([[wanted.tas, wanted.readers]]);
    else sheet.getRange(row, C[fields[0]] + 1).setValue(wanted[fields[0]]);
    SpreadsheetApp.flush();
    const after = rowNow();
    const logCourse = courseLabel_(after.shown);
    const said = fields.map(function(f) { return plannerCountText_(f, after.facts[f]); }).join(' and ');
    const message = 'Saved to the ' + label + ' planning sheet: ' + [after.facts.prefix, after.facts.number, after.facts.section].filter(String).join(' ') + ' now has ' + said + '.' +
      plannerLog_(ss, access.email, fields.map(function(f) { return [label, tab, row, logCourse, PLANNER_FIELDS_[f], before.facts[f], after.facts[f]]; }));
    return { ok: true, conflict: false, sameCourse: true, message: message, row: after.reply };
  } catch (e) {
    Logger.log('Planner: a change was not saved: ' + (e && e.stack ? e.stack : e));
    return refuse('The change could not be saved. The script owner can see why in the script\u2019s executions log.');
  } finally {
    lock.releaseLock();
  }
}

// ---------- Moves, written to the planning sheets as they are made (step 6, second part) ----------

/* The most rows one save may change: a card and its partners, and any other moves made while a save was on its way. */
const PLANNER_MOVE_ROWS_ = 40;

/* 9:30 AM: minutes after midnight on a 12-hour clock, for messages and the log. */
function plannerClock_(mins) {
  const h = Math.floor(mins / 60);
  return ((h % 12) || 12) + ':' + String(mins % 60).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
}

/* Which of Monday to Friday a list of day cells marks with X (any case): [true, false, ...]. */
function plannerXDays_(days) {
  return [0, 1, 2, 3, 4].map(function(i) { return String((days || [])[i] == null ? '' : days[i]).trim().toUpperCase() === 'X'; });
}

/* A row's days and times as the planner reads them (PlanModel.gs): the five day cells as the sheet shows them, the start
   and end in minutes (null for a blank, TBD or text), and the start and end cells as shown. values and shown are the
   row's getValues and getDisplayValues. */
function plannerRowSlot_(values, shown) {
  const C = PLAN_COLS_;
  const text = function(k) { return String(shown[k] == null ? '' : shown[k]).trim(); };
  const minutes = function(k) { const m = getMinutesFromMidnight_(values[k]); return typeof m === 'number' && isFinite(m) ? m : null; };
  return { days: [C.mon, C.tue, C.wed, C.thu, C.fri].map(text), start: minutes(C.start), end: minutes(C.end), startText: text(C.start), endText: text(C.end) };
}

/* A slot in words, for messages and the log: "T/Th 9:30 AM to 10:50 AM", "no days or times", "M/W, no times",
   "no days, start TBD, end blank", with any other mark after it: "T/Th 9:30 AM to 10:50 AM; quiz section F". */
function plannerSlotText_(slot) {
  const names = ['M', 'T', 'W', 'Th', 'F'];
  const on = [0, 1, 2, 3, 4].filter(function(i) { return slot.days[i].toUpperCase() === 'X'; });
  const marks = [0, 1, 2, 3, 4].filter(function(i) { return slot.days[i] !== '' && slot.days[i].toUpperCase() !== 'X'; });
  const days = on.map(function(i) { return names[i]; }).join('/');
  const one = function(k) { return slot[k] !== null ? plannerClock_(slot[k]) : slot[k + 'Text'] || 'blank'; };
  const times = slot.start !== null && slot.end !== null ? plannerClock_(slot.start) + ' to ' + plannerClock_(slot.end)
    : slot.start !== null || slot.end !== null || slot.startText || slot.endText ? 'start ' + one('start') + ', end ' + one('end') : '';
  const out = days && times ? days + ' ' + times : days ? days + ', no times' : times ? 'no days, ' + times : 'no days or times';
  return out + (marks.length ? '; ' + marks.map(function(i) {
    return (slot.days[i].toUpperCase() === 'Q' ? 'quiz section ' : '"' + slot.days[i] + '" on ') + names[i];
  }).join(', ') : '');
}

/* A time the page sent: null for none (blank, null or left out), else whole minutes in [low, high]; undefined when it
   is neither. */
function plannerTimeIn_(x, low, high) {
  if (x === '' || x === null || x === undefined) return null;
  return typeof x === 'number' && x === Math.floor(x) && x >= low && x <= high ? x : undefined;
}

/**
 * Called by the planner page to write the days and times of one or more planning-sheet rows: a moved card and the
 * partners that moved with it, or a card sent back to the tray, or the moves Undo and Redo make. request: { rows: [{
 * sheet (a planning sheet's label), tab (one of the Dashboard's years), row (2 or more), days (five cells; X marks a
 * meeting day), start, end (minutes after midnight, or blank or TBD for none), expect: { quarter, prefix, number,
 * section, days, start, end } (the row as the page last knew it) }] }. A time is blank, TBD (the end only beside a TBD
 * start), or from 7:00 AM to 10:00 PM with the end after the start, as the planning sheets' entry rules allow
 * (PlanningRules.gs); so Undo can put back a row that had days and no times, or TBD. A time cell is written only when
 * its minutes change: a TBD cell the page asks to leave blank stays TBD.
 * Every row is checked before any is written: plannerAccess_ must let the signed-in email change its sheet, and,
 * under the script lock, the row must still name the course and have the days (X or not) and times the page expects.
 * Otherwise nothing is written: another course in a row means rows were added or deleted, so the page must reload
 * (stale); other days or times come back (sameCourse), so the page can show the sheet as it is. A day cell changes only
 * between X and blank: a cell with Q (a quiz section) or other text is left alone, and a row that would need X there is
 * refused, as is a row with a formula in a cell it would change, or a time cell with text other than TBD. Times are
 * written as fractions of a day, with a time format on a cell that has none. The rows are read back; if any differs
 * from what was asked, every changed cell is put back. Each written row is recorded on PLANNER_LOG_TAB_ as "Days and
 * times". Returns { ok, conflict, sameCourse, stale, busy, message, rows: null or [{ days, start, end }] (each row as the
 * sheet has it now, in the order sent) }, with no sheet ID or Google error text; those go to the executions log.
 * The rules are not run again here: a plan may break them while it is a draft, so they could not stop a save.
 */
function savePlannerMoves(request) {
  const refuse = function(message, more) {
    return Object.assign({ ok: false, conflict: false, sameCourse: false, stale: false, busy: false, message: message, rows: null }, more || {});
  };
  const q = request && typeof request === 'object' ? request : {};
  const access = plannerAccess_();
  if (!access.email) return refuse('The planner cannot see which account you are signed in with, so it saved nothing.');
  const list = Array.isArray(q.rows) ? q.rows : [];
  if (!list.length) return refuse('There was nothing to save.');
  if (list.length > PLANNER_MOVE_ROWS_) return refuse('One save can change at most ' + PLANNER_MOVE_ROWS_ + ' rows, so nothing was saved.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = planningSources_(ss);
  const asks = [], seen = {};
  for (let i = 0; i < list.length; i++) {
    const x = list[i] && typeof list[i] === 'object' ? list[i] : {};
    const label = typeof x.sheet === 'string' ? x.sheet : '';
    const source = src.sheets.filter(function(s) { return s.label === label; })[0];
    if (!source) return refuse('No planning sheet has that name, so nothing was saved.');
    if (access.sheets.indexOf(label) === -1) {
      return refuse('You can view this plan but not change it. To change ' + label + ' courses, your email must be on the Planner editors list on the forecast spreadsheet\u2019s Settings tab.');
    }
    const tab = typeof x.tab === 'string' ? x.tab : '';
    if (src.years.indexOf(tab) === -1) return refuse('The planner changes only the tabs of the academic years on the Dashboard, so nothing was saved.');
    const row = x.row;
    if (typeof row !== 'number' || row !== Math.floor(row) || row < 2) return refuse('That is not a course row, so nothing was saved.');
    if (seen[label + '|' + tab + '!' + row]) return refuse('The page sent one row twice, so nothing was saved.');
    seen[label + '|' + tab + '!' + row] = true;
    const fiveText = function(d) { return Array.isArray(d) && d.length === 5 && d.every(function(t) { return typeof t === 'string'; }); };
    const want = { x: fiveText(x.days) ? plannerXDays_(x.days) : null, startTbd: isTbd_(x.start), endTbd: isTbd_(x.end) };
    want.start = want.startTbd ? null : plannerTimeIn_(x.start, 420, 1320);
    want.end = want.endTbd ? null : plannerTimeIn_(x.end, 420, 1320);
    if (!want.x) return refuse('The page sent days the planner cannot save, so nothing was saved.');
    if (want.start === undefined || want.end === undefined || (want.endTbd && !want.startTbd) || (want.start !== null && want.end !== null && want.end <= want.start)) {
      return refuse('A start or end time must be blank, TBD (the end only when the start is TBD), or from 7:00 AM to 10:00 PM with the end after the start, as the planning sheets\u2019 entry rules require, so nothing was saved.');
    }
    const e = x.expect && typeof x.expect === 'object' ? x.expect : null;
    const had = e && { x: fiveText(e.days) ? plannerXDays_(e.days) : null, start: plannerTimeIn_(e.start, 0, 1439), end: plannerTimeIn_(e.end, 0, 1439) };
    if (!had || !had.x || had.start === undefined || had.end === undefined) return refuse('The page did not say which course it read, so nothing was saved.');
    asks.push({ label: label, id: source.id, tab: tab, row: row, expect: e, want: want, had: had });
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return refuse('Another change is being saved. Try again in a moment.', { busy: true });
  const C = PLAN_COLS_;
  const written = [];
  try {
    // Read every row, and write none until all are as the page last knew them.
    const files = {}, tabs = {};
    const named = function(x) { return [x('prefix'), x('number'), x('section')].filter(String).join(' '); };
    for (let i = 0; i < asks.length; i++) {
      const a = asks[i];
      const key = a.label + '|' + a.tab;
      if (!tabs[key]) {
        const file = files[a.label] || (files[a.label] = SpreadsheetApp.openById(a.id));
        const sheet = file.getSheetByName(a.tab);
        if (!sheet) return refuse('The ' + a.label + ' planning sheet has no tab named ' + a.tab + ', so nothing was saved.');
        const width = Math.max(PLAN_WIDTH_ + 1, sheet.getLastColumn());
        const headings = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
        if (!hasReadersColumn_(headings)) return refuse(noReadersColumnMessage_(a.label, a.tab) + ' Nothing was saved.');
        tabs[key] = { sheet: sheet, width: width, headings: headings, last: sheet.getLastRow() };
      }
      const t = a.t = tabs[key];
      if (a.row > t.last) {
        return refuse('Row ' + a.row + ' is past the end of the ' + a.tab + ' tab of the ' + a.label + ' planning sheet, so rows have been deleted since the planner read it. Nothing was saved.' + PLANNER_RELOAD_, { stale: true });
      }
      const range = t.sheet.getRange(a.row, 1, 1, t.width);
      a.values = range.getValues()[0];
      a.shown = range.getDisplayValues()[0];
      const now = plannerRowFacts_(a.shown);
      if (!now.prefix && !now.number && !String(a.shown[C.title] == null ? '' : a.shown[C.title]).trim()) {
        return refuse('Row ' + a.row + ' of the ' + a.tab + ' tab of the ' + a.label + ' planning sheet is not a course row, so nothing was saved.' + PLANNER_RELOAD_, { stale: true });
      }
      const expected = function(k) { return String(a.expect[k] == null ? '' : a.expect[k]).trim(); };
      if (!['quarter', 'prefix', 'number', 'section'].every(function(k) { return now[k] === expected(k); })) {
        return refuse('Row ' + a.row + ' of the ' + a.tab + ' tab of the ' + a.label + ' planning sheet now has ' + now.quarter + ' ' + named(function(k) { return now[k]; }) +
          ', where the planner read ' + expected('quarter') + ' ' + named(expected) + ': rows have been added or deleted since. Nothing was saved.' + PLANNER_RELOAD_, { conflict: true, stale: true });
      }
      a.course = named(function(k) { return now[k]; });
      a.slot = plannerRowSlot_(a.values, a.shown);
    }
    const sheetNow = function(slot) { return { days: slot.days.slice(), start: slot.start, end: slot.end }; };
    const moved = asks.filter(function(a) {
      return plannerXDays_(a.slot.days).join() !== a.had.x.join() || a.slot.start !== a.had.start || a.slot.end !== a.had.end;
    });
    if (moved.length) {
      return refuse('The planning sheet\u2019s days and times for ' + moved.map(function(a) { return a.course; }).join(' and ') + ' changed since the planner read them: it now has ' +
        moved.map(function(a) { return plannerSlotText_(a.slot); }).join(' and ') + '. Nothing was saved. The planner now shows what the planning sheet has; make the move again if you still want it.',
        { conflict: true, sameCourse: true, rows: asks.map(function(a) { return sheetNow(a.slot); }) });
    }
    // The cells each row needs changed, in the order they are written: days, then the start, then the end, which the
    // end time's entry rule compares with the start.
    const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    for (let i = 0; i < asks.length; i++) {
      const a = asks[i];
      const formulas = a.t.sheet.getRange(a.row, C.mon + 1, 1, 7).getFormulas()[0];
      const formats = a.t.sheet.getRange(a.row, C.start + 1, 1, 2).getNumberFormats()[0];
      const cells = [];
      const unsaved = function(why) {
        return refuse(a.course + ' has ' + why + ' on the planning sheet, so the planner cannot save its move. Nothing was saved.',
          { rows: asks.map(function(b) { return sheetNow(b.slot); }) });
      };
      for (let d = 0; d < 5; d++) {
        const text = a.slot.days[d], isX = text.toUpperCase() === 'X';
        if (a.want.x[d] === isX) continue;
        if (a.want.x[d] && text !== '') return unsaved(text.toUpperCase() === 'Q' ? 'its quiz section (Q) on ' + names[d] : '"' + text + '" in its ' + names[d] + ' cell');
        cells.push({ col: C.mon + d + 1, value: a.want.x[d] ? 'X' : '', name: names[d] });
      }
      [['start', 'start time'], ['end', 'end time']].forEach(function(f) {
        if (a.want[f[0]] === a.slot[f[0]]) return;
        const shown = a.slot[f[0] + 'Text'];
        if (a.slot[f[0]] === null && shown !== '' && shown.toUpperCase() !== 'TBD') cells.push({ bad: '"' + shown + '" in its ' + f[1] + ' cell' });
        const k = C[f[0]];
        cells.push({ col: k + 1, value: a.want[f[0]] === null ? (a.want[f[0] + 'Tbd'] ? 'TBD' : '') : a.want[f[0]] / 1440, name: f[1], format: formats[k - C.start], key: f[0] });
      });
      const bad = cells.filter(function(c) { return c.bad; })[0];
      if (bad) return unsaved(bad.bad);
      const formula = cells.filter(function(c) { return formulas[c.col - 1 - C.mon]; })[0];
      if (formula) return unsaved('a formula in its ' + formula.name + ' cell');
      // What each cell has now, to put back if the save does not go through: a time read as a date goes back as a
      // fraction of a day, which keeps its seconds.
      cells.forEach(function(c) {
        const v = a.values[c.col - 1];
        c.old = v && typeof v.getTime === 'function' ? (v.getHours() * 3600 + v.getMinutes() * 60 + v.getSeconds()) / 86400 : v;
      });
      a.cells = cells;
    }
    const changing = asks.filter(function(a) { return a.cells.length; });
    if (!changing.length) {
      return { ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Nothing to save: the planning sheet already has these days and times.',
        rows: asks.map(function(a) { return sheetNow(a.slot); }) };
    }
    const reread = function(a) {
      const range = a.t.sheet.getRange(a.row, 1, 1, a.t.width);
      return plannerRowSlot_(range.getValues()[0], range.getDisplayValues()[0]);
    };
    let problem = '';
    try {
      changing.forEach(function(a) {
        const done = { a: a, cells: [] };
        written.push(done);
        a.cells.forEach(function(c) {
          const cell = a.t.sheet.getRange(a.row, c.col);
          done.cells.push(c);
          if (typeof c.value === 'number' && !/h/i.test(String(c.format || ''))) { cell.setNumberFormat('h:mm am/pm'); c.formatSet = true; }
          cell.setValue(c.value);
        });
      });
      SpreadsheetApp.flush();
      changing.forEach(function(a) {
        const after = a.after = reread(a);
        const marksKept = [0, 1, 2, 3, 4].every(function(d) {
          const was = a.slot.days[d];
          return was === '' || was.toUpperCase() === 'X' || after.days[d] === was;
        });
        const textKept = a.cells.every(function(c) { return !c.key || typeof c.value === 'number' || after[c.key + 'Text'].toUpperCase() === c.value; });
        if (!problem && (plannerXDays_(after.days).join() !== a.want.x.join() || after.start !== a.want.start || after.end !== a.want.end || !marksKept || !textKept)) {
          problem = a.course + ' reads back as ' + plannerSlotText_(after);
        }
      });
    } catch (e) {
      problem = String(e && e.stack ? e.stack : e);
    }
    if (problem) {
      Logger.log('Planner: a move was not saved, so the cells were put back: ' + problem);
      let back = false;
      try {
        // In the order written, so the start goes back before the end.
        written.forEach(function(w) {
          w.cells.forEach(function(c) {
            const cell = w.a.t.sheet.getRange(w.a.row, c.col);
            if (c.formatSet) cell.setNumberFormat(c.format);
            cell.setValue(c.old);
          });
        });
        SpreadsheetApp.flush();
        back = written.every(function(w) {
          const now = reread(w.a);
          return now.days.join() === w.a.slot.days.join() && now.start === w.a.slot.start && now.end === w.a.slot.end;
        });
      } catch (e) {
        Logger.log('Planner: the cells were not all put back: ' + (e && e.stack ? e.stack : e));
      }
      if (!back) {
        const rows = written.map(function(w) { return 'row ' + w.a.row + ' of the ' + w.a.tab + ' tab of the ' + w.a.label + ' planning sheet (' + w.a.course + ')'; });
        return refuse('The move could not be saved, and the planner could not put every cell back as it was. Check the days and times in ' + rows.join(' and ') +
          ': they should be ' + written.map(function(w) { return plannerSlotText_(w.a.slot); }).join(' and ') + '. The script owner can see why in the script\u2019s executions log.' + PLANNER_RELOAD_, { stale: true });
      }
      return refuse('The move could not be saved, so the planning sheet was left as it was. The script owner can see why in the script\u2019s executions log.',
        { rows: asks.map(function(a) { return sheetNow(a.slot); }) });
    }
    const labels = changing.map(function(a) { return a.label; }).filter(function(l, i, all) { return all.indexOf(l) === i; });
    const said = changing.map(function(a) {
      return a.course + (plannerXDays_(a.after.days).some(Boolean) ? ' now meets ' : ' now has ') + plannerSlotText_(a.after);
    });
    const message = 'Saved to the ' + labels.join(' and ') + ' planning sheet' + (labels.length > 1 ? 's' : '') + ': ' + said.join('; ') + '.' +
      plannerLog_(ss, access.email, changing.map(function(a) {
        return [a.label, a.tab, a.row, courseLabel_(a.shown), 'Days and times', plannerSlotText_(a.slot), plannerSlotText_(a.after)];
      }));
    return { ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: message,
      rows: asks.map(function(a) { return sheetNow(a.after || a.slot); }) };
  } catch (e) {
    Logger.log('Planner: a move was not saved: ' + (e && e.stack ? e.stack : e));
    return refuse('The move could not be saved. The script owner can see why in the script\u2019s executions log.', { stale: written.length > 0 });
  } finally {
    lock.releaseLock();
  }
}
