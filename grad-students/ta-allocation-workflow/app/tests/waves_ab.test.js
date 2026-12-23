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

const ase = require('../AseDocService.gs');
const fac = require('../FacultyUpdateService.gs');
const fnd = require('../FundingParser.gs');
global.effectiveFundedFlags_ = fnd.effectiveFundedFlags_;
global.computeGuaranteedFundingCoverage_ = fnd.computeGuaranteedFundingCoverage_;

const rnk = require('../RankingEngine.gs');
global.normCodeKey_ = rnk.normCodeKey_;

const eml = require('../EmailRenderer.gs');
global.escapeEmailHtml_ = eml.escapeEmailHtml_;
global.et_ = eml.et_;
global.eb_ = eml.eb_;
global.el_ = eml.el_;
global.epara_ = eml.epara_;
global.senderDisplayName_ = eml.senderDisplayName_;
global.renderTaAllocEmail_ = eml.renderTaAllocEmail_;

const mlr = require('../AssignmentMailer.gs');
global.firstNameOf_ = mlr.firstNameOf_;
global.quarterDisplayName_ = mlr.quarterDisplayName_;
global.formatContractStartDate_ = mlr.formatContractStartDate_;

const brg = require('../EvaluationBridge.gs');
global.normalizeTermForEval_ = brg.normalizeTermForEval_;

const stu = require('../StudentAppService.gs');
const rem = require('../TimesheetReminderService.gs');
const lnc = require('../LaunchService.gs');

const bookmarkletPath = path.resolve(__dirname, '../../../../bookmarklet-mygrad-table-audit.js');
const bm = require(bookmarkletPath);

const seedPath = path.resolve(__dirname, '../../data/seed_2027_28_bundle.json');
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running Waves A & B (Build Questions 1-6) Test Suite...\n');

// ---------------------------------------------------------------------------
// 0. Shared Schema & Config Contract (Waves A & B)
// ---------------------------------------------------------------------------
test('Shared Contract: Config.gs defines all 21 tabs, new Settings keys, and extended columns', () => {
  const tabs = Object.values(cfg.CONFIG.TABS).sort();
  const schemas = Object.keys(cfg.SHEET_SCHEMAS_).sort();
  assert.strictEqual(tabs.length, 28, 'Expected 28 tabs in CONFIG.TABS (including Wave AE Annual_Offers)');
  assert.deepStrictEqual(tabs, schemas, 'CONFIG.TABS and SHEET_SCHEMAS_ must match 1-to-1');

  assert.strictEqual(cfg.CONFIG.TABS.INCOMING_STUDENTS, 'Incoming_Students');
  assert.strictEqual(cfg.CONFIG.TABS.STUDENT_FUNDING_LEDGER, 'Student_Funding_Ledger');
  assert.strictEqual(cfg.CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL, 'Student_Transcript_Prefill');

  ['GPC_NAME', 'LEGACY_RESPONSES_SPREADSHEET_ID'].forEach(k => {
    assert(cfg.CONFIG[k] !== undefined, 'CONFIG must declare default key: ' + k);
  });

  const catCols = cfg.SHEET_SCHEMAS_.Criteria_Catalog;
  assert.strictEqual(catCols[catCols.length - 1], 'Match_Rule_JSON');
  const cycCols = cfg.SHEET_SCHEMAS_.Cycles;
  assert(cycCols.includes('Eval_Launch_AU') && cycCols.includes('Eval_Launch_WI') && cycCols.includes('Eval_Launch_SP'));
});

test('Shared Contract: QUARTER_END_DATES_ & isAdminEmail_() authorize rotating GPC_EMAIL', () => {
  assert.strictEqual(cfg.quarterEndIso_('AUT27'), '2027-12-17');
  assert.strictEqual(cfg.quarterEndIso_('WI 28'), '2028-03-17');
  assert.strictEqual(cfg.quarterEndIso_('Spring 2028'), '2028-06-09');
  assert(cfg.quarterEndDate_('AUT27') instanceof Date);

  const customSettings = {
    ADMIN_EMAILS: ['agp-advisor@uw.edu'],
    GPC_EMAIL: 'newgpc@uw.edu'
  };
  assert.strictEqual(cfg.isAdminEmail_('newgpc@uw.edu', customSettings), true);
  assert.strictEqual(cfg.isAdminEmail_('NEWGPC@UW.EDU', customSettings), true);
  assert.strictEqual(cfg.isAdminEmail_('agp-advisor@uw.edu', customSettings), true);
  assert.strictEqual(cfg.isAdminEmail_('student@uw.edu', customSettings), false);
});

// ---------------------------------------------------------------------------
// Q1: MyGrad Transcript Pre-Fill & Multi-Origin Bookmarklet (Zero Raw Grades)
// ---------------------------------------------------------------------------
test('Q1: bookmarklet multi-origin bridgeDecision supports string and array with strict origin checks', () => {
  const opener = { id: 'opener' };
  const grOrigin = 'https://n-gradreview-script.googleusercontent.com';
  const taOrigin = 'https://n-taalloc-script.googleusercontent.com';

  assert.strictEqual(bm.bridgeDecision(grOrigin, opener, opener, grOrigin), 'allow');
  assert.strictEqual(bm.bridgeDecision(taOrigin, opener, opener, [grOrigin, taOrigin]), 'allow');
  assert.strictEqual(bm.bridgeDecision(taOrigin, opener, opener, [grOrigin]), 'ask');
  assert.strictEqual(bm.bridgeDecision('https://evil.example.com', opener, opener, [grOrigin]), 'reject');
  assert.strictEqual(bm.bridgeDecision(taOrigin, {}, opener, [taOrigin]), 'reject');
  assert.strictEqual(bm.bridgeDecision(taOrigin, opener, null, [taOrigin]), 'reject');
});

