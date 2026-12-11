/* ============================================================
   CourseFeedback.gs: launch, the instructor page, "Not my course", the GPC's quarterly check and
   release, follow-up flags and the yearly Course Feedback Record .
   ============================================================ */

/* ---------- Per-quarter schedule dates ---------- */

function isValidIsoDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  return utcToIso_(isoToUtc_(s)) === String(s);
}

function ensureScheduleSheet_() {
  const name = C_().SHEETS.SCHEDULE;
  const sheet = getSheetCached_(name);
  const want = SCHEMA_[name];
  const lastCol = sheet.getLastColumn();
  const have = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String).filter(Boolean) : [];
  if (!have.length) {
    sheet.getRange(1, 1, 1, want.length).setValues([want]);
    if (typeof sheet.setFrozenRows === 'function') sheet.setFrozenRows(1);
    if (typeof HEADERS_CACHE_ !== 'undefined' && HEADERS_CACHE_) delete HEADERS_CACHE_[name];
    if (typeof invalidateTable_ === 'function') invalidateTable_(name);
  } else {
    const missing = want.filter(function(h) { return have.indexOf(h) === -1; });
    if (missing.length) {
      sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]);
      if (typeof sheet.setFrozenRows === 'function') sheet.setFrozenRows(1);
      if (typeof HEADERS_CACHE_ !== 'undefined' && HEADERS_CACHE_) delete HEADERS_CACHE_[name];
      if (typeof invalidateTable_ === 'function') invalidateTable_(name);
    }
  }
  return sheet;
}

/* Merges saved per-quarter rows from CF_Schedule over Config.gs CF_WINDOW_OVERRIDES.
   Returns {} cleanly if CF_Schedule has not been created or has no rows yet. */
const CF_SCHEDULE_CACHE_KEY_ = 'cf_schedule_overrides_v1';

function clearCfScheduleOverridesCache_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      if (cache && typeof cache.remove === 'function') cache.remove(CF_SCHEDULE_CACHE_KEY_);
      else if (cache && typeof cache.put === 'function') cache.put(CF_SCHEDULE_CACHE_KEY_, '', 1);
    }
  } catch (e) {}
}

function cfScheduleOverrides_() {
  const base = C_().CF_WINDOW_OVERRIDES || {};
  const out = {};
  Object.keys(base).forEach(function(q) {
    const o = base[q];
    if (o) out[q] = Object.assign({}, o, o.reminders ? { reminders: o.reminders.slice() } : {});
  });
  const sheetName = C_().SHEETS && C_().SHEETS.SCHEDULE;
  if (!sheetName) return out;
  // Wave AX Part 1: Cache sheet overrides in ScriptCache so doGet(?view=release) avoids blocking Main SS reads.
  let sheetEntries = null;
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      cache = CacheService.getScriptCache();
      const cached = cache && typeof cache.get === 'function' ? cache.get(CF_SCHEDULE_CACHE_KEY_) : null;
      if (cached) sheetEntries = JSON.parse(cached);
    }
  } catch (e) { sheetEntries = null; }
  if (sheetEntries && typeof sheetEntries === 'object') {
    Object.keys(sheetEntries).forEach(function(q) {
      const o = sheetEntries[q];
      if (o) out[q] = Object.assign({}, out[q] || {}, o, o.reminders ? { reminders: o.reminders.slice() } : {});
    });
    return out;
  }
  if (typeof getSpreadsheet_ === 'function' && typeof SHEET_CACHE_ !== 'undefined') {
    try {
      if (!SHEET_CACHE_[sheetName] && !getSpreadsheet_().getSheetByName(sheetName)) {
        try { if (cache && typeof cache.put === 'function') cache.put(CF_SCHEDULE_CACHE_KEY_, '{}', 1800); } catch (ce) {}
        return out;
      }
    } catch (err) {
      return out;
    }
  }
  let rows = [];
  try {
    rows = readTable_(sheetName) || [];
  } catch (err) {
    return out;
  }
  const fromSheet = {};
  rows.forEach(function(r) {
    const q = String(r.Quarter || '').trim();
    if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(q)) return;
    const entry = {};
    const opens = String(r.Opens || '').slice(0, 10);
    const r1 = String(r.Reminder_1 || '').slice(0, 10);
    const r2 = String(r.Reminder_2 || '').slice(0, 10);
    const due = String(r.Due || '').slice(0, 10);
    const release = String(r.Release || '').slice(0, 10);
    if (isValidIsoDate_(opens)) entry.opens = opens;
    if (isValidIsoDate_(r1) && isValidIsoDate_(r2)) entry.reminders = [r1, r2];
    if (isValidIsoDate_(due)) entry.due = due;
    if (isValidIsoDate_(release)) entry.release = release;
    if (Object.keys(entry).length) {
      fromSheet[q] = entry;
      out[q] = Object.assign({}, out[q] || {}, entry);
    }
  });
  try { if (cache && typeof cache.put === 'function') cache.put(CF_SCHEDULE_CACHE_KEY_, JSON.stringify(fromSheet), 1800); } catch (ce) {}
  return out;
}

/* Effective course feedback window for a quarter, including isCustom and calendar defaults. */
function cfWindowFor_(quarter) {
  const offsets = C_().CF_RELEASE_OFFSET_DAYS;
  const d = courseFeedbackWindow_(quarter, offsets, {});
  const overrides = cfScheduleOverrides_();
  const w = courseFeedbackWindow_(quarter, offsets, overrides);
  return {
    quarter: w.quarter,
    opens: w.opens,
    gradesDue: w.gradesDue,
    reminders: [w.reminders[0], w.reminders[1]],
    due: w.due,
    release: w.release,
    isCustom: !!overrides[quarter],
    defaults: {
      opens: d.opens,
      reminders: [d.reminders[0], d.reminders[1]],
      due: d.due,
      release: d.release
    }
  };
}

function activeCourseFeedbackQuarter_() {
  return courseFeedbackQuarterForDate_(todayIso_(), C_().CF_RELEASE_OFFSET_DAYS, cfScheduleOverrides_());
}

function syncOpenRequestsWindow_(quarter, w) {
  const S = C_().SHEETS;
  if (typeof invalidateTable_ === 'function') invalidateTable_(S.REQUESTS);
  const expiry = new Date(isoToUtc_(w.release) + 30 * 86400000).toISOString();
  readTable_(S.REQUESTS).forEach(function(r) {
    if (r.Quarter !== quarter) return;
    if (r.Status !== 'SENT' && r.Status !== 'DRAFT') return;
    updateRow_(S.REQUESTS, r._row, { Due_Date: w.due, Token_Expiry: expiry });
  });
}

/* Saves custom per-quarter dates from the Roster page and syncs open SENT/DRAFT requests. */
function saveCourseFeedbackWindow(quarter, dates) {
  const actor = assertAdminOrGpc_();
  const q = String(quarter || '').trim().toUpperCase();
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(q)) throw new Error('Choose a quarter.');
  courseFeedbackWindow_(q, C_().CF_RELEASE_OFFSET_DAYS, {});
  const d = dates || {};
  const opens = String(d.opens || '').trim();
  const reminder1 = String(d.reminder1 || '').trim();
  const reminder2 = String(d.reminder2 || '').trim();
  const due = String(d.due || '').trim();
  const release = String(d.release || '').trim();
  if (![opens, reminder1, reminder2, due, release].every(isValidIsoDate_)) {
    throw new Error('Enter valid dates (YYYY-MM-DD) for all five fields.');
  }
  if (!(opens <= reminder1 && reminder1 <= reminder2 && reminder2 <= due && due <= release)) {
    throw new Error('Dates must be in chronological order: opens, first reminder, final reminder, due date, and release date.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const S = C_().SHEETS;
    ensureScheduleSheet_();
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.SCHEDULE);
    const existing = findOne_(S.SCHEDULE, 'Quarter', q);
    const fields = {
      Quarter: q, Opens: opens, Reminder_1: reminder1, Reminder_2: reminder2,
      Due: due, Release: release, Updated_By: actor, Updated_At: nowIso_()
    };
    if (existing) updateRow_(S.SCHEDULE, existing._row, fields);
    else appendObjects_(S.SCHEDULE, [fields]);
    clearCfScheduleOverridesCache_();
    const w = cfWindowFor_(q);
    syncOpenRequestsWindow_(q, w);
    if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush();
    logEvent_({ action: C_().ACTIONS.MANUAL_OVERRIDE, evaluationId: q,
      details: { schedule: 'saved', opens: opens, reminder1: reminder1, reminder2: reminder2, due: due, release: release }, actorEmail: actor });
    if (typeof gprClearStatusDatesCache_ === 'function') gprClearStatusDatesCache_();
    return w;
  } finally {
    lock.releaseLock();
  }
}

/* Removes any saved custom dates for a quarter and syncs open SENT/DRAFT requests back to defaults. */
function resetCourseFeedbackWindow(quarter) {
  const actor = assertAdminOrGpc_();
  const q = String(quarter || '').trim().toUpperCase();
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(q)) throw new Error('Choose a quarter.');
  courseFeedbackWindow_(q, C_().CF_RELEASE_OFFSET_DAYS, {});
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const S = C_().SHEETS;
    let hasSheet = true;
    if (typeof getSpreadsheet_ === 'function' && typeof SHEET_CACHE_ !== 'undefined') {
      hasSheet = !!(SHEET_CACHE_[S.SCHEDULE] || getSpreadsheet_().getSheetByName(S.SCHEDULE));
    }
    if (hasSheet) {
      if (typeof invalidateTable_ === 'function') invalidateTable_(S.SCHEDULE);
      const sheet = getSheetCached_(S.SCHEDULE);
      const rowsToDelete = readTable_(S.SCHEDULE)
        .filter(function(r) { return String(r.Quarter || '').trim() === q; })
        .map(function(r) { return r._row; })
        .sort(function(a, b) { return b - a; });
      rowsToDelete.forEach(function(rowNum) { sheet.deleteRow(rowNum); });
      if (typeof invalidateTable_ === 'function') invalidateTable_(S.SCHEDULE);
    }
    clearCfScheduleOverridesCache_();
    const w = cfWindowFor_(q);
    syncOpenRequestsWindow_(q, w);
    if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush();
    logEvent_({ action: C_().ACTIONS.MANUAL_OVERRIDE, evaluationId: q, details: { schedule: 'reset' }, actorEmail: actor });
    if (typeof gprClearStatusDatesCache_ === 'function') gprClearStatusDatesCache_();
    return w;
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Persisted CF-1 custom invitation wording (Wave AT Part 3) ---------- */

