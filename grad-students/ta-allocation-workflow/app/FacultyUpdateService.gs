/**
 * Phase 2: Faculty Annual Update Cycle & GPC Curation Console
 *
 * Replaces the closed Google Form for annual course updates. Instructors see
 * exact current Part II entries and submit one-click confirmations, edits,
 * retirements, or new courses. All changes enter `Faculty_Change_Requests` as
 * PENDING until the GPC reviews diffs, maps standardized eligibility criteria,
 * verifies Curriculum Forecast coverage, and logs every edit in `ASE_Versions`.
 */

function normalizeCourseCodeSimple_(code) {
  return String(code || '')
    .toUpperCase()
    .replace(/\bBIOA\b/g, 'BIO A')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeIsoTimestamp_(raw) {
  if (!raw) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) return raw.toISOString();
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toISOString();
}

function facultyMatchesCourse_(viewerEmail, leadInstructors) {
  const lead = String(leadInstructors || '').trim().toLowerCase();
  const em = String(viewerEmail || '').trim().toLowerCase();
  if (!lead || !em) return false;
  if (lead.indexOf(em) !== -1) return true;
  const local = em.split('@')[0].replace(/[^a-z0-9._-]/g, '');
  if (local.length >= 3 && lead.indexOf(local) !== -1) return true;
  const tokens = local.split(/[._-]+/).filter(function (t) { return t.length >= 4; });
  if (local.length >= 5 && /^[a-z]+$/.test(local)) {
    tokens.push(local.slice(1));
  }
  const leadWords = lead.split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some(function (tok) {
    return leadWords.some(function (w) {
      return w === tok || (tok.length >= 5 && w.indexOf(tok) === 0);
    });
  });
}

function computeFacultyRequestLateInfo_(submittedAt, dueDate) {
  let isLateFn = typeof isSubmittedLateInSeattle_ === 'function' ? isSubmittedLateInSeattle_ : null;
  let isoFn = typeof formatIsoDateInSeattle_ === 'function' ? formatIsoDateInSeattle_ : null;
  let shortFn = typeof formatShortDateLabel_ === 'function' ? formatShortDateLabel_ : null;
  if ((!isLateFn || !isoFn || !shortFn) && typeof require === 'function') {
    try {
      const cfgMod = require('./Config.gs');
      if (!isLateFn && typeof cfgMod.isSubmittedLateInSeattle_ === 'function') isLateFn = cfgMod.isSubmittedLateInSeattle_;
      if (!isoFn && typeof cfgMod.formatIsoDateInSeattle_ === 'function') isoFn = cfgMod.formatIsoDateInSeattle_;
      if (!shortFn && typeof cfgMod.formatShortDateLabel_ === 'function') shortFn = cfgMod.formatShortDateLabel_;
    } catch (e) {}
  }
  const isoTs = normalizeIsoTimestamp_(submittedAt);
  const isLate = isLateFn ? isLateFn(isoTs, dueDate) : false;
  if (!isLate) return { isLate: false, submittedLateLabel: '' };
  const isoDay = isoFn ? isoFn(isoTs) : isoTs.slice(0, 10);
  const shortDate = shortFn ? shortFn(isoDay) : isoDay;
  return {
    isLate: true,
    submittedLateLabel: shortDate ? ('Submitted late on ' + shortDate) : 'Submitted late'
  };
}

function getActiveCycleRow_() {
  const settings = getSettings_();
  const rows = readTabObjects_(CONFIG.TABS.CYCLES);
  const found = rows.find(function (r) {
    return String(r.Cycle_ID || '').trim() === String(settings.ACTIVE_CYCLE_ID);
  });
  return found || {
    Cycle_ID: settings.ACTIVE_CYCLE_ID,
    Status: 'DRAFT',
    Quarter_AU: 'AUT27',
    Quarter_WI: 'WIN28',
    Quarter_SP: 'SPR28',
    Contract_Start_AU: '16 Sep 27',
    Contract_Start_WI: '16 Dec 27',
    Contract_Start_SP: '16 Mar 28',
    Faculty_Review_Open: '',
    Faculty_Review_Due: '',
    App_Open_Date: '',
    App_Due_Date: ''
  };
}

function getFacultyUpdateData(previewAsEmail) {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    const callerEmail = assertUwUser_();
    const callerIsAdmin = typeof isAdminEmail_ === 'function' ? isAdminEmail_(callerEmail) : false;
    const preview = (previewAsEmail && callerIsAdmin && typeof resolveStaffPreviewAs_ === 'function')
      ? resolveStaffPreviewAs_(previewAsEmail, callerEmail, 'faculty-update')
      : { active: false, effectiveEmail: callerEmail, previewBy: '' };
    const email = preview.active ? preview.effectiveEmail : callerEmail;
    if (typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(null, [
        CONFIG.TABS.CYCLES,
        CONFIG.TABS.COURSES,
        CONFIG.TABS.CRITERIA_CATALOG,
        CONFIG.TABS.COURSE_CRITERIA_MAP,
        CONFIG.TABS.FACULTY_REQUESTS
      ], { label: 'Master batchGet (Faculty Update)' });
    }
    const cycle = getActiveCycleRow_();
    // Wave AX Part 1: Faculty Update only needs Part II courses/criteria/links (no DocumentApp.openById or Cycle_Snapshots).
    const ase = typeof buildAsePart2Data_ === 'function'
      ? buildAsePart2Data_()
      : buildAseDocumentPayload_(cycle.Cycle_ID);
  const facultyReviewDue = String((cycle && cycle.Faculty_Review_Due) || '').trim();
  const facultyReviewDueLabel = typeof formatShortDateLabel_ === 'function'
    ? formatShortDateLabel_(facultyReviewDue)
    : facultyReviewDue;

  const myRequests = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS)
    .filter(function (r) {
      return String(r.Cycle_ID || '') === String(cycle.Cycle_ID) &&
        String(r.Instructor_Email || '').trim().toLowerCase() === email;
    })
    .map(function (r) {
      const submittedAt = normalizeIsoTimestamp_(r.Submitted_At);
      const reviewedAt = normalizeIsoTimestamp_(r.Reviewed_At);
      const lateInfo = computeFacultyRequestLateInfo_(submittedAt, facultyReviewDue);
      return Object.assign({}, r, {
        Submitted_At: submittedAt,
        Reviewed_At: reviewedAt,
        isLate: lateInfo.isLate,
        submittedLateLabel: lateInfo.submittedLateLabel
      });
    })
    .sort(function (a, b) {
      return String(b.Submitted_At || '').localeCompare(String(a.Submitted_At || ''));
    });

  const matchedCodes = [];
  (ase.courses || []).forEach(function (c) {
    if (facultyMatchesCourse_(email, c.leadInstructors)) {
      matchedCodes.push(c.courseCode);
    }
  });

  const latestByCode = {};
  myRequests.forEach(function (r) {
    const code = normalizeCourseCodeSimple_(r.Course_Code);
    if (code && !latestByCode[code]) latestByCode[code] = r;
  });
  let myCoursesReviewedCount = 0;
  matchedCodes.forEach(function (code) {
    const latest = latestByCode[normalizeCourseCodeSimple_(code)];
    if (!latest) return;
    const st = String(latest.Review_Status || '').trim().toUpperCase();
    if (st === 'CONFIRMED' || st === 'PENDING' || st === 'APPROVED') {
      myCoursesReviewedCount++;
    }
  });

    return {
      viewerEmail: email,
      isAdmin: preview.active ? false : callerIsAdmin,
      isStaffPreview: preview.active,
      previewedBy: preview.active ? callerEmail : '',
      cycle: cycle,
      facultyReviewDue: facultyReviewDue,
      facultyReviewDueLabel: facultyReviewDueLabel,
      courses: ase.courses,
      matchedCourseCodes: matchedCodes,
      myCoursesCount: matchedCodes.length,
      myCoursesReviewedCount: myCoursesReviewedCount,
      myRequests: myRequests
    };
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

