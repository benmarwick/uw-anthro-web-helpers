/* Regression tests for per-quarter CF_Schedule overrides, audit bug fixes 1-5, and backend polish.
   Run with:  node --test grad-progress-review-workflow/app/tests/cf-audit-and-schedule.test.js */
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

const ADMIN = 'agp-advisor@uw.edu';
const GPC = 'bmarwick@uw.edu';
const ALT = 'csaulter@uw.edu';
const ADV = 'adv@uw.edu';
const PROF = 'prof@uw.edu';
const STUDENT = 'stu@uw.edu';
const FUTURE = '2099-01-01T00:00:00.000Z';

function makeHarness(opts) {
  opts = opts || {};
  const env = {
    user: opts.user !== undefined ? opts.user : ADMIN,
    today: opts.today || '2026-12-10',
    sent: [],
    events: [],
    pages: [],
    locksTaken: 0,
    locksReleased: 0,
    ids: 0,
    cache: {},
    props: {}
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
        vals.forEach((line, i) => {
          if (!data[row - 1 + i]) data[row - 1 + i] = [];
          line.forEach((v, j) => { data[row - 1 + i][col - 1 + j] = v; });
        });
        return proxy;
      },
      setValue(v) { return api.setValues([[v]]); },
      getNumberFormat() { return 'General'; },
      setNumberFormat() { return proxy; },
      setRichTextValue(rt) { return api.setValue(rt.text); }
    };
    const proxy = new Proxy(api, { get(t, p) { return p in t ? t[p] : () => proxy; } });
    return proxy;
  }

  let nextSheetId = 100;
  function makeSheet(headers) {
    const data = headers && headers.length ? [headers.slice()] : [];
    const sheetId = nextSheetId++;
    const width = () => data.length ? Math.max(0, ...data.map(r => r.length)) : 0;
    const api = {
      data,
      getSheetId() { return sheetId; },
      getMaxRows() { return Math.max(1000, data.length); },
      insertRowsAfter() {},
      deleteRow(rowNum) { data.splice(rowNum - 1, 1); },
      getDataRange() {
        const nr = Math.max(1, data.length);
        const nc = Math.max(1, width());
        return makeRange(data, 1, 1, nr, nc, api);
      },
      getLastRow() {
        for (let i = data.length - 1; i >= 0; i--) {
          if (data[i] && data[i].some(v => v !== '' && v !== null && v !== undefined)) return i + 1;
        }
        return 0;
      },
      getLastColumn() { return width(); },
      getRange(r, c, nr, nc) { return makeRange(data, r, c, nr || 1, nc || 1, api); },
      getRangeList() { return { setNumberFormat: () => {} }; },
      appendRow(r) { data.push(r.slice()); },
      setFrozenRows() {}
    };
    return api;
  }

  const ctx = {
    console,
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
        waitLock: () => { env.locksTaken++; },
        tryLock: () => { env.locksTaken++; return true; },
        releaseLock: () => { env.locksReleased++; }
      })
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT' },
      createTemplateFromFile: file => {
        const tpl = {
          file,
          dataJson: '',
          text: '',
          evaluate: () => {
            const out = {
              file,
              data: tpl.dataJson ? JSON.parse(tpl.dataJson) : null,
              text: tpl.text,
              title: '',
              setTitle(t) { out.title = t; return out; },
              addMetaTag() { return out; },
              setXFrameOptionsMode() { return out; }
            };
            env.pages.push(out);
            return out;
          }
        };
        return tpl;
      }
    },
    GmailApp: { sendEmail: () => {} },
    ScriptApp: { getProjectTriggers: () => [] }
  };

  vm.createContext(ctx);
  const files = [
    'Config.gs', 'Sheets.gs', 'CoreDates.gs', 'CoreStates.gs', 'CoreRecords.gs', 'CoreEmail.gs',
    'CoreRoster.gs', 'CoreDirectory.gs', 'Security.gs', 'Confidential.gs', 'EmailEngine.gs',
    'CourseFeedback.gs', 'Reviews.gs', 'RosterImport.gs', 'Automation.gs', 'WebApp.gs'
  ];
  files.forEach(f => vm.runInContext(read(f), ctx, { filename: f }));

  const schema = vm.runInContext('SCHEMA_', ctx);
  const sheets = {};
  Object.keys(schema).forEach(n => {
    if (opts.omitScheduleSheet && n === 'CF_Schedule') return;
    if (opts.emptyScheduleSheet && n === 'CF_Schedule') { sheets[n] = makeSheet([]); return; }
    sheets[n] = makeSheet(schema[n]);
  });

  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = makeSheet([])),
    getSpreadsheetTimeZone: () => 'America/Los_Angeles',
    setSpreadsheetTimeZone: () => {}
  };
  ctx.SpreadsheetApp = {
    openById: () => ss,
    flush: () => {},
    newRichTextValue: () => {
      let txt = '';
      return { setText(t) { txt = t; return this; }, build() { return { text: txt }; } };
    }
  };
  ctx.todayIso_ = () => env.today;
  ctx.nowIso_ = () => env.today + 'T12:00:00.000Z';
  ctx.sendTemplate_ = (id, to, firstName, params, ref) => {
    const out = ctx.renderEmailTemplate_(id, params, { firstName: firstName || 'colleague', gpcName: 'Ben Marwick', privacyUrl: 'https://p', reference: ref || id });
    env.sent.push({ id, to, params: plain(params), text: out.text, html: out.html });
    return out;
  };
  ctx.logEvent_ = p => env.events.push(plain(p));
  ctx.queryAuditLog_ = filter => env.events.filter(e => (!filter.evaluationId || e.evaluationId === filter.evaluationId) && (!filter.action || e.action === filter.action));
  ctx.logInfo_ = () => {};
  ctx.logWarn_ = () => {};
  ctx.logError_ = () => {};
  ctx.firstNameFor_ = () => 'Friend';

  function addRow(sheetName, obj) {
    const cols = schema[sheetName];
    sheets[sheetName].appendRow(cols.map(c => (obj[c] === undefined ? '' : obj[c])));
    vm.runInContext('TABLE_CACHE_ = {}', ctx);
  }

  function rows(sheetName) {
    vm.runInContext('TABLE_CACHE_ = {}', ctx);
    return plain(ctx.readTable_(sheetName));
  }

  return { ctx, env, sheets, addRow, rows };
}

