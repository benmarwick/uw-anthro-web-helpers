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
