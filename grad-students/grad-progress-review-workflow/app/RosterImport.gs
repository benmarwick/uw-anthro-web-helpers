/* ============================================================
   RosterImport.gs: the Roster page's server side . The page receives MyGrad and Time Schedule data from the bookmarklets by postMessage
   (or CSV) and sends it here.
   ============================================================ */

var ROSTER_TA_ALLOC_SPREADSHEET_ID_ = '1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw';
var ROSTER_TA_ALLOC_WEB_APP_URL_ = 'https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec';

/* Normalizes a UW course code or offering segment (e.g. "ARCHY 450 A", "BIO A 344 AB")
   into canonical "PREFIX NNN" form for course-title lookup (Wave AF7). */
function normalizeRosterCourseKey_(raw) {
  const s = String(raw == null ? '' : raw).toUpperCase().replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const m = s.match(/^([A-Z][A-Z\s&]{0,12}?)\s*(\d{3})\b/);
  if (!m) return s;
  return m[1].replace(/\s+/g, ' ').trim() + ' ' + m[2];
}

/* Pure helper (Wave AF7): builds a normalized courseCode -> full UW course title map
   from Students.Courses_JSON plus optional TA Allocation Courses rows. */
function buildRosterCourseTitleMap_(students, extraCourses) {
  const map = {};
  function record(rawCode, rawTitle) {
    const key = normalizeRosterCourseKey_(rawCode);
    const title = String(rawTitle == null ? '' : rawTitle).replace(/\s+/g, ' ').trim();
    if (!key || !title) return;
    if (!map[key] || title.length > map[key].length) {
      map[key] = title;
    }
  }

  (Array.isArray(extraCourses) ? extraCourses : []).forEach(function(c) {
    if (!c || typeof c !== 'object') return;
    const code = c.Course_Code || c.courseCode || c.course || c.code ||
      ((c.Curric || c.curric) && (c.Course_Number || c.number) ? ((c.Curric || c.curric) + ' ' + (c.Course_Number || c.number)) : '');
    const title = c.Title || c.Course_Title || c.title || c.courseTitle || '';
    record(code, title);
  });

  (Array.isArray(students) ? students : []).forEach(function(stu) {
    if (!stu || typeof stu !== 'object') return;
    let list = stu.Courses_JSON !== undefined ? stu.Courses_JSON : stu.courses;
    if (typeof list === 'string') {
      const trimmed = list.trim();
      if (!trimmed || trimmed === '[]') return;
      try { list = JSON.parse(trimmed); } catch (e) { return; }
    }
    if (!Array.isArray(list)) return;
    list.forEach(function(item) {
      if (!item || typeof item !== 'object') return;
      const code = item.course || item.courseCode || item.code || item.Course_Code ||
        ((item.curric || item.Curric) && (item.number || item.Course_Number) ? ((item.curric || item.Curric) + ' ' + (item.number || item.Course_Number)) : '');
      const title = item.title || item.Title || item.courseTitle || item.Course_Title || '';
      record(code, title);
    });
  });

  return map;
}

/* Pure helper (Wave AF7): resolves single or joint offerings (e.g. "ARCHY 450 A / ARCHY 550 A")
   to their full UW course title(s) from titleMap, deduplicating shared joint titles. */
function resolveOfferingTitle_(offering, titleMap) {
  const raw = String(offering == null ? '' : offering).trim();
  const map = (titleMap && typeof titleMap === 'object') ? titleMap : {};
  if (!raw) return '';
  const compactIndex = {};
  Object.keys(map).forEach(function(k) {
    const c = k.replace(/\s+/g, '');
    if (c && !compactIndex[c]) compactIndex[c] = map[k];
  });
  const parts = raw.split(/\s*\/\s*/).filter(Boolean);
  const titles = [];
  const seen = {};
  parts.forEach(function(seg) {
    const key = normalizeRosterCourseKey_(seg);
    if (!key) return;
    const hit = map[key] || compactIndex[key.replace(/\s+/g, '')] || '';
    if (hit) {
      const normHit = hit.toLowerCase();
      if (!seen[normHit]) {
        seen[normHit] = true;
        titles.push(hit);
      }
    }
  });
  return titles.join(' / ');
}

var TA_COURSES_TITLES_MEM_ = null;
const TA_COURSES_TITLES_CACHE_KEY_ = 'ta_alloc_courses_titles_v1';

/* Safe read-only lookup of TA Allocation Master Sheet Courses tab (never throws).
   Wave AX Part 1: Cached 6 hours in ScriptCache + in-request memo so Roster never re-opens TA SS. */
function readTaAllocCoursesForTitlesSafe_() {
  if (TA_COURSES_TITLES_MEM_) return TA_COURSES_TITLES_MEM_;
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      cache = CacheService.getScriptCache();
      const cached = cache && typeof cache.get === 'function' ? cache.get(TA_COURSES_TITLES_CACHE_KEY_) : null;
      if (cached) {
        const pairs = JSON.parse(cached);
        if (Array.isArray(pairs)) {
          TA_COURSES_TITLES_MEM_ = pairs.map(function (p) { return { Course_Code: p[0], Title: p[1] }; });
          return TA_COURSES_TITLES_MEM_;
        }
      }
    }
  } catch (e) {}
  try {
    if (typeof SpreadsheetApp === 'undefined' || !SpreadsheetApp.openById) return [];
    const ss = SpreadsheetApp.openById(ROSTER_TA_ALLOC_SPREADSHEET_ID_);
    if (!ss || !ss.getSheetByName) return [];
    const sh = ss.getSheetByName('Courses');
    if (!sh || !sh.getDataRange) return [];
    const vals = sh.getDataRange().getValues();
    if (!vals || vals.length < 2) return [];
    const hdr = vals[0].map(function(h) { return String(h || '').trim(); });
    const codeIdx = hdr.indexOf('Course_Code');
    const titleIdx = hdr.indexOf('Title') !== -1 ? hdr.indexOf('Title') : hdr.indexOf('Course_Title');
    if (codeIdx === -1 || titleIdx === -1) return [];
    const out = [];
    const pairs = [];
    for (let i = 1; i < vals.length; i++) {
      const code = String(vals[i][codeIdx] || '').trim();
      const title = String(vals[i][titleIdx] || '').trim();
      if (code && title) {
        out.push({ Course_Code: code, Title: title });
        pairs.push([code, title]);
      }
    }
    TA_COURSES_TITLES_MEM_ = out;
    try { if (cache && typeof cache.put === 'function') cache.put(TA_COURSES_TITLES_CACHE_KEY_, JSON.stringify(pairs), 21600); } catch (ce) {}
    return out;
  } catch (e) {
    return [];
  }
}

function scopeCourseTitlesToOfferings_(titleMap, offerings) {
  const full = titleMap || {};
  const list = Array.isArray(offerings) ? offerings : [];
  if (!list.length) return {};
  const scoped = {};
  list.forEach(function (off) {
    String(off || '').split(/\s*\/\s*/).forEach(function (part) {
      const key = normalizeRosterCourseKey_(part);
      if (key && full[key]) scoped[key] = full[key];
    });
  });
  return scoped;
}

function rosterCourseTitlesFor_(students) {
  return buildRosterCourseTitleMap_(students, readTaAllocCoursesForTitlesSafe_());
}

/* Pure helper (Wave R2): format an ISO timestamp as "last updated today",
   "last updated 1 day ago", "last updated N days ago", or "never updated". */
function formatDaysAgoLabel_(isoStr, nowDate) {
  const raw = String(isoStr == null ? '' : isoStr).trim();
  if (!raw) return 'never updated';
  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return 'never updated';
  const ref = (nowDate instanceof Date && !isNaN(nowDate.getTime()))
    ? nowDate
    : (nowDate ? new Date(nowDate) : new Date());
  const refMs = isNaN(ref.getTime()) ? Date.now() : ref.getTime();
  const diffDays = Math.floor((refMs - parsed.getTime()) / 86400000);
  if (diffDays <= 0) return 'last updated today';
  if (diffDays === 1) return 'last updated 1 day ago';
  return 'last updated ' + diffDays + ' days ago';
}

function maxIsoTimestamp_(candidates) {
  let bestMs = -1;
  let bestIso = '';
  (candidates || []).forEach(function(val) {
    if (!val) return;
    const raw = val instanceof Date ? val.toISOString() : String(val).trim();
    if (!raw) return;
    const d = new Date(raw);
    const ms = d.getTime();
    if (!isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      bestIso = raw;
    }
  });
  return bestIso;
}

/* Reads a sheet table without creating missing optional sheets on a read-only page load. */
function readOptionalTableSafe_(sheetName) {
  if (!sheetName) return [];
  try {
    if (typeof TABLE_CACHE_ !== 'undefined' && TABLE_CACHE_[sheetName]) {
      return TABLE_CACHE_[sheetName];
    }
    if (typeof SHEET_CACHE_ !== 'undefined' && typeof getSpreadsheet_ === 'function') {
      if (!SHEET_CACHE_[sheetName] && !getSpreadsheet_().getSheetByName(sheetName)) {
        return [];
      }
    }
    return readTable_(sheetName) || [];
  } catch (e) {
    return [];
  }
}

/* Computes per-button freshness timestamps and labels ("last updated N days ago")
   for every action button on the Roster page using existing sheet timestamps. */
