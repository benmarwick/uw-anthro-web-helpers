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
 * times as the planner's cards move (step 6, second part), and savePlannerRow clears a removed section's row, writes it
 * back, or adds a row for a new course (step 6, third part).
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
 * who the script sees and the sheets they may change, the plan (PlanModel.gs) for every visitor, the plan year's
 * dismissed notes (plannerDismissals_), the focus sheet's Ready mark (plannerReadyFor_), and how long it took. It never
 * returns sheet IDs. The only other people's addresses it returns are those of whoever dismissed a note or marked the
 * year ready, which Ben chose on 17 December 2026 that every visitor sees, and of whoever changed a course through the
 * planner after that mark, which the plan names (PLAN.md, step 6) and which is listed there for Ben to review. When the
 * plan cannot be read, the reply says so in plain words and the reason goes to the script's executions log, for the
 * owner.
 */
function getPlannerData(request) {
  const started = Date.now();
  const access = plannerAccess_();
  const out = { access: access, plan: null, dismissals: [], ready: { mark: null, changed: [] }, error: '', ms: 0 };
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    out.plan = buildPlan_(ss, request && typeof request === 'object' ? request : {}, access);
    if (out.plan && out.plan.year) {
      out.dismissals = plannerDismissals_(ss, out.plan.year);
      out.ready = plannerReadyFor_(ss, out.plan);
    }
  } catch (e) {
    Logger.log('Planner: the plan was not read: ' + (e && e.stack ? e.stack : e));
    out.error = 'The plan could not be read. The script owner can see why in the script\u2019s executions log.';
  }
  out.ms = Date.now() - started;
  return out;
}

/*
 * Called by the planner page after the plan has loaded, with { prefix, year } as for getPlannerData: the focus sheet's
 * rows from two years before the plan year (2025-26 for 2027-28), for the ghost list (PLAN.md, step 7; Ben, 19 and 20
 * December 2026), or, with back: 1, from the year before (2026-27; the Last year switch). It reads that one tab and
 * changes nothing. Each row has only its quarter, prefix, course number,
 * section, days and times (planGhostRows_). The reply: { year, focus, tab, ghosts, note, ms }; note says in plain words
 * why there are no rows, and the reason for a failure goes to the script's executions log, for the owner. It never
 * returns sheet IDs.
 */
function getPlannerGhosts(request) {
  const started = Date.now();
  const out = { year: '', focus: '', tab: '', ghosts: [], note: '', ms: 0 };
  const back = request && typeof request === 'object' && request.back === 1 ? 1 : 2;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const src = planningSources_(ss);
    const fy = planFocusYear_(src, request && typeof request === 'object' ? request : {}, plannerAccess_(), settings_());
    out.year = fy.year;
    out.focus = fy.focus;
    const source = src.sheets.filter(function(x) { return x.label === fy.focus; })[0];
    if (!fy.year || !source) {
      out.note = 'There is no plan year or planning sheet, so there are no ghost cards.';
    } else {
      out.tab = yearTabName_(Number(fy.year.slice(0, 4)), -back);
      const tab = SpreadsheetApp.openById(source.id).getSheetByName(out.tab);
      const last = tab ? tab.getLastRow() : 0;
      if (!tab) out.note = 'The ' + fy.focus + ' planning sheet has no ' + out.tab + ' tab, so there are no ghost cards.';
      else if (last >= 2) {
        const range = tab.getRange(1, 1, last, Math.max(PLAN_WIDTH_, tab.getLastColumn()));
        const read = planGhostRows_(range.getValues(), range.getDisplayValues());
        out.ghosts = read.rows;
        if (read.missing.length) out.note = 'The ' + out.tab + ' tab of the ' + fy.focus + ' planning sheet has no column headed ' + read.missing.join(' or ') + ', so there are no ghost cards.';
      }
    }
  } catch (e) {
    Logger.log('Planner: the ghost cards were not read: ' + (e && e.stack ? e.stack : e));
    out.ghosts = [];
    out.note = 'The plan from ' + (back === 1 ? 'the year before' : 'two years back') + ' could not be read, so there are no ghost cards. The script owner can see why in the script\u2019s executions log.';
  }
  out.ms = Date.now() - started;
  return out;
}

/*
 * Called by the planner page after the plan has loaded, so the plan does not wait for it: the changes requested on every
 * planning sheet (planChanges_ in PlanModel.gs), for the card details. It takes no request, is open to every visitor as
 * getPlannerData is, and changes nothing. The reply: { changes, error, ms }; error says in plain words that they could not
 * be read, and the reason goes to the script's executions log, for the owner. One sheet that cannot be opened is only
 * logged: the plan's own notes name it. It never returns sheet IDs.
 */
function getPlannerChanges() {
  const started = Date.now();
  const out = { changes: [], error: '', ms: 0 };
  try {
    planningSources_(SpreadsheetApp.getActiveSpreadsheet()).sheets.forEach(function(sh) {
      let file;
      try { file = SpreadsheetApp.openById(sh.id); } catch (e) { Logger.log('Planner: the requested changes of ' + sh.label + ' were not read: ' + e); return; }
      planChanges_(file, sh.label).forEach(function(r) { out.changes.push(r); });
    });
  } catch (e) {
    Logger.log('Planner: the requested changes were not read: ' + (e && e.stack ? e.stack : e));
    out.changes = [];
    out.error = 'The requested changes could not be read.';
  }
  out.ms = Date.now() - started;
  return out;
}

// ---------- Writing to the planning sheets (step 6, first and fifth parts) ----------

/* The planning-sheet fields the planner may change, with their headings, in column order. Ben chose # TAs and # Readers
   on 14 December 2026, and Instructor, Enrollment and Room Request on 15 December 2026. Each is checked as the planning
   sheets' entry rules check it (PlanningRules.gs): plannerFieldIn_. */
const PLANNER_FIELDS_ = { instructor: 'Instructor', tas: '# TAs', readers: '# Readers', enrollment: 'Enrollment', roomRequest: 'Room Request' };

/* The fields a save may write only when the page says what the cell had (expect). A page made before the fifth part
   sends # TAs and # Readers and none of these, and a missing # TAs or # Readers counts as blank. */
const PLANNER_EXPECTED_ = ['instructor', 'enrollment', 'roomRequest'];

/* The longest Instructor and Room Request the planner writes. */
const PLANNER_TEXT_MAX_ = { instructor: 100, roomRequest: 60 };

/* The forecast spreadsheet's tab that records every change made through the planner, with the email of the person who
   made it. The script runs as its owner, so a planning sheet's version history shows every such change as the owner's. */
const PLANNER_LOG_TAB_ = 'Planner changes';
const PLANNER_LOG_HEADINGS_ = ['When', 'Who', 'Sheet', 'Tab', 'Row', 'Course', 'Field', 'Was', 'Now'];

/* The end of a message that asks for a reload, when the page's row numbers or its picture of a row are out of date. */
const PLANNER_RELOAD_ = ' Reload the page to read the planning sheet again. A reload loses Undo, Redo, the list of removed courses and this change.';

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

/* Any field's value in a sentence: "2 TAs", "instructor TBA", "an enrollment limit of 30/15", "no room request". */
function plannerFieldText_(field, text) {
  if (field === 'tas' || field === 'readers') return plannerCountText_(field, text);
  if (field === 'instructor') return text ? 'instructor ' + text : 'no instructor';
  if (field === 'enrollment') return text ? 'an enrollment limit of ' + text : 'no enrollment limit';
  return text ? 'a room request for ' + text : 'no room request';
}

