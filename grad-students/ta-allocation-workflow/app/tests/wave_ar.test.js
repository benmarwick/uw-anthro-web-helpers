/**
 * Wave AR Verification Suite: names and wording.
 *
 * Part 1 covers Launch and the ASE Document Editor:
 *   - AR1: "cycle" reads "academic year"; a year whose id ends in -DRYRUN is a "test academic year"
 *   - AR2: page names (Launch, Workbench, ASE Document Editor, Students, Advising To-Dos, Roster, Release, Annual Review)
 *   - AR3: tab names, column names and setting names show only in the Advanced view
 *   - AR4: status codes read as plain labels from the shared map
 *   - AR5: other pages quote Launch's new labels
 *
 * Run: node ta-allocation-workflow/app/tests/wave_ar.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');
const gradReviewAppDir = path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app');
const cfg = require(path.join(appDir, 'Config.gs'));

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

/** WebApp.gs of TA Allocation, run with the few helpers it needs. */
function loadTaWebApp(settings) {
  const ctx = {
    console: console,
    CONFIG: cfg.CONFIG,
    getSettings_: () => settings,
    getActiveUserEmail_: () => '',
    isAdminEmail_: () => false,
    parseUwEmailList_: cfg.parseUwEmailList_,
    UW_QUARTER_CALENDAR_: cfg.UW_QUARTER_CALENDAR_,
    readTabObjects_: () => [],
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('WebApp.gs'), ctx);
  return ctx;
}

/** The text of one function in a page, found by its first line and cut at the closing brace at the same indent. */
function extractFunction(source, firstLine) {
  const start = source.indexOf(firstLine);
  assert(start !== -1, 'Function not found: ' + firstLine);
  const indent = firstLine.match(/^\s*/)[0];
  const end = source.indexOf('\n' + indent + '}\n', start);
  assert(end !== -1, 'End of function not found: ' + firstLine);
  return source.slice(start, end + indent.length + 2);
}

// ---------------------------------------------------------------------------------------------
// The text a person can read on a page: text between tags, the attributes people see, and the
// quoted text in scripts (with any HTML inside it reduced to its words and visible attributes).
// ---------------------------------------------------------------------------------------------

const VISIBLE_ATTRIBUTE = /\b(?:title|data-tip|data-tip-adv|placeholder|aria-label|alt)="([^"]*)"/g;

function quotedPieces(line) {
  const found = [];
  const pattern = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
  let match;
  while ((match = pattern.exec(line))) found.push(match[1] || match[2] || match[3] || '');
  return found;
}

function visibleAttributes(text) {
  const found = [];
  let match;
  VISIBLE_ATTRIBUTE.lastIndex = 0;
  while ((match = VISIBLE_ATTRIBUTE.exec(text))) found.push(match[1]);
  return found;
}

function withoutTags(text) {
  return text
    .replace(/<\?[\s\S]*?\?>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/<[^>]*$/, ' ')
    .replace(/^[^<>]*>/, ' ');
}

