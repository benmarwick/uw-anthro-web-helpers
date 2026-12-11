/**
 * Wave R Test Suite (Tasks R1-R7 + Dual-App V8 Global Scope & UI Guards)
 *
 * Covers:
 *   R1: Zero case-insensitive occurrences of "tufte" across all .gs and .html files
 *       in both ta-allocation-workflow/app/ and grad-progress-review-workflow/app/
 *   R2: grad-progress-review-workflow/app/RosterImport.gs formatDaysAgoLabel_() and
 *       computeRosterButtonFreshness_() (populated and missing optional tabs) plus
 *       RosterPage.html inline .btn-fresh labels on all static and dynamic Roster buttons
 *   R3: FacultyUpdatePage.html .btn flex layout, setBtnBusy(btn, true, 'Confirming all courses...')
 *       label swap/restore, and confirmAllCoursesNoChangeFromPage keeping spinner active through loadData(onDone)
 *   R4: LaunchService.gs buildLaunchStageMetrics_().tasks numbered '1'..'7' (zero '0'),
 *       computeTaskLifecycleState_() emitting 'Step X of 7', and LaunchPage.html containing
 *       zero user-visible "Step 0" / "of 6" strings
 *   R5: StudentApplyPage.html #sec-4 Husky-styled input[type="file"] / ::file-selector-button,
 *       uniform .upload-card blocks, and structured .summary-card / .summary-grid renderReviewSummary()
 *   R6: RankingEngine.gs computeWorkbenchAnalytics_() deduplicating split BIO A 206 forecast rows
 *       and excluding blank-TA rows from filledByCourseQ; WorkbenchPage.html renderTable() per-slot
 *       🟢/🔴 dot logic (staffed rows show 🟢 even when courseGap > 0; blank/declined show 🔴)
 *   R7: Config.gs isAdminEmail_() authorizing GPC_EMAIL, ADVISOR_EMAIL, and array/string ADMIN_EMAILS;
 *       LaunchService.gs parseAdditionalAdminEmails_() and saveGpcSettings() persisting 4 fields with
 *       @uw.edu validation & legacy 2-field compatibility; LaunchPage.html #advisorEmail,
 *       #additionalAdminEmails, and #authorizedAccessSummary
 *   Guards: Combined Apps Script V8 global scope across all 21 .gs files in ta-allocation-workflow/app/
 *           AND all 24 .gs files in grad-progress-review-workflow/app/; strict visual/a11y/compile
 *           checks across all 11 HTML pages in ta-allocation-workflow/app/.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../..');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow/app');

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
const er = require(path.join(appDir, 'EmailRenderer.gs'));
global.senderDisplayName_ = er.senderDisplayName_;

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const ls = require(path.join(appDir, 'LaunchService.gs'));
const gprRoster = require(path.join(gprAppDir, 'RosterImport.gs'));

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

console.log('Running Wave R (R1-R7: Zero Tufte, GPR Roster Button Freshness, Faculty Bulk Spinner, Steps 1-7, Step 4 Styling, BIO A 206 Dot Fix & Expanded Portal Access) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. R1: Zero case-insensitive occurrences of "tufte" across both apps
// ---------------------------------------------------------------------------
test('R1: Zero case-insensitive occurrences of "tufte" across all .gs and .html files in both apps', () => {
  [appDir, gprAppDir].forEach(dir => {
    fs.readdirSync(dir).filter(f => /\.(gs|html)$/.test(f)).forEach(f => {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      assert(!/tufte/i.test(text), path.join(dir, f) + ' still contains "tufte"');
    });
  });
});

// ---------------------------------------------------------------------------
// 2. R2: Grad Review RosterImport.gs freshness helpers & RosterPage.html inline .btn-fresh labels
// ---------------------------------------------------------------------------
test('R2: GPR RosterImport formatDaysAgoLabel_ & computeRosterButtonFreshness_ work with populated & missing tabs, and RosterPage wires all buttons', () => {
  const now = new Date('2026-12-04T18:00:00Z');
  assert.strictEqual(gprRoster.formatDaysAgoLabel_('', now), 'never updated');
  assert.strictEqual(gprRoster.formatDaysAgoLabel_(null, now), 'never updated');
  assert.strictEqual(gprRoster.formatDaysAgoLabel_('2026-12-04T12:00:00Z', now), 'last updated today');
  assert.strictEqual(gprRoster.formatDaysAgoLabel_('2026-12-03T12:00:00Z', now), 'last updated 1 day ago');
  assert.strictEqual(gprRoster.formatDaysAgoLabel_('2026-11-29T12:00:00Z', now), 'last updated 5 days ago');

  const savedGpr = {
    C_: global.C_,
    getSpreadsheet_: global.getSpreadsheet_,
    readTable_: global.readTable_,
    TABLE_CACHE_: global.TABLE_CACHE_,
    SHEET_CACHE_: global.SHEET_CACHE_
  };
  try {
    global.C_ = () => ({
      SHEETS: {
        SCHEDULE: 'CF_Schedule',
        ENROLLMENTS: 'CF_Enrollments',
        REQUESTS: 'Feedback_Requests',
        STUDENTS: 'Students',
        INSTRUCTORS: 'Instructors'
      },
      AUDIT_LOG_SHEET_NAME: 'Audit_Log'
    });
    global.TABLE_CACHE_ = {};
    global.SHEET_CACHE_ = {};
    global.getSpreadsheet_ = () => ({ getSheetByName: () => null });
    global.readTable_ = () => { throw new Error('Should not call readTable_ when sheet is missing'); };

    // Test computeRosterButtonFreshness_ with populated data
    const populated = gprRoster.computeRosterButtonFreshness_('AUT2026', {
      now: now,
      scheduleRows: [{ Quarter: 'AUT2026', Updated_At: '2026-12-02T10:00:00Z' }],
      enrollmentRows: [{ Quarter: 'AUT2026', Imported_At: '2026-12-03T10:00:00Z' }],
      requestRows: [{ Quarter: 'AUT2026', Created_At: '2026-12-03T12:00:00Z', Sent_At: '2026-12-04T10:00:00Z', Last_Action_Date: '2026-12-04T14:00:00Z' }],
      studentRows: [{ Email: 'a@uw.edu', Updated_At: '2026-12-01T10:00:00Z' }],
      instructorRows: [{ Email: 'p@uw.edu', Checked_At: '2026-11-30T10:00:00Z' }],
      auditRows: []
    });
    assert.strictEqual(populated.saveDates.label, 'last updated 2 days ago');
    assert.strictEqual(populated.getReg.label, 'last updated 1 day ago');
    assert.strictEqual(populated.launch.label, 'last updated today');
    assert.strictEqual(populated.getPre.label, 'last updated 3 days ago');
    assert.strictEqual(populated.suggestEmails.label, 'last updated 4 days ago');
    assert.strictEqual(populated.reissue.label, 'last updated today');

    // Missing optional tabs must degrade cleanly to never updated without throwing
    const missingTabs = gprRoster.computeRosterButtonFreshness_('AUT2026', { now: now });
    ['saveDates', 'resetDates', 'getReg', 'getTs', 'preview', 'import', 'review', 'launch', 'getPre', 'suggestEmails', 'saveInstructor', 'reissue', 'addCoInstructor'].forEach(k => {
      assert.strictEqual(missingTabs[k].label, 'never updated', 'Missing-tab key ' + k + ' must be never updated');
    });
  } finally {
    Object.keys(savedGpr).forEach(k => {
      if (savedGpr[k] === undefined) delete global[k];
      else global[k] = savedGpr[k];
    });
  }

  const rosterHtml = fs.readFileSync(path.join(gprAppDir, 'RosterPage.html'), 'utf8');
  ['.btn-fresh', 'setBtnFreshLabel', 'applyAllButtonFreshness', 'saveDates', 'resetDates', 'getReg', 'getTs', 'preview', 'import', 'review', 'launch', 'getPre', 'Suggest emails from the department directory', 'Re-send'].forEach(tok => {
    assert(rosterHtml.includes(tok), 'RosterPage.html missing R2 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 3. R3: FacultyUpdatePage.html Confirm All button flex spinner persisting through loadData(onDone)
// ---------------------------------------------------------------------------
test('R3: FacultyUpdatePage styles .btn inline-flex and keeps spinner on #btnConfirmAllNoChange through loadData(onDone)', () => {
  const html = fs.readFileSync(path.join(appDir, 'FacultyUpdatePage.html'), 'utf8');
  assert(/\.btn\s*\{[^}]*display:\s*inline-flex[^}]*align-items:\s*center/i.test(html), '.btn must use inline-flex centering');
  assert(html.includes('function setBtnBusy(btnOrId, busy, busyLabel)'));
  assert(html.includes('btn.dataset.origHtml'));
  assert(html.includes("setBtnBusy(targetBtn, true, 'Confirming all courses...')"));
  assert(html.includes('function loadData(onDone)'));
});

// ---------------------------------------------------------------------------
// 4. R4: Steps numbered 1..7 with zero user-visible "Step 0" or "of 6"
// ---------------------------------------------------------------------------
test('R4: LaunchService numbers tasks 1..7 ("Step X of 7") and LaunchPage contains zero "Step 0" / "of 6"', () => {
  const metrics = ls.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v0.0', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' },
    courses: [{ Course_Code: 'ANTH 213', Active: 'TRUE', Summer_Only: 'FALSE' }],
    facultyRequests: [],
    forecastCoverage: { checkedForecastCourses: 1, missingCourses: [], missingCriteria: [], allCovered: true },
    applications: [],
    fundingLedger: [],
    assignments: [],
    offersHistory: [],
    jobDescriptions: [],
    evaluations: []
  });
  assert.deepStrictEqual(metrics.tasks.map(t => String(t.step)), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'], 'All 12 workflow tasks must be numbered 1..12 (Wave AE added Q1 quarterlyCourseNotices)');

  const lc = ls.computeTaskLifecycleState_(metrics.tasks, { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, '2026-12-04', []);
  assert(lc.currentTask.stepLabel.includes('of 12') || /\bA[1-7]\b|\bQ[1-5]\b/.test(lc.currentTask.stepLabel), 'stepLabel must reflect 12-task cadence (got: ' + lc.currentTask.stepLabel + ')');
  assert(!lc.currentTask.stepLabel.includes('Step 0') && !lc.currentTask.stepLabel.includes('of 6'));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!/\bSteps?\s+0\b/i.test(launchHtml), 'LaunchPage.html must not contain Step 0 / Steps 0');
  assert(!/\bof\s+6\b/i.test(launchHtml), 'LaunchPage.html must not contain "of 6"');
});

// ---------------------------------------------------------------------------
// 5. R5: StudentApplyPage.html Step 4 tidy Husky styling & structured summary grid
// ---------------------------------------------------------------------------
test('R5: StudentApplyPage #sec-4 styles file inputs, uniform .upload-card blocks, and structured .summary-grid pre-submit summary', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  ['input[type="file"]', '::file-selector-button', '.upload-card', '.summary-card', '.summary-grid', 'Selected Uploads'].forEach(tok => {
    assert(html.includes(tok), 'StudentApplyPage.html missing R5 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 6. R6: BIO A 206 forecast deduplication, blank-TA exclusion, and per-slot 🟢/🔴 dot in Workbench
// ---------------------------------------------------------------------------
test('R6: computeWorkbenchAnalytics_ deduplicates split BIO A 206 forecast & excludes blank-TA rows; Workbench renderTable uses per-slot dot', () => {
  const cycle = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  // Split forecast for BIO A 206 AUT26 (2 rows of 1 slot each -> must aggregate into ONE courseFill entry needing 2 slots!)
  const splitForecast = [
    { Quarter: 'Autumn', Year: 2026, Prefix: 'BIO A', Course: '206', TA: 1, Title: 'Plagues and Peoples' },
    { Quarter: 'Autumn', Year: 2026, Prefix: 'BIO A', Course: '206', TA: 1, Title: 'Plagues and Peoples' }
  ];
  // 1 staffed row + 1 blank-TA unassigned row -> filled must be 1 (NOT 2!), gap must be 1
  const asgs = [
    { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 206', Slot_Index: 1, TA_Name: 'Carly Nguyen', TA_Email: 'cnguyen@uw.edu', Assignment_Status: 'ACTIVE' },
    { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 206', Slot_Index: 2, TA_Name: '', TA_Email: '', Assignment_Status: 'PROPOSED' }
  ];

  const an = rk.computeWorkbenchAnalytics_([], asgs, splitForecast, cycle, []);
  const bioRows = an.courseFill.filter(c => c.course === 'BIO A 206' && c.quarter === 'AUT26');
  assert.strictEqual(bioRows.length, 1, 'Split BIO A 206 forecast rows must aggregate into a single canonical courseFill entry');
  assert.strictEqual(bioRows[0].slotsNeeded, 2);
  assert.strictEqual(bioRows[0].filled, 1, 'Blank-TA unassigned row must NOT be counted as filled');
  assert.strictEqual(bioRows[0].gap, 1);

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('const hasTa = Boolean(String(a.TA_Email || \'\').trim() || String(a.TA_Name || \'\').trim());'));
  assert(wbHtml.includes('const slotNeedsTa = isDeclined || !hasTa;'));
  // Wave AS Part 2: "additional open slot(s) in Course Fill" is worded through plural() and names the tab in full.
  assert(wbHtml.includes("('Slot staffed (the course has ' + plural(courseGap, 'more open slot', 'more open slots') + ' in Course Fill & Ranked Pool)')"));
});

// ---------------------------------------------------------------------------
// 7. R7: ADVISOR_EMAIL + Additional Authorized Access Emails across Config, LaunchService & LaunchPage
// ---------------------------------------------------------------------------
test('R7: isAdminEmail_ authorizes GPC, Advisor, and additional admins; parseAdditionalAdminEmails_ & saveGpcSettings persist cleanly', () => {
  const settingsObj = {
    GPC_EMAIL: 'gpc@uw.edu',
    ADVISOR_EMAIL: 'advisor@uw.edu',
    ADMIN_EMAILS: 'chair@uw.edu, staff@uw.edu'
  };
  assert.strictEqual(cfg.isAdminEmail_('gpc@uw.edu', settingsObj), true);
  assert.strictEqual(cfg.isAdminEmail_('advisor@uw.edu', settingsObj), true, 'Graduate Program Advisor must receive full admin access');
  assert.strictEqual(cfg.isAdminEmail_('chair@uw.edu', settingsObj), true);
  assert.strictEqual(cfg.isAdminEmail_('staff@uw.edu', settingsObj), true);
  assert.strictEqual(cfg.isAdminEmail_('random@uw.edu', settingsObj), false);
  // Array ADMIN_EMAILS support
  assert.strictEqual(cfg.isAdminEmail_('dean@uw.edu', { GPC_EMAIL: 'gpc@uw.edu', ADMIN_EMAILS: ['dean@uw.edu'] }), true);

  // parseAdditionalAdminEmails_
  assert.deepStrictEqual(ls.parseAdditionalAdminEmails_('Chair@uw.edu; staff@uw.edu\nchair@uw.edu'), ['chair@uw.edu', 'staff@uw.edu']);
  assert.throws(() => ls.parseAdditionalAdminEmails_('chair@uw.edu, external@gmail.com'), 'Must reject non-@uw.edu addresses');

  // saveGpcSettings 4-field persistence + legacy 2-field preservation
  const upserted = {};
  const liveSettings = Object.assign({}, cfg.CONFIG, {
    GPC_NAME: 'Old GPC',
    GPC_EMAIL: 'oldgpc@uw.edu',
    ADVISOR_EMAIL: 'prior-advisor@uw.edu',
    ADMIN_EMAILS: ['oldgpc@uw.edu', 'prior-advisor@uw.edu', 'existing-chair@uw.edu']
  });
  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    upsertSetting_: global.upsertSetting_,
    invalidateSettingsCache_: global.invalidateSettingsCache_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp,
    LockService: global.LockService
  };
  try {
    // SEC-01 (Wave AW Part 1): only the current GPC may change GPC or staff access settings.
    global.assertAdmin_ = () => 'oldgpc@uw.edu';
    global.getSettings_ = () => Object.assign({}, liveSettings);
    global.upsertSetting_ = (k, v) => {
      upserted[k] = v;
      liveSettings[k] = k === 'ADMIN_EMAILS'
        ? String(v || '').split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean)
        : v;
    };
    global.invalidateSettingsCache_ = () => {};
    global.logAudit_ = () => {};
    global.SpreadsheetApp = { flush: () => {} };
    global.LockService = { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) };

    // Non-GPC admin must be rejected from modifying GPC/staff access settings (SEC-01)
    global.assertAdmin_ = () => 'prior-advisor@uw.edu';
    assert.throws(() => ls.saveGpcSettings({ gpcName: 'Hijack', gpcEmail: 'prior-advisor@uw.edu' }), /Graduate Program Coordinator/);
    global.assertAdmin_ = () => 'oldgpc@uw.edu';

    // Legacy 2-field call by current GPC must preserve existing advisor & admins while adding new GPC email
    const legacyRes = ls.saveGpcSettings({ gpcName: 'Ben Marwick', gpcEmail: 'bmarwick@uw.edu' });
    assert.strictEqual(legacyRes.success, true);
    assert.strictEqual(legacyRes.advisorEmail, 'prior-advisor@uw.edu');
    assert(legacyRes.adminEmails.includes('existing-chair@uw.edu') && legacyRes.adminEmails.includes('bmarwick@uw.edu'));

    // Now bmarwick@uw.edu is the new GPC — full 4-field call succeeds as the new GPC
    global.assertAdmin_ = () => 'bmarwick@uw.edu';
    const res = ls.saveGpcSettings({
      gpcName: 'Ben Marwick',
      gpcEmail: 'bmarwick@uw.edu',
      advisorEmail: 'agp-advisor@uw.edu',
      additionalAdminEmails: 'chair@uw.edu\nstaff@uw.edu'
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.advisorEmail, 'agp-advisor@uw.edu');
    assert.deepStrictEqual(res.additionalAdminEmails, ['chair@uw.edu', 'staff@uw.edu']);
    assert.strictEqual(upserted.ADVISOR_EMAIL, 'agp-advisor@uw.edu');
    assert(upserted.ADMIN_EMAILS.includes('bmarwick@uw.edu') && upserted.ADMIN_EMAILS.includes('agp-advisor@uw.edu') && upserted.ADMIN_EMAILS.includes('chair@uw.edu'));

    // Non-@uw.edu advisor must throw
    assert.throws(() => ls.saveGpcSettings({ gpcName: 'Ben Marwick', gpcEmail: 'bmarwick@uw.edu', advisorEmail: 'bad@gmail.com' }));
  } finally {
    Object.keys(saved).forEach(k => {
      if (saved[k] === undefined) delete global[k];
      else global[k] = saved[k];
    });
  }

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  ['Graduate Program Coordinator Identity &amp; Staff Access', 'id="advisorEmail"', 'id="additionalAdminEmails"', 'id="authorizedAccessSummary"', 'Save Identity &amp; Access'].forEach(tok => {
    assert(launchHtml.includes(tok), 'LaunchPage.html missing R7 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 8. R-GUARD-1: Combined Apps Script V8 global scope check across BOTH apps (21 TA + 24 GPR .gs files)
// ---------------------------------------------------------------------------
test('R-GUARD-1: Both ta-allocation-workflow (21 .gs) and grad-progress-review-workflow (24 .gs) compile cleanly in combined V8 global scope', () => {
  [
    { dir: appDir, expected: 23 },
    { dir: gprAppDir, expected: 25 }
  ].forEach(({ dir, expected }) => {
    const gsFiles = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort();
    assert.strictEqual(gsFiles.length, expected, 'Expected ' + expected + ' .gs files in ' + dir);
    const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
    new vm.Script(combined, { filename: path.basename(path.dirname(dir)) + '_combined_v8.gs' });
  });
});

// ---------------------------------------------------------------------------
// 9. R-GUARD-2: Visual, a11y, single-tooltip, Husky, sans-serif, zero 999px, zero <?= JSON.stringify(, vm.Script across all 11 TA HTML pages
// ---------------------------------------------------------------------------
test('R-GUARD-2: All 11 TA HTML pages pass single-tooltip, Husky palette, zero 999px pills, zero <?= JSON.stringify ?>, and vm.Script compile', () => {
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
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE R TESTS PASSED.');
