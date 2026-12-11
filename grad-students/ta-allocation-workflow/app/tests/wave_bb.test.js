'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const TA_APP = path.resolve(__dirname, '..');
const TA_ROOT = path.resolve(__dirname, '..', '..');
const GR_APP = path.resolve(__dirname, '..', '..', '..', 'grad-progress-review-workflow', 'app');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS:', name);
  } catch (err) {
    console.error('FAIL:', name, '\n ', err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

test('clasp-push-minified.js passes shell flag on Windows for npx.cmd', () => {
  const src = fs.readFileSync(path.join(TA_ROOT, 'scripts', 'clasp-push-minified.js'), 'utf8');
  assert.ok(/shell:\s*isWin/.test(src), 'spawnSync must pass shell: isWin for Windows npx.cmd');
});

test('EmailRenderer.gs includes My Graduate Profile link when includeStudentProfileLink is true', () => {
  const ctx = {
    CONFIG: {
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
      PRIVACY_POLICY_URL: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/ta-allocation-workflow/README.md#privacy-policy',
      GPC_NAME: 'Ben Marwick',
      GPC_EMAIL: 'bmarwick@uw.edu',
      THEME_PRIMARY: '#8A5A00'
    },
    getAppUrl_: () => 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
    module: { exports: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'EmailRenderer.gs'), 'utf8'), ctx);
  const withLink = ctx.renderTaAllocEmail_({
    greeting: 'Dear Maya,',
    before: [ctx.epara_(ctx.et_('Test email.'))],
    includeStudentProfileLink: true
  });
  assert.ok(withLink.htmlBody.includes('?view=my-profile'), 'HTML body should link to ?view=my-profile');
  assert.ok(withLink.htmlBody.includes('My Graduate Profile'), 'HTML body should label My Graduate Profile');
  assert.ok(withLink.body.includes('?view=my-profile'), 'Plain text should include ?view=my-profile');

  const withoutLink = ctx.renderTaAllocEmail_({
    greeting: 'Hello Ben,',
    before: [ctx.epara_(ctx.et_('Staff alert.'))]
  });
  assert.ok(!withoutLink.htmlBody.includes('?view=my-profile'), 'Staff emails without flag must not include student profile link');
});

test('Student confirmation and offer emails opt into includeStudentProfileLink', () => {
  const appSvc = fs.readFileSync(path.join(TA_APP, 'StudentAppService.gs'), 'utf8');
  const mailer = fs.readFileSync(path.join(TA_APP, 'AssignmentMailer.gs'), 'utf8');
  const jdSvc = fs.readFileSync(path.join(TA_APP, 'JobDescriptionService.gs'), 'utf8');
  assert.ok(appSvc.includes('includeStudentProfileLink: true'), 'StudentAppService receipt should include profile link');
  assert.ok((mailer.match(/includeStudentProfileLink:\s*true/g) || []).length >= 3, 'AssignmentMailer should include profile link on quarterly offer, annual offer, and offer receipt');
  assert.ok(jdSvc.includes('includeStudentProfileLink: true'), 'JobDescriptionService completion email should include profile link');
});

test('Graduate Review Student Home links to My Graduate Profile', () => {
  const homeHtml = fs.readFileSync(path.join(GR_APP, 'Home.html'), 'utf8');
  assert.ok(homeHtml.includes('?view=my-profile'), 'Home.html student view should link to ?view=my-profile');
  assert.ok(homeHtml.includes('Open My Graduate Profile'), 'Home.html should show Open My Graduate Profile CTA');
});

test('Graduate Review Styles, Roster, Release, and Annual Review use 4-category button classes', () => {
  const styles = fs.readFileSync(path.join(GR_APP, 'Styles.html'), 'utf8');
  const roster = fs.readFileSync(path.join(GR_APP, 'RosterPage.html'), 'utf8');
  const release = fs.readFileSync(path.join(GR_APP, 'ReviewRelease.html'), 'utf8');
  const program = fs.readFileSync(path.join(GR_APP, 'Program.html'), 'utf8');

  ['btn-nav', 'btn-copy', 'btn-preview', 'btn-action', 'btn-legend-strip'].forEach(cls => {
    assert.ok(styles.includes('.' + cls), 'Styles.html should define .' + cls);
  });
  assert.ok(roster.includes('btn-legend-strip'), 'RosterPage should include button key legend strip');
  assert.ok(roster.includes('class="btn-nav"') && roster.includes('class="btn-preview"') && roster.includes('class="btn-action"'), 'RosterPage should classify navigate, preview, and write buttons');
  assert.ok(release.includes('btn-preview') && release.includes('btn-action'), 'ReviewRelease should classify preview and write buttons');
  assert.ok(program.includes('btn-preview') && program.includes('btn-action'), 'Program should classify preview and write buttons');
});

test('StudentProfilePage and LaunchPage format ISO YYYY-MM-DD dates into human-readable dates', () => {
  const sp = fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8');
  const lp = fs.readFileSync(path.join(TA_APP, 'LaunchPage.html'), 'utf8');
  assert.ok(sp.includes('function fmtHumanDate(raw, shortMonth)'), 'StudentProfilePage should define fmtHumanDate');
  assert.ok(sp.includes('fmtHumanDate(ms.candidacyDate)'), 'Student self-profile should format candidacyDate');
  assert.ok(sp.includes('fmtHumanDate(ms.mygradSyncedAt, true)'), 'Student self-profile should format mygradSyncedAt');
  assert.ok(lp.includes('fmtRoutineDate(cyc.App_Open_Date)'), 'LaunchPage routine dates strip should format ISO dates');

  // Execute fmtHumanDate directly
  const m = sp.match(/function fmtHumanDate\(raw, shortMonth\) \{[\s\S]*?\n    \}/);
  assert.ok(m, 'Should extract fmtHumanDate body');
  const fn = vm.runInNewContext('(' + m[0] + ')');
  assert.strictEqual(fn('2026-06-05'), 'June 5, 2026');
  assert.strictEqual(fn('2026-12-09', true), 'Dec 9, 2026');
  assert.strictEqual(fn('Sep 16'), 'Sep 16');
});

test('Wave BB Part 2: buildMyStudentProfile_ includes own signed TA Eval PDFs & open Eval/CheckIn/Review actions only', () => {
  const ctx = {
    CONFIG: {
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
      GRAD_REVIEW_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/GRTEST/exec',
      TA_EVAL_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TETEST/exec',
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
        MID_QUARTER_CHECKINS: 'Mid_Quarter_CheckIns',
        COURSES: 'Courses',
        CYCLES: 'Cycles'
      }
    },
    getActiveUserEmail_: () => 'maya@uw.edu',
    getSettings_: () => ctx.CONFIG,
    getAppUrl_: () => ctx.CONFIG.APP_URL,
    parseUwEmailList_: (s) => [String(s || '').trim()],
    readTabObjects_: (tab) => {
      if (tab === 'Courses') return [{ Course_Code: 'ARCHY 205', Title: 'Principles of Archaeology' }];
      if (tab === 'Mid_Quarter_CheckIns') {
        return [
          { TA_Email: 'maya@uw.edu', Course_Code: 'ARCHY 205', Quarter: 'AUT27', Status: 'INVITED', Token: 'ci_tok_maya' },
          { TA_Email: 'other@uw.edu', Course_Code: 'ANTH 101', Quarter: 'AUT27', Status: 'INVITED', Token: 'ci_tok_other' }
        ];
      }
      return [];
    },
    readGradReviewPublicTables_: () => ({
      students: [{ Email: 'maya@uw.edu', Name: 'Maya Lin', Program: 'PhD', Status: 'Active' }],
      courseFeedback: [],
      reviews: [
        { Student_Email: 'maya@uw.edu', Cycle: '2027', Type: 'ANNUAL', Program: 'PHD', Status: 'STUDENT_PENDING', Secure_Token: 'rev_tok_maya' },
        { Student_Email: 'other@uw.edu', Cycle: '2027', Type: 'ANNUAL', Program: 'PHD', Status: 'STUDENT_PENDING', Secure_Token: 'rev_tok_other' }
      ]
    }),
    readExternalTaEvaluations_: () => [
      { Evaluation_ID: 'EVAL-1', TA_Email: 'maya@uw.edu', Term: 'AUT26', Course_Code: 'ARCHY 205', Prof_Name: 'Prof. Elena Kim', Status: 'COMPLETED', PDF_File_ID: 'pdf_123', Secure_Token: 'old_secret' },
      { Evaluation_ID: 'EVAL-2', TA_Email: 'maya@uw.edu', Term: 'WIN27', Course_Code: 'ANTH 101', Prof_Name: 'Prof. Samira Patel', Status: 'TA_RESPONSE_PENDING', Secure_Token: 'eval_tok_maya' },
      { Evaluation_ID: 'EVAL-3', TA_Email: 'other@uw.edu', Term: 'AUT26', Course_Code: 'BIO A 201', Prof_Name: 'Prof. X', Status: 'COMPLETED', PDF_File_ID: 'pdf_other' }
    ],
    getParticipantOpenItems_: () => [],
    module: { exports: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'EvaluationBridge.gs'), 'utf8'), ctx);
  // Restore our test stubs (EvaluationBridge defines its own versions of both external readers)
  ctx.readGradReviewPublicTables_ = () => ({
    students: [{ Email: 'maya@uw.edu', Name: 'Maya Lin', Program: 'PhD', Status: 'Active' }],
    courseFeedback: [],
    reviews: [
      { Student_Email: 'maya@uw.edu', Cycle: '2027', Type: 'ANNUAL', Program: 'PHD', Status: 'STUDENT_PENDING', Secure_Token: 'rev_tok_maya' },
      { Student_Email: 'other@uw.edu', Cycle: '2027', Type: 'ANNUAL', Program: 'PHD', Status: 'STUDENT_PENDING', Secure_Token: 'rev_tok_other' }
    ]
  });
  ctx.readExternalTaEvaluations_ = () => [
    { Evaluation_ID: 'EVAL-1', TA_Email: 'maya@uw.edu', Term: 'AUT26', Course_Code: 'ARCHY 205', Prof_Name: 'Prof. Elena Kim', Status: 'COMPLETED', PDF_File_ID: 'pdf_123', Secure_Token: 'old_secret' },
    { Evaluation_ID: 'EVAL-2', TA_Email: 'maya@uw.edu', Term: 'WIN27', Course_Code: 'ANTH 101', Prof_Name: 'Prof. Samira Patel', Status: 'TA_RESPONSE_PENDING', Secure_Token: 'eval_tok_maya' },
    { Evaluation_ID: 'EVAL-3', TA_Email: 'other@uw.edu', Term: 'AUT26', Course_Code: 'BIO A 201', Prof_Name: 'Prof. X', Status: 'COMPLETED', PDF_File_ID: 'pdf_other' }
  ];
  const prof = ctx.buildMyStudentProfile_();
  assert.strictEqual(prof.taEvaluations.length, 1, 'Should return only signed-in student completed TA evals');
  assert.strictEqual(prof.taEvaluations[0].courseCode, 'ARCHY 205');
  assert.ok(prof.taEvaluations[0].pdfUrl.includes('pdf_123'), 'Should construct Drive PDF link');
  assert.ok(!JSON.stringify(prof).includes('pdf_other') && !JSON.stringify(prof).includes('other@uw.edu'), 'Must never leak other student rows');
  assert.ok(!JSON.stringify(prof.taEvaluations).includes('old_secret'), 'Completed TA evals must not expose Secure_Token');
  const hrefs = prof.openActions.map(a => a.href);
  assert.ok(hrefs.some(h => h.includes('ci_tok_maya')), 'Open Mid-Quarter Check-In should be surfaced');
  assert.ok(hrefs.some(h => h.includes('eval_tok_maya')), 'Open TA Evaluation response link should be surfaced');
  assert.ok(hrefs.some(h => h.includes('?t=rev_tok_maya')), 'Open Annual Review link should use ?t=');
  assert.ok(!hrefs.some(h => h.includes('_other')), 'Must never surface other students open tokens');

  const sp = fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8');
  assert.ok(sp.includes('Signed TA Evaluations'), 'StudentProfilePage should render Signed TA Evaluations section');
});

