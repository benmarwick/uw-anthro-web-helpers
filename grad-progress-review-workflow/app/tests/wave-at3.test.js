/* Wave AT Part 3 verification suite (Graduate Review):
   - Roster Routine CF-1 preview, persisted custom invitation wording (surviving date resets),
     and confirmation + Undo for Reset to calendar defaults
   - Advising To-Dos edit-version restore & Advanced soft-deleted note restore
   - Advanced un-release & reopen controls (feedback pages, comments, yearly records,
     EXEMPT & STUDENT_ACK_PENDING reviews; COMPLETED PDFs strictly immutable)
   - Advanced web-app operations (Build Feedback Records, Launch Annual Cycle,
     Launch MA Check-ins, Run Daily Tasks, Dead-Letter Queue with redacted payloads)
   Run with: node --test "grad-progress-review-workflow/app/tests/wave-at3.test.js" */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(APP, name), 'utf8').replace(/\r\n/g, '\n');

const rosterHtml = read('RosterPage.html');
const releaseHtml = read('ReviewRelease.html');
const programHtml = read('Program.html');
const todosHtml = read('GpaTodosPage.html');

const GPC = 'gpc@uw.edu';
const ALT = 'alt@uw.edu';
const ADV_OTHER = 'otheradv@uw.edu';
const STU_GEN = 'student1@uw.edu';
const STU_GPC = 'advisee@uw.edu';

