/**
 * Wave AS Verification Suite: what to do next, and status in place.
 *
 * Part 1 covers Launch:
 *   - AS7: a tick only for a complete count or a hand mark; otherwise "Moved on: 0 of 40 confirmed"
 *   - AS1: Focus Now is ranked on the server (open windows first), and each task keeps one primary button
 *   - AS2: who is outstanding, a date beside "3 days ago", what each task needs first, three announcement drafts
 *
 * Run: node ta-allocation-workflow/app/tests/wave_as.test.js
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

function taskByKey(tasks, key) {
  const found = tasks.filter((task) => task.key === key)[0];
  assert(found, 'Task not found: ' + key);
  return found;
}

const YEAR = { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' };
const TWO_COURSES = [
  { Course_Code: 'ANTH 101', Title: 'Intro', Lead_Instructors: 'Prof A', Active: true },
  { Course_Code: 'ARCHY 205', Title: 'Methods', Lead_Instructors: '', Active: true }
];

function lifecycleFor(datasets, todayIso, overrides) {
  const metrics = ls.buildLaunchStageMetrics_(datasets);
  return ls.computeTaskLifecycleState_(metrics.tasks, datasets.cycle, todayIso, [], overrides);
}

// ---------------------------------------------------------------------------------------------
// AS7: a tick only when the count is complete or the task was marked by hand
// ---------------------------------------------------------------------------------------------

test('AS7: a task whose count is not complete reads "Moved on" once later tasks have started', () => {
  const lifecycle = lifecycleFor({
    cycle: Object.assign({}, YEAR, { Published_Version: 'v1.0', App_Due_Date: '2026-04-01' }),
    courses: TWO_COURSES,
    applications: [{ Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'one@uw.edu' }]
  }, '2026-10-15');

  const faculty = taskByKey(lifecycle.tasks, 'facultyReview');
  assert.strictEqual(faculty.activityState, 'moved_on');
  assert.strictEqual(faculty.movedOnText, 'Moved on: 0 of 2 confirmed');
  assert.strictEqual(faculty.checkmarkStatus.earned, false);
  assert.strictEqual(faculty.checkmarkStatus.movedOn, true);
  assert(faculty.checkmarkTooltip.startsWith('No ✓ yet: Moved on: 0 of 2 confirmed.'));

  const prepare = taskByKey(lifecycle.tasks, 'prepareCycle');
  assert.strictEqual(prepare.activityState, 'moved_on');
  assert(/^Moved on: \d of 4 preparation checks ready$/.test(prepare.movedOnText), prepare.movedOnText);

  const publish = taskByKey(lifecycle.tasks, 'forecastCoverage');
  assert.strictEqual(publish.activityState, 'completed', 'A published ASE Document completes A4');
  assert.strictEqual(publish.movedOnText, '');

  assert.notStrictEqual(lifecycle.currentTask.key, 'facultyReview', 'A moved-on task is not the current task');
  assert.notStrictEqual(lifecycle.currentTask.key, 'prepareCycle');
});

test('AS7: a complete count earns the tick, and an unfinished task stays open while nothing later has started', () => {
  const allConfirmed = lifecycleFor({
    cycle: Object.assign({}, YEAR, { Published_Version: 'v1.0' }),
    courses: [TWO_COURSES[0]],
    facultyRequests: [{ Cycle_ID: '2026-27', Course_Code: 'ANTH 101', Review_Status: 'CONFIRMED' }]
  }, '2026-10-15');
  const confirmed = taskByKey(allConfirmed.tasks, 'facultyReview');
  assert.strictEqual(confirmed.activityState, 'completed');
  assert.strictEqual(confirmed.movedOnText, '');
  assert.strictEqual(confirmed.checkmarkStatus.earned, true);

  const nothingLater = lifecycleFor({ cycle: YEAR, courses: TWO_COURSES }, '2026-10-15');
  const open = taskByKey(nothingLater.tasks, 'facultyReview');
  assert.notStrictEqual(open.activityState, 'completed');
  assert.notStrictEqual(open.activityState, 'moved_on');
});

test('AS7: applications with drafts left over read "Moved on" after the window closes, not a tick', () => {
  const lifecycle = lifecycleFor({
    cycle: Object.assign({}, YEAR, { Published_Version: 'v1.0', App_Due_Date: '2026-04-01' }),
    courses: TWO_COURSES,
    applications: [
      { Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'one@uw.edu' },
      { Cycle_ID: '2026-27', Status: 'DRAFT', Student_Email: 'two@uw.edu' }
    ]
  }, '2026-10-15');
  const applications = taskByKey(lifecycle.tasks, 'applicationsAndFunding');
  assert.strictEqual(applications.activityState, 'moved_on');
  assert.strictEqual(applications.movedOnText, 'Moved on: 1 of 2 applications submitted');
});

test('AS7: a task marked complete by hand says so, and the year markers count only real ticks', () => {
  const datasets = {
    cycle: Object.assign({}, YEAR, { Published_Version: 'v1.0', App_Due_Date: '2026-04-01' }),
    courses: TWO_COURSES,
    applications: [{ Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'one@uw.edu' }]
  };
  const byHand = lifecycleFor(datasets, '2026-10-15', { facultyReview: 'completed' });
  const faculty = taskByKey(byHand.tasks, 'facultyReview');
  assert.strictEqual(faculty.activityState, 'completed');
  assert.strictEqual(faculty.manualOverride, true);
  assert(/by hand/.test(faculty.checkmarkStatus.reason));

  const automatic = lifecycleFor(datasets, '2026-10-15');
  const timeline = ls.computeWorkflowTimelineSummary_({
    activeCycleId: '2026-27',
    activeCycle: datasets.cycle,
    activeTasks: automatic.tasks,
    allCycles: [datasets.cycle],
    cycleSwitcher: { currentAcademicYear: { cycleId: '2026-27', label: '2026-27' }, nextAcademicYear: null }
  });
  const realTicks = automatic.tasks.filter((task) => task.activityState === 'completed').length;
  assert.strictEqual(timeline.currentAcademicYear.completedCount, realTicks, 'Moved-on tasks are not counted as complete');
  const facultyStep = timeline.steps.filter((step) => step.key === 'facultyReview')[0];
  assert.strictEqual(facultyStep.activityState, 'moved_on');
  assert.strictEqual(facultyStep.movedOnText, 'Moved on: 0 of 2 confirmed');
});

test('AS7: the Launch page draws the marker, the hand-mark tag and a grey step, and counts "moved on" apart', () => {
  const page = readApp('LaunchPage.html');
  assert(page.includes("const doneMark = actState === 'completed' ? '✓ ' : '';"), 'Only a completed task gets a tick');
  assert(page.includes("'<span class=\"tag moved-on\"' + tipAttrs(cmTip || 'Later tasks have started, but the count for this task is not complete.') + '>' + esc(t.movedOnText || 'Moved on') + '</span>'"));
  assert(page.includes('>Marked complete by hand</span>'));
  assert(page.includes("const stClsByActivity = { completed: 'completed', in_progress: 'in-progress', moved_on: 'moved-on' };"));
  assert(page.includes('.wf-node.moved-on {'));
  assert(page.includes("const annualMovedOnNote = annualMovedOn ? (' · ' + annualMovedOn + ' moved on') : '';"));
});

test('AS7: the task table, drawn by the page itself, ticks only the completed task', () => {
  const tbody = { innerHTML: '' };
  const tasks = [
    { step: '2', key: 'prepareCycle', cadence: 'annual', cadenceCode: 'A2', label: 'Prepare Year', done: 4, total: 4, pct: 100, detail: 'Ready', activityState: 'completed', bulletSvg: '<svg></svg>' },
    { step: '3', key: 'facultyReview', cadence: 'annual', cadenceCode: 'A3', label: 'Faculty Updates', done: 0, total: 40, pct: 0, detail: 'None', activityState: 'moved_on', movedOnText: 'Moved on: 0 of 40 confirmed', bulletSvg: '<svg></svg>' },
    { step: '4', key: 'forecastCoverage', cadence: 'annual', cadenceCode: 'A4', label: 'Publish', done: 1, total: 5, pct: 20, detail: 'By hand', activityState: 'completed', manualOverride: true, bulletSvg: '<svg></svg>' },
    { step: '5', key: 'applicationsAndFunding', cadence: 'annual', cadenceCode: 'A5', label: 'Applications', done: 0, total: 3, pct: 0, detail: 'Open', activityState: 'in_progress', bulletSvg: '<svg></svg>' }
  ];
  const dashboard = { appUrl: 'https://example.org/app', cycle: YEAR, metrics: { tasks: tasks } };
  const primaryRuleCalls = [];
  const context = {
    ACTIVE_CYCLE_ID: '2026-27',
    DASH: dashboard,
    EXPANDED_TASKS: {},
    WORKFLOW_QUARTER_FILTER: 'ALL',
    STAGE_PORTAL_LABELS: {},
    enhanceMetricSvg: (svg) => svg,
    document: { getElementById: (id) => (id === 'workflowStageBody' ? tbody : null) },
    workbenchUrl: (url, yearId) => url + '?view=workbench&cycle=' + yearId,
    buildTaskExpandedHtml: () => '',
    restoreKeptPanelFieldEdits: () => {},
    keepOnePrimaryButtonPerTask: (list) => primaryRuleCalls.push(list.length),
    esc: escapeHtml,
    tipAttrs: (text) => ' data-tip="' + escapeHtml(text) + '"'
  };
  vm.createContext(context);
  vm.runInContext(pageFunction('renderWorkflowStageTable'), context);
  context.renderWorkflowStageTable(dashboard);
  const html = tbody.innerHTML;
  assert(html.includes('>✓ A2: Prepare Year</span>'), 'A complete count is ticked');
  assert(html.includes('>A3: Faculty Updates</span>') && !html.includes('✓ A3'), 'A moved-on task has no tick');
  assert(html.includes('>Moved on: 0 of 40 confirmed</span>'));
  assert(html.includes('<tr id="taskRow_facultyReview" class="task-row is-moved-on"'));
  assert(html.includes('>✓ A4: Publish</span><span class="tag by-hand"') && html.includes('>Marked complete by hand</span>'));
  assert(!html.includes('✓ A5'));
  assert(html.includes('A1–A4 · 2/4 complete · 1 moved on</span>'), 'Moved-on tasks are counted apart from complete ones');
  assert.deepStrictEqual(primaryRuleCalls, [4], 'The one-primary-button rule runs once the table is drawn');
});

// ---------------------------------------------------------------------------------------------
// AS1: Focus Now ranked on the server; one primary button per task
// ---------------------------------------------------------------------------------------------

test('AS1: open windows come first, soonest due date first, with the date and days left in words', () => {
  const lifecycle = lifecycleFor({
    cycle: Object.assign({}, YEAR, {
      Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28',
      Faculty_Review_Open: '2026-12-01', Faculty_Review_Due: '2026-12-20',
      App_Open_Date: '2026-12-01', App_Due_Date: '2026-12-18'
    }),
    courses: TWO_COURSES,
    applications: [{ Cycle_ID: '2027-28', Status: 'DRAFT', Student_Email: 'two@uw.edu' }]
  }, '2026-12-08');
  const focus = lifecycle.focusTasks;
  assert(Array.isArray(focus) && focus.length >= 2);
  assert.strictEqual(focus[0].key, 'applicationsAndFunding');
  assert.strictEqual(focus[0].reason, 'open_window');
  assert.strictEqual(focus[0].why, 'TA applications are due 18 December 2026 (in 10 days).');
  assert.strictEqual(focus[1].key, 'facultyReview');
  assert.strictEqual(focus[1].why, 'Faculty course updates are due 20 December 2026 (in 12 days).');

  const reasons = focus.map((item) => item.reason);
  const notStarted = reasons.filter((reason) => reason === 'next_not_started');
  assert(notStarted.length <= 1, 'Only the first task that has not started is offered');
  const order = { open_window: 1, in_progress: 2, window_closed: 2, next_not_started: 3 };
  for (let i = 1; i < reasons.length; i++) {
    assert(order[reasons[i - 1]] <= order[reasons[i]], 'Focus tasks are in rank order: ' + reasons.join(', '));
  }
});

test('AS1: a window that has closed says so, and complete or moved-on tasks are never offered', () => {
  const overdue = lifecycleFor({
    cycle: Object.assign({}, YEAR, { Faculty_Review_Open: '2026-11-01', Faculty_Review_Due: '2026-12-01' }),
    courses: TWO_COURSES
  }, '2026-12-08');
  const facultyFocus = overdue.focusTasks.filter((item) => item.key === 'facultyReview')[0];
  assert(facultyFocus, 'An unfinished task past its due date is offered');
  assert.strictEqual(facultyFocus.why, 'Faculty course updates were due 1 December 2026 (7 days ago).');
  assert.strictEqual(facultyFocus.reason, 'window_closed');

  const movedOn = lifecycleFor({
    cycle: Object.assign({}, YEAR, { Published_Version: 'v1.0', App_Due_Date: '2026-04-01', Faculty_Review_Due: '2026-03-01' }),
    courses: TWO_COURSES,
    applications: [{ Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'one@uw.edu' }]
  }, '2026-10-15');
  const offeredKeys = movedOn.focusTasks.map((item) => item.key);
  movedOn.tasks.forEach((task) => {
    if (task.activityState === 'completed' || task.activityState === 'moved_on') {
      assert(offeredKeys.indexOf(task.key) === -1, task.key + ' is ' + task.activityState + ' and must not be offered');
    }
  });
});

test('AS1: the evaluation window and the middle of the quarter each bring their task to the front', () => {
  const activeAssignment = {
    Cycle_ID: '2026-27', Assignment_ID: 'A-1', Quarter: 'AUT26', Course_Code: 'ANTH 101',
    TA_Name: 'Student One', TA_Email: 'one@uw.edu', Instructor_Name: 'Prof A', Assignment_Status: 'ACTIVE'
  };
  const datasets = { cycle: Object.assign({}, YEAR, { Published_Version: 'v1.0' }), courses: TWO_COURSES, assignments: [activeAssignment] };

  const endOfQuarter = lifecycleFor(datasets, '2026-12-08');
  assert.strictEqual(endOfQuarter.focusTasks[0].key, 'evaluationsAndTimesheets');
  assert.strictEqual(endOfQuarter.focusTasks[0].why, 'The end-of-quarter TA evaluation window is open for Autumn 2026.');

  const calendar = ls.computeAcademicQuarterStatus_('2026-10-27', datasets.cycle);
  assert(calendar.weekNumber >= 4 && calendar.weekNumber <= 7, 'The test date must fall in the middle of the quarter');
  const midQuarter = lifecycleFor(datasets, '2026-10-27');
  const checkInFocus = midQuarter.focusTasks.filter((item) => item.key === 'midQuarterCheckIn')[0];
  assert(checkInFocus && checkInFocus.reason === 'open_window');
  assert.strictEqual(checkInFocus.why, 'It is mid-quarter: Autumn 2026, week 5 of 11.');
});

test('AS1: a window that has closed never comes ahead of one that is still open', () => {
  // A live year in December: the evaluation window is open, applications closed in spring with one
  // funding letter still flagged, and the faculty window closed with one course not confirmed.
  const activeAssignment = {
    Cycle_ID: '2026-27', Assignment_ID: 'A-1', Quarter: 'AUT26', Course_Code: 'ANTH 101',
    TA_Name: 'Student One', TA_Email: 'one@uw.edu', Instructor_Name: 'Prof A', Assignment_Status: 'ACTIVE'
  };
  const lifecycle = lifecycleFor({
    cycle: Object.assign({}, YEAR, {
      Published_Version: 'v1.0',
      Faculty_Review_Open: '2026-02-01', Faculty_Review_Due: '2026-03-01',
      App_Open_Date: '2026-03-10', App_Due_Date: '2026-04-01'
    }),
    courses: TWO_COURSES,
    applications: [
      { Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'three@uw.edu', Funding_Verification_Status: 'NEEDS_REVIEW' }
    ],
    assignments: [activeAssignment]
  }, '2026-12-08');
  const focus = lifecycle.focusTasks;
  assert.strictEqual(focus[0].key, 'evaluationsAndTimesheets', 'The open evaluation window comes first');
  assert.strictEqual(focus[0].reason, 'open_window');
  const firstClosedAt = focus.map((item) => item.reason).indexOf('window_closed');
  const lastOpenAt = focus.map((item) => item.reason).lastIndexOf('open_window');
  assert(firstClosedAt === -1 || firstClosedAt > lastOpenAt, 'Closed windows follow every open window');
  const applicationsFocus = focus.filter((item) => item.key === 'applicationsAndFunding')[0];
  assert(applicationsFocus, 'A5 is still offered because a funding letter is flagged');
  assert.strictEqual(applicationsFocus.reason, 'window_closed');
  assert.strictEqual(applicationsFocus.why, 'TA applications closed on 1 April 2026 (251 days ago).');

  // After the open windows: overdue tasks first, then work that is only in progress.
  const afterOpen = focus.filter((item) => item.reason !== 'open_window' && item.reason !== 'next_not_started');
  const lastOverdueAt = afterOpen.map((item) => item.reason).lastIndexOf('window_closed');
  const firstInProgressAt = afterOpen.map((item) => item.reason).indexOf('in_progress');
  assert(firstInProgressAt === -1 || firstInProgressAt > lastOverdueAt, 'Overdue tasks come before work that is only in progress');
  assert.strictEqual(focus[1].key, 'applicationsAndFunding', 'With the evaluation window open, the second place goes to the overdue task');
});

test('AS1: of two overdue tasks, the one due most recently comes first', () => {
  // Nothing published and no application submitted, so neither task has been moved past.
  const lifecycle = lifecycleFor({
    cycle: Object.assign({}, YEAR, {
      Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28',
      Faculty_Review_Open: '2026-10-01', Faculty_Review_Due: '2026-11-01',
      App_Open_Date: '2026-11-10', App_Due_Date: '2026-12-01'
    }),
    courses: TWO_COURSES,
    applications: [{ Cycle_ID: '2027-28', Status: 'DRAFT', Student_Email: 'two@uw.edu' }]
  }, '2026-12-08');
  const overdue = lifecycle.focusTasks.filter((item) => item.reason === 'window_closed');
  assert.deepStrictEqual(overdue.map((item) => item.key), ['applicationsAndFunding', 'facultyReview']);
  assert.strictEqual(overdue[0].why, 'TA applications closed on 1 December 2026 (7 days ago).');
  assert.strictEqual(overdue[1].why, 'Faculty course updates were due 1 November 2026 (37 days ago).');
});

test('AS1: with nothing to offer, the Focus Now card says "complete" only when no task was passed unfinished', () => {
  const card = { style: {}, innerHTML: '' };
  const context = {
    document: { getElementById: () => card },
    esc: escapeHtml,
    yearName: (yearId) => String(yearId || '')
  };
  vm.createContext(context);
  vm.runInContext(pageFunction('renderFocusNowCard'), context);
  const complete = { key: 'prepareCycle', step: '2', cadence: 'annual', cadenceCode: 'A2', label: 'Prepare Year', activityState: 'completed' };
  const movedOn = { key: 'facultyReview', step: '3', cadence: 'annual', cadenceCode: 'A3', label: 'Faculty Updates', activityState: 'moved_on' };

  context.renderFocusNowCard({ cycle: { Cycle_ID: '2026-27' }, metrics: { tasks: [complete, movedOn], focusTasks: [] } });
  assert(card.innerHTML.includes('Nothing needs attention for 2026-27 right now. 1 task(s) were passed without being finished; they are marked &quot;Moved on&quot; below.') ||
    card.innerHTML.includes('Nothing needs attention for 2026-27 right now. 1 task(s) were passed without being finished; they are marked "Moved on" below.'));
  assert(!card.innerHTML.includes('is done') && !card.innerHTML.includes('are complete'), 'A moved-on task is not called complete');

  context.renderFocusNowCard({ cycle: { Cycle_ID: '2026-27' }, metrics: { tasks: [complete], focusTasks: [] } });
  assert(card.innerHTML.includes('Everything for 2026-27 is done.'));
});

test('AS1: the Focus Now card draws the first two tasks the server ranks, each with its reason', () => {
  const card = { style: {}, innerHTML: '' };
  const context = {
    document: { getElementById: () => card },
    esc: escapeHtml,
    yearName: (yearId) => String(yearId || '')
  };
  vm.createContext(context);
  vm.runInContext(pageFunction('renderFocusNowCard'), context);
  const tasks = [
    { key: 'advisorCommitteeAudit', step: '1', cadence: 'annual', cadenceCode: 'A1', label: 'Audit', activityState: 'in_progress', detail: 'six flagged', done: 1, total: 7 },
    { key: 'facultyReview', step: '3', cadence: 'annual', cadenceCode: 'A3', label: 'Faculty Updates', activityState: 'in_progress', detail: 'none yet', done: 0, total: 2 },
    { key: 'applicationsAndFunding', step: '5', cadence: 'annual', cadenceCode: 'A5', label: 'Applications', activityState: 'idle', detail: 'none yet', done: 0, total: 0 }
  ];
  context.renderFocusNowCard({
    cycle: { Cycle_ID: '2027-28' },
    metrics: {
      tasks: tasks,
      focusTasks: [
        { key: 'applicationsAndFunding', why: 'TA applications are due 18 December 2026 (in 10 days).' },
        { key: 'facultyReview', why: 'Faculty course updates are due 20 December 2026 (in 12 days).' },
        { key: 'advisorCommitteeAudit', why: '' }
      ]
    }
  });
  const applicationsAt = card.innerHTML.indexOf('Work on A5');
  const facultyAt = card.innerHTML.indexOf('Work on A3');
  assert(applicationsAt !== -1 && facultyAt !== -1 && applicationsAt < facultyAt, 'The server order is kept');
  assert(card.innerHTML.indexOf('Work on A1') === -1, 'Only the first two are shown');
  assert(card.innerHTML.includes('<div class="uw-focus-why">TA applications are due 18 December 2026 (in 10 days).</div>'));
  assert.strictEqual((card.innerHTML.match(/<button /g) || []).length, 2, 'One button for each task');
});

/**
 * A stand-in for a button element, enough for the one-primary-button rule.
 * insideSelectors lists the selectors of the blocks the button sits in, for closest().
 */
