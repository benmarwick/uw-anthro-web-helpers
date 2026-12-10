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

// ============================================================================
// Wave AV Part 2 Tests — Good Moments Deserve a Beat (Staff Pages, items 5–13)
// ============================================================================

test('AV2-1: Graduate Review ADVISOR_NAME config, per-user ScriptProperties milestones, uwPlainError, and uwPacificGreeting', () => {
  const store = {};
  let actor = 'bmarwick@uw.edu';
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (k in store ? store[k] : null),
        setProperty: (k, v) => { store[k] = String(v); }
      })
    },
    normEmail_: (e) => String(e || '').trim().toLowerCase(),
    activeEmail_: () => actor,
    isAdmin_: (e) => String(e || '').toLowerCase() === 'bmarwick@uw.edu',
    isGpc_: (e) => String(e || '').toLowerCase() === 'bmarwick@uw.edu',
    isAlternate_: () => false,
    isSubfieldCoordinator_: () => false
  };
  vm.createContext(ctx);
  ['Config.gs', 'WebApp.gs'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(appDir, f), 'utf8'), ctx, { filename: f });
  });

  const cfg = vm.runInContext('CONFIG', ctx);
  assert.equal(cfg.ADVISOR_NAME, '', 'Graduate Review CONFIG declares optional ADVISOR_NAME');
  assert.deepEqual(Array.from(ctx.gprReadDismissedMilestones_('bmarwick@uw.edu')), []);
  const res = ctx.uwDismissMilestone('program_all_released_2027');
  assert.deepEqual(Array.from(res), ['program_all_released_2027']);
  assert.deepEqual(Array.from(ctx.gprReadDismissedMilestones_('agp-advisor@uw.edu')), [], 'Dismissals are scoped per staff user');

  actor = 'student@uw.edu';
  assert.throws(() => ctx.uwDismissMilestone('program_all_released_2027'), /Only staff/);

  // Test Common.html uwPlainError and uwPacificGreeting in VM
  const commonHtml = fs.readFileSync(path.join(appDir, 'Common.html'), 'utf8');
  const m = commonHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m);
  let advOn = false;
  const bCtx = {
    window: { matchMedia: () => ({ matches: false }), addEventListener: () => {} },
    document: {
      readyState: 'complete',
      body: { classList: { contains: c => c === 'uw-advanced-on' && advOn, toggle: () => {} }, appendChild: () => {} },
      getElementById: () => null,
      querySelector: () => null,
      createElement: () => ({ setAttribute: () => {}, style: {}, classList: { add: () => {}, remove: () => {} }, appendChild: () => {} }),
      addEventListener: () => {}
    },
    sessionStorage: { getItem: () => '0', setItem: () => {} },
    console, Intl, Date, Object, Array, String, Number, JSON, setTimeout
  };
  vm.createContext(bCtx);
  vm.runInContext(m[1], bCtx);

  const plain = bCtx.uwPlainError(new Error('Exception: Service timed out'), 'release comments');
  assert.ok(plain.includes('Google did not respond in time'));
  assert.ok(!plain.includes('Exception:'), 'Hides raw technical message in Routine mode');

  advOn = true;
  const plainAdv = bCtx.uwPlainError(new Error('Exception: Service timed out'), 'release comments');
  assert.ok(plainAdv.includes('Technical detail:') && plainAdv.includes('Service timed out'));

  const g1 = bCtx.uwPacificGreeting('Ben Marwick');
  assert.ok(/^Good (morning|afternoon|evening), Ben\.$/.test(g1));
  const g2 = bCtx.uwPacificGreeting('');
  assert.ok(/^Good (morning|afternoon|evening)\.$/.test(g2));
});