function computeRosterButtonFreshness_(quarter, opts) {
  const o = opts || {};
  const q = String(quarter || '').trim();
  const now = o.now || new Date();
  const S = C_().SHEETS;
  const auditSheetName = C_().AUDIT_LOG_SHEET_NAME || 'Audit_Log';

  const scheduleRows = Array.isArray(o.scheduleRows) ? o.scheduleRows : readOptionalTableSafe_(S.SCHEDULE);
  const enrollRows = Array.isArray(o.enrollmentRows) ? o.enrollmentRows : readOptionalTableSafe_(S.ENROLLMENTS);
  const reqRows = Array.isArray(o.requestRows) ? o.requestRows : readOptionalTableSafe_(S.REQUESTS);
  const studentRows = Array.isArray(o.studentRows) ? o.studentRows : readOptionalTableSafe_(S.STUDENTS);
  const instRows = Array.isArray(o.instructorRows) ? o.instructorRows : readOptionalTableSafe_(S.INSTRUCTORS);
  // Wave AX Part 1: Avoid scanning the entire Audit_Log sheet on every Roster load; read latest-action timestamps
  // maintained in ScriptProperties/CacheService by logEvent_() (unless explicit auditRows are passed in tests).
  const hasExplicitAudit = Array.isArray(o.auditRows);
  const auditRows = hasExplicitAudit ? o.auditRows : [];

  const schedRowDates = scheduleRows
    .filter(function(r) { return !q || String(r.Quarter || '').trim() === q; })
    .map(function(r) { return r.Updated_At; });

  const auditRecordId = function(a) { return String(a.Record_ID || a.Evaluation_ID || '').trim(); };
  const auditAction = function(a) { return String(a.Action || '').trim().toUpperCase(); };
  const auditDetailsText = function(a) { return String(a.Details || ''); };

  const auditSaveDates = [];
  const auditResetDates = [];
  const auditLaunchDates = [];
  const auditStudentsDates = [];
  const auditImportQuarterDates = [];
  const auditReissueDates = [];

  if (!hasExplicitAudit && typeof readRosterFreshnessMap_ === 'function') {
    const fMap = readRosterFreshnessMap_() || {};
    const qUp = q.toUpperCase();
    if (fMap['students:STUDENTS']) auditStudentsDates.push(fMap['students:STUDENTS']);
    if (qUp) {
      if (fMap['saveDates:' + qUp]) auditSaveDates.push(fMap['saveDates:' + qUp]);
      if (fMap['resetDates:' + qUp]) auditResetDates.push(fMap['resetDates:' + qUp]);
      if (fMap['launch:' + qUp]) auditLaunchDates.push(fMap['launch:' + qUp]);
      if (fMap['importQuarter:' + qUp]) auditImportQuarterDates.push(fMap['importQuarter:' + qUp]);
      if (fMap['reissue:' + qUp]) auditReissueDates.push(fMap['reissue:' + qUp]);
    }
  }

  auditRows.forEach(function(a) {
    const act = auditAction(a);
    const recId = auditRecordId(a);
    const ts = a.Timestamp;
    if (!ts) return;
    if ((act === 'CF_SCHEDULE_SAVED' || (act === 'MANUAL_OVERRIDE' && /"schedule"\s*:\s*"saved"/i.test(auditDetailsText(a)))) && (!q || recId === q)) {
      auditSaveDates.push(ts);
    }
    if ((act === 'CF_SCHEDULE_RESET' || (act === 'MANUAL_OVERRIDE' && /"schedule"\s*:\s*"reset"/i.test(auditDetailsText(a)))) && (!q || recId === q)) {
      auditResetDates.push(ts);
    }
    if ((act === 'CF_LAUNCHED' || act === 'LAUNCH') && (!q || recId === q)) {
      auditLaunchDates.push(ts);
    }
    if (act === 'ROSTER_IMPORTED' && recId === 'Students') {
      auditStudentsDates.push(ts);
    }
    if (act === 'ROSTER_IMPORTED' && q && recId === q) {
      auditImportQuarterDates.push(ts);
    }
    if ((act === 'TOKEN_REGENERATED' || act === 'CF_NOT_MY_COURSE' || act === 'MANUAL_OVERRIDE') && (!q || recId === q)) {
      auditReissueDates.push(ts);
    }
  });

  const qEnrollDates = enrollRows
    .filter(function(r) { return !q || String(r.Quarter || '').trim() === q; })
    .map(function(r) { return r.Imported_At; });

  const qReqs = reqRows.filter(function(r) { return !q || String(r.Quarter || '').trim() === q; });
  const qReqCreatedDates = qReqs.map(function(r) { return r.Created_At || r.Updated_At; });
  const qReqActionDates = [];
  const qReqLaunchDates = [];
  qReqs.forEach(function(r) {
    qReqActionDates.push(r.Last_Action_Date, r.Sent_At, r.Submitted_At, r.Updated_At, r.Created_At);
    if (r.Sent_At) qReqLaunchDates.push(r.Sent_At);
    else if (r.Status && r.Status !== 'NOT_STARTED' && r.Created_At) qReqLaunchDates.push(r.Created_At);
  });

  const studentDates = studentRows.map(function(r) { return r.Updated_At; });
  const instDates = instRows.map(function(r) { return r.Checked_At; });

  const saveDatesIso = maxIsoTimestamp_(schedRowDates.concat(auditSaveDates));
  const resetDatesIso = maxIsoTimestamp_(auditResetDates.concat(schedRowDates));
  const enrollIso = maxIsoTimestamp_(qEnrollDates.concat(auditImportQuarterDates)) || maxIsoTimestamp_(qReqCreatedDates);
  const reqActionIso = maxIsoTimestamp_(qReqActionDates);
  const reviewIso = maxIsoTimestamp_([enrollIso, reqActionIso]);
  const launchIso = maxIsoTimestamp_(auditLaunchDates.concat(qReqLaunchDates));
  const studentsIso = maxIsoTimestamp_(studentDates.concat(auditStudentsDates));
  const instIso = maxIsoTimestamp_(instDates);
  const reissueIso = maxIsoTimestamp_([reqActionIso, launchIso].concat(auditReissueDates));
  const addCoIso = maxIsoTimestamp_([reqActionIso, instIso]);

  const pack = function(iso) { return { iso: iso || '', label: formatDaysAgoLabel_(iso, now) }; };
  return {
    saveDates: pack(saveDatesIso),
    resetDates: pack(resetDatesIso),
    getReg: pack(enrollIso),
    getTs: pack(enrollIso),
    preview: pack(enrollIso),
    import: pack(enrollIso),
    review: pack(reviewIso),
    launch: pack(launchIso),
    getPre: pack(studentsIso),
    suggestEmails: pack(instIso),
    saveInstructor: pack(instIso),
    reissue: pack(reissueIso),
    addCoInstructor: pack(addCoIso)
  };
}

/* What the Roster page needs to start. */
/* quarter: the quarter chosen on the Roster page; without one, the active course feedback quarter. */
function rosterPageData(quarter, opts) {
  const bypassCache = Boolean(opts && opts.bypassCache);
  const viewerEmail = assertAdminOrGpc_() || '';
  const q = /^(AUT|WIN|SPR|SUM)\d{4}$/.test(String(quarter || '')) ? String(quarter) : activeCourseFeedbackQuarter_();
  if (!bypassCache && q && typeof gprGetCompressedSnapshot_ === 'function' && typeof gprRosterSnapshotKey_ === 'function') {
    const t0 = Date.now();
    const cached = gprGetCompressedSnapshot_(gprRosterSnapshotKey_(q));
    if (cached && typeof cached === 'object') {
      const elapsed = Date.now() - t0;
      cached.viewerEmail = viewerEmail;
      cached.fromCache = true;
      cached.timing = {
        totalMs: elapsed,
        marks: [{ label: 'CacheService snapshot hit (v' + gprGetDataVersion_() + ')', ms: elapsed }],
        reads: [],
        opens: [],
        cacheHit: true
      };
      return cached;
    }
  }
  if (typeof gprTimingStart_ === 'function') gprTimingStart_();
  const markStep = typeof gprTimingMark_ === 'function' ? gprTimingMark_ : function() {};
  const S = C_().SHEETS;
  if (typeof batchReadTables_ === 'function') {
    const batchSpec = {};
    batchSpec[S.STUDENTS] = '';
    batchSpec[S.INSTRUCTORS] = '';
    batchSpec[S.ENROLLMENTS] = '';
    batchSpec[S.REQUESTS] = '';
    batchSpec[S.COMMENTS] = '';
    batchSpec[S.RECORDS] = '';
    batchSpec[S.SCHEDULE] = '';
    batchReadTables_(batchSpec);
  }
  markStep('Batch preload');
  const today = todayIso_();
  const w = q ? cfWindowFor_(q) : null;
  const inst = instructorsMap_();
  const missingSet = {};
  const missingEmails = [];
  const allRequests = readTable_(C_().SHEETS.REQUESTS);
  const requests = allRequests.filter(function(r) { return r.Quarter === q; }).map(function(r) {
    const missing = r.Status === 'NOT_STARTED' ? pageMissingInstructors_(r, inst) : [];
    missing.forEach(function(name) {
      const key = normalizeInstructorName_(name);
      if (!missingSet[key]) {
        missingSet[key] = true;
        missingEmails.push(name);
      }
    });
    const reqUpdated = maxIsoTimestamp_([r.Last_Action_Date, r.Sent_At, r.Submitted_At, r.Updated_At, r.Created_At]);
    return {
      requestId: r.Request_ID,
      offering: r.Offering,
      instructors: r.Instructor_Names,
      emails: r.Instructor_Emails,
      status: r.Status,
      missing: missing,
      lastUpdated: reqUpdated,
      lastUpdatedLabel: formatDaysAgoLabel_(reqUpdated)
    };
  });
  const students = readTable_(C_().SHEETS.STUDENTS);
  const instRows = readTable_(C_().SHEETS.INSTRUCTORS);
  const enrollRows = readTable_(C_().SHEETS.ENROLLMENTS);
  const blankAdvisorCount = students.filter(function(s) {
    return !String(s.Advisor_Emails || '').trim();
  }).length;
  const fullCourseTitles = rosterCourseTitlesFor_(students);
  const quarterOfferings = requests.map(function(r) { return r.offering; });
  const courseTitles = quarterOfferings.length ? scopeCourseTitlesToOfferings_(fullCourseTitles, quarterOfferings) : fullCourseTitles;
  const buttonFreshness = computeRosterButtonFreshness_(q, {
    requestRows: allRequests,
    studentRows: students,
    instructorRows: instRows,
    enrollmentRows: enrollRows
  });
  // Wave AX Part 1: Fold launchReviewData into rosterPageData (1 RPC instead of 2; omit duplicate pages array).
  const launchReview = q
    ? buildLaunchReviewData_(q, {
        w: w,
        studentRows: students,
        instRows: instRows,
        instMap: inst,
        enrollRows: enrollRows,
        allRequests: allRequests,
        courseTitles: courseTitles,
        includePages: false
      })
    : null;
  const result = {
    viewerEmail: viewerEmail,
    todayIso: today,
    quarter: q,
    quarterLabel: quarterLabel_(q),
    feedbackProgress: courseFeedbackProgress_(q),
    dueLong: w ? dateLong_(w.due) : '',
    studentCount: students.length,
    blankAdvisorCount: blankAdvisorCount,
    sheetLinks: rosterSheetLinks_(),
    curriculaFilter: C_().CF_ALL_DEPARTMENTS ? null : C_().CF_CURRICULA_PHASE1,
    window: w,
    missingEmails: missingEmails,
    requests: requests,
    courseTitles: courseTitles,
    launchReview: launchReview,
    taProfileBaseUrl: ROSTER_TA_ALLOC_WEB_APP_URL_ + '?view=student-profile&email=',
    taLaunchUrl: ROSTER_TA_ALLOC_WEB_APP_URL_ + '?view=launch',
    buttonFreshness: buttonFreshness,
    opensLong: w ? dateLong_(w.opens) : '',
    launchOpen: w ? today >= w.opens : false,
    myGradUrl: 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14',
    timeScheduleUrl: q ? 'https://www.washington.edu/students/timeschd/' + q + '/' : '',
    timing: typeof gprTimingReport_ === 'function' ? gprTimingReport_() : null
  };
  if (q && typeof gprPutCompressedSnapshot_ === 'function' && typeof gprRosterSnapshotKey_ === 'function') {
    const cacheCopy = Object.assign({}, result);
    delete cacheCopy.timing;
    delete cacheCopy.fromCache;
    gprPutCompressedSnapshot_(gprRosterSnapshotKey_(q), cacheCopy);
  }
  return result;
}

