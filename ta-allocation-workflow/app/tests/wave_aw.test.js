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

console.log('\nWave AW Part 1 (TA Allocation): ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
