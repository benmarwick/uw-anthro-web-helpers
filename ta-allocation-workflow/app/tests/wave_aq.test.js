/**
 * Wave AQ Verification Suite: one top banner and shell.
 *
 *   - AQ1: one banner on every admin page: three labelled link groups, the Advanced switch, one account chip
 *   - AQ2: a status strip under the banner: quarter and week, academic year with Live or Safe Mode, nearest deadline
 *   - AQ3: what the banner replaces is gone
 *   - AQ9: a staff-only readout of where Launch and Workbench spend their load time (second "Signed in as", the Advanced band, headings that are not the page name)
 *   - AQ5: the banner code and the status labels are identical in TA Allocation and Graduate Review
 *   - AQ4: links a person cannot use are hidden; one "not available to your role" page
 *   - AQ6: the Advanced choice is remembered per person and follows them to the other app
 *   - AQ7: the bare app address sends staff to Launch; participant pages give staff a way back
 *   - AQ8: the banner starts at the same place on every page
 *
 * Run: node ta-allocation-workflow/app/tests/wave_aq.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');
const gradReviewAppDir = path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app');
const cfg = require(path.join(appDir, 'Config.gs'));
const launchService = require(path.join(appDir, 'LaunchService.gs'));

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

function readLf(filePath) {
  return fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
}
function readApp(fileName) {
  return readLf(path.join(appDir, fileName));
}
function readGradReview(fileName) {
  return readLf(path.join(gradReviewAppDir, fileName));
}

const BLOCK_START = '/* === UW SHARED SHELL: START ===';
const BLOCK_END = '/* === UW SHARED SHELL: END === */';

/** The shared shell block of one app's WebApp.gs. */
function sharedBlock(source) {
  const start = source.indexOf(BLOCK_START);
  const end = source.indexOf(BLOCK_END);
  assert(start !== -1 && end > start, 'Shared shell block not found');
  return source.slice(start, end + BLOCK_END.length);
}

/** The shared shell functions, loaded on their own. */
function loadShell() {
  const ctx = { console: console };
  vm.createContext(ctx);
  vm.runInContext(sharedBlock(readApp('WebApp.gs')), ctx);
  return ctx;
}

/** A stand-in for the script's property store. */
function fakePropertyStore(initial) {
  const values = Object.assign({}, initial || {});
  return {
    values: values,
    getProperty: key => (Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null),
    setProperty: (key, value) => { values[key] = String(value); },
    deleteProperty: (key) => { delete values[key]; }
  };
}

/**
 * TA Allocation's WebApp.gs with its settings, viewer and services stubbed.
 * options: { viewer, staff (list of staff addresses), store }
 */