function fakeButton(id, classNames, disabled, insideSelectors) {
  const classes = new Set(classNames);
  const attributes = {};
  const inside = insideSelectors || [];
  return {
    id: id,
    disabled: Boolean(disabled),
    inside: inside,
    closest: (selector) => (inside.indexOf(selector) !== -1 ? {} : null),
    classList: {
      contains: (name) => classes.has(name),
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name)
    },
    setAttribute: (name, value) => { attributes[name] = String(value); },
    getAttribute: (name) => (name in attributes ? attributes[name] : null),
    isPrimary: () => classes.has('btn') && !classes.has('secondary')
  };
}

function runPrimaryRule(task, buttons, options) {
  const view = options || {};
  const detailRow = { querySelectorAll: () => buttons, contains: (button) => buttons.indexOf(button) !== -1 };
  const context = {
    document: {
      body: { classList: { contains: (name) => name === 'uw-advanced-on' && Boolean(view.advancedIsOn) } },
      getElementById: (id) => {
        if (id === 'taskDetail_' + task.key) return detailRow;
        return buttons.filter((button) => button.id === id)[0] || null;
      }
    },
    Array: Array,
    Number: Number
  };
  vm.createContext(context);
  vm.runInContext(pageFunction('preferredPrimaryButtonIds') + '\n' + pageFunction('keepOnePrimaryButtonPerTask'), context);
  context.keepOnePrimaryButtonPerTask([task], Boolean(view.isTestMode));
}

