'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const APP_DIR = path.join(__dirname, '..');
const REPO_ROOT = path.join(__dirname, '..', '..', '..');
const GR_DIR = path.join(REPO_ROOT, 'grad-progress-review-workflow', 'app');

const readTa = (f) => fs.readFileSync(path.join(APP_DIR, f), 'utf8');
const readGr = (f) => fs.readFileSync(path.join(GR_DIR, f), 'utf8');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log('  PASS:', name);
    passed++;
  } catch (e) {
    console.error('  FAIL:', name);
    console.error('       ', e && e.stack ? e.stack : e);
    failed++;
  }
}

console.log('Wave AY Tests (Items 1-8)');

// Item 1: Workbench TA evaluation term canonicalization & year-switch sync
test('AY-1: canonicalEvalTermKey deduplicates Autumn 2026 / AUT26 and cycleIdFromEvalTerm maps correctly', () => {
  const wbHtml = readTa('WorkbenchPage.html');
  const start = wbHtml.indexOf('function canonicalEvalTermKey(raw)');
  const end = wbHtml.indexOf('function renderEvalsTable()');
  assert(start !== -1 && end > start, 'canonicalEvalTermKey helpers must be defined in WorkbenchPage.html');

  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(wbHtml.slice(start, end), ctx);

  assert.strictEqual(ctx.canonicalEvalTermKey('Autumn 2026'), 'AU26');
  assert.strictEqual(ctx.canonicalEvalTermKey('AUT26'), 'AU26');
  assert.strictEqual(ctx.canonicalEvalTermKey('AUT2026'), 'AU26');
  assert.strictEqual(ctx.canonicalEvalTermKey('WIN27'), 'WI27');
  assert.strictEqual(ctx.canonicalEvalTermKey('Winter 2027'), 'WI27');
  assert.strictEqual(ctx.canonicalEvalTermKey('SPR27'), 'SP27');
  assert.strictEqual(ctx.prettyEvalTermLabel('AUT26'), 'Autumn 2026');
  assert.strictEqual(ctx.prettyEvalTermLabel('Autumn 2026'), 'Autumn 2026');
  assert.strictEqual(ctx.cycleIdFromEvalTerm('Autumn 2026'), '2026-27');
  assert.strictEqual(ctx.cycleIdFromEvalTerm('WIN27'), '2026-27');
  assert.strictEqual(ctx.cycleIdFromEvalTerm('SPR28'), '2027-28');

  assert(wbHtml.includes('canonicalEvalTermKey(ev.term) !== qfCanon'), 'renderEvalsTable matches via canonical key');
  assert(wbHtml.includes('uwShellSyncCycleLinks(ACTIVE_CYCLE_ID)'), 'applyWorkbenchData syncs top-bar cycle links');
  assert(wbHtml.includes('Switch to ') && wbHtml.includes('data-wb-action="switch-cycle"'), 'Empty state offers 1-click cycle switch');
});

