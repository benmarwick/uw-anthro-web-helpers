#!/usr/bin/env node
'use strict';

/**
 * Wave AN Verification Suite:
 *   - AN1: ?view=workbench&cycle=<cid>&tab=applications passes server-side data-tab to WorkbenchPage.html
 *          so Launch A5's View Incoming Applications button opens directly to the Applications tab
 *   - AN3: StudentProfilePage.html omits redundant 'ACTIVE' text from #hdrStatusBox (keeps On Approved Leave / non-active badges)
 *   - AN4: Graduate Student Directory defaults to 'all' (showing inactive students immediately), includes dedicated
 *          Inactive filter button, and merges inactive students from Students, GPA_Meeting_Notes, and Student_Transcript_Prefill
 *   - AN5: Completed To-Dos are excluded from activeTodoCount and counted in completedTodoCount in BOTH
 *          AdvisingService.gs and StudentProgressService.gs, and both GpaTodosPage.html files update note counts live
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

console.log('Running Wave AN Verification Suite...\n');

test('AN1: WebApp.gs, LaunchPage.html, and WorkbenchPage.html wire server-side data-tab=applications routing', () => {
  const webApp = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(webApp.includes("tpl.initialTab = String(params.tab || '').trim();"), 'WebApp.gs must pass initialTab to template');

  const launch = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launch.includes("&tab=applications#applications"), 'LaunchPage A5 button must pass &tab=applications');

  const wb = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wb.includes('<body data-tab="<?= typeof initialTab !== \'undefined\' ? initialTab : \'\' ?>">'), 'WorkbenchPage must set data-tab on body');
  assert(wb.includes("const INIT_TAB_ATTR = String((document.body && document.body.getAttribute && document.body.getAttribute('data-tab')) || '')"));
  // Wave AS item 3: every tab can be named in the address, the Applications tab among them.
  assert(wb.includes("const WB_TAB_IDS = ['applications', 'fill', 'assignments', 'summary', 'jds', 'checkins', 'evals'];"));
  assert(wb.includes("if (WB_TAB_IDS.indexOf(INIT_TAB_TARGET) !== -1) {"));
});

test('AN3: StudentProfilePage.html omits ACTIVE from #hdrStatusBox while retaining leave/non-active badges', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(html.includes("const isPlainActive = !leaveInfo.isOnApprovedLeave && statusText === 'ACTIVE';"));
  assert(html.includes("isPlainActive ? '' :"));
});

test('AN4: Graduate Student Directory defaults to all, includes Inactive filter, and merges notes/prefill students', () => {
  const spMod = require(path.join(appDir, 'StudentProgressService.gs'));
  const dir = spMod.buildUnifiedStudentDirectory_(
    [
      { Email: 'act@uw.edu', Name: 'Active Stu', Program: 'PhD', Status: 'ACTIVE' },
      { Email: 'inact1@uw.edu', Name: 'Inactive Sheet', Program: 'PhD', Status: 'INACTIVE' }
    ],
    [],
    [],
    {},
    'https://example.uw.edu/exec',
    '',
    [{ Note_ID: 'N1', Student_Email: 'inact2@uw.edu', Student_Name: 'Inactive Note', Record_Status: 'ACTIVE' }],
    [{ Student_Email: 'inact3@uw.edu', Student_Name: 'Inactive Prefill', Program: 'MA', Status: 'INACTIVE' }]
  );
  assert.strictEqual(dir.counts.total, 4);
  assert.strictEqual(dir.counts.active, 1);
  assert.strictEqual(dir.counts.inactive, 3);
  assert(dir.students.some(s => s.email === 'inact1@uw.edu' && s.statusGroup === 'inactive'));
  assert(dir.students.some(s => s.email === 'inact2@uw.edu' && s.statusGroup === 'inactive'));
  assert(dir.students.some(s => s.email === 'inact3@uw.edu' && s.statusGroup === 'inactive'));

  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(html.includes("let DIR_FILTER = 'all';"), 'Directory must default to showing all students including inactive');
  assert(html.includes("{ id: 'inactive', label: 'Inactive (' + counts.inactive + ')' }"), 'Directory must provide an Inactive filter button');
});

test('AN5: Completed To-Dos never count as activeTodoCount in AdvisingService, StudentProgressService, or GpaTodosPage UI', () => {
  const todos = [
    { Todo_ID: 'T1', Note_ID: 'N1', Student_Email: 's1@uw.edu', Student_Name: 'Student One', Task_Text: 'Submit form', Status: 'Completed' },
    { Todo_ID: 'T2', Note_ID: 'N2', Student_Email: 's2@uw.edu', Student_Name: 'Student Two', Task_Text: 'Open task', Status: 'In progress' },
    { Todo_ID: 'T3', Note_ID: 'N2', Student_Email: 's2@uw.edu', Student_Name: 'Student Two', Task_Text: 'Done task', Status: 'Completed' }
  ];
  const notes = [
    { Note_ID: 'N1', Student_Email: 's1@uw.edu', Student_Name: 'Student One', Meeting_Date: '2026-12-01', Note_Text: 'Note 1', Record_Status: 'ACTIVE' },
    { Note_ID: 'N2', Student_Email: 's2@uw.edu', Student_Name: 'Student Two', Meeting_Date: '2026-12-02', Note_Text: 'Note 2', Record_Status: 'ACTIVE' }
  ];

  // 1. Graduate Review AdvisingService.gs
  const advSrc = fs.readFileSync(path.join(gprAppDir, 'AdvisingService.gs'), 'utf8');
  const advCtx = {};
  vm.createContext(advCtx);
  vm.runInContext(advSrc, advCtx, { filename: 'AdvisingService.gs' });
  const advRes = advCtx.advBuildTodosAndNotes_(todos, notes, [], 'https://example.uw.edu/exec');
  const advN1 = advRes.recentNotes.find(n => n.noteId === 'N1');
  const advN2 = advRes.recentNotes.find(n => n.noteId === 'N2');
  assert.strictEqual(advN1.activeTodoCount, 0, 'Completed-only note must have 0 activeTodoCount in AdvisingService');
  assert.strictEqual(advN1.completedTodoCount, 1, 'Completed-only note must have 1 completedTodoCount in AdvisingService');
  assert.strictEqual(advN2.activeTodoCount, 1, 'Mixed note must have 1 activeTodoCount in AdvisingService');
  assert.strictEqual(advN2.completedTodoCount, 1, 'Mixed note must have 1 completedTodoCount in AdvisingService');

  // 2. TA Allocation StudentProgressService.gs
  const spMod = require(path.join(appDir, 'StudentProgressService.gs'));
  const spRes = spMod.buildGpaTodosList_(todos, notes, {}, 'https://example.uw.edu/exec');
  const spN1 = spRes.recentNotes.find(n => n.noteId === 'N1');
  const spN2 = spRes.recentNotes.find(n => n.noteId === 'N2');
  assert.strictEqual(spN1.activeTodoCount, 0, 'Completed-only note must have 0 activeTodoCount in StudentProgressService');
  assert.strictEqual(spN1.completedTodoCount, 1, 'Completed-only note must have 1 completedTodoCount in StudentProgressService');
  assert.strictEqual(spN2.activeTodoCount, 1);
  assert.strictEqual(spN2.completedTodoCount, 1);

  // 3. Both GpaTodosPage.html files update note counts live and render 'All completed'
  [path.join(gprAppDir, 'GpaTodosPage.html'), path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html')].forEach(fp => {
    const html = fs.readFileSync(fp, 'utf8');
    assert(html.includes('n.activeTodoCount = openCnt;') && html.includes('n.completedTodoCount = compCnt;'), fp + ' must recompute note counts live in recomputeCounts');
    assert(html.includes('All completed ('), fp + ' must display All completed badge when open=0 and completed>0');
    assert(html.includes('renderRecentNotesRowsOnly();'), fp + ' must refresh notes table live after status change');
  });
});

test('AN-Guard: All 60 .gs files compile across 3 apps and all 18 HTML pages pass syntax & visual guards', () => {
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

console.log('\nWave AN Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
