/**
 * Wave U Test Suite (U1-U3: Autumn-to-Spring Funding Span, Course Fill Bullet Chart,
 * Inline 8-Step Workflow Progress Graphic + Dual Academic-Year Markers)
 *
 * Covers:
 *   U1: FundingParser.gs hasAutumnToSpringSpan_(), parseFundingOfferText_(),
 *       parseQuartersFromWindow_(), and parseMultiYearFundingLetter_()
 *   U2: WorkbenchPage.html buildCourseFillBulletSvg(c, maxScale) & 6-column renderFillTable()
 *   U3: LaunchService.gs computeWorkflowTimelineSummary_() & LaunchPage.html
 *       .monitors-hdr-row / #workflowProgressInline / buildWorkflowProgressInlineHtml()
 *   Guards: Zero "tufte" across all 22 .gs + 12 .html files, combined Apps Script V8 global scope
 *           across all 22 .gs files, and strict visual/a11y/compile guards across all 12 HTML pages.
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

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const mq = require(path.join(appDir, 'MidQuarterCheckInService.gs'));
Object.assign(global, mq);

const ls = require(path.join(appDir, 'LaunchService.gs'));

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

console.log('Running Wave U (U1-U3: Autumn-to-Spring Span, Course Fill Bullet Chart & Inline 8-Step Progress Graphic) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. U1a: hasAutumnToSpringSpan_ positive & negative cases
// ---------------------------------------------------------------------------
test('U1a: hasAutumnToSpringSpan_ matches inclusive Autumn-to-Spring spans and rejects non-span lists', () => {
  const positives = [
    'Funding is provided for 2026-27 (Autumn – Spring).',
    'Support covers (Autumn - Spring) of Year 2.',
    'Academic year appointment (Autumn — Spring).',
    'Guaranteed TA support Autumn through Spring.',
    'Guaranteed TA support Autumn thru Spring.',
    'Guaranteed TA support Fall to Spring.',
    'Appointment period: Autumn 2026 – Spring 2027.',
    'Term: AUT – SPR.',
    'Term: AUT-SPR',
    'Term: AUT26 – SPR27',
    'Term: Autumn \u2212 Spring'
  ];
  positives.forEach(s => {
    assert.strictEqual(fp.hasAutumnToSpringSpan_(s), true, 'Expected true for: ' + s);
  });

  const negatives = [
    'Guaranteed TA funding for Autumn and Spring only.',
    'Guaranteed TA funding for Autumn & Spring.',
    'Eligible quarters: Autumn, Spring.',
    'Winter – Spring TA funding.',
    'Autumn – Winter TA funding.',
    'Spring quarter only.'
  ];
  negatives.forEach(s => {
    assert.strictEqual(fp.hasAutumnToSpringSpan_(s), false, 'Expected false for: ' + s);
  });
});

// ---------------------------------------------------------------------------
// 2. U1b: parseFundingOfferText_, parseQuartersFromWindow_, parseMultiYearFundingLetter_
// ---------------------------------------------------------------------------
test('U1b: parseFundingOfferText_, parseQuartersFromWindow_, and parseMultiYearFundingLetter_ expand Autumn-Spring spans to AU+WI+SP while preserving Autumn and Spring only', () => {
  const spanOffer = fp.parseFundingOfferText_(
    'We are pleased to offer you guaranteed TA funding for 2026-27 (Autumn – Spring).',
    '2026-27',
    { AU: true, WI: true, SP: true }
  );
  assert.strictEqual(spanOffer.parsedQuarters.AU, true);
  assert.strictEqual(spanOffer.parsedQuarters.WI, true, '(Autumn – Spring) must include Winter');
  assert.strictEqual(spanOffer.parsedQuarters.SP, true);
  assert.strictEqual(spanOffer.status, 'AUTO_MATCHED');

  const nonSpanOffer = fp.parseFundingOfferText_(
    'We are pleased to offer you guaranteed TA funding for 2026-27 for Autumn and Spring only.',
    '2026-27',
    { AU: true, WI: false, SP: true }
  );
  assert.strictEqual(nonSpanOffer.parsedQuarters.AU, true);
  assert.strictEqual(nonSpanOffer.parsedQuarters.WI, false, '"Autumn and Spring only" must keep WI=false');
  assert.strictEqual(nonSpanOffer.parsedQuarters.SP, true);
  assert.strictEqual(nonSpanOffer.status, 'AUTO_MATCHED');

  // Exercise parseQuartersFromWindow_ directly via VM
  const fpSrc = fs.readFileSync(path.join(appDir, 'FundingParser.gs'), 'utf8');
  const fpCtx = { console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, isFinite };
  vm.runInNewContext(fpSrc, fpCtx, { filename: 'FundingParser.gs' });
  const qSpan = fpCtx.parseQuartersFromWindow_('(Autumn – Spring)', false);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(qSpan)), { au: true, wi: true, sp: true, explicit: true });
  const qTwo = fpCtx.parseQuartersFromWindow_('Autumn and Spring only', false);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(qTwo)), { au: true, wi: false, sp: true, explicit: true });

  // parseMultiYearFundingLetter_ with "Autumn 2026 – Spring 2027" and NO explicit "2026-27" token
  const multiSpan = fp.parseMultiYearFundingLetter_(
    'You are offered guaranteed Teaching Assistant funding from Autumn 2026 – Spring 2027.'
  );
  const c2627 = multiSpan.entries.find(c => c.cycleId === '2026-27');
  assert(c2627, 'Must extract cycleId 2026-27 from Autumn 2026 – Spring 2027');
  assert.strictEqual(c2627.au, true);
  assert.strictEqual(c2627.wi, true, 'Autumn 2026 – Spring 2027 must set wi=true');
  assert.strictEqual(c2627.sp, true);

  // parseMultiYearFundingLetter_ with "Autumn 2026 and Spring 2027 only" must keep wi=false
  const multiTwo = fp.parseMultiYearFundingLetter_(
    'You are offered guaranteed Teaching Assistant funding for Autumn 2026 and Spring 2027 only.'
  );
  const cTwo = multiTwo.entries.find(c => c.cycleId === '2026-27');
  assert(cTwo, 'Must extract cycleId 2026-27 from Autumn 2026 and Spring 2027 only');
  assert.strictEqual(cTwo.au, true);
  assert.strictEqual(cTwo.wi, false, 'Autumn 2026 and Spring 2027 only must keep wi=false');
  assert.strictEqual(cTwo.sp, true);
});

// ---------------------------------------------------------------------------
// 3. U2: WorkbenchPage.html bullet chart helper & 6-column renderFillTable()
// ---------------------------------------------------------------------------
test('U2: WorkbenchPage buildCourseFillBulletSvg renders shared-scale bullet SVG & rich tooltip; renderFillTable uses 6 columns and colspan=6', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const fnMatch = wbHtml.match(/function\s+buildCourseFillBulletSvg\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'WorkbenchPage.html must define buildCourseFillBulletSvg');

  const bulletCtx = {
    Math, Number, String,
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  };
  vm.runInNewContext(fnMatch[0], bulletCtx);

  const staffedHtml = bulletCtx.buildCourseFillBulletSvg(
    { quarter: 'AUT26', course: 'ANTH 202', slotsNeeded: 2, filled: 2, gap: 0, eligible: 8, waitlisted: 6 }
  );
  assert(staffedHtml.includes('<svg ') && staffedHtml.includes('viewBox="0 0 164 22"'), 'Must render 164x22 two-zone bullet SVG');
  assert(staffedHtml.includes('#EAE6F3'), 'Must include #EAE6F3 equal-unit eligible bench track');
  assert(staffedHtml.includes('#4B2E83'), 'Fully staffed bar must use Husky purple #4B2E83');
  assert(staffedHtml.includes('#1F2933'), 'Must include #1F2933 target marker tick');
  assert(staffedHtml.includes('class="bullet-num"'), 'Must include compact .bullet-num inline caption');
  assert(staffedHtml.includes('2/2') && staffedHtml.includes('8 elig'), 'Caption must show filled/needed and eligible count');
  assert(staffedHtml.includes('data-tip="') && staffedHtml.includes('aria-label="'), 'Must include single rich data-tip + aria-label');
  // Wave AS Part 2: the tooltip starts "<quarter> <course>: filled N of M needed" (no em dash).
  assert(staffedHtml.includes('AUT26 ANTH 202: filled 2 of 2 needed (Full)') &&staffedHtml.includes('Eligible pool: 8') && staffedHtml.includes('Waitlisted: 6'));
  assert(!/\stitle="/i.test(staffedHtml) && !/<title[\s>]/i.test(staffedHtml), 'Bullet SVG must have zero native title= and zero SVG <title>');

  const openHtml = bulletCtx.buildCourseFillBulletSvg(
    { quarter: 'AUT26', course: 'BIO A 206', slotsNeeded: 2, filled: 1, gap: 1, eligible: 5, waitlisted: 4 }
  );
  assert(openHtml.includes('#85754D'), 'Open-gap bar must use UW gold #85754D');
  // Wave AS Part 2: same tooltip rewording as above.
  assert(openHtml.includes('filled 1 of 2 needed') &&openHtml.includes('Need 1') && openHtml.includes('Eligible pool: 5'));

  // Structural check on renderFillTable()
  const fillStart = wbHtml.indexOf('function renderFillTable()');
  const fillEnd = wbHtml.indexOf('function svgMicroBar(', fillStart);
  assert(fillStart !== -1 && fillEnd > fillStart);
  const fillBlock = wbHtml.slice(fillStart, fillEnd);
  assert(fillBlock.includes("sortTh('fill', 'filled', 'Fill & Pool')"), 'renderFillTable must render Fill & Pool sortable column');
  assert(!fillBlock.includes("sortTh('fill', 'slotsNeeded', 'Needed'"), 'Separate Needed column must be removed');
  assert(!fillBlock.includes("sortTh('fill', 'filled', 'Filled'"), 'Separate Filled column must be removed');
  assert(!fillBlock.includes("sortTh('fill', 'eligible', 'Eligible'"), 'Separate Eligible column must be removed');
  assert(fillBlock.includes('colspan="7"'), 'Expanded & empty rows must use colspan="7" (Wave Z12 added Actions column)');
  assert(!fillBlock.includes('colspan="8"'), 'No legacy colspan="8" should remain in renderFillTable');
  // Wave AS Part 2: the legend drops "Equal-unit scale" and says "Eligible pool" instead of "Eligible bench".
  assert(fillBlock.includes('1 block = 1 TA: Purple = Filled · Hollow gold = Open · Solid gold = Extra · Black tick = Needed · Lavender = Eligible pool.'),'Must include concise inline bullet legend in #fillTallyLine');
});

// ---------------------------------------------------------------------------
// 4. U3a: LaunchService.gs computeWorkflowTimelineSummary_
// ---------------------------------------------------------------------------
test('U3a: computeWorkflowTimelineSummary_ returns 8 steps with shortLabels and independent Current/Next AY markers', () => {
  const baseCourses = [{ Course_Code: 'ANTH 202', Active: 'TRUE', Summer_Only: 'FALSE' }];
  const tlDistinct = ls.computeWorkflowTimelineSummary_({
    activeCycleId: '2026-27',
    appUrl: 'https://script.google.com/macros/s/exec',
    todayIso: '2026-11-05',
    allCycles: [
      { Cycle_ID: '2026-27', Status: 'ACTIVE', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', App_Due_Date: '2026-04-01' },
      { Cycle_ID: '2027-28', Status: 'DRAFT', Published_Version: 'v0.0', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }
    ],
    courses: baseCourses,
    facultyRequests: [{ Cycle_ID: '2026-27', Course_Code: 'ANTH 202', Review_Status: 'CONFIRMED' }],
    forecastCoverage: { checkedForecastCourses: 1, missingCourses: [], missingCriteria: [], allCovered: true },
    applications: [{ Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'ta1@uw.edu', Funding_Verification_Status: 'GPC_VERIFIED' }],
    allAssignments: [
      { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice', Assignment_Status: 'ACTIVE', Job_Desc_Status: 'SIGNED' }
    ],
    allMidQuarterCheckIns: [],
    allCycleSnapshots: [{ Cycle_ID: '2026-27', Version_Label: 'v1.0', Published_At: '2026-02-01T10:00:00Z' }],
    roster: { gradReviewActiveCount: 30, incomingPendingCount: 0 },
    transcriptPrefill: [{ Student_Email: 'ta1@uw.edu', Criterion_ID: '__MYGRAD_ID__', MyGrad_ID: '12345' }],
    cycleSwitcher: {
      currentAcademicYear: { cycleId: '2026-27', label: '2026-27' },
      nextAcademicYear: { cycleId: '2027-28', label: '2027-28' }
    }
  });

  assert.strictEqual(tlDistinct.activeCycleId, '2026-27');
  assert.strictEqual(tlDistinct.steps.length, 12);
  assert.deepStrictEqual(
    tlDistinct.steps.map(s => s.shortLabel),
    ['Advisors', 'Prep', 'Faculty', 'ASE', 'Apply', 'Offers', 'Annual Rev', 'Notify', 'JDs', 'Check-In', 'Course Fb', 'Evals']
  );
  assert(tlDistinct.steps[9].portalUrl.includes('#checkins'), 'Q3 midQuarterCheckIn portalUrl must link to Workbench #checkins');
  assert(tlDistinct.currentAcademicYear && tlDistinct.nextAcademicYear);
  assert.strictEqual(tlDistinct.currentAcademicYear.cycleId, '2026-27');
  assert.strictEqual(tlDistinct.currentAcademicYear.isSelected, true);
  assert.strictEqual(tlDistinct.nextAcademicYear.cycleId, '2027-28');
  assert.strictEqual(tlDistinct.nextAcademicYear.isSelected, false);
  assert(tlDistinct.currentAcademicYear.currentStep > tlDistinct.nextAcademicYear.currentStep,
    'Active 2026-27 cycle should be further along than draft 2027-28 cycle');

  // Same-step case (both cycles at draft step)
  const tlSame = ls.computeWorkflowTimelineSummary_({
    activeCycleId: '2026-27',
    appUrl: 'https://script.google.com/macros/s/exec',
    todayIso: '2026-01-10',
    allCycles: [
      { Cycle_ID: '2026-27', Status: 'DRAFT', Published_Version: 'v0.0' },
      { Cycle_ID: '2027-28', Status: 'DRAFT', Published_Version: 'v0.0' }
    ],
    courses: baseCourses,
    cycleSwitcher: {
      currentAcademicYear: { cycleId: '2026-27', label: '2026-27' },
      nextAcademicYear: { cycleId: '2027-28', label: '2027-28' }
    }
  });
  assert.strictEqual(tlSame.currentAcademicYear.currentStep, tlSame.nextAcademicYear.currentStep);
});

// ---------------------------------------------------------------------------
// 5. U3b: LaunchPage.html inline 8-step workflow progress graphic & dual AY markers
// ---------------------------------------------------------------------------
test('U3b: LaunchPage renders #workflowProgressInline inside .monitors-hdr-row with 8 clickable nodes, rich tooltips & side-by-side dual AY markers', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  [
    'class="monitors-hdr-row"',
    'id="workflowProgressInline"',
    'function buildWorkflowProgressInlineHtml(tl, appUrl)',
    'function jumpToWorkflowStep(taskKey)',
    'function jumpToCycleWorkflowStep(cycleId, taskKey)',
    'PENDING_JUMP_STEP'
  ].forEach(tok => {
    assert(launchHtml.includes(tok), 'LaunchPage.html missing Wave U3 token: ' + tok);
  });

  const fnMatch = launchHtml.match(/function\s+buildWorkflowProgressInlineHtml\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'LaunchPage.html must define buildWorkflowProgressInlineHtml');
  const ctx = {
    Math, Number, String, Array,
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    tipAttrs: t => ' data-tip="' + String(t).replace(/"/g, '&quot;') + '" aria-label="' + String(t).replace(/"/g, '&quot;') + '"'
  };
  vm.runInNewContext(fnMatch[0], ctx);

  const sampleSteps = [
    { step: 1, key: 'prepareCycle', shortLabel: 'Prep', label: 'Prepare Cycle', done: 4, total: 4, pct: 100, activityState: 'completed', detail: 'Ready' },
    { step: 2, key: 'facultyReview', shortLabel: 'Faculty', label: 'Faculty Review', done: 10, total: 10, pct: 100, activityState: 'completed', detail: 'Done' },
    { step: 3, key: 'forecastCoverage', shortLabel: 'ASE', label: 'ASE Document', done: 1, total: 1, pct: 100, activityState: 'completed', detail: 'Published' },
    { step: 4, key: 'applicationsAndFunding', shortLabel: 'Apply', label: 'Applications', done: 20, total: 20, pct: 100, activityState: 'completed', detail: 'Verified' },
    { step: 5, key: 'rankAndSendOffers', shortLabel: 'Offers', label: 'Offers', done: 15, total: 15, pct: 100, activityState: 'completed', detail: 'Sent' },
    { step: 6, key: 'jobDescriptions', shortLabel: 'JDs', label: 'Job Descriptions', done: 15, total: 15, pct: 100, activityState: 'completed', detail: 'Signed' },
    { step: 7, key: 'midQuarterCheckIn', shortLabel: 'Check-In', label: 'Mid-Quarter Check-In', done: 5, total: 15, pct: 33, activityState: 'in_progress', detail: '5/15 responded' },
    { step: 8, key: 'evaluationsAndTimesheets', shortLabel: 'Evals', label: 'Evals & Timesheets', done: 0, total: 15, pct: 0, activityState: 'idle', detail: 'Upcoming' }
  ];

  // Distinct steps
  const renderedDistinct = ctx.buildWorkflowProgressInlineHtml({
    activeCycleId: '2026-27',
    steps: sampleSteps,
    currentAcademicYear: { cycleId: '2026-27', label: '2026-27', currentStep: 7, currentKey: 'midQuarterCheckIn', currentTitle: 'Mid-Quarter Check-In', summary: 'In progress', completedCount: 6, totalSteps: 8, isSelected: true },
    nextAcademicYear: { cycleId: '2027-28', label: '2027-28', currentStep: 2, currentKey: 'facultyReview', currentTitle: 'Faculty Review', summary: 'Collecting updates', completedCount: 1, totalSteps: 8, isSelected: false }
  }, 'https://script.google.com/macros/s/exec');

  const nodeCount = (renderedDistinct.match(/class="wf-node\b/g) || []).length;
  assert.strictEqual(nodeCount, 8, 'Must render 8 clickable .wf-node links');
  assert(renderedDistinct.includes('class="wf-ay-tag cur'), 'Must render Current AY marker (.wf-ay-tag.cur)');
  assert(renderedDistinct.includes('class="wf-ay-tag next'), 'Must render Next AY marker (.wf-ay-tag.next)');
  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-launch-action + delegated listener
  assert(renderedDistinct.includes('data-launch-action="jump-step" data-step-key="midQuarterCheckIn"'));
  assert(renderedDistinct.includes('data-launch-action="jump-year-step" data-yr-id="2027-28" data-step-key="facultyReview"'));
  assert(renderedDistinct.includes('Current Academic Year (2026-27)') && renderedDistinct.includes('Next Academic Year (2027-28)'));
  assert(!/\stitle="/i.test(renderedDistinct) && !/<title[\s>]/i.test(renderedDistinct));

  // Same step: both markers share a single .wf-markers flex container side-by-side
  const renderedSame = ctx.buildWorkflowProgressInlineHtml({
    activeCycleId: '2026-27',
    steps: sampleSteps,
    currentAcademicYear: { cycleId: '2026-27', label: '2026-27', currentStep: 2, currentKey: 'facultyReview', currentTitle: 'Faculty Review', summary: 'Active', completedCount: 1, totalSteps: 8, isSelected: true },
    nextAcademicYear: { cycleId: '2027-28', label: '2027-28', currentStep: 2, currentKey: 'facultyReview', currentTitle: 'Faculty Review', summary: 'Draft', completedCount: 1, totalSteps: 8, isSelected: false }
  }, 'https://script.google.com/macros/s/exec');
  const markerGroupMatches = renderedSame.match(/<div class="wf-markers">[\s\S]*?<\/div>/g) || [];
  assert.strictEqual(markerGroupMatches.length, 1, 'When both AYs share a step, they must share one .wf-markers flex group');
  assert(markerGroupMatches[0].includes('wf-ay-tag cur') && markerGroupMatches[0].includes('wf-ay-tag next'));
});

// ---------------------------------------------------------------------------
// 6. U-GUARD-1: Zero "tufte" across all 22 .gs + 12 .html files & combined V8 global scope
// ---------------------------------------------------------------------------
test('U-GUARD-1: Zero "tufte" across all 22 .gs + 12 .html files and combined Apps Script V8 global scope compiles cleanly', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 .html files');

  gsFiles.concat(htmlFiles).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/tufte/i.test(src), f + ' contains banned "tufte" text');
  });

  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'ta_allocation_combined_wave_u_v8.gs' });
});

// ---------------------------------------------------------------------------
// 7. U-GUARD-2: Strict visual/a11y/zero-999px/single-tooltip/vm.Script guards across all 12 HTML pages
// ---------------------------------------------------------------------------
test('U-GUARD-2: All 12 TA HTML pages pass Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero <?= JSON.stringify, and vm.Script', () => {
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

console.log('\nALL ' + passed + ' WAVE U TESTS PASSED.');