test('AS1: a button a person cannot see is never the one primary button', () => {
  const ADVANCED_ONLY = '.uw-adv-only';
  const CLOSED_SECTION = 'details:not([open])';
  const routineButton = fakeButton('routineBtn', ['btn']);
  const advancedButton = fakeButton('btnPreviewRanking', ['btn'], false, [ADVANCED_ONLY]);
  const offersTask = { key: 'rankAndSendOffers', total: 0 };

  runPrimaryRule(offersTask, [advancedButton, routineButton], { advancedIsOn: false });
  assert(routineButton.isPrimary() && !advancedButton.isPrimary(), 'In the Routine view an Advanced-only button is passed over');
  runPrimaryRule(offersTask, [advancedButton, routineButton], { advancedIsOn: true });
  assert(advancedButton.isPrimary() && !routineButton.isPrimary(), 'With Advanced on it can be chosen again');

  const tuckedAway = fakeButton('firstBtn', ['btn'], false, [CLOSED_SECTION]);
  const inPlainSight = fakeButton('secondBtn', ['btn']);
  runPrimaryRule({ key: 'jobDescriptions', total: 3 }, [tuckedAway, inPlainSight]);
  assert(inPlainSight.isPrimary() && !tuckedAway.isPrimary(), 'A button inside a closed section is passed over');
  tuckedAway.inside.length = 0;
  runPrimaryRule({ key: 'jobDescriptions', total: 3 }, [tuckedAway, inPlainSight]);
  assert(tuckedAway.isPrimary() && !inPlainSight.isPrimary(), 'Once its section is open, the first button is the primary one again');

  const onlyHidden = fakeButton('hiddenBtn', ['btn'], false, [ADVANCED_ONLY]);
  runPrimaryRule({ key: 'jobDescriptions', total: 3 }, [onlyHidden]);
  assert(onlyHidden.isPrimary(), 'With nothing visible to choose, the buttons are left as they were');

  const page = readApp('LaunchPage.html');
  assert(page.includes("new MutationObserver(refreshPrimaryButtons).observe(document.body, { attributes: true, attributeFilter: ['class'] });"), 'The rule runs again when Advanced is switched');
  assert(page.includes("document.addEventListener('toggle', refreshPrimaryButtons, true);"), 'The rule runs again when a section is opened or closed');
});