function loadTaWebApp(settings, options) {
  const opts = options || {};
  const staff = opts.staff || [];
  const store = opts.store || fakePropertyStore();
  const served = { templates: [], pages: [] };
  const reads = { count: 0 };
  const ctx = {
    console: console,
    CONFIG: cfg.CONFIG,
    getSettings_: () => settings,
    getActiveUserEmail_: () => opts.viewer || '',
    isAdminEmail_: email => staff.indexOf(String(email || '').toLowerCase()) !== -1,
    parseUwEmailList_: cfg.parseUwEmailList_,
    UW_QUARTER_CALENDAR_: cfg.UW_QUARTER_CALENDAR_,
    readTabObjects_: () => { reads.count++; return opts.cycles || []; },
    PropertiesService: { getScriptProperties: () => store },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT' },
      createHtmlOutput: (html) => {
        const out = { html: html, setTitle: (title) => { out.title = title; return out; }, setXFrameOptionsMode: () => out };
        served.pages.push(out);
        return out;
      },
      createTemplateFromFile: (fileName) => {
        const tpl = { file: fileName };
        tpl.evaluate = () => ({ setTitle: () => ({ setXFrameOptionsMode: () => tpl }) });
        served.templates.push(tpl);
        return tpl;
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('WebApp.gs'), ctx);
  ctx.served = served;
  ctx.store = store;
  ctx.reads = reads;
  if (opts.withLaunchDates) {
    ctx.toIsoDateOrEmpty_ = launchService.toIsoDateOrEmpty_;
    ctx.parseCycleSchedulesBackup_ = launchService.parseCycleSchedulesBackup_;
    ctx.computeAcademicQuarterStatus_ = launchService.computeAcademicQuarterStatus_;
  }
  return ctx;
}

const SAMPLE_MODEL = {
  taBase: 'https://example.test/ta/exec',
  gprBase: 'https://example.test/gr/exec',
  cycleParam: '&cycle=2027-28',
  activeView: 'workbench',
  viewerEmail: 'someone@uw.edu',
  pageUrl: 'https://example.test/ta/exec?view=workbench&cycle=2027-28'
};

const ADMIN_PAGES = [
  { file: 'LaunchPage.html', view: 'launch' },
  { file: 'WorkbenchPage.html', view: 'workbench' },
  { file: 'CurationPage.html', view: 'curation' },
  { file: 'StudentProfilePage.html', view: 'student-profile' },
  { file: 'SelfTestPage.html', view: 'selftest' }
];

console.log('Running Wave AQ Verification Suite...\n');

// ---------------------------------------------------------------------------
// AQ5: one copy of the banner code, in two apps
// ---------------------------------------------------------------------------
test('AQ5: the shared shell block is identical in TA Allocation and Graduate Review', () => {
  const taBlock = sharedBlock(readApp('WebApp.gs'));
  const gradReviewBlock = sharedBlock(readGradReview('WebApp.gs'));
  assert.strictEqual(taBlock, gradReviewBlock, 'The two copies of the shared shell block differ');
  ['function uwShellGroups_(', 'function uwShellBarCss_(', 'function uwShellBarHtml_(', 'function uwShellStatusLabels_(', 'function uwShellHumanStatusJs_('].forEach((token) => {
    assert(taBlock.includes(token), 'Shared block must define ' + token);
  });
});

test('AQ5: both apps draw exactly the same banner for the same inputs', () => {
  const taShell = loadShell();
  const gradReviewShell = { console: console };
  vm.createContext(gradReviewShell);
  vm.runInContext(sharedBlock(readGradReview('WebApp.gs')), gradReviewShell);
  assert.strictEqual(taShell.uwShellBarHtml_(SAMPLE_MODEL), gradReviewShell.uwShellBarHtml_(SAMPLE_MODEL));
});

// ---------------------------------------------------------------------------
// AQ1: what the banner shows
// ---------------------------------------------------------------------------
test('AQ1: three labelled groups hold the eight page links, in the agreed order and with the agreed names', () => {
  const shell = loadShell();
  const groups = shell.uwShellGroups_('TA', 'GR', '&cycle=2027-28');
  const summary = groups.map(group => group.label + ': ' + group.links.map(link => link.label).join(', ')).join(' | ');
  assert.strictEqual(summary,
    'TA Allocation: Launch, Workbench, ASE Editor | Students & Advising: Students, Advising To-Dos | Graduate Review: Roster, Release, Annual Review');

  const hrefs = {};
  groups.forEach(group => group.links.forEach((link) => { hrefs[link.id] = link.href; }));
  assert.strictEqual(hrefs.launch, 'TA?view=launch&cycle=2027-28');
  assert.strictEqual(hrefs.workbench, 'TA?view=workbench&cycle=2027-28');
  assert.strictEqual(hrefs.curation, 'TA?view=curation&cycle=2027-28');
  assert.strictEqual(hrefs['student-profile'], 'TA?view=student-profile', 'Students is not tied to an academic year');
  assert.strictEqual(hrefs['gpa-todos'], 'GR?view=gpa-todos', 'Advising To-Dos is served by Graduate Review');
  assert.strictEqual(hrefs.roster, 'GR?view=roster');
  assert.strictEqual(hrefs.release, 'GR?view=release');
  assert.strictEqual(hrefs.program, 'GR?view=program');

  groups.forEach(group => group.links.forEach((link) => {
    assert(link.tip && link.tip.length > 15, 'Every link has a tooltip: ' + link.id);
    assert(!/\bGPA\b|\bGSA\b/.test(link.label + ' ' + link.tip), 'No "GPA" or "GSA" in the banner: ' + link.id);
  }));
});

test('AQ1: the banner marks the current page, opens every link in the top window, and shows the group labels', () => {
  const shell = loadShell();
  const html = shell.uwShellBarHtml_(SAMPLE_MODEL);
  const anchors = html.match(/<a\s[^>]*>/g) || [];
  assert.strictEqual(anchors.length, 10, 'Eight page links plus Switch account and Sign out');
  anchors.forEach((tag) => {
    assert(tag.includes('target="_top"'), 'Link must open in the top window: ' + tag);
    assert(tag.includes('data-tip="'), 'Link must have a tooltip: ' + tag);
  });
  const activeTags = anchors.filter(tag => tag.includes('class="is-active"'));
  assert.strictEqual(activeTags.length, 1, 'Exactly one link is marked as the current page');
  assert(activeTags[0].includes('?view=workbench') && activeTags[0].includes('aria-current="page"'));
  ['TA Allocation', 'Students &amp; Advising', 'Graduate Review'].forEach((label) => {
    assert(html.includes('<span class="uw-suite-group-label">' + label + '</span>'), 'Group label shown: ' + label);
  });
  assert(html.includes('href="https://example.test/ta/exec?view=launch&amp;cycle=2027-28"'), 'Addresses are escaped inside the HTML');
});

test('AQ1: one account chip shows the address once, with Switch account and Sign out', () => {
  const shell = loadShell();
  const html = shell.uwShellBarHtml_(SAMPLE_MODEL);
  assert.strictEqual(html.split('someone@uw.edu').length - 1, 1, 'The address appears once');
  assert.strictEqual(html.split('class="uw-acct-chip"').length - 1, 1, 'There is one account chip');
  assert(!html.includes('Signed in as'), 'The chip does not repeat "Signed in as"');
  const switchUrl = 'https://accounts.google.com/AccountChooser?continue=' + encodeURIComponent(SAMPLE_MODEL.pageUrl);
  assert(html.includes('href="' + switchUrl + '" target="_top"'), 'Switch account comes back to this page');
  assert(html.includes('>Switch account</a>') && html.includes('>Sign out</a>'));
  assert(html.includes('href="https://accounts.google.com/Logout" target="_top"'));

  const unsafe = shell.uwShellBarHtml_(Object.assign({}, SAMPLE_MODEL, { viewerEmail: '<b>x</b>"@uw.edu' }));
  assert(unsafe.includes('&lt;b&gt;x&lt;/b&gt;&quot;@uw.edu') && !unsafe.includes('<b>x</b>'), 'The address is escaped');

  const signedOut = shell.uwShellBarHtml_(Object.assign({}, SAMPLE_MODEL, { viewerEmail: '', pageUrl: '' }));
  assert(signedOut.includes('Not signed in'));
  assert(signedOut.includes('href="https://accounts.google.com/AccountChooser" target="_top"'), 'Without a page address the link still opens the account chooser');
});

test('AQ1: the Advanced switch is in the banner and there is no separate Advanced band', () => {
  const shell = loadShell();
  const html = shell.uwShellBarHtml_(SAMPLE_MODEL);
  assert(html.includes('id="uwAdvancedToggle"') && html.includes('onclick="uwShellToggleAdvanced()"') && html.includes('aria-pressed="false"'));
  assert(html.includes('<span class="uw-adv-lbl">Advanced</span>'), 'The label the page script updates is still there');
  [readApp('WebApp.gs'), readGradReview('WebApp.gs'), readGradReview('Styles.html')].forEach((source) => {
    assert(!source.includes('uw-adv-banner'), 'The separate Advanced band is gone');
    assert(!source.includes('Return to Routine View'), 'The band\'s button is gone');
  });
});

test('AQ1: the TA Allocation wrapper builds the banner from Settings and keeps the other-year notice', () => {
  const ctx = loadTaWebApp({ APP_URL: 'https://example.test/ta/exec', GRAD_REVIEW_WEB_APP_URL: 'https://example.test/gr/exec' });
  const sameYear = ctx.renderTaAdminNav_('launch', 'someone@uw.edu', '2027-28', '2027-28');
  assert(sameYear.includes('href="https://example.test/ta/exec?view=workbench&amp;cycle=2027-28"'));
  assert(sameYear.includes('href="https://example.test/gr/exec?view=roster&amp;adv=0"'), 'Links to Graduate Review carry the Advanced choice');
  assert(!sameYear.includes('uwCycleMismatchBar'), 'No notice when the viewed year is the live year');
  const continueUrl = encodeURIComponent('https://example.test/ta/exec?view=launch&cycle=2027-28');
  assert(sameYear.includes('AccountChooser?continue=' + continueUrl), 'Switch account returns to Launch for the same year');

  const otherYear = ctx.renderTaAdminNav_('workbench', 'someone@uw.edu', '2028-29', '2027-28');
  assert(otherYear.includes('id="uwCycleMismatchBar"') && otherYear.includes('Go to the live academic year (2027-28)'));
  assert(otherYear.indexOf('class="uw-suite-bar"') < otherYear.indexOf('uwCycleMismatchBar'), 'The notice sits under the banner');

  const noYear = ctx.renderTaAdminNav_('student-profile', 'someone@uw.edu', '', '');
  assert(noYear.includes('href="https://example.test/ta/exec?view=launch"'), 'Without a year the links carry none');
});

test('AQ1: every TA Allocation admin page draws the banner once, as the first thing in the body', () => {
  ADMIN_PAGES.forEach((page) => {
    const html = readApp(page.file);
    const calls = html.match(/<\?!= renderTaAdminNav_\('[^']+'/g) || [];
    assert.strictEqual(calls.length, 1, page.file + ' must draw the banner exactly once');
    assert.strictEqual(calls[0], "<?!= renderTaAdminNav_('" + page.view + "'", page.file + ' names its own page');
    const beforeBanner = html.slice(html.indexOf('<body'), html.indexOf('<?!= renderTaAdminNav_('));
    const bodyTagOnly = beforeBanner.replace(/<\?=[\s\S]*?\?>/g, '');
    assert(/^<body[^>]*>\s*$/.test(bodyTagOnly), page.file + ': nothing comes before the banner');
  });
});

// ---------------------------------------------------------------------------
// AQ3: what the banner replaces is gone
// ---------------------------------------------------------------------------
test('AQ3: admin pages no longer repeat "Signed in as" or carry their own sign-out link', () => {
  ADMIN_PAGES.forEach((page) => {
    const html = readApp(page.file);
    assert(!html.includes('Signed in as'), page.file + ' must not repeat "Signed in as"');
    assert(!html.includes('accounts.google.com/Logout'), page.file + ' must leave sign-out to the banner');
  });
});

test('AQ3: the Workbench and the ASE Document Editor are headed by their page names', () => {
  const workbench = readApp('WorkbenchPage.html');
  assert(workbench.includes('font-size:20px">Workbench<span id="hdrCycle" hidden>'), 'Workbench heading');
  assert(!workbench.includes('Manual Edits, Funding Guardrails'), 'Old Workbench heading is gone');
  const editor = readApp('CurationPage.html');
  assert(editor.includes('font-size:22px">ASE Document Editor<span id="hdrCycle" hidden>'), 'ASE Document Editor heading');
  assert(!editor.includes('Curate Faculty Updates') && !editor.includes('GPC CURATION CONSOLE'), 'Old editor heading is gone');
  assert(readApp('WebApp.gs').includes("title: 'ASE Document Editor (' + yearTitle + ') — TA Allocation'"), 'The browser tab puts the page name first');
});

// ---------------------------------------------------------------------------
// AQ8: one width and alignment
// ---------------------------------------------------------------------------
test('AQ8: the banner is full width with a fixed left padding, and no page style can re-centre it', () => {
  const shell = loadShell();
  const css = shell.uwShellBarCss_();
  const innerRule = (css.match(/\.uw-suite-inner\{[^}]*\}/) || [''])[0];
  assert(innerRule.includes('width:100%') && innerRule.includes('max-width:none') && innerRule.includes('margin:0;'), 'Inner row is full width and not centred');
  assert(innerRule.includes('padding:6px 20px'), 'Fixed left padding');
  assert(!/margin:0 auto/.test(css), 'Nothing in the banner is centred by auto margins');
  const html = shell.uwShellBarHtml_(SAMPLE_MODEL);
  assert(html.indexOf('<style id="uwSuiteBarStyle">') === 0, 'The banner carries its own styles');

  const taStyles = readApp('WebApp.gs').slice(readApp('WebApp.gs').indexOf('function getTaUiStyles_()'), readApp('WebApp.gs').indexOf('function uwAsePublishWarningText_('));
  assert(!taStyles.includes('.uw-suite-'), 'TA Allocation page styles no longer style the banner');
  assert(!readGradReview('Styles.html').includes('.uw-suite-'), 'Graduate Review page styles no longer style the banner');
});

// ---------------------------------------------------------------------------
// AQ5: one status-label map
// ---------------------------------------------------------------------------
test('AQ5: both apps label a status code the same way, from one map', () => {
  const shell = loadShell();
  const labels = shell.uwShellStatusLabels_();
  assert.strictEqual(labels.SENT, 'Invited');
  assert.strictEqual(labels.SUBMITTED, 'Submitted');
  assert.strictEqual(labels.OFFER_SENT, 'Offer sent — awaiting TA');
  assert.strictEqual(labels.STUDENT_ACK_PENDING, 'Awaiting student sign-off');

  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(shell.uwShellHumanStatusJs_(), browser);
  assert.strictEqual(browser.uwHumanStatus(' offer_sent '), 'Offer sent — awaiting TA', 'Codes are matched whatever their case or spacing');
  assert.strictEqual(browser.uwHumanStatus('SOMETHING_NEW'), 'SOMETHING_NEW', 'An unknown code is shown as it is');
  assert.strictEqual(browser.uwHumanStatus(''), '');

  const taSource = readApp('WebApp.gs');
  const sharedScriptSource = taSource.slice(taSource.indexOf('function getTaUiCommonScript_()'), taSource.indexOf(BLOCK_START));
  assert(sharedScriptSource.includes('uwShellHumanStatusJs_() +'), 'The TA Allocation page script uses the shared map');
  assert(!sharedScriptSource.includes('var map={'), 'TA Allocation keeps no second map');

  const gradReviewSource = readGradReview('WebApp.gs');
  assert(gradReviewSource.includes("if (name === 'Common') content += '<script id=\"uwStatusLabelsScript\">' + uwShellHumanStatusJs_() + '</script>';"),
    'Graduate Review appends the shared map to its common page script');
  assert(!readGradReview('Common.html').includes('function uwHumanStatus('), 'Graduate Review keeps no second map');
});

// ---------------------------------------------------------------------------
// AQ4: links a person cannot use, and the "not available to your role" page
// ---------------------------------------------------------------------------
const TA_SETTINGS = { APP_URL: 'https://example.test/ta/exec', GRAD_REVIEW_WEB_APP_URL: 'https://example.test/gr/exec', ACTIVE_CYCLE_ID: '2027-28', GPC_EMAIL: 'coordinator@uw.edu, second@uw.edu', ADVISOR_EMAIL: 'advisor@uw.edu' };

test('AQ4: a hidden link is left out of the banner, and a group with no links left is left out too', () => {
  const shell = loadShell();
  const someHidden = shell.uwShellBarHtml_(Object.assign({}, SAMPLE_MODEL, { hiddenLinkIds: ['release', 'program'] }));
  assert(someHidden.includes('>Roster</a>') && !someHidden.includes('>Release</a>') && !someHidden.includes('>Annual Review</a>'));
  assert(someHidden.includes('>Graduate Review</span>'), 'The group stays while it has a link');

  const groupHidden = shell.uwShellBarHtml_(Object.assign({}, SAMPLE_MODEL, { hiddenLinkIds: ['roster', 'release', 'program'] }));
  assert(!groupHidden.includes('>Graduate Review</span>'), 'An empty group is not drawn');
  assert(groupHidden.includes('>TA Allocation</span>') && groupHidden.includes('>Students &amp; Advising</span>'));
});

test('AQ4: staff-only pages show one "not available to your role" page to everyone else', () => {
  ['launch', 'curation', 'workbench', 'student-profile', 'selftest'].forEach((view) => {
    const ctx = loadTaWebApp(TA_SETTINGS, { viewer: 'student@uw.edu', staff: ['coordinator@uw.edu'] });
    ctx.doGet({ parameter: { view: view } });
    assert.strictEqual(ctx.served.templates.length, 0, view + ': no staff page is loaded');
    assert.strictEqual(ctx.served.pages.length, 1, view + ': the role page is served');
    const html = ctx.served.pages[0].html;
    assert(html.includes('<h2>This page is not available to your role</h2>'), view + ': says so');
    assert(html.includes('You are signed in as <strong>student@uw.edu</strong>.'), view + ': names the account');
    assert(html.includes('is for the Graduate Program Coordinator and the Graduate Program Advisor.'), view + ': says who can use it');
    assert(html.includes('Graduate Program Coordinator: <a href="mailto:coordinator@uw.edu">coordinator@uw.edu</a>'), view + ': names the coordinator');
    assert(html.includes('Graduate Program Advisor: <a href="mailto:advisor@uw.edu">advisor@uw.edu</a>'), view + ': names the advisor');
    assert(!html.includes('second@uw.edu'), view + ': one contact per role');
    const continueUrl = encodeURIComponent('https://example.test/ta/exec?view=' + view);
    assert(html.includes('AccountChooser?continue=' + continueUrl + '" target="_top" rel="noopener">Switch account</a>'), view + ': Switch account returns here');
    assert(html.includes('href="https://example.test/ta/exec?view=ase-doc" target="_top">Open the ASE Document page</a>'), view + ': somewhere useful to go');
  });
  const names = loadTaWebApp(TA_SETTINGS, { viewer: 'student@uw.edu' });
  names.doGet({ parameter: { view: 'curation' } });
  assert(names.served.pages[0].html.includes('<h1>ASE Document Editor</h1>'), 'The page is called by the name in the banner');
  assert(!readApp('WebApp.gs').includes('Restricted Coordinator View'), 'The old restricted page is gone');
});

// ---------------------------------------------------------------------------
// AQ2: the status strip
// ---------------------------------------------------------------------------
test('AQ2: the quarter and week are worked out from the UW calendar, with Launch\'s week rule', () => {
  const shell = loadShell();
  const calendar = cfg.UW_QUARTER_CALENDAR_;
  const textFor = dateIso => shell.uwShellQuarterWeek_(calendar, dateIso).text;
  assert.strictEqual(textFor('2026-09-30'), 'Autumn 2026 \u00b7 week 1 of 11', 'The first day of classes, a Wednesday');
  assert.strictEqual(textFor('2026-10-04'), 'Autumn 2026 \u00b7 week 1 of 11', 'The Sunday after');
  assert.strictEqual(textFor('2026-10-05'), 'Autumn 2026 \u00b7 week 2 of 11', 'Week 2 starts on the Monday');
  assert.strictEqual(textFor('2026-12-08'), 'Autumn 2026 \u00b7 week 11 of 11');
  assert.strictEqual(textFor('2026-12-11'), 'Autumn 2026 \u00b7 week 11 of 11', 'The last day of classes');
  assert.strictEqual(textFor('2026-12-14'), 'Autumn 2026 \u00b7 finals week');
  assert.strictEqual(textFor('2026-12-18'), 'Autumn 2026 \u00b7 finals week', 'The last day of finals');
  assert.strictEqual(textFor('2026-12-25'), 'Break before Winter 2027');
  assert.strictEqual(textFor('2027-01-04'), 'Winter 2027 \u00b7 week 1 of 10', 'A quarter that starts on a Monday');
  assert.strictEqual(shell.uwShellQuarterWeek_(calendar, '2026-12-08').quarterCode, 'AUT2026');
  assert.strictEqual(textFor('2040-01-01'), '', 'Nothing is claimed past the end of the calendar');
  assert.strictEqual(textFor(''), '');
  assert.strictEqual(shell.uwShellQuarterWeek_({}, '2026-12-08').text, '');
});

test('AQ2: the nearest deadline that has not passed is named with its date and the days left', () => {
  const shell = loadShell();
  const deadlines = [
    { label: 'Course feedback due', dateIso: '2027-01-08' },
    { label: 'TA applications close', dateIso: '2026-12-20' },
    { label: 'Already passed', dateIso: '2026-12-01' },
    { label: 'No date', dateIso: '' }
  ];
  assert.strictEqual(shell.uwShellNearestDeadlineText_(deadlines, '2026-12-08'), 'TA applications close \u00b7 20 December 2026 (in 12 days)');
  assert.strictEqual(shell.uwShellNearestDeadlineText_(deadlines, '2026-12-19'), 'TA applications close \u00b7 20 December 2026 (tomorrow)');
  assert.strictEqual(shell.uwShellNearestDeadlineText_(deadlines, '2026-12-20'), 'TA applications close \u00b7 20 December 2026 (today)');
  assert.strictEqual(shell.uwShellNearestDeadlineText_(deadlines, '2026-12-21'), 'Course feedback due \u00b7 8 January 2027 (in 18 days)');
  assert.strictEqual(shell.uwShellNearestDeadlineText_(deadlines, '2027-02-01'), '', 'Nothing when every deadline has passed');
  assert.strictEqual(shell.uwShellNearestDeadlineText_([], '2026-12-08'), '');
});

test('AQ2: the strip shows only the parts it is given, and nothing when it is given none', () => {
  const shell = loadShell();
  const full = shell.uwShellStatusStripHtml_({
    quarterText: 'Autumn 2026 \u00b7 week 11 of 11',
    flags: ['Course feedback open', ''],
    yearText: 'Academic year 2027-28',
    modeText: 'Safe Mode (emails go to coordinator only)',
    modeIsSafe: true,
    deadlineText: 'TA applications close \u00b7 20 December 2026 (in 12 days)'
  });
  assert(full.includes('<span class="uw-status-item" id="uwStatusQuarter"><strong>Autumn 2026 \u00b7 week 11 of 11</strong><span class="uw-status-flag">Course feedback open</span></span>'));
  assert(full.includes('id="uwStatusYear">Academic year 2027-28<span class="uw-status-flag">Safe Mode (emails go to coordinator only)</span>'), 'Safe Mode is flagged');
  assert(full.includes('id="uwStatusDeadline">Next deadline: <strong>TA applications close'));
  assert.strictEqual(full.split('class="uw-status-flag"').length - 1, 2, 'An empty flag is not drawn');
  assert(!/\d+\s+(pending|open|unread)/i.test(full.replace('Course feedback open', '')), 'The strip carries no counts');

  const live = shell.uwShellStatusStripHtml_({ quarterText: 'Autumn 2026 \u00b7 finals week', yearText: 'Academic year 2027-28', modeText: 'Live', modeIsSafe: false });
  assert(live.includes('id="uwStatusYear">Academic year 2027-28 \u00b7 Live</span>'), 'Live is plain text');
  assert(!live.includes('uwStatusDeadline') && !live.includes('uw-status-flag'));

  assert.strictEqual(shell.uwShellStatusStripHtml_({}), '');
  assert.strictEqual(shell.uwShellStatusStripHtml_(null), '');
  assert.strictEqual(shell.uwShellBarHtml_(SAMPLE_MODEL).includes('<div class="uw-status-strip"'), false, 'No strip without status facts');
  const withStrip = shell.uwShellBarHtml_(Object.assign({}, SAMPLE_MODEL, { status: { quarterText: 'Autumn 2026 \u00b7 finals week' } }));
  assert(withStrip.indexOf('class="uw-suite-bar"') < withStrip.indexOf('class="uw-status-strip"'), 'The strip sits under the banner');
});

test('AQ2: a TA Allocation page shows the academic year it is viewing, with Live or Safe Mode', () => {
  const liveCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'] });
  liveCtx.isSafeModeActive_ = () => false;
  liveCtx.uwShellTodayIso_ = () => '2026-12-08';
  const live = liveCtx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert(live.includes('id="uwStatusYear">Academic year 2027-28 \u00b7 Live</span>'));
  assert(live.includes('id="uwStatusQuarter"><strong>Autumn 2026 \u00b7 week 11 of 11</strong>'), 'Quarter and week are shown');

  const planning = liveCtx.renderTaAdminNav_('workbench', 'coordinator@uw.edu', '2028-29', '2027-28');
  assert(planning.includes('id="uwStatusYear">Planning academic year 2028-29 \u00b7 Live</span>'), 'A year that is not the live one is called a planning year');

  const noYear = liveCtx.renderTaAdminNav_('student-profile', 'coordinator@uw.edu', '', '');
  assert(noYear.includes('id="uwStatusYear">Academic year 2027-28 \u00b7 Live</span>'), 'A page with no year of its own shows the live year');

  const safeCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'] });
  const asked = [];
  safeCtx.isSafeModeActive_ = (settings, cycleOrId) => { asked.push(cycleOrId); return true; };
  const safe = safeCtx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert(safe.includes('id="uwStatusYear">Academic year 2027-28<span class="uw-status-flag">Safe Mode (emails go to coordinator only)</span>'));
  assert.strictEqual(asked[0].Cycle_ID, '2027-28', 'A year with no row is still passed as a row, so Safe Mode does not read the sheet itself');
  assert.strictEqual(safeCtx.reads.count, 1, 'The academic years are read once');
  safeCtx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert.strictEqual(safeCtx.reads.count, 1, 'A second banner in the same request does not read them again');

  const dryRunCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'], cycles: [{ Cycle_ID: '2027-28', Status: 'DRY_RUN' }] });
  const askedDryRun = [];
  dryRunCtx.isSafeModeActive_ = (settings, cycleOrId) => { askedDryRun.push(cycleOrId); return true; };
  dryRunCtx.resolveExistingOrPromotedCycleId_ = () => ({ cycleId: '2027-28' });
  dryRunCtx.doGet({ parameter: { view: 'launch', cycle: '2027-28' } });
  assert.strictEqual(dryRunCtx.reads.count, 1, 'doGet reads the academic years');
  dryRunCtx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert.strictEqual(askedDryRun[0].Status, 'DRY_RUN', 'The banner is given the row doGet read');
  assert.strictEqual(dryRunCtx.reads.count, 1, 'Years that doGet already read are reused, so the sheet is not read twice');
});

test('AQ2: a TA Allocation page names the nearest due date of the year it is viewing', () => {
  const yearRows = [
    { Cycle_ID: '2027-28', Status: 'ACTIVE', Faculty_Review_Due: new Date('2027-01-15T20:00:00Z'), App_Due_Date: '2027-02-12' },
    { Cycle_ID: '2028-29', Status: 'DRAFT', Faculty_Review_Due: '', App_Due_Date: '' }
  ];
  const ctx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'], cycles: yearRows, withLaunchDates: true });
  ctx.isSafeModeActive_ = () => false;

  ctx.uwShellTodayIso_ = () => '2026-12-08';
  const early = ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert(early.includes('id="uwStatusDeadline">Next deadline: <strong>Faculty review due \u00b7 15 January 2027 (in 38 days)</strong>'), 'A date cell that is a Date is read');

  ctx.uwShellTodayIso_ = () => '2027-01-16';
  const later = ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert(later.includes('id="uwStatusDeadline">Next deadline: <strong>TA applications due \u00b7 12 February 2027 (in 27 days)</strong>'), 'A passed date gives way to the next one');

  ctx.uwShellTodayIso_ = () => '2027-02-13';
  const done = ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert(!done.includes('uwStatusDeadline'), 'No deadline is shown once both have passed');

  ctx.uwShellTodayIso_ = () => '2026-12-08';
  const planning = ctx.renderTaAdminNav_('workbench', 'coordinator@uw.edu', '2028-29', '2027-28');
  assert(!planning.includes('uwStatusDeadline'), 'A year with no dates set shows no deadline, not another year\'s');
  assert(!/Launch task|\b[AQ]\d\b|cycle/i.test(early.split('class="uw-status-strip"')[1]), 'No task codes and no "cycle" in the strip');
  assert.strictEqual(ctx.reads.count, 1, 'All of this costs one read of the academic years');
});

test('AQ2: a blank due date falls back to the saved schedule copy, as Launch does', () => {
  const savedCopy = JSON.stringify({ '2027-28': { Faculty_Review_Due: '2027-01-20', App_Due_Date: '2027-02-19' } });
  const settings = Object.assign({}, TA_SETTINGS, { CYCLE_SCHEDULES_JSON: savedCopy });
  const ctx = loadTaWebApp(settings, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'], cycles: [{ Cycle_ID: '2027-28', Faculty_Review_Due: '', App_Due_Date: '2027-02-12' }], withLaunchDates: true });
  ctx.isSafeModeActive_ = () => false;
  ctx.uwShellTodayIso_ = () => '2026-12-08';
  const html = ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert(html.includes('Faculty review due \u00b7 20 January 2027 (in 43 days)'), 'The saved copy fills the blank date');
  ctx.uwShellTodayIso_ = () => '2027-01-21';
  const next = ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2027-28', '2027-28');
  assert(next.includes('TA applications due \u00b7 12 February 2027'), 'A date on the year row wins over the saved copy');
});

test('AQ2: the evaluation flag is shown exactly when the header of Launch shows its "Eval Window" chip', () => {
  const yearRows = [{ Cycle_ID: '2026-27', Status: 'ACTIVE' }, { Cycle_ID: '2027-28', Status: 'DRAFT' }];
  const settings = Object.assign({}, TA_SETTINGS, { ACTIVE_CYCLE_ID: '2026-27' });
  const ctx = loadTaWebApp(settings, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'], cycles: yearRows, withLaunchDates: true });
  ctx.isSafeModeActive_ = () => false;
  const flagShown = (dateIso, yearId) => {
    ctx.uwShellTodayIso_ = () => dateIso;
    return ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', yearId, '2026-27').includes('<span class="uw-status-flag">TA evaluation window open</span>');
  };
  ['2026-10-20', '2026-11-26', '2026-11-27', '2026-12-08', '2026-12-16', '2026-12-30', '2027-01-02', '2027-01-20', '2027-03-10'].forEach((dateIso) => {
    ['2026-27', '2027-28'].forEach((yearId) => {
      const launch = launchService.computeAcademicQuarterStatus_(dateIso, { Cycle_ID: yearId });
      assert.strictEqual(flagShown(dateIso, yearId), !!launch.isEvalWindow, 'The flag on ' + dateIso + ' for ' + yearId + ' matches Launch');
    });
  });
  assert.strictEqual(flagShown('2026-10-20', '2026-27'), false, 'Mid-quarter: no flag');
  assert.strictEqual(flagShown('2026-12-08', '2026-27'), true, 'Last week of classes in the year\'s own autumn: the flag is shown');
  assert.strictEqual(flagShown('2026-12-08', '2027-28'), true, 'The flag is about the quarter, so it shows whichever year is viewed');
  assert(readApp('LaunchPage.html').includes("(calInfo.isEvalWindow ? '<span class=\"cal-eval-flag\">'"), 'The header chip on Launch uses the same test');

  ctx.computeAcademicQuarterStatus_ = () => { throw new Error('calendar problem'); };
  ctx.uwShellTodayIso_ = () => '2026-12-08';
  const html = ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2026-27', '2026-27');
  assert(html.includes('class="uw-suite-bar"') && html.includes('id="uwStatusYear">Academic year 2026-27 \u00b7 Live</span>'), 'The banner, year and mode are still drawn');
});

test('AQ2: an evaluation launch date saved only in the schedule copy opens the flag early, as on Launch', () => {
  const yearRows = [{ Cycle_ID: '2026-27', Status: 'ACTIVE', Eval_Launch_AU: '' }];
  const withCopy = Object.assign({}, TA_SETTINGS, { ACTIVE_CYCLE_ID: '2026-27', CYCLE_SCHEDULES_JSON: JSON.stringify({ '2026-27': { Eval_Launch_AU: '2026-11-02' } }) });
  const withoutCopy = Object.assign({}, TA_SETTINGS, { ACTIVE_CYCLE_ID: '2026-27' });
  const flagOn = (settings, dateIso) => {
    const ctx = loadTaWebApp(settings, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'], cycles: yearRows, withLaunchDates: true });
    ctx.isSafeModeActive_ = () => false;
    ctx.uwShellTodayIso_ = () => dateIso;
    return ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', '2026-27', '2026-27').includes('TA evaluation window open');
  };
  assert.strictEqual(flagOn(withoutCopy, '2026-11-05'), false, 'Before the usual window, with no launch date');
  assert.strictEqual(flagOn(withCopy, '2026-11-05'), true, 'The saved launch date opens the window');
  assert.strictEqual(flagOn(withCopy, '2026-11-01'), false, 'Not before the saved launch date');
});

test('AQ2: Live or Safe Mode comes from the real rule: a setting, a dry-run year, or a dry-run name', () => {
  const modeFor = (settings, cycles, yearId) => {
    const ctx = loadTaWebApp(settings, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'], cycles: cycles });
    ctx.isSafeModeActive_ = cfg.isSafeModeActive_;
    ctx.uwShellTodayIso_ = () => '2026-12-08';
    const html = ctx.renderTaAdminNav_('launch', 'coordinator@uw.edu', yearId, '2027-28');
    assert.strictEqual(ctx.reads.count, 1, 'One read of the academic years');
    return html.includes('<span class="uw-status-flag">Safe Mode (emails go to coordinator only)</span>') ? 'safe' : (html.includes(' \u00b7 Live</span>') ? 'live' : 'neither');
  };
  const liveSettings = Object.assign({}, TA_SETTINGS, { SAFE_MODE_EMAIL_ONLY: 'FALSE' });
  const safeSettings = Object.assign({}, TA_SETTINGS, { SAFE_MODE_EMAIL_ONLY: 'TRUE' });
  assert.strictEqual(modeFor(liveSettings, [{ Cycle_ID: '2027-28', Status: 'ACTIVE' }], '2027-28'), 'live');
  assert.strictEqual(modeFor(liveSettings, [{ Cycle_ID: '2027-28', Status: 'DRY_RUN' }], '2027-28'), 'safe', 'A dry-run year');
  assert.strictEqual(modeFor(liveSettings, [{ Cycle_ID: '2027-28', Status: 'ACTIVE' }], '2027-28-DRYRUN'), 'safe', 'A dry-run name with no row of its own');
  assert.strictEqual(modeFor(liveSettings, [], '2027-28'), 'live', 'A year with no row and an ordinary name');
  assert.strictEqual(modeFor(safeSettings, [{ Cycle_ID: '2027-28', Status: 'ACTIVE' }], '2027-28'), 'safe', 'The Safe Mode setting');
});

test('AQ2: Launch and Workbench data carry the strip for the year they describe, and the pages swap it in', () => {
  const yearRows = [{ Cycle_ID: '2027-28', Status: 'ACTIVE' }, { Cycle_ID: '2028-29', Status: 'DRY_RUN' }];
  const ctx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'] });
  ctx.isSafeModeActive_ = cfg.isSafeModeActive_;
  ctx.uwShellTodayIso_ = () => '2026-12-08';
  const liveYear = ctx.taStatusStripHtmlFor_(TA_SETTINGS, '2027-28', yearRows);
  assert(liveYear.indexOf('<div class="uw-status-strip"') === 0 && liveYear.includes('Academic year 2027-28 \u00b7 Live</span>'));
  const otherYear = ctx.taStatusStripHtmlFor_(TA_SETTINGS, '2028-29', yearRows);
  assert(otherYear.includes('Planning academic year 2028-29<span class="uw-status-flag">Safe Mode (emails go to coordinator only)</span>'), 'The other year\'s own mode');
  assert.strictEqual(ctx.reads.count, 0, 'Rows the data function already read are used, so nothing is read again');
  ctx.uwShellTodayIso_ = () => { throw new Error('clock problem'); };
  assert.strictEqual(ctx.taStatusStripHtmlFor_(TA_SETTINGS, '2027-28', yearRows), null, 'A failure gives null, so the page keeps its strip');

  const launchService_ = readApp('LaunchService.gs');
  const launchData = launchService_.slice(launchService_.indexOf('function buildLaunchDashboardData_('));
  assert(launchData.split('\n}\n')[0].includes("statusStripHtml: typeof taStatusStripHtmlFor_ === 'function' ? taStatusStripHtmlFor_(settings, targetCycleId, allCycles) : null"), 'Launch data');
  const studentService = readApp('StudentAppService.gs');
  const workbenchData = studentService.slice(studentService.indexOf('function buildWorkbenchData_('));
  assert(workbenchData.split('\n}\n')[0].includes("statusStripHtml: typeof taStatusStripHtmlFor_ === 'function' ? taStatusStripHtmlFor_(settings, targetCycle, allCycles) : null"), 'Workbench data');

  const launchPage = readApp('LaunchPage.html');
  const renderDashboard = launchPage.slice(launchPage.indexOf('function renderDashboard(d) {'));
  assert(renderDashboard.slice(0, 1500).includes('uwShellReplaceStatusStrip(d.statusStripHtml);'), 'Launch swaps the strip in when its data arrives');
  const workbenchPage = readApp('WorkbenchPage.html');
  const applyData = workbenchPage.slice(workbenchPage.indexOf('function applyWorkbenchData(d) {'));
  assert(applyData.slice(0, 700).includes('uwShellReplaceStatusStrip(d.statusStripHtml);'), 'Workbench swaps the strip in when its data arrives');
});

test('AQ2: the browser swaps, adds or removes the strip, and ignores anything that is not text', () => {
  const shell = loadShell();
  /* A very small page: the banner, then (perhaps) a strip, held in one parent. */
  function fakePage(startsWithStrip) {
    const parent = { children: [] };
    const makeNode = (className, text) => ({ className: className, text: text, parentNode: parent });
    const bar = makeNode('uw-suite-bar', 'bar');
    parent.children.push(bar);
    if (startsWithStrip) parent.children.push(makeNode('uw-status-strip', 'old strip'));
    Object.defineProperty(bar, 'nextSibling', { get: () => parent.children[parent.children.indexOf(bar) + 1] || null });
    parent.replaceChild = (fresh, old) => { fresh.parentNode = parent; parent.children[parent.children.indexOf(old)] = fresh; };
    parent.removeChild = (old) => { parent.children.splice(parent.children.indexOf(old), 1); };
    parent.insertBefore = (fresh, before) => {
      fresh.parentNode = parent;
      if (before) parent.children.splice(parent.children.indexOf(before), 0, fresh);
      else parent.children.push(fresh);
    };
    const document = {
      body: { classList: { contains: () => false } },
      querySelector: selector => parent.children.find(node => '.' + node.className === selector) || null,
      querySelectorAll: () => [],
      createElement: () => {
        const holder = {};
        Object.defineProperty(holder, 'innerHTML', { set: (html) => { holder.firstElementChild = html ? makeNode('uw-status-strip', html) : null; } });
        return holder;
      }
    };
    const window = {};
    const sandbox = { window: window, document: document, sessionStorage: { setItem: () => {} } };
    vm.createContext(sandbox);
    vm.runInContext(shell.uwShellBarScript_(false), sandbox);
    return { parent: parent, swap: window.uwShellReplaceStatusStrip };
  }
  const texts = page => page.parent.children.map(node => node.text);

  const swapped = fakePage(true);
  swapped.swap('<div class="uw-status-strip">new strip</div>');
  assert.deepStrictEqual(texts(swapped), ['bar', '<div class="uw-status-strip">new strip</div>'], 'An existing strip is replaced in place');

  const ignored = fakePage(true);
  ignored.swap(null);
  ignored.swap(undefined);
  assert.deepStrictEqual(texts(ignored), ['bar', 'old strip'], 'A failed refresh keeps the strip');

  const removed = fakePage(true);
  removed.swap('');
  assert.deepStrictEqual(texts(removed), ['bar'], 'An empty strip removes the old one');

  const added = fakePage(false);
  added.swap('<div class="uw-status-strip">first strip</div>');
  assert.deepStrictEqual(texts(added), ['bar', '<div class="uw-status-strip">first strip</div>'], 'A strip is added straight after the banner');
});

test('AQ2: the strip counts weeks exactly as Launch does, on every day of every quarter', () => {
  const shell = loadShell();
  const calendar = cfg.UW_QUARTER_CALENDAR_;
  let daysCompared = 0;
  Object.keys(calendar).forEach((code) => {
    const firstDay = calendar[code][0];
    const lastDay = calendar[code][2];
    for (let offset = 0; offset <= shell.uwShellDaysBetween_(firstDay, lastDay); offset++) {
      const dateIso = new Date(Date.parse(firstDay + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
      const launch = launchService.computeAcademicQuarterStatus_(dateIso, null);
      const strip = shell.uwShellQuarterWeek_(calendar, dateIso);
      assert.strictEqual(strip.text.toLowerCase(), String(launch.headerSummary).toLowerCase(), 'Same quarter and week on ' + dateIso);
      assert.strictEqual(strip.quarterCode, launch.quarterCode);
      daysCompared++;
    }
  });
  assert(daysCompared > 1000, 'Compared ' + daysCompared + ' days');
});

test('AQ2: TA Allocation and Graduate Review hold the same dates for every quarter they both list', () => {
  const coreDates = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'CoreDates.gs'), 'utf8');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(coreDates, sandbox);
  const gradReview = sandbox.QUARTER_CALENDAR_;
  const taAllocation = cfg.UW_QUARTER_CALENDAR_;
  const shared = Object.keys(taAllocation).filter(code => gradReview[code]);
  assert(shared.length >= 8, 'The two calendars share ' + shared.length + ' quarters');
  shared.forEach((code) => {
    assert.strictEqual(Array.from(gradReview[code]).join(','), taAllocation[code].join(','), code + ' has the same dates in both apps');
  });
});

test('AQ3: the academic year is no longer repeated in the Launch, Workbench and ASE Document Editor headings', () => {
  ['LaunchPage.html', 'WorkbenchPage.html', 'CurationPage.html'].forEach((fileName) => {
    const html = readApp(fileName);
    assert.strictEqual(html.split('id="hdrCycle"').length - 1, 1, fileName + ' keeps one year element for the page code');
    assert(html.includes('<span id="hdrCycle" hidden><?= cycleId ?></span>'), fileName + ': the year element is not shown');
    assert(!html.includes('(<span id="hdrCycle">'), fileName + ': the heading does not show the year');
  });
  assert(!readApp('CurationPage.html').includes('>Cycle <?= cycleId ?></span>'), 'The editor\'s year pill is gone');
});

// ---------------------------------------------------------------------------
// AQ9: measure before changing: the load-timing readout
// ---------------------------------------------------------------------------
test('AQ9: the timer records steps and tab reads only once a data function starts it', () => {
  const source = readApp('Config.gs');
  const sandbox = { SpreadsheetApp: undefined };
  vm.createContext(sandbox);
  const timerCode = source.slice(source.indexOf('var UW_TIMING_ = null;'), source.indexOf('function readTabObjectsUntimed_(tabName) {'));
  vm.runInContext(timerCode + '\nfunction readTabObjectsUntimed_(tabName) { return [{}, {}, {}]; }', sandbox);
  assert.strictEqual(sandbox.uwTimingReport_(), null, 'No report before the timer is started');
  sandbox.readTabObjects_('Cycles');
  sandbox.uwTimingMark_('ignored');
  assert.strictEqual(sandbox.uwTimingReport_(), null, 'Reads and marks before the start are not kept');
  sandbox.uwTimingStart_();
  assert.strictEqual(sandbox.readTabObjects_('Assignments').length, 3, 'A timed read returns the same rows');
  sandbox.uwTimingMark_('First step');
  sandbox.uwTimingMark_('Second step');
  const report = sandbox.uwTimingReport_();
  assert.strictEqual(report.marks.map(mark => mark.label).join(' | '), 'First step | Second step');
  assert.strictEqual(report.reads.length, 1);
  assert.strictEqual(report.reads[0].tab, 'Assignments');
  assert.strictEqual(report.reads[0].rows, 3);
  assert(report.totalMs >= 0 && report.marks.every(mark => mark.ms >= 0));
});

test('AQ9: Launch and Workbench data carry the timings, and the services still load without the timer', () => {
  [['LaunchService.gs', 'function buildLaunchDashboardData_('], ['StudentAppService.gs', 'function buildWorkbenchData_(']].forEach(([fileName, signature]) => {
    const source = readApp(fileName);
    const body = source.slice(source.indexOf(signature)).split('\n}\n')[0];
    assert(body.includes("if (typeof uwTimingStart_ === 'function') uwTimingStart_();"), fileName + ' starts the timer');
    assert(body.split("  markStep('").length - 1 >= 6, fileName + ' marks its steps');
    assert(body.includes("loadTiming: typeof uwTimingReport_ === 'function' ? uwTimingReport_() : null,"), fileName + ' returns the timings');
    assert(!/^\s+uwTiming(Start|Mark|Report)_\(/m.test(body), fileName + ' never calls the timer unguarded');
  });
});

test('AQ9: the readout is sent only to staff who add timing=1 to the address', () => {
  const ctx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'] });
  assert.strictEqual(ctx.getTaLoadTimingScript_(false, 900), '', 'Nothing is sent unless asked for');
  const script = ctx.getTaLoadTimingScript_(true, 900);
  assert(script.indexOf('<script id="uwLoadTimingScript">') === 0 && script.includes('window.UW_PAGE_BUILD_MS=900;'));

  ctx.doGet({ parameter: { view: 'launch', timing: '1' } });
  assert.strictEqual(ctx.served.templates[ctx.served.templates.length - 1].showTiming, true, 'Staff with timing=1');
  ctx.doGet({ parameter: { view: 'launch' } });
  assert.strictEqual(ctx.served.templates[ctx.served.templates.length - 1].showTiming, false, 'Staff without timing=1');
  const studentCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'student@uw.edu', staff: ['coordinator@uw.edu'] });
  studentCtx.doGet({ parameter: { view: 'apply', timing: '1' } });
  assert.strictEqual(studentCtx.served.templates[studentCtx.served.templates.length - 1].showTiming, false, 'Not for someone who is not staff');

  ['LaunchPage.html', 'WorkbenchPage.html'].forEach((fileName) => {
    const html = readApp(fileName);
    assert(html.includes('<?!= getTaLoadTimingScript_(showTiming, Date.now() - requestStartedAt) ?>\n</body>'), fileName + ' includes the readout last');
    assert(html.includes('if (window.uwShowLoadTiming) { window.UW_LAST_LOAD_DATA = d; window.uwShowLoadTiming(d.loadTiming, askedAt, arrivedAt, Date.now()); }'), fileName + ' hands over its clock readings');
  });
});

test('AQ9: the readout lists the page build, the wait, the server steps and the tab reads slowest first', () => {
  const ctx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'] });
  const script = ctx.getTaLoadTimingScript_(true, 850).replace('<script id="uwLoadTimingScript">', '').replace('</script>', '');
  const panel = { style: {} };
  const inserted = [];
  const stripNode = { nextSibling: null, parentNode: { insertBefore: (node) => { inserted.push(node); } } };
  const document = {
    getElementById: () => null,
    createElement: () => panel,
    querySelector: selector => (selector === '.uw-status-strip' ? stripNode : null),
    body: {}
  };
  const window = { performance: { timeOrigin: 1000 } };
  const sandbox = { window: window, document: document };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  window.uwShowLoadTiming({
    totalMs: 11900,
    marks: [{ label: 'Start-up and assignment status sync', ms: 1500 }, { label: 'Course forecast', ms: 4200 }],
    reads: [{ tab: 'Cycles', ms: 120, rows: 4 }, { tab: 'Audit_Log', ms: 2300, rows: 5120 }, { tab: 'Settings', ms: 0, rows: 22, reused: true }],
    opens: [{ label: 'Graduate Review', ms: 410, reused: false }, { label: 'Graduate Review', ms: 0, reused: true }]
  }, 1600, 14000, 14420);
  const lines = panel.textContent.split('\n');
  const lineFor = label => lines.find(line => line.indexOf('  ' + label) === 0) || '';
  assert.strictEqual(inserted.length, 1, 'The readout is placed under the status strip');
  assert(lineFor('Server builds the page').includes('850 ms'));
  assert(lineFor('Browser loads the page, up to asking for data').includes('600 ms'));
  assert(lineFor('Waiting for data (round trip)').includes('12,400 ms'));
  assert(lineFor('  of which server work').includes('11,900 ms'));
  assert(lineFor('Browser draws the page').includes('420 ms'));
  assert(lineFor('Course forecast').includes('4,200 ms'));
  assert(lineFor('Everything after the last step').includes('6,200 ms'), 'Time not covered by a step is shown, not hidden');
  assert(lines.findIndex(line => line.includes('Audit_Log')) < lines.findIndex(line => line.includes('Cycles ')), 'Slowest read first');
  assert(lineFor('Audit_Log').includes('2,300 ms') && lineFor('Audit_Log').includes('5120 rows'));
  assert(lineFor('All 3 tab reads together').includes('2,420 ms'));
  assert(lineFor('Settings').includes('(reused, not read again)'), 'A reused tab is marked');
  assert(lines.some(line => line.indexOf('  Graduate Review') === 0 && line.includes('410 ms')) && lines.some(line => line.includes('(reused, not opened again)')), 'Other spreadsheets are listed');
  assert(lines.some(line => line.indexOf('DATA SENT TO THE BROWSER: about ') === 0), 'The size of the data is shown');
});

test('AQ9: while a page loads, a tab is read with one call and gives exactly the rows the ordinary reader gives', () => {
  /* A stand-in spreadsheet that counts every call made to it. */
  function fakeSpreadsheet(tabs) {
    const calls = { count: 0, writes: 0 };
    const sheetFor = (name) => {
      const cells = tabs[name];
      const rowCount = () => (cells.length === 1 && cells[0].length === 1 && cells[0][0] === '' ? 0 : cells.length);
      const colCount = () => (rowCount() === 0 ? 0 : cells[0].length);
      const rangeOf = (row, col, rows, cols) => ({
        getValues: () => { calls.count++; return cells.slice(row - 1, row - 1 + rows).map(line => line.slice(col - 1, col - 1 + cols)); },
        setValues: (values) => {
          calls.count++;
          calls.writes++;
          values.forEach((line, r) => line.forEach((value, c) => {
            while (cells.length < row + r) cells.push([]);
            cells[row - 1 + r][col - 1 + c] = value;
          }));
          return { setFontWeight: () => ({ setBackground: () => {} }) };
        }
      });
      return {
        getLastRow: () => { calls.count++; return rowCount(); },
        getLastColumn: () => { calls.count++; return colCount(); },
        getRange: rangeOf,
        getDataRange: () => rangeOf(1, 1, Math.max(cells.length, 1), Math.max(cells[0].length, 1)),
        setFrozenRows: () => {}
      };
    };
    return {
      calls: calls,
      getSheetByName: (name) => { calls.count++; return tabs[name] ? sheetFor(name) : null; },
      insertSheet: (name) => { calls.count++; calls.writes++; tabs[name] = [['']]; return sheetFor(name); }
    };
  }
  function loadConfig(tabs) {
    const spreadsheet = fakeSpreadsheet(tabs);
    const sandbox = { console: console, module: { exports: {} }, SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, openById: () => spreadsheet } };
    vm.createContext(sandbox);
    vm.runInContext(readApp('Config.gs'), sandbox);
    /* Date cells must be dates of the script's own world, as they are in Apps Script. */
    Object.keys(tabs).forEach((name) => {
      tabs[name].forEach((line) => {
        line.forEach((value, index) => {
          if (value instanceof Date) line[index] = vm.runInContext('new Date(' + value.getTime() + ')', sandbox);
        });
      });
    });
    return { api: sandbox.module.exports, spreadsheet: spreadsheet, sandbox: sandbox };
  }
  const cyclesHeaders = cfg.SHEET_SCHEMAS_.Cycles;
  const cycleRow = cyclesHeaders.map((header, index) => (header === 'Cycle_ID' ? '2027-28' : (header === 'App_Due_Date' ? new Date('2027-02-12T08:00:00Z') : (index === 1 ? 'ACTIVE' : ''))));
  const blankRow = cyclesHeaders.map(() => '');
  const cases = {
    'a tab with rows, a Date cell and a wholly blank row': [cyclesHeaders.slice(), cycleRow, blankRow, cycleRow.map((value, index) => (index === 0 ? '2028-29' : value))],
    'a tab with only its header row': [cyclesHeaders.slice()],
    'a tab with a blank header cell among the columns': [cyclesHeaders.concat(['', 'Extra_Note']), cycleRow.concat(['under a blank header', 'kept'])],
    'an empty tab': [['']],
    'a tab missing a column the schema expects': [cyclesHeaders.slice(0, 5), cycleRow.slice(0, 5)]
  };
  Object.keys(cases).forEach((name) => {
    const cloneCells = () => cases[name].map(line => line.slice());
    const ordinary = loadConfig({ Cycles: cloneCells() });
    const ordinaryRows = ordinary.api.readTabObjects_('Cycles');
    const quick = loadConfig({ Cycles: cloneCells() });
    quick.api.uwLoadReadsStart_();
    const quickRows = quick.api.readTabObjects_('Cycles');
    quick.api.uwLoadReadsStop_();
    assert.strictEqual(JSON.stringify(quickRows), JSON.stringify(ordinaryRows), name + ': same rows either way');
    assert.strictEqual(quick.spreadsheet.calls.writes, ordinary.spreadsheet.calls.writes, name + ': the same repairs are made to the sheet');
  });

  const plain = loadConfig({ Cycles: cases['a tab with rows, a Date cell and a wholly blank row'].map(line => line.slice()) });
  plain.api.readTabObjects_('Cycles');
  const loading = loadConfig({ Cycles: cases['a tab with rows, a Date cell and a wholly blank row'].map(line => line.slice()) });
  loading.api.uwLoadReadsStart_();
  const firstRows = loading.api.readTabObjects_('Cycles');
  assert.strictEqual(plain.spreadsheet.calls.count, 6, 'The ordinary first read of a tab makes six calls to the spreadsheet');
  assert.strictEqual(loading.spreadsheet.calls.count, 2, 'During a page load it makes two');
  assert.strictEqual(firstRows[0].App_Due_Date, '2027-02-12T08:00:00.000Z', 'A Date cell is still returned as text');
  assert.strictEqual(firstRows[1]._rowNumber, 4, 'Row numbers still count the blank row that was skipped');
});

test('AQ9: Settings and Cycles are read once per page load, handed out as copies, and re-read after a write', () => {
  const tabs = {
    Cycles: [cfg.SHEET_SCHEMAS_.Cycles.slice(), cfg.SHEET_SCHEMAS_.Cycles.map((header, index) => (index === 0 ? '2027-28' : (index === 1 ? 'ACTIVE' : '')))],
    Applications: [cfg.SHEET_SCHEMAS_.Applications.slice(), cfg.SHEET_SCHEMAS_.Applications.map((header, index) => (index === 0 ? 'APP-1' : ''))]
  };
  let reads = 0;
  const sheetFor = name => ({
    getLastRow: () => tabs[name].length,
    getLastColumn: () => tabs[name][0].length,
    getRange: (row, col, rows, cols) => ({
      getValues: () => { reads++; return tabs[name].slice(row - 1, row - 1 + rows).map(line => line.slice(col - 1, col - 1 + cols)); },
      setValue: (value) => { tabs[name][row - 1][col - 1] = value; }
    }),
    getDataRange: () => ({ getValues: () => { reads++; return tabs[name].map(line => line.slice()); } })
  });
  const spreadsheet = { getSheetByName: name => (tabs[name] ? sheetFor(name) : null) };
  const sandbox = { console: console, module: { exports: {} }, SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, openById: () => spreadsheet } };
  vm.createContext(sandbox);
  vm.runInContext(readApp('Config.gs'), sandbox);
  const api = sandbox.module.exports;

  api.readTabObjects_('Cycles');
  api.readTabObjects_('Cycles');
  assert.strictEqual(reads, 3, 'Outside a page load every call reads the sheet again (header check once, then the data each time)');

  reads = 0;
  api.uwLoadReadsStart_();
  const first = api.readTabObjects_('Cycles');
  const second = api.readTabObjects_('Cycles');
  assert.strictEqual(reads, 1, 'During a page load Cycles is read once');
  first[0].Status = 'changed by one reader';
  assert.strictEqual(second[0].Status, 'ACTIVE', 'Each reader gets its own copy');
  assert.strictEqual(api.readTabObjects_('Cycles')[0].Status, 'ACTIVE', 'A change made by a reader does not reach the next one');

  api.readTabObjects_('Applications');
  api.readTabObjects_('Applications');
  assert.strictEqual(reads, 3, 'Other tabs are read from the sheet every time, so they are never out of date');

  reads = 0;
  api.getTab_('Cycles').getRange(2, 2, 1, 1).setValue('DRY_RUN');
  assert.strictEqual(api.readTabObjects_('Cycles')[0].Status, 'DRY_RUN', 'After something takes the sheet to write to it, the tab is read again');
  assert.strictEqual(reads, 1);

  api.uwLoadReadsStop_();
  reads = 0;
  api.readTabObjects_('Cycles');
  api.readTabObjects_('Cycles');
  assert.strictEqual(reads, 2, 'After the page load nothing is kept');
});

test('AQ9: the page-load mode is always switched off again, even when the load fails', () => {
  [['LaunchService.gs', 'getLaunchDashboardData', 'buildLaunchDashboardData_'], ['StudentAppService.gs', 'getWorkbenchData', 'buildWorkbenchData_']].forEach(([fileName, outer, inner]) => {
    const source = readApp(fileName);
    const wrapper = source.slice(source.indexOf('function ' + outer + '(cycleId) {')).split('\n}\n')[0];
    assert(wrapper.includes("if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();"), outer + ' switches the mode on');
    assert(/try \{\s+return \w+\(cycleId\);\s+\} finally \{\s+if \(typeof uwLoadReadsStop_ === 'function'\) uwLoadReadsStop_\(\);\s+\}/.test(wrapper), outer + ' switches it off in a finally');
    const calls = [];
    const sandbox = { uwLoadReadsStart_: () => calls.push('start'), uwLoadReadsStop_: () => calls.push('stop') };
    sandbox[inner] = () => { calls.push('load'); throw new Error('sheet problem'); };
    vm.createContext(sandbox);
    vm.runInContext(wrapper + '\n}', sandbox);
    assert.throws(() => sandbox[outer]('2027-28'), /sheet problem/);
    assert.strictEqual(calls.join(' '), 'start load stop', outer + ': the error still reaches the page, and the mode is off');
  });
});

test('AQ9: another spreadsheet is opened once per page load and each opening is timed', () => {
  let opened = 0;
  const sandbox = { console: console, module: { exports: {} }, SpreadsheetApp: { openById: (id) => { opened++; return { id: id }; } } };
  vm.createContext(sandbox);
  vm.runInContext(readApp('Config.gs'), sandbox);
  const api = sandbox.module.exports;
  api.uwOpenSpreadsheet_('gr-id', 'Graduate Review');
  api.uwOpenSpreadsheet_('gr-id', 'Graduate Review');
  assert.strictEqual(opened, 2, 'Outside a page load every call opens the spreadsheet');

  opened = 0;
  api.uwLoadReadsStart_();
  api.uwTimingStart_();
  const first = api.uwOpenSpreadsheet_('gr-id', 'Graduate Review');
  const again = api.uwOpenSpreadsheet_('gr-id', 'Graduate Review');
  api.uwOpenSpreadsheet_('eval-id', 'TA Evaluations');
  assert.strictEqual(opened, 2, 'Two different spreadsheets, each opened once');
  assert.strictEqual(first, again);
  const report = api.uwTimingReport_();
  assert.strictEqual(report.opens.map(open => open.label + (open.reused ? ' reused' : '')).join(' | '), 'Graduate Review | Graduate Review reused | TA Evaluations');
  api.uwLoadReadsStop_();
  api.uwOpenSpreadsheet_('gr-id', 'Graduate Review');
  assert.strictEqual(opened, 3, 'Nothing is kept after the page load');

  [['LaunchService.gs', 2], ['StudentAppService.gs', 2], ['FacultyUpdateService.gs', 1], ['EvaluationBridge.gs', 3]].forEach(([fileName, expected]) => {
    const count = readApp(fileName).split("(typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(").length - 1;
    assert.strictEqual(count, expected, fileName + ' opens other spreadsheets through the shared opener on the load path');
  });
});

// ---------------------------------------------------------------------------
// AQ6: the Advanced choice is remembered per person
// ---------------------------------------------------------------------------
test('AQ6: the choice is stored per address, and only staff can set it from a link', () => {
  const store = fakePropertyStore();
  const shell = loadShell();
  shell.PropertiesService = { getScriptProperties: () => store };
  assert.strictEqual(shell.uwShellReadAdvanced_('Someone@UW.edu'), false, 'Off until chosen');
  assert.strictEqual(shell.uwShellWriteAdvanced_('Someone@UW.edu', true), true);
  assert.strictEqual(store.values['UW_ADVANCED_someone@uw.edu'], '1', 'Keyed by the lower-case address');
  assert.strictEqual(shell.uwShellReadAdvanced_('someone@uw.edu'), true);
  assert.strictEqual(shell.uwShellReadAdvanced_('other@uw.edu'), false, 'One person\'s choice does not affect another');
  shell.uwShellWriteAdvanced_('someone@uw.edu', false);
  assert.strictEqual(Object.keys(store.values).length, 0, 'Turning it off removes the entry');
  assert.strictEqual(shell.uwShellWriteAdvanced_('', true), false, 'No address, nothing stored');

  assert.strictEqual(shell.uwShellAdvancedFromLink_('someone@uw.edu', '1', true), true, 'A staff link turns it on');
  assert.strictEqual(store.values['UW_ADVANCED_someone@uw.edu'], '1');
  assert.strictEqual(shell.uwShellAdvancedFromLink_('someone@uw.edu', '0', true), false, 'A staff link turns it off');
  assert.strictEqual(shell.uwShellAdvancedFromLink_('someone@uw.edu', 'yes', true), false, 'Anything but 1 or 0 is ignored');
  assert.strictEqual(shell.uwShellAdvancedFromLink_('student@uw.edu', '1', false), false, 'A link cannot turn it on for someone who is not staff');
  assert.strictEqual(Object.keys(store.values).length, 0);
});

test('AQ6: the banner shows the remembered choice and marks links to the other app with it', () => {
  const shell = loadShell();
  const onInTa = shell.uwShellBarHtml_(Object.assign({}, SAMPLE_MODEL, { thisApp: 'ta', advancedOn: true }));
  assert(onInTa.includes('aria-pressed="true"') && onInTa.includes('<span class="uw-adv-lbl">Advanced: On</span>'));
  assert(onInTa.includes('href="https://example.test/gr/exec?view=roster&amp;adv=1" target="_top" data-other-app="1"'), 'Graduate Review links carry adv=1');
  assert(onInTa.includes('href="https://example.test/ta/exec?view=launch&amp;cycle=2027-28" target="_top" data-tip='), 'Links inside TA Allocation carry no flag');
  assert.strictEqual(onInTa.split('data-other-app="1"').length - 1, 4, 'Four links go to Graduate Review');

  const offInGr = shell.uwShellBarHtml_(Object.assign({}, SAMPLE_MODEL, { thisApp: 'gr', activeView: 'roster', advancedOn: false }));
  assert(offInGr.includes('aria-pressed="false"') && offInGr.includes('<span class="uw-adv-lbl">Advanced</span>'));
  assert(offInGr.includes('?view=workbench&amp;cycle=2027-28&amp;adv=0" target="_top" data-other-app="1"'), 'TA Allocation links carry adv=0');
  assert(offInGr.includes('href="https://example.test/gr/exec?view=release" target="_top" data-tip='), 'Links inside Graduate Review carry no flag');
});

test('AQ6: clicking the switch changes the view, updates links to the other app and asks the server to remember', () => {
  const shell = loadShell();
  const stored = {};
  const link = { href: 'https://example.test/gr/exec?view=roster&adv=0', getAttribute: () => link.href, setAttribute: (name, value) => { link.href = value; } };
  const saved = [];
  const classNames = [];
  const browser = {
    sessionStorage: { setItem: (key, value) => { stored[key] = value; } },
    document: {
      body: { classList: { contains: name => classNames.indexOf(name) !== -1 } },
      querySelectorAll: () => [link]
    },
    google: { script: { run: { withFailureHandler: () => ({ uwSaveAdvancedPreference: (on) => { saved.push(on); } }) } } }
  };
  browser.window = browser;
  browser.uwSetAdvancedMode = (on) => { if (on) classNames.push('uw-advanced-on'); else classNames.length = 0; };
  vm.createContext(browser);
  vm.runInContext(shell.uwShellBarScript_(true), browser);
  assert.strictEqual(stored.uw_anthro_advanced_mode, '1', 'The remembered choice is handed to the page start-up code');

  browser.uwShellToggleAdvanced();
  assert.strictEqual(classNames.indexOf('uw-advanced-on') !== -1, true, 'The view changes');
  assert.strictEqual(link.href, 'https://example.test/gr/exec?view=roster&adv=1', 'The link now carries adv=1');
  assert.strictEqual(saved.join(','), 'true', 'The server is asked to remember');

  browser.uwShellToggleAdvanced();
  assert.strictEqual(link.href, 'https://example.test/gr/exec?view=roster&adv=0');
  assert.strictEqual(saved.join(','), 'true,false');

  const offScript = shell.uwShellBarScript_(false);
  assert(offScript.includes('sessionStorage.setItem("uw_anthro_advanced_mode","0")'), 'A remembered "off" is handed over too');
});

test('AQ6: TA Allocation saves the choice for staff only, and reads it from a Graduate Review link', () => {
  const staffCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'advisor@uw.edu', staff: ['advisor@uw.edu'] });
  assert.strictEqual(staffCtx.uwSaveAdvancedPreference(true), true);
  assert.strictEqual(staffCtx.store.values['UW_ADVANCED_advisor@uw.edu'], '1');
  const bar = staffCtx.renderTaAdminNav_('launch', 'advisor@uw.edu', '2027-28', '2027-28');
  assert(bar.includes('aria-pressed="true"'), 'The next page opens with Advanced on');
  assert.strictEqual(staffCtx.uwSaveAdvancedPreference('true'), false, 'Only a real true turns it on');

  const studentCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'student@uw.edu', staff: ['advisor@uw.edu'] });
  assert.throws(() => studentCtx.uwSaveAdvancedPreference(true), /Only staff/);
  assert.strictEqual(Object.keys(studentCtx.store.values).length, 0);

  const linkCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'advisor@uw.edu', staff: ['advisor@uw.edu'] });
  linkCtx.doGet({ parameter: { view: 'workbench', adv: '1' } });
  assert.strictEqual(linkCtx.store.values['UW_ADVANCED_advisor@uw.edu'], '1', 'adv=1 on a link is remembered');
  linkCtx.doGet({ parameter: { view: 'workbench' } });
  assert.strictEqual(linkCtx.store.values['UW_ADVANCED_advisor@uw.edu'], '1', 'A link without the flag changes nothing');
});

