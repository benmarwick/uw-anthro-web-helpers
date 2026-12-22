'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const cfg = require('../Config.gs');
global.CONFIG = cfg.CONFIG;

const fnd = require('../FundingParser.gs');
global.effectiveFundedFlags_ = fnd.effectiveFundedFlags_;
global.computeGuaranteedFundingCoverage_ = fnd.computeGuaranteedFundingCoverage_;

const rnk = require('../RankingEngine.gs');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ', err.stack || err.message);
    failed++;
  }
}

function makeApp(overrides) {
  return Object.assign({
    name: 'Student',
    email: 's@uw.edu',
    emailLower: 's@uw.edu',
    program: 'Sociocultural PhD',
    isEligible: true,
    guaranteedFunding: { AU: true, WI: false, SP: false },
    available: { AU: true, WI: true, SP: true },
    taCount: 1,
    seniorityScore: 1,
    seniorityText: 'Pre-comprehensive',
    isReady: true,
    acmScore: 4.5,
    cvSubmitted: true,
    transcriptSubmitted: true,
    timestampMs: 1000,
    eligibilityMap: {}
  }, overrides);
}

console.log('Running Pass 1A Bipartite Funded Matching Test Suite...\n');

test('1. Augmenting path resolves 2-student greedy trap (constrained funded student placed instead of blocked)', () => {
  const forecast = [
    { quarterKey: 'SP', quarterLabel: 'SPR28', prefixKey: 'ANTH', displayCode: 'ANTH 213', normalizedCode: 'ANTH213', tasNeeded: 1 },
    { quarterKey: 'SP', quarterLabel: 'SPR28', prefixKey: 'ANTH', displayCode: 'ANTH 215', normalizedCode: 'ANTH215', tasNeeded: 2 }
  ];
  // Higher-priority funded student qualifies for BOTH ANTH 213 and ANTH 215
  const flexible = makeApp({
    name: 'Flexible Funded', email: 'flex@uw.edu', emailLower: 'flex@uw.edu',
    guaranteedFunding: { AU: false, WI: false, SP: true },
    taCount: 1, timestampMs: 100,
    eligibilityMap: {
      ANTH213: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ANTH-03A'] },
      ANTH215: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ANTH-04A'] }
    }
  });
  // Lower-priority funded student qualifies ONLY for ANTH 213
  const constrained = makeApp({
    name: 'Constrained Funded', email: 'con@uw.edu', emailLower: 'con@uw.edu',
    guaranteedFunding: { AU: false, WI: false, SP: true },
    taCount: 2, timestampMs: 200,
    eligibilityMap: {
      ANTH213: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ANTH-03A'] }
    }
  });
  // Unfunded applicant for ANTH 215
  const open = makeApp({
    name: 'Open Pool', email: 'open@uw.edu', emailLower: 'open@uw.edu',
    guaranteedFunding: { AU: false, WI: false, SP: false },
    taCount: 0, seniorityScore: 3, timestampMs: 50,
    eligibilityMap: {
      ANTH215: { strength: 2, strengthLabel: 'Prior TA History', reasons: ['Prior TA History: ANTH 215'] }
    }
  });

  const res = rnk.runAllocationAlgorithm_([flexible, constrained, open], forecast);
  assert.strictEqual(res.warnings.length, 0, 'Both funded students must be placed with 0 warnings');

  const byEmail = Object.fromEntries(res.proposedAssignments.map(a => [a.TA_Email, a]));
  assert.strictEqual(byEmail['flex@uw.edu'].Course_Code, 'ANTH 215');
  assert.strictEqual(byEmail['flex@uw.edu'].Assignment_Source, 'Guaranteed (Field Match)');
  assert.strictEqual(byEmail['con@uw.edu'].Course_Code, 'ANTH 213');
  assert.strictEqual(byEmail['con@uw.edu'].Assignment_Source, 'Guaranteed (Field Match)');
  assert.strictEqual(byEmail['open@uw.edu'].Course_Code, 'ANTH 215');
  assert.strictEqual(byEmail['open@uw.edu'].Assignment_Source, 'Open Pool');
});

