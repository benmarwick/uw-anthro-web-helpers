/**
 * Discreet Character Countdown Counters Verification Suite (All 3 Apps):
 *   - Verifies remaining-character countdown state progression (discreet -> is-near -> is-low -> limit reached)
 *   - Verifies all student & faculty textareas across TA Allocation, Graduate Review, and TA Evaluation
 *
 * Run: node grad-students/ta-allocation-workflow/app/tests/char_counters.test.js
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

console.log('Discreet Character Countdown Counters (All 3 Apps)');

test('CC-1: TA Allocation WebApp.gs uwUpdateCharCounter transitions cleanly from discreet -> is-near -> is-low -> limit reached', () => {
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

  function makeCounterEl() {
    const attrs = {};
    return {
      className: '',
      textContent: '',
      children: [],
      setAttribute: function (k, v) { attrs[k] = String(v); },
      getAttribute: function (k) { return attrs[k] || null; },
      removeAttribute: function (k) { delete attrs[k]; },
      appendChild: function (child) { this.children = [child]; this.textContent = child.textContent; }
    };
  }

  const domCtx = {
    window: {},
    document: {
      readyState: 'loading',
      activeElement: null,
      body: null,
      getElementById: () => null,
      addEventListener: () => {},
      querySelectorAll: () => [],
      createElement: () => ({ textContent: '' })
    },
    sessionStorage: { getItem: () => '0', setItem: () => {} },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout
  };
  vm.createContext(domCtx);
  vm.runInContext(scriptCode, domCtx);

  const counter = makeCounterEl();
  const ta = {
    value: 'Hello world',
    getAttribute: (k) => (k === 'maxlength' ? '500' : null),
    _uwCounterEl: counter
  };

  // Plenty of space (489 left of 500)
  domCtx.window.uwUpdateCharCounter(ta);
  assert.strictEqual(counter.className, 'uw-char-counter');
  assert.strictEqual(counter.textContent, '489 characters left');
  assert.strictEqual(counter.getAttribute('aria-live'), null);

  // Near full (50 left of 500 <= 75)
  ta.value = 'x'.repeat(450);
  domCtx.window.uwUpdateCharCounter(ta);
  assert.strictEqual(counter.className, 'uw-char-counter is-near');
  assert.strictEqual(counter.textContent, '50 characters left');
  assert.strictEqual(counter.getAttribute('aria-live'), 'polite');

  // Very low (10 left of 500 <= 25)
  ta.value = 'x'.repeat(490);
  domCtx.window.uwUpdateCharCounter(ta);
  assert.strictEqual(counter.className, 'uw-char-counter is-low');
  assert.strictEqual(counter.textContent, '10 characters left');

  // 1 character left (singular)
  ta.value = 'x'.repeat(499);
  domCtx.window.uwUpdateCharCounter(ta);
  assert.strictEqual(counter.textContent, '1 character left');

  // Limit reached
  ta.value = 'x'.repeat(500);
  domCtx.window.uwUpdateCharCounter(ta);
  assert.strictEqual(counter.className, 'uw-char-counter is-low');
  assert.strictEqual(counter.textContent, '0 characters left — limit reached');
});

test('CC-2: All TA Allocation student & faculty forms give every prose textarea a maxlength for auto-counters', () => {
  const checks = [
    ['StudentApplyPage.html', ['id="additionalDetails" rows="3" maxlength="3000"']],
    ['OfferConfirmPage.html', ['id="note" rows="2" maxlength="1000"', 'id="declineDetails" rows="3" maxlength="1500"']],
    ['JobDescriptionPage.html', ['id="taNotes" rows="3" maxlength="2000"', 'id="expectations" rows="3" maxlength="2500"', 'id="feedbackPlan" rows="2" maxlength="2000"']],
    ['MidQuarterCheckInPage.html', ['id="goingWell" rows="4" maxlength="3000"', 'id="couldBeImproved" rows="4" maxlength="3000"']],
    ['FacultyUpdatePage.html', ['id="ncDesc" rows="3" maxlength="2500"', 'id="ncElig" rows="2" maxlength="1500"', 'class="f-elig" rows="2" maxlength="1500"', 'class="f-desc" rows="4" maxlength="2500"']]
  ];
  checks.forEach(([file, needles]) => {
    const src = fs.readFileSync(path.join(taApp, file), 'utf8');
    needles.forEach((needle) => {
      assert(src.includes(needle), file + ' missing expected textarea maxlength: ' + needle);
    });
  });
});

test('CC-3: Graduate Review (Annual Review + Course Feedback) & TA Evaluation use discreet remaining-character counters', () => {
  const grStyles = fs.readFileSync(path.join(grApp, 'Styles.html'), 'utf8');
  const grCommon = fs.readFileSync(path.join(grApp, 'Common.html'), 'utf8');
  const grFb = fs.readFileSync(path.join(grApp, 'FeedbackForm.html'), 'utf8');
  const teIdx = fs.readFileSync(path.join(teDir, 'Index.html'), 'utf8');

  assert(grStyles.includes('.counter.is-near') && grStyles.includes('.counter.is-low'), 'Styles.html must define progressive .counter states');
  assert(grCommon.includes("t.setAttribute('maxlength', '3000')") && grCommon.includes('function uwUpdateCharCounter('),
    'Common.html must apply default maxlength=3000 and countdown helper to all Annual Review textareas');
  assert(grFb.includes('uwUpdateCharCounter(t, c)'), 'FeedbackForm.html must wire uwUpdateCharCounter');
  assert(teIdx.includes('.char-counter.is-near') && teIdx.includes('.char-counter.is-low') && teIdx.includes('characters left'),
    'TA Evaluation Index.html must use discreet remaining-character countdown counters');
});

console.log('\nChar counter results: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
