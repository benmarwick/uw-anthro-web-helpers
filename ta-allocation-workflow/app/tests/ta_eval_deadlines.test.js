/**
 * TA Evaluation Deadlines Sync Test Suite
 *
 * Verifies end-to-end connection between GPC Launch Control Center Step 8
 * (ta-allocation-workflow) and the companion TA Evaluation System Settings sheet
 * (ta-evaluation-workflow/Config.gs).
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const taEvalDir = path.resolve(__dirname, '..', '..', '..', 'ta-evaluation-workflow');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.quarterKey_ = cfg.quarterKey_;
global.quarterEndIso_ = cfg.quarterEndIso_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const emailRenderer = require(path.join(appDir, 'EmailRenderer.gs'));
Object.assign(global, emailRenderer);

const eb = require(path.join(appDir, 'EvaluationBridge.gs'));

function makeMockSheet(name, initialRows = [], gid = 777) {
  let rows = initialRows.map(r => r.slice());
  return {
    _rows: () => rows,
    getSheetId: () => gid,
    getLastRow: () => rows.length,
    getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
    getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }),
    getRange: (row, col, numRows = 1, numCols = 1) => {
      const api = {
        getValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const src = rows[row - 1 + r] || [];
            const line = [];
            for (let c = 0; c < numCols; c++) {
              line.push(src[col - 1 + c] !== undefined ? src[col - 1 + c] : '');
            }
            out.push(line);
          }
          return out;
        },
        setValues: (vals) => {
          for (let r = 0; r < vals.length; r++) {
            const idx = row - 1 + r;
            if (!rows[idx]) rows[idx] = [];
            for (let c = 0; c < vals[r].length; c++) {
              rows[idx][col - 1 + c] = vals[r][c];
            }
          }
          return api;
        },
        setValue: (v) => {
          const idx = row - 1;
          if (!rows[idx]) rows[idx] = [];
          rows[idx][col - 1] = v;
          return api;
        },
        setFontWeight: () => api,
        setBackground: () => api,
        setFontColor: () => api,
        setNumberFormat: () => api
      };
      return api;
    },
    appendRow: (r) => rows.push(r.slice()),
    setFrozenRows: () => {},
    setColumnWidth: () => {}
  };
}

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

console.log('Running TA Evaluation Deadlines Sync Test Suite...\n');

// 1. parseExternalTaEvalSettings_ & liveTaEvalDueDate_ & composeLiveTaEvalEmail_
test('1. parseExternalTaEvalSettings_ parses offsets, negative offsets, Date objects, M/D/YYYY, and drives liveTaEvalDueDate_ + composeLiveTaEvalEmail_', () => {
  const rows = [
    ['Section', 'Setting', 'Value', 'Description'],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_eval', '10', ''],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.ta_respond', '4', ''],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_sign', '-3', ''],
    ['Schedule & Deadlines', 'MIN_STEP_DAYS', '5', ''],
    ['Schedule & Deadlines', 'TOKEN_TTL_DAYS', '45', ''],
    ['Schedule & Deadlines', 'EVAL_MINUTES', '15', ''],
    ['Quarter End Dates', 'Autumn 2026', new Date(Date.UTC(2026, 11, 23, 8, 0, 0)), ''],
    ['Quarter End Dates', 'Winter 2027', '3/26/2027', ''],
    ['Quarter End Dates', 'QUARTER_END.Spring 2027', '2027-06-18', '']
  ];
  const parsed = eb.parseExternalTaEvalSettings_(rows, 'America/Los_Angeles');
  assert.strictEqual(parsed.stepDaysBeforeEnd.prof_eval, 10);
  assert.strictEqual(parsed.stepDaysBeforeEnd.ta_respond, 4);
  assert.strictEqual(parsed.stepDaysBeforeEnd.prof_sign, -3);
  assert.strictEqual(parsed.minStepDays, 5);
  assert.strictEqual(parsed.tokenTtlDays, 45);
  assert.strictEqual(parsed.evalMinutes, 15);
  assert.strictEqual(parsed.quarterEndDates['Autumn 2026'], '2026-12-23');
  assert.strictEqual(parsed.quarterEndDates['Winter 2027'], '2027-03-26');
  assert.strictEqual(parsed.quarterEndDates['Spring 2027'], '2027-06-18');

  const now = new Date('2026-12-01T20:00:00Z');
  const dProf = eb.liveTaEvalDueDate_('AUT26', 'prof_eval', now, parsed);
  const dTa = eb.liveTaEvalDueDate_('AUT26', 'ta_respond', now, parsed);
  const dSign = eb.liveTaEvalDueDate_('AUT26', 'prof_sign', now, parsed);
  assert.strictEqual(dProf.toISOString().slice(0, 10), '2026-12-13');
  assert.strictEqual(dTa.toISOString().slice(0, 10), '2026-12-19');
  assert.strictEqual(dSign.toISOString().slice(0, 10), '2026-12-26');

  const mail = eb.composeLiveTaEvalEmail_('PROF_EVAL', {
    Evaluation_ID: 'EVAL-2001',
    Course_Code: 'ANTH 202',
    Term: 'Autumn 2026',
    Prof_Name: 'Prof. Elena Gomez',
    Prof_Email: 'egomez@uw.edu',
    TA_Name: 'Alice Kim',
    TA_Email: 'akim@uw.edu',
    Status: 'PROF_EVAL_PENDING'
  }, {
    settings: cfg.CONFIG,
    evalSettings: parsed,
    token: 'tok-123',
    now: now
  });
  assert(mail.subject.includes('Dec 13'), 'Subject should reflect overridden Dec 13 due date, got: ' + mail.subject);
  assert(mail.body.includes('about 15 minutes'), 'Body should reflect overridden EVAL_MINUTES=15');
});

// 2. saveLiveTaEvalDeadlineSettings blocks Safe Mode / -DRYRUN and validates inputs
test('2. saveLiveTaEvalDeadlineSettings blocks Safe Mode / -DRYRUN and validates quarter/date/offset bounds', () => {
  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_
  };
  try {
    global.assertAdmin_ = () => 'bmarwick@uw.edu';
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'TRUE' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27-DRYRUN', Status: 'DRY_RUN' });
    assert.throws(() => eb.saveLiveTaEvalDeadlineSettings({
      quarter: 'AUT26',
      quarterEndDate: '2026-12-23',
      profEvalDays: 10,
      taRespondDays: 5,
      profSignDays: -2
    }), /Safe Mode/);

    assert.throws(() => eb.validateTaEvalDeadlineUpdate_({
      quarter: 'AUT26', quarterEndDate: '2026-02-31', profEvalDays: 14, taRespondDays: 7, profSignDays: 0
    }), /YYYY-MM-DD/);
    assert.throws(() => eb.validateTaEvalDeadlineUpdate_({
      quarter: 'AUT26', quarterEndDate: '2026-12-18', profEvalDays: 120, taRespondDays: 7, profSignDays: 0
    }), /-60 and 90/);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// 3. Cross-app round-trip: saveLiveTaEvalDeadlineSettings -> ta-evaluation-workflow/Config.gs parseSettingsRows_
test('3. Cross-app round-trip: saving from Step 8 writes Settings rows parsed identically by ta-evaluation-workflow/Config.gs', () => {
  const settingsSheet = makeMockSheet('Settings', [
    ['Section', 'Setting', 'Value', 'Description'],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_eval', '14', ''],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.ta_respond', '7', ''],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_sign', '0', ''],
    ['Quarter End Dates', 'Autumn 2026', '2026-12-18', 'Last day of finals']
  ], 987654);
  const extAuditSheet = makeMockSheet('Audit_Log', [['Timestamp', 'Actor_Email', 'Action', 'Evaluation_ID', 'Old_Status', 'New_Status', 'Details', 'Client_IP']]);
  const allocAudits = [];

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp
  };
  try {
    global.assertAdmin_ = () => 'bmarwick@uw.edu';
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2026-27' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27', Status: 'ACTIVE' });
    global.logAudit_ = (...args) => allocAudits.push(args);
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: (name) => name === 'Settings' ? settingsSheet : (name === 'Audit_Log' ? extAuditSheet : null),
        insertSheet: () => settingsSheet,
        getSpreadsheetTimeZone: () => 'America/Los_Angeles'
      }),
      flush: () => {}
    };

    const res = eb.saveLiveTaEvalDeadlineSettings({
      quarter: 'AUT26',
      quarterEndDate: '2026-12-23',
      profEvalDays: '10',
      taRespondDays: '5',
      profSignDays: '-2'
    });

    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.quarter, 'Autumn 2026');
    assert.strictEqual(res.quarterEndDate, '2026-12-23');
    assert.deepStrictEqual(res.stepDaysBeforeEnd, { prof_eval: 10, ta_respond: 5, prof_sign: -2 });
    assert(res.settingsTabUrl.includes('#gid=987654'), 'Should return direct #gid link to Settings tab');
    assert.strictEqual(settingsSheet._rows().length, 5, 'Must update existing rows in-place with zero duplicates');
    assert.strictEqual(extAuditSheet._rows().length, 2, 'Must append MANUAL_OVERRIDE audit entry to TA_Evaluations Audit_Log');
    assert.strictEqual(allocAudits.length, 1);
    assert.strictEqual(allocAudits[0][0], 'UPDATE_TA_EVAL_DEADLINES');

    // Now feed those EXACT sheet rows into ta-evaluation-workflow/Config.gs!
    const taEvalConfigCode = fs.readFileSync(path.join(taEvalDir, 'Config.gs'), 'utf8');
    const taEvalCtx = { console, Date, Math, Intl, JSON, Number, String, Boolean, Object, Array, RegExp, Error, parseInt, isNaN };
    vm.createContext(taEvalCtx);
    vm.runInContext(taEvalConfigCode, taEvalCtx, { filename: 'ta-evaluation-workflow/Config.gs' });

    const parsedByTaEval = taEvalCtx.parseSettingsRows_(settingsSheet._rows(), 'America/Los_Angeles');
    assert.strictEqual(parsedByTaEval.QUARTER_END_DATES['Autumn 2026'], '2026-12-23');
    assert.strictEqual(parsedByTaEval.STEP_DAYS_BEFORE_END.prof_eval, 10);
    assert.strictEqual(parsedByTaEval.STEP_DAYS_BEFORE_END.ta_respond, 5);
    assert.strictEqual(parsedByTaEval.STEP_DAYS_BEFORE_END.prof_sign, -2);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// 4. LaunchService.gs & LaunchPage.html wiring and browser preview helper verification
test('4. LaunchService.gs & LaunchPage.html wire all 4 fields, live previews, and Safe Mode lock cleanly', () => {
  const lsSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(lsSrc.includes('readExternalTaEvalSettings_') && lsSrc.includes('taEvalDeadlines: taEvalDeadlines'));

  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  ['subEvalDeadlines', 'taEvalQuarterEnd', 'taEvalDaysProfEval', 'taEvalDaysTaRespond', 'taEvalDaysProfSign',
    'saveTaEvalDeadlinesBtn', 'resetTaEvalOffsetsBtn', 'saveLiveTaEvalDeadlineSettings',
    'syncTaEvalDeadlinesForQuarter', 'updateTaEvalDeadlinePreviews'].forEach(tok => {
    assert(html.includes(tok), 'LaunchPage.html missing ' + tok);
  });

  // Execute client-side preview helpers in VM
  const fn1 = html.match(/function\s+canonicalTaEvalQuarterName\s*\([\s\S]*?\n    \}/);
  const fn2 = html.match(/function\s+formatTaEvalPreviewDate\s*\([\s\S]*?\n    \}/);
  assert(fn1 && fn2, 'LaunchPage.html must define canonicalTaEvalQuarterName and formatTaEvalPreviewDate');
  const ctx = { Date, Math, Number, String };
  vm.runInNewContext(fn1[0] + '\n' + fn2[0], ctx);
  assert.strictEqual(ctx.canonicalTaEvalQuarterName('AUT26'), 'Autumn 2026');
  assert.strictEqual(ctx.canonicalTaEvalQuarterName('WIN27'), 'Winter 2027');
  assert.strictEqual(ctx.formatTaEvalPreviewDate('2026-12-18', 14), 'Fri, Dec 4, 2026');
  assert.strictEqual(ctx.formatTaEvalPreviewDate('2026-12-18', 7), 'Fri, Dec 11, 2026');
  assert.strictEqual(ctx.formatTaEvalPreviewDate('2026-12-18', 0), 'Fri, Dec 18, 2026');
  assert.strictEqual(ctx.formatTaEvalPreviewDate('2026-12-18', -3), 'Mon, Dec 21, 2026');
});

console.log('\nALL ' + passed + ' TA EVAL DEADLINES SYNC TESTS PASSED.');
