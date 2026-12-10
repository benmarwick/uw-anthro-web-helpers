'use strict';

/**
 * Wave AR Part 4 regression suite:
 * Plain names and wording across TA Allocation participant pages, emails,
 * AR Part 1 leftovers, TA Evaluation app, and all four READMEs.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const repoRoot = path.resolve(__dirname, '../../..');
const taAppDir = path.resolve(__dirname, '..');
const taEvalDir = path.join(repoRoot, 'ta-evaluation-workflow');
const gprAppDir = path.join(repoRoot, 'grad-progress-review-workflow', 'app');

function readFile(p) {
  return fs.readFileSync(p, 'utf8');
}

function loadVm(files, extraGlobals) {
  const sandbox = Object.assign({
    console,
    Date,
    Math,
    JSON,
    RegExp,
    Error,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Utilities: { getUuid: () => 'uuid-test', formatDate: () => '2026-12-09' },
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' }
  }, extraGlobals || {});
  vm.createContext(sandbox);
  files.forEach((f) => vm.runInContext(readFile(f), sandbox, { filename: path.basename(f) }));
  return sandbox;
}

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    failed++;
    console.error('  FAIL:', name);
    console.error('       ', err && err.message ? err.message : err);
  }
}

console.log('Running Wave AR Part 4 (TA Allocation, TA Evaluation & READMEs) tests...');

test('AR4: shared status map includes all missing codes and expands NEEDS_REVIEW', () => {
  const taWeb = readFile(path.join(taAppDir, 'WebApp.gs'));
  const gprWeb = readFile(path.join(gprAppDir, 'WebApp.gs'));
  const ctx = loadVm([path.join(taAppDir, 'WebApp.gs')]);
  const labels = ctx.uwShellStatusLabels_();

  assert.strictEqual(labels.NEEDS_REVIEW, 'Needs coordinator verification');
  assert.strictEqual(labels.INVITED, 'Invited');
  assert.strictEqual(labels.REVIEWED, 'Reviewed');
  assert.strictEqual(labels.INSTRUCTOR_PENDING, 'Awaiting instructor');
  assert.strictEqual(labels.AWAITING_TA_ACCEPT, 'Awaiting TA confirmation');
  assert.strictEqual(labels.REJECTED, 'Rejected');
  assert.strictEqual(labels.EXEMPT, 'Exempt');
  assert.strictEqual(labels.APPROVED, 'Approved');
  assert.strictEqual(labels.CONFIRMED, 'Confirmed');
  assert.strictEqual(labels.SUPERSEDED, 'Superseded');
  assert.strictEqual(labels.PROF_EVAL_PENDING, 'Awaiting instructor evaluation');
  assert.strictEqual(labels.TA_RESPONSE_PENDING, 'Awaiting TA response');
  assert.strictEqual(labels.PROF_SIGN_PENDING, 'Awaiting instructor sign-off');

  const markerStart = '/* === UW SHARED SHELL: START ===';
  const markerEnd = '/* === UW SHARED SHELL: END === */';
  const taBlock = taWeb.slice(taWeb.indexOf(markerStart), taWeb.indexOf(markerEnd));
  const gprBlock = gprWeb.slice(gprWeb.indexOf(markerStart), gprWeb.indexOf(markerEnd));
  assert.strictEqual(taBlock, gprBlock, 'Shared shell block must remain byte-identical');
});

test('AR4: TA Allocation WebApp exposes window.uwYearName to participant pages and formats tab titles', () => {
  const web = readFile(path.join(taAppDir, 'WebApp.gs'));
  assert(web.includes('window.uwYearName=function'), 'Participant common script must define window.uwYearName');
  assert(web.includes('const yearTitle = uwShellYearName_(cycleId);'), 'routeMap must use uwShellYearName_');
  assert(!web.includes('GPC Launch & Status Dashboard'), 'Old Launch title removed');
  assert(!web.includes('TA Allocation Workbench'), 'Old Workbench title removed');
  assert(web.includes('Academic Student Employee (ASE) Policy portal'), 'Auth gate expands ASE');
});

