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
    Utilities: {
      formatDate: () => '20261210-120000'
    }
  }, extras || {});
  vm.createContext(ctx);
  files.forEach((f) => vm.runInContext(readApp(f), ctx, { filename: f }));
  return ctx;
}

console.log('Wave AW Part 1 Security Tests (TA Allocation)');

// --- SEC-01: Privileged role config & GPC-only mutations ---

test('SEC-01: assertGpc_ allows current GPC and rejects non-GPC admins', () => {
  let currentActor = 'gpc@uw.edu';
  const settings = {
    GPC_EMAIL: 'gpc@uw.edu',
    ADVISOR_EMAIL: 'advisor@uw.edu',
    ADMIN_EMAILS: ['gpc@uw.edu', 'advisor@uw.edu', 'staff@uw.edu']
  };
  const ctx = loadVm(['Config.gs'], {
    Session: { getActiveUser: () => ({ getEmail: () => currentActor }) },
    getSettings_: () => settings
  });
  ctx.getSettings_ = () => settings;
  assert.strictEqual(ctx.assertGpc_(settings), 'gpc@uw.edu');

  currentActor = 'advisor@uw.edu';
  assert.throws(() => ctx.assertGpc_(settings), /only the Graduate Program Coordinator/i);

  currentActor = 'staff@uw.edu';
  assert.throws(() => ctx.assertGpc_(settings), /only the Graduate Program Coordinator/i);
});

test('SEC-01: saveGpcSettings rejects non-GPC and blocks silent ADVISOR_EMAIL blanking', () => {
  const upserted = {};
  let currentActor = 'advisor@uw.edu';
  const liveSettings = {
    GPC_NAME: 'Current GPC',
    GPC_EMAIL: 'gpc@uw.edu',
    ADVISOR_EMAIL: 'advisor@uw.edu',
    ADMIN_EMAILS: ['gpc@uw.edu', 'advisor@uw.edu']
  };
  const ctx = loadVm(['Config.gs', 'LaunchService.gs'], {
    Session: { getActiveUser: () => ({ getEmail: () => currentActor }) },
    SpreadsheetApp: { flush: () => {} },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    upsertSetting_: (k, v) => { upserted[k] = v; liveSettings[k] = v; },
    invalidateSettingsCache_: () => {},
    logAudit_: () => {}
  });
  ctx.getSettings_ = () => Object.assign({}, liveSettings);
  ctx.assertAdmin_ = () => currentActor;
  ctx.upsertSetting_ = (k, v) => { upserted[k] = v; liveSettings[k] = v; };
  ctx.invalidateSettingsCache_ = () => {};
  ctx.logAudit_ = () => {};
  ctx.senderDisplayName_ = () => 'Current GPC';

  // Non-GPC cannot take over GPC_EMAIL
  assert.throws(() => ctx.saveGpcSettings({ gpcName: 'Attacker', gpcEmail: 'advisor@uw.edu' }), /Graduate Program Coordinator/i);

  // Current GPC cannot silently blank ADVISOR_EMAIL without allowBlankAdvisor: true
  currentActor = 'gpc@uw.edu';
  assert.throws(() => ctx.saveGpcSettings({ gpcName: 'Current GPC', gpcEmail: 'gpc@uw.edu', advisorEmail: '' }), /allowBlankAdvisor|Graduate Program Advisor/i);

  // Explicit opt-in allows clearing ADVISOR_EMAIL
  const ok = ctx.saveGpcSettings({ gpcName: 'Current GPC', gpcEmail: 'gpc@uw.edu', advisorEmail: '', allowBlankAdvisor: true });
  assert.strictEqual(ok.success, true);
  assert.strictEqual(ok.advisorEmail, '');
});

