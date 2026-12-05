'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Mirror Apps Script V8 global namespace across modules
const cfg = require('../Config.gs');
global.CONFIG = cfg.CONFIG;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.DEFAULT_CONTRACT_START_ = cfg.DEFAULT_CONTRACT_START_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.quarterKey_ = cfg.quarterKey_;
global.quarterEndIso_ = cfg.quarterEndIso_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const fnd = require('../FundingParser.gs');
global.effectiveFundedFlags_ = fnd.effectiveFundedFlags_;
global.computeGuaranteedFundingCoverage_ = fnd.computeGuaranteedFundingCoverage_;

const rnk = require('../RankingEngine.gs');
global.normCodeKey_ = rnk.normCodeKey_;
global.normalizeQuarterKey_ = rnk.normalizeQuarterKey_;
global.courseQuarterMatchKey_ = rnk.courseQuarterMatchKey_;

const eml = require('../EmailRenderer.gs');
global.escapeEmailHtml_ = eml.escapeEmailHtml_;
global.et_ = eml.et_;
global.eb_ = eml.eb_;
global.el_ = eml.el_;
global.epara_ = eml.epara_;
global.senderDisplayName_ = eml.senderDisplayName_;
global.resolveSafeModeActive_ = eml.resolveSafeModeActive_;
global.applySafeModeEmailGuard_ = eml.applySafeModeEmailGuard_;
global.renderTaAllocEmail_ = eml.renderTaAllocEmail_;

const mlr = require('../AssignmentMailer.gs');
global.firstNameOf_ = mlr.firstNameOf_;
global.quarterDisplayName_ = mlr.quarterDisplayName_;
global.formatContractStartDate_ = mlr.formatContractStartDate_;

const brg = require('../EvaluationBridge.gs');
global.normalizeTermForEval_ = brg.normalizeTermForEval_;

const csched = require('../CourseScheduleService.gs');
const stu = require('../StudentAppService.gs');
const lnc = require('../LaunchService.gs');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(__dirname, '../../..');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running Wave D (Husky UI, Tooltips, Cell Fills, Instructor/Schedule Sync, Rich Student Profile, Docs) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. Shared Wave D Schema & Config Contract
// ---------------------------------------------------------------------------
test('Contract: Config.gs declares DEPARTMENT_DIRECTORY_URL and appends MyGrad_ID to Prefill & Incoming schemas', () => {
  assert.strictEqual(cfg.CONFIG.DEPARTMENT_DIRECTORY_URL, 'https://anthropology.washington.edu/people');
  assert(cfg.SHEET_SCHEMAS_.Student_Transcript_Prefill.includes('MyGrad_ID'));
  assert(cfg.SHEET_SCHEMAS_.Incoming_Students.includes('MyGrad_ID'));
});

// ---------------------------------------------------------------------------
// 2. Q1: Toned-Back UW Husky Web Palette vs Warm-Ochre Outgoing Emails
// ---------------------------------------------------------------------------
test('Q1: All 10 web app HTML pages use toned-back UW Husky palette (#4B2E83 / #85754D) with zero 999px pill CSS rules', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 web app HTML files (including TaEvalSandboxPage.html and MidQuarterCheckInPage.html)');
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(/#4B2E83/i.test(src), f + ' must use UW Husky purple #4B2E83');
    assert(/#85754D/i.test(src), f + ' must use UW Husky gold #85754D');
    const strippedComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
    assert(!/border-radius\s*:\s*999px/i.test(strippedComments), f + ' must not use border-radius:999px pills');
  });

  // Outgoing emails remain strictly warm ochre #8A5A00
  const emailOut = mlr.composeAssignmentEmail_({
    Quarter: 'AUT27', Course_Code: 'ANTH 213', Instructor_Name: 'Prof X',
    Instructor_Email: 'px@uw.edu', TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu',
    Contract_Start_Date: '2027-09-16'
  }, { timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS/edit' });
  assert(emailOut.htmlBody.includes('#8A5A00'), 'Outgoing emails must keep warm-ochre #8A5A00 accent');
  assert(!emailOut.htmlBody.includes('#4B2E83'), 'Outgoing emails must not switch to Husky purple');
});

// ---------------------------------------------------------------------------
// 3-4. Q2-Q5: Workbench Redesign, Tooltips, Sort/Filter, Auto-Grow GPC_Notes, Course Titles
// ---------------------------------------------------------------------------
test('Q2-Q5: WorkbenchPage.html wires SVG/course tooltips, cell fills, sort/filter, auto-grow GPC_Notes, and sync controls', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('svgTooltip') && wbHtml.includes('data-tip'), 'Workbench must provide floating SVG tooltips');
  assert(wbHtml.includes('courseTipSpan') && wbHtml.includes('WB.courseTitles'), 'Workbench must display full course-title hover tooltips');
  assert(wbHtml.includes('f-notes auto-grow') && wbHtml.includes('scrollHeight'), 'GPC_Notes must use auto-growing textarea');
  assert(wbHtml.includes('autoFillInstructorsAndSchedules') && wbHtml.includes('syncTimeScheduleToAssignments'), 'Workbench must wire Auto-Fill & Time Schedule Sync');
  assert(wbHtml.includes('cf-ok') && wbHtml.includes('cf-open') && wbHtml.includes('cf-warn'), 'Workbench must use low-saturation table cell fills');
  // Allocation Summary tab should not render traffic-light dots
  const sumSection = wbHtml.slice(wbHtml.indexOf('function renderAllocationSummary'));
  assert(!sumSection.includes('🟢') && !sumSection.includes('🔴'), 'Allocation Summary tab must not render traffic-light emojis');
});