test('Q1: seed_2027_28_bundle.json & SeedBootstrap.gs carry Match_Rule_JSON on all 45 criteria', () => {
  assert.strictEqual(seed.criteria_catalog.length, 45);
  let autoCount = 0;
  let suggestCount = 0;
  let selfCount = 0;
  seed.criteria_catalog.forEach(c => {
    assert(c.Match_Rule_JSON, 'Missing Match_Rule_JSON on ' + c.Criterion_ID);
    const parsed = JSON.parse(c.Match_Rule_JSON);
    if (parsed.kind === 'SELF_REPORT') selfCount++;
    else if (parsed.prefillMode === 'SUGGEST_CONFIRM') suggestCount++;
    else if (parsed.prefillMode === 'AUTO_CHECK') autoCount++;
  });
  assert.strictEqual(autoCount, 26);
  assert.strictEqual(suggestCount, 2);
  assert.strictEqual(selfCount, 17);

  const bootstrapSrc = fs.readFileSync(path.resolve(__dirname, '../SeedBootstrap.gs'), 'utf8');
  assert(bootstrapSrc.includes('"Match_Rule_JSON"'), 'SeedBootstrap.gs must include Match_Rule_JSON');
});

test('Q1: in-browser transcript rule evaluator enforces grade thresholds, exclusions, and zero grade leakage', () => {
  const seedRules = seed.criteria_catalog.map(c => ({
    criterionId: c.Criterion_ID,
    rule: JSON.parse(c.Match_Rule_JSON)
  }));

  const transcript = [
    { quarter: 'AUT2024', course: 'ANTH 565 A', credits: '5', grade: '3.9' },
    { quarter: 'WIN2025', course: 'ANTH 566 A', credits: '5', grade: '3.8' },
    { quarter: 'SPR2025', course: 'ANTH 567 A', credits: '5', grade: 'CR' },
    { quarter: 'AUT2025', course: 'ARCHY 535 A', credits: '5', grade: '3.9' },
    { quarter: 'AUT2025', course: 'ARCHY 499 A', credits: '5', grade: '4.0' }, // excluded independent study
    { quarter: 'WIN2026', course: 'ARCHY 372 A', credits: '5', grade: '3.8' }, // SUGGEST_CONFIRM (driver's license)
    { quarter: 'WIN2026', course: 'BIOST 511 A', credits: '4', grade: '3.4' }, // SUGGEST_CONFIRM (pre-quarter avail)
    { quarter: 'SPR2025', course: 'BIO A 459 A', credits: '5', grade: '3.4' }, // below 3.5 threshold!
    { quarter: 'SPR2025', course: 'BIO A 487 A', credits: '5', grade: 'W' },   // withdrawn!
    { quarter: 'AUT2025', course: 'ARCHY 101 A', credits: '5', grade: '2.5' }  // <400 passing (>=2.0)
  ];

  const matches = bm.evaluateTranscriptEligibilityRules(transcript, seedRules);
  const byId = {};
  matches.forEach(m => { byId[m.criterionId] = m; });

  assert.strictEqual(byId['CRIT-ANTH-08'].prefillMode, 'AUTO_CHECK');
  assert.strictEqual(byId['CRIT-ARCHY-06A'].prefillMode, 'AUTO_CHECK');
  assert.strictEqual(byId['CRIT-ARCHY-01B'].prefillMode, 'AUTO_CHECK');
  assert.strictEqual(byId['CRIT-ARCHY-07A'].prefillMode, 'SUGGEST_CONFIRM');
  assert.strictEqual(byId['CRIT-BIOA-02'].prefillMode, 'SUGGEST_CONFIRM');
  assert.strictEqual(byId['CRIT-BIOA-12A'], undefined, 'BIO A 459 grade 3.4 must fail 3.5 threshold');
  assert.strictEqual(byId['CRIT-BIOA-13'], undefined, 'Withdrawn BIO A 487 must not match');

  // Verify raw numeric grades never appear in exported evidenceText
  matches.forEach(m => {
    assert(!/\b[0-4]\.\d\b/.test(m.evidenceText), 'Raw numeric grade leaked into evidenceText: ' + m.evidenceText);
  });

  // Verify 499-only student does NOT satisfy ARCHY 400/500 upper-level rule
  const only499 = bm.evaluateTranscriptEligibilityRules(
    [{ quarter: 'AUT2025', course: 'ARCHY 499 A', credits: '5', grade: '4.0' }],
    seedRules
  );
  assert(!only499.some(m => m.criterionId === 'CRIT-ARCHY-02A'), 'ARCHY 499 must be excluded from CRIT-ARCHY-02A');
});

