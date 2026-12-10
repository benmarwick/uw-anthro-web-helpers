'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Mirror Apps Script V8 global namespace across modules
const cfg = require('../Config.gs');
global.CONFIG = cfg.CONFIG;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.DEFAULT_CONTRACT_START_ = cfg.DEFAULT_CONTRACT_START_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.quarterKey_ = cfg.quarterKey_;
global.quarterEndIso_ = cfg.quarterEndIso_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const fnd = require('../FundingParser.gs');
global.effectiveFundedFlags_ = fnd.effectiveFundedFlags_;
global.computeGuaranteedFundingCoverage_ = fnd.computeGuaranteedFundingCoverage_;

const rnk = require('../RankingEngine.gs');
global.normCodeKey_ = rnk.normCodeKey_;
global.normalizeQuarterKey_ = rnk.normalizeQuarterKey_;
global.courseQuarterMatchKey_ = rnk.courseQuarterMatchKey_;
global.expandCourseCodeKeys_ = rnk.expandCourseCodeKeys_;

const eml = require('../EmailRenderer.gs');
global.escapeEmailHtml_ = eml.escapeEmailHtml_;
global.et_ = eml.et_;
global.eb_ = eml.eb_;
global.el_ = eml.el_;
global.epara_ = eml.epara_;
global.senderDisplayName_ = eml.senderDisplayName_;
global.resolveSafeModeActive_ = eml.resolveSafeModeActive_;
global.applySafeModeEmailGuard_ = eml.applySafeModeEmailGuard_;
global.renderTaAllocEmail_ = eml.renderTaAllocEmail_;

const mlr = require('../AssignmentMailer.gs');
global.firstNameOf_ = mlr.firstNameOf_;
global.quarterDisplayName_ = mlr.quarterDisplayName_;
global.formatContractStartDate_ = mlr.formatContractStartDate_;

const tsRem = require('../TimesheetReminderService.gs');
const stu = require('../StudentAppService.gs');
const lnc = require('../LaunchService.gs');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(__dirname, '../../..');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running Wave G (G1-G8: Freshness Timestamps, Single Tooltips, Schedule Removal, Vivid Status Colors, Auto-Lifecycle Transitions, Health Monitors & Click-to-Expand Tasks) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. G1: LaunchService.formatRelativeAge_ & buildLaunchFreshness_
// ---------------------------------------------------------------------------
test('G1: LaunchService.formatRelativeAge_ formats just now, today, 1 day ago, N days ago, and never accurately', () => {
  const nowMs = Date.parse('2027-05-10T18:00:00Z');
  assert.strictEqual(lnc.formatRelativeAge_('', nowMs), 'never');
  assert.strictEqual(lnc.formatRelativeAge_('not-a-date', nowMs), 'never');
  assert.strictEqual(lnc.formatRelativeAge_('2027-05-10T17:58:00Z', nowMs), 'just now');
  assert.strictEqual(lnc.formatRelativeAge_('2027-05-10T12:00:00Z', nowMs), 'today');
  assert.strictEqual(lnc.formatRelativeAge_('2027-05-09T12:00:00Z', nowMs), '1 day ago (9 May 2027)');
  assert.strictEqual(lnc.formatRelativeAge_('2027-05-05T12:00:00Z', nowMs), '5 days ago (5 May 2027)');

  const fr = lnc.buildLaunchFreshness_({
    roster: { lastUpdatedAt: '2027-05-08T10:00:00Z' },
    transcriptPrefill: [
      { Student_Email: 'a@uw.edu', Criterion_ID: '__MYGRAD_ID__', MyGrad_ID: '12345', Synced_At: '2027-05-09T10:00:00Z' },
      { Student_Email: 'a@uw.edu', Criterion_ID: 'CRIT-ANTH-01A', MyGrad_ID: '12345', Synced_At: '2027-05-07T10:00:00Z' }
    ],
    fundingLedger: [{ Verified_At: '2027-05-06T10:00:00Z' }],
    auditLog: [{ Action: 'AUTO_FILL_INSTRUCTORS', Timestamp: '2027-05-10T17:59:00Z' }],
    emailLog: [{ Template_Code: 'TS-REMINDER', Status: 'SENT', Timestamp: '2027-05-03T16:00:00Z' }]
  }, nowMs);

  assert.strictEqual(fr.rosterAge, '2 days ago (8 May 2027)');
  assert.strictEqual(fr.rosterLabel, 'last refreshed 2 days ago (8 May 2027)');
  assert.strictEqual(fr.mygradIdsAge, '1 day ago (9 May 2027)');
  assert.strictEqual(fr.mygradIdsLabel, 'last synced 1 day ago (9 May 2027)');
  assert.strictEqual(fr.transcriptPrefillAge, '3 days ago (7 May 2027)');
  assert.strictEqual(fr.legacyFundingAge, '4 days ago (6 May 2027)');
  assert.strictEqual(fr.instructorsAge, 'just now');
  assert.strictEqual(fr.remindersAge, '7 days ago (3 May 2027)');
  assert.strictEqual(fr.remindersLabel, 'last sent 7 days ago (3 May 2027)');
  assert.strictEqual(fr.dashboardLoadedAge, 'just now');
});

