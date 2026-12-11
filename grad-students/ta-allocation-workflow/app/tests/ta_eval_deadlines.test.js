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

// 5. saveLiveTaEvalDeadlineSettings extends Token_Expiry on open rows & reopens legacy ESCALATED rows for that quarter
test('5. saveLiveTaEvalDeadlineSettings extends Token_Expiry in-place and reopens legacy ESCALATED rows for matching quarter only', () => {
  const settingsSheet = makeMockSheet('Settings', [
    ['Section', 'Setting', 'Value', 'Description'],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_eval', '14', ''],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.ta_respond', '7', ''],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_sign', '0', ''],
    ['Quarter End Dates', 'Autumn 2026', '2026-12-18', 'Last day of finals']
  ], 987654);

  const evalHeaders = [
    'Evaluation_ID', 'Course_Code', 'Term', 'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email',
    'Status', 'Created_Date', 'Completed_Date', 'Last_Action_Date', 'Reminder_Count',
    'Secure_Token', 'Token_Expiry', 'Data_Payload', 'Final_PDF_Link', 'Final_PDF_File_ID', 'Payload_Version'
  ];
  const pastExpiry = '2026-11-01T00:00:00.000Z';
  const evalSheet = makeMockSheet('TA_Evaluations', [
    evalHeaders,
    // Row 2: Legacy ESCALATED in Stage 1 with expired token (Autumn 2026) -> should reopen to PROF_EVAL_PENDING + extend expiry + keep same token
    ['EVAL-3001', 'ANTH 202', 'Autumn 2026', 'Prof. Laada Bilaniuk', 'laada@uw.edu', 'Alex TA', 'alexta@uw.edu',
      'ESCALATED', '2026-10-01T00:00:00.000Z', '', '2026-11-20T00:00:00.000Z', 2,
      '11111111-1111-1111-1111-111111111111', pastExpiry, '{}', '', '', 1],
    // Row 3: Legacy ESCALATED in Stage 3 (TA already responded) with expired token (AUT26) -> should reopen to PROF_SIGN_PENDING + extend expiry
    ['EVAL-3002', 'ANTH 305', 'AUT26', 'Prof. Laada Bilaniuk', 'laada@uw.edu', 'Sam TA', 'samta@uw.edu',
      'ESCALATED', '2026-10-01T00:00:00.000Z', '', '2026-11-25T00:00:00.000Z', 2,
      '22222222-2222-2222-2222-222222222222', pastExpiry, JSON.stringify({ signatureName: 'Prof. Laada', taSignatureName: 'Sam TA' }), '', '', 1],
    // Row 4: COMPLETED row in Autumn 2026 -> must remain untouched
    ['EVAL-3003', 'ANTH 101', 'Autumn 2026', 'Prof. Other', 'other@uw.edu', 'Pat TA', 'patta@uw.edu',
      'COMPLETED', '2026-10-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 0,
      '33333333-3333-3333-3333-333333333333', pastExpiry, '{}', 'https://drive.google.com/pdf', 'file1', 1],
    // Row 5: Different quarter (Winter 2027) ESCALATED -> must remain untouched when saving Autumn 2026
    ['EVAL-3004', 'ANTH 210', 'Winter 2027', 'Prof. Winter', 'winter@uw.edu', 'Kim TA', 'kimta@uw.edu',
      'ESCALATED', '2026-10-01T00:00:00.000Z', '', '2026-11-20T00:00:00.000Z', 2,
      '44444444-4444-4444-4444-444444444444', pastExpiry, '{}', '', '', 1]
  ], 111);
  const extAuditSheet = makeMockSheet('Audit_Log', [['Timestamp', 'Actor_Email', 'Action', 'Evaluation_ID', 'Old_Status', 'New_Status', 'Details', 'Client_IP']]);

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
    global.logAudit_ = () => {};
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: (name) => name === 'Settings' ? settingsSheet : (name === 'TA_Evaluations' ? evalSheet : (name === 'Audit_Log' ? extAuditSheet : null)),
        insertSheet: () => settingsSheet,
        getSpreadsheetTimeZone: () => 'America/Los_Angeles'
      }),
      flush: () => {}
    };

    const res = eb.saveLiveTaEvalDeadlineSettings({
      quarter: 'AUT26',
      quarterEndDate: '2026-12-30',
      profEvalDays: '7',
      taRespondDays: '3',
      profSignDays: '-3'
    });

    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.extendedTokenCount, 2, 'Should extend Token_Expiry on both open Autumn 2026 rows');
    assert.strictEqual(res.reopenedEscalatedCount, 2, 'Should reopen both legacy ESCALATED Autumn 2026 rows');

    const rowsAfter = evalSheet._rows();
    // Row 2 (Stage 1)
    assert.strictEqual(rowsAfter[1][7], 'PROF_EVAL_PENDING');
    assert.strictEqual(rowsAfter[1][11], 0);
    assert.strictEqual(rowsAfter[1][12], '11111111-1111-1111-1111-111111111111', 'Must preserve existing Secure_Token so prior emailed links keep working');
    assert(new Date(rowsAfter[1][13]).getTime() >= Date.UTC(2027, 1, 20), 'New expiry must be >= 60 days past extended 2026-12-30 quarter end');
    // Row 3 (Stage 3)
    assert.strictEqual(rowsAfter[2][7], 'PROF_SIGN_PENDING', 'Stage 3 escalated row must reopen to PROF_SIGN_PENDING');
    assert.strictEqual(rowsAfter[2][12], '22222222-2222-2222-2222-222222222222');
    // Row 4 (COMPLETED) untouched
    assert.strictEqual(rowsAfter[3][7], 'COMPLETED');
    assert.strictEqual(rowsAfter[3][13], pastExpiry);
    // Row 5 (Winter 2027) untouched
    assert.strictEqual(rowsAfter[4][7], 'ESCALATED');
    assert.strictEqual(rowsAfter[4][13], pastExpiry);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// 6. sendLiveTaEvaluationReminderFromApp reopens legacy ESCALATED row and extends expired Token_Expiry before emailing
