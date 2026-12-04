/**
 * Phase 4 + Wave D: Linked Bridge to TA Evaluation System & Rich Unified Per-Student Profile
 *
 * - Pushes confirmed quarterly assignments to `TA_Evaluations` in
 *   ta-evaluation-workflow (1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc).
 * - Syncs evaluation status, uploaded end-of-quarter timesheets, and final
 *   signed PDFs back onto `Assignments`.
 * - Builds the GPC-only Unified Student Profile (?view=student-profile)
 *   combining offers, assignments, 10-year prior TA history, OEA ACM scores,
 *   TA Evaluation System feedback, multi-year funding ledger, qualified Part II
 *   courses, MyGrad deep link, and non-confidential Graduate Review progress
 *   (`Students`, `Instructors`, `Reviews`, `Course_Feedback`, `Feedback_Records` —
 *   strictly NEVER reading `Confidential`).
 */

function normalizeTermForEval_(term) {
  const m = String(term || '').trim().match(/^(autumn|aut|au|fall|fa|winter|win|wi|spring|spr|sp|summer|sum|su)\.?\s*'?\s*(\d{4}|\d{2})$/i);
  if (!m) return String(term || '').trim();
  const q = m[1].toLowerCase();
  const name = /^(au|fa)/.test(q) ? 'Autumn' : /^wi/.test(q) ? 'Winter' : /^sp/.test(q) ? 'Spring' : 'Summer';
  return name + ' ' + (m[2].length === 2 ? '20' + m[2] : m[2]);
}

function assertCanPushToTaEvaluations_(settings, cycleOrId) {
  const safeActive = typeof isSafeModeActive_ === 'function'
    ? isSafeModeActive_(settings, cycleOrId)
    : (String((settings && settings.SAFE_MODE_EMAIL_ONLY) || '').toUpperCase().trim() === 'TRUE' ||
       (cycleOrId && typeof cycleOrId === 'object' && String(cycleOrId.Status || '').toUpperCase().trim() === 'DRY_RUN') ||
       /-DRYRUN$/i.test(String(typeof cycleOrId === 'string' ? cycleOrId : ((cycleOrId && cycleOrId.Cycle_ID) || (settings && settings.ACTIVE_CYCLE_ID) || ''))));
  if (safeActive) {
    throw new Error('Blocked by Safe Mode / Dry-Run Lock: cannot push dry-run or safe-mode assignments to the live TA Evaluation System.');
  }
}

function pushQuarterToTaEvaluations(quarterInput) {
  const actor = assertAdmin_();
  const targetTerm = normalizeTermForEval_(quarterInput);
  if (!targetTerm) throw new Error('Specify a quarter such as "Autumn 2027" or "WIN28".');

  const settings = getSettings_();
  assertCanPushToTaEvaluations_(settings);
  const evalSs = SpreadsheetApp.openById(settings.TA_EVAL_SPREADSHEET_ID);
  const evalSh = evalSs.getSheetByName(settings.TA_EVAL_SHEET_NAME);
  if (!evalSh) throw new Error('Could not open TA_Evaluations tab in TA Evaluation spreadsheet.');

  const evalData = evalSh.getDataRange().getValues();
  const evalHeaders = evalData[0].map(function (h) { return String(h || '').trim(); });
  const existingKeys = new Set();
  for (let i = 1; i < evalData.length; i++) {
    const k = [
      normalizeTermForEval_(evalData[i][evalHeaders.indexOf('Term')]),
      normCodeKey_(evalData[i][evalHeaders.indexOf('Course_Code')]),
      String(evalData[i][evalHeaders.indexOf('TA_Email')] || '').trim().toLowerCase()
    ].join('|');
    existingKeys.add(k);
  }

  const activeStatuses = ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE'];
  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
    return normalizeTermForEval_(a.Quarter) === targetTerm &&
      activeStatuses.indexOf(String(a.Assignment_Status || '').toUpperCase().trim()) !== -1 &&
      a.TA_Email && a.Instructor_Email;
  });

  let pushed = 0;
  let skipped = 0;
  assignments.forEach(function (a) {
    const key = [targetTerm, normCodeKey_(a.Course_Code), String(a.TA_Email).trim().toLowerCase()].join('|');
    if (existingKeys.has(key)) {
      skipped++;
      return;
    }
    const rowObj = {
      Evaluation_ID: '',
      Course_Code: a.Course_Code,
      Term: targetTerm,
      Prof_Name: a.Instructor_Name,
      Prof_Email: String(a.Instructor_Email).trim(),
      TA_Name: a.TA_Name,
      TA_Email: String(a.TA_Email).trim(),
      Status: 'NOT_STARTED',
      Data_Payload: JSON.stringify({ sourceAssignmentId: a.Assignment_ID, jobDescPdfUrl: a.Job_Desc_PDF_URL || '' }),
      Payload_Version: 1
    };
    evalSh.appendRow(evalHeaders.map(function (h) { return rowObj[h] !== undefined ? rowObj[h] : ''; }));
    asgTab.getRange(a._rowNumber, asgHeaders.indexOf('Eval_Status') + 1).setValue('NOT_STARTED');
    existingKeys.add(key);
    pushed++;
  });

  logAudit_('PUSH_TO_TA_EVALUATIONS', 'Quarter', targetTerm, '', pushed + ' pushed', { skipped: skipped, actor: actor });
  return { term: targetTerm, pushed: pushed, skipped: skipped };
}

function readExternalTaEvaluations_() {
  const settings = getSettings_();
  try {
    const ss = SpreadsheetApp.openById(settings.TA_EVAL_SPREADSHEET_ID);
    const sh = ss.getSheetByName(settings.TA_EVAL_SHEET_NAME);
    if (!sh || sh.getLastRow() < 2) return [];
    const data = sh.getDataRange().getValues();
    const headers = data.shift().map(function (h) { return String(h || '').trim(); });
    return data.map(function (r) {
      const obj = {};
      headers.forEach(function (h, i) { obj[h] = r[i]; });
      let payload = {};
      try { payload = JSON.parse(obj.Data_Payload || '{}'); } catch (e) {}
      obj._timesheetUploaded = Boolean(payload.timesheetFileId);
      obj._timesheetFileName = payload.timesheetFileName || '';
      return obj;
    });
  } catch (e) {
    return [];
  }
}

