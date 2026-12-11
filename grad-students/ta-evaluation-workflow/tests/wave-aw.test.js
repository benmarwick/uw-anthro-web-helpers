'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const readGs = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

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

function loadVm(files, extras) {
  const ctx = Object.assign({
    console,
    Date,
    Math,
    JSON,
    RegExp,
    Error,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Logger: { log: () => {} },
    Utilities: {
      getUuid: () => '11111111-2222-4333-8444-555555555555',
      formatDate: () => 'December 10, 2026'
    },
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' }
  }, extras || {});
  vm.createContext(ctx);
  files.forEach((f) => vm.runInContext(readGs(f), ctx, { filename: f }));
  return ctx;
}

console.log('Wave AW Part 1 Security Tests (TA Evaluation)');

// --- SEC-02: Pin privileged Settings keys + validate DLQ file ownership ---

test('SEC-02: Settings sheet cannot override pinned ADMIN_EMAIL, APP_URL, ARCHIVE_FOLDER_ID, TEMPLATE_DOC_ID, or SHEET_PROTECTION_ENABLED', () => {
  const scriptProps = {
    ADMIN_EMAIL: 'real-gpc@uw.edu',
    APP_URL: 'https://script.google.com/a/macros/uw.edu/s/REALDEPLOYID/exec',
    ARCHIVE_FOLDER_ID: 'REAL_ARCHIVE_FOLDER_123',
    TEMPLATE_DOC_ID: 'REAL_TEMPLATE_DOC_456',
    SHEET_PROTECTION_ENABLED: 'TRUE'
  };
  const tamperedSettingsRows = [
    ['Setting', 'Value', 'Notes'],
    ['ADMIN_EMAIL', 'attacker@uw.edu', ''],
    ['APP_URL', 'https://evil.example/phish', ''],
    ['ARCHIVE_FOLDER_ID', 'EVIL_FOLDER_999', ''],
    ['TEMPLATE_DOC_ID', 'EVIL_DOC_999', ''],
    ['SECURITY.SHEET_PROTECTION_ENABLED', 'FALSE', '']
  ];

  const ctx = loadVm(['Config.gs'], {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => Object.assign({}, scriptProps),
        getProperty: (k) => scriptProps[k] || null
      })
    },
    SpreadsheetApp: {
      openById: () => ({
        getSpreadsheetTimeZone: () => 'America/Los_Angeles',
        getSheetByName: () => ({
          getLastRow: () => tamperedSettingsRows.length,
          getDataRange: () => ({ getValues: () => tamperedSettingsRows })
        })
      })
    }
  });

  const cfg = ctx.getConfig_();
  assert.strictEqual(cfg.ADMIN_EMAIL, 'real-gpc@uw.edu');
  assert.strictEqual(cfg.APP_URL, 'https://script.google.com/a/macros/uw.edu/s/REALDEPLOYID/exec');
  assert.strictEqual(cfg.ARCHIVE_FOLDER_ID, 'REAL_ARCHIVE_FOLDER_123');
  assert.strictEqual(cfg.TEMPLATE_DOC_ID, 'REAL_TEMPLATE_DOC_456');
  assert.strictEqual(cfg.SECURITY.SHEET_PROTECTION_ENABLED, true);
});

