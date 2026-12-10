'use strict';

/**
 * Wave AT Part 1 verification suite:
 * - Shared shell hideAdvancedToggle (and byte-identical parity with Graduate Review)
 * - TA Allocation Routine moves (Workbench Sections 6 & 7, Launch Eval Deadlines & Weekly Reminders,
 *   Curation Criteria Editor & zero-read Criteria Picker)
 * - Confirmations and undo/restore on Workbench, Launch, and Student Profile
 *   (including Advising Meeting Notes version restore & Advanced deleted-note restore).
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const repoRoot = path.resolve(__dirname, '../../..');
const taAppDir = path.resolve(__dirname, '..');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow', 'app');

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
    Utilities: { getUuid: () => 'uuid-test', formatDate: () => '2026-12-09' },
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
    appendRow(arr) {
      data.push(arr.slice());
    },
    deleteRow(rowNum) {
      data.splice(rowNum - 1, 1);
    },
    insertColumnAfter() {
      data.forEach(r => r.push(''));
    }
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

console.log('Running Wave AT Part 1 verification suite...');

// 1. Shared shell hideAdvancedToggle & byte-identical parity
test('AT1: shared shell hides Advanced toggle only when hideAdvancedToggle is true, preserves adv state, and stays byte-identical across apps', () => {
  const taWeb = readFile(path.join(taAppDir, 'WebApp.gs'));
  const gprWeb = readFile(path.join(gprAppDir, 'WebApp.gs'));
  const markerStart = '/* === UW SHARED SHELL: START ===';
  const markerEnd = '/* === UW SHARED SHELL: END === */';
  const taBlock = taWeb.slice(taWeb.indexOf(markerStart), taWeb.indexOf(markerEnd));
  const gprBlock = gprWeb.slice(gprWeb.indexOf(markerStart), gprWeb.indexOf(markerEnd));
  assert.strictEqual(taBlock, gprBlock, 'Shared shell block must remain byte-identical');

  const ctx = loadVm([path.join(taAppDir, 'WebApp.gs')]);
  const barShown = ctx.uwShellBarHtml_({
    appId: 'ta',
    pageId: 'launch',
    cycleLabel: '2026–27',
    links: { taLaunch: 'https://x/?view=launch' },
    hideAdvancedToggle: false
  });
  const barHidden = ctx.uwShellBarHtml_({
    appId: 'ta',
    pageId: 'curation',
    cycleLabel: '2026–27',
    links: { taLaunch: 'https://x/?view=launch' },
    hideAdvancedToggle: true
  });
  assert(barShown.includes('id="uwAdvancedToggle"'), 'Standard pages must render #uwAdvancedToggle');
  assert(!barHidden.includes('id="uwAdvancedToggle"'), 'hideAdvancedToggle must omit #uwAdvancedToggle');
  assert(barHidden.includes('class="uw-suite-bar"'), 'Shell bar itself remains rendered');

  assert(taWeb.includes("const hideAdvancedToggle = Boolean(navOpts.hideAdvancedToggle) || activeView === 'curation';"),
    'renderTaAdminNav_ must hide toggle on curation and when opts.hideAdvancedToggle is set');
  const spHtml = readFile(path.join(taAppDir, 'StudentProfilePage.html'));
  assert(spHtml.includes("renderTaAdminNav_('student-profile', viewerEmail, '', '', { hideAdvancedToggle: !String(targetEmail || '').trim() })"),
    'StudentProfilePage must pass hideAdvancedToggle when targetEmail is empty');
  assert(taWeb.includes('uwShellBarScript_'), 'Shell script (which propagates &adv= across apps) remains intact');
});

