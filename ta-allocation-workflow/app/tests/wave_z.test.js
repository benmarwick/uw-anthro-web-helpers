/**
 * Wave Z Test Suite (Z4-Z13: Pulsing Live Traffic Light, Separate Annual & Quarterly Progress Tracks,
 * Annual Cycle Rename, A6 Annual Review & Q3 Course Feedback Integration, Unified Filter-Aware Key,
 * Course Fill 5-Second Delete+Undo & Forecast Exclusion, Allocation Summary Section 7 Applicant Directory)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');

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
global.resolveExistingOrPromotedCycleId_ = cfg.resolveExistingOrPromotedCycleId_;
global.courseFillExclusionKey_ = cfg.courseFillExclusionKey_;
global.readExcludedCourseFillMap_ = cfg.readExcludedCourseFillMap_;
global.filterExcludedCourseFill_ = cfg.filterExcludedCourseFill_;

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const mq = require(path.join(appDir, 'MidQuarterCheckInService.gs'));
Object.assign(global, mq);

const ls = require(path.join(appDir, 'LaunchService.gs'));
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

console.log('Running Wave Z (Z4-Z13: Live Indicators, Split Tracks, A6/Q3 Grad Review, Filter-Aware Key, Fill Delete+Undo & Applicant Directory) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. Z4 + Z4a: Pulsing Green Live Traffic Light Indicator with Dry-Run Switch Instructions
// ---------------------------------------------------------------------------
test('Z4 + Z4a: Both LaunchPage and WorkbenchPage define .live-dot-pulse, uwLivePulse, prefers-reduced-motion & buildLiveIndicatorHtml with dry-run instructions', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');

  [
    { name: 'LaunchPage.html', html: launchHtml },
    { name: 'WorkbenchPage.html', html: wbHtml }
  ].forEach(({ name, html }) => {
    assert(html.includes('.live-dot-pulse'), name + ' missing .live-dot-pulse');
    assert(html.includes('@keyframes uwLivePulse'), name + ' missing @keyframes uwLivePulse');
    assert(/prefers-reduced-motion[^}]*live-dot-pulse/i.test(html), name + ' must disable live-dot-pulse animation under prefers-reduced-motion');
    assert(html.includes('id="hdrLiveIndicator"'), name + ' missing #hdrLiveIndicator next to <h1>');
    assert(html.includes('function buildLiveIndicatorHtml('), name + ' missing buildLiveIndicatorHtml()');
    if (name === 'LaunchPage.html') {
      assert(html.includes('SAFE_MODE_EMAIL_ONLY = TRUE') && html.includes('-DRYRUN'), name + ' live indicator tooltip must explain how to switch to dry-run mode');
    } else {
      // Wave AS Part 2: the Workbench tooltip says "test academic year" in plain words, and the
      // SAFE_MODE_EMAIL_ONLY setting is named only in the Advanced tooltip (data-tip-adv).
      assert(html.includes('To practise without emailing anyone else, choose or create a test academic year in the switcher above.'),
        name + ' live indicator tooltip must explain how to switch to dry-run mode');
      assert(html.includes("const tipAdv = 'Safe Mode can also be turned on with the SAFE_MODE_EMAIL_ONLY setting on the Settings tab of the Master Spreadsheet.';") &&
        html.includes("data-tip=\"' + esc(tip) + '\" data-tip-adv=\"' + esc(tipAdv) + '\""),
        name + ' live indicator must name SAFE_MODE_EMAIL_ONLY in its Advanced tooltip (data-tip-adv)');
    }
  });

  // LaunchPage Q4 live spots
  assert(launchHtml.includes('Live TA Evaluations') && launchHtml.includes('subEvalDeadlines') && launchHtml.includes('READY FOR LIVE PUSH'));
  assert((launchHtml.match(/buildLiveIndicatorHtml\(/g) || []).length >= 4, 'LaunchPage must wire buildLiveIndicatorHtml across header and Q4 live badges');

  // WorkbenchPage live spots (#hdrLiveIndicator, #evalSourceBadge, #taEvalModal)
  assert((wbHtml.match(/buildLiveIndicatorHtml\(/g) || []).length >= 3, 'WorkbenchPage must wire buildLiveIndicatorHtml across header, #evalSourceBadge & #taEvalModal');
});

// ---------------------------------------------------------------------------
// 2. Z5 + Z5a: Separate Annual & Quarterly Progress Tracks + Fresh Cadence Tooltips
// ---------------------------------------------------------------------------
test('Z5 + Z5a: buildWorkflowProgressInlineHtml renders TWO separate rails (.wf-track-annual A1..A6 & .wf-track-quarterly Q1..Q4) with zero stale Step 1..8 tooltips', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const fnMatch = launchHtml.match(/function\s+buildWorkflowProgressInlineHtml\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'LaunchPage.html must define buildWorkflowProgressInlineHtml');
  const ctx = {
    Math, Number, String, Array,
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    tipAttrs: t => ' data-tip="' + String(t).replace(/"/g, '&quot;') + '" aria-label="' + String(t).replace(/"/g, '&quot;') + '"'
  };
  vm.runInNewContext(fnMatch[0], ctx);

  const steps10 = [
    { step: 1, key: 'prepareCycle', cadence: 'annual', cadenceCode: 'A1', shortLabel: 'Prep', label: 'Prepare Cycle & Data', done: 4, total: 4, pct: 100, activityState: 'completed', detail: 'Ready' },
    { step: 2, key: 'facultyReview', cadence: 'annual', cadenceCode: 'A2', shortLabel: 'Faculty', label: 'Faculty Review', done: 10, total: 10, pct: 100, activityState: 'completed', detail: 'Done' },
    { step: 3, key: 'forecastCoverage', cadence: 'annual', cadenceCode: 'A3', shortLabel: 'ASE', label: 'ASE Document', done: 1, total: 1, pct: 100, activityState: 'completed', detail: 'Published' },
    { step: 4, key: 'applicationsAndFunding', cadence: 'annual', cadenceCode: 'A4', shortLabel: 'Apply', label: 'Applications', done: 20, total: 20, pct: 100, activityState: 'completed', detail: 'Verified' },
    { step: 5, key: 'rankAndSendOffers', cadence: 'annual', cadenceCode: 'A5', shortLabel: 'Offers', label: 'Offers', done: 15, total: 15, pct: 100, activityState: 'completed', detail: 'Sent' },
    { step: 6, key: 'annualGradReview', cadence: 'annual', cadenceCode: 'A6', shortLabel: 'Annual Rev', label: 'Annual Review of Graduate Students', done: 12, total: 25, pct: 48, activityState: 'in_progress', detail: '12/25 complete' },
    { step: 7, key: 'jobDescriptions', cadence: 'quarterly', cadenceCode: 'Q1', shortLabel: 'JDs', label: 'Job Descriptions', done: 15, total: 15, pct: 100, activityState: 'completed', detail: 'Signed' },
    { step: 8, key: 'midQuarterCheckIn', cadence: 'quarterly', cadenceCode: 'Q2', shortLabel: 'Check-In', label: 'Mid-Quarter Check-In', done: 10, total: 15, pct: 67, activityState: 'in_progress', detail: '10/15 responded' },
    { step: 9, key: 'courseFeedback', cadence: 'quarterly', cadenceCode: 'Q3', shortLabel: 'Course Fb', label: 'Instructor Feedback on Graduate Students in Courses', done: 6, total: 12, pct: 50, activityState: 'in_progress', detail: '6/12 submitted' },
    { step: 10, key: 'evaluationsAndTimesheets', cadence: 'quarterly', cadenceCode: 'Q4', shortLabel: 'Evals', label: 'Weekly Timesheet Reminders & TA Evaluations', done: 2, total: 15, pct: 13, activityState: 'idle', detail: 'Upcoming' }
  ];

  const html = ctx.buildWorkflowProgressInlineHtml({
    activeCycleId: '2026-27',
    steps: steps10,
    currentAcademicYear: { cycleId: '2026-27', currentStep: 8, currentCode: 'Q2', currentKey: 'midQuarterCheckIn', currentTitle: 'Mid-Quarter Check-In', summary: 'In progress', completedCount: 6, totalSteps: 10, isSelected: true },
    nextAcademicYear: { cycleId: '2027-28', currentStep: 2, currentCode: 'A2', currentKey: 'facultyReview', currentTitle: 'Faculty Review', summary: 'Collecting updates', completedCount: 1, totalSteps: 10, isSelected: false }
  }, 'https://script.google.com/macros/s/exec');

  assert(html.includes('wf-track-annual') && html.includes('wf-track-quarterly'), 'Must render separate .wf-track-annual and .wf-track-quarterly groups');
  assert.strictEqual((html.match(/class="wf-track-rail"/g) || []).length, 2, 'Must render TWO independent .wf-track-rail elements (zero line between A6 and Q1)');
  assert.strictEqual((html.match(/class="wf-node\b/g) || []).length, 10, 'Must render all 10 clickable nodes');
  ['A1', 'A6', 'Q1', 'Q3', 'Q4'].forEach(code => {
    assert(html.includes('>' + code + '</a>'), 'Missing node label: ' + code);
  });
  assert(!/\bStep\s+[1-9]\b/i.test(html), 'Rendered progress track tooltips must NOT contain stale "Step 1..9" text');
  assert(html.includes('A1: Prepare Cycle') && html.includes('Q2: Mid-Quarter Check-In') && html.includes('Q4: Weekly Timesheet Reminders'));
});

// ---------------------------------------------------------------------------
// 3. Z6 + Z7 + Z8: Config URLs, LaunchService 10-task Grad Review metrics & LaunchPage panels
// ---------------------------------------------------------------------------
test('Z6 + Z7 + Z8: Config exposes Grad Review URLs; LaunchService builds 10 tasks (A6 + Q3 byQuarter) without reading Confidential; LaunchPage renders Annual Cycle & A6/Q3 panels', () => {
  assert(cfg.CONFIG.GRAD_REVIEW_WEB_APP_URL.includes('AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn'));
  assert(cfg.CONFIG.GRAD_REVIEW_README_URL.includes('grad-progress-review-workflow'));

  const links = ls.buildGradReviewLinks_(cfg.CONFIG);
  assert(links.programUrl.includes('?view=program') && links.coordinatorUrl.includes('?view=coordinator'));
  assert(links.rosterUrl.includes('?view=roster') && links.releaseUrl.includes('?view=release') && links.homeUrl.includes('?view=advisor'));
  assert(links.sheetUrl.includes('1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q') && links.readmeUrl.includes('grad-progress-review-workflow'));

  const cycle = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', Published_Version: 'v1.0' };
  const grMetrics = ls.buildGradReviewLaunchMetrics_({
    reviews: [
      { Cycle: '2027', Status: 'COMPLETED' },
      { Cycle: '2027', Status: 'PROGRAM_PENDING' },
      { Cycle: '2027', Status: 'ADVISOR_PENDING' },
      { Cycle: '2027', Status: 'ESCALATED' },
      { Cycle: '2026', Status: 'COMPLETED' }
    ],
    feedbackRecords: [{ Cycle: '2027', Student_Email: 'a@uw.edu', Released_At: '2027-06-15T10:00:00Z' }],
    feedbackRequests: [
      { Quarter: 'AUT2026', Status: 'SUBMITTED' },
      { Quarter: 'AUT2026', Status: 'SENT' },
      { Quarter: 'WIN2027', Status: 'NOT_STARTED' }
    ],
    courseFeedback: [
      { Quarter: 'AUT2026', Status: 'RELEASED', Released_At: '2026-12-20', Followup_Flag: 'TRUE' }
    ],
    cfSchedule: [
      { Quarter: 'AUT2026', Due: '2026-12-15', Release: '2026-12-22' }
    ]
  }, cycle);

  assert.strictEqual(grMetrics.annualReview.total, 4, 'Should filter Reviews to Spring end year 2027');
  assert.strictEqual(grMetrics.annualReview.completed, 1);
  assert.strictEqual(grMetrics.annualReview.programPending, 1);
  assert.strictEqual(grMetrics.annualReview.advisorPending, 1);
  assert.strictEqual(grMetrics.annualReview.escalated, 1);
  assert.strictEqual(grMetrics.annualReview.recordsReleased, 1);

  assert.strictEqual(grMetrics.courseFeedback.requestsTotal, 3);
  assert.strictEqual(grMetrics.courseFeedback.requestsSubmitted, 1);
  assert.strictEqual(grMetrics.courseFeedback.byQuarter.AUT26.requestsTotal, 2);
  assert.strictEqual(grMetrics.courseFeedback.byQuarter.AUT26.requestsSubmitted, 1);
  assert.strictEqual(grMetrics.courseFeedback.byQuarter.AUT26.commentsReleased, 1);
  assert.strictEqual(grMetrics.courseFeedback.byQuarter.AUT26.followupFlags, 1);
  assert.strictEqual(grMetrics.courseFeedback.byQuarter.AUT26.due, '2026-12-15');
  assert.strictEqual(grMetrics.courseFeedback.byQuarter.AUT26.release, '2026-12-22');
  assert.strictEqual(grMetrics.courseFeedback.byQuarter.WIN27.requestsTotal, 1);

  // Confirm LaunchService NEVER reads Confidential tab
  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(!/getSheetByName\(\s*['"]Confidential['"]\s*\)|readExternalSheetTabObjectsSafe_\([^)]*['"]Confidential['"]/.test(launchGs),
    'LaunchService.gs must NEVER read Confidential tab from Grad Review spreadsheet');

  const stageMetrics = ls.buildLaunchStageMetrics_({ cycle, gradReview: grMetrics });
  assert.strictEqual(stageMetrics.tasks.length, 12);
  assert.deepStrictEqual(stageMetrics.tasks.map(t => t.cadenceCode), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
  assert.strictEqual(stageMetrics.tasks[6].key, 'annualGradReview');
  assert.strictEqual(stageMetrics.tasks[6].done, 1);
  assert.strictEqual(stageMetrics.tasks[6].total, 4);
  assert.strictEqual(stageMetrics.tasks[10].key, 'courseFeedback');
  assert.strictEqual(stageMetrics.tasks[10].done, 1);
  assert.strictEqual(stageMetrics.tasks[10].total, 3);
  assert.strictEqual(stageMetrics.tasks[10].byQuarter.AUT26.done, 1);
  assert.strictEqual(stageMetrics.tasks[10].byQuarter.AUT26.total, 2);

  // LaunchPage Z7 rename & Z6/Z8 unfolding panels
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!launchHtml.includes('Annual Cycle Setup'), 'Z7: Annual Cycle Setup must be renamed to Annual Cycle');
  assert(launchHtml.includes('<span class="wf-group-title">Annual Tasks</span>') && launchHtml.includes('id="subAnnualGradReview"') && launchHtml.includes('id="subCourseFeedback"'));
  ['Open Annual Review ↗', 'Open Subfield Summary', 'Open Release ↗', 'Open Read-Only Course Feedback', 'Graduate Review spreadsheet', 'Workflow Guide (README)'].forEach(lbl => {
    assert(launchHtml.includes(lbl), 'LaunchPage missing A6/Q3 link label: ' + lbl);
  });
});

// ---------------------------------------------------------------------------
// 4. Z9 + Z10 + Z11: Unified Filter-Aware Editable Assignments Key + Open Course Gap Jump
// ---------------------------------------------------------------------------
test('Z9 + Z10 + Z11: Workbench isAssignmentSlotOpen & formatKeyCount unify Key with row dots, add #openCourseGapNotice & Tab 2 filtered tally', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const f1 = wbHtml.match(/function\s+isAssignmentSlotOpen\s*\([\s\S]*?\n    \}/);
  const f2 = wbHtml.match(/function\s+formatKeyCount\s*\([\s\S]*?\n    \}/);
  assert(f1 && f2, 'WorkbenchPage.html must define isAssignmentSlotOpen and formatKeyCount');
  const ctx = { String, Boolean, Number };
  vm.runInNewContext([f1[0], f2[0]].join('\n'), ctx);

  assert.strictEqual(ctx.isAssignmentSlotOpen({ TA_Email: 'a@uw.edu', Assignment_Status: 'ACTIVE' }), false);
  assert.strictEqual(ctx.isAssignmentSlotOpen({ TA_Email: 'a@uw.edu', Assignment_Status: 'DECLINED' }), true);
  assert.strictEqual(ctx.isAssignmentSlotOpen({ TA_Email: '', TA_Name: '', Assignment_Status: 'PROPOSED' }), true);

  assert.strictEqual(ctx.formatKeyCount(5, 12, false), '12');
  assert.strictEqual(ctx.formatKeyCount(5, 12, true), '5 in view, total of 12');
  assert.strictEqual(ctx.formatKeyCount(0, 0, true), '0');

  assert(wbHtml.includes('id="openCourseGapNotice"') && wbHtml.includes('function jumpToOpenCourseFillGaps()'));
  // Wave AS Part 2: "N open course gap(s) in Course Fill" reads "N course(s) need a TA in Course Fill & Ranked Pool" through plural().
  assert(wbHtml.includes("' + plural(unrepresentedGaps, 'course needs', 'courses need') + ' a TA in Course Fill &amp; Ranked Pool →</button>'"));
  // Tab 2 filtered tally shows Showing X of Y courses
  const fillStart = wbHtml.indexOf('function renderFillTable()');
  const fillEnd = wbHtml.indexOf('function svgMicroBar(', fillStart);
  const fillBlock = wbHtml.slice(fillStart, fillEnd);
  assert(!fillBlock.includes("getElementById('keyStaffedCnt')") && !fillBlock.includes("getElementById('keyNeedsTaCnt')"),
    'renderFillTable must NOT overwrite Tab 1 #keyStaffedCnt / #keyNeedsTaCnt');
  assert(fillBlock.includes('Showing ') && fillBlock.includes(' courses · '), 'Tab 2 #fillTallyLine must show filtered course count');
});

// ---------------------------------------------------------------------------
// 5. Z12: Course Fill Exclusion Helpers, deleteCourseFillRow() & Workbench 5-Second Delete+Undo
// ---------------------------------------------------------------------------
test('Z12: Config exclusion helpers, StudentAppService deleteCourseFillRow() bottom-up deletion & Workbench 7-col Actions delete+undo', () => {
  assert.strictEqual(cfg.courseFillExclusionKey_('ANTH 203', 'AUT26'), 'AU|ANTH203');
  assert.strictEqual(cfg.courseFillExclusionKey_('anth203', 'Autumn 2026'), 'AU|ANTH203');
  assert.strictEqual(cfg.courseFillExclusionKey_('BIO A 206', 'WIN27'), 'WI|BIOA206');

  assert.deepStrictEqual(cfg.readExcludedCourseFillMap_({ EXCLUDED_COURSE_FILL_JSON: '{bad json' }), {});
  const exclSettings = {
    EXCLUDED_COURSE_FILL_JSON: JSON.stringify({
      '2026-27': { 'AU|ANTH203': { course: 'ANTH 203', quarter: 'AUT26' } }
    })
  };
  const filtered = cfg.filterExcludedCourseFill_([
    { displayCode: 'ANTH 203', quarterLabel: 'AUT26', tasNeeded: 1 },
    { displayCode: 'ANTH 202', quarterLabel: 'AUT26', tasNeeded: 2 }
  ], '2026-27', exclSettings);
  assert.strictEqual(filtered.length, 1);
  assert.strictEqual(filtered[0].displayCode, 'ANTH 202');

  // Test deleteCourseFillRow() bottom-up deletion & Settings persistence
  const deletedRows = { Assignments: [], Ranked_Applicants: [] };
  const upsertedSettings = {};
  const audits = [];
  let cacheInvalidated = false;
  const saved = {
    assertAdmin_: global.assertAdmin_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    getSettings_: global.getSettings_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    upsertSetting_: global.upsertSetting_,
    invalidateSettingsCache_: global.invalidateSettingsCache_,
    logAudit_: global.logAudit_,
    LockService: global.LockService,
    SpreadsheetApp: global.SpreadsheetApp
  };
  try {
    global.assertAdmin_ = () => 'gpc@uw.edu';
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27' });
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { EXCLUDED_COURSE_FILL_JSON: '' });
    global.getTab_ = (tabName) => ({
      deleteRow: (rowNum) => { (deletedRows[tabName] = deletedRows[tabName] || []).push(rowNum); }
    });
    global.readTabObjects_ = (tabName) => {
      if (tabName === cfg.CONFIG.TABS.ASSIGNMENTS) {
        return [
          { _rowNumber: 2, Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 203' },
          { _rowNumber: 3, Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202' },
          { _rowNumber: 4, Assignment_ID: 'A3', Cycle_ID: '2026-27', Quarter: 'Autumn 2026', Course_Code: 'ANTH 203' }
        ];
      }
      if (tabName === cfg.CONFIG.TABS.RANKED_APPLICANTS) {
        return [
          { _rowNumber: 2, Cycle_ID: '2026-27', Quarter: 'AUT26', Course: 'ANTH 203', Student_Email: 's1@uw.edu' },
          { _rowNumber: 5, Cycle_ID: '2026-27', Quarter: 'AUT26', Course: 'ANTH 203', Student_Email: 's2@uw.edu' }
        ];
      }
      return [];
    };
    global.upsertSetting_ = (k, v) => { upsertedSettings[k] = v; };
    global.invalidateSettingsCache_ = () => { cacheInvalidated = true; };
    global.logAudit_ = (act) => audits.push(act);
    global.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) };
    global.SpreadsheetApp = { flush: () => {} };

    const res = stu.deleteCourseFillRow({ cycleId: '2026-27', courseCode: 'ANTH 203', quarter: 'AUT26' });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.deletedAssignmentsCount, 2);
    assert.strictEqual(res.deletedRankedCount, 2);
    assert.strictEqual(res.excludedFromForecast, true);
    // Verify strictly bottom-up deletion order!
    assert.deepStrictEqual(deletedRows.Assignments, [4, 2], 'Must delete Assignments rows bottom-up');
    assert.deepStrictEqual(deletedRows.Ranked_Applicants, [5, 2], 'Must delete Ranked_Applicants rows bottom-up');
    assert(upsertedSettings.EXCLUDED_COURSE_FILL_JSON && upsertedSettings.EXCLUDED_COURSE_FILL_JSON.includes('AU|ANTH203'));
    assert.strictEqual(cacheInvalidated, true);
    assert(audits.includes('DELETE_COURSE_FILL_ROW'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  // Verify forecast exclusion filter wired in BOTH StudentAppService.gs and LaunchService.gs
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  const lsSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(stuSrc.includes('filterExcludedCourseFill_'), 'StudentAppService.gs must filter excluded forecast rows');
  assert(lsSrc.includes('filterExcludedCourseFill_'), 'LaunchService.gs must filter excluded forecast rows');

  // WorkbenchPage.html 7th Actions column & 5-second delete+undo
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  [
    'PENDING_FILL_DELETE_TIMERS',
    'function clearAllPendingFillDeleteTimers()',
    'function deleteCourseFillRowFromWorkbench(',
    'deleteCourseFillRow({',
    '<th>Actions</th>',
    'colspan="7"',
    'event.stopPropagation(); deleteCourseFillRowFromWorkbench('
  ].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing Wave Z12 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 6. Z13: Allocation Summary Section 7 Complete Applicant Directory
// ---------------------------------------------------------------------------
test('Z13: StudentAppService returns applicationEligibility; Workbench buildApplicantDirectoryRows classifies ASSIGNED, UNASSIGNED (ranked + fallback) & ALERT', () => {
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuSrc.includes('applicationEligibility:') && stuSrc.includes('CONFIG.TABS.APPLICATION_ELIGIBILITY'),
    'StudentAppService.gs getWorkbenchData must return cycle-scoped applicationEligibility');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  [
    '7. Complete Applicant Status, Assignments &amp; Eligible Courses',
    'id="dirSearch"',
    'id="dirStatusFilter"',
    'id="dirCountNote"',
    'id="sumApplicantDirectory"',
    'function buildApplicantDirectoryRows(wb)',
    'function renderApplicantDirectory()'
  ].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing Wave Z13 token: ' + tok);
  });

  const fnMatch = wbHtml.match(/function\s+buildApplicantDirectoryRows\s*\([\s\S]*?\n    \}/);
  assert(fnMatch);
  const ctx = {
    Object, Array, String, Number, Boolean, Set,
    quarterSortWeight: q => String(q || '').startsWith('AU') ? 1 : (String(q || '').startsWith('WI') ? 2 : 3),
    courseTitleFor: code => ({ 'ANTH 202': 'Sociocultural', 'BIO A 206': 'Plagues and Peoples' }[code] || ''),
    isAssignmentSlotOpen: a => String((a && a.Assignment_Status) || '').toUpperCase() === 'DECLINED' || !String((a && a.TA_Email) || '').trim()
  };
  vm.runInNewContext(fnMatch[0], ctx);

  const dirRows = ctx.buildApplicantDirectoryRows({
    courseTitles: { 'ANTH 202': 'Sociocultural', 'BIO A 206': 'Plagues and Peoples' },
    applications: [
      { Student_Email: 'alice@uw.edu', First_Name: 'Alice', Last_Name: 'Kim', Program: 'PhD', Guaranteed_Funding_AU: 'TRUE' },
      { Student_Email: 'bob@uw.edu', First_Name: 'Bob', Last_Name: 'Lee', Program: 'MA' },
      { Student_Email: 'cara@uw.edu', First_Name: 'Cara', Last_Name: 'Patel', Program: 'PhD' },
      { Student_Email: 'dan@uw.edu', First_Name: 'Dan', Last_Name: 'Alert', Program: 'PhD', Academic_Alert: 'Academic Alert' }
    ],
    assignments: [
      { Assignment_ID: 'A1', Quarter: 'AUT26', Course_Code: 'ANTH 202', Slot_Index: 1, TA_Email: 'alice@uw.edu', TA_Name: 'Alice Kim', Instructor_Name: 'Prof One', Assignment_Status: 'ACTIVE', Timesheet_URL: 'https://docs.google.com/ts1', Job_Desc_Status: 'SIGNED' }
    ],
    rankedApplicants: [
      { Email: 'bob@uw.edu', Applicant_Name: 'Bob Lee', Quarter: 'AUT26', Course: 'BIO A 206', Rank: 2, Credential_Strength: 'Strong' },
      { Email: 'bob@uw.edu', Applicant_Name: 'Bob Lee', Quarter: 'WIN27', Course: 'ANTH 202', Rank: 1, Credential_Strength: 'Strong' }
    ],
    applicationEligibility: [
      { Student_Email: 'cara@uw.edu', Subfield: 'Archaeology', Criterion_ID: 'ARCHY_BASE', Rendered_Label: 'ARCHY 205 Eligible' }
    ]
  });

  assert.strictEqual(dirRows.length, 4, 'All 4 cycle applicants must appear');
  const byEm = Object.fromEntries(dirRows.map(r => [r.email, r]));
  assert.strictEqual(byEm['alice@uw.edu'].status, 'ASSIGNED');
  assert.strictEqual(byEm['alice@uw.edu'].assignments.length, 1);
  assert.strictEqual(byEm['alice@uw.edu'].assignments[0].courseCode, 'ANTH 202');
  assert.strictEqual(byEm['bob@uw.edu'].status, 'UNASSIGNED');
  assert.strictEqual(byEm['bob@uw.edu'].rankedCourses.length, 2);
  assert.strictEqual(byEm['bob@uw.edu'].rankedCourses[0].quarter, 'AUT26');
  assert.strictEqual(byEm['cara@uw.edu'].status, 'UNASSIGNED');
  assert.strictEqual(byEm['cara@uw.edu'].eligibilityFallback.length, 1);
  assert.strictEqual(byEm['dan@uw.edu'].status, 'ALERT');
});

// ---------------------------------------------------------------------------
// 7. Z-GUARD-1: Combined Apps Script V8 global scope across all 22 .gs files
// ---------------------------------------------------------------------------
test('Z-GUARD-1: Combined Apps Script V8 global scope compiles cleanly across all 22 TA Allocation .gs files', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'ta_allocation_combined_wave_z_v8.gs' });
});

// ---------------------------------------------------------------------------
// 8. Z-GUARD-2: Strict visual/a11y/zero-Tufte/zero-999px/single-tooltip/Wave-D/vm.Script guards across all 12 HTML pages
// ---------------------------------------------------------------------------
test('Z-GUARD-2: All 12 TA HTML pages pass zero Tufte, Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero <?= JSON.stringify, Wave D & vm.Script', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages');
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/tufte/i.test(html), f + ' contains banned "tufte" text');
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
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const sumIdx = wbHtml.indexOf('function renderAllocationSummary()');
  assert(sumIdx !== -1 && !wbHtml.slice(sumIdx).includes('🟢') && !wbHtml.slice(sumIdx).includes('🔴'), 'Wave D guard: zero green/red dots after renderAllocationSummary()');
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE Z TESTS PASSED.');