test('AS1: in Safe Mode or a test academic year the safe evaluation push is primary, never the live one', () => {
  const evaluationTask = { key: 'evaluationsAndTimesheets', total: 4 };
  const safePush = fakeButton('safePushEvalBtn', ['btn', 'secondary']);
  const livePush = fakeButton('launchPushEvalBtn', ['btn']);
  const goLive = fakeButton('launchLiveEvalsBtn', ['btn']);

  runPrimaryRule(evaluationTask, [safePush, livePush, goLive], { isTestMode: true });
  assert(safePush.isPrimary() && !livePush.isPrimary() && !goLive.isPrimary());

  runPrimaryRule(evaluationTask, [safePush, livePush, goLive], { isTestMode: false });
  assert(livePush.isPrimary() && !safePush.isPrimary() && !goLive.isPrimary());

  const page = readApp('LaunchPage.html');
  assert(page.includes('keepOnePrimaryButtonPerTask(taskList, Boolean(d.safeModeActive || d.isDryRunCycle));\n    }') ||
    page.includes('keepOnePrimaryButtonPerTask(taskList, Boolean(d.safeModeActive || d.isDryRunCycle));\r\n    }'), 'The table tells the rule whether this is a test');
});

test('AS1: each opened task keeps one primary button, chosen by where the task stands', () => {
  const openWorkbench = fakeButton('', ['btn']);
  const previewRanking = fakeButton('btnPreviewRanking', ['btn']);
  const sendOffers = fakeButton('sendAnnualOffersBtn', ['btn']);
  const deleteRow = fakeButton('dangerBtn', ['btn', 'danger']);
  const offersTask = { key: 'rankAndSendOffers', total: 5 };
  const offerButtons = [openWorkbench, previewRanking, sendOffers, deleteRow];
  runPrimaryRule(offersTask, offerButtons);
  assert.strictEqual(offerButtons.filter((button) => button.isPrimary() && button !== deleteRow).length, 1);
  assert(sendOffers.isPrimary(), 'Unsent offers make "send" the primary button');
  assert(deleteRow.isPrimary(), 'A danger button is left alone');

  sendOffers.disabled = true;
  runPrimaryRule(offersTask, offerButtons);
  assert(openWorkbench.isPrimary() && !sendOffers.isPrimary() && !previewRanking.isPrimary(), 'With nothing to send, the first primary button is used again');

  const outlineAtFirst = fakeButton('btnConfirmRunRanking', ['btn', 'secondary']);
  const filledAtFirst = fakeButton('', ['btn']);
  const rankingButtons = [outlineAtFirst, filledAtFirst];
  runPrimaryRule(offersTask, rankingButtons);
  assert(outlineAtFirst.isPrimary(), 'A preferred button is filled while it can be clicked');
  outlineAtFirst.disabled = true;
  runPrimaryRule(offersTask, rankingButtons);
  outlineAtFirst.disabled = false;
  outlineAtFirst.id = '';
  runPrimaryRule(offersTask, rankingButtons);
  assert(filledAtFirst.isPrimary() && !outlineAtFirst.isPrimary(), 'A button drawn as an outline is not treated later as one that was filled');

  const copyAnnouncement = fakeButton('copyApplyEmailBtn', ['btn', 'secondary']);
  const viewApplications = fakeButton('viewIncomingAppsBtn', ['btn', 'secondary']);
  runPrimaryRule({ key: 'applicationsAndFunding', submittedCount: 0, draftCount: 0 }, [viewApplications, copyAnnouncement]);
  assert(copyAnnouncement.isPrimary() && !viewApplications.isPrimary(), 'Before any application, the announcement is the next step');
  runPrimaryRule({ key: 'applicationsAndFunding', submittedCount: 2, draftCount: 1 }, [viewApplications, copyAnnouncement]);
  assert(viewApplications.isPrimary() && !copyAnnouncement.isPrimary(), 'Once applications arrive, reviewing them is the next step');

  const page = readApp('LaunchPage.html');
  assert(page.includes('      keepOnePrimaryButtonPerTask(taskList, Boolean(d.safeModeActive || d.isDryRunCycle));'), 'The rule runs after the task table is drawn');
  assert((page.match(/refreshPrimaryButtons\(\);/g) || []).length >= 2, 'The rule runs again when the ranking preview opens or closes');
});