function validateFacultyRequestPayload_(payload) {
  if (!payload || typeof payload !== 'object') return 'Invalid request payload.';
  const type = String(payload.requestType || '').toUpperCase().trim();
  const allowed = ['CONFIRM_NO_CHANGE', 'EDIT_COURSE', 'NEW_COURSE', 'RETIRE_COURSE'];
  if (allowed.indexOf(type) === -1) return 'Unsupported request type: ' + type;

  const code = normalizeCourseCodeSimple_(payload.courseCode);
  if (!code) return 'Course code is required (for example, ANTH 213).';
  if (type === 'NEW_COURSE') {
    if (!/^(ANTH|ARCHY|BIO A)\s+\d{3}[A-Z]?(?:\/\d{3}[A-Z]?)?$/.test(code)) {
      return 'New course code must use ANTH, ARCHY, or BIO A followed by a 3-digit course number (for example, ANTH 399).';
    }
    if (!String(payload.proposedTitle || '').trim()) return 'Course title is required for a new course.';
    if (!String(payload.proposedEligibility || '').trim()) return 'Course Eligibility requirement is required for a new course.';
  }
  if (type === 'EDIT_COURSE' && !String(payload.changeRationale || '').trim()) {
    return 'Please include a brief note explaining what changed and why.';
  }
  return null;
}

/**
 * SEC-08: Builds the authoritative instructor allowlist for faculty course actions and
 * checks whether `email` is authorized to act (admin, Graduate Review `Instructors` tab,
 * department faculty directory, exact `Assignments.Instructor_Email`, or exact email in
 * `Courses.Lead_Instructors`). Also derives `displayName` server-side and tracks which
 * normalized course codes the actor is explicitly matched to teach.
 */
function resolveAuthorizedFacultyContext_(email) {
  const em = String(email || '').trim().toLowerCase();
  const isAdmin = typeof isAdminEmail_ === 'function' ? Boolean(isAdminEmail_(em)) : false;
  const instructorNamesByEmail = {};
  const matchedCourseSet = new Set();

  function recordInstructor_(rawEmail, rawName) {
    const cleanEm = String(rawEmail || '').trim().toLowerCase();
    if (!cleanEm || cleanEm.indexOf('@') === -1) return;
    const cleanName = String(rawName || '').trim();
    if (!instructorNamesByEmail[cleanEm] || (cleanName && !instructorNamesByEmail[cleanEm])) {
      instructorNamesByEmail[cleanEm] = cleanName;
    }
  }

  // 1. Authoritative Graduate Review Instructors tab & department faculty directory (never students).
  let directory = null;
  if (typeof resolveInstructorDirectory_ === 'function') {
    try { directory = resolveInstructorDirectory_(false); } catch (e) { directory = null; }
  }
  if (directory) {
    (directory.gradReviewInstructors || []).forEach(function (row) {
      const rowEm = row.Email || row.Instructor_Email || row.UW_Email || row.email || '';
      const rowName = row.Name || row.Instructor_Name || row.Full_Name || row.name || '';
      recordInstructor_(rowEm, rowName);
    });
    (directory.peopleDirectory || []).forEach(function (p) {
      recordInstructor_(p && p.email, p && p.name);
    });
  }

  // 2. Exact Instructor_Email in Assignments tab (also grants per-course match).
  let assignments = [];
  if (typeof readTabObjects_ === 'function' && typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.ASSIGNMENTS) {
    try { assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS) || []; } catch (e) { assignments = []; }
  }
  assignments.forEach(function (a) {
    const iEm = String((a && a.Instructor_Email) || '').trim().toLowerCase();
    if (!iEm) return;
    recordInstructor_(iEm, a.Instructor_Name || '');
    if (iEm === em) {
      const code = normalizeCourseCodeSimple_(a.Course_Code);
      if (code) matchedCourseSet.add(code);
    }
  });

  // 3. Courses tab: exact email in Lead_Instructors authorizes & matches; for verified instructors,
  //    directory name resolution via matchInstructorEmail_ also records per-course ownership.
  let courses = [];
  if (typeof readTabObjects_ === 'function' && typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.COURSES) {
    try { courses = readTabObjects_(CONFIG.TABS.COURSES) || []; } catch (e) { courses = []; }
  }
  const emailRegex = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
  courses.forEach(function (c) {
    const code = normalizeCourseCodeSimple_(c && c.Course_Code);
    const leads = String((c && c.Lead_Instructors) || '').trim();
    if (!leads) return;
    const foundEmails = leads.match(emailRegex) || [];
    foundEmails.forEach(function (foundEm) {
      const norm = foundEm.toLowerCase();
      recordInstructor_(norm, '');
      if (norm === em && code) matchedCourseSet.add(code);
    });
  });

  const isListedInstructor = Object.prototype.hasOwnProperty.call(instructorNamesByEmail, em);
  const authorized = isAdmin || isListedInstructor;

  // For already-verified faculty members, check course Lead_Instructors name matching via directory
  // (or exact displayName match) so faculty listed by name on a course can confirm their own courses.
  if (authorized && !isAdmin) {
    const myDisplayName = String(instructorNamesByEmail[em] || '').trim().toLowerCase();
    courses.forEach(function (c) {
      const code = normalizeCourseCodeSimple_(c && c.Course_Code);
      const leads = String((c && c.Lead_Instructors) || '').trim();
      if (!code || !leads || matchedCourseSet.has(code)) return;
      if (directory && typeof matchInstructorEmail_ === 'function') {
        try {
          const m = matchInstructorEmail_(leads, directory.gradReviewInstructors, directory.peopleDirectory, directory.extraInstructors);
          const resolvedEmails = (m && Array.isArray(m.emails)) ? m.emails.map(function (x) { return String(x || '').trim().toLowerCase(); }) : [];
          if (resolvedEmails.indexOf(em) !== -1) {
            matchedCourseSet.add(code);
            return;
          }
        } catch (e) {}
      }
      if (myDisplayName && myDisplayName.length >= 4 && leads.toLowerCase().indexOf(myDisplayName) !== -1) {
        matchedCourseSet.add(code);
      }
    });
  }

  return {
    email: em,
    authorized: authorized,
    isAdmin: isAdmin,
    displayName: instructorNamesByEmail[em] || (em ? em.split('@')[0] : ''),
    matchedCourseSet: matchedCourseSet
  };
}

