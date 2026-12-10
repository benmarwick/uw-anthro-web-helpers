#!/usr/bin/env node
'use strict';

/**
 * Wave AP (Part 1) Verification Suite: data loss and privacy.
 *
 * These tests run the changed logic. They do not only look for strings in the source.
 *
 *   - AP2: Launch errors always show (the banner helper never leaves it hidden)
 *   - AP3: "Save Draft" never demotes a submitted TA application
 *   - AP4: Policy 3.7 "Mark Resolved": Cancel records nothing, a note is required,
 *          and no stage is pre-selected for a new action
 *   - AP5: Workbench edits are remembered, and sends wait for a save
 *   - AP6: Launch dates, identity fields, drafts and pickers survive a refresh
 *   - AP7: Graduate Review content in profiles: coordinator only, with recusal
 *   - AP8: Mid-Quarter Check-In answers: coordinator and advisor only
 *   - AP9: Staff acting on a participant's personal link must confirm, and it is logged
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');
const cfg = require(path.join(appDir, 'Config.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === 'function') {
      throw new Error('Use testAsync for async tests');
    }
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

const asyncTests = [];
function testAsync(name, fn) {
  asyncTests.push({ name: name, fn: fn });
}

function readApp(fileName) {
  return fs.readFileSync(path.join(appDir, fileName), 'utf8');
}

/** The inline <script> of a page, with Apps Script template tags blanked. */
function pageScript(fileName) {
  const html = readApp(fileName);
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    scripts.push(m[1]
      .replace(/<\?!=\s*[\s\S]*?\?>/g, '""')
      .replace(/<\?=\s*[\s\S]*?\?>/g, '""')
      .replace(/<\?[\s\S]*?\?>/g, ''));
  }
  return scripts.join('\n');
}

/**
 * The source of one top-level page function, found by its opening line and ending at
 * the first closing brace at the same four-space indent.
 */
function extractFunction(script, openingLine) {
  const start = script.indexOf(openingLine);
  assert(start !== -1, 'Function not found: ' + openingLine);
  const end = script.indexOf('\n    }\n', start);
  assert(end !== -1, 'End of function not found: ' + openingLine);
  return script.slice(start, end + '\n    }\n'.length);
}

/** The source of one top-level page constant that holds an object literal. */
function extractConstObject(script, openingLine) {
  const start = script.indexOf(openingLine);
  assert(start !== -1, 'Constant not found: ' + openingLine);
  const end = script.indexOf('\n    };\n', start);
  assert(end !== -1, 'End of constant not found: ' + openingLine);
  return script.slice(start, end + '\n    };\n'.length);
}

/** A vm context with the real Config.gs loaded, then the sheet layer replaced by fakes. */
function makeServerContext(options) {
  const o = options || {};
  const ctx = {
    console: console,
    module: undefined
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Config.gs'), ctx);
  ctx.getSettings_ = function () { return o.settings; };
  ctx.getActiveUserEmail_ = function () { return o.viewer(); };
  ctx.assertUwUser_ = function () { return o.viewer(); };
  ctx.getAppUrl_ = function () { return 'https://script.google.com/macros/s/TEST/exec'; };
  ctx.readTabObjects_ = o.readTabObjects_;
  ctx.getTab_ = o.getTab_ || function () { return null; };
  // No live spreadsheet in tests: tab reads go straight to the fake readTabObjects_.
  ctx.getMasterSpreadsheet_ = function () { return null; };
  ctx.appendTabObject_ = o.appendTabObject_ || function () { return 2; };
  ctx.logAudit_ = o.logAudit_ || function () {};
  ctx.LockService = { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {} }; } };
  ctx.SpreadsheetApp = o.SpreadsheetApp || { flush: function () {} };
  ctx.Utilities = { getUuid: function () { return 'uuid-test-0001'; }, formatDate: function () { return '20270401-120000'; } };
  return ctx;
}

const ROLE_SETTINGS = Object.assign({}, cfg.CONFIG, {
  ACTIVE_CYCLE_ID: '2026-27',
  GPC_NAME: 'Coordinator Person',
  GPC_EMAIL: 'coordinator@uw.edu',
  ADVISOR_EMAIL: 'agp-advisor@uw.edu, advisor@uw.edu',
  ADMIN_EMAILS: 'extraadmin@uw.edu',
  SAFE_MODE_EMAIL_ONLY: 'FALSE'
});

console.log('Running Wave AP (Part 1) Verification Suite...\n');

// ---------------------------------------------------------------------------
// AP2: Launch errors always show
// ---------------------------------------------------------------------------
test('AP2: setGlobalBanner shows an error even after the banner was hidden, and no writer hides it inline', () => {
  const script = pageScript('LaunchPage.html');
  const fnSrc = extractFunction(script, '    function setGlobalBanner(kind, text) {');
  const banner = { className: '', textContent: '', style: { display: 'none' } };
  const ctx = { document: { getElementById: (id) => (id === 'globalBanner' ? banner : null) } };
  vm.runInNewContext(fnSrc, ctx);

  ctx.setGlobalBanner('alert', 'Error loading dashboard: timeout');
  assert.strictEqual(banner.style.display, '', 'An inline display:none must be cleared so the stylesheet can show the banner');
  assert.strictEqual(banner.className, 'alert');
  assert.strictEqual(banner.textContent, 'Error loading dashboard: timeout');

  ctx.setGlobalBanner('', '');
  assert.strictEqual(banner.className, '', 'Hiding is done by removing the class, not by an inline style');
  assert.strictEqual(banner.style.display, '');
  assert.strictEqual(banner.textContent, '');

  const html = readApp('LaunchPage.html');
  assert(!/gb\.style\.display\s*=\s*'none'/.test(html), 'No code may hide #globalBanner with an inline style');
  assert(!/getElementById\('globalBanner'\)[\s\S]{0,80}\.className\s*=/.test(html.replace(fnSrc, '')),
    'Every banner write must go through setGlobalBanner');
  assert(html.includes("setGlobalBanner('alert', typeof uwPlainError === 'function' ? uwPlainError(e, 'load MyAnthGrad')"));
  assert(html.includes("setGlobalBanner('alert', 'Could not update workflow status: ' + e.message)"));
});