/**
 * Wave AX Part 3: Lightweight M–F 7 AM–7 PM Pacific 5-minute pre-warmer trigger for Roster.
 */
function runGprBusinessHoursPrewarm_(opts) {
  const force = Boolean(opts && opts.force);
  if (!force && typeof gprIsPacificBusinessHours_ === 'function' && !gprIsPacificBusinessHours_(new Date())) {
    return { skipped: true, reason: 'outside_business_hours' };
  }
  const q = activeCourseFeedbackQuarter_();
  if (!q) return { skipped: false, warmed: [] };
  const hit = !force && typeof gprGetCompressedSnapshot_ === 'function' && typeof gprRosterSnapshotKey_ === 'function'
    ? gprGetCompressedSnapshot_(gprRosterSnapshotKey_(q))
    : null;
  if (hit) return { skipped: false, quarter: q, warmed: [] };
  rosterPageData(q, { bypassCache: true });
  return { skipped: false, quarter: q, warmed: ['roster:' + q] };
}

function installGprPrewarmTrigger() {
  assertAdminOrGpc_();
  let removed = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'runGprBusinessHoursPrewarm_') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  ScriptApp.newTrigger('runGprBusinessHoursPrewarm_').timeBased().everyMinutes(5).create();
  return { ok: true, removedExisting: removed, schedule: 'Every 5 minutes (active M–F 7 AM–7 PM Pacific)' };
}

function removeGprPrewarmTrigger() {
  assertAdminOrGpc_();
  let removed = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'runGprBusinessHoursPrewarm_') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  return { ok: true, removed: removed };
}

/* Links to the app's spreadsheet and to the tabs the Roster page fills (Students, Instructors). */
function rosterSheetLinks_() {
  const base = 'https://docs.google.com/spreadsheets/d/' + C_().SPREADSHEET_ID + '/edit';
  const tab = function(name) {
    const gid = typeof getSheetIdFast_ === 'function' ? getSheetIdFast_(name) : getSheetCached_(name).getSheetId();
    return base + '#gid=' + gid;
  };
  return { spreadsheet: base, students: tab(C_().SHEETS.STUDENTS), instructors: tab(C_().SHEETS.INSTRUCTORS) };
}

/* ---------- Check before launch ---------- */

/* Everything Launch would send for the quarter, without sending it: for each page not yet sent, the
   addresses that get CF-1 with the greeting each one would see, and the students on the page. Pages
   with no students left are listed as closing (Launch closes them and sends nothing). The email text
   is rendered from the first page, with a placeholder for the link that Launch creates. */
function buildLaunchReviewData_(quarter, preloaded) {
  const pre = preloaded || {};
  const S = C_().SHEETS;
  const w = pre.w || cfWindowFor_(quarter);
  const students = {}, instByEmail = {};
  const studentRows = Array.isArray(pre.studentRows) ? pre.studentRows : readTable_(S.STUDENTS);
  studentRows.forEach(function(r) { students[normEmail_(r.Email)] = r; });
  const instRows = Array.isArray(pre.instRows) ? pre.instRows : readTable_(S.INSTRUCTORS);
  instRows.forEach(function(r) { if (r.Email) instByEmail[normEmail_(r.Email)] = r; });
  /* The greeting firstNameFor_ would use, from tables read once. */
  const greet = function(em) {
    const s = students[em];
    if (s) {
      const sf = gprExtractFirstName_(s.Name, s.Preferred_First);
      if (sf) return sf;
    }
    const i = instByEmail[em];
    if (i && i.TS_Name) {
      const inf = gprExtractFirstName_(i.TS_Name);
      if (inf) return inf;
    }
    return '';
  };
  const byKey = {}, excluded = {};
  const enrollRows = Array.isArray(pre.enrollRows) ? pre.enrollRows : readTable_(S.ENROLLMENTS);
  enrollRows.forEach(function(e) {
    if (e.Quarter !== quarter) return;
    if (e.Exclusion_Reason) { excluded[e.Exclusion_Reason] = (excluded[e.Exclusion_Reason] || 0) + 1; return; }
    (byKey[e.Request_Key] = byKey[e.Request_Key] || []).push(e);
  });
  const inst = pre.instMap || instructorsMap_();
  const formatReviewPage = function(r) {
    const rows = byKey[r.Request_Key] || [];
    const instEmails = splitList_(r.Instructor_Emails);
    const reqUpdated = maxIsoTimestamp_([r.Last_Action_Date, r.Sent_At, r.Submitted_At, r.Updated_At, r.Created_At]);
    return {
      requestId: r.Request_ID,
      offering: r.Offering,
      instructors: r.Instructor_Names,
      emails: r.Instructor_Emails,
      status: r.Status || 'NOT_STARTED',
      emailsAddedNow: pageSendsLateInvitations_(r),
      lastUpdated: reqUpdated,
      lastUpdatedLabel: formatDaysAgoLabel_(reqUpdated),
      recipients: instEmails.map(function(em) { em = normEmail_(em); return { email: em, greeting: greet(em) }; }),
      missing: r.Status === 'NOT_STARTED' ? pageMissingInstructors_(r, inst) : [],
      students: rows.map(function(e) {
        const email = normEmail_(e.Student_Email);
        const s = students[email] || {};
        const advEmails = splitList_(s.Advisor_Emails);
        const advisee = instEmails.some(function(em) { return advEmails.indexOf(em) !== -1; });
        return { name: s.Name || e.Student_Email, email: email, program: s.Program || '', section: e.Section || '', advisee: advisee };
      }).sort(function(a, b) { return String(a.name).localeCompare(String(b.name)); })
    };
  };
  const reqRows = Array.isArray(pre.allRequests) ? pre.allRequests : readTable_(S.REQUESTS);
  const allPages = reqRows
    .filter(function(r) { return r.Quarter === quarter; })
    .map(formatReviewPage)
    .sort(function(a, b) { return String(a.offering).localeCompare(String(b.offering)); });
  const pages = allPages.filter(function(p) { return p.status === 'NOT_STARTED'; });
  const courseTitles = pre.courseTitles || scopeCourseTitlesToOfferings_(
    rosterCourseTitlesFor_(studentRows),
    allPages.map(function(p) { return p.offering; })
  );
  const realFirst = pages.filter(function(p) { return p.students.length && p.recipients.length; })[0]
    || allPages.filter(function(p) { return p.students.length && p.recipients.length; })[0]
    || null;
  const sampleSource = realFirst || {
    offering: 'ANTH 501 (example)',
    requestId: 'EXAMPLE',
    students: [{}, {}, {}],
    recipients: [{ email: 'instructor@uw.edu', greeting: '' }]
  };
  const sample = renderEmailTemplate_('CF-1', {
    course: sampleSource.offering, quarter: quarterLabel_(quarter), n: sampleSource.students.length,
    url: '(link to the page, created at launch)', notMineUrl: 'https://link-created-at-launch', dueLong: dateLong_(w.due), dueShort: dateShort_(w.due)
  }, { firstName: sampleSource.recipients[0].greeting, gpcName: C_().GPC_NAME || 'The Graduate Program Coordinator', privacyUrl: C_().PRIVACY_URL, reference: sampleSource.requestId });
  const cf1DefaultTemplate = typeof defaultCf1EmailTemplate_ === 'function' ? defaultCf1EmailTemplate_() : null;
  const cf1SavedWording = typeof readCf1CustomWording_ === 'function' ? readCf1CustomWording_(quarter) : null;
  const out = {
    quarterLabel: quarterLabel_(quarter), opensLong: dateLong_(w.opens), dueLong: dateLong_(w.due), dueShort: dateShort_(w.due), launchOpen: todayIso_() >= w.opens,
    allPages: allPages,
    excluded: Object.keys(excluded).map(function(k) { return { reason: k, n: excluded[k] }; }),
    courseTitles: courseTitles,
    cf1DefaultTemplate: cf1DefaultTemplate,
    cf1SavedWording: cf1SavedWording,
    sampleMeta: {
      offering: sampleSource.offering,
      to: sampleSource.recipients[0].email,
      greeting: sampleSource.recipients[0].greeting,
      quarter: quarterLabel_(quarter),
      n: sampleSource.students.length,
      dueLong: dateLong_(w.due),
      dueShort: dateShort_(w.due),
      gpcName: C_().GPC_NAME || 'The Graduate Program Coordinator',
      senderName: sample ? sample.senderName : '',
      referenceId: sampleSource.requestId
    },
    sample: sample ? { offering: sampleSource.offering, to: sampleSource.recipients[0].email, senderName: sample.senderName, subject: sample.subject, text: sample.text } : null
  };
  if (pre.includePages !== false) out.pages = pages;
  return out;
}