/* ---------- 1. Editable per-quarter CF_Schedule dates ---------- */

test('CF_Schedule: uninitialized/missing sheet returns {} on read and lazily writes header on save', () => {
  const h = makeHarness({ omitScheduleSheet: true, today: '2026-12-10' });
  assert.equal(h.sheets.CF_Schedule, undefined);
  assert.deepEqual(plain(h.ctx.cfScheduleOverrides_()), {});
  assert.equal(h.sheets.CF_Schedule, undefined, 'read-only check should not create a blank tab');

  const defWin = plain(h.ctx.cfWindowFor_('AUT2026'));
  assert.equal(defWin.isCustom, false);
  assert.equal(defWin.opens, '2026-12-14');
  assert.equal(defWin.due, '2027-01-08');
  assert.equal(defWin.release, '2027-01-15');
  assert.deepEqual(defWin.defaults, {
    opens: '2026-12-14', reminders: ['2026-12-23', '2027-01-05'], due: '2027-01-08', release: '2027-01-15'
  });

  const saved = plain(h.ctx.saveCourseFeedbackWindow('AUT2026', {
    opens: '2026-12-07', reminder1: '2026-12-14', reminder2: '2026-12-16', due: '2026-12-18', release: '2027-01-08'
  }));
  assert.ok(h.sheets.CF_Schedule, 'save lazily creates CF_Schedule');
  assert.deepEqual(h.sheets.CF_Schedule.data[0], [
    'Quarter', 'Opens', 'Reminder_1', 'Reminder_2', 'Due', 'Release', 'Updated_By', 'Updated_At'
  ]);
  assert.equal(saved.isCustom, true);
  assert.equal(saved.opens, '2026-12-07');
  assert.deepEqual(saved.reminders, ['2026-12-14', '2026-12-16']);
  assert.equal(saved.due, '2026-12-18');
  assert.equal(saved.release, '2027-01-08');
  assert.equal(saved.defaults.opens, '2026-12-14');
  assert.equal(h.rows('CF_Schedule').length, 1);
  assert.equal(h.rows('CF_Schedule')[0].Updated_By, ADMIN);
  assert.ok(h.env.events.some(e => e.action === 'MANUAL_OVERRIDE' && e.evaluationId === 'AUT2026'));
});

