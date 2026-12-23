/**
 * Wave AA Comprehensive Verification Suite (AA1 through AA9 + V8 Global Scope + 12-HTML Guards).
 *
 * Covers:
 *   - AA1 + AA2 + AA3: LaunchPage A6 cleanup, Q3 secondary buttons, ?view=advisor link, GPA To-Do link
 *   - AA4 (Z2): UW Policy 3.7 active blocking alerts in Config, RankingEngine, SheetAdmin, Workbench
 *   - AA5 + AA6 + AA7: GPA/GPC strict access gate, Confidential Meeting Log, Cross-Student To-Do List, Dirty Save Pulse
 *   - AA8: Per-quarter/per-course OEA ACM bar chart extraction, auto-parse, and on-demand OCR re-parse
 *   - AA9 (Z1): Policy 3.7 Academic Performance & Progress documentation, countdowns, emails, and high-consequence confirmation
 *   - Guard 1: Combined Apps Script V8 global scope compile across all 23 .gs files
 *   - Guard 2: Visual, a11y, zero-Tufte, single-tooltip, Wave-D, and inline-JS compile guards across all 12 HTML pages
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');

const cfg = require(path.join(appDir, 'Config.gs'));
const rank = require(path.join(appDir, 'RankingEngine.gs'));
const launchSvc = require(path.join(appDir, 'LaunchService.gs'));
const progressSvc = require(path.join(appDir, 'StudentProgressService.gs'));
const evalParser = require(path.join(appDir, 'EvalParser.gs'));
const evalBridge = require(path.join(appDir, 'EvaluationBridge.gs'));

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

console.log('Running Wave AA Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AA1 + AA2 + AA3: LaunchPage A6/Q3 Cleanup, ?view=advisor, GPA To-Do Link
// ---------------------------------------------------------------------------
test('AA1 + AA2 + AA3: buildGradReviewLinks_ uses ?view=advisor; LaunchPage A6 omits roster button, Q3 uses btn secondary, and Launch links ?view=gpa-todos', () => {
  const links = launchSvc.buildGradReviewLinks_(cfg.CONFIG);
  assert(links.homeUrl.includes('?view=advisor'), 'AA3: homeUrl must point to ?view=advisor');
  assert(!links.homeUrl.includes('?view=home'), 'AA3: homeUrl must not contain ?view=home');

  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!launchGs.includes('?view=home'), 'AA3: LaunchService.gs must not reference ?view=home');
  assert(!launchHtml.includes('?view=home'), 'AA3: LaunchPage.html must not reference ?view=home');

  // AA1: A6 (annualGradReview) block must not contain Open Student Roster & Launch or grLinks.rosterUrl
  const a6Match = launchHtml.match(/else if \(t\.key === 'annualGradReview'\) \{([\s\S]*?)\} else if \(t\.key === 'jobDescriptions'\)/);
  assert(a6Match, 'Could not locate annualGradReview block in LaunchPage.html');
  const a6Block = a6Match[1];
  assert(a6Block.includes('>Open Annual Review ↗</a>'), 'A6 must keep the Open Annual Review button (Wave AR renamed Open Program Stage (GPC Review))');
  assert(a6Block.includes('Open Subfield Summary'), 'A6 must keep Open Subfield Summary');
  assert(!a6Block.includes('Open Student Roster'), 'AA1: A6 must omit Open Student Roster & Launch');
  assert(!a6Block.includes('grLinks.rosterUrl'), 'AA1: A6 must not link to grLinks.rosterUrl');

  // AA2: Q3 (courseFeedback) block must give all 3 action links class="btn secondary"
  const q3Match = launchHtml.match(/else if \(t\.key === 'courseFeedback'\) \{([\s\S]*?)\} else if \(t\.key === 'evaluationsAndTimesheets'\)/);
  assert(q3Match, 'Could not locate courseFeedback block in LaunchPage.html');
  const q3Block = q3Match[1];
  const q3BtnClasses = q3Block.match(/class="btn[^"]*"/g) || [];
  assert.strictEqual(q3BtnClasses.length, 3, 'AA2: Q3 must have exactly 3 action buttons');
  q3BtnClasses.forEach(cls => {
    assert(/^class="btn btn-nav( uw-adv-only)?"$/.test(cls), 'AA2 / AY5: every Q4 nav button uses class="btn btn-nav"');
  });
  assert.strictEqual(q3BtnClasses.filter(c => c.includes('uw-adv-only')).length, 1, 'Only the read-only page button is Advanced');
  assert(q3Block.includes('>Open Release ↗</a>'), 'Q3 must include the Open Release button');
  assert(q3Block.includes('>Open Roster ↗</a>'), 'Q3 must include the Open Roster button');
  assert(q3Block.includes('>Open Read-Only Course Feedback ↗</a>'), 'Q3 must include the Open Read-Only Course Feedback button');

  // GPA Meeting To-Do List link on Launch
  assert(launchHtml.includes("{ label: 'Advising To-Dos', url: res.gpaTodosUrl"), 'LaunchPage must link Advising To-Dos');
  assert(launchHtml.includes('?view=gpa-todos'), 'LaunchPage must reference ?view=gpa-todos');
  assert(launchGs.includes('gpaTodosUrl'), 'LaunchService must expose gpaTodosUrl');
});

// ---------------------------------------------------------------------------
// 2. AA4 (Z2): Policy 3.7 TA Eligibility Integration Across Ranking & Workbench
// ---------------------------------------------------------------------------
test('AA4: Config schema (26 tabs), getActivePolicy37BlockingAlerts_, applyPolicy37EligibilityToApplications_, RankingEngine exclusion, SheetAdmin & Workbench hooks', () => {
  // Schema & tabs check
  assert.strictEqual(Object.keys(cfg.CONFIG.TABS).length, 28, 'Expected 28 tabs in CONFIG.TABS');
  assert.strictEqual(cfg.CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, 'Academic_Progress_Actions');
  assert.strictEqual(cfg.CONFIG.TABS.GPA_MEETING_NOTES, 'GPA_Meeting_Notes');
  assert.strictEqual(cfg.CONFIG.TABS.GPA_TODO_ITEMS, 'GPA_Todo_Items');
  ['Academic_Progress_Actions', 'GPA_Meeting_Notes', 'GPA_Todo_Items'].forEach(tabName => {
    assert(Array.isArray(cfg.SHEET_SCHEMAS_[tabName]) && cfg.SHEET_SCHEMAS_[tabName].length >= 8,
      'SHEET_SCHEMAS_ missing schema for ' + tabName);
  });

  // Chronological active blocking evaluation
  const rows = [
    { Student_Email: 'notify@uw.edu', Stage: 'NOTIFICATION', Status_State: 'ACTIVE', Recorded_At: '2026-10-01T10:00:00Z', Action_ID: 'A1' },
    { Student_Email: 'alert@uw.edu', Stage: 'ALERT', Status_State: 'ACTIVE', Recorded_At: '2026-10-02T10:00:00Z', Action_ID: 'A2', Resolution_Deadline: '2026-12-15' },
    { Student_Email: 'final@uw.edu', Stage: 'ALERT', Status_State: 'ACTIVE', Recorded_At: '2026-09-01T10:00:00Z', Action_ID: 'A3' },
    { Student_Email: 'final@uw.edu', Stage: 'FINAL_ALERT', Status_State: 'ACTIVE', Recorded_At: '2026-11-01T10:00:00Z', Action_ID: 'A4' },
    { Student_Email: 'drop@uw.edu', Stage: 'DROP', Status_State: 'ACTIVE', Recorded_At: '2026-11-05T10:00:00Z', Action_ID: 'A5' },
    { Student_Email: 'resolved@uw.edu', Stage: 'ALERT', Status_State: 'ACTIVE', Recorded_At: '2026-09-10T10:00:00Z', Action_ID: 'A6' },
    { Student_Email: 'resolved@uw.edu', Stage: 'RESOLVED', Status_State: 'RESOLVED', Recorded_At: '2026-11-20T10:00:00Z', Action_ID: 'A7' },
    { Student_Email: 'reblocked@uw.edu', Stage: 'RESOLVED', Status_State: 'RESOLVED', Recorded_At: '2026-10-10T10:00:00Z', Action_ID: 'A8' },
    { Student_Email: 'reblocked@uw.edu', Stage: 'FINAL_ALERT', Status_State: 'ACTIVE', Recorded_At: '2026-11-25T10:00:00Z', Action_ID: 'A9' }
  ];

  const alerts = cfg.getActivePolicy37BlockingAlerts_(rows);
  assert.strictEqual(alerts['notify@uw.edu'].blocksTaEligibility, false, 'NOTIFICATION must NOT block TA eligibility');
  assert.strictEqual(alerts['alert@uw.edu'].blocksTaEligibility, true, 'ALERT must block TA eligibility');
  assert.strictEqual(alerts['final@uw.edu'].blocksTaEligibility, true, 'FINAL_ALERT must block TA eligibility');
  assert.strictEqual(alerts['drop@uw.edu'].blocksTaEligibility, true, 'DROP must block TA eligibility');
  assert.strictEqual(alerts['resolved@uw.edu'].blocksTaEligibility, false, 'RESOLVED must restore TA eligibility');
  assert.strictEqual(alerts['reblocked@uw.edu'].blocksTaEligibility, true, 'New FINAL_ALERT after RESOLVED must re-block');

  // applyPolicy37EligibilityToApplications_
  const baseApps = [
    { Student_Email: 'notify@uw.edu', Student_Name: 'Notify Stu', Academic_Alert: 'NO', Program_Track: 'PhD', Seniority_Level: 'PhD Candidate', Years_In_Program: 4, Course_Eligibility_JSON: '{"ANTH 101":"Eligible"}', Quarter_Availability_JSON: '{"AUT26":true}', Preferred_Courses_JSON: '["ANTH 101"]', OEA_Mean_ACM: 4.5 },
    { Student_Email: 'alert@uw.edu', Student_Name: 'Alert Stu', Academic_Alert: 'NO', Program_Track: 'PhD', Seniority_Level: 'PhD Candidate', Years_In_Program: 5, Course_Eligibility_JSON: '{"ANTH 101":"Eligible"}', Quarter_Availability_JSON: '{"AUT26":true}', Preferred_Courses_JSON: '["ANTH 101"]', OEA_Mean_ACM: 4.9 },
    { Student_Email: 'resolved@uw.edu', Student_Name: 'Resolved Stu', Academic_Alert: 'NO', Program_Track: 'PhD', Seniority_Level: 'PhD Pre-Candidacy', Years_In_Program: 3, Course_Eligibility_JSON: '{"ANTH 101":"Eligible"}', Quarter_Availability_JSON: '{"AUT26":true}', Preferred_Courses_JSON: '["ANTH 101"]', OEA_Mean_ACM: 4.4 }
  ];
  const overlaid = rank.applyPolicy37EligibilityToApplications_(baseApps, alerts);
  assert.strictEqual(overlaid[0].Academic_Alert, 'NO', 'NOTIFICATION student stays NO');
  assert(overlaid[1].Academic_Alert.includes('YES (Policy 3.7 Academic Alert)'), 'ALERT student marked YES (Policy 3.7 Academic Alert)');
  assert.strictEqual(overlaid[1].Policy37_Stage, 'ALERT');
  assert.strictEqual(overlaid[2].Academic_Alert, 'NO', 'RESOLVED student stays NO');

  // End-to-end allocation check: alert@uw.edu excluded despite higher seniority/OEA; notify@uw.edu & resolved@uw.edu eligible
  const preparedApps = overlaid.map(a => ({
    applicationId: 'APP-' + a.Student_Email,
    name: a.Student_Name,
    email: a.Student_Email,
    emailLower: a.Student_Email.toLowerCase(),
    program: 'PhD',
    isEligible: String(a.Academic_Alert || '').toUpperCase().indexOf('YES') === -1,
    guaranteedFunding: { AU: false, WI: false, SP: false },
    available: { AU: true, WI: true, SP: true },
    taCount: 1,
    seniorityScore: a.Years_In_Program,
    seniorityText: a.Seniority_Level,
    isReady: true,
    acmScore: a.OEA_Mean_ACM,
    cvSubmitted: true,
    transcriptSubmitted: true,
    timestampMs: 1000,
    eligibilityMap: { [rank.normCodeKey_('ANTH 101')]: { status: 'QUALIFIED', score: 3, rank: 1, reasons: ['Qualified'], strengthLabel: 'Strong', isEligible: true, interestRank: 1 } }
  }));
  const alloc = rank.runAllocationAlgorithm_(
    preparedApps,
    [{ courseCode: 'ANTH 101', displayCode: 'ANTH 101', normalizedCode: rank.normCodeKey_('ANTH 101'), title: 'Intro', quarter: 'AUT26', quarterLabel: 'AUT26', quarterKey: 'AU', tasNeeded: 2 }]
  );
  const assignedEmails = alloc.proposedAssignments.map(a => a.TA_Email);
  assert(!assignedEmails.includes('alert@uw.edu'), 'ALERT student must not be assigned a TA slot');
  assert(assignedEmails.includes('notify@uw.edu'), 'NOTIFICATION student must remain assignable');
  assert(assignedEmails.includes('resolved@uw.edu'), 'RESOLVED student must remain assignable');

  // Verify wiring in SheetAdmin.gs, StudentAppService.gs, WorkbenchPage.html
  const sheetAdminJs = fs.readFileSync(path.join(appDir, 'SheetAdmin.gs'), 'utf8');
  const stuAppJs = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(sheetAdminJs.includes('getActivePolicy37BlockingAlerts_') && sheetAdminJs.includes('blocksTaEligibility'),
    'SheetAdmin.gs must apply Policy 3.7 blocking alerts during ranking');
  assert(stuAppJs.includes('policy37BlockingByEmail') && stuAppJs.includes('getActivePolicy37BlockingAlerts_'),
    'StudentAppService.gs must overlay and return policy37BlockingByEmail');
  assert(wbHtml.includes('WB.policy37BlockingByEmail') && wbHtml.includes('UW Policy 3.7'),
    'WorkbenchPage.html must warn on manual assignment of Policy 3.7 blocked students');
});

// ---------------------------------------------------------------------------
// 3. AA5 + AA6 + AA7: Strict GPA/GPC Gate, Meeting Log, To-Do List, Dirty Pulse
// ---------------------------------------------------------------------------
test('AA5 + AA6 + AA7: isGpaOrGpcEmail_ strict gate, NA filtering, newest-first log, runtime save/update, GpaTodosPage & StudentProfilePage UI', () => {
  const testSettings = {
    GPC_EMAIL: 'gpc@uw.edu',
    ADVISOR_EMAIL: 'gpa@uw.edu',
    ADMIN_EMAILS: ['gpc@uw.edu', 'gpa@uw.edu', 'other-admin@uw.edu']
  };
  assert.strictEqual(cfg.isGpaOrGpcEmail_('gpc@uw.edu', testSettings), true);
  assert.strictEqual(cfg.isGpaOrGpcEmail_('GPA@UW.EDU', testSettings), true);
  assert.strictEqual(cfg.isGpaOrGpcEmail_('other-admin@uw.edu', testSettings), false, 'General admin who is neither GPA nor GPC must be blocked');
  assert.strictEqual(cfg.isGpaOrGpcEmail_('faculty@uw.edu', testSettings), false);
  assert.strictEqual(cfg.isGpaOrGpcEmail_('', testSettings), false);

  // WebApp.gs route gate
  const webAppJs = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  // Wave AP7: the page now lives only in the Graduate Review app. TA Allocation forwards the old link,
  // and the strict gate is the one in the Graduate Review router.
  assert(webAppJs.includes("if (view === 'gpa-todos') {") && webAppJs.includes('renderAdvisingTodosMovedHtml_('), 'WebApp.gs must forward ?view=gpa-todos to the Graduate Review app');
  assert(!webAppJs.includes("'GpaTodosPage'"), 'WebApp.gs must no longer map gpa-todos to a TA Allocation page');
  const gradReviewWebAppJs = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'WebApp.gs'), 'utf8');
  const gateStart = gradReviewWebAppJs.indexOf("if (view === 'gpa-todos') {");
  const gateBlock = gradReviewWebAppJs.slice(gateStart, gateStart + 400);
  assert(gateStart !== -1 && gateBlock.includes("if (!isAdmin_(eUser) && !isGpc_(eUser)) return roleGate_('gpa-todos', eUser);"), 'Graduate Review WebApp.gs must strictly gate ?view=gpa-todos');

  // NA placeholder helper
  ['', '   ', 'NA', 'na', 'N/A', 'n/a', 'n.a.', 'N.A', 'none', 'None'].forEach(v => {
    assert.strictEqual(progressSvc.isIgnoredNaTodoText_(v), true, 'Should ignore placeholder: ' + JSON.stringify(v));
  });
  ['Email committee chair', 'Schedule quals meeting', 'NA check-in with advisor'].forEach(v => {
    assert.strictEqual(progressSvc.isIgnoredNaTodoText_(v), false, 'Should keep genuine task: ' + JSON.stringify(v));
  });

  // buildStudentGpaMeetingLog_ newest-first ordering
  const noteRows = [
    { Note_ID: 'N1', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Meeting_Date: '2026-09-10', Note_Text: 'Older meeting', Created_At: '2026-09-10T10:00:00Z' },
    { Note_ID: 'N2', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Meeting_Date: '2026-11-15', Note_Text: 'Newest meeting', Created_At: '2026-11-15T15:00:00Z' },
    { Note_ID: 'N3', Student_Email: 'bob@uw.edu', Student_Name: 'Bob B', Meeting_Date: '2026-12-01', Note_Text: 'Other student', Created_At: '2026-12-01T10:00:00Z' }
  ];
  const todoRows = [
    { Todo_ID: 'T1', Note_ID: 'N1', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Task_Text: 'NA', Status: 'Not started', Created_At: '2026-09-10T10:00:00Z' },
    { Todo_ID: 'T2', Note_ID: 'N2', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Task_Text: 'Send IRB protocol template', Due_Date: '2026-11-22', Status: 'In progress', Created_At: '2026-11-15T15:00:00Z' },
    { Todo_ID: 'T3', Note_ID: 'N2', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Task_Text: 'Confirm exam committee', Status: 'Not started', Created_At: '2026-11-15T15:05:00Z' },
    { Todo_ID: 'T4', Note_ID: 'N3', Student_Email: 'bob@uw.edu', Student_Name: 'Bob B', Task_Text: 'Verify residency paperwork', Status: 'Completed', Created_At: '2026-12-01T10:00:00Z' },
    { Todo_ID: 'T5', Note_ID: 'N3', Student_Email: 'bob@uw.edu', Student_Name: 'Bob B', Task_Text: 'N/A', Status: 'Not started', Created_At: '2026-12-01T10:01:00Z' }
  ];
  const aliceLog = progressSvc.buildStudentGpaMeetingLog_(noteRows, todoRows, 'alice@uw.edu');
  assert.strictEqual(aliceLog.length, 2);
  assert.strictEqual(aliceLog[0].noteId, 'N2', 'Newest meeting must come first');
  assert.strictEqual(aliceLog[1].noteId, 'N1');
  assert.strictEqual(aliceLog[1].todos[0].isNaPlaceholder, true);

  // buildGpaTodosList_ excludes NA/N/A, attaches profileUrl + mygradStudentUrl, sorts In progress -> Not started -> Completed
  const mgLinks = {
    'alice@uw.edu': { mygradId: '12345', studentUrl: 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=12345' }
  };
  const cross = progressSvc.buildGpaTodosList_(todoRows, noteRows, mgLinks, 'https://script.google.com/macros/s/TEST/exec');
  assert.strictEqual(cross.todos.length, 3, 'Must exclude NA and N/A rows');
  assert.deepStrictEqual(cross.counts, { notStarted: 1, inProgress: 1, completed: 1, total: 3 });
  assert.strictEqual(cross.todos[0].todoId, 'T2', 'In progress sorts first');
  assert.strictEqual(cross.todos[1].todoId, 'T3', 'Not started sorts second');
  assert.strictEqual(cross.todos[2].todoId, 'T4', 'Completed sorts last');
  assert.strictEqual(cross.todos[0].profileUrl, 'https://script.google.com/macros/s/TEST/exec?view=student-profile&email=alice%40uw.edu');
  assert.strictEqual(cross.todos[0].mygradStudentUrl, 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=12345');

  // Runtime test in mocked GAS sandbox for saveGpaMeetingNote, addGpaTodoForNote, updateGpaTodoStatus
  const tables = {
    GPA_Meeting_Notes: [],
    GPA_Todo_Items: []
  };
  const updatedCells = [];
  let activeEmail = 'faculty@uw.edu';

  const makeMockTab = (tabName) => {
    const schema = cfg.SHEET_SCHEMAS_[tabName];
    return {
      getLastColumn: () => schema.length,
      getRange: (r, c) => ({
        getValues: () => [schema],
        setNumberFormat: () => {},
        setValue: (v) => { updatedCells.push({ tabName, r, col: schema[c - 1], v }); }
      })
    };
  };

  const sandbox = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    getSettings_: () => testSettings,
    getActiveUserEmail_: () => activeEmail,
    isGpaOrGpcEmail_: (em) => cfg.isGpaOrGpcEmail_(em, testSettings),
    getAppUrl_: () => 'https://script.google.com/macros/s/TEST/exec',
    getTab_: (name) => makeMockTab(name),
    appendTabObject_: (name, obj) => {
      const rowNum = tables[name].length + 2;
      tables[name].push(Object.assign({ _rowNumber: rowNum }, obj));
      return rowNum;
    },
    readTabObjects_: (name) => tables[name] || [],
    SpreadsheetApp: { flush: () => {} },
    logAudit_: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentProgressService.gs'), 'utf8'), sandbox);

  // Non-GPA/GPC denied
  assert.throws(() => sandbox.saveGpaMeetingNote({ studentEmail: 'alice@uw.edu', noteText: 'Hi', todoItems: ['NA'] }), /Access denied/);
  assert.throws(() => sandbox.getGpaTodosPageData(), /Access denied/);

  // GPA allowed: Wave AH allows saving routine notes with 0 To-Dos (auto-recording 'NA')
  activeEmail = 'gpa@uw.edu';
  const naSaveRes = sandbox.saveGpaMeetingNote({ studentEmail: 'alice@uw.edu', studentName: 'Alice A', noteText: 'Discussed dissertation timeline.', todoItems: [] });
  assert.strictEqual(naSaveRes.ok, true);
  assert.strictEqual(tables.GPA_Todo_Items[tables.GPA_Todo_Items.length - 1].Task_Text, 'NA');

  // Valid save with one real task
  const saveRes = sandbox.saveGpaMeetingNote({
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    meetingDate: '2026-11-20',
    noteText: 'Discussed committee membership.',
    todoItems: [{ taskText: 'Email chair about reader', dueDate: '2026-12-01' }]
  });
  assert.strictEqual(saveRes.ok, true);
  assert.strictEqual(tables.GPA_Meeting_Notes.length, 2);
  assert.strictEqual(tables.GPA_Todo_Items.length, 2);

  // Add second todo + update status
  const addRes = sandbox.addGpaTodoForNote({ noteId: saveRes.noteId, studentEmail: 'alice@uw.edu', taskText: 'Submit fellowship letter' });
  assert.strictEqual(addRes.ok, true);
  assert.strictEqual(tables.GPA_Todo_Items.length, 3);

  assert.throws(() => sandbox.updateGpaTodoStatus(addRes.todoId, 'Invalid Status'), /Invalid status/);
  const updRes = sandbox.updateGpaTodoStatus(addRes.todoId, 'Completed');
  assert.strictEqual(updRes.ok, true);
  assert.strictEqual(updRes.status, 'Completed');
  assert(updRes.completedAt, 'Completed status must record Completed_At timestamp');
  assert(updatedCells.some(u => u.tabName === 'GPA_Todo_Items' && u.col === 'Status' && u.v === 'Completed'));

  // UI hooks in GpaTodosPage.html and StudentProfilePage.html
  const todosHtml = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html'), 'utf8');
  assert(todosHtml.includes('Not started') && todosHtml.includes('In progress') && todosHtml.includes('Completed') && todosHtml.includes('All ('));
  assert(todosHtml.includes('onTodoStatusChange') && todosHtml.includes('updateGpaTodoStatus'));
  // Wave AP7: the Graduate Review copy has no sign-out link of its own (the shared top bar carries it).
  assert(todosHtml.includes('MyGrad ↗'));

  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(profHtml.includes('id="secGpaMeetingLog"') && profHtml.includes('id="btnSaveGpaNote"'), 'StudentProfilePage must render GPA Meeting Log section');
  assert(profHtml.includes('.btn-save-dirty') && profHtml.includes('beforeunload'),
    'AA7 (updated Wave AV Part 1): StudentProfilePage must include calm-gold dirty Save button styling and beforeunload protection');
});

// ---------------------------------------------------------------------------
// 4. AA8: Per-Quarter / Per-Course OEA Bar Chart + On-Demand OCR Re-Parse
// ---------------------------------------------------------------------------
test('AA8: EvalParser classic/inline extraction + row writer, EvaluationBridge multi-bar series + reparseStudentOeaEvals, StudentProfilePage dynamic SVG', () => {
  const sampleOcr = [
    'Term: AUT 2024',
    'Course: ANTH 204 Reading Ethnography',
    'Overall Summative Rating',
    '4.3 4.6 (0=lowest; 5=highest)',
    'Term: AUT 2024',
    'Course: ARCHY 205 Principles of Archaeology',
    'Overall Summative Rating',
    '4.1 4.2 (0=lowest; 5=highest)',
    'Term: SPR 2025',
    'Course: BIO A 201 Principles of Biological Anthropology',
    'Adjusted Combined Median: 4.8'
  ].join('\n');

  const extracted = evalParser.extractOeaAcmScores_(sampleOcr);
  assert.strictEqual(extracted.length, 3, 'Must extract all 3 OEA entries (2 classic + 1 inline)');
  assert.strictEqual(extracted[0].quarterCode, 'AUT24');
  assert.strictEqual(extracted[0].courseCode, 'ANTH 204');
  assert.strictEqual(extracted[0].adjustedMedian, 4.6);
  assert.strictEqual(extracted[1].quarterCode, 'AUT24');
  assert.strictEqual(extracted[1].courseCode, 'ARCHY 205');
  assert.strictEqual(extracted[1].adjustedMedian, 4.2);
  assert.strictEqual(extracted[2].quarterCode, 'SPR25');
  assert.strictEqual(extracted[2].courseCode, 'BIO A 201');
  assert.strictEqual(extracted[2].adjustedMedian, 4.8);

  // buildOeaScoreSeries_ keeps both AUT24 courses as distinct bars with barLabel + inserts WIN25 gap
  const series = evalBridge.buildOeaScoreSeries_([{ OEA_Evals_JSON: JSON.stringify(extracted) }], {
    'ANTH 204': 'Reading Ethnography'
  });
  const aut24Bars = series.filter(s => s.quarterCode === 'AUT24' && s.hasScore);
  assert.strictEqual(aut24Bars.length, 2, 'Two courses in AUT24 must produce two distinct bars');
  assert(aut24Bars.some(b => b.barLabel === 'AUT24 · ANTH 204'), 'Multi-course quarter barLabel must include courseCode');
  assert(aut24Bars.some(b => b.barLabel === 'AUT24 · ARCHY 205'));
  const win25Gap = series.find(s => s.quarterCode === 'WIN25');
  assert(win25Gap && win25Gap.isGap === true && win25Gap.hasScore === false, 'Missing WIN25 quarter must appear as gap slot');

  // Test parseOeaEvaluationsForApplicationRow_ in mocked sandbox (creates OEA_Evals_JSON header + preserves existing OEA_Mean_ACM)
  const cellWrites = [];
  const headers = ['Student_Email', 'OEA_File_IDs', 'OEA_Mean_ACM'];
  const mockAppTab = {
    getLastColumn: () => headers.length,
    getRange: (r, c) => ({
      getValues: () => [headers],
      setValue: (v) => { cellWrites.push({ r, c, v }); }
    })
  };
  const evalSandbox = {
    ocrDriveFileText_: () => sampleOcr,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_
  };
  vm.createContext(evalSandbox);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EvalParser.gs'), 'utf8'), evalSandbox);

  const parsedRow = evalSandbox.parseOeaEvaluationsForApplicationRow_(
    { _rowNumber: 5, Student_Email: 'ta@uw.edu', OEA_File_IDs: 'file-1', OEA_Mean_ACM: '' },
    mockAppTab,
    headers
  );
  assert.strictEqual(parsedRow.length, 3);
  assert(cellWrites.some(w => w.r === 1 && w.v === 'OEA_Evals_JSON'), 'Must append missing OEA_Evals_JSON header');
  assert(cellWrites.some(w => w.r === 5 && w.c === 4 && String(w.v).includes('ARCHY 205')), 'Must write OEA_Evals_JSON to row 5');
  assert(cellWrites.some(w => w.r === 5 && w.c === 3 && typeof w.v === 'number'), 'Must backfill blank OEA_Mean_ACM');

  // Execute buildOeaSparkChartSvg from StudentProfilePage.html in VM to check dynamic width + reparse button
  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const svgFnMatch = profHtml.match(/function buildOeaSparkChartSvg\([\s\S]*?\n    \}/);
  assert(svgFnMatch, 'buildOeaSparkChartSvg not found in StudentProfilePage.html');
  const svgCtx = {
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    tipAttrs: s => ' data-tip="' + String(s || '') + '"',
    lookupCourseTitle: (cc, map) => (map && map[cc]) || ''
  };
  vm.createContext(svgCtx);
  vm.runInContext(svgFnMatch[0], svgCtx);

  const manyBars = ['AUT23', 'WIN24', 'SPR24', 'AUT24', 'WIN25', 'SPR25', 'AUT25', 'WIN26'].map((q, i) => ({
    quarterCode: q, barLabel: q, adjustedMedian: 4.1 + (i % 4) * 0.2, hasScore: true, isGap: false
  }));
  const svgWide = svgCtx.buildOeaSparkChartSvg(manyBars, 4.4, {}, ['drive-id-1']);
  const vbMatch = svgWide.match(/viewBox="0 0 (\d+) 94"/);
  assert(vbMatch && Number(vbMatch[1]) > 310, 'Dynamic SVG width must expand beyond 310 for > 6 bars');
  assert(svgWide.includes('4.1') && svgWide.includes('4.7'), 'Per-bar score labels must render inside SVG');

  // When only aggregate fallback mean exists + uploaded OEA PDFs exist, render #btnReparseOea
  const svgFallback = svgCtx.buildOeaSparkChartSvg([], 4.5, {}, ['drive-id-1']);
  assert(svgFallback.includes('id="btnReparseOea"'), 'Must render #btnReparseOea for aggregate fallback when oeaFileIds non-empty');
  assert(svgFallback.includes('Parse OEA PDFs for per-quarter bars'));

  // Also confirm EvaluationBridge exports reparseStudentOeaEvals
  assert.strictEqual(typeof evalBridge.reparseStudentOeaEvals, 'function');
  const bridgeSrc = fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8');
  assert(bridgeSrc.includes('profile.oeaFileIds = oeaFileIds'), 'getUnifiedStudentProfile must expose oeaFileIds');
});

// ---------------------------------------------------------------------------
// 5. AA9 (Z1): Policy 3.7 Academic Performance & Progress Documentation
// ---------------------------------------------------------------------------
test('AA9: POLICY_37_STAGES_, summarizeStudentPolicy37_ countdown/overdue, composePolicy37Email_, record/resolve high-consequence confirmation & Safe Mode, Profile UI', () => {
  assert.strictEqual(progressSvc.POLICY_37_URL_, 'https://grad.uw.edu/policies/3-7-academic-performance-and-progress/');
  ['NOTIFICATION', 'ALERT', 'FINAL_ALERT', 'DROP', 'RESOLVED'].forEach(st => {
    assert(progressSvc.POLICY_37_STAGES_[st], 'Missing POLICY_37_STAGES_.' + st);
  });
  assert.strictEqual(progressSvc.POLICY_37_STAGES_.NOTIFICATION.blocksTaEligibility, false);
  assert.strictEqual(progressSvc.POLICY_37_STAGES_.ALERT.blocksTaEligibility, true);
  assert.strictEqual(progressSvc.POLICY_37_STAGES_.FINAL_ALERT.blocksTaEligibility, true);
  assert.strictEqual(progressSvc.POLICY_37_STAGES_.DROP.blocksTaEligibility, true);
  assert.strictEqual(progressSvc.POLICY_37_STAGES_.DROP.onOfficialTranscript, true);
  assert.strictEqual(progressSvc.POLICY_37_STAGES_.RESOLVED.blocksTaEligibility, false);

  // Countdown + overdue math
  const now = new Date('2026-11-20T12:00:00Z');
  const sumUpcoming = progressSvc.summarizeStudentPolicy37_([
    { Action_ID: 'P1', Student_Email: 'stu@uw.edu', Stage: 'ALERT', Status_State: 'ACTIVE', Effective_Date: '2026-10-15', Resolution_Deadline: '2026-11-30', Recorded_At: '2026-10-15T10:00:00Z' }
  ], 'stu@uw.edu', now);
  assert.strictEqual(sumUpcoming.blocksTaEligibility, true);
  assert.strictEqual(sumUpcoming.daysRemaining, 10);
  assert.strictEqual(sumUpcoming.isOverdue, false);

  const sumOverdue = progressSvc.summarizeStudentPolicy37_([
    { Action_ID: 'P2', Student_Email: 'stu@uw.edu', Stage: 'FINAL_ALERT', Status_State: 'ACTIVE', Effective_Date: '2026-09-15', Resolution_Deadline: '2026-11-15', Recorded_At: '2026-09-15T10:00:00Z' }
  ], 'stu@uw.edu', now);
  assert.strictEqual(sumOverdue.daysRemaining, -5);
  assert.strictEqual(sumOverdue.isOverdue, true);

  // Email composition (with real renderTaAllocEmail_ in VM)
  const sentEmails = [];
  const p37Tables = { Academic_Progress_Actions: [], Email_Log: [] };
  const p37Sandbox = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    getSettings_: () => Object.assign({}, cfg.CONFIG, { SAFE_MODE: true, SAFE_MODE_EMAIL: 'safe@uw.edu', GPC_NAME: 'Ben Marwick', GPC_EMAIL: 'bmarwick@uw.edu' }),
    isSafeModeActive_: (s) => Boolean((s && s.SAFE_MODE !== undefined) ? s.SAFE_MODE : true),
    assertAdmin_: () => 'bmarwick@uw.edu',
    getActiveUserEmail_: () => 'bmarwick@uw.edu',
    isGpaOrGpcEmail_: () => true,
    getTab_: (name) => ({
      getRange: () => ({ setNumberFormat: () => {} })
    }),
    appendTabObject_: (name, obj) => {
      if (!p37Tables[name]) p37Tables[name] = [];
      p37Tables[name].push(obj);
      return p37Tables[name].length + 1;
    },
    readTabObjects_: (name) => p37Tables[name] || [],
    GmailApp: {
      sendEmail: (to, subject, body, opts) => {
        sentEmails.push({ to, subject, body, opts });
      }
    },
    SpreadsheetApp: { flush: () => {} },
    logAudit_: () => {}
  };
  vm.createContext(p37Sandbox);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EmailRenderer.gs'), 'utf8'), p37Sandbox);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentProgressService.gs'), 'utf8'), p37Sandbox);

  const draft = p37Sandbox.composePolicy37Email_({
    studentEmail: 'stu@uw.edu',
    studentName: 'Jordan Lee',
    stage: 'ALERT',
    quarter: 'AUT26',
    effectiveDate: '2026-11-20',
    resolutionDeadline: '2027-01-15',
    conditionsForResolution: 'Complete incomplete coursework in ANTH 501.',
    decisionRationale: 'Two incomplete grades carrying over from Spring.'
  });
  assert(draft.subject.includes('Academic Alert'), 'Subject must mention Academic Alert');
  assert(draft.body.includes('UW Graduate School Policy 3.7'), 'Body must reference Policy 3.7');
  assert(draft.htmlBody.includes('#8A5A00') || draft.htmlBody.includes('Policy 3.7'), 'HTML body must render via EmailTemplates');

  // Guard: sendEmail=true without confirmedHighConsequence===true must throw
  assert.throws(() => p37Sandbox.recordPolicy37Action({
    studentEmail: 'stu@uw.edu',
    studentName: 'Jordan Lee',
    stage: 'ALERT',
    sendEmail: true,
    confirmedHighConsequence: false
  }), /High-consequence confirmation is required/);

  // Confirmed send succeeds, respects Safe Mode, stores verbatim Email_Full_Text
  const recRes = p37Sandbox.recordPolicy37Action({
    studentEmail: 'stu@uw.edu',
    studentName: 'Jordan Lee',
    stage: 'ALERT',
    quarter: 'AUT26',
    effectiveDate: '2026-11-20',
    resolutionDeadline: '2027-01-15',
    conditionsForResolution: 'Complete ANTH 501 paper.',
    decisionRationale: 'Missed milestone.',
    emailCc: 'advisor@uw.edu, gpa@uw.edu',
    sendEmail: true,
    confirmedHighConsequence: true
  });
  assert.strictEqual(recRes.ok, true);
  assert.strictEqual(recRes.emailSent, true);
  assert.strictEqual(recRes.redirected, true);
  assert.strictEqual(recRes.blocksTaEligibility, true);
  assert.strictEqual(sentEmails.length, 1);
  assert.strictEqual(p37Tables.Academic_Progress_Actions.length, 1);
  assert(p37Tables.Academic_Progress_Actions[0].Email_Full_Text.includes('Complete ANTH 501 paper.'));
  assert.strictEqual(p37Tables.Academic_Progress_Actions[0].Email_CC, 'advisor@uw.edu, gpa@uw.edu, agp-advisor@uw.edu');
  assert.strictEqual(p37Tables.Email_Log[0].Status, 'SENT_SAFE_MODE');

  // Resolution without confirmation throws when sendEmail=true; succeeds when confirmed and restores eligibility
  assert.throws(() => p37Sandbox.resolvePolicy37Action({
    studentEmail: 'stu@uw.edu',
    sendEmail: true,
    confirmedHighConsequence: false
  }), /High-consequence confirmation is required/);

  const resOut = p37Sandbox.resolvePolicy37Action({
    studentEmail: 'stu@uw.edu',
    studentName: 'Jordan Lee',
    resolutionNote: 'ANTH 501 grade posted (3.9).',
    sendEmail: true,
    confirmedHighConsequence: true
  });
  assert.strictEqual(resOut.ok, true);
  assert.strictEqual(resOut.blocksTaEligibility, false, 'Resolving Policy 3.7 must lift TA eligibility block');
  assert.strictEqual(resOut.latestActive, null);
  assert.strictEqual(resOut.history.length, 2);

  // StudentProfilePage.html AA9 UI hooks
  const profHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  // Wave AS Part 3: the "needs attention" strip took the place of the Policy 3.7 banner and carries the same facts.
  assert(profHtml.includes('id="attentionStrip"') && profHtml.includes("kind: 'policy37'"), 'StudentProfilePage must show an active Policy 3.7 action in the attention strip');
  assert(profHtml.includes('id="secPolicy37"'), 'StudentProfilePage must include #secPolicy37');
  assert(profHtml.includes('id="policy37ConfirmModal"'), 'StudentProfilePage must include #policy37ConfirmModal');
  assert(profHtml.includes('This is a potentially high-consequence action, please confirm you want to proceed.'),
    'AA9: StudentProfilePage must contain exact high-consequence confirmation prompt');
});

// ---------------------------------------------------------------------------
// 6. Guard 1: Combined Apps Script V8 Global Scope Compile Across All 23 .gs Files
// ---------------------------------------------------------------------------
test('Guard 1: Combined Apps Script V8 global scope compiles cleanly across all 23 .gs files', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files in ta-allocation-workflow/app/');
  assert(gsFiles.includes('StudentProgressService.gs'), 'StudentProgressService.gs must be present');

  const combined = gsFiles
    .map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8'))
    .join('\n\n');
  new vm.Script(combined, { filename: 'combined_ta_allocation_23.gs' });
});

// ---------------------------------------------------------------------------
// 7. Guard 2: Visual, A11y, Zero-Tufte, Single-Tooltip, Wave-D & Script Guards Across All 12 HTML Pages
// ---------------------------------------------------------------------------
test('Guard 2: All 12 HTML pages pass visual, a11y, zero-Tufte, zero-999px, single-tooltip, zero-scriptlet-JSON, and vm.Script compile guards', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages in ta-allocation-workflow/app/');
  assert(!htmlFiles.includes('GpaTodosPage.html'), 'Wave AP7: the TA Allocation copy of GpaTodosPage.html is retired');

  for (const f of htmlFiles) {
    const text = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/\btufte\b/i.test(text), f + ' must not contain word Tufte');
    assert(!/border-radius\s*:\s*999px/i.test(text), f + ' must not use border-radius: 999px');
    assert(!text.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify( scriptlet');
    assert(!/<svg[\s\S]*?<title>/i.test(text), f + ' must not contain SVG <title> elements');
    assert(!/\btitle\s*=\s*"/i.test(text), f + ' must not use native title="..." attributes (use data-tip + aria-label)');
    assert(text.includes('#4B2E83') || text.includes('#4b2e83'), f + ' must use UW Husky Purple #4B2E83');
    assert(/sans-serif/i.test(text), f + ' must use sans-serif font stack');

    // Compile all inline <script> blocks via vm.Script (replacing <?= ... ?> scriptlets with placeholder strings)
    const scriptBlocks = text.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi) || [];
    scriptBlocks.forEach((blk, idx) => {
      const inner = blk.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
      if (!inner.trim()) return;
      const sanitized = inner.replace(/<\?!=?[\s\S]*?\?>/g, '"__SCRIPTLET__"');
      new vm.Script(sanitized, { filename: f + '#script' + idx });
    });
  }
  // Wave D / AA zero red/green circle emoji guard in Workbench summary + new GpaTodosPage + sans-serif guard
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const sumIdx = wbHtml.indexOf('function renderAllocationSummary()');
  assert(sumIdx !== -1 && !wbHtml.slice(sumIdx).includes('🟢') && !wbHtml.slice(sumIdx).includes('🔴'),
    'Wave D guard: zero green/red dots after renderAllocationSummary()');
  const todosHtml = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html'), 'utf8');
  assert(!todosHtml.includes('🟢') && !todosHtml.includes('🔴'), 'GpaTodosPage.html must not use green/red circle emojis');
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\n============================================================');
console.log(`Wave AA Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
