/**
 * Wave I Test Suite (Tasks I1-I4 + V8 Global Scope & UI Guards)
 *
 * Covers:
 *   I1: 1-Click Direct MyGrad Continuing Roster Sync (`mergeContinuingStudentRow_`,
 *       `syncContinuingRosterFromMyGrad`, `SYNC_CONTINUING_ROSTER` freshness,
 *       `LaunchPage.html` prefill bridge & live 3-step checklist)
 *   I2: Mandatory Funding Offer Letter Upload on Every Funded Application
 *       (`validateFundingLetterUploadRequirement_`, `saveStudentApplication`,
 *       `StudentApplyPage.html` client-side check & banners)
 *   I3: Full Un-Truncated Faculty Course View (`FacultyUpdatePage.html` + `AseDocService.gs` parity)
 *   I4: 4th Workbench Tab `Job Descriptions` (`buildJobDescriptionSummaryRows_`,
 *       `getWorkbenchData`, `WorkbenchPage.html` filters/sorting/cell fills/actions)
 *   Guards: Combined Apps Script V8 global scope across all 21 .gs files,
 *           single-tooltip & sans-serif compliance, Husky palette/template/pill guards,
 *           static DOM listener safety, and full vm.Script syntax compilation.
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
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const launch = require(path.join(appDir, 'LaunchService.gs'));
global.formatRelativeAge_ = launch.formatRelativeAge_;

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

console.log('Running Wave I (I1-I4: 1-Click MyGrad Roster Sync, Mandatory Funding Upload, Full Faculty View, Workbench JD Tab & V8 Global Scope Guards) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. I1: mergeContinuingStudentRow_ non-destructive merge & defaults
// ---------------------------------------------------------------------------
test('I1: mergeContinuingStudentRow_ preserves manual Grad Review columns and defaults new student Status to ACTIVE', () => {
  const nowIso = '2027-05-15T18:30:00.000Z';
  const existing = {
    Email: 'carly@uw.edu',
    Name: 'Nguyen, Carly',
    Preferred_First: 'Carly-Custom',
    Program: 'MA',
    Subfield: 'ARCHY',
    Entry_Quarter: 'AUT2025',
    Advisor_Emails: 'bmarwick@uw.edu',
    Chair_Email: 'bmarwick@uw.edu',
    GSR_Email: 'gsr@uw.edu',
    Alternate_Reviewer: 'alt@uw.edu',
    Status: 'ON_LEAVE',
    GPA: '3.85',
    Leave_Ends: 'SPR2027',
    Has_Advisor: 'Yes',
    Has_Doc_Comm: 'No',
    Has_Masters_Comm: 'Yes',
    Has_Reading_Comm: 'No',
    UW_Degrees: 'BA 2024',
    Candidacy_Date: '2026-06-01',
    ANTH800_Credits: 15,
    Courses_JSON: '[{"course":"ARCHY 535"}]',
    Updated_At: '2026-10-01T00:00:00.000Z'
  };

  const incoming = {
    email: 'CARLY@UW.EDU',
    mygradId: '1234567',
    name: 'Nguyen, Carly M.',
    preferredFirst: 'Carly',
    program: 'PHD',
    entryQuarter: 'AUT2025',
    gpa: '3.92',
    leaveEnds: '',
    hasAdvisor: 'Yes',
    hasDocComm: 'Yes',
    hasMastersComm: 'Yes',
    hasReadingComm: 'Yes',
    uwDegrees: 'BA 2024; MA 2026',
    candidacyDate: '2027-03-10',
    anth800Credits: 25
  };

  const merged = launch.mergeContinuingStudentRow_(existing, incoming, nowIso);
  assert.strictEqual(merged.Email, 'carly@uw.edu');
  assert.strictEqual(merged.Name, 'Nguyen, Carly M.');
  assert.strictEqual(merged.Preferred_First, 'Carly-Custom', 'Must preserve non-empty manual Preferred_First');
  assert.strictEqual(merged.Program, 'PHD');
  assert.strictEqual(merged.Subfield, 'ARCHY', 'Must preserve manual Subfield');
  assert.strictEqual(merged.Advisor_Emails, 'bmarwick@uw.edu', 'Must preserve Advisor_Emails');
  assert.strictEqual(merged.Chair_Email, 'bmarwick@uw.edu', 'Must preserve Chair_Email');
  assert.strictEqual(merged.GSR_Email, 'gsr@uw.edu', 'Must preserve GSR_Email');
  assert.strictEqual(merged.Alternate_Reviewer, 'alt@uw.edu', 'Must preserve Alternate_Reviewer');
  assert.strictEqual(merged.Status, 'ON_LEAVE', 'Must preserve non-empty Status');
  assert.strictEqual(merged.GPA, '3.92');
  assert.strictEqual(merged.Leave_Ends, '');
  assert.strictEqual(merged.Has_Doc_Comm, 'Yes');
  assert.strictEqual(merged.Has_Reading_Comm, 'Yes');
  assert.strictEqual(merged.UW_Degrees, 'BA 2024; MA 2026');
  assert.strictEqual(merged.Candidacy_Date, '2027-03-10');
  assert.strictEqual(merged.ANTH800_Credits, 25);
  assert.strictEqual(merged.Courses_JSON, '[{"course":"ARCHY 535"}]', 'Must preserve Courses_JSON');
  assert.strictEqual(merged.Updated_At, nowIso);

  const brandNew = launch.mergeContinuingStudentRow_(null, {
    email: 'newstu@uw.edu',
    name: 'Kim, Alex',
    preferredFirst: 'Alex',
    program: 'PHD',
    entryQuarter: 'AUT2026',
    gpa: '4.0'
  }, nowIso);
  assert.strictEqual(brandNew.Email, 'newstu@uw.edu');
  assert.strictEqual(brandNew.Preferred_First, 'Alex');
  assert.strictEqual(brandNew.Status, 'ACTIVE', 'New students must default Status to ACTIVE');
  assert.strictEqual(brandNew.Subfield, '');
  assert.strictEqual(brandNew.Updated_At, nowIso);
});

// ---------------------------------------------------------------------------
// 2. I1: Partial-fetch safety & exact 22-column Students header parity with Grad Review
// ---------------------------------------------------------------------------
test('I1: mergeContinuingStudentRow_ preserves Candidacy_Date/ANTH800_Credits when undefined and matches Grad Review schema', () => {
  const existing = {
    Email: 'alex@uw.edu',
    Name: 'Kim, Alex',
    Status: 'ACTIVE',
    Candidacy_Date: '2026-05-20',
    ANTH800_Credits: 30
  };
  const partialIncoming = {
    email: 'alex@uw.edu',
    name: 'Kim, Alex',
    gpa: '3.95'
    // candidacyDate and anth800Credits intentionally omitted (undefined) due to failed MyGrad fetch
  };
  const merged = launch.mergeContinuingStudentRow_(existing, partialIncoming, '2027-05-15T18:30:00.000Z');
  assert.strictEqual(merged.Candidacy_Date, '2026-05-20', 'Must not overwrite Candidacy_Date when undefined');
  assert.strictEqual(merged.ANTH800_Credits, 30, 'Must not overwrite ANTH800_Credits when undefined');
  assert.strictEqual(merged.GPA, '3.95');

  // Verify exact 22-column Students header parity with grad-progress-review-workflow/app/Config.gs
  const gprConfigSrc = fs.readFileSync(path.join(suiteRoot, 'grad-progress-review-workflow/app/Config.gs'), 'utf8');
  const m = gprConfigSrc.match(/Students:\s*\[([\s\S]*?)\]/);
  assert(m, 'Must find SCHEMA_.Students in grad-progress-review-workflow/app/Config.gs');
  const gprHeaders = Array.from(m[1].matchAll(/'([^']+)'/g)).map(x => x[1]);
  assert.deepStrictEqual(launch.GRAD_REVIEW_STUDENTS_HEADERS_, gprHeaders, 'GRAD_REVIEW_STUDENTS_HEADERS_ must match Grad Review Config.gs SCHEMA_.Students verbatim');
});

// ---------------------------------------------------------------------------
// 3. I1: SYNC_CONTINUING_ROSTER freshness integration & server wiring
// ---------------------------------------------------------------------------
test('I1: buildLaunchFreshness_ picks up SYNC_CONTINUING_ROSTER and syncContinuingRosterFromMyGrad saves MyGrad IDs & audits', () => {
  const nowMs = Date.parse('2027-05-15T18:00:00Z');
  const fr = launch.buildLaunchFreshness_({
    roster: { lastUpdatedAt: '2027-05-01T12:00:00Z' },
    auditLog: [
      { Action: 'SYNC_CONTINUING_ROSTER', Timestamp: '2027-05-14T12:00:00Z' }
    ]
  }, nowMs);
  assert.strictEqual(fr.rosterUpdatedAt, '2027-05-14T12:00:00Z');
  assert.strictEqual(fr.rosterAge, '1 day ago (14 May 2027)');

  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(launchGs.includes('function syncContinuingRosterFromMyGrad(payload)'));
  assert(launchGs.includes('GRAD_REVIEW_SPREADSHEET_ID'));
  assert(launchGs.includes('saveMyGradIdsBatch('));
  assert(launchGs.includes("logAudit_('SYNC_CONTINUING_ROSTER'"));
});

// ---------------------------------------------------------------------------
// 4. I1: LaunchPage.html 1-click MyGrad prefill bridge parity with bookmarklet
// ---------------------------------------------------------------------------
test('I1: LaunchPage.html wires #syncRosterMyGradBtn prefill protocol, 3-step checklist, and Grad Review backup focus hint', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');

  assert(html.includes('id="syncRosterMyGradBtn"'), 'Must render primary #syncRosterMyGradBtn inside Step 0');
  assert(html.includes('Sync Continuing Roster from MyGrad'));
  assert(html.includes("pendingMyGradConfig = { type: 'mygrad-config', mode: 'prefill', quarters: [] }"));
  assert(bkSrc.includes("'prefill'") && /type:\s*'mygrad-ready'/.test(bkSrc) && /type:\s*'mygrad-data'/.test(bkSrc));
  assert(html.includes("d.type === 'mygrad-data' && d.mode === 'prefill'"));
  assert(html.includes('.syncContinuingRosterFromMyGrad(d)'));
  assert(html.includes('id="rosterSyncSteps"') && html.includes('renderRosterSyncChecklist('));
  assert(
    html.includes('1. MyGrad tab opened') &&
    html.includes("mygradBookmarkletLink('MyGrad Table Audit bookmarklet')") &&
    html.includes('3. Saving continuing students and MyGrad IDs...'),
    'Roster sync 3-step checklist must include steps 1-3 with clickable MyGrad Table Audit bookmarklet link (Wave J5)'
  );
  assert(html.includes('Open Grad Review Roster (backup)') && html.includes("window.addEventListener('focus'"));
});

// ---------------------------------------------------------------------------
// 5. I2 / AJ3a: validateFundingLetterUploadRequirement_ requires upload when funded
//    and no funding letter is already on file; waives when already on file (Wave AJ3a)
// ---------------------------------------------------------------------------
test('I2/AJ3a: validateFundingLetterUploadRequirement_ requires upload when funded & missing, waives when already on file', () => {
  // Funded final submission with no upload, no current-cycle draft file, and no ledger letter -> MUST FAIL
  const missing = stu.validateFundingLetterUploadRequirement_({
    submitFinal: true,
    selfFundedAU: true,
    selfFundedWI: false,
    selfFundedSP: false
  }, null, null);
  assert.strictEqual(missing.ok, false);
  assert(missing.error.toLowerCase().includes('upload'));

  // Funded final submission with new base64 upload -> PASS
  assert.strictEqual(
    stu.validateFundingLetterUploadRequirement_({
      submitFinal: true,
      selfFundedWI: true,
      uploads: { fundingLetter: { name: 'offer.pdf', mimeType: 'application/pdf', base64: 'JVBERi0=' } }
    }, null, null).ok,
    true
  );

  // Funded final submission with existing current-cycle draft Funding_Letter_File_ID -> PASS
  assert.strictEqual(
    stu.validateFundingLetterUploadRequirement_({
      submitFinal: true,
      selfFundedSP: true
    }, { Funding_Letter_File_ID: 'drive-file-2027' }, null).ok,
    true
  );

  // Funded final submission with explicit payload.fundingLetterFileId -> PASS
  assert.strictEqual(
    stu.validateFundingLetterUploadRequirement_({
      submitFinal: true,
      selfFundedAU: true,
      fundingLetterFileId: 'drive-file-2027'
    }, null, null).ok,
    true
  );

  // Funded final submission with verifiedFunding letter already on file -> PASS (Wave AJ3a)
  assert.strictEqual(
    stu.validateFundingLetterUploadRequirement_({
      submitFinal: true,
      selfFundedAU: true
    }, null, { verified: true, hasLetterOnFile: true, archiveFileId: 'arch-letter-1' }).ok,
    true
  );

  // Funded DRAFT save without upload yet -> PASS
  assert.strictEqual(
    stu.validateFundingLetterUploadRequirement_({
      submitFinal: false,
      selfFundedAU: true
    }, null, null).ok,
    true
  );

  // Unfunded final submission without upload -> PASS
  assert.strictEqual(
    stu.validateFundingLetterUploadRequirement_({
      submitFinal: true,
      selfFundedAU: false,
      selfFundedWI: false,
      selfFundedSP: false
    }, null, null).ok,
    true
  );

  // Verify saveStudentApplication() wires validator with verifiedFunding
  const stuGs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuGs.includes('validateFundingLetterUploadRequirement_(payload, existing, verifiedFunding)'));
});

// ---------------------------------------------------------------------------
// 6. I2 / AJ3a: StudentApplyPage.html hides upload box when letter is already on file,
//    and requires upload client-side when funded and missing
// ---------------------------------------------------------------------------
test('I2/AJ3a: StudentApplyPage.html hides funding upload when letter is on file and blocks final submit when missing', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(html.includes('function hasFundingLetterAlreadyOnFile(d)'));
  assert(html.includes('id="fundingOnFileBanner"'));
  assert(html.includes('const showFundingUpload = !alreadyHasLetter;'));
  assert(html.includes('id="fundingUploadPill"') && html.includes('id="fundingStep1Hint"'));
  assert(html.includes('if (mustBeComplete && anyFunded && !fFund && !alreadyHasLetter)'));
  assert(html.includes('goStep(4);'));
  assert(html.includes('id="fileFunding"') && html.includes('onchange="renderReviewSummary()"'));
});

// ---------------------------------------------------------------------------
// 7. I3: FacultyUpdatePage.html renders complete untruncated course details immediately
// ---------------------------------------------------------------------------
test('I3: FacultyUpdatePage.html removes 260-char truncation and renders all course fields & mapped criteria immediately', () => {
  const html = fs.readFileSync(path.join(appDir, 'FacultyUpdatePage.html'), 'utf8');
  assert(!html.includes('.slice(0, 260)'), 'Must remove 260-char truncation on c.jobDescription');
  [
    'Quarters Usually Offered:',
    'Lead Instructors:',
    'Current Job Description:',
    'Current Course Eligibility:',
    'Standardized Criteria:',
    'Other Criteria:',
    'c.renderedCriteria',
    'c.quartersOffered',
    'c.leadInstructors',
    'c.otherCriteria',
    'c.jobDescription',
    'c.rawCourseEligibility',
    'Propose Edits',
    'class="edit-box"'
  ].forEach(tok => {
    assert(html.includes(tok), 'FacultyUpdatePage.html missing expected I3 token: ' + tok);
  });

  // Verify AseDocService.gs emits all those exact camelCase fields on courses
  const aseGs = fs.readFileSync(path.join(appDir, 'AseDocService.gs'), 'utf8');
  ['quartersOffered:', 'jobDescription:', 'rawCourseEligibility:', 'otherCriteria:', 'leadInstructors:', 'renderedCriteria:'].forEach(k => {
    assert(aseGs.includes(k), 'AseDocService.gs missing field ' + k);
  });
});

// ---------------------------------------------------------------------------
// 8. I4: buildJobDescriptionSummaryRows_ joins Job_Descriptions onto active Assignments cleanly
// ---------------------------------------------------------------------------
test('I4: buildJobDescriptionSummaryRows_ excludes DECLINED rows, classifies all 4 JD states, and builds form/PDF URLs', () => {
  const appUrl = 'https://script.google.com/a/macros/uw.edu/s/TEST/exec';
  const assignments = [
    {
      Assignment_ID: 'ASG-1', Quarter: 'AUT27', Course_Code: 'ANTH 213', Slot_Index: 1,
      Instructor_Name: 'Ben Marwick', Instructor_Email: 'bmarwick@uw.edu',
      TA_Name: 'Carly Nguyen', TA_Email: 'cnguyen@uw.edu',
      Guaranteed_Funding_Quarter: 'Yes', Assignment_Status: 'ACTIVE',
      Job_Desc_Status: 'COMPLETED', Job_Desc_Token: 'tok-1', Job_Desc_PDF_URL: 'https://drive.google.com/file/d/PDF1/view'
    },
    {
      Assignment_ID: 'ASG-2', Quarter: 'AUT27', Course_Code: 'ARCHY 205', Slot_Index: 1,
      Instructor_Name: 'Sara Gonzalez', Instructor_Email: 'gonzalsa@uw.edu',
      TA_Name: 'Alex Kim', TA_Email: 'akim@uw.edu',
      Guaranteed_Funding_Quarter: 'No', Assignment_Status: 'ACCEPTED',
      Job_Desc_Status: 'TA_REVIEW_PENDING', Job_Desc_Token: 'tok-2', Job_Desc_PDF_URL: ''
    },
    {
      Assignment_ID: 'ASG-3', Quarter: 'WIN28', Course_Code: 'BIO A 201', Slot_Index: 1,
      Instructor_Name: 'Melanie Martin', Instructor_Email: 'martinm7@uw.edu',
      TA_Name: 'Sam Lee', TA_Email: 'slee@uw.edu',
      Guaranteed_Funding_Quarter: 'Yes', Assignment_Status: 'ACCEPTED',
      Job_Desc_Status: 'INSTRUCTOR_PENDING', Job_Desc_Token: 'tok-3', Job_Desc_PDF_URL: ''
    },
    {
      Assignment_ID: 'ASG-4', Quarter: 'SPR28', Course_Code: 'ANTH 101', Slot_Index: 2,
      Instructor_Name: 'Jenna Grant', Instructor_Email: 'jgrant@uw.edu',
      TA_Name: 'Pat Cruz', TA_Email: 'pcruz@uw.edu',
      Guaranteed_Funding_Quarter: 'No', Assignment_Status: 'PROPOSED',
      Job_Desc_Status: 'NOT_SENT', Job_Desc_Token: '', Job_Desc_PDF_URL: ''
    },
    {
      Assignment_ID: 'ASG-DEC', Quarter: 'AUT27', Course_Code: 'ANTH 300', Slot_Index: 1,
      Instructor_Name: 'Prof X', Instructor_Email: 'x@uw.edu',
      TA_Name: 'Declined TA', TA_Email: 'dec@uw.edu',
      Guaranteed_Funding_Quarter: 'No', Assignment_Status: 'DECLINED',
      Job_Desc_Status: 'NOT_SENT'
    }
  ];
  const jobDescRows = [
    {
      Assignment_ID: 'ASG-1', Status: 'COMPLETED', Token: 'tok-1',
      Instructor_Signed_At: '2027-09-10T17:00:00Z', TA_Signed_At: '2027-09-12T18:00:00Z',
      Weekly_Hours: 20, PDF_URL: 'https://drive.google.com/file/d/PDF1/view'
    },
    {
      Assignment_ID: 'ASG-2', Status: 'TA_REVIEW_PENDING', Token: 'tok-2',
      Instructor_Signed_At: '2027-09-11T15:00:00Z', TA_Signed_At: '',
      Weekly_Hours: 20, PDF_URL: ''
    }
  ];

  const res = stu.buildJobDescriptionSummaryRows_(assignments, jobDescRows, appUrl);
  assert.deepStrictEqual(res.counts, { total: 4, completed: 1, taPending: 1, instrPending: 1, notSent: 1 });
  assert.strictEqual(res.rows.length, 4, 'DECLINED assignment must be excluded');

  const r1 = res.rows.find(r => r.assignmentId === 'ASG-1');
  assert.strictEqual(r1.instructorCompleted, true);
  assert.strictEqual(r1.taReviewed, true);
  assert.strictEqual(r1.instructorSignedAt, '2027-09-10T17:00:00Z');
  assert.strictEqual(r1.taSignedAt, '2027-09-12T18:00:00Z');
  assert.strictEqual(r1.weeklyHours, 20);
  assert.strictEqual(r1.guaranteedFunding, true);
  assert.strictEqual(r1.pdfUrl, 'https://drive.google.com/file/d/PDF1/view');
  assert.strictEqual(r1.formUrl, appUrl + '?view=job-description&token=tok-1');

  const r2 = res.rows.find(r => r.assignmentId === 'ASG-2');
  assert.strictEqual(r2.jobDescStatus, 'TA_REVIEW_PENDING');
  assert.strictEqual(r2.instructorCompleted, true);
  assert.strictEqual(r2.taReviewed, false);

  const r3 = res.rows.find(r => r.assignmentId === 'ASG-3');
  assert.strictEqual(r3.jobDescStatus, 'INSTRUCTOR_PENDING');
  assert.strictEqual(r3.instructorCompleted, false);
  assert.strictEqual(r3.taReviewed, false);

  const r4 = res.rows.find(r => r.assignmentId === 'ASG-4');
  assert.strictEqual(r4.jobDescStatus, 'NOT_SENT');
  assert.strictEqual(r4.formUrl, '');

  const stuGs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuGs.includes('jobDescriptionSummary: jobDescriptionSummary'), 'getWorkbenchData must return jobDescriptionSummary');
});

// ---------------------------------------------------------------------------
// 9. I4: WorkbenchPage.html 4th tab Job Descriptions controls, sorting, fills, actions
// ---------------------------------------------------------------------------
test('I4: WorkbenchPage.html wires 4th tab Job Descriptions with tally, filters, sorting, subtle cell fills, and PDF/Invite actions', () => {
  const html = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  [
    'data-tab="jds"',
    'id="tabCntJd"',
    'id="tab-jds"',
    'id="jdTallyLine"',
    'id="jdSearch"',
    'id="jdQuarterFilter"',
    'id="jdStatusFilter"',
    'id="jdTable"',
    'function renderJdTable()',
    "sortTh('jd', 'quarter', 'Quarter')",
    "sortTh('jd', 'instructorCompleted', 'Instructor Completed?')",
    "sortTh('jd', 'taReviewed', 'TA Reviewed?')",
    '📄 Open PDF',
    'Open Form',
    'JD Invite',
    'class="cf-ok"',
    'class="cf-warn"',
    'class="cf-muted"'
  ].forEach(tok => {
    assert(html.includes(tok), 'WorkbenchPage.html missing Wave I4 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 10. I-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('I-GUARD-1: All 21 .gs files share a clean combined Apps Script V8 global scope with zero duplicate declarations', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files in ta-allocation-workflow/app/');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 11. I-GUARD-2: Single-tooltip compliance & sans-serif typography
// ---------------------------------------------------------------------------
test('I-GUARD-2: Zero double-tooltips, zero native title=, zero SVG <title> across Workbench/Launch/Profile/Curation; LaunchPage stays sans-serif', () => {
  ['WorkbenchPage.html', 'LaunchPage.html', 'StudentProfilePage.html', 'CurationPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/<[^>]+(?:title="[^"]*"[^>]+data-tip="|data-tip="[^"]*"[^>]+title=")/i.test(html), f + ' has element with both title= and data-tip=');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(html), f + ' contains inner SVG <title>');
    assert(!/\stitle="/i.test(html), f + ' contains native title= attribute');
  });
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!/Georgia|Times New Roman/i.test(launchHtml), 'LaunchPage.html must remain 100% sans-serif');
});

// ---------------------------------------------------------------------------
// 12. I-GUARD-3: Palette, pill, and HtmlService template guards across all 10 web HTML pages
// ---------------------------------------------------------------------------
test('I-GUARD-3: All 10 web HTML pages preserve Husky #4B2E83/#85754D, zero 999px pills, and zero <?= JSON.stringify ?>', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages in ta-allocation-workflow/app/');
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('#4B2E83'), f + ' must preserve UW Husky purple #4B2E83');
    assert(!/border-radius\s*:\s*999px/i.test(html), f + ' must not use 999px rounded pills');
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' must not double-quote via <?= JSON.stringify(...) ?>');
  });
});

// ---------------------------------------------------------------------------
// 13. I-GUARD-4: LaunchPage static DOM listener guard
// ---------------------------------------------------------------------------
test('I-GUARD-4: LaunchPage top-level getElementById(...).addEventListener targets exist in static HTML DOM', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const scriptMatch = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i);
  assert(scriptMatch, 'LaunchPage.html must contain <script>');
  const bodyHtml = html.slice(0, scriptMatch.index);
  const topLevelCalls = Array.from(scriptMatch[1].matchAll(/^\s{4}document\.getElementById\('([^']+)'\)\.addEventListener/gm)).map(m => m[1]);
  topLevelCalls.forEach(id => {
    assert(bodyHtml.includes('id="' + id + '"'), 'Static DOM missing top-level listener target #' + id);
  });
});

// ---------------------------------------------------------------------------
// 14. I-GUARD-5: Full syntax compilation via vm.Script
// ---------------------------------------------------------------------------
test('I-GUARD-5: All .gs files, both bookmarklets, and all 10 HTML <script> blocks compile cleanly via vm.Script', () => {
  fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).forEach(f => {
    new vm.Script(fs.readFileSync(path.join(appDir, f), 'utf8'), { filename: f });
  });
  ['bookmarklet-mygrad-table-audit.js', 'bookmarklet-time-schedule-sections.js'].forEach(bf => {
    new vm.Script(fs.readFileSync(path.join(repoRoot, bf), 'utf8'), { filename: bf });
  });
  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' must contain at least one <script> block');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
});

console.log('\nALL ' + passed + ' WAVE I TESTS PASSED.');
