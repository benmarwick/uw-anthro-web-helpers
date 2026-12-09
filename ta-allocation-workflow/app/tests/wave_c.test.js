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
global.extractDriveIdsFromUrlCell_ = fnd.extractDriveIdsFromUrlCell_;

const rnk = require('../RankingEngine.gs');
global.normCodeKey_ = rnk.normCodeKey_;
global.normalizeQuarterKey_ = rnk.normalizeQuarterKey_;
global.courseQuarterMatchKey_ = rnk.courseQuarterMatchKey_;

const eml = require('../EmailRenderer.gs');
global.escapeEmailHtml_ = eml.escapeEmailHtml_;
global.formatProfessorName_ = eml.formatProfessorName_;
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

const stu = require('../StudentAppService.gs');
const dry = require('../LegacyDryRunImporter.gs');

const seedPath = path.resolve(__dirname, '../../data/seed_2027_28_bundle.json');
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running Wave C (Live Round Trip Test Questions Q1-Q7) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. Shared Wave C Schema & Safe-Mode Contract
// ---------------------------------------------------------------------------
test('Contract: Config.gs adds SAFE_MODE_EMAIL_ONLY, Offers_History.Decline_Reason, and isSafeModeActive_()', () => {
  assert.strictEqual(cfg.CONFIG.SAFE_MODE_EMAIL_ONLY, 'FALSE');
  assert(cfg.SHEET_SCHEMAS_.Offers_History.includes('Decline_Reason'));

  const liveSettings = { SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2027-28' };
  assert.strictEqual(cfg.isSafeModeActive_(liveSettings, { Cycle_ID: '2027-28', Status: 'ACTIVE' }), false);
  assert.strictEqual(cfg.isSafeModeActive_({ SAFE_MODE_EMAIL_ONLY: 'TRUE', ACTIVE_CYCLE_ID: '2027-28' }, { Cycle_ID: '2027-28', Status: 'ACTIVE' }), true);
  assert.strictEqual(cfg.isSafeModeActive_(liveSettings, { Cycle_ID: '2026-27-TEST', Status: 'DRY_RUN' }), true);
  assert.strictEqual(cfg.isSafeModeActive_(liveSettings, '2026-27-DRYRUN'), true);
});

// ---------------------------------------------------------------------------
// 2-5. Q1: Allocation_Summary Analytics in RankingEngine.gs
// ---------------------------------------------------------------------------
const sampleApps = [
  { Student_Email: 'a@uw.edu', First_Name: 'Alice', Last_Name: 'One', Program: 'Sociocultural PhD', Seniority: 'PhD Candidate', Prior_TA_Count: 0, Academic_Alert: 'NO', Self_Funded_AU: 'YES', Self_Funded_WI: 'YES', CV_File_ID: 'CV1', Transcript_File_ID: 'TR1' },
  { Student_Email: 'b@uw.edu', First_Name: 'Bob', Last_Name: 'Two', Program: 'Archaeology PhD', Seniority: 'Obtained UW MA', Prior_TA_Count: 3, Academic_Alert: 'NO', Self_Funded_AU: 'NO', CV_File_ID: '', Transcript_File_ID: 'TR2' },
  { Student_Email: 'c@uw.edu', First_Name: 'Cara', Last_Name: 'Three', Program: 'Archaeology PhD', Seniority: 'Pre-comprehensive', Prior_TA_Count: 7, Academic_Alert: 'YES', Self_Funded_AU: 'NO', CV_File_ID: '', Transcript_File_ID: '' },
  { Student_Email: 'd@uw.edu', First_Name: 'Dan', Last_Name: 'Four', Program: 'Biological Anthropology PhD', Seniority: 'PhD Candidate', Prior_TA_Count: 5, Academic_Alert: 'NO', Self_Funded_AU: 'NO', CV_File_ID: 'CV4', Transcript_File_ID: 'TR4' }
];
const sampleAsgs = [
  { Quarter: 'AUT27', Course_Code: 'ANTH 213', TA_Email: 'a@uw.edu', Guaranteed_Funding_Quarter: 'Yes', Credential_Strength: 'Satisfies', Assignment_Source: 'Guaranteed (Field Match)', Assignment_Status: 'ACCEPTED' },
  { Quarter: 'WIN28', Course_Code: 'ARCHY 105', TA_Email: 'b@uw.edu', Guaranteed_Funding_Quarter: 'No', Credential_Strength: 'Prior TA History', Assignment_Source: 'Open Pool', Assignment_Status: 'PROPOSED' },
  { Quarter: 'AUT27', Course_Code: 'BIO A 201', TA_Email: 'd@uw.edu', Guaranteed_Funding_Quarter: 'No', Credential_Strength: 'Satisfies', Assignment_Source: 'Open Pool', Assignment_Status: 'DECLINED' }
];
const sampleForecast = [
  { quarterKey: 'AU', quarterLabel: 'AU 2027', prefixKey: 'ANTH', displayCode: 'ANTH 213', normalizedCode: 'ANTH213', tasNeeded: 2 },
  { quarterKey: 'WI', quarterLabel: 'WI 2028', prefixKey: 'ARCHY', displayCode: 'ARCHY 105', normalizedCode: 'ARCHY105', tasNeeded: 1 },
  { quarterKey: 'AU', quarterLabel: 'AU 2027', prefixKey: 'BIOA', displayCode: 'BIO A 201', normalizedCode: 'BIOA201', tasNeeded: 1 }
];
const sampleRanked = [
  { Quarter: 'AU 2027', Course: 'ANTH 213', Rank: 1, Appointment_Status: 'Appoint', Email: 'a@uw.edu', Credential_Strength: 'Satisfies' },
  { Quarter: 'AU 2027', Course: 'ANTH 213', Rank: 2, Appointment_Status: 'Waitlist', Email: 'b@uw.edu', Credential_Strength: 'Relevant To' },
  { Quarter: 'WI 2028', Course: 'ARCHY 105', Rank: 1, Appointment_Status: 'Appoint', Email: 'b@uw.edu', Credential_Strength: 'Prior TA History' }
];

test('Q1: computeWorkbenchAnalytics_ computes Applicant Pool Statistics (program, seniority, C.3 prior-TA dist)', () => {
  const an = rnk.computeWorkbenchAnalytics_(sampleApps, sampleAsgs, sampleForecast, { Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, sampleRanked);

  assert.strictEqual(an.applicantPoolByProgram.totals.total, 4);
  assert.strictEqual(an.applicantPoolByProgram.totals.eligible, 3);
  assert.strictEqual(an.applicantPoolByProgram.totals.ineligible, 1);
  const archyRow = an.applicantPoolByProgram.rows.find(r => r.program === 'Archaeology PhD');
  assert.strictEqual(archyRow.total, 2);
  assert.strictEqual(archyRow.eligible, 1);
  assert.strictEqual(archyRow.ineligible, 1);

  assert.strictEqual(an.taHistoryDist.underOrEqual5, 3);
  assert.strictEqual(an.taHistoryDist.sixPlus, 1);
  assert.strictEqual(an.seniorityPool.total, 4);
});

test('Q1: computeWorkbenchAnalytics_ computes Seniority Placement Summary for Appointed TAs (excluding DECLINED)', () => {
  const an = rnk.computeWorkbenchAnalytics_(sampleApps, sampleAsgs, sampleForecast, { Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, sampleRanked);

  assert.strictEqual(an.seniorityAppointed.totalAppointed, 2); // a@uw.edu + b@uw.edu; d@uw.edu DECLINED excluded
  const phdRow = an.seniorityAppointed.rows.find(r => r.seniority === 'PhD Candidate');
  const maRow = an.seniorityAppointed.rows.find(r => r.seniority === 'Obtained UW MA');
  assert.strictEqual(phdRow.appointed, 1);
  assert.strictEqual(phdRow.pct, 50);
  assert.strictEqual(maRow.appointed, 1);
  assert.strictEqual(maRow.pct, 50);
});

test('Q1: computeWorkbenchAnalytics_ computes TA Requests by Prefix & Quarter with normalized quarter fill matching', () => {
  const an = rnk.computeWorkbenchAnalytics_(sampleApps, sampleAsgs, sampleForecast, { Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, sampleRanked);
  const pq = an.requestsByPrefixQuarter;

  assert.deepStrictEqual(pq.prefixes, ['ANTH', 'ARCHY', 'BIO A']);
  assert.strictEqual(pq.matrix.ANTH.AU.requested, 2);
  assert.strictEqual(pq.matrix.ANTH.AU.filled, 1);
  assert.strictEqual(pq.matrix.ANTH.AU.gap, 1);
  assert.strictEqual(pq.matrix.ARCHY.WI.requested, 1);
  assert.strictEqual(pq.matrix.ARCHY.WI.filled, 1);
  assert.strictEqual(pq.matrix.ARCHY.WI.gap, 0);
  assert.strictEqual(pq.grandTotal.requested, 4);
  assert.strictEqual(pq.grandTotal.filled, 2);
  assert.strictEqual(pq.grandTotal.gap, 2);
});

test('Q1: computeWorkbenchAnalytics_ computes placement grid, waitlistDepth, firstTimeCrossTab, missingDocsD34, and stays 4-arg safe', () => {
  const an5 = rnk.computeWorkbenchAnalytics_(sampleApps, sampleAsgs, sampleForecast, { Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, sampleRanked);
  assert.strictEqual(an5.guaranteedPlacementGrid.length, 1);
  assert.strictEqual(an5.guaranteedPlacementGrid[0].quarters.AU.status, 'Field Match');
  assert.strictEqual(an5.guaranteedPlacementGrid[0].quarters.WI.status, 'UNPLACED');
  assert.strictEqual(an5.firstTimeCrossTab.length, 1);
  assert.strictEqual(an5.firstTimeCrossTab[0].guaranteedFunding, true);
  assert.strictEqual(an5.missingDocsD34.length, 2);

  const anthFill = an5.courseFill.find(c => c.course === 'ANTH 213');
  assert.strictEqual(anthFill.filled, 1); // AUT27 normalized to match AU 2027
  assert.strictEqual(anthFill.eligible, 2);
  assert.strictEqual(anthFill.waitlisted, 1);

  // Backward-compatible 4-arg invocation
  const an4 = rnk.computeWorkbenchAnalytics_(sampleApps, sampleAsgs, sampleForecast, { Quarter_AU: 'AUT27' });
  assert.strictEqual(an4.courseFill.length, 3);
  assert.strictEqual(an4.seniorityAppointed.totalAppointed, 2);
});

// ---------------------------------------------------------------------------
// 6-8. Q2: Dense Tie-Ranks, Pass 1B Displaced Tag, Unavailable Tag, Manual Slot Upsert
// ---------------------------------------------------------------------------
test('Q2: runAllocationAlgorithm_ emits dense tie-ranks (1, 2, 2, 3) and tags quarter-unavailable waitlist candidates', () => {
  const fc = [{ quarterKey: 'AU', quarterLabel: 'AU 2027', prefixKey: 'ANTH', displayCode: 'ANTH 213', normalizedCode: 'ANTH213', tasNeeded: 1 }];
  const makeApp = (overrides) => Object.assign({
    name: 'S', email: 's@uw.edu', emailLower: 's@uw.edu', program: 'Sociocultural PhD',
    isEligible: true, guaranteedFunding: { AU: false, WI: false, SP: false },
    available: { AU: true, WI: true, SP: true }, taCount: 2, seniorityScore: 2,
    seniorityText: 'Obtained UW MA', isReady: true, acmScore: 4.5,
    cvSubmitted: true, transcriptSubmitted: true, timestampMs: 1000,
    eligibilityMap: { ANTH213: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ANTH-03A'] } }
  }, overrides);

  const top = makeApp({ name: 'Top', email: 'top@uw.edu', emailLower: 'top@uw.edu', seniorityScore: 3, timestampMs: 100 });
  const tieA = makeApp({ name: 'Tie A', email: 'tiea@uw.edu', emailLower: 'tiea@uw.edu', seniorityScore: 2, acmScore: 4.5, timestampMs: 200 });
  const tieB = makeApp({ name: 'Tie B', email: 'tieb@uw.edu', emailLower: 'tieb@uw.edu', seniorityScore: 2, acmScore: 4.5, timestampMs: 300 });
  const unavail = makeApp({ name: 'Unavail', email: 'unav@uw.edu', emailLower: 'unav@uw.edu', seniorityScore: 1, available: { AU: false, WI: true, SP: true }, timestampMs: 400 });

  assert.strictEqual(rnk.areApplicantsTied_(tieA, tieB, 'ANTH213', 'AU'), true);
  assert.strictEqual(rnk.areApplicantsTied_(top, tieA, 'ANTH213', 'AU'), false);

  const res = rnk.runAllocationAlgorithm_([top, tieA, tieB, unavail], fc);
  const ranks = res.rankedResults.map(r => ({ email: r.Email, rank: r.Rank, type: r.Assignment_Type }));
  assert.deepStrictEqual(ranks.map(x => x.rank), [1, 2, 2, 3]);
  assert.strictEqual(ranks[3].type, 'Waitlist (Unavailable This Quarter)');
});

test('Q2: Unplaced funded student emits warning and RankingEngine preserves Pass 1B displaced waitlist label', () => {
  const fc = [
    { quarterKey: 'AU', quarterLabel: 'AU 2027', prefixKey: 'ARCHY', displayCode: 'ARCHY 105', normalizedCode: 'ARCHY105', tasNeeded: 1 }
  ];
  const funded1 = {
    name: 'Funded Senior', email: 'f1@uw.edu', emailLower: 'f1@uw.edu', program: 'Archaeology PhD',
    isEligible: true, guaranteedFunding: { AU: true, WI: false, SP: false },
    available: { AU: true, WI: true, SP: true }, taCount: 1, seniorityScore: 3, seniorityText: 'PhD Candidate',
    isReady: true, acmScore: 4.8, cvSubmitted: true, transcriptSubmitted: true, timestampMs: 100,
    eligibilityMap: { ARCHY105: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ARCHY-02A'] } }
  };
  const funded2 = {
    name: 'Funded Junior', email: 'f2@uw.edu', emailLower: 'f2@uw.edu', program: 'Archaeology PhD',
    isEligible: true, guaranteedFunding: { AU: true, WI: false, SP: false },
    available: { AU: true, WI: true, SP: true }, taCount: 2, seniorityScore: 1, seniorityText: 'Pre-comprehensive',
    isReady: true, acmScore: 4.0, cvSubmitted: true, transcriptSubmitted: true, timestampMs: 200,
    eligibilityMap: { ARCHY105: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ARCHY-02A'] } }
  };

  const res = rnk.runAllocationAlgorithm_([funded1, funded2], fc);
  assert.strictEqual(res.warnings.length, 1);
  assert.strictEqual(res.warnings[0].type, 'UNPLACED_FUNDED_STUDENT');
  assert.strictEqual(res.warnings[0].email, 'f2@uw.edu');

  const rnkSrc = fs.readFileSync(path.resolve(__dirname, '../RankingEngine.gs'), 'utf8');
  assert(rnkSrc.includes("displacedKeys.add([qKey, bestChoice.course.normalizedCode, bestChoice.victim.applicant.emailLower].join('|'))"),
    'Pass 1B displacement must record victim in displacedKeys');
  assert(rnkSrc.includes("'Displaced (Funded Student Accommodation)'"),
    'Waitlist emission must preserve Displaced (Funded Student Accommodation) label');
});

test('Q2 & Q7: buildManualSlotUpsertRecord_ supports 0-TA inserts/swaps and attachDeclineReasonsToAssignments_ attaches reasons', () => {
  const cycle = { Cycle_ID: '2027-28', Contract_Start_AU: '2027-09-16', Contract_Start_WI: '2027-12-16', Contract_Start_SP: '2028-03-16' };

  // Insert brand-new slot for 0-TA course
  const created = stu.buildManualSlotUpsertRecord_(null, {
    courseCode: 'ANTH 305', quarter: 'AUT27', slotIndex: 1, taEmail: 'new@uw.edu',
    taName: 'New TA', taProgram: 'Sociocultural PhD', credentialStrength: 'Satisfies', guaranteedFundingQuarter: 'Yes'
  }, { cycle, actor: 'bmarwick@uw.edu', now: '2027-05-01T00:00:00Z' });
  assert.strictEqual(created.Assignment_ID, 'ASG-2027-28-ANTH305-AU-1');
  assert.strictEqual(created.Assignment_Source, 'Manual Override');
  assert.strictEqual(created.Contract_Start_Date, '2027-09-16');
  assert.strictEqual(created.Guaranteed_Funding_Quarter, 'Yes');
  assert.strictEqual(created.Assignment_Status, 'PROPOSED');

  // Update declined slot -> resets status to PROPOSED and preserves GPC_Notes
  const updated = stu.buildManualSlotUpsertRecord_(
    { Assignment_ID: 'ASG-1', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 213', Slot_Index: 1, TA_Email: 'old@uw.edu', Assignment_Status: 'DECLINED', GPC_Notes: 'Backfill needed' },
    { courseCode: 'ANTH 213', quarter: 'AUT27', slotIndex: 1, taEmail: 'rep@uw.edu', taName: 'Replacement TA' },
    { cycle, actor: 'bmarwick@uw.edu', now: '2027-05-02T00:00:00Z' }
  );
  assert.strictEqual(updated.TA_Email, 'rep@uw.edu');
  assert.strictEqual(updated.Assignment_Status, 'PROPOSED');
  assert.strictEqual(updated.Assignment_Source, 'Manual Override');
  assert.strictEqual(updated.GPC_Notes, 'Backfill needed');

  // Attach Decline_Reason to DECLINED assignments only
  const enriched = stu.attachDeclineReasonsToAssignments_(
    [
      { Assignment_ID: 'ASG-D', Quarter: 'AUT27', Course_Code: 'ANTH 213', TA_Email: 'dec@uw.edu', Assignment_Status: 'DECLINED' },
      { Assignment_ID: 'ASG-A', Quarter: 'AUT27', Course_Code: 'ANTH 203', TA_Email: 'acc@uw.edu', Assignment_Status: 'ACCEPTED' }
    ],
    [{ Assignment_ID: 'ASG-D', Quarter: 'AUT27', Course_Code: 'ANTH 213', Student_Email: 'dec@uw.edu', Response_Status: 'DECLINED', Decline_Reason: 'Obtained funding from elsewhere (fellowship, RA, grant, external TA)', Student_Note: 'NSF GRFP AUT27-SPR28' }]
  );
  assert.strictEqual(enriched[0].Decline_Reason, 'Obtained funding from elsewhere (fellowship, RA, grant, external TA)');
  assert.strictEqual(enriched[0].Decline_Note, 'NSF GRFP AUT27-SPR28');
  assert.strictEqual(enriched[1].Decline_Reason, undefined);
});

// ---------------------------------------------------------------------------
// 9-13. Q3: Legacy Dry-Run Importer, History Merge, Safe-Mode Email & Eval Lock
// ---------------------------------------------------------------------------
test('Q3: extractLegacyCriteriaCodes_ & mapLegacyCriteriaToIds_ handle combined parentheticals and log unmapped codes', () => {
  const txt = 'One upper-level Sociocultural course (satisfies requirements of ANTH 211, 213, 305, relevant to requirements of ANTH 311), Legacy course (satisfies requirements of ANTH 999)';
  const ex = dry.extractLegacyCriteriaCodes_(txt);
  assert(ex.satisfies.includes('ANTH211') && ex.satisfies.includes('ANTH213') && ex.satisfies.includes('ANTH305'));
  assert(ex.relevant.includes('ANTH311'));
  assert(!ex.satisfies.includes('ANTH311'));

  const mapped = dry.mapLegacyCriteriaToIds_(txt, seed.course_criteria_map, seed.criteria_catalog);
  assert(mapped.criterionIds.includes('CRIT-ANTH-03A'));
  assert.deepStrictEqual(mapped.unmappedCodes, ['ANTH999']);
});

test('Q3: mergePriorTaHistoryForStudent_ merges Student_TA_History + legacy strings without double-counting', () => {
  const historyRows = [
    { Student_Email: 'zdena@uw.edu', Quarter: 'AUT2025', Course_Code: 'ANTH 203', Source: 'UW_Time_Schedule_InApp' },
    { Student_Email: 'other@uw.edu', Quarter: 'WIN2025', Course_Code: 'ARCHY 105', Source: 'UW_Time_Schedule_InApp' }
  ];
  const merged = dry.mergePriorTaHistoryForStudent_(
    'zdena@uw.edu',
    ['ANTH 203 (AUT 2025)', 'ANTH 203', 'ANTH 215 Winter 2026', 'N/A'],
    historyRows
  );
  assert.strictEqual(merged.mergedFromHistoryCount, 1);
  assert.strictEqual(merged.count, 2); // AUT2025 ANTH 203 (deduped) + WIN2026 ANTH 215
});

test('Q3: mapLegacyFormRowToApplication_ maps legacy Form Responses 1 row into 2026-27-DRYRUN', () => {
  const headers = [
    'Timestamp', 'Email Address', 'First Name', 'Last Name', 'Which program are you enrolled in?',
    'Seniority', 'Academic Alert', 'Teaching@UW', 'Guaranteed funding AUT26', 'Guaranteed funding WIN27', 'Guaranteed funding SPR27',
    'Evaluation Summary (Auto)', 'Upload CV', 'Upload Transcript', 'List your 1st TA position',
    'Choose all criteria you meet to be eligible to TA'
  ];
  const row = {
    Timestamp: '2026-04-15T18:00:00Z',
    'Email Address': 'Zdena@uw.edu',
    'First Name': 'Zdena',
    'Last Name': 'Koval',
    'Which program are you enrolled in?': 'Sociocultural PhD',
    Seniority: 'PhD Candidate',
    'Academic Alert': 'No',
    'Teaching@UW': 'Yes',
    'Guaranteed funding AUT26': 'Yes',
    'Guaranteed funding WIN27': 'No',
    'Guaranteed funding SPR27': 'No',
    'Evaluation Summary (Auto)': 'Mean ACM 4.65 (2 evals)',
    'Upload CV': 'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWx111',
    'Upload Transcript': 'https://drive.google.com/file/d/2ZyXwVuTsRqPoNmLkJiHgFeDc222/view',
    'List your 1st TA position': 'ANTH 203 AUT2025',
    'Choose all criteria you meet to be eligible to TA': 'One upper-level Sociocultural course (satisfies requirements of ANTH 211, 213, 305, relevant to requirements of ANTH 311)'
  };
  const out = dry.mapLegacyFormRowToApplication_(row, headers, {
    cycleId: '2026-27-DRYRUN',
    mapRows: seed.course_criteria_map,
    catalogRows: seed.criteria_catalog,
    historyRows: [{ Student_Email: 'zdena@uw.edu', Quarter: 'AUT2025', Course_Code: 'ANTH 203' }]
  });
  assert.strictEqual(out.application.Cycle_ID, '2026-27-DRYRUN');
  assert.strictEqual(out.application.Student_Email, 'zdena@uw.edu');
  assert.strictEqual(out.application.Self_Funded_AU, 'YES');
  assert.strictEqual(out.application.OEA_Mean_ACM, 4.65);
  assert.strictEqual(out.application.CV_File_ID, '1AbCdEfGhIjKlMnOpQrStUvWx111');
  assert.strictEqual(out.application.Prior_TA_Count, 1);
  assert(out.eligibilityRows.some(e => e.Criterion_ID === 'CRIT-ANTH-03A'));
  assert.strictEqual(dry.isDryRunCycleId_('2026-27-DRYRUN'), true);
  assert.strictEqual(dry.isDryRunCycleId_('2027-28'), false);
});

test('Q3: applySafeModeEmailGuard_ redirects To to GPC_EMAIL, strips CC, and tags subject/body in safe mode', () => {
  const safeSettings = { GPC_EMAIL: 'bmarwick@uw.edu', SAFE_MODE_EMAIL_ONLY: 'TRUE', ACTIVE_CYCLE_ID: '2027-28' };
  const orig = { to: 'student@uw.edu', cc: 'prof@uw.edu', subject: '[TA Allocation] Offer', body: 'Hello', htmlBody: '<p>Hello</p>' };
  const guarded = eml.applySafeModeEmailGuard_(orig, safeSettings, '2027-28');
  assert.strictEqual(guarded.redirected, true);
  assert.strictEqual(guarded.to, 'bmarwick@uw.edu');
  assert.strictEqual(guarded.cc, '');
  assert(guarded.subject.startsWith('[DRY-RUN: would send to student@uw.edu cc:prof@uw.edu] '));
  assert(guarded.body.includes('[DRY-RUN: would send to student@uw.edu cc:prof@uw.edu]'));
  assert(guarded.htmlBody.includes('Safe-mode email lock redirected'));

  // Pass-through when live
  const liveSettings = { GPC_EMAIL: 'bmarwick@uw.edu', SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2027-28' };
  const live = eml.applySafeModeEmailGuard_(orig, liveSettings, { Cycle_ID: '2027-28', Status: 'ACTIVE' });
  assert.strictEqual(live.redirected, false);
  assert.strictEqual(live.to, 'student@uw.edu');
  assert.strictEqual(live.cc, 'prof@uw.edu');
});

test('Q3: EvaluationBridge.assertCanPushToTaEvaluations_ blocks safe-mode and dry-run cycles', () => {
  assert.throws(() => brg.assertCanPushToTaEvaluations_({ SAFE_MODE_EMAIL_ONLY: 'TRUE', ACTIVE_CYCLE_ID: '2027-28' }), /Safe Mode|Dry-Run/i);
  assert.throws(() => brg.assertCanPushToTaEvaluations_({ SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2026-27-DRYRUN' }), /Safe Mode|Dry-Run/i);
  assert.throws(() => brg.assertCanPushToTaEvaluations_({ SAFE_MODE_EMAIL_ONLY: 'FALSE' }, { Cycle_ID: '2026-27-X', Status: 'DRY_RUN' }), /Safe Mode|Dry-Run/i);
  assert.doesNotThrow(() => brg.assertCanPushToTaEvaluations_({ SAFE_MODE_EMAIL_ONLY: 'FALSE', ACTIVE_CYCLE_ID: '2027-28' }, { Cycle_ID: '2027-28', Status: 'ACTIVE' }));
});

// ---------------------------------------------------------------------------
// 14. Q4: Streamlined Minimalist Email Design
// ---------------------------------------------------------------------------
test('Q4: EmailRenderer & AssignmentMailer render streamlined minimalist layout preserving GPC identity & privacy link', () => {
  const email = mlr.composeAssignmentEmail_({
    Quarter: 'WI28', Course_Code: 'ANTH 377', Meeting_Schedule: 'TTh 3:30-5:20',
    Instructor_Name: 'Prof James Pfeiffer', Instructor_Email: 'jp@uw.edu',
    TA_Name: 'Zdena Koval', TA_Email: 'zdena@uw.edu', Contract_Start_Date: '2027-12-16'
  }, {
    timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS_PRIVATE/edit',
    offerUrl: 'https://script.google.com/exec?view=offer&token=TOK1',
    jobDescUrl: 'https://script.google.com/exec?view=job-description&token=TOK2'
  });

  assert(email.htmlBody.includes('border-top:3px solid #8A5A00'), 'Must use crisp 3px ochre top rule');
  assert(!email.htmlBody.includes('background:#8A5A00;color:#ffffff;padding:12px 16px'), 'Chunky dark banner box should be removed');
  assert(!email.htmlBody.includes('<table'), 'Wave H1: minimalist plain-prose email must have zero tables');
  assert(email.htmlBody.includes('Formally confirm or decline your assignment by clicking here'), 'Wave H4: must render inline TA confirm/decline link');
  assert(email.htmlBody.includes('private weekly TA timesheet'), 'Must include inline weekly timesheet link');
  assert(email.htmlBody.includes(cfg.CONFIG.PRIVACY_POLICY_URL), 'Must preserve Privacy Policy footer link');
  assert(email.senderName.includes('Ben Marwick') && email.senderName.includes('Graduate Program Coordinator'));
});

// ---------------------------------------------------------------------------
// 15. Q6: Workbench Traffic-Light & Guaranteed-Funding Indicators + Tabs
// ---------------------------------------------------------------------------
test('Q6 & Q1/Q2 UI: WorkbenchPage.html wires 3 tabs, Tufte SVGs, expandable pool, traffic lights, star, and safe-mode banner', () => {
  const wbHtml = fs.readFileSync(path.resolve(__dirname, '../WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('🟢 Course staffed') && wbHtml.includes('🔴 Course needs TA') && wbHtml.includes('⭐ Guaranteed funding'), 'Must display traffic-light & star legend');
  assert(wbHtml.includes('aria-expanded='), 'Course Fill rows must be click-to-expand with aria-expanded');
  assert(wbHtml.includes('assignCandidateToCourseSlot'), 'Expanded pool must call assignCandidateToCourseSlot');
  assert(wbHtml.includes('svgPriorTaHistogram') && wbHtml.includes('svgSeniorityAppointedChart'), 'Allocation Summary must render minimalist Tufte inline SVGs');
  // Wave AS Part 2: the banner reads "Safe Mode is on: ..." instead of "DRY-RUN SAFE MODE ACTIVE".
  assert(wbHtml.includes('safeModeBanner') && wbHtml.includes('<span id="safeModeBannerText">Safe Mode is on: emails go to the Graduate Program Coordinator only, with nobody copied.'),'Workbench must display sticky safe-mode banner');
  assert(wbHtml.includes('Decline_Reason'), 'Workbench must display structured Decline_Reason on declined rows');
});

// ---------------------------------------------------------------------------
// 16-17. Q7: Structured Decline Reason Capture & Validation
// ---------------------------------------------------------------------------
test('Q7: validateDeclinePayload_ & composeDeclineAlertEmail_ enforce structured reasons and external-funding hint', () => {
  assert.strictEqual(mlr.DECLINE_REASONS_.length, 5);
  assert.strictEqual(mlr.validateDeclinePayload_('ACCEPTED', '', '').ok, true);
  assert.strictEqual(mlr.validateDeclinePayload_('DECLINED', '', 'busy').ok, false);

  const extReason = 'Obtained funding from elsewhere (fellowship, RA, grant, external TA)';
  assert.strictEqual(mlr.validateDeclinePayload_('DECLINED', extReason, '').ok, false);
  assert.strictEqual(mlr.validateDeclinePayload_('DECLINED', extReason, 'NSF GRFP 2027-28').ok, true);
  assert.strictEqual(mlr.validateDeclinePayload_('DECLINED', 'Other (please explain)', 'a').ok, false);
  assert.strictEqual(mlr.validateDeclinePayload_('DECLINED', 'Other (please explain)', 'Moving out of state').ok, true);
  assert.strictEqual(mlr.validateDeclinePayload_('DECLINED', 'Personal or health reasons', '').ok, true);

  const alert = mlr.composeDeclineAlertEmail_(
    { Assignment_ID: 'ASG-9', Quarter: 'AUT27', Course_Code: 'ANTH 213', TA_Name: 'Zdena Koval', TA_Email: 'zdena@uw.edu', Guaranteed_Funding_Quarter: 'Yes' },
    { declineReason: extReason, studentNote: 'NSF GRFP AUT27-SPR28', workbenchUrl: 'https://script.google.com/exec?view=workbench' }
  );
  assert(alert.body.includes('Decline reason: ' + extReason));
  assert(alert.body.includes('NSF GRFP AUT27-SPR28'));
  assert(alert.body.includes('Funding_Exception_Note'), 'External funding decline alert must remind GPC to update Funding_Exception_Note');
});

test('Q7 UI: OfferConfirmPage.html & StudentProfilePage.html wire inline 5-reason decline panel and Decline_Reason column', () => {
  const offerHtml = fs.readFileSync(path.resolve(__dirname, '../OfferConfirmPage.html'), 'utf8');
  const profHtml = fs.readFileSync(path.resolve(__dirname, '../StudentProfilePage.html'), 'utf8');
  const launchHtml = fs.readFileSync(path.resolve(__dirname, '../LaunchPage.html'), 'utf8');

  assert(offerHtml.includes('Obtained funding from elsewhere (fellowship, RA, grant, external TA)'));
  assert(offerHtml.includes("respondToTaOffer(TOKEN, 'ACCEPTED', note, '', actingAsStaff)"));
  assert(offerHtml.includes("respondToTaOffer(TOKEN, 'DECLINED', details, reason, actingAsStaff)"));
  assert(profHtml.includes('Decline Reason') && profHtml.includes('o.Decline_Reason'));
  assert(launchHtml.includes('safeModeBanner') && launchHtml.includes("'SAFE MODE IS ON for academic year '"));
});

// ---------------------------------------------------------------------------
// 18. Q5: README.md Runbook, Anchors, Style Rules & Full Codebase Syntax Guard
// ---------------------------------------------------------------------------
test('Q5 & Guards: README.md preserves #privacy-policy, pins 3 hubs, follows style rules; all JS/HTML syntax clean', () => {
  const md = fs.readFileSync(path.resolve(__dirname, '../../README.md'), 'utf8');
  assert(/^## Privacy Policy$/m.test(md), 'README.md must preserve ## Privacy Policy (#privacy-policy)');
  assert(md.includes('?view=launch') && md.includes('?view=workbench'), 'README.md must link Launch & Workbench hubs');
  assert(md.includes('1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw'), 'README.md must link Master Spreadsheet');
  assert.strictEqual((md.match(/[—–]/g) || []).length, 0, 'README.md must not use em or en dashes');
  assert.strictEqual((md.match(/\b(lean|carry|weigh|stand|hold)\b/gi) || []).length, 0, 'README.md must avoid banned standalone words');
  assert.strictEqual((md.match(/\b(?:don't|doesn't|didn't|won't|can't|isn't|aren't|wasn't|weren't|it's|that's|there's|you'll|we'll|they'll|you're|we're|they're|hasn't|haven't)\b/gi) || []).length, 0, 'README.md must avoid contractions');

  const appDir = path.resolve(__dirname, '..');
  fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).forEach(f => {
    new vm.Script(fs.readFileSync(path.join(appDir, f), 'utf8'), { filename: f });
  });
  new vm.Script(fs.readFileSync(path.resolve(__dirname, '../../../bookmarklet-mygrad-table-audit.js'), 'utf8'), { filename: 'bookmarklet-mygrad-table-audit.js' });

  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/<\?=\s*JSON\.stringify\s*\(/.test(html), f + ' must not use <?= JSON.stringify(...) ?>');
    const scriptMatches = html.matchAll(/<script>([\s\S]*?)<\/script>/g);
    let idx = 0;
    for (const m of scriptMatches) {
      new vm.Script(m[1], { filename: f + ':script' + (++idx) });
    }
  });
});

console.log(`\nALL ${passed} WAVE C TESTS PASSED.`);
