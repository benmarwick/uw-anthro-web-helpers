/**
 * Wave BA Regression Tests:
 *  - BA-1: Routine declutter (backup links, inactive MyGrad filter notes, raw email-list copy & CSV notes gated to uw-adv-only)
 *  - BA-2: Student self-service Unified Profile (?view=my-profile, getMyStudentProfile() strict own-email + zero GPA/Policy 3.7/Confidential leaks)
 *  - BA-3 & BA-7: Subtle Privacy Policy + "Report an issue" footer & modal across all 23 HTML templates in all 3 apps, byte-identical UW SHARED SHELL parity, valid inline JS, and submitIssueReport() auth/rate-limit/scrub/email/log across all 3 apps
 *  - BA-4: Expanded MyAnthGrad Pinned Links table showing all data spreadsheets in Routine
 *  - BA-5: Plain-English "How to ..." sections for A1-A7 and Q1-Q5 in grad-students/README.md
 *  - Guard: Combined 60-file V8 global scope compiles cleanly
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SUITE_ROOT = path.resolve(__dirname, '..', '..', '..');
const TA_APP = path.join(SUITE_ROOT, 'ta-allocation-workflow', 'app');
const GR_APP = path.join(SUITE_ROOT, 'grad-progress-review-workflow', 'app');
const TE_DIR = path.join(SUITE_ROOT, 'ta-evaluation-workflow');

const readTa = (f) => fs.readFileSync(path.join(TA_APP, f), 'utf8');
const readGr = (f) => fs.readFileSync(path.join(GR_APP, f), 'utf8');
const readTe = (f) => fs.readFileSync(path.join(TE_DIR, f), 'utf8');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('        ' + (err && err.stack ? err.stack : err));
    failed++;
  }
}

console.log('Running Wave BA Regression Suite...\n');

// 1. BA-1: Routine declutter
test('BA-1: Technical backup/CSV/inactive-filter/raw-list controls are gated to uw-adv-only', () => {
  const launchHtml = readTa('LaunchPage.html');
  assert(launchHtml.includes('id="lnkGradRoster" target="_blank" rel="noopener noreferrer" class="btn btn-nav uw-adv-only"'), 'Backup Grad Review Roster link is uw-adv-only');
  assert(launchHtml.includes('class="btn btn-copy uw-adv-only" id="copyAdvisorAuditListBtn"'), 'Raw flagged student email-list copy button is uw-adv-only');
  assert(launchHtml.includes('<p class="muted uw-adv-only" style="margin:6px 0 0;font-size:12px">To include inactive students in the sync'), 'Technical inactive-filter instructions in A2 are uw-adv-only');

  const rosterHtml = readGr('RosterPage.html');
  assert(rosterHtml.includes('<span class="uw-adv-only">; if blocked, upload downloaded CSVs below</span>'), 'Roster CSV mention gated to uw-adv-only');
  assert(rosterHtml.includes('<p class="muted uw-adv-only" style="margin:6px 0 0;font-size:12px">To include inactive students'), 'Roster inactive-filter note gated to uw-adv-only');
});

// 2. BA-2: Student self-service Unified Profile (routing + strict server-side sanitization)
test('BA-2: ?view=my-profile routes non-staff @uw.edu student strictly to own sanitized profile with zero GPA/Policy 3.7/Confidential leaks', () => {
  const webAppSrc = readTa('WebApp.gs');
  assert(webAppSrc.includes("'my-profile':      { file: 'StudentProfilePage'"), 'WebApp.gs mounts ?view=my-profile');
  assert(webAppSrc.includes('tpl.targetEmail = isStudentSelfView ? email : String(params.email || \'\');'), 'doGet ignores params.email in student self-service mode');

  const spHtml = readTa('StudentProfilePage.html');
  assert(spHtml.includes('data-student-self='), 'StudentProfilePage passes student-self flag');
  assert(webAppSrc.includes('TA_CURRENT_STUDENT_SELF_MODE_') && webAppSrc.includes('renderTaParticipantHeader_('), 'WebApp.gs renders participant header for student self view');
  assert(spHtml.includes('function renderStudentSelfProfile(p)'), 'StudentProfilePage implements student self-service renderer');
  assert(spHtml.includes('.getMyStudentProfile()'), 'StudentProfilePage calls getMyStudentProfile()');
  assert(spHtml.includes('Download / Print Teaching &amp; Milestone Summary'), 'Student self profile offers CV-ready print summary');
  assert(spHtml.includes('See something that looks off?'), 'Student self profile includes friendly correction link');

  // Execute getMyStudentProfile() in VM with rich mock data containing sensitive staff fields & another student
  const sentTabsRequested = [];
  const ctx = {
    CONFIG: {
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
      GRAD_REVIEW_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/GRTEST/exec',
      MASTER_SPREADSHEET_ID: 'MASTER_ID',
      GRAD_REVIEW_SPREADSHEET_ID: 'GR_ID',
      ACTIVE_CYCLE_ID: '2027-28',
      GPC_EMAIL: 'bmarwick@uw.edu',
      ADVISOR_EMAIL: 'agp-advisor@uw.edu',
      TABS: {
        APPLICATIONS: 'Applications',
        STUDENT_FUNDING_LEDGER: 'Student_Funding_Ledger',
        ASSIGNMENTS: 'Assignments',
        ANNUAL_OFFERS: 'Annual_Offers',
        STUDENT_TA_HISTORY: 'Student_TA_History',
        STUDENT_TRANSCRIPT_PREFILL: 'Student_Transcript_Prefill',
        JOB_DESCRIPTIONS: 'Job_Descriptions',
        COURSES: 'Courses',
        CYCLES: 'Cycles'
      }
    },
    getActiveUserEmail_: () => 'maya@uw.edu',
    getSettings_: () => ctx.CONFIG,
    getAppUrl_: () => ctx.CONFIG.APP_URL,
    parseUwEmailList_: (s) => [String(s || '').trim()],
    uwLoadReadsPreload_: (_ssId, tabs) => { sentTabsRequested.push.apply(sentTabsRequested, tabs); },
    readTabObjects_: (tab) => {
      if (tab === 'Courses') return [{ Course_Code: 'ANTH 101', Title: 'Intro to Anthropology' }];
      if (tab === 'Applications') return [
        { Cycle_ID: '2027-28', Student_Email: 'maya@uw.edu', Student_Name: 'Maya Lin', Program: 'PhD', Subfield: 'Archaeology', Avail_AU: 'YES', Status: 'SUBMITTED', Submitted_At: '2027-04-10', GPC_Notes: 'SECRET STAFF NOTE', Ranking_Score: 99 },
        { Cycle_ID: '2027-28', Student_Email: 'other@uw.edu', Student_Name: 'Other Student', Program: 'PhD', Status: 'SUBMITTED' }
      ];
      if (tab === 'Student_Funding_Ledger') return [
        { Cycle_ID: '2027-28', Student_Email: 'maya@uw.edu', Funded_AU: 'YES', Funded_WI: 'YES', Verification_Status: 'VERIFIED', Verifier_Email: 'secret-verifier@uw.edu', Funding_Exception_Note: 'INTERNAL EXCEPTION' },
        { Cycle_ID: '2027-28', Student_Email: 'other@uw.edu', Funded_AU: 'YES', Verification_Status: 'VERIFIED' }
      ];
      if (tab === 'Assignments') return [
        { Assignment_ID: 'ASG-1', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 101', TA_Email: 'maya@uw.edu', Instructor_Name: 'Prof. Kim', Assignment_Status: 'ACCEPTED', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts1/edit', GPC_Notes: 'INTERNAL ASSIGNMENT NOTE' },
        { Assignment_ID: 'ASG-2', Cycle_ID: '2027-28', Quarter: 'WIN28', Course_Code: 'ANTH 202', TA_Email: 'maya@uw.edu', Instructor_Name: 'Prof. Lee', Assignment_Status: 'PROPOSED', GPC_Notes: 'DRAFT NOT SENT YET' },
        { Assignment_ID: 'ASG-3', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 101', TA_Email: 'other@uw.edu', Assignment_Status: 'ACCEPTED' }
      ];
      if (tab === 'Job_Descriptions') return [
        { Assignment_ID: 'ASG-1', TA_Email: 'maya@uw.edu', Status: 'COMPLETED', PDF_URL: 'https://drive.google.com/file/d/jd1/view' }
      ];
      if (tab === 'Student_TA_History') return [
        { Student_Email: 'maya@uw.edu', Quarter: 'AUT26', Course_Code: 'ANTH 101', Instructor_Name: 'Prof. Kim' }
      ];
      if (tab === 'Student_Transcript_Prefill') return [
        { Student_Email: 'maya@uw.edu', ANTH_800_Credits: 18, Has_Doctoral_Committee: 'YES', Synced_At: '2026-12-09T10:00:00Z' }
      ];
      return [];
    },
    readGradReviewPublicTables_: () => ({
      students: [
        { Email: 'maya@uw.edu', Name: 'Maya Lin', Preferred_First: 'Maya', Program: 'PhD', Subfield: 'Archaeology', Entry_Quarter: 'AUT24', Status: 'ACTIVE', UW_Degrees: 'MA Anthropology', Candidacy_Date: '2026-06-01', Has_Doctoral_Committee: 'YES', ANTH_800_Credits: 18, Advisor_Names: 'Prof. Kim' },
        { Email: 'other@uw.edu', Name: 'Other Student' }
      ],
      courseFeedback: [
        { Student_Email: 'maya@uw.edu', Quarter: 'AUT26', Course_Code: 'ANTH 501', Instructor_Name: 'Prof. Kim', Status: 'RELEASED', Released_At: '2027-01-15', Return_Reason: 'INTERNAL RETURN' },
        { Student_Email: 'maya@uw.edu', Quarter: 'WIN27', Course_Code: 'ANTH 502', Instructor_Name: 'Prof. Lee', Status: 'SUBMITTED' },
        { Student_Email: 'other@uw.edu', Quarter: 'AUT26', Course_Code: 'ANTH 501', Status: 'RELEASED' }
      ],
      reviews: [
        { Student_Email: 'maya@uw.edu', Cycle_Year: '2026', Review_Type: 'ANNUAL', Status: 'COMPLETED', PDF_File_ID: 'pdf123', Calibration_Notes: 'SECRET CALIBRATION' },
        { Student_Email: 'maya@uw.edu', Cycle_Year: '2027', Review_Type: 'ANNUAL', Status: 'ADVISOR_PENDING', Calibration_Notes: 'UNRELEASED RATING' }
      ]
    }),
    getParticipantOpenItems_: () => [{ label: 'Confirm Annual TA Funding Offer', detail: 'Autumn, Winter', href: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=offer&token=tok1' }]
  };
  vm.createContext(ctx);
  vm.runInContext(readTa('EvaluationBridge.gs'), ctx, { filename: 'EvaluationBridge.gs' });
  // Override readGradReviewPublicTables_ after loading EvaluationBridge.gs (which declares its own)
  ctx.readGradReviewPublicTables_ = () => ({
    students: [
      { Email: 'maya@uw.edu', Name: 'Maya Lin', Preferred_First: 'Maya', Program: 'PhD', Subfield: 'Archaeology', Entry_Quarter: 'AUT24', Status: 'ACTIVE', UW_Degrees: 'MA Anthropology', Candidacy_Date: '2026-06-01', Has_Doctoral_Committee: 'YES', ANTH_800_Credits: 18, Advisor_Names: 'Prof. Kim' },
      { Email: 'other@uw.edu', Name: 'Other Student' }
    ],
    courseFeedback: [
      { Student_Email: 'maya@uw.edu', Quarter: 'AUT26', Course_Code: 'ANTH 501', Instructor_Name: 'Prof. Kim', Status: 'RELEASED', Released_At: '2027-01-15', Return_Reason: 'INTERNAL RETURN' },
      { Student_Email: 'maya@uw.edu', Quarter: 'WIN27', Course_Code: 'ANTH 502', Instructor_Name: 'Prof. Lee', Status: 'SUBMITTED' },
      { Student_Email: 'other@uw.edu', Quarter: 'AUT26', Course_Code: 'ANTH 501', Status: 'RELEASED' }
    ],
    reviews: [
      { Student_Email: 'maya@uw.edu', Cycle_Year: '2026', Review_Type: 'ANNUAL', Status: 'COMPLETED', PDF_File_ID: 'pdf123', Calibration_Notes: 'SECRET CALIBRATION' },
      { Student_Email: 'maya@uw.edu', Cycle_Year: '2027', Review_Type: 'ANNUAL', Status: 'ADVISOR_PENDING', Calibration_Notes: 'UNRELEASED RATING' }
    ]
  });

  // Attempt to pass another email — must be ignored!
  const profile = ctx.getMyStudentProfile('other@uw.edu');
  const serialized = JSON.stringify(profile);
  assert.strictEqual(profile.studentEmail, 'maya@uw.edu', 'Always scopes strictly to signed-in user');
  assert.strictEqual(profile.studentSelfMode, true);
  assert.strictEqual(profile.milestones.hasAnthroMa, true);
  assert.strictEqual(profile.milestones.candidacyGranted, true);
  assert.strictEqual(profile.assignments.length, 1, 'Excludes internal PROPOSED draft assignments');
  assert.strictEqual(profile.assignments[0].quarter, 'Autumn 2027', 'Formats quarter names cleanly');
  assert.strictEqual(profile.courseFeedback.length, 1, 'Includes only RELEASED/STUDENT_ONLY feedback');
  assert.strictEqual(profile.annualReviews.length, 1, 'Includes only COMPLETED/STUDENT_ACK_PENDING reviews');
  assert.strictEqual(profile.openActions.length, 2, 'Includes open TA items + released course feedback link');

  // Strict privacy/FERPA exclusion assertions
  assert(!('gpaMeetingLog' in profile), 'Must never include gpaMeetingLog');
  assert(!('policy37' in profile), 'Must never include policy37');
  assert(!('advisorCommitteeAudit' in profile), 'Must never include advisorCommitteeAudit');
  assert(!serialized.includes('GPA_Meeting_Notes') && !serialized.includes('GPA_Todo_Items'), 'Never loads or returns GPA advising tabs');
  assert(!sentTabsRequested.includes('GPA_Meeting_Notes') && !sentTabsRequested.includes('GPA_Todo_Items') && !sentTabsRequested.includes('Academic_Progress_Actions'), 'Preload never requests advising or Policy 3.7 tabs');
  assert(!serialized.includes('SECRET STAFF NOTE') && !serialized.includes('INTERNAL ASSIGNMENT NOTE') && !serialized.includes('INTERNAL EXCEPTION') && !serialized.includes('SECRET CALIBRATION') && !serialized.includes('other@uw.edu'), 'Zero sensitive staff notes or other students in payload');
});

// 3. BA-3 & BA-7: Footer + Issue Report Modal across all 3 apps & byte-identical UW SHARED SHELL
test('BA-3 & BA-7: Subtle footer + issue modal wired into all 23 HTML templates and UW SHARED SHELL stays byte-identical', () => {
  const taWeb = readTa('WebApp.gs');
  const grWeb = readGr('WebApp.gs');
  const extractShell = (src) => {
    const s = src.indexOf('/* === UW SHARED SHELL: START ===');
    const e = src.indexOf('/* === UW SHARED SHELL: END === */');
    assert(s !== -1 && e > s, 'Shared shell markers present');
    return src.slice(s, e);
  };
  assert.strictEqual(extractShell(taWeb), extractShell(grWeb), 'UW SHARED SHELL must remain byte-identical');

  // All 12 TA Allocation HTML pages include renderTaFooter_
  const taHtmlFiles = fs.readdirSync(TA_APP).filter(f => f.endsWith('.html'));
  assert.strictEqual(taHtmlFiles.length, 12);
  taHtmlFiles.forEach(f => {
    assert(readTa(f).includes('renderTaFooter_('), 'TA Allocation ' + f + ' must include renderTaFooter_');
  });

  // All 8 Graduate Review view HTML pages include renderGprFooter_
  ['RosterPage.html', 'ReviewRelease.html', 'Program.html', 'GpaTodosPage.html', 'Index.html', 'Home.html', 'FeedbackForm.html', 'Message.html'].forEach(f => {
    assert(readGr(f).includes('renderGprFooter_('), 'Graduate Review ' + f + ' must include renderGprFooter_');
  });

  // All 3 TA Evaluation HTML pages include renderTaEvalFooter_
  ['Index.html', 'CompletedView.html', 'ErrorView.html'].forEach(f => {
    assert(readTe(f).includes('renderTaEvalFooter_('), 'TA Evaluation ' + f + ' must include renderTaEvalFooter_');
  });

  // Compile emitted inline <script id="uwSiteFooterScript"> from both shared shell and TA Eval
  const shellCtx = {};
  vm.createContext(shellCtx);
  vm.runInContext(extractShell(taWeb), shellCtx, { filename: 'shared_shell.gs' });
  const footerHtml = shellCtx.uwShellFooterHtml_({
    appName: 'TA Allocation',
    pageName: 'Workbench',
    privacyUrl: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/ta-allocation-workflow/README.md#privacy-policy',
    gpcEmail: 'bmarwick@uw.edu',
    gpcName: 'Ben Marwick',
    cycleLabel: '2027-28'
  });
  assert(footerHtml.includes('Private to UW Google Workspace') && footerHtml.includes('Privacy Policy') && footerHtml.includes('Something not working? Report an issue'));
  const scriptMatch = footerHtml.match(/<script id="uwSiteFooterScript">([\s\S]*?)<\/script>/);
  assert(scriptMatch, 'Footer emits uwSiteFooterScript');
  new vm.Script(scriptMatch[1], { filename: 'uwSiteFooterScript.js' });

  const teCtx = {
    getConfig_: () => ({ ADMIN_EMAIL: 'bmarwick@uw.edu', GPC_NAME: 'Ben Marwick' }),
    POLICY_LINKS_: { privacy: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/ta-evaluation-workflow/README.md#privacy-policy' }
  };
  vm.createContext(teCtx);
  vm.runInContext(readTe('WebApp.gs'), teCtx, { filename: 'te_WebApp.gs' });
  const teFooter = teCtx.renderTaEvalFooter_('TA Evaluation Form', 'EVAL-1001');
  const teScriptMatch = teFooter.match(/<script id="uwSiteFooterScript">([\s\S]*?)<\/script>/);
  assert(teScriptMatch, 'TA Eval footer emits uwSiteFooterScript');
  new vm.Script(teScriptMatch[1], { filename: 'teSiteFooterScript.js' });
});

