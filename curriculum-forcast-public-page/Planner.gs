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
 * doGet in Code.gs serves the page at ?page=planner. getPlannerData returns the plan (PlanModel.gs); nothing writes one yet.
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