// ---------------------------------------------------------------------------------------------
// AS2: who is outstanding, dates, prerequisites and announcement drafts
// ---------------------------------------------------------------------------------------------

test('AS2: dates are written in words, and an age carries its date', () => {
  assert.strictEqual(ls.launchDateWords_('2026-12-18'), '18 December 2026');
  assert.strictEqual(ls.launchDateWords_(new Date('2026-12-05T12:00:00Z')), '5 December 2026');
  assert.strictEqual(ls.launchDateWords_('not a date'), '');
  assert.strictEqual(ls.launchDaysAwayWords_('2026-12-08', '2026-12-08'), 'today');
  assert.strictEqual(ls.launchDaysAwayWords_('2026-12-08', '2026-12-09'), 'tomorrow');
  assert.strictEqual(ls.launchDaysAwayWords_('2026-12-08', '2026-12-18'), 'in 10 days');
  assert.strictEqual(ls.launchDaysAwayWords_('2026-12-08', '2026-12-07'), 'yesterday');
  assert.strictEqual(ls.launchDaysAwayWords_('2026-12-08', '2026-12-01'), '7 days ago');

  const now = Date.parse('2026-12-08T18:00:00Z');
  assert.strictEqual(ls.formatRelativeAge_('2026-12-05T12:00:00Z', now), '3 days ago (5 December 2026)');
  assert.strictEqual(ls.formatRelativeAge_('2026-12-08T12:00:00Z', now), 'today');
  // The age counts calendar days, so it agrees with the date beside it even when less than 24 hours have passed.
  assert.strictEqual(ls.formatRelativeAge_('2026-12-07T23:00:00Z', now), '1 day ago (7 December 2026)');
  assert.strictEqual(ls.formatRelativeAge_('2026-12-05T23:00:00Z', now), '3 days ago (5 December 2026)');
  assert.strictEqual(ls.launchDateIso_('2026-12-18'), '2026-12-18');
  assert.strictEqual(ls.launchDateIso_('nonsense'), '');
  assert.strictEqual(ls.formatRelativeAge_('', now), 'never');

  const pageHelper = pageFunction('formatRelativeAgeClient');
  assert(pageHelper.includes("return diffDays + ' days ago (' + dateWords + ')';"));
});

