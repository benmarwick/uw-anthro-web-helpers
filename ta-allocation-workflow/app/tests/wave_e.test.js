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

const ase = require('../AseDocService.gs');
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

console.log('Running Wave E (ASE Deep Links, Fast MyGrad ID Sync, Batch Save/Email, 5-Source Directory, Compact Launch, Profile Icons, RoundTrip Fixes) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. ASE Policy Deep Links: AseDocService.gs anchors against real Part I JSON
// ---------------------------------------------------------------------------
test('E-ASE-1: AseDocService detects and annotates all canonical Part I section anchors without duplicates', () => {
  assert.strictEqual(ase.aseSectionAnchorId_('C.3'), 'ase-sec-c3');
  assert.strictEqual(ase.aseSectionAnchorId_('Section D.2'), 'ase-sec-d2');
  assert.strictEqual(ase.aseSectionAnchorId_('Pass 1B'), 'ase-sec-ib');
  assert.strictEqual(ase.aseSectionAnchorId_('I.B'), 'ase-sec-ib');
  assert.strictEqual(ase.aseSectionAnchorId_('C'), 'ase-sec-c');
  assert.strictEqual(ase.aseSectionAnchorId_('D'), 'ase-sec-d');
  assert.strictEqual(ase.aseSectionAnchorId_('A.4'), 'ase-sec-a4');

  const parsed = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'ta-allocation-workflow/data/ase_2027_28_parsed.json'), 'utf8')
  );
  const part1Raw = parsed.part1_paragraphs || parsed.part1 || [];
  assert(part1Raw.length >= 50, 'Expected real Part I paragraphs in ase_2027_28_parsed.json');

  const annotated = ase.annotatePart1Paragraphs_(part1Raw);
  const anchors = annotated.map(p => p.anchorId).filter(Boolean);
  assert.strictEqual(new Set(anchors).size, anchors.length, 'Part I anchor IDs must be unique');
  ['ase-sec-a', 'ase-sec-a4', 'ase-sec-b', 'ase-sec-c', 'ase-sec-c1', 'ase-sec-c2', 'ase-sec-c3', 'ase-sec-c5', 'ase-sec-d', 'ase-sec-d1', 'ase-sec-d2', 'ase-sec-d3', 'ase-sec-d4']
    .forEach(a => assert(anchors.includes(a), 'Expected real Part I anchor ' + a));
});

// ---------------------------------------------------------------------------
// 2. ASE Deep Links Cross-Page Wiring (WebApp, AseDocPage, Workbench, Profile, Apply, Launch)
// ---------------------------------------------------------------------------
test('E-ASE-2: WebApp passes initialSection and all 4 caller pages link only to resolvable Part I anchors', () => {
  const webAppSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(/tpl\.initialSection\s*=/.test(webAppSrc), 'WebApp.gs must pass initialSection to template');

  const asePageSrc = fs.readFileSync(path.join(appDir, 'AseDocPage.html'), 'utf8');
  assert(asePageSrc.includes('data-section="<?= initialSection ?>"'), 'AseDocPage must bind data-section');
  assert(asePageSrc.includes('.ase-highlight'), 'AseDocPage must define .ase-highlight CSS');
  assert(asePageSrc.includes('jumpToSection('), 'AseDocPage must wire jumpToSection');

  const parsed = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'ta-allocation-workflow/data/ase_2027_28_parsed.json'), 'utf8')
  );
  const anchorSet = new Set(ase.annotatePart1Paragraphs_(parsed.part1_paragraphs || []).map(p => p.anchorId).filter(Boolean));

  const callerFiles = ['LaunchPage.html', 'StudentApplyPage.html', 'StudentProfilePage.html', 'WorkbenchPage.html'];
  let totalLinksChecked = 0;
  callerFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    const hits = [
      ...src.matchAll(/section=([A-Za-z0-9._%\-+]+)/g),
      ...src.matchAll(/data-sec="([^"]+)"/g),
      ...src.matchAll(/aseLink\(\s*'([^']+)'\s*,\s*'([^']+)'/g)
    ];
    let fileCount = 0;
    hits.forEach(m => {
      let code = m[1];
      if (f === 'StudentProfilePage.html' && m[2]) code = m[2];
      if (code === 'encodeURIComponent' || code.includes('+')) return;
      // Launch has its own ?section= deep links (not ASE Document sections); skip those.
      if (['mygrad-sync', 'submygrad', 'fundingledger', 'eval-deadlines'].includes(code)) return;
      const aid = ase.aseSectionAnchorId_(decodeURIComponent(code));
      const ok = anchorSet.has(aid) || (aid === 'ase-sec-ib' && anchorSet.has('ase-sec-c2'));
      assert(ok, f + ' links to unresolvable ASE section "' + code + '" -> ' + aid);
      fileCount++;
      totalLinksChecked++;
    });
    assert(fileCount >= 2, f + ' should contain at least 2 ASE deep links');
  });
  assert(totalLinksChecked >= 20, 'Expected at least 20 verified ASE deep links across all 4 pages');
});

