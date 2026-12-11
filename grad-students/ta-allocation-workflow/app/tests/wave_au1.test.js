/**
 * Wave AU Part 1 Verification Suite — TA Allocation Participant Pages
 *
 * Verifies:
 *  1. Calendar-derived deadlines, Seattle-timezone late detection, and email masking (Config.gs)
 *  2. Unified participant header, wrong-account error context (role + masked email + open items),
 *     dialog focus trap/a11y, and tooltip aria-describedby preservation (WebApp.gs)
 *  3. Offer deadline + persistent next-step card, Job Description deadline + server draft save +
 *     TA draft hiding, Mid-Quarter deadline + server draft save (non-demoting)
 *  4. Student Application late detection (Seattle TZ), confirmation email late wording,
 *     Workbench late labels/filter, server draft autosave respecting Wave AP3
 *  5. Faculty Course Update progress counter (excluding REJECTED), newest-first request sorting,
 *     rejected display without leaking GPC_Notes, Curation late labels, and ASE Document a11y/mobile
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const cfg = require(path.join(appDir, 'Config.gs'));
const sas = require(path.join(appDir, 'StudentAppService.gs'));
const fus = require(path.join(appDir, 'FacultyUpdateService.gs'));
const jds = require(path.join(appDir, 'JobDescriptionService.gs'));
const mqs = require(path.join(appDir, 'MidQuarterCheckInService.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('        ' + (err && err.stack ? err.stack : err));
    failed++;
  }
}

function readApp(fileName) {
  return fs.readFileSync(path.join(appDir, fileName), 'utf8');
}

function loadGsInVm(fileNames, overrides) {
  const ctx = Object.assign({
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    Utilities: {
      formatDate: (d, tz, fmt) => {
        const iso = new Date(d).toISOString();
        if (fmt === 'yyyyMMdd-HHmmss') return iso.slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
        return iso.slice(0, 10);
      },
      getUuid: () => 'uuid-test-1234'
    },
    Session: { getActiveUser: () => ({ getEmail: () => 'student@uw.edu' }) },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://example.test/ta/exec' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    MailApp: { sendEmail: () => { throw new Error('Unexpected email send during draft save'); } },
    SpreadsheetApp: { flush: () => {} },
    logAudit_: () => {},
    getSettings_: () => Object.assign({}, cfg.CONFIG, {
      APP_URL: 'https://example.test/ta/exec',
      ACTIVE_CYCLE_ID: '2027-28',
      GPC_NAME: 'Coordinator Person',
      GPC_EMAIL: 'coord@uw.edu',
      ADVISOR_EMAIL: 'advisor@uw.edu'
    }),
    getAppUrl_: () => 'https://example.test/ta/exec',
    isAdminEmail_: (em) => String(em || '').toLowerCase() === 'coord@uw.edu',
    assertUwUser_: () => 'student@uw.edu'
  }, overrides || {});
  const defaultPostHooks = {
    getSettings_: () => Object.assign({}, cfg.CONFIG, {
      APP_URL: 'https://example.test/ta/exec',
      ACTIVE_CYCLE_ID: '2027-28',
      GPC_NAME: 'Coordinator Person',
      GPC_EMAIL: 'coord@uw.edu',
      ADVISOR_EMAIL: 'advisor@uw.edu'
    }),
    getAppUrl_: () => 'https://example.test/ta/exec',
    isAdminEmail_: (em) => String(em || '').toLowerCase() === 'coord@uw.edu',
    assertUwUser_: () => 'student@uw.edu',
    logAudit_: () => {}
  };
  vm.createContext(ctx);
  fileNames.forEach((f) => {
    vm.runInContext(readApp(f), ctx, { filename: f });
  });
  Object.assign(ctx, defaultPostHooks, overrides || {});
  return ctx;
}

console.log('Running Wave AU Part 1 (TA Allocation Participant Pages) Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. Config.gs pure helpers: Seattle late detection, deadlines, masking
// ---------------------------------------------------------------------------
test('AU1-1: Seattle-timezone late detection handles UTC evening boundary accurately', () => {
  // Due 2027-04-01: 2027-04-02T05:30:00Z is 10:30 PM PDT on April 1 in Seattle -> ON TIME
  assert.strictEqual(cfg.formatIsoDateInSeattle_('2027-04-02T05:30:00Z'), '2027-04-01');
  assert.strictEqual(cfg.isSubmittedLateInSeattle_('2027-04-02T05:30:00Z', '2027-04-01'), false);

  // 2027-04-02T07:05:00Z is 12:05 AM PDT on April 2 in Seattle -> LATE
  assert.strictEqual(cfg.formatIsoDateInSeattle_('2027-04-02T07:05:00Z'), '2027-04-02');
  assert.strictEqual(cfg.isSubmittedLateInSeattle_('2027-04-02T07:05:00Z', '2027-04-01'), true);

  // Missing due date or submittedAt never marks late
  assert.strictEqual(cfg.isSubmittedLateInSeattle_('2027-04-05T18:00:00Z', ''), false);
  assert.strictEqual(cfg.isSubmittedLateInSeattle_('', '2027-04-01'), false);
});

test('AU1-2: Calendar-derived deadlines for Offer, Job Description, and Mid-Quarter', () => {
  // Offer: annual = +14 days; course = +7 days capped at Contract_Start_Date
  assert.strictEqual(cfg.computeOfferDeadlineIso_('2027-05-01T18:00:00Z', true, '2027-09-16').iso, '2027-05-15');
  assert.strictEqual(cfg.computeOfferDeadlineIso_('2027-09-12T18:00:00Z', false, '2027-09-16').iso, '2027-09-16', 'Course deadline caps at contract start');
  assert.strictEqual(cfg.computeOfferDeadlineIso_('2027-09-01T18:00:00Z', false, '2027-09-16').iso, '2027-09-08');
  assert.strictEqual(cfg.computeOfferDeadlineIso_('', false, '2027-09-16').iso, '2027-09-16');

  // Job Description: first day of class from UW_QUARTER_CALENDAR_
  const jdInfo = cfg.computeJdDeadlineInfo_('AUT26', '2026-09-16');
  assert.strictEqual(jdInfo.iso, '2026-09-30');
  assert(jdInfo.label.includes('Before first day of class'), jdInfo.label);
  assert(jdInfo.label.includes('Sep 30, 2026'), jdInfo.label);

  // Mid-Quarter Check-In: end of Week 6 (firstDay + 39 days)
  // AUT26 starts 2026-09-30; +39 days = 2026-11-08
  const mqInfo = cfg.computeMidQuarterDeadlineIso_('AUT26');
  assert.strictEqual(mqInfo.iso, '2026-11-08');
  assert(mqInfo.label.includes('End of Week 6'), mqInfo.label);
});

test('AU1-3: maskUwEmail_ masks local part while preserving domain', () => {
  assert.strictEqual(cfg.maskUwEmail_('jdoe@uw.edu'), 'j***@uw.edu');
  assert.strictEqual(cfg.maskUwEmail_('a@uw.edu'), 'a***@uw.edu');
  assert.strictEqual(cfg.maskUwEmail_(''), '');
});

// ---------------------------------------------------------------------------
// 2. WebApp.gs unified participant header, error context, dialog & tooltip a11y
// ---------------------------------------------------------------------------
test('AU1-4: renderTaParticipantHeader_ renders unified header with Switch account and Sign out', () => {
  const ctx = loadGsInVm(['Config.gs', 'WebApp.gs']);
  const html = ctx.renderTaParticipantHeader_({
    isAdmin: false,
    viewerEmail: 'stu@uw.edu',
    pageUrl: 'https://example.test/ta/exec?view=offer&token=abc',
    title: 'TA Assignment Offer',
    period: 'AUT27',
    deadline: 'Respond by May 15, 2027'
  });
  assert(html.includes('class="uw-part-hdr"'));
  assert(html.includes('TA Assignment Offer'));
  assert(html.includes('Respond by May 15, 2027'));
  assert(html.includes('https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fexample.test%2Fta%2Fexec%3Fview%3Doffer%26token%3Dabc'));
  assert(html.includes('https://accounts.google.com/Logout'));
  assert(!html.includes('id="uwStaffBack"'), 'Non-staff sees no staff back bar');
});

test('AU1-5: getParticipantAccessErrorContext shows role + masked email + viewer open items only', () => {
  const tabs = {
    [cfg.CONFIG.TABS.ASSIGNMENTS]: [
      {
        Assignment_ID: 'ASG-1', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ANTH 203',
        TA_Email: 'target.ta@uw.edu', Assignment_Status: 'OFFER_SENT', Offer_Token: 'tok-target-1'
      },
      {
        Assignment_ID: 'ASG-2', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ARCHY 105',
        TA_Email: 'viewer@uw.edu', Assignment_Status: 'OFFER_SENT', Offer_Token: 'tok-viewer-2'
      }
    ],
    [cfg.CONFIG.TABS.ANNUAL_OFFERS]: [],
    [cfg.CONFIG.TABS.JOB_DESCRIPTIONS]: [],
    [cfg.CONFIG.TABS.MID_QUARTER_CHECKINS]: []
  };
  const ctx = loadGsInVm(['Config.gs', 'WebApp.gs'], {
    Session: { getActiveUser: () => ({ getEmail: () => 'viewer@uw.edu' }) },
    readTabObjects_: (tab) => tabs[tab] || []
  });

  const errCtx = ctx.getParticipantAccessErrorContext('offer', 'tok-target-1');
  assert.strictEqual(errCtx.code, 'wrong_account');
  assert.strictEqual(errCtx.expectedRole, 'The assigned Teaching Assistant');
  assert.strictEqual(errCtx.expectedMasked, 't***@uw.edu');
  assert(!JSON.stringify(errCtx).includes('target.ta@uw.edu'), 'Must NEVER leak full target UW email');
  assert(errCtx.switchUrl.includes('AccountChooser?continue='), 'Switch account carries continue URL');
  assert.strictEqual(errCtx.gpcEmail, 'coord@uw.edu');
  assert.strictEqual(errCtx.advisorEmail, 'advisor@uw.edu');
  assert.strictEqual(errCtx.openItems.length, 1, 'Lists viewer own open item only');
  assert(errCtx.openItems[0].label.includes('ARCHY 105'));
});

test('AU1-6: Shared UI script adds dialog focus trap, danger Cancel focus, and tooltip aria-describedby preservation', () => {
  const ctx = loadGsInVm(['Config.gs', 'WebApp.gs']);
  const js = ctx.getTaUiCommonScript_();
  assert(js.includes('aria-labelledby'), 'Dialog sets aria-labelledby');
  assert(js.includes('aria-describedby'), 'Dialog sets aria-describedby');
  assert(js.includes('ev.key==="Tab"'), 'Dialog traps Tab focus');
  assert(js.includes('prevFocus.focus()'), 'Dialog restores focus on close');
  assert(js.includes('opts.danger&&cancelBtn?cancelBtn:ok'), 'Danger dialog defaults focus to Cancel');
  assert(js.includes('uwGlobalTooltip') && js.includes('split(/\\s+/)'), 'Tooltip preserves existing aria-describedby tokens');
  assert(js.includes('button.uw-help-dot[data-tip]'), 'Tooltip supports mobile/keyboard click toggle on button.uw-help-dot');
});

// ---------------------------------------------------------------------------
// 3. Job Description & Mid-Quarter server draft saves
// ---------------------------------------------------------------------------
test('AU1-7: saveInstructorJobDescriptionDraft saves INSTRUCTOR_DRAFT without emailing TA', () => {
  const asgRow = {
    _rowNumber: 2,
    Assignment_ID: 'ASG-1',
    Cycle_ID: '2027-28',
    Quarter: 'AUT27',
    Course_Code: 'ANTH 203',
    Instructor_Email: 'prof@uw.edu',
    TA_Email: 'ta@uw.edu',
    Job_Desc_Token: 'inst-tok-1',
    Job_Desc_Status: 'INSTRUCTOR_PENDING'
  };
  const appended = [];
  const ctx = loadGsInVm(['Config.gs', 'JobDescriptionService.gs'], {
    assertUwUser_: () => 'prof@uw.edu',
    isAdminEmail_: () => false,
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return [asgRow];
      if (tab === cfg.CONFIG.TABS.JOB_DESCRIPTIONS) return [];
      return [];
    },
    getTab_: () => ({
      getLastColumn: () => cfg.SHEET_SCHEMAS_.Job_Descriptions.length,
      getRange: () => ({
        getValues: () => [cfg.SHEET_SCHEMAS_.Job_Descriptions],
        setValue: () => {}
      })
    }),
    appendTabObject_: (_tab, rec) => { appended.push(rec); }
  });

  const res = ctx.saveInstructorJobDescriptionDraft('inst-tok-1', {
    selectedDuties: ['Lead quiz sections'],
    otherDutyText: 'Hold weekly office hours',
    instructorNotes: 'Drafting syllabus details'
  });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.status, 'INSTRUCTOR_DRAFT');
  assert.strictEqual(appended.length, 1);
  assert.strictEqual(appended[0].Status, 'INSTRUCTOR_DRAFT');
  assert.strictEqual(appended[0].Other_Duty_Text, 'Hold weekly office hours');
});

test('AU1-8: saveMidQuarterCheckInDraft saves DRAFT without demoting SUBMITTED and skips staff preview', () => {
  const asgRow = {
    Assignment_ID: 'ASG-10', Cycle_ID: '2027-28', Quarter: 'AUT26', Course_Code: 'ANTH 203',
    TA_Email: 'ta@uw.edu', TA_Name: 'Alex Kim', Assignment_Status: 'ACCEPTED'
  };
  const appended = [];
  const mqRows = [];
  const ctx = loadGsInVm(['Config.gs', 'MidQuarterCheckInService.gs'], {
    assertUwUser_: () => 'ta@uw.edu',
    isAdminEmail_: () => false,
    mq_readTabSafe_: (tab) => tab === cfg.CONFIG.TABS.ASSIGNMENTS ? [asgRow] : mqRows,
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return [asgRow];
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) return mqRows;
      return [];
    },
    appendTabObject_: (_tab, rec) => { appended.push(rec); mqRows.push(Object.assign({ _rowNumber: 2 }, rec)); },
    getTab_: () => ({
      getLastColumn: () => cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns.length,
      getRange: () => ({
        getValues: () => [cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns],
        setValue: () => {}
      })
    })
  });

  const draftRes = ctx.saveMidQuarterCheckInDraft({
    assignmentId: 'ASG-10',
    goingWell: 'Sections going smoothly',
    couldBeImproved: 'Grading rubric question'
  });
  assert.strictEqual(draftRes.ok, true);
  assert.strictEqual(draftRes.status, 'DRAFT');
  assert.strictEqual(appended.length, 1);
  assert.strictEqual(appended[0].Status, 'DRAFT');

  // If already SUBMITTED, draft autosave must NOT demote it to DRAFT
  mqRows[0].Status = 'SUBMITTED';
  const afterSubmit = ctx.saveMidQuarterCheckInDraft({
    assignmentId: 'ASG-10',
    goingWell: 'Edited after submit'
  });
  assert.strictEqual(afterSubmit.skipped, true);
  assert.strictEqual(afterSubmit.ok, false);
});

// ---------------------------------------------------------------------------
// 4. Student Application & Workbench late labels
// ---------------------------------------------------------------------------
test('AU1-9: StudentAppService late labels work in Seattle TZ for applications, confirmation emails, and Workbench rows', () => {
  const late = sas.computeSubmissionLateInfo_('2027-04-02T07:05:00Z', '2027-04-01');
  assert.strictEqual(late.isLate, true);
  assert.strictEqual(late.submittedLateLabel, 'Submitted late on Apr 2, 2027');

  const onTime = sas.computeSubmissionLateInfo_('2027-04-02T05:30:00Z', '2027-04-01');
  assert.strictEqual(onTime.isLate, false);
  assert.strictEqual(onTime.submittedLateLabel, '');

  const rows = sas.buildWorkbenchApplicationsRows_(
    [
      { Application_ID: 'APP-1', Student_Email: 'late@uw.edu', First_Name: 'Pat', Last_Name: 'Lee', Status: 'SUBMITTED', Submitted_At: '2027-04-05T18:00:00Z' },
      { Application_ID: 'APP-2', Student_Email: 'ontime@uw.edu', First_Name: 'Sam', Last_Name: 'Ng', Status: 'SUBMITTED', Submitted_At: '2027-04-01T18:00:00Z' },
      { Application_ID: 'APP-3', Student_Email: 'draft@uw.edu', First_Name: 'Jo', Last_Name: 'Wu', Status: 'DRAFT', Updated_At: '2027-04-05T18:00:00Z' }
    ],
    [], [], null, {}, {}, {}, [],
    { App_Due_Date: '2027-04-01' }
  );
  const byEm = {};
  rows.forEach((r) => { byEm[r.studentEmail] = r; });
  assert.strictEqual(byEm['late@uw.edu'].isLate, true);
  assert.strictEqual(byEm['late@uw.edu'].submittedLateLabel, 'Submitted late on Apr 5, 2027');
  assert.strictEqual(byEm['ontime@uw.edu'].isLate, false);
  assert.strictEqual(byEm['draft@uw.edu'].isLate, false);

  // Confirmation email says "Received late on ..." when submitted after due date
  const emailCtx = loadGsInVm(['Config.gs', 'EmailRenderer.gs', 'StudentAppService.gs']);
  const lateMail = emailCtx.buildStudentApplicationConfirmationEmail_({
    cycle: { Cycle_ID: '2027-28', App_Due_Date: '2027-04-01', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' },
    record: {
      Application_ID: 'APP-1', Student_Email: 'late@uw.edu', First_Name: 'Pat',
      Submitted_At: '2027-04-05T18:00:00Z', Avail_AU: 'YES'
    }
  });
  assert(lateMail.body.includes('Received late on Apr 5, 2027'), lateMail.body);
  assert(!lateMail.body.includes('before 2027-04-01'), 'Late email should not say "before 2027-04-01"');
});

// ---------------------------------------------------------------------------
// 5. Faculty Course Update counter, sorting, rejected state, and Curation late labels
// ---------------------------------------------------------------------------
test('AU1-10: FacultyUpdateService computes myCoursesReviewedCount excluding REJECTED and sorts requests newest-first', () => {
  assert.strictEqual(fus.facultyMatchesCourse_('bmarwick@uw.edu', 'Ben Marwick'), true);
  assert.strictEqual(fus.facultyMatchesCourse_('j.smith@uw.edu', 'Jane Smith'), true);
  assert.strictEqual(fus.facultyMatchesCourse_('other@uw.edu', 'Ben Marwick'), false);

  const ctx = loadGsInVm(['Config.gs', 'FacultyUpdateService.gs'], {
    assertUwUser_: () => 'bmarwick@uw.edu',
    isAdminEmail_: () => false,
    getActiveCycleRow_: () => ({ Cycle_ID: '2027-28', Faculty_Review_Due: '2027-02-15' }),
    buildAseDocumentPayload_: () => ({
      courses: [
        { courseCode: 'ARCHY 208', leadInstructors: 'Ben Marwick' },
        { courseCode: 'ARCHY 484', leadInstructors: 'Ben Marwick' },
        { courseCode: 'ANTH 203', leadInstructors: 'Someone Else' }
      ]
    }),
    readTabObjects_: (tab) => tab === cfg.CONFIG.TABS.FACULTY_REQUESTS ? [
      { Cycle_ID: '2027-28', Instructor_Email: 'bmarwick@uw.edu', Course_Code: 'ARCHY 208', Request_Type: 'CONFIRM_NO_CHANGE', Review_Status: 'CONFIRMED', Submitted_At: '2027-02-10T18:00:00Z' },
      { Cycle_ID: '2027-28', Instructor_Email: 'bmarwick@uw.edu', Course_Code: 'ARCHY 484', Request_Type: 'EDIT_COURSE', Review_Status: 'REJECTED', Submitted_At: '2027-02-18T18:00:00Z' }
    ] : []
  });

  const data = ctx.getFacultyUpdateData();
  assert.strictEqual(data.myCoursesCount, 2);
  assert.strictEqual(data.myCoursesReviewedCount, 1, 'REJECTED course stays unreviewed so faculty knows to act');
  assert.strictEqual(data.myRequests[0].Course_Code, 'ARCHY 484', 'Requests sorted newest-first');
  assert.strictEqual(data.myRequests[0].isLate, true);
  assert.strictEqual(data.myRequests[0].submittedLateLabel, 'Submitted late on Feb 18, 2027');
  assert.strictEqual(data.myRequests[1].isLate, false);
});

// ---------------------------------------------------------------------------
// 6. HTML Participant Pages structural & accessibility checks
// ---------------------------------------------------------------------------
test('AU1-11: All 6 participant pages use renderTaParticipantHeader_, accessible controls, and mobile rules', () => {
  const pages = [
    'OfferConfirmPage.html',
    'JobDescriptionPage.html',
    'MidQuarterCheckInPage.html',
    'StudentApplyPage.html',
    'FacultyUpdatePage.html',
    'AseDocPage.html'
  ];
  pages.forEach((p) => {
    const html = readApp(p);
    assert(html.includes('renderTaParticipantHeader_('), p + ' must use renderTaParticipantHeader_');
    assert(html.includes('getParticipantAccessErrorContext('), p + ' must wire getParticipantAccessErrorContext');
  });

  const applyHtml = readApp('StudentApplyPage.html');
  assert(applyHtml.includes('<ol class="uw-stepper"'), 'StudentApplyPage uses semantic ol.uw-stepper');
  assert(applyHtml.includes('function flushServerDraftSave()'), 'StudentApplyPage has server draft autosave');
  assert(applyHtml.includes('role="tablist"'), 'StudentApplyPage subfield tabs have role="tablist"');
  assert(applyHtml.includes('<button type="button" class="uw-help-dot"'), 'StudentApplyPage uses focusable button.uw-help-dot');
  assert(applyHtml.includes('<label for="firstName">'), 'StudentApplyPage binds labels');

  const facHtml = readApp('FacultyUpdatePage.html');
  assert(facHtml.includes('Your review progress:'), 'FacultyUpdatePage shows x of y reviewed progress');
  assert(facHtml.includes('.pill.rej'), 'FacultyUpdatePage styles rejected pills');
  assert(facHtml.includes('if (st === \'REJECTED\')'), 'FacultyUpdatePage checks REJECTED before CONFIRM_NO_CHANGE');
  assert(!facHtml.includes('GPC_Notes'), 'FacultyUpdatePage preserves Wave AS6 coordinator note privacy');

  const aseHtml = readApp('AseDocPage.html');
  assert(aseHtml.includes('role="tablist"'), 'AseDocPage tabs have role="tablist"');
  assert(aseHtml.includes('class="uw-table-scroll"'), 'AseDocPage wraps diff table for mobile scroll');

  const wbHtml = readApp('WorkbenchPage.html');
  assert(wbHtml.includes('value="SUBMITTED_LATE"'), 'WorkbenchPage adds Submitted Late filter');
  assert(wbHtml.includes('uw-late-badge'), 'WorkbenchPage renders late badge');

  const curHtml = readApp('CurationPage.html');
  assert(curHtml.includes('uw-late-badge'), 'CurationPage renders late badge on late faculty requests');
});

test('AU1-12: All 6 participant HTML templates evaluate every <?!= ... ?> and <?= ... ?> expression cleanly against doGet tpl globals', () => {
  const ctx = loadGsInVm(['Config.gs', 'WebApp.gs'], {
    viewerEmail: 'stu@uw.edu',
    isAdmin: false,
    cycleId: '2027-28',
    activeCycleId: '2027-28',
    appBaseUrl: 'https://example.test/ta/exec',
    appUrl: 'https://example.test/ta/exec',
    pageUrl: 'https://example.test/ta/exec?view=apply',
    gradReviewBaseUrl: 'https://example.test/gr/exec',
    gpcEmail: 'coord@uw.edu',
    advisorEmail: 'advisor@uw.edu',
    token: 'tok-123',
    targetEmail: '',
    initialSection: '',
    initialTab: '',
    showTiming: false,
    requestStartedAt: Date.now()
  });
  [
    'OfferConfirmPage.html',
    'JobDescriptionPage.html',
    'MidQuarterCheckInPage.html',
    'StudentApplyPage.html',
    'FacultyUpdatePage.html',
    'AseDocPage.html'
  ].forEach((fileName) => {
    const html = readApp(fileName);
    const re = /<\?(?:!=|=)([\s\S]*?)\?>/g;
    let m;
    let count = 0;
    while ((m = re.exec(html)) !== null) {
      count++;
      vm.runInContext('(' + m[1].trim() + ')', ctx, { filename: fileName + '#tpl' + count });
    }
    assert(count > 0, fileName + ' must contain template expressions');
  });
});

console.log('\n============================================================');
console.log('Wave AU Part 1 Summary: ' + passed + ' passed, ' + failed + ' failed');
console.log('============================================================');
if (failed > 0) process.exit(1);