function submitFacultyCourseAction(payload) {
  if (payload && payload.isStaffPreview) {
    throw new Error('Read-only preview mode — changes cannot be submitted while previewing another user.');
  }
  const email = assertUwUser_();
  const err = validateFacultyRequestPayload_(payload);
  if (err) throw new Error(err);

  const code = normalizeCourseCodeSimple_(payload.courseCode);
  const type = String(payload.requestType).toUpperCase().trim();
  const actorCtx = resolveAuthorizedFacultyContext_(email);
  if (!actorCtx.authorized) {
    if (typeof logAudit_ === 'function') {
      try { logAudit_('FACULTY_REQUEST_DENIED', 'Course', code, '', type, { actor: email }); } catch (e) {}
    }
    throw new Error('Only listed UW Anthropology faculty or staff can submit course updates. If you are teaching a course this year and need access, please contact the Graduate Program Coordinator.');
  }

  const cycle = getActiveCycleRow_();
  const requestId = 'FCR-' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);
  const canAutoConfirm = actorCtx.isAdmin || actorCtx.matchedCourseSet.has(code);

  const record = {
    Request_ID: requestId,
    Cycle_ID: cycle.Cycle_ID,
    Submitted_At: new Date().toISOString(),
    Instructor_Email: email,
    Instructor_Name: actorCtx.displayName || email.split('@')[0],
    Request_Type: type,
    Course_Code: code,
    Subfield: String(payload.subfield || (code.indexOf('BIO A') === 0 ? 'BIO A' : code.split(' ')[0])).trim(),
    Proposed_Title: String(payload.proposedTitle || '').trim(),
    Proposed_Quarters: String(payload.proposedQuarters || '').trim(),
    Proposed_Job_Description: String(payload.proposedJobDescription || '').trim(),
    Proposed_Eligibility: String(payload.proposedEligibility || '').trim(),
    Proposed_Other_Criteria: String(payload.proposedOtherCriteria || '').trim(),
    Change_Rationale: String(payload.changeRationale || (type === 'CONFIRM_NO_CHANGE' ? 'Confirmed no changes needed.' : '')).trim(),
    Review_Status: (type === 'CONFIRM_NO_CHANGE' && canAutoConfirm) ? 'CONFIRMED' : 'PENDING',
    Reviewed_By: '',
    Reviewed_At: '',
    GPC_Notes: ''
  };

  appendTabObject_(CONFIG.TABS.FACULTY_REQUESTS, record);
  logAudit_('FACULTY_REQUEST_SUBMIT', 'Course', code, '', type, { requestId: requestId });

  const lateInfo = computeFacultyRequestLateInfo_(record.Submitted_At, cycle.Faculty_Review_Due);
  return {
    success: true,
    requestId: requestId,
    status: record.Review_Status,
    submittedAt: record.Submitted_At,
    isLate: lateInfo.isLate,
    submittedLateLabel: lateInfo.submittedLateLabel
  };
}

/**
 * Wave AV Part 4 (item 23): Non-admin batch endpoint for faculty with >= 2 unreviewed courses
 * to confirm all their remaining courses as "No Changes Needed" in one click.
 */
function confirmCoursesNoChangeBatch(courseCodes) {
  const email = assertUwUser_();
  const list = Array.isArray(courseCodes) ? courseCodes : [];
  const normalizedCodes = [];
  const seen = new Set();
  list.forEach(function (raw) {
    const code = normalizeCourseCodeSimple_(raw);
    if (code && !seen.has(code)) {
      seen.add(code);
      normalizedCodes.push(code);
    }
  });
  if (!normalizedCodes.length) {
    throw new Error('Select at least one course to confirm.');
  }

  const actorCtx = resolveAuthorizedFacultyContext_(email);
  if (!actorCtx.authorized) {
    if (typeof logAudit_ === 'function') {
      try { logAudit_('FACULTY_BATCH_CONFIRM_DENIED', 'Course', normalizedCodes.join(', '), '', email); } catch (e) {}
    }
    throw new Error('Only listed UW Anthropology faculty or staff can confirm courses. Please contact the Graduate Program Coordinator if you need access.');
  }
  if (!actorCtx.isAdmin) {
    const unauthorizedCodes = normalizedCodes.filter(function (c) { return !actorCtx.matchedCourseSet.has(c); });
    if (unauthorizedCodes.length) {
      throw new Error('You can only batch-confirm courses where you are listed as an instructor: ' + unauthorizedCodes.join(', ') + '.');
    }
  }

  const cycle = getActiveCycleRow_();
  const existingReqs = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS);
  const alreadyReviewed = new Set();
  existingReqs.forEach(function (r) {
    if (String(r.Cycle_ID || '').trim() !== String(cycle.Cycle_ID || '').trim()) return;
    if (String(r.Instructor_Email || '').trim().toLowerCase() !== email) return;
    const st = String(r.Review_Status || '').trim().toUpperCase();
    if (st === 'CONFIRMED' || st === 'PENDING' || st === 'APPROVED') {
      alreadyReviewed.add(normalizeCourseCodeSimple_(r.Course_Code));
    }
  });

  const now = new Date().toISOString();
  const stamp = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyyMMdd-HHmmss');
  const headers = SHEET_SCHEMAS_.Faculty_Change_Requests;
  const rowsToAppend = [];
  const records = [];
  let skippedCount = 0;

  normalizedCodes.forEach(function (code, idx) {
    if (alreadyReviewed.has(code)) {
      skippedCount++;
      return;
    }
    const requestId = 'FCR-' + stamp + '-' + String(100 + ((idx * 17 + Math.floor(Math.random() * 700)) % 899));
    const rec = {
      Request_ID: requestId,
      Cycle_ID: cycle.Cycle_ID,
      Submitted_At: now,
      Instructor_Email: email,
      Instructor_Name: actorCtx.displayName || email.split('@')[0],
      Request_Type: 'CONFIRM_NO_CHANGE',
      Course_Code: code,
      Subfield: code.indexOf('BIO A') === 0 ? 'BIO A' : code.split(' ')[0],
      Proposed_Title: '',
      Proposed_Quarters: '',
      Proposed_Job_Description: '',
      Proposed_Eligibility: '',
      Proposed_Other_Criteria: '',
      Change_Rationale: 'Confirmed no changes needed.',
      Review_Status: 'CONFIRMED',
      Reviewed_By: '',
      Reviewed_At: '',
      GPC_Notes: ''
    };
    records.push(rec);
    rowsToAppend.push(headers.map(function (h) { return rec[h] !== undefined ? rec[h] : ''; }));
  });

  if (rowsToAppend.length) {
    const tab = getTab_(CONFIG.TABS.FACULTY_REQUESTS);
    const startRow = Math.max(2, tab.getLastRow() + 1);
    tab.getRange(startRow, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
    logAudit_('FACULTY_BATCH_CONFIRM_NO_CHANGE', 'Cycle', cycle.Cycle_ID, '', String(rowsToAppend.length), {
      instructorEmail: email,
      courses: records.map(function (r) { return r.Course_Code; })
    });
  }

  return {
    success: true,
    confirmedCount: records.length,
    skippedCount: skippedCount,
    records: records
  };
}

