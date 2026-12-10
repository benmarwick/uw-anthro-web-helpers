/**
 * Wave AS Verification Suite, Part 2: Workbench and ASE Document Editor.
 *
 * ASE Document Editor (item 6):
 *   - a decision on a faculty request: reject needs a reason, a decided request cannot be decided
 *     again, the course is changed before the request is marked, and the coordinator can change
 *     the proposed text before applying it
 *   - who sent a request: the signed-in UW account is compared with the listed instructor
 *   - the page shows every proposed field, the confirmations, the decided requests and one next step
 *
 * Workbench (item 3, and the item 1 "next step" card):
 *   - tabs in work order; the page opens once on the tab with work waiting, never over the person's choice
 *   - the next step is worked out from loaded data and, for the year it belongs to, the calendar
 *   - one place for action results (notifications); empty lists link to the ranking on Launch
 *   - tags on assignment rows: sent date, annual offer, job description, evaluation
 *   - funding and seniority are confirmed in the application row; the write paths are run here with
 *     stand-ins for the spreadsheet
 *
 * Run: node ta-allocation-workflow/app/tests/wave_as2.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');
const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
const fu = require(path.join(appDir, 'FacultyUpdateService.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

function readApp(fileName) {
  return fs.readFileSync(path.join(appDir, fileName), 'utf8').replace(/\r\n/g, '\n');
}

/** One function of a page, found by its first line (four spaces of indent). */
function pageFunction(fileName, name) {
  const page = readApp(fileName);
  const plain = page.indexOf('    function ' + name + '(');
  const asyncStart = page.indexOf('    async function ' + name + '(');
  const start = plain !== -1 ? plain : asyncStart;
  assert(start !== -1, 'Function not found in ' + fileName + ': ' + name);
  const end = page.indexOf('\n    }\n', start);
  assert(end !== -1, 'End of function not found: ' + name);
  return page.slice(start, end + 7);
}

