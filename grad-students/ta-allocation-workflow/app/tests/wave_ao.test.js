#!/usr/bin/env node
'use strict';

/**
 * Wave AO Verification Suite:
 *   - AO1: StudentProfilePage puts Student Directory & GPA To-Do List links to the right of
 *          'Switch student...' inside #hdrSwitcherBox and removes '← Student Directory' from #hdrLinks
 *   - AO3 (AN2): SheetAdmin.gs provides classifyExistingAssignmentSlots_, cycle-scoped & locked
 *          runRankingForCycle_, previewRankingForCycle, runRankingForCycleFromLaunch (reading Policy 3.7
 *          from readAdvisingTabObjects_); LaunchPage.html A6 wires #subRunRanking preview & confirm flow
 *   - AO4: Every mismatch flag across StudentProfilePage, WorkbenchPage (Applications tab, Section 6,
 *          Section 7), and LaunchPage (A5 portal mismatch) renders specific details and resolution steps in data-tip
 *   - Guard: Combined V8 global scope compiles across all 60 .gs files and all 18 HTML pages pass syntax & visual guards
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const appDir = path.resolve(__dirname, '..');
const gprAppDir = path.resolve(__dirname, '../../../grad-progress-review-workflow/app');
const taEvalDir = path.resolve(__dirname, '../../../ta-evaluation-workflow');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ' + (err && err.stack ? err.stack : err));
    failed++;
  }
}

function extractInlineScript(filePath) {
  const html = fs.readFileSync(filePath, 'utf8');
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    scripts.push(
      m[1]
        .replace(/<\?!=\s*[\s\S]*?\?>/g, '{}')
        .replace(/<\?=\s*[\s\S]*?\?>/g, '""')
    );
  }
  return { html, script: scripts.join('\n') };
}

console.log('Running Wave AO Verification Suite...\n');

test('AO1: StudentProfilePage puts Student Directory & GPA To-Do List right of Switch student and removes <- Student Directory from button row', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(!html.includes('&larr; Student Directory'), 'Must remove <- Student Directory button from #hdrLinks row');
  const swStart = html.indexOf('function renderHeaderQuickSwitcher(p)');
  const swEnd = html.indexOf('function onQuickSwitchFocus()', swStart);
  const swBlock = html.slice(swStart, swEnd);
  assert(swBlock.includes('id="hdrQuickSwitchWrap"') && swBlock.includes('id="hdrStudentDirLink"') && swBlock.includes('id="hdrGpaTodosLink"'),
    'renderHeaderQuickSwitcher must render Student Directory and GPA To-Do List links to the right of Switch student');
  assert(swBlock.indexOf('id="hdrQuickSwitchWrap"') < swBlock.indexOf('id="hdrStudentDirLink"') &&
    swBlock.indexOf('id="hdrStudentDirLink"') < swBlock.indexOf('id="hdrGpaTodosLink"'),
    'Links must appear to the right of Switch student');
});

test('AO3 (AN2): classifyExistingAssignmentSlots_ protects sent/manual/noted slots and Launch A6 wires dry-run preview & locked run', () => {
  const sa = require(path.join(appDir, 'SheetAdmin.gs'));
  assert(typeof sa.classifyExistingAssignmentSlots_ === 'function', 'classifyExistingAssignmentSlots_ must be exported');
  assert(typeof sa.previewRankingForCycle === 'function', 'previewRankingForCycle must be exported');
  assert(typeof sa.runRankingForCycleFromLaunch === 'function', 'runRankingForCycleFromLaunch must be exported');

  const plan = sa.classifyExistingAssignmentSlots_(
    [
      { Quarter: 'AUT27', Course_Code: 'ANTH 201', Slot_Index: 1, Assignment_Status: 'PROPOSED', GPC_Notes: '', Offer_Sent_At: '', Assignment_Source: 'AUTO_RANK', _rowIndex: 2 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 202', Slot_Index: 1, Assignment_Status: 'PROPOSED', GPC_Notes: 'Keep this TA', Offer_Sent_At: '', Assignment_Source: 'AUTO_RANK', _rowIndex: 3 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 203', Slot_Index: 1, Assignment_Status: 'OFFER_SENT', GPC_Notes: '', Offer_Sent_At: '2027-04-01', Assignment_Source: 'AUTO_RANK', _rowIndex: 4 }
    ],
    [
      { Quarter: 'AUT27', Course_Code: 'ANTH 201', Slot_Index: 1 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 202', Slot_Index: 1 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 203', Slot_Index: 1 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 204', Slot_Index: 1 }
    ]
  );

  assert.strictEqual(plan.totalExisting, 3);
  assert.strictEqual(plan.protectedCount, 2, 'Noted PROPOSED row and OFFER_SENT row must be protected');
  assert.strictEqual(plan.replaceableProposedCount, 1, 'Only clean un-sent PROPOSED row is replaceable');
  assert.strictEqual(plan.newSlotsKeepAll, 1, 'Without replace, only ANTH 204 is newly added');
  assert.strictEqual(plan.newSlotsIfReplace, 2, 'With replace, ANTH 201 and ANTH 204 are written while ANTH 202 & 203 stay protected');

  // Regression: readTabObjects_ populates _rowNumber (not _rowIndex); verify all unsent rows (including duplicates) get valid rowIndex values
  const livePlan = sa.classifyExistingAssignmentSlots_(
    [
      { Quarter: 'AUT27', Course_Code: 'ANTH 210', Slot_Index: 1, Assignment_Status: 'PROPOSED', GPC_Notes: '', Offer_Sent_At: '', Assignment_Source: 'Guaranteed (Field Match)', _rowNumber: 42 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 210', Slot_Index: 1, Assignment_Status: 'PROPOSED', GPC_Notes: '', Offer_Sent_At: '', Assignment_Source: 'Guaranteed (Field Match)', _rowNumber: 78 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 215', Slot_Index: 1, Assignment_Status: 'OFFER_SENT', GPC_Notes: '', Offer_Sent_At: '2027-04-01', Assignment_Source: 'Guaranteed (Field Match)', _rowNumber: 43 }
    ],
    [{ Quarter: 'AUT27', Course_Code: 'ANTH 210', Slot_Index: 1 }]
  );
  assert.deepStrictEqual(livePlan.replaceableRows.map(r => r.rowIndex), [42, 78], 'replaceableRows must preserve _rowNumber for every unsent PROPOSED row including duplicates');

  const saSrc = fs.readFileSync(path.join(appDir, 'SheetAdmin.gs'), 'utf8');
  assert(saSrc.includes('readAdvisingTabObjects_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS'), 'Ranking engine must read Policy 3.7 from Graduate Review advising spreadsheet');
  assert(saSrc.includes('LockService.getScriptLock()'), 'Live ranking run must acquire script lock');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  // The ranking moved from task A6 to the Applications tab of the Workbench.
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(!launchHtml.includes('btnPreviewRanking') && !launchHtml.includes('.runRankingForCycleFromLaunch('));
  assert(wbHtml.includes('id="btnAssignRank"') && wbHtml.includes('.previewRankingForCycle(') && wbHtml.includes('.runRankingForCycleFromLaunch('));
  assert(wbHtml.includes('id="chkRankingReplace"'));
});

test('AO4: All mismatch flags across Profile, Workbench, and Launch have detail + resolution tooltips', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('function buildSeniorityMismatchTip(m)'), 'WorkbenchPage must define buildSeniorityMismatchTip');
  assert(wbHtml.includes('function buildAppFundingMismatchTip(r)'), 'WorkbenchPage must define buildAppFundingMismatchTip');
  // Wave AS item 3: the tooltips now say where on the page the difference is settled.
  assert(wbHtml.includes('To settle it:'), 'Workbench mismatch tooltips must explain how to resolve');
  assert(!wbHtml.includes('r.seniorityMismatch.inferred'), 'Workbench Applications tab must use mygradSeniority/reportedSeniority, not undefined inferred');

  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(profHtml.includes('const buildFundingStatusTip ='), 'StudentProfilePage must define buildFundingStatusTip');
  // Wave AS Part 3: the profile tooltips say "To fix this:", the same words Launch uses.
  assert(profHtml.includes('To fix this:'), 'StudentProfilePage funding mismatch tooltip must explain how to resolve');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('const portalMismatchTip =') && launchHtml.includes('To fix this, click "Make '),
    'LaunchPage A5 portal cycle mismatch tag must include detail and resolution tooltip');
});

test('AO2: Bookmarklet + LaunchService + EvaluationBridge + Directory preserve INACTIVE and Enrolled-last-quarter MyGrad statuses cleanly', () => {
  const bm = require(path.resolve(appDir, '../../../bookmarklet-mygrad-table-audit.js'));
  assert.strictEqual(bm.normalizeMyGradEnrollmentStatus('Inactive'), 'INACTIVE');
  assert.strictEqual(bm.normalizeMyGradEnrollmentStatus('Enrolled last quarter, not enrolled or on-leave this quarter'), 'INACTIVE',
    'Must map Enrolled-last-quarter-not-enrolled-or-on-leave to INACTIVE, never ON_LEAVE');
  assert.strictEqual(bm.normalizeMyGradEnrollmentStatus('On Leave'), 'ON_LEAVE');
  assert.strictEqual(bm.normalizeMyGradEnrollmentStatus('Enrolled'), 'ACTIVE');

  const gridRows = [
    {
      EmailUCS: 'inact1@uw.edu', SystemKey: '55001', StudentName: 'Doe, Inactive',
      StudentPreferredName: 'Ina', DegLevel: 'Doctoral', Status: 'Inactive',
      LastYrEnrolled: '2025', LastQtrEnrolled: 'SPR', GradAdmitYr: '2021', GradAdmitQtr: 'AUT',
      AdvisorChair: 'Prof A', HasAdvisor: 'Yes', HasDocComm: 'No'
    },
    {
      EmailUCS: 'lapsed@uw.edu', SystemKey: '55002', StudentName: 'Smith, Lapsed',
      StudentPreferredName: 'Sam', DegLevel: "Master's",
      Status: 'Enrolled last quarter, not enrolled or on-leave this quarter',
      LastEnrolledQtr: 'WIN2026', GradAdmitYr: '2024', GradAdmitQtr: 'AUT',
      AdvisorChair: 'Prof B', HasAdvisor: 'Yes', HasMastersComm: 'No'
    }
  ];

  const sf0 = bm.studentFields(gridRows[0]);
  assert.strictEqual(sf0.status, 'INACTIVE');
  assert.strictEqual(sf0.enrollmentStatus, 'Inactive');
  assert.strictEqual(sf0.lastEnrolledQtr, 'SPR2025');

  const sf1 = bm.studentFields(gridRows[1]);
  assert.strictEqual(sf1.status, 'INACTIVE');
  assert.strictEqual(sf1.lastEnrolledQtr, 'WIN2026');

  const idRows = bm.extractMyGradIdRows(gridRows);
  assert.strictEqual(idRows.length, 2);
  assert.strictEqual(idRows[0].status, 'INACTIVE');
  assert.strictEqual(idRows[0].lastEnrolledQtr, 'SPR2025');
  assert.strictEqual(idRows[1].status, 'INACTIVE');
  assert.strictEqual(idRows[1].enrollmentStatus, 'Enrolled last quarter, not enrolled or on-leave this quarter');

  // LaunchService: mergeContinuingStudentRow_ + MYGRAD_SNAPSHOT_FIELDS_ + A1 exclusion
  const launch = require(path.join(appDir, 'LaunchService.gs'));
  assert(launch.MYGRAD_SNAPSHOT_FIELDS_.includes('enrollmentStatus'));
  assert(launch.MYGRAD_SNAPSHOT_FIELDS_.includes('status'));
  assert(launch.MYGRAD_SNAPSHOT_FIELDS_.includes('lastEnrolledQtr'));
  assert(launch.MYGRAD_SNAPSHOT_FIELDS_.includes('name'));

  const mergedNewInactive = launch.mergeContinuingStudentRow_(null, sf1, '2026-04-15T12:00:00Z');
  assert.strictEqual(mergedNewInactive.Status, 'INACTIVE');

  const mergedBecameInactive = launch.mergeContinuingStudentRow_({ Email: 'inact1@uw.edu', Status: 'ACTIVE' }, sf0, '2026-04-15T12:00:00Z');
  assert.strictEqual(mergedBecameInactive.Status, 'INACTIVE', 'Active student turning Inactive in MyGrad must update to INACTIVE');

  const mergedKeepLeft = launch.mergeContinuingStudentRow_({ Email: 'left@uw.edu', Status: 'LEFT' }, { email: 'left@uw.edu', enrollmentStatus: 'Enrolled' }, '2026-04-15T12:00:00Z');
  assert.strictEqual(mergedKeepLeft.Status, 'LEFT', 'Manual terminal status LEFT must be preserved');

  const audit = launch.buildAdvisorCommitteeAudit_(
    [
      { Email: 'inact1@uw.edu', Name: 'Doe, Inactive', Program: 'PHD', Status: 'INACTIVE', Entry_Quarter: 'AUT2021', Has_Advisor: 'No' },
      { Email: 'left1@uw.edu', Name: 'Left, Student', Program: 'PHD', Status: 'LEFT', Entry_Quarter: 'AUT2021', Has_Advisor: 'No' },
      { Email: 'act1@uw.edu', Name: 'Act, Student', Program: 'PHD', Status: 'ACTIVE', Entry_Quarter: 'AUT2025', Has_Advisor: 'Yes', Advisor_Emails: 'adv@uw.edu' }
    ],
    [], [], [], { todayIso: '2026-04-15' }
  );
  assert.strictEqual(audit.totalEvaluated, 1, 'A1 Advisor & Committee Audit must exclude INACTIVE and LEFT students');
  assert.strictEqual(audit.flaggedCount, 0);

  // EvaluationBridge: evaluateStudentLeaveStatus_ never treats INACTIVE or Enrolled-last-quarter as ON_LEAVE or ACTIVE
  const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
  const lsInact = eb.evaluateStudentLeaveStatus_('INACTIVE', '', '2026-04-15');
  assert.strictEqual(lsInact.isOnApprovedLeave, false);
  assert.strictEqual(lsInact.leaveState, 'INACTIVE');
  const lsLapsed = eb.evaluateStudentLeaveStatus_('Enrolled last quarter, not enrolled or on-leave this quarter', '', '2026-04-15');
  assert.strictEqual(lsLapsed.isOnApprovedLeave, false);
  assert.strictEqual(lsLapsed.leaveState, 'INACTIVE');

  // StudentProgressService: buildUnifiedStudentDirectory_ surfaces __MYGRAD_SNAPSHOT__ inactive students cleanly
  const sp = require(path.join(appDir, 'StudentProgressService.gs'));
  const dir = sp.buildUnifiedStudentDirectory_(
    [],
    [],
    [],
    {},
    'https://script.google.com/exec',
    'https://script.google.com/gpr?view=gpa-todos',
    [],
    [
      {
        Student_Email: 'lapsed@uw.edu',
        Criterion_ID: '__MYGRAD_SNAPSHOT__',
        Prefill_Mode: 'MYGRAD_SNAPSHOT',
        Evidence_Text: JSON.stringify({
          name: 'Smith, Lapsed',
          degLevel: "Master's",
          entryQuarter: 'AUT2024',
          advisorChair: 'Prof B',
          enrollmentStatus: 'Enrolled last quarter, not enrolled or on-leave this quarter',
          status: 'INACTIVE',
          lastEnrolledQtr: 'WIN2026'
        })
      }
    ]
  );
  assert.strictEqual(dir.counts.inactive, 1);
  assert.strictEqual(dir.counts.onLeave, 0);
  assert.strictEqual(dir.students[0].name, 'Smith, Lapsed');
  assert.strictEqual(dir.students[0].program, 'MA');
  assert.strictEqual(dir.students[0].statusGroup, 'inactive');
  assert.strictEqual(dir.students[0].status, 'INACTIVE');
});

test('AO-Guard: All 60 .gs files compile across 3 apps and all 18 HTML pages pass syntax & visual guards', () => {
  [
    { name: 'TA Allocation', dir: appDir },
    { name: 'Graduate Review', dir: gprAppDir },
    { name: 'TA Evaluation', dir: taEvalDir }
  ].forEach(proj => {
    const gsFiles = fs.readdirSync(proj.dir).filter(f => f.endsWith('.gs')).sort();
    const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(proj.dir, f), 'utf8')).join('\n\n');
    new vm.Script(combined, { filename: proj.name + '_combined.gs' });
  });

  [appDir, gprAppDir].forEach(dir => {
    fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort().forEach(f => {
      const { html, script } = extractInlineScript(path.join(dir, f));
      assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' must not use <?= JSON.stringify');
      assert(!/border-radius\s*:\s*999px/i.test(html), f + ' must not use 999px pill radius');
      if (script.trim()) new vm.Script(script, { filename: f });
    });
  });
});

console.log('\nWave AO Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
