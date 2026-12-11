/**
 * Wave BI Verification Suite (All 3 Apps + Docs):
 *   - BI-1: Staff-only ?as=<email> resolver (GPC + GPA allowed; non-staff/invalid/self refused; audit logged)
 *   - BI-2: Student self-profile preview preserves zero-leak redaction & blocks non-staff override
 *   - BI-3: TA Allocation write refusal in preview mode + UI entry points (MyAnthGrad modal & Student Profile menu)
 *   - BI-4: Graduate Review & TA Evaluation staff-only read-only preview guards
 *   - BI-5: Zero stale PNG screenshots under grad-students/ & live GitHub Pages demo linked across READMEs
 *
 * Run: node grad-students/ta-allocation-workflow/app/tests/wave_bi_preview_as.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
const gradRoot = path.join(repoRoot, 'grad-students');
const taApp = path.join(gradRoot, 'ta-allocation-workflow', 'app');
const grApp = path.join(gradRoot, 'grad-progress-review-workflow', 'app');
const teDir = path.join(gradRoot, 'ta-evaluation-workflow');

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

console.log('Wave BI Read-Only Preview As & Demo/README Verification');

test('BI-1: TA Allocation resolveStaffPreviewAs_ allows GPC/GPA staff, logs audit, and blocks non-staff/invalid/self', () => {
  const webAppSrc = fs.readFileSync(path.join(taApp, 'WebApp.gs'), 'utf8');
  const audits = [];
  const ctx = {
    CONFIG: { APP_URL: 'https://example.test/ta' },
    getSettings_: () => ({}),
    getActiveUserEmail_: () => 'bmarwick@uw.edu',
    isAdminEmail_: (e) => e === 'bmarwick@uw.edu' || e === 'agp-advisor@uw.edu',
    parseUwEmailList_: () => [],
    logAudit_: (action, entity, target, before, after, extra) => audits.push({ action, entity, target, after, extra }),
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) }
  };
  vm.createContext(ctx);
  vm.runInContext(webAppSrc, ctx);

  // GPC previewing student -> allowed + audited
  const gpcRes = Object.assign({}, ctx.resolveStaffPreviewAs_('maya@uw.edu', 'bmarwick@uw.edu', 'my-profile'));
  assert.deepStrictEqual(gpcRes, { active: true, effectiveEmail: 'maya@uw.edu', previewBy: 'bmarwick@uw.edu' });
  assert.strictEqual(audits.length, 1);
  assert.strictEqual(audits[0].action, 'STAFF_PREVIEW_AS');
  assert.strictEqual(audits[0].target, 'maya@uw.edu');

  // GPA previewing faculty -> allowed + audited
  const gpaRes = Object.assign({}, ctx.resolveStaffPreviewAs_('prof.kim@uw.edu', 'agp-advisor@uw.edu', 'faculty-update'));
  assert.deepStrictEqual(gpaRes, { active: true, effectiveEmail: 'prof.kim@uw.edu', previewBy: 'agp-advisor@uw.edu' });

  // Student trying to preview another student -> strictly refused
  const stuRes = Object.assign({}, ctx.resolveStaffPreviewAs_('other@uw.edu', 'maya@uw.edu', 'my-profile'));
  assert.deepStrictEqual(stuRes, { active: false, effectiveEmail: 'maya@uw.edu', previewBy: '' });

  // Non-UW domain email -> strictly refused
  const extRes = Object.assign({}, ctx.resolveStaffPreviewAs_('someone@gmail.com', 'bmarwick@uw.edu', 'my-profile'));
  assert.deepStrictEqual(extRes, { active: false, effectiveEmail: 'bmarwick@uw.edu', previewBy: '' });

  // Self preview -> inactive
  const selfRes = Object.assign({}, ctx.resolveStaffPreviewAs_('bmarwick@uw.edu', 'bmarwick@uw.edu', 'apply'));
  assert.deepStrictEqual(selfRes, { active: false, effectiveEmail: 'bmarwick@uw.edu', previewBy: '' });

  // Banner CSS & helper emitted
  assert.ok(ctx.getTaUiStyles_().includes('.uw-preview-banner'), 'Missing .uw-preview-banner CSS');
  assert.ok(ctx.getTaUiCommonScript_().includes('window.uwRenderPreviewBanner='), 'Missing uwRenderPreviewBanner JS helper');
});

test('BI-2: getMyStudentProfile honors staff preview with zero sensitive leaks and ignores non-staff override', () => {
  const webAppSrc = fs.readFileSync(path.join(taApp, 'WebApp.gs'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(taApp, 'EvaluationBridge.gs'), 'utf8');

  function makeEnv(callerEmail, isAdmin) {
    const ctx = {
      CONFIG: {
        APP_URL: 'https://example.test/ta',
        GRAD_REVIEW_WEB_APP_URL: 'https://example.test/gr',
        ACTIVE_CYCLE_ID: '2027-28',
        GPC_EMAIL: 'bmarwick@uw.edu',
        ADVISOR_EMAIL: 'agp-advisor@uw.edu',
        TABS: {
          APPLICATIONS: 'Applications', STUDENT_FUNDING_LEDGER: 'Student_Funding_Ledger',
          ASSIGNMENTS: 'Assignments', ANNUAL_OFFERS: 'Annual_Offers',
          STUDENT_TA_HISTORY: 'Student_TA_History', STUDENT_TRANSCRIPT_PREFILL: 'Student_Transcript_Prefill',
          JOB_DESCRIPTIONS: 'Job_Descriptions', MID_QUARTER_CHECKINS: 'Mid_Quarter_CheckIns',
          COURSES: 'Courses', CYCLES: 'Cycles'
        }
      },
      getSettings_: () => ({ ACTIVE_CYCLE_ID: '2027-28', APP_URL: 'https://example.test/ta', GRAD_REVIEW_WEB_APP_URL: 'https://example.test/gr' }),
      getAppUrl_: () => 'https://example.test/ta',
      getActiveUserEmail_: () => callerEmail,
      isAdminEmail_: () => isAdmin,
      parseUwEmailList_: (s) => [String(s || '')],
      readTabObjects_: () => [],
      readGradReviewPublicTables_: () => ({
        students: [
          { Email: 'maya@uw.edu', Name: 'Maya Lin', Program: 'PhD', Subfield: 'Archaeology', Status: 'ACTIVE' },
          { Email: 'devon@uw.edu', Name: 'Devon Brooks', Program: 'MA', Subfield: 'Sociocultural', Status: 'ACTIVE' }
        ],
        reviews: [], feedback: []
      }),
      PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) }
    };
    vm.createContext(ctx);
    vm.runInContext(webAppSrc, ctx);
    vm.runInContext(bridgeSrc, ctx);
    return ctx;
  }

  // Non-staff student passing another email gets ONLY their own profile
  const stuCtx = makeEnv('devon@uw.edu', false);
  const stuProf = stuCtx.getMyStudentProfile('maya@uw.edu');
  assert.strictEqual(stuProf.studentEmail, 'devon@uw.edu');
  assert.strictEqual(stuProf.isStaffPreview, false);

  // Staff previewing Maya gets Maya's student-redacted view tagged isStaffPreview: true
  const staffCtx = makeEnv('agp-advisor@uw.edu', true);
  const pvProf = staffCtx.getMyStudentProfile('maya@uw.edu');
  assert.strictEqual(pvProf.studentEmail, 'maya@uw.edu');
  assert.strictEqual(pvProf.isStaffPreview, true);
  assert.strictEqual(pvProf.previewedBy, 'agp-advisor@uw.edu');
  assert.strictEqual(pvProf.gpaNotes, undefined);
  assert.strictEqual(pvProf.policy37, undefined);
  assert.strictEqual(pvProf.confidential, undefined);
});

test('BI-3: TA Allocation write endpoints refuse preview payloads & UI entry points exist', () => {
  const appSvc = fs.readFileSync(path.join(taApp, 'StudentAppService.gs'), 'utf8');
  const facSvc = fs.readFileSync(path.join(taApp, 'FacultyUpdateService.gs'), 'utf8');
  const applyHtml = fs.readFileSync(path.join(taApp, 'StudentApplyPage.html'), 'utf8');
  const facHtml = fs.readFileSync(path.join(taApp, 'FacultyUpdatePage.html'), 'utf8');
  const profHtml = fs.readFileSync(path.join(taApp, 'StudentProfilePage.html'), 'utf8');
  const launchHtml = fs.readFileSync(path.join(taApp, 'LaunchPage.html'), 'utf8');

  assert.ok(appSvc.includes('if (rawPayload && rawPayload.isStaffPreview)'), 'saveStudentApplication must refuse preview payloads');
  assert.ok(facSvc.includes('if (payload && payload.isStaffPreview)'), 'submitFacultyCourseAction must refuse preview payloads');

  assert.ok(applyHtml.includes('uwRenderPreviewBanner') && applyHtml.includes('isReadOnlyStaffPreview'), 'StudentApplyPage missing read-only preview guard');
  assert.ok(facHtml.includes('uwRenderPreviewBanner') && facHtml.includes('isReadOnlyStaffPreview'), 'FacultyUpdatePage missing read-only preview guard');
  assert.ok(profHtml.includes('uwRenderPreviewBanner') && profHtml.includes('Preview as student'), 'StudentProfilePage missing preview banner & staff menu');
  assert.ok(launchHtml.includes('btnStaffPreviewAs') && launchHtml.includes('staffPreviewModal') && launchHtml.includes('getStaffPreviewDirectory'), 'LaunchPage missing Preview As modal');
});

test('BI-4: Graduate Review & TA Evaluation enforce staff-only read-only preview', () => {
  const grWebApp = fs.readFileSync(path.join(grApp, 'WebApp.gs'), 'utf8');
  const grCf = fs.readFileSync(path.join(grApp, 'CourseFeedback.gs'), 'utf8');
  const grHome = fs.readFileSync(path.join(grApp, 'Home.html'), 'utf8');
  const grCommon = fs.readFileSync(path.join(grApp, 'Common.html'), 'utf8');
  const grStyles = fs.readFileSync(path.join(grApp, 'Styles.html'), 'utf8');
  const teWebApp = fs.readFileSync(path.join(teDir, 'WebApp.gs'), 'utf8');
  const teIndex = fs.readFileSync(path.join(teDir, 'Index.html'), 'utf8');

  assert.ok(grWebApp.includes('function gprResolveStaffPreviewAs_'), 'Grad Review missing gprResolveStaffPreviewAs_');
  assert.ok(grWebApp.includes('function myFacultyOpenItems(previewAsEmail)'), 'Grad Review myFacultyOpenItems missing previewAsEmail');
  assert.ok(grCf.includes('function myCourseFeedback(previewAsEmail)') && grCf.includes('function adviseesCourseFeedback(previewAsEmail)'), 'CourseFeedback endpoints missing previewAsEmail');
  assert.ok(grHome.includes('uwRenderPreviewBanner') && grCommon.includes('function uwRenderPreviewBanner') && grStyles.includes('.uw-preview-banner'), 'Grad Review Home/Common/Styles missing preview banner');

  assert.ok(teWebApp.includes('function isTaEvalStaffViewer_') && teWebApp.includes('staffPreviewRequested'), 'TA Eval WebApp.gs missing read-only staff preview');
  assert.ok(teIndex.includes('uwStaffPreviewBanner') && teIndex.includes('Disabled in read-only staff preview'), 'TA Eval Index.html missing preview banner & submit lock');
});

test('BI-5: Zero stale PNG screenshots under grad-students/ & all READMEs link to live GitHub Pages demo', () => {
  const demoBase = 'https://benmarwick.github.io/uw-anthro-web-helpers/';
  function findImages(dir, out) {
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir, { withFileTypes: true }).forEach(ent => {
      if (ent.name === 'demo-site' || ent.name === '.clasp-build' || ent.name === 'node_modules') return;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) findImages(full, out);
      else if (/\.(png|jpe?g|gif|webp)$/i.test(ent.name)) out.push(full);
    });
  }
  const leftover = [];
  findImages(gradRoot, leftover);
  assert.deepStrictEqual(leftover, [], 'Expected zero stale screenshots under grad-students/, found: ' + leftover.join(', '));

  const readmes = [
    path.join(repoRoot, 'readme.md'),
    path.join(gradRoot, 'README.md'),
    path.join(gradRoot, 'ta-allocation-workflow', 'README.md'),
    path.join(gradRoot, 'grad-progress-review-workflow', 'README.md'),
    path.join(gradRoot, 'ta-evaluation-workflow', 'README.md')
  ];
  readmes.forEach(p => {
    const src = fs.readFileSync(p, 'utf8');
    assert.ok(src.includes(demoBase), path.basename(path.dirname(p)) + '/' + path.basename(p) + ' must link to ' + demoBase);
    assert.ok(!/screenshots\/[A-Za-z0-9_.-]+\.png/i.test(src), path.basename(path.dirname(p)) + '/' + path.basename(p) + ' must not reference deleted screenshots/*.png');
  });

  // Master README must deep-link all 12 A1-A7 / Q1-Q5 tasks
  const masterReadme = fs.readFileSync(path.join(gradRoot, 'README.md'), 'utf8');
  ['advisorCommitteeAudit', 'prepareCycle', 'facultyReview', 'forecastCoverage', 'applicationsAndFunding', 'rankAndSendOffers', 'annualGradReview', 'quarterlyCourseNotices', 'jobDescriptions', 'midQuarterCheckIn', 'courseFeedback', 'evaluationsAndTimesheets'].forEach(sec => {
    assert.ok(masterReadme.includes('?view=launch&section=' + sec), 'Master README missing deep-link for section=' + sec);
  });
});

test('BI-6: Unified Privacy Policy lives in grad-students/README.md and every app/demo points there', () => {
  const canonical = 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/README.md#privacy-policy';
  const masterReadme = fs.readFileSync(path.join(gradRoot, 'README.md'), 'utf8');
  assert.ok(/^## Privacy Policy$/m.test(masterReadme), 'grad-students/README.md must host canonical ## Privacy Policy');
  assert.ok(masterReadme.includes('rotating 90-day personal links') && masterReadme.includes('WAC 478-140-022'), 'Consolidated Privacy Policy must retain UW FERPA & ASE details');

  [
    path.join(taApp, 'Config.gs'),
    path.join(taApp, 'WebApp.gs'),
    path.join(grApp, 'Config.gs'),
    path.join(grApp, 'WebApp.gs'),
    path.join(teDir, 'EmailEngine.gs'),
    path.join(teDir, 'WebApp.gs'),
    path.join(gradRoot, 'scripts', 'demo-fixtures.js')
  ].forEach(p => {
    const src = fs.readFileSync(p, 'utf8');
    assert.ok(src.includes(canonical), path.basename(path.dirname(p)) + '/' + path.basename(p) + ' must link to canonical ' + canonical);
  });
});

console.log('');
console.log('Summary: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