test('Wave BB Part 2: buildFacultyOpenItemsPayload_ aggregates all 5 systems strictly for signed-in faculty', () => {
  const ctx = {
    C_: () => ({ APP_URL: 'https://script.google.com/a/macros/uw.edu/s/GRTEST/exec' }),
    module: { exports: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(GR_APP, 'WebApp.gs'), 'utf8'), ctx);
  const res = ctx.buildFacultyOpenItemsPayload_('ekim@uw.edu', {
    appUrl: 'https://script.google.com/a/macros/uw.edu/s/GRTEST/exec',
    taAppUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
    taEvalWebAppUrl: 'https://script.google.com/a/macros/uw.edu/s/TETEST/exec',
    todayIso: '2027-02-15',
    students: [{ Email: 'maya@uw.edu', Name: 'Maya Lin' }],
    feedbackRequests: [
      { Offering: 'ARCHY 501', Quarter: 'AUT2026', Instructor_Emails: 'ekim@uw.edu', Status: 'SENT', Secure_Token: 'cf_tok_1', Due_Date: '2026-12-18' },
      { Offering: 'ANTH 999', Quarter: 'AUT2026', Instructor_Emails: 'otherprof@uw.edu', Status: 'SENT', Secure_Token: 'cf_tok_other' }
    ],
    reviews: [
      { Student_Email: 'maya@uw.edu', Cycle: '2027', Type: 'ANNUAL', Program: 'PHD', Advisor_Emails: 'ekim@uw.edu', Status: 'ADVISOR_PENDING', Secure_Token: 'rev_tok_1', Due_Date: '2027-05-15' },
      { Student_Email: 'maya@uw.edu', Cycle: '2027', Type: 'ANNUAL', Program: 'PHD', Advisor_Emails: 'otherprof@uw.edu', Status: 'ADVISOR_PENDING', Secure_Token: 'rev_tok_other' }
    ],
    taAssignments: [{ Assignment_ID: 'ASG-1', Course_Code: 'ARCHY 205', TA_Name: 'Maya Lin', Quarter: 'Autumn 2027', Instructor_Email: 'ekim@uw.edu' }],
    taJobDescriptions: [
      { Assignment_ID: 'ASG-1', Instructor_Email: 'ekim@uw.edu', Status: 'INSTRUCTOR_PENDING', Instructor_Token: 'jd_tok_1' },
      { Assignment_ID: 'ASG-2', Instructor_Email: 'otherprof@uw.edu', Status: 'INSTRUCTOR_PENDING', Instructor_Token: 'jd_tok_other' }
    ],
    taEvaluations: [
      { Course_Code: 'ARCHY 205', TA_Name: 'Maya Lin', Term: 'AUT26', Instructor_Email: 'ekim@uw.edu', Status: 'PROF_EVAL_PENDING', Secure_Token: 'ev_tok_1' },
      { Course_Code: 'ANTH 101', TA_Name: 'Other', Term: 'AUT26', Instructor_Email: 'otherprof@uw.edu', Status: 'PROF_EVAL_PENDING', Secure_Token: 'ev_tok_other' }
    ],
    activeTaCycle: { Cycle_ID: '2027-28', Faculty_Review_Open: '2027-02-01', Faculty_Review_Due: '2027-03-01' },
    taCourses: [{ Course_Code: 'ARCHY 205', Lead_Instructors: 'ekim@uw.edu' }]
  });
  assert.strictEqual(res.openItems.length, 5, 'Should aggregate all 5 faculty action types');
  const systems = res.openItems.map(i => i.system);
  ['Course Feedback', 'Annual Review', 'TA Job Description', 'TA Evaluation', 'Course Update'].forEach(sys => {
    assert.ok(systems.includes(sys), 'Missing system: ' + sys);
  });
  assert.ok(!JSON.stringify(res).includes('_other'), 'Must never leak another faculty member tokens');
  assert.ok(res.openItems[0].detail.includes('Dec 18, 2026'), 'Should format ISO due date cleanly');

  const empty = ctx.buildFacultyOpenItemsPayload_('nobody@uw.edu', { appUrl: 'https://x.test', taAppUrl: 'https://y.test' });
  assert.strictEqual(empty.openItems.length, 0, 'Unmatched faculty should receive empty openItems');

  const homeHtml = fs.readFileSync(path.join(GR_APP, 'Home.html'), 'utf8');
  assert.ok(homeHtml.includes('myFacultyOpenItems') && homeHtml.includes('Your open items across UW Anthropology'), 'Home.html should wire Faculty Open Items hub');
});

