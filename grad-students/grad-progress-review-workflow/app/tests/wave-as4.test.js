/* Wave AS Part 4: Graduate Review (Roster, Release, Annual Review).
   - Computed, linked steppers and computed next-step cards on all three pages.
   - Persistent role-aware hand-off cards (Roster <-> Release <-> Annual Review; Launch task Q4 / A7).
   - "Who has not submitted" on Release, scoped by recusal to courses with students the caller reviews.
   - Outcome detail on non-pending Annual Review cards (rating, action, collapsed letter, response, PDF).
   - Honest PDF failure messages with auto-added PDF_Error column and Retry PDF controls.
   - Wave AR names and wording on Roster, Release, Annual Review and their backing services.
   Run with: node --test "grad-progress-review-workflow/app/tests/*.test.js" */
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
const webAppSrc = read('WebApp.gs');
const configSrc = read('Config.gs');
const sheetsSrc = read('Sheets.gs');
const securitySrc = read('Security.gs');
const coreDatesSrc = read('CoreDates.gs');
const coreStatesSrc = read('CoreStates.gs');
const coreEmailSrc = read('CoreEmail.gs');
const coreRecordsSrc = read('CoreRecords.gs');
const courseFeedbackSrc = read('CourseFeedback.gs');
const reviewsSrc = read('Reviews.gs');
const pdfEngineSrc = read('PdfEngine.gs');
const rosterImportSrc = read('RosterImport.gs');

const GPC = 'bmarwick@uw.edu';
const ALT = 'csaulter@uw.edu';
const STU_GEN = 'student1@uw.edu';
const STU_GPC = 'advisee@uw.edu';
const ADV_OTHER = 'otheradv@uw.edu';