test('Q1: StudentAppService.normalizeTranscriptPrefillInput_ handles nested and flat payloads safely', () => {
  const norm = stu.normalizeTranscriptPrefillInput_([
    {
      email: 'StudentA@uw.edu',
      matchedCriteria: [
        { criterionId: 'CRIT-ANTH-08', prefillMode: 'AUTO_CHECK', evidenceText: 'ANTH 565 (AUT2024)' },
        { criterionId: 'CRIT-ARCHY-07A', prefillMode: 'SUGGEST_CONFIRM', evidenceText: 'ARCHY 372 (WIN2026)' },
        { criterionId: 'CRIT-BAD', prefillMode: 'UNKNOWN_MODE', evidenceText: 'ignored' }
      ]
    },
    { Student_Email: 'studenta@uw.edu', Criterion_ID: 'CRIT-ANTH-08', Prefill_Mode: 'AUTO_CHECK', Evidence_Text: 'Updated evidence' }
  ], '2027-04-01T00:00:00Z');

  assert.deepStrictEqual(norm.touchedEmails, ['studenta@uw.edu']);
  assert.strictEqual(norm.rows.length, 2);
  const anth08 = norm.rows.find(r => r.Criterion_ID === 'CRIT-ANTH-08');
  assert.strictEqual(anth08.Evidence_Text, 'Updated evidence');
});

// ---------------------------------------------------------------------------
// Q2: Year-Over-Year Eligibility Rollover & Criterion_ID Stability Fix
// ---------------------------------------------------------------------------
test('Q2: FacultyUpdateService.nextCriterionId_ avoids collisions with suffixed and retired IDs', () => {
  const cat = [
    { Criterion_ID: 'CRIT-ANTH-03A', Subfield: 'ANTH', Active: 'TRUE' },
    { Criterion_ID: 'CRIT-ANTH-03B', Subfield: 'ANTH', Active: 'TRUE' },
    { Criterion_ID: 'CRIT-ANTH-13', Subfield: 'ANTH', Active: 'FALSE' }, // retired!
    { Criterion_ID: 'CRIT-ARCHY-17', Subfield: 'ARCHY', Active: 'TRUE' }
  ];
  assert.strictEqual(fac.nextCriterionId_('ANTH', cat), 'CRIT-ANTH-14');
  assert.strictEqual(fac.nextCriterionId_('ARCHY', cat), 'CRIT-ARCHY-18');
  assert.strictEqual(fac.nextCriterionId_('BIO A', cat), 'CRIT-BIOA-01');
});

test('Q2 + Q1: resolveApplicationCriteriaPrefill_ handles rollover, wording updates, retired items, precedence, and active-cycle priority', () => {
  const catalog = [
    { Criterion_ID: 'CRIT-ANTH-06', Subfield: 'ANTH', Active: 'TRUE', Rendered_Label: 'ANTH 565 completed', Updated_At: '2026-01-01T00:00:00Z' },
    { Criterion_ID: 'CRIT-ANTH-02', Subfield: 'ANTH', Active: 'TRUE', Rendered_Label: 'Ethnographic methods v2 (updated)', Updated_At: '2027-02-01T00:00:00Z' },
    { Criterion_ID: 'CRIT-ANTH-01B', Subfield: 'ANTH', Active: 'TRUE', Rendered_Label: 'TA ANTH 203', Updated_At: '2026-01-01T00:00:00Z' },
    { Criterion_ID: 'CRIT-ARCHY-07A', Subfield: 'ARCHY', Active: 'TRUE', Rendered_Label: 'ARCHY 372 + license', Updated_At: '2026-01-01T00:00:00Z' },
    { Criterion_ID: 'CRIT-ANTH-99', Subfield: 'ANTH', Active: 'FALSE', Rendered_Label: 'Retired old criterion', Updated_At: '2027-01-15T00:00:00Z' }
  ];

  const baseApps = [
    { Application_ID: 'APP-2026-27-stu', Cycle_ID: '2026-27', Status: 'SUBMITTED', Submitted_At: '2026-05-01T00:00:00Z', Student_Email: 'stu@uw.edu', Program: 'Sociocultural PhD' },
    { Application_ID: 'APP-2026-27-draft', Cycle_ID: '2026-27', Status: 'DRAFT', Submitted_At: '', Student_Email: 'stu@uw.edu' }
  ];
  const baseElig = [
    { Application_ID: 'APP-2026-27-stu', Criterion_ID: 'CRIT-ANTH-06', Subfield: 'ANTH', Rendered_Label: 'ANTH 565 completed' },
    { Application_ID: 'APP-2026-27-stu', Criterion_ID: 'CRIT-ANTH-02', Subfield: 'ANTH', Rendered_Label: 'Ethnographic methods v1' },
    { Application_ID: 'APP-2026-27-stu', Criterion_ID: 'CRIT-ANTH-99', Subfield: 'ANTH', Rendered_Label: 'Retired old criterion' }
  ];

  const res = stu.resolveApplicationCriteriaPrefill_({
    email: 'stu@uw.edu',
    activeCycleId: '2027-28',
    applications: baseApps,
    applicationEligibility: baseElig,
    catalogRows: catalog,
    transcriptPrefillRows: [
      { Student_Email: 'stu@uw.edu', Criterion_ID: 'CRIT-ANTH-06', Prefill_Mode: 'AUTO_CHECK', Evidence_Text: 'ANTH 565 (AUT2025)' },
      { Student_Email: 'stu@uw.edu', Criterion_ID: 'CRIT-ARCHY-07A', Prefill_Mode: 'SUGGEST_CONFIRM', Evidence_Text: 'ARCHY 372 (WIN2026)' }
    ],
    priorHistory: [{ quarter: 'AUT2025', courseCode: 'ANTH 203' }]
  });

  assert.strictEqual(res.source, 'PREFILLED');
  assert.strictEqual(res.hasPrefilledCriteria, true);
  assert(res.selectedCriteriaIds.includes('CRIT-ANTH-06'));
  assert(res.selectedCriteriaIds.includes('CRIT-ANTH-02'));
  assert(res.selectedCriteriaIds.includes('CRIT-ANTH-01B'));
  assert(!res.selectedCriteriaIds.includes('CRIT-ANTH-99'), 'Retired criterion must NOT be pre-checked');
  assert(!res.selectedCriteriaIds.includes('CRIT-ARCHY-07A'), 'SUGGEST_CONFIRM criterion must NOT be auto-checked');
  assert(res.transcriptConfirmItems['CRIT-ARCHY-07A'], 'SUGGEST_CONFIRM prompt must be returned');

  // Badge precedence: TRANSCRIPT > PRIOR_TA > PRIOR_CYCLE
  assert.strictEqual(res.provenanceById['CRIT-ANTH-06'].primarySource, 'TRANSCRIPT');
  assert.strictEqual(res.provenanceById['CRIT-ANTH-01B'].primarySource, 'PRIOR_TA');
  assert.strictEqual(res.provenanceById['CRIT-ANTH-02'].primarySource, 'PRIOR_CYCLE');
  assert.strictEqual(res.provenanceById['CRIT-ANTH-02'].needsVerify, true);
  assert.strictEqual(res.priorPrefill.retiredItems.length, 1);
  assert.strictEqual(res.priorPrefill.retiredItems[0].criterionId, 'CRIT-ANTH-99');

  // Active-cycle saved draft ALWAYS wins over prior rollover
  const activeRes = stu.resolveApplicationCriteriaPrefill_({
    email: 'stu@uw.edu',
    activeCycleId: '2027-28',
    applications: baseApps.concat([{ Application_ID: 'APP-2027-28-stu', Cycle_ID: '2027-28', Status: 'DRAFT', Student_Email: 'stu@uw.edu' }]),
    applicationEligibility: baseElig.concat([{ Application_ID: 'APP-2027-28-stu', Criterion_ID: 'CRIT-ANTH-02' }]),
    catalogRows: catalog,
    transcriptPrefillRows: [],
    priorHistory: []
  });
  assert.strictEqual(activeRes.source, 'EXISTING_APP');
  assert.deepStrictEqual(activeRes.selectedCriteriaIds, ['CRIT-ANTH-02']);
});