// ---------------------------------------------------------------------------
// AP3: Save Draft never demotes a submitted application
// ---------------------------------------------------------------------------
function makeApplicationSaveContext(existingRows) {
  const headers = cfg.SHEET_SCHEMAS_.Applications;
  const rows = existingRows.map((r, i) => Object.assign({ _rowNumber: i + 2 }, r));
  const sentEmails = [];
  const audits = [];
  const ctx = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertUwUser_: () => 'stu1@uw.edu',
    isAdminEmail_: () => false,
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2027-28', SAFE_MODE_EMAIL_ONLY: 'FALSE' }),
    getAppUrl_: () => 'https://script.google.com/a/macros/uw.edu/s/TEST/exec',
    getActiveCycleRow_: () => ({ Cycle_ID: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28', App_Due_Date: '2027-04-15' }),
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.CYCLES) {
        return [{ Cycle_ID: '2027-28', Status: 'ACTIVE', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28' }];
      }
      if (tab === cfg.CONFIG.TABS.APPLICATIONS) return rows.map(r => Object.assign({}, r));
      return [];
    },
    getTab_: () => ({
      getLastColumn: () => headers.length,
      getLastRow: () => 1,
      getRange: (rowNumber) => ({
        getValues: () => [headers],
        setValues: (values) => {
          const target = rows.find(r => r._rowNumber === rowNumber);
          if (target) headers.forEach((h, i) => { target[h] = values[0][i]; });
        },
        clearContent: () => {}
      })
    }),
    appendTabObject_: (tab, obj) => {
      if (tab === cfg.CONFIG.TABS.APPLICATIONS) rows.push(Object.assign({ _rowNumber: rows.length + 2 }, obj));
    },
    logAudit_: (action, entity, id, oldValue, newValue) => { audits.push({ action, oldValue, newValue }); },
    SpreadsheetApp: { flush: () => {} },
    Utilities: { formatDate: () => '20270401-120000' },
    sendFormattedTaEmail_: (params) => { sentEmails.push(params); return { redirected: false }; },
    buildStudentApplicationConfirmationEmail_: undefined
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('EmailRenderer.gs'), ctx);
  vm.runInContext(readApp('StudentAppService.gs'), ctx);
  return { ctx, rows, sentEmails, audits };
}

test('AP3: saving changes to a SUBMITTED application keeps it SUBMITTED with its original submitted date', () => {
  const submittedAt = '2027-03-10T18:00:00.000Z';
  const harness = makeApplicationSaveContext([{
    Application_ID: 'APP-2027-28-stu1-123', Cycle_ID: '2027-28', Status: 'SUBMITTED', Submitted_At: submittedAt,
    Student_Email: 'stu1@uw.edu', First_Name: 'Alex', Last_Name: 'Ng', Program: 'Archaeology PhD'
  }]);

  const res = harness.ctx.saveStudentApplication({
    submitFinal: false, firstName: 'Alex', lastName: 'Ng', program: 'Archaeology PhD',
    additionalDetails: 'Edited after submitting', availAU: true, selectedCriteriaIds: []
  });

  assert.strictEqual(res.status, 'SUBMITTED', 'A draft save must never demote a submitted application');
  assert.strictEqual(res.submittedAt, submittedAt, 'The original submitted date must be kept');
  assert.strictEqual(harness.rows[0].Status, 'SUBMITTED', 'The sheet row must stay SUBMITTED');
  assert.strictEqual(harness.rows[0].Submitted_At, submittedAt);
  assert.strictEqual(harness.rows[0].Additional_Details, 'Edited after submitting', 'The edit itself must be saved');
  assert.strictEqual(harness.sentEmails.length, 0, 'Saving changes must not send another confirmation email');
  assert.strictEqual(harness.audits[0].action, 'APPLICATION_UPDATED_AFTER_SUBMIT');
});

test('AP3: an incomplete "save changes" on a SUBMITTED application is refused, so the ranking pool never holds an incomplete one', () => {
  const harness = makeApplicationSaveContext([{
    Application_ID: 'APP-2027-28-stu1-123', Cycle_ID: '2027-28', Status: 'SUBMITTED', Submitted_At: '2027-03-10T18:00:00.000Z',
    Student_Email: 'stu1@uw.edu', First_Name: 'Alex', Last_Name: 'Ng', Program: 'Archaeology PhD'
  }]);
  assert.throws(
    () => harness.ctx.saveStudentApplication({ submitFinal: false, firstName: 'Alex', lastName: 'Ng', program: '' }),
    /graduate program/i
  );
  assert.strictEqual(harness.rows[0].Status, 'SUBMITTED');
  assert.strictEqual(harness.rows[0].Program, 'Archaeology PhD', 'A refused save must not change the row');
});

test('AP3: a draft save on a DRAFT stays a DRAFT, and a first-time draft may be incomplete', () => {
  const harness = makeApplicationSaveContext([]);
  const first = harness.ctx.saveStudentApplication({ submitFinal: false, firstName: 'Alex', lastName: '', program: '' });
  assert.strictEqual(first.status, 'DRAFT');
  assert.strictEqual(first.submittedAt, '');
  const second = harness.ctx.saveStudentApplication({ submitFinal: false, firstName: 'Alex', lastName: 'Ng', program: '' });
  assert.strictEqual(second.status, 'DRAFT');
  assert.strictEqual(harness.audits[1].action, 'APPLICATION_DRAFT_SAVED');
});

test('AP3: the application page relabels the draft button and shows "Submitted on [date]"', () => {
  const script = pageScript('StudentApplyPage.html');
  const html = readApp('StudentApplyPage.html');
  assert.strictEqual((html.match(/class="btn secondary save-draft-btn"/g) || []).length, 4, 'All four draft buttons carry the relabel class');

  const buttons = [{ textContent: 'Save Draft', setAttribute: () => {} }, { textContent: 'Save Draft', setAttribute: () => {} }];
  const ctx = {
    APP: { existingApp: { Status: 'SUBMITTED', Submitted_At: '2027-03-10T18:00:00.000Z' } },
    document: { querySelectorAll: () => buttons }
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFunction(script, '    function isSubmittedApplication() {'),
    extractFunction(script, '    function submittedOnLabel() {'),
    extractFunction(script, '    function refreshSaveLabels() {'),
    extractFunction(script, '    function formatIsoDateLabel(raw) {')
  ].join('\n'), ctx);

  ctx.refreshSaveLabels();
  assert.strictEqual(buttons[0].textContent, 'Save changes');
  assert.strictEqual(buttons[1].textContent, 'Save changes');
  assert.strictEqual(ctx.submittedOnLabel(), 'Submitted on Mar 10, 2027');

  // 05:30 UTC on 11 March is still the evening of 10 March in Seattle.
  ctx.APP.existingApp.Submitted_At = '2027-03-11T05:30:00.000Z';
  assert.strictEqual(ctx.submittedOnLabel(), 'Submitted on Mar 10, 2027', 'The date is the Seattle calendar day');

  ctx.APP.existingApp.Status = 'DRAFT';
  ctx.refreshSaveLabels();
  assert.strictEqual(buttons[0].textContent, 'Save Draft');
});

// ---------------------------------------------------------------------------
// AP4: Policy 3.7 resolve
// ---------------------------------------------------------------------------
test('AP4: resolvePolicy37Action refuses to record a resolution without a note', () => {
  const tables = {};
  const ctx = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    getSettings_: () => Object.assign({}, cfg.CONFIG, { GPC_NAME: 'Coordinator Person', GPC_EMAIL: 'coordinator@uw.edu' }),
    isSafeModeActive_: () => true,
    assertAdmin_: () => 'coordinator@uw.edu',
    getActiveUserEmail_: () => 'coordinator@uw.edu',
    isGpaOrGpcEmail_: () => true,
    getTab_: () => ({ getRange: () => ({ setNumberFormat: () => {} }) }),
    appendTabObject_: (name, obj) => { (tables[name] = tables[name] || []).push(obj); return tables[name].length + 1; },
    readTabObjects_: (name) => tables[name] || [],
    SpreadsheetApp: { flush: () => {} },
    logAudit_: () => {}
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('EmailRenderer.gs'), ctx);
  vm.runInContext(readApp('StudentProgressService.gs'), ctx);

  assert.throws(
    () => ctx.resolvePolicy37Action({ studentEmail: 'stu@uw.edu', studentName: 'Jordan Lee', resolutionNote: '   ', sendEmail: false }),
    /resolution note is required/i
  );
  const actionsTab = cfg.CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS;
  assert.strictEqual((tables[actionsTab] || []).length, 0, 'Nothing may be recorded without a note');

  ctx.resolvePolicy37Action({ studentEmail: 'stu@uw.edu', studentName: 'Jordan Lee', resolutionNote: 'Coursework completed.', sendEmail: false });
  assert.strictEqual(tables[actionsTab].length, 1);
  assert.strictEqual(tables[actionsTab][0].Resolution_Note, 'Coursework completed.');
});

/** Runs the page's resolveActivePolicy37 with scripted dialog answers; returns what was sent to the server. */
async function runResolveFlow(promptAnswer, confirmAnswers) {
  const script = pageScript('StudentProfilePage.html');
  const fnSrc = extractFunction(script, '    async function resolveActivePolicy37(btn) {');
  const serverCalls = [];
  const toasts = [];
  const confirmTitles = [];
  const answers = confirmAnswers.slice();
  const runner = {
    withSuccessHandler: () => runner,
    withFailureHandler: () => runner,
    resolvePolicy37Action: (payload) => { serverCalls.push(payload); }
  };
  const ctx = {
    CURRENT_PROFILE: { studentEmail: 'stu@uw.edu', studentName: 'Jordan Lee' },
    TARGET_EMAIL: 'stu@uw.edu',
    uwPrompt: async () => promptAnswer,
    uwConfirm: async (opts) => { confirmTitles.push(opts.title); return answers.shift(); },
    spToast: (msg) => { toasts.push(msg); },
    setBtnBusy: () => {},
    loadProfile: () => {},
    google: { script: { run: runner } }
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);
  await ctx.resolveActivePolicy37({});
  return { serverCalls, toasts, confirmTitles };
}

testAsync('AP4: Cancel or Escape at any step of "Mark Resolved" records nothing', async () => {
  // Escape on the note prompt.
  let out = await runResolveFlow(null, []);
  assert.strictEqual(out.serverCalls.length, 0);

  // An empty note is refused.
  out = await runResolveFlow('   ', []);
  assert.strictEqual(out.serverCalls.length, 0);
  assert(out.toasts.some(t => /note is required/i.test(t)));

  // Escape on "email the student?" then Escape on the final confirmation: this used to record "Record Only".
  out = await runResolveFlow('Conditions met.', [false, false]);
  assert.strictEqual(out.serverCalls.length, 0, 'Two Escapes must not resolve the action');
  assert(out.toasts.some(t => /Nothing was recorded/i.test(t)));

  // "Yes, email" then Cancel on the final confirmation.
  out = await runResolveFlow('Conditions met.', [true, false]);
  assert.strictEqual(out.serverCalls.length, 0);
});

testAsync('AP4: "Mark Resolved" records only after an explicit final confirmation, with or without email', async () => {
  let out = await runResolveFlow('Conditions met.', [false, true]);
  assert.strictEqual(out.serverCalls.length, 1);
  assert.strictEqual(out.serverCalls[0].sendEmail, false);
  assert.strictEqual(out.serverCalls[0].resolutionNote, 'Conditions met.');
  assert(/without email/i.test(out.confirmTitles[1]));

  out = await runResolveFlow('Conditions met.', [true, true]);
  assert.strictEqual(out.serverCalls.length, 1);
  assert.strictEqual(out.serverCalls[0].sendEmail, true);
  assert.strictEqual(out.serverCalls[0].confirmedHighConsequence, true);
});

test('AP4: a new Policy 3.7 action has no pre-selected stage and cannot be previewed or recorded without one', () => {
  const html = readApp('StudentProfilePage.html');
  assert(html.includes('<option value="" selected disabled>Choose a stage…</option>'));
  assert(!html.includes('<option value="ALERT" selected>'), 'Academic Alert must not be the default stage');

  const script = pageScript('StudentProfilePage.html');
  const toasts = [];
  const ctx = {
    spToast: (msg) => { toasts.push(msg); },
    document: { getElementById: () => ({ value: '', focus: () => {} }) },
    CURRENT_PROFILE: { studentEmail: 'stu@uw.edu', studentName: 'Jordan Lee' },
    TARGET_EMAIL: 'stu@uw.edu'
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFunction(script, '    function hasChosenPolicy37Stage(payload) {'),
    extractFunction(script, '    function collectPolicy37FormPayload() {')
  ].join('\n'), ctx);
  const payload = ctx.collectPolicy37FormPayload();
  assert.strictEqual(payload.stage, '', 'An unchosen stage must not fall back to ALERT');
  assert.strictEqual(ctx.hasChosenPolicy37Stage(payload), false);
  assert(toasts.some(t => /Choose a Policy 3\.7 stage/i.test(t)));
  assert.strictEqual(ctx.hasChosenPolicy37Stage({ stage: 'NOTIFICATION' }), true);
});