/* Lightweight in-memory spreadsheet harness supporting ensureSheetColumns_ and updateRow_. */
function makeHarness(opts) {
  opts = opts || {};
  const tables = {};
  const headers = {};
  const events = [];
  const emails = [];
  let failRecordPdf = Boolean(opts.failRecordPdf);
  let failReviewPdf = Boolean(opts.failReviewPdf);
  let pdfSeq = 1;

  function initSheet(name, cols) {
    headers[name] = cols.slice();
    tables[name] = [];
  }
  function addRow(name, obj) {
    if (!headers[name]) headers[name] = Object.keys(obj);
    const row = {};
    headers[name].forEach(h => { row[h] = obj[h] !== undefined ? obj[h] : ''; });
    row._row = tables[name].length + 2;
    tables[name].push(row);
    return row;
  }

  function makeFakeSheet(name) {
    return {
      getLastColumn: () => (headers[name] || []).length,
      getLastRow: () => (tables[name] || []).length + 1,
      getRange: (r, c, numR, numC) => ({
        getValues: () => {
          if (r === 1) return [headers[name].slice(c - 1, c - 1 + (numC || 1))];
          return [[]];
        },
        setValues: vals => {
          if (r === 1 && Array.isArray(vals) && Array.isArray(vals[0])) {
            vals[0].forEach((colName, idx) => { headers[name][c - 1 + idx] = colName; });
            tables[name].forEach(row => {
              vals[0].forEach(colName => { if (row[colName] === undefined) row[colName] = ''; });
            });
          }
        },
        setNumberFormat: () => {},
        getNumberFormat: () => 'General',
        setValue: val => {
          const row = tables[name][r - 2];
          const colName = headers[name][c - 1];
          if (row && colName) row[colName] = val;
        },
        setRichTextValue: rich => {
          const row = tables[name][r - 2];
          const colName = headers[name][c - 1];
          if (row && colName) row[colName] = rich._text;
        }
      }),
      setFrozenRows: () => {}
    };
  }

  let currentUser = opts.user || GPC;
  const ctx = {
    console,
    Utilities: {
      formatDate: (d, tz, fmt) => {
        if (fmt === 'yyyy-MM-dd') return opts.today || '2027-04-20';
        return '2027-04-20T12:00:00';
      },
      getUuid: () => '11111111-2222-4333-8444-555555555555'
    },
    Session: { getActiveUser: () => ({ getEmail: () => currentUser }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: {
      newRichTextValue: () => {
        let txt = '';
        return { setText: s => { txt = s; return { build: () => ({ _text: txt }) }; } };
      }
    },
    DocumentApp: {
      ParagraphHeading: { HEADING1: 'H1', HEADING2: 'H2', HEADING3: 'H3' },
      create: () => {
        if (failReviewPdf) throw new Error('Drive quota exceeded');
        return {
          getId: () => 'DOC-' + (pdfSeq),
          getBody: () => ({
            appendParagraph: () => ({ setHeading: () => {}, setBold: () => {} }),
            appendTable: () => ({})
          }),
          saveAndClose: () => {}
        };
      }
    },
    DriveApp: {
      getFileById: () => ({
        getAs: () => ({ setName: () => ({}) }),
        setTrashed: () => {}
      }),
      getFolderById: () => ({
        createFile: () => {
          const id = 'PDF-' + (pdfSeq++);
          return { getId: () => id, getUrl: () => 'https://drive.google.com/file/d/' + id + '/view', addViewer: () => {} };
        }
      })
    },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    logEvent_: ev => events.push(ev),
    logWarn_: () => {},
    logError_: () => {},
    enqueueDeadLetter_: () => {},
    DLQ_ACTIONS: { GENERATE_PDF: 'GENERATE_PDF' },
    sendTemplate_: (code, to, first, params) => emails.push({ code, to, first, params }),
    firstNameFor_: em => String(em || '').split('@')[0],
    appUrl_: p => 'https://example.test/gr/exec?' + Object.keys(p || {}).map(k => k + '=' + p[k]).join('&'),
    confidentialFieldsFor_: () => ({}),
    hasConfidential_: () => false,
    writeConfidential_: () => {},
    readConfidentialForReviewer_: () => ({}),
    activeEmail_: () => currentUser,
    isAdmin_: em => em === 'agp-advisor@uw.edu',
    isGpc_: em => em === GPC,
    isAlternate_: em => em === ALT
  };

  vm.createContext(ctx);
  [configSrc, coreDatesSrc, coreStatesSrc, coreEmailSrc, coreRecordsSrc, sheetsSrc, securitySrc, pdfEngineSrc, courseFeedbackSrc, reviewsSrc].forEach(src => {
    vm.runInContext(src, ctx);
  });

  // Wire fake sheet/table accessors over Sheets.gs
  ctx.getSheetCached_ = name => makeFakeSheet(name);
  ctx.readTable_ = name => (tables[name] || []).slice();
  ctx.invalidateTable_ = () => {};
  ctx.todayIso_ = () => opts.today || '2027-04-20';
  ctx.nowIso_ = () => '2027-04-20T18:00:00.000Z';
  ctx.generateFeedbackRecordPdf_ = r => {
    if (failRecordPdf) throw new Error('Archive folder permissions denied');
    const id = 'REC-PDF-' + (pdfSeq++);
    return { id, url: 'https://drive.google.com/file/d/' + id + '/view' };
  };

  // Initialize sheets WITHOUT PDF_Error initially to verify ensureSheetColumns_ auto-adds it!
  const schema = vm.runInContext('SCHEMA_', ctx);
  Object.keys(schema).forEach(name => {
    const cols = schema[name].filter(c => c !== 'PDF_Error');
    initSheet(name, cols);
  });

  return {
    ctx, tables, headers, events, emails, addRow,
    setUser: u => { currentUser = u; },
    setFailRecordPdf: v => { failRecordPdf = v; },
    setFailReviewPdf: v => { failReviewPdf = v; }
  };
}

/* ---------- 1. WebApp routing, titles, tab param, hiddenLinkIds ---------- */

test('AS4: WebApp routes Roster, Release (with ?tab=), and Annual Review with plain titles and hiddenLinkIds', () => {
  const start = webAppSrc.indexOf('function gprReleaseTabParam_(params) {');
  const end = webAppSrc.indexOf('\n}\n', start);
  assert.ok(start !== -1 && end > start);
  const c = {};
  vm.createContext(c);
  vm.runInContext(webAppSrc.slice(start, end + 3) + '\nthis.fn = gprReleaseTabParam_;', c);
  assert.equal(c.fn({ tab: 'records' }), 'records');
  assert.equal(c.fn({ tab: 'MISSING' }), 'missing');
  assert.equal(c.fn({ tab: 'followups' }), 'followups');
  assert.equal(c.fn({ tab: 'comments' }), 'comments');
  assert.equal(c.fn({ tab: 'evil' }), '');
  assert.equal(c.fn({}), '');

  assert.ok(webAppSrc.includes("return page_('RosterPage', 'Roster',"));
  assert.ok(webAppSrc.includes("return page_('ReviewRelease', 'Release',"));
  assert.ok(webAppSrc.includes("return page_('Program', 'Annual Review',"));
  assert.ok(webAppSrc.includes('enriched.hiddenLinkIds = gprHiddenLinkIds_(viewer);'));
});

/* ---------- 2. Release: who has not submitted (scoped by recusal) ---------- */

test('AS4: releasePageData returns unsubmitted instructors scoped to courses with reviewable students', () => {
  const h = makeHarness({ user: GPC });
  h.addRow('Students', { Email: STU_GEN, Name: 'General Student', Program: 'PHD', Advisor_Emails: ADV_OTHER, Status: 'ACTIVE' });
  h.addRow('Students', { Email: STU_GPC, Name: 'GPC Advisee', Program: 'PHD', Advisor_Emails: GPC, Status: 'ACTIVE' });
  // K1: only General Student (GPC reviews; ALT does NOT)
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STU_GEN, Request_Key: 'K1', Exclusion_Reason: '' });
  // K2: only GPC Advisee (ALT reviews; GPC is recused)
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STU_GPC, Request_Key: 'K2', Exclusion_Reason: '' });
  // K3: submitted course for General Student
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STU_GEN, Request_Key: 'K3', Exclusion_Reason: '' });

  h.addRow('Feedback_Requests', { Request_ID: 'R1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 501 A', Instructor_Names: 'Prof One', Instructor_Emails: 'one@uw.edu', Status: 'SENT', Due_Date: '2026-12-18', Reminder_Count: 1 });
  h.addRow('Feedback_Requests', { Request_ID: 'R2', Request_Key: 'K2', Quarter: 'AUT2026', Offering: 'ANTH 502 A', Instructor_Names: 'Prof Two', Instructor_Emails: 'two@uw.edu', Status: 'NOT_MY_COURSE', Due_Date: '2026-12-18', Reminder_Count: 0 });
  h.addRow('Feedback_Requests', { Request_ID: 'R3', Request_Key: 'K3', Quarter: 'AUT2026', Offering: 'ANTH 503 A', Instructor_Names: 'Prof Three', Instructor_Emails: 'three@uw.edu', Status: 'SUBMITTED', Due_Date: '2026-12-18', Reminder_Count: 0 });

  const gpcData = h.ctx.releasePageData('AUT2026');
  assert.equal(gpcData.notSubmitted.length, 1);
  assert.equal(gpcData.notSubmitted[0].offering, 'ANTH 501 A');
  assert.equal(gpcData.notSubmitted[0].reminderCount, 1);
  assert.equal(gpcData.notSubmitted[0].studentCount, 1);
  assert.deepEqual(Array.from(gpcData.notSubmitted[0].students), ['General Student']);
  assert.equal(gpcData.requestSummary.total, 2);
  assert.equal(gpcData.requestSummary.submitted, 1);
  assert.equal(gpcData.requestSummary.notSubmitted, 1);
  assert.ok(gpcData.todayIso && gpcData.window);

  // Alternate reviewer sees ONLY K2 (GPC's advisee), never K1!
  h.setUser(ALT);
  const altData = h.ctx.releasePageData('AUT2026');
  assert.equal(altData.notSubmitted.length, 1);
  assert.equal(altData.notSubmitted[0].offering, 'ANTH 502 A');
  assert.equal(altData.notSubmitted[0].status, 'NOT_MY_COURSE');
  assert.deepEqual(Array.from(altData.notSubmitted[0].students), ['GPC Advisee']);
  assert.equal(altData.requestSummary.total, 1);
  assert.equal(altData.requestSummary.notMyCourse, 1);
});

/* ---------- 3. Honest PDF failure tracking & Retry PDF ---------- */

