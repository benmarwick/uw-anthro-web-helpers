#!/usr/bin/env node
'use strict';

/**
 * Wave AK Verification Suite (AK1 — 3-part Seniority Improvement):
 *   1. Tightened inferSeniorityFromRoster_() requires Anthropology Master's per degree entry
 *      (rejects Marine Affairs, MPH, Museology-only, and BA Anthropology + MPH combos)
 *   2. Step 1 helper note (#seniorityPrefillNote) on StudentApplyPage.html
 *   3. buildSeniorityMismatchAudit_() + Workbench Section 6 & Section 7 GPC mismatch flags
 *   4. 60-file 3-app V8 global scope compile + 18-HTML syntax & visual guards
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const appDir = path.resolve(__dirname, '..');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow', 'app');
const taEvalDir = path.join(repoRoot, 'ta-evaluation-workflow');

const stu = require(path.join(appDir, 'StudentAppService.gs'));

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

console.log('Running Wave AK Verification Suite...\n');

test('AK1-1: inferSeniorityFromRoster_ requires Anthropology Master per degree entry and rejects non-Anthro Master degrees', () => {
  assert.strictEqual(stu.inferSeniorityFromRoster_({ Candidacy_Date: '3/6/2026 1:00 PM' }), 'PhD Candidate');
  assert.strictEqual(stu.inferSeniorityFromRoster_({ UW_Degrees: 'Autumn, 2025 - MASTER OF ARTS (ANTHROPOLOGY: BIOLOGICAL)' }), 'Obtained UW MA');
  assert.strictEqual(stu.inferSeniorityFromRoster_({ UW_Degrees: 'MA Anthropology 2025' }), 'Obtained UW MA');
  assert.strictEqual(
    stu.inferSeniorityFromRoster_({ UW_Degrees: 'Summer, 2010 - MASTER OF ARTS (MUSEOLOGY) ; Winter, 2025 - MASTER OF ARTS (ANTHROPOLOGY: ARCHAEOLOGY)' }),
    'Obtained UW MA'
  );
  // Real roster non-Anthro Master's degrees must NOT be promoted to Priority 2
  assert.strictEqual(stu.inferSeniorityFromRoster_({ UW_Degrees: 'Summer, 2024 - MASTER OF MARINE AFFAIRS' }), 'Pre-comprehensive');
  assert.strictEqual(stu.inferSeniorityFromRoster_({ UW_Degrees: 'Autumn, 2011 - MASTER OF PUBLIC HEALTH (HEALTH SERVICES)' }), 'Pre-comprehensive');
  assert.strictEqual(stu.inferSeniorityFromRoster_({ UW_Degrees: 'Summer, 2010 - MASTER OF ARTS (MUSEOLOGY)' }), 'Pre-comprehensive');
  // BA in Anthropology + MPH in Global Health must NOT cross-match across semicolons
  assert.strictEqual(
    stu.inferSeniorityFromRoster_({
      UW_Degrees: 'Spring, 2017 - BACHELOR OF ARTS (ANTHROPOLOGY: MEDICAL ANTH & GLOBAL HLTH) ; Spring, 2023 - MASTER OF PUBLIC HEALTH (GLOBAL HEALTH)'
    }),
    'Pre-comprehensive'
  );
  assert.strictEqual(stu.inferSeniorityFromRoster_({}), 'Pre-comprehensive');
});

test('AK1-2: buildSeniorityMismatchAudit_ flags self-reported vs MyGrad discrepancies and skips matching or non-roster applicants', () => {
  const gradStudents = [
    { Email: 'match@uw.edu', Name: 'Match,Alice', Candidacy_Date: '5/6/2026 9:00 AM', UW_Degrees: 'Autumn, 2025 - MASTER OF ARTS (ANTHROPOLOGY: SOCIOCULTURAL)', ANTH800_Credits: 10 },
    { Email: 'externalma@uw.edu', Name: 'Velez,Yarinid', Candidacy_Date: '', UW_Degrees: '', ANTH800_Credits: 39 },
    { Email: 'marine@uw.edu', Name: 'Buck,Michael', Candidacy_Date: '', UW_Degrees: 'Summer, 2024 - MASTER OF MARINE AFFAIRS', ANTH800_Credits: 0 },
    { Email: 'cand@uw.edu', Name: 'Chen,Tess', Candidacy_Date: '2/4/2025 10:00 AM', UW_Degrees: 'Autumn, 2023 - MASTER OF ARTS (ANTHROPOLOGY: SOCIOCULTURAL)', ANTH800_Credits: 10 }
  ];
  const applications = [
    { Application_ID: 'APP-1', Student_Email: 'match@uw.edu', First_Name: 'Alice', Last_Name: 'Match', Program: 'Sociocultural PhD', Seniority: 'PhD Candidate' },
    { Application_ID: 'APP-2', Student_Email: 'externalma@uw.edu', First_Name: 'Yarinid', Last_Name: 'Velez', Program: 'Sociocultural PhD', Seniority: 'Obtained UW MA' },
    { Application_ID: 'APP-3', Student_Email: 'marine@uw.edu', First_Name: 'Michael', Last_Name: 'Buck', Program: 'Sociocultural PhD', Seniority: 'Pre-comprehensive' },
    { Application_ID: 'APP-4', Student_Email: 'cand@uw.edu', First_Name: 'Tess', Last_Name: 'Chen', Program: 'Sociocultural PhD', Seniority: 'Obtained UW MA' },
    { Application_ID: 'APP-5', Student_Email: 'otherdept@uw.edu', First_Name: 'Other', Last_Name: 'Dept', Program: 'Other UW Graduate Program', Seniority: 'PhD Candidate' }
  ];

  const audit = stu.buildSeniorityMismatchAudit_(applications, gradStudents);
  assert.strictEqual(audit.count, 2, 'Should flag externalma@uw.edu and cand@uw.edu only');
  assert(audit.byEmail['externalma@uw.edu'], 'Must flag student claiming Obtained UW MA when MyGrad has blank UW_Degrees');
  assert.strictEqual(audit.byEmail['externalma@uw.edu'].reportedSeniority, 'Obtained UW MA');
  assert.strictEqual(audit.byEmail['externalma@uw.edu'].mygradSeniority, 'Pre-comprehensive');
  assert(audit.byEmail['externalma@uw.edu'].evidence.includes('39 ANTH 800 credits'));

  assert(audit.byEmail['cand@uw.edu'], 'Must flag student claiming Obtained UW MA when MyGrad shows Candidacy_Date');
  assert.strictEqual(audit.byEmail['cand@uw.edu'].mygradSeniority, 'PhD Candidate');
  assert.strictEqual(audit.byEmail['match@uw.edu'], undefined, 'Matching seniority must not be flagged');
  assert.strictEqual(audit.byEmail['marine@uw.edu'], undefined, 'Marine Affairs student accurately reporting Pre-comprehensive must not be flagged');
  assert.strictEqual(audit.byEmail['otherdept@uw.edu'], undefined, 'Non-roster applicant must not be flagged');
});

test('AK1-3: StudentApplyPage.html renders #seniorityPrefillNote and WorkbenchPage.html surfaces Section 6 & 7 mismatch flags', () => {
  const applyHtml = fs.readFileSync(path.join(appDir, 'StudentApplyPage.html'), 'utf8');
  assert(applyHtml.includes('id="seniorityPrefillNote"'), 'Step 1 must contain #seniorityPrefillNote');
  assert(applyHtml.includes('function renderSeniorityPrefillNote(d)'), 'StudentApplyPage must define renderSeniorityPrefillNote');
  assert(applyHtml.includes('Pre-filled from MyGrad'), 'Helper note must explain MyGrad pre-fill');
  assert(applyHtml.includes('external MA'), 'Helper note must mention external MA / comps / RCP / general exam');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('id="sumSeniorityAuditBox"'), 'Workbench Section 6 must render Seniority Check vs. MyGrad');
  assert(wbHtml.includes('value="SENIORITY_MISMATCH"'), 'Workbench Applicant Directory must include Seniority Mismatch filter');
  assert(wbHtml.includes('Check seniority (MyGrad:'), 'Applicant Directory row must display amber Check seniority micro-tag');

  const stuGs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuGs.includes('const seniorityAudit = buildSeniorityMismatchAudit_(applications, gradStudentsRows);'));
  assert(stuGs.includes('seniorityAudit: seniorityAudit,'));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes("openTaskPanel('prepareCycle', 'subMyGrad')"), 'LaunchPage must support ?section=mygrad-sync#subMyGrad deep link');
  assert(launchHtml.includes("spSec === 'mygrad-sync'") && launchHtml.includes("bodySec === 'mygrad-sync'"), 'LaunchPage must read mygrad-sync from query or data-section');
});

test('AK-Guard: All 60 .gs files compile across 3 apps and all 18 HTML pages pass syntax & visual guards', () => {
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

console.log('\nWave AK Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
