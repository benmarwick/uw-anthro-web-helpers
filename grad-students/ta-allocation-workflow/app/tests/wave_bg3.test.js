/**
 * Wave BG Part 3 Verification Suite:
 *   - Student mobile (390x844) & accessibility polish across all 3 apps
 *     (TA Allocation, Graduate Progress Review, TA Evaluation)
 *
 * Run: node grad-students/ta-allocation-workflow/app/tests/wave_bg3.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
const taWebApp = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-allocation-workflow', 'app', 'WebApp.gs'), 'utf8');
const taProfile = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-allocation-workflow', 'app', 'StudentProfilePage.html'), 'utf8');
const taOffer = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-allocation-workflow', 'app', 'OfferConfirmPage.html'), 'utf8');
const grStyles = fs.readFileSync(path.join(repoRoot, 'grad-students', 'grad-progress-review-workflow', 'app', 'Styles.html'), 'utf8');
const teIndex = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-evaluation-workflow', 'Index.html'), 'utf8');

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

console.log('Wave BG3: Student mobile (390px) & accessibility polish across all 3 apps');

test('BG3-1: TA Allocation shared styles enforce overflow-x: clip, fieldset min-width: 0, 40px tap targets, and 16px mobile inputs', () => {
  assert(taWebApp.includes('fieldset{min-width:0;max-width:100%}'), 'WebApp.gs must prevent fieldset horizontal blowout');
  assert(taWebApp.includes('@media(max-width:680px){html,body{max-width:100%;overflow-x:clip}'), 'WebApp.gs must clip horizontal overflow on phones');
  assert(taWebApp.includes('min-height:40px'), 'WebApp.gs must enforce 40px mobile button tap targets');
  assert(taWebApp.includes('font-size:16px'), 'WebApp.gs must use 16px mobile input font-size to prevent iOS auto-zoom');
  assert(taProfile.includes('.sp-self-toolbar .pf-btn { width: 100%; justify-content: center; }'), 'My Profile hero buttons must stack full-width on phones');
  assert(taOffer.includes('#primaryActions .btn { width: 100%; text-align: center; }'), 'Offer Confirm buttons must stack full-width on phones');
});

test('BG3-2: Graduate Review Styles.html fixes fieldset horizontal overflow and adds 40px tap targets + scrollable mobile tables', () => {
  assert(grStyles.includes('min-width: 0; min-inline-size: 0; width: 100%; max-width: 100%; overflow-x: clip;'),
    'Styles.html fieldset must set min-width: 0 and min-inline-size: 0 to stop Annual Review table blowout');
  assert(grStyles.includes('button, a.btn, input[type="submit"] { min-height: 40px; }'), 'Styles.html must enforce 40px mobile tap targets');
  assert(grStyles.includes('font-size: 16px;'), 'Styles.html must use 16px mobile input font-size');
  assert(grStyles.includes('.uw-table-scroll > table.rows { min-width: 460px; }'), 'Styles.html must keep wide course tables swipeable inside .uw-table-scroll');
});

test('BG3-3: TA Evaluation Index.html adds fieldset containment, 40px tap targets, 16px mobile inputs, and inline-flex trust summary', () => {
  assert(teIndex.includes('fieldset { border: 0; margin: 0; padding: 0; min-width: 0; max-width: 100%; }'), 'TA Eval fieldset must constrain width');
  assert(teIndex.includes('.btn, button.btn, a.btn, .btn-mini { min-height: 40px; }'), 'TA Eval must enforce 40px mobile tap targets');
  assert(teIndex.includes('input:not([type="checkbox"]):not([type="radio"]), select, textarea { font-size: 16px; }'), 'TA Eval must use 16px mobile inputs');
  assert(teIndex.includes('display: inline-flex; align-items: center; gap: 4px;'), 'TA Eval trust summary must keep disclosure arrow inline');
});

console.log('\nWave BG3 results: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