test('CF_Schedule: empty headerless sheet is handled gracefully on read and save', () => {
  const h = makeHarness({ emptyScheduleSheet: true });
  assert.deepEqual(plain(h.ctx.cfScheduleOverrides_()), {});
  const w = plain(h.ctx.saveCourseFeedbackWindow('WIN2027', {
    opens: '2027-03-10', reminder1: '2027-03-20', reminder2: '2027-03-25', due: '2027-03-29', release: '2027-04-05'
  }));
  assert.equal(w.isCustom, true);
  assert.equal(h.rows('CF_Schedule').length, 1);
});

test('saveCourseFeedbackWindow validates auth, quarter, ISO dates, and chronological order', () => {
  const h = makeHarness({ user: 'nobody@uw.edu' });
  assert.throws(() => h.ctx.saveCourseFeedbackWindow('AUT2026', {
    opens: '2026-12-07', reminder1: '2026-12-14', reminder2: '2026-12-16', due: '2026-12-18', release: '2027-01-08'
  }), /Graduate Program Advisor|Graduate Program Coordinator/i);
  assert.throws(() => h.ctx.resetCourseFeedbackWindow('AUT2026'), /Graduate Program Advisor|Graduate Program Coordinator/i);

  h.env.user = ADMIN;
  assert.throws(() => h.ctx.saveCourseFeedbackWindow('BAD', {
    opens: '2026-12-07', reminder1: '2026-12-14', reminder2: '2026-12-16', due: '2026-12-18', release: '2027-01-08'
  }), /Choose a quarter/);
  assert.throws(() => h.ctx.saveCourseFeedbackWindow('AUT2026', {
    opens: '2026-02-30', reminder1: '2026-12-14', reminder2: '2026-12-16', due: '2026-12-18', release: '2027-01-08'
  }), /valid dates/i);
  assert.throws(() => h.ctx.saveCourseFeedbackWindow('AUT2026', {
    opens: '2026-12-15', reminder1: '2026-12-14', reminder2: '2026-12-16', due: '2026-12-18', release: '2027-01-08'
  }), /chronological/i);
  assert.throws(() => h.ctx.saveCourseFeedbackWindow('AUT2026', {
    opens: '2026-12-07', reminder1: '2026-12-14', reminder2: '2026-12-16', due: '2027-01-10', release: '2027-01-08'
  }), /chronological/i);
});

