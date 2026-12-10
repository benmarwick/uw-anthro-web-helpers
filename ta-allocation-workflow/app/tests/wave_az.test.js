'use strict';

/**
 * Wave AZ Regression & Verification Tests
 *
 * Covers all 6 Wave AZ items:
 *   AZ-1: A5 unfold shows compact Q5-style TA Applications table AND Guaranteed-Funding Students table
 *   AZ-2: A7 unfold shows submitted annual reviews (one row per student, click to open full review on ?view=program&review=<id>)
 *   AZ-3a: Q1 unfold shows ONLY the current quarter, one row per course (Q5 compact table style)
 *   AZ-3b: Q4 unfold deletes "Check Before Launch" from the title and fixes nested .mini-table padding & column wrapping
 *   AZ-4: Rename hub "Launch" -> "MyAnthGrad" across both apps & READMEs while keeping ?view=launch & verb uses intact
 *   AZ-5: Workbench Assignments saveRow() and saveAllEditedRows() emit clear success & failure toast notifications
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const TA_APP = path.join(REPO_ROOT, 'ta-allocation-workflow', 'app');
const GR_APP = path.join(REPO_ROOT, 'grad-progress-review-workflow', 'app');

const readTa = (name) => fs.readFileSync(path.join(TA_APP, name), 'utf8');
const readGr = (name) => fs.readFileSync(path.join(GR_APP, name), 'utf8');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    failed++;
    console.error('  FAIL:', name);
    console.error('       ', err && err.stack ? err.stack : err);
  }
}

function loadLaunchService() {
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Set,
    Map,
    Error,
    CONFIG: {
      ACTIVE_CYCLE_ID: '2026-27',
      GRAD_REVIEW_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/GR/exec'
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readTa('LaunchService.gs'), ctx, { filename: 'LaunchService.gs' });
  return ctx;
}

function extractFunction(src, signature) {
  const start = src.indexOf(signature);
  assert(start !== -1, 'Could not locate ' + signature);
  let i = src.indexOf('{', start);
  let depth = 0;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('Unterminated function: ' + signature);
}

console.log('Running Wave AZ tests...');

// 1. AZ-1: A5 unfold shows simple Applications table AND Guaranteed-Funding Students table
test('AZ-1: buildLaunchApplicationsSummary_ + A5 unfold render both Applications and Funded Students tables', () => {
  const ctx = loadLaunchService();
  const cycle = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const applications = [
    {
      Cycle_ID: '2026-27', Status: 'SUBMITTED', Submitted_At: '2026-04-02T16:00:00Z',
      Student_Email: 'alice@uw.edu', First_Name: 'Alice', Last_Name: 'Aardvark',
      Program: 'PhD', Subfield: 'Archaeology',
      Avail_AU: 'YES', Avail_WI: 'YES', Avail_SP: 'NO',
      Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'YES', Verified_Funded_WI: 'YES', Verified_Funded_SP: 'NO'
    },
    {
      Cycle_ID: '2026-27', Status: 'DRAFT', Updated_At: '2026-04-03T10:00:00Z',
      Student_Email: 'bob@uw.edu', First_Name: 'Bob', Last_Name: 'Bison',
      Program: 'MA', Subfield: 'Socio-cultural',
      Avail_AU: 'YES', Avail_WI: 'NO', Avail_SP: 'YES',
      Funding_Verification_Status: '', Self_Funded_AU: 'NO', Self_Funded_WI: 'NO', Self_Funded_SP: 'NO'
    }
  ];
  const guaranteedCoverage = {
    obligations: [
      { studentEmail: 'alice@uw.edu', studentName: 'Alice Aardvark', program: 'PhD', quarterKey: 'AU', quarterLabel: 'AUT26', verificationStatus: 'GPC_VERIFIED', state: 'COVERED', assignedCourses: ['ANTH 201'] },
      { studentEmail: 'alice@uw.edu', studentName: 'Alice Aardvark', program: 'PhD', quarterKey: 'WI', quarterLabel: 'WIN27', verificationStatus: 'GPC_VERIFIED', state: 'UNASSIGNED', assignedCourses: [] }
    ]
  };
  const summary = JSON.parse(JSON.stringify(ctx.buildLaunchApplicationsSummary_(applications, cycle, guaranteedCoverage, [], [])));
  assert.strictEqual(summary.totalCount, 2);
  assert.strictEqual(summary.submittedCount, 1);
  assert.strictEqual(summary.draftCount, 1);
  assert.strictEqual(summary.applications[0].studentName, 'Alice Aardvark', 'Submitted apps sort before drafts');
  assert.deepStrictEqual(summary.applications[0].availQuarters, ['AUT26', 'WIN27']);
  assert.deepStrictEqual(summary.applications[0].fundedQuarters, ['AUT26', 'WIN27']);
  assert.strictEqual(summary.fundedStudents.length, 1);
  assert.strictEqual(summary.fundedStudents[0].coveredCount, 1);
  assert.strictEqual(summary.fundedStudents[0].totalCount, 2);
  assert.strictEqual(summary.fundedStudents[0].state, 'UNASSIGNED');

  const launchHtml = readTa('LaunchPage.html');
  const fnSrc = extractFunction(launchHtml, '    function buildStep3ToolsHtml(d) {');
  const uiCtx = {
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    yearName: (s) => String(s || ''),
    launchSignatureLines: () => ['— Coordinator'],
    tipAttrs: () => '',
    statusWords: (s) => String(s || ''),
    renderStatusSpan: () => '',
    studentProfileLink: (name) => '<a>' + name + '</a>',
    SUB_DETAILS_OPEN: {}
  };
  vm.createContext(uiCtx);
  vm.runInContext(fnSrc, uiCtx);
  const a5Html = uiCtx.buildStep3ToolsHtml({
    appUrl: 'https://example.test/ta',
    cycle,
    applicationsSummary: summary,
    freshness: {},
    roster: {},
    transcriptPrefill: {},
    gpc: { name: 'Coordinator', email: 'gpc@uw.edu' }
  });
  assert(a5Html.includes('id="a5ApplicationsTable"'), 'A5 renders compact Applications table');
  assert(a5Html.includes('id="a5FundedStudentsTable"'), 'A5 keeps Guaranteed-Funding Students table');
  assert(a5Html.includes('Alice Aardvark') && a5Html.includes('Bob Bison'));
  assert(a5Html.includes('ANTH 201') && a5Html.includes('1 / 2 covered'));
});

// 2. AZ-2: A7 unfold shows submitted reviews (one row per student, click to open full review on Program.html?review=<id>)
test('AZ-2: A7 renders submitted reviews with click-through to ?view=program&review=<id>, and Program.html opens that card', () => {
  const ctx = loadLaunchService();
  const cycle = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const gradData = {
    students: [
      { Email: 'alice@uw.edu', Name: 'Alice Student', Program: 'PhD', Subfield: 'Archaeology', Advisor_Emails: 'adv@uw.edu', Status: 'ACTIVE' },
      { Email: 'bob@uw.edu', Name: 'Bob Student', Program: 'PhD', Subfield: 'Biological', Advisor_Emails: 'adv2@uw.edu', Status: 'ACTIVE' }
    ],
    reviews: [
      { Review_ID: 'REV-2027-01', Cycle: '2027', Student_Email: 'alice@uw.edu', Program: 'PhD', Type: 'ANNUAL', Status: 'PROGRAM_PENDING', Due_Date: '2027-05-01' },
      { Review_ID: 'REV-2027-02', Cycle: '2027', Student_Email: 'bob@uw.edu', Program: 'PhD', Type: 'ANNUAL', Status: 'STUDENT_PENDING', Due_Date: '2027-05-01' }
    ],
    feedbackRecords: [],
    feedbackRequests: [],
    enrollments: [],
    courseFeedback: [],
    cfSchedule: []
  };
  const m = JSON.parse(JSON.stringify(ctx.buildGradReviewLaunchMetrics_(gradData, cycle)));
  assert.strictEqual(m.annualReview.launchedRows.length, 2);
  assert.strictEqual(m.annualReview.submittedRows.length, 1, 'Only reviews past STUDENT_PENDING count as submitted');
  assert.strictEqual(m.annualReview.submittedRows[0].reviewId, 'REV-2027-01');

  const launchHtml = readTa('LaunchPage.html');
  const fnSrc = extractFunction(launchHtml, '    function buildAnnualGradReviewToolsHtml(t, d) {');
  const uiCtx = {
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    safeHref: (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : ''),
    tipAttrs: () => '',
    statusWords: (s) => String(s || ''),
    studentProfileLink: (name) => '<a>' + name + '</a>'
  };
  vm.createContext(uiCtx);
  vm.runInContext(fnSrc, uiCtx);
  const a7Html = uiCtx.buildAnnualGradReviewToolsHtml({}, {
    appUrl: 'https://example.test/ta',
    gradReviewLinks: { programUrl: 'https://example.test/gr?view=program' },
    gradReviewSummary: m
  });
  assert(a7Html.includes('id="a7AnnualReviewTable"'));
  assert(a7Html.includes('Alice Student'), 'Submitted student appears in A7 table');
  assert(!a7Html.includes('Bob Student'), 'Unsubmitted STUDENT_PENDING student is excluded from submitted reviews table');
  assert(a7Html.includes('https://example.test/gr?view=program&amp;review=REV-2027-01'), 'Row links directly to full review page');
  assert(a7Html.includes('>Open Review ↗</a>'));

  // Graduate Review WebApp.gs sanitizes review param and Program.html opens & scrolls to that review
  const grWebApp = readGr('WebApp.gs');
  assert(grWebApp.includes('function gprReviewIdParam_(params)'), 'WebApp.gs defines gprReviewIdParam_');
  assert(grWebApp.includes("return page_('Program', 'Annual Review', { reviewId: gprReviewIdParam_(p) });"));
  const grCtx = { String };
  vm.createContext(grCtx);
  vm.runInContext(extractFunction(grWebApp, 'function gprReviewIdParam_(params) {'), grCtx);
  assert.strictEqual(grCtx.gprReviewIdParam_({ review: 'REV-2027-01' }), 'REV-2027-01');
  assert.strictEqual(grCtx.gprReviewIdParam_({ review: '<script>bad</script>' }), '', 'Rejects invalid review ID characters');

  const progHtml = readGr('Program.html');
  assert(progHtml.includes('DATA.reviewId') && progHtml.includes("ACTIVE_PFILTER = 'all'") && progHtml.includes('OPEN_CARDS[targetReviewId] = true'));
  assert(progHtml.includes("uwScrollIntoView(targetCardEl, { block: 'start' })"));
});

// 3. AZ-3a: Q1 unfold shows ONLY the current quarter, one row per course
test('AZ-3a: Q1 unfold shows ONLY the current quarter with one row per course', () => {
  const ctx = loadLaunchService();
  const cycle = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const assignments = [
    { Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 201', Instructor_Name: 'Prof. One', Instructor_Email: 'one@uw.edu', TA_Name: 'TA Alpha', TA_Email: 'alpha@uw.edu', Assignment_Status: 'ACCEPTED', Last_Email_Sent_At: '2026-09-10' },
    { Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 201', Instructor_Name: 'Prof. One', Instructor_Email: 'one@uw.edu', TA_Name: 'TA Beta', TA_Email: 'beta@uw.edu', Assignment_Status: 'READY_TO_NOTIFY' },
    { Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 302', Instructor_Name: 'Prof. Two', Instructor_Email: 'two@uw.edu', TA_Name: 'TA Gamma', TA_Email: 'gamma@uw.edu', Assignment_Status: 'PROPOSED' },
    { Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ANTH 499', Instructor_Name: 'Prof. Winter', Instructor_Email: 'win@uw.edu', TA_Name: 'TA Delta', TA_Email: 'delta@uw.edu', Assignment_Status: 'PROPOSED' }
  ];
  const metrics = JSON.parse(JSON.stringify(ctx.buildLaunchStageMetrics_({
    cycle,
    courses: [],
    facultyRequests: [],
    forecastCoverage: { totalForecastCourses: 0, coveredCount: 0, openEligibilityCourses: 0, items: [] },
    applications: [],
    fundingLedger: [],
    assignments,
    annualOffers: [],
    midQuarterCheckIns: [],
    gradReview: {},
    advisorAudit: { totalChecked: 0, flaggedCount: 0, flaggedStudents: [] },
    emailLog: [],
    incomingStudents: [],
    roster: {},
    transcriptPrefill: {},
    analytics: { guaranteedCoverage: { totalObligations: 0, coveredCount: 0, uncoveredCount: 0, doubleBookedCount: 0 }, courseFill: [] }
  })));

  const q1Task = metrics.tasks.find(t => t.key === 'quarterlyCourseNotices');
  assert(q1Task && q1Task.byQuarter && q1Task.byQuarter.AUT26);
  assert.strictEqual(q1Task.byQuarter.AUT26.courses.length, 2, 'AUT26 groups 3 TA assignments into 2 course rows');
  assert.strictEqual(q1Task.byQuarter.AUT26.courses[0].courseCode, 'ANTH 201');
  assert.strictEqual(q1Task.byQuarter.AUT26.courses[0].tas.length, 2, 'ANTH 201 aggregates both TAs onto one course row');
  assert.strictEqual(q1Task.byQuarter.AUT26.courses[0].status, 'PARTIAL');
  assert.strictEqual(q1Task.byQuarter.WIN27.courses.length, 1);

  const launchHtml = readTa('LaunchPage.html');
  const fnSrc = extractFunction(launchHtml, '    function buildQuarterlyNoticesToolsHtml(t, d) {');
  const uiCtx = {
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    statusWords: (s) => String(s || ''),
    studentProfileLink: (name) => '<a>' + name + '</a>',
    ACTIVE_CYCLE_ID: '2026-27',
    WORKFLOW_QUARTER_FILTER: 'ALL'
  };
  vm.createContext(uiCtx);
  vm.runInContext(fnSrc, uiCtx);
  const q1Html = uiCtx.buildQuarterlyNoticesToolsHtml(q1Task, {
    appUrl: 'https://example.test/ta',
    cycle,
    academicCalendar: { matchesActiveCycle: true, quarterShort: 'AUT26', quarterCode: 'AUT2026' }
  });
  assert(q1Html.includes('id="q1CurrentQuarterTable"'), 'Q1 renders current-quarter per-course table');
  assert(q1Html.includes('ANTH 201') && q1Html.includes('ANTH 302'), 'Current quarter courses appear');
  assert(!q1Html.includes('ANTH 499'), 'Non-current quarter (WIN27) courses are omitted');
  assert(!q1Html.includes('Course &amp; Instructor Notices by Quarter'), 'Old 3-quarter summary title is replaced');
});

// 4. AZ-3b: Q4 unfold deletes "Check Before Launch" from title and fixes nested .mini-table padding & wrapping
test('AZ-3b: Q4 removes "Check Before Launch" title and fixes .task-detail-row > td specificity & column wrapping', () => {
  const launchHtml = readTa('LaunchPage.html');
  assert(!launchHtml.includes('Check Before Launch — Course Feedback Pages'), 'Old "Check Before Launch" card title is deleted');
  assert(launchHtml.includes('<span class="task-tool-title">Course Feedback Pages</span>'), 'Clean Q4 card title used');
  assert(launchHtml.includes('.workflow-table tr.task-detail-row > td {'), 'Direct-child selector prevents zero-padding clobber on nested .mini-table cells');
  assert(!launchHtml.includes('.workflow-table tr.task-detail-row td {'), 'Descendant padding:0 rule is removed');
  assert(launchHtml.includes('#q4CheckBeforeLaunchTable .q4-col-email') && launchHtml.includes('overflow-wrap: anywhere'), 'Email column wraps cleanly');
  assert(launchHtml.includes('class="q4-stu-line"'), 'Students stack cleanly one per line instead of cramped inline runs');
});

// 5. AZ-4: Rename hub "Launch" -> "MyAnthGrad" everywhere while keeping ?view=launch & verb uses intact
test('AZ-4: Hub renamed to MyAnthGrad across both apps & READMEs with byte-identical UW SHARED SHELL and ?view=launch preserved', () => {
  const taWeb = readTa('WebApp.gs');
  const grWeb = readGr('WebApp.gs');
  const extractShell = (src) => {
    const s = src.indexOf('/* === UW SHARED SHELL: START ===');
    const e = src.indexOf('/* === UW SHARED SHELL: END === */');
    assert(s !== -1 && e > s);
    return src.slice(s, e);
  };
  assert.strictEqual(extractShell(taWeb), extractShell(grWeb), 'UW SHARED SHELL remains byte-identical');
  assert(taWeb.includes("{ id: 'launch', app: 'ta', label: 'MyAnthGrad', href: taBase + '?view=launch'"), 'Nav label is MyAnthGrad with ?view=launch preserved');
  assert(taWeb.includes("title: 'MyAnthGrad (' + yearTitle + ') — TA Allocation'"));
  assert(taWeb.includes("return uwShellStaffBackHtml_(taBase + '?view=launch', 'MyAnthGrad');"));

  const launchHtml = readTa('LaunchPage.html');
  assert(launchHtml.includes('<title>MyAnthGrad — TA Allocation — UW Anthropology</title>'));
  assert(launchHtml.includes('<h1>MyAnthGrad<span id="hdrCycle" hidden>'));
  // Verb uses preserved!
  assert(launchHtml.includes('▶ Launch Pending Evaluations'), 'Verb use "Launch Pending Evaluations" preserved');
  assert(readGr('RosterPage.html').includes('>Launch course feedback</button>'), 'Verb use "Launch course feedback" preserved');
  assert(readGr('Program.html').includes('>Launch Annual Cycle</button>'), 'Verb use "Launch Annual Cycle" preserved');
  assert(readGr('Program.html').includes('MyAnthGrad task A7'));
  assert(readGr('ReviewRelease.html').includes('MyAnthGrad task Q4'));
  assert(readGr('GpaTodosPage.html').includes('>MyAnthGrad ↗</a>'));

  const taReadme = fs.readFileSync(path.join(REPO_ROOT, 'ta-allocation-workflow', 'README.md'), 'utf8');
  const masterReadme = fs.readFileSync(path.join(REPO_ROOT, 'grad-students', 'README.md'), 'utf8');
  assert(taReadme.includes('[**MyAnthGrad**]') && taReadme.includes('?view=launch'));
  assert(masterReadme.includes('[MyAnthGrad]') && masterReadme.includes('?view=launch'));
});