const OUTSTANDING_DATA = {
  cycle: YEAR,
  courses: TWO_COURSES.concat([{ Course_Code: 'BIO A 201', Title: 'Bio', Lead_Instructors: 'Prof C', Active: true }]),
  facultyRequests: [
    { Cycle_ID: '2026-27', Course_Code: 'ANTH 101', Review_Status: 'CONFIRMED', Instructor_Name: 'Prof A' },
    { Cycle_ID: '2026-27', Course_Code: 'BIO A 201', Review_Status: 'PENDING', Instructor_Name: 'Prof C', Submitted_At: '2026-11-20' }
  ],
  applications: [
    { Cycle_ID: '2026-27', Status: 'DRAFT', First_Name: 'Student', Last_Name: 'Two', Student_Email: 'two@uw.edu', Updated_At: '2026-12-02' },
    { Cycle_ID: '2026-27', Status: 'SUBMITTED', First_Name: 'Student', Last_Name: 'Three', Student_Email: 'three@uw.edu', Funding_Verification_Status: 'NEEDS_REVIEW', Submitted_At: '2026-12-03' },
    { Cycle_ID: '2026-27', Status: 'SUBMITTED', First_Name: 'Student', Last_Name: 'Four', Student_Email: 'four@uw.edu', Funding_Verification_Status: 'GPC_VERIFIED' }
  ],
  assignments: [
    { Cycle_ID: '2026-27', Assignment_ID: 'A-1', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Name: 'Student One', Instructor_Name: 'Prof A', Assignment_Status: 'ACTIVE', Job_Desc_Status: 'TA_REVIEW_PENDING', Last_Email_Sent_At: '2026-09-20' },
    { Cycle_ID: '2026-27', Assignment_ID: 'A-2', Quarter: 'AUT26', Course_Code: 'ARCHY 205', TA_Name: 'Student Five', Instructor_Name: 'Prof B', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'INSTRUCTOR_PENDING' },
    { Cycle_ID: '2026-27', Assignment_ID: 'A-3', Quarter: 'WIN27', Course_Code: 'ANTH 101', TA_Name: 'Student Six', Instructor_Name: 'Prof A', Assignment_Status: 'READY_TO_NOTIFY' },
    { Cycle_ID: '2026-27', Assignment_ID: 'A-4', Quarter: 'WIN27', Course_Code: 'BIO A 201', TA_Name: '', Instructor_Name: 'Prof C', Assignment_Status: 'PROPOSED' },
    { Cycle_ID: '2026-27', Assignment_ID: 'A-5', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Name: 'Student Seven', Instructor_Name: 'Prof C', Assignment_Status: 'COMPLETED', Job_Desc_Status: 'COMPLETED' }
  ],
  midQuarterCheckIns: [
    { Cycle_ID: '2026-27', Assignment_ID: 'A-1', Status: 'INVITED', Invited_At: '2026-10-28' },
    { Cycle_ID: '2026-27', Assignment_ID: 'A-5', Status: 'SUBMITTED', Submitted_At: '2026-10-30' }
  ]
};

test('AS2: the outstanding lists name who is waiting, on what, and since when', () => {
  const lists = ls.buildLaunchOutstanding_(OUTSTANDING_DATA, { canSeeCheckInNames: true });

  assert.deepStrictEqual(lists.facultyReview.rows, [
    { who: 'Prof C', what: 'BIO A 201: request waiting for coordinator review', when: 'sent 20 November 2026' },
    { who: 'No lead instructor listed', what: 'ARCHY 205: not reviewed by an instructor yet', when: '' }
  ]);
  assert.deepStrictEqual(lists.applicationsAndFunding.rows, [
    { who: 'Student Two', what: 'Application started but not submitted', when: 'last saved 2 December 2026' },
    { who: 'Student Three', what: 'Funding letter needs checking', when: 'submitted 3 December 2026' }
  ]);
  assert.deepStrictEqual(lists.quarterlyCourseNotices.rows, [
    { who: 'Student Six', what: 'WIN27 ANTH 101: notice ready to send', when: '', quarter: 'WIN27' },
    { who: 'No TA chosen yet', what: 'WIN27 BIO A 201: still a proposal', when: '', quarter: 'WIN27' }
  ]);
  assert.deepStrictEqual(lists.jobDescriptions.rows, [
    { who: 'Student One', what: 'AUT26 ANTH 101: waiting for the TA to sign', when: 'last email 20 September 2026', quarter: 'AUT26' },
    { who: 'Prof B', what: 'AUT26 ARCHY 205: waiting for the instructor to fill it in', when: '', quarter: 'AUT26' }
  ]);
  assert.deepStrictEqual(lists.midQuarterCheckIn.rows, [
    { who: 'Student One', what: 'AUT26 ANTH 101: invited, no answer yet', when: 'invited 28 October 2026', quarter: 'AUT26' },
    { who: 'Student Five', what: 'AUT26 ARCHY 205: not invited yet', when: '', quarter: 'AUT26' }
  ]);
  assert.strictEqual(lists.midQuarterCheckIn.note, '');
});

test('AS2: the lists agree with the task counts, and a long list is cut at 40 with the rest counted', () => {
  const lists = ls.buildLaunchOutstanding_(OUTSTANDING_DATA, { canSeeCheckInNames: true });
  const metrics = ls.buildLaunchStageMetrics_(OUTSTANDING_DATA);
  const notices = taskByKey(metrics.tasks, 'quarterlyCourseNotices');
  const jobDescriptions = taskByKey(metrics.tasks, 'jobDescriptions');
  const checkIns = taskByKey(metrics.tasks, 'midQuarterCheckIn');
  const faculty = taskByKey(metrics.tasks, 'facultyReview');
  assert.strictEqual(lists.quarterlyCourseNotices.totalCount, notices.pending);
  assert.strictEqual(lists.jobDescriptions.totalCount, jobDescriptions.total - jobDescriptions.done);
  assert.strictEqual(lists.midQuarterCheckIn.totalCount, checkIns.total - checkIns.done);
  assert.strictEqual(lists.facultyReview.totalCount, faculty.total - faculty.done);

  const manyCourses = [];
  for (let i = 1; i <= 45; i++) manyCourses.push({ Course_Code: 'ANTH ' + (100 + i), Lead_Instructors: 'Prof ' + i, Active: true });
  const longList = ls.buildLaunchOutstanding_({ cycle: YEAR, courses: manyCourses }, {}).facultyReview;
  assert.strictEqual(longList.rows.length, 40);
  assert.strictEqual(longList.totalCount, 45);
  assert.strictEqual(longList.moreCount, 5);
});

