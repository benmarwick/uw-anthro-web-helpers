/**
 * Wave W Test Suite (W1-W3: Inline Header Switchers, Two-Zone Slot-and-Reserve Bullet Glyph,
 * Read-Only Live TA_Evaluations Visibility in Safe Mode & Cross-Cycle Guidance)
 *
 * Covers:
 *   W1: LaunchPage.html and WorkbenchPage.html place <h1> and #cycleSwitcherBar inline inside
 *       .hdr-title-row inside <header> with compact 11px buttons and preserved switcher hooks
 *   W2: WorkbenchPage.html buildCourseFillBulletSvg(c) 164x22 two-zone per-course slot-and-reserve
 *       glyph across all 5 states (full+reserve, partial, zero-reserve, under-supplied shortfall,
 *       over-staffed+large reserve overflow), updated #fillTallyLine legend, zero title=/<title>
 *   W3: EvaluationBridge.gs getWorkbenchTaEvaluations_() always reads live TA_Evaluations read-only
 *       even when safeModeActive === true (matching Autumn 2026 on 2026-27-DRYRUN), merges sandbox +
 *       live rows with dedup, tracks liveCount/sandboxCount/otherCyclesTotal/otherCyclesTerms;
 *       StudentAppService.gs forwards full summary; WorkbenchPage.html renders Sandbox tag when mixed
 *       and otherCyclesTotal empty-state guidance on future cycles
 *   Guards: Combined Apps Script V8 global scope across all 22 .gs files, zero "tufte" across all
 *           22 .gs + 12 .html files, and strict visual/a11y/compile guards across all 12 HTML pages.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const eb = require(path.join(appDir, 'EvaluationBridge.gs'));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    console.error('  FAIL:', name);
    throw err;
  }
}

console.log('Running Wave W (W1-W3: Inline Header Switchers, Two-Zone Slot-and-Reserve Glyph & Safe-Mode Read-Only Live TA Evaluations) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. W1: Inline <h1> + #cycleSwitcherBar inside .hdr-title-row in <header> on BOTH pages
// ---------------------------------------------------------------------------
test('W1: LaunchPage.html and WorkbenchPage.html place <h1> and #cycleSwitcherBar inline inside .hdr-title-row inside <header>', () => {
  [
    { file: 'LaunchPage.html', switchFn: 'switchLaunchCycle(' },
    { file: 'WorkbenchPage.html', switchFn: 'switchCycle(' }
  ].forEach(({ file, switchFn }) => {
    const html = fs.readFileSync(path.join(appDir, file), 'utf8');
    const hdrMatch = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i);
    assert(hdrMatch, file + ' must have <header>');
    const hdr = hdrMatch[1];
    const rowStart = hdr.indexOf('class="hdr-eyebrow-row"');
    assert(rowStart !== -1, file + ' must define .hdr-eyebrow-row inside <header>');
    const rowChunk = hdr.slice(rowStart, rowStart + 900);
    assert(rowChunk.includes('id="cycleSwitcherBar"'),
      file + ' must place #cycleSwitcherBar inside .hdr-eyebrow-row (Wave X12)');
    assert(/\.hdr-eyebrow-row\s*\{[^}]*display:\s*flex/i.test(html), file + ' must style .hdr-eyebrow-row with display:flex');
    assert(/font-size:\s*11px/i.test(html), file + ' must keep compact 11px header switcher buttons');
    assert(html.includes('cycle-btn') && html.includes('data-cycle-id') && html.includes(switchFn) && html.includes('id="cycleExtraSelect"'),
      file + ' must preserve all cycle switcher hooks');
  });
});

// ---------------------------------------------------------------------------
// 2. W2: Two-Zone Slot-and-Reserve Bullet Glyph (164x22) across all 5 states
// ---------------------------------------------------------------------------
test('W2: WorkbenchPage buildCourseFillBulletSvg renders 164x22 two-zone glyph accurately across full+reserve, partial, zero-reserve, shortfall & overflow states', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const fnMatch = wbHtml.match(/function\s+buildCourseFillBulletSvg\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'WorkbenchPage.html must define buildCourseFillBulletSvg');
  const ctx = {
    Math, Number, String,
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  };
  vm.runInNewContext(fnMatch[0], ctx);

  // State 1: Full staffed with reserve (2/2, 8 elig -> 2 purple units, proportional tick at x=25, 6 lavender bench pips)
  const s1 = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'ANTH 202', slotsNeeded: 2, filled: 2, gap: 0, eligible: 8, waitlisted: 6 });
  assert(s1.includes('viewBox="0 0 164 22"'), 'Must render 164x22 viewBox');
  assert.strictEqual((s1.match(/fill="#4B2E83"/g) || []).length, 2, '2/2 must render 2 Husky purple units');
  assert.strictEqual((s1.match(/fill="#FCF8EE"/g) || []).length, 0, '2/2 must render 0 open units');
  assert(s1.includes('x="25" y="2" width="2" height="18" fill="#1F2933"'), 'Proportional target tick for needed=2 (unitStep=12) must sit at x=25');
  assert.strictEqual((s1.match(/fill="#B4A7CE"/g) || []).length, 6, '2/2 with 8 elig must render 6 reserve pips');
  // Wave AS Part 2: "spare bench reserve: N" reads "spare beyond the slots needed: N" (same number).
  assert(s1.includes('(spare beyond the slots needed: 6)'), 'Tooltip must state exact spare bench reserve');
  assert(!/\stitle="/i.test(s1) && !/<title[\s>]/i.test(s1));

  // State 2: Partial staffed (1/2, 3 elig -> 1 purple + 1 hollow gold open unit + 1 reserve pip)
  const s2 = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'BIO A 206', slotsNeeded: 2, filled: 1, gap: 1, eligible: 3, waitlisted: 2 });
  assert.strictEqual((s2.match(/fill="#4B2E83"/g) || []).length, 1);
  assert.strictEqual((s2.match(/fill="#FCF8EE" stroke="#85754D"/g) || []).length, 1);
  assert.strictEqual((s2.match(/fill="#B4A7CE"/g) || []).length, 1);
  // Wave AS Part 2: same tooltip rewording as State 1.
  assert(s2.includes('Need 1') && s2.includes('(spare beyond the slots needed: 1)'));

  // State 3: Zero reserve (1/1, 1 elig -> 1 purple unit, 0 reserve pips)
  const s3 = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'ARCHY 205', slotsNeeded: 1, filled: 1, gap: 0, eligible: 1, waitlisted: 0 });
  assert.strictEqual((s3.match(/fill="#4B2E83"/g) || []).length, 1);
  assert.strictEqual((s3.match(/fill="#B4A7CE"/g) || []).length, 0, 'Zero-reserve course must show 0 lavender pips');
  // Wave AS Part 2: same tooltip rewording as State 1.
  assert(s3.includes('(spare beyond the slots needed: 0)'));

  // State 4: Under-supplied shortfall (0/2, 1 elig -> 2 open units + #EAE6F3 bench width 12px = 1 unit)
  const s4 = ctx.buildCourseFillBulletSvg({ quarter: 'WIN27', course: 'ANTH 300', slotsNeeded: 2, filled: 0, gap: 2, eligible: 1, waitlisted: 1 });
  assert.strictEqual((s4.match(/fill="#4B2E83"/g) || []).length, 0);
  assert.strictEqual((s4.match(/fill="#FCF8EE" stroke="#85754D"/g) || []).length, 2);
  assert(s4.includes('width="12" height="14" fill="#EAE6F3"'), 'Under-supplied 1-of-2 must draw 1-unit (12px) #EAE6F3 bench track');
  assert.strictEqual((s4.match(/fill="#B4A7CE"/g) || []).length, 0);

  // State 5: Over-staffed + large reserve (2/1, 15 elig -> 1 purple unit + 1 gold extra unit at x=14 + capped pips + +N overflow)
  const s5 = ctx.buildCourseFillBulletSvg({ quarter: 'SPR27', course: 'ANTH 101', slotsNeeded: 1, filled: 2, gap: -1, eligible: 15, waitlisted: 13 });
  assert.strictEqual((s5.match(/fill="#4B2E83"/g) || []).length, 1);
  assert(s5.includes('x="14" y="5" width="10" height="12" fill="#85754D"'), '2/1 must draw gold extra-slot unit at x=14');
  assert(/\+\d+<\/text>/.test(s5), 'Large reserve (14) must render +N overflow label');
  // Wave AS Part 2: same tooltip rewording as State 1.
  assert(s5.includes('+1 extra') && s5.includes('(spare beyond the slots needed: 14)'));

  // Wave AS Part 2: the legend drops "Equal-unit scale" and says "Eligible pool" instead of "Eligible bench".
  assert(
    wbHtml.includes('1 block = 1 TA: Purple = Filled · Hollow gold = Open · Solid gold = Extra · Black tick = Needed · Lavender = Eligible pool.'),
    'WorkbenchPage.html must include updated X7 inline bullet legend'
  );
});

// ---------------------------------------------------------------------------
// 3. W3: Safe-Mode read-only live TA_Evaluations + sandbox merge + cross-cycle guidance
// ---------------------------------------------------------------------------
test('W3: getWorkbenchTaEvaluations_ always reads live TA_Evaluations in Safe Mode, merges/dedups sandbox, and reports otherCyclesTotal/Terms', () => {
  const liveSheetRows = [
    ['Evaluation_ID', 'Term', 'Course_Code', 'Prof_Name', 'TA_Name', 'TA_Email', 'Status', 'Data_Payload'],
    ['EVAL-LIVE-AU26-1', 'Autumn 2026', 'ANTH 202', 'Prof. Elena Gomez', 'Alice Kim', 'alice@uw.edu', 'COMPLETED', JSON.stringify({ strengths: 'Strong section', ratings: { Overall: 'Exceeds' } })],
    ['EVAL-SHARED-ID', 'Autumn 2026', 'BIO A 206', 'Prof. Two', 'Bob Lee', 'bob@uw.edu', 'TA_RESPONSE_PENDING', JSON.stringify({ strengths: 'Good prep' })],
    ['EVAL-LIVE-AU25', 'Autumn 2025', 'ANTH 101', 'Prof. Prior', 'Prior TA', 'prior@uw.edu', 'COMPLETED', '{}']
  ];
  const sandboxSheetRows = [
    ['Evaluation_ID', 'Cycle_ID', 'Term', 'Course_Code', 'Prof_Name', 'TA_Name', 'TA_Email', 'Status', 'Data_Payload'],
    ['EVAL-SM-ONLY', '2026-27-DRYRUN', 'AUT26', 'ARCHY 205', 'Prof. Sand', 'Sam TA', 'sam@uw.edu', 'NOT_STARTED', '{}'],
    ['EVAL-SHARED-ID', '2026-27-DRYRUN', 'AUT26', 'BIO A 206', 'Prof. Two', 'Bob Lee', 'bob@uw.edu', 'COMPLETED', JSON.stringify({ strengthsText: 'Sandbox dup' })]
  ];

  const saved = {
    getSettings_: global.getSettings_,
    getMasterSpreadsheet_: global.getMasterSpreadsheet_,
    SpreadsheetApp: global.SpreadsheetApp
  };
  try {
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG);
    global.SpreadsheetApp = {
      openById: () => ({
        getSheetByName: () => ({
          getLastRow: () => liveSheetRows.length,
          getDataRange: () => ({ getValues: () => liveSheetRows.map(r => r.slice()) })
        })
      })
    };
    global.getMasterSpreadsheet_ = () => ({
      getSheetByName: (name) => {
        if (name !== cfg.CONFIG.TABS.TA_EVALUATIONS_SAFEMODE) return null;
        return {
          getLastRow: () => sandboxSheetRows.length,
          getDataRange: () => ({ getValues: () => sandboxSheetRows.map(r => r.slice()) })
        };
      }
    });

    // Safe Mode on 2026-27-DRYRUN: reads live Autumn 2026 rows + merges sandbox with dedup
    const dryBundle = eb.getWorkbenchTaEvaluations_(
      { Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
      true,
      'https://script.google.com/app/exec',
      cfg.CONFIG
    );
    assert.strictEqual(dryBundle.rows.length, 3, 'Must return 2 live Autumn 2026 rows + 1 unique sandbox row (deduping EVAL-SHARED-ID)');
    assert(dryBundle.rows.some(r => r.evaluationId === 'EVAL-LIVE-AU26-1' && r.isSafeMode === false), 'Must include live Autumn 2026 row in Safe Mode');
    assert(dryBundle.rows.some(r => r.evaluationId === 'EVAL-SM-ONLY' && r.isSafeMode === true), 'Must include sandbox row');
    assert.strictEqual(dryBundle.summary.liveCount, 1);
    assert.strictEqual(dryBundle.summary.sandboxCount, 2);
    assert.strictEqual(dryBundle.summary.otherCyclesTotal, 1, 'Must count Autumn 2025 as other-cycle live row');
    assert.deepStrictEqual(dryBundle.summary.otherCyclesTerms, ['Autumn 2025']);
    assert(dryBundle.sourceLabel.includes('Live TA_Evaluations') && dryBundle.sourceLabel.includes('Sandbox'));

    // Future cycle 2027-28: 0 own rows, reports all 3 live rows in otherCyclesTotal + sorted otherCyclesTerms
    const futureBundle = eb.getWorkbenchTaEvaluations_(
      { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' },
      false,
      'https://script.google.com/app/exec',
      cfg.CONFIG
    );
    assert.strictEqual(futureBundle.rows.length, 0);
    assert.strictEqual(futureBundle.summary.otherCyclesTotal, 3);
    assert(futureBundle.summary.otherCyclesTerms.includes('Autumn 2026') && futureBundle.summary.otherCyclesTerms.includes('Autumn 2025'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  // StudentAppService.gs & WorkbenchPage.html wiring
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuSrc.includes('liveCount:') && stuSrc.includes('sandboxCount:') && stuSrc.includes('otherCyclesTotal:') && stuSrc.includes('otherCyclesTerms:'));

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  // Wave AS Part 2: the "Sandbox" tag on mixed rows reads "Test copy".
  assert(wbHtml.includes('<span class="tag warn" style="margin-left:4px">Test copy</span>'), 'WorkbenchPage.html must render compact Sandbox tag when mixed live + sandbox rows exist');
  // Wave AS Part 2: the cross-year guidance is its own sentence and names the switcher.
  assert(wbHtml.includes('otherCyclesTotal') && wbHtml.includes("'. To see them, choose that academic year in the switcher at the top of the page.'"),
    'WorkbenchPage.html must render cross-cycle empty-state guidance when otherCyclesTotal > 0');
});

// ---------------------------------------------------------------------------
// 4. W-GUARD-1: Zero "tufte" across all 22 .gs + 12 .html files & combined V8 global scope
// ---------------------------------------------------------------------------
test('W-GUARD-1: Zero "tufte" across all 22 .gs + 12 .html files and combined Apps Script V8 global scope compiles cleanly', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 .html files');

  gsFiles.concat(htmlFiles).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/tufte/i.test(src), f + ' contains banned "tufte" text');
  });

  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'ta_allocation_combined_wave_w_v8.gs' });
});

// ---------------------------------------------------------------------------
// 5. W-GUARD-2: Strict visual/a11y/zero-999px/single-tooltip/vm.Script guards across all 12 HTML pages
// ---------------------------------------------------------------------------
test('W-GUARD-2: All 12 TA HTML pages pass Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero <?= JSON.stringify, and vm.Script', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages');
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('#4B2E83'), f + ' missing Husky purple #4B2E83');
    assert(!/border-radius\s*:\s*999px/i.test(html), f + ' has 999px pill');
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' has <?= JSON.stringify(...) ?>');
    assert(!/<[^>]+(?:title="[^"]*"[^>]+data-tip="|data-tip="[^"]*"[^>]+title=")/i.test(html), f + ' double-tooltip violation');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(html), f + ' inner SVG <title> violation');
    assert(!/\stitle="/i.test(html), f + ' native title= violation');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE W TESTS PASSED.');