// ---------------------------------------------------------------------------
// AP5: Workbench edits and sends
// ---------------------------------------------------------------------------
test('AP5: Workbench remembers edits for rows that are not on screen and blocks sends until they are saved', () => {
  const script = pageScript('WorkbenchPage.html');
  const toasts = [];
  const ctx = {
    DIRTY_IDS: new Set(),
    DIRTY_EDITS: {},
    WB: { assignments: [{
      Assignment_ID: 'ASG-1', TA_Name: 'Alice TA', TA_Email: 'alice@uw.edu', Course_Code: 'ANTH 101', Quarter: 'AUT26',
      Instructor_Name: '', Instructor_Email: '', Assignment_Status: 'PROPOSED', GPC_Notes: ''
    }] },
    CSS: { escape: (s) => s },
    document: { querySelector: () => null },
    uwToast: (msg, opts) => { toasts.push({ msg, opts }); },
    updateBatchButtons: () => {},
    saveAllEditedRows: () => {},
    readEditPayloadFromRow: (id, tr) => Object.assign({ assignmentId: id }, tr.values)
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractConstObject(script, '    const EDIT_FIELD_COLUMNS = {'),
    extractFunction(script, '    function sameCellText(x, y) {'),
    extractFunction(script, '    function changedFieldsOfEdit(fullEdit, savedRow) {'),
    extractFunction(script, '    function forgetRowEdit(id) {'),
    extractFunction(script, '    function forgetAllRowEdits() {'),
    extractFunction(script, '    function editPayloadForRow(id, tr) {'),
    extractFunction(script, '    function findAssignmentById(id) {'),
    extractFunction(script, '    function describeAssignment(id) {'),
    extractFunction(script, '    function blockSendForUnsavedEdits(ids) {'),
    extractFunction(script, '    function blockActionForAnyUnsavedEdits(actionLabel) {'),
    extractFunction(script, '    function dropEditsForMissingRows() {'),
    extractFunction(script, '    function markRowDirty(id, tr, el) {')
  ].join('\n'), ctx);

  // The screen holds all six fields of the row. Only the TA email and the notes were changed.
  const onScreenRow = {
    values: {
      instructorName: '', instructorEmail: '', taName: 'Alice TA', taEmail: 'new-ta@uw.edu',
      assignmentStatus: 'PROPOSED', gpcNotes: 'Swapped TA'
    },
    classList: { add: () => {} }
  };
  ctx.markRowDirty('ASG-1', onScreenRow, null);

  // The row is then filtered out of view: there is no <tr> to read from.
  const remembered = ctx.editPayloadForRow('ASG-1', null);
  assert.strictEqual(remembered.taEmail, 'new-ta@uw.edu', 'The edit must survive the row leaving the screen');
  assert.strictEqual(remembered.gpcNotes, 'Swapped TA');
  assert.deepStrictEqual(Object.keys(remembered).sort(), ['assignmentId', 'gpcNotes', 'taEmail'],
    'Only changed fields are remembered, so a later save cannot write back a stale instructor or status');

  assert.strictEqual(ctx.blockSendForUnsavedEdits(['ASG-1']), true, 'A send must wait while the row has unsaved edits');
  assert(/Nothing was sent/.test(toasts[0].msg));
  assert(toasts[0].msg.includes('Alice TA') && toasts[0].msg.includes('ANTH 101'), 'The message names the TA and the course');
  assert.strictEqual(ctx.blockSendForUnsavedEdits(['ASG-OTHER']), false);

  // Whole-quarter actions wait for every unsaved row, whichever row it is.
  assert.strictEqual(ctx.blockActionForAnyUnsavedEdits('the push to TA Evaluations'), true);
  assert(/Nothing was done/.test(toasts[1].msg) && toasts[1].msg.includes('the push to TA Evaluations'));
  assert.strictEqual(toasts[1].opts.actions[0].label, 'Save all edited rows');

  ctx.forgetRowEdit('ASG-1');
  assert.strictEqual(ctx.blockSendForUnsavedEdits(['ASG-1']), false, 'After a save the send may go ahead');
  assert.strictEqual(ctx.blockActionForAnyUnsavedEdits('the annual offer'), false);
  assert.strictEqual(ctx.editPayloadForRow('ASG-1', null), null);

  assert.strictEqual(ctx.describeAssignment('ASG-1'), 'Alice TA for ANTH 101, AUT26');

  // A reload that brings back no rows at all looks like a loading problem: edits are kept.
  ctx.markRowDirty('ASG-1', onScreenRow, null);
  const savedWorkbench = ctx.WB;
  ctx.WB = { assignments: [] };
  ctx.dropEditsForMissingRows();
  assert.strictEqual(ctx.DIRTY_IDS.has('ASG-1'), true, 'An empty reload must not discard unsaved edits');

  // A reload that still has the row keeps the edit, even if the sheet holds the id as a number.
  ctx.WB = savedWorkbench;
  ctx.dropEditsForMissingRows();
  assert.strictEqual(ctx.DIRTY_IDS.has('ASG-1'), true);
  ctx.DIRTY_IDS.add('1042');
  ctx.DIRTY_EDITS['1042'] = { assignmentId: '1042', gpcNotes: 'numeric id' };
  ctx.WB = { assignments: [savedWorkbench.assignments[0], { Assignment_ID: 1042 }] };
  ctx.dropEditsForMissingRows();
  assert.strictEqual(ctx.DIRTY_IDS.has('1042'), true, 'Ids are compared as text');

  // An edited row that has since been deleted cannot be saved: it is dropped, and the person is told.
  ctx.WB = { assignments: [{ Assignment_ID: 'ASG-OTHER' }] };
  const toastsBefore = toasts.length;
  ctx.dropEditsForMissingRows();
  assert.strictEqual(ctx.DIRTY_IDS.size, 0, 'A row that no longer exists must not stay stuck as unsaved');
  assert.strictEqual(toasts.length, toastsBefore + 1);
  assert(/no longer exist/.test(toasts[toasts.length - 1].msg));
});

/** The real assignment save functions over a fake Assignments sheet. */
function makeAssignmentSaveContext() {
  const headers = cfg.SHEET_SCHEMAS_.Assignments;
  const startingRow = {
    Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101',
    TA_Name: 'Alice TA', TA_Email: 'alice@uw.edu', Instructor_Name: 'Prof Auto-Filled', Instructor_Email: 'prof@uw.edu',
    Assignment_Status: 'OFFER_SENT', GPC_Notes: 'Old note', Offer_Token: 'offer-token-1', Job_Desc_Token: 'jd-token-1',
    Job_Desc_Status: 'INSTRUCTOR_SUBMITTED', Timesheet_URL: 'https://example.invalid/timesheet', Assignment_Source: 'Ranking'
  };
  const sheetRow = Object.assign({ _rowNumber: 2 }, startingRow);
  const overrideWrites = [];
  const ctx = {
    console: console,
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'coordinator@uw.edu',
    getActiveUserEmail_: () => 'coordinator@uw.edu',
    isGpaOrGpcEmail_: () => true,
    getSettings_: () => Object.assign({}, ROLE_SETTINGS),
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return [Object.assign({}, sheetRow)];
      return [];
    },
    getTab_: () => ({
      getLastColumn: () => headers.length,
      getLastRow: () => 2,
      getRange: (rowNumber, columnNumber) => ({
        getValues: () => [headers],
        setValue: (value) => { if (rowNumber === 2) sheetRow[headers[columnNumber - 1]] = value; },
        setValues: (values) => { if (rowNumber === 2) headers.forEach((h, i) => { sheetRow[h] = values[0][i]; }); }
      })
    }),
    logAudit_: () => {},
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: { flush: () => {} }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('StudentAppService.gs'), ctx);
  ctx.writeManualStatusOverridesMap_ = (map) => { overrideWrites.push(map); };
  return { ctx, sheetRow, startingRow, overrideWrites };
}

function assertOnlyNotesChanged(harness, expectedNote) {
  const untouchedColumns = ['TA_Name', 'TA_Email', 'Instructor_Name', 'Instructor_Email', 'Assignment_Status',
    'Offer_Token', 'Job_Desc_Token', 'Job_Desc_Status', 'Timesheet_URL', 'Assignment_Source', 'Course_Code', 'Quarter'];
  untouchedColumns.forEach(column => {
    assert.strictEqual(harness.sheetRow[column], harness.startingRow[column], column + ' must be left exactly as it was');
  });
  assert.strictEqual(harness.sheetRow.GPC_Notes, expectedNote);
  assert.strictEqual(harness.overrideWrites.length, 0, 'A notes-only save must not pin or change a manual status override');
}

test('AP5: the server saves a notes-only edit without touching the TA, instructor, status or links (single row and batch)', () => {
  const single = makeAssignmentSaveContext();
  const singleResult = single.ctx.updateAssignmentManualEdit({ assignmentId: 'ASG-1', gpcNotes: 'New note' });
  assert.strictEqual(singleResult.success, true);
  assert.strictEqual(singleResult.taChangedResetArtifacts, false);
  assert.strictEqual(singleResult.manualStatusPinned, false);
  assertOnlyNotesChanged(single, 'New note');

  const batch = makeAssignmentSaveContext();
  const batchResult = batch.ctx.updateAssignmentsBatch([
    { assignmentId: 'ASG-1', gpcNotes: 'Batch note' },
    { assignmentId: 'ASG-GONE', gpcNotes: 'This row was deleted' }
  ]);
  assert.strictEqual(batchResult.updated, 1);
  assert.strictEqual(batchResult.failed, 1);
  const perRow = batchResult.results.map(r => r.assignmentId + ':' + r.ok).join(', ');
  assert.strictEqual(perRow, 'ASG-1:true, ASG-GONE:false');
  assertOnlyNotesChanged(batch, 'Batch note');
});