// ---------------------------------------------------------------------------
// AQ7: where the bare app address goes, and the way back for staff
// ---------------------------------------------------------------------------
test('AQ7: the bare app address opens Launch for staff and the ASE Document page for everyone else', () => {
  const staffCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'] });
  staffCtx.doGet({ parameter: {} });
  assert.strictEqual(staffCtx.served.templates[0].file, 'LaunchPage');
  staffCtx.doGet({ parameter: { view: 'ase-doc' } });
  assert.strictEqual(staffCtx.served.templates[1].file, 'AseDocPage', 'Staff can still open the ASE Document page by name');

  const studentCtx = loadTaWebApp(TA_SETTINGS, { viewer: 'student@uw.edu', staff: ['coordinator@uw.edu'] });
  studentCtx.doGet({ parameter: {} });
  assert.strictEqual(studentCtx.served.templates[0].file, 'AseDocPage');
  studentCtx.doGet({});
  assert.strictEqual(studentCtx.served.templates[1].file, 'AseDocPage', 'No parameters at all is the same');
});

test('AQ7: pages for students and instructors give staff one link back to Launch', () => {
  const ctx = loadTaWebApp(TA_SETTINGS, { viewer: 'coordinator@uw.edu', staff: ['coordinator@uw.edu'] });
  const strip = ctx.renderTaStaffBack_(true);
  assert(strip.includes('id="uwStaffBack"') && strip.includes('You are signed in as staff.'));
  assert(strip.includes('<a href="https://example.test/ta/exec?view=launch" target="_top"') && strip.includes('Back to Launch</a>'));
  assert.strictEqual(ctx.renderTaStaffBack_(false), '', 'Students and instructors see nothing extra');

  ['AseDocPage.html', 'StudentApplyPage.html', 'FacultyUpdatePage.html'].forEach((fileName) => {
    const html = readApp(fileName);
    assert.strictEqual(html.split('<?!= renderTaStaffBack_(isAdmin) ?>').length - 1, 1, fileName + ' draws the strip once');
    const beforeStrip = html.slice(html.indexOf('<body'), html.indexOf('<?!= renderTaStaffBack_(')).replace(/<\?=[\s\S]*?\?>/g, '');
    assert(/^<body[^>]*>\s*$/.test(beforeStrip), fileName + ': the strip is the first thing in the body');
  });
});

console.log('');
if (failed > 0) {
  console.error(failed + ' WAVE AQ TEST(S) FAILED, ' + passed + ' passed.');
  process.exit(1);
}
console.log('ALL ' + passed + ' WAVE AQ TESTS PASSED.');