// 2. TA Allocation Routine moves
test('AT1: Workbench Sections 6 & 7 moved to Routine while Section 5 stays in Advanced deep-dive', () => {
  const html = readFile(path.join(taAppDir, 'WorkbenchPage.html'));
  const deepDiveTag = '<div class="uw-adv-only" id="sumDeepDiveWrap">';
  const deepDiveIdx = html.indexOf(deepDiveTag);
  const sec5Idx = html.indexOf('5. Workload Balance, Match Quality &amp; Course Levels');
  const sec6Idx = html.indexOf('6. First-Time TAs, Waitlist Depth &amp; Missing CV');
  const sec7Idx = html.indexOf('7. Complete Applicant Status, Assignments &amp; Eligible Courses');
  assert(deepDiveIdx !== -1 && sec5Idx !== -1 && sec6Idx !== -1 && sec7Idx !== -1, 'All summary sections must exist');

  // Section 5 is inside #sumDeepDiveWrap, then #sumDeepDiveWrap closes before Section 6
  assert(deepDiveIdx < sec5Idx && sec5Idx < sec6Idx && sec6Idx < sec7Idx, 'Expected section order');
  const between5And6 = html.slice(sec5Idx, sec6Idx);
  // Two closing </div>s between Section 5 heading and Section 6 card: one closes .card, one closes #sumDeepDiveWrap
  const closingDivCount = (between5And6.match(/<\/div>/g) || []).length;
  assert(closingDivCount >= 3, 'Section 5 workloadBox, its card, and #sumDeepDiveWrap must close before Section 6');
  const sec6CardIdx = html.lastIndexOf('<div class="card">', sec6Idx);
  const sec7CardIdx = html.lastIndexOf('<div class="card">', sec7Idx);
  assert(!html.slice(sec6CardIdx, sec6Idx).includes('uw-adv-only'), 'Section 6 must be Routine');
  assert(!html.slice(sec7CardIdx, sec7Idx).includes('uw-adv-only'), 'Section 7 must be Routine');
});

test('AT1: Launch Q5 TA Evaluation Deadlines and Weekly Timesheet Reminders are in Routine', () => {
  const html = readFile(path.join(taAppDir, 'LaunchPage.html'));
  const evalTag = html.match(/<div[^>]*id="subEvalDeadlines"[^>]*>/);
  const remTag = html.match(/<div[^>]*id="subReminders"[^>]*>/);
  assert(evalTag, '#subEvalDeadlines must exist');
  assert(remTag, '#subReminders must exist');
  assert(!evalTag[0].includes('uw-adv-only'), '#subEvalDeadlines must be visible in Routine');
  assert(!remTag[0].includes('uw-adv-only'), '#subReminders must be visible in Routine');
});

test('AT1: ASE Document Editor Criteria Editor is in Routine with a zero-read Criteria Picker', () => {
  const html = readFile(path.join(taAppDir, 'CurationPage.html'));
  const cardTag = html.match(/<div[^>]*id="criteriaCatalogCard"[^>]*>/);
  assert(cardTag, '#criteriaCatalogCard must exist');
  assert(!cardTag[0].includes('uw-adv-only'), '#criteriaCatalogCard must not be uw-adv-only');
  assert(!html.includes('Edit Criteria Catalog (Advanced)'), 'Old "(Advanced)" button label must be removed');
  assert(html.includes('Jump to Criteria Editor'), 'Routine jump button should be present');
  assert(html.includes('id="critPicker"') && html.includes('id="critPickerFilter"'), 'Criteria picker controls must exist');

  // Test populateCriteriaPicker and onCriterionPick in VM using QUEUE_DATA.criteriaBySubfield
  const script = pageScript('CurationPage.html');
  const elements = {
    critPicker: { innerHTML: '', value: '' },
    critPickerFilter: { value: '' },
    cId: { value: '' },
    cSub: { value: 'ANTH' },
    cAlt: { value: '' },
    cPrompt: { value: '' },
    cSat: { value: '' },
    cRel: { value: '' },
    cNote: { value: '' }
  };
  const ctx = {
    CRITERIA_BY_ID: {},
    QUEUE_DATA: {
      criteriaBySubfield: {
        ARCHY: [
          { criterionId: 'ARCH_LAB', subfield: 'ARCHY', altGroupId: 'G1', promptText: 'Prior lab experience required.', satisfies: ['ARCHY 205'], relevant: ['ARCHY 300'] }
        ],
        'BIO A': [
          { criterionId: 'BIO_OSTEO', subfield: 'BIO A', altGroupId: 'G2', promptText: 'Human osteology training.', satisfies: ['BIO A 355'], relevant: ['BIO A 455'] }
        ]
      }
    },
    document: { getElementById: (id) => elements[id] || null },
    esc: (s) => String(s || '')
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFunction(script, '    function populateCriteriaPicker() {'),
    extractFunction(script, '    function onCriterionPick(criterionId) {')
  ].join('\n'), ctx);

  ctx.populateCriteriaPicker();
  assert(elements.critPicker.innerHTML.includes('ARCH_LAB') && elements.critPicker.innerHTML.includes('BIO_OSTEO'),
    'Picker lists criteria from all subfields');

  elements.critPickerFilter.value = 'osteo';
  ctx.populateCriteriaPicker();
  assert(!elements.critPicker.innerHTML.includes('ARCH_LAB') && elements.critPicker.innerHTML.includes('BIO_OSTEO'),
    'Picker filter narrows criteria without server calls');

  ctx.onCriterionPick('BIO_OSTEO');
  assert.strictEqual(elements.cId.value, 'BIO_OSTEO');
  assert.strictEqual(elements.cSub.value, 'BIO A');
  assert.strictEqual(elements.cAlt.value, 'G2');
  assert.strictEqual(elements.cPrompt.value, 'Human osteology training.');
  assert.strictEqual(elements.cSat.value, 'BIO A 355');
  assert.strictEqual(elements.cRel.value, 'BIO A 455');
});