test('AP5: "Save all edited rows" keeps the edit of any row the server could not save, and says which', () => {
  const script = pageScript('WorkbenchPage.html');
  const toasts = [];
  const elements = {};
  let sentEdits = null;
  let successHandler = null;
  let reloads = 0;
  const serverCall = {
    withSuccessHandler: (fn) => { successHandler = fn; return serverCall; },
    withFailureHandler: () => serverCall,
    updateAssignmentsBatch: (edits) => { sentEdits = edits; }
  };
  const ctx = {
    DIRTY_IDS: new Set(['ASG-1', 'ASG-GONE']),
    DIRTY_EDITS: {
      'ASG-1': { assignmentId: 'ASG-1', gpcNotes: 'Saved fine' },
      'ASG-GONE': { assignmentId: 'ASG-GONE', gpcNotes: 'Row was deleted by someone else' }
    },
    WB: { assignments: [{ Assignment_ID: 'ASG-1', TA_Name: 'Alice TA', Course_Code: 'ANTH 101', Quarter: 'AUT26' }] },
    CSS: { escape: (s) => s },
    document: {
      querySelector: () => null,
      getElementById: (id) => { elements[id] = elements[id] || { textContent: '' }; return elements[id]; }
    },
    google: { script: { run: serverCall } },
    uwToast: (msg, opts) => { toasts.push({ msg, opts }); },
    setBtnBusy: () => {},
    updateBatchButtons: () => {},
    load: () => { reloads++; }
  };
  vm.createContext(ctx);
  vm.runInContext([
    // Wave AS Part 2: saveAllEditedRows words its counts through the page's plural().
    extractFunction(script, '    function plural(count, one, many) {'),
    extractFunction(script, '    function forgetRowEdit(id) {'),
    extractFunction(script, '    function editPayloadForRow(id, tr) {'),
    extractFunction(script, '    function findAssignmentById(id) {'),
    extractFunction(script, '    function describeAssignment(id) {'),
    extractFunction(script, '    function saveAllEditedRows() {')
  ].join('\n'), ctx);

  ctx.saveAllEditedRows();
  assert.strictEqual(sentEdits.length, 2, 'Rows that are filtered out of view are sent too');

  successHandler({
    success: true, updated: 1, failed: 1,
    results: [
      { assignmentId: 'ASG-1', ok: true },
      { assignmentId: 'ASG-GONE', ok: false, error: 'Assignment not found: ASG-GONE' }
    ]
  });

  assert.strictEqual(ctx.DIRTY_IDS.has('ASG-1'), false, 'A saved row is no longer unsaved');
  assert.strictEqual(ctx.DIRTY_IDS.has('ASG-GONE'), true, 'A row the server could not save keeps its edit');
  assert.strictEqual(ctx.DIRTY_EDITS['ASG-GONE'].gpcNotes, 'Row was deleted by someone else');
  assert.strictEqual(toasts[0].opts.type, 'bad');
  // Wave AS Part 2: "1 row(s) were NOT saved" is now "1 row was not saved" (plural(), no capitals).
  assert(/Saved 1 row\. /.test(toasts[0].msg) && /1 row was not saved: /.test(toasts[0].msg), toasts[0].msg);
  assert(toasts[0].msg.includes('Assignment not found'), 'The reason from the server is shown');
  assert.strictEqual(reloads, 1);
});

test('AP5: Workbench redraws put unsaved edits back, and every send path checks for unsaved edits', () => {
  const html = readApp('WorkbenchPage.html');
  assert(html.includes('const edit = DIRTY_EDITS[a.Assignment_ID] || null;'), 'renderTable must read remembered edits');
  assert(html.includes("esc(shownTaEmail)") && html.includes("esc(shownNotes)"), 'renderTable must draw the edited values');
  const sendEmailSrc = extractFunction(pageScript('WorkbenchPage.html'), '    async function sendEmail(id, isChange, btn) {');
  assert(sendEmailSrc.includes('if (blockSendForUnsavedEdits([id])) return;'));
  assert(sendEmailSrc.includes('describeAssignment(id)'), 'The send confirmation names the TA and course');
  const batchOpenSrc = extractFunction(pageScript('WorkbenchPage.html'), '    function openBatchEmailModal() {');
  assert(batchOpenSrc.includes('blockSendForUnsavedEdits(Array.from(SELECTED_ASG_IDS))'));
  const batchSendSrc = extractFunction(pageScript('WorkbenchPage.html'), '    function confirmBatchEmailSend() {');
  assert(batchSendSrc.includes('blockSendForUnsavedEdits('));

  // The other sends and pushes that are built from saved rows wait for a save too.
  const script = pageScript('WorkbenchPage.html');
  const checkInInviteSrc = extractFunction(script, '    async function sendMidQuarterInvitesFromWb(btn) {');
  assert(checkInInviteSrc.includes('if (blockSendForUnsavedEdits(assignmentIds)) return;'));
  const annualOfferSrc = extractFunction(script, '    function confirmSendAnnualOffers() {');
  assert(annualOfferSrc.includes("if (blockActionForAnyUnsavedEdits('the annual offer')) return;"));
  const evalPushSrc = extractFunction(script, '    function runEvalModalPush(btn) {');
  assert(evalPushSrc.includes("if (blockActionForAnyUnsavedEdits('the push to TA Evaluations')) return;"));
  // Launching evaluations works from the evaluation rows, not assignment rows, so it is not held back.
  const evalLaunchSrc = extractFunction(script, '    async function runEvalModalLaunch(btn) {');
  assert(!evalLaunchSrc.includes('UnsavedEdits('));
  [checkInInviteSrc, annualOfferSrc, evalPushSrc].forEach(src => {
    const guardAt = src.indexOf('UnsavedEdits(');
    const serverCallAt = src.indexOf('google.script.run');
    assert(guardAt !== -1 && guardAt < serverCallAt, 'The unsaved-edit check must come before the server call');
  });

  // A reload drops edits whose row is gone, and a single-row save sends only the changed fields.
  const applySrc = extractFunction(script, '    function applyWorkbenchData(d) {');
  assert(applySrc.includes('dropEditsForMissingRows();'));
  const saveRowSrc = extractFunction(script, '    function saveRow(id, tr, btn) {');
  assert(saveRowSrc.includes('const edit = editPayloadForRow(id, tr);'));
  assert(html.includes("const shownValue = (field) => (edit && edit[field] !== undefined) ? edit[field] : a[EDIT_FIELD_COLUMNS[field]];"));
});

// ---------------------------------------------------------------------------
// AP6: Launch fields survive a refresh
// ---------------------------------------------------------------------------
test('AP6: Launch keeps unsaved dates, identity fields, drafts and pickers across a refresh; a save or year switch forgets them', () => {
  const script = pageScript('LaunchPage.html');
  const start = script.indexOf('    const KEPT_FIELD_GROUPS = {');
  const end = script.indexOf('    const EXPANDED_TASKS = {};');
  assert(start !== -1 && end > start, 'Kept-field block not found');

  const elements = {};
  function makeElement(id, tagName, value, options) {
    const el = {
      id: id, tagName: tagName, value: value, options: options || [],
      dispatched: 0,
      dispatchEvent: () => { el.dispatched++; },
      insertAdjacentElement: (where, note) => { el.noteAfter = note; }
    };
    elements[id] = el;
    return el;
  }
  const listeners = {};
  const messages = {};
  const ctx = {
    document: {
      addEventListener: (type, fn) => { listeners[type] = fn; },
      getElementById: (id) => elements[id] || null,
      createElement: () => ({ style: {}, children: [], appendChild(child) { this.children.push(child); }, remove() { this.removed = true; } }),
      createTextNode: (text) => ({ text: text })
    },
    Event: function () {},
    setMsg: (id, text, cls) => { messages[id] = { text, cls }; },
    updateSenderPreview: () => { ctx.senderPreviewUpdated = true; }
  };
  vm.createContext(ctx);
  vm.runInContext('let isDatesDirty = false;\n' + script.slice(start, end) + '\nfunction datesDirty() { return isDatesDirty; }', ctx);

  const appDue = makeElement('dtAppDue', 'INPUT', '2027-04-15');
  const gpcName = makeElement('gpcName', 'INPUT', 'Coordinator Person');
  const draft = makeElement('callForAppsDraft', 'TEXTAREA', 'Generated call text');
  const picker = makeElement('evalPushQuarter', 'SELECT', 'AUT26', [{ value: 'AUT26' }, { value: 'WIN27' }]);

  ctx.dropKeptFieldEditsIfCycleChanged('2026-27');

  // The person edits four fields without saving.
  appDue.value = '2027-04-30'; listeners.change({ target: appDue });
  gpcName.value = 'New Coordinator'; listeners.input({ target: gpcName });
  draft.value = 'My edited call text'; listeners.input({ target: draft });
  picker.value = 'WIN27'; listeners.change({ target: picker });

  // A refresh redraws every field from the server.
  ctx.dropKeptFieldEditsIfCycleChanged('2026-27');
  appDue.value = '2027-04-15';
  gpcName.value = 'Coordinator Person';
  const redrawnDraft = makeElement('callForAppsDraft', 'TEXTAREA', 'Generated call text v2');
  const redrawnPicker = makeElement('evalPushQuarter', 'SELECT', 'AUT26', [{ value: 'AUT26' }, { value: 'WIN27' }]);
  ctx.restoreKeptStaticFieldEdits();
  ctx.restoreKeptPanelFieldEdits();

  assert.strictEqual(appDue.value, '2027-04-30', 'An unsaved date must survive the refresh');
  assert.strictEqual(ctx.datesDirty(), true);
  assert(/Unsaved date changes kept/.test(messages.datesMsg.text));
  assert.strictEqual(gpcName.value, 'New Coordinator', 'An unsaved identity edit must survive the refresh');
  assert.strictEqual(ctx.senderPreviewUpdated, true);
  assert.strictEqual(redrawnDraft.value, 'My edited call text', 'An edited email draft must survive the refresh');
  assert(redrawnDraft.noteAfter, 'An edited draft says it is the edited version and offers the generated text');
  assert.strictEqual(redrawnPicker.value, 'WIN27', 'The chosen quarter must survive the refresh');
  assert.strictEqual(redrawnPicker.dispatched, 1, 'The picker handler runs so dependent labels update');

  // "Use the freshly generated text instead" puts the generated draft back.
  redrawnDraft.noteAfter.children[1].onclick({ preventDefault: () => {} });
  assert.strictEqual(redrawnDraft.value, 'Generated call text v2');

  // After a successful save the dates are forgotten, so the saved values show.
  ctx.forgetFieldEdits(['dtAppDue']);
  appDue.value = '2027-05-01';
  ctx.restoreKeptStaticFieldEdits();
  assert.strictEqual(appDue.value, '2027-05-01', 'After a save, the saved date from the server shows, not the old edit');

  // Switching academic year drops every remaining edit.
  ctx.dropKeptFieldEditsIfCycleChanged('2027-28');
  gpcName.value = 'Coordinator Person';
  ctx.restoreKeptStaticFieldEdits();
  assert.strictEqual(gpcName.value, 'Coordinator Person', 'Edits do not follow the person to another academic year');
});

