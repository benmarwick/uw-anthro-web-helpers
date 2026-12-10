/**
 * Wave AP (Part 2) Verification Suite: reachability, confirmations and links.
 *
 *   - AP1:  links to other pages open in the top window, not inside the Apps Script frame
 *   - AP7:  the Advising To-Dos page lives only in the Graduate Review app
 *   - AP9:  the funding verification queue and the go-live tools are reachable in the Routine view
 *   - AP16: every "Publish" button lists open faculty updates and forecast gaps and needs "Publish anyway"
 *
 * Run: node ta-allocation-workflow/app/tests/wave_ap2.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');
const cfg = require(path.join(appDir, 'Config.gs'));
const versioning = require(path.join(appDir, 'Versioning.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === 'function') {
      throw new Error('Use testAsync for async tests');
    }
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

const asyncTests = [];
function testAsync(name, fn) {
  asyncTests.push({ name: name, fn: fn });
}

function readApp(fileName) {
  return fs.readFileSync(path.join(appDir, fileName), 'utf8');
}

/** The inline <script> of a page, with Apps Script template tags blanked. */
function pageScript(fileName) {
  const html = readApp(fileName);
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    scripts.push(m[1]
      .replace(/<\?!=\s*[\s\S]*?\?>/g, '""')
      .replace(/<\?=\s*[\s\S]*?\?>/g, '""')
      .replace(/<\?[\s\S]*?\?>/g, ''));
  }
  return scripts.join('\n');
}

/** The source of one top-level page function, ending at the first closing brace at four-space indent. */
function extractFunction(script, openingLine) {
  const start = script.indexOf(openingLine);
  assert(start !== -1, 'Function not found: ' + openingLine);
  const end = script.indexOf('\n    }\n', start);
  assert(end !== -1, 'End of function not found: ' + openingLine);
  return script.slice(start, end + '\n    }\n'.length);
}

/** WebApp.gs loaded into a vm context, so its shared page script can be generated. */
function loadWebApp() {
  const ctx = { console: console, CONFIG: cfg.CONFIG };
  vm.createContext(ctx);
  vm.runInContext(readApp('WebApp.gs'), ctx);
  return ctx;
}

console.log('Running Wave AP (Part 2) Verification Suite...\n');

// ---------------------------------------------------------------------------
// AP16: what is still open before publishing
// ---------------------------------------------------------------------------
const SAMPLE_REQUESTS = [
  { Cycle_ID: '2027-28', Course_Code: 'ANTH 101', Instructor_Name: 'Prof One', Review_Status: 'PENDING', Submitted_At: '2027-02-01' },
  { Cycle_ID: '2027-28', Course_Code: 'ANTH 202', Instructor_Email: 'two@uw.edu', Review_Status: ' pending ', Submitted_At: '2027-02-02' },
  { Cycle_ID: '2027-28', Course_Code: 'ANTH 303', Instructor_Name: 'Prof Three', Review_Status: 'APPROVED' },
  { Cycle_ID: '2026-27', Course_Code: 'ANTH 404', Instructor_Name: 'Prof Four', Review_Status: 'PENDING' },
  { Cycle_ID: '', Course_Code: 'ARCHY 205', Instructor_Name: 'Prof Five', Review_Status: 'PENDING' }
];
const SAMPLE_COVERAGE = {
  missingCourses: [{ course: 'BIO A 201', quarter: 'AU', tasNeeded: 2 }],
  missingCriteria: [{ course: 'ARCHY 105', quarter: 'WI', tasNeeded: 1 }]
};

test('AP16: readiness lists only this year\'s pending faculty updates and the forecast gaps', () => {
  const readiness = versioning.buildAsePublishReadiness_('2027-28', SAMPLE_REQUESTS, SAMPLE_COVERAGE);
  assert.strictEqual(readiness.ready, false);
  assert.deepStrictEqual(readiness.pendingRequests.map(r => r.courseCode), ['ANTH 101', 'ANTH 202', 'ARCHY 205'],
    'Approved requests and other years are left out; a request with no year counts for the year being published');
  assert.strictEqual(readiness.pendingRequests[0].requestedBy, 'Prof One');
  assert.strictEqual(readiness.pendingRequests[1].requestedBy, 'two@uw.edu', 'The email is used when there is no name');
  assert.deepStrictEqual(readiness.missingCourses, ['BIO A 201']);
  assert.deepStrictEqual(readiness.missingCriteria, ['ARCHY 105']);

  const clean = versioning.buildAsePublishReadiness_('2027-28', [SAMPLE_REQUESTS[2]], { missingCourses: [], missingCriteria: [] });
  assert.strictEqual(clean.ready, true);
  assert.strictEqual(versioning.buildAsePublishReadiness_('2027-28', null, null).ready, true);
});