// ---------------------------------------------------------------------------
// Q3: Automated Weekly Warm Timesheet Reminders
// ---------------------------------------------------------------------------
test('Q3: evaluateTimesheetReminderEligibility_ enforces all 5 checks, live eval shutoff, quarter end, and 6-day dedup', () => {
  const cycleRow = {
    Cycle_ID: '2027-28',
    Contract_Start_AU: '2027-09-16',
    Eval_Launch_AU: '2027-12-03'
  };
  const baseAsg = {
    Assignment_ID: 'ASG-1',
    Cycle_ID: '2027-28',
    Quarter: 'AUT27',
    Course_Code: 'ANTH 213',
    TA_Name: 'Zdena Koval',
    TA_Email: 'zdena@uw.edu',
    Assignment_Status: 'ACCEPTED',
    Contract_Start_Date: '16 Sep 27', // legacy string format also supported
    Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TS1/edit',
    Eval_Status: 'NOT_STARTED',
    Eval_Timesheet_Uploaded: 'NO'
  };
  const midQuarter = new Date('2027-10-15T16:00:00Z'); // Oct 15, 2027 9am PT

  // 1. Eligible active TA mid-quarter
  const ok = rem.evaluateTimesheetReminderEligibility_(baseAsg, { now: midQuarter, cycleRow, settings: { TIMESHEET_REMINDER_ENABLED: 'TRUE' } });
  assert.strictEqual(ok.eligible, true);
  assert.strictEqual(ok.reason, 'ELIGIBLE');

  // 2. Global toggle OFF
  const paused = rem.evaluateTimesheetReminderEligibility_(baseAsg, { now: midQuarter, cycleRow, settings: { TIMESHEET_REMINDER_ENABLED: 'FALSE' } });
  assert.strictEqual(paused.eligible, false);
  assert.strictEqual(paused.reason, 'REMINDERS_DISABLED');

  // 3. Unconfirmed OFFER_SENT / DECLINED skipped
  const proposed = rem.evaluateTimesheetReminderEligibility_(Object.assign({}, baseAsg, { Assignment_Status: 'OFFER_SENT' }), { now: midQuarter, cycleRow });
  assert.strictEqual(proposed.eligible, false);
  assert(proposed.reason.startsWith('STATUS_NOT_ACTIVE'));

  // 4. Before contract start skipped (ISO date check too)
  const beforeStart = rem.evaluateTimesheetReminderEligibility_(Object.assign({}, baseAsg, { Contract_Start_Date: '2027-09-16' }), {
    now: new Date('2027-09-10T16:00:00Z'), cycleRow
  });
  assert.strictEqual(beforeStart.eligible, false);
  assert.strictEqual(beforeStart.reason, 'BEFORE_CONTRACT_START');

  // 5. Primary shutoff: live TA_Evaluations moved to PROF_EVAL_PENDING
  const evalKey = rem.buildEvalLookupKey_('AUT27', 'ANTH 213', 'zdena@uw.edu');
  const evalStarted = rem.evaluateTimesheetReminderEligibility_(baseAsg, {
    now: midQuarter,
    cycleRow,
    evalByKey: { [evalKey]: { Status: 'PROF_EVAL_PENDING', _timesheetUploaded: false } }
  });
  assert.strictEqual(evalStarted.eligible, false);
  assert.strictEqual(evalStarted.reason, 'EVAL_STARTED:PROF_EVAL_PENDING');

  // 6. Primary shutoff: timesheet already uploaded in TA_Evaluations
  const tsUploaded = rem.evaluateTimesheetReminderEligibility_(baseAsg, {
    now: midQuarter,
    cycleRow,
    evalByKey: { [evalKey]: { Status: 'NOT_STARTED', _timesheetUploaded: true } }
  });
  assert.strictEqual(tsUploaded.eligible, false);
  assert.strictEqual(tsUploaded.reason, 'EVAL_TIMESHEET_UPLOADED');

  // 7. Configured Eval_Launch_AU cutoff & QUARTER_END_DATES_ fallback shutoff
  const pastLaunch = rem.evaluateTimesheetReminderEligibility_(baseAsg, { now: new Date('2027-12-03T18:00:00Z'), cycleRow });
  assert.strictEqual(pastLaunch.eligible, false);
  assert.strictEqual(pastLaunch.reason, 'PAST_EVAL_LAUNCH_DATE');

  const pastEnd = rem.evaluateTimesheetReminderEligibility_(baseAsg, {
    now: new Date('2027-12-20T18:00:00Z'),
    cycleRow: { Cycle_ID: '2027-28', Contract_Start_AU: '2027-09-16' }
  });
  assert.strictEqual(pastEnd.eligible, false);
  assert.strictEqual(pastEnd.reason, 'PAST_QUARTER_END');

  // 8. 6-day duplicate prevention via Email_Log
  const recentLog = [{ Timestamp: '2027-10-12T16:00:00Z', Template_Code: 'TS-REMINDER', Entity_ID: 'ASG-1', Status: 'SENT' }];
  const dup = rem.evaluateTimesheetReminderEligibility_(baseAsg, { now: midQuarter, cycleRow, emailLogRows: recentLog });
  assert.strictEqual(dup.eligible, false);
  assert.strictEqual(dup.reason, 'ALREADY_SENT_RECENTLY');

  // Re-eligible after 7 days (and ERROR rows do not block)
  const oldOrErrLog = [
    { Timestamp: '2027-10-07T16:00:00Z', Template_Code: 'TS-REMINDER', Entity_ID: 'ASG-1', Status: 'SENT' },
    { Timestamp: '2027-10-14T16:00:00Z', Template_Code: 'TS-REMINDER', Entity_ID: 'ASG-1', Status: 'ERROR' }
  ];
  const okAfter7 = rem.evaluateTimesheetReminderEligibility_(baseAsg, { now: midQuarter, cycleRow, emailLogRows: oldOrErrLog });
  assert.strictEqual(okAfter7.eligible, true);
});

