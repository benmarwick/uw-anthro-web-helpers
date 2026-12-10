/* Wave AU Part 2 verification suite (Graduate Review participant pages):
   - Used-link read-only receipts (keeping token rotation + hashed Prior_Tokens_JSON)
     returning strictly that stage's own answers (zero cross-stage/confidential leaks)
   - Co-advisor fix: AR-15 confirmation email to other co-advisor + "Your co-advisor [Name] submitted on [date]"
   - Unified wrong-account / invalid-link screen (role + masked UW email + Switch account + contact + open items)
   - Course Feedback split rate-limit bucket (cf_save vs cf_submit), server draft autosave, stepper, inline validation
   - Advisor Annual Review 4-section layout + Policy 3.7 rating definitions
   - Common.html dialog focus trap/a11y, tooltip aria-describedby preservation, mobile CSS & template evaluation guard
   Run with: node --test "grad-progress-review-workflow/app/tests/wave-au2.test.js" */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(APP, name), 'utf8').replace(/\r\n/g, '\n');

const TOK_STUDENT = '11111111-1111-4111-8111-111111111111';
const TOK_ADVISOR = '22222222-2222-4222-8222-222222222222';
const TOK_CF = '33333333-3333-4333-8333-333333333333';
const TOK_OTHER_CF = '44444444-4444-4444-8444-444444444444';

