/**
 * Wave Y Test Suite (Y1-Y4: Sign Out Link, Promoted -DRYRUN Redirect,
 * Read-Only TA Evaluation Due Dates in Cycle Dates & Grouped Annual/Quarterly Workflow Table)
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

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const mq = require(path.join(appDir, 'MidQuarterCheckInService.gs'));
Object.assign(global, mq);

const ls = require(path.join(appDir, 'LaunchService.gs'));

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

console.log('Running Wave Y (Y1-Y4: Sign Out, Promoted -DRYRUN Redirect, Read-Only Eval Dates & Annual/Quarterly Workflow Grouping) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. Y1: Sign out link in LaunchPage.html & WebApp.gs Restricted View
// ---------------------------------------------------------------------------
test('Y1: LaunchPage.html .hdr-eyebrow-row and WebApp.gs Restricted View render Sign out link beside Signed in as', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const eyebrowStart = launchHtml.indexOf('class="hdr-eyebrow-row"');
  const titleStart = launchHtml.indexOf('class="hdr-title-row"');
  assert(eyebrowStart !== -1 && titleStart > eyebrowStart);
  const eyebrowChunk = launchHtml.slice(eyebrowStart, titleStart);
  // Wave AQ3: the Sign out link moved from the Launch header into the shared top banner.
  assert(!eyebrowChunk.includes('id="signOutLink"') && !eyebrowChunk.includes('Signed in as'), 'LaunchPage header must leave the account to the top banner');
  assert(launchHtml.includes("<?!= renderTaAdminNav_('launch', viewerEmail, cycleId, activeCycleId) ?>"), 'LaunchPage draws the top banner');
  const bannerSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(bannerSrc.includes('<a href="https://accounts.google.com/Logout" target="_top" rel="noopener" data-tip="Sign out of Google in this browser">Sign out</a>'), 'The top banner carries the Sign out link with a tooltip');

  // Execute WebApp.gs doGet for non-admin accessing restricted admin view
  const webAppSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  let restrictedHtml = '';
  const waCtx = {
    console, Object, Array, String, Number, Boolean, Error,
    CONFIG: cfg.CONFIG,
    resolveExistingOrPromotedCycleId_: cfg.resolveExistingOrPromotedCycleId_,
    getActiveUserEmail_: () => 'student@uw.edu',
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27', GPC_EMAIL: 'gpc@uw.edu', ADMIN_EMAILS: ['gpc@uw.edu'] }),
    isAdminEmail_: () => false,
    readTabObjects_: () => [],
    HtmlService: {
      createHtmlOutput: (html) => {
        restrictedHtml = html;
        return { setTitle: () => ({}) };
      },
      createTemplateFromFile: () => { throw new Error('Should not load admin template for non-admin'); }
    },
    parseUwEmailList_: cfg.parseUwEmailList_,
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} })
    }
  };
  vm.runInNewContext(webAppSrc, waCtx, { filename: 'WebApp.gs' });
  waCtx.doGet({ parameter: { view: 'launch' } });
  // Wave AQ4: the restricted view is now the shared "not available to your role" page.
  assert(restrictedHtml.includes('This page is not available to your role'), 'Restricted View must say the page is not available to this role');
  assert(restrictedHtml.includes('You are signed in as <strong>student@uw.edu</strong>'), 'Restricted View must name the signed-in account');
  assert(restrictedHtml.includes('https://accounts.google.com/Logout') && restrictedHtml.includes('target="_top"') && restrictedHtml.includes('>Sign out</a>'),
    'Restricted View must include a Sign out link');
  assert(restrictedHtml.includes('>Switch account</a>') && restrictedHtml.includes('mailto:gpc@uw.edu'), 'Restricted View must offer Switch account and name who to contact');
});

// ---------------------------------------------------------------------------
// 2. Y2a: Config.gs resolveExistingOrPromotedCycleId_ & WebApp.gs doGet stale -DRYRUN redirect
// ---------------------------------------------------------------------------
test('Y2a: resolveExistingOrPromotedCycleId_ and WebApp.gs doGet redirect promoted stale -DRYRUN cycles to live YYYY-YY', () => {
  const liveCycles = [{ Cycle_ID: '2026-27', Status: 'ACTIVE' }, { Cycle_ID: '2027-28', Status: 'DRAFT' }];
  // Empty -> activeCycleId
  assert.deepStrictEqual(cfg.resolveExistingOrPromotedCycleId_('', liveCycles, '2026-27'), { cycleId: '2026-27', promotedFromCycleId: '' });
  // Exact match preserved
  assert.deepStrictEqual(cfg.resolveExistingOrPromotedCycleId_('2026-27', liveCycles, '2026-27'), { cycleId: '2026-27', promotedFromCycleId: '' });
  // Missing promoted -DRYRUN redirects via allCycles
  assert.deepStrictEqual(cfg.resolveExistingOrPromotedCycleId_('2026-27-DRYRUN', liveCycles, '2027-28'), { cycleId: '2026-27', promotedFromCycleId: '2026-27-DRYRUN' });
  // Missing promoted -DRYRUN redirects via activeCycleId even when allCycles empty
  assert.deepStrictEqual(cfg.resolveExistingOrPromotedCycleId_('2026-27-DRYRUN', [], '2026-27'), { cycleId: '2026-27', promotedFromCycleId: '2026-27-DRYRUN' });
  // Active existing -DRYRUN in allCycles stays -DRYRUN
  const dryCycles = [{ Cycle_ID: '2026-27-DRYRUN', Status: 'DRY_RUN' }];
  assert.deepStrictEqual(cfg.resolveExistingOrPromotedCycleId_('2026-27-DRYRUN', dryCycles, '2026-27-DRYRUN'), { cycleId: '2026-27-DRYRUN', promotedFromCycleId: '' });
  // Explicit future cycle preserved
  assert.deepStrictEqual(cfg.resolveExistingOrPromotedCycleId_('2028-29', liveCycles, '2026-27'), { cycleId: '2028-29', promotedFromCycleId: '' });

  // WebApp.gs doGet redirects both ?view=workbench&cycle=2026-27-DRYRUN and ?view=launch&cycle=2026-27-DRYRUN
  const webAppSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  const capturedTemplates = [];
  const waCtx = {
    console, Object, Array, String, Number, Boolean, Error,
    CONFIG: cfg.CONFIG,
    resolveExistingOrPromotedCycleId_: cfg.resolveExistingOrPromotedCycleId_,
    getActiveUserEmail_: () => 'gpc@uw.edu',
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27', GPC_EMAIL: 'gpc@uw.edu', ADMIN_EMAILS: ['gpc@uw.edu'] }),
    isAdminEmail_: () => true,
    readTabObjects_: (tab) => tab === cfg.CONFIG.TABS.CYCLES ? [{ Cycle_ID: '2026-27', Status: 'ACTIVE' }] : [],
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createTemplateFromFile: (file) => {
        const tpl = { file, evaluate: () => ({ setTitle: () => ({ setXFrameOptionsMode: () => tpl }) }) };
        capturedTemplates.push(tpl);
        return tpl;
      }
    }
  };
  vm.runInNewContext(webAppSrc, waCtx, { filename: 'WebApp.gs' });
  waCtx.doGet({ parameter: { view: 'workbench', cycle: '2026-27-DRYRUN' } });
  waCtx.doGet({ parameter: { view: 'launch', cycle: '2026-27-DRYRUN' } });
  assert.strictEqual(capturedTemplates.length, 2);
  assert.strictEqual(capturedTemplates[0].cycleId, '2026-27', 'Workbench stale -DRYRUN URL must resolve to live 2026-27');
  assert.strictEqual(capturedTemplates[1].cycleId, '2026-27', 'Launch stale -DRYRUN URL must resolve to live 2026-27');
});

// ---------------------------------------------------------------------------
// 3. Y2b: StudentAppService getWorkbenchData, LaunchService getLaunchDashboardData & HTML banner sync
// ---------------------------------------------------------------------------
test('Y2b: getWorkbenchData and getLaunchDashboardData redirect promoted -DRYRUN to live 2026-27; Workbench & Launch HTML sync banners', () => {
  const liveCycleRow = { Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', Published_Version: 'v1.0' };
  const liveAsgs = [
    { Assignment_ID: 'A-LIVE-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'alice@uw.edu', TA_Name: 'Alice', Assignment_Status: 'ACTIVE' }
  ];

  // StudentAppService.gs getWorkbenchData('2026-27-DRYRUN')
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  const wbCtx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    BOOKMARKLET_README_URLS_: cfg.BOOKMARKLET_README_URLS_,
    isSafeModeActive_: cfg.isSafeModeActive_,
    resolveExistingOrPromotedCycleId_: cfg.resolveExistingOrPromotedCycleId_,
    buildMidQuarterSummaryRows_: mq.buildMidQuarterSummaryRows_,
    computeWorkbenchAnalytics_: rk.computeWorkbenchAnalytics_,
    computeGuaranteedFundingCoverage_: fp.computeGuaranteedFundingCoverage_,
    assertAdmin_: () => 'gpc@uw.edu',
    getActiveCycleRow_: () => liveCycleRow,
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27', SAFE_MODE_EMAIL_ONLY: 'FALSE' }),
    getAppUrl_: () => 'https://script.google.com/macros/s/exec',
    syncAssignmentLifecycleStatuses_: () => {},
    readLiveForecastRows_: () => [],
    normCodeKey_: (s) => String(s || '').replace(/\s+/g, '').toUpperCase(),
    SpreadsheetApp: { openById: () => { throw new Error('offline'); } },
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.CYCLES) return [liveCycleRow];
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return liveAsgs;
      return [];
    }
  };
  vm.runInNewContext(stuSrc, wbCtx, { filename: 'StudentAppService.gs' });
  const wbData = wbCtx.getWorkbenchData('2026-27-DRYRUN');
  assert.strictEqual(wbData.cycle.Cycle_ID, '2026-27', 'getWorkbenchData must redirect promoted -DRYRUN to live 2026-27');
  assert.strictEqual(wbData.safeModeActive, false);
  assert.strictEqual(wbData.isDryRunCycle, false);
  assert.strictEqual(wbData.promotedFromCycleId, '2026-27-DRYRUN');
  assert.strictEqual(wbData.assignments.length, 1, 'Must return live 2026-27 assignments rather than empty phantom dry-run');
  assert.strictEqual(wbData.assignments[0].Assignment_ID, 'A-LIVE-1');

  // LaunchService.gs getLaunchDashboardData('2026-27-DRYRUN')
  const lsSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  const lsCtx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    QUARTER_END_DATES_: cfg.QUARTER_END_DATES_,
    UW_QUARTER_CALENDAR_: cfg.UW_QUARTER_CALENDAR_,
    BOOKMARKLET_README_URLS_: cfg.BOOKMARKLET_README_URLS_,
    isSafeModeActive_: cfg.isSafeModeActive_,
    resolveExistingOrPromotedCycleId_: cfg.resolveExistingOrPromotedCycleId_,
    computeGuaranteedFundingCoverage_: fp.computeGuaranteedFundingCoverage_,
    computeWorkbenchAnalytics_: rk.computeWorkbenchAnalytics_,
    buildMidQuarterSummaryRows_: mq.buildMidQuarterSummaryRows_,
    buildDefaultMidQuarterInviteTemplate_: mq.buildDefaultMidQuarterInviteTemplate_,
    assertAdmin_: () => 'gpc@uw.edu',
    getActiveCycleRow_: () => liveCycleRow,
    getTab_: () => ({ getLastRow: () => 1, getLastColumn: () => 1, getRange: () => ({ getValues: () => [[]] }) }),
    getTimesheetReminderTriggerStatus_: () => ({ active: false }),
    senderDisplayName_: (s) => ((s && s.GPC_NAME) || 'Ben Marwick') + ', Graduate Program Coordinator (UW Anthropology)',
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27', SAFE_MODE_EMAIL_ONLY: 'FALSE', GPC_NAME: 'Ben Marwick', GPC_EMAIL: 'bmarwick@uw.edu' }),
    getAppUrl_: () => 'https://script.google.com/macros/s/exec',
    getMasterSpreadsheet_: () => ({ getId: () => 'sheet-id', getUrl: () => 'https://docs.google.com/spreadsheets/d/sheet-id/edit', getSheetByName: () => ({}) }),
    syncAssignmentLifecycleStatuses_: () => {},
    readLiveForecastRows_: () => [],
    checkForecastCoverage_: () => ({ checkedForecastCourses: 0, missingCourses: [], missingCriteria: [], allCovered: true }),
    SpreadsheetApp: { openById: () => { throw new Error('offline'); } },
    ScriptApp: { getProjectTriggers: () => [] },
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.CYCLES) return [liveCycleRow];
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return liveAsgs;
      return [];
    }
  };
  vm.runInNewContext(lsSrc, lsCtx, { filename: 'LaunchService.gs' });
  const dashData = lsCtx.getLaunchDashboardData('2026-27-DRYRUN');
  assert.strictEqual(dashData.cycle.Cycle_ID, '2026-27', 'getLaunchDashboardData must redirect promoted -DRYRUN to live 2026-27');
  assert.strictEqual(dashData.safeModeActive, false);
  assert.strictEqual(dashData.isDryRunCycle, false);
  assert.strictEqual(dashData.promotedFromCycleId, '2026-27-DRYRUN');

  // HTML banner checks on WorkbenchPage & LaunchPage
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  // Wave AS Part 2: "Workbench has automatically switched to live <id>" reads "was promoted to the live academic year <year>. The Workbench now shows <year>."
  assert(wbHtml.includes('id="safeModeBannerText"') && wbHtml.includes('d.promotedFromCycleId') &&
    wbHtml.includes("setActionBanner('ok', yearName(d.promotedFromCycleId) + ' was promoted to the live academic year ' + yearName(ACTIVE_CYCLE_ID) + '. The Workbench now shows ' + yearName(ACTIVE_CYCLE_ID) + '.');"));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('d.promotedFromCycleId') && launchHtml.includes('was promoted to live'));
});

// ---------------------------------------------------------------------------
// 4. Y3: Read-only TA Evaluation due dates inside Cycle Dates & Contract Starts
// ---------------------------------------------------------------------------
test('Y3: LaunchPage renders read-only #cycleEvalDatesReadOnly mini-table (zero <input>) with 3 quarters and Edit in Step 8 jump link', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const datesCardIdx = launchHtml.indexOf('Academic Year Dates &amp; Contract Starts');
  assert(datesCardIdx !== -1);
  const datesCardChunk = launchHtml.slice(datesCardIdx, datesCardIdx + 4200);
  assert(datesCardChunk.includes('id="cycleEvalDatesReadOnly"'), '#cycleEvalDatesReadOnly must sit inside Cycle Dates & Contract Starts');

  const f1 = launchHtml.match(/function\s+canonicalTaEvalQuarterName\s*\([\s\S]*?\n    \}/);
  const f2 = launchHtml.match(/function\s+formatTaEvalPreviewDate\s*\([\s\S]*?\n    \}/);
  const f3 = launchHtml.match(/function\s+renderCycleEvalDatesReadOnly\s*\([\s\S]*?\n    \}/);
  assert(f1 && f2 && f3, 'LaunchPage.html must define canonicalTaEvalQuarterName, formatTaEvalPreviewDate & renderCycleEvalDatesReadOnly');

  const box = { innerHTML: '' };
  const ctx = {
    Date, Number, String, Array,
    document: { getElementById: (id) => id === 'cycleEvalDatesReadOnly' ? box : null },
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    tipAttrs: t => ' data-tip="' + String(t).replace(/"/g, '&quot;') + '" aria-label="' + String(t).replace(/"/g, '&quot;') + '"'
  };
  vm.runInNewContext([f1[0], f2[0], f3[0]].join('\n'), ctx);
  ctx.renderCycleEvalDatesReadOnly({
    cycle: { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
    taEvalDeadlines: {
      stepDaysBeforeEnd: { prof_eval: 14, ta_respond: 7, prof_sign: 0 },
      quarterEndDates: { 'Autumn 2026': '2026-12-18', 'Winter 2027': '2027-03-19', 'Spring 2027': '2027-06-11' }
    }
  });

  assert(box.innerHTML.includes('TA Evaluation Due Dates') && box.innerHTML.includes('Read-only'));
  assert(!/<input\b/i.test(box.innerHTML), '#cycleEvalDatesReadOnly must contain ZERO <input> elements');
  assert(box.innerHTML.includes('<table class="mini-table">'));
  assert(box.innerHTML.includes('Autumn 2026') && box.innerHTML.includes('Winter 2027') && box.innerHTML.includes('Spring 2027'));
  assert(box.innerHTML.includes('Dec 18') && box.innerHTML.includes('Dec 4') && box.innerHTML.includes('Dec 11'));
  assert(box.innerHTML.includes('id="jumpEvalDatesStep8"') && box.innerHTML.includes("openTaskPanel('evaluationsAndTimesheets','subEvalDeadlines')") && (box.innerHTML.includes('Edit in Q5 →') || box.innerHTML.includes('Edit in Q4 →') || box.innerHTML.includes('Edit in Step 8 →')));
  assert(!/\stitle="/i.test(box.innerHTML));
});

// ---------------------------------------------------------------------------
// 5. Y4a: LaunchService cadence metadata, per-quarter byQuarter metrics & timeline cadence fields
// ---------------------------------------------------------------------------
test('Y4a: LaunchService tags A1..A5 annual and Q1..Q3 quarterly, computes accurate byQuarter on Steps 6-8, and exposes cadence in timeline', () => {
  const cycle = { Cycle_ID: '2026-27', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', App_Due_Date: '2026-04-01' };
  const assignments = [
    { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'a@uw.edu', TA_Name: 'Alice', Assignment_Status: 'ACTIVE', Job_Desc_Status: 'SIGNED', Eval_Status: 'COMPLETED' },
    { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 206', TA_Email: 'b@uw.edu', TA_Name: 'Bob', Assignment_Status: 'ACTIVE', Job_Desc_Status: 'TA_REVIEW_PENDING', Eval_Status: 'NOT_STARTED' },
    { Assignment_ID: 'A3', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ARCHY 205', TA_Email: 'c@uw.edu', TA_Name: 'Cara', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'NOT_STARTED', Eval_Status: 'NOT_STARTED' }
  ];
  const checkIns = [
    { CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'a@uw.edu', Status: 'REVIEWED', Submitted_At: '2026-11-05T10:00:00Z' }
  ];

  const metrics = ls.buildLaunchStageMetrics_({
    cycle,
    courses: [{ Course_Code: 'ANTH 202', Active: 'TRUE', Summer_Only: 'FALSE' }],
    facultyRequests: [{ Cycle_ID: '2026-27', Course_Code: 'ANTH 202', Review_Status: 'CONFIRMED' }],
    forecastCoverage: { checkedForecastCourses: 1, missingCourses: [], missingCriteria: [], allCovered: true },
    applications: [{ Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'a@uw.edu', Funding_Verification_Status: 'GPC_VERIFIED' }],
    assignments,
    midQuarterCheckIns: checkIns
  });

  assert.strictEqual(metrics.tasks.length, 12);
  assert.deepStrictEqual(metrics.tasks.map(t => String(t.step)), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  assert.deepStrictEqual(metrics.tasks.map(t => t.cadence), ['annual', 'annual', 'annual', 'annual', 'annual', 'annual', 'annual', 'quarterly', 'quarterly', 'quarterly', 'quarterly', 'quarterly']);
  assert.deepStrictEqual(metrics.tasks.map(t => t.cadenceCode), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5']);

  const jdTask = metrics.tasks[8];
  const mqTask = metrics.tasks[9];
  const evTask = metrics.tasks[11];
  // Q1 Job Descriptions: AUT26 has 1/2 signed, WIN27 has 0/1, SPR27 has 0/0
  assert.strictEqual(jdTask.byQuarter.AUT26.done, 1);
  assert.strictEqual(jdTask.byQuarter.AUT26.total, 2);
  assert.strictEqual(jdTask.byQuarter.WIN27.done, 0);
  assert.strictEqual(jdTask.byQuarter.WIN27.total, 1);
  assert.strictEqual(jdTask.byQuarter.SPR27.total, 0);
  assert(jdTask.byQuarter.AUT26.bulletSvg.startsWith('<svg '));

  // Q2 Mid-Quarter Check-In: AUT26 has 1/2 responded, WIN27 has 0/1
  assert.strictEqual(mqTask.byQuarter.AUT26.done, 1);
  assert.strictEqual(mqTask.byQuarter.AUT26.total, 2);
  assert.strictEqual(mqTask.byQuarter.WIN27.done, 0);
  assert.strictEqual(mqTask.byQuarter.WIN27.total, 1);

  // Q3 Evaluations: AUT26 has 1/2 completed, WIN27 has 0/1
  assert.strictEqual(evTask.byQuarter.AUT26.done, 1);
  assert.strictEqual(evTask.byQuarter.AUT26.total, 2);
  assert.strictEqual(evTask.byQuarter.WIN27.done, 0);
  assert.strictEqual(evTask.byQuarter.WIN27.total, 1);

  // Timeline exposes cadence & cadenceCode
  const tl = ls.computeWorkflowTimelineSummary_({
    activeCycleId: '2026-27',
    activeCycle: cycle,
    activeTasks: metrics.tasks,
    allCycles: [cycle],
    cycleSwitcher: { currentAcademicYear: { cycleId: '2026-27', label: '2026-27' }, nextAcademicYear: null }
  });
  assert.deepStrictEqual(tl.steps.map(s => s.cadenceCode), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
  assert.deepStrictEqual(tl.steps.map(s => s.cadence), ['annual', 'annual', 'annual', 'annual', 'annual', 'annual', 'annual', 'quarterly', 'quarterly', 'quarterly', 'quarterly', 'quarterly']);
});

// ---------------------------------------------------------------------------
// 6. Y4b: LaunchPage grouped Annual/Quarterly workflow table, live quarter filter & segmented track
// ---------------------------------------------------------------------------
test('Y4b: LaunchPage renderWorkflowStageTable & setWorkflowQuarterFilter group A1-A5 and Q1-Q3 with live quarter switching; progress track shows Annual & Quarterly headers', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const fTable = launchHtml.match(/function\s+renderWorkflowStageTable\s*\([\s\S]*?\n    \}/);
  const fFilter = launchHtml.match(/function\s+setWorkflowQuarterFilter\s*\([\s\S]*?\n    \}/);
  const fProg = launchHtml.match(/function\s+buildWorkflowProgressInlineHtml\s*\([\s\S]*?\n    \}/);
  assert(fTable && fFilter && fProg, 'LaunchPage.html must define renderWorkflowStageTable, setWorkflowQuarterFilter & buildWorkflowProgressInlineHtml');

  const tbody = { innerHTML: '' };
  const sampleCycle = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const sampleTasks = [
    { step: '1', key: 'prepareCycle', cadence: 'annual', cadenceCode: 'A1', label: 'Prepare Cycle', done: 4, total: 4, pct: 100, detail: 'Ready', state: 'completed', activityState: 'completed', bulletSvg: '<svg></svg>' },
    { step: '2', key: 'facultyReview', cadence: 'annual', cadenceCode: 'A2', label: 'Faculty Review', done: 10, total: 10, pct: 100, detail: 'Done', state: 'completed', activityState: 'completed', bulletSvg: '<svg></svg>' },
    { step: '3', key: 'forecastCoverage', cadence: 'annual', cadenceCode: 'A3', label: 'ASE Document', done: 1, total: 1, pct: 100, detail: 'Published', state: 'completed', activityState: 'completed', bulletSvg: '<svg></svg>' },
    { step: '4', key: 'applicationsAndFunding', cadence: 'annual', cadenceCode: 'A4', label: 'Applications', done: 20, total: 20, pct: 100, detail: 'Verified', state: 'completed', activityState: 'completed', bulletSvg: '<svg></svg>' },
    { step: '5', key: 'rankAndSendOffers', cadence: 'annual', cadenceCode: 'A5', label: 'Offers', done: 15, total: 15, pct: 100, detail: 'Sent', state: 'completed', activityState: 'completed', bulletSvg: '<svg></svg>' },
    {
      step: '6', key: 'jobDescriptions', cadence: 'quarterly', cadenceCode: 'Q1', label: 'Job Descriptions',
      done: 1, total: 3, pct: 33, detail: 'All-quarter JD summary', state: 'current', activityState: 'in_progress', bulletSvg: '<svg></svg>',
      byQuarter: {
        AUT26: { quarter: 'AUT26', done: 1, total: 2, pending: 1, pct: 50, detail: 'AUT26 JD detail', bulletSvg: '<svg data-q="AUT26"></svg>' },
        WIN27: { quarter: 'WIN27', done: 0, total: 1, pending: 1, pct: 0, detail: 'WIN27 JD detail', bulletSvg: '<svg data-q="WIN27"></svg>' },
        SPR27: { quarter: 'SPR27', done: 0, total: 0, pending: 0, pct: 0, detail: 'SPR27 JD detail', bulletSvg: '<svg data-q="SPR27"></svg>' }
      }
    },
    {
      step: '7', key: 'midQuarterCheckIn', cadence: 'quarterly', cadenceCode: 'Q2', label: 'Mid-Quarter Check-In',
      done: 1, total: 3, pct: 33, detail: 'All-quarter MQ summary', state: 'upcoming', activityState: 'idle', bulletSvg: '<svg></svg>',
      byQuarter: {
        AUT26: { quarter: 'AUT26', done: 1, total: 2, pending: 1, pct: 50, detail: 'AUT26 MQ detail', bulletSvg: '<svg></svg>' },
        WIN27: { quarter: 'WIN27', done: 0, total: 1, pending: 1, pct: 0, detail: 'WIN27 MQ detail', bulletSvg: '<svg></svg>' },
        SPR27: { quarter: 'SPR27', done: 0, total: 0, pending: 0, pct: 0, detail: 'SPR27 MQ detail', bulletSvg: '<svg></svg>' }
      }
    },
    {
      step: '8', key: 'evaluationsAndTimesheets', cadence: 'quarterly', cadenceCode: 'Q3', label: 'Evals & Timesheets',
      done: 1, total: 3, pct: 33, detail: 'All-quarter Eval summary', state: 'upcoming', activityState: 'idle', bulletSvg: '<svg></svg>',
      byQuarter: {
        AUT26: { quarter: 'AUT26', done: 1, total: 2, pending: 1, pct: 50, detail: 'AUT26 Eval detail', bulletSvg: '<svg></svg>' },
        WIN27: { quarter: 'WIN27', done: 0, total: 1, pending: 1, pct: 0, detail: 'WIN27 Eval detail', bulletSvg: '<svg></svg>' },
        SPR27: { quarter: 'SPR27', done: 0, total: 0, pending: 0, pct: 0, detail: 'SPR27 Eval detail', bulletSvg: '<svg></svg>' }
      }
    }
  ];

  const dashObj = { appUrl: 'https://script.google.com/macros/s/exec', cycle: sampleCycle, metrics: { tasks: sampleTasks } };
  const ctx = {
    Math, Number, String, Array, Boolean,
    ACTIVE_CYCLE_ID: '2026-27',
    DASH: dashObj,
    EXPANDED_TASKS: {},
    WORKFLOW_QUARTER_FILTER: 'ALL',
    STAGE_PORTAL_LABELS: {},
    enhanceMetricSvg: (s) => s,
    document: { getElementById: (id) => id === 'workflowStageBody' ? tbody : null },
    workbenchUrl: (u, c) => u + '?view=workbench&cycle=' + c,
    buildTaskExpandedHtml: () => '',
    restoreKeptPanelFieldEdits: () => {},
    keepOnePrimaryButtonPerTask: () => {},
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    tipAttrs: t => ' data-tip="' + String(t).replace(/"/g, '&quot;') + '" aria-label="' + String(t).replace(/"/g, '&quot;') + '"'
  };
  vm.runInNewContext([fTable[0], fFilter[0], fProg[0]].join('\n'), ctx);

  // Initial ALL view
  ctx.renderWorkflowStageTable(dashObj);
  assert(tbody.innerHTML.includes('wf-group-annual') && tbody.innerHTML.includes('Annual Tasks'));
  assert(tbody.innerHTML.includes('wf-group-quarterly') && tbody.innerHTML.includes('Quarterly Tasks'));
  assert(tbody.innerHTML.includes('id="wfQuarterlyFilterBar"') && tbody.innerHTML.includes('AUT26') && tbody.innerHTML.includes('WIN27') && tbody.innerHTML.includes('SPR27'));
  assert(tbody.innerHTML.includes('A1:') && tbody.innerHTML.includes('A5:') && tbody.innerHTML.includes('Q1:') && tbody.innerHTML.includes('Q3:'));
  assert(tbody.innerHTML.includes('All-quarter JD summary'));

  // Filter to AUT26 -> Q1/Q2/Q3 switch to AUT26 slices
  ctx.setWorkflowQuarterFilter('AUT26');
  assert(tbody.innerHTML.includes('AUT26 JD detail') && tbody.innerHTML.includes('AUT26 MQ detail') && tbody.innerHTML.includes('AUT26 Eval detail'));
  assert(tbody.innerHTML.includes('1 / 2') && !tbody.innerHTML.includes('All-quarter JD summary'));

  // Filter to WIN27 -> Q1/Q2/Q3 switch to WIN27 slices
  ctx.setWorkflowQuarterFilter('WIN27');
  assert(tbody.innerHTML.includes('WIN27 JD detail') && tbody.innerHTML.includes('WIN27 MQ detail') && tbody.innerHTML.includes('WIN27 Eval detail'));

  // Segmented top progress track
  const progHtml = ctx.buildWorkflowProgressInlineHtml({
    activeCycleId: '2026-27',
    steps: sampleTasks.map(t => Object.assign({}, t, { shortLabel: t.label.split(' ')[0] })),
    currentAcademicYear: { cycleId: '2026-27', currentStep: 6, currentKey: 'jobDescriptions', currentTitle: 'Job Descriptions', completedCount: 5, totalSteps: 8, isSelected: true },
    nextAcademicYear: { cycleId: '2027-28', currentStep: 2, currentKey: 'facultyReview', currentTitle: 'Faculty Review', completedCount: 1, totalSteps: 8, isSelected: false }
  }, 'https://script.google.com/macros/s/exec');
  assert(progHtml.includes('Annual (A1') && progHtml.includes('Quarterly (Q1'));
  assert(progHtml.includes('>A1</a>') && progHtml.includes('>A5</a>') && progHtml.includes('>Q1</a>') && progHtml.includes('>Q3</a>'));
  assert(!/\stitle="/i.test(progHtml));
});

// ---------------------------------------------------------------------------
// 7. Y-GUARD-1: Combined Apps Script V8 global scope across all 22 .gs files
// ---------------------------------------------------------------------------
test('Y-GUARD-1: Combined Apps Script V8 global scope compiles cleanly across all 22 TA Allocation .gs files', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'ta_allocation_combined_wave_y_v8.gs' });
});

// ---------------------------------------------------------------------------
// 8. Y-GUARD-2: Strict visual/a11y/zero-Tufte/zero-999px/single-tooltip/vm.Script guards across all 12 TA HTML pages
// ---------------------------------------------------------------------------
test('Y-GUARD-2: All 12 TA HTML pages pass zero Tufte, Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero <?= JSON.stringify, and vm.Script', () => {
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
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE Y TESTS PASSED.');