test('Q3: composeTimesheetReminderEmail_ builds warm-ochre personal link email with rotating GPC identity and no CC', () => {
  const mail = rem.composeTimesheetReminderEmail_(
    { Assignment_ID: 'ASG-1', Quarter: 'AUT27', Course_Code: 'ANTH 213', TA_Name: 'Zdena Koval', TA_Email: 'zdena@uw.edu', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TS1/edit' },
    Object.assign({}, cfg.CONFIG, { GPC_NAME: 'Dr. Jordan Lee', GPC_EMAIL: 'jlee@uw.edu' })
  );
  assert.strictEqual(mail.templateCode, 'TS-REMINDER');
  assert.strictEqual(mail.to, 'zdena@uw.edu');
  assert.strictEqual(mail.cc, '');
  assert.strictEqual(mail.replyTo, 'jlee@uw.edu');
  assert(mail.senderName.includes('Dr. Jordan Lee'));
  assert(mail.htmlBody.includes('#8A5A00'));
  assert(mail.htmlBody.includes('https://docs.google.com/spreadsheets/d/TS1/edit'));
});

// ---------------------------------------------------------------------------
// Q4: GPC Launch Control Center, Tufte SVGs, Schedule Validation & ISO Dates
// ---------------------------------------------------------------------------
test('Q4: AssignmentMailer.formatContractStartDate_ formats ISO dates and preserves legacy strings', () => {
  assert.strictEqual(mlr.formatContractStartDate_('2027-12-16'), '16 Dec 27');
  assert.strictEqual(mlr.formatContractStartDate_('2027-09-16'), '16 Sep 27');
  assert.strictEqual(mlr.formatContractStartDate_('16 Dec 26'), '16 Dec 26');

  const email = mlr.composeAssignmentEmail_({
    Quarter: 'WIN28', Course_Code: 'ANTH 377', Instructor_Name: 'Prof X',
    Instructor_Email: 'px@uw.edu', TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu',
    Contract_Start_Date: '2027-12-16'
  }, { timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS/edit' });
  assert(email.body.includes('16 Dec 27'), 'ISO Contract_Start_Date must display cleanly as 16 Dec 27');
});

test('Q4: LaunchService date validation, defaults, Tufte inline SVGs, and 7-stage metrics', () => {
  const defs = lnc.defaultCycleDatesFor_('2027-28');
  assert.strictEqual(defs.contractStartAu, '2027-09-16');
  assert.strictEqual(defs.contractStartWi, '2027-12-16');
  assert.strictEqual(defs.contractStartSp, '2028-03-16');

  assert.strictEqual(lnc.toIsoDateOrEmpty_('16 Sep 27'), '2027-09-16');
  assert.strictEqual(lnc.validateCycleSchedule_({ facultyReviewOpen: '2027-03-10', facultyReviewDue: '2027-03-01' }).ok, false);
  const softWarn = lnc.validateCycleSchedule_({ facultyReviewOpen: '2027-02-01', facultyReviewDue: '2027-03-15', appOpenDate: '2027-03-01', appDueDate: '2027-04-01' });
  assert.strictEqual(softWarn.ok, true);
  assert.strictEqual(softWarn.warnings.length, 1);

  const bulletOk = lnc.buildMetricBulletSvg_(8, 10, { ariaLabel: 'Test 8/10' });
  assert(bulletOk.startsWith('<svg ') && bulletOk.includes('#4B2E83') && bulletOk.includes('role="img"'));
  const bulletAlert = lnc.buildMetricBulletSvg_(2, 10, { alert: true });
  assert(bulletAlert.includes('#4B2E83'), 'Wave L1 keeps uniform Husky Purple #4B2E83 bars');

  const spark = lnc.buildMetricSparklineSvg_([0, 1, 3, 2, 5]);
  assert(spark.startsWith('<svg ') && spark.includes('<polyline') && spark.includes('<circle'));

  const metrics = lnc.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v1.0' },
    courses: [{ Course_Code: 'ANTH 213', Active: 'TRUE', Summer_Only: 'FALSE' }],
    facultyRequests: [{ Cycle_ID: '2027-28', Course_Code: 'ANTH 213', Review_Status: 'CONFIRMED', Submitted_At: '2027-04-01T12:00:00Z' }],
    forecastCoverage: { checkedForecastCourses: 2, missingCourses: [{ course: 'ANTH 399' }], missingCriteria: [], allCovered: false },
    applications: [{ Cycle_ID: '2027-28', Status: 'SUBMITTED', Self_Funded_AU: 'YES', Funding_Verification_Status: 'GPC_VERIFIED' }],
    fundingLedger: [{ Cycle_ID: '2027-28', Verification_Status: 'NEEDS_REVIEW' }],
    assignments: [{ Cycle_ID: '2027-28', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'COMPLETED', Eval_Status: 'COMPLETED', Eval_Timesheet_Uploaded: 'YES' }],
    guaranteedCoverage: { totalObligations: 2, coveredCount: 1, uncoveredCount: 1, doubleBookedCount: 0, missingApplicationCount: 1, allCovered: false },
    emailLog: [{ Template_Code: 'TS-REMINDER', Status: 'SENT', Timestamp: '2027-10-15T16:00:00Z' }]
  });
  assert.strictEqual(metrics.stages.length, 7);
  // Wave F13: published v1.0 clears Stage 2 alert; unpublished v0.0 keeps Stage 2 alert active
  assert.strictEqual(metrics.stages[1].alert, false);
  const unpubMetrics = lnc.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v0.0' },
    forecastCoverage: { checkedForecastCourses: 2, missingCourses: [{ course: 'ANTH 399' }], missingCriteria: [], allCovered: false }
  });
  assert.strictEqual(unpubMetrics.stages[1].alert, true);
  assert.strictEqual(metrics.stages[3].alert, true);
  assert.strictEqual(metrics.drilldownBadges['ase-doc'], 'v1.0');
});