/**
 * Internal sync helper callable from both admin UI and unattended time-driven
 * triggers (where Session.getActiveUser().getEmail() may be empty).
 * Optionally accepts preloaded TA_Evaluations rows to avoid duplicate reads.
 */
function syncTaEvaluationsBack_(preloadedEvalRows) {
  const evalRows = Array.isArray(preloadedEvalRows) ? preloadedEvalRows : readExternalTaEvaluations_();
  const evalByKey = {};
  evalRows.forEach(function (ev) {
    const key = [
      normalizeTermForEval_(ev.Term),
      normCodeKey_(ev.Course_Code),
      String(ev.TA_Email || '').trim().toLowerCase()
    ].join('|');
    evalByKey[key] = ev;
  });

  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  let synced = 0;

  assignments.forEach(function (a) {
    const key = [
      normalizeTermForEval_(a.Quarter),
      normCodeKey_(a.Course_Code),
      String(a.TA_Email || '').trim().toLowerCase()
    ].join('|');
    const ev = evalByKey[key];
    if (!ev) return;
    asgTab.getRange(a._rowNumber, asgHeaders.indexOf('Eval_ID') + 1).setValue(ev.Evaluation_ID || '');
    asgTab.getRange(a._rowNumber, asgHeaders.indexOf('Eval_Status') + 1).setValue(ev.Status || '');
    asgTab.getRange(a._rowNumber, asgHeaders.indexOf('Eval_Timesheet_Uploaded') + 1).setValue(ev._timesheetUploaded ? 'YES' : 'NO');
    asgTab.getRange(a._rowNumber, asgHeaders.indexOf('Eval_PDF_URL') + 1).setValue(ev.Final_PDF_Link || '');
    synced++;
  });

  return { synced: synced, evalByKey: evalByKey };
}

function syncTaEvaluationsBack() {
  assertAdmin_();
  const res = syncTaEvaluationsBack_();
  return { synced: res.synced };
}

function normProfileCourseKey_(code) {
  return String(code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function buildCourseTitlesMap_(courses) {
  const map = {};
  (courses || []).forEach(function (c) {
    const code = String(c.Course_Code || c.courseCode || '').trim();
    const title = String(c.Title || c.title || '').trim();
    if (!code || !title) return;
    map[code] = title;
    map[normProfileCourseKey_(code)] = title;
    const slash = code.match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
    if (slash) {
      const pDisp = slash[1].replace(/\s+/g, ' ').toUpperCase();
      const pNorm = slash[1].replace(/\s+/g, '').toUpperCase();
      map[pDisp + ' ' + slash[2].toUpperCase()] = title;
      map[pDisp + ' ' + slash[3].toUpperCase()] = title;
      map[pNorm + slash[2].toUpperCase()] = title;
      map[pNorm + slash[3].toUpperCase()] = title;
    }
  });
  return map;
}

/**
 * Pure helper: compute academic years in program from an entry quarter string
 * such as "AUT2022", "WIN2024", or "Autumn 2023".
 */
function computeYearsInProgram_(entryQuarter, nowDate) {
  const s = String(entryQuarter || '').trim();
  if (!s) return null;
  const m = s.match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})\b/i);
  let entryStartYear = null;
  if (m) {
    const q = m[1].toUpperCase();
    const yr = m[2].length === 2 ? parseInt('20' + m[2], 10) : parseInt(m[2], 10);
    entryStartYear = /^(WI|WT|SP)/.test(q) ? (yr - 1) : yr;
  } else {
    const ym = s.match(/\b(20\d{2})\b/);
    if (ym) entryStartYear = parseInt(ym[1], 10);
  }
  if (entryStartYear === null || isNaN(entryStartYear)) return null;
  const ref = nowDate instanceof Date && !isNaN(nowDate.getTime()) ? nowDate : new Date();
  const refMonth = ref.getUTCMonth(); // 0=Jan .. 8=Sep
  const curAcademicYear = refMonth >= 8 ? ref.getUTCFullYear() : (ref.getUTCFullYear() - 1);
  return Math.max(0, curAcademicYear - entryStartYear);
}

/**
 * Pure helper: resolve all Part II courses a student is qualified for from their
 * latest cycle `Application_Eligibility` rows + `Course_Criteria_Map` + prior TA history.
 */
function resolveQualifiedCoursesForStudent_(appEligibilityRows, courseCriteriaMap, courseTitles, priorHistoryRows) {
  const titles = courseTitles || {};
  const byCourse = {};
  const rankOrder = { 'Prior TA History': 3, 'Satisfies': 2, 'Relevant To': 1 };

  function upsert(courseCode, strengthLabel) {
    const code = String(courseCode || '').trim();
    if (!code) return;
    const norm = normProfileCourseKey_(code);
    const cur = byCourse[norm];
    if (!cur || (rankOrder[strengthLabel] || 0) > (rankOrder[cur.strength] || 0)) {
      byCourse[norm] = {
        courseCode: code,
        title: titles[code] || titles[norm] || '',
        strength: strengthLabel
      };
    }
  }

  const selectedIds = {};
  (appEligibilityRows || []).forEach(function (e) {
    const cid = String(e.Criterion_ID || '').trim();
    if (cid) selectedIds[cid] = true;
  });

  (courseCriteriaMap || []).forEach(function (m) {
    const cid = String(m.Criterion_ID || '').trim();
    if (!selectedIds[cid]) return;
    const isSat = String(m.Strength || '').toUpperCase().trim() === 'SATISFIES';
    upsert(m.Course_Code, isSat ? 'Satisfies' : 'Relevant To');
  });

  (priorHistoryRows || []).forEach(function (h) {
    const cc = String(h.Course_Code || h.courseCode || '').trim();
    if (cc) upsert(cc, 'Prior TA History');
  });

  return Object.keys(byCourse).map(function (k) { return byCourse[k]; }).sort(function (a, b) {
    return String(a.courseCode).localeCompare(String(b.courseCode));
  });
}

