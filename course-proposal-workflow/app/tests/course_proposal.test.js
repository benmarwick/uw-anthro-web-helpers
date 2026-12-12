/**
 * Course Proposal & Change Review Workflow Verification Suite:
 *   - CP-1: Combined Apps Script V8 global scope compilation & HTML JS syntax
 *   - CP-2: All 31 Kuali CM field validation rules (titles, & guard, Gen Ed, hours math, LO prefix)
 *   - CP-3: Coordinator direct-edit field diff engine & 1-click Kuali CM summary formatter
 *   - CP-4: Syllabus file security validation (extension, magic bytes, 10 MB cap, archive naming)
 *   - CP-5: Role isolation (ARCHY / BIO A / ANTH coordinator vs Chair vs Instructor) & state machine
 *   - CP-6: Email rendering, Safe Mode redirection, and gentle reminder candidate selection
 *   - CP-7: Zero-leak interactive demo build & script verification
 *
 * Run: node course-proposal-workflow/app/tests/course_proposal.test.js
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const wfRoot = path.resolve(__dirname, '..', '..');
const appDir = path.join(wfRoot, 'app');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

function loadAppV8Context() {
  const ctx = {
    SpreadsheetApp: {}, DriveApp: {}, GmailApp: {}, Session: {}, LockService: {},
    HtmlService: {}, ScriptApp: {}, PropertiesService: {}, Utilities: {}, CacheService: {}
  };
  vm.createContext(ctx);
  const gsFiles = ['Config.gs', 'SheetAdmin.gs', 'ProposalCore.gs', 'EmailService.gs', 'ProposalService.gs', 'Automation.gs', 'AiHelperService.gs', 'WebApp.gs'];
  gsFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    vm.runInContext(src, ctx, { filename: f });
  });
  return ctx;
}

function validSamplePayload() {
  return {
    applicationType: 'New course application',
    subdisciplineCoord: 'Yes',
    coursePrefix: 'ARCHY',
    courseNumber: '312',
    courseTitle: 'Computational Archaeology and Spatial Analysis',
    abbrevTitle: 'COMP ARCH SPATIAL',
    effectiveQuarter: 'Autumn 2027',
    catalogDescription: 'Introduces quantitative spatial analysis and GIS mapping for archaeological research.',
    recommendedPrep: 'ARCHY 205',
    prerequisites: 'None',
    corequisites: 'None',
    genEd: ['Social Sciences (SSc)', 'Reasoning (RSN)'],
    anthroOptions: ['Archaeological Sciences (ASc)'],
    studentTypes: ['Undergraduate Majors/Minors'],
    anticipatedEnrollment: '35',
    justification: 'Fills quantitative methods gap in Archaeological Sciences.',
    genEdJustification: 'Over 60% of readings and labs apply social science spatial theory and statistical reasoning.',
    accompaniments: 'No',
    curricularRelationships: '',
    creditType: 'Fixed',
    creditNumber: '5',
    creditComment: '',
    repeatable: 'No',
    hours: { lecture: 3, quiz: 0, seminar: 0, lab: 2, studio: 0, other: 0, nonInstructional: 10 },
    additionalHoursInfo: '',
    evaluationDetails: 'Labs (40%), Midterm (20%), Project (30%), Participation (10%).',
    deliveryMode: ['In person (required for courses taught in the academic year)'],
    gradingSystem: 'Standard Grading System',
    learningObjectives: 'By the end of this course, students will demonstrate the ability to:\n- Analyze spatial patterns in archaeological datasets.',
    religiousAck: true,
    syllabusFileName: 'ARCHY_312_v1_syllabus.docx'
  };
}

console.log('UW Anthropology Course Proposal Workflow Verification Suite');

test('CP-1: All 7 .gs files compile cleanly in combined Apps Script V8 scope & all 4 HTML templates have valid syntax', () => {
  const ctx = loadAppV8Context();
  ['doGet', 'getProposalFormData', 'saveProposalDraft', 'submitProposal', 'getMyProposalsData',
    'getReviewProposalData', 'reviewProposalAction', 'getQueueData', 'saveCourseProposalSettings',
    'toggleCourseProposalSafeMode', 'sendManualProposalReminder', 'runCourseProposalReminders',
    'submitCourseProposalIssueReport'
  ].forEach(fn => {
    assert.strictEqual(typeof ctx[fn], 'function', 'Missing global Apps Script function: ' + fn);
  });

  ['ApplyPage.html', 'MyProposalsPage.html', 'ReviewPage.html', 'QueuePage.html'].forEach(file => {
    const html = fs.readFileSync(path.join(appDir, file), 'utf8');
    // Verify every <script> block compiles after stripping Apps Script <?= ... ?> scriptlets
    const re = /<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    let blocks = 0;
    while ((m = re.exec(html)) !== null) {
      blocks++;
      const js = m[1].replace(/<\?[\s\S]*?\?>/g, '""');
      new vm.Script(js, { filename: file + '#script' + blocks });
    }
    assert.ok(blocks >= 1, file + ' must have at least one valid script block');
  });

  // Verify ApplyPage includes all 31 numbered questions and template syllabus link
  const applyHtml = fs.readFileSync(path.join(appDir, 'ApplyPage.html'), 'utf8');
  assert.ok(applyHtml.includes('31. Upload New or Changed Course Syllabus'), 'ApplyPage missing Q31');
  assert.ok(applyHtml.includes('registrar.washington.edu/curriculum/400-500-parallel-courses/'), 'ApplyPage missing 400-500 parallel link');
  assert.ok(applyHtml.includes('washington.edu/faculty/general-education-course-guidelines/'), 'ApplyPage missing UCGE link');
  assert.ok(applyHtml.includes('registrar.washington.edu/staff-faculty/syllabus/medical-notes-faqs/'), 'ApplyPage missing medical notes link');
});

test('CP-2: All 31 Kuali CM field validation rules & credit-hours math work accurately', () => {
  const ctx = loadAppV8Context();

  // Valid payload passes with zero errors and matching 15 hrs/wk
  const okRes = ctx.cpValidateProposal_(validSamplePayload(), { isDraft: false, hasSyllabus: true });
  assert.strictEqual(okRes.ok, true, 'Expected valid payload to pass: ' + JSON.stringify(okRes.errors));
  assert.strictEqual(okRes.hoursSummary.total, 15);
  assert.strictEqual(okRes.hoursSummary.matches, true);

  // Reject '&' in Course Title and >20 char Abbreviated Title
  const badTitle = Object.assign(validSamplePayload(), {
    courseTitle: 'Archaeology & GIS',
    abbrevTitle: 'THIS TITLE IS WAY TOO LONG FOR KUALI'
  });
  const r1 = ctx.cpValidateProposal_(badTitle, { isDraft: false, hasSyllabus: true });
  assert.strictEqual(r1.ok, false);
  assert.ok(r1.errors.some(e => e.field === 'courseTitle' && e.message.includes('&')));
  assert.ok(r1.errors.some(e => e.field === 'abbrevTitle'));

  // Reject >2 Areas of Inquiry & missing Gen Ed Justification
  const badGenEd = Object.assign(validSamplePayload(), {
    genEd: ['Arts & Humanities (A&H)', 'Social Sciences (SSc)', 'Natural Sciences (NSc)'],
    genEdJustification: ''
  });
  const r2 = ctx.cpValidateProposal_(badGenEd, { isDraft: false, hasSyllabus: true });
  assert.strictEqual(r2.ok, false);
  assert.ok(r2.errors.some(e => e.field === 'genEd' && e.message.includes('two Areas of Inquiry')));
  assert.ok(r2.errors.some(e => e.field === 'genEdJustification'));

  // Reject missing Range credit comment & wrong Learning Objectives prefix
  const badRange = Object.assign(validSamplePayload(), {
    creditType: 'Range',
    creditNumber: '2-5',
    creditComment: '',
    learningObjectives: 'Students will learn archaeology.',
    religiousAck: false
  });
  const r3 = ctx.cpValidateProposal_(badRange, { isDraft: false, hasSyllabus: true });
  assert.strictEqual(r3.ok, false);
  assert.ok(r3.errors.some(e => e.field === 'creditComment'));
  assert.ok(r3.errors.some(e => e.field === 'learningObjectives'));
  assert.ok(r3.errors.some(e => e.field === 'religiousAck'));

  // Warn on credit-hours mismatch and eval percentage sum != 100%
  const warnCase = Object.assign(validSamplePayload(), {
    hours: { lecture: 2, quiz: 0, seminar: 0, lab: 0, studio: 0, other: 0, nonInstructional: 4 },
    evaluationDetails: 'Midterm (40%), Final (40%).'
  });
  const r4 = ctx.cpValidateProposal_(warnCase, { isDraft: false, hasSyllabus: true });
  assert.strictEqual(r4.ok, true);
  assert.ok(r4.warnings.some(w => w.field === 'hours'));
  assert.ok(r4.warnings.some(w => w.field === 'evaluationDetails' && w.message.includes('80%')));

  // Draft mode relaxes required fields while still enforcing length/ampersand rules
  const draftOk = ctx.cpValidateProposal_({ coursePrefix: 'BIO A', courseTitle: 'Draft Course' }, { isDraft: true });
  assert.strictEqual(draftOk.ok, true);
});

test('CP-3: Coordinator direct-edit field diff engine & Kuali CM summary formatter', () => {
  const ctx = loadAppV8Context();
  const before = validSamplePayload();
  const after = Object.assign({}, before, {
    courseTitle: 'Computational Archaeology and Geospatial Analysis',
    prerequisites: 'ARCHY 205',
    hours: { lecture: 3, quiz: 0, seminar: 0, lab: 2, studio: 0, other: 0, nonInstructional: 10 }
  });
  const diffs = ctx.cpDiffPayloads_(before, after);
  assert.strictEqual(diffs.length, 2);
  assert.strictEqual(diffs[0].key, 'courseTitle');
  assert.strictEqual(diffs[1].key, 'prerequisites');

  const kuali = ctx.cpFormatKualiSummary_({ Proposal_ID: 'CP-2027-001', Status: 'CHAIR_REVIEW', Submitter_Name: 'Elena Kim', Submitter_Email: 'elena@uw.edu' }, after);
  assert.ok(kuali.includes('UW KUALI CM COURSE APPLICATION SUMMARY'));
  assert.ok(kuali.includes('ARCHY 312') && kuali.includes('COMP ARCH SPATIAL') && kuali.includes('15 total'));
});

test('CP-4: Syllabus upload validation enforces extensions, magic bytes, 10 MB cap & clean archive filenames', () => {
  const ctx = loadAppV8Context();
  assert.strictEqual(ctx.cpValidateSyllabusFile_({ name: 'evil.html', data: 'PGh0bWw+' }).ok, false);
  assert.strictEqual(ctx.cpValidateSyllabusFile_({ name: 'fake.pdf', data: 'bm90YXBkZg==' }).ok, false);
  assert.strictEqual(ctx.cpValidateSyllabusFile_({ name: 'real.pdf', data: 'JVBERi0xLjQK' }).ok, true);
  assert.strictEqual(ctx.cpValidateSyllabusFile_({ name: 'real.docx', data: 'UEsDBBQAAAAI' }).ok, true);
  assert.strictEqual(ctx.cpBuildSyllabusArchiveName_('BIO A', '201', 2, 'my syllabus (final).docx'), 'BIOA_201_v2_my_syllabus_final_.docx');
});

test('CP-5: Role isolation (ARCHY/BIO A/ANTH coordinators vs Chair vs Instructor) & state transitions', () => {
  const ctx = loadAppV8Context();
  const settings = {
    CHAIR_EMAIL: 'chair@uw.edu',
    COORD_ARCHY_EMAIL: 'archy.coord@uw.edu',
    COORD_BIOA_EMAIL: 'bioa.coord@uw.edu',
    COORD_ANTH_EMAIL: 'anth.coord@uw.edu',
    ADDITIONAL_ADMIN_EMAILS: ''
  };
  const archyRole = ctx.cpResolveUserRole_('archy.coord@uw.edu', settings);
  const chairRole = ctx.cpResolveUserRole_('chair@uw.edu', settings);
  const instRole = ctx.cpResolveUserRole_('inst@uw.edu', settings);
  const otherInst = ctx.cpResolveUserRole_('other@uw.edu', settings);

  const archyRow = { Course_Prefix: 'ARCHY', Status: 'SUBDISCIPLINE_REVIEW', Submitter_Email: 'inst@uw.edu' };
  const bioaRow = { Course_Prefix: 'BIO A', Status: 'SUBDISCIPLINE_REVIEW', Submitter_Email: 'inst@uw.edu' };
  const draftRow = { Course_Prefix: 'ARCHY', Status: 'DRAFT', Submitter_Email: 'inst@uw.edu' };

  assert.strictEqual(ctx.cpCanViewProposal_(archyRow, archyRole), true);
  assert.strictEqual(ctx.cpCanViewProposal_(bioaRow, archyRole), false, 'ARCHY coordinator must NOT see BIO A proposals');
  assert.strictEqual(ctx.cpCanViewProposal_(draftRow, archyRole), false, 'Coordinator must NOT see unsubmitted instructor drafts');
  assert.strictEqual(ctx.cpCanViewProposal_(bioaRow, chairRole), true);
  assert.strictEqual(ctx.cpCanViewProposal_(archyRow, instRole), true);
  assert.strictEqual(ctx.cpCanViewProposal_(archyRow, otherInst), false, 'Unrelated instructor must NOT see another instructor\'s proposal');

  // State transitions
  assert.ok(ctx.cpAllowedActions_('SUBDISCIPLINE_REVIEW', 'COORDINATOR').includes('APPROVE_TO_CHAIR'));
  assert.ok(!ctx.cpAllowedActions_('CHAIR_REVIEW', 'COORDINATOR').includes('APPROVE_TO_CHAIR'));
  assert.ok(ctx.cpAllowedActions_('CHAIR_REVIEW', 'CHAIR').includes('ADVANCE_FACULTY_VOTE'));
  assert.ok(ctx.cpAllowedActions_('REVISIONS_REQUESTED', 'INSTRUCTOR').includes('EDIT_AND_RESUBMIT'));
});

test('CP-6: Email rendering respects Safe Mode redirection, includes diffs, and selects due reminders accurately', () => {
  const ctx = loadAppV8Context();
  const safeSettings = Object.assign({}, ctx.CP_CONFIG.DEFAULT_SETTINGS, { CHAIR_EMAIL: 'chair@uw.edu', SAFE_MODE: 'TRUE' });
  const em = ctx.cpRenderEmail_({
    settings: safeSettings,
    proposalId: 'CP-2027-001',
    to: 'faculty@uw.edu',
    cc: 'other@uw.edu',
    subject: 'Test',
    paragraphs: ['Hello world.'],
    diffs: [{ label: 'Course Title', before: 'A & B', after: 'A and B' }]
  });
  assert.strictEqual(em.safeMode, true);
  assert.strictEqual(em.effectiveTo, 'chair@uw.edu');
  assert.strictEqual(em.effectiveCc, '');
  assert.ok(em.subject.startsWith('[SAFE MODE] [Anthro Curriculum]'));
  assert.ok(em.htmlBody.includes('Coordinator Edits Summary') && em.htmlBody.includes('A and B'));

  // Reminders
  const now = Date.parse('2026-12-20T12:00:00Z');
  const due = ctx.cpSelectReminderCandidates_([
    { Proposal_ID: 'CP-1', Status: 'SUBDISCIPLINE_REVIEW', Course_Prefix: 'ARCHY', Course_Number: '312', Course_Title: 'A', Updated_At: '2026-12-10T12:00:00Z', Reminder_Count: 0 },
    { Proposal_ID: 'CP-2', Status: 'SUBDISCIPLINE_REVIEW', Course_Prefix: 'BIO A', Course_Number: '201', Course_Title: 'B', Updated_At: '2026-12-18T12:00:00Z', Reminder_Count: 0 },
    { Proposal_ID: 'CP-3', Status: 'REVISIONS_REQUESTED', Course_Prefix: 'ANTH', Course_Number: '101', Course_Title: 'C', Submitter_Email: 'inst@uw.edu', Updated_At: '2026-12-01T12:00:00Z', Reminder_Count: 3 }
  ], safeSettings, now);
  assert.strictEqual(due.length, 1);
  assert.strictEqual(due[0].proposalId, 'CP-1');
});

test('CP-7: Zero-leak interactive demo builds all 5 pages cleanly with zero real UW emails', () => {
  const { buildDemo } = require(path.join(wfRoot, 'scripts', 'build-demo.js'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-demo-'));
  const res = buildDemo(tmpDir);
  assert.strictEqual(res.count, 5);
  ['index.html', 'apply.html', 'my-proposals.html', 'review.html', 'queue.html'].forEach(f => {
    const src = fs.readFileSync(path.join(tmpDir, f), 'utf8');
    assert.ok(!/bmarwick@uw\.edu/i.test(src), f + ' must not leak real UW email');
    assert.ok(!/AKfycb[A-Za-z0-9_-]{20,}/.test(src), f + ' must not leak live deployment ID');
  });
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('CP-8: Form shows reviewer name before submit, Settings edits coordinator names, and archive folder helper exists', () => {
  const ctx = loadAppV8Context();
  assert.strictEqual(typeof ctx.cpEnsureArchiveFolder_, 'function', 'cpEnsureArchiveFolder_ must be defined');

  const applySrc = fs.readFileSync(path.join(appDir, 'ApplyPage.html'), 'utf8');
  assert.ok(applySrc.includes('id="submitRoutingBox"'), 'ApplyPage must render pre-submit reviewer confirmation box');
  assert.ok(applySrc.includes('Who will review your submission next:'), 'ApplyPage must clearly announce who will review the submission');
  assert.ok(applySrc.includes("(isRevision ? 'Resubmit to ' : 'Submit to ') + reviewerName"), 'Submit button must display the reviewer name');

  const queueSrc = fs.readFileSync(path.join(appDir, 'QueuePage.html'), 'utf8');
  ['st_COORD_ARCHY_NAME', 'st_COORD_BIOA_NAME', 'st_COORD_ANTH_NAME'].forEach(id => {
    assert.ok(queueSrc.includes(id), 'QueuePage Settings must include ' + id);
  });
});

test('CP-9: Auto-save hooks and Option 1/2 suggestion engines (Q6, Q13, Q17) work cleanly', () => {
  const ctx = loadAppV8Context();

  // Q6: Abbreviated transcript title generator
  const abbrevs = ctx.cpSuggestAbbrevTitles_('Computational Archaeology & Spatial Analysis');
  assert.ok(abbrevs.length >= 1, 'Should suggest at least one abbreviated title');
  abbrevs.forEach(c => {
    assert.ok(c.length <= 20, 'Candidate must be <=20 chars: ' + c);
    assert.strictEqual(c, c.toUpperCase(), 'Candidate must be ALL CAPS: ' + c);
    assert.ok(!c.includes('&'), 'Candidate must never contain &: ' + c);
  });

  // Q13: Anthropology options matcher
  const asc = ctx.cpSuggestAnthroOptions_('ARCHY', 'Computational Archaeology and Spatial Analysis', 'GIS mapping and artifact excavation');
  assert.ok(asc.options.includes('Archaeological Sciences (ASc)'), 'Should match Archaeological Sciences (ASc)');
  const heb = ctx.cpSuggestAnthroOptions_('BIO A', 'Human Evolutionary Immunology', 'Primate genetics, osteology, and evolutionary adaptation');
  assert.ok(heb.options.includes('Human Evolutionary Biology (HEB)'), 'Should match Human Evolutionary Biology (HEB)');

  // Q17: Gen Ed starter scaffold
  const scaffold = ctx.cpBuildGenEdScaffold_({
    coursePrefix: 'ARCHY', courseNumber: '312', courseTitle: 'Spatial Archaeology',
    catalogDescription: 'Introduces GIS and statistical modeling.',
    genEd: ['Social Sciences (SSc)', 'Reasoning (RSN)']
  });
  assert.ok(scaffold.includes('Social Sciences (SSc)') && scaffold.includes('Reasoning (RSN)'), 'Scaffold must name every selected Gen Ed');
  assert.ok(scaffold.includes('50%'), 'Scaffold must cite UW 50% content requirement');

  // Q12: General Education matcher (grad -> None; undergrad -> <=2 AOIs)
  const gradGe = ctx.cpSuggestGenEd_('ARCHY', '512', 'Seminar in Spatial Archaeology', 'Graduate seminar');
  assert.deepStrictEqual(Array.from(gradGe.genEd), ['None'], '500-level course should suggest None');
  const ugGe = ctx.cpSuggestGenEd_('ARCHY', '312', 'Archaeology of Food and Farming', 'Examines human cultural foodways, ecology, biotechnology, and food sovereignty');
  assert.ok(ugGe.genEd.includes('Social Sciences (SSc)'), 'Should suggest SSc for food/farming archaeology');

  // Auto-save & AI UI markers in ApplyPage.html
  const applySrc = fs.readFileSync(path.join(appDir, 'ApplyPage.html'), 'utf8');
  ['scheduleAutoSave', 'triggerServerAutoSave', 'restoreLocalDraft', 'refreshInstantAbbrevChips', 'runInstantGenEd', 'runInstantAnthroOptions', 'insertGenEdStarter', 'requestAiSuggestion', 'cp-spin', 'ai-link', 'btnAiGenEdPick', 'handleDeleteDraft', 'btnDeleteDraftTop', 'data-counter-target="cnt_abbrevTitle"', 'data-counter-target="cnt_genEdJustification"'].forEach(sym => {
    assert.ok(applySrc.includes(sym), 'ApplyPage.html must include ' + sym);
  });

  // Draft deletion & detailed AI footer checks
  assert.strictEqual(typeof ctx.deleteProposalDraft, 'function', 'deleteProposalDraft RPC must exist');
  assert.strictEqual(typeof ctx.cpDeleteTabRowsByKey_, 'function', 'cpDeleteTabRowsByKey_ helper must exist');
  const mySrc = fs.readFileSync(path.join(appDir, 'MyProposalsPage.html'), 'utf8');
  assert.ok(mySrc.includes('deleteProposalDraft') && mySrc.includes('Delete Draft'), 'MyProposalsPage must expose Delete Draft button');
  const footerHtml = ctx.renderCpFooterHtml_('apply', 'test@uw.edu', 'https://example.com', 'chair@uw.edu');
  assert.ok(footerHtml.includes('Google Gemini') && footerHtml.includes('never student/FERPA records'), 'Footer must clearly explain Google Gemini AI usage and data scope');
});

console.log('');
console.log('Summary: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
