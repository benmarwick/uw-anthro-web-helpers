'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const { buildPublicDemo } = require('../../../scripts/build-public-demo');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS:', name);
  } catch (err) {
    console.error('FAIL:', name, '\n ', err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

const FORBIDDEN_PATTERNS = [
  { label: 'live Apps Script deployment ID (AKfycb...)', re: /AKfycb[A-Za-z0-9_-]{20,}/ },
  { label: 'TA Allocation master spreadsheet ID', re: /1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/ },
  { label: 'Graduate Review spreadsheet ID', re: /1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q/ },
  { label: 'TA Evaluation spreadsheet ID', re: /1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/ },
  { label: 'Curriculum Forecast spreadsheet ID', re: /1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0/ },
  { label: 'Master Timesheet ID', re: /1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/ },
  { label: 'real GPC email (bmarwick@uw.edu)', re: /bmarwick@uw\.edu/i },
  { label: 'real GPA email (agp-advisor@uw.edu)', re: /agp-advisor@uw\.edu/i },
  { label: 'real desk email (anthinfo@uw.edu)', re: /anthinfo@uw\.edu/i },
  { label: 'real GPC name (Ben Marwick)', re: /\bBen Marwick\b/ }
];

const EXPECTED_FILES = [
  'index.html',
  'launch.html',
  'workbench.html',
  'students.html',
  'student-profile.html',
  'roster.html',
  'release.html',
  'annual-review-program.html',
  'my-profile.html',
  'student-apply.html',
  'offer-confirm.html',
  'job-description.html',
  'mid-quarter-checkin.html',
  'ta-eval-student.html',
  'student-course-feedback.html',
  'annual-review-student.html',
  'faculty-hub.html',
  'course-feedback-form.html',
  'ta-eval-instructor.html'
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uw-anthro-demo-test-'));

try {
  const built = buildPublicDemo(tmpDir);

  test('BF1: buildPublicDemo emits all 19 interactive pages across Staff, Student, and Faculty views', () => {
    assert.strictEqual(built.files.length, EXPECTED_FILES.length, 'Expected 19 demo files');
    EXPECTED_FILES.forEach((f) => {
      assert.ok(fs.existsSync(path.join(tmpDir, f)), 'Missing demo page: ' + f);
    });
  });

  test('BG2: TA Evaluation Index.html uses literal Unicode checkmark (no escaped &#10003; in live or demo)', () => {
    const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
    const teIdx = fs.readFileSync(path.join(repoRoot, 'grad-students', 'ta-evaluation-workflow', 'Index.html'), 'utf8');
    assert.ok(!teIdx.includes("'&#10003;'"), 'ta-evaluation-workflow/Index.html must not pass HTML entity &#10003; inside <?= ... ?>');
    assert.ok(teIdx.includes("'\\u2713'"), 'ta-evaluation-workflow/Index.html must use Unicode \\u2713 for stepper checkmarks');
    const teStuDemo = fs.readFileSync(path.join(tmpDir, 'ta-eval-student.html'), 'utf8');
    assert.ok(!teStuDemo.includes('&amp;#10003;'), 'Rendered ta-eval-student.html must never contain escaped &amp;#10003;');
    assert.ok(teStuDemo.includes('<span class="st-num">\u2713</span>'), 'Rendered ta-eval-student.html must display ✓ in completed stepper badge');
  });

  test('BF2: Zero-PII & Zero-Secret Leak Guard across every generated demo file', () => {
    EXPECTED_FILES.forEach((f) => {
      const content = fs.readFileSync(path.join(tmpDir, f), 'utf8');
      FORBIDDEN_PATTERNS.forEach((fp) => {
        assert.ok(!fp.re.test(content), f + ' leaked forbidden ' + fp.label);
      });
      assert.ok(!/<\?[!=]?/.test(content), f + ' contains unrendered Apps Script <? tag');
      assert.ok(content.includes('id="uwDemoBar"'), f + ' must include the persistent Demo Mode presenter bar');
      assert.ok(content.includes('DEMO MODE'), f + ' must clearly label DEMO MODE');
    });
  });

  test('BF3: Every inline <script> block in every generated demo HTML page compiles cleanly', () => {
    const scriptRe = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
    EXPECTED_FILES.forEach((f) => {
      const content = fs.readFileSync(path.join(tmpDir, f), 'utf8');
      let m;
      let count = 0;
      while ((m = scriptRe.exec(content)) !== null) {
        const attrs = m[1] || '';
        if (/\bsrc\s*=/.test(attrs)) continue;
        const body = m[2].trim();
        if (!body) continue;
        if (/type\s*=\s*["']application\/json["']/i.test(attrs)) {
          JSON.parse(body);
          continue;
        }
        count++;
        new vm.Script(body, { filename: f + '#script' + count });
      }
      if (f !== 'index.html') {
        assert.ok(count > 0, f + ' should have at least one executable script block');
      }
    });
  });

  test('BF4: GitHub Actions workflow and .gitignore are configured for Option A auto-sync', () => {
    const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
    const wf = fs.readFileSync(path.join(repoRoot, '.github', 'workflows', 'deploy-demo.yml'), 'utf8');
    assert.ok(wf.includes('build-public-demo.js --out _site'), 'GitHub workflow must build public demo');
    assert.ok(wf.includes('wave_bf.test.js'), 'GitHub workflow must run zero-leak check before publishing');
    const gi = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    assert.ok(gi.includes('grad-students/demo-site/'), '.gitignore must exclude local demo-site output');
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('\nWave BF test summary: ' + passed + ' passed.');