test('saveCourseFeedbackWindow upserts, syncs SENT/DRAFT requests, and resetCourseFeedbackWindow restores defaults', () => {
  const h = makeHarness({ today: '2026-12-10' });
  h.addRow('Feedback_Requests', { Request_ID: 'R-SENT', Quarter: 'AUT2026', Status: 'SENT', Due_Date: '2027-01-08', Token_Expiry: '2027-02-14T00:00:00.000Z' });
  h.addRow('Feedback_Requests', { Request_ID: 'R-DRAFT', Quarter: 'AUT2026', Status: 'DRAFT', Due_Date: '2027-01-08', Token_Expiry: '2027-02-14T00:00:00.000Z' });
  h.addRow('Feedback_Requests', { Request_ID: 'R-CLOSED', Quarter: 'AUT2026', Status: 'CLOSED', Due_Date: '2027-01-08', Token_Expiry: '2027-02-14T00:00:00.000Z' });
  h.addRow('Feedback_Requests', { Request_ID: 'R-WIN', Quarter: 'WIN2027', Status: 'SENT', Due_Date: '2027-04-02', Token_Expiry: '2027-05-09T00:00:00.000Z' });

  h.ctx.saveCourseFeedbackWindow('AUT2026', {
    opens: '2026-12-07', reminder1: '2026-12-14', reminder2: '2026-12-16', due: '2026-12-18', release: '2027-01-08'
  });
  // Upsert a second time to verify no duplicate row
  const w2 = plain(h.ctx.saveCourseFeedbackWindow('AUT2026', {
    opens: '2026-12-08', reminder1: '2026-12-15', reminder2: '2026-12-17', due: '2026-12-20', release: '2027-01-10'
  }));
  assert.equal(h.rows('CF_Schedule').length, 1);
  assert.equal(w2.opens, '2026-12-08');
  assert.equal(w2.isCustom, true);

  const expectedExpiry = new Date(Date.UTC(2027, 0, 10) + 30 * 86400000).toISOString();
  const reqs = h.rows('Feedback_Requests');
  assert.equal(reqs[0].Due_Date, '2026-12-20');
  assert.equal(reqs[0].Token_Expiry, expectedExpiry);
  assert.equal(reqs[1].Due_Date, '2026-12-20');
  assert.equal(reqs[1].Token_Expiry, expectedExpiry);
  assert.equal(reqs[2].Due_Date, '2027-01-08', 'CLOSED row unchanged');
  assert.equal(reqs[3].Due_Date, '2027-04-02', 'other quarter unchanged');

  // rosterPageData reflects custom window, isCustom, defaults, opensLong, launchOpen
  const rpd = plain(h.ctx.rosterPageData('AUT2026'));
  assert.equal(rpd.window.isCustom, true);
  assert.equal(rpd.window.opens, '2026-12-08');
  assert.equal(rpd.window.defaults.opens, '2026-12-14');
  assert.equal(rpd.launchOpen, true); // today 2026-12-10 >= custom opens 2026-12-08

  // Reset restores defaults and syncs open rows back
  const resetW = plain(h.ctx.resetCourseFeedbackWindow('AUT2026'));
  assert.equal(resetW.isCustom, false);
  assert.equal(resetW.opens, '2026-12-14');
  assert.equal(resetW.due, '2027-01-08');
  assert.equal(resetW.release, '2027-01-15');
  assert.equal(h.rows('CF_Schedule').length, 0);

  const defaultExpiry = new Date(Date.UTC(2027, 0, 15) + 30 * 86400000).toISOString();
  const reqsAfter = h.rows('Feedback_Requests');
  assert.equal(reqsAfter[0].Due_Date, '2027-01-08');
  assert.equal(reqsAfter[0].Token_Expiry, defaultExpiry);
  assert.equal(reqsAfter[1].Due_Date, '2027-01-08');
  assert.equal(reqsAfter[1].Token_Expiry, defaultExpiry);

  const rpdAfter = plain(h.ctx.rosterPageData('AUT2026'));
  assert.equal(rpdAfter.window.isCustom, false);
  assert.equal(rpdAfter.launchOpen, false); // today 2026-12-10 < default opens 2026-12-14
});

/* ---------- 2. Bug 1: Live advisor detection + submittedAt + returnUntil ---------- */

test('Bug 1: loadFeedbackPage and launchReviewData compute advisor status live and expose submittedAt/returnUntil', () => {
  const h = makeHarness({ user: ADV, today: '2026-12-15' });
  const tok = crypto.randomUUID();
  h.addRow('Students', { Email: STUDENT, Name: 'Kim Student', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: ADV });
  // Stale Enrollments row has empty Advisee_Of!
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '512', Section: 'A', Request_Key: 'K1', Exclusion_Reason: '', Advisee_Of: '' });
  h.addRow('Feedback_Requests', {
    Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A',
    Instructor_Names: 'Adv,Pat', Instructor_Emails: ADV, Status: 'SUBMITTED',
    Secure_Token: tok, Token_Expiry: FUTURE, Due_Date: '2027-01-08', Submitted_At: '2026-12-15T09:00:00.000Z'
  });
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-1', Request_ID: 'CF-1', Quarter: 'AUT2026', Student_Email: STUDENT, Course: 'ANTH 512',
    Contact: 'enough', Status: 'RETURNED', Returned_Reason: 'Please clarify', Return_Until: '2026-12-20'
  });

  const page = plain(h.ctx.loadFeedbackPage(tok));
  assert.equal(page.submittedAt, '2026-12-15T09:00:00.000Z');
  assert.equal(page.students[0].isAdvisee, true);
  assert.equal(page.students[0].returnUntil, 'Sunday 20 December 2026');

  // Now check launchReviewData with a NOT_STARTED request where Advisee_Of is stale/empty
  h.env.user = ADMIN;
  h.addRow('Students', { Email: 'other@uw.edu', Name: 'Other Stu', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: '' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '520', Section: 'A', Request_Key: 'K2', Exclusion_Reason: '', Advisee_Of: '' });
  // Stale Advisee_Of on other@uw.edu even though advisor was removed in Students!
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: 'other@uw.edu', Curric: 'ANTH', Course_Number: '520', Section: 'A', Request_Key: 'K2', Exclusion_Reason: '', Advisee_Of: ADV });
  h.addRow('Feedback_Requests', {
    Request_ID: 'CF-2', Request_Key: 'K2', Quarter: 'AUT2026', Offering: 'ANTH 520 A',
    Instructor_Names: 'Adv,Pat / Prof,Sue', Instructor_Emails: PROF + ', ' + ADV, Status: 'NOT_STARTED'
  });
  const rev = plain(h.ctx.launchReviewData('AUT2026'));
  const byName = Object.fromEntries(rev.pages[0].students.map(s => [s.name, s]));
  assert.equal(byName['Kim Student'].advisee, true);
  assert.equal(byName['Other Stu'].advisee, false);
});

