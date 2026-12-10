/**
 * Wave AV Part 1 Verification Suite — TA Allocation (trust, privacy & comfort)
 *
 * Covers:
 * - AV1-1: Shared greeting helper (taExtractFirstName_, taFormatGreeting_) across all TA Allocation email builders
 *          (Preferred_First -> parsed "Last, First" -> clean "Hello,", zero "Dear there,"/"Dear Student,"/"Dear Graduate Student,"/"Dear Marwick,,")
 * - AV1-2: StudentProfilePage.html removes localStorage student draft storage, purges legacy keys on load,
 *          and shows an inline Retry save button on autosave failure
 * - AV1-3: Unified prefers-reduced-motion rules (dotted ring on .uw-spin, paused .live-dot-pulse, uwScrollIntoView/uwScrollTo)
 *          across all 12 HTML pages and WebApp.gs (keeping UW SHARED SHELL parity untouched)
 * - AV1-4: Dead code removed (uwDirtyPulse, uwDirtyBtnPulse, #curationTooltip, lnkTimesheet),
 *          no redundant getAseDocumentData() RPC in CurationPage, and AseDocPage passes explicit targetCycleId
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appDir = path.join(__dirname, '..');

function loadTaGs(files, extraGlobals) {
  const ctx = Object.assign({
    console,
    Date,
    Math,
    JSON,
    CONFIG: {
      APP_URL: 'https://script.google.com/macros/s/TEST/exec',
      EMAIL_PREFIX_ALLOC: '[TA Allocation]',
      GPC_NAME: 'Ben Marwick',
      GPC_EMAIL: 'bmarwick@uw.edu',
      ADVISOR_EMAIL: 'agp-advisor@uw.edu',
      DESK_EMAIL: 'anthdesk@uw.edu',
      PRIVACY_URL: 'https://www.washington.edu/online/privacy/',
      WORKING_TOGETHER_GUIDE_URL: 'https://example.edu/guide',
      UAW_CONTRACT_URL: 'https://example.edu/contract',
      MASTER_TIMESHEET_ID: 'TS-123',
      ACTIVE_CYCLE_ID: '2027-28'
    }
  }, extraGlobals || {});
  vm.createContext(ctx);
  files.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    vm.runInContext(src, ctx, { filename: f });
  });
  return ctx;
}

test('AV1-1: taExtractFirstName_ & taFormatGreeting_ produce warm accurate greetings across all TA Allocation mailers', () => {
  const ctx = loadTaGs([
    'EmailRenderer.gs',
    'AssignmentMailer.gs',
    'StudentAppService.gs',
    'StudentProgressService.gs',
    'TimesheetReminderService.gs',
    'MidQuarterCheckInService.gs',
    'JobDescriptionService.gs',
    'EvaluationBridge.gs'
  ]);

  // Core helper edge cases
  assert.equal(ctx.taExtractFirstName_('Marwick, Ben', ''), 'Ben');
  assert.equal(ctx.taExtractFirstName_('Marwick, Ben', 'Benny'), 'Benny');
  assert.equal(ctx.taExtractFirstName_('SMITH, ALEXANDRA', ''), 'Alexandra');
  assert.equal(ctx.taExtractFirstName_('DeAnne Morales', ''), 'DeAnne');
  assert.equal(ctx.taExtractFirstName_('Dr. Maya Lin', ''), 'Maya');
  assert.equal(ctx.taExtractFirstName_('Marwick,', ''), '');
  assert.equal(ctx.taExtractFirstName_('stu@uw.edu', ''), '');
  assert.equal(ctx.taExtractFirstName_('there', ''), '');
  assert.equal(ctx.taExtractFirstName_('Graduate Student', ''), '');
  assert.equal(ctx.taExtractFirstName_('colleague', ''), '');

  assert.equal(ctx.taFormatGreeting_('Marwick, Ben', ''), 'Dear Ben,');
  assert.equal(ctx.taFormatGreeting_('Marwick, Ben', 'Maya'), 'Dear Maya,');
  assert.equal(ctx.taFormatGreeting_('', ''), 'Hello,');
  assert.equal(ctx.taFormatGreeting_('stu@uw.edu', ''), 'Hello,');
  assert.equal(ctx.taFormatGreeting_('Marwick,', ''), 'Hello,');

  // AssignmentMailer: annual offer with missing name -> "Hello," (never email or "Dear there,")
  const annual = ctx.composeAnnualOfferEmail_({ Student_Email: 'anon@uw.edu', Student_Name: '', Cycle_ID: '2027-28' }, {});
  assert.ok(annual.body.startsWith('Hello,'), 'Annual offer with blank name should greet with Hello,');
  assert.ok(!/Dear\s+(there|anon@uw\.edu)/i.test(annual.body));

  // AssignmentMailer: "Last, First" name parsed cleanly
  const annualComma = ctx.composeAnnualOfferEmail_({ Student_Email: 'm@uw.edu', Student_Name: 'Chen, Maya', Cycle_ID: '2027-28' }, {});
  assert.ok(annualComma.body.startsWith('Dear Maya,'), 'Annual offer parses Last, First');

  // StudentAppService: application receipt prefers Preferred_First and uses "Hello," when blank
  const recBlank = ctx.buildStudentApplicationConfirmationEmail_({ cycleId: '2027-28', record: { Student_Email: 'a@uw.edu' } });
  assert.ok(recBlank.body.startsWith('Hello,'), 'Application receipt with blank name should greet with Hello,');
  assert.ok(!/Dear\s+Graduate\s+Student/i.test(recBlank.body));
  const recPref = ctx.buildStudentApplicationConfirmationEmail_({ cycleId: '2027-28', record: { First_Name: 'Robert', Preferred_First: 'Robbie', Student_Email: 'r@uw.edu' } });
  assert.ok(recPref.body.startsWith('Dear Robbie,'));

  // StudentProgressService: Policy 3.7 email never greets with email or "Dear Student,"
  const p37Blank = ctx.composePolicy37Email_({ stage: 'ALERT', studentEmail: 'stu@uw.edu', studentName: '' });
  assert.ok(p37Blank.body.startsWith('Hello,'), 'Policy 3.7 with blank name should greet with Hello,');
  assert.ok(!/Dear\s+(Student|stu@uw\.edu)/i.test(p37Blank.body));
  const p37Comma = ctx.composePolicy37Email_({ stage: 'RESOLVED', studentEmail: 'stu@uw.edu', studentName: 'Patel, Priya' });
  assert.ok(p37Comma.body.startsWith('Dear Priya,'));

  // TimesheetReminderService: never "Hi there,"
  const tsBlank = ctx.composeTimesheetReminderEmail_({ TA_Name: '', Course_Code: 'ANTH 101', Quarter: 'AUT27' });
  assert.ok(tsBlank.body.startsWith('Hello,'), 'Timesheet reminder with blank TA_Name should greet with Hello,');
  assert.ok(!/Hi\s+there/i.test(tsBlank.body));
  const tsComma = ctx.composeTimesheetReminderEmail_({ TA_Name: 'Kim, Hana', Course_Code: 'ANTH 101', Quarter: 'AUT27' });
  assert.ok(tsComma.body.startsWith('Hi Hana,'));

  // MidQuarterCheckInService: never "Dear there,"
  const mqBlank = ctx.composeMidQuarterCheckInInviteEmail_({ TA_Name: '', TA_Email: 'ta@uw.edu', Course_Code: 'ANTH 101', Quarter: 'AUT27' });
  assert.ok(mqBlank.body.startsWith('Hello,'));
});

test('AV1-2: StudentProfilePage.html removes localStorage writes, purges legacy keys, and offers inline Retry save on failure', () => {
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert.ok(!spHtml.includes('localStorage.setItem'), 'StudentProfilePage must not write student notes to localStorage');
  assert.ok(!spHtml.includes('localStorage.getItem'), 'StudentProfilePage must not read student notes from localStorage');
  assert.ok(spHtml.includes('function purgeLegacyGpaLocalDrafts()'), 'StudentProfilePage must purge legacy uw_gpa_note_draft_* keys on load');
  assert.ok(spHtml.includes('function retryGpaDraftAutoSave()'), 'StudentProfilePage must provide inline Retry save handler');
  assert.ok(spHtml.includes("btn.textContent = 'Retry save'"), 'StudentProfilePage autosave failure must render Retry save button');
  assert.ok(!spHtml.includes('kept locally in this browser'), 'Stale local-browser message must be removed');
});

test('AV1-3: Unified reduced-motion CSS and uwScrollIntoView helper across TA Allocation', () => {
  const webApp = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert.ok(webApp.includes('@media(prefers-reduced-motion:reduce)'), 'WebApp.gs shared CSS must enforce unified reduced-motion rules');
  assert.ok(webApp.includes('.uw-spin{animation:none !important;border-style:dotted !important}'));
  assert.ok(webApp.includes('window.uwPrefersReducedMotion='));
  assert.ok(webApp.includes('window.uwScrollIntoView='));
  assert.ok(webApp.includes('window.uwScrollTo='));
  assert.ok(webApp.includes('hour12:true'), 'uwFormatLocalTime must format 12-hour timestamps');

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html'));
  assert.ok(htmlFiles.length >= 12);
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.ok(!/\.uw-spin\s*\{\s*animation-duration\s*:/i.test(src), f + ' must stop .uw-spin under reduced motion instead of slowing it');
    assert.ok(!/scrollIntoView\s*\(\s*\{[^}]*behavior\s*:\s*['"]smooth['"]/.test(src), f + ' must route smooth scrollIntoView through uwScrollIntoView');
    assert.ok(!/scrollTo\s*\(\s*\{[^}]*behavior\s*:\s*['"]smooth['"]/.test(src), f + ' must route smooth scrollTo through uwScrollTo');
  });
});

test('AV1-4: Dead CSS/DOM removed, no redundant getAseDocumentData RPC in CurationPage, and AseDocPage passes explicit cycleId', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert.ok(!wbHtml.includes('@keyframes uwDirtyPulse'), 'Dead uwDirtyPulse removed from WorkbenchPage');
  assert.ok(!wbHtml.includes('@keyframes uwDirtyBtnPulse'), 'Dead uwDirtyBtnPulse removed from WorkbenchPage');

  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert.ok(!spHtml.includes('@keyframes uwDirtyBtnPulse'), 'Dead uwDirtyBtnPulse removed from StudentProfilePage');

  const curHtml = fs.readFileSync(path.join(appDir, 'CurationPage.html'), 'utf8');
  assert.ok(!curHtml.includes('#curationTooltip') && !curHtml.includes('id="curationTooltip"'), 'Unused #curationTooltip removed from CurationPage');
  assert.ok(!curHtml.includes('lnkTimesheet'), 'Dead lnkTimesheet removed from CurationPage');
  assert.ok(!curHtml.includes('getAseDocumentData'), 'Redundant second getAseDocumentData RPC must not exist in CurationPage');

  const aseHtml = fs.readFileSync(path.join(appDir, 'AseDocPage.html'), 'utf8');
  assert.ok(aseHtml.includes('const targetCycleId = (STATE && STATE.cycleId) || null;'), 'AseDocPage must capture explicit STATE.cycleId');
  assert.ok(aseHtml.includes('uwConfirmAsePublish(targetCycleId)'), 'AseDocPage must pass targetCycleId to uwConfirmAsePublish');
  assert.ok(aseHtml.includes('.publishAseDocumentSnapshot(targetCycleId, note)'), 'AseDocPage must pass targetCycleId to publishAseDocumentSnapshot');
  assert.ok(!aseHtml.includes('uwConfirmAsePublish(null)') && !aseHtml.includes('.publishAseDocumentSnapshot(null, note)'));
});

// ============================================================================
// Wave AV Part 2 Tests — Good Moments Deserve a Beat (Staff Pages, items 5–13)
// ============================================================================

test('AV2-1: TA Allocation Config ADVISOR_NAME and per-user ScriptProperties milestone helpers', () => {
  const store = {};
  let actor = 'bmarwick@uw.edu';
  const ctx = loadTaGs(['Config.gs', 'WebApp.gs'], {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (k in store ? store[k] : null),
        setProperty: (k, v) => { store[k] = String(v); }
      })
    },
    Session: { getActiveUser: () => ({ getEmail: () => actor }) }
  });
  ctx.isAdminEmail_ = (em) => String(em || '').toLowerCase() === 'bmarwick@uw.edu';

  const cfg = vm.runInContext('CONFIG', ctx);
  assert.equal(cfg.ADVISOR_NAME, '', 'CONFIG declares optional ADVISOR_NAME with zero extra tab reads');
  assert.deepEqual(Array.from(ctx.taReadDismissedMilestones_('bmarwick@uw.edu')), []);
  const after = ctx.uwDismissMilestone('launch_first_app_2027-28');
  assert.deepEqual(Array.from(after), ['launch_first_app_2027-28']);
  assert.deepEqual(Array.from(ctx.taReadDismissedMilestones_('bmarwick@uw.edu')), ['launch_first_app_2027-28']);
  // Per-person isolation: another staff member has not dismissed it
  assert.deepEqual(Array.from(ctx.taReadDismissedMilestones_('agp-advisor@uw.edu')), []);
  // Deduplication
  const dup = ctx.uwDismissMilestone('launch_first_app_2027-28');
  assert.equal(dup.length, 1);

  // Non-staff caller rejected
  actor = 'student@uw.edu';
  assert.throws(() => ctx.uwDismissMilestone('launch_first_app_2027-28'), /Only staff/);
});

test('AV2-2: Shared uwPlainError and uwPacificGreeting behavior in TA Allocation WebApp.gs', () => {
  const webAppSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  const ctx = loadTaGs(['Config.gs', 'WebApp.gs'], {
    getActiveUserEmail_: () => 'bmarwick@uw.edu',
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) }
  });
  const scriptHtml = ctx.getTaUiCommonScript_();
  const m = scriptHtml.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i);
  assert.ok(m, 'getTaUiCommonScript_ emits script tag');

  let advOn = false;
  const win = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
  const doc = {
    readyState: 'complete',
    body: { classList: { contains: c => c === 'uw-advanced-on' && advOn, toggle: () => {} }, appendChild: () => {} },
    getElementById: () => null,
    createElement: () => ({ setAttribute: () => {}, style: {}, classList: { add: () => {}, remove: () => {} }, appendChild: () => {} }),
    addEventListener: () => {}
  };
  const browserCtx = { window: win, document: doc, sessionStorage: { getItem: () => '0', setItem: () => {} }, console, Intl, Date, Object, Array, String, Number, JSON, setTimeout };
  vm.createContext(browserCtx);
  vm.runInContext(m[1], browserCtx);

  // Plain-English error hides technical stack/TypeError when Advanced is off
  const techErr = new Error('TypeError: Cannot read properties of undefined (reading getRange)');
  const plainRoutine = win.uwPlainError(techErr, 'save that row');
  assert.ok(plainRoutine.includes('Could not save that row'), 'Routine error is plain English');
  assert.ok(!plainRoutine.includes('getRange'), 'Technical details hidden in Routine mode');

  // Technical details appended when Advanced is on
  advOn = true;
  const plainAdv = win.uwPlainError(techErr, 'save that row');
  assert.ok(plainAdv.includes('Technical detail:') && plainAdv.includes('getRange'), 'Technical details tucked under Advanced');

  // Clear human validation errors pass through unchanged
  advOn = false;
  assert.equal(win.uwPlainError(new Error('Please select a quarter first.'), 'load data'), 'Please select a quarter first.');

  // Pacific greeting formats name cleanly and omits unknown/email names
  const gNamed = win.uwPacificGreeting('Marwick, Ben');
  assert.ok(/^Good (morning|afternoon|evening), Ben\.$/.test(gNamed), 'Expected Pacific greeting with first name, got: ' + gNamed);
  const gAnon = win.uwPacificGreeting('');
  assert.ok(/^Good (morning|afternoon|evening)\.$/.test(gAnon), 'Expected name-free Pacific greeting, got: ' + gAnon);
  const gEmail = win.uwPacificGreeting('staff@uw.edu');
  assert.ok(/^Good (morning|afternoon|evening)\.$/.test(gEmail), 'Never greet with an email address');

  assert.ok(webAppSrc.includes('.uw-milestone-card') && webAppSrc.includes('.uw-caught-up'));
});

test('AV2-3: LaunchPage, CurationPage, and AseDocPage Part 2 features (caught-up, milestones, publish next-step, checkmark pop, greeting, reflection)', () => {
  const launch = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert.ok(launch.includes('id="launchPubSuccessCard"'), 'LaunchPage has publish next-step card');
  assert.ok(launch.includes('id="launchMilestonesSlot"'), 'LaunchPage has quiet milestones slot');
  assert.ok(launch.includes('id="launchReflectionSlot"'), 'LaunchPage has end-of-year reflection slot');
  assert.ok(launch.includes('uwPacificGreeting(viewerGreetingName)'), 'LaunchPage renders Pacific greeting');
  assert.ok(launch.includes('movedOnCount') && launch.includes('Everything for '), 'LaunchPage preserves movedOnCount guard on all-done message');
  assert.ok(launch.includes('qfill-done-badge') && launch.includes('Staffed'), 'LaunchPage surfaces fully-staffed quarter badge');
  assert.ok(launch.includes('uw-check-pop') && launch.includes('NEWLY_COMPLETED_TASK_KEYS'), 'LaunchPage highlights newly earned checkmark');
  assert.ok(launch.includes('launch_first_app_') && launch.includes('launch_q_staffed_') && launch.includes('launch_offers_done_') && launch.includes('launch_jds_done_'));
  assert.ok(launch.includes('Copy-ready thank-you note to instructors') && launch.includes('copyLaunchReflectionNote'));
  assert.ok(launch.includes('uwPlainError(e, \'publish the ASE Document\')'));

  const curation = fs.readFileSync(path.join(appDir, 'CurationPage.html'), 'utf8');
  assert.ok(curation.includes('All caught up') && curation.includes('Full Curriculum Forecast coverage'));
  assert.ok(!curation.includes('have active Part II entries and SATISFIES criteria'), 'Drop shouting SATISFIES on full coverage banner');
  assert.ok(curation.includes("uwPlainError(err, 'publish the ASE Document')"));

  const aseDoc = fs.readFileSync(path.join(appDir, 'AseDocPage.html'), 'utf8');
  assert.ok(aseDoc.includes('id="asePubSuccessCard"') && aseDoc.includes('Next: on Launch, make this the live academic year'));
  assert.ok(aseDoc.includes("uwPlainError(err, 'publish the ASE Document')"));
});

test('AV2-4: WorkbenchPage and StudentProfilePage Part 2 features (funding milestone, Safe Mode safety, Retry, dirty bar saved beat, GPA comfort)', () => {
  const wb = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert.ok(wb.includes('guaranteed-funding student-quarters are covered.') && wb.includes('wb_funding_covered_'));
  assert.ok(wb.includes('No guaranteed-funding obligations are recorded'));
  assert.ok(wb.includes('Nothing is sent until you click the button below.'));
  assert.ok(wb.includes('Send Test Emails to Coordinator Only ('));
  assert.ok(wb.includes('Sent to you only, as a test (Safe Mode is on).'));
  assert.ok(wb.includes('retryFailedAnnualOffers') && wb.includes('retryFailedBatchEmails'));
  assert.ok(wb.includes('showDirtySavedBeat') && wb.includes('#uwDirtyBar.is-saved') && wb.includes('2500'));
  assert.ok(wb.includes("uwPlainError(e, 'save those edited rows')"));

  const sp = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert.ok(sp.includes('— safe to close or add a to-do'), 'StudentProfilePage expands autosave reassurance line');
  assert.ok(sp.includes('>Add a to-do</button>') && sp.includes('>No to-dos — save note as-is</button>'), 'StudentProfilePage has calm inline 2-button choice above Save');
  assert.ok(sp.includes("'Has open to-dos (' + counts.withOpenTodos + ')'"), 'Student Directory has 1-click Has open to-dos (N) filter pill');
  assert.ok(sp.includes("uwPlainError(e, 'save this advising note')"));
});

// ============================================================================
// Wave AV Part 3 Tests — Waiting Feels Shorter & Movement Feels Smooth (14–17)
// ============================================================================

test('AV3-1: Launch & Workbench skeletons, honest 10–20s / 25s status, "–" tab counts, and hover/focus-pausing toasts', () => {
  const webApp = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert.ok(webApp.includes('.uw-toast.is-in') && webApp.includes('.uw-toast.is-out') && webApp.includes('150ms'));
  assert.ok(webApp.includes('mouseenter') && webApp.includes('focusin') && webApp.includes('pauseTimer') && webApp.includes('resumeTimer'));
  assert.ok(webApp.includes('hasUndo?8000') && webApp.includes('undoSeconds'));
  assert.ok(webApp.includes('.uw-skel-wrap') && webApp.includes('.uw-skel-card'));

  const launch = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert.ok(launch.includes('id="launchSkeleton"') && launch.includes('Gathering from four spreadsheets; this usually takes 10 to 20 seconds.'));
  assert.ok(launch.includes('Still working…') && launch.includes('25000'));

  const wb = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert.ok(wb.includes('id="wbSkeleton"') && wb.includes('Gathering from four spreadsheets; this usually takes 10 to 20 seconds.'));
  assert.ok(wb.includes('Still working…') && wb.includes('25000'));
  ['tabCntApps', 'tabCntFill', 'tabCntAsg', 'tabCntJd', 'tabCntCheckIns', 'tabCntEvals'].forEach(id => {
    assert.ok(wb.includes('id="' + id + '">–</span>'), 'Workbench tab ' + id + ' must initialize to "–" instead of "0"');
  });
});

test('AV3-2: Layout-only sessionStorage & google.script.history.replace state memory on Workbench, ASE Doc, and Launch', () => {
  const wb = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert.ok(wb.includes('google.script.history.replace(null, params)'), 'Workbench updates address via google.script.history.replace');
  assert.ok(wb.includes("'uw_wb_tab_'") && wb.includes('readSavedWbTab(ACTIVE_CYCLE_ID)'));
  assert.ok(wb.includes('if (WB_TAB_IDS.indexOf(INIT_TAB_TARGET) !== -1)') && wb.includes('else if (SAVED_SESSION_TAB)'),
    'Workbench tab precedence: explicit URL ?tab= > sessionStorage > Wave AS default');

  const ase = fs.readFileSync(path.join(appDir, 'AseDocPage.html'), 'utf8');
  assert.ok(ase.includes("const ASE_TAB_STORAGE_KEY = 'uw_asedoc_tab'") && ase.includes('function restoreAseTab()'));

  const launch = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert.ok(launch.includes("'uw_launch_expanded_'") && launch.includes('saveExpandedTasksState()') && launch.includes('restoreExpandedTasksForCycle(ACTIVE_CYCLE_ID)'));
});

// ============================================================================
// Wave AV Part 4 Tests — Students, TAs & Faculty Feel Seen, Supported & Respected (18–28)
// ============================================================================

function loadFreshTaGs(files, extraGlobals) {
  const ctx = Object.assign({ console, Date, Math, JSON, Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) } }, extraGlobals || {});
  vm.createContext(ctx);
  files.forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(appDir, f), 'utf8'), ctx, { filename: f });
  });
  return ctx;
}

test('AV4-1: First-time TA welcome (Is_First_TA + TEACHING_UW_URL), TA-0 deadline, TA-1/TA-2 full quarter & clean greeting, and accept/decline receipts', () => {
  const ctx = loadFreshTaGs(['Config.gs', 'EmailRenderer.gs', 'AssignmentMailer.gs']);
  const cfg = vm.runInContext('CONFIG', ctx);
  const schemas = vm.runInContext('SHEET_SCHEMAS_', ctx);
  assert.ok(cfg.TEACHING_UW_URL && cfg.TEACHING_UW_URL.includes('teaching.washington.edu'));
  assert.ok(schemas.Assignments.includes('Is_First_TA'));
  assert.ok(schemas.Annual_Offers.includes('Is_First_TA'));
  assert.ok(schemas.Cycles.includes('Offers_Target_Date'));
  assert.ok(schemas.Mid_Quarter_CheckIns.includes('Wants_GPC_CheckIn'));

  // computeIsFirstTaFlag_ checks BOTH Applications.Prior_TA_Count === 0 AND zero rows in Student_TA_History
  assert.equal(ctx.computeIsFirstTaFlag_('new@uw.edu', '2027-28', [{ Student_Email: 'new@uw.edu', Cycle_ID: '2027-28', Prior_TA_Count: 0 }], []), 'YES');
  assert.equal(ctx.computeIsFirstTaFlag_('vet1@uw.edu', '2027-28', [{ Student_Email: 'vet1@uw.edu', Cycle_ID: '2027-28', Prior_TA_Count: 2 }], []), 'NO');
  assert.equal(ctx.computeIsFirstTaFlag_('vet2@uw.edu', '2027-28', [{ Student_Email: 'vet2@uw.edu', Cycle_ID: '2027-28', Prior_TA_Count: 0 }], [{ Student_Email: 'vet2@uw.edu', Quarter: 'AU26' }]), 'NO');

  // TA-0 includes first-time welcome + Teaching@UW + response deadline
  const ta0 = ctx.composeAnnualOfferEmail_({
    Annual_Offer_ID: 'ANN-1', Cycle_ID: '2027-28', Student_Email: 'maya@uw.edu', Student_Name: 'Chen, Maya',
    Offered_Quarters: 'AUT27, WIN28', Offer_Token: 'tok-ann', Sent_At: '2027-04-20T18:00:00Z', Is_First_TA: 'YES'
  }, { appUrl: 'https://example.edu/app' });
  assert.ok(ta0.body.includes('This is your first TA appointment in Anthropology — welcome to the teaching team.'));
  assert.ok(ta0.body.includes('teaching.washington.edu'));
  assert.ok(ta0.body.includes('Please respond by '), 'TA-0 wires real offer response deadline');

  // TA-1 uses full quarter name, clean greeting without (cc ...), opens with good news, and welcomes first-time TA
  const ta1 = ctx.composeAssignmentEmail_({
    Assignment_ID: 'ASG-1', Quarter: 'AUT27', Course_Code: 'ANTH 101', TA_Name: 'Chen, Maya', TA_Email: 'maya@uw.edu',
    Instructor_Name: 'Kim, Min', Instructor_Email: 'mkim@uw.edu', Contract_Start_Date: '2027-09-16', Is_First_TA: 'YES'
  }, { offerUrl: 'https://example.edu/app?view=offer&token=t1', timesheetUrl: 'https://example.edu/ts' });
  assert.ok(ta1.subject.includes('Autumn 2027') && !ta1.subject.includes('AUT27'));
  assert.ok(ta1.body.startsWith('Dear Maya,\n'), 'TA-1 greeting moves (cc Prof. X) out of the greeting line');
  assert.ok(ta1.body.includes('You will be the TA for ANTH 101 with Prof. Kim in Autumn 2027'));
  assert.ok(ta1.body.includes('This is your first TA appointment in Anthropology — welcome to the teaching team.'));

  // Offer accept/decline receipts
  const accMail = ctx.composeOfferResponseReceiptEmail_({
    decision: 'ACCEPTED', isAnnual: false, studentEmail: 'maya@uw.edu', studentName: 'Chen, Maya',
    quarter: 'AUT27', courseCode: 'ANTH 101', instructorName: 'Min Kim',
    contractStartDate: '2027-09-16', timesheetUrl: 'https://example.edu/ts'
  });
  assert.ok(accMail.body.includes('You are confirmed as TA for ANTH 101 with Prof. Kim in Autumn 2027'));
  assert.ok(accMail.body.includes('https://example.edu/ts'));

  const decFund = ctx.composeOfferResponseReceiptEmail_({
    decision: 'DECLINED', isAnnual: false, studentEmail: 'maya@uw.edu', studentName: 'Chen, Maya',
    quarter: 'AUT27', courseCode: 'ANTH 101', declineReason: 'Obtained funding from elsewhere (fellowship, RA, grant, external TA)'
  });
  assert.ok(decFund.body.includes('Congratulations on your other funding, and thank you for letting us know'));

  const offerHtml = fs.readFileSync(path.join(appDir, 'OfferConfirmPage.html'), 'utf8');
  assert.ok(offerHtml.includes("You\\'re confirmed as TA for ") || offerHtml.includes("You're confirmed as TA for "));
  assert.ok(offerHtml.includes('calendar.google.com/calendar/render'));
  assert.ok(offerHtml.includes('buildProfMailtoUrl'));
  assert.ok(offerHtml.includes('Congratulations on your other funding, and thank you for letting us know.'));
  assert.ok(!offerHtml.includes('reassigned promptly'), 'OfferConfirmPage removes reassigned promptly language');
  assert.ok(!offerHtml.includes('btn danger'), 'OfferConfirmPage replaces punitive crimson danger buttons with calm slate');
});

test('AV4-2: TA Application (warm greeting, covered courses, inline on-file badges, Offers_Target_Date, crisp receipt & Email_Log fix)', () => {
  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert.ok(applyHtml.includes('id="step1WelcomeBanner"') && applyHtml.includes('this usually takes about 10 minutes'));
  assert.ok(applyHtml.includes("We\\'ve filled in what UW already has on file") || applyHtml.includes("We've filled in what UW already has on file"));
  assert.ok(applyHtml.includes('countCoveredCoursesFromChecked') && applyHtml.includes('you only need to check subfields you want to teach'));
  assert.ok(applyHtml.includes('✓ On file (upload only to replace)') && applyHtml.includes('formatPickedFileSize'));
  assert.ok(applyHtml.includes("'Save Updates to Application'"));
  assert.ok(applyHtml.includes('cyc.Offers_Target_Date') && applyHtml.includes('in late spring'));

  const ctx = loadFreshTaGs(['Config.gs', 'EmailRenderer.gs', 'StudentAppService.gs']);
  const mail = ctx.buildStudentApplicationConfirmationEmail_({
    record: {
      Application_ID: 'APP-2027-28-maya-1', Cycle_ID: '2027-28', Student_Email: 'maya@uw.edu',
      First_Name: 'Maya', Program: 'Archaeology PhD', Seniority: 'PhD Candidate',
      Avail_AU: 'YES', Avail_WI: 'YES', Avail_SP: 'NO', Prior_TA_Count: 1, CV_File_ID: 'cv1'
    },
    cycle: {
      Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28',
      App_Due_Date: '2027-04-15', Offers_Target_Date: '2027-05-10', Contract_Start_AU: '2027-09-16'
    },
    criteriaCount: 6, appUrl: 'https://example.edu/app'
  });
  assert.ok(mail.body.includes('- Program: Archaeology PhD'), 'Receipt uses crisp summary lines instead of semicolon run-on');
  assert.ok(mail.body.includes('1. After the application deadline (Apr 15, 2027)') && mail.body.includes('around May 10, 2027'));
  assert.ok(!mail.body.includes('before 2027-04-15'), 'Receipt replaces raw ISO due date with formatted date');

  const svcSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert.ok(svcSrc.includes("Template_Code: 'APPLICATION_CONFIRMATION'") && svcSrc.includes('Entity_ID: appId'), 'Fixes Email_Log column keys');
});

test('AV4-3: Week-aware weekly timesheet reminders, Faculty Update batch/optimistic flow, JD prior draft/Pacific stamps/full quarter, and Mid-Quarter Check-In', () => {
  const ctxTs = loadFreshTaGs(['Config.gs', 'EmailRenderer.gs', 'AssignmentMailer.gs', 'TimesheetReminderService.gs']);
  const tsCfg = vm.runInContext('CONFIG', ctxTs);
  const asgTs = {
    Assignment_ID: 'ASG-9', Quarter: 'AUT27', Course_Code: 'ANTH 201', TA_Name: 'Kim, Hana', TA_Email: 'hana@uw.edu',
    Instructor_Name: 'Ben Marwick', Contract_Start_Date: '2027-09-16', Timesheet_URL: 'https://example.edu/ts'
  };
  const wk2 = ctxTs.composeTimesheetReminderEmail_(asgTs, tsCfg, { now: new Date('2027-09-25T18:00:00Z') });
  assert.ok(wk2.subject.includes('Autumn 2027') && !wk2.subject.includes('AUT27'));
  assert.ok(wk2.body.includes('Week 2'));
  const wk5 = ctxTs.composeTimesheetReminderEmail_(asgTs, tsCfg, { weekNum: 5 });
  assert.ok(wk5.body.includes('halfway through the quarter (Week 5)'));
  const wk10 = ctxTs.composeTimesheetReminderEmail_(asgTs, tsCfg, { weekNum: 10 });
  assert.ok(wk10.body.includes('home stretch of the quarter (Week 10)'));

  const facHtml = fs.readFileSync(path.join(appDir, 'FacultyUpdatePage.html'), 'utf8');
  const facSvc = fs.readFileSync(path.join(appDir, 'FacultyUpdateService.gs'), 'utf8');
  assert.ok(facSvc.includes('function confirmCoursesNoChangeBatch(courseCodes)'));
  assert.ok(facHtml.includes('btnConfirmMyRemaining') && facHtml.includes('remaining — no changes needed'));
  assert.ok(facHtml.includes('Thank you — you\\\'re all set.') || facHtml.includes("Thank you — you're all set."));

  const ctxJd = loadFreshTaGs(['Config.gs', 'EmailRenderer.gs', 'AssignmentMailer.gs', 'JobDescriptionService.gs']);
  const prior = ctxJd.findPriorCompletedCourseJd_([
    {
      Assignment_ID: 'OLD-1', Course_Code: 'ANTH 101', Instructor_Email: 'prof@uw.edu', Status: 'COMPLETED',
      Quarter: 'AUT26', Cycle_ID: '2026-27', TA_Name: 'Secret Prior TA', TA_Email: 'secret@uw.edu',
      Duties_JSON: '["Lead sections"]', Weekly_Hours: 20, Meeting_Cadence: 'Mondays',
      Expectations_Text: 'Grade weekly', Feedback_Plan_Text: 'Week 5 observation', Instructor_Signed_At: '2026-09-10T18:00:00Z'
    }
  ], 'ANTH 101', 'prof@uw.edu', 'NEW-2');
  assert.ok(prior && prior.weeklyHours === 20 && prior.meetingCadence === 'Mondays');
  assert.equal(prior.TA_Name, undefined, 'Prior JD draft strictly excludes prior TA identity');
  assert.equal(prior.TA_Email, undefined);

  const jdInvite = ctxJd.composeInstructorJobDescriptionInviteEmail_(asgTs, { jdUrl: 'https://example.edu/jd' });
  assert.ok(jdInvite.subject.includes('Autumn 2027') && jdInvite.body.includes('With thanks,'));

  const jdHtml = fs.readFileSync(path.join(appDir, 'JobDescriptionPage.html'), 'utf8');
  assert.ok(jdHtml.includes('btnLoadPriorJd') && jdHtml.includes('loadPriorCourseJdDraft'));
  assert.ok(jdHtml.includes('formatPacificStamp') && jdHtml.includes('buildJdGcalUrl'));
  assert.ok(jdHtml.includes('Your part is done — sent to '));
  assert.ok(jdHtml.includes("You\\'re all set for the first day of class") || jdHtml.includes("You're all set for the first day of class"));

  // Mid-Quarter Check-In: orientation, checkbox, invite full quarter, AP8 withholding, Workbench & Profile badges
  const mqHtml = fs.readFileSync(path.join(appDir, 'MidQuarterCheckInPage.html'), 'utf8');
  assert.ok(mqHtml.includes('Takes ~3–5 minutes.') && mqHtml.includes('id="wantsGpcCheckIn"') && mqHtml.includes("'Draft saved at '"));
  const ctxMq = loadFreshTaGs(['Config.gs', 'EmailRenderer.gs', 'AssignmentMailer.gs', 'MidQuarterCheckInService.gs']);
  const withheld = ctxMq.withholdMidQuarterResponseText_([{ Going_Well: 'x', Could_Be_Improved: 'y', GPC_Notes: 'z', Wants_GPC_CheckIn: 'YES' }]);
  assert.equal(withheld[0].Wants_GPC_CheckIn, '', 'Wave AP8 withholds Wants_GPC_CheckIn from non-GPC/GPA admins');
  const mqMail = ctxMq.composeMidQuarterCheckInInviteEmail_(asgTs, { checkInUrl: 'https://example.edu/mq' });
  assert.ok(mqMail.subject.includes('Autumn 2027'));

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert.ok(wbHtml.includes('Requested check-in') && spHtml.includes('Requested check-in'));
});

test('AV4-4: Consistent audience-appropriate sign-offs (Policy 3.7 Sincerely vs Warmly, Launch faculty With thanks vs student Warmly, Audit notice)', () => {
  const ctx = loadFreshTaGs(['Config.gs', 'EmailRenderer.gs', 'StudentProgressService.gs', 'LaunchService.gs']);
  const cfg = vm.runInContext('CONFIG', ctx);
  const auditText = vm.runInContext('ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_', ctx);
  const alertMail = ctx.composePolicy37Email_({
    stage: 'ALERT', studentName: 'Patel, Priya', studentEmail: 'priya@uw.edu', quarter: 'AUT27',
    effectiveDate: '2027-10-01', conditions: 'Meet with chair'
  }, cfg);
  assert.ok(alertMail.body.includes('Sincerely,'), 'Policy 3.7 ALERT uses Sincerely,');
  assert.ok(!alertMail.body.includes('Warmly,'), 'Policy 3.7 ALERT does not use Warmly,');

  const resolvedMail = ctx.composePolicy37Email_({
    stage: 'RESOLVED', studentName: 'Patel, Priya', studentEmail: 'priya@uw.edu', quarter: 'WIN28',
    effectiveDate: '2028-01-10', resolutionNote: 'Completed milestone'
  }, cfg);
  assert.ok(resolvedMail.body.includes('Warmly,'), 'Policy 3.7 RESOLVED stays Warmly,');

  assert.ok(auditText.includes('With thanks,'), 'Advisor/Committee Audit notice includes closing');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert.ok(launchHtml.includes("closing || 'With thanks,'"), 'Launch faculty drafts default to With thanks,');
  assert.ok(launchHtml.includes("launchSignatureLines(d, 'Warmly,')"), 'Launch student call-for-apps draft uses Warmly,');
  assert.ok(!launchHtml.includes("'Best regards,'"), 'Launch removes stiff Best regards, from announcement drafts');
});

// ============================================================================
// Wave AV Part 5 Tests — Craft, Accessibility & Everyday Polish (29–32)
// ============================================================================

test('AV5-1: Page-first server tab titles, shared @media print + in-page Print buttons, and unified 3px gold :focus-visible with zero outline:none', () => {
  const webApp = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert.ok(!webApp.includes("title: 'UW Anthropology —"), 'All TA Allocation routeMap titles put the page name first');
  assert.ok(webApp.includes("title: 'Workbench (' + yearTitle + ') — TA Allocation'"));
  assert.ok(webApp.includes("title: 'Launch (' + yearTitle + ') — TA Allocation'"));
  assert.ok(webApp.includes(':focus-visible{outline:3px solid #B7A57A !important;outline-offset:2px !important}'));
  assert.ok(webApp.includes('@media print{') && webApp.includes('window.uwPrintPage=function'));

  // Zero outline:none across all TA Allocation HTML pages
  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.ok(!/outline\s*:\s*(none|0)\b/i.test(src), f + ' must not suppress keyboard focus outline with outline:none');
  });

  const sp = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert.ok(sp.includes('id="btnPrintProfile"') && sp.includes('uwPrintPage('));
  const wb = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert.ok(wb.includes('id="btnPrintWbSummary"') && wb.includes('uwPrintPage('));
});

test('AV5-2: Keyboard ergonomics — / search focus, Escape closes every custom modal, and Copy buttons flash "✓ Copied"', () => {
  const sp = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert.ok(sp.includes("e.key === '/'") && sp.includes("getElementById('dirSearchInput')") && sp.includes("getElementById('hdrQuickSwitchInput')"));
  assert.ok(sp.includes('closePolicy37ConfirmModal()') && sp.includes('closeGpaMutationModal(openGpa.id)'));

  const wb = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  ['addAsgModal', 'tsSyncModal', 'batchEmailModal', 'annualOffersModal', 'taEvalModal', 'poolDecisionModal', 'decisionHistoryModal'].forEach(id => {
    assert.ok(wb.includes("'" + id + "'"), 'Workbench Escape handler covers #' + id);
  });
  assert.ok(wb.includes("targetBtn.textContent = '✓ Copied'") && wb.includes('copyTsSnippet(this)'));

  const launch = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert.ok(launch.includes('function flashCopiedButton(btn)') && launch.includes("btn.textContent = '✓ Copied'"));
  assert.ok(launch.includes("document.getElementById('copyApplyLinkBtn')") && launch.includes("document.getElementById('copyApplyEmailBtn')") && launch.includes('copyAdvisorAuditEmail(this)'));
});