// ---------------------------------------------------------------------------
// 2. G1 & G2: LaunchPage displays freshness on Refresh Status & all Step 0 actions
// ---------------------------------------------------------------------------
test('G1 & G2: LaunchPage wires freshness display on Refresh Status (with localStorage) and all Step 0 buttons/accordions', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(html.includes('id="refreshStatusBtn"') && html.includes('id="refreshStatusAge"'), 'Refresh Status header button must display freshness span');
  assert(html.includes('localStorage'), 'LaunchPage must persist last refreshed timestamp in localStorage');
  assert(html.includes('fr.rosterLabel') && html.includes('fr.mygradIdsLabel') && html.includes('fr.transcriptPrefillLabel'));
  assert(html.includes('fr.legacyFundingLabel') && html.includes('fr.instructorsLabel') && html.includes('fr.remindersLabel'));
});

// ---------------------------------------------------------------------------
// 3. G3: Strict Single-Tooltip Guard across WorkbenchPage, LaunchPage, and StudentProfilePage
// ---------------------------------------------------------------------------
test('G3: Zero double-tooltips (no element has both title= and data-tip=; zero inner SVG <title> tags across Workbench, Launch, Profile)', () => {
  ['WorkbenchPage.html', 'LaunchPage.html', 'StudentProfilePage.html'].forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    const afterHead = src.slice(src.indexOf('</head>'));
    const noComments = afterHead.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const noTitleStripper = noComments.replace(/\.replace\(\/<title>\[\\s\\S\]\*\?<\\\/title>\/gi,\s*''\)/g, '');

    const tagsWithBoth = [
      ...noTitleStripper.matchAll(/<[^>\n]*\btitle\s*=[^>\n]*\bdata-tip\s*=|<[^>\n]*\bdata-tip\s*=[^>\n]*\btitle\s*=/gi)
    ];
    assert.strictEqual(tagsWithBoth.length, 0, f + ' has element(s) with both title= and data-tip=');

    const svgTitleNodes = [...noTitleStripper.matchAll(/<title[\s>]/gi)];
    assert.strictEqual(svgTitleNodes.length, 0, f + ' must contain zero inner SVG <title> nodes');

    const nativeTitleAttrs = [...noTitleStripper.matchAll(/\btitle\s*=\s*["']/gi)];
    assert.strictEqual(nativeTitleAttrs.length, 0, f + ' must use data-tip= instead of native title= attributes');
  });

  // Also verify LaunchService metric SVGs emit zero <title> nodes
  const stacked = lnc.buildMetricStackedBarSvg_([{ label: 'Done', value: 5, color: '#4B2E83' }], { total: 10 });
  assert(stacked.startsWith('<svg ') && !stacked.includes('<title>') && stacked.includes('aria-label='));
});

// ---------------------------------------------------------------------------
// 4. G3 (StudentProfilePage VM check): Unified #profileTooltip popover & clean data-tip SVGs
// ---------------------------------------------------------------------------
test('G3: StudentProfilePage uses #profileTooltip popover and emits data-tip + aria-label with zero <title> on all 3 SVGs', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(html.includes('id="profileTooltip"'), 'StudentProfilePage must include #profileTooltip popover');
  assert(html.includes('initProfileTooltips'), 'StudentProfilePage must wire initProfileTooltips');

  const m = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert(m, 'Must find inline script in StudentProfilePage.html');
  const elements = { main: { dataset: { email: 'a@uw.edu' }, innerHTML: '' } };
  const sandbox = {
    document: {
      getElementById: id => elements[id] || { innerHTML: '', textContent: '', style: {} },
      addEventListener: () => {}
    },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener: () => {} },
    google: { script: { run: { withSuccessHandler() { return this; }, withFailureHandler() { return this; }, getUnifiedStudentProfile() {} } } },
    encodeURIComponent, Number, String, Boolean, Array, Object, Math, isNaN
  };
  vm.createContext(sandbox);
  vm.runInContext(m[1], sandbox);

  const svg1 = sandbox.buildMilestoneTrackSvg({ entryQuarter: 'AUT2024', hasAdvisor: 'Yes', anth800Credits: 9 });
  const svg2 = sandbox.buildPriorTaBarSvg(3);
  const svg3 = sandbox.buildOeaGaugeSvg(4.6);
  [svg1, svg2, svg3].forEach((s, idx) => {
    assert(s.includes('data-tip='), 'SVG #' + (idx + 1) + ' must carry data-tip');
    assert(s.includes('aria-label='), 'SVG #' + (idx + 1) + ' must carry aria-label');
    assert(!s.includes('<title>'), 'SVG #' + (idx + 1) + ' must NOT carry inner <title>');
  });
});