// Items 2 & 6: LaunchService builds full Roster Check-before-launch rows (Q4) and one-row-per-student Annual Review rows (A7)
test('AY-2 & AY-6: buildGradReviewLaunchMetrics_ emits Q4 per-course pages & excluded counts plus A7 per-student rows', () => {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(readTa('Config.gs'), ctx);
  vm.runInContext(readTa('LaunchService.gs'), ctx);

  const gradData = {
    students: [
      { Email: 'alice@uw.edu', Name: 'Alice Student', Program: 'PhD', Subfield: 'Archaeology', Advisor_Emails: 'adv1@uw.edu', Status: 'ACTIVE' },
      { Email: 'bob@uw.edu', Name: 'Bob Student', Program: 'MA', Subfield: 'Sociocultural', Advisor_Emails: 'adv2@uw.edu', Status: 'ACTIVE' },
      { Email: 'grad@uw.edu', Name: 'Past Student', Program: 'PhD', Subfield: 'Biological', Advisor_Emails: 'adv1@uw.edu', Status: 'INACTIVE' }
    ],
    reviews: [
      { Review_ID: 'AR-1', Cycle: '2027', Type: 'ANNUAL', Program: 'PhD', Student_Email: 'alice@uw.edu', Advisor_Emails: 'adv1@uw.edu', Status: 'ADVISOR_PENDING', Due_Date: '2027-05-01' }
    ],
    feedbackRecords: [
      { Record_ID: 'FR-1', Student_Email: 'alice@uw.edu', Feedback_Year: '2027', Released_At: '2027-06-15' }
    ],
    feedbackRequests: [
      { Request_ID: 'REQ-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 501 A', Instructor_Names: 'Prof One', Instructor_Emails: 'prof1@uw.edu', Status: 'SUBMITTED', Due_Date: '2026-12-18', Submitted_At: '2026-12-10', Secure_Token: 'SECRET_SHOULD_NOT_LEAK' },
      { Request_ID: 'REQ-2', Request_Key: 'K2', Quarter: 'AUT2026', Offering: 'ARCHY 510 A', Instructor_Names: 'Prof Two', Instructor_Emails: '', Status: 'NOT_STARTED', Due_Date: '2026-12-18' }
    ],
    enrollments: [
      { Quarter: 'AUT2026', Student_Email: 'alice@uw.edu', Section: 'A', Request_Key: 'K1', Advisee_Of: 'prof1@uw.edu', Exclusion_Reason: '' },
      { Quarter: 'AUT2026', Student_Email: 'bob@uw.edu', Section: 'A', Request_Key: 'K1', Advisee_Of: '', Exclusion_Reason: '' },
      { Quarter: 'AUT2026', Student_Email: 'alice@uw.edu', Section: 'A', Request_Key: '', Exclusion_Reason: 'Individual / research credits' }
    ],
    courseFeedback: [],
    cfSchedule: [{ Quarter: 'AUT2026', Due: '2026-12-18', Release: '2026-12-23' }]
  };

  const cycle = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const m = JSON.parse(JSON.stringify(ctx.buildGradReviewLaunchMetrics_(gradData, cycle)));

  // Q4 per-course Check before launch pages
  const au = m.courseFeedback.byQuarter.AUT26;
  assert.strictEqual(au.pages.length, 2, 'AUT26 exposes both Feedback_Requests pages');
  assert.strictEqual(au.pages[0].offering, 'ANTH 501 A');
  assert.strictEqual(au.pages[0].students.length, 2, 'ANTH 501 A lists both enrolled graduate students');
  assert.strictEqual(au.pages[0].students[0].advisee, true, 'Advisee flag carried through');
  assert(!JSON.stringify(au.pages).includes('SECRET_SHOULD_NOT_LEAK'), 'Secure_Token never leaks into Launch payload');
  assert.strictEqual(au.excluded.length, 1);
  assert.strictEqual(au.excluded[0].reason, 'Individual / research credits');

  // A7 per-student rows (when reviews exist)
  assert.strictEqual(m.annualReview.hasLaunchedReviews, true);
  assert.strictEqual(m.annualReview.rows.length, 1);
  assert.strictEqual(m.annualReview.rows[0].studentName, 'Alice Student');
  assert.strictEqual(m.annualReview.rows[0].recordReleasedAt, '2027-06-15');

  // A7 pre-launch fallback (when 0 reviews exist for cycle, lists active students as NOT_STARTED, excluding INACTIVE)
  const preLaunch = JSON.parse(JSON.stringify(ctx.buildGradReviewLaunchMetrics_(Object.assign({}, gradData, { reviews: [] }), cycle)));
  assert.strictEqual(preLaunch.annualReview.hasLaunchedReviews, false);
  assert.strictEqual(preLaunch.annualReview.rows.length, 2, 'Pre-launch A7 lists active students only');
  assert.strictEqual(preLaunch.annualReview.rows[0].status, 'NOT_STARTED');

  const launchHtml = readTa('LaunchPage.html');
  assert(launchHtml.includes('id="q4CheckBeforeLaunchTable"'), 'LaunchPage renders Q4 Check before launch table');
  assert(launchHtml.includes('id="a7AnnualReviewTable"'), 'LaunchPage renders A7 per-student table');
  assert(!launchHtml.includes('escJsAttr('), 'LaunchPage must never call undefined escJsAttr()');

  // Execute buildAnnualGradReviewToolsHtml & buildCourseFeedbackToolsHtml in VM to guarantee zero ReferenceErrors
  const fnA7Start = launchHtml.indexOf('    function buildAnnualGradReviewToolsHtml(t, d) {');
  const fnEnd = launchHtml.indexOf('    function buildAdvisorAuditToolsHtml(d) {');
  assert(fnA7Start !== -1 && fnEnd > fnA7Start);
  const uiCtx = {
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    safeHref: (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : ''),
    tipAttrs: () => '',
    statusWords: (s) => String(s || ''),
    studentProfileLink: (name) => '<a>' + name + '</a>',
    WORKFLOW_QUARTER_FILTER: 'ALL',
    DASH: null,
    renderWorkflowStageTable: () => {}
  };
  vm.createContext(uiCtx);
  vm.runInContext(launchHtml.slice(fnA7Start, fnEnd), uiCtx);
  const a7Html = uiCtx.buildAnnualGradReviewToolsHtml({}, { appUrl: 'https://example.test', gradReviewLinks: { programUrl: 'https://example.test/gr?view=program' }, gradReviewSummary: m });
  assert(a7Html.includes('id="a7AnnualReviewTable"') && a7Html.includes('Alice Student'));
  const q4Html = uiCtx.buildCourseFeedbackToolsHtml({}, { appUrl: 'https://example.test', cycle, gradReviewSummary: m });
  assert(q4Html.includes('id="q4CheckBeforeLaunchTable"') && q4Html.includes('ANTH 501 A') && q4Html.includes('data-launch-action="q4-preview-quarter"'));
});