test('Q2: StudentAppService.buildWorkbenchCourseTitlesMap_ indexes display, normalized, and slash-listed course codes', () => {
  const map = stu.buildWorkbenchCourseTitlesMap_([
    { Course_Code: 'ANTH 213', Title: 'Anthropology of Sport' },
    { Course_Code: 'ARCHY 235/535', Title: 'Data Science in Archaeology' }
  ]);
  assert.strictEqual(map['ANTH 213'], 'Anthropology of Sport');
  assert.strictEqual(map.ANTH213, 'Anthropology of Sport');
  assert.strictEqual(map['ARCHY 235'], 'Data Science in Archaeology');
  assert.strictEqual(map['ARCHY 535'], 'Data Science in Archaeology');
  assert.strictEqual(map.ARCHY535, 'Data Science in Archaeology');
});

// ---------------------------------------------------------------------------
// 5-8. Q6: CourseScheduleService (Directory, People HTML, Forecast Meta, Time Schedule Sync)
// ---------------------------------------------------------------------------
test('Q6: normalizePersonNameKey_ & parsePeopleDirectoryHtml_ parse Drupal tables and generic mailto blocks', () => {
  assert.strictEqual(csched.normalizePersonNameKey_('Marwick, Ben A.').fullKey, 'marwick|ben');
  assert.strictEqual(csched.normalizePersonNameKey_('Prof. María García-López').primaryLast, 'lopez');

  const drupalHtml = `
    <table>
      <tr>
        <td class="views-field views-field-field-last-name"><a href="/people/ben">Ben Marwick</a></td>
        <td class="views-field views-field-field-job-title">Professor</td>
        <td><a href="mailto:bmarwick@uw.edu">bmarwick@uw.edu</a></td>
      </tr>
      <tr>
        <td class="views-field views-field-field-last-name">Mar&iacute;a Garc&iacute;a</td>
        <td class="views-field views-field-field-job-title">Associate Professor</td>
        <td><a href="mailto:mgarcia@uw.edu">mgarcia@uw.edu</a></td>
      </tr>
    </table>`;
  const parsed = csched.parsePeopleDirectoryHtml_(drupalHtml);
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0].name, 'Ben Marwick');
  assert.strictEqual(parsed[0].email, 'bmarwick@uw.edu');
  assert.strictEqual(parsed[1].email, 'mgarcia@uw.edu');
});

