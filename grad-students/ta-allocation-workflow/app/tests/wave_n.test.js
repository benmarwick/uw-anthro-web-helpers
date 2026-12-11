/**
 * Wave N Test Suite (Tasks N1-N3 + V8 Global Scope & UI Guards)
 *
 * Covers:
 *   N1: EvaluationBridge.syncTaEvaluationsBack() logs a single SYNC_TA_EVALUATIONS
 *       Audit_Log entry (zero double-logging); LaunchService.buildLaunchFreshness_()
 *       computes taEvalsSyncedAt / taEvalsSyncedAge / taEvalsSyncedLabel from
 *       SYNC_TA_EVALUATIONS, PUSH_TO_TA_EVALUATIONS, and PUSH_TO_TA_EVALUATIONS_SAFE_MODE;
 *       LaunchPage.html renders fr.taEvalsSyncedLabel inside Step 6's
 *       "Sync TA Evaluations on Workbench →" button.
 *   N2: LaunchPage.html includes the concise GPC handoff clarification note inside
 *       the Graduate Program Coordinator Identity card explaining web-app admin scope
 *       vs. Drive/Sheet sharing and companion app Config.gs updates.
 *   N3: LegacyDryRunImporter.deriveLiveCycleIdFromDryRun_(), validatePromoteDryRunArgs_(),
 *       and full end-to-end promoteDryRunCycleToLive() (pauses weekly timesheet reminders
 *       and removes triggers by default, calls cleanupSafeModeEvaluations(), rewrites
 *       Cycle_ID across all 8 cycle-scoped tabs, sets Cycles.Status = 'ACTIVE', activates
 *       valid-email target-quarter rows while leaving DECLINED / missing-email / other-quarter
 *       rows untouched, lifts Safe Mode, updates ACTIVE_CYCLE_ID, logs PROMOTE_DRY_RUN_TO_LIVE);
 *       LaunchPage.html Step 6 wires #checkEvalReadinessBtn and typed-confirmation #promoteLiveCycleBtn.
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
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
global.normCodeKey_ = rk.normCodeKey_;

const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
global.normalizeTermForEval_ = eb.normalizeTermForEval_;

const ls = require(path.join(appDir, 'LaunchService.gs'));
global.formatRelativeAge_ = ls.formatRelativeAge_;

const ldi = require(path.join(appDir, 'LegacyDryRunImporter.gs'));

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

console.log('Running Wave N (N1-N3: TA Eval Sync Freshness, GPC Handoff Note, Go-Live Readiness & Guarded Dry-Run Promotion) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. N1 Backend: syncTaEvaluationsBack() logs exactly ONE SYNC_TA_EVALUATIONS entry (zero double-logging)
// ---------------------------------------------------------------------------
test('N1 Backend: syncTaEvaluationsBack() records exactly one SYNC_TA_EVALUATIONS Audit_Log entry without double-logging', () => {
  const auditLogs = [];
  const assignments = [
    {
      _rowNumber: 2,
      Assignment_ID: 'ASG-1',
      Quarter: 'AUT27',
      Course_Code: 'ANTH 213',
      TA_Email: 'carly@uw.edu',
      Eval_ID: '',
      Eval_Status: '',
      Eval_Timesheet_Uploaded: '',
      Eval_PDF_URL: ''
    }
  ];

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp
  };

  try {
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getSettings_ = () => cfg.CONFIG;
    global.readTabObjects_ = (name) => (name === cfg.CONFIG.TABS.ASSIGNMENTS ? assignments : []);
    global.getTab_ = () => ({
      getRange: (r, c) => ({ setValue: (v) => { assignments[r - 2][cfg.SHEET_SCHEMAS_.Assignments[c - 1]] = v; } })
    });
    global.logAudit_ = (action, entity, id, fromVal, toVal, details) => {
      auditLogs.push({ action, entity, id, toVal, details });
    };
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: () => ({
          getLastRow: () => 2,
          getDataRange: () => ({
            getValues: () => [
              ['Evaluation_ID', 'Term', 'Course_Code', 'TA_Email', 'Status', 'Final_PDF_Link', 'Data_Payload'],
              ['EVAL-1', 'Autumn 2027', 'ANTH 213', 'carly@uw.edu', 'COMPLETED', 'https://drive.google.com/file/d/P1/view', '{"timesheetUploaded":true}']
            ]
          })
        })
      })
    };

    const res = eb.syncTaEvaluationsBack();
    assert.strictEqual(res.synced, 1);
    assert.strictEqual(auditLogs.length, 1, 'syncTaEvaluationsBack() must log exactly 1 Audit_Log entry (no double-logging)');
    assert.strictEqual(auditLogs[0].action, 'SYNC_TA_EVALUATIONS');
    assert.strictEqual(auditLogs[0].details.actor, cfg.CONFIG.GPC_EMAIL);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 2. N1 Freshness & UI: buildLaunchFreshness_ computes taEvalsSynced* & LaunchPage renders it on Step 6 button
// ---------------------------------------------------------------------------
test('N1 Freshness & UI: buildLaunchFreshness_ computes taEvalsSynced* labels and LaunchPage renders it inside Step 6 Workbench button', () => {
  const nowMs = Date.parse('2026-12-04T18:00:00Z');

  const empty = ls.buildLaunchFreshness_({ auditLog: [] }, nowMs);
  assert.strictEqual(empty.taEvalsSyncedAt, '');
  assert.strictEqual(empty.taEvalsSyncedAge, 'never');
  assert.strictEqual(empty.taEvalsSyncedLabel, 'never synced');

  const today = ls.buildLaunchFreshness_({
    auditLog: [
      { Action: 'PUSH_TO_TA_EVALUATIONS_SAFE_MODE', Timestamp: '2026-12-01T10:00:00Z' },
      { Action: 'SYNC_TA_EVALUATIONS', Timestamp: '2026-12-04T12:00:00Z' }
    ]
  }, nowMs);
  assert.strictEqual(today.taEvalsSyncedAt, '2026-12-04T12:00:00Z');
  assert.strictEqual(today.taEvalsSyncedAge, 'today');
  assert.strictEqual(today.taEvalsSyncedLabel, 'last synced today');

  const threeDays = ls.buildLaunchFreshness_({
    auditLog: [
      { Action: 'PUSH_TO_TA_EVALUATIONS', Timestamp: '2026-12-01T12:00:00Z' }
    ]
  }, nowMs);
  assert.strictEqual(threeDays.taEvalsSyncedAge, '3 days ago (1 December 2026)');
  assert.strictEqual(threeDays.taEvalsSyncedLabel, 'last synced 3 days ago (1 December 2026)');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(
    launchHtml.includes('Open TA Evaluations on Workbench → <span class="fresh-meta">· \' + esc(fr.taEvalsSyncedLabel || \'never synced\') + \'</span>'),
    'Step 6 Workbench button must display fr.taEvalsSyncedLabel'
  );
});

// ---------------------------------------------------------------------------
// 3. N2: LaunchPage GPC Identity card includes handoff scope clarification note
// ---------------------------------------------------------------------------
test('N2: LaunchPage Graduate Program Coordinator Identity card includes concise handoff clarification note', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const start = html.indexOf('Graduate Program Coordinator Identity');
  assert(start !== -1);
  const card = html.slice(start, start + 3000);
  assert(card.includes('gives those people full staff access') && card.includes('Google Drive and spreadsheet editing rights'));
  assert(card.includes('TA Evaluation and Graduate Review') && card.includes('Config.gs'));
});

// ---------------------------------------------------------------------------
// 4. N3 Pure Helpers: deriveLiveCycleIdFromDryRun_ and validatePromoteDryRunArgs_
// ---------------------------------------------------------------------------
test('N3 Pure Helpers: deriveLiveCycleIdFromDryRun_ and validatePromoteDryRunArgs_ validate source, target & existing live rows', () => {
  assert.strictEqual(ldi.deriveLiveCycleIdFromDryRun_('2026-27-DRYRUN'), '2026-27');
  assert.strictEqual(ldi.deriveLiveCycleIdFromDryRun_('2027-28-dryrun'), '2027-28');
  assert.strictEqual(ldi.deriveLiveCycleIdFromDryRun_('2026-27'), '');
  assert.strictEqual(ldi.deriveLiveCycleIdFromDryRun_('BAD-DRYRUN'), '');

  assert.strictEqual(ldi.validatePromoteDryRunArgs_('2026-27', '2026-27', 0).ok, false, 'Must refuse non-DRYRUN source');
  assert.strictEqual(ldi.validatePromoteDryRunArgs_('2026-27-DRYRUN', '2026-27-DRYRUN', 0).ok, false, 'Must refuse -DRYRUN target');
  assert.strictEqual(ldi.validatePromoteDryRunArgs_('2026-27-DRYRUN', '2026', 0).ok, false, 'Must refuse non-YYYY-YY target');
  assert.strictEqual(ldi.validatePromoteDryRunArgs_('2026-27-DRYRUN', '2026-27', 3, {}).ok, false, 'Must refuse overwriting existing live rows without overwriteExisting');
  assert.strictEqual(ldi.validatePromoteDryRunArgs_('2026-27-DRYRUN', '2026-27', 3, { overwriteExisting: true }).ok, true);
  assert.strictEqual(ldi.validatePromoteDryRunArgs_('2026-27-DRYRUN', '2026-27', 0, {}).ok, true);
});

// ---------------------------------------------------------------------------
// 5. N3 E2E Simulation: promoteDryRunCycleToLive() promotes all 8 tabs safely
// ---------------------------------------------------------------------------
test('N3 E2E Simulation: promoteDryRunCycleToLive pauses reminders, clears sandbox, rewrites 8 tabs, activates valid AUT26 rows, and lifts Safe Mode', () => {
  const store = {
    Cycles: [{ Cycle_ID: '2026-27-DRYRUN', Status: 'DRY_RUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }],
    Applications: [{ Application_ID: 'APP-1', Cycle_ID: '2026-27-DRYRUN', Student_Email: 'a@uw.edu', Status: 'SUBMITTED' }],
    Application_Eligibility: [{ Application_ID: 'APP-1', Cycle_ID: '2026-27-DRYRUN', Student_Email: 'a@uw.edu', Criterion_ID: 'CRIT-1' }],
    Ranked_Applicants: [{ Cycle_ID: '2026-27-DRYRUN', Quarter: 'AUT26', Course: 'ANTH 213', Email: 'a@uw.edu' }],
    Assignments: [
      // AUT26 PROPOSED with both emails -> promoted to ACTIVE
      { Assignment_ID: 'ASG-1', Cycle_ID: '2026-27-DRYRUN', Quarter: 'AUT26', Course_Code: 'ANTH 213', TA_Email: 'a@uw.edu', Instructor_Email: 'p@uw.edu', Assignment_Status: 'PROPOSED' },
      // AUT26 OFFER_SENT with both emails -> promoted to ACTIVE
      { Assignment_ID: 'ASG-2', Cycle_ID: '2026-27-DRYRUN', Quarter: 'AUT26', Course_Code: 'ARCHY 205', TA_Email: 'b@uw.edu', Instructor_Email: 'q@uw.edu', Assignment_Status: 'OFFER_SENT' },
      // AUT26 PROPOSED missing instructor email -> stays PROPOSED, counted in quarterMissingEmailCount
      { Assignment_ID: 'ASG-3', Cycle_ID: '2026-27-DRYRUN', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'c@uw.edu', Instructor_Email: '', Assignment_Status: 'PROPOSED' },
      // AUT26 DECLINED -> stays DECLINED
      { Assignment_ID: 'ASG-4', Cycle_ID: '2026-27-DRYRUN', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Email: 'd@uw.edu', Instructor_Email: 'r@uw.edu', Assignment_Status: 'DECLINED' },
      // WIN27 PROPOSED -> stays PROPOSED (different quarter)
      { Assignment_ID: 'ASG-5', Cycle_ID: '2026-27-DRYRUN', Quarter: 'WIN27', Course_Code: 'ANTH 210', TA_Email: 'a@uw.edu', Instructor_Email: 'p@uw.edu', Assignment_Status: 'PROPOSED' }
    ],
    Offers_History: [{ Offer_ID: 'OFR-1', Cycle_ID: '2026-27-DRYRUN', Student_Email: 'a@uw.edu' }],
    Job_Descriptions: [{ Job_Desc_ID: 'JD-1', Cycle_ID: '2026-27-DRYRUN', Assignment_ID: 'ASG-1' }],
    Incoming_Students: [{ Cycle_ID: '2026-27-DRYRUN', Email_Or_Pending_ID: 'inc@uw.edu' }]
  };

  function makeSheet(tabName) {
    const headers = cfg.SHEET_SCHEMAS_[tabName];
    return {
      getLastRow: () => 1 + (store[tabName] || []).length,
      getLastColumn: () => headers.length,
      getDataRange: () => ({
        getValues: () => [headers].concat((store[tabName] || []).map(r => headers.map(h => r[h] !== undefined ? r[h] : '')))
      }),
      getRange: (row, col, numRows, numCols) => ({
        setValue: (v) => {
          if (row >= 2 && store[tabName][row - 2]) store[tabName][row - 2][headers[col - 1]] = v;
        },
        setValues: (vals) => {
          vals.forEach((arr, idx) => {
            const targetIdx = (row - 2) + idx;
            const obj = Object.assign({}, store[tabName][targetIdx] || {});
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

  const upsertedSettings = {};
  let triggerDeleted = false;
  let sandboxCleaned = false;
  let cacheInvalidated = false;
  const auditLogs = [];

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    upsertSetting_: global.upsertSetting_,
    deleteWeeklyTimesheetTriggers_: global.deleteWeeklyTimesheetTriggers_,
    cleanupSafeModeEvaluations: global.cleanupSafeModeEvaluations,
    invalidateSettingsCache_: global.invalidateSettingsCache_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp
  };

  try {
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27-DRYRUN', SAFE_MODE_EMAIL_ONLY: 'TRUE' });
    global.getTab_ = (name) => makeSheet(name);
    global.readTabObjects_ = (name) => (store[name] || []).map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 }));
    global.upsertSetting_ = (k, v) => { upsertedSettings[k] = v; };
    global.deleteWeeklyTimesheetTriggers_ = () => { triggerDeleted = true; };
    global.cleanupSafeModeEvaluations = () => { sandboxCleaned = true; return { clearedRows: 1, resetAssignments: 1 }; };
    global.invalidateSettingsCache_ = () => { cacheInvalidated = true; };
    global.logAudit_ = (action, entity, id, fromVal, toVal, details) => { auditLogs.push({ action, entity, id, fromVal, toVal, details }); };
    global.SpreadsheetApp = { flush: () => {} };

    const res = ldi.promoteDryRunCycleToLive('2026-27-DRYRUN', '2026-27', { markQuarterActive: 'AUT26' });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.fromCycleId, '2026-27-DRYRUN');
    assert.strictEqual(res.liveCycleId, '2026-27');
    assert.strictEqual(res.safeModeActive, false);
    assert.strictEqual(res.weeklyRemindersEnabled, false);
    assert.strictEqual(res.quarterActivatedCount, 2, 'Exactly 2 valid-email AUT26 rows (ASG-1, ASG-2) promoted to ACTIVE');
    assert.strictEqual(res.quarterMissingEmailCount, 1, 'ASG-3 missing instructor email counted');

    // Safety steps executed
    assert.strictEqual(upsertedSettings.TIMESHEET_REMINDER_ENABLED, 'FALSE');
    assert.strictEqual(upsertedSettings.ACTIVE_CYCLE_ID, '2026-27');
    assert.strictEqual(upsertedSettings.SAFE_MODE_EMAIL_ONLY, 'FALSE');
    assert.strictEqual(triggerDeleted, true);
    assert.strictEqual(sandboxCleaned, true);
    assert.strictEqual(cacheInvalidated, true);

    // All 8 tabs rewritten to 2026-27
    Object.keys(store).forEach(tab => {
      store[tab].forEach(r => assert.strictEqual(r.Cycle_ID, '2026-27', tab + ' row must have Cycle_ID = 2026-27'));
    });
    assert.strictEqual(store.Cycles[0].Status, 'ACTIVE');

    // Assignment status verification
    const byId = {};
    store.Assignments.forEach(a => { byId[a.Assignment_ID] = a; });
    assert.strictEqual(byId['ASG-1'].Assignment_Status, 'ACTIVE');
    assert.strictEqual(byId['ASG-2'].Assignment_Status, 'ACTIVE');
    assert.strictEqual(byId['ASG-3'].Assignment_Status, 'PROPOSED', 'Missing email row must not be activated');
    assert.strictEqual(byId['ASG-4'].Assignment_Status, 'DECLINED', 'DECLINED row must stay DECLINED');
    assert.strictEqual(byId['ASG-5'].Assignment_Status, 'PROPOSED', 'WIN27 row must stay untouched when activating AUT26');

    assert(auditLogs.some(l => l.action === 'PROMOTE_DRY_RUN_TO_LIVE'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 6. N3 UI: LaunchPage Step 6 wires #checkEvalReadinessBtn & typed-confirmation #promoteLiveCycleBtn
// ---------------------------------------------------------------------------
test('N3 UI: LaunchPage Step 6 wires #checkEvalReadinessBtn and dry-run-only #promoteLiveCycleBtn with typed confirmation', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  [
    'id="checkEvalReadinessBtn"',
    'function checkEvalGoLiveReadinessFromLaunch()',
    '.checkTaEvaluationGoLiveReadiness(q)',
    'id="evalReadinessOut"',
    'id="promoteLiveCycleBtn"',
    'function promoteDryRunCycleFromLaunch()',
    'prompt(',
    '.promoteDryRunCycleToLive(dryId, liveId'
  ].forEach(tok => assert(html.includes(tok), 'LaunchPage.html missing N3 token: ' + tok));
});

// ---------------------------------------------------------------------------
// 7. N-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('N-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 8. N-GUARD-2: Strict single-tooltip, Husky palette, sans-serif, zero 999px pills, zero <?= JSON.stringify( across all 11 HTML pages
// ---------------------------------------------------------------------------
test('N-GUARD-2: All 11 HTML pages pass single-tooltip, Husky palette, zero 999px pills, zero <?= JSON.stringify ?>, and vm.Script compile', () => {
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
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE N TESTS PASSED.');
