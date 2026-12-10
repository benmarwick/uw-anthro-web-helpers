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
global.expandCourseCodeKeys_ = rnk.expandCourseCodeKeys_;

const eml = require('../EmailRenderer.gs');
global.escapeEmailHtml_ = eml.escapeEmailHtml_;
global.formatProfessorName_ = eml.formatProfessorName_;
global.et_ = eml.et_;
global.eb_ = eml.eb_;
global.el_ = eml.el_;
global.epara_ = eml.epara_;
global.senderDisplayName_ = eml.senderDisplayName_;
global.resolveSafeModeActive_ = eml.resolveSafeModeActive_;
global.applySafeModeEmailGuard_ = eml.applySafeModeEmailGuard_;
global.renderTaAllocEmail_ = eml.renderTaAllocEmail_;

const mlr = require('../AssignmentMailer.gs');
global.firstNameOf_ = mlr.firstNameOf_;
global.quarterDisplayName_ = mlr.quarterDisplayName_;
global.formatContractStartDate_ = mlr.formatContractStartDate_;

const jd = require('../JobDescriptionService.gs');
const tsRem = require('../TimesheetReminderService.gs');
const stu = require('../StudentAppService.gs');
const lnc = require('../LaunchService.gs');
const csched = require('../CourseScheduleService.gs');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(__dirname, '../../..');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  PASS:', name);
}