test('AS4: failed Course Feedback Record PDF auto-adds PDF_Error, reports honestly, and retryFeedbackRecordPdf recovers', () => {
  const h = makeHarness({ user: GPC, failRecordPdf: true });
  h.addRow('Students', { Email: STU_GEN, Name: 'General Student', Preferred_First: 'Gen', Program: 'PHD', Advisor_Emails: ADV_OTHER, Status: 'ACTIVE' });
  h.addRow('Feedback_Records', { Record_ID: 'REC-1', Student_Email: STU_GEN, Feedback_Year: 'SPR2026–WIN2027', Coverage: '2 courses', GPC_Synthesis: 'Good work.' });

  // Initially Feedback_Records did not have PDF_Error column
  assert.ok(!h.headers.Feedback_Records.includes('PDF_Error'));
  const released = h.ctx.releaseRecords('SPR2026–WIN2027');
  assert.equal(released, 1, 'return value remains count for backwards compatibility');
  assert.ok(h.headers.Feedback_Records.includes('PDF_Error'), 'PDF_Error column auto-added on failure');

  const d1 = h.ctx.releasePageData('AUT2026');
  assert.equal(d1.records.length, 1);
  assert.equal(d1.records[0].released, true);
  assert.equal(d1.records[0].pdfFileId, '');
  assert.match(d1.records[0].pdfError, /Archive folder permissions denied/);

  // Recused user cannot retry another reviewer's record
  h.setUser(ALT);
  assert.throws(() => h.ctx.retryFeedbackRecordPdf('REC-1'), /recusal/);

  // GPC retries once Drive is healthy -> PDF saved, PDF_Error cleared
  h.setUser(GPC);
  h.setFailRecordPdf(false);
  const res = h.ctx.retryFeedbackRecordPdf('REC-1');
  assert.equal(res.ok, true);
  assert.match(res.pdfFileId, /^REC-PDF-/);

  const d2 = h.ctx.releasePageData('AUT2026');
  assert.equal(d2.records[0].pdfFileId, res.pdfFileId);
  assert.equal(d2.records[0].pdfError, '');
  assert.ok(d2.records[0].pdfUrl.includes(res.pdfFileId));
});

test('AS4: failed Annual Review PDF records PDF_Error on Reviews and retryReviewPdf completes and clears it', () => {
  const h = makeHarness({ user: GPC, failReviewPdf: true });
  h.addRow('Students', { Email: STU_GEN, Name: 'General Student', Preferred_First: 'Gen', Program: 'PHD', Advisor_Emails: ADV_OTHER, Status: 'ACTIVE' });
  h.addRow('Reviews', {
    Review_ID: 'AR-1', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD', Student_Email: STU_GEN,
    Advisor_Emails: ADV_OTHER, Status: 'PDF_GENERATING', Due_Date: '2027-06-15', Stage_Started: '2027-06-01',
    Program_Payload: JSON.stringify({ finalRating: 'Satisfactory', statusAction: 'none', letterText: 'Dear Gen,\n\nGreat year.' }),
    Response_Payload: JSON.stringify({ acknowledged: true, responseText: 'Thank you!', meetGpc: true, signatureName: 'General Student' })
  });

  // Trigger failure via finishReview_ (enqueues & returns null, but must save PDF_Error!)
  h.ctx.finishReview_('AR-1');
  assert.ok(h.headers.Reviews.includes('PDF_Error'), 'PDF_Error column auto-added on Reviews');

  const p1 = h.ctx.programViewData('');
  assert.equal(p1.reviews.length, 1);
  const rev = p1.reviews[0];
  assert.equal(rev.status, 'PDF_GENERATING');
  assert.equal(rev.pdfFileId, '');
  assert.match(rev.pdfError, /Drive quota exceeded/);
  assert.equal(rev.acknowledged, true);
  assert.equal(rev.studentResponse, 'Thank you!');
  assert.equal(rev.meetGpc, true);
  assert.ok(p1.dates && p1.dates.lettersRelease);

  // Alternate reviewer is refused on GPC's non-recused student
  h.setUser(ALT);
  assert.throws(() => h.ctx.retryReviewPdf('AR-1'), /recusal/);

  // GPC retries once Drive works
  h.setUser(GPC);
  h.setFailReviewPdf(false);
  const retried = h.ctx.retryReviewPdf('AR-1');
  assert.equal(retried.ok, true);
  assert.match(retried.pdfFileId, /^PDF-/);

  const p2 = h.ctx.programViewData('');
  assert.equal(p2.reviews[0].status, 'COMPLETED');
  assert.equal(p2.reviews[0].pdfFileId, retried.pdfFileId);
  assert.equal(p2.reviews[0].pdfError, '');
  assert.ok(p2.reviews[0].pdfUrl.includes(retried.pdfFileId));
});

/* ---------- 4. Page helper tests: Steppers, Next Step, Handoffs, Outcomes ---------- */

function extractScript(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, 'script block found');
  return m[1];
}

function evalPageFunctions(html, fnNames, extras) {
  const script = extractScript(html);
  const snippets = fnNames.map(name => {
    const start = script.indexOf('  function ' + name + '(');
    assert.ok(start !== -1, 'function ' + name + ' found');
    const end = script.indexOf('\n  }\n', start);
    assert.ok(end !== -1, 'end of ' + name + ' found');
    return script.slice(start, end + 5);
  }).join('\n');
  const ctx = Object.assign({
    esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    nl2br: s => String(s == null ? '' : s).replace(/\n/g, '<br>'),
    uwHumanStatus: c => ({ COMPLETED: 'Completed', PROGRAM_PENDING: 'Needs decision', STUDENT_ACK_PENDING: 'Awaiting student sign-off', PDF_GENERATING: 'Generating PDF', ESCALATED: 'Escalated', STUDENT_PENDING: 'Waiting on student', ADVISOR_PENDING: 'Waiting on advisor', ANNUAL: 'Annual Review', PHD: 'PhD' }[c] || c),
    recordHtml: () => '<p>Summary</p>',
    q: () => 'AUT2026',
    ACTIVE_SECTION: 'comments',
    CFG: null,
    DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: [] },
    PROGRAM_STATUS_LOCAL: { EXEMPT: 'Exempt', ON_LEAVE: 'On leave' },
    VERDICT_LABELS: { resolved: 'Resolved', continuing: 'Continuing', escalate: 'Escalate' },
    REQUEST_STATUS: { NOT_STARTED: 'Not sent', SENT: 'Invited', DRAFT: 'Draft saved', SUBMITTED: 'Submitted', NOT_MY_COURSE: 'Not my course', REISSUED: 'Re-sent', CLOSED: 'Closed' },
    CHECKS: ['Check 1']
  }, extras || {});
  vm.createContext(ctx);
  vm.runInContext(snippets + '\nthis.api = { ' + fnNames.join(', ') + ' };', ctx);
  return ctx.api;
}

