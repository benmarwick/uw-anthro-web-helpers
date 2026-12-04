'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Load Apps Script modules into shared global context (mirroring V8 Apps Script runtime)
const cfg = require('../Config.gs');
global.CONFIG = cfg.CONFIG;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;

const ver = require('../Versioning.gs');
const ase = require('../AseDocService.gs');
const fac = require('../FacultyUpdateService.gs');
const fnd = require('../FundingParser.gs');
global.effectiveFundedFlags_ = fnd.effectiveFundedFlags_;
global.computeGuaranteedFundingCoverage_ = fnd.computeGuaranteedFundingCoverage_;

const evp = require('../EvalParser.gs');
const rnk = require('../RankingEngine.gs');
const eml = require('../EmailRenderer.gs');
global.escapeEmailHtml_ = eml.escapeEmailHtml_;
global.formatProfessorName_ = eml.formatProfessorName_;
global.et_ = eml.et_;
global.eb_ = eml.eb_;
global.el_ = eml.el_;
global.epara_ = eml.epara_;
global.senderDisplayName_ = eml.senderDisplayName_;
global.renderTaAllocEmail_ = eml.renderTaAllocEmail_;
const mlr = require('../AssignmentMailer.gs');
const jds = require('../JobDescriptionService.gs');
const brg = require('../EvaluationBridge.gs');
const phm = require('../PriorHistoryMatcher.gs');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running TA Allocation & ASE Policy Critical Functionality Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. Config & Parity with ta-evaluation-workflow/Config.gs
// ---------------------------------------------------------------------------
test('Config: 18 tab schemas match CONFIG.TABS 1-to-1', () => {
  assert.deepStrictEqual(Object.values(cfg.CONFIG.TABS).sort(), Object.keys(cfg.SHEET_SCHEMAS_).sort());
});

test('Config: 30-item DUTY_LIST_ matches ta-evaluation-workflow/Config.gs verbatim', () => {
  const evalCfgSrc = fs.readFileSync(path.resolve(__dirname, '../../../ta-evaluation-workflow/Config.gs'), 'utf8');
  const m = evalCfgSrc.match(/const DUTY_LIST_\s*=\s*(\[[\s\S]*?\]);/);
  assert(m, 'Could not find DUTY_LIST_ in ta-evaluation-workflow/Config.gs');
  const evalDuties = eval(m[1]);
  assert.deepStrictEqual(cfg.DUTY_LIST_, evalDuties);
});

// ---------------------------------------------------------------------------
// 2. Phase 1: Seed Catalog, Sorting & ASE Version Control
// ---------------------------------------------------------------------------
const seed = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../data/seed_2027_28_bundle.json'), 'utf8'));

test('Phase 1: All 40 Part II courses and 45 standardized criteria sort numerically per subfield', () => {
  assert.strictEqual(seed.courses.length, 40);
  const grouped = ase.buildCriteriaBySubfield_(seed.criteria_catalog, seed.course_criteria_map);
  assert.strictEqual(grouped.ANTH.length, 13);
  assert.strictEqual(grouped.ARCHY.length, 17);
  assert.strictEqual(grouped['BIO A'].length, 15);
  ['ANTH', 'ARCHY', 'BIO A'].forEach(sub => {
    let prev = 0;
    grouped[sub].forEach(item => {
      assert(item.lowestCourseNum >= prev, `${sub} out of order at ${item.criterionId}`);
      prev = item.lowestCourseNum;
    });
  });
});

test('Phase 1: Versioning computes exact field diffs and ignores metadata fields', () => {
  const diffs = ver.computeFieldDiff_(
    { Course_Code: 'BIO A 201', Title: 'Old', Updated_At: '2026-01-01', _rowNumber: 5 },
    { Course_Code: 'BIO A 201', Title: 'Principles of Biological Anthropology', Updated_At: '2026-12-03', _rowNumber: 5 }
  );
  assert.strictEqual(diffs.length, 1);
  assert.strictEqual(diffs[0].field, 'Title');
  assert.strictEqual(ver.formatDiffSummary_(diffs), 'Title updated');
});