function cf1CustomWordingPropKey_(quarter) {
  const q = String(quarter || '').trim().toUpperCase();
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(q)) throw new Error('Choose a quarter.');
  return 'CF1_CUSTOM_WORDING_' + q;
}

/* Stored in ScriptProperties so it survives CF_Schedule row resets and adds zero sheet reads. */
function readCf1CustomWording_(quarter) {
  const q = String(quarter || '').trim().toUpperCase();
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(q)) return null;
  if (typeof PropertiesService === 'undefined' || !PropertiesService || !PropertiesService.getScriptProperties) return null;
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('CF1_CUSTOM_WORDING_' + q);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const subject = String(parsed.subject || '').trim();
    const body = String(parsed.body || '').trim();
    if (!subject && !body) return null;
    return {
      quarter: q,
      subject: subject,
      body: body,
      updatedBy: String(parsed.updatedBy || ''),
      updatedAt: String(parsed.updatedAt || '')
    };
  } catch (e) {
    return null;
  }
}

function saveCf1CustomWording(quarter, customEmail) {
  const actor = assertAdminOrGpc_();
  const key = cf1CustomWordingPropKey_(quarter);
  const q = String(quarter || '').trim().toUpperCase();
  const ce = (customEmail && typeof customEmail === 'object') ? customEmail : {};
  const subject = sanitizeText_(ce.subject || '', 300, false);
  const body = sanitizeText_(ce.body || '', 6000, true);
  if (!subject && !body) {
    throw new Error('Enter custom subject or body wording before saving.');
  }
  const previous = readCf1CustomWording_(q);
  const rec = { quarter: q, subject: subject, body: body, updatedBy: actor, updatedAt: nowIso_() };
  if (typeof PropertiesService !== 'undefined' && PropertiesService && PropertiesService.getScriptProperties) {
    PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(rec));
  }
  logEvent_({
    action: C_().ACTIONS.MANUAL_OVERRIDE,
    evaluationId: q,
    details: { cf1Wording: 'saved', hasSubject: Boolean(subject), hasBody: Boolean(body) },
    actorEmail: actor
  });
  return { ok: true, quarter: q, saved: rec, previous: previous };
}

function resetCf1CustomWording(quarter) {
  const actor = assertAdminOrGpc_();
  const key = cf1CustomWordingPropKey_(quarter);
  const q = String(quarter || '').trim().toUpperCase();
  const previous = readCf1CustomWording_(q);
  if (typeof PropertiesService !== 'undefined' && PropertiesService && PropertiesService.getScriptProperties) {
    PropertiesService.getScriptProperties().deleteProperty(key);
  }
  logEvent_({
    action: C_().ACTIONS.MANUAL_OVERRIDE,
    evaluationId: q,
    details: { cf1Wording: 'reset' },
    actorEmail: actor
  });
  return { ok: true, quarter: q, previous: previous };
}

/* ---------- Launch ---------- */

/* Sends every NOT_STARTED page for the quarter. Refuses before the window opens and while any instructor has no email. */
function launchCourseFeedback_(quarter, actor, customEmail) {
  const runLaunch = function() {
  const S = C_().SHEETS;
  if (C_().CF_QUARTERS_ON[quarter] === false) throw new Error(quarterLabel_(quarter) + ' is switched off for course feedback in the app settings.');
  const w = cfWindowFor_(quarter);
  if (todayIso_() < w.opens) throw new Error('Course feedback for ' + quarterLabel_(quarter) + ' opens on ' + dateLong_(w.opens) + '. Launch is available from that day.');
  const pending = readTable_(S.REQUESTS).filter(function(r) { return r.Quarter === quarter && r.Status === 'NOT_STARTED'; });
  /* Every instructor who should be asked needs an email; see pageMissingInstructors_. */
  const inst = instructorsMap_();
  const noEmail = pending.filter(function(r) { return pageMissingInstructors_(r, inst).length > 0 || !splitList_(r.Instructor_Emails).length; });
  if (noEmail.length) throw new Error(noEmail.length + ' page(s) are missing an instructor email. Add the missing emails on the Roster page first.');
  const ce = (customEmail && typeof customEmail === 'object') ? customEmail : {};
  let customSubject = sanitizeText_(ce.subject || '', 300, false);
  let customBody = sanitizeText_(ce.body || '', 6000, true);
  if (!customSubject && !customBody) {
    const saved = readCf1CustomWording_(quarter);
    if (saved) {
      customSubject = sanitizeText_(saved.subject || '', 300, false);
      customBody = sanitizeText_(saved.body || '', 6000, true);
    }
  }
  let sent = 0;
  const canSaveSentDate = ensureSentAtColumn_();
  pending.forEach(function(r) {
    const t = newToken_();
    const students = activeStudentsForRequest_(r);
    if (!students.length) { updateRow_(S.REQUESTS, r._row, { Status: 'CLOSED' }); return; }
    const sentFields = { Status: 'SENT', Secure_Token: t.token, Token_Expiry: new Date(isoToUtc_(w.release) + 30 * 86400000).toISOString(), Due_Date: w.due,
      Reminder_Count: remindersPassed_(w, todayIso_()) };
    if (canSaveSentDate) sentFields.Sent_At = nowIso_();
    updateRow_(S.REQUESTS, r._row, sentFields);
    splitList_(r.Instructor_Emails).forEach(function(em) {
      sendTemplate_('CF-1', em, firstNameFor_(em), {
        course: r.Offering, quarter: quarterLabel_(quarter), n: students.length, url: appUrl_({ f: t.token }),
        notMineUrl: appUrl_({ f: t.token, nmc: 1 }), dueLong: dateLong_(w.due), dueShort: dateShort_(w.due),
        customSubject: customSubject, customBody: customBody
      }, r.Request_ID);
    });
    sent++;
  });
  logEvent_({
    action: C_().ACTIONS.CF_LAUNCHED,
    evaluationId: quarter,
    details: { pages: sent, customEmailUsed: Boolean(customSubject || customBody) },
    actorEmail: actor || 'SYSTEM'
  });
  return sent;
  };
  return typeof withGprScriptLock_ === 'function' ? withGprScriptLock_(runLaunch, [C_().SHEETS.REQUESTS]) : runLaunch();
}

/* The Roster page's Launch button. */
function launchCourseFeedbackFromPage(quarter, customEmail) {
  const actor = assertAdminOrGpc_();
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(String(quarter))) throw new Error('Choose a quarter.');
  return launchCourseFeedback_(quarter, actor, customEmail);
}

/* How many of the window's reminder dates fall on or before `today`. A page sent after a reminder date
   starts with that reminder counted, so the daily run's catch-up does not send it the day after CF-1. */
function remindersPassed_(w, today) {
  return w.reminders.filter(function(d) { return d <= today; }).length;
}

function activeStudentsForRequest_(req) {
  const seen = {};
  return readTable_(C_().SHEETS.ENROLLMENTS).filter(function(e) {
    if (e.Request_Key !== req.Request_Key || e.Quarter !== req.Quarter || e.Exclusion_Reason) return false;
    const email = normEmail_(e.Student_Email);
    if (seen[email]) return false;
    seen[email] = true;
    return true;
  });
}

/* Year in the program, counted from the entry quarter (autumn entry: year 1 until the next autumn). */
function yearInProgram_(entryQuarter, quarter) {
  const a = String(entryQuarter || '').match(/^(WIN|SPR|SUM|AUT)(\d{4})$/), b = String(quarter || '').match(/^(WIN|SPR|SUM|AUT)(\d{4})$/);
  if (!a || !b) return '';
  const acad = function(m) { return m[1] === 'AUT' ? Number(m[2]) : Number(m[2]) - 1; };
  return acad(b) - acad(a) + 1;
}

/* A PhD student's candidacy, for the instructor page: 'PhD candidate since June 2024', 'PhD candidate'
   (granted, date unknown), 'pre-candidacy', or '' when unknown (MA student, or MyGrad data not loaded yet).
   Candidacy_Date holds what the MyGrad bookmarklet sent: a date such as 6/12/2024 (or 2024-06-12 once
   Sheets has read it as a date), 'yes' when granted without a date, or '' when not granted. */
function candidacyStatus_(student) {
  const s = student || {};
  if (s.Program === 'MA') return '';
  const raw = String(s.Candidacy_Date || '').trim();
  if (!raw) return s.Entry_Quarter ? 'pre-candidacy' : '';
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  let month = 0;
  let year = 0;
  const us = raw.match(/^(\d{1,2})\/\d{1,2}\/(\d{4})$/);
  const iso = raw.match(/^(\d{4})-(\d{2})-\d{2}/);
  if (us) { month = Number(us[1]); year = Number(us[2]); }
  if (iso) { month = Number(iso[2]); year = Number(iso[1]); }
  if (month >= 1 && month <= 12 && year) return 'PhD candidate since ' + months[month - 1] + ' ' + year;
  return 'PhD candidate';
}

/* ---------- The instructor page ---------- */