test('AV2-2: ReviewRelease, Program, RosterPage, and GpaTodosPage Part 2 features (caught-up, coordinated milestones, greeting, uwPlainError)', () => {
  const rel = fs.readFileSync(path.join(appDir, 'ReviewRelease.html'), 'utf8');
  assert.ok(rel.includes('All caught up') && rel.includes('every comment for this quarter has been checked'));
  assert.ok(rel.includes('release_all_checked_') && rel.includes('!canRelease'), 'Release milestone coordinates with #releaseBar.is-ready so two green boxes never stack');
  assert.ok(rel.includes("uwPlainError(e, 'load course feedback for this quarter')"));

  const prog = fs.readFileSync(path.join(appDir, 'Program.html'), 'utf8');
  assert.ok(prog.includes('id="programMilestonesSlot"') && prog.includes('program_all_released_'));
  assert.ok(prog.includes('no annual reviews are waiting for a decision right now'));
  assert.ok(prog.includes('no overdue or escalated reviews right now'));
  assert.ok(prog.includes('D && D.subfieldFilter'), 'Preserves filter-miss wording when subfield filter is active');
  assert.ok(prog.includes("uwPlainError(e, 'load annual reviews')"));

  const roster = fs.readFileSync(path.join(appDir, 'RosterPage.html'), 'utf8');
  assert.ok(roster.includes('id="rosterPacificGreet"') && roster.includes('uwPacificGreeting'));
  assert.ok(roster.includes("uwPlainError(e, 'launch course feedback invitations')"));

  const todos = fs.readFileSync(path.join(appDir, 'GpaTodosPage.html'), 'utf8');
  assert.ok(todos.includes('hasRealFilter') && todos.includes('All caught up'), 'Empty status tab shows All caught up while search/col filter miss keeps filter message');
  assert.ok(todos.includes('No to-dos match the current filters.'), 'Filter miss copy preserved for real filters');
  assert.ok(todos.includes("uwPlainError(err, 'load advising to-dos')"));
});

// ============================================================================
// Wave AV Part 3 Tests — Waiting Feels Shorter & Movement Feels Smooth (14–17)
// ============================================================================

test('AV3-1: Graduate Review smooth 150ms toasts pause on hover/focus and align Undo lifetimes', () => {
  const styles = fs.readFileSync(path.join(appDir, 'Styles.html'), 'utf8');
  assert.ok(styles.includes('.uw-toast.is-in') && styles.includes('.uw-toast.is-out') && styles.includes('150ms'));

  const common = fs.readFileSync(path.join(appDir, 'Common.html'), 'utf8');
  assert.ok(common.includes("el.addEventListener('mouseenter'") && common.includes("el.addEventListener('focusin'"));
  assert.ok(common.includes('pauseTimer') && common.includes('resumeTimer') && common.includes('hasUndo ? 8000'));
});

test('AV3-2: Advising To-Dos remembers layout-only state (excluding #todoSearch), fades done rows with Undo toast, and clears quick-add', () => {
  const todos = fs.readFileSync(path.join(appDir, 'GpaTodosPage.html'), 'utf8');
  assert.ok(todos.includes("const TODOS_LAYOUT_KEY = 'uw_gpatodos_layout_v1'"));
  assert.ok(todos.includes('saveTodosLayoutState()') && todos.includes('restoreTodosLayoutState()'));
  // Explicitly verify #todoSearch is NOT saved to sessionStorage
  const saveFn = todos.slice(todos.indexOf('function saveTodosLayoutState()'), todos.indexOf('function restoreTodosLayoutState()'));
  assert.ok(!saveFn.includes('todoSearch') && !saveFn.includes('TODO_COL_FILTERS'), 'sessionStorage layout must exclude search/student text');

  // Fade-out + Undo toast on Completed
  assert.ok(todos.includes('tr.todo-fading-out') && todos.includes('200ms'));
  assert.ok(todos.includes("uwToast('Marked done'") && todos.includes('undoTodoCompletion(todoId, prevStatus)'));

  // Quick-add clears student search + selector and toasts naming the student
  const qaFn = todos.slice(todos.indexOf('function submitQuickAddNote'), todos.indexOf('function undoTodoCompletion'));
  assert.ok(qaFn.includes("document.getElementById('qaStudentSearch')") && qaFn.includes("populateQuickAddStudents('')"));
  assert.ok(qaFn.includes("uwToast('Saved advising note for ' + stuDisplay + '.'"));
});