/**
 * Cross-checks the live Curriculum Forecast (`TA needs` tab) against active
 * Part II courses and `Course_Criteria_Map` so no forecasted TA course is
 * accidentally missing from the ASE Document or student application.
 */
function checkForecastCoverage_(courses, mapRows, forecastRows) {
  const activeCourseSet = new Set();
  (courses || []).forEach(function (c) {
    if (String(c.Active).toUpperCase() === 'FALSE') return;
    const norm = String(c.Course_Code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    if (norm) activeCourseSet.add(norm);
    // Also register split slash codes such as ARCHY 235/535 -> ARCHY235, ARCHY535
    const m = String(c.Course_Code || '').match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
    if (m) {
      const p = m[1].replace(/\s+/g, '').toUpperCase();
      activeCourseSet.add(p + m[2].toUpperCase());
      activeCourseSet.add(p + m[3].toUpperCase());
    }
  });

  const satisfiedSet = new Set();
  (mapRows || []).forEach(function (m) {
    if (String(m.Strength || '').toUpperCase() !== 'SATISFIES') return;
    const code = String(m.Course_Code || '');
    satisfiedSet.add(code.replace(/[^A-Z0-9]/gi, '').toUpperCase());
    const sm = code.match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
    if (sm) {
      const p = sm[1].replace(/\s+/g, '').toUpperCase();
      satisfiedSet.add(p + sm[2].toUpperCase());
      satisfiedSet.add(p + sm[3].toUpperCase());
    }
  });

  const missingCourses = [];
  const missingCriteria = [];
  const seen = new Set();

  (forecastRows || []).forEach(function (fc) {
    const tas = Number(fc['# TAs'] || fc.tasNeeded || 0);
    if (!(tas > 0)) return;
    const q = String(fc.Quarter || fc.quarter || '').trim().toUpperCase();
    if (q === 'SU' || q === 'SUM' || q === 'SUMMER') return; // Academic-year coverage check excludes Summer-only
    const prefix = String(fc.Prefix || fc.prefix || '').trim();
    const num = String(fc['Course #'] || fc.courseNum || '').trim();
    const norm = (prefix + num).replace(/[^A-Z0-9]/gi, '').toUpperCase();
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    const label = prefix + ' ' + num;
    if (!activeCourseSet.has(norm)) {
      missingCourses.push({ course: label, quarter: q, tasNeeded: tas });
    } else if (!satisfiedSet.has(norm)) {
      missingCriteria.push({ course: label, quarter: q, tasNeeded: tas });
    }
  });

  return {
    checkedForecastCourses: seen.size,
    missingCourses: missingCourses,
    missingCriteria: missingCriteria,
    allCovered: missingCourses.length === 0 && missingCriteria.length === 0
  };
}

function readLiveForecastRows_() {
  const settings = getSettings_();
  const ssId = settings.FORECAST_SPREADSHEET_ID;
  const tabName = settings.FORECAST_SHEET_NAME;
  if (typeof uwGetExternalTabCache_ === 'function' && ssId && tabName) {
    const cached = uwGetExternalTabCache_(ssId, tabName);
    if (cached) return cached;
  }
  if (ssId && tabName && typeof uwLoadReadsPreload_ === 'function') {
    uwLoadReadsPreload_(ssId, [tabName], { label: 'Course forecast' });
    if (typeof uwGetExternalTabCache_ === 'function') {
      const preloaded = uwGetExternalTabCache_(ssId, tabName);
      if (preloaded) return preloaded;
    }
  }
  try {
    const ss = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(ssId, 'Course forecast') : SpreadsheetApp.openById(ssId));
    const sh = ss.getSheetByName(tabName);
    if (!sh || sh.getLastRow() < 2) {
      if (typeof uwSetExternalTabCache_ === 'function' && ssId && tabName) uwSetExternalTabCache_(ssId, tabName, []);
      return [];
    }
    const data = sh.getDataRange().getValues();
    const headers = data.shift().map(function (h) { return String(h || '').trim(); });
    const rows = data.map(function (r) {
      const obj = {};
      headers.forEach(function (h, i) { obj[h] = r[i]; });
      return obj;
    });
    if (typeof uwSetExternalTabCache_ === 'function' && ssId && tabName) uwSetExternalTabCache_(ssId, tabName, rows);
    return rows;
  } catch (e) {
    return [];
  }
}

/** The row for one academic year, or the live academic year's row when no id is given or the id is not found. */
function getCycleRowOrActive_(cycleId) {
  const wantedId = String(cycleId || '').trim();
  if (!wantedId) return getActiveCycleRow_();
  const rows = readTabObjects_(CONFIG.TABS.CYCLES);
  const found = rows.find(function (r) { return String(r.Cycle_ID || '').trim() === wantedId; });
  return found || getActiveCycleRow_();
}

/** The newest published ASE Document of one academic year, or null when that year has none. */
function latestAseSnapshotForYear_(snapshotRows, cycleId) {
  const rowsOfYear = (snapshotRows || []).filter(function (s) {
    return String(s.Cycle_ID || '') === String(cycleId || '');
  });
  if (!rowsOfYear.length) return null;
  const newest = rowsOfYear[rowsOfYear.length - 1];
  return {
    versionLabel: newest.Version_Label,
    publishedAt: newest.Published_At
  };
}

/**
 * Wave AS item 6: the ASE Document Editor shows the requests of the academic year being viewed
 * (the year it publishes), not always the live year.
 */