/**
 * Pure helper: summarize non-confidential Graduate Review `Reviews` rows for a student.
 * Strictly ignores any confidential channel fields.
 */
function summarizeAnnualReviews_(reviewRows) {
  const byRating = {};
  let completed = 0;
  let inProgress = 0;

  const items = (reviewRows || []).map(function (r) {
    let progPayload = {};
    let advPayload = {};
    try { progPayload = JSON.parse(r.Program_Payload || '{}'); } catch (e) {}
    try { advPayload = JSON.parse(r.Advisor_Payload || '{}'); } catch (e) {}

    const rating = String(
      progPayload.finalRating || progPayload.rating || progPayload.programRating ||
      advPayload.recommendedRating || advPayload.rating || ''
    ).trim();
    const status = String(r.Status || '').trim();
    const stUp = status.toUpperCase();
    if (stUp === 'COMPLETED' || stUp === 'COMPLETE' || stUp === 'CLOSED' || stUp === 'ACKNOWLEDGED' || Boolean(r.Final_PDF_ID)) {
      completed++;
    } else if (stUp && stUp !== 'ON_LEAVE' && stUp !== 'EXEMPT') {
      inProgress++;
    }
    if (rating) {
      byRating[rating] = (byRating[rating] || 0) + 1;
    }
    const pdfId = String(r.Final_PDF_ID || '').trim();
    return {
      cycle: String(r.Cycle || '').trim(),
      type: String(r.Type || 'ANNUAL').trim(),
      status: status,
      rating: rating,
      dueDate: String(r.Due_Date || '').trim(),
      updatedAt: String(r.Updated_At || '').trim(),
      finalPdfUrl: pdfId ? ('https://drive.google.com/file/d/' + pdfId + '/view') : ''
    };
  }).sort(function (a, b) {
    return String(b.cycle).localeCompare(String(a.cycle));
  });

  return {
    summaryCounts: {
      total: items.length,
      completed: completed,
      inProgress: inProgress,
      byRating: byRating
    },
    items: items
  };
}

function cycleFromQuarterTerm_(term) {
  const s = String(term || '').trim();
  const m = s.match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})$/i);
  if (!m) return null;
  const q = m[1].toUpperCase();
  const yr = m[2].length === 2 ? parseInt('20' + m[2], 10) : parseInt(m[2], 10);
  if (/^(AU|FA)/.test(q)) return { cycleId: yr + '-' + String(yr + 1).slice(-2), qKey: 'au' };
  if (/^(WI|WT)/.test(q)) return { cycleId: (yr - 1) + '-' + String(yr).slice(-2), qKey: 'wi' };
  if (/^SP/.test(q)) return { cycleId: (yr - 1) + '-' + String(yr).slice(-2), qKey: 'sp' };
  return null;
}

/**
 * Pure helper: build a multi-year Cycle x (AU / WI / SP) timeline aligning
 * guaranteed funding quarters against TA assignments, prior TA history, and
 * linked TA Evaluation / Timesheet / Job Description records.
 */
