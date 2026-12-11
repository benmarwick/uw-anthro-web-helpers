'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const APP_DIR = path.join(__dirname, '..');
const readApp = (name) => fs.readFileSync(path.join(APP_DIR, name), 'utf8');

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
    encodeURIComponent,
    decodeURIComponent,
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' },
    Utilities: {
      formatDate: (d) => new Date(d).toISOString().slice(0, 10)
    }
  }, extras || {});
  vm.createContext(ctx);
  files.forEach((f) => vm.runInContext(readApp(f), ctx, { filename: f }));
  return ctx;
}

console.log('Wave AW Part 1 Security Tests (Graduate Review)');

// --- SEC-03: Decouple global isAdmin_() from external TA Allocation sheet ---

test('SEC-03: Config.gs declares ADDITIONAL_ADMIN_EMAILS and isAdmin_ does NOT trust syncedAdvisorEmailsSafe_', () => {
  const cfgSrc = readApp('Config.gs');
  assert(cfgSrc.includes('ADDITIONAL_ADMIN_EMAILS:'), 'Config.gs must declare ADDITIONAL_ADMIN_EMAILS');

  const secSrc = readApp('Security.gs');
  const isAdminStart = secSrc.indexOf('function isAdmin_(email)');
  const isAdminEnd = secSrc.indexOf('\nfunction ', isAdminStart + 10);
  const isAdminBody = secSrc.slice(isAdminStart, isAdminEnd);
  assert(!isAdminBody.includes('syncedAdvisorEmailsSafe_'), 'isAdmin_() must not consult external TA Allocation sheet');
  assert(isAdminBody.includes('localScriptAdminEmails_'), 'isAdmin_() must support local ScriptProperties GPR_ADMIN_EMAILS');

  const props = { GPR_ADMIN_EMAILS: 'localadmin@uw.edu' };
  const ctx = loadVm(['Security.gs'], {
    PDF_FIELDS_: { student: [], advisor: [] },
    C_: () => ({
      ADMIN_EMAIL: 'advisor@uw.edu',
      GPC_EMAIL: 'gpc@uw.edu',
      ADDITIONAL_ADMIN_EMAILS: 'chair@uw.edu',
      TESTING_MODE: false,
      TESTING_BYPASS_EMAILS: []
    }),
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => props[k] || '' })
    },
    CacheService: {
      getScriptCache: () => ({ get: () => JSON.stringify(['external-attacker@uw.edu']), put: () => {} })
    },
    normEmail_: (e) => String(e || '').trim().toLowerCase()
  });

  assert.strictEqual(ctx.isAdmin_('advisor@uw.edu'), true);
  assert.strictEqual(ctx.isAdmin_('chair@uw.edu'), true);
  assert.strictEqual(ctx.isAdmin_('localadmin@uw.edu'), true);
  assert.strictEqual(ctx.isAdmin_('external-attacker@uw.edu'), false, 'External TA Allocation sheet must not grant Graduate Review admin access');
});

// --- SEC-04: CoreEmail URL allowlist & GpaTodosPage XSS hardening ---

test('SEC-04: CoreEmail safeEmailUrlCore_ blocks javascript:/data: in inline markdown links, CTA, and footer', () => {
  const ctx = loadVm(['CoreEmail.gs']);
  assert.strictEqual(ctx.safeEmailUrlCore_('https://uw.edu/anthro'), 'https://uw.edu/anthro');
  assert.strictEqual(ctx.safeEmailUrlCore_('mailto:gpc@uw.edu'), 'mailto:gpc@uw.edu');
  assert.strictEqual(ctx.safeEmailUrlCore_('javascript:alert(1)'), '');
  assert.strictEqual(ctx.safeEmailUrlCore_('data:text/html,evil'), '');

  const renderedBad = ctx.renderInline_('[Click](javascript:alert(1))', true);
  assert(!renderedBad.includes('<a '), 'renderInline_ must not render anchor for javascript: URL');
  assert(!renderedBad.includes('javascript:'), 'javascript: scheme must not appear in rendered HTML');

  const renderedGood = ctx.renderInline_('[Portal](https://script.google.com/macros/s/test/exec)', true);
  assert(renderedGood.includes('href="https://script.google.com/macros/s/test/exec"'));
});

test('SEC-04: zero esc()-in-inline-JS-handler patterns remain across Graduate Review HTML templates', () => {
  const htmlFiles = fs.readdirSync(APP_DIR).filter((f) => f.endsWith('.html'));
  const offenders = [];
  const re = /on(?:click|change|input|keydown)="[^"\r\n]*\\?'\s*\+\s*esc\(/i;
  htmlFiles.forEach((f) => {
    const lines = readApp(f).split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (re.test(line)) offenders.push(f + ':' + (idx + 1));
    });
  });
  assert.deepStrictEqual(offenders, [], 'Found inline JS handler interpolating esc(): ' + offenders.join(', '));
});