function escapeHtml(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const COORDINATOR = 'coordinator@uw.edu';

const CURRENT_COURSE = {
  _rowNumber: 2,
  Course_Code: 'ANTH 101',
  Subfield: 'ANTH',
  Title: 'Intro to Anthropology',
  Quarters_Offered: 'AUT, WIN',
  Job_Description: 'Lead two sections.',
  Raw_Course_Eligibility: 'ANTH 101 or equivalent.',
  Other_Criteria: '',
  Lead_Instructors: '',
  Active: 'TRUE'
};

function pendingEdit(overrides) {
  return Object.assign({
    _rowNumber: 5,
    Request_ID: 'FCR-1',
    Cycle_ID: '2027-28',
    Submitted_At: '2026-12-05T18:00:00.000Z',
    Instructor_Email: 'prof.a@uw.edu',
    Instructor_Name: 'Prof A',
    Request_Type: 'EDIT_COURSE',
    Course_Code: 'ANTH 101',
    Subfield: 'ANTH',
    Proposed_Title: '',
    Proposed_Quarters: '',
    Proposed_Job_Description: 'Lead three sections.',
    Proposed_Eligibility: '',
    Proposed_Other_Criteria: '',
    Change_Rationale: 'One more section this year.',
    Review_Status: 'PENDING',
    Reviewed_By: '',
    Reviewed_At: '',
    GPC_Notes: ''
  }, overrides || {});
}

// ---------------------------------------------------------------------------------------------
// AS6: a decision on a faculty request
// ---------------------------------------------------------------------------------------------

test('AS6: rejecting needs a reason, and a request already decided cannot be decided again', () => {
  const noReason = fu.buildFacultyRequestDecision_(pendingEdit(), { decision: 'REJECTED', gpcNotes: '   ' }, CURRENT_COURSE);
  assert.strictEqual(noReason.error, 'Give a reason for rejecting this request. The reason is saved with the request.');

  const withReason = fu.buildFacultyRequestDecision_(pendingEdit(), { decision: 'REJECTED', gpcNotes: 'Duplicate of FCR-0.' }, CURRENT_COURSE);
  assert.strictEqual(withReason.error, undefined);
  assert.strictEqual(withReason.decision, 'REJECTED');
  assert.strictEqual(withReason.notes, 'Duplicate of FCR-0.');

  const approved = pendingEdit({ Review_Status: 'APPROVED', Reviewed_By: COORDINATOR });
  const again = fu.buildFacultyRequestDecision_(approved, { decision: 'REJECTED', gpcNotes: 'Changed my mind.' }, CURRENT_COURSE);
  assert.strictEqual(again.error, 'This request was already approved by ' + COORDINATOR + '. Reload the page to see the current list.');

  const confirmed = pendingEdit({ Review_Status: 'CONFIRMED', Request_Type: 'CONFIRM_NO_CHANGE' });
  assert(/already confirmed with no changes/.test(fu.buildFacultyRequestDecision_(confirmed, { decision: 'APPROVED' }, CURRENT_COURSE).error));

  assert.strictEqual(fu.buildFacultyRequestDecision_(pendingEdit(), { decision: 'MAYBE' }, CURRENT_COURSE).error, 'Choose approve or reject for this request.');
  assert(/not found/.test(fu.buildFacultyRequestDecision_(null, { decision: 'APPROVED' }, null).error));
});

test('AS6: the coordinator can change the proposed text before applying; only real changes count', () => {
  const request = pendingEdit();
  const plan = fu.buildFacultyRequestDecision_(request, {
    decision: 'APPROVED',
    gpcNotes: 'Agreed with the chair.',
    modified: {
      title: 'Intro to Anthropology',            // the current title, left as it was in the box
      quarters: '',                              // an empty box keeps the current text
      jobDescription: 'Lead three sections.',    // the same as the proposal
      eligibility: 'ANTH 101, or a similar course elsewhere.',
      otherCriteria: 'Experience with large lectures.'
    }
  }, CURRENT_COURSE);

  assert.deepStrictEqual(plan.modifiedFields, ['Eligibility', 'Other criteria']);
  assert.strictEqual(plan.effectiveRequest.Proposed_Eligibility, 'ANTH 101, or a similar course elsewhere.');
  assert.strictEqual(plan.effectiveRequest.Proposed_Other_Criteria, 'Experience with large lectures.');
  assert.strictEqual(plan.effectiveRequest.Proposed_Title, '', 'A box left at the current text is not a change');
  assert.strictEqual(plan.effectiveRequest.Proposed_Quarters, '', 'An empty box changes nothing');
  assert.strictEqual(plan.effectiveRequest.Proposed_Job_Description, 'Lead three sections.');
  assert.strictEqual(plan.notes, 'Changed by the coordinator before applying: Eligibility, Other criteria. Agreed with the chair.');
  assert.strictEqual(request.Proposed_Eligibility, '', 'The request as the instructor sent it is left alone');

  const plain = fu.buildFacultyRequestDecision_(pendingEdit(), { decision: 'APPROVED', gpcNotes: '' }, CURRENT_COURSE);
  assert.deepStrictEqual(plain.modifiedFields, []);
  assert.strictEqual(plain.notes, '');

  const retire = fu.buildFacultyRequestDecision_(pendingEdit({ Request_Type: 'RETIRE_COURSE' }), {
    decision: 'APPROVED', modified: { title: 'Something else' }
  }, CURRENT_COURSE);
  assert.deepStrictEqual(retire.modifiedFields, [], 'A retirement has no text to change');

  const rejected = fu.buildFacultyRequestDecision_(pendingEdit(), {
    decision: 'REJECTED', gpcNotes: 'Not this year.', modified: { title: 'Something else' }
  }, CURRENT_COURSE);
  assert.deepStrictEqual(rejected.modifiedFields, [], 'A rejection applies nothing');
});

/**
 * Stand-ins for the spreadsheet, enough to run reviewFacultyRequest. Every cell write and every
 * version record is kept in order, so a test can see what was written and when.
 */
function withSpreadsheetStandIns(options, run) {
  const names = ['assertAdmin_', 'getTab_', 'readTabObjects_', 'logAudit_', 'recordAseVersion_', 'appendTabObject_', 'getSettings_'];
  const saved = {};
  names.forEach((name) => { saved[name] = global[name]; });
  const writes = [];
  const audits = [];
  const versions = [];
  const requestHeaders = cfg.SHEET_SCHEMAS_.Faculty_Change_Requests;
  const courseHeaders = cfg.SHEET_SCHEMAS_.Courses;
  try {
    global.assertAdmin_ = () => COORDINATOR;
    global.getSettings_ = () => ({ ACTIVE_CYCLE_ID: '2027-28' });
    global.readTabObjects_ = (tabName) => {
      if (tabName === cfg.CONFIG.TABS.FACULTY_REQUESTS) return options.requests;
      if (tabName === cfg.CONFIG.TABS.COURSES) return options.courses;
      if (tabName === cfg.CONFIG.TABS.CYCLES) return options.cycles || [{ Cycle_ID: '2027-28' }, { Cycle_ID: '2026-27' }];
      if (tabName === cfg.CONFIG.TABS.CYCLE_SNAPSHOTS) return options.snapshots || [];
      return [];
    };
    global.getTab_ = (tabName) => {
      if (tabName === cfg.CONFIG.TABS.COURSES && options.coursesTabFails) throw new Error('The Courses tab could not be opened.');
      const headers = tabName === cfg.CONFIG.TABS.COURSES ? courseHeaders : requestHeaders;
      return {
        getRange: (row, column, rowCount, columnCount) => ({
          setValue: (value) => writes.push({ tab: tabName, row: row, column: headers[column - 1], value: value }),
          setValues: (values) => {
            values[0].forEach((value, index) => {
              writes.push({ tab: tabName, row: row, column: headers[column - 1 + index], value: value });
            });
          }
        })
      };
    };
    global.logAudit_ = (action, entity, id, before, after, details) => audits.push({ action: action, id: id, details: details });
    global.recordAseVersion_ = (record) => versions.push(record);
    global.appendTabObject_ = (tabName, record) => writes.push({ tab: tabName, row: 'new', column: '(whole row)', value: record });
    run({ writes: writes, audits: audits, versions: versions });
  } finally {
    names.forEach((name) => { global[name] = saved[name]; });
  }
}

test('AS6: approving with changes writes the changed text to the course and leaves the request as sent', () => {
  withSpreadsheetStandIns({ requests: [pendingEdit()], courses: [CURRENT_COURSE] }, (seen) => {
    const result = fu.reviewFacultyRequest({
      requestId: 'FCR-1',
      decision: 'APPROVED',
      gpcNotes: '',
      modified: { jobDescription: 'Lead three sections and hold office hours.' }
    });
    assert.deepStrictEqual(result, { success: true, requestId: 'FCR-1', decision: 'APPROVED', modifiedFields: ['Job description'] });

    const courseWrites = seen.writes.filter((w) => w.tab === cfg.CONFIG.TABS.COURSES);
    const requestWrites = seen.writes.filter((w) => w.tab === cfg.CONFIG.TABS.FACULTY_REQUESTS);
    const written = {};
    courseWrites.forEach((w) => { written[w.column] = w.value; });
    assert.strictEqual(written.Job_Description, 'Lead three sections and hold office hours.');
    assert.strictEqual(written.Title, 'Intro to Anthropology', 'A field with no proposal keeps its current text');
    assert.strictEqual(written.Raw_Course_Eligibility, 'ANTH 101 or equivalent.');

    assert.deepStrictEqual(requestWrites.map((w) => w.column), ['Review_Status', 'Reviewed_By', 'Reviewed_At', 'GPC_Notes'], 'Only the four decision cells of the request are written');
    assert.strictEqual(requestWrites[0].value, 'APPROVED');
    assert.strictEqual(requestWrites[1].value, COORDINATOR);
    assert.strictEqual(requestWrites[3].value, 'Changed by the coordinator before applying: Job description.');

    const firstRequestWriteAt = seen.writes.indexOf(requestWrites[0]);
    const lastCourseWriteAt = seen.writes.indexOf(courseWrites[courseWrites.length - 1]);
    assert(lastCourseWriteAt < firstRequestWriteAt, 'The course is changed before the request is marked approved');

    assert.strictEqual(seen.versions.length, 1);
    assert.strictEqual(seen.audits[0].action, 'FACULTY_REQUEST_APPROVED');
    assert.deepStrictEqual(seen.audits[0].details.modifiedFields, ['Job description']);
    assert.deepStrictEqual(seen.audits[0].details.modifiedText['Job description'], {
      asSent: 'Lead three sections.',
      applied: 'Lead three sections and hold office hours.'
    });
  });
});

test('AS6: nothing is written when a decision is refused, or when the course cannot be changed', () => {
  withSpreadsheetStandIns({ requests: [pendingEdit()], courses: [CURRENT_COURSE] }, (seen) => {
    assert.throws(() => fu.reviewFacultyRequest({ requestId: 'FCR-1', decision: 'REJECTED', gpcNotes: '' }), /Give a reason for rejecting/);
    assert.throws(() => fu.reviewFacultyRequest({ requestId: '', decision: 'APPROVED' }), /No request was named/);
    assert.throws(() => fu.reviewFacultyRequest({ requestId: 'FCR-404', decision: 'APPROVED' }), /not found/);
    assert.strictEqual(seen.writes.length, 0);
    assert.strictEqual(seen.audits.length, 0);
  });

  const decided = pendingEdit({ Review_Status: 'REJECTED', Reviewed_By: COORDINATOR });
  withSpreadsheetStandIns({ requests: [decided], courses: [CURRENT_COURSE] }, (seen) => {
    assert.throws(() => fu.reviewFacultyRequest({ requestId: 'FCR-1', decision: 'APPROVED' }), /already rejected by coordinator@uw\.edu/);
    assert.strictEqual(seen.writes.length, 0, 'A second click or a second browser tab cannot apply a request twice');
  });

  withSpreadsheetStandIns({ requests: [pendingEdit()], courses: [CURRENT_COURSE], coursesTabFails: true }, (seen) => {
    assert.throws(() => fu.reviewFacultyRequest({ requestId: 'FCR-1', decision: 'APPROVED' }), /Courses tab could not be opened/);
    assert.strictEqual(seen.writes.length, 0, 'The request stays pending when the course was not updated');
  });

  withSpreadsheetStandIns({ requests: [pendingEdit()], courses: [CURRENT_COURSE] }, (seen) => {
    fu.reviewFacultyRequest({ requestId: 'FCR-1', decision: 'REJECTED', gpcNotes: 'Not this year.' });
    assert.strictEqual(seen.writes.filter((w) => w.tab === cfg.CONFIG.TABS.COURSES).length, 0, 'A rejection does not touch the course');
    assert.strictEqual(seen.writes.filter((w) => w.column === 'GPC_Notes')[0].value, 'Not this year.');
  });
});

test('AS6: the editor lists the requests of the academic year being viewed', () => {
  const savedCriteriaBuilder = global.buildCriteriaBySubfield_;
  global.buildCriteriaBySubfield_ = () => ({});
  const requests = [
    pendingEdit({ Request_ID: 'FCR-NEXT', Cycle_ID: '2027-28' }),
    pendingEdit({ Request_ID: 'FCR-NOW', Cycle_ID: '2026-27' })
  ];
  withSpreadsheetStandIns({ requests: requests, courses: [CURRENT_COURSE] }, () => {
    global.getSettings_ = () => ({ ACTIVE_CYCLE_ID: '2027-28', MASTER_TIMESHEET_ID: 'x', FORECAST_SPREADSHEET_ID: 'y', FORECAST_SHEET_NAME: 'TA needs' });
    const viewedEarlierYear = fu.getCurationQueueData('2026-27');
    assert.strictEqual(viewedEarlierYear.cycle.Cycle_ID, '2026-27');
    assert.deepStrictEqual(viewedEarlierYear.requests.map((r) => r.Request_ID), ['FCR-NOW']);
    assert.strictEqual(viewedEarlierYear.requests[0].currentCourse.Title, 'Intro to Anthropology');

    const liveYear = fu.getCurationQueueData();
    assert.deepStrictEqual(liveYear.requests.map((r) => r.Request_ID), ['FCR-NEXT'], 'With no year named, the live academic year is used');

    const unknownYear = fu.getCurationQueueData('1999-00');
    assert.strictEqual(unknownYear.cycle.Cycle_ID, '2027-28', 'An unknown year falls back to the live academic year');
  });
  global.buildCriteriaBySubfield_ = savedCriteriaBuilder;
  const page = readApp('CurationPage.html');
  assert(page.includes('}).getCurationQueueData(VIEWED_CYCLE_ID);'), 'The page asks for the year it is viewing');

  // The publish time shown belongs to the year being viewed, never to another year.
  const snapshots = [
    { Cycle_ID: '2026-27', Version_Label: 'v3.0', Published_At: '2026-05-01T10:00:00.000Z' },
    { Cycle_ID: '2026-27', Version_Label: 'v4.0', Published_At: '2026-12-06T10:00:00.000Z' }
  ];
  assert.deepStrictEqual(fu.latestAseSnapshotForYear_(snapshots, '2026-27'), { versionLabel: 'v4.0', publishedAt: '2026-12-06T10:00:00.000Z' });
  assert.strictEqual(fu.latestAseSnapshotForYear_(snapshots, '2027-28'), null, 'A year with no published document has none');
  assert.strictEqual(fu.latestAseSnapshotForYear_(null, '2027-28'), null);
  global.buildCriteriaBySubfield_ = () => ({});
  withSpreadsheetStandIns({ requests: [], courses: [CURRENT_COURSE], snapshots: snapshots }, () => {
    global.getSettings_ = () => ({ ACTIVE_CYCLE_ID: '2026-27', MASTER_TIMESHEET_ID: 'x', FORECAST_SPREADSHEET_ID: 'y', FORECAST_SHEET_NAME: 'TA needs' });
    assert.strictEqual(fu.getCurationQueueData('2027-28').latestSnapshot, null, 'Next year is not shown as published because the live year is');
    assert.strictEqual(fu.getCurationQueueData('2026-27').latestSnapshot.versionLabel, 'v4.0');
  });
  global.buildCriteriaBySubfield_ = savedCriteriaBuilder;
  assert(!page.includes('getAseDocumentData'), 'The page no longer asks for the publish time of the live year');
  assert(page.includes("metaEl.textContent = 'not published yet for ' + yearWords();"), 'The button says which year is not published');
  assert(page.includes("yearLabel.textContent = '(academic year ' + yearWords() + ')';"), 'The page says which year the requests belong to');
});

// ---------------------------------------------------------------------------------------------
// AS6: who sent a request
// ---------------------------------------------------------------------------------------------

test('AS6: the sender is checked by signed-in account, never by the name they typed', () => {
  const listed = { names: ['Prof A'], emails: ['prof.a@uw.edu'] };
  const students = { 'grad.student@uw.edu': true, 'teaching.grad@uw.edu': true };

  const fromInstructor = fu.describeRequestProposer_(pendingEdit(), listed, students);
  assert.strictEqual(fromInstructor.listedInstructor, 'yes');
  assert.strictEqual(fromInstructor.graduateStudent, 'no');
  assert.strictEqual(fromInstructor.account, 'prof.a@uw.edu');

  // A graduate student who types the instructor's name is still flagged.
  const impersonated = pendingEdit({ Instructor_Email: 'Grad.Student@uw.edu', Instructor_Name: 'Prof A' });
  const fromStudent = fu.describeRequestProposer_(impersonated, listed, students);
  assert.strictEqual(fromStudent.listedInstructor, 'no');
  assert.strictEqual(fromStudent.graduateStudent, 'yes');
  assert.strictEqual(fromStudent.listedNote, 'This account is not the instructor listed for this course (Prof A).');

  // A graduate student can be the listed instructor: both are reported.
  const teachingStudent = pendingEdit({ Instructor_Email: 'teaching.grad@uw.edu' });
  const both = fu.describeRequestProposer_(teachingStudent, { names: ['Grad, Teaching'], emails: ['teaching.grad@uw.edu'] }, students);
  assert.strictEqual(both.listedInstructor, 'yes');
  assert.strictEqual(both.graduateStudent, 'yes');
});

test('AS6: when the check cannot be made, it says so and does not guess', () => {
  const students = { 'grad.student@uw.edu': true };
  const nobodyListed = fu.describeRequestProposer_(pendingEdit(), { names: [], emails: [] }, students);
  assert.strictEqual(nobodyListed.listedInstructor, 'unknown');
  assert.strictEqual(nobodyListed.listedNote, 'No instructor is listed for this course, so this could not be checked.');

  const noAccountFound = fu.describeRequestProposer_(pendingEdit(), { names: ['Prof A'], emails: [] }, students);
  assert.strictEqual(noAccountFound.listedInstructor, 'unknown');
  assert.strictEqual(noAccountFound.listedNote, 'No UW account was found for the listed instructor (Prof A), so this could not be checked.');

  const noRoster = fu.describeRequestProposer_(pendingEdit(), { names: ['Prof A'], emails: ['prof.a@uw.edu'] }, null);
  assert.strictEqual(noRoster.graduateStudent, 'unknown');
});

test('AS6: listed instructors come from the Curriculum Forecast, including joint course codes', () => {
  const names = fu.forecastInstructorNamesByCourse_([
    { Prefix: 'ANTH', 'Course #': '101', Quarter: 'AU', Instructor: 'Prof A' },
    { Prefix: 'ANTH', 'Course #': '101', Quarter: 'WI', Instructor: 'Prof B' },
    { Prefix: 'ANTH', 'Course #': '101', Quarter: 'SP', Instructor: 'Prof A' },
    { Prefix: 'ARCHY', 'Course #': '235', Quarter: 'AU', Instructor: 'Prof C' },
    { Prefix: 'BIO A', 'Course #': '201', Quarter: 'AU', Instructor: '' }
  ]);
  assert.deepStrictEqual(names.ANTH101, ['Prof A', 'Prof B']);
  assert.deepStrictEqual(names.ARCHY235, ['Prof C']);
  assert.strictEqual(names.BIOA201, undefined);
  assert.deepStrictEqual(fu.forecastKeysForCourse_('ARCHY 235/535'), ['ARCHY235535', 'ARCHY235', 'ARCHY535']);
  assert.deepStrictEqual(fu.forecastKeysForCourse_('BIO A 201'), ['BIOA201']);
});

test('AS6: the who-sent-this check covers each request an instructor sent, and skips the coordinator\'s bulk confirmations', () => {
  const saved = {
    resolveInstructorDirectory_: global.resolveInstructorDirectory_,
    matchInstructorEmail_: global.matchInstructorEmail_,
    uwOpenSpreadsheet_: global.uwOpenSpreadsheet_
  };
  // The Curriculum Forecast sheet: a header row, then one course with its instructor.
  const forecastSheet = {
    getLastRow: () => 2,
    getDataRange: () => ({ getValues: () => [['Prefix', 'Course #', 'Instructor'], ['ANTH', '101', 'Prof A']] })
  };
  const requests = [
    pendingEdit({ Request_ID: 'FCR-1' }),
    pendingEdit({ Request_ID: 'FCR-2', Instructor_Email: 'grad.student@uw.edu', Course_Code: 'ARCHY 205' }),
    pendingEdit({ Request_ID: 'FCR-3', Request_Type: 'CONFIRM_NO_CHANGE', Review_Status: 'CONFIRMED', Instructor_Email: COORDINATOR, GPC_Notes: 'GPC bulk confirmation' }),
    pendingEdit({ Request_ID: 'FCR-OTHER-YEAR', Cycle_ID: '2026-27' })
  ];
  const courses = [CURRENT_COURSE, { Course_Code: 'ARCHY 205', Lead_Instructors: '' }];
  try {
    global.uwOpenSpreadsheet_ = () => ({ getSheetByName: () => forecastSheet });
    global.matchInstructorEmail_ = (name) => ({ emails: name === 'Prof A' ? ['prof.a@uw.edu'] : [] });
    global.resolveInstructorDirectory_ = () => ({
      gradReviewInstructors: [], peopleDirectory: [], extraInstructors: [],
      gradStudentInstructors: [{ name: 'Student, Grad', email: 'grad.student@uw.edu' }]
    });
    withSpreadsheetStandIns({ requests: requests, courses: courses }, () => {
      global.getSettings_ = () => ({ ACTIVE_CYCLE_ID: '2027-28', FORECAST_SPREADSHEET_ID: 'y', FORECAST_SHEET_NAME: 'TA needs' });
      const result = fu.getFacultyRequestProposerChecks('2027-28');
      assert.deepStrictEqual(result.checks.map((c) => c.requestId), ['FCR-1', 'FCR-2']);
      assert.strictEqual(result.checks[0].listedInstructor, 'yes');
      assert.strictEqual(result.checks[1].listedInstructor, 'unknown', 'ARCHY 205 has no listed instructor');
      assert.strictEqual(result.checks[1].graduateStudent, 'yes');
      assert.strictEqual(result.directoryNote, '');

      global.resolveInstructorDirectory_ = () => ({ gradReviewInstructors: [], peopleDirectory: [], extraInstructors: [], gradStudentInstructors: [] });
      const noRoster = fu.getFacultyRequestProposerChecks('2027-28');
      assert.strictEqual(noRoster.checks[1].graduateStudent, 'unknown');
      assert.strictEqual(noRoster.directoryNote, 'The graduate student roster could not be read, so student accounts are not flagged.');
    });
  } finally {
    Object.keys(saved).forEach((name) => { global[name] = saved[name]; });
  }
});

// ---------------------------------------------------------------------------------------------
// AS6 and AS1: what the ASE Document Editor page draws
// ---------------------------------------------------------------------------------------------

const EDITOR_FUNCTIONS = [
  'dateWords', 'yearWords', 'isCoordinatorBulkConfirmation', 'requestSenderHtml', 'proposerCheckHtml',
  'requestFieldRowsHtml', 'buildChangeFormHtml', 'buildPendingCardHtml', 'buildConfirmationsHtml',
  'buildDecidedHtml', 'buildEditorNextStepHtml'
];

/** The editor's drawing functions, run with stand-ins for the page. */
function loadEditor() {
  const page = readApp('CurationPage.html');
  const typeWordsStart = page.indexOf('    const REQUEST_TYPE_WORDS = {');
  const fieldsEnd = page.indexOf('    ];\n', page.indexOf('    const REQUEST_FIELDS = ['));
  assert(typeWordsStart !== -1 && fieldsEnd !== -1, 'The request words and fields are on the page');
  const context = {
    esc: escapeHtml,
    APP_BASE_URL: 'https://example.test/exec',
    VIEWED_CYCLE_ID: '2027-28',
    window: {}
  };
  vm.createContext(context);
  const code = page.slice(typeWordsStart, fieldsEnd + 7) + '\n' +
    EDITOR_FUNCTIONS.map((name) => pageFunction('CurationPage.html', name)).join('\n') +
    '\nthis.REQUEST_FIELDS = REQUEST_FIELDS; this.REQUEST_TYPE_WORDS = REQUEST_TYPE_WORDS;';
  vm.runInContext(code, context);
  return context;
}

test('AS6: a waiting request shows the account, the date, every proposed field and the three decisions', () => {
  const editor = loadEditor();
  const request = Object.assign(pendingEdit({ Proposed_Quarters: 'AUT, WIN, SPR' }), { currentCourse: CURRENT_COURSE });
  const html = editor.buildPendingCardHtml(request);

  assert(html.includes('<strong>ANTH 101</strong> <span class="pill">Change to a course</span>'), 'The request type is in words, not a code');
  assert(html.includes('Sent from UW account <strong>prof.a@uw.edu</strong> · name given: Prof A · sent 5 December 2026'));
  assert(html.includes('<div class="proposer-check" data-request-id="FCR-1">'));
  assert(html.includes('<strong>Reason given:</strong> One more section this year.'));

  ['Title', 'Quarters offered', 'Job description', 'Eligibility', 'Other criteria'].forEach((label) => {
    assert(html.includes('<tr><td>' + label + '</td>'), 'The table has a row for ' + label);
  });
  assert(html.includes('<td>Lead two sections.</td><td class="changed">Lead three sections.</td>'), 'A changed field is marked');
  assert(html.includes('<td>AUT, WIN</td><td class="changed">AUT, WIN, SPR</td>'));
  assert(html.includes('<td>Intro to Anthropology</td><td><span class="muted">No change</span></td>'), 'An empty proposal reads "No change"');
  assert(html.includes('<td><span class="muted">Empty</span></td><td><span class="muted">No change</span></td>'));

  assert(html.includes('>Approve and apply</button>') && html.includes('>Change, then apply</button>') && html.includes('>Reject</button>'));
  assert(html.includes('<div class="change-form" id="chgForm_FCR-1" hidden>'));
  assert(html.includes('<textarea id="chg_FCR-1_jobDescription" rows="5">Lead three sections.</textarea>'), 'A box starts with the proposed text');
  assert(html.includes('<textarea id="chg_FCR-1_title" rows="2">Intro to Anthropology</textarea>'), 'With no proposal, a box starts with the current text');
  assert(html.includes('An empty box keeps the current text; a box cannot be used to delete text.'));
});

test('AS6: a new course and a retirement are shown for what they are', () => {
  const editor = loadEditor();
  const newCourse = Object.assign(pendingEdit({
    Request_Type: 'NEW_COURSE', Course_Code: 'ANTH 399', Proposed_Title: 'New Topics', Proposed_Job_Description: ''
  }), { currentCourse: null });
  const newHtml = editor.buildPendingCardHtml(newCourse);
  assert(newHtml.includes('<span class="pill">New course</span>'));
  assert(newHtml.includes('<tr><td>Title</td><td><span class="muted">New course</span></td><td class="changed">New Topics</td></tr>'));
  assert(newHtml.includes('<span class="muted">Not given</span>'));

  const retire = Object.assign(pendingEdit({ Request_Type: 'RETIRE_COURSE' }), { currentCourse: CURRENT_COURSE });
  const retireHtml = editor.buildPendingCardHtml(retire);
  assert(retireHtml.includes('Asks to retire this course.'));
  assert(!retireHtml.includes('Change, then apply'), 'A retirement has no text to change');
  assert(!retireHtml.includes('<table>'));
});

test('AS6: the who-sent-this tags', () => {
  const editor = loadEditor();
  assert.strictEqual(
    editor.proposerCheckHtml({ listedInstructor: 'yes', graduateStudent: 'no', listedNote: 'x' }),
    '<span class="pill ok">Listed instructor for this course</span>'
  );
  const flagged = editor.proposerCheckHtml({
    listedInstructor: 'no', graduateStudent: 'yes',
    listedNote: 'This account is not the instructor listed for this course (Prof A).'
  });
  assert(flagged.includes('<span class="pill warn">Not the listed instructor</span> <span class="pill warn">Graduate student account</span>'));
  assert(flagged.includes('This account is not the instructor listed for this course (Prof A).'));
  const unknown = editor.proposerCheckHtml({ listedInstructor: 'unknown', graduateStudent: 'unknown', listedNote: 'No instructor is listed for this course, so this could not be checked.' });
  assert(unknown.includes('<span class="pill">Instructor could not be checked</span>'));
  assert(!unknown.includes('Graduate student account'));
  assert.strictEqual(editor.proposerCheckHtml(undefined), '');
});

test('AS6: confirmations say who confirmed, and decided requests keep their history', () => {
  const editor = loadEditor();
  const byInstructor = pendingEdit({ Request_ID: 'FCR-7', Request_Type: 'CONFIRM_NO_CHANGE', Review_Status: 'CONFIRMED' });
  const byCoordinator = pendingEdit({
    Request_ID: 'FCR-8', Request_Type: 'CONFIRM_NO_CHANGE', Review_Status: 'CONFIRMED', Course_Code: 'ARCHY 205',
    Instructor_Email: COORDINATOR, Reviewed_By: COORDINATOR, GPC_Notes: 'GPC bulk confirmation'
  });
  const confirmedHtml = editor.buildConfirmationsHtml([byInstructor, byCoordinator]);
  assert(confirmedHtml.includes('<summary>Courses confirmed with no changes (2)</summary>'));
  assert(confirmedHtml.includes('<td>ANTH 101</td><td>prof.a@uw.edu · name given: Prof A<div class="proposer-check" data-request-id="FCR-7">'));
  assert(confirmedHtml.includes('<td>ARCHY 205</td><td>The coordinator (coordinator@uw.edu), for all remaining courses at once</td>'), 'A bulk confirmation is not shown as the instructor\'s');
  assert.strictEqual(editor.buildConfirmationsHtml([]), '');

  const earlier = pendingEdit({ Request_ID: 'FCR-2', Review_Status: 'APPROVED', Reviewed_By: COORDINATOR, Reviewed_At: '2026-12-06T18:00:00.000Z', GPC_Notes: 'Fine.' });
  const later = pendingEdit({ Request_ID: 'FCR-3', Course_Code: 'ARCHY 205', Review_Status: 'REJECTED', Reviewed_By: COORDINATOR, Reviewed_At: '2026-12-08T18:00:00.000Z', GPC_Notes: 'Duplicate.' });
  const decidedHtml = editor.buildDecidedHtml([earlier, later]);
  assert(decidedHtml.includes('<summary>Requests already decided (2)</summary>'));
  assert(decidedHtml.indexOf('ARCHY 205') < decidedHtml.indexOf('ANTH 101'), 'The newest decision is first');
  assert(decidedHtml.includes('<span class="pill warn">Rejected</span><br><span class="muted">coordinator@uw.edu, 8 December 2026</span>'));
  assert(decidedHtml.includes('<span class="pill ok">Approved</span>'));
  assert(decidedHtml.includes('<td>Duplicate.</td>'));
});

test('AS1: the editor shows one next step, worked out from requests, coverage and the last publication', () => {
  const editor = loadEditor();
  const covered = { allCovered: true };
  const waiting = { requests: [pendingEdit(), pendingEdit({ Request_ID: 'FCR-2' })], forecastCoverage: covered };
  assert(editor.buildEditorNextStepHtml(waiting, '').includes('<strong>Next step:</strong> review the 2 faculty requests waiting below.'));

  const oneWaiting = { requests: [pendingEdit()], forecastCoverage: { allCovered: false } };
  assert(editor.buildEditorNextStepHtml(oneWaiting, '').includes('review the 1 faculty request waiting below.'), 'Waiting requests come before everything else');

  const gap = { requests: [], forecastCoverage: { allCovered: false } };
  assert(editor.buildEditorNextStepHtml(gap, '').includes('fix the coverage gap shown above, then publish the ASE Document.'), 'Before publishing, a coverage gap is the next step');
  const gapAfterPublishing = editor.buildEditorNextStepHtml(gap, '2026-12-06T18:00:00.000Z');
  assert(!gapAfterPublishing.includes('coverage gap'), 'Once the year is published the gap is left to the banner above');
  assert(gapAfterPublishing.includes('The ASE Document for 2027-28 is published and no request is waiting.'));

  const neverPublished = { requests: [], forecastCoverage: covered };
  assert(editor.buildEditorNextStepHtml(neverPublished, '').includes('publish the ASE Document for 2027-28 with the button at the top of this page.'));

  const approvedLater = pendingEdit({ Review_Status: 'APPROVED', Reviewed_At: '2026-12-08T18:00:00.000Z' });
  const approvedEarlier = pendingEdit({ Request_ID: 'FCR-0', Review_Status: 'APPROVED', Reviewed_At: '2026-12-01T18:00:00.000Z' });
  const stale = { requests: [approvedLater, approvedEarlier], forecastCoverage: covered };
  assert(editor.buildEditorNextStepHtml(stale, '2026-12-06T18:00:00.000Z').includes('publish the ASE Document again. 1 approved change was applied after it was last published (6 December 2026).'));

  const allDone = { requests: [approvedEarlier], forecastCoverage: covered };
  const doneHtml = editor.buildEditorNextStepHtml(allDone, '2026-12-06T18:00:00.000Z');
  assert(doneHtml.includes('continue on Launch. The ASE Document for 2027-28 is published and no request is waiting.'));
  assert(!doneHtml.includes('invite applicants'), 'The card does not guess which Launch task comes next');
  assert(doneHtml.includes('href="https://example.test/exec?view=launch&amp;cycle=2027-28"'), 'The link opens Launch for the year, with no task named');

  const page = readApp('CurationPage.html');
  assert(page.includes('<div id="nextStepCard" class="uw-next-card" style="display:none"></div>'));
  assert(page.includes('if (!card || !QUEUE_DATA || !PUBLISH_TIME_KNOWN) return;'), 'The card waits until the publication date is known');
});

test('AS6: rejecting asks for the reason and says who will see it; the page does not send an empty reason', () => {
  const page = readApp('CurationPage.html');
  const decide = pageFunction('CurationPage.html', 'decide');
  assert(decide.includes("'Reason for rejecting (required). It is saved with the request. The instructor is not told automatically.'"));
  assert(decide.includes("uwToast('Give a reason for rejecting this request. Nothing was changed.', { type: 'bad' });"));
  assert(!readApp('FacultyUpdatePage.html').includes('GPC_Notes'), 'The faculty page does not show the coordinator\'s note, as the prompt says');
  assert(page.includes("sendDecision({ requestId: reqId, decision: 'APPROVED', gpcNotes: noteBox ? noteBox.value : '', modified: modified }, btn);"));
  assert(!page.includes('Approve &amp; Apply'), 'One label for the approve action');
});

// ---------------------------------------------------------------------------------------------
// Workbench (item 3, and the item 1 card): server
// ---------------------------------------------------------------------------------------------

const sas = require(path.join(appDir, 'StudentAppService.gs'));
const fp = require(path.join(appDir, 'FundingParser.gs'));

test('AS3: the sent date on an assignment is the latest notice to the person who holds it now', () => {
  const assignments = [
    { Assignment_ID: 'ASG-1', TA_Email: 'Ta.One@uw.edu', Assignment_Status: 'OFFER_SENT' },
    { Assignment_ID: 'ASG-2', TA_Email: 'ta.two@uw.edu', Assignment_Status: 'CHANGE_SENT' },
    { Assignment_ID: 'ASG-3', TA_Email: 'ta.three@uw.edu', Assignment_Status: 'PROPOSED' },
    { Assignment_ID: 'ASG-4', TA_Email: 'ta.new@uw.edu', Assignment_Status: 'READY_TO_NOTIFY' }
  ];
  const history = [
    { Assignment_ID: 'ASG-1', Student_Email: 'ta.one@uw.edu', Offer_Type: 'INITIAL', Offered_At: '2026-11-02T18:00:00.000Z' },
    { Assignment_ID: 'ASG-2', Student_Email: 'ta.two@uw.edu', Offer_Type: 'INITIAL', Offered_At: '2026-11-02T18:00:00.000Z' },
    { Assignment_ID: 'ASG-2', Student_Email: 'ta.two@uw.edu', Offer_Type: 'CHANGE', Offered_At: '2026-11-20T18:00:00.000Z' },
    { Assignment_ID: 'ASG-4', Student_Email: 'ta.earlier@uw.edu', Offer_Type: 'INITIAL', Offered_At: '2026-10-01T18:00:00.000Z' },
    { Assignment_ID: 'ASG-9', Student_Email: 'ta.one@uw.edu', Offer_Type: 'INITIAL', Offered_At: '' }
  ];
  const out = sas.attachNoticeSentToAssignments_(assignments, history);
  assert.strictEqual(out[0].Notice_Sent_At, '2026-11-02T18:00:00.000Z', 'Matched whatever the letter case of the account');
  assert.strictEqual(out[0].Notice_Type, 'INITIAL');
  assert.strictEqual(out[1].Notice_Sent_At, '2026-11-20T18:00:00.000Z', 'The latest notice wins');
  assert.strictEqual(out[1].Notice_Type, 'CHANGE');
  assert.strictEqual(out[2], assignments[2], 'An assignment with no notice is passed through untouched');
  assert.strictEqual(out[3].Notice_Sent_At, undefined, 'A notice to an earlier holder of the slot is not shown for the new one');
  assert.strictEqual(assignments[0].Notice_Sent_At, undefined, 'The rows given are not changed');

  const withDateCell = sas.attachNoticeSentToAssignments_(
    [{ Assignment_ID: 'ASG-1', TA_Email: 'ta.one@uw.edu' }],
    [{ Assignment_ID: 'ASG-1', Student_Email: 'ta.one@uw.edu', Offered_At: new Date('2026-11-05T18:00:00.000Z') }]
  );
  assert.strictEqual(withDateCell[0].Notice_Sent_At, '2026-11-05T18:00:00.000Z', 'A date cell becomes text the page can read');
});

test('AS3: annual offers for the Workbench are one per student, for the year asked for', () => {
  const rows = [
    { Cycle_ID: '2027-28', Student_Email: 'Ta.One@uw.edu', Student_Name: 'T One', Offer_Status: 'OFFER_SENT', Sent_At: '2027-05-01T17:00:00.000Z', Offered_Quarters: 'AUT27, WIN28' },
    { Cycle_ID: '2027-28', Student_Email: 'ta.one@uw.edu', Student_Name: 'T One', Offer_Status: 'ACCEPTED', Sent_At: '2027-05-01T17:00:00.000Z', Responded_At: '2027-05-03T17:00:00.000Z', Offered_Quarters: 'AUT27, WIN28', Guaranteed_Funding_Quarters: 'AUT27' },
    { Cycle_ID: '2026-27', Student_Email: 'ta.two@uw.edu', Offer_Status: 'DECLINED' },
    { Cycle_ID: '2027-28', Student_Email: 'ta.three@uw.edu', Offer_Status: '' },
    { Cycle_ID: '2027-28', Student_Email: '', Offer_Status: 'ACCEPTED' }
  ];
  const out = sas.summarizeAnnualOffersForWorkbench_(rows, '2027-28');
  assert.deepStrictEqual(out.map((o) => o.studentEmail), ['ta.one@uw.edu', 'ta.three@uw.edu']);
  assert.strictEqual(out[0].offerStatus, 'ACCEPTED', 'The last row for a student wins');
  assert.strictEqual(out[0].respondedAt, '2027-05-03T17:00:00.000Z');
  assert.deepStrictEqual(out[0].offeredQuarters, ['AUT27', 'WIN28']);
  assert.deepStrictEqual(out[0].guaranteedQuarters, ['AUT27']);
  assert.strictEqual(out[1].offerStatus, 'NOT_SENT', 'A row with no status has not been sent');
  assert.deepStrictEqual(sas.summarizeAnnualOffersForWorkbench_(rows, '2025-26'), []);

  const service = readApp('StudentAppService.gs');
  const endpoint = service.slice(service.indexOf('function getWorkbenchAnnualOffers(cycleId) {'), service.indexOf('function summarizeAnnualOffersForWorkbench_('));
  assert(endpoint.includes('assertAdmin_();'), 'Only staff can ask for the annual offers');
  const loader = service.slice(service.indexOf('function buildWorkbenchData_(cycleId) {'), service.indexOf('function buildWorkbenchEvalTermDueDates_('));
  assert(loader.includes('ANNUAL_OFFERS') && loader.includes('annualOffers: annualOffers,'), 'Wave AX Part 1: annual offers summary is folded into getWorkbenchData (0 extra RPC)');
  assert(loader.includes('const assignments = attachNoticeSentToAssignments_(assignmentsWithDeclines, offersHistory);'), 'The sent date uses the history rows the load already reads');
  assert(loader.includes('academicCalendar: typeof computeAcademicQuarterStatus_ === \'function\' ? computeAcademicQuarterStatus_(null, targetCycleObj) : null,'), 'The calendar comes with the data, with no spreadsheet read');
});

test('AS3: a seniority correction is one of the three levels the form and the ranking use', () => {
  const application = { Application_ID: 'APP-1', Cycle_ID: '2027-28', Seniority: 'Pre-comprehensive', Student_Email: 'ta.one@uw.edu' };
  assert.strictEqual(sas.planApplicationSeniorityChange_(application, { seniority: 'Priority 1' }).error, 'Choose one of the three seniority levels.');
  assert.strictEqual(sas.planApplicationSeniorityChange_(application, { seniority: '' }).error, 'Choose one of the three seniority levels.');
  assert.strictEqual(sas.planApplicationSeniorityChange_(null, { seniority: 'PhD Candidate' }).error, 'Application not found. Reload the page to see the current list.');
  assert.strictEqual(
    sas.planApplicationSeniorityChange_(application, { seniority: 'PhD Candidate', cycleId: '2026-27' }).error,
    'This application belongs to a different academic year. Reload the page and try again.'
  );
  assert.deepStrictEqual(
    sas.planApplicationSeniorityChange_(application, { seniority: 'PhD Candidate', cycleId: '2027-28' }),
    { seniority: 'PhD Candidate', previous: 'Pre-comprehensive', changed: true }
  );
  assert.strictEqual(sas.planApplicationSeniorityChange_(application, { seniority: 'Pre-comprehensive' }).changed, false);

  // The three levels are exactly what the application form saves, and each reads back as itself.
  const form = readApp('StudentApplyPage.html');
  const select = form.slice(form.indexOf('<select id="seniority">'), form.indexOf('</select>', form.indexOf('<select id="seniority">')));
  const formValues = [...select.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(sas.APPLICATION_SENIORITY_TIERS_.slice().sort(), formValues);
  sas.APPLICATION_SENIORITY_TIERS_.forEach((level) => {
    assert.strictEqual(sas.normalizeSeniorityTier_(level), level);
  });
  const workbench = readApp('WorkbenchPage.html');
  assert(workbench.includes("const SENIORITY_LEVELS = ['PhD Candidate', 'Obtained UW MA', 'Pre-comprehensive'];"), 'The Workbench offers the same three levels');
});

/** Stand-ins for the Applications tab: every cell write and audit entry is kept. */
function withApplicationsStandIns(applications, run) {
  const names = ['assertAdmin_', 'getTab_', 'readTabObjects_', 'logAudit_'];
  const saved = {};
  names.forEach((name) => { saved[name] = global[name]; });
  const writes = [];
  const audits = [];
  const headers = cfg.SHEET_SCHEMAS_.Applications;
  try {
    global.assertAdmin_ = () => COORDINATOR;
    global.readTabObjects_ = (tabName) => (tabName === cfg.CONFIG.TABS.APPLICATIONS ? applications : []);
    global.getTab_ = (tabName) => ({
      getRange: (row, column) => ({
        setValue: (value) => writes.push({ tab: tabName, row: row, column: headers[column - 1], value: value })
      })
    });
    global.logAudit_ = (action, entity, id, before, after, details) => audits.push({ action: action, id: id, before: before, after: after, details: details });
    run({ writes: writes, audits: audits });
  } finally {
    names.forEach((name) => { global[name] = saved[name]; });
  }
}

test('AS3: saving a seniority writes one cell, records the old and new value, and settles the difference', () => {
  const application = { _rowNumber: 7, Application_ID: 'APP-1', Cycle_ID: '2027-28', Seniority: 'Pre-comprehensive', Student_Email: 'ta.one@uw.edu', Status: 'SUBMITTED' };
  const record = { Email: 'ta.one@uw.edu', Candidacy_Date: '2026-06-01' };
  assert.strictEqual(sas.buildSeniorityMismatchAudit_([application], [record]).count, 1, 'The difference is flagged before the change');

  withApplicationsStandIns([application], (seen) => {
    const result = sas.setApplicationSeniority({ applicationId: 'APP-1', seniority: 'PhD Candidate', cycleId: '2027-28', note: 'Checked the record' });
    assert.deepStrictEqual(result, { success: true, applicationId: 'APP-1', seniority: 'PhD Candidate', previous: 'Pre-comprehensive', changed: true });
    assert.deepStrictEqual(seen.writes, [{ tab: cfg.CONFIG.TABS.APPLICATIONS, row: 7, column: 'Seniority', value: 'PhD Candidate' }]);
    assert.strictEqual(seen.audits.length, 1);
    assert.strictEqual(seen.audits[0].action, 'SET_APPLICATION_SENIORITY');
    assert.strictEqual(seen.audits[0].before, 'Pre-comprehensive');
    assert.strictEqual(seen.audits[0].after, 'PhD Candidate');
    assert.strictEqual(seen.audits[0].details.actor, COORDINATOR);
    assert.strictEqual(seen.audits[0].details.note, 'Checked the record');
  });
  const afterChange = Object.assign({}, application, { Seniority: 'PhD Candidate' });
  assert.strictEqual(sas.buildSeniorityMismatchAudit_([afterChange], [record]).count, 0, 'The difference is settled once the saved level agrees with the record');

  withApplicationsStandIns([application], (seen) => {
    const same = sas.setApplicationSeniority({ applicationId: 'APP-1', seniority: 'Pre-comprehensive', cycleId: '2027-28' });
    assert.strictEqual(same.changed, false);
    assert.throws(() => sas.setApplicationSeniority({ applicationId: 'APP-1', seniority: 'Senior' }), /Choose one of the three seniority levels\./);
    assert.throws(() => sas.setApplicationSeniority({ applicationId: 'APP-404', seniority: 'PhD Candidate' }), /Application not found\./);
    assert.throws(() => sas.setApplicationSeniority({ applicationId: 'APP-1', seniority: 'PhD Candidate', cycleId: '2026-27' }), /different academic year/);
    assert.throws(() => sas.setApplicationSeniority({ seniority: 'PhD Candidate' }), /No application was named\./);
    assert.deepStrictEqual(seen.writes, [], 'Nothing is written when nothing changes or the request is refused');
    assert.deepStrictEqual(seen.audits, []);
  });
});

test('AS3: confirming funding from the Workbench writes the status, the three quarters and the note', () => {
  const application = { _rowNumber: 4, Application_ID: 'APP-2', Cycle_ID: '2027-28', Funding_Verification_Status: 'MISMATCH', Self_Funded_AU: 'YES', Self_Funded_WI: 'YES', Self_Funded_SP: 'YES' };
  withApplicationsStandIns([application], (seen) => {
    const result = fp.verifyStudentFunding({ applicationId: 'APP-2', au: true, wi: true, sp: false, exceptionNote: ' Letter covers two quarters ' });
    assert.deepStrictEqual(result, { success: true, applicationId: 'APP-2' });
    const written = {};
    seen.writes.forEach((w) => {
      assert.strictEqual(w.row, 4);
      written[w.column] = w.value;
    });
    assert.deepStrictEqual(written, {
      Funding_Verification_Status: 'GPC_VERIFIED',
      Verified_Funded_AU: 'YES',
      Verified_Funded_WI: 'YES',
      Verified_Funded_SP: 'NO',
      Funding_Exception_Note: 'Letter covers two quarters'
    });
    assert.strictEqual(seen.audits[0].action, 'VERIFY_FUNDING');
    assert.strictEqual(seen.audits[0].before, 'MISMATCH');
    assert.strictEqual(seen.audits[0].after, 'GPC_VERIFIED');
  });
  const confirmed = Object.assign({}, application, { Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'YES', Verified_Funded_WI: 'YES', Verified_Funded_SP: 'NO' });
  assert.deepStrictEqual(fp.effectiveFundedFlags_(confirmed), { AU: true, WI: true, SP: false, verified: true }, 'The confirmed quarters replace what the student reported');

  withApplicationsStandIns([application], (seen) => {
    assert.throws(() => fp.verifyStudentFunding({ applicationId: 'APP-404', au: true }), /Application not found\./);
    assert.throws(() => fp.verifyStudentFunding({}), /No application was named\./);
    assert.throws(() => fp.verifyStudentFunding(), /No application was named\./);
    assert.deepStrictEqual(seen.writes, []);
  });
});

// ---------------------------------------------------------------------------------------------
// Workbench: the page
// ---------------------------------------------------------------------------------------------

const WORKBENCH_FUNCTIONS = [
  'countWhere', 'plural', 'workbenchNextStep', 'applicationFundingNeedsCheck', 'launchUrlFor', 'tabLabelFor',
  'renderWorkbenchNextStep', 'openTabWithWorkWaiting', 'clearActionBanner', 'noticeDurationFor', 'setActionBanner',
  'statusWords', 'lowerFirst', 'dateWords', 'annualOfferFor', 'annualOfferChipText', 'jobDescriptionStatusFor',
  'evaluationStatusFor', 'buildAssignmentChipsHtml', 'launchRankingLinkHtml', 'assignmentsEmptyStateHtml',
  'formatEvalStatusLabel', 'classifyEvalBucket', 'buildSeniorityMismatchTip', 'buildAppFundingMismatchTip',
  'quartersInText', 'fundingBoxesStartFor', 'fundingCheckFormHtml', 'seniorityCheckFormHtml'
];

/** The Workbench's new functions, run with stand-ins for the page. */
function loadWorkbenchPage(workbenchData) {
  const page = readApp('WorkbenchPage.html');
  const wordsStart = page.indexOf('    const WB_STATUS_WORDS = {');
  const wordsEnd = page.indexOf('    };\n', wordsStart);
  assert(wordsStart !== -1 && wordsEnd !== -1, 'The status words are on the page');
  const toasts = [];
  const switched = [];
  const card = { innerHTML: '', style: { display: 'none' } };
  const context = {
    esc: escapeHtml,
    toasts: toasts,
    switched: switched,
    card: card,
    document: { getElementById: (id) => (id === 'wbNextStepCard' ? card : null) },
    uwToast: (text, options) => {
      const notice = { text: text, options: options || {}, removed: false, parentNode: {} };
      notice.remove = () => { notice.removed = true; notice.parentNode = null; };
      toasts.push(notice);
      return notice;
    },
    switchTab: (tab, chosenAutomatically) => switched.push({ tab: tab, chosenAutomatically: chosenAutomatically })
  };
  vm.createContext(context);
  const code =
    'let WB = ' + JSON.stringify(workbenchData || { appUrl: 'https://example.test/exec' }) + ';\n' +
    'let ACTIVE_CYCLE_ID = "2027-28";\n' +
    'let ACTIVE_TAB = "assignments";\n' +
    'let PERSON_CHOSE_TAB = false;\n' +
    'let OPENING_TAB_DECIDED = false;\n' +
    'let WB_PROGRESS_NOTICE = null;\n' +
    'const WB_TAB_IDS = ["applications", "fill", "assignments", "summary", "jds", "checkins", "evals"];\n' +
    'const QUARTER_WORDS = { AU: "Autumn", WI: "Winter", SP: "Spring" };\n' +
    'const SENIORITY_LEVELS = ["PhD Candidate", "Obtained UW MA", "Pre-comprehensive"];\n' +
    page.slice(wordsStart, wordsEnd + 7) + '\n' +
    WORKBENCH_FUNCTIONS.map((name) => pageFunction('WorkbenchPage.html', name)).join('\n') +
    '\nthis.setPersonChoseTab = function (value) { PERSON_CHOSE_TAB = value; };' +
    '\nthis.setActiveTab = function (value) { ACTIVE_TAB = value; };' +
    '\nthis.WB_STATUS_WORDS = WB_STATUS_WORDS;';
  vm.runInContext(code, context);
  return context;
}

const AUTUMN_EVAL_WINDOW = { matchesActiveCycle: true, isEvalWindow: true, evalWindowLabel: 'Autumn 2027', label: 'Autumn 2027', phase: 'FINALS_WEEK', weekNumber: 11, weekLabel: 'Finals Week' };
const MID_AUTUMN = { matchesActiveCycle: true, isEvalWindow: false, label: 'Autumn 2027', phase: 'INSTRUCTION', weekNumber: 5, weekLabel: 'Week 5 of 10' };

const WB_TAB_IDS_ON_PAGE = ['applications', 'fill', 'assignments', 'summary', 'jds', 'checkins', 'evals'];

test('AS3: the Workbench tabs are in the order the work is done, and any of them can be named in the address', () => {
  const page = readApp('WorkbenchPage.html');
  const strip = page.slice(page.indexOf('<div class="tab-strip" role="tablist">'), page.indexOf('</div>', page.indexOf('<div class="tab-strip" role="tablist">')));
  const order = [...strip.matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(order, ['applications', 'fill', 'assignments', 'summary', 'jds', 'checkins', 'evals']);
  assert(page.includes("const WB_TAB_IDS = ['applications', 'fill', 'assignments', 'summary', 'jds', 'checkins', 'evals'];"));
  assert(page.includes('    if (WB_TAB_IDS.indexOf(INIT_TAB_TARGET) !== -1) {\n      switchTab(INIT_TAB_TARGET);\n    }'), 'A tab named in the address is opened, whichever it is');
  WB_TAB_IDS_ON_PAGE.forEach((tabId) => {
    assert(page.includes('<section id="tab-' + tabId + '"'), 'Every tab id has its panel: ' + tabId);
  });
  const switchTab = pageFunction('WorkbenchPage.html', 'switchTab');
  assert(switchTab.includes('function switchTab(tabName, chosenAutomatically) {'));
  assert(switchTab.includes('if (!chosenAutomatically)') && switchTab.includes('PERSON_CHOSE_TAB = true;'), 'A click on a tab, or a tab in the address, is the person\'s choice');
});

test('AS3: the page opens on the tab with work waiting once, and never over the person\'s own choice', () => {
  const workbench = loadWorkbenchPage();
  workbench.openTabWithWorkWaiting({ tab: 'checkins' });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(workbench.switched)), [{ tab: 'checkins', chosenAutomatically: true }]);
  workbench.openTabWithWorkWaiting({ tab: 'evals' });
  assert.strictEqual(workbench.switched.length, 1, 'Later loads (after every action) do not move the person');

  const chosen = loadWorkbenchPage();
  chosen.setPersonChoseTab(true);
  chosen.openTabWithWorkWaiting({ tab: 'checkins' });
  assert.strictEqual(chosen.switched.length, 0, 'A tab named in the address, or clicked, is kept');

  const unknown = loadWorkbenchPage();
  unknown.openTabWithWorkWaiting({ tab: 'nowhere' });
  assert.strictEqual(unknown.switched.length, 0);

  const page = readApp('WorkbenchPage.html');
  const apply = pageFunction('WorkbenchPage.html', 'applyWorkbenchData');
  assert(apply.includes('const nextStep = renderWorkbenchNextStep(d);\n      openTabWithWorkWaiting(nextStep);'));
  // Superseded in Wave AV Part 3 (item 16): active tab is now remembered per academic year in sessionStorage (layout-only).
  assert(page.includes('uw_wb_tab_'), 'Active tab is remembered per academic year via layout-only sessionStorage');
});

test('AS1: the Workbench next step follows the calendar only for the academic year it belongs to', () => {
  const workbench = loadWorkbenchPage();
  const evaluations = { total: 30, completed: 12 };

  const inWindow = workbench.workbenchNextStep({ academicCalendar: AUTUMN_EVAL_WINDOW, taEvaluationsSummary: evaluations, assignments: [{ Assignment_Status: 'READY_TO_NOTIFY' }] });
  assert.strictEqual(inWindow.tab, 'evals', 'An open evaluation window comes before anything else');
  assert.strictEqual(inWindow.text, 'The TA evaluation window is open for Autumn 2027: 12 of 30 evaluations are complete.');
  assert.strictEqual(inWindow.launchSection, 'evaluationsAndTimesheets');

  const otherYear = workbench.workbenchNextStep({
    academicCalendar: Object.assign({}, AUTUMN_EVAL_WINDOW, { matchesActiveCycle: false }),
    taEvaluationsSummary: evaluations,
    assignments: [{ Assignment_Status: 'READY_TO_NOTIFY' }]
  });
  assert.strictEqual(otherYear.tab, 'assignments', 'Today\'s quarter is not part of the year being viewed, so the calendar is not used');

  const allDone = workbench.workbenchNextStep({ academicCalendar: AUTUMN_EVAL_WINDOW, taEvaluationsSummary: { total: 30, completed: 30 }, assignments: [] });
  assert.notStrictEqual(allDone.tab, 'evals', 'A window with every evaluation complete is not work waiting');

  const midQuarter = workbench.workbenchNextStep({ academicCalendar: MID_AUTUMN, midQuarterSummary: { total: 20, submitted: 0, reviewed: 5, invited: 12, notSent: 3 } });
  assert.strictEqual(midQuarter.tab, 'checkins');
  assert.strictEqual(midQuarter.text, 'It is mid-quarter (Autumn 2027, week 5 of 10): 15 TAs have not sent a check-in, and 3 of them have not been invited.');
  assert.strictEqual(midQuarter.launchSection, 'midQuarterCheckIn');

  const weekTwo = workbench.workbenchNextStep({ academicCalendar: Object.assign({}, MID_AUTUMN, { weekNumber: 2 }), midQuarterSummary: { invited: 12, notSent: 3 } });
  assert.notStrictEqual(weekTwo.tab, 'checkins', 'Outside weeks 4 to 7 the check-ins are not offered, as on Launch');

  const toRead = workbench.workbenchNextStep({ midQuarterResponsesVisible: true, midQuarterSummary: { submitted: 1 } });
  assert.strictEqual(toRead.text, '1 mid-quarter check-in is waiting to be read.');
  const cannotRead = workbench.workbenchNextStep({ midQuarterResponsesVisible: false, midQuarterSummary: { submitted: 4 } });
  assert.notStrictEqual(cannotRead.tab, 'checkins', 'Staff who cannot read check-ins are not sent to read them');
});

test('AS1: without a calendar step, the Workbench next step is the earliest unfinished piece of work', () => {
  const workbench = loadWorkbenchPage();
  const submitted = { status: 'SUBMITTED', fundingStatus: 'AUTO_MATCHED' };

  const toSend = workbench.workbenchNextStep({ assignments: [{ Assignment_Status: 'READY_TO_NOTIFY' }, { Assignment_Status: 'ready_to_notify' }, { Assignment_Status: 'CHANGE_PENDING' }, { Assignment_Status: 'ACCEPTED' }] });
  assert.strictEqual(toSend.tab, 'assignments');
  assert.strictEqual(toSend.text, '2 assignments are ready to send to the TA, and 1 changed assignment is waiting to be sent.');

  const jobDescriptions = workbench.workbenchNextStep({ assignments: [{ Assignment_Status: 'ACCEPTED' }], jobDescriptionSummary: { counts: { instrPending: 3, taPending: 1 } } });
  assert.strictEqual(jobDescriptions.tab, 'jds');
  assert.strictEqual(jobDescriptions.text, '4 job descriptions are not finished: 3 with instructors, 1 with TAs.');
  assert.strictEqual(jobDescriptions.launchSection, 'jobDescriptions');

  const toCheck = workbench.workbenchNextStep({
    workbenchApplications: [
      { status: 'SUBMITTED', fundingStatus: 'MISMATCH' },
      { status: 'SUBMITTED', fundingStatus: 'NEEDS_REVIEW' },
      { status: 'SUBMITTED', fundingStatus: 'GPC_VERIFIED', seniorityMismatch: { mygradSeniority: 'PhD Candidate' } },
      submitted
    ]
  });
  assert.strictEqual(toCheck.tab, 'applications');
  assert.strictEqual(toCheck.text, '2 applications have funding to check, and 1 application has a seniority level that differs from the student record. Open the row to check it and confirm it there.');

  const toRank = workbench.workbenchNextStep({ workbenchApplications: [submitted, submitted, { status: 'DRAFT' }], assignments: [] });
  assert.strictEqual(toRank.tab, 'applications');
  assert.strictEqual(toRank.text, '2 applications are in and no TA has been assigned yet. The ranking is run on Launch.');
  assert.strictEqual(toRank.launchSection, 'rankAndSendOffers');

  const coursesShort = workbench.workbenchNextStep({
    workbenchApplications: [submitted],
    assignments: [{ Assignment_Status: 'ACCEPTED' }],
    analytics: { courseFill: [{ gap: 1 }, { gap: 0 }, { gap: 2 }] }
  });
  assert.strictEqual(coursesShort.tab, 'fill');
  assert.strictEqual(coursesShort.text, '2 courses still need a TA.');

  const nothingYet = workbench.workbenchNextStep({});
  assert.strictEqual(nothingYet.tab, 'applications');
  assert.strictEqual(nothingYet.launchSection, 'applicationsAndFunding');

  const nothingWaiting = workbench.workbenchNextStep({ workbenchApplications: [submitted], assignments: [{ Assignment_Status: 'ACCEPTED' }], analytics: { courseFill: [{ gap: 0 }] } });
  assert.strictEqual(nothingWaiting.tab, 'assignments');
  assert.strictEqual(nothingWaiting.text, 'Nothing on this page is waiting for you. Launch shows the next step for the year.');
});

test('AS3: funding letters not yet read come before the checks, and the filter, the count and the card agree', () => {
  const workbench = loadWorkbenchPage();
  const toRead = workbench.workbenchNextStep({
    workbenchApplications: [
      { status: 'SUBMITTED', fundingStatus: 'PENDING_OCR' },
      { status: 'SUBMITTED', fundingStatus: 'PENDING_OCR' },
      { status: 'SUBMITTED', fundingStatus: 'MISMATCH' },
      { status: 'DRAFT', fundingStatus: 'NONE' }
    ],
    assignments: []
  });
  assert.strictEqual(toRead.tab, 'applications');
  assert.strictEqual(toRead.text, '2 applications report guaranteed funding that has not been compared with the offer letter yet. Use Read Funding Letters, under Data Tools at the top of the page.');
  assert.strictEqual(workbench.statusWords('PENDING_OCR'), 'Not compared with the letter yet');
  assert(readApp('WorkbenchPage.html').includes("esc(String(k[1]))"), 'A count of 0 stays on its summary tile');

  ['NEEDS_REVIEW', 'AUTO_PARSED', 'MISMATCH', 'MISSING_LETTER'].forEach((status) => {
    assert.strictEqual(workbench.applicationFundingNeedsCheck({ fundingStatus: status }), true, status + ' needs a person to look');
  });
  ['PENDING_OCR', 'NONE', 'GPC_VERIFIED', 'AUTO_MATCHED', 'VERIFIED', ''].forEach((status) => {
    assert.strictEqual(workbench.applicationFundingNeedsCheck({ fundingStatus: status }), false, status + ' is not a check waiting');
  });

  const page = readApp('WorkbenchPage.html');
  assert(page.includes("if (fuF === 'NEEDS_REVIEW' && !applicationFundingNeedsCheck(r)) return false;"), 'The "needs checking" filter shows every application the card counts');
  assert(page.includes("if (fuF === 'VERIFIED' && !applicationFundingIsConfirmed(r)) return false;"), 'The "confirmed" filter shows funding confirmed on this page');
  assert(page.includes('const reviewCnt = all.filter(r => r && applicationFundingNeedsCheck(r)).length;'), 'The count above the table uses the same rule');
  const confirmed = pageFunction('WorkbenchPage.html', 'applicationFundingIsConfirmed');
  assert(confirmed.includes("status === 'VERIFIED' || status === 'GPC_VERIFIED' || status === 'AUTO_MATCHED'"));
  assert(page.includes('<span class="btn-title">Read Funding Letters</span>'), 'The button the card names is on the page under that name');
});

test('AS1: the next-step card names the step, offers its tab only from another tab, and links to the Launch task', () => {
  const workbench = loadWorkbenchPage({ appUrl: 'https://example.test/exec' });
  const data = { workbenchApplications: [{ status: 'SUBMITTED' }], assignments: [] };
  workbench.renderWorkbenchNextStep(data);
  assert.strictEqual(workbench.card.style.display, 'block');
  assert(workbench.card.innerHTML.startsWith('<strong>Next step:</strong> 1 application is in and no TA has been assigned yet.'));
  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-wb-action="switch-tab" + delegated listener
  assert(workbench.card.innerHTML.includes('data-wb-action="switch-tab" data-tab="applications">Show Applications</button>'));
  assert(workbench.card.innerHTML.includes('target="_top" href="https://example.test/exec?view=launch&amp;cycle=2027-28&amp;section=rankAndSendOffers">Run the ranking on Launch →</a>'));

  workbench.setActiveTab('applications');
  workbench.renderWorkbenchNextStep(data);
  assert(!workbench.card.innerHTML.includes('Show Applications'), 'No button to a tab that is already open');

  const page = readApp('WorkbenchPage.html');
  assert(page.includes('<div id="wbNextStepCard" class="uw-next-card" style="display:none" role="status" aria-live="polite"></div>'));
  assert(page.indexOf('id="wbNextStepCard"') < page.indexOf('<div class="tab-strip" role="tablist">'), 'The card sits above the tabs');
  const loader = readApp('StudentAppService.gs');
  const build = loader.slice(loader.indexOf('function buildWorkbenchData_(cycleId) {'), loader.indexOf('function buildWorkbenchEvalTermDueDates_('));
  assert(!build.includes('buildLaunchStageMetrics_'), 'The card is worked out from the Workbench\'s own data, not by building the Launch dashboard');
});

test('AS3: one place for the result of an action: notifications, with no banner', () => {
  const page = readApp('WorkbenchPage.html');
  assert(!page.includes('wbActionBanner'), 'The banner is gone from the page');
  assert(!page.includes('action-banner'), 'So are its styles');
  assert(!page.includes('setActionBannerHtml'), 'No result is written as raw page markup');

  const workbench = loadWorkbenchPage();
  workbench.setActionBanner('info', 'Reading the uploaded funding offer letters.');
  assert.strictEqual(workbench.toasts[0].options.type, 'info');
  assert.strictEqual(workbench.toasts[0].options.duration, 0, 'Work in progress stays until its result arrives');
  workbench.setActionBanner('ok', 'Read 3 funding letters.');
  assert.strictEqual(workbench.toasts[0].removed, true, 'The result replaces the progress notice');
  assert.strictEqual(workbench.toasts[1].options.type, 'ok');
  assert.strictEqual(workbench.toasts[1].options.duration, 6000, 'A short result closes by itself');
  workbench.setActionBanner('ok', 'x'.repeat(200));
  assert.strictEqual(workbench.toasts[2].options.duration, 16000, 'A longer result stays longer');
  workbench.setActionBanner('ok', 'x'.repeat(2000));
  assert.strictEqual(workbench.toasts[3].options.duration, 30000);
  workbench.setActionBanner('ok', 'Seniority saved.', [{ label: 'Run the ranking on Launch', href: 'https://example.test' }]);
  assert.strictEqual(workbench.toasts[4].options.duration, 0, 'A result with a link or button stays until it is closed');
  workbench.setActionBanner('err', 'The funding was not saved.');
  assert.strictEqual(workbench.toasts[5].options.type, 'bad');
  assert.strictEqual(workbench.toasts[5].options.duration, undefined, 'An error keeps the shared rule: it stays until closed');

  const reader = pageFunction('WorkbenchPage.html', 'runFundingOcr');
  assert(!reader.includes('uwToast('), 'The funding letter reader raises one notification, not two');
  assert(reader.includes('setActionBanner(\'ok\', msg, toCheck);'));
});

test('AS3: assignment rows carry tags for the sent date, annual offer, job description and evaluation', () => {
  const workbench = loadWorkbenchPage({
    appUrl: 'https://example.test/exec',
    annualOffers: [{ studentEmail: 'ta.one@uw.edu', offerStatus: 'ACCEPTED', sentAt: '2027-05-01T17:00:00.000Z', respondedAt: '2027-05-03T17:00:00.000Z' }],
    jobDescriptionSummary: { rows: [{ assignmentId: 'ASG-1', jobDescStatus: 'INSTRUCTOR_PENDING' }] },
    taEvaluations: [{ sourceAssignmentId: 'ASG-1', status: 'TA_RESPONSE_PENDING' }]
  });
  const full = workbench.buildAssignmentChipsHtml({
    Assignment_ID: 'ASG-1', TA_Email: 'Ta.One@uw.edu', Notice_Sent_At: '2027-05-10T17:00:00.000Z', Notice_Type: 'INITIAL', Job_Desc_Status: 'NOT_SENT'
  });
  assert(full.includes('<span class="tag">Sent 10 May 2027</span>'));
  assert(full.includes('<span class="asg-annual-chip" data-email="ta.one@uw.edu"><span class="tag">Annual offer: accepted (3 May 2027)</span></span>'));
  assert(full.includes('<span class="tag">Job description: with the instructor</span>'), 'The job description record wins over the copy on the row');
  assert(full.includes('<span class="tag">Evaluation: TA response pending</span>'), 'An abbreviation at the start keeps its capitals');

  const changed = workbench.buildAssignmentChipsHtml({ Assignment_ID: 'ASG-2', TA_Email: 'ta.two@uw.edu', Notice_Sent_At: '2027-06-01T17:00:00.000Z', Notice_Type: 'CHANGE', Job_Desc_Status: 'COMPLETED', Eval_Status: 'COMPLETED' });
  assert(changed.includes('Change sent 1 June 2027'));
  assert(changed.includes('<span class="tag ok">Job description: completed</span>'));
  assert(changed.includes('<span class="tag ok">Evaluation: completed</span>'));

  const planned = workbench.buildAssignmentChipsHtml({ Assignment_ID: 'ASG-3', TA_Email: 'ta.three@uw.edu', Job_Desc_Status: 'NOT_SENT', Eval_Status: '' });
  assert.strictEqual(planned, '<div class="asg-chips"><span class="asg-annual-chip" data-email="ta.three@uw.edu"></span></div>', 'Nothing has happened yet, so no tag is shown');
  assert.strictEqual(workbench.buildAssignmentChipsHtml({ Assignment_ID: 'ASG-4', TA_Email: '' }), '', 'An open slot has no tags');

  assert.strictEqual(workbench.annualOfferChipText({ offerStatus: 'OFFER_SENT', sentAt: '2027-05-01T17:00:00.000Z' }), 'Annual offer: sent, waiting for the TA (1 May 2027)');
  assert.strictEqual(workbench.annualOfferChipText({ offerStatus: 'NOT_SENT' }), '');
  assert.strictEqual(workbench.annualOfferChipText(null), '');

  const page = readApp('WorkbenchPage.html');
  assert(page.includes('buildAssignmentChipsHtml(a) + declineHtml + \'</td>\' +'), 'The tags sit in the status cell of each row');
  const fill = pageFunction('WorkbenchPage.html', 'fillAnnualOfferChips');
  assert(!fill.includes('renderTable'), 'Annual offers that arrive later are written into the rows in place, so typing in a row is not interrupted');
  const apply = pageFunction('WorkbenchPage.html', 'applyWorkbenchData');
  assert(apply.includes('Array.isArray(d.annualOffers)') && apply.includes('loadAnnualOffers()'), 'Wave AX Part 1: annual offers hydrate directly from getWorkbenchData with fallback to loadAnnualOffers');
});

test('AS3: status menus and tags show words while the saved code stays the same', () => {
  const workbench = loadWorkbenchPage();
  assert.strictEqual(workbench.statusWords('READY_TO_NOTIFY'), 'Ready to send');
  assert.strictEqual(workbench.statusWords('gpc_verified'), 'Confirmed by the coordinator');
  assert.strictEqual(workbench.statusWords('SOMETHING_NEW'), 'Something new', 'An unknown code is still shown as words');
  assert.strictEqual(workbench.statusWords(''), '');
  ['PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT', 'CHANGE_PENDING', 'CHANGE_SENT', 'ACCEPTED', 'DECLINED', 'ACTIVE', 'COMPLETED',
    'NOT_SENT', 'INVITED', 'SUBMITTED', 'REVIEWED', 'INSTRUCTOR_PENDING', 'TA_REVIEW_PENDING',
    'NEEDS_REVIEW', 'AUTO_PARSED', 'AUTO_MATCHED', 'MISMATCH', 'MISSING_LETTER', 'GPC_VERIFIED', 'EXEMPT'].forEach((code) => {
    const words = workbench.WB_STATUS_WORDS[code];
    assert(words, 'Words exist for ' + code);
    assert(!/[A-Z]{2,}_|GPC|—/.test(words), 'Plain words for ' + code + ': ' + words);
  });
  const page = readApp('WorkbenchPage.html');
  assert(page.includes("const opts = statuses.map(s => '<option value=\"' + s + '\"' + (shownStatus === s ? ' selected' : '') + '>' + esc(statusWords(s)) + '</option>').join('');"), 'The row menu shows words and saves the code');
});

test('AS3: an empty list says why and links to the ranking on Launch', () => {
  const workbench = loadWorkbenchPage({ appUrl: 'https://example.test/exec' });
  const none = workbench.assignmentsEmptyStateHtml(0);
  assert(none.startsWith('No TA has been assigned yet for this academic year. The ranking is run on Launch: '));
  assert(none.includes('href="https://example.test/exec?view=launch&amp;cycle=2027-28&amp;section=rankAndSendOffers">Run the ranking on Launch →</a>'));
  assert.strictEqual(workbench.assignmentsEmptyStateHtml(36), 'No assignments match these filters.', 'A filter that matches nothing is not sent to Launch');
  const page = readApp('WorkbenchPage.html');
  assert(page.includes("'). ' + launchRankingLinkHtml() + '</div>') +"), 'The Course Fill row with no ranked applicants links there too');
  assert(!page.includes('Run the ranking engine'), 'The old instruction is gone');
});

test('AS3: funding is confirmed in the application row, starting from the best information to hand', () => {
  const workbench = loadWorkbenchPage();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(workbench.quartersInText('AUT27, WIN28'))), ['AU', 'WI']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(workbench.quartersInText('sp'))), ['SP']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(workbench.quartersInText(''))), []);

  const fromLetter = workbench.fundingBoxesStartFor({ fundingStatus: 'MISMATCH', selfFundedQuarters: ['AU', 'WI', 'SP'], verifiedFundedQuarters: [], fundingParsedQuarters: 'AU, WI' });
  assert.strictEqual(fromLetter.source, 'what was read from the letter');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(fromLetter.quarters)), ['AU', 'WI']);
  const fromStudent = workbench.fundingBoxesStartFor({ fundingStatus: 'MISSING_LETTER', selfFundedQuarters: ['AU'], verifiedFundedQuarters: [], fundingParsedQuarters: '' });
  assert.strictEqual(fromStudent.source, 'what the student reported');
  const fromBefore = workbench.fundingBoxesStartFor({ fundingStatus: 'GPC_VERIFIED', selfFundedQuarters: ['AU', 'WI'], verifiedFundedQuarters: [], fundingParsedQuarters: 'AU' });
  assert.strictEqual(fromBefore.source, 'what was confirmed before');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(fromBefore.quarters)), [], 'A confirmation of no funded quarters is kept, not replaced by the letter');

  const flagged = workbench.fundingCheckFormHtml({ applicationId: 'APP-2', fundingStatus: 'MISMATCH', selfFundedQuarters: ['AU', 'WI', 'SP'], verifiedFundedQuarters: [], fundingParsedQuarters: 'AU, WI' });
  assert(flagged.startsWith('<div class="dec-p37-warn"'), 'Funding that needs checking is shown open, as a warning');
  assert(flagged.includes('<strong>Funding to check:</strong> Letter differs.'));
  assert(flagged.includes('id="fund_APP-2_AU" checked> Autumn'));
  assert(flagged.includes('id="fund_APP-2_WI" checked> Winter'));
  assert(flagged.includes('id="fund_APP-2_SP"> Spring'));
  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-wb-action="confirm-funding" + delegated listener
  assert(flagged.includes('data-wb-action="confirm-funding" data-app-id="APP-2">Confirm funding</button>'));
  assert(flagged.includes('The boxes start with what was read from the letter.'));

  const settled = workbench.fundingCheckFormHtml({ applicationId: 'APP-3', fundingStatus: 'GPC_VERIFIED', verifiedFundedQuarters: ['AU'] });
  assert(settled.startsWith('<details'), 'Funding already confirmed is tucked away');
  assert(settled.includes('Change the confirmed funding'));
  assert.strictEqual(workbench.fundingCheckFormHtml({ applicationId: '', fundingStatus: 'MISMATCH' }), '', 'No control without an application to save to');

  const confirm = pageFunction('WorkbenchPage.html', 'confirmApplicationFunding');
  assert(confirm.includes('}).verifyStudentFunding(payload);'));
  assert(confirm.includes('loadWorkbench(ACTIVE_CYCLE_ID);'), 'The page reloads its data after a save');
  const panel = pageFunction('WorkbenchPage.html', 'renderApplicationDetailPanel');
  assert(panel.includes('fundingCheckFormHtml(r) +'));

  ['MISMATCH', 'NEEDS_REVIEW', 'MISSING_LETTER'].forEach((status) => {
    const tip = workbench.buildAppFundingMismatchTip({ fundingStatus: status, selfFundedQuarters: ['AU'], verifiedFundedQuarters: [] });
    assert(!/Verified_Funded|Student_Funding_Ledger|GPC_VERIFIED|OCR|Master Spreadsheet/.test(tip), 'No tab, column or code names in the tooltip for ' + status);
    assert(/confirm/i.test(tip), 'The tooltip says the funding is confirmed in the row: ' + status);
  });
});

