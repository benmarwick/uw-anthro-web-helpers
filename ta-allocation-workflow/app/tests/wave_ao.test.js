#!/usr/bin/env node
'use strict';

/**
 * Wave AO Verification Suite:
 *   - AO1: StudentProfilePage puts Student Directory & GPA To-Do List links to the right of
 *          'Switch student...' inside #hdrSwitcherBox and removes '← Student Directory' from #hdrLinks
 *   - AO3 (AN2): SheetAdmin.gs provides classifyExistingAssignmentSlots_, cycle-scoped & locked
 *          runRankingForCycle_, previewRankingForCycle, runRankingForCycleFromLaunch (reading Policy 3.7
 *          from readAdvisingTabObjects_); LaunchPage.html A6 wires #subRunRanking preview & confirm flow
 *   - AO4: Every mismatch flag across StudentProfilePage, WorkbenchPage (Applications tab, Section 6,
 *          Section 7), and LaunchPage (A5 portal mismatch) renders specific details and resolution steps in data-tip
 *   - Guard: Combined V8 global scope compiles across all 60 .gs files and all 18 HTML pages pass syntax & visual guards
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

console.log('Running Wave AO Verification Suite...\n');

test('AO1: StudentProfilePage puts Student Directory & GPA To-Do List right of Switch student and removes <- Student Directory from button row', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(!html.includes('&larr; Student Directory'), 'Must remove <- Student Directory button from #hdrLinks row');
  const swStart = html.indexOf('function renderHeaderQuickSwitcher(p)');
  const swEnd = html.indexOf('function onQuickSwitchFocus()', swStart);
  const swBlock = html.slice(swStart, swEnd);
  assert(swBlock.includes('id="hdrQuickSwitchWrap"') && swBlock.includes('id="hdrStudentDirLink"') && swBlock.includes('id="hdrGpaTodosLink"'),
    'renderHeaderQuickSwitcher must render Student Directory and GPA To-Do List links to the right of Switch student');
  assert(swBlock.indexOf('id="hdrQuickSwitchWrap"') < swBlock.indexOf('id="hdrStudentDirLink"') &&
    swBlock.indexOf('id="hdrStudentDirLink"') < swBlock.indexOf('id="hdrGpaTodosLink"'),
    'Links must appear to the right of Switch student');
});

test('AO3 (AN2): classifyExistingAssignmentSlots_ protects sent/manual/noted slots and Launch A6 wires dry-run preview & locked run', () => {
  const sa = require(path.join(appDir, 'SheetAdmin.gs'));
  assert(typeof sa.classifyExistingAssignmentSlots_ === 'function', 'classifyExistingAssignmentSlots_ must be exported');
  assert(typeof sa.previewRankingForCycle === 'function', 'previewRankingForCycle must be exported');
  assert(typeof sa.runRankingForCycleFromLaunch === 'function', 'runRankingForCycleFromLaunch must be exported');

  const plan = sa.classifyExistingAssignmentSlots_(
    [
      { Quarter: 'AUT27', Course_Code: 'ANTH 201', Slot_Index: 1, Assignment_Status: 'PROPOSED', GPC_Notes: '', Offer_Sent_At: '', Assignment_Source: 'AUTO_RANK', _rowIndex: 2 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 202', Slot_Index: 1, Assignment_Status: 'PROPOSED', GPC_Notes: 'Keep this TA', Offer_Sent_At: '', Assignment_Source: 'AUTO_RANK', _rowIndex: 3 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 203', Slot_Index: 1, Assignment_Status: 'OFFER_SENT', GPC_Notes: '', Offer_Sent_At: '2027-04-01', Assignment_Source: 'AUTO_RANK', _rowIndex: 4 }
    ],
    [
      { Quarter: 'AUT27', Course_Code: 'ANTH 201', Slot_Index: 1 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 202', Slot_Index: 1 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 203', Slot_Index: 1 },
      { Quarter: 'AUT27', Course_Code: 'ANTH 204', Slot_Index: 1 }
    ]
  );

  assert.strictEqual(plan.totalExisting, 3);
  assert.strictEqual(plan.protectedCount, 2, 'Noted PROPOSED row and OFFER_SENT row must be protected');
  assert.strictEqual(plan.replaceableProposedCount, 1, 'Only clean un-sent PROPOSED row is replaceable');
  assert.strictEqual(plan.newSlotsKeepAll, 1, 'Without replace, only ANTH 204 is newly added');
  assert.strictEqual(plan.newSlotsIfReplace, 2, 'With replace, ANTH 201 and ANTH 204 are written while ANTH 202 & 203 stay protected');

  const saSrc = fs.readFileSync(path.join(appDir, 'SheetAdmin.gs'), 'utf8');
  assert(saSrc.includes('readAdvisingTabObjects_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS'), 'Ranking engine must read Policy 3.7 from Graduate Review advising spreadsheet');
  assert(saSrc.includes('LockService.getScriptLock()'), 'Live ranking run must acquire script lock');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('id="subRunRanking"') && launchHtml.includes('id="btnPreviewRanking"') && launchHtml.includes('id="btnConfirmRunRanking"'));
  assert(launchHtml.includes('.previewRankingForCycle(') && launchHtml.includes('.runRankingForCycleFromLaunch('));
  assert(launchHtml.includes('id="chkReplaceUnsentProposed"'));
});

test('AO4: All mismatch flags across Profile, Workbench, and Launch have detail + resolution tooltips', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('function buildSeniorityMismatchTip(m)'), 'WorkbenchPage must define buildSeniorityMismatchTip');
  assert(wbHtml.includes('function buildAppFundingMismatchTip(r)'), 'WorkbenchPage must define buildAppFundingMismatchTip');
  assert(wbHtml.includes('How to resolve:'), 'Workbench mismatch tooltips must explain how to resolve');
  assert(!wbHtml.includes('r.seniorityMismatch.inferred'), 'Workbench Applications tab must use mygradSeniority/reportedSeniority, not undefined inferred');

  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(profHtml.includes('const buildFundingStatusTip ='), 'StudentProfilePage must define buildFundingStatusTip');
  assert(profHtml.includes('To resolve:'), 'StudentProfilePage funding mismatch tooltip must explain how to resolve');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('const portalMismatchTip =') && launchHtml.includes('How to resolve:'),
    'LaunchPage A5 portal cycle mismatch tag must include detail and resolution tooltip');
});

test('AO-Guard: All 60 .gs files compile across 3 apps and all 18 HTML pages pass syntax & visual guards', () => {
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

console.log('\nWave AO Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