/* "a", "a and b", "a, b and c". */
function plannerList_(parts) {
  return parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

/* A field's value as the page sent it, checked as the planning sheets' entry rules check it (PlanningRules.gs), or
   null when the planner refuses it: { text (as the cell should show it), value (what is written), split (an
   enrollment such as 30/15, written as text) }.
   # TAs and # Readers: blank or a whole number of up to three digits. Enrollment: blank, a whole number up to 2000, or
   two such numbers with a slash, written without spaces ("30 / 15" is 30/15). Instructor and Room Request: one line of
   text, at most PLANNER_TEXT_MAX_ characters, that does not start with =, +, - or @, which Sheets would read as a
   formula. Instructor and Room Request must be text; the others may also be sent as numbers. */
function plannerFieldIn_(field, v) {
  const text = typeof v === 'string' ? v.trim() : typeof v === 'number' && isFinite(v) && !PLANNER_TEXT_MAX_[field] ? String(v) : null;
  if (text === null) return null;
  if (field === 'tas' || field === 'readers') return text === '' || /^\d{1,3}$/.test(text) ? { text: text, value: text === '' ? '' : Number(text), split: false } : null;
  if (field === 'enrollment') {
    if (text === '') return { text: '', value: '', split: false };
    const whole = /^\d{1,4}$/.test(text) ? Number(text) : null;
    if (whole !== null) return whole <= 2000 ? { text: String(whole), value: whole, split: false } : null;
    const m = /^(\d{1,4}) ?\/ ?(\d{1,4})$/.exec(text);
    if (!m || Number(m[1]) > 2000 || Number(m[2]) > 2000) return null;
    const both = Number(m[1]) + '/' + Number(m[2]);
    return { text: both, value: both, split: true };
  }
  if (text.length > PLANNER_TEXT_MAX_[field] || /[\u0000-\u001f\u007f]/.test(text) || /^[=+\-@]/.test(text)) return null;
  return { text: text, value: text, split: false };
}

/* Why plannerFieldIn_ refused a field's value. */
function plannerFieldProblem_(field) {
  if (field === 'tas' || field === 'readers') return PLANNER_FIELDS_[field] + ' must be blank or a whole number such as 2, so nothing was saved.';
  if (field === 'enrollment') return 'Enrollment must be blank, a whole number up to 2000 such as 40, or a split such as 30/15, so nothing was saved.';
  return PLANNER_FIELDS_[field] + ' must be one line of at most ' + PLANNER_TEXT_MAX_[field] + ' characters that does not start with =, +, - or @, so nothing was saved.';
}

/* A row as the page keeps it for a card, built as PlanModel.gs builds the plan: the cells savePlannerFields can change,
   what the rules read from them (seats, room, rooms, roomRequested, exempt), and the details' sheet row. */
function plannerFieldsRow_(label, tab, headings, values, shown) {
  const c = planTabSections_(label, tab, [headings, values], [headings, shown], settings_().exemptRooms || [], true)[0] || {};
  const out = {};
  ['instructor', 'tas', 'readers', 'enrollment', 'seats', 'room', 'rooms', 'roomRequested', 'exempt', 'roomRequest', 'assignedRoom', 'sheetRow'].forEach(function(k) {
    if (c[k] !== undefined) out[k] = c[k];
  });
  return out;
}

/**
 * Called by the planner page to change fields of one row of a planning sheet (PLANNER_FIELDS_). request: { sheet (a
 * planning sheet's label, such as ARCHY), tab (one of the Dashboard's academic years, such as 2027-28), row (2 or more),
 * expect: { quarter, prefix, number, section, tas, readers, instructor, enrollment, roomRequest } (the row as the page
 * read it; each of PLANNER_EXPECTED_ is needed only when it is written), values: { one or more of PLANNER_FIELDS_ } }.
 * The sheet is found by its label; the page never sends an ID.
 * It refuses unless plannerAccess_ lets the signed-in email change that sheet, and refuses a row past the end of the tab
 * or with no prefix, number or title. Holding the script lock, it reads the row again and writes only if the row still
 * names the same course and still has the # TAs and # Readers the page read, and every other field expect gives: row
 * numbers change when rows are added or deleted, so this check stops a write to the wrong course. Otherwise it writes
 * nothing (conflict). When only the fields differ (sameCourse), the reply has the row as it is, so the page can take it
 * and save again without a reload, which would lose what the page has not saved.
 * A cell with a formula is not written. A number goes in a cell that is not plain text, since the forecast's QUERY
 * imports read a column's less common type as empty; a split enrollment goes in a plain-text cell, so Sheets cannot read
 * 10/10 as a date; other text that Sheets reads as something else is written again after an apostrophe, as one typed in
 * the sheet. Then the row is read back: when a field does not have what was written, with its type, every cell written
 * goes back to its old value and number format, and nothing is saved. Each change is recorded on PLANNER_LOG_TAB_.
 * Returns { ok, conflict, sameCourse, message, row: null or plannerFieldsRow_ }, with no sheet ID or Google error text;
 * those go to the executions log.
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
  const has = function(o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  const values = q.values && typeof q.values === 'object' ? q.values : {};
  const given = Object.keys(values);
  if (!given.length) return refuse('There was nothing to save.');
  if (!given.every(function(f) { return has(PLANNER_FIELDS_, f); })) return refuse('The planner cannot change that field yet, so nothing was saved.');
  // In column order, for the writes, the message and the log.
  const fields = Object.keys(PLANNER_FIELDS_).filter(function(f) { return has(values, f); });
  const wanted = {};
  for (let i = 0; i < fields.length; i++) {
    wanted[fields[i]] = plannerFieldIn_(fields[i], values[fields[i]]);
    if (!wanted[fields[i]]) return refuse(plannerFieldProblem_(fields[i]));
  }
  const expect = q.expect && typeof q.expect === 'object' ? q.expect : null;
  if (!expect) return refuse('The page did not say which course it read, so nothing was saved.');
  const unread = fields.filter(function(f) {
    return PLANNER_EXPECTED_.indexOf(f) > -1 && !(has(expect, f) && (typeof expect[f] === 'string' || typeof expect[f] === 'number'));
  })[0];
  if (unread) return refuse('The page did not say what the row\u2019s ' + PLANNER_FIELDS_[unread] + ' cell had, so nothing was saved.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return refuse('Another change is being saved. Try again in a moment.');
  let undo = null;   // puts back what this call wrote; returns true when every cell it wrote is as it was
  try {
    const sheet = SpreadsheetApp.openById(source.id).getSheetByName(tab);
    if (!sheet) return refuse('The ' + label + ' planning sheet has no tab named ' + tab + ', so nothing was saved.');
    const width = Math.max(PLAN_WIDTH_ + 1, sheet.getLastColumn());
    const headings = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    if (!hasReadersColumn_(headings)) return refuse(noReadersColumnMessage_(label, tab) + ' Nothing was saved.');
    const C = PLAN_COLS_;
    const col = { instructor: C.instructor, tas: C.tas, readers: C.readers, enrollment: C.enroll, roomRequest: planRequestColumn_(headings) };
    if (wanted.roomRequest && col.roomRequest === -1) return refuse('The ' + tab + ' tab of the ' + label + ' planning sheet has no Room Request column, so nothing was saved.');
    const reload = PLANNER_RELOAD_;
    if (row > sheet.getLastRow()) return refuse('Row ' + row + ' is past the end of the ' + tab + ' tab, so rows have been deleted since the planner read it. Nothing was saved.' + reload);
    const rowNow = function() {
      const range = sheet.getRange(row, 1, 1, width);
      const vals = range.getValues()[0], shown = range.getDisplayValues()[0];
      const facts = plannerRowFacts_(shown);
      const cell = function(k) { return k > -1 ? String(shown[k] == null ? '' : shown[k]).trim() : ''; };
      // The instructor as PlanModel.gs reads it, so it is what the page sends: the value, or for a date what it shows.
      const value = vals[C.instructor];
      facts.instructor = value && typeof value.getTime === 'function' ? cell(C.instructor) : String(value == null ? '' : value).trim();
      facts.enrollment = cell(C.enroll);
      facts.roomRequest = cell(col.roomRequest);
      return { values: vals, shown: shown, facts: facts, reply: plannerFieldsRow_(label, tab, headings, vals, shown) };
    };
    const before = rowNow();
    const now = before.facts;
    // A row with no prefix, number or title is not a course row (PlanModel.gs skips it), whatever the page expected.
    if (!now.prefix && !now.number && !String(before.shown[C.title] == null ? '' : before.shown[C.title]).trim()) {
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
    const changed = Object.keys(PLANNER_FIELDS_).filter(function(k) {
      return (k === 'tas' || k === 'readers' || has(expect, k)) && now[k] !== expected(k);
    });
    if (changed.length) {
      return { ok: false, conflict: true, sameCourse: true, row: before.reply,
        message: 'The planning sheet\u2019s row for ' + course + ' changed since the planner read it: it now has ' +
          plannerList_(changed.map(function(k) { return plannerFieldText_(k, now[k]); })) +
          '. Nothing was saved. The panel now shows what the sheet has, except where you typed a change; save again to write your changes.' };
    }
    const formulas = sheet.getRange(row, 1, 1, width).getFormulas()[0];
    const withFormula = fields.filter(function(f) { return formulas[col[f]]; })[0];
    if (withFormula) {
      return refuse(course + ' has a formula in its ' + PLANNER_FIELDS_[withFormula] + ' cell on the planning sheet, so the planner cannot change it. Nothing was saved.');
    }
    const formats = sheet.getRange(row, 1, 1, width).getNumberFormats()[0];
    const cellAt = function(k) { return sheet.getRange(row, k + 1); };
    const written = [], reformatted = {};
    const kindOf = function(v) { return v && typeof v.getTime === 'function' ? 'date' : typeof v; };
    // A date or time format ("M/d/yyyy", "h:mm am/pm"), which Sheets gives a cell when it reads 3/15 as a date.
    const dated = function(f) { return /[dmyh]/i.test(String(f == null ? '' : f).replace(/"[^"]*"/g, '').replace(/^general$/i, '')); };
    const startsFormula = function(v) { return typeof v === 'string' && /^[=+\-@]/.test(v); };
    // Text that came back as another type (a number, a date) is written again after an apostrophe, as one typed in
    // the sheet; so is text that would start a formula.
    const putText = function(list) {
      const got = sheet.getRange(row, 1, 1, width).getValues()[0];
      const again = list.filter(function(x) { return typeof x.v === 'string' && x.v !== '' && typeof got[x.k] !== 'string'; });
      again.forEach(function(x) { cellAt(x.k).setValue('\'' + x.v); });
      if (again.length) SpreadsheetApp.flush();
    };
    undo = function() {
      Object.keys(reformatted).forEach(function(k) { cellAt(Number(k)).setNumberFormat(reformatted[k]); });
      written.forEach(function(k) { const v = before.values[k]; cellAt(k).setValue(startsFormula(v) ? '\'' + v : v); });
      SpreadsheetApp.flush();
      putText(written.map(function(k) { return { k: k, v: before.values[k] }; }));
      const back = rowNow();
      return written.every(function(k) { return String(back.shown[k]) === String(before.shown[k]) && kindOf(back.values[k]) === kindOf(before.values[k]); });
    };
    let problem = '';
    try {
      // A number goes in a cell that is neither plain text nor a date; a split enrollment in a plain-text cell.
      fields.forEach(function(f) {
        const k = col[f], w = wanted[f];
        const number = typeof w.value === 'number' && (formats[k] === '@' || dated(formats[k]) || kindOf(before.values[k]) === 'date');
        const to = number ? 'General' : w.split && formats[k] !== '@' ? '@' : '';
        if (!to) return;
        reformatted[k] = formats[k];
        cellAt(k).setNumberFormat(to);
      });
      // # TAs and # Readers are next to each other: when both change, they go in one write.
      const both = !!(wanted.tas && wanted.readers);
      fields.forEach(function(f) {
        if (both && f === 'readers') return;
        if (both && f === 'tas') {
          sheet.getRange(row, C.tas + 1, 1, 2).setValues([[wanted.tas.value, wanted.readers.value]]);
          written.push(C.tas, C.readers);
          return;
        }
        cellAt(col[f]).setValue(wanted[f].value);
        written.push(col[f]);
      });
      SpreadsheetApp.flush();
      putText(fields.map(function(f) { return { k: col[f], v: wanted[f].value }; }));
      const after = rowNow();
      const wrong = fields.filter(function(f) {
        const w = wanted[f].value, v = after.values[col[f]];
        if (w === '') return v !== '' && v !== null;
        if (typeof w === 'number') return v !== w;
        return typeof v !== 'string' || v.trim() !== w;
      })[0];
      if (wrong) {
        const v = after.values[col[wrong]];
        problem = PLANNER_FIELDS_[wrong] + ' of ' + courseLabel_(after.shown) + ' reads back as "' + after.shown[col[wrong]] + '" (' + kindOf(v) + ') where "' + wanted[wrong].value + '" was written';
      } else {
        const assigned = after.reply.assignedRoom || '';
        const roomNote = wanted.roomRequest && assigned && assigned.toUpperCase() !== after.facts.roomRequest.toUpperCase()
          ? ' The rules check its assigned room, ' + assigned + ', while that cell is filled in.' : '';
        const logCourse = courseLabel_(after.shown);
        const message = 'Saved to the ' + label + ' planning sheet: ' + named(function(k) { return after.facts[k]; }) + ' now has ' +
          plannerList_(fields.map(function(f) { return plannerFieldText_(f, after.facts[f]); })) + '.' + roomNote +
          plannerLog_(ss, access.email, fields.map(function(f) { return [label, tab, row, logCourse, PLANNER_FIELDS_[f], before.facts[f], after.facts[f]]; }));
        return { ok: true, conflict: false, sameCourse: true, message: message, row: after.reply };
      }
    } catch (x) { problem = String(x && x.stack ? x.stack : x); }
    // A write failed or read back wrong: undo it.
    Logger.log('Planner: a change to row ' + row + ' was not saved, so it was undone: ' + problem);
    let back = false;
    try { back = undo(); } catch (x) { Logger.log('Planner: the change was not undone: ' + (x && x.stack ? x.stack : x)); }
    if (!back) {
      return refuse('The change could not be saved, and the planner could not put row ' + row + ' of the ' + tab + ' tab of the ' + label +
        ' planning sheet back as it was. Check that row. The script owner can see why in the script\u2019s executions log.' + reload);
    }
    return refuse('The change could not be saved, so the planning sheet was left as it was. The script owner can see why in the script\u2019s executions log.');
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
   "M/W, start TBD, end blank", "no days, start TBD, end blank", with any other mark after it: "T/Th 9:30 AM to
   10:50 AM; quiz section F". */
function plannerSlotText_(slot) {
  const names = ['M', 'T', 'W', 'Th', 'F'];
  const on = [0, 1, 2, 3, 4].filter(function(i) { return slot.days[i].toUpperCase() === 'X'; });
  const marks = [0, 1, 2, 3, 4].filter(function(i) { return slot.days[i] !== '' && slot.days[i].toUpperCase() !== 'X'; });
  const days = on.map(function(i) { return names[i]; }).join('/');
  const one = function(k) { return slot[k] !== null ? plannerClock_(slot[k]) : slot[k + 'Text'] || 'blank'; };
  const times = slot.start !== null && slot.end !== null ? plannerClock_(slot.start) + ' to ' + plannerClock_(slot.end)
    : slot.start !== null || slot.end !== null || slot.startText || slot.endText ? 'start ' + one('start') + ', end ' + one('end') : '';
  const whole = slot.start !== null && slot.end !== null;
  const out = days && times ? days + (whole ? ' ' : ', ') + times : days ? days + ', no times' : times ? 'no days, ' + times : 'no days or times';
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

// ---------- Rows removed, put back and added (step 6, third part; Ben, 14 December 2026) ----------

/* The last row the forecast reads from a planning tab: Dashboard B25 and C19 end at row 200, as do the Reader needs
   import (READER_RANGE_) and the Conflict Report. A row the planner added below it would never reach the forecast. */
const PLANNER_LAST_ROW_ = 200;
/* A removed row's cells, kept in the script properties so Put back and Undo can write them again. The key names the
   sheet, tab, row and course, since a new course can take a removed course's row and be removed in turn. A row is
   kept for PLANNER_CLEARED_DAYS_ days, and at most PLANNER_CLEARED_MAX_ rows and PLANNER_CLEARED_TOTAL_ characters
   (keys and values) are kept. Apps Script allows 9 KB a value and 500 KB in a script's properties
   (developers.google.com/apps-script/guides/services/quotas). */
const PLANNER_CLEARED_ = 'plannerCleared|';
const PLANNER_CLEARED_DAYS_ = 90, PLANNER_CLEARED_MAX_ = 150, PLANNER_CLEARED_SIZE_ = 8000, PLANNER_CLEARED_TOTAL_ = 400000;

/* A row's filled cells from column B, as the sheet shows them, after their headings: "Quarter: AU; Year: 2027; ...". */
function plannerRowText_(headings, shown) {
  const out = [];
  for (let k = 1; k < shown.length; k++) {
    const t = String(shown[k] == null ? '' : shown[k]).trim();
    if (t) out.push((String(headings[k] == null ? '' : headings[k]).trim() || 'Column ' + colLetter_(k + 1)) + ': ' + t);
  }
  return out.join('; ') || 'blank row';
}

/* A cell's value as kept in the script properties, and back: a date or time as { d: milliseconds }. */
function plannerCellOut_(v) { return v && typeof v.getTime === 'function' ? { d: v.getTime() } : v; }
function plannerCellIn_(v) { return v && typeof v === 'object' && typeof v.d === 'number' ? new Date(v.d) : v; }

/* Deletes kept rows older than PLANNER_CLEARED_DAYS_ days, then the oldest, so one more of room characters (key and
   value) fits under PLANNER_CLEARED_MAX_ rows and PLANNER_CLEARED_TOTAL_ characters. */
function plannerPruneCleared_(props, now, room) {
  const all = props.getProperties(), keep = [];
  let total = 0;
  Object.keys(all).forEach(function(k) {
    if (k.indexOf(PLANNER_CLEARED_) !== 0) return;
    let at = 0;
    try { at = Number(JSON.parse(all[k]).at) || 0; } catch (e) { at = 0; }
    if (now - at > PLANNER_CLEARED_DAYS_ * 86400000) { props.deleteProperty(k); return; }
    const size = k.length + String(all[k]).length;
    keep.push({ k: k, at: at, size: size });
    total += size;
  });
  keep.sort(function(a, b) { return a.at - b.at; });
  while (keep.length && (keep.length >= PLANNER_CLEARED_MAX_ || total + room > PLANNER_CLEARED_TOTAL_)) {
    const x = keep.shift();
    total -= x.size;
    props.deleteProperty(x.k);
  }
}

/**
 * Called by the planner page to remove a section from its planning sheet, put a removed one back, or add a course
 * (step 6, third part). Ben chose on 14 December 2026 that a removal clears the row and a new course goes after the
 * tab's last course row, so no other row moves. One row a call. request: { kind, sheet, tab, ... }:
 *   clear: { row, expect: { quarter, prefix, number, section, days, start, end } }. Under the script lock the row must
 *     still name the course and have those days (X or not) and times, as for a move, and have no formula from column
 *     B. Its cells from column B, with what they show, their number formats and the headings above them, are kept
 *     (PLANNER_CLEARED_); then their contents are cleared. Column A is never written: one formula in A1 fills the sort
 *     key (PlanningRules.gs).
 *   restore: { row, expect: { quarter, prefix, number, section } }. If the tab's headings are still those kept, the
 *     cells kept when that row was cleared are written back in column order, with their number formats: to the row if
 *     it is still blank, else to the row after the tab's last filled row, with the old row's other formatting. Each
 *     cell must show what it showed before and have the same type (text stays text).
 *   add: { quarter, number, section, days, start, end }. A new row after the tab's last course row (or, when that row
 *     is not blank, after the tab's last filled row), with formats from the last course row: the quarter, the year
 *     from the tab, the sheet's prefix, the number, the section, the title from Ref_GenEd, TBA as the instructor (Data
 *     Check's advice for an unknown instructor), and the days (X only) and times as for a move, with TBD for a start
 *     not known yet. Year and Course # are written as text or as numbers, as most of the tab's rows have them, since
 *     the forecast's QUERY imports read a column's less common type as empty. It refuses a course not in Ref_GenEd and
 *     a quarter, number and section the tab already has.
 * Rows past PLANNER_LAST_ROW_ or past the end of the tab are never written. A write that fails or reads back wrong is
 * undone. Each change is recorded on PLANNER_LOG_TAB_ with the row in words, so the owner can rebuild a row by hand.
 * Returns { ok, conflict, sameCourse, stale, busy, message, row: null or { row, days, start, end } }: after a clear, the
 * row (blank); after a restore or an add, the row written; when a clear finds other days or times, the row as it is.
 */
function savePlannerRow(request) {
  const q = request && typeof request === 'object' ? request : {};
  if (['clear', 'restore', 'add'].indexOf(q.kind) === -1) return plannerRowRefusal_('The page asked for a change the planner cannot make, so nothing was saved.');
  const cx = plannerRowContext_(q.sheet, q.tab);
  if (cx.refused) return cx.refused;
  const job = plannerRowJob_(cx, q);
  if (job.refused) return job.refused;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return plannerRowRefusal_('Another change is being saved. Try again in a moment.', { busy: true });
  try {
    return plannerRowDo_(cx, job);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Called by the planner page to make several whole-row changes to one planning tab in one call (step 7, Use all; Ben,
 * 21 December 2026). One savePlannerRow call took about 6 s on the live sheets, so Use all, and its Undo and Redo,
 * save their rows together, with the tab opened once. request: { sheet, tab, changes: [change] }, at
 * most PLANNER_MOVE_ROWS_ changes, each as savePlannerRow takes it without sheet and tab. Under one script lock the
 * changes are made in order, each exactly as savePlannerRow makes it, and the first that is not saved ends the call;
 * the rows before it stay saved. Returns { answers: [reply] }: a savePlannerRow reply for each change made or refused,
 * in order. A refusal of the whole call (no access, too many changes, a busy lock) is the first answer.
 */
function savePlannerRows(request) {
  const q = request && typeof request === 'object' ? request : {};
  const one = function(r) { return { answers: [r] }; };
  const list = Array.isArray(q.changes) ? q.changes : [];
  if (!list.length) return one(plannerRowRefusal_('There was nothing to save.'));
  if (list.length > PLANNER_MOVE_ROWS_) return one(plannerRowRefusal_('One save can change at most ' + PLANNER_MOVE_ROWS_ + ' rows, so nothing was saved.'));
  const cx = plannerRowContext_(q.sheet, q.tab);
  if (cx.refused) return one(cx.refused);
  const answers = [];
  let lock = null;
  try {
    for (let i = 0; i < list.length; i++) {
      const job = plannerRowJob_(cx, list[i] && typeof list[i] === 'object' ? list[i] : {});
      if (job.refused) { answers.push(job.refused); break; }
      if (!lock) {
        const l = LockService.getScriptLock();
        if (!l.tryLock(10000)) { answers.push(plannerRowRefusal_('Another change is being saved. Try again in a moment.', { busy: true })); break; }
        lock = l;
      }
      const r = plannerRowDo_(cx, job);
      answers.push(r);
      if (!r.ok) break;
    }
  } finally {
    if (lock) lock.releaseLock();
  }
  return { answers: answers };
}

/* A refusal from savePlannerRow, with every field of its reply. */
function plannerRowRefusal_(message, more) {
  return Object.assign({ ok: false, conflict: false, sameCourse: false, stale: false, busy: false, message: message, row: null }, more || {});
}

/* A request field as trimmed text, a finite number as text, or null for anything else. */
function plannerWord_(x) { return typeof x === 'string' ? x.trim() : typeof x === 'number' && isFinite(x) ? String(x) : null; }

/* "ARCHY 205 A" from { prefix, number, section }, leaving out what is blank. */
function plannerNamed_(f) { return [f.prefix, f.number, f.section].filter(String).join(' '); }

/*
 * The checks savePlannerRow and savePlannerRows make once a call, before the lock: an email the script can see, a
 * planning sheet named label that the person may change, and tab one of the Dashboard's years. Returns { refused } or
 * the call's context { access, ss, label, tab, source, refRows, sheet }; refRows (the Ref_GenEd rows) and sheet (the
 * tab) are read on first need and kept for the call's later rows.
 */
function plannerRowContext_(label0, tab0) {
  const refused = function(message) { return { refused: plannerRowRefusal_(message) }; };
  const access = plannerAccess_();
  if (!access.email) return refused('The planner cannot see which account you are signed in with, so it saved nothing.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = planningSources_(ss);
  const label = typeof label0 === 'string' ? label0 : '';
  const source = src.sheets.filter(function(s) { return s.label === label; })[0];
  if (!source) return refused('No planning sheet has that name, so nothing was saved.');
  if (access.sheets.indexOf(label) === -1) {
    return refused('You can view this plan but not change it. To change ' + label + ' courses, your email must be on the Planner editors list on the forecast spreadsheet\u2019s Settings tab.');
  }
  const tab = typeof tab0 === 'string' ? tab0 : '';
  if (src.years.indexOf(tab) === -1) return refused('The planner changes only the tabs of the academic years on the Dashboard, so nothing was saved.');
  return { access: access, ss: ss, label: label, tab: tab, source: source, refRows: null, sheet: undefined };
}

/* One row change's own checks, before the lock (savePlannerRow's request without sheet and tab). Returns { refused } or
   the job { kind, row, e, add }. */
function plannerRowJob_(cx, q) {
  const refused = function(message) { return { refused: plannerRowRefusal_(message) }; };
  const kind = q.kind, label = cx.label, word = plannerWord_;
  if (['clear', 'restore', 'add'].indexOf(kind) === -1) return refused('The page asked for a change the planner cannot make, so nothing was saved.');
  const five = function(d) { return Array.isArray(d) && d.length === 5 && d.every(function(t) { return typeof t === 'string'; }); };
  const badTimes = 'A start or end time must be blank, or TBD for a start not known yet, or from 7:00 AM to 10:00 PM with the end after the start, as the planning sheets\u2019 entry rules require, so nothing was saved.';
  let row = null, e = null, add = null;
  if (kind === 'add') {
    const quarter = word(q.quarter), number = word(q.number), section = word(q.section);
    if (['AU', 'WI', 'SP'].indexOf(quarter) === -1) return refused('A new course needs a quarter of AU, WI or SP, so nothing was saved.');
    if (!/^\d{3}$/.test(number || '')) return refused('A new course needs a three-digit course number, so nothing was saved.');
    if (section === null || !/^[A-Z]{0,2}$/.test(section)) return refused('A new course\u2019s section must be blank or one or two capital letters, so nothing was saved.');
    if (!five(q.days)) return refused('The page sent days the planner cannot save, so nothing was saved.');
    const startTbd = isTbd_(q.start);
    const start = startTbd ? null : plannerTimeIn_(q.start, 420, 1320), end = plannerTimeIn_(q.end, 420, 1320);
    if (start === undefined || end === undefined || (start === null) !== (end === null) || (start !== null && end <= start)) return refused(badTimes);
    const want = (label + number).replace(/\s+/g, '').toUpperCase();
    if (!cx.refRows) cx.refRows = planRefRows_(cx.ss, 'Ref_GenEd');
    const hit = cx.refRows.filter(function(r) { return String(r[0] == null ? '' : r[0]).replace(/\s+/g, '').toUpperCase() === want; })[0];
    if (!hit) return refused(label + ' ' + number + ' is not on the forecast\u2019s catalog list (the Ref_GenEd tab), so the planner cannot add it. Nothing was saved.');
    add = { quarter: quarter, number: number, section: section, x: plannerXDays_(q.days), start: start, end: end, startTbd: startTbd, title: String(hit[4] == null ? '' : hit[4]).trim() };
  } else {
    row = q.row;
    if (typeof row !== 'number' || row !== Math.floor(row) || row < 2) return refused('That is not a course row, so nothing was saved.');
    e = q.expect && typeof q.expect === 'object' ? q.expect : null;
    if (!e || ['quarter', 'prefix', 'number', 'section'].some(function(k) { return word(e[k]) === null; })) return refused('The page did not say which course it read, so nothing was saved.');
    if (kind === 'clear') {
      e = Object.assign({}, e, { had: five(e.days) ? { x: plannerXDays_(e.days), start: plannerTimeIn_(e.start, 0, 1439), end: plannerTimeIn_(e.end, 0, 1439) } : null });
      if (!e.had || e.had.start === undefined || e.had.end === undefined) return refused('The page did not say which course it read, so nothing was saved.');
    }
  }
  return { kind: kind, row: row, e: e, add: add };
}

/*
 * One row change, made under the script lock the caller has taken (savePlannerRow, savePlannerRows): a clear, a restore
 * or an add, as savePlannerRow describes. A write that fails or reads back wrong is undone. Returns the reply.
 */
function plannerRowDo_(cx, job) {
  const refuse = plannerRowRefusal_, word = plannerWord_, named = plannerNamed_;
  const access = cx.access, ss = cx.ss, label = cx.label, tab = cx.tab, source = cx.source;
  const kind = job.kind, e = job.e, add = job.add;
  const C = PLAN_COLS_;
  let row = job.row;
  let undo = null;   // puts back what this call wrote; returns true when the row is as it was
  try {
    if (cx.sheet === undefined) cx.sheet = SpreadsheetApp.openById(source.id).getSheetByName(tab);
    const sheet = cx.sheet;
    if (!sheet) return refuse('The ' + label + ' planning sheet has no tab named ' + tab + ', so nothing was saved.');
    const width = Math.max(PLAN_WIDTH_, sheet.getLastColumn());
    const headings = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    if (!hasReadersColumn_(headings)) return refuse(noReadersColumnMessage_(label, tab) + ' Nothing was saved.');
    const last = sheet.getLastRow();
    const where = function(r) { return 'row ' + r + ' of the ' + tab + ' tab of the ' + label + ' planning sheet'; };
    const read = function(r, w) {
      const range = sheet.getRange(r, 1, 1, w || width);
      return { values: range.getValues()[0], shown: range.getDisplayValues()[0], formulas: range.getFormulas()[0] };
    };
    const blankFromB = function(x) {
      return x.values.slice(1).every(function(v) { return v === '' || v === null; }) && x.formulas.slice(1).every(function(f) { return !f; });
    };
    const clearFromB = function(r) { sheet.getRange(r, 2, 1, width - 1).clearContent(); SpreadsheetApp.flush(); return blankFromB(read(r)); };
    /* Writes kept cells (column B first) into row r. Sheets reads a text cell's "205" as a number, and the forecast's
       QUERY imports read a column's less common type as empty, so text that comes back as anything else is written
       again after an apostrophe, as one typed in the sheet; so is text that starts with =, which would be a formula. A
       start or end time is written as a fraction of a day, as a move writes it: on the live sheets, that form read back
       as the same minutes. */
    const writeKept = function(r, vals) {
      const text = function(v) { return typeof v === 'string' && v !== ''; };
      const cell = function(v, k) {
        if (text(v) && v.charAt(0) === '=') return '\'' + v;
        const m = (k + 1 === C.start || k + 1 === C.end) && v && typeof v.getTime === 'function' ? getMinutesFromMidnight_(v) : null;
        return typeof m === 'number' && isFinite(m) ? m / 1440 : v;
      };
      vals.forEach(function(v, k) { if (v !== '' && v !== null) sheet.getRange(r, k + 2).setValue(cell(v, k)); });
      SpreadsheetApp.flush();
      const got = sheet.getRange(r, 2, 1, vals.length).getValues()[0];
      const again = vals.map(function(v, k) { return text(v) && typeof got[k] !== 'string' ? k : -1; }).filter(function(k) { return k >= 0; });
      again.forEach(function(k) { sheet.getRange(r, k + 2).setValue('\'' + vals[k]); });
      if (again.length) SpreadsheetApp.flush();
    };
    /* The first cell from column B (0 is B) where x does not show what shown has, or has another type than values. */
    const kindOf = function(v) { return v && typeof v.getTime === 'function' ? 'date' : typeof v; };
    const firstDiff = function(x, values, shown) {
      return shown.map(function(s, k) { return String(x.shown[k + 1]) === String(s) && kindOf(x.values[k + 1]) === kindOf(values[k]) ? -1 : k; })
        .filter(function(k) { return k >= 0; })[0];
    };
    const slotOf = function(x) { const s = plannerRowSlot_(x.values, x.shown); return { slot: s, out: { days: s.days.slice(), start: s.start, end: s.end } }; };
    const room = function(r) {
      if (r > PLANNER_LAST_ROW_) return 'it would be ' + where(r) + ', past row ' + PLANNER_LAST_ROW_ + ', the last row the forecast reads';
      if (r > sheet.getMaxRows()) return 'the ' + tab + ' tab of the ' + label + ' planning sheet has no empty row after its last course';
      return '';
    };
    const props = PropertiesService.getScriptProperties();
    const key = e ? PLANNER_CLEARED_ + [label, tab, row].concat(['quarter', 'prefix', 'number', 'section'].map(function(k) { return word(e[k]); })).join('|') : '';
    const trimmed = function(list) { return list.map(function(h) { return String(h == null ? '' : h).trim(); }); };
    let problem = '';

    if (kind === 'clear') {
      if (row > last) return refuse('Row ' + row + ' is past the end of the ' + tab + ' tab of the ' + label + ' planning sheet, so rows have been deleted since the planner read it. Nothing was saved.' + PLANNER_RELOAD_, { stale: true });
      const now = read(row);
      const facts = plannerRowFacts_(now.shown);
      if (!facts.prefix && !facts.number && !String(now.shown[C.title] == null ? '' : now.shown[C.title]).trim()) {
        return refuse('Row ' + row + ' of the ' + tab + ' tab of the ' + label + ' planning sheet is not a course row, so nothing was saved.' + PLANNER_RELOAD_, { stale: true });
      }
      const expected = function(k) { return String(e[k] == null ? '' : e[k]).trim(); };
      if (!['quarter', 'prefix', 'number', 'section'].every(function(k) { return facts[k] === expected(k); })) {
        return refuse('Row ' + row + ' of the ' + tab + ' tab of the ' + label + ' planning sheet now has ' + facts.quarter + ' ' + named(facts) +
          ', where the planner read ' + expected('quarter') + ' ' + named({ prefix: expected('prefix'), number: expected('number'), section: expected('section') }) +
          ': rows have been added or deleted since. Nothing was saved.' + PLANNER_RELOAD_, { conflict: true, stale: true });
      }
      const course = named(facts), had = slotOf(now);
      if (plannerXDays_(had.slot.days).join() !== e.had.x.join() || had.slot.start !== e.had.start || had.slot.end !== e.had.end) {
        return refuse('The planning sheet’s days and times for ' + course + ' changed since the planner read them: it now has ' + plannerSlotText_(had.slot) +
          '. Nothing was removed. The planner shows it again as the planning sheet has it; remove it again if you still want to.', { conflict: true, sameCourse: true, row: Object.assign({ row: row }, had.out) });
      }
      const f = now.formulas.map(function(x, k) { return k >= 1 && x ? k : -1; }).filter(function(k) { return k >= 0; })[0];
      if (f !== undefined) {
        return refuse(course + ' has a formula in its ' + (String(headings[f] || '').trim() || 'column ' + colLetter_(f + 1)) + ' cell on the planning sheet, so the planner cannot remove it. Nothing was saved.');
      }
      const kept = JSON.stringify({ at: Date.now(), by: access.email, heads: trimmed(headings.slice(1)), values: now.values.slice(1).map(plannerCellOut_), shown: now.shown.slice(1),
        formats: sheet.getRange(row, 2, 1, width - 1).getNumberFormats()[0] });
      if (kept.length > PLANNER_CLEARED_SIZE_) return refuse(course + '’s row has more text than the planner can keep for Put back, so it was not removed. Nothing was saved.');
      plannerPruneCleared_(props, Date.now(), key.length + kept.length);
      props.setProperty(key, kept);
      undo = function() {
        writeKept(row, now.values.slice(1));
        if (firstDiff(read(row), now.values.slice(1), now.shown.slice(1)) !== undefined) return false;
        try { props.deleteProperty(key); } catch (x) { Logger.log('Planner: a kept row was not deleted: ' + (x && x.stack ? x.stack : x)); }
        return true;
      };
      try { if (!clearFromB(row)) problem = course + ' was not blank after clearing'; } catch (x) { problem = String(x && x.stack ? x.stack : x); }
      if (!problem) {
        const message = 'Removed from the ' + label + ' planning sheet: ' + course + ', ' + where(row).replace(' of the ' + label + ' planning sheet', '') + ', is now a blank row.' +
          plannerLog_(ss, access.email, [[label, tab, row, courseLabel_(now.shown), 'Row removed', plannerRowText_(headings, now.shown), 'blank row']]);
        return { ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: message, row: { row: row, days: ['', '', '', '', ''], start: null, end: null } };
      }
    } else if (kind === 'restore') {
      let snap = null;
      try { snap = JSON.parse(props.getProperty(key) || 'null'); } catch (x) { snap = null; }
      const wanted = { quarter: word(e.quarter), prefix: word(e.prefix), number: word(e.number), section: word(e.section) };
      if (!snap || !Array.isArray(snap.values) || !Array.isArray(snap.shown) || !Array.isArray(snap.heads)) {
        return refuse('The planner no longer has the cells of ' + named(wanted) + ', so it cannot put it back. Nothing was saved. The Planner changes tab lists what the row had.');
      }
      const keptFacts = plannerRowFacts_([''].concat(snap.shown));
      if (!['quarter', 'prefix', 'number', 'section'].every(function(k) { return keptFacts[k] === wanted[k]; })) {
        return refuse('The cells the planner kept for ' + where(row) + ' are for ' + keptFacts.quarter + ' ' + named(keptFacts) + ', so it cannot put ' + named(wanted) + ' back. Nothing was saved.');
      }
      const w = Math.max(width, snap.values.length + 1);
      const course = named(keptFacts);
      // A column added, deleted or renamed since the row was cleared would put the kept cells under other headings.
      const headsNow = trimmed(sheet.getRange(1, 2, 1, w - 1).getDisplayValues()[0]);
      const moved = snap.heads.map(function(h, k) { return String(h) === headsNow[k] ? -1 : k; }).filter(function(k) { return k >= 0; })[0];
      if (moved !== undefined) {
        return refuse('The columns of the ' + tab + ' tab of the ' + label + ' planning sheet have changed since ' + course + ' was removed (column ' + colLetter_(moved + 2) +
          ' was "' + snap.heads[moved] + '" and is now "' + headsNow[moved] + '"), so the planner cannot put it back. Nothing was saved. The Planner changes tab lists what the row had.');
      }
      let target = row;
      if (row <= last && !blankFromB(read(row, w))) target = last + 1;
      const full = room(target);
      if (full) return refuse(course + ' cannot be put back: ' + (target !== row ? 'row ' + row + ' is no longer blank, and ' : '') + full + '. Nothing was saved.');
      undo = function() { sheet.getRange(target, 2, 1, w - 1).clearContent(); SpreadsheetApp.flush(); return blankFromB(read(target, w)); };
      try {
        if (target !== row) sheet.getRange(row, 2, 1, w - 1).copyTo(sheet.getRange(target, 2, 1, w - 1), { formatOnly: true });
        // The kept number formats, set before any value, so each cell shows what it showed: the old row may now have
        // another course, with other formats. Cells kept before formats were kept keep the formats copied above.
        const formats = Array.isArray(snap.formats) && snap.formats.length && snap.formats.every(function(f) { return typeof f === 'string'; }) ? snap.formats : null;
        if (formats) sheet.getRange(target, 2, 1, formats.length).setNumberFormats([formats]);
        const vals = snap.values.map(plannerCellIn_);
        writeKept(target, vals);
        const back = read(target, w);
        const differs = firstDiff(back, vals, snap.shown);
        if (differs !== undefined) {
          problem = course + ' reads back with "' + back.shown[differs + 1] + '" (' + kindOf(back.values[differs + 1]) + ') where it had "' + snap.shown[differs] + '" (' + kindOf(vals[differs]) + ') in column ' + colLetter_(differs + 2);
        }
        else {
          try { props.deleteProperty(key); } catch (x) { Logger.log('Planner: a kept row was not deleted: ' + (x && x.stack ? x.stack : x)); }
          const shown = back.shown.slice(0, w);
          const message = 'Put back on the ' + label + ' planning sheet: ' + course + ', in ' + where(target).replace(' of the ' + label + ' planning sheet', '') +
            (target !== row ? ', since row ' + row + ' is no longer blank' : '') + '.' +
            plannerLog_(ss, access.email, [[label, tab, target, courseLabel_(shown), 'Row put back', target !== row ? 'blank row (it was row ' + row + ')' : 'blank row', plannerRowText_(headings, shown)]]);
          return { ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: message, row: Object.assign({ row: target }, slotOf(back).out) };
        }
      } catch (x) { problem = String(x && x.stack ? x.stack : x); }
      row = target;
    } else {
      const course = named({ prefix: label, number: add.number, section: add.section });
      // The row after the last course row, if it is blank; else the row after the tab's last filled row.
      let lastCourse = 1;
      if (last >= 2) {
        const all = sheet.getRange(2, 1, last - 1, width).getDisplayValues();
        let dup = false;
        all.forEach(function(s, i) {
          const f = plannerRowFacts_(s);
          if (f.prefix || f.number || String(s[C.title] == null ? '' : s[C.title]).trim()) lastCourse = i + 2;
          if (f.quarter === add.quarter && f.prefix === label && f.number === add.number && f.section === add.section) dup = true;
        });
        if (dup) return refuse('The ' + tab + ' tab of the ' + label + ' planning sheet already has ' + add.quarter + ' ' + course + ', so the planner did not add it again. Nothing was saved. Reload the page to see it.');
      }
      const target = lastCourse + 1 <= last && !blankFromB(read(lastCourse + 1)) ? last + 1 : lastCourse + 1;
      const full = room(target);
      if (full) return refuse(course + ' was not added: ' + full + '. Nothing was saved.');
      // Text or numbers in Year and Course #, as most of the tab's course rows have them; text when there are none.
      const kinds = function(k) {
        if (last < 2) return 'text';
        let text = 0, num = 0;
        sheet.getRange(2, k + 1, last - 1, 1).getValues().forEach(function(r) { if (typeof r[0] === 'number') num++; else if (String(r[0]).trim() !== '') text++; });
        return num > text ? 'number' : 'text';
      };
      const yearKind = kinds(C.year), numberKind = kinds(C.course);
      const y0 = Number(tab.slice(0, 4));
      const year = String(add.quarter === 'AU' ? y0 : y0 + 1);
      undo = function() { return clearFromB(target); };
      row = target;
      try {
        if (lastCourse >= 2) sheet.getRange(lastCourse, 2, 1, width - 1).copyTo(sheet.getRange(target, 2, 1, width - 1), { formatOnly: true });
        const put = function(k, v, type) {
          const cell = sheet.getRange(target, k + 1);
          if (type === 'text') cell.setNumberFormat('@');
          if (typeof v === 'number' && (k === C.start || k === C.end) && !/h/i.test(String(cell.getNumberFormat() || ''))) cell.setNumberFormat('h:mm am/pm');
          cell.setValue(type === 'number' ? Number(v) : v);
        };
        put(C.quarter, add.quarter);
        put(C.year, year, yearKind);
        put(C.prefix, label);
        put(C.course, add.number, numberKind);
        if (add.section) put(C.section, add.section);
        if (add.title) put(C.title, add.title);
        put(C.instructor, 'TBA');
        [C.mon, C.tue, C.wed, C.thu, C.fri].forEach(function(k, d) { if (add.x[d]) put(k, 'X'); });
        if (add.startTbd) put(C.start, 'TBD');
        if (add.start !== null) { put(C.start, add.start / 1440); put(C.end, add.end / 1440); }
        SpreadsheetApp.flush();
        const back = read(target);
        const facts = plannerRowFacts_(back.shown), got = slotOf(back);
        const sameType = function(k, type) { return (typeof back.values[k] === 'number') === (type === 'number'); };
        if (facts.quarter !== add.quarter || facts.prefix !== label || facts.number !== add.number || facts.section !== add.section ||
            plannerXDays_(got.slot.days).join() !== add.x.join() || got.slot.start !== add.start || got.slot.end !== add.end ||
            (add.startTbd && got.slot.startText.toUpperCase() !== 'TBD') || !sameType(C.year, yearKind) || !sameType(C.course, numberKind)) {
          problem = course + ' reads back as ' + courseLabel_(back.shown) + ', ' + plannerSlotText_(got.slot) + ', Year and Course # as ' + typeof back.values[C.year] + ' and ' + typeof back.values[C.course];
        } else {
          const message = 'Added to the ' + label + ' planning sheet: ' + add.quarter + ' ' + course + ', in ' + where(target).replace(' of the ' + label + ' planning sheet', '') +
            ', with ' + plannerSlotText_(got.slot) + '.' +
            plannerLog_(ss, access.email, [[label, tab, target, courseLabel_(back.shown), 'Row added', 'blank row', plannerRowText_(headings, back.shown)]]);
          return { ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: message, row: Object.assign({ row: target }, got.out) };
        }
      } catch (x) { problem = String(x && x.stack ? x.stack : x); }
    }
    // A write failed or read back wrong: undo it.
    Logger.log('Planner: a row change (' + kind + ') was not saved, so it was undone: ' + problem);
    let back = false;
    try { back = undo(); } catch (x) { Logger.log('Planner: the row change was not undone: ' + (x && x.stack ? x.stack : x)); }
    if (!back) {
      return refuse('The change could not be saved, and the planner could not put ' + where(row) + ' back as it was. Check that row. The script owner can see why in the script’s executions log.' + PLANNER_RELOAD_, { stale: true });
    }
    return refuse('The change could not be saved, so the planning sheet was left as it was. The script owner can see why in the script’s executions log.');
  } catch (x) {
    Logger.log('Planner: a row change was not saved: ' + (x && x.stack ? x.stack : x));
    let back = !undo;
    try { if (undo) back = undo(); } catch (y) { back = false; }
    return refuse('The change could not be saved. The script owner can see why in the script’s executions log.' + (back ? '' : PLANNER_RELOAD_), { stale: !back });
  }
}

// ---------- Dismissed notes (step 6, sixth part) ----------

/* The forecast spreadsheet's tab that keeps dismissed think-about-it notes (course-planner/PLAN.md, step 6, "Sixth
   Part"): one row each, never deleted, so it is their history. Bring back fills the last two cells. The first dismissal
   makes the tab with its headings, as the first change makes PLANNER_LOG_TAB_. The columns are found by their headings,
   so a column moved by hand is still read. */
const PLANNER_NOTES_TAB_ = 'Planner notes';
const PLANNER_NOTES_HEADINGS_ = ['Id', 'When', 'Who', 'Kind', 'Sheets', 'Year', 'Quarter', 'Rule', 'Note', 'Courses', 'Reason', 'Fingerprint', 'Ended', 'Ended by'];

/* The longest reason a dismissal keeps. */
const PLANNER_REASON_MAX_ = 200;

/* The end of a message that asks for a reload when the page's picture of the notes is out of date. */
const PLANNER_NOTES_RELOAD_ = ' Reload the page to read the planning sheets again; a reload loses Undo, Redo and the list of removed courses.';

/* A date as the page shows it: 2026-12-17. */
function plannerDay_(ms) {
  return typeof ms === 'number' && isFinite(ms) ? Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), 'yyyy-MM-dd') : '';
}

/* The rows of PLANNER_NOTES_TAB_ below its headings, as { row, id, at (milliseconds, or null), when (plannerDay_), who,
   kind, sheets, year, quarter, rule, note, courses, reason, fingerprint, ended }; [] when the tab is missing. Rows with no
   id or kind are left out. */
function plannerNoteRows_(ss) {
  const sh = ss.getSheetByName(PLANNER_NOTES_TAB_);
  if (!sh || sh.getLastRow() < 2) return [];
  const width = Math.max(PLANNER_NOTES_HEADINGS_.length, sh.getLastColumn());
  const values = sh.getRange(1, 1, sh.getLastRow(), width).getValues();
  const head = values[0].map(function(h) { return String(h == null ? '' : h).trim(); });
  const at = {};
  PLANNER_NOTES_HEADINGS_.forEach(function(h, k) { const i = head.indexOf(h); at[h] = i > -1 ? i : k; });
  const text = function(v) { return v == null ? '' : v && typeof v.getTime === 'function' ? String(v.getTime()) : String(v).trim(); };
  return values.slice(1).map(function(v, i) {
    const when = v[at.When], ended = v[at.Ended];
    const ms = when && typeof when.getTime === 'function' ? when.getTime() : null;
    return { row: i + 2, id: text(v[at.Id]), at: ms, when: plannerDay_(ms), who: text(v[at.Who]), kind: text(v[at.Kind]),
      sheets: text(v[at.Sheets]), year: text(v[at.Year]), quarter: text(v[at.Quarter]), rule: text(v[at.Rule]), note: text(v[at.Note]),
      courses: text(v[at.Courses]), reason: text(v[at.Reason]), fingerprint: text(v[at.Fingerprint]),
      ended: !!(ended && (typeof ended.getTime === 'function' || String(ended).trim())), endedAt: at.Ended, endedByAt: at['Ended by'] };
  }).filter(function(n) { return n.id && n.kind; });
}

/* A dismissal as the page receives it: plain text and numbers only, since google.script.run fails on a Date. */
function plannerNoteOut_(n) {
  return { id: n.id, at: n.at, when: n.when, who: n.who, sheets: n.sheets, year: n.year, quarter: n.quarter, rule: n.rule,
    note: n.note, courses: n.courses, reason: n.reason, fingerprint: n.fingerprint };
}

/* Adds one row to PLANNER_NOTES_TAB_, making the tab with its headings first if it is missing. values: by heading. The
   columns are found by their headings, so a column moved by hand still gets its value. */
function plannerNoteWrite_(ss, values, when) {
  const sh = ss.getSheetByName(PLANNER_NOTES_TAB_) || ss.insertSheet(PLANNER_NOTES_TAB_);
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, PLANNER_NOTES_HEADINGS_.length).setValues([PLANNER_NOTES_HEADINGS_]);
  const head = sh.getRange(1, 1, 1, Math.max(PLANNER_NOTES_HEADINGS_.length, sh.getLastColumn())).getValues()[0].map(function(h) { return String(h == null ? '' : h).trim(); });
  const row = head.map(function() { return ''; });
  PLANNER_NOTES_HEADINGS_.forEach(function(h, k) { const i = head.indexOf(h); row[i > -1 ? i : k] = values[h]; });
  const target = sh.getRange(sh.getLastRow() + 1, 1, 1, row.length);
  // Every cell but the time is text, so Sheets cannot read a year such as 2027-28, or a reason, as something else.
  target.setNumberFormats([row.map(function(v) { return v === when ? 'yyyy-mm-dd hh:mm' : '@'; })]);
  target.setValues([row.map(function(v) { return v === when ? v : cfSanitizeCell_(String(v)); })]);
}

/* Ends a row of PLANNER_NOTES_TAB_ (plannerNoteRows_'s n): the time and email in its Ended and Ended by cells. */
function plannerNoteEnd_(ss, n, email) {
  const sh = ss.getSheetByName(PLANNER_NOTES_TAB_);
  // Shown to the minute, as When is; without a format the cell showed only the date (live test, 19 December 2026).
  sh.getRange(n.row, n.endedAt + 1).setNumberFormat('yyyy-mm-dd hh:mm').setValue(new Date());
  sh.getRange(n.row, n.endedByAt + 1).setNumberFormat('@').setValue(email);
}

/* The dismissals in force for a plan year (not brought back), for getPlannerData; [] when none or the tab cannot be
   read, and the reason goes to the executions log. */
function plannerDismissals_(ss, year) {
  try {
    return plannerNoteRows_(ss).filter(function(n) { return n.kind === 'Dismissed' && !n.ended && n.year === year; }).map(plannerNoteOut_);
  } catch (e) {
    Logger.log('Planner: the ' + PLANNER_NOTES_TAB_ + ' tab was not read: ' + (e && e.stack ? e.stack : e));
    return [];
  }
}

/* A reason the planner keeps: one line, 1 to PLANNER_REASON_MAX_ characters after trimming, not starting with a
   character that makes Sheets read a formula. The trimmed text, or null. */
function plannerReasonIn_(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t || t.length > PLANNER_REASON_MAX_ || /[\u0000-\u001f\u007f]/.test(t) || /^[=+\-@]/.test(t)) return null;
  return t;
}

/* Why plannerReasonIn_ refused v, as a sentence. */
function plannerReasonProblem_(v) {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) return 'Type a reason for dismissing the note. Nothing was saved.';
  if (t.length > PLANNER_REASON_MAX_) return 'A reason may have at most ' + PLANNER_REASON_MAX_ + ' characters. Nothing was saved.';
  if (/^[=+\-@]/.test(t)) return 'A reason may not start with =, +, - or @, which Sheets would read as a formula. Nothing was saved.';
  return 'A reason must be one line of text. Nothing was saved.';
}