/* ---------- 3. Bug 2: missingEmails scoped to quarter's NOT_STARTED pages ---------- */

test('Bug 2: rosterPageData missingEmails comes only from NOT_STARTED pages of selected quarter (deduplicated)', () => {
  const h = makeHarness({ user: ADMIN, today: '2026-12-15' });
  h.addRow('Instructors', { TS_Name: 'Old,Unreferenced', Email: '', Appointment: 'faculty' });
  h.addRow('Instructors', { TS_Name: 'Missing,One', Email: '', Appointment: 'faculty' });
  h.addRow('Instructors', { TS_Name: 'Sent,Already', Email: '', Appointment: 'faculty' });
  h.addRow('Instructors', { TS_Name: 'Winter,Only', Email: '', Appointment: 'faculty' });
  h.addRow('Instructors', { TS_Name: 'Grad,Only', Email: '', Appointment: 'graduate student' });

  h.addRow('Feedback_Requests', { Request_ID: 'CF-1', Quarter: 'AUT2026', Offering: 'ANTH 501 A', Instructor_Names: 'Missing,One / Grad,Only', Instructor_Emails: '', Status: 'NOT_STARTED' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-2', Quarter: 'AUT2026', Offering: 'ANTH 502 A', Instructor_Names: 'Missing,One', Instructor_Emails: '', Status: 'NOT_STARTED' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-3', Quarter: 'AUT2026', Offering: 'ANTH 503 A', Instructor_Names: 'Sent,Already', Instructor_Emails: 'x@uw.edu', Status: 'SENT' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-4', Quarter: 'WIN2027', Offering: 'ANTH 504 A', Instructor_Names: 'Winter,Only', Instructor_Emails: '', Status: 'NOT_STARTED' });

  const aut = plain(h.ctx.rosterPageData('AUT2026'));
  assert.deepEqual(aut.missingEmails, ['Missing,One']);
  const win = plain(h.ctx.rosterPageData('WIN2027'));
  assert.deepEqual(win.missingEmails, ['Winter,Only']);
});

/* ---------- 4. Bug 3: Sole graduate-student instructor closes page ---------- */

test('Bug 3: saveInstructor closes NOT_STARTED page when sole instructor is marked graduate student (with or without email)', () => {
  const h = makeHarness({ user: ADMIN });
  h.addRow('Instructors', { TS_Name: 'Grad,WithEmail', Email: 'g1@uw.edu', Appointment: 'faculty' });
  h.addRow('Instructors', { TS_Name: 'Grad,NoEmail', Email: '', Appointment: '' });
  h.addRow('Instructors', { TS_Name: 'Prof,Missing', Email: '', Appointment: 'faculty' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-SOLE-EM', Quarter: 'AUT2026', Offering: 'ANTH 301', Instructor_Names: 'Grad,WithEmail', Instructor_Emails: 'g1@uw.edu', Status: 'NOT_STARTED' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-SOLE-NOEM', Quarter: 'AUT2026', Offering: 'ANTH 302', Instructor_Names: 'Grad,NoEmail', Instructor_Emails: '', Status: 'NOT_STARTED' });
  h.addRow('Feedback_Requests', { Request_ID: 'CF-COTGHT', Quarter: 'AUT2026', Offering: 'ANTH 303', Instructor_Names: 'Prof,Missing / Grad,WithEmail', Instructor_Emails: 'g1@uw.edu', Status: 'NOT_STARTED' });

  h.ctx.saveInstructor('Grad,WithEmail', '', 'graduate student');
  h.ctx.saveInstructor('Grad,NoEmail', '', 'graduate student');

  const reqs = Object.fromEntries(h.rows('Feedback_Requests').map(r => [r.Request_ID, r]));
  assert.equal(reqs['CF-SOLE-EM'].Status, 'CLOSED');
  assert.equal(reqs['CF-SOLE-EM'].Instructor_Emails, '');
  assert.equal(reqs['CF-SOLE-NOEM'].Status, 'CLOSED');
  assert.equal(reqs['CF-COTGHT'].Status, 'NOT_STARTED', 'still waiting on Prof,Missing email');
  assert.equal(reqs['CF-COTGHT'].Instructor_Emails, '');
});

/* ---------- 5. Bug 4: Active feedback quarter after finals + CF-5 & WebApp routing ---------- */

test('Bug 4: activeCourseFeedbackQuarter_, WebApp.gs routing, rosterPageData default, and CF-5 q param', () => {
  // Dec 20 is after AUT2026 finals (Dec 18), while AUT2026 feedback is open until Jan 8 & releases Jan 15
  const h = makeHarness({ user: ADMIN, today: '2026-12-20' });
  assert.equal(h.ctx.activeCourseFeedbackQuarter_(), 'AUT2026');
  const rpd = plain(h.ctx.rosterPageData(''));
  assert.equal(rpd.quarter, 'AUT2026');

  // Wave AQ4: Release is gated in doGet with the rule its data already used, so the coordinator opens it.
  h.env.user = GPC;
  const relPage = h.ctx.doGet({ parameter: { view: 'release' } });
  assert.equal(relPage.data.quarter, 'AUT2026');
  h.env.user = ADMIN;

  const rosterWithQ = h.ctx.doGet({ parameter: { view: 'roster', q: 'WIN2027' } });
  assert.equal(rosterWithQ.data.quarter, 'WIN2027');
  const rosterNoQ = h.ctx.doGet({ parameter: { view: 'roster' } });
  assert.equal(rosterNoQ.data.quarter, '');

  // CF-5 includes view=roster and q=AUT2026
  const tok = crypto.randomUUID();
  h.addRow('Feedback_Requests', {
    Request_ID: 'CF-NMC', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A',
    Instructor_Names: 'Prof,Pat', Instructor_Emails: PROF, Status: 'SENT',
    Secure_Token: tok, Token_Expiry: FUTURE, Due_Date: '2027-01-08'
  });
  h.env.user = PROF;
  h.ctx.notMyCourse(tok, 'Someone Else');
  const cf5 = h.env.sent.find(e => e.id === 'CF-5');
  assert.ok(cf5);
  assert.match(cf5.params.rosterUrl, /view=roster/);
  assert.match(cf5.params.rosterUrl, /q=AUT2026/);
});

/* ---------- 6. Bug 5: Check Before Launch email preview placeholder ---------- */

test('Bug 5: launchReviewData sample email renders notMineUrl cleanly with no raw markdown', () => {
  const h = makeHarness({ user: ADMIN, today: '2026-12-15' });
  h.addRow('Students', { Email: STUDENT, Name: 'Kim Student', Program: 'PHD', Status: 'ACTIVE' });
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: STUDENT, Curric: 'ANTH', Course_Number: '512', Section: 'A', Request_Key: 'K1', Exclusion_Reason: '' });
  h.addRow('Feedback_Requests', {
    Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A',
    Instructor_Names: 'Prof,Pat', Instructor_Emails: PROF, Status: 'NOT_STARTED'
  });
  const rev = plain(h.ctx.launchReviewData('AUT2026'));
  assert.ok(rev.sample);
  assert.equal(rev.sample.text.indexOf('[let us know]('), -1, 'no raw markdown link');
  assert.ok(rev.sample.text.indexOf('let us know <https://link-created-at-launch>') !== -1, rev.sample.text);
});

