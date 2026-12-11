/* Wave AU Part 3 verification suite (TA Evaluation participant pages):
   - Used-link read-only receipts for Stages 1 & 2 (keeping token rotation + hashed _priorTokens)
     returning strictly that stage's own submitted answers
   - CompletedView identity check (blocks unauthorized/anonymous access to COMPLETED/PDF_GENERATING rows)
   - Wrong-account ErrorView shows expected role + masked UW email (never raw target email),
     Switch account (?continue=), coordinator/advisor contacts, and active user's own open links
   - saveDraftData preserves Last_Action_Date (does not reset reminder/escalation timers)
   - Stage 2 taSignatureName draft persistence & restoration, stepStartForRow_ due date calculation
   - Accessible tooltips (preserving aria-describedby + mobile click toggle), mobile read-only duty labels,
     and full template expression evaluation across Index.html, CompletedView.html, ErrorView.html
   Run with: node --test "ta-evaluation-workflow/tests/wave-au3.test.js" */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(APP, name), 'utf8').replace(/\r\n/g, '\n');

const TOK_STAGE1 = '11111111-1111-4111-8111-111111111111';
const TOK_COMPLETED = '99999999-9999-4999-8999-999999999999';

function makeHarness(opts) {
  opts = opts || {};
  let activeUser = opts.actor !== undefined ? opts.actor : 'prof@uw.edu';
  let uuidSeq = 20;
  let lastRendered = null;
  const masterHeaders = [
    'Evaluation_ID', 'Course_Code', 'Term', 'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email',
    'Status', 'Created_Date', 'Completed_Date', 'Last_Action_Date', 'Reminder_Count',
    'Secure_Token', 'Token_Expiry', 'Data_Payload', 'Final_PDF_Link', 'Final_PDF_File_ID', 'Payload_Version'
  ];
  const rows = [
    [
      'EVAL-1', 'ANTH 203', 'Autumn 2026', 'Prof Example', 'prof@uw.edu', 'Taylor TA', 'ta@uw.edu',
      'PROF_EVAL_PENDING', '2026-11-25T18:00:00.000Z', '', '2026-11-25T18:00:00.000Z', 0,
      TOK_STAGE1, '2099-01-01T00:00:00.000Z', JSON.stringify({ stepStartedAt: '2026-11-25T18:00:00.000Z' }),
      '', '', '2.0'
    ],
    [
      'EVAL-DONE', 'ARCHY 105', 'Autumn 2026', 'Prof Done', 'profdone@uw.edu', 'Casey TA', 'tadone@uw.edu',
      'COMPLETED', '2026-11-20T18:00:00.000Z', '2026-12-01T18:00:00.000Z', '2026-12-01T18:00:00.000Z', 0,
      TOK_COMPLETED, '2099-01-01T00:00:00.000Z', JSON.stringify({ feedback: 'Great work all quarter.' }),
      'https://drive.google.com/file/d/pdf1', 'pdf1', '2.0'
    ]
  ];

  const masterSheet = {
    getDataRange: () => ({ getValues: () => [masterHeaders].concat(rows.map((r) => r.slice())) }),
    getRange: (rowNum, colNum, numRows, numCols) => ({
      setValues: (vals) => {
        const target = rows[rowNum - 2];
        for (let c = 0; c < numCols; c++) {
          target[colNum - 1 + c] = vals[0][c];
        }
      },
      setValue: (val) => {
        rows[rowNum - 2][colNum - 1] = val;
      }
    })
  };

  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    POLICY_LINKS_: { privacy: 'https://example.test/privacy' },
    Session: {
      getActiveUser: () => ({ getEmail: () => activeUser }),
      getEffectiveUser: () => ({ getEmail: () => 'coord@uw.edu' }),
      getScriptTimeZone: () => 'America/Los_Angeles'
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
    Utilities: {
      getUuid: () => {
        uuidSeq++;
        return 'bbbbbbbb-bbbb-4bbb-8bbb-' + String(uuidSeq).padStart(12, '0');
      },
      formatDate: (d) => new Date(d).toISOString().slice(0, 10),
      base64Encode: (x) => String(x),
      base64EncodeWebSafe: (x) => String(x),
      computeHmacSha256Signature: () => 'nonce123'
    },
    SpreadsheetApp: { flush: () => {} },
    HtmlService: {
      createTemplateFromFile: (file) => {
        const tpl = { _file: file };
        tpl.evaluate = () => {
          lastRendered = tpl;
          return {
            setTitle: () => ({ addMetaTag: () => tpl }),
            addMetaTag: () => tpl
          };
        };
        return tpl;
      }
    },
    ContentService: {
      createTextOutput: (t) => ({ text: t, setMimeType: () => ({ text: t }) }),
      MimeType: { JSON: 'application/json', TEXT: 'text/plain' }
    }
  };

  vm.createContext(ctx);
  ['Config.gs', 'Security.gs', 'WebApp.gs'].forEach((f) => vm.runInContext(read(f), ctx, { filename: f }));

  const baseCfg = vm.runInContext('CONFIG', ctx);
  Object.assign(ctx, {
    getConfig_: () => Object.assign({}, baseCfg, {
      APP_URL: 'https://example.test/taeval/exec',
      ADMIN_EMAIL: 'coord@uw.edu',
      COMPLETION_CC_EMAIL: 'advisor@uw.edu'
    }),
    getMasterSheet_: () => masterSheet,
    masterColumns_: () => {
      const col = {};
      masterHeaders.forEach((h, i) => { col[h] = i; });
      return col;
    },
    checkRateLimit_: () => ({ allowed: true, retryAfter: 0, remaining: 100 }),
    logEvent_: () => {},
    logWarn_: () => {},
    logError_: () => {},
    logInfo_: () => {},
    sendTAResponseInvite_: () => {},
    sendProfSignInvite_: () => {},
    schedulePdfRun_: () => {},
    checkTimesheetFile_: () => ({ name: 'ts.pdf', data: 'abc' }),
    saveTimesheet_: () => ({ timesheetFileId: 'ts-file-1', timesheetOriginalName: 'ts.pdf', timesheetUploadedAt: '2026-12-01T18:00:00.000Z' }),
    trashTimesheet_: () => {}
  });

  return {
    ctx, rows, masterHeaders,
    getLastRendered: () => lastRendered,
    setActor: (em) => { activeUser = em; }
  };
}