/* The plan year's sections on every planning sheet, from the year's tab only, and the settings the rules read, as
   buildPlan_ reads them: { sections, settings }. A note the page shows comes from one term, or from the whole year (C1),
   so the tabs of the years before and after are not needed. S1, S4 and S5 do need them, so dismissPlannerNote reads the
   whole plan (buildPlan_) for those. */
function plannerYearContext_(ss, src, year) {
  const s = settings_();
  const sections = [];
  src.sheets.forEach(function(sh) {
    let file;
    try { file = SpreadsheetApp.openById(sh.id); } catch (e) { return; }
    const tab = file.getSheetByName(year);
    if (!tab || tab.getLastRow() < 1) return;
    const range = tab.getRange(1, 1, tab.getLastRow(), Math.max(PLAN_WIDTH_ + 1, tab.getLastColumn()));
    const shown = range.getDisplayValues();
    if (!hasReadersColumn_(shown[0])) return;
    planTabSections_(sh.label, year, range.getValues(), shown, s.exemptRooms || [], false).forEach(function(c) { sections.push(c); });
  });
  return { sections: sections, settings: { prefixes: s.prefixes.map(function(p) { return p.prefix; }), options: planRefRows_(ss, 'Ref_Options'),
    genEd: (s.genEd || []).slice(), genEdRows: planRefRows_(ss, 'Ref_GenEd') } };
}