test('SEC-01: setSafeModeEmailOnly, promoteDryRunCycleToLive, and cleanupDryRunCycle enforce GPC-only auth', () => {
  const launchSrc = readApp('LaunchService.gs');
  const dryRunSrc = readApp('LegacyDryRunImporter.gs');

  const safeModeFn = launchSrc.slice(launchSrc.indexOf('function setSafeModeEmailOnly('), launchSrc.indexOf('function setSafeModeEmailOnly(') + 450);
  assert(safeModeFn.includes('assertGpc_'), 'setSafeModeEmailOnly must enforce assertGpc_');

  const promoteFn = dryRunSrc.slice(dryRunSrc.indexOf('function promoteDryRunCycleToLive('), dryRunSrc.indexOf('function promoteDryRunCycleToLive(') + 450);
  assert(promoteFn.includes('assertGpc_'), 'promoteDryRunCycleToLive must enforce assertGpc_');

  const cleanupFn = dryRunSrc.slice(dryRunSrc.indexOf('function cleanupDryRunCycle('), dryRunSrc.indexOf('function cleanupDryRunCycle(') + 450);
  assert(cleanupFn.includes('assertGpc_'), 'cleanupDryRunCycle must enforce assertGpc_');
});

// --- SEC-04: XSS & URL Injection Hardening ---

test('SEC-04: safeHref_ allows safe URLs and rejects javascript:, data:, and disallowed hosts', () => {
  const ctx = loadVm(['Config.gs']);
  assert.strictEqual(ctx.safeHref_('https://docs.google.com/spreadsheets/d/abc123/edit'), 'https://docs.google.com/spreadsheets/d/abc123/edit');
  assert.strictEqual(ctx.safeHref_('javascript:alert(1)'), '');
  assert.strictEqual(ctx.safeHref_('JAVASCRIPT:alert(1)'), '');
  assert.strictEqual(ctx.safeHref_('data:text/html,<script>alert(1)</script>'), '');
  assert.strictEqual(ctx.safeHref_('vbscript:msgbox(1)'), '');
  assert.strictEqual(ctx.safeHref_('http://example.com'), '');
  assert.strictEqual(ctx.safeHref_('http://example.com', { allowHttp: true }), 'http://example.com');
  assert.strictEqual(ctx.safeHref_('mailto:gpc@uw.edu', { allowMailto: true }), 'mailto:gpc@uw.edu');
  assert.strictEqual(ctx.safeHref_('https://evil.example/sheet', { googleDocsOnly: true }), '');
  assert.strictEqual(ctx.safeHref_('https://docs.google.com/spreadsheets/d/xyz', { googleDocsOnly: true }), 'https://docs.google.com/spreadsheets/d/xyz');
  assert.strictEqual(ctx.safeHref_('https://drive.google.com/file/d/xyz/view', { googleDocsOnly: true }), 'https://drive.google.com/file/d/xyz/view');
});

test('SEC-04: EmailRenderer el_() renders plain text when URL scheme is unsafe', () => {
  const ctx = loadVm(['Config.gs', 'EmailRenderer.gs']);
  const safeRes = ctx.el_('Open Portal', 'https://script.google.com/macros/s/abc/exec');
  assert(safeRes.html.includes('<a href="https://script.google.com/macros/s/abc/exec"'));
  const badRes = ctx.el_('Click me', 'javascript:alert(1)');
  assert(!badRes.html.includes('<a '), 'Unsafe URL must not produce an anchor tag');
  assert(!badRes.html.includes('javascript:'), 'Unsafe URL must be stripped');
  assert(badRes.html.includes('Click me'));
});

test('SEC-04: EvaluationBridge submitSafeModeTaResponse rejects non-Google-Docs / javascript: timesheet URLs', () => {
  const bridgeSrc = readApp('EvaluationBridge.gs');
  const start = bridgeSrc.indexOf('function submitSafeModeTaResponse(');
  const slice = bridgeSrc.slice(start, start + 1400);
  assert(slice.includes('googleDocsOnly: true'), 'submitSafeModeTaResponse must validate timesheetUrl with googleDocsOnly');
});