function launchReviewData(quarter) {
  assertAdminOrGpc_();
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(String(quarter))) throw new Error('Choose a quarter.');
  return buildLaunchReviewData_(quarter, { includePages: true });
}

/* ---------- MyGrad prefill ---------- */

/* Maps MyGrad enrollment status (from Kendo grid Status) into Graduate Review Students.Status.
   Preserves manual terminal statuses (LEFT, GRADUATED, WITHDRAWN, ALUMNI). Checks inactive /
   not-enrolled phrases BEFORE on-leave because MyGrad's "Enrolled last quarter, not enrolled or
   on-leave this quarter" contains "on-leave". */
function resolveMyGradImportStatus_(studentRec, currentQ, existingStatus) {
  const s = studentRec && typeof studentRec === 'object' ? studentRec : {};
  const ex = String(existingStatus || '').trim();
  const exUp = ex.toUpperCase();
  if (/^(LEFT|GRADUATED|WITHDRAWN|ALUMNI)$/.test(exUp)) return exUp;

  const raw = String(s.enrollmentStatus || s.status || s.Status || '').trim();
  let mapped = '';
  if (raw) {
    if (/inactive|not\s+(?:enrolled|registered)|enrolled\s+last\s+quarter|discontinued|graduated|withdrawn|dropped/i.test(raw)) {
      mapped = 'INACTIVE';
    } else if (/on[\s_-]*leave|\bleave\b/i.test(raw)) {
      mapped = 'ON_LEAVE';
    } else if (/enrolled|active|registered/i.test(raw)) {
      mapped = 'ACTIVE';
    }
  }

  const leaveIsActive = Boolean(s.leaveEnds && currentQ && quarterOrder_(s.leaveEnds) >= quarterOrder_(currentQ));
  if (mapped === 'INACTIVE') return 'INACTIVE';
  if (mapped === 'ON_LEAVE') return 'ON_LEAVE';
  if (mapped === 'ACTIVE') return leaveIsActive ? 'ON_LEAVE' : 'ACTIVE';
  if (ex) return ex;
  return leaveIsActive ? 'ON_LEAVE' : 'ACTIVE';
}

/* Normalizes MyGrad Preferred_First values: handles "Last,First Middle" strings and
   rejects the first word of a multi-word surname when an older bookmarklet split
   StudentPreferredName on whitespace instead of on the comma. */
function normalizeImportedPreferredFirst_(preferredFirst, fullName) {
  var pref = String(preferredFirst || '').trim().replace(/\s+/g, ' ');
  var full = String(fullName || '').trim().replace(/\s+/g, ' ');
  var fullComma = full.indexOf(',');
  var fullLast = fullComma !== -1 ? full.slice(0, fullComma).trim() : '';
  var fullGiven = fullComma !== -1 ? full.slice(fullComma + 1).trim() : full;
  var legalFirst = fullGiven ? (fullGiven.split(/\s+/)[0] || '') : '';

  if (pref.indexOf(',') !== -1) {
    var after = pref.slice(pref.indexOf(',') + 1).trim();
    pref = after ? (after.split(/\s+/)[0] || '') : '';
  }
  if (pref && fullLast) {
    var lastWords = fullLast.split(/\s+/).filter(Boolean);
    var prefLow = pref.toLowerCase();
    if (lastWords.length > 1 && prefLow === lastWords[0].toLowerCase() && prefLow !== legalFirst.toLowerCase()) {
      pref = legalFirst;
    }
  }
  return pref || legalFirst;
}

/* Updates Students from the bridge's prefill data. Columns the administrator maintains (subfield,
   advisors, chair, GSR, alternate reviewer, and manual terminal statuses) are never overwritten. */
function importMyGradPrefill(data) {
  const actor = assertAdminOrGpc_();
  if (!data || data.type !== 'mygrad-data' || data.mode !== 'prefill' || !Array.isArray(data.students)) throw new Error('Not MyGrad prefill data.');
  const runImport = function() {
  const sheetName = C_().SHEETS.STUDENTS;
  const existing = {};
  readTable_(sheetName).forEach(function(r) { existing[normEmail_(r.Email)] = r; });
  const added = [], updated = [];
  let inactiveCount = 0;
  const currentQ = quarterForDate_(todayIso_());
  data.students.forEach(function(s) {
    const email = normEmail_(s.email);
    if (!/^[^@\s]+@uw\.edu$/.test(email)) return;
    const row = existing[email];
    const resolvedStatus = resolveMyGradImportStatus_(s, currentQ, row ? row.Status : '');
    if (resolvedStatus === 'INACTIVE') inactiveCount++;
    const fields = {
      Name: sanitizeText_(s.name, 200, false), Preferred_First: sanitizeText_(normalizeImportedPreferredFirst_(s.preferredFirst, s.name), 60, false),
      Program: s.program === 'MA' ? 'MA' : 'PHD', Entry_Quarter: sanitizeText_(s.entryQuarter, 10, false),
      GPA: sanitizeText_(s.gpa, 10, false), Leave_Ends: sanitizeText_(s.leaveEnds, 10, false),
      Has_Advisor: sanitizeText_(s.hasAdvisor, 10, false), Has_Doc_Comm: sanitizeText_(s.hasDocComm, 10, false),
      Has_Masters_Comm: sanitizeText_(s.hasMastersComm, 10, false), Has_Reading_Comm: sanitizeText_(s.hasReadingComm, 10, false),
      UW_Degrees: sanitizeText_(s.uwDegrees, 500, false), Updated_At: nowIso_()
    };
    /* Preserve existing milestones and coursework when a transient MyGrad fetch error leaves them undefined. */
    if (s.candidacyDate !== undefined) fields.Candidacy_Date = sanitizeText_(s.candidacyDate, 40, false);
    else if (!row) fields.Candidacy_Date = '';
    if (s.anth800Credits !== undefined) fields.ANTH800_Credits = Number(s.anth800Credits) || 0;
    else if (!row) fields.ANTH800_Credits = 0;
    if (s.courses !== undefined) fields.Courses_JSON = jsonCell_(sanitizeDeep_(s.courses || []));
    else if (!row) fields.Courses_JSON = '[]';
    if (row) {
      if (resolvedStatus && resolvedStatus !== String(row.Status || '').trim()) {
        fields.Status = resolvedStatus;
      }
      updateRow_(sheetName, row._row, fields);
      updated.push(email);
    } else {
      fields.Email = email;
      fields.Status = resolvedStatus;
      appendObjects_(sheetName, [fields]);
      added.push(email);
    }
  });
  const inMyGrad = {};
  data.students.forEach(function(s) { inMyGrad[normEmail_(s.email)] = true; });
  const notInMyGrad = Object.keys(existing).filter(function(e) { return !inMyGrad[e] && existing[e].Status === 'ACTIVE'; });
  logEvent_({ action: C_().ACTIONS.ROSTER_IMPORTED, evaluationId: 'Students', details: { added: added.length, updated: updated.length, inactiveCount: inactiveCount }, actorEmail: actor });
  return { added: added.length, updated: updated.length, inactiveCount: inactiveCount, failures: (data.failures || []).length, notInMyGrad: notInMyGrad };
  };
  return typeof withGprScriptLock_ === 'function' ? withGprScriptLock_(runImport, [C_().SHEETS.STUDENTS]) : runImport();
}

/* quarterOrder_ is in CoreDates.gs. */

/* ---------- Course feedback roster ---------- */

function studentsMap_() {
  const map = {};
  readTable_(C_().SHEETS.STUDENTS).forEach(function(r) {
    map[normEmail_(r.Email)] = { status: r.Status || 'ACTIVE', program: r.Program, advisorEmails: splitList_(r.Advisor_Emails) };
  });
  return map;
}

/* The instructors named on a page who should be asked but have no email yet. A graduate-student instructor is
   never asked , so a page they co-teach needs emails only for the others. */
function pageMissingInstructors_(req, instructors) {
  return String(req.Instructor_Names || '').split(/\s*\/\s*/).filter(Boolean).filter(function(n) {
    if (isPlaceholderInstructor_(n)) return false;
    const rec = instructors[normalizeInstructorName_(n)];
    if (rec && String(rec.appointment).toLowerCase() === 'graduate student') return false;
    return !(rec && rec.email);
  });
}

function isGradStudentAppointment_(appointment) {
  return String(appointment || '').toLowerCase() === 'graduate student';
}

/* The addresses of instructors marked as graduate students in the Instructors sheet. */
function gradStudentEmails_() {
  const emails = {};
  readTable_(C_().SHEETS.INSTRUCTORS).forEach(function(r) {
    if (r.Email && isGradStudentAppointment_(r.Appointment)) emails[normEmail_(r.Email)] = true;
  });
  return emails;
}

/* Pages that have been sent and can still be edited (co-instructors may edit until the page closes). */
var LATE_INVITE_STATUSES_ = ['SENT', 'DRAFT', 'SUBMITTED'];

/* True when a page has already gone out and is still open, so an address added to it is emailed its link at once. */
function pageSendsLateInvitations_(req) {
  if (LATE_INVITE_STATUSES_.indexOf(req.Status) === -1) return false;
  return Boolean(req.Secure_Token) && !pageClosed_(req);
}

