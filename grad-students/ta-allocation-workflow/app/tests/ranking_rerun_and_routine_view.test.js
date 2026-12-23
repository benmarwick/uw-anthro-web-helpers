'use strict';

/**
 * 1. A second ranking run keeps the coordinator's earlier work (real runRankingForCycle_ on in-memory tabs).
 * 2. The Workbench button previews first, saves once, and opens Course Fill & Ranked Pool.
 * 3. The Routine view of the Task Table: buttons named by the next-step line stay visible; no "&amp;" in labels.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
const cfg = require(path.join(APP, 'Config.gs'));

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  PASS: ' + name); }
  catch (e) { failed++; console.error('  FAIL: ' + name + '\n        ' + (e.stack || e)); }
}

function application(id, first, extra) {
  return Object.assign({
    Application_ID: id, Cycle_ID: '2027-28', Status: 'SUBMITTED', First_Name: first, Last_Name: 'Test',
    Student_Email: first.toLowerCase() + '@uw.edu', Program: 'Sociocultural Anthropology', Seniority: 'PhD Student',
    Prior_TA_Count: 0, Submitted_At: '2027-02-0' + id.slice(1) + 'T10:00:00Z', Academic_Alert: 'NO'
  }, extra || {});
}

/** SheetAdmin and RankingEngine with tabs held in memory. */
function server(overrides) {
  const tables = Object.assign({
    Cycles: [{ Cycle_ID: '2027-28', Status: 'OPEN', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }],
    Applications: [application('A1', 'Ana'), application('A2', 'Ben'), application('A3', 'Cam')],
    Application_Eligibility: [], Course_Criteria_Map: [], Criteria_Catalog: [], Courses: [],
    Assignments: [], Ranked_Applicants: [], Assignment_Decision_Log: [], Academic_Progress_Actions: []
  }, overrides && overrides.tables);
  const audit = [];
  const ctx = {
    console: console,
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => (overrides && overrides.settings) || {},
    readTabObjects_: (name) => (tables[name] || []).map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 })),
    readLiveForecastRows_: () => (overrides && overrides.forecast) || [
      { Prefix: 'ANTH', 'Course #': '101', Quarter: 'Autumn', Year: '2027', '# TAs': 1 },
      { Prefix: 'ANTH', 'Course #': '102', Quarter: 'Autumn', Year: '2027', '# TAs': 1 }
    ],
    effectiveFundedFlags_: (a) => ({ AU: a.Funded_AU === 'YES', WI: false, SP: false }),
    appendTabObject_: (name, row) => { tables[name].push(Object.assign({}, row)); },
    getTab_: (name) => ({
      getLastRow: () => tables[name].length + 1,
      getRange: () => ({
        clearContent: () => { tables[name] = []; },
        setValues: (rows) => { tables[name] = rows.map(r => Object.fromEntries(cfg.SHEET_SCHEMAS_[name].map((h, i) => [h, r[i]]))); }
      }),
      deleteRow: (n) => { tables[name].splice(n - 2, 1); }
    }),
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    logAudit_: (action) => audit.push(action),
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    readExcludedCourseFillMap_: cfg.readExcludedCourseFillMap_,
    filterExcludedCourseFill_: cfg.filterExcludedCourseFill_
  };
  vm.createContext(ctx);
  vm.runInContext(read('RankingEngine.gs') + '\n' + read('SheetAdmin.gs'), ctx);
  return { ctx: ctx, tables: tables, audit: audit };
}
const slots = (t) => t.Assignments.map(a => a.Course_Code + '#' + a.Slot_Index + ':' + a.TA_Email).sort();
const poolRow = (t, course, email) => t.Ranked_Applicants.find(r => r.Course === course && r.Email === email);
const decision = (action, course, email, version) => ({
  Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: course, Student_Email: email, Student_Name: email.split('@')[0],
  Action_Type: action, Version_Number: version, Recorded_At: '2027-03-0' + version
});
const assignment = (course, slot, email, extra) => Object.assign({
  Assignment_ID: course + slot, Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: course, Slot_Index: slot,
  TA_Email: email, TA_Name: email.split('@')[0] + ' Test', Assignment_Status: 'PROPOSED', Assignment_Source: 'Open Pool'
}, extra || {});

console.log('Ranking runs and the Routine Task Table');

test('First run: the preview saves nothing; the run fills the ranked pool and one place per course', () => {
  const s = server();
  const preview = s.ctx.previewRankingForCycle('2027-28', {});
  assert.strictEqual(s.tables.Assignments.length + s.tables.Ranked_Applicants.length + s.audit.length, 0);
  assert.strictEqual(preview.summary.newSlotsKeepAll, 2);
  assert.strictEqual(preview.previewSlots.length, 2);
  const run = s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert.strictEqual(run.summary.addedSlots, 2);
  assert.deepStrictEqual(slots(s.tables), ['ANTH 101#1:ana@uw.edu', 'ANTH 102#1:ben@uw.edu']);
  assert.strictEqual(s.tables.Ranked_Applicants.length, 6, 'All three applicants are ranked for both courses');
});