// ---------------------------------------------------------------------------
// 3. Fast 2-Second MyGrad ID Sync: Bookmarklet extraction & bridge contract
// ---------------------------------------------------------------------------
test('E-MGID-1: bookmarklet-mygrad-table-audit.js exports extractMyGradIdRows and wires fast mygrad-ids mode', () => {
  const bkPath = path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js');
  const bk = require(bkPath);
  assert.strictEqual(typeof bk.extractMyGradIdRows, 'function', 'Bookmarklet must export extractMyGradIdRows');

  const extracted = bk.extractMyGradIdRows([
    { EmailUCS: 'Alex@uw.edu', SystemKey: '123456', StudentName: 'Kim, Alex' },
    { Email: 'sam@washington.edu', StudentID: '654321', FullName: 'Patel, Sam' },
    { EmailUCS: 'alex@uw.edu', SystemKey: '999999', StudentName: 'Duplicate' },
    { EmailUCS: 'external@gmail.com', SystemKey: '777777', StudentName: 'Non UW' },
    { EmailUCS: 'noid@uw.edu', SystemKey: '', StudentName: 'Missing ID' }
  ]);
  assert.strictEqual(extracted.length, 2);
  assert.deepStrictEqual(extracted[0], { email: 'alex@uw.edu', mygradId: '123456', name: 'Kim, Alex' });
  assert.deepStrictEqual(extracted[1], { email: 'sam@washington.edu', mygradId: '654321', name: 'Patel, Sam' });

  const bkSrc = fs.readFileSync(bkPath, 'utf8');
  assert(bkSrc.includes("mode === 'mygrad-ids'"), 'Bookmarklet must branch on mygrad-ids mode');
  assert(bkSrc.includes("type: 'uw-mygrad-ids'"), 'Bookmarklet must post uw-mygrad-ids payload');
  assert(bkSrc.includes('Download MyGrad IDs CSV'), 'Bookmarklet must include Download MyGrad IDs CSV button');
});