/* ---------- 7. Additional polish ---------- */

test('Polish: returnComment works on CHECKED, guards missing request, and extends short Token_Expiry', () => {
  const h = makeHarness({ user: GPC, today: '2027-02-01' });
  h.addRow('Students', { Email: STUDENT, Name: 'Kim Student', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: ADV });
  h.addRow('Feedback_Requests', {
    Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A',
    Instructor_Names: 'Prof,Pat', Instructor_Emails: PROF, Status: 'SUBMITTED',
    Secure_Token: crypto.randomUUID(), Token_Expiry: '2027-02-02T00:00:00.000Z', Due_Date: '2027-01-08'
  });
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-CHK', Request_ID: 'CF-1', Quarter: 'AUT2026', Student_Email: STUDENT,
    Course: 'ANTH 512', Contact: 'enough', Status: 'CHECKED'
  });
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-ORPHAN', Request_ID: 'CF-MISSING', Quarter: 'AUT2026', Student_Email: STUDENT,
    Course: 'ANTH 513', Contact: 'enough', Status: 'SUBMITTED'
  });

  const until = h.ctx.returnComment('FB-CHK', 'Needs coursework focus', '');
  assert.equal(until, '2027-02-06');
  const fb = h.rows('Course_Feedback').find(r => r.Feedback_ID === 'FB-CHK');
  assert.equal(fb.Status, 'RETURNED');
  const req = h.rows('Feedback_Requests')[0];
  const minExpiry = new Date(Date.UTC(2027, 1, 6) + 7 * 86400000).toISOString();
  assert.equal(req.Token_Expiry, minExpiry);
  assert.equal(h.env.sent.filter(e => e.id === 'CF-6').length, 1);

  // Orphan request does not throw
  assert.doesNotThrow(() => h.ctx.returnComment('FB-ORPHAN', 'Clarify please', ''));
});