// ---------------------------------------------------------------------------
// 5. G4: Workbench Editable Assignments removes Schedule & Sections while preserving Meeting_Schedule in Sheet
// ---------------------------------------------------------------------------
test('G4: WorkbenchPage removes Schedule & Sections column and StudentAppService preserves Meeting_Schedule when omitted', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(!wbHtml.includes('Schedule &amp; Sections'), 'Editable Assignments header must not include Schedule & Sections');
  assert(!wbHtml.includes('class="f-sched"'), 'Editable Assignments rows must not render .f-sched input');
  assert(!wbHtml.includes('meetingSchedule: tr.querySelector'), 'readEditPayloadFromRow must not read meetingSchedule');
  assert(wbHtml.includes('colspan="8"'), 'Loading/empty row colspan must be updated to 8');
  // The 9-column Applications tab (added later) legitimately uses colspan="9"; only the Assignments table must not.
  assert(!/colspan="9"[^<]*(Loading assignments|No matching assignments)/.test(wbHtml), 'Stale colspan="9" must be removed from the Assignments table');

  // StudentAppService preserves existing Meeting_Schedule when edit omits meetingSchedule
  const row = { Assignment_ID: 'ASG-1', Meeting_Schedule: 'TTh 1:30-3:20, sections AA, AB', TA_Email: 'a@uw.edu', Assignment_Status: 'ACCEPTED', GPC_Notes: '' };
  const next = stu.applyAssignmentEditToRow_(row, { assignmentId: 'ASG-1', gpcNotes: 'Checked' }, 'bmarwick@uw.edu', '2027-05-10T00:00:00Z');
  assert.strictEqual(next.Meeting_Schedule, 'TTh 1:30-3:20, sections AA, AB', 'Meeting_Schedule must remain intact when omitted by UI');
});

// ---------------------------------------------------------------------------
// 6. G5: Workbench Vivid Traffic-Light Status Colors & Live onStatusSelectChange
// ---------------------------------------------------------------------------
test('G5: WorkbenchPage styles Status <td> and <select class="f-status"> with exact traffic-light colors and live updates', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  [
    '#DCFCE7', '#15803D', '#14532D', // ACCEPTED
    '#D1FAE5', '#047857', '#064E3B', // ACTIVE
    '#FEE2E2', '#DC2626', '#991B1B', // DECLINED
    '#DBEAFE', '#2563EB', '#1E3A8A', // OFFER_SENT / CHANGE_SENT
    '#FEF3C7', '#D97706', '#78350F', // READY_TO_NOTIFY / CHANGE_PENDING
    '#EDE9FE', '#5B21B6', '#3B0764', // COMPLETED
    '#F3F4F6', '#9CA3AF', '#374151'  // PROPOSED
  ].forEach(hex => assert(wbHtml.includes(hex), 'WorkbenchPage missing status color ' + hex));

  assert(wbHtml.includes('function onStatusSelectChange(sel)'), 'Must define live onStatusSelectChange handler');
  assert(wbHtml.includes('<td class="status-cell"><select class="f-status \' + stFill'), 'Wave J8 applies status-cell neutrally on <td> and traffic-light st-* strictly on <select class="f-status">');
  assert(wbHtml.includes('class="f-status \' + stFill'), 'Must apply status class to <select class="f-status">');
  assert(wbHtml.includes('onchange="onStatusSelectChange(this)"'), 'Status select must wire onchange="onStatusSelectChange(this)"');
});

