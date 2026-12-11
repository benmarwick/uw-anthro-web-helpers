/**
 * Wave BG Part 1 Verification Suite:
 *   - Plain-English clarity pass on MyAnthGrad (LaunchPage.html + LaunchService.gs)
 *   - Obvious, state-aware "Next step:" callout banner at the top of all 12 task unfolds (A1–A7, Q1–Q5)
 *
 * Run: node grad-students/ta-allocation-workflow/app/tests/wave_bg1.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');
const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
const launchSvc = require(path.join(appDir, 'LaunchService.gs'));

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

function extractFunction(src, signature) {
  const idx = src.indexOf(signature);
  assert(idx !== -1, 'Function not found: ' + signature);
  const indent = src.slice(src.lastIndexOf('\n', idx) + 1, idx);
  const endMarker = '\n' + indent + '}\n';
  const endIdx = src.indexOf(endMarker, idx);
  assert(endIdx !== -1, 'End of function not found: ' + signature);
  return src.slice(idx, endIdx + endMarker.length);
}

function loadNextStepHelper() {
  const fnCode = extractFunction(launchHtml, 'function buildTaskNextStepHtml(t, d) {');
  const ctx = {
    esc: (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  };
  vm.createContext(ctx);
  vm.runInContext(fnCode, ctx);
  return ctx.buildTaskNextStepHtml;
}

const ALL_12_KEYS = [
  'advisorCommitteeAudit',
  'prepareCycle',
  'facultyReview',
  'forecastCoverage',
  'applicationsAndFunding',
  'rankAndSendOffers',
  'annualGradReview',
  'quarterlyCourseNotices',
  'jobDescriptions',
  'midQuarterCheckIn',
  'courseFeedback',
  'evaluationsAndTimesheets'
];

console.log('Wave BG1: MyAnthGrad plain-English clarity & Next step banners');

test('BG1-1: buildTaskNextStepHtml handles all 12 tasks (incomplete, complete, moved_on) with plain English and no jargon', () => {
  const buildTaskNextStepHtml = loadNextStepHelper();
  const baseDash = {
    cycle: { Cycle_ID: '2027-28', Published_Version: 'v2.1' },
    safeModeActive: false,
    isDryRunCycle: false,
    annualOffers: { hasAnnualRows: true, totalStudents: 4, acceptedCount: 2, sentCount: 1, notSentCount: 1, declinedCount: 0 }
  };

  ALL_12_KEYS.forEach((key) => {
    const openHtml = buildTaskNextStepHtml({
      key,
      done: 2,
      total: 4,
      pending: 2,
      activityState: 'in_progress',
      breakdown: {
        flaggedCount: 2,
        hasCycleDates: true,
        rosterActiveCount: 30,
        mygradIdCount: 0,
        ledgerTotal: 10,
        openEligibilityCourses: 1,
        submitted: 5,
        fundingFlaggedApps: 1,
        uncoveredFunded: 0,
        escalated: 0,
        programPending: 2,
        unsent: 2,
        awaitingInstructor: 1,
        awaitingTa: 1,
        notSentCount: 1,
        commentsTotal: 10,
        commentsReleased: 4,
        evalNotStarted: 2
      }
    }, baseDash);
    assert(openHtml.includes('class="task-next-banner"'), key + ' open state must render .task-next-banner');
    assert(openHtml.includes('Next step:'), key + ' open state must include Next step: label');
    assert(openHtml.includes('id="taskNextStep_' + key + '"'), key + ' must set stable id');
    assert(!/\bcycles?\b/i.test(openHtml), key + ' open banner must not say cycle: ' + openHtml);
    assert(!/dry[- ]?run/i.test(openHtml), key + ' open banner must not say dry run: ' + openHtml);
    assert(!/\btitle="/i.test(openHtml), key + ' open banner must not use native title=');

    const doneHtml = buildTaskNextStepHtml({
      key,
      done: 4,
      total: 4,
      pending: 0,
      activityState: 'completed',
      completed: true
    }, baseDash);
    assert(doneHtml.includes('task-next-banner is-done'), key + ' completed state must render .is-done');
    assert(doneHtml.includes('All done:'), key + ' completed state must include All done: label');

    const movedHtml = buildTaskNextStepHtml({
      key,
      done: 1,
      total: 4,
      activityState: 'moved_on',
      checkmarkStatus: { earned: false, reason: 'Later tasks have started.' }
    }, baseDash);
    assert(movedHtml.includes('task-next-banner is-moved'), key + ' moved_on state must render .is-moved');
    assert(movedHtml.includes('Moved on:'), key + ' moved_on state must include Moved on: label');
  });
});

test('BG1-2: buildTaskNextStepHtml falls back cleanly on sparse fixture tasks (no 0 students need bug)', () => {
  const buildTaskNextStepHtml = loadNextStepHelper();
  const a1 = buildTaskNextStepHtml({
    key: 'advisorCommitteeAudit',
    done: 36,
    total: 38,
    activityState: 'in_progress'
  }, {});
  assert(a1.includes('2 students need'), 'A1 sparse fixture must compute 2 remaining: ' + a1);

  const q2 = buildTaskNextStepHtml({
    key: 'jobDescriptions',
    done: 2,
    total: 3,
    activityState: 'in_progress'
  }, {});
  assert(q2.includes('1 Job Description is waiting for TA signatures'), 'Q2 sparse fixture must compute 1 remaining: ' + q2);

  const q5Safe = buildTaskNextStepHtml({
    key: 'evaluationsAndTimesheets',
    done: 0,
    total: 4,
    activityState: 'in_progress'
  }, { safeModeActive: true });
  assert(q5Safe.includes('Safe Mode is on') && q5Safe.includes('Safe-Mode Sandbox'), 'Q5 Safe Mode must direct to sandbox: ' + q5Safe);
});

test('BG1-3: buildTaskExpandedHtml puts nextStepHtml first in every panel and tucks checkmark rules into collapsible details', () => {
  const fnCode = extractFunction(launchHtml, 'function buildTaskExpandedHtml(t, d) {');
  assert(fnCode.includes("typeof buildTaskNextStepHtml === 'function' ? buildTaskNextStepHtml(t, d) : ''"),
    'buildTaskExpandedHtml must guard buildTaskNextStepHtml for standalone VM tests');
  assert(fnCode.includes("'<div class=\"task-expand-panel\">' +\n          nextStepHtml +") ||
         fnCode.includes("'<div class=\"task-expand-panel\">' +\n        nextStepHtml +"),
    'nextStepHtml must be rendered as the first element inside .task-expand-panel');
  assert(fnCode.includes('class="task-rules-details"'), 'Completion criterion & Checkmark status should sit inside .task-rules-details');
  assert(fnCode.includes('How this step is marked done (✓)'), 'Details summary should use plain English');
  assert(fnCode.includes('Completion criterion:') && fnCode.includes('Checkmark status:'),
    'Must preserve Completion criterion: and Checkmark status: labels');
});

test('BG1-4: LaunchPage headings, table helper copy, and LaunchService task descriptions are concise plain English', () => {
  assert(launchHtml.includes('>Task (Click to Open)<'), 'Task Table header should say Task (Click to Open)');
  assert(launchHtml.includes('Direct links to every page and spreadsheet.'), 'Pinned Links subtitle should use plain English');
  assert(launchHtml.includes('Click any row above (▸) to see the next step, tools, and progress chart.'),
    'Task Table footer should point users to the next step');

  const metrics = launchSvc.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' },
    courses: [],
    applications: [],
    assignments: [],
    fundingLedger: [],
    facultyRequests: [],
    cycleSnapshots: [],
    gradStudents: []
  });
  assert.strictEqual(metrics.tasks.length, 12);
  metrics.tasks.forEach((tk) => {
    assert(tk.description && tk.description.length <= 220,
      tk.key + ' description should stay concise (<=220 chars, got ' + (tk.description || '').length + ')');
    assert(!/\bcycles?\b/i.test(tk.description), tk.key + ' description must not say cycle: ' + tk.description);
    assert(!/dry[- ]?run/i.test(tk.description), tk.key + ' description must not say dry run: ' + tk.description);
  });
});

console.log('\nWave BG1 results: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