function buildFundingTeachingTimeline_(ledgerRows, applications, assignments, priorHistory, taEvaluations) {
  const byCycle = {};

  function emptyCell() {
    return {
      funded: false,
      fundingType: '',
      taughtCourse: '',
      status: '',
      evalPdfUrl: '',
      evalStatus: '',
      timesheetUrl: '',
      timesheetUploaded: false,
      jobDescPdfUrl: ''
    };
  }

  function ensureCycle(cycleId) {
    const cid = String(cycleId || '').trim();
    if (!cid) return null;
    if (!byCycle[cid]) {
      byCycle[cid] = {
        cycleId: cid,
        au: emptyCell(),
        wi: emptyCell(),
        sp: emptyCell()
      };
    }
    return byCycle[cid];
  }

  (ledgerRows || []).forEach(function (lr) {
    const row = ensureCycle(lr.Cycle_ID);
    if (!row) return;
    const fType = String(lr.Funding_Type || 'TA').trim();
    if (String(lr.Funded_AU || '').toUpperCase() === 'YES') { row.au.funded = true; row.au.fundingType = fType; }
    if (String(lr.Funded_WI || '').toUpperCase() === 'YES') { row.wi.funded = true; row.wi.fundingType = fType; }
    if (String(lr.Funded_SP || '').toUpperCase() === 'YES') { row.sp.funded = true; row.sp.fundingType = fType; }
  });

  (applications || []).forEach(function (app) {
    const row = ensureCycle(app.Cycle_ID);
    if (!row) return;
    const flags = typeof effectiveFundedFlags_ === 'function'
      ? effectiveFundedFlags_(app)
      : {
          AU: String(app.Verified_Funded_AU || app.Self_Funded_AU || '').toUpperCase() === 'YES',
          WI: String(app.Verified_Funded_WI || app.Self_Funded_WI || '').toUpperCase() === 'YES',
          SP: String(app.Verified_Funded_SP || app.Self_Funded_SP || '').toUpperCase() === 'YES'
        };
    if (flags.AU) row.au.funded = true;
    if (flags.WI) row.wi.funded = true;
    if (flags.SP) row.sp.funded = true;
  });

  (priorHistory || []).forEach(function (h) {
    const parsed = cycleFromQuarterTerm_(h.Quarter);
    if (!parsed) return;
    const row = ensureCycle(parsed.cycleId);
    if (!row) return;
    const cell = row[parsed.qKey];
    if (!cell.taughtCourse) {
      cell.taughtCourse = String(h.Course_Code || '').trim();
      cell.status = 'COMPLETED';
    }
  });

  (assignments || []).forEach(function (a) {
    const parsed = cycleFromQuarterTerm_(a.Quarter);
    const cid = String(a.Cycle_ID || (parsed && parsed.cycleId) || '').trim();
    const qk = parsed ? parsed.qKey : (
      /^AU/i.test(String(a.Quarter || '')) ? 'au' :
      /^WI/i.test(String(a.Quarter || '')) ? 'wi' :
      /^SP/i.test(String(a.Quarter || '')) ? 'sp' : ''
    );
    if (!cid || !qk) return;
    const row = ensureCycle(cid);
    if (!row) return;
    const cell = row[qk];
    if (String(a.Guaranteed_Funding_Quarter || '').toUpperCase() === 'YES') cell.funded = true;
    const st = String(a.Assignment_Status || 'PROPOSED').toUpperCase().trim();
    if (!cell.taughtCourse || st !== 'DECLINED') {
      cell.taughtCourse = String(a.Course_Code || '').trim();
      cell.status = st;
      if (a.Timesheet_URL) cell.timesheetUrl = String(a.Timesheet_URL).trim();
      if (a.Job_Desc_PDF_URL) cell.jobDescPdfUrl = String(a.Job_Desc_PDF_URL).trim();
      if (a.Eval_PDF_URL) cell.evalPdfUrl = String(a.Eval_PDF_URL).trim();
      if (a.Eval_Status) cell.evalStatus = String(a.Eval_Status).trim();
      if (String(a.Eval_Timesheet_Uploaded || '').toUpperCase() === 'YES') cell.timesheetUploaded = true;
    }
  });

  (taEvaluations || []).forEach(function (ev) {
    const parsed = cycleFromQuarterTerm_(ev.Term || ev.term);
    if (!parsed) return;
    const row = ensureCycle(parsed.cycleId);
    if (!row) return;
    const cell = row[parsed.qKey];
    const evCourse = String(ev.Course_Code || ev.courseCode || '').trim();
    const evPdf = String(ev.Final_PDF_Link || ev.finalPdfLink || '').trim();
    const evStatus = String(ev.Status || ev.status || '').trim();
    const evTs = Boolean(ev._timesheetUploaded || ev.timesheetUploaded);
    if (!cell.taughtCourse && evCourse) {
      cell.taughtCourse = evCourse;
      if (!cell.status) cell.status = 'COMPLETED';
    }
    if (evPdf && !cell.evalPdfUrl) cell.evalPdfUrl = evPdf;
    if (evStatus && !cell.evalStatus) cell.evalStatus = evStatus;
    if (evTs) cell.timesheetUploaded = true;
  });

  return Object.keys(byCycle).sort().map(function (k) { return byCycle[k]; });
}

function resolveEmailListToNames_(emailStr, instNameByEmail) {
  const emails = String(emailStr || '').split(/[,;]+/).map(function (e) { return e.trim().toLowerCase(); }).filter(Boolean);
  return emails.map(function (em) {
    return (instNameByEmail && instNameByEmail[em]) || em;
  });
}

function driveViewUrl_(fileId) {
  const fid = String(fileId || '').trim();
  return fid ? ('https://drive.google.com/file/d/' + fid + '/view') : '';
}

function normalizeMyGradQuarterCode_(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  const m = s.match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})$/i);
  if (!m) return '';
  const q = m[1].toUpperCase();
  const yr = m[2].length === 2 ? ('20' + m[2]) : m[2];
  const prefix = /^(AU|FA)/.test(q) ? 'AUT' : /^(WI|WT)/.test(q) ? 'WIN' : /^SP/.test(q) ? 'SPR' : 'SUM';
  return prefix + yr;
}

function quarterOrderForLeave_(qCode) {
  const norm = normalizeMyGradQuarterCode_(qCode);
  if (!norm) return -1;
  const yr = parseInt(norm.slice(3), 10);
  const idxMap = { WIN: 0, SPR: 1, SUM: 2, AUT: 3 };
  return isNaN(yr) || idxMap[norm.slice(0, 3)] === undefined ? -1 : (yr * 4 + idxMap[norm.slice(0, 3)]);
}

function currentUwQuarterCode_(todayIso) {
  const iso = todayIso
    ? (todayIso instanceof Date ? todayIso.toISOString().slice(0, 10) : String(todayIso).trim().slice(0, 10))
    : new Date().toISOString().slice(0, 10);
  if (typeof computeAcademicQuarterStatus_ === 'function') {
    try {
      const cal = computeAcademicQuarterStatus_(iso, null);
      if (cal && cal.quarterCode) {
        const norm = normalizeMyGradQuarterCode_(cal.quarterCode);
        if (norm) return norm;
      }
    } catch (e) {}
  }
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dt = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : new Date();
  const y = dt.getUTCFullYear();
  const mo = dt.getUTCMonth() + 1;
  if (mo <= 3) return 'WIN' + y;
  if (mo <= 6) return 'SPR' + y;
  if (mo <= 8) return 'SUM' + y;
  return 'AUT' + y;
}

/**
 * Pure helper (Wave J1): evaluate whether a student is currently on approved leave,
 * previously took leave, or is active, based on Graduate Review status and MyGrad Leave_Ends.
 */