test('AS4: Roster stepper, next-step card, and role-aware hand-off card (Launch task Q4)', () => {
  const api = evalPageFunctions(rosterHtml, ['isLinkHidden', 'rosterState', 'rosterCurrentStep', 'rosterStepModel', 'rosterNextStep', 'rosterHandoffDue', 'renderRosterHandoff']);
  const noStudents = api.rosterNextStep({ studentCount: 0, requests: [], quarterLabel: 'Autumn 2026' });
  assert.match(noStudents.heading, /load the student roster/i);

  const readyLaunch = api.rosterNextStep({
    studentCount: 40, quarter: 'AUT2026', quarterLabel: 'Autumn 2026', launchOpen: true,
    requests: [{ status: 'NOT_STARTED', emails: 'prof@uw.edu', missing: [] }]
  });
  assert.match(readyLaunch.heading, /launch course feedback/i);

  const submitted = api.rosterNextStep({
    studentCount: 40, quarter: 'AUT2026', quarterLabel: 'Autumn 2026', launchOpen: true,
    requests: [{ status: 'SUBMITTED', emails: 'prof@uw.edu', missing: [] }]
  });
  assert.match(submitted.heading, /review submitted comments on Release/i);
  assert.ok(submitted.href.includes('?view=release&q=AUT2026'));

  // Hidden links for Graduate Program Advisor (cannot open release or program)
  let handoffHtml = '';
  const gpaApi = evalPageFunctions(rosterHtml, ['isLinkHidden', 'rosterState', 'rosterStepModel', 'rosterHandoffDue', 'renderRosterHandoff'], {
    DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: ['release', 'program'] },
    document: { getElementById: () => ({ set innerHTML(v) { handoffHtml = v; } }) }
  });
  gpaApi.renderRosterHandoff('AUT2026');
  assert.ok(!handoffHtml.includes('?view=release'), 'Release link hidden for Graduate Program Advisor');
  assert.ok(!handoffHtml.includes('?view=program'), 'Annual Review link hidden for Graduate Program Advisor');
  assert.ok(handoffHtml.includes('MyAnthGrad task Q4') && handoffHtml.includes('section=courseFeedback'));
});

const RELEASE_FNS = ['isLinkHidden', 'sameFeedbackYear', 'plural', 'releaseState', 'releaseCurrentStep', 'releaseStepModel', 'releaseNextStep', 'releaseHandoffDue', 'renderReleaseHandoff', 'invitedText'];

test('AS4: Release stepper, next-step card, and hand-off card prioritize PDFs, checks, release, follow-ups, and missing pages', () => {
  const api = evalPageFunctions(releaseHtml, RELEASE_FNS);
  const failedPdf = api.releaseNextStep({
    quarterLabel: 'Autumn 2026', comments: [], followups: [], notSubmitted: [],
    records: [{ id: 'REC-1', released: true, pdfFileId: '', pdfError: 'Drive error' }]
  });
  assert.equal(failedPdf.kind, 'bad');
  assert.match(failedPdf.heading, /retry missing PDF/i);

  const needsCheck = api.releaseNextStep({
    quarterLabel: 'Autumn 2026', comments: [{ status: 'SUBMITTED', released: false }], followups: [], records: [], notSubmitted: []
  });
  assert.equal(needsCheck.cfilter, 'needs_check');

  const waitingInstructors = api.releaseNextStep({
    quarterLabel: 'Autumn 2026', comments: [], followups: [], records: [],
    requestSummary: { total: 1, submitted: 0, notSubmitted: 1 },
    notSubmitted: [{ offering: 'ANTH 501 A', status: 'SENT' }]
  });
  assert.equal(waitingInstructors.sec, 'missing');
  assert.match(waitingInstructors.text, /1 course page has not been submitted/);

  // Alternate reviewer sees no Roster or Launch links in hand-off
  let handoffHtml = '';
  const altApi = evalPageFunctions(releaseHtml, RELEASE_FNS, {
    DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: ['roster', 'launch'] },
    document: { getElementById: () => ({ set innerHTML(v) { handoffHtml = v; } }) }
  });
  altApi.renderReleaseHandoff('AUT2026');
  assert.ok(!handoffHtml.includes('?view=roster'));
  assert.ok(!handoffHtml.includes('MyAnthGrad task Q4'));
  assert.ok(handoffHtml.includes('?view=program'));
});

test('AS4: Annual Review renders outcome detail on non-pending cards, collapsed letter, honest PDF failure, and Launch task A7 hand-off', () => {
  const api = evalPageFunctions(programHtml, [
    'isLinkHidden', 'programStatusLabel', 'statusActionLabel', 'verdictLabel',
    'programState', 'programCurrentStep', 'programStepModel', 'programNextStep', 'programHandoffDue',
    'renderProgramHandoff', 'statusPillClass', 'retryPdfConfirm', 'renderNonPendingOutcome', 'card'
  ]);
  assert.equal(api.programStatusLabel('EXEMPT'), 'Exempt');
  assert.equal(api.statusActionLabel('none'), 'None');
  assert.equal(api.verdictLabel('continuing'), 'Continuing');

  // Completed card with PDF, meeting request, response, Alert sent date, and collapsed letter
  const completedCard = api.card({
    reviewId: 'AR-1', type: 'ANNUAL', program: 'PHD', student: 'Sample Student', subfield: 'Archaeology',
    year: 3, status: 'COMPLETED', due: '2027-06-15', recommendedRating: 'Satisfactory with concerns',
    accomplishments: 'Published paper.', finalRating: 'Satisfactory with concerns', statusAction: 'Alert',
    alertQuarter: 'AUT2027', alertSentDate: '2027-09-25', overrideReason: '', timeLimitDecision: '',
    letterText: 'Dear Sample,\n\nFull letter text here.', acknowledged: true, studentAckSignature: 'Sample Student',
    studentResponse: 'I have read the letter.', meetGpc: true,
    pdfFileId: 'PDF-99', pdfUrl: 'https://drive.google.com/file/d/PDF-99/view', pdfError: '',
    flags: [], milestoneDeterminations: [], actionItems: [], developmentAreas: [], concerns: {}
  }, true);
  assert.ok(completedCard.includes('Final: Satisfactory with concerns'));
  assert.ok(completedCard.includes('Requested GPC meeting'));
  assert.ok(completedCard.includes('PDF archived'));
  assert.ok(completedCard.includes('sent 2027-09-25'));
  assert.ok(completedCard.includes('<details class="prog-disclosure"><summary>Official letter (click to read)</summary>'));
  assert.ok(completedCard.includes('I have read the letter.'));
  assert.ok(completedCard.includes('Open archived Annual Review PDF'));

  // Stuck PDF_GENERATING card shows honest PDF error and Retry PDF button
  const failedCard = api.card({
    reviewId: 'AR-2', type: 'ANNUAL', program: 'PHD', student: 'Other Student', subfield: 'Bio',
    year: 2, status: 'PDF_GENERATING', due: '2027-06-15', finalRating: 'Satisfactory', statusAction: 'none',
    letterText: 'Dear Other,', acknowledged: true, pdfFileId: '', pdfUrl: '', pdfError: 'Drive timeout',
    flags: [], milestoneDeterminations: [], actionItems: [], developmentAreas: [], concerns: {}
  }, true);
  assert.ok(failedCard.includes('PDF failed'));
  assert.ok(failedCard.includes('PDF generation failed:'));
  assert.ok(failedCard.includes('Drive timeout'));
  assert.ok(failedCard.includes('data-retry-pdf="AR-2"'));

  // Next step puts failed PDF first
  const ns = api.programNextStep({ year: 2027, reviews: [{ reviewId: 'AR-2', status: 'PDF_GENERATING', pdfFileId: '', pdfError: 'Drive timeout' }] }, []);
  assert.equal(ns.kind, 'bad');
  assert.match(ns.heading, /retry failed PDF/i);

  // Hand-off links back to Launch task A7
  let handoffHtml = '';
  const hApi = evalPageFunctions(programHtml, ['isLinkHidden', 'programState', 'programHandoffDue', 'renderProgramHandoff'], {
    DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: [] },
    document: { getElementById: () => ({ set innerHTML(v) { handoffHtml = v; } }) }
  });
  hApi.renderProgramHandoff();
  assert.ok(handoffHtml.includes('MyAnthGrad task A7') && handoffHtml.includes('section=annualGradReview'));
  assert.ok(handoffHtml.includes('?view=release&amp;tab=records'));
});