test('SEC-02: DLQ executeCompletionRetry_ ignores tampered Payload_JSON fileId/recipients and requires file in ARCHIVE_FOLDER_ID', () => {
  let sentTo = null;
  let fetchedFileId = null;

  const mockFile = (inArchive, trashed) => ({
    isTrashed: () => trashed,
    getParents: () => {
      let yielded = false;
      return {
        hasNext: () => !yielded,
        next: () => {
          yielded = true;
          return { getId: () => (inArchive ? 'REAL_ARCHIVE_FOLDER' : 'OTHER_FOLDER') };
        }
      };
    },
    getBlob: () => ({ getAs: () => ({ mockPdfBlob: true }) })
  });

  // Case 1: authoritative row has PDF inside ARCHIVE_FOLDER_ID — must send to authoritative row emails, ignoring payload
  const ctxGood = loadVm(['DeadLetterQueue.gs'], {
    getConfig_: () => ({ ARCHIVE_FOLDER_ID: 'REAL_ARCHIVE_FOLDER' }),
    completionCc_: () => 'advisor@uw.edu',
    mailOptions_: (o) => o,
    findRowByEvaluationId_: () => ({
      evaluationId: 'EVAL-1001',
      profEmail: 'real-prof@uw.edu',
      taEmail: 'real-ta@uw.edu',
      finalPdfFileId: 'AUTH_PDF_123'
    }),
    DriveApp: {
      getFileById: (id) => {
        fetchedFileId = id;
        return mockFile(true, false);
      }
    },
    GmailApp: {
      sendEmail: (to) => { sentTo = to; }
    },
    generateAndDistributePdf_: () => { throw new Error('Should not regenerate when archived PDF is valid'); }
  });

  ctxGood.executeCompletionRetry_({
    evaluationId: 'EVAL-1001',
    subject: 'Completed',
    body: 'Body',
    fileId: 'EXFIL_SENSITIVE_FILE_999',
    profEmail: 'attacker@evil.com',
    taEmail: 'attacker2@evil.com'
  });
  assert.strictEqual(fetchedFileId, 'AUTH_PDF_123', 'Must load authoritative finalPdfFileId, never payload.fileId');
  assert.strictEqual(sentTo, 'real-prof@uw.edu,real-ta@uw.edu', 'Must email authoritative row recipients, never payload emails');

  // Case 2: file outside ARCHIVE_FOLDER_ID must NOT be attached/emailed — falls back safely to PDF regeneration
  let regeneratedFor = null;
  const ctxOutside = loadVm(['DeadLetterQueue.gs'], {
    getConfig_: () => ({ ARCHIVE_FOLDER_ID: 'REAL_ARCHIVE_FOLDER' }),
    completionCc_: () => 'advisor@uw.edu',
    mailOptions_: (o) => o,
    findRowByEvaluationId_: () => ({
      evaluationId: 'EVAL-1002',
      profEmail: 'real-prof@uw.edu',
      taEmail: 'real-ta@uw.edu',
      finalPdfFileId: 'SENSITIVE_OTHER_FILE'
    }),
    DriveApp: { getFileById: () => mockFile(false, false) },
    GmailApp: {
      sendEmail: () => { throw new Error('Must never attach/email file outside ARCHIVE_FOLDER_ID'); }
    },
    generateAndDistributePdf_: (arg) => { regeneratedFor = arg.evaluationId; return { success: true }; }
  });
  ctxOutside.executeCompletionRetry_({ evaluationId: 'EVAL-1002' });
  assert.strictEqual(regeneratedFor, 'EVAL-1002', 'Must fall back to regenerating PDF instead of attaching non-archive file');
});

// --- SEC-07: Remove state-mutating GET admin actions ---

test('SEC-07: WebApp handleRequest_ refuses ?action=regen and ?action=regen_pdf even for admin', () => {
  const webAppSrc = readGs('WebApp.gs');
  assert(!webAppSrc.includes('function handleRegenToken_'), 'handleRegenToken_ must be removed');
  assert(!webAppSrc.includes('function handleRegenPdf_'), 'handleRegenPdf_ must be removed');

  const ctx = loadVm(['WebApp.gs'], {
    getConfig_: () => ({ APP_URL: 'https://script.google.com/a/macros/uw.edu/s/test/exec' }),
    isAdminUser_: () => true,
    activeEmail_: () => 'gpc@uw.edu',
    logWarn_: () => {},
    ContentService: {
      MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
      createTextOutput: (txt) => ({
        body: txt,
        setMimeType: function () { return this; }
      })
    }
  });

  const r1 = JSON.parse(ctx.handleRequest_({ parameter: { action: 'regen', evalId: 'EVAL-1001' } }).body);
  assert.strictEqual(r1.success, false);
  assert(/Google Sheets/i.test(r1.error));

  const r2 = JSON.parse(ctx.handleRequest_({ parameter: { action: 'regen_pdf', evalId: 'EVAL-1001' } }).body);
  assert.strictEqual(r2.success, false);
  assert(/Google Sheets/i.test(r2.error));
});

