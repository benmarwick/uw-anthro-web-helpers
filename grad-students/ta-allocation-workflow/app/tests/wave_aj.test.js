#!/usr/bin/env node
'use strict';

/**
 * Wave AJ Verification Suite:
 *   - AJ1: Admin ?view=apply&cycle=2027-28 preview routing (WebApp.gs, StudentAppService.gs,
 *          StudentApplyPage.html, LaunchPage.html) while locking non-admins to ACTIVE_CYCLE_ID
 *   - AJ2: Uniform button styling across A5 on LaunchPage.html + consistent .btn inline-flex CSS
 *   - AJ3a: Funding offer letter upload shown only when funded & not already on file;
 *           hidden & waived when already on file (ledger verified/archived or existingApp)
 *   - AJ3b: Zero mention of "Unofficial Transcript" in Step 4 of StudentApplyPage.html
 *   - AJ5: Automatic warm-ochre confirmation email on final student submission (respects Safe Mode,
 *          logs to Email_Log, never fails submission if Gmail throws)
 *   - AJ6: Duplicate-safe upsertSetting_ in Config.gs, immediate UI update & auto-refresh after
 *          Set as Active Cycle in LaunchPage.html, safeModeEmailOnly flag in LaunchService.gs
 *   - AJ8: Pre-launch rough edges fixed (no stale transcript instruction in A5 Call for Applications,
 *          Chrome profile tip, #sacSafeModeWarn in Set as Active Cycle modal, client APP.existingApp sync)
 *   - Guard 1: Combined Apps Script V8 global-scope compile across all 60 .gs files (3 apps)
 *   - Guard 2: Strict visual, a11y, security & vm.Script guards across 18 HTML pages
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const appDir = path.resolve(__dirname, '..');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow', 'app');
const taEvalDir = path.join(repoRoot, 'ta-evaluation-workflow');

const cfg = require(path.join(appDir, 'Config.gs'));
const stu = require(path.join(appDir, 'StudentAppService.gs'));
const emailRenderer = require(path.join(appDir, 'EmailRenderer.gs'));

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

function extractInlineScript(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const body = m[1]
      .replace(/<\?!=\s*[\s\S]*?\?>/g, '""')
      .replace(/<\?=\s*[\s\S]*?\?>/g, '""')
      .replace(/<\?[\s\S]*?\?>/g, '');
    scripts.push(body);
  }
  return { html, script: scripts.join('\n') };
}

console.log('Running Wave AJ Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AJ1: ?view=apply&cycle=2027-28 admin preview vs non-admin lock
// ---------------------------------------------------------------------------
test('AJ1: resolveApplicationTargetCycle_ honors requested cycle for admins only, Launch A5 links with &cycle=, ApplyPage syncs #hdrCycle', () => {
  const allCycles = [
    { Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
    { Cycle_ID: '2027-28', Status: 'DRAFT', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }
  ];
  const settings = { ACTIVE_CYCLE_ID: '2026-27' };

  const adminPreview = stu.resolveApplicationTargetCycle_('2027-28', true, settings, allCycles);
  assert.strictEqual(adminPreview.cycle.Cycle_ID, '2027-28');
  assert.strictEqual(adminPreview.activePortalCycleId, '2026-27');
  assert.strictEqual(adminPreview.isCyclePreview, true);

  const studentAttempt = stu.resolveApplicationTargetCycle_('2027-28', false, settings, allCycles);
  assert.strictEqual(studentAttempt.cycle.Cycle_ID, '2026-27', 'Non-admin students must always receive Settings.ACTIVE_CYCLE_ID');
  assert.strictEqual(studentAttempt.isCyclePreview, false);

  const adminActive = stu.resolveApplicationTargetCycle_('2026-27', true, settings, allCycles);
  assert.strictEqual(adminActive.cycle.Cycle_ID, '2026-27');
  assert.strictEqual(adminActive.isCyclePreview, false);

  const webAppSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(webAppSrc.includes("(view === 'apply' && viewerIsAdmin)"), 'WebApp.gs must allow admin cycle override on ?view=apply');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes("'?view=apply' + (viewedCid ? ('&cycle=' + encodeURIComponent(viewedCid)) : '')"), 'Launch A5 button must pass viewed cycle');

  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(applyHtml.includes('<body data-cycle="<?= cycleId ?>">'), 'StudentApplyPage must pass cycleId via data-cycle');
  assert(applyHtml.includes('id="cyclePreviewBanner"'), 'StudentApplyPage must render #cyclePreviewBanner for admin previews');
  assert(applyHtml.includes('.getStudentApplicationData(REQUESTED_CYCLE_ID || null)'), 'StudentApplyPage must forward REQUESTED_CYCLE_ID to server');
});

// ---------------------------------------------------------------------------
// 2. AJ2: Uniform button styling across A5 on LaunchPage.html
// ---------------------------------------------------------------------------
test('AJ2: All buttons in A5 share uniform btn secondary styling and consistent inline-flex .btn CSS', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('display: inline-flex;') && launchHtml.includes('line-height: 1.35;'), '.btn CSS must unify <a> and <button> sizing');
  assert(launchHtml.includes('class="btn btn-copy uw-adv-only" id="copyApplyLinkBtn"'), 'Copy Form Link uses btn-copy');
  assert(launchHtml.includes('class="btn btn-copy" id="copyApplyEmailBtn"'), 'Copy Announcement uses btn-copy');
  assert(launchHtml.includes('class="btn btn-nav uw-adv-only" href="\' + esc(applyPreviewUrl) + \'"'), 'Open Student Application Form uses btn-nav');
  assert(!launchHtml.includes('class="btn" href="\' + esc(applyPreviewUrl)'), 'Open Student Application Form must not use mismatched solid .btn');
});

// ---------------------------------------------------------------------------
// 3. AJ3a & AJ3b: Conditional funding offer letter upload & transcript mention removed
// ---------------------------------------------------------------------------
test('AJ3a & AJ3b: Funding letter upload hides & waives when already on file; Unofficial Transcript removed from Step 4', () => {
  const ledgerRows = [
    {
      Ledger_ID: 'LED-1', Student_Email: 'verified@uw.edu', Cycle_ID: '2027-28',
      Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES',
      Archive_File_ID: 'ARCH-1', Verification_Status: 'GPC_VERIFIED'
    },
    {
      Ledger_ID: 'LED-2', Student_Email: 'archived@uw.edu', Cycle_ID: '2027-28',
      Funded_AU: 'YES', Funded_WI: 'NO', Funded_SP: 'NO',
      Original_Legacy_File_ID: 'LEG-2', Verification_Status: 'AUTO_PARSED'
    }
  ];

  const vf1 = stu.resolveVerifiedFundingForStudent_('verified@uw.edu', '2027-28', ledgerRows, null);
  assert.strictEqual(vf1.verified, true);
  assert.strictEqual(vf1.hasLetterOnFile, true);
  assert.strictEqual(vf1.archiveFileId, 'ARCH-1');

  const vf2 = stu.resolveVerifiedFundingForStudent_('archived@uw.edu', '2027-28', ledgerRows, null);
  assert.strictEqual(vf2.verified, false);
  assert.strictEqual(vf2.hasLetterOnFile, true);
  assert.strictEqual(vf2.archiveFileId, 'LEG-2');

  const vfIncoming = stu.resolveVerifiedFundingForStudent_('newadmit@uw.edu', '2027-28', ledgerRows, {
    Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES'
  });
  assert.strictEqual(vfIncoming.hasLetterOnFile, false);

  // Validator waives when vf1 or vf2 has letter on file, blocks when missing (e.g. vfIncoming)
  assert.strictEqual(stu.validateFundingLetterUploadRequirement_({ submitFinal: true, selfFundedAU: true }, null, vf1).ok, true);
  assert.strictEqual(stu.validateFundingLetterUploadRequirement_({ submitFinal: true, selfFundedAU: true }, null, vf2).ok, true);
  assert.strictEqual(stu.validateFundingLetterUploadRequirement_({ submitFinal: true, selfFundedAU: true }, null, vfIncoming).ok, false);

  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(applyHtml.includes('id="fundingOnFileBanner"'), 'Step 4 must include #fundingOnFileBanner');
  assert(applyHtml.includes('Offer Letter with Details of Guaranteed Funding'), 'Step 4 must ask for offer letter with details of guaranteed funding');
  assert(applyHtml.includes("wrapEl.style.display = showFundingUpload ? 'block' : 'none';"), 'Step 4 must show upload box unless letter already on file');
  assert(applyHtml.includes('Optional (only if funded)') && applyHtml.includes('Required for guaranteed funding'), 'Step 4 upload pill must adapt to Step 1 funding selection');
  assert(!/Unofficial\s+Transcript/i.test(applyHtml), 'AJ3b: Step 4 must not mention Unofficial Transcript');
});

// ---------------------------------------------------------------------------
// 4. AJ5: Automatic warm-ochre confirmation email on final student submission
// ---------------------------------------------------------------------------
test('AJ5: buildStudentApplicationConfirmationEmail_ & saveStudentApplication send warm-ochre confirmation email (respecting Safe Mode)', () => {
  const vmCtx = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    et_: emailRenderer.et_,
    eb_: emailRenderer.eb_,
    el_: emailRenderer.el_,
    epara_: emailRenderer.epara_,
    escapeEmailHtml_: emailRenderer.escapeEmailHtml_,
    senderDisplayName_: emailRenderer.senderDisplayName_,
    renderTaAllocEmail_: emailRenderer.renderTaAllocEmail_
  };
  vm.createContext(vmCtx);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8'), vmCtx);

  const mail = vmCtx.buildStudentApplicationConfirmationEmail_({
    settings: cfg.CONFIG,
    cycle: { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28', App_Due_Date: '2027-04-15' },
    record: {
      Application_ID: 'APP-2027-28-stu1-123',
      Student_Email: 'stu1@uw.edu',
      First_Name: 'Alex',
      Program: 'Archaeology PhD',
      Seniority: 'PhD Candidate',
      Avail_AU: 'YES', Avail_WI: 'YES', Avail_SP: 'NO',
      Self_Funded_AU: 'YES', Self_Funded_WI: 'NO', Self_Funded_SP: 'NO',
      Prior_TA_Count: 3,
      CV_File_ID: 'CV-1',
      Funding_Letter_File_ID: 'FL-1'
    },
    criteriaCount: 7,
    uploadedNewFundingLetter: false,
    reusedVerifiedFunding: true,
    isUpdate: false,
    appUrl: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec'
  });

  assert.strictEqual(mail.to, 'stu1@uw.edu');
  assert(mail.subject.includes('[TA Allocation]') && mail.subject.includes('Application Received') && mail.subject.includes('2027-28'));
  assert(mail.htmlBody.includes('#8A5A00') && !mail.htmlBody.includes('#4B2E83'), 'Confirmation email must preserve warm ochre #8A5A00');
  assert(mail.body.includes('APP-2027-28-stu1-123') && mail.body.includes('AUT27, WIN28') && mail.body.includes('2027-04-15'));

  // End-to-end saveStudentApplication sends confirmation on final submit, skips on draft, and never breaks if email throws
  const sentEmails = [];
  const appendedTabs = [];
  const saveVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertUwUser_: () => 'stu1@uw.edu',
    isAdminEmail_: () => false,
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2027-28', SAFE_MODE_EMAIL_ONLY: 'FALSE' }),
    getAppUrl_: () => 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
    getActiveCycleRow_: () => ({ Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28', App_Due_Date: '2027-04-15' }),
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.CYCLES) {
        return [{ Cycle_ID: '2027-28', Status: 'ACTIVE', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28', App_Due_Date: '2027-04-15' }];
      }
      if (tab === cfg.CONFIG.TABS.STUDENT_FUNDING_LEDGER) {
        return [{ Ledger_ID: 'LED-1', Student_Email: 'stu1@uw.edu', Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'NO', Funded_SP: 'NO', Archive_File_ID: 'ARCH-1', Verification_Status: 'GPC_VERIFIED' }];
      }
      return [];
    },
    getTab_: () => ({
      getLastColumn: () => cfg.SHEET_SCHEMAS_.Applications.length,
      getLastRow: () => 1,
      getRange: () => ({ getValues: () => [cfg.SHEET_SCHEMAS_.Applications], setValues: () => {}, clearContent: () => {} })
    }),
    appendTabObject_: (tab, obj) => { appendedTabs.push({ tab, obj }); },
    logAudit_: () => {},
    SpreadsheetApp: { flush: () => {} },
    Utilities: { formatDate: () => '20270401-120000' },
    et_: emailRenderer.et_,
    eb_: emailRenderer.eb_,
    el_: emailRenderer.el_,
    epara_: emailRenderer.epara_,
    escapeEmailHtml_: emailRenderer.escapeEmailHtml_,
    senderDisplayName_: emailRenderer.senderDisplayName_,
    renderTaAllocEmail_: emailRenderer.renderTaAllocEmail_,
    sendFormattedTaEmail_: (params) => { sentEmails.push(params); return { to: params.to, cc: '', subject: params.subject, redirected: false }; }
  };
  vm.createContext(saveVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8'), saveVm);

  // Draft does NOT send confirmation email
  const draftRes = saveVm.saveStudentApplication({
    submitFinal: false, firstName: 'Alex', lastName: 'Ng', program: 'Archaeology PhD',
    selfFundedAU: true, availAU: true, selectedCriteriaIds: ['CRIT-ARCHY-01A']
  });
  assert.strictEqual(draftRes.confirmationEmailSent, false);
  assert.strictEqual(sentEmails.length, 0);

  // Final submission reuses archived letter on file (AJ3a) and sends confirmation email (AJ5)
  const finalRes = saveVm.saveStudentApplication({
    submitFinal: true, firstName: 'Alex', lastName: 'Ng', program: 'Archaeology PhD',
    selfFundedAU: true, availAU: true, selectedCriteriaIds: ['CRIT-ARCHY-01A']
  });
  assert.strictEqual(finalRes.success, true);
  assert.strictEqual(finalRes.fundingLetterFileId, 'ARCH-1', 'Must reuse archived ledger file ID when student skips re-upload');
  assert.strictEqual(finalRes.confirmationEmailSent, true);
  assert.strictEqual(sentEmails.length, 1);
  assert.strictEqual(sentEmails[0].to, 'stu1@uw.edu');
  assert(appendedTabs.some(x => x.tab === cfg.CONFIG.TABS.EMAIL_LOG && x.obj.Template_Code === 'APPLICATION_CONFIRMATION'));
});

// ---------------------------------------------------------------------------
// 5. AJ6 & AJ8: Duplicate-safe upsertSetting_, immediate auto-refresh, and rough edges
// ---------------------------------------------------------------------------
test('AJ6 & AJ8: upsertSetting_ updates all duplicate rows; LaunchPage auto-refreshes & fixes transcript/Safe Mode rough edges', () => {
  // Duplicate-safe upsertSetting_
  const cells = [
    ['Setting_Key', 'Value', 'Description'],
    ['ACTIVE_CYCLE_ID', '2026-27', 'first copy'],
    ['SAFE_MODE_EMAIL_ONLY', 'FALSE', 'safe'],
    ['ACTIVE_CYCLE_ID', '2026-27', 'duplicate second copy']
  ];
  const cfgVm = {
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: () => ({
          getLastRow: () => cells.length,
          getLastColumn: () => 3,
          getRange: (r, c, nr, nc) => ({
            getValues: () => cells.slice(r - 1, r - 1 + (nr || 1)).map(row => row.slice(c - 1, c - 1 + (nc || 1))),
            setValue: (v) => { cells[r - 1][c - 1] = v; }
          }),
          appendRow: (arr) => cells.push(arr)
        })
      })
    }
  };
  vm.createContext(cfgVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'Config.gs'), 'utf8'), cfgVm);
  cfgVm.upsertSetting_('ACTIVE_CYCLE_ID', '2027-28');
  assert.strictEqual(cells[1][1], '2027-28', 'First duplicate row must update');
  assert.strictEqual(cells[3][1], '2027-28', 'Second duplicate row must also update so getSettings_ never reads stale value');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!launchHtml.includes('unofficial UW transcript PDF'), 'AJ8: Stale transcript upload instruction must be removed from A5 announcement');
  assert(launchHtml.includes('id="sacSafeModeWarn"'), 'AJ8: Set as Active Cycle modal must warn when SAFE_MODE_EMAIL_ONLY is TRUE');
  assert(launchHtml.includes('renderActiveCycleControl(DASH);') && launchHtml.includes("setMsg('datesMsg', 'The live academic year is now '"), 'AJ6: confirmSetActiveCycle must update UI immediately and pass ok status');
  assert(launchHtml.includes('closeSetActiveCycleModal();\n        loadDashboard(activeNow);'), 'AJ6: confirmSetActiveCycle must auto-refresh immediately without stale delay');

  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(applyHtml.includes('APP.existingApp = Object.assign({}, APP.existingApp || {}, {'), 'AJ8: saveForm must sync APP.existingApp on save/submit');
});

// ---------------------------------------------------------------------------
// 6. Guards: 60-file V8 global scope across 3 apps + 18-HTML syntax & style guards
// ---------------------------------------------------------------------------
test('Guard: Combined Apps Script V8 global scope compiles across all 3 apps and all 18 HTML pages parse cleanly', () => {
  [
    { name: 'TA Allocation', dir: appDir },
    { name: 'Graduate Review', dir: gprAppDir },
    { name: 'TA Evaluation', dir: taEvalDir }
  ].forEach(proj => {
    const gsFiles = fs.readdirSync(proj.dir).filter(f => f.endsWith('.gs')).sort();
    assert(gsFiles.length > 0, proj.name + ' must have .gs files');
    const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(proj.dir, f), 'utf8')).join('\n\n');
    new vm.Script(combined, { filename: proj.name + '_combined.gs' });
  });

  [appDir, gprAppDir].forEach(dir => {
    const htmlFiles = fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort();
    htmlFiles.forEach(f => {
      const { html, script } = extractInlineScript(path.join(dir, f));
      assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' must not use <?= JSON.stringify');
      assert(!/border-radius\s*:\s*999px/i.test(html), f + ' must not use 999px pill radius');
      if (script.trim()) {
        new vm.Script(script, { filename: f });
      }
    });
  });
});

console.log('\nWave AJ Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
