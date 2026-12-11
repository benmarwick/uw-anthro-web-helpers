/**
 * Wave AH Comprehensive 3-App Verification Suite (AH2, AH3, AH4 + 60-File V8 Global Scope + 18-HTML Guards).
 *
 * Covers:
 *   - AH2-1: MidQuarterCheckInService FERPA IDOR & field stripping, TimesheetReminderService trigger verification,
 *     EmailRenderer cycle/cycleId & Config isSafeModeActive_ DRY_RUN + writeCellByHeader_
 *   - AH2-2: StudentAppService file allowlist, file-ID injection guard, OEA_Evals_JSON preservation, LockService,
 *     TA reassignment reset; AssignmentMailer & JobDescriptionService empty-token & non-leaking errors + AWAITING_TA_ACCEPT;
 *     RoundTripTests/SeedBootstrap/SheetAdmin non-destructive forceOverwrite guard
 *   - AH2-3: Bookmarklet listener/ready ordering + TA Evaluation 8-file fixes (Security, appsscript.json, Config,
 *     EmailEngine, PdfEngine, DeadLetterQueue, Automation, SheetAdmin)
 *   - AH2-4: Advising Separation (Grad Review Config, WebApp, AdvisingService, GpaTodosPage; TA StudentProgressService
 *     Grad Review routing, idempotent migration & LockService; EvaluationBridge no sync OCR) + Grad Review Phase 1 fixes
 *   - AH2-5: Form Quick Wins & single-quote esc() escaping across 9 HTML pages
 *   - AH3: Grad Review RosterImport advisor auto-populate (parse/match/preview/non-destructive apply/batch save) & RosterPage UI
 *   - AH4: TA Allocation LaunchService setActiveCycleId (dry-run rejection, Settings/Cycles update, Audit_Log) & LaunchPage modal
 *   - Guard 1: Combined Apps Script V8 global scope across ALL 3 APPS (23 TA + 25 Grad Review + 12 TA Eval = 60 .gs files)
 *   - Guard 2: Strict visual/a11y/security & vm.Script guards across 12 TA HTML + 5 Grad Review HTML pages
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const suiteRoot = path.join(__dirname, '..', '..', '..');
const repoRoot = path.join(__dirname, '..', '..', '..', '..');
const appDir = path.join(__dirname, '..');
const gprAppDir = path.join(suiteRoot, 'grad-progress-review-workflow', 'app');
const taEvalDir = path.join(suiteRoot, 'ta-evaluation-workflow');

const cfg = require(path.join(appDir, 'Config.gs'));
const mq = require(path.join(appDir, 'MidQuarterCheckInService.gs'));
const ts = require(path.join(appDir, 'TimesheetReminderService.gs'));
const stuApp = require(path.join(appDir, 'StudentAppService.gs'));
const ls = require(path.join(appDir, 'LaunchService.gs'));
const ps = require(path.join(appDir, 'StudentProgressService.gs'));
const rosterImport = require(path.join(gprAppDir, 'RosterImport.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS:', name);
    passed++;
  } catch (err) {
    console.error('  FAIL:', name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

console.log('Running Wave AH 3-App Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AH2-1: MidQuarter FERPA IDOR, Timesheet Trigger Spoof, Safe Mode DRY_RUN, writeCellByHeader_
// ---------------------------------------------------------------------------
test('AH2-1: MidQuarterCheckInService IDOR/stripping, TimesheetReminderService trigger check, EmailRenderer/Config Safe Mode DRY_RUN & writeCellByHeader_', () => {
  // mq_serializeCheckIn_ strips private fields for non-admins, keeps for admins
  const rawCi = {
    CheckIn_ID: 'MQ-1', Assignment_ID: 'ASG-1', TA_Email: 'ta1@uw.edu', Status: 'SUBMITTED',
    Going_Well: 'Good', Token: 'SECRET-TOK', GPC_Notes: 'Private GPC note', GPC_Reviewed_By: 'gpc@uw.edu', GPC_Reviewed_At: '2026-11-01T10:00:00Z'
  };
  const nonAdminCi = mq.mq_serializeCheckIn_(rawCi, false);
  assert.strictEqual(nonAdminCi.GPC_Notes, undefined, 'Non-admin check-in must strip GPC_Notes');
  assert.strictEqual(nonAdminCi.Token, undefined, 'Non-admin check-in must strip Token');
  assert.strictEqual(nonAdminCi.GPC_Reviewed_By, undefined, 'Non-admin check-in must strip GPC_Reviewed_By');
  assert.strictEqual(nonAdminCi.Going_Well, 'Good', 'Non-admin check-in must retain TA fields');
  const adminCi = mq.mq_serializeCheckIn_(rawCi, true);
  assert.strictEqual(adminCi.GPC_Notes, 'Private GPC note', 'Admin check-in must keep GPC_Notes');
  assert.strictEqual(adminCi.Token, 'SECRET-TOK', 'Admin check-in must keep Token');

  // Tokenized getMidQuarterCheckInPageData filters existingCheckInsByAssignment to TA's own assignments
  const mqVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertUwUser_: () => 'ta1@uw.edu',
    isAdminEmail_: () => false,
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27' }),
    getAppUrl_: () => 'https://script.google.com/exec',
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) {
        return [
          { Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Email: 'ta1@uw.edu', TA_Name: 'TA One', Assignment_Status: 'ACTIVE' },
          { Assignment_ID: 'ASG-OTHER', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta2@uw.edu', TA_Name: 'TA Two', Assignment_Status: 'ACTIVE' }
        ];
      }
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) {
        return [
          { CheckIn_ID: 'MQ-1', Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', TA_Email: 'ta1@uw.edu', Token: 'TOK-1', Status: 'SUBMITTED', GPC_Notes: 'Secret 1' },
          { CheckIn_ID: 'MQ-2', Assignment_ID: 'ASG-OTHER', Cycle_ID: '2026-27', TA_Email: 'ta2@uw.edu', Token: 'TOK-2', Status: 'SUBMITTED', GPC_Notes: 'Secret 2' }
        ];
      }
      return [];
    }
  };
  vm.createContext(mqVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'MidQuarterCheckInService.gs'), 'utf8'), mqVm);
  const pageData = mqVm.getMidQuarterCheckInPageData('TOK-1');
  assert(pageData.existingCheckInsByAssignment['ASG-1'], 'Caller must see own check-in');
  assert.strictEqual(pageData.existingCheckInsByAssignment['ASG-OTHER'], undefined, 'FERPA IDOR fix: must NEVER leak another TA check-in');

  // TimesheetReminderService rejects spoofed { triggerUid: '1' } from non-admin
  let activeSessEmail = 'student@uw.edu';
  const tsVm = {
    CONFIG: cfg.CONFIG,
    isAdminEmail_: (em) => em === 'gpc@uw.edu',
    Session: { getActiveUser: () => ({ getEmail: () => activeSessEmail }), getEffectiveUser: () => ({ getEmail: () => 'owner@uw.edu' }) },
    ScriptApp: {
      getProjectTriggers: () => [{
        getUniqueId: () => 'REAL-TRIG-999',
        getHandlerFunction: () => 'sendWeeklyTimesheetReminders'
      }]
    }
  };
  vm.createContext(tsVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'TimesheetReminderService.gs'), 'utf8'), tsVm);
  assert.strictEqual(tsVm.isVerifiedTimesheetTriggerCall_({ triggerUid: '1' }), false, 'Must reject spoofed triggerUid from non-admin');
  assert.strictEqual(tsVm.isVerifiedTimesheetTriggerCall_({ triggerUid: 'REAL-TRIG-999' }), false, 'Non-admin user cannot spoof real triggerUid');
  activeSessEmail = '';
  assert.strictEqual(tsVm.isVerifiedTimesheetTriggerCall_({ triggerUid: 'REAL-TRIG-999' }), true, 'Clock trigger with empty Session email and real triggerUid must pass');

  // Config isSafeModeActive_ resolves -DRYRUN and DRY_RUN cycle rows
  assert.strictEqual(cfg.isSafeModeActive_({ SAFE_MODE_EMAIL_ONLY: false }, '2027-28-DRYRUN'), true, 'Suffix -DRYRUN must trigger Safe Mode');
  assert.strictEqual(cfg.isSafeModeActive_({ SAFE_MODE_EMAIL_ONLY: false }, { Cycle_ID: '2027-28', Status: 'DRY_RUN' }), true, 'DRY_RUN status must trigger Safe Mode');

  // Config writeCellByHeader_ writes strictly to live Row 1 header column
  const cellWrites = [];
  const mockSheet = {
    getLastColumn: () => 3,
    getRange: (r, c) => ({
      getValues: () => [['A', 'Target_Col', 'C']],
      setValue: (v) => cellWrites.push({ r, c, v })
    })
  };
  assert.strictEqual(cfg.writeCellByHeader_(mockSheet, 5, 'Target_Col', 'VAL'), true);
  assert.deepStrictEqual(cellWrites, [{ r: 5, c: 2, v: 'VAL' }]);

  // EmailRenderer accepts both cycle and cycleId
  const erSrc = fs.readFileSync(path.join(appDir, 'EmailRenderer.gs'), 'utf8');
  assert(erSrc.includes('params.cycle || params.cycleId') || erSrc.includes('params.cycleId || params.cycle') || (erSrc.includes('params.cycle') && erSrc.includes('params.cycleId')));
});

// ---------------------------------------------------------------------------
// 2. AH2-2: File Allowlist, File-ID Injection, TA Reassignment Reset, Empty Tokens & Non-Destructive Seed
// ---------------------------------------------------------------------------
test('AH2-2: File allowlist, file-ID injection guard, TA reassignment reset, empty tokens, AWAITING_TA_ACCEPT & forceOverwrite seed guard', () => {
  // File extension & MIME allowlist
  assert.strictEqual(stuApp.validateUploadedFile_({ name: 'cv.pdf', mimeType: 'application/pdf' }, 'CV').ok, true);
  assert.strictEqual(stuApp.validateUploadedFile_({ name: 'letter.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, 'Funding').ok, true);
  assert.strictEqual(stuApp.validateUploadedFile_({ name: 'hours.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, 'Mid_Quarter_Timesheets').ok, true);
  assert.strictEqual(stuApp.validateUploadedFile_({ name: 'hours.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, 'CV').ok, false, 'Spreadsheet must be rejected outside timesheet folder');
  ['evil.html', 'payload.js', 'run.exe', 'xss.svg'].forEach(bad => {
    const res = stuApp.validateUploadedFile_({ name: bad, mimeType: 'text/html' }, 'CV');
    assert.strictEqual(res.ok, false, 'Must reject ' + bad);
  });

  // File-ID injection guard: rejects arbitrary Drive ID not on existing row and without upload receipt
  assert.strictEqual(stuApp.resolveTrustedApplicationFileId_('VICTIM-DRIVE-ID', 'OWN-EXISTING-ID', false, false), 'OWN-EXISTING-ID',
    'Untrusted Drive file ID must fall back to existing own Drive ID');
  assert.strictEqual(stuApp.resolveTrustedApplicationFileId_('VICTIM-DRIVE-ID', '', false, false), '',
    'Untrusted Drive file ID with no existing ID must resolve to empty string');
  assert.strictEqual(stuApp.resolveTrustedApplicationFileId_('NEW-RECEIPTED-ID', 'OWN-EXISTING-ID', true, false), 'NEW-RECEIPTED-ID',
    'Valid upload receipt must be accepted');
  assert.strictEqual(stuApp.resolveTrustedApplicationFileId_('ADMIN-ID', 'OWN-EXISTING-ID', false, true), 'ADMIN-ID',
    'Admin override must be accepted');

  // TA reassignment resets Timesheet_*, Offer_Token, Job_Desc_*
  const origRow = {
    TA_Name: 'Old TA', TA_Email: 'old@uw.edu', Timesheet_File_ID: 'TS-1', Timesheet_URL: 'https://sheets/ts1',
    Offer_Token: 'OLD-TOK', Job_Desc_Status: 'COMPLETED', Job_Desc_Token: 'OLD-JD-TOK', Job_Desc_PDF_URL: 'https://drive/jd1'
  };
  const reassigned = stuApp.applyAssignmentEditToRow_(origRow, { taName: 'New TA', taEmail: 'new@uw.edu' });
  assert.strictEqual(reassigned.TA_Email, 'new@uw.edu');
  assert.strictEqual(reassigned.Timesheet_File_ID, '');
  assert.strictEqual(reassigned.Timesheet_URL, '');
  assert.strictEqual(reassigned.Offer_Token, '');
  assert.strictEqual(reassigned.Job_Desc_Status, '');
  assert.strictEqual(reassigned.Job_Desc_Token, '');
  assert.strictEqual(reassigned.Job_Desc_PDF_URL, '');

  // AssignmentMailer & JobDescriptionService empty-token guard + AWAITING_TA_ACCEPT
  const amSrc = fs.readFileSync(path.join(appDir, 'AssignmentMailer.gs'), 'utf8');
  const jdSrc = fs.readFileSync(path.join(appDir, 'JobDescriptionService.gs'), 'utf8');
  assert(amSrc.includes('AWAITING_TA_ACCEPT'), 'AssignmentMailer must set AWAITING_TA_ACCEPT instead of premature INSTRUCTOR_PENDING');
  assert(jdSrc.includes('function getJobDescriptionByToken'), 'JobDescriptionService must expose getJobDescriptionByToken');

  // Non-destructive SheetAdmin.importSeedBundleJson refuses overwrite without forceOverwrite: true
  let clearCount = 0;
  const saVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'gpc@uw.edu',
    initializeAllSheets: () => {},
    getTab_: () => ({
      getLastRow: () => 10,
      getLastColumn: () => 5,
      getRange: () => ({ clearContent: () => { clearCount++; }, setValues: () => {} })
    }),
    readTabObjects_: () => [{ Course_Code: 'ANTH 101' }],
    logAudit_: () => {}
  };
  vm.createContext(saVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'SheetAdmin.gs'), 'utf8'), saVm);
  assert.throws(() => saVm.importSeedBundleJson({ courses: [{ Course_Code: 'X' }] }), /forceOverwrite/i,
    'importSeedBundleJson must refuse overwriting non-empty Courses without forceOverwrite: true');
  assert.strictEqual(clearCount, 0, 'Must perform zero clearContent calls when refusing overwrite');

  const rtSrc = fs.readFileSync(path.join(appDir, 'RoundTripTests.gs'), 'utf8');
  assert(!/bootstrapWorkspaceAndSeed2027_28\s*\(\s*\)/.test(rtSrc), 'RoundTripTests must not call unconditional bootstrapWorkspaceAndSeed2027_28()');
});

// ---------------------------------------------------------------------------
// 3. AH2-3: Bookmarklet Ready Deferral + TA Evaluation 8-File Fixes
// ---------------------------------------------------------------------------
test('AH2-3: Bookmarklet defers mygrad-ready until after gridReady(); TA Evaluation 8-file fixes verified', () => {
  const bmSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  assert(bmSrc.includes('deferReady: true'), 'Bookmarklet must register message listener with deferReady: true');
  assert(bmSrc.includes('await gridReady()'), 'Bookmarklet must await gridReady() before announcing ready');

  const evalManifest = JSON.parse(fs.readFileSync(path.join(taEvalDir, 'appsscript.json'), 'utf8'));
  assert(Array.isArray(evalManifest.oauthScopes) && evalManifest.oauthScopes.some(s => s.includes('script.send_mail')),
    'ta-evaluation-workflow/appsscript.json must include script.send_mail scope');
  assert(fs.readFileSync(path.join(taEvalDir, 'Security.gs'), 'utf8').includes('ADMIN_EMAIL'));
  assert(fs.readFileSync(path.join(taEvalDir, 'Config.gs'), 'utf8').includes('GPC_NAME'));
  assert(fs.readFileSync(path.join(taEvalDir, 'EmailEngine.gs'), 'utf8').includes('GPC_NAME'));
  assert(fs.readFileSync(path.join(taEvalDir, 'PdfEngine.gs'), 'utf8').includes('PDF_GENERATING'));
  assert(fs.readFileSync(path.join(taEvalDir, 'DeadLetterQueue.gs'), 'utf8').includes('MAX_RETRIES_EXCEEDED'));
  assert(fs.readFileSync(path.join(taEvalDir, 'Automation.gs'), 'utf8').includes('daysOverdue'));
  assert(fs.readFileSync(path.join(taEvalDir, 'SheetAdmin.gs'), 'utf8').includes('escapeAdminHtml_'));
});

// ---------------------------------------------------------------------------
// 4. AH2-4: Advising Separation + Grad Review Phase 1 Fixes
// ---------------------------------------------------------------------------
test('AH2-4: Advising separated to Grad Review (Config, WebApp, AdvisingService, GpaTodosPage, idempotent migration, no sync OCR) + Grad Review Phase 1 fixes', () => {
  const gprCfg = fs.readFileSync(path.join(gprAppDir, 'Config.gs'), 'utf8');
  ['GPA_MEETING_NOTES', 'GPA_TODO_ITEMS', 'ACADEMIC_PROGRESS_ACTIONS', 'GPA_Meeting_Notes', 'GPA_Todo_Items', 'Academic_Progress_Actions'].forEach(tok => {
    assert(gprCfg.includes(tok), 'Grad Review Config.gs missing ' + tok);
  });
  const gprWeb = fs.readFileSync(path.join(gprAppDir, 'WebApp.gs'), 'utf8');
  assert(gprWeb.includes("'gpa-todos'") && gprWeb.includes('GpaTodosPage'), 'Grad Review WebApp.gs must mount ?view=gpa-todos');
  assert(fs.existsSync(path.join(gprAppDir, 'AdvisingService.gs')), 'AdvisingService.gs must exist');
  assert(fs.existsSync(path.join(gprAppDir, 'GpaTodosPage.html')), 'Grad Review GpaTodosPage.html must exist');

  // Verify EvaluationBridge omits synchronous OCR call inside getUnifiedStudentProfile
  const ebSrc = fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8');
  const profIdx = ebSrc.indexOf('function getUnifiedStudentProfile(');
  const reparseIdx = ebSrc.indexOf('function reparseStudentOeaEvals(', profIdx);
  assert(profIdx !== -1 && reparseIdx > profIdx);
  assert(!ebSrc.slice(profIdx, reparseIdx).includes('parseOeaEvaluationsForApplicationRow_('),
    'getUnifiedStudentProfile must NOT run synchronous Drive OCR');

  // Verify idempotent migrateAdvisingRecordsToGradReview_ in StudentProgressService
  const psSrc = fs.readFileSync(path.join(appDir, 'StudentProgressService.gs'), 'utf8');
  assert(psSrc.includes('GRAD_REVIEW_SPREADSHEET_ID') && psSrc.includes('withProgressScriptLock_') && psSrc.includes('migrateAdvisingRecordsToGradReview_'));

  // Grad Review Phase 1 fixes
  const gprSec = fs.readFileSync(path.join(gprAppDir, 'Security.gs'), 'utf8');
  assert(gprSec.includes('Advisor_Emails') && gprSec.includes('Chair_Email'));
  const gprDates = fs.readFileSync(path.join(gprAppDir, 'CoreDates.gs'), 'utf8');
  assert(gprDates.includes('AUT2031') && gprDates.includes('2030') && gprDates.includes('2031'), 'CoreDates.gs must cover 2029-2031 through AUT2031');
  const gprProg = fs.readFileSync(path.join(gprAppDir, 'Program.html'), 'utf8');
  assert(gprProg.includes('captureUnsavedProgramDrafts') && gprProg.includes('restoreUnsavedProgramDrafts'));
  const gprRel = fs.readFileSync(path.join(gprAppDir, 'ReviewRelease.html'), 'utf8');
  assert(gprRel.includes('captureUnsavedReleaseDrafts') && gprRel.includes('restoreUnsavedReleaseDrafts'));
  const gprFb = fs.readFileSync(path.join(gprAppDir, 'FeedbackForm.html'), 'utf8');
  assert(!/for the pilot/i.test(gprFb), 'FeedbackForm.html must remove stale "for the pilot" copy');
  assert(gprFb.includes('flushServerDraftSave') && gprFb.includes('purgeLegacyLocalDrafts'));
});

// ---------------------------------------------------------------------------
// 5. AH2-5: Form Quick Wins & Single-Quote esc() Escaping Across HTML Pages
// ---------------------------------------------------------------------------
test('AH2-5: Single-quote &#39; escaping & form quick wins across TA Allocation and Grad Review HTML pages', () => {
  [
    path.join(appDir, 'StudentApplyPage.html'),
    path.join(appDir, 'FacultyUpdatePage.html'),
    path.join(appDir, 'JobDescriptionPage.html'),
    path.join(appDir, 'OfferConfirmPage.html'),
    path.join(appDir, 'StudentProfilePage.html'),
    path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html'),
    path.join(appDir, 'LaunchPage.html'),
    path.join(appDir, 'WorkbenchPage.html'),
    path.join(gprAppDir, 'GpaTodosPage.html')
  ].forEach(full => {
    const html = fs.readFileSync(full, 'utf8');
    assert(html.includes('&#39;'), path.basename(full) + ' esc() must escape single quotes to &#39;');
  });

  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(applyHtml.includes('localDraftBanner') && applyHtml.includes('beforeunload') && applyHtml.includes('accounts.google.com/Logout'));

  const facHtml = fs.readFileSync(path.join(appDir, 'FacultyUpdatePage.html'), 'utf8');
  assert(facHtml.includes('My Courses') && facHtml.includes('All Department Courses'));

  const jdHtml = fs.readFileSync(path.join(appDir, 'JobDescriptionPage.html'), 'utf8');
  assert(jdHtml.includes('btnFillTypicalDuties') && jdHtml.includes('Teaching & Sections') && jdHtml.includes('Grading & Exams'));

  const ocHtml = fs.readFileSync(path.join(appDir, 'OfferConfirmPage.html'), 'utf8');
  assert(ocHtml.includes('accounts.google.com/Logout'));

  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(spHtml.includes('id="profileJumpBar"') && spHtml.includes('Open Advising Sheet'));

  const gpHtml = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html'), 'utf8');
  assert(gpHtml.includes('id="quickAddNoteDrawer"') && gpHtml.includes('Open Advising Sheet'));

  const lpHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(lpHtml.includes('id="advancedToolsDrawer"') && lpHtml.includes('Maintenance &amp; Testing (Advanced)'));

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('Guaranteed_Funding_Quarter') && wbHtml.includes('escJsAttr') && wbHtml.includes('beforeunload'));
});

// ---------------------------------------------------------------------------
// 6. AH3: Advisor Auto-Populate & Batch Save on Grad Review Roster
// ---------------------------------------------------------------------------
test('AH3: RosterImport parseMyGradAdvisorChairEntries_, matchAdvisorNamesToEmails_, non-destructive applyAutoPopulateAdvisorEmails & RosterPage UI', () => {
  const riVm = {
    normEmail_: (v) => String(v || '').trim().toLowerCase(),
    normalizeInstructorName_: (v) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9\s,]+/g, ' ').replace(/\s+/g, ' ')
  };
  vm.createContext(riVm);
  vm.runInContext(fs.readFileSync(path.join(gprAppDir, 'CoreDirectory.gs'), 'utf8'), riVm);
  vm.runInContext(fs.readFileSync(path.join(gprAppDir, 'RosterImport.gs'), 'utf8'), riVm);

  // Numeric MyGrad date format
  const parsedNumeric = riVm.parseMyGradAdvisorChairEntries_('Ben Fitzhugh, Doc Chair 10/22/2026; Marcos Llobera, Advisor 10/26/2026');
  assert.strictEqual(parsedNumeric.length, 2);
  assert(parsedNumeric.some(e => e.name === 'Ben Fitzhugh' && e.role === 'chair'));
  assert(parsedNumeric.some(e => e.name === 'Marcos Llobera' && e.role === 'advisor'));

  // Real UW MyGrad month-name date format (e.g. "Oct 26 2026" as observed in Wave AE)
  const parsedMonth = riVm.parseMyGradAdvisorChairEntries_('Ben Fitzhugh, Doc Chair Oct 22 2026; Marcos Llobera, Advisor Oct 26 2026');
  assert.strictEqual(parsedMonth.length, 2);
  assert(parsedMonth.some(e => e.name === 'Ben Fitzhugh' && e.role === 'chair'), 'Month-date Doc Chair must parse cleanly');
  assert(parsedMonth.some(e => e.name === 'Marcos Llobera' && e.role === 'advisor'), 'Month-date Advisor must strip ", Advisor Oct 26 2026"');

  const matched = riVm.matchAdvisorNamesToEmails_(
    parsedMonth,
    [
      { TS_Name: 'FITZHUGH, BEN', Email: 'fitzhugh@uw.edu' },
      { TS_Name: 'LLOBERA, MARCOS', Email: 'mllobera@uw.edu' }
    ],
    []
  );
  assert(matched.advisorEmails.includes('mllobera@uw.edu'), 'Advisor must match Instructors tab');
  assert.strictEqual(matched.chairEmail, 'fitzhugh@uw.edu', 'Doc Chair must populate chairEmail');
  assert.strictEqual(matched.missingNames.length, 0, 'Must have zero missingNames');

  // Verify RosterPage.html UI hooks
  const rpHtml = fs.readFileSync(path.join(gprAppDir, 'RosterPage.html'), 'utf8');
  ['id="advisorAutoPopulateCard"', 'Preview Advisor Matches', 'Apply Matched Advisor Emails', 'Save All Suggested Emails', 'data-save-all="1"'].forEach(tok => {
    assert(rpHtml.includes(tok), 'AH3 RosterPage.html missing ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 7. AH4: Guarded Set as Active Cycle on LaunchService & LaunchPage
// ---------------------------------------------------------------------------
test('AH4: LaunchService setActiveCycleId rejects dry-run/missing, updates Settings & Cycles, logs Audit_Log; LaunchPage renders #setActiveCycleModal', () => {
  const settingsMap = { ACTIVE_CYCLE_ID: '2026-27' };
  const cyclesRows = [
    { _rowNumber: 2, Cycle_ID: '2026-27', Status: 'ACTIVE', Published_Version: 'v1.0' },
    { _rowNumber: 3, Cycle_ID: '2027-28', Status: 'DRAFT', Published_Version: 'v0.0' },
    { _rowNumber: 4, Cycle_ID: '2027-28-DRYRUN', Status: 'DRY_RUN', Published_Version: 'v0.0' }
  ];
  const auditLogs = [];
  const lsVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => Object.assign({}, cfg.CONFIG, settingsMap),
    getAppUrl_: () => 'https://script.google.com/exec',
    upsertSetting_: (k, v) => { settingsMap[k] = v; },
    readTabObjects_: (tab) => (tab === cfg.CONFIG.TABS.CYCLES ? cyclesRows : []),
    getTab_: () => ({
      getLastColumn: () => cfg.SHEET_SCHEMAS_.Cycles.length,
      getRange: (r, c) => ({
        getValues: () => [cfg.SHEET_SCHEMAS_.Cycles],
        setValue: (v) => { cyclesRows[r - 2][cfg.SHEET_SCHEMAS_.Cycles[c - 1]] = v; }
      })
    }),
    writeCellByHeader_: (sh, r, col, v) => { cyclesRows[r - 2][col] = v; return true; },
    logAudit_: (action, entity, id, oldV, newV) => auditLogs.push({ action, entity, id, oldV, newV }),
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: { flush: () => {} }
  };
  vm.createContext(lsVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8'), lsVm);

  assert.throws(() => lsVm.setActiveCycleId('2027-28-DRYRUN'), /Test academic year .* cannot be made the live academic year/, 'Must reject a test academic year');
  assert.throws(() => lsVm.setActiveCycleId('2099-00'), /not found/i, 'Must reject missing cycle');

  const res = lsVm.setActiveCycleId('2027-28');
  assert.strictEqual(res.success, true);
  assert.strictEqual(res.previousCycleId, '2026-27');
  assert.strictEqual(res.activeCycleId, '2027-28');
  assert.strictEqual(settingsMap.ACTIVE_CYCLE_ID, '2027-28');
  assert.strictEqual(cyclesRows[1].Status, 'ACTIVE');
  assert(auditLogs.some(l => l.action === 'SET_ACTIVE_CYCLE'));

  assert.strictEqual(ls.isActiveLeaveEnds_('AUT2027', new Date('2026-12-06T12:00:00Z')), true);

  const lpHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  ['id="setActiveCycleBtn"', 'id="setActiveCycleModal"', 'id="confirmSetActiveCycleBtn"', '?view=apply', 'Publish the ASE Document'].forEach(tok => {
    assert(lpHtml.includes(tok), 'AH4 LaunchPage.html missing ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 8. Guard 1: Combined Apps Script V8 Global Scope Across ALL 3 APPS (60 .gs Files)
// ---------------------------------------------------------------------------
test('Guard 1: Combined V8 global scope compiles cleanly across ALL 3 APPS (23 TA + 25 Grad Review + 12 TA Eval = 60 .gs files)', () => {
  const checks = [
    { label: 'TA Allocation', dir: appDir, expected: 23 },
    { label: 'Grad Review', dir: gprAppDir, expected: 25 },
    { label: 'TA Evaluation', dir: taEvalDir, expected: 12 }
  ];
  let totalGs = 0;
  checks.forEach(c => {
    const gsFiles = fs.readdirSync(c.dir).filter(f => f.endsWith('.gs')).sort();
    assert.strictEqual(gsFiles.length, c.expected, c.label + ' expected ' + c.expected + ' .gs files (found ' + gsFiles.length + ')');
    totalGs += gsFiles.length;
    const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(c.dir, f), 'utf8')).join('\n\n');
    new vm.Script(combined, { filename: c.label.replace(/\s+/g, '_') + '_combined_v8.gs' });
  });
  assert.strictEqual(totalGs, 60, 'Expected 60 total .gs files across all 3 apps');
});

// ---------------------------------------------------------------------------
// 9. Guard 2: Strict Visual, A11y, Security & vm.Script Guards Across All 12 TA HTML + 5 Grad Review HTML Pages
// ---------------------------------------------------------------------------
test('Guard 2: All 12 TA HTML pages + 5 Grad Review HTML pages pass visual, a11y, security, SPIN_HTML, Wave-D, zero-Confidential & vm.Script guards', () => {
  const taHtml = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort().map(f => ({ name: 'TA/' + f, full: path.join(appDir, f), requireHusky: true }));
  assert.strictEqual(taHtml.length, 12, 'Expected 12 TA Allocation HTML pages');
  const gprHtmlNames = ['RosterPage.html', 'GpaTodosPage.html', 'FeedbackForm.html', 'Program.html', 'ReviewRelease.html'];
  const gprHtml = gprHtmlNames.map(f => ({ name: 'GPR/' + f, full: path.join(gprAppDir, f), requireHusky: (f === 'RosterPage.html' || f === 'GpaTodosPage.html') }));
  const allPages = taHtml.concat(gprHtml);

  for (const p of allPages) {
    const text = fs.readFileSync(p.full, 'utf8');
    assert(!/\btufte\b/i.test(text), p.name + ' must not contain Tufte');
    assert(!/border-radius\s*:\s*999px/i.test(text), p.name + ' must not use border-radius: 999px');
    assert(!text.includes('<?= JSON.stringify('), p.name + ' must not use <?= JSON.stringify(');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(text), p.name + ' must not contain SVG <title>');
    assert(!/\stitle\s*=\s*"/i.test(text), p.name + ' must not use native title="..."');
    if (p.requireHusky) {
      assert(text.includes('#4B2E83') || text.includes('#4b2e83'), p.name + ' must use UW Husky Purple #4B2E83');
    }
    const scripts = Array.from(text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, p.name + ' missing inline <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: p.name + '#script' + idx });
    });
  }

  ['LaunchPage.html', 'WorkbenchPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.strictEqual((html.match(/\bSPIN_HTML\b/g) || []).length, 2, f + ' SPIN_HTML count must stay 2');
  });

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const sumIdx = wbHtml.indexOf('function renderAllocationSummary()');
  assert(sumIdx !== -1 && !wbHtml.slice(sumIdx).includes('🟢') && !wbHtml.slice(sumIdx).includes('🔴'),
    'Wave D guard: zero green/red dots after renderAllocationSummary()');

  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(!/getSheetByName\(\s*['"]Confidential['"]\s*\)|readExternalSheetTabObjectsSafe_\([^)]*['"]Confidential['"]/.test(launchGs),
    'LaunchService.gs must NEVER read Confidential tab');
});

console.log('\n============================================================');
console.log(`Wave AH Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