test('Q6: matchInstructorEmail_ prioritizes Grad Review Instructors, falls back to People dir, and avoids ambiguous surnames', () => {
  const grInst = [
    { TS_Name: 'MARWICK,BEN', Email: 'bmarwick@uw.edu' },
    { TS_Name: 'SMITH,ALICE', Email: 'asmith@uw.edu' },
    { TS_Name: 'SMITH,BOB', Email: 'bsmith@uw.edu' }
  ];
  const peopleDir = [
    { name: 'Ben Marwick', email: 'wrong-override@uw.edu' },
    { name: 'Jane Doe', email: 'jdoe@uw.edu' }
  ];

  const r1 = csched.matchInstructorEmail_('Marwick', grInst, peopleDir);
  assert.strictEqual(r1.email, 'bmarwick@uw.edu');
  assert.strictEqual(r1.source, 'GRAD_REVIEW');

  const r2 = csched.matchInstructorEmail_('Ben Marwick / Jane Doe', grInst, peopleDir);
  assert.deepStrictEqual(r2.emails, ['bmarwick@uw.edu', 'jdoe@uw.edu']);
  assert.strictEqual(r2.unresolvedNames.length, 0);

  const rAmbig = csched.matchInstructorEmail_('Smith', grInst, peopleDir);
  assert.strictEqual(rAmbig.email, '');
  assert.deepStrictEqual(rAmbig.unresolvedNames, ['Smith']);

  const rTba = csched.matchInstructorEmail_('TBA', grInst, peopleDir);
  assert.strictEqual(rTba.source, 'UNRESOLVED');
});

test('Q6: extractForecastMetadata_ & lookupForecastMeta_ build schedules and match slash-listed courses', () => {
  const meta = csched.extractForecastMetadata_([
    { Quarter: 'AU', Year: '2027', Prefix: 'ARCHY', 'Course #': '235', Instructor: 'Marwick', Mon: 'x', Wed: 'x', Fri: 'x', 'Time start': '10:30 AM', 'Time end': '11:20 AM', Title: 'Data Science' },
    { Quarter: 'WI', Year: '2028', Prefix: 'ANTH', 'Course #': '213', Instructor: 'TBA', Tue: 'x', Thu: 'x', 'Time start': '1:30 PM', 'Time end': '3:20 PM' }
  ]);
  const hitSlash = csched.lookupForecastMeta_(meta, 'AUT27', 'ARCHY 235/535');
  assert.strictEqual(hitSlash.instructorName, 'Marwick');
  assert.strictEqual(hitSlash.schedule, 'MWF 10:30 AM-11:20 AM');

  const hitTba = csched.lookupForecastMeta_(meta, 'WIN28', 'ANTH 213');
  assert.strictEqual(hitTba.instructorName, '');
  assert.strictEqual(hitTba.schedule, 'TTh 1:30 PM-3:20 PM');
});

test('Q6: parseTimeScheduleSyncPayload_ & buildSchedulePatchForAssignment_ preserve manual edits unless overwriteExisting is true', () => {
  const entries = csched.parseTimeScheduleSyncPayload_(JSON.stringify([
    { quarter: 'AUT27', courseCode: 'ANTH 213', instructorName: 'Marwick, Ben', schedule: 'TTh 3:30-5:20', type: 'LC' },
    { quarter: 'AUT27', courseCode: 'ANTH 213', section: 'AA', type: 'QZ' },
    { quarter: 'AUT27', courseCode: 'ANTH 213', section: 'AB', type: 'QZ' }
  ]));
  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].schedule, 'TTh 3:30-5:20; sections AA, AB');

  const resolver = (name) => ({ email: /marwick/i.test(name) ? 'bmarwick@uw.edu' : '', unresolvedNames: [] });
  const manualRow = { Instructor_Name: 'Custom Prof', Instructor_Email: 'custom@uw.edu', Meeting_Schedule: '' };

  const keepManual = csched.buildSchedulePatchForAssignment_(manualRow, entries[0], resolver, { overwriteExisting: false });
  assert.strictEqual(keepManual.changed, true);
  assert.strictEqual(keepManual.patch.Instructor_Name, undefined, 'Must not overwrite existing manual Instructor_Name');
  assert.strictEqual(keepManual.patch.Instructor_Email, undefined, 'Must not overwrite existing manual Instructor_Email');
  assert.strictEqual(keepManual.patch.Meeting_Schedule, 'TTh 3:30-5:20; sections AA, AB');

  const forceOverwrite = csched.buildSchedulePatchForAssignment_(manualRow, entries[0], resolver, { overwriteExisting: true });
  assert.strictEqual(forceOverwrite.patch.Instructor_Name, 'Marwick, Ben');
  assert.strictEqual(forceOverwrite.patch.Instructor_Email, 'bmarwick@uw.edu');
});