test('AP16: getAsePublishReadiness is admin-only and checks the forecast for the year being published', () => {
  let adminChecked = 0;
  let forecastCycleSeen = null;
  const ctx = {
    console: console,
    CONFIG: cfg.CONFIG,
    assertAdmin_: () => { adminChecked++; return 'coordinator@uw.edu'; },
    getSettings_: () => ({ ACTIVE_CYCLE_ID: '2026-27' }),
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.FACULTY_REQUESTS) return SAMPLE_REQUESTS;
      if (tab === cfg.CONFIG.TABS.CYCLES) return [{ Cycle_ID: '2026-27' }, { Cycle_ID: '2027-28', Quarter_AU: 'AUT27' }];
      return [];
    },
    readLiveForecastRows_: () => [{ Quarter: 'AU', Year: '2027' }, { Quarter: 'AU', Year: '2026' }],
    filterForecastRowsForCycle_: (rows, cycle) => { forecastCycleSeen = cycle; return rows.slice(0, 1); },
    checkForecastCoverage_: (courses, mapRows, forecastRows) => {
      assert.strictEqual(forecastRows.length, 1, 'Only this year\'s forecast rows are checked');
      return SAMPLE_COVERAGE;
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Versioning.gs'), ctx);

  const forViewedYear = ctx.getAsePublishReadiness('2027-28');
  assert.strictEqual(adminChecked, 1);
  assert.strictEqual(forViewedYear.cycleId, '2027-28');
  assert.strictEqual(forecastCycleSeen.Quarter_AU, 'AUT27', 'The full row of the published year is used to pick forecast rows');
  assert.strictEqual(forViewedYear.pendingRequests.length, 3);

  const forActiveYear = ctx.getAsePublishReadiness(null);
  assert.strictEqual(forActiveYear.cycleId, '2026-27', 'With no year given, the active year is checked, as publishing does');
  assert.strictEqual(forActiveYear.pendingRequests.map(r => r.courseCode).join(','), 'ANTH 404,ARCHY 205');

  ctx.assertAdmin_ = () => { throw new Error('Not authorized'); };
  assert.throws(() => ctx.getAsePublishReadiness('2027-28'), /Not authorized/);
});

test('AP16: the warning text lists each open item, caps long lists, and is empty when nothing is open', () => {
  const web = loadWebApp();
  assert.strictEqual(web.uwAsePublishWarningText_({ pendingRequests: [], missingCourses: [], missingCriteria: [] }), '');
  assert.strictEqual(web.uwAsePublishWarningText_(null), '');

  const text = web.uwAsePublishWarningText_(versioning.buildAsePublishReadiness_('2027-28', SAMPLE_REQUESTS, SAMPLE_COVERAGE));
  assert(text.includes('3 faculty course updates are still waiting for your review:'), text);
  assert(text.includes('• ANTH 101 (from Prof One)'));
  assert(text.includes('Forecast courses that need TAs but are not in Part II:\n• BIO A 201'));
  assert(text.includes('no eligibility criterion marked "satisfies":\n• ARCHY 105'));
  assert(text.includes('You can publish a new version later.'));

  const one = web.uwAsePublishWarningText_({ pendingRequests: [{ courseCode: 'ANTH 101' }] });
  assert(one.startsWith('1 faculty course update is still waiting for your review:\n• ANTH 101\n'), one);

  const many = [];
  for (let i = 1; i <= 11; i++) many.push('ANTH ' + (100 + i));
  const capped = web.uwAsePublishWarningText_({ missingCourses: many });
  assert(capped.includes('• ANTH 108') && !capped.includes('• ANTH 109'), 'Only the first eight are listed');
  assert(capped.includes('• and 3 more'));
});