test('Second run with nothing changed adds nothing and leaves the pool the same', () => {
  const s = server();
  s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  const before = JSON.stringify([slots(s.tables), s.tables.Ranked_Applicants]);
  const again = s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert.strictEqual(again.summary.addedSlots, 0);
  assert.strictEqual(JSON.stringify([slots(s.tables), s.tables.Ranked_Applicants]), before);
});

test('A student who already has a place is not given a second one in the same quarter', () => {
  const s = server({ tables: { Assignments: [assignment('ANTH 102', 1, 'ana@uw.edu', { Assignment_Status: 'ACCEPTED' })] } });
  s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert.deepStrictEqual(slots(s.tables), ['ANTH 101#1:ben@uw.edu', 'ANTH 102#1:ana@uw.edu']);
  assert.strictEqual(poolRow(s.tables, 'ANTH 102', 'ana@uw.edu').Appointment_Status, 'Appoint');
  assert.strictEqual(poolRow(s.tables, 'ANTH 101', 'ana@uw.edu').Appointment_Status, 'Waitlist');
});

test('Moved to the waitlist and removed from the course are both followed; a later assignment decision wins', () => {
  const s = server({ tables: { Assignment_Decision_Log: [
    decision('MOVE_TO_WAITLIST', 'ANTH 101', 'ana@uw.edu', 1),
    decision('REMOVE_FROM_COURSE', 'ANTH 101', 'ben@uw.edu', 1)
  ] } });
  const preview = s.ctx.previewRankingForCycle('2027-28', {});
  assert.deepStrictEqual(Array.from(preview.keptDecisions, k => k.student + ': ' + k.decision), ['ana: kept on the waitlist', 'ben: removed from the course']);
  s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert(slots(s.tables).includes('ANTH 101#1:cam@uw.edu'));
  assert.strictEqual(poolRow(s.tables, 'ANTH 101', 'ana@uw.edu').Assignment_Type, 'Waitlist (Manual Override)');
  assert.strictEqual(poolRow(s.tables, 'ANTH 101', 'ben@uw.edu'), undefined);

  const later = server({ tables: { Assignment_Decision_Log: [
    decision('REMOVE_FROM_COURSE', 'ANTH 101', 'ana@uw.edu', 1), decision('ASSIGN_TO_SLOT', 'ANTH 101', 'ana@uw.edu', 2)
  ] } });
  later.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert(slots(later.tables).includes('ANTH 101#1:ana@uw.edu'));
});

test('A course deleted from Course Fill does not come back', () => {
  const s = server({ settings: { EXCLUDED_COURSE_FILL_JSON: JSON.stringify({ '2027-28': { 'AU|ANTH101': true } }) } });
  assert(Object.keys(cfg.readExcludedCourseFillMap_({ EXCLUDED_COURSE_FILL_JSON: '{"2027-28":{"AU|ANTH101":true}}' })).length, 'The setting name in this test is the real one');
  s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert.deepStrictEqual(slots(s.tables), ['ANTH 102#1:ana@uw.edu']);
});

test('Replacing drafts removes only clean drafts, and the preview count matches the run', () => {
  const rows = [assignment('ANTH 101', 1, 'cam@uw.edu'), assignment('ANTH 102', 1, 'ana@uw.edu', { GPC_Notes: 'Keep' })];
  const s = server({ tables: { Assignments: rows } });
  const preview = s.ctx.previewRankingForCycle('2027-28', {});
  assert.strictEqual(preview.summary.newSlotsKeepAll, 0);
  assert.strictEqual(preview.summary.newSlotsIfReplace, 1);
  assert.strictEqual(preview.previewSlotsIfReplace[0].taEmail, 'ben@uw.edu');
  const run = s.ctx.runRankingForCycleFromLaunch('2027-28', { replaceUnsentProposed: true });
  assert.strictEqual(run.summary.addedSlots, 1);
  assert.deepStrictEqual(slots(s.tables), ['ANTH 101#1:ben@uw.edu', 'ANTH 102#1:ana@uw.edu']);
});

test('A hand-assigned student who is not an applicant keeps their row in the pool', () => {
  const s = server({ tables: {
    Assignments: [assignment('ANTH 101', 1, 'zoe@uw.edu', { Assignment_Source: 'Manual Override' })],
    Ranked_Applicants: [{ Cycle_ID: '2027-28', Quarter: 'AUT27', Course: 'ANTH 101', Email: 'zoe@uw.edu', Applicant_Name: 'Zoe Test', Appointment_Status: 'Appoint' }]
  } });
  s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert(poolRow(s.tables, 'ANTH 101', 'zoe@uw.edu'));
  assert.strictEqual(slots(s.tables).filter(x => x.startsWith('ANTH 101')).length, 1);
});

