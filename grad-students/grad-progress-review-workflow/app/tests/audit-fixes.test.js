/* Regression tests for Section 7 audit MUSTFIX items (#1, #3, #5-#10) and Section 3 #7 prefill preservation.
   Run with:  node --test "grad-progress-review-workflow/app/tests/*.js" */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const APP = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(APP, f), 'utf8');
const plain = x => JSON.parse(JSON.stringify(x));

/* ---------- Full in-memory spreadsheet helper ---------- */

function makeSpreadsheetHarness(opts) {
  opts = opts || {};
  const env = {
    user: opts.user || '',
    today: opts.today || '2026-12-10',
    sent: [],
    events: [],
    logs: [],
    viewers: [],
    createdFiles: [],
    trashed: [],
    docParagraphs: [],
    props: {},
    cache: {},
    locksTaken: 0,
    locksReleased: 0,
    lockHook: null,
    ids: 0
  };

  function makeRange(data, row, col, nr, nc, sheetObj) {
    const api = {
      getValues() {
        const out = [];
        for (let i = 0; i < nr; i++) {
          const line = [];
          for (let j = 0; j < nc; j++) {
            const r = data[row - 1 + i] || [];
            line.push(r[col - 1 + j] === undefined ? '' : r[col - 1 + j]);
          }
          out.push(line);
        }
        return out;
      },
      getValue() { return api.getValues()[0][0]; },
      setValues(vals) {
        if (sheetObj && row + vals.length - 1 > sheetObj._maxRows) {
          throw new Error('Out of bounds: row ' + (row + vals.length - 1) + ' exceeds maxRows ' + sheetObj._maxRows);
        }
        vals.forEach((line, i) => {
          if (!data[row - 1 + i]) data[row - 1 + i] = [];
          line.forEach((v, j) => { data[row - 1 + i][col - 1 + j] = v; });
        });
        return proxy;
      },
      setValue(v) { return api.setValues([[v]]); },
      clearContent() {
        for (let i = 0; i < nr; i++) {
          if (!data[row - 1 + i]) continue;
          for (let j = 0; j < nc; j++) data[row - 1 + i][col - 1 + j] = '';
        }
        return proxy;
      },
      getNumberFormat() { return 'General'; },
      setNumberFormat() { return proxy; },
      setRichTextValue(rt) { return api.setValue(rt.text); }
    };
    const proxy = new Proxy(api, { get(t, p) { return p in t ? t[p] : () => proxy; } });
    return proxy;
  }

  function makeSheet(headers, initialMaxRows) {
    const data = [headers.slice()];
    const width = () => Math.max(1, ...data.map(r => r.length));
    const api = {
      data: data,
      _maxRows: initialMaxRows || 1000,
      insertedRows: 0,
      getMaxRows() { return api._maxRows; },
      insertRowsAfter(afterRow, howMany) {
        api._maxRows += howMany;
        api.insertedRows += howMany;
      },
      deleteRow(rowNum) {
        data.splice(rowNum - 1, 1);
        api._maxRows = Math.max(1, api._maxRows - 1);
      },
      getDataRange() { return makeRange(data, 1, 1, data.length, width(), api); },
      getLastRow() {
        for (let i = data.length - 1; i >= 0; i--) {
          if (data[i] && data[i].some(v => v !== '' && v !== null && v !== undefined)) return i + 1;
        }
        return 0;
      },
      getLastColumn() { return width(); },
      getRange(r, c, nr, nc) { return makeRange(data, r, c, nr || 1, nc || 1, api); },
      getRangeList() { return { setNumberFormat: () => {} }; },
      appendRow(r) { data.push(r.slice()); if (data.length > api._maxRows) api._maxRows = data.length; },
      setFrozenRows() {},
      setColumnWidths() {}
    };
    return api;
  }

  const ctx = {
    console: console,
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, fmt) => {
        const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
        if (fmt === 'yyyy-MM-dd') return parts;
        if (fmt === 'yyyyMMdd') return parts.replace(/-/g, '');
        return parts;
      },
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(s).digest()),
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64url'),
      DigestAlgorithm: { SHA_256: 'SHA_256' }
    },
    CacheService: { getScriptCache: () => ({ get: k => env.cache[k] || null, put: (k, v) => { env.cache[k] = v; } }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => (Object.prototype.hasOwnProperty.call(env.props, k) ? env.props[k] : null),
        setProperty: (k, v) => { env.props[k] = String(v); }
      })
    },
    Session: { getActiveUser: () => ({ getEmail: () => env.user }), getEffectiveUser: () => ({ getEmail: () => 'owner@uw.edu' }) },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => { env.locksTaken++; if (env.lockHook) env.lockHook(); },
        tryLock: () => { env.locksTaken++; if (env.lockHook) env.lockHook(); return true; },
        releaseLock: () => { env.locksReleased++; }
      })
    },
    DocumentApp: {
      ParagraphHeading: { HEADING1: 'H1', HEADING2: 'H2', HEADING3: 'H3' },
      create: title => {
        const docId = 'doc-' + (++env.ids);
        const paras = [];
        env.docParagraphs.push({ docId, title, paras });
        return {
          getId: () => docId,
          getBody: () => ({
            appendParagraph: text => {
              const entry = { text: String(text), heading: null };
              paras.push(entry);
              return { setHeading: h => { entry.heading = h; return entry; } };
            }
          }),
          saveAndClose: () => {}
        };
      }
    },
    DriveApp: {
      getFolderById: () => ({
        createFile: blob => {
          const id = 'file-' + (++env.ids);
          const f = {
            id,
            name: blob._name || 'file.pdf',
            viewers: [],
            getId: () => id,
            getUrl: () => 'https://drive.example/' + id,
            addViewer: e => { f.viewers.push(e); env.viewers.push({ id, email: e }); }
          };
          env.createdFiles.push(f);
          return f;
        }
      }),
      getFileById: id => ({
        getAs: () => ({ setName(n) { this._name = n; return this; } }),
        getUrl: () => 'https://drive.example/' + id,
        setTrashed: v => { if (v) env.trashed.push(id); },
        addViewer: e => env.viewers.push({ id, email: e })
      })
    },
    GmailApp: { sendEmail: () => {} },
    ScriptApp: { getProjectTriggers: () => [] }
  };

  vm.createContext(ctx);
  const files = opts.files || [
    'Config.gs', 'Sheets.gs', 'CoreDates.gs', 'CoreStates.gs', 'CoreRecords.gs', 'CoreEmail.gs',
    'CoreRoster.gs', 'CoreDirectory.gs', 'Security.gs', 'Confidential.gs', 'PdfEngine.gs',
    'CourseFeedback.gs', 'Reviews.gs', 'RosterImport.gs', 'Metrics.gs', 'DeadLetterQueue.gs',
    'Alerting.gs', 'Automation.gs', 'Health.gs', 'WebApp.gs'
  ];
  files.forEach(f => vm.runInContext(read(f), ctx, { filename: f }));

  const schema = vm.runInContext('SCHEMA_', ctx);
  const sheets = {};
  Object.keys(schema).forEach(n => { sheets[n] = makeSheet(schema[n], opts.maxRows); });
  ['Audit_Log', 'Logs'].forEach(n => { sheets[n] = makeSheet(['x'], opts.maxRows); });
  sheets.Dead_Letter_Queue = makeSheet([
    'ID', 'Created_Timestamp', 'Action', 'Payload_JSON', 'Error_Message', 'Error_Stack',
    'Retry_Count', 'Max_Retries', 'Next_Retry_Timestamp', 'Status', 'Last_Attempt_Timestamp', 'Last_Attempt_Error'
  ], opts.maxRows);

  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = makeSheet(['x'], opts.maxRows)),
    getSpreadsheetTimeZone: () => 'America/Los_Angeles',
    setSpreadsheetTimeZone: () => {}
  };
  ctx.SpreadsheetApp = {
    openById: () => ss,
    flush: () => {},
    newRichTextValue: () => {
      const b = { text: '' };
      b.setText = t => { b.text = t; return b; };
      b.build = () => ({ text: b.text });
      return b;
    }
  };
  ctx.todayIso_ = () => env.today;
  ctx.nowIso_ = () => env.today + 'T12:00:00.000Z';
  ctx.logEvent_ = p => env.events.push(p);
  ctx.logError_ = (fn, msg, d) => env.logs.push({ level: 'ERROR', fn, msg, d });
  ctx.logWarn_ = (fn, msg, d) => env.logs.push({ level: 'WARN', fn, msg, d });
  ctx.logInfo_ = (fn, msg, d) => env.logs.push({ level: 'INFO', fn, msg, d });
  ctx.queryLogs_ = () => [];
  ctx.queryAuditLog_ = () => [];
  ctx.pruneOldLogs_ = () => 0;
  ctx.rawSendEmail_ = p => env.sent.push({ raw: true, p });
  ctx.sendTemplate_ = (id, to, first, params, ref) => {
    const out = ctx.renderEmailTemplate_(id, params, { firstName: first || 'Friend', gpcName: 'Ben Marwick', privacyUrl: 'https://p', reference: ref || id });
    env.sent.push({ id, to, first, params, ref, subject: out.subject, text: out.text, html: out.html });
    return out;
  };
  ctx.firstNameFor_ = () => 'Friend';
  ctx.appUrl_ = p => 'https://app/?' + Object.keys(p).map(k => k + '=' + p[k]).join('&');

  const newRequest = user => {
    env.user = user || '';
    vm.runInContext('TABLE_CACHE_ = {}; SHEET_CACHE_ = {}; SS_CACHE_ = null; CONF_SS_CACHE_ = null; HEADERS_CHECKED_ = {};', ctx);
  };
  const addRow = (name, obj) => { ctx.appendObjects_(name, [obj]); };
  const rows = name => { vm.runInContext('TABLE_CACHE_ = {}', ctx); return plain(ctx.readTable_(name)); };

  return { ctx, env, sheets, newRequest, addRow, rows };
}