function loadRequestForInstructor_(token) {
  if (!isTokenShape_(token)) {
    return {
      error: 'This link is not valid.',
      errorContext: typeof buildGprAccessError_ === 'function'
        ? buildGprAccessError_({ code: 'invalid_link', kind: 'feedback', token: token, message: 'This link is not valid.' })
        : null
    };
  }
  const r = findOne_(C_().SHEETS.REQUESTS, 'Secure_Token', token);
  if (!r) {
    return {
      error: 'This link is not valid or has been replaced.',
      errorContext: typeof buildGprAccessError_ === 'function'
        ? buildGprAccessError_({ code: 'invalid_link', kind: 'feedback', token: token, message: 'This link is not valid or has been replaced.' })
        : null
    };
  }
  // Wave AW Part 2 (SEC-15): Short-circuit reassigned / NOT_MY_COURSE pages with zero student rows.
  if (r.Status === 'NOT_MY_COURSE' || r.Status === 'REISSUED') {
    const staleMsg = 'This page was marked "Not my course" or reassigned and can no longer be opened.';
    return {
      error: staleMsg,
      errorContext: typeof buildGprAccessError_ === 'function'
        ? buildGprAccessError_({ code: 'invalid_link', kind: 'feedback', token: token, message: staleMsg })
        : null
    };
  }
  if (isExpired_(r.Token_Expiry)) {
    return {
      error: 'This link has expired. Reply to the invitation email and we will send a new one.',
      errorContext: typeof buildGprAccessError_ === 'function'
        ? buildGprAccessError_({ code: 'expired_link', kind: 'feedback', token: token, message: 'This link has expired. Reply to the invitation email and we will send a new one.' })
        : null
    };
  }
  const email = activeEmail_();
  if (!email) {
    return {
      error: 'Sign in with your UW Google account to open this page.',
      errorContext: typeof buildGprAccessError_ === 'function'
        ? buildGprAccessError_({ code: 'not_signed_in', kind: 'feedback', token: token, expectedRole: 'A @uw.edu Google account', viewerEmail: '' })
        : null
    };
  }
  const isInstructor = splitList_(r.Instructor_Emails).indexOf(email) !== -1;
  if (!isInstructor && !isAdmin_(email)) {
    const errMsg = 'This page is for the instructors of ' + r.Offering + '. You are signed in as ' + email + '.';
    return {
      error: errMsg,
      errorContext: typeof buildGprAccessError_ === 'function'
        ? buildGprAccessError_({
            code: 'wrong_account',
            kind: 'feedback',
            token: token,
            message: errMsg,
            expectedRole: 'The course instructor(s) for ' + r.Offering,
            expectedEmail: r.Instructor_Emails,
            viewerEmail: email
          })
        : null
    };
  }
  /* The administrator may open the page to look at it (privacy notice), but never takes the lock or saves. */
  return { request: r, email: email, viewOnly: !isInstructor };
}

/* For saving and "Not my course": only a listed instructor. */
function loadRequestForEditing_(token) {
  const a = loadRequestForInstructor_(token);
  if (a.error) throw new Error(a.error);
  if (a.viewOnly) throw new Error('Only the instructors of ' + a.request.Offering + ' can change this page. You can view it.');
  return a;
}

function pageClosed_(r) { return r.Status === 'CLOSED' || r.Status === 'NOT_MY_COURSE' || r.Status === 'REISSUED' || (r.Due_Date && daysBetween_(r.Due_Date, todayIso_()) > 0); }

function commentsForRequest_(requestId) {
  return findRows_(C_().SHEETS.COMMENTS, 'Request_ID', requestId);
}

/* Everything FeedbackForm.html shows. */
function loadFeedbackPage(token) {
  const a = loadRequestForInstructor_(token);
  if (a.error) return { error: a.error, errorContext: a.errorContext || null };
  const r = a.request, S = C_().SHEETS;
  const closed = pageClosed_(r);
  const shared = splitList_(r.Instructor_Emails).length > 1;
  let lock = lockDecision_(r.Lock_Owner, r.Lock_Until ? new Date(r.Lock_Until).getTime() : 0, a.email, Date.now(), C_().CF_LOCK_MINUTES);
  if (shared && lock.allowed && !closed && !a.viewOnly) {
    const acquireCoLock = function() {
      const freshReq = findOne_(S.REQUESTS, 'Request_ID', r.Request_ID) || r;
      lock = lockDecision_(freshReq.Lock_Owner, freshReq.Lock_Until ? new Date(freshReq.Lock_Until).getTime() : 0, a.email, Date.now(), C_().CF_LOCK_MINUTES);
      if (lock.allowed) updateRow_(S.REQUESTS, freshReq._row, { Lock_Owner: a.email, Lock_Until: new Date(lock.until).toISOString() });
    };
    if (typeof withGprScriptLock_ === 'function') withGprScriptLock_(acquireCoLock, [S.REQUESTS]);
    else acquireCoLock();
  }
  const comments = {};
  commentsForRequest_(r.Request_ID).forEach(function(c) { comments[normEmail_(c.Student_Email)] = c; });
  const students = activeStudentsForRequest_(r).map(function(e) {
    const s = findOne_(S.STUDENTS, 'Email', normEmail_(e.Student_Email)) || {};
    const c = comments[normEmail_(e.Student_Email)] || {};
    const returned = c.Status === 'RETURNED' || c.Status === 'STUDENT_ONLY';
    return {
      email: normEmail_(e.Student_Email), name: s.Name || e.Student_Email, program: s.Program === 'MA' ? 'MA (Archaeological Heritage)' : 'PhD',
      subfield: s.Subfield || '', year: yearInProgram_(s.Entry_Quarter, r.Quarter), candidacy: candidacyStatus_(s), course: e.Curric + ' ' + e.Course_Number,
      isAdvisee: splitList_(s.Advisor_Emails).indexOf(a.email) !== -1,
      contact: c.Contact || '', written: c.Rating_Written || '', discussion: c.Rating_Discussion || '', literature: c.Rating_Literature || '',
      strength: c.Strength || '', nextStep: c.Next_Step || '', followup: c.Followup_Flag === true || c.Followup_Flag === 'TRUE',
      followupNote: c.Followup_Note || '', status: c.Status || '', returnedReason: returned ? (c.Returned_Reason || '') : '',
      returnUntil: returned && c.Return_Until ? dateLong_(c.Return_Until) : '',
      editable: !closed || (returned && c.Return_Until && daysBetween_(todayIso_(), c.Return_Until) >= 0)
    };
  });
  return {
    offering: r.Offering, quarter: quarterLabel_(r.Quarter), due: r.Due_Date ? dateLong_(r.Due_Date) : '', closed: closed,
    readOnlyLock: shared && !lock.allowed && !a.viewOnly, lockOwner: lock.allowed ? '' : lock.owner, viewOnly: !!a.viewOnly, levels: CF_LEVELS_, students: students,
    signature: r.Signature || '', minutes: r.Minutes_Bucket || '', status: r.Status, submittedAt: r.Submitted_At || ''
  };
}

/* Checks one student's entry. Returns '' or a message. */
function validateFeedbackEntry_(f, final) {
  if (!final) return '';
  if (['enough', 'not_enough', 'covered'].indexOf(f.contact) === -1) return 'choose whether you had enough contact to comment';
  if (f.contact !== 'enough') return '';
  const lv = ['written', 'discussion', 'literature'].filter(function(k) { return CF_LEVELS_.indexOf(f[k]) === -1; });
  if (lv.length) return 'choose a level for each of the three ratings';
  if (!String(f.strength || '').trim()) return 'add one thing the student did well';
  if (!String(f.nextStep || '').trim()) return 'add the one next step';
  if (String(f.strength).length > 500 || String(f.nextStep).length > 500) return 'keep each comment to 500 characters';
  if (f.followup && !String(f.followupNote || '').trim()) return 'add what you observed, and when, for the follow-up';
  return '';
}

/* Saves a draft (final=false) or submits the page (final=true).
   Every entry and the signature are checked first; nothing is written unless the whole save is valid.
   A draft save never changes a comment that has already been submitted (any status past DRAFT): that
   would put unchecked text into a comment the GPC has checked, or will release as it stands. Changes
   to a submitted comment go in with Submit, which sends it back through the GPC's check. */
