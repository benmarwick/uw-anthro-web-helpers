'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const TA_APP = path.resolve(__dirname, '..');
const GR_APP = path.resolve(__dirname, '..', '..', '..', 'grad-progress-review-workflow', 'app');
const EVAL_APP = path.resolve(__dirname, '..', '..', '..', 'ta-evaluation-workflow');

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

function loadLaunchService() {
  const ctx = {
    CONFIG: {
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
      GRAD_REVIEW_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/GRAD/exec',
      ACTIVE_CYCLE_ID: '2027-28',
      TABS: {}
    },
    launchDateWords_: (v) => String(v || '').slice(0, 10),
    module: { exports: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'LaunchService.gs'), 'utf8'), ctx);
  return ctx;
}

function extractClientFunction(html, fnName) {
  const re = new RegExp('function\\s+' + fnName + '\\s*\\([^)]*\\)\\s*\\{');
  const m = re.exec(html);
  assert.ok(m, 'Function ' + fnName + ' not found');
  let depth = 0;
  let i = m.index + m[0].length - 1;
  for (; i < html.length; i++) {
    const ch = html[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(m.index, i + 1);
    }
  }
  throw new Error('Unclosed function ' + fnName);
}

test('BD1: buildLaunchFacultyCourseRows_ builds compact A3 rows and sorts by course code', () => {
  const ctx = loadLaunchService();
  const rows = ctx.buildLaunchFacultyCourseRows_([
    { Course_Code: 'BIO A 201', Title: 'Principles of Biological Anthropology', Lead_Instructors: 'Prof. Lee', Active: 'TRUE', Summer_Only: 'FALSE' },
    { Course_Code: 'ARCHY 205', Title: 'Principles of Archaeology', Lead_Instructors: 'Prof. Kim', Active: 'TRUE', Summer_Only: 'FALSE' },
    { Course_Code: 'ANTH 101', Title: 'Exploring Sociocultural Diversity', Lead_Instructors: 'Prof. Patel', Active: 'TRUE', Summer_Only: 'FALSE' },
    { Course_Code: 'ANTH 499', Title: 'Summer Independent Study', Lead_Instructors: 'Prof. Ray', Active: 'TRUE', Summer_Only: 'TRUE' },
    { Course_Code: 'ARCHY 999', Title: 'Retired Course', Lead_Instructors: 'Prof. Old', Active: 'FALSE', Summer_Only: 'FALSE' }
  ], [
    { Cycle_ID: '2027-28', Course_Code: 'ARCHY 205', Request_Type: 'CONFIRM_NO_CHANGES', Review_Status: 'APPROVED', Submitted_At: '2027-02-10T18:00:00Z', Instructor_Name: 'Prof. Kim' },
    { Cycle_ID: '2027-28', Course_Code: 'BIO A 201', Request_Type: 'UPDATE_COURSE', Review_Status: 'PENDING', Submitted_At: '2027-02-12T18:00:00Z', Instructor_Name: 'Prof. Lee' }
  ], '2027-28');

  assert.strictEqual(rows.length, 3, 'Should include 3 active non-summer courses only');
  assert.strictEqual(rows[0].courseCode, 'ANTH 101');
  assert.strictEqual(rows[0].status, 'NOT_RESPONDED');
  assert.strictEqual(rows[1].courseCode, 'ARCHY 205');
  assert.strictEqual(rows[1].status, 'CONFIRMED');
  assert.strictEqual(rows[2].courseCode, 'BIO A 201');
  assert.strictEqual(rows[2].status, 'EDITS_PROPOSED');
});