test('Polish: releaseQuarter validates quarter, saveFeedbackPage falls back to email, recordsForReviewer_ sorts newest year first', () => {
  const h = makeHarness({ user: GPC, today: '2026-12-15' });
  assert.throws(() => h.ctx.releaseQuarter(''), /Choose a quarter/);
  assert.throws(() => h.ctx.releaseQuarter('FALL2026'), /Choose a quarter/);

  // saveFeedbackPage missing student in Students sheet uses email, not "undefined:"
  const tok = crypto.randomUUID();
  h.addRow('Enrollments', { Quarter: 'AUT2026', Student_Email: 'ghost@uw.edu', Curric: 'ANTH', Course_Number: '512', Section: 'A', Request_Key: 'K1', Exclusion_Reason: '' });
  h.addRow('Feedback_Requests', {
    Request_ID: 'CF-1', Request_Key: 'K1', Quarter: 'AUT2026', Offering: 'ANTH 512 A',
    Instructor_Names: 'Prof,Pat', Instructor_Emails: PROF, Status: 'SENT',
    Secure_Token: tok, Token_Expiry: FUTURE, Due_Date: '2027-01-08'
  });
  h.env.user = PROF;
  assert.throws(() => h.ctx.saveFeedbackPage(tok, {
    signature: 'Prof Pat',
    students: { 'ghost@uw.edu': { contact: '' } }
  }, true), /ghost@uw\.edu: choose whether/);

  // recordsForReviewer_ sorts newest Feedback_Year first
  h.env.user = GPC;
  h.addRow('Students', { Email: STUDENT, Name: 'Kim Student', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: ADV });
  h.addRow('Feedback_Records', { Record_ID: 'REC-1', Student_Email: STUDENT, Feedback_Year: 'SPR2025–WIN2026', Coverage: '1 course' });
  h.addRow('Feedback_Records', { Record_ID: 'REC-3', Student_Email: STUDENT, Feedback_Year: 'SPR2027–WIN2028', Coverage: '2 courses' });
  h.addRow('Feedback_Records', { Record_ID: 'REC-2', Student_Email: STUDENT, Feedback_Year: 'SPR2026–WIN2027', Coverage: '3 courses' });
  const recs = plain(h.ctx.recordsForReviewer_(GPC));
  assert.deepEqual(recs.map(r => r.year), ['SPR2027–WIN2028', 'SPR2026–WIN2027', 'SPR2025–WIN2026']);
});