const GPC = 'bmarwick@uw.edu';
const ADMIN = 'agp-advisor@uw.edu';
const ALT = 'csaulter@uw.edu';
const STUDENT = 'stu@uw.edu';
const ADV = 'adv@uw.edu';
const RANDOM_USER = 'random@uw.edu';
const FUTURE = '2099-01-01T00:00:00.000Z';

/* ---------- MUSTFIX #1: CV upload single-argument form ---------- */

test('MUSTFIX #1: Index.html puts hidden token in #cvform and calls uploadCv(form) with 1 arg; WebApp.gs accepts form object', () => {
  const html = read('Index.html');
  assert.match(html, /<form id="cvform"><input type="hidden" name="token" value="' \+ esc\(DATA\.token\) \+ '">/);
  assert.match(html, /\.uploadCv\(document\.getElementById\('cvform'\)\)/);
  assert.doesNotMatch(html, /\.uploadCv\(DATA\.token,/);

  const h = makeSpreadsheetHarness();
  const token = crypto.randomUUID();
  h.addRow('Students', { Email: STUDENT, Name: 'Sam Student', Preferred_First: 'Sam', Program: 'PHD', Advisor_Emails: ADV, Status: 'ACTIVE' });
  h.addRow('Reviews', { Review_ID: 'AR-1', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD', Student_Email: STUDENT, Advisor_Emails: ADV, Status: 'STUDENT_PENDING', Secure_Token: token, Token_Expiry: FUTURE });
  h.newRequest(STUDENT);
  const blob = { getBytes: () => [0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34], getContentType: () => 'application/pdf', setName() { return this; } };
  assert.equal(h.ctx.uploadCv({ token: token, cv: blob }), true);
  assert.equal(h.rows('Reviews')[0].CV_File_ID, 'file-1');
  assert.deepEqual(h.env.createdFiles[0].viewers, [ADV]);
});

/* ---------- MUSTFIX #2 (dedup insurance) ---------- */

test('activeStudentsForRequest_ deduplicates duplicate (Student_Email, Request_Key) enrollment rows', () => {
  const h = makeSpreadsheetHarness();
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '203', Section: 'A', Request_Key: 'K1', Exclusion_Reason: '' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '203', Section: 'A', Request_Key: 'K1', Exclusion_Reason: '' });
  const active = plain(h.ctx.activeStudentsForRequest_({ Request_Key: 'K1', Quarter: 'AUT2026' }));
  assert.equal(active.length, 1);
});

/* ---------- MUSTFIX #3: appendObjects_ expands maxRows ---------- */

test('MUSTFIX #3: appendObjects_ calls insertRowsAfter when maxRows is too small after deleteRow', () => {
  const h = makeSpreadsheetHarness({ maxRows: 3 });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: 'a@uw.edu' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: 'b@uw.edu' });
  // Simulate repeated deleteRow shrinking maxRows
  h.sheets.Enrollments.deleteRow(3);
  h.sheets.Enrollments.deleteRow(2);
  assert.equal(h.sheets.Enrollments.getMaxRows(), 1);
  // Now appending 3 rows must expand maxRows instead of throwing out-of-bounds
  h.ctx.appendObjects_('Enrollments', [
    { Quarter: 'AUT2026', Student_Email: 'c@uw.edu' },
    { Quarter: 'AUT2026', Student_Email: 'd@uw.edu' },
    { Quarter: 'AUT2026', Student_Email: 'e@uw.edu' }
  ]);
  assert.equal(h.sheets.Enrollments.insertedRows, 3);
  assert.equal(h.rows('Enrollments').length, 3);
});