function getCurationQueueData(cycleId) {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    if (typeof uwTimingStart_ === 'function') uwTimingStart_();
    const markStep = typeof uwTimingMark_ === 'function' ? uwTimingMark_ : function () {};
    const email = assertAdmin_();
    if (typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(null, [
        CONFIG.TABS.CYCLES,
        CONFIG.TABS.COURSES,
        CONFIG.TABS.CRITERIA_CATALOG,
        CONFIG.TABS.COURSE_CRITERIA_MAP,
        CONFIG.TABS.FACULTY_REQUESTS,
        CONFIG.TABS.CYCLE_SNAPSHOTS
      ], { label: 'Master batchGet (Curation)' });
    }
    markStep('Master preload');
    const cycle = getCycleRowOrActive_(cycleId);
    const settings = getSettings_();
    const courses = readTabObjects_(CONFIG.TABS.COURSES);
    const catalog = readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG);
    const mapRows = readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP);
    const requests = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS).filter(function (r) {
      return String(r.Cycle_ID || '') === String(cycle.Cycle_ID);
    });

    const courseByCode = {};
    courses.forEach(function (c) { courseByCode[normalizeCourseCodeSimple_(c.Course_Code)] = c; });

    const facultyReviewDue = String((cycle && cycle.Faculty_Review_Due) || '').trim();
    const enrichedRequests = requests.map(function (req) {
      const current = courseByCode[normalizeCourseCodeSimple_(req.Course_Code)] || null;
      const submittedAt = normalizeIsoTimestamp_(req.Submitted_At);
      const reviewedAt = normalizeIsoTimestamp_(req.Reviewed_At);
      const lateInfo = computeFacultyRequestLateInfo_(submittedAt, facultyReviewDue);
      return Object.assign({}, req, {
        Submitted_At: submittedAt,
        Reviewed_At: reviewedAt,
        isLate: lateInfo.isLate,
        submittedLateLabel: lateInfo.submittedLateLabel,
        currentCourse: current
      });
    });

    const coverage = checkForecastCoverage_(courses, mapRows, readLiveForecastRows_());
    markStep('Course forecast coverage');
    const criteriaBySubfield = buildCriteriaBySubfield_(catalog, mapRows);
    const snapshotRows = readTabObjects_(CONFIG.TABS.CYCLE_SNAPSHOTS);
    const latestSnapshot = latestAseSnapshotForYear_(snapshotRows, cycle.Cycle_ID);

    return {
      viewerEmail: email,
      cycle: cycle,
      latestSnapshot: latestSnapshot,
      requests: enrichedRequests,
      courses: courses,
      criteriaBySubfield: criteriaBySubfield,
      forecastCoverage: coverage,
      masterLinks: {
        timesheetUrl: 'https://docs.google.com/spreadsheets/d/' + settings.MASTER_TIMESHEET_ID + '/edit',
        part1DocUrl: settings.PART1_DOC_ID ? 'https://docs.google.com/document/d/' + settings.PART1_DOC_ID + '/edit' : '',
        forecastUrl: 'https://docs.google.com/spreadsheets/d/' + settings.FORECAST_SPREADSHEET_ID + '/edit'
      },
      timing: typeof uwTimingReport_ === 'function' ? uwTimingReport_() : null
    };
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

/** The five things an instructor can propose for a course: the request column, the course column and the words shown. */
const FACULTY_REQUEST_FIELDS_ = [
  { key: 'title', requestColumn: 'Proposed_Title', courseColumn: 'Title', label: 'Title' },
  { key: 'quarters', requestColumn: 'Proposed_Quarters', courseColumn: 'Quarters_Offered', label: 'Quarters offered' },
  { key: 'jobDescription', requestColumn: 'Proposed_Job_Description', courseColumn: 'Job_Description', label: 'Job description' },
  { key: 'eligibility', requestColumn: 'Proposed_Eligibility', courseColumn: 'Raw_Course_Eligibility', label: 'Eligibility' },
  { key: 'otherCriteria', requestColumn: 'Proposed_Other_Criteria', courseColumn: 'Other_Criteria', label: 'Other criteria' }
];

/**
 * Wave AS item 6: works out what a coordinator's decision on a faculty request means, without
 * touching the spreadsheet. Returns { error } or { decision, notes, effectiveRequest, modifiedFields }.
 *
 * payload.modified holds the coordinator's own text for any of the five fields. An empty box, or
 * text equal to what would be applied anyway, changes nothing. The instructor's request is left as sent;
 * the changed text goes only to the course.
 */
function buildFacultyRequestDecision_(req, payload, currentCourse) {
  const input = payload || {};
  const decision = String(input.decision || '').toUpperCase().trim();
  const note = String(input.gpcNotes || '').trim();
  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    return { error: 'Choose approve or reject for this request.' };
  }
  if (!req) return { error: 'Faculty request not found. Reload the page to see the current list.' };

  const status = String(req.Review_Status || '').trim().toUpperCase();
  if (status !== 'PENDING') {
    const statusWords = { APPROVED: 'approved', REJECTED: 'rejected', CONFIRMED: 'confirmed with no changes' };
    return {
      error: 'This request was already ' + (statusWords[status] || 'decided') +
        (req.Reviewed_By ? ' by ' + req.Reviewed_By : '') + '. Reload the page to see the current list.'
    };
  }
  if (decision === 'REJECTED' && !note) {
    return { error: 'Give a reason for rejecting this request. The reason is saved with the request.' };
  }

  const effectiveRequest = Object.assign({}, req);
  const modifiedFields = [];
  const changes = (input.modified && typeof input.modified === 'object') ? input.modified : {};
  const course = currentCourse || {};
  const canModify = decision === 'APPROVED' && req.Request_Type !== 'RETIRE_COURSE' && req.Request_Type !== 'CONFIRM_NO_CHANGE';
  if (canModify) {
    FACULTY_REQUEST_FIELDS_.forEach(function (field) {
      if (changes[field.key] === undefined || changes[field.key] === null) return;
      const newText = String(changes[field.key]).trim();
      const proposedText = String(req[field.requestColumn] || '').trim();
      const currentText = String(course[field.courseColumn] || '').trim();
      const textWithoutChange = proposedText || currentText;
      if (!newText || newText === textWithoutChange) return;
      effectiveRequest[field.requestColumn] = newText;
      modifiedFields.push(field.label);
    });
  }

  let notes = note;
  if (modifiedFields.length) {
    notes = 'Changed by the coordinator before applying: ' + modifiedFields.join(', ') + '.' + (note ? ' ' + note : '');
  }
  return { decision: decision, notes: notes, effectiveRequest: effectiveRequest, modifiedFields: modifiedFields };
}

function reviewFacultyRequest(payload) {
  const actor = assertAdmin_();
  const input = payload || {};
  const reqId = String(input.requestId || '').trim();
  if (!reqId) throw new Error('No request was named. Reload the page and try again.');

  const reqTab = getTab_(CONFIG.TABS.FACULTY_REQUESTS);
  const reqRows = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS);
  const req = reqRows.find(function (r) { return String(r.Request_ID) === reqId; });
  if (!req) throw new Error('Faculty request not found: ' + reqId);

  // The current course is needed only to tell which of the coordinator's boxes really differ.
  let currentCourse = null;
  if (input.modified && typeof input.modified === 'object') {
    const wantedCode = normalizeCourseCodeSimple_(req.Course_Code);
    currentCourse = readTabObjects_(CONFIG.TABS.COURSES).find(function (c) {
      return normalizeCourseCodeSimple_(c.Course_Code) === wantedCode;
    }) || null;
  }

  const plan = buildFacultyRequestDecision_(req, input, currentCourse);
  if (plan.error) throw new Error(plan.error);
  const decision = plan.decision;
  const gpcNotes = plan.notes;

  // Change the course first, so a request is never marked approved when the course was not updated.
  if (decision === 'APPROVED' && req.Request_Type !== 'CONFIRM_NO_CHANGE') {
    applyApprovedCourseChange_(plan.effectiveRequest, actor, gpcNotes);
  }

  const now = new Date().toISOString();
  const headers = SHEET_SCHEMAS_.Faculty_Change_Requests;
  reqTab.getRange(req._rowNumber, headers.indexOf('Review_Status') + 1).setValue(decision);
  reqTab.getRange(req._rowNumber, headers.indexOf('Reviewed_By') + 1).setValue(actor);
  reqTab.getRange(req._rowNumber, headers.indexOf('Reviewed_At') + 1).setValue(now);
  reqTab.getRange(req._rowNumber, headers.indexOf('GPC_Notes') + 1).setValue(gpcNotes);

  const appliedText = {};
  plan.modifiedFields.forEach(function (label) {
    const field = FACULTY_REQUEST_FIELDS_.filter(function (f) { return f.label === label; })[0];
    appliedText[label] = { asSent: req[field.requestColumn] || '', applied: plan.effectiveRequest[field.requestColumn] };
  });
  logAudit_('FACULTY_REQUEST_' + decision, 'Faculty_Change_Request', reqId, req.Review_Status, decision, {
    course: req.Course_Code,
    gpcNotes: gpcNotes,
    modifiedFields: plan.modifiedFields,
    modifiedText: appliedText
  });
  return { success: true, requestId: reqId, decision: decision, modifiedFields: plan.modifiedFields };
}