/** The publish-check part of the generated shared page script, run with a fake browser. */
function makePublishCheckContext(serverBehaviour) {
  const web = loadWebApp();
  const sharedScript = web.getTaUiCommonScript_();
  const start = sharedScript.indexOf('window.uwAsePublishWarningText=');
  const end = sharedScript.indexOf('window.uwHumanStatus=');
  assert(start !== -1 && end > start, 'The publish check must be part of the shared page script');
  const dialogs = [];
  const toasts = [];
  const serverCalls = [];
  const browser = {
    window: {
      uwConfirm: (opts) => { dialogs.push(opts); return Promise.resolve(serverBehaviour.dialogAnswer); },
      uwToast: (msg, opts) => { toasts.push({ msg, opts }); }
    },
    google: {
      script: {
        get run() {
          const handlers = {};
          const chain = {
            withSuccessHandler: (fn) => { handlers.success = fn; return chain; },
            withFailureHandler: (fn) => { handlers.failure = fn; return chain; },
            getAsePublishReadiness: (cycleId) => {
              serverCalls.push(cycleId);
              if (serverBehaviour.error) handlers.failure(new Error(serverBehaviour.error));
              else handlers.success(serverBehaviour.readiness);
            }
          };
          return chain;
        }
      }
    }
  };
  vm.createContext(browser);
  vm.runInContext(sharedScript.slice(start, end), browser);
  return { browser, dialogs, toasts, serverCalls };
}

testAsync('AP16: the shared check publishes straight away when nothing is open, and otherwise needs "Publish anyway"', async () => {
  const clean = makePublishCheckContext({ readiness: { pendingRequests: [], missingCourses: [], missingCriteria: [] } });
  assert.strictEqual(await clean.browser.window.uwConfirmAsePublish('2027-28'), true);
  assert.strictEqual(clean.dialogs.length, 0, 'No extra dialog when nothing is open');
  assert.strictEqual(clean.serverCalls[0], '2027-28');

  const openReadiness = versioning.buildAsePublishReadiness_('2027-28', SAMPLE_REQUESTS, SAMPLE_COVERAGE);
  const goBack = makePublishCheckContext({ readiness: openReadiness, dialogAnswer: false });
  assert.strictEqual(await goBack.browser.window.uwConfirmAsePublish('2027-28'), false, 'Cancel or Escape stops the publish');
  assert.strictEqual(goBack.dialogs[0].okText, 'Publish anyway');
  assert(goBack.dialogs[0].message.includes('ANTH 101') && goBack.dialogs[0].message.includes('BIO A 201'));

  const anyway = makePublishCheckContext({ readiness: openReadiness, dialogAnswer: true });
  assert.strictEqual(await anyway.browser.window.uwConfirmAsePublish(''), true);
  assert.strictEqual(anyway.serverCalls[0], null, 'No year means the active year');

  const broken = makePublishCheckContext({ error: 'Forecast sheet unavailable' });
  assert.strictEqual(await broken.browser.window.uwConfirmAsePublish('2027-28'), false, 'If the check fails, nothing is published');
  assert.strictEqual(broken.toasts[0].opts.type, 'bad');
  assert(/Nothing was published/.test(broken.toasts[0].msg) && broken.toasts[0].msg.includes('Forecast sheet unavailable'));
});