function saveFeedbackPage(token, data, final) {
  const a = loadRequestForEditing_(token);
  /* Drafts and submits use separate buckets so autosaves can never block Submit. */
  const rl = checkRateLimit_(a.email, final ? 'cf_submit' : 'cf_save', 120);
  if (!rl.allowed) throw new Error('Too many saves in an hour. Please wait a few minutes.');
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    const S = C_().SHEETS;
    if (typeof invalidateTable_ === 'function') {
      invalidateTable_(S.REQUESTS);
      invalidateTable_(S.COMMENTS);
    }
    const r = findOne_(S.REQUESTS, 'Request_ID', a.request.Request_ID);
    if (!r || ['NOT_MY_COURSE', 'REISSUED'].indexOf(r.Status) !== -1) throw new Error('This page has been passed to another instructor and can no longer be changed.');
    const shared = splitList_(r.Instructor_Emails).length > 1;
    const lock = lockDecision_(r.Lock_Owner, r.Lock_Until ? new Date(r.Lock_Until).getTime() : 0, a.email, Date.now(), C_().CF_LOCK_MINUTES);
    if (shared && !lock.allowed) throw new Error('A co-instructor (' + lock.owner + ') is editing this page. It will open for you when they finish.');
    const closed = pageClosed_(r);
    const existing = {};
    commentsForRequest_(r.Request_ID).forEach(function(c) { existing[normEmail_(c.Student_Email)] = c; });
    const allowed = {};
    activeStudentsForRequest_(r).forEach(function(e) { allowed[normEmail_(e.Student_Email)] = e; });
    const entries = (data && data.students) || {};

    /* Pass 1: check everything and plan the writes. */
    const problems = [];
    const planned = [];
    let skipped = 0;
    Object.keys(entries).forEach(function(em) {
      const email = normEmail_(em);
      const enr = allowed[email];
      if (!enr) return;
      const f = sanitizeDeep_(entries[em]);
      const c = existing[email];
      const returnedOpen = c && (c.Status === 'RETURNED' || c.Status === 'STUDENT_ONLY') && c.Return_Until && daysBetween_(todayIso_(), c.Return_Until) >= 0;
      // Wave AW Part 2: Already-released comments (except STUDENT_ONLY within its revision window) cannot be overwritten.
      if (c && c.Released_At && !returnedOpen) { skipped++; return; }
      if (closed && !returnedOpen) return;
      const alreadySubmitted = c && c.Status && c.Status !== 'DRAFT';
      if (!final && alreadySubmitted) { skipped++; return; }
      const msg = validateFeedbackEntry_(f, final);
      if (msg) { problems.push(((findOne_(S.STUDENTS, 'Email', email) || {}).Name || email) + ': ' + msg); return; }
      const isEnough = f.contact === 'enough';
      const hasFollowup = isEnough && !!f.followup;
      let status = 'DRAFT';
      if (final) {
        if (returnedOpen) {
          status = !isEnough ? 'NO_CONTACT'
            : (c.Status === 'RETURNED' ? nextCommentStatus_('RETURNED', 'revise') : nextCommentStatus_('STUDENT_ONLY', 'revise'));
        } else {
          status = initialCommentStatus_(f.contact);
        }
      }
      const fields = {
        Contact: f.contact || '', Rating_Written: isEnough ? f.written : '', Rating_Discussion: isEnough ? f.discussion : '',
        Rating_Literature: isEnough ? f.literature : '', Strength: isEnough ? sanitizeText_(f.strength, 500) : '',
        Next_Step: isEnough ? sanitizeText_(f.nextStep, 500) : '', Followup_Flag: hasFollowup,
        Followup_Note: hasFollowup ? sanitizeText_(f.followupNote, 1000) : '', Status: status
      };
      if (final) { fields.Submitted_By = a.email; fields.Submitted_At = nowIso_(); }
      planned.push({ email: email, enr: enr, existing: c, fields: fields, followup: final && hasFollowup });
    });
    if (problems.length) throw new Error('Please ' + problems.join('; ') + '.');
    if (final && !String((data && data.signature) || '').trim()) throw new Error('Please type your name to sign.');
    if (final && closed && !planned.length) throw new Error('This page has closed. Only a comment the Graduate Program Coordinator (GPC) returned to you can still be revised.');

    /* Pass 2: write. */
    planned.forEach(function(p) {
      if (p.existing) updateRow_(S.COMMENTS, p.existing._row, p.fields);
      else appendObjects_(S.COMMENTS, [Object.assign({ Feedback_ID: newId_('FB'), Request_ID: r.Request_ID, Quarter: r.Quarter, Student_Email: p.email,
        Course: p.enr.Curric + ' ' + p.enr.Course_Number, Instructor_Names: r.Instructor_Names }, p.fields)]);
      if (p.followup) openFollowup_(r, p.email);
    });
    const reqFields = { Lock_Owner: shared ? a.email : '', Lock_Until: shared ? new Date(Date.now() + C_().CF_LOCK_MINUTES * 60000).toISOString() : '' };
    if (final) {
      /* Submitting releases the co-taught lock. A closed page keeps its status. */
      reqFields.Lock_Owner = '';
      reqFields.Lock_Until = '';
      if (!closed) reqFields.Status = 'SUBMITTED';
      Object.assign(reqFields, { Signature: sanitizeText_(data.signature, 200, false), Submitted_By: a.email, Submitted_At: nowIso_(),
        Minutes_Bucket: ['under 5', '5 to 15', 'over 15'].indexOf(data.minutes) !== -1 ? data.minutes : '' });
      logEvent_({ action: C_().ACTIONS.CF_SUBMITTED, evaluationId: r.Request_ID, actorEmail: a.email });
    } else if (r.Status === 'SENT') reqFields.Status = 'DRAFT';
    updateRow_(S.REQUESTS, r._row, reqFields);
    return { ok: true, final: !!final, skipped: skipped };
  } finally {
    lockSvc.releaseLock();
  }
}

/* "Not my course": the page ends, the instructor is thanked, the administrator is alerted.
   Only from SENT or DRAFT. */
function notMyCourse(token, suggested) {
  const a = loadRequestForEditing_(token);
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    const S = C_().SHEETS;
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.REQUESTS);
    const r = findOne_(S.REQUESTS, 'Request_ID', a.request.Request_ID);
    if (!r || ['SENT', 'DRAFT'].indexOf(r.Status) === -1) {
      throw new Error('This page can no longer be marked "Not my course". If it is not your course, reply to the invitation email and we will sort it out.');
    }
    const cleanSuggested = sanitizeText_(suggested, 200, false);
    // Wave AW Part 2 (SEC-15): Immediately clear Secure_Token & Token_Expiry so stale links lose roster access.
    updateRow_(S.REQUESTS, r._row, { Status: 'NOT_MY_COURSE', Not_Mine_By: a.email, Not_Mine_Suggested: cleanSuggested, Secure_Token: '', Token_Expiry: '' });
    sendTemplate_('CF-4', a.email, firstNameFor_(a.email), { course: r.Offering, quarter: quarterLabel_(r.Quarter) }, r.Request_ID);
    if (C_().ADMIN_EMAIL) {
      sendTemplate_('CF-5', C_().ADMIN_EMAIL, '', { course: r.Offering, section: '', quarter: quarterLabel_(r.Quarter), instructorName: a.email,
        suggested: cleanSuggested, rosterUrl: appUrl_({ view: 'roster', q: r.Quarter }), dueLong: r.Due_Date ? dateLong_(r.Due_Date) : '' }, r.Request_ID);
    }
    logEvent_({ action: C_().ACTIONS.CF_NOT_MY_COURSE, evaluationId: r.Request_ID, actorEmail: a.email });
    return true;
  } finally {
    lockSvc.releaseLock();
  }
}

/* The administrator sends a corrected page to the right instructor(s), with the same due date. */
function reissueRequest(requestId, instructorEmails) {
  const actor = assertAdminOrGpc_();
  const emails = splitList_(instructorEmails).filter(function(e) { return /^[^@\s]+@uw\.edu$/.test(e); });
  if (!emails.length) throw new Error('Enter at least one @uw.edu address.');
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    const S = C_().SHEETS;
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.REQUESTS);
    const r = findOne_(S.REQUESTS, 'Request_ID', requestId);
    if (!r || r.Status !== 'NOT_MY_COURSE') throw new Error('Only a page marked "Not my course" can be re-sent.');
    if (typeof assertCoInstructorNotRecusedGpc_ === 'function') assertCoInstructorNotRecusedGpc_(r, emails);
    const t = newToken_();
    const id = newId_('CF');
    const names = emails.map(instructorNameForEmail_);
    let reminderCount = 0;
    try {
      reminderCount = remindersPassed_(cfWindowFor_(r.Quarter), todayIso_());
    } catch (err) { reminderCount = 0; }
    ensureSentAtColumn_();
    appendObjects_(S.REQUESTS, [{ Request_ID: id, Request_Key: r.Request_Key, Quarter: r.Quarter, Offering: r.Offering, Instructor_Names: names.join(' / '),
      Instructor_Emails: emails.join(', '), Status: 'SENT', Secure_Token: t.token, Token_Expiry: r.Token_Expiry || t.expiry, Due_Date: r.Due_Date,
      Reminder_Count: reminderCount, Sent_At: nowIso_(), Created_At: nowIso_() }]);
    updateRow_(S.REQUESTS, r._row, { Status: 'REISSUED', Secure_Token: '', Token_Expiry: '' });   // the new row carries the same Request_Key
    const n = activeStudentsForRequest_(r).length;
    emails.forEach(function(em) {
      sendTemplate_('CF-1', em, firstNameFor_(em), { course: r.Offering, quarter: quarterLabel_(r.Quarter), n: n, url: appUrl_({ f: t.token }),
        notMineUrl: appUrl_({ f: t.token, nmc: 1 }), dueLong: dateLong_(r.Due_Date), dueShort: dateShort_(r.Due_Date) }, id);
    });
    logEvent_({ action: C_().ACTIONS.MANUAL_OVERRIDE, evaluationId: id, details: { reissuedFrom: requestId }, actorEmail: actor });
    return id;
  } finally {
    lockSvc.releaseLock();
  }
}

/* The Time Schedule name the Instructors sheet holds for an address (e.g. 'Marwick,B'), or the address itself. */
function instructorNameForEmail_(email) {
  const rec = findOne_(C_().SHEETS.INSTRUCTORS, 'Email', normEmail_(email));
  return rec && rec.TS_Name ? String(rec.TS_Name) : email;
}

/* ---------- Follow-up flags ---------- */

function openFollowup_(req, studentEmail) {
  const S = C_().SHEETS;
  const c = readTable_(S.COMMENTS).filter(function(x) { return x.Request_ID === req.Request_ID && normEmail_(x.Student_Email) === studentEmail; })[0];
  if (!c) return;
  if (findOne_(S.FOLLOWUPS, 'Feedback_ID', c.Feedback_ID)) return;
  const student = findOne_(S.STUDENTS, 'Email', studentEmail) || { Email: studentEmail };
  appendObjects_(S.FOLLOWUPS, [{ Followup_ID: newId_('FU'), Feedback_ID: c.Feedback_ID, Student_Email: studentEmail, Quarter: req.Quarter,
    Opened_At: todayIso_(), Handled_By: reviewerFor_(student), Status: 'OPEN' }]);
  logEvent_({ action: C_().ACTIONS.FOLLOWUP_OPENED, evaluationId: c.Feedback_ID, actorEmail: 'SYSTEM' });
}

/* ---------- The GPC's quarterly check and release ---------- */

/* Comments the caller may check: the GPC sees every student except their own advisees; the alternate
   sees only those. */
function reviewableStudents_(email) {
  return readTable_(C_().SHEETS.STUDENTS).filter(function(s) { return canReviewStudent_(email, s); }).map(function(s) { return normEmail_(s.Email); });
}

/* Wave AS Part 4: makes sure the request table can hold the day a page was sent. Returns false,
   and changes nothing, if the column cannot be added, so sending never fails because of it. */