/* ---------- 5. Wave AR wording check across Roster, Release, Annual Review ---------- */

test('AS4: Roster, Release and Annual Review use agreed page names, plain wording, and expanded GPC on first use', () => {
  assert.ok(rosterHtml.includes('<h1>Roster <span id="hdrQuarterBadge"'));
  assert.ok(releaseHtml.includes('<h1>Release</h1>'));
  assert.ok(programHtml.includes('<h1>Annual Review</h1>'));

  assert.ok(rosterHtml.includes('<header class="uw-page-hdr">'));
  assert.ok(releaseHtml.includes('<header class="uw-page-hdr">'));
  assert.ok(programHtml.includes('<header class="uw-page-hdr">'));

  ['Students sheet', 'Instructors sheet', 'Launch Hub', 'Unified Student Profile', 'Refresh the list'].forEach(bad => {
    assert.ok(!rosterHtml.includes(bad), 'Roster should not contain: ' + bad);
  });
  ['Load Quarter', 'Save synthesis', 'The PDF for this Course Feedback Record has been generated'].forEach(bad => {
    assert.ok(!releaseHtml.includes(bad), 'Release should not contain: ' + bad);
  });
  ['Program Stage and Calibration', 'past cycles', 'review cycle', 'Save Draft'].forEach(bad => {
    assert.ok(!programHtml.includes(bad), 'Annual Review should not contain: ' + bad);
  });
  assert.ok(!securitySrc.includes('Graduate Student Administrator'));
  assert.ok(!reviewsSrc.includes('dates in CoreDates.gs. Use'));
  assert.ok(!courseFeedbackSrc.includes('Config.gs (CF_QUARTERS_ON)'));
  assert.ok(!rosterImportSrc.includes('DEPARTMENT_DIRECTORY_URL in Config.gs'));
  assert.ok(read('Styles.html').includes('button.uw-tab.is-active:hover:not(:disabled) { background: var(--theme); color: #fff;'), 'active tab keeps contrast on hover');
});

/* ---------- 6. Review fixes: ticks from the chosen quarter's own data, the calendar, invited dates ---------- */

const RELEASED = { status: 'RELEASED', released: true };
const CHECKED = { status: 'CHECKED', released: false };
const RETURNED = { status: 'RETURNED', released: false };
const ALL_IN = { total: 3, submitted: 3, notSubmitted: 0 };
const ONE_OUT = { total: 3, submitted: 2, notSubmitted: 1 };

function stepByNum(steps, num) {
  return Array.from(steps).filter(s => s.num === num)[0];
}

test('AS4 fix: last year\'s released records do not tick Yearly Records for this year\'s quarter', () => {
  const api = evalPageFunctions(releaseHtml, RELEASE_FNS);
  const lastYearOnly = api.releaseStepModel({
    quarter: 'AUT2026', recordYear: 'SPR2026–WIN2027', requestSummary: ALL_IN, comments: [RELEASED],
    records: [{ year: 'SPR2025–WIN2026', released: true, pdfFileId: 'PDF-1' }]
  });
  assert.equal(stepByNum(lastYearOnly, 4).done, false, 'a prior year\'s records must not tick the step');
  assert.equal(stepByNum(lastYearOnly, 4).meta, 'Not assembled yet');
  assert.equal(stepByNum(lastYearOnly, 4).current, true, 'with the quarter released, yearly records are what is left');

  const thisYearDone = api.releaseStepModel({
    quarter: 'AUT2026', recordYear: 'SPR2026–WIN2027', requestSummary: ALL_IN, comments: [RELEASED],
    records: [{ year: 'SPR2026-WIN2027', released: true, pdfFileId: 'PDF-2' }]
  });
  assert.equal(stepByNum(thisYearDone, 4).done, true, 'a hyphen in the saved year still matches');
  assert.equal(Array.from(thisYearDone).filter(s => s.current).length, 0, 'when all four steps are done, none is current');

  const missingPdf = api.releaseStepModel({
    quarter: 'AUT2026', recordYear: 'SPR2026–WIN2027', requestSummary: ALL_IN, comments: [RELEASED],
    records: [{ year: 'SPR2026–WIN2027', released: true, pdfFileId: '' }]
  });
  assert.equal(stepByNum(missingPdf, 4).done, false, 'a released record with no PDF is not complete');
  assert.match(stepByNum(missingPdf, 4).meta, /1 PDF missing/);
});

test('AS4 fix: the Release stepper comes from saved data only, never from the open tab', () => {
  const script = extractScript(releaseHtml);
  ['releaseState', 'releaseCurrentStep', 'releaseStepModel'].forEach(name => {
    const start = script.indexOf('  function ' + name + '(');
    const body = script.slice(start, script.indexOf('\n  }\n', start));
    assert.ok(!body.includes('ACTIVE_SECTION'), name + ' must not read the open tab');
  });
  const data = { quarter: 'AUT2026', recordYear: 'SPR2026–WIN2027', requestSummary: ONE_OUT, comments: [], records: [] };
  const onComments = evalPageFunctions(releaseHtml, RELEASE_FNS, { ACTIVE_SECTION: 'comments' }).releaseStepModel(data);
  const onRecords = evalPageFunctions(releaseHtml, RELEASE_FNS, { ACTIVE_SECTION: 'records' }).releaseStepModel(data);
  assert.deepEqual(JSON.parse(JSON.stringify(onRecords)), JSON.parse(JSON.stringify(onComments)));
  assert.equal(stepByNum(onRecords, 2).current, true, 'pages outstanding and nothing to check: collecting is current');
  assert.equal(stepByNum(onRecords, 3).done, false);
});