test('The preview gives separate warnings for keeping and for replacing drafts', () => {
  const s = server({
    forecast: [{ Prefix: 'ANTH', 'Course #': '101', Quarter: 'Autumn', Year: '2027', '# TAs': 1 }],
    tables: {
      Applications: [application('A1', 'Ana'), application('A2', 'Fay', { Funded_AU: 'YES' })],
      Assignments: [assignment('ANTH 101', 1, 'ana@uw.edu')]
    }
  });
  const preview = s.ctx.previewRankingForCycle('2027-28', {});
  assert.deepStrictEqual(Array.from(preview.warnings, w => w.email), ['fay@uw.edu'], 'Her only course is taken by a draft');
  assert.strictEqual(preview.warningsIfReplace.length, 0);
  assert.strictEqual(preview.previewSlotsIfReplace[0].taEmail, 'fay@uw.edu');
});

test('Current behaviour: a declined slot is left for the coordinator, and that student can still be proposed elsewhere', () => {
  const s = server({ tables: { Assignments: [assignment('ANTH 101', 1, 'ana@uw.edu', { Assignment_Status: 'DECLINED' })] } });
  s.ctx.runRankingForCycleFromLaunch('2027-28', {});
  assert.deepStrictEqual(slots(s.tables), ['ANTH 101#1:ana@uw.edu', 'ANTH 102#1:ana@uw.edu']);
});

test('No applications: the run adds nothing', () => {
  const s = server({ tables: { Applications: [] } });
  assert.strictEqual(s.ctx.runRankingForCycleFromLaunch('2027-28', {}).summary.addedSlots, 0);
});