test('Polish: myCourseFeedback and adviseesCourseFeedback suppress thinNote on single quarters and filter STUDENT_ONLY quarters for advisors', () => {
  const h = makeHarness({ user: STUDENT, today: '2027-04-10' });
  h.addRow('Students', { Email: STUDENT, Name: 'Kim Student', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: ADV });
  h.addRow('Students', { Email: 'stu2@uw.edu', Name: 'Lee Student', Program: 'PHD', Status: 'ACTIVE', Advisor_Emails: ADV });

  // Kim has 1 RELEASED comment in AUT2026 and 1 STUDENT_ONLY comment in WIN2027 (no followup)
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-1', Request_ID: 'R1', Quarter: 'AUT2026', Student_Email: STUDENT, Course: 'ANTH 512',
    Instructor_Names: 'Prof,Pat', Contact: 'enough', Rating_Written: 'Meeting', Rating_Discussion: 'Meeting', Rating_Literature: 'Meeting',
    Strength: 'Clear.', Next_Step: 'Deepen.', Status: 'RELEASED', Released_At: '2027-01-15T12:00:00Z'
  });
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-2', Request_ID: 'R2', Quarter: 'WIN2027', Student_Email: STUDENT, Course: 'ANTH 520',
    Instructor_Names: 'Prof,Sue', Contact: 'enough', Rating_Written: 'Meeting', Rating_Discussion: 'Meeting', Rating_Literature: 'Meeting',
    Strength: 'Draft.', Next_Step: 'Revise.', Status: 'STUDENT_ONLY', Released_At: '2027-04-09T12:00:00Z'
  });
  h.addRow('Feedback_Records', {
    Record_ID: 'REC-1', Student_Email: STUDENT, Feedback_Year: 'SPR2026–WIN2027', Coverage: '2 courses', Released_At: '2027-04-10T12:00:00Z'
  });

  // Lee has ONLY a STUDENT_ONLY comment in WIN2027 PLUS an OPEN follow-up -> advisor SHOULD see WIN2027
  h.addRow('Course_Feedback', {
    Feedback_ID: 'FB-3', Request_ID: 'R3', Quarter: 'WIN2027', Student_Email: 'stu2@uw.edu', Course: 'ANTH 520',
    Instructor_Names: 'Prof,Sue', Contact: 'enough', Status: 'STUDENT_ONLY', Released_At: '2027-04-09T12:00:00Z'
  });
  h.addRow('Followups', {
    Followup_ID: 'FU-1', Feedback_ID: 'FB-3', Student_Email: 'stu2@uw.edu', Quarter: 'WIN2027', Opened_At: '2027-04-01', Status: 'OPEN'
  });

  // Student view: single-quarter views have thin=false, thinNote=''
  const mine = plain(h.ctx.myCourseFeedback());
  assert.equal(mine.quarters.length, 2);
  mine.quarters.forEach(q => {
    assert.equal(q.record.thin, false);
    assert.equal(q.record.thinNote, '');
  });
  // Yearly record for Lee (only 1 comment in the year) still has thin=true
  h.addRow('Feedback_Records', {
    Record_ID: 'REC-2', Student_Email: 'stu2@uw.edu', Feedback_Year: 'SPR2026–WIN2027', Coverage: '1 course', Released_At: '2027-04-10T12:00:00Z'
  });
  h.env.user = 'stu2@uw.edu';
  const leeMine = plain(h.ctx.myCourseFeedback());
  assert.equal(leeMine.quarters[0].record.thin, false);
  assert.equal(leeMine.records[0].record.thin, true);
  assert.ok(leeMine.records[0].record.thinNote.length > 0);

  // Advisor view: Kim only shows Autumn 2026 (not Winter 2027 STUDENT_ONLY), with thin=false; Lee shows Winter 2027 because of follow-up
  h.env.user = ADV;
  const adv = plain(h.ctx.adviseesCourseFeedback());
  const byName = Object.fromEntries(adv.map(a => [a.name, a]));
  assert.deepEqual(byName['Kim Student'].quarters.map(q => q.quarter), ['Autumn 2026']);
  assert.equal(byName['Kim Student'].quarters[0].record.thin, false);
  assert.equal(byName['Kim Student'].quarters[0].record.thinNote, '');
  assert.deepEqual(byName['Lee Student'].quarters.map(q => q.quarter), ['Winter 2027']);
  assert.equal(byName['Lee Student'].quarters[0].record.flags.length, 1);
});