// 3. Server undo/restore & guardrails
test('AT1: deleteCourseFillRow returns snapshot and restoreDeletedCourseFillRow restores assignments, rankings, and forecast exclusion', () => {
  const asgHeaders = ['Cycle_ID', 'Assignment_ID', 'Quarter', 'Course_Code', 'TA_Name', 'TA_Email', 'Assignment_Status'];
  const rankHeaders = ['Cycle_ID', 'Quarter', 'Course', 'Student_Email', 'Rank'];
  const asgSheet = makeFakeSheet(asgHeaders, [
    { Cycle_ID: '2026-2027', Assignment_ID: 'ASG-1', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Name: 'Jane Doe', TA_Email: 'jane@uw.edu', Assignment_Status: 'PROPOSED' },
    { Cycle_ID: '2026-2027', Assignment_ID: 'ASG-2', Quarter: 'WIN27', Course_Code: 'ANTH 202', TA_Name: 'Bob', TA_Email: 'bob@uw.edu', Assignment_Status: 'PROPOSED' }
  ]);
  const rankSheet = makeFakeSheet(rankHeaders, [
    { Cycle_ID: '2026-2027', Quarter: 'AUT26', Course: 'ANTH 101', Student_Email: 'jane@uw.edu', Rank: 1 }
  ]);
  const settingsState = { ACTIVE_CYCLE_ID: '2026-2027', EXCLUDED_COURSE_FILL_JSON: '{}' };
  const audits = [];
  const ctx = loadVm([path.join(taAppDir, 'StudentAppService.gs')], {
    CONFIG: {
      ACTIVE_CYCLE_ID: '2026-2027',
      TABS: { ASSIGNMENTS: 'Assignments', RANKED_APPLICANTS: 'Ranked_Applicants' }
    },
    SHEET_SCHEMAS_: {
      Assignments: asgHeaders,
      Ranked_Applicants: rankHeaders
    },
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => settingsState,
    upsertSetting_: (k, v) => { settingsState[k] = v; },
    normalizeCourseCode_: (c) => String(c || '').trim().toUpperCase(),
    normalizeQuarterShort_: (q) => String(q || '').trim().toUpperCase(),
    readTabObjects_: (name) => {
      const sh = name === 'Assignments' ? asgSheet : (name === 'Ranked_Applicants' ? rankSheet : null);
      if (!sh) return [];
      const h = sh._data[0];
      return sh._data.slice(1).map((row, idx) => {
        const obj = { _rowNumber: idx + 2 };
        h.forEach((k, i) => { obj[k] = row[i]; });
        return obj;
      });
    },
    appendTabObject_: (name, obj) => {
      const sh = name === 'Assignments' ? asgSheet : (name === 'Ranked_Applicants' ? rankSheet : null);
      const h = sh._data[0];
      sh.appendRow(h.map(k => (obj[k] !== undefined ? obj[k] : '')));
    },
    getTab_: (name) => name === 'Assignments' ? asgSheet : (name === 'Ranked_Applicants' ? rankSheet : null),
    getMasterSpreadsheet_: () => ({
      getSheetByName: (name) => name === 'Assignments' ? asgSheet : (name === 'Ranked_Applicants' ? rankSheet : null)
    }),
    logAudit_: (action, tab, id) => { audits.push({ action, tab, id }); },
    SpreadsheetApp: { flush: () => {} }
  });

  const delRes = ctx.deleteCourseFillRow({ cycleId: '2026-2027', courseCode: 'ANTH 101', quarter: 'AUT26', reason: 'Course cancelled' });
  assert.strictEqual(delRes.ok, true);
  assert.strictEqual(delRes.deletedAssignmentsCount, 1);
  assert.strictEqual(delRes.deletedRankedCount, 1);
  assert.strictEqual(asgSheet._data.length, 2, '1 header + 1 remaining assignment row');
  assert.strictEqual(rankSheet._data.length, 1, 'Ranked row removed');
  assert(delRes.snapshot && delRes.snapshot.assignments.length === 1 && delRes.snapshot.rankedApplicants.length === 1, 'Snapshot captures deleted rows');
  const exclAfterDel = JSON.parse(settingsState.EXCLUDED_COURSE_FILL_JSON);
  assert(exclAfterDel['2026-2027'] && Object.keys(exclAfterDel['2026-2027']).length === 1, 'Course added to EXCLUDED_COURSE_FILL_JSON');

  const restRes = ctx.restoreDeletedCourseFillRow(delRes.snapshot);
  assert.strictEqual(restRes.ok, true);
  assert.strictEqual(restRes.restoredAssignments, 1);
  assert.strictEqual(restRes.restoredRanked, 1);
  assert.strictEqual(asgSheet._data.length, 3, 'Deleted assignment row restored');
  assert.strictEqual(rankSheet._data.length, 2, 'Deleted ranked row restored');
  const exclAfterRest = JSON.parse(settingsState.EXCLUDED_COURSE_FILL_JSON);
  assert(!exclAfterRest['2026-2027'], 'Forecast exclusion cleared');
  assert(audits.some(a => a.action === 'RESTORE_COURSE_FILL_ROW'), 'Restore action audited');
});