function ensureSentAtColumn_() {
  try {
    ensureSheetColumns_(C_().SHEETS.REQUESTS, ['Sent_At']);
    return true;
  } catch (err) {
    logWarn_('CourseFeedback.ensureSentAtColumn', 'Could not add the Sent_At column', { error: err.message });
    return false;
  }
}

/* Wave AS Part 4: unsubmitted course feedback pages for the quarter, scoped to courses that
   contain at least one active student the caller reviews (honoring recusal). */
function notSubmittedForReviewer_(quarter, mine, students, w) {
  const S = C_().SHEETS;
  const summary = { total: 0, submitted: 0, notSubmitted: 0, notStarted: 0, sent: 0, draft: 0, notMyCourse: 0 };
  if (!quarter || !mine || !mine.length) return { list: [], summary: summary };
  const mineSet = {};
  mine.forEach(function(em) { mineSet[em] = true; });
  const stuByKey = {};
  readTable_(S.ENROLLMENTS).forEach(function(e) {
    if (e.Quarter !== quarter || e.Exclusion_Reason || !e.Request_Key) return;
    const em = normEmail_(e.Student_Email);
    if (!mineSet[em]) return;
    if (!stuByKey[e.Request_Key]) stuByKey[e.Request_Key] = {};
    stuByKey[e.Request_Key][em] = (students[em] && students[em].Name) || em;
  });
  const rank = { NOT_MY_COURSE: 0, SENT: 1, DRAFT: 2, NOT_STARTED: 3 };
  const list = [];
  readTable_(S.REQUESTS).forEach(function(r) {
    if (r.Quarter !== quarter) return;
    const st = String(r.Status || 'NOT_STARTED');
    if (st === 'REISSUED' || st === 'CLOSED') return;
    const stuMap = stuByKey[r.Request_Key];
    const stuEmails = stuMap ? Object.keys(stuMap) : [];
    if (!stuEmails.length) return;
    summary.total++;
    if (st === 'SUBMITTED') {
      summary.submitted++;
      return;
    }
    summary.notSubmitted++;
    if (st === 'NOT_STARTED') summary.notStarted++;
    else if (st === 'SENT') summary.sent++;
    else if (st === 'DRAFT') summary.draft++;
    else if (st === 'NOT_MY_COURSE') summary.notMyCourse++;
    const dueIso = r.Due_Date || (w && w.due) || '';
    const invitedIso = String(r.Sent_At || '').trim().slice(0, 10);
    list.push({
      requestId: r.Request_ID,
      offering: r.Offering || '',
      instructors: r.Instructor_Names || '',
      emails: r.Instructor_Emails || '',
      status: st,
      invitedDate: invitedIso,
      invitedLong: invitedIso ? dateLong_(invitedIso) : '',
      dueDate: dueIso,
      dueLong: dueIso ? dateLong_(dueIso) : '',
      reminderCount: Number(r.Reminder_Count || 0),
      studentCount: stuEmails.length,
      students: stuEmails.map(function(em) { return stuMap[em]; }).sort()
    });
  });
  list.sort(function(a, b) {
    const ra = rank[a.status] !== undefined ? rank[a.status] : 9;
    const rb = rank[b.status] !== undefined ? rank[b.status] : 9;
    return ra - rb || String(a.offering).localeCompare(String(b.offering));
  });
  return { list: list, summary: summary };
}

function releasePageData(quarter) {
  if (typeof gprTimingStart_ === 'function') gprTimingStart_();
  const markStep = typeof gprTimingMark_ === 'function' ? gprTimingMark_ : function() {};
  const email = activeEmail_();
  const S = C_().SHEETS;
  if (typeof batchReadTables_ === 'function') {
    const batchSpec = {};
    batchSpec[S.STUDENTS] = 'A:T';
    batchSpec[S.REVIEWS] = 'A:N';
    batchSpec[S.ENROLLMENTS] = '';
    batchSpec[S.REQUESTS] = '';
    batchSpec[S.COMMENTS] = '';
    batchSpec[S.FOLLOWUPS] = '';
    batchSpec[S.RECORDS] = '';
    batchSpec[S.SCHEDULE] = '';
    batchReadTables_(batchSpec);
  }
  markStep('Batch preload');
  const mine = reviewableStudents_(email);
  if (!mine.length && !isGpc_(email) && !isAlternate_(email)) throw new Error('This page is for the Graduate Program Coordinator or alternate reviewer.');
  const w = quarter ? cfWindowFor_(quarter) : null;
  const comments = readTable_(S.COMMENTS).filter(function(c) { return c.Quarter === quarter && mine.indexOf(normEmail_(c.Student_Email)) !== -1 && c.Status !== 'DRAFT'; });
  const students = {};
  readTable_(S.STUDENTS).forEach(function(s) { students[normEmail_(s.Email)] = s; });
  const followups = readTable_(S.FOLLOWUPS).filter(function(f) { return mine.indexOf(normEmail_(f.Student_Email)) !== -1 && f.Status === 'OPEN'; });
  const today = todayIso_();
  const pendingPages = notSubmittedForReviewer_(quarter, mine, students, w);
  return {
    quarter: quarter, quarterLabel: quarterLabel_(quarter), releaseDate: w ? dateLong_(w.release) : '',
    todayIso: today,
    window: w,
    dueLong: w ? dateLong_(w.due) : '',
    recordYear: feedbackYearForQuarter_(quarter),
    notSubmitted: pendingPages.list,
    requestSummary: pendingPages.summary,
    releaseSplit: releaseSplit_(comments.filter(function(c) { return !c.Released_At; }).map(function(c) { return c.Status; })),
    comments: comments.map(function(c) {
      const s = students[normEmail_(c.Student_Email)] || {};
      return { id: c.Feedback_ID, student: s.Name || c.Student_Email, studentEmail: normEmail_(c.Student_Email), subfield: s.Subfield || '', course: c.Course, instructors: c.Instructor_Names,
        contact: c.Contact, written: c.Rating_Written, discussion: c.Rating_Discussion, literature: c.Rating_Literature, strength: c.Strength,
        nextStep: c.Next_Step, status: c.Status, returnedReason: c.Returned_Reason, returnUntil: c.Return_Until, released: !!c.Released_At };
    }),
    followups: followups.map(function(f) {
      const t = followupTiming_(String(f.Opened_At).slice(0, 10), today, f.Status, f.Reminder_Sent_At);
      const c = findOne_(S.COMMENTS, 'Feedback_ID', f.Feedback_ID) || {};
      return { id: f.Followup_ID, student: (students[normEmail_(f.Student_Email)] || {}).Name || f.Student_Email, studentEmail: normEmail_(f.Student_Email), course: c.Course || '',
        note: c.Followup_Note || '', day: t.day, deadline: dateLong_(t.deadline), overdue: t.overdue };
    }),
    records: recordsForReviewer_(email),
    timing: typeof gprTimingReport_ === 'function' ? gprTimingReport_() : null
  };
}

function loadCommentForReviewer_(feedbackId) {
  const email = activeEmail_();
  const c = findOne_(C_().SHEETS.COMMENTS, 'Feedback_ID', feedbackId);
  if (!c) throw new Error('Comment not found.');
  const stuEmail = normEmail_(c.Student_Email);
  const s = findOne_(C_().SHEETS.STUDENTS, 'Email', stuEmail) || { Email: stuEmail };
  if (!canReviewStudent_(email, s)) throw new Error('You cannot review this comment (recusal).');
  return { c: c, email: email };
}

/* The GPC's four-item check passed. */
function checkComment(feedbackId) {
  const runCheck = function() {
    const x = loadCommentForReviewer_(feedbackId);
    updateRow_(C_().SHEETS.COMMENTS, x.c._row, { Status: nextCommentStatus_(x.c.Status === 'REVISED_AFTER_RELEASE' ? 'REVISED_AFTER_RELEASE' : x.c.Status, 'check') });
    logEvent_({ action: C_().ACTIONS.CF_CHECKED, evaluationId: feedbackId, actorEmail: x.email });
    return true;
  };
  return typeof withGprScriptLock_ === 'function' ? withGprScriptLock_(runCheck, [C_().SHEETS.COMMENTS]) : runCheck();
}

/* Returns a comment to the instructor with a logged reason; the GPC never edits the words. */
function returnComment(feedbackId, reason, gpcNote) {
  if (!String(reason || '').trim()) throw new Error('Give the reason the instructor will see.');
  const runReturn = function() {
    const x = loadCommentForReviewer_(feedbackId);
    const S = C_().SHEETS;
    const next = x.c.Status === 'REVISED_AFTER_RELEASE' ? nextCommentStatus_('REVISED_AFTER_RELEASE', 'return') : nextCommentStatus_(x.c.Status, 'return');
    const until = addDays_(todayIso_(), C_().CF_RETURN_DAYS);
    updateRow_(S.COMMENTS, x.c._row, { Status: next, Returned_Reason: sanitizeText_(reason, 1000), Return_Until: until, GPC_Note: sanitizeText_(gpcNote || '', 1000) });
    const r = findOne_(S.REQUESTS, 'Request_ID', x.c.Request_ID);
    if (r) {
      const minExpiryMs = isoToUtc_(until) + 7 * 86400000;
      const curExpiryMs = r.Token_Expiry ? new Date(r.Token_Expiry).getTime() : 0;
      if (!curExpiryMs || isNaN(curExpiryMs) || curExpiryMs < minExpiryMs) {
        updateRow_(S.REQUESTS, r._row, { Token_Expiry: new Date(minExpiryMs).toISOString() });
      }
      splitList_(r.Instructor_Emails).forEach(function(em) {
        sendTemplate_('CF-6', em, firstNameFor_(em), { course: r.Offering, quarter: quarterLabel_(r.Quarter), url: appUrl_({ f: r.Secure_Token }), reviseByLong: dateLong_(until) }, x.c.Feedback_ID);
      });
    }
    logEvent_({ action: C_().ACTIONS.CF_RETURNED, evaluationId: feedbackId, details: { reason: reason }, actorEmail: x.email });
    return until;
  };
  return typeof withGprScriptLock_ === 'function' ? withGprScriptLock_(runReturn, [C_().SHEETS.COMMENTS, C_().SHEETS.REQUESTS]) : runReturn();
}