// --- SEC-05: AdvisingService input validation & attachment URL allowlist ---

test('SEC-05: AdvisingService advIsoDate_, advSafeUrl_, advSafeDriveId_, and advParseAttachments_ reject malicious values', () => {
  const ctx = loadVm(['AdvisingService.gs'], {
    C_: () => ({ SHEETS: {} })
  });

  // advIsoDate_ returns '' on unparseable / injection strings
  assert.strictEqual(ctx.advIsoDate_('2026-12-10'), '2026-12-10');
  assert.strictEqual(ctx.advIsoDate_("');alert(1);//"), '');
  assert.strictEqual(ctx.advIsoDate_('not-a-date'), '');

  // advSafeUrl_ & advSafeDriveId_
  assert.strictEqual(ctx.advSafeUrl_('https://drive.google.com/file/d/abc123/view'), 'https://drive.google.com/file/d/abc123/view');
  assert.strictEqual(ctx.advSafeUrl_('javascript:alert(1)'), '');
  assert.strictEqual(ctx.advSafeDriveId_('1AbC_dEf-90'), '1AbC_dEf-90');
  assert.strictEqual(ctx.advSafeDriveId_('abc" onclick="alert(1)'), '');

  // advParseAttachments_ strips malicious URLs and malformed file IDs
  const parsed = ctx.advParseAttachments_({
    Attachments_JSON: JSON.stringify([
      { fileId: '1GoodFileId_12345', fileName: 'committee.pdf', url: 'https://drive.google.com/file/d/1GoodFileId_12345/view' },
      { fileId: 'bad"id', fileName: 'xss.pdf', url: 'javascript:alert(1)' }
    ])
  });
  assert.strictEqual(parsed.length, 1);
  assert.strictEqual(parsed[0].fileId, '1GoodFileId_12345');
});

test('SEC-05: quickAddGpaMeetingNote rejects invalid studentEmail, meetingDate, and todo dueDate', () => {
  const ctx = loadVm(['AdvisingService.gs'], {
    assertAdminOrGpc_: () => 'advisor@uw.edu',
    advWithLock_: (fn) => fn(),
    advEnsureSheetHeaders_: () => {},
    nowIso_: () => '2026-12-10T12:00:00.000Z',
    getSheetCached_: () => ({
      getLastRow: () => 1,
      getLastColumn: () => 5,
      getRange: () => ({ getValues: () => [['Note_ID']], setValues: () => {} })
    }),
    readTable_: () => [],
    C_: () => ({ SHEETS: { STUDENTS: 'Students', GPA_MEETING_NOTES: 'GPA_Meeting_Notes', GPA_TODO_ITEMS: 'GPA_Todo_Items' } })
  });

  assert.throws(() => ctx.quickAddGpaMeetingNote({
    studentEmail: "bad@evil.com');alert(1)//",
    noteText: 'Met with student'
  }), /@uw\.edu/i);

  assert.throws(() => ctx.quickAddGpaMeetingNote({
    studentEmail: 'stu@uw.edu',
    meetingDate: "2026-01-01');alert(1)//",
    noteText: 'Met with student'
  }), /YYYY-MM-DD/i);

  assert.throws(() => ctx.quickAddGpaMeetingNote({
    studentEmail: 'stu@uw.edu',
    meetingDate: '2026-12-10',
    noteText: 'Met with student',
    todos: [{ taskText: 'Submit form', dueDate: 'not-a-date' }]
  }), /YYYY-MM-DD/i);
});

// ===========================================================================
// Wave AW Part 2 (P1 — High): Recusal fail-closed, SEC-11..15, post-release guards
// ===========================================================================

test('SEC-12: commentVisibility_(REVISED_AFTER_RELEASE).student is false until re-checked', () => {
  const ctx = loadVm(['CoreStates.gs'], {});
  assert.strictEqual(ctx.commentVisibility_('REVISED_AFTER_RELEASE').student, false, 'Unmoderated post-release revision must not be visible to student');
  assert.strictEqual(ctx.commentVisibility_('RELEASED').student, true);
  assert.strictEqual(ctx.commentVisibility_('STUDENT_ONLY').student, true);
});