test('AT1: verifyFundingLedgerRow returns previous state for Undo', () => {
  const headers = [
    'Ledger_ID', 'Cycle_ID', 'Student_Email', 'Student_Name', 'Funding_Type',
    'Funded_AU', 'Funded_WI', 'Funded_SP', 'Verification_Status', 'Exception_Note',
    'Verified_By', 'Verified_At'
  ];
  const sheet = makeFakeSheet(headers, [
    {
      Ledger_ID: 'FL-1', Cycle_ID: '2026-2027', Student_Email: 'stu@uw.edu', Student_Name: 'Student One',
      Funding_Type: 'TA', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'NO',
      Verification_Status: 'NEEDS_REVIEW', Exception_Note: 'Old note'
    }
  ]);
  const ctx = loadVm([path.join(taAppDir, 'FundingParser.gs')], {
    CONFIG: { ACTIVE_CYCLE_ID: '2026-2027', TABS: { STUDENT_FUNDING_LEDGER: 'Student_Funding_Ledger' } },
    SHEET_SCHEMAS_: { Student_Funding_Ledger: headers },
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => ({ ACTIVE_CYCLE_ID: '2026-2027' }),
    getTab_: () => sheet,
    readTabObjects_: () => [{
      _rowNumber: 2,
      Ledger_ID: 'FL-1', Cycle_ID: '2026-2027', Student_Email: 'stu@uw.edu', Student_Name: 'Student One',
      Funding_Type: 'TA', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'NO',
      Verification_Status: 'NEEDS_REVIEW', Exception_Note: 'Old note'
    }],
    logAudit_: () => {},
    SpreadsheetApp: { flush: () => {} }
  });

  const res = ctx.verifyFundingLedgerRow({
    cycleId: '2026-2027',
    ledgerId: 'FL-1',
    au: true,
    wi: true,
    sp: true,
    fundingType: 'FELLOWSHIP',
    verificationStatus: 'GPC_VERIFIED',
    exceptionNote: 'Updated'
  });
  assert.strictEqual(res.success, true);
  assert(res.previous, 'Previous state must be returned');
  assert.strictEqual(res.previous.verificationStatus, 'NEEDS_REVIEW');
  assert.strictEqual(res.previous.fundingType, 'TA');
  assert.strictEqual(res.previous.sp, false);
  assert.strictEqual(res.previous.exceptionNote, 'Old note');
});