function makeHarness(opts) {
  opts = opts || {};
  let activeUser = opts.actor || 'student1@uw.edu';
  const tables = {};
  const confidential = [];
  const sentEmails = [];
  const rateCalls = [];
  let uuidSeq = 10;

  const S = {
    STUDENTS: 'Students',
    REVIEWS: 'Reviews',
    REQUESTS: 'Feedback_Requests',
    ENROLLMENTS: 'Enrollments',
    COMMENTS: 'Course_Feedback',
    FOLLOWUPS: 'Followups',
    RECORDS: 'Feedback_Records',
    SCHEDULE: 'CF_Schedule',
    CONFIDENTIAL: 'Confidential'
  };

  function seed(name, rows) {
    tables[name] = (rows || []).map((r, i) => Object.assign({ _row: i + 2 }, r));
  }

  seed(S.STUDENTS, [
    {
      Email: 'student1@uw.edu', Name: 'Jordan Student', Preferred_First: 'Jordan',
      Program: 'PHD', Subfield: 'Archaeology', Status: 'ACTIVE', Entry_Quarter: 'AUT2024',
      Advisor_Emails: 'adv1@uw.edu, adv2@uw.edu', Chair_Email: 'adv1@uw.edu'
    }
  ]);
  seed(S.REVIEWS, [
    {
      Review_ID: 'AR-2027-01', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD',
      Student_Email: 'student1@uw.edu', Advisor_Emails: 'adv1@uw.edu, adv2@uw.edu', Chair_Email: 'adv1@uw.edu',
      Status: 'STUDENT_PENDING', Due_Date: '2027-04-15',
      Secure_Token: TOK_STUDENT, Token_Expiry: '2099-01-01T00:00:00.000Z',
      Student_Payload: '{}', Advisor_Payload: '{}', Program_Payload: '{}', Response_Payload: '{}',
      Development_Payload: '{}', Prior_Tokens_JSON: ''
    }
  ]);
  seed(S.REQUESTS, [
    {
      Request_ID: 'REQ-1', Quarter: 'AUT2026', Offering: 'ANTH 501',
      Instructor_Names: 'Prof Target', Instructor_Emails: 'targetprof@uw.edu',
      Status: 'SENT', Secure_Token: TOK_CF, Token_Expiry: '2099-01-01T00:00:00.000Z', Due_Date: '2099-01-01'
    },
    {
      Request_ID: 'REQ-2', Quarter: 'AUT2026', Offering: 'ARCHY 502',
      Instructor_Names: 'Prof Viewer', Instructor_Emails: 'viewerprof@uw.edu',
      Status: 'SENT', Secure_Token: TOK_OTHER_CF, Token_Expiry: '2099-01-01T00:00:00.000Z', Due_Date: '2099-01-01'
    }
  ]);
  seed(S.ENROLLMENTS, [
    { Quarter: 'AUT2026', Student_Email: 'student1@uw.edu', Curric: 'ARCHY', Course_Number: '502', Request_Key: 'ARCHY 502' }
  ]);
  seed(S.COMMENTS, []);
  seed(S.RECORDS, []);
  seed(S.SCHEDULE, []);

  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    Session: {
      getActiveUser: () => ({ getEmail: () => activeUser }),
      getEffectiveUser: () => ({ getEmail: () => 'gpc@uw.edu' })
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {}, deleteProperty: () => {} }) },
    Utilities: {
      getUuid: () => {
        uuidSeq++;
        return 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(uuidSeq).padStart(12, '0');
      }
    },
    SpreadsheetApp: { flush: () => {} },
    HtmlService: {
      createTemplateFromFile: (file) => ({ _file: file, evaluate: () => ({ setTitle: () => ({ addMetaTag: () => ({ setXFrameOptionsMode: () => ({}) }) }) }) }),
      createHtmlOutputFromFile: (name) => ({ getContent: () => read(name + '.html') }),
      XFrameOptionsMode: { DEFAULT: 'DEFAULT' }
    }
  };

  vm.createContext(ctx);
  [
    'Config.gs', 'CoreDates.gs', 'CoreDirectory.gs', 'CoreRecords.gs', 'CoreStates.gs',
    'CoreEmail.gs', 'PdfEngine.gs', 'Security.gs', 'Reviews.gs', 'CourseFeedback.gs', 'WebApp.gs'
  ].forEach((f) => vm.runInContext(read(f), ctx, { filename: f }));

  const baseCfg = vm.runInContext('CONFIG', ctx);
  // Override I/O helpers cleanly after loading .gs files
  Object.assign(ctx, {
    C_: () => Object.assign({}, baseCfg, {
      APP_URL: 'https://example.test/gr/exec',
      GPC_EMAIL: 'gpc@uw.edu',
      GPC_NAME: 'Coordinator Person',
      ADMIN_EMAIL: 'advisor@uw.edu',
      ALTERNATE_EMAIL: 'alt@uw.edu',
      SHEETS: S
    }),
    normEmail_: (s) => String(s || '').trim().toLowerCase(),
    splitList_: (s) => String(s || '').split(/[,;\r\n]+/).map((x) => x.trim().toLowerCase()).filter(Boolean),
    newId_: (p) => p + '-TEST-' + (++uuidSeq),
    nowIso_: () => '2027-04-10T18:00:00.000Z',
    todayIso_: () => '2027-04-10',
    readTable_: (name) => (tables[name] || []).slice(),
    invalidateTable_: () => {},
    ensureSheetColumns_: () => {},
    findOne_: (name, col, val) => (tables[name] || []).find((r) => String(r[col] || '') === String(val || '')) || null,
    findRows_: (name, col, val) => (tables[name] || []).filter((r) => String(r[col] || '') === String(val || '')),
    appendObjects_: (name, list) => {
      tables[name] = tables[name] || [];
      list.forEach((o) => tables[name].push(Object.assign({ _row: tables[name].length + 2 }, o)));
    },
    updateRow_: (name, rowNum, fields) => {
      const row = (tables[name] || []).find((r) => r._row === rowNum);
      if (row) Object.assign(row, fields);
    },
    parseJson_: (raw, fb) => {
      if (!raw) return fb !== undefined ? fb : {};
      if (typeof raw === 'object') return raw;
      try { return JSON.parse(raw); } catch (e) { return fb !== undefined ? fb : {}; }
    },
    jsonCell_: (obj) => JSON.stringify(obj || {}),
    writeConfidential_: (reviewId, stage, key, val) => {
      confidential.push({ reviewId, stage, key, val });
    },
    confidentialFieldsFor_: (reviewId, keys) => {
      const out = {};
      confidential.forEach((c) => {
        if (c.reviewId === reviewId && keys.indexOf(c.key) !== -1) out[c.key] = c.val;
      });
      return out;
    },
    checkRateLimit_: (id, action, max) => {
      rateCalls.push({ id, action, max });
      return { allowed: true };
    },
    sendTemplate_: (tplId, to, name, params, refId) => {
      sentEmails.push({ tplId, to, name, params, refId });
    },
    appUrl_: (params) => {
      const qs = Object.keys(params || {}).map((k) => k + '=' + encodeURIComponent(params[k])).join('&');
      return 'https://example.test/gr/exec' + (qs ? ('?' + qs) : '');
    },
    firstNameFor_: (em) => String(em || '').split('@')[0],
    logEvent_: () => {},
    logWarn_: () => {},
    logError_: () => {},
    activeStudentsForRequest_: () => tables[S.ENROLLMENTS] || []
  });

  return {
    ctx, tables, sentEmails, rateCalls,
    setActor: (em) => { activeUser = em; }
  };
}