// ---------------------------------------------------------------------------
// Q5: Annual Roster Refresh, Incoming_Students CSV & Name Parser Fix
// ---------------------------------------------------------------------------
test('Q5: parseMyGradName_ fixes "Last, First Middle" splitting and infers Program/Seniority', () => {
  assert.deepStrictEqual(stu.parseMyGradName_('Marwick, Ben A.', ''), { firstName: 'Ben', lastName: 'Marwick', legalFirst: 'Ben' });
  assert.deepStrictEqual(stu.parseMyGradName_('García-López, María Elena', 'Mari'), { firstName: 'Mari', lastName: 'García-López', legalFirst: 'María' });
  assert.deepStrictEqual(stu.parseMyGradName_('Benjamin van der Berg', ''), { firstName: 'Benjamin', lastName: 'van der Berg', legalFirst: 'Benjamin' });
  // Guard against malformed MyGrad Preferred_First ("Last,First" or first token of a multi-word surname)
  assert.deepStrictEqual(stu.parseMyGradName_('Lujan Aranda,Maren', 'Lujan'), { firstName: 'Maren', lastName: 'Lujan Aranda', legalFirst: 'Maren' });
  assert.deepStrictEqual(stu.parseMyGradName_('Herbert,Tessa Maria', 'Herbert,Tessa'), { firstName: 'Tessa', lastName: 'Herbert', legalFirst: 'Tessa' });
  assert.deepStrictEqual(stu.parseMyGradName_('Saint Louis,Yveline Camille', 'Saint'), { firstName: 'Yveline', lastName: 'Saint Louis', legalFirst: 'Yveline' });

  assert.strictEqual(stu.inferProgramFromRoster_({ Program: 'PHD', Subfield: 'ARCHY' }), 'Archaeology PhD');
  assert.strictEqual(stu.inferProgramFromRoster_({ Program: 'PHD', Subfield: 'BIO A' }), 'Biological Anthropology PhD');
  assert.strictEqual(stu.inferProgramFromRoster_({ Program: 'MA', Subfield: 'ANTH' }), 'Anthropology MA / MAGH');
  assert.strictEqual(stu.inferSeniorityFromRoster_({ Candidacy_Date: '2026-05-12' }), 'PhD Candidate');
  assert.strictEqual(stu.inferSeniorityFromRoster_({ UW_Degrees: 'MA Anthropology 2025' }), 'Obtained UW MA');
  assert.strictEqual(stu.inferSeniorityFromRoster_({}), 'Pre-comprehensive');
});