// ---------------------------------------------------------------------------
// 7. G6: Automatic Assignment Lifecycle Transitions (ACCEPTED -> ACTIVE -> COMPLETED)
// ---------------------------------------------------------------------------
test('G6: evaluateAssignmentLifecycleTransition_ enforces BOTH JD signed AND contract start for ACTIVE, and eval/quarter-end for COMPLETED', () => {
  const cycle = { Cycle_ID: '2027-28', Contract_Start_AU: '2027-09-16', Contract_Start_WI: '2027-12-16', Contract_Start_SP: '2028-03-16' };

  // 1. ACCEPTED + JD COMPLETED, BEFORE contract start -> stays ACCEPTED
  const beforeStart = tsRem.evaluateAssignmentLifecycleTransition_(
    { Assignment_Status: 'ACCEPTED', Quarter: 'AUT27', Contract_Start_Date: '2027-09-16', Job_Desc_Status: 'COMPLETED' },
    cycle, '2027-09-15'
  );
  assert.strictEqual(beforeStart.changed, false);
  assert.strictEqual(beforeStart.toStatus, 'ACCEPTED');

  // 2. ACCEPTED + ON contract start, JD NOT completed -> stays ACCEPTED
  const noJd = tsRem.evaluateAssignmentLifecycleTransition_(
    { Assignment_Status: 'ACCEPTED', Quarter: 'AUT27', Contract_Start_Date: '2027-09-16', Job_Desc_Status: 'TA_REVIEW_PENDING' },
    cycle, '2027-09-20'
  );
  assert.strictEqual(noJd.changed, false);
  assert.strictEqual(noJd.toStatus, 'ACCEPTED');

  // 3. ACCEPTED + JD COMPLETED + ON/AFTER contract start -> ACTIVE
  const toActive = tsRem.evaluateAssignmentLifecycleTransition_(
    { Assignment_Status: 'ACCEPTED', Quarter: 'AUT27', Contract_Start_Date: '2027-09-16', Job_Desc_Status: 'COMPLETED' },
    cycle, '2027-09-16'
  );
  assert.strictEqual(toActive.changed, true);
  assert.strictEqual(toActive.toStatus, 'ACTIVE');

  // 4. ACCEPTED + JD SIGNED + past quarter end -> directly COMPLETED
  const directComplete = tsRem.evaluateAssignmentLifecycleTransition_(
    { Assignment_Status: 'ACCEPTED', Quarter: 'AUT27', Contract_Start_Date: '2027-09-16', Job_Desc_Status: 'SIGNED' },
    cycle, '2027-12-20'
  );
  assert.strictEqual(directComplete.changed, true);
  assert.strictEqual(directComplete.toStatus, 'COMPLETED');

  // 5. ACTIVE + Eval_Status COMPLETED (even before quarter end) -> COMPLETED
  const activeEvalDone = tsRem.evaluateAssignmentLifecycleTransition_(
    { Assignment_Status: 'ACTIVE', Quarter: 'AUT27', Contract_Start_Date: '2027-09-16', Job_Desc_Status: 'COMPLETED', Eval_Status: 'COMPLETED' },
    cycle, '2027-12-10'
  );
  assert.strictEqual(activeEvalDone.changed, true);
  assert.strictEqual(activeEvalDone.toStatus, 'COMPLETED');

  // 6. ACTIVE + past quarter end (even if Eval_Status not COMPLETED) -> COMPLETED
  const activePastEnd = tsRem.evaluateAssignmentLifecycleTransition_(
    { Assignment_Status: 'ACTIVE', Quarter: 'AUT27', Contract_Start_Date: '2027-09-16', Job_Desc_Status: 'COMPLETED', Eval_Status: 'IN_PROGRESS' },
    cycle, '2027-12-20'
  );
  assert.strictEqual(activePastEnd.changed, true);
  assert.strictEqual(activePastEnd.toStatus, 'COMPLETED');

  // 7. Non-transitional statuses are NEVER modified
  ['PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT', 'CHANGE_PENDING', 'CHANGE_SENT', 'DECLINED', 'COMPLETED'].forEach(st => {
    const res = tsRem.evaluateAssignmentLifecycleTransition_(
      { Assignment_Status: st, Quarter: 'AUT27', Contract_Start_Date: '2027-09-16', Job_Desc_Status: 'COMPLETED', Eval_Status: 'COMPLETED' },
      cycle, '2028-01-10'
    );
    assert.strictEqual(res.changed, false, 'Status ' + st + ' must never be auto-modified');
    assert.strictEqual(res.toStatus, st);
  });
});