test('AT1: saveGpcSettings blocks removing current user from admins (self-lockout guard)', () => {
  const written = {};
  const ctx = loadVm([path.join(taAppDir, 'LaunchService.gs')], {
    CONFIG: { ADVISOR_EMAIL: 'advisor@uw.edu' },
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => ({
      GPC_NAME: 'Current GPC',
      GPC_EMAIL: 'gpc@uw.edu',
      ADVISOR_EMAIL: 'advisor@uw.edu',
      ADMIN_EMAILS: ['gpc@uw.edu', 'advisor@uw.edu']
    }),
    upsertSetting_: (k, v) => { written[k] = v; },
    senderDisplayName_: (s) => (s && s.GPC_NAME) || 'GPC',
    logAudit_: () => {}
  });

  assert.throws(() => {
    ctx.saveGpcSettings({
      gpcName: 'Other GPC',
      gpcEmail: 'other@uw.edu',
      advisorEmail: 'advisor@uw.edu',
      additionalAdminEmails: ''
    });
  }, /remove your own account/i, 'Must throw self-lockout error when actor is missing from resulting admins');
  assert.strictEqual(Object.keys(written).length, 0, 'Must not write any settings when self-lockout is blocked');

  const okRes = ctx.saveGpcSettings({
    gpcName: 'Other GPC',
    gpcEmail: 'other@uw.edu',
    advisorEmail: 'advisor@uw.edu',
    additionalAdminEmails: 'gpc@uw.edu'
  });
  assert.strictEqual(okRes.success, true);
  assert(written.ADMIN_EMAILS.includes('gpc@uw.edu'), 'Saves when actor remains in admin list');
});