function makeHarness(opts) {
  opts = opts || {};
  let activeUser = opts.actor || GPC;
  const props = Object.assign({}, opts.props || {});
  const tables = {};
  const headers = {};
  const audits = [];
  const sentEmails = [];

  const S = {
    STUDENTS: 'Students',
    INSTRUCTORS: 'Instructors',
    REQUESTS: 'Feedback_Requests',
    ENROLLMENTS: 'Enrollments',
    COMMENTS: 'Feedback_Comments',
    FOLLOWUPS: 'Followups',
    RECORDS: 'Feedback_Records',
    SCHEDULE: 'CF_Schedule',
    REVIEWS: 'Reviews',
    GPA_MEETING_NOTES: 'GPA_Meeting_Notes',
    GPA_TODO_ITEMS: 'GPA_Todo_Items',
    DLQ: 'Dead_Letter_Queue'
  };

  function seed(name, cols, rows) {
    headers[name] = cols.slice();
    tables[name] = (rows || []).map((r, i) => Object.assign({ _row: i + 2 }, r));
  }

  seed(S.STUDENTS, ['Email', 'Name', 'Preferred_First', 'Program', 'Subfield', 'Status', 'Advisor_Emails', 'Entry_Quarter'], [
    { Email: STU_GEN, Name: 'Student One', Preferred_First: 'Stu', Program: 'PHD', Subfield: 'Archaeology', Status: 'ACTIVE', Advisor_Emails: ADV_OTHER, Entry_Quarter: 'AUT2024' },
    { Email: STU_GPC, Name: 'GPC Advisee', Preferred_First: 'Adv', Program: 'PHD', Subfield: 'Archaeology', Status: 'ACTIVE', Advisor_Emails: GPC, Entry_Quarter: 'AUT2024' }
  ]);
  seed(S.INSTRUCTORS, ['Email', 'Name', 'Preferred_First'], [
    { Email: 'prof@uw.edu', Name: 'Prof One', Preferred_First: 'Prof' }
  ]);
  seed(S.REQUESTS, ['Request_ID', 'Request_Key', 'Quarter', 'Offering', 'Instructor_Names', 'Instructor_Emails', 'Status', 'Secure_Token', 'Token_Expiry', 'Due_Date', 'Reminder_Count', 'Sent_At'], []);
  seed(S.ENROLLMENTS, ['Quarter', 'Request_Key', 'Student_Email', 'Exclusion_Reason'], []);
  seed(S.COMMENTS, ['Comment_ID', 'Quarter', 'Student_Email', 'Status', 'Released_At'], []);
  seed(S.RECORDS, ['Record_ID', 'Student_Email', 'Feedback_Year', 'Coverage', 'GPC_Synthesis', 'Released_At', 'Released_By', 'PDF_File_ID', 'PDF_Error'], []);
  seed(S.SCHEDULE, ['Quarter', 'Opens', 'Reminder_1', 'Reminder_2', 'Due', 'Release', 'Updated_By', 'Updated_At'], []);
  seed(S.REVIEWS, ['Review_ID', 'Cycle', 'Type', 'Program', 'Student_Email', 'Status', 'Stage_Started', 'Due_Date', 'Reminder_Count', 'Escalated_From', 'Secure_Token', 'Token_Expiry', 'Updated_At', 'Final_PDF_ID'], []);
  seed(S.GPA_MEETING_NOTES, ['Note_ID', 'Student_Email', 'Student_Name', 'Meeting_Date', 'Note_Text', 'Created_By', 'Created_At', 'Updated_By', 'Updated_At', 'Record_Status', 'Version', 'Revision_History_JSON'], []);
  seed(S.GPA_TODO_ITEMS, ['Todo_ID', 'Note_ID', 'Student_Email', 'Student_Name', 'Task_Text', 'Due_Date', 'Status', 'Created_By', 'Created_At', 'Completed_At', 'Updated_At'], []);

  const dlqData = [
    ['ID', 'Created_Timestamp', 'Action', 'Payload_JSON', 'Error_Message', 'Error_Stack', 'Retry_Count', 'Max_Retries', 'Next_Retry_Timestamp', 'Status', 'Last_Attempt_Timestamp', 'Last_Attempt_Error']
  ];
  const fakeDlqSheet = {
    getLastRow: () => dlqData.length,
    getLastColumn: () => dlqData[0].length,
    getDataRange: () => ({ getValues: () => dlqData.map(r => r.slice()) }),
    getRange: (r, c, nr, nc) => ({
      getValues: () => {
        const out = [];
        for (let i = 0; i < (nr || 1); i++) out.push((dlqData[r - 1 + i] || []).slice(c - 1, c - 1 + (nc || 1)));
        return out;
      },
      setValue: (v) => { dlqData[r - 1][c - 1] = v; },
      setValues: (vals) => {
        vals.forEach((row, i) => row.forEach((v, j) => { dlqData[r - 1 + i][c - 1 + j] = v; }));
        return { setFontWeight: () => {} };
      }
    }),
    setFrozenRows: () => {},
    setColumnWidths: () => {},
    appendRow: (row) => { dlqData.push(row.slice()); }
  };

  const sandbox = {
    console, Date, Math, JSON, RegExp, Error, Object, Array, String, Number, Boolean, Set, Promise,
    HEADERS_CHECKED_: {},
    C_: () => ({
      SHEETS: S,
      GPC_EMAIL: GPC,
      ALTERNATE_REVIEWER_EMAIL: ALT,
      ADMIN_EMAILS: [GPC, 'advisor@uw.edu'],
      CF_QUARTERS_ON: { AUT2026: true, WIN2027: true, SPR2027: true },
      CF_RELEASE_OFFSET_DAYS: 7,
      DEAD_LETTER_MAX_RETRIES: 3,
      DEAD_LETTER_BASE_DELAY_MS: 60000,
      ACTIONS: {
        MANUAL_OVERRIDE: 'MANUAL_OVERRIDE',
        CF_LAUNCHED: 'CF_LAUNCHED',
        RECORD_RELEASED: 'RECORD_RELEASED'
      },
      CYCLE_YEAR: 2027,
      APP_URL: 'https://example.org/exec',
      SPREADSHEET_ID: 'ss-1'
    }),
    SCHEMA_: headers,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); },
        deleteProperty: (k) => { delete props[k]; }
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} })
    },
    SpreadsheetApp: { flush: () => {} },
    Utilities: { getUuid: () => 'uuid-test-1' },
    activeEmail_: () => activeUser,
    assertAdminOrGpc_: () => {
      if ([GPC, 'advisor@uw.edu'].indexOf(activeUser) === -1) throw new Error('Access denied');
      return activeUser;
    },
    isGpc_: (em) => String(em || '').toLowerCase() === GPC,
    isAlternate_: (em) => String(em || '').toLowerCase() === ALT,
    canReviewStudent_: (em, stu) => {
      const e = String(em || '').toLowerCase();
      const advs = String((stu && stu.Advisor_Emails) || '').toLowerCase();
      if (e === GPC) return !advs.includes(GPC);
      if (e === ALT) return advs.includes(GPC);
      return false;
    },
    normEmail_: (s) => String(s || '').trim().toLowerCase(),
    splitList_: (s) => String(s || '').split(/[,;\n]+/).map(x => x.trim().toLowerCase()).filter(Boolean),
    sanitizeText_: (s, max) => String(s || '').trim().slice(0, max || 2000),
    nowIso_: () => '2026-12-09T20:00:00Z',
    todayIso_: () => opts.today || '2026-12-18',
    newToken_: () => ({ token: 'tok-' + Math.random().toString(36).slice(2, 8), expiry: '2027-02-01T00:00:00Z' }),
    appUrl_: (p) => 'https://example.org/exec?' + Object.keys(p || {}).map(k => k + '=' + p[k]).join('&'),
    firstNameFor_: (em) => String(em || '').split('@')[0],
    readTable_: (name) => (tables[name] || []).slice(),
    invalidateTable_: () => {},
    findOne_: (name, col, val) => (tables[name] || []).find(r => String(r[col] || '') === String(val || '')) || null,
    updateRow_: (name, rowNum, patch) => {
      const row = (tables[name] || []).find(r => r._row === rowNum);
      if (!row) throw new Error('Row not found: ' + name + ' #' + rowNum);
      Object.assign(row, patch);
    },
    appendObjects_: (name, objs) => {
      objs.forEach(o => {
        const nextRow = (tables[name] || []).length + 2;
        tables[name].push(Object.assign({ _row: nextRow }, o));
      });
    },
    getSheetCached_: (name) => ({
      getLastColumn: () => (headers[name] || []).length,
      getRange: () => ({ getValues: () => [headers[name] || []], setValues: () => {} }),
      deleteRow: (rowNum) => {
        tables[name] = (tables[name] || []).filter(r => r._row !== rowNum);
      }
    }),
    getDeadLetterSheet_: () => fakeDlqSheet,
    ensureSheetColumns_: () => {},
    logEvent_: (ev) => { audits.push(ev); },
    logInfo_: () => {},
    logWarn_: () => {},
    logError_: () => {},
    sendTemplate_: (tpl, to, first, params, refId) => { sentEmails.push({ tpl, to, params, refId }); },
    studentByEmail_: (em) => (tables[S.STUDENTS] || []).find(s => s.Email === String(em || '').toLowerCase()) || null,
    reviewById_: (id) => (tables[S.REVIEWS] || []).find(r => r.Review_ID === id) || null,
    instructorsMap_: () => ({ 'prof@uw.edu': { Email: 'prof@uw.edu', Name: 'Prof One' } }),
    pageMissingInstructors_: () => [],
    dateLong_: (s) => String(s || ''),
    dateShort_: (s) => String(s || ''),
    rawSendEmail_: () => {},
    finishReview_: () => {},
    generatePendingPdfs_: () => {},
    dailyRun: () => { sandbox._dailyRan = (sandbox._dailyRan || 0) + 1; },
    buildFeedbackRecords_: (y) => { sandbox._builtYear = y; return 12; },
    launchAnnualCycle_: (y) => { sandbox._launchedCycle = y; return 28; },
    launchMaCheckins_: (q) => { sandbox._launchedMa = q; return 7; }
  };

  vm.createContext(sandbox);
  ['CoreDates.gs', 'CoreStates.gs', 'CourseFeedback.gs', 'Reviews.gs', 'AdvisingService.gs', 'DeadLetterQueue.gs', 'SheetAdmin.gs'].forEach(f => {
    vm.runInContext(read(f), sandbox, { filename: f });
  });

  return {
    ctx: sandbox,
    S,
    tables,
    props,
    audits,
    sentEmails,
    dlqData,
    setActor: (em) => { activeUser = em; },
    seed
  };
}

