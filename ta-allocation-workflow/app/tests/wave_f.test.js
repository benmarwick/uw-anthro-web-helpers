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
global.expandCourseCodeKeys_ = rnk.expandCourseCodeKeys_;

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

const jd = require('../JobDescriptionService.gs');
const lnc = require('../LaunchService.gs');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(__dirname, '../../..');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running Wave F (F1-F14: Email Order, JD Flow, Workbench Tooltips/Links/Slots, Open Eligibility, Launch Lifecycle/Tooltips/Accordion) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. F1: EmailRenderer renders buttons AFTER Next Steps & After paragraphs
// ---------------------------------------------------------------------------
test('F1: renderTaAllocEmail_ places CTA buttons AFTER Next Steps and after-paragraphs in HTML and plain text', () => {
  const out = eml.renderTaAllocEmail_({
    bannerTitle: 'TA Assignment Offer',
    greeting: 'Dear Alex,',
    before: [eml.epara_(eml.et_('Opening message.'))],
    detailsGrid: [{ label: 'Course', value: 'ANTH 213' }],
    nextSteps: [eml.epara_(eml.et_('Step 1: Read contract carefully.'))],
    after: [eml.epara_(eml.et_('Closing paragraph before button.'))],
    buttons: [{ label: 'Confirm or Decline TA Assignment', url: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=offer&token=abc' }],
    signInNote: 'Sign in with @uw.edu account.',
    referenceId: 'ASG-TEST-1'
  });

  const htmlNextIdx = out.htmlBody.indexOf('Next Steps');
  const htmlAfterIdx = out.htmlBody.indexOf('Closing paragraph before button.');
  const htmlBtnIdx = out.htmlBody.indexOf('Confirm or Decline TA Assignment');
  const htmlSignInIdx = out.htmlBody.indexOf('Sign in with @uw.edu account.');
  assert(htmlNextIdx !== -1 && htmlAfterIdx > htmlNextIdx, 'HTML after-paragraph must follow Next Steps');
  assert(htmlBtnIdx > htmlAfterIdx, 'HTML CTA button must render AFTER Next Steps and after-paragraphs');
  assert(htmlSignInIdx > htmlBtnIdx, 'HTML sign-in note must follow CTA button');

  const txtNextIdx = out.body.indexOf('Next Steps:');
  const txtAfterIdx = out.body.indexOf('Closing paragraph before button.');
  const txtBtnIdx = out.body.indexOf('Confirm or Decline TA Assignment');
  const txtSignInIdx = out.body.indexOf('Sign in with @uw.edu account.');
  assert(txtNextIdx !== -1 && txtAfterIdx > txtNextIdx, 'Plain text after-paragraph must follow Next Steps');
  assert(txtBtnIdx > txtAfterIdx, 'Plain text CTA button must render AFTER Next Steps and after-paragraphs');
  assert(txtSignInIdx > txtBtnIdx, 'Plain text sign-in note must follow CTA button');

  assert(out.htmlBody.includes('#8A5A00'), 'Outgoing emails must preserve warm ochre #8A5A00');
  assert(!out.htmlBody.includes('#4B2E83'), 'Outgoing emails must not use Husky purple');
});

// ---------------------------------------------------------------------------
// 2. F2: Assignment email drops premature JD button; Instructor JD Invite supports subjectPrefix
// ---------------------------------------------------------------------------
test('F2: Assignment email removes secondary JD button; Instructor JD Invite & RoundTripTests support subjectPrefix', () => {
  const offerMail = mlr.composeAssignmentEmail_(
    {
      Assignment_ID: 'ASG-1', Quarter: 'AUT27', Course_Code: 'ANTH 213',
      Instructor_Name: 'Prof Jane Doe', Instructor_Email: 'jdoe@uw.edu',
      TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu', Contract_Start_Date: '2027-09-16'
    },
    {
      timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS/edit',
      offerUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=offer&token=tok1',
      jobDescUrl: ''
    }
  );
  assert(offerMail.htmlBody.includes('Confirm or Decline TA Assignment'), 'Primary Confirm/Decline button must remain');
  assert(!offerMail.htmlBody.includes('Complete TA Job Description Form'), 'Premature secondary JD button must be removed from TA-1/TA-2 email');
  assert(offerMail.htmlBody.includes('receive a dedicated email'), 'Email copy must explain dedicated JD invite upon TA confirmation');

  const mlrSrc = fs.readFileSync(path.join(appDir, 'AssignmentMailer.gs'), 'utf8');
  assert(mlrSrc.includes("jobDescUrl: ''"), 'sendAssignmentEmail must pass empty jobDescUrl so TA-1/TA-2 does not link JD prematurely');

  const jdInvite = jd.composeInstructorJobDescriptionInviteEmail_(
    {
      Assignment_ID: 'ASG-LIVE', Quarter: 'SP28', Course_Code: 'ANTH 377',
      Instructor_Name: 'Ben Marwick', Instructor_Email: 'bmarwick@uw.edu',
      TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu', Contract_Start_Date: '2028-03-16'
    },
    {
      jdUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=job-description&token=jd1',
      subjectPrefix: '[Interactive Test — Ready to Sign] '
    }
  );
  assert(jdInvite.subject.startsWith('[Interactive Test — Ready to Sign] [TA Allocation]'), 'Instructor JD invite must prepend subjectPrefix');

  const rtSrc = fs.readFileSync(path.join(appDir, 'RoundTripTests.gs'), 'utf8');
  assert(rtSrc.includes("subjectPrefix: '[Interactive Test — Ready to Sign] '"), 'RoundTripTests.gs must pass unmistakable subjectPrefix for interactive row');
});

// ---------------------------------------------------------------------------
// 3. F3: Workbench Editable Assignments Assigned TA cell removes Credential_Strength & Prior TA tags
// ---------------------------------------------------------------------------
test('F3: WorkbenchPage renderTable() removes Credential_Strength and Prior TA tags from Assigned TA cell', () => {
  const wbSrc = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const startIdx = wbSrc.indexOf('function renderTable()');
  const endIdx = wbSrc.indexOf('function renderFillTable()');
  assert(startIdx !== -1 && endIdx > startIdx, 'Must locate renderTable() in WorkbenchPage.html');
  const renderTableBody = wbSrc.slice(startIdx, endIdx);

  assert(!renderTableBody.includes('a.Credential_Strength'), 'renderTable() must not display Credential_Strength tag');
  assert(!renderTableBody.includes('Prior TA: '), 'renderTable() must not display Prior TA quarter tag');
  assert(renderTableBody.includes('studentProfileLink('), 'Assigned TA cell must keep student profile link');
  assert(renderTableBody.includes('MyGrad Transcript →'), 'Assigned TA cell must keep MyGrad Transcript link');
});

// ---------------------------------------------------------------------------
// 4. F4: Workbench Course Fill expanded slot dropdown always offers + Add Extra Slot
// ---------------------------------------------------------------------------
test('F4: WorkbenchPage Course Fill expanded slot selector computes maxSlot and appends + Add Extra Slot', () => {
  const wbSrc = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbSrc.includes('Math.max(1, Number(c.slotsNeeded || 1), ...existingSlotIndexes)'), 'Must compute maxSlot from slotsNeeded and existing Slot_Index values');
  assert(wbSrc.includes("'+ Add Extra Slot #' + (maxSlot + 1) + ' (Open)'"), 'Must append + Add Extra Slot #(maxSlot+1) (Open)');
});

// ---------------------------------------------------------------------------
// 5. F5 & F7: RankingEngine computeWorkbenchAnalytics_ attaches student lists to all buckets
// ---------------------------------------------------------------------------
test('F5 & F7: computeWorkbenchAnalytics_ attaches student arrays ({name, email, funded}) to every summary bucket', () => {
  const apps = [
    {
      Student_Email: 'alice@uw.edu', First_Name: 'Alice', Last_Name: 'Kim',
      Program: 'Sociocultural PhD', Seniority: 'PhD Candidate', Prior_TA_Count: 2,
      Academic_Alert: 'NO', Self_Funded_AU: 'YES', Self_Funded_WI: 'NO', Self_Funded_SP: 'NO', CV_File_ID: 'CV1'
    },
    {
      Student_Email: 'bob@uw.edu', First_Name: 'Bob', Last_Name: 'Lee',
      Program: 'Archaeology PhD', Seniority: 'Obtained UW MA', Prior_TA_Count: 6,
      Academic_Alert: 'YES', Self_Funded_AU: 'NO', Self_Funded_WI: 'NO', Self_Funded_SP: 'NO', CV_File_ID: ''
    }
  ];
  const asgs = [
    {
      Assignment_ID: 'ASG-1', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 204',
      TA_Name: 'Alice Kim', TA_Email: 'alice@uw.edu', Assignment_Status: 'ACCEPTED',
      Guaranteed_Funding_Quarter: 'Yes', Credential_Strength: 'Satisfies', Assignment_Source: 'Guaranteed (Field Match)'
    }
  ];
  const fc = [
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ANTH', displayCode: 'ANTH 204', title: 'Reading Ethnography', normalizedCode: 'ANTH204', tasNeeded: 1 }
  ];
  const an = rnk.computeWorkbenchAnalytics_(apps, asgs, fc, { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, []);

  // Applicant Pool by Program
  assert.strictEqual(an.applicantPoolByProgram.totals.allStudents.length, 2);
  assert.strictEqual(an.applicantPoolByProgram.totals.eligibleStudents.length, 1);
  assert.strictEqual(an.applicantPoolByProgram.totals.ineligibleStudents.length, 1);
  const socioRow = an.applicantPoolByProgram.rows.find(r => r.program === 'Sociocultural PhD');
  assert.strictEqual(socioRow.allStudents[0].name, 'Alice Kim');
  assert.strictEqual(socioRow.allStudents[0].funded, true);

  // Seniority Pool + Seniority Appointed
  const phdPool = an.seniorityPool.rows.find(r => r.seniority === 'PhD Candidate');
  assert.strictEqual(phdPool.students.length, 1);
  const phdApp = an.seniorityAppointed.rows.find(r => r.seniority === 'PhD Candidate');
  assert.strictEqual(phdApp.appointedStudents.length, 1);
  assert.strictEqual(phdApp.appointedStudents[0].email, 'alice@uw.edu');
  assert.strictEqual(phdApp.poolStudents.length, 1);

  // Prior TA Histogram buckets
  const b2 = an.taHistoryDist.buckets.find(b => b.label === '2');
  const b6 = an.taHistoryDist.buckets.find(b => b.label === '6+');
  assert.strictEqual(b2.students[0].name, 'Alice Kim');
  assert.strictEqual(b6.students[0].name, 'Bob Lee');

  // Workload Balance, Match Quality, Course Levels
  assert.strictEqual(an.workloadBalanceStudents[1].length, 1);
  assert.strictEqual(an.workloadBalanceStudents[0].length, 1);
  assert.strictEqual(an.matchQualityStudents.satisfies.length, 1);
  assert.strictEqual(an.byCourseLevel['200-level'].guaranteedStudents.length, 1);
  assert.strictEqual(an.byCourseLevel['200-level'].allStudents.length, 1);
});

// ---------------------------------------------------------------------------
// 6. F9: RankingEngine requestsByPrefixQuarter attaches course lists to cells and totals
// ---------------------------------------------------------------------------
test('F9: computeWorkbenchAnalytics_ attaches course lists to requestsByPrefixQuarter cells and totals', () => {
  const fc = [
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ANTH', displayCode: 'ANTH 204', title: 'Reading Ethnography', normalizedCode: 'ANTH204', tasNeeded: 1 },
    { quarterKey: 'WI', quarterLabel: 'WIN28', prefixKey: 'ARCHY', displayCode: 'ARCHY 105', title: 'World Prehistory', normalizedCode: 'ARCHY105', tasNeeded: 2 }
  ];
  const asgs = [
    { Assignment_ID: 'A1', Quarter: 'AUT27', Course_Code: 'ANTH 204', TA_Email: 'a@uw.edu', Assignment_Status: 'PROPOSED' }
  ];
  const an = rnk.computeWorkbenchAnalytics_([], asgs, fc, { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, []);
  const pq = an.requestsByPrefixQuarter;

  assert.strictEqual(pq.matrix.ANTH.AU.courses.length, 1);
  assert.strictEqual(pq.matrix.ANTH.AU.courses[0].code, 'ANTH 204');
  assert.strictEqual(pq.matrix.ANTH.AU.courses[0].filled, 1);
  assert.strictEqual(pq.matrix.ANTH.AU.courses[0].requested, 1);
  assert.strictEqual(pq.prefixTotals.ARCHY.courses.length, 1);
  assert.strictEqual(pq.quarterTotals.WI.courses[0].code, 'ARCHY 105');
  assert.strictEqual(pq.grandTotal.courses.length, 2);
});

// ---------------------------------------------------------------------------
// 7. F6, F5/F7/F9 UI: WorkbenchPage histogram spacing & multi-line tooltip popovers
// ---------------------------------------------------------------------------
test('F6, F5, F7, F9: WorkbenchPage fixes svgPriorTaHistogram overlap and wires multi-line student/course tooltips', () => {
  const wbSrc = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbSrc.includes('white-space:pre-line') && wbSrc.includes('max-width:340px'), '#svgTooltip must support multi-line lists');
  assert(wbSrc.includes('const padTop = 34;'), 'svgPriorTaHistogram must raise padTop to 34');
  assert(wbSrc.includes('y="12"') && wbSrc.includes('y1="18"'), 'svgPriorTaHistogram header labels at y=12 and dashed rule starting at y1=18');
  assert(wbSrc.includes('Math.max(28, y - 4)'), 'Bar count labels must stay below header labels');
  assert(wbSrc.includes('function formatStudentsTip('), 'WorkbenchPage must define formatStudentsTip');
  assert(wbSrc.includes('function formatCoursesTip('), 'WorkbenchPage must define formatCoursesTip');
  assert(wbSrc.includes('an.workloadBalanceStudents') && wbSrc.includes('an.matchQualityStudents'), 'WorkbenchPage must consume student lists for workload & match quality');
});

// ---------------------------------------------------------------------------
// 8. F8: Clickable student profile links across WorkbenchPage & LaunchPage
// ---------------------------------------------------------------------------
test('F8: Every student name on WorkbenchPage and LaunchPage links directly to ?view=student-profile', () => {
  const wbSrc = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbSrc.includes('function studentProfileLink('), 'WorkbenchPage must define studentProfileLink');
  const wbCalls = (wbSrc.match(/studentProfileLink\(/g) || []).length;
  assert(wbCalls >= 7, 'WorkbenchPage must use studentProfileLink across all 6 student views plus definition');

  const launchSrc = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchSrc.includes('function studentProfileLink('), 'LaunchPage must define studentProfileLink');
  const launchCalls = (launchSrc.match(/studentProfileLink\(/g) || []).length;
  assert(launchCalls >= 3, 'LaunchPage must use studentProfileLink in Incoming Students and Funding Verification Queue');
});

// ---------------------------------------------------------------------------
// 9. F10: Job Description enforces all 4 required fields server- and client-side
// ---------------------------------------------------------------------------
test('F10: JobDescriptionService and JobDescriptionPage enforce all 4 required fields including meetingCadence', () => {
  const missingCadence = jd.validateJobDescriptionDraft_({
    selectedDuties: [cfg.DUTY_LIST_[0]],
    weeklyHours: 20,
    meetingCadence: '   ',
    expectationsText: 'Attend lectures and grade promptly.',
    feedbackPlanText: 'Written check-in at Week 5.'
  });
  assert(missingCadence && /meeting schedule/i.test(missingCadence), 'Blank meetingCadence must be rejected');

  const explicitRequire = jd.validateJobDescriptionDraft_({
    selectedDuties: [cfg.DUTY_LIST_[0]],
    weeklyHours: 20,
    requireMeetingCadence: true,
    expectationsText: 'Attend lectures.',
    feedbackPlanText: 'Week 5 check-in.'
  });
  assert(explicitRequire && /meeting schedule/i.test(explicitRequire), 'requireMeetingCadence must reject missing meetingCadence');

  const valid = jd.validateJobDescriptionDraft_({
    selectedDuties: [cfg.DUTY_LIST_[0]],
    weeklyHours: 20,
    meetingCadence: 'Mondays 11am',
    expectationsText: 'Attend lectures.',
    feedbackPlanText: 'Week 5 check-in.'
  });
  assert.strictEqual(valid, null, 'Complete 4-field draft must pass validation');

  const jdHtml = fs.readFileSync(path.join(appDir, 'JobDescriptionPage.html'), 'utf8');
  assert(jdHtml.includes('id="weeklyHours"') && jdHtml.includes('id="meetingCadence"') && jdHtml.includes('id="expectations"') && jdHtml.includes('id="feedbackPlan"'));
  const reqCount = (jdHtml.match(/<span class="req">\*<\/span>/g) || []).length;
  assert(reqCount >= 5, 'Duties + all 4 fields must display red * required indicators');
  assert(jdHtml.includes('id="jdErr"') && jdHtml.includes("if (!meetingCadence) errs.push("), 'JobDescriptionPage must validate meetingCadence client-side');
});

// ---------------------------------------------------------------------------
// 10. F11: Launch Lifecycle stage tooltips & neutral Status Detail styling
// ---------------------------------------------------------------------------
test('F11: LaunchService provides explanatory tooltips on all 7 stages and LaunchPage renders hover tooltips without red Status Detail fills', () => {
  const metrics = lnc.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v1.0' }
  });
  assert.strictEqual(metrics.stages.length, 7);
  metrics.stages.forEach(st => {
    assert(typeof st.tooltip === 'string' && st.tooltip.length >= 40, 'Stage ' + st.key + ' must include explanatory tooltip');
  });

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('id="launchTooltip"'), 'LaunchPage must include #launchTooltip floating popover');
  assert(launchHtml.includes('class="stage-tip"') && launchHtml.includes('data-tip="'), 'Lifecycle Step cells must carry stage-tip + data-tip');
  const stageBodyStart = launchHtml.indexOf("document.getElementById('tufteStageBody').innerHTML");
  const stageBodyEnd = launchHtml.indexOf('// Tight single-row 3-quarter TA fill strip');
  const stageRenderChunk = launchHtml.slice(stageBodyStart, stageBodyEnd);
  assert(!stageRenderChunk.includes('cf-alert'), 'End-to-End Workflow Status detail column must not apply red cf-alert fill');
});

