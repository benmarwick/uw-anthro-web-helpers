/**
 * Wave BG Part 4 Verification Suite:
 *   - Faculty low-friction polish across all 4 faculty forms in all 3 apps:
 *     time estimates, automatic draft-save reassurance, "what happens next", and quiet links back to Your Faculty Hub (?view=faculty)
 *
 * Run: node grad-students/ta-allocation-workflow/app/tests/wave_bg4.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
const facUpdate = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-allocation-workflow', 'app', 'FacultyUpdatePage.html'), 'utf8');
const jdPage = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-allocation-workflow', 'app', 'JobDescriptionPage.html'), 'utf8');
const cfForm = fs.readFileSync(path.join(repoRoot, 'grad-students', 'grad-progress-review-workflow', 'app', 'FeedbackForm.html'), 'utf8');
const teWebApp = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-evaluation-workflow', 'WebApp.gs'), 'utf8');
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

console.log('Wave BG4: Faculty low-friction polish across all 4 faculty forms');

test('BG4-1: FacultyUpdatePage has time estimate, draft reassurance, and post-submit Your Faculty Hub link', () => {
  assert(facUpdate.includes('takes ~2–5 minutes') && facUpdate.includes('drafts stay in this browser'),
    'FacultyUpdatePage must show calm time estimate and draft reassurance');
  assert(facUpdate.includes('?view=faculty') && facUpdate.includes('Open Your Faculty Hub'),
    'FacultyUpdatePage completion card must link back to Your Faculty Hub');
});

test('BG4-2: JobDescriptionPage Stage 1 has time estimate, autosave cue, what-happens-next, and post-submit Your Faculty Hub link', () => {
  assert(jdPage.includes('id="jdInstrQuickCue"'), 'JobDescriptionPage Stage 1 must render quick cue');
  assert(jdPage.includes('Takes ~3–5 minutes') && jdPage.includes('Draft saves automatically'),
    'JobDescriptionPage Stage 1 must state time estimate and automatic draft saving');
  assert(jdPage.includes('?view=faculty') && jdPage.includes('Open Your Faculty Hub'),
    'JobDescriptionPage Stage 1 confirmation must link back to Your Faculty Hub');
});

test('BG4-3: FeedbackForm has calm time estimate, server autosave reassurance, and post-submit Your Faculty Hub link', () => {
  assert(cfForm.includes('id="cfQuickCue"') && cfForm.includes('Drafts save automatically on the server'),
    'FeedbackForm must show upfront time estimate and server autosave reassurance');
  assert(cfForm.includes('?view=faculty') && cfForm.includes('Open Your Faculty Hub'),
    'FeedbackForm post-submit card must link back to Your Faculty Hub');
});

test('BG4-4: TA Evaluation Stage 1 has time estimate, autosave cue, what-happens-next, and post-submit Your Faculty Hub link', () => {
  assert(teWebApp.includes('html.facultyHubUrl ='), 'TA Eval WebApp.gs must pass facultyHubUrl to Index.html');
  assert(teIndex.includes('id="profEvalQuickCue"') && teIndex.includes('Takes ~5&ndash;10 minutes') && teIndex.includes('Drafts save automatically'),
    'TA Eval Stage 1 must show upfront time estimate and automatic draft reassurance');
  assert(teIndex.includes('EVAL_META.facultyHubUrl') && teIndex.includes('Open Your Faculty Hub'),
    'TA Eval post-submit screen must link back to Your Faculty Hub');
});

console.log('\nWave BG4 results: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
