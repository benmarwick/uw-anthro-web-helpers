/**
 * Wave AV Part 1 Verification Suite — TA Evaluation (trust, privacy & comfort)
 *
 * Covers:
 * - AV1-1: Shared greeting helper (evalExtractFirstName_, evalFormatGreeting_, renderEmail_)
 *          producing warm accurate greetings (no "Dear there,", "Dear Instructor,", or "Dear Marwick,,")
 * - AV1-2: Harmonized 12-hour timestamp formatting in Index.html (3:42 PM) and zero localStorage writes
 * - AV1-3: Unified prefers-reduced-motion rules in Index.html (scroll-behavior: auto, dotted ring .uw-spin,
 *          paused transitions, uwScrollIntoView/uwScrollTo across all 4 smooth scroll sites)
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appDir = path.join(__dirname, '..');

function loadEvalEmailCtx() {
  const sent = [];
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    DAY_MS_: 86400000,
    getConfig_: () => ({
      APP_URL: 'https://script.google.com/macros/s/EVAL/exec',
      ADMIN_EMAIL: 'bmarwick@uw.edu',
      GPC_NAME: 'Ben Marwick',
      COMPLETION_CC_EMAIL: 'agp-advisor@uw.edu',
      EVAL_MINUTES: 10,
      MAX_REMINDERS: 3,
      PRIVACY_URL: 'https://www.washington.edu/online/privacy/'
    }),
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' },
    Utilities: { formatDate: () => 'Friday, June 18' },
    GmailApp: { sendEmail: (to, subject, body, opts) => sent.push({ to, subject, body, opts }) },
    dueDateForStep_: () => new Date('2027-06-18T12:00:00Z'),
    stageActionForStatus_: (s) => s === 'TA_RESPONSE_PENDING' ? 'ta_respond' : 'prof_eval',
    stepStartFromExpiry_: () => new Date(Date.now() - 2 * 86400000),
    normEmail_: (e) => String(e || '').trim().toLowerCase(),
    logError_: () => {},
    enqueueDeadLetter_: () => {},
    DLQ_ACTIONS: { SEND_EMAIL: 'SEND_EMAIL', SEND_COMPLETION: 'SEND_COMPLETION' }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EmailEngine.gs'), 'utf8'), ctx, { filename: 'EmailEngine.gs' });
  return { ctx, sent };
}

test('AV1-1: evalExtractFirstName_, evalFormatGreeting_, and renderEmail_ produce warm accurate greetings', () => {
  const { ctx, sent } = loadEvalEmailCtx();

  assert.equal(ctx.evalExtractFirstName_('Marwick, Ben', ''), 'Ben');
  assert.equal(ctx.evalExtractFirstName_('Marwick, Ben', 'Benny'), 'Benny');
  assert.equal(ctx.evalExtractFirstName_('KIM, HANA', ''), 'Hana');
  assert.equal(ctx.evalExtractFirstName_('Marwick,', ''), '');
  assert.equal(ctx.evalExtractFirstName_('ta@uw.edu', ''), '');
  assert.equal(ctx.evalExtractFirstName_('there', ''), '');
  assert.equal(ctx.evalFormatGreeting_('', ''), 'Hello,');
  assert.equal(ctx.evalFormatGreeting_('Patel, Priya', ''), 'Dear Priya,');

  // Stage 2 invite with blank TA name -> "Hello," (never "Dear there,")
  ctx.sendTAResponseInvite_({
    evaluationId: 'EVAL-1', token: 'tok1', courseCode: 'ANTH 101', term: 'Spring 2027',
    profName: 'Ben Marwick', taName: '', taEmail: 'ta@uw.edu'
  });
  assert.equal(sent.length, 1);
  assert.ok(sent[0].body.startsWith('Hello,'), 'Blank TA name must greet with Hello,');
  assert.ok(!/Dear\s+there/i.test(sent[0].body));

  // Stage 2 invite with "Last, First" TA name -> "Dear Taylor,"
  ctx.sendTAResponseInvite_({
    evaluationId: 'EVAL-2', token: 'tok2', courseCode: 'ANTH 101', term: 'Spring 2027',
    profName: 'Ben Marwick', taName: 'Nguyen, Taylor', taEmail: 'ta@uw.edu'
  });
  assert.ok(sent[1].body.startsWith('Dear Taylor,'));

  // Stage 1 invite with blank prof name -> "Hello," (never "Dear Instructor,")
  ctx.sendProfEvaluationInvite_({
    evaluationId: 'EVAL-3', token: 'tok3', courseCode: 'ANTH 101', term: 'Spring 2027',
    profName: '', profEmail: 'prof@uw.edu', taName: 'Taylor Nguyen'
  });
  assert.ok(sent[2].body.startsWith('Hello,'));
  assert.ok(!/Dear\s+Instructor/i.test(sent[2].body));

  // Reminder for TA_RESPONSE_PENDING with blank name -> "Hello,"
  ctx.sendReminderEmail_({
    email: 'ta@uw.edu', name: '', action: 'TA_RESPONSE_PENDING', link: 'https://example.edu/e',
    evaluationId: 'EVAL-4', courseCode: 'ANTH 101', term: 'Spring 2027',
    reminderCount: 1, taName: '', profName: 'Ben Marwick'
  });
  assert.ok(sent[3].body.startsWith('Hello,'));
  assert.ok(!/Dear\s+there/i.test(sent[3].body));
});

test('AV1-2 & AV1-3: TA Evaluation Index.html harmonizes 12-hour timestamps, stops reduced-motion animations, and routes all smooth scrolls', () => {
  const indexHtml = fs.readFileSync(path.join(appDir, 'Index.html'), 'utf8');

  assert.ok(!indexHtml.includes('localStorage.setItem') && !indexHtml.includes('localStorage.getItem'),
    'TA Evaluation Index.html must never write/read student text in localStorage');
  assert.ok(indexHtml.includes("hour12: true"), 'fmtTime() must format 12-hour timestamps');
  assert.ok(indexHtml.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(indexHtml.includes('html { scroll-behavior: auto !important; }'));
  assert.ok(indexHtml.includes('.uw-spin { animation: none !important; border-style: dotted !important; }'));
  assert.ok(!/\.uw-spin\s*\{\s*animation-duration\s*:/i.test(indexHtml));
  assert.ok(indexHtml.includes('function uwPrefersReducedMotion()'));
  assert.ok(indexHtml.includes('function uwScrollIntoView(el, opts)'));
  assert.ok(indexHtml.includes('function uwScrollTo(opts)'));
  assert.ok(!/scrollIntoView\s*\(\s*\{[^}]*behavior\s*:\s*['"]smooth['"]/.test(indexHtml));
  assert.ok(!/scrollTo\s*\(\s*\{[^}]*behavior\s*:\s*['"]smooth['"]/.test(indexHtml));

  // Verify Index.html JS still compiles cleanly
  const noNonce = indexHtml.replace(/<script\s+nonce="<\?=\s*nonce\s*\|\|\s*''\s*\?>">/, '<script>');
  const m = noNonce.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(m);
  const cleanedJs = m[1].replace(/<\?(?:!=|=)[\s\S]*?\?>/g, '""');
  new vm.Script(cleanedJs, { filename: 'ta-eval-index-av1.js' });
});

// ============================================================================
// Wave AV Part 4 Tests — Less Fatigue & More Warmth in TA Evaluation (26 & 28)
// ============================================================================

test('AV4-1: TA Evaluation post-submit Next TA handoff, Stage 1 Undo + No concerns helper, Stage 2 safety line, and personal thanks', () => {
  const webApp = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert.ok(webApp.includes('nextOpenLinks: nextOpenLinks'), 'submitForm returns remaining open links on submit');
  assert.ok(webApp.includes('html.openLinks = openLinks'), 'renderCompleted_ passes openLinks to CompletedView');
  assert.ok(webApp.includes('emailed to the instructor, the TA, and the Graduate Program Advisor.'), 'Finalized view names Graduate Program Advisor');

  const indexHtml = fs.readFileSync(path.join(appDir, 'Index.html'), 'utf8');
  assert.ok(indexHtml.includes('id="dutyUndoBar"') && indexHtml.includes('btnUndoDutyBulk') && indexHtml.includes('Cleared '));
  assert.ok(indexHtml.includes('id="btnInsertNoConcerns"') && indexHtml.includes("'No concerns at this time.'"));
  assert.ok(indexHtml.includes('This is your space to share context, reflect on what went well'));
  assert.ok(indexHtml.includes("profName: '<?= row.profName ?>'") && indexHtml.includes("term: '<?= row.term ?>'"));
  assert.ok(indexHtml.includes('result.nextOpenLinks') && indexHtml.includes('Open next &rarr;'));
  assert.ok(indexHtml.includes('thank you for wrapping up the quarter with your teaching team.'));

  const compHtml = fs.readFileSync(path.join(appDir, 'CompletedView.html'), 'utf8');
  assert.ok(compHtml.includes('for teaching together this quarter.') && compHtml.includes('Open next &rarr;'));
  assert.ok(compHtml.includes('thank you for wrapping up the quarter with your teaching team.'));

  // Verify Index.html JS still compiles cleanly
  const noNonce = indexHtml.replace(/<script\s+nonce="<\?=\s*nonce\s*\|\|\s*''\s*\?>">/, '<script>');
  const m = noNonce.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(m);
  new vm.Script(m[1].replace(/<\?(?:!=|=)[\s\S]*?\?>/g, '""'), { filename: 'ta-eval-index-av4.js' });
});

test('AV4-2: TA Evaluation EmailEngine personal completion thanks, audience-appropriate sign-offs, and zero em-dashes', () => {
  const { ctx, sent } = loadEvalEmailCtx();

  ctx.sendProfEvaluationInvite_({ evaluationId: 'E1', token: 't1', courseCode: 'ANTH 101', term: 'Spring 2027', profName: 'Min Kim', profEmail: 'mkim@uw.edu', taName: 'Maya Chen' });
  ctx.sendTAResponseInvite_({ evaluationId: 'E1', token: 't2', courseCode: 'ANTH 101', term: 'Spring 2027', profName: 'Min Kim', taName: 'Maya Chen', taEmail: 'maya@uw.edu' });
  ctx.sendCompletionEmail_('mkim@uw.edu', 'maya@uw.edu', null, { evaluationId: 'E1', courseCode: 'ANTH 101', term: 'Spring 2027', profName: 'Min Kim', taName: 'Maya Chen' });

  assert.ok(sent[0].body.includes('With thanks,'), 'Faculty invite closes with With thanks,');
  assert.ok(sent[1].body.includes('Warmly,'), 'TA invite closes with Warmly,');
  assert.ok(sent[2].body.includes('Thank you, Prof. Kim and Maya, for teaching together in ANTH 101 this quarter.'));
  assert.ok(sent[2].body.includes('Warmly,'));
  sent.forEach(m => {
    const html = (m.opts && m.opts.htmlBody) || '';
    assert.ok(!m.subject.includes('\u2014') && !m.body.includes('\u2014') && !html.includes('\u2014'), 'TA Eval emails keep zero em-dashes');
  });
});

// ============================================================================
// Wave AV Part 5 Tests — Craft, Accessibility & Everyday Polish (29–32)
// ============================================================================

test('AV5-1: TA Evaluation page-first server titles, print styles + Print / Save PDF on CompletedView, and unified 3px gold :focus-visible', () => {
  const webApp = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert.ok(!webApp.includes(".setTitle('UW Anthropology"));
  assert.ok(webApp.includes("setTitle('TA Evaluation ("));

  ['Index.html', 'CompletedView.html', 'ErrorView.html'].forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.ok(src.includes(':focus-visible { outline: 3px solid var(--uw-gold); outline-offset: 2px; }'), f + ' has unified 3px gold :focus-visible');
    assert.ok(!/outline\s*:\s*(none|0)\b/i.test(src), f + ' has zero outline:none');
  });

  const comp = fs.readFileSync(path.join(appDir, 'CompletedView.html'), 'utf8');
  assert.ok(comp.includes('@media print') && comp.includes('Print / Save PDF') && comp.includes('Confidential: ASE Personnel Record'));

  const idx = fs.readFileSync(path.join(appDir, 'Index.html'), 'utf8');
  assert.ok(idx.includes('Confidential: ASE Personnel Record'));
});