test('AU2-1: Student submit rotates token and reopening old student link returns read-only receipt of strictly own answers', () => {
  const h = makeHarness({ actor: 'student1@uw.edu' });
  const res = h.ctx.saveReviewStage(TOK_STUDENT, {
    status: 'All on-file info accurate.',
    research: 'Completed fieldwork chapter.',
    nextPlan: [{ category: 'research', goal: 'Submit paper' }],
    gpcOnly: 'Private student note for GPC only',
    signatureName: 'Jordan Student'
  }, true);
  assert.equal(res.ok, true);
  assert.equal(res.next, 'ADVISOR_PENDING');

  const row = h.tables.Reviews[0];
  assert.notEqual(row.Secure_Token, TOK_STUDENT, 'Active token must still rotate');
  assert.ok(row.Prior_Tokens_JSON && !row.Prior_Tokens_JSON.includes(TOK_STUDENT), 'Prior_Tokens_JSON stores hashed token, never raw token');

  // Reopening the old student token as the student opens a read-only receipt
  const receipt = h.ctx.loadReview(TOK_STUDENT);
  assert.equal(receipt.isReceipt, true);
  assert.equal(receipt.readOnly, true);
  assert.equal(receipt.receiptStage, 'student');
  assert.equal(receipt.submittedByCoAdvisor, false);
  assert.equal(receipt.nextHolder, 'your faculty advisor(s)');
  assert.equal(receipt.ownAnswers.research, 'Completed fieldwork chapter.');
  assert.equal(receipt.ownAnswers.gpcOnly, 'Private student note for GPC only');
  assert.equal(receipt.advisor, undefined, 'Receipt must not include later stage payloads');

  // uploadCv must reject a used receipt token
  assert.throws(() => h.ctx.uploadCv({ token: TOK_STUDENT, cv: {} }), /Only the student can upload a CV/);

  // Unrelated wrong account opening the used student token gets role + masked UW email (never raw student email)
  h.setActor('unrelated@uw.edu');
  const deniedUnrelated = h.ctx.loadReview(TOK_STUDENT);
  assert.ok(deniedUnrelated.error);
  assert.equal(deniedUnrelated.errorContext.code, 'wrong_account');
  assert.equal(deniedUnrelated.errorContext.expectedRole, 'The graduate student');
  assert.equal(deniedUnrelated.errorContext.expectedMasked, 's***@uw.edu');
  assert.ok(!JSON.stringify(deniedUnrelated.errorContext).includes('student1@uw.edu'), 'Must never leak raw student email to unrelated user');
  assert.equal(deniedUnrelated.errorContext.openItems.length, 0);

  // Student's advisor opening the student link sees masked student email AND their own open Advisor Annual Review item
  h.setActor('adv1@uw.edu');
  const deniedAdv = h.ctx.loadReview(TOK_STUDENT);
  assert.equal(deniedAdv.errorContext.expectedMasked, 's***@uw.edu');
  assert.equal(deniedAdv.errorContext.openItems.length, 1);
  assert.ok(deniedAdv.errorContext.openItems[0].label.includes('Advisor Annual Review'));
});