test('AS4 fix: Review & Release is ticked only when every page is in and every comment is released', () => {
  const api = evalPageFunctions(releaseHtml, RELEASE_FNS);
  const pagesOut = api.releaseStepModel({ quarter: 'AUT2026', requestSummary: ONE_OUT, comments: [RELEASED, RELEASED], records: [] });
  assert.equal(stepByNum(pagesOut, 3).done, false, 'more comments can still arrive');
  assert.equal(stepByNum(pagesOut, 2).done, false);
  assert.equal(stepByNum(pagesOut, 2).meta, '2 of 3 submitted');
  const allIn = api.releaseStepModel({ quarter: 'AUT2026', requestSummary: ALL_IN, comments: [RELEASED, RELEASED], records: [] });
  assert.equal(stepByNum(allIn, 3).done, true);
  assert.equal(stepByNum(allIn, 3).meta, '2 of 2 released');
});

test('AS4 fix: before release day the next step waits on instructors; on release day it asks for the release', () => {
  const api = evalPageFunctions(releaseHtml, RELEASE_FNS);
  const base = {
    quarter: 'AUT2026', quarterLabel: 'Autumn 2026', releaseDate: 'Friday 8 January 2027', dueLong: 'Friday 18 December 2026',
    window: { due: '2026-12-18', release: '2027-01-08' }, followups: [], records: [],
    notSubmitted: [{ offering: 'ANTH 501 A', status: 'SENT' }]
  };

  const early = api.releaseNextStep(Object.assign({}, base, { todayIso: '2026-12-10', requestSummary: ONE_OUT, comments: [CHECKED, CHECKED] }));
  assert.match(early.heading, /Waiting on instructors/);
  assert.equal(early.sec, 'missing');
  assert.equal(early.kind, 'ok');
  assert.match(early.text, /1 course page is not submitted yet/);
  assert.match(early.text, /2 comments are checked so far/);
  assert.match(early.text, /Release is planned for Friday 8 January 2027/);
  assert.ok(!/ready to release/i.test(early.heading + early.text), 'no release is asked for before release day while pages are owed');

  const pastDue = api.releaseNextStep(Object.assign({}, base, { todayIso: '2026-12-22', requestSummary: ONE_OUT, comments: [CHECKED] }));
  assert.equal(pastDue.kind, 'warn', 'past the due date the wait is a warning');

  const returnedOnly = api.releaseNextStep(Object.assign({}, base, { todayIso: '2026-12-10', requestSummary: ALL_IN, notSubmitted: [], comments: [CHECKED, RETURNED] }));
  assert.match(returnedOnly.heading, /Waiting on instructors/);
  assert.equal(returnedOnly.cfilter, 'returned');
  assert.match(returnedOnly.text, /1 returned comment is not revised yet/);

  const allInEarly = api.releaseNextStep(Object.assign({}, base, { todayIso: '2026-12-20', requestSummary: ALL_IN, notSubmitted: [], comments: [CHECKED, CHECKED] }));
  assert.match(allInEarly.heading, /Ready to release Autumn 2026 comments/);
  assert.match(allInEarly.text, /Release is planned for Friday 8 January 2027/);
  assert.equal(allInEarly.focusId, 'release');

  const releaseDay = api.releaseNextStep(Object.assign({}, base, { todayIso: '2027-01-08', requestSummary: ONE_OUT, comments: [CHECKED, RETURNED] }));
  assert.match(releaseDay.heading, /Next step: release Autumn 2026 comments/);
  assert.equal(releaseDay.kind, 'warn');
  assert.match(releaseDay.text, /1 comment is checked and ready/);
  assert.match(releaseDay.text, /1 returned comment is still unrevised and will go to the student only/);
  assert.match(releaseDay.text, /1 course page is still not submitted/);

  const checkFirst = api.releaseNextStep(Object.assign({}, base, { todayIso: '2027-01-08', requestSummary: ONE_OUT, comments: [CHECKED, { status: 'SUBMITTED', released: false }] }));
  assert.equal(checkFirst.cfilter, 'needs_check', 'an unchecked comment always comes first');
});

test('AS4 fix: the Release hand-off is due whenever the quarter is fully released, and says where to go', () => {
  const done = { quarter: 'AUT2026', quarterLabel: 'Autumn 2026', recordYear: 'SPR2026–WIN2027', requestSummary: ALL_IN, comments: [RELEASED], followups: [], records: [], notSubmitted: [] };
  const api = evalPageFunctions(releaseHtml, RELEASE_FNS);
  const step = api.releaseNextStep(done);
  assert.match(step.heading, /All Autumn 2026 comments are released/);
  assert.match(step.text, /MyAnthGrad task Q4/);
  assert.ok(step.href.includes('?view=launch&section=courseFeedback'));
  assert.equal(api.releaseHandoffDue(done).due, true);
  assert.equal(api.releaseHandoffDue(Object.assign({}, done, { requestSummary: ONE_OUT })).due, false, 'not due while a page is outstanding');

  let html = '';
  const boxApi = evalPageFunctions(releaseHtml, RELEASE_FNS, { document: { getElementById: () => ({ set innerHTML(v) { html = v; } }) } });
  boxApi.renderReleaseHandoff('AUT2026', done);
  assert.ok(html.includes('Hand-off due:') && html.includes('is-due'));
  boxApi.renderReleaseHandoff('AUT2026', Object.assign({}, done, { comments: [CHECKED] }));
  assert.ok(!html.includes('Hand-off due:'), 'no hand-off while a comment is unreleased');

  // An alternate reviewer cannot open Launch: the card still says the quarter is finished, with no link to it.
  const altApi = evalPageFunctions(releaseHtml, RELEASE_FNS, { DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: ['roster', 'launch'] } });
  const altStep = altApi.releaseNextStep(done);
  assert.ok(!altStep.href, 'no link to a page the reader cannot open');
  assert.ok(!/MyAnthGrad task Q4/.test(altStep.text));

  // With the year's records released too, the hand-off points at Annual Review.
  const withRecords = Object.assign({}, done, { records: [{ year: 'SPR2026–WIN2027', released: true, pdfFileId: 'PDF-1' }] });
  assert.ok(api.releaseNextStep(withRecords).href.includes('?view=program'));
});