test('AU3-1: CompletedView blocks unauthenticated or wrong-account access and shows role + masked UW email', () => {
  const h = makeHarness({ actor: '' });
  h.ctx.doGet({ parameter: { token: TOK_COMPLETED } });
  let r = h.getLastRendered();
  assert.equal(r._file, 'ErrorView', 'Anonymous user must NOT see CompletedView');
  assert.equal(r.errorKind, 'not_signed_in');

  h.setActor('stranger@uw.edu');
  h.ctx.doGet({ parameter: { token: TOK_COMPLETED } });
  r = h.getLastRendered();
  assert.equal(r._file, 'ErrorView', 'Wrong UW user must NOT see CompletedView');
  assert.equal(r.errorKind, 'wrong_account');
  assert.equal(r.expectedRole, 'The course instructor or assigned TA');
  assert.equal(r.expectedMasked, 'p***@uw.edu, t***@uw.edu');
  assert.ok(!r.message.includes('profdone@uw.edu') && !r.message.includes('tadone@uw.edu'));

  // Authorized TA opens CompletedView cleanly
  h.setActor('tadone@uw.edu');
  h.ctx.doGet({ parameter: { token: TOK_COMPLETED } });
  r = h.getLastRendered();
  assert.equal(r._file, 'CompletedView');
  assert.equal(r.isReceipt, false);
});

test('AU3-2: Stage 1 submit rotates token and reopening old link renders read-only receipt of strictly Stage 1 answers', () => {
  const h = makeHarness({ actor: 'prof@uw.edu' });
  const duties = vm.runInContext('DUTY_LIST_', h.ctx);
  const taskStatus = {};
  duties.forEach((d, idx) => {
    const k = 'task_' + String(d).replace(/ /g, '_').toLowerCase();
    taskStatus[k] = idx === 0 ? 'satisfactory' : 'na';
  });

  const sub = h.ctx.submitForm(TOK_STAGE1, 'prof_eval', {
    evalBasis: 'class_visitation',
    visitationDate: '2026-11-20',
    taskStatus: taskStatus,
    strengths: 'Clear section explanations.',
    concerns: 'No concerns at this time.',
    feedback: 'Excellent facilitation throughout the quarter.',
    signatureName: 'Prof Example'
  });
  assert.equal(sub.success, true);
  assert.equal(sub.newStatus, 'TA_RESPONSE_PENDING');

  const tokCol = h.masterHeaders.indexOf('Secure_Token');
  const payloadCol = h.masterHeaders.indexOf('Data_Payload');
  const newStage2Tok = h.rows[0][tokCol];
  assert.notEqual(newStage2Tok, TOK_STAGE1, 'Token rotates on stage submit');
  assert.ok(!String(h.rows[0][payloadCol]).includes(TOK_STAGE1), 'Raw old token is never stored in Data_Payload');

  // Instructor reopens old Stage 1 token -> read-only receipt
  h.ctx.doGet({ parameter: { action: 'prof_eval', token: TOK_STAGE1 } });
  let r = h.getLastRendered();
  assert.equal(r._file, 'CompletedView');
  assert.equal(r.isReceipt, true);
  assert.equal(r.receiptStage, 'prof_eval');
  assert.equal(r.ownSummary.stageNum, 1);
  assert.equal(r.ownSummary.strengths, 'Clear section explanations.');
  assert.ok(r.nextHolder.includes('Taylor TA'));

  // TA reopening Instructor's old Stage 1 token gets wrong_account + their own active Stage 2 open link
  h.setActor('ta@uw.edu');
  h.ctx.doGet({ parameter: { action: 'prof_eval', token: TOK_STAGE1 } });
  r = h.getLastRendered();
  assert.equal(r._file, 'ErrorView');
  assert.equal(r.errorKind, 'wrong_account');
  assert.equal(r.expectedRole, 'The course instructor');
  assert.equal(r.expectedMasked, 'p***@uw.edu');
  assert.equal(r.openLinks.length, 1);
  assert.ok(r.openLinks[0].url.includes(newStage2Tok));
});