test('Q5: LaunchService.parseIncomingStudentsCsv_ parses CSV/TSV with quoted "Last, First" and funding flags', () => {
  const csv = [
    'Email,Name,Program,Subfield,Funded_Quarters,Notes',
    'newstu@uw.edu,"Koval, Zdena M.",Sociocultural PhD,ANTH,"AU, WI",2-qtr admit',
    ',Jordan River,Archaeology PhD,ARCHY,ALL,Pending UW NetID'
  ].join('\n');
  const rows = lnc.parseIncomingStudentsCsv_(csv);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].First_Name, 'Zdena');
  assert.strictEqual(rows[0].Last_Name, 'Koval');
  assert.strictEqual(rows[0].Funded_AU, 'YES');
  assert.strictEqual(rows[0].Funded_WI, 'YES');
  assert.strictEqual(rows[0].Funded_SP, 'NO');
  assert.strictEqual(rows[0].NetID_Status, 'ACTIVE_UW');

  assert.strictEqual(rows[1].NetID_Status, 'PENDING_NETID');
  assert(rows[1].Email_Or_Pending_ID.startsWith('pending-'));
  assert.strictEqual(rows[1].Funded_AU, 'YES');
  assert.strictEqual(rows[1].Funded_WI, 'YES');
  assert.strictEqual(rows[1].Funded_SP, 'YES');
});

// ---------------------------------------------------------------------------
// Q6: Multi-Year Funding Offer Letter Parser & Guardrail Closure
// ---------------------------------------------------------------------------
test('Q6: extractDriveIdsFromUrlCell_ extracts unique Drive IDs across URL formats', () => {
  const cell = 'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123, https://drive.google.com/file/d/2ZyXwVuTsRqPoNmLkJiHgFeDcBa456/view https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123';
  const ids = fnd.extractDriveIdsFromUrlCell_(cell);
  assert.deepStrictEqual(ids, ['1AbCdEfGhIjKlMnOpQrStUvWxYz123', '2ZyXwVuTsRqPoNmLkJiHgFeDcBa456']);
});

test('Q6: parseMultiYearFundingLetter_ extracts multi-year mixed packages, 12-quarter durations, and partial years', () => {
  // 4-year mixed package (Year 1 Fellowship, Years 2-4 TA)
  const mixed = fnd.parseMultiYearFundingLetter_(
    'We are pleased to offer 4 years of guaranteed funding for 2025-26 through 2028-29. Year 1: Fellowship; Years 2-4: Teaching Assistant (three quarters each year).'
  );
  assert.strictEqual(mixed.entries.length, 4);
  assert.strictEqual(mixed.entries[0].cycleId, '2025-26');
  assert.strictEqual(mixed.entries[0].fundingType, 'FELLOWSHIP');
  assert.strictEqual(mixed.entries[1].fundingType, 'TA');
  assert.strictEqual(mixed.entries[3].cycleId, '2028-29');
  assert.strictEqual(mixed.status, 'NEEDS_REVIEW'); // MIXED flagged for GPC verification

  // Duration anchored by Entry_Quarter hint (12 quarters = 4 full years)
  const dur = fnd.parseMultiYearFundingLetter_(
    'Your admission includes 12 quarters of guaranteed Teaching Assistant funding.',
    'AUT2026'
  );
  assert.strictEqual(dur.entries.length, 4);
  assert.strictEqual(dur.entries[0].cycleId, '2026-27');
  assert.strictEqual(dur.entries[3].cycleId, '2029-30');
  assert.strictEqual(dur.status, 'AUTO_PARSED');

  // Partial quarters
  const partial = fnd.parseMultiYearFundingLetter_(
    'Guaranteed Teaching Assistant funding is approved for Autumn 2027 and Winter 2028.'
  );
  assert.strictEqual(partial.entries.length, 1);
  assert.deepStrictEqual({ au: partial.entries[0].au, wi: partial.entries[0].wi, sp: partial.entries[0].sp }, { au: true, wi: true, sp: false });
});