test('SEC-14: gpcRecusedFor_ fails closed when Students row is missing and honors recusal when present', () => {
  const ctx = loadVm(['Security.gs'], {
    PDF_FIELDS_: { student: ['a'], advisor: ['b'], gpc: ['c'] },
    C_: () => ({ GPC_EMAIL: 'gpc@uw.edu', ALTERNATE_EMAIL: 'alt@uw.edu', SHEETS: { REVIEWS: 'Reviews' } }),
    normEmail_: (e) => String(e || '').trim().toLowerCase(),
    splitList_: (v) => String(v || '').split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean),
    readTable_: () => [],
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) }
  });
  // Missing student / empty object -> FAILS CLOSED (returns true -> routes to alternate reviewer, NOT GPC)
  assert.strictEqual(ctx.gpcRecusedFor_({}), true, 'Empty student object must fail closed');
  assert.strictEqual(ctx.gpcRecusedFor_({ Email: 'missing@uw.edu' }), true, 'Student missing Advisor_Emails/Chair_Email must fail closed');
  assert.strictEqual(ctx.reviewerFor_({}), 'alt@uw.edu', 'Missing student routes to alternate reviewer');
  // Explicit non-recused student -> returns false
  assert.strictEqual(ctx.gpcRecusedFor_({ Email: 'ok@uw.edu', Advisor_Emails: 'other@uw.edu', Chair_Email: '' }), false);
  // Explicit recused student -> returns true
  assert.strictEqual(ctx.gpcRecusedFor_({ Email: 'adv@uw.edu', Advisor_Emails: 'gpc@uw.edu', Chair_Email: '' }), true);
});

test('SEC-11, SEC-13, SEC-15 & post-release guards wired across RosterImport, CourseFeedback, Reviews & GpaTodosPage', () => {
  const rosterSrc = readApp('RosterImport.gs');
  assert(rosterSrc.includes('function assertCoInstructorNotRecusedGpc_('), 'RosterImport defines assertCoInstructorNotRecusedGpc_');
  assert(rosterSrc.includes('assertCoInstructorNotRecusedGpc_(r, [email])'), 'addCoInstructor enforces GPC recusal check');
  assert(rosterSrc.includes("action: 'addCoInstructor'") && rosterSrc.includes("action: 'saveInstructor'") && rosterSrc.includes("action: 'saveInstructorsBatch'"), 'RosterImport emits Audit_Log events');

  const cfSrc = readApp('CourseFeedback.gs');
  assert(cfSrc.includes("if (r.Status === 'NOT_MY_COURSE' || r.Status === 'REISSUED')"), 'loadRequestForInstructor_ short-circuits NOT_MY_COURSE/REISSUED');
  assert(cfSrc.includes("Status: 'NOT_MY_COURSE', Not_Mine_By: a.email, Not_Mine_Suggested: cleanSuggested, Secure_Token: '', Token_Expiry: ''"), 'notMyCourse clears Secure_Token & Token_Expiry');
  assert(cfSrc.includes("Status: 'REISSUED', Secure_Token: '', Token_Expiry: ''"), 'reissueRequest clears Secure_Token & Token_Expiry');
  const closeFn = cfSrc.slice(cfSrc.indexOf('function closeFollowup('), cfSrc.indexOf('function recordWindow_('));
  assert(!closeFn.includes('splitList_(s.Advisor_Emails)'), 'closeFollowup removes Advisor_Emails bypass');
  const synthFn = cfSrc.slice(cfSrc.indexOf('function saveSynthesis('), cfSrc.indexOf('function normFeedbackYear_('));
  assert(synthFn.includes('if (r.Released_At) throw new Error'), 'saveSynthesis blocks editing already-released records');
  const coordFn = cfSrc.slice(cfSrc.indexOf('function coordinatorSummary('));
  assert(coordFn.includes('postAdvisorStages') && coordFn.includes('gpcRecusedFor_(s)'), 'coordinatorSummary gates recommendedRating to PROGRAM_PENDING+ with recusal filter');

  const revSrc = readApp('Reviews.gs');
  assert(revSrc.includes("field: 'calibrationNotes', source: 'programViewData'"), 'programViewData logs CONFIDENTIAL_READ on non-empty calibrationNotes');
  assert(revSrc.includes("if (x.r.Status !== 'PROGRAM_PENDING')"), 'saveProgramStage enforces PROGRAM_PENDING');

  assert(readApp('GpaTodosPage.html').includes('id="gpaVisibilityDisclosure"'), 'GpaTodosPage renders explicit advising visibility disclosure');
});

// ===========================================================================
// Wave AW Part 3 (P2 — Medium): Formula injection, CV/PDF/postMessage/email hardening, LockService
// ===========================================================================

