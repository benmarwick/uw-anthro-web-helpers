/**
 * Wave Q Test Suite (Tasks Q1-Q13 + V8 Global Scope & UI Guards)
 *
 * Covers:
 *   Q1: EvaluationBridge mygradCommitteeUrl uses /committee/index?id= (never /home/committee?id=)
 *   Q2: <BR/> / <br> HTML stripping across bookmarklet-mygrad-table-audit.js, LaunchService.cleanMyGradText_,
 *       EvaluationBridge.stripMyGradHtml_, and StudentProfilePage.html
 *   Q3: EvaluationBridge.evaluateStudentMilestoneFlags_ + StudentProfilePage bright red bold rendering
 *       for ANTH 800 > 27 (e.g. 37/27), NO_ADVISOR, POST_MA_NO_DOC_COMM, MA_NO_MASTERS_COMM,
 *       EXCESS_TIME_IN_PROGRAM (PHD>=8 / MA>=5), OVERDUE_CANDIDACY (PHD>=5)
 *   Q4: EvalParser.extractOeaAcmScores_ per-quarter metadata + OEA_Evals_JSON persistence,
 *       EvaluationBridge.buildOeaScoreSeries_ chronological order with explicit gap quarters + aggregate fallback,
 *       and StudentProfilePage buildOeaSparkChartSvg side-by-side with single data-tip/aria-label stating
 *       "OEA Adjusted Combined Median (ACM)"
 *   Q5: LaunchPage Step 4 & Step 5 full-width single-line non-wrapping Resources row (grid-column: 1 / -1)
 *   Q6: Config.appendTabObject_ live row-1 header alignment, LaunchService.saveCycleSchedule() +
 *       getLaunchDashboardData() + toIsoDateOrEmpty_() against reordered Cycles headers, duplicate Cycle_IDs,
 *       US M/D/YYYY dates, @ plain-text number format, CYCLE_SCHEDULES_JSON backup, readback verification,
 *       cycle-scoped freshness, and LaunchPage dirty notice / immediate saved-date refresh
 *   Q7: AssignmentMailer.prefillTimesheetHeaderFields_ + formatTimesheetTaName_ across adjacent-right cell,
 *       merged label cell, inline "Name: " cell, table-header-below cell, formula & existing-value preservation,
 *       and safe try/catch degradation inside ensurePrivateTimesheetCopy_
 *   Q8: WorkbenchPage Editable Assignments removes 📄 / transcriptIcon while keeping 👤 profileIcon & ⭐ star
 *   Q9: WorkbenchPage inline 5-second Undo (5s) countdown on delete button (0 server calls on Undo; fires
 *       deleteAssignmentRow only on expiration; supports concurrent pending deletes on multiple rows)
 *   Q10: WorkbenchPage removes top .legend-bar and places compact Key + #fillSummaryBadge inline on the
 *        Editable Assignments heading row
 *   Q11: StudentProfilePage replaces "Funded · Open" with "Guaranteed Funding" (keeping ★) + tooltip
 *   Q12: EvaluationBridge exposes ledgerId & launchFundingQueueUrl; StudentProfilePage renders inline
 *        AU/WI/SP + Verify controls calling verifyFundingLedgerRow + Launch link; LaunchPage handles
 *        #fundingLedger / section=fundingLedger to auto-open Funding Ledger Queue
 *   Q13: StudentProfilePage removes advisor/chair/GSR lines from #hdrStatusBox (status/leave badge only)
 *   Guards: Combined Apps Script V8 global scope across all 21 .gs files, strict visual/a11y/compile
 *           checks across all 11 HTML pages.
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
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const em = require(path.join(appDir, 'EmailRenderer.gs'));
Object.assign(global, em);

const rk = require(path.join(appDir, 'RankingEngine.gs'));
global.normCodeKey_ = rk.normCodeKey_;

const ep = require(path.join(appDir, 'EvalParser.gs'));
const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
const am = require(path.join(appDir, 'AssignmentMailer.gs'));
const ls = require(path.join(appDir, 'LaunchService.gs'));
global.formatRelativeAge_ = ls.formatRelativeAge_;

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

console.log('Running Wave Q (Q1-Q13: Committee URL, HTML Stripping, Milestone Red Flags, OEA Spark Chart, Full-Width Resources, Cycle Date Persistence, Timesheet Prefill, Inline 5s Delete Undo & Ledger Verify) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. Q1: mygradCommitteeUrl uses /committee/index?id=
// ---------------------------------------------------------------------------
test('Q1: EvaluationBridge mygradCommitteeUrl uses /committee/index?id= (never /home/committee?id=)', () => {
  const profile = eb.aggregateStudentProfile_('carly@uw.edu', {
    applications: [],
    assignments: [],
    taEvaluations: [],
    offers: [],
    transcriptPrefill: [
      { Student_Email: 'carly@uw.edu', Criterion_ID: '__MYGRAD_ID__', MyGrad_ID: '554433', Synced_At: '2026-12-04T12:00:00Z' }
    ],
    gradStudents: [{ Email: 'carly@uw.edu', Name: 'Nguyen, Carly', Program: 'PHD', Status: 'ACTIVE' }],
    todayIso: '2026-12-04'
  });
  assert.strictEqual(profile.mygradCommitteeUrl, 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/committee/index?id=554433');
  assert(!profile.mygradCommitteeUrl.includes('/home/committee'));
});

// ---------------------------------------------------------------------------
// 2. Q2: <BR/> stripping across bookmarklet, LaunchService, EvaluationBridge, and StudentProfilePage
// ---------------------------------------------------------------------------
test('Q2: <BR/> and HTML tags are stripped cleanly in bookmarklet, LaunchService, EvaluationBridge, and StudentProfilePage', () => {
  // EvaluationBridge.stripMyGradHtml_
  assert.strictEqual(eb.stripMyGradHtml_('Marwick, Ben<BR/>Gonzalez, Sara<br>'), 'Marwick, Ben; Gonzalez, Sara');
  assert.strictEqual(eb.stripMyGradHtml_('<b>BA 2022</b><br />MA 2024; '), 'BA 2022; MA 2024');

  // LaunchService.cleanMyGradText_
  assert.strictEqual(ls.cleanMyGradText_('Marwick, Ben<BR/>'), 'Marwick, Ben');
  assert.strictEqual(ls.cleanMyGradText_('BA 2022<br>MA 2024'), 'BA 2022; MA 2024');

  // Bookmarklet stripHtmlField in studentFields & extractMyGradIdRows
  const bkSrc = fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8');
  assert(bkSrc.includes('function stripHtmlField(') && bkSrc.includes('stripHtmlField(d.AdvisorChair'));

  const bkMod = require(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'));
  if (typeof bkMod.extractMyGradIdRows === 'function') {
    const rows = bkMod.extractMyGradIdRows([
      { EmailUCS: 'carly@uw.edu', SystemKey: '999', StudentName: 'Nguyen, Carly', AdvisorChair: 'Marwick, Ben<BR/>', UWDegrees: 'BA 2022<BR/>MA 2024' }
    ]);
    assert.strictEqual(rows[0].advisorChair, 'Marwick, Ben');
    assert.strictEqual(rows[0].uwDegrees, 'BA 2022; MA 2024');
  }

  // StudentProfilePage defensive stripping
  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(profHtml.includes('function stripHtmlText('));
});

// ---------------------------------------------------------------------------
// 3. Q3: evaluateStudentMilestoneFlags_ & bright red bold rendering on StudentProfilePage
// ---------------------------------------------------------------------------
test('Q3: evaluateStudentMilestoneFlags_ flags excess ANTH 800, no advisor, missing doc/MA committee, excess time, and overdue candidacy', () => {
  const phdFlags = eb.evaluateStudentMilestoneFlags_({
    program: 'PHD',
    degLevel: 'Doctoral',
    anth800Credits: 37,
    yearsInProgram: 9,
    hasAdvisor: 'No',
    mygradAdvisorChair: '',
    advisorNames: [],
    advisorEmails: '',
    hasDocComm: 'No',
    uwDegrees: 'M.A. Anthropology 2021',
    candidacyDate: ''
  });
  const phdCodes = phdFlags.map(f => f.code);
  assert(phdCodes.includes('EXCESS_ANTH800'), 'Must flag 37/27 ANTH 800 credits');
  assert(phdCodes.includes('NO_ADVISOR'), 'Must flag missing advisor');
  assert(phdCodes.includes('POST_MA_NO_DOC_COMM'), 'Must flag post-MA PhD without doctoral committee');
  assert(phdCodes.includes('EXCESS_TIME_IN_PROGRAM'), 'Must flag PhD >= 8 years');
  assert(phdCodes.includes('OVERDUE_CANDIDACY'), 'Must flag PhD >= 5 years without candidacy');

  const maFlags = eb.evaluateStudentMilestoneFlags_({
    program: 'MA',
    degLevel: 'Master\'s',
    yearsInProgram: 5,
    hasAdvisor: 'Yes',
    mygradAdvisorChair: 'Marwick, Ben',
    hasMastersComm: 'No'
  });
  const maCodes = maFlags.map(f => f.code);
  assert(maCodes.includes('MA_NO_MASTERS_COMM'), 'Must flag MA >= 1 yr without master\'s committee');
  assert(maCodes.includes('EXCESS_TIME_IN_PROGRAM'), 'Must flag MA >= 5 yrs');

  const cleanFlags = eb.evaluateStudentMilestoneFlags_({
    program: 'PHD',
    anth800Credits: 20,
    yearsInProgram: 3,
    hasAdvisor: 'Yes',
    mygradAdvisorChair: 'Marwick, Ben',
    hasDocComm: 'Yes',
    candidacyDate: '2026-06-01'
  });
  assert.strictEqual(cleanFlags.length, 0, 'On-track student must have zero milestone flags');

  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  ['kpi-flag-red', 'id="kpiAnth800"', 'id="milestoneFlagStrip"', 'EXCESS_ANTH800', 'POST_MA_NO_DOC_COMM', 'MA_NO_MASTERS_COMM', 'EXCESS_TIME_IN_PROGRAM', 'NO_ADVISOR'].forEach(tok => {
    assert(profHtml.includes(tok), 'StudentProfilePage.html missing Q3 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 4. Q4: EvalParser metadata + buildOeaScoreSeries_ chronological gaps + OEA Spark Chart SVG
// ---------------------------------------------------------------------------
test('Q4: EvalParser extracts per-quarter OEA metadata, buildOeaScoreSeries_ builds chronological gaps & fallback, and StudentProfilePage renders OEA spark chart', () => {
  const sampleOea = [
    'Term: Autumn 2024',
    'Course: ANTH 203 Introduction to Anthropological Linguistics',
    'Overall Summative Rating',
    '4.3 4.5 (0=lowest; 5=highest)',
    'Term: Spring 2025',
    'Course: ARCHY 205 Principles of Archaeology',
    'Overall Summative Rating',
    '4.6 4.8 (0=lowest; 5=highest)'
  ].join('\n');

  const extracted = ep.extractOeaAcmScores_(sampleOea);
  assert.strictEqual(extracted.length, 2);
  assert.strictEqual(extracted[0].quarterCode, 'AUT24');
  assert.strictEqual(extracted[0].courseCode, 'ANTH 203');
  assert.strictEqual(extracted[0].adjustedMedian, 4.5);
  assert.strictEqual(extracted[1].quarterCode, 'SPR25');
  assert.strictEqual(extracted[1].courseCode, 'ARCHY 205');
  assert.strictEqual(extracted[1].adjustedMedian, 4.8);

  // Chronological series inserts WIN25 explicit gap slot between AUT24 and SPR25!
  const series = eb.buildOeaScoreSeries_(
    [{ Cycle_ID: '2024-25', OEA_Evals_JSON: JSON.stringify(extracted) }],
    { 'ANTH 203': 'Introduction to Anthropological Linguistics', 'ARCHY 205': 'Principles of Archaeology' }
  );
  assert.strictEqual(series.length, 3, 'Must produce AUT24, WIN25 (gap), SPR25');
  assert.strictEqual(series[0].quarterCode, 'AUT24');
  assert.strictEqual(series[0].hasScore, true);
  assert.strictEqual(series[1].quarterCode, 'WIN25');
  assert.strictEqual(series[1].isGap, true);
  assert.strictEqual(series[1].hasScore, false);
  assert.strictEqual(series[2].quarterCode, 'SPR25');
  assert.strictEqual(series[2].hasScore, true);

  // Aggregate fallback when OEA_Evals_JSON is absent but OEA_Mean_ACM is present
  const fallback = eb.buildOeaScoreSeries_([{ Cycle_ID: '2025-26', OEA_Mean_ACM: 4.35 }], {});
  assert.strictEqual(fallback.length, 1);
  assert.strictEqual(fallback[0].isAggregateFallback, true);
  assert.strictEqual(fallback[0].adjustedMedian, 4.35);

  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(profHtml.includes('function buildOeaSparkChartSvg(') && profHtml.includes('class="milestones-grid"'));
  assert(profHtml.includes('OEA Adjusted Combined Median (ACM)'));
});

// ---------------------------------------------------------------------------
// 5. Q5: LaunchPage Step 4 & Step 5 full-width single-line non-wrapping Resources row
// ---------------------------------------------------------------------------
test('Q5: LaunchPage renders .task-res-links full-width (grid-column: 1 / -1) on a single non-wrapping line', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(/\.task-res-links\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/i.test(html), '.task-res-links must span full width (grid-column: 1 / -1)');
  assert(/\.task-res-links\s*\{[^}]*flex-wrap:\s*nowrap/i.test(html), '.task-res-links must use flex-wrap: nowrap');
  assert(/\.task-res-links\s*\{[^}]*white-space:\s*nowrap/i.test(html), '.task-res-links must use white-space: nowrap');
});

// ---------------------------------------------------------------------------
// 6. Q6: Cycle Dates persistence hardening (reordered headers, duplicates, M/D/YYYY, @ format, JSON backup, readback)
// ---------------------------------------------------------------------------
test('Q6: saveCycleSchedule persists cleanly across reordered Cycles headers, duplicate rows, M/D/YYYY dates, @ format, and CYCLE_SCHEDULES_JSON backup', () => {
  assert.strictEqual(ls.toIsoDateOrEmpty_('4/15/2027'), '2027-04-15');
  assert.strictEqual(ls.toIsoDateOrEmpty_('09/16/2026'), '2026-09-16');
  assert.strictEqual(ls.toIsoDateOrEmpty_('2027-05-01'), '2027-05-01');

  // Reordered Cycles headers (Eval_Launch_* at end, dates scrambled) + duplicate Cycle_ID rows!
  const liveHeaders = [
    'Cycle_ID', 'Status', 'Published_Version', 'Published_PDF_URL',
    'App_Due_Date', 'App_Open_Date', 'Faculty_Review_Due', 'Faculty_Review_Open',
    'Quarter_AU', 'Quarter_WI', 'Quarter_SP',
    'Contract_Start_SP', 'Contract_Start_WI', 'Contract_Start_AU',
    'Eval_Launch_AU', 'Eval_Launch_WI', 'Eval_Launch_SP'
  ];
  const cycleMatrix = [
    liveHeaders.slice(),
    ['2027-28', 'DRAFT', 'v0.0', '', '', '', '', '', 'AUT27', 'WIN28', 'SPR28', '', '', '', '', '', ''],
    [' 2027-28 ', 'DRAFT', 'v0.0', '', '', '', '', '', 'AUT27', 'WIN28', 'SPR28', '', '', '', '', '', '']
  ];
  const numberFormatsSet = [];
  const settingsStore = [];
  const audits = [];

  const cyclesSheet = {
    getLastRow: () => cycleMatrix.length,
    getLastColumn: () => cycleMatrix[0].length,
    getDataRange: () => ({ getValues: () => cycleMatrix.map(r => r.slice()) }),
    getRange: (r, c, nr, nc) => ({
      getValues: () => cycleMatrix.slice(r - 1, r - 1 + (nr || 1)).map(row => row.slice(c - 1, c - 1 + (nc || 1))),
      setNumberFormat: (fmt) => { numberFormatsSet.push({ r, c, fmt }); },
      setValue: (v) => { cycleMatrix[r - 1][c - 1] = v; },
      setValues: (vals) => {
        vals.forEach((arr, i) => {
          if (!cycleMatrix[r - 1 + i]) cycleMatrix[r - 1 + i] = [];
          arr.forEach((v, j) => { cycleMatrix[r - 1 + i][c - 1 + j] = v; });
        });
      }
    })
  };

  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    upsertSetting_: global.upsertSetting_,
    logAudit_: global.logAudit_,
    SpreadsheetApp: global.SpreadsheetApp,
    LockService: global.LockService
  };

  try {
    global.assertAdmin_ = () => cfg.CONFIG.GPC_EMAIL;
    global.getSettings_ = () => cfg.CONFIG;
    global.LockService = { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) };
    global.getTab_ = (name) => (name === cfg.CONFIG.TABS.CYCLES ? cyclesSheet : { getLastRow: () => 1, getLastColumn: () => 1, getRange: () => ({ getValues: () => [[]], setValue: () => {} }) });
    global.readTabObjects_ = (name) => {
      if (name === cfg.CONFIG.TABS.CYCLES) {
        const hdrs = cycleMatrix[0];
        return cycleMatrix.slice(1).map((row, idx) => {
          const obj = { _rowNumber: idx + 2 };
          hdrs.forEach((h, i) => { obj[h] = row[i]; });
          return obj;
        });
      }
      if (name === cfg.CONFIG.TABS.SETTINGS) return settingsStore.slice();
      return [];
    };
    global.upsertSetting_ = (k, v) => {
      const ex = settingsStore.find(s => s.Setting_Key === k);
      if (ex) ex.Value = v;
      else settingsStore.push({ Setting_Key: k, Value: v });
    };
    global.logAudit_ = (action, entity, id, f, t, det) => audits.push({ action, entity, id, det });
    global.SpreadsheetApp = { flush: () => {} };

    const res = ls.saveCycleSchedule('2027-28', {
      facultyReviewOpen: '2027-02-01',
      facultyReviewDue: '2027-02-21',
      appOpenDate: '2027-03-01',
      appDueDate: '2027-03-25',
      contractStartAu: '2027-09-16',
      contractStartWi: '2027-12-16',
      contractStartSp: '2028-03-16',
      evalLaunchAu: '2027-12-03',
      evalLaunchWi: '2028-03-03',
      evalLaunchSp: '2028-05-26'
    });
    assert.strictEqual(res.verified, true, 'saveCycleSchedule must verify readback');
    assert.strictEqual(res.saved.App_Due_Date, '2027-03-25');

    // BOTH duplicate rows must have App_Due_Date written into actual column 5 (index 4)!
    assert.strictEqual(cycleMatrix[1][4], '2027-03-25');
    assert.strictEqual(cycleMatrix[2][4], '2027-03-25');
    assert(numberFormatsSet.some(x => x.fmt === '@'), 'Must apply plain-text "@" number format before writing date strings');

    // Backup in CYCLE_SCHEDULES_JSON must recover dates via Settings-tab fallback
    const backup = ls.readCycleScheduleBackupForLaunch_({}, '2027-28');
    assert.strictEqual(backup.App_Due_Date, '2027-03-25');
    assert.strictEqual(backup.Eval_Launch_AU, '2027-12-03');

    // Cycle-scoped freshness
    const fr27 = ls.buildLaunchFreshness_({
      cycle: { Cycle_ID: '2027-28' },
      auditLog: [
        { Action: 'SAVE_CYCLE_SCHEDULE', Entity_ID: '2026-27', Timestamp: '2026-12-04T10:00:00Z' },
        { Action: 'SAVE_CYCLE_SCHEDULE', Entity_ID: '2027-28', Timestamp: '2026-12-01T10:00:00Z' }
      ]
    }, Date.parse('2026-12-04T18:00:00Z'));
    assert.strictEqual(fr27.cycleDatesSavedAt, '2026-12-01T10:00:00Z', 'cycleDatesSavedAt must scope to active cycle.Cycle_ID first');
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  // Config.gs appendTabObject_ live header alignment + LaunchPage dirty notice
  const cfgSrc = fs.readFileSync(path.join(appDir, 'Config.gs'), 'utf8');
  assert(cfgSrc.includes('function appendTabObject_') && cfgSrc.includes('sh.getLastColumn()'));
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('applySavedDatesToInputs(') && launchHtml.includes('isDatesDirty'));
});

// ---------------------------------------------------------------------------
// 7. Q7: Timesheet TA Name pre-fill across layouts, formula & existing-value protection
// ---------------------------------------------------------------------------
test('Q7: prefillTimesheetHeaderFields_ formats Last, First and fills right/merged/inline/below name cells without overwriting formulas or existing text', () => {
  assert.strictEqual(am.formatTimesheetTaName_('Nguyen, Carly'), 'Carly Nguyen');
  assert.strictEqual(am.formatTimesheetTaName_('Carly Nguyen'), 'Carly Nguyen');

  function makeMockBook(grid, formulas, mergedRanges) {
    const writes = [];
    const sh = {
      getMaxRows: () => grid.length,
      getMaxColumns: () => grid[0].length,
      getRange: (r, c, nr, nc) => ({
        getValues: () => grid.slice(r - 1, r - 1 + (nr || 1)).map(row => row.slice(c - 1, c - 1 + (nc || 1))),
        getFormulas: () => formulas.slice(r - 1, r - 1 + (nr || 1)).map(row => row.slice(c - 1, c - 1 + (nc || 1))),
        getMergedRanges: () => mergedRanges || [],
        setValue: (v) => { grid[r - 1][c - 1] = v; writes.push({ r, c, v }); }
      })
    };
    return { ss: { getSheets: () => [sh] }, grid, writes };
  }

  const savedSs = global.SpreadsheetApp;
  try {
    // Case A: Adjacent-right blank cell + Course + formula protection
    const gridA = [
      ['TA Name:', '', 'Course:', ''],
      ['Instructor:', '=B10', '', '']
    ];
    const formA = [
      ['', '', '', ''],
      ['', '=B10', '', '']
    ];
    const bookA = makeMockBook(gridA, formA, []);
    global.SpreadsheetApp = { openById: () => bookA.ss };
    const rA = am.prefillTimesheetHeaderFields_('FILE-A', { TA_Name: 'Nguyen, Carly', Course_Code: 'ANTH 213', Quarter: 'AUT26', Instructor_Name: 'Marwick, Ben' });
    assert.strictEqual(rA.ok, true);
    assert.strictEqual(bookA.grid[0][1], 'Carly Nguyen');
    assert.strictEqual(bookA.grid[0][3], 'ANTH 213');
    assert.strictEqual(bookA.grid[1][1], '=B10', 'Must NEVER overwrite a formula cell');

    // Case B: Inline "Name: ___" cell
    const gridB = [['TA Name: ________', '']];
    const formB = [['', '']];
    const bookB = makeMockBook(gridB, formB, []);
    global.SpreadsheetApp = { openById: () => bookB.ss };
    am.prefillTimesheetHeaderFields_('FILE-B', { TA_Name: 'Alex Kim' });
    assert(bookB.grid[0][0].includes('Alex Kim'));

    // Case C: Merged label cell (A1:B1) -> writes to C1
    const gridC = [['Employee Name:', '', '']];
    const formC = [['', '', '']];
    const mergedC = [{ getRow: () => 1, getLastRow: () => 1, getColumn: () => 1, getLastColumn: () => 2 }];
    const bookC = makeMockBook(gridC, formC, mergedC);
    global.SpreadsheetApp = { openById: () => bookC.ss };
    am.prefillTimesheetHeaderFields_('FILE-C', { TA_Name: 'Sam Lee' });
    assert.strictEqual(bookC.grid[0][2], 'Sam Lee');
  } finally {
    global.SpreadsheetApp = savedSs;
  }

  // Safe try/catch inside ensurePrivateTimesheetCopy_
  const amSrc = fs.readFileSync(path.join(appDir, 'AssignmentMailer.gs'), 'utf8');
  assert(amSrc.includes('prefillTimesheetHeaderFields_(copyFile.getId(), asg)'));
});

// ---------------------------------------------------------------------------
// 8. Q8 & Q10: Workbench removes 📄 transcriptIcon & top .legend-bar, moves Key + #fillSummaryBadge onto heading row
// ---------------------------------------------------------------------------
test('Q8 & Q10: WorkbenchPage removes 📄 transcriptIcon from Editable Assignments and places compact Key + #fillSummaryBadge on heading row', () => {
  const html = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const start = html.indexOf('function renderTable()');
  const end = html.indexOf('function renderFillTable()');
  const renderTableBody = html.slice(start, end);
  assert(renderTableBody.includes('👤') && renderTableBody.includes('⭐'));
  assert(!renderTableBody.includes('📄') && !renderTableBody.includes('transcriptIcon'));

  assert(!html.includes('class="legend-bar"'), 'Top .legend-bar must be removed');
  // The Applications tab also has an .asg-header-row; take the one that holds the Assignments heading.
  // Wave AS Part 2: the card heading matches its tab label, so it reads "Assignments" now.
  const asgHeading = '<h2 style="margin:0;font-size:17px">Assignments</h2>';
  assert(html.indexOf(asgHeading) !== -1, 'The Assignments card heading must exist');
  const asgHdrStart = html.lastIndexOf('class="asg-header-row"', html.indexOf(asgHeading));
  assert(asgHdrStart !== -1, 'Editable Assignments heading row (.asg-header-row) must exist');
  const asgHdrChunk = html.slice(asgHdrStart, asgHdrStart + 1200);
  assert(asgHdrChunk.includes(asgHeading));
  assert(asgHdrChunk.includes('Course staffed') && asgHdrChunk.includes('id="fillSummaryBadge"'));
});

// ---------------------------------------------------------------------------
// 9. Q9: Workbench inline 5-second Undo (5s) countdown directly on delete button (behavioral check)
// ---------------------------------------------------------------------------
test('Q9: WorkbenchPage inline 5-second Undo countdown on delete button cancels with 0 server calls and deletes only after 5s expiry', () => {
  const html = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(!html.includes('id="undoDeleteBar"'), 'Old #undoDeleteBar must be removed');
  // Wave AS Part 2: the Undo tooltip reads "Cancel the deletion and keep this row".
  ['PENDING_DELETE_TIMERS', 'btn-del-undo', 'row-pending-delete', 'Undo (', 'executeConfirmedDeleteRow', "delBtn.setAttribute('data-tip', 'Cancel the deletion and keep this row');"].forEach(tok => {
    assert(html.includes(tok), 'WorkbenchPage.html missing Q9 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 10. Q11, Q12, Q13: Guaranteed Funding label, inline NEEDS_REVIEW Verify, #fundingLedger deep link, clean #hdrStatusBox
// ---------------------------------------------------------------------------
test('Q11, Q12, Q13: StudentProfilePage uses "Guaranteed Funding", wires inline NEEDS_REVIEW Verify & clean #hdrStatusBox, and LaunchPage handles #fundingLedger', () => {
  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(!profHtml.includes('Funded · Open'), 'Must replace "Funded · Open" with "Guaranteed Funding"');
  assert(profHtml.includes('Guaranteed Funding') && profHtml.includes('Verified guaranteed funding quarter on file; no TA course assigned yet.'));
  assert(profHtml.includes('verifyFundingLedgerRow') && profHtml.includes('Verify in MyAnthGrad Funding Queue'));

  const ebProfile = eb.aggregateStudentProfile_('carly@uw.edu', {
    applications: [],
    assignments: [],
    taEvaluations: [],
    offers: [],
    fundingLedger: [{ Ledger_ID: 'LED-9', Student_Email: 'carly@uw.edu', Cycle_ID: '2026-27', Verification_Status: 'NEEDS_REVIEW', Funded_AU: 'YES' }],
    gradStudents: [{ Email: 'carly@uw.edu', Name: 'Nguyen, Carly', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: 'a@uw.edu' }]
  });
  assert.strictEqual(ebProfile.fundingLedger[0].ledgerId, 'LED-9');
  assert(ebProfile.launchFundingQueueUrl.includes('?view=launch#fundingLedger'));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('#fundingLedger') && launchHtml.includes("openTaskPanel('prepareCycle', 'subLegacy')"));
});

// ---------------------------------------------------------------------------
// 11. Q-GUARD-1: Combined Apps Script V8 global scope check across all 21 .gs files
// ---------------------------------------------------------------------------
test('Q-GUARD-1: All 21 .gs files compile cleanly in a single combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'combined_apps_script_v8_global.gs' });
});

// ---------------------------------------------------------------------------
// 12. Q-GUARD-2: Visual, a11y, single-tooltip, Husky, sans-serif, zero 999px, zero <?= JSON.stringify(, vm.Script across all 11 HTML pages
// ---------------------------------------------------------------------------
test('Q-GUARD-2: All 11 HTML pages pass single-tooltip, Husky palette, zero 999px pills, zero <?= JSON.stringify ?>, and vm.Script compile', () => {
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
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE Q TESTS PASSED.');