test('AP6: the dashboard render and the save handlers are wired to the kept-field helpers', () => {
  const html = readApp('LaunchPage.html');
  assert(html.includes('dropKeptFieldEditsIfCycleChanged(ACTIVE_CYCLE_ID);'));
  assert(/isDatesDirty = false;\s*\n\s*restoreKeptStaticFieldEdits\(\);/.test(html), 'Static fields are restored right after the refresh overwrites them');
  assert(/tbody\.innerHTML = html;\s*\n\s*restoreKeptPanelFieldEdits\(\);/.test(html), 'Panel fields are restored after every table redraw');
  assert.strictEqual((html.match(/forgetFieldEdits\(KEPT_FIELD_GROUPS\.dates\);/g) || []).length, 2, 'Save and reset both forget date edits');
  assert(html.includes('forgetFieldEdits(KEPT_FIELD_GROUPS.identity);'));
});

// ---------------------------------------------------------------------------
// AP7: Graduate Review content in profiles
// ---------------------------------------------------------------------------
const GRAD_TABLES = {
  gradStudents: [
    { Email: 'stu@uw.edu', Name: 'Jordan Lee', Advisor_Emails: 'prof1@uw.edu; prof2@uw.edu', Chair_Email: 'prof1@uw.edu' },
    { Email: 'advisee@uw.edu', Name: 'Sam Advisee', Advisor_Emails: 'prof1@uw.edu,  Coordinator@UW.edu', Chair_Email: 'prof1@uw.edu' },
    { Email: 'chaired@uw.edu', Name: 'Kai Chaired', Advisor_Emails: 'prof1@uw.edu', Chair_Email: ' COORDINATOR@uw.edu ' },
    { Email: 'viareview@uw.edu', Name: 'Ria Review', Advisor_Emails: 'prof1@uw.edu', Chair_Email: 'prof1@uw.edu' }
  ],
  gradReviews: [
    { Review_ID: 'R1', Cycle: '2026-27', Type: 'ANNUAL', Student_Email: 'stu@uw.edu', Advisor_Emails: 'prof1@uw.edu', Chair_Email: 'prof1@uw.edu', Status: 'COMPLETED', Program_Payload: '{"finalRating":"Satisfactory"}' },
    { Review_ID: 'R2', Cycle: '2025-26', Type: 'ANNUAL', Student_Email: 'viareview@uw.edu', Advisor_Emails: 'coordinator@uw.edu', Chair_Email: 'prof1@uw.edu', Status: 'COMPLETED' }
  ],
  gradCourseFeedback: [
    { Student_Email: 'stu@uw.edu', Quarter: 'AUT26', Course: 'ANTH 501', Strength: 'Unreleased instructor comment', Status: 'DRAFT' }
  ],
  gradFeedbackRecords: []
};

function makeProfileContext(viewerEmail) {
  const ctx = makeServerContext({
    settings: ROLE_SETTINGS,
    viewer: () => viewerEmail,
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) {
        return [{
          CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202',
          TA_Email: 'stu@uw.edu', Status: 'REVIEWED', Submitted_At: '2026-11-05T10:00:00Z',
          Going_Well: 'Sections are going well.', Could_Be_Improved: 'Grading load is heavy.', GPC_Notes: 'Follow up with instructor.'
        }];
      }
      return [];
    },
    SpreadsheetApp: {
      flush: () => {},
      openById: () => ({
        getSheetByName: (name) => {
          const keyByTab = { Students: 'gradStudents', Reviews: 'gradReviews', Course_Feedback: 'gradCourseFeedback', Feedback_Records: 'gradFeedbackRecords' };
          const rows = GRAD_TABLES[keyByTab[name]] || [];
          if (!rows.length) return null;
          const headers = Object.keys(rows[0]);
          const grid = [headers].concat(rows.map(r => headers.map(h => (r[h] !== undefined ? r[h] : ''))));
          return { getLastRow: () => grid.length, getDataRange: () => ({ getValues: () => grid.map(row => row.slice()) }) };
        }
      })
    }
  });
  vm.runInContext(readApp('EvaluationBridge.gs'), ctx);
  return ctx;
}

test('AP7: resolveGradReviewProfileAccess_ allows only an unrecused coordinator and fails closed', () => {
  const ctx = makeProfileContext('coordinator@uw.edu');
  const access = (viewer, student, tables) =>
    JSON.parse(JSON.stringify(ctx.resolveGradReviewProfileAccess_(viewer, ROLE_SETTINGS, student, tables || GRAD_TABLES)));

  assert.deepStrictEqual(access('coordinator@uw.edu', 'stu@uw.edu'), { allowed: true, reason: '' });
  assert.deepStrictEqual(access('extraadmin@uw.edu', 'stu@uw.edu'), { allowed: false, reason: 'NOT_COORDINATOR' });
  assert.deepStrictEqual(access('advisor@uw.edu', 'stu@uw.edu'), { allowed: false, reason: 'NOT_COORDINATOR' },
    'The Graduate Program Advisor is not the coordinator');
  assert.deepStrictEqual(access('', 'stu@uw.edu'), { allowed: false, reason: 'NOT_COORDINATOR' });

  assert.deepStrictEqual(access('coordinator@uw.edu', 'advisee@uw.edu'), { allowed: false, reason: 'RECUSED' },
    'Advisor lists split on commas, semicolons and spaces, ignoring case');
  assert.deepStrictEqual(access('coordinator@uw.edu', 'chaired@uw.edu'), { allowed: false, reason: 'RECUSED' });
  assert.deepStrictEqual(access('coordinator@uw.edu', 'viareview@uw.edu'), { allowed: false, reason: 'RECUSED' },
    'Being named as advisor on any of the student review rows also recuses');

  assert.deepStrictEqual(access('coordinator@uw.edu', 'unknown@uw.edu'), { allowed: false, reason: 'RECUSAL_UNKNOWN' });
  assert.deepStrictEqual(
    access('coordinator@uw.edu', 'stu@uw.edu', { gradStudents: [{ Email: 'stu@uw.edu', Name: 'Jordan Lee' }], gradReviews: [] }),
    { allowed: false, reason: 'RECUSAL_UNKNOWN' },
    'If the advisor and chair columns cannot be read, nothing is shown'
  );
  assert.deepStrictEqual(access('coordinator@uw.edu', 'stu@uw.edu', { gradStudents: [], gradReviews: [] }),
    { allowed: false, reason: 'RECUSAL_UNKNOWN' });
});

test('AP7: the recusal rule parses email lists exactly like the Graduate Review app', () => {
  const sheetsSrc = fs.readFileSync(path.resolve(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'Sheets.gs'), 'utf8');
  const bridgeSrc = readApp('EvaluationBridge.gs');
  const splitBody = "split(/[,;\\s]+/).map(function";
  assert(sheetsSrc.includes('return String(s || \'\').' + splitBody), 'Graduate Review splitList_ changed: re-check the copy in EvaluationBridge.gs');
  assert(bridgeSrc.includes('return String(value || \'\').' + splitBody), 'The profile recusal rule must split email lists the same way');
});