/** The instructor names the Curriculum Forecast lists for each course, keyed by course code without spaces. */
function forecastInstructorNamesByCourse_(forecastRows) {
  const namesByCourse = {};
  (forecastRows || []).forEach(function (row) {
    const prefix = String(row.Prefix || row.prefix || '').trim();
    const number = String(row['Course #'] || row.courseNum || '').trim();
    const key = (prefix + number).replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const name = String(row.Instructor || row.instructor || '').trim();
    if (!key || !name) return;
    if (typeof isPlaceholderInstructorName_ === 'function' && isPlaceholderInstructorName_(name)) return;
    if (!namesByCourse[key]) namesByCourse[key] = [];
    if (namesByCourse[key].indexOf(name) === -1) namesByCourse[key].push(name);
  });
  return namesByCourse;
}

/** The forecast keys for one course code: "ARCHY 235/535" is listed there as ARCHY235 and ARCHY535. */
function forecastKeysForCourse_(courseCode) {
  const code = String(courseCode || '');
  const keys = [code.replace(/[^A-Z0-9]/gi, '').toUpperCase()];
  const joint = code.match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
  if (joint) {
    const prefix = joint[1].replace(/\s+/g, '').toUpperCase();
    keys.push(prefix + joint[2].toUpperCase());
    keys.push(prefix + joint[3].toUpperCase());
  }
  return keys.filter(Boolean);
}

/**
 * Wave AS item 6: who sent a faculty request. It compares the signed-in UW account that sent the
 * request (never the name they typed) with the accounts of the instructors listed for the course.
 *
 *   listed = { names: [instructor names listed for the course], emails: [their UW accounts, where found] }
 *   studentEmails = { 'x@uw.edu': true } for the graduate student roster, or null when it could not be read
 *
 * listedInstructor and graduateStudent are each 'yes', 'no' or 'unknown'; both can be 'yes'.
 */
function describeRequestProposer_(req, listed, studentEmails) {
  const account = String((req && req.Instructor_Email) || '').trim().toLowerCase();
  const names = (listed && listed.names) || [];
  const emails = ((listed && listed.emails) || []).map(function (e) { return String(e || '').trim().toLowerCase(); });

  let listedInstructor = 'unknown';
  let listedNote = '';
  if (!names.length) {
    listedNote = 'No instructor is listed for this course, so this could not be checked.';
  } else if (emails.indexOf(account) !== -1) {
    listedInstructor = 'yes';
    listedNote = 'This account belongs to an instructor listed for this course.';
  } else if (!emails.length) {
    listedNote = 'No UW account was found for the listed instructor (' + names.join('; ') + '), so this could not be checked.';
  } else {
    listedInstructor = 'no';
    listedNote = 'This account is not the instructor listed for this course (' + names.join('; ') + ').';
  }

  let graduateStudent = 'unknown';
  if (studentEmails) graduateStudent = studentEmails[account] ? 'yes' : 'no';

  return {
    requestId: String((req && req.Request_ID) || ''),
    account: account,
    listedInstructor: listedInstructor,
    listedNames: names,
    listedNote: listedNote,
    graduateStudent: graduateStudent
  };
}

/** True for a row the coordinator made with "confirm all remaining courses", not one an instructor sent. */
function isCoordinatorBulkConfirmation_(req) {
  return String((req && req.GPC_Notes) || '').trim() === 'GPC bulk confirmation';
}

/**
 * Wave AS item 6: the who-sent-this check for every request of one academic year. The page asks
 * for it after the requests are on screen, because it reads the instructor directory (several
 * sheets), which is slow.
 */
function getFacultyRequestProposerChecks(cycleId) {
  assertAdmin_();
  const cycle = getCycleRowOrActive_(cycleId);
  const requests = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS).filter(function (r) {
    return String(r.Cycle_ID || '') === String(cycle.Cycle_ID) && !isCoordinatorBulkConfirmation_(r);
  });
  if (!requests.length) return { cycleId: cycle.Cycle_ID, checks: [], directoryNote: '' };

  const courses = readTabObjects_(CONFIG.TABS.COURSES);
  const courseByCode = {};
  courses.forEach(function (c) { courseByCode[normalizeCourseCodeSimple_(c.Course_Code)] = c; });
  const forecastNames = forecastInstructorNamesByCourse_(readLiveForecastRows_());
  const directory = resolveInstructorDirectory_(false);

  const studentRows = directory.gradStudentInstructors || [];
  let studentEmails = null;
  if (studentRows.length) {
    studentEmails = {};
    studentRows.forEach(function (s) { studentEmails[String(s.email || '').trim().toLowerCase()] = true; });
  }

  const listedByCode = {};
  function listedFor(courseCode) {
    const code = normalizeCourseCodeSimple_(courseCode);
    if (listedByCode[code]) return listedByCode[code];
    const names = [];
    forecastKeysForCourse_(code).forEach(function (key) {
      (forecastNames[key] || []).forEach(function (name) { if (names.indexOf(name) === -1) names.push(name); });
    });
    const leads = String((courseByCode[code] && courseByCode[code].Lead_Instructors) || '').trim();
    if (leads && names.indexOf(leads) === -1) names.push(leads);
    const emails = [];
    names.forEach(function (name) {
      const match = matchInstructorEmail_(name, directory.gradReviewInstructors, directory.peopleDirectory, directory.extraInstructors);
      (match.emails || []).forEach(function (e) { if (emails.indexOf(e) === -1) emails.push(e); });
    });
    listedByCode[code] = { names: names, emails: emails };
    return listedByCode[code];
  }

  const checks = requests.map(function (req) {
    return describeRequestProposer_(req, listedFor(req.Course_Code), studentEmails);
  });
  return {
    cycleId: cycle.Cycle_ID,
    checks: checks,
    directoryNote: studentEmails ? '' : 'The graduate student roster could not be read, so student accounts are not flagged.'
  };
}

