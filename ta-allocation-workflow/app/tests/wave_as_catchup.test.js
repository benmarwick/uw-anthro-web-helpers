/**
 * Wave AS catch-up part: tasks left open by earlier waves, done before Part 3.
 *
 *   - Launch "In progress" toggle: turning it off returns the task to automatic, and a saved
 *     hand-set "idle" reads as automatic.
 *   - Wave AR item 4 on Launch: task codes (A1 to A7, Q1 to Q5) are the one numbering scheme;
 *     tool letters and step numbers are gone; every button that reads the data again is "Refresh".
 *   - ASE Document Editor: a published year with nothing waiting says "continue on Launch"
 *     (tested in wave_as2.test.js).
 *
 * Run: node ta-allocation-workflow/app/tests/wave_as_catchup.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');
const ls = require(path.join(appDir, 'LaunchService.gs'));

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

function readApp(fileName) {
  return fs.readFileSync(path.join(appDir, fileName), 'utf8').replace(/\r\n/g, '\n');
}

/** One function of the Launch page, found by its first line (four spaces of indent). */
function pageFunction(name) {
  const page = readApp('LaunchPage.html');
  const firstLine = '    function ' + name + '(';
  const start = page.indexOf(firstLine);
  assert(start !== -1, 'Function not found on the Launch page: ' + name);
  const end = page.indexOf('\n    }\n', start);
  assert(end !== -1, 'End of function not found: ' + name);
  return page.slice(start, end + 7);
}

function escapeHtml(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const YEAR = { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' };

// ---------------------------------------------------------------------------------------------
// The "In progress" toggle
// ---------------------------------------------------------------------------------------------

test('Toggle: a saved hand-set "idle" reads as automatic, and "in progress" by hand still holds', () => {
  const tasks = [
    { key: 'prepareCycle', stepNumber: 0, done: 4, total: 4, alert: false },
    { key: 'facultyReview', stepNumber: 1, done: 0, total: 40, pending: 0, alert: false }
  ];
  const automatic = ls.computeTaskLifecycleState_(tasks, YEAR, '2026-12-04', [], {});
  const withSavedStates = ls.computeTaskLifecycleState_(tasks, YEAR, '2026-12-04', [], {
    prepareCycle: 'idle',
    facultyReview: 'in_progress'
  });
  assert.strictEqual(withSavedStates.tasks[0].activityState, automatic.tasks[0].activityState, 'A saved "idle" no longer changes the task');
  assert.strictEqual(withSavedStates.tasks[0].manualOverride, false, 'A saved "idle" is not shown as set by hand');
  assert.strictEqual(withSavedStates.tasks[1].activityState, 'in_progress');
  assert.strictEqual(withSavedStates.tasks[1].manualOverride, true);

  const markedComplete = ls.computeTaskLifecycleState_(tasks, YEAR, '2026-12-04', [], { facultyReview: 'completed' });
  assert.strictEqual(markedComplete.tasks[1].activityState, 'completed', 'A task marked complete by hand still holds');
  assert.strictEqual(markedComplete.tasks[1].manualOverride, true);
});

/** Runs setWorkflowTaskStatusOverride against a saved map and returns what was written. */
function saveStatusWithStandIns(savedMap, taskKey, status) {
  const names = ['assertAdmin_', 'getSettings_', 'LockService', 'upsertSetting_', 'invalidateSettingsCache_', 'SpreadsheetApp', 'logAudit_'];
  const saved = {};
  names.forEach((name) => { saved[name] = global[name]; });
  const seen = { written: null, audit: null };
  try {
    global.assertAdmin_ = () => 'coordinator@uw.edu';
    global.getSettings_ = () => ({ ACTIVE_CYCLE_ID: '2027-28', WORKFLOW_STATUS_OVERRIDES_JSON: JSON.stringify(savedMap) });
    global.LockService = { getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} }) };
    global.upsertSetting_ = (key, value) => { seen.written = { key: key, map: JSON.parse(value) }; };
    global.invalidateSettingsCache_ = () => {};
    global.SpreadsheetApp = { flush: () => {} };
    global.logAudit_ = (action, kind, id, before, after) => { seen.audit = { action: action, id: id, before: before, after: after }; };
    seen.result = ls.setWorkflowTaskStatusOverride('2027-28', taskKey, status);
  } finally {
    names.forEach((name) => { global[name] = saved[name]; });
  }
  return seen;
}

