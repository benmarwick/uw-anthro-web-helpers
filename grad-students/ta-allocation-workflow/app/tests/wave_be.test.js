'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const TA_APP = path.resolve(__dirname, '..');
const GR_APP = path.resolve(__dirname, '..', '..', '..', 'grad-progress-review-workflow', 'app');
const EVAL_APP = path.resolve(__dirname, '..', '..', '..', 'ta-evaluation-workflow');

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

test('BE1: TA Allocation WebApp renders tailored student trust & support HTML for every student page', () => {
  const ctx = {
    CONFIG: {
      GPC_NAME: 'Ben Marwick',
      GPC_EMAIL: 'bmarwick@uw.edu',
      ADVISOR_EMAIL: 'agp-advisor@uw.edu',
      UAW_CONTRACT_URL: 'https://hr.uw.edu/labor/unions/uaw/contract'
    },
    getSettings_: () => ctx.CONFIG,
    parseUwEmailList_: (s) => [String(s || '').trim()]
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'WebApp.gs'), 'utf8'), ctx);

  ['apply', 'offer', 'job-description', 'mid-quarter-checkin', 'my-profile'].forEach((k) => {
    const trust = ctx.renderTaStudentTrustHtml_(k);
    assert.ok(trust.includes('No AI scores or reads your work'), k + ' trust box must promise no AI');
    assert.ok(trust.includes('No activity or reading-time tracking'), k + ' trust box must promise no activity tracking');
    assert.ok(trust.includes('Who can see this:') && trust.includes('Who cannot see this:'), k + ' trust box must state both who can and cannot see');
    assert.ok(!/\btitle\s*=\s*"/.test(trust), k + ' trust HTML must contain zero native title= attributes');

    const sup = ctx.renderTaStudentSupportHtml_(k);
    assert.ok(sup.includes('agp-advisor@uw.edu') && sup.includes('bmarwick@uw.edu'), k + ' support box must include department humans');
    assert.ok(sup.includes('washington.edu/ombud') && sup.includes('uaw4121.org'), k + ' support box must link UW Ombud and UAW Local 4121');
  });
});