test('AR4: TA Allocation participant pages use plain wording, expanded GPC/ASE, and yearName', () => {
  const apply = readFile(path.join(taAppDir, 'StudentApplyPage.html'));
  assert(apply.includes('uwShellYearName_(cycleId)'), 'StudentApplyPage formats header cycle');
  assert(apply.includes('Academic Student Employee (ASE) Document, Part I-A-4'), 'StudentApplyPage expands ASE');
  assert(apply.includes('Graduate Program Coordinator (GPC) and the Graduate Program Advisor'), 'StudentApplyPage replaces GPA role');
  assert(!apply.includes('GPC and GPA'), 'StudentApplyPage removes GPA role abbreviation');
  assert(!apply.includes('TA-0'), 'StudentApplyPage removes TA-0 template code');
  assert(!apply.includes('Step 1:'), 'StudentApplyPage uses consistent 1.-4. numbering');
  assert(apply.includes('1. Applicant Profile, Standing &amp; Guaranteed Funding'));
  assert(!apply.includes("esc(it.criterionId)"), 'StudentApplyPage hides raw CRIT-* IDs from participants');

  const offer = readFile(path.join(taAppDir, 'OfferConfirmPage.html'));
  assert(!offer.includes('TA-0') && !offer.includes('TA-1'), 'OfferConfirmPage removes TA-0/TA-1 codes');
  assert(offer.includes('Graduate Program Coordinator (GPC)'), 'OfferConfirmPage expands GPC');
  assert(offer.includes("OFFER_SENT: 'Awaiting your response'"), 'OfferConfirmPage uses participant status wording');
  assert(offer.includes('yearName(d.cycleId)'), 'OfferConfirmPage formats academic year');

  const jd = readFile(path.join(taAppDir, 'JobDescriptionPage.html'));
  assert(!jd.includes('marked SUPERSEDED'), 'JobDescriptionPage removes raw SUPERSEDED status');
  assert(jd.includes('Academic Student Employee (ASE) contract'), 'JobDescriptionPage expands ASE');
  assert(!jd.includes('Step 1: Instructor Draft'), 'JobDescriptionPage aligns numbering with 1.-2.');

  const mq = readFile(path.join(taAppDir, 'MidQuarterCheckInPage.html'));
  assert(!mq.includes('GPC / Admin Preview Mode'), 'MidQuarterCheckInPage uses Staff Preview Mode');
  assert(!mq.includes('in cycle <strong>'), 'MidQuarterCheckInPage says academic year');
  assert(!mq.includes('anything the GPC can help'), 'MidQuarterCheckInPage spells out Graduate Program Coordinator');
  assert(mq.includes('uwYearName(DATA.cycleId)'), 'MidQuarterCheckInPage formats academic year');

  const fac = readFile(path.join(taAppDir, 'FacultyUpdatePage.html'));
  assert(fac.includes('Academic Student Employee (ASE) Document Part II'), 'FacultyUpdatePage expands ASE');
  assert(fac.includes('Graduate Program Coordinator (GPC) Reviews'), 'FacultyUpdatePage expands GPC');
  assert(!fac.includes('Responses This Cycle'), 'FacultyUpdatePage says This Academic Year');
  assert(!fac.includes('CONFIRMED or PENDING'), 'FacultyUpdatePage removes raw status codes');

  const ase = readFile(path.join(taAppDir, 'AseDocPage.html'));
  assert(ase.includes('Academic Student Employee (ASE) Document'), 'AseDocPage expands ASE');
  assert(!ase.includes('Publish Snapshot'), 'AseDocPage removes Publish Snapshot');
  assert(!ase.includes('Publish Official Snapshot'), 'AseDocPage removes Publish Official Snapshot');
  assert(ase.includes("IMPORTED: 'Imported'"), 'AseDocPage maps legacy IMPORTED version history rows');
  assert(ase.includes('IS_ADMIN_VIEW') && ase.includes('uw-adv-only'), 'AseDocPage hides PART1_DOC_ID/Settings from participants');

  const sb = readFile(path.join(taAppDir, 'TaEvalSandboxPage.html'));
  assert(sb.includes('SAFE MODE TEST SANDBOX'), 'TaEvalSandboxPage keeps SAFE MODE and removes DRY-RUN');
  assert(!sb.includes('TA_Evaluations'), 'TaEvalSandboxPage hides internal tab name');
  assert(!sb.includes('Assignments.Eval_Status'), 'TaEvalSandboxPage hides column name');
  assert(sb.includes('uwHumanStatus(actualStatus)'), 'TaEvalSandboxPage humanizes status codes');
  assert(sb.includes('MyAnthGrad task Q5'), 'TaEvalSandboxPage uses MyAnthGrad task Q5 casing');
});