test('AP7 + AP8: getUnifiedStudentProfile withholds review content and check-in text on the server, by role', () => {
  const coordinator = makeProfileContext('coordinator@uw.edu').getUnifiedStudentProfile('stu@uw.edu');
  assert.strictEqual(coordinator.gradReviewAccess.allowed, true);
  assert.strictEqual(coordinator.annualReviews.items.length, 1);
  assert.strictEqual(coordinator.quarterlyCourseReviews.items.length, 1);
  assert.strictEqual(coordinator.midQuarterResponsesVisible, true);
  assert.strictEqual(coordinator.midQuarterCheckIns[0].goingWell, 'Sections are going well.');

  const extraAdmin = makeProfileContext('extraadmin@uw.edu').getUnifiedStudentProfile('stu@uw.edu');
  assert.strictEqual(extraAdmin.gradReviewAccess.reason, 'NOT_COORDINATOR');
  assert.strictEqual(extraAdmin.annualReviews.items.length, 0, 'An extra admin gets no annual review rows');
  assert.strictEqual(extraAdmin.annualReviews.summaryCounts.total, 0);
  assert.strictEqual(extraAdmin.quarterlyCourseReviews.items.length, 0, 'An extra admin gets no instructor feedback');
  assert.strictEqual(extraAdmin.midQuarterResponsesVisible, false);
  assert.strictEqual(extraAdmin.midQuarterCheckIns.length, 1, 'The check-in itself is still listed');
  assert.strictEqual(extraAdmin.midQuarterCheckIns[0].status, 'REVIEWED');
  assert.strictEqual(extraAdmin.midQuarterCheckIns[0].goingWell, '');
  assert.strictEqual(extraAdmin.midQuarterCheckIns[0].couldBeImproved, '');
  assert.strictEqual(extraAdmin.midQuarterCheckIns[0].gpcNotes, '');
  const extraAdminJson = JSON.stringify(extraAdmin);
  assert(!extraAdminJson.includes('Unreleased instructor comment'), 'No review text may reach an extra admin anywhere in the payload');
  assert(!extraAdminJson.includes('Grading load is heavy'), 'No check-in text may reach an extra admin anywhere in the payload');

  const advisor = makeProfileContext('advisor@uw.edu').getUnifiedStudentProfile('stu@uw.edu');
  assert.strictEqual(advisor.gradReviewAccess.reason, 'NOT_COORDINATOR');
  assert.strictEqual(advisor.annualReviews.items.length, 0);
  assert.strictEqual(advisor.midQuarterResponsesVisible, true, 'The advisor does read check-in answers');
  assert.strictEqual(advisor.midQuarterCheckIns[0].couldBeImproved, 'Grading load is heavy.');

  const recused = makeProfileContext('coordinator@uw.edu').getUnifiedStudentProfile('advisee@uw.edu');
  assert.strictEqual(recused.gradReviewAccess.reason, 'RECUSED');
  assert.strictEqual(recused.annualReviews.items.length, 0, 'A recused coordinator gets none');
  assert.strictEqual(recused.quarterlyCourseReviews.items.length, 0);
});

test('AP7: the profile page explains an empty review card instead of drawing the tables', () => {
  const html = readApp('StudentProfilePage.html');
  assert(html.includes("const gradReviewAccess = p.gradReviewAccess || { allowed: false, reason: 'NOT_COORDINATOR' };"),
    'A payload without the access field is treated as not allowed');
  assert(html.includes('const sec5Html = !gradReviewAccess.allowed'));
  assert(!html.includes('GPC-only read-only view; confidential notes excluded'), 'The old label claimed a restriction that was not enforced');
});

// ---------------------------------------------------------------------------
// AP8 + AP9: Mid-Quarter Check-In access and staff acting for a TA
// ---------------------------------------------------------------------------
function makeCheckInContext(viewerEmail) {
  const headers = cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns;
  const checkIns = [{
    _rowNumber: 2, CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202',
    TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof One', Status: 'SUBMITTED', Token: 'tok-1',
    Submitted_At: '2026-11-05T10:00:00Z', Going_Well: 'Sections are going well.', Could_Be_Improved: 'Grading load is heavy.',
    GPC_Notes: 'Follow up with instructor.'
  }];
  const audits = [];
  const sheet = {
    getLastColumn: () => headers.length,
    getRange: (rowNumber, col) => ({
      getValues: () => [headers],
      setValue: (value) => {
        const row = checkIns.find(r => r._rowNumber === rowNumber);
        if (row) row[headers[col - 1]] = value;
      }
    })
  };
  const ctx = makeServerContext({
    settings: ROLE_SETTINGS,
    viewer: () => viewerEmail,
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) return checkIns.map(r => Object.assign({}, r));
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) {
        return [{ Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof One', Assignment_Status: 'ACTIVE' }];
      }
      return [];
    },
    getTab_: () => sheet,
    logAudit_: (action, entity, id, oldValue, newValue, details) => { audits.push({ action, details }); }
  });
  vm.runInContext(readApp('MidQuarterCheckInService.gs'), ctx);
  return { ctx, checkIns, audits };
}

test('AP8: a TA link shows the answers to the TA, the coordinator and the advisor, and withholds them from other admins', () => {
  const asTa = makeCheckInContext('ta1@uw.edu').ctx.getMidQuarterCheckInPageData('tok-1');
  assert.strictEqual(asTa.existingCheckIn.Going_Well, 'Sections are going well.');
  assert.strictEqual(asTa.viewingAsStaff, false);

  const asCoordinator = makeCheckInContext('coordinator@uw.edu').ctx.getMidQuarterCheckInPageData('tok-1');
  assert.strictEqual(asCoordinator.existingCheckIn.Could_Be_Improved, 'Grading load is heavy.');
  assert.strictEqual(asCoordinator.viewingAsStaff, true);
  assert.strictEqual(asCoordinator.canReadResponses, true);
  assert.strictEqual(asCoordinator.participantName, 'Alice TA');

  const asAdvisor = makeCheckInContext('advisor@uw.edu').ctx.getMidQuarterCheckInPageData('tok-1');
  assert.strictEqual(asAdvisor.existingCheckIn.Going_Well, 'Sections are going well.');

  const asExtraAdmin = makeCheckInContext('extraadmin@uw.edu').ctx.getMidQuarterCheckInPageData('tok-1');
  assert.strictEqual(asExtraAdmin.viewingAsStaff, true);
  assert.strictEqual(asExtraAdmin.canReadResponses, false);
  assert.strictEqual(asExtraAdmin.existingCheckIn.Status, 'SUBMITTED', 'Completion status stays visible');
  assert.strictEqual(asExtraAdmin.existingCheckIn.Going_Well, '');
  assert.strictEqual(asExtraAdmin.existingCheckIn.Could_Be_Improved, '');
  assert.strictEqual(asExtraAdmin.existingCheckIn.GPC_Notes, '');
  const json = JSON.stringify(asExtraAdmin);
  assert(!json.includes('Grading load is heavy') && !json.includes('Sections are going well') && !json.includes('Follow up with instructor'),
    'No answer or review note may reach an extra admin anywhere in the payload');

  assert.throws(() => makeCheckInContext('stranger@uw.edu').ctx.getMidQuarterCheckInPageData('tok-1'), /Access denied/);
});

test('AP8: the Workbench helper blanks answers and notes but keeps status, and only the two roles may review', () => {
  const blanked = cfg.withholdMidQuarterResponseText_([
    { CheckIn_ID: 'MQ-1', Status: 'REVIEWED', Going_Well: 'a', Could_Be_Improved: 'b', GPC_Notes: 'c', Timesheet_URL: 'https://x' }
  ]);
  assert.deepStrictEqual(blanked, [{ CheckIn_ID: 'MQ-1', Status: 'REVIEWED', Going_Well: '', Could_Be_Improved: '', GPC_Notes: '', Timesheet_URL: 'https://x' }]);

  assert.strictEqual(cfg.canReadMidQuarterResponses_('coordinator@uw.edu', ROLE_SETTINGS), true);
  assert.strictEqual(cfg.canReadMidQuarterResponses_('advisor@uw.edu', ROLE_SETTINGS), true);
  assert.strictEqual(cfg.canReadMidQuarterResponses_('agp-advisor@uw.edu', ROLE_SETTINGS), true);
  assert.strictEqual(cfg.canReadMidQuarterResponses_('extraadmin@uw.edu', ROLE_SETTINGS), false);
  assert.strictEqual(cfg.canReadMidQuarterResponses_('', ROLE_SETTINGS), false);

  const asExtraAdmin = makeCheckInContext('extraadmin@uw.edu');
  asExtraAdmin.ctx.assertAdmin_ = () => 'extraadmin@uw.edu';
  assert.throws(() => asExtraAdmin.ctx.saveMidQuarterGpcNote('MQ-1', 'note', true), /Only the Graduate Program Coordinator or the Graduate Program Advisor/);
  assert.strictEqual(asExtraAdmin.checkIns[0].GPC_Notes, 'Follow up with instructor.', 'A refused review must not change the row');
});