/* The rule results the page shows for quarter (a term, "AU 2027": the schedule checks and linked courses on the term's
   sections, as PlannerView.gs's results) or for the year itself (C1), from plannerYearContext_. sequence: S1, S4 and S5
   instead, from buildPlan_'s whole plan. */
function plannerNoteResults_(context, year, quarter, sequence) {
  const E = rules_();
  if (sequence) return E.sequenceChecks(context.sections, context.settings).filter(function(r) { return r.quarter === quarter; });
  if (quarter === year) return E.coverageChecks(context.sections, context.settings).filter(function(r) { return r.rule === 'C1'; });
  const inTerm = context.sections.filter(function(c) { return c.quarter + ' ' + c.year === quarter; });
  return E.scheduleChecks(inTerm, context.settings).concat(E.linkedCourses(inTerm, context.settings.prefixes || []));
}

/* Whether access lets its person dismiss, or bring back, a note: the script's owner for a department note; else anyone
   allowed to change one of the note's sheets (Ben, 17 December 2026). */
function plannerMayDismiss_(access, department, sheets) {
  if (department) return !!access.isScriptUser;
  return sheets.some(function(s) { return access.sheets.indexOf(s) > -1; });
}

/**
 * Called by the planner page to dismiss a think-about-it note (PLAN.md, step 6, "Sixth Part"). request: { year (the
 * plan year, such as 2027-28), quarter (the note's quarter, such as AU 2027, or the year for C1, S4 and S5), name and fingerprint
 * (from noteOf in Rules.gs, as the page worked them out), reason (typed) }.
 * It checks the reason and the person's access, then reads the plan year's tabs and works the note's results out again,
 * before taking the script lock, since that read takes seconds and saves wait at most 10 s for the lock. It refuses a
 * note it does not find, one that cannot be dismissed (noteOf's why), one whose fingerprint differs from the page's, and
 * a person who may not dismiss it (plannerMayDismiss_). Under the lock it adds a row to PLANNER_NOTES_TAB_, as text.
 * A change saved between the read and the lock gives a row whose fingerprint no longer matches, so the note simply
 * shows again. Returns { ok, message, record (plannerNoteOut_) or null }, with no Google error text.
 */