test('AS3: a seniority difference is settled in the application row, not in the spreadsheet', () => {
  const workbench = loadWorkbenchPage();
  const row = {
    applicationId: 'APP-1',
    seniority: 'Pre-comprehensive',
    seniorityMismatch: { reportedSeniority: 'Pre-comprehensive', mygradSeniority: 'PhD Candidate', evidence: 'MyGrad shows Candidacy Date 2026-06-01 (Priority 1: PhD Candidate).' }
  };
  const box = workbench.seniorityCheckFormHtml(row);
  assert(box.includes('<strong>Seniority differs from the student record:</strong> the application says <em>Pre-comprehensive</em>; the record suggests <em>PhD Candidate</em>.'));
  assert(box.includes('<option value="PhD Candidate" selected>PhD Candidate</option>'), 'The menu starts on the level the record suggests');
  assert(box.includes('<option value="Obtained UW MA">Obtained UW MA</option>'));
  assert(box.includes('<option value="Pre-comprehensive">Pre-comprehensive</option>'));
  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-wb-action="save-seniority" + delegated listener
  assert(box.includes('data-wb-action="save-seniority" data-app-id="APP-1">Save seniority</button>'));
  assert(box.includes('If the application is right and the record is out of date, leave it as it is'));
  assert(box.includes('only when the ranking is run again on Launch'));
  assert.strictEqual(workbench.seniorityCheckFormHtml({ applicationId: 'APP-5' }), '', 'No box when the application and the record agree');

  const save = pageFunction('WorkbenchPage.html', 'saveApplicationSeniority');
  assert(save.includes('}).setApplicationSeniority({ applicationId: applicationId, seniority: seniority, cycleId: ACTIVE_CYCLE_ID });'));
  assert(save.includes('Ranked lists already built keep the earlier level until the ranking is run again.'));

  const tip = workbench.buildSeniorityMismatchTip(Object.assign({ name: 'T One' }, row.seniorityMismatch));
  assert(tip.includes('open this application\'s row on the Applications tab and choose the seniority to use'));
  const page = readApp('WorkbenchPage.html');
  assert(!page.includes('Applications.Seniority'), 'The spreadsheet column is no longer named to staff');
  assert(!page.includes('Verified_Funded_AU/WI/SP'));
  assert(!page.includes('Master Spreadsheet if needed'));
  // Where a row's edits are saved is still told to staff, in the Advanced tooltip only.
  assert(page.includes('data-tip-adv="The edits are saved to the Assignments tab of the Master Spreadsheet."'));
});

console.log('');
if (failed > 0) {
  console.error(failed + ' WAVE AS PART 2 TEST(S) FAILED, ' + passed + ' passed.');
  process.exit(1);
}
console.log('ALL ' + passed + ' WAVE AS PART 2 TESTS PASSED.');