/* Resolves a comment that went to the student only (STUDENT_ONLY → RESOLVED). */
function resolveComment(feedbackId) {
  const runResolve = function() {
    const x = loadCommentForReviewer_(feedbackId);
    if (x.c.Status !== 'STUDENT_ONLY') {
      const statusLabel = typeof uwHumanStatus_ === 'function' ? uwHumanStatus_(x.c.Status) : String(x.c.Status || '').toLowerCase().replace(/_/g, ' ');
      throw new Error('Only a comment released to the student only can be resolved; this one is ' + statusLabel + ' and cannot be.');
    }
    updateRow_(C_().SHEETS.COMMENTS, x.c._row, { Status: nextCommentStatus_('STUDENT_ONLY', 'resolve') });
    logEvent_({ action: C_().ACTIONS.CF_CHECKED, evaluationId: feedbackId, oldStatus: 'STUDENT_ONLY', newStatus: 'RESOLVED', actorEmail: x.email });
    return true;
  };
  return typeof withGprScriptLock_ === 'function' ? withGprScriptLock_(runResolve, [C_().SHEETS.COMMENTS]) : runResolve();
}

/* Releases the quarter's comments for the students the caller reviews.
   The student gets CF-9 only if a comment with text was released to them; the advisor gets CF-10 only
   for comments they can see (RELEASED, not STUDENT_ONLY). NO_CONTACT rows are still released, for the
   coverage line, but on their own send no email. Runs under the script lock so a double click
   cannot release twice. */
function releaseQuarter(quarter) {
  const email = activeEmail_();
  const mine = reviewableStudents_(email);
  if (!mine.length && !isGpc_(email) && !isAlternate_(email)) throw new Error('Only the Graduate Program Coordinator (GPC) or alternate reviewer can release course feedback.');
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(String(quarter || ''))) throw new Error('Choose a quarter.');
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    const S = C_().SHEETS;
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.COMMENTS);
    const comments = readTable_(S.COMMENTS).filter(function(c) { return c.Quarter === quarter && mine.indexOf(normEmail_(c.Student_Email)) !== -1 && !c.Released_At; });
    const unchecked = comments.filter(function(c) { return c.Status === 'SUBMITTED' || c.Status === 'REVISED'; });
    if (unchecked.length) throw new Error(unchecked.length + ' comment(s) still need your check before release.');
    const now = nowIso_();
    const notified = {};
    const advisorSees = {};
    const advisorCounts = {};
    comments.forEach(function(c) {
      let status = c.Status;
      if (status === 'CHECKED') status = nextCommentStatus_('CHECKED', 'release');
      else if (status === 'RETURNED') status = nextCommentStatus_('RETURNED', 'releaseDay');
      else if (status !== 'NO_CONTACT') return;
      updateRow_(S.COMMENTS, c._row, { Status: status, Released_At: now });
      const st = normEmail_(c.Student_Email);
      if (status === 'NO_CONTACT') return;
      notified[st] = true;
      if (commentVisibility_(status).advisor) advisorSees[st] = true;
    });
    Object.keys(notified).forEach(function(st) {
      const s = findOne_(S.STUDENTS, 'Email', st) || {};
      sendTemplate_('CF-9', st, studentFirstNameFor_(s, st), { quarter: quarterLabel_(quarter), url: appUrl_({ view: 'student' }) }, quarter);
      if (!advisorSees[st]) return;
      splitList_(s.Advisor_Emails).forEach(function(a) { advisorCounts[a] = (advisorCounts[a] || 0) + 1; });
    });
    Object.keys(advisorCounts).forEach(function(a) {
      sendTemplate_('CF-10', a, firstNameFor_(a), { quarter: quarterLabel_(quarter), n: advisorCounts[a], url: appUrl_({ view: 'advisor' }) }, quarter);
    });
    logEvent_({ action: C_().ACTIONS.CF_RELEASED, evaluationId: quarter, details: { students: Object.keys(notified).length }, actorEmail: email });
    return Object.keys(notified).length;
  } finally {
    lockSvc.releaseLock();
  }
}

/* Records a follow-up conversation. createInterim: the GPC confirms an interim check-in. */
function closeFollowup(followupId, outcome, contactDate, createInterim) {
  const email = activeEmail_();
  const msg = validateFollowupOutcome_(outcome, contactDate);
  if (msg) throw new Error(msg);
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    const S = C_().SHEETS;
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.FOLLOWUPS);
    const f = findOne_(S.FOLLOWUPS, 'Followup_ID', followupId);
    if (!f) throw new Error('Follow-up not found.');
    const stuEmail = normEmail_(f.Student_Email);
    const s = findOne_(S.STUDENTS, 'Email', stuEmail) || { Email: stuEmail };
    // Wave AW Part 2 (SEC-13): Only the authorized reviewer (canReviewStudent_) may close follow-ups (no Advisor_Emails bypass).
    if (!canReviewStudent_(email, s)) throw new Error('You cannot close this follow-up.');
    if (f.Status === 'CLOSED') throw new Error('This follow-up has already been recorded.');
    let interimId = '';
    if (outcome === 'Raised as an interim check-in' && createInterim && canReviewStudent_(email, s)) interimId = createInterimReview_(s, '', 3, false, email);
    updateRow_(S.FOLLOWUPS, f._row, { Status: 'CLOSED', Outcome: outcome, Contact_Date: contactDate, Interim_Review_ID: interimId });
    logEvent_({ action: C_().ACTIONS.FOLLOWUP_CLOSED, evaluationId: followupId, details: { outcome: outcome }, actorEmail: email });
    return interimId;
  } finally {
    lockSvc.releaseLock();
  }
}

/* ---------- Yearly Course Feedback Record ---------- */

/* The window for the record released in spring `year`: the previous spring and summer, autumn and
   this winter. */
function recordWindow_(year) {
  return { label: 'SPR' + (year - 1) + '–WIN' + year, quarters: ['SPR' + (year - 1), 'SUM' + (year - 1), 'AUT' + (year - 1), 'WIN' + year] };
}

/* Wave AS Part 4: the label of the yearly record a quarter belongs to. AUT2026 and WIN2027 both
   belong to the record released in spring 2027 (SPR2026–WIN2027). Returns '' for a bad quarter code. */
function feedbackYearForQuarter_(quarter) {
  const parts = /^(AUT|WIN|SPR|SUM)(\d{4})$/.exec(String(quarter || ''));
  if (!parts) return '';
  const term = parts[1];
  const year = Number(parts[2]);
  const releaseYear = term === 'WIN' ? year : year + 1;
  return recordWindow_(releaseYear).label;
}

/* Wave AS Part 4: counts behind the last two steps of the Roster stepper. Counts only, for all
   students in the quarter, so the page can tick a step when the saved data says it is complete. */
function courseFeedbackProgress_(quarter) {
  const S = C_().SHEETS;
  const recordYear = feedbackYearForQuarter_(quarter);
  const progress = { comments: 0, needsCheck: 0, unreleased: 0, recordYear: recordYear, records: 0, recordsUnreleased: 0, recordsMissingPdf: 0 };
  if (!recordYear) return progress;
  readTable_(S.COMMENTS).forEach(function(c) {
    if (c.Quarter !== quarter || c.Status === 'DRAFT') return;
    progress.comments++;
    if (c.Status === 'SUBMITTED' || c.Status === 'REVISED' || c.Status === 'REVISED_AFTER_RELEASE') progress.needsCheck++;
    if (!c.Released_At) progress.unreleased++;
  });
  const wantedYear = normFeedbackYear_(recordYear);
  readTable_(S.RECORDS).forEach(function(r) {
    if (normFeedbackYear_(r.Feedback_Year) !== wantedYear) return;
    progress.records++;
    if (!r.Released_At) progress.recordsUnreleased++;
    if (r.Released_At && !String(r.PDF_File_ID || '').trim()) progress.recordsMissingPdf++;
  });
  return progress;
}

function recordFor_(studentEmail, quarters, viewer, opts) {
  const S = C_().SHEETS;
  const reqs = readTable_(S.REQUESTS);
  const seenOfferings = {};
  const offerings = readTable_(S.ENROLLMENTS).filter(function(e) {
    if (normEmail_(e.Student_Email) !== studentEmail || quarters.indexOf(e.Quarter) === -1 || e.Exclusion_Reason) return false;
    const key = e.Quarter + '|' + (e.Request_Key || (e.Curric + ' ' + e.Course_Number));
    if (seenOfferings[key]) return false;
    seenOfferings[key] = true;
    return true;
  }).map(function(e) {
    const req = reqs.filter(function(r) { return r.Request_Key === e.Request_Key && r.Quarter === e.Quarter && ['NOT_MY_COURSE', 'REISSUED'].indexOf(r.Status) === -1; })[0];
    const submitted = !!readTable_(S.COMMENTS).filter(function(c) { return req && c.Request_ID === req.Request_ID && normEmail_(c.Student_Email) === studentEmail && c.Status !== 'DRAFT'; })[0];
    return { course: e.Curric + ' ' + e.Course_Number, quarter: e.Quarter, submitted: submitted };
  });
  const comments = readTable_(S.COMMENTS).filter(function(c) { return normEmail_(c.Student_Email) === studentEmail && quarters.indexOf(c.Quarter) !== -1; })
    .map(function(c) {
      return { course: c.Course, quarter: c.Quarter, instructorNames: String(c.Instructor_Names || '').split(/\s*\/\s*/).filter(Boolean),
        contact: c.Contact, written: c.Rating_Written, discussion: c.Rating_Discussion, literature: c.Rating_Literature, strength: c.Strength,
        nextStep: c.Next_Step, status: c.Status, releasedAt: c.Released_At, gpcNote: c.GPC_Note };
    });
  const followups = readTable_(S.FOLLOWUPS).filter(function(f) { return normEmail_(f.Student_Email) === studentEmail && quarters.indexOf(f.Quarter) !== -1; })
    .map(function(f) { return { quarter: f.Quarter, outcome: f.Outcome, contactDate: f.Contact_Date, status: f.Status }; });
  return { offerings: offerings, comments: comments, followups: followups,
           built: buildFeedbackRecord_(offerings, comments, followups, viewer, '', opts) };
}