function applyApprovedCourseChange_(req, actor, gpcNotes) {
  const coursesTab = getTab_(CONFIG.TABS.COURSES);
  const courses = readTabObjects_(CONFIG.TABS.COURSES);
  const code = normalizeCourseCodeSimple_(req.Course_Code);
  const existing = courses.find(function (c) { return normalizeCourseCodeSimple_(c.Course_Code) === code; });
  const now = new Date().toISOString();
  const headers = SHEET_SCHEMAS_.Courses;

  if (req.Request_Type === 'RETIRE_COURSE' && existing) {
    const afterObj = Object.assign({}, existing, { Active: 'FALSE', Updated_At: now, Updated_By: actor });
    coursesTab.getRange(existing._rowNumber, headers.indexOf('Active') + 1).setValue('FALSE');
    coursesTab.getRange(existing._rowNumber, headers.indexOf('Updated_At') + 1).setValue(now);
    coursesTab.getRange(existing._rowNumber, headers.indexOf('Updated_By') + 1).setValue(actor);
    recordAseVersion_({
      cycleId: req.Cycle_ID,
      actorEmail: actor,
      entityType: 'COURSE',
      entityId: code,
      changeType: 'RETIRE',
      changeNote: gpcNotes || req.Change_Rationale || 'Retired via faculty review',
      beforeObj: existing,
      afterObj: afterObj
    });
    return;
  }

  if (existing) {
    const updated = {
      Course_Code: existing.Course_Code,
      Subfield: req.Subfield || existing.Subfield,
      Title: req.Proposed_Title || existing.Title,
      Quarters_Offered: req.Proposed_Quarters || existing.Quarters_Offered,
      Summer_Only: /^SU(M(MER)?)?$/i.test(String(req.Proposed_Quarters || existing.Quarters_Offered).trim()) ? 'TRUE' : 'FALSE',
      Job_Description: req.Proposed_Job_Description || existing.Job_Description,
      Raw_Course_Eligibility: req.Proposed_Eligibility || existing.Raw_Course_Eligibility,
      Other_Criteria: req.Proposed_Other_Criteria || existing.Other_Criteria,
      Lead_Instructors: existing.Lead_Instructors || req.Instructor_Email,
      Active: 'TRUE',
      Cycle_ID: req.Cycle_ID,
      Updated_At: now,
      Updated_By: actor
    };
    const rowVals = headers.map(function (h) { return updated[h] !== undefined ? updated[h] : ''; });
    coursesTab.getRange(existing._rowNumber, 1, 1, headers.length).setValues([rowVals]);
    recordAseVersion_({
      cycleId: req.Cycle_ID,
      actorEmail: actor,
      entityType: 'COURSE',
      entityId: code,
      changeType: 'UPDATE',
      changeNote: gpcNotes || req.Change_Rationale || 'Approved faculty edit',
      beforeObj: existing,
      afterObj: updated
    });
  } else {
    const created = {
      Course_Code: code,
      Subfield: req.Subfield || (code.indexOf('BIO A') === 0 ? 'BIO A' : code.split(' ')[0]),
      Title: req.Proposed_Title || '',
      Quarters_Offered: req.Proposed_Quarters || 'Unspecified',
      Summer_Only: /^SU(M(MER)?)?$/i.test(String(req.Proposed_Quarters || '').trim()) ? 'TRUE' : 'FALSE',
      Job_Description: req.Proposed_Job_Description || '',
      Raw_Course_Eligibility: req.Proposed_Eligibility || '',
      Other_Criteria: req.Proposed_Other_Criteria || '',
      Lead_Instructors: req.Instructor_Email,
      Active: 'TRUE',
      Cycle_ID: req.Cycle_ID,
      Updated_At: now,
      Updated_By: actor
    };
    appendTabObject_(CONFIG.TABS.COURSES, created);
    recordAseVersion_({
      cycleId: req.Cycle_ID,
      actorEmail: actor,
      entityType: 'COURSE',
      entityId: code,
      changeType: 'CREATE',
      changeNote: gpcNotes || req.Change_Rationale || 'New course added via faculty review',
      beforeObj: {},
      afterObj: created
    });
  }
}

/**
 * Computes the next non-colliding Criterion_ID for a subfield by scanning all
 * catalog rows (including retired Active=FALSE rows) for the highest numeric
 * suffix and incrementing by 1, so retired IDs are never reused and suffixed
 * IDs (such as CRIT-ANTH-03A / 03B) never collide.
 */
function nextCriterionId_(subfield, catalogRows) {
  const subClean = String(subfield || '').trim().replace(/\s+/g, '').toUpperCase();
  const prefix = 'CRIT-' + subClean + '-';
  let maxNum = 0;
  const existingIds = new Set();
  (catalogRows || []).forEach(function (r) {
    const cid = String((r && r.Criterion_ID) || '').trim().toUpperCase();
    if (!cid) return;
    existingIds.add(cid);
    if (cid.indexOf(prefix) === 0) {
      const m = cid.slice(prefix.length).match(/^(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    }
  });
  let next = maxNum + 1;
  let candidate = prefix + String(next).padStart(2, '0');
  while (existingIds.has(candidate)) {
    next++;
    candidate = prefix + String(next).padStart(2, '0');
  }
  return candidate;
}

/**
 * Create or update a canonical criterion in Criteria_Catalog and replace its
 * SATISFIES / RELEVANT rows in Course_Criteria_Map, recording full version history.
 */
function saveCriterionMapping(payload) {
  const actor = assertAdmin_();
  const sub = String(payload.subfield || '').trim();
  const promptText = String(payload.promptText || '').trim();
  const satisfies = (payload.satisfies || []).map(normalizeCourseCodeSimple_).filter(Boolean);
  const relevant = (payload.relevant || []).map(normalizeCourseCodeSimple_).filter(Boolean);
  if (!sub || !promptText || !satisfies.length) {
    throw new Error('Subfield, criterion wording, and at least one course it satisfies are required.');
  }

  const catTab = getTab_(CONFIG.TABS.CRITERIA_CATALOG);
  const catRows = readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG);
  const now = new Date().toISOString();
  const renderedLabel = renderCriterionLabel_(promptText, satisfies, relevant);

  let criterionId = String(payload.criterionId || '').trim();
  const existing = criterionId ? catRows.find(function (r) { return String(r.Criterion_ID) === criterionId; }) : null;
  if (!criterionId) {
    criterionId = nextCriterionId_(sub, catRows);
  }

  const newCat = {
    Criterion_ID: criterionId,
    Subfield: sub,
    Sort_Order: existing ? existing.Sort_Order : (catRows.length + 1),
    Alt_Group_ID: String(payload.altGroupId || '').trim(),
    Alt_Order: Number(payload.altOrder) || 0,
    Prompt_Text: promptText,
    Rendered_Label: renderedLabel,
    Active: payload.active === false ? 'FALSE' : 'TRUE',
    Updated_At: now,
    Updated_By: actor,
    Match_Rule_JSON: payload.matchRuleJson !== undefined
      ? String(payload.matchRuleJson || '')
      : (existing && existing.Match_Rule_JSON ? String(existing.Match_Rule_JSON) : '')
  };

  const catHeaders = SHEET_SCHEMAS_.Criteria_Catalog;
  if (existing) {
    catTab.getRange(existing._rowNumber, 1, 1, catHeaders.length)
      .setValues([catHeaders.map(function (h) { return newCat[h] !== undefined ? newCat[h] : ''; })]);
  } else {
    appendTabObject_(CONFIG.TABS.CRITERIA_CATALOG, newCat);
  }

  // Replace mappings for this Criterion_ID cleanly
  const mapTab = getTab_(CONFIG.TABS.COURSE_CRITERIA_MAP);
  const existingMaps = readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP);
  const keptMaps = existingMaps.filter(function (m) { return String(m.Criterion_ID) !== criterionId; });
  const newMaps = satisfies.map(function (c) { return { Criterion_ID: criterionId, Course_Code: c, Strength: 'SATISFIES' }; })
    .concat(relevant.map(function (c) { return { Criterion_ID: criterionId, Course_Code: c, Strength: 'RELEVANT' }; }));
  const allMaps = keptMaps.concat(newMaps);

  if (mapTab.getLastRow() > 1) {
    mapTab.getRange(2, 1, mapTab.getLastRow() - 1, 3).clearContent();
  }
  if (allMaps.length) {
    mapTab.getRange(2, 1, allMaps.length, 3).setValues(
      allMaps.map(function (m) { return [m.Criterion_ID, m.Course_Code, m.Strength]; })
    );
  }

  recordAseVersion_({
    cycleId: getSettings_().ACTIVE_CYCLE_ID,
    actorEmail: actor,
    entityType: 'CRITERION',
    entityId: criterionId,
    changeType: existing ? 'UPDATE' : 'CREATE',
    changeNote: String(payload.changeNote || 'Updated criterion mapping'),
    beforeObj: existing || {},
    afterObj: Object.assign({}, newCat, { satisfies: satisfies.join(', '), relevant: relevant.join(', ') })
  });

  return { success: true, criterionId: criterionId, renderedLabel: renderedLabel };
}