console.log('Running Wave H (H1-H18: Plain-Prose Emails, Prof. Prefixes, Unified Launch Hub, Sans-Serif, Workbench Timestamps/Icons/TS Bridge/OCR Feedback) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. H1: formatProfessorName_ handles all name styles, particles, co-instructors, no double prefix
// ---------------------------------------------------------------------------
test('H1: formatProfessorName_ formats instructor names cleanly with Prof. prefix and zero double-prefixing', () => {
  assert.strictEqual(eml.formatProfessorName_('Ben Marwick'), 'Prof. Marwick');
  assert.strictEqual(eml.formatProfessorName_('Marwick, Ben'), 'Prof. Marwick');
  assert.strictEqual(eml.formatProfessorName_('Prof. Ben Marwick'), 'Prof. Marwick');
  assert.strictEqual(eml.formatProfessorName_('Prof. Prof. Marwick'), 'Prof. Marwick');
  assert.strictEqual(eml.formatProfessorName_('Dr. D. Glover'), 'Prof. Glover');
  assert.strictEqual(eml.formatProfessorName_('Ben Marwick / Jane Doe'), 'Prof. Marwick and Prof. Doe');
  assert.strictEqual(eml.formatProfessorName_('Benjamin van der Berg'), 'Prof. van der Berg');
  assert.strictEqual(eml.formatProfessorName_('Maria de la Cruz'), 'Prof. de la Cruz');
  assert.strictEqual(eml.formatProfessorName_('Claire St. Clair'), 'Prof. St. Clair');
  assert.strictEqual(eml.formatProfessorName_('TBD'), 'your course instructor');
  assert.strictEqual(eml.formatProfessorName_('', 'Instructor'), 'Instructor');
});

// ---------------------------------------------------------------------------
// 2. H1, H2, H3: EmailRenderer removes pre-salutation headers, tables, and styled buttons
// ---------------------------------------------------------------------------
test('H1, H2, H3: renderTaAllocEmail_ starts directly at salutation with zero tables, zero buttons, and warm-ochre accent', () => {
  const out = eml.renderTaAllocEmail_({
    bannerTitle: 'SHOULD NOT APPEAR',
    role: 'SHOULD NOT APPEAR',
    scope: 'SHOULD NOT APPEAR',
    greeting: 'Dear Carly,',
    before: [eml.epara_(eml.et_('Body paragraph with '), eml.el_('inline link', 'https://example.edu'))],
    detailsGrid: [{ label: 'Course', value: 'ANTH 213' }],
    buttons: [{ label: 'Old Button', url: 'https://example.edu/btn' }],
    referenceId: 'ASG-H1'
  });

  // Zero pre-salutation headers / banner text
  assert(!out.htmlBody.includes('SHOULD NOT APPEAR'), 'HTML must omit bannerTitle, role, and scope');
  assert(!out.body.includes('SHOULD NOT APPEAR'), 'Plain text must omit bannerTitle, role, and scope');
  assert(out.body.startsWith('Dear Carly,'), 'Plain text must begin directly at greeting');
  const firstParaMatch = out.htmlBody.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  assert(firstParaMatch && firstParaMatch[1].startsWith('Dear Carly,'), 'First HTML paragraph must be greeting');

  // Zero HTML tables and zero styled buttons
  assert(!/<table\b/i.test(out.htmlBody), 'HTML email must contain zero <table> elements');
  assert(!out.htmlBody.includes('Old Button'), 'HTML email must omit opts.buttons');
  assert(!out.body.includes('Old Button'), 'Plain text must omit opts.buttons');
  assert(!/display:inline-block;padding:9px 18px/i.test(out.htmlBody), 'Must not render styled CTA button links');

  // Warm-ochre top rule, inline link color, GPC signoff, Privacy Policy footer preserved
  assert(out.htmlBody.includes('border-top:3px solid #8A5A00'), 'Must keep 3px warm-ochre top rule');
  assert(out.htmlBody.includes('color:#8A5A00'), 'Inline links must use warm ochre #8A5A00');
  assert(out.htmlBody.includes(cfg.CONFIG.PRIVACY_POLICY_URL), 'Footer must keep Privacy Policy link');
});

// ---------------------------------------------------------------------------
// 3. H3 & H4: AssignmentMailer exact TA confirm/decline prose, Prof. prefix, and plain Decline Alert
// ---------------------------------------------------------------------------
test('H3 & H4: AssignmentMailer uses Prof. surname, exact TA confirm/decline copy, zero tables, and zero buttons', () => {
  const offerUrl = 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=offer&token=tok123';
  const tsUrl = 'https://docs.google.com/spreadsheets/d/TS123/edit';
  const mail = mlr.composeAssignmentEmail_(
    {
      Assignment_ID: 'ASG-1', Quarter: 'SP27', Course_Code: 'ANTH 213',
      Meeting_Schedule: 'MW 10:30-12:20', Instructor_Name: 'Ben Marwick',
      Instructor_Email: 'bmarwick@uw.edu', TA_Name: 'Carly Nguyen',
      TA_Email: 'cnguyen@uw.edu', Contract_Start_Date: '2027-03-16'
    },
    { timesheetUrl: tsUrl, offerUrl: offerUrl, jobDescUrl: '' }
  );

  const offerUrlHtml = offerUrl.replace(/&/g, '&amp;');
  assert(mail.body.startsWith('Dear Carly,\n') && mail.body.includes('Prof. Marwick is copied on this email as the course instructor.'), 'Greeting addresses TA first name cleanly and notes Prof. Surname cc in opening');
  assert(mail.htmlBody.includes('<strong>Carly: <a href="' + offerUrlHtml + '"'), 'TA action must bold Carly and inline-link confirm/decline');
  assert(mail.htmlBody.includes('Formally confirm or decline your assignment by clicking here</a>.</strong>'));
  assert(mail.body.includes('Update your private weekly TA timesheet <' + tsUrl + '> every week of your contract and share it in your weekly meetings with Prof. Marwick so workload stays aligned with your appointment.'));
  assert(mail.body.includes('Prof. Marwick: Once Carly confirms this assignment, you will receive a direct link to complete the Teaching Assistant Job Description form before the first day of class (contract starts 16 Mar 27).'));
  assert(!/<table\b/i.test(mail.htmlBody), 'TA assignment email must contain zero tables');
  assert(!/display:inline-block;padding:/i.test(mail.htmlBody), 'TA assignment email must contain zero buttons');

  const decl = mlr.composeDeclineAlertEmail_(
    { Assignment_ID: 'ASG-1', Quarter: 'SP27', Course_Code: 'ANTH 213', TA_Name: 'Carly Nguyen', TA_Email: 'cnguyen@uw.edu', Guaranteed_Funding_Quarter: 'Yes' },
    { declineReason: 'Obtained funding from elsewhere (fellowship, RA, grant, external TA)', studentNote: 'NSF fellowship', workbenchUrl: 'https://script.google.com/exec?view=workbench' }
  );
  assert(!/<table\b/i.test(decl.htmlBody) && !/display:inline-block;padding:/i.test(decl.htmlBody));
  assert(decl.htmlBody.includes('>Workbench</a>'));
});

// ---------------------------------------------------------------------------
// 4. H3: JobDescriptionService & TimesheetReminderService plain prose + Prof. surname
// ---------------------------------------------------------------------------
test('H3: Instructor JD Invite and Weekly Timesheet Reminder emails use plain prose, Prof. surname, zero tables/buttons', () => {
  const jdUrl = 'https://script.google.com/a/macros/uw.edu/s/TEST/exec?view=job-description&token=jd99';
  const jdMail = jd.composeInstructorJobDescriptionInviteEmail_(
    {
      Assignment_ID: 'ASG-2', Quarter: 'SP27', Course_Code: 'ANTH 377',
      Instructor_Name: 'Dr. D. Glover', Instructor_Email: 'dglover@uw.edu',
      TA_Name: 'Carly Nguyen', TA_Email: 'cnguyen@uw.edu', Contract_Start_Date: '2027-03-16'
    },
    { jdUrl: jdUrl, timesheetUrl: 'https://docs.google.com/spreadsheets/d/TS99/edit' }
  );
  assert(jdMail.body.startsWith('Dear Prof. Glover,'), 'JD invite must begin directly at Dear Prof. Surname,');
  assert(jdMail.body.includes('Please complete the Teaching Assistant Job Description form <' + jdUrl + '> before the first day of class (contract starts 16 Mar 27). After you complete this, a copy will be sent to Carly for review and signature.'));
  assert(!/<table\b/i.test(jdMail.htmlBody) && !/display:inline-block;padding:/i.test(jdMail.htmlBody));

  const tsMail = tsRem.composeTimesheetReminderEmail_(
    { Assignment_ID: 'ASG-2', Quarter: 'SP27', Course_Code: 'ANTH 377', Instructor_Name: 'Ben Marwick', TA_Name: 'Carly Nguyen', TA_Email: 'cnguyen@uw.edu', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/TS99/edit' },
    cfg.CONFIG
  );
  assert(tsMail.body.startsWith('Hi Carly,'), 'Timesheet reminder must begin directly at Hi TA, salutation');
  assert(tsMail.body.includes('Prof. Marwick'), 'Timesheet reminder must format instructor as Prof. Marwick');
  assert(!/<table\b/i.test(tsMail.htmlBody) && !/display:inline-block;padding:/i.test(tsMail.htmlBody));
});

// ---------------------------------------------------------------------------
// 5. H5: LaunchPage integrates all Step 0 tools inside expandable workflow rows & deletes standalone Step 0 section
// ---------------------------------------------------------------------------
test('H5: LaunchPage removes standalone Step 0 section and integrates all 5 utility panels into expandable workflow rows', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!html.includes('id="step0Section"'), 'Standalone #step0Section must be deleted');
  assert(!html.includes('Step 0: Roster, MyGrad Sync, Legacy Funding &amp; Reminders'), 'Standalone Step 0 heading must be deleted');
  assert(!html.includes('<details class="acc"'), 'Standalone <details class="acc"> utility cards must be removed');

  assert(html.includes('function buildStep0ToolsHtml('), 'Step 0 tools must be embedded via buildStep0ToolsHtml');
  assert(html.includes('function buildStep4ToolsHtml('), 'Step 4 Auto-Fill must be embedded via buildStep4ToolsHtml');
  assert(html.includes('function buildStep6ToolsHtml('), 'Step 6 Reminders must be embedded via buildStep6ToolsHtml');
  ['subRoster', 'subMyGrad', 'subLegacy', 'subAutoFill', 'subReminders', 'openTaskPanel('].forEach(tok => {
    assert(html.includes(tok), 'LaunchPage missing embedded workflow panel token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 6. H6: Live Health Monitors renamed to Live Status Monitors
// ---------------------------------------------------------------------------
test('H6: LaunchService and LaunchPage rename Live Health Monitors to Live Status Monitors', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(!/Live Health Monitors/i.test(launchHtml), 'LaunchPage must not say Live Health Monitors');
  assert(!/Live Health Monitors/i.test(launchGs), 'LaunchService must not say Live Health Monitors');
  assert(launchHtml.includes('Live Status Monitors'), 'LaunchPage must display Live Status Monitors');
});

// ---------------------------------------------------------------------------
// 7. H7: Publish Official ASE Document displays last publication date on LaunchPage & CurationPage
// ---------------------------------------------------------------------------
test('H7: LaunchService computes asePublished* freshness and both LaunchPage and CurationPage display last publication date', () => {
  const nowMs = Date.parse('2027-05-10T18:00:00Z');
  const fr = lnc.buildLaunchFreshness_({
    cycle: { Cycle_ID: '2027-28', Published_At: '2027-05-08T14:00:00Z', Published_Version: 'v1.2' },
    cycleSnapshots: [{ Cycle_ID: '2027-28', Published_At: '2027-05-08T14:00:00Z', Version_Label: 'v1.2' }]
  }, nowMs);
  assert.strictEqual(fr.asePublishedDate, '2027-05-08');
  assert.strictEqual(fr.asePublishedAge, '2 days ago (8 May 2027)');
  assert.strictEqual(fr.asePublishedLabel, 'last published 2 days ago (8 May 2027)');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('id="publishAseBtn"') && launchHtml.includes('asePublishedLabel') && launchHtml.includes('publishAseFromLaunch()'));

  const curHtml = fs.readFileSync(path.join(appDir, 'CurationPage.html'), 'utf8');
  assert(curHtml.includes('id="pubBtnMeta"') && curHtml.includes('updatePublishButtonDate(') && curHtml.includes('last published '));
});

// ---------------------------------------------------------------------------
// 8. H8 & H9: StudentAppService.buildWorkbenchActionTimestamps_ computes all Workbench action timestamps
// ---------------------------------------------------------------------------
test('H8 & H9: buildWorkbenchActionTimestamps_ computes latest ISO timestamps, relative ages, and button labels from Audit_Log', () => {
  const nowMs = Date.parse('2027-05-10T18:00:00Z');
  const ts = stu.buildWorkbenchActionTimestamps_([
    { Action: 'AUTO_FILL_INSTRUCTORS', Timestamp: '2027-05-08T12:00:00Z' },
    { Action: 'SYNC_TIME_SCHEDULE', Timestamp: '2027-05-09T12:00:00Z' },
    { Action: 'PARSE_FUNDING_LETTERS', Timestamp: '2027-05-10T17:58:00Z' },
    { Action: 'PUSH_TO_TA_EVALUATIONS', Timestamp: '2027-05-05T12:00:00Z' },
    { Action: 'RUN_RANKING', Timestamp: '2027-05-10T10:00:00Z' }
  ], nowMs);

  assert.strictEqual(ts.autoFillInstructorsAge, '2 days ago');
  assert.strictEqual(ts.timeScheduleSyncAge, '1 day ago');
  assert.strictEqual(ts.fundingOcrAge, 'just now');
  assert.strictEqual(ts.pushToEvalsAge, '5 days ago');
  assert.strictEqual(ts.rankingRunAge, 'today');
  assert.strictEqual(ts.autoFillInstructorsLabel, 'last synced 2 days ago');
  assert.strictEqual(ts.timeScheduleSyncLabel, 'last synced 1 day ago');
  assert.strictEqual(ts.fundingOcrLabel, 'last parsed just now');
  assert.strictEqual(ts.pushToEvalsLabel, 'last pushed 5 days ago');
  assert.strictEqual(ts.rankingRunLabel, 'last ranked today');

  const emptyTs = stu.buildWorkbenchActionTimestamps_([], nowMs);
  assert.strictEqual(emptyTs.fundingOcrLabel, 'never parsed');
  assert.strictEqual(emptyTs.pushToEvalsLabel, 'never pushed');

  const stuGs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuGs.includes('actionTimestamps: actionTimestamps'), 'getWorkbenchData must return actionTimestamps');
});

// ---------------------------------------------------------------------------
// 9. H16 & H17: Workbench uniform header buttons + target="_blank" on Launch Control Center
// ---------------------------------------------------------------------------
test('H16 & H17: WorkbenchPage fixes Launch Control Center target="_blank" and styles all 6 header buttons identically', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const hdrMatch = wbHtml.match(/<header>([\s\S]*?)<\/header>/i);
  assert(hdrMatch, 'Must find <header> in WorkbenchPage.html');
  const hdr = hdrMatch[1];

  assert(/<a[^>]+id="lnkLaunch"[^>]+target="_blank"/i.test(hdr), 'lnkLaunch must open with target="_blank"');
  const hdrBtns = hdr.match(/class="btn hdr-btn"/g) || [];
  assert.strictEqual(hdrBtns.length, 6, 'All 6 Workbench header buttons must share identical class="btn hdr-btn"');
  ['#ageAutoFill', '#ageSyncTs', '#ageParseFunding', '#agePushEvals'].forEach(id => {
    assert(wbHtml.includes('id="' + id.slice(1) + '"'), 'Workbench header must display timestamp span ' + id);
  });
});

// ---------------------------------------------------------------------------
// 10. H8, H10, H11: Detailed tooltips on Workbench, Launch, and Curation buttons
// ---------------------------------------------------------------------------
test('H8, H10, H11: Detailed single-popover data-tip tooltips explain Push to TA Evaluations, multi-step flows, and row actions', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  // Wave AS Part 2: "TA Evaluation System spreadsheet" is "the TA Evaluation app" in the tooltip.
  assert(wbHtml.includes("push a quarter's confirmed assignments to the TA Evaluation app"), 'Push Quarter to TA Evaluations tooltip must explain what it copies');
  // Wave AS Part 2: the row action tooltips were reworded (no sheet names, "email TA-1" / "email TA-2").
  assert(wbHtml.includes("const saveTip = 'Saves the edits on this row (instructor, assigned TA, status and coordinator notes). No email is sent.';"), 'Row Save button must have action tooltip');
  assert(wbHtml.includes('sends the initial assignment offer email (email TA-1) to the TA'), 'Row Email button must have action tooltip');
  assert(wbHtml.includes('Sends the change notice email (email TA-2) to the TA'), 'Row Change button must have action tooltip');
  assert(wbHtml.includes("const jdTip = 'Sends the Job Description invite email to the instructor, or sends it again,"), 'Row JD Invite button must have action tooltip');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('MyGrad Table Audit bookmarklet'), 'Launch MyGrad button tooltips must describe multi-step bookmarklet flow');

  const curHtml = fs.readFileSync(path.join(appDir, 'CurationPage.html'), 'utf8');
  assert(!curHtml.includes('id="curationTooltip"') && curHtml.includes('data-tip='), 'CurationPage must wire global tooltip via data-tip= without unused #curationTooltip');
});

