/**
 * Wave AF Comprehensive Cross-App Verification Suite (AF1–AF5, AF7 + Dual-App V8 Scope + 14-HTML Guards).
 *
 * Covers:
 *   - AF1: ta-allocation-workflow/README.md palette (#4B2E83/#8A5A00), ## Privacy Policy, style checks
 *   - AF2: EvalParser 4-part UW OEA / IASystem parser (Form F single Median, Priority 1-3, Page 2 skip,
 *     CEI 1-7 exclusion, label-free course/section/metadata), EvaluationBridge multi-section preservation,
 *     StudentProfilePage #oeaSparkBox section & scoreType labels/tooltips
 *   - AF3: Config 16-col unique GPA_Meeting_Notes schema (28 tabs), StudentProgressService edit/hide/unhide/
 *     soft-delete + revision history + GPC/author delete gate + open-todo archiving + Drive preservation,
 *     StudentProfilePage Manage menu, Edited (vN), #gpaHiddenNotesAcc & modals, GpaTodosPage Edited (vN) badge
 *   - AF4 & AF5: LaunchPage Q4 single-line reordered buttons (Roster Setup first) & #launchLiveEvalsBtn class="btn"
 *   - AF7: Grad Review RosterImport.gs course title resolution & profile/email metadata + RosterPage.html
 *     Husky Launch header, single #rosterTooltip (zero native title=), unifiedStudentLink, .uw-spin & confirmations
 *   - Guard 1: Combined V8 global scope compile across all 23 TA .gs files AND all 24 Grad Review .gs files
 *   - Guard 2: Visual, a11y, security & vm.Script guards across all 12 TA HTML pages + Grad Review RosterPage.html
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.join(__dirname, '..', '..', '..');
const appDir = path.join(__dirname, '..');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow', 'app');

const cfg = require(path.join(appDir, 'Config.gs'));
const evalParser = require(path.join(appDir, 'EvalParser.gs'));
const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
const ps = require(path.join(appDir, 'StudentProgressService.gs'));
const rosterImport = require(path.join(gprAppDir, 'RosterImport.gs'));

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
    files: [],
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
    scrollIntoView: () => {},
    closest: () => null
  };
}

console.log('Running Wave AF Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AF1: ta-allocation-workflow/README.md Palette & Style Compliance
// ---------------------------------------------------------------------------
test('AF1: ta-allocation-workflow/README.md documents #4B2E83 and #8A5A00, preserves ## Privacy Policy, and passes all style checks', () => {
  const subMd = fs.readFileSync(path.join(repoRoot, 'ta-allocation-workflow', 'README.md'), 'utf8');
  assert(/^## Privacy Policy$/m.test(subMd), 'Must preserve ## Privacy Policy');
  assert(subMd.includes('#4B2E83') && subMd.includes('#8A5A00'), 'Must document Husky #4B2E83 and warm-ochre #8A5A00');
  assert.strictEqual((subMd.match(/[—–]/g) || []).length, 0, 'Must contain zero em/en dashes');
  assert.strictEqual((subMd.match(/\b(lean|carry|weigh|stand|hold)\b/gi) || []).length, 0, 'Must contain zero banned standalone words');
  assert.strictEqual((subMd.match(/\b(?:don't|doesn't|didn't|won't|can't|isn't|aren't|wasn't|weren't|it's|that's|there's|you'll|we'll|they'll|you're|we're|they're|hasn't|haven't)\b/gi) || []).length, 0, 'Must contain zero contractions');
});

// ---------------------------------------------------------------------------
// 2. AF2: 4-Part Robust UW OEA / IASystem Parser, Multi-Section Series & Profile Chart
// ---------------------------------------------------------------------------
test('AF2: EvalParser Form F multi-section + Page 2 skip + Priority 1-3 + CEI 1-7 exclusion; EvaluationBridge multi-section series; Profile #oeaSparkBox labels', () => {
  // Multi-section Form F PDF with identical 3.8 medians, CEI 6.4 (must NEVER be extracted!), and Page 2 formative continuations
  const formFPdf = [
    'COURSE SUMMARY REPORT',
    'Term: Autumn 2025',
    'ARCHY 205 AD',
    'Principles Of Archaeology',
    'Course type: Face-to-Face',
    'Survey no: 317404',
    'Evaluation Form: F',
    'Responses: 11/24 (46% moderate)',
    'Overall Summative Rating',
    'Median',
    '3.8',
    '(0=lowest; 5=highest)',
    'Challenge and Engagement Index',
    'CEI: 6.4',
    'Term: Autumn 2025',
    'STANDARD FORMATIVE ITEMS',
    'Median 4.9 (0=lowest; 5=highest)',
    'COURSE SUMMARY REPORT',
    'Term: Autumn 2025',
    'ARCHY 205 AE',
    'Principles Of Archaeology',
    'Course type: Face-to-Face',
    'Survey no: 317405',
    'Evaluation Form: F',
    'Responses: 15/24 (63% high)',
    'Overall Summative Rating',
    'Median',
    '3.8',
    '(0=lowest; 5=highest)',
    'CEI: 5.9'
  ].join('\n');

  const formFRes = evalParser.extractOeaAcmScores_(formFPdf);
  assert.strictEqual(formFRes.length, 2, 'Must extract both AD and AE and skip Page 2 STANDARD FORMATIVE ITEMS');
  assert.strictEqual(formFRes[0].courseCode, 'ARCHY 205');
  assert.strictEqual(formFRes[0].section, 'AD');
  assert.strictEqual(formFRes[0].courseTitle, 'Principles Of Archaeology');
  assert.strictEqual(formFRes[0].quarterCode, 'AUT25');
  assert.strictEqual(formFRes[0].scoreType, 'MEDIAN');
  assert.strictEqual(formFRes[0].adjustedMedian, 3.8);
  assert.strictEqual(formFRes[0].surveyNo, '317404');
  assert.strictEqual(formFRes[0].evalForm, 'F');
  assert(formFRes[0].responses.includes('11/24'));
  assert.strictEqual(formFRes[1].section, 'AE');
  assert.strictEqual(formFRes[1].surveyNo, '317405');
  assert.strictEqual(formFRes[1].adjustedMedian, 3.8);

  // Priority 1: Two-value ACM report
  const acmPdf = [
    'COURSE SUMMARY REPORT',
    'Term: Winter 2026',
    'ANTH 204 A',
    'Reading Ethnography',
    'Overall Summative Rating',
    '4.2 4.5 (0=lowest; 5=highest)',
    'Challenge and Engagement Index CEI: 6.1'
  ].join('\n');
  const acmRes = evalParser.extractOeaAcmScores_(acmPdf);
  assert.strictEqual(acmRes.length, 1);
  assert.strictEqual(acmRes[0].scoreType, 'ACM');
  assert.strictEqual(acmRes[0].rawMedian, 4.2);
  assert.strictEqual(acmRes[0].adjustedMedian, 4.5);

  // Priority 3: Scrambled OCR fallback (still strictly excluding CEI > 5.0)
  const scrambledPdf = 'Term: Spring 2026\nBIO A 201 AA\nOverall Summative Rating\nCombined Median: 4.1\nChallenge and Engagement Index\nCEI: 6.7';
  const scrRes = evalParser.extractOeaAcmScores_(scrambledPdf);
  assert.strictEqual(scrRes.length, 1);
  assert.strictEqual(scrRes[0].adjustedMedian, 4.1);
  assert.strictEqual(scrRes[0].scoreType, 'MEDIAN');

  // CEI-only chunk (no valid 0-5 summative score) must yield 0 results
  const ceiOnly = 'Term: Spring 2026\nANTH 101\nOverall Summative Rating\nChallenge and Engagement Index\nCEI: 6.2';
  assert.strictEqual(evalParser.extractOeaAcmScores_(ceiOnly).length, 0, 'CEI 6.2 must never be extracted as summative score');

  // EvaluationBridge.buildOeaScoreSeries_ preserves BOTH ARCHY 205 AD and AE in AUT25 even with identical 3.8 score!
  const series = eb.buildOeaScoreSeries_([{ OEA_Evals_JSON: JSON.stringify(formFRes.concat(acmRes)) }], {});
  const aut25Bars = series.filter(s => s.quarterCode === 'AUT25' && s.hasScore);
  assert.strictEqual(aut25Bars.length, 2, 'AD and AE sections in AUT25 must stay distinct bars');
  assert(aut25Bars.some(b => b.section === 'AD' && b.barLabel.includes('AD') && b.scoreType === 'MEDIAN' && b.surveyNo === '317404'));
  assert(aut25Bars.some(b => b.section === 'AE' && b.barLabel.includes('AE') && b.scoreType === 'MEDIAN' && b.surveyNo === '317405'));

  // StudentProfilePage buildOeaSparkChartSvg displays section and OEA Summative Median / ACM metadata
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const svgFnMatch = spHtml.match(/function buildOeaSparkChartSvg\([\s\S]*?\n    \}/);
  assert(svgFnMatch, 'buildOeaSparkChartSvg not found');
  const svgCtx = {
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    tipAttrs: s => ' data-tip="' + String(s || '') + '"',
    lookupCourseTitle: () => ''
  };
  vm.createContext(svgCtx);
  vm.runInContext(svgFnMatch[0], svgCtx);
  const svgHtml = svgCtx.buildOeaSparkChartSvg(series, 4.03, {}, []);
  assert(svgHtml.includes('ARCHY 205 AD') && svgHtml.includes('ARCHY 205 AE'), 'Chart tooltips must include course + section');
  assert(svgHtml.includes('OEA Summative Median') && svgHtml.includes('OEA Adjusted Combined Median (ACM)'),
    'Chart tooltips must distinguish OEA Summative Median vs OEA Adjusted Combined Median (ACM)');
});

// ---------------------------------------------------------------------------
// 3. AF3 (Backend): 16-Col Schema, Validators, Edit/Hide/Unhide/Soft-Delete & Revision History
// ---------------------------------------------------------------------------
test('AF3 (Backend): 16-col unique GPA_Meeting_Notes schema, validators, edit/hide/unhide/soft-delete lifecycle, todo archiving, Drive preservation & audit log', () => {
  assert.strictEqual(Object.keys(cfg.CONFIG.TABS).length, 28);
  const noteCols = cfg.SHEET_SCHEMAS_.GPA_Meeting_Notes;
  assert.strictEqual(noteCols.length, 16, 'GPA_Meeting_Notes must have 16 unique columns');
  assert.strictEqual(new Set(noteCols).size, 16, 'GPA_Meeting_Notes must have zero duplicate headers');
  ['Record_Status', 'Version', 'Updated_At', 'Updated_By', 'Revision_History_JSON'].forEach(c => {
    assert(noteCols.includes(c), 'Missing column ' + c);
  });

  // Pure validator guards
  const baseRow = { Note_ID: 'N1', Created_By: 'gpa@uw.edu', Record_Status: 'ACTIVE', Meeting_Date: '2026-12-01' };
  const testSettings = { GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu' };
  assert.throws(() => ps.validateGpaNoteMutation_('EDIT', { noteText: 'Hi', reason: 'short' }, baseRow, 'gpa@uw.edu', testSettings), /at least 8/);
  assert.throws(() => ps.validateGpaNoteMutation_('HIDE', { reason: 'Duplicate entry', confirmText: 'NO' }, baseRow, 'gpa@uw.edu', testSettings), /Type HIDE/);
  assert.throws(() => ps.validateGpaNoteMutation_('UNHIDE', { reason: 'ok' }, Object.assign({}, baseRow, { Record_Status: 'HIDDEN' }), 'gpa@uw.edu', testSettings), /at least 5/);
  // Delete requires GPC or original author + checkbox + typed DELETE + >= 8 char reason
  assert.throws(() => ps.validateGpaNoteMutation_('DELETE', { reason: 'Duplicate accidental entry', confirmChecked: true, confirmText: 'DELETE' }, Object.assign({}, baseRow, { Created_By: 'other@uw.edu' }), 'gpa@uw.edu', testSettings), /GPC|original note author/i);
  assert.throws(() => ps.validateGpaNoteMutation_('DELETE', { reason: 'Duplicate accidental entry', confirmChecked: false, confirmText: 'DELETE' }, baseRow, 'gpa@uw.edu', testSettings), /confirmation box/);
  assert.throws(() => ps.validateGpaNoteMutation_('DELETE', { reason: 'Duplicate accidental entry', confirmChecked: true, confirmText: 'WRONG' }, baseRow, 'gpa@uw.edu', testSettings), /Type DELETE/);

  // Full stateful VM lifecycle: EDIT -> HIDE (archive open todos) -> UNHIDE -> SOFT DELETE
  const tables = {
    GPA_Meeting_Notes: [{
      _rowNumber: 2, Note_ID: 'NOTE-AF3-1', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A',
      Meeting_Date: '2026-12-01', Note_Text: 'Original text.', Created_By: 'gpa@uw.edu',
      Created_At: '2026-12-01T10:00:00Z', Updated_At: '2026-12-01T10:00:00Z',
      Attachment_File_ID: 'DRV-KEEP', Attachment_File_Name: 'form.pdf', Attachment_URL: 'https://drive.google.com/file/d/DRV-KEEP/view',
      Attachments_JSON: JSON.stringify([{ fileId: 'DRV-KEEP', fileName: 'form.pdf', url: 'https://drive.google.com/file/d/DRV-KEEP/view' }]),
      Record_Status: 'ACTIVE', Version: 1, Updated_By: 'gpa@uw.edu', Revision_History_JSON: '[]'
    }],
    GPA_Todo_Items: [
      { _rowNumber: 2, Todo_ID: 'T-OPEN', Note_ID: 'NOTE-AF3-1', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Task_Text: 'Follow up with chair', Status: 'Not started' },
      { _rowNumber: 3, Todo_ID: 'T-DONE', Note_ID: 'NOTE-AF3-1', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Task_Text: 'Already finished task', Status: 'Completed' }
    ]
  };
  const auditEvents = [];
  let trashedDrive = 0;

  const makeTab = (tabName) => {
    const hdrs = cfg.SHEET_SCHEMAS_[tabName];
    return {
      getLastColumn: () => hdrs.length,
      getRange: (r, c) => ({
        getValues: () => [hdrs],
        setNumberFormat: () => {},
        setFontWeight: () => {},
        setValue: (v) => {
          const row = tables[tabName][r - 2];
          if (row && hdrs[c - 1]) row[hdrs[c - 1]] = v;
        },
        setValues: (vals) => {
          const row = tables[tabName][r - 2];
          if (row) vals[0].forEach((v, i) => { if (hdrs[c - 1 + i]) row[hdrs[c - 1 + i]] = v; });
        }
      })
    };
  };

  const sb = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    getSettings_: () => testSettings,
    getActiveUserEmail_: () => 'gpa@uw.edu',
    isGpaOrGpcEmail_: () => true,
    getTab_: (name) => makeTab(name),
    readTabObjects_: (name) => tables[name].map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 })),
    DriveApp: { getFileById: () => ({ setTrashed: () => { trashedDrive++; } }) },
    SpreadsheetApp: { flush: () => {} },
    logAudit_: (action, entity, id) => auditEvents.push({ action, entity, id })
  };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentProgressService.gs'), 'utf8'), sb);

  // 1. EDIT -> v2
  const editRes = sb.editGpaMeetingNote({ noteId: 'NOTE-AF3-1', studentEmail: 'alice@uw.edu', meetingDate: '2026-12-02', noteText: 'Corrected milestone date.', reason: 'Fixed typo in meeting date' });
  assert.strictEqual(editRes.ok, true);
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Version, 2);
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Note_Text, 'Corrected milestone date.');
  assert(auditEvents.some(e => e.action === 'EDIT_GPA_NOTE'));

  // 2. HIDE with archiveLinkedTodos -> v3, moves to hiddenNotes, archives ONLY open todo (keeps Completed!)
  const hideRes = sb.hideGpaMeetingNote({ noteId: 'NOTE-AF3-1', studentEmail: 'alice@uw.edu', reason: 'Superseded by advisor note', confirmText: 'HIDE', archiveLinkedTodos: true });
  assert.strictEqual(hideRes.ok, true);
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Record_Status, 'HIDDEN');
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Version, 3);
  assert.strictEqual(hideRes.notes.length, 0, 'Hidden note must leave active notes');
  assert.strictEqual(hideRes.hiddenNotes.length, 1, 'Hidden note must appear in hiddenNotes');
  assert.strictEqual(tables.GPA_Todo_Items[0].Status, 'Archived', 'Open linked todo must be archived');
  assert.strictEqual(tables.GPA_Todo_Items[1].Status, 'Completed', 'Completed todo must stay Completed');
  assert(auditEvents.some(e => e.action === 'HIDE_GPA_NOTE'));

  // Cross-student To-Do list excludes HIDDEN note from recentNotes and Archived todo from todos
  const crossHidden = ps.buildGpaTodosList_(tables.GPA_Todo_Items, tables.GPA_Meeting_Notes, {}, 'https://script.google.com/exec');
  assert.strictEqual(crossHidden.recentNotes.length, 0, 'HIDDEN note must be excluded from recentNotes');
  assert(!crossHidden.todos.some(t => t.todoId === 'T-OPEN'), 'Archived todo must be excluded from active todos');

  // 3. UNHIDE -> v4, returns to active notes
  const unhideRes = sb.unhideGpaMeetingNote({ noteId: 'NOTE-AF3-1', studentEmail: 'alice@uw.edu', reason: 'Still relevant for committee review' });
  assert.strictEqual(unhideRes.ok, true);
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Record_Status, 'ACTIVE');
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Version, 4);
  assert.strictEqual(unhideRes.notes.length, 1);
  assert(auditEvents.some(e => e.action === 'UNHIDE_GPA_NOTE'));

  // 4. SOFT DELETE -> v5, excluded from BOTH notes and hiddenNotes, Drive file NEVER trashed!
  const delRes = sb.softDeleteGpaMeetingNote({ noteId: 'NOTE-AF3-1', studentEmail: 'alice@uw.edu', reason: 'Recorded on wrong student record', confirmChecked: true, confirmText: 'DELETE', archiveLinkedTodos: true });
  assert.strictEqual(delRes.ok, true);
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Record_Status, 'DELETED');
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Version, 5);
  assert.strictEqual(delRes.notes.length, 0);
  assert.strictEqual(delRes.hiddenNotes.length, 0);
  assert.strictEqual(trashedDrive, 0, 'Soft delete must NEVER trash Drive attachments');
  assert(auditEvents.some(e => e.action === 'SOFT_DELETE_GPA_NOTE'));
  const hist = ps.parseGpaRevisionHistory_(tables.GPA_Meeting_Notes[0].Revision_History_JSON);
  assert.strictEqual(hist.length, 4, 'Revision_History_JSON must record all 4 mutations (EDIT, HIDE, UNHIDE, DELETE)');
});

// ---------------------------------------------------------------------------
// 4. AF3 (Frontend): StudentProfilePage Manage Menu, Modals & Hidden Accordion + GpaTodosPage Edited Badge
// ---------------------------------------------------------------------------
test('AF3 (Frontend): StudentProfilePage Manage menu, Edited (vN), #gpaHiddenNotesAcc & crimson delete gating; GpaTodosPage Edited (vN) badge', () => {
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'alice@uw.edu';
  const spVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {}, location: { search: '', hash: '' } },
    document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: makeMockElement('body') },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getUnifiedStudentProfile: () => {} } } },
    URLSearchParams,
    console
  };
  vm.createContext(spVm);
  Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), spVm, { filename: 'sp_af3_' + i });
  });

  spVm.renderProfile({
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    program: 'PhD',
    gpaMeetingLog: {
      canAccess: true,
      gpaTodosUrl: '?view=gpa-todos',
      notes: [{
        noteId: 'N-ACT', meetingDate: '2026-12-02', noteText: 'Edited active note.', createdBy: 'gpa@uw.edu',
        version: 2, recordStatus: 'ACTIVE', todos: [], attachments: [],
        revisionHistory: [{ version: 2, action: 'EDIT', actor: 'gpa@uw.edu', timestamp: '2026-12-02T11:00:00Z', reason: 'Corrected date', previousNoteText: 'Old text' }]
      }],
      hiddenNotes: [{
        noteId: 'N-HID', meetingDate: '2026-11-10', noteText: 'Hidden old draft.', createdBy: 'gpa@uw.edu',
        version: 2, recordStatus: 'HIDDEN', todos: [], attachments: [], revisionHistory: []
      }]
    },
    policy37: { latestActive: null, blocksTaEligibility: false, history: [], stageGuidance: ps.POLICY_37_STAGES_, policyUrl: ps.POLICY_37_URL_ },
    fundingLedger: [], offersLedger: [], taEvaluations: [], gradReviewHistory: [], priorTaHistory: [], qualifiedCourses: [], courseTitles: {}, oeaSparkSeries: [], oeaFileIds: []
  });

  const mainHtml = getEl('main').innerHTML;
  assert(mainHtml.includes('class="gpa-manage-menu"') && mainHtml.includes('Manage ▾'), 'Must render collapsed Manage ▾ menu');
  assert(mainHtml.includes('Edit Note') && mainHtml.includes('Hide Note') && mainHtml.includes('Delete Note'));
  assert(mainHtml.includes('Edited (v2)') && mainHtml.includes('id="revHist_NACT"'), 'Must render Edited (v2) badge and inline revision history drawer');
  assert(mainHtml.includes('id="gpaHiddenNotesAcc"') && mainHtml.includes('Show hidden notes (1)') && mainHtml.includes('Restore / Unhide'),
    'Must render collapsed #gpaHiddenNotesAcc with Restore / Unhide');

  // Verify modals exist and crimson delete button stays disabled until reason>=8 + checkbox + DELETE
  assert(spHtml.includes('id="gpaEditModal"') && spHtml.includes('id="gpaHideModal"') && spHtml.includes('id="gpaDeleteModal"'));
  getEl('gpaDeleteReason').value = 'short';
  getEl('gpaDeleteConfirmCheck').checked = false;
  getEl('gpaDeleteConfirmInput').value = '';
  spVm.validateGpaDeleteModalInputs();
  assert.strictEqual(getEl('btnGpaDeleteSubmit').disabled, true, 'Delete button must stay disabled when incomplete');

  getEl('gpaDeleteReason').value = 'Duplicate note entered by mistake';
  getEl('gpaDeleteConfirmCheck').checked = true;
  getEl('gpaDeleteConfirmInput').value = 'DELETE';
  spVm.validateGpaDeleteModalInputs();
  assert.strictEqual(getEl('btnGpaDeleteSubmit').disabled, false, 'Delete button must enable when reason>=8, checked, and DELETE typed');

  // GpaTodosPage.html renders Edited (v2) badge in #recentNotesAcc
  const gpHtml = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html'), 'utf8');
  const gpEls = {};
  const gpGet = (id) => (gpEls[id] || (gpEls[id] = makeMockElement(id)));
  const gpVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800 },
    document: { getElementById: gpGet, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getGpaTodosPageData: () => {} } } },
    console
  };
  vm.createContext(gpVm);
  Array.from(gpHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), gpVm, { filename: 'gp_af3_' + i });
  });
  gpVm.applyPageData({
    todos: [],
    counts: { notStarted: 0, inProgress: 0, completed: 0, total: 0 },
    naIgnoredCount: 1,
    totalNotesCount: 1,
    recentNotes: [{ noteId: 'N1', studentEmail: 'alice@uw.edu', studentName: 'Alice A', meetingDate: '2026-12-02', noteText: 'Updated note.', version: 2, activeTodoCount: 0, naTodoCount: 1, profileUrl: '?view=student-profile&email=alice%40uw.edu', mygradStudentUrl: '' }]
  });
  assert(gpGet('recentNotesContainer').innerHTML.includes('Edited (v2)'), 'GpaTodosPage must render Edited (v2) badge for edited notes');
});

// ---------------------------------------------------------------------------
// 5. AF4 & AF5: LaunchPage Q4 Single-Line Reordered Buttons & #launchLiveEvalsBtn Primary Style
// ---------------------------------------------------------------------------
test('AF4 & AF5: LaunchPage Q4 puts Roster & Course Feedback Setup first on one non-wrapping line; #launchLiveEvalsBtn uses class="btn"', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');

  const q4Match = launchHtml.match(/else if \(t\.key === 'courseFeedback'\) \{([\s\S]*?)\} else if \(t\.key === 'evaluationsAndTimesheets'\)/);
  assert(q4Match, 'Could not locate courseFeedback block in LaunchPage.html');
  const q4Block = q4Match[1];
  const idxRoster = q4Block.indexOf('>Open Roster ↗</a>');
  const idxRelease = q4Block.indexOf('>Open Release ↗</a>');
  const idxPortal = q4Block.indexOf('>Open Read-Only Course Feedback ↗</a>');
  assert(idxRoster !== -1 && idxRelease !== -1 && idxPortal !== -1, 'AF4: Q4 must include all 3 action buttons');
  assert(idxRoster < idxRelease && idxRelease < idxPortal, 'AF4: Q4 order must be Roster Setup -> Review & Release Queue -> Read-Only Portal');
  assert(q4Block.includes('white-space:nowrap'), 'AF4: Q4 buttons must use white-space:nowrap');
  assert(launchHtml.includes("const singleLineFullWidthActions = t.key === 'courseFeedback'") && launchHtml.includes('flex-wrap:nowrap;overflow-x:auto'),
    'AF4: Q4 actions container must use single-line non-wrapping flex-wrap:nowrap;overflow-x:auto');

  // AF5: #launchLiveEvalsBtn uses class="btn" (not class="btn ok")
  const evalBtnMatch = launchHtml.match(/<button[^>]*id="launchLiveEvalsBtn"[^>]*>/);
  assert(evalBtnMatch, 'AF5: #launchLiveEvalsBtn not found');
  assert(evalBtnMatch[0].includes('class="btn btn-action"') && !evalBtnMatch[0].includes('btn ok'),
    'AF5 / AY5: #launchLiveEvalsBtn must use class="btn btn-action", not class="btn ok"');
});

// ---------------------------------------------------------------------------
// 6. AF7: Grad Review RosterImport.gs & RosterPage.html Upgrade
// ---------------------------------------------------------------------------
test('AF7: RosterImport course title resolution & profile/email fields; RosterPage Launch header, #rosterTooltip, unifiedStudentLink, .uw-spin & confirmations', () => {
  const titleMap = rosterImport.buildRosterCourseTitleMap_(
    [{ Courses_JSON: JSON.stringify([{ code: 'ANTH 417', title: 'Evolutionary Medicine' }]) }],
    [
      { Course_Code: 'ARCHY 450', Title: 'Archaeological Lab Methods' },
      { Course_Code: 'ARCHY 550', Title: 'Graduate Archaeological Lab' },
      { Course_Code: 'BIO A 344', Title: 'Human Osteology' },
      { Course_Code: 'BIO A 544', Title: 'Advanced Human Osteology' }
    ]
  );
  assert.strictEqual(rosterImport.resolveOfferingTitle_('ANTH 417 A', titleMap), 'Evolutionary Medicine');
  const jointTitle = rosterImport.resolveOfferingTitle_('ARCHY 450 A / ARCHY 550 A', titleMap);
  assert(jointTitle.includes('Archaeological Lab Methods') && jointTitle.includes('Graduate Archaeological Lab'),
    'Joint offering must resolve both course titles: ' + jointTitle);

  const riSrc = fs.readFileSync(path.join(gprAppDir, 'RosterImport.gs'), 'utf8');
  ['taProfileBaseUrl', 'taLaunchUrl', 'courseTitles', 'studentItems', 'viewerEmail'].forEach(tok => {
    assert(riSrc.includes(tok), 'AF7 RosterImport.gs missing ' + tok);
  });

  const rpHtml = fs.readFileSync(path.join(gprAppDir, 'RosterPage.html'), 'utf8');
  [
    // Wave AQ3: sign-out now lives in the shared top banner, not in the page header.
    '#4B2E83', '#85754D', "renderGprAdminNav_('roster', viewerEmail)", 'target="_top"',
    // Wave AS Part 4: the header link reads "Launch" (the page's agreed name), so the link's id is checked.
    'id="taLaunchLink"', 'id="refreshRosterBtn"', 'id="rosterTooltip"',
    'formatCourseWithTitleTip', 'unifiedStudentLink', 'setBtnBusy', 'uw-spin',
    'prefers-reduced-motion', 'guide-acc', 'id="datesMsg"', 'id="launchStatusMsg"'
  ].forEach(tok => {
    assert(rpHtml.includes(tok), 'AF7 RosterPage.html missing ' + tok);
  });
  assert(!/\stitle="/i.test(rpHtml), 'AF7: RosterPage.html must replace ALL native title= attributes with data-tip + aria-label');
});

// ---------------------------------------------------------------------------
// 7. Guard 1: Combined Apps Script V8 Global Scope Across BOTH Apps (23 TA + 24 Grad Review)
// ---------------------------------------------------------------------------
test('Guard 1: Combined V8 global scope compiles cleanly across all 23 TA Allocation .gs files AND all 24 Grad Review .gs files', () => {
  const taGs = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(taGs.length, 23, 'Expected 23 TA Allocation .gs files');
  new vm.Script(taGs.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n\n'), { filename: 'combined_ta_23_wave_af.gs' });

  const gprGs = fs.readdirSync(gprAppDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gprGs.length, 25, 'Expected 25 Grad Review .gs files');
  new vm.Script(gprGs.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(gprAppDir, f), 'utf8')).join('\n\n'), { filename: 'combined_gpr_25_wave_af.gs' });
});

// ---------------------------------------------------------------------------
// 8. Guard 2: Strict Visual, A11y, Security & vm.Script Guards Across All 12 TA HTML Pages + RosterPage.html
// ---------------------------------------------------------------------------
test('Guard 2: All 12 TA HTML pages + Grad Review RosterPage.html pass visual, a11y, zero-Tufte, zero-999px, single-tooltip, SPIN_HTML, Wave-D, zero-Confidential & vm.Script guards', () => {
  const taHtml = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort().map(f => ({ name: f, full: path.join(appDir, f) }));
  assert.strictEqual(taHtml.length, 12, 'Expected 12 TA Allocation HTML pages');
  const allPages = taHtml.concat([{ name: 'grad-progress-review-workflow/app/RosterPage.html', full: path.join(gprAppDir, 'RosterPage.html') }]);

  for (const p of allPages) {
    const text = fs.readFileSync(p.full, 'utf8');
    assert(!/\btufte\b/i.test(text), p.name + ' must not contain Tufte');
    assert(!/border-radius\s*:\s*999px/i.test(text), p.name + ' must not use border-radius: 999px');
    assert(!text.includes('<?= JSON.stringify('), p.name + ' must not use <?= JSON.stringify(');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(text), p.name + ' must not contain SVG <title>');
    assert(!/\stitle\s*=\s*"/i.test(text), p.name + ' must not use native title="..."');
    assert(text.includes('#4B2E83') || text.includes('#4b2e83'), p.name + ' must use UW Husky Purple #4B2E83');
    assert(/sans-serif/i.test(text), p.name + ' must use sans-serif font stack');

    const scripts = Array.from(text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, p.name + ' missing inline <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: p.name + '#script' + idx });
    });
  }

  ['LaunchPage.html', 'WorkbenchPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.strictEqual((html.match(/\bSPIN_HTML\b/g) || []).length, 2, f + ' SPIN_HTML count must stay 2');
  });

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const sumIdx = wbHtml.indexOf('function renderAllocationSummary()');
  assert(sumIdx !== -1 && !wbHtml.slice(sumIdx).includes('🟢') && !wbHtml.slice(sumIdx).includes('🔴'),
    'Wave D guard: zero green/red dots after renderAllocationSummary()');

  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(!/getSheetByName\(\s*['"]Confidential['"]\s*\)|readExternalSheetTabObjectsSafe_\([^)]*['"]Confidential['"]/.test(launchGs),
    'LaunchService.gs must NEVER read Confidential tab');
});

console.log('\n============================================================');
console.log(`Wave AF Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
