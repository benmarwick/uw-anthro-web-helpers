/**
 * Wave AB Comprehensive Verification Suite (AB1–AB8, AB10–AB11 + V8 Global Scope + 13-HTML Guards).
 *
 * Covers:
 *   - AB1 + AB2 + AB3: Assignment_Decision_Log 27th tab schema, buildAssignmentDecisionsIndex_,
 *     appendAssignmentDecisionRecord_ auto-versioning, updateRankedCandidateStatus (ASSIGN_SLOT,
 *     MOVE_TO_WAITLIST, REMOVE_FROM_COURSE), getWorkbenchData exposure
 *   - AB1 + AB2 + AB3 + AB4 (UI): WorkbenchPage expanded pool dropdown, red pulsing .btn-pool-dirty,
 *     #poolDecisionModal + Policy 3.7 warning, strict quarter-scoped note icon on Tab 1 & Tab 2,
 *     #decisionHistoryModal versioned history
 *   - AB5 + AB6 + AB7 + AB8 + AB10: StudentProfilePage unnumbered h2 headings, exact section order,
 *     click-to-unfold triangles on #secGpaMeetingLog & #secPolicy37, Complete task before (optional)
 *   - AB11: StudentProgressService buildGpaTodosList_ NA metadata + recentNotes, GpaTodosPage NA-only
 *     and mixed rendering in VM
 *   - Guard 1: Combined Apps Script V8 global scope compile across all 23 .gs files
 *   - Guard 2: Visual, a11y, zero-Tufte, zero-999px, single-tooltip, Wave-D, and vm.Script across all 13 HTML pages
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');

const cfg = require(path.join(appDir, 'Config.gs'));
const stuApp = require(path.join(appDir, 'StudentAppService.gs'));
const progressSvc = require(path.join(appDir, 'StudentProgressService.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS:', name);
    passed++;
  } catch (err) {
    console.error('  FAIL:', name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

function makeMockElement(id, tagName) {
  const classes = new Set();
  const attrs = {};
  return {
    id: id || '',
    tagName: (tagName || 'DIV').toUpperCase(),
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    checked: false,
    style: {},
    className: '',
    dataset: {},
    children: [],
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (x, force) => {
        if (force === undefined) {
          if (classes.has(x)) { classes.delete(x); return false; }
          classes.add(x); return true;
        }
        if (force) classes.add(x); else classes.delete(x);
        return Boolean(force);
      },
      contains: (x) => classes.has(x)
    },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    focus: () => {},
    closest: () => null
  };
}

console.log('Running Wave AB Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AB1 + AB2 + AB3 Backend: Config Schema + StudentAppService Decision Engine
// ---------------------------------------------------------------------------
test('AB1 + AB2 + AB3 (Backend): 27th tab Assignment_Decision_Log, buildAssignmentDecisionsIndex_, auto-versioned log, updateRankedCandidateStatus (all 3 actions)', () => {
  // Config 27 tabs & 14-column schema
  assert.strictEqual(Object.keys(cfg.CONFIG.TABS).length, 27, 'CONFIG.TABS must have 27 tabs');
  assert.strictEqual(cfg.CONFIG.TABS.ASSIGNMENT_DECISION_LOG, 'Assignment_Decision_Log');
  assert.deepStrictEqual(cfg.SHEET_SCHEMAS_.Assignment_Decision_Log, [
    'Decision_ID', 'Cycle_ID', 'Quarter', 'Course_Code',
    'Student_Email', 'Student_Name', 'Action_Type',
    'Previous_State', 'New_State', 'Slot_Index',
    'Reason_Note', 'Actor_Email', 'Recorded_At', 'Version_Number'
  ]);

  // Pure indexer: cycle scoping, quarter scoping, chronological sort (Version_Number asc, Recorded_At asc)
  const rawDecisions = [
    { Decision_ID: 'D2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Email: 'Alice@uw.edu', Student_Name: 'Alice A', Action_Type: 'MOVE_TO_WAITLIST', Previous_State: 'Assigned Slot #1', New_State: 'Waitlist', Reason_Note: 'Rebalanced load', Actor_Email: 'gpc@uw.edu', Recorded_At: '2026-11-02T10:00:00Z', Version_Number: 2 },
    { Decision_ID: 'D1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Action_Type: 'ASSIGN_TO_SLOT', Previous_State: 'Waitlist', New_State: 'Assigned Slot #1', Reason_Note: 'Initial manual assign', Actor_Email: 'gpc@uw.edu', Recorded_At: '2026-11-01T10:00:00Z', Version_Number: 1 },
    { Decision_ID: 'D_OTHER_CYCLE', Cycle_ID: '2025-26', Quarter: 'AUT25', Course_Code: 'ANTH 101', Student_Email: 'alice@uw.edu', Action_Type: 'ASSIGN_TO_SLOT', Recorded_At: '2025-11-01T10:00:00Z', Version_Number: 1 }
  ];
  const idx = stuApp.buildAssignmentDecisionsIndex_(rawDecisions, '2026-27');
  assert.strictEqual(idx.totalCount, 2, 'Must scope strictly to cycle 2026-27');
  const qList = idx.byQuarterEmail['AU|alice@uw.edu'];
  assert.strictEqual(qList.length, 2);
  assert.strictEqual(qList[0].Version_Number, 1, 'v1 must sort before v2');
  assert.strictEqual(qList[1].Version_Number, 2);
  assert.strictEqual(idx.byQuarterEmail['WI|alice@uw.edu'], undefined, 'AUT26 decisions must NOT bleed into WIN27');

  // Mocked Apps Script runtime for appendAssignmentDecisionRecord_ & updateRankedCandidateStatus
  const tables = {
    Cycles: [{ _rowNumber: 2, Cycle_ID: '2026-27', Status: 'OPEN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }],
    Assignments: [],
    Ranked_Applicants: [
      { _rowNumber: 2, Cycle_ID: '2026-27', Quarter: 'AUT26', Course: 'ANTH 101', Email: 'alice@uw.edu', Applicant_Name: 'Alice A', Program: 'PhD', Appointment_Status: 'Waitlist', Assignment_Type: 'Waitlist' }
    ],
    Assignment_Decision_Log: [],
    Settings: []
  };
  const auditCalls = [];

  const makeSheetTab = (tabName) => {
    const schema = cfg.SHEET_SCHEMAS_[tabName];
    return {
      getLastColumn: () => schema.length,
      getLastRow: () => (tables[tabName] ? tables[tabName].length + 1 : 1),
      getRange: (r, c, numRows, numCols) => ({
        getValues: () => {
          if (r === 1) return [schema];
          const rowObj = tables[tabName][r - 2] || {};
          return [schema.map(h => rowObj[h] !== undefined ? rowObj[h] : '')];
        },
        setValue: (v) => {
          const rowObj = tables[tabName][r - 2];
          if (rowObj) rowObj[schema[c - 1]] = v;
        },
        setValues: (vals) => {
          vals.forEach((arr, idxOff) => {
            const rowObj = tables[tabName][r - 2 + idxOff];
            if (rowObj) {
              arr.forEach((v, ci) => { rowObj[schema[c - 1 + ci]] = v; });
            }
          });
        }
      }),
      deleteRow: (rowNum) => {
        const i = rowNum - 2;
        if (i >= 0 && i < tables[tabName].length) {
          tables[tabName].splice(i, 1);
          tables[tabName].forEach((row, k) => { row._rowNumber = k + 2; });
        }
      }
    };
  };

  const sandbox = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => ({ ACTIVE_CYCLE_ID: '2026-27' }),
    getActiveCycleRow_: () => tables.Cycles[0],
    resolveExistingOrPromotedCycleId_: (cid) => cid || '2026-27',
    normCodeKey_: (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''),
    getTab_: (name) => makeSheetTab(name),
    readTabObjects_: (name) => (tables[name] || []).map((r, k) => Object.assign({}, r, { _rowNumber: k + 2 })),
    appendTabObject_: (name, obj) => {
      if (!tables[name]) tables[name] = [];
      const rowNum = tables[name].length + 2;
      tables[name].push(Object.assign({ _rowNumber: rowNum }, obj));
      return rowNum;
    },
    getWorkbenchData: (cid) => ({ cycle: { Cycle_ID: cid }, assignmentDecisions: sandbox.buildAssignmentDecisionsIndex_(tables.Assignment_Decision_Log, cid) }),
    logAudit_: (action, entityType, entityId, oldVal, newVal, meta) => {
      auditCalls.push({ action, entityType, entityId, oldVal, newVal, meta });
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: { flush: () => {} },
    Utilities: { getUuid: () => 'uuid-1234-5678' }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8'), sandbox);
  // Restore lightweight getWorkbenchData stub so updateRankedCandidateStatus returns quickly without mocking 20 tabs
  sandbox.getWorkbenchData = (cid) => ({
    cycle: { Cycle_ID: cid },
    assignmentDecisions: sandbox.buildAssignmentDecisionsIndex_(tables.Assignment_Decision_Log, cid)
  });

  // Blank reasonNote rejected
  assert.throws(() => sandbox.updateRankedCandidateStatus({
    cycleId: '2026-27', courseCode: 'ANTH 101', quarter: 'AUT26', taEmail: 'alice@uw.edu',
    action: 'ASSIGN_SLOT', slotIndex: 1, reasonNote: '   '
  }), /Reason for status change is required\./);

  // Action 1: ASSIGN_SLOT -> v1
  const r1 = sandbox.updateRankedCandidateStatus({
    cycleId: '2026-27', courseCode: 'ANTH 101', quarter: 'AUT26', taEmail: 'alice@uw.edu',
    taName: 'Alice A', taProgram: 'PhD', action: 'ASSIGN_SLOT', slotIndex: 1,
    reasonNote: 'Matches faculty methodology request.'
  });
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.decision.Version_Number, 1);
  assert.strictEqual(r1.decision.Action_Type, 'ASSIGN_TO_SLOT');
  assert.strictEqual(tables.Assignments.length, 1);
  assert.strictEqual(tables.Assignments[0].TA_Email, 'alice@uw.edu');

  // Action 2: MOVE_TO_WAITLIST -> deletes Assignments, updates Ranked_Applicants, logs audit, v2
  const r2 = sandbox.updateRankedCandidateStatus({
    cycleId: '2026-27', courseCode: 'ANTH 101', quarter: 'AUT26', taEmail: 'alice@uw.edu',
    taName: 'Alice A', action: 'MOVE_TO_WAITLIST',
    reasonNote: 'Student requested research fellowship swap.'
  });
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(r2.decision.Version_Number, 2);
  assert.strictEqual(r2.decision.Action_Type, 'MOVE_TO_WAITLIST');
  assert.strictEqual(r2.decision.New_State, 'Waitlist');
  assert.strictEqual(tables.Assignments.length, 0, 'MOVE_TO_WAITLIST must delete active Assignments row');
  assert.strictEqual(tables.Ranked_Applicants.length, 1, 'MOVE_TO_WAITLIST must keep Ranked_Applicants row');
  assert.strictEqual(tables.Ranked_Applicants[0].Appointment_Status, 'Waitlist');
  assert.strictEqual(tables.Ranked_Applicants[0].Assignment_Type, 'Waitlist (Manual Override)');
  assert(auditCalls.some(c => c.action === 'MOVE_CANDIDATE_TO_WAITLIST'), 'Must log MOVE_CANDIDATE_TO_WAITLIST');

  // Action 3: REMOVE_FROM_COURSE -> deletes Ranked_Applicants + Assignments, logs audit, v3
  const r3 = sandbox.updateRankedCandidateStatus({
    cycleId: '2026-27', courseCode: 'ANTH 101', quarter: 'AUT26', taEmail: 'alice@uw.edu',
    taName: 'Alice A', action: 'REMOVE_FROM_COURSE',
    reasonNote: 'Course schedule conflict verified with advisor.'
  });
  assert.strictEqual(r3.ok, true);
  assert.strictEqual(r3.decision.Version_Number, 3);
  assert.strictEqual(r3.decision.Action_Type, 'REMOVE_FROM_COURSE');
  assert.strictEqual(r3.decision.New_State, 'Removed from Course');
  assert.strictEqual(tables.Ranked_Applicants.length, 0, 'REMOVE_FROM_COURSE must delete Ranked_Applicants row');
  assert(auditCalls.some(c => c.action === 'REMOVE_CANDIDATE_FROM_COURSE'), 'Must log REMOVE_CANDIDATE_FROM_COURSE');

  // Separate quarter starts cleanly at v1
  const rWin = sandbox.appendAssignmentDecisionRecord_({
    cycleId: '2026-27', quarter: 'WIN27', courseCode: 'ANTH 101', studentEmail: 'alice@uw.edu',
    studentName: 'Alice A', actionType: 'ASSIGN_TO_SLOT', previousState: 'Waitlist',
    newState: 'Assigned Slot #1', slotIndex: 1, reasonNote: 'Winter assignment', actorEmail: 'gpc@uw.edu'
  });
  assert.strictEqual(rWin.Version_Number, 1, 'Different quarter must start at Version_Number 1');

  // Verify getWorkbenchData exposes assignmentDecisions
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuSrc.includes('assignmentDecisions: assignmentDecisions') || stuSrc.includes('assignmentDecisions: buildAssignmentDecisionsIndex_'),
    'getWorkbenchData must return assignmentDecisions');
});

// ---------------------------------------------------------------------------
// 2. AB1 + AB2 + AB3 + AB4 Frontend: WorkbenchPage.html UI & Strict Quarter Scoping
// ---------------------------------------------------------------------------
test('AB1 + AB2 + AB3 + AB4 (Workbench UI): Extended dropdown, red pulsing .btn-pool-dirty, #poolDecisionModal + Policy 3.7 warning, quarter-scoped note icon on Tab 1 & Tab 2, #decisionHistoryModal', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');

  // AB4 CSS parity with tr.row-dirty .btn-save-row
  assert(wbHtml.includes('.btn.btn-pool-dirty'), 'WorkbenchPage must style .btn.btn-pool-dirty');
  assert(wbHtml.includes('background: #EF4444') || wbHtml.includes('background:#EF4444'), 'Dirty pool button must use #EF4444 red');
  assert(wbHtml.includes('border: 4px solid #991B1B') || wbHtml.includes('border:4px solid #991B1B'), 'Dirty pool button must use 4px solid #991B1B');
  assert(wbHtml.includes('uwDirtyBtnPulse'), 'Dirty pool button must animate with uwDirtyBtnPulse');

  // Execute WorkbenchPage script in mocked DOM VM
  const elements = {};
  const getEl = (id) => {
    if (!elements[id]) elements[id] = makeMockElement(id);
    return elements[id];
  };
  const wbSandbox = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {}, location: { hash: '', search: '', href: 'https://script.google.com/macros/s/TEST/exec' } },
    document: {
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeMockElement('body', 'BODY')
    },
    google: {
      script: {
        run: {
          withSuccessHandler: function () { return this; },
          withFailureHandler: function () { return this; },
          getWorkbenchData: () => {},
          updateRankedCandidateStatus: () => {}
        }
      }
    },
    confirm: () => true,
    alert: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    console
  };
  vm.createContext(wbSandbox);
  const scripts = Array.from(wbHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
  scripts.forEach((m, i) => {
    const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
    vm.runInContext(cleaned, wbSandbox, { filename: 'WorkbenchPage#script' + i });
  });

  // Initialize filter selects to ALL (matching WorkbenchPage.html defaults)
  ['quarterFilter', 'asgPrefixFilter', 'asgStatusFilter', 'fillQuarterFilter', 'fillPrefixFilter', 'fillStatusFilter'].forEach(id => {
    getEl(id).value = 'ALL';
  });

  // Populate WB state: alice@uw.edu has AUT26 decision ONLY, and has rows in BOTH AUT26 and WIN27; blocked@uw.edu has Policy 3.7 ALERT
  vm.runInContext(`
    WB = {
      appUrl: 'https://script.google.com/macros/s/TEST/exec',
      cycle: { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
      courses: [
        { Course_Code: 'ANTH 101', Title: 'Intro Anthro', Quarter: 'AUT26', TA_Slots_Needed: 2 },
        { Course_Code: 'ANTH 102', Title: 'Archy Intro', Quarter: 'WIN27', TA_Slots_Needed: 1 }
      ],
      assignments: [
        { _rowNumber: 2, Assignment_ID: 'ASG-1', Quarter: 'AUT26', Course_Code: 'ANTH 101', Slot_Index: 1, TA_Name: 'Alice A', TA_Email: 'alice@uw.edu', Assignment_Status: 'PROPOSED', Assignment_Source: 'Manual Override' },
        { _rowNumber: 3, Assignment_ID: 'ASG-2', Quarter: 'WIN27', Course_Code: 'ANTH 102', Slot_Index: 1, TA_Name: 'Alice A', TA_Email: 'alice@uw.edu', Assignment_Status: 'PROPOSED', Assignment_Source: 'Algorithm' }
      ],
      rankedApplicants: [
        { Quarter: 'AUT26', Course: 'ANTH 101', Rank: 1, Applicant_Name: 'Alice A', Email: 'alice@uw.edu', Program: 'PhD', Appointment_Status: 'Assigned', Assignment_Type: 'Manual Override', Seniority: 'PhD Candidate', TA_Quarters_History: 2 },
        { Quarter: 'AUT26', Course: 'ANTH 101', Rank: 2, Applicant_Name: 'Blocked B', Email: 'blocked@uw.edu', Program: 'PhD', Appointment_Status: 'Waitlist', Assignment_Type: 'Waitlist', Seniority: 'PhD Pre-Candidacy', TA_Quarters_History: 1 },
        { Quarter: 'WIN27', Course: 'ANTH 102', Rank: 1, Applicant_Name: 'Alice A', Email: 'alice@uw.edu', Program: 'PhD', Appointment_Status: 'Assigned', Assignment_Type: 'Algorithm', Seniority: 'PhD Candidate', TA_Quarters_History: 2 }
      ],
      applications: [
        { Student_Email: 'alice@uw.edu', First_Name: 'Alice', Last_Name: 'A', Program: 'PhD' },
        { Student_Email: 'blocked@uw.edu', First_Name: 'Blocked', Last_Name: 'B', Program: 'PhD' }
      ],
      analytics: {
        courseFill: [
          { quarter: 'AUT26', course: 'ANTH 101', prefix: 'ANTH', slotsNeeded: 2, filled: 1, eligible: 2, gap: 1, waitlisted: 1, zeroBuffer: false },
          { quarter: 'WIN27', course: 'ANTH 102', prefix: 'ANTH', slotsNeeded: 1, filled: 1, eligible: 1, gap: 0, waitlisted: 0, zeroBuffer: false }
        ]
      },
      policy37BlockingByEmail: {
        'blocked@uw.edu': { stage: 'ALERT', stageLabel: 'Academic Alert', blocksTaEligibility: true, resolutionDeadline: '2026-12-15' }
      },
      assignmentDecisions: {
        byQuarterEmail: {
          'AU|alice@uw.edu': [
            { Decision_ID: 'D1', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Action_Type: 'ASSIGN_TO_SLOT', Previous_State: 'Waitlist', New_State: 'Assigned Slot #1', Reason_Note: 'Initial manual assign v1', Actor_Email: 'gpc@uw.edu', Recorded_At: '2026-11-01T10:00:00Z', Version_Number: 1 },
            { Decision_ID: 'D2', Quarter: 'AUT26', Course_Code: 'ANTH 101', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Action_Type: 'MOVE_TO_WAITLIST', Previous_State: 'Assigned Slot #1', New_State: 'Waitlist', Reason_Note: 'Temporary swap v2', Actor_Email: 'gpc@uw.edu', Recorded_At: '2026-11-05T14:30:00Z', Version_Number: 2 }
          ]
        },
        byCourseQuarterEmail: {},
        totalCount: 2
      },
      mygradLinks: {},
      jobDescriptions: [],
      midQuarterCheckIns: []
    };
    EXPANDED_KEYS.add(matchKey('ANTH 101', 'AUT26'));
    EXPANDED_KEYS.add(matchKey('ANTH 102', 'WIN27'));
    renderTable();
    renderFillTable();
  `, wbSandbox);

  // Tab 1 (Editable Assignments): note icon appears on AUT26 row for alice@uw.edu, NOT on WIN27 row for alice@uw.edu!
  const tab1Html = elements.assignBody.innerHTML;
  const tab1Rows = tab1Html.split('<tr').slice(1);
  const tab1AutRow = tab1Rows.find(r => r.includes('AUT26') && r.includes('alice@uw.edu'));
  const tab1WinRow = tab1Rows.find(r => r.includes('WIN27') && r.includes('alice@uw.edu'));
  assert(tab1AutRow && tab1AutRow.includes('note-hist-btn') && tab1AutRow.includes('📝'),
    'Tab 1 AUT26 row for alice@uw.edu must show quarter-scoped note icon');
  assert(tab1WinRow && !tab1WinRow.includes('note-hist-btn'),
    'Tab 1 WIN27 row for alice@uw.edu must NOT show AUT26 note icon');

  // Tab 2 (Course Fill expanded pool): extended options + quarter-scoped note icon
  const tab2Html = elements.fillTable.innerHTML;
  assert(tab2Html.includes('value="__CURRENT_WAITLIST__"'), 'Waitlisted candidate must include __CURRENT_WAITLIST__');
  assert(tab2Html.includes('value="__MOVE_TO_WAITLIST__">Move from assignment to waitlist</option>'), 'Dropdown must include Move from assignment to waitlist');
  assert(tab2Html.includes('value="__REMOVE_FROM_COURSE__">Remove from this course</option>'), 'Dropdown must include Remove from this course');
  assert(tab2Html.includes('data-initial-val='), 'Dropdown must record data-initial-val');
  assert(tab2Html.includes("openDecisionHistoryModal('AUT26','alice@uw.edu'"), 'Tab 2 AUT26 pool row must show note button for alice@uw.edu');
  assert(!tab2Html.includes("openDecisionHistoryModal('WIN27','alice@uw.edu'"), 'Tab 2 WIN27 pool row must NOT show AUT26 note button');

  // AB4: onPoolSlotSelectChange toggles .btn-pool-dirty
  const fakeSel = makeMockElement('slotSel_test', 'SELECT');
  fakeSel.setAttribute('data-initial-val', '1');
  fakeSel.value = '__MOVE_TO_WAITLIST__';
  const fakeBtn = getEl('btnAssign_test');
  wbSandbox.onPoolSlotSelectChange(fakeSel, 'btnAssign_test');
  assert.strictEqual(fakeBtn.classList.contains('btn-pool-dirty'), true, 'Changing select must add .btn-pool-dirty');
  fakeSel.value = '1';
  wbSandbox.onPoolSlotSelectChange(fakeSel, 'btnAssign_test');
  assert.strictEqual(fakeBtn.classList.contains('btn-pool-dirty'), false, 'Reverting select must remove .btn-pool-dirty');

  // AB2: openPoolDecisionModal shows Policy 3.7 warning for blocked@uw.edu and opens #poolDecisionModal
  const blockedSel = getEl('slotSel_blocked');
  blockedSel.setAttribute('data-initial-val', '__CURRENT_WAITLIST__');
  blockedSel.value = '2';
  wbSandbox.openPoolDecisionModal('ANTH 101', 'AUT26', 'blocked@uw.edu', 'Blocked B', 'PhD', 'Strong', 'No', 'slotSel_blocked', fakeBtn);
  assert.strictEqual(getEl('poolDecisionModal').classList.contains('open'), true, '#poolDecisionModal must open on valid action');
  assert(getEl('poolDecisionP37Warn').innerHTML.includes('UW Policy 3.7 Warning') && getEl('poolDecisionP37Warn').style.display === 'block',
    '#poolDecisionModal must surface UW Policy 3.7 warning for blocked student');

  // AB3: openDecisionHistoryModal displays versioned history (v1, v2, timestamp, actor, course, action, Previous -> New, reason)
  wbSandbox.openDecisionHistoryModal('AUT26', 'alice@uw.edu', 'Alice A');
  assert.strictEqual(getEl('decisionHistoryModal').classList.contains('open'), true);
  const histHtml = getEl('decisionHistoryBody').innerHTML;
  assert(histHtml.includes('v1') && histHtml.includes('v2'), 'History modal must show version numbers v1 and v2');
  assert(histHtml.includes('gpc@uw.edu'), 'History modal must show Actor_Email');
  assert(histHtml.includes('ANTH 101'), 'History modal must show Course_Code');
  assert(histHtml.includes('Initial manual assign v1') && histHtml.includes('Temporary swap v2'), 'History modal must show full Reason_Note');
  assert(histHtml.includes('Assigned Slot #1') && histHtml.includes('Waitlist'), 'History modal must show Previous -> New state');
});

// ---------------------------------------------------------------------------
// 3. AB5 + AB6 + AB7 + AB8 + AB10: StudentProfilePage.html VM renderProfile()
// ---------------------------------------------------------------------------
test('AB5 + AB6 + AB7 + AB8 + AB10: StudentProfilePage unnumbered headings, exact section order, unfold triangles, Complete task before (optional)', () => {
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');

  // AB8 CSS triangle rules
  assert(spHtml.includes('.sec-title-wrap::before') && spHtml.includes("'▸'"), 'AB8: must define collapsed triangle ▸ on .sec-title-wrap::before');
  assert(spHtml.includes('details.sec-acc[open] > summary .sec-title-wrap::before') && spHtml.includes("'▾'"), 'AB8: must define open triangle ▾');

  const elements = {};
  const getEl = (id) => {
    if (!elements[id]) elements[id] = makeMockElement(id);
    return elements[id];
  };
  const spSandbox = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {} },
    document: {
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: makeMockElement('body', 'BODY')
    },
    google: {
      script: {
        run: {
          withSuccessHandler: function () { return this; },
          withFailureHandler: function () { return this; },
          getUnifiedStudentProfile: () => {}
        }
      }
    },
    confirm: () => true,
    alert: () => {},
    console
  };
  vm.createContext(spSandbox);
  const scripts = Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
  scripts.forEach((m, i) => {
    const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
    vm.runInContext(cleaned, spSandbox, { filename: 'StudentProfilePage#script' + i });
  });

  spSandbox.renderProfile({
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    program: 'PhD',
    subfield: 'Archaeology',
    seniority: 'PhD Candidate',
    mygradId: '99123',
    mygradStudentUrl: 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=99123',
    gpaMeetingLog: {
      canAccess: true,
      gpaTodosUrl: 'https://script.google.com/macros/s/TEST/exec?view=gpa-todos',
      notes: [
        {
          noteId: 'NOTE-1',
          meetingDate: '2026-12-01',
          noteText: 'Checked dissertation milestones.',
          createdBy: 'gpa@uw.edu',
          todos: [{ todoId: 'TODO-1', taskText: 'Send IRB draft', dueDate: '2026-12-10', status: 'Not started' }]
        }
      ]
    },
    policy37: {
      latestActive: {
        actionId: 'P37-1',
        stage: 'ALERT',
        stageLabel: 'Academic Alert',
        effectiveDate: '2026-11-01',
        resolutionDeadline: '2026-12-20',
        quarter: 'AUT26',
        blocksTaEligibility: true
      },
      blocksTaEligibility: true,
      daysRemaining: 14,
      isOverdue: false,
      history: [],
      stageGuidance: progressSvc.POLICY_37_STAGES_,
      policyUrl: progressSvc.POLICY_37_URL_
    },
    mygradSnapshot: { cumulativeGpa: '3.92', creditsEarned: '90', milestoneStatus: 'Candidacy' },
    fundingLedger: [],
    offersLedger: [],
    taEvaluations: [],
    gradReviewHistory: [],
    priorTaHistory: [],
    qualifiedCourses: [],
    courseTitles: {},
    oeaSparkSeries: [],
    oeaFileIds: []
  });

  const mainHtml = getEl('main').innerHTML;

  // AB5: Zero numbered prefixes ("1. ".."6. ") on any <h2> heading
  const h2Matches = Array.from(mainHtml.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)).map(m => m[1].replace(/<[^>]+>/g, '').trim());
  assert(h2Matches.length >= 6, 'Expected at least 6 <h2> section headings');
  h2Matches.forEach(h => {
    assert(!/^\d+\.\s+/.test(h), 'AB5: heading must not have numeric prefix: ' + h);
  });

  // AB6 + AB7: Exact top-to-bottom section order
  const orderedMarkers = [
    'id="policy37TopBanner"',
    'MyGrad Academic &amp; Enrollment Record',
    'Degree Milestones &amp; Quantitative Progress',
    'id="secGpaMeetingLog"',
    'Eligibility Status, Availability &amp; Qualified Part II Courses',
    'Multi-Year Guaranteed Funding &amp; TA Teaching Timeline',
    'Multi-Year Guaranteed Funding Ledger',
    'Prior 10-Year UW Anthropology TA History',
    'Offers Made &amp; Accepted Ledger',
    'TA Performance Feedback',
    'Graduate Review Academic Progress',
    'id="secPolicy37"'
  ];
  let prevIdx = -1;
  orderedMarkers.forEach(marker => {
    const pos = mainHtml.indexOf(marker);
    assert(pos !== -1, 'AB6/AB7: missing expected section marker: ' + marker);
    assert(pos > prevIdx, 'AB6/AB7: section out of order: ' + marker + ' (pos ' + pos + ' <= prev ' + prevIdx + ')');
    prevIdx = pos;
  });

  // AB8: Both #secGpaMeetingLog and #secPolicy37 have .sec-title-wrap and unfold tooltip
  const gpaSecMatch = mainHtml.match(/<details[^>]*id="secGpaMeetingLog"[\s\S]*?<\/summary>/i);
  const p37SecMatch = mainHtml.match(/<details[^>]*id="secPolicy37"[\s\S]*?<\/summary>/i);
  assert(gpaSecMatch && gpaSecMatch[0].includes('sec-title-wrap') && gpaSecMatch[0].includes('Click to unfold or collapse this section'),
    'AB8: #secGpaMeetingLog summary must wrap title in .sec-title-wrap with unfold tooltip');
  assert(p37SecMatch && p37SecMatch[0].includes('sec-title-wrap') && p37SecMatch[0].includes('Click to unfold or collapse this section'),
    'AB8: #secPolicy37 summary must wrap title in .sec-title-wrap with unfold tooltip');

  // AB10: "Complete task before (optional)" header above both main To-Do inputs and inline + Add To-Do inputs
  const completeBeforeCount = (mainHtml.match(/Complete task before \(optional\)/g) || []).length;
  assert(completeBeforeCount >= 2, 'AB10: Expected "Complete task before (optional)" header on both main To-Do composer and inline + Add To-Do row (found ' + completeBeforeCount + ')');
});

// ---------------------------------------------------------------------------
// 4. AB11: StudentProgressService NA Summary + GpaTodosPage.html NA-Only & Mixed VM Tests
// ---------------------------------------------------------------------------
test('AB11: buildGpaTodosList_ tracks naIgnoredCount & recentNotes; GpaTodosPage renders NA-only banner + auto-open #recentNotesAcc and mixed collapsed state', () => {
  const mgLinks = {
    'yesenn@uw.edu': { mygradId: '55501', studentUrl: 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=55501' },
    'alice@uw.edu': { mygradId: '55502', studentUrl: 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=55502' }
  };
  const appUrl = 'https://script.google.com/macros/s/TEST/exec';

  // Case 1: Live NA-only scenario (matching NOTE-20261206-yesenn-316 with Task_Text: 'NA')
  const naOnlyNotes = [
    { Note_ID: 'NOTE-20261206-yesenn-316', Student_Email: 'yesenn@uw.edu', Student_Name: 'Yesenia N', Meeting_Date: '2026-12-06', Note_Text: 'Check-in went smoothly; no follow-up tasks needed.', Created_By: 'gpa@uw.edu', Created_At: '2026-12-06T09:00:00Z' }
  ];
  const naOnlyTodos = [
    { Todo_ID: 'TODO-1', Note_ID: 'NOTE-20261206-yesenn-316', Student_Email: 'yesenn@uw.edu', Student_Name: 'Yesenia N', Task_Text: 'NA', Status: 'Not started', Created_At: '2026-12-06T09:00:00Z' }
  ];
  const naOnlyRes = progressSvc.buildGpaTodosList_(naOnlyTodos, naOnlyNotes, mgLinks, appUrl);
  assert.strictEqual(naOnlyRes.todos.length, 0);
  assert.strictEqual(naOnlyRes.naIgnoredCount, 1);
  assert.strictEqual(naOnlyRes.totalNotesCount, 1);
  assert.strictEqual(naOnlyRes.recentNotes.length, 1);
  assert.strictEqual(naOnlyRes.recentNotes[0].activeTodoCount, 0);
  assert.strictEqual(naOnlyRes.recentNotes[0].naTodoCount, 1);
  assert(naOnlyRes.recentNotes[0].profileUrl.includes('?view=student-profile&email=yesenn%40uw.edu'));
  assert.strictEqual(naOnlyRes.recentNotes[0].mygradStudentUrl, mgLinks['yesenn@uw.edu'].studentUrl);

  // Case 2: Mixed scenario (newest-first recentNotes + 1 active todo + 1 NA todo)
  const mixedNotes = naOnlyNotes.concat([
    { Note_ID: 'NOTE-20261207-alice-101', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Meeting_Date: '2026-12-07', Note_Text: 'Follow up on committee chair.', Created_By: 'gpa@uw.edu', Created_At: '2026-12-07T10:00:00Z' }
  ]);
  const mixedTodos = naOnlyTodos.concat([
    { Todo_ID: 'TODO-2', Note_ID: 'NOTE-20261207-alice-101', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Task_Text: 'Email committee chair', Due_Date: '2026-12-14', Status: 'Not started', Created_At: '2026-12-07T10:00:00Z' }
  ]);
  const mixedRes = progressSvc.buildGpaTodosList_(mixedTodos, mixedNotes, mgLinks, appUrl);
  assert.strictEqual(mixedRes.todos.length, 1);
  assert.strictEqual(mixedRes.naIgnoredCount, 1);
  assert.strictEqual(mixedRes.totalNotesCount, 2);
  assert.strictEqual(mixedRes.recentNotes[0].noteId, 'NOTE-20261207-alice-101', 'recentNotes must sort newest first');
  assert.strictEqual(mixedRes.recentNotes[0].activeTodoCount, 1);
  assert.strictEqual(mixedRes.recentNotes[1].naTodoCount, 1);

  // Run GpaTodosPage.html inline script in mocked DOM VM for BOTH scenarios
  const gpHtml = fs.readFileSync(path.join(appDir, 'GpaTodosPage.html'), 'utf8');
  const elements = {};
  const getEl = (id) => {
    if (!elements[id]) elements[id] = makeMockElement(id);
    return elements[id];
  };
  const gpSandbox = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800 },
    document: {
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    google: {
      script: {
        run: {
          withSuccessHandler: function () { return this; },
          withFailureHandler: function () { return this; },
          getGpaTodosPageData: () => {},
          updateGpaTodoStatus: () => {}
        }
      }
    },
    console
  };
  vm.createContext(gpSandbox);
  const scripts = Array.from(gpHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
  scripts.forEach((m, i) => {
    const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
    vm.runInContext(cleaned, gpSandbox, { filename: 'GpaTodosPage#script' + i });
  });

  // Scenario A: NA-only -> prominent #naSummaryNotice banner + #recentNotesAcc default OPEN
  gpSandbox.applyPageData(Object.assign({ appUrl }, naOnlyRes));
  assert.strictEqual(getEl('naSummaryNotice').style.display, 'block');
  assert(getEl('naSummaryNotice').textContent.includes('0 active To-Do items right now') && getEl('naSummaryNotice').textContent.includes('saved meeting note(s) recorded with "NA"'),
    'AB11: NA-only state must explain saved NA notes in #naSummaryNotice');
  const notesHtmlNaOnly = getEl('recentNotesContainer').innerHTML;
  assert(/<details[^>]*id="recentNotesAcc"[^>]*\bopen\b/i.test(notesHtmlNaOnly),
    'AB11: #recentNotesAcc must open automatically when todos.length === 0 && recentNotes.length > 0');
  assert(notesHtmlNaOnly.includes('2026-12-06') && notesHtmlNaOnly.includes('Yesenia N') && notesHtmlNaOnly.includes('MyGrad ↗') && notesHtmlNaOnly.includes('NA (no action items)'));

  // Scenario B: Mixed -> quiet NA hidden count + #recentNotesAcc COLLAPSED by default
  gpSandbox.applyPageData(Object.assign({ appUrl }, mixedRes));
  assert(getEl('naSummaryNotice').textContent.includes('1 entry/entries marked NA are hidden automatically'),
    'AB11: Mixed state must show quiet NA hidden count');
  const notesHtmlMixed = getEl('recentNotesContainer').innerHTML;
  assert(notesHtmlMixed.includes('id="recentNotesAcc"') && !/<details[^>]*id="recentNotesAcc"[^>]*\bopen\b/i.test(notesHtmlMixed),
    'AB11: #recentNotesAcc must be collapsed by default when active To-Dos exist');
  assert(notesHtmlMixed.includes('1 active To-Do(s)') && notesHtmlMixed.includes('NA (no action items)'));
});

// ---------------------------------------------------------------------------
// 5. Guard 1: Combined Apps Script V8 Global Scope Compile Across All 23 .gs Files
// ---------------------------------------------------------------------------
test('Guard 1: Combined Apps Script V8 global scope compiles cleanly across all 23 .gs files', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files in ta-allocation-workflow/app/');
  const combined = gsFiles
    .map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8'))
    .join('\n\n');
  new vm.Script(combined, { filename: 'combined_ta_allocation_23_wave_ab.gs' });
});

// ---------------------------------------------------------------------------
// 6. Guard 2: Strict Visual, A11y, Zero-Tufte, Single-Tooltip, Wave-D & vm.Script Across All 13 HTML Pages
// ---------------------------------------------------------------------------
test('Guard 2: All 13 HTML pages pass visual, a11y, zero-Tufte, zero-999px, single-tooltip, zero-scriptlet-JSON, sans-serif, and vm.Script guards', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 13, 'Expected 13 HTML pages in ta-allocation-workflow/app/');

  for (const f of htmlFiles) {
    const text = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/\btufte\b/i.test(text), f + ' must not contain word Tufte');
    assert(!/border-radius\s*:\s*999px/i.test(text), f + ' must not use border-radius: 999px');
    assert(!text.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify( scriptlet');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(text), f + ' must not contain SVG <title> elements');
    assert(!/\stitle\s*=\s*"/i.test(text), f + ' must not use native title="..." attributes');
    assert(text.includes('#4B2E83') || text.includes('#4b2e83'), f + ' must use UW Husky Purple #4B2E83');
    assert(/sans-serif/i.test(text), f + ' must use sans-serif font stack');

    const scriptBlocks = Array.from(text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scriptBlocks.length >= 1, f + ' missing inline <script>');
    scriptBlocks.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  }

  // WorkbenchPage SPIN_HTML guard + Wave D zero green/red dots after renderAllocationSummary
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert.strictEqual((wbHtml.match(/\bSPIN_HTML\b/g) || []).length, 2, 'WorkbenchPage SPIN_HTML count must stay 2');
  const sumIdx = wbHtml.indexOf('function renderAllocationSummary()');
  assert(sumIdx !== -1 && !wbHtml.slice(sumIdx).includes('🟢') && !wbHtml.slice(sumIdx).includes('🔴'),
    'Wave D guard: zero green/red dots after renderAllocationSummary()');

  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html', 'GpaTodosPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\n============================================================');
console.log(`Wave AB Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