// ---------------------------------------------------------------------------
// 4. Fast MyGrad ID Sync: StudentAppService normalization, sentinel ignore, and links map
// ---------------------------------------------------------------------------
test('E-MGID-2: StudentAppService normalizes MyGrad IDs, ignores __MYGRAD_ID__ in eligibility pre-fill, and builds direct links map', () => {
  assert.strictEqual(stu.MYGRAD_ID_SENTINEL_, '__MYGRAD_ID__');

  const norm = stu.normalizeMyGradIdRows_({
    students: [
      { email: 'Alice@uw.edu', mygradId: '10001', name: 'Alice Smith' },
      { Student_Email: 'bob@uw.edu', SystemKey: '10002', Student_Name: 'Bob Lee' },
      { email: 'no-id@uw.edu', mygradId: '' }
    ]
  }, '2027-01-10T00:00:00Z');
  assert.strictEqual(norm.entries.length, 2);
  assert.strictEqual(norm.byEmail['alice@uw.edu'], '10001');
  assert.strictEqual(norm.byEmail['bob@uw.edu'], '10002');

  // Sentinel ID_ONLY rows must NOT appear as checked criteria or confirm prompts
  const prefillRes = stu.resolveApplicationCriteriaPrefill_({
    email: 'alice@uw.edu',
    activeCycleId: '2027-28',
    applications: [],
    applicationEligibility: [],
    catalogRows: [{ Criterion_ID: 'CRIT-ANTH-01A', Subfield: 'ANTH', Prompt_Text: 'Took ANTH 203', Active: 'TRUE' }],
    transcriptPrefillRows: [
      { Student_Email: 'alice@uw.edu', Criterion_ID: '__MYGRAD_ID__', Prefill_Mode: 'ID_ONLY', MyGrad_ID: '10001' },
      { Student_Email: 'alice@uw.edu', Criterion_ID: 'CRIT-ANTH-01A', Prefill_Mode: 'AUTO_CHECK', Evidence_Text: 'ANTH 203', MyGrad_ID: '10001' }
    ],
    priorHistory: []
  });
  assert.deepStrictEqual(prefillRes.selectedCriteriaIds, ['CRIT-ANTH-01A']);
  assert(!prefillRes.selectedCriteriaIds.includes('__MYGRAD_ID__'));

  // Direct MyGrad links map built across Prefill (incl. ID_ONLY), Incoming, and Grad Review Students
  const linksMap = stu.buildMyGradLinksMap_(
    [{ Student_Email: 'alice@uw.edu', Criterion_ID: '__MYGRAD_ID__', MyGrad_ID: '10001' }],
    [{ Email_Or_Pending_ID: 'carol@uw.edu', MyGrad_ID: '20002' }],
    [{ Email: 'dave@uw.edu', SystemKey: '30003' }, { Email: 'noid@uw.edu', SystemKey: '' }]
  );
  assert.strictEqual(linksMap['alice@uw.edu'].detailUrl, 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=10001');
  assert.strictEqual(linksMap['alice@uw.edu'].transcriptUrl, 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/transcript?id=10001');
  assert.strictEqual(linksMap['carol@uw.edu'].mygradId, '20002');
  assert.strictEqual(linksMap['dave@uw.edu'].mygradId, '30003');
  assert.strictEqual(linksMap['noid@uw.edu'], undefined, 'Must never fabricate MyGrad URLs when ID is absent');
});

// ---------------------------------------------------------------------------
// 5. Fast MyGrad ID Sync: Cross-module bridge wiring (LaunchPage <-> LaunchService <-> StudentAppService)
// ---------------------------------------------------------------------------
test('E-MGID-3: LaunchPage, LaunchService, and StudentAppService wire uw-mygrad-ids bridge end-to-end', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  const stuGs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');

  assert(launchHtml.includes("d.type === 'uw-mygrad-ids'"), 'LaunchPage must listen for uw-mygrad-ids postMessage');
  assert(launchHtml.includes("mode: 'mygrad-ids'"), 'LaunchPage must send mode: mygrad-ids config');
  assert(launchHtml.includes('importMyGradIdsFromBridge'), 'LaunchPage must call importMyGradIdsFromBridge');
  assert(launchHtml.includes('mygradIdsCsvInput'), 'LaunchPage must include MyGrad IDs CSV upload fallback');

  assert(/function importMyGradIdsFromBridge\s*\(/.test(launchGs), 'LaunchService must define importMyGradIdsFromBridge');
  assert(launchGs.includes('saveMyGradIdsBatch'), 'LaunchService must delegate to saveMyGradIdsBatch');
  assert(/function saveMyGradIdsBatch\s*\(/.test(stuGs), 'StudentAppService must define saveMyGradIdsBatch');
  assert(stuGs.includes('mygradLinksByEmail') && stuGs.includes('priorTaCountByEmail'), 'getWorkbenchData must return mygradLinksByEmail & priorTaCountByEmail');
});

// ---------------------------------------------------------------------------
// 6. Batch Save: StudentAppService.applyAssignmentEditToRow_ & updateAssignmentsBatch
// ---------------------------------------------------------------------------
test('E-BATCH-1: applyAssignmentEditToRow_ updates fields, marks Manual Override on TA swap, and preserves untouched fields', () => {
  const orig = {
    Assignment_ID: 'ASG-1',
    Course_Code: 'ANTH 213',
    TA_Name: 'Alice Smith',
    TA_Email: 'alice@uw.edu',
    Assignment_Source: 'Guaranteed (Field Match)',
    Assignment_Status: 'PROPOSED',
    GPC_Notes: 'Old note',
    Meeting_Schedule: 'MW 10:30-12:20'
  };

  // Note-only edit keeps original Assignment_Source
  const noteOnly = stu.applyAssignmentEditToRow_(orig, {
    assignmentId: 'ASG-1',
    gpcNotes: 'Updated note',
    assignmentStatus: 'READY_TO_NOTIFY'
  }, 'bmarwick@uw.edu', '2027-05-01T12:00:00Z');
  assert.strictEqual(noteOnly.GPC_Notes, 'Updated note');
  assert.strictEqual(noteOnly.Assignment_Status, 'READY_TO_NOTIFY');
  assert.strictEqual(noteOnly.Assignment_Source, 'Guaranteed (Field Match)');
  assert.strictEqual(noteOnly.Updated_By, 'bmarwick@uw.edu');

  // TA swap flips Assignment_Source to Manual Override
  const swapped = stu.applyAssignmentEditToRow_(orig, {
    assignmentId: 'ASG-1',
    taName: 'Bob Lee',
    taEmail: 'bob@uw.edu'
  }, 'bmarwick@uw.edu', '2027-05-01T12:05:00Z');
  assert.strictEqual(swapped.TA_Email, 'bob@uw.edu');
  assert.strictEqual(swapped.Assignment_Source, 'Manual Override');

  const stuGs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(/function updateAssignmentsBatch\s*\(/.test(stuGs), 'StudentAppService must define updateAssignmentsBatch');
});

// ---------------------------------------------------------------------------
// 7. Batch Email: AssignmentMailer.planBatchEmailSend_ & sendAssignmentEmailsBatch
// ---------------------------------------------------------------------------
test('E-BATCH-2: planBatchEmailSend_ deduplicates IDs, infers TA-1 vs TA-2, and separates invalid rows', () => {
  const assignments = [
    { Assignment_ID: 'ASG-1', TA_Name: 'Alice', TA_Email: 'alice@uw.edu', Instructor_Email: 'prof1@uw.edu', Course_Code: 'ANTH 213', Quarter: 'AUT27', Assignment_Status: 'READY_TO_NOTIFY' },
    { Assignment_ID: 'ASG-2', TA_Name: 'Bob', TA_Email: 'bob@uw.edu', Instructor_Email: 'prof2@uw.edu', Course_Code: 'ARCHY 101', Quarter: 'WIN28', Assignment_Status: 'CHANGE_PENDING' },
    { Assignment_ID: 'ASG-3', TA_Name: 'NoEmail', TA_Email: '', Course_Code: 'BIO A 201', Quarter: 'SPR28', Assignment_Status: 'PROPOSED' }
  ];
  const plan = mlr.planBatchEmailSend_(assignments, [
    { assignmentId: 'ASG-1', isChange: false },
    { assignmentId: 'ASG-1', isChange: true }, // duplicate should be skipped
    { assignmentId: 'ASG-2' }, // auto-infers isChange=true from CHANGE_PENDING
    { assignmentId: 'ASG-3', isChange: false }, // missing email -> invalid
    { assignmentId: 'ASG-999', isChange: false } // not found -> invalid
  ]);

  assert.strictEqual(plan.ready.length, 2);
  assert.strictEqual(plan.ready[0].assignmentId, 'ASG-1');
  assert.strictEqual(plan.ready[0].templateCode, 'TA-1');
  assert.strictEqual(plan.ready[1].assignmentId, 'ASG-2');
  assert.strictEqual(plan.ready[1].templateCode, 'TA-2');
  assert.strictEqual(plan.ready[1].isChange, true);
  assert.strictEqual(plan.invalid.length, 2);

  const mlrGs = fs.readFileSync(path.join(appDir, 'AssignmentMailer.gs'), 'utf8');
  assert(/function sendAssignmentEmailsBatch\s*\(/.test(mlrGs), 'AssignmentMailer must define sendAssignmentEmailsBatch');
  assert(mlrGs.includes('sendAssignmentEmail({ assignmentId: entry.assignmentId, isChange: entry.isChange })'));
});

// ---------------------------------------------------------------------------
// 8. Workbench Wave E1 UI: clean GPC Notes, Assigned TA metadata, batch controls, D.4 MyGrad link
// ---------------------------------------------------------------------------
test('E-WB-1: WorkbenchPage removes underscore GPC_Notes label, moves metadata to Assigned TA, wires batch controls & MyGrad Transcript links', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  // Wave AS Part 2: the card heading matches its tab label ("Assignments").
  assert(wbHtml.includes('<h2 style="margin:0;font-size:17px">Assignments</h2>'));
  // Wave AS Part 2: the "GPC Notes" column is headed "Coordinator notes".
  assert(wbHtml.includes('<th>Coordinator notes</th>'));
  assert(!wbHtml.includes('<th>GPC_Notes</th>'), 'UI column header must say GPC Notes without underscore');
  assert(wbHtml.includes('Prior TA: '), 'Assigned TA cell must show prior TA count');
  assert(wbHtml.includes('MyGrad Transcript →'), 'Workbench must show direct MyGrad Transcript links');
  assert(wbHtml.includes('id="batchSaveBtn"') && wbHtml.includes('updateAssignmentsBatch(edits)'));
  assert(wbHtml.includes('id="batchEmailBtn"') && wbHtml.includes('id="batchEmailModal"') && wbHtml.includes('sendAssignmentEmailsBatch(items)'));
  assert(wbHtml.includes('selectReadyOrChangeRows()'));
  assert(wbHtml.includes('Missing CV ('));
});

// ---------------------------------------------------------------------------
// 9. Removed Student Transcript Upload + D.3-Only missingDocsD34
// ---------------------------------------------------------------------------
test('E-TRANSCRIPT-1: StudentApplyPage removes #fileTranscript upload and RankingEngine flags D.3 CVs only', () => {
  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(!applyHtml.includes('id="fileTranscript"'), 'StudentApplyPage must remove #fileTranscript input');
  assert(!applyHtml.includes("getElementById('fileTranscript')"), 'saveForm must not reference #fileTranscript');
  assert(applyHtml.includes('id="fileOea"') && applyHtml.includes('id="fileCv"'), 'OEA and CV uploads must remain intact');
  assert(!/Unofficial\s+Transcript/i.test(applyHtml), 'Step 4 must not mention Unofficial Transcript (removed in Wave AJ3b)');

  const analytics = rnk.computeWorkbenchAnalytics_(
    [
      { Student_Email: 'nocv@uw.edu', First_Name: 'No', Last_Name: 'Cv', Program: 'Sociocultural PhD', Seniority: 'PhD Candidate', CV_File_ID: '', Transcript_File_ID: '' },
      { Student_Email: 'hascv@uw.edu', First_Name: 'Has', Last_Name: 'Cv', Program: 'Archaeology PhD', Seniority: 'Pre-comprehensive', CV_File_ID: 'DRIVE_CV_1', Transcript_File_ID: '' }
    ],
    [],
    [],
    { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }
  );
  assert.strictEqual(analytics.missingTranscriptCount, 0);
  assert.strictEqual(analytics.missingDocsD34.length, 1, 'Student with CV but no transcript upload must NOT be flagged');
  assert.strictEqual(analytics.missingDocsD34[0].email, 'nocv@uw.edu');
  assert.strictEqual(analytics.missingDocsD34[0].missingCv, true);
  assert.strictEqual(analytics.missingDocsD34[0].missingTranscript, false);
  assert.strictEqual(analytics.missingDocsD34[0].missingBoth, false);
});

// ---------------------------------------------------------------------------
// 10. OAuth Scope & 5-Source Instructor Directory (CourseScheduleService + appsscript.json + SheetAdmin)
// ---------------------------------------------------------------------------
test('E-DIR-1: appsscript.json includes script.external_request and CourseScheduleService resolves all 5 UW sources & @washington.edu', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(appDir, 'appsscript.json'), 'utf8'));
  assert(Array.isArray(manifest.oauthScopes), 'appsscript.json must declare oauthScopes');
  assert(
    manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.external_request'),
    'appsscript.json must include script.external_request for UrlFetchApp'
  );

  // @uw.edu & @washington.edu support
  assert.strictEqual(csched.isUwEmail_('bmarwick@uw.edu'), true);
  assert.strictEqual(csched.isUwEmail_('faculty@washington.edu'), true);
  assert.strictEqual(csched.isUwEmail_('other@gmail.com'), false);

  // Comma-separated co-instructor splitting while preserving "Last, First"
  assert.deepStrictEqual(csched.splitInstructorNames_('Marwick, Ben'), ['Marwick, Ben']);
  assert.deepStrictEqual(csched.splitInstructorNames_('Ben Marwick, Jenna Grant'), ['Ben Marwick', 'Jenna Grant']);
  assert.deepStrictEqual(csched.splitInstructorNames_('Marwick, Ben / Grant, Jenna'), ['Marwick, Ben', 'Grant, Jenna']);

  // Build extra sources from TA_Evaluations, Enrollments, and Students
  const extra = csched.buildExtraInstructorSources_({
    taEvaluations: [{ Prof_Name: 'Prof Eva', Prof_Email: 'eva@washington.edu' }],
    gradEnrollments: [{ Instructor_Names: 'Dr. Enroll One / Dr. Enroll Two', Instructor_Emails: 'e1@uw.edu, e2@washington.edu' }],
    gradStudents: [{ Name: 'Predoc, Alex', Preferred_First: 'Lex', Email: 'apredoc@uw.edu' }]
  });
  assert.strictEqual(extra.taEvalInstructors.length, 1);
  assert.strictEqual(extra.enrollmentInstructors.length, 2);
  assert.strictEqual(extra.gradStudentInstructors.length, 2);

  // Priority order: Grad Review Instructors > TA_Evaluations > Enrollments > Students > People Directory
  const m1 = csched.matchInstructorEmail_('Prof Eva', [], [], extra.combined);
  assert.strictEqual(m1.email, 'eva@washington.edu');
  assert.strictEqual(m1.source, 'TA_EVALUATIONS');

  const m2 = csched.matchInstructorEmail_('Enroll Two', [], [], extra.combined);
  assert.strictEqual(m2.email, 'e2@washington.edu');
  assert.strictEqual(m2.source, 'GRAD_REVIEW_ENROLLMENTS');

  const m3 = csched.matchInstructorEmail_('Lex Predoc', [], [], extra.combined);
  assert.strictEqual(m3.email, 'apredoc@uw.edu');
  assert.strictEqual(m3.source, 'GRAD_REVIEW_STUDENTS');

  // Comma-separated co-instructors matched across mixed sources
  const mCo = csched.matchInstructorEmail_('Ben Marwick, Prof Eva', [{ TS_Name: 'Marwick, Ben', Email: 'bmarwick@uw.edu' }], [], extra.combined);
  assert.strictEqual(mCo.email, 'bmarwick@uw.edu, eva@washington.edu');

  // extractForecastMetadata_ falls back to Courses.Lead_Instructors when Forecast Instructor is TBA
  const fcMeta = csched.extractForecastMetadata_(
    [{ Quarter: 'Autumn', Year: '2027', Prefix: 'ARCHY', 'Course #': '205', Instructor: 'TBA', '# TAs': 1 }],
    [{ Course_Code: 'ARCHY 205', Title: 'Principles of Archaeology', Lead_Instructors: 'Ben Marwick' }]
  );
  const hit = csched.lookupForecastMeta_(fcMeta, 'AUT27', 'ARCHY 205');
  assert(hit && hit.instructorName === 'Ben Marwick', 'Courses.Lead_Instructors must fill TBA Forecast instructor');

  // People directory fallback HTML accepts @washington.edu
  const parsedPeople = csched.parsePeopleDirectoryHtml_(
    '<div class="person"><h3 class="person-name">Jane Wash</h3><a href="mailto:jwash@washington.edu">jwash@washington.edu</a></div>'
  );
  assert.strictEqual(parsedPeople.length, 1);
  assert.strictEqual(parsedPeople[0].email, 'jwash@washington.edu');

  // SheetAdmin passes Courses and extraInstructors
  const saSrc = fs.readFileSync(path.join(appDir, 'SheetAdmin.gs'), 'utf8');
  assert(saSrc.includes('extractForecastMetadata_(rawForecast, readTabObjects_(CONFIG.TABS.COURSES))'));
  assert(saSrc.includes('instDir.extraInstructors'));
  assert(saSrc.includes('res.sourceCounts') && saSrc.includes('res.directoryError'));
});

// ---------------------------------------------------------------------------
// 11. Launch Dashboard Lifecycle State Classifier & UW Academic Calendar URL
// ---------------------------------------------------------------------------
test('E-LAUNCH-1: LaunchService classifies completed/current/upcoming lifecycle stages and exposes UW Academic Calendar URL', () => {
  assert.strictEqual(lnc.UW_ACADEMIC_CALENDAR_URL_, 'https://www.washington.edu/students/reg/calendar.html');

  const metrics = lnc.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v1.0', App_Due_Date: '2027-04-01' },
    courses: [{ Course_Code: 'ANTH 213', Active: 'TRUE', Summer_Only: 'FALSE' }],
    facultyRequests: [{ Cycle_ID: '2027-28', Course_Code: 'ANTH 213', Review_Status: 'CONFIRMED' }],
    forecastCoverage: { checkedForecastCourses: 1, missingCourses: [], missingCriteria: [], allCovered: true },
    applications: [{ Cycle_ID: '2027-28', Status: 'SUBMITTED', Student_Email: 'a@uw.edu', Funding_Verification_Status: 'GPC_VERIFIED', Self_Funded_AU: 'YES' }],
    assignments: [{ Cycle_ID: '2027-28', Assignment_Status: 'PROPOSED', TA_Email: 'a@uw.edu', Quarter: 'AUT27', Course_Code: 'ANTH 213' }],
    guaranteedCoverage: { totalObligations: 1, coveredCount: 1, uncoveredCount: 0, doubleBookedCount: 0, allCovered: true, uncoveredItems: [] }
  });

  const lc = lnc.computeLifecycleStageState_(metrics.stages, { Cycle_ID: '2027-28', Published_Version: 'v1.0', App_Due_Date: '2027-04-01' }, '2027-05-01');
  assert.strictEqual(lc.stages.length, 7);
  assert.strictEqual(lc.stages[0].state, 'completed');
  assert.strictEqual(lc.stages[1].state, 'completed');
  assert.strictEqual(lc.stages[2].state, 'completed');
  assert.strictEqual(lc.stages[3].state, 'current'); // guaranteedCoverage (offers not started yet)
  assert.strictEqual(lc.stages[4].state, 'upcoming');
  assert.strictEqual(lc.stages[5].state, 'upcoming');
  assert.strictEqual(lc.stages[6].state, 'upcoming');
  assert.strictEqual(lc.currentStage.key, 'guaranteedCoverage');
  assert(lc.currentStage.primaryActionLabel && lc.currentStage.primaryActionView);
});

