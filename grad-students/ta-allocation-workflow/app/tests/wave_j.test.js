/**
 * Wave J Test Suite (Tasks J1-J8 + V8 Global Scope & UI Guards)
 *
 * Covers:
 *   J1: Richer MyGrad Fields (including On Approved Leave) on StudentProfilePage,
 *       EvaluationBridge (`evaluateStudentLeaveStatus_`, `parseMyGradSnapshotRow_`,
 *       `parseGradCoursesSafe_`, ASE 10-credit eligibility, MyGrad deep links),
 *       bookmarklet zero-cost Kendo grid fields, and `__MYGRAD_SNAPSHOT__` sentinel
 *       upsert & exclusion from eligibility prefill counts.
 *   J2: Legacy Manual Edit Import (`Ranked_Applicants_Manual_Edit`, `gid=1685914320`)
 *       + Forecast Year Filtering (`parseCycleAcademicYears_`, `filterForecastRowsForCycle_`,
 *       `filterWorkbenchForecastRowsForCycle_`, `normalizeLegacyQuarterToCycle_`,
 *       `parseLegacyManualEditRows_`, Safe Mode / dry-run guards).
 *   J3 & J4: UW Registrar `UW_QUARTER_CALENDAR_`, `computeAcademicQuarterStatus_()`,
 *       Launch header Quarter/Year/Week status (`#hdrAcademicStatus`), and End-of-Quarter
 *       TA Evaluations Step 6 spotlight (`#heroPushEvalBtn`, `#subEvalPush`) preserving
 *       sequential behavior on non-matching future cycles.
 *   J5: Every visible bookmarklet mention on LaunchPage & WorkbenchPage links directly
 *       to top-level README section anchors (`#mygrad-table-audit-bookmarklet`,
 *       `#time-schedule-sections-bookmarklet`, `#how-to-install-a-bookmarklet`).
 *   J6: Clear 3-step `#mygradSyncGuide` on LaunchPage replacing misleading non-existent
 *       "Click Send MyGrad IDs to App" copy.
 *   J7: Workbench Time Schedule modal bold green (`.ts-status-ok`) for success and red
 *       (`.ts-status-err`) for errors across both 1-click bridge and manual JSON paste.
 *   J8: Workbench Status column applies traffic-light fill color ONLY to `<select class="f-status">`,
 *       keeping `td.status-cell` clean white/neutral.
 *   Guards: Combined Apps Script V8 global scope across all 21 `.gs` files, strict
 *       single-tooltip compliance, Husky palette, zero `999px` pills, zero `<?= JSON.stringify(`,
 *       and clean `vm.Script` compilation.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const suiteRoot = path.resolve(appDir, '../..');
const repoRoot = path.resolve(appDir, '../../..');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const sa = require(path.join(appDir, 'SheetAdmin.gs'));
global.parseCycleAcademicYears_ = sa.parseCycleAcademicYears_;
global.filterForecastRowsForCycle_ = sa.filterForecastRowsForCycle_;

const ls = require(path.join(appDir, 'LaunchService.gs'));
global.formatRelativeAge_ = ls.formatRelativeAge_;
global.computeAcademicQuarterStatus_ = ls.computeAcademicQuarterStatus_;

const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
const ldi = require(path.join(appDir, 'LegacyDryRunImporter.gs'));
const stu = require(path.join(appDir, 'StudentAppService.gs'));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    console.error('  FAIL:', name);
    throw err;
  }
}

console.log('Running Wave J (J1-J8: MyGrad Leave/Record, Legacy Manual Edit & Forecast Filter, AU26 Eval Spotlight, Calendar Header, Bookmarklet Links, TS Status Colors & Dropdown-Only Status) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. J1: Bookmarklet zero-cost Kendo grid fields in studentFields & extractMyGradIdRows
// ---------------------------------------------------------------------------
test('J1: bookmarklet-mygrad-table-audit.js captures currentCredits, degLevel, advisorChair & optional grid snapshot fields', () => {
  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  assert(bkSrc.includes('currentCredits:'), 'studentFields must include currentCredits');
  assert(bkSrc.includes('degLevel:'), 'studentFields must include degLevel');
  assert(bkSrc.includes('advisorChair:'), 'studentFields must include advisorChair');

  // Execute extractMyGradIdRows and studentFields in a sandbox via the bookmarklet's exports
  const bkMod = require(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'));
  if (typeof bkMod.extractMyGradIdRows === 'function') {
    const rows = bkMod.extractMyGradIdRows([
      {
        EmailUCS: 'carly@uw.edu',
        SystemKey: '987654',
        StudentName: 'Nguyen, Carly',
        CurrentCredits: 10,
        DegLevel: 'Doctoral',
        AdvisorChair: 'Marwick, Ben',
        LeaveEndsQtr: 'WTR',
        LeaveEndsYr: '2027',
        GPA: 3.92
      }
    ]);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].email, 'carly@uw.edu');
    assert.strictEqual(rows[0].mygradId, '987654');
    assert.strictEqual(rows[0].currentCredits, '10');
    assert.strictEqual(rows[0].degLevel, 'Doctoral');
    assert.strictEqual(rows[0].advisorChair, 'Marwick, Ben');
    assert.strictEqual(rows[0].leaveEnds, 'WIN2027');
  } else {
    assert(bkSrc.includes('extractMyGradIdRows') && bkSrc.includes('AdvisorChair') && bkSrc.includes('CurrentCredits'));
  }
});

// ---------------------------------------------------------------------------
// 2. J1: EvaluationBridge.evaluateStudentLeaveStatus_ (ON_LEAVE, PRIOR_LEAVE, ACTIVE)
// ---------------------------------------------------------------------------
test('J1: evaluateStudentLeaveStatus_ detects ON_LEAVE via Status or active/future Leave_Ends, PRIOR_LEAVE, and ACTIVE', () => {
  // Status explicitly ON_LEAVE
  const byStatus = eb.evaluateStudentLeaveStatus_('ON_LEAVE', 'WIN2027', '2026-12-04');
  assert.strictEqual(byStatus.isOnApprovedLeave, true);
  assert.strictEqual(byStatus.leaveState, 'ON_LEAVE');
  assert.strictEqual(byStatus.leaveEnds, 'WIN2027');
  assert(byStatus.leaveLabel.includes('WIN2027'));

  // Status ACTIVE but Leave_Ends is current/future quarter -> ON_LEAVE
  const byFutureLeave = eb.evaluateStudentLeaveStatus_('ACTIVE', 'AUT2026', '2026-12-04');
  assert.strictEqual(byFutureLeave.isOnApprovedLeave, true);
  assert.strictEqual(byFutureLeave.leaveState, 'ON_LEAVE');

  // Prior leave ended before current quarter -> PRIOR_LEAVE
  const prior = eb.evaluateStudentLeaveStatus_('ACTIVE', 'SPR2026', '2026-12-04');
  assert.strictEqual(prior.isOnApprovedLeave, false);
  assert.strictEqual(prior.leaveState, 'PRIOR_LEAVE');
  assert(prior.leaveLabel.includes('SPR2026'));

  // No leave -> ACTIVE
  const active = eb.evaluateStudentLeaveStatus_('ACTIVE', '', '2026-12-04');
  assert.strictEqual(active.isOnApprovedLeave, false);
  assert.strictEqual(active.leaveState, 'ACTIVE');
});

// ---------------------------------------------------------------------------
// 3. J1: parseMyGradSnapshotRow_, parseGradCoursesSafe_ (strips grades), ASE 10-credit & MyGrad deep links
// ---------------------------------------------------------------------------
test('J1: EvaluationBridge parses __MYGRAD_SNAPSHOT__, strips grades from Courses_JSON, computes ASE 10-credit status & deep links', () => {
  const snap = eb.parseMyGradSnapshotRow_([
    {
      Student_Email: 'carly@uw.edu',
      Criterion_ID: '__MYGRAD_SNAPSHOT__',
      Prefill_Mode: 'MYGRAD_SNAPSHOT',
      Evidence_Text: JSON.stringify({ currentCredits: '8', degLevel: 'Doctoral', advisorChair: 'Marwick, Ben', leaveEnds: 'WIN2027' }),
      Synced_At: '2026-12-04T10:00:00Z'
    }
  ]);
  assert.strictEqual(snap.found, true);
  assert.strictEqual(snap.currentCredits, '8');
  assert.strictEqual(snap.advisorChair, 'Marwick, Ben');

  const safeCourses = eb.parseGradCoursesSafe_(JSON.stringify([
    { quarter: 'AUT2026', course: 'ARCHY 535', title: 'Geoarchaeology', credits: 5, grade: '4.0', numericGrade: 4.0 }
  ]));
  assert.strictEqual(safeCourses.length, 1);
  assert.strictEqual(safeCourses[0].course, 'ARCHY 535');
  assert.strictEqual(safeCourses[0].grade, undefined, 'Raw numeric grade must be stripped');
  assert.strictEqual(safeCourses[0].numericGrade, undefined, 'numericGrade must be stripped');

  const profile = eb.aggregateStudentProfile_('carly@uw.edu', {
    applications: [],
    assignments: [],
    taEvaluations: [],
    offers: [],
    transcriptPrefill: [
      { Student_Email: 'carly@uw.edu', Criterion_ID: '__MYGRAD_ID__', MyGrad_ID: '112233', Synced_At: '2026-12-04T10:00:00Z' },
      {
        Student_Email: 'carly@uw.edu',
        Criterion_ID: '__MYGRAD_SNAPSHOT__',
        Prefill_Mode: 'MYGRAD_SNAPSHOT',
        MyGrad_ID: '112233',
        Evidence_Text: JSON.stringify({ currentCredits: '8', degLevel: 'Doctoral', advisorChair: 'Marwick, Ben' }),
        Synced_At: '2026-12-04T10:00:00Z'
      }
    ],
    gradStudents: [
      {
        Email: 'carly@uw.edu', Name: 'Nguyen, Carly', Program: 'PHD', Subfield: 'ARCHY',
        Status: 'ON_LEAVE', Leave_Ends: 'WIN2027', Entry_Quarter: 'AUT2024',
        UW_Degrees: 'MA 2026', Courses_JSON: JSON.stringify([{ quarter: 'AUT2026', course: 'ARCHY 535', title: 'Geo', credits: 5, grade: '3.9' }])
      }
    ],
    todayIso: '2026-12-04'
  });

  assert.strictEqual(profile.gradRecord.leaveStatus.isOnApprovedLeave, true);
  assert.strictEqual(profile.gradRecord.currentCredits, 8);
  assert.strictEqual(profile.gradRecord.aseCreditEligibility, 'Below 10-credit ASE TA minimum');
  assert.strictEqual(profile.gradRecord.mygradAdvisorChair, 'Marwick, Ben');
  assert.strictEqual(profile.gradRecord.recentCourses.length, 1);
  assert.strictEqual(profile.gradRecord.recentCourses[0].grade, undefined);
  assert(profile.mygradCommitteeUrl.includes('committee/index?id=112233'), 'Wave Q1 uses /committee/index?id= for MyGrad committee link');
  assert(profile.mygradRequestsUrl.includes('request/list.aspx') && profile.mygradRequestsUrl.includes('id=112233'));
  assert(profile.mygradMastersUrl.includes('master/list.aspx') && profile.mygradMastersUrl.includes('id=112233'));
});

// ---------------------------------------------------------------------------
// 4. J1 Companion: __MYGRAD_SNAPSHOT__ extraction & exclusion from eligibility prefill counts
// ---------------------------------------------------------------------------
test('J1 Companion: __MYGRAD_SNAPSHOT__ sentinel is saved cleanly and excluded from eligibility prefill counts in LaunchService & StudentAppService', () => {
  const extracted = ls.extractMyGradSnapshotObject_({
    email: 'carly@uw.edu',
    currentCredits: '10',
    degLevel: 'Doctoral',
    advisorChair: 'Marwick, Ben',
    leaveEnds: 'WIN2027'
  });
  assert(extracted && extracted.currentCredits === '10' && extracted.advisorChair === 'Marwick, Ben');
  assert.strictEqual(ls.extractMyGradSnapshotObject_({ email: 'empty@uw.edu', mygradId: '123' }), null);

  // StudentAppService.resolveApplicationCriteriaPrefill_ must ignore __MYGRAD_SNAPSHOT__
  const resolved = stu.resolveApplicationCriteriaPrefill_({
    email: 'carly@uw.edu',
    activeCycleId: '2026-27-DRYRUN',
    applications: [],
    applicationEligibility: [],
    catalogRows: [{ Criterion_ID: 'CRIT-ANTH-01A', Active: 'TRUE', Prompt_Text: 'Completed ANTH 503' }],
    criteriaBySubfield: { ANTH: [{ criterionId: 'CRIT-ANTH-01A', promptText: 'Completed ANTH 503' }] },
    transcriptPrefillRows: [
      { Student_Email: 'carly@uw.edu', Criterion_ID: '__MYGRAD_ID__', Prefill_Mode: 'ID_ONLY' },
      { Student_Email: 'carly@uw.edu', Criterion_ID: '__MYGRAD_SNAPSHOT__', Prefill_Mode: 'MYGRAD_SNAPSHOT', Evidence_Text: '{"currentCredits":"10"}' },
      { Student_Email: 'carly@uw.edu', Criterion_ID: 'CRIT-ANTH-01A', Prefill_Mode: 'AUTO_CHECK', Evidence_Text: 'ANTH 503' }
    ],
    priorHistory: []
  });
  assert.deepStrictEqual(resolved.selectedCriteriaIds, ['CRIT-ANTH-01A']);
  assert(!resolved.selectedCriteriaIds.includes('__MYGRAD_SNAPSHOT__'));

  // LaunchService.buildLaunchFreshness_ must ignore __MYGRAD_SNAPSHOT__ for transcriptPrefillSyncedAt
  const fr = ls.buildLaunchFreshness_({
    transcriptPrefill: [
      { Student_Email: 'carly@uw.edu', Criterion_ID: '__MYGRAD_SNAPSHOT__', MyGrad_ID: '112233', Synced_At: '2026-12-04T12:00:00Z' }
    ]
  }, Date.parse('2026-12-04T13:00:00Z'));
  assert.strictEqual(fr.transcriptPrefillSyncedAt, '', '__MYGRAD_SNAPSHOT__ must not count as eligibility prefill');
  assert.strictEqual(fr.mygradIdsSyncedAt, '2026-12-04T12:00:00Z');
});

// ---------------------------------------------------------------------------
// 5. J1 UI: StudentProfilePage.html renders #mygradRecordCard & Approved Leave header status
// ---------------------------------------------------------------------------
test('J1 UI: StudentProfilePage.html renders #mygradRecordCard, Approved Leave status, 10-credit status, and MyGrad links', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  [
    'id="mygradRecordCard"',
    'MyGrad Academic &amp; Enrollment Record',
    'Approved Leave Status',
    'Current Quarter Credits',
    'Degree Level &amp; Entry',
    'MyGrad Advisor / Chair',
    'UW Degrees on Record',
    'Committee Formation',
    'Direct MyGrad Links',
    'mygradCommitteeUrl',
    'mygradRequestsUrl',
    'aseCreditEligibility',
    'recentCourses',
    'grades omitted'
  ].forEach(tok => assert(html.includes(tok), 'StudentProfilePage.html missing J1 token: ' + tok));
});

// ---------------------------------------------------------------------------
// 6. J2: Forecast year filtering (SheetAdmin + StudentAppService)
// ---------------------------------------------------------------------------
test('J2: parseCycleAcademicYears_ and filterForecastRowsForCycle_ isolate 2026-27-DRYRUN from 2027-28 rows', () => {
  const dryCycle = { Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const yrs = sa.parseCycleAcademicYears_(dryCycle);
  assert.strictEqual(yrs.AU, 2026);
  assert.strictEqual(yrs.WI, 2027);
  assert.strictEqual(yrs.SP, 2027);

  const rawForecast = [
    { Quarter: 'Autumn', Year: 2026, Prefix: 'ANTH', Course: '213', TA: 2 },
    { Quarter: 'Winter', Year: 2027, Prefix: 'ARCHY', Course: '205', TA: 1 },
    { Quarter: 'Spring', Year: 2027, Prefix: 'BIO A', Course: '201', TA: 1 },
    { Quarter: 'Autumn', Year: 2027, Prefix: 'ANTH', Course: '999', TA: 3 },
    { Quarter: 'Winter', Year: 2028, Prefix: 'ARCHY', Course: '999', TA: 2 }
  ];
  const filtered = sa.filterForecastRowsForCycle_(rawForecast, dryCycle);
  assert.strictEqual(filtered.length, 3, 'Must exclude 2027-28 rows from 2026-27-DRYRUN');
  assert.deepStrictEqual(filtered.map(r => r.Prefix + ' ' + r.Course), ['ANTH 213', 'ARCHY 205', 'BIO A 201']);
  assert.strictEqual(yrs.labels.AU, 'AUT26');
  assert.strictEqual(yrs.labels.WI, 'WIN27');
  assert.strictEqual(yrs.labels.SP, 'SPR27');

  // Fallback when NO row has a parseable Year -> keep all rows
  const noYearRows = [{ Quarter: 'Autumn', Prefix: 'ANTH', Course: '101', TA: 1 }];
  assert.strictEqual(sa.filterForecastRowsForCycle_(noYearRows, dryCycle).length, 1);

  // StudentAppService wrapper parity
  const wbFiltered = stu.filterWorkbenchForecastRowsForCycle_(rawForecast, dryCycle);
  assert.strictEqual(wbFiltered.length, 3);
});

// ---------------------------------------------------------------------------
// 7. J2: LegacyDryRunImporter quarter normalization & Ranked_Applicants_Manual_Edit parser
// ---------------------------------------------------------------------------
test('J2: normalizeLegacyQuarterToCycle_ and parseLegacyManualEditRows_ preserve AU26/WI27/SP27, Notes, slots & dedupe', () => {
  const dryCycle = { Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  assert.strictEqual(ldi.normalizeLegacyQuarterToCycle_('AU 2026', dryCycle), 'AUT26');
  assert.strictEqual(ldi.normalizeLegacyQuarterToCycle_('AUT26', dryCycle), 'AUT26');
  assert.strictEqual(ldi.normalizeLegacyQuarterToCycle_('WI 2027', dryCycle), 'WIN27');
  assert.strictEqual(ldi.normalizeLegacyQuarterToCycle_('Spring 2027', dryCycle), 'SPR27');

  const rawValues = [
    [
      'Quarter', 'Course', 'Title', 'TAs_Needed', 'Rank', 'Applicant_Name', 'Email',
      'Program', 'Guaranteed_Funding', 'Appointment_Status', 'Assignment_Type',
      'Credential_Strength', 'C_Rank_Group', 'TA_Quarters_History', 'Seniority',
      'Readiness_D1', 'ACM_Score_D2', 'CV_Status_D3', 'Transcript_Status_D4',
      'Matched_Criteria', 'Course_Familiarity', 'Notes'
    ],
    [
      'AU 2026', 'ANTH 213', 'Anthropology and Sport', 2, 1, 'Carly Nguyen', 'cnguyen@uw.edu',
      'PhD', 'Yes', 'Appointed', 'Pass 1A', 'SATISFIES', 'C.2', 2, 'Year 3',
      'Ready', 4.6, 'Submitted', 'Verified', 'CRIT-ANTH-01A', 'High', 'Confirmed with Prof. Marwick'
    ],
    // Duplicate appointed row for same (AUT26, ANTH 213, cnguyen@uw.edu) -> deduplicated
    [
      'AUT26', 'ANTH 213', 'Anthropology and Sport', 2, 1, 'Carly Nguyen', 'cnguyen@uw.edu',
      'PhD', 'Yes', 'Appointed', 'Pass 1A', 'SATISFIES', 'C.2', 2, 'Year 3',
      'Ready', 4.6, 'Submitted', 'Verified', 'CRIT-ANTH-01A', 'High', 'Duplicate row'
    ],
    // Second slot on same course
    [
      'AU 2026', 'ANTH 213', 'Anthropology and Sport', 2, 2, 'Alex Kim', 'akim@uw.edu',
      'PhD', 'No', 'Appointed', 'Pass 1B', 'RELEVANT', 'C.3', 1, 'Year 2',
      'Ready', 4.4, 'Submitted', 'Verified', 'CRIT-ANTH-02', 'Medium', 'Second slot'
    ],
    // Waitlisted -> rankedRows ONLY, not assignmentRows
    [
      'WI 2027', 'ARCHY 205', 'Principles of Archaeology', 1, 2, 'Sam Lee', 'slee@uw.edu',
      'MA', 'No', 'Waitlisted', '', 'RELEVANT', 'C.4', 0, 'Year 1',
      'Ready', '', 'Submitted', 'Verified', '', 'Low', 'Backup option'
    ],
    // Appointed in Spring 2027
    [
      'SP 2027', 'BIO A 201', 'Principles of Bio Anthro', 1, 1, 'Pat Cruz', 'pcruz@uw.edu',
      'PhD', 'Yes', 'Appointed', 'Manual Swap', 'SATISFIES', 'C.2', 3, 'Year 4',
      'Ready', 4.8, 'Submitted', 'Verified', 'CRIT-BIOA-01', 'High', 'Requested by instructor'
    ]
  ];

  const parsed = ldi.parseLegacyManualEditRows_(rawValues, { cycle: dryCycle, cycleId: '2026-27-DRYRUN' });
  assert.strictEqual(parsed.rankedRows.length, 5);
  assert.strictEqual(parsed.assignmentRows.length, 3, 'Must appoint 3 unique rows (deduping duplicate and excluding Waitlisted)');
  assert.strictEqual(parsed.byQuarter.AUT26, 2);
  assert.strictEqual(parsed.byQuarter.SPR27, 1);
  assert.strictEqual(parsed.notesPreserved, 3);

  const au1 = parsed.assignmentRows[0];
  const au2 = parsed.assignmentRows[1];
  const sp1 = parsed.assignmentRows[2];
  assert.strictEqual(au1.Quarter, 'AUT26');
  assert.strictEqual(au1.Slot_Index, 1);
  assert.strictEqual(au1.Contract_Start_Date, '2026-09-16');
  assert.strictEqual(au1.GPC_Notes, 'Confirmed with Prof. Marwick');
  assert.strictEqual(au2.Slot_Index, 2);
  assert.strictEqual(sp1.Quarter, 'SPR27');
  assert.strictEqual(sp1.Contract_Start_Date, '2027-03-16');
  assert.strictEqual(sp1.GPC_Notes, 'Requested by instructor');

  // Verify Safe Mode lock, non-dry-run refusal, gid=1685914320 fallback, and importLegacyDryRunCycle preference
  const ldiSrc = fs.readFileSync(path.join(appDir, 'LegacyDryRunImporter.gs'), 'utf8');
  assert(ldiSrc.includes('1685914320'), 'Must support gid=1685914320 fallback');
  assert(ldiSrc.includes('Ranked_Applicants_Manual_Edit'));
  assert(ldiSrc.includes('Cannot overwrite the live academic year'));
  assert(ldiSrc.includes("upsertSetting_('SAFE_MODE_EMAIL_ONLY', 'TRUE'"));
  assert(ldiSrc.includes('IMPORT_LEGACY_MANUAL_EDIT'));

  const saSrc = fs.readFileSync(path.join(appDir, 'SheetAdmin.gs'), 'utf8');
  assert(saSrc.includes('menuImportLegacyManualEdit_') && saSrc.includes('Import Legacy Manual Edit (AU26-SP27)'));
});

// ---------------------------------------------------------------------------
// 8. J4: UW_QUARTER_CALENDAR_ parity with Grad Review CoreDates.gs & computeAcademicQuarterStatus_
// ---------------------------------------------------------------------------
test('J4: Config.UW_QUARTER_CALENDAR_ matches Grad Review CoreDates.gs and computeAcademicQuarterStatus_ computes Week 10/11, Finals, Break, Mid-Quarter', () => {
  const coreDatesSrc = fs.readFileSync(path.join(suiteRoot, 'grad-progress-review-workflow/app/CoreDates.gs'), 'utf8');
  ['AUT2026', 'WIN2027', 'SPR2027', 'AUT2027', 'WIN2028', 'SPR2028', 'AUT2028', 'WIN2029', 'SPR2029'].forEach(q => {
    assert(Array.isArray(cfg.UW_QUARTER_CALENDAR_[q]), 'Missing UW_QUARTER_CALENDAR_ entry for ' + q);
    assert(coreDatesSrc.includes(q + ": ['" + cfg.UW_QUARTER_CALENDAR_[q][0] + "'"), 'Date mismatch vs CoreDates.gs for ' + q);
  });

  const dryCycle = { Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };

  const dec4 = ls.computeAcademicQuarterStatus_('2026-12-04', dryCycle);
  assert.strictEqual(dec4.quarterCode, 'AUT2026');
  assert.strictEqual(dec4.quarterShort, 'AUT26');
  assert.strictEqual(dec4.weekNumber, 10);
  assert.strictEqual(dec4.totalInstructionWeeks, 11);
  assert.strictEqual(dec4.weekLabel, 'Week 10 of 11');
  assert.strictEqual(dec4.headerSummary, 'Autumn 2026 · Week 10 of 11');
  assert.strictEqual(dec4.isEvalWindow, true);
  assert.strictEqual(dec4.evalWindowQuarter, 'AUT26');
  assert.strictEqual(dec4.matchesActiveCycle, true);

  const finals = ls.computeAcademicQuarterStatus_('2026-12-15', dryCycle);
  assert.strictEqual(finals.phase, 'FINALS_WEEK');
  assert.strictEqual(finals.weekLabel, 'Finals Week');
  assert.strictEqual(finals.isEvalWindow, true);

  const midWinter = ls.computeAcademicQuarterStatus_('2027-02-01', dryCycle);
  assert.strictEqual(midWinter.quarterCode, 'WIN2027');
  assert.strictEqual(midWinter.weekLabel, 'Week 5 of 10');
  assert.strictEqual(midWinter.isEvalWindow, false);

  const futureCycle = { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' };
  const nonMatch = ls.computeAcademicQuarterStatus_('2026-12-04', futureCycle);
  assert.strictEqual(nonMatch.matchesActiveCycle, false);
});

// ---------------------------------------------------------------------------
// 9. J3: LaunchService spotlights Step 6 during active-cycle eval window & preserves sequential order otherwise
// ---------------------------------------------------------------------------
test('J3: computeTaskLifecycleState_ and computeLifecycleStageState_ spotlight Step 6 during AU26 eval window without disturbing future cycles', () => {
  const dryCycle = { Cycle_ID: '2026-27-DRYRUN', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const sampleTasks = [
    { key: 'prepareCycle', stepNumber: 0, stepLabel: 'Step 0', title: 'Prepare Cycle', done: 4, total: 4, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'launch' },
    { key: 'facultyReview', stepNumber: 1, stepLabel: 'Step 1', title: 'Faculty Review', done: 40, total: 40, pending: 0, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'curation' },
    { key: 'forecastCoverage', stepNumber: 2, stepLabel: 'Step 2', title: 'Publish ASE', isPublished: true, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'curation' },
    { key: 'applicationsAndFunding', stepNumber: 3, stepLabel: 'Step 3', title: 'Student Apps', submittedCount: 25, done: 25, total: 25, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' },
    { key: 'rankAndSendOffers', stepNumber: 4, stepLabel: 'Step 4', title: 'Rank & Send Offers', done: 10, acceptedCount: 10, offersOutCount: 5, total: 15, ratio: 0.67, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' },
    { key: 'jobDescriptions', stepNumber: 5, stepLabel: 'Step 5', title: 'Job Descriptions', done: 6, total: 15, ratio: 0.4, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' },
    { key: 'evaluationsAndTimesheets', stepNumber: 6, stepLabel: 'Step 6', title: 'Evals & Timesheets', done: 0, total: 10, ratio: 0, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' }
  ];

  // Active cycle during AU26 eval window (2026-12-04) -> Step 6 spotlighted as current!
  const evalState = ls.computeTaskLifecycleState_(sampleTasks, dryCycle, '2026-12-04', []);
  assert.strictEqual(evalState.currentTask.key, 'evaluationsAndTimesheets');
  assert.strictEqual(evalState.currentTask.isEvalWindowActive, true);
  assert.strictEqual(evalState.currentTask.evalWindowQuarter, 'AUT26');
  assert(evalState.currentTask.title.includes('Autumn 2026') && evalState.currentTask.title.includes('Send TA Evaluations'));
  assert(evalState.currentTask.primaryActionLabel.includes('AUT26'));

  // Future non-matching cycle (2027-28 on 2026-12-04) -> stays sequential at Step 4!
  const futureCycle = { Cycle_ID: '2027-28', Published_Version: 'v1.0', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' };
  const seqState = ls.computeTaskLifecycleState_(sampleTasks, futureCycle, '2026-12-04', []);
  assert.strictEqual(seqState.currentTask.key, 'rankAndSendOffers');
  assert(!seqState.currentTask.isEvalWindowActive);

  // LaunchPage UI elements for J3 & J4 (Wave O4 removed #heroPushEvalBtn; #subEvalPush auto-expands and holds eval push controls)
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  ['id="subEvalPush"', 'id="subDryRunImport"', 'pushQuarterFromLaunch('].forEach(tok => {
    assert(launchHtml.includes(tok), 'LaunchPage.html missing J3/J4 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 10. J5: Bookmarklet mentions on LaunchPage & WorkbenchPage link to exact top-level README anchors
// ---------------------------------------------------------------------------
test('J5: LaunchPage and WorkbenchPage link every bookmarklet mention to verified top-level README section anchors', () => {
  const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
  assert(/^### How to install a bookmarklet:$/m.test(readme));
  assert(/^## MyGrad Table Audit Bookmarklet$/m.test(readme));
  assert(/^## Time Schedule Sections Bookmarklet$/m.test(readme));

  assert.strictEqual(cfg.BOOKMARKLET_README_URLS_.installGuide, 'https://github.com/benmarwick/uw-anthro-web-helpers#how-to-install-a-bookmarklet');
  assert.strictEqual(cfg.BOOKMARKLET_README_URLS_.mygradTableAudit, 'https://github.com/benmarwick/uw-anthro-web-helpers#mygrad-table-audit-bookmarklet');
  assert.strictEqual(cfg.BOOKMARKLET_README_URLS_.timeScheduleSections, 'https://github.com/benmarwick/uw-anthro-web-helpers#time-schedule-sections-bookmarklet');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('https://github.com/benmarwick/uw-anthro-web-helpers#mygrad-table-audit-bookmarklet'));
  assert(launchHtml.includes('https://github.com/benmarwick/uw-anthro-web-helpers#how-to-install-a-bookmarklet'));
  assert(launchHtml.includes('mygradBookmarkletLink(') && launchHtml.includes('installBookmarkletLink('));

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('https://github.com/benmarwick/uw-anthro-web-helpers#time-schedule-sections-bookmarklet'));
  assert(wbHtml.includes('https://github.com/benmarwick/uw-anthro-web-helpers#how-to-install-a-bookmarklet'));
});

// ---------------------------------------------------------------------------
// 11. J6: LaunchPage clarifies Sync MyGrad IDs steps & removes misleading non-existent button text
// ---------------------------------------------------------------------------
test('J6: LaunchPage removes misleading "Send MyGrad IDs to App" copy and renders visible 3-step #mygradSyncGuide', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!launchHtml.includes('Click Send MyGrad IDs to App'), 'Must remove misleading non-existent button copy');
  assert(!launchHtml.includes('Click Send Eligibility Matches to App'), 'Must remove misleading non-existent eligibility button copy');
  assert(launchHtml.includes('id="mygradSyncGuide"'));
  assert(launchHtml.includes('There is no extra button to click inside MyGrad'));
});

// ---------------------------------------------------------------------------
// 12. J7: Workbench Time Schedule modal bold green success (.ts-status-ok) & red fail (.ts-status-err)
// ---------------------------------------------------------------------------
test('J7: WorkbenchPage Time Schedule sync modal uses bold green .ts-status-ok and red .ts-status-err across bridge & JSON handlers', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('.ts-status-ok { color:#15803D !important; font-weight:700 !important;'));
  assert(wbHtml.includes('.ts-status-err { color:#B91C1C !important; font-weight:600 !important;'));
  assert(wbHtml.includes('function setTsBridgeStatus(msg, tone, isHtml)'));
  assert(wbHtml.includes('function setTsJsonSyncStatus(msg, tone)'));
  assert(wbHtml.includes("setTsBridgeStatus(summary, 'ok')"));
  assert(wbHtml.includes("setTsBridgeStatus(errMsg, 'err')"));
  assert(wbHtml.includes("setTsJsonSyncStatus(msg, 'ok')"));
  assert(wbHtml.includes("setTsJsonSyncStatus(errMsg, 'err')"));
});

// ---------------------------------------------------------------------------
// 13. J8: Workbench Editable Assignments Status fill color on dropdown ONLY, neutral white <td>
// ---------------------------------------------------------------------------
test('J8: WorkbenchPage applies traffic-light status colors strictly to <select class="f-status">, keeping td.status-cell neutral', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(!/td\.status-cell\.st-/i.test(wbHtml), 'CSS must NOT apply st-* background fills to td.status-cell');
  assert(wbHtml.includes('td.status-cell { background:#fff; }'));
  assert(wbHtml.includes('select.f-status.st-accepted'));
  assert(wbHtml.includes('<td class="status-cell"><select class="f-status \' + stFill'));
  assert(!wbHtml.includes('class="status-cell \' + stFill'), 'renderTable must NOT attach st-* class to Status <td>');
  assert(wbHtml.includes('function onStatusSelectChange(sel)') && !wbHtml.includes("sel.closest('td').classList"));
});

// ---------------------------------------------------------------------------
// 14. J-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('J-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 15. J-GUARD-2: Strict single-tooltip, Husky palette, zero 999px pills, zero <?= JSON.stringify(
// ---------------------------------------------------------------------------
test('J-GUARD-2: Single-tooltip compliance, sans-serif LaunchPage, Husky palette, zero 999px pills, and zero <?= JSON.stringify ?>', () => {
  ['WorkbenchPage.html', 'LaunchPage.html', 'StudentProfilePage.html', 'CurationPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/<[^>]+(?:title="[^"]*"[^>]+data-tip="|data-tip="[^"]*"[^>]+title=")/i.test(html), f + ' double-tooltip violation');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(html), f + ' inner SVG <title> violation');
    assert(!/\stitle="/i.test(html), f + ' native title= violation');
  });
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!/Georgia|Times New Roman/i.test(launchHtml), 'LaunchPage must stay 100% sans-serif');

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12);
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('#4B2E83'), f + ' missing Husky purple #4B2E83');
    assert(!/border-radius\s*:\s*999px/i.test(html), f + ' has 999px pill');
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' has <?= JSON.stringify(...) ?>');
  });
});

// ---------------------------------------------------------------------------
// 16. J-GUARD-3: All .gs files, bookmarklets, and all 10 HTML <script> blocks compile cleanly via vm.Script
// ---------------------------------------------------------------------------
test('J-GUARD-3: All .gs files, bookmarklets, and HTML <script> blocks compile cleanly via vm.Script', () => {
  fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).forEach(f => {
    new vm.Script(fs.readFileSync(path.join(appDir, f), 'utf8'), { filename: f });
  });
  ['bookmarklet-mygrad-table-audit.js', 'bookmarklet-time-schedule-sections.js'].forEach(bf => {
    new vm.Script(fs.readFileSync(path.join(repoRoot, bf), 'utf8'), { filename: bf });
  });
  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
});

console.log('\nALL ' + passed + ' WAVE J TESTS PASSED.');