test('AS4 fix: who has not submitted shows the day each page was invited, or says it was not saved', () => {
  const api = evalPageFunctions(releaseHtml, RELEASE_FNS);
  assert.equal(api.invitedText({ status: 'SENT', invitedLong: 'Monday 7 December 2026' }), 'Monday 7 December 2026');
  assert.equal(api.invitedText({ status: 'SENT', invitedLong: '' }), 'Date not saved');
  assert.equal(api.invitedText({ status: 'NOT_STARTED', invitedLong: '' }), 'Not invited yet');
  assert.ok(releaseHtml.includes('<th>Invited</th>'));

  const h = makeHarness({ user: GPC });
  h.addRow('Students', { Email: STU_GEN, Name: 'General Student', Program: 'PHD', Advisor_Emails: ADV_OTHER, Status: 'ACTIVE' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STU_GEN, Request_Key: 'K1', Exclusion_Reason: '' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STU_GEN, Request_Key: 'K2', Exclusion_Reason: '' });
  h.addRow('Feedback_Requests', { Request_ID: 'R1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 501 A', Status: 'SENT', Due_Date: '2026-12-18', Sent_At: '2026-12-07T17:00:00.000Z' });
  h.addRow('Feedback_Requests', { Request_ID: 'R2', Request_Key: 'K2', Quarter: 'AUT2026', Offering: 'ANTH 502 A', Status: 'SENT', Due_Date: '2026-12-18', Sent_At: '' });
  const d = h.ctx.releasePageData('AUT2026');
  const byOffering = {};
  Array.from(d.notSubmitted).forEach(m => { byOffering[m.offering] = m; });
  assert.equal(byOffering['ANTH 501 A'].invitedDate, '2026-12-07');
  assert.ok(byOffering['ANTH 501 A'].invitedLong.includes('2026'), 'the saved day is given in words');
  assert.equal(byOffering['ANTH 502 A'].invitedDate, '', 'a page sent before the day was saved has no date');
  assert.equal(d.recordYear, 'SPR2026–WIN2027');
  assert.ok(d.dueLong);
});

test('AS4 fix: the feedback year for a quarter, and the Sent_At column, are worked out safely', () => {
  const h = makeHarness({ user: GPC });
  assert.equal(h.ctx.feedbackYearForQuarter_('SPR2026'), 'SPR2026–WIN2027');
  assert.equal(h.ctx.feedbackYearForQuarter_('SUM2026'), 'SPR2026–WIN2027');
  assert.equal(h.ctx.feedbackYearForQuarter_('AUT2026'), 'SPR2026–WIN2027');
  assert.equal(h.ctx.feedbackYearForQuarter_('WIN2027'), 'SPR2026–WIN2027');
  assert.equal(h.ctx.feedbackYearForQuarter_('SPR2027'), 'SPR2027–WIN2028');
  assert.equal(h.ctx.feedbackYearForQuarter_('nonsense'), '');

  // A spreadsheet made before this version has no Sent_At column: it is added once, at the end.
  h.headers.Feedback_Requests = h.headers.Feedback_Requests.filter(c => c !== 'Sent_At');
  assert.equal(h.ctx.ensureSentAtColumn_(), true);
  assert.equal(h.headers.Feedback_Requests[h.headers.Feedback_Requests.length - 1], 'Sent_At');
  assert.equal(h.ctx.ensureSentAtColumn_(), true);
  assert.equal(h.headers.Feedback_Requests.filter(c => c === 'Sent_At').length, 1, 'never added twice');

  // If the column cannot be added, sending still goes ahead without the date.
  h.ctx.ensureSheetColumns_ = () => { throw new Error('protected range'); };
  assert.equal(h.ctx.ensureSentAtColumn_(), false);
  assert.ok(courseFeedbackSrc.includes('if (canSaveSentDate) sentFields.Sent_At = nowIso_();'));
  assert.ok(courseFeedbackSrc.includes('Reminder_Count: reminderCount, Sent_At: nowIso_(), Created_At: nowIso_() }]);'));
});

test('AS4 fix: Roster ticks Review & Release and Yearly Records from the saved counts', () => {
  const h = makeHarness({ user: GPC });
  h.addRow('Course_Feedback', { Feedback_ID: 'F1', Quarter: 'AUT2026', Student_Email: STU_GEN, Status: 'RELEASED', Released_At: '2027-01-08T10:00:00.000Z' });
  h.addRow('Course_Feedback', { Feedback_ID: 'F2', Quarter: 'AUT2026', Student_Email: STU_GEN, Status: 'SUBMITTED', Released_At: '' });
  h.addRow('Course_Feedback', { Feedback_ID: 'F3', Quarter: 'AUT2026', Student_Email: STU_GEN, Status: 'DRAFT', Released_At: '' });
  h.addRow('Course_Feedback', { Feedback_ID: 'F4', Quarter: 'WIN2026', Student_Email: STU_GEN, Status: 'RELEASED', Released_At: '2026-04-01T10:00:00.000Z' });
  h.addRow('Feedback_Records', { Record_ID: 'REC-1', Student_Email: STU_GEN, Feedback_Year: 'SPR2026–WIN2027', Released_At: '2027-04-09T10:00:00.000Z', PDF_File_ID: '' });
  h.addRow('Feedback_Records', { Record_ID: 'REC-0', Student_Email: STU_GEN, Feedback_Year: 'SPR2025–WIN2026', Released_At: '2026-04-10T10:00:00.000Z', PDF_File_ID: 'PDF-0' });
  const progress = h.ctx.courseFeedbackProgress_('AUT2026');
  assert.equal(progress.comments, 2, 'drafts and other quarters are not counted');
  assert.equal(progress.needsCheck, 1);
  assert.equal(progress.unreleased, 1);
  assert.equal(progress.records, 1, 'only the year this quarter belongs to');
  assert.equal(progress.recordsMissingPdf, 1);
  assert.ok(rosterImportSrc.includes('feedbackProgress: courseFeedbackProgress_(q),'));

  const api = evalPageFunctions(rosterHtml, ['rosterState', 'rosterCurrentStep', 'rosterStepModel', 'rosterHandoffDue']);
  const submittedPages = [{ status: 'SUBMITTED', emails: 'prof@uw.edu', missing: [] }, { status: 'SUBMITTED', emails: 'prof2@uw.edu', missing: [] }];
  const notReleased = api.rosterStepModel({ studentCount: 40, quarter: 'AUT2026', requests: submittedPages, feedbackProgress: { comments: 2, unreleased: 1, needsCheck: 1, records: 0 } });
  assert.equal(stepByNum(notReleased, 2).done, true);
  assert.equal(stepByNum(notReleased, 3).done, false);
  assert.equal(stepByNum(notReleased, 3).current, true);
  assert.equal(stepByNum(notReleased, 3).meta, '1 of 2 released');

  const released = api.rosterStepModel({ studentCount: 40, quarter: 'AUT2026', requests: submittedPages, feedbackProgress: { comments: 2, unreleased: 0, needsCheck: 0, records: 0 } });
  assert.equal(stepByNum(released, 3).done, true);
  assert.equal(stepByNum(released, 4).done, false);
  assert.equal(stepByNum(released, 4).current, true);
  assert.equal(stepByNum(released, 4).meta, 'Not assembled yet');

  const allDone = api.rosterStepModel({ studentCount: 40, quarter: 'AUT2026', requests: submittedPages, feedbackProgress: { comments: 2, unreleased: 0, needsCheck: 0, records: 5, recordsUnreleased: 0, recordsMissingPdf: 0 } });
  assert.equal(Array.from(allDone).filter(s => s.done).length, 4);
  assert.equal(Array.from(allDone).filter(s => s.current).length, 0);

  // The hand-off to Release is due as soon as every page is sent, and not before.
  const sentPages = [{ status: 'SENT', emails: 'prof@uw.edu', missing: [] }, { status: 'SUBMITTED', emails: 'prof2@uw.edu', missing: [] }];
  assert.equal(api.rosterHandoffDue({ studentCount: 40, requests: sentPages }).due, true);
  assert.match(api.rosterHandoffDue({ studentCount: 40, requests: sentPages }).text, /All 2 course pages are sent \(1 submitted so far\)/);
  const unsent = [{ status: 'NOT_STARTED', emails: 'prof@uw.edu', missing: [] }];
  assert.equal(api.rosterHandoffDue({ studentCount: 40, requests: unsent }).due, false);
});