test('Q6 + Q5: resolveVerifiedFundingForStudent_ and 5-arg computeGuaranteedFundingCoverage_ close all funding blind spots', () => {
  const ledger = [
    { Ledger_ID: 'LED-1', Student_Email: 'missing@uw.edu', Student_Name: 'Missing Applicant', Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'NO', Funding_Type: 'TA', Archive_File_ID: 'FILE_ARC_1', Verification_Status: 'GPC_VERIFIED' },
    { Ledger_ID: 'LED-2', Student_Email: 'fellow@uw.edu', Student_Name: 'Fellow Student', Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES', Funding_Type: 'FELLOWSHIP', Verification_Status: 'GPC_VERIFIED' }
  ];
  const incoming = [
    { Cycle_ID: '2027-28', Email_Or_Pending_ID: 'newadmit@uw.edu', First_Name: 'New', Last_Name: 'Admit', Program: 'Archaeology PhD', Funded_AU: 'YES', Funded_WI: 'NO', Funded_SP: 'NO' }
  ];

  const vf = stu.resolveVerifiedFundingForStudent_('missing@uw.edu', '2027-28', ledger, null);
  assert.strictEqual(vf.verified, true);
  assert.strictEqual(vf.archiveFileId, 'FILE_ARC_1');
  assert.strictEqual(vf.fundedAU, true);
  assert.strictEqual(vf.fundedSP, false);

  const cov = fnd.computeGuaranteedFundingCoverage_([], [], { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }, ledger, incoming);
  assert.strictEqual(cov.allCovered, false);
  assert.strictEqual(cov.totalObligations, 3); // missing@uw.edu AU+WI + newadmit@uw.edu AU (FELLOWSHIP excluded!)
  assert.strictEqual(cov.missingApplicationCount, 3);
  assert(cov.missingApplicationItems.some(x => x.studentEmail === 'missing@uw.edu' && x.state === 'MISSING_APPLICATION'));
  assert(cov.missingApplicationItems.some(x => x.studentEmail === 'newadmit@uw.edu' && x.state === 'INCOMING_NOT_APPLIED'));
  assert(!cov.obligations.some(x => x.studentEmail === 'fellow@uw.edu'), 'Fellowship-only row must not require TA slot');
});

// ---------------------------------------------------------------------------
// Static Cross-Module Interface & Syntax Guards
// ---------------------------------------------------------------------------
test('Cross-module wiring guards: LaunchPage, LaunchService, SheetAdmin, and StudentAppService match contracts', () => {
  const launchHtml = fs.readFileSync(path.resolve(__dirname, '../LaunchPage.html'), 'utf8');
  const launchGs = fs.readFileSync(path.resolve(__dirname, '../LaunchService.gs'), 'utf8');
  const sheetAdminGs = fs.readFileSync(path.resolve(__dirname, '../SheetAdmin.gs'), 'utf8');
  const studentAppGs = fs.readFileSync(path.resolve(__dirname, '../StudentAppService.gs'), 'utf8');

  // verifyFundingLedgerRow payload must use au/wi/sp booleans matching FundingParser.gs
  assert(!/verifyFundingLedgerRow\s*\(\s*\{[^}]*fundedAu/.test(launchHtml), 'LaunchPage.html must pass au/wi/sp (not fundedAu) to verifyFundingLedgerRow');
  assert(/verifyFundingLedgerRow\s*\(\s*\{[^}]*\bau\s*:/.test(launchHtml), 'LaunchPage.html must pass au/wi/sp to verifyFundingLedgerRow');

  // Legacy import result must read FundingParser.gs actual keys (skippedAlreadyImported, needsReview, remaining)
  assert(launchHtml.includes('skippedAlreadyImported') && launchHtml.includes('needsReview') && launchHtml.includes('remaining'),
    'LaunchPage.html must read skippedAlreadyImported, needsReview, and remaining from importLegacyFundingLettersBatch');
  assert(sheetAdminGs.includes('skippedAlreadyImported') && sheetAdminGs.includes('needsReview') && sheetAdminGs.includes('remaining'),
    'SheetAdmin.gs must read skippedAlreadyImported, needsReview, and remaining from importLegacyFundingLettersBatch');

  // Quote-aware CSV fallback in LaunchPage.html (not naive ln.split(','))
  assert(!launchHtml.includes("ln.split(',')"), 'LaunchPage.html CSV fallback must handle quoted commas in Evidence_Text');

  // Both LaunchService and StudentAppService must wire ledger + incomingStudents into computeGuaranteedFundingCoverage_
  assert(launchGs.includes('computeGuaranteedFundingCoverage_(submittedApps, assignments, normalizedCycle, fundingLedger, incomingStudents)'),
    'LaunchService.gs must pass fundingLedger and incomingStudents to computeGuaranteedFundingCoverage_');
  assert(studentAppGs.includes('computeGuaranteedFundingCoverage_(') && studentAppGs.includes('STUDENT_FUNDING_LEDGER'),
    'StudentAppService.gs getWorkbenchData must pass ledger and incomingStudents to computeGuaranteedFundingCoverage_');
});

test('Syntax & HtmlService guards: all .gs files and bookmarklet compile cleanly; zero <?= JSON.stringify ?> in HTML', () => {
  const appDir = path.resolve(__dirname, '..');
  fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    new vm.Script(src, { filename: f });
  });
  new vm.Script(fs.readFileSync(bookmarkletPath, 'utf8'), { filename: 'bookmarklet-mygrad-table-audit.js' });

  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/<\?=\s*JSON\.stringify\s*\(/.test(src), f + ' must not use <?= JSON.stringify(...) ?>');
  });
});

console.log(`\nALL ${passed} WAVES A & B TESTS PASSED.`);