test('AU2-2: Co-advisor submission emails AR-15 to other co-advisor and shared link opens read-only co-advisor receipt without student gpcOnly', () => {
  const h = makeHarness({ actor: 'student1@uw.edu' });
  h.ctx.saveReviewStage(TOK_STUDENT, {
    status: 'Confirmed.',
    research: 'Drafted chapter 2.',
    nextPlan: [{ category: 'research', goal: 'Finish chapter 3' }],
    gpcOnly: 'Confidential student-only GPC note',
    signatureName: 'Jordan Student'
  }, true);

  const advisorToken = h.tables.Reviews[0].Secure_Token;
  h.sentEmails.length = 0;

  // Co-advisor 1 submits advisor stage
  h.setActor('adv1@uw.edu');
  const advRes = h.ctx.saveReviewStage(advisorToken, {
    meetingDate: '2027-04-08',
    accomplishments: 'Strong chapter draft and conference talk.',
    recommendedRating: 'Satisfactory',
    advisingChallenges: 'Advisor note for GPC/student',
    signatureName: 'Prof One'
  }, true);
  assert.equal(advRes.ok, true);
  assert.equal(advRes.next, 'PROGRAM_PENDING');

  // AR-15 confirmation email sent ONLY to adv2 (not adv1) with the submitted advisor token link
  const ar15 = h.sentEmails.filter((e) => e.tplId === 'AR-15');
  assert.equal(ar15.length, 1);
  assert.equal(ar15[0].to, 'adv2@uw.edu');
  assert.equal(ar15[0].params.submittedByName, 'Prof One');
  assert.ok(ar15[0].params.url.includes(advisorToken));

  // Co-advisor 2 opens the original shared link -> read-only receipt naming co-advisor 1
  h.setActor('adv2@uw.edu');
  const coReceipt = h.ctx.loadReview(advisorToken);
  assert.equal(coReceipt.isReceipt, true);
  assert.equal(coReceipt.readOnly, true);
  assert.equal(coReceipt.receiptStage, 'advisor');
  assert.equal(coReceipt.submittedByCoAdvisor, true);
  assert.equal(coReceipt.submittedByName, 'Prof One');
  assert.equal(coReceipt.ownAnswers.accomplishments, 'Strong chapter draft and conference talk.');
  assert.equal(coReceipt.ownAnswers.advisingChallenges, 'Advisor note for GPC/student');
  assert.equal(coReceipt.ownAnswers.gpcOnly, undefined, 'Advisor receipt must NEVER include student gpcOnly note');
  assert.ok(!JSON.stringify(coReceipt).includes('Confidential student-only GPC note'));
});

test('AU2-3: AR-7 template remains byte-for-byte identical regardless of rating or letter content', () => {
  const h = makeHarness();
  const common = { firstName: 'Jordan', gpcName: 'Ben Marwick', gpcEmail: 'gpc@uw.edu', adminEmail: 'advisor@uw.edu' };
  const a = h.ctx.renderEmailTemplate_('AR-7', { ackDueLong: 'June 1, 2027', url: 'https://example.test/gr/exec?t=abc', gpcName: 'Ben Marwick', rating: 'Satisfactory' }, common);
  const b = h.ctx.renderEmailTemplate_('AR-7', { ackDueLong: 'June 1, 2027', url: 'https://example.test/gr/exec?t=abc', gpcName: 'Ben Marwick', rating: 'Unsatisfactory', letterText: 'Alert' }, common);
  assert.deepEqual(a, b);
});

test('AU2-4: CourseFeedback wrong-account returns role + masked email + viewer open items, and splits rate-limit buckets', () => {
  const h = makeHarness({ actor: 'viewerprof@uw.edu' });
  const denied = h.ctx.loadFeedbackPage(TOK_CF);
  assert.ok(denied.error);
  assert.equal(denied.errorContext.code, 'wrong_account');
  assert.equal(denied.errorContext.expectedRole, 'The course instructor(s) for ANTH 501');
  assert.equal(denied.errorContext.expectedMasked, 't***@uw.edu');
  assert.ok(!JSON.stringify(denied.errorContext).includes('targetprof@uw.edu'), 'Must never leak target instructor email');
  assert.ok(denied.errorContext.switchUrl.includes('AccountChooser?continue='));
  assert.equal(denied.errorContext.openItems.length, 1);
  assert.ok(denied.errorContext.openItems[0].label.includes('ARCHY 502'));

  // Split rate-limit buckets: cf_save vs cf_submit
  h.ctx.saveFeedbackPage(TOK_OTHER_CF, { students: { 'student1@uw.edu': { contact: 'not_enough' } }, signature: '' }, false);
  h.ctx.saveFeedbackPage(TOK_OTHER_CF, { students: { 'student1@uw.edu': { contact: 'not_enough' } }, signature: 'Prof Viewer' }, true);
  assert.equal(h.rateCalls[0].action, 'cf_save');
  assert.equal(h.rateCalls[1].action, 'cf_submit');
});

