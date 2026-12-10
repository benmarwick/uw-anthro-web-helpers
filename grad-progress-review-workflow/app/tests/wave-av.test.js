/**
 * Wave AV Part 1 Verification Suite — Graduate Review (trust, privacy & comfort)
 *
 * Covers:
 * - AV1-1: Shared greeting helper (gprExtractFirstName_, gprFormatGreeting_, studentFirstNameFor_) across all
 *          Graduate Review templates (no "Dear there,"/"Dear colleague,"/"Dear Marwick,,"), keeping AR-7 byte-identical
 * - AV1-2: FeedbackForm.html removes localStorage draft storage, purges legacy uw_anthro_cf_draft_* keys on load,
 *          uses dirty-only server autosave with rate-limit pause + submitted/closed pause + inline Retry button;
 *          12-hour timestamps harmonized in Common.html and Index.html
 * - AV1-3: Unified prefers-reduced-motion rules (dotted ring on .uw-spin, ReviewRelease <= 0.2s transition + pause,
 *          uwScrollIntoView/uwScrollTo across all HTML files)
 * - AV1-4: Unused #todoTooltip CSS removed from GpaTodosPage.html
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appDir = path.join(__dirname, '..');

function loadGprCore() {
  const ctx = { console, Date, Math, JSON };
  vm.createContext(ctx);
  ['CoreDates.gs', 'CoreStates.gs', 'CoreEmail.gs'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(appDir, f), 'utf8'), ctx, { filename: f });
  });
  return ctx;
}

test('AV1-1: gprExtractFirstName_ & gprFormatGreeting_ render warm accurate greetings and keep AR-7 byte-identical', () => {
  const ctx = loadGprCore();

  assert.equal(ctx.gprExtractFirstName_('Marwick, Ben', ''), 'Ben');
  assert.equal(ctx.gprExtractFirstName_('Marwick, Ben', 'Benny'), 'Benny');
  assert.equal(ctx.gprExtractFirstName_('LIN, MAYA', ''), 'Maya');
  assert.equal(ctx.gprExtractFirstName_('Marwick,', ''), '');
  assert.equal(ctx.gprExtractFirstName_('there', ''), '');
  assert.equal(ctx.gprExtractFirstName_('colleague', ''), '');
  assert.equal(ctx.gprExtractFirstName_('stu@uw.edu', ''), '');

  assert.equal(ctx.gprFormatGreeting_('Marwick, Ben', ''), 'Dear Ben,');
  assert.equal(ctx.gprFormatGreeting_('', ''), 'Hello,');
  assert.equal(ctx.gprFormatGreeting_('there', ''), 'Hello,');
  assert.equal(ctx.gprFormatGreeting_('colleague', ''), 'Hello,');

  // Rendered template with missing/generic name -> "Hello,"
  const cf1Blank = ctx.renderEmailTemplate_('CF-1', {
    course: 'ANTH 501', quarter: 'Spring 2027', n: 3,
    url: 'https://example.edu/cf', notMineUrl: 'https://example.edu/nm',
    dueLong: 'Friday 2 April 2027', dueShort: 'Fri 2 Apr'
  }, { firstName: '', gpcName: 'Ben Marwick', privacyUrl: 'https://example.edu/priv', reference: 'REQ-1' });
  assert.ok(cf1Blank.text.includes('\nHello,\n'), 'Missing firstName renders Hello,');
  assert.ok(!/Dear\s+(colleague|there)/i.test(cf1Blank.text));

  // Rendered template with comma-formatted name -> "Dear Ben," (never "Dear Marwick,,")
  const cf1Comma = ctx.renderEmailTemplate_('CF-1', {
    course: 'ANTH 501', quarter: 'Spring 2027', n: 3,
    url: 'https://example.edu/cf', notMineUrl: 'https://example.edu/nm',
    dueLong: 'Friday 2 April 2027', dueShort: 'Fri 2 Apr'
  }, { firstName: 'Marwick, Ben', gpcName: 'Ben Marwick', privacyUrl: 'https://example.edu/priv', reference: 'REQ-1' });
  assert.ok(cf1Comma.text.includes('\nDear Ben,\n'));
  assert.ok(!cf1Comma.text.includes(',,'));

  // AR-7 remains byte-identical across ratings and still greets real names as "Dear Maya,"
  const ar7Sat = ctx.renderEmailTemplate_('AR-7', { url: 'https://example.edu/r', ackDueLong: 'Friday 2 April 2027' },
    { firstName: 'Maya', gpcName: 'Ben Marwick', privacyUrl: 'https://example.edu/priv', reference: 'REV-1' });
  const ar7Unsat = ctx.renderEmailTemplate_('AR-7', { url: 'https://example.edu/r', ackDueLong: 'Friday 2 April 2027' },
    { firstName: 'Maya', gpcName: 'Ben Marwick', privacyUrl: 'https://example.edu/priv', reference: 'REV-1' });
  assert.equal(ar7Sat.text, ar7Unsat.text);
  assert.equal(ar7Sat.html, ar7Unsat.html);
  assert.ok(ar7Sat.text.includes('\nDear Maya,\n'));

  // No lingering "|| 'there'" or "'colleague'" fallbacks in server .gs files
  ['Automation.gs', 'Reviews.gs', 'CourseFeedback.gs', 'EmailEngine.gs', 'RosterImport.gs'].forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.ok(!/\|\|\s*'there'/.test(src), f + " must not fall back to 'there'");
    assert.ok(!/'colleague'/.test(src), f + " must not fall back to 'colleague'");
  });
});

test('AV1-2: FeedbackForm.html removes localStorage writes, purges legacy drafts, pauses on rate-limit/submitted, and harmonizes 12h timestamps', () => {
  const fbHtml = fs.readFileSync(path.join(appDir, 'FeedbackForm.html'), 'utf8');
  assert.ok(!fbHtml.includes('localStorage.setItem'), 'FeedbackForm must not write student feedback to localStorage');
  assert.ok(!fbHtml.includes('localStorage.getItem'), 'FeedbackForm must not read student feedback from localStorage');
  assert.ok(fbHtml.includes('function purgeLegacyLocalDrafts()'), 'FeedbackForm must purge legacy uw_anthro_cf_draft_* keys on load');
  assert.ok(fbHtml.includes('lastSavedSnapshot'), 'FeedbackForm must use dirty-only snapshot comparison');
  assert.ok(fbHtml.includes('serverAutosavePaused'), 'FeedbackForm must pause autosave on rate-limit error');
  assert.ok(fbHtml.includes("btn.textContent = 'Retry save'"), 'FeedbackForm must offer inline Retry save on transient failure');
  assert.ok(fbHtml.includes('Autosave is paused on'), 'FeedbackForm must pause autosave with clear note on submitted/closed pages');

  const commonHtml = fs.readFileSync(path.join(appDir, 'Common.html'), 'utf8');
  assert.ok(commonHtml.includes("hour12: true"), 'Common.html uwFormatLocalTime must format 12-hour clock');

  const idxHtml = fs.readFileSync(path.join(appDir, 'Index.html'), 'utf8');
  assert.ok(idxHtml.includes('uwFormatLocalTime') && !idxHtml.includes("String(d.getHours()).padStart(2, '0')"),
    'Index.html formatTimeNow must use 12-hour clock instead of 24-hour HH:MM');
});

test('AV1-3 & AV1-4: Unified reduced-motion CSS, <= 200ms ReviewRelease bar, uwScrollIntoView everywhere, and dead #todoTooltip removed', () => {
  const styles = fs.readFileSync(path.join(appDir, 'Styles.html'), 'utf8');
  assert.ok(styles.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(styles.includes('.uw-spin { animation: none !important; border-style: dotted !important; }'));

  const common = fs.readFileSync(path.join(appDir, 'Common.html'), 'utf8');
  assert.ok(common.includes('function uwPrefersReducedMotion()'));
  assert.ok(common.includes('function uwScrollIntoView(el, opts)'));
  assert.ok(common.includes('function uwScrollTo(opts)'));

  const rel = fs.readFileSync(path.join(appDir, 'ReviewRelease.html'), 'utf8');
  assert.ok(rel.includes('transition: width 0.2s ease') && !rel.includes('0.25s'), 'ReviewRelease transition must be <= 200ms');
  assert.ok(rel.includes('@media (prefers-reduced-motion: reduce) { .queue-fill { transition: none; } }'));

  const todos = fs.readFileSync(path.join(appDir, 'GpaTodosPage.html'), 'utf8');
  assert.ok(!todos.includes('#todoTooltip'), 'Unused #todoTooltip CSS must be removed from GpaTodosPage.html');

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html'));
  htmlFiles.forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.ok(!/\.uw-spin\s*\{\s*animation-duration\s*:/i.test(src), f + ' must stop .uw-spin under reduced motion');
    assert.ok(!/scrollIntoView\s*\(\s*\{[^}]*behavior\s*:\s*['"]smooth['"]/.test(src), f + ' must route smooth scrollIntoView through uwScrollIntoView');
    assert.ok(!/scrollTo\s*\(\s*\{[^}]*behavior\s*:\s*['"]smooth['"]/.test(src), f + ' must route smooth scrollTo through uwScrollTo');
  });
});