/* Assembles a draft record for every student with feedback in the window. */
function buildFeedbackRecords_(year, actor) {
  const S = C_().SHEETS, w = recordWindow_(year);
  const existing = {};
  readTable_(S.RECORDS).forEach(function(r) { if (r.Feedback_Year === w.label) existing[normEmail_(r.Student_Email)] = r; });
  const students = {};
  readTable_(S.ENROLLMENTS).forEach(function(e) { if (w.quarters.indexOf(e.Quarter) !== -1 && !e.Exclusion_Reason) students[normEmail_(e.Student_Email)] = true; });
  const rows = [];
  Object.keys(students).forEach(function(em) {
    const rec = recordFor_(em, w.quarters, 'student').built;
    if (existing[em]) updateRow_(S.RECORDS, existing[em]._row, { Coverage: rec.coverage });
    else rows.push({ Record_ID: newId_('REC'), Student_Email: em, Feedback_Year: w.label, Coverage: rec.coverage });
  });
  appendObjects_(S.RECORDS, rows);
  logEvent_({ action: C_().ACTIONS.MANUAL_OVERRIDE, evaluationId: w.label, details: { records: Object.keys(students).length }, actorEmail: actor || 'SYSTEM' });
  return Object.keys(students).length;
}

function feedbackYearSortKey_(yr) {
  const m = String(yr || '').match(/(\d{4})\s*$/);
  return m ? Number(m[1]) : 0;
}

function recordsForReviewer_(email) {
  const mine = reviewableStudents_(email);
  const S = C_().SHEETS;
  return readTable_(S.RECORDS).filter(function(r) { return mine.indexOf(normEmail_(r.Student_Email)) !== -1; }).map(function(r) {
    const s = findOne_(S.STUDENTS, 'Email', normEmail_(r.Student_Email)) || {};
    const pdfId = String(r.PDF_File_ID || '').trim();
    return { id: r.Record_ID, student: s.Name || r.Student_Email, studentEmail: normEmail_(r.Student_Email), subfield: s.Subfield || '', year: r.Feedback_Year, coverage: r.Coverage,
             synthesis: r.GPC_Synthesis || '', released: !!r.Released_At, releasedAt: String(r.Released_At || '').trim(),
             pdfFileId: pdfId, pdfUrl: pdfId ? ('https://drive.google.com/file/d/' + encodeURIComponent(pdfId) + '/view') : '',
             pdfError: String(r.PDF_Error || '').trim() };
  }).sort(function(a, b) {
    return feedbackYearSortKey_(b.year) - feedbackYearSortKey_(a.year)
      || String(b.year || '').localeCompare(String(a.year || ''))
      || String(a.student || '').localeCompare(String(b.student || ''));
  });
}

/* The GPC's optional 2–4 sentence synthesis, written without AI drafting. */
function saveSynthesis(recordId, text) {
  const runSave = function() {
    const email = activeEmail_();
    const r = findOne_(C_().SHEETS.RECORDS, 'Record_ID', recordId);
    if (!r) throw new Error('Record not found.');
    const stuEmail = normEmail_(r.Student_Email);
    const s = findOne_(C_().SHEETS.STUDENTS, 'Email', stuEmail) || { Email: stuEmail };
    if (!canReviewStudent_(email, s)) throw new Error('You cannot edit this record (recusal).');
    // Wave AW Part 2: Protect already-released yearly records from silent post-release synthesis tampering.
    if (r.Released_At) throw new Error('This yearly record has already been released and cannot be edited.');
    updateRow_(C_().SHEETS.RECORDS, r._row, { GPC_Synthesis: sanitizeText_(text, 1500) });
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: C_().ACTIONS.MANUAL_OVERRIDE, evaluationId: recordId, details: { action: 'saveSynthesis' }, actorEmail: email });
    }
    return true;
  };
  return typeof withGprScriptLock_ === 'function' ? withGprScriptLock_(runSave, [C_().SHEETS.RECORDS]) : runSave();
}

function normFeedbackYear_(s) {
  return String(s || '').trim().replace(/[\u2013\u2014-]/g, '–');
}

/* Releases the year's records the caller reviews; builds and shares each PDF and links it in Feedback_Records. */
function releaseRecords(feedbackYear) {
  const email = activeEmail_();
  const mine = reviewableStudents_(email);
  if (!mine.length && !isGpc_(email) && !isAlternate_(email)) throw new Error('Only the Graduate Program Coordinator (GPC) or alternate reviewer can release Course Feedback Records.');
  const wantedYear = normFeedbackYear_(feedbackYear);
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    const S = C_().SHEETS, now = nowIso_();
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.RECORDS);
    let n = 0;
    readTable_(S.RECORDS).forEach(function(r) {
      if (normFeedbackYear_(r.Feedback_Year) !== wantedYear || r.Released_At || mine.indexOf(normEmail_(r.Student_Email)) === -1) return;
      const upd = { Released_At: now, Released_By: email };
      if (typeof generateFeedbackRecordPdf_ === 'function') {
        try {
          const pdf = generateFeedbackRecordPdf_(r);
          if (pdf && pdf.id) {
            upd.PDF_File_ID = pdf.id;
            if (r.PDF_Error) {
              if (typeof ensureSheetColumns_ === 'function') ensureSheetColumns_(S.RECORDS, ['PDF_Error']);
              upd.PDF_Error = '';
            }
          }
        } catch (err) {
          if (typeof ensureSheetColumns_ === 'function') ensureSheetColumns_(S.RECORDS, ['PDF_Error']);
          upd.PDF_Error = sanitizeText_(String(err.message || err || 'Could not generate PDF.'), 500);
          logWarn_('CourseFeedback.releaseRecords', 'Could not build Course Feedback Record PDF', { recordId: r.Record_ID, error: err.message });
        }
      }
      updateRow_(S.RECORDS, r._row, upd);
      const s = findOne_(S.STUDENTS, 'Email', normEmail_(r.Student_Email)) || {};
      sendTemplate_('CF-11', normEmail_(r.Student_Email), studentFirstNameFor_(s, normEmail_(r.Student_Email)), { feedbackYear: wantedYear.replace('–', ' to '), url: appUrl_({ view: 'student' }) }, r.Record_ID);
      n++;
    });
    logEvent_({ action: C_().ACTIONS.RECORD_RELEASED, evaluationId: wantedYear, details: { records: n }, actorEmail: email });
    return n;
  } finally {
    lockSvc.releaseLock();
  }
}

/* Wave AT Part 3 (Advanced): Reopens a CLOSED or SUBMITTED course feedback page to DRAFT so the
   instructor can submit or revise via their link. Requires a reason (>= 5 chars). */
function reopenFeedbackPage(requestId, reason) {
  const actor = assertAdminOrGpc_();
  const cleanReason = sanitizeText_(reason || '', 1000);
  if (cleanReason.length < 5) throw new Error('Please provide a reason (at least 5 characters).');
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    const S = C_().SHEETS;
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.REQUESTS);
    const req = findOne_(S.REQUESTS, 'Request_ID', requestId);
    if (!req) throw new Error('Course feedback page not found.');
    const prevStatus = String(req.Status || '').trim();
    if (prevStatus !== 'CLOSED' && prevStatus !== 'SUBMITTED') {
      throw new Error('Only closed or submitted course feedback pages can be reopened (current status: ' + prevStatus + ').');
    }
    const w = cfWindowFor_(req.Quarter);
    const minExp = new Date(Date.now() + 14 * 86400000).toISOString();
    const releaseExp = w && w.release ? new Date(isoToUtc_(w.release) + 30 * 86400000).toISOString() : minExp;
    const token = String(req.Secure_Token || '').trim() || newToken_().token;
    const tokenExpiry = (String(req.Token_Expiry || '') > minExp) ? req.Token_Expiry : (releaseExp > minExp ? releaseExp : minExp);
    updateRow_(S.REQUESTS, req._row, {
      Status: 'DRAFT',
      Secure_Token: token,
      Token_Expiry: tokenExpiry
    });
    if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush();
    logEvent_({
      action: C_().ACTIONS.MANUAL_OVERRIDE,
      evaluationId: req.Request_ID,
      oldStatus: prevStatus,
      newStatus: 'DRAFT',
      details: { action: 'reopenFeedbackPage', quarter: req.Quarter, offering: req.Offering, reason: cleanReason },
      actorEmail: actor
    });
    return { ok: true, requestId: req.Request_ID, previousStatus: prevStatus, status: 'DRAFT' };
  } finally {
    lockSvc.releaseLock();
  }
}

/* Wave AT Part 3 (Advanced): Un-releases a RELEASED or STUDENT_ONLY course feedback comment back to
   CHECKED or RETURNED (clearing Released_At). Honors recusal and requires a reason (>= 5 chars). */
function unreleaseFeedbackComment(commentId, reason) {
  const email = activeEmail_();
  const cleanReason = sanitizeText_(reason || '', 1000);
  if (cleanReason.length < 5) throw new Error('Please provide a reason (at least 5 characters).');
  const S = C_().SHEETS;
  const c0 = findOne_(S.COMMENTS, 'Comment_ID', commentId);
  if (!c0) throw new Error('Comment not found.');
  const stuEmail0 = normEmail_(c0.Student_Email);
  const stu = findOne_(S.STUDENTS, 'Email', stuEmail0) || { Email: stuEmail0 };
  if (!canReviewStudent_(email, stu)) throw new Error('You cannot update this comment (recusal).');
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.COMMENTS);
    const c = findOne_(S.COMMENTS, 'Comment_ID', commentId);
    if (!c) throw new Error('Comment not found.');
    const prevStatus = String(c.Status || '').trim();
    const nextStatus = nextCommentStatus_(prevStatus, 'unrelease');
    updateRow_(S.COMMENTS, c._row, { Status: nextStatus, Released_At: '' });
    if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush();
    logEvent_({
      action: C_().ACTIONS.MANUAL_OVERRIDE,
      evaluationId: c.Comment_ID,
      oldStatus: prevStatus,
      newStatus: nextStatus,
      details: { action: 'unreleaseFeedbackComment', quarter: c.Quarter, reason: cleanReason },
      actorEmail: email
    });
    return { ok: true, commentId: c.Comment_ID, previousStatus: prevStatus, status: nextStatus };
  } finally {
    lockSvc.releaseLock();
  }
}

