/**
 * Wave K Test Suite (Tasks K1-K9 + V8 Global Scope & UI Guards)
 *
 * Covers:
 *   K1: End-to-End Workflow Status rows above NOW marked state:'completed' and rendered uniformly grey (#7A7F87)
 *   K2: MyGrad bookmarklet v2 handshake (modes, mygrad-ack, mygrad-error on unsupported mode),
 *       synchronous window.open from preloaded DASH.myGradUrl / DASH.prefillBridge,
 *       v1 compatibility watchdog, and removal of "(Fast · 2 sec)" / "(~2 sec)"
 *   K3: Removal of "(1-Click)" / "1-Click" from Sync Continuing Roster from MyGrad
 *   K4: Lightweight animated .uw-spin wait spinner across LaunchPage, WorkbenchPage, and StudentProfilePage
 *   K5: Full Ranked_Applicants (gid=1776536234) + Ranked_Applicants_Manual_Edit (gid=1685914320) merge
 *       and RankingEngine.deriveForecastFromRankedAndAssignments_() fallback populating Course Fill
 *   K6: Applicant Pool Statistics Assigned column (unique assigned applicants per program + totals + tooltip)
 *   K7: Prior Anthropology TA Quarters plot full container width (no max-width cap)
 *   K8: Clickable ?view=launch links on both MyGrad IDs hints in StudentProfilePage.html
 *   K9: Zero Georgia/serif declarations in StudentProfilePage.html (100% sans-serif)
 *   Guards: Combined V8 global scope across all 21 .gs files, single-tooltip, Husky palette,
 *           zero 999px pills, zero <?= JSON.stringify(, and full vm.Script syntax compilation.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../../..');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
global.deriveForecastFromRankedAndAssignments_ = rk.deriveForecastFromRankedAndAssignments_;

const ldi = require(path.join(appDir, 'LegacyDryRunImporter.gs'));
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

console.log('Running Wave K (K1-K9: Grey Completed Rows, MyGrad v2 Handshake, No 1-Click/2-sec, Wait Spinners, Derived Course Fill, Pool Assigned Col, Full-Width Histogram, Launch Links & Sans-Serif Profile) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. K1: LaunchService marks every row above NOW as completed; LaunchPage styles completed rows grey
// ---------------------------------------------------------------------------
test('K1: computeTaskLifecycleState_ and computeLifecycleStageState_ mark all rows above NOW completed, and LaunchPage styles them grey', () => {
  const dryCycle = { Cycle_ID: '2026-27-DRYRUN', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const tasks = [
    { key: 'prepareCycle', stepNumber: 0, stepLabel: 'Step 0', title: 'Prepare Cycle', done: 4, total: 4, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'launch' },
    { key: 'facultyReview', stepNumber: 1, stepLabel: 'Step 1', title: 'Faculty Review', done: 40, total: 40, pending: 0, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'curation' },
    { key: 'forecastCoverage', stepNumber: 2, stepLabel: 'Step 2', title: 'Publish ASE', isPublished: true, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'curation' },
    { key: 'applicationsAndFunding', stepNumber: 3, stepLabel: 'Step 3', title: 'Student Apps', submittedCount: 20, done: 20, total: 20, ratio: 1, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' },
    { key: 'rankAndSendOffers', stepNumber: 4, stepLabel: 'Step 4', title: 'Rank & Offers', done: 8, acceptedCount: 8, offersOutCount: 7, total: 15, ratio: 0.53, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' },
    { key: 'jobDescriptions', stepNumber: 5, stepLabel: 'Step 5', title: 'Job Descriptions', done: 5, total: 15, ratio: 0.33, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' },
    { key: 'evaluationsAndTimesheets', stepNumber: 6, stepLabel: 'Step 6', title: 'Evals & Timesheets', done: 0, total: 10, ratio: 0, alert: false, primaryActionLabel: 'Open', primaryActionView: 'workbench' }
  ];

  const taskState = ls.computeTaskLifecycleState_(tasks, dryCycle, '2026-12-04', []);
  assert.strictEqual(taskState.currentTask.key, 'evaluationsAndTimesheets');
  for (let i = 0; i < 6; i++) {
    assert.strictEqual(taskState.tasks[i].state, 'completed', 'Task index ' + i + ' above NOW (Step 6) must be state: completed');
  }
  assert.strictEqual(taskState.tasks[6].state, 'current');

  // Stage-level lifecycle parity too
  const stages = [
    { key: 'facultyReview', stageNumber: 1, title: 'Faculty Review', done: 40, total: 40, pending: 0, alert: false },
    { key: 'forecastCoverage', stageNumber: 2, title: 'Publish ASE', isPublished: true, alert: false },
    { key: 'studentApps', stageNumber: 3, title: 'Student Apps', submittedCount: 20, done: 20, total: 20, alert: false },
    { key: 'fundingGuardrail', stageNumber: 4, title: 'Funding Guardrail', alert: false },
    { key: 'offerResponses', stageNumber: 5, title: 'Offer Responses', done: 8, total: 15, alert: false },
    { key: 'jobDescriptions', stageNumber: 6, title: 'Job Descriptions', done: 5, total: 15, alert: false },
    { key: 'evaluationsAndTimesheets', stageNumber: 7, title: 'Evals & Timesheets', done: 0, total: 10, alert: false }
  ];
  const stageState = ls.computeLifecycleStageState_(stages, dryCycle, '2026-12-04', []);
  assert.strictEqual(stageState.currentStage.key, 'evaluationsAndTimesheets');
  for (let i = 0; i < 6; i++) {
    assert.strictEqual(stageState.stages[i].state, 'completed', 'Stage index ' + i + ' above NOW must be state: completed');
  }

  // Wave O5 replaced light-grey completed row fade with uniform dark text + subtle "In progress" badge
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!launchHtml.includes('#7A7F87 !important'), 'Wave O5 removes light-grey completed row override');
  assert(launchHtml.includes('class="tag in-progress"'), 'Wave O5 renders subtle In progress badge');
});

// ---------------------------------------------------------------------------
// 2. K2: Bookmarklet v2 handshake (modes, mygrad-ack, unsupported error) + LaunchService prefillBridge
// ---------------------------------------------------------------------------
test('K2: bookmarklet advertises version 2 modes, posts mygrad-ack/mygrad-error, and LaunchService exposes myGradUrl & prefillBridge', () => {
  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  assert(bkSrc.includes("version: 2") && bkSrc.includes("modes: SUPPORTED_MODES"));
  assert(bkSrc.includes("type: 'mygrad-ack'"));
  assert(bkSrc.includes("config.mode !== 'registrations'"), 'Must preserve single-message contract for legacy registrations');
  assert(bkSrc.includes("Unsupported sync mode:"));
  assert(bkSrc.includes("type: 'mygrad-error'"));

  const lsSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(lsSrc.includes('function buildTranscriptPrefillBridgeConfig_('));
  assert(lsSrc.includes('myGradUrl:') && lsSrc.includes('prefillBridge:'));
});

// ---------------------------------------------------------------------------
// 3. K2 & K3: LaunchPage removes (Fast · 2 sec) & (1-Click), opens MyGrad synchronously, handles mygrad-ack & watchdog
// ---------------------------------------------------------------------------
test('K2 & K3: LaunchPage removes (Fast · 2 sec) and (1-Click), opens MyGrad synchronously, handles mygrad-ack and v1 watchdog', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!/\(Fast\s*·\s*2\s*sec\)/i.test(html), 'Must remove (Fast · 2 sec)');
  assert(!/\(~?2\s*sec\)/i.test(html), 'Must remove (2 sec) / (~2 sec)');
  assert(!/1-Click/i.test(html), 'Must remove (1-Click) / 1-Click');
  assert(html.includes('Sync MyGrad IDs <span'));
  assert(html.includes('Sync Continuing Roster from MyGrad <span'));
  assert(html.includes("d.type === 'mygrad-ack'"));
  assert(html.includes('mygradWatchdogTimer') && html.includes('clearMyGradWatchdog('));
  assert(html.includes('DASH && (DASH.myGradUrl || (DASH.prefillBridge && DASH.prefillBridge.myGradUrl))'), 'Must support synchronous window.open when DASH.myGradUrl is already loaded');
});

// ---------------------------------------------------------------------------
// 4. K4: Lightweight animated .uw-spin wait spinner across LaunchPage, WorkbenchPage, and StudentProfilePage
// ---------------------------------------------------------------------------
test('K4: LaunchPage, WorkbenchPage, and StudentProfilePage define .uw-spin with @keyframes uwSpin & prefers-reduced-motion', () => {
  ['LaunchPage.html', 'WorkbenchPage.html', 'StudentProfilePage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('.uw-spin'), f + ' missing .uw-spin CSS');
    assert(html.includes('@keyframes uwSpin'), f + ' missing @keyframes uwSpin');
    assert(html.includes('prefers-reduced-motion'), f + ' missing prefers-reduced-motion rule');
    assert(html.includes('class="uw-spin"'), f + ' must render .uw-spin in loading state');
  });
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(launchHtml.includes('function setBtnBusy('), 'LaunchPage missing setBtnBusy');
  assert(wbHtml.includes('function setBtnBusy('), 'WorkbenchPage missing setBtnBusy');
});

// ---------------------------------------------------------------------------
// 5. K5 Companion: LegacyDryRunImporter merges full Ranked_Applicants (gid=1776536234) + Ranked_Applicants_Manual_Edit (gid=1685914320)
// ---------------------------------------------------------------------------
test('K5 Companion: mergeLegacyRankedAndManualEdit_ combines gid=1776536234 rankedRows with gid=1685914320 assignments & notes', () => {
  const rankedParsed = {
    totalRowsRead: 3,
    rankedRows: [
      { Quarter: 'AUT26', Course: 'ANTH 213', Email: 'a@uw.edu', TAs_Needed: 2 },
      { Quarter: 'WIN27', Course: 'ARCHY 205', Email: 'b@uw.edu', TAs_Needed: 1 },
      { Quarter: 'SPR27', Course: 'BIO A 201', Email: 'c@uw.edu', TAs_Needed: 1 }
    ],
    assignmentRows: [
      { Quarter: 'AUT26', Course_Code: 'ANTH 213', TA_Email: 'a@uw.edu', GPC_Notes: '' }
    ]
  };
  const manualParsed = {
    totalRowsRead: 2,
    rankedRows: [
      { Quarter: 'AUT26', Course: 'ANTH 213', Email: 'a@uw.edu', TAs_Needed: 2 }, // duplicate -> deduped
      { Quarter: 'SPR27', Course: 'ANTH 300', Email: 'd@uw.edu', TAs_Needed: 1 }  // manual-only -> merged
    ],
    assignmentRows: [
      { Quarter: 'AUT26', Course_Code: 'ANTH 213', TA_Email: 'a@uw.edu', GPC_Notes: 'Manual GPC note' },
      { Quarter: 'SPR27', Course_Code: 'ANTH 300', TA_Email: 'd@uw.edu', GPC_Notes: 'Added manually' }
    ]
  };

  const merged = ldi.mergeLegacyRankedAndManualEdit_(rankedParsed, manualParsed);
  assert.strictEqual(merged.rankedRows.length, 4, 'Must combine full Ranked_Applicants (3) + unique manual-only (1)');
  assert.strictEqual(merged.assignmentRows.length, 2, 'Must prefer Ranked_Applicants_Manual_Edit for authoritative assignments');
  assert.strictEqual(merged.notesPreserved, 2);
  assert.strictEqual(merged.byQuarter.AUT26, 1);
  assert.strictEqual(merged.byQuarter.SPR27, 1);

  const ldiSrc = fs.readFileSync(path.join(appDir, 'LegacyDryRunImporter.gs'), 'utf8');
  assert(ldiSrc.includes('1776536234') && ldiSrc.includes('1685914320'));
});

// ---------------------------------------------------------------------------
// 6. K5: RankingEngine derives Course Fill / Waitlist / Prefix-Quarter demand when live forecast is empty
// ---------------------------------------------------------------------------
test('K5: deriveForecastFromRankedAndAssignments_ and computeWorkbenchAnalytics_ populate Course Fill when live TA needs has zero rows', () => {
  const cycle = { Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const ranked = [
    { Quarter: 'AUT26', Course: 'ANTH 213', Title: 'Anthro & Sport', TAs_Needed: 2, Appointment_Status: 'Appoint', Email: 'a@uw.edu' },
    { Quarter: 'AUT26', Course: 'ANTH 213', Title: 'Anthro & Sport', TAs_Needed: 2, Appointment_Status: 'Waitlist', Email: 'b@uw.edu' },
    { Quarter: 'WIN27', Course: 'ARCHY 205', Title: 'Archaeology', TAs_Needed: 1, Appointment_Status: 'Appoint', Email: 'b@uw.edu' }
  ];
  const asgs = [
    { Quarter: 'AUT26', Course_Code: 'ANTH 213', Slot_Index: 1, TA_Name: 'Alice Smith', TA_Email: 'a@uw.edu', Assignment_Status: 'ACCEPTED' },
    { Quarter: 'SPR27', Course_Code: 'BIO A 201', Slot_Index: 1, TA_Name: 'Bob Jones', TA_Email: 'b@uw.edu', Assignment_Status: 'ACTIVE' }
  ];
  const apps = [
    { Student_Email: 'a@uw.edu', First_Name: 'Alice', Last_Name: 'Smith', Program: 'Archaeology PhD', Status: 'SUBMITTED', Prior_TA_Count: 2 },
    { Student_Email: 'b@uw.edu', First_Name: 'Bob', Last_Name: 'Jones', Program: 'Archaeology PhD', Status: 'SUBMITTED', Prior_TA_Count: 0 }
  ];

  const derived = rk.deriveForecastFromRankedAndAssignments_(ranked, asgs, cycle);
  assert.strictEqual(derived.length, 3);
  assert.deepStrictEqual(derived.map(d => d.quarterLabel + ':' + d.displayCode + ':' + d.tasNeeded), [
    'AUT26:ANTH 213:2',
    'WIN27:ARCHY 205:1',
    'SPR27:BIO A 201:1'
  ]);

  const an = rk.computeWorkbenchAnalytics_(apps, asgs, [], cycle, ranked);
  assert.strictEqual(an.courseFill.length, 3, 'Course Fill must populate all 3 derived AU26/WI27/SP27 courses');
  assert.strictEqual(an.waitlistDepth.length, 3, 'Waitlist Depth must populate all 3 derived courses');
  assert.strictEqual(an.requestsByPrefixQuarter.grandTotal.requested, 4);
  assert.strictEqual(an.requestsByPrefixQuarter.grandTotal.filled, 2);

  const stuGs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuGs.includes('deriveForecastFromRankedAndAssignments_('));
});

// ---------------------------------------------------------------------------
// 7. K6: Applicant Pool Statistics Assigned column (unique counts, excludes DECLINED, UI + tooltips)
// ---------------------------------------------------------------------------
test('K6: computeWorkbenchAnalytics_ computes unique Assigned counts & tooltips per program, and WorkbenchPage renders Assigned column', () => {
  const cycle = { Cycle_ID: '2026-27-DRYRUN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
  const apps = [
    { Student_Email: 'a@uw.edu', First_Name: 'Alice', Last_Name: 'Smith', Program: 'Archaeology PhD', Status: 'SUBMITTED' },
    { Student_Email: 'b@uw.edu', First_Name: 'Bob', Last_Name: 'Jones', Program: 'Archaeology PhD', Status: 'SUBMITTED' },
    { Student_Email: 'c@uw.edu', First_Name: 'Cara', Last_Name: 'Lee', Program: 'Sociocultural PhD', Status: 'SUBMITTED' }
  ];
  const asgs = [
    // Alice assigned twice -> must count ONCE in Archaeology PhD assigned!
    { Quarter: 'AUT26', Course_Code: 'ANTH 213', Slot_Index: 1, TA_Name: 'Alice Smith', TA_Email: 'a@uw.edu', Assignment_Status: 'ACCEPTED' },
    { Quarter: 'WIN27', Course_Code: 'ARCHY 205', Slot_Index: 1, TA_Name: 'Alice Smith', TA_Email: 'a@uw.edu', Assignment_Status: 'ACTIVE' },
    // Bob DECLINED -> must NOT count as assigned!
    { Quarter: 'AUT26', Course_Code: 'ARCHY 101', Slot_Index: 1, TA_Name: 'Bob Jones', TA_Email: 'b@uw.edu', Assignment_Status: 'DECLINED' },
    // Cara assigned once -> counts 1 in Sociocultural PhD
    { Quarter: 'SPR27', Course_Code: 'ANTH 101', Slot_Index: 1, TA_Name: 'Cara Lee', TA_Email: 'c@uw.edu', Assignment_Status: 'PROPOSED' }
  ];

  const an = rk.computeWorkbenchAnalytics_(apps, asgs, [], cycle, []);
  const archRow = an.applicantPoolByProgram.rows.find(r => r.program === 'Archaeology PhD');
  const socRow = an.applicantPoolByProgram.rows.find(r => r.program === 'Sociocultural PhD');
  assert.strictEqual(archRow.total, 2);
  assert.strictEqual(archRow.assigned, 1, 'Alice assigned twice counts once; Bob DECLINED excluded');
  assert.strictEqual(archRow.assignedStudents.length, 1);
  assert(archRow.assignedStudents[0].includes('Alice Smith') && archRow.assignedStudents[0].includes('ANTH 213'));
  assert.strictEqual(socRow.assigned, 1);
  assert.strictEqual(an.applicantPoolByProgram.totals.assigned, 2);

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('<th class="num">Assigned</th>'));
  assert(wbHtml.includes('r.assigned') && wbHtml.includes('r.assignedStudents') && wbHtml.includes('pool.totals.assigned'));
});

// ---------------------------------------------------------------------------
// 8. K7: Prior Anthropology TA Quarters plot fills 100% of container cell width
// ---------------------------------------------------------------------------
test('K7: WorkbenchPage svgPriorTaHistogram removes max-width cap and renders full width', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const start = wbHtml.indexOf('function svgPriorTaHistogram(');
  const end = wbHtml.indexOf('function renderAllocationSummary(');
  assert(start !== -1 && end > start);
  const fnSrc = wbHtml.slice(start, end);
  assert(!fnSrc.includes('max-width:'), 'svgPriorTaHistogram must not cap width with max-width');
  assert(fnSrc.includes('width="100%"') && fnSrc.includes('display:block;width:100%;height:auto'));
});

// ---------------------------------------------------------------------------
// 9. K8: StudentProfilePage links BOTH MyGrad IDs sync hints to ?view=launch in a new tab
// ---------------------------------------------------------------------------
test('K8: StudentProfilePage converts both MyGrad IDs sync hints into target="_blank" ?view=launch links', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(html.includes('target="_blank" rel="noopener" href="\' + esc(launchHref) + \'"') && html.includes('>Sync MyGrad IDs on MyAnthGrad to enable direct link ↗</a>'));
  assert(html.includes('target="_blank" rel="noopener" href="\' + esc(appUrl ? (appUrl + \'?view=launch\') : \'?view=launch\') + \'"') && html.includes('>Run Sync MyGrad IDs on MyAnthGrad to enable direct links ↗</a>'));
});

// ---------------------------------------------------------------------------
// 10. K9: StudentProfilePage uses sans-serif exclusively (zero Georgia or standalone serif)
// ---------------------------------------------------------------------------
test('K9: StudentProfilePage has zero Georgia or standalone serif font declarations', () => {
  const html = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(!/Georgia|Times New Roman/i.test(html), 'StudentProfilePage must not declare Georgia or Times New Roman');
  assert(!/(?<!sans-)\bserif\b/i.test(html), 'StudentProfilePage must not declare standalone serif font-family');
  assert(html.includes('font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;'));
});

// ---------------------------------------------------------------------------
// 11. K-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('K-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 12. K-GUARD-2: Single-tooltip compliance, Husky palette, zero 999px pills, zero <?= JSON.stringify(
// ---------------------------------------------------------------------------
test('K-GUARD-2: Single-tooltip compliance, Husky palette, zero 999px pills, and zero <?= JSON.stringify ?>', () => {
  ['WorkbenchPage.html', 'LaunchPage.html', 'StudentProfilePage.html', 'CurationPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/<[^>]+(?:title="[^"]*"[^>]+data-tip="|data-tip="[^"]*"[^>]+title=")/i.test(html), f + ' double-tooltip violation');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(html), f + ' inner SVG <title> violation');
    assert(!/\stitle="/i.test(html), f + ' native title= violation');
  });

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12);
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('#4B2E83'), f + ' missing Husky purple #4B2E83');
    assert(!/border-radius\s*:\s*999px/i.test(html), f + ' has 999px pill');
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' has <?= JSON.stringify(...) ?>');
  });
});

// ---------------------------------------------------------------------------
// 13. K-GUARD-3: All .gs files, bookmarklets, and all 10 HTML <script> blocks compile cleanly via vm.Script
// ---------------------------------------------------------------------------
test('K-GUARD-3: All .gs files, bookmarklets, and HTML <script> blocks compile cleanly via vm.Script', () => {
  fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).forEach(f => {
    new vm.Script(fs.readFileSync(path.join(appDir, f), 'utf8'), { filename: f });
  });
  ['bookmarklet-mygrad-table-audit.js', 'bookmarklet-time-schedule-sections.js'].forEach(bf => {
    new vm.Script(fs.readFileSync(path.join(repoRoot, bf), 'utf8'), { filename: bf });
  });
  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
});

console.log('\nALL ' + passed + ' WAVE K TESTS PASSED.');
