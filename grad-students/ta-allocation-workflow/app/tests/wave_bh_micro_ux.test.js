/**
 * Wave BH Subtle Micro-UX Refinements Verification Suite (All 3 Apps):
 *   - Verifies discreet relative deadline countdown + "+ Calendar" chip helpers
 *   - Verifies auto-growing textareas (capped at 420px) + copy button width-lock
 *   - Verifies gentle missing-field scroll/pulse focus helper + offline banner
 *   - Verifies local Pacific print/PDF timestamps + post-submit receipt buttons
 *   - Verifies sessionStorage filter/quarter persistence in Launch & Student Directory
 *
 * Run: node grad-students/ta-allocation-workflow/app/tests/wave_bh_micro_ux.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
const taApp = path.join(repoRoot, 'grad-students', 'ta-allocation-workflow', 'app');
const grApp = path.join(repoRoot, 'grad-students', 'grad-progress-review-workflow', 'app');
const teDir = path.join(repoRoot, 'grad-students', 'ta-evaluation-workflow');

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

function loadTaCommonHelpers() {
  const webAppSrc = fs.readFileSync(path.join(taApp, 'WebApp.gs'), 'utf8');
  const ctx = {
    CONFIG: { APP_URL: 'https://example.test/ta' },
    getSettings_: () => ({}),
    getActiveUserEmail_: () => '',
    isAdminEmail_: () => false,
    parseUwEmailList_: () => [],
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) }
  };
  vm.createContext(ctx);
  vm.runInContext(webAppSrc, ctx);
  const scriptHtml = ctx.getTaUiCommonScript_();
  const scriptCode = scriptHtml.replace(/^<script[^>]*>/i, '').replace(/<\/script>\s*$/i, '');

  const listeners = {};
  const domCtx = {
    window: {
      addEventListener: (ev, fn) => { listeners[ev] = fn; }
    },
    document: {
      readyState: 'loading',
      activeElement: null,
      body: null,
      getElementById: () => null,
      addEventListener: () => {},
      querySelectorAll: () => [],
      createElement: () => ({ textContent: '', style: {}, setAttribute: () => {} })
    },
    navigator: { onLine: true },
    sessionStorage: { getItem: () => '0', setItem: () => {} },
    setTimeout: (fn) => { return fn; },
    clearTimeout: () => {}
  };
  vm.createContext(domCtx);
  vm.runInContext(scriptCode, domCtx);
  return { win: domCtx.window, styles: ctx.getTaUiStyles_(), listeners };
}

console.log('Wave BH Subtle Micro-UX Refinements (All 3 Apps)');

test('BH-1: TA Allocation deadline parser, relative countdown, and Google Calendar link helper work cleanly', () => {
  const { win, styles } = loadTaCommonHelpers();

  assert.strictEqual(win.uwParseDeadlineIso('2027-05-15'), '2027-05-15');
  assert.strictEqual(win.uwParseDeadlineIso('May 15, 2027'), '2027-05-15');
  assert.strictEqual(win.uwParseDeadlineIso('Due Friday, May 15, 2027'), '2027-05-15');
  assert.strictEqual(win.uwParseDeadlineIso(''), '');

  const pacificToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  function shiftIso(iso, deltaDays) {
    const p = iso.split('-').map(Number);
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + deltaDays));
    return String(d.getUTCFullYear()) + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  assert.deepStrictEqual(Object.assign({}, win.uwDeadlineCountdown(pacificToday)), { days: 0, text: 'today', isPast: false });
  assert.deepStrictEqual(Object.assign({}, win.uwDeadlineCountdown(shiftIso(pacificToday, 1))), { days: 1, text: 'tomorrow', isPast: false });
  assert.deepStrictEqual(Object.assign({}, win.uwDeadlineCountdown(shiftIso(pacificToday, 5))), { days: 5, text: 'in 5 days', isPast: false });
  assert.deepStrictEqual(Object.assign({}, win.uwDeadlineCountdown(shiftIso(pacificToday, -2))), { days: -2, text: '2 days ago', isPast: true });

  const gcal = win.uwBuildGcalDeadlineUrl('2027-05-15', 'TA Application Deadline');
  assert.ok(gcal.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE'), 'Expected Google Calendar URL');
  assert.ok(gcal.includes('dates=20270515/20270516'), 'Expected all-day date span: ' + gcal);
  assert.ok(gcal.includes(encodeURIComponent('TA Application Deadline')), 'Expected title in URL');

  assert.ok(styles.includes('.uw-cal-chip'), 'Missing .uw-cal-chip CSS');
  assert.ok(styles.includes('#uwOfflineNotice'), 'Missing #uwOfflineNotice CSS');
  assert.ok(styles.includes('.uw-missing-pulse'), 'Missing .uw-missing-pulse CSS');
});

test('BH-2: TA Allocation auto-grow textarea, copy button width-lock, and Pacific timestamp behave cleanly', () => {
  const { win } = loadTaCommonHelpers();

  // Auto-grow caps at 420px
  const ta = { tagName: 'TEXTAREA', getAttribute: () => null, style: { height: '', overflowY: '' }, scrollHeight: 260 };
  win.uwAutoGrowTextarea(ta);
  assert.strictEqual(ta.style.height, '260px');
  assert.strictEqual(ta.style.overflowY, 'hidden');

  ta.scrollHeight = 900;
  win.uwAutoGrowTextarea(ta);
  assert.strictEqual(ta.style.height, '420px');
  assert.strictEqual(ta.style.overflowY, 'auto');

  // Copy button width-lock preserves original label and minWidth
  const btnAttrs = {};
  const btn = {
    textContent: 'Copy Link',
    offsetWidth: 118,
    style: { minWidth: '' },
    dataset: {},
    getAttribute: (k) => (k in btnAttrs ? btnAttrs[k] : null),
    setAttribute: (k, v) => { btnAttrs[k] = String(v); },
    removeAttribute: (k) => { delete btnAttrs[k]; }
  };
  win.uwFlashCopiedBtn(btn, '✓ Copied');
  assert.strictEqual(btn.textContent, '✓ Copied');
  assert.strictEqual(btn.style.minWidth, '118px');
  const timerKey = Object.keys(btn).find(k => typeof btn[k] === 'function' && /timer/i.test(k));
  assert.ok(timerKey, 'Expected reset timer reference on button');
  btn[timerKey]();
  assert.strictEqual(btn.textContent, 'Copy Link');
  assert.strictEqual(btn.style.minWidth, '');

  // Pacific print timestamp includes year, time, and Pacific timezone
  const stamp = win.uwPacificPrintStamp();
  assert.ok(/\b20\d\d\b/.test(stamp) && /\d{1,2}:\d{2}/.test(stamp) && /P[SD]?T/.test(stamp), 'Expected Pacific date + time stamp, got: ' + stamp);
});

test('BH-3: Post-submit print receipt buttons & sessionStorage state persistence wired across TA Allocation pages', () => {
  const applyHtml = fs.readFileSync(path.join(taApp, 'StudentApplyPage.html'), 'utf8');
  const offerHtml = fs.readFileSync(path.join(taApp, 'OfferConfirmPage.html'), 'utf8');
  const mqHtml = fs.readFileSync(path.join(taApp, 'MidQuarterCheckInPage.html'), 'utf8');
  const launchHtml = fs.readFileSync(path.join(taApp, 'LaunchPage.html'), 'utf8');
  const profHtml = fs.readFileSync(path.join(taApp, 'StudentProfilePage.html'), 'utf8');

  assert.ok(applyHtml.includes('Print / Save Copy for Your Records') && applyHtml.includes('uwPrintPage('), 'StudentApplyPage missing print receipt');
  assert.ok(offerHtml.includes('Print / Save Copy for Your Records') && offerHtml.includes('uwPrintPage('), 'OfferConfirmPage missing print receipt');
  assert.ok(mqHtml.includes('Print / Save Copy for Your Records') && mqHtml.includes('uwFocusFirstMissing('), 'MidQuarterCheckInPage missing receipt or focus helper');

  assert.ok(launchHtml.includes('uw_launch_q_v1'), 'LaunchPage missing quarter filter sessionStorage persistence');
  assert.ok(launchHtml.includes('uwFlashCopiedBtn'), 'LaunchPage missing copy button width-lock');
  assert.ok(launchHtml.includes('uwPacificPrintStamp'), 'LaunchPage Dept Summary missing Pacific print timestamp');

  assert.ok(profHtml.includes('uw_students_filter_v1'), 'StudentProfilePage missing directory filter sessionStorage persistence');
  assert.ok(profHtml.includes('uwFlashCopiedBtn'), 'StudentProfilePage missing copy button width-lock');
});

test('BH-4: Graduate Review & TA Evaluation share the same subtle micro-UX helpers', () => {
  const grStyles = fs.readFileSync(path.join(grApp, 'Styles.html'), 'utf8');
  const grCommon = fs.readFileSync(path.join(grApp, 'Common.html'), 'utf8');
  const grIndex = fs.readFileSync(path.join(grApp, 'Index.html'), 'utf8');
  const teIndex = fs.readFileSync(path.join(teDir, 'Index.html'), 'utf8');

  assert.ok(grStyles.includes('.uw-cal-chip') && grStyles.includes('#uwOfflineNotice') && grStyles.includes('.uw-missing-pulse'), 'Grad Review Styles.html missing micro-UX CSS');
  ['uwParseDeadlineIso', 'uwDeadlineCountdown', 'uwBuildGcalDeadlineUrl', 'uwPacificPrintStamp', 'uwAutoGrowTextarea', 'uwFocusFirstMissing', 'uwInitOfflineBanner'].forEach(fn => {
    assert.ok(grCommon.includes('function ' + fn), 'Grad Review Common.html missing ' + fn);
  });
  assert.ok(grIndex.includes('uwFocusFirstMissing('), 'Grad Review Index.html missing uwFocusFirstMissing wiring');

  assert.ok(teIndex.includes('.uw-cal-chip') && teIndex.includes('#uwOfflineNotice') && teIndex.includes('.uw-missing-pulse'), 'TA Eval Index.html missing micro-UX CSS');
  assert.ok(teIndex.includes('enhanceTeDeadlineChip') && teIndex.includes('autoGrowTa') && teIndex.includes('initTeOfflineBanner'), 'TA Eval Index.html missing micro-UX helpers');
  assert.ok(teIndex.includes('Print / Save Copy for Your Records'), 'TA Eval post-submit screen missing print receipt button');
  assert.ok(teIndex.includes('America/Los_Angeles'), 'TA Eval print footer missing Pacific timestamp');
});

console.log('');
console.log('Summary: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
