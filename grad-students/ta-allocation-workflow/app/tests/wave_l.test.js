/**
 * Wave L Test Suite (Tasks L1-L12 + End-to-End Safe-Mode TA Eval Sandbox & Guards)
 *
 * Covers:
 *   L1 & L2: Uniform Husky Purple #4B2E83 bars in LaunchService.buildTufteBulletSvg_()
 *            (even when alert:true) and uniform #4B2E83 Live Status Monitor cards/bars
 *   L3: Sparing red usage across LaunchService, LaunchPage (#safeModeBanner #3B3220 + gold),
 *       WorkbenchPage (.guardrail.alert, .cf-open, .tag.open, stacked bar #85754D),
 *       and StudentProfilePage (C.3 5-quarter line #85754D)
 *   L4: LaunchPage heading "End-to-End Workflow Status" (zero "(Core Tasks, Steps 0–6)")
 *   L5: LaunchPage #recheckRosterBtn -> recheckRosterFreshnessFromLaunch() with .uw-spin & ok confirmation
 *   L6: WorkbenchPage slow-pulsing red border (@keyframes uwDirtyPulse) on td.cell-dirty with
 *       prefers-reduced-motion fallback, markRowDirty(id, tr, el), and clear on save
 *   L7: WorkbenchPage #batchEmailBtn uses class="btn secondary sm" matching .batch-bar buttons
 *   L8: bookmarklet-mygrad-table-audit.js norm() & studentFields() handle numeric Kendo Grid fields cleanly
 *   L9: Animated .uw-spin wait spinners on all TA & Instructor pages (OfferConfirm, JobDescription,
 *       StudentApply, FacultyUpdate, Curation, AseDoc, TaEvalSandbox)
 *   L10: JobDescriptionService.composeInstructorJobDescriptionInviteEmail_() omits timesheet viewing sentence
 *   L11: LegacyDryRunImporter clears Job_Descriptions on dry-run re-import; findActiveJobDescriptionRow_()
 *        ignores SUPERSEDED / mismatched TA-Instructor / stale COMPLETED rows; fresh invite supersedes old rows;
 *        resetJobDescriptionForAssignment() & JobDescriptionPage #btnResetJd
 *   L12: Full end-to-end Safe-Mode TA Evaluations Sandbox (live pushQuarterToTaEvaluations STILL blocked;
 *        pushQuarterToTaEvaluationsSafeMode -> launchSafeModeEvaluations -> sendSafeModeEvalReminder ->
 *        getSafeModeEvaluationFormData -> submitSafeModeProfEval -> submitSafeModeTaResponse ->
 *        submitSafeModeProfFinalSign -> watermarked PDF -> cleanupSafeModeEvaluations; 100% GPC-only
 *        SENT_SAFE_MODE emails, zero CC, never agp-advisor@uw.edu, zero SpreadsheetApp.openById calls;
 *        WebApp.gs route, TaEvalSandboxPage.html, LaunchPage Step 6, WorkbenchPage Safe Mode routing)
 *   Guards: Combined Apps Script V8 global scope across all 21 .gs files, strict single-tooltip /
 *           Husky / sans-serif / zero 999px / zero <?= JSON.stringify( across all 11 HTML pages,
 *           and full vm.Script compilation.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../../..');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const em = require(path.join(appDir, 'EmailRenderer.gs'));
Object.assign(global, em);

const rk = require(path.join(appDir, 'RankingEngine.gs'));
global.normCodeKey_ = rk.normCodeKey_;

const ls = require(path.join(appDir, 'LaunchService.gs'));
global.formatRelativeAge_ = ls.formatRelativeAge_;

const jd = require(path.join(appDir, 'JobDescriptionService.gs'));
const eb = require(path.join(appDir, 'EvaluationBridge.gs'));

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

console.log('Running Wave L (L1-L12: Uniform Purple Bars, Sparing Red, Pulsing Dirty Cells, MyGrad Numeric Coercion, All-Page Spinners, Clean JD Email/Reset, & Full Safe-Mode TA Eval Sandbox) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. L1 & L2: Uniform Husky Purple #4B2E83 bars & Live Status Monitor cards
// ---------------------------------------------------------------------------
test('L1 & L2: buildTufteBulletSvg_ renders uniform #4B2E83 bars (even on alert) and LaunchPage monitors stay uniform #4B2E83', () => {
  const bNormal = ls.buildMetricBulletSvg_(7, 10, { ariaLabel: '7/10' });
  const bAlert = ls.buildMetricBulletSvg_(2, 10, { alert: true, ariaLabel: '2/10' });
  assert(bNormal.includes('fill="#4B2E83"'), 'Normal bullet bar must be #4B2E83');
  assert(bAlert.includes('fill="#4B2E83"') && !bAlert.includes('#991B1B'), 'Alert bullet bar must stay uniform #4B2E83');

  const spark = ls.buildMetricSparklineSvg_([1, 3, 2, 4]);
  assert(spark.includes('#4B2E83'));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!/\.monitor-card\.is-alert\s*\{[^}]*#991B1B/i.test(launchHtml), 'Monitor cards must not override border with crimson');
  assert(!/\.monitor-card\.alert\s*\{[^}]*#991B1B/i.test(launchHtml), 'Monitor cards must not use crimson alert border');
});

// ---------------------------------------------------------------------------
// 2. L3: Sparing red usage across LaunchService, LaunchPage, WorkbenchPage, and StudentProfilePage
// ---------------------------------------------------------------------------
test('L3: Routine warnings use calm Husky Gold/Slate across Launch, Workbench, and StudentProfilePage', () => {
  const lsSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(!lsSrc.includes("label: 'Needs Funding Review', color: '#991B1B'"), 'Needs Funding Review must not be crimson');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('#3B3220'), 'LaunchPage #safeModeBanner must use calm slate/gold #3B3220');
  assert(!/#safeModeBanner[^{]*\{[^}]*background\s*:\s*#991B1B/i.test(launchHtml), '#safeModeBanner must not be bright crimson');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('#3B3220'), 'WorkbenchPage #safeModeBanner must use calm #3B3220');
  assert(!wbHtml.includes('fill="#A63A3A"'), 'Workbench stacked bar must use Husky Gold #85754D instead of #A63A3A');

  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const barIdx = profHtml.indexOf('function buildPriorTaBarSvg(');
  assert(barIdx !== -1);
  const barChunk = profHtml.slice(barIdx, barIdx + 1800);
  assert(barChunk.includes('#85754D') && !barChunk.includes('#991B1B'), 'StudentProfilePage C.3 5-quarter line must use #85754D');
});

// ---------------------------------------------------------------------------
// 3. L4 & L5: Cleaner Launch heading & Re-check Freshness & Merge feedback
// ---------------------------------------------------------------------------
test('L4 & L5: LaunchPage simplifies End-to-End Workflow Status heading and wires recheckRosterFreshnessFromLaunch()', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const bodyOnly = html.slice(0, html.indexOf('<script'));
  assert(bodyOnly.includes('<span>Task Table (<span id="workflowYearLabel">'), 'Heading must show GPC Task Table with live academic year label (Wave AD1)');
  assert(!bodyOnly.includes('(Core Tasks, Steps 0'), 'Must remove (Core Tasks, Steps 0-6) from visible heading');
  assert(html.includes('onclick="recheckRosterFreshnessFromLaunch()"'));
  assert(html.includes('function recheckRosterFreshnessFromLaunch()'));
  // Wave AS catch-up: the roster button reads "Refresh", so its result reads "Refreshed: ...".
  assert(html.includes("setMsg('rosterSyncMsg', 'Refreshed: ' +") && html.includes("setBtnBusy(btn, true)"));
});

// ---------------------------------------------------------------------------
// 4. L6 & L7: Workbench slow-pulsing dirty cell border & uniform batch-bar buttons
// ---------------------------------------------------------------------------
test('L6 & L7: WorkbenchPage pulses td.cell-dirty with prefers-reduced-motion fallback, clears on save, and unifies .batch-bar buttons', () => {
  const html = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(html.includes('td.cell-dirty') && !html.includes('@keyframes uwDirtyPulse'), 'Wave AV Part 1: dead uwDirtyPulse removed while td.cell-dirty highlight remains');
  assert(html.includes('prefers-reduced-motion: reduce'));
  assert(html.includes('function markRowDirty(id, tr, el)'));
  assert(html.includes("classList.add('cell-dirty')"));
  assert(html.includes("classList.remove('cell-dirty')"));
  assert(html.includes('id="batchEmailBtn"') && /id="batchEmailBtn"[^>]*class="btn secondary sm"|class="btn secondary sm"[^>]*id="batchEmailBtn"/.test(html), '#batchEmailBtn must use class="btn secondary sm"');
});

// ---------------------------------------------------------------------------
// 5. L8: bookmarklet-mygrad-table-audit.js handles numeric Kendo Grid fields cleanly
// ---------------------------------------------------------------------------
test('L8: bookmarklet norm() and studentFields() coerce numeric Kendo Grid values without throwing .replace is not a function', () => {
  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  assert(bkSrc.includes("String(s == null ? '' : s).replace("), 'norm() must coerce non-string values via String()');

  // Execute norm() & studentFields() inside an isolated VM snippet against numeric Kendo row fields
  const startNorm = bkSrc.indexOf('function norm(s)');
  const endNorm = bkSrc.indexOf('function esc(');
  // studentFields() and its helpers now start at quarterFromGrid() (MYGRAD_QTR was replaced).
  const startSf = bkSrc.indexOf('function quarterFromGrid(');
  const endSf = bkSrc.indexOf('function extractMyGradIdRows');
  assert(startNorm !== -1 && endNorm > startNorm && startSf !== -1 && endSf > startSf);

  const namePartsStart = bkSrc.indexOf('function nameParts(');
  const namePartsEnd = bkSrc.indexOf('\nfunction ', namePartsStart + 10);
  const prefStart = bkSrc.indexOf('function extractPreferredFirst(');
  const prefEnd = bkSrc.indexOf('\nfunction ', prefStart + 10);
  assert(prefStart !== -1 && prefEnd > prefStart);
  const snippet = [
    bkSrc.slice(startNorm, endNorm),
    bkSrc.slice(namePartsStart, namePartsEnd),
    bkSrc.slice(prefStart, prefEnd),
    bkSrc.slice(startSf, endSf),
    'module.exports = { norm, studentFields };'
  ].join('\n');
  const mod = { exports: {} };
  vm.runInNewContext(snippet, { module: mod, exports: mod.exports });

  assert.strictEqual(mod.exports.norm(123456), '123456');
  assert.strictEqual(mod.exports.norm(null), '');
  assert.strictEqual(mod.exports.norm(undefined), '');

  const parsed = mod.exports.studentFields({
    EmailUCS: 'carly@uw.edu',
    SystemKey: 998877,
    StudentID: 1234567,
    StudentName: 'Nguyen, Carly',
    StudentPreferredName: 'Carly',
    DegLevel: 'Doctoral',
    GradAdmitQtr: 'AUT',
    GradAdmitYr: 2025,
    LeaveEndsQtr: 'WTR',
    LeaveEndsYr: 2027,
    CurrentCredits: 10,
    GPA: 3.94,
    HasAdvisor: 'Yes',
    HasDocComm: 'Yes',
    HasMastersComm: 'No',
    HasReadingComm: 'No',
    UWDegrees: 2024,
    AdvisorChair: 'Marwick, Ben'
  });
  assert.strictEqual(parsed.mygradId, '998877');
  assert.strictEqual(parsed.entryQuarter, 'AUT2025');
  assert.strictEqual(parsed.leaveEnds, 'WIN2027');
  assert.strictEqual(parsed.currentCredits, '10');
  assert.strictEqual(parsed.gpa, '3.94');
});

// ---------------------------------------------------------------------------
// 6. L9: Animated .uw-spin wait spinners across all TA & Instructor pages
// ---------------------------------------------------------------------------
test('L9: All 7 TA/Instructor/Public pages define .uw-spin, @keyframes uwSpin, prefers-reduced-motion, and loading/button spinners', () => {
  const pages = [
    'OfferConfirmPage.html',
    'JobDescriptionPage.html',
    'StudentApplyPage.html',
    'FacultyUpdatePage.html',
    'CurationPage.html',
    'AseDocPage.html',
    'TaEvalSandboxPage.html'
  ];
  pages.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('.uw-spin'), f + ' missing .uw-spin');
    assert(html.includes('@keyframes uwSpin'), f + ' missing @keyframes uwSpin');
    assert(html.includes('prefers-reduced-motion'), f + ' missing prefers-reduced-motion');
    assert(html.includes('class="uw-spin"'), f + ' must render .uw-spin in loading state');
    assert(html.includes('function setBtnBusy('), f + ' missing setBtnBusy()');
  });
});

// ---------------------------------------------------------------------------
// 7. L10: Instructor JD Invite email omits timesheet viewing sentence
// ---------------------------------------------------------------------------
test('L10: composeInstructorJobDescriptionInviteEmail_ omits "You can also view ... private weekly TA timesheet" even when timesheetUrl is passed', () => {
  const mail = jd.composeInstructorJobDescriptionInviteEmail_(
    {
      Assignment_ID: 'ASG-L10',
      Quarter: 'AUT26',
      Course_Code: 'ANTH 213',
      Instructor_Name: 'Ben Marwick',
      Instructor_Email: 'bmarwick@uw.edu',
      TA_Name: 'Carly Nguyen',
      TA_Email: 'cnguyen@uw.edu',
      Contract_Start_Date: '2026-09-16'
    },
    {
      jdUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=job-description&token=tokL10',
      timesheetUrl: 'https://docs.google.com/spreadsheets/d/PRIVATE_TS/edit'
    }
  );
  assert(!mail.body.includes('You can also view'), 'Plain text must omit timesheet viewing sentence');
  assert(!mail.htmlBody.includes('You can also view'), 'HTML must omit timesheet viewing sentence');
  assert(!mail.body.includes('PRIVATE_TS'), 'Must not include timesheet URL in instructor JD invite');
  assert(mail.body.includes('Once both of you sign, a completed PDF copy will be archived in UW Anthropology Drive'));
});

// ---------------------------------------------------------------------------
// 8. L11: Stale Job_Descriptions protection, findActiveJobDescriptionRow_, cleanup & admin reset
// ---------------------------------------------------------------------------
test('L11: findActiveJobDescriptionRow_ rejects SUPERSEDED, mismatched TA/Instructor, and stale COMPLETED rows; LegacyDryRunImporter clears Job_Descriptions', () => {
  const asgFresh = {
    Assignment_ID: 'ASG-1',
    TA_Email: 'newta@uw.edu',
    Instructor_Email: 'prof@uw.edu',
    Job_Desc_Status: 'INSTRUCTOR_PENDING'
  };

  // Stale COMPLETED row from prior dry-run import must be ignored when Assignment is INSTRUCTOR_PENDING
  const staleCompleted = {
    Job_Desc_ID: 'JD-OLD',
    Assignment_ID: 'ASG-1',
    TA_Email: 'newta@uw.edu',
    Instructor_Email: 'prof@uw.edu',
    Status: 'COMPLETED'
  };
  assert.strictEqual(jd.findActiveJobDescriptionRow_([staleCompleted], asgFresh), null, 'Must ignore stale COMPLETED JD when Assignment is INSTRUCTOR_PENDING');

  // SUPERSEDED row must be ignored
  const superseded = {
    Job_Desc_ID: 'JD-SUP',
    Assignment_ID: 'ASG-1',
    TA_Email: 'newta@uw.edu',
    Instructor_Email: 'prof@uw.edu',
    Status: 'SUPERSEDED'
  };
  assert.strictEqual(jd.findActiveJobDescriptionRow_([superseded], asgFresh), null, 'Must ignore SUPERSEDED JD row');

  // Mismatched TA email must be ignored
  const wrongTa = {
    Job_Desc_ID: 'JD-WRONG',
    Assignment_ID: 'ASG-1',
    TA_Email: 'other@uw.edu',
    Instructor_Email: 'prof@uw.edu',
    Status: 'TA_REVIEW_PENDING'
  };
  assert.strictEqual(jd.findActiveJobDescriptionRow_([wrongTa], asgFresh), null, 'Must ignore JD row with mismatched TA_Email');

  // Latest active matching row returned (not first!)
  const olderDraft = { Job_Desc_ID: 'JD-1', Assignment_ID: 'ASG-1', TA_Email: 'newta@uw.edu', Instructor_Email: 'prof@uw.edu', Status: 'TA_REVIEW_PENDING' };
  const newerDraft = { Job_Desc_ID: 'JD-2', Assignment_ID: 'ASG-1', TA_Email: 'newta@uw.edu', Instructor_Email: 'prof@uw.edu', Status: 'TA_REVIEW_PENDING' };
  const activeAsg = Object.assign({}, asgFresh, { Job_Desc_Status: 'TA_REVIEW_PENDING' });
  assert.strictEqual(jd.findActiveJobDescriptionRow_([olderDraft, newerDraft], activeAsg).Job_Desc_ID, 'JD-2');

  const ldiSrc = fs.readFileSync(path.join(appDir, 'LegacyDryRunImporter.gs'), 'utf8');
  assert(ldiSrc.includes('CONFIG.TABS.JOB_DESCRIPTIONS'), 'importLegacyManualEditAssignments must clear stale Job_Descriptions for dryRunCycleId');

  const jdSrc = fs.readFileSync(path.join(appDir, 'JobDescriptionService.gs'), 'utf8');
  assert(jdSrc.includes('function resetJobDescriptionForAssignment(token)'));
  assert(jdSrc.includes('supersedeJobDescriptionRowsForAssignment_('));

  const jdHtml = fs.readFileSync(path.join(appDir, 'JobDescriptionPage.html'), 'utf8');
  assert(jdHtml.includes('id="btnResetJd"') && jdHtml.includes('Reopen / Reset Draft (Admin)'));
});

// ---------------------------------------------------------------------------
// 9. L12 Safety Invariant: Live pushQuarterToTaEvaluations STILL blocked in Safe Mode & dry-run
// ---------------------------------------------------------------------------
test('L12 Safety Invariant: assertCanPushToTaEvaluations_ continues to block live TA_EVAL_SPREADSHEET_ID writes in Safe Mode and -DRYRUN', () => {
  assert.throws(() => eb.assertCanPushToTaEvaluations_({ SAFE_MODE_EMAIL_ONLY: 'TRUE' }, '2027-28'));
  assert.throws(() => eb.assertCanPushToTaEvaluations_({ SAFE_MODE_EMAIL_ONLY: 'FALSE' }, '2026-27-DRYRUN'));
  assert.doesNotThrow(() => eb.assertCanPushToTaEvaluations_({ SAFE_MODE_EMAIL_ONLY: 'FALSE' }, '2027-28'));
});

// ---------------------------------------------------------------------------
// 10. L12 Pure Helpers: validateSafeModeProfEval_, composeSafeModeEvalEmail_, buildSafeModeEvalPdfHtml_
// ---------------------------------------------------------------------------
test('L12 Pure Helpers: Safe-Mode validation, GPC-only [SAFE MODE] emails (zero CC/tables/buttons), and watermarked PDF HTML', () => {
  assert(eb.validateSafeModeProfEval_({}) !== null);
  assert.strictEqual(
    eb.validateSafeModeProfEval_({
      selectedDuties: [cfg.DUTY_LIST_[0]],
      overallRating: 'Exceeds Expectations',
      observationCompleted: true,
      strengthsText: 'Clear seminar facilitation.',
      growthText: 'Share rubric earlier.'
    }),
    null
  );

  const row = {
    Evaluation_ID: 'SAFE-EVAL-1',
    Course_Code: 'ANTH 213',
    Term: 'AUT2026',
    Prof_Name: 'Ben Marwick',
    Prof_Email: 'prof@uw.edu',
    TA_Name: 'Carly Nguyen',
    TA_Email: 'ta@uw.edu',
    Status: 'PROF_EVAL_PENDING'
  };
  const mail = eb.composeSafeModeEvalEmail_('PROF_INVITE', row, {
    settings: cfg.CONFIG,
    formUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=ta-eval-sandbox&token=tok1'
  });
  assert.strictEqual(mail.to, cfg.CONFIG.GPC_EMAIL);
  assert.strictEqual(mail.cc, '');
  assert(mail.subject.includes('[SAFE MODE]'));
  assert(!/<table\b/i.test(mail.htmlBody) && !/display:inline-block;padding:/i.test(mail.htmlBody));

  const pdfHtml = eb.buildSafeModeEvalPdfHtml_(row, {
    selectedDuties: [cfg.DUTY_LIST_[0]],
    overallRating: 'Exceeds Expectations',
    observationCompleted: true,
    strengthsText: 'Great work',
    growthText: 'Keep going',
    taResponseText: 'Thank you',
    timesheetConfirmed: true
  });
  assert(pdfHtml.includes('SAFE MODE DRY RUN'), 'PDF HTML must include SAFE MODE DRY RUN watermark');
  assert(pdfHtml.includes('ANTH 213') && pdfHtml.includes('Carly Nguyen'));
});

// ---------------------------------------------------------------------------
// 11. L12 Full End-to-End Safe-Mode Sandbox Simulation (Push -> Launch -> Reminder -> Stages 1-3 -> Cleanup)
// ---------------------------------------------------------------------------
test('L12 E2E Simulation: Full 3-stage Safe-Mode TA Eval workflow runs with zero openById calls and 100% GPC-only SENT_SAFE_MODE emails', () => {
  // Build minimal in-memory tab store
  const store = {
    Assignments: [
      {
        _rowNumber: 2,
        Assignment_ID: 'ASG-DRY-1',
        Cycle_ID: '2026-27-DRYRUN',
        Quarter: 'AUT26',
        Course_Code: 'ANTH 213',
        Instructor_Name: 'Ben Marwick',
        Instructor_Email: 'realprof@uw.edu',
        TA_Name: 'Carly Nguyen',
        TA_Email: 'realta@uw.edu',
        Assignment_Status: 'PROPOSED',
        Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TS1/edit',
        Job_Desc_PDF_URL: 'https://drive.google.com/file/d/JD1/view',
        Eval_ID: '',
        Eval_Status: '',
        Eval_Timesheet_Uploaded: '',
        Eval_PDF_URL: ''
      }
    ],
    Job_Descriptions: [
      {
        Assignment_ID: 'ASG-DRY-1',
        Cycle_ID: '2026-27-DRYRUN',
        Duties_JSON: JSON.stringify([cfg.DUTY_LIST_[0], cfg.DUTY_LIST_[1]])
      }
    ],
    TA_Evaluations_SafeMode: [],
    Email_Log: [],
    Audit_Log: []
  };

  function makeSheet(tabName) {
    const headers = cfg.SHEET_SCHEMAS_[tabName];
    return {
      getLastRow: () => 1 + store[tabName].length,
      getLastColumn: () => headers.length,
      appendRow: (arr) => {
        const obj = { _rowNumber: store[tabName].length + 2 };
        arr.forEach((v, i) => { obj[headers[i]] = v; });
        store[tabName].push(obj);
      },
      deleteRows: (startRow, howMany) => {
        if (startRow >= 2) store[tabName].splice(startRow - 2, howMany);
      },
      getDataRange: () => ({
        getValues: () => [headers].concat(store[tabName].map(r => headers.map(h => r[h] !== undefined ? r[h] : '')))
      }),
      getRange: (row, col, numRows, numCols) => ({
        setValue: (val) => {
          if (row >= 2 && store[tabName][row - 2]) {
            store[tabName][row - 2][headers[col - 1]] = val;
          }
        },
        setValues: (vals) => {
          vals.forEach((arr, idx) => {
            const targetIdx = (row - 2) + idx;
            const obj = Object.assign({}, store[tabName][targetIdx] || {}, { _rowNumber: row + idx });
            arr.forEach((v, c) => { obj[headers[(col - 1) + c]] = v; });
            store[tabName][targetIdx] = obj;
          });
        },
        clearContent: () => {
          if (row === 2) store[tabName] = [];
        }
      })
    };
  }

  const openedExternalIds = [];
  const sentEmails = [];
  let uuidSeq = 1;

  const savedGlobals = {
    assertAdmin_: global.assertAdmin_,
    assertUwUser_: global.assertUwUser_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    getAppUrl_: global.getAppUrl_,
    getMasterSpreadsheet_: global.getMasterSpreadsheet_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    appendTabObject_: global.appendTabObject_,
    logAudit_: global.logAudit_,
    sendFormattedTaEmail_: global.sendFormattedTaEmail_,
    SpreadsheetApp: global.SpreadsheetApp,
    Utilities: global.Utilities
  };

  try {
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.assertUwUser_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'TRUE', ACTIVE_CYCLE_ID: '2026-27-DRYRUN' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' });
    global.getAppUrl_ = () => 'https://script.google.com/a/macros/uw.edu/s/TEST/exec';
    global.getMasterSpreadsheet_ = () => ({ getSheetByName: makeSheet, insertSheet: makeSheet });
    global.getTab_ = (name) => makeSheet(name);
    global.readTabObjects_ = (name) => (store[name] || []).map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 }));
    global.appendTabObject_ = (name, obj) => {
      if (!store[name]) store[name] = [];
      store[name].push(Object.assign({}, obj, { _rowNumber: store[name].length + 2 }));
    };
    global.logAudit_ = (action, entity, id, fromVal, toVal, details) => {
      store.Audit_Log.push({ Action: action, Entity: entity, Entity_ID: id, Details: details });
    };
    global.sendFormattedTaEmail_ = (opts) => {
      sentEmails.push({ to: opts.to, cc: opts.cc || '', subject: opts.subject });
      return { to: cfg.CONFIG.GPC_EMAIL, cc: '', subject: opts.subject, redirected: true };
    };
    global.SpreadsheetApp = {
      openById: (id) => {
        if (String(id) !== String(cfg.CONFIG.MASTER_SPREADSHEET_ID)) {
          openedExternalIds.push(id);
          throw new Error('FORBIDDEN: external openById(' + id + ') must never be called in Safe-Mode Sandbox');
        }
        return { getSheetByName: makeSheet, insertSheet: makeSheet };
      },
      flush: () => {}
    };
    global.Utilities = {
      getUuid: () => 'tok-uuid-' + (uuidSeq++)
    };

    // 1. Push AUT26 -> TA_Evaluations_SafeMode (and verify dedup on 2nd call)
    const p1 = eb.pushQuarterToTaEvaluationsSafeMode('AUT26');
    assert.strictEqual(p1.pushed, 1);
    assert.strictEqual(p1.skipped, 0);
    assert.strictEqual(store.TA_Evaluations_SafeMode.length, 1);
    assert.strictEqual(store.Assignments[0].Eval_ID, 'SAFE-EVAL-1');
    assert.strictEqual(store.Assignments[0].Eval_Status, 'NOT_STARTED');

    const p2 = eb.pushQuarterToTaEvaluationsSafeMode('AUT26');
    assert.strictEqual(p2.pushed, 0);
    assert.strictEqual(p2.skipped, 1, 'Duplicate push must skip already-present sandbox row');

    // 2. Launch 1 sample evaluation
    const launched = eb.launchSafeModeEvaluations({ quarter: 'AUT26', limit: 1 });
    assert.strictEqual(launched.launched, 1);
    assert.strictEqual(store.TA_Evaluations_SafeMode[0].Status, 'PROF_EVAL_PENDING');
    const tok1 = store.TA_Evaluations_SafeMode[0].Secure_Token;
    assert(tok1);

    // 3. Send reminder
    const rem = eb.sendSafeModeEvalReminder('SAFE-EVAL-1');
    assert.strictEqual(rem.ok, true);
    assert.strictEqual(rem.reminderCount, 1);

    // 4. Fetch Stage 1 form data
    const fd = eb.getSafeModeEvaluationFormData(tok1);
    assert.strictEqual(fd.safeMode, true);
    assert.strictEqual(fd.dutyList.length, 30);

    // 5. Submit Stage 1 (Instructor Evaluation)
    const s1 = eb.submitSafeModeProfEval(tok1, {
      selectedDuties: [cfg.DUTY_LIST_[0]],
      overallRating: 'Exceeds Expectations',
      observationCompleted: true,
      observationDate: '2026-11-10',
      strengthsText: 'Strong lab leadership.',
      growthText: 'Continue developing lecture pacing.'
    });
    assert.strictEqual(s1.ok, true);
    assert.strictEqual(s1.status, 'TA_RESPONSE_PENDING');
    assert(s1.nextToken && s1.nextToken !== tok1, 'Must rotate Secure_Token after Stage 1');
    assert.strictEqual(store.Assignments[0].Eval_Status, 'TA_RESPONSE_PENDING');

    // 6. Submit Stage 2 (TA Response + Timesheet confirmation)
    const s2 = eb.submitSafeModeTaResponse(s1.nextToken, {
      taResponseText: 'Thank you for the constructive feedback.',
      timesheetConfirmed: true
    });
    assert.strictEqual(s2.ok, true);
    assert.strictEqual(s2.status, 'PROF_SIGN_PENDING');
    assert(s2.nextToken && s2.nextToken !== s1.nextToken, 'Must rotate Secure_Token after Stage 2');
    assert.strictEqual(store.Assignments[0].Eval_Status, 'PROF_SIGN_PENDING');
    assert.strictEqual(store.Assignments[0].Eval_Timesheet_Uploaded, 'YES');

    // 7. Submit Stage 3 (Instructor Final Sign-Off + PDF)
    const s3 = eb.submitSafeModeProfFinalSign(s2.nextToken, { finalComment: 'Signed' });
    assert.strictEqual(s3.ok, true);
    assert.strictEqual(s3.status, 'COMPLETED');
    assert(s3.pdfUrl && s3.pdfUrl.includes('SAFE-PDF-'));
    assert.strictEqual(store.Assignments[0].Eval_Status, 'COMPLETED');
    assert.strictEqual(store.Assignments[0].Eval_PDF_URL, s3.pdfUrl);

    // Verify ZERO external openById calls (never TA_EVAL_SPREADSHEET_ID) and 100% GPC-only SENT_SAFE_MODE emails
    assert.strictEqual(openedExternalIds.length, 0, 'Safe-Mode sandbox must NEVER open external spreadsheets such as TA_EVAL_SPREADSHEET_ID');
    assert.strictEqual(sentEmails.length, 5, 'Expected 5 sandbox emails (Launch + Reminder + Stage 2 + Stage 3 + Completed)');
    sentEmails.forEach(m => {
      assert.strictEqual(m.to, cfg.CONFIG.GPC_EMAIL, 'Every sandbox email must target GPC_EMAIL only');
      assert.strictEqual(m.cc, '', 'Every sandbox email must have empty CC (never agp-advisor@uw.edu)');
      assert(m.subject.includes('[SAFE MODE]'), 'Every sandbox email must carry [SAFE MODE] prefix');
    });
    assert(store.Email_Log.length >= 5 && store.Email_Log.every(e => e.Status === 'SENT_SAFE_MODE'));

    // 8. Cleanup sandbox rows & reset dry-run Assignments
    const cleaned = eb.cleanupSafeModeEvaluations();
    assert.strictEqual(cleaned.clearedRows, 1);
    assert.strictEqual(store.TA_Evaluations_SafeMode.length, 0);
    assert.strictEqual(store.Assignments[0].Eval_ID, '');
    assert.strictEqual(store.Assignments[0].Eval_Status, '');
    assert.strictEqual(store.Assignments[0].Eval_PDF_URL, '');
  } finally {
    Object.keys(savedGlobals).forEach(k => { global[k] = savedGlobals[k]; });
  }
});

// ---------------------------------------------------------------------------
// 12. L12 UI & Route Wiring: WebApp.gs, TaEvalSandboxPage.html, LaunchPage.html, WorkbenchPage.html
// ---------------------------------------------------------------------------
test('L12 Wiring: WebApp routes ?view=ta-eval-sandbox, TaEvalSandboxPage renders 3 stages, LaunchPage & WorkbenchPage wire Safe-Mode sandbox', () => {
  const webGs = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(webGs.includes("'ta-eval-sandbox'") && webGs.includes('TaEvalSandboxPage'));

  const sbHtml = fs.readFileSync(path.join(appDir, 'TaEvalSandboxPage.html'), 'utf8');
  [
    'PROF_EVAL_PENDING',
    'TA_RESPONSE_PENDING',
    'PROF_SIGN_PENDING',
    'COMPLETED',
    'getSafeModeEvaluationFormData',
    'submitSafeModeProfEval',
    'submitSafeModeTaResponse',
    'submitSafeModeProfFinalSign',
    'SAFE MODE'
  ].forEach(tok => assert(sbHtml.includes(tok), 'TaEvalSandboxPage.html missing token: ' + tok));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  [
    'pushQuarterToTaEvaluationsSafeMode',
    'launchSafeModeEvaluations',
    'sendSafeModeEvalReminder',
    'cleanupSafeModeEvaluations',
    'safeEvalLaunchLimit',
    'row.formUrl',
    'Open Form ↗',
    'Signed PDF ↗'
  ].forEach(tok => assert(launchHtml.includes(tok), 'LaunchPage.html missing L12 token: ' + tok));

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('pushQuarterToTaEvaluationsSafeMode'));
});

// ---------------------------------------------------------------------------
// 13. L-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('L-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 14. L-GUARD-2: Strict single-tooltip, Husky palette, sans-serif, zero 999px pills, zero <?= JSON.stringify( across all 11 HTML pages
// ---------------------------------------------------------------------------
test('L-GUARD-2: All 11 HTML pages pass single-tooltip, Husky palette, zero 999px pills, and zero <?= JSON.stringify ?> guards', () => {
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
  });
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

// ---------------------------------------------------------------------------
// 15. L-GUARD-3: Full vm.Script syntax compilation across all 21 .gs, both bookmarklets, and all 11 HTML <script> blocks
// ---------------------------------------------------------------------------
test('L-GUARD-3: All 21 .gs files, both bookmarklets, and all 11 HTML <script> blocks compile cleanly via vm.Script', () => {
  fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).forEach(f => {
    new vm.Script(fs.readFileSync(path.join(appDir, f), 'utf8'), { filename: f });
  });
  ['bookmarklet-mygrad-table-audit.js', 'bookmarklet-time-schedule-sections.js'].forEach(bf => {
    new vm.Script(fs.readFileSync(path.join(repoRoot, bf), 'utf8'), { filename: bf });
  });
  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
});

console.log('\nALL ' + passed + ' WAVE L TESTS PASSED.');