// ---------------------------------------------------------------------------
// 11. F12: Open Eligibility (No ASE Criteria) for unmapped forecast courses
// ---------------------------------------------------------------------------
test('F12: findUnlistedForecastCourseKeys_ and buildStructuredEligibilityMap_ grant Open Eligibility (No ASE Criteria)', () => {
  const forecast = [
    { displayCode: 'ANTH 213', normalizedCode: 'ANTH213', tasNeeded: 1 },
    { displayCode: 'ANTH 399', normalizedCode: 'ANTH399', tasNeeded: 1 },
    { displayCode: 'ARCHY 235', normalizedCode: 'ARCHY235', tasNeeded: 1 }
  ];
  const mapRows = [
    { Criterion_ID: 'CRIT-ANTH-03A', Course_Code: 'ANTH 213', Strength: 'SATISFIES' },
    { Criterion_ID: 'CRIT-RETIRED', Course_Code: 'ANTH 399', Strength: 'SATISFIES' },
    { Criterion_ID: 'CRIT-ARCHY-09', Course_Code: 'ARCHY 235/535', Strength: 'SATISFIES' }
  ];
  const catalogRows = [
    { Criterion_ID: 'CRIT-ANTH-03A', Active: 'TRUE' },
    { Criterion_ID: 'CRIT-RETIRED', Active: 'FALSE' },
    { Criterion_ID: 'CRIT-ARCHY-09', Active: 'TRUE' }
  ];

  const unlisted = rnk.findUnlistedForecastCourseKeys_(forecast, mapRows, catalogRows);
  assert.deepStrictEqual(unlisted, ['ANTH399'], 'Only ANTH 399 (mapped only to inactive criterion) should be unlisted');

  const eligMap = rnk.buildStructuredEligibilityMap_(['CRIT-ANTH-03A'], mapRows, [], unlisted);
  assert.strictEqual(eligMap.ANTH213.strength, cfg.CONFIG.CREDENTIAL_STRENGTH.SATISFIES);
  assert.strictEqual(eligMap.ANTH399.strength, cfg.CONFIG.CREDENTIAL_STRENGTH.NONE);
  assert.strictEqual(eligMap.ANTH399.strengthLabel, 'Open Eligibility (No ASE Criteria)');
  assert.strictEqual(eligMap.ANTH399.reasons[0], 'No ASE Document criteria specified: open to any eligible student');

  const saSrc = fs.readFileSync(path.join(appDir, 'SheetAdmin.gs'), 'utf8');
  assert(saSrc.includes('findUnlistedForecastCourseKeys_('), 'SheetAdmin must compute unlistedKeys via findUnlistedForecastCourseKeys_');
});