// ---------------------------------------------------------------------------
// 8. G6 Cross-Module Wiring: TimesheetReminderService, StudentAppService, LaunchService
// ---------------------------------------------------------------------------
test('G6: syncAssignmentLifecycleStatuses_ is wired into sendWeeklyTimesheetReminders, getWorkbenchData, and getLaunchDashboardData', () => {
  const tsSrc = fs.readFileSync(path.join(appDir, 'TimesheetReminderService.gs'), 'utf8');
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  const lncSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');

  assert(/function syncAssignmentLifecycleStatuses_\s*\(/.test(tsSrc), 'TimesheetReminderService must define syncAssignmentLifecycleStatuses_');
  assert(tsSrc.includes('syncAssignmentLifecycleStatuses_(null, now)'), 'sendWeeklyTimesheetReminders must call syncAssignmentLifecycleStatuses_');
  assert(stuSrc.includes('syncAssignmentLifecycleStatuses_(targetCycle)'), 'getWorkbenchData must call syncAssignmentLifecycleStatuses_');
  assert(lncSrc.includes('syncAssignmentLifecycleStatuses_(targetCycleId)'), 'getLaunchDashboardData must call syncAssignmentLifecycleStatuses_');
});

// ---------------------------------------------------------------------------
// 9. G7: LaunchService separates Live Health Monitors from Core Tasks (Steps 0-6)
// ---------------------------------------------------------------------------
test('G7: buildLaunchStageMetrics_ returns 3 Live Health Monitors and 7 Core Workflow Tasks (Steps 0 through 6 only)', () => {
  const metrics = lnc.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v1.0', App_Due_Date: '2027-04-01' },
    courses: [{ Course_Code: 'ANTH 213', Active: 'TRUE', Summer_Only: 'FALSE' }],
    facultyRequests: [{ Cycle_ID: '2027-28', Course_Code: 'ANTH 213', Review_Status: 'CONFIRMED' }],
    forecastCoverage: { checkedForecastCourses: 1, missingCourses: [], missingCriteria: [], allCovered: true },
    applications: [{ Cycle_ID: '2027-28', Status: 'SUBMITTED', Student_Email: 'a@uw.edu', Funding_Verification_Status: 'GPC_VERIFIED', Self_Funded_AU: 'YES' }],
    assignments: [{ Cycle_ID: '2027-28', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'TA_REVIEW_PENDING', TA_Email: 'a@uw.edu', Quarter: 'AUT27', Course_Code: 'ANTH 213' }],
    guaranteedCoverage: { totalObligations: 1, coveredCount: 1, uncoveredCount: 0, doubleBookedCount: 0, allCovered: true, uncoveredItems: [] },
    roster: { gradReviewActiveCount: 30, incomingPendingCount: 3 },
    transcriptPrefill: [{ Student_Email: 'a@uw.edu', Criterion_ID: '__MYGRAD_ID__', MyGrad_ID: '99999' }],
    gradReview: {
      annualReview: { total: 1, completed: 1, programPending: 0, advisorPending: 0, studentPending: 0, responsePending: 0, escalated: 0, recordsReleased: 1 },
      courseFeedback: { requestsTotal: 0, requestsSubmitted: 0, requestsPending: 0, commentsTotal: 0, commentsReleased: 0, followupFlags: 0, byQuarter: {} }
    }
  });

  // 3 Live Health Monitors
  assert(Array.isArray(metrics.monitors) && metrics.monitors.length === 3, 'Must return 3 Live Health Monitors');
  assert.deepStrictEqual(
    metrics.monitors.map(m => m.key),
    ['guaranteedCoverage', 'offerYield', 'quarterFill']
  );

  // 12 Core Workflow Tasks: A1..A7 Annual + Q1..Q5 Quarterly (Wave AE added Q1 quarterlyCourseNotices)
  assert(Array.isArray(metrics.tasks) && metrics.tasks.length === 12, 'Must return 12 Core Workflow Tasks (Steps 1-12)');
  assert.deepStrictEqual(metrics.tasks.map(t => t.step), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  assert.deepStrictEqual(
    metrics.tasks.map(t => t.key),
    ['advisorCommitteeAudit', 'prepareCycle', 'facultyReview', 'forecastCoverage', 'applicationsAndFunding', 'rankAndSendOffers', 'annualGradReview', 'quarterlyCourseNotices', 'jobDescriptions', 'midQuarterCheckIn', 'courseFeedback', 'evaluationsAndTimesheets']
  );

  // Every task carries description, completionCriteria, and detailSvg
  metrics.tasks.forEach(t => {
    assert(typeof t.description === 'string' && t.description.length > 20, 'Task ' + t.key + ' missing description');
    assert(typeof t.completionCriteria === 'string' && t.completionCriteria.length > 10, 'Task ' + t.key + ' missing completionCriteria');
    assert(typeof t.detailSvg === 'string' && t.detailSvg.startsWith('<svg '), 'Task ' + t.key + ' missing detailSvg');
    assert(!t.detailSvg.includes('<title>'), 'Task ' + t.key + ' detailSvg must not include <title>');
  });

  // computeTaskLifecycleState_ classifies tasks cleanly
  const lc = lnc.computeTaskLifecycleState_(metrics.tasks, { Cycle_ID: '2027-28', Published_Version: 'v1.0', App_Due_Date: '2027-04-01' }, '2027-05-01', []);
  assert.strictEqual(lc.tasks.length, 12);
  assert.strictEqual(lc.tasks[1].state, 'completed');
  assert.strictEqual(lc.tasks[2].state, 'completed');
  assert.strictEqual(lc.tasks[3].state, 'completed');
  assert.strictEqual(lc.tasks[4].state, 'completed');
  assert.strictEqual(lc.tasks[5].state, 'completed');
  assert.strictEqual(lc.tasks[8].key, 'jobDescriptions');
});