testAsync('AP16: the Launch publish button runs the check first and stops when it says no', async () => {
  const script = pageScript('LaunchPage.html');
  function makeLaunchContext(checkAnswer, confirmAnswer) {
    const calls = { check: [], confirm: 0, publish: [] };
    const chain = {
      withSuccessHandler: () => chain,
      withFailureHandler: () => chain,
      publishAseDocumentSnapshot: (cycleId, note) => { calls.publish.push({ cycleId, note }); }
    };
    const ctx = {
      DASH: { cycle: { Cycle_ID: '2027-28' } },
      document: { body: { getAttribute: () => '' }, getElementById: () => ({}) },
      yearName: (yearId) => String(yearId || ''),
      uwConfirmAsePublish: (cycleId) => { calls.check.push(cycleId); return Promise.resolve(checkAnswer); },
      uwConfirm: () => { calls.confirm++; return Promise.resolve(confirmAnswer); },
      uwToast: () => {},
      setMsg: () => {},
      setBtnBusy: () => {},
      google: { script: { run: chain } }
    };
    vm.createContext(ctx);
    vm.runInContext(extractFunction(script, '    async function publishAseFromLaunch() {'), ctx);
    return { ctx, calls };
  }

  const stopped = makeLaunchContext(false, true);
  await stopped.ctx.publishAseFromLaunch();
  assert.deepStrictEqual(stopped.calls.check, ['2027-28']);
  assert.strictEqual(stopped.calls.confirm, 0, 'The ordinary confirmation is not reached');
  assert.strictEqual(stopped.calls.publish.length, 0, 'Nothing is published');

  const cancelled = makeLaunchContext(true, false);
  await cancelled.ctx.publishAseFromLaunch();
  assert.strictEqual(cancelled.calls.publish.length, 0);

  const published = makeLaunchContext(true, true);
  await published.ctx.publishAseFromLaunch();
  assert.strictEqual(published.calls.publish.length, 1);
  assert.strictEqual(published.calls.publish[0].cycleId, '2027-28');
});

test('AP16: the ASE Document Editor and the ASE Document page run the same check before publishing', () => {
  const editor = readApp('CurationPage.html');
  const editorCheckAt = editor.indexOf('const mayPublish = await uwConfirmAsePublish(VIEWED_CYCLE_ID);');
  const editorPublishAt = editor.indexOf('.publishAseDocumentSnapshot(VIEWED_CYCLE_ID || null, note);');
  assert(editorCheckAt !== -1 && editorPublishAt > editorCheckAt, 'The editor checks, then publishes');
  assert(editor.slice(editorCheckAt, editorPublishAt).includes('if (!mayPublish) return;'));
  assert(!editor.includes('.publishAseDocumentSnapshot(null, note)'),
    'The editor publishes the year it is showing, which is the year named in its dialog');

  const docPage = readApp('AseDocPage.html');
  const docCheckAt = docPage.indexOf('return uwConfirmAsePublish(targetCycleId).then(mayPublish => (mayPublish ? note : null));');
  const docPublishAt = docPage.indexOf('.publishAseDocumentSnapshot(targetCycleId, note);');
  assert(docCheckAt !== -1 && docPublishAt > docCheckAt, 'The ASE Document page checks, then publishes with explicit targetCycleId');
  assert(docPage.slice(docCheckAt, docPublishAt).includes('if (note === null) return;'));
});

test('AP16: the editor\'s "Open Launch (A5)" link opens the applications task through Launch\'s section handler', () => {
  const editor = readApp('CurationPage.html');
  assert(!editor.includes('#task_openApplications'), 'The old anchor matched nothing on Launch');
  assert(editor.includes("'&section=applicationsAndFunding'"));
  assert(readApp('LaunchService.gs').includes("key: 'applicationsAndFunding'"), 'That task key exists on Launch');
  assert(readApp('WebApp.gs').includes("tpl.initialSection = String(params.section || '').trim();"), 'The section reaches the page');
  assert(readApp('LaunchPage.html').includes('data-section="<?= initialSection ?>"'));

  const script = pageScript('LaunchPage.html');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(extractFunction(script, '    function taskKeyForSection(section, tasks) {'), ctx);
  const tasks = [{ key: 'prepareCycle' }, { key: 'applicationsAndFunding' }];
  assert.strictEqual(ctx.taskKeyForSection('applicationsAndFunding', tasks), 'applicationsAndFunding');
  assert.strictEqual(ctx.taskKeyForSection(' APPLICATIONSANDFUNDING ', tasks), 'applicationsAndFunding', 'Letter case does not matter');
  assert.strictEqual(ctx.taskKeyForSection('task_openApplications', tasks), '');
  assert.strictEqual(ctx.taskKeyForSection('', tasks), '');
  assert.strictEqual(ctx.taskKeyForSection('prepareCycle', null), '');

  assert(script.includes("const sectionTaskKey = taskKeyForSection(document.body.getAttribute('data-section'), d.metrics.tasks);"));
  assert(script.includes('if (sectionTaskKey) openTaskPanel(sectionTaskKey);'));
});