test('2. Multi-hop augmenting path places 6+ quarter funded student without dropping any higher-priority funded student', () => {
  const forecast = [
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ANTH', displayCode: 'ANTH 210', normalizedCode: 'ANTH210', tasNeeded: 1 },
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ANTH', displayCode: 'ANTH 215', normalizedCode: 'ANTH215', tasNeeded: 2 },
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ARCHY', displayCode: 'ARCHY 469', normalizedCode: 'ARCHY469', tasNeeded: 1 }
  ];
  const s1 = makeApp({
    name: 'Funded 1', email: 'f1@uw.edu', emailLower: 'f1@uw.edu',
    program: 'Sociocultural PhD', taCount: 1, timestampMs: 100,
    eligibilityMap: {
      ANTH210: { strength: 2, strengthLabel: 'Prior TA History', reasons: ['Prior TA'] },
      ANTH215: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ANTH-04A'] },
      ARCHY469: { strength: 0, strengthLabel: 'Open Eligibility (No ASE Criteria)', reasons: ['Open'] }
    }
  });
  const s2 = makeApp({
    name: 'Funded 2', email: 'f2@uw.edu', emailLower: 'f2@uw.edu',
    program: 'Sociocultural PhD', taCount: 0, timestampMs: 200,
    eligibilityMap: {
      ANTH210: { strength: 0, strengthLabel: 'Open Eligibility (No ASE Criteria)', reasons: ['Open'] },
      ARCHY469: { strength: 0, strengthLabel: 'Open Eligibility (No ASE Criteria)', reasons: ['Open'] }
    }
  });
  const s3 = makeApp({
    name: 'Funded 6+ Quarters', email: 'f3@uw.edu', emailLower: 'f3@uw.edu',
    program: 'Biological Anthropology PhD', taCount: 7, timestampMs: 300,
    eligibilityMap: {
      ANTH210: { strength: 0, strengthLabel: 'Open Eligibility (No ASE Criteria)', reasons: ['Open'] },
      ARCHY469: { strength: 0, strengthLabel: 'Open Eligibility (No ASE Criteria)', reasons: ['Open'] }
    }
  });

  const res = rnk.runAllocationAlgorithm_([s1, s2, s3], forecast);
  assert.strictEqual(res.warnings.length, 0, 'All 3 funded students must be placed via multi-hop reassignment');

  const byEmail = Object.fromEntries(res.proposedAssignments.map(a => [a.TA_Email, a]));
  assert.strictEqual(byEmail['f1@uw.edu'].Course_Code, 'ANTH 215');
  assert.strictEqual(byEmail['f1@uw.edu'].Assignment_Source, 'Guaranteed (Field Match)');
  assert.strictEqual(byEmail['f2@uw.edu'].Course_Code, 'ANTH 210');
  assert.strictEqual(byEmail['f2@uw.edu'].Assignment_Source, 'Guaranteed (Field Match)');
  assert.strictEqual(byEmail['f3@uw.edu'].Course_Code, 'ARCHY 469');
  assert.strictEqual(byEmail['f3@uw.edu'].Assignment_Source, 'Guaranteed (Fallback)');
});