// ---------------------------------------------------------------------------
// 3. Phase 2: Faculty Update Validation & Curriculum Forecast Coverage
// ---------------------------------------------------------------------------
test('Phase 2: Faculty request validation enforces course format and edit rationale', () => {
  assert.strictEqual(fac.validateFacultyRequestPayload_({ requestType: 'CONFIRM_NO_CHANGE', courseCode: 'ANTH 213' }), null);
  assert(fac.validateFacultyRequestPayload_({ requestType: 'EDIT_COURSE', courseCode: 'ANTH 213', changeRationale: '' }) !== null);
  assert(fac.validateFacultyRequestPayload_({ requestType: 'NEW_COURSE', courseCode: 'SOC 101', proposedTitle: 'X', proposedEligibility: 'Y' }) !== null);
  assert.strictEqual(fac.validateFacultyRequestPayload_({ requestType: 'NEW_COURSE', courseCode: 'BIO A 344/544', proposedTitle: 'Biomechanics', proposedEligibility: 'Theory' }), null);
});

test('Phase 2: Forecast coverage check catches missing courses/criteria and excludes Summer-only', () => {
  const forecast = [
    { Quarter: 'AU', Prefix: 'ANTH', 'Course #': '213', '# TAs': 2 },
    { Quarter: 'WI', Prefix: 'ARCHY', 'Course #': '235', '# TAs': 1 }, // covered by ARCHY 235/535
    { Quarter: 'SP', Prefix: 'ANTH', 'Course #': '399', '# TAs': 1 },  // missing from Part II!
    { Quarter: 'SU', Prefix: 'ANTH', 'Course #': '499', '# TAs': 1 }   // Summer-only ignored!
  ];
  const cov = fac.checkForecastCoverage_(seed.courses, seed.course_criteria_map, forecast);
  assert.strictEqual(cov.allCovered, false);
  assert.strictEqual(cov.missingCourses.length, 1);
  assert.strictEqual(cov.missingCourses[0].course, 'ANTH 399');
  assert.strictEqual(cov.missingCriteria.length, 0);
});

// ---------------------------------------------------------------------------
// 4. Phase 3: Funding Offer Letter OCR Parser & Hard Coverage Guardrails
// ---------------------------------------------------------------------------
test('Phase 3: Funding letter parser AUTO_MATCHES 3-quarter and multi-year guarantees', () => {
  const letter1 = 'We are pleased to offer you guaranteed funding as a Teaching Assistant for the 2027-28 academic year (three quarters: Autumn, Winter, and Spring).';
  const r1 = fnd.parseFundingOfferText_(letter1, '2027-28', { AU: true, WI: true, SP: true });
  assert.strictEqual(r1.status, 'AUTO_MATCHED');
  assert.deepStrictEqual(r1.parsedQuarters, { AU: true, WI: true, SP: true });

  const letter2 = 'Your recruitment package includes guaranteed ASE support from 2025 through 2029 for Autumn and Winter quarters.';
  const r2 = fnd.parseFundingOfferText_(letter2, '2027-28', { AU: true, WI: true, SP: false });
  assert.strictEqual(r2.status, 'AUTO_MATCHED');
  assert.strictEqual(r2.yearMatched, true);
});

test('Phase 3: Funding letter parser flags MISMATCH and NEEDS_REVIEW cleanly', () => {
  const letter = 'Guaranteed Teaching Assistant support is provided for Autumn 2027 and Winter 2028 only.';
  const r1 = fnd.parseFundingOfferText_(letter, '2027-28', { AU: true, WI: true, SP: true });
  assert.strictEqual(r1.status, 'MISMATCH');

  const r2 = fnd.parseFundingOfferText_('', '2027-28', { AU: true, WI: false, SP: false });
  assert.strictEqual(r2.status, 'NEEDS_REVIEW');
});