// ---------------------------------------------------------------------------
// 12. LaunchPage Compact Redesign & Accordions
// ---------------------------------------------------------------------------
test('E-LAUNCH-2: LaunchPage has top Current Stage hero, 7-stage lifecycle states, UW Calendar link, Step 0 accordions, and zero sparklines', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  // Wave O4 removed #currentStageHero ("Where We Are Now"); Wave O2/O3 added #cycleSwitcherBar
  assert(!html.includes('id="currentStageHero"'), 'Wave O4 deletes #currentStageHero');
  assert(html.includes('id="cycleSwitcherBar"'), 'Wave O3 adds two-year #cycleSwitcherBar');
  assert(html.includes('class="tag in-progress"'), 'Wave O5 renders uniform dark rows with subtle In progress badge');
  assert(html.includes('id="lnkUwCalendar"') && html.includes('https://www.washington.edu/students/reg/calendar.html'));
  assert(html.includes('class="qfill-compact"'), 'Wave O8 renders compact quarterly TA fill strip (.qfill-compact)');
  assert(!html.includes('facultySparkSvg') && !html.includes('applicationsSparkSvg'), '14-day sparklines must be removed');
  // Wave H5: Step 0 utility panels are integrated inside expandable End-to-End Workflow Status rows
  assert(html.includes('buildStep0ToolsHtml') && html.includes('subRoster') && html.includes('subMyGrad') && html.includes('subLegacy'));
});