// ---------------------------------------------------------------------------
// 11. H12: Workbench Assigned TA cell uses compact inline emoji icons instead of verbose text links
// ---------------------------------------------------------------------------
test('H12: WorkbenchPage Editable Assignments replaces verbose Profile/Transcript text links with compact inline icons', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const startIdx = wbHtml.indexOf('function renderTable()');
  const endIdx = wbHtml.indexOf('function renderFillTable()');
  const body = wbHtml.slice(startIdx, endIdx);

  assert(body.includes('👤'), 'Assigned TA cell must use compact 👤 inline icon for Student Profile');
  assert(!body.includes('📄'), 'Wave Q8 removes 📄 MyGrad Transcript icon from Editable Assignments rows');
  assert(!body.includes('Student Profile →'), 'Verbose Student Profile → text link must be removed from renderTable()');
  assert(!body.includes('MyGrad Transcript →'), 'Verbose MyGrad Transcript → text link must be removed from renderTable()');
});

// ---------------------------------------------------------------------------
// 12. H13 & H14: Direct UW Time Schedule postMessage bridge parity with bookmarklet-time-schedule-sections.js
// ---------------------------------------------------------------------------
test('H13 & H14: WorkbenchPage speaks bookmarklet-time-schedule-sections.js exact ts-ready / ts-config / ts-sections protocol', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-time-schedule-sections.js'), 'utf8');

  // Verify exact protocol parity between WorkbenchPage and existing bookmarklet
  assert(wbHtml.includes("https://www.washington.edu/students/timeschd/"));
  assert(wbHtml.includes("e.origin !== 'https://www.washington.edu'"));
  assert(wbHtml.includes("msg.type === 'ts-ready'") && bkSrc.includes("type: 'ts-ready'"));
  assert(wbHtml.includes("type: 'ts-config'") && bkSrc.includes("e.data.type !== 'ts-config'"));
  assert(wbHtml.includes("curricula: ['ANTH', 'ARCHY', 'BIO A']"));
  assert(wbHtml.includes("msg.type === 'ts-sections'") && bkSrc.includes("type: 'ts-sections'"));
  assert(wbHtml.includes('syncTimeScheduleToAssignments(msg, cid'));
  assert(wbHtml.includes('<details class="ts-fallback">'), 'Manual JSON paste must be tucked inside collapsed fallback <details>');

  // Verify CourseScheduleService.parseTimeScheduleSyncPayload_ directly accepts bookmarklet ts-sections payload
  const parsed = csched.parseTimeScheduleSyncPayload_({
    type: 'ts-sections',
    quarter: 'AUT2027',
    sections: [
      { quarter: 'AUT2027', curric: 'ANTH', number: '213', section: 'A', type: 'LC', instructors: ['Marwick, Ben'], meeting: 'MW 10:30-12:20' },
      { quarter: 'AUT2027', curric: 'ANTH', number: '213', section: 'AA', type: 'QZ', instructors: [], meeting: 'F 9:30-10:20' }
    ]
  });
  assert.strictEqual(parsed.length, 1);
  assert.strictEqual(parsed[0].courseCode, 'ANTH 213');
  assert.strictEqual(parsed[0].instructorName, 'Marwick, Ben');
  assert(parsed[0].schedule.includes('MW 10:30-12:20') && parsed[0].schedule.includes('AA'));
});

