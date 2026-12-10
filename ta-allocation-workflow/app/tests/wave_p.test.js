/**
 * Wave P Test Suite (Tasks P1-P17 + V8 Global Scope & UI Guards)
 *
 * Covers:
 *   P1: WorkbenchPage frameless compact click-to-edit inputs (.f-iname/.f-iemail/.f-tname/.f-temail/.f-notes)
 *   P2: LaunchService manual workflow status overrides (parseWorkflowStatusOverrides_,
 *       readWorkflowStatusOverridesForLaunch_ Settings-tab fallback, computeTaskLifecycleState_
 *       manualOverride, setWorkflowTaskStatusOverride) & LaunchPage row toggle buttons
 *   P3, P4, P5: LaunchPage continuous .uw-spin ON MyGrad sync buttons + live .sync-checklist
 *       spinners on active numbered steps in #rosterSyncSteps and #mygradSyncGuide, zero duplicate spinners
 *   P6: FacultyUpdateService.confirmAllCoursesNoChange() admin gate, skip already reviewed, batched
 *       setValues(), audit log; FacultyUpdatePage.html #gpcBulkBar / #btnConfirmAllNoChange strictly for isAdmin
 *   P7: Single Source of Truth for ASE Part I (linked Google Doc via Settings.PART1_DOC_ID) & Part II
 *       (Master Spreadsheet) documented in both ta-allocation-workflow/README.md and top-level readme.md
 *   P8 & P9: LaunchPage Step 3 renders #subCallForApps ABOVE the 3 action buttons and auto-updates
 *       all 5 items in #subGoLiveAppsChecklist with live freshness labels
 *   P10 & P11: LaunchService.saveCycleSchedule() & resetCycleScheduleDefaults() accept YYYY-YY and
 *       YYYY-YY-DRYRUN, buildLaunchFreshness_() tracks cycleDatesSavedLabel, LaunchPage renders
 *       #workflowYearLabel & #datesYearLabel passing ACTIVE_CYCLE_ID
 *   P12: RankingEngine.deriveCanonicalCycleQuarters_(), formatCanonicalQuarterCode_() (SP27 -> SPR27),
 *       quarterBelongsToCycle_() blocking foreign SPR28 in 2026-27, and StudentAppService isolation
 *   P13: WorkbenchPage Staffing column replacing Gap (Need N, Full, +N extra, never raw -1) + matrix phrasing
 *   P14: Full E2E simulation of updateAssignmentManualEdit() + updateAssignmentsBatch() pinning
 *       MANUAL_STATUS_OVERRIDES_JSON and TimesheetReminderService.syncAssignmentLifecycleStatuses_()
 *       (via Settings-tab fallback) preserving manual COMPLETED -> ACTIVE across reload
 *   P15: StudentAppService.deleteAssignmentRow() + restoreDeletedAssignmentRow() + WorkbenchPage 🗑️ &
 *       #undoDeleteBar 5-second countdown Undo flow
 *   P16 & P17: Uniform .btn.act-btn styling on all 5 Actions buttons, thick 4px pulsing border on
 *       td.cell-dirty, and bright red (#EF4444) + black bold (#000000) + 4px pulsing dirty Save button
 *   Guards: Combined Apps Script V8 global scope across all 21 .gs files, strict single-tooltip /
 *           Husky / sans-serif / zero 999px / zero <?= JSON.stringify( across all 11 HTML pages.
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../..');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const tr = require(path.join(appDir, 'TimesheetReminderService.gs'));
global.evaluateAssignmentLifecycleTransition_ = tr.evaluateAssignmentLifecycleTransition_;
global.parseManualStatusOverrides_ = tr.parseManualStatusOverrides_;

const fu = require(path.join(appDir, 'FacultyUpdateService.gs'));
const ls = require(path.join(appDir, 'LaunchService.gs'));
global.formatRelativeAge_ = ls.formatRelativeAge_;

const stu = require(path.join(appDir, 'StudentAppService.gs'));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    console.error('  FAIL:', name);
    throw err;
  }
}

console.log('Running Wave P (P1-P17: Compact Inputs, Workflow Toggle, Sync Checklists, Bulk Confirm, SSoT Docs, Year Isolation, Staffing Labels, Pinned Status, Delete+Undo & 4px Dirty Save) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. P1: WorkbenchPage frameless compact click-to-edit inputs
// ---------------------------------------------------------------------------
test('P1: WorkbenchPage styles inline inputs (.f-iname/.f-iemail/.f-tname/.f-temail/.f-notes) as frameless compact click-to-edit cells', () => {
  const html = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(/\.f-iname[^{]*\{[^}]*border:\s*1px solid transparent[^}]*background:\s*transparent/i.test(html), 'Inline inputs must default to transparent border & background');
  assert(/\.f-iname:hover[^{]*\{/i.test(html), 'Inline inputs must style hover tint');
  assert(/\.f-iname:focus[^{]*\{[^}]*var\(--primary\)/i.test(html), 'Inline inputs must show Husky primary border on focus');
});

// ---------------------------------------------------------------------------
// 2. P2: Manual workflow status overrides (including Settings-tab fallback) & LaunchPage row toggles
// ---------------------------------------------------------------------------
test('P2: LaunchService workflow status overrides read Settings-tab fallback, override activityState, and LaunchPage wires toggle buttons', () => {
  const parsed = ls.parseWorkflowStatusOverrides_({
    WORKFLOW_STATUS_OVERRIDES_JSON: JSON.stringify({ '2026-27': { prepareCycle: 'in_progress', jobDescriptions: 'idle' } })
  }, '2026-27');
  assert.strictEqual(parsed.prepareCycle, 'in_progress');
  assert.strictEqual(parsed.jobDescriptions, 'idle');
  assert.deepStrictEqual(ls.parseWorkflowStatusOverrides_({ WORKFLOW_STATUS_OVERRIDES_JSON: '{bad json' }, '2026-27'), {});

  // Verify direct Settings-tab fallback when getSettings_() filters out undeclared CONFIG keys
  const savedRead = global.readTabObjects_;
  try {
    global.readTabObjects_ = (name) => (name === cfg.CONFIG.TABS.SETTINGS
      ? [{ Setting_Key: 'WORKFLOW_STATUS_OVERRIDES_JSON', Value: JSON.stringify({ '2027-28': { facultyReview: 'in_progress' } }) }]
      : []);
    const fallback = ls.readWorkflowStatusOverridesForLaunch_({}, '2027-28');
    assert.strictEqual(fallback.facultyReview, 'in_progress', 'Must read WORKFLOW_STATUS_OVERRIDES_JSON directly from Settings tab when absent from getSettings_()');
  } finally {
    global.readTabObjects_ = savedRead;
  }

  // computeTaskLifecycleState_ applies manualOverride
  const tasks = [
    { key: 'prepareCycle', stepNumber: 0, done: 4, total: 4, alert: false },
    { key: 'facultyReview', stepNumber: 1, done: 0, total: 40, pending: 0, alert: false }
  ];
  const lc = ls.computeTaskLifecycleState_(tasks, { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, '2026-12-04', [], {
    prepareCycle: 'idle',
    facultyReview: 'in_progress'
  });
  // Wave AS catch-up: a saved "idle" (what turning the toggle off used to save) reads as automatic,
  // so the task follows its counts (4 of 4) and is not shown as set by hand.
  assert.notStrictEqual(lc.tasks[0].activityState, 'idle');
  assert.strictEqual(lc.tasks[0].manualOverride, false);
  assert.strictEqual(lc.tasks[1].activityState, 'in_progress');
  assert.strictEqual(lc.tasks[1].manualOverride, true);

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('toggleWorkflowTaskInProgress(') && launchHtml.includes('Set in progress') && launchHtml.includes('setWorkflowTaskStatusOverride('));
});

// ---------------------------------------------------------------------------
// 3. P3, P4, P5: Continuous button spinners & live .sync-checklist active-step spinners
// ---------------------------------------------------------------------------
test('P3, P4, P5: LaunchPage keeps spinners ON sync buttons across full flow, styles #mygradSyncGuide as .sync-checklist, and keeps zero duplicate spinners', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(html.includes('function buildMyGradIdsChecklistHtml(') && html.includes('function renderMyGradIdsChecklist('));
  assert(html.includes('id="mygradSyncGuideBox"') && html.includes('class="sync-checklist"'));
  assert(html.includes("const btn = document.getElementById('syncRosterMyGradBtn');\n      setBtnBusy(btn, true);"));
  assert(html.includes("const btn = document.getElementById('syncMyGradIdsBtn');\n      setBtnBusy(btn, true);"));
  assert(html.includes("const btn = document.getElementById('launchMyGradPrefillBtn');\n      setBtnBusy(btn, true);"));
  assert(html.includes('function clearAllMyGradButtonSpinners()'));
  // Spinners appear on active numbered steps AND SPIN_HTML stays strictly in definition + setBtnBusy (no duplicate in setMsg)
  assert(html.includes('<span class="uw-spin" aria-hidden="true"></span>'));
  assert.strictEqual((html.match(/SPIN_HTML/g) || []).length, 2, 'Zero duplicate spinners in setMsg()');
});

// ---------------------------------------------------------------------------
// 4. P6: GPC-only confirmAllCoursesNoChange() & FacultyUpdatePage #gpcBulkBar
// ---------------------------------------------------------------------------
test('P6: confirmAllCoursesNoChange enforces admin gate, skips reviewed courses, batch-writes CONFIRM_NO_CHANGE, and FacultyUpdatePage gates UI to isAdmin', () => {
  const reqRows = [
    { Cycle_ID: '2027-28', Course_Code: 'ANTH 213', Review_Status: 'CONFIRMED' },
    { Cycle_ID: '2027-28', Course_Code: 'ARCHY 205', Review_Status: 'PENDING' }
  ];
  const courses = [
    { Course_Code: 'ANTH 213', Title: 'Anthro & Sport', Active: 'TRUE' },
    { Course_Code: 'ARCHY 205', Title: 'Principles of Arch', Active: 'TRUE' },
    { Course_Code: 'BIO A 201', Title: 'Bio Anthro', Active: 'TRUE' },
    { Course_Code: 'ANTH 101', Title: 'Intro Anthro', Active: 'TRUE' },
    { Course_Code: 'ANTH 999', Title: 'Retired', Active: 'FALSE' }
  ];
  const writtenBatches = [];
  const audits = [];

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    readTabObjects_: global.readTabObjects_,
    getTab_: global.getTab_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp,
    Utilities: global.Utilities
  };

  try {
    // Non-admin must be blocked
    global.assertAdmin_ = () => { throw new Error('Admin access required'); };
    assert.throws(() => fu.confirmAllCoursesNoChange('2027-28'));

    // Admin batch confirms only the 2 unreviewed active courses (BIO A 201 & ANTH 101)
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2027-28' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2027-28' });
    global.readTabObjects_ = (name) => {
      if (name === cfg.CONFIG.TABS.COURSES) return courses;
      if (name === cfg.CONFIG.TABS.FACULTY_REQUESTS) return reqRows;
      return [];
    };
    global.getTab_ = () => ({
      getLastRow: () => 1 + reqRows.length,
      getRange: (r, c, nr, nc) => ({
        setValues: (vals) => writtenBatches.push(vals)
      })
    });
    global.logAudit_ = (action, entity, id, f, t, det) => audits.push({ action, det });
    global.SpreadsheetApp = { flush: () => {} };
    global.Utilities = { formatDate: () => '20261204-194000' };

    const res = fu.confirmAllCoursesNoChange('2027-28');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.totalActive, 4);
    assert.strictEqual(res.skippedAlreadyReviewed, 2);
    assert.strictEqual(res.confirmedCount, 2);
    assert.strictEqual(writtenBatches.length, 1, 'Must append all new CONFIRM_NO_CHANGE rows in one batched setValues()');
    assert.strictEqual(writtenBatches[0].length, 2);
    assert(audits.some(a => a.action === 'GPC_CONFIRM_ALL_COURSES_NO_CHANGE'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  const fuHtml = fs.readFileSync(path.join(appDir, 'FacultyUpdatePage.html'), 'utf8');
  assert(fuHtml.includes('id="gpcBulkBar"') && fuHtml.includes('DATA.isAdmin') && fuHtml.includes('id="btnConfirmAllNoChange"') && fuHtml.includes('.confirmAllCoursesNoChange('));
});

// ---------------------------------------------------------------------------
// 5. P7: Single Source of Truth for ASE Part I & Part II documented in both READMEs
// ---------------------------------------------------------------------------
test('P7: Both ta-allocation-workflow/README.md and top-level readme.md document Single Source of Truth for ASE Part I & Part II', () => {
  const subMd = fs.readFileSync(path.join(appDir, '../README.md'), 'utf8');
  const rootMd = fs.readFileSync(path.join(repoRoot, 'readme.md'), 'utf8');
  [subMd, rootMd].forEach((md, idx) => {
    const label = idx === 0 ? 'ta-allocation-workflow/README.md' : 'readme.md';
    assert(
      md.includes('Single Source of Truth for the ASE Appointment Document') || md.includes('Where the ASE Document Lives'),
      label + ' missing ASE Document Single Source of Truth / Where the ASE Document Lives subsection'
    );
    assert(md.includes('PART1_DOC_ID'), label + ' must reference Settings.PART1_DOC_ID');
    assert(
      md.includes('ASE Document Part I') || md.includes('Pinned Master Resources'),
      label + ' must reference Pinned Master Resources / ASE Document Part I'
    );
    assert(md.includes('Courses') && md.includes('Criteria_Catalog') && md.includes('Course_Criteria_Map'), label + ' must document Part II Master Spreadsheet tabs');
  });
});

// ---------------------------------------------------------------------------
// 6. P8 & P9: Step 3 #subCallForApps above action buttons & auto-updating 5-item Go-Live Checklist
// ---------------------------------------------------------------------------
test('P8 & P9: LaunchPage renders #subCallForApps above Step 3 action buttons and auto-evaluates all 5 Go-Live Checklist items with freshness', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const step3Branch = html.slice(html.indexOf("t.key === 'applicationsAndFunding'"), html.indexOf("t.key === 'rankAndSendOffers'"));
  assert(step3Branch.includes('buildStep3ToolsHtml(d)'));
  // Verify buildTaskExpandedHtml renders tools BEFORE actions for Step 3 (applicationsAndFunding)
  const expIdx = html.indexOf("const toolsAboveActions = t.key === 'applicationsAndFunding'");
  assert(expIdx !== -1, 'Step 3 must set toolsAboveActions = true');
  const expChunk = html.slice(expIdx, expIdx + 1200);
  assert(expChunk.indexOf('embeddedToolsHtml') !== -1 && expChunk.indexOf('embeddedToolsHtml') < expChunk.indexOf('task-expand-actions'), 'Step 3 must place Call for Apps card above action buttons');

  const s3Idx = html.indexOf('function buildStep3ToolsHtml(');
  const s3Chunk = html.slice(s3Idx, s3Idx + 5500);
  ['fr.rosterLabel', 'fr.mygradIdsLabel', 'fr.transcriptPrefillLabel', 'fr.asePublishedLabel', 'fr.cycleDatesSavedLabel', 'subGoLiveAppsChecklist'].forEach(tok => {
    assert(s3Chunk.includes(tok), 'Step 3 Go-Live Checklist missing freshness token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 7. P10 & P11: Cycle Dates saving for DRYRUN/live, freshness label, and live academic year headings
// ---------------------------------------------------------------------------
test('P10 & P11: LaunchService accepts YYYY-YY and YYYY-YY-DRYRUN for cycle dates, tracks cycleDatesSavedLabel, and LaunchPage updates year headings', () => {
  const lsSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(lsSrc.includes('/^\\d{4}-\\d{2}(?:-DRYRUN)?$/i'), 'saveCycleSchedule / resetCycleScheduleDefaults must accept -DRYRUN cycle IDs');

  const nowMs = Date.parse('2026-12-04T18:00:00Z');
  const fr = ls.buildLaunchFreshness_({
    auditLog: [{ Action: 'SAVE_CYCLE_SCHEDULE', Timestamp: '2026-12-02T12:00:00Z' }]
  }, nowMs);
  assert.strictEqual(fr.cycleDatesSavedAge, '2 days ago (2 December 2026)');
  assert.strictEqual(fr.cycleDatesSavedLabel, 'last saved 2 days ago (2 December 2026)');

  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(html.includes('<span>Task Table (<span id="workflowYearLabel">'));
  assert(html.includes('Academic Year Dates (<span id="datesYearLabel">'));
  assert(html.includes('id="saveDatesFreshMeta"') && html.includes('fr.cycleDatesSavedLabel'));
  assert(html.includes('ACTIVE_CYCLE_ID'));
});

// ---------------------------------------------------------------------------
// 8. P12: Canonical quarter formatting (SP27 -> SPR27) & zero foreign-year leakage (SPR28 blocked in 2026-27)
// ---------------------------------------------------------------------------
test('P12: RankingEngine canonicalizes SP27 -> SPR27 and blocks foreign-year SPR28 leakage from 2026-27 Course Fill', () => {
  const canon26 = rk.deriveCanonicalCycleQuarters_('2026-27-DRYRUN');
  assert.strictEqual(canon26.AU, 'AUT26');
  assert.strictEqual(canon26.WI, 'WIN27');
  assert.strictEqual(canon26.SP, 'SPR27');

  const cyc26 = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  assert.strictEqual(rk.formatCanonicalQuarterCode_('SP27', cyc26), 'SPR27');
  assert.strictEqual(rk.formatCanonicalQuarterCode_('Spring 2027', cyc26), 'SPR27');
  assert.strictEqual(rk.formatCanonicalQuarterCode_('AU26', cyc26), 'AUT26');
  assert.strictEqual(rk.formatCanonicalQuarterCode_('WI27', cyc26), 'WIN27');

  assert.strictEqual(rk.quarterBelongsToCycle_('SPR27', cyc26), true);
  assert.strictEqual(rk.quarterBelongsToCycle_('SP27', cyc26), true);
  assert.strictEqual(rk.quarterBelongsToCycle_('SPR28', cyc26), false, 'SPR28 must be rejected in 2026-27');
  assert.strictEqual(rk.quarterBelongsToCycle_('AUT27', cyc26), false, 'AUT27 must be rejected in 2026-27');
  assert.strictEqual(rk.quarterBelongsToCycle_('SPR28', { Cycle_ID: '2027-28' }), true);

  const derived = rk.deriveForecastFromRankedAndAssignments_(
    [
      { Quarter: 'SP27', Course: 'ANTH 213', Title: 'Sport', TAs_Needed: 1 },
      { Quarter: 'SPR28', Course: 'ANTH 999', Title: 'Foreign Year Leak', TAs_Needed: 2 }
    ],
    [
      { Quarter: 'AU26', Course_Code: 'ARCHY 205', Slot_Index: 1, Assignment_Status: 'ACTIVE', TA_Email: 'a@uw.edu' },
      { Quarter: 'SPR28', Course_Code: 'BIO A 999', Slot_Index: 1, Assignment_Status: 'PROPOSED', TA_Email: 'b@uw.edu' }
    ],
    cyc26
  );
  assert.strictEqual(derived.length, 2, 'Foreign SPR28 rows must be filtered out');
  assert.deepStrictEqual(derived.map(d => d.quarterLabel), ['AUT26', 'SPR27'], 'All quarter labels must be canonical 3-letter codes');

  const an = rk.computeWorkbenchAnalytics_([], [], [], cyc26, [
    { Quarter: 'SP27', Course: 'ANTH 213', Title: 'Sport', TAs_Needed: 1 },
    { Quarter: 'SPR28', Course: 'ANTH 999', Title: 'Foreign Year Leak', TAs_Needed: 2 }
  ]);
  assert.strictEqual(an.courseFill.length, 1);
  assert.strictEqual(an.courseFill[0].quarter, 'SPR27');
});

// ---------------------------------------------------------------------------
// 9. P13: Workbench Course Fill Staffing column (Need N, Full, +N extra; never raw -1)
// ---------------------------------------------------------------------------
test('P13: WorkbenchPage renames Gap to Staffing and formats Need N, Full, and +N extra with tooltips', () => {
  const html = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(html.includes("sortTh('fill', 'gap', 'Staffing')"), 'Course Fill header must use Staffing');
  assert(html.includes("'Need ' + c.gap") || html.includes("'Need ' +"));
  assert(html.includes("'Full'"));
  assert(html.includes("'+' + extra + ' extra'") && html.includes("'+ '") || html.includes("'+' + Math.abs(gapVal) + ' extra'"));
  assert(html.includes('cf-info'), 'Extra staffed cells must use calm .cf-info styling');
});

// ---------------------------------------------------------------------------
// 10. P14 E2E Simulation: Manual COMPLETED -> ACTIVE pin survives syncAssignmentLifecycleStatuses_() reload
// ---------------------------------------------------------------------------
test('P14 E2E Simulation: Manual COMPLETED -> ACTIVE edit pins MANUAL_STATUS_OVERRIDES_JSON and survives lifecycle sync reload', () => {
  const store = {
    Settings: [],
    Assignments: [
      {
        _rowNumber: 2, Assignment_ID: 'ASG-PIN', Cycle_ID: '2026-27', Quarter: 'AUT26',
        Course_Code: 'ANTH 203', TA_Email: 'a@uw.edu', Assignment_Status: 'COMPLETED',
        Eval_Status: 'COMPLETED', Contract_Start_Date: '2026-09-16', Job_Desc_Status: 'COMPLETED'
      },
      {
        _rowNumber: 3, Assignment_ID: 'ASG-AUTO', Cycle_ID: '2026-27', Quarter: 'AUT26',
        Course_Code: 'ARCHY 205', TA_Email: 'b@uw.edu', Assignment_Status: 'ACTIVE',
        Eval_Status: 'COMPLETED', Contract_Start_Date: '2026-09-16', Job_Desc_Status: 'COMPLETED'
      }
    ]
  };

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    readTabObjects_: global.readTabObjects_,
    getTab_: global.getTab_,
    upsertSetting_: global.upsertSetting_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp
  };

  try {
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    // Simulate real Config.gs:401 getSettings_() which does NOT include MANUAL_STATUS_OVERRIDES_JSON!
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Contract_Start_AU: '2026-09-16' });
    global.readTabObjects_ = (name) => {
      if (name === cfg.CONFIG.TABS.SETTINGS) return store.Settings.slice();
      if (name === cfg.CONFIG.TABS.ASSIGNMENTS) return store.Assignments.map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 }));
      return [];
    };
    global.getTab_ = (name) => ({
      getRange: (r, c) => ({
        setValue: (v) => { store[name][r - 2][cfg.SHEET_SCHEMAS_[name][c - 1]] = v; },
        setValues: (vals) => {
          vals.forEach((arr, idx) => {
            arr.forEach((v, j) => { store[name][(r - 2) + idx][cfg.SHEET_SCHEMAS_[name][(c - 1) + j]] = v; });
          });
        }
      })
    });
    global.upsertSetting_ = (k, v) => {
      const ex = store.Settings.find(s => s.Setting_Key === k);
      if (ex) ex.Value = v;
      else store.Settings.push({ Setting_Key: k, Value: v });
    };
    global.logAudit_ = () => {};
    global.SpreadsheetApp = { flush: () => {} };

    // 1. GPC manually edits ASG-PIN from COMPLETED -> ACTIVE
    const editRes = stu.updateAssignmentManualEdit({ assignmentId: 'ASG-PIN', assignmentStatus: 'ACTIVE' });
    assert.strictEqual(editRes.success, true);
    assert.strictEqual(editRes.assignmentStatus, 'ACTIVE');
    assert.strictEqual(editRes.manualStatusPinned, true, 'Must pin manual status override when lifecycle sync would revert it');
    assert.strictEqual(store.Assignments[0].Assignment_Status, 'ACTIVE');

    // 2. Simulate page reload running syncAssignmentLifecycleStatuses_()
    const syncRes = tr.syncAssignmentLifecycleStatuses_('2026-27', new Date('2026-12-20T12:00:00Z'));
    assert.strictEqual(store.Assignments[0].Assignment_Status, 'ACTIVE', 'Pinned ASG-PIN must STAY ACTIVE across reload!');
    assert.strictEqual(store.Assignments[1].Assignment_Status, 'COMPLETED', 'Unpinned ASG-AUTO must still auto-transition ACTIVE -> COMPLETED!');
    assert.strictEqual(syncRes.updated, 1);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 11. P15: Delete Assignment Row + 5-Second Undo Restore (Backend + Workbench UI)
// ---------------------------------------------------------------------------
test('P15: deleteAssignmentRow & restoreDeletedAssignmentRow round-trip cleanly and WorkbenchPage wires 🗑️ & #undoDeleteBar', () => {
  const rows = [
    { _rowNumber: 2, Assignment_ID: 'ASG-DEL-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 203', TA_Name: 'Jane Doe', TA_Email: 'jane@uw.edu', Assignment_Status: 'ACTIVE' }
  ];
  const audits = [];
  const saved = {
    assertAdmin_: global.assertAdmin_,
    readTabObjects_: global.readTabObjects_,
    getTab_: global.getTab_,
    appendTabObject_: global.appendTabObject_,
    upsertSetting_: global.upsertSetting_,
    getSettings_: global.getSettings_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp,
    LockService: global.LockService
  };

  try {
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getSettings_ = () => cfg.CONFIG;
    global.upsertSetting_ = () => {};
    global.readTabObjects_ = (name) => (name === cfg.CONFIG.TABS.ASSIGNMENTS ? rows.map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 })) : []);
    global.getTab_ = () => ({ deleteRow: (rNum) => { rows.splice(rNum - 2, 1); } });
    global.appendTabObject_ = (name, obj) => { if (name === cfg.CONFIG.TABS.ASSIGNMENTS) rows.push(obj); };
    global.logAudit_ = (action) => audits.push(action);
    global.SpreadsheetApp = { flush: () => {} };
    global.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) };

    const delRes = stu.deleteAssignmentRow('ASG-DEL-1');
    assert.strictEqual(delRes.ok, true);
    assert.strictEqual(rows.length, 0);
    assert.strictEqual(delRes.deletedRow.Course_Code, 'ANTH 203');
    assert(audits.includes('DELETE_ASSIGNMENT'));

    const restRes = stu.restoreDeletedAssignmentRow(delRes.deletedRow);
    assert.strictEqual(restRes.ok, true);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].Assignment_ID, 'ASG-DEL-1');
    assert(audits.includes('RESTORE_ASSIGNMENT'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  ['PENDING_DELETE_TIMERS', 'btn-del-row', 'btn-del-undo', 'deleteRowFromWorkbench(', 'deleteAssignmentRow', '❌️'].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing P15/Q9 token: ' + tok);
  });
  assert(
    wbHtml.includes("const delBtnClass = 'btn act-btn btn-del-row'") &&
    wbHtml.includes('data-tip="\' + esc(delBtnTip) + \'" aria-label="\' + esc(delBtnAria) + \'"') &&
    wbHtml.includes("('Undo (' + pendingDel.secondsLeft + 's)')") &&
    wbHtml.includes(": '❌️';"),
    'Delete button must render ❌️ (or inline Undo countdown) with data-tip and aria-label tooltips'
  );
});

// ---------------------------------------------------------------------------
// 12. P16 & P17: Uniform Actions buttons, 4px pulsing cell-dirty border, and red/black/4px pulsing dirty Save button
// ---------------------------------------------------------------------------
test('P16 & P17: WorkbenchPage unifies all 5 Actions buttons (.btn.act-btn), uses 4px pulsing dirty border, and styles dirty Save red/black/4px', () => {
  const html = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(html.includes('.btn.act-btn'));
  assert(/inset 0 0 0 4px rgba\(220,\s*38,\s*38/.test(html), 'td.cell-dirty must pulse with thick 4px red border');
  assert(html.includes('tr.row-dirty .btn-save-row'));
  assert(html.includes('#EF4444') && html.includes('#000000'), 'Dirty Save button must have bright red #EF4444 fill and black #000000 text');
  assert(html.includes('@keyframes uwDirtyBtnPulse'));
  assert(html.includes('class="btn act-btn btn-save-row"') && html.includes("const delBtnClass = 'btn act-btn btn-del-row'"));
});

// ---------------------------------------------------------------------------
// 13. P-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('P-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 14. P-GUARD-2: Strict single-tooltip, Husky palette, sans-serif, zero 999px pills, zero <?= JSON.stringify(, vm.Script across all 11 HTML pages
// ---------------------------------------------------------------------------
test('P-GUARD-2: All 11 HTML pages pass single-tooltip, Husky palette, zero 999px pills, zero <?= JSON.stringify ?>, and vm.Script compile', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages');
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('#4B2E83'), f + ' missing Husky purple #4B2E83');
    assert(!/border-radius\s*:\s*999px/i.test(html), f + ' has 999px pill');
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' has <?= JSON.stringify(...) ?>');
    assert(!/<[^>]+(?:title="[^"]*"[^>]+data-tip="|data-tip="[^"]*"[^>]+title=")/i.test(html), f + ' double-tooltip violation');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(html), f + ' inner SVG <title> violation');
    assert(!/\stitle="/i.test(html), f + ' native title= violation');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE P TESTS PASSED.');