// ----- Workbench button -----
function pageFunction(html, name) {
  const start = html.search(new RegExp('\\n    (async )?function ' + name + '\\('));
  assert(start !== -1, name + ' is on the page');
  return html.slice(start, html.indexOf('\n    }\n', start) + 7);
}
function workbenchPage(dirty) {
  const html = read('WorkbenchPage.html');
  const els = {};
  const el = (id) => els[id] || (els[id] = { id: id, open: false, checked: false, focus() {}, classList: { add() { els[id].open = true; }, remove() { els[id].open = false; } } });
  const calls = [];
  const notices = [];
  const runner = (ok, bad) => ({
    withSuccessHandler: (f) => runner(f, bad), withFailureHandler: (f) => runner(ok, f),
    previewRankingForCycle: (cid, o) => calls.push({ fn: 'preview', cid, o, ok, bad }),
    runRankingForCycleFromLaunch: (cid, o) => calls.push({ fn: 'run', cid, o, ok, bad })
  });
  const ctx = {
    document: { getElementById: el }, google: { script: { run: runner() } }, DIRTY_IDS: new Set(dirty || []),
    WB: { cycle: { Cycle_ID: '2027-28' }, workbenchApplications: [{ fundingStatus: 'PENDING_OCR' }] }, ACTIVE_CYCLE_ID: '2027-28',
    esc: (v) => String(v === undefined || v === null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;'), yearName: (y) => y,
    studentProfileLink: (n) => '<a>' + n + '</a>', setBtnBusy() {}, setActionBanner: (type, text) => notices.push(type + ': ' + text),
    loadWorkbench: (cid, b, done, fresh) => { calls.push({ fn: 'load', cid, fresh }); done(); }, switchTab: (t) => calls.push({ fn: 'tab', t })
  };
  vm.createContext(ctx);
  vm.runInContext('let RANKING_PREVIEW = null; let RANKING_SAVING = false;' + ['countWhere', 'plural', 'setRankingStatus', 'closeRankingModal', 'rankingReplacesDrafts',
    'rankingSlotsTableHtml', 'rankingPreviewHtml', 'renderRankingPreview', 'openRankingPreview', 'confirmRanking'].map(n => pageFunction(html, n)).join('\n'), ctx);
  return { ctx, els, calls, notices };
}
const PREVIEW = {
  cycleId: '2027-28', readiness: { submittedCount: 3, forecastCourseCount: 2, forecastSlotCount: 2, policy37BlockedCount: 1 },
  summary: { newSlotsKeepAll: 1, newSlotsIfReplace: 2, existingSlotCount: 1, protectedSlotCount: 0, replaceableProposedCount: 1, keptDecisionCount: 1 },
  warnings: [{ message: 'Dee has guaranteed funding for AU but could not be placed.' }],
  keptDecisions: [{ student: 'Ana', course: 'ANTH 101', quarter: 'AUT27', decision: 'kept on the waitlist' }],
  previewSlots: [{ quarter: 'AUT27', course: 'ANTH 102', slotIndex: 1, taName: 'Ben', taEmail: 'ben@uw.edu' }], previewSlotsIfReplace: [],
  displacements: [{ course: 'ANTH 102', quarter: 'AUT27', fundedStudent: 'Ben', displacedStudent: 'Eli' }], displacementsIfReplace: [], warningsIfReplace: []
};

test('Workbench: preview, save once, reload fresh and open Course Fill & Ranked Pool', () => {
  const p = workbenchPage();
  p.ctx.openRankingPreview({});
  assert.strictEqual(p.calls[0].fn, 'preview');
  p.calls[0].ok(PREVIEW);
  assert(p.els.rankingModal.open);
  const body = p.els.rankingModalBody.innerHTML;
  ['3 submitted applications', '1 draft assignment is', '1 funding letter has not been read yet', 'could not be placed', '1 applicant is left out because of UW Policy 3.7', '1 earlier decision', 'Ben instead of Eli']
    .forEach(t => assert(body.includes(t), 'Preview says: ' + t));
  p.els.chkRankingReplace.checked = true;
  p.ctx.renderRankingPreview();
  assert(!/could not be placed|instead of Eli/.test(p.els.rankingModalBody.innerHTML), 'Ticking Replace shows the warnings of that choice');
  p.els.chkRankingReplace.checked = false;
  p.ctx.confirmRanking({});
  p.ctx.confirmRanking({});
  assert.strictEqual(p.calls.filter(c => c.fn === 'run').length, 1, 'A double click saves once');
  p.ctx.closeRankingModal();
  assert(p.els.rankingModal.open, 'The dialog stays open while saving');
  p.calls[1].ok({ summary: { addedSlots: 1 } });
  assert(!p.els.rankingModal.open);
  assert.deepStrictEqual(p.calls.slice(2).map(c => c.fn + (c.t || c.fresh || '')), ['loadtrue', 'tabfill']);
});

test('Workbench: a failed save keeps the dialog open; unsaved edits stop the ranking', () => {
  const p = workbenchPage();
  p.ctx.openRankingPreview({});
  p.calls[0].ok(PREVIEW);
  p.ctx.confirmRanking({});
  p.calls[1].bad(new Error('Lock timeout'));
  assert(p.els.rankingModal.open && p.els.rankingModalStatus.textContent.includes('Lock timeout'));
  const d = workbenchPage(['ASG-1']);
  d.ctx.openRankingPreview({});
  assert.strictEqual(d.calls.length, 0);
  assert(d.notices[0].startsWith('err: Save your edited assignment rows first.'));
});

// ----- Routine Task Table -----
const launch = read('LaunchPage.html');

test('Resource labels are plain text: no HTML entity is escaped twice', () => {
  const labels = launch.match(/label: '[^']*'/g);
  assert(labels.length > 20);
  assert.deepStrictEqual(labels.filter(l => /&(amp|lt|gt|quot|rarr|#\d+);/.test(l)), []);
  assert(launch.includes("label: 'ASE Part I Sections C & D'"));
});

test('Every button the next-step line names is in the Routine view when the line names it', () => {
  const banner = pageFunction(launch, 'buildTaskNextStepHtml');
  const buttons = launch.split('\n').filter(l => /class="btn /.test(l));
  // Shown only when the line asks for them; the condition is checked here.
  const conditional = { 'Preview A2 MyGrad Sync': "(noStudentsLoaded ? '' : ' uw-adv-only')", 'Preview Funding Ledger Queue': "(fundingToVerify ? '' : ' uw-adv-only')" };
  const named = ['Preview A2 MyGrad Sync', 'Sync Continuing Roster from MyGrad', 'Sync MyGrad IDs', 'Preview Verification Queue', 'Open Pending Requests (ASE Document Editor)',
    'Publish Official ASE Document', 'Open ASE Document Editor', 'Preview Funding Ledger Queue', 'Open Workbench to Verify', 'Open Workbench', 'Send Annual TA Offers', 'Open Annual Review',
    'Open Workbench to Send Course Notices', 'Open Job Descriptions on Workbench', 'Open Check-In Responses on Workbench', 'Open Roster', 'Open Release', 'Launch Pending Evaluations', 'Sync Statuses & PDFs Back'];
  named.forEach(label => {
    assert(banner.includes(label), 'The next-step line names ' + label);
    const line = buttons.find(l => l.includes('>' + label) || l.includes('▸ ' + label) || l.includes('▶ ' + label.replace('&', '&amp;')));
    assert(line, 'Button exists: ' + label);
    if (conditional[label]) assert(line.includes(conditional[label]), label + ' shows when it is named');
    else assert(!line.includes('uw-adv-only'), label + ' is Routine');
  });
  assert(!banner.includes('Preview ASE Ranking'));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