test('AT1: StudentProgressService restores soft-deleted Advising Meeting Notes (GPC or author, >=5-char reason) and exposes deletedNotes', () => {
  const noteHeaders = [
    'Note_ID', 'Student_Email', 'Student_Name', 'Meeting_Date', 'Note_Text',
    'Created_By', 'Created_At', 'Updated_By', 'Updated_At', 'Record_Status', 'Version', 'Revision_History_JSON'
  ];
  const noteSheet = makeFakeSheet(noteHeaders, [
    {
      Note_ID: 'NOTE-1', Student_Email: 'stu@uw.edu', Student_Name: 'Student One',
      Meeting_Date: '2026-10-15', Note_Text: 'Discussed qualifying exams.',
      Created_By: 'gpa@uw.edu', Created_At: '2026-10-15T10:00:00Z',
      Updated_By: 'gpa@uw.edu', Updated_At: '2026-10-16T10:00:00Z',
      Record_Status: 'DELETED', Version: 2, Revision_History_JSON: '[]'
    }
  ]);

  function readRows(tabName) {
    if (tabName !== 'GPA_Meeting_Notes') return [];
    const h = noteSheet._data[0];
    return noteSheet._data.slice(1).map((row, idx) => {
      const obj = { _rowNumber: idx + 2 };
      h.forEach((k, i) => { obj[k] = row[i]; });
      return obj;
    });
  }

  let activeActor = 'gpa2@uw.edu';
  const audits = [];
  const ctx = loadVm([path.join(taAppDir, 'StudentProgressService.gs')], {
    CONFIG: {
      TABS: { GPA_MEETING_NOTES: 'GPA_Meeting_Notes', GPA_TODO_ITEMS: 'GPA_Todo_Items' }
    },
    getActiveUserEmail_: () => activeActor,
    isGpaOrGpcEmail_: (em) => ['gpc@uw.edu', 'gpa@uw.edu', 'gpa2@uw.edu'].includes(String(em || '').toLowerCase()),
    assertGpaOrGpc_: () => activeActor,
    getSettings_: () => ({ GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu, gpa2@uw.edu' }),
    withProgressScriptLock_: (fn) => fn(),
    readTabObjects_: readRows,
    readAdvisingTabObjects_: readRows,
    getTab_: () => noteSheet,
    getAdvisingTab_: () => noteSheet,
    logAudit_: (action, tab, id, oldVal, newVal) => { audits.push({ action, tab, id, oldVal, newVal }); },
    SpreadsheetApp: { flush: () => {} }
  });

  // getStudentGpaMeetingLog_ separates deletedNotes
  const logBefore = ctx.getStudentGpaMeetingLog_(readRows('GPA_Meeting_Notes'), [], 'stu@uw.edu');
  assert.strictEqual(logBefore.notes.length, 0);
  assert.strictEqual(logBefore.deletedNotes.length, 1);
  assert.strictEqual(logBefore.deletedNotes[0].noteId, 'NOTE-1');

  // Non-author / non-GPC blocked
  assert.throws(() => {
    ctx.restoreDeletedGpaMeetingNote({ noteId: 'NOTE-1', studentEmail: 'stu@uw.edu', reason: 'Restoring accidental delete' });
  }, /original note author.*may restore/i);

  // Short reason blocked even for GPC
  activeActor = 'gpc@uw.edu';
  assert.throws(() => {
    ctx.restoreDeletedGpaMeetingNote({ noteId: 'NOTE-1', studentEmail: 'stu@uw.edu', reason: 'oops' });
  }, /at least 5 characters/i);

  // Valid restore by GPC succeeds
  const res = ctx.restoreDeletedGpaMeetingNote({
    noteId: 'NOTE-1',
    studentEmail: 'stu@uw.edu',
    reason: 'Deleted by mistake during cleanup'
  });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.recordStatus, 'ACTIVE');
  assert.strictEqual(res.version, 3);
  assert.strictEqual(res.notes.length, 1);
  assert.strictEqual(res.deletedNotes.length, 0);
  assert(audits.some(a => a.action === 'RESTORE_DELETED_GPA_NOTE' && a.oldVal === 'DELETED' && a.newVal === 'ACTIVE'));

  // Verify EvaluationBridge forwards deletedNotes
  const bridge = readFile(path.join(taAppDir, 'EvaluationBridge.gs'));
  assert(bridge.includes('deletedNotes: gpaLogBundle.deletedNotes || []'), 'EvaluationBridge must include deletedNotes in gpaMeetingLog');
});

// 4. Client confirmation & undo wiring
test('AT1: Workbench confirmStatusOverrideEdits prompts only on status change and wires Restore toasts for row and course deletes', () => {
  const html = readFile(path.join(taAppDir, 'WorkbenchPage.html'));
  const script = pageScript('WorkbenchPage.html');
  const confirmCalls = [];
  let proceedCount = 0;

  const ctx = {
    WB: { assignments: [{ Assignment_ID: 'ASG-1', TA_Name: 'Alice', Course_Code: 'ANTH 101', Quarter: 'AUT26', Assignment_Status: 'PROPOSED' }] },
    humanStatus: (s) => s,
    uwConfirm: (opts) => { confirmCalls.push(opts); return Promise.resolve(true); }
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFunction(script, '    function findAssignmentById(id) {'),
    extractFunction(script, '    function describeAssignment(id) {'),
    extractFunction(script, '    function confirmStatusOverrideEdits(edits, onProceed) {')
  ].join('\n'), ctx);

  // Notes-only edit: synchronous proceed, no confirm modal
  ctx.confirmStatusOverrideEdits([{ assignmentId: 'ASG-1', gpcNotes: 'Only notes' }], () => { proceedCount++; });
  assert.strictEqual(confirmCalls.length, 0, 'Notes-only edit should not trigger status override modal');
  assert.strictEqual(proceedCount, 1, 'Notes-only edit proceeds immediately');

  // Status change edit: triggers uwConfirm naming the row and statuses
  ctx.confirmStatusOverrideEdits([{ assignmentId: 'ASG-1', assignmentStatus: 'ACCEPTED' }], () => { proceedCount++; });
  assert.strictEqual(confirmCalls.length, 1, 'Status change must trigger uwConfirm');
  assert(confirmCalls[0].message.includes('PROPOSED') && confirmCalls[0].message.includes('ACCEPTED'),
    'Status override confirmation must list old and new status');

  // Course-fill and assignment row delete confirmations + Restore toast wiring
  assert(html.includes('restoreDeletedCourseFillRow(snapshot)'), 'Course-fill undo must call restoreDeletedCourseFillRow');
  assert(html.includes('restoreDeletedAssignmentRow(deletedRow)'), 'Assignment row undo must call restoreDeletedAssignmentRow');
  assert(html.includes("okText: 'Remove course'"), 'Course-fill delete must confirm via uwConfirm');
  assert(html.includes("title: 'Delete assignment row?'"), 'Assignment row delete must confirm via uwConfirm');
});