/**
 * Admin endpoint (Wave P6): GPC bulk confirmation marking all active Part II
 * courses without a CONFIRMED or PENDING request in the target cycle as
 * CONFIRM_NO_CHANGE in one batched write. Strictly gated to GPC/Admin.
 */
function confirmAllCoursesNoChange(cycleId) {
  const actor = assertAdmin_();
  const activeCycle = getActiveCycleRow_();
  const targetCycle = String(cycleId || (activeCycle && activeCycle.Cycle_ID) || '').trim();
  if (!targetCycle) {
    throw new Error('Could not determine the active academic year for bulk course confirmation.');
  }

  const allCourses = readTabObjects_(CONFIG.TABS.COURSES) || [];
  const activeCourses = [];
  const seenActiveCodes = {};
  allCourses.forEach(function (c) {
    if (!c || String(c.Active || '').trim().toUpperCase() === 'FALSE') return;
    const code = normalizeCourseCodeSimple_(c.Course_Code);
    if (!code || seenActiveCodes[code]) return;
    seenActiveCodes[code] = true;
    activeCourses.push(c);
  });

  const existingReqs = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS) || [];
  const reviewedSet = {};
  existingReqs.forEach(function (r) {
    if (String(r.Cycle_ID || '').trim() !== targetCycle) return;
    const st = String(r.Review_Status || '').trim().toUpperCase();
    if (st === 'CONFIRMED' || st === 'PENDING') {
      const code = normalizeCourseCodeSimple_(r.Course_Code);
      if (code) reviewedSet[code] = true;
    }
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const tsTag = (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function')
    ? Utilities.formatDate(now, 'America/Los_Angeles', 'yyyyMMdd-HHmmss')
    : nowIso.replace(/[^0-9]/g, '').slice(0, 14);
  const actorName = actor.indexOf('@') !== -1 ? actor.split('@')[0] : actor;

  const rowsToAppend = [];
  let skippedAlreadyReviewed = 0;

  activeCourses.forEach(function (c) {
    const code = normalizeCourseCodeSimple_(c.Course_Code);
    if (reviewedSet[code]) {
      skippedAlreadyReviewed++;
      return;
    }
    const sub = String(c.Subfield || (code.indexOf('BIO A') === 0 ? 'BIO A' : code.split(' ')[0])).trim();
    const seq = String(rowsToAppend.length + 1).padStart(3, '0');
    rowsToAppend.push({
      Request_ID: 'FCR-' + tsTag + '-' + seq,
      Cycle_ID: targetCycle,
      Submitted_At: nowIso,
      Instructor_Email: actor,
      Instructor_Name: actorName,
      Request_Type: 'CONFIRM_NO_CHANGE',
      Course_Code: code,
      Subfield: sub,
      Proposed_Title: '',
      Proposed_Quarters: '',
      Proposed_Job_Description: '',
      Proposed_Eligibility: '',
      Proposed_Other_Criteria: '',
      Change_Rationale: 'GPC bulk confirmed no changes needed.',
      Review_Status: 'CONFIRMED',
      Reviewed_By: actor,
      Reviewed_At: nowIso,
      GPC_Notes: 'GPC bulk confirmation'
    });
  });

  if (rowsToAppend.length) {
    const reqTab = getTab_(CONFIG.TABS.FACULTY_REQUESTS);
    const headers = SHEET_SCHEMAS_.Faculty_Change_Requests;
    const values = rowsToAppend.map(function (rec) {
      return headers.map(function (h) { return rec[h] !== undefined && rec[h] !== null ? rec[h] : ''; });
    });
    reqTab.getRange(reqTab.getLastRow() + 1, 1, values.length, headers.length).setValues(values);
    try {
      if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    } catch (e) {}
  }

  if (typeof logAudit_ === 'function') {
    logAudit_('GPC_CONFIRM_ALL_COURSES_NO_CHANGE', 'Cycle', targetCycle, '', rowsToAppend.length + ' confirmed', {
      confirmedCount: rowsToAppend.length,
      skippedAlreadyReviewed: skippedAlreadyReviewed,
      totalActive: activeCourses.length,
      actor: actor
    });
  }

  return {
    ok: true,
    cycleId: targetCycle,
    confirmedCount: rowsToAppend.length,
    skippedAlreadyReviewed: skippedAlreadyReviewed,
    totalActive: activeCourses.length
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeCourseCodeSimple_,
    validateFacultyRequestPayload_,
    checkForecastCoverage_,
    nextCriterionId_,
    confirmAllCoursesNoChange,
    FACULTY_REQUEST_FIELDS_,
    buildFacultyRequestDecision_,
    forecastInstructorNamesByCourse_,
    forecastKeysForCourse_,
    describeRequestProposer_,
    isCoordinatorBulkConfirmation_,
    getCurationQueueData,
    latestAseSnapshotForYear_,
    reviewFacultyRequest,
    getFacultyRequestProposerChecks,
    facultyMatchesCourse_,
    normalizeIsoTimestamp_,
    computeFacultyRequestLateInfo_,
    getFacultyUpdateData,
    submitFacultyCourseAction
  };
}