test('BE2: All 5 TA Allocation student templates wire trust/support strips and supportive framing with zero title=', () => {
  const apply = fs.readFileSync(path.join(TA_APP, 'StudentApplyPage.html'), 'utf8');
  assert.ok(apply.includes("renderTaStudentTrustHtml_('apply')"));
  assert.ok(apply.includes("renderTaStudentSupportHtml_('apply')"));
  assert.ok(apply.includes('Academic Notification does not block TA eligibility'));
  assert.ok(!/\btitle\s*=\s*"/.test(apply));

  const offer = fs.readFileSync(path.join(TA_APP, 'OfferConfirmPage.html'), 'utf8');
  assert.ok(offer.includes("renderTaStudentTrustHtml_('offer')"));
  assert.ok(offer.includes("renderTaStudentSupportHtml_('offer')"));
  assert.ok(offer.includes('never held against you'));
  assert.ok(!/\btitle\s*=\s*"/.test(offer));

  const jd = fs.readFileSync(path.join(TA_APP, 'JobDescriptionPage.html'), 'utf8');
  assert.ok(jd.includes("renderTaStudentTrustHtml_('job-description')"));
  assert.ok(jd.includes("renderTaStudentSupportHtml_('job-description')"));
  assert.ok(!/\btitle\s*=\s*"/.test(jd));

  const mq = fs.readFileSync(path.join(TA_APP, 'MidQuarterCheckInPage.html'), 'utf8');
  assert.ok(mq.includes("renderTaStudentTrustHtml_('mid-quarter-checkin')"));
  assert.ok(mq.includes("renderTaStudentSupportHtml_('mid-quarter-checkin')"));
  assert.ok(mq.includes('for your workload protection'));
  assert.ok(mq.includes('never to micromanage you'));
  assert.ok(!/\btitle\s*=\s*"/.test(mq));

  const sp = fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8');
  assert.ok(sp.includes("renderTaStudentTrustHtml_('my-profile')"));
  assert.ok(sp.includes("renderTaStudentSupportHtml_('my-profile')"));
  assert.ok(sp.includes('No activity tracking'));
  assert.ok(!/\btitle\s*=\s*"/.test(sp));
});

test('BE3: Graduate Review student pages render anti-surveillance trust strips, section visibility badges, and softened prompts', () => {
  const grCtx = {
    C_: () => ({
      GPC_NAME: 'Ben Marwick',
      GPC_EMAIL: 'bmarwick@uw.edu',
      ADMIN_EMAIL: 'agp-advisor@uw.edu'
    }),
    parseAdminEmailList_: (s) => [String(s || '').trim()]
  };
  vm.createContext(grCtx);
  vm.runInContext(fs.readFileSync(path.join(GR_APP, 'WebApp.gs'), 'utf8'), grCtx);

  ['student', 'annual', 'ma'].forEach((k) => {
    const trust = grCtx.renderGprStudentTrustHtml_(k);
    assert.ok(trust.includes('No AI scores or reads your writing'), 'GR ' + k + ' trust box must promise no AI');
    assert.ok(trust.includes('Who can see this:') && trust.includes('Who cannot see this:'), 'GR ' + k + ' must state explicit boundaries');
  });
  const sup = grCtx.renderGprStudentSupportHtml_();
  assert.ok(sup.includes('washington.edu/ombud') && sup.includes('wellbeing.uw.edu'), 'GR support box must include Ombud and LiveWell/Counseling');

  const home = fs.readFileSync(path.join(GR_APP, 'Home.html'), 'utf8');
  assert.ok(home.includes("renderGprStudentTrustHtml_('student')"));
  assert.ok(home.includes('Graduate Program Coordinator (GPC) reads them for fairness and clarity'));

  const idx = fs.readFileSync(path.join(GR_APP, 'Index.html'), 'utf8');
  assert.ok(idx.includes("renderGprStudentTrustHtml_('annual')"));
  assert.ok(idx.includes('GPC Only · hidden from advisor · not in PDF'));
  assert.ok(idx.includes('You + Advisor only · not in PDF'));
  assert.ok(idx.includes('If any timeline shifted this year: context and what support would help'));
});

test('BE4: TA Evaluation Stage 2 student view clarifies signing != agreement, workload protection, and UAW/Ombud support', () => {
  const evalHtml = fs.readFileSync(path.join(EVAL_APP, 'Index.html'), 'utf8');
  assert.ok(evalHtml.includes('Your voice, your rights &amp; how this evaluation works'));
  assert.ok(evalHtml.includes('does <strong>not</strong> mean you have to agree with every word'));
  assert.ok(evalHtml.includes('No AI scores or reads your writing'));
  assert.ok(evalHtml.includes('protect your UAW Local 4121 workload boundary'));
  assert.ok(evalHtml.includes('uaw4121.org') && evalHtml.includes('washington.edu/ombud'));
});

test('BE5: Student emails across all 3 apps use protective, non-surveillance tone while preserving AR-7 and CF privacy invariants', () => {
  // TA Allocation TimesheetReminder + MidQuarterCheckIn
  const tsSrc = fs.readFileSync(path.join(TA_APP, 'TimesheetReminderService.gs'), 'utf8');
  assert.ok(tsSrc.includes('for your protection within your Academic Student Employee (ASE) appointment under the UAW Local 4121 contract'));
  assert.ok(tsSrc.includes('never to micromanage you'));

  const mqSrc = fs.readFileSync(path.join(TA_APP, 'MidQuarterCheckInService.gs'), 'utf8');
  assert.ok(mqSrc.includes('your course instructor never sees what you write without your explicit permission'));
  assert.ok(mqSrc.includes('asking for time') || mqSrc.includes('If you need a few extra days'));

  // TA Evaluation EmailEngine
  const evalEng = fs.readFileSync(path.join(EVAL_APP, 'EmailEngine.gs'), 'utf8');
  assert.ok(evalEng.includes('Signing confirms that you read the evaluation'));
  assert.ok(evalEng.includes('asking for time is always okay'));

  // Graduate Review CoreEmail: CF-9 & AR-1 updated; AR-7 remains byte-identical regardless of rating; CF-9 names no students
  const grCoreCtx = {
    escapeHtmlCore_: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    safeEmailUrlCore_: (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '')
  };
  vm.createContext(grCoreCtx);
  vm.runInContext(fs.readFileSync(path.join(GR_APP, 'CoreEmail.gs'), 'utf8'), grCoreCtx);

  const common = { firstName: 'Maya', gpcName: 'Ben Marwick', privacyUrl: 'https://example.org/privacy', reference: 'BE-TEST' };
  const cf9 = grCoreCtx.renderEmailTemplate_('CF-9', { quarter: 'Autumn 2027', url: 'https://example.org/cf' }, common);
  assert.ok(cf9.text.includes('never appear on your transcript'));
  assert.ok(!grCoreCtx.emailMentionsAny_(cf9, ['Devon Brooks', 'Jordan Chen']));

  const ar1 = grCoreCtx.renderEmailTemplate_('AR-1', { year: '2027', dueShort: 'May 15', dueLong: 'Saturday 15 May 2027', url: 'https://example.org/ar' }, common);
  assert.ok(ar1.text.includes('visibility badge before you type'));
  assert.ok(ar1.text.includes('need a few extra days'));

  const ar7Sat = grCoreCtx.renderEmailTemplate_('AR-7', { year: '2027', url: 'https://example.org/ar7', rating: 'SATISFACTORY' }, common);
  const ar7Unsat = grCoreCtx.renderEmailTemplate_('AR-7', { year: '2027', url: 'https://example.org/ar7', rating: 'UNSATISFACTORY' }, common);
  assert.strictEqual(ar7Sat.html, ar7Unsat.html, 'AR-7 HTML must remain byte-for-byte identical regardless of rating');
  assert.strictEqual(ar7Sat.text, ar7Unsat.text, 'AR-7 text must remain byte-for-byte identical regardless of rating');
});

console.log('\nWave BE test summary: ' + passed + ' passed.');