test('AT1: Launch confirmations & undo toasts wired for Funding Ledger, Make Live Year, GPC settings, and Reset dates', () => {
  const html = readFile(path.join(taAppDir, 'LaunchPage.html'));
  assert(html.includes('undoVerifyLedger(res.previous, who)'),
    'verifyLedger must offer Undo using res.previous');
  assert(html.includes('revertActiveCycle(prevCycle, activeNow)'),
    'confirmSetActiveCycle must offer Undo toast to revert active cycle');
  assert(html.includes('function undoResetDates(cycleId, prevSchedule)') &&
    html.includes('undoResetDates(savedCycle, prevSchedule)'),
    'resetDatesBtn must offer Undo toast');
  const gpcBlockStart = html.indexOf("getElementById('saveGpcBtn')");
  const gpcBlock = html.slice(gpcBlockStart, gpcBlockStart + 2500);
  assert(gpcBlock.includes('uwConfirm(') && gpcBlock.includes('would lose staff access'),
    'saveGpcBtn must block self-lockout and confirm via uwConfirm');
  const resetBlockStart = html.indexOf("getElementById('resetDatesBtn').addEventListener('click'");
  const resetBlock = html.slice(resetBlockStart, resetBlockStart + 1800);
  assert(resetBlockStart !== -1 && resetBlock.includes('uwConfirm('), 'resetDatesBtn must confirm via uwConfirm');
});

test('AT1: Student Profile wires funding verify confirmation/undo, Policy 3.7 confirmation, note version restore, and Advanced deleted-notes restore', () => {
  const html = readFile(path.join(taAppDir, 'StudentProfilePage.html'));
  assert(html.includes('undoProfileLedgerVerify(res.previous, who)'),
    'verifyProfileLedgerRow must offer Undo');
  const verifyStart = html.indexOf('async function verifyProfileLedgerRow(');
  assert(verifyStart !== -1 && html.slice(verifyStart, verifyStart + 1200).includes('uwConfirm('),
    'verifyProfileLedgerRow must confirm via uwConfirm');
  const p37Start = html.indexOf('async function recordPolicy37WithoutEmail(');
  assert(p37Start !== -1 && html.slice(p37Start, p37Start + 1800).includes('uwConfirm(') &&
    /permanent/i.test(html.slice(p37Start, p37Start + 1800)),
    'recordPolicy37WithoutEmail confirmation must warn of permanent record');
  assert(html.includes('Restore this version') && html.includes('function restoreGpaNoteVersion('),
    'Edit history must provide Restore this version button');
  assert(html.includes('id="gpaDeletedNotesAcc" class="gpa-hidden-acc uw-adv-only"') &&
    html.includes('function renderGpaDeletedNotesHtml(') &&
    html.includes('.restoreDeletedGpaMeetingNote({'),
    'Deleted notes accordion must be Advanced-only and call restoreDeletedGpaMeetingNote');
});

console.log('\n' + (failed === 0 ? 'ALL ' + passed + ' WAVE AT PART 1 TESTS PASSED.' : (failed + ' WAVE AT PART 1 TEST(S) FAILED, ' + passed + ' passed.')));
if (failed > 0) process.exit(1);