test('Wave BB Part 2: In-app How to do this help drawer is wired and covers all 12 tasks', () => {
  const ctx = { module: { exports: {} } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'WebApp.gs'), 'utf8'), ctx);
  const rosterDrawer = ctx.uwShellHelpDrawerHtml_('roster');
  ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5'].forEach(id => {
    assert.ok(rosterDrawer.includes(id + ' ·'), 'Help drawer missing guide ' + id);
  });
  assert.ok(rosterDrawer.includes('For this page'), 'Roster focus should highlight relevant guides');
  assert.ok(rosterDrawer.includes('window.uwOpenHowToDrawer'), 'Help drawer should expose uwOpenHowToDrawer');
  assert.ok(!/\btitle="/.test(rosterDrawer), 'Help drawer must not use native title= attributes');

  const lp = fs.readFileSync(path.join(TA_APP, 'LaunchPage.html'), 'utf8');
  const rp = fs.readFileSync(path.join(GR_APP, 'RosterPage.html'), 'utf8');
  const rl = fs.readFileSync(path.join(GR_APP, 'ReviewRelease.html'), 'utf8');
  [lp, rp, rl].forEach((src, idx) => {
    assert.ok(src.includes('uwOpenHowToDrawer') && src.includes('uwShellHelpDrawerHtml_'), 'Page #' + idx + ' must wire How to do this drawer');
  });
});

console.log('Wave BB Part 1 & Part 2 tests passed:', passed + '/9');