// ---------------------------------------------------------------------------
// AP1: links open in the top window
// ---------------------------------------------------------------------------
test('AP1: links from the ASE editor and Self-Test to Launch, and links in toasts, open in the top window', () => {
  const editor = readApp('CurationPage.html');
  assert(editor.includes('<a target="_top" href="<?= appBaseUrl ?>?view=launch&cycle=<?= encodeURIComponent(cycleId) ?>"'));
  assert(editor.includes('\'<a class="btn" target="_top" href="\' + esc(launchA5Url) + \'"'));
  assert(readApp('SelfTestPage.html').includes('<a class="back-lnk" target="_top" href='));

  const sharedScript = loadWebApp().getTaUiCommonScript_();
  assert(sharedScript.includes('if(a.newTab){node.target="_blank";node.rel="noopener";}else{node.target="_top";}'),
    'A toast link that is not a new tab must leave the Apps Script frame');

  // The shared script is assembled from strings and one copied function, so check the result is valid JavaScript.
  const inner = sharedScript.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new vm.Script(inner, { filename: 'shared-page-script' }));
});

// ---------------------------------------------------------------------------
// AP9: routine reach for the funding queue and go-live tools
// ---------------------------------------------------------------------------
test('AP9: the funding verification queue shows in Routine; only the legacy import inside it stays Advanced', () => {
  const html = readApp('LaunchPage.html');
  assert(html.includes('\'<div class="task-tool-card" id="subLegacy">\''), 'The card itself is no longer Advanced-only');
  assert(!html.includes('task-tool-card uw-adv-only" id="subLegacy"'));
  assert(html.includes('class="btn secondary uw-adv-only" id="runLegacyImportBtn"'), 'The OCR import stays an Advanced tool');
  assert(html.includes('class="btn secondary" id="loadLedgerQueueBtn"'), 'The queue button shows in Routine');
  assert(html.includes('\'<div id="ledgerQueueBox">\''));
  // The deep link and the A5 button still open this card.
  assert(html.includes("openTaskPanel('prepareCycle', 'subLegacy');"));
});

test('AP9: the go-live tools show in Routine while Safe Mode or a dry-run year is on', () => {
  const script = pageScript('LaunchPage.html');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(extractFunction(script, '    function goLiveBarClass(d) {'), ctx);
  assert.strictEqual(ctx.goLiveBarClass({ safeModeActive: true }), 'go-live-bar');
  assert.strictEqual(ctx.goLiveBarClass({ isDryRunCycle: true }), 'go-live-bar');
  assert.strictEqual(ctx.goLiveBarClass({ safeModeActive: false, isDryRunCycle: false }), 'go-live-bar uw-adv-only');
  assert.strictEqual(ctx.goLiveBarClass(null), 'go-live-bar uw-adv-only');
  assert(script.includes("'<div class=\"' + goLiveBarClass(d) + '\" style="), 'The bar uses the rule');
});

// ---------------------------------------------------------------------------
// AP7: the Advising To-Dos page lives only in the Graduate Review app
// ---------------------------------------------------------------------------
const gradReviewAppDir = path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app');

test('AP7: the TA Allocation copy of the page and its route are gone', () => {
  assert.strictEqual(fs.existsSync(path.join(appDir, 'GpaTodosPage.html')), false, 'The TA Allocation page file is retired');
  assert(fs.existsSync(path.join(gradReviewAppDir, 'GpaTodosPage.html')), 'The Graduate Review page file remains');
  const webApp = readApp('WebApp.gs');
  const routeStart = webApp.indexOf('const routeMap = {');
  const routeEnd = webApp.indexOf('};', routeStart);
  const routeBlock = webApp.slice(routeStart, routeEnd);
  assert(routeStart !== -1 && routeEnd !== -1, 'Route map found');
  assert(!routeBlock.includes('gpa-todos'), 'The route map has no to-do page entry');
  assert(!webApp.includes("'GpaTodosPage'"), 'No template named GpaTodosPage is served from TA Allocation');
});