test('3. Genuine bottleneck preserves strict fundedPool priority (<=5 -> seniority -> timestamp)', () => {
  const forecast = [
    { quarterKey: 'SP', quarterLabel: 'SPR28', prefixKey: 'BIOA', displayCode: 'BIO A 487', normalizedCode: 'BIOA487', tasNeeded: 1 }
  ];
  const higherPrio = makeApp({
    name: 'Higher Priority', email: 'high@uw.edu', emailLower: 'high@uw.edu',
    program: 'Biological Anthropology PhD',
    guaranteedFunding: { AU: false, WI: false, SP: true },
    taCount: 1, seniorityScore: 2, timestampMs: 200,
    eligibilityMap: { BIOA487: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-BIOA-13'] } }
  });
  const lowerPrio = makeApp({
    name: 'Lower Priority', email: 'low@uw.edu', emailLower: 'low@uw.edu',
    program: 'Biological Anthropology PhD',
    guaranteedFunding: { AU: false, WI: false, SP: true },
    taCount: 1, seniorityScore: 1, timestampMs: 100,
    eligibilityMap: { BIOA487: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-BIOA-13'] } }
  });

  const res = rnk.runAllocationAlgorithm_([lowerPrio, higherPrio], forecast);
  assert.strictEqual(res.proposedAssignments.length, 1);
  assert.strictEqual(res.proposedAssignments[0].TA_Email, 'high@uw.edu');
  assert.strictEqual(res.warnings.length, 1);
  assert.strictEqual(res.warnings[0].type, 'UNPLACED_FUNDED_STUDENT');
  assert.strictEqual(res.warnings[0].email, 'low@uw.edu');
});

test('4. Maximizes total Credential Strength across matched funded students', () => {
  const forecast = [
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'BIOA', displayCode: 'BIO A 201', normalizedCode: 'BIOA201', tasNeeded: 1 },
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'BIOA', displayCode: 'BIO A 388', normalizedCode: 'BIOA388', tasNeeded: 1 }
  ];
  const bothSatisfies = makeApp({
    name: 'Both Satisfies', email: 'a@uw.edu', emailLower: 'a@uw.edu',
    program: 'Biological Anthropology PhD', taCount: 1, timestampMs: 100,
    eligibilityMap: {
      BIOA201: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-BIOA-02'] },
      BIOA388: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-BIOA-07'] }
    }
  });
  const mixedStrength = makeApp({
    name: 'Mixed Strength', email: 'b@uw.edu', emailLower: 'b@uw.edu',
    program: 'Biological Anthropology PhD', taCount: 0, timestampMs: 200,
    eligibilityMap: {
      BIOA201: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-BIOA-02'] },
      BIOA388: { strength: 1, strengthLabel: 'Relevant To', reasons: ['CRIT-BIOA-06'] }
    }
  });

  const res = rnk.runAllocationAlgorithm_([bothSatisfies, mixedStrength], forecast);
  assert.strictEqual(res.warnings.length, 0);
  const byEmail = Object.fromEntries(res.proposedAssignments.map(a => [a.TA_Email, a]));
  assert.strictEqual(byEmail['a@uw.edu'].Course_Code, 'BIO A 388');
  assert.strictEqual(byEmail['a@uw.edu'].Credential_Strength, 'Satisfies');
  assert.strictEqual(byEmail['b@uw.edu'].Course_Code, 'BIO A 201');
  assert.strictEqual(byEmail['b@uw.edu'].Credential_Strength, 'Satisfies');
});

test('5. Tie-breaker keeps higher-quality slot on higher-priority funded student when total quality is equal', () => {
  const forecast = [
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ARCHY', displayCode: 'ARCHY 469', normalizedCode: 'ARCHY469', tasNeeded: 1 },
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ARCHY', displayCode: 'ARCHY 205', normalizedCode: 'ARCHY205', tasNeeded: 1 }
  ];
  const seniorArchy = makeApp({
    name: 'Senior Archy', email: 's1@uw.edu', emailLower: 's1@uw.edu',
    program: 'Archaeology PhD', taCount: 1, seniorityScore: 2, timestampMs: 100,
    eligibilityMap: {
      ARCHY205: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ARCHY-02A'] },
      ARCHY469: { strength: 0, strengthLabel: 'Open Eligibility (No ASE Criteria)', reasons: ['Open'] }
    }
  });
  const lateBio = makeApp({
    name: 'Late Bio', email: 's2@uw.edu', emailLower: 's2@uw.edu',
    program: 'Biological Anthropology PhD', taCount: 7, seniorityScore: 2, timestampMs: 200,
    eligibilityMap: {
      ARCHY205: { strength: 2, strengthLabel: 'Satisfies', reasons: ['CRIT-ARCHY-02A'] },
      ARCHY469: { strength: 0, strengthLabel: 'Open Eligibility (No ASE Criteria)', reasons: ['Open'] }
    }
  });

  const res = rnk.runAllocationAlgorithm_([seniorArchy, lateBio], forecast);
  assert.strictEqual(res.warnings.length, 0);
  const byEmail = Object.fromEntries(res.proposedAssignments.map(a => [a.TA_Email, a]));
  assert.strictEqual(byEmail['s1@uw.edu'].Course_Code, 'ARCHY 205', 'Higher-priority funded student should keep Satisfies slot on equal total weight');
  assert.strictEqual(byEmail['s2@uw.edu'].Course_Code, 'ARCHY 469');
});