// ---------------------------------------------------------------------------
// 9. Q7: MyGrad_ID End-to-End Flow (Bookmarklet -> LaunchService -> StudentAppService -> EvaluationBridge)
// ---------------------------------------------------------------------------
test('Q7: MyGrad_ID flows cleanly through bookmarklet, LaunchService, and StudentAppService', () => {
  const bmSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  assert(bmSrc.includes('MyGrad_ID') && bmSrc.includes('mygradId'), 'Bookmarklet must emit MyGrad_ID/mygradId');

  const norm = stu.normalizeTranscriptPrefillInput_([
    { email: 'stu@uw.edu', mygradId: '987654', matchedCriteria: [{ criterionId: 'CRIT-ANTH-08', prefillMode: 'AUTO_CHECK', evidenceText: 'ANTH 565' }] }
  ], '2027-04-01T00:00:00Z');
  assert.strictEqual(norm.rows[0].MyGrad_ID, '987654');

  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  const bridgeFn = launchGs.slice(launchGs.indexOf('function importTranscriptPrefillFromBridge'));
  assert(bridgeFn.includes('MyGrad_ID'), 'LaunchService.importTranscriptPrefillFromBridge must preserve MyGrad_ID');
});

// ---------------------------------------------------------------------------
// 10-12. Q7: Rich Unified Student Profile Aggregator, Confidentiality Guard & UI
// ---------------------------------------------------------------------------
test('Q7: EvaluationBridge pure profile helpers compute yearsInProgram, qualifiedCourses, annualReviews, and timeline', () => {
  assert.strictEqual(brg.computeYearsInProgram_('AUT2023', new Date('2026-10-15T00:00:00Z')), 3);
  assert.strictEqual(brg.computeYearsInProgram_('WIN2024', new Date('2026-10-15T00:00:00Z')), 3);

  const titles = brg.buildCourseTitlesMap_([
    { Course_Code: 'ANTH 213', Title: 'Anthropology of Sport' },
    { Course_Code: 'ANTH 311', Title: 'Medical Anthropology' }
  ]);
  const qual = brg.resolveQualifiedCoursesForStudent_(
    [{ Criterion_ID: 'CRIT-ANTH-03A' }],
    [
      { Criterion_ID: 'CRIT-ANTH-03A', Course_Code: 'ANTH 213', Strength: 'SATISFIES' },
      { Criterion_ID: 'CRIT-ANTH-03A', Course_Code: 'ANTH 311', Strength: 'RELEVANT' }
    ],
    titles,
    [{ Course_Code: 'ANTH 213' }]
  );
  const q213 = qual.find(q => q.courseCode === 'ANTH 213');
  const q311 = qual.find(q => q.courseCode === 'ANTH 311');
  assert.strictEqual(q213.strength, 'Prior TA History');
  assert.strictEqual(q213.title, 'Anthropology of Sport');
  assert.strictEqual(q311.strength, 'Relevant To');

  const revSum = brg.summarizeAnnualReviews_([
    { Cycle: '2025-26', Type: 'ANNUAL', Status: 'COMPLETED', Program_Payload: JSON.stringify({ finalRating: 'Satisfactory' }), Final_PDF_ID: 'PDF_REV_1' },
    { Cycle: '2026-27', Type: 'ANNUAL', Status: 'ADVISOR_PENDING', Advisor_Payload: JSON.stringify({ recommendedRating: 'Satisfactory with concerns' }) }
  ]);
  assert.strictEqual(revSum.summaryCounts.total, 2);
  assert.strictEqual(revSum.summaryCounts.completed, 1);
  assert.strictEqual(revSum.summaryCounts.inProgress, 1);
  assert.strictEqual(revSum.summaryCounts.byRating['Satisfactory'], 1);

  const tl = brg.buildFundingTeachingTimeline_(
    [{ Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'NO', Funding_Type: 'TA' }],
    [],
    [{ Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 213', Assignment_Status: 'ACCEPTED', Guaranteed_Funding_Quarter: 'Yes' }],
    [{ Quarter: 'AUT2025', Course_Code: 'ANTH 203' }]
  );
  assert.strictEqual(tl.length, 2);
  assert.strictEqual(tl[0].cycleId, '2025-26');
  assert.strictEqual(tl[0].au.taughtCourse, 'ANTH 203');
  assert.strictEqual(tl[1].au.funded, true);
  assert.strictEqual(tl[1].au.taughtCourse, 'ANTH 213');
  assert.strictEqual(tl[1].wi.funded, true);
  assert.strictEqual(tl[1].wi.taughtCourse, '');
});

test('Q7: aggregateStudentProfile_ delivers full Wave D Contract #5 payload and NEVER reads Confidential tab', () => {
  const profile = brg.aggregateStudentProfile_('zdena@uw.edu', {
    nowDate: new Date('2026-10-15T00:00:00Z'),
    courses: [{ Course_Code: 'ANTH 213', Title: 'Anthropology of Sport' }],
    applications: [{ Application_ID: 'APP-1', Cycle_ID: '2027-28', Student_Email: 'zdena@uw.edu', First_Name: 'Zdena', Last_Name: 'Koval', Program: 'Sociocultural PhD', Seniority: 'PhD Candidate', Academic_Alert: 'NO', Teaching_UW_Status: 'YES', Avail_AU: 'YES', Avail_WI: 'YES', Avail_SP: 'YES', OEA_Mean_ACM: 4.8, CV_File_ID: 'CV1', Transcript_File_ID: 'TR1', OEA_File_IDs: 'OEA1', Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'YES' }],
    applicationEligibility: [{ Application_ID: 'APP-1', Criterion_ID: 'CRIT-ANTH-03A' }],
    courseCriteriaMap: [{ Criterion_ID: 'CRIT-ANTH-03A', Course_Code: 'ANTH 213', Strength: 'SATISFIES' }],
    fundingLedger: [{ Student_Email: 'zdena@uw.edu', Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES', Funding_Type: 'TA', Verification_Status: 'GPC_VERIFIED', Archive_File_ID: 'ARC1' }],
    transcriptPrefill: [{ Student_Email: 'zdena@uw.edu', Criterion_ID: 'CRIT-ANTH-08', MyGrad_ID: '554433' }],
    offers: [{ Student_Email: 'zdena@uw.edu', Quarter: 'AUT27', Course_Code: 'ANTH 213', Response_Status: 'ACCEPTED' }],
    assignments: [{ TA_Email: 'zdena@uw.edu', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 213', Assignment_Status: 'ACCEPTED', Guaranteed_Funding_Quarter: 'Yes' }],
    priorHistory: [{ Student_Email: 'zdena@uw.edu', Quarter: 'AUT2025', Course_Code: 'ANTH 203' }],
    taEvaluations: [{ TA_Email: 'zdena@uw.edu', Evaluation_ID: 'EV1', Term: 'Autumn 2025', Course_Code: 'ANTH 203', Status: 'COMPLETED', _timesheetUploaded: true }],
    gradStudents: [{ Email: 'zdena@uw.edu', Status: 'ACTIVE', Program: 'PHD', Subfield: 'ANTH', Entry_Quarter: 'AUT2023', GPA: '3.92', Advisor_Emails: 'bmarwick@uw.edu', Chair_Email: 'bmarwick@uw.edu', Has_Advisor: 'Yes', Has_Doc_Comm: 'Yes', Candidacy_Date: '2026-05-01', ANTH800_Credits: 18 }],
    gradInstructors: [{ Email: 'bmarwick@uw.edu', TS_Name: 'Ben Marwick' }],
    gradReviews: [{ Student_Email: 'zdena@uw.edu', Cycle: '2025-26', Type: 'ANNUAL', Status: 'COMPLETED', Program_Payload: '{"finalRating":"Satisfactory"}', Final_PDF_ID: 'REV1' }],
    gradCourseFeedback: [{ Student_Email: 'zdena@uw.edu', Quarter: 'AUT2025', Course: 'ANTH 213', Instructor_Names: 'Ben Marwick', Rating_Written: 'Meeting', Rating_Discussion: 'Beyond', Rating_Literature: 'Meeting', Strength: 'Strong analysis', Next_Step: 'Publish', Followup_Flag: 'FALSE', Status: 'RELEASED' }],
    gradFeedbackRecords: [{ Student_Email: 'zdena@uw.edu', Feedback_Year: '2025-26', Coverage: '3 courses', PDF_File_ID: 'FBR1' }]
  });

  // Legacy fields preserved
  assert.strictEqual(profile.offerStats.accepted, 1);
  assert.strictEqual(profile.oeaMeanAcm, 4.8);
  assert.strictEqual(profile.taEvaluations.length, 1);

  // Wave D Contract #5 fields
  assert.strictEqual(profile.mygradId, '554433');
  assert(profile.mygradDetailUrl.includes('studentdetail?id=554433'));
  assert.strictEqual(profile.gradRecord.found, true);
  assert.strictEqual(profile.gradRecord.gpa, '3.92');
  assert.deepStrictEqual(profile.gradRecord.advisorNames, ['Ben Marwick']);
  assert.strictEqual(profile.gradRecord.anth800Credits, 18);
  assert.strictEqual(profile.eligibility.qualifiedCourses.length, 2);
  assert.strictEqual(profile.fundingLedger[0].fundedSP, true);
  assert.strictEqual(profile.annualReviews.summaryCounts.completed, 1);
  assert.strictEqual(profile.quarterlyCourseReviews.items[0].courseTitle, 'Anthropology of Sport');
  assert.strictEqual(profile.quarterlyCourseReviews.feedbackRecordPdfs[0].year, '2025-26');
  assert(profile.fundingTeachingTimeline.length >= 2);

  // Confidentiality guard: readGradReviewPublicTables_ must NEVER read Confidential sheet
  const brgSrc = fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8');
  const pubFn = brgSrc.slice(brgSrc.indexOf('function readGradReviewPublicTables_'), brgSrc.indexOf('function getUnifiedStudentProfile'));
  assert(!pubFn.includes("'Confidential'") && !pubFn.includes('"Confidential"') && !pubFn.includes('CONFIDENTIAL_SPREADSHEET_ID'),
    'readGradReviewPublicTables_ must NEVER read Confidential tab or confidential spreadsheet');
});

test('Q7 UI: StudentProfilePage.html handles MyGrad "No" committee flags and array advisorNames cleanly', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert(m, 'StudentProfilePage.html must contain inline script');

  const elements = {
    main: { dataset: { email: 'zdena@uw.edu' }, innerHTML: '' },
    hdrName: { textContent: '' },
    hdrMeta: { textContent: '' },
    hdrStatusBox: { innerHTML: '' },
    hdrLinks: { innerHTML: '' }
  };
  const sandbox = {
    document: { getElementById: (id) => elements[id] || { innerHTML: '', textContent: '', dataset: {} } },
    google: { script: { run: { withSuccessHandler: () => ({ withFailureHandler: () => ({ getUnifiedStudentProfile: () => {} }) }) } } }
  };
  vm.createContext(sandbox);
  vm.runInContext(m[1], sandbox);

  // Regression guard: "No" strings must NOT mark Committee as Done
  const noCommSvg = sandbox.buildMilestoneTrackSvg({
    entryQuarter: 'AUT2025', hasAdvisor: 'No', hasMastersComm: 'No', hasDocComm: 'No', hasReadingComm: 'No', anth800Credits: 0
  });
  assert(noCommSvg.includes('>Pending<'), 'All-"No" committee flags must render Committee as Pending');
  assert(!noCommSvg.includes('Advisor/MA/Doctoral'), 'Must not treat "No" string as truthy');

  const yesCommSvg = sandbox.buildMilestoneTrackSvg({
    entryQuarter: 'AUT2023', hasAdvisor: 'Yes', hasDocComm: 'Yes', hasMastersComm: 'No', hasReadingComm: 'No', candidacyDate: '2026-05-01', anth800Credits: 18
  });
  assert(yesCommSvg.includes('Advisor/Doctoral') && yesCommSvg.includes('18 / 27') && yesCommSvg.includes('data-tip=') && !yesCommSvg.includes('<title>'));

  // Regression guard: empty advisorNames [] must not render blank "Advisor: "
  sandbox.renderProfile({
    studentEmail: 'new@uw.edu', studentName: 'New Student', program: 'Archaeology PhD',
    gradRecord: { found: true, status: 'ACTIVE', advisorNames: [], advisorEmails: '' },
    eligibility: {}, offerStats: { made: 0, accepted: 0, declined: 0, pending: 0 },
    offers: [], priorHistory: [], taEvaluations: []
  });
  assert(!elements.hdrStatusBox.innerHTML.includes('Advisor: '), 'Empty advisorNames [] must not render blank Advisor label');

  sandbox.renderProfile({
    studentEmail: 'zdena@uw.edu', studentName: 'Zdena Koval', program: 'Sociocultural PhD',
    gradRecord: { found: true, status: 'ACTIVE', advisorNames: ['Prof A', 'Prof B'], advisorEmails: 'a@uw.edu, b@uw.edu' },
    eligibility: {}, offerStats: { made: 0, accepted: 0, declined: 0, pending: 0 },
    offers: [], priorHistory: [], taEvaluations: []
  });
  // Wave Q13 moved advisor/chair display strictly into #mygradRecordCard (removed from #hdrStatusBox)
  assert(!elements.hdrStatusBox.innerHTML.includes('Advisor: '), 'Wave Q13 keeps #hdrStatusBox to status/leave badge only');
  assert(elements.main.innerHTML.includes('Prof A, Prof B'), 'Multiple advisorNames must join with ", " inside MyGrad record card');
});

// ---------------------------------------------------------------------------
// 13. LaunchPage.html Wave D Features (Tooltips & Auto-Fill Button)
// ---------------------------------------------------------------------------
test('LaunchPage.html includes Husky SVG tooltips and Auto-Fill Instructors & Emails button', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('enhanceMetricSvg') && launchHtml.includes('data-tip='), 'LaunchPage.html must attach single data-tip SVG tooltips');
  assert(launchHtml.includes('autoFillInstructorsAndSchedules'), 'LaunchPage.html must wire Auto-Fill Instructors & Emails button');
});

// ---------------------------------------------------------------------------
// 14. Q8: Top-Level readme.md & ta-allocation-workflow/README.md + Full Syntax Guards
// ---------------------------------------------------------------------------
test('Q8: Top-level readme.md & ta-allocation-workflow/README.md updated cleanly with privacy anchor & style rules', () => {
  const topMd = fs.readFileSync(path.join(repoRoot, 'readme.md'), 'utf8');
  assert(topMd.includes('## TA Allocation and ASE Policy System Google Apps Script'), 'Top-level readme.md must feature new TA Allocation Web App heading');
  assert(topMd.includes('ta-allocation-workflow/README.md'), 'Top-level readme.md must link ta-allocation-workflow/README.md');
  assert(topMd.includes('?view=launch') && topMd.includes('?view=workbench'), 'Top-level readme.md must link Launch & Workbench views');
  assert(topMd.includes('google-apps-ta-allocation-workflow.gs'), 'Top-level readme.md must preserve archive link to legacy script');

  const subMd = fs.readFileSync(path.join(repoRoot, 'ta-allocation-workflow/README.md'), 'utf8');
  assert(/^## Privacy Policy$/m.test(subMd), 'ta-allocation-workflow/README.md must preserve ## Privacy Policy');
  assert(subMd.includes('#4B2E83') && subMd.includes('#8A5A00'), 'README.md must document Husky UI vs warm-ochre email palette');
  assert.strictEqual((subMd.match(/[—–]/g) || []).length, 0, 'README.md must avoid em/en dashes');
  assert.strictEqual((subMd.match(/\b(lean|carry|weigh|stand|hold)\b/gi) || []).length, 0, 'README.md must avoid banned standalone words');
  assert.strictEqual((subMd.match(/\b(?:don't|doesn't|didn't|won't|can't|isn't|aren't|wasn't|weren't|it's|that's|there's|you'll|we'll|they'll|you're|we're|they're|hasn't|haven't)\b/gi) || []).length, 0, 'README.md must avoid contractions');
});

test('Syntax & HtmlService guards: all .gs files, bookmarklet, and all 10 HTML <script> blocks compile cleanly', () => {
  fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).forEach(f => {
    new vm.Script(fs.readFileSync(path.join(appDir, f), 'utf8'), { filename: f });
  });
  new vm.Script(fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8'), { filename: 'bookmarklet-mygrad-table-audit.js' });

  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/<\?=\s*JSON\.stringify\s*\(/.test(html), f + ' must not use <?= JSON.stringify(...) ?>');
    const matches = html.matchAll(/<script>([\s\S]*?)<\/script>/g);
    let idx = 0;
    for (const m of matches) {
      new vm.Script(m[1], { filename: f + ':script' + (++idx) });
    }
  });
});

console.log(`\nALL ${passed} WAVE D TESTS PASSED.`);