/* Wave AT Part 3 (Advanced): Un-releases a released yearly Course Feedback Record back to draft so
   its synthesis can be edited and re-released. Honors recusal and requires a reason (>= 5 chars). */
function unreleaseFeedbackRecord(recordId, reason) {
  const email = activeEmail_();
  const cleanReason = sanitizeText_(reason || '', 1000);
  if (cleanReason.length < 5) throw new Error('Please provide a reason (at least 5 characters).');
  const S = C_().SHEETS;
  const r0 = findOne_(S.RECORDS, 'Record_ID', recordId);
  if (!r0) throw new Error('Record not found.');
  const stuEmailRec = normEmail_(r0.Student_Email);
  const stu = findOne_(S.STUDENTS, 'Email', stuEmailRec) || { Email: stuEmailRec };
  if (!canReviewStudent_(email, stu)) throw new Error('You cannot update this record (recusal).');
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.RECORDS);
    const r = findOne_(S.RECORDS, 'Record_ID', recordId);
    if (!r) throw new Error('Record not found.');
    if (!r.Released_At) throw new Error('This yearly record is not currently released.');
    const upd = { Released_At: '', Released_By: '', PDF_File_ID: '' };
    if (r.PDF_Error) upd.PDF_Error = '';
    updateRow_(S.RECORDS, r._row, upd);
    if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush();
    logEvent_({
      action: C_().ACTIONS.MANUAL_OVERRIDE,
      evaluationId: r.Record_ID,
      oldStatus: 'RELEASED',
      newStatus: 'DRAFT',
      details: { action: 'unreleaseFeedbackRecord', year: r.Feedback_Year, reason: cleanReason },
      actorEmail: email
    });
    return { ok: true, recordId: r.Record_ID, year: r.Feedback_Year, status: 'DRAFT' };
  } finally {
    lockSvc.releaseLock();
  }
}

/* Wave AS Part 4: rebuilds a missing PDF for an already-released yearly Course Feedback Record. */
function retryFeedbackRecordPdf(recordId) {
  const email = activeEmail_();
  const S = C_().SHEETS;
  const r0 = findOne_(S.RECORDS, 'Record_ID', recordId);
  if (!r0) throw new Error('Record not found.');
  const stuEmailRetry = normEmail_(r0.Student_Email);
  const s = findOne_(S.STUDENTS, 'Email', stuEmailRetry) || { Email: stuEmailRetry };
  if (!canReviewStudent_(email, s)) throw new Error('You cannot update this record (recusal).');
  if (!r0.Released_At) throw new Error('Release this record before generating its PDF.');
  const lockSvc = LockService.getScriptLock();
  lockSvc.waitLock(20000);
  try {
    if (typeof invalidateTable_ === 'function') invalidateTable_(S.RECORDS);
    const r = findOne_(S.RECORDS, 'Record_ID', recordId);
    if (!r) throw new Error('Record not found.');
    const existingId = String(r.PDF_File_ID || '').trim();
    if (existingId) {
      return { ok: true, alreadyGenerated: true, pdfFileId: existingId, pdfUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(existingId) + '/view' };
    }
    try {
      const pdf = generateFeedbackRecordPdf_(r);
      if (!pdf || !pdf.id) throw new Error('PDF file was not returned by Drive.');
      const upd = { PDF_File_ID: pdf.id };
      if (r.PDF_Error) {
        if (typeof ensureSheetColumns_ === 'function') ensureSheetColumns_(S.RECORDS, ['PDF_Error']);
        upd.PDF_Error = '';
      }
      updateRow_(S.RECORDS, r._row, upd);
      return { ok: true, pdfFileId: pdf.id, pdfUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(pdf.id) + '/view' };
    } catch (err) {
      const msg = sanitizeText_(String(err.message || err || 'Could not generate PDF.'), 500);
      try {
        if (typeof ensureSheetColumns_ === 'function') ensureSheetColumns_(S.RECORDS, ['PDF_Error']);
        updateRow_(S.RECORDS, r._row, { PDF_Error: msg });
      } catch (e) {}
      throw new Error('Could not generate the PDF for ' + (s.Name || r.Student_Email) + ': ' + msg);
    }
  } finally {
    lockSvc.releaseLock();
  }
}

/* ---------- Student and advisor views ---------- */

function myCourseFeedback(previewAsEmail) {
  const caller = activeEmail_();
  if (!caller) throw new Error('Sign in with your UW Google account.');
  const preview = (previewAsEmail && typeof gprResolveStaffPreviewAs_ === 'function')
    ? gprResolveStaffPreviewAs_(previewAsEmail, caller, 'student')
    : { active: false, effectiveEmail: caller, previewBy: '' };
  const email = preview.active ? preview.effectiveEmail : caller;
  const S = C_().SHEETS;
  const quarters = {};
  readTable_(S.COMMENTS).forEach(function(c) { if (normEmail_(c.Student_Email) === email && c.Released_At) quarters[c.Quarter] = true; });
  const byQuarter = Object.keys(quarters).sort(function(a, b) { return quarterOrder_(b) - quarterOrder_(a); }).map(function(q) {
    return { quarter: quarterLabel_(q), record: recordFor_(email, [q], 'student', { singleQuarter: true }).built };
  });
  const records = readTable_(S.RECORDS).filter(function(r) { return normEmail_(r.Student_Email) === email && r.Released_At; }).map(function(r) {
    const yr = Number(String(r.Feedback_Year).slice(-4));
    const rec = recordFor_(email, recordWindow_(yr).quarters, 'student').built;
    rec.synthesis = r.GPC_Synthesis || '';
    // Wave AX Part 1: Deterministic Drive URL avoids N+1 DriveApp.getFileById RPCs.
    const pdfId = String(r.PDF_File_ID || '').trim();
    const pdfUrl = pdfId ? ('https://drive.google.com/file/d/' + encodeURIComponent(pdfId) + '/view') : '';
    return { year: r.Feedback_Year, record: rec, pdfUrl: pdfUrl };
  });
  return { email: email, quarters: byQuarter, records: records };
}

function adviseesCourseFeedback(previewAsEmail) {
  const caller = activeEmail_();
  if (!caller) throw new Error('Sign in with your UW Google account.');
  const preview = (previewAsEmail && typeof gprResolveStaffPreviewAs_ === 'function')
    ? gprResolveStaffPreviewAs_(previewAsEmail, caller, 'advisor')
    : { active: false, effectiveEmail: caller, previewBy: '' };
  const email = preview.active ? preview.effectiveEmail : caller;
  const S = C_().SHEETS;
  const advisees = readTable_(S.STUDENTS).filter(function(s) { return splitList_(s.Advisor_Emails).indexOf(email) !== -1; });
  const allComments = readTable_(S.COMMENTS);
  const allFollowups = readTable_(S.FOLLOWUPS);
  return advisees.map(function(s) {
    const em = normEmail_(s.Email);
    const qs = {};
    allComments.forEach(function(c) {
      if (normEmail_(c.Student_Email) === em && c.Released_At && commentVisibility_(c.Status).advisor) qs[c.Quarter] = true;
    });
    allFollowups.forEach(function(f) {
      if (normEmail_(f.Student_Email) === em && f.Quarter && (f.Status === 'OPEN' || f.Status === 'CLOSED')) qs[f.Quarter] = true;
    });
    return { name: s.Name || em, quarters: Object.keys(qs).sort(function(a, b) { return quarterOrder_(b) - quarterOrder_(a); }).map(function(q) {
      return { quarter: quarterLabel_(q), record: recordFor_(em, [q], 'advisor', { singleQuarter: true }).built };
    }) };
  }).filter(function(a) { return a.quarters.length; });
}

function coordinatorSummary() {
  const email = activeEmail_();
  const subfields = coordinatorSubfields_(email);
  if (!subfields.length) throw new Error('This page is for subfield coordinators.');
  const year = C_().CYCLE_YEAR, w = recordWindow_(year);
  const postAdvisorStages = ['PROGRAM_PENDING', 'STUDENT_ACK_PENDING', 'PDF_GENERATING', 'COMPLETED'];
  const allReviews = readTable_(C_().SHEETS.REVIEWS);
  const callerIsGpc = isGpc_(email);
  return readTable_(C_().SHEETS.STUDENTS).filter(function(s) {
    if (subfields.indexOf(s.Subfield) === -1 || s.Status !== 'ACTIVE') return false;
    // Wave AW Part 2: Honor GPC recusal if a subfield coordinator is also the GPC.
    if (callerIsGpc && gpcRecusedFor_(s)) return false;
    return true;
  }).map(function(s) {
    const review = allReviews.filter(function(r) { return normEmail_(r.Student_Email) === normEmail_(s.Email) && Number(r.Cycle) === year && r.Type === 'ANNUAL'; })[0];
    // Wave AW Part 2: Only expose recommendedRating after the advisor has submitted (PROGRAM_PENDING+).
    const adv = (review && postAdvisorStages.indexOf(review.Status) !== -1) ? parseJson_(review.Advisor_Payload) : {};
    return { name: s.Name, subfield: s.Subfield, year: yearInProgram_(s.Entry_Quarter, quarterForDate_(todayIso_())),
             recommendedRating: adv.recommendedRating || '', record: recordFor_(normEmail_(s.Email), w.quarters, 'calibration').built };
  });
}