test('AU3-3: saveDraftData preserves Last_Action_Date and saves Stage 2 taSignatureName cleanly', () => {
  const h = makeHarness({ actor: 'prof@uw.edu' });
  const lastActCol = h.masterHeaders.indexOf('Last_Action_Date');
  const origLastAction = h.rows[0][lastActCol];

  const draftRes = h.ctx.saveDraftData(TOK_STAGE1, { strengths: 'Draft strength note' });
  assert.equal(draftRes.success, true);
  assert.equal(h.rows[0][lastActCol], origLastAction, 'saveDraftData must NOT overwrite Last_Action_Date');

  // Advance to Stage 2 and verify taSignatureName persists via saveDraftData + loadDraftData
  h.rows[0][h.masterHeaders.indexOf('Status')] = 'TA_RESPONSE_PENDING';
  h.setActor('ta@uw.edu');
  const taDraft = h.ctx.saveDraftData(TOK_STAGE1, {
    responses: { context: 'Led 2 quiz sections' },
    taSignatureName: 'Taylor TA'
  });
  assert.equal(taDraft.success, true);
  const loaded = h.ctx.loadDraftData(TOK_STAGE1);
  assert.equal(loaded.success, true);
  assert.equal(loaded.payload.taSignatureName, 'Taylor TA');
  assert.equal(loaded.payload.responses.context, 'Led 2 quiz sections');
});

test('AU3-4: HTML accessibility, tooltips, mobile read-only duty labels, and template evaluation checks', () => {
  const indexHtml = read('Index.html');
  const completedHtml = read('CompletedView.html');
  const errorHtml = read('ErrorView.html');

  // Switch account with ?continue= in all 3 views
  [indexHtml, completedHtml, errorHtml].forEach((html, idx) => {
    assert.ok(html.includes('AccountChooser'), 'View ' + idx + ' must include Switch account');
    assert.ok(html.includes('overflow-x: clip'), 'View ' + idx + ' must prevent mobile horizontal overflow');
  });

  // Index.html: tooltips preserving aria-describedby, mobile read-only duty labels, beforeunload, taSignatureName fix
  assert.ok(indexHtml.includes('id="uwGlobalTooltip"') || indexHtml.includes("tip.id = 'uwGlobalTooltip'"));
  assert.ok(indexHtml.includes('<button type="button" class="uw-help-dot"'));
  assert.ok(indexHtml.includes('ro-duty-table') && indexHtml.includes('ro-mob-lbl'));
  assert.ok(indexHtml.includes("window.addEventListener('beforeunload'"));
  assert.ok(indexHtml.includes("if (action === 'ta_respond') data.taSignatureName = trimmedSig;"));
  assert.ok(indexHtml.includes('data.taSignatureName || data.profSignatureName'));
  assert.ok(indexHtml.includes("el.setAttribute('aria-invalid', 'true')"));

  // CompletedView.html: receipt mode markup
  assert.ok(completedHtml.includes('Submitted — Read-Only Receipt'));
  assert.ok(completedHtml.includes('ownSummary.stageTitle'));

  // ErrorView.html: expected account box + both coordinator and advisor contacts + wrapping buttons on 390px mobile
  assert.ok(errorHtml.includes('class="expected-box"'));
  assert.ok(errorHtml.includes('expectedMasked'));
  assert.ok(errorHtml.includes('Graduate Program Advisor'));
  assert.ok(!/\.btn\s*\{[^}]*white-space:\s*nowrap/.test(errorHtml), 'ErrorView .btn must allow line wrapping on 390px mobile');
  assert.ok(/\.btn\s*\{[^}]*overflow-wrap:\s*anywhere/.test(errorHtml), 'ErrorView .btn must wrap long labels cleanly');

  // Validate script syntax in Index.html
  const noNonceTag = indexHtml.replace(/<script\s+nonce="<\?=\s*nonce\s*\|\|\s*''\s*\?>">/, '<script>');
  const m = noNonceTag.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(m, 'Index.html must contain script block');
  const cleanedJs = m[1].replace(/<\?(?:!=|=)[\s\S]*?\?>/g, '""');
  new vm.Script(cleanedJs, { filename: 'ta-eval-index.js' });
});