test('BD1b: LaunchPage.html renders A3 Faculty Course Updates table and A6 Date column', () => {
  const lp = fs.readFileSync(path.join(TA_APP, 'LaunchPage.html'), 'utf8');
  assert.ok(lp.includes('id="a3FacultyCoursesTable"'), 'LaunchPage should render A3 Faculty Course Updates table');
  assert.ok(lp.includes('<th>Student</th><th>Offered Quarters</th><th>Guaranteed Funding</th><th>Annual Offer Status</th><th>Date</th>'), 'A6 Annual Offers table should include Date column');
  assert.ok(!/\btitle\s*=\s*"/.test(lp), 'LaunchPage must keep zero native title= attributes');
});

test('BD2: Faculty emails include ?view=faculty Faculty Hub link across all 3 apps without leaking into student emails or AR-7', () => {
  // 1. TA Allocation EmailRenderer + JobDescriptionService
  const taCtx = {
    CONFIG: {
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TA/exec',
      GRAD_REVIEW_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/GRAD/exec',
      EMAIL_SENDER_NAME: 'Test GPC',
      GPC_NAME: 'Test GPC',
      GPC_EMAIL: 'gpc@uw.edu',
      PRIVACY_POLICY_URL: 'https://example.org/privacy'
    },
    getSettings_: () => ({
      GRAD_REVIEW_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/GRAD/exec',
      GPC_NAME: 'Test GPC',
      GPC_EMAIL: 'gpc@uw.edu'
    }),
    module: { exports: {} }
  };
  vm.createContext(taCtx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'EmailRenderer.gs'), 'utf8'), taCtx);

  const facEmail = taCtx.renderTaAllocEmail_({
    heading: 'Job Description Ready',
    bodyParagraphs: ['Please review your TA job description.'],
    includeFacultyHubLink: true
  });
  assert.ok(facEmail.htmlBody.includes('?view=faculty'), 'TA Allocation faculty email HTML must include ?view=faculty');
  assert.ok(facEmail.body.includes('?view=faculty'), 'TA Allocation faculty email plain body must include ?view=faculty');

  const stuEmail = taCtx.renderTaAllocEmail_({
    heading: 'TA Offer',
    bodyParagraphs: ['You have a TA offer.'],
    includeStudentProfileLink: true
  });
  assert.ok(!stuEmail.htmlBody.includes('?view=faculty'), 'Student email must NOT include ?view=faculty');

  const jdSrc = fs.readFileSync(path.join(TA_APP, 'JobDescriptionService.gs'), 'utf8');
  assert.ok(jdSrc.includes('includeFacultyHubLink: true'), 'Instructor JD email should enable includeFacultyHubLink');

  // 2. Graduate Review CoreEmail + EmailEngine
  const grCtx = {
    escapeHtmlCore_: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    safeEmailUrlCore_: (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '')
  };
  vm.createContext(grCtx);
  vm.runInContext(fs.readFileSync(path.join(GR_APP, 'CoreEmail.gs'), 'utf8'), grCtx);
  const commonGr = {
    firstName: 'Elena',
    gpcName: 'Ben Marwick',
    privacyUrl: 'https://example.org/privacy',
    reference: 'TEST-1',
    facultyHubUrl: 'https://script.google.com/a/macros/uw.edu/s/GRAD/exec?view=faculty'
  };
  const grFac = grCtx.renderEmailTemplate_('CF-1', {
    termLabel: 'Autumn 2027',
    courseList: 'ARCHY 205',
    nCourses: 1,
    nStudents: 3,
    url: 'https://script.google.com/a/macros/uw.edu/s/GRAD/exec?view=instructor',
    dueShort: 'Fri 18 Dec',
    dueLong: 'Friday 18 December 2027'
  }, commonGr);
  assert.ok(grFac.html.includes('?view=faculty'), 'Graduate Review faculty email (CF-1) should include ?view=faculty');
  assert.ok(grFac.text.includes('?view=faculty'), 'Graduate Review faculty plain email (CF-1) should include ?view=faculty');

  const grAr7A = grCtx.renderEmailTemplate_('AR-7', {
    year: '2027',
    url: 'https://script.google.com/a/macros/uw.edu/s/GRAD/exec?view=student',
    rating: 'SATISFACTORY'
  }, Object.assign({}, commonGr, { firstName: 'Maya' }));
  const grAr7B = grCtx.renderEmailTemplate_('AR-7', {
    year: '2027',
    url: 'https://script.google.com/a/macros/uw.edu/s/GRAD/exec?view=student',
    rating: 'UNSATISFACTORY'
  }, Object.assign({}, commonGr, { firstName: 'Maya' }));
  assert.ok(!grAr7A.html.includes('?view=faculty'), 'AR-7 student email must NOT include ?view=faculty');
  assert.strictEqual(grAr7A.html, grAr7B.html, 'AR-7 must remain byte-for-byte identical regardless of rating');

  const grEngineSrc = fs.readFileSync(path.join(GR_APP, 'EmailEngine.gs'), 'utf8');
  assert.ok(grEngineSrc.includes("'?view=faculty'"), 'Graduate Review EmailEngine should pass facultyHubUrl');

  // 3. TA Evaluation EmailEngine
  const evalSrc = fs.readFileSync(path.join(EVAL_APP, 'EmailEngine.gs'), 'utf8');
  assert.ok(evalSrc.includes('facultyHub:'), 'TA Evaluation POLICY_LINKS_ should define facultyHub URL');
  assert.ok(evalSrc.includes('?view=faculty'), 'TA Evaluation EmailEngine should point to ?view=faculty');
  assert.ok(evalSrc.includes('includeFacultyHubLink: true'), 'TA Evaluation faculty invites should enable includeFacultyHubLink');
});

