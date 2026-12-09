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
  const api = evalPageFunctions(rosterHtml, ['isLinkHidden', 'rosterStepModel', 'rosterNextStep', 'renderRosterHandoff']);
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
  const gpaApi = evalPageFunctions(rosterHtml, ['isLinkHidden', 'rosterStepModel', 'renderRosterHandoff'], {
    DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: ['release', 'program'] },
    document: { getElementById: () => ({ set innerHTML(v) { handoffHtml = v; } }) }
  });
  gpaApi.renderRosterHandoff('AUT2026');
  assert.ok(!handoffHtml.includes('?view=release'), 'Release link hidden for Graduate Program Advisor');
  assert.ok(!handoffHtml.includes('?view=program'), 'Annual Review link hidden for Graduate Program Advisor');
  assert.ok(handoffHtml.includes('Launch task Q4') && handoffHtml.includes('section=courseFeedback'));
});

test('AS4: Release stepper, next-step card, and hand-off card prioritize PDFs, checks, release, follow-ups, and missing pages', () => {
  const api = evalPageFunctions(releaseHtml, ['isLinkHidden', 'releaseStepModel', 'releaseNextStep', 'renderReleaseHandoff']);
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
    notSubmitted: [{ offering: 'ANTH 501 A', status: 'SENT' }]
  });
  assert.equal(waitingInstructors.sec, 'missing');
  assert.match(waitingInstructors.text, /1 course page has not been submitted/);

  // Alternate reviewer sees no Roster or Launch links in hand-off
  let handoffHtml = '';
  const altApi = evalPageFunctions(releaseHtml, ['isLinkHidden', 'renderReleaseHandoff'], {
    DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: ['roster', 'launch'] },
    document: { getElementById: () => ({ set innerHTML(v) { handoffHtml = v; } }) }
  });
  altApi.renderReleaseHandoff('AUT2026');
  assert.ok(!handoffHtml.includes('?view=roster'));
  assert.ok(!handoffHtml.includes('Launch task Q4'));
  assert.ok(handoffHtml.includes('?view=program'));
});

test('AS4: Annual Review renders outcome detail on non-pending cards, collapsed letter, honest PDF failure, and Launch task A7 hand-off', () => {
  const api = evalPageFunctions(programHtml, [
    'isLinkHidden', 'programStatusLabel', 'statusActionLabel', 'verdictLabel',
    'programStepModel', 'programNextStep', 'renderProgramHandoff', 'statusPillClass',
    'renderNonPendingOutcome', 'card'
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
  const hApi = evalPageFunctions(programHtml, ['isLinkHidden', 'renderProgramHandoff'], {
    DATA: { appUrl: 'https://example.test/gr/exec', taAppUrl: 'https://example.test/ta/exec', hiddenLinkIds: [] },
    document: { getElementById: () => ({ set innerHTML(v) { handoffHtml = v; } }) }
  });
  hApi.renderProgramHandoff();
  assert.ok(handoffHtml.includes('Launch task A7') && handoffHtml.includes('section=annualGradReview'));
  assert.ok(handoffHtml.includes('?view=release&amp;tab=records'));
});

/* ---------- 5. Wave AR wording check across Roster, Release, Annual Review ---------- */

test('AS4: Roster, Release and Annual Review use agreed page names, plain wording, and expanded GPC on first use', () => {
  assert.ok(rosterHtml.includes('<h1>Roster <span id="hdrQuarterBadge"'));
  assert.ok(releaseHtml.includes('<h1>Release</h1>'));
  assert.ok(programHtml.includes('<h1>Annual Review</h1>'));

  assert.ok(rosterHtml.includes('Graduate Program Coordinator (GPC)'));
  assert.ok(releaseHtml.includes('Graduate Program Coordinator (GPC)'));
  assert.ok(programHtml.includes('Graduate Program Coordinator (GPC)'));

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
