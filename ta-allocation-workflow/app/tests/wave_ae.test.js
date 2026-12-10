/**
 * Wave AE Comprehensive Verification Suite (AE1–AE5, AE7–AE9, AE10b + V8 Global Scope + 12-HTML Guards).
 *
 * Covers:
 *   - AE1 (Backend + OfferConfirmPage): 28th tab Annual_Offers, buildAnnualOfferCandidates_,
 *     composeAnnualOfferEmail_ (TA-0, zero course/instructor details/CC), composeAnnualDeclineAlertEmail_,
 *     sendAnnualOfferEmail, sendAnnualOffersBatch, getOfferByToken / respondToTaOffer (ANNUAL & COURSE),
 *     OfferConfirmPage ANNUAL render
 *   - AE1 (Launch + Workbench): 12 workflow tasks (A1..A7 + Q1..Q5), A6 annual offers, Q1 quarterlyCourseNotices
 *     with byQuarter slices, 5-col quarterly track, LaunchPage #subAnnualOffers & #subQuarterlyNotices,
 *     WorkbenchPage #annualOffersBtn, #annualOffersModal & Send Q1 Course Notices (TA-1/TA-2)
 *   - AE2: LaunchPage #launchTooltip white-space: pre-line and basic task description FIRST + checkmark detail BELOW
 *   - AE3: buildAdvisorCommitteeAudit_ dual MyGrad URLs (mygradDetailUrl + mygradCommitteeUrl) and LaunchPage dual links
 *   - AE4 & AE10b: Doc Chair / AdvisorChair overrides HasAdvisor='No' across LaunchService, StudentProgressService,
 *     EvaluationBridge, and StudentProfilePage (Advisor: Yes); placeholders still flag; Graduated (SPR25) excluded
 *   - AE5: ensurePolicy37AdvisorCc_ always CCs agp-advisor@uw.edu across all 5 stages, preview/record/resolve, & Profile UI
 *   - AE7, AE8, AE9: StudentProfilePage GPA Meeting Log inline #gpaAttachBox beside Meeting Date, inline
 *     #gpaAutoSaveStatus beside Meeting Note, hidden-by-default #gpaTodoEditorWrap toggled by openGpaTodoEditor()
 *   - Guard 1 & Guard 2: Combined 23-file V8 global scope + all 12 HTML visual/a11y/security guards
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');

const cfg = require(path.join(appDir, 'Config.gs'));
const am = require(path.join(appDir, 'AssignmentMailer.gs'));
const ls = require(path.join(appDir, 'LaunchService.gs'));
const ps = require(path.join(appDir, 'StudentProgressService.gs'));
const eb = require(path.join(appDir, 'EvaluationBridge.gs'));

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

console.log('Running Wave AE Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AE1 (Backend + OfferConfirmPage): Annual_Offers 28th Tab, TA-0 Mailer & Annual Offer Portal
// ---------------------------------------------------------------------------
test('AE1 (Backend & Offer Portal): 28th tab Annual_Offers, buildAnnualOfferCandidates_, TA-0 email, sendAnnualOffersBatch, ANNUAL/COURSE token response, OfferConfirmPage DOM', () => {
  assert.strictEqual(Object.keys(cfg.CONFIG.TABS).length, 28, 'CONFIG.TABS must contain 28 tabs');
  assert.strictEqual(cfg.CONFIG.TABS.ANNUAL_OFFERS, 'Annual_Offers');
  assert.deepStrictEqual(cfg.SHEET_SCHEMAS_.Annual_Offers, [
    'Annual_Offer_ID', 'Cycle_ID', 'Student_Email', 'Student_Name',
    'Offered_Quarters', 'Guaranteed_Funding_Quarters', 'Offer_Status',
    'Offer_Token', 'Sent_At', 'Sent_By', 'Responded_At',
    'Decline_Reason', 'Student_Note', 'GPC_Notes', 'Updated_At', 'Is_First_TA'
  ]);

  // buildAnnualOfferCandidates_ groups by TA_Email, ignores DECLINED, preserves zero-course Annual_Offers row
  const cands = am.buildAnnualOfferCandidates_(
    [
      { Cycle_ID: '2026-27', Quarter: 'SPR27', Course_Code: 'ANTH 202', TA_Email: 'alice@uw.edu', TA_Name: 'Alice A', Assignment_Status: 'PROPOSED', Guaranteed_Funding_Quarter: 'Yes' },
      { Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Email: 'alice@uw.edu', TA_Name: 'Alice A', Assignment_Status: 'PROPOSED', Guaranteed_Funding_Quarter: 'Yes' },
      { Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ARCHY 205', TA_Email: 'alice@uw.edu', TA_Name: 'Alice A', Assignment_Status: 'DECLINED', Guaranteed_Funding_Quarter: 'No' }
    ],
    [
      { Annual_Offer_ID: 'ANN-BOB', Cycle_ID: '2026-27', Student_Email: 'bob@uw.edu', Student_Name: 'Bob B', Offered_Quarters: 'AUT26, WIN27', Offer_Status: 'OFFER_SENT', Offer_Token: 'TOK-BOB' }
    ],
    '2026-27'
  );
  assert.strictEqual(cands.length, 2);
  const alice = cands.find(c => c.studentEmail === 'alice@uw.edu');
  const bob = cands.find(c => c.studentEmail === 'bob@uw.edu');
  assert.deepStrictEqual(alice.offeredQuarters, ['AUT26', 'SPR27'], 'Must order quarters chronologically and exclude DECLINED WIN27');
  assert.deepStrictEqual(alice.guaranteedQuarters, ['AUT26', 'SPR27']);
  assert.strictEqual(alice.offerStatus, 'NOT_SENT');
  assert(bob && bob.annualOfferId === 'ANN-BOB' && bob.offerStatus === 'OFFER_SENT', 'Must preserve Annual_Offers row even without course rows');

  // Mocked GAS VM for composeAnnualOfferEmail_, sendAnnualOffersBatch, getOfferByToken & respondToTaOffer
  const tables = {
    Cycles: [{ _rowNumber: 2, Cycle_ID: '2026-27', Status: 'OPEN', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }],
    Assignments: [
      { _rowNumber: 2, Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Instructor_Name: 'Prof Secret', Instructor_Email: 'secret@uw.edu', TA_Email: 'alice@uw.edu', TA_Name: 'Alice A', Assignment_Status: 'PROPOSED', Guaranteed_Funding_Quarter: 'Yes', Offer_Token: 'TOK-COURSE-1' },
      { _rowNumber: 3, Assignment_ID: 'ASG-2', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ARCHY 205', Instructor_Name: 'Prof Secret2', Instructor_Email: 'secret2@uw.edu', TA_Email: 'alice@uw.edu', TA_Name: 'Alice A', Assignment_Status: 'PROPOSED', Guaranteed_Funding_Quarter: 'No' }
    ],
    Annual_Offers: [],
    Email_Log: [],
    Audit_Log: []
  };
  const sentEmails = [];
  let jdInvitesSent = 0;
  let activeEmail = 'gpc@uw.edu';
  let uuidCounter = 0;

  const makeTab = (name) => {
    const hdrs = cfg.SHEET_SCHEMAS_[name];
    return {
      getLastColumn: () => hdrs.length,
      getRange: (r, c) => ({
        getValues: () => [hdrs],
        setValue: (v) => {
          const row = tables[name][r - 2];
          if (row) row[hdrs[c - 1]] = v;
        },
        setValues: (vals) => {
          const row = tables[name][r - 2];
          if (row) vals[0].forEach((v, i) => { row[hdrs[c - 1 + i]] = v; });
        }
      })
    };
  };

  const amVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => activeEmail,
    assertUwUser_: () => activeEmail,
    isAdminEmail_: (em) => em === 'gpc@uw.edu',
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27', GPC_EMAIL: 'gpc@uw.edu', GPC_NAME: 'Ben Marwick', ADVISOR_EMAIL: 'agp-advisor@uw.edu', SAFE_MODE: false }),
    isSafeModeActive_: () => false,
    resolveSafeModeActive_: () => false,
    getAppUrl_: () => 'https://script.google.com/macros/s/TEST/exec',
    getTab_: (name) => makeTab(name),
    readTabObjects_: (name) => (tables[name] || []).map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 })),
    appendTabObject_: (name, obj) => {
      const rowNum = tables[name].length + 2;
      tables[name].push(Object.assign({ _rowNumber: rowNum }, obj));
      return rowNum;
    },
    sendInstructorJobDescriptionInvite_: () => { jdInvitesSent++; },
    GmailApp: { sendEmail: (to, subject, body, opts) => sentEmails.push({ to, subject, body, opts }) },
    Utilities: { getUuid: () => 'ann-tok-' + (++uuidCounter) },
    SpreadsheetApp: { flush: () => {} },
    logAudit_: (action, entity, id, oldV, newV) => tables.Audit_Log.push({ action, entity, id, oldV, newV })
  };
  vm.createContext(amVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EmailRenderer.gs'), 'utf8'), amVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'AssignmentMailer.gs'), 'utf8'), amVm);

  // Send batch annual offer (TA-0)
  const batchRes = amVm.sendAnnualOffersBatch({ cycleId: '2026-27', studentEmails: ['alice@uw.edu'] });
  assert.strictEqual(batchRes.success, true);
  assert.strictEqual(batchRes.sent, 1);
  assert.strictEqual(tables.Annual_Offers.length, 1);
  assert.strictEqual(tables.Annual_Offers[0].Offer_Status, 'OFFER_SENT');
  assert.strictEqual(sentEmails.length, 1);
  const ta0 = sentEmails[0];
  assert.strictEqual(ta0.to, 'alice@uw.edu');
  assert(!ta0.opts || !ta0.opts.cc, 'TA-0 annual offer must NOT CC instructors');
  assert(ta0.body.includes('Autumn 2026') && ta0.body.includes('Winter 2027'), 'TA-0 must list offered quarters');
  assert(ta0.body.includes('?view=offer&type=annual&token='), 'TA-0 must include annual offer token link');
  assert(!ta0.body.includes('ANTH 101') && !ta0.body.includes('ARCHY 205') && !ta0.body.includes('Prof Secret'),
    'TA-0 annual offer must NEVER leak course codes or instructor names');
  assert(tables.Email_Log.some(e => e.Template_Code === 'TA-0'));

  // Student views & accepts annual offer -> skips instructor JD invite!
  const annTok = tables.Annual_Offers[0].Offer_Token;
  activeEmail = 'alice@uw.edu';
  const viewAnn = amVm.getOfferByToken(annTok);
  assert.strictEqual(viewAnn.offerKind, 'ANNUAL');
  assert.strictEqual(viewAnn.cycleId, '2026-27');

  const accRes = amVm.respondToTaOffer(annTok, 'ACCEPTED', 'Excited to accept!', '');
  assert.strictEqual(accRes.status, 'ACCEPTED');
  assert.strictEqual(accRes.instructorJdInviteSent, false);
  assert.strictEqual(jdInvitesSent, 0, 'Accepting annual TA-0 offer must NOT trigger instructor JD invite');
  assert.strictEqual(tables.Annual_Offers[0].Offer_Status, 'ACCEPTED');

  // Student declines annual offer -> requires valid reason & alerts GPC (reset to SENT since AW Part 2 locks accepted offers)
  tables.Annual_Offers[0].Offer_Status = 'SENT';
  const decRes = amVm.respondToTaOffer(annTok, 'DECLINED', 'NSF GRFP', 'Obtained funding from elsewhere (fellowship, RA, grant, external TA)');
  assert.strictEqual(decRes.status, 'DECLINED');
  assert.strictEqual(tables.Annual_Offers[0].Offer_Status, 'DECLINED');
  assert(sentEmails.some(e => e.to === 'gpc@uw.edu' && e.body.includes('NSF GRFP')), 'Declining annual offer must alert GPC');

  // Course token still resolves cleanly with offerKind === 'COURSE'
  const viewCourse = amVm.getOfferByToken('TOK-COURSE-1');
  assert.strictEqual(viewCourse.offerKind, 'COURSE');

  // OfferConfirmPage.html VM DOM render for offerKind === 'ANNUAL'
  const ocHtml = fs.readFileSync(path.join(appDir, 'OfferConfirmPage.html'), 'utf8');
  const ocEls = {};
  const ocGet = (id) => (ocEls[id] || (ocEls[id] = makeMockElement(id)));
  const ocVm = {
    window: { addEventListener: () => {} },
    document: { getElementById: ocGet, querySelector: (sel) => (sel === 'main' ? { dataset: { token: annTok } } : null), querySelectorAll: () => [] },
    google: {
      script: {
        run: {
          withSuccessHandler: function (fn) { this._ok = fn; return this; },
          withFailureHandler: function () { return this; },
          getOfferViewData: function () {
            this._ok({
              offerKind: 'ANNUAL',
              cycleId: '2026-27',
              studentName: 'Alice A',
              studentEmail: 'alice@uw.edu',
              offeredQuarters: ['AUT26', 'WIN27'],
              guaranteedQuarters: ['AUT26'],
              status: 'OFFER_SENT'
            });
          }
        }
      }
    },
    alert: () => {},
    console
  };
  vm.createContext(ocVm);
  Array.from(ocHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), ocVm, { filename: 'oc_ae1_' + i });
  });
  assert(ocGet('hdrTitle').textContent.includes('Annual TA Appointment Offer') || ocGet('box').innerHTML.includes('Annual TA Appointment Offer'),
    'OfferConfirmPage must show Annual TA Appointment Offer heading');
  assert(ocGet('box').innerHTML.includes('Specific course and instructor assignments will be sent separately before each quarter begins.'),
    'OfferConfirmPage must show separate pre-quarter course/instructor notice');
});

// ---------------------------------------------------------------------------
// 2. AE1 (LaunchService, LaunchPage & WorkbenchPage): 12 Tasks A1..A7 + Q1..Q5
// ---------------------------------------------------------------------------
test('AE1 (Launch & Workbench): 12 tasks A1..A7 + Q1..Q5, A6 annual offers, Q1 quarterlyCourseNotices byQuarter, 5-col quarterly track, Workbench #annualOffersModal', () => {
  const cycle = { Cycle_ID: '2026-27', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', App_Due_Date: '2026-04-01' };
  const metrics = ls.buildLaunchStageMetrics_({
    cycle,
    annualOffers: [
      { Annual_Offer_ID: 'A1', Cycle_ID: '2026-27', Student_Email: 'alice@uw.edu', Student_Name: 'Alice A', Offered_Quarters: 'AUT26, WIN27', Offer_Status: 'ACCEPTED' },
      { Annual_Offer_ID: 'A2', Cycle_ID: '2026-27', Student_Email: 'bob@uw.edu', Student_Name: 'Bob B', Offered_Quarters: 'AUT26', Offer_Status: 'OFFER_SENT' }
    ],
    assignments: [
      { Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Email: 'alice@uw.edu', TA_Name: 'Alice A', Assignment_Status: 'ACCEPTED', Last_Email_Sent_At: '2026-09-01T10:00:00Z' },
      { Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 102', TA_Email: 'bob@uw.edu', TA_Name: 'Bob B', Assignment_Status: 'PROPOSED' },
      { Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ARCHY 205', TA_Email: 'alice@uw.edu', TA_Name: 'Alice A', Assignment_Status: 'OFFER_SENT', Last_Email_Sent_At: '2026-12-01T10:00:00Z' }
    ]
  });

  assert.strictEqual(metrics.tasks.length, 12);
  assert.deepStrictEqual(metrics.tasks.map(t => t.cadenceCode), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
  assert.strictEqual(metrics.tasks[5].key, 'rankAndSendOffers');
  assert.strictEqual(metrics.tasks[5].done, 1, 'A6 must track accepted Annual_Offers (1 of 2)');
  assert.strictEqual(metrics.tasks[5].total, 2);

  const q1 = metrics.tasks[7];
  assert.strictEqual(q1.key, 'quarterlyCourseNotices');
  assert.strictEqual(q1.cadence, 'quarterly');
  assert.strictEqual(q1.byQuarter.AUT26.done, 1);
  assert.strictEqual(q1.byQuarter.AUT26.total, 2);
  assert.strictEqual(q1.byQuarter.WIN27.done, 1);
  assert.strictEqual(q1.byQuarter.WIN27.total, 1);
  assert(q1.byQuarter.AUT26.bulletSvg.startsWith('<svg '));

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  ['id="subAnnualOffers"', 'id="subQuarterlyNotices"', 'sendAnnualOffersBatch', 'repeat(5, minmax(0, 1fr))', "label: 'TA Allocation spreadsheet'", 'Edit in Q5 →'].forEach(tok => {
    assert(launchHtml.includes(tok), 'AE1 LaunchPage missing token: ' + tok);
  });

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  // Wave AS Part 2: "(TA-0)" left the button label; the button tooltip names it as "email TA-0".
  ['id="annualOffersBtn"', 'id="annualOffersModal"', '>Send Annual Offers</button>', 'send the Annual TA Appointment Offer emails (email TA-0)."', '>Send Course Notices (0 selected)</button>', 'sendAnnualOffersBatch'].forEach(tok => {
    assert(wbHtml.includes(tok), 'AE1 WorkbenchPage missing token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 3. AE2: LaunchPage Tooltip Order (Basic Description First, Checkmark Detail Below)
// ---------------------------------------------------------------------------
test('AE2: LaunchPage #launchTooltip uses white-space: pre-line and puts basic description FIRST and checkmark detail BELOW on every GPC Task Table row', () => {
  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  const tipCss = launchHtml.match(/#launchTooltip\s*\{[\s\S]*?\}/);
  assert(tipCss && tipCss[0].includes('white-space: pre-line'), 'AE2: #launchTooltip must include white-space: pre-line');

  const fTable = launchHtml.match(/function\s+renderWorkflowStageTable\s*\([\s\S]*?\n    \}/);
  assert(fTable, 'renderWorkflowStageTable not found in LaunchPage.html');
  assert(fTable[0].includes("baseStepTip + '\\n\\n' + cmTip") || fTable[0].includes('baseStepTip + "\\n\\n" + cmTip'),
    'AE2: renderWorkflowStageTable must concatenate baseStepTip first, then \\n\\n, then cmTip');
});

// ---------------------------------------------------------------------------
// 4. AE3: Dual MyGrad Links (MyGrad Advisor + MyGrad Committee) in A1 Audit
// ---------------------------------------------------------------------------
test('AE3: buildAdvisorCommitteeAudit_ returns both mygradDetailUrl and mygradCommitteeUrl; LaunchPage renders MyGrad Advisor and MyGrad Committee', () => {
  const audit = ls.buildAdvisorCommitteeAudit_(
    [{ Email: 'stu@uw.edu', Name: 'Test Stu', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT23' }],
    [{ Student_Email: 'stu@uw.edu', Criterion_ID: '__MYGRAD_SNAPSHOT__', MyGrad_ID: '77777', Evidence_Text: JSON.stringify({ advisorChair: '', hasDocComm: 'No' }) }],
    [], [], { quarterLabel: 'Autumn 2026' }, new Date('2026-10-15T12:00:00Z')
  );
  assert.strictEqual(audit.flaggedStudents.length, 1);
  assert(audit.flaggedStudents[0].mygradDetailUrl.includes('home/studentdetail?id=77777'), 'AE3: mygradDetailUrl must link to home/studentdetail?id=');
  assert(audit.flaggedStudents[0].mygradCommitteeUrl.includes('committee/index?id=77777'), 'AE3: mygradCommitteeUrl must link to committee/index?id=');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(launchHtml.includes('MyGrad Advisor ↗') && launchHtml.includes('MyGrad Committee ↗'),
    'AE3: LaunchPage #advisorAuditTable must render both MyGrad Advisor ↗ and MyGrad Committee ↗');
});

// ---------------------------------------------------------------------------
// 5. AE4 & AE10b: Doc Chair / AdvisorChair Overrides HasAdvisor='No' + Graduated (SPR25) Excluded
// ---------------------------------------------------------------------------
test('AE4 & AE10b: Recorded Doc Chair / Advisor overrides HasAdvisor=No across Launch, Progress, Bridge & Profile; placeholders still flag; Graduated (SPR25) excluded', () => {
  const nowDate = new Date('2026-10-15T12:00:00Z');
  const audit = ls.buildAdvisorCommitteeAudit_(
    [
      { Email: 'docchair@uw.edu', Name: 'Doc Chair Stu', Status: 'Active', Program: 'PhD', Entry_Quarter: 'AUT23', Has_Advisor: 'No' },
      { Email: 'advnamed@uw.edu', Name: 'Adv Named Stu', Status: 'Active', Program: 'MA', Entry_Quarter: 'AUT25', Has_Advisor: 'No' },
      { Email: 'tbd@uw.edu', Name: 'TBD Stu', Status: 'Active', Program: 'MA', Entry_Quarter: 'AUT25', Has_Advisor: 'No' },
      { Email: 'gradspr@uw.edu', Name: 'Graduated Stu', Status: 'Graduated (SPR25)', Program: 'PhD', Entry_Quarter: 'AUT19', Has_Advisor: 'No' }
    ],
    [
      { Student_Email: 'docchair@uw.edu', Criterion_ID: '__MYGRAD_SNAPSHOT__', MyGrad_ID: '101', Evidence_Text: JSON.stringify({ hasAdvisor: 'No', advisorChair: 'Ben Fitzhugh, Doc Chair Oct 22 2026', hasDocComm: 'Yes', docCommStatus: 'Active' }) },
      { Student_Email: 'advnamed@uw.edu', Criterion_ID: '__MYGRAD_SNAPSHOT__', MyGrad_ID: '102', Evidence_Text: JSON.stringify({ hasAdvisor: 'No', advisorChair: 'Sara Gonzalez, Advisor Oct 1 2026', hasDocComm: 'No' }) },
      { Student_Email: 'tbd@uw.edu', Criterion_ID: '__MYGRAD_SNAPSHOT__', MyGrad_ID: '103', Evidence_Text: JSON.stringify({ hasAdvisor: 'No', advisorChair: 'TBD', hasDocComm: 'No' }) }
    ],
    [], [], { quarterLabel: 'Autumn 2026' }, nowDate
  );

  assert.strictEqual(audit.totalEvaluated, 3, 'Graduated (SPR25) must be excluded from evaluation');
  assert.strictEqual(audit.flaggedCount, 1, 'Only placeholder TBD student should be flagged');
  assert.strictEqual(audit.flaggedStudents[0].email, 'tbd@uw.edu');
  assert.strictEqual(audit.flaggedStudents[0].missingAdvisor, true);

  // StudentProgressService.buildStudentAdvisorAuditContext_
  const ctxOk = ps.buildStudentAdvisorAuditContext_('docchair@uw.edu', [], {
    hasAdvisor: 'No', advisorChair: 'Ben Fitzhugh, Doc Chair Oct 22 2026', hasDocComm: 'Yes', docCommStatus: 'Active', program: 'PhD', yearsInProgram: 3
  });
  assert.strictEqual(ctxOk.currentlyFlagged, false, 'Doc Chair must prevent missingAdvisor flag in StudentProgressService');

  const ctxPlaceholder = ps.buildStudentAdvisorAuditContext_('tbd@uw.edu', [], {
    hasAdvisor: 'No', advisorChair: 'None', hasDocComm: 'No', program: 'MA', yearsInProgram: 1
  });
  assert.strictEqual(ctxPlaceholder.currentlyFlagged, true, 'Placeholder advisor "None" must still flag');

  // EvaluationBridge.evaluateStudentMilestoneFlags_
  const flagsOk = eb.evaluateStudentMilestoneFlags_({ program: 'PhD', yearsInProgram: 3, hasAdvisor: 'No', mygradAdvisorChair: 'Ben Fitzhugh, Doc Chair Oct 22 2026', hasDocComm: 'Yes' }, {});
  assert(!flagsOk.some(f => f.code === 'NO_ADVISOR'), 'Doc Chair must suppress NO_ADVISOR in EvaluationBridge');

  const flagsNone = eb.evaluateStudentMilestoneFlags_({ program: 'MA', yearsInProgram: 1, hasAdvisor: 'No', mygradAdvisorChair: 'TBD', hasDocComm: 'No' }, {});
  assert(flagsNone.some(f => f.code === 'NO_ADVISOR'), 'Placeholder TBD must trigger NO_ADVISOR in EvaluationBridge');

  // StudentProfilePage.html renders Advisor: Yes (never Advisor: No) when Doc Chair is recorded
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'docchair@uw.edu';
  const spVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {}, location: { search: '', hash: '' } },
    document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: makeMockElement('body') },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getUnifiedStudentProfile: () => {} } } },
    URLSearchParams,
    console
  };
  vm.createContext(spVm);
  Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), spVm, { filename: 'sp_ae4_' + i });
  });
  spVm.renderProfile({
    studentEmail: 'docchair@uw.edu',
    studentName: 'Doc Chair Stu',
    program: 'PhD',
    gradRecord: { hasAdvisor: 'No', mygradAdvisorChair: 'Ben Fitzhugh, Doc Chair Oct 22 2026', advisorChair: 'Ben Fitzhugh, Doc Chair Oct 22 2026', hasDocComm: 'Yes', docCommStatus: 'Active' },
    policy37: { latestActive: null, blocksTaEligibility: false, history: [], stageGuidance: ps.POLICY_37_STAGES_, policyUrl: ps.POLICY_37_URL_ },
    fundingLedger: [], offersLedger: [], taEvaluations: [], gradReviewHistory: [], priorTaHistory: [], qualifiedCourses: [], courseTitles: {}, oeaSparkSeries: [], oeaFileIds: []
  });
  const html = getEl('main').innerHTML;
  assert(html.includes('Advisor: Yes') && !html.includes('Advisor: No'),
    'AE4/AE10b: StudentProfilePage Committee Formation must display Advisor: Yes when Doc Chair is recorded');
});

// ---------------------------------------------------------------------------
// 6. AE5: Policy 3.7 Always CCs agp-advisor@uw.edu Across All 5 Stages & UI
// ---------------------------------------------------------------------------
test('AE5: ensurePolicy37AdvisorCc_ guarantees agp-advisor@uw.edu across all 5 stages, preview/record/resolve, EvaluationBridge & StudentProfilePage', () => {
  assert.strictEqual(ps.ensurePolicy37AdvisorCc_('', { ADVISOR_EMAIL: 'agp-advisor@uw.edu' }), 'agp-advisor@uw.edu');
  assert.strictEqual(ps.ensurePolicy37AdvisorCc_('gpc@uw.edu, AGP-ADVISOR@uw.edu', { ADVISOR_EMAIL: 'agp-advisor@uw.edu' }), 'gpc@uw.edu, AGP-ADVISOR@uw.edu');
  assert.strictEqual(ps.ensurePolicy37AdvisorCc_('gpc@uw.edu', { ADVISOR_EMAIL: 'agp-advisor@uw.edu' }), 'gpc@uw.edu, agp-advisor@uw.edu');

  ['NOTIFICATION', 'ALERT', 'FINAL_ALERT', 'DROP', 'RESOLVED'].forEach(stage => {
    const draft = ps.composePolicy37Email_({ studentEmail: 'stu@uw.edu', studentName: 'Stu', stage, emailCc: 'gpc@uw.edu' }, { ADVISOR_EMAIL: 'agp-advisor@uw.edu' });
    assert(draft.cc.toLowerCase().includes('agp-advisor@uw.edu'), 'Stage ' + stage + ' must include agp-advisor@uw.edu in CC');
  });

  // EvaluationBridge exposes advisorEmail
  const ebSrc = fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8');
  assert(ebSrc.includes('profile.advisorEmail ='), 'AE5: EvaluationBridge.gs must expose advisorEmail on profile');

  // StudentProfilePage pre-populates #p37Cc with agp-advisor@uw.edu and clarifies label
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  assert(spHtml.includes("CC Emails (agp-advisor@uw.edu is always CC\\'d)") || spHtml.includes("CC Emails (agp-advisor@uw.edu is always CC'd)"),
    'AE5: Profile #p37Cc label must state agp-advisor@uw.edu is always CCd');
});

// ---------------------------------------------------------------------------
// 7. AE7, AE8, AE9: StudentProfilePage GPA Meeting Log Layout & Hidden-By-Default To-Do Editor
// ---------------------------------------------------------------------------
test('AE7, AE8, AE9: StudentProfilePage places #gpaAttachBox inline with Meeting Date, #gpaAutoSaveStatus inline with Meeting Note, and hides #gpaTodoEditorWrap until + Add a To-Do', () => {
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'alice@uw.edu';
  const spVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {}, location: { search: '', hash: '' } },
    document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: makeMockElement('body') },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getUnifiedStudentProfile: () => {} } } },
    URLSearchParams,
    console
  };
  vm.createContext(spVm);
  Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), spVm, { filename: 'sp_ae789_' + i });
  });

  spVm.renderProfile({
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    program: 'PhD',
    advisorEmail: 'agp-advisor@uw.edu',
    gpcEmail: 'bmarwick@uw.edu',
    gpaMeetingLog: { canAccess: true, gpaTodosUrl: '?view=gpa-todos', notes: [] },
    policy37: { latestActive: null, blocksTaEligibility: false, history: [], stageGuidance: ps.POLICY_37_STAGES_, policyUrl: ps.POLICY_37_URL_ },
    fundingLedger: [], offersLedger: [], taEvaluations: [], gradReviewHistory: [], priorTaHistory: [], qualifiedCourses: [], courseTitles: {}, oeaSparkSeries: [], oeaFileIds: []
  });

  const mainHtml = getEl('main').innerHTML;

  // AE7: #gpaMeetingDate and #gpaAttachBox inside .gpa-top-row above #gpaNoteText
  const topRowIdx = mainHtml.indexOf('class="gpa-top-row"');
  const dateIdx = mainHtml.indexOf('id="gpaMeetingDate"');
  const attachIdx = mainHtml.indexOf('id="gpaAttachBox"');
  const noteIdx = mainHtml.indexOf('id="gpaNoteText"');
  assert(topRowIdx !== -1 && dateIdx > topRowIdx && attachIdx > dateIdx && noteIdx > attachIdx,
    'AE7: #gpaMeetingDate and #gpaAttachBox must sit side-by-side inside .gpa-top-row above #gpaNoteText');

  // AE8: #gpaAutoSaveStatus inline inside .gpa-note-label-row beside Meeting Note label
  const lblRowMatch = mainHtml.match(/<div class="gpa-note-label-row"[^>]*>([\s\S]*?)<\/div>/);
  assert(lblRowMatch && lblRowMatch[1].includes('for="gpaNoteText"') && lblRowMatch[1].includes('id="gpaAutoSaveStatus"'),
    'AE8: #gpaAutoSaveStatus must be inline inside .gpa-note-label-row beside Meeting Note label');

  // AE9: #gpaTodoEditorWrap starts hidden, opens via openGpaTodoEditor(), re-hides on resetGpaComposerAfterFinalize()
  assert(/<div[^>]*id="gpaTodoEditorWrap"[^>]*style="[^"]*display\s*:\s*none/i.test(mainHtml),
    'AE9: #gpaTodoEditorWrap must start hidden (display:none)');
  assert(mainHtml.includes('id="btnOpenGpaTodoEditor"') && mainHtml.includes('onclick="openGpaTodoEditor()"'),
    'AE9: must provide + Add a To-Do button wired to openGpaTodoEditor()');

  getEl('gpaTodoEditorWrap').style.display = 'none';
  spVm.openGpaTodoEditor();
  assert.strictEqual(getEl('gpaTodoEditorWrap').style.display, 'block', 'AE9: openGpaTodoEditor() must reveal #gpaTodoEditorWrap');

  spVm.resetGpaComposerAfterFinalize([]);
  assert.strictEqual(getEl('gpaTodoEditorWrap').style.display, 'none', 'AE9: resetGpaComposerAfterFinalize() must re-hide #gpaTodoEditorWrap');
});

// ---------------------------------------------------------------------------
// 8. Guard 1 & Guard 2: Combined 23-File V8 Global Scope + All 12 HTML Strict Guards
// ---------------------------------------------------------------------------
test('Guards 1 & 2: Combined 23-file V8 global scope (0 collisions) + all 12 HTML visual/a11y/security/SPIN_HTML/Wave-D/zero-Confidential guards', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n\n');
  new vm.Script(combined, { filename: 'combined_ta_allocation_23_wave_ae.gs' });

  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages');
  for (const f of htmlFiles) {
    const text = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/\btufte\b/i.test(text), f + ' must not contain Tufte');
    assert(!/border-radius\s*:\s*999px/i.test(text), f + ' must not use border-radius: 999px');
    assert(!text.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify(');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(text), f + ' must not contain SVG <title>');
    assert(!/\stitle\s*=\s*"/i.test(text), f + ' must not use native title="..."');
    assert(text.includes('#4B2E83') || text.includes('#4b2e83'), f + ' must use UW Husky Purple #4B2E83');
    assert(/sans-serif/i.test(text), f + ' must use sans-serif font stack');

    const scripts = Array.from(text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing inline <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  }

  ['LaunchPage.html', 'WorkbenchPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert.strictEqual((html.match(/\bSPIN_HTML\b/g) || []).length, 2, f + ' SPIN_HTML count must stay 2');
  });

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  const sumIdx = wbHtml.indexOf('function renderAllocationSummary()');
  assert(sumIdx !== -1 && !wbHtml.slice(sumIdx).includes('🟢') && !wbHtml.slice(sumIdx).includes('🔴'),
    'Wave D guard: zero green/red dots after renderAllocationSummary()');

  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(!/getSheetByName\(\s*['"]Confidential['"]\s*\)|readExternalSheetTabObjectsSafe_\([^)]*['"]Confidential['"]/.test(launchGs),
    'LaunchService.gs must NEVER read Confidential tab');
});

console.log('\n============================================================');
console.log(`Wave AE Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