// ---------------------------------------------------------------------------
// 10. G7 & G8: LaunchPage renders Health Monitors strip & click-to-expand Steps 0-6 with Tufte panels
// ---------------------------------------------------------------------------
test('G7 & G8: LaunchPage renders workflow timelines outside tasks and click-to-expand Steps 0-6 Tufte detail panels', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  // Wave AY Item 3 removed the 3 top monitor cards (#healthMonitorsStrip) while keeping the Annual/Quarterly timeline strips.
  assert(html.includes('id="workflowProgressInline"'), 'LaunchPage must keep #workflowProgressInline');
  assert(!html.includes('id="healthMonitorsStrip"'), 'Wave AY Item 3 removes #healthMonitorsStrip');
  assert(html.includes('toggleTaskExpand('), 'LaunchPage must wire toggleTaskExpand()');
  assert(html.includes('buildTaskExpandedHtml('), 'LaunchPage must wire buildTaskExpandedHtml()');
  assert(html.includes('class="task-expand-panel"'), 'Expanded row must render .task-expand-panel');
  assert(html.includes('Completion criterion:'), 'Expanded row must display completion criteria');
  assert(html.includes('t.detailSvg'), 'Expanded row must render step-specific Tufte detailSvg');
  // Wave H5: All 5 Step 0/4/6 utility tools are embedded inside the expandable workflow rows
  assert(html.includes('buildStep0ToolsHtml') && html.includes('buildStep4ToolsHtml') && html.includes('buildStep6ToolsHtml'));
});