// ---------------------------------------------------------------------------
// 13. H15: Parse Funding Letters live UI feedback banner & button state
// ---------------------------------------------------------------------------
test('H15: WorkbenchPage Parse Funding Letters gives live feedback, a disabled state, and an empty-result message', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  // Wave AS item 3: results are notifications now; the banner and its engineering wording are gone.
  assert(!wbHtml.includes('id="wbActionBanner"'), 'The Workbench banner was replaced by notifications');
  assert(wbHtml.includes("setActionBanner('info', 'Reading the uploaded funding offer letters. This takes 10 to 30 seconds.');"), 'runFundingOcr must show progress while it works');
  assert(wbHtml.includes("titleEl.textContent = 'Reading...'"), 'runFundingOcr must disable/label button while running');
  assert(wbHtml.includes('No funding letters are waiting to be read for '), 'runFundingOcr must report cleanly when 0 letters need reading');
});

// ---------------------------------------------------------------------------
// 14. H18: LaunchPage uses exclusively sans-serif typography (zero serif headings)
// ---------------------------------------------------------------------------
test('H18: LaunchPage uses sans-serif exclusively with zero Georgia or Times New Roman serif declarations', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!/Georgia/i.test(html), 'LaunchPage must not reference Georgia serif font');
  assert(!/Times New Roman/i.test(html), 'LaunchPage must not reference Times New Roman serif font');
  assert(!/font-family\s*:[^;]*\b(?<!sans-)serif\b/i.test(html), 'LaunchPage must not declare standalone serif font-family');
});