test('AS4 fix: the Annual Review stepper counts this year\'s Annual Reviews only', () => {
  const api = evalPageFunctions(programHtml, ['isLinkHidden', 'programState', 'programCurrentStep', 'programStepModel', 'programNextStep', 'programHandoffDue']);
  const reviews = [
    { type: 'ANNUAL', status: 'COMPLETED', pdfFileId: 'PDF-1' },
    { type: 'ANNUAL', status: 'PROGRAM_PENDING' },
    { type: 'ANNUAL', status: 'ON_LEAVE' },
    { type: 'INTERIM', status: 'STUDENT_PENDING' },
    { type: 'INTERIM', status: 'ADVISOR_PENDING' }
  ];
  const steps = api.programStepModel({ year: 2027, reviews: reviews });
  assert.equal(stepByNum(steps, 1).meta, '2 of 2 submitted', 'check-ins and students on leave are not counted');
  assert.equal(stepByNum(steps, 1).done, true, 'a pending check-in does not hold back the annual step');
  assert.equal(stepByNum(steps, 3).current, true);
  assert.equal(stepByNum(steps, 3).meta, '1 of 2 decided');
  assert.equal(stepByNum(steps, 4).done, false);

  const allDone = { year: 2027, reviews: [{ type: 'ANNUAL', status: 'COMPLETED', pdfFileId: 'PDF-1' }, { type: 'ANNUAL', status: 'COMPLETED', pdfFileId: 'PDF-2' }] };
  const doneSteps = api.programStepModel(allDone);
  assert.equal(Array.from(doneSteps).filter(s => s.done).length, 4);
  assert.equal(Array.from(doneSteps).filter(s => s.current).length, 0);
  const handoff = api.programNextStep(allDone, []);
  assert.match(handoff.heading, /All Annual Reviews for 2027 are complete/);
  assert.match(handoff.text, /All 2 are signed off and archived\. Go back to MyAnthGrad task A7/);
  assert.ok(handoff.href.includes('?view=launch&section=annualGradReview'));

  // With a subfield chosen, part of the list is hidden, so the hand-off is not claimed.
  const filtered = Object.assign({}, allDone, { subfieldFilter: 'Archaeology' });
  assert.equal(api.programHandoffDue(filtered).due, false);
  assert.match(api.programNextStep(filtered, []).heading, /Nothing is waiting for you/);
});

test('AS4 fix: a letter awaiting sign-off shows its release date without opening, and Retry PDF asks first', () => {
  const api = evalPageFunctions(programHtml, [
    'isLinkHidden', 'programStatusLabel', 'statusActionLabel', 'verdictLabel', 'statusPillClass',
    'retryPdfConfirm', 'renderNonPendingOutcome', 'card'
  ]);
  const html = api.card({
    reviewId: 'AR-3', type: 'ANNUAL', program: 'PHD', student: 'Sample Student', subfield: 'Archaeology',
    year: 3, status: 'STUDENT_ACK_PENDING', due: '2027-06-18', stageStarted: '2027-06-04', finalRating: 'Satisfactory', statusAction: 'Notification',
    letterText: 'Dear Sample,', flags: [], milestoneDeterminations: [], actionItems: [], developmentAreas: [], concerns: {}
  }, false);
  const summary = html.slice(html.indexOf('<summary>'), html.indexOf('</summary>'));
  assert.ok(summary.includes('Final: Satisfactory'), 'rating in the closed card');
  assert.ok(summary.includes('Notification'), 'status action in the closed card');
  assert.ok(summary.includes('Letter released 2027-06-04'), 'release date in the closed card');

  const confirm = api.retryPdfConfirm({ student: 'Sample Student' });
  assert.match(confirm.message, /Sample Student/);
  assert.match(confirm.message, /the student, the advisor and the committee chair are emailed/);
  assert.equal(confirm.okText, 'Retry and Email');
  const script = extractScript(programHtml);
  const handler = script.slice(script.indexOf("if ((id = t.getAttribute('data-retry-pdf'))) {"));
  const askAt = handler.indexOf('uwConfirm(retryPdfConfirm(findReviewById(id)))');
  const callAt = handler.indexOf("call('retryReviewPdf', id)");
  assert.ok(askAt !== -1 && callAt > askAt, 'the confirmation comes before the server call');
  assert.ok(handler.slice(askAt, callAt).includes('if (!ok) return;'), 'cancelling sends nothing');
});

test('AS4 fix: the current Release step is a waiting check first, otherwise the first step not done', () => {
  const api = evalPageFunctions(releaseHtml, RELEASE_FNS);
  // Checked but not yet released, with pages still owed: collecting is current, as the next-step card says.
  const waiting = api.releaseStepModel({ quarter: 'AUT2026', requestSummary: ONE_OUT, comments: [CHECKED], records: [] });
  assert.equal(stepByNum(waiting, 2).current, true);
  assert.equal(stepByNum(waiting, 3).current, false);
  // A comment waiting for the check makes Review & Release current even while pages are owed.
  const toCheck = api.releaseStepModel({ quarter: 'AUT2026', requestSummary: ONE_OUT, comments: [CHECKED, { status: 'SUBMITTED', released: false }], records: [] });
  assert.equal(stepByNum(toCheck, 3).current, true);
  // Every page in and comments checked: Review & Release is current until they are released.
  const toRelease = api.releaseStepModel({ quarter: 'AUT2026', requestSummary: ALL_IN, comments: [CHECKED], records: [] });
  assert.equal(stepByNum(toRelease, 3).current, true);
  // Nothing imported for the quarter: Roster Setup is current and nothing is ticked.
  const empty = api.releaseStepModel({ quarter: 'AUT2026', requestSummary: { total: 0, submitted: 0, notSubmitted: 0 }, comments: [], records: [] });
  assert.equal(stepByNum(empty, 1).current, true);
  assert.equal(Array.from(empty).filter(s => s.done).length, 0);
});