test('6. sendLiveTaEvaluationReminderFromApp reopens legacy ESCALATED row and extends expired Token_Expiry in-place', () => {
  const evalHeaders = [
    'Evaluation_ID', 'Course_Code', 'Term', 'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email',
    'Status', 'Created_Date', 'Completed_Date', 'Last_Action_Date', 'Reminder_Count',
    'Secure_Token', 'Token_Expiry', 'Data_Payload', 'Final_PDF_Link', 'Final_PDF_File_ID', 'Payload_Version'
  ];
  const expiredIso = '2026-01-01T00:00:00.000Z';
  const existingToken = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const evalSheet = makeMockSheet('TA_Evaluations', [
    evalHeaders,
    ['EVAL-4001', 'ANTH 202', 'Autumn 2026', 'Prof. Laada Bilaniuk', 'laada@uw.edu', 'Alex TA', 'alexta@uw.edu',
      'ESCALATED', '2026-10-01T00:00:00.000Z', '', '2026-11-20T00:00:00.000Z', 2,
      existingToken, expiredIso, '{}', '', '', 1]
  ]);
  const extAuditSheet = makeMockSheet('Audit_Log', [['Timestamp', 'Actor_Email', 'Action', 'Evaluation_ID', 'Old_Status', 'New_Status', 'Details', 'Client_IP']]);
  const sentEmails = [];

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getActiveCycleRow_: global.getActiveCycleRow_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp,
    GmailApp: global.GmailApp
  };
  try {
    global.assertAdmin_ = () => 'bmarwick@uw.edu';
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG, { SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2026-27' });
    global.getActiveCycleRow_ = () => ({ Cycle_ID: '2026-27', Status: 'ACTIVE' });
    global.logAudit_ = () => {};
    global.GmailApp = { sendEmail: (to, subject, body, opts) => sentEmails.push({ to, subject, body, opts }) };
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: (name) => name === 'TA_Evaluations' ? evalSheet : (name === 'Audit_Log' ? extAuditSheet : null),
        getSpreadsheetTimeZone: () => 'America/Los_Angeles'
      }),
      flush: () => {}
    };

    const res = eb.sendLiveTaEvaluationReminderFromApp('EVAL-4001');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.status, 'PROF_EVAL_PENDING');
    assert.strictEqual(res.reopenedFromEscalated, true);
    assert.strictEqual(res.tokenExtended, true);
    assert.strictEqual(sentEmails.length, 1);
    assert(sentEmails[0].body.includes(existingToken), 'Reminder email must preserve existing token so prior links also stay valid');
    assert.strictEqual(evalSheet._rows()[1][7], 'PROF_EVAL_PENDING');
    assert(new Date(evalSheet._rows()[1][13]).getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000, 'Token_Expiry must be extended well into the future');
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// 7. End-to-end ta-evaluation-workflow VM test: non-blocking escalation, auto-recovery for verified users, strict security for unauthorized users, and self-service openLinks
test('7. ta-evaluation-workflow: non-blocking escalation, verified-user auto-recovery, unauthorized refusal, self-service openLinks, and decoupled stepStartForRow_', () => {
  const evalHeaders = [
    'Evaluation_ID', 'Course_Code', 'Term', 'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email',
    'Status', 'Created_Date', 'Completed_Date', 'Last_Action_Date', 'Reminder_Count',
    'Secure_Token', 'Token_Expiry', 'Data_Payload', 'Final_PDF_Link', 'Final_PDF_File_ID', 'Payload_Version'
  ];
  const laadaToken = '12345678-1234-1234-1234-1234567890ab';
  const overdueToken = '87654321-4321-4321-4321-ba0987654321';
  const otherToken = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const expiredIso = '2025-01-01T00:00:00.000Z';
  const longAgoIso = '2025-11-01T00:00:00.000Z';

  const masterSheet = makeMockSheet('TA_Evaluations', [
    evalHeaders,
    // Row 2: Legacy ESCALATED + expired token for Laada
    ['EVAL-5001', 'ANTH 202', 'Autumn 2026', 'Prof. Laada Bilaniuk', 'laada@uw.edu', 'Alex TA', 'alexta@uw.edu',
      'ESCALATED', '2026-10-01T00:00:00.000Z', '', longAgoIso, 2,
      laadaToken, expiredIso, JSON.stringify({ stepStartedAt: '2026-10-01T00:00:00.000Z' }), '', '', 1],
    // Row 3: Overdue PROF_EVAL_PENDING with 2 reminders already sent (Autumn 2025 = past due) -> daily trigger should escalate WITHOUT locking out!
    ['EVAL-5002', 'ANTH 101', 'Autumn 2025', 'Prof. Overdue', 'overdue@uw.edu', 'Sam TA', 'samta@uw.edu',
      'PROF_EVAL_PENDING', '2025-11-01T00:00:00.000Z', '', longAgoIso, 2,
      overdueToken, expiredIso, JSON.stringify({ stepStartedAt: '2025-11-01T00:00:00.000Z' }), '', '', 1],
    // Row 4: Another instructor's open row (must NEVER leak in Laada's openLinks)
    ['EVAL-5003', 'ANTH 300', 'Autumn 2026', 'Prof. Someone', 'someone@uw.edu', 'Pat TA', 'patta@uw.edu',
      'PROF_EVAL_PENDING', '2026-11-01T00:00:00.000Z', '', longAgoIso, 0,
      otherToken, '2027-03-01T00:00:00.000Z', '{}', '', '', 1]
  ]);
  const auditSheet = makeMockSheet('Audit_Log', [['Timestamp', 'Actor_Email', 'Action', 'Evaluation_ID', 'Old_Status', 'New_Status', 'Details', 'Client_IP']]);
  const logsSheet = makeMockSheet('Logs', [['Timestamp', 'Level', 'Function', 'Message', 'Context_JSON', 'Actor_Email', 'Evaluation_ID', 'Duration_MS']]);
  const dlqSheet = makeMockSheet('Dead_Letter_Queue', [['ID', 'Created_Timestamp', 'Action', 'Payload_JSON', 'Error_Message', 'Error_Stack', 'Retry_Count', 'Max_Retries', 'Next_Retry_Timestamp', 'Status', 'Last_Attempt_Timestamp', 'Last_Attempt_Error']]);
  const settingsSheet = makeMockSheet('Settings', [['Section', 'Setting', 'Value', 'Description']]);

  let currentUserEmail = '';
  const sentEmails = [];
  const renderedTemplates = [];
  let uuidSeq = 1;

  const ctx = {
    console, Date, Math, Intl, JSON, Number, String, Boolean, Object, Array, RegExp, Error, parseInt, isNaN,
    Session: {
      getActiveUser: () => ({ getEmail: () => currentUserEmail }),
      getEffectiveUser: () => ({ getEmail: () => 'bmarwick@uw.edu' }),
      getScriptTimeZone: () => 'America/Los_Angeles'
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (name) => ({
          TA_Evaluations: masterSheet,
          Audit_Log: auditSheet,
          Logs: logsSheet,
          Dead_Letter_Queue: dlqSheet,
          Settings: settingsSheet
        }[name] || null),
        insertSheet: () => masterSheet,
        getSpreadsheetTimeZone: () => 'America/Los_Angeles'
      }),
      flush: () => {}
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    Utilities: {
      getUuid: () => '99999999-9999-9999-9999-' + String(uuidSeq++).padStart(12, '0'),
      formatDate: (d) => new Date(d).toISOString().slice(0, 10),
      computeDigest: () => [1, 2, 3],
      base64EncodeWebSafe: () => 'hash'
    },
    GmailApp: { sendEmail: (to, subject, body, opts) => sentEmails.push({ to, subject, body, opts }) },
    HtmlService: {
      createTemplateFromFile: (file) => {
        const tpl = {
          _file: file,
          evaluate: () => {
            renderedTemplates.push({ file, action: tpl.action, message: tpl.message, openLinks: tpl.openLinks, row: tpl.row });
            return {
              setTitle: () => ({ addMetaTag: () => tpl }),
              addMetaTag: () => tpl
            };
          }
        };
        return tpl;
      }
    }
  };
  vm.createContext(ctx);
  ['Config.gs', 'AuditLog.gs', 'Logs.gs', 'DeadLetterQueue.gs', 'EmailEngine.gs', 'Security.gs', 'WebApp.gs', 'Automation.gs', 'SheetAdmin.gs'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(taEvalDir, f), 'utf8'), ctx, { filename: 'ta-evaluation-workflow/' + f });
  });

  // 7a. Security guard: unauthorized user opening Laada's expired+ESCALATED link MUST be refused and must NOT modify row!
  currentUserEmail = 'intruder@uw.edu';
  ctx.doGet({ parameter: { action: 'prof_eval', token: laadaToken } });
  let lastRender = renderedTemplates[renderedTemplates.length - 1];
  assert.strictEqual(lastRender.file, 'ErrorView', 'Unauthorized user must get ErrorView');
  assert(lastRender.message.includes('This evaluation link is for the instructor'));
  assert.strictEqual(lastRender.openLinks.length, 0, 'Unauthorized user with no open rows must see 0 openLinks');
  assert.strictEqual(masterSheet._rows()[1][7], 'ESCALATED', 'Unauthorized request must NOT reopen ESCALATED row');
  assert.strictEqual(masterSheet._rows()[1][13], expiredIso, 'Unauthorized request must NOT extend expired Token_Expiry');

  // 7b. Verified instructor (Laada) opening her own legacy ESCALATED + expired link -> auto-recovers and opens Index!
  currentUserEmail = 'laada@uw.edu';
  ctx.doGet({ parameter: { action: 'prof_eval', token: laadaToken } });
  lastRender = renderedTemplates[renderedTemplates.length - 1];
  assert.strictEqual(lastRender.file, 'Index', 'Verified instructor must open Index form even when legacy ESCALATED & expired');
  assert.strictEqual(lastRender.action, 'prof_eval');
  assert.strictEqual(masterSheet._rows()[1][7], 'PROF_EVAL_PENDING', 'Row status must self-heal from ESCALATED to PROF_EVAL_PENDING');
  assert.strictEqual(masterSheet._rows()[1][12], laadaToken, 'Secure_Token must be preserved in-place');
  assert(new Date(masterSheet._rows()[1][13]).getTime() > Date.now() + 60 * 24 * 60 * 60 * 1000, 'Token_Expiry must auto-extend');

  // 7c. Decoupled stepStartForRow_: extending Token_Expiry must NOT shift the step start date!
  const laadaRowObj = ctx.findRowByEvaluationId_('EVAL-5001');
  assert.strictEqual(ctx.stepStartForRow_(laadaRowObj).toISOString(), '2026-10-01T00:00:00.000Z');

  // 7d. Stale/rotated link self-service: Laada clicks an old token -> ErrorView shows ONLY Laada's open evaluation!
  ctx.doGet({ parameter: { action: 'prof_eval', token: '00000000-0000-0000-0000-000000000000' } });
  lastRender = renderedTemplates[renderedTemplates.length - 1];
  assert.strictEqual(lastRender.file, 'ErrorView');
  assert.strictEqual(lastRender.openLinks.length, 1, 'Must show only Laada\'s 1 open evaluation (not Prof. Someone\'s or Prof. Overdue\'s)');
  assert.strictEqual(lastRender.openLinks[0].evaluationId, 'EVAL-5001');
  assert(lastRender.openLinks[0].url.includes(laadaToken));

  // 7e. Daily escalation trigger: overdue row escalates via email + Data_Payload.escalatedAt WITHOUT locking out Status!
  currentUserEmail = 'bmarwick@uw.edu';
  ctx.checkRemindersAndEscalations_();
  const escalationEmails = () => sentEmails.filter(e => e.subject.includes('Escalation'));
  assert.strictEqual(escalationEmails().length, 1, 'Should send 1 escalation email to admin');
  assert.strictEqual(masterSheet._rows()[2][7], 'PROF_EVAL_PENDING', 'Escalation must keep Status in PROF_EVAL_PENDING (never lock out form)');
  const overduePayload = JSON.parse(masterSheet._rows()[2][14]);
  assert(overduePayload.escalatedAt, 'Escalation timestamp must be stored in Data_Payload.escalatedAt');
  assert.strictEqual(overduePayload.escalatedStage, 'PROF_EVAL_PENDING');
  assert(new Date(masterSheet._rows()[2][13]).getTime() > Date.now() + 60 * 24 * 60 * 60 * 1000, 'Escalation must also extend expired Token_Expiry');

  // Running daily trigger a second time must NOT spam admin again for the same already-escalated stage
  ctx.checkRemindersAndEscalations_();
  assert.strictEqual(escalationEmails().length, 1, 'Must not re-email escalation daily for the same stage');

  // 7f. Admin menu unlockAndExtendOpenEvaluations() and rotateToken_() on a fresh legacy ESCALATED row
  masterSheet._rows().push([
    'EVAL-5004', 'ANTH 400', 'Autumn 2026', 'Prof. Legacy', 'legacy@uw.edu', 'Taylor TA', 'taylorta@uw.edu',
    'ESCALATED', '2026-10-01T00:00:00.000Z', '', longAgoIso, 2,
    '55555555-5555-5555-5555-555555555555', expiredIso,
    JSON.stringify({ signatureName: 'Prof. Legacy', taSignatureName: 'Taylor TA' }), '', '', 1
  ]);
  const unlockRes = ctx.unlockAndExtendOpenEvaluations();
  assert.strictEqual(unlockRes.reopened, 1, 'unlockAndExtendOpenEvaluations must reopen the legacy ESCALATED row');
  assert.strictEqual(masterSheet._rows()[4][7], 'PROF_SIGN_PENDING', 'Stage 3 legacy ESCALATED row must reopen to PROF_SIGN_PENDING');
  assert.strictEqual(masterSheet._rows()[4][12], '55555555-5555-5555-5555-555555555555', 'Must preserve existing Secure_Token');
  assert(new Date(masterSheet._rows()[4][13]).getTime() > Date.now() + 60 * 24 * 60 * 60 * 1000, 'Must extend Token_Expiry');

  const rotRes = ctx.rotateToken_('EVAL-5004');
  assert(rotRes && rotRes.link.includes('?action=prof_sign&token=' + rotRes.token), 'rotateToken_ must return full clickable stage link');
});

console.log('\nALL ' + passed + ' TA EVAL DEADLINES SYNC TESTS PASSED.');
