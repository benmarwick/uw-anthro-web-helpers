/**
 * Wave V Test Suite (V1-V5: Compact Header Cycle Switchers, Add TA/Course Row,
 * Removal of Guaranteed Funding Alert Banner, Workbench TA Evaluations Tab & Per-Course Bullet Scaling)
 *
 * Covers:
 *   V1: #cycleSwitcherBar sits inside <header> (and NOT inside <main>) on BOTH LaunchPage.html
 *       and WorkbenchPage.html with compact header styling and preserved switcher hooks
 *   V2: StudentAppService.gs buildWorkbenchRosterAndCourseOptions_() & addManualAssignmentRow(payload)
 *       plus WorkbenchPage.html #btnOpenAddAsgModal & #addAsgModal
 *   V3: LaunchPage.html zero occurrences of Guaranteed Funding Alert / Open Allocation Workbench to resolve.
 *       while preserving Curriculum Forecast Gap alert
 *   V4: EvaluationBridge.gs normalizeTaEvaluationForWorkbench_() (Live & Safe-Mode payloads) &
 *       getWorkbenchTaEvaluations_() (Safe Mode, Live Mode cycle filter, graceful error fallback);
 *       StudentAppService.gs getWorkbenchData() TA Evaluations fields; WorkbenchPage.html 6th tab
 *       TA Evaluations (#tabCntEvals, #evals hash, filters, expandable .eval-detail-row full text)
 *   V5: WorkbenchPage.html buildCourseFillBulletSvg(c) independent per-course scaling (1/1, 1/2, 3/2),
 *       zero global maxScale, single rich data-tip + aria-label, and updated inline legend
 *   Guards: Combined Apps Script V8 global scope across all 22 .gs files, zero "tufte" across all
 *           22 .gs + 12 .html files, and strict visual/a11y/compile guards across all 12 HTML pages.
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

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const mq = require(path.join(appDir, 'MidQuarterCheckInService.gs'));
Object.assign(global, mq);

const stu = require(path.join(appDir, 'StudentAppService.gs'));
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

console.log('Running Wave V (V1-V5: Header Cycle Switchers, Add TA/Course Row, Banner Cleanup, TA Evaluations Tab & Per-Course Bullet Scaling) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. V1: Compact #cycleSwitcherBar inside <header> (NOT in <main>) on LaunchPage & WorkbenchPage
// ---------------------------------------------------------------------------
test('V1: #cycleSwitcherBar sits inside <header> and NOT in <main> on both LaunchPage.html and WorkbenchPage.html', () => {
  [
    { file: 'LaunchPage.html', fnHook: 'switchLaunchCycle(' },
    { file: 'WorkbenchPage.html', fnHook: 'switchCycle(' }
  ].forEach(({ file, fnHook }) => {
    const html = fs.readFileSync(path.join(appDir, file), 'utf8');
    const hdrMatch = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i);
    const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
    assert(hdrMatch && mainMatch, file + ' must contain <header> and <main>');
    assert(hdrMatch[1].includes('id="cycleSwitcherBar"'), file + ' must place #cycleSwitcherBar inside <header>');
    assert(!mainMatch[1].includes('id="cycleSwitcherBar"'), file + ' must NOT place #cycleSwitcherBar inside <main>');
    assert(html.includes('cycle-btn'), file + ' must preserve .cycle-btn class');
    assert(html.includes('data-cycle-id'), file + ' must preserve data-cycle-id attribute');
    assert(html.includes(fnHook), file + ' must preserve ' + fnHook + ' handler');
    assert(html.includes('id="cycleExtraSelect"'), file + ' must preserve #cycleExtraSelect');
  });
});

// ---------------------------------------------------------------------------
// 2. V2: StudentAppService addManualAssignmentRow & buildWorkbenchRosterAndCourseOptions_ + Workbench modal
// ---------------------------------------------------------------------------
test('V2: buildWorkbenchRosterAndCourseOptions_ & addManualAssignmentRow validate, increment Slot_Index, detect funding & new courses; Workbench wires #addAsgModal', () => {
  const opts = stu.buildWorkbenchRosterAndCourseOptions_(
    [{ Student_Email: 'alice@uw.edu', First_Name: 'Alice', Last_Name: 'Kim', Program: 'PhD' }],
    [{ Student_Email: 'bob@uw.edu', Student_Name: 'Bob Lee', Program: 'MA' }],
    [{ UW_Email: 'cara@uw.edu', Student_Name: 'Cara Patel', Program: 'PhD' }],
    [{ Course_Code: 'ANTH 202', TA_Email: 'alice@uw.edu', TA_Name: 'Alice Kim', Instructor_Name: 'Prof One', Instructor_Email: 'prof1@uw.edu' }],
    [{ Course_Code: 'ANTH 202', Title: 'Principles of Sociocultural Anthropology', Primary_Instructor: 'Prof One', Primary_Instructor_Email: 'prof1@uw.edu' }],
    [{ displayCode: 'BIO A 206', title: 'Plagues and Peoples' }]
  );
  assert.strictEqual(opts.studentRosterOptions.length, 3, 'Should dedupe and combine students across Applications, Ledger, Incoming & Assignments');
  assert(opts.knownCourseOptions.some(c => c.code === 'ANTH 202' && c.instructorEmail === 'prof1@uw.edu'));
  assert(opts.knownCourseOptions.some(c => c.code === 'BIO A 206'));

  // Test addManualAssignmentRow behavioral flow
  const appended = [];
  const audits = [];
  const saved = {
    assertAdmin_: global.assertAdmin_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    readTabObjects_: global.readTabObjects_,
    appendTabObject_: global.appendTabObject_,
    logAudit_: global.logAudit_,
    LockService: global.LockService,
    SpreadsheetApp: global.SpreadsheetApp
  };
  try {
    global.assertAdmin_ = () => 'bmarwick@uw.edu';
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', Contract_Start_AU: '2026-09-16' });
    global.readTabObjects_ = (tab) => {
      if (tab === cfg.CONFIG.TABS.CYCLES) return [{ Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', Contract_Start_AU: '2026-09-16' }];
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return [
        { Assignment_ID: 'ASG-2026-27-ANTH202-AU-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', Slot_Index: 1, TA_Email: 'old@uw.edu' }
      ];
      if (tab === cfg.CONFIG.TABS.COURSES) return [{ Course_Code: 'ANTH 202', Title: 'Sociocultural' }];
      if (tab === cfg.CONFIG.TABS.STUDENT_FUNDING_LEDGER) return [
        { Cycle_ID: '2026-27', Student_Email: 'alice@uw.edu', Student_Name: 'Alice Kim', Program: 'PhD', Funded_AU: 'TRUE', Verification_Status: 'GPC_VERIFIED' }
      ];
      return [];
    };
    global.appendTabObject_ = (tab, obj) => appended.push({ tab, obj });
    global.logAudit_ = (action, entity, id, prev, next, meta) => audits.push({ action, entity, id, prev, next, meta });
    global.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) };
    global.SpreadsheetApp = { flush: () => {} };

    // Validation guards
    assert.throws(() => stu.addManualAssignmentRow({ courseCode: 'ANTH 202' }), /Quarter is required/);
    assert.throws(() => stu.addManualAssignmentRow({ quarter: 'AUT26' }), /Course code is required/);
    assert.throws(() => stu.addManualAssignmentRow({ quarter: 'AUT26', courseCode: 'ANTH 202', taEmail: 'not-an-email' }), /valid email/);
    assert.throws(() => stu.addManualAssignmentRow({ quarter: 'AUT26', courseCode: 'ANTH 202', status: 'BOGUS_STATUS' }), /Invalid assignment status/);

    // Existing catalog course -> Slot_Index increments to 2, isNewCourse=false, funded=Yes, Contract_Start_Date resolved
    const resExisting = stu.addManualAssignmentRow({
      cycleId: '2026-27',
      quarter: 'Autumn 2026',
      courseCode: 'anth  202',
      taName: 'Alice Kim',
      taEmail: 'alice@uw.edu',
      instructorName: 'Prof One',
      instructorEmail: 'prof1@uw.edu',
      gpcNotes: 'Added extra section'
    });
    assert.strictEqual(resExisting.success, true);
    assert.strictEqual(resExisting.slotIndex, 2, 'Slot_Index must increment past existing slot 1');
    assert.strictEqual(resExisting.quarter, 'AUT26');
    assert.strictEqual(resExisting.courseCode, 'ANTH 202');
    assert.strictEqual(resExisting.isNewCourse, false);
    assert.strictEqual(resExisting.guaranteedFundingQuarter, 'Yes');
    assert.strictEqual(resExisting.row.Contract_Start_Date, '2026-09-16');
    assert.strictEqual(resExisting.row.Assignment_Status, 'PROPOSED');

    // Brand-new course not in Courses tab -> isNewCourse=true, slotIndex=1, funded=No
    const resNew = stu.addManualAssignmentRow({
      cycleId: '2026-27',
      quarter: 'AUT26',
      courseCode: 'ANTH 499',
      taName: 'New TA',
      taEmail: 'newta@uw.edu',
      status: 'READY_TO_NOTIFY'
    });
    assert.strictEqual(resNew.slotIndex, 1);
    assert.strictEqual(resNew.isNewCourse, true);
    assert.strictEqual(resNew.guaranteedFundingQuarter, 'No');
    assert.strictEqual(appended.length, 2);
    assert.strictEqual(audits.filter(a => a.action === 'ADD_MANUAL_ASSIGNMENT').length, 2);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  [
    'id="btnOpenAddAsgModal"',
    'id="addAsgModal"',
    'id="knownCoursesList"',
    'id="knownStudentsList"',
    'id="addAsgNewCourseHint"',
    'addManualAssignmentRow'
  ].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing Wave V2 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 3. V3: LaunchPage.html removes Guaranteed Funding Alert top banner while keeping Forecast Gap alert
// ---------------------------------------------------------------------------
test('V3: LaunchPage.html contains zero Guaranteed Funding Alert / Open Allocation Workbench to resolve. while keeping Curriculum Forecast Gap alert', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!launchHtml.includes('Guaranteed Funding Alert'), 'LaunchPage.html must NOT contain Guaranteed Funding Alert');
  assert(!launchHtml.includes('Open Allocation Workbench to resolve.'), 'LaunchPage.html must NOT contain Open Allocation Workbench to resolve.');
  assert(launchHtml.includes('Curriculum Forecast Gap:'), 'LaunchPage.html must retain Curriculum Forecast Gap alert');
});

// ---------------------------------------------------------------------------
// 4. V4: EvaluationBridge.gs & WorkbenchPage.html TA Evaluations 6th tab
// ---------------------------------------------------------------------------
test('V4: EvaluationBridge normalizes Live & Safe-Mode evaluations and handles cycle filtering/errors; Workbench wires 6th TA Evaluations tab', () => {
  // Live TA_Evaluations payload
  const livePayload = JSON.stringify({
    evalBasis: 'Class Observation',
    visitationDate: '2026-11-10',
    visitationDescription: 'Observed quiz section AA; clear pacing and inclusive discussion.',
    taskStatus: { 'Lead quiz sections': 'Performed Well', 'Hold office hours': 'Performed Well', 'Lab prep': 'Not Applicable' },
    otherDuties: 'Coordinated museum visit',
    ratings: { 'Overall Performance': 'Exceeds Expectations', 'Communication': 'Strong' },
    strengths: 'Clear explanations and supportive office hours.',
    concerns: 'Could tighten transitions between activities.',
    feedback: 'Keep up the strong section leadership.',
    responses: { context: 'First time teaching 200-level', self_eval: 'Felt well supported', looking_ahead: 'Will build rubric checklist' },
    profSignatureName: 'Prof. Elena Gomez',
    taSignatureName: 'Alice Kim',
    timesheetUrl: 'https://docs.google.com/spreadsheets/d/ts-live/edit',
    jobDescPdfUrl: 'https://drive.google.com/file/d/jd-live/view'
  });
  const normLive = eb.normalizeTaEvaluationForWorkbench_({
    Evaluation_ID: 'EVAL-LIVE-1',
    Term: 'AUT26',
    Course_Code: 'ANTH 202',
    Prof_Name: 'Prof. Elena Gomez',
    Prof_Email: 'egomez@uw.edu',
    TA_Name: 'Alice Kim',
    TA_Email: 'alice@uw.edu',
    Status: 'COMPLETED',
    Final_PDF_File_ID: 'pdf-live-1',
    Data_Payload: livePayload
  }, { isSafeMode: false, evalWebAppUrl: 'https://script.google.com/eval/exec' });

  assert.strictEqual(normLive.evaluationId, 'EVAL-LIVE-1');
  assert.strictEqual(normLive.isSafeMode, false);
  assert.strictEqual(normLive.overallRating, 'Exceeds Expectations');
  assert.strictEqual(normLive.ratingsList.length, 2);
  assert.strictEqual(normLive.evalBasis, 'Class Observation');
  assert.strictEqual(normLive.visitationDate, '2026-11-10');
  assert(normLive.dutiesList.includes('Lead quiz sections') && !normLive.dutiesList.includes('Lab prep'));
  assert.strictEqual(normLive.strengths, 'Clear explanations and supportive office hours.');
  assert.strictEqual(normLive.concerns, 'Could tighten transitions between activities.');
  assert(normLive.taResponse.includes('Felt well supported'));
  assert.strictEqual(normLive.hasFullText, true);
  assert(normLive.pdfUrl.includes('pdf-live-1'));

  // Safe-Mode TA_Evaluations_SafeMode payload
  const safePayload = JSON.stringify({
    selectedDuties: ['Lead quiz sections', 'Grade exams'],
    overallRating: 'Meets Expectations',
    observationCompleted: true,
    observationDate: '2026-11-12',
    strengthsText: 'Reliable grading turnaround.',
    improvementsText: 'More check-in questions during review.',
    taComments: 'Thank you for the helpful observation.',
    profSignedAt: '2026-11-15T12:00:00Z',
    taSignedAt: '2026-11-16T12:00:00Z',
    timesheetUrl: 'https://docs.google.com/spreadsheets/d/ts-safe/edit',
    jobDescPdfUrl: 'https://drive.google.com/file/d/jd-safe/view'
  });
  const normSafe = eb.normalizeTaEvaluationForWorkbench_({
    Evaluation_ID: 'EVAL-SM-1',
    Source_Assignment_ID: 'A1',
    Cycle_ID: '2026-27-DRYRUN',
    Term: 'AUT26',
    Course_Code: 'BIO A 206',
    Prof_Name: 'Prof. Test',
    TA_Name: 'Bob Lee',
    TA_Email: 'bob@uw.edu',
    Status: 'COMPLETED',
    Secure_Token: 'sm-tok-1',
    Data_Payload: safePayload
  }, { isSafeMode: true, appUrl: 'https://script.google.com/app/exec' });

  assert.strictEqual(normSafe.isSafeMode, true);
  assert.strictEqual(normSafe.overallRating, 'Meets Expectations');
  assert.strictEqual(normSafe.ratingsList.length, 1);
  assert.deepStrictEqual(normSafe.dutiesList, ['Lead quiz sections', 'Grade exams']);
  assert.strictEqual(normSafe.strengths, 'Reliable grading turnaround.');
  assert.strictEqual(normSafe.concerns, 'More check-in questions during review.');
  assert.strictEqual(normSafe.taResponse, 'Thank you for the helpful observation.');
  assert.strictEqual(normSafe.hasFullText, true);
  assert(normSafe.formUrl.includes('view=ta-eval-sandbox'));

  // getWorkbenchTaEvaluations_ Safe Mode + Live Mode cycle filter + graceful error fallback
  const saved = {
    readTabObjects_: global.readTabObjects_,
    getSettings_: global.getSettings_,
    getMasterSpreadsheet_: global.getMasterSpreadsheet_,
    SpreadsheetApp: global.SpreadsheetApp
  };
  try {
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG);
    global.getMasterSpreadsheet_ = () => ({
      getSheetByName: (name) => {
        if (name !== cfg.CONFIG.TABS.TA_EVALUATIONS_SAFEMODE) return null;
        return {
          getLastRow: () => 3,
          getDataRange: () => ({
            getValues: () => [
              ['Evaluation_ID', 'Cycle_ID', 'Term', 'Course_Code', 'Prof_Name', 'TA_Name', 'TA_Email', 'Status', 'Data_Payload'],
              ['EVAL-SM-1', '2026-27-DRYRUN', 'AUT26', 'BIO A 206', 'Prof. Test', 'Bob Lee', 'bob@uw.edu', 'COMPLETED', safePayload],
              ['EVAL-SM-OTHER', '2025-26-DRYRUN', 'AUT25', 'ANTH 101', 'Prof. Old', 'Other', 'other@uw.edu', 'NOT_STARTED', '{}']
            ]
          })
        };
      }
    });
    const smBundle = eb.getWorkbenchTaEvaluations_({ Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }, true, 'https://script.google.com/app/exec', cfg.CONFIG);
    assert.strictEqual(smBundle.rows.length, 1);
    assert.strictEqual(smBundle.summary.completed, 1);
    assert.strictEqual(smBundle.summary.isSafeMode, true);
    assert(smBundle.sourceLabel.includes('TA_Evaluations_SafeMode'));

    // Live Mode cycle filter (AUT26 kept, AUT25 filtered out)
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: () => ({
          getLastRow: () => 3,
          getDataRange: () => ({
            getValues: () => [
              ['Evaluation_ID', 'Term', 'Course_Code', 'Prof_Name', 'TA_Name', 'TA_Email', 'Status', 'Data_Payload'],
              ['EVAL-L1', 'AUT26', 'ANTH 202', 'Prof. Elena Gomez', 'Alice Kim', 'alice@uw.edu', 'COMPLETED', livePayload],
              ['EVAL-L0', 'AUT25', 'ANTH 101', 'Prof. Prior', 'Prior TA', 'prior@uw.edu', 'COMPLETED', '{}']
            ]
          })
        })
      })
    };
    const liveBundle = eb.getWorkbenchTaEvaluations_({ Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }, false, 'https://script.google.com/app/exec', cfg.CONFIG);
    assert.strictEqual(liveBundle.rows.length, 1, 'Live Mode must filter external TA_Evaluations to active cycle quarters');
    assert.strictEqual(liveBundle.rows[0].evaluationId, 'EVAL-L1');
    assert.strictEqual(liveBundle.summary.completed, 1);
    assert(liveBundle.sourceLabel.includes('TA_Evaluations'));

    // Live mode graceful fallback when external spreadsheet throws
    global.SpreadsheetApp = { openById: () => { throw new Error('External sheet unavailable'); } };
    const errBundle = eb.getWorkbenchTaEvaluations_({ Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }, false, 'https://script.google.com/app/exec', cfg.CONFIG);
    assert.strictEqual(errBundle.rows.length, 0);
    assert.strictEqual(errBundle.summary.isSafeMode, false);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  // WorkbenchPage.html 6th tab TA Evaluations wiring
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  [
    'data-tab="evals"',
    'id="tabCntEvals"',
    'id="tab-evals"',
    'id="evalTallyLine"',
    'id="evalSearch"',
    'id="evalQuarterFilter"',
    'id="evalStatusFilter"',
    'id="evalsBody"',
    'class="eval-detail-row"',
    "WB_TAB_IDS.indexOf(INIT_TAB_TARGET) !== -1",
    "switchTab('evals')",
    'function buildEvalDetailHtml(ev)',
    'UW Policy 5.1'
  ].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing Wave V4 token: ' + tok);
  });

  // StudentAppService.gs exposes TA Evaluations bundle keys
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  ['taEvaluations:', 'taEvaluationsSummary:', 'taEvaluationsSourceLabel:', 'taEvalWebAppUrl:'].forEach(tok => {
    assert(stuSrc.includes(tok), 'StudentAppService.gs missing Wave V4 key: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 5. V5: Per-course bullet chart scaling (1/1, 1/2, 3/2) & zero global maxScale
// ---------------------------------------------------------------------------
test('V5: buildCourseFillBulletSvg scales independently per course (1/1 purple full, 1/2 gold 50%, 3/2 purple to tick + gold extra) with no global maxScale', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(!wbHtml.includes('const maxScale = Math.max('), 'Global maxScale across all courses must be removed');
  const fnMatch = wbHtml.match(/function\s+buildCourseFillBulletSvg\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'WorkbenchPage.html must define buildCourseFillBulletSvg');
  assert(fnMatch[0].startsWith('function buildCourseFillBulletSvg(c, scale)'), 'buildCourseFillBulletSvg must accept (c, scale) with default equal-unit scale');

  const ctx = {
    Math, Number, String,
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  };
  vm.runInNewContext(fnMatch[0], ctx);

  // Default unitStep=12, barW=10, padX=2
  // 1/1 -> 1 Husky purple unit block (width 10), target tick at x=2+12-1=13
  const full1 = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'ANTH 101', slotsNeeded: 1, filled: 1, gap: 0, eligible: 4, waitlisted: 3 });
  assert(full1.includes('viewBox="0 0 164 22"') && full1.includes('x="2" y="5" width="10" height="12" fill="#4B2E83"'), '1/1 must render 1 Husky purple unit block');
  assert(full1.includes('x="13" y="2" width="2" height="18" fill="#1F2933"'), '1/1 target tick must sit at x=13');

  // 1/2 -> 1 filled purple unit + 1 hollow gold open unit, target tick at x=2+24-1=25
  const half = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'BIO A 206', slotsNeeded: 2, filled: 1, gap: 1, eligible: 5, waitlisted: 4 });
  assert(half.includes('fill="#4B2E83"') && half.includes('fill="#FCF8EE" stroke="#85754D"'), '1/2 must render 1 purple filled unit + 1 gold hollow open unit');
  assert(half.includes('x="25" y="2" width="2" height="18" fill="#1F2933"'), '1/2 target tick must sit at x=25');

  // 3/2 -> 2 filled purple units left of tick (x=25) + 1 gold extra unit at x=2+2*12=26
  const extra = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'ANTH 202', slotsNeeded: 2, filled: 3, gap: -1, eligible: 9, waitlisted: 6 });
  assert((extra.match(/fill="#4B2E83"/g) || []).length === 2, '3/2 must draw 2 purple units left of tick');
  assert(extra.includes('x="26" y="5" width="10" height="12" fill="#85754D"'), '3/2 must draw gold extra unit block at x=26');
  assert(extra.includes('x="25" y="2" width="2" height="18" fill="#1F2933"'), '3/2 target tick must sit at x=25');
  assert(extra.includes('+1 extra') && !/\stitle="/i.test(extra) && !/<title[\s>]/i.test(extra));

  // Wave AS Part 2: the legend drops "Equal-unit scale" and says "Eligible pool" instead of "Eligible bench".
  assert(wbHtml.includes('1 block = 1 TA: Purple = Filled · Hollow gold = Open · Solid gold = Extra · Black tick = Needed · Lavender = Eligible pool.'),'Updated X7 inline legend must appear in WorkbenchPage.html');
});

// ---------------------------------------------------------------------------
// 6. V-GUARD-1: Zero "tufte" across all 22 .gs + 12 .html files & combined V8 global scope
// ---------------------------------------------------------------------------
test('V-GUARD-1: Zero "tufte" across all 22 .gs + 12 .html files and combined Apps Script V8 global scope compiles cleanly', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 .html files');

  gsFiles.concat(htmlFiles).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/tufte/i.test(src), f + ' contains banned "tufte" text');
  });

  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'ta_allocation_combined_wave_v_v8.gs' });
});

// ---------------------------------------------------------------------------
// 7. V-GUARD-2: Strict visual/a11y/zero-999px/single-tooltip/vm.Script guards across all 12 HTML pages
// ---------------------------------------------------------------------------
test('V-GUARD-2: All 12 TA HTML pages pass Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero <?= JSON.stringify, and vm.Script', () => {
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
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE V TESTS PASSED.');