function dismissPlannerNote(request) {
  const refuse = function(message) { return { ok: false, message: message, record: null }; };
  const q = request && typeof request === 'object' ? request : {};
  const access = plannerAccess_();
  if (!access.email) return refuse('The planner cannot see which account you are signed in with, so it saved nothing.');
  if (!access.editor) return refuse('You can view this plan but not change it, so you cannot dismiss its notes.');
  const reason = plannerReasonIn_(q.reason);
  if (reason === null) return refuse(plannerReasonProblem_(q.reason));
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = planningSources_(ss);
  const year = typeof q.year === 'string' ? q.year : '';
  if (src.years.indexOf(year) === -1) return refuse('The planner dismisses notes only for the academic years on the Dashboard, so nothing was saved.');
  const quarter = typeof q.quarter === 'string' ? q.quarter : '';
  const y0 = Number(year.slice(0, 4));
  if (quarter !== year && ['AU ' + y0, 'WI ' + (y0 + 1), 'SP ' + (y0 + 1)].indexOf(quarter) === -1) return refuse('That note is not about ' + year + ', so nothing was saved.');
  const name = typeof q.name === 'string' ? q.name : '', fingerprint = typeof q.fingerprint === 'string' ? q.fingerprint : '';
  if (!name || name.length > 2000 || fingerprint.length > 20000) return refuse('The page did not say which note to dismiss, so nothing was saved.');
  const E = rules_();
  let found = null, byId = {};
  try {
    const sequence = /^S[145] ?\|/.test(name);
    const context = sequence ? buildPlan_(ss, { year: year }, access, src) : plannerYearContext_(ss, src, year);
    context.sections.forEach(function(c) { byId[c.id] = c; });
    // Two sections can share a name (the section letter A copied onto two rows), so two notes can too: the one with the
    // page's fingerprint first, then any think-about-it note, then a must-fix one, which gets noteOf's why.
    const named = plannerNoteResults_(context, year, quarter, sequence).map(function(r) { return { r: r, note: E.noteOf(r, byId) }; })
      .filter(function(x) { return x.note.name === name; });
    const think = named.filter(function(x) { return x.r.level === 'think'; });
    found = think.filter(function(x) { return x.note.fingerprint === fingerprint; })[0] || think[0] || named[0] || null;
  } catch (e) {
    Logger.log('Planner: a note was not dismissed: ' + (e && e.stack ? e.stack : e));
    return refuse('The note could not be dismissed. The script owner can see why in the script’s executions log.');
  }
  if (!found) return refuse('That note is no longer there: the planning sheets have changed since the page read them. Nothing was saved.' + PLANNER_NOTES_RELOAD_);
  if (found.note.why) return refuse(found.note.why);
  if (found.note.fingerprint !== fingerprint) {
    return refuse('Something that note checks has changed since the page read the planning sheets, so it was not dismissed.' + PLANNER_NOTES_RELOAD_);
  }
  if (!plannerMayDismiss_(access, found.note.department, found.note.sheets)) {
    return refuse(found.note.department ? 'Only the account the forecast runs as can dismiss a note about the whole department.'
      : 'You may not change any course this note names, so you cannot dismiss it.');
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return refuse('Another change is being saved. Try again in a moment.');
  try {
    const now = E.dismissalOf(found.r, byId, plannerNoteRows_(ss).filter(function(n) { return n.kind === 'Dismissed' && !n.ended; }));
    if (now.record) return { ok: true, message: 'That note was dismissed already, by ' + now.record.who + ' on ' + now.record.when + '.', record: plannerNoteOut_(now.record) };
    const when = new Date();
    const out = { id: Utilities.getUuid(), at: when.getTime(), when: plannerDay_(when.getTime()), who: access.email, sheets: found.note.sheets.join(', '),
      year: year, quarter: quarter, rule: found.r.rule, note: found.note.name, courses: found.r.subject || '', reason: reason, fingerprint: found.note.fingerprint };
    plannerNoteWrite_(ss, { 'Id': out.id, 'When': when, 'Who': out.who, 'Kind': 'Dismissed', 'Sheets': out.sheets, 'Year': out.year, 'Quarter': out.quarter,
      'Rule': out.rule, 'Note': out.note, 'Courses': out.courses, 'Reason': out.reason, 'Fingerprint': out.fingerprint, 'Ended': '', 'Ended by': '' }, when);
    const label = E.ruleInfo(found.r.rule);
    const what = '“' + (label ? label.name : found.r.rule) + '”' + (found.r.subject ? ' for ' + found.r.subject : '');
    return { ok: true, record: out, message: 'Dismissed ' + what + '. ' + (E.yearNotes.indexOf(found.r.rule) > -1
      ? 'It stays dismissed for the rest of ' + year + '.' : 'It comes back if something the rule checks for those courses changes.') };
  } catch (e) {
    Logger.log('Planner: a note was not dismissed: ' + (e && e.stack ? e.stack : e));
    return refuse('The note could not be dismissed. The script owner can see why in the script’s executions log.');
  } finally {
    lock.releaseLock();
  }
}

/**
 * Called by the planner page to bring back a dismissed note. request: { id (the dismissal's id) }. It refuses unless
 * the person may dismiss that note (plannerMayDismiss_, from the row's rule and sheets), and under the script lock it
 * writes the time and the person's email in the row's Ended and Ended by cells. The page also calls it to end an older
 * dismissal of a note that is back (its "Dismissed before" line). Returns { ok, message, id }.
 */
function bringBackPlannerNote(request) {
  const refuse = function(message) { return { ok: false, message: message, id: '' }; };
  const q = request && typeof request === 'object' ? request : {};
  const access = plannerAccess_();
  if (!access.email) return refuse('The planner cannot see which account you are signed in with, so it saved nothing.');
  if (!access.editor) return refuse('You can view this plan but not change it, so you cannot bring back its notes.');
  const id = typeof q.id === 'string' ? q.id : '';
  if (!id || id.length > 64) return refuse('The page did not say which note to bring back, so nothing was saved.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return refuse('Another change is being saved. Try again in a moment.');
  try {
    const n = plannerNoteRows_(ss).filter(function(x) { return x.id === id && x.kind === 'Dismissed'; })[0];
    if (!n) return refuse('That dismissal is no longer on the ' + PLANNER_NOTES_TAB_ + ' tab, so nothing was saved.' + PLANNER_NOTES_RELOAD_);
    const department = rules_().departmentNotes.indexOf(n.rule) > -1;
    const sheets = n.sheets.split(',').map(function(s) { return s.trim(); }).filter(String);
    if (!plannerMayDismiss_(access, department, sheets)) {
      return refuse(department ? 'Only the account the forecast runs as can bring back a note about the whole department.'
        : 'You may not change any course this note names, so you cannot bring it back.');
    }
    if (n.ended) return { ok: true, message: 'That note was brought back already.', id: id };
    plannerNoteEnd_(ss, n, access.email);
    return { ok: true, message: 'Brought back the note' + (n.courses ? ' for ' + n.courses : '') + '.', id: id };
  } catch (e) {
    Logger.log('Planner: a note was not brought back: ' + (e && e.stack ? e.stack : e));
    return refuse('The note could not be brought back. The script owner can see why in the script’s executions log.');
  } finally {
    lock.releaseLock();
  }
}

// ---------- Ready to submit (step 6, sixth part; Ben, 17 and 19 December 2026) ----------

/* The longest copy of the rows a Ready mark keeps: a Sheets cell can have at most 50,000 characters. */
const PLANNER_READY_MAX_ = 45000;

/* The Ready mark in force for a sheet and plan year: the newest Ready row of PLANNER_NOTES_TAB_ that has not ended, or
   null. rows: plannerNoteRows_. */
function plannerReadyMark_(rows, sheet, year) {
  let found = null;
  rows.forEach(function(n) {
    if (n.kind !== 'Ready' || n.ended || n.sheets !== sheet || n.year !== year) return;
    if (!found || (Number(n.at) || 0) > (Number(found.at) || 0)) found = n;
  });
  return found;
}

/* A Ready mark as the page receives it: plain text and numbers only. */
function plannerReadyOut_(n) {
  return { id: n.id, at: n.at, when: n.when, who: n.who, sheet: n.sheets, year: n.year };
}

/* The changes made through the planner to a sheet's tab after a time (milliseconds): the Planner changes rows, as
   { key (readyLogKey of the Course cell), who }. [] when the tab is missing. Columns are found by their headings. */
function plannerChangesSince_(ss, sheet, tab, after) {
  const log = ss.getSheetByName(PLANNER_LOG_TAB_);
  if (!log || log.getLastRow() < 2) return [];
  const range = log.getRange(1, 1, log.getLastRow(), Math.max(PLANNER_LOG_HEADINGS_.length, log.getLastColumn()));
  const values = range.getValues(), shown = range.getDisplayValues();
  const head = shown[0].map(function(h) { return String(h == null ? '' : h).trim(); });
  const at = {};
  PLANNER_LOG_HEADINGS_.forEach(function(h, k) { const i = head.indexOf(h); at[h] = i > -1 ? i : k; });
  const V = planView_(rules_());
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const when = values[i][at.When], d = shown[i];
    if (!when || typeof when.getTime !== 'function' || when.getTime() <= after) continue;
    if (String(d[at.Sheet]).trim() !== sheet || String(d[at.Tab]).trim() !== tab) continue;
    out.push({ key: V.readyLogKey(d[at.Course]), who: String(d[at.Who]).trim() });
  }
  return out;
}

/* The Ready mark of the plan's focus sheet and year: { mark (plannerReadyOut_) or null, changed: [{ name, kind, who }] }.
   changed compares the rows as buildPlan_ read them (readyDigests) with the copy the mark kept (readyChanges); who lists
   the people whose changes through the planner after the mark name the course. A copy that cannot be read, or whose
   entries are not lists, gives broken: true and no list. rows: plannerNoteRows_. */
function plannerReady_(ss, plan, rows) {
  const n = plannerReadyMark_(rows, plan.focus, plan.year);
  if (!n) return { mark: null, changed: [] };
  let kept = null;
  try { kept = JSON.parse(n.fingerprint); } catch (e) { kept = null; }
  const lists = function(x) { return Object.keys(x).every(function(k) { return Array.isArray(x[k]); }); };
  if (!kept || typeof kept !== 'object' || Array.isArray(kept) || !lists(kept)) return { mark: plannerReadyOut_(n), changed: [], broken: true };
  const V = planView_(rules_());
  const changes = V.readyChanges(kept, V.readyDigests(plan, plan.sections));
  const log = changes.length ? plannerChangesSince_(ss, plan.focus, plan.year, Number(n.at) || 0) : [];
  return { mark: plannerReadyOut_(n), changed: changes.map(function(x) {
    const key = V.readyLogKey(x.name), who = [];
    log.forEach(function(l) { if (l.key === key && l.who && who.indexOf(l.who) === -1) who.push(l.who); });
    return { name: x.name, kind: x.kind, who: who };
  }) };
}

/* plannerReady_ for getPlannerData: when PLANNER_NOTES_TAB_ or PLANNER_LOG_TAB_ cannot be read, no mark and a sentence
   that says so; the reason goes to the executions log. */
function plannerReadyFor_(ss, plan) {
  try {
    return plannerReady_(ss, plan, plannerNoteRows_(ss));
  } catch (e) {
    Logger.log('Planner: the Ready mark was not read: ' + (e && e.stack ? e.stack : e));
    return { mark: null, changed: [], error: 'Whether ' + plan.focus + ' ' + plan.year + ' is marked ready could not be read. The script owner can see why in the script\u2019s executions log.' };
  }
}

/* readyDigests of one sheet's year tab, read now (src.sheets' entry file): markPlannerReady's second read, under the
   lock. The cells are read as buildPlan_ reads them, so rows that did not change give the same digests. */
function plannerTabDigests_(file, year) {
  const tab = SpreadsheetApp.openById(file.id).getSheetByName(year);
  if (!tab || tab.getLastRow() < 1) return {};
  const range = tab.getRange(1, 1, tab.getLastRow(), Math.max(PLAN_WIDTH_ + 1, tab.getLastColumn()));
  const shown = range.getDisplayValues();
  if (!hasReadersColumn_(shown[0])) return {};
  const sections = planTabSections_(file.label, year, range.getValues(), shown, settings_().exemptRooms || [], true);
  return planView_(rules_()).readyDigests({ focus: file.label, year: year }, sections);
}

/**
 * Called by the planner page to mark a sheet's plan year ready to submit, or, with again, to mark it ready again
 * (PLAN.md, step 6, "Sixth Part"). request: { sheet (a planning sheet's label, the page's focus), year (the plan year),
 * again (the id of the mark in force, for "Mark ready again"; else '') }.
 * It checks that the person may change the sheet, then reads the plan as getPlannerData does (buildPlan_) before taking
 * the script lock, since that read takes seconds. It refuses while a must-fix note or a course waiting for a time
 * blocks the year (readyBlockers in PlannerView.gs, which the page's button also uses). Under the lock it reads the
 * year's tab again and refuses if any row differs from the first read; then it adds a Ready row to PLANNER_NOTES_TAB_
 * with a copy of the rows (readyDigests, as JSON in the Fingerprint cell), and with again ends the mark it replaces.
 * Returns { ok, message, mark (plannerReadyOut_) or null }, with no Google error text, and already: true when someone
 * else's mark was in force, so the page cannot tell what changed since it.
 */
function markPlannerReady(request) {
  const refuse = function(message) { return { ok: false, message: message, mark: null }; };
  const q = request && typeof request === 'object' ? request : {};
  const access = plannerAccess_();
  if (!access.email) return refuse('The planner cannot see which account you are signed in with, so it saved nothing.');
  if (!access.editor) return refuse('You can view this plan but not change it, so you cannot mark it ready.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = planningSources_(ss);
  const sheet = typeof q.sheet === 'string' ? q.sheet : '', year = typeof q.year === 'string' ? q.year : '';
  const again = typeof q.again === 'string' ? q.again : '';
  const file = src.sheets.filter(function(x) { return x.label === sheet; })[0];
  if (!file || again.length > 64) return refuse('The page did not say which planning sheet to mark ready, so nothing was saved.');
  if (src.years.indexOf(year) === -1) return refuse('The planner marks only the academic years on the Dashboard ready, so nothing was saved.');
  if (access.sheets.indexOf(sheet) === -1) return refuse('You may not change the ' + sheet + ' planning sheet, so you cannot mark it ready.');
  const what = sheet + ' ' + year;
  const V = planView_(rules_());
  let digests = '';
  try {
    const plan = buildPlan_(ss, { prefix: sheet, year: year }, access, src);
    if (plan.focus !== sheet || plan.year !== year) return refuse('The plan for ' + what + ' could not be read, so it was not marked ready.');
    const blocks = V.readyBlockers(plan, plan.sections);
    if (blocks.text) return refuse(what + ' cannot be marked ready yet: ' + blocks.text + '.' + PLANNER_NOTES_RELOAD_);
    const kept = V.readyDigests(plan, plan.sections);
    // A tab that is missing, on the old layout, or with no course rows has nothing to keep a copy of.
    if (!Object.keys(kept).length) return refuse('The planner found no course rows on the ' + year + ' tab of the ' + sheet + ' planning sheet, so it did not mark the year ready.');
    digests = JSON.stringify(kept);
  } catch (e) {
    Logger.log('Planner: a year was not marked ready: ' + (e && e.stack ? e.stack : e));
    return refuse('The year could not be marked ready. The script owner can see why in the script\u2019s executions log.');
  }
  if (digests.length > PLANNER_READY_MAX_) return refuse(what + ' has too many rows for the ' + PLANNER_NOTES_TAB_ + ' tab to keep a copy, so it was not marked ready.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return refuse('Another change is being saved. Try again in a moment.');
  try {
    if (JSON.stringify(plannerTabDigests_(file, year)) !== digests) {
      return refuse('A row of ' + what + ' changed while the planner checked the year, so it was not marked ready. Try again in a moment.');
    }
    const now = plannerReadyMark_(plannerNoteRows_(ss), sheet, year);
    if (now && now.id !== again) {
      if (again) return refuse('The Ready mark of ' + what + ' has changed since the page read it, so nothing was saved.' + PLANNER_NOTES_RELOAD_);
      return { ok: true, already: true, message: what + ' was marked ready already, by ' + now.who + ' on ' + now.when + '.', mark: plannerReadyOut_(now) };
    }
    const kept = JSON.parse(digests);
    const rows = Object.keys(kept).reduce(function(n, k) { return n + kept[k].length; }, 0);
    const when = new Date();
    const out = { id: Utilities.getUuid(), at: when.getTime(), when: plannerDay_(when.getTime()), who: access.email, sheet: sheet, year: year };
    plannerNoteWrite_(ss, { 'Id': out.id, 'When': when, 'Who': out.who, 'Kind': 'Ready', 'Sheets': sheet, 'Year': year, 'Quarter': '', 'Rule': '',
      'Note': 'Ready | ' + sheet + ' | ' + year, 'Courses': rows + (rows === 1 ? ' row' : ' rows'), 'Reason': '', 'Fingerprint': digests, 'Ended': '', 'Ended by': '' }, when);
    // The new mark is written first, so a failure in between leaves the year marked.
    if (now) plannerNoteEnd_(ss, now, access.email);
    return { ok: true, mark: out, message: now ? 'Marked ' + what + ' ready again, with its rows as they are now.'
      : 'Marked ' + what + ' ready to submit. Everyone who opens the planner sees the mark, with your email.' };
  } catch (e) {
    Logger.log('Planner: a year was not marked ready: ' + (e && e.stack ? e.stack : e));
    return refuse('The year could not be marked ready. The script owner can see why in the script\u2019s executions log.');
  } finally {
    lock.releaseLock();
  }
}

/**
 * Called by the planner page for Not ready: ends a Ready mark. request: { id (the mark's id) }. It refuses unless the
 * person may change the mark's sheet, and under the script lock writes the time and the person's email in the row's
 * Ended and Ended by cells. Returns { ok, message, id }.
 */
function endPlannerReady(request) {
  const refuse = function(message) { return { ok: false, message: message, id: '' }; };
  const q = request && typeof request === 'object' ? request : {};
  const access = plannerAccess_();
  if (!access.email) return refuse('The planner cannot see which account you are signed in with, so it saved nothing.');
  if (!access.editor) return refuse('You can view this plan but not change it, so you cannot take its Ready mark away.');
  const id = typeof q.id === 'string' ? q.id : '';
  if (!id || id.length > 64) return refuse('The page did not say which Ready mark to take away, so nothing was saved.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return refuse('Another change is being saved. Try again in a moment.');
  try {
    const n = plannerNoteRows_(ss).filter(function(x) { return x.id === id && x.kind === 'Ready'; })[0];
    if (!n) return refuse('That Ready mark is no longer on the ' + PLANNER_NOTES_TAB_ + ' tab, so nothing was saved.' + PLANNER_NOTES_RELOAD_);
    if (access.sheets.indexOf(n.sheets) === -1) return refuse('You may not change the ' + n.sheets + ' planning sheet, so you cannot take its Ready mark away.');
    if (n.ended) return { ok: true, message: 'That Ready mark was taken away already.', id: id };
    plannerNoteEnd_(ss, n, access.email);
    return { ok: true, message: n.sheets + ' ' + n.year + ' is no longer marked ready.', id: id };
  } catch (e) {
    Logger.log('Planner: a Ready mark was not taken away: ' + (e && e.stack ? e.stack : e));
    return refuse('The Ready mark could not be taken away. The script owner can see why in the script\u2019s executions log.');
  } finally {
    lock.releaseLock();
  }
}

/* For the Conflict Report and Data Check: a function that gives a rule result the text of the dismissal that applies to
   it (dismissalOf in Rules.gs), "Dismissed: reason (who, date)", or ''. byId: section id -> section, as the report has
   them. When the Planner notes tab cannot be read, every result gets '' and the reason goes to the executions log. */
function plannerDismissalMarks_(ss) {
  let records = [];
  try {
    records = plannerNoteRows_(ss).filter(function(n) { return n.kind === 'Dismissed' && !n.ended; });
  } catch (e) {
    Logger.log('Planner: the ' + PLANNER_NOTES_TAB_ + ' tab was not read for a report: ' + (e && e.stack ? e.stack : e));
  }
  const E = rules_();
  const mark = function(r, byId) {
    // A must-fix result never has a dismissal: dismissalOf gives none for a note noteOf says cannot be dismissed.
    if (!records.length) return '';
    const d = E.dismissalOf(r, byId, records).record;
    return d ? 'Dismissed: ' + d.reason + ' (' + d.who + ', ' + d.when + ')' : '';
  };
  mark.rules = records.map(function(n) { return n.rule; });
  return mark;
}