test('Phase 3: Hard Guaranteed-Funding Guardrail catches uncovered, declined, and double-booked quarters', () => {
  const cycle = { Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' };
  const apps = [
    { Student_Email: 'zdena@uw.edu', First_Name: 'Zdena', Last_Name: 'K', Program: 'Sociocultural PhD', Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'YES', Verified_Funded_WI: 'YES', Verified_Funded_SP: 'YES' },
    { Student_Email: 'alex@uw.edu', First_Name: 'Alex', Last_Name: 'M', Program: 'Archaeology PhD', Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'YES', Verified_Funded_WI: 'NO', Verified_Funded_SP: 'NO', Funding_Exception_Note: 'External RA in AU27' }
  ];
  const assignments = [
    { TA_Email: 'zdena@uw.edu', Quarter: 'AUT27', Course_Code: 'ANTH 213', Assignment_Status: 'ACCEPTED' },
    { TA_Email: 'zdena@uw.edu', Quarter: 'AUT27', Course_Code: 'ANTH 305', Assignment_Status: 'PROPOSED' }, // double-booked!
    { TA_Email: 'zdena@uw.edu', Quarter: 'WIN28', Course_Code: 'ANTH 377', Assignment_Status: 'DECLINED' }  // declined, needs replacement!
    // SPR28 completely unassigned!
  ];
  const cov = fnd.computeGuaranteedFundingCoverage_(apps, assignments, cycle);
  assert.strictEqual(cov.allCovered, false);
  assert.strictEqual(cov.totalObligations, 4); // Zdena AU/WI/SP + Alex AU
  assert.strictEqual(cov.uncoveredCount, 2);   // Zdena WI (DECLINED) + Zdena SP (UNASSIGNED)
  assert.strictEqual(cov.doubleBookedCount, 1); // Zdena AU
  const wiItem = cov.uncoveredItems.find(x => x.quarterKey === 'WI');
  assert.strictEqual(wiItem.state, 'DECLINED_NEEDS_REPLACEMENT');
  const alexItem = cov.obligations.find(x => x.studentEmail === 'alex@uw.edu');
  assert.strictEqual(alexItem.state, 'EXEMPT');
});

// ---------------------------------------------------------------------------
// 5. Phase 3: OEA PDF ACM Extractor & Structured Eligibility Ranking Engine
// ---------------------------------------------------------------------------
test('Phase 3: OEA PDF parser computes exact 2-decimal mean ACM across terms', () => {
  const sampleOcr = 'Term: AUT2025\nOverall Summative Rating 4.5 4.7 (0=lowest; 5=highest)\nTerm: WIN2026\nOverall Summative Rating 4.2 4.3 (0=lowest; 5=highest)';
  const evals = evp.extractOeaAcmScores_(sampleOcr);
  assert.strictEqual(evals.length, 2);
  const sum = evp.summarizeOeaScores_(evals);
  assert.strictEqual(sum.meanAcm, 4.5);
});

test('Phase 3: Structured eligibility separates SATISFIES from RELEVANT on combined criteria (fixing legacy regex bug)', () => {
  const eligMap = rnk.buildStructuredEligibilityMap_(['CRIT-ANTH-03A'], seed.course_criteria_map, ['ANTH 377'], []);
  assert.strictEqual(eligMap.ANTH213.strength, 2);
  assert.strictEqual(eligMap.ANTH213.strengthLabel, 'Satisfies');
  assert.strictEqual(eligMap.ANTH311.strength, 1);
  assert.strictEqual(eligMap.ANTH311.strengthLabel, 'Relevant To');
  assert.strictEqual(eligMap.ANTH377.strength, 2);
  assert.strictEqual(eligMap.ANTH377.strengthLabel, 'Prior TA History');
});

test('Phase 3: Ranking engine enforces Dept > Credential > C.2-C.5 > D.1-D.4 and Pass 1B Displacement', () => {
  const forecast = [
    { quarterKey: 'AU', quarterLabel: 'AU 2027', prefixKey: 'ANTH', displayCode: 'ANTH 213', normalizedCode: 'ANTH213', tasNeeded: 1 }
  ];
  const makeApp = (overrides) => Object.assign({
    name: 'S', email: 's@uw.edu', emailLower: 's@uw.edu', program: 'Sociocultural PhD',
    isEligible: true, guaranteedFunding: { AU: false, WI: false, SP: false },
    available: { AU: true, WI: true, SP: true }, taCount: 2, seniorityScore: 2,
    seniorityText: 'Obtained UW MA', isReady: true, acmScore: 4.5,
    cvSubmitted: true, transcriptSubmitted: true, timestampMs: 1000,
    eligibilityMap: { ANTH213: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ANTH-03A'] } }
  }, overrides);

  // External UW student vs. Anthro student (Anthro wins even if external has higher ACM)
  const ext = makeApp({ name: 'External', email: 'ext@uw.edu', emailLower: 'ext@uw.edu', program: 'History PhD', acmScore: 5.0 });
  const anth = makeApp({ name: 'Anthro', email: 'anth@uw.edu', emailLower: 'anth@uw.edu', program: 'Sociocultural PhD', acmScore: 4.0 });
  assert(rnk.compareApplicantsForCourse_(anth, ext, 'ANTH213', 'AU') < 0, 'Anthropology student must outrank external student');

  // Funded student ranks ahead of non-funded student in ANTH 213
  const funded = makeApp({ name: 'Funded', email: 'f@uw.edu', emailLower: 'f@uw.edu', guaranteedFunding: { AU: true, WI: false, SP: false } });
  const open = makeApp({ name: 'Open', email: 'o@uw.edu', emailLower: 'o@uw.edu', seniorityScore: 3, acmScore: 5.0 });
  const res = rnk.runAllocationAlgorithm_([open, funded, ext], forecast);
  assert.strictEqual(res.proposedAssignments.length, 1);
  assert.strictEqual(res.proposedAssignments[0].TA_Email, 'f@uw.edu');
  assert.strictEqual(res.proposedAssignments[0].Assignment_Source, 'Guaranteed (Field Match)');
});

test('Phase 3: Live Workbench Analytics computes funnel, workload balance, first-time TAs, and fill gaps', () => {
  const apps = [
    { Student_Email: 'a@uw.edu', First_Name: 'A', Last_Name: 'One', Program: 'Sociocultural PhD', Prior_TA_Count: 0, Self_Funded_AU: 'YES' },
    { Student_Email: 'b@uw.edu', First_Name: 'B', Last_Name: 'Two', Program: 'Archaeology PhD', Prior_TA_Count: 3 }
  ];
  const asgs = [
    { Quarter: 'AUT27', Course_Code: 'ANTH 213', TA_Email: 'a@uw.edu', Guaranteed_Funding_Quarter: 'Yes', Credential_Strength: 'Satisfies', Assignment_Source: 'Guaranteed (Field Match)', Assignment_Status: 'ACCEPTED' }
  ];
  const fc = [
    { quarterLabel: 'AUT27', displayCode: 'ANTH 213', tasNeeded: 2 }
  ];
  const an = rnk.computeWorkbenchAnalytics_(apps, asgs, fc, { Quarter_AU: 'AUT27' });
  assert.strictEqual(an.funnel.ACCEPTED, 1);
  assert.strictEqual(an.firstTimeTAs.length, 1);
  assert.strictEqual(an.workloadBalance[1], 1);
  assert.strictEqual(an.workloadBalance[0], 1);
  assert.strictEqual(an.courseFill[0].gap, 1);
});

// ---------------------------------------------------------------------------
// 6. Phase 4: Emails, Job Description Form, Eval Bridge & Unified Student View
// ---------------------------------------------------------------------------
test('Phase 4: Assignment email matches Ben\'s Initial & Change templates with auto-timesheet & tokenized links', () => {
  const asg = {
    Quarter: 'WI27',
    Course_Code: 'ANTH 377',
    Meeting_Schedule: 'TTh 330-520, no sections',
    Instructor_Name: 'Prof James Pfeiffer',
    Instructor_Email: 'jp@uw.edu',
    TA_Name: 'Zdena Koval',
    TA_Email: 'zdena@uw.edu',
    Contract_Start_Date: '16 Dec 26'
  };
  const email = mlr.composeAssignmentEmail_(asg, {
    isChange: true,
    timesheetUrl: 'https://docs.google.com/spreadsheets/d/PRIVATE_COPY/edit',
    offerUrl: 'https://script.google.com/exec?view=offer&token=TOK1',
    jobDescUrl: 'https://script.google.com/exec?view=job-description&token=TOK2'
  });
  assert.strictEqual(email.templateCode, 'TA-2');
  assert.strictEqual(email.cc, 'jp@uw.edu');
  assert(email.senderName.includes('Ben Marwick') && email.senderName.includes('Graduate Program Coordinator'), 'Sender display name must name Ben Marwick and Graduate Program Coordinator');
  assert.strictEqual(email.replyTo, 'bmarwick@uw.edu');
  assert(email.body.includes('Dear Zdena, (cc Prof. Pfeiffer as instructor)'));
  assert(email.body.includes('change to your TA assignment for WI27'));
  assert(email.body.includes('ANTH 377 (TTh 330-520, no sections, the instructor is Prof. Pfeiffer)'));
  assert(email.body.includes('16 Dec 26'));
  assert(email.body.includes('PRIVATE_COPY'));
  assert(email.body.includes('view=offer&token=TOK1'));
  assert(email.body.includes('view=job-description&token=TOK2'));
  assert(email.body.includes('agp-advisor@uw.edu'));
  assert(email.body.includes('anthinfo@uw.edu'));
  assert(email.body.includes('Winter 2027'));
  assert(email.body.includes('https://hr.uw.edu/labor/unions/uaw/contract'));
  assert(email.body.includes('Privacy Policy <' + cfg.CONFIG.PRIVACY_POLICY_URL + '>'));
  assert(email.htmlBody.includes('#8A5A00'), 'HTML email must use warm-ochre accent');
  assert(email.htmlBody.includes('Ben Marwick') && email.htmlBody.includes('Graduate Program Coordinator'), 'HTML email sign-off/footer must identify Graduate Program Coordinator');
  assert(email.htmlBody.includes(cfg.CONFIG.PRIVACY_POLICY_URL), 'HTML footer must link to Privacy Policy');
  assert(!email.htmlBody.includes('<table'), 'Wave H1: HTML email must contain zero tables');
});

test('Phase 4: 30-item Job Description validator rejects incomplete forms and accepts valid drafts', () => {
  assert(jds.validateJobDescriptionDraft_({ selectedDuties: [], weeklyHours: 20, expectationsText: 'x', feedbackPlanText: 'y' }) !== null);
  assert(jds.validateJobDescriptionDraft_({ selectedDuties: ['Attend lectures'], weeklyHours: 0, expectationsText: 'x', feedbackPlanText: 'y' }) !== null);
  assert.strictEqual(jds.validateJobDescriptionDraft_({
    selectedDuties: ['Attend lectures', 'Hold regular office hours'],
    weeklyHours: 20,
    expectationsText: 'Weekly grading within 7 days.',
    feedbackPlanText: 'Mid-quarter written check-in.'
  }), null);
});

test('Phase 4: TA Evaluation Bridge term normalization & Unified Student Profile (TA Eval + OEA only)', () => {
  assert.strictEqual(brg.normalizeTermForEval_('AUT27'), 'Autumn 2027');
  assert.strictEqual(brg.normalizeTermForEval_('WI 28'), 'Winter 2028');
  assert.strictEqual(brg.normalizeTermForEval_('SP28'), 'Spring 2028');

  const profile = brg.aggregateStudentProfile_('zdena@uw.edu', {
    applications: [{ Student_Email: 'zdena@uw.edu', First_Name: 'Zdena', Last_Name: 'K', Program: 'Sociocultural PhD', OEA_Mean_ACM: 4.8, Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_WI: 'YES' }],
    offers: [
      { Student_Email: 'zdena@uw.edu', Quarter: 'AUT27', Course_Code: 'ANTH 213', Response_Status: 'DECLINED' },
      { Student_Email: 'zdena@uw.edu', Quarter: 'WIN28', Course_Code: 'ANTH 377', Response_Status: 'ACCEPTED' }
    ],
    assignments: [{ TA_Email: 'zdena@uw.edu', Quarter: 'WIN28', Course_Code: 'ANTH 377' }],
    priorHistory: [{ Student_Email: 'zdena@uw.edu', Quarter: 'AUT2025', Course_Code: 'ANTH 203' }],
    taEvaluations: [{ TA_Email: 'zdena@uw.edu', Evaluation_ID: 'EVAL-1001', Term: 'Autumn 2025', Course_Code: 'ANTH 203', Status: 'COMPLETED', _timesheetUploaded: true, Final_PDF_Link: 'https://drive.google.com/file/d/PDF1' }]
  });
  assert.strictEqual(profile.offerStats.made, 2);
  assert.strictEqual(profile.offerStats.accepted, 1);
  assert.strictEqual(profile.offerStats.declined, 1);
  assert.strictEqual(profile.oeaMeanAcm, 4.8);
  assert.strictEqual(profile.taEvaluations.length, 1);
  assert.strictEqual(profile.taEvaluations[0].timesheetUploaded, true);
  assert.strictEqual(profile.courseFeedback, undefined, 'Graduate Review course feedback must not be included');
});

test('Option B: In-Apps-Script PriorHistoryMatcher handles accents, preferred names, multi-part surnames, initials & typos', () => {
  const profiles = [
    phm.buildStudentMatchProfile_({ Email: 'jgarcia@uw.edu', Name: 'María Elena García-López', Preferred_First: 'Maria', Program: 'Sociocultural PhD', Subfield: 'ANTH' }),
    phm.buildStudentMatchProfile_({ Email: 'bvander@uw.edu', Name: 'Benjamin  van der Berg', Preferred_First: 'Ben', Program: 'Archaeology PhD', Subfield: 'ARCHY' }),
    phm.buildStudentMatchProfile_({ Email: 'zkoval@uw.edu', Name: 'Zdena A. Koval', Preferred_First: '', Program: 'Biological Anthropology PhD', Subfield: 'BIO A' })
  ];
  assert.strictEqual(phm.matchTimeScheduleNameToStudent_('Garcia-Lopez, Maria', profiles).student.email, 'jgarcia@uw.edu');
  assert.strictEqual(phm.matchTimeScheduleNameToStudent_('GARCIA, MARIA E.', profiles).student.email, 'jgarcia@uw.edu');
  assert.strictEqual(phm.matchTimeScheduleNameToStudent_('van der Berg, Ben', profiles).student.email, 'bvander@uw.edu');
  assert.strictEqual(phm.matchTimeScheduleNameToStudent_('Koval, Z.', profiles).student.email, 'zkoval@uw.edu');
  const typo = phm.matchTimeScheduleNameToStudent_('Kovall, Zdena', profiles);
  assert.strictEqual(typo.student.email, 'zkoval@uw.edu');
  assert.strictEqual(typo.confidence, 'FUZZY_REVIEW');
});

test('Deployment URL guard: canonical APP_URL uses /a/macros/uw.edu/s/ and no mailer calls ScriptApp.getService().getUrl()', () => {
  assert(cfg.CONFIG.APP_URL.startsWith('https://script.google.com/a/macros/uw.edu/s/'), 'APP_URL must use /a/macros/uw.edu/s/');
  assert(cfg.CONFIG.APP_URL.endsWith('/exec'), 'APP_URL must end with /exec');
  ['AssignmentMailer.gs', 'JobDescriptionService.gs'].forEach(f => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
    assert(!src.includes('ScriptApp.getService().getUrl'), f + ' must use getAppUrl_() instead of ScriptApp.getService().getUrl()');
  });
});

test('HtmlService template guard: no HTML file double-quotes values via <?= JSON.stringify(...) ?>', () => {
  const appDir = path.resolve(__dirname, '..');
  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/<\?=\s*JSON\.stringify\s*\(/.test(src), f + ' must pass server values via HTML data-* attributes instead of <?= JSON.stringify(...) ?>');
  });
});

console.log(`\nALL ${passed} CRITICAL WORKFLOW TESTS PASSED.`);