/* The addresses a re-import would add to a page that already exists. */
function addedInstructorEmails_(existingEmails, joinedEmails) {
  const have = existingEmails.slice();
  const added = [];
  (joinedEmails || []).forEach(function(em) {
    const address = normEmail_(em);
    if (have.indexOf(address) !== -1) return;
    have.push(address);
    added.push(address);
  });
  return added;
}

/* Who an import would email straight away: the addresses it adds to pages already sent. The preview reports
   this so the Import button can ask first. A page re-sent after "Not my course" keeps the addresses the
   administrator chose, so nothing is added to it. */
function lateInvitesForImport_(quarter, joinedRequests, existingRequests) {
  const byKey = {}, reissued = {};
  (existingRequests || []).forEach(function(r) {
    if (r.Quarter !== quarter) return;
    if (r.Status === 'REISSUED') reissued[r.Request_Key] = true;
    else byKey[r.Request_Key] = r;
  });
  const out = [];
  (joinedRequests || []).forEach(function(r) {
    const existing = byKey[r.requestKey];
    if (!existing || reissued[r.requestKey]) return;
    if (!pageSendsLateInvitations_(existing)) return;
    const added = addedInstructorEmails_(splitList_(existing.Instructor_Emails), r.instructorEmails);
    if (added.length) out.push({ offering: r.offering, emails: added });
  });
  return out;
}

/* A page already sent (it has a link and is still open) gives each address added later its own CF-1, with the
   same link and due date the others had. A page not yet sent waits for Launch. Returns how many were sent. */
function sendLateInvitations_(req, newEmails) {
  if (!newEmails.length) return 0;
  if (!pageSendsLateInvitations_(req)) return 0;
  const n = activeStudentsForRequest_(req).length;
  newEmails.forEach(function(em) {
    sendTemplate_('CF-1', em, firstNameFor_(em), {
      course: req.Offering, quarter: quarterLabel_(req.Quarter), n: n, url: appUrl_({ f: req.Secure_Token }),
      notMineUrl: appUrl_({ f: req.Secure_Token, nmc: 1 }), dueLong: dateLong_(req.Due_Date),
      dueShort: typeof dateShort_ === 'function' ? dateShort_(req.Due_Date) : ''
    }, req.Request_ID);
  });
  return newEmails.length;
}

function instructorsMap_() {
  const map = {};
  readTable_(C_().SHEETS.INSTRUCTORS).forEach(function(r) {
    map[normalizeInstructorName_(r.TS_Name)] = { email: normEmail_(r.Email), appointment: r.Appointment };
  });
  return map;
}

function validateRosterInputs_(quarter, mygrad, tsData) {
  if (!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(String(quarter))) throw new Error('Choose a quarter.');
  if (!mygrad || mygrad.type !== 'mygrad-data' || mygrad.mode !== 'registrations' || !Array.isArray(mygrad.registrations)) throw new Error('Get the MyGrad registrations first.');
  if (!tsData || tsData.type !== 'ts-sections' || !Array.isArray(tsData.sections)) throw new Error('Get the Time Schedule sections first.');
  if (mygrad.quarter !== quarter || tsData.quarter !== quarter) throw new Error('The MyGrad and Time Schedule data are for a different quarter.');
}

/* Runs the join without writing anything, for the preview. */
function previewCourseFeedback(quarter, mygrad, tsData) {
  assertAdminOrGpc_();
  validateRosterInputs_(quarter, mygrad, tsData);
  const instructors = instructorsMap_();
  /* The same appointments Import would write: new names take the CEC's, known names only when blank. */
  Object.keys(tsData.appointments || {}).forEach(function(k) {
    const name = normalizeInstructorName_(k);
    const appointment = tsData.appointments[k].appointment;
    if (!instructors[name]) instructors[name] = { email: '', appointment: appointment };
    else if (!instructors[name].appointment) instructors[name].appointment = appointment;
  });
  const studentRows = readTable_(C_().SHEETS.STUDENTS);
  const nameByEmail = {};
  studentRows.forEach(function(s) {
    const em = normEmail_(s.Email);
    if (em) nameByEmail[em] = s.Name || em;
  });
  const courseTitles = rosterCourseTitlesFor_(studentRows);
  const res = joinRegistrations_(mygrad.registrations, tsData.sections, studentsMap_(), instructors,
    { curricula: C_().CF_ALL_DEPARTMENTS ? null : C_().CF_CURRICULA_PHASE1 });
  return {
    summary: joinSummary_(res.counts),
    counts: res.counts,
    missingInstructors: res.missingInstructors,
    studentCount: studentRows.length,
    canLaunch: res.canLaunch,
    lateInvites: lateInvitesForImport_(quarter, res.requests, readTable_(C_().SHEETS.REQUESTS)),
    courseTitles: courseTitles,
    unmatched: res.enrollments.filter(function(e) { return e.exclusionReason === EXCLUSION_.NO_MATCH; })
      .map(function(e) { return e.curric + ' ' + e.number + ' ' + e.section; }),
    pages: res.requests.map(function(r) {
      return {
        offering: r.offering,
        instructors: r.instructorNames.join(', '),
        students: r.studentEmails.length,
        studentItems: (r.studentEmails || []).map(function(em) {
          const norm = normEmail_(em);
          return { name: nameByEmail[norm] || norm, email: norm };
        }).sort(function(a, b) { return String(a.name).localeCompare(String(b.name)); })
      };
    }),
    missingCurricula: tsData.missingCurricula || [],
    cecError: tsData.cecError || ''
  };
}

/* Writes Enrollments for the quarter, adds unknown instructors to Instructors, and creates or updates
   one Feedback_Requests row per instructor page. Rows that fail a rule keep their reason. */
function importCourseFeedback(quarter, mygrad, tsData) {
  const actor = assertAdminOrGpc_();
  validateRosterInputs_(quarter, mygrad, tsData);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const S = C_().SHEETS;
    /* Instructors: add new names, fill appointments from the CEC unless the administrator set one. */
    const instRows = readTable_(S.INSTRUCTORS);
    const known = {};
    instRows.forEach(function(r) { known[normalizeInstructorName_(r.TS_Name)] = r; });
    const names = {};
    tsData.sections.forEach(function(s) { (s.instructors || []).forEach(function(n) { if (!isPlaceholderInstructor_(n)) names[normalizeInstructorName_(n)] = n; }); });
    const newRows = [];
    Object.keys(names).forEach(function(k) {
      const appt = (tsData.appointments || {})[k];
      if (!known[k]) newRows.push({ TS_Name: names[k], Email: '', Appointment: appt ? appt.appointment : '', Appointment_Source: appt ? 'CEC ' + appt.quarter : '', Checked_By: '', Checked_At: '' });
      else if (appt && known[k].Appointment_Source !== 'administrator' && !known[k].Appointment) {
        updateRow_(S.INSTRUCTORS, known[k]._row, { Appointment: appt.appointment, Appointment_Source: 'CEC ' + appt.quarter });
      }
    });
    appendObjects_(S.INSTRUCTORS, newRows);

    const res = joinRegistrations_(mygrad.registrations, tsData.sections, studentsMap_(), instructorsMap_(),
      { curricula: C_().CF_ALL_DEPARTMENTS ? null : C_().CF_CURRICULA_PHASE1 });

    /* Enrollments: replace the quarter's rows in a single batch rewrite instead of row-by-row deleteRow(). */
    const sheet = getSheetCached_(S.ENROLLMENTS);
    if (sheet && typeof sheet.getDataRange === 'function' && typeof sheet.getRange === 'function' && typeof sheet.getLastRow === 'function') {
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const allVals = sheet.getDataRange().getValues();
        const hdr = allVals[0] || [];
        const qCol = hdr.indexOf('Quarter');
        const kept = [];
        for (let r = 1; r < allVals.length; r++) {
          const rowQ = qCol !== -1 ? String(allVals[r][qCol] || '').trim() : '';
          if (rowQ !== quarter) kept.push(allVals[r]);
        }
        if (kept.length !== allVals.length - 1) {
          sheet.getRange(2, 1, lastRow - 1, Math.max(1, hdr.length)).clearContent();
          if (kept.length) {
            const safeKept = typeof sanitizeSheetRow_ === 'function' ? kept.map(sanitizeSheetRow_) : kept;
            sheet.getRange(2, 1, safeKept.length, hdr.length).setValues(safeKept);
          }
        }
      }
    } else {
      const old = readTable_(S.ENROLLMENTS).filter(function(r) { return r.Quarter === quarter; }).map(function(r) { return r._row; }).sort(function(a, b) { return b - a; });
      old.forEach(function(rowNum) { sheet.deleteRow(rowNum); });
    }
    invalidateTable_(S.ENROLLMENTS);
    const now = nowIso_();
    appendObjects_(S.ENROLLMENTS, res.enrollments.map(function(e) {
      return { Quarter: e.quarter, Student_Email: e.studentEmail, Curric: e.curric, Course_Number: e.number, Section: e.section, SLN: e.sln,
               Section_Type: e.sectionType, Joint_Group: e.jointGroup, Instructor_Names: e.instructorNames.join(' / '),
               Instructor_Emails: e.instructorEmails.join(', '), Exclusion_Reason: e.exclusionReason, Source: 'MyGrad', Request_Key: e.requestKey,
               Advisee_Of: e.isAdviseeOf.join(', '), Imported_At: now };
    }));

    /* Feedback_Requests: one per page; keep tokens and status, and any co-instructor added by hand. */
    const reqs = {}, reissued = {};
    readTable_(S.REQUESTS).forEach(function(r) {
      if (r.Quarter !== quarter) return;
      if (r.Status === 'REISSUED') reissued[r.Request_Key] = true;
      else reqs[r.Request_Key] = r;
    });
    const created = [];
    let invited = 0;
    res.requests.forEach(function(r) {
      const ex = reqs[r.requestKey];
      if (ex) {
        /* A page re-sent after "Not my course" keeps the addresses the administrator chose. */
        const existingEmails = splitList_(ex.Instructor_Emails);
        const added = reissued[r.requestKey] ? [] : addedInstructorEmails_(existingEmails, r.instructorEmails);
        const emails = existingEmails.concat(added);
        const reqUpd = { Offering: r.offering, Instructor_Emails: emails.join(', ') };
        /* A course closed before launch (no token sent) reopens if active enrollments return. */
        if (ex.Status === 'CLOSED' && !ex.Secure_Token) reqUpd.Status = 'NOT_STARTED';
        updateRow_(S.REQUESTS, ex._row, reqUpd);
        invited += sendLateInvitations_(Object.assign({}, ex, reqUpd), added);
        delete reqs[r.requestKey];
      } else {
        created.push({ Request_ID: newId_('CF'), Request_Key: r.requestKey, Quarter: quarter, Offering: r.offering,
                       Instructor_Names: r.instructorNames.join(' / '), Instructor_Emails: r.instructorEmails.join(', '), Status: 'NOT_STARTED',
                       Reminder_Count: 0, Created_At: now });
      }
    });
    appendObjects_(S.REQUESTS, created);
    /* A page whose students have all dropped closes. */
    Object.keys(reqs).forEach(function(k) {
      if (['NOT_STARTED', 'SENT', 'DRAFT'].indexOf(reqs[k].Status) !== -1) updateRow_(S.REQUESTS, reqs[k]._row, { Status: 'CLOSED' });
    });
    const studentRows = readTable_(S.STUDENTS);
    const nameByEmail = {};
    studentRows.forEach(function(s) {
      const em = normEmail_(s.Email);
      if (em) nameByEmail[em] = s.Name || em;
    });
    const courseTitles = rosterCourseTitlesFor_(studentRows);
    logEvent_({ action: C_().ACTIONS.ROSTER_IMPORTED, evaluationId: quarter, details: res.counts, actorEmail: actor });
    SpreadsheetApp.flush();   // commit every write before the lock is released and the page reloads its list
    return {
      summary: joinSummary_(res.counts),
      created: created.length,
      invited: invited,
      missingInstructors: res.missingInstructors,
      canLaunch: res.canLaunch,
      courseTitles: courseTitles,
      pages: res.requests.map(function(r) {
        return {
          offering: r.offering,
          instructors: r.instructorNames.join(', '),
          students: r.studentEmails.length,
          studentItems: (r.studentEmails || []).map(function(em) {
            const norm = normEmail_(em);
            return { name: nameByEmail[norm] || norm, email: norm };
          }).sort(function(a, b) { return String(a.name).localeCompare(String(b.name)); })
        };
      })
    };
  } finally {
    lock.releaseLock();
  }
}

