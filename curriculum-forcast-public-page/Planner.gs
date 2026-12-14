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
 * writes a section's # TAs and # Readers to its planning sheet (step 6, first part); moves are not written yet.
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
 * the moves it has not saved. Each change is recorded on PLANNER_LOG_TAB_.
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
    const reload = ' Reload the page to read the planning sheet again; moves made in the planner are not saved, and a reload loses them.';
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
    let message = 'Saved to the ' + label + ' planning sheet: ' + [after.facts.prefix, after.facts.number, after.facts.section].filter(String).join(' ') + ' now has ' + said + '.';
    try {
      const log = ss.getSheetByName(PLANNER_LOG_TAB_) || ss.insertSheet(PLANNER_LOG_TAB_);
      if (log.getLastRow() === 0) log.appendRow(PLANNER_LOG_HEADINGS_);
      fields.forEach(function(f) {
        log.appendRow([new Date(), access.email, label, tab, row, cfSanitizeCell_(logCourse), PLANNER_FIELDS_[f], cfSanitizeCell_(before.facts[f]), cfSanitizeCell_(after.facts[f])]);
      });
    } catch (e) {
      Logger.log('Planner: a change was saved but not recorded on ' + PLANNER_LOG_TAB_ + ': ' + (e && e.stack ? e.stack : e));
      message += ' It was not recorded on the ' + PLANNER_LOG_TAB_ + ' tab; the script owner can see why in the executions log.';
    }
    return { ok: true, conflict: false, sameCourse: true, message: message, row: after.reply };
  } catch (e) {
    Logger.log('Planner: a change was not saved: ' + (e && e.stack ? e.stack : e));
    return refuse('The change could not be saved. The script owner can see why in the script\u2019s executions log.');
  } finally {
    lock.releaseLock();
  }
}