test('AR4: TA Allocation emails, services, and AR Part 1 leftovers use plain wording', () => {
  const ctx = loadVm([
    path.join(taAppDir, 'Config.gs'),
    path.join(taAppDir, 'WebApp.gs'),
    path.join(taAppDir, 'EmailRenderer.gs'),
    path.join(taAppDir, 'AssignmentMailer.gs'),
    path.join(taAppDir, 'TimesheetReminderService.gs')
  ]);

  const safeMail = ctx.applySafeModeEmailGuard_(
    { to: 'stu@uw.edu', cc: 'prof@uw.edu', subject: 'Test', body: 'Hi', htmlBody: '<p>Hi</p>' },
    { GPC_EMAIL: 'gpc@uw.edu', SAFE_MODE_EMAIL_ONLY: 'TRUE' },
    '2027-28'
  );
  assert(safeMail.subject.startsWith('[SAFE MODE:'), 'Safe Mode tag uses [SAFE MODE:]');
  assert(!safeMail.subject.includes('DRY-RUN'), 'Safe Mode tag omits DRY-RUN');

  const annual = ctx.composeAnnualOfferEmail_(
    { Student_Email: 'stu@uw.edu', Student_Name: 'Alex Kim', Cycle_ID: '2026-27-DRYRUN', Offered_Quarters: 'AUT26', Offer_Token: 'tok1' },
    { appUrl: 'https://example.test/exec' }
  );
  assert(annual.subject.includes('2026-27 (test)'), 'Annual offer email formats -DRYRUN as (test)');
  assert(annual.htmlBody.includes('Academic Student Employee (ASE) Contract'), 'Annual offer expands ASE');
  assert(annual.htmlBody.includes('TA Allocation &amp; Academic Student Employee (ASE) Policy System'), 'Default footer expands ASE');

  const tsRem = ctx.composeTimesheetReminderEmail_(
    { TA_Name: 'Alex Kim', TA_Email: 'stu@uw.edu', Course_Code: 'ANTH 213', Quarter: 'AUT27', Instructor_Name: 'Prof. Lee', Timesheet_URL: 'https://example.test/ts' },
    { settings: ctx.CONFIG }
  );
  assert(tsRem.body.includes('Academic Student Employee (ASE) appointment'), 'Timesheet reminder expands ASE');

  const launchHtml = readFile(path.join(taAppDir, 'LaunchPage.html'));
  assert(launchHtml.includes('Academic Student Employee (ASE) Document and Course Eligibility Criteria'), 'Call for applications draft expands ASE');
  assert(!launchHtml.includes('Unified Profile'), 'LaunchPage removes old Unified Profile tooltip');

  const launchSvc = readFile(path.join(taAppDir, 'LaunchService.gs'));
  assert(!launchSvc.includes('the GPC, GSA, and Department Chair'), 'Audit notice removes GSA');
  assert(launchSvc.includes('Graduate Program Coordinator, Graduate Program Advisor, and Department Chair'));
  assert(!launchSvc.includes('Open Review & Release Queue'), 'LaunchService uses Open Release');

  const wbHtml = readFile(path.join(taAppDir, 'WorkbenchPage.html'));
  assert(!wbHtml.includes('Unified Per-Student TA & Graduate Record'), 'Workbench removes old profile tooltip name');
});

test('AR4: TA Evaluation app expands ASE, uses plain role names, and humanizes escalation stages', () => {
  const idxHtml = readFile(path.join(taEvalDir, 'Index.html'));
  const compHtml = readFile(path.join(taEvalDir, 'CompletedView.html'));
  const errHtml = readFile(path.join(taEvalDir, 'ErrorView.html'));
  const secGs = readFile(path.join(taEvalDir, 'Security.gs'));
  const cfgGs = readFile(path.join(taEvalDir, 'Config.gs'));

  [idxHtml, compHtml, errHtml].forEach((html) => {
    assert(html.includes('Academic Student Employee (ASE)'), 'TA Eval HTML must expand ASE');
  });
  assert(idxHtml.includes('Graduate Program Advisor'), 'TA Eval Index names Graduate Program Advisor');
  assert(idxHtml.includes('archived by the department'), 'TA Eval Index removes internal Drive phrasing');
  assert(!compHtml.includes('Graduate Program Office'), 'CompletedView uses Graduate Program Advisor');
  assert(errHtml.includes('Email Graduate Program Coordinator'), 'ErrorView uses Graduate Program Coordinator');
  assert(!secGs.includes('Only the administrator'), 'Security.gs removes administrator role wording');
  assert(secGs.includes('This evaluation link is for the '), 'Security.gs preserves link-mismatch sentence');
  assert(!cfgGs.includes('Administrator email:'), 'Config.gs replaces Administrator email');

  // Verify EmailEngine humanEvalStage_ and ASE expansion with zero em dashes
  const sent = [];
  const evalCtx = loadVm([
    path.join(taEvalDir, 'Config.gs'),
    path.join(taEvalDir, 'EmailEngine.gs')
  ], {
    C_: () => ({
      APP_URL: 'https://example.test/exec',
      ADMIN_EMAIL: 'bmarwick@uw.edu',
      GPC_NAME: 'Ben Marwick',
      EVAL_MINUTES: 10,
      MAX_REMINDERS: 2,
      PRIVACY_URL: 'https://example.test/privacy'
    }),
    GmailApp: {
      sendEmail: (to, subject, body, opts) => { sent.push({ to, subject, body, htmlBody: opts && opts.htmlBody }); }
    },
    logError_: () => {},
    enqueueDeadLetter_: () => {},
    dueDateForStep_: () => new Date('2026-12-10T12:00:00Z'),
    formatDueShort_: () => 'Dec 10',
    formatDueLong_: () => 'December 10, 2026'
  });

  evalCtx.sendProfEvaluationInvite_({
    evaluationId: 'EVAL-1', token: 'tok', courseCode: 'ANTH 213', term: 'Autumn 2026',
    profName: 'Prof. Lee', profEmail: 'lee@uw.edu', taName: 'Alex Kim'
  });
  assert(sent[0].body.includes('Academic Student Employee (ASE) employment evaluation'), 'Stage 1 invite expands ASE');
  assert(!sent[0].body.includes('\u2014'), 'Stage 1 invite keeps zero em dashes');

  evalCtx.sendEscalationEmail_({
    adminEmail: 'bmarwick@uw.edu', evaluationId: 'EVAL-1', courseCode: 'ANTH 213', term: 'Autumn 2026',
    profName: 'Prof. Lee', taName: 'Alex Kim', pendingStage: 'PROF_EVAL_PENDING', daysOverdue: 4
  });
  assert(sent[1].subject.includes('Escalation'), 'Escalation subject keeps Escalation');
  assert(sent[1].body.includes('Awaiting instructor evaluation'), 'Escalation email uses plain stage label');
  assert(!sent[1].body.includes('PROF_EVAL_PENDING'), 'Escalation email omits raw status code');
});