// ---------------------------------------------------------------------------
// 12. F13: Published ASE Document (or Cycle_Snapshots row) marks Stage 2 completed & advances to Step 3
// ---------------------------------------------------------------------------
test('F13: Publishing ASE Doc (via Published_Version or Cycle_Snapshots) marks Stage 2 completed even with open-eligibility forecast courses', () => {
  // Case A: Published via Cycle_Snapshots even when Cycles.Published_Version is still v0.0
  const metrics = lnc.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v0.0' },
    cycleSnapshots: [{ Cycle_ID: '2027-28', Version_Label: 'v1.0' }],
    courses: [{ Course_Code: 'ANTH 213', Active: 'TRUE', Summer_Only: 'FALSE' }],
    forecastCoverage: { checkedForecastCourses: 5, missingCourses: [{ course: 'ANTH 399' }], missingCriteria: [], allCovered: false },
    applications: []
  });

  const stage2 = metrics.stages[1];
  assert.strictEqual(stage2.key, 'forecastCoverage');
  assert.strictEqual(stage2.isPublished, true);
  assert.strictEqual(stage2.alert, false, 'Published cycle must not raise Stage 2 alert for open-eligibility courses');
  assert(stage2.detail.includes('Published v1.0'), 'Stage 2 detail must show Published version');
  assert(stage2.detail.includes('open-eligibility course(s) without ASE criteria'));

  const lc = lnc.computeLifecycleStageState_(metrics.stages, { Cycle_ID: '2027-28', Published_Version: 'v0.0' }, '2027-04-01', [{ Cycle_ID: '2027-28', Version_Label: 'v1.0' }]);
  assert.strictEqual(lc.stages[0].state, 'completed');
  assert.strictEqual(lc.stages[1].state, 'completed');
  assert.strictEqual(lc.stages[2].state, 'current', 'Current stage must advance to Step 3 (applicationsAndFunding)');
  assert.strictEqual(lc.currentStage.key, 'applicationsAndFunding');
});

