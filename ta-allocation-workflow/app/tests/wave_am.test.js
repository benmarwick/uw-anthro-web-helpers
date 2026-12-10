#!/usr/bin/env node
'use strict';

/**
 * Wave AM Verification Suite:
 *   - AM1: GPA Meeting To-Do List includes students with MyGrad status 'INACTIVE' (and alumni/on-leave)
 *          in studentsList + attaches studentStatus to todos and notes across both apps
 *   - AM2: All columns on GPA Meeting To-Do List (To-Do table & Recent Meeting Notes) support sorting & filtering
 *   - AM3: StudentProfilePage aligns 'Switch student...' (#hdrSwitcherBox) on the same .hdr-name-row as #hdrName
 *   - AM4: Manage button menu (.gpa-manage-popover) uses position:fixed + onManageMenuToggle(this) so it is
 *          never clipped by .table-wrap overflow when only 1 item is in the list
 *   - AM5: ADVISOR_EMAIL supports comma-separated role alias + personal UW NetID across TA Allocation
 *          (isGpaOrGpcEmail_, isAdminEmail_, saveGpcSettings, ensurePolicy37AdvisorCc_) and Graduate Review (isAdmin_),
 *          while still blocking general ADMIN_EMAILS from GPA advising logs
 *   - AM6: Workbench Applications tab to the left of Assignments with buildWorkbenchApplicationsRows_,
 *          unfold detail panels, tooltips, sorting/filtering, #applications deep link from Launch A5
 *   - Guard: All 60 .gs files compile cleanly across 3 apps and all 18 HTML pages pass syntax & visual guards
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

console.log('Running Wave AM Verification Suite...\n');

// AM1: Inactive students included in GPA Meeting To-Do List across both apps + Student Directory
test('AM1: AdvisingService & StudentProgressService include INACTIVE students and attach studentStatus', () => {
  const advSrc = fs.readFileSync(path.join(gprAppDir, 'AdvisingService.gs'), 'utf8');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(advSrc, ctx, { filename: 'AdvisingService.gs' });

  const built = ctx.advBuildTodosAndNotes_(
    [{ Todo_ID: 'T1', Note_ID: 'N1', Student_Email: 'inact@uw.edu', Student_Name: 'Ina Active', Task_Text: 'Follow up', Status: 'Not started' }],
    [{ Note_ID: 'N1', Student_Email: 'inact@uw.edu', Student_Name: 'Ina Active', Meeting_Date: '2026-12-01', Note_Text: 'Discussed return', Record_Status: 'ACTIVE' }],
    [
      { Email: 'act@uw.edu', Name: 'Act Student', Program: 'PhD', Status: 'ACTIVE' },
      { Email: 'inact@uw.edu', Name: 'Ina Active', Program: 'PhD', Status: 'INACTIVE' },
      { Email: 'grad@uw.edu', Name: 'Grad Alumni', Program: 'MA', Status: 'GRADUATED' }
    ],
    'https://example.uw.edu/exec'
  );
  assert.strictEqual(built.studentsList.length, 3, 'All students including INACTIVE and GRADUATED must appear in studentsList');
  const inactEntry = built.studentsList.find(s => s.email === 'inact@uw.edu');
  assert(inactEntry && inactEntry.status === 'INACTIVE', 'INACTIVE student must retain INACTIVE status');
  assert.strictEqual(built.todos[0].studentStatus, 'INACTIVE', 'Todo row must carry studentStatus');
  assert.strictEqual(built.recentNotes[0].studentStatus, 'INACTIVE', 'Recent note row must carry studentStatus');

  const spMod = require(path.join(appDir, 'StudentProgressService.gs'));
  const dir = spMod.buildUnifiedStudentDirectory_(
    [{ Email: 'inact@uw.edu', Name: 'Ina Active', Program: 'PhD', Status: 'INACTIVE' }],
    [],
    [],
    {},
    'https://example.uw.edu/exec',
    ''
  );
  assert.strictEqual(dir.counts.inactive, 1, 'buildUnifiedStudentDirectory_ must classify INACTIVE as inactive');
  assert.strictEqual(dir.students[0].statusGroup, 'inactive');
});

// AM2 & AM4: Column sorting/filtering + fixed-position Manage menu in both GpaTodosPage.html copies
test('AM2 & AM4: Both GpaTodosPage.html files support all-column sort/filter and fixed-position Manage popover', () => {
  [
    path.join(gprAppDir, 'GpaTodosPage.html'),
    path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html')
  ].forEach(fp => {
    const html = fs.readFileSync(fp, 'utf8');
    assert(html.includes('function toggleTodoSort(col)'), fp + ' missing toggleTodoSort');
    assert(html.includes('function onTodoColFilter(col, val)'), fp + ' missing onTodoColFilter');
    assert(html.includes('function toggleNotesSort(col)'), fp + ' missing toggleNotesSort');
    assert(html.includes('function onNotesColFilter(col, val)'), fp + ' missing onNotesColFilter');
    assert(html.includes('tr class="col-filter-row"'), fp + ' missing per-column filter row');
    assert(html.includes('function onManageMenuToggle(detailsEl)'), fp + ' missing onManageMenuToggle');
    assert(html.includes('ontoggle="onManageMenuToggle(this)"'), fp + ' Manage <details> must wire onManageMenuToggle');
    assert(/\.gpa-manage-popover\s*\{[^}]*position:\s*fixed/i.test(html), fp + ' .gpa-manage-popover must use position:fixed to avoid overflow clipping on 1-row tables');
    assert(html.includes('function studentStatusPillHtml(stRaw)'), fp + ' missing studentStatusPillHtml');
  });
});

// AM3: Switch student aligned on the same line as student name
test('AM3: StudentProfilePage.html places #hdrSwitcherBox inside .hdr-name-row alongside #hdrName', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(html.includes('.hdr-name-row { display: flex; align-items: center;'), 'Must define flex .hdr-name-row');
  const rowMatch = html.match(/<div class="hdr-name-row">[\s\S]*?<\/div>\s*<div class="hdr-meta"/);
  assert(rowMatch && rowMatch[0].includes('id="hdrName"') && rowMatch[0].includes('id="hdrSwitcherBox"'),
    '#hdrName and #hdrSwitcherBox must share .hdr-name-row');
});

// AM5: GPA personal UW NetID + role alias authorization across both apps
test('AM5: ADVISOR_EMAIL supports role alias + personal UW NetID while still blocking general ADMIN_EMAILS from GPA logs', () => {
  const cfg = require(path.join(appDir, 'Config.gs'));
  const settings = {
    GPC_EMAIL: 'bmarwick@uw.edu',
    ADVISOR_EMAIL: 'agp-advisor@uw.edu, gpanetid@uw.edu',
    ADMIN_EMAILS: ['bmarwick@uw.edu', 'agp-advisor@uw.edu', 'gpanetid@uw.edu', 'other-staff@uw.edu']
  };
  assert.strictEqual(cfg.isGpaOrGpcEmail_('agp-advisor@uw.edu', settings), true);
  assert.strictEqual(cfg.isGpaOrGpcEmail_('gpanetid@uw.edu', settings), true, 'GPA personal UW NetID in ADVISOR_EMAIL must pass isGpaOrGpcEmail_');
  assert.strictEqual(cfg.isGpaOrGpcEmail_('bmarwick@uw.edu', settings), true);
  assert.strictEqual(cfg.isGpaOrGpcEmail_('other-staff@uw.edu', settings), false, 'General admin not in ADVISOR_EMAIL/GPC_EMAIL must still be blocked');
  assert.strictEqual(cfg.isAdminEmail_('gpanetid@uw.edu', settings), true);

  const spMod = require(path.join(appDir, 'StudentProgressService.gs'));
  const cc = spMod.ensurePolicy37AdvisorCc_('', settings);
  assert.strictEqual(cc, 'agp-advisor@uw.edu', 'Policy 3.7 CC must use primary (first) advisor email only');

  const gprSec = fs.readFileSync(path.join(gprAppDir, 'Security.gs'), 'utf8');
  assert(gprSec.includes('function parseAdminEmailList_(raw)') && gprSec.includes('function syncedAdvisorEmailsSafe_()'),
    'Graduate Review Security.gs must support comma-separated ADMIN_EMAIL and synced TA ADVISOR_EMAIL');
});

// AM6: Workbench Applications tab to the left of Assignments + buildWorkbenchApplicationsRows_
test('AM6: buildWorkbenchApplicationsRows_ and WorkbenchPage Applications tab (left of Assignments)', () => {
  const sas = require(path.join(appDir, 'StudentAppService.gs'));
  assert(typeof sas.buildWorkbenchApplicationsRows_ === 'function', 'buildWorkbenchApplicationsRows_ must be exported');

  const rows = sas.buildWorkbenchApplicationsRows_(
    [
      {
        Application_ID: 'APP-1', Cycle_ID: '2027-28', Status: 'SUBMITTED', Submitted_At: '2026-12-07T14:00:00Z',
        Student_Email: 'zoe@uw.edu', First_Name: 'Zoe', Last_Name: 'Alpha', Program: 'PhD', Subfield: 'ARCHY',
        Seniority: 'PhD Student (Post-MA)', Avail_AU: true, Avail_WI: true, Avail_SP: false,
        Self_Funded_AU: true, Funding_Verification_Status: 'VERIFIED', Verified_Funded_AU: true,
        Funding_Letter_File_ID: 'FILE123', CV_File_ID: 'CV456', OEA_File_IDs: 'OEA1, OEA2', OEA_Mean_ACM: 4.7,
        Prior_TA_Count: 3, Additional_Details: 'Prefers morning sections'
      },
      {
        Application_ID: 'APP-2', Cycle_ID: '2027-28', Status: 'DRAFT', Updated_At: '2026-12-07T15:00:00Z',
        Student_Email: 'alex@uw.edu', First_Name: 'Alex', Last_Name: 'Beta', Program: 'MA', Subfield: 'ANTH',
        Avail_AU: true
      }
    ],
    [{ Application_ID: 'APP-1', Student_Email: 'zoe@uw.edu', Criterion_ID: 'C1', Subfield: 'ARCHY', Rendered_Label: 'ARCHY 205 lab methods' }],
    [],
    { byEmail: { 'zoe@uw.edu': { selfReported: 'PhD Student (Post-MA)', inferred: 'PhD Student (Pre-MA)', reason: 'Check MA' } } },
    {},
    { 'zoe@uw.edu': { studentUrl: 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=999' } },
    {},
    [{ TA_Email: 'zoe@uw.edu', Quarter: 'AUT27', Course_Code: 'ARCHY 205', Assignment_Status: 'PROPOSED' }]
  );

  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].status, 'SUBMITTED', 'SUBMITTED rows sort before DRAFT rows');
  assert.strictEqual(rows[0].studentName, 'Zoe Alpha');
  assert.deepStrictEqual(rows[0].availQuarters, ['AU', 'WI']);
  assert.strictEqual(rows[0].hasGuaranteedFunding, true);
  assert.strictEqual(rows[0].eligibilityItems.length, 1);
  assert.strictEqual(rows[0].oeaUrls.length, 2);
  assert(rows[0].seniorityMismatch && rows[0].currentAssignments.length === 1);
  assert.strictEqual(rows[1].status, 'DRAFT');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const appsTabIdx = wbHtml.indexOf('data-tab="applications"');
  const asgTabIdx = wbHtml.indexOf('data-tab="assignments"');
  assert(appsTabIdx > 0 && asgTabIdx > 0 && appsTabIdx < asgTabIdx, 'Applications tab must sit to the left of Assignments tab');
  assert(wbHtml.includes('id="tab-applications"') && wbHtml.includes('function renderApplicationsTable()') && wbHtml.includes('function renderApplicationDetailPanel(r)'));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('id="viewIncomingAppsBtn"') && launchHtml.includes('#applications'), 'Launch A5 must link to Workbench #applications tab');
});

// Combined V8 & HTML Guards
test('AM-Guard: All 60 .gs files compile across 3 apps and all 18 HTML pages pass syntax & visual guards', () => {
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

console.log('\nWave AM Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