// ---------------------------------------------------------------------------
// 15. Strict Single-Tooltip Guard across all 4 tooltip-enabled HTML pages
// ---------------------------------------------------------------------------
test('H-GUARD-1: Zero double-tooltips, zero native title=, and zero SVG <title> across Workbench, Launch, Profile, and Curation', () => {
  ['WorkbenchPage.html', 'LaunchPage.html', 'StudentProfilePage.html', 'CurationPage.html'].forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    const afterHead = src.slice(src.indexOf('</head>'));
    const noComments = afterHead.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const noStrip = noComments.replace(/\.replace\(\/<title>\[\\s\\S\]\*\?<\\\/title>\/gi,\s*''\)/g, '');

    assert.strictEqual(
      [...noStrip.matchAll(/<[^>\n]*\btitle\s*=[^>\n]*\bdata-tip\s*=|<[^>\n]*\bdata-tip\s*=[^>\n]*\btitle\s*=/gi)].length,
      0, f + ' must never mix title= and data-tip='
    );
    assert.strictEqual([...noStrip.matchAll(/<title[\s>]/gi)].length, 0, f + ' must have zero inner SVG <title> nodes');
    assert.strictEqual([...noStrip.matchAll(/\btitle\s*=\s*["']/gi)].length, 0, f + ' must have zero native title= attributes');
  });
});

// ---------------------------------------------------------------------------
// 16. Palette, Pill CSS, and HtmlService Template Guards across all 10 HTML pages
// ---------------------------------------------------------------------------
test('H-GUARD-2: All 10 web HTML pages keep Husky #4B2E83/#85754D, zero 999px pills, and zero <?= JSON.stringify ?>', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12);
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(/#4B2E83/i.test(src), f + ' missing Husky purple #4B2E83');
    assert(/#85754D/i.test(src), f + ' missing Husky gold #85754D');
    assert(!src.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify(...) ?>');
    const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
    assert(!/border-radius\s*:\s*999px/i.test(noComments), f + ' must not use 999px pill CSS');
  });
});

// ---------------------------------------------------------------------------
// 17. LaunchPage DOM Integrity Guard: zero top-level addEventListener on non-static IDs
// ---------------------------------------------------------------------------
test('H-GUARD-3: LaunchPage top-level getElementById(...).addEventListener targets exist in static HTML DOM', () => {
  const launchSrc = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const scriptStart = launchSrc.indexOf('<script>');
  const htmlPart = launchSrc.slice(0, scriptStart);
  const jsPart = launchSrc.slice(scriptStart);
  const staticIds = new Set([...htmlPart.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  const directListeners = [...jsPart.matchAll(/document\.getElementById\('([^']+)'\)\.addEventListener/g)].map(m => m[1]);
  const missing = directListeners.filter(id => !staticIds.has(id));
  assert.deepStrictEqual(missing, [], 'Top-level addEventListener targets missing from static HTML: ' + missing.join(', '));
});

// ---------------------------------------------------------------------------
// 18. Full vm.Script Compilation Guard across all .gs, bookmarklets, and 10 HTML <script> blocks
// ---------------------------------------------------------------------------
test('H-GUARD-4: All .gs files, bookmarklets, and all 10 HTML <script> blocks compile cleanly via vm.Script', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert(gsFiles.length >= 21, 'Expected at least 21 .gs files');
  gsFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    new vm.Script(src, { filename: f });
  });

  ['bookmarklet-mygrad-table-audit.js', 'bookmarklet-time-schedule-sections.js'].forEach(f => {
    const src = fs.readFileSync(path.join(repoRoot, f), 'utf8');
    new vm.Script(src, { filename: f });
  });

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
// 19. H-GUARD-3: Combined Apps Script V8 Shared Global Scope Guard
// ---------------------------------------------------------------------------
test('H-GUARD-3: All .gs files concatenated together compile in one shared V8 global scope with zero duplicate top-level identifiers', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  const seen = {};
  gsFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    for (const m of src.matchAll(/^(?:const|let|var|function|class)\s+([A-Za-z0-9_$]+)/gm)) {
      const name = m[1];
      if (!seen[name]) seen[name] = [];
      seen[name].push(f);
    }
  });
  const dups = Object.entries(seen).filter(([, files]) => files.length > 1);
  assert.deepStrictEqual(dups, [], 'Duplicate top-level .gs declarations cause Apps Script SyntaxError: ' + JSON.stringify(dups));

  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

console.log('\nALL ' + passed + ' WAVE H TESTS PASSED.');