/* ---------- MUSTFIX #5: Lock/cache races & LockService guards ---------- */

test('MUSTFIX #5: saveFeedbackPage invalidates Feedback_Requests after locking and sees concurrent NOT_MY_COURSE', () => {
  const h = makeSpreadsheetHarness();
  const token = crypto.randomUUID();
  h.addRow('Students', { Email: STUDENT, Name: 'Sam', Program: 'PHD', Status: 'ACTIVE' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '512', Request_Key: 'K1', Exclusion_Reason: '' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A', Instructor_Names: 'Adv', Instructor_Emails: ADV, Status: 'SENT', Secure_Token: token, Token_Expiry: FUTURE, Due_Date: '2026-12-18' });
  h.newRequest(ADV);
  // Prime cache, then mutate status while waiting for lock
  h.ctx.readTable_('Feedback_Requests');
  h.env.lockHook = () => {
    const col = h.sheets.Feedback_Requests.data[0].indexOf('Status');
    h.sheets.Feedback_Requests.data[1][col] = 'NOT_MY_COURSE';
    h.env.lockHook = null;
  };
  assert.throws(() => h.ctx.saveFeedbackPage(token, { students: { [STUDENT]: { contact: 'not_enough' } }, signature: 'Adv' }, true), /passed to another instructor/);
});

test('MUSTFIX #5: closeFollowup acquires lock and prevents double-click duplicate INTERIM creation', () => {
  const h = makeSpreadsheetHarness();
  h.addRow('Students', { Email: STUDENT, Name: 'Sam', Preferred_First: 'Sam', Program: 'PHD', Advisor_Emails: ADV, Status: 'ACTIVE' });
  h.addRow('Followups', { Followup_ID: 'FU-1', Feedback_ID: 'FB-1', Student_Email: STUDENT, Quarter: 'AUT2026', Opened_At: '2026-12-10', Handled_By: GPC, Status: 'OPEN' });
  h.newRequest(GPC);
  const id1 = h.ctx.closeFollowup('FU-1', 'Raised as an interim check-in', '2026-12-12', true);
  assert.ok(id1);
  assert.equal(h.env.locksTaken, 1);
  assert.equal(h.env.locksReleased, 1);
  assert.equal(h.rows('Reviews').filter(r => r.Type === 'INTERIM').length, 1);
  // Second click must throw and create no second interim
  assert.throws(() => h.ctx.closeFollowup('FU-1', 'Raised as an interim check-in', '2026-12-12', true), /already been recorded/);
  assert.equal(h.rows('Reviews').filter(r => r.Type === 'INTERIM').length, 1);
});

test('MUSTFIX #5: notMyCourse and reissueRequest use LockService and reject stale status', () => {
  const h = makeSpreadsheetHarness();
  const token = crypto.randomUUID();
  h.addRow('Feedback_Requests', { Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A', Instructor_Names: 'Adv', Instructor_Emails: ADV, Status: 'SENT', Secure_Token: token, Token_Expiry: FUTURE, Due_Date: '2026-12-18' });
  h.newRequest(ADV);
  h.ctx.notMyCourse(token, 'Other');
  assert.equal(h.env.locksTaken, 1);
  h.newRequest(ADMIN);
  h.ctx.reissueRequest('CF-1', 'other@uw.edu');
  assert.equal(h.env.locksTaken, 2);
  assert.throws(() => h.ctx.reissueRequest('CF-1', 'other@uw.edu'), /Not my course/);
});

/* ---------- MUSTFIX #6: Course Feedback Record PDF & Annual Review PDF Appendix ---------- */

test('MUSTFIX #6: releaseRecords builds PDF, saves PDF_File_ID, and generateReviewPdf_ appends Course Feedback Record appendix', () => {
  const h = makeSpreadsheetHarness({ today: '2027-04-10' });
  h.addRow('Students', { Email: STUDENT, Name: 'Sam Student', Preferred_First: 'Sam', Program: 'PHD', Advisor_Emails: ADV, Chair_Email: 'chair@uw.edu', Status: 'ACTIVE' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '512', Request_Key: 'K1', Exclusion_Reason: '' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A', Instructor_Names: 'Rowan,Bea', Instructor_Emails: 'rowan@uw.edu', Status: 'SUBMITTED' });
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-1', Request_ID: 'CF-1', Quarter: 'AUT2026', Student_Email: STUDENT, Course: 'ANTH 512',
    Instructor_Names: 'Rowan,Bea', Contact: 'enough', Rating_Written: 'Meeting', Rating_Discussion: 'Beyond',
    Rating_Literature: 'Meeting', Strength: 'Strong analysis.', Next_Step: 'Broaden comparative cases.',
    Status: 'RELEASED', Released_At: '2027-01-08T00:00:00Z'
  });
  // Unrevised STUDENT_ONLY comment must NOT appear in PDF
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-2', Request_ID: 'CF-2', Quarter: 'WIN2027', Student_Email: STUDENT, Course: 'ANTH 513',
    Instructor_Names: 'Stone,Cal', Contact: 'enough', Rating_Written: 'Approaching', Rating_Discussion: 'Approaching',
    Rating_Literature: 'Approaching', Strength: 'SECRET_STUDENT_ONLY_TEXT', Next_Step: 'Hidden next step',
    Status: 'STUDENT_ONLY', Released_At: '2027-04-09T00:00:00Z'
  });
  h.addRow('Feedback_Records', { Record_ID: 'REC-1', Student_Email: STUDENT, Feedback_Year: 'SPR2026–WIN2027', Coverage: '1 course', GPC_Synthesis: 'Consistent progress.' });

  h.newRequest(GPC);
  // Also tests MUSTFIX #10 dash normalization (ASCII hyphen matches en dash)
  const released = h.ctx.releaseRecords('SPR2026-WIN2027');
  assert.equal(released, 1);
  const recRow = h.rows('Feedback_Records')[0];
  assert.ok(recRow.PDF_File_ID, 'PDF_File_ID written to Feedback_Records');
  assert.ok(h.env.createdFiles[0].viewers.includes(STUDENT));
  assert.ok(h.env.createdFiles[0].viewers.includes(ADV));
  const cfDocText = h.env.docParagraphs[0].paras.map(p => p.text).join('\n');
  assert.match(cfDocText, /Strong analysis\./);
  assert.match(cfDocText, /Consistent progress\./);
  assert.equal(cfDocText.indexOf('SECRET_STUDENT_ONLY_TEXT'), -1, 'STUDENT_ONLY comment excluded from PDF');

  // Now generate an annual review PDF and verify appendix + actualMeetings + empty arrays skipped
  h.addRow('Reviews', {
    Review_ID: 'AR-2027', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD', Student_Email: STUDENT, Advisor_Emails: ADV, Chair_Email: 'chair@uw.edu',
    Status: 'PDF_GENERATING',
    Student_Payload: JSON.stringify({ research: 'Fieldwork done', actualMeetings: 4, publications: [], signatureName: 'Sam' }),
    Advisor_Payload: JSON.stringify({ accomplishments: 'Great work', developmentAreas: [], signatureName: 'Adv' }),
    Program_Payload: JSON.stringify({ finalRating: 'Satisfactory', letterText: 'Dear Sam' }),
    Response_Payload: JSON.stringify({ acknowledged: true, signatureName: 'Sam' })
  });
  h.newRequest(GPC);
  const pdf = h.ctx.generateReviewPdf_('AR-2027');
  assert.ok(pdf.id);
  const arParas = h.env.docParagraphs[1].paras.map(p => p.text);
  const arText = arParas.join('\n');
  assert.match(arText, /Appendix: Course Feedback Record/);
  assert.match(arText, /Strong analysis\./);
  assert.match(arText, /Advisor meetings this year/);
  assert.ok(arParas.includes('4'));
  assert.equal(arParas.includes('Publications and other outputs'), false, 'empty array publications omitted');
  assert.equal(arParas.includes('Areas for development'), false, 'empty array developmentAreas omitted');
  assert.equal(arText.indexOf('SECRET_STUDENT_ONLY_TEXT'), -1);
});

/* ---------- MUSTFIX #7: RosterPage missingEmails reload, check-in carryover/summary, Program.html ---------- */

test('MUSTFIX #7a: RosterPage.html renders c.missingEmails inside loadPages()', () => {
  const html = read('RosterPage.html');
  const loadStart = html.indexOf('function loadPages()');
  const loadEnd = html.indexOf('function loadReview()');
  const loadBody = html.slice(loadStart, loadEnd);
  assert.match(loadBody, /c\.missingEmails/);
  assert.match(loadBody, /missingForm\(missingEmails\)/);
});

test('MUSTFIX #7b: non-escalated check-ins carry forward INTERIM action items, email AR-14 to student, and expose read-only summary', () => {
  const h = makeSpreadsheetHarness({ today: '2027-01-15' });
  h.addRow('Students', { Email: STUDENT, Name: 'Sam MA', Preferred_First: 'Sam', Program: 'MA', Advisor_Emails: ADV, Status: 'ACTIVE' });
  const tok1 = crypto.randomUUID();
  h.addRow('Reviews', {
    Review_ID: 'IN-1', Cycle: 'AUT2026', Type: 'INTERIM', Program: 'MA', Student_Email: STUDENT, Advisor_Emails: ADV,
    Status: 'ADVISOR_PENDING', Due_Date: '2026-12-18', Secure_Token: tok1, Token_Expiry: FUTURE,
    Student_Payload: JSON.stringify({ research: 'Good autumn quarter.', signatureName: 'Sam' })
  });
  h.newRequest(ADV);
  const res = plain(h.ctx.saveReviewStage(tok1, {
    benchmarkProgress: 'Finished methods course.',
    milestoneDeterminations: [{ milestone: 'Required coursework', result: 'satisfied', reason: 'All completed' }],
    actionItems: [{ action: 'Draft thesis proposal', owner: 'student', due: '2027-03-01' }],
    verdict: 'continuing',
    signatureName: 'Dr. Adv'
  }, true));
  assert.equal(res.next, 'COMPLETED');

  // Student receives AR-14 without student name in subject
  const ar14 = h.env.sent.filter(m => m.id === 'AR-14');
  assert.equal(ar14.length, 1);
  assert.equal(ar14[0].to, STUDENT);
  assert.equal(ar14[0].subject.indexOf('Sam'), -1);
  assert.ok(ar14[0].subject.startsWith('[Grad Student MA Check-In] '));

  // Student can open the completed check-in summary link read-only, and cannot save to it
  const completedRow = h.rows('Reviews')[0];
  h.newRequest(STUDENT);
  const summary = plain(h.ctx.loadReview(completedRow.Secure_Token));
  assert.equal(summary.stage, 'summary');
  assert.equal(summary.readOnly, true);
  assert.equal(summary.advisor.benchmarkProgress, 'Finished methods course.');
  assert.equal(summary.advisor.actionItems[0].action, 'Draft thesis proposal');
  assert.deepEqual(summary.flags, []);
  assert.throws(() => h.ctx.saveReviewStage(completedRow.Secure_Token, { research: 'tamper' }, false), /read-only/);

  // Prior INTERIM action items carry forward via prefillStudent_ and createInterimReview_
  h.newRequest(GPC);
  const st = h.ctx.studentByEmail_(STUDENT);
  const pre = plain(h.ctx.prefillStudent_(st));
  assert.equal(pre.actionItemsProgress.length, 1);
  assert.equal(pre.actionItemsProgress[0].action, 'Draft thesis proposal');

  const id2 = h.ctx.createInterimReview_(st, 'IN-1', 3, false, GPC);
  const row2 = h.rows('Reviews').find(r => r.Review_ID === id2);
  assert.equal(JSON.parse(row2.Student_Payload).prefill.actionItemsProgress[0].action, 'Draft thesis proposal');
  assert.equal(JSON.parse(row2.Advisor_Payload).actionItems[0].action, 'Draft thesis proposal');
});

test('MUSTFIX #7c: programViewData and defaultLetter_ include check-in fields and pre-load calibrationNotes', () => {
  const h = makeSpreadsheetHarness({ today: '2027-05-01' });
  h.addRow('Students', { Email: STUDENT, Name: 'Sam', Preferred_First: 'Sam', Program: 'PHD', Subfield: 'Archaeology', Entry_Quarter: 'AUT2025', Advisor_Emails: ADV, Status: 'ACTIVE' });
  h.addRow('Reviews', {
    Review_ID: 'IN-ESC', Cycle: 'SPR2027', Type: 'INTERIM', Program: 'PHD', Student_Email: STUDENT, Advisor_Emails: ADV, Status: 'PROGRAM_PENDING',
    Advisor_Payload: JSON.stringify({
      benchmarkProgress: 'Chapter 1 drafted.',
      milestoneDeterminations: [{ milestone: 'Prospectus', result: 'not yet satisfied', reason: 'Pending revisions' }],
      actionItems: [{ action: 'Revise prospectus', owner: 'student', due: '2027-06-01' }],
      verdict: 'escalate'
    })
  });
  h.addRow('Confidential', { Review_ID: 'IN-ESC', Author_Role: 'program', Field: 'calibrationNotes', Text: 'Existing calibration note' });
  h.newRequest(GPC);
  const d = plain(h.ctx.programViewData(''));
  assert.equal(d.reviews.length, 1);
  assert.equal(d.reviews[0].verdict, 'escalate');
  assert.equal(d.reviews[0].benchmarkProgress, 'Chapter 1 drafted.');
  assert.equal(d.reviews[0].milestoneDeterminations[0].milestone, 'Prospectus');
  assert.equal(d.reviews[0].actionItems[0].action, 'Revise prospectus');
  assert.equal(d.reviews[0].calibrationNotes, 'Existing calibration note');
  assert.match(d.reviews[0].letterText, /Chapter 1 drafted\./);
  assert.match(d.reviews[0].letterText, /Prospectus: not yet satisfied/);

  const progHtml = read('Program.html');
  assert.match(progHtml, /id="cn_' \+ id \+ '">'\s*\+\s*esc\(r\.calibrationNotes \|\| ''\)\s*\+\s*'<\/textarea>/);
  assert.match(progHtml, /Advisor verdict:/);
  assert.match(progHtml, /Milestone determinations:/);
});

/* ---------- MUSTFIX #8: Feedback state/validation edge cases & prefill preservation ---------- */

test('MUSTFIX #8: saveFeedbackPage strips followup on non-enough contact and sets RETURNED->NO_CONTACT when revised to not_enough', () => {
  const h = makeSpreadsheetHarness({ today: '2026-12-15' });
  const token = crypto.randomUUID();
  h.addRow('Students', { Email: STUDENT, Name: 'Sam', Program: 'PHD', Advisor_Emails: ADV, Status: 'ACTIVE' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '512', Request_Key: 'K1', Exclusion_Reason: '' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A', Instructor_Names: 'Adv', Instructor_Emails: ADV, Status: 'SUBMITTED', Secure_Token: token, Token_Expiry: FUTURE, Due_Date: '2026-12-18' });
  h.addRow('Course_Feedback', { Feedback_ID: 'FB-1', Request_ID: 'CF-1', Quarter: 'AUT2026', Student_Email: STUDENT, Course: 'ANTH 512', Contact: 'enough', Status: 'RETURNED', Return_Until: '2026-12-20' });
  h.newRequest(ADV);
  h.ctx.saveFeedbackPage(token, {
    students: { [STUDENT]: { contact: 'not_enough', followup: true, followupNote: 'stale hidden note' } },
    signature: 'Dr. Adv'
  }, true);
  const c = h.rows('Course_Feedback')[0];
  assert.equal(c.Status, 'NO_CONTACT');
  assert.equal(c.Followup_Flag, false);
  assert.equal(c.Followup_Note, '');
  assert.equal(h.rows('Followups').length, 0);

  const formHtml = read('FeedbackForm.html');
  assert.match(formHtml, /if \(o\.contact !== 'enough'\) \{ o\.followup = false; o\.followupNote = ''; \}/);
});

test('MUSTFIX #8: importCourseFeedback reopens pre-launch CLOSED page to NOT_STARTED but keeps post-launch CLOSED page closed', () => {
  const h = makeSpreadsheetHarness({ today: '2026-12-01' });
  h.addRow('Students', { Email: STUDENT, Name: 'Sam', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: '' });
  h.addRow('Instructors', { TS_Name: 'Prof,Pat', Email: 'pat@uw.edu', Appointment: 'faculty' });
  h.addRow('Instructors', { TS_Name: 'Prof,Sue', Email: 'sue@uw.edu', Appointment: 'faculty' });
  // Pre-launch closed (no token)
  h.addRow('Feedback_Requests', { Request_ID: 'CF-PRE', Request_Key: 'AUT2026|PROF,PAT|ANTH 512', Quarter: 'AUT2026', Offering: 'ANTH 512 A', Instructor_Names: 'Prof,Pat', Instructor_Emails: 'pat@uw.edu', Status: 'CLOSED', Secure_Token: '' });
  // Post-launch closed (has token)
  h.addRow('Feedback_Requests', { Request_ID: 'CF-POST', Request_Key: 'AUT2026|PROF,SUE|ANTH 513', Quarter: 'AUT2026', Offering: 'ANTH 513 A', Instructor_Names: 'Prof,Sue', Instructor_Emails: 'sue@uw.edu', Status: 'CLOSED', Secure_Token: crypto.randomUUID() });

  h.newRequest(ADMIN);
  const mygrad = {
    type: 'mygrad-data', mode: 'registrations', quarter: 'AUT2026',
    registrations: [
      { quarter: 'AUT2026', studentEmail: STUDENT, curric: 'ANTH', number: '512', section: 'A', withdrawn: false },
      { quarter: 'AUT2026', studentEmail: STUDENT, curric: 'ANTH', number: '513', section: 'A', withdrawn: false }
    ]
  };
  const tsData = {
    type: 'ts-sections', quarter: 'AUT2026', appointments: {},
    sections: [
      { quarter: 'AUT2026', curric: 'ANTH', number: '512', section: 'A', sln: '1', type: 'SM', instructors: ['Prof,Pat'], joint: false, meeting: 'MW' },
      { quarter: 'AUT2026', curric: 'ANTH', number: '513', section: 'A', sln: '2', type: 'SM', instructors: ['Prof,Sue'], joint: false, meeting: 'TTh' }
    ]
  };
  h.ctx.importCourseFeedback('AUT2026', mygrad, tsData);
  const reqs = h.rows('Feedback_Requests');
  assert.equal(reqs.find(r => r.Request_ID === 'CF-PRE').Status, 'NOT_STARTED');
  assert.equal(reqs.find(r => r.Request_ID === 'CF-POST').Status, 'CLOSED');
});

test('Section 3 MUSTFIX #7: importMyGradPrefill preserves existing milestones/courses when undefined due to transient fetch error', () => {
  const h = makeSpreadsheetHarness();
  h.addRow('Students', {
    Email: STUDENT, Name: 'Sam', Preferred_First: 'Sam', Program: 'PHD', Status: 'ACTIVE',
    Candidacy_Date: '6/12/2024', ANTH800_Credits: 27, Courses_JSON: '[{"course":"ANTH 501"}]'
  });
  h.newRequest(ADMIN);
  h.ctx.importMyGradPrefill({
    type: 'mygrad-data', mode: 'prefill',
    students: [
      { email: STUDENT, name: 'Sam', preferredFirst: 'Sam', program: 'PHD', entryQuarter: 'AUT2022', gpa: '3.9' },
      { email: 'newstu@uw.edu', name: 'New Stu', preferredFirst: 'New', program: 'PHD', entryQuarter: 'AUT2026' }
    ]
  });
  const rows = h.rows('Students');
  const existing = rows.find(r => r.Email === STUDENT);
  assert.equal(existing.Candidacy_Date, '6/12/2024');
  assert.equal(existing.ANTH800_Credits, 27);
  assert.equal(existing.Courses_JSON, '[{"course":"ANTH 501"}]');
  const added = rows.find(r => r.Email === 'newstu@uw.edu');
  assert.equal(added.Candidacy_Date, '');
  assert.equal(added.ANTH800_Credits, 0);
  assert.equal(added.Courses_JSON, '[]');
});

test('importMyGradPrefill normalizes malformed "Last,First" and multi-word surname Preferred_First values', () => {
  const h = makeSpreadsheetHarness();
  h.newRequest(ADMIN);
  h.ctx.importMyGradPrefill({
    type: 'mygrad-data', mode: 'prefill',
    students: [
      { email: 'marenal@uw.edu', name: 'Lujan Aranda,Maren', preferredFirst: 'Lujan', program: 'PHD', entryQuarter: 'AUT2022' },
      { email: 'tessah5@uw.edu', name: 'Herbert,Tessa Maria', preferredFirst: 'Herbert,Tessa', program: 'PHD', entryQuarter: 'AUT2026' },
      { email: 'nick@uw.edu', name: 'Predoc,Alex', preferredFirst: 'Lex', program: 'PHD', entryQuarter: 'AUT2025' }
    ]
  });
  const rows = h.rows('Students');
  assert.equal(rows.find(r => r.Email === 'marenal@uw.edu').Preferred_First, 'Maren');
  assert.equal(rows.find(r => r.Email === 'tessah5@uw.edu').Preferred_First, 'Tessa');
  assert.equal(rows.find(r => r.Email === 'nick@uw.edu').Preferred_First, 'Lex');
});

/* ---------- MUSTFIX #9: Authorization, DLQ, Alerting ---------- */

test('MUSTFIX #9: releaseQuarter and releaseRecords reject unauthorized UW users without logging Audit_Log', () => {
  const h = makeSpreadsheetHarness();
  h.newRequest(RANDOM_USER);
  assert.throws(() => h.ctx.releaseQuarter('AUT2026'), /GPC|alternate/);
  assert.throws(() => h.ctx.releaseRecords('SPR2026–WIN2027'), /GPC|alternate/);
  assert.equal(h.env.events.length, 0);
});

test('MUSTFIX #9: DeadLetterQueue handles malformed JSON without stalling queue and keeps Payload_JSON on MAX_RETRIES_EXCEEDED', () => {
  const h = makeSpreadsheetHarness();
  const past = new Date(Date.now() - 60000).toISOString();
  // Row 1: malformed JSON
  h.sheets.Dead_Letter_Queue.appendRow(['DLQ_BAD', past, 'SEND_EMAIL', '{not valid json', 'err', '', 0, 1, past, 'PENDING', '', '']);
  // Row 2: valid email that fails at max retries -> should keep Payload_JSON
  h.sheets.Dead_Letter_Queue.appendRow(['DLQ_FAIL', past, 'SEND_EMAIL', JSON.stringify({ to: 'fail@uw.edu', subject: 's', body: 'b' }), 'err', '', 0, 1, past, 'PENDING', '', '']);
  // Row 3: valid email that succeeds -> should clear Payload_JSON
  h.sheets.Dead_Letter_Queue.appendRow(['DLQ_OK', past, 'SEND_EMAIL', JSON.stringify({ to: 'ok@uw.edu', subject: 's', body: 'b' }), 'err', '', 0, 3, past, 'PENDING', '', '']);

  h.ctx.rawSendEmail_ = p => {
    if (p.to === 'fail@uw.edu') throw new Error('still failing');
    h.env.sent.push(p);
  };
  const res = plain(h.ctx.processDeadLetterQueue_());
  assert.equal(res.processed, 3);
  assert.equal(res.succeeded, 1);
  assert.equal(res.failed, 2);
  assert.equal(h.env.locksTaken, 1);
  assert.equal(h.env.locksReleased, 1);

  const data = h.sheets.Dead_Letter_Queue.data;
  const col = Object.fromEntries(data[0].map((k, i) => [k, i]));
  assert.equal(data[1][col.Status], 'MAX_RETRIES_EXCEEDED');
  assert.equal(data[2][col.Status], 'MAX_RETRIES_EXCEEDED');
  assert.ok(data[2][col.Payload_JSON].includes('fail@uw.edu'), 'Payload_JSON retained on MAX_RETRIES_EXCEEDED for requeue');
  assert.equal(data[3][col.Status], 'SUCCESS');
  assert.equal(data[3][col.Payload_JSON], '', 'Payload_JSON cleared on SUCCESS');

  // dailyRun invokes pruneDeadLetters_
  assert.match(read('Automation.gs'), /pruneDeadLetters_\(C_\(\)\.LOG_RETENTION_DAYS\)/);
});

test('MUSTFIX #9: checkStaleEvaluations_ ignores non-overdue reviews, respects summer quiet, and enforces 24h cooldown', () => {
  const h = makeSpreadsheetHarness({ today: '2027-04-15' });
  const oldTs = new Date(Date.now() - 20 * 86400000).toISOString();
  // 25 reviews that are >14 days old since launch, but NOT yet past Due_Date (2027-04-23)
  for (let i = 0; i < 25; i++) {
    h.addRow('Reviews', { Review_ID: 'R-' + i, Type: 'ANNUAL', Status: 'STUDENT_PENDING', Due_Date: '2027-04-23', Updated_At: oldTs });
  }
  assert.equal(h.ctx.checkStaleEvaluations_().length, 0, 'non-overdue annual reviews never alert');

  // Move date past Due_Date (still before summer quiet): should alert once, then cooldown blocks 2nd hourly run
  h.env.today = '2027-05-01';
  const first = plain(h.ctx.checkStaleEvaluations_());
  assert.equal(first.length, 1);
  assert.equal(first[0].type, 'STALE_REVIEWS');
  assert.equal(h.ctx.checkStaleEvaluations_().length, 0, '24h cooldown suppresses hourly repeat');

  // Clear cooldown and test summer quiet (between SPR2027 finalsEnd 2027-06-11 and AUT2027 firstDay 2027-09-29)
  delete h.env.props.LAST_STALE_REVIEWS_ALERT_MS;
  h.env.today = '2027-07-15';
  assert.equal(h.ctx.checkStaleEvaluations_().length, 0, 'summer quiet suppresses ANNUAL stale alerts');
});

/* ---------- MUSTFIX #10: Minor fixes ---------- */

test('MUSTFIX #10: pageClosed_ includes REISSUED; Metrics excludes pre-launch CLOSED; extend token expiry covers newDueIso + 14d', () => {
  const h = makeSpreadsheetHarness({ today: '2026-12-10' });
  assert.equal(h.ctx.pageClosed_({ Status: 'REISSUED', Due_Date: '2026-12-18' }), true);

  // Metrics excludes pre-launch CLOSED (no Secure_Token, no Submitted_At) from pages sent
  for (let i = 0; i < 5; i++) {
    h.addRow('Feedback_Requests', { Request_ID: 'SENT-' + i, Quarter: 'AUT2026', Status: 'SENT', Secure_Token: crypto.randomUUID() });
    h.addRow('Feedback_Requests', { Request_ID: 'PRE-' + i, Quarter: 'AUT2026', Status: 'CLOSED', Secure_Token: '', Submitted_At: '' });
  }
  h.ctx.computeMetrics_();
  const sentRow = h.rows('Metrics').find(m => m.Metric === 'Course feedback response' && m.Group === 'Autumn 2026: pages sent');
  assert.equal(sentRow.Value, 5);

  // Escalation extend token expiry extends beyond 45 days when newDueIso is far out
  h.addRow('Students', { Email: STUDENT, Name: 'Sam', Preferred_First: 'Sam', Program: 'PHD', Advisor_Emails: ADV, Status: 'ACTIVE' });
  h.addRow('Reviews', {
    Review_ID: 'AR-EXT', Cycle: 2027, Type: 'ANNUAL', Program: 'PHD', Student_Email: STUDENT, Advisor_Emails: ADV,
    Status: 'ESCALATED', Escalated_From: 'STUDENT_PENDING', Secure_Token: crypto.randomUUID(), Token_Expiry: FUTURE
  });
  h.newRequest(GPC);
  const farDue = '2028-06-01';
  h.ctx.resolveEscalationAction('AR-EXT', 'extend', 'medical leave', farDue);
  const rev = h.rows('Reviews').find(r => r.Review_ID === 'AR-EXT');
  assert.ok(Date.parse(rev.Token_Expiry) >= Date.parse('2028-06-15T00:00:00Z'), 'Token_Expiry >= newDueIso + 14 days');
});

test('MUSTFIX #10: CoreDirectory.gs decodes numeric and accented HTML entities; RosterPage.html handles uppercase TRUE and BOM', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(read('CoreDirectory.gs'), ctx, { filename: 'CoreDirectory.gs' });
  assert.equal(ctx.directoryText_('Castillo Ardila, &Aacute;ngela'), 'Castillo Ardila, Ángela');
  assert.equal(ctx.directoryText_('Mu&ntilde;oz, Jos&#233; &#xC1;ngel'), 'Muñoz, José Ángel');
  assert.equal(ctx.directoryText_('M&uuml;ller, Bj&ouml;rn'), 'Müller, Björn');

  const html = '<table><tr><td class="views-field-field-last-name">Castillo Ardila, &Aacute;ngela</td><td class="views-field-field-job-title">Assistant Professor</td><td><a href="mailto:acast@uw.edu">acast@uw.edu</a></td></tr></table>';
  const people = ctx.parseDepartmentDirectory_(html);
  const match = plain(ctx.matchDirectoryPerson_('Castillo,Angela', people));
  assert.equal(match.status, 'found');
  assert.equal(match.email, 'acast@uw.edu');

  const rosterHtml = read('RosterPage.html');
  assert.match(rosterHtml, /replace\(\/\^\\uFEFF\/, ''\)/);
  assert.match(rosterHtml, /toLowerCase\(\) === 'true'/);
});

test('Wave AO2: importMyGradPrefill stores INACTIVE status cleanly and launchAnnualCycle_ / launchMaCheckins_ exclude INACTIVE students', () => {
  const h = makeSpreadsheetHarness();
  h.addRow('Students', {
    Email: 'active-to-inactive@uw.edu', Name: 'Turning Inactive', Preferred_First: 'Turn', Program: 'PHD',
    Status: 'ACTIVE', Advisor_Emails: 'adv@uw.edu'
  });
  h.addRow('Students', {
    Email: 'manual-left@uw.edu', Name: 'Manual Left', Preferred_First: 'Left', Program: 'PHD',
    Status: 'LEFT', Advisor_Emails: 'adv@uw.edu'
  });
  h.addRow('Students', {
    Email: 'active-phd@uw.edu', Name: 'Active PhD', Preferred_First: 'Act', Program: 'PHD',
    Status: 'ACTIVE', Advisor_Emails: 'adv@uw.edu'
  });
  h.newRequest(ADMIN);
  const res = plain(h.ctx.importMyGradPrefill({
    type: 'mygrad-data',
    mode: 'prefill',
    students: [
      {
        email: 'active-to-inactive@uw.edu', name: 'Turning Inactive', preferredFirst: 'Turn', program: 'PHD',
        enrollmentStatus: 'Inactive', status: 'INACTIVE'
      },
      {
        email: 'manual-left@uw.edu', name: 'Manual Left', preferredFirst: 'Left', program: 'PHD',
        enrollmentStatus: 'Enrolled', status: 'ACTIVE'
      },
      {
        email: 'lapsed-new@uw.edu', name: 'Lapsed Student', preferredFirst: 'Lapsed', program: 'PHD',
        enrollmentStatus: 'Enrolled last quarter, not enrolled or on-leave this quarter', status: 'INACTIVE'
      },
      {
        email: 'lapsed-ma@uw.edu', name: 'Lapsed MA', preferredFirst: 'LapsedMA', program: 'MA',
        enrollmentStatus: 'Enrolled last quarter, not enrolled or on-leave this quarter', status: 'INACTIVE'
      }
    ]
  }));

  assert.equal(res.inactiveCount, 3);
  const rows = h.rows('Students');
  assert.equal(rows.find(r => r.Email === 'active-to-inactive@uw.edu').Status, 'INACTIVE');
  assert.equal(rows.find(r => r.Email === 'manual-left@uw.edu').Status, 'LEFT', 'Manual LEFT status must never be overwritten');
  assert.equal(rows.find(r => r.Email === 'lapsed-new@uw.edu').Status, 'INACTIVE');
  assert.equal(rows.find(r => r.Email === 'lapsed-ma@uw.edu').Status, 'INACTIVE');

  // Verify launchAnnualCycle_ only launches for ACTIVE/ON_LEAVE PhD students, strictly excluding INACTIVE & LEFT
  const launchedAnnual = h.ctx.launchAnnualCycle_(2027, ADMIN);
  assert.equal(launchedAnnual, 1);
  const reviews = h.rows('Reviews');
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].Student_Email, 'active-phd@uw.edu');

  // Verify launchMaCheckins_ excludes INACTIVE MA students
  const launchedMa = h.ctx.launchMaCheckins_('AUT2026', ADMIN);
  assert.equal(launchedMa, 0);
});

test('all HTML page scripts parse cleanly', () => {
  ['Common.html', 'Index.html', 'Program.html', 'FeedbackForm.html', 'RosterPage.html', 'ReviewRelease.html', 'Home.html'].forEach(f => {
    const html = read(f);
    const blocks = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
    assert.ok(blocks.length > 0, f + ' has a script');
    blocks.forEach(b => {
      const body = b.replace(/^<script>/, '').replace(/<\/script>$/, '').replace(/<\?!= dataJson \?>/g, '{}');
      assert.doesNotThrow(() => new vm.Script(body, { filename: f }), f);
    });
  });
});