test('AP7: an old TA Allocation link shows a notice with a top-window button to the Graduate Review page', () => {
  const ctx = loadWebApp();
  const made = {};
  ctx.HtmlService = {
    createHtmlOutput: (html) => {
      made.html = html;
      const out = {
        setTitle: (title) => { made.title = title; return out; },
        setXFrameOptionsMode: () => out
      };
      return out;
    }
  };
  ctx.renderAdvisingTodosMovedHtml_('https://example.test/exec?view=gpa-todos&x="1"');
  assert(made.html.includes('Advising To-Dos has moved'), 'The notice says the page has moved');
  assert(made.html.includes('Your notes and to-do items are unchanged'), 'The notice says nothing was lost');
  assert(made.html.includes('<a class="btn" id="movedLink" target="_top" href="https://example.test/exec?view=gpa-todos&amp;x=&quot;1&quot;">Open Advising To-Dos</a>'),
    'The button opens the Graduate Review page in the top window, with the address escaped');
  assert(made.title.includes('Advising To-Dos has moved'), 'The tab title says so too');

  const webApp = readApp('WebApp.gs');
  const forwardStart = webApp.indexOf("if (view === 'gpa-todos') {");
  const forwardBlock = webApp.slice(forwardStart, forwardStart + 320);
  assert(forwardStart !== -1, 'The router handles the old link');
  assert(forwardBlock.includes('settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL'), 'The target is the Graduate Review address');
  assert(forwardBlock.includes("renderAdvisingTodosMovedHtml_(gradReviewBase + '?view=gpa-todos')"), 'The router returns the notice');
});

test('AP7: every to-do link is built from the correctly spelled Graduate Review setting', () => {
  const sourceFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs') || f.endsWith('.html'));
  sourceFiles.forEach((fileName) => {
    assert(!readApp(fileName).includes('GRAD_REVIEW_WEBAPP_URL'), fileName + ' must not use the misspelled setting name');
  });
  assert(String(cfg.CONFIG.GRAD_REVIEW_WEB_APP_URL || '').indexOf('https://') === 0, 'The setting has a default address');

  const launchService = readApp('LaunchService.gs');
  const wantedLink = "(settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL) + '?view=gpa-todos'";
  assert.strictEqual(launchService.split(wantedLink).length - 1, 2, 'Both Launch to-do links go to the Graduate Review app');
  assert(!launchService.includes("appUrl + '?view=gpa-todos'"), 'Launch no longer links to a TA Allocation to-do page');

  const wantedBase = 'settings.GRAD_REVIEW_WEB_APP_URL) || (typeof CONFIG !== \'undefined\' && CONFIG.GRAD_REVIEW_WEB_APP_URL)';
  assert(readApp('StudentProgressService.gs').includes(wantedBase), 'The student directory link uses the setting');
  assert(readApp('EvaluationBridge.gs').includes(wantedBase), 'The student profile link uses the setting');
});

test('AP7: the surviving Graduate Review page keeps the overdue-row highlight and its own access gate', () => {
  const page = fs.readFileSync(path.join(gradReviewAppDir, 'GpaTodosPage.html'), 'utf8');
  assert(page.includes('tr.todo-overdue td:first-child'), 'Overdue rows have a marked first cell');
  assert(page.includes("'<tr' + (isOverdue ? ' class=\"todo-overdue\"' : '') + '>'"), 'Overdue rows carry the class');
  const gradReviewWebApp = fs.readFileSync(path.join(gradReviewAppDir, 'WebApp.gs'), 'utf8');
  const gateStart = gradReviewWebApp.indexOf("if (view === 'gpa-todos') {");
  const gateBlock = gradReviewWebApp.slice(gateStart, gateStart + 400);
  assert(gateStart !== -1 && gateBlock.includes('!isAdmin_(eUser) && !isGpc_(eUser)'), 'Graduate Review checks who may open the page');
});

// ---------------------------------------------------------------------------
(async function runAsyncTests() {
  for (const t of asyncTests) {
    try {
      await t.fn();
      console.log('  PASS: ' + t.name);
      passed++;
    } catch (err) {
      console.error('  FAIL: ' + t.name);
      console.error('       ', err && err.stack ? err.stack : err);
      failed++;
    }
  }
  console.log('');
  if (failed > 0) {
    console.error(failed + ' WAVE AP PART 2 TEST(S) FAILED, ' + passed + ' passed.');
    process.exit(1);
  }
  console.log('ALL ' + passed + ' WAVE AP PART 2 TESTS PASSED.');
})();
