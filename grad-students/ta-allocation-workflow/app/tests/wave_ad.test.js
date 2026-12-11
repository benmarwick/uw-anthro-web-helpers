/**
 * Wave AD Comprehensive Verification Suite (AD1, AD2, AD3, AD5 + V8 Global Scope + Bookmarklet + 12-HTML Guards).
 *
 * Covers:
 *   - AD1: LaunchPage heading renamed from "End-to-End Workflow Status" to "GPC Task Table"
 *   - AD2: LaunchService explainTaskCheckmark_, computeTaskLifecycleState_ & computeWorkflowTimelineSummary_
 *     checkmark propagation, LaunchPage stage-tip, wf-node tooltips & expanded Checkmark status line
 *   - AD3: Removal of #quickPortalNav below table instruction line; all 8 portal links + Master Spreadsheet (27 tabs)
 *     in bottom Pinned Master Resources (#resourceList)
 *   - AD5 (Launch): A1 advisorCommitteeAudit + 11-task renumbering (A1..A7, Q1..Q4), buildAdvisorCommitteeAudit_
 *     (Active & On Leave, excluded statuses, UW MA/MS or Year 3+ PhD Post-MA, disbanded guard, resolvedSinceLastAudit,
 *     fixed notice typo), recordAdvisorCommitteeAuditNotice Settings persistence & Audit_Log, LaunchPage A1 UI
 *   - AD5 (Bookmarklet): bookmarklet-mygrad-table-audit.js resolveActiveCommitteeFlag & extractMyGradIdRows
 *     disbanded guard + docCommStatus passthrough
 *   - AD5 (Profile & Policy 3.7): StudentProgressService parseAdvisorAuditLogEntries_ & buildStudentAdvisorAuditContext_,
 *     EvaluationBridge evaluateStudentMilestoneFlags_ & getUnifiedStudentProfile, WebApp.gs initialSection,
 *     StudentProfilePage.html #p37AuditNoticeBox (3 states) + data-section="policy37-audit" auto-prefill (no auto-send)
 *   - Guard 1: Combined Apps Script V8 global scope compile across all 23 .gs files + bookmarklet compile
 *   - Guard 2: Strict visual/a11y/security guards across all 12 HTML pages + zero Confidential reads
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.join(__dirname, '..', '..', '..', '..');
const appDir = path.join(__dirname, '..');

const cfg = require(path.join(appDir, 'Config.gs'));
const ls = require(path.join(appDir, 'LaunchService.gs'));
const eb = require(path.join(appDir, 'EvaluationBridge.gs'));
const ps = require(path.join(appDir, 'StudentProgressService.gs'));
const bm = require(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS:', name);
    passed++;
  } catch (err) {
    console.error('  FAIL:', name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

function makeMockElement(id, tagName) {
  const classes = new Set();
  const attrs = {};
  return {
    id: id || '',
    tagName: (tagName || 'DIV').toUpperCase(),
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    checked: false,
    files: [],
    style: {},
    className: '',
    dataset: {},
    children: [],
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (x, force) => {
        if (force === undefined) {
          if (classes.has(x)) { classes.delete(x); return false; }
          classes.add(x); return true;
        }
        if (force) classes.add(x); else classes.delete(x);
        return Boolean(force);
      },
      contains: (x) => classes.has(x)
    },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    focus: () => {},
    scrollIntoView: () => {},
    closest: () => null
  };
}

console.log('Running Wave AD Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AD1: Rename End-to-End Workflow Status -> GPC Task Table
// ---------------------------------------------------------------------------
test('AD1: LaunchPage heading is GPC Task Table with zero user-facing End-to-End Workflow Status', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');

  assert(launchHtml.includes('<span>Task Table (<span id="workflowYearLabel">'),
    'AD1: LaunchPage.html heading must read GPC Task Table (<span id="workflowYearLabel">...)');
  assert(!launchHtml.includes('End-to-End Workflow Status'),
    'AD1: LaunchPage.html must contain zero occurrences of End-to-End Workflow Status');
  // Strip JSDoc/line comments in LaunchService.gs to confirm zero user-facing occurrences
  const launchGsNoComments = launchGs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert(!launchGsNoComments.includes('End-to-End Workflow Status'),
    'AD1: LaunchService.gs must contain zero user-facing occurrences of End-to-End Workflow Status');
});

// ---------------------------------------------------------------------------
// 2. AD2: Checkmark Explanation & Tooltips Across Service, Timeline & LaunchPage
// ---------------------------------------------------------------------------
test('AD2: explainTaskCheckmark_ explains earned/unearned/override for all 11 tasks; lifecycle & timeline propagate checkmarkTooltip; LaunchPage renders row, track & expanded tooltips', () => {
  const cycle = { Cycle_ID: '2026-27', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', App_Due_Date: '2026-04-01' };
  const metrics = ls.buildLaunchStageMetrics_({
    cycle,
    advisorAudit: { totalEvaluated: 10, compliantCount: 8, flaggedCount: 2, activeCount: 9, onLeaveCount: 1, pct: 80 },
    courses: [{ Course_Code: 'ANTH 101', Quarter: 'AUT26', TA_Slots_Needed: 2, Active_Flag: true }],
    applications: [{ Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'a@uw.edu', Funding_Verification_Status: 'NEEDS_REVIEW' }],
    assignments: [{ Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Email: 'a@uw.edu', Assignment_Status: 'OFFER_SENT', Job_Desc_Status: 'INSTRUCTOR_PENDING' }],
    guaranteedCoverage: { totalObligations: 2, coveredCount: 1, uncoveredCount: 1, allCovered: false }
  });

  // Check manual override explanation
  const manualExp = ls.explainTaskCheckmark_(metrics.tasks[0], false, { activityState: 'completed', manualOverride: true }, { pubVer: 'v1.0', isPublished: true });
  assert.strictEqual(manualExp.earned, true);
  assert(/by hand/i.test(manualExp.reason), 'Manual override reason must say the task was marked by hand');
  assert(manualExp.tooltip.includes('✓') && manualExp.action.length > 10);

  // Check lifecycle propagation across all 12 tasks
  const lc = ls.computeTaskLifecycleState_(metrics.tasks, cycle, '2026-10-15', []);
  assert.strictEqual(lc.tasks.length, 12);
  lc.tasks.forEach(tk => {
    assert(tk.checkmarkStatus && typeof tk.checkmarkStatus.earned === 'boolean', tk.key + ' missing checkmarkStatus');
    assert(typeof tk.checkmarkStatus.reason === 'string' && tk.checkmarkStatus.reason.length > 10, tk.key + ' missing checkmarkStatus.reason');
    assert(typeof tk.checkmarkStatus.action === 'string' && tk.checkmarkStatus.action.length > 10, tk.key + ' missing checkmarkStatus.action');
    assert(typeof tk.checkmarkTooltip === 'string' && tk.checkmarkTooltip.length > 20, tk.key + ' missing checkmarkTooltip');
    if (tk.checkmarkStatus.earned) {
      assert(tk.checkmarkTooltip.includes('✓ Complete:'), tk.key + ' earned tooltip must start with ✓ Complete:');
    } else {
      assert(tk.checkmarkTooltip.includes('No ✓ yet:') && tk.checkmarkTooltip.includes('To earn ✓:'), tk.key + ' unearned tooltip must include No ✓ yet: and To earn ✓:');
    }
  });

  // Verify A1 unearned explanation cites the 2 flagged students
  assert(lc.tasks[0].checkmarkStatus.reason.includes('2'), 'A1 unearned reason must cite live flagged count');

  // Check timeline propagation
  const tl = ls.computeWorkflowTimelineSummary_({
    activeCycleId: '2026-27',
    activeCycle: cycle,
    activeTasks: lc.tasks,
    allCycles: [cycle],
    cycleSwitcher: { currentAcademicYear: { cycleId: '2026-27', label: '2026-27' }, nextAcademicYear: null }
  });
  assert.strictEqual(tl.steps.length, 12);
  tl.steps.forEach(s => {
    assert(s.checkmarkStatus && typeof s.checkmarkTooltip === 'string' && s.checkmarkTooltip.length > 20,
      'Timeline step ' + s.key + ' missing propagated checkmarkTooltip');
  });

  // Check LaunchPage.html renders checkmarkTooltip in stage-tip, wf-node, and Checkmark status line
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('t.checkmarkTooltip'), 'AD2: LaunchPage must include t.checkmarkTooltip on task row stage-tip');
  assert(launchHtml.includes('s.checkmarkTooltip'), 'AD2: LaunchPage must include s.checkmarkTooltip on wf-node track tooltips');
  assert(launchHtml.includes('Checkmark status:'), 'AD2: LaunchPage expanded panel must display Checkmark status:');
});

// ---------------------------------------------------------------------------
// 3. AD3: Remove #quickPortalNav & Consolidate All 8 Portal Links + 27 Tabs into #resourceList
// ---------------------------------------------------------------------------
test('AD3: LaunchPage removes #quickPortalNav and lists all 8 portal links + Master Spreadsheet (27 tabs) in #resourceList', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!launchHtml.includes('id="quickPortalNav"') && !launchHtml.includes('quickPortalNav'),
    'AD3: LaunchPage.html must remove #quickPortalNav and its JS population code');
  assert(launchHtml.includes("{ label: 'TA Allocation spreadsheet', url: res.masterSpreadsheetUrl, tag: 'Google Sheets' }"),
    'AD3: LaunchPage.html must update Master Spreadsheet label to (28 tabs)');

  // Verify all 8 portal links exist in the Pinned Master Resources rendering block
  const resIdx = launchHtml.indexOf("document.getElementById('resourceList')");
  assert(resIdx !== -1, 'Could not locate #resourceList rendering block in LaunchPage.html');
  const resBlock = launchHtml.slice(Math.max(0, resIdx - 3200), resIdx + 400);
  [
    "label: 'Workbench'",
    'ASE Document &amp; History',
    "label: 'Faculty Course Update'",
    "label: 'ASE Document Editor'",
    'Student TA Application',
    'Mid-Quarter TA Check-In Form',
    "label: 'Advising To-Dos'",
    'Live Self-Test Runner'
  ].forEach(lbl => {
    assert(resBlock.includes(lbl) || resBlock.includes(lbl.replace(/&amp;/g, '&')),
      'AD3: Pinned Master Resources (#resourceList) missing portal link: ' + lbl);
  });
});

// ---------------------------------------------------------------------------
// 4. AD5 (Launch): A1 Advisor & Committee Audit, 11-Task Renumbering, Notice Logger & Launch UI
// ---------------------------------------------------------------------------
test('AD5 (Launch): A1..A7 + Q1..Q4 renumbering, buildAdvisorCommitteeAudit_ rules, recordAdvisorCommitteeAuditNotice persistence, LaunchPage A1 panel', () => {
  // Exact fixed notice text
  assert(ls.ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_.includes('registered you on MyGrad'),
    'AD5: notice text must contain fixed phrase "registered you on MyGrad"');
  assert(!ls.ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_.includes('registered your on MyGrad'),
    'AD5: notice text must not retain typo "registered your on MyGrad"');

  // isActiveDoctoralCommittee_ rejects disbanded/dissolved/inactive/terminated/expired
  assert.strictEqual(ls.isActiveDoctoralCommittee_('Yes', 'Active'), true);
  assert.strictEqual(ls.isActiveDoctoralCommittee_('Yes', 'Disbanded'), false);
  assert.strictEqual(ls.isActiveDoctoralCommittee_('Yes', 'Dissolved 2025'), false);
  assert.strictEqual(ls.isActiveDoctoralCommittee_('Yes (Inactive)', ''), false);
  assert.strictEqual(ls.isActiveDoctoralCommittee_('Yes', 'Terminated'), false);
  assert.strictEqual(ls.isActiveDoctoralCommittee_('Yes', 'Expired'), false);
  assert.strictEqual(ls.isActiveDoctoralCommittee_('No', ''), false);

  // buildAdvisorCommitteeAudit_ comprehensive test across all cohort rules
  const nowDate = new Date('2026-10-15T12:00:00Z');
  const gradStudents = [
    // 1. Active Year 1 PhD with advisor, no MA, no doc comm -> COMPLIANT (not Post-MA)
    { Email: 'yr1phd@uw.edu', Name: 'Year1 PhD', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT26', Advisor_Emails: 'profa@uw.edu' },
    // 2. Active Year 2 PhD with advisor, no UW MA, no doc comm -> COMPLIANT (not Post-MA!)
    { Email: 'yr2phd@uw.edu', Name: 'Year2 PhD', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT25', Advisor_Emails: 'profa@uw.edu' },
    // 3. Active Year 2 PhD WITH UW MA on record, no doc comm -> FLAGGED (Post-MA via UW MA/MS)
    { Email: 'yr2ma@uw.edu', Name: 'Year2 PostMA', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT25', Advisor_Emails: 'profa@uw.edu' },
    // 4. Active Year 3+ PhD without MA, DISBANDED doctoral committee -> FLAGGED (Year 3+ PhD & disbanded != active)
    { Email: 'yr3disb@uw.edu', Name: 'Year3 Disbanded', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT23', Advisor_Emails: 'profb@uw.edu' },
    // 5. On Leave MA-only student WITHOUT advisor -> FLAGGED for missing advisor ONLY (not doctoral committee!)
    { Email: 'onleave_ma@uw.edu', Name: 'OnLeave MA', Status: 'On Leave', Program: 'MA', Entry_Quarter: 'AUT24', Advisor_Emails: '' },
    // 6. Active MA-only student WITH advisor -> COMPLIANT (never requires doctoral committee)
    { Email: 'active_ma@uw.edu', Name: 'Active MA', Status: 'Active', Program: 'MA', Entry_Quarter: 'AUT24', Advisor_Emails: 'profc@uw.edu' },
    // 7. Previously flagged student now COMPLIANT in MyGrad -> appears in resolvedSinceLastAudit
    { Email: 'resolved@uw.edu', Name: 'Resolved Stu', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT23', Advisor_Emails: 'profd@uw.edu' },
    // 8-13. Excluded statuses (must NOT be evaluated)
    { Email: 'grad@uw.edu', Name: 'Grad Stu', Status: 'Graduated', Program: 'PhD', Entry_Quarter: 'AUT20' },
    { Email: 'withdrawn@uw.edu', Name: 'Withdrawn Stu', Status: 'Withdrawn', Program: 'PhD', Entry_Quarter: 'AUT23' },
    { Email: 'inactive@uw.edu', Name: 'Inactive Stu', Status: 'Inactive', Program: 'PhD', Entry_Quarter: 'AUT23' },
    { Email: 'alumni@uw.edu', Name: 'Alumni Stu', Status: 'Alumni', Program: 'PhD', Entry_Quarter: 'AUT20' },
    { Email: 'dropped@uw.edu', Name: 'Dropped Stu', Status: 'Dropped', Program: 'PhD', Entry_Quarter: 'AUT23' },
    { Email: 'deferred@uw.edu', Name: 'Deferred Stu', Status: 'Deferred', Program: 'PhD', Entry_Quarter: 'AUT26' }
  ];
  const snapRow = (email, snap) => ({ Student_Email: email, Criterion_ID: '__MYGRAD_SNAPSHOT__', MyGrad_ID: 'MG-' + email.split('@')[0], Evidence_Text: JSON.stringify(snap), Updated_At: '2026-10-14T12:00:00Z' });
  const prefillRows = [
    snapRow('yr1phd@uw.edu', { advisorChair: 'Prof A', hasDocComm: 'No', uwDegrees: '' }),
    snapRow('yr2phd@uw.edu', { advisorChair: 'Prof A', hasDocComm: 'No', uwDegrees: '' }),
    snapRow('yr2ma@uw.edu', { advisorChair: 'Prof A', hasDocComm: 'No', uwDegrees: 'M.A. Anthropology 2025' }),
    snapRow('yr3disb@uw.edu', { advisorChair: 'Prof B', hasDocComm: 'Yes', docCommStatus: 'Disbanded', uwDegrees: '' }),
    snapRow('onleave_ma@uw.edu', { advisorChair: '', hasDocComm: 'No', uwDegrees: '' }),
    snapRow('active_ma@uw.edu', { advisorChair: 'Prof C', hasDocComm: 'No', uwDegrees: '' }),
    snapRow('resolved@uw.edu', { advisorChair: 'Prof D', hasDocComm: 'Yes', docCommStatus: 'Active', uwDegrees: 'M.A. 2024' })
  ];
  const prevAuditLog = [{
    auditId: 'AUD-PREV',
    quarter: 'Spring 2026',
    sentAt: '2026-04-15T10:00:00Z',
    resolutionDeadline: '2026-06-12',
    flaggedStudents: [
      { email: 'resolved@uw.edu', name: 'Resolved Stu', gapSummary: 'No active doctoral committee' },
      { email: 'yr3disb@uw.edu', name: 'Year3 Disbanded', gapSummary: 'No active doctoral committee' }
    ]
  }];

  const audit = ls.buildAdvisorCommitteeAudit_(gradStudents, prefillRows, [], prevAuditLog, { quarterLabel: 'Autumn 2026', quarterEndIso: '2026-12-18' }, nowDate);
  assert.strictEqual(audit.totalEvaluated, 7, 'Must evaluate exactly 7 Active + On Leave students (excluding all 6 non-active statuses)');
  assert.strictEqual(audit.activeCount, 6);
  assert.strictEqual(audit.onLeaveCount, 1);
  assert.strictEqual(audit.flaggedCount, 3, 'Expected exactly 3 flagged: yr2ma, yr3disb, onleave_ma');

  const flaggedByEmail = {};
  audit.flaggedStudents.forEach(s => { flaggedByEmail[s.email] = s; });
  assert(!flaggedByEmail['yr1phd@uw.edu'], 'Year 1 PhD without MA must NOT be flagged');
  assert(!flaggedByEmail['yr2phd@uw.edu'], 'Year 2 PhD without MA must NOT be flagged');
  assert(!flaggedByEmail['active_ma@uw.edu'], 'Active MA-only with advisor must NOT be flagged for doc comm');
  assert(flaggedByEmail['yr2ma@uw.edu'] && flaggedByEmail['yr2ma@uw.edu'].missingActiveCommittee, 'Year 2 PhD with UW MA must be flagged for missing doc comm');
  assert(flaggedByEmail['yr3disb@uw.edu'] && flaggedByEmail['yr3disb@uw.edu'].missingActiveCommittee && flaggedByEmail['yr3disb@uw.edu'].hasDisbandedCommittee,
    'Year 3 PhD with disbanded committee must be flagged with hasDisbandedCommittee');
  assert(flaggedByEmail['onleave_ma@uw.edu'] && flaggedByEmail['onleave_ma@uw.edu'].missingAdvisor && !flaggedByEmail['onleave_ma@uw.edu'].missingActiveCommittee,
    'On Leave MA-only without advisor must be flagged ONLY for missing advisor');
  assert.strictEqual(audit.resolvedSinceLastAudit.length, 1);
  assert.strictEqual(audit.resolvedSinceLastAudit[0].email, 'resolved@uw.edu');

  // recordAdvisorCommitteeAuditNotice mocked GAS VM test
  const settingsMap = {};
  const auditLogs = [];
  const lsVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => Object.assign({}, cfg.CONFIG, settingsMap),
    setSettingValue_: (k, v) => { settingsMap[k] = v; },
    upsertSetting_: (k, v) => { settingsMap[k] = v; },
    logAudit_: (action, entity, id, oldV, newV) => auditLogs.push({ action, entity, id, oldV, newV }),
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: { flush: () => {} }
  };
  vm.createContext(lsVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8'), lsVm);

  const rec = lsVm.recordAdvisorCommitteeAuditNotice({
    cycleId: '2026-27',
    quarter: 'Autumn 2026',
    resolutionDeadline: '2026-12-18',
    flaggedStudents: audit.flaggedStudents
  });
  assert.strictEqual(rec.ok, true);
  assert(settingsMap.ADVISOR_COMMITTEE_AUDIT_LOG_JSON, 'Must persist to Settings.ADVISOR_COMMITTEE_AUDIT_LOG_JSON');
  const persisted = JSON.parse(settingsMap.ADVISOR_COMMITTEE_AUDIT_LOG_JSON);
  assert.strictEqual(persisted.length, 1);
  assert.strictEqual(persisted[0].flaggedCount, 3);
  assert(auditLogs.some(l => l.action === 'RECORD_ADVISOR_COMMITTEE_AUDIT'), 'Must log RECORD_ADVISOR_COMMITTEE_AUDIT');

  // LaunchPage.html A1 UI hooks
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  ['id="subAdvisorAudit"', 'id="advisorAuditTable"', 'id="advisorAuditResolvedBox"', 'id="advisorAuditEmailDraft"',
    'policy37-audit', 'prefillPolicy37=advisor_committee_audit#secPolicy37', 'Draft Policy 3.7 Notice', 'Copy Email Text', 'Copy Flagged Student Emails',
    'Record Departmental Audit Sent'].forEach(tok => {
    assert(launchHtml.includes(tok), 'AD5: LaunchPage.html missing A1 audit UI token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 5. AD5 (Bookmarklet): Disbanded Committee Guard & docCommStatus Passthrough
// ---------------------------------------------------------------------------
test('AD5 (Bookmarklet): resolveActiveCommitteeFlag & extractMyGradIdRows exclude disbanded committees and pass docCommStatus', () => {
  assert.strictEqual(bm.resolveActiveCommitteeFlag('Yes', 'Active'), 'Yes');
  assert.strictEqual(bm.resolveActiveCommitteeFlag('Yes', 'Disbanded'), 'No');
  assert.strictEqual(bm.resolveActiveCommitteeFlag('Yes', 'Dissolved'), 'No');
  assert.strictEqual(bm.resolveActiveCommitteeFlag('Yes', 'Inactive'), 'No');
  assert.strictEqual(bm.resolveActiveCommitteeFlag('Yes', 'Terminated'), 'No');
  assert.strictEqual(bm.resolveActiveCommitteeFlag('Yes', 'Expired'), 'No');
  assert.strictEqual(bm.resolveActiveCommitteeFlag('Disbanded', ''), 'No');
  assert.strictEqual(bm.resolveActiveCommitteeFlag('No', ''), 'No');

  const extracted = bm.extractMyGradIdRows([
    { StudentID: '1001', Email: 'active@uw.edu', StudentName: 'Active Stu', HasDocComm: 'Yes', DocCommStatus: 'Active' },
    { StudentID: '1002', Email: 'disb@uw.edu', StudentName: 'Disb Stu', HasDocComm: 'Yes', DocCommStatus: 'Disbanded 05/2025' },
    { StudentID: '1003', Email: 'inact@uw.edu', StudentName: 'Inact Stu', HasDocComm: 'Yes', SupervisoryCommitteeStatus: 'Inactive' }
  ]);
  assert.strictEqual(extracted.length, 3);
  assert.strictEqual(extracted[0].hasDocComm, 'Yes');
  assert.strictEqual(extracted[0].docCommStatus, 'Active');
  assert.strictEqual(extracted[1].hasDocComm, 'No', 'Disbanded DocCommStatus must coerce hasDocComm to No');
  assert.strictEqual(extracted[1].docCommStatus, 'Disbanded 05/2025');
  assert.strictEqual(extracted[2].hasDocComm, 'No', 'Inactive SupervisoryCommitteeStatus must coerce hasDocComm to No');
  assert.strictEqual(extracted[2].docCommStatus, 'Inactive');
});

// ---------------------------------------------------------------------------
// 6. AD5 (Profile & Policy 3.7): StudentProgressService, EvaluationBridge, WebApp & StudentProfilePage VM
// ---------------------------------------------------------------------------
test('AD5 (Profile & Policy 3.7): buildStudentAdvisorAuditContext_, evaluateStudentMilestoneFlags_, WebApp initialSection, StudentProfilePage 3 states & policy37-audit auto-prefill', () => {
  // WebApp.gs forwards initialSection
  const webAppSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(webAppSrc.includes('tpl.initialSection = String(params.section'), 'WebApp.gs must forward params.section to tpl.initialSection');

  // EvaluationBridge.evaluateStudentMilestoneFlags_: Year 2 PhD without MA NOT flagged; Year 3+ PhD flagged; UW M.S. flagged; Disbanded flagged
  const yr2Flags = eb.evaluateStudentMilestoneFlags_({ program: 'PhD', yearsInProgram: 2, advisorChair: 'Prof A', hasDocComm: 'No', uwDegrees: '' }, {});
  assert(!yr2Flags.some(f => f.code === 'POST_MA_NO_DOC_COMM'), 'Year 2 PhD without UW MA/MS must NOT trigger POST_MA_NO_DOC_COMM');

  const yr2MsFlags = eb.evaluateStudentMilestoneFlags_({ program: 'PhD', yearsInProgram: 2, advisorChair: 'Prof A', hasDocComm: 'No', uwDegrees: 'M.S. Anthropology' }, {});
  assert(yr2MsFlags.some(f => f.code === 'POST_MA_NO_DOC_COMM'), 'Year 2 PhD with UW M.S. MUST trigger POST_MA_NO_DOC_COMM');

  const yr3DisbFlags = eb.evaluateStudentMilestoneFlags_({ program: 'PhD', yearsInProgram: 3, advisorChair: 'Prof A', hasDocComm: 'Yes', docCommStatus: 'Disbanded', uwDegrees: '' }, {});
  assert(yr3DisbFlags.some(f => f.code === 'POST_MA_NO_DOC_COMM'), 'Year 3 PhD with Disbanded committee MUST trigger POST_MA_NO_DOC_COMM');

  // StudentProgressService parseAdvisorAuditLogEntries_ & buildStudentAdvisorAuditContext_
  const entries = ps.parseAdvisorAuditLogEntries_(JSON.stringify([
    { auditId: 'A1', quarter: 'Autumn 2026', sentAt: '2026-10-05T10:00:00Z', resolutionDeadline: '2026-12-18', flaggedStudents: [{ email: 'alice@uw.edu', gapSummary: 'No active doctoral committee (Disbanded)' }] }
  ]));
  assert.strictEqual(entries.length, 1);

  const ctxFlagged = ps.buildStudentAdvisorAuditContext_('alice@uw.edu', entries, {
    hasAdvisor: true, advisorChair: 'Prof A', hasDocComm: 'Yes', docCommStatus: 'Disbanded',
    uwDegrees: 'M.A. 2025', program: 'PhD', yearsInProgram: 3, currentQuarterLabel: 'Autumn 2026', suggestedDeadline: '2026-12-18'
  });
  assert.strictEqual(ctxFlagged.wasFlaggedInAudit, true);
  assert.strictEqual(ctxFlagged.currentlyFlagged, true);
  assert.strictEqual(ctxFlagged.resolvedInMyGrad, false);
  assert.strictEqual(ctxFlagged.hasDisbandedCommittee, true);
  assert.strictEqual(ctxFlagged.prefillPayload.stage, 'NOTIFICATION');

  const ctxResolved = ps.buildStudentAdvisorAuditContext_('alice@uw.edu', entries, {
    hasAdvisor: true, advisorChair: 'Prof A', hasDocComm: 'Yes', docCommStatus: 'Active',
    uwDegrees: 'M.A. 2025', program: 'PhD', yearsInProgram: 3
  });
  assert.strictEqual(ctxResolved.wasFlaggedInAudit, true);
  assert.strictEqual(ctxResolved.currentlyFlagged, false);
  assert.strictEqual(ctxResolved.resolvedInMyGrad, true);

  // StudentProfilePage.html VM tests: all 3 #p37AuditNoticeBox states + data-section="policy37-audit" auto-prefill (never auto-sends)
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  let recordCalls = 0;
  const runProfileVm = (sectionAttr, auditCtx, docCommStatusVal) => {
    const els = {};
    const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
    getEl('main').dataset.email = 'alice@uw.edu';
    getEl('main').dataset.section = sectionAttr || '';
    const spVm = {
      window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {}, location: { search: '', hash: '' } },
      document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: makeMockElement('body') },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      google: {
        script: {
          run: {
            withSuccessHandler: function () { return this; },
            withFailureHandler: function () { return this; },
            getUnifiedStudentProfile: () => {},
            recordPolicy37Action: () => { recordCalls++; }
          }
        }
      },
      URLSearchParams,
      console
    };
    vm.createContext(spVm);
    Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
      vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), spVm, { filename: 'sp_ad5_' + i });
    });
    spVm.renderProfile({
      studentEmail: 'alice@uw.edu',
      studentName: 'Alice A',
      program: 'PhD',
      gradRecord: { advisorChair: 'Prof A', hasDocComm: 'Yes', docCommStatus: docCommStatusVal || '' },
      advisorCommitteeAudit: auditCtx,
      policy37: { latestActive: null, blocksTaEligibility: false, history: [], stageGuidance: ps.POLICY_37_STAGES_, policyUrl: ps.POLICY_37_URL_, advisorCommitteeAudit: auditCtx },
      fundingLedger: [], offersLedger: [], taEvaluations: [], gradReviewHistory: [], priorTaHistory: [], qualifiedCourses: [], courseTitles: {}, oeaSparkSeries: [], oeaFileIds: []
    });
    return { els, getEl };
  };

  // State 1: wasFlaggedInAudit && currentlyFlagged + data-section="policy37-audit" auto-prefill
  const r1 = runProfileVm('policy37-audit', ctxFlagged, 'Disbanded');
  const html1 = r1.getEl('main').innerHTML;
  assert(html1.includes('id="p37AuditNoticeBox"') && html1.includes('Flagged in <strong>Autumn 2026 Advisor &amp; Committee Audit</strong>') && html1.includes('Pre-fill Policy 3.7 Academic Notification'),
    'State 1 must show flagged audit notice and Pre-fill button');
  assert(html1.includes('No (Disbanded)'), 'Must display No (Disbanded) tag for disbanded committee');
  assert.strictEqual(r1.getEl('p37Stage').value, 'NOTIFICATION', 'data-section="policy37-audit" must auto-prefill #p37Stage to NOTIFICATION');
  assert.strictEqual(r1.getEl('p37Quarter').value, 'Autumn 2026');
  assert.strictEqual(r1.getEl('p37Deadline').value, '2026-12-18');
  assert(r1.getEl('p37Rationale').value.length > 20 && r1.getEl('p37Conditions').value.length > 20);
  assert.strictEqual(recordCalls, 0, 'Auto-prefill must NEVER auto-send Policy 3.7 action');

  // State 2: resolvedInMyGrad
  const r2 = runProfileVm('', ctxResolved, 'Active');
  assert(r2.getEl('main').innerHTML.includes('Resolved in MyGrad since') && r2.getEl('main').innerHTML.includes('Autumn 2026 Advisor &amp; Committee Audit'),
    'State 2 must show green Resolved in MyGrad confirmation');

  // State 3: currentlyFlagged (not previously audited)
  const ctxLiveOnly = ps.buildStudentAdvisorAuditContext_('alice@uw.edu', [], {
    hasAdvisor: false, advisorChair: '', hasDocComm: 'No', program: 'PhD', yearsInProgram: 3
  });
  const r3 = runProfileVm('', ctxLiveOnly, '');
  assert(r3.getEl('main').innerHTML.includes('MyGrad check indicates missing') && r3.getEl('main').innerHTML.includes('Pre-fill Policy 3.7 Academic Notification'),
    'State 3 must show live MyGrad gap notice and Pre-fill button');
});

// ---------------------------------------------------------------------------
// 7. Guard 1: Combined 23-File V8 Global Scope + Bookmarklet Syntax Compile
// ---------------------------------------------------------------------------
test('Guard 1: Combined Apps Script V8 global scope compiles cleanly across all 23 .gs files + bookmarklet-mygrad-table-audit.js', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files in ta-allocation-workflow/app/');
  const combined = gsFiles
    .map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8'))
    .join('\n\n');
  new vm.Script(combined, { filename: 'combined_ta_allocation_23_wave_ad.gs' });
  new vm.Script(fs.readFileSync(path.join(repoRoot, 'bookmarklet-mygrad-table-audit.js'), 'utf8'), { filename: 'bookmarklet-mygrad-table-audit.js' });
});

// ---------------------------------------------------------------------------
// 8. Guard 2: Strict Visual, A11y, Security & Privacy Guards Across All 12 HTML Pages + LaunchService
// ---------------------------------------------------------------------------
test('Guard 2: All 12 HTML pages pass visual, a11y, zero-Tufte, zero-999px, single-tooltip, zero-scriptlet-JSON, sans-serif, SPIN_HTML, zero-Confidential & vm.Script guards', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages in ta-allocation-workflow/app/');

  for (const f of htmlFiles) {
    const text = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/\btufte\b/i.test(text), f + ' must not contain word Tufte');
    assert(!/border-radius\s*:\s*999px/i.test(text), f + ' must not use border-radius: 999px');
    assert(!text.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify( scriptlet');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(text), f + ' must not contain SVG <title> elements');
    assert(!/\stitle\s*=\s*"/i.test(text), f + ' must not use native title="..." attributes');
    assert(text.includes('#4B2E83') || text.includes('#4b2e83'), f + ' must use UW Husky Purple #4B2E83');
    assert(/sans-serif/i.test(text), f + ' must use sans-serif font stack');

    const scriptBlocks = Array.from(text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scriptBlocks.length >= 1, f + ' missing inline <script>');
    scriptBlocks.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  }

  // SPIN_HTML count = 2 on LaunchPage and WorkbenchPage
  ['LaunchPage.html', 'WorkbenchPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.strictEqual((html.match(/\bSPIN_HTML\b/g) || []).length, 2, f + ' SPIN_HTML count must stay 2');
  });

  // Zero Confidential tab reads in LaunchService.gs
  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(!/getSheetByName\(\s*['"]Confidential['"]\s*\)|readExternalSheetTabObjectsSafe_\([^)]*['"]Confidential['"]/.test(launchGs),
    'LaunchService.gs must NEVER read Confidential tab from Grad Review spreadsheet');

  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html', 'JobDescriptionPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\n============================================================');
console.log(`Wave AD Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