function evaluateStudentLeaveStatus_(statusStr, leaveEndsStr, todayIso) {
  const st = String(statusStr || '').trim();
  const rawLeave = String(leaveEndsStr || '').trim();
  const normLeave = normalizeMyGradQuarterCode_(rawLeave) || rawLeave;
  const leaveOrd = quarterOrderForLeave_(normLeave);
  const curOrd = quarterOrderForLeave_(currentUwQuarterCode_(todayIso));
  const statusIndicatesLeave = /ON[_\s-]*LEAVE|\bLEAVE\b/i.test(st);
  const leaveIsCurrentOrFuture = leaveOrd !== -1 && curOrd !== -1 && leaveOrd >= curOrd;
  const isOnApprovedLeave = Boolean(statusIndicatesLeave || leaveIsCurrentOrFuture);

  let leaveState = 'ACTIVE';
  let leaveLabel = 'Active (not on leave)';
  if (isOnApprovedLeave) {
    leaveState = 'ON_LEAVE';
    leaveLabel = normLeave ? ('On Approved Leave (ends ' + normLeave + ')') : 'On Approved Leave';
  } else if (normLeave) {
    leaveState = 'PRIOR_LEAVE';
    leaveLabel = 'Prior leave ended ' + normLeave;
  }

  return {
    isOnApprovedLeave: isOnApprovedLeave,
    leaveEnds: normLeave,
    leaveState: leaveState,
    leaveLabel: leaveLabel
  };
}

/**
 * Pure helper (Wave J1): extract latest `__MYGRAD_SNAPSHOT__` JSON payload
 * for a student from `Student_Transcript_Prefill`.
 */
function parseMyGradSnapshotRow_(prefillRows) {
  const snaps = (prefillRows || []).filter(function (p) {
    return String(p.Criterion_ID || '').trim() === '__MYGRAD_SNAPSHOT__' ||
      String(p.Prefill_Mode || '').trim().toUpperCase() === 'MYGRAD_SNAPSHOT';
  });
  if (!snaps.length) return { found: false, syncedAt: '' };
  snaps.sort(function (a, b) { return String(a.Synced_At || '').localeCompare(String(b.Synced_At || '')); });
  const latest = snaps[snaps.length - 1];
  let parsed = {};
  try {
    parsed = JSON.parse(String(latest.Evidence_Text || '{}'));
    if (!parsed || typeof parsed !== 'object') parsed = {};
  } catch (e) {
    parsed = {};
  }
  return Object.assign({ found: true, syncedAt: String(latest.Synced_At || '').trim() }, parsed);
}

/**
 * Pure helper (Wave J1): parse Graduate Review `Courses_JSON` safely while
 * stripping raw numeric grades for privacy.
 */
function parseGradCoursesSafe_(coursesJson) {
  if (!coursesJson) return [];
  let arr = coursesJson;
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr); } catch (e) { return []; }
  }
  if (!Array.isArray(arr)) return [];
  return arr.map(function (c) {
    if (!c || typeof c !== 'object') return null;
    const course = String(c.course || c.Course || c.courseCode || c.Course_Code || '').trim();
    if (!course) return null;
    return {
      quarter: String(c.quarter || c.Quarter || '').trim(),
      course: course,
      title: String(c.title || c.Title || '').trim(),
      credits: c.credits != null ? String(c.credits).trim() : (c.Credits != null ? String(c.Credits).trim() : '')
    };
  }).filter(Boolean);
}

/**
 * Pure aggregator for the Unified Per-Student Profile (?view=student-profile).
 * Combines Offers_History, Assignments, Student_TA_History, Applications,
 * Student_Funding_Ledger, Application_Eligibility, TA Evaluation System feedback,
 * and non-confidential Graduate Review records (Students, Instructors, Reviews,
 * Course_Feedback, Feedback_Records). Strictly never reads Confidential.
 */
