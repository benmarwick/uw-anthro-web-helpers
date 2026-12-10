#!/usr/bin/env node
'use strict';

/**
 * Wave AI Verification Suite:
 *   - AI1: Degree Milestones layout (#anth800BarGroup stacked beneath 5 full-width nodes)
 *          & 2-row OEA ACM x-axis labels (.oea-axis-row1 / .oea-axis-row2, >=54px slots)
 *   - AI5: OEA PDF links & #btnReparseOea on the same horizontal flex row (.oea-actions-row)
 *          across empty, fallback, and populated states
 *   - AI2: Blank-email waitlist promotion (WIN27 ANTH 215, Kelly Van Acker) via workbook name
 *          fallback + Ranked_Applicants.Email backfill, #poolDecisionEmailField modal prompt,
 *          and escJsAttr() \r/\n escaping
 *   - AI3: Deterministic student deduplication under a single quarter+course (WIN27 ANTH 361,
 *          Leimamo Wase) across dedupeRankedApplicantsByCourseQuarter_, runAllocationAlgorithm_,
 *          computeWorkbenchAnalytics_, getWorkbenchData, and client-side dedupeCourseRankedCandidates
 *   - AI4: End-to-end promotion of Zdena to Slot #1 of ANTH 377 with reordered live Row 1
 *          Assignments & Ranked_Applicants headers + prior DECLINED row + displaced TA sync,
 *          reloading via getWorkbenchData + renderFillTable() -> "Assigned Slot #1 [PROPOSED]"
 *   - Guard 1: Combined Apps Script V8 global-scope compile across all 60 .gs files (3 apps)
 *   - Guard 2: Strict visual, a11y, security & vm.Script guards across 17 HTML pages (12 TA + 5 Grad Review)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const appDir = path.resolve(__dirname, '..');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow', 'app');
const taEvalDir = path.join(repoRoot, 'ta-evaluation-workflow');

const cfg = require(path.join(appDir, 'Config.gs'));
const rankEng = require(path.join(appDir, 'RankingEngine.gs'));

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

function createInMemorySheet(headers, initialRows) {
  const rows = [headers.slice()];
  (initialRows || []).forEach(obj => {
    rows.push(headers.map(h => (obj && obj[h] !== undefined && obj[h] !== null ? obj[h] : '')));
  });
  return {
    _rows: rows,
    getLastRow: () => rows.length,
    getLastColumn: () => rows[0].length,
    getDataRange: () => ({
      getValues: () => rows.map(r => r.slice())
    }),
    getRange: (r, c, numR, numC) => {
      const rr = numR || 1;
      const cc = numC || 1;
      return {
        getValues: () => {
          const out = [];
          for (let i = 0; i < rr; i++) {
            const rowArr = rows[r - 1 + i] || new Array(rows[0].length).fill('');
            out.push(rowArr.slice(c - 1, c - 1 + cc));
          }
          return out;
        },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            while (rows.length < r + i) rows.push(new Array(rows[0].length).fill(''));
            for (let j = 0; j < vals[i].length; j++) {
              rows[r - 1 + i][c - 1 + j] = vals[i][j];
            }
          }
        },
        setValue: (v) => {
          while (rows.length < r) rows.push(new Array(rows[0].length).fill(''));
          rows[r - 1][c - 1] = v;
        }
      };
    },
    appendRow: (arr) => {
      rows.push(arr.slice());
    },
    deleteRow: (rowNum) => {
      if (rowNum >= 2 && rowNum <= rows.length) rows.splice(rowNum - 1, 1);
    },
    toObjects: () => {
      const hdrs = rows[0];
      const out = [];
      for (let i = 1; i < rows.length; i++) {
        const obj = { _rowNumber: i + 1 };
        hdrs.forEach((h, idx) => { obj[h] = rows[i][idx]; });
        out.push(obj);
      }
      return out;
    }
  };
}

function buildTaServiceVm(sheetsByName, settingsOverrides) {
  const settings = Object.assign({}, cfg.CONFIG, {
    ACTIVE_CYCLE_ID: '2026-27',
    GPC_EMAIL: 'gpc@uw.edu',
    ADVISOR_EMAIL: 'gpa@uw.edu',
    SAFE_MODE_EMAIL_ONLY: true
  }, settingsOverrides || {});
  const auditLogs = [];

  const ctx = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'gpc@uw.edu',
    assertUwUser_: () => 'gpc@uw.edu',
    isAdminEmail_: () => true,
    getSettings_: () => settings,
    getAppUrl_: () => 'https://script.google.com/exec',
    getActiveCycleRow_: () => {
      const cycSheet = sheetsByName[cfg.CONFIG.TABS.CYCLES];
      const cycs = cycSheet ? cycSheet.toObjects() : [];
      return cycs.find(c => String(c.Cycle_ID || '').trim() === settings.ACTIVE_CYCLE_ID) || {
        Cycle_ID: settings.ACTIVE_CYCLE_ID,
        Academic_Year: '2026-27',
        Status: 'ACTIVE',
        Published_Version: 'v1.0'
      };
    },
    getTab_: (name) => {
      if (!sheetsByName[name]) {
        const schema = cfg.SHEET_SCHEMAS_[name] || ['ID'];
        sheetsByName[name] = createInMemorySheet(schema, []);
      }
      return sheetsByName[name];
    },
    readLiveForecastRows_: () => (settingsOverrides && settingsOverrides._forecastRows) || [],
    readTabObjects_: (name) => (sheetsByName[name] ? sheetsByName[name].toObjects() : []),
    appendTabObject_: (name, obj) => {
      const sh = ctx.getTab_(name);
      const hdrs = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      sh.appendRow(hdrs.map(h => (obj[h] !== undefined && obj[h] !== null ? obj[h] : '')));
    },
    logAudit_: (action, entity, id, oldV, newV, meta) => auditLogs.push({ action, entity, id, oldV, newV, meta }),
    upsertSetting_: (k, v) => { settings[k] = v; },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: { flush: () => {} },
    Utilities: { getUuid: () => 'uuid-' + Math.random().toString(36).slice(2, 10) },
    console
  };
  vm.createContext(ctx);
  // Load FundingParser.gs + RankingEngine.gs + StudentAppService.gs together so live helpers run identically to Apps Script V8
  vm.runInContext(fs.readFileSync(path.join(appDir, 'FundingParser.gs'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'RankingEngine.gs'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8'), ctx);
  return { ctx, auditLogs, settings };
}

function loadProfilePageHelpers() {
  const { html, script } = extractInlineScript(path.join(appDir, 'StudentProfilePage.html'));
  const vmCtx = {
    LAST_OEA_PARSE_STATUS: '',
    LAST_OEA_PARSE_MSG: '',
    document: {
      getElementById: (id) => (id === 'main' ? { dataset: { email: '', token: '' } } : null),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    window: { addEventListener: () => {}, location: { search: '' } },
    google: { script: { run: { withSuccessHandler: () => ({ withFailureHandler: () => ({ getUnifiedStudentProfile: () => {} }) }) } } },
    console
  };
  vm.createContext(vmCtx);
  vm.runInContext(script, vmCtx);
  return { html, vmCtx };
}

function loadWorkbenchVm(wbData) {
  const { html, script } = extractInlineScript(path.join(appDir, 'WorkbenchPage.html'));
  const elMap = {};
  function makeEl(id, initVal) {
    const classes = new Set();
    const attrs = {};
    return {
      id,
      value: initVal !== undefined ? initVal : '',
      innerHTML: '',
      textContent: '',
      style: { display: '' },
      disabled: false,
      focused: false,
      focus() { this.focused = true; },
      classList: {
        add: (...cs) => cs.forEach(c => classes.add(c)),
        remove: (...cs) => cs.forEach(c => classes.delete(c)),
        contains: (c) => classes.has(c),
        toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (f ? classes.add(c) : classes.delete(c)))
      },
      getAttribute: (k) => (attrs[k] !== undefined ? attrs[k] : ''),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      querySelector: () => null,
      querySelectorAll: () => []
    };
  }
  const defaults = {
    fillQuarterFilter: 'ALL',
    fillPrefixFilter: 'ALL',
    fillStatusFilter: 'ALL',
    fillSearch: '',
    tabCntFill: '',
    fillTallyLine: '',
    fillTable: '',
    poolDecisionP37Warn: '',
    poolDecisionSummary: '',
    poolDecisionEmailField: '',
    poolDecisionEmail: '',
    poolDecisionReason: '',
    poolDecisionStatus: '',
    poolDecisionModal: '',
    actionBanner: ''
  };
  Object.keys(defaults).forEach(k => { elMap[k] = makeEl(k, defaults[k]); });

  const serverCalls = [];
  const runProxy = new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'withSuccessHandler' || prop === 'withFailureHandler') return () => runProxy;
      return (...args) => { serverCalls.push({ fn: String(prop), args }); };
    }
  });

  const vmCtx = {
    document: {
      getElementById: (id) => elMap[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    window: { addEventListener: () => {}, location: { search: '' } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    google: { script: { run: runProxy } },
    setTimeout: () => 1,
    clearTimeout: () => {},
    console
  };
  vm.createContext(vmCtx);
  vm.runInContext(script, vmCtx);
  if (wbData) {
    vmCtx.__WB_INIT__ = wbData;
    vm.runInContext('WB = __WB_INIT__;', vmCtx);
  }
  return { html, vmCtx, elMap, makeEl, serverCalls };
}

console.log('Running Wave AI Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AI1: Degree Milestones Layout & 2-Row OEA ACM X-Axis Labels
// ---------------------------------------------------------------------------
test('AI1: buildMilestoneTrackSvg stacks #anth800BarGroup cleanly beneath 5 full-width nodes; buildOeaSparkChartSvg renders 2-row x-axis labels (>=54px slots) for 11 evals', () => {
  const { vmCtx } = loadProfilePageHelpers();
  const milestoneSvg = vmCtx.buildMilestoneTrackSvg({
    entryQuarter: 'AUT21',
    hasAdvisor: 'Yes',
    mygradAdvisorChair: 'Ben Fitzhugh, Doc Chair',
    uwDegrees: 'M.A. Anthropology',
    hasDocComm: 'Yes',
    candidacyDate: '2024-05-15',
    anth800Credits: 18,
    yearsInProgram: 5
  }, 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=999');

  assert(milestoneSvg.includes('id="milestoneSvg"'), 'Must render #milestoneSvg');
  assert(milestoneSvg.includes('viewBox="0 0 560 142"'), 'Milestone SVG must use expanded 560x142 viewBox');

  // Verify 5 circles span full width with >= 100px horizontal separation (x = 48, 164, 280, 396, 512)
  const cxMatches = Array.from(milestoneSvg.matchAll(/<circle cx="(\d+)" cy="24"/g)).map(m => Number(m[1]));
  assert.deepStrictEqual(cxMatches, [48, 164, 280, 396, 512], '5 milestone nodes must span full width at 116px intervals');
  for (let i = 1; i < cxMatches.length; i++) {
    assert(cxMatches[i] - cxMatches[i - 1] >= 100, 'Adjacent milestone nodes must have >= 100px spacing');
  }

  // Verify divider at y=76 and #anth800BarGroup strictly below milestone labels (y=46, y=61)
  assert(milestoneSvg.includes('y1="76" x2="540" y2="76"'), 'Must include horizontal divider at y=76 separating milestones from ANTH 800 bar');
  const anthIdx = milestoneSvg.indexOf('id="anth800BarGroup"');
  assert(anthIdx !== -1, 'Must preserve #anth800BarGroup');
  const anthChunk = milestoneSvg.slice(anthIdx);
  const anthYs = Array.from(anthChunk.matchAll(/\by="(\d+)"/g)).map(m => Number(m[1]));
  assert(anthYs.length >= 4 && anthYs.every(y => y > 76), 'Every ANTH 800 label/bar y-coordinate must be strictly beneath divider y=76 (got ' + JSON.stringify(anthYs) + ')');
  assert(anthChunk.includes('ANTH 800 CREDITS') && anthChunk.includes('18 / 27 credits'), 'Must show ANTH 800 CREDITS label and credit tally');

  // Verify 11-evaluation OEA spark bar chart renders 2-row x-axis labels with >= 54px per slot
  const elevenEvals = [
    { quarterCode: 'AUT23', courseCode: 'ANTH 101', section: 'AA', adjustedMedian: 4.5, hasScore: true },
    { quarterCode: 'WIN24', courseCode: 'ANTH 202', section: 'AB', adjustedMedian: 4.6, hasScore: true },
    { quarterCode: 'SPR24', courseCode: 'ARCHY 205', section: 'A', adjustedMedian: 4.4, hasScore: true },
    { quarterCode: 'AUT24', courseCode: 'ANTH 215', section: 'AC', adjustedMedian: 4.7, hasScore: true },
    { quarterCode: 'WIN25', courseCode: 'BIO A 201', section: 'AD', adjustedMedian: 4.3, hasScore: true },
    { quarterCode: 'SPR25', courseCode: 'ANTH 304', section: 'A', adjustedMedian: 4.8, hasScore: true },
    { quarterCode: 'AUT25', courseCode: 'ANTH 202', section: 'AE', adjustedMedian: 4.6, hasScore: true },
    { quarterCode: 'WIN26', courseCode: 'ANTH 377', section: 'A', adjustedMedian: 4.9, hasScore: true },
    { quarterCode: 'SPR26', courseCode: 'ARCHY 105', section: 'AB', adjustedMedian: 4.5, hasScore: true },
    { quarterCode: 'AUT26', courseCode: 'ANTH 209', section: 'AC', adjustedMedian: 4.7, hasScore: true },
    { quarterCode: 'WIN27', courseCode: 'ANTH 361', section: 'A', adjustedMedian: 4.8, hasScore: true }
  ];
  const oeaHtml = vmCtx.buildOeaSparkChartSvg(elevenEvals, 4.62, {}, ['FILE-1']);
  assert(oeaHtml.includes('class="oea-chart-scroll"'), 'Must wrap wide OEA chart in .oea-chart-scroll');
  const vbMatch = oeaHtml.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert(vbMatch, 'OEA SVG must define viewBox');
  const svgW = Number(vbMatch[1]);
  const svgH = Number(vbMatch[2]);
  assert(svgW >= 26 + 10 + 11 * 54, '11-eval OEA chart must allocate >= 54px per slot (got width=' + svgW + ')');
  assert(svgH >= 90, 'OEA SVG height must accommodate 2-row x-axis labels (got height=' + svgH + ')');

  const row1Labels = Array.from(oeaHtml.matchAll(/class="oea-axis-row1"[^>]*>([^<]+)</g)).map(m => m[1]);
  const row2Labels = Array.from(oeaHtml.matchAll(/class="oea-axis-row2"[^>]*>([^<]+)</g)).map(m => m[1]);
  assert.strictEqual(row1Labels.length, 11, 'Must render 11 Row 1 course labels');
  assert.strictEqual(row2Labels.length, 11, 'Must render 11 Row 2 quarter labels');
  assert(row1Labels.includes('ANTH 202') && row2Labels.includes('AUT 25 AE'), 'Row 1 must hold course code and Row 2 must hold quarter + section');
  row1Labels.concat(row2Labels).forEach(lbl => {
    assert(lbl.length <= 10, 'Every x-axis label must be <= 10 chars to prevent overlap (got "' + lbl + '")');
  });
});

// ---------------------------------------------------------------------------
// 2. AI5: Inline Horizontal OEA PDF Link + Parse Button Row
// ---------------------------------------------------------------------------
test('AI5: buildOeaSparkChartSvg places Open OEA PDF link(s) and #btnReparseOea on one inline flex row (.oea-actions-row) across empty, fallback, and populated states', () => {
  const { vmCtx } = loadProfilePageHelpers();

  function assertSingleInlineRow(html, expectReparseBtn, label) {
    const rowMatch = html.match(/<div class="oea-pdf-links oea-actions-row" style="([^"]+)">([\s\S]*?)<\/div>/);
    assert(rowMatch, label + ': must render .oea-pdf-links.oea-actions-row container');
    assert(rowMatch[1].includes('display:flex') && rowMatch[1].includes('align-items:center'), label + ': container must be horizontal flex row');
    assert(rowMatch[2].includes('Open OEA PDF ↗') || rowMatch[2].includes('OEA PDF 1 ↗'), label + ': container must include OEA PDF link(s)');
    if (expectReparseBtn) {
      assert(rowMatch[2].includes('id="btnReparseOea"') && rowMatch[2].includes('Parse OEA PDFs for per-quarter bars'),
        label + ': container must include #btnReparseOea on the exact same inline flex row');
    } else {
      assert(!rowMatch[2].includes('id="btnReparseOea"'), label + ': populated per-quarter chart should not render fallback reparse button');
    }
  }

  // State 1: Empty (no scores yet, 1 uploaded PDF)
  const emptyHtml = vmCtx.buildOeaSparkChartSvg([], '', {}, ['DRIVE-EMPTY-1']);
  assertSingleInlineRow(emptyHtml, true, 'Empty state');

  // State 2: Aggregate fallback (cycle mean ACM only, 2 uploaded PDFs)
  const fallbackHtml = vmCtx.buildOeaSparkChartSvg([], 4.55, {}, ['DRIVE-FB-1', 'DRIVE-FB-2']);
  assertSingleInlineRow(fallbackHtml, true, 'Aggregate fallback state');
  assert(fallbackHtml.includes('OEA PDF 1 ↗') && fallbackHtml.includes('OEA PDF 2 ↗'), 'Multi-PDF fallback must render both links inline');

  // State 3: Populated per-quarter bars (1 uploaded PDF)
  const populatedHtml = vmCtx.buildOeaSparkChartSvg(
    [{ quarterCode: 'AUT25', courseCode: 'ANTH 202', section: 'A', adjustedMedian: 4.7, hasScore: true }],
    4.7,
    {},
    ['DRIVE-POP-1']
  );
  assertSingleInlineRow(populatedHtml, false, 'Populated state');
});

// ---------------------------------------------------------------------------
// 3. AI2: Blank-Email Waitlist Promotion Fallback, Backfill, Modal Prompt & escJsAttr
// ---------------------------------------------------------------------------
test('AI2: Promoting blank-email waitlisted candidate (WIN27 ANTH 215, Kelly Van Acker) resolves email via workbook fallback, backfills Ranked_Applicants.Email, prompts modal when truly absent & escapes newlines in escJsAttr', () => {
  const sheets = {
    Cycles: createInMemorySheet(cfg.SHEET_SCHEMAS_.Cycles, [
      { Cycle_ID: '2026-27', Academic_Year: '2026-27', Status: 'ACTIVE', Published_Version: 'v1.0' }
    ]),
    Applications: createInMemorySheet(cfg.SHEET_SCHEMAS_.Applications, [
      { Cycle_ID: '2026-27', Student_Email: 'kellyva@uw.edu', First_Name: 'Kelly', Last_Name: 'Van Acker', Program: 'PhD', Status: 'SUBMITTED' }
    ]),
    Ranked_Applicants: createInMemorySheet(cfg.SHEET_SCHEMAS_.Ranked_Applicants, [
      {
        Cycle_ID: '2026-27', Quarter: 'WIN27', Course: 'ANTH 215', Rank: 2,
        Applicant_Name: 'Kelly Van Acker', Email: '', Program: 'PhD',
        Appointment_Status: 'Waitlist', Credential_Strength: 'Satisfies', Guaranteed_Funding: 'Yes'
      }
    ]),
    Assignments: createInMemorySheet(cfg.SHEET_SCHEMAS_.Assignments, []),
    Assignment_Decision_Log: createInMemorySheet(cfg.SHEET_SCHEMAS_.Assignment_Decision_Log, []),
    Courses: createInMemorySheet(cfg.SHEET_SCHEMAS_.Courses, [
      { Course_Code: 'ANTH 215', Title: 'Introduction to Medical Anthropology' }
    ]),
    Student_Funding_Ledger: createInMemorySheet(cfg.SHEET_SCHEMAS_.Student_Funding_Ledger, []),
    Student_TA_History: createInMemorySheet(cfg.SHEET_SCHEMAS_.Student_TA_History, []),
    Incoming_Students: createInMemorySheet(cfg.SHEET_SCHEMAS_.Incoming_Students, [])
  };

  const { ctx } = buildTaServiceVm(sheets);

  // Promote Kelly Van Acker with blank taEmail in payload (exactly reproducing the WIN27 ANTH 215 bug)
  const res = ctx.updateRankedCandidateStatus({
    cycleId: '2026-27',
    courseCode: 'ANTH 215',
    quarter: 'WIN27',
    taEmail: '',
    taName: 'Kelly Van Acker',
    action: 'ASSIGN_SLOT',
    slotIndex: 1,
    reasonNote: 'Promoted from waitlist to fill Slot #1'
  });

  assert.strictEqual(res.ok, true, 'Blank-email waitlist promotion must succeed via name fallback');
  const asgRows = sheets.Assignments.toObjects();
  assert.strictEqual(asgRows.length, 1);
  assert.strictEqual(asgRows[0].TA_Email, 'kellyva@uw.edu');
  assert.strictEqual(asgRows[0].Assignment_Status, 'PROPOSED');
  assert.strictEqual(Number(asgRows[0].Slot_Index), 1);

  const rankedRows = sheets.Ranked_Applicants.toObjects();
  assert.strictEqual(rankedRows[0].Email, 'kellyva@uw.edu', 'Must backfill Ranked_Applicants.Email on promotion');
  assert.strictEqual(rankedRows[0].Appointment_Status, 'Appoint');

  // Truly missing student with no email anywhere returns actionable error
  assert.throws(() => {
    ctx.updateRankedCandidateStatus({
      cycleId: '2026-27',
      courseCode: 'ANTH 215',
      quarter: 'WIN27',
      taEmail: '',
      taName: 'Ghost Candidate',
      action: 'ASSIGN_SLOT',
      slotIndex: 2,
      reasonNote: 'Trying to assign'
    });
  }, /No UW email is on file for Ghost Candidate/i, 'Genuinely missing email must return actionable guidance');

  // Client-side WorkbenchPage checks: escJsAttr escapes \r and \n; #poolDecisionEmailField opens when email missing
  const { vmCtx, elMap, makeEl } = loadWorkbenchVm({
    cycle: { Cycle_ID: '2026-27' },
    applications: [],
    studentRosterOptions: [],
    assignments: [],
    rankedApplicants: [],
    policy37BlockingByEmail: {}
  });
  const escaped = vmCtx.escJsAttr("O'Brien\r\nLine2");
  assert(escaped.includes("\\&#39;") && escaped.includes('\\r') && escaped.includes('\\n'),
    'escJsAttr must escape single quote, CR, and LF (got ' + escaped + ')');

  const sel = makeEl('poolSel_test', '1');
  sel.setAttribute('data-initial-val', '__CURRENT_WAITLIST__');
  elMap.poolSel_test = sel;
  vmCtx.openPoolDecisionModal('ANTH 215', 'WIN27', '', 'Ghost Candidate', 'PhD', 'Satisfies', 'No', 'poolSel_test', null);
  assert.strictEqual(elMap.poolDecisionEmailField.style.display, 'block', 'Modal must reveal #poolDecisionEmailField when email is missing');
  assert.strictEqual(elMap.poolDecisionModal.classList.contains('open'), true);

  // Submitting without email shows inline error and does not crash
  elMap.poolDecisionReason.value = 'Needed for section';
  vmCtx.confirmPoolDecision(null);
  assert(elMap.poolDecisionStatus.textContent.includes('@uw.edu'), 'Must prompt for @uw.edu email before calling server');
});

// ---------------------------------------------------------------------------
// 4. AI3: Duplicate Student Deduplication (WIN27 ANTH 361, Leimamo Wase)
// ---------------------------------------------------------------------------
test('AI3: Duplicate student rows under WIN27 ANTH 361 (Leimamo Wase) deduplicate deterministically across dedupeRankedApplicantsByCourseQuarter_, runAllocationAlgorithm_, computeWorkbenchAnalytics_, getWorkbenchData, and client-side dedupeCourseRankedCandidates', () => {
  // 1. Direct dedupeRankedApplicantsByCourseQuarter_ with blank-email, uppercase email, and "Last, First" variants
  const dupRows = [
    {
      Cycle_ID: '2026-27', Quarter: 'WIN27', Course: 'ANTH 361', Rank: 4,
      Applicant_Name: 'Leimamo Wase', Email: '', Program: 'PhD',
      Appointment_Status: 'Waitlist', Credential_Strength: 'Relevant to',
      Eligibility_Reasons: 'Coursework match', Guaranteed_Funding: 'No'
    },
    {
      Cycle_ID: '2026-27', Quarter: 'WIN 27', Course: 'ANTH361', Rank: 2,
      Applicant_Name: 'Wase, Leimamo', Email: 'LWASE@UW.EDU', Program: 'PhD',
      Appointment_Status: 'Appoint', Credential_Strength: 'Prior TA History',
      Eligibility_Reasons: 'Prior TA in ANTH 361', Guaranteed_Funding: 'Yes'
    },
    {
      Cycle_ID: '2026-27', Quarter: 'WIN27', Course: 'ANTH 361', Rank: 3,
      Applicant_Name: 'Other Student', Email: 'other@uw.edu', Program: 'MA',
      Appointment_Status: 'Waitlist', Credential_Strength: 'Satisfies',
      Eligibility_Reasons: 'Core prereq', Guaranteed_Funding: 'No'
    }
  ];
  const deduped = rankEng.dedupeRankedApplicantsByCourseQuarter_(dupRows, []);
  assert.strictEqual(deduped.length, 2, 'Leimamo Wase duplicates must collapse to 1 row (+ Other Student = 2)');
  const leimamo = deduped.find(r => /wase/i.test(r.Applicant_Name));
  assert(leimamo, 'Must preserve Leimamo Wase row');
  assert.strictEqual(String(leimamo.Email).toLowerCase(), 'lwase@uw.edu', 'Must keep non-empty email');
  assert.strictEqual(leimamo.Appointment_Status, 'Appoint', 'Must keep highest-priority Appoint row');
  assert.strictEqual(leimamo.Guaranteed_Funding, 'Yes', 'Must preserve Guaranteed_Funding=Yes');
  assert(leimamo.Eligibility_Reasons.includes('Prior TA in ANTH 361') && leimamo.Eligibility_Reasons.includes('Coursework match'),
    'Must merge unique Eligibility_Reasons from duplicate rows');

  // 2. runAllocationAlgorithm_ deduplicates multi-section forecast + duplicate Applications rows
  const algoOut = rankEng.runAllocationAlgorithm_(
    [
      {
        email: 'lwase@uw.edu', emailLower: 'lwase@uw.edu', name: 'Leimamo Wase',
        program: 'PhD', isEligible: true, timestampMs: 1000,
        availability: { AU: false, WI: true, SP: false },
        funded: { AU: false, WI: false, SP: false },
        eligibilityMap: { ANTH361: { strength: 'Satisfies', reasons: ['Coursework match'] } }
      },
      {
        email: 'LWASE@UW.EDU', emailLower: 'lwase@uw.edu', name: 'Wase, Leimamo',
        program: 'PhD', isEligible: true, timestampMs: 2000,
        availability: { AU: false, WI: true, SP: false },
        funded: { AU: false, WI: true, SP: false },
        eligibilityMap: { ANTH361: { strength: 'Prior TA History', reasons: ['Prior TA in ANTH 361'] } }
      }
    ],
    [
      { quarterKey: 'WI', quarterLabel: 'WIN27', displayCode: 'ANTH 361', normalizedCode: 'ANTH361', tasNeeded: 1 },
      { quarterKey: 'WI', quarterLabel: 'WIN27', displayCode: 'ANTH 361', normalizedCode: 'ANTH361', tasNeeded: 1 }
    ]
  );
  const algoWase = (algoOut.rankedResults || []).filter(r => /wase/i.test(r.applicantName || r.Applicant_Name || '') && /361/.test(r.course || r.Course || ''));
  assert.strictEqual(algoWase.length, 1, 'runAllocationAlgorithm_ must emit exactly 1 ranked row for Leimamo Wase in WIN27 ANTH 361 (got ' + algoWase.length + ')');

  // 3. computeWorkbenchAnalytics_ counts deduplicated eligible pool accurately
  const sheets = {
    Cycles: createInMemorySheet(cfg.SHEET_SCHEMAS_.Cycles, [{ Cycle_ID: '2026-27', Academic_Year: '2026-27', Status: 'ACTIVE' }]),
    Applications: createInMemorySheet(cfg.SHEET_SCHEMAS_.Applications, [
      { Cycle_ID: '2026-27', Student_Email: 'lwase@uw.edu', First_Name: 'Leimamo', Last_Name: 'Wase', Program: 'PhD', Status: 'SUBMITTED' }
    ]),
    Ranked_Applicants: createInMemorySheet(cfg.SHEET_SCHEMAS_.Ranked_Applicants, dupRows),
    Assignments: createInMemorySheet(cfg.SHEET_SCHEMAS_.Assignments, []),
    Courses: createInMemorySheet(cfg.SHEET_SCHEMAS_.Courses, [{ Course_Code: 'ANTH 361', Title: 'Anthropology of Food' }]),
    Assignment_Decision_Log: createInMemorySheet(cfg.SHEET_SCHEMAS_.Assignment_Decision_Log, []),
    Student_Funding_Ledger: createInMemorySheet(cfg.SHEET_SCHEMAS_.Student_Funding_Ledger, []),
    Student_TA_History: createInMemorySheet(cfg.SHEET_SCHEMAS_.Student_TA_History, []),
    Incoming_Students: createInMemorySheet(cfg.SHEET_SCHEMAS_.Incoming_Students, [])
  };
  const { ctx } = buildTaServiceVm(sheets);
  const analytics = ctx.computeWorkbenchAnalytics_(
    [],
    [],
    [{ quarterKey: 'WI', quarterLabel: 'WIN27', displayCode: 'ANTH 361', normalizedCode: 'ANTH361', tasNeeded: 1 }],
    { Cycle_ID: '2026-27', Academic_Year: '2026-27' },
    dupRows
  );
  const fill361 = (analytics.courseFill || []).find(c => c.course === 'ANTH 361' && c.quarter === 'WIN27');
  assert(fill361, 'Analytics must include WIN27 ANTH 361');
  assert.strictEqual(fill361.eligible, 2, 'Deduplicated eligible count must be 2 (not 3)');

  // 4. getWorkbenchData returns deduplicated rankedApplicants with backfilled email
  const wb = ctx.getWorkbenchData('2026-27');
  const wbWase = (wb.rankedApplicants || []).filter(r => /wase/i.test(r.Applicant_Name));
  assert.strictEqual(wbWase.length, 1, 'getWorkbenchData must return 1 deduplicated row for Leimamo Wase');
  assert.strictEqual(String(wbWase[0].Email).toLowerCase(), 'lwase@uw.edu');

  // 5. Client-side dedupeCourseRankedCandidates()
  const { vmCtx } = loadWorkbenchVm(wb);
  const clientDeduped = vmCtx.dedupeCourseRankedCandidates(dupRows, [], ['PROPOSED', 'ACTIVE'], { 'leimamo wase': 'lwase@uw.edu' });
  assert.strictEqual(clientDeduped.length, 2, 'Client-side dedupeCourseRankedCandidates must collapse duplicate Leimamo Wase rows to 1 (+ Other Student = 2)');
});

// ---------------------------------------------------------------------------
// 5. AI4: End-to-End Promotion with Reordered Live Headers + Prior DECLINED Row + Displaced TA
// ---------------------------------------------------------------------------
test('AI4: Promoting Zdena to Slot #1 of ANTH 377 with reordered live Assignments & Ranked_Applicants headers + prior DECLINED row + displaced TA persists as Assigned Slot #1 [PROPOSED] after refresh', () => {
  // Deliberately reorder Assignments & Ranked_Applicants Row 1 headers compared to SHEET_SCHEMAS_!
  const reorderedAsgHeaders = cfg.SHEET_SCHEMAS_.Assignments.slice().reverse();
  const reorderedRankedHeaders = cfg.SHEET_SCHEMAS_.Ranked_Applicants.slice().reverse();

  const sheets = {
    Cycles: createInMemorySheet(cfg.SHEET_SCHEMAS_.Cycles, [
      { Cycle_ID: '2026-27', Academic_Year: '2026-27', Status: 'ACTIVE', Published_Version: 'v1.0' }
    ]),
    Applications: createInMemorySheet(cfg.SHEET_SCHEMAS_.Applications, [
      { Cycle_ID: '2026-27', Student_Email: 'zdena@uw.edu', First_Name: 'Zdena', Last_Name: 'Porras', Program: 'PhD', Status: 'SUBMITTED' },
      { Cycle_ID: '2026-27', Student_Email: 'prevta@uw.edu', First_Name: 'Prior', Last_Name: 'Holder', Program: 'PhD', Status: 'SUBMITTED' }
    ]),
    Ranked_Applicants: createInMemorySheet(reorderedRankedHeaders, [
      {
        Cycle_ID: '2026-27', Quarter: 'WIN27', Course: 'ANTH 377', Rank: 1,
        Applicant_Name: 'Prior Holder', Email: 'prevta@uw.edu', Program: 'PhD',
        Appointment_Status: 'Appoint', Assignment_Type: 'Primary', Credential_Strength: 'Satisfies', Guaranteed_Funding: 'No'
      },
      {
        Cycle_ID: '2026-27', Quarter: 'WIN27', Course: 'ANTH 377', Rank: 2,
        Applicant_Name: 'Zdena Porras', Email: 'zdena@uw.edu', Program: 'PhD',
        Appointment_Status: 'Waitlist', Assignment_Type: 'Waitlist', Credential_Strength: 'Prior TA History', Guaranteed_Funding: 'Yes'
      }
    ]),
    Assignments: createInMemorySheet(reorderedAsgHeaders, [
      // Prior DECLINED row occupying Slot #1 BEFORE the active row (testing active-slot preference!)
      {
        Assignment_ID: 'ASG-DECL-1', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ANTH 377',
        Slot_Index: 1, TA_Name: 'Old Decliner', TA_Email: 'decliner@uw.edu', Assignment_Status: 'DECLINED'
      },
      // Active Slot #1 row currently held by Prior Holder (with stale artifacts that must clear on swap)
      {
        Assignment_ID: 'ASG-ACT-1', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ANTH 377',
        Slot_Index: 1, TA_Name: 'Prior Holder', TA_Email: 'prevta@uw.edu', Assignment_Status: 'OFFER_SENT',
        Offer_Token: 'OLD-TOK', Timesheet_File_ID: 'OLD-TS', Job_Desc_Status: 'COMPLETED'
      }
    ]),
    Assignment_Decision_Log: createInMemorySheet(cfg.SHEET_SCHEMAS_.Assignment_Decision_Log, []),
    Courses: createInMemorySheet(cfg.SHEET_SCHEMAS_.Courses, [
      { Course_Code: 'ANTH 377', Title: 'Anthropology and International Health' }
    ]),
    Student_Funding_Ledger: createInMemorySheet(cfg.SHEET_SCHEMAS_.Student_Funding_Ledger, []),
    Student_TA_History: createInMemorySheet(cfg.SHEET_SCHEMAS_.Student_TA_History, []),
    Incoming_Students: createInMemorySheet(cfg.SHEET_SCHEMAS_.Incoming_Students, [])
  };

  const { ctx } = buildTaServiceVm(sheets);

  const res = ctx.updateRankedCandidateStatus({
    cycleId: '2026-27',
    courseCode: 'ANTH 377',
    quarter: 'WIN27',
    taEmail: 'zdena@uw.edu',
    taName: 'Zdena Porras',
    action: 'ASSIGN_SLOT',
    slotIndex: 1,
    reasonNote: 'Strongest domain match for ANTH 377'
  });
  assert.strictEqual(res.ok, true);

  // Verify live Assignments rows aligned cleanly with reordered headers
  const asgsAfter = sheets.Assignments.toObjects();
  const declRow = asgsAfter.find(r => r.Assignment_ID === 'ASG-DECL-1');
  const activeRow = asgsAfter.find(r => r.Assignment_ID === 'ASG-ACT-1');
  assert.strictEqual(declRow.Assignment_Status, 'DECLINED', 'Prior DECLINED row must stay untouched while active slot row is updated');
  assert.strictEqual(activeRow.TA_Email, 'zdena@uw.edu', 'Active Slot #1 row must update to zdena@uw.edu using live Row 1 headers');
  assert.strictEqual(activeRow.Assignment_Status, 'PROPOSED', 'Swapped Slot #1 row must reset status to PROPOSED');
  assert.strictEqual(activeRow.Offer_Token, '', 'Stale Offer_Token must clear on TA swap');
  assert.strictEqual(activeRow.Timesheet_File_ID, '', 'Stale Timesheet_File_ID must clear on TA swap');
  assert.strictEqual(activeRow.Job_Desc_Status, 'NOT_SENT', 'Stale Job_Desc_Status must reset to NOT_SENT on TA swap');

  // Verify Ranked_Applicants synchronized for BOTH promoted Zdena and displaced Prior Holder
  const rankedAfter = sheets.Ranked_Applicants.toObjects();
  const zdenaRanked = rankedAfter.find(r => String(r.Email).toLowerCase() === 'zdena@uw.edu');
  const displacedRanked = rankedAfter.find(r => String(r.Email).toLowerCase() === 'prevta@uw.edu');
  assert.strictEqual(zdenaRanked.Appointment_Status, 'Appoint', 'Promoted TA must become Appoint in Ranked_Applicants');
  assert(String(zdenaRanked.Assignment_Type).includes('Slot #1'), 'Promoted TA Assignment_Type must record Slot #1');
  assert.strictEqual(displacedRanked.Appointment_Status, 'Waitlist', 'Displaced TA must return to Waitlist in Ranked_Applicants');

  // Verify Assignment_Decision_Log recorded the decision
  const decisions = sheets.Assignment_Decision_Log.toObjects();
  assert.strictEqual(decisions.length, 1);
  assert.strictEqual(decisions[0].Student_Email, 'zdena@uw.edu');
  assert.strictEqual(decisions[0].New_State, 'Assigned Slot #1');

  // Simulate full page refresh: fresh getWorkbenchData() -> WorkbenchPage renderFillTable()
  const freshWb = ctx.getWorkbenchData('2026-27');
  // Provide courseFill analytics entry for ANTH 377 WIN27 if forecast was empty in mock
  if (!freshWb.analytics || !freshWb.analytics.courseFill || !freshWb.analytics.courseFill.length) {
    freshWb.analytics = freshWb.analytics || {};
    freshWb.analytics.courseFill = [{
      quarter: 'WIN27', course: 'ANTH 377', prefix: 'ANTH', slotsNeeded: 1, filled: 1, gap: 0, eligible: 2, waitlisted: 1
    }];
  }
  const { vmCtx, elMap } = loadWorkbenchVm(freshWb);
  const fillKey = vmCtx.matchKey('ANTH 377', 'WIN27');
  vmCtx.toggleFillExpand(fillKey);
  const renderedHtml = elMap.fillTable.innerHTML;
  assert(renderedHtml.includes('Zdena Porras'), 'Expanded Course Fill Rate table must render Zdena Porras');
  // Wave AS Part 2: the status code is shown as words through statusWords (PROPOSED -> "Proposed").
  assert(renderedHtml.includes('Assigned Slot #1 [Proposed]'),
    'After fresh reload, expanded Course Fill Rate table MUST show "Assigned Slot #1 [Proposed]" for Zdena even when a prior DECLINED row exists');
});

// ---------------------------------------------------------------------------
// 6. Guard 1: Combined Apps Script V8 Global Scope Across ALL 3 APPS (60 .gs files)
// ---------------------------------------------------------------------------
test('Guard 1: Combined V8 global scope compiles cleanly across ALL 3 APPS (23 TA + 25 Grad Review + 12 TA Eval = 60 .gs files)', () => {
  const taGs = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  const gprGs = fs.readdirSync(gprAppDir).filter(f => f.endsWith('.gs')).sort();
  const evalGs = fs.readdirSync(taEvalDir).filter(f => f.endsWith('.gs')).sort();

  assert.strictEqual(taGs.length, 23, 'Expected 23 TA Allocation .gs files');
  assert.strictEqual(gprGs.length, 25, 'Expected 25 Grad Review .gs files');
  assert.strictEqual(evalGs.length, 12, 'Expected 12 TA Evaluation .gs files');
  assert.strictEqual(taGs.length + gprGs.length + evalGs.length, 60, 'Expected 60 total .gs files across all 3 apps');

  [
    { name: 'TA Allocation', dir: appDir, files: taGs },
    { name: 'Grad Review', dir: gprAppDir, files: gprGs },
    { name: 'TA Evaluation', dir: taEvalDir, files: evalGs }
  ].forEach(app => {
    const combined = app.files.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(app.dir, f), 'utf8')).join('\n\n');
    new vm.Script(combined, { filename: app.name + '_combined_v8.gs' });
  });
});

// ---------------------------------------------------------------------------
// 7. Guard 2: Strict Visual, A11y, Security & vm.Script Guards Across 18 HTML Pages
// ---------------------------------------------------------------------------
test('Guard 2: All 12 TA HTML pages + 5 Grad Review HTML pages pass visual, a11y, security, SPIN_HTML, Wave-D, zero-Confidential & vm.Script guards', () => {
  const taHtmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort().map(f => path.join(appDir, f));
  const gprHtmlFiles = ['RosterPage.html', 'GpaTodosPage.html', 'FeedbackForm.html', 'Program.html', 'ReviewRelease.html']
    .map(f => path.join(gprAppDir, f));
  assert.strictEqual(taHtmlFiles.length, 12, 'Expected 12 TA Allocation HTML files');
  assert.strictEqual(gprHtmlFiles.length, 5, 'Expected 5 inspected Grad Review HTML files');

  const allHtml = taHtmlFiles.concat(gprHtmlFiles);
  allHtml.forEach(full => {
    const base = path.basename(full);
    const { html, script } = extractInlineScript(full);
    const isTa = full.startsWith(appDir);

    if (script.trim()) {
      new vm.Script(script, { filename: base + '.script.js' });
    }
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), base + ' must not use unescaped <?= JSON.stringify ?>');
    assert(!/\btufte\b/i.test(html), base + ' must contain zero Tufte references');
    assert(!/border-radius\s*:\s*999px/i.test(html), base + ' must contain zero 999px pill borders');
    assert(!/<title\b[^>]*>[\s\S]*?<\/title>/i.test(html.replace(/<head[\s\S]*?<\/head>/i, '')), base + ' must contain zero SVG <title> elements');
    assert(!/\s+title\s*=\s*["'][^"']+["']/i.test(html.replace(/<head[\s\S]*?<\/head>/i, '')), base + ' must contain zero native title= attributes in body');

    if (isTa) {
      assert(html.includes('#4B2E83'), base + ' must use UW Husky purple (#4B2E83)');
    }
  });

  // Verify SPIN_HTML exact count, Wave D guard, esc('&#39;'), and zero Confidential sheet reads
  ['LaunchPage.html', 'WorkbenchPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.strictEqual((html.match(/\bSPIN_HTML\b/g) || []).length, 2, f + ' SPIN_HTML count must stay 2');
  });
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(wbHtml.includes('&#39;') && spHtml.includes('&#39;'), 'Wave AI HTML pages must preserve &#39; single-quote escaping');
  const sumIdx = wbHtml.indexOf('function renderAllocationSummary()');
  assert(sumIdx !== -1 && !wbHtml.slice(sumIdx).includes('🟢') && !wbHtml.slice(sumIdx).includes('🔴'),
    'Wave D guard: zero green/red dots after renderAllocationSummary()');
  ['LaunchService.gs', 'StudentAppService.gs', 'EvaluationBridge.gs'].forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/getSheetByName\(\s*['"]Confidential['"]\s*\)|readExternalSheetTabObjectsSafe_\([^)]*['"]Confidential['"]/.test(src),
      f + ' must NEVER read Confidential tab');
  });
});

console.log('\n============================================================');
console.log('Wave AI Summary: ' + passed + ' passed, ' + failed + ' failed');
console.log('============================================================');
process.exit(failed > 0 ? 1 : 0);