function looksLikeWords(piece) {
  if (!/[A-Za-z]{2}/.test(piece)) return false;
  if (/^[\w.#-]+$/.test(piece) && !/^[A-Z][a-z]+$/.test(piece)) return false;
  return true;
}

/** [{ line, text, source }] for every readable piece of a page. */
function visiblePieces(fileName) {
  const lines = readApp(fileName).split('\n');
  const pieces = [];
  let inScript = false;
  let inStyle = false;
  lines.forEach((line, index) => {
    if (/<style[\s>]/.test(line)) inStyle = true;
    if (/<\/style>/.test(line)) { inStyle = false; return; }
    if (inStyle) return;
    const scriptOpens = /<script[\s>]/.test(line);
    const scriptCloses = /<\/script>/.test(line);
    let found = [];
    if (inScript && !scriptOpens) {
      const code = line.replace(/^\s*(\/\/|\*|\/\*).*$/, '');
      quotedPieces(code).forEach((piece) => {
        found = found.concat(visibleAttributes(piece));
        found.push(withoutTags(piece));
      });
    } else {
      found = visibleAttributes(line).concat([withoutTags(line)]);
    }
    if (scriptOpens && !scriptCloses) inScript = true;
    if (scriptCloses) inScript = false;
    found.filter(looksLikeWords).forEach((text) => pieces.push({ line: index + 1, text: text.trim(), source: line }));
  });
  return pieces;
}

/** The pieces of a page that match a pattern, less the ones an allow rule lets through. */
function leftovers(fileName, pattern, allow) {
  return visiblePieces(fileName)
    .filter((piece) => pattern.test(piece.text))
    .filter((piece) => !(allow || []).some((rule) => rule(piece)))
    .map((piece) => fileName + ':' + piece.line + ': ' + piece.text.slice(0, 140));
}

function assertNone(found, message) {
  assert.strictEqual(found.length, 0, message + '\n' + found.join('\n'));
}

const PART_1_PAGES = ['LaunchPage.html', 'CurationPage.html'];

// Text that only the Advanced view shows may name a tab, a column or a setting.
const ADVANCED_ONLY_MARKS = ['uw-adv-only', 'data-tip-adv', 'advancedTip', 'advNote('];
// Lines inside a block that is Advanced-only as a whole, named by the words that identify them.
const ADVANCED_ONLY_LINES = [
  'Settings: <code>GPC_NAME</code>',               // coordinator identity panel on Launch
  'their <code>Config.gs</code> files',            // handoff note in the same panel
  'Ranked_Applicants_Manual_Edit',                 // hand-edited assignments import, test academic year only
  '(the <code>ASE_Versions</code> tab)'            // criteria catalog card in the editor
];
function isAdvancedOnly(piece) {
  return ADVANCED_ONLY_MARKS.concat(ADVANCED_ONLY_LINES).some((mark) => piece.source.includes(mark));
}
// The second argument of tipAttrs(text, advancedText) is shown in the Advanced view only.
function isAdvancedTipArgument(piece) {
  return piece.source.includes('tipAttrs(') && piece.source.includes(", '" + piece.text + "')");
}
// A tab whose own name holds the word "cycle", named in Advanced-only text.
function isCycleTabName(piece) {
  const namesTheTab = /\bCycles\s+tabs?\b|Cycle_Snapshots/.test(piece.text);
  return namesTheTab && (isAdvancedOnly(piece) || isAdvancedTipArgument(piece));
}
// Part of a tag that carries on from the piece before it, such as " data-cycle-id=".
function isAttributeName(piece) {
  return /^"?\s*[\w-]+="?$/.test(piece.text);
}
function isAddressPart(piece) {
  return /[?&](cycle|view)=/.test(piece.text);
}

console.log('Wave AR: names and wording');

// ---------------------------------------------------------------------------------------------
// AR1: academic year, and the test academic year
// ---------------------------------------------------------------------------------------------

test('AR1: a year id ending in -DRYRUN reads "(test)" on the server and in the browser', () => {
  const ctx = loadTaWebApp({ ACTIVE_CYCLE_ID: '2027-28' });
  assert.strictEqual(ctx.uwShellYearName_('2027-28'), '2027-28');
  assert.strictEqual(ctx.uwShellYearName_('2027-28-DRYRUN'), '2027-28 (test)');
  assert.strictEqual(ctx.uwShellYearName_('2027-28-dryrun'), '2027-28 (test)');
  assert.strictEqual(ctx.uwShellYearName_(''), '');
  assert.strictEqual(ctx.uwShellYearName_(null), '');

  const browser = { window: {}, document: { body: { classList: { contains: () => false } } } };
  const barScript = ctx.uwShellBarScript_({ taBase: '', gprBase: '' });
  const code = barScript.replace(/^<script[^>]*>/, '').replace(/<\/script>\s*$/, '');
  assert(code.includes('window.uwYearName=function(yearId){'), 'The bar script defines window.uwYearName');
  const start = code.indexOf('window.uwYearName=function(yearId){');
  const end = code.indexOf('window.uwShellReplaceStatusStrip=', start);
  vm.createContext(browser);
  vm.runInContext(code.slice(start, end), browser);
  assert.strictEqual(browser.window.uwYearName('2027-28-DRYRUN'), '2027-28 (test)');
  assert.strictEqual(browser.window.uwYearName('2028-29'), '2028-29');
  assert.strictEqual(browser.window.uwYearName(undefined), '');
});

test('AR1: the status strip says "Test academic year" for a test year and keeps the other two wordings', () => {
  const ctx = loadTaWebApp({ ACTIVE_CYCLE_ID: '2027-28' });
  assert.strictEqual(ctx.taStripYearText_('2027-28', false), 'Academic year 2027-28');
  assert.strictEqual(ctx.taStripYearText_('2028-29', true), 'Planning academic year 2028-29');
  assert.strictEqual(ctx.taStripYearText_('2027-28-DRYRUN', false), 'Test academic year 2027-28');
  assert.strictEqual(ctx.taStripYearText_('2027-28-DRYRUN', true), 'Test academic year 2027-28');
  assert.strictEqual(ctx.taStripYearText_('', false), '');

  const testYear = ctx.taStatusStripModel_({ ACTIVE_CYCLE_ID: '2027-28-DRYRUN' }, '2027-28-DRYRUN', '2027-28-DRYRUN', []);
  assert.strictEqual(testYear.yearText, 'Test academic year 2027-28');
  const liveYear = ctx.taStatusStripModel_({ ACTIVE_CYCLE_ID: '2027-28' }, '2027-28', '2027-28', []);
  assert.strictEqual(liveYear.yearText, 'Academic year 2027-28');
  const planningYear = ctx.taStatusStripModel_({ ACTIVE_CYCLE_ID: '2027-28' }, '2028-29', '2027-28', []);
  assert.strictEqual(planningYear.yearText, 'Planning academic year 2028-29');
});

test('AR1: the other-year notice speaks of academic years and escapes the ids it shows', () => {
  const ctx = loadTaWebApp({ ACTIVE_CYCLE_ID: '2027-28', APP_URL: 'https://example.test/ta/exec' });
  const notice = ctx.renderTaAdminNav_('launch', 'someone@uw.edu', '2028-29', '2027-28');
  assert(notice.includes('you are looking at academic year <strong>2028-29</strong>'));
  assert(notice.includes('Students and faculty currently see <strong>2027-28</strong>, the live academic year.'));
  assert(notice.includes('Go to the live academic year (2027-28)</a>'));
  assert(!/Viewing cycle|active cycle/.test(notice));

  const testYear = ctx.renderTaAdminNav_('launch', 'someone@uw.edu', '2027-28-DRYRUN', '2027-28');
  assert(testYear.includes('academic year <strong>2027-28 (test)</strong>'));

  const odd = ctx.renderTaAdminNav_('launch', 'someone@uw.edu', '<b>x</b>', '2027-28');
  assert(!odd.includes('<strong><b>x</b></strong>'), 'A year id is never written into the page as markup');
  assert(odd.includes('&lt;b&gt;x&lt;/b&gt;'));
});

test('AR1: Launch and the ASE Document Editor never say "cycle" or "dry run" to the reader', () => {
  PART_1_PAGES.forEach((fileName) => {
    assertNone(leftovers(fileName, /\bcycles?\b/i, [isAddressPart, isCycleTabName, isAttributeName]), fileName + ' still says "cycle"');
    assertNone(
      leftovers(fileName, /dry[- ]?run/i, [(piece) => isAdvancedOnly(piece) && /-DRYRUN/.test(piece.text)]),
      fileName + ' still says "dry run"'
    );
  });
});

test('AR1: Launch shows a year id through yearName wherever it writes one into a sentence', () => {
  const html = readApp('LaunchPage.html');
  const rawUses = html.split('\n')
    .map((line, index) => ({ line: index + 1, text: line }))
    .filter((row) => /esc\(cid\)|esc\(d\.cycle\.Cycle_ID\)|esc\(viewingCycle\)|esc\(dryCycleId\)|esc\(activePortalCid\)/.test(row.text))
    .map((row) => 'LaunchPage.html:' + row.line + ': ' + row.text.trim().slice(0, 120));
  assertNone(rawUses, 'A year id is written into the page without yearName');

  const script = html.slice(html.indexOf('    function tipAttrs(text, advancedText) {'));
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(extractFunction(script, '    function yearName(yearId) {'), ctx);
  assert.strictEqual(ctx.yearName('2027-28-DRYRUN'), '2027-28-DRYRUN', 'Without the shared helper the id is shown as it is');
  ctx.uwYearName = (yearId) => 'year ' + yearId;
  assert.strictEqual(ctx.yearName('2027-28'), 'year 2027-28', 'With the shared helper its words are used');
});

// ---------------------------------------------------------------------------------------------
// AR2: page names
// ---------------------------------------------------------------------------------------------

test('AR2: Launch and the ASE Document Editor use the agreed page names', () => {
  const launch = readApp('LaunchPage.html');
  assert(launch.includes('<title>MyAnthGrad — TA Allocation — UW Anthropology</title>'));
  assert(/<h1[^>]*>MyAnthGrad<span id="hdrCycle" hidden>/.test(launch), 'The MyAnthGrad heading is the page name');
  const editor = readApp('CurationPage.html');
  assert(editor.includes('<title>ASE Document Editor — TA Allocation — UW Anthropology</title>'));
  assert(/<h1[^>]*>ASE Document Editor<span id="hdrCycle" hidden>/.test(editor));

  const oldNames = /Launch Control Center|Status Dashboard|Curation Console|GPC Curation|Allocation Workbench|Graduate Student Directory|Unified Profiles|GPA Meeting To-Do|Master Spreadsheet|Graduate Progress Review|Program Stage \(GPC Review\)|Review &amp; Release Queue|Roster &amp; Course Feedback Setup/;
  PART_1_PAGES.forEach((fileName) => {
    assertNone(leftovers(fileName, oldNames), fileName + ' still uses an old page or spreadsheet name');
    assertNone(leftovers(fileName, /\bGSA\b|\bGPA\b|[Aa]dministrator/), fileName + ' still says GPA, GSA or administrator');
  });
});

test('AR2: Launch names the other pages as the banner does', () => {
  const launch = readApp('LaunchPage.html');
  [
    "{ label: 'Workbench', url: wbUrlForCycle, tag: 'Staff page', routine: true }",
    "{ label: 'ASE Document Editor', url: appUrl + '?view=curation', tag: 'Staff page', routine: true }",
    "{ label: 'Students', url: appUrl + '?view=student-profile', tag: 'Staff page', routine: true }",
    "{ label: 'Advising To-Dos', url: res.gpaTodosUrl || (appUrl + '?view=gpa-todos'), tag: 'Staff page' }",
    "{ label: 'Roster (Graduate Review)', url: res.gradReviewRosterUrl, tag: 'Staff page' }",
    '>Open Annual Review ↗</a>',
    '>Open Roster ↗</a>',
    '>Open Release ↗</a>',
    '>Open ASE Document Editor →</a>'
  ].forEach((token) => assert(launch.includes(token), 'LaunchPage.html is missing: ' + token));
});

test('AR2: the task text Launch gets from the server uses the new names', () => {
  const service = readApp('LaunchService.gs');
  const quoted = service.split('\n')
    .map((line, index) => ({ line: index + 1, pieces: quotedPieces(line.replace(/^\s*(\/\/|\*|\/\*).*$/, '')) }))
    .reduce((all, row) => all.concat(row.pieces.map((text) => ({ line: row.line, text: text }))), []);
  const oldNames = /Allocation Workbench|GPC Curation|Curation Console|Launch Control Center|Graduate Progress Review|the companion|Faculty Update [Pp]ortal|Open Portal|Cycle Complete/;
  const found = quoted.filter((piece) => oldNames.test(piece.text)).map((piece) => 'LaunchService.gs:' + piece.line + ': ' + piece.text.slice(0, 120));
  assertNone(found, 'LaunchService.gs still sends an old name to Launch');

  // "cycle" stays in what is written to the spreadsheet (setting notes, the audit log) and in the email draft.
  const keptCycle = [
    'Per-cycle manual In-Progress / Idle / Completed overrides',
    'Canonical per-cycle backup of custom schedule and contract start dates',
    'Active academic cycle ID served by student, faculty, and ASE portals'
  ];
  const cycleWords = quoted
    .filter((piece) => /\b[Cc]ycles?\b/.test(piece.text) && / /.test(piece.text))
    .filter((piece) => !/[?&]cycle=/.test(piece.text))
    .filter((piece) => !keptCycle.some((kept) => piece.text.includes(kept)))
    .map((piece) => 'LaunchService.gs:' + piece.line + ': ' + piece.text.slice(0, 120));
  assertNone(cycleWords, 'LaunchService.gs still says "cycle" in a sentence');
});

// ---------------------------------------------------------------------------------------------
// AR3: tab, column and setting names only in the Advanced view
// ---------------------------------------------------------------------------------------------

test('AR3: a tooltip can carry extra words that show in the Advanced view only', () => {
  const ctx = loadTaWebApp({ ACTIVE_CYCLE_ID: '2027-28' });
  const common = ctx.getTaUiCommonScript_();
  const code = common.replace(/^<script[^>]*>/, '').replace(/<\/script>\s*$/, '');
  new vm.Script(code);
  assert(code.includes('var advTxt=el.getAttribute("data-tip-adv");'));
  assert(code.includes('if(advTxt&&document.body.classList.contains("uw-advanced-on"))txt=txt+"\\n\\n"+advTxt;'));

  // Run the page's own show() with a stand-in element, once with Advanced off and once with it on.
  const showStart = code.indexOf('function show(el,ev){');
  const showEnd = code.indexOf('function hide(){', showStart);
  assert(showStart !== -1 && showEnd > showStart, 'The tooltip show() function is in the page script');
  let advancedOn = false;
  const tooltip = { textContent: '', classList: { add: () => {} } };
  const element = {
    getAttribute: (name) => ({ 'data-tip': 'Plain words', 'data-tip-adv': 'Setting: X' })[name] || null,
    setAttribute: () => {},
    getBoundingClientRect: () => ({})
  };
  const browser = {
    tip: tooltip,
    activeEl: null,
    position: () => {},
    document: { body: { classList: { contains: (name) => name === 'uw-advanced-on' && advancedOn } } }
  };
  vm.createContext(browser);
  vm.runInContext(code.slice(showStart, showEnd), browser);
  browser.show(element, null);
  assert.strictEqual(tooltip.textContent, 'Plain words', 'Advanced off: only the plain words show');
  advancedOn = true;
  browser.show(element, null);
  assert.strictEqual(tooltip.textContent, 'Plain words\n\nSetting: X', 'Advanced on: the extra words follow a blank line');

  const launch = readApp('LaunchPage.html');
  const script = launch.slice(launch.indexOf('    function tipAttrs(text, advancedText) {'));
  const page = { esc: (text) => String(text).replace(/"/g, '&quot;') };
  vm.createContext(page);
  vm.runInContext(extractFunction(script, '    function tipAttrs(text, advancedText) {'), page);
  assert.strictEqual(page.tipAttrs('Plain words'), ' data-tip="Plain words" aria-label="Plain words"');
  assert.strictEqual(
    page.tipAttrs('Plain words', 'Setting: X'),
    ' data-tip="Plain words" data-tip-adv="Setting: X" aria-label="Plain words"'
  );
});

test('AR3: a message can add words in the Advanced view only', () => {
  const ctx = loadTaWebApp({ ACTIVE_CYCLE_ID: '2027-28' });
  const code = ctx.uwShellBarScript_({ taBase: '', gprBase: '' }).replace(/^<script[^>]*>/, '').replace(/<\/script>\s*$/, '');
  const start = code.indexOf('window.uwAdvNote=function(text){');
  const end = code.indexOf('window.uwShellReplaceStatusStrip=', start);
  assert(start !== -1 && end > start);
  let advancedOn = false;
  const browser = { window: {}, document: { body: { classList: { contains: (name) => name === 'uw-advanced-on' && advancedOn } } } };
  vm.createContext(browser);
  vm.runInContext(code.slice(start, end), browser);
  assert.strictEqual(browser.window.uwAdvNote('Setting: X'), '');
  advancedOn = true;
  assert.strictEqual(browser.window.uwAdvNote('Setting: X'), ' Setting: X');
});

test('AR3: Launch and the ASE Document Editor name a tab, column or setting only in the Advanced view', () => {
  const technicalNames = new RegExp('\\b(' + [
    'SAFE_MODE_EMAIL_ONLY', 'ACTIVE_CYCLE_ID', 'PART1_DOC_ID', 'STEP_DAYS_BEFORE_END',
    'GPC_NAME', 'GPC_EMAIL', 'ADVISOR_EMAIL', 'ADMIN_EMAILS',
    'Ranked_Applicants', 'Ranked_Applicants_Manual_Edit', 'Student_Funding_Ledger', 'Incoming_Students',
    'TA_Evaluations', 'TA_Evaluations_SafeMode', 'Cycle_Snapshots', 'Criteria_Catalog', 'Course_Criteria_Map',
    'ASE_Versions', 'Feedback_Records', 'Feedback_Requests', 'Course_Feedback', 'CF_Schedule',
    'Token_Expiry', 'Contract_Start_Date', 'Published_Version', 'Eval_ID', 'Eval_Status'
  ].join('|') + ')\\b|\\bConfig\\.gs\\b|Settings tab|Cycles tab|Drive v3|\\bOCR\\b|tokenized|Pass 1B|Apps Script|\\?view=');
  PART_1_PAGES.forEach((fileName) => {
    assertNone(
      leftovers(fileName, technicalNames, [isAdvancedOnly, isAdvancedTipArgument, isAddressPart]),
      fileName + ' names a tab, column, setting or internal detail outside the Advanced view'
    );
  });
});

test('AR3: the errors and warnings the evaluation and ranking code sends to Launch are in plain words', () => {
  const oldWords = /\bcycle\b|DRY_RUN|[Dd]ry-?[Rr]un|TA_Evaluations\b|TA_Email|Instructor_Email|Cycles tab|=TRUE|=FALSE|\b(PROPOSED|NOT_STARTED|OFFER_SENT|READY_TO_NOTIFY|CHANGE_PENDING)\b/;
  // A missing-setup error names its setting in brackets, because only a maintainer can fix it.
  const setupNote = '(setting TA_EVAL_SPREADSHEET_ID)';
  ['EvaluationBridge.gs', 'SheetAdmin.gs'].forEach((fileName) => {
    const found = readApp(fileName).split('\n')
      .map((line, index) => ({ line: index + 1, text: line.trim() }))
      .filter((row) => /^(if \(.*\) )?throw new Error\('|^blockers\.push\(|^warnings\.push\(/.test(row.text))
      .filter((row) => oldWords.test(quotedPieces(row.text).join(' ').replace(setupNote, '')))
      .map((row) => fileName + ':' + row.line + ': ' + row.text.slice(0, 140));
    assertNone(found, fileName + ' sends an old term or a column name to the page');
  });

  const promoteChecks = readApp('LegacyDryRunImporter.gs');
  assert(promoteChecks.includes("error: '\"' + fromId + '\" is not a test academic year (its id must end in -DRYRUN).'"));
  assert(promoteChecks.includes("' assignment(s), so the test academic year was not promoted over them.'"));
  assert(!promoteChecks.includes('Pass overwriteExisting: true'), 'A message never tells the reader to pass a code option');
});

// ---------------------------------------------------------------------------------------------
// AR4: status codes read as plain labels
// ---------------------------------------------------------------------------------------------

test('AR4: the shared map has labels for the evaluation and funding codes Launch shows', () => {
  const ctx = loadTaWebApp({ ACTIVE_CYCLE_ID: '2027-28' });
  const labels = ctx.uwShellStatusLabels_();
  assert.strictEqual(labels.PROF_EVAL_PENDING, 'Awaiting instructor evaluation');
  assert.strictEqual(labels.TA_RESPONSE_PENDING, 'Awaiting TA response');
  assert.strictEqual(labels.PROF_SIGN_PENDING, 'Awaiting instructor sign-off');
  assert.strictEqual(labels.GPC_VERIFIED, 'Verified by coordinator');
  // The incoming-student list on Launch shows whether each person has a UW NetID yet.
  assert.strictEqual(labels.ACTIVE_UW, 'Has a UW NetID');
  assert.strictEqual(labels.PENDING_NETID, 'Waiting for a UW NetID');
  assert.strictEqual(labels.PENDING, 'Pending');

  const gradReviewWebApp = readLf(path.join(gradReviewAppDir, 'WebApp.gs'));
  const taWebApp = readApp('WebApp.gs');
  const start = '/* === UW SHARED SHELL: START ===';
  const end = '/* === UW SHARED SHELL: END === */';
  assert.strictEqual(
    taWebApp.slice(taWebApp.indexOf(start), taWebApp.indexOf(end)),
    gradReviewWebApp.slice(gradReviewWebApp.indexOf(start), gradReviewWebApp.indexOf(end)),
    'Both apps carry the same labels and helpers'
  );
});

test('AR4: Launch writes a status through the shared labels, never as a raw code', () => {
  const html = readApp('LaunchPage.html');
  assert(html.includes("statusWords(x.NetID_Status || 'PENDING')"), 'The incoming-student status uses the shared labels');
  assert(!html.includes('esc(r.Verification_Status)'));
  assert(html.includes("esc(st === 'NOT_SENT' ? 'Not sent' : statusWords(st))"), 'An offer that was not sent reads "Not sent"');
  assert(html.split('esc(statusWords(st))').length - 1 >= 2, 'Evaluation and application tables use the shared labels');
  assert(html.includes('esc(statusWords(r.Verification_Status))'));

  const statusCodes = /\b(NOT_STARTED|PROPOSED|AUTO_PARSED|NEEDS_REVIEW|GPC_VERIFIED|PROF_EVAL_PENDING|TA_RESPONSE_PENDING|PROF_SIGN_PENDING|ESCALATED|INACTIVE)\b|\bmarked ACTIVE\b|ACCEPTED to ACTIVE/;
  assertNone(
    leftovers('LaunchPage.html', statusCodes, [isAdvancedOnly, isAdvancedTipArgument]),
    'LaunchPage.html shows a raw status code'
  );

  const script = html.slice(html.indexOf('    function tipAttrs(text, advancedText) {'));
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(extractFunction(script, '    function statusWords(code) {'), ctx);
  assert.strictEqual(ctx.statusWords('NOT_STARTED'), 'NOT_STARTED', 'Without the shared map the code is shown as it is');
  ctx.uwHumanStatus = (code) => (code === 'NOT_STARTED' ? 'Not started' : code);
  assert.strictEqual(ctx.statusWords('NOT_STARTED'), 'Not started');
});

// ---------------------------------------------------------------------------------------------
// AR5: other pages quote Launch's new labels
// ---------------------------------------------------------------------------------------------

test('AR5: no page or menu in TA Allocation still calls Launch the "Launch Control Center"', () => {
  fs.readdirSync(appDir).filter((name) => /\.(html|gs)$/.test(name)).forEach((fileName) => {
    assert(!readApp(fileName).includes('Launch Control Center'), fileName + ' still says Launch Control Center');
  });
});

test('AR5: the labels other pages quote match the buttons on Launch and the Workbench', () => {
  const launch = readApp('LaunchPage.html');
  const workbench = readApp('WorkbenchPage.html');
  assert(launch.includes("'>Make ' + esc(yearName(viewingCycle)) + ' the live academic year</button>'"));
  assert(readApp('StudentApplyPage.html').includes("until you click <strong>Make ' + esc(loadedYearName) + ' the live academic year</strong> on MyAnthGrad."));

  assert(workbench.includes('>Send Course Notices (0 selected)</button>'));
  assert(workbench.includes("emailBtn.textContent = 'Send Course Notices (' + SELECTED_ASG_IDS.size + ' selected)';"));
  assert(launch.includes('click <strong>Send Course Notices</strong> to email'));
  assert(readApp('LaunchService.gs').includes("click Send Course Notices.'"));

  assert(launch.includes('aria-label="Save academic year dates">Save dates '));
  assert.strictEqual(launch.split('Click Save dates.').length - 1, 2, 'Both unsaved-date messages name the Save dates button');
});

test('AR5: the reworded error messages still stop the same mistakes', () => {
  const service = readApp('LaunchService.gs');
  assert(service.includes("throw new Error('Test academic year \"' + requestedId + '\" cannot be made the live academic year. Promote it to live first.');"));
  assert(service.includes("throw new Error('Academic year \"' + requestedId + '\" was not found.');"));
  assert(service.includes("throw new Error('An academic year must look like 2027-28 (or 2026-27-DRYRUN for a test academic year).');"));
});

console.log('');
if (failed > 0) {
  console.error(failed + ' WAVE AR TEST(S) FAILED, ' + passed + ' passed.');
  process.exit(1);
}
console.log('ALL ' + passed + ' WAVE AR TESTS PASSED.');
