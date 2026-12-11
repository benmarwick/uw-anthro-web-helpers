'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const TA_APP = path.resolve(__dirname, '..');
const TA_ROOT = path.resolve(__dirname, '..', '..');
const GR_APP = path.resolve(__dirname, '..', '..', '..', 'grad-progress-review-workflow', 'app');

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

test('clasp-push-minified.js passes shell flag on Windows for npx.cmd', () => {
  const src = fs.readFileSync(path.join(TA_ROOT, 'scripts', 'clasp-push-minified.js'), 'utf8');
  assert.ok(/shell:\s*isWin/.test(src), 'spawnSync must pass shell: isWin for Windows npx.cmd');
});

test('EmailRenderer.gs includes My Graduate Profile link when includeStudentProfileLink is true', () => {
  const ctx = {
    CONFIG: {
      APP_URL: 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
      PRIVACY_POLICY_URL: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/ta-allocation-workflow/README.md#privacy-policy',
      GPC_NAME: 'Ben Marwick',
      GPC_EMAIL: 'bmarwick@uw.edu',
      THEME_PRIMARY: '#8A5A00'
    },
    getAppUrl_: () => 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
    module: { exports: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'EmailRenderer.gs'), 'utf8'), ctx);
  const withLink = ctx.renderTaAllocEmail_({
    greeting: 'Dear Maya,',
    before: [ctx.epara_(ctx.et_('Test email.'))],
    includeStudentProfileLink: true
  });
  assert.ok(withLink.htmlBody.includes('?view=my-profile'), 'HTML body should link to ?view=my-profile');
  assert.ok(withLink.htmlBody.includes('My Graduate Profile'), 'HTML body should label My Graduate Profile');
  assert.ok(withLink.body.includes('?view=my-profile'), 'Plain text should include ?view=my-profile');

  const withoutLink = ctx.renderTaAllocEmail_({
    greeting: 'Hello Ben,',
    before: [ctx.epara_(ctx.et_('Staff alert.'))]
  });
  assert.ok(!withoutLink.htmlBody.includes('?view=my-profile'), 'Staff emails without flag must not include student profile link');
});

test('Student confirmation and offer emails opt into includeStudentProfileLink', () => {
  const appSvc = fs.readFileSync(path.join(TA_APP, 'StudentAppService.gs'), 'utf8');
  const mailer = fs.readFileSync(path.join(TA_APP, 'AssignmentMailer.gs'), 'utf8');
  const jdSvc = fs.readFileSync(path.join(TA_APP, 'JobDescriptionService.gs'), 'utf8');
  assert.ok(appSvc.includes('includeStudentProfileLink: true'), 'StudentAppService receipt should include profile link');
  assert.ok((mailer.match(/includeStudentProfileLink:\s*true/g) || []).length >= 3, 'AssignmentMailer should include profile link on quarterly offer, annual offer, and offer receipt');
  assert.ok(jdSvc.includes('includeStudentProfileLink: true'), 'JobDescriptionService completion email should include profile link');
});

test('Graduate Review Student Home links to My Graduate Profile', () => {
  const homeHtml = fs.readFileSync(path.join(GR_APP, 'Home.html'), 'utf8');
  assert.ok(homeHtml.includes('?view=my-profile'), 'Home.html student view should link to ?view=my-profile');
  assert.ok(homeHtml.includes('Open My Graduate Profile'), 'Home.html should show Open My Graduate Profile CTA');
});

test('Graduate Review Styles, Roster, Release, and Annual Review use 4-category button classes', () => {
  const styles = fs.readFileSync(path.join(GR_APP, 'Styles.html'), 'utf8');
  const roster = fs.readFileSync(path.join(GR_APP, 'RosterPage.html'), 'utf8');
  const release = fs.readFileSync(path.join(GR_APP, 'ReviewRelease.html'), 'utf8');
  const program = fs.readFileSync(path.join(GR_APP, 'Program.html'), 'utf8');

  ['btn-nav', 'btn-copy', 'btn-preview', 'btn-action', 'btn-legend-strip'].forEach(cls => {
    assert.ok(styles.includes('.' + cls), 'Styles.html should define .' + cls);
  });
  assert.ok(roster.includes('btn-legend-strip'), 'RosterPage should include button key legend strip');
  assert.ok(roster.includes('class="btn-nav"') && roster.includes('class="btn-preview"') && roster.includes('class="btn-action"'), 'RosterPage should classify navigate, preview, and write buttons');
  assert.ok(release.includes('btn-preview') && release.includes('btn-action'), 'ReviewRelease should classify preview and write buttons');
  assert.ok(program.includes('btn-preview') && program.includes('btn-action'), 'Program should classify preview and write buttons');
});

test('StudentProfilePage and LaunchPage format ISO YYYY-MM-DD dates into human-readable dates', () => {
  const sp = fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8');
  const lp = fs.readFileSync(path.join(TA_APP, 'LaunchPage.html'), 'utf8');
  assert.ok(sp.includes('function fmtHumanDate(raw, shortMonth)'), 'StudentProfilePage should define fmtHumanDate');
  assert.ok(sp.includes('fmtHumanDate(ms.candidacyDate)'), 'Student self-profile should format candidacyDate');
  assert.ok(sp.includes('fmtHumanDate(ms.mygradSyncedAt, true)'), 'Student self-profile should format mygradSyncedAt');
  assert.ok(lp.includes('fmtRoutineDate(cyc.App_Open_Date)'), 'LaunchPage routine dates strip should format ISO dates');

  // Execute fmtHumanDate directly
  const m = sp.match(/function fmtHumanDate\(raw, shortMonth\) \{[\s\S]*?\n    \}/);
  assert.ok(m, 'Should extract fmtHumanDate body');
  const fn = vm.runInNewContext('(' + m[0] + ')');
  assert.strictEqual(fn('2026-06-05'), 'June 5, 2026');
  assert.strictEqual(fn('2026-12-09', true), 'Dec 9, 2026');
  assert.strictEqual(fn('Sep 16'), 'Sep 16');
});

console.log('Wave BB Part 1 tests passed:', passed + '/6');