// ---------------------------------------------------------------------------
// 13. Student Profile Timeline Enrichment & Strict Direct MyGrad Links (EvaluationBridge.gs)
// ---------------------------------------------------------------------------
test('E-PROF-1: EvaluationBridge enriches timeline cells with eval/timesheet/jobDesc links, returns appUrl & strict MyGrad URLs, and never reads Confidential', () => {
  const tl = brg.buildFundingTeachingTimeline_(
    [{ Cycle_ID: '2026-27', Funded_AU: 'YES', Funding_Type: 'TA' }],
    [],
    [{
      Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 213', Assignment_Status: 'COMPLETED',
      Guaranteed_Funding_Quarter: 'YES',
      Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TS1/edit',
      Job_Desc_PDF_URL: 'https://drive.google.com/file/d/JD1/view',
      Eval_PDF_URL: '',
      Eval_Status: '',
      Eval_Timesheet_Uploaded: 'NO'
    }],
    [],
    [{
      Term: 'Autumn 2026', Course_Code: 'ANTH 213', Status: 'COMPLETED',
      Final_PDF_Link: 'https://drive.google.com/file/d/EVAL1/view',
      _timesheetUploaded: true
    }]
  );
  assert.strictEqual(tl.length, 1);
  assert.strictEqual(tl[0].au.evalPdfUrl, 'https://drive.google.com/file/d/EVAL1/view');
  assert.strictEqual(tl[0].au.evalStatus, 'COMPLETED');
  assert.strictEqual(tl[0].au.timesheetUrl, 'https://docs.google.com/spreadsheets/d/TS1/edit');
  assert.strictEqual(tl[0].au.timesheetUploaded, true);
  assert.strictEqual(tl[0].au.jobDescPdfUrl, 'https://drive.google.com/file/d/JD1/view');

  // With ID_ONLY sentinel in transcriptPrefill -> direct MyGrad URLs populated
  const withId = brg.aggregateStudentProfile_('alice@uw.edu', {
    transcriptPrefill: [{ Student_Email: 'alice@uw.edu', Criterion_ID: '__MYGRAD_ID__', Prefill_Mode: 'ID_ONLY', MyGrad_ID: '888999' }],
    assignments: [],
    taEvaluations: []
  });
  assert.strictEqual(withId.mygradId, '888999');
  assert.strictEqual(withId.mygradDetailUrl, 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=888999');
  assert.strictEqual(withId.mygradTranscriptUrl, 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/transcript?id=888999');
  assert(withId.appUrl && withId.appUrl.includes('/a/macros/uw.edu/s/'), 'Profile payload must include canonical appUrl');

  // Without MyGrad ID -> empty strings (no generic studentlist fallback on mygradDetailUrl/mygradTranscriptUrl)
  const withoutId = brg.aggregateStudentProfile_('noid@uw.edu', { transcriptPrefill: [] });
  assert.strictEqual(withoutId.mygradId, '');
  assert.strictEqual(withoutId.mygradDetailUrl, '');
  assert.strictEqual(withoutId.mygradTranscriptUrl, '');

  // Strict FERPA / Confidential tab exclusion check
  const ebSrc = fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8');
  assert(!/getSheetByName\s*\(\s*['"]Confidential['"]\s*\)/i.test(ebSrc));
  assert(!/CONFIDENTIAL_SPREADSHEET_ID/.test(ebSrc));
});

// ---------------------------------------------------------------------------
// 14. StudentProfilePage Wave E2 UI: Direct MyGrad links, Collapsible Eligibility, Timeline Icons
// ---------------------------------------------------------------------------
test('E-PROF-2: StudentProfilePage renders direct MyGrad buttons or quiet notice, collapsible eligibility accordions, and timeline icons', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(html.includes('MyGrad Student Page ↗') && html.includes('MyGrad Transcript ↗'));
  assert(html.includes('Sync MyGrad IDs on Launch to enable direct link'));
  assert(!html.includes('p.mygradListUrl'), 'StudentProfilePage must not fall back to generic mygradListUrl');
  assert(html.includes('<details class="elig-acc">'));
  assert(html.includes('slot.evalPdfUrl') && html.includes('slot.timesheetUrl') && html.includes('slot.jobDescPdfUrl'));
  assert(html.includes('📄') && html.includes('🕒') && html.includes('📋'));
});

// ---------------------------------------------------------------------------
// 15. RoundTripTests.gs Fixes (#42)
// ---------------------------------------------------------------------------
test('E-RT-1: RoundTripTests.gs derives cycleYearLabel dynamically and passes structured 4th declineReason arg', () => {
  const rtSrc = fs.readFileSync(path.join(appDir, 'RoundTripTests.gs'), 'utf8');
  assert(rtSrc.includes('const cycleYearLabel ='), 'RoundTripTests.gs must derive cycleYearLabel dynamically from ACTIVE_CYCLE_ID');
  assert(!rtSrc.includes('for the 2027-28 academic year'), 'RoundTripTests.gs must not hardcode 2027-28 in the synthetic funding PDF');
  assert(
    rtSrc.includes("'Obtained funding from elsewhere (fellowship, RA, grant, external TA)'"),
    'RoundTripTests.gs must pass a valid 4th declineReason argument to respondToTaOffer'
  );
  // Confirm the passed decline reason passes validateDeclinePayload_
  const check = mlr.validateDeclinePayload_(
    'DECLINED',
    'Obtained funding from elsewhere (fellowship, RA, grant, external TA)',
    'Received external fellowship covering Winter quarter (round-trip test)'
  );
  assert.strictEqual(check.ok, true);
  assert.strictEqual(check.isExternalFunding, true);
});

// ---------------------------------------------------------------------------
// 16. Documentation Style Rules & Privacy Policy Anchor
// ---------------------------------------------------------------------------
test('E-DOC-1: ta-allocation-workflow/README.md preserves #privacy-policy and follows all prose style rules', () => {
  const readme = fs.readFileSync(path.join(repoRoot, 'ta-allocation-workflow/README.md'), 'utf8');
  assert(/^## Privacy Policy$/m.test(readme), 'README.md must keep ## Privacy Policy heading');
  assert(!/[\u2014\u2013]/.test(readme), 'README.md must contain zero em or en dashes');
  assert(!/\b(lean|carry|weigh|stand|hold)\b/i.test(readme), 'README.md must avoid banned standalone words');
  assert(readme.includes('wave_e.test.js') || readme.includes('*.test.js'), 'README.md must list test commands covering wave_e.test.js or *.test.js');
  assert(readme.includes('Sync MyGrad IDs'), 'README.md must document fast 2-second MyGrad ID sync');
  assert(readme.includes('Batch Send Emails'), 'README.md must document Workbench batch email sending');
  assert(readme.includes('?view=ase-doc&section='), 'README.md must document ASE policy deep links');
});

// ---------------------------------------------------------------------------
// 17. Visual Identity & Email Accent Preservation Guard
// ---------------------------------------------------------------------------
test('E-GUARD-1: All 10 web HTML pages keep UW Husky palette with zero 999px pills; outgoing emails stay warm ochre #8A5A00', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML files');
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(/#4B2E83/i.test(src), f + ' missing Husky purple #4B2E83');
    assert(/#85754D/i.test(src), f + ' missing Husky gold #85754D');
    assert(!src.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify(...) ?>');
    const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
    assert(!/border-radius\s*:\s*999px/i.test(noComments), f + ' must not use 999px pill CSS');
  });

  const emailOut = mlr.composeAssignmentEmail_({
    Quarter: 'AUT27', Course_Code: 'ANTH 213', Instructor_Name: 'Prof X',
    Instructor_Email: 'px@uw.edu', TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu',
    Contract_Start_Date: '2027-09-16'
  }, { timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS/edit' });
  assert(emailOut.htmlBody.includes('#8A5A00'), 'Outgoing email must keep warm-ochre #8A5A00');
  assert(!emailOut.htmlBody.includes('#4B2E83'), 'Outgoing email must not use Husky purple');
});

// ---------------------------------------------------------------------------
// 18. Full Syntax Compilation Guard across all .gs, bookmarklet, and 10 HTML <script> blocks
// ---------------------------------------------------------------------------
test('E-GUARD-2: All .gs files, bookmarklet-mygrad-table-audit.js, and all 10 HTML <script> blocks compile cleanly via vm.Script', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert(gsFiles.length >= 21, 'Expected at least 21 .gs files');
  gsFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    new vm.Script(src, { filename: f });
  });

  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  new vm.Script(bkSrc, { filename: 'bookmarklet-mygrad-table-audit.js' });

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12);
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

// ---------------------------------------------------------------------------
// 19. Decline Copy & Zero-Count Guardrail Suppression (OfferConfirmPage + WorkbenchPage)
// ---------------------------------------------------------------------------
test('E-FIX-1: OfferConfirmPage omits guaranteed funding record wording and Workbench guardrail suppresses 0 double-booked', () => {
  const offerHtml = fs.readFileSync(path.join(appDir, 'OfferConfirmPage.html'), 'utf8');
  assert(!/guaranteed funding record/i.test(offerHtml), 'OfferConfirmPage must not mention guaranteed funding record');
  assert(!/update your funding record/i.test(offerHtml), 'OfferConfirmPage must not mention updating funding record');
  assert(offerHtml.includes('update our TA records'), 'OfferConfirmPage should use neutral department records wording');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('sendInstructorJobDescriptionInvite'), 'WorkbenchPage must wire manual JD Invite button');
  assert(!wbHtml.includes("cov.uncoveredCount + ' uncovered and ' + cov.doubleBookedCount"), 'Guardrail alert must not unconditionally print 0 double-booked');
  assert(wbHtml.includes('if (Number(cov.doubleBookedCount || 0) > 0)'), 'Guardrail alert must guard doubleBookedCount > 0');
});

// ---------------------------------------------------------------------------
// 20. Job Description Dual-Role Resolution & Completed Summary (JobDescriptionService + Page)
// ---------------------------------------------------------------------------
test('E-FIX-2: JobDescriptionService resolves dual-role TA_REVIEW_PENDING to TA and JobDescriptionPage renders signed summary', () => {
  const jd = require(path.join(appDir, 'JobDescriptionService.gs'));
  // Self-test case: same email for instructor and TA
  const rInstr = jd.resolveJobDescriptionViewerRole_('bmarwick@uw.edu', 'bmarwick@uw.edu', 'bmarwick@uw.edu', 'INSTRUCTOR_PENDING', true);
  assert.strictEqual(rInstr.role, 'INSTRUCTOR');
  assert.strictEqual(rInstr.canActAsInstructor, true);
  assert.strictEqual(rInstr.canActAsTa, true);

  const rTa = jd.resolveJobDescriptionViewerRole_('bmarwick@uw.edu', 'bmarwick@uw.edu', 'bmarwick@uw.edu', 'TA_REVIEW_PENDING', true);
  assert.strictEqual(rTa.role, 'TA', 'Dual-role viewer must default to TA when status is TA_REVIEW_PENDING');

  const rOnlyTa = jd.resolveJobDescriptionViewerRole_('ta@uw.edu', 'prof@uw.edu', 'ta@uw.edu', 'INSTRUCTOR_PENDING', false);
  assert.strictEqual(rOnlyTa.role, 'TA');
  assert.strictEqual(rOnlyTa.canActAsInstructor, false);
  assert.strictEqual(rOnlyTa.canActAsTa, true);

  const jdHtml = fs.readFileSync(path.join(appDir, 'JobDescriptionPage.html'), 'utf8');
  assert(jdHtml.includes('setRoleView'), 'JobDescriptionPage must provide dual-role view switcher');
  assert(jdHtml.includes('signed-summary'), 'JobDescriptionPage must display full signed summary on COMPLETED');
});

// ---------------------------------------------------------------------------
// 21. Dedicated Instructor Job Description Invite Email & Auto-Trigger on TA Accept
// ---------------------------------------------------------------------------
test('E-FIX-3: Dedicated Instructor JD Invite email uses warm ochre, triggers on TA accept, and RoundTripTests leaves interactive row', () => {
  const jd = require(path.join(appDir, 'JobDescriptionService.gs'));
  const mail = jd.composeInstructorJobDescriptionInviteEmail_({
    Assignment_ID: 'ASG-TEST-1',
    Quarter: 'WI28',
    Course_Code: 'ANTH 377',
    Meeting_Schedule: 'TTh 3:30-5:20',
    Instructor_Name: 'Prof Ben Marwick',
    Instructor_Email: 'bmarwick@uw.edu',
    TA_Name: 'Alex Kim',
    TA_Email: 'akim@uw.edu',
    Contract_Start_Date: '2027-12-16'
  }, {
    jdUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=job-description&token=abc',
    timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS/edit'
  });

  assert.strictEqual(mail.templateCode, 'JD-INSTRUCTOR-INVITE');
  assert.strictEqual(mail.to, 'bmarwick@uw.edu');
  assert(mail.subject.includes('Complete TA Job Description'), 'Subject should clearly state action needed');
  assert(mail.htmlBody.includes('#8A5A00'), 'Instructor JD invite email must keep warm-ochre #8A5A00');
  assert(mail.htmlBody.includes('Teaching Assistant Job Description form'), 'Email must include inline Teaching Assistant Job Description form link');
  assert(!/display:inline-block;padding:/i.test(mail.htmlBody), 'Wave H3 removes styled CTA buttons from emails');
  assert(mail.htmlBody.includes('view=job-description&amp;token=abc') || mail.htmlBody.includes('view=job-description&token=abc'), 'Email must link to tokenized JD form');

  const mailerSrc = fs.readFileSync(path.join(appDir, 'AssignmentMailer.gs'), 'utf8');
  assert(mailerSrc.includes('sendInstructorJobDescriptionInviteForRow_'), 'respondToTaOffer must auto-trigger Instructor JD invite on ACCEPTED');

  const rtSrc = fs.readFileSync(path.join(appDir, 'RoundTripTests.gs'), 'utf8');
  assert(rtSrc.includes("testAsgId + '-LIVE'"), 'RoundTripTests must create interactive un-signed -LIVE row when keepTestData is true');
});

console.log('\nALL ' + passed + ' WAVE E TESTS PASSED.');