// ---------------------------------------------------------------------------
// 11. G-GUARD-1: Visual Palette, Pill CSS, Email Ochre, and HtmlService Template Guards
// ---------------------------------------------------------------------------
test('G-GUARD-1: All 10 web HTML pages keep Husky #4B2E83/#85754D, zero 999px pills, zero <?= JSON.stringify ?>; emails stay warm ochre #8A5A00', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12);
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(/#4B2E83/i.test(src), f + ' missing Husky purple #4B2E83');
    assert(/#85754D/i.test(src), f + ' missing Husky gold #85754D');
    assert(!src.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify(...) ?>');
    const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
    assert(!/border-radius\s*:\s*999px/i.test(noComments), f + ' must not use 999px pill CSS');
  });

  const mail = mlr.composeAssignmentEmail_({
    Quarter: 'AUT27', Course_Code: 'ANTH 213', Instructor_Name: 'Prof X',
    Instructor_Email: 'px@uw.edu', TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu',
    Contract_Start_Date: '2027-09-16'
  }, { timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS/edit' });
  assert(mail.htmlBody.includes('#8A5A00') && !mail.htmlBody.includes('#4B2E83'));
});

// ---------------------------------------------------------------------------
// 12. G-GUARD-2: Full vm.Script Compilation Guard across all .gs, bookmarklet, and 10 HTML <script> blocks
// ---------------------------------------------------------------------------
test('G-GUARD-2: All .gs files, bookmarklet-mygrad-table-audit.js, and all 10 HTML <script> blocks compile cleanly via vm.Script', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert(gsFiles.length >= 21, 'Expected at least 21 .gs files');
  gsFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    new vm.Script(src, { filename: f });
  });

  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  new vm.Script(bkSrc, { filename: 'bookmarklet-mygrad-table-audit.js' });

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12);
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    const scripts = [...src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
    assert(scripts.length >= 1, f + ' must contain at least one <script> block');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + ':script#' + (idx + 1) });
    });
  });
});

// ---------------------------------------------------------------------------
// 13. G-SAFE-1: Safe Mode Redirect Delivery Reporting & Email_Log Logging
// ---------------------------------------------------------------------------
test('G-SAFE-1: Email senders return actual delivered recipient + redirected flag, log SENT_SAFE_MODE, and Workbench warns upfront', () => {
  const jdSrc = fs.readFileSync(path.join(appDir, 'JobDescriptionService.gs'), 'utf8');
  assert(jdSrc.includes('const delivered = sendFormattedTaEmail_('), 'JobDescriptionService must capture delivered result from sendFormattedTaEmail_');
  assert(jdSrc.includes('to: delivered.to') && jdSrc.includes('intendedTo: mail.to') && jdSrc.includes('redirected: Boolean(delivered.redirected)'), 'JobDescriptionService must return actual delivered.to and redirected flag');
  assert(jdSrc.includes("delivered.redirected ? 'SENT_SAFE_MODE' : 'SENT'"), 'JobDescriptionService must log JD invite to Email_Log with SENT_SAFE_MODE');

  const mlSrc = fs.readFileSync(path.join(appDir, 'AssignmentMailer.gs'), 'utf8');
  assert(mlSrc.includes('const delivered = sendFormattedTaEmail_('), 'AssignmentMailer must capture delivered result from sendFormattedTaEmail_');
  assert(mlSrc.includes('to: delivered.to') && mlSrc.includes('intendedTo: msg.to') && mlSrc.includes('redirected: Boolean(delivered.redirected)'), 'AssignmentMailer must return actual delivered.to and redirected flag');
  assert(mlSrc.includes("delivered.redirected ? 'SENT_SAFE_MODE' : 'SENT'"), 'AssignmentMailer must log SENT_SAFE_MODE in Email_Log');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  // Wave AV Part 2: calm Safe Mode toast copy ("Sent to you only, as a test (Safe Mode is on).")
  assert(wbHtml.includes("uwToast('Sent to you only, as a test (Safe Mode is on). Job Description status: ' + lowerFirst(statusWords(r.jobDescStatus)) + '.'"), 'Workbench sendJdInvite alert must report Safe Mode redirect clearly');
  assert(wbHtml.includes("uwToast('Sent to you only, as a test (Safe Mode is on).'"), 'Workbench sendEmail alert must report Safe Mode redirect clearly');
});

console.log('\nALL ' + passed + ' WAVE G TESTS PASSED.');