test('SEC-04: zero esc()-in-inline-JS-handler patterns remain across TA Allocation HTML templates', () => {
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

test('SEC-04: CurationPage.html esc() escapes single quotes and WebApp.gs exposes window.uwSafeHref', () => {
  const curation = readApp('CurationPage.html');
  assert(curation.includes(".replace(/'/g,'&#39;')"), 'CurationPage esc() must escape single quotes');
  const webApp = readApp('WebApp.gs');
  assert(webApp.includes('window.uwSafeHref=function('), 'WebApp.gs must provide window.uwSafeHref');
});

// --- SEC-08: Authoritative instructor allowlist for faculty course actions ---

test('SEC-08: submitFacultyCourseAction & confirmCoursesNoChangeBatch reject arbitrary students and ignore spoofed names', () => {
  const appended = [];
  let actorEmail = 'student@uw.edu';
  const facultyDirectory = {
    gradReviewInstructors: [
      { Email: 'prof.smith@uw.edu', Name: 'Dr. Jane Smith' }
    ],
    peopleDirectory: [],
    extraInstructors: []
  };
  const assignments = [
    { Course_Code: 'ANTH 213', Instructor_Email: 'prof.smith@uw.edu', Instructor_Name: 'Dr. Jane Smith' }
  ];
  const courses = [
    { Course_Code: 'ANTH 213', Lead_Instructors: 'prof.smith@uw.edu' },
    { Course_Code: 'ARCHY 205', Lead_Instructors: 'other.prof@uw.edu' }
  ];
  const ctx = loadVm(['Config.gs', 'FacultyUpdateService.gs'], {
    assertUwUser_: () => actorEmail,
    isAdminEmail_: (em) => em === 'gpc@uw.edu',
    resolveInstructorDirectory_: () => facultyDirectory,
    readTabObjects_: (tab) => {
      if (tab === 'Assignments') return assignments;
      if (tab === 'Courses') return courses;
      if (tab === 'Faculty_Change_Requests') return [];
      if (tab === 'Cycles') return [{ Cycle_ID: '2027-28', Faculty_Review_Due: '' }];
      return [];
    },
    getSettings_: () => ({ ACTIVE_CYCLE_ID: '2027-28' }),
    appendTabObject_: (_tab, rec) => appended.push(rec),
    getTab_: () => ({
      getLastRow: () => 1,
      getRange: () => ({ setValues: (rows) => rows.forEach((r) => appended.push(r)) })
    }),
    logAudit_: () => {}
  });
  ctx.getSettings_ = () => ({ ACTIVE_CYCLE_ID: '2027-28' });
  ctx.isAdminEmail_ = (em) => em === 'gpc@uw.edu';
  ctx.assertUwUser_ = () => actorEmail;
  ctx.resolveInstructorDirectory_ = () => facultyDirectory;
  ctx.readTabObjects_ = (tab) => {
    if (tab === 'Assignments') return assignments;
    if (tab === 'Courses') return courses;
    if (tab === 'Faculty_Change_Requests') return [];
    if (tab === 'Cycles') return [{ Cycle_ID: '2027-28', Faculty_Review_Due: '' }];
    return [];
  };
  ctx.appendTabObject_ = (_tab, rec) => appended.push(rec);
  ctx.getTab_ = () => ({
    getLastRow: () => 1,
    getRange: () => ({ setValues: (rows) => rows.forEach((r) => appended.push(r)) })
  });
  ctx.logAudit_ = () => {};

  // 1. Unlisted student must be rejected from both single and batch endpoints
  assert.throws(() => ctx.submitFacultyCourseAction({
    requestType: 'CONFIRM_NO_CHANGE',
    courseCode: 'ANTH 213',
    instructorName: 'Spoofed Chair'
  }), /Only listed UW Anthropology faculty/i);

  assert.throws(() => ctx.confirmCoursesNoChangeBatch(['ANTH 213']), /Only listed UW Anthropology faculty/i);
  assert.strictEqual(appended.length, 0);

  // 2. Listed instructor submitting CONFIRM_NO_CHANGE for their own course gets CONFIRMED + server-derived name
  actorEmail = 'prof.smith@uw.edu';
  const ownRes = ctx.submitFacultyCourseAction({
    requestType: 'CONFIRM_NO_CHANGE',
    courseCode: 'ANTH 213',
    instructorName: 'Spoofed Name Should Be Ignored'
  });
  assert.strictEqual(ownRes.success, true);
  assert.strictEqual(ownRes.status, 'CONFIRMED');
  assert.strictEqual(appended[0].Instructor_Name, 'Dr. Jane Smith');

  // 3. Listed instructor submitting CONFIRM_NO_CHANGE for someone else's course gets PENDING (not auto-CONFIRMED)
  const otherRes = ctx.submitFacultyCourseAction({
    requestType: 'CONFIRM_NO_CHANGE',
    courseCode: 'ARCHY 205'
  });
  assert.strictEqual(otherRes.success, true);
  assert.strictEqual(otherRes.status, 'PENDING');

  // 4. Listed instructor cannot batch-confirm a course they do not teach
  assert.throws(() => ctx.confirmCoursesNoChangeBatch(['ANTH 213', 'ARCHY 205']), /only batch-confirm courses where you are listed/i);
});

test('FacultyUpdatePage: snapshotOpenEditDrafts never clobbers OPEN_EDIT_COURSES added by toggleCourseEdit', () => {
  const facHtml = readApp('FacultyUpdatePage.html');
  const start = facHtml.indexOf('function snapshotOpenEditDrafts()');
  const end = facHtml.indexOf('function toggleCourseEdit(', start);
  const body = facHtml.slice(start, end);
  assert(!body.includes('OPEN_EDIT_COURSES.delete'), 'snapshotOpenEditDrafts must not delete newly toggled courses before render');
});

// ===========================================================================
// Wave AW Part 2 (P1 — High): FERPA boundaries, Policy 3.7, Advising Drive, State Machines
// ===========================================================================

test('SEC-09: Policy 3.7 RPCs restrict general admins and recused GPCs; Workbench reads Academic_Progress_Actions via readAdvisingTabObjects_', () => {
  let actor = 'chair@uw.edu'; // general ADMIN_EMAILS (not GPA/GPC)
  const settings = { GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu', ADMIN_EMAILS: 'chair@uw.edu' };
  const ctx = loadVm(['Config.gs', 'EmailRenderer.gs', 'StudentProgressService.gs'], {
    Session: { getActiveUser: () => ({ getEmail: () => actor }) }
  });
  ctx.getSettings_ = () => settings;
  ctx.assertAdmin_ = () => actor;
  ctx.readAdvisingTabObjects_ = (tab) => {
    if (tab === 'Students') return [{ Email: 'advisee@uw.edu', Advisor_Emails: 'gpc@uw.edu', Chair_Email: '' }, { Email: 'other@uw.edu', Advisor_Emails: 'prof@uw.edu', Chair_Email: '' }];
    return [];
  };
  ctx.readTabObjects_ = () => [];

  // General admin blocked from Policy 3.7 preview/record/resolve
  assert.throws(() => ctx.composePolicy37EmailPreview({ studentEmail: 'other@uw.edu', stage: 'ALERT' }), /restricted to the Graduate Program Advisor/i);
  assert.throws(() => ctx.recordPolicy37Action({ studentEmail: 'other@uw.edu', stage: 'ALERT', sendEmail: false }), /restricted to the Graduate Program Advisor/i);
  assert.throws(() => ctx.resolvePolicy37Action({ studentEmail: 'other@uw.edu', resolutionNote: 'Resolved', sendEmail: false }), /restricted to the Graduate Program Advisor/i);

  // Recused GPC blocked for own advisee, allowed for non-advisee
  actor = 'gpc@uw.edu';
  assert.throws(() => ctx.composePolicy37EmailPreview({ studentEmail: 'advisee@uw.edu', stage: 'ALERT' }), /recused/i);
  const okDraft = ctx.composePolicy37EmailPreview({ studentEmail: 'other@uw.edu', stage: 'ALERT' });
  assert(okDraft && okDraft.subject.includes('Academic Alert'), 'Unrecused GPC may preview Policy 3.7 email');

  // Workbench reads Academic_Progress_Actions via readAdvisingTabObjects_
  const appSrc = readApp('StudentAppService.gs');
  assert(appSrc.includes('readAdvisingTabObjects_(pTab, settings)'), 'buildWorkbenchData_ reads Academic_Progress_Actions from Grad Review advising spreadsheet');

  // Directory reads GPA_Todo_Items & GPA_Meeting_Notes only when isGpaOrGpcEmail_
  const progSrc = readApp('StudentProgressService.gs');
  const dirSlice = progSrc.slice(progSrc.indexOf('function getUnifiedStudentDirectory('));
  assert(dirSlice.includes('if (canSeeGpaAdvising)'), 'getUnifiedStudentDirectory gates GPA todo/note reads behind isGpaOrGpcEmail_');
});

test('SEC-10: GPA advising note attachments require ADVISING_ARCHIVE_FOLDER_ID (fail closed) and enforce extension/MIME allowlist', () => {
  const ctx = loadVm(['Config.gs', 'StudentProgressService.gs'], {
    Session: { getActiveUser: () => ({ getEmail: () => 'gpa@uw.edu' }) },
    Utilities: {
      base64Decode: (s) => Buffer.from(s, 'base64'),
      newBlob: (b, m, n) => ({ bytes: b, mime: m, name: n })
    },
    DriveApp: {
      getFolderById: () => { throw new Error('Should not open shared ARCHIVE_FOLDER_ID'); },
      createFile: () => { throw new Error('Must NEVER fall back to deployer root Drive'); }
    }
  });
  ctx.getSettings_ = () => ({ GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu', ARCHIVE_FOLDER_ID: 'SHARED_ARCHIVE_ONLY' });
  ctx.readAdvisingTabObjects_ = () => [];
  ctx.upsertGpaMeetingNoteDraft_ = () => ({ noteId: 'N1', rowNumber: 2, existingRow: {} });

  // Disallowed HTML/SVG/JS attachments rejected
  assert.throws(() => ctx.validateGpaNoteAttachment_('Met today', 'evil.html', Buffer.from('<script>').toString('base64'), 'text/html'), /Unsupported or disallowed/i);
  assert.throws(() => ctx.validateGpaNoteAttachment_('Met today', 'icon.svg', Buffer.from('<svg>').toString('base64'), 'image/svg+xml'), /Unsupported or disallowed/i);

  // Missing ADVISING_ARCHIVE_FOLDER_ID fails closed instead of using shared ARCHIVE_FOLDER_ID or root Drive
  assert.throws(() => ctx.uploadGpaNoteAttachment({
    studentEmail: 'stu@uw.edu',
    noteText: 'Confidential note',
    fileName: 'form.pdf',
    mimeType: 'application/pdf',
    base64Data: Buffer.from('%PDF-1.4').toString('base64')
  }), /ADVISING_ARCHIVE_FOLDER_ID/i);

  // Explicit advising visibility disclosure present in StudentProfilePage.html
  assert(readApp('StudentProfilePage.html').includes('id="gpaVisibilityDisclosure"'), 'StudentProfilePage renders advising visibility disclosure');
});

test('SEC-17: Safe-Mode TA Eval, TA Offer, and Job Description enforce strict token expiry & state transitions', () => {
  const bridgeSrc = readApp('EvaluationBridge.gs');
  assert(bridgeSrc.includes("if (st1 !== 'PROF_EVAL_PENDING')"), 'submitSafeModeProfEval enforces PROF_EVAL_PENDING');
  assert(bridgeSrc.includes("if (st2 !== 'TA_RESPONSE_PENDING')"), 'submitSafeModeTaResponse enforces TA_RESPONSE_PENDING');
  assert(bridgeSrc.includes("if (st3 !== 'PROF_SIGN_PENDING')"), 'submitSafeModeProfFinalSign enforces PROF_SIGN_PENDING');
  assert(bridgeSrc.includes("Status: 'COMPLETED',\n    Secure_Token: '',\n    Token_Expiry: ''"), 'submitSafeModeProfFinalSign clears Secure_Token on COMPLETED');
  assert(bridgeSrc.includes('This Safe-Mode evaluation link has expired'), 'findSafeModeEvalRowByToken_ enforces Token_Expiry');

  const mailerSrc = readApp('AssignmentMailer.gs');
  assert(mailerSrc.includes("['OFFER_SENT', 'CHANGE_SENT'].indexOf(asgStatusNow) === -1"), 'respondToTaOffer restricts non-staff responses to OFFER_SENT/CHANGE_SENT');

  const jdSrc = readApp('JobDescriptionService.gs');
  assert(jdSrc.includes("if (existingJdStatus === 'COMPLETED')"), 'submitInstructorJobDescription rejects edits to COMPLETED JDs');
  assert(jdSrc.includes("if (jdStatusNow !== 'TA_REVIEW_PENDING')"), 'submitTaJobDescriptionSignoff requires TA_REVIEW_PENDING');
});

// ===========================================================================
// Wave AW Part 3 (P2 — Medium): Formula injection, Drive/upload/email hardening, LockService
// ===========================================================================

test('SEC-18 & AW3-TA1: sanitizeSheetCell_ neutralizes formulas; writers, SheetAdmin menu guards, LockService & Safe Mode wired', () => {
  const ctx = loadVm(['Config.gs'], {});
  assert.strictEqual(ctx.sanitizeSheetCell_('=IMPORTDATA("http://evil")'), "'=IMPORTDATA(\"http://evil\")");
  assert.strictEqual(ctx.sanitizeSheetCell_('  +1+1'), "'  +1+1");
  assert.strictEqual(ctx.sanitizeSheetCell_('-cmd|x'), "'-cmd|x");
  assert.strictEqual(ctx.sanitizeSheetCell_('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.strictEqual(ctx.sanitizeSheetCell_('Plain text'), 'Plain text');
  assert.strictEqual(ctx.sanitizeSheetCell_(42), 42);

  // StudentAppService: OEA cap (<=10), rate limit, non-atomic clearContent fixed (write before trim)
  const appSrc = readApp('StudentAppService.gs');
  assert(appSrc.includes('uploads.oeaFiles.length > 10'), 'saveStudentApplication caps OEA uploads at 10');
  assert(appSrc.includes('function checkStudentAppRateLimit_('), 'saveStudentApplication enforces per-user rate limit');
  assert(appSrc.includes('if (oldLastRow > newLastRow)'), 'Application_Eligibility writes rows before trimming trailing rows');

  // JobDescriptionService & FundingParser scrub temp Docs in try/finally
  const jdSrc = readApp('JobDescriptionService.gs');
  assert(jdSrc.includes('uwScrubAndTrashTempDoc_(doc.getId())') && jdSrc.includes('uwSetDriveFilePrivate_(pdfFile)'), 'generateJobDescriptionPdf_ scrubs temp Doc in try/finally and locks PDF private');
  assert(readApp('FundingParser.gs').includes('uwScrubAndTrashTempDoc_(tempDoc.id)'), 'ocrDriveFileText_ scrubs temp OCR Doc');

  // EvaluationBridge: LockService + sendFormattedTaEmail_ routing
  const ebSrc = readApp('EvaluationBridge.gs');
  assert(ebSrc.includes('function withEvalBridgeScriptLock_('), 'EvaluationBridge defines withEvalBridgeScriptLock_');
  assert(ebSrc.includes("if (typeof sendFormattedTaEmail_ === 'function')"), 'EvaluationBridge routes live eval/reminder emails through sendFormattedTaEmail_');

  // MidQuarterCheckInService: HTML-escaped fallback email
  assert(readApp('MidQuarterCheckInService.gs').includes('escHtml(plain).replace'), 'MidQuarterCheckInService HTML-escapes fallback email body');

  // Versioning: LockService on publishAseDocumentSnapshot
  assert(readApp('Versioning.gs').includes('LockService.getScriptLock'), 'publishAseDocumentSnapshot acquires ScriptLock');

  // SheetAdmin: assertAdmin_() at line 1 of all menu wrappers
  const saSrc = readApp('SheetAdmin.gs');
  [
    'showLaunchDashboardDialog', 'runAutoFillInstructorsFromMenu', 'promptSyncTimeScheduleFromMenu',
    'runLegacyDryRunImportFromMenu', 'menuImportLegacyManualEdit_', 'cleanupLegacyDryRunFromMenu',
    'runLegacyFundingImportFromMenu', 'installTimesheetRemindersFromMenu', 'previewTimesheetRemindersFromMenu',
    'promptMatchTimeScheduleFromMenu', 'runBootstrapFromMenu', 'runRoundTripKeepFromMenu',
    'cleanupAllRoundTripTestsFromMenu', 'runRoundTripFromMenu', 'runFundingOcrFromMenu',
    'runOeaOcrFromMenu', 'syncEvalsFromMenu', 'runRankingAndPopulateAssignments',
    'publishCurrentCycleFromMenu', 'showMasterLinksDialog'
  ].forEach(fn => {
    const idx = saSrc.indexOf('function ' + fn + '(');
    assert(idx !== -1, 'SheetAdmin defines ' + fn);
    const bodyHead = saSrc.slice(idx, idx + 120);
    assert(bodyHead.includes('assertAdmin_();'), 'SheetAdmin ' + fn + ' enforces assertAdmin_() at entry');
  });
});

console.log('\nWave AW Parts 1-3 (TA Allocation): ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