test('SEC-07: SheetAdmin exposes owner-only regeneratePdfPrompt in onOpen menu', () => {
  const adminSrc = readGs('SheetAdmin.gs');
  assert(adminSrc.includes("addItem('Regenerate PDF for Evaluation', 'regeneratePdfPrompt')"));
  const fnStart = adminSrc.indexOf('function regeneratePdfPrompt()');
  assert(fnStart !== -1, 'regeneratePdfPrompt must be defined');
  assert(adminSrc.slice(fnStart, fnStart + 120).includes('assertOwner_()'), 'regeneratePdfPrompt must enforce assertOwner_()');
});

// --- SEC-16: Rotate Secure_Token on Stage 3 prof_sign ---

test('SEC-16: submitForm rotates Secure_Token on Stage 3 prof_sign too', () => {
  const webAppSrc = readGs('WebApp.gs');
  const start = webAppSrc.indexOf('function submitForm(');
  const slice = webAppSrc.slice(start, start + 2600);
  assert(!slice.includes("action !== 'prof_sign'"), 'shouldRotateToken must NOT exclude prof_sign');
  assert(slice.includes('const shouldRotateToken = !!C_().SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE;'));
});

// ===========================================================================
// Wave AW Part 2 (P1 — High): Capped token auto-extension, Last_Draft_Date, ErrorView leak
// ===========================================================================

test('AW2-TE1: ensureRowAccessibleForVerifiedUser_ caps token auto-extensions at MAX_TOKEN_AUTO_EXTENSIONS_', () => {
  let updates = [];
  const ctx = loadVm(['Config.gs', 'Security.gs'], {
    getConfig_: () => ({ ADMIN_EMAIL: 'gpc@uw.edu', TOKEN_TTL_DAYS: 14 }),
    computeTokenExpiryIso_: () => '2099-01-01T00:00:00.000Z',
    updateRow_: (r, u) => updates.push(u),
    logEvent_: () => {},
    logWarn_: () => {},
    activeEmail_: () => 'prof@uw.edu'
  });

  const row = {
    rowNum: 2,
    evaluationId: 'EVAL-1',
    term: 'AUT26',
    status: 'PROF_EVAL_PENDING',
    tokenExpiry: '2020-01-01T00:00:00.000Z',
    dataPayload: { tokenAutoExtendCount: 2 }
  };
  // 3rd extension succeeds and increments tokenAutoExtendCount -> 3
  const r3 = ctx.ensureRowAccessibleForVerifiedUser_(row, 'PROF_EVAL_PENDING', 'prof@uw.edu');
  assert.strictEqual(r3.ok, true);
  assert.strictEqual(r3.expiredCapped, false);
  assert.strictEqual(row.dataPayload.tokenAutoExtendCount, 3);

  // 4th expired attempt is capped and refused
  row.tokenExpiry = '2020-01-01T00:00:00.000Z';
  const r4 = ctx.ensureRowAccessibleForVerifiedUser_(row, 'PROF_EVAL_PENDING', 'prof@uw.edu');
  assert.strictEqual(r4.ok, false);
  assert.strictEqual(r4.expiredCapped, true);
});

test('AW2-TE2: WebApp omits evalId and stranger stage/role hints from unauthorized ErrorView and tracks Last_Draft_Date separately', () => {
  const webSrc = readGs('WebApp.gs');
  assert(webSrc.includes("lastDraftDate: 'Last_Draft_Date'"), 'COL_MAP_ maps Last_Draft_Date separately from Last_Action_Date');
  assert(webSrc.includes('lastDraftDate: savedIso'), 'saveDraftData writes Last_Draft_Date without touching Last_Action_Date');
  assert(webSrc.includes('const isRowParticipant = Boolean('), 'Active-stage unauthorized ErrorView hides role/email hints from non-participants');
  assert(!webSrc.includes('evalId: row.evaluationId'), 'Unauthorized ErrorView never leaks row.evaluationId');
});