test('Toggle: turning it off removes the hand-set state, and leaves every other saved state alone', () => {
  const savedMap = {
    '2027-28': { courseFeedback: 'in_progress', prepareCycle: 'idle', jobDescriptions: 'idle' },
    '2026-27': { facultyReview: 'completed' }
  };
  const turnedOff = saveStatusWithStandIns(savedMap, 'courseFeedback', 'auto');
  assert.strictEqual(turnedOff.result.status, 'auto');
  assert.deepStrictEqual(turnedOff.written.map, {
    '2027-28': { prepareCycle: 'idle', jobDescriptions: 'idle' },
    '2026-27': { facultyReview: 'completed' }
  }, 'Only the one task is changed; other saved states are not erased');
  assert.deepStrictEqual(turnedOff.audit, { action: 'SET_WORKFLOW_TASK_STATUS', id: '2027-28:courseFeedback', before: 'in_progress', after: 'auto' });

  const oldPage = saveStatusWithStandIns(savedMap, 'courseFeedback', 'idle');
  assert.strictEqual(oldPage.result.status, 'auto', 'A page opened before this change still sends "idle"; it means automatic');
  assert.strictEqual(oldPage.written.map['2027-28'].courseFeedback, undefined);

  const turnedOn = saveStatusWithStandIns(savedMap, 'facultyReview', 'in_progress');
  assert.strictEqual(turnedOn.written.map['2027-28'].facultyReview, 'in_progress');
});

test('Automatic state: course notices and job descriptions are not "in progress" from open slots alone', () => {
  const slotsOnly = [
    { key: 'applicationsAndFunding', stepNumber: 4, done: 2, total: 6, submittedCount: 2, alert: false },
    { key: 'rankAndSendOffers', stepNumber: 5, done: 0, total: 36, pending: 0, alert: false },
    { key: 'quarterlyCourseNotices', stepNumber: 7, done: 0, total: 0, pending: 0, alert: false },
    { key: 'jobDescriptions', stepNumber: 8, done: 0, total: 0, pending: 0, alert: false }
  ];
  const before = ls.computeTaskLifecycleState_(slotsOnly, YEAR, '2026-12-04', [], {});
  const stateOf = (result, key) => result.tasks.filter((t) => t.key === key)[0].activityState;
  assert.strictEqual(stateOf(before, 'quarterlyCourseNotices'), 'idle', '36 slots to fill are not course assignments');
  assert.strictEqual(stateOf(before, 'jobDescriptions'), 'idle');
  assert.strictEqual(stateOf(before, 'rankAndSendOffers'), 'in_progress', 'With applications in, ranking is in progress');

  const withAssignments = slotsOnly.map((t) => (t.key === 'quarterlyCourseNotices' ? Object.assign({}, t, { total: 12 }) : t));
  const after = ls.computeTaskLifecycleState_(withAssignments, YEAR, '2026-12-04', [], {});
  assert.strictEqual(stateOf(after, 'quarterlyCourseNotices'), 'in_progress', 'Planned course assignments start the task');
  assert.strictEqual(stateOf(after, 'jobDescriptions'), 'in_progress');
});

/** Draws the Launch task table with the page's own function and returns the HTML. */
function drawTaskTable(tasks) {
  const tbody = { innerHTML: '' };
  const dashboard = { appUrl: 'https://example.org/app', cycle: YEAR, metrics: { tasks: tasks } };
  const context = {
    ACTIVE_CYCLE_ID: '2027-28',
    DASH: dashboard,
    EXPANDED_TASKS: {},
    WORKFLOW_QUARTER_FILTER: 'ALL',
    STAGE_PORTAL_LABELS: {},
    enhanceMetricSvg: (svg) => svg,
    document: { getElementById: (id) => (id === 'workflowStageBody' ? tbody : null) },
    workbenchUrl: (url, yearId) => url + '?view=workbench&cycle=' + yearId,
    buildTaskExpandedHtml: () => '',
    restoreKeptPanelFieldEdits: () => {},
    keepOnePrimaryButtonPerTask: () => {},
    esc: escapeHtml,
    tipAttrs: (text) => ' data-tip="' + escapeHtml(text) + '"'
  };
  vm.createContext(context);
  vm.runInContext(pageFunction('renderWorkflowStageTable'), context);
  context.renderWorkflowStageTable(dashboard);
  return tbody.innerHTML;
}

/** The HTML of one task's row. */
function rowOf(html, taskKey) {
  const start = html.indexOf('<tr id="taskRow_' + taskKey + '"');
  assert(start !== -1, 'Row not found: ' + taskKey);
  const end = html.indexOf('</tr>', start);
  return html.slice(start, end);
}