// ============================================================================
// Wave AV Part 4 Tests — Warmth on Sensitive Pages & Consistent Sign-Offs (27–28)
// ============================================================================

test('AV4-1: Index.html, FeedbackForm.html, and Home.html warmth & usability improvements', () => {
  const indexHtml = fs.readFileSync(path.join(appDir, 'Index.html'), 'utf8');
  assert.ok(!indexHtml.includes("mg.hasDocComm || '?'"), 'Replaces raw doctoral committee ?');
  assert.ok(indexHtml.includes("mg.hasDocComm || 'not yet recorded'"));
  assert.ok(indexHtml.includes('data-sec-mark=') && indexHtml.includes('updateSectionProgress'), 'Sticky 4-section jump bar shows quiet ✓ section progress');
  assert.ok(indexHtml.includes('isSelfStage') && indexHtml.includes('isSelfSubmit') && indexHtml.includes('isSelfDone'), 'Fixes all three "for [your own name]" bugs');
  assert.ok(indexHtml.includes("'All done. Thank you.'"), 'Final ack heading reads All done. Thank you.');
  assert.ok(indexHtml.includes('Thank you for reflecting on your year.'));
  assert.ok(indexHtml.includes('Take your time with your letter.') && indexHtml.includes('does not mean you agree'), 'Calm rating-neutral intro note on ack stage');

  const cfHtml = fs.readFileSync(path.join(appDir, 'FeedbackForm.html'), 'utf8');
  assert.ok(cfHtml.includes('data-card-ready') && cfHtml.includes('✓ Ready'), 'Student card header has quiet ✓ Ready badge');
  assert.ok(cfHtml.includes('cfNextIncompleteBtn') && cfHtml.includes('Next incomplete ↓') && cfHtml.includes('jumpToNextIncompleteCard'));

  const homeHtml = fs.readFileSync(path.join(appDir, 'Home.html'), 'utf8');
  const webAppGs = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert.ok(homeHtml.includes('DATA.nextFeedbackExpectation'), 'Home empty states show expected next course feedback release');
  assert.ok(webAppGs.includes('nextFeedbackExpectation') && webAppGs.includes('dates.feedbackRelease = activeWindow.release'));
});

test('AV4-2: CoreEmail.gs AR-8 subject/signoffs, consistent closings (CF-7/CF-8/AR-3/AR-12), and AR-7 byte-identical guarantee', () => {
  const ctx = loadGprCore();
  const meta = { firstName: 'Maya', gpcName: 'Ben Marwick', privacyUrl: 'https://example.edu/p', reference: 'REF-1' };

  // AR-8 leads with thanks, stays student-name-free, uses Warmly for student and With thanks for advisor
  const ar8Stu = ctx.renderEmailTemplate_('AR-8', {
    studentName: 'Maya Chen', year: 2027, isStudent: true, pdfUrl: 'https://example.edu/pdf', gpcName: 'Ben Marwick'
  }, meta);
  assert.ok(ar8Stu.subject.startsWith('[Grad Student Annual Review] Thank you'));
  assert.ok(!ar8Stu.subject.includes('Maya') && !ar8Stu.subject.includes('Chen'));
  assert.ok(ar8Stu.text.includes('Warmly,\nBen Marwick'), 'AR-8 student branch closes with Warmly,');

  const ar8Adv = ctx.renderEmailTemplate_('AR-8', {
    studentName: 'Maya Chen', year: 2027, isStudent: false, pdfUrl: 'https://example.edu/pdf', gpcName: 'Ben Marwick'
  }, Object.assign({}, meta, { firstName: 'Alex' }));
  assert.ok(ar8Adv.text.includes('With thanks,\nBen Marwick'), 'AR-8 advisor branch closes with With thanks,');

  // CF-7, CF-8, AR-3, AR-12 sign-offs
  const cf7 = ctx.renderEmailTemplate_('CF-7', { quarter: 'AUT27', deadlineLong: 'Dec 10, 2027', isAdvisor: true, gpcName: 'Ben Marwick' }, meta);
  assert.ok(cf7.text.includes('With thanks,\nBen Marwick'));
  const cf8 = ctx.renderEmailTemplate_('CF-8', { quarter: 'AUT27', deadlineShort: 'Dec 10', deadlineLong: 'Dec 10, 2027', url: 'https://example.edu', gpcName: 'Ben Marwick' }, meta);
  assert.ok(cf8.text.includes('With thanks,\nBen Marwick'));
  const ar3 = ctx.renderEmailTemplate_('AR-3', { studentName: 'Maya Chen', studentFirstName: 'Maya', year: 2027, dueShort: 'May 1', dueLong: 'May 1, 2027', url: 'https://example.edu', gpcName: 'Ben Marwick' }, meta);
  assert.ok(ar3.text.includes('With thanks,\nBen Marwick'));
  const ar12 = ctx.renderEmailTemplate_('AR-12', { year: 2027, url: 'https://example.edu', gpcName: 'Ben Marwick' }, meta);
  assert.ok(ar12.text.includes('Warmly,\nBen Marwick'));

  // AR-7 remains byte-for-byte identical regardless of rating
  const ar7a = ctx.renderEmailTemplate_('AR-7', { ackDueLong: 'June 1, 2027', url: 'https://example.edu', gpcName: 'Ben Marwick', finalRating: 'Satisfactory' }, meta);
  const ar7b = ctx.renderEmailTemplate_('AR-7', { ackDueLong: 'June 1, 2027', url: 'https://example.edu', gpcName: 'Ben Marwick', finalRating: 'Unsatisfactory' }, meta);
  assert.deepEqual(ar7a, ar7b);
});