function aggregateStudentProfile_(studentEmail, datasets) {
  const ds = datasets || {};
  const target = String(studentEmail || '').trim().toLowerCase();
  const apps = (ds.applications || []).filter(function (a) {
    return String(a.Student_Email || '').trim().toLowerCase() === target;
  });
  const offers = (ds.offers || []).filter(function (o) {
    return String(o.Student_Email || '').trim().toLowerCase() === target;
  });
  const assignments = (ds.assignments || []).filter(function (a) {
    return String(a.TA_Email || '').trim().toLowerCase() === target;
  });
  const history = (ds.priorHistory || []).filter(function (h) {
    return String(h.Student_Email || '').trim().toLowerCase() === target;
  });
  const taEvals = (ds.taEvaluations || []).filter(function (e) {
    return String(e.TA_Email || '').trim().toLowerCase() === target;
  });
  const ledgerRows = (ds.fundingLedger || []).filter(function (l) {
    return String(l.Student_Email || '').trim().toLowerCase() === target;
  });
  const incomingMatch = (ds.incomingStudents || []).find(function (inc) {
    return String(inc.Email_Or_Pending_ID || '').trim().toLowerCase() === target;
  }) || null;
  const prefillRows = (ds.transcriptPrefill || []).filter(function (p) {
    return String(p.Student_Email || '').trim().toLowerCase() === target;
  });
  const gradStudent = (ds.gradStudents || []).find(function (s) {
    return String(s.Email || '').trim().toLowerCase() === target;
  }) || null;
  const gradReviews = (ds.gradReviews || []).filter(function (r) {
    return String(r.Student_Email || '').trim().toLowerCase() === target;
  });
  const gradCourseFeedback = (ds.gradCourseFeedback || []).filter(function (cf) {
    return String(cf.Student_Email || '').trim().toLowerCase() === target;
  });
  const gradFeedbackRecords = (ds.gradFeedbackRecords || []).filter(function (fr) {
    return String(fr.Student_Email || '').trim().toLowerCase() === target;
  });

  const instNameByEmail = {};
  (ds.gradInstructors || []).forEach(function (inst) {
    const em = String(inst.Email || '').trim().toLowerCase();
    const nm = String(inst.TS_Name || inst.Name || '').trim();
    if (em && nm) instNameByEmail[em] = nm;
  });

  const courseTitles = buildCourseTitlesMap_(ds.courses || []);

  const offerStats = {
    made: offers.length,
    accepted: offers.filter(function (o) { return String(o.Response_Status).toUpperCase() === 'ACCEPTED'; }).length,
    declined: offers.filter(function (o) { return String(o.Response_Status).toUpperCase() === 'DECLINED'; }).length,
    pending: offers.filter(function (o) { return String(o.Response_Status).toUpperCase() === 'PENDING'; }).length
  };

  const latestApp = apps.length ? apps[apps.length - 1] : null;
  const latestAppElig = latestApp
    ? (ds.applicationEligibility || []).filter(function (e) {
        return String(e.Application_ID || '').trim() === String(latestApp.Application_ID || '').trim();
      })
    : [];

  const studentName = (latestApp ? (String(latestApp.First_Name || '') + ' ' + String(latestApp.Last_Name || '')).trim() : '') ||
    (incomingMatch ? (String(incomingMatch.First_Name || '') + ' ' + String(incomingMatch.Last_Name || '')).trim() : '') ||
    (gradStudent && String(gradStudent.Name || '').trim()) ||
    (assignments[0] && assignments[0].TA_Name) ||
    (history[0] && history[0].Student_Name) ||
    target;

  const mygradId = String(
    (prefillRows.find(function (p) { return String(p.MyGrad_ID || '').trim(); }) || {}).MyGrad_ID ||
    (incomingMatch && incomingMatch.MyGrad_ID) ||
    (gradStudent && (gradStudent.MyGrad_ID || gradStudent.SystemKey)) ||
    ''
  ).trim();
  const mygradDetailUrl = mygradId
    ? ('https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=' + encodeURIComponent(mygradId))
    : '';
  const mygradTranscriptUrl = mygradId
    ? ('https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/transcript?id=' + encodeURIComponent(mygradId))
    : '';
  const mygradCommitteeUrl = mygradId
    ? ('https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/committee?id=' + encodeURIComponent(mygradId))
    : '';
  const mygradRequestsUrl = mygradId
    ? ('https://webappssecure.grad.uw.edu/mgp-dept/stu/request/threshold.aspx?id=' + encodeURIComponent(mygradId) + '&ORG=14&destination=https://webappssecure.grad.uw.edu/mgp-dept/stu/request/list.aspx')
    : '';
  const mygradMastersUrl = mygradId
    ? ('https://webappssecure.grad.uw.edu/mgp-dept/stu/request/threshold.aspx?id=' + encodeURIComponent(mygradId) + '&ORG=14&destination=https://webappssecure.grad.uw.edu/mgp-dept/stu/master/list.aspx')
    : '';
  const mygradListUrl = (typeof CONFIG !== 'undefined' && CONFIG.MYGRAD_STUDENT_LIST_URL) ||
    'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14';
  const appUrl = (typeof getAppUrl_ === 'function')
    ? getAppUrl_()
    : String((typeof CONFIG !== 'undefined' && CONFIG.APP_URL) || '').replace(/\/+$/, '');

  const mgSnap = parseMyGradSnapshotRow_(prefillRows);
  const rawCurCreds = mgSnap.currentCredits !== undefined && mgSnap.currentCredits !== null
    ? String(mgSnap.currentCredits).trim()
    : '';
  const currentCreditsVal = (rawCurCreds !== '' && !isNaN(Number(rawCurCreds))) ? Number(rawCurCreds) : rawCurCreds;
  const aseCreditEligibility = currentCreditsVal !== '' && !isNaN(Number(currentCreditsVal))
    ? (Number(currentCreditsVal) < 10 ? 'Below 10-credit ASE TA minimum' : 'Meets 10-credit ASE minimum')
    : '';
  const resolvedEntryQtr = String(
    (gradStudent && gradStudent.Entry_Quarter) ||
    mgSnap.entryQuarter ||
    (incomingMatch && incomingMatch.Entry_Quarter) ||
    ''
  ).trim();
  const resolvedLeaveEnds = String(
    (gradStudent && gradStudent.Leave_Ends) ||
    mgSnap.leaveEnds ||
    ''
  ).trim();
  const resolvedStatus = gradStudent
    ? String(gradStudent.Status || 'ACTIVE').trim()
    : (incomingMatch ? 'INCOMING' : (mgSnap.found ? 'ACTIVE' : ''));
  const leaveStatus = evaluateStudentLeaveStatus_(resolvedStatus, resolvedLeaveEnds, ds.nowDate);
  const resolvedProgram = String(
    (gradStudent && gradStudent.Program) ||
    (incomingMatch && incomingMatch.Program) ||
    (latestApp && latestApp.Program) ||
    mgSnap.degLevel ||
    ''
  ).trim();

  const gradRecord = gradStudent ? {
    found: true,
    status: resolvedStatus,
    leaveEnds: leaveStatus.leaveEnds || resolvedLeaveEnds,
    leaveStatus: leaveStatus,
    program: String(gradStudent.Program || '').trim(),
    degLevel: String(mgSnap.degLevel || gradStudent.Program || '').trim(),
    subfield: String(gradStudent.Subfield || '').trim(),
    entryQuarter: resolvedEntryQtr,
    yearsInProgram: computeYearsInProgram_(resolvedEntryQtr, ds.nowDate),
    gpa: gradStudent.GPA !== undefined && gradStudent.GPA !== null && String(gradStudent.GPA).trim() !== ''
      ? String(gradStudent.GPA).trim()
      : String(mgSnap.gpa || '').trim(),
    currentCredits: currentCreditsVal,
    aseCreditEligibility: aseCreditEligibility,
    mygradAdvisorChair: String(mgSnap.advisorChair || '').trim(),
    advisorEmails: String(gradStudent.Advisor_Emails || '').trim(),
    advisorNames: resolveEmailListToNames_(gradStudent.Advisor_Emails, instNameByEmail),
    chairEmail: String(gradStudent.Chair_Email || '').trim(),
    chairName: resolveEmailListToNames_(gradStudent.Chair_Email, instNameByEmail)[0] || '',
    gsrEmail: String(gradStudent.GSR_Email || '').trim(),
    gsrName: resolveEmailListToNames_(gradStudent.GSR_Email, instNameByEmail)[0] || '',
    uwDegrees: String(gradStudent.UW_Degrees || mgSnap.uwDegrees || '').trim(),
    hasAdvisor: String(gradStudent.Has_Advisor || mgSnap.hasAdvisor || '').trim(),
    hasDocComm: String(gradStudent.Has_Doc_Comm || mgSnap.hasDocComm || '').trim(),
    hasMastersComm: String(gradStudent.Has_Masters_Comm || mgSnap.hasMastersComm || '').trim(),
    hasReadingComm: String(gradStudent.Has_Reading_Comm || mgSnap.hasReadingComm || '').trim(),
    candidacyDate: String(gradStudent.Candidacy_Date || mgSnap.candidacyDate || '').trim(),
    anth800Credits: Number(gradStudent.ANTH800_Credits || mgSnap.anth800Credits || 0),
    recentCourses: parseGradCoursesSafe_(gradStudent.Courses_JSON),
    mygradSnapshotSyncedAt: mgSnap.syncedAt || '',
    updatedAt: String(gradStudent.Updated_At || '').trim()
  } : {
    found: false,
    status: resolvedStatus,
    leaveEnds: leaveStatus.leaveEnds || resolvedLeaveEnds,
    leaveStatus: leaveStatus,
    program: resolvedProgram,
    degLevel: String(mgSnap.degLevel || resolvedProgram || '').trim(),
    subfield: (incomingMatch && incomingMatch.Subfield) || (latestApp && latestApp.Subfield) || '',
    entryQuarter: resolvedEntryQtr,
    yearsInProgram: computeYearsInProgram_(resolvedEntryQtr, ds.nowDate),
    gpa: String(mgSnap.gpa || '').trim(),
    currentCredits: currentCreditsVal,
    aseCreditEligibility: aseCreditEligibility,
    mygradAdvisorChair: String(mgSnap.advisorChair || '').trim(),
    advisorEmails: '',
    advisorNames: [],
    chairEmail: '',
    chairName: '',
    gsrEmail: '',
    gsrName: '',
    uwDegrees: String(mgSnap.uwDegrees || '').trim(),
    hasAdvisor: String(mgSnap.hasAdvisor || '').trim(),
    hasDocComm: String(mgSnap.hasDocComm || '').trim(),
    hasMastersComm: String(mgSnap.hasMastersComm || '').trim(),
    hasReadingComm: String(mgSnap.hasReadingComm || '').trim(),
    candidacyDate: String(mgSnap.candidacyDate || '').trim(),
    anth800Credits: Number(mgSnap.anth800Credits || 0),
    recentCourses: [],
    mygradSnapshotSyncedAt: mgSnap.syncedAt || '',
    updatedAt: ''
  };

  const firstOeaId = latestApp ? (String(latestApp.OEA_File_IDs || '').split(/[\s,]+/).filter(Boolean)[0] || '') : '';
  const eligibility = {
    academicAlert: latestApp ? String(latestApp.Academic_Alert || 'NO').trim() : 'NO',
    teachingUwStatus: latestApp ? String(latestApp.Teaching_UW_Status || '').trim() : '',
    availAU: latestApp ? String(latestApp.Avail_AU || '').trim() : '',
    availWI: latestApp ? String(latestApp.Avail_WI || '').trim() : '',
    availSP: latestApp ? String(latestApp.Avail_SP || '').trim() : '',
    additionalDetails: latestApp ? String(latestApp.Additional_Details || '').trim() : '',
    fundingExceptionNote: latestApp ? String(latestApp.Funding_Exception_Note || '').trim() : '',
    cvUrl: latestApp ? driveViewUrl_(latestApp.CV_File_ID) : '',
    transcriptUrl: latestApp ? driveViewUrl_(latestApp.Transcript_File_ID) : '',
    oeaPdfUrl: driveViewUrl_(firstOeaId),
    checkedCriteriaCount: latestAppElig.length,
    qualifiedCourses: resolveQualifiedCoursesForStudent_(latestAppElig, ds.courseCriteriaMap || [], courseTitles, history)
  };

  const fundingLedger = ledgerRows.map(function (l) {
    const fSp = String(l.Funded_SP || '').toUpperCase() === 'YES';
    const fid = String(l.Archive_File_ID || l.Original_Legacy_File_ID || '').trim();
    return {
      cycleId: String(l.Cycle_ID || '').trim(),
      fundingType: String(l.Funding_Type || 'TA').trim(),
      fundedAU: String(l.Funded_AU || '').toUpperCase() === 'YES',
      fundedWI: String(l.Funded_WI || '').toUpperCase() === 'YES',
      fundedSP: fSp,
      fundedSp: fSp,
      verificationStatus: String(l.Verification_Status || '').trim(),
      excerpt: String(l.Parsed_Excerpt || '').trim(),
      fileUrl: driveViewUrl_(fid)
    };
  }).sort(function (a, b) {
    return String(a.cycleId).localeCompare(String(b.cycleId));
  });

  const annualReviews = summarizeAnnualReviews_(gradReviews);

  const quarterlyCourseReviews = {
    items: gradCourseFeedback.map(function (cf) {
      const cc = String(cf.Course || '').trim();
      const normCc = normProfileCourseKey_(cc);
      return {
        quarter: String(cf.Quarter || '').trim(),
        courseCode: cc,
        courseTitle: courseTitles[cc] || courseTitles[normCc] || '',
        instructorNames: String(cf.Instructor_Names || '').trim(),
        ratingWritten: String(cf.Rating_Written || '').trim(),
        ratingDiscussion: String(cf.Rating_Discussion || '').trim(),
        ratingLiterature: String(cf.Rating_Literature || '').trim(),
        strength: String(cf.Strength || '').trim(),
        nextStep: String(cf.Next_Step || '').trim(),
        followupFlag: String(cf.Followup_Flag || '').toUpperCase() === 'TRUE' || String(cf.Followup_Flag || '').toUpperCase() === 'YES',
        status: String(cf.Status || '').trim()
      };
    }),
    feedbackRecordPdfs: gradFeedbackRecords.map(function (fr) {
      return {
        year: String(fr.Feedback_Year || '').trim(),
        coverage: String(fr.Coverage || '').trim(),
        pdfUrl: driveViewUrl_(fr.PDF_File_ID)
      };
    })
  };

  const fundingTeachingTimeline = buildFundingTeachingTimeline_(ledgerRows, apps, assignments, history, taEvals);

  return {
    appUrl: appUrl,
    studentEmail: target,
    studentName: studentName,
    program: (latestApp && latestApp.Program) || (gradRecord.program) || (history[0] && history[0].Program) || '',
    seniority: (latestApp && latestApp.Seniority) || '',
    oeaMeanAcm: latestApp ? latestApp.OEA_Mean_ACM : '',
    fundingSummary: latestApp ? {
      status: latestApp.Funding_Verification_Status || 'NONE',
      snippet: latestApp.Funding_Letter_Snippet || '',
      fileUrl: driveViewUrl_(latestApp.Funding_Letter_File_ID),
      effectiveQuarters: effectiveFundedFlags_(latestApp)
    } : null,
    offerStats: offerStats,
    offers: offers,
    assignments: assignments,
    priorHistory: history,
    taEvaluations: taEvals.map(function (ev) {
      return {
        evaluationId: ev.Evaluation_ID || '',
        term: ev.Term || '',
        courseCode: ev.Course_Code || '',
        profName: ev.Prof_Name || '',
        status: ev.Status || '',
        timesheetUploaded: Boolean(ev._timesheetUploaded),
        finalPdfLink: ev.Final_PDF_Link || ''
      };
    }),
    courseTitles: courseTitles,
    mygradId: mygradId,
    mygradDetailUrl: mygradDetailUrl,
    mygradTranscriptUrl: mygradTranscriptUrl,
    mygradCommitteeUrl: mygradCommitteeUrl,
    mygradRequestsUrl: mygradRequestsUrl,
    mygradMastersUrl: mygradMastersUrl,
    mygradListUrl: mygradListUrl,
    gradRecord: gradRecord,
    eligibility: eligibility,
    fundingLedger: fundingLedger,
    annualReviews: annualReviews,
    quarterlyCourseReviews: quarterlyCourseReviews,
    fundingTeachingTimeline: fundingTeachingTimeline
  };
}