test('AT3: Roster CF-1 custom wording persists across reloads and date resets, and launchCourseFeedback_ applies it', () => {
  const h = makeHarness({ today: '2026-12-20' });
  const saved = h.ctx.saveCf1CustomWording('AUT2026', {
    subject: 'Custom Subject {{COURSE}}',
    body: 'Custom body paragraph for {{QUARTER}}.'
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.previous, null);

  // Resetting CF_Schedule dates does NOT wipe persisted CF-1 wording
  h.ctx.resetCourseFeedbackWindow('AUT2026');
  const loaded = h.ctx.readCf1CustomWording_('AUT2026');
  assert.equal(loaded.subject, 'Custom Subject {{COURSE}}');
  assert.equal(loaded.body, 'Custom body paragraph for {{QUARTER}}.');

  // Launch with no ad-hoc customEmail automatically uses persisted wording
  h.tables[h.S.REQUESTS].push({
    _row: 2, Request_ID: 'REQ-1', Request_Key: 'K1', Quarter: 'AUT2026',
    Offering: 'ANTH 501', Instructor_Names: 'Prof One', Instructor_Emails: 'prof@uw.edu',
    Status: 'NOT_STARTED'
  });
  h.tables[h.S.ENROLLMENTS].push({ _row: 2, Quarter: 'AUT2026', Request_Key: 'K1', Student_Email: STU_GEN, Exclusion_Reason: '' });
  const count = h.ctx.launchCourseFeedback_('AUT2026', GPC, null);
  assert.equal(count, 1);
  assert.equal(h.sentEmails.length, 1);
  assert.equal(h.sentEmails[0].params.customSubject, 'Custom Subject {{COURSE}}');
  assert.equal(h.sentEmails[0].params.customBody, 'Custom body paragraph for {{QUARTER}}.');

  // Reset clears property and returns previous for Undo
  const rst = h.ctx.resetCf1CustomWording('AUT2026');
  assert.equal(rst.ok, true);
  assert.equal(rst.previous.subject, 'Custom Subject {{COURSE}}');
  assert.equal(h.ctx.readCf1CustomWording_('AUT2026'), null);

  // RosterPage.html: Routine #cf1EmailDetails + Save button + Reset dates uwConfirm & Undo
  const detailsTag = rosterHtml.match(/<details[^>]*id="cf1EmailDetails"[^>]*>/);
  assert.ok(detailsTag, '#cf1EmailDetails must exist');
  assert.ok(!detailsTag[0].includes('uw-adv-only'), '#cf1EmailDetails must be Routine (not uw-adv-only)');
  assert.ok(!rosterHtml.includes("if (!allRows.length) { out.innerHTML = '<p class=\"muted\">No pages yet"),
    'Roster must still render #cf1EmailDetails even when no pages are imported yet');
  const riSrc = read('RosterImport.gs');
  assert.ok(riSrc.includes("offering: 'ANTH 501 (example)'") && riSrc.includes('allPages.filter('),
    'launchReviewData must fall back to already-sent pages or an example so CF-1 preview always renders');
  assert.ok(rosterHtml.includes('id="saveCf1EmailBtn"') && rosterHtml.includes("call('saveCf1CustomWording'"), 'Roster wires persisted CF-1 save');
  assert.ok(rosterHtml.includes('function undoResetCfDates(') && rosterHtml.includes("title: 'Reset dates to calendar defaults?'"),
    'Reset to calendar defaults confirms via uwConfirm and offers Undo');
});

test('AT3: Advising To-Dos supports edit-version restore and Advanced deleted-note restore (GPC or author)', () => {
  const h = makeHarness({ actor: 'advisor@uw.edu' });
  h.tables[h.S.GPA_MEETING_NOTES].push({
    _row: 2, Note_ID: 'N-1', Student_Email: STU_GEN, Student_Name: 'Student One',
    Meeting_Date: '2026-10-01', Note_Text: 'Advising summary.',
    Created_By: GPC, Created_At: '2026-10-01T10:00:00Z',
    Record_Status: 'DELETED', Version: 2, Revision_History_JSON: '[]'
  });

  const data = h.ctx.getGpaTodosPageData();
  assert.equal(data.recentNotes.length, 0);
  assert.equal(data.deletedNotes.length, 1);
  assert.equal(data.deletedNotes[0].noteId, 'N-1');

  // Non-author / non-GPC rejected
  assert.throws(() => {
    h.ctx.restoreDeletedGpaMeetingNote({ noteId: 'N-1', studentEmail: STU_GEN, reason: 'Restoring accidental delete' });
  }, /original note author.*may restore/i);

  // GPC with short reason rejected
  h.setActor(GPC);
  assert.throws(() => {
    h.ctx.restoreDeletedGpaMeetingNote({ noteId: 'N-1', studentEmail: STU_GEN, reason: 'oops' });
  }, /at least 5 characters/i);

  // GPC with valid reason restores note
  const res = h.ctx.restoreDeletedGpaMeetingNote({ noteId: 'N-1', studentEmail: STU_GEN, reason: 'Deleted during cleanup by mistake' });
  assert.equal(res.ok, true);
  assert.equal(res.recordStatus, 'ACTIVE');
  assert.equal(res.version, 3);
  assert.equal(h.tables[h.S.GPA_MEETING_NOTES][0].Record_Status, 'ACTIVE');

  // GpaTodosPage.html UI checks
  assert.ok(todosHtml.includes('Restore this version') && todosHtml.includes('function restoreGpaTodoNoteVersion('),
    'Advising To-Dos revision history offers Restore this version');
  assert.ok(todosHtml.includes('id="gpaDeletedNotesAcc" class="gpa-hidden-acc uw-adv-only"') &&
    todosHtml.includes('function scopedDeletedNotes()') &&
    todosHtml.includes('.restoreDeletedGpaMeetingNote('),
    'Advising To-Dos renders Advanced-only deleted notes accordion scoped to active student filter');
});

test('AT3: Advanced un-release & reopen controls enforce reason, recusal, and immutability of COMPLETED PDFs', () => {
  const h = makeHarness({ actor: GPC });

  // Pure state transitions
  assert.equal(h.ctx.nextCommentStatus_('RELEASED', 'unrelease'), 'CHECKED');
  assert.equal(h.ctx.nextCommentStatus_('STUDENT_ONLY', 'unrelease'), 'RETURNED');
  assert.equal(h.ctx.reopenReviewTargetStatus_({ status: 'EXEMPT', type: 'ANNUAL', program: 'PHD' }).status, 'STUDENT_PENDING');
  assert.equal(h.ctx.reopenReviewTargetStatus_({ status: 'STUDENT_ACK_PENDING', type: 'ANNUAL', program: 'PHD' }).status, 'PROGRAM_PENDING');
  assert.throws(() => {
    h.ctx.reopenReviewTargetStatus_({ status: 'COMPLETED', type: 'ANNUAL', program: 'PHD' });
  }, /immutable/i);

  // 1. Reopen feedback page (CLOSED -> DRAFT)
  h.tables[h.S.REQUESTS].push({
    _row: 2, Request_ID: 'REQ-CLOSED', Request_Key: 'K2', Quarter: 'AUT2026',
    Offering: 'ANTH 502', Status: 'CLOSED', Secure_Token: 'oldtok', Token_Expiry: '2026-01-01T00:00:00Z'
  });
  assert.throws(() => h.ctx.reopenFeedbackPage('REQ-CLOSED', 'no'), /at least 5 characters/i);
  const rPage = h.ctx.reopenFeedbackPage('REQ-CLOSED', 'Instructor requested late submission');
  assert.equal(rPage.ok, true);
  assert.equal(rPage.status, 'DRAFT');
  assert.equal(h.tables[h.S.REQUESTS][0].Status, 'DRAFT');

  // 2. Un-release comment (honors recusal!)
  h.tables[h.S.COMMENTS].push(
    { _row: 2, Comment_ID: 'C-1', Quarter: 'AUT2026', Student_Email: STU_GEN, Status: 'RELEASED', Released_At: '2026-12-20T00:00:00Z' },
    { _row: 3, Comment_ID: 'C-REC', Quarter: 'AUT2026', Student_Email: STU_GPC, Status: 'RELEASED', Released_At: '2026-12-20T00:00:00Z' }
  );
  assert.throws(() => h.ctx.unreleaseFeedbackComment('C-REC', 'Need to edit wording'), /recusal/i);
  const rCom = h.ctx.unreleaseFeedbackComment('C-1', 'Instructor asked to clarify wording');
  assert.equal(rCom.ok, true);
  assert.equal(rCom.status, 'CHECKED');
  assert.equal(h.tables[h.S.COMMENTS][0].Released_At, '');

  // 3. Un-release yearly record (honors recusal!)
  h.tables[h.S.RECORDS].push(
    { _row: 2, Record_ID: 'REC-1', Student_Email: STU_GEN, Feedback_Year: 'SPR2026–WIN2027', Released_At: '2027-04-01T00:00:00Z', Released_By: GPC, PDF_File_ID: 'pdf1' },
    { _row: 3, Record_ID: 'REC-REC', Student_Email: STU_GPC, Feedback_Year: 'SPR2026–WIN2027', Released_At: '2027-04-01T00:00:00Z', Released_By: ALT, PDF_File_ID: 'pdf2' }
  );
  assert.throws(() => h.ctx.unreleaseFeedbackRecord('REC-REC', 'Need synthesis fix'), /recusal/i);
  const rRec = h.ctx.unreleaseFeedbackRecord('REC-1', 'Need to update synthesis note');
  assert.equal(rRec.ok, true);
  assert.equal(h.tables[h.S.RECORDS][0].Released_At, '');
  assert.equal(h.tables[h.S.RECORDS][0].PDF_File_ID, '');

  // 4. Reopen review (EXEMPT & STUDENT_ACK_PENDING ok; COMPLETED blocked; recusal enforced)
  h.tables[h.S.REVIEWS].push(
    { _row: 2, Review_ID: 'REV-EX', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD', Student_Email: STU_GEN, Status: 'EXEMPT' },
    { _row: 3, Review_ID: 'REV-ACK', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD', Student_Email: STU_GEN, Status: 'STUDENT_ACK_PENDING' },
    { _row: 4, Review_ID: 'REV-DONE', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD', Student_Email: STU_GEN, Status: 'COMPLETED', Final_PDF_ID: 'archpdf' }
  );
  assert.throws(() => h.ctx.reopenAnnualReview('REV-DONE', 'Trying to reopen archived review'), /immutable/i);
  const rEx = h.ctx.reopenAnnualReview('REV-EX', 'Student returned from leave early');
  assert.equal(rEx.status, 'STUDENT_PENDING');
  const rAck = h.ctx.reopenAnnualReview('REV-ACK', 'Correcting typo in letter text');
  assert.equal(rAck.status, 'PROGRAM_PENDING');

  // UI wiring checks
  assert.ok(rosterHtml.includes('data-reopen=') && rosterHtml.includes('emails already sent cannot be recalled'));
  assert.ok(releaseHtml.includes('data-unrelease-comment=') && releaseHtml.includes('data-unrelease-record=') &&
    releaseHtml.includes('emails already sent cannot be recalled'));
  assert.ok(programHtml.includes('data-reopen-review=') && programHtml.includes("r.status === 'EXEMPT' || r.status === 'STUDENT_ACK_PENDING'") &&
    programHtml.includes('Completed archived PDFs cannot be reopened'));
});

test('AT3: Advanced web-app operations wrap spreadsheet-menu tools and redact DLQ Payload_JSON', () => {
  const h = makeHarness({ actor: GPC });
  h.ctx.buildFeedbackRecords_ = (y) => { h.ctx._builtYear = y; return 12; };
  h.ctx.launchAnnualCycle_ = (y) => { h.ctx._launchedCycle = y; return 28; };
  h.ctx.launchMaCheckins_ = (q) => { h.ctx._launchedMa = q; return 7; };

  const bRes = h.ctx.adminBuildFeedbackRecords('2027');
  assert.equal(bRes.ok, true);
  assert.equal(bRes.count, 12);
  assert.equal(h.ctx._builtYear, 2027);

  const lRes = h.ctx.adminLaunchAnnualCycle('2027');
  assert.equal(lRes.ok, true);
  assert.equal(lRes.count, 28);

  const mRes = h.ctx.adminLaunchMaCheckins('WIN2027');
  assert.equal(mRes.ok, true);
  assert.equal(mRes.count, 7);

  const dRes = h.ctx.adminRunDailyTasks();
  assert.equal(dRes.ok, true);
  assert.equal(h.ctx._dailyRan, 1);

  // Dead-Letter Queue: listDeadLetterItems_ redacts Payload_JSON; requeue resets status to PENDING
  h.dlqData.push([
    'DLQ_1', '2026-12-09T10:00:00Z', 'SEND_EMAIL', '{"secretBody":"private student text"}',
    'Quota error', 'stack', 3, 3, '2026-12-09T11:00:00Z', 'MAX_RETRIES_EXCEEDED', '2026-12-09T10:30:00Z', 'Quota error'
  ]);
  const dlq = h.ctx.adminGetDeadLetterQueue();
  assert.equal(dlq.stats.maxRetries, 1);
  assert.equal(dlq.items.length, 1);
  assert.equal(dlq.items[0].id, 'DLQ_1');
  assert.equal(dlq.items[0].Payload_JSON, undefined, 'Payload_JSON must never be returned to client');
  assert.ok(!JSON.stringify(dlq).includes('private student text'), 'Private email payload must not leak');

  const reqRes = h.ctx.adminRequeueDeadLetter('DLQ_1');
  assert.equal(reqRes.requeued, true);
  assert.equal(reqRes.stats.pending, 1);

  const procRes = h.ctx.adminProcessDeadLetterQueue();
  assert.equal(procRes.ok, true);
  assert.equal(procRes.result.succeeded, 1);

  // UI presence checks (all uw-adv-only)
  assert.ok(releaseHtml.includes('id="advBuildRecordsCard"') && releaseHtml.includes("call('adminBuildFeedbackRecords'"));
  assert.ok(programHtml.includes('id="advProgramOpsDrawer"') &&
    programHtml.includes("call('adminLaunchAnnualCycle'") &&
    programHtml.includes("call('adminLaunchMaCheckins'") &&
    programHtml.includes("call('adminBuildFeedbackRecords'") &&
    programHtml.includes("call('adminRunDailyTasks'") &&
    programHtml.includes("call('adminGetDeadLetterQueue'") &&
    programHtml.includes("call('adminRequeueDeadLetter'") &&
    programHtml.includes("call('adminProcessDeadLetterQueue'"));
});

test('AT3: all modified Graduate Review HTML scripts parse cleanly', () => {
  ['RosterPage.html', 'ReviewRelease.html', 'Program.html', 'GpaTodosPage.html'].forEach(file => {
    const html = read(file);
    const scripts = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
    assert.ok(scripts.length > 0, file + ' must have script blocks');
    scripts.forEach((blk, idx) => {
      const code = blk.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '')
        .replace(/<\?!=?\s*[^?]*\?>/g, 'null');
      new vm.Script(code, { filename: file + '#script' + idx });
    });
  });
});