test('SEC-18 & AW3-GR1: sanitizeSheetCell_, Drive scrub/private, uploadCv hardening, postMessage nonce, CoreEmail/Alerting & LockService', () => {
  const sheetsCtx = loadVm(['Sheets.gs'], {});
  assert.strictEqual(sheetsCtx.sanitizeSheetCell_('=HYPERLINK("http://evil")'), "'=HYPERLINK(\"http://evil\")");
  assert.strictEqual(sheetsCtx.sanitizeSheetCell_('\t+1'), "'\t+1");
  assert.strictEqual(sheetsCtx.sanitizeSheetCell_('Safe text'), 'Safe text');
  assert.strictEqual(sheetsCtx.sanitizeSheetCell_(123), 123);

  assert(readApp('Logs.gs').includes('sanitizeSheetRow_'), 'Logs.gs sanitizes rows on append & prune');
  assert(readApp('AuditLog.gs').includes('sanitizeSheetRow_'), 'AuditLog.gs sanitizes rows on append');
  assert(readApp('DeadLetterQueue.gs').includes('sanitizeSheetRow_'), 'DeadLetterQueue.gs sanitizes rows on append & prune');
  assert(readApp('RosterImport.gs').includes('sanitizeSheetRow_') && readApp('RosterImport.gs').includes('withGprScriptLock_'), 'RosterImport sanitizes kept rows and locks importMyGradPrefill');

  const pdfSrc = readApp('PdfEngine.gs');
  assert(pdfSrc.includes('gprSetDriveFilePrivate_(file)') && pdfSrc.includes('gprScrubAndTrashTempDoc_(doc.getId())'), 'PdfEngine locks PDFs private and scrubs temp Docs');

  const webSrc = readApp('WebApp.gs');
  const cvSlice = webSrc.slice(webSrc.indexOf('function uploadCv('), webSrc.indexOf('function getGprParticipantOpenItems_('));
  assert(cvSlice.includes('checkRateLimit_') && cvSlice.includes('0x25') && cvSlice.includes('gprSetDriveFilePrivate_') && cvSlice.includes('prevCvId') && cvSlice.includes('withGprScriptLock_'),
    'uploadCv enforces rate limit, %PDF- magic bytes, PRIVATE sharing, superseded CV cleanup, and LockService');

  const rosterHtml = readApp('RosterPage.html');
  assert(rosterHtml.includes('BRIDGE_WINDOWS') && rosterHtml.includes('e.source !== BRIDGE_WINDOWS.mygrad') && rosterHtml.includes('Import MyGrad Student Roster?'),
    'RosterPage binds postMessage to opened window, nonce, pending flag, and explicit confirmation');

  // CoreEmail CF-5 does not render untrusted suggested text through renderInline_
  const emailCtx = loadVm(['CoreEmail.gs'], {});
  const cf5 = emailCtx.renderEmailTemplate_('CF-5', {
    course: 'ANTH 201', quarter: 'Autumn 2026', instructorName: 'Prof A',
    suggested: '[Click here](https://evil.example) <script>alert(1)</script>',
    rosterUrl: 'https://script.google.com/a/macros/uw.edu/s/x/exec', dueLong: 'Dec 18'
  }, { firstName: 'GPC', gpcName: 'GPC', privacyUrl: 'https://www.washington.edu/online/privacy/', reference: 'REF' });
  assert(!cf5.html.includes('href="https://evil.example"') && !cf5.html.includes('<script>'), 'CF-5 must not render markdown links or HTML from untrusted suggested text');

  assert(readApp('Alerting.gs').includes('escAlert(a.message)'), 'Alerting.gs HTML-escapes alert fields');
  assert(readApp('Automation.gs').includes('withGprScriptLock_'), 'dailyRun acquires ScriptLock');
  assert(readApp('CourseFeedback.gs').includes('withGprScriptLock_'), 'CourseFeedback mutators acquire ScriptLock');
  assert(readApp('Reviews.gs').includes('withGprScriptLock_'), 'Reviews mutators acquire ScriptLock');
});

// ===========================================================================
// Wave AW Part 4 (P3 — Hardening): XFrameOptionsMode.DEFAULT & Unicode line-separator escaping
// ===========================================================================

test('AW4-GR1: WebApp.gs escapes \\u2028/\\u2029 in dataJson and enforces XFrameOptionsMode.DEFAULT on message_ and roleGate_', () => {
  const webSrc = readApp('WebApp.gs');
  const pageFn = webSrc.slice(webSrc.indexOf('function page_('), webSrc.indexOf('function getGprLoadTimingScript_('));
  assert(pageFn.includes(".replace(/\\u2028/g, '\\\\u2028')") && pageFn.includes(".replace(/\\u2029/g, '\\\\u2029')"),
    'page_ escapes U+2028 and U+2029 in t.dataJson');

  const msgFn = webSrc.slice(webSrc.indexOf('function message_('), webSrc.indexOf('var GPR_STAFF_PAGES_'));
  assert(msgFn.includes('setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT)'),
    'message_ sets explicit XFrameOptionsMode.DEFAULT');

  const gateFn = webSrc.slice(webSrc.indexOf('function roleGate_('), webSrc.indexOf('function uwSaveAdvancedPreference('));
  assert(gateFn.includes('setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT)'),
    'roleGate_ sets explicit XFrameOptionsMode.DEFAULT');
});

console.log('\nWave AW Parts 1-4 (Graduate Review): ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