/**
 * Read strictly non-confidential Graduate Review tabs ONLY:
 * `Students`, `Instructors`, `Reviews`, `Course_Feedback`, `Feedback_Records`.
 * Never opens `Confidential` or the separate confidential spreadsheet.
 */
function readGradReviewPublicTables_() {
  const out = {
    gradStudents: [],
    gradInstructors: [],
    gradReviews: [],
    gradCourseFeedback: [],
    gradFeedbackRecords: []
  };
  try {
    const settings = getSettings_();
    const ss = SpreadsheetApp.openById(settings.GRAD_REVIEW_SPREADSHEET_ID);
    const tabMap = [
      { key: 'gradStudents', name: settings.GRAD_REVIEW_STUDENTS_SHEET || 'Students' },
      { key: 'gradInstructors', name: 'Instructors' },
      { key: 'gradReviews', name: 'Reviews' },
      { key: 'gradCourseFeedback', name: 'Course_Feedback' },
      { key: 'gradFeedbackRecords', name: 'Feedback_Records' }
    ];
    tabMap.forEach(function (entry) {
      const sh = ss.getSheetByName(entry.name);
      if (!sh || sh.getLastRow() < 2) return;
      const data = sh.getDataRange().getValues();
      const headers = data.shift().map(function (h) { return String(h || '').trim(); });
      out[entry.key] = data.map(function (r) {
        const obj = {};
        headers.forEach(function (h, i) {
          if (!h) return;
          obj[h] = r[i] instanceof Date ? r[i].toISOString() : r[i];
        });
        return obj;
      });
    });
  } catch (e) {}
  return out;
}

