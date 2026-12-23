'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const TA_APP = path.resolve(__dirname, '..');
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

function loadLaunchService() {
  const ctx = {
    CONFIG: {
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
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

test('buildLaunchJobDescriptionRows_ builds one row per active TA assignment with profile email', () => {
  const ctx = loadLaunchService();
  const rows = ctx.buildLaunchJobDescriptionRows_([
    { Assignment_ID: 'A1', Cycle_ID: '2027-28', TA_Name: 'Maya Lin', TA_Email: 'maya@uw.edu', Course_Code: 'ARCHY 205', Quarter: 'AUT27', Instructor_Name: 'Prof. Kim', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'COMPLETED', Job_Desc_PDF_URL: 'https://drive.google.com/file/d/jd1/view' },
    { Assignment_ID: 'A2', Cycle_ID: '2027-28', TA_Name: 'Devon Brooks', TA_Email: 'dbrooks@uw.edu', Course_Code: 'ANTH 101', Quarter: 'AUT27', Instructor_Name: 'Prof. Patel', Assignment_Status: 'PROPOSED', Job_Desc_Status: 'NOT_SENT' }
  ], '2027-28');
  assert.strictEqual(rows.length, 1, 'PROPOSED assignments must be excluded from Q2 Job Descriptions table');
  assert.strictEqual(rows[0].taEmail, 'maya@uw.edu');
  assert.strictEqual(rows[0].jdStatus, 'COMPLETED');
  assert.ok(rows[0].pdfUrl.includes('jd1'));
});

test('buildLaunchMidQuarterRows_ builds one row per TA, strips prose, and enforces canSeeCheckInNames', () => {
  const ctx = loadLaunchService();
  const asgs = [
    { Assignment_ID: 'A1', Cycle_ID: '2027-28', TA_Name: 'Maya Lin', TA_Email: 'maya@uw.edu', Course_Code: 'ARCHY 205', Quarter: 'AUT27', Instructor_Name: 'Prof. Kim', Assignment_Status: 'ACTIVE' },
    { Assignment_ID: 'A2', Cycle_ID: '2027-28', TA_Name: 'Devon Brooks', TA_Email: 'dbrooks@uw.edu', Course_Code: 'ANTH 101', Quarter: 'AUT27', Instructor_Name: 'Prof. Patel', Assignment_Status: 'ACCEPTED' }
  ];
  const checkIns = [
    { Assignment_ID: 'A1', Cycle_ID: '2027-28', Status: 'SUBMITTED', Submitted_At: '2027-11-04', Wants_GPC_CheckIn: 'YES', Timesheet_Source: 'LINKED_SHEET', Going_Well: 'SECRET PROSE', Could_Be_Improved: 'PRIVATE', GPC_Notes: 'STAFF NOTE' }
  ];
  const allowed = ctx.buildLaunchMidQuarterRows_(asgs, checkIns, '2027-28', true);
  assert.strictEqual(allowed.allowed, true);
  assert.strictEqual(allowed.rows.length, 2);
  const maya = allowed.rows.find(r => r.taEmail === 'maya@uw.edu');
  const devon = allowed.rows.find(r => r.taEmail === 'dbrooks@uw.edu');
  assert.strictEqual(maya.status, 'SUBMITTED');
  assert.strictEqual(maya.wantsChat, true);
  assert.strictEqual(maya.timesheetConfirmed, true);
  assert.strictEqual(devon.status, 'NOT_SENT');
  const dump = JSON.stringify(allowed);
  assert.ok(!dump.includes('SECRET PROSE') && !dump.includes('PRIVATE') && !dump.includes('STAFF NOTE'), 'Check-in table must never leak free-text prose');

  const blocked = ctx.buildLaunchMidQuarterRows_(asgs, checkIns, '2027-28', false);
  assert.strictEqual(blocked.allowed, false);
  assert.strictEqual(blocked.rows.length, 0, 'Non-GPC/Advisor viewers must not see individual TA check-in names');
});

test('buildLaunchOutstanding_ attaches studentEmail only to student rows', () => {
  const ctx = loadLaunchService();
  const out = ctx.buildLaunchOutstanding_({
    cycle: { Cycle_ID: '2027-28' },
    courses: [],
    facultyRequests: [],
    applications: [{ Cycle_ID: '2027-28', First_Name: 'Maya', Last_Name: 'Lin', Student_Email: 'maya@uw.edu', Status: 'DRAFT' }],
    assignments: [
      { Assignment_ID: 'A1', Cycle_ID: '2027-28', TA_Name: 'Maya Lin', TA_Email: 'maya@uw.edu', Instructor_Name: 'Prof. Kim', Instructor_Email: 'ekim@uw.edu', Course_Code: 'ARCHY 205', Quarter: 'AUT27', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'TA_REVIEW_PENDING' },
      { Assignment_ID: 'A2', Cycle_ID: '2027-28', TA_Name: 'Devon Brooks', TA_Email: 'dbrooks@uw.edu', Instructor_Name: 'Prof. Patel', Instructor_Email: 'spatel@uw.edu', Course_Code: 'ANTH 101', Quarter: 'AUT27', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'INSTRUCTOR_PENDING' }
    ],
    midQuarterCheckIns: []
  }, { canSeeCheckInNames: true });
  assert.strictEqual(out.applicationsAndFunding.rows[0].studentEmail, 'maya@uw.edu');
  assert.strictEqual(out.jobDescriptions.rows[0].studentEmail, 'maya@uw.edu', 'TA-waiting JD row should carry studentEmail');
  assert.strictEqual(out.jobDescriptions.rows[1].studentEmail, '', 'Instructor-waiting JD row must NOT link instructor as student');
  assert.strictEqual(out.midQuarterCheckIn.rows[0].studentEmail, 'maya@uw.edu');
});

test('LaunchPage.html renders Q2 and Q3 tables and links every student name to Student Profile', () => {
  const lp = fs.readFileSync(path.join(TA_APP, 'LaunchPage.html'), 'utf8');
  assert.ok(lp.includes('id="q2JobDescTable"'), 'LaunchPage should render Q2 Job Descriptions table');
  assert.ok(lp.includes('id="q3MidQuarterTable"'), 'LaunchPage should render Q3 Mid-Quarter Check-In results table');
  assert.ok(lp.includes('r.studentEmail\n          ? studentProfileLink(') || lp.includes('r.studentEmail ? studentProfileLink('), 'buildTaskOutstandingHtml must link student rows');
  const wb = fs.readFileSync(path.join(TA_APP, 'WorkbenchPage.html'), 'utf8');
  assert.ok(wb.includes('p.taEmail ? studentProfileLink(p.taName || p.taEmail, p.taEmail)'), 'Workbench ranking preview must link TA names');
  assert.ok(lp.includes('(row.taEmail || row.TA_Email) ? studentProfileLink(row.taName || row.TA_Name'), 'Q5 Safe-Mode table must link TA names');
  assert.ok(lp.includes('(row.taEmail || row.TA_Email) ? studentProfileLink(row.taName || row.taEmail'), 'Q5 Live table must link TA names');
  assert.ok(lp.includes('resolved.map(r => r.email ? studentProfileLink(r.name || r.email, r.email, appUrl)'), 'A1 resolved list must link student names');
  assert.ok(!lp.includes("esc(row.taName || row.TA_Name || '—') + '</td>'"), 'No unlinked TA cell in Q5 Safe-Mode table');
  assert.ok(!lp.includes("esc(row.taName || row.taEmail || '—') + '</td>'"), 'No unlinked TA cell in Q5 Live table');
});

test('WorkbenchPage, ReviewRelease, and Program link student names to Student Profile', () => {
  const wb = fs.readFileSync(path.join(TA_APP, 'WorkbenchPage.html'), 'utf8');
  assert.ok(wb.includes('studentProfileLink(r.taName || r.taEmail || \'—\', r.taEmail, false)'), 'Workbench TA Eval modal should link TA names');
  assert.ok(wb.includes('studentProfileLink(a.TA_Name || a.TA_Email || \'—\', a.TA_Email, false)'), 'Workbench Batch Email modal should link TA names');
  assert.ok(wb.includes('studentProfileLink(r.studentName || r.studentEmail, r.studentEmail, true)'), 'Workbench Annual Offers modal should link student names');
  assert.ok(wb.includes('studentProfileLink(ev.taName || ev.taEmail || \'—\', ev.taEmail, true)'), 'Workbench TA Evaluations tab should link TA names');

  const cfGs = fs.readFileSync(path.join(GR_APP, 'CourseFeedback.gs'), 'utf8');
  const revGs = fs.readFileSync(path.join(GR_APP, 'Reviews.gs'), 'utf8');
  const relHtml = fs.readFileSync(path.join(GR_APP, 'ReviewRelease.html'), 'utf8');
  const progHtml = fs.readFileSync(path.join(GR_APP, 'Program.html'), 'utf8');
  assert.ok(cfGs.includes('studentEmail: normEmail_(c.Student_Email)'), 'releasePageData comments include studentEmail');
  assert.ok(cfGs.includes('studentEmail: normEmail_(f.Student_Email)'), 'releasePageData followups include studentEmail');
  assert.ok(cfGs.includes('studentEmail: normEmail_(r.Student_Email)'), 'recordsForReviewer_ includes studentEmail');
  assert.ok(revGs.includes('studentEmail: normEmail_(r.Student_Email)'), 'programViewData includes studentEmail');
  assert.ok(relHtml.includes('studentProfileLinkHtml(c.student, c.studentEmail)'), 'ReviewRelease links comment student headings');
  assert.ok(relHtml.includes('studentProfileLinkHtml(f.student, f.studentEmail)'), 'ReviewRelease links followup student headings');
  assert.ok(relHtml.includes('studentProfileLinkHtml(r.student, r.studentEmail)'), 'ReviewRelease links yearly record student headings');
  assert.ok(progHtml.includes('studentProfileLinkHtml(r.student, r.studentEmail)'), 'Program links annual review student headings');
});

console.log('Wave BC tests passed:', passed + '/5');