/* Fills in an instructor's email (and optionally confirms the appointment) from the Roster page.
   A graduate student is never asked : their email is optional and never goes on a page. */
/* Suggested emails for the named instructors, from the department's public people page
   (CoreDirectory.gs). Returns { suggestions: { name: match }, error }. Nothing is saved here. */
function suggestInstructorEmails(names) {
  assertAdminOrGpc_();
  const url = C_().DEPARTMENT_DIRECTORY_URL;
  if (!url) return { suggestions: {}, error: 'No department directory is set in the app settings.' };
  let html;
  try {
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (res.getResponseCode() !== 200) return { suggestions: {}, error: 'The department directory answered ' + res.getResponseCode() + '.' };
    html = res.getContentText();
  } catch (err) {
    return { suggestions: {}, error: 'The department directory could not be read (' + err.message + ').' };
  }
  const people = parseDepartmentDirectory_(html);
  if (!people.length) return { suggestions: {}, error: 'No people found on the department directory page; its layout may have changed.' };
  const suggestions = {};
  (names || []).slice(0, 200).forEach(function(name) {
    suggestions[name] = matchDirectoryPerson_(String(name), people);
  });
  return { suggestions: suggestions, error: '' };
}

function saveInstructor(tsName, email, appointment) {
  const actor = assertAdminOrGpc_();
  email = normEmail_(email);
  if (appointment && ['faculty', 'graduate student', 'other'].indexOf(appointment) === -1) throw new Error('Unknown appointment.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    invalidateTable_(C_().SHEETS.INSTRUCTORS);
    invalidateTable_(C_().SHEETS.REQUESTS);
    const row = readTable_(C_().SHEETS.INSTRUCTORS).filter(function(r) { return normalizeInstructorName_(r.TS_Name) === normalizeInstructorName_(tsName); })[0];
    const effectiveAppointment = appointment || (row ? row.Appointment : '');
    const gradStudent = isGradStudentAppointment_(effectiveAppointment);
    if (!gradStudent && !/^[^@\s]+@uw\.edu$/.test(email)) throw new Error('Enter a @uw.edu address.');
    if (email && !/^[^@\s]+@uw\.edu$/.test(email)) throw new Error('Enter a @uw.edu address, or leave it blank for a graduate student.');
    const fields = { Checked_By: actor, Checked_At: nowIso_() };
    if (email) fields.Email = email;
    if (appointment) { fields.Appointment = appointment; fields.Appointment_Source = 'administrator'; }
    if (row) updateRow_(C_().SHEETS.INSTRUCTORS, row._row, fields);
    else appendObjects_(C_().SHEETS.INSTRUCTORS, [Object.assign({ TS_Name: tsName, Email: '' }, fields)]);
    /* Pages not yet sent that name this instructor get the address now, so Launch does not need a second Import.
       A page already sent keeps its list: an instructor added to it later would never have had CF-1.
       A graduate student's address never goes on a page; Import again to update the exclusions. */
    const name = normalizeInstructorName_(tsName);
    let pages = 0;
    if (gradStudent) {
      /* An address put on an unsent page before this person was marked a graduate student comes off again.
         If no non-grad instructor remains on that NOT_STARTED page (none with emails and none still missing emails),
         close the page so it never blocks Launch with an empty email list. */
      const remove = [email, row ? normEmail_(row.Email) : ''].filter(Boolean);
      const updatedInst = instructorsMap_();
      readTable_(C_().SHEETS.REQUESTS).forEach(function(r) {
        if (r.Status !== 'NOT_STARTED') return;
        const emails = splitList_(r.Instructor_Emails);
        const kept = emails.filter(function(em) { return remove.indexOf(em) === -1; });
        const removed = kept.length !== emails.length;
        const names = String(r.Instructor_Names || '').split(/\s*\/\s*/).map(normalizeInstructorName_);
        const namedOnPage = names.indexOf(name) !== -1;
        if (!removed && !namedOnPage) return;
        const upd = {};
        if (removed) upd.Instructor_Emails = kept.join(', ');
        if (kept.length === 0 && pageMissingInstructors_(r, updatedInst).length === 0) upd.Status = 'CLOSED';
        if (!Object.keys(upd).length) return;
        updateRow_(C_().SHEETS.REQUESTS, r._row, upd);
        if (removed) pages++;
      });
    } else {
      readTable_(C_().SHEETS.REQUESTS).forEach(function(r) {
        if (r.Status !== 'NOT_STARTED') return;
        const names = String(r.Instructor_Names || '').split(/\s*\/\s*/).map(normalizeInstructorName_);
        if (names.indexOf(name) === -1) return;
        const emails = splitList_(r.Instructor_Emails);
        if (emails.indexOf(email) !== -1) return;
        emails.push(email);
        updateRow_(C_().SHEETS.REQUESTS, r._row, { Instructor_Emails: emails.join(', ') });
        pages++;
      });
    }
    SpreadsheetApp.flush();
    if (typeof logEvent_ === 'function') {
      logEvent_({
        action: C_().ACTIONS.MANUAL_OVERRIDE,
        evaluationId: String(tsName || ''),
        details: { action: 'saveInstructor', tsName: tsName, email: email, appointment: effectiveAppointment, pagesUpdated: pages },
        actorEmail: actor
      });
    }
    return { pages: pages, gradStudent: gradStudent };
  } finally {
    lock.releaseLock();
  }
}

/* Wave AW Part 2 (SEC-11): Blocks adding GPC_EMAIL as a co-instructor or reissued instructor
   on a course containing any recused advisee unless GPC is already listed in official Time Schedule Instructor_Names. */
function assertCoInstructorNotRecusedGpc_(req, emailsToAdd) {
  const gpc = normEmail_(C_().GPC_EMAIL);
  if (!gpc || !req) return;
  const list = (Array.isArray(emailsToAdd) ? emailsToAdd : [emailsToAdd]).map(normEmail_);
  if (list.indexOf(gpc) === -1) return;
  const tsNames = String(req.Instructor_Names || '').split(/\s*\/\s*/).map(normalizeInstructorName_).filter(Boolean);
  let gpcNamedOnSchedule = false;
  if (tsNames.length) {
    try {
      const gpcInstRows = readTable_(C_().SHEETS.INSTRUCTORS).filter(function(ir) { return normEmail_(ir.Email) === gpc; });
      gpcNamedOnSchedule = gpcInstRows.some(function(ir) { return tsNames.indexOf(normalizeInstructorName_(ir.TS_Name)) !== -1; });
    } catch (e) { gpcNamedOnSchedule = false; }
  }
  if (gpcNamedOnSchedule) return;
  const S = C_().SHEETS;
  const enrolled = typeof activeStudentsForRequest_ === 'function' ? activeStudentsForRequest_(req) : [];
  const hasRecusedAdvisee = enrolled.some(function(enr) {
    const stuEmail = normEmail_(enr.Student_Email);
    const stu = findOne_(S.STUDENTS, 'Email', stuEmail) || { Email: stuEmail };
    return gpcRecusedFor_(stu);
  });
  if (hasRecusedAdvisee) {
    throw new Error('Cannot add the Graduate Program Coordinator (' + gpc + ') to this course page because an enrolled student triggers recusal and the coordinator is not listed on the official Time Schedule.');
  }
}