// ---------------------------------------------------------------------------
// 13. F14: LaunchPage moves Auto-Fill Instructors out of header into collapsed Step 0 accordion
// ---------------------------------------------------------------------------
test('F14: LaunchPage header keeps only Refresh Status and moves Auto-Fill Instructors into 5th Step 0 accordion', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const hdrMatch = html.match(/<header>([\s\S]*?)<\/header>/i);
  assert(hdrMatch, 'Must find <header> in LaunchPage.html');
  assert(!hdrMatch[1].includes('Auto-Fill Instructors'), 'Header must NOT contain Auto-Fill Instructors button');
  assert(!hdrMatch[1].includes('autoFillInstrBtn'), 'Header must NOT contain #autoFillInstrBtn');
  assert(hdrMatch[1].includes('Refresh Status'), 'Header must keep Refresh Status button');

  const accMatches = html.match(/<details class="acc">/g) || [];
  assert.strictEqual(accMatches.length, 5, 'Step 0 section must contain all 5 collapsed <details class="acc"> accordions');
  assert(html.includes('Data Sync: Auto-Fill Instructors &amp; Emails'));
  assert(html.includes('id="autoFillInstrBtn"'));
});

// ---------------------------------------------------------------------------
// 14. Cross-Module JD Invite Wiring (WorkbenchPage <-> JobDescriptionService)
// ---------------------------------------------------------------------------
test('F-WIRE-1: WorkbenchPage JD Invite button matches JobDescriptionService.sendInstructorJobDescriptionInvite', () => {
  const wbSrc = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const jdSrc = fs.readFileSync(path.join(appDir, 'JobDescriptionService.gs'), 'utf8');
  assert(wbSrc.includes('sendInstructorJobDescriptionInvite(id)'), 'WorkbenchPage must call sendInstructorJobDescriptionInvite');
  assert(/function sendInstructorJobDescriptionInvite\s*\(/.test(jdSrc), 'JobDescriptionService must define sendInstructorJobDescriptionInvite');
});

// ---------------------------------------------------------------------------
// 15. Visual Palette, Pill CSS, and HtmlService Template Guard
// ---------------------------------------------------------------------------
test('F-GUARD-1: All 10 web HTML pages keep Husky #4B2E83/#85754D, zero 999px pills, and zero <?= JSON.stringify ?>', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 10);
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(/#4B2E83/i.test(src), f + ' missing Husky purple #4B2E83');
    assert(/#85754D/i.test(src), f + ' missing Husky gold #85754D');
    assert(!src.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify(...) ?>');
    const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
    assert(!/border-radius\s*:\s*999px/i.test(noComments), f + ' must not use 999px pill CSS');
  });
});

// ---------------------------------------------------------------------------
// 16. Full vm.Script Compilation Guard across all .gs, bookmarklet, and 10 HTML <script> blocks
// ---------------------------------------------------------------------------
test('F-GUARD-2: All .gs files, bookmarklet-mygrad-table-audit.js, and all 10 HTML <script> blocks compile cleanly', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert(gsFiles.length >= 21, 'Expected at least 21 .gs files');
  gsFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    new vm.Script(src, { filename: f });
  });

  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  new vm.Script(bkSrc, { filename: 'bookmarklet-mygrad-table-audit.js' });

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 10);
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    const scripts = [...src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
    assert(scripts.length >= 1, f + ' must contain at least one <script> block');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + ':script#' + (idx + 1) });
    });
  });
});

console.log('\nALL ' + passed + ' WAVE F TESTS PASSED.');