test('AS2: check-in names are for the coordinator and advisor only; Graduate Review tasks show a count and a link, never names', () => {
  const hidden = ls.buildLaunchOutstanding_(OUTSTANDING_DATA, { canSeeCheckInNames: false }).midQuarterCheckIn;
  assert.deepStrictEqual(hidden.rows, []);
  assert.strictEqual(hidden.totalCount, 2);
  assert.strictEqual(hidden.note, '2 TA(s) have not answered yet. Their names are shown only to the Graduate Program Coordinator and the Graduate Program Advisor.');
  assert(JSON.stringify(hidden).indexOf('Student') === -1, 'No TA name is sent to a person who may not see it');

  const defaultHidden = ls.buildLaunchOutstanding_(OUTSTANDING_DATA).midQuarterCheckIn;
  assert.deepStrictEqual(defaultHidden.rows, [], 'Names are hidden unless the caller says the viewer may see them');

  const attached = ls.attachLaunchOutstanding_([
    { key: 'courseFeedback', done: 3, total: 10, pending: 7 },
    { key: 'annualGradReview', done: 4, total: 9, pending: 2 },
    { key: 'facultyReview', done: 0, total: 2 },
    { key: 'prepareCycle', done: 1, total: 4 }
  ], { facultyReview: { heading: 'x', rows: [], totalCount: 0, moreCount: 0, note: '' } });
  assert.deepStrictEqual(attached[0].outstanding.rows, []);
  assert.strictEqual(attached[0].outstanding.linkKind, 'roster');
  assert.strictEqual(attached[0].outstanding.note, '7 instructor feedback form(s) not submitted yet. The names are on the Roster page of Graduate Review, where its recusal rule applies.');
  assert.deepStrictEqual(attached[1].outstanding.rows, []);
  assert.strictEqual(attached[1].outstanding.linkKind, 'annualReview');
  assert.strictEqual(attached[1].outstanding.note, '5 annual review(s) not complete yet. The names are on the Annual Review page of Graduate Review, where its recusal rule applies.');
  assert.strictEqual(attached[2].outstanding.heading, 'x');
  assert.strictEqual(attached[3].outstanding, null, 'A task without a list has none');

  const service = readApp('LaunchService.gs');
  const wiringStart = service.indexOf('  // Wave AS item 2: who is still outstanding for each task (built from rows already read above).');
  const wiringEnd = service.indexOf('metrics.tasks = attachLaunchOutstanding_(metrics.tasks, outstandingByTask);', wiringStart);
  assert(wiringStart !== -1 && wiringEnd > wiringStart);
  const wiring = service.slice(wiringStart, wiringEnd);
  assert(wiring.includes('canReadMidQuarterResponses_(email, settings)'), 'The viewer decides whether check-in names are sent');
  assert(!wiring.includes('readTabObjects_('), 'The lists use rows the page load has already read');
});

test('AS2: each task says what it needs first, and whether that is ready', () => {
  const lifecycle = lifecycleFor({ cycle: YEAR, courses: TWO_COURSES }, '2026-10-15');
  const withoutPrerequisite = lifecycle.tasks.filter((task) => !task.prerequisite).map((task) => task.cadenceCode);
  assert.deepStrictEqual(withoutPrerequisite, ['A2'], 'Only A2 needs nothing first');
  const nothingToCheck = lifecycle.tasks.filter((task) => task.prerequisiteMet === null).map((task) => task.cadenceCode);
  assert.deepStrictEqual(nothingToCheck, ['A2', 'A7', 'Q4'], 'A2 needs nothing; A7 and Q4 run in Graduate Review, which Launch cannot check');
  lifecycle.tasks.forEach((task) => {
    assert.strictEqual(task.prerequisiteKey, undefined, 'Readiness comes from the real condition, not from a named earlier task');
    if (nothingToCheck.indexOf(task.cadenceCode) === -1) {
      assert.strictEqual(typeof task.prerequisiteMet, 'boolean', task.cadenceCode + ' says whether what it needs is ready');
    }
  });
  const audit = taskByKey(lifecycle.tasks, 'advisorCommitteeAudit');
  assert.strictEqual(audit.prerequisite, 'Needs a continuing student roster to read. A2 syncs the roster from MyGrad.');
  const sentences = lifecycle.tasks.map((task) => task.prerequisite).join('\n');
  assert(!/Needs (A|Q)\d first/.test(sentences), 'No sentence claims an earlier task must be finished, because the tag does not check that');

  const notReady = {};
  lifecycle.tasks.forEach((task) => { notReady[task.cadenceCode] = task.prerequisiteMet; });
  assert.strictEqual(notReady.A5, false, 'A5 waits for the ASE Document to be published');
  assert.strictEqual(notReady.A6, false, 'A6 waits for a submitted application');
  assert.strictEqual(notReady.Q1, false, 'Q1 waits for an assignment');
  assert.strictEqual(notReady.Q2, false, 'Q2 waits for a course notice');

  const published = lifecycleFor({ cycle: Object.assign({}, YEAR, { Published_Version: 'v1.0' }), courses: TWO_COURSES }, '2026-10-15');
  assert.strictEqual(taskByKey(published.tasks, 'applicationsAndFunding').prerequisiteMet, true, 'A5 is ready once the ASE Document is published');
});

test('AS2: a task is "Ready" when what it needs is in place, even if the earlier task is not finished', () => {
  // Autumn notices are out and winter is still a proposal, so Q1 is not finished.
  const lifecycle = lifecycleFor(OUTSTANDING_DATA, '2026-10-27');
  const notices = taskByKey(lifecycle.tasks, 'quarterlyCourseNotices');
  assert(notices.done > 0 && notices.done < notices.total, 'Q1 is part done in this data');
  assert.notStrictEqual(notices.activityState, 'completed');
  assert.strictEqual(taskByKey(lifecycle.tasks, 'jobDescriptions').prerequisiteMet, true, 'Q2 is ready for the TAs already notified');
  assert.strictEqual(taskByKey(lifecycle.tasks, 'midQuarterCheckIn').prerequisiteMet, true, 'Q3 is ready for the TAs already notified');
  assert.strictEqual(taskByKey(lifecycle.tasks, 'evaluationsAndTimesheets').prerequisiteMet, true, 'Q5 is ready for the TAs already notified');
  assert.strictEqual(notices.prerequisiteMet, true, 'Q1 is ready once assignments exist');
  // Open slots counted in A6 are not assignments (seen on the live year: A6 0/36 with no assignments).
  const slotsOnly = lifecycleFor({ cycle: YEAR, courses: TWO_COURSES }, '2026-10-27');
  const slotTasks = slotsOnly.tasks.map((task) => (task.key === 'rankAndSendOffers' ? Object.assign({}, task, { total: 36 }) : task));
  const withSlots = ls.computeTaskLifecycleState_(slotTasks, YEAR, '2026-10-27', [], undefined);
  assert.strictEqual(taskByKey(withSlots.tasks, 'quarterlyCourseNotices').prerequisiteMet, false, 'Q1 is not ready while no assignment exists');
  assert.strictEqual(taskByKey(lifecycle.tasks, 'rankAndSendOffers').prerequisiteMet, true, 'A6 is ready once an application is submitted');

  // A request waiting for the coordinator holds A4 back; a course nobody has reviewed does not.
  assert.strictEqual(taskByKey(lifecycle.tasks, 'forecastCoverage').prerequisiteMet, false, 'A4 waits while a faculty request is unreviewed');
  const noRequests = lifecycleFor({ cycle: YEAR, courses: TWO_COURSES }, '2026-10-27');
  assert.strictEqual(taskByKey(noRequests.tasks, 'forecastCoverage').prerequisiteMet, true);
  assert.strictEqual(taskByKey(noRequests.tasks, 'facultyReview').prerequisiteMet, Boolean(YEAR.Faculty_Review_Due), 'A3 is ready once the faculty dates are set');
});