test('Toggle: "In progress" is a button only when set by hand, and turning it off asks for automatic', () => {
  const tasks = [
    { step: '3', key: 'facultyReview', cadence: 'annual', cadenceCode: 'A3', label: 'Faculty Updates', done: 2, total: 40, pct: 5, detail: 'Some in', activityState: 'in_progress', manualOverride: false, bulletSvg: '<svg></svg>' },
    { step: '4', key: 'courseFeedback', cadence: 'quarterly', cadenceCode: 'Q4', label: 'Course Feedback', done: 0, total: 0, pct: 0, detail: 'None', activityState: 'in_progress', manualOverride: true, bulletSvg: '<svg></svg>' },
    { step: '5', key: 'applicationsAndFunding', cadence: 'annual', cadenceCode: 'A5', label: 'Applications', done: 0, total: 0, pct: 0, detail: 'None yet', activityState: 'idle', bulletSvg: '<svg></svg>' }
  ];
  const html = drawTaskTable(tasks);

  const byCounts = rowOf(html, 'facultyReview');
  assert(byCounts.includes('<span class="tag in-progress" data-tip="Worked out from the counts for A3.">In progress</span>'));
  assert(!byCounts.includes('toggle-task-in-progress'), 'A task in progress by its counts has nothing to turn off');

  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-launch-action="toggle-task-in-progress" + delegated listener
  const byHand = rowOf(html, 'courseFeedback');
  assert(byHand.includes('data-launch-action="toggle-task-in-progress" data-task-key="courseFeedback" data-next-state="auto"'), 'Turning the toggle off asks for automatic');
  assert(byHand.includes('data-tip="Set by hand. Click to turn this off; Q4 then follows its counts again."'));

  const notStarted = rowOf(html, 'applicationsAndFunding');
  assert(notStarted.includes('data-launch-action="toggle-task-in-progress" data-task-key="applicationsAndFunding" data-next-state="in_progress"'));
  assert(notStarted.includes('class="status-toggle-btn quiet uw-adv-only"'), '"Set in progress" stays an Advanced control');

  assert(!readApp('LaunchPage.html').includes("\\'idle\\',this)"), 'The page never asks to save "idle" any more');
});

// ---------------------------------------------------------------------------------------------
// One numbering scheme and one label per action on Launch
// ---------------------------------------------------------------------------------------------

test('Numbering: tool titles carry no letters and buttons carry no step numbers', () => {
  const launch = readApp('LaunchPage.html');
  const toolTitles = launch.match(/<span class="task-tool-title"[^>]*>[^<']*/g) || [];
  assert(toolTitles.length >= 15, 'The tool titles were found');
  toolTitles.forEach((title) => {
    assert(!/>[A-D]\. /.test(title), 'A tool title still starts with a letter: ' + title);
  });
  assert(launch.includes('<span class="task-tool-title">Annual Student Roster &amp; Incoming Admitted Cohort'));
  assert(launch.includes('<span class="task-tool-title">Import Hand-Edited Assignments</span>'));

  assert(!/'>[0-9]\. (Push|Launch|Sync)/.test(launch), 'No button label starts with a step number');
  assert(!/textContent = '[0-9]\. Push/.test(launch), 'A label set after a quarter is chosen has no step number');
  assert(!/in Step [0-9]/.test(launch), 'No message sends the person to a numbered step');
  assert(launch.includes("btn.textContent = 'Push ' + sel.value + ' to TA Evaluation';"));
  assert(launch.includes("'>Launch Pending Evaluations</button>'"));
  assert(launch.includes("'>Sync Statuses &amp; PDFs Back</button>'"));

  const workbench = readApp('WorkbenchPage.html');
  assert(workbench.includes('>Push Quarter</button>') && !workbench.includes('1. Push Quarter'));
  assert(workbench.includes('>Send Evaluation Invites</button>') && !workbench.includes('2. Send Evaluation Invites'));
});

test('Numbering: the task codes stay, and the MyGrad instructions keep their numbered steps', () => {
  const launch = readApp('LaunchPage.html');
  assert(launch.includes("esc(codeLbl) + ': '"), 'Task rows still lead with their code (A1 to A7, Q1 to Q5)');
  assert(launch.includes("'1. MyGrad tab opened"), 'A numbered list of instructions is not a second numbering scheme');
});

test('One label per action: every button that reads the data again is "Refresh"', () => {
  const launch = readApp('LaunchPage.html');
  assert(!launch.includes('Refresh Audit'));
  assert(!launch.includes('Re-check Freshness'));
  assert(!launch.includes('Freshness check'));
  assert(launch.includes('id="recheckRosterBtn" onclick="recheckRosterFreshnessFromLaunch()"\' + tipAttrs(recheckRosterTip) + \'>Refresh <span class="fresh-meta">'));
  assert(launch.includes("const recheckRosterTip = 'Reads the Graduate Review roster again,"), 'The tooltip says what is refreshed');
  assert(launch.includes("tipAttrs('Refreshes live advisor and committee counts from the latest MyGrad snapshot and Graduate Review roster.') + '>Refresh</button>'"));
  assert(launch.includes('click Refresh in this section to update the counts.'));
  assert(launch.includes("setMsg('rosterSyncMsg', 'Refreshed: ' +"));
});

console.log('');
if (failed > 0) {
  console.error(failed + ' WAVE AS CATCH-UP TEST(S) FAILED, ' + passed + ' passed.');
  process.exit(1);
}
console.log('ALL ' + passed + ' WAVE AS CATCH-UP TESTS PASSED.');