test('6. matchFundedStudentsToQuarterCourses_ handles empty inputs, zero-slot courses, and respects multi-slot caps', () => {
  assert.deepStrictEqual(rnk.matchFundedStudentsToQuarterCourses_([], []), []);

  const s1 = makeApp({ email: 'a@uw.edu', emailLower: 'a@uw.edu', eligibilityMap: { ANTH210: { strength: 2 } } });
  const s2 = makeApp({ email: 'b@uw.edu', emailLower: 'b@uw.edu', eligibilityMap: {} });
  const s3 = makeApp({ email: 'c@uw.edu', emailLower: 'c@uw.edu', eligibilityMap: { ANTH210: { strength: 2 } } });
  const zeroCourse = { prefixKey: 'ANTH', normalizedCode: 'ANTH210', tasNeeded: 0 };
  assert.deepStrictEqual(rnk.matchFundedStudentsToQuarterCourses_([s1, s2, s3], [zeroCourse]), [-1, -1, -1]);

  const twoSlotCourse = { prefixKey: 'ANTH', normalizedCode: 'ANTH210', tasNeeded: 2 };
  const matches = rnk.matchFundedStudentsToQuarterCourses_([s1, s2, s3], [twoSlotCourse]);
  assert.deepStrictEqual(matches, [0, -1, 0]);
});