// Items 3 & 4: Top monitor boxes removed from Launch (timelines kept) & top 6 infoboxes removed from Workbench
test('AY-3 & AY-4: Launch removes 3 monitor cards (keeping timelines) and Workbench removes 6 KPI infoboxes', () => {
  const launchHtml = readTa('LaunchPage.html');
  assert(!launchHtml.includes('id="healthMonitorsStrip"'), 'Launch removes #healthMonitorsStrip');
  assert(!launchHtml.includes('<h2>Live Status Monitors</h2>'), 'Launch removes Live Status Monitors heading');
  assert(launchHtml.includes('id="workflowProgressInline"'), 'Launch keeps Annual & Quarterly timeline strips');

  const wbHtml = readTa('WorkbenchPage.html');
  assert(!wbHtml.includes('id="kpiGrid"'), 'Workbench removes #kpiGrid container');
  assert(!wbHtml.includes("getElementById('kpiGrid')"), 'Workbench removes #kpiGrid rendering');
});

// Item 5: 4-category Task Table button system & README documentation
test('AY-5: Launch Task Table applies 4-category button styles/prefixes and README documents them', () => {
  const launchHtml = readTa('LaunchPage.html');
  ['.btn.btn-nav', '.btn.btn-copy', '.btn.btn-preview', '.btn.btn-action'].forEach((cls) => {
    assert(launchHtml.includes(cls), 'LaunchPage defines ' + cls);
  });
  assert(launchHtml.includes('>Open Workbench →</a>'), 'Navigate buttons start with Open');
  assert(launchHtml.includes('>📋 Copy Form Link</button>'), 'Copy buttons start with Copy');
  assert(launchHtml.includes('>▸ Preview Verification Queue</button>'), 'Preview buttons start with Preview');
  assert(launchHtml.includes('>▶ Publish Official ASE Document'), 'Action buttons use ▶ + imperative verb');
  assert(launchHtml.includes('btn-legend-strip'), 'Task table displays concise 4-category button key');

  const readme = fs.readFileSync(path.join(REPO_ROOT, 'ta-allocation-workflow', 'README.md'), 'utf8');
  assert(readme.includes('### Task Table Button Conventions'), 'README documents Task Table Button Conventions');
  assert(readme.includes('.btn-nav') && readme.includes('.btn-copy') && readme.includes('.btn-preview') && readme.includes('.btn-action'),
    'README lists all 4 button classes');
});

// Items 7 & 8: Unified compact title banner across ALL staff pages + Workbench header cleanup
test('AY-7 & AY-8: Unified .uw-page-hdr across all staff pages, shared shell parity preserved, Workbench header removes TA Evaluations & Data Tools', () => {
  // Byte-identical UW SHARED SHELL parity across both apps
  const extractShell = (src) => {
    const s = src.indexOf('/* === UW SHARED SHELL: START ===');
    const e = src.indexOf('/* === UW SHARED SHELL: END === */');
    assert(s !== -1 && e > s, 'Shared shell markers present');
    return src.slice(s, e);
  };
  assert.strictEqual(extractShell(readTa('WebApp.gs')), extractShell(readGr('WebApp.gs')),
    'UW SHARED SHELL must remain byte-identical across TA Allocation and Graduate Review');
  assert(readTa('WebApp.gs').includes('.uw-page-hdr{'), 'Shared shell defines .uw-page-hdr');
  assert(readTa('WebApp.gs').includes('window.uwShellSyncCycleLinks='), 'Shared shell defines uwShellSyncCycleLinks');

  // All 9 staff pages use unified <header class="uw-page-hdr">
  ['LaunchPage.html', 'WorkbenchPage.html', 'CurationPage.html', 'StudentProfilePage.html', 'SelfTestPage.html'].forEach((f) => {
    assert(readTa(f).includes('<header class="uw-page-hdr">'), f + ' uses unified .uw-page-hdr');
  });
  ['RosterPage.html', 'ReviewRelease.html', 'Program.html', 'GpaTodosPage.html'].forEach((f) => {
    assert(readGr(f).includes('<header class="uw-page-hdr">'), f + ' uses unified .uw-page-hdr');
  });

  // Workbench header removes TA Evaluations button and Data Tools menu; moves data tools into matching tab toolbars
  const wbHtml = readTa('WorkbenchPage.html');
  const wbHdr = wbHtml.slice(wbHtml.indexOf('<header class="uw-page-hdr">'), wbHtml.indexOf('</header>'));
  assert(!wbHdr.includes('btnPushEvals') && !wbHdr.includes('TA Evaluations'), 'Workbench header removes TA Evaluations button');
  assert(!wbHdr.includes('wbDataSyncMenu') && !wbHdr.includes('Data Tools'), 'Workbench header removes Data Tools menu');
  assert(wbHtml.includes('id="btnParseFunding"') && wbHtml.includes('id="btnSyncTs"') && wbHtml.includes('id="btnAutoFill"'),
    'Workbench moves Read Funding Letters, Update from Time Schedule, and Auto-Fill into matching tab toolbars');
});

console.log('\nWave AY: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