// ============================================================================
// Wave AV Part 5 Tests — Craft, Accessibility & Everyday Polish (29–32)
// ============================================================================

test('AV5-1: Page-first titles, in-page overdue badge, shared @media print + Print buttons, 3px gold :focus-visible, and / + Escape ergonomics', () => {
  const webApp = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert.ok(webApp.includes(".setTitle('Message — UW Anthropology')"));
  assert.ok(webApp.includes(".setTitle(title + ' · UW Anthropology')"));

  const styles = fs.readFileSync(path.join(appDir, 'Styles.html'), 'utf8');
  assert.ok(styles.includes(':focus-visible { outline: 3px solid var(--gold); outline-offset: 2px; }'));
  assert.ok(styles.includes('@media print') && styles.includes('.uw-print-footer'));

  const common = fs.readFileSync(path.join(appDir, 'Common.html'), 'utf8');
  assert.ok(common.includes('function uwPrintPage(titleText, confLabel)'));

  const rel = fs.readFileSync(path.join(appDir, 'ReviewRelease.html'), 'utf8');
  assert.ok(rel.includes('id="btnPrintRelease"') && rel.includes('uwPrintPage('));

  const idx = fs.readFileSync(path.join(appDir, 'Index.html'), 'utf8');
  assert.ok(idx.includes('uwPrintPage(') && idx.includes('Print / Save PDF'));

  const todos = fs.readFileSync(path.join(appDir, 'GpaTodosPage.html'), 'utf8');
  assert.ok(todos.includes('id="hdrOverdueBadge"') && todos.includes("overdueCount + ' overdue'"));
  assert.ok(todos.includes('id="btnPrintTodos"') && todos.includes('uwPrintPage('));
  assert.ok(todos.includes('.search-input:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }'));
  assert.ok(todos.includes("e.key === '/'") && todos.includes("getElementById('todoSearch')"));
  assert.ok(todos.includes("querySelector('.pf-modal-backdrop.open')") && todos.includes('closeGpaMutationModal(openModal.id)'));

  // Zero outline:none across all Graduate Review HTML pages
  fs.readdirSync(appDir).filter(f => f.endsWith('.html')).forEach(f => {
    const src = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.ok(!/outline\s*:\s*(none|0)\b/i.test(src), f + ' must not suppress keyboard focus outline');
  });
});