test('7. computeWorkbenchAnalytics_ surfaces General Provisions accommodation hints for UNPLACED and Cross-Field Fallback funded students', () => {
  const cycle = { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' };
  const apps = [
    { Student_Email: 'bio_fb@uw.edu', First_Name: 'Bio', Last_Name: 'Fallback', Program: 'Biological Anthropology PhD', Prior_TA_Count: 7, Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'YES', Verified_Funded_WI: 'NO', Verified_Funded_SP: 'NO' },
    { Student_Email: 'bio_ok@uw.edu', First_Name: 'Bio', Last_Name: 'Matched', Program: 'Biological Anthropology PhD', Prior_TA_Count: 1, Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'YES', Verified_Funded_WI: 'NO', Verified_Funded_SP: 'NO' },
    { Student_Email: 'bio_unp@uw.edu', First_Name: 'Bio', Last_Name: 'Unplaced', Program: 'Biological Anthropology PhD', Prior_TA_Count: 0, Funding_Verification_Status: 'GPC_VERIFIED', Verified_Funded_AU: 'NO', Verified_Funded_WI: 'NO', Verified_Funded_SP: 'YES' },
    { Student_Email: 'open1@uw.edu', First_Name: 'Open', Last_Name: 'One', Program: 'Biological Anthropology PhD', Prior_TA_Count: 2 },
    { Student_Email: 'open2@uw.edu', First_Name: 'Open', Last_Name: 'Two', Program: 'Biological Anthropology PhD', Prior_TA_Count: 1 }
  ];
  const forecast = [
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'BIOA', displayCode: 'BIO A 201', normalizedCode: 'BIOA201', tasNeeded: 1 },
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'BIOA', displayCode: 'BIO A 351', normalizedCode: 'BIOA351', tasNeeded: 1 },
    { quarterKey: 'AU', quarterLabel: 'AUT27', prefixKey: 'ARCHY', displayCode: 'ARCHY 469', normalizedCode: 'ARCHY469', tasNeeded: 1 },
    { quarterKey: 'SP', quarterLabel: 'SPR28', prefixKey: 'BIOA', displayCode: 'BIO A 206', normalizedCode: 'BIOA206', tasNeeded: 2 },
    { quarterKey: 'SP', quarterLabel: 'SPR28', prefixKey: 'BIOA', displayCode: 'BIO A 459', normalizedCode: 'BIOA459', tasNeeded: 1 }
  ];
  const assignments = [
    { Quarter: 'AUT27', Course_Code: 'BIO A 201', Slot_Index: 1, TA_Name: 'Bio Matched', TA_Email: 'bio_ok@uw.edu', Guaranteed_Funding_Quarter: 'Yes', Credential_Strength: 'Satisfies', Assignment_Source: 'Guaranteed (Field Match)', Assignment_Status: 'PROPOSED' },
    { Quarter: 'AUT27', Course_Code: 'BIO A 351', Slot_Index: 1, TA_Name: 'Open One', TA_Email: 'open1@uw.edu', Guaranteed_Funding_Quarter: 'No', Credential_Strength: 'Satisfies', Assignment_Source: 'Open Pool', Assignment_Status: 'PROPOSED' },
    { Quarter: 'AUT27', Course_Code: 'ARCHY 469', Slot_Index: 1, TA_Name: 'Bio Fallback', TA_Email: 'bio_fb@uw.edu', Guaranteed_Funding_Quarter: 'Yes', Credential_Strength: 'Open Eligibility (No ASE Criteria)', Assignment_Source: 'Guaranteed (Fallback)', Assignment_Status: 'PROPOSED' },
    { Quarter: 'SPR28', Course_Code: 'BIO A 206', Slot_Index: 1, TA_Name: 'Bio Matched', TA_Email: 'bio_ok@uw.edu', Guaranteed_Funding_Quarter: 'Yes', Credential_Strength: 'Satisfies', Assignment_Source: 'Guaranteed (Field Match)', Assignment_Status: 'PROPOSED' },
    { Quarter: 'SPR28', Course_Code: 'BIO A 459', Slot_Index: 1, TA_Name: 'Open Two', TA_Email: 'open2@uw.edu', Guaranteed_Funding_Quarter: 'No', Credential_Strength: 'Satisfies', Assignment_Source: 'Open Pool', Assignment_Status: 'PROPOSED' }
  ];

  const an = rnk.computeWorkbenchAnalytics_(apps, assignments, forecast, cycle, []);
  const hints = an.guaranteedAccommodationHints;
  assert.strictEqual(hints.length, 2, 'Should flag UNPLACED and CROSS_FIELD_FALLBACK only (not Field Match)');

  // UNPLACED must appear before CROSS_FIELD_FALLBACK
  assert.strictEqual(hints[0].kind, 'UNPLACED');
  assert.strictEqual(hints[0].studentEmail, 'bio_unp@uw.edu');
  assert.strictEqual(hints[0].quarterLabel, 'SPR28');
  assert.strictEqual(hints[0].suggestions.length, 2, 'Should list unfilled BIO A 206 slot #2 first, then Open Pool BIO A 459 slot #1');
  assert.strictEqual(hints[0].suggestions[0].courseCode, 'BIO A 206');
  assert.strictEqual(hints[0].suggestions[0].slotIndex, 2);
  assert.strictEqual(hints[0].suggestions[0].isOpenSlot, true);
  assert.strictEqual(hints[0].suggestions[1].courseCode, 'BIO A 459');
  assert.strictEqual(hints[0].suggestions[1].currentHolderEmail, 'open2@uw.edu');

  assert.strictEqual(hints[1].kind, 'CROSS_FIELD_FALLBACK');
  assert.strictEqual(hints[1].studentEmail, 'bio_fb@uw.edu');
  assert.deepStrictEqual(hints[1].currentCourses, ['ARCHY 469']);
  assert.strictEqual(hints[1].suggestions.length, 1, 'Must suggest only non-funded same-prefix BIO A 351 (not funded BIO A 201 or cross-prefix ARCHY 469)');
  assert.strictEqual(hints[1].suggestions[0].courseCode, 'BIO A 351');
  assert.strictEqual(hints[1].suggestions[0].currentHolderEmail, 'open1@uw.edu');
});

test('8. WorkbenchPage.html wires #sumAccommodationHints, renderAccommodationHints, and openAccommodationDecisionModal', () => {
  const wbHtml = fs.readFileSync(path.resolve(__dirname, '../WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('id="sumAccommodationHints"'), 'WorkbenchPage.html must include #sumAccommodationHints container');
  assert(wbHtml.includes('function renderAccommodationHints()'), 'WorkbenchPage.html must define renderAccommodationHints()');
  assert(wbHtml.includes('function openAccommodationDecisionModal(hintIdx, sugIdx)'), 'WorkbenchPage.html must define openAccommodationDecisionModal()');
  assert(wbHtml.includes('an.guaranteedAccommodationHints') || wbHtml.includes('WB.analytics.guaranteedAccommodationHints'), 'WorkbenchPage.html must read guaranteedAccommodationHints');
});

console.log('\nSummary: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