// ===========================================================================
// Wave AW Part 3 (P2 — Medium): Formula injection, OOXML macro rejection, folder check, Alerting escape
// ===========================================================================

test('SEC-18 & AW3-TE1: sanitizeSheetCell_, OOXML macro validation, Time sheets folder check, PDF scrub/private & Alerting escape', () => {
  const webCtx = loadVm(['WebApp.gs'], {});
  assert.strictEqual(webCtx.sanitizeSheetCell_('=CMD()'), "'=CMD()");
  assert.strictEqual(webCtx.sanitizeSheetCell_('@foo'), "'@foo");
  assert.strictEqual(webCtx.sanitizeSheetCell_('Normal'), 'Normal');

  assert(readGs('Logs.gs').includes('sanitizeSheetRow_'), 'Logs.gs sanitizes rows');
  assert(readGs('DeadLetterQueue.gs').includes('sanitizeSheetRow_'), 'DeadLetterQueue.gs sanitizes rows');
  assert(readGs('AuditLog.gs').includes('sanitizeSheetRow_'), 'AuditLog.gs sanitizes rows');

  // Timesheet OOXML check rejects macro-enabled vbaProject.bin and accepts clean [Content_Types].xml
  let fakeZipNames = ['[Content_Types].xml', 'word/vbaProject.bin'];
  const tsCtx = loadVm(['Timesheet.gs'], {
    sanitizeInput_: (s) => String(s || ''),
    Utilities: {
      base64Decode: () => [0x50, 0x4B, 0x03, 0x04, 0x14, 0x00],
      newBlob: (b, m, n) => ({ bytes: b, mime: m, name: n }),
      unzip: () => fakeZipNames.map(n => ({ getName: () => n }))
    }
  });
  const badDocx = tsCtx.checkTimesheetFile_({ name: 'macro.docx', data: 'UEsDBBQ=' });
  assert(badDocx.error && /Macro-enabled/i.test(badDocx.error), 'checkTimesheetFile_ must reject OOXML containing vbaProject.bin');

  fakeZipNames = ['[Content_Types].xml', 'word/document.xml'];
  const goodDocx = tsCtx.checkTimesheetFile_({ name: 'clean.docx', data: 'UEsDBBQ=' });
  assert(!goodDocx.error && goodDocx.ext === 'docx', 'checkTimesheetFile_ accepts clean OOXML');

  const tsSrc = readGs('Timesheet.gs');
  assert(tsSrc.includes('inTimesheetFolder') && tsSrc.includes('DriveApp.Access.PRIVATE'), 'Timesheet.gs checks Time sheets parent folder and sets PRIVATE sharing');
  const pdfSrc = readGs('PdfEngine.gs');
  assert(pdfSrc.includes('wipeDoc.getBody().clear()') && pdfSrc.includes('DriveApp.Access.PRIVATE'), 'PdfEngine scrubs temp Doc before trashing and locks PDF private');
  assert(readGs('Alerting.gs').includes('escAlert(a.message)'), 'Alerting.gs HTML-escapes alert fields');
});

// ===========================================================================
// Wave AW Part 4 (P3 — Hardening): Scope minimization & token-free DLQ
// ===========================================================================

