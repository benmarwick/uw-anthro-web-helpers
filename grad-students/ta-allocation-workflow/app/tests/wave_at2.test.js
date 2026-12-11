'use strict';

/**
 * Wave AT Part 2 verification suite:
 * - Launch 3-state task override (Auto / In progress / Complete) + Manual marker
 * - GPC-only Safe Mode switch in Launch (Advanced) with live-year confirmation & -DRYRUN lock
 * - Incoming Students single-add and CSV/TSV bulk-import UI on Launch (Advanced)
 * - Workbench cycle-wide Decision Log and Offers History views (Advanced, zero extra reads)
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const taAppDir = path.resolve(__dirname, '..');

function readFile(p) {
  return fs.readFileSync(p, 'utf8');
}

function pageScript(fileName) {
  const html = readFile(path.join(taAppDir, fileName));
  const matches = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
  return matches.map(m => m.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '')).join('\n');
}

function extractFunction(src, signature) {
  const start = src.indexOf(signature);
  assert(start !== -1, 'Function not found: ' + signature);
  let depth = 0;
  let i = src.indexOf('{', start);
  let inStr = null;
  let esc = false;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('Unclosed function: ' + signature);
}

function loadVm(files, extraGlobals) {
  const sandbox = Object.assign({
    console,
    Date,
    Math,
    JSON,
    RegExp,
    Error,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Set,
    Promise,
    Utilities: { getUuid: () => 'uuid-test', formatDate: () => '20261209120000' },
    Session: {
      getScriptTimeZone: () => 'America/Los_Angeles',
      getActiveUser: () => ({ getEmail: () => 'gpc@uw.edu' })
    },
    LockService: {
      getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} })
    },
    SpreadsheetApp: { flush: () => {} },
    Logger: { log: () => {} }
  }, extraGlobals || {});
  vm.createContext(sandbox);
  files.forEach((f) => vm.runInContext(readFile(f), sandbox, { filename: path.basename(f) }));
  return sandbox;
}

function makeFakeSheet(headers, initialRows) {
  const data = [headers.slice()].concat((initialRows || []).map(r => headers.map(h => (r[h] !== undefined ? r[h] : ''))));
  return {
    _data: data,
    getLastRow() { return data.length; },
    getLastColumn() { return data[0].length; },
    getRange(row, col, numRows, numCols) {
      const nr = numRows || 1;
      const nc = numCols || 1;
      return {
        getValues() {
          const out = [];
          for (let r = 0; r < nr; r++) {
            const rowArr = data[row - 1 + r] || [];
            const slice = [];
            for (let c = 0; c < nc; c++) slice.push(rowArr[col - 1 + c] !== undefined ? rowArr[col - 1 + c] : '');
            out.push(slice);
          }
          return out;
        },
        setValue(v) {
          while (data.length < row) data.push(new Array(data[0].length).fill(''));
          data[row - 1][col - 1] = v;
        },
        setValues(vals) {
          for (let r = 0; r < vals.length; r++) {
            while (data.length < row + r) data.push(new Array(data[0].length).fill(''));
            for (let c = 0; c < vals[r].length; c++) {
              data[row - 1 + r][col - 1 + c] = vals[r][c];
            }
          }
        }
      };
    },
    appendRow(arr) { data.push(arr.slice()); }
  };
}

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    failed++;
    console.error('  FAIL:', name);
    console.error('       ', err && err.message ? err.message : err);
  }
}

console.log('Running Wave AT Part 2 verification suite...');

// 1. Launch 3-state task override + Manual marker
test('AT2: setWorkflowTaskStatusOverride supports auto/in_progress/completed and returns previous value', () => {
  const settings = { ACTIVE_CYCLE_ID: '2026-27', WORKFLOW_STATUS_OVERRIDES_JSON: '{}' };
  const audits = [];
  const ctx = loadVm([path.join(taAppDir, 'LaunchService.gs')], {
    CONFIG: { ACTIVE_CYCLE_ID: '2026-27' },
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => settings,
    upsertSetting_: (k, v) => { settings[k] = v; },
    invalidateSettingsCache_: () => {},
    logAudit_: (a, t, id, oldV, newV) => { audits.push({ a, t, id, oldV, newV }); }
  });

  const r1 = ctx.setWorkflowTaskStatusOverride('2026-27', 'facultyReview', 'in_progress');
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.status, 'in_progress');
  assert.strictEqual(r1.previous, 'auto');

  const r2 = ctx.setWorkflowTaskStatusOverride('2026-27', 'facultyReview', 'completed');
  assert.strictEqual(r2.status, 'completed');
  assert.strictEqual(r2.previous, 'in_progress');

  const r3 = ctx.setWorkflowTaskStatusOverride('2026-27', 'facultyReview', 'auto');
  assert.strictEqual(r3.status, 'auto');
  assert.strictEqual(r3.previous, 'completed');
  assert.strictEqual(settings.WORKFLOW_STATUS_OVERRIDES_JSON, '{}', 'Returning to auto cleans up empty cycle entry');
  assert.strictEqual(audits.length, 3);
});

test('AT2: Launch task rows render Advanced 3-state override select and explicit Manual markers', () => {
  const script = pageScript('LaunchPage.html');
  const tbody = { innerHTML: '' };
  const ctx = {
    ACTIVE_CYCLE_ID: '2026-27',
    WORKFLOW_QUARTER_FILTER: 'ALL',
    EXPANDED_TASKS: {},
    STAGE_PORTAL_LABELS: { facultyReview: 'Faculty', forecastCoverage: 'ASE', applicationsAndFunding: 'Apply' },
    document: { getElementById: (id) => (id === 'workflowStageBody' ? tbody : null) },
    workbenchUrl: () => 'https://x/?view=workbench',
    esc: (s) => String(s || ''),
    tipAttrs: (s) => ' data-tip="' + String(s || '') + '"',
    enhanceMetricSvg: (svg) => svg || '',
    buildTaskExpandedHtml: () => '',
    restoreKeptPanelFieldEdits: () => {},
    keepOnePrimaryButtonPerTask: () => {}
  };
  vm.createContext(ctx);
  vm.runInContext(extractFunction(script, '    function renderWorkflowStageTable(d) {'), ctx);

  ctx.renderWorkflowStageTable({
    appUrl: 'https://x/',
    cycle: { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
    metrics: {
      tasks: [
        { step: '3', key: 'facultyReview', cadence: 'annual', cadenceCode: 'A3', label: 'Faculty Updates', done: 2, total: 40, pct: 5, detail: 'Some in', activityState: 'in_progress', manualOverride: true, bulletSvg: '<svg></svg>' },
        { step: '4', key: 'forecastCoverage', cadence: 'annual', cadenceCode: 'A4', label: 'Publish', done: 0, total: 1, pct: 0, detail: 'Hand marked', activityState: 'completed', manualOverride: true, bulletSvg: '<svg></svg>' },
        { step: '5', key: 'applicationsAndFunding', cadence: 'annual', cadenceCode: 'A5', label: 'Applications', done: 0, total: 10, pct: 0, detail: 'Waiting', activityState: 'idle', manualOverride: false, bulletSvg: '<svg></svg>' }
      ]
    }
  });

  const html = tbody.innerHTML;
  const rowA3 = html.slice(html.indexOf('id="taskRow_facultyReview"'), html.indexOf('</tr>', html.indexOf('id="taskRow_facultyReview"')));
  const rowA4 = html.slice(html.indexOf('id="taskRow_forecastCoverage"'), html.indexOf('</tr>', html.indexOf('id="taskRow_forecastCoverage"')));
  const rowA5 = html.slice(html.indexOf('id="taskRow_applicationsAndFunding"'), html.indexOf('</tr>', html.indexOf('id="taskRow_applicationsAndFunding"')));

  assert(rowA3.includes('>Manual</span>'), 'Manual In-progress row shows explicit Manual marker');
  assert(rowA3.includes('class="wf-override-sel uw-adv-only is-manual"'), 'Manual row highlights 3-state override select');
  assert(rowA3.includes('<option value="in_progress" selected>In progress</option>'), '3-state select selects in_progress');
  assert(rowA4.includes('>Marked complete by hand</span>'), 'Manual Complete row keeps Marked complete by hand tag');
  assert(rowA4.includes('<option value="completed" selected>Complete</option>'), '3-state select selects completed');
  assert(rowA5.includes('<option value="auto" selected>Auto</option>'), 'Automatic row selects auto');
  assert(readFile(path.join(taAppDir, 'LaunchPage.html')).includes('function setWorkflowTaskOverride('), 'setWorkflowTaskOverride handler exists');
});

// 2. GPC-only Safe Mode switch
test('AT2: setSafeModeEmailOnly restricts changes to GPC_EMAIL, locks -DRYRUN test years, and toggles cleanly with audit', () => {
  const settings = {
    GPC_EMAIL: 'gpc@uw.edu',
    ACTIVE_CYCLE_ID: '2026-27',
    SAFE_MODE_EMAIL_ONLY: 'TRUE'
  };
  let actor = 'advisor@uw.edu';
  let invalidated = 0;
  const audits = [];
  const ctx = loadVm([path.join(taAppDir, 'LaunchService.gs')], {
    CONFIG: { GPC_EMAIL: 'gpc@uw.edu', ACTIVE_CYCLE_ID: '2026-27' },
    assertAdmin_: () => actor,
    getSettings_: () => settings,
    upsertSetting_: (k, v) => { settings[k] = v; },
    invalidateSettingsCache_: () => { invalidated++; },
    logAudit_: (a, t, id, oldV, newV) => { audits.push({ a, t, id, oldV, newV }); }
  });

  // Non-GPC admin rejected
  assert.throws(() => {
    ctx.setSafeModeEmailOnly(false, '2026-27');
  }, /Only the Graduate Program Coordinator/i);

  // GPC cannot turn off Safe Mode on a -DRYRUN test year
  actor = 'gpc@uw.edu';
  assert.throws(() => {
    ctx.setSafeModeEmailOnly(false, '2027-28-DRYRUN');
  }, /stay locked in Safe Mode/i);

  // GPC turns Safe Mode OFF on live year
  const offRes = ctx.setSafeModeEmailOnly(false, '2026-27');
  assert.strictEqual(offRes.ok, true);
  assert.strictEqual(offRes.safeModeEmailOnly, false);
  assert.strictEqual(offRes.previous, true);
  assert.strictEqual(offRes.safeModeActive, false);
  assert.strictEqual(settings.SAFE_MODE_EMAIL_ONLY, 'FALSE');
  assert.strictEqual(invalidated, 1);

  // GPC turns Safe Mode back ON
  const onRes = ctx.setSafeModeEmailOnly(true, '2026-27');
  assert.strictEqual(onRes.ok, true);
  assert.strictEqual(onRes.safeModeEmailOnly, true);
  assert.strictEqual(onRes.previous, false);
  assert.strictEqual(settings.SAFE_MODE_EMAIL_ONLY, 'TRUE');
  assert.strictEqual(audits.length, 2);
  assert.strictEqual(audits[0].a, 'SET_SAFE_MODE_EMAIL_ONLY');
});

test('AT2: Launch Safe Mode UI enforces -DRYRUN lock, non-GPC disable, and live-year confirmation when turning off', () => {
  const html = readFile(path.join(taAppDir, 'LaunchPage.html'));
  assert(html.includes('id="safeModeControlPanel"'), 'Safe Mode control panel must exist');
  assert(html.match(/<div[^>]*id="safeModeControlPanel"[^>]*>/)[0].includes('uw-adv-only'), 'Safe Mode panel is Advanced-only');

  const script = pageScript('LaunchPage.html');
  const els = {
    safeModeControlBadge: { className: '', textContent: '' },
    toggleSafeModeBtn: { className: '', textContent: '', disabled: false },
    safeModeControlNote: { textContent: '' }
  };
  const confirmCalls = [];
  const ctx = {
    DASH: null,
    ACTIVE_CYCLE_ID: '2026-27',
    document: { getElementById: (id) => els[id] || null },
    yearName: (cid) => cid === '2026-27' ? '2026–27' : cid,
    uwConfirm: (opts) => { confirmCalls.push(opts); return Promise.resolve(false); },
    setBtnBusy: () => {},
    setMsg: () => {},
    uwToast: () => {},
    loadDashboard: () => {},
    google: { script: { run: {} } }
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFunction(script, '    function renderSafeModeControl(d) {'),
    extractFunction(script, '    function executeSafeModeSwitch(nextEnabled, skipConfirm) {'),
    extractFunction(script, '    function handleSafeModeSwitchClick() {')
  ].join('\n'), ctx);

  // 1. Test (-DRYRUN) year locks the control
  ctx.renderSafeModeControl({
    viewerEmail: 'gpc@uw.edu', isGpc: true, isDryRunCycle: true, safeModeEmailOnly: false,
    activePortalCycleId: '2026-27', gpc: { email: 'gpc@uw.edu' }
  });
  assert.strictEqual(els.toggleSafeModeBtn.disabled, true);
  assert(els.safeModeControlBadge.textContent.includes('Locked'), 'Dry-run year locks Safe Mode badge');

  // 2. Non-GPC admin on live year sees disabled button naming GPC
  ctx.renderSafeModeControl({
    viewerEmail: 'advisor@uw.edu', isGpc: false, isDryRunCycle: false, safeModeEmailOnly: true,
    activePortalCycleId: '2026-27', gpc: { email: 'gpc@uw.edu' }
  });
  assert.strictEqual(els.toggleSafeModeBtn.disabled, true);
  assert(els.safeModeControlNote.textContent.includes('gpc@uw.edu'), 'Note explains only GPC can change Safe Mode');

  // 3. GPC on live year with Safe Mode ON: button enabled, click asks confirmation naming live year
  ctx.DASH = {
    viewerEmail: 'gpc@uw.edu', isGpc: true, isDryRunCycle: false, safeModeEmailOnly: true,
    activePortalCycleId: '2026-27', cycle: { Cycle_ID: '2026-27' }, gpc: { email: 'gpc@uw.edu' }
  };
  ctx.renderSafeModeControl(ctx.DASH);
  assert.strictEqual(els.toggleSafeModeBtn.disabled, false);
  ctx.handleSafeModeSwitchClick();
  assert.strictEqual(confirmCalls.length, 1);
  assert(confirmCalls[0].title.includes('2026–27'), 'Confirmation title names the live academic year');
  assert(confirmCalls[0].message.includes('2026–27') && confirmCalls[0].danger === true,
    'Turning Safe Mode off requires danger confirmation naming live year');
});

// 3. Incoming Students add & CSV bulk-import
test('AT2: Launch exposes addIncomingStudent and bulkImportIncomingStudents with Advanced UI', () => {
  const headers = [
    'Incoming_ID', 'Cycle_ID', 'Email_Or_Pending_ID', 'First_Name', 'Last_Name',
    'Preferred_First', 'Program', 'Subfield', 'Entry_Quarter', 'NetID_Status',
    'Funded_AU', 'Funded_WI', 'Funded_SP', 'Notes',
    'Merged_To_GradReview_At', 'Updated_At', 'Updated_By', 'MyGrad_ID'
  ];
  const sheet = makeFakeSheet(headers, []);
  const ctx = loadVm([path.join(taAppDir, 'LaunchService.gs')], {
    CONFIG: { ACTIVE_CYCLE_ID: '2026-27', TABS: { INCOMING_STUDENTS: 'Incoming_Students' } },
    SHEET_SCHEMAS_: { Incoming_Students: headers },
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => ({ ACTIVE_CYCLE_ID: '2026-27' }),
    getTab_: () => sheet,
    readTabObjects_: () => sheet._data.slice(1).map((row, idx) => {
      const o = { _rowNumber: idx + 2 };
      headers.forEach((h, i) => { o[h] = row[i]; });
      return o;
    }),
    appendTabObject_: (_tab, rec) => {
      sheet.appendRow(headers.map(h => (rec[h] !== undefined ? rec[h] : '')));
    },
    logAudit_: () => {}
  });

  const rAdd = ctx.addIncomingStudent({
    cycleId: '2026-27',
    firstName: 'Jordan',
    lastName: 'River',
    emailOrPendingId: 'jriver@uw.edu',
    program: 'PhD',
    subfield: 'Archaeology',
    fundedAu: 'YES',
    fundedWi: 'YES',
    fundedSp: 'NO'
  });
  assert.strictEqual(rAdd.success, true);
  assert.strictEqual(rAdd.updated, false);
  assert.strictEqual(sheet._data.length, 2);

  const csv = [
    'Email,First_Name,Last_Name,Program,Subfield,Funded_AU,Funded_WI,Funded_SP,Notes',
    'jriver@uw.edu,Jordan,River,PhD,Archaeology,YES,YES,YES,Updated funding',
    ',Alex,Stone,MA,Biological,NO,NO,NO,Pending NetID'
  ].join('\n');
  const rBulk = ctx.bulkImportIncomingStudents(csv, '2026-27');
  assert.strictEqual(rBulk.success, true);
  assert.strictEqual(rBulk.added, 1);
  assert.strictEqual(rBulk.updated, 1);
  assert.strictEqual(rBulk.total, 2);
  assert.strictEqual(sheet._data.length, 3);

  const launchHtml = readFile(path.join(taAppDir, 'LaunchPage.html'));
  assert(launchHtml.includes('id="incomingManageBox" class="uw-adv-only"'), 'Incoming student manager is Advanced-only');
  assert(launchHtml.includes('function submitAddIncomingStudent(') && launchHtml.includes('.addIncomingStudent('),
    'Single-student add UI wires addIncomingStudent');
  assert(launchHtml.includes('function submitBulkImportIncomingStudents(') && launchHtml.includes('.bulkImportIncomingStudents('),
    'Bulk CSV import UI wires bulkImportIncomingStudents');
});

// 4. Workbench cycle-wide Decision Log & Offers History views
test('AT2: StudentAppService returns newest-first assignmentDecisions.rows and compact offersHistory without extra reads', () => {
  const ctx = loadVm([path.join(taAppDir, 'StudentAppService.gs')]);
  const decIdx = ctx.buildAssignmentDecisionsIndex_([
    { Decision_ID: 'D1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Email: 'a@uw.edu', Student_Name: 'A', Action_Type: 'ASSIGN_TO_SLOT', Recorded_At: '2026-05-01T10:00:00Z', Version_Number: 1 },
    { Decision_ID: 'D2', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ANTH 202', Student_Email: 'b@uw.edu', Student_Name: 'B', Action_Type: 'MOVE_TO_WAITLIST', Recorded_At: '2026-05-02T10:00:00Z', Version_Number: 2 },
    { Decision_ID: 'D3', Cycle_ID: '2025-26', Quarter: 'AUT25', Course_Code: 'ANTH 101', Student_Email: 'c@uw.edu', Student_Name: 'C', Action_Type: 'ASSIGN_TO_SLOT', Recorded_At: '2025-05-01T10:00:00Z', Version_Number: 1 }
  ], '2026-27');
  assert.strictEqual(decIdx.totalCount, 2);
  assert.strictEqual(decIdx.rows.length, 2);
  assert.strictEqual(decIdx.rows[0].Decision_ID, 'D2', 'Decision rows sorted newest-first');

  const offRows = ctx.buildWorkbenchOffersHistoryRows_([
    { Offer_ID: 'O1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Email: 'A@UW.EDU', Student_Name: 'A', Offer_Type: 'INITIAL', Offered_At: '2026-06-01T12:00:00Z', Response_Status: 'ACCEPTED', _rowNumber: 2 },
    { Offer_ID: 'O2', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ANTH 202', Student_Email: 'b@uw.edu', Student_Name: 'B', Offer_Type: 'CHANGE', Offered_At: '2026-06-05T12:00:00Z', Response_Status: 'DECLINED', Decline_Reason: 'Schedule conflict', _rowNumber: 3 }
  ]);
  assert.strictEqual(offRows.length, 2);
  assert.strictEqual(offRows[0].Offer_ID, 'O2', 'Offers history sorted newest-first');
  assert.strictEqual(offRows[1].Student_Email, 'a@uw.edu', 'Student email normalized to lowercase');
  assert.strictEqual(offRows[0]._rowNumber, undefined, 'Internal sheet metadata stripped');

  const svcSrc = readFile(path.join(taAppDir, 'StudentAppService.gs'));
  assert(svcSrc.includes('offersHistory: buildWorkbenchOffersHistoryRows_(offersHistory),'),
    'getWorkbenchData returns compact offersHistory reusing already-read Offers_History rows');
});

test('AT2: Workbench Advanced Decision Log and Offers History render and filter cleanly', () => {
  const html = readFile(path.join(taAppDir, 'WorkbenchPage.html'));
  assert(html.includes('<div class="uw-adv-only" id="wbAdvancedHistoryWrap">'), 'History views are Advanced-only');
  assert(html.includes('id="wbDecisionLogCard"') && html.includes('id="wbOffersHistoryCard"'), 'Both history cards exist');
  assert(html.includes('id="btnJumpHistory"'), 'Data Tools includes Advanced quick-jump button');

  const script = pageScript('WorkbenchPage.html');
  const els = {
    wbDecisionLogBox: { innerHTML: '' },
    decLogCountNote: { textContent: '' },
    decLogSearch: { value: '' },
    decLogQuarterFilter: { value: 'ALL', innerHTML: '' },
    decLogActionFilter: { value: 'ALL' },
    wbOffersHistoryBox: { innerHTML: '' },
    offersHistCountNote: { textContent: '' },
    offersHistSearch: { value: '' },
    offersHistQuarterFilter: { value: 'ALL', innerHTML: '' },
    offersHistStatusFilter: { value: 'ALL' },
    ageHistoryCounts: { textContent: '' }
  };
  const ctx = {
    WB: {
      assignmentDecisions: {
        rows: [
          { Decision_ID: 'D1', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Name: 'Alice', Student_Email: 'alice@uw.edu', Action_Type: 'ASSIGN_TO_SLOT', Previous_State: 'WAITLIST', New_State: 'PROPOSED', Reason_Note: 'Top ranked', Actor_Email: 'gpc@uw.edu', Recorded_At: '2026-05-01T12:00:00Z', Version_Number: 1 },
          { Decision_ID: 'D2', Quarter: 'WIN27', Course_Code: 'BIO A 201', Student_Name: 'Bob', Student_Email: 'bob@uw.edu', Action_Type: 'REMOVE_FROM_COURSE', Previous_State: 'PROPOSED', New_State: 'REMOVED', Reason_Note: 'On leave', Actor_Email: 'gpc@uw.edu', Recorded_At: '2026-05-02T12:00:00Z', Version_Number: 1 }
        ]
      },
      offersHistory: [
        { Offer_ID: 'O1', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Name: 'Alice', Student_Email: 'alice@uw.edu', Offer_Type: 'INITIAL', Offered_At: '2026-06-01T12:00:00Z', Offered_By: 'gpc@uw.edu', Response_Status: 'ACCEPTED', Responded_At: '2026-06-02T12:00:00Z', Decline_Reason: '', Student_Note: 'Thanks!', GPC_Notes: '' },
        { Offer_ID: 'O2', Quarter: 'WIN27', Course_Code: 'BIO A 201', Student_Name: 'Bob', Student_Email: 'bob@uw.edu', Offer_Type: 'CHANGE', Offered_At: '2026-06-03T12:00:00Z', Offered_By: 'gpc@uw.edu', Response_Status: 'DECLINED', Responded_At: '2026-06-04T12:00:00Z', Decline_Reason: 'Conflict', Student_Note: '', GPC_Notes: '' }
      ]
    },
    document: { getElementById: (id) => els[id] || null },
    esc: (s) => String(s || ''),
    plural: (n, one, many) => n + ' ' + (n === 1 ? one : many),
    humanStatus: (s) => s,
    studentProfileLink: (name) => '<a>' + name + '</a>',
    formatDecisionActionLabel: (a) => a,
    formatDecisionTimestamp: (t) => t,
    quarterSortWeight: (q) => q === 'AUT26' ? 1 : 2
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFunction(script, '    function populateHistoryQuarterFilters() {'),
    extractFunction(script, '    function renderCycleDecisionLog() {'),
    extractFunction(script, '    function renderCycleOffersHistory() {'),
    extractFunction(script, '    function renderAdvancedHistoryViews() {')
  ].join('\n'), ctx);

  ctx.renderAdvancedHistoryViews();
  assert.strictEqual(els.ageHistoryCounts.textContent, '2 decisions · 2 offers');
  assert(els.wbDecisionLogBox.innerHTML.includes('ANTH 101') && els.wbDecisionLogBox.innerHTML.includes('BIO A 201'));
  assert(els.wbOffersHistoryBox.innerHTML.includes('Initial Offer') && els.wbOffersHistoryBox.innerHTML.includes('Conflict'));

  // Filter Decision Log by action
  els.decLogActionFilter.value = 'REMOVE_FROM_COURSE';
  ctx.renderCycleDecisionLog();
  assert(!els.wbDecisionLogBox.innerHTML.includes('ANTH 101') && els.wbDecisionLogBox.innerHTML.includes('BIO A 201'));
  assert(els.decLogCountNote.textContent.includes('Showing 1 of 2 decisions'));

  // Filter Offers History by status
  els.offersHistStatusFilter.value = 'DECLINED';
  ctx.renderCycleOffersHistory();
  assert(!els.wbOffersHistoryBox.innerHTML.includes('ANTH 101') && els.wbOffersHistoryBox.innerHTML.includes('BIO A 201'));
  assert(els.offersHistCountNote.textContent.includes('Showing 1 of 2 offer records'));
});

console.log('\n' + (failed === 0 ? 'ALL ' + passed + ' WAVE AT PART 2 TESTS PASSED.' : (failed + ' WAVE AT PART 2 TEST(S) FAILED, ' + passed + ' passed.')));
if (failed > 0) process.exit(1);