// 4. BA-7: submitIssueReport() auth, rate limiting, scrubbing, logging, and GPC email across all 3 apps
test('BA-7: submitIssueReport() enforces @uw.edu auth, 5/hr rate limit, token/email scrubbing, logging, and GPC email with Reply-To in all 3 apps', () => {
  function verifyApp(label, src, extraGlobals) {
    const cacheStore = {};
    const emails = [];
    const logs = [];
    let currentUser = '';
    const ctx = Object.assign({
      CacheService: {
        getScriptCache: () => ({
          get: (k) => cacheStore[k] || null,
          put: (k, v) => { cacheStore[k] = String(v); }
        })
      },
      Utilities: { formatDate: () => '2026-12-10 8:30 PM PST' },
      GmailApp: { sendEmail: (to, subject, body, opts) => emails.push({ to, subject, body, opts }) },
      sanitizeSheetCell_: (v) => String(v || ''),
      logAudit_: (action, entity, actor, mode, detail) => logs.push({ action, entity, actor, detail }),
      logWarn_: (fn, msg, obj) => logs.push({ fn, msg, obj }),
      logEvent_: (actor, action, entity, _o, detail) => logs.push({ actor, action, entity, detail }),
      getActiveUserEmail_: () => currentUser,
      activeEmail_: () => currentUser
    }, extraGlobals);
    vm.createContext(ctx);
    vm.runInContext(src, ctx, { filename: label + '_WebApp.gs' });

    // 1. Anonymous rejected
    currentUser = '';
    const rAnon = ctx.submitIssueReport({ category: 'Bug', message: 'hi' });
    assert.strictEqual(rAnon.ok, false, label + ': rejects anonymous caller');

    // 2. Non-UW rejected
    currentUser = 'outsider@gmail.com';
    const rExt = ctx.submitIssueReport({ category: 'Bug', message: 'hi' });
    assert.strictEqual(rExt.ok, false, label + ': rejects non-@uw.edu caller');

    // 3. Valid UW student succeeds, scrubs tokens/emails from lastClientError, emails GPC with Reply-To
    currentUser = 'student@uw.edu';
    const rOk = ctx.submitIssueReport({
      pageName: 'My Graduate Profile',
      category: 'Info looks wrong',
      message: 'My Autumn quarter <script>alert(1)</script> looks wrong',
      lastClientError: 'Error at ?token=SECRET123&email=other@uw.edu for secret@uw.edu'
    });
    assert.strictEqual(rOk.ok, true, label + ': valid UW user succeeds');
    assert.strictEqual(emails.length, 1, label + ': sends 1 email to GPC');
    assert.strictEqual(emails[0].to, 'bmarwick@uw.edu', label + ': emails GPC');
    assert.strictEqual(emails[0].opts.replyTo, 'student@uw.edu', label + ': sets Reply-To to reporter');
    assert(!emails[0].body.includes('SECRET123'), label + ': strips token from client error');
    assert(!emails[0].body.includes('secret@uw.edu'), label + ': strips third-party email from client error');
    assert(!emails[0].opts.htmlBody.includes('<script>alert(1)</script>'), label + ': HTML-escapes report body');
    assert(logs.length >= 1, label + ': logs ISSUE_REPORT entry');

    // 4. Rate limit hits at 6th report in same hour
    for (let i = 0; i < 4; i++) assert.strictEqual(ctx.submitIssueReport({ category: 'Test', message: 'm' + i }).ok, true);
    const rLimited = ctx.submitIssueReport({ category: 'Test', message: '6th' });
    assert.strictEqual(rLimited.ok, false, label + ': enforces 5/hr rate limit');
  }

  verifyApp('TA Allocation', readTa('WebApp.gs'), {
    CONFIG: { GPC_EMAIL: 'bmarwick@uw.edu', GPC_NAME: 'Ben Marwick', TIMEZONE: 'America/Los_Angeles' },
    getSettings_: () => ({ GPC_EMAIL: 'bmarwick@uw.edu', GPC_NAME: 'Ben Marwick' }),
    parseUwEmailList_: (s) => [String(s || '').trim()]
  });
  verifyApp('Graduate Review', readGr('WebApp.gs'), {
    C_: () => ({ GPC_EMAIL: 'bmarwick@uw.edu', GPC_NAME: 'Ben Marwick' }),
    parseAdminEmailList_: (s) => [String(s || '').trim()]
  });
  verifyApp('TA Evaluation', readTe('WebApp.gs'), {
    getConfig_: () => ({ ADMIN_EMAIL: 'bmarwick@uw.edu', GPC_NAME: 'Ben Marwick' })
  });
});