/** The page functions that draw the new parts of an opened task, run with stand-ins for the page. */
function loadTaskPanelHelpers(quarterFilter) {
  const context = {
    esc: escapeHtml,
    yearName: (yearId) => String(yearId || ''),
    tipAttrs: (text) => ' data-tip="' + escapeHtml(text) + '"',
    renderStatusSpan: (id) => '<span id="' + id + '"></span>',
    SUB_DETAILS_OPEN: {},
    WORKFLOW_QUARTER_FILTER: quarterFilter || 'ALL'
  };
  vm.createContext(context);
  const names = [
    'dateInWords', 'buildTaskPrerequisiteHtml', 'buildTaskOutstandingHtml', 'buildAnnouncementCardHtml',
    'launchSignatureLines', 'buildFacultyReviewToolsHtml', 'buildAsePublishedToolsHtml', 'buildJobDescriptionToolsHtml'
  ];
  vm.runInContext(names.map(pageFunction).join('\n'), context);
  return context;
}

test('AS2: an opened task shows the prerequisite line and the outstanding list, filtered by quarter', () => {
  const helpers = loadTaskPanelHelpers('ALL');
  assert.strictEqual(helpers.buildTaskPrerequisiteHtml({ prerequisite: '' }), '');
  assert.strictEqual(
    helpers.buildTaskPrerequisiteHtml({ prerequisite: 'Needs A2 first: x.', prerequisiteMet: true }),
    '<p class="task-expand-crit"><strong>Before this task:</strong> Needs A2 first: x. <span class="tag ok">Ready</span></p>'
  );
  assert(helpers.buildTaskPrerequisiteHtml({ prerequisite: 'Needs A2 first: x.', prerequisiteMet: false }).includes('<span class="tag">Not ready yet</span>'));
  assert(!helpers.buildTaskPrerequisiteHtml({ prerequisite: 'Runs in Graduate Review.', prerequisiteMet: null }).includes('class="tag'));

  const list = {
    heading: 'Job descriptions not signed',
    rows: [
      { who: 'Student <One>', what: 'AUT26 ANTH 101: waiting', when: 'last email 20 September 2026', quarter: 'AUT26' },
      { who: 'Prof B', what: 'WIN27 ARCHY 205: waiting', when: '', quarter: 'WIN27' }
    ],
    totalCount: 45,
    moreCount: 43,
    note: ''
  };
  const task = { key: 'jobDescriptions', cadence: 'quarterly', outstanding: list };
  const allQuarters = helpers.buildTaskOutstandingHtml(task, {});
  assert(allQuarters.startsWith('<details class="sub-acc task-outstanding" id="outstanding_jobDescriptions"'));
  assert(allQuarters.includes('Who is outstanding: Job descriptions not signed <span class="muted">(45)</span>'));
  assert(allQuarters.includes('<td>Student &lt;One&gt;</td>'), 'Names are escaped');
  assert(allQuarters.includes('and 43 more not shown.'));

  const winterOnly = loadTaskPanelHelpers('WIN27').buildTaskOutstandingHtml(task, {});
  assert(winterOnly.includes('(1 in WIN27)') && winterOnly.includes('Prof B') && !winterOnly.includes('Student'));

  assert.strictEqual(helpers.buildTaskOutstandingHtml({ key: 'prepareCycle', outstanding: null }, {}), '');
  const nothing = helpers.buildTaskOutstandingHtml({ key: 'facultyReview', outstanding: { heading: 'x', rows: [], totalCount: 0, moreCount: 0, note: '' } }, {});
  assert(nothing.includes('nothing is waiting on anyone for this task right now.'));

  const feedback = helpers.buildTaskOutstandingHtml(
    { key: 'courseFeedback', outstanding: { rows: [], note: '7 form(s) not submitted yet.', linkKind: 'roster' } },
    { gradReviewLinks: { rosterUrl: 'https://example.org/roster' } }
  );
  assert(feedback.includes('7 form(s) not submitted yet.') && feedback.includes('href="https://example.org/roster"') && feedback.includes('Open Roster ↗'));
  assert(!feedback.includes('<table'), 'A count and a link, no list of names');
});

test('AS2: A3, A4 and Q2 each have help text and an announcement to copy, kept across refreshes', () => {
  const helpers = loadTaskPanelHelpers('ALL');
  const data = {
    appUrl: 'https://example.org/app',
    gpc: { name: 'Coordinator Name' },
    cycle: { Cycle_ID: '2027-28', Faculty_Review_Due: '2026-12-20', App_Open_Date: '2027-01-05', Published_Version: 'v4.0' }
  };
  const faculty = helpers.buildFacultyReviewToolsHtml(data);
  assert(faculty.includes('id="facultyUpdateDraft"') && faculty.includes('How this task works:'));
  assert(faculty.includes('Subject: Please review your 2027-28 TA course descriptions by 20 December 2026'));
  assert(faculty.includes('https://example.org/app?view=faculty-update'));
  assert(faculty.includes('Coordinator Name'));
  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-launch-action="copy-draft" + delegated listener
  assert(faculty.includes('data-launch-action="copy-draft" data-draft-id="facultyUpdateDraft" data-msg-id="facultyUpdateDraftMsg"'));

  const noDate = helpers.buildFacultyReviewToolsHtml({ appUrl: 'https://example.org/app', cycle: { Cycle_ID: '2027-28' } });
  assert(noDate.includes('[set the faculty review due date under Academic Year Dates in A2]'), 'A missing date is flagged in the draft');

  const published = helpers.buildAsePublishedToolsHtml(data);
  assert(published.includes('id="asePublishedDraft"'));
  assert(published.includes('The 2027-28 Academic Student Employee (ASE) Document (v4.0) is now published:'));
  assert(published.includes('https://example.org/app?view=ase-doc'));
  assert(published.includes('Applications open on 5 January 2027.'));

  const jobDescription = helpers.buildJobDescriptionToolsHtml(data);
  assert(jobDescription.includes('id="jobDescriptionDraft"'));
  assert(jobDescription.includes('Subject: Please complete the TA job description for your course'));

  const page = readApp('LaunchPage.html');
  assert(page.includes("drafts: ['callForAppsDraft', 'advisorAuditEmailDraft', 'facultyUpdateDraft', 'asePublishedDraft', 'jobDescriptionDraft'],"), 'Edits to the drafts survive a refresh');
  assert(page.includes('embeddedToolsHtml = buildFacultyReviewToolsHtml(d);'));
  assert(page.includes('embeddedToolsHtml = buildAsePublishedToolsHtml(d);'));
  assert(page.includes('embeddedToolsHtml = buildJobDescriptionToolsHtml(d);'));
  assert(page.includes('embeddedToolsHtml = buildTaskOutstandingHtml(t, d) + embeddedToolsHtml;'));
  assert(page.includes('const cmLineHtml = cmStatusHtml + buildTaskPrerequisiteHtml(t);'));
});

console.log('');
if (failed > 0) {
  console.error(failed + ' WAVE AS TEST(S) FAILED, ' + passed + ' passed.');
  process.exit(1);
}
console.log('ALL ' + passed + ' WAVE AS TESTS PASSED.');