function getUnifiedStudentProfile(studentEmail) {
  assertAdmin_();
  const gradTables = readGradReviewPublicTables_();
  return aggregateStudentProfile_(studentEmail, {
    applications: readTabObjects_(CONFIG.TABS.APPLICATIONS),
    applicationEligibility: readTabObjects_(CONFIG.TABS.APPLICATION_ELIGIBILITY),
    courseCriteriaMap: readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP),
    courses: readTabObjects_(CONFIG.TABS.COURSES),
    fundingLedger: readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER),
    transcriptPrefill: readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL),
    incomingStudents: readTabObjects_(CONFIG.TABS.INCOMING_STUDENTS),
    offers: readTabObjects_(CONFIG.TABS.OFFERS_HISTORY),
    assignments: readTabObjects_(CONFIG.TABS.ASSIGNMENTS),
    priorHistory: readTabObjects_(CONFIG.TABS.STUDENT_TA_HISTORY),
    taEvaluations: readExternalTaEvaluations_(),
    gradStudents: gradTables.gradStudents,
    gradInstructors: gradTables.gradInstructors,
    gradReviews: gradTables.gradReviews,
    gradCourseFeedback: gradTables.gradCourseFeedback,
    gradFeedbackRecords: gradTables.gradFeedbackRecords
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeTermForEval_,
    evaluateStudentLeaveStatus_,
    parseMyGradSnapshotRow_,
    parseGradCoursesSafe_,
    aggregateStudentProfile_,
    syncTaEvaluationsBack_,
    assertCanPushToTaEvaluations_,
    buildCourseTitlesMap_,
    computeYearsInProgram_,
    resolveQualifiedCoursesForStudent_,
    summarizeAnnualReviews_,
    buildFundingTeachingTimeline_
  };
}