test('AW4-TE1: appsscript.json drops script.external_request; DLQ stores zero live tokens/bodies and rebuilds from live row on retry', () => {
  const manifest = JSON.parse(readGs('appsscript.json'));
  assert(!manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.external_request'),
    'appsscript.json must not request unused script.external_request scope');

  // Verify failed invite & completion emails enqueue only minimal metadata (no token, no htmlBody, no emailParams)
  const queued = [];
  const sent = [];
  let failSend = true;
  let liveRow = {
    evaluationId: 'EVAL-AW4-1',
    status: 'PROF_EVAL_PENDING',
    secureToken: 'LIVE_FRESH_SECRET_TOKEN_999',
    courseCode: 'ANTH 201',
    term: 'Autumn 2026',
    profName: 'Dr. Jane Doe',
    profEmail: 'prof@uw.edu',
    taName: 'Sam TA',
    taEmail: 'ta@uw.edu'
  };

  const ctx = loadVm(['EmailEngine.gs', 'DeadLetterQueue.gs'], {
    getConfig_: () => ({
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
      ADMIN_EMAIL: 'gpc@uw.edu',
      GPC_NAME: 'Ben Marwick',
      EVAL_MINUTES: 10,
      COMPLETION_CC_EMAIL: ''
    }),
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' },
    Utilities: { formatDate: () => 'Fri, Dec 18' },
    dueDateForStep_: () => new Date('2026-12-18T00:00:00Z'),
    normEmail_: (s) => String(s || '').trim().toLowerCase(),
    logError_: () => {},
    logInfo_: () => {},
    enqueueDeadLetter_: (action, payload) => { queued.push({ action, payload }); },
    findRowByEvaluationId_: (id) => (id === liveRow.evaluationId ? liveRow : null),
    GmailApp: {
      sendEmail: (to, subject, body, opts) => {
        if (failSend) throw new Error('Transient Gmail quota');
        sent.push({ to, subject, body, htmlBody: opts && opts.htmlBody });
      }
    }
  });

  ctx.enqueueDeadLetter_ = (action, payload) => { queued.push({ action, payload }); };

  const r1 = ctx.sendProfEvaluationInvite_({
    evaluationId: 'EVAL-AW4-1',
    token: 'OLD_SECRET_TOKEN_111',
    courseCode: 'ANTH 201',
    term: 'Autumn 2026',
    profName: 'Dr. Jane Doe',
    profEmail: 'prof@uw.edu',
    taName: 'Sam TA'
  });
  assert.strictEqual(r1.success, false);
  assert.strictEqual(queued.length, 1);
  const q1Json = JSON.stringify(queued[0].payload);
  assert(!q1Json.includes('OLD_SECRET_TOKEN_111'), 'DLQ payload must NEVER retain live Secure_Token');
  assert(!q1Json.includes('htmlBody') && !q1Json.includes('emailParams'), 'DLQ payload must NEVER store rendered email bodies');
  assert.strictEqual(queued[0].payload.evaluationId, 'EVAL-AW4-1');
  assert.strictEqual(queued[0].payload.stage, 'PROF_EVAL_PENDING');

  // Failed completion email also stores zero body/fileId/recipients in DLQ
  ctx.sendCompletionEmail_('prof@uw.edu', 'ta@uw.edu', { mockPdf: true }, liveRow);
  assert.strictEqual(queued.length, 2);
  const q2Json = JSON.stringify(queued[1].payload);
  assert(!q2Json.includes('htmlBody') && !q2Json.includes('fileId') && !q2Json.includes('prof@uw.edu'),
    'SEND_COMPLETION DLQ payload must omit body, fileId, and recipients');

  // Retry rebuilds invite using live row's current fresh token
  failSend = false;
  ctx.executeEmailRetry_(queued[0].payload);
  assert.strictEqual(sent.length, 1);
  assert(sent[0].htmlBody.includes('LIVE_FRESH_SECRET_TOKEN_999'), 'Retry must rebuild link from current live master row token');
  assert(!sent[0].htmlBody.includes('OLD_SECRET_TOKEN_111'), 'Retry must not use old token');

  // Retry skips cleanly if evaluation already advanced past queued stage
  liveRow.status = 'COMPLETED';
  const skipRes = ctx.executeEmailRetry_(queued[0].payload);
  assert.strictEqual(skipRes.skipped, true, 'Retry skips stale invite once evaluation progressed');
  assert.strictEqual(sent.length, 1, 'No duplicate stale email sent');
});

console.log('\nWave AW Parts 1-4 (TA Evaluation): ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