/* Adds a co-instructor the Time Schedule does not show. On a page already sent,
   the new address gets CF-1 at once (sendLateInvitations_); a page not yet sent waits for Launch. */
function addCoInstructor(requestId, email) {
  const actor = assertAdminOrGpc_();
  email = normEmail_(email);
  if (!/^[^@\s]+@uw\.edu$/.test(email)) throw new Error('Enter a @uw.edu address.');
  if (gradStudentEmails_()[email]) throw new Error('That address belongs to an instructor marked as a graduate student, who is never asked.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const r = findOne_(C_().SHEETS.REQUESTS, 'Request_ID', requestId);
    if (!r) throw new Error('Page not found.');
    const open = r.Status === 'NOT_STARTED' || (LATE_INVITE_STATUSES_.indexOf(r.Status) !== -1 && !pageClosed_(r));
    if (!open) throw new Error('This page is closed, so a co-instructor cannot be added.');
    assertCoInstructorNotRecusedGpc_(r, [email]);
    const emails = splitList_(r.Instructor_Emails);
    if (emails.indexOf(email) !== -1) return { emails: emails, invited: false };
    emails.push(email);
    updateRow_(C_().SHEETS.REQUESTS, r._row, { Instructor_Emails: emails.join(', ') });
    SpreadsheetApp.flush();
    const invited = sendLateInvitations_(Object.assign({}, r, { Instructor_Emails: emails.join(', ') }), [email]) > 0;
    if (typeof logEvent_ === 'function') {
      logEvent_({
        action: C_().ACTIONS.MANUAL_OVERRIDE,
        evaluationId: requestId,
        details: { action: 'addCoInstructor', addedEmail: email, invited: invited },
        actorEmail: actor
      });
    }
    return { emails: emails, invited: invited };
  } finally {
    lock.releaseLock();
  }
}

/* Batch-saves multiple missing instructors in one round-trip (Wave AH Quick Win). */
function saveInstructorsBatch(items) {
  const actor = assertAdminOrGpc_();
  const list = Array.isArray(items) ? items : [];
  let saved = 0;
  let failed = 0;
  let totalPages = 0;
  const results = [];
  list.slice(0, 200).forEach(function(item) {
    if (!item || typeof item !== 'object') return;
    const tsName = String(item.tsName || item.name || '').trim();
    const email = String(item.email || '').trim();
    const appointment = String(item.appointment || '').trim();
    if (!tsName) return;
    try {
      const res = saveInstructor(tsName, email, appointment);
      saved++;
      totalPages += Number((res && res.pages) || 0);
      results.push({ tsName: tsName, ok: true, pages: (res && res.pages) || 0, gradStudent: Boolean(res && res.gradStudent) });
    } catch (err) {
      failed++;
      results.push({ tsName: tsName, ok: false, error: err && err.message ? err.message : String(err) });
    }
  });
  if (typeof logEvent_ === 'function') {
    logEvent_({
      action: C_().ACTIONS.MANUAL_OVERRIDE,
      evaluationId: 'INSTRUCTORS_BATCH',
      details: { action: 'saveInstructorsBatch', saved: saved, failed: failed, pagesUpdated: totalPages },
      actorEmail: actor
    });
  }
  return { saved: saved, failed: failed, pages: totalPages, results: results };
}

/* ---------- Wave AH3: Auto-Populate Students.Advisor_Emails / Chair_Email from MyGrad ---------- */

var AH3_PLACEHOLDER_RE_ = /^(none|n\/?a|tbd|unassigned|not\s+recorded|no\s+advisor|unknown|-+|—+)$/i;

/* Pure helper (Wave AH3): parses semicolon-separated MyGrad AdvisorChair strings
   such as "Marwick, Ben, Advisor 10/1/2023; Fitzhugh, Ben, Doc Chair 5/15/2025" or
   "Ben Marwick, Advisor 2023-10-01" into [{ name, role: 'advisor' | 'chair' }]. */
function parseMyGradAdvisorChairEntries_(rawText) {
  const raw = String(rawText == null ? '' : rawText).trim();
  if (!raw || AH3_PLACEHOLDER_RE_.test(raw)) return [];
  const segments = raw.split(/[;\n\r]+/);
  const entries = [];
  const seen = {};

  segments.forEach(function(seg) {
    let s = String(seg || '').replace(/\s+/g, ' ').trim();
    if (!s || AH3_PLACEHOLDER_RE_.test(s)) return;

    let role = 'advisor';
    const roleMatch = s.match(/(?:,\s*|\s+\(|\s+)\b(doc(?:toral)?\s+chair|committee\s+chair|dissert(?:ation)?\s+chair|co-?chair|chair|graduate\s+advisor|faculty\s+advisor|interim\s+advisor|academic\s+advisor|advisor)\b.*$/i);
    if (roleMatch) {
      if (/chair/i.test(roleMatch[1])) role = 'chair';
      s = s.slice(0, roleMatch.index).trim();
    }

    // Strip any trailing numeric or month-name date (e.g. "Oct 26 2026", "January 15, 2025", "10/26/2026", "2026-10-01")
    s = s.replace(/,?\s*\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{2,4})?\b.*$/i, '')
      .replace(/,?\s*\b\d{1,2}\/\d{1,2}\/\d{2,4}\b.*$/, '')
      .replace(/,?\s*\b\d{4}-\d{2}-\d{2}\b.*$/, '')
      .replace(/[\s,;:–-]+$/, '')
      .trim();

    if (!s || AH3_PLACEHOLDER_RE_.test(s)) return;
    const dedupKey = s.toLowerCase() + '|' + role;
    if (seen[dedupKey]) return;
    seen[dedupKey] = true;
    entries.push({ name: s, role: role });
  });

  return entries;
}

/* Converts "First [Middle] Last" into "Last, First [Middle]" for CoreDirectory matching;
   leaves existing "Last, First" unchanged. */
function toLastFirstName_(rawName) {
  const s = String(rawName == null ? '' : rawName).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.indexOf(',') !== -1) return s;
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return s;
  const last = parts[parts.length - 1];
  const firstParts = parts.slice(0, parts.length - 1).join(' ');
  return last + ', ' + firstParts;
}

function normalizeAdvisorLookupToken_(s) {
  if (typeof directoryNormalize_ === 'function') return directoryNormalize_(s);
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9\s,]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function splitAdvisorNameParts_(rawName) {
  const lf = toLastFirstName_(rawName);
  if (typeof directorySplitName_ === 'function') {
    const sp = directorySplitName_(lf);
    if (sp && sp.last) return sp;
  }
  const parts = String(lf).split(',');
  const last = normalizeAdvisorLookupToken_(parts[0] || '');
  const firstTokens = normalizeAdvisorLookupToken_(parts.slice(1).join(' ')).split(/\s+/).filter(Boolean);
  const first = firstTokens[0] || '';
  return { last: last, first: first, initial: first ? first.charAt(0) : '' };
}

/* Pure helper (Wave AH3): matches parsed advisor/chair entries against Instructors tab
   rows first, then falls back to CoreDirectory.gs matchDirectoryPerson_() after converting
   "First Last" -> "Last, First". */
function matchAdvisorNamesToEmails_(entries, instructorsList, directoryPeople) {
  const list = Array.isArray(entries)
    ? entries
    : (entries && Array.isArray(entries.entries) ? entries.entries : []);
  const instructors = Array.isArray(instructorsList) ? instructorsList : [];
  const people = Array.isArray(directoryPeople) ? directoryPeople : [];

  const instCandidates = [];
  instructors.forEach(function(inst) {
    if (!inst || typeof inst !== 'object') return;
    const em = normEmail_(inst.Email || inst.email);
    if (!em || !/^[^@\s]+@uw\.edu$/i.test(em)) return;
    const tsName = String(inst.TS_Name || inst.name || '').trim();
    if (!tsName) return;
    instCandidates.push({
      email: em,
      tsName: tsName,
      normFull: typeof normalizeInstructorName_ === 'function' ? normalizeInstructorName_(tsName) : normalizeAdvisorLookupToken_(tsName),
      parts: splitAdvisorNameParts_(tsName)
    });
  });

  function findInInstructors(rawName) {
    const lf = toLastFirstName_(rawName);
    const normRaw = typeof normalizeInstructorName_ === 'function' ? normalizeInstructorName_(rawName) : normalizeAdvisorLookupToken_(rawName);
    const normLf = typeof normalizeInstructorName_ === 'function' ? normalizeInstructorName_(lf) : normalizeAdvisorLookupToken_(lf);
    const targetParts = splitAdvisorNameParts_(rawName);

    const exact = instCandidates.filter(function(c) {
      return c.normFull === normRaw || c.normFull === normLf;
    });
    if (exact.length === 1) return exact[0].email;

    if (targetParts.last) {
      const sameLast = instCandidates.filter(function(c) {
        return c.parts.last && c.parts.last === targetParts.last;
      });
      if (sameLast.length === 1 && (!targetParts.initial || !sameLast[0].parts.initial || sameLast[0].parts.initial === targetParts.initial)) {
        return sameLast[0].email;
      }
      if (sameLast.length > 1 && targetParts.first) {
        const fullFirst = sameLast.filter(function(c) { return c.parts.first === targetParts.first; });
        if (fullFirst.length === 1) return fullFirst[0].email;
        const initHit = sameLast.filter(function(c) { return c.parts.initial && c.parts.initial === targetParts.initial; });
        if (initHit.length === 1) return initHit[0].email;
      }
    }
    return '';
  }

  function findInDirectory(rawName) {
    if (!people.length || typeof matchDirectoryPerson_ !== 'function') return '';
    const lf = toLastFirstName_(rawName);
    const m = matchDirectoryPerson_(lf, people);
    if (m && m.status === 'found' && m.email && /^[^@\s]+@uw\.edu$/i.test(String(m.email).trim())) {
      return normEmail_(m.email);
    }
    return '';
  }

  const advisorEmails = [];
  const chairEmails = [];
  const matched = [];
  const missingNames = [];

  list.forEach(function(entry) {
    if (!entry) return;
    const rawName = typeof entry === 'string' ? entry.trim() : String(entry.name || '').trim();
    const role = (typeof entry === 'object' && String(entry.role || '').toLowerCase() === 'chair') ? 'chair' : 'advisor';
    if (!rawName) return;

    let email = findInInstructors(rawName);
    let source = email ? 'instructors' : '';
    if (!email) {
      email = findInDirectory(rawName);
      if (email) source = 'directory';
    }

    if (email) {
      matched.push({ name: rawName, role: role, email: email, source: source });
      if (role === 'chair') {
        if (chairEmails.indexOf(email) === -1) chairEmails.push(email);
      } else {
        if (advisorEmails.indexOf(email) === -1) advisorEmails.push(email);
      }
    } else if (missingNames.indexOf(rawName) === -1) {
      missingNames.push(rawName);
    }
  });

  // If MyGrad listed only a Doc Chair (no separate Advisor line), the chair also serves as primary advisor.
  if (!advisorEmails.length && chairEmails.length) {
    chairEmails.forEach(function(ce) {
      if (advisorEmails.indexOf(ce) === -1) advisorEmails.push(ce);
    });
  }

  return {
    advisorEmails: advisorEmails,
    chairEmail: chairEmails[0] || '',
    matched: matched,
    missingNames: missingNames
  };
}

