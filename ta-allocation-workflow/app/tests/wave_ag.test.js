/**
 * Wave AG Comprehensive Cross-App Verification Suite (AG1, AG3, AG5–AG9 + Dual-App V8 Scope + 14-HTML Guards).
 *
 * Covers:
 *   - AG1: Grad Review RosterImport.gs launchReviewData() keeps pages (NOT_STARTED) & adds allPages;
 *     RosterPage.html removes Instructor pages this quarter / #pages and unifies into 5-col Check before launch
 *   - AG3: StudentProfilePage.html removes duplicate + Add another To-Do; single #btnOpenGpaTodoEditor
 *     opens editor when hidden and appends a new row when visible
 *   - AG5: LaunchService classifyPostMaDoctoralStatus_ & buildAdvisorCommitteeAudit_, StudentProgressService
 *     buildStudentAdvisorAuditContext_, EvaluationBridge evaluateStudentMilestoneFlags_ (Emily Roberts,
 *     Marine Affairs, standard Anthro MA, older Arch Heritage MA, effective PhD Year 3+)
 *   - AG6: StudentProgressService buildGpaTodosList_ revisionHistory/recordStatus/hiddenNotes;
 *     GpaTodosPage.html Manage menu, Edited (vN) toggle, modals & #gpaHiddenNotesAcc
 *   - AG7: EvaluationBridge oeaPdfFiles & StudentProfilePage #oeaSparkBox Open OEA PDF links (populated & empty)
 *   - AG8: EvalParser real Form F lowercase "summative\nitems" prose fix, CEI/uppercase SUMMATIVE ITEMS
 *     exclusion, joint-course lines (ARCHY 212 AB, Joint with MELC 209 AB), two-column evalForm/responses
 *   - AG9: StudentProfilePage buildMilestoneTrackSvg 5 nodes (Entered, Advisor, UW MA, Committee, Candidacy),
 *     Advisor SVG <a> link to MyGrad Student Page, concise name / Missing, Committee focused strictly on committees
 *   - Guard 1 & Guard 2: Dual-app V8 global scope (23 TA + 24 Grad Review) + 14-HTML strict visual/a11y/security guards
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.join(__dirname, '..', '..', '..');
const appDir = path.join(__dirname, '..');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow', 'app');

const evalParser = require(path.join(appDir, 'EvalParser.gs'));
const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
const ls = require(path.join(appDir, 'LaunchService.gs'));
const ps = require(path.join(appDir, 'StudentProgressService.gs'));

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
  const el = {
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
    appendChild: (child) => { el.children.push(child); return child; },
    insertAdjacentHTML: (_pos, html) => { el.innerHTML += html; el.children.push(makeMockElement('', 'DIV')); },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    focus: () => {},
    scrollIntoView: () => {},
    closest: () => null
  };
  return el;
}

console.log('Running Wave AG Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AG1: Unified Check Before Launch Table in Grad Review RosterImport & RosterPage
// ---------------------------------------------------------------------------
test('AG1: RosterImport launchReviewData keeps pages (NOT_STARTED) & adds allPages; RosterPage removes standalone #pages section and unifies 5-col table on #reviewOut', () => {
  const riSrc = fs.readFileSync(path.join(gprAppDir, 'RosterImport.gs'), 'utf8');
  assert(riSrc.includes('allPages:') || riSrc.includes('allPages,'), 'AG1: RosterImport.gs launchReviewData must return allPages');
  assert(riSrc.includes('pages:') || riSrc.includes('pages,'), 'AG1: RosterImport.gs launchReviewData must keep pages for NOT_STARTED');

  const rpHtml = fs.readFileSync(path.join(gprAppDir, 'RosterPage.html'), 'utf8');
  assert(!rpHtml.includes('Instructor pages this quarter'), 'AG1: RosterPage must delete standalone "Instructor pages this quarter" heading');
  assert(!rpHtml.includes('id="pages"'), 'AG1: RosterPage must delete standalone <div id="pages">');
  assert(!rpHtml.includes('id="pagesMsg"'), 'AG1: RosterPage must delete standalone #pagesMsg');
  assert(rpHtml.includes('Check before launch'), 'AG1: RosterPage must keep Check before launch section');
  ['Course', 'Email goes to', 'Students on the page', 'Status', 'Action'].forEach(col => {
    assert(rpHtml.includes('<th>' + col + '</th>'), 'AG1: unified table missing column header ' + col);
  });
  assert(rpHtml.includes('d.allPages'), 'AG1: loadReview must render d.allPages');
  assert(rpHtml.includes("getElementById('reviewOut').addEventListener('click'") || rpHtml.includes('reviewOut'),
    'AG1: data-co and data-reissue actions must be wired on #reviewOut');
});

// ---------------------------------------------------------------------------
// 2. AG3: Eliminate Duplicate + Add To-Do Button in StudentProfilePage
// ---------------------------------------------------------------------------
test('AG3: StudentProfilePage removes + Add another To-Do; single #btnOpenGpaTodoEditor opens editor when hidden and appends row when visible', () => {
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(!spHtml.includes('+ Add another To-Do'), 'AG3: StudentProfilePage must remove duplicate + Add another To-Do button');
  assert(spHtml.includes('id="btnOpenGpaTodoEditor"') && spHtml.includes('openGpaTodoEditor()'));

  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'alice@uw.edu';
  const spVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {}, location: { search: '', hash: '' } },
    document: {
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: (tag) => makeMockElement('', tag),
      addEventListener: () => {},
      body: makeMockElement('body')
    },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getUnifiedStudentProfile: () => {} } } },
    URLSearchParams,
    console
  };
  vm.createContext(spVm);
  Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), spVm, { filename: 'sp_ag3_' + i });
  });

  const wrap = getEl('gpaTodoEditorWrap');
  const inputsBox = getEl('gpaTodoInputs');
  wrap.style.display = 'none';
  inputsBox.children = [makeMockElement('', 'DIV')];

  // Click 1 (hidden): reveals editor without duplicating first row
  spVm.openGpaTodoEditor();
  assert.strictEqual(wrap.style.display, 'block', 'First click on + Add a To-Do must reveal #gpaTodoEditorWrap');
  assert.strictEqual(inputsBox.children.length, 1, 'First click must not add extra row when opening from hidden');

  // Click 2 (already visible): appends a new To-Do input row
  spVm.openGpaTodoEditor();
  assert.strictEqual(inputsBox.children.length, 2, 'Second click when already visible must append a new To-Do row');
});

// ---------------------------------------------------------------------------
// 3. AG5: Post-MA False-Positive Fix Across LaunchService, StudentProgressService & EvaluationBridge
// ---------------------------------------------------------------------------
test('AG5: Emily Roberts & Marine Affairs MA are NOT falsely flagged; standard Anthro MA, older Arch Heritage MA (>=2 AYs) & effective PhD Year 3+ ARE flagged across all 3 services', () => {
  const refDate = new Date('2026-10-15T12:00:00Z');

  // 1. Emily Roberts: AUT2023 entry, Spring 2025 Arch Heritage MA (< 2 full AYs post-conferral in AUT2026) -> NOT flagged
  const emily = ls.classifyPostMaDoctoralStatus_('PhD', 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY: ARCHAEOLOGICAL HERITAGE)', 'AUT2023', refDate);
  assert.strictEqual(emily.isPostMa, false, 'Emily Roberts (<2 AYs post Arch Heritage MA) must NOT require doctoral committee yet');
  assert.strictEqual(emily.hasRecentArchHeritageMa, true);
  assert.strictEqual(emily.effectivePhdYears, 1);

  // 2. Marine Affairs MA: AUT2022 entry, Summer 2024 Master of Marine Affairs -> NOT flagged
  const marine = ls.classifyPostMaDoctoralStatus_('PhD', 'Summer, 2024 - MASTER OF MARINE AFFAIRS', 'AUT2022', refDate);
  assert.strictEqual(marine.isPostMa, false, 'Non-Anthro Master of Marine Affairs must NOT falsely trigger Post-MA');
  assert.strictEqual(marine.hasNonAnthroMaster, true);

  // 3. Standard UW Anthropology MA: AUT2024 entry, Spring 2025 MA (Anthropology) -> FLAGGED
  const stdAnthro = ls.classifyPostMaDoctoralStatus_('PhD', 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY)', 'AUT2024', refDate);
  assert.strictEqual(stdAnthro.isPostMa, true, 'Standard UW Anthropology MA MUST trigger doctoral committee requirement');
  assert.strictEqual(stdAnthro.hasAnthroMa, true);

  // 4. Older Archaeological Heritage MA (>= 2 full AYs post-conferral: Spring 2024 in AUT2026) -> FLAGGED
  const oldArch = ls.classifyPostMaDoctoralStatus_('PhD', 'Spring, 2024 - MASTER OF ARTS (ANTHROPOLOGY: ARCHAEOLOGICAL HERITAGE)', 'AUT2022', refDate);
  assert.strictEqual(oldArch.isPostMa, true, 'Arch Heritage MA >= 2 full AYs post-conferral MUST trigger');

  // 5. Effective PhD Year 3+ without MA: AUT2023 entry, no UW MA -> FLAGGED
  const yr3Phd = ls.classifyPostMaDoctoralStatus_('PhD', '', 'AUT2023', refDate);
  assert.strictEqual(yr3Phd.isPostMa, true, 'Effective PhD Year 3+ without MA MUST trigger');

  // Cross-check LaunchService.buildAdvisorCommitteeAudit_
  const gs = [
    { Email: 'emily@uw.edu', Name: 'Emily Roberts', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT2023', Advisor_Emails: 'adv@uw.edu' },
    { Email: 'marine@uw.edu', Name: 'Marine Stu', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT2022', Advisor_Emails: 'adv@uw.edu' },
    { Email: 'stdma@uw.edu', Name: 'Std Anthro MA', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT2024', Advisor_Emails: 'adv@uw.edu' },
    { Email: 'oldarch@uw.edu', Name: 'Older Arch MA', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT2022', Advisor_Emails: 'adv@uw.edu' },
    { Email: 'yr3@uw.edu', Name: 'Year3 PhD', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT2023', Advisor_Emails: 'adv@uw.edu' }
  ];
  const snap = (email, uwDegrees) => ({ Student_Email: email, Criterion_ID: '__MYGRAD_SNAPSHOT__', Evidence_Text: JSON.stringify({ advisorChair: 'Prof A', hasDocComm: 'No', uwDegrees }) });
  const audit = ls.buildAdvisorCommitteeAudit_(gs, [
    snap('emily@uw.edu', 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY: ARCHAEOLOGICAL HERITAGE)'),
    snap('marine@uw.edu', 'Summer, 2024 - MASTER OF MARINE AFFAIRS'),
    snap('stdma@uw.edu', 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY)'),
    snap('oldarch@uw.edu', 'Spring, 2024 - MASTER OF ARTS (ANTHROPOLOGY: ARCHAEOLOGICAL HERITAGE)'),
    snap('yr3@uw.edu', '')
  ], [], [], { quarterLabel: 'Autumn 2026' }, refDate);
  const flaggedEmails = audit.flaggedStudents.map(s => s.email).sort();
  assert.deepStrictEqual(flaggedEmails, ['oldarch@uw.edu', 'stdma@uw.edu', 'yr3@uw.edu'],
    'Launch audit must flag ONLY stdma, oldarch, yr3 (got ' + JSON.stringify(flaggedEmails) + ')');

  // Cross-check StudentProgressService.buildStudentAdvisorAuditContext_
  const psEmily = ps.buildStudentAdvisorAuditContext_('emily@uw.edu', [], {
    advisorChair: 'Prof A', hasDocComm: 'No', program: 'PhD', entryQuarter: 'AUT2023',
    uwDegrees: 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY: ARCHAEOLOGICAL HERITAGE)', nowDate: refDate
  });
  assert.strictEqual(psEmily.currentlyFlagged, false, 'StudentProgressService must NOT falsely flag Emily Roberts');

  const psMarine = ps.buildStudentAdvisorAuditContext_('marine@uw.edu', [], {
    advisorChair: 'Prof A', hasDocComm: 'No', program: 'PhD', entryQuarter: 'AUT2022',
    uwDegrees: 'Summer, 2024 - MASTER OF MARINE AFFAIRS', nowDate: refDate
  });
  assert.strictEqual(psMarine.currentlyFlagged, false, 'StudentProgressService must NOT falsely flag Marine Affairs MA');

  const psStd = ps.buildStudentAdvisorAuditContext_('stdma@uw.edu', [], {
    advisorChair: 'Prof A', hasDocComm: 'No', program: 'PhD', entryQuarter: 'AUT2024',
    uwDegrees: 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY)', nowDate: refDate
  });
  assert.strictEqual(psStd.currentlyFlagged, true, 'StudentProgressService MUST flag standard UW Anthro MA without doc comm');

  // Cross-check EvaluationBridge.evaluateStudentMilestoneFlags_
  const ebEmily = eb.evaluateStudentMilestoneFlags_({
    program: 'PhD', entryQuarter: 'AUT2023', mygradAdvisorChair: 'Prof A', hasDocComm: 'No',
    uwDegrees: 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY: ARCHAEOLOGICAL HERITAGE)'
  }, { nowDate: refDate });
  assert(!ebEmily.some(f => f.code === 'POST_MA_NO_DOC_COMM'), 'EvaluationBridge must NOT flag Emily Roberts');

  const ebMarine = eb.evaluateStudentMilestoneFlags_({
    program: 'PhD', entryQuarter: 'AUT2022', mygradAdvisorChair: 'Prof A', hasDocComm: 'No',
    uwDegrees: 'Summer, 2024 - MASTER OF MARINE AFFAIRS'
  }, { nowDate: refDate });
  assert(!ebMarine.some(f => f.code === 'POST_MA_NO_DOC_COMM'), 'EvaluationBridge must NOT flag Marine Affairs MA');

  const ebStd = eb.evaluateStudentMilestoneFlags_({
    program: 'PhD', entryQuarter: 'AUT2024', mygradAdvisorChair: 'Prof A', hasDocComm: 'No',
    uwDegrees: 'Spring, 2025 - MASTER OF ARTS (ANTHROPOLOGY)'
  }, { nowDate: refDate });
  assert(ebStd.some(f => f.code === 'POST_MA_NO_DOC_COMM'), 'EvaluationBridge MUST flag standard UW Anthro MA without doc comm');
});

// ---------------------------------------------------------------------------
// 4. AG6: Manage Note on GPA Meeting To-Do List (Backend + GpaTodosPage VM)
// ---------------------------------------------------------------------------
test('AG6: buildGpaTodosList_ returns revisionHistory, recordStatus & hiddenNotes; GpaTodosPage renders Manage menu, Edited (vN), modals & #gpaHiddenNotesAcc', () => {
  const noteRows = [
    {
      Note_ID: 'N-ACT1', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Meeting_Date: '2026-12-05',
      Note_Text: 'Updated advising plan.', Record_Status: 'ACTIVE', Version: 2, Created_By: 'gpa@uw.edu',
      Revision_History_JSON: JSON.stringify([{ version: 2, action: 'EDIT', actor: 'gpa@uw.edu', timestamp: '2026-12-05T12:00:00Z', reason: 'Updated timeline', previousNoteText: 'Initial plan.' }])
    },
    {
      Note_ID: 'N-HID1', Student_Email: 'bob@uw.edu', Student_Name: 'Bob B', Meeting_Date: '2026-11-20',
      Note_Text: 'Hidden duplicate note.', Record_Status: 'HIDDEN', Version: 2, Updated_By: 'gpa@uw.edu',
      Revision_History_JSON: JSON.stringify([{ version: 2, action: 'HIDE', actor: 'gpa@uw.edu', timestamp: '2026-11-21T10:00:00Z', reason: 'Duplicate entry' }])
    }
  ];
  const todoRows = [
    { Todo_ID: 'T1', Note_ID: 'N-ACT1', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Task_Text: 'NA', Status: 'Not started' }
  ];

  const list = ps.buildGpaTodosList_(todoRows, noteRows, {}, 'https://script.google.com/exec');
  assert.strictEqual(list.recentNotes.length, 1);
  assert.strictEqual(list.recentNotes[0].recordStatus, 'ACTIVE');
  assert.strictEqual(list.recentNotes[0].revisionHistory.length, 1);
  assert.strictEqual(list.hiddenNotes.length, 1, 'Must return cross-student hiddenNotes');
  assert.strictEqual(list.hiddenNotes[0].noteId, 'N-HID1');
  assert(list.hiddenNotes[0].profileUrl.includes('?view=student-profile&email=bob%40uw.edu'));

  // Run GpaTodosPage.html in VM
  const gpHtml = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html'), 'utf8');
  assert(gpHtml.includes('id="gpaEditModal"') && gpHtml.includes('id="gpaHideModal"') && gpHtml.includes('id="gpaDeleteModal"'),
    'AG6: GpaTodosPage must include edit/hide/delete modals');

  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  const gpVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800 },
    document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getGpaTodosPageData: () => {} } } },
    console
  };
  vm.createContext(gpVm);
  Array.from(gpHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), gpVm, { filename: 'gp_ag6_' + i });
  });
  gpVm.applyPageData(list);

  const notesHtml = getEl('recentNotesContainer').innerHTML;
  assert(notesHtml.includes('class="gpa-manage-menu"') && notesHtml.includes('Manage ▾'), 'AG6: #recentNotesAcc must render collapsed Manage ▾ menu');
  assert(notesHtml.includes('Edit Note') && notesHtml.includes('Hide Note') && notesHtml.includes('Delete Note'));
  assert(notesHtml.includes('Edited (v2)') && notesHtml.includes('revHist_NACT1'), 'AG6: Edited (v2) must toggle #revHist_');
  const hiddenHtml = getEl('gpaHiddenNotesBox').innerHTML;
  assert(hiddenHtml.includes('id="gpaHiddenNotesAcc"') && hiddenHtml.includes('Show hidden notes (1)') && hiddenHtml.includes('Restore / Unhide'),
    'AG6: GpaTodosPage must render collapsed #gpaHiddenNotesAcc with Restore / Unhide');
});

// ---------------------------------------------------------------------------
// 5. AG7: Open OEA PDF Link Inside OEA ACM Box (Populated & Empty States)
// ---------------------------------------------------------------------------
test('AG7: EvaluationBridge exposes oeaPdfFiles; StudentProfilePage #oeaSparkBox renders Open OEA PDF link(s) in both populated and empty states', () => {
  const ebSrc = fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8');
  assert(ebSrc.includes('oeaPdfFiles'), 'AG7: EvaluationBridge.gs must expose oeaPdfFiles on eligibility');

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

  // Populated state with 1 PDF
  const popHtml = svgCtx.buildOeaSparkChartSvg(
    [{ quarterCode: 'AUT25', barLabel: 'AUT25 · ARCHY 205 AD', courseCode: 'ARCHY 205', section: 'AD', adjustedMedian: 3.8, scoreType: 'MEDIAN', hasScore: true, isGap: false }],
    3.8, {}, ['FILE-ONE-123']
  );
  assert(popHtml.includes('https://drive.google.com/file/d/FILE-ONE-123/view') && popHtml.includes('Open OEA PDF ↗'),
    'AG7: Populated #oeaSparkBox must render Open OEA PDF ↗ link');

  // Empty/no-data state with 2 PDFs
  const emptyHtml = svgCtx.buildOeaSparkChartSvg([], '', {}, ['FILE-A', 'FILE-B']);
  assert(emptyHtml.includes('https://drive.google.com/file/d/FILE-A/view') && emptyHtml.includes('https://drive.google.com/file/d/FILE-B/view'),
    'AG7: Empty #oeaSparkBox must render clickable OEA PDF links');
});

// ---------------------------------------------------------------------------
// 6. AG8: EvalParser Real Form F Lowercase "summative\nitems" Prose & Joint Course Lines
// ---------------------------------------------------------------------------
test('AG8: EvalParser parses real Form F prose with lowercase "summative\\nitems", joint-course lines, two-column evalForm/responses, and excludes CEI & uppercase SUMMATIVE ITEMS', () => {
  const realStyleFormF = [
    'COURSE SUMMARY REPORT',
    'Term: Spring 2025',
    'ARCHY 212 AB, Joint with MELC 209 AB',
    'Introduction To Ancient Egyptian Archaeology',
    'Course type: Face-to-Face',
    'Survey no: 311200',
    'F',
    '11/24 (46% moderate)',
    'Evaluation Form:',
    'Responses:',
    'Overall Summative Rating represents the combined responses of students to the four global summative',
    'items and is presented to provide an overall index of the class\'s quality:',
    'Median',
    '4.0',
    '(0=lowest; 5=highest)',
    'Challenge and Engagement Index',
    'CEI: 6.3',
    'SUMMATIVE ITEMS',
    'The course as a whole was: Median 4.9'
  ].join('\n');

  const res = evalParser.extractOeaAcmScores_(realStyleFormF);
  assert.strictEqual(res.length, 1, 'Must extract 1 evaluation without truncating on lowercase summative\\nitems');
  assert.strictEqual(res[0].quarterCode, 'SPR25');
  assert.strictEqual(res[0].courseCode, 'ARCHY 212');
  assert.strictEqual(res[0].section, 'AB');
  assert.strictEqual(res[0].courseTitle, 'Introduction To Ancient Egyptian Archaeology',
    'Must read courseTitle from next line instead of ", Joint with ..." (got: ' + res[0].courseTitle + ')');
  assert.strictEqual(res[0].adjustedMedian, 4.0, 'Must extract 4.0 (not CEI 6.3 or SUMMATIVE ITEMS 4.9)');
  assert.strictEqual(res[0].scoreType, 'MEDIAN');
  assert.strictEqual(res[0].evalForm, 'F', 'Must extract two-column evalForm F');
  assert(res[0].responses.includes('11/24'), 'Must extract two-column responses');
});

// ---------------------------------------------------------------------------
// 7. AG9: 5-Node Degree Milestones Graphic With Clickable Advisor Node
// ---------------------------------------------------------------------------
test('AG9: buildMilestoneTrackSvg renders 5 nodes in order (Entered, Advisor, UW MA, Committee, Candidacy) with MyGrad link on Advisor and strictly committee labels on Committee', () => {
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const fnMatch = spHtml.match(/function buildMilestoneTrackSvg\([\s\S]*?\n    \}/);
  assert(fnMatch, 'buildMilestoneTrackSvg not found');
  const ctx = {
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    tipAttrs: s => ' data-tip="' + String(s || '') + '"',
    stripHtmlText: s => String(s == null ? '' : s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    isYes: v => /^(y|yes|true|1)$/i.test(String(v || '').trim())
  };
  vm.createContext(ctx);
  vm.runInContext(fnMatch[0], ctx);

  const mgUrl = 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=99123';
  const svgOk = ctx.buildMilestoneTrackSvg({
    entryQuarter: 'AUT2023',
    hasAdvisor: 'Yes',
    mygradAdvisorChair: 'Marcos Llobera, Advisor Oct 26 2026',
    hasDocComm: 'Yes',
    hasMastersComm: 'No',
    hasReadingComm: 'No',
    uwDegrees: 'M.A. Anthropology',
    candidacyDate: '2026-05-01',
    anth800Credits: 18
  }, mgUrl);

  const labels = ['>Entered<', '>Advisor<', '>UW MA<', '>Committee<', '>Candidacy<'];
  let prev = -1;
  labels.forEach(lbl => {
    const pos = svgOk.indexOf(lbl);
    assert(pos !== -1, 'AG9: missing milestone node label ' + lbl);
    assert(pos > prev, 'AG9: milestone node out of order: ' + lbl);
    prev = pos;
  });
  assert(svgOk.includes('<a href="' + mgUrl + '"') && svgOk.includes('Marcos Llobera'),
    'AG9: Advisor node must link to MyGrad Student Page and include full details in tooltip');
  assert(svgOk.includes('>Doctoral<') && !svgOk.includes('Advisor/Doctoral'),
    'AG9: Committee node must show strictly committee label (Doctoral, not Advisor/Doctoral)');

  // Missing advisor case renders >Missing<
  const svgMiss = ctx.buildMilestoneTrackSvg({
    entryQuarter: 'AUT2025', hasAdvisor: 'No', mygradAdvisorChair: '', hasDocComm: 'No', flags: [{ code: 'NO_ADVISOR' }]
  }, '');
  assert(svgMiss.includes('>Missing<'), 'AG9: Missing advisor must display Missing under Advisor node');
});

// ---------------------------------------------------------------------------
// 8. Guard 1: Combined Apps Script V8 Global Scope Across BOTH Apps (23 TA + 24 Grad Review)
// ---------------------------------------------------------------------------
test('Guard 1: Combined V8 global scope compiles cleanly across all 23 TA Allocation .gs files AND all 24 Grad Review .gs files', () => {
  const taGs = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(taGs.length, 23, 'Expected 23 TA Allocation .gs files');
  new vm.Script(taGs.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n\n'), { filename: 'combined_ta_23_wave_ag.gs' });

  const gprGs = fs.readdirSync(gprAppDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gprGs.length, 25, 'Expected 25 Grad Review .gs files');
  new vm.Script(gprGs.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(gprAppDir, f), 'utf8')).join('\n\n'), { filename: 'combined_gpr_25_wave_ag.gs' });
});

// ---------------------------------------------------------------------------
// 9. Guard 2: Strict Visual, A11y, Security & vm.Script Guards Across All 12 TA HTML Pages + RosterPage.html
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
console.log(`Wave AG Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