test('AP8: every confidentiality sentence names the coordinator and the advisor', () => {
  const page = readApp('MidQuarterCheckInPage.html');
  assert(page.includes('Only the Graduate Program Coordinator and the Graduate Program Advisor see your check-in responses.'));
  assert(page.includes('only the Graduate Program Coordinator and the Graduate Program Advisor read this response'));
  assert(!page.includes('Only the Graduate Program Coordinator sees your check-in responses'));
  assert(!page.includes('only the GPC reads this response'));
  assert(!page.includes("shared only with <strong>' + esc(gpcName)"));

  const service = readApp('MidQuarterCheckInService.gs');
  assert(!/shared only with me \(/.test(service), 'The invite email must not promise coordinator-only access');
  assert(!/shared only with ' \+ gpcName/.test(service));
  assert.strictEqual((service.match(/and the Graduate Program Advisor see them/g) || []).length, 3, 'All three invite wordings name both roles');

  const ctx = makeCheckInContext('coordinator@uw.edu').ctx;
  const template = ctx.buildDefaultMidQuarterInviteTemplate_(ROLE_SETTINGS);
  assert(/and the Graduate Program Advisor see them/.test(template.bodyTemplate));
});

test('AP9: staff saving a check-in for a TA must be able to read it, must confirm, and it is logged as staff', () => {
  const payload = { token: 'tok-1', assignmentId: 'A1', goingWell: 'Replaced by staff', couldBeImproved: '' };

  const asExtraAdmin = makeCheckInContext('extraadmin@uw.edu');
  assert.throws(() => asExtraAdmin.ctx.submitMidQuarterCheckIn(Object.assign({ confirmedActingAsStaff: true }, payload)),
    /Only the Graduate Program Coordinator or the Graduate Program Advisor can save/);
  assert.strictEqual(asExtraAdmin.checkIns[0].Going_Well, 'Sections are going well.', 'A refused save must not overwrite the answers');

  const asCoordinator = makeCheckInContext('coordinator@uw.edu');
  assert.throws(() => asCoordinator.ctx.submitMidQuarterCheckIn(payload), /confirm that you are saving this check-in as staff/);
  assert.strictEqual(asCoordinator.checkIns[0].Going_Well, 'Sections are going well.');
  // A truthy value that is not exactly true (for example a string from a crafted request) is not a confirmation.
  assert.throws(() => asCoordinator.ctx.submitMidQuarterCheckIn(Object.assign({ confirmedActingAsStaff: 'yes' }, payload)), /confirm/);

  const res = asCoordinator.ctx.submitMidQuarterCheckIn(Object.assign({ confirmedActingAsStaff: true }, payload));
  assert.strictEqual(res.success, true);
  assert.strictEqual(asCoordinator.checkIns[0].Going_Well, 'Replaced by staff');
  assert.strictEqual(asCoordinator.audits[0].details.actedAsStaff, true);
  assert.strictEqual(asCoordinator.audits[0].details.actor, 'coordinator@uw.edu');
  assert.strictEqual(asCoordinator.audits[0].details.onBehalfOf, 'ta1@uw.edu');

  // The TA saving their own check-in needs no confirmation and is not logged as staff.
  const asTa = makeCheckInContext('ta1@uw.edu');
  asTa.ctx.submitMidQuarterCheckIn({ token: 'tok-1', assignmentId: 'A1', goingWell: 'My own update' });
  assert.strictEqual(asTa.checkIns[0].Going_Well, 'My own update');
  assert.strictEqual(asTa.audits[0].details.actedAsStaff, false);
});

// ---------------------------------------------------------------------------
// AP9: Staff acting on offer and job description links
// ---------------------------------------------------------------------------
function makeOfferContext(viewerEmail) {
  const tables = {
    Assignments: [{
      Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Instructor_Name: 'Prof One',
      Instructor_Email: 'prof1@uw.edu', TA_Email: 'alice@uw.edu', TA_Name: 'Alice TA', Assignment_Status: 'OFFER_SENT', Offer_Token: 'TOK-1'
    }],
    Offers_History: [],
    Annual_Offers: []
  };
  const audits = [];
  const ctx = makeServerContext({
    settings: ROLE_SETTINGS,
    viewer: () => viewerEmail,
    readTabObjects_: (name) => (tables[name] || []).map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 })),
    getTab_: (name) => {
      const headers = cfg.SHEET_SCHEMAS_[name];
      return {
        getLastColumn: () => headers.length,
        getRange: (rowNumber, col) => ({
          getValues: () => [headers],
          setValue: (value) => { const row = tables[name][rowNumber - 2]; if (row) row[headers[col - 1]] = value; }
        })
      };
    },
    logAudit_: (action, entity, id, oldValue, newValue, details) => { audits.push({ action, details }); }
  });
  ctx.sendInstructorJobDescriptionInviteForRow_ = () => ({ sent: false });
  vm.runInContext(readApp('EmailRenderer.gs'), ctx);
  vm.runInContext(readApp('AssignmentMailer.gs'), ctx);
  return { ctx, tables, audits };
}

test('AP9: staff answering a TA offer must confirm; the TA answering their own offer does not', () => {
  const asCoordinator = makeOfferContext('coordinator@uw.edu');
  const view = asCoordinator.ctx.getOfferViewData('TOK-1');
  assert.strictEqual(view.viewingAsStaff, true);
  assert.strictEqual(view.participantName, 'Alice TA');
  assert(view.launchUrl.endsWith('?view=launch'));

  assert.throws(() => asCoordinator.ctx.respondToTaOffer('TOK-1', 'ACCEPTED', '', ''), /confirm that you are acting as staff on behalf of Alice TA/);
  assert.strictEqual(asCoordinator.tables.Assignments[0].Assignment_Status, 'OFFER_SENT', 'An unconfirmed staff answer must change nothing');
  assert.throws(() => asCoordinator.ctx.respondToTaOffer('TOK-1', 'ACCEPTED', '', '', 'true'), /confirm/);

  const res = asCoordinator.ctx.respondToTaOffer('TOK-1', 'ACCEPTED', '', '', true);
  assert.strictEqual(res.status, 'ACCEPTED');
  assert.strictEqual(asCoordinator.tables.Assignments[0].Assignment_Status, 'ACCEPTED');
  assert.strictEqual(asCoordinator.audits[0].details.actedAsStaff, true);
  assert.strictEqual(asCoordinator.audits[0].details.actor, 'coordinator@uw.edu');
  assert.strictEqual(asCoordinator.audits[0].details.onBehalfOf, 'alice@uw.edu');

  const asTa = makeOfferContext('alice@uw.edu');
  assert.strictEqual(asTa.ctx.getOfferViewData('TOK-1').viewingAsStaff, false);
  assert.strictEqual(asTa.ctx.getOfferViewData('TOK-1').launchUrl, '', 'A participant is not shown a link to Launch');
  const own = asTa.ctx.respondToTaOffer('TOK-1', 'ACCEPTED', '', '');
  assert.strictEqual(own.status, 'ACCEPTED');
  assert.strictEqual(asTa.audits[0].details.actedAsStaff, false);

  // The browser cannot make a participant count as staff, or a stranger count as anyone.
  assert.throws(() => makeOfferContext('stranger@uw.edu').ctx.respondToTaOffer('TOK-1', 'ACCEPTED', '', '', true), /Access denied/);
});

test('AP9: the job description link tells the page when staff are acting, and both signing steps require confirmation', () => {
  const makeJdContext = (viewerEmail) => {
    const ctx = makeServerContext({
      settings: ROLE_SETTINGS,
      viewer: () => viewerEmail,
      readTabObjects_: (name) => {
        if (name === cfg.CONFIG.TABS.ASSIGNMENTS) {
          return [{
            _rowNumber: 2, Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Instructor_Name: 'Prof One',
            Instructor_Email: 'coordinator@uw.edu', TA_Email: 'alice@uw.edu', TA_Name: 'Alice TA', Job_Desc_Token: 'JD-TOK', Job_Desc_Status: 'INSTRUCTOR_PENDING'
          }];
        }
        return [];
      },
      getTab_: () => ({ getRange: () => ({ setValue: () => {}, setValues: () => {} }), getLastColumn: () => 1 })
    });
    vm.runInContext(readApp('EmailRenderer.gs'), ctx);
    vm.runInContext(readApp('JobDescriptionService.gs'), ctx);
    return ctx;
  };

  // A coordinator who is also the listed instructor is acting for themselves as instructor, and as staff for the TA.
  const data = makeJdContext('coordinator@uw.edu').getJobDescriptionData('JD-TOK');
  assert.strictEqual(data.staffActingAsInstructor, false, 'A coordinator who is the listed instructor is not acting as staff for that step');
  assert.strictEqual(data.staffActingAsTa, true);

  const asAdvisor = makeJdContext('advisor@uw.edu').getJobDescriptionData('JD-TOK');
  assert.strictEqual(asAdvisor.staffActingAsInstructor, true);
  assert.strictEqual(asAdvisor.staffActingAsTa, true);

  const asTa = makeJdContext('alice@uw.edu').getJobDescriptionData('JD-TOK');
  assert.strictEqual(asTa.staffActingAsInstructor, false);
  assert.strictEqual(asTa.staffActingAsTa, false);
  assert.strictEqual(asTa.launchUrl, '');

  assert.throws(() => makeJdContext('advisor@uw.edu').submitTaJobDescriptionSignoff('JD-TOK', 'notes'), /confirm that you are acting as staff on behalf of Alice TA/);
  const draft = { selectedDuties: ['Hold office hours'], weeklyHours: '20', meetingCadence: 'Weekly', expectationsText: 'x', feedbackPlanText: 'y' };
  assert.throws(() => makeJdContext('advisor@uw.edu').submitInstructorJobDescription('JD-TOK', draft), /confirm that you are acting as staff on behalf of Prof One/);
});