// 6. AZ-5: Workbench Assignments saveRow() and saveAllEditedRows() emit clear success & failure toasts
test('AZ-5: Workbench saveRow() and saveAllEditedRows() show clear success and failure toasts', () => {
  const wbHtml = readTa('WorkbenchPage.html');
  const saveRowSrc = extractFunction(wbHtml, '    function saveRow(id, tr, btn) {');
  const saveAllSrc = extractFunction(wbHtml, '    function saveAllEditedRows() {');

  // Execute saveRow in a mini VM for both success, server { ok: false }, and failure handler
  const toasts = [];
  let savedBeat = 0;
  let loaded = 0;
  let forgotten = [];
  let nextMode = 'ok';
  const ctx = {
    DIRTY_EDITS: { 'ASG-1': { assignmentId: 'ASG-1', status: 'ACCEPTED' } },
    DIRTY_IDS: new Set(['ASG-1']),
    editPayloadForRow: (id) => ({ assignmentId: id, status: 'ACCEPTED' }),
    describeAssignment: (id) => 'ANTH 201 (AUT26) — ' + id,
    setBtnBusy: () => {},
    forgetRowEdit: (id) => { forgotten.push(id); delete ctx.DIRTY_EDITS[id]; ctx.DIRTY_IDS.delete(id); },
    showDirtySavedBeat: (n) => { savedBeat += n; },
    load: () => { loaded++; },
    uwToast: (msg, opts) => { toasts.push({ msg, opts }); },
    uwPlainError: (e, action) => 'Could not ' + action + '.',
    plural: (n, s, p) => n + ' ' + (n === 1 ? s : p),
    document: {
      getElementById: () => ({ textContent: '' }),
      querySelector: () => null
    },
    CSS: { escape: (s) => s },
    google: {
      script: {
        run: {
          withSuccessHandler(okCb) {
            return {
              withFailureHandler(errCb) {
                return {
                  updateAssignmentManualEdit() {
                    if (nextMode === 'ok') okCb({ ok: true });
                    else if (nextMode === 'rejected') okCb({ ok: false, error: 'Row locked by another edit' });
                    else errCb(new Error('Assignment not found: ASG-1'));
                  },
                  updateAssignmentsBatch() {
                    if (nextMode === 'ok') okCb({ results: [{ assignmentId: 'ASG-1', ok: true }] });
                  }
                };
              }
            };
          }
        }
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(saveRowSrc + '\n' + saveAllSrc, ctx);

  // Case 1: single-row save succeeds -> ok toast + dirty cleared + beat shown
  nextMode = 'ok';
  ctx.saveRow('ASG-1', null, null);
  assert.strictEqual(toasts.length, 1);
  assert.strictEqual(toasts[0].opts.type, 'ok');
  assert(toasts[0].msg.includes('Saved changes to ANTH 201'), 'Single-row save emits clear success toast');
  assert.strictEqual(savedBeat, 1);
  assert.strictEqual(loaded, 1);
  assert.deepStrictEqual(forgotten, ['ASG-1']);

  // Case 2: single-row save server rejects with { ok: false, error } -> bad toast with reason, edit preserved
  ctx.DIRTY_EDITS['ASG-2'] = { assignmentId: 'ASG-2' };
  nextMode = 'rejected';
  ctx.saveRow('ASG-2', null, null);
  assert.strictEqual(toasts.length, 2);
  assert.strictEqual(toasts[1].opts.type, 'bad');
  assert(toasts[1].msg.includes('Row locked by another edit'), 'Server rejection reason shown in toast');

  // Case 3: single-row save throws failure -> bad toast with useful reason
  nextMode = 'throw';
  ctx.saveRow('ASG-1', null, null);
  assert.strictEqual(toasts.length, 3);
  assert.strictEqual(toasts[2].opts.type, 'bad');
  assert(toasts[2].msg.includes('Assignment not found: ASG-1'), 'Failure reason included in toast');

  // Case 4: saveAllEditedRows when edits resolve empty -> warn toast instead of silent return
  ctx.DIRTY_IDS = new Set(['ASG-MISSING']);
  ctx.editPayloadForRow = () => null;
  ctx.saveAllEditedRows();
  assert.strictEqual(toasts.length, 4);
  assert.strictEqual(toasts[3].opts.type, 'warn');
});

// 7. Weekly timesheet reminders retired across UI, menus, config, readiness checks, and READMEs
test('Weekly timesheet reminders removed everywhere while preserving private weekly TA timesheets', () => {
  const launchHtml = readTa('LaunchPage.html');
  assert(!launchHtml.includes('id="subReminders"'), 'LaunchPage removes #subReminders card');
  assert(!/weekly.{0,15}timesheet.{0,15}reminder|weekly reminder/i.test(launchHtml), 'LaunchPage has zero weekly timesheet reminder copy');

  const launchSvc = readTa('LaunchService.gs');
  assert(!launchSvc.includes('Weekly Timesheet Reminders'), 'Q5 label no longer says Weekly Timesheet Reminders');
  assert(launchSvc.includes("label: 'TA Evaluations'"), 'Q5 label is cleanly TA Evaluations');

  const sheetAdmin = readTa('SheetAdmin.gs');
  assert(!sheetAdmin.includes('installTimesheetRemindersFromMenu') && !sheetAdmin.includes('previewTimesheetRemindersFromMenu'));
  assert(!/weekly.{0,15}timesheet.{0,15}reminder/i.test(sheetAdmin));

  const evalBridge = readTa('EvaluationBridge.gs');
  assert(!/weekly.{0,15}timesheet.{0,15}reminder/i.test(evalBridge));

  const taReadme = fs.readFileSync(path.join(REPO_ROOT, 'ta-allocation-workflow', 'README.md'), 'utf8');
  const masterReadme = fs.readFileSync(path.join(REPO_ROOT, 'grad-students', 'README.md'), 'utf8');
  assert(!/weekly.{0,15}timesheet.{0,15}reminder/i.test(taReadme), 'TA Allocation README omits weekly timesheet reminders');
  assert(!/weekly.{0,15}timesheet.{0,15}reminder/i.test(masterReadme), 'Master README omits weekly timesheet reminders');
  assert(taReadme.includes('private weekly timesheets') || taReadme.includes('weekly TA timesheet'), 'Private weekly TA timesheets remain documented');
});

console.log('\nWave AZ: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