test('BD3: formatSelfProfileCvText builds clean CV lines and skips drafts/declined', () => {
  const spHtml = fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8');
  const fnSrc = extractClientFunction(spHtml, 'formatSelfProfileCvText');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const text = ctx.formatSelfProfileCvText({
    assignments: [
      { quarter: 'Autumn 2027', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', instructorName: 'Prof. Elena Kim', status: 'ACCEPTED' },
      { quarter: 'Winter 2028', courseCode: 'ANTH 101', courseTitle: 'Intro', instructorName: 'Prof. Patel', status: 'DECLINED' },
      { quarter: 'Spring 2028', courseCode: 'BIO A 201', courseTitle: 'Bio Anthro', instructorName: 'TBA', status: 'ACTIVE' }
    ],
    priorHistory: [
      { quarter: 'Autumn 2026', courseCode: 'ARCHY 105', courseTitle: 'World Prehistory', instructorName: 'Prof. Chen' },
      { quarter: 'Autumn 2027', courseCode: 'ARCHY 205', courseTitle: 'Duplicate Row', instructorName: 'Prof. Elena Kim' }
    ]
  });

  const lines = text.split('\n');
  assert.strictEqual(lines.length, 3, 'Should deduplicate and skip DECLINED assignments');
  assert.ok(lines[0].includes('ARCHY 205: Principles of Archaeology — Autumn 2027 (Instructor: Prof. Elena Kim)'), 'Line 1 format');
  assert.ok(!lines[1].includes('TBA'), 'Should omit TBA instructor');
  assert.ok(lines[2].includes('ARCHY 105: World Prehistory — Autumn 2026'), 'Prior history included');
  assert.ok(spHtml.includes('id="btnCopySelfCv"'), 'Self-profile should render Copy TA Teaching List (CV) button');
  assert.ok(!/\btitle\s*=\s*"/.test(spHtml), 'StudentProfilePage must keep zero native title= attributes');
});

test('BD4: buildUnifiedStudentDirectory_ computes advising quick-filter flags and counts', () => {
  const sp = require(path.join(TA_APP, 'StudentProgressService.gs'));
  const dir = sp.buildUnifiedStudentDirectory_(
    [
      { Email: 'a1@uw.edu', Name: 'Alice NoAdv', Program: 'PHD', Subfield: 'ARCHY', Entry_Quarter: 'AUT24', Status: 'ACTIVE', Advisor_Emails: '', Has_Doc_Comm: 'NO', Candidacy_Date: '' },
      { Email: 'b2@uw.edu', Name: 'Ben PostMaNoComm', Program: 'PHD', Subfield: 'ANTH', Entry_Quarter: 'AUT22', Status: 'ACTIVE', Advisor_Emails: 'prof1@uw.edu', UW_Degrees: 'MA Anthropology 2024', Has_Doc_Comm: 'NO', Candidacy_Date: '' },
      { Email: 'c3@uw.edu', Name: 'Cara Candidate', Program: 'PHD', Subfield: 'BIO A', Entry_Quarter: 'AUT21', Status: 'ACTIVE', Advisor_Emails: 'prof1@uw.edu', UW_Degrees: 'MA Anthropology 2023', Has_Doc_Comm: 'YES', Candidacy_Date: '2025-06-01' },
      { Email: 'd4@uw.edu', Name: 'Dan Master', Program: 'MA', Subfield: 'ARCHY', Entry_Quarter: 'AUT26', Status: 'ACTIVE', Advisor_Emails: 'prof1@uw.edu' },
      { Email: 'e5@uw.edu', Name: 'Eve Alumni', Program: 'PHD', Subfield: 'ANTH', Entry_Quarter: 'AUT19', Status: 'GRADUATED', Advisor_Emails: '' }
    ],
    [{ Email: 'prof1@uw.edu', Display_Name: 'Prof. One' }],
    [],
    {},
    'https://script.google.com/a/macros/uw.edu/s/TA/exec',
    '',
    [],
    [],
    [
      { Student_Email: 'a1@uw.edu', Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES', Verification_Status: 'GPC_VERIFIED' },
      { Student_Email: 'c3@uw.edu', Cycle_ID: '2026-27', Funded_AU: 'YES', Verification_Status: 'GPC_VERIFIED' },
      { Student_Email: 'd4@uw.edu', Cycle_ID: '2027-28', Funded_AU: 'YES', Verification_Status: 'REJECTED' }
    ],
    '2027-28'
  );

  assert.strictEqual(dir.counts.missingAdvisorOrComm, 2, 'Alice (no advisor) + Ben (post-MA PhD without active committee)');
  assert.strictEqual(dir.counts.preCandidacyPhd, 2, 'Alice + Ben are pre-candidacy PhD; Cara has candidacy; Dan is MA; Eve is graduated');
  assert.strictEqual(dir.counts.guaranteedFundingActive, 1, 'Only Alice has active 2027-28 guaranteed funding');

  const spHtml = fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8');
  assert.ok(spHtml.includes("id: 'missing_adv'"), 'Directory filter bar must include missing_adv chip');
  assert.ok(spHtml.includes("id: 'pre_cand_phd'"), 'Directory filter bar must include pre_cand_phd chip');
  assert.ok(spHtml.includes("id: 'funded_active'"), 'Directory filter bar must include funded_active chip');
});

test('BD5: buildDeptSummaryReportHtml renders aggregate metrics with zero individual names or confidential notes', () => {
  const lp = fs.readFileSync(path.join(TA_APP, 'LaunchPage.html'), 'utf8');
  assert.ok(lp.includes('id="btnDeptSummary"'), 'LaunchPage header must have Summary Report button');
  assert.ok(lp.includes('id="deptSummaryModal"'), 'LaunchPage must include deptSummaryModal');

  const fnSrc = extractClientFunction(lp, 'buildDeptSummaryReportHtml');
  const ctx = {
    ACTIVE_CYCLE_ID: '2027-28',
    yearName: (id) => String(id),
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const html = ctx.buildDeptSummaryReportHtml({
    cycle: { Cycle_ID: '2027-28' },
    roster: { gradReviewActiveCount: 42, incomingPendingCount: 5 },
    applicationsSummary: { submittedCount: 28 },
    annualOffers: { total: 22, sent: 22, accepted: 19 },
    facultyCourseRows: [
      { courseCode: 'ARCHY 205', status: 'CONFIRMED' },
      { courseCode: 'ANTH 101', status: 'NOT_RESPONDED' }
    ],
    advisorAudit: { totalAudited: 42, flaggedCount: 3, compliantCount: 39 },
    gradReviewSummary: {
      annualReview: { total: 42, finalizedCount: 35 },
      courseFeedback: { total: 60, releasedCount: 54 }
    },
    metrics: {
      tasks: [
        { key: 'guaranteedCoverage', detail: '18 / 18 covered', done: 18, total: 18, activityState: 'completed' },
        { key: 'offerYield', detail: '19 / 22 accepted', done: 19, total: 22, activityState: 'in_progress' },
        { key: 'jobDescriptions', detail: '16 / 19 signed', done: 16, total: 19, activityState: 'in_progress' },
        { key: 'midQuarterCheckIn', detail: '15 / 19 submitted', done: 15, total: 19, activityState: 'in_progress' },
        { key: 'evaluationsAndTimesheets', detail: '12 / 19 completed', done: 12, total: 19, activityState: 'in_progress' }
      ]
    },
    // Ensure even if confidential/individual objects exist on DASH they are never rendered
    midQuarterCheckInTable: { allowed: true, rows: [{ taName: 'Secret Student Name', taEmail: 'secret@uw.edu' }] }
  }, new Date(2027, 4, 15));

  assert.ok(html.includes('UW Anthropology — Graduate Program Summary'), 'Should render report heading');
  assert.ok(html.includes('Academic Year 2027-28'), 'Should render academic year');
  assert.ok(html.includes('May 15, 2027'), 'Should render human-readable date');
  assert.ok(html.includes('>42<'), 'Should include active student count');
  assert.ok(html.includes('19 / 22'), 'Should include annual TA offer count');
  assert.ok(html.includes('39 / 42'), 'Should include advisor audit compliance');
  assert.ok(html.includes('35 / 42 finalized'), 'Should include annual review count');
  assert.ok(html.includes('54 / 60 released'), 'Should include course feedback count');
  assert.ok(html.includes('<td>Done</td>') && html.includes('<td>In progress</td>'), 'Should distinguish completed tasks from in-progress tasks even when numeric done > 0');
  assert.ok(html.includes('contains no individual student names'), 'Should include privacy governance footer');
  assert.ok(!html.includes('Secret Student Name') && !html.includes('secret@uw.edu'), 'Must NEVER leak individual student names or emails');
});

console.log('\nWave BD test summary: ' + passed + ' passed.');