testAsync('AP9: the participant pages ask staff to confirm by name before sending, and send nothing on Cancel', async () => {
  // Offer page.
  const offerScript = pageScript('OfferConfirmPage.html');
  const serverCalls = [];
  const dialogs = [];
  let confirmAnswer = false;
  const runner = {
    withSuccessHandler: () => runner,
    withFailureHandler: () => runner,
    respondToTaOffer: function () { serverCalls.push(Array.from(arguments)); }
  };
  const offerCtx = {
    TOKEN: 'TOK-1',
    OFFER_DATA: { viewingAsStaff: true, participantName: 'Alice TA' },
    uwConfirm: async (opts) => { dialogs.push(opts); return confirmAnswer; },
    notifyToast: () => {},
    setBtnBusy: () => {},
    document: { getElementById: () => ({ value: 'note' }) },
    google: { script: { run: runner } }
  };
  vm.createContext(offerCtx);
  vm.runInContext([
    extractFunction(offerScript, '    async function confirmStaffAction(actionLabel) {'),
    extractFunction(offerScript, '    async function acceptOffer() {')
  ].join('\n'), offerCtx);

  await offerCtx.acceptOffer();
  assert.strictEqual(serverCalls.length, 0, 'Cancel must send nothing');
  assert(dialogs[0].title.includes('Alice TA'), 'The confirmation names the person');

  confirmAnswer = true;
  await offerCtx.acceptOffer();
  assert.strictEqual(serverCalls.length, 1);
  assert.strictEqual(serverCalls[0][4], true, 'The confirmation is sent as the fifth argument');

  // The person the link belongs to is never asked.
  offerCtx.OFFER_DATA = { viewingAsStaff: false };
  dialogs.length = 0;
  await offerCtx.acceptOffer();
  assert.strictEqual(dialogs.length, 0);
  assert.strictEqual(serverCalls[1][4], false);

  // All three pages carry the banner wording and a link back to Launch.
  ['OfferConfirmPage.html', 'MidQuarterCheckInPage.html', 'JobDescriptionPage.html'].forEach(fileName => {
    const html = readApp(fileName);
    assert(html.includes('Viewing as staff, not as '), fileName + ' must show the staff banner');
    assert(html.includes('Back to MyAnthGrad'), fileName + ' must link back to MyAnthGrad');
    assert(/target="_top" href="' \+ esc\((d|DATA|JD)\.launchUrl\)/.test(html), fileName + ' must open Launch in the top window');
  });
});

// ---------------------------------------------------------------------------
// AP3: a refused "Save changes" is visible on every step
function makeSaveFormContext(options) {
  const script = pageScript('StudentApplyPage.html');
  const elements = {};
  const toasts = [];
  const ctx = {
    APP: { existingApp: { Status: 'SUBMITTED' }, hasPrefilledCriteria: false },
    CURRENT_STEP: options.currentStep,
    wentToStep: null,
    clearStepValidationErrors: () => {},
    isSubmittedApplication: () => true,
    validateStep1Fields: () => options.missingProfile,
    hasFundingLetterAlreadyOnFile: () => false,
    esc: (s) => String(s),
    goStep: (n) => { ctx.wentToStep = n; },
    uwToast: (msg, opts) => { toasts.push({ msg, opts }); },
    setBtnBusy: () => { throw new Error('A refused save must stop before it starts saving'); },
    document: {
      getElementById: (id) => {
        if (!elements[id]) {
          elements[id] = { textContent: '', innerHTML: '', checked: Boolean(options.checked && options.checked[id]), files: [], classList: { add: () => {} } };
        }
        return elements[id];
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(extractFunction(script, '    async function saveForm(submitFinal, btn) {'), ctx);
  return { ctx, elements, toasts };
}

testAsync('AP3: a refused "Save changes" says so in a toast and in the save indicator, whatever step is open', async () => {
  // Missing profile field, with Step 2 open: the Step 4 message alone would be out of sight.
  const missing = makeSaveFormContext({ currentStep: 2, missingProfile: ['Graduate program'] });
  await missing.ctx.saveForm(false, null);
  assert.strictEqual(missing.toasts.length, 1, 'The person must be told the save was refused');
  assert.strictEqual(missing.toasts[0].opts.type, 'bad');
  assert(/were not saved/.test(missing.toasts[0].msg) && missing.toasts[0].msg.includes('Graduate program'), missing.toasts[0].msg);
  assert(/submitted application is unchanged/.test(missing.toasts[0].msg));
  assert.strictEqual(missing.elements.saveIndicator.textContent, 'Not saved');

  // Missing funding letter: same visible refusal, and the page moves to the upload step.
  const noLetter = makeSaveFormContext({ currentStep: 1, missingProfile: [], checked: { fundAU: true } });
  await noLetter.ctx.saveForm(false, null);
  assert.strictEqual(noLetter.toasts.length, 1);
  assert(/offer letter/.test(noLetter.toasts[0].msg));
  assert.strictEqual(noLetter.elements.saveIndicator.textContent, 'Not saved');
  assert.strictEqual(noLetter.ctx.wentToStep, 4);

  // A refused final submit happens on Step 4, where the inline message is already in view.
  const finalSubmit = makeSaveFormContext({ currentStep: 4, missingProfile: ['Graduate program'] });
  await finalSubmit.ctx.saveForm(true, null);
  assert.strictEqual(finalSubmit.toasts.length, 0);
  assert(finalSubmit.elements.step4ValErr.innerHTML.includes('Graduate program'));
});

// ---------------------------------------------------------------------------
// AP8: Launch counts check-ins but never sends their text
test('AP8: the Launch page data counts check-ins but carries none of their answers or notes, even for an extra admin', () => {
  const mq = require(path.join(appDir, 'MidQuarterCheckInService.gs'));
  const fp = require(path.join(appDir, 'FundingParser.gs'));
  const rk = require(path.join(appDir, 'RankingEngine.gs'));
  const liveCycleRow = { Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', Published_Version: 'v1.0' };
  const launchCtx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    CONFIG: cfg.CONFIG, SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_, QUARTER_END_DATES_: cfg.QUARTER_END_DATES_,
    UW_QUARTER_CALENDAR_: cfg.UW_QUARTER_CALENDAR_, BOOKMARKLET_README_URLS_: cfg.BOOKMARKLET_README_URLS_,
    isSafeModeActive_: cfg.isSafeModeActive_,
    resolveExistingOrPromotedCycleId_: cfg.resolveExistingOrPromotedCycleId_,
    computeGuaranteedFundingCoverage_: fp.computeGuaranteedFundingCoverage_,
    computeWorkbenchAnalytics_: rk.computeWorkbenchAnalytics_,
    buildMidQuarterSummaryRows_: mq.buildMidQuarterSummaryRows_,
    buildDefaultMidQuarterInviteTemplate_: mq.buildDefaultMidQuarterInviteTemplate_,
    assertAdmin_: () => 'extraadmin@uw.edu',
    getActiveCycleRow_: () => liveCycleRow,
    getTab_: () => ({ getLastRow: () => 1, getLastColumn: () => 1, getRange: () => ({ getValues: () => [[]] }) }),
    getTimesheetReminderTriggerStatus_: () => ({ active: false }),
    senderDisplayName_: () => 'Coordinator Person',
    getSettings_: () => Object.assign({}, ROLE_SETTINGS),
    getAppUrl_: () => 'https://script.google.com/macros/s/TEST/exec',
    getMasterSpreadsheet_: () => ({ getId: () => 'sheet-id', getUrl: () => 'https://example.invalid/sheet', getSheetByName: () => ({}) }),
    syncAssignmentLifecycleStatuses_: () => {},
    readLiveForecastRows_: () => [],
    checkForecastCoverage_: () => ({ checkedForecastCourses: 0, missingCourses: [], missingCriteria: [], allCovered: true }),
    SpreadsheetApp: { openById: () => { throw new Error('offline'); } },
    ScriptApp: { getProjectTriggers: () => [] },
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.CYCLES) return [liveCycleRow];
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) {
        return [{ Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice', Assignment_Status: 'ACTIVE' }];
      }
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) {
        return [{
          CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', TA_Email: 'ta1@uw.edu',
          Status: 'REVIEWED', Submitted_At: '2026-11-05T10:00:00Z',
          Going_Well: 'SECRET-WELL', Could_Be_Improved: 'SECRET-IMPROVE', GPC_Notes: 'SECRET-NOTE'
        }];
      }
      return [];
    }
  };
  // RankingEngine is loaded as a Node module here, so its cross-file helper is supplied as a global.
  global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;
  let data;
  try {
    vm.runInNewContext(readApp('LaunchService.gs'), launchCtx, { filename: 'LaunchService.gs' });
    data = launchCtx.getLaunchDashboardData('2026-27');
  } finally {
    delete global.computeGuaranteedFundingCoverage_;
  }

  const json = JSON.stringify(data);
  assert(json.length > 1000, 'The dashboard data was built');
  assert.strictEqual(json.includes('SECRET'), false, 'No check-in answer or note may be in the Launch page data');
  const checkInTask = (data.metrics.tasks || []).find(t => t.key === 'midQuarterCheckIn');
  assert(checkInTask, 'The check-in task is still on Launch');
  assert.strictEqual(checkInTask.done + '/' + checkInTask.total, '1/1', 'Blanking the text must not change the counts');

  const launchSrc = readApp('LaunchService.gs');
  assert(launchSrc.includes("return Object.assign({}, ci, { Going_Well: '', Could_Be_Improved: '', GPC_Notes: '' });"),
    'The text is blanked where the tab is read, before anything else can use it');
});

// ---------------------------------------------------------------------------
(async function runAsyncTests() {
  for (const t of asyncTests) {
    try {
      await t.fn();
      console.log('  PASS: ' + t.name);
      passed++;
    } catch (err) {
      console.error('  FAIL: ' + t.name);
      console.error('       ', err && err.stack ? err.stack : err);
      failed++;
    }
  }
  console.log('');
  if (failed > 0) {
    console.error(failed + ' WAVE AP TEST(S) FAILED, ' + passed + ' passed.');
    process.exit(1);
  }
  console.log('ALL ' + passed + ' WAVE AP TESTS PASSED.');
})();