/* Safe read-only lookup of MyGrad AdvisorChair snapshots from TA Allocation Student_Transcript_Prefill. */
function readMyGradAdvisorChairMapSafe_() {
  const out = {};
  try {
    if (typeof SpreadsheetApp === 'undefined' || !SpreadsheetApp.openById) return out;
    const ss = SpreadsheetApp.openById(ROSTER_TA_ALLOC_SPREADSHEET_ID_);
    if (!ss || !ss.getSheetByName) return out;
    const sh = ss.getSheetByName('Student_Transcript_Prefill');
    if (!sh || !sh.getDataRange) return out;
    const vals = sh.getDataRange().getValues();
    if (!vals || vals.length < 2) return out;
    const hdr = vals[0].map(function(h) { return String(h || '').trim(); });
    const emIdx = hdr.indexOf('Student_Email');
    const cidIdx = hdr.indexOf('Criterion_ID');
    const evIdx = hdr.indexOf('Evidence_Text');
    if (emIdx === -1 || cidIdx === -1 || evIdx === -1) return out;
    for (let i = 1; i < vals.length; i++) {
      if (String(vals[i][cidIdx] || '').trim() !== '__MYGRAD_SNAPSHOT__') continue;
      const em = normEmail_(vals[i][emIdx]);
      if (!em) continue;
      const rawJson = String(vals[i][evIdx] || '').trim();
      if (!rawJson) continue;
      try {
        const snap = JSON.parse(rawJson);
        const advText = String((snap && (snap.advisorChair || snap.AdvisorChair)) || '').trim();
        if (advText) out[em] = advText;
      } catch (e) {}
    }
  } catch (e) {
    return out;
  }
  return out;
}

/* Admin-gated preview of blank Students.Advisor_Emails / Chair_Email values that can be
   auto-populated from MyGrad AdvisorChair snapshots + Instructors + UW Anthropology Directory. */
function previewAutoPopulateAdvisorEmails(opts) {
  assertAdminOrGpc_();
  const options = (opts && typeof opts === 'object') ? opts : {};
  const students = readTable_(C_().SHEETS.STUDENTS);
  const instructors = readTable_(C_().SHEETS.INSTRUCTORS);
  const snapshots = options.snapshotsByEmail || readMyGradAdvisorChairMapSafe_();

  let directoryPeople = Array.isArray(options.directoryPeople) ? options.directoryPeople : null;
  let directoryError = '';
  if (!directoryPeople) {
    directoryPeople = [];
    const url = C_().DEPARTMENT_DIRECTORY_URL;
    if (url && typeof UrlFetchApp !== 'undefined' && UrlFetchApp.fetch && typeof parseDepartmentDirectory_ === 'function') {
      try {
        const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
        if (res && res.getResponseCode && res.getResponseCode() === 200) {
          directoryPeople = parseDepartmentDirectory_(res.getContentText());
        } else if (res && res.getResponseCode) {
          directoryError = 'Department directory answered ' + res.getResponseCode() + '.';
        }
      } catch (err) {
        directoryError = 'Department directory could not be read (' + (err && err.message ? err.message : String(err)) + ').';
      }
    }
  }

  let alreadyPopulated = 0;
  let missingSnapshotCount = 0;
  const matched = [];
  const unresolved = [];

  students.forEach(function(stu) {
    const email = normEmail_(stu.Email);
    if (!email) return;
    const name = String(stu.Name || email).trim();
    const hasAdvisor = Boolean(String(stu.Advisor_Emails || '').trim());
    const hasChair = Boolean(String(stu.Chair_Email || '').trim());
    if (hasAdvisor && hasChair) {
      alreadyPopulated++;
      return;
    }

    const advisorChairRaw = String(snapshots[email] || '').trim();
    if (!advisorChairRaw) {
      if (hasAdvisor) alreadyPopulated++;
      else missingSnapshotCount++;
      return;
    }

    const entries = parseMyGradAdvisorChairEntries_(advisorChairRaw);
    if (!entries.length) {
      if (hasAdvisor) alreadyPopulated++;
      else missingSnapshotCount++;
      return;
    }

    const res = matchAdvisorNamesToEmails_(entries, instructors, directoryPeople);
    const suggestedAdvisorEmails = res.advisorEmails.join(', ');
    const suggestedChairEmail = res.chairEmail || '';
    const fillAdvisor = !hasAdvisor && Boolean(suggestedAdvisorEmails);
    const fillChair = !hasChair && Boolean(suggestedChairEmail);

    if (fillAdvisor || fillChair) {
      matched.push({
        email: email,
        name: name,
        advisorChairRaw: advisorChairRaw,
        suggestedAdvisorEmails: suggestedAdvisorEmails,
        suggestedChairEmail: suggestedChairEmail,
        fillAdvisor: fillAdvisor,
        fillChair: fillChair
      });
    } else if (hasAdvisor && !res.missingNames.length) {
      alreadyPopulated++;
    }

    if (res.missingNames.length) {
      unresolved.push({
        email: email,
        name: name,
        advisorChairRaw: advisorChairRaw,
        missingNames: res.missingNames
      });
    }
  });

  return {
    totalStudents: students.length,
    alreadyPopulated: alreadyPopulated,
    matched: matched,
    unresolved: unresolved,
    missingSnapshotCount: missingSnapshotCount,
    directoryError: directoryError
  };
}

/* Admin-gated non-destructive apply: fills ONLY blank Advisor_Emails and/or blank Chair_Email
   cells in Students under a script lock (never overwrites existing values). */
function applyAutoPopulateAdvisorEmails(items) {
  const actor = assertAdminOrGpc_();
  const list = Array.isArray(items) ? items : [];
  if (!list.length) {
    return { updated: 0, skipped: 0, updatedAdvisorCount: 0, updatedChairCount: 0 };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const S = C_().SHEETS;
    invalidateTable_(S.STUDENTS);
    const students = readTable_(S.STUDENTS);
    const byEmail = {};
    students.forEach(function(s) {
      const em = normEmail_(s.Email);
      if (em) byEmail[em] = s;
    });

    let updated = 0;
    let skipped = 0;
    let updatedAdvisorCount = 0;
    let updatedChairCount = 0;
    const now = nowIso_();

    list.forEach(function(item) {
      if (!item || typeof item !== 'object') return;
      const email = normEmail_(item.email || item.Email);
      const row = byEmail[email];
      if (!row) {
        skipped++;
        return;
      }

      const rawAdvisors = item.suggestedAdvisorEmails !== undefined ? item.suggestedAdvisorEmails : (item.advisorEmails || '');
      const validAdvisors = [];
      splitList_(rawAdvisors).forEach(function(em) {
        if (/^[^@\s]+@uw\.edu$/i.test(em) && validAdvisors.indexOf(em) === -1) validAdvisors.push(em);
      });

      const rawChair = normEmail_(item.suggestedChairEmail !== undefined ? item.suggestedChairEmail : (item.chairEmail || ''));
      const validChair = /^[^@\s]+@uw\.edu$/i.test(rawChair) ? rawChair : '';

      const fields = {};
      if (!String(row.Advisor_Emails || '').trim() && item.fillAdvisor !== false && validAdvisors.length) {
        fields.Advisor_Emails = validAdvisors.join(', ');
        updatedAdvisorCount++;
      }
      if (!String(row.Chair_Email || '').trim() && item.fillChair !== false && validChair) {
        fields.Chair_Email = validChair;
        updatedChairCount++;
      }

      if (Object.keys(fields).length) {
        fields.Updated_At = now;
        updateRow_(S.STUDENTS, row._row, fields);
        updated++;
      } else {
        skipped++;
      }
    });

    SpreadsheetApp.flush();
    logEvent_({
      action: 'AUTO_POPULATE_ADVISOR_EMAILS',
      evaluationId: 'Students',
      details: {
        updated: updated,
        skipped: skipped,
        updatedAdvisorCount: updatedAdvisorCount,
        updatedChairCount: updatedChairCount
      },
      actorEmail: actor
    });
    return {
      updated: updated,
      skipped: skipped,
      updatedAdvisorCount: updatedAdvisorCount,
      updatedChairCount: updatedChairCount
    };
  } finally {
    lock.releaseLock();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeRosterCourseKey_,
    buildRosterCourseTitleMap_,
    resolveOfferingTitle_,
    formatDaysAgoLabel_,
    maxIsoTimestamp_,
    computeRosterButtonFreshness_,
    parseMyGradAdvisorChairEntries_,
    matchAdvisorNamesToEmails_,
    previewAutoPopulateAdvisorEmails,
    applyAutoPopulateAdvisorEmails,
    saveInstructorsBatch,
    rosterPageData
  };
}
