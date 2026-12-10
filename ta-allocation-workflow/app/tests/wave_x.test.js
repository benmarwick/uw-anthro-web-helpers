/**
 * Wave X Test Suite (X1-X16: Header Layout Refactor, Uniform Toolbar, Unified Key Row,
 * Policy-Aware Tie Detection, Shared Equal-Unit Bullet Scale, Sentence-Case Eval Status,
 * Live Eval Deadlines Inline + Deep-Link, Updated KPI Strip, Minimalist Plain-Prose TA Eval Emails,
 * Dry-Run Disable Instructions & Step 1 Incoming Cohort Cleanup)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appDir, '../..');
const taEvalDir = path.join(repoRoot, 'ta-evaluation-workflow');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
Object.assign(global, eb);

const stu = require(path.join(appDir, 'StudentAppService.gs'));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    console.error('  FAIL:', name);
    throw err;
  }
}

console.log('Running Wave X (X1-X16: Headers, Key Row, Policy Ties, Equal-Unit Bullet, Eval Deadlines, KPIs, Plain-Prose TA Eval Emails & Safe-Mode Instructions) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. X1 + X2 + X12: Header layout refactor on LaunchPage & WorkbenchPage
// ---------------------------------------------------------------------------
test('X1 + X2 + X12: LaunchPage places eyebrow + #cycleSwitcherBar + Signed-in on .hdr-eyebrow-row and <h1> + #refreshStatusBtn on .hdr-title-row; WorkbenchPage places #cycleSwitcherBar on .hdr-eyebrow-row above <h1>', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const lHdr = launchHtml.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i);
  assert(lHdr, 'LaunchPage must have <header>');
  const lh = lHdr[1];
  const lEyebrowIdx = lh.indexOf('class="hdr-eyebrow-row"');
  const lTitleIdx = lh.indexOf('class="hdr-title-row"');
  const lAcadIdx = lh.indexOf('id="hdrAcademicStatus"');
  assert(lEyebrowIdx !== -1 && lTitleIdx > lEyebrowIdx && lAcadIdx > lTitleIdx, 'LaunchPage header must stack .hdr-eyebrow-row -> .hdr-title-row -> #hdrAcademicStatus');
  const lEyebrowChunk = lh.slice(lEyebrowIdx, lTitleIdx);
  assert(lEyebrowChunk.includes('UW ANTHROPOLOGY') && lEyebrowChunk.includes('id="cycleSwitcherBar"') && !lEyebrowChunk.includes('Signed in as'),
    'LaunchPage .hdr-eyebrow-row must contain eyebrow and #cycleSwitcherBar; the account is shown once, in the top banner (Wave AQ3)');
  const lTitleChunk = lh.slice(lTitleIdx, lAcadIdx);
  assert(lTitleChunk.includes('<h1') && lTitleChunk.includes('id="refreshStatusBtn"'),
    'LaunchPage .hdr-title-row must contain <h1> and #refreshStatusBtn inline');

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const wHdr = wbHtml.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i);
  assert(wHdr, 'WorkbenchPage must have <header>');
  const wh = wHdr[1];
  const wEyebrowIdx = wh.indexOf('class="hdr-eyebrow-row"');
  const wH1Idx = wh.indexOf('<h1');
  assert(wEyebrowIdx !== -1 && wH1Idx > wEyebrowIdx, 'WorkbenchPage must place .hdr-eyebrow-row above <h1>');
  const wEyebrowChunk = wh.slice(wEyebrowIdx, wH1Idx);
  assert(wEyebrowChunk.includes('UW ANTHROPOLOGY') && wEyebrowChunk.includes('id="cycleSwitcherBar"'),
    'WorkbenchPage .hdr-eyebrow-row must contain eyebrow and #cycleSwitcherBar');
});

// ---------------------------------------------------------------------------
// 2. X3 + X4 + X5: Uniform +Add button, unified Key row with inline counts & #fillSummaryBadge preserved
// ---------------------------------------------------------------------------
test('X3 + X4 + X5: WorkbenchPage styles #btnOpenAddAsgModal as btn secondary sm, unifies Key + #asgCountLabel in .asg-key-row, and stops renderFillTable overwriting #fillSummaryBadge', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(/class="btn secondary sm"\s+id="btnOpenAddAsgModal"|id="btnOpenAddAsgModal"\s+class="btn secondary sm"/.test(wbHtml),
    '#btnOpenAddAsgModal must use class="btn secondary sm"');

  const keyRowIdx = wbHtml.indexOf('class="asg-key-row"');
  assert(keyRowIdx !== -1, 'Tab 1 must define .asg-key-row');
  const keyRowChunk = wbHtml.slice(keyRowIdx, keyRowIdx + 900);
  ['id="fillSummaryBadge"', 'id="keyStaffedCnt"', 'id="keyNeedsTaCnt"', 'id="keyFundedCnt"', 'id="asgCountLabel"'].forEach(tok => {
    assert(keyRowChunk.includes(tok), '.asg-key-row missing token: ' + tok);
  });

  const fillStart = wbHtml.indexOf('function renderFillTable()');
  const fillEnd = wbHtml.indexOf('function svgMicroBar(', fillStart);
  assert(fillStart !== -1 && fillEnd > fillStart);
  assert(!wbHtml.slice(fillStart, fillEnd).includes("getElementById('fillSummaryBadge')"),
    'renderFillTable() must NOT overwrite #fillSummaryBadge');
});

// ---------------------------------------------------------------------------
// 3. X6: Policy-aware computePolicyTieFlags in WorkbenchPage.html
// ---------------------------------------------------------------------------
test('X6: computePolicyTieFlags ignores blank-ASE legacy rows and differing ASE criteria, flagging only genuine ASE Part I ties', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const fnMatch = wbHtml.match(/function\s+computePolicyTieFlags\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'WorkbenchPage.html must define computePolicyTieFlags');
  const ctx = { Array, String, Boolean };
  vm.runInNewContext(fnMatch[0], ctx);

  // Legacy blank-ASE rows sharing Rank=1 must NOT be flagged Tie
  const legacyFlags = ctx.computePolicyTieFlags([
    { Rank: 1, Program: 'PhD Anthropology' },
    { Rank: 1, Program: 'PhD Anthropology' }
  ]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(legacyFlags)), [false, false], 'Blank-ASE legacy rows must not be flagged as Tie');

  // Same Rank=1 with differing Guaranteed_Funding or in-dept vs external program must NOT be flagged Tie
  const diffFlags = ctx.computePolicyTieFlags([
    { Rank: 1, Program: 'PhD Anthropology', Credential_Strength: 'High', Guaranteed_Funding: 'Yes', C_Rank_Group: 'C1', Seniority: 3, Readiness_D1: 'Met', ACM_Score_D2: '4.5', CV_Status_D3: 'OK', Transcript_Status_D4: 'OK' },
    { Rank: 1, Program: 'PhD Anthropology', Credential_Strength: 'High', Guaranteed_Funding: 'No', C_Rank_Group: 'C1', Seniority: 3, Readiness_D1: 'Met', ACM_Score_D2: '4.5', CV_Status_D3: 'OK', Transcript_Status_D4: 'OK' },
    { Rank: 1, Program: 'External Sociology', Credential_Strength: 'High', Guaranteed_Funding: 'Yes', C_Rank_Group: 'C1', Seniority: 3, Readiness_D1: 'Met', ACM_Score_D2: '4.5', CV_Status_D3: 'OK', Transcript_Status_D4: 'OK' }
  ]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(diffFlags)), [false, false, false], 'Candidates differing on funding or in-dept program must not be flagged as Tie');

  // Genuine ASE Part I tie on all criteria MUST be flagged Tie
  const tieFlags = ctx.computePolicyTieFlags([
    { Rank: 2, Program: 'PhD Archaeology', Credential_Strength: 'High', Guaranteed_Funding: 'Yes', C_Rank_Group: 'C2', Seniority: 2, Readiness_D1: 'Met', ACM_Score_D2: '4.4', CV_Status_D3: 'OK', Transcript_Status_D4: 'OK' },
    { Rank: 2, Program: 'PhD Sociocultural Anthropology', Credential_Strength: 'High', Guaranteed_Funding: 'Yes', C_Rank_Group: 'C2', Seniority: 2, Readiness_D1: 'Met', ACM_Score_D2: '4.4', CV_Status_D3: 'OK', Transcript_Status_D4: 'OK' },
    { Rank: 3, Program: 'PhD Archaeology', Credential_Strength: 'Med', Guaranteed_Funding: 'No', C_Rank_Group: 'C3', Seniority: 1, Readiness_D1: 'Met', ACM_Score_D2: '4.0', CV_Status_D3: 'OK', Transcript_Status_D4: 'OK' }
  ]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(tieFlags)), [true, true, false], 'Genuine ASE Part I tied candidates must be flagged Tie');
});

// ---------------------------------------------------------------------------
// 4. X7: Shared Equal-Unit Scale Bullet Chart (2/2 is exact 2x of 1/1)
// ---------------------------------------------------------------------------
test('X7: buildCourseFillBulletSvg renders equal-unit scale where 2/2 purple span is exact 2x 1/1, proportional tick, equal bench units & +N overflow', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const fnMatch = wbHtml.match(/function\s+buildCourseFillBulletSvg\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'WorkbenchPage.html must define buildCourseFillBulletSvg');
  const ctx = {
    Math, Number, String,
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  };
  vm.runInNewContext(fnMatch[0], ctx);

  const sharedScale = { unitStep: 12, barW: 10, maxVisibleUnits: 12 };
  const oneOfOne = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'ANTH 101', slotsNeeded: 1, filled: 1, gap: 0, eligible: 5, waitlisted: 4 }, sharedScale);
  const twoOfTwo = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'ANTH 202', slotsNeeded: 2, filled: 2, gap: 0, eligible: 5, waitlisted: 3 }, sharedScale);

  const countPurple = s => (s.match(/fill="#4B2E83"/g) || []).length;
  assert.strictEqual(countPurple(oneOfOne), 1);
  assert.strictEqual(countPurple(twoOfTwo), 2, '2/2 must have exactly 2x the unit blocks of 1/1');

  // Verify tick moves proportionally by 1 * unitStep (13 -> 25, diff = 12)
  const tick1 = Number(oneOfOne.match(/x="(\d+)" y="2" width="2" height="18" fill="#1F2933"/)[1]);
  const tick2 = Number(twoOfTwo.match(/x="(\d+)" y="2" width="2" height="18" fill="#1F2933"/)[1]);
  assert.strictEqual(tick2 - tick1, sharedScale.unitStep, 'Needed tick must advance by exact unitStep per needed TA');

  // Verify #EAE6F3 eligible bench track has identical width (5 * 12 = 60) for both courses with eligible=5
  assert(oneOfOne.includes('width="60" height="14" fill="#EAE6F3"'));
  assert(twoOfTwo.includes('width="60" height="14" fill="#EAE6F3"'));

  // Verify spare #B4A7CE pips use exact same barW (10)
  assert.strictEqual((oneOfOne.match(/width="10" height="10" fill="#B4A7CE"/g) || []).length, 4);
  assert.strictEqual((twoOfTwo.match(/width="10" height="10" fill="#B4A7CE"/g) || []).length, 3);

  // Verify +N overflow when eligible > maxVisibleUnits
  const huge = ctx.buildCourseFillBulletSvg({ quarter: 'AUT26', course: 'ANTH 210', slotsNeeded: 2, filled: 2, gap: 0, eligible: 18, waitlisted: 16 }, sharedScale);
  assert(huge.includes('>+6</text>'), 'Eligible=18 with maxVisibleUnits=12 must show +6 overflow');
});

// ---------------------------------------------------------------------------
// 5. X8: Sentence-case TA Evaluation status labels with zero underscores
// ---------------------------------------------------------------------------
test('X8: formatEvalStatusLabel converts all TA Evaluation statuses to sentence case with zero underscores', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const fnMatch = wbHtml.match(/function\s+formatEvalStatusLabel\s*\([\s\S]*?\n    \}/);
  assert(fnMatch, 'WorkbenchPage.html must define formatEvalStatusLabel');
  const fmt = vm.runInNewContext('(' + fnMatch[0] + ')');

  assert.strictEqual(fmt('NOT_STARTED'), 'Not started');
  assert.strictEqual(fmt('PROF_EVAL_PENDING'), 'Professor evaluation pending');
  assert.strictEqual(fmt('TA_RESPONSE_PENDING'), 'TA response pending');
  assert.strictEqual(fmt('PROF_SIGN_PENDING'), 'Professor sign-off pending');
  assert.strictEqual(fmt('COMPLETED'), 'Completed');
  assert.strictEqual(fmt('ESCALATED'), 'Escalated');
  assert.strictEqual(fmt('TA_PDF_PENDING_REVIEW'), 'TA PDF pending review');
  ['NOT_STARTED', 'PROF_EVAL_PENDING', 'TA_RESPONSE_PENDING', 'PROF_SIGN_PENDING', 'COMPLETED', 'ESCALATED', 'CUSTOM_TA_STATE'].forEach(st => {
    assert(!fmt(st).includes('_'), 'Formatted label must contain zero underscores: ' + fmt(st));
  });
});

// ---------------------------------------------------------------------------
// 6. X9: Live TA Evaluation due dates in StudentAppService, WorkbenchPage & LaunchPage deep-link
// ---------------------------------------------------------------------------
test('X9: buildWorkbenchEvalTermDueDates_ computes short due dates; Workbench displays #evalDueDatesInline + Adjust dates; Launch auto-expands Step 8 on data-section=eval-deadlines', () => {
  const dueMap = stu.buildWorkbenchEvalTermDueDates_(
    [{ term: 'Autumn 2026' }],
    { Cycle_ID: '2026-27', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
    {
      stepDaysBeforeEnd: { prof_eval: 14, ta_respond: 7, prof_sign: 0 },
      quarterEndDates: { 'Autumn 2026': '2026-12-18', 'Winter 2027': '2027-03-19', 'Spring 2027': '2027-06-11' }
    },
    new Date('2026-11-15T20:00:00Z')
  );
  assert(dueMap['Autumn 2026'], 'Must compute due dates for Autumn 2026');
  assert(dueMap['Autumn 2026'].profEval.includes('Dec 4'), 'Autumn 2026 profEval due should be Dec 4 (got ' + dueMap['Autumn 2026'].profEval + ')');
  assert(dueMap['Autumn 2026'].taRespond.includes('Dec 11'), 'Autumn 2026 taRespond due should be Dec 11');
  assert(dueMap['Autumn 2026'].profSign.includes('Dec 18'), 'Autumn 2026 profSign due should be Dec 18');

  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  assert(stuSrc.includes('taEvalDeadlines:') && stuSrc.includes('launchEvalDeadlinesUrl:') && stuSrc.includes('section=eval-deadlines'));

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('id="evalDueDatesInline"') && wbHtml.includes('Adjust dates ↗') && wbHtml.includes('launchEvalDeadlinesUrl'));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('eval-deadlines') && launchHtml.includes('subEvalDeadlines') && launchHtml.includes('EXPANDED_TASKS.evaluationsAndTimesheets = true'));
});

// ---------------------------------------------------------------------------
// 7. X10: Workbench KPI strip replaces Offers Sent & Double-Booked with Mid-Quarter Check-Ins & TA Evaluations
// ---------------------------------------------------------------------------
test('X10: WorkbenchPage #kpiGrid removes Offers Sent & Double-Booked and adds Mid-Quarter Check-Ins & TA Evaluations', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const kpiStart = wbHtml.indexOf("document.getElementById('kpiGrid').innerHTML");
  assert(kpiStart !== -1);
  const kpiBlock = wbHtml.slice(kpiStart, kpiStart + 700);
  assert(!kpiBlock.includes("'Offers Sent'") && !kpiBlock.includes("'Double-Booked'"), '#kpiGrid must remove Offers Sent and Double-Booked');
  ['Funded Covered ⭐', 'Accepted', 'Declined', 'First-Time TAs', 'Mid-Quarter Check-Ins', 'TA Evaluations'].forEach(lbl => {
    assert(kpiBlock.includes(lbl), '#kpiGrid missing required KPI card: ' + lbl);
  });
});

// ---------------------------------------------------------------------------
// 8. X11: ta-evaluation-workflow/EmailEngine.gs minimalist plain-prose parity & README.md
// ---------------------------------------------------------------------------
test('X11: ta-evaluation-workflow/EmailEngine.gs uses minimalist plain-prose #8A5A00 template across all 7 senders with zero purple banners/buttons/tables/em-dashes', () => {
  const engineSrc = fs.readFileSync(path.join(taEvalDir, 'EmailEngine.gs'), 'utf8');
  const sent = [];
  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    DAY_MS_: 24 * 60 * 60 * 1000,
    DLQ_ACTIONS: { SEND_EMAIL: 'SEND_EMAIL', SEND_COMPLETION: 'SEND_COMPLETION' },
    getConfig_: () => ({
      APP_URL: 'https://script.google.com/eval/exec',
      ADMIN_EMAIL: 'gpc@uw.edu',
      GPC_NAME: 'Dr. Maya Lin',
      EVAL_MINUTES: 10,
      MAX_REMINDERS: 3,
      COMPLETION_CC_EMAIL: 'agp-advisor@uw.edu'
    }),
    normEmail_: s => String(s || '').trim().toLowerCase(),
    dueDateForStep_: () => new Date('2026-12-11T20:00:00Z'),
    stepStartFromExpiry_: () => new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
    stageActionForStatus_: st => st === 'TA_RESPONSE_PENDING' ? 'ta_respond' : (st === 'PROF_SIGN_PENDING' ? 'prof_sign' : 'prof_eval'),
    logError_: () => {},
    enqueueDeadLetter_: () => {},
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' },
    Utilities: { formatDate: (d, tz, fmt) => fmt.includes('EEEE') ? 'Friday, December 11' : 'Fri, Dec 11' },
    GmailApp: {
      sendEmail: (to, subject, body, opts) => { sent.push({ to, subject, body, opts }); }
    }
  };
  vm.runInNewContext(engineSrc, ctx, { filename: 'ta-evaluation-workflow/EmailEngine.gs' });

  // Name helpers
  assert.strictEqual(ctx.formatProfessorName_('Prof. Ben Marwick'), 'Prof. Marwick');
  assert.strictEqual(ctx.formatProfessorName_('Marwick, Ben'), 'Prof. Marwick');
  assert.strictEqual(ctx.formatProfessorName_('Dr. Maria van der Berg'), 'Prof. van der Berg');
  assert.strictEqual(ctx.firstNameOf_('Kim, Alice'), 'Alice');

  // Exercise all 7 email senders + backward-compatible o.button
  ctx.sendProfEvaluationInvite_({ evaluationId: 'EV-1', token: 't1', courseCode: 'ANTH 202', term: 'Autumn 2026', profName: 'Elena Gomez', profEmail: 'egomez@uw.edu', taName: 'Alice Kim' });
  ctx.sendTAResponseInvite_({ evaluationId: 'EV-1', token: 't2', courseCode: 'ANTH 202', term: 'Autumn 2026', profName: 'Elena Gomez', taName: 'Alice Kim', taEmail: 'alice@uw.edu' });
  ctx.sendProfSignInvite_({ evaluationId: 'EV-1', token: 't3', courseCode: 'ANTH 202', term: 'Autumn 2026', profName: 'Elena Gomez', profEmail: 'egomez@uw.edu', taName: 'Alice Kim' });
  ctx.sendCompletionEmail_('egomez@uw.edu', 'alice@uw.edu', { getName: () => 'eval.pdf' }, { evaluationId: 'EV-1', courseCode: 'ANTH 202', term: 'Autumn 2026', profName: 'Elena Gomez', taName: 'Alice Kim', finalPdfFileId: 'fid1' });
  ctx.sendReminderEmail_({ email: 'alice@uw.edu', name: 'Alice Kim', action: 'TA_RESPONSE_PENDING', link: 'https://script.google.com/eval/exec?action=ta_respond&token=t2', evaluationId: 'EV-1', courseCode: 'ANTH 202', term: 'Autumn 2026', reminderCount: 1, taName: 'Alice Kim', profName: 'Elena Gomez', tokenExpiry: new Date().toISOString() });
  ctx.sendEscalationEmail_({ adminEmail: 'gpc@uw.edu', evaluationId: 'EV-1', courseCode: 'ANTH 202', term: 'Autumn 2026', profName: 'Elena Gomez', taName: 'Alice Kim', pendingStage: 'TA_RESPONSE_PENDING', daysOverdue: 5 });
  ctx.sendAdminAlert_({ subject: 'Test alert', body: 'Details here' });

  assert.strictEqual(sent.length, 7);
  // First 6 are recipient/escalation emails using renderEmail_()
  sent.slice(0, 6).forEach((m, idx) => {
    assert(m.subject.startsWith('[TA Evaluation]'), 'Email #' + idx + ' missing [TA Evaluation] prefix');
    assert(!m.subject.includes('\u2014'), 'Email #' + idx + ' subject must not use em dash');
    assert(m.opts.name.includes('Dr. Maya Lin, Graduate Program Coordinator'), 'Sender display name must use dynamic GPC_NAME');
    assert(m.opts.htmlBody.includes('border-top:3px solid #8A5A00'), 'Email #' + idx + ' must use 3px #8A5A00 top rule');
    assert(m.opts.htmlBody.includes('Dear '), 'Email #' + idx + ' must start with salutation');
    assert(m.opts.htmlBody.includes('UW Department of Anthropology &middot; TA Evaluation System'), 'Email #' + idx + ' must include quiet footer');
    assert(!/#4B2E83/i.test(m.opts.htmlBody), 'Email #' + idx + ' must NOT contain purple #4B2E83 banners/buttons');
    assert(!/<table\b/i.test(m.opts.htmlBody), 'Email #' + idx + ' must NOT contain HTML <table>');
    assert(!m.opts.htmlBody.includes('Or copy this link into your browser'), 'Email #' + idx + ' must NOT duplicate raw URL');
    assert(!m.opts.htmlBody.includes('\u2014') && !m.body.includes('\u2014'), 'Email #' + idx + ' must avoid em dashes');
  });
  // Completion email keeps CC and attachment
  assert.strictEqual(sent[3].opts.cc, 'agp-advisor@uw.edu');
  assert.strictEqual(sent[3].opts.attachments.length, 1);

  // Backward-compatible o.button renders inline warm-ochre link (not purple box button)
  const compat = ctx.renderEmail_({ greetName: 'Prof. Gomez', evaluationId: 'EV-2', button: { label: 'Open Evaluation', link: 'https://example.org/eval' } });
  assert(compat.htmlBody.includes('color:#8A5A00') && compat.htmlBody.includes('Open Evaluation') && !/#4B2E83/i.test(compat.htmlBody));

  // README reflects minimalist plain-prose template
  const evalReadme = fs.readFileSync(path.join(taEvalDir, 'README.md'), 'utf8');
  assert(evalReadme.includes('minimalist plain-prose email') && evalReadme.includes('#8A5A00'));
});

// ---------------------------------------------------------------------------
// 9. X13 + X16: Dry-run disable instructions & LaunchPage Step 1 incoming cleanup
// ---------------------------------------------------------------------------
test('X13 + X16: Both LaunchPage & WorkbenchPage show dry-run disable instructions; LaunchPage removes subQuickAdd & subBulkCsv while keeping roster sync', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');

  // Wave AR Part 1 reworded the Launch banner; Wave AS Part 2 reworded the Workbench banner (below).
  assert(launchHtml.includes("'SAFE MODE IS ON for academic year '"), 'LaunchPage.html must keep the Safe Mode banner');
  assert(launchHtml.includes("'To go live: choose a live academic year in the year switcher above, or open '"), 'LaunchPage.html must say how to go live');
  // Wave AS Part 2: the Workbench banner reads "Safe Mode is on ..." instead of "DRY-RUN SAFE MODE ACTIVE".
  assert(wbHtml.includes("d.isDryRunCycle ? ('Safe Mode is on for this test academic year' + cycTag) : ('Safe Mode is on' + cycTag)"), 'WorkbenchPage.html must keep the Safe Mode banner');
  // Wave AS Part 2: "To disable dry-run mode:" is "To turn Safe Mode off, ...".
  assert(wbHtml.includes("' To turn Safe Mode off, choose a live academic year in the switcher above, or use Promote to Live on Launch.'"), 'WorkbenchPage.html must include dry-run disable instructions');
  [launchHtml, wbHtml].forEach((html, i) => {
    const nm = i === 0 ? 'LaunchPage.html' : 'WorkbenchPage.html';
    if (i === 0) {
      assert(html.includes('SAFE_MODE_EMAIL_ONLY = FALSE'), nm + ' must reference SAFE_MODE_EMAIL_ONLY = FALSE');
    } else {
      // Wave AS Part 2: on the Workbench the plain banner says the setting must be turned off,
      // and the setting's name is shown only with Advanced on (uwAdvNote).
      assert(html.includes("' It stays on until the Safe Mode setting is turned off.'"), nm + ' must say in plain words that the Safe Mode setting must be turned off');
      assert(html.includes("uwAdvNote('The setting is SAFE_MODE_EMAIL_ONLY on the Settings tab of the Master Spreadsheet.')"), nm + ' must name SAFE_MODE_EMAIL_ONLY in the Advanced-only note');
    }
    assert(html.includes('Promote to Live'), nm + ' must reference Step 8 Promote to Live');
  });

  // X16
  assert(!launchHtml.includes('id="subQuickAdd"'), 'LaunchPage must remove #subQuickAdd');
  assert(!launchHtml.includes('id="subBulkCsv"'), 'LaunchPage must remove #subBulkCsv');
  assert(!launchHtml.includes('Quick-Add a newly admitted student'), 'LaunchPage must remove Quick-Add prompt');
  assert(!launchHtml.includes('Bulk paste incoming cohort CSV / TSV'), 'LaunchPage must remove Bulk CSV prompt');
  assert(launchHtml.includes('id="syncRosterMyGradBtn"') && launchHtml.includes('id="lnkGradRoster"') && launchHtml.includes('id="recheckRosterBtn"') && launchHtml.includes('id="incomingTableBox"'),
    'LaunchPage must preserve continuing roster sync controls and #incomingTableBox');
});

// ---------------------------------------------------------------------------
// 10. X-GUARD-1: Dual-App Combined V8 Global Scope (22 TA + 12 TA-Eval .gs files)
// ---------------------------------------------------------------------------
test('X-GUARD-1: Combined Apps Script V8 global scope compiles cleanly across all 22 TA Allocation .gs AND all 12 TA Evaluation .gs files', () => {
  [
    { dir: appDir, expected: 23, label: 'ta_allocation_23' },
    { dir: taEvalDir, expected: 12, label: 'ta_evaluation_12' }
  ].forEach(({ dir, expected, label }) => {
    const gsFiles = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort();
    assert.strictEqual(gsFiles.length, expected, 'Expected ' + expected + ' .gs files in ' + dir + ' (got ' + gsFiles.length + ')');
    const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
    new vm.Script(combined, { filename: label + '_combined_v8.gs' });
  });
});

// ---------------------------------------------------------------------------
// 11. X-GUARD-2: Strict visual/a11y/zero-Tufte/zero-999px/single-tooltip/vm.Script guards across all 12 TA HTML pages
// ---------------------------------------------------------------------------
test('X-GUARD-2: All 12 TA HTML pages pass zero Tufte, Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero <?= JSON.stringify, and vm.Script', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages');
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/tufte/i.test(html), f + ' contains banned "tufte" text');
    assert(html.includes('#4B2E83'), f + ' missing Husky purple #4B2E83');
    assert(!/border-radius\s*:\s*999px/i.test(html), f + ' has 999px pill');
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' has <?= JSON.stringify(...) ?>');
    assert(!/<[^>]+(?:title="[^"]*"[^>]+data-tip="|data-tip="[^"]*"[^>]+title=")/i.test(html), f + ' double-tooltip violation');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(html), f + ' inner SVG <title> violation');
    assert(!/\stitle="/i.test(html), f + ' native title= violation');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE X TESTS PASSED.');
