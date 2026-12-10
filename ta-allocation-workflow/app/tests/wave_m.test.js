/**
 * Wave M Test Suite (Tasks M1-M3 + V8 Global Scope Guard)
 *
 * Covers:
 *   M1: EmailRenderer.renderTaAllocEmail_() optional senderName & systemLabel overrides
 *       (preserving existing TA Allocation defaults) + EvaluationBridge.composeSafeModeEvalEmail_()
 *       across all 5 stages (PROF_EVAL, TA_RESPONSE, PROF_SIGN, COMPLETED, REMINDER) using
 *       '[TA Evaluation]', 'UW Anthropology TA Evaluation', 'TA Evaluation System', and ZERO
 *       occurrences of 'TA Allocation' anywhere in subject, senderName, body, or htmlBody.
 *   M2: composeSafeModeEvalEmail_('TA_RESPONSE', ...) omits 'Your private weekly timesheet link on file'
 *       and 'Open Weekly TA Timesheet' even when timesheetUrl is provided.
 *   M3: pushQuarterToTaEvaluations() strictly isolates to active Cycle_ID (zero dry-run leakage),
 *       returns diagnostic counts (missingEmailCount, missingEmailCourses, proposedNotActiveCount),
 *       and remains blocked in Safe Mode / -DRYRUN; checkTaEvaluationGoLiveReadiness_() reports
 *       blockers, warnings, and counts accurately for blocked and ready states.
 *   Guard: Combined Apps Script V8 global scope check across all 21 .gs files.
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
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const em = require(path.join(appDir, 'EmailRenderer.gs'));
Object.assign(global, em);

const rk = require(path.join(appDir, 'RankingEngine.gs'));
global.normCodeKey_ = rk.normCodeKey_;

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

console.log('Running Wave M (M1-M3: TA Evaluation Email Branding, Timesheet Link Removal, Live Push Cycle Isolation & Go-Live Readiness) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. M1: EmailRenderer preserves existing TA Allocation defaults and applies optional overrides
// ---------------------------------------------------------------------------
test('M1: renderTaAllocEmail_ preserves TA Allocation defaults when overrides omitted and applies opts.senderName & opts.systemLabel', () => {
  const defMail = em.renderTaAllocEmail_({
    settings: cfg.CONFIG,
    greeting: 'Dear Carly,',
    before: [em.epara_(em.et_('Default allocation email body.'))],
    referenceId: 'ASG-1'
  });
  assert.strictEqual(defMail.senderName, 'Ben Marwick, Graduate Program Coordinator (UW Anthropology)', 'Wave O1 default senderName omits TA Allocation');
  assert(defMail.htmlBody.includes('TA Allocation &amp; Academic Student Employee (ASE) Policy System'), 'Default HTML footer must expand ASE in TA Allocation & Academic Student Employee (ASE) Policy System');
  assert(defMail.body.includes('TA Allocation & Academic Student Employee (ASE) Policy System'), 'Default text footer must expand ASE in TA Allocation & Academic Student Employee (ASE) Policy System');

  const customMail = em.renderTaAllocEmail_({
    settings: cfg.CONFIG,
    greeting: 'Dear Prof. Marwick,',
    before: [em.epara_(em.et_('Evaluation email body.'))],
    senderName: 'Ben Marwick, Graduate Program Coordinator (UW Anthropology TA Evaluation)',
    systemLabel: 'TA Evaluation System',
    referenceId: 'SAFE-EVAL-1'
  });
  assert.strictEqual(customMail.senderName, 'Ben Marwick, Graduate Program Coordinator (UW Anthropology TA Evaluation)');
  assert(customMail.htmlBody.includes('TA Evaluation System'), 'HTML footer must render custom systemLabel');
  assert(customMail.body.includes('TA Evaluation System'), 'Text footer must render custom systemLabel');
  assert(!/TA Allocation/i.test(customMail.senderName));
  assert(!/TA Allocation/i.test(customMail.htmlBody));
  assert(!/TA Allocation/i.test(customMail.body));
});

// ---------------------------------------------------------------------------
// 2. M1: All 5 Safe-Mode TA Eval email stages say "TA Evaluation" and NEVER "TA Allocation"
// ---------------------------------------------------------------------------
test('M1: composeSafeModeEvalEmail_ uses TA Evaluation branding with zero "TA Allocation" across all 5 stages', () => {
  const baseRow = {
    Evaluation_ID: 'SAFE-EVAL-7',
    Course_Code: 'ANTH 213',
    Term: 'AUT2026',
    Prof_Name: 'Ben Marwick',
    Prof_Email: 'bmarwick@uw.edu',
    TA_Name: 'Carly Nguyen',
    TA_Email: 'cnguyen@uw.edu',
    Status: 'PROF_EVAL_PENDING',
    Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TEST/edit',
    Final_PDF_Link: 'https://drive.google.com/file/d/PDF7/view'
  };

  ['PROF_EVAL', 'TA_RESPONSE', 'PROF_SIGN', 'COMPLETED', 'REMINDER'].forEach(stage => {
    const mail = eb.composeSafeModeEvalEmail_(stage, baseRow, {
      settings: cfg.CONFIG,
      formUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=ta-eval-sandbox&token=tok7',
      pdfUrl: baseRow.Final_PDF_Link,
      timesheetUrl: baseRow.Timesheet_URL
    });
    assert(mail.subject.includes('[TA Evaluation]'), stage + ' subject must include [TA Evaluation]');
    assert.strictEqual(mail.senderName, 'Ben Marwick, Graduate Program Coordinator (UW Anthropology)', stage + ' senderName must match Wave O1 clean format');
    assert(mail.htmlBody.includes('TA Evaluation System'), stage + ' htmlBody footer must include TA Evaluation System');
    assert(mail.body.includes('TA Evaluation System'), stage + ' body footer must include TA Evaluation System');
    assert(!/TA Allocation/i.test(mail.subject), stage + ' subject must contain zero TA Allocation');
    assert(!/TA Allocation/i.test(mail.senderName), stage + ' senderName must contain zero TA Allocation');
    assert(!/TA Allocation/i.test(mail.body), stage + ' body must contain zero TA Allocation');
    assert(!/TA Allocation/i.test(mail.htmlBody), stage + ' htmlBody must contain zero TA Allocation');
  });
});

// ---------------------------------------------------------------------------
// 3. M2: TA_RESPONSE email omits private weekly timesheet link line even when timesheetUrl is provided
// ---------------------------------------------------------------------------
test('M2: composeSafeModeEvalEmail_(TA_RESPONSE) omits timesheet link line even when timesheetUrl is passed', () => {
  const mail = eb.composeSafeModeEvalEmail_(
    'TA_RESPONSE',
    {
      Evaluation_ID: 'SAFE-EVAL-9',
      Course_Code: 'ARCHY 205',
      Term: 'AUT2026',
      Prof_Name: 'Sara Gonzalez',
      TA_Name: 'Alex Kim',
      Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TEST/edit'
    },
    {
      settings: cfg.CONFIG,
      formUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=ta-eval-sandbox&token=tok9',
      timesheetUrl: 'https://docs.google.com/spreadsheets/d/TEST/edit'
    }
  );
  assert(!mail.body.includes('Your private weekly timesheet link on file'), 'Plain text must omit timesheet link sentence');
  assert(!mail.htmlBody.includes('Your private weekly timesheet link on file'), 'HTML must omit timesheet link sentence');
  assert(!mail.body.includes('Open Weekly TA Timesheet'), 'Plain text must omit Open Weekly TA Timesheet link');
  assert(!mail.htmlBody.includes('Open Weekly TA Timesheet'), 'HTML must omit Open Weekly TA Timesheet link');
  assert(!mail.body.includes('spreadsheets/d/TEST/edit'), 'Plain text must not leak timesheet URL');
  assert(!mail.htmlBody.includes('spreadsheets/d/TEST/edit'), 'HTML must not leak timesheet URL');
});

// ---------------------------------------------------------------------------
// 4. M3: Live pushQuarterToTaEvaluations isolates strictly to active Cycle_ID and reports diagnostics
// ---------------------------------------------------------------------------
test('M3: pushQuarterToTaEvaluations isolates to active Cycle_ID, skips dry-run rows, and reports missing-email & proposed counts', () => {
  const evalHeaders = ['Evaluation_ID', 'Course_Code', 'Term', 'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email', 'Status', 'Created_Date', 'Payload_Version', 'Data_Payload'];
  const pushedEvalRows = [];
  const assignments = [
    // Active live cycle, ready to push
    {
      _rowNumber: 2, Assignment_ID: 'ASG-LIVE-1', Cycle_ID: '2027-28', Quarter: 'AUT27',
      Course_Code: 'ANTH 213', Instructor_Name: 'Ben Marwick', Instructor_Email: 'bmarwick@uw.edu',
      TA_Name: 'Carly Nguyen', TA_Email: 'cnguyen@uw.edu', Assignment_Status: 'ACTIVE',
      Job_Desc_PDF_URL: 'https://drive.google.com/file/d/JD1/view', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TS1/edit'
    },
    // Active live cycle, missing instructor email -> missingEmailCount++
    {
      _rowNumber: 3, Assignment_ID: 'ASG-LIVE-2', Cycle_ID: '2027-28', Quarter: 'AUT27',
      Course_Code: 'ARCHY 205', Instructor_Name: 'TBD', Instructor_Email: '',
      TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu', Assignment_Status: 'ACCEPTED'
    },
    // Active live cycle, still PROPOSED -> proposedNotActiveCount++
    {
      _rowNumber: 4, Assignment_ID: 'ASG-LIVE-3', Cycle_ID: '2027-28', Quarter: 'AUT27',
      Course_Code: 'BIO A 201', Instructor_Name: 'Melanie Martin', Instructor_Email: 'martinm7@uw.edu',
      TA_Name: 'Sam Lee', TA_Email: 'slee@uw.edu', Assignment_Status: 'PROPOSED'
    },
    // DIFFERENT cycle (dry-run row with same term) -> MUST NOT BE PUSHED OR COUNTED!
    {
      _rowNumber: 5, Assignment_ID: 'ASG-DRY-LEAK', Cycle_ID: '2027-28-DRYRUN', Quarter: 'AUT27',
      Course_Code: 'ANTH 999', Instructor_Name: 'Leak Prof', Instructor_Email: 'leak@uw.edu',
      TA_Name: 'Leak TA', TA_Email: 'leakta@uw.edu', Assignment_Status: 'ACTIVE'
    }
  ];

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp
  };

  try {
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2027-28' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2027-28', Status: 'ACTIVE', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' });
    global.readTabObjects_ = (name) => (name === cfg.CONFIG.TABS.ASSIGNMENTS ? assignments : []);
    global.getTab_ = () => ({
      getRange: (r, c) => ({ setValue: (v) => { assignments[r - 2][cfg.SHEET_SCHEMAS_.Assignments[c - 1]] = v; } })
    });
    global.logAudit_ = () => {};
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: () => ({
          getDataRange: () => ({ getValues: () => [evalHeaders] }),
          appendRow: (arr) => pushedEvalRows.push(arr)
        })
      }),
      flush: () => {}
    };

    const res = eb.pushQuarterToTaEvaluations('AUT27');
    assert.strictEqual(res.term, 'Autumn 2027');
    assert.strictEqual(res.cycleId, '2027-28');
    assert.strictEqual(res.pushed, 1, 'Must push ONLY active-cycle eligible row (excluding dry-run leak)');
    assert.strictEqual(res.skipped, 0);
    assert.strictEqual(res.missingEmailCount, 1);
    assert.deepStrictEqual(res.missingEmailCourses, ['ARCHY 205']);
    assert.strictEqual(res.proposedNotActiveCount, 1);
    assert.strictEqual(pushedEvalRows.length, 1);
    assert.strictEqual(pushedEvalRows[0][1], 'ANTH 213');

    // Verify Safe Mode / DRYRUN still throws
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'TRUE', ACTIVE_CYCLE_ID: '2027-28' });
    assert.throws(() => eb.pushQuarterToTaEvaluations('AUT27'));

    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2026-27-DRYRUN' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27-DRYRUN', Status: 'DRY_RUN' });
    assert.throws(() => eb.pushQuarterToTaEvaluations('AUT26'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 5. M3: checkTaEvaluationGoLiveReadiness_ reports blockers, warnings & counts accurately
// ---------------------------------------------------------------------------
test('M3: checkTaEvaluationGoLiveReadiness_ reports exact blockers/warnings when blocked and ready:true when clean', () => {
  // Blocked state: DRY_RUN + Safe Mode + PROPOSED + missing email + leftover NOT_STARTED in live eval + reminders disabled
  const blocked = eb.checkTaEvaluationGoLiveReadiness_(
    { Cycle_ID: '2026-27-DRYRUN', Status: 'DRY_RUN' },
    { SAFE_MODE_EMAIL_ONLY: 'TRUE', TA_EVAL_SPREADSHEET_ID: 'EVAL_ID', TIMESHEET_REMINDER_ENABLED: 'FALSE' },
    [
      { Cycle_ID: '2026-27-DRYRUN', Quarter: 'AUT26', Course_Code: 'ANTH 213', Assignment_Status: 'PROPOSED', TA_Email: 'a@uw.edu', Instructor_Email: 'p@uw.edu' },
      { Cycle_ID: '2026-27-DRYRUN', Quarter: 'AUT26', Course_Code: 'ARCHY 205', Assignment_Status: 'ACTIVE', TA_Email: 'b@uw.edu', Instructor_Email: '' }
    ],
    [
      { Term: 'Autumn 2026', Course_Code: 'ANTH 101', TA_Email: 'old@uw.edu', Status: 'NOT_STARTED' }
    ],
    'AUT26'
  );
  assert.strictEqual(blocked.ready, false);
  assert.strictEqual(blocked.counts.safeModeActive, true);
  assert.strictEqual(blocked.counts.isDryRunCycle, true);
  assert.strictEqual(blocked.counts.proposedCount, 1);
  assert.strictEqual(blocked.counts.missingEmailCount, 1);
  assert.strictEqual(blocked.counts.alreadyInLiveEval, 1);
  assert.strictEqual(blocked.counts.liveNotStartedCount, 1);
  assert.strictEqual(blocked.counts.weeklyRemindersEnabled, false);
  assert(blocked.blockers.some(b => b.includes('Safe Mode is on, or this is a test academic year')));
  assert(blocked.blockers.some(b => b.includes('is a test academic year. Switch to a live academic year before pushing.')));
  assert(blocked.warnings.some(w => w.includes('are still proposed, ready to send or waiting on a change')));
  assert(blocked.warnings.some(w => w.includes('are missing the TA or instructor email address')));
  assert(blocked.warnings.some(w => w.includes('Weekly TA timesheet reminders are turned off.')));

  // Ready state: live cycle, Safe Mode OFF, eligible ACCEPTED/ACTIVE rows with both emails, reminders ON
  const ready = eb.checkTaEvaluationGoLiveReadiness_(
    { Cycle_ID: '2027-28', Status: 'ACTIVE' },
    { SAFE_MODE_EMAIL_ONLY: 'FALSE', TA_EVAL_SPREADSHEET_ID: 'EVAL_ID', TIMESHEET_REMINDER_ENABLED: 'TRUE' },
    [
      { Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 213', Assignment_Status: 'ACTIVE', TA_Email: 'a@uw.edu', Instructor_Email: 'p@uw.edu' },
      { Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ARCHY 205', Assignment_Status: 'ACCEPTED', TA_Email: 'b@uw.edu', Instructor_Email: 'q@uw.edu' }
    ],
    [],
    'AUT27'
  );
  assert.strictEqual(ready.ready, true);
  assert.strictEqual(ready.blockers.length, 0);
  assert.strictEqual(ready.warnings.length, 0);
  assert.strictEqual(ready.counts.totalInQuarter, 2);
  assert.strictEqual(ready.counts.readyToPush, 2);
  assert.strictEqual(ready.counts.safeModeActive, false);
  assert.strictEqual(ready.counts.isDryRunCycle, false);
  assert.strictEqual(ready.counts.weeklyRemindersEnabled, true);
});

// ---------------------------------------------------------------------------
// 6. M-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('M-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

console.log('\nALL ' + passed + ' WAVE M TESTS PASSED.');
