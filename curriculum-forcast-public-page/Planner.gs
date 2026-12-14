/**
 * The course planner page (course-planner/PLAN.md, step 4). This first part is the check on a deployed page:
 *   1. the rule engine reaches the page, sent two ways (written into a script, and as escaped text), and gives the
 *      same results there as on the server;
 *   2. the email of a visitor who is not the owner reaches the script, and the editor check works.
 * doGet in Code.gs serves the page at ?page=planner. Nothing here reads or writes a plan yet.
 */

/* The page, with the engine and a few made-up sections written into it. */
function plannerPage_() {
  const tpl = HtmlService.createTemplateFromFile('Planner');
  const sample = plannerSample_();
  tpl.engineSource = plannerEngineSource_();
  tpl.engineJson = plannerEngineJson_();
  tpl.sampleJson = cfSafeJsonForScript_(sample);
  tpl.expectedJson = cfSafeJsonForScript_(rules_().scheduleChecks(sample.sections, sample.settings));
  const dept = settings_().department;
  return tpl.evaluate()
    .setTitle((dept ? dept + ' ' : '') + 'Course Planner')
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
 * Who is asking: the email the script sees, and the planning sheets that email can edit or owns. A blank email (the
 * visitor's address hidden) can edit nothing. Editors come from getEditors(), whose reference does not say whether it
 * lists people who edit only through a Google group or a link shared with all of UW; the deployed check finds out.
 */
function plannerAccess_() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const runsAs = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  const out = { email: email, isScriptUser: !!email && email === runsAs, sheets: [], editor: false };
  if (!email) return out;
  planningSources_(SpreadsheetApp.getActiveSpreadsheet()).sheets.forEach(function(s) {
    let file;
    try { file = SpreadsheetApp.openById(s.id); } catch (e) { return; }
    const people = file.getEditors().map(function(u) { return String(u.getEmail() || '').toLowerCase(); });
    const owner = file.getOwner();
    if (owner) people.push(String(owner.getEmail() || '').toLowerCase());
    if (people.indexOf(email) > -1) out.sheets.push(s.label);
  });
  out.editor = out.sheets.length > 0;
  return out;
}

/*
 * Called by the planner page. Returns who the script sees and how long the check took. It never returns sheet IDs
 * or anyone else's address, and it returns no plan to someone who cannot edit a planning sheet. In this first part
 * it returns no plan to anyone.
 */
function getPlannerData() {
  const started = Date.now();
  const access = plannerAccess_();
  return { access: access, plan: null, ms: Date.now() - started };
}