test('AU2-5: Participant HTML, Common.html, Styles.html, and template evaluation checks', () => {
  const indexHtml = read('Index.html');
  const fbHtml = read('FeedbackForm.html');
  const homeHtml = read('Home.html');
  const msgHtml = read('Message.html');
  const commonHtml = read('Common.html');
  const stylesHtml = read('Styles.html');

  // Index.html: sectioned advisor annual form + Policy 3.7 rating definitions + receipt view + unified header/errors
  assert.ok(indexHtml.includes('var ADVISOR_ANNUAL_SECTIONS = ['));
  assert.ok(indexHtml.includes('UW Graduate School Policy 3.7 Rating Definitions:'));
  assert.ok(indexHtml.includes('function renderReceiptView(m)'));
  assert.ok(indexHtml.includes('uwRenderHeaderAccount('));
  assert.ok(indexHtml.includes('uwRenderParticipantError('));

  // FeedbackForm.html: stepper + server draft autosave + button.uw-help-dot + inline validation
  assert.ok(fbHtml.includes('<ol class="uw-stepper"'));
  assert.ok(fbHtml.includes('function flushServerDraftSave()'));
  assert.ok(fbHtml.includes('id="cfAutosaveStamp"'));
  assert.ok(fbHtml.includes('<button type="button" class="uw-help-dot"'));
  assert.ok(fbHtml.includes('function validateBeforeSubmit()'));
  assert.ok(fbHtml.includes('uwRenderParticipantError('));

  // Home.html & Message.html: unified header with Switch account + open items
  assert.ok(homeHtml.includes('uwRenderHeaderAccount('));
  assert.ok(msgHtml.includes('AccountChooser') && msgHtml.includes('Your open items'));

  // Common.html: dialog focus trap, aria-labelledby/describedby, danger default focus Cancel, tooltip aria-describedby preservation, table scroll
  assert.ok(commonHtml.includes("aria-labelledby', 'uwDlgTitle'"));
  assert.ok(commonHtml.includes("aria-describedby', 'uwDlgBody'"));
  assert.ok(commonHtml.includes("ev.key === 'Tab'"));
  assert.ok(commonHtml.includes('(opts.danger ? cancel : ok).focus()'));
  assert.ok(commonHtml.includes('prevFocus.focus()'));
  assert.ok(commonHtml.includes("split(/\\s+/).filter(function (id) { return id && id !== 'uwGlobalTooltip'; })"));
  assert.ok(commonHtml.includes('button.uw-help-dot[data-tip]'));
  assert.ok(commonHtml.includes('class="uw-table-scroll"'));

  // Styles.html: mobile rules & touch targets
  assert.ok(stylesHtml.includes('overflow-x: clip'));
  assert.ok(stylesHtml.includes('button.uw-help-dot { width: 28px; height: 28px;'));
  assert.ok(stylesHtml.includes('.rating-defs'));

  // Script syntax checks
  [indexHtml, fbHtml, homeHtml, commonHtml].forEach((html, i) => {
    const scripts = [];
    const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      scripts.push(m[1].replace(/<\?(?:!=|=)[\s\S]*?\?>/g, '{}'));
    }
    new vm.Script(scripts.join('\n'), { filename: 'page_' + i + '.js' });
  });

  // Template expression guard across all 4 participant HTML pages
  const tplCtx = {
    viewerEmail: 'stu@uw.edu',
    pageUrl: 'https://example.test/gr/exec?t=abc',
    text: 'Notice text',
    adminEmail: 'advisor@uw.edu',
    gpcEmail: 'gpc@uw.edu',
    openItems: [{ label: 'Annual Review', detail: '2027', href: 'https://example.test/gr/exec?t=abc' }],
    dataJson: '{}',
    include_: () => '',
    renderGprStaffBack_: () => '',
    encodeURIComponent
  };
  vm.createContext(tplCtx);
  ['Index.html', 'FeedbackForm.html', 'Home.html', 'Message.html'].forEach((fileName) => {
    const html = read(fileName);
    const re = /<\?(?:!=|=)([\s\S]*?)\?>/g;
    let m;
    let count = 0;
    while ((m = re.exec(html)) !== null) {
      const expr = m[1].trim();
      if (expr.includes('msgSwitch')) continue; // defined in scriptlet <? var msgSwitch = ... ?>
      if (expr.includes('openItems[i]')) continue; // defined in scriptlet loop
      count++;
      vm.runInContext('(' + expr + ')', tplCtx, { filename: fileName + '#tpl' + count });
    }
    assert.ok(count > 0, fileName + ' must contain template expressions');
  });
});
