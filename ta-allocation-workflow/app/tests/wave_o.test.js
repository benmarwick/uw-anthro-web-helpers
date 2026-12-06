/**
 * Wave O Test Suite (Tasks O1-O9 + V8 Global Scope & UI Guards)
 *
 * Covers:
 *   O1: Clean sender name ("... Graduate Program Coordinator (UW Anthropology)") across
 *       Config.gs, EmailRenderer.gs, EvaluationBridge.gs (safe-mode & live), and LaunchPage.html
 *   O2 & O3: Multi-year concurrent workflows & two-year Academic Year Switcher
 *       (LaunchService.buildCycleSwitcherInfo_, StudentAppService.buildWorkbenchCycleSwitcherFallback_,
 *       WebApp.gs ?cycle= routing, independent activityState allowing multiple concurrent 'in_progress'
 *       tasks, LaunchPage.html & WorkbenchPage.html #cycleSwitcherBar + synchronized ?cycle= links)
 *   O4 & O5: Deletion of #currentStageHero ("Where We Are Now") & NOW tag; uniform crisp dark text
 *       on all End-to-End Workflow Status rows (zero #7A7F87 fade) + subtle "In progress" badge
 *   O6: Zero duplicate spinners next to buttons across all interactive HTML pages
 *   O7: Full live TA Evaluation controls (nextLiveEvaluationNumber_, composeLiveTaEvalEmail_,
 *       getLiveTaEvaluationsSummary, launchLiveTaEvaluationsFromApp, sendLiveTaEvaluationReminderFromApp,
 *       Safe-Mode/DRYRUN blocking, LaunchPage Step 6 live panel, WorkbenchPage #taEvalModal)
 *   O8: Compact 58x9 Quarterly TA Slot Fill bars (.qfill-compact) with repeated m.detail removed
 *   O9: Step 3 unfolded Call for Student TA Applications (#subCallForApps, Copy Form Link,
 *       copy-ready #callForAppsDraft announcement, Copy Announcement, #subGoLiveAppsChecklist)
 *   Guards: Combined Apps Script V8 global scope across all 21 .gs files, strict single-tooltip /
 *           Husky / sans-serif / zero 999px / zero <?= JSON.stringify( across all 11 HTML pages.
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

const em = require(path.join(appDir, 'EmailRenderer.gs'));
Object.assign(global, em);

const rk = require(path.join(appDir, 'RankingEngine.gs'));
global.normCodeKey_ = rk.normCodeKey_;

const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
global.normalizeTermForEval_ = eb.normalizeTermForEval_;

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

console.log('Running Wave O (O1-O9: Clean Sender Name, Two-Year Switcher, Concurrent Tasks, Zero Duplicate Spinners, Live TA Eval Controls, Compact Fill & Call for Apps) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. O1: Clean sender name with zero "TA Allocation" across Config, EmailRenderer, EvaluationBridge & LaunchPage
// ---------------------------------------------------------------------------
test('O1: Config, EmailRenderer, EvaluationBridge (safe & live), and LaunchPage use clean sender name without "TA Allocation"', () => {
  const expected = 'Ben Marwick, Graduate Program Coordinator (UW Anthropology)';
  assert.strictEqual(cfg.CONFIG.EMAIL_SENDER_NAME, expected);
  assert.strictEqual(em.senderDisplayName_(cfg.CONFIG), expected);
  assert.strictEqual(em.senderDisplayName_({ GPC_NAME: 'Sara Gonzalez' }), 'Sara Gonzalez, Graduate Program Coordinator (UW Anthropology)');
  assert(!em.senderDisplayName_(cfg.CONFIG).includes('TA Allocation'));

  const sampleRow = {
    Evaluation_ID: 'EVAL-1001',
    Course_Code: 'ANTH 213',
    Term: 'Autumn 2026',
    Prof_Name: 'Ben Marwick',
    Prof_Email: 'bmarwick@uw.edu',
    TA_Name: 'Carly Nguyen',
    TA_Email: 'cnguyen@uw.edu',
    Status: 'PROF_EVAL_PENDING'
  };
  const smMail = eb.composeSafeModeEvalEmail_('PROF_EVAL', sampleRow, { settings: cfg.CONFIG, formUrl: 'https://example.edu/sb' });
  assert.strictEqual(smMail.senderName, expected);
  assert(smMail.subject.includes('[TA Evaluation]') && smMail.htmlBody.includes('TA Evaluation System'));

  const liveMail = eb.composeLiveTaEvalEmail_('PROF_EVAL', sampleRow, { settings: cfg.CONFIG, token: 'tok1' });
  assert.strictEqual(liveMail.senderName, expected);
  assert(liveMail.subject.includes('[TA Evaluation]') && liveMail.htmlBody.includes('TA Evaluation System'));
  assert(!/TA Allocation/i.test(liveMail.senderName) && !/TA Allocation/i.test(liveMail.subject));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes("', Graduate Program Coordinator (UW Anthropology)'"));
  assert(!launchHtml.includes('UW Anthropology TA Allocation)'), 'LaunchPage updateSenderPreview must omit TA Allocation');
});

// ---------------------------------------------------------------------------
// 2. O2 & O3: Cycle switcher classification, ?cycle= routing, and concurrent in_progress activityState
// ---------------------------------------------------------------------------
test('O2 & O3: buildCycleSwitcherInfo_, buildWorkbenchCycleSwitcherFallback_, WebApp ?cycle= routing, and concurrent activityState', () => {
  const cycles = [
    { Cycle_ID: '2026-27-DRYRUN', Status: 'DRY_RUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
    { Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
    { Cycle_ID: '2027-28', Status: 'DRAFT', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }
  ];
  const cal = ls.computeAcademicQuarterStatus_('2026-12-04', cycles[1]);

  const sw = ls.buildCycleSwitcherInfo_(cycles, '2026-27', cal);
  assert.strictEqual(sw.selectedCycleId, '2026-27');
  assert.strictEqual(sw.currentAcademicYear.cycleId, '2026-27', 'Must prefer live 2026-27 over 2026-27-DRYRUN for Current AY');
  assert.strictEqual(sw.nextAcademicYear.cycleId, '2027-28');
  assert(sw.currentAcademicYear.label.includes('2026-27') && sw.nextAcademicYear.label.includes('2027-28'));

  const wbSw = stu.buildWorkbenchCycleSwitcherFallback_(cycles, '2027-28');
  assert.strictEqual(wbSw.selectedCycleId, '2027-28');
  assert.strictEqual(wbSw.currentAcademicYear.cycleId, '2026-27');
  assert.strictEqual(wbSw.nextAcademicYear.cycleId, '2027-28');

  // Multiple concurrent tasks can simultaneously have activityState === 'in_progress'
  const tasks = [
    { key: 'prepareCycle', stepNumber: 0, done: 4, total: 4, alert: false },
    { key: 'facultyReview', stepNumber: 1, done: 40, total: 40, pending: 0, alert: false },
    { key: 'forecastCoverage', stepNumber: 2, isPublished: true, alert: false },
    { key: 'applicationsAndFunding', stepNumber: 3, submittedCount: 5, done: 5, total: 20, alert: false },
    { key: 'rankAndSendOffers', stepNumber: 4, done: 3, acceptedCount: 3, offersOutCount: 2, total: 10, alert: false },
    { key: 'jobDescriptions', stepNumber: 5, done: 1, total: 10, alert: false },
    { key: 'evaluationsAndTimesheets', stepNumber: 6, done: 0, total: 10, alert: false }
  ];
  const activeCycleWithOpenApps = {
    Cycle_ID: '2026-27', Published_Version: 'v1.0',
    Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27',
    App_Open_Date: '2026-11-01', App_Due_Date: '2026-12-20'
  };
  const lc = ls.computeTaskLifecycleState_(tasks, activeCycleWithOpenApps, '2026-12-04', []);
  const inProgKeys = lc.tasks.filter(t => t.activityState === 'in_progress').map(t => t.key);
  assert(inProgKeys.length >= 2, 'Multiple tasks must be able to be concurrently in_progress (got: ' + inProgKeys.join(', ') + ')');
  assert(inProgKeys.includes('evaluationsAndTimesheets'), 'Step 6 evals must be in_progress during AU26 eval window');

  const webGs = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(webGs.includes('params.cycle') && webGs.includes("view === 'workbench' || view === 'launch'"), 'WebApp.gs must read optional ?cycle= for launch and workbench');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('id="cycleSwitcherBar"') && launchHtml.includes('function workbenchUrl('));
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('id="cycleSwitcherBar"') && wbHtml.includes("'?view=launch' + (ACTIVE_CYCLE_ID ? ('&cycle='"));
});

// ---------------------------------------------------------------------------
// 3. O4 & O5: Deleted #currentStageHero & NOW tag; uniform dark rows + subtle In progress badge
// ---------------------------------------------------------------------------
test('O4 & O5: LaunchPage deletes #currentStageHero and NOW tag, keeps uniform dark row text, and renders In progress badge', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!html.includes('id="currentStageHero"'), 'Must delete #currentStageHero');
  assert(!html.includes('Where We Are Now'), 'Must delete "Where We Are Now" hero copy');
  assert(!html.includes('class="tag now"'), 'Must delete NOW tag');
  assert(!html.includes('#7A7F87 !important'), 'Must remove light-grey completed row font fade');
  assert(html.includes('class="tag in-progress">In progress</span>'), 'Must render subtle In progress badge');
});

// ---------------------------------------------------------------------------
// 4. O6: Zero duplicate spinners next to buttons across all interactive HTML pages
// ---------------------------------------------------------------------------
test('O6: Spinners appear strictly inside setBtnBusy() and initial load placeholders, never duplicated in adjacent status text', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert.strictEqual((launchHtml.match(/SPIN_HTML/g) || []).length, 2, 'LaunchPage SPIN_HTML should appear only in definition + setBtnBusy');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert.strictEqual((wbHtml.match(/SPIN_HTML/g) || []).length, 2, 'WorkbenchPage SPIN_HTML should appear only in definition + setBtnBusy');

  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(!/saveIndicator['"]?\)\.innerHTML\s*=\s*[^;\n]*uw-spin/i.test(applyHtml), 'StudentApplyPage #saveIndicator must not duplicate spinner during saveForm');

  ['JobDescriptionPage.html', 'OfferConfirmPage.html', 'FacultyUpdatePage.html', 'CurationPage.html', 'AseDocPage.html', 'TaEvalSandboxPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('function setBtnBusy('), f + ' must manage button spinners via setBtnBusy');
  });
});

// ---------------------------------------------------------------------------
// 5. O7 Pure Helpers: nextLiveEvaluationNumber_, composeLiveTaEvalEmail_, summarizeLiveTaEvaluations_
// ---------------------------------------------------------------------------
test('O7 Pure Helpers: nextLiveEvaluationNumber_, composeLiveTaEvalEmail_ (3 stages), and summarizeLiveTaEvaluations_', () => {
  assert.strictEqual(eb.nextLiveEvaluationNumber_([]), 1001);
  assert.strictEqual(eb.nextLiveEvaluationNumber_(['EVAL-1001', 'EVAL-1042', { Evaluation_ID: 'EVAL-1039' }]), 1043);

  const row = {
    Evaluation_ID: 'EVAL-1043',
    Course_Code: 'ANTH 213',
    Term: 'Autumn 2026',
    Prof_Name: 'Ben Marwick',
    Prof_Email: 'bmarwick@uw.edu',
    TA_Name: 'Carly Nguyen',
    TA_Email: 'cnguyen@uw.edu',
    Status: 'PROF_EVAL_PENDING',
    Secure_Token: 'live-tok-1'
  };

  const m1 = eb.composeLiveTaEvalEmail_('PROF_EVAL', row, { settings: cfg.CONFIG, token: 'live-tok-1' });
  assert(m1.htmlBody.includes('?action=prof_eval&amp;token=live-tok-1') || m1.body.includes('?action=prof_eval&token=live-tok-1'));
  assert(m1.body.includes('Prof. Marwick') && m1.body.includes('Executive Order 28') && m1.body.includes('Policy 5.1') && m1.body.includes('Article 22'));

  const m2 = eb.composeLiveTaEvalEmail_('REMINDER', Object.assign({}, row, { Status: 'TA_RESPONSE_PENDING' }), { settings: cfg.CONFIG, token: 'live-tok-2' });
  assert(m2.body.includes('?action=ta_respond&token=live-tok-2') && m2.to === 'cnguyen@uw.edu');

  const m3 = eb.composeLiveTaEvalEmail_('REMINDER', Object.assign({}, row, { Status: 'PROF_SIGN_PENDING' }), { settings: cfg.CONFIG, token: 'live-tok-3' });
  assert(m3.body.includes('?action=prof_sign&token=live-tok-3') && m3.to === 'bmarwick@uw.edu');

  const sum = eb.summarizeLiveTaEvaluations_([
    { Evaluation_ID: 'EVAL-1001', Term: 'Autumn 2026', Course_Code: 'ANTH 213', Status: 'NOT_STARTED', Prof_Email: 'p@uw.edu', TA_Email: 't@uw.edu' },
    { Evaluation_ID: 'EVAL-1002', Term: 'Autumn 2026', Course_Code: 'ARCHY 205', Status: 'COMPLETED', Prof_Email: 'p@uw.edu', TA_Email: 't2@uw.edu', Final_PDF_Link: 'https://drive.google.com/file/d/P/view' },
    { Evaluation_ID: 'EVAL-1003', Term: 'Winter 2027', Course_Code: 'BIO A 201', Status: 'NOT_STARTED', Prof_Email: 'p@uw.edu', TA_Email: 't3@uw.edu' }
  ], 'AUT26', cfg.CONFIG.TA_EVAL_WEB_APP_URL);
  assert.strictEqual(sum.total, 2);
  assert.strictEqual(sum.byStatus.NOT_STARTED, 1);
  assert.strictEqual(sum.byStatus.COMPLETED, 1);
});

// ---------------------------------------------------------------------------
// 6. O7 E2E Simulation: launchLiveTaEvaluationsFromApp & sendLiveTaEvaluationReminderFromApp
// ---------------------------------------------------------------------------
test('O7 E2E Simulation: Live launch & reminder block in Safe Mode/DRYRUN, and in live mode assign EVAL-IDs, email, audit & sync Assignments', () => {
  const evalHeaders = ['Evaluation_ID', 'Course_Code', 'Term', 'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email', 'Status', 'Created_Date', 'Last_Action_Date', 'Reminder_Count', 'Secure_Token', 'Token_Expiry', 'Payload_Version', 'Final_PDF_Link', 'Data_Payload'];
  const evalRows = [
    ['', 'ANTH 213', 'Autumn 2026', 'Ben Marwick', 'bmarwick@uw.edu', 'Carly Nguyen', 'cnguyen@uw.edu', 'NOT_STARTED', '', '', 0, '', '', '', '', '{}'],
    ['', 'ARCHY 205', 'Autumn 2026', 'Missing Prof', '', 'Alex Kim', 'akim@uw.edu', 'NOT_STARTED', '', '', 0, '', '', '', '', '{}']
  ];
  const extAudits = [];
  const masterAudits = [];
  const sentGmail = [];
  const assignments = [
    { _rowNumber: 2, Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 213', TA_Email: 'cnguyen@uw.edu', Eval_ID: '', Eval_Status: '', Eval_Timesheet_Uploaded: '', Eval_PDF_URL: '' }
  ];

  const evalSheet = {
    getLastRow: () => 1 + evalRows.length,
    getDataRange: () => ({ getValues: () => [evalHeaders].concat(evalRows.map(r => r.slice())) }),
    getRange: (r, c) => ({
      setValue: (v) => { evalRows[r - 2][c - 1] = v; },
      setValues: (vals) => { vals.forEach((arr, idx) => { arr.forEach((v, j) => { evalRows[(r - 2) + idx][(c - 1) + j] = v; }); }); }
    })
  };
  const extAuditSheet = { appendRow: (arr) => extAudits.push(arr) };

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp,
    GmailApp: global.GmailApp,
    Utilities: global.Utilities
  };

  try {
    let uid = 1;
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27', Status: 'ACTIVE' });
    global.readTabObjects_ = (name) => (name === cfg.CONFIG.TABS.ASSIGNMENTS ? assignments : []);
    global.getTab_ = () => ({
      getRange: (r, c) => ({ setValue: (v) => { assignments[r - 2][cfg.SHEET_SCHEMAS_.Assignments[c - 1]] = v; } })
    });
    global.logAudit_ = (action, entity, id, fromVal, toVal, details) => masterAudits.push({ action, details });
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: (name) => (name === 'Audit_Log' ? extAuditSheet : evalSheet)
      }),
      flush: () => {}
    };
    global.GmailApp = {
      sendEmail: (to, subject, body, opts) => sentGmail.push({ to, subject, body, opts })
    };
    global.Utilities = { getUuid: () => 'live-uuid-' + (uid++) };

    // Blocked in Safe Mode
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'TRUE', ACTIVE_CYCLE_ID: '2026-27' });
    assert.throws(() => eb.launchLiveTaEvaluationsFromApp({ quarter: 'AUT26' }));
    assert.throws(() => eb.sendLiveTaEvaluationReminderFromApp('EVAL-1001'));

    // Blocked in DRYRUN cycle
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2026-27-DRYRUN' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27-DRYRUN', Status: 'DRY_RUN' });
    assert.throws(() => eb.launchLiveTaEvaluationsFromApp({ quarter: 'AUT26' }));
    assert.throws(() => eb.sendLiveTaEvaluationReminderFromApp('EVAL-1001'));

    // Live mode execution
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2026-27' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27', Status: 'ACTIVE' });

    const launched = eb.launchLiveTaEvaluationsFromApp({ quarter: 'AUT26' });
    assert.strictEqual(launched.ok, true);
    assert.strictEqual(launched.launched, 1, 'Must launch valid row and skip missing-email row');
    assert.strictEqual(launched.skippedCount, 1);
    assert.strictEqual(evalRows[0][0], 'EVAL-1001');
    assert.strictEqual(evalRows[0][7], 'PROF_EVAL_PENDING');
    assert.strictEqual(evalRows[0][11], 'live-uuid-1');
    assert.strictEqual(sentGmail.length, 1);
    assert.strictEqual(sentGmail[0].to, 'bmarwick@uw.edu');
    assert(sentGmail[0].body.includes('?action=prof_eval&token=live-uuid-1'));
    assert.strictEqual(assignments[0].Eval_ID, 'EVAL-1001', 'Must sync Eval_ID back to Assignments immediately');
    assert.strictEqual(assignments[0].Eval_Status, 'PROF_EVAL_PENDING');
    assert(extAudits.length >= 1, 'Must log LAUNCH to external TA_Evaluations Audit_Log');
    assert(masterAudits.some(a => a.action === 'LAUNCH_LIVE_TA_EVALUATIONS'));

    // Send live reminder
    const rem = eb.sendLiveTaEvaluationReminderFromApp('EVAL-1001');
    assert.strictEqual(rem.ok, true);
    assert.strictEqual(rem.recipient, 'bmarwick@uw.edu');
    assert.strictEqual(rem.reminderCount, 1);
    assert.strictEqual(evalRows[0][10], 1);
    assert.strictEqual(sentGmail.length, 2);
    assert(masterAudits.some(a => a.action === 'SEND_LIVE_TA_EVAL_REMINDER'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 7. O7 UI Wiring: LaunchPage Step 6 live panel & WorkbenchPage #taEvalModal
// ---------------------------------------------------------------------------
test('O7 UI Wiring: LaunchPage Step 6 and WorkbenchPage #taEvalModal wire live push, launch, sync, and reminder controls', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  ['launchLiveTaEvaluationsFromApp', 'sendLiveTaEvaluationReminderFromApp', 'syncTaEvaluationsBack', 'liveTaEvaluations'].forEach(tok => {
    assert(launchHtml.includes(tok), 'LaunchPage.html missing O7 token: ' + tok);
  });

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  ['id="taEvalModal"', 'launchLiveTaEvaluationsFromApp', 'sendLiveTaEvaluationReminderFromApp', 'syncTaEvaluationsBack', 'pushQuarterToTaEvaluationsSafeMode'].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing O7 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 8. O8: Compact 58x9 Quarterly TA Slot Fill bars & removed repeated bottom detail text
// ---------------------------------------------------------------------------
test('O8: LaunchService renders compact 58x9 quarterFill bullet bars and LaunchPage uses .qfill-compact without repeated detail line', () => {
  const lsSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(/width:\s*58,\s*height:\s*9/.test(lsSrc), 'LaunchService quarterFill bullet bars must be 58x9');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('.qfill-compact') && launchHtml.includes('class="qfill-compact"'));
  assert(launchHtml.includes("m.key === 'quarterFill'"), 'LaunchPage must omit repeated m.detail on quarterFill monitor card');
});

// ---------------------------------------------------------------------------
// 9. O9: Step 3 unfolded Call for Student TA Applications card & Go-Live Checklist
// ---------------------------------------------------------------------------
test('O9: LaunchPage Step 3 renders #subCallForApps with ?view=apply link, copyable #callForAppsDraft announcement, and #subGoLiveAppsChecklist', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  [
    'function buildStep3ToolsHtml(',
    'id="subCallForApps"',
    'copyCallForAppsLink()',
    'id="callForAppsDraft"',
    'copyCallForAppsEmail()',
    'id="subGoLiveAppsChecklist"',
    '?view=apply',
    '?view=ase-doc'
  ].forEach(tok => assert(html.includes(tok), 'LaunchPage.html missing O9 token: ' + tok));
});

// ---------------------------------------------------------------------------
// 10. O-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('O-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 11. O-GUARD-2: Strict single-tooltip, Husky palette, sans-serif, zero 999px pills, zero <?= JSON.stringify(, vm.Script across all 11 HTML pages
// ---------------------------------------------------------------------------
test('O-GUARD-2: All 11 HTML pages pass single-tooltip, Husky palette, zero 999px pills, zero <?= JSON.stringify ?>, and vm.Script compile', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 13, 'Expected 13 HTML pages');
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
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE O TESTS PASSED.');