// 5. BA-4: Expanded MyAnthGrad Pinned Links table
test('BA-4: MyAnthGrad Pinned Links shows all data spreadsheets & student self-service profile in Routine', () => {
  const launchHtml = readTa('LaunchPage.html');
  [
    "label: 'My Graduate Profile (Student View)', url: appUrl + '?view=my-profile', tag: 'Student page', routine: true",
    "items.forEach(it => { if (!/UW Academic Calendar|UAW Local 4121|Working Together Guide/.test(it.label)) it.routine = true; });",
    "label: 'TA Allocation spreadsheet'",
    "label: 'Graduate Review spreadsheet (student roster)'",
    "label: 'TA Evaluation spreadsheet'",
    "label: 'Anthropology Curriculum Forecast'",
    "label: 'Master TA Timesheet Template'",
    "label: 'ASE Document Part I'"
  ].forEach(snippet => {
    assert(launchHtml.includes(snippet), 'Missing Routine pinned link: ' + snippet);
  });
});

// 6. BA-5: Plain-English "How to ..." sections in grad-students/README.md
test('BA-5: grad-students/README.md includes plain-English "How to ..." sections for all 7 Annual and 5 Quarterly tasks', () => {
  const masterMd = fs.readFileSync(path.join(SUITE_ROOT, 'README.md'), 'utf8');
  assert(masterMd.includes('## How to Complete Each Task (Plain-English Guide)'));
  ['(A1)', '(A2)', '(A3)', '(A4)', '(A5)', '(A6)', '(A7)', '(Q1)', '(Q2)', '(Q3)', '(Q4)', '(Q5)'].forEach(code => {
    const re = new RegExp('^### How to .+ ' + code.replace(/[()]/g, '\\$&') + '$', 'm');
    assert(re.test(masterMd), 'Missing "### How to ... ' + code + '" section in grad-students/README.md');
  });
  assert(masterMd.includes('?view=my-profile'), 'Master README links ?view=my-profile');
});

// 7. Guard: All 60 .gs files compile cleanly in each app's Apps Script V8 global scope
test('Guard: All 60 .gs files compile cleanly in each app V8 global scope (23 TA Alloc + 25 Grad Review + 12 TA Eval)', () => {
  const apps = [
    { name: 'TA Allocation', dir: TA_APP, expected: 23 },
    { name: 'Graduate Review', dir: GR_APP, expected: 25 },
    { name: 'TA Evaluation', dir: TE_DIR, expected: 12 }
  ];
  let total = 0;
  apps.forEach(a => {
    const gs = fs.readdirSync(a.dir).filter(f => f.endsWith('.gs')).sort();
    assert.strictEqual(gs.length, a.expected, a.name + ' expected ' + a.expected + ' .gs files');
    total += gs.length;
    const combined = gs.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(a.dir, f), 'utf8')).join('\n');
    new vm.Script(combined, { filename: 'combined_' + a.name.replace(/\s+/g, '_') + '.gs' });
  });
  assert.strictEqual(total, 60);
});

console.log('\nWave BA summary: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