test('AR4: all four READMEs use agreed page names, plain roles, and up-to-date TTLs', () => {
  const master = readFile(path.join(repoRoot, 'grad-students', 'README.md'));
  const taAlloc = readFile(path.join(repoRoot, 'ta-allocation-workflow', 'README.md'));
  const gpr = readFile(path.join(repoRoot, 'grad-progress-review-workflow', 'README.md'));
  const taEval = readFile(path.join(repoRoot, 'ta-evaluation-workflow', 'README.md'));

  [master, taAlloc, gpr, taEval].forEach((md) => {
    assert(!md.includes('Launch Control Center'), 'README must use Launch, not Launch Control Center');
    assert(!md.includes('Allocation Workbench'), 'README must use Workbench, not Allocation Workbench');
    assert(!md.includes('GPC Curation Console'), 'README must use ASE Document Editor');
    assert(!md.includes('GPA Meeting To-Do List'), 'README must use Advising To-Dos');
    assert(!md.includes('Unified Student Profile'), 'README must use Students');
    assert(!md.includes('Unified Student TA Profile'), 'README must use Students');
    assert(!/\bGSA\b/.test(md), 'README must not use GSA');
  });

  assert(master.includes('Graduate Program Coordinator (GPC)'), 'Master README expands GPC');
  assert(master.includes('Academic Student Employee (ASE)'), 'Master README expands ASE');
  assert(!master.includes('Graduate Program Advisor (GPA)'), 'Master README does not abbreviate Advisor as GPA');

  assert(taAlloc.includes('Graduate Program Coordinator (GPC)'), 'TA Allocation README expands GPC');
  assert(taAlloc.includes('Academic Student Employee (ASE)'), 'TA Allocation README expands ASE');
  assert(!/[—–]/.test(taAlloc), 'TA Allocation README keeps zero em/en dashes');

  assert(gpr.includes('Graduate Program Coordinator (GPC)'), 'Grad Review README expands GPC');
  assert(gpr.includes('UW grade average below 3.0'), 'Grad Review README uses UW grade average');
  assert(!gpr.includes('GPA below 3.0') && !gpr.includes('GPA < 3.0'), 'Grad Review README removes GPA grade abbreviation');
  assert(gpr.includes('## Privacy Notice'), 'Grad Review README preserves #privacy-notice');

  assert(taEval.includes('Graduate Program Coordinator (GPC)'), 'TA Eval README expands GPC');
  assert(taEval.includes('`TOKEN_TTL_DAYS` (`90`)'), 'TA Eval README fixes stale 30-day TTL');
  assert(/rotating 90-day\s+personal links/.test(taEval), 'TA Eval Privacy Policy fixes stale 30-day TTL');
  assert(taEval.includes('minimalist plain-prose email') && taEval.includes('#8A5A00'), 'TA Eval README keeps wave_x invariants');
});

console.log('\nWave AR Part 4 summary: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
