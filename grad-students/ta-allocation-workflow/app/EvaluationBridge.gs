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
    throw new Error('Not available in Safe Mode or a test academic year: assignments cannot be pushed to the live TA Evaluation spreadsheet.');
  }
}

function normEvalCourseKey_(code) {
  return typeof normCodeKey_ === 'function'
    ? normCodeKey_(code)
    : String(code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function pushQuarterToTaEvaluations(quarterInput) {
  const actor = assertAdmin_();
  const targetTerm = normalizeTermForEval_(quarterInput);
  if (!targetTerm) throw new Error('Specify a quarter such as "Autumn 2027" or "WIN28".');

  const settings = getSettings_();
  const activeCycle = getActiveCycleRow_();
  assertCanPushToTaEvaluations_(settings, activeCycle);
  const activeCycleId = String((activeCycle && activeCycle.Cycle_ID) || settings.ACTIVE_CYCLE_ID || '').trim();

  const evalSs = SpreadsheetApp.openById(settings.TA_EVAL_SPREADSHEET_ID);
  const evalSh = evalSs.getSheetByName(settings.TA_EVAL_SHEET_NAME);
  if (!evalSh) throw new Error('Could not open the evaluations sheet in the TA Evaluation spreadsheet.');

  const evalData = evalSh.getDataRange().getValues();
  const evalHeaders = evalData[0].map(function (h) { return String(h || '').trim(); });
  const existingKeys = new Set();
  for (let i = 1; i < evalData.length; i++) {
    const k = [
      normalizeTermForEval_(evalData[i][evalHeaders.indexOf('Term')]),
      normEvalCourseKey_(evalData[i][evalHeaders.indexOf('Course_Code')]),
      String(evalData[i][evalHeaders.indexOf('TA_Email')] || '').trim().toLowerCase()
    ].join('|');
    existingKeys.add(k);
  }

  const activeStatuses = ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE'];
  const proposedStatuses = ['PROPOSED', 'READY_TO_NOTIFY', 'CHANGE_PENDING'];
  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const cycleQuarterRows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
    return String(a.Cycle_ID || '').trim() === activeCycleId &&
      normalizeTermForEval_(a.Quarter) === targetTerm;
  });

  let proposedNotActiveCount = 0;
  let missingEmailCount = 0;
  const missingEmailCourses = [];
  const assignments = [];

  cycleQuarterRows.forEach(function (a) {
    const st = String(a.Assignment_Status || '').toUpperCase().trim();
    if (proposedStatuses.indexOf(st) !== -1) {
      proposedNotActiveCount++;
      return;
    }
    if (activeStatuses.indexOf(st) === -1) return;
    const hasTa = String(a.TA_Email || '').trim() !== '';
    const hasInstr = String(a.Instructor_Email || '').trim() !== '';
    if (!hasTa || !hasInstr) {
      missingEmailCount++;
      const label = String(a.Course_Code || a.Assignment_ID || '').trim();
      if (label && missingEmailCourses.indexOf(label) === -1) missingEmailCourses.push(label);
      return;
    }
    assignments.push(a);
  });

  let pushed = 0;
  let skipped = 0;
  assignments.forEach(function (a) {
    const key = [targetTerm, normEvalCourseKey_(a.Course_Code), String(a.TA_Email).trim().toLowerCase()].join('|');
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

  logAudit_('PUSH_TO_TA_EVALUATIONS', 'Quarter', targetTerm, '', pushed + ' pushed', {
    cycleId: activeCycleId,
    skipped: skipped,
    missingEmailCount: missingEmailCount,
    proposedNotActiveCount: proposedNotActiveCount,
    actor: actor
  });
  return {
    term: targetTerm,
    cycleId: activeCycleId,
    pushed: pushed,
    skipped: skipped,
    missingEmailCount: missingEmailCount,
    missingEmailCourses: missingEmailCourses,
    proposedNotActiveCount: proposedNotActiveCount
  };
}

/**
 * Pure go-live readiness preflight check for pushing a quarter's assignments
 * to the live TA Evaluation System spreadsheet.
 */
function checkTaEvaluationGoLiveReadiness_(cycle, settings, assignments, externalEvalRows, quarterInput) {
  const c = cycle || {};
  const s = settings || {};
  const cycleId = String(c.Cycle_ID || s.ACTIVE_CYCLE_ID || '').trim();
  const targetTerm = normalizeTermForEval_(quarterInput || c.Quarter_AU || '');
  const isDryRunCycle = String(c.Status || '').trim().toUpperCase() === 'DRY_RUN' ||
    /-DRYRUN$/i.test(cycleId);
  const safeModeActive = typeof isSafeModeActive_ === 'function'
    ? Boolean(isSafeModeActive_(s, c))
    : (String(s.SAFE_MODE_EMAIL_ONLY || '').trim().toUpperCase() === 'TRUE' || isDryRunCycle);

  const activeStatuses = ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE'];
  const proposedStatuses = ['PROPOSED', 'READY_TO_NOTIFY', 'CHANGE_PENDING'];

  const liveKeySet = new Set();
  let alreadyInLiveEval = 0;
  let liveNotStartedCount = 0;
  (externalEvalRows || []).forEach(function (ev) {
    const evTerm = normalizeTermForEval_(ev.Term);
    if (targetTerm && evTerm !== targetTerm) return;
    alreadyInLiveEval++;
    if (String(ev.Status || '').trim().toUpperCase() === 'NOT_STARTED') {
      liveNotStartedCount++;
    }
    const k = [
      evTerm,
      normEvalCourseKey_(ev.Course_Code),
      String(ev.TA_Email || '').trim().toLowerCase()
    ].join('|');
    liveKeySet.add(k);
  });

  const quarterRows = (assignments || []).filter(function (a) {
    if (cycleId && String(a.Cycle_ID || '').trim() !== cycleId) return false;
    if (targetTerm && normalizeTermForEval_(a.Quarter) !== targetTerm) return false;
    return true;
  });

  let readyToPush = 0;
  let proposedCount = 0;
  let missingEmailCount = 0;

  quarterRows.forEach(function (a) {
    const st = String(a.Assignment_Status || '').toUpperCase().trim();
    if (proposedStatuses.indexOf(st) !== -1) {
      proposedCount++;
      return;
    }
    if (activeStatuses.indexOf(st) === -1) return;
    const taEmail = String(a.TA_Email || '').trim().toLowerCase();
    const instrEmail = String(a.Instructor_Email || '').trim().toLowerCase();
    if (!taEmail || !instrEmail) {
      missingEmailCount++;
      return;
    }
    const key = [targetTerm, normEvalCourseKey_(a.Course_Code), taEmail].join('|');
    if (!liveKeySet.has(key)) {
      readyToPush++;
    }
  });

  const blockers = [];
  const warnings = [];

  if (!targetTerm) {
    blockers.push('No target quarter specified for TA Evaluation push.');
  }
  if (safeModeActive) {
    blockers.push('Safe Mode is on, or this is a test academic year, so nothing can be pushed to the live TA Evaluation spreadsheet.');
  }
  if (isDryRunCycle) {
    blockers.push('Academic year ' + cycleId + ' is a test academic year. Switch to a live academic year before pushing.');
  }
  if (!String(s.TA_EVAL_SPREADSHEET_ID || '').trim()) {
    blockers.push('The TA Evaluation spreadsheet is not set up yet (setting TA_EVAL_SPREADSHEET_ID).');
  }
  if (targetTerm && quarterRows.length === 0 && alreadyInLiveEval === 0) {
    blockers.push('No assignments found for ' + targetTerm + (cycleId ? (' in academic year ' + cycleId) : '') + '.');
  } else if (targetTerm && readyToPush === 0 && alreadyInLiveEval === 0 && quarterRows.length > 0) {
    blockers.push('No assignments for ' + targetTerm + ' can be pushed yet. An assignment must be offered, accepted or active, and must have both the TA and the instructor email address.');
  }

  if (proposedCount > 0) {
    warnings.push(proposedCount + ' assignment(s) in ' + (targetTerm || 'this quarter') + ' are still proposed, ready to send or waiting on a change, and will not be pushed.');
  }
  if (missingEmailCount > 0) {
    warnings.push(missingEmailCount + ' active assignment(s) in ' + (targetTerm || 'this quarter') + ' are missing the TA or instructor email address and will be skipped.');
  }
  if (alreadyInLiveEval > 0 && readyToPush === 0) {
    warnings.push('All ' + alreadyInLiveEval + ' live evaluation(s) for ' + (targetTerm || 'this quarter') + ' have already been pushed to the TA Evaluation spreadsheet.');
  }

  return {
    ready: blockers.length === 0,
    targetTerm: targetTerm,
    cycleId: cycleId,
    blockers: blockers,
    warnings: warnings,
    counts: {
      totalInQuarter: quarterRows.length,
      readyToPush: readyToPush,
      proposedCount: proposedCount,
      missingEmailCount: missingEmailCount,
      alreadyInLiveEval: alreadyInLiveEval,
      liveNotStartedCount: liveNotStartedCount,
      safeModeActive: safeModeActive,
      isDryRunCycle: isDryRunCycle
    }
  };
}

function checkTaEvaluationGoLiveReadiness(quarterInput) {
  assertAdmin_();
  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const externalEvalRows = readExternalTaEvaluations_();
  return checkTaEvaluationGoLiveReadiness_(cycle, settings, assignments, externalEvalRows, quarterInput);
}

function readExternalTaEvaluations_() {
  const settings = getSettings_();
  const ssId = settings.TA_EVAL_SPREADSHEET_ID;
  const tabName = settings.TA_EVAL_SHEET_NAME;
  const enrichEvalRows = function (rows) {
    return (rows || []).map(function (obj) {
      if (obj && obj._timesheetUploaded !== undefined) return obj;
      let payload = {};
      try { payload = JSON.parse((obj && obj.Data_Payload) || '{}'); } catch (e) {}
      return Object.assign({}, obj, {
        _timesheetUploaded: Boolean(payload.timesheetFileId),
        _timesheetFileName: payload.timesheetFileName || ''
      });
    });
  };
  if (typeof uwGetExternalTabCache_ === 'function') {
    const cached = uwGetExternalTabCache_(ssId, tabName);
    if (cached) return enrichEvalRows(cached);
  }
  if (ssId && tabName && typeof uwLoadReadsPreload_ === 'function') {
    const tabsToPreload = [tabName];
    if (typeof TA_EVAL_SETTINGS_TAB_NAME_ !== 'undefined' && TA_EVAL_SETTINGS_TAB_NAME_ && TA_EVAL_SETTINGS_TAB_NAME_ !== tabName) {
      tabsToPreload.push(TA_EVAL_SETTINGS_TAB_NAME_);
    }
    uwLoadReadsPreload_(ssId, tabsToPreload, { label: 'TA Evaluations' });
    if (typeof uwGetExternalTabCache_ === 'function') {
      const preloaded = uwGetExternalTabCache_(ssId, tabName);
      if (preloaded) {
        const enriched = enrichEvalRows(preloaded);
        if (typeof uwSetExternalTabCache_ === 'function') uwSetExternalTabCache_(ssId, tabName, enriched);
        return enriched;
      }
    }
  }
  try {
    const ss = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(ssId, 'TA Evaluations') : SpreadsheetApp.openById(ssId));
    const sh = ss.getSheetByName(tabName);
    if (!sh || sh.getLastRow() < 2) {
      if (typeof uwSetExternalTabCache_ === 'function') uwSetExternalTabCache_(ssId, tabName, []);
      return [];
    }
    const data = sh.getDataRange().getValues();
    const headers = data.shift().map(function (h) { return String(h || '').trim(); });
    const rows = enrichEvalRows(data.map(function (r) {
      const obj = {};
      headers.forEach(function (h, i) { obj[h] = r[i]; });
      return obj;
    }));
    if (typeof uwSetExternalTabCache_ === 'function') uwSetExternalTabCache_(ssId, tabName, rows);
    return rows;
  } catch (e) {
    return [];
  }
}

/**
 * Internal sync helper callable from both admin UI and unattended time-driven
 * triggers (where Session.getActiveUser().getEmail() may be empty).
 * Optionally accepts preloaded TA_Evaluations rows to avoid duplicate reads,
 * and an options object `{ recordAudit, actor, source }`.
 */
function syncTaEvaluationsBack_(preloadedEvalRows, options) {
  const opts = options || {};
  const evalRows = Array.isArray(preloadedEvalRows) ? preloadedEvalRows : readExternalTaEvaluations_();
  const evalByKey = {};
  evalRows.forEach(function (ev) {
    const key = [
      normalizeTermForEval_(ev.Term),
      normEvalCourseKey_(ev.Course_Code),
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
      normEvalCourseKey_(a.Course_Code),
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

  if (synced > 0 && typeof clearAssignmentLifecycleSyncGate_ === 'function') {
    try { clearAssignmentLifecycleSyncGate_(); } catch (_) {}
  }

  const shouldAudit = opts.recordAudit === true ||
    (opts.recordAudit !== false && Array.isArray(preloadedEvalRows) && synced > 0);
  if (shouldAudit && typeof logAudit_ === 'function') {
    logAudit_('SYNC_TA_EVALUATIONS', 'Evaluations', 'TA_Evaluations', '', synced + ' synced', {
      actor: opts.actor || 'system-trigger',
      source: opts.source || (Array.isArray(preloadedEvalRows) ? 'trigger' : 'internal')
    });
  }

  return { synced: synced, evalByKey: evalByKey };
}

function syncTaEvaluationsBack() {
  const actor = assertAdmin_();
  const res = syncTaEvaluationsBack_(null, { recordAudit: false });
  if (typeof logAudit_ === 'function') {
    logAudit_('SYNC_TA_EVALUATIONS', 'Evaluations', 'TA_Evaluations', '', res.synced + ' synced', { actor: actor });
  }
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
  /* Check inactive / not-enrolled phrases BEFORE on-leave because MyGrad's
     "Enrolled last quarter, not enrolled or on-leave this quarter" contains "on-leave". */
  const isInactiveStatus = /inactive|not\s+(?:enrolled|registered)|enrolled\s+last\s+quarter|discontinued|graduated|withdrawn|dropped|\bleft\b|alumni/i.test(st);
  const statusIndicatesLeave = !isInactiveStatus && /ON[_\s-]*LEAVE|\bLEAVE\b/i.test(st);
  const leaveIsCurrentOrFuture = leaveOrd !== -1 && curOrd !== -1 && leaveOrd >= curOrd;
  const isOnApprovedLeave = Boolean(!isInactiveStatus && (statusIndicatesLeave || leaveIsCurrentOrFuture));

  let leaveState = 'ACTIVE';
  let leaveLabel = 'Active (not on leave)';
  if (isInactiveStatus) {
    leaveState = 'INACTIVE';
    leaveLabel = normLeave ? ('Inactive (prior leave ended ' + normLeave + ')') : 'Inactive (not enrolled or on leave)';
  } else if (isOnApprovedLeave) {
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
 * Pure helper (Wave Q2): strip <br>/<BR/> tags (converting to "; ") and any stray
 * HTML tags from MyGrad snapshot text fields.
 */
function stripMyGradHtml_(val) {
  return String(val == null ? '' : val)
    .replace(/<br\s*\/?>/gi, '; ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*;\s*(?:;\s*)*/g, '; ')
    .replace(/^;\s*|;\s*$/g, '')
    .trim();
}

/**
 * Pure helper (Wave J1 + Q2): extract latest `__MYGRAD_SNAPSHOT__` JSON payload
 * for a student from `Student_Transcript_Prefill`, sanitizing HTML tags cleanly.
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
  const cleaned = {};
  Object.keys(parsed).forEach(function (k) {
    const v = parsed[k];
    cleaned[k] = typeof v === 'string' ? stripMyGradHtml_(v) : v;
  });
  return Object.assign({ found: true, syncedAt: String(latest.Synced_At || '').trim() }, cleaned);
}

/**
 * Pure helper (Wave Q3): evaluate overdue milestone and excess time-in-program
 * red flags using UW Anthropology and UW Graduate School rules.
 */
function evaluateStudentMilestoneFlags_(gradRecord) {
  const rec = gradRecord || {};
  const flags = [];
  const isYesVal = function (v) {
    return v === true || /^(y|yes|true|1)$/i.test(String(v == null ? '' : v).trim());
  };
  const isNoVal = function (v) {
    return v === false || /^(n|no|false|0)$/i.test(String(v == null ? '' : v).trim());
  };

  const progStr = String(rec.program || rec.degLevel || '').trim();
  const degStr = String(rec.degLevel || rec.program || '').trim();
  const isPhd = /ph\.?d|doctor/i.test(progStr) || /ph\.?d|doctor/i.test(degStr);
  const isMaOnly = !isPhd && (/^m\.?a\.?\b|\bmaster/i.test(progStr) || /^m\.?a\.?\b|\bmaster/i.test(degStr));
  const years = (rec.yearsInProgram !== null && rec.yearsInProgram !== undefined && rec.yearsInProgram !== '' && !isNaN(Number(rec.yearsInProgram)))
    ? Number(rec.yearsInProgram)
    : null;
  const anth800 = (rec.anth800Credits !== null && rec.anth800Credits !== undefined && rec.anth800Credits !== '' && !isNaN(Number(rec.anth800Credits)))
    ? Number(rec.anth800Credits)
    : 0;

  if (anth800 > 27) {
    flags.push({
      code: 'EXCESS_ANTH800',
      severity: 'high',
      label: anth800 + ' / 27 ANTH 800 Credits',
      detail: 'Exceeds the 27-credit ANTH 800 dissertation requirement by ' + (anth800 - 27) + ' credit(s).'
    });
  }

  const advPlaceholderRe = /^(none|tbd|n\/?a|unassigned|null|-|—|not recorded)$/i;
  const isRealAdvVal = function (v) {
    const s = String(v == null ? '' : v).trim();
    return Boolean(s && !advPlaceholderRe.test(s));
  };
  const advisorNamesValid = Array.isArray(rec.advisorNames)
    ? rec.advisorNames.some(isRealAdvVal)
    : isRealAdvVal(rec.advisorNames);
  const hasAdvisorRecorded = Boolean(
    isRealAdvVal(rec.mygradAdvisorChair) ||
    isRealAdvVal(rec.advisorEmails) ||
    isRealAdvVal(rec.chairName) ||
    isRealAdvVal(rec.chairEmail) ||
    advisorNamesValid
  );
  if (!isYesVal(rec.hasAdvisor) && !hasAdvisorRecorded) {
    flags.push({
      code: 'NO_ADVISOR',
      severity: 'high',
      label: 'No Advisor Recorded',
      detail: 'No faculty advisor or chair is recorded in MyGrad or Graduate Review.'
    });
  }

  const disbandedCommRe = /disband|dissolv|inactive|terminat|expired/i;
  const rawDocCommStr = String(rec.hasDocComm == null ? '' : rec.hasDocComm).trim();
  const rawDocCommStatusStr = String(rec.docCommStatus || rec.activeDocCommStatus || '').trim();
  const hasDisbandedDocComm = disbandedCommRe.test(rawDocCommStr) || disbandedCommRe.test(rawDocCommStatusStr);
  const hasActiveDocComm = isYesVal(rec.hasDocComm) && !hasDisbandedDocComm;

  const postMaInfo = resolvePostMaDoctoralStatusBridge_(progStr, degStr, rec.uwDegrees, rec.entryQuarter, years, rec.nowDate);
  if (postMaInfo.isPostMa && !isMaOnly && !hasActiveDocComm) {
    flags.push({
      code: 'POST_MA_NO_DOC_COMM',
      severity: 'high',
      label: hasDisbandedDocComm ? 'Doctoral Committee Disbanded' : 'No Doctoral Committee',
      detail: (postMaInfo.hasAnthroMa ? 'Post-MA student' : ('PhD Year ' + postMaInfo.effectivePhdYears)) +
        (hasDisbandedDocComm
          ? ' has a disbanded or inactive doctoral committee in MyGrad; an active doctoral supervisory committee is required.'
          : ' has no active doctoral supervisory committee recorded in MyGrad.')
    });
  }

  if (isMaOnly && years !== null && years >= 1 && !isYesVal(rec.hasMastersComm)) {
    flags.push({
      code: 'MA_NO_MASTERS_COMM',
      severity: 'high',
      label: 'No Master\'s Committee',
      detail: 'Master\'s student (Year ' + years + ') has no master\'s committee recorded in MyGrad.'
    });
  }

  if (years !== null) {
    if (isMaOnly && years >= 5) {
      flags.push({
        code: 'EXCESS_TIME_IN_PROGRAM',
        severity: 'high',
        label: 'Yr ' + years + ' (MA 6-yr limit)',
        detail: years > 6
          ? ('Year ' + years + ' exceeds the UW Graduate School 6-year Master\'s time limit.')
          : ('Year ' + years + ' is approaching or at the UW Graduate School 6-year Master\'s time limit.')
      });
    } else if (!isMaOnly && years >= 8) {
      flags.push({
        code: 'EXCESS_TIME_IN_PROGRAM',
        severity: 'high',
        label: 'Yr ' + years + ' (PhD 10-yr limit)',
        detail: years > 10
          ? ('Year ' + years + ' exceeds the UW Graduate School 10-year PhD time limit.')
          : ('Year ' + years + ' is approaching or at the UW Graduate School 10-year PhD time limit.')
      });
    }
  }

  if (isPhd && years !== null && years >= 5 && !String(rec.candidacyDate || '').trim()) {
    flags.push({
      code: 'OVERDUE_CANDIDACY',
      severity: 'high',
      label: 'Overdue Candidacy (Yr ' + years + ')',
      detail: 'PhD student in Year ' + years + ' with no General Exam / Candidacy date recorded in MyGrad.'
    });
  }

  return flags;
}

/**
 * Pure helper (Wave AG5): classify Post-MA doctoral status while excluding
 * non-Anthropology Master's degrees (e.g., Marine Affairs, MPH, Museology) and
 * recent separate Archaeological Heritage MA transitions (< 2 full academic
 * years post-conferral). Delegates to LaunchService.classifyPostMaDoctoralStatus_
 * when loaded in the combined GAS runtime.
 */
function resolvePostMaDoctoralStatusBridge_(program, degLevel, uwDegrees, entryQuarter, yearsInProgram, refDate) {
  const progStr = String(program || degLevel || '').trim();
  const degStr = String(degLevel || program || '').trim();
  const isPhd = /ph\.?d|doctor/i.test(progStr) || /ph\.?d|doctor/i.test(degStr);
  const isMaOnly = !isPhd && (/^m\.?a\.?\b|\bm\.?s\.?\b|\bmaster|\bmagh\b/i.test(progStr) || /^m\.?a\.?\b|\bm\.?s\.?\b|\bmaster|\bmagh\b/i.test(degStr));
  if (isMaOnly) {
    return { isPhd: false, isMaOnly: true, hasAnthroMa: false, effectivePhdYears: yearsInProgram, isPostMa: false };
  }

  const ref = (refDate instanceof Date && !isNaN(refDate.getTime())) ? refDate : new Date();
  const curAcademicYear = ref.getUTCMonth() >= 8 ? ref.getUTCFullYear() : (ref.getUTCFullYear() - 1);
  const rawYears = (yearsInProgram !== null && yearsInProgram !== undefined && yearsInProgram !== '' && !isNaN(Number(yearsInProgram)))
    ? Number(yearsInProgram)
    : null;

  if (typeof classifyPostMaDoctoralStatus_ === 'function' && String(entryQuarter || '').trim()) {
    const cls = classifyPostMaDoctoralStatus_(progStr || degStr, uwDegrees, entryQuarter, ref);
    if (cls && typeof cls === 'object') {
      const effYrs = (cls.effectivePhdYears !== null && cls.effectivePhdYears !== undefined && !isNaN(Number(cls.effectivePhdYears)))
        ? Number(cls.effectivePhdYears)
        : rawYears;
      return {
        isPhd: Boolean(cls.isPhd !== undefined ? cls.isPhd : isPhd),
        isMaOnly: Boolean(cls.isMaOnly),
        hasAnthroMa: Boolean(cls.hasAnthroMa),
        effectivePhdYears: effYrs,
        isPostMa: Boolean(cls.isPostMa)
      };
    }
  }

  const masterRe = /\b(M\.?A\.?|M\.?S\.?|M\.?P\.?H\.?|M\.?P\.?A\.?|M\.?B\.?A\.?|M\.?F\.?A\.?|M\.?S\.?W\.?|M\.?L\.?I\.?S\.?|M\.?U\.?P\.?|M\.?Ed\.?|Master)\b/i;
  const archHeritageRe = /ARCHAEOLOGICAL\s+HERITAGE|\bMAGH\b/i;
  const anthroKeywordRe = /ANTHROPOLOG|\bANTHRO\b|BIOANTHRO|BIOCULTURAL|SOCIOCULTURAL|ARCHAEOLOG/i;
  const nonAnthroRe = /\b(MARINE\s+AFFAIRS|PUBLIC\s+HEALTH|M\.?P\.?H\.?|MUSEOLOGY|M\.?P\.?A\.?|M\.?B\.?A\.?|M\.?F\.?A\.?|M\.?S\.?W\.?|M\.?L\.?I\.?S\.?|M\.?U\.?P\.?|M\.?Ed\.?|PUBLIC\s+ADMINISTRATION|SOCIAL\s+WORK|LIBRARY|INFORMATION|EDUCATION|NURSING|LAW|EPIDEMIOLOGY|GLOBAL\s+HEALTH|FOREST|ENVIRONMENTAL|GEOGRAPHY|HISTORY|SOCIOLOGY|LINGUISTICS|PSYCHOLOGY|INTERNATIONAL\s+STUDIES|DATA\s+SCIENCE|COMPUTER\s+SCIENCE|STATISTICS|COMMUNICATION|URBAN\s+PLANNING|ARCHITECTURE|FINE\s+ARTS|BUSINESS|ENGINEERING)\b/i;

  let hasAnthroMa = false;
  let priorMasterConferralYear = null;
  const segs = String(uwDegrees || '').split(/[;\n|]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  segs.forEach(function (seg) {
    if (!masterRe.test(seg)) return;
    const ym = seg.match(/\b(20\d{2}|19\d{2})\b/);
    const confYear = ym ? parseInt(ym[1], 10) : null;
    if (archHeritageRe.test(seg)) {
      if (confYear !== null && (curAcademicYear - confYear) < 2) {
        if (priorMasterConferralYear === null || confYear > priorMasterConferralYear) priorMasterConferralYear = confYear;
      } else {
        hasAnthroMa = true;
      }
      return;
    }
    const parenMatch = seg.match(/\(([^)]+)\)/);
    const parenNonAnthro = Boolean(parenMatch && !anthroKeywordRe.test(parenMatch[1]));
    const masterOfMatch = seg.match(/MASTER\s+OF\s+([A-Z][A-Z\s&-]+)/i);
    const masterOfNonGeneric = Boolean(masterOfMatch && !/^(ARTS|SCIENCE)\b/i.test(masterOfMatch[1].trim()) && !anthroKeywordRe.test(masterOfMatch[1]));
    if (nonAnthroRe.test(seg) || parenNonAnthro || masterOfNonGeneric) {
      if (confYear !== null && (priorMasterConferralYear === null || confYear > priorMasterConferralYear)) {
        priorMasterConferralYear = confYear;
      }
      return;
    }
    hasAnthroMa = true;
  });

  let entryStartYear = null;
  const eqStr = String(entryQuarter || '').trim();
  if (eqStr) {
    const eqm = eqStr.match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})\b/i);
    if (eqm) {
      const q = eqm[1].toUpperCase();
      const yr = eqm[2].length === 2 ? parseInt('20' + eqm[2], 10) : parseInt(eqm[2], 10);
      entryStartYear = /^(WI|WT|SP)/.test(q) ? (yr - 1) : yr;
    } else {
      const eym = eqStr.match(/\b(20\d{2})\b/);
      if (eym) entryStartYear = parseInt(eym[1], 10);
    }
  }

  let effectivePhdYears = rawYears;
  if (priorMasterConferralYear !== null) {
    if (entryStartYear !== null) {
      const effStart = Math.max(entryStartYear, priorMasterConferralYear);
      effectivePhdYears = Math.max(0, curAcademicYear - effStart);
    } else if (rawYears !== null) {
      effectivePhdYears = Math.min(rawYears, Math.max(0, curAcademicYear - priorMasterConferralYear));
    } else {
      effectivePhdYears = Math.max(0, curAcademicYear - priorMasterConferralYear);
    }
  } else if (effectivePhdYears === null && entryStartYear !== null) {
    effectivePhdYears = Math.max(0, curAcademicYear - entryStartYear);
  }

  const isPostMa = Boolean(hasAnthroMa || (isPhd && effectivePhdYears !== null && effectivePhdYears >= 3));
  return {
    isPhd: isPhd,
    isMaOnly: false,
    hasAnthroMa: hasAnthroMa,
    effectivePhdYears: effectivePhdYears,
    isPostMa: isPostMa
  };
}

/**
 * Pure helper (Wave Q4): build a chronological OEA Adjusted Combined Median (ACM)
 * spark-chart series from student Applications (`OEA_Evals_JSON`, with honest
 * fallback to cycle-level `OEA_Mean_ACM`), inserting explicit empty gap slots
 * for academic quarters with no OEA evaluation on file.
 */
function buildOeaScoreSeries_(apps, courseTitles) {
  const titles = courseTitles || {};
  function normQ(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const m = s.match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})\b/i);
    if (!m) return '';
    const q = m[1].toUpperCase();
    const yy = m[2].length === 4 ? m[2].slice(-2) : m[2];
    const pref = /^(AU|FA)/.test(q) ? 'AUT' : /^(WI|WT)/.test(q) ? 'WIN' : /^SP/.test(q) ? 'SPR' : 'SUM';
    return pref + yy;
  }
  function parseQInfo(qCode) {
    const m = String(qCode || '').match(/^(WIN|SPR|SUM|AUT)(\d{2})$/);
    if (!m) return null;
    const year = 2000 + parseInt(m[2], 10);
    // True chronological calendar order: WIN (Jan)=1, SPR (Apr)=2, SUM (Jun)=3, AUT (Sep)=4
    const ord = m[1] === 'WIN' ? 1 : m[1] === 'SPR' ? 2 : m[1] === 'SUM' ? 3 : 4;
    return { prefix: m[1], year: year, ord: ord, sortKey: year * 10 + ord, code: m[1] + m[2] };
  }

  const rawEntries = [];
  const seenKey = {};
  (apps || []).forEach(function (app) {
    if (!app || !app.OEA_Evals_JSON) return;
    let list = app.OEA_Evals_JSON;
    if (typeof list === 'string') {
      try { list = JSON.parse(list); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) return;
    list.forEach(function (item) {
      if (!item || item.adjustedMedian === null || item.adjustedMedian === undefined || item.adjustedMedian === '') return;
      const val = Number(item.adjustedMedian);
      if (isNaN(val)) return;
      const qCode = normQ(item.quarterCode || item.term || '');
      const qInfo = parseQInfo(qCode);
      const cc = String(item.courseCode || '').trim();
      const normCc = normProfileCourseKey_(cc);
      const section = String(item.section || '').trim().toUpperCase();
      const surveyNo = String(item.surveyNo || '').trim();
      const evalForm = String(item.evalForm || '').trim().toUpperCase();
      const responses = String(item.responses || '').trim();
      const scoreType = String(item.scoreType || '').trim().toUpperCase() === 'MEDIAN' ? 'MEDIAN' : 'ACM';
      const rawMedianNum = (item.rawMedian !== null && item.rawMedian !== undefined && item.rawMedian !== '' && !isNaN(Number(item.rawMedian)))
        ? parseFloat(Number(item.rawMedian).toFixed(2))
        : parseFloat(val.toFixed(2));
      const dedupKey = (qCode || String(item.term || '')) + '|' + normCc + '|' + section + '|' + surveyNo + '|' + val.toFixed(2);
      if (seenKey[dedupKey]) return;
      seenKey[dedupKey] = true;
      const resolvedTitle = String(
        titles[cc] || titles[normCc] || item.courseTitle || ''
      ).trim();
      rawEntries.push({
        quarterCode: qCode || String(item.term || '').trim(),
        sortKey: qInfo ? qInfo.sortKey : 0,
        qInfo: qInfo,
        courseCode: cc,
        section: section,
        surveyNo: surveyNo,
        evalForm: evalForm,
        responses: responses,
        scoreType: scoreType,
        rawMedian: rawMedianNum,
        courseTitle: resolvedTitle,
        adjustedMedian: parseFloat(val.toFixed(2)),
        hasScore: true,
        isGap: false,
        isAggregateFallback: false
      });
    });
  });

  if (rawEntries.length) {
    const dated = rawEntries.filter(function (e) { return Boolean(e.qInfo); });
    const undated = rawEntries.filter(function (e) { return !e.qInfo; });
    if (!dated.length) {
      return undated.map(function (e) {
        const courseWithSec = e.courseCode ? (e.section ? (e.courseCode + ' ' + e.section) : e.courseCode) : '';
        return {
          quarterCode: e.quarterCode,
          barLabel: courseWithSec ? (e.quarterCode ? (e.quarterCode + ' · ' + courseWithSec) : courseWithSec) : e.quarterCode,
          sortKey: 0,
          courseCode: e.courseCode,
          section: e.section,
          surveyNo: e.surveyNo,
          evalForm: e.evalForm,
          responses: e.responses,
          scoreType: e.scoreType,
          rawMedian: e.rawMedian,
          courseTitle: e.courseTitle,
          adjustedMedian: e.adjustedMedian,
          hasScore: true,
          isGap: false,
          isAggregateFallback: false
        };
      });
    }

    dated.sort(function (a, b) {
      if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
      const cCmp = String(a.courseCode).localeCompare(String(b.courseCode));
      if (cCmp !== 0) return cCmp;
      const sCmp = String(a.section || '').localeCompare(String(b.section || ''));
      if (sCmp !== 0) return sCmp;
      return String(a.surveyNo || '').localeCompare(String(b.surveyNo || ''));
    });

    const byQCode = {};
    const summerYears = {};
    dated.forEach(function (e) {
      if (!byQCode[e.quarterCode]) byQCode[e.quarterCode] = [];
      byQCode[e.quarterCode].push(e);
      if (e.qInfo.prefix === 'SUM') summerYears[e.qInfo.year] = true;
    });

    const minInfo = dated[0].qInfo;
    const maxInfo = dated[dated.length - 1].qInfo;
    const out = [];
    for (let yr = minInfo.year; yr <= maxInfo.year; yr++) {
      const steps = summerYears[yr] ? ['WIN', 'SPR', 'SUM', 'AUT'] : ['WIN', 'SPR', 'AUT'];
      steps.forEach(function (pref) {
        const ord = pref === 'WIN' ? 1 : pref === 'SPR' ? 2 : pref === 'SUM' ? 3 : 4;
        const sk = yr * 10 + ord;
        if (sk < minInfo.sortKey || sk > maxInfo.sortKey) return;
        const code = pref + String(yr).slice(-2);
        const matches = byQCode[code];
        if (matches && matches.length) {
          const multiInQuarter = matches.length > 1;
          matches.forEach(function (m) {
            const courseWithSec = m.courseCode ? (m.section ? (m.courseCode + ' ' + m.section) : m.courseCode) : '';
            out.push({
              quarterCode: m.quarterCode,
              barLabel: (multiInQuarter && courseWithSec) ? (m.quarterCode + ' · ' + courseWithSec) : m.quarterCode,
              sortKey: m.sortKey,
              courseCode: m.courseCode,
              section: m.section,
              surveyNo: m.surveyNo,
              evalForm: m.evalForm,
              responses: m.responses,
              scoreType: m.scoreType,
              rawMedian: m.rawMedian,
              courseTitle: m.courseTitle,
              adjustedMedian: m.adjustedMedian,
              hasScore: true,
              isGap: false,
              isAggregateFallback: false
            });
          });
        } else {
          out.push({
            quarterCode: code,
            barLabel: code,
            sortKey: sk,
            courseCode: '',
            section: '',
            surveyNo: '',
            evalForm: '',
            responses: '',
            scoreType: '',
            rawMedian: null,
            courseTitle: '',
            adjustedMedian: null,
            hasScore: false,
            isGap: true,
            isAggregateFallback: false
          });
        }
      });
    }
    undated.forEach(function (e) {
      const courseWithSec = e.courseCode ? (e.section ? (e.courseCode + ' ' + e.section) : e.courseCode) : '';
      out.push({
        quarterCode: e.quarterCode,
        barLabel: courseWithSec ? (e.quarterCode ? (e.quarterCode + ' · ' + courseWithSec) : courseWithSec) : e.quarterCode,
        sortKey: 0,
        courseCode: e.courseCode,
        section: e.section,
        surveyNo: e.surveyNo,
        evalForm: e.evalForm,
        responses: e.responses,
        scoreType: e.scoreType,
        rawMedian: e.rawMedian,
        courseTitle: e.courseTitle,
        adjustedMedian: e.adjustedMedian,
        hasScore: true,
        isGap: false,
        isAggregateFallback: false
      });
    });
    return out;
  }

  // Fallback when no per-quarter OEA_Evals_JSON exists yet: emit cycle-level OEA_Mean_ACM entries
  const fallbackOut = [];
  const seenCycle = {};
  (apps || []).forEach(function (app) {
    if (!app) return;
    const rawMean = app.OEA_Mean_ACM;
    if (rawMean === '' || rawMean === null || rawMean === undefined || isNaN(Number(rawMean))) return;
    const cid = String(app.Cycle_ID || 'Mean ACM').trim();
    if (seenCycle[cid]) return;
    seenCycle[cid] = true;
    const ym = cid.match(/(\d{4})/);
    fallbackOut.push({
      quarterCode: cid,
      barLabel: cid,
      cycleId: cid,
      sortKey: ym ? (parseInt(ym[1], 10) * 10) : 0,
      courseCode: '',
      courseTitle: '',
      adjustedMedian: parseFloat(Number(rawMean).toFixed(2)),
      hasScore: true,
      isGap: false,
      isAggregateFallback: true
    });
  });
  fallbackOut.sort(function (a, b) {
    if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
    return String(a.quarterCode).localeCompare(String(b.quarterCode));
  });
  return fallbackOut;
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
 * Student_Funding_Ledger, Application_Eligibility, Mid_Quarter_CheckIns,
 * TA Evaluation System feedback, and non-confidential Graduate Review records
 * (Students, Instructors, Reviews, Course_Feedback, Feedback_Records).
 * Strictly never reads Confidential.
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
    ? ('https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/committee/index?id=' + encodeURIComponent(mygradId))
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
    : (incomingMatch ? 'INCOMING' : (mgSnap.found ? String(mgSnap.status || mgSnap.enrollmentStatus || 'ACTIVE').trim() : ''));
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
    enrollmentStatus: stripMyGradHtml_(mgSnap.enrollmentStatus || ''),
    lastEnrolledQtr: stripMyGradHtml_(mgSnap.lastEnrolledQtr || ''),
    leaveEnds: stripMyGradHtml_(leaveStatus.leaveEnds || resolvedLeaveEnds),
    leaveStatus: leaveStatus,
    program: stripMyGradHtml_(gradStudent.Program || ''),
    degLevel: stripMyGradHtml_(mgSnap.degLevel || gradStudent.Program || ''),
    subfield: String(gradStudent.Subfield || '').trim(),
    entryQuarter: stripMyGradHtml_(resolvedEntryQtr),
    yearsInProgram: computeYearsInProgram_(resolvedEntryQtr, ds.nowDate),
    gpa: gradStudent.GPA !== undefined && gradStudent.GPA !== null && String(gradStudent.GPA).trim() !== ''
      ? String(gradStudent.GPA).trim()
      : String(mgSnap.gpa || '').trim(),
    currentCredits: currentCreditsVal,
    aseCreditEligibility: aseCreditEligibility,
    mygradAdvisorChair: stripMyGradHtml_(mgSnap.advisorChair || ''),
    advisorEmails: String(gradStudent.Advisor_Emails || '').trim(),
    advisorNames: resolveEmailListToNames_(gradStudent.Advisor_Emails, instNameByEmail),
    chairEmail: String(gradStudent.Chair_Email || '').trim(),
    chairName: resolveEmailListToNames_(gradStudent.Chair_Email, instNameByEmail)[0] || '',
    gsrEmail: String(gradStudent.GSR_Email || '').trim(),
    gsrName: resolveEmailListToNames_(gradStudent.GSR_Email, instNameByEmail)[0] || '',
    uwDegrees: stripMyGradHtml_(gradStudent.UW_Degrees || mgSnap.uwDegrees || ''),
    hasAdvisor: stripMyGradHtml_(gradStudent.Has_Advisor || mgSnap.hasAdvisor || ''),
    hasDocComm: stripMyGradHtml_(gradStudent.Has_Doc_Comm || mgSnap.hasDocComm || ''),
    docCommStatus: stripMyGradHtml_(mgSnap.docCommStatus || mgSnap.activeDocCommStatus || ''),
    hasMastersComm: stripMyGradHtml_(gradStudent.Has_Masters_Comm || mgSnap.hasMastersComm || ''),
    hasReadingComm: stripMyGradHtml_(gradStudent.Has_Reading_Comm || mgSnap.hasReadingComm || ''),
    candidacyDate: stripMyGradHtml_(gradStudent.Candidacy_Date || mgSnap.candidacyDate || ''),
    anth800Credits: Number(gradStudent.ANTH800_Credits || mgSnap.anth800Credits || 0),
    recentCourses: parseGradCoursesSafe_(gradStudent.Courses_JSON),
    mygradSnapshotSyncedAt: mgSnap.syncedAt || '',
    updatedAt: String(gradStudent.Updated_At || '').trim()
  } : {
    found: false,
    status: resolvedStatus,
    enrollmentStatus: stripMyGradHtml_(mgSnap.enrollmentStatus || ''),
    lastEnrolledQtr: stripMyGradHtml_(mgSnap.lastEnrolledQtr || ''),
    leaveEnds: stripMyGradHtml_(leaveStatus.leaveEnds || resolvedLeaveEnds),
    leaveStatus: leaveStatus,
    program: stripMyGradHtml_(resolvedProgram),
    degLevel: stripMyGradHtml_(mgSnap.degLevel || resolvedProgram || ''),
    subfield: (incomingMatch && incomingMatch.Subfield) || (latestApp && latestApp.Subfield) || '',
    entryQuarter: stripMyGradHtml_(resolvedEntryQtr),
    yearsInProgram: computeYearsInProgram_(resolvedEntryQtr, ds.nowDate),
    gpa: String(mgSnap.gpa || '').trim(),
    currentCredits: currentCreditsVal,
    aseCreditEligibility: aseCreditEligibility,
    mygradAdvisorChair: stripMyGradHtml_(mgSnap.advisorChair || ''),
    advisorEmails: '',
    advisorNames: [],
    chairEmail: '',
    chairName: '',
    gsrEmail: '',
    gsrName: '',
    uwDegrees: stripMyGradHtml_(mgSnap.uwDegrees || ''),
    hasAdvisor: stripMyGradHtml_(mgSnap.hasAdvisor || ''),
    hasDocComm: stripMyGradHtml_(mgSnap.hasDocComm || ''),
    docCommStatus: stripMyGradHtml_(mgSnap.docCommStatus || mgSnap.activeDocCommStatus || ''),
    hasMastersComm: stripMyGradHtml_(mgSnap.hasMastersComm || ''),
    hasReadingComm: stripMyGradHtml_(mgSnap.hasReadingComm || ''),
    candidacyDate: stripMyGradHtml_(mgSnap.candidacyDate || ''),
    anth800Credits: Number(mgSnap.anth800Credits || 0),
    recentCourses: [],
    mygradSnapshotSyncedAt: mgSnap.syncedAt || '',
    updatedAt: ''
  };
  gradRecord.milestoneFlags = evaluateStudentMilestoneFlags_(gradRecord);

  const oeaIdsSeen = {};
  const oeaIds = [];
  function collectOeaIdsFromVal(rawVal) {
    if (!rawVal) return;
    const list = typeof extractOeaDriveFileIds_ === 'function'
      ? extractOeaDriveFileIds_(rawVal)
      : String(rawVal || '').split(/[\s,]+/).filter(Boolean);
    list.forEach(function (fid) {
      const clean = String(fid || '').trim();
      if (!clean || oeaIdsSeen[clean]) return;
      oeaIdsSeen[clean] = true;
      oeaIds.push(clean);
    });
  }
  if (latestApp) collectOeaIdsFromVal(latestApp.OEA_File_IDs);
  (apps || []).forEach(function (a) { if (a) collectOeaIdsFromVal(a.OEA_File_IDs); });
  const firstOeaId = oeaIds[0] || '';
  const oeaPdfFiles = oeaIds.map(function (id, i) {
    return {
      fileId: id,
      url: driveViewUrl_(id),
      label: oeaIds.length > 1 ? ('OEA PDF ' + (i + 1)) : 'Open OEA PDF'
    };
  });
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
    oeaPdfFiles: oeaPdfFiles,
    checkedCriteriaCount: latestAppElig.length,
    qualifiedCourses: resolveQualifiedCoursesForStudent_(latestAppElig, ds.courseCriteriaMap || [], courseTitles, history)
  };

  const fundingLedger = ledgerRows.map(function (l) {
    const fSp = String(l.Funded_SP || '').toUpperCase() === 'YES';
    const fid = String(l.Archive_File_ID || l.Original_Legacy_File_ID || '').trim();
    return {
      ledgerId: String(l.Ledger_ID || '').trim(),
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

  const midQuarterCheckIns = (ds.midQuarterCheckIns || []).filter(function (r) {
    return String(r.TA_Email || '').trim().toLowerCase() === target;
  }).map(function (r) {
    const strVal = function (v) {
      return v instanceof Date ? v.toISOString() : String(v == null ? '' : v).trim();
    };
    const cc = strVal(r.Course_Code);
    const normCc = normProfileCourseKey_(cc);
    return {
      checkInId: strVal(r.CheckIn_ID),
      assignmentId: strVal(r.Assignment_ID),
      cycleId: strVal(r.Cycle_ID),
      quarter: strVal(r.Quarter),
      courseCode: cc,
      courseTitle: courseTitles[cc] || courseTitles[normCc] || '',
      instructorName: strVal(r.Instructor_Name),
      status: strVal(r.Status).toUpperCase(),
      invitedAt: strVal(r.Invited_At),
      submittedAt: strVal(r.Submitted_At),
      goingWell: strVal(r.Going_Well),
      couldBeImproved: strVal(r.Could_Be_Improved),
      timesheetUrl: strVal(r.Timesheet_URL) || driveViewUrl_(r.Timesheet_File_ID),
      timesheetSource: strVal(r.Timesheet_Source),
      gpcReviewedBy: strVal(r.GPC_Reviewed_By),
      gpcReviewedAt: strVal(r.GPC_Reviewed_At),
      gpcNotes: strVal(r.GPC_Notes),
      wantsGpcCheckIn: strVal(r.Wants_GPC_CheckIn).toUpperCase() === 'YES'
    };
  }).sort(function (a, b) {
    const ka = a.submittedAt || a.invitedAt || a.cycleId || '';
    const kb = b.submittedAt || b.invitedAt || b.cycleId || '';
    return String(kb).localeCompare(String(ka));
  });

  const fundingTeachingTimeline = buildFundingTeachingTimeline_(ledgerRows, apps, assignments, history, taEvals);
  const oeaScoreSeries = buildOeaScoreSeries_(apps, courseTitles);
  const launchFundingQueueUrl = appUrl ? (appUrl + '?view=launch#fundingLedger') : '?view=launch#fundingLedger';

  return {
    appUrl: appUrl,
    launchFundingQueueUrl: launchFundingQueueUrl,
    studentEmail: target,
    studentName: studentName,
    program: (latestApp && latestApp.Program) || (gradRecord.program) || (history[0] && history[0].Program) || '',
    seniority: (latestApp && latestApp.Seniority) || '',
    oeaMeanAcm: latestApp ? latestApp.OEA_Mean_ACM : '',
    oeaScoreSeries: oeaScoreSeries,
    fundingSummary: latestApp ? {
      status: latestApp.Funding_Verification_Status || 'NONE',
      snippet: latestApp.Funding_Letter_Snippet || '',
      parsedQuarters: latestApp.Funding_Letter_Parsed_Quarters || '',
      selfReportedQuarters: {
        AU: latestApp.Self_Funded_AU === true || String(latestApp.Self_Funded_AU || '').toUpperCase() === 'TRUE' || String(latestApp.Self_Funded_AU || '').toUpperCase() === 'YES',
        WI: latestApp.Self_Funded_WI === true || String(latestApp.Self_Funded_WI || '').toUpperCase() === 'TRUE' || String(latestApp.Self_Funded_WI || '').toUpperCase() === 'YES',
        SP: latestApp.Self_Funded_SP === true || String(latestApp.Self_Funded_SP || '').toUpperCase() === 'TRUE' || String(latestApp.Self_Funded_SP || '').toUpperCase() === 'YES'
      },
      verifiedQuarters: {
        AU: latestApp.Verified_Funded_AU === true || String(latestApp.Verified_Funded_AU || '').toUpperCase() === 'TRUE' || String(latestApp.Verified_Funded_AU || '').toUpperCase() === 'YES',
        WI: latestApp.Verified_Funded_WI === true || String(latestApp.Verified_Funded_WI || '').toUpperCase() === 'TRUE' || String(latestApp.Verified_Funded_WI || '').toUpperCase() === 'YES',
        SP: latestApp.Verified_Funded_SP === true || String(latestApp.Verified_Funded_SP || '').toUpperCase() === 'TRUE' || String(latestApp.Verified_Funded_SP || '').toUpperCase() === 'YES'
      },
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
    midQuarterCheckIns: midQuarterCheckIns,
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
function readGradReviewPublicTables_(opts) {
  const out = {
    gradStudents: [],
    gradInstructors: [],
    gradReviews: [],
    gradCourseFeedback: [],
    gradFeedbackRecords: []
  };
  const wantedTabs = (opts && Array.isArray(opts.tabs) && opts.tabs.length) ? opts.tabs : null;
  try {
    const settings = getSettings_();
    const ssId = settings.GRAD_REVIEW_SPREADSHEET_ID;
    const tabMap = [
      { key: 'gradStudents', name: settings.GRAD_REVIEW_STUDENTS_SHEET || 'Students' },
      { key: 'gradInstructors', name: 'Instructors' },
      { key: 'gradReviews', name: 'Reviews' },
      { key: 'gradCourseFeedback', name: 'Course_Feedback' },
      { key: 'gradFeedbackRecords', name: 'Feedback_Records' }
    ].filter(function (entry) {
      return !wantedTabs || wantedTabs.indexOf(entry.key) !== -1;
    });
    if (!tabMap.length) return out;
    if (ssId && typeof uwLoadReadsPreload_ === 'function') {
      const missingNames = tabMap.filter(function (entry) {
        return !(typeof uwGetExternalTabCache_ === 'function' && uwGetExternalTabCache_(ssId, entry.name));
      }).map(function (entry) { return entry.name; });
      if (missingNames.length) {
        uwLoadReadsPreload_(ssId, missingNames, { label: 'Graduate Review' });
      }
    }
    let ss = null;
    tabMap.forEach(function (entry) {
      if (typeof uwGetExternalTabCache_ === 'function') {
        const cached = uwGetExternalTabCache_(ssId, entry.name);
        if (cached) {
          out[entry.key] = cached;
          return;
        }
      }
      if (!ss) {
        ss = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(ssId, 'Graduate Review') : SpreadsheetApp.openById(ssId));
      }
      const sh = ss.getSheetByName(entry.name);
      if (!sh || sh.getLastRow() < 2) {
        if (typeof uwSetExternalTabCache_ === 'function') uwSetExternalTabCache_(ssId, entry.name, []);
        return;
      }
      const data = sh.getDataRange().getValues();
      const headers = data.shift().map(function (h) { return String(h || '').trim(); });
      const rows = data.map(function (r) {
        const obj = {};
        headers.forEach(function (h, i) {
          if (!h) return;
          obj[h] = r[i] instanceof Date ? r[i].toISOString() : r[i];
        });
        return obj;
      });
      out[entry.key] = rows;
      if (typeof uwSetExternalTabCache_ === 'function') uwSetExternalTabCache_(ssId, entry.name, rows);
    });
  } catch (e) {}
  return out;
}

/**
 * Pure helper (Wave AP7): who may see Graduate Review content (annual reviews and
 * instructor course feedback) inside a student profile.
 *
 * Only a Graduate Program Coordinator, and never for a student they advise or chair.
 * This is the same recusal rule as gpcRecusedFor_ in the Graduate Review app, which
 * is a separate Apps Script project, so the rule is repeated here with the same
 * email parsing (split on commas, semicolons and spaces; trimmed; lower case).
 *
 * Fails closed: if the student's Graduate Review roster row, or its advisor and
 * chair columns, cannot be read, recusal cannot be checked and nothing is shown.
 *
 * Returns { allowed: boolean, reason: '' | 'NOT_COORDINATOR' | 'RECUSED' | 'RECUSAL_UNKNOWN' }.
 */
function resolveGradReviewProfileAccess_(viewerEmail, settings, studentEmail, gradTables) {
  const viewer = String(viewerEmail || '').trim().toLowerCase();
  const target = String(studentEmail || '').trim().toLowerCase();
  const viewerIsCoordinator = typeof isGpcEmail_ === 'function' ? Boolean(isGpcEmail_(viewer, settings)) : false;
  if (!viewer || !viewerIsCoordinator) {
    return { allowed: false, reason: 'NOT_COORDINATOR' };
  }

  const tables = gradTables || {};
  const splitEmailList = function (value) {
    return String(value || '').split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  };
  const hasRecusalColumns = function (row) {
    return Boolean(row) &&
      Object.prototype.hasOwnProperty.call(row, 'Advisor_Emails') &&
      Object.prototype.hasOwnProperty.call(row, 'Chair_Email');
  };
  const rowNamesViewer = function (row) {
    if (splitEmailList(row.Advisor_Emails).indexOf(viewer) !== -1) return true;
    return String(row.Chair_Email || '').trim().toLowerCase() === viewer;
  };

  const studentRow = (tables.gradStudents || []).find(function (s) {
    return String(s.Email || '').trim().toLowerCase() === target;
  }) || null;
  if (!hasRecusalColumns(studentRow)) {
    return { allowed: false, reason: 'RECUSAL_UNKNOWN' };
  }
  if (rowNamesViewer(studentRow)) {
    return { allowed: false, reason: 'RECUSED' };
  }

  const reviewRows = (tables.gradReviews || []).filter(function (r) {
    return String(r.Student_Email || '').trim().toLowerCase() === target;
  });
  const recusedByReview = reviewRows.some(rowNamesViewer);
  if (recusedByReview) {
    return { allowed: false, reason: 'RECUSED' };
  }
  return { allowed: true, reason: '' };
}

function getUnifiedStudentProfile(studentEmail) {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    return buildUnifiedStudentProfile_(studentEmail);
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

function buildUnifiedStudentProfile_(studentEmail) {
  if (typeof uwTimingStart_ === 'function') uwTimingStart_();
  const markStep = typeof uwTimingMark_ === 'function' ? uwTimingMark_ : function () {};
  const actor = assertAdmin_();
  const emailLower = String(studentEmail || '').trim().toLowerCase();
  const settings = typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const appUrl = typeof getAppUrl_ === 'function' ? getAppUrl_() : '';
  // Wave AX Part 2: Batch-preload all Master tabs and Stage-1 Graduate Review/Advising tabs in 1 call each.
  if (typeof uwLoadReadsPreload_ === 'function') {
    const masterTabs = [
      CONFIG.TABS.APPLICATIONS,
      CONFIG.TABS.APPLICATION_ELIGIBILITY,
      CONFIG.TABS.COURSE_CRITERIA_MAP,
      CONFIG.TABS.COURSES,
      CONFIG.TABS.STUDENT_FUNDING_LEDGER,
      CONFIG.TABS.ASSIGNMENTS,
      CONFIG.TABS.OFFERS_HISTORY,
      CONFIG.TABS.ANNUAL_OFFERS,
      CONFIG.TABS.STUDENT_TA_HISTORY,
      CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL,
      CONFIG.TABS.JOB_DESCRIPTIONS,
      CONFIG.TABS.MID_QUARTER_CHECKINS,
      CONFIG.TABS.ASSIGNMENT_DECISION_LOG,
      CONFIG.TABS.AUDIT_LOG,
      CONFIG.TABS.CYCLES
    ].filter(Boolean);
    uwLoadReadsPreload_(null, masterTabs, { label: 'Master batchGet (Profile)' });
    const gradId = String((settings && settings.GRAD_REVIEW_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || '').trim();
    if (gradId) {
      const gradStage1Tabs = [
        (settings && settings.GRAD_REVIEW_STUDENTS_SHEET) || 'Students',
        'Instructors',
        CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS
      ];
      if (typeof isGpaOrGpcEmail_ === 'function' && isGpaOrGpcEmail_(actor, settings)) {
        gradStage1Tabs.push(CONFIG.TABS.GPA_MEETING_NOTES, CONFIG.TABS.GPA_TODO_ITEMS);
      }
      uwLoadReadsPreload_(gradId, gradStage1Tabs.filter(Boolean), { label: 'Graduate Review (Profile)' });
    }
  }
  markStep('Batch preload');
  // Wave AP7 + AX1: Two-stage recusal check — only read Reviews/Course_Feedback/Feedback_Records
  // when the viewer is a non-recused coordinator. Avoids 3 unnecessary external sheet reads for
  // non-GPC admins and recused GPCs, while preserving review-row recusal checks.
  const gradTables = readGradReviewPublicTables_({ tabs: ['gradStudents', 'gradInstructors'] });
  const preAccess = resolveGradReviewProfileAccess_(actor, settings, emailLower, gradTables);
  let gradReviewAccess = preAccess;
  if (preAccess.allowed) {
    if (!gradTables.gradReviews || !gradTables.gradReviews.length) {
      const revTables = readGradReviewPublicTables_({ tabs: ['gradReviews'] });
      gradTables.gradReviews = revTables.gradReviews || [];
    }
    gradReviewAccess = resolveGradReviewProfileAccess_(actor, settings, emailLower, gradTables);
    if (gradReviewAccess.allowed) {
      if ((!gradTables.gradCourseFeedback || !gradTables.gradCourseFeedback.length) &&
          (!gradTables.gradFeedbackRecords || !gradTables.gradFeedbackRecords.length)) {
        const fbTables = readGradReviewPublicTables_({ tabs: ['gradCourseFeedback', 'gradFeedbackRecords'] });
        gradTables.gradCourseFeedback = fbTables.gradCourseFeedback || [];
        gradTables.gradFeedbackRecords = fbTables.gradFeedbackRecords || [];
      }
    }
  }
  markStep('Graduate Review & recusal checks');
  let midQuarterCheckIns = [];
  try {
    const checkInTab = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.MID_QUARTER_CHECKINS) || '';
    if (checkInTab) midQuarterCheckIns = readTabObjects_(checkInTab);
  } catch (e) {
    midQuarterCheckIns = [];
  }
  // Wave AP8: only the Graduate Program Coordinator and Graduate Program Advisor read what
  // a TA wrote. For any other administrator the text is removed here, on the server.
  const midQuarterResponsesVisible = typeof canReadMidQuarterResponses_ === 'function'
    ? canReadMidQuarterResponses_(actor, settings)
    : false;
  if (!midQuarterResponsesVisible) {
    midQuarterCheckIns = typeof withholdMidQuarterResponseText_ === 'function'
      ? withholdMidQuarterResponseText_(midQuarterCheckIns)
      : [];
  }

  const applications = readTabObjects_(CONFIG.TABS.APPLICATIONS);
  const studentApps = applications.filter(function (a) {
    return String(a.Student_Email || '').trim().toLowerCase() === emailLower;
  });

  // Wave AH2: Never run synchronous Drive OCR inside getUnifiedStudentProfile()
  // (on-demand reparseStudentOeaEvals() remains available via button click).
  const oeaFileIds = [];
  const seenOeaId = {};
  studentApps.forEach(function (a) {
    const fids = typeof extractOeaDriveFileIds_ === 'function'
      ? extractOeaDriveFileIds_(a.OEA_File_IDs)
      : String(a.OEA_File_IDs || '').split(/[\s,]+/).filter(Boolean);
    fids.forEach(function (fid) {
      if (!seenOeaId[fid]) {
        seenOeaId[fid] = true;
        oeaFileIds.push(fid);
      }
    });
  });

  const profile = aggregateStudentProfile_(studentEmail, {
    applications: applications,
    applicationEligibility: readTabObjects_(CONFIG.TABS.APPLICATION_ELIGIBILITY),
    courseCriteriaMap: readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP),
    courses: readTabObjects_(CONFIG.TABS.COURSES),
    fundingLedger: readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER),
    transcriptPrefill: readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL),
    incomingStudents: readTabObjects_(CONFIG.TABS.INCOMING_STUDENTS),
    offers: readTabObjects_(CONFIG.TABS.OFFERS_HISTORY),
    assignments: readTabObjects_(CONFIG.TABS.ASSIGNMENTS),
    priorHistory: readTabObjects_(CONFIG.TABS.STUDENT_TA_HISTORY),
    midQuarterCheckIns: midQuarterCheckIns,
    taEvaluations: readExternalTaEvaluations_(),
    gradStudents: gradTables.gradStudents,
    gradInstructors: gradTables.gradInstructors,
    gradReviews: gradReviewAccess.allowed ? gradTables.gradReviews : [],
    gradCourseFeedback: gradReviewAccess.allowed ? gradTables.gradCourseFeedback : [],
    gradFeedbackRecords: gradReviewAccess.allowed ? gradTables.gradFeedbackRecords : []
  });
  profile.gradReviewAccess = gradReviewAccess;
  profile.midQuarterResponsesVisible = midQuarterResponsesVisible;

  // Wave AA4 + AA9 + AH2: Policy 3.7 Academic Performance and Progress documentation (stored in Grad Review advising spreadsheet)
  const readAdvRows = function (tabName) {
    return typeof readAdvisingTabObjects_ === 'function'
      ? readAdvisingTabObjects_(tabName, settings)
      : readTabObjects_(tabName);
  };
  let progressRows = [];
  try {
    const pTab = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS) || 'Academic_Progress_Actions';
    progressRows = readAdvRows(pTab);
  } catch (e) {
    progressRows = [];
  }
  const canAccessPolicy37 = (typeof isGpaOrGpcEmail_ === 'function' ? Boolean(isGpaOrGpcEmail_(actor, settings)) : false) &&
    !(typeof isPolicy37Recused_ === 'function' && isPolicy37Recused_(actor, emailLower, settings, gradTables));
  const rawPolicy37 = typeof summarizeStudentPolicy37_ === 'function'
    ? summarizeStudentPolicy37_(progressRows, emailLower)
    : {
        latestActive: null,
        blocksTaEligibility: false,
        daysRemaining: null,
        isOverdue: false,
        history: [],
        stageGuidance: {},
        policyUrl: 'https://grad.uw.edu/policies/3-7-academic-performance-and-progress/'
      };
  if (rawPolicy37 && rawPolicy37.blocksTaEligibility && profile && profile.eligibility) {
    profile.eligibility.academicAlert = canAccessPolicy37 && rawPolicy37.latestActive
      ? ('YES (Policy 3.7 ' + (rawPolicy37.latestActive.stageLabel || rawPolicy37.latestActive.stage) + ')')
      : 'YES (Policy 3.7 hold)';
    profile.eligibility.policy37BlocksTa = true;
  }
  const policy37 = canAccessPolicy37
    ? rawPolicy37
    : {
        restricted: true,
        restrictedReason: (typeof isGpaOrGpcEmail_ === 'function' && isGpaOrGpcEmail_(actor, settings)) ? 'RECUSED' : 'NOT_GPA_OR_GPC',
        blocksTaEligibility: Boolean(rawPolicy37 && rawPolicy37.blocksTaEligibility),
        latestActive: null,
        daysRemaining: null,
        isOverdue: false,
        history: [],
        stageGuidance: {},
        policyUrl: (rawPolicy37 && rawPolicy37.policyUrl) || 'https://grad.uw.edu/policies/3-7-academic-performance-and-progress/'
      };

  // Wave AA5 + AH2: GPA Meeting Log & TODO items (strictly restricted to GPA + GPC; stored in Grad Review advising spreadsheet)
  let noteRows = [];
  let todoRows = [];
  const canAccessGpaLog = typeof isGpaOrGpcEmail_ === 'function'
    ? Boolean(isGpaOrGpcEmail_(actor, settings))
    : false;
  if (canAccessGpaLog) {
    try {
      const nTab = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.GPA_MEETING_NOTES) || 'GPA_Meeting_Notes';
      noteRows = readAdvRows(nTab);
    } catch (e) { noteRows = []; }
    try {
      const tTab = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.GPA_TODO_ITEMS) || 'GPA_Todo_Items';
      todoRows = readAdvRows(tTab);
    } catch (e) { todoRows = []; }
  }
  const gpaLogBundle = (canAccessGpaLog && typeof getStudentGpaMeetingLog_ === 'function')
    ? getStudentGpaMeetingLog_(noteRows, todoRows, emailLower)
    : {
        notes: (canAccessGpaLog && typeof buildStudentGpaMeetingLog_ === 'function')
          ? buildStudentGpaMeetingLog_(noteRows, todoRows, emailLower)
          : [],
        hiddenNotes: [],
        deletedNotes: []
      };

  let masterSheetUrl = '';
  try {
    if (typeof getMasterSpreadsheet_ === 'function') {
      const mss = getMasterSpreadsheet_();
      if (mss && typeof mss.getUrl === 'function') masterSheetUrl = String(mss.getUrl() || '').trim();
    }
  } catch (e) {}
  if (!masterSheetUrl) {
    const mId = String((settings && settings.MASTER_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.MASTER_SPREADSHEET_ID) || '').trim();
    if (mId) masterSheetUrl = 'https://docs.google.com/spreadsheets/d/' + mId + '/edit';
  }
  const baseMasterUrl = masterSheetUrl ? masterSheetUrl.replace(/#.*$/, '') : '';
  function resolveMasterTabUrl(tabName) {
    if (!baseMasterUrl) return '';
    try {
      if (typeof getTab_ === 'function' && tabName) {
        const sh = getTab_(tabName);
        if (sh && typeof sh.getSheetId === 'function') {
          const gid = sh.getSheetId();
          if (gid !== null && gid !== undefined && gid !== '') {
            return baseMasterUrl + '#gid=' + gid;
          }
        }
      }
    } catch (e) {}
    return masterSheetUrl;
  }
  const applicationsTabName = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.APPLICATIONS) || 'Applications';
  const fundingLedgerTabName = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.STUDENT_FUNDING_LEDGER) || 'Student_Funding_Ledger';
  const masterSheetLinks = {
    spreadsheetUrl: masterSheetUrl,
    applicationsUrl: resolveMasterTabUrl(applicationsTabName),
    fundingLedgerUrl: resolveMasterTabUrl(fundingLedgerTabName)
  };

  let activeCycle = null;
  try {
    if (typeof getActiveCycleRow_ === 'function') activeCycle = getActiveCycleRow_();
  } catch (e) {}
  const safeModeActive = typeof isSafeModeActive_ === 'function'
    ? Boolean(isSafeModeActive_(settings, activeCycle))
    : (String((settings && settings.SAFE_MODE_EMAIL_ONLY) || '').trim().toUpperCase() === 'TRUE' ||
       /-DRYRUN$/i.test(String((activeCycle && activeCycle.Cycle_ID) || (settings && settings.ACTIVE_CYCLE_ID) || '')));

  // Wave AD5: Advisor & Committee Audit context integrated with Policy 3.7
  let rawAuditLogJson = String((settings && settings.ADVISOR_COMMITTEE_AUDIT_LOG_JSON) || '').trim();
  if (!rawAuditLogJson) {
    try {
      const settingsTabName = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.SETTINGS) || 'Settings';
      const settingRows = readTabObjects_(settingsTabName);
      const hitRow = settingRows.find(function (r) {
        return String(r.Setting_Key || '').trim() === 'ADVISOR_COMMITTEE_AUDIT_LOG_JSON';
      });
      if (hitRow && hitRow.Value !== undefined && hitRow.Value !== null) {
        rawAuditLogJson = String(hitRow.Value).trim();
      }
    } catch (e) {}
  }
  let auditEntries = [];
  if (typeof parseAdvisorAuditLogEntries_ === 'function') {
    auditEntries = parseAdvisorAuditLogEntries_(rawAuditLogJson);
  } else if (rawAuditLogJson) {
    try {
      const parsedLog = JSON.parse(rawAuditLogJson);
      auditEntries = Array.isArray(parsedLog) ? parsedLog : [];
    } catch (e) { auditEntries = []; }
  }
  const nowRef = new Date();
  const calNow = typeof computeCurrentAcademicCalendar_ === 'function'
    ? computeCurrentAcademicCalendar_(nowRef, activeCycle)
    : null;
  const currentQuarterLabel = (calNow && (calNow.quarterLabel || calNow.quarterCode)) ||
    normalizeTermForEval_(currentUwQuarterCode_(nowRef)) || '';
  const suggestedDeadline = new Date(nowRef.getTime() + 14 * 86400000).toISOString().slice(0, 10);
  const gRec = (profile && profile.gradRecord) || {};
  const liveAdvisorInfo = {
    hasAdvisor: gRec.hasAdvisor || '',
    advisorChair: gRec.mygradAdvisorChair || (Array.isArray(gRec.advisorNames) ? gRec.advisorNames.join(', ') : '') || gRec.chairName || '',
    advisorEmails: gRec.advisorEmails || gRec.chairEmail || '',
    advisorNames: gRec.advisorNames || [],
    chairName: gRec.chairName || '',
    chairEmail: gRec.chairEmail || '',
    hasDocComm: gRec.hasDocComm || '',
    docCommStatus: gRec.docCommStatus || '',
    uwDegrees: gRec.uwDegrees || '',
    entryQuarter: gRec.entryQuarter || '',
    program: gRec.program || (profile && profile.program) || '',
    degLevel: gRec.degLevel || '',
    yearsInProgram: gRec.yearsInProgram,
    mygradSyncedAt: gRec.mygradSnapshotSyncedAt || '',
    currentQuarterLabel: currentQuarterLabel,
    suggestedDeadline: suggestedDeadline
  };
  const advisorCommitteeAudit = typeof buildStudentAdvisorAuditContext_ === 'function'
    ? buildStudentAdvisorAuditContext_(emailLower, auditEntries, liveAdvisorInfo)
    : {
        wasFlaggedInAudit: false,
        currentlyFlagged: false,
        resolvedInMyGrad: false,
        auditQuarter: '',
        auditSentAt: '',
        resolutionDeadline: '',
        auditGaps: [],
        liveGaps: [],
        hasDisbandedCommittee: false,
        prefillPayload: {
          stage: 'NOTIFICATION',
          quarter: currentQuarterLabel,
          resolutionDeadline: suggestedDeadline,
          decisionRationale: '',
          conditionsForResolution: ''
        }
      };
  if (policy37 && typeof policy37 === 'object') {
    policy37.advisorCommitteeAudit = advisorCommitteeAudit;
  }

  const advisingSheetId = String((settings && settings.GRAD_REVIEW_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || '1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q').trim();
  const advisingSheetUrl = advisingSheetId ? ('https://docs.google.com/spreadsheets/d/' + advisingSheetId + '/edit') : masterSheetUrl;
  profile.oeaFileIds = oeaFileIds;
  profile.policy37 = policy37;
  profile.advisorCommitteeAudit = advisorCommitteeAudit;
  profile.masterSheetLinks = masterSheetLinks;
  // Wave AP7: the setting is GRAD_REVIEW_WEB_APP_URL. The old spelling here never matched, so the link fell back to this app.
  const gradWebAppBase = String((settings && settings.GRAD_REVIEW_WEB_APP_URL) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_WEB_APP_URL) || '').trim().replace(/\/+$/, '');
  profile.gpaMeetingLog = {
    canAccess: canAccessGpaLog,
    notes: gpaLogBundle.notes,
    hiddenNotes: gpaLogBundle.hiddenNotes,
    deletedNotes: gpaLogBundle.deletedNotes || [],
    gpaTodosUrl: gradWebAppBase ? (gradWebAppBase + '?view=gpa-todos') : (appUrl ? (appUrl + '?view=gpa-todos') : '?view=gpa-todos'),
    sheetUrl: advisingSheetUrl
  };
  profile.safeModeActive = safeModeActive;
  profile.viewerEmail = actor;
  profile.gpcEmail = String((settings && settings.GPC_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_EMAIL) || '').trim();
  profile.advisorEmail = String((settings && settings.ADVISOR_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.ADVISOR_EMAIL) || 'agp-advisor@uw.edu').trim().toLowerCase();
  markStep('Assemble profile');
  profile.timing = typeof uwTimingReport_ === 'function' ? uwTimingReport_() : null;
  return profile;
}

/**
 * Wave AA8 + AC1: Admin-gated endpoint forcing re-parse of all uploaded OEA PDFs
 * (`OEA_File_IDs`) across a student's Applications rows, returning clear diagnostic
 * counts and message alongside refreshed per-quarter/per-course `oeaScoreSeries`
 * and `oeaMeanAcm`.
 */
function reparseStudentOeaEvals(studentEmail) {
  assertAdmin_();
  const emailLower = String(studentEmail || '').trim().toLowerCase();
  if (!emailLower) throw new Error('Missing student email for OEA re-parse.');
  const appTab = getTab_(CONFIG.TABS.APPLICATIONS);
  const liveHeaders = (appTab && appTab.getLastColumn && appTab.getLastColumn() >= 1)
    ? appTab.getRange(1, 1, 1, appTab.getLastColumn()).getValues()[0].map(function (h) { return String(h || '').trim(); })
    : (typeof SHEET_SCHEMAS_ !== 'undefined' && SHEET_SCHEMAS_.Applications ? SHEET_SCHEMAS_.Applications.slice() : []);

  const allApps = readTabObjects_(CONFIG.TABS.APPLICATIONS);
  const stuApps = allApps.filter(function (a) {
    return String(a.Student_Email || '').trim().toLowerCase() === emailLower;
  });

  let parsedRows = 0;
  let parsedScores = 0;
  let filesChecked = 0;
  let filesSucceeded = 0;
  const ocrErrors = [];
  const noMatchFiles = [];

  stuApps.forEach(function (a) {
    if (!String(a.OEA_File_IDs || '').trim()) return;
    let scores = [];
    if (typeof parseOeaEvaluationsDetailedForRow_ === 'function') {
      const det = parseOeaEvaluationsDetailedForRow_(a, appTab, liveHeaders);
      scores = Array.isArray(det.scores) ? det.scores : [];
      filesChecked += Number(det.filesChecked || 0);
      filesSucceeded += Number(det.filesSucceeded || 0);
      if (Array.isArray(det.ocrErrors) && det.ocrErrors.length) {
        ocrErrors.push.apply(ocrErrors, det.ocrErrors);
      }
      if (Array.isArray(det.noMatchFiles) && det.noMatchFiles.length) {
        noMatchFiles.push.apply(noMatchFiles, det.noMatchFiles);
      }
    } else if (typeof parseOeaEvaluationsForApplicationRow_ === 'function') {
      const fids = String(a.OEA_File_IDs || '').split(/[\s,]+/).filter(Boolean);
      filesChecked += fids.length;
      scores = parseOeaEvaluationsForApplicationRow_(a, appTab, liveHeaders);
      if (scores.length) filesSucceeded += fids.length;
    } else {
      return;
    }
    parsedRows++;
    parsedScores += scores.length;
    if (scores.length) {
      a.OEA_Evals_JSON = JSON.stringify(scores);
      if (typeof summarizeOeaScores_ === 'function') {
        const s = summarizeOeaScores_(scores);
        if (s && s.meanAcm !== null) a.OEA_Mean_ACM = s.meanAcm;
      }
    }
  });

  if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
    SpreadsheetApp.flush();
  }

  let courseTitles = {};
  try {
    courseTitles = buildCourseTitlesMap_(readTabObjects_(CONFIG.TABS.COURSES));
  } catch (e) {}
  const oeaSparkSeries = buildOeaScoreSeries_(stuApps, courseTitles);
  const scoredVals = oeaSparkSeries.filter(function (p) { return p && p.hasScore && p.adjustedMedian !== null; });
  const oeaMeanAcm = scoredVals.length
    ? parseFloat((scoredVals.reduce(function (acc, x) { return acc + Number(x.adjustedMedian); }, 0) / scoredVals.length).toFixed(2))
    : '';

  const count = parsedScores;
  let message = '';
  if (filesChecked === 0) {
    message = 'No OEA evaluation PDFs are linked on this student\'s application(s).';
  } else if (ocrErrors.length > 0 && filesSucceeded === 0) {
    message = 'Could not read ' + ocrErrors.length + ' OEA PDF(s) via Drive OCR (' + ocrErrors[0].error + '). Check Drive file access permissions or verify the uploaded file is a valid PDF.';
  } else if (filesSucceeded > 0 && count === 0) {
    message = 'Read ' + filesSucceeded + ' OEA PDF(s), but no UW OEA summative median or ACM score block was recognized (the PDF may be a scanned image or non-OEA document).';
  } else if (count > 0) {
    message = 'Parsed ' + count + ' per-quarter OEA evaluation(s) from ' + filesSucceeded + ' of ' + filesChecked + ' PDF(s).';
  } else {
    message = 'Checked ' + filesChecked + ' OEA PDF(s), but no OEA summative median or ACM scores were parsed.';
  }

  logAudit_('REPARSE_STUDENT_OEA', 'Student', emailLower, '', parsedRows + ' row(s), ' + parsedScores + ' score(s)', {
    filesChecked: filesChecked,
    filesSucceeded: filesSucceeded,
    ocrErrorsCount: ocrErrors.length,
    noMatchCount: noMatchFiles.length
  });
  return {
    ok: true,
    count: count,
    filesChecked: filesChecked,
    filesSucceeded: filesSucceeded,
    ocrErrors: ocrErrors,
    noMatchFiles: noMatchFiles,
    message: message,
    parsedRows: parsedRows,
    parsedScores: parsedScores,
    oeaSparkSeries: oeaSparkSeries,
    oeaScoreSeries: oeaSparkSeries,
    oeaMeanAcm: oeaMeanAcm
  };
}

// ============================================================================
// Wave L12: Isolated Safe-Mode TA Evaluations Sandbox (TA_Evaluations_SafeMode)
// ============================================================================
// NEVER writes to production TA_EVAL_SPREADSHEET_ID (1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc).
// NEVER emails real instructors, TAs, or agp-advisor@uw.edu — ALL emails redirect
// strictly to GPC_EMAIL (bmarwick@uw.edu) with CC stripped and [SAFE MODE] prefix.

function safeModeEvalTabName_() {
  return (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.TA_EVALUATIONS_SAFEMODE)
    ? CONFIG.TABS.TA_EVALUATIONS_SAFEMODE
    : 'TA_Evaluations_SafeMode';
}

function safeModeEvalHeaders_() {
  if (typeof SHEET_SCHEMAS_ !== 'undefined' && SHEET_SCHEMAS_.TA_Evaluations_SafeMode) {
    return SHEET_SCHEMAS_.TA_Evaluations_SafeMode;
  }
  return [
    'Evaluation_ID', 'Cycle_ID', 'Source_Assignment_ID', 'Course_Code', 'Term',
    'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email', 'Status',
    'Created_Date', 'Completed_Date', 'Last_Action_Date', 'Reminder_Count',
    'Secure_Token', 'Token_Expiry', 'Data_Payload', 'Final_PDF_Link',
    'Final_PDF_File_ID', 'Job_Desc_PDF_URL', 'Timesheet_URL', 'Payload_Version'
  ];
}

function assertSafeModeSandboxAllowed_(settings, cycle) {
  const s = settings || {};
  const c = cycle || {};
  const safeActive = typeof isSafeModeActive_ === 'function'
    ? Boolean(isSafeModeActive_(s, c))
    : (String(s.SAFE_MODE_EMAIL_ONLY || '').trim().toUpperCase() === 'TRUE' ||
       String(c.Status || '').trim().toUpperCase() === 'DRY_RUN' ||
       /-DRYRUN$/i.test(String(c.Cycle_ID || s.ACTIVE_CYCLE_ID || '').trim()));
  if (!safeActive) {
    throw new Error('The Safe Mode sandbox can only be used when Safe Mode is on or a test academic year is selected.');
  }
}

function getSafeModeEvalTab_() {
  const tabName = safeModeEvalTabName_();
  const headers = safeModeEvalHeaders_();
  const ss = getMasterSpreadsheet_();
  let sh = ss.getSheetByName(tabName);
  if (!sh) {
    sh = ss.insertSheet(tabName);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#F5F2F9');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readSafeModeEvalRows_() {
  const tabName = safeModeEvalTabName_();
  try {
    const ss = getMasterSpreadsheet_();
    const sh = ss.getSheetByName(tabName);
    if (!sh || sh.getLastRow() < 2) return [];
    const data = sh.getDataRange().getValues();
    const headers = data.shift().map(function (h) { return String(h || '').trim(); });
    return data.map(function (r, idx) {
      const obj = { _rowNumber: idx + 2 };
      headers.forEach(function (h, i) {
        if (!h) return;
        obj[h] = r[i] instanceof Date ? r[i].toISOString() : r[i];
      });
      return obj;
    }).filter(function (o) {
      return String(o.Evaluation_ID || '').trim() !== '';
    });
  } catch (e) {
    return [];
  }
}

function writeSafeModeEvalRow_(sh, rowNumber, rowObj) {
  const headers = safeModeEvalHeaders_();
  const values = headers.map(function (h) {
    return rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : '';
  });
  sh.getRange(rowNumber, 1, 1, headers.length).setValues([values]);
}

function safeModeSandboxUrl_(appUrl, token) {
  const tok = String(token || '').trim();
  if (!tok) return '';
  const base = String(appUrl || '').trim();
  return (base ? base : '') + '?view=ta-eval-sandbox&token=' + encodeURIComponent(tok);
}

function escapeSafeEvalHtml_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Pure validator for Stage 1 Instructor TA Evaluation submission in Safe Mode.
 */
function validateSafeModeProfEval_(payload) {
  if (!payload || typeof payload !== 'object') return 'Invalid evaluation payload.';
  const duties = Array.isArray(payload.selectedDuties) ? payload.selectedDuties.filter(Boolean) : [];
  if (!duties.length) return 'Please check at least one assigned TA duty from the 30-item checklist.';
  const rating = String(payload.overallRating || '').trim();
  if (!rating) return 'Please select an overall TA performance rating.';
  if (!payload.observationCompleted) return 'Please confirm UW Policy 5.1 classroom or teaching observation was completed.';
  if (!String(payload.strengthsText || '').trim()) return 'Please enter TA strengths and effective contributions.';
  if (!String(payload.growthText || '').trim()) return 'Please enter areas for growth or constructive feedback.';
  return null;
}

/**
 * Pure plain-prose warm-ochre email composer for all Safe-Mode TA Evaluation stages.
 * Always targets ONLY GPC_EMAIL (CC empty) with [SAFE MODE] subject prefix.
 */
function composeSafeModeEvalEmail_(stage, row, opts) {
  const o = opts || {};
  const settings = o.settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const gpcName = String(settings.GPC_NAME || (typeof CONFIG !== 'undefined' && CONFIG.GPC_NAME) || 'Ben Marwick').trim();
  const gpcEmail = String(settings.GPC_EMAIL || 'bmarwick@uw.edu').trim();
  const prefix = '[TA Evaluation]';
  const profName = typeof formatProfessorName_ === 'function'
    ? formatProfessorName_(row.Prof_Name, '')
    : String(row.Prof_Name || '').trim();
  const taName = String(row.TA_Name || 'Teaching Assistant').trim();
  const taFirst = typeof taExtractFirstName_ === 'function'
    ? taExtractFirstName_(row.TA_Name, row.Preferred_First)
    : (typeof firstNameOf_ === 'function' ? firstNameOf_(row.TA_Name) : '');
  const profGreetingLine = profName ? ('Dear ' + profName + ',') : 'Hello,';
  const taGreetingLine = taFirst ? ('Dear ' + taFirst + ',') : 'Hello,';
  const courseCode = String(row.Course_Code || '').trim();
  const term = String(row.Term || '').trim();
  const formUrl = String(o.formUrl || '').trim();
  const pdfUrl = String(o.pdfUrl || row.Final_PDF_Link || '').trim();
  const evalId = String(row.Evaluation_ID || '').trim();
  const st = String(stage || '').trim().toUpperCase();

  let greeting = profGreetingLine;
  let subject = '[SAFE MODE] ' + prefix + ' TA Evaluation — ' + courseCode + ' (' + term + ')';
  let before = [];
  let after = [];
  let templateCode = 'SAFE-EVAL-PROF';

  if (st === 'PROF_EVAL') {
    templateCode = 'SAFE-EVAL-PROF';
    subject = '[SAFE MODE] ' + prefix + ' Action Needed: Complete TA Evaluation — ' + courseCode + ' (' + term + ')';
    before = [
      epara_(
        et_('It is time to complete the end-of-quarter TA evaluation for '),
        eb_(taName),
        et_(' in '),
        eb_(courseCode + ' (' + term + ')'),
        et_('. Please open and submit the '),
        formUrl ? el_('Complete TA Evaluation Form', formUrl) : et_('Complete TA Evaluation Form'),
        et_(' (Stage 1: Instructor Evaluation).')
      )
    ];
    after = [
      epara_(et_('Safe-Mode Dry Run notice: this test email was routed strictly to ' + gpcEmail + ' (no email was sent to the instructor or TA, and live TA_Evaluations was untouched).'))
    ];
  } else if (st === 'TA_RESPONSE') {
    templateCode = 'SAFE-EVAL-TA';
    greeting = taGreetingLine;
    subject = '[SAFE MODE] ' + prefix + ' Action Needed: Review TA Evaluation & Confirm Timesheet — ' + courseCode + ' (' + term + ')';
    before = [
      epara_(
        eb_(profName || 'Your instructor'),
        et_(' has completed Stage 1 of your TA evaluation for '),
        eb_(courseCode + ' (' + term + ')'),
        et_('. Please '),
        formUrl ? el_('Review Evaluation & Confirm Weekly Timesheet', formUrl) : et_('Review Evaluation & Confirm Weekly Timesheet'),
        et_(' to add any written response and confirm your weekly timesheet.')
      )
    ];
    after.push(epara_(et_('Safe-Mode Dry Run notice: this test email was routed strictly to ' + gpcEmail + '.')));
  } else if (st === 'PROF_SIGN') {
    templateCode = 'SAFE-EVAL-SIGN';
    subject = '[SAFE MODE] ' + prefix + ' Action Needed: Final Sign-Off on TA Evaluation — ' + courseCode + ' (' + term + ')';
    before = [
      epara_(
        eb_(taName),
        et_(' has reviewed your evaluation and confirmed their weekly timesheet for '),
        eb_(courseCode + ' (' + term + ')'),
        et_('. Please '),
        formUrl ? el_('Review & Countersign Final TA Evaluation', formUrl) : et_('Review & Countersign Final TA Evaluation'),
        et_(' to complete the evaluation and generate the signed PDF.')
      )
    ];
    after = [
      epara_(et_('Safe-Mode Dry Run notice: this test email was routed strictly to ' + gpcEmail + '.'))
    ];
  } else if (st === 'COMPLETED') {
    templateCode = 'SAFE-EVAL-COMPLETE';
    greeting = profName && taFirst
      ? ('Dear ' + profName + ' and ' + taFirst + ',')
      : (profName ? profGreetingLine : taGreetingLine);
    subject = '[SAFE MODE] ' + prefix + ' Completed TA Evaluation PDF — ' + courseCode + ' (' + term + ')';
    before = [
      epara_(
        et_('The Safe-Mode dry-run TA evaluation for '),
        eb_(taName),
        et_(' in '),
        eb_(courseCode + ' (' + term + ')'),
        et_(' has been countersigned by both parties. '),
        pdfUrl ? el_('Open Signed Evaluation PDF (Safe Mode Dry Run)', pdfUrl) : et_('The watermarked PDF has been archived in Drive.')
      )
    ];
    after = [
      epara_(et_('Safe-Mode Dry Run notice: this email was delivered ONLY to ' + gpcEmail + ' (NOT to agp-advisor@uw.edu, the instructor, or the TA) and the PDF is watermarked NOT FOR PERSONNEL FILE.'))
    ];
  } else {
    // REMINDER
    templateCode = 'SAFE-EVAL-REMINDER';
    const rowSt = String(row.Status || '').trim().toUpperCase();
    const isTaStep = rowSt === 'TA_RESPONSE_PENDING';
    greeting = isTaStep ? taGreetingLine : profGreetingLine;
    const stepLabel = rowSt === 'TA_RESPONSE_PENDING'
      ? 'Stage 2 TA review and timesheet confirmation'
      : (rowSt === 'PROF_SIGN_PENDING' ? 'Stage 3 instructor final sign-off' : 'Stage 1 instructor evaluation');
    subject = '[SAFE MODE] ' + prefix + ' Reminder: TA Evaluation Pending — ' + courseCode + ' (' + term + ')';
    before = [
      epara_(
        et_('Friendly reminder: '),
        eb_(stepLabel),
        et_(' is still pending for '),
        eb_(taName + ' — ' + courseCode + ' (' + term + ')'),
        et_('. Open the form here: '),
        formUrl ? el_('Open TA Evaluation Sandbox Form', formUrl) : et_('Open TA Evaluation Sandbox Form'),
        et_('.')
      )
    ];
    after = [
      epara_(et_('Safe-Mode Dry Run notice: this reminder was delivered ONLY to ' + gpcEmail + '.'))
    ];
  }

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: greeting,
    before: before,
    after: after,
    senderName: gpcName + ', Graduate Program Coordinator (UW Anthropology)',
    systemLabel: 'TA Evaluation System',
    signInNote: 'Safe-Mode Sandbox (' + evalId + '): open while signed in with your @uw.edu account.',
    referenceId: evalId || (courseCode + '-' + term)
  });

  return {
    templateCode: templateCode,
    to: gpcEmail,
    cc: '',
    subject: subject,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

/**
 * Pure HTML builder for the watermarked Safe-Mode Dry Run TA Evaluation PDF.
 */
function buildSafeModeEvalPdfHtml_(row, dataPayload) {
  const p = dataPayload || {};
  const duties = Array.isArray(p.selectedDuties) ? p.selectedDuties : (Array.isArray(p.duties) ? p.duties : []);
  const dutiesHtml = duties.length
    ? '<ul>' + duties.map(function (d) { return '<li>' + escapeSafeEvalHtml_(d) + '</li>'; }).join('') + '</ul>'
    : '<p><em>None recorded</em></p>';

  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;color:#1F2933;margin:28px;line-height:1.45;font-size:12px;}' +
    '.wm{background:#3B3220;color:#FFF8EB;border:2px solid #85754D;padding:10px 14px;text-align:center;font-weight:700;font-size:13px;letter-spacing:.05em;margin-bottom:18px;}' +
    'h1{color:#4B2E83;font-size:18px;margin:0 0 6px;}' +
    'h2{color:#331F5C;font-size:13.5px;border-bottom:1px solid #DCD8E6;padding-bottom:3px;margin:16px 0 6px;}' +
    '.meta{background:#F5F2F9;border:1px solid #DCD8E6;padding:10px 12px;margin-bottom:14px;}' +
    '.box{background:#FAFAFC;border:1px solid #E5E7EB;padding:9px 11px;margin:6px 0;white-space:pre-wrap;}' +
    '.sig{margin-top:16px;padding-top:10px;border-top:2px solid #4B2E83;font-size:11.5px;}' +
    '</style></head><body>' +
    '<div class="wm">SAFE MODE DRY RUN — NOT FOR PERSONNEL FILE</div>' +
    '<h1>UW Anthropology — Teaching Assistant Evaluation</h1>' +
    '<div class="meta">' +
      '<strong>Evaluation ID:</strong> ' + escapeSafeEvalHtml_(row.Evaluation_ID) + ' &nbsp;|&nbsp; ' +
      '<strong>Term:</strong> ' + escapeSafeEvalHtml_(row.Term) + ' &nbsp;|&nbsp; ' +
      '<strong>Course:</strong> ' + escapeSafeEvalHtml_(row.Course_Code) + '<br>' +
      '<strong>Instructor:</strong> ' + escapeSafeEvalHtml_(row.Prof_Name) + ' (' + escapeSafeEvalHtml_(row.Prof_Email) + ')<br>' +
      '<strong>Teaching Assistant:</strong> ' + escapeSafeEvalHtml_(row.TA_Name) + ' (' + escapeSafeEvalHtml_(row.TA_Email) + ')' +
    '</div>' +
    '<h2>Stage 1: Instructor Evaluation</h2>' +
    '<p><strong>Overall Performance Rating:</strong> ' + escapeSafeEvalHtml_(p.overallRating || 'Not specified') + '</p>' +
    '<p><strong>UW Policy 5.1 Teaching Observation Completed:</strong> ' + (p.observationCompleted ? 'Yes' : 'No') +
      (p.observationDate ? (' (' + escapeSafeEvalHtml_(p.observationDate) + ')') : '') +
      (p.observationNote ? (' — ' + escapeSafeEvalHtml_(p.observationNote)) : '') + '</p>' +
    '<p><strong>Assigned Duties Evaluated (' + duties.length + '):</strong></p>' + dutiesHtml +
    '<p><strong>Strengths &amp; Contributions:</strong></p><div class="box">' + escapeSafeEvalHtml_(p.strengthsText || '') + '</div>' +
    '<p><strong>Areas for Growth &amp; Recommendations:</strong></p><div class="box">' + escapeSafeEvalHtml_(p.growthText || '') + '</div>' +
    '<h2>Stage 2: TA Written Response &amp; Weekly Timesheet</h2>' +
    '<p><strong>Weekly Timesheet Confirmed:</strong> ' + (p.timesheetConfirmed || p.timesheetUploaded ? 'Yes' : 'No') +
      (p.timesheetUrl || row.Timesheet_URL ? (' — ' + escapeSafeEvalHtml_(p.timesheetUrl || row.Timesheet_URL)) : '') + '</p>' +
    '<div class="box">' + escapeSafeEvalHtml_(p.taResponseText || 'No additional comments submitted.') + '</div>' +
    '<h2>Stage 3: Final Sign-Off</h2>' +
    (p.profFinalNotes ? ('<div class="box">' + escapeSafeEvalHtml_(p.profFinalNotes) + '</div>') : '') +
    '<div class="sig">' +
      'Instructor Stage 1 Signed: ' + escapeSafeEvalHtml_(p.profSubmittedBy || row.Prof_Email) + ' at ' + escapeSafeEvalHtml_(p.profSubmittedAt || '') + '<br>' +
      'TA Stage 2 Reviewed: ' + escapeSafeEvalHtml_(p.taSubmittedBy || row.TA_Email) + ' at ' + escapeSafeEvalHtml_(p.taSubmittedAt || '') + '<br>' +
      'Instructor Stage 3 Final Countersignature: ' + escapeSafeEvalHtml_(p.profFinalSignedBy || row.Prof_Email) + ' at ' + escapeSafeEvalHtml_(p.profFinalSignedAt || row.Completed_Date || '') +
    '</div></body></html>';
}

function sendSafeModeEvalEmailAndLog_(mail, row, settings) {
  const gpcEmail = String((settings && settings.GPC_EMAIL) || CONFIG.GPC_EMAIL || 'bmarwick@uw.edu').trim();
  const delivered = typeof sendFormattedTaEmail_ === 'function'
    ? sendFormattedTaEmail_({
        to: gpcEmail,
        cc: '',
        subject: mail.subject,
        body: mail.body,
        htmlBody: mail.htmlBody,
        senderName: mail.senderName,
        replyTo: mail.replyTo,
        templateCode: mail.templateCode,
        cycleId: row.Cycle_ID || (settings && settings.ACTIVE_CYCLE_ID) || '',
        entityId: row.Evaluation_ID || ''
      })
    : { to: gpcEmail, cc: '', subject: mail.subject, redirected: true };

  try {
    appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
      Timestamp: new Date().toISOString(),
      Template_Code: mail.templateCode,
      To_Email: delivered.to || gpcEmail,
      CC_Email: '',
      Subject: delivered.subject || mail.subject,
      Cycle_ID: row.Cycle_ID || (settings && settings.ACTIVE_CYCLE_ID) || '',
      Entity_ID: row.Evaluation_ID || '',
      Status: 'SENT_SAFE_MODE',
      Error_Message: ''
    });
  } catch (e) {}
  return delivered.to || gpcEmail;
}

function syncSafeModeEvalBackToAssignment_(sourceAssignmentId, updates) {
  const aid = String(sourceAssignmentId || '').trim();
  if (!aid) return;
  try {
    const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    const rows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
    const match = rows.find(function (a) { return String(a.Assignment_ID || '').trim() === aid; });
    if (!match || !match._rowNumber) return;
    Object.keys(updates || {}).forEach(function (col) {
      const idx = asgHeaders.indexOf(col);
      if (idx !== -1 && updates[col] !== undefined) {
        asgTab.getRange(match._rowNumber, idx + 1).setValue(updates[col]);
      }
    });
  } catch (e) {}
}

/**
 * Internal helper returning live Safe-Mode sandbox evaluation state for Launch & Workbench.
 */
function getSafeModeEvaluationState_(cycleId) {
  const targetCycle = cycleId ? String(cycleId).trim() : '';
  const appUrl = typeof getAppUrl_ === 'function' ? getAppUrl_() : '';
  const allRows = readSafeModeEvalRows_();
  const filtered = targetCycle
    ? allRows.filter(function (r) { return String(r.Cycle_ID || '').trim() === targetCycle; })
    : allRows;

  const byStatus = {
    NOT_STARTED: 0,
    PROF_EVAL_PENDING: 0,
    TA_RESPONSE_PENDING: 0,
    PROF_SIGN_PENDING: 0,
    COMPLETED: 0
  };

  const rows = filtered.map(function (r) {
    const st = String(r.Status || 'NOT_STARTED').trim().toUpperCase();
    if (byStatus[st] !== undefined) byStatus[st]++;
    else byStatus[st] = 1;
    return {
      evalId: String(r.Evaluation_ID || '').trim(),
      cycleId: String(r.Cycle_ID || '').trim(),
      sourceAssignmentId: String(r.Source_Assignment_ID || '').trim(),
      courseCode: String(r.Course_Code || '').trim(),
      term: String(r.Term || '').trim(),
      profName: String(r.Prof_Name || '').trim(),
      profEmail: String(r.Prof_Email || '').trim(),
      taName: String(r.TA_Name || '').trim(),
      taEmail: String(r.TA_Email || '').trim(),
      status: st,
      reminderCount: Number(r.Reminder_Count || 0),
      lastActionDate: String(r.Last_Action_Date || '').trim(),
      completedDate: String(r.Completed_Date || '').trim(),
      formUrl: safeModeSandboxUrl_(appUrl, r.Secure_Token),
      pdfUrl: String(r.Final_PDF_Link || '').trim()
    };
  });

  return {
    count: rows.length,
    byStatus: byStatus,
    rows: rows
  };
}

function getSafeModeEvaluationState(cycleId) {
  assertAdmin_();
  const cycle = getActiveCycleRow_();
  return getSafeModeEvaluationState_(cycleId || cycle.Cycle_ID);
}

/**
 * Step 1 of Safe-Mode TA Evaluations Sandbox: pushes active-cycle quarterly
 * assignments into local `TA_Evaluations_SafeMode` (never touches live TA_Evaluations).
 */
function pushQuarterToTaEvaluationsSafeMode(quarterInput) {
  const actor = assertAdmin_();
  const targetTerm = normalizeTermForEval_(quarterInput);
  if (!targetTerm) throw new Error('Specify a quarter such as "Autumn 2026" or "AUT26".');

  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  assertSafeModeSandboxAllowed_(settings, cycle);

  const sh = getSafeModeEvalTab_();
  const headers = safeModeEvalHeaders_();
  const existingRows = readSafeModeEvalRows_();
  const existingKeys = new Set();
  let maxNum = 0;
  existingRows.forEach(function (r) {
    const k = [
      normalizeTermForEval_(r.Term),
      normCodeKey_(r.Course_Code),
      String(r.TA_Email || '').trim().toLowerCase()
    ].join('|');
    existingKeys.add(k);
    const m = String(r.Evaluation_ID || '').match(/(\d+)$/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  });

  const jdByAsg = {};
  try {
    readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS).forEach(function (jd) {
      if (jd && jd.Assignment_ID && String(jd.Status || '').toUpperCase() !== 'SUPERSEDED') {
        jdByAsg[String(jd.Assignment_ID).trim()] = jd;
      }
    });
  } catch (e) {}

  const sandboxStatuses = ['PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE'];
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
    return String(a.Cycle_ID || '').trim() === String(cycle.Cycle_ID || '').trim() &&
      normalizeTermForEval_(a.Quarter) === targetTerm &&
      sandboxStatuses.indexOf(String(a.Assignment_Status || 'PROPOSED').toUpperCase().trim()) !== -1 &&
      String(a.TA_Email || '').trim() !== '';
  });

  const nowIso = new Date().toISOString();
  let pushed = 0;
  let skipped = 0;

  assignments.forEach(function (a) {
    const key = [targetTerm, normCodeKey_(a.Course_Code), String(a.TA_Email).trim().toLowerCase()].join('|');
    if (existingKeys.has(key)) {
      skipped++;
      return;
    }
    maxNum++;
    const evalId = 'SAFE-EVAL-' + maxNum;
    const jd = jdByAsg[String(a.Assignment_ID || '').trim()] || null;
    let initialDuties = [];
    if (jd && jd.Duties_JSON) {
      try { initialDuties = JSON.parse(jd.Duties_JSON); } catch (e) {}
    }

    const rowObj = {
      Evaluation_ID: evalId,
      Cycle_ID: cycle.Cycle_ID,
      Source_Assignment_ID: a.Assignment_ID || '',
      Course_Code: a.Course_Code || '',
      Term: targetTerm,
      Prof_Name: a.Instructor_Name || '',
      Prof_Email: String(a.Instructor_Email || '').trim(),
      TA_Name: a.TA_Name || '',
      TA_Email: String(a.TA_Email || '').trim(),
      Status: 'NOT_STARTED',
      Created_Date: nowIso,
      Completed_Date: '',
      Last_Action_Date: nowIso,
      Reminder_Count: 0,
      Secure_Token: '',
      Token_Expiry: '',
      Data_Payload: JSON.stringify({
        sourceAssignmentId: a.Assignment_ID || '',
        duties: initialDuties,
        jobDescPdfUrl: a.Job_Desc_PDF_URL || (jd && jd.PDF_URL) || '',
        timesheetUrl: a.Timesheet_URL || ''
      }),
      Final_PDF_Link: '',
      Final_PDF_File_ID: '',
      Job_Desc_PDF_URL: a.Job_Desc_PDF_URL || (jd && jd.PDF_URL) || '',
      Timesheet_URL: a.Timesheet_URL || '',
      Payload_Version: 1
    };

    sh.appendRow(headers.map(function (h) { return rowObj[h] !== undefined ? rowObj[h] : ''; }));
    syncSafeModeEvalBackToAssignment_(a.Assignment_ID, { Eval_ID: evalId, Eval_Status: 'NOT_STARTED' });
    existingKeys.add(key);
    pushed++;
  });

  try { SpreadsheetApp.flush(); } catch (e) {}
  logAudit_('PUSH_TO_TA_EVALUATIONS_SAFE_MODE', 'Quarter', targetTerm, '', pushed + ' pushed', {
    skipped: skipped,
    cycleId: cycle.Cycle_ID,
    actor: actor
  });

  return {
    term: targetTerm,
    pushed: pushed,
    skipped: skipped,
    totalInSandbox: existingRows.length + pushed
  };
}

/**
 * Step 2 of Safe-Mode TA Evaluations Sandbox: launches up to `opts.limit` NOT_STARTED
 * rows to PROF_EVAL_PENDING and emails Stage 1 invites ONLY to GPC_EMAIL.
 */
function launchSafeModeEvaluations(opts) {
  const actor = assertAdmin_();
  const o = opts || {};
  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  assertSafeModeSandboxAllowed_(settings, cycle);

  const sh = getSafeModeEvalTab_();
  const allRows = readSafeModeEvalRows_();
  const filterTerm = o.quarter ? normalizeTermForEval_(o.quarter) : '';
  const evalIdSet = Array.isArray(o.evalIds) && o.evalIds.length
    ? new Set(o.evalIds.map(function (id) { return String(id).trim(); }))
    : null;

  let candidates = allRows.filter(function (r) {
    if (String(r.Status || '').trim().toUpperCase() !== 'NOT_STARTED') return false;
    if (filterTerm && normalizeTermForEval_(r.Term) !== filterTerm) return false;
    if (evalIdSet && !evalIdSet.has(String(r.Evaluation_ID || '').trim())) return false;
    return true;
  });

  const limitNum = Number(o.limit || 0);
  if (limitNum > 0) candidates = candidates.slice(0, limitNum);

  const appUrl = getAppUrl_();
  const nowIso = new Date().toISOString();
  const expiryIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const items = [];
  let deliveredTo = String(settings.GPC_EMAIL || CONFIG.GPC_EMAIL || 'bmarwick@uw.edu').trim();

  candidates.forEach(function (r) {
    const token = Utilities.getUuid();
    const formUrl = safeModeSandboxUrl_(appUrl, token);
    const updated = Object.assign({}, r, {
      Status: 'PROF_EVAL_PENDING',
      Secure_Token: token,
      Token_Expiry: expiryIso,
      Last_Action_Date: nowIso
    });
    writeSafeModeEvalRow_(sh, r._rowNumber, updated);

    const mail = composeSafeModeEvalEmail_('PROF_EVAL', updated, { settings: settings, formUrl: formUrl });
    deliveredTo = sendSafeModeEvalEmailAndLog_(mail, updated, settings);
    syncSafeModeEvalBackToAssignment_(updated.Source_Assignment_ID, {
      Eval_ID: updated.Evaluation_ID,
      Eval_Status: 'PROF_EVAL_PENDING'
    });
    items.push({
      evalId: updated.Evaluation_ID,
      courseCode: updated.Course_Code,
      taName: updated.TA_Name,
      profName: updated.Prof_Name,
      formUrl: formUrl
    });
  });

  try { SpreadsheetApp.flush(); } catch (e) {}
  logAudit_('LAUNCH_SAFE_MODE_EVALUATIONS', 'Cycle', cycle.Cycle_ID, '', items.length + ' launched', {
    term: filterTerm || 'ALL',
    deliveredTo: deliveredTo,
    actor: actor
  });

  return {
    launched: items.length,
    deliveredTo: deliveredTo,
    items: items
  };
}

function findSafeModeEvalRowByToken_(token, isAdmin) {
  const tok = String(token || '').trim();
  if (!tok) throw new Error('Missing Safe-Mode evaluation token.');
  const rows = readSafeModeEvalRows_();
  let match = rows.find(function (r) { return String(r.Secure_Token || '').trim() === tok; }) || null;
  if (!match && isAdmin) {
    match = rows.find(function (r) { return String(r.Evaluation_ID || '').trim() === tok; }) || null;
  }
  if (!match) {
    throw new Error('This Safe-Mode evaluation link has already advanced to the next stage or expired. Use the newest link or open it from Launch Step 6.');
  }
  // Wave AW Part 2 (SEC-17): Enforce Token_Expiry on active Safe-Mode evaluation links.
  const statusNow = String(match.Status || '').trim().toUpperCase();
  if (statusNow !== 'COMPLETED' && match.Token_Expiry) {
    const expMs = Date.parse(String(match.Token_Expiry));
    if (!isNaN(expMs) && expMs < Date.now()) {
      throw new Error('This Safe-Mode evaluation link has expired. Ask the Graduate Program Coordinator to re-issue the link.');
    }
  }
  return match;
}

function getSafeModeEvaluationFormData(token) {
  const viewer = assertUwUser_();
  const isAdmin = typeof isAdminEmail_ === 'function'
    ? isAdminEmail_(viewer)
    : (CONFIG.ADMIN_EMAILS.indexOf(viewer) !== -1);
  const row = findSafeModeEvalRowByToken_(token, isAdmin);

  const profEmail = String(row.Prof_Email || '').trim().toLowerCase();
  const taEmail = String(row.TA_Email || '').trim().toLowerCase();
  const canActAsInstructor = Boolean(isAdmin || (viewer && viewer === profEmail));
  const canActAsTa = Boolean(isAdmin || (viewer && viewer === taEmail));
  if (!canActAsInstructor && !canActAsTa) {
    throw new Error('This Safe-Mode TA evaluation link is restricted to the assigned instructor, TA, or Graduate Program Coordinator.');
  }

  let parsed = {};
  try { parsed = JSON.parse(row.Data_Payload || '{}'); } catch (e) {}
  const appUrl = getAppUrl_();

  return {
    safeMode: true,
    viewerEmail: viewer,
    isAdmin: isAdmin,
    canActAsInstructor: canActAsInstructor,
    canActAsTa: canActAsTa,
    appUrl: appUrl,
    dutyList: typeof DUTY_LIST_ !== 'undefined' ? DUTY_LIST_ : [],
    timesheetUrl: String(row.Timesheet_URL || parsed.timesheetUrl || '').trim(),
    jobDescPdfUrl: String(row.Job_Desc_PDF_URL || parsed.jobDescPdfUrl || '').trim(),
    payload: parsed,
    evaluation: {
      evalId: String(row.Evaluation_ID || '').trim(),
      cycleId: String(row.Cycle_ID || '').trim(),
      sourceAssignmentId: String(row.Source_Assignment_ID || '').trim(),
      courseCode: String(row.Course_Code || '').trim(),
      term: String(row.Term || '').trim(),
      profName: String(row.Prof_Name || '').trim(),
      profEmail: String(row.Prof_Email || '').trim(),
      taName: String(row.TA_Name || '').trim(),
      taEmail: String(row.TA_Email || '').trim(),
      status: String(row.Status || 'NOT_STARTED').trim().toUpperCase(),
      completedDate: String(row.Completed_Date || '').trim(),
      pdfUrl: String(row.Final_PDF_Link || '').trim()
    }
  };
}

function withEvalBridgeScriptLock_(fn) {
  const lock = (typeof LockService !== 'undefined' && LockService && typeof LockService.getScriptLock === 'function')
    ? LockService.getScriptLock()
    : null;
  if (lock && !lock.tryLock(25000)) {
    throw new Error('Another evaluation action is currently in progress. Please retry in a few seconds.');
  }
  try {
    return fn();
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

function submitSafeModeProfEval(token, payload) {
  return withEvalBridgeScriptLock_(function () {
  const viewer = assertUwUser_();
  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  assertSafeModeSandboxAllowed_(settings, cycle);

  const isAdmin = typeof isAdminEmail_ === 'function' ? isAdminEmail_(viewer) : false;
  const row = findSafeModeEvalRowByToken_(token, isAdmin);
  const st1 = String(row.Status || '').trim().toUpperCase();
  if (st1 !== 'PROF_EVAL_PENDING') {
    throw new Error('Stage 1 cannot be submitted because this evaluation is currently in status: ' + (st1 || 'UNKNOWN') + '.');
  }
  const profEmail = String(row.Prof_Email || '').trim().toLowerCase();
  if (!isAdmin && viewer !== profEmail) {
    throw new Error('Only the course instructor or GPC admin may submit Stage 1.');
  }
  const err = validateSafeModeProfEval_(payload);
  if (err) throw new Error(err);

  let parsed = {};
  try { parsed = JSON.parse(row.Data_Payload || '{}'); } catch (e) {}
  const nowIso = new Date().toISOString();
  const nextToken = Utilities.getUuid();
  const expiryIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const appUrl = getAppUrl_();
  const nextFormUrl = safeModeSandboxUrl_(appUrl, nextToken);

  const nextPayload = Object.assign({}, parsed, {
    selectedDuties: payload.selectedDuties,
    overallRating: String(payload.overallRating || '').trim(),
    observationCompleted: Boolean(payload.observationCompleted),
    observationDate: String(payload.observationDate || '').trim(),
    observationNote: String(payload.observationNote || '').trim(),
    strengthsText: String(payload.strengthsText || '').trim(),
    growthText: String(payload.growthText || '').trim(),
    profSubmittedAt: nowIso,
    profSubmittedBy: viewer
  });

  const updated = Object.assign({}, row, {
    Status: 'TA_RESPONSE_PENDING',
    Secure_Token: nextToken,
    Token_Expiry: expiryIso,
    Last_Action_Date: nowIso,
    Data_Payload: JSON.stringify(nextPayload)
  });

  const sh = getSafeModeEvalTab_();
  writeSafeModeEvalRow_(sh, row._rowNumber, updated);
  try { SpreadsheetApp.flush(); } catch (e) {}

  const mail = composeSafeModeEvalEmail_('TA_RESPONSE', updated, {
    settings: settings,
    formUrl: nextFormUrl,
    timesheetUrl: updated.Timesheet_URL || nextPayload.timesheetUrl || ''
  });
  const deliveredTo = sendSafeModeEvalEmailAndLog_(mail, updated, settings);
  syncSafeModeEvalBackToAssignment_(updated.Source_Assignment_ID, {
    Eval_ID: updated.Evaluation_ID,
    Eval_Status: 'TA_RESPONSE_PENDING'
  });

  return {
    ok: true,
    evalId: updated.Evaluation_ID,
    status: 'TA_RESPONSE_PENDING',
    nextToken: nextToken,
    nextFormUrl: nextFormUrl,
    deliveredTo: deliveredTo
  };
  });
}

function submitSafeModeTaResponse(token, payload) {
  return withEvalBridgeScriptLock_(function () {
  const viewer = assertUwUser_();
  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  assertSafeModeSandboxAllowed_(settings, cycle);

  const isAdmin = typeof isAdminEmail_ === 'function' ? isAdminEmail_(viewer) : false;
  const row = findSafeModeEvalRowByToken_(token, isAdmin);
  const st2 = String(row.Status || '').trim().toUpperCase();
  if (st2 !== 'TA_RESPONSE_PENDING') {
    throw new Error('Stage 2 cannot be submitted because this evaluation is currently in status: ' + (st2 || 'UNKNOWN') + '.');
  }
  const taEmail = String(row.TA_Email || '').trim().toLowerCase();
  if (!isAdmin && viewer !== taEmail) {
    throw new Error('Only the assigned TA or GPC admin may submit Stage 2.');
  }

  const p = payload || {};
  const rawTsUrl = String(p.timesheetUrl || row.Timesheet_URL || '').trim();
  let tsUrl = '';
  if (rawTsUrl) {
    tsUrl = typeof safeHref_ === 'function'
      ? safeHref_(rawTsUrl, { googleDocsOnly: true })
      : (/^https:\/\/(docs|drive)\.google\.com\/[^\s"'<>]+$/i.test(rawTsUrl) ? rawTsUrl : '');
    if (!tsUrl) {
      throw new Error('Timesheet URL must be a valid Google Docs or Google Drive https:// link.');
    }
  }
  const tsConfirmed = Boolean(p.timesheetConfirmed || tsUrl);
  if (!tsConfirmed) {
    throw new Error('Please confirm your weekly TA timesheet before advancing to instructor final sign-off.');
  }

  let parsed = {};
  try { parsed = JSON.parse(row.Data_Payload || '{}'); } catch (e) {}
  const nowIso = new Date().toISOString();
  const nextToken = Utilities.getUuid();
  const expiryIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const appUrl = getAppUrl_();
  const nextFormUrl = safeModeSandboxUrl_(appUrl, nextToken);

  const nextPayload = Object.assign({}, parsed, {
    taResponseText: String(p.taResponseText || '').trim(),
    timesheetConfirmed: true,
    timesheetUploaded: true,
    timesheetUrl: tsUrl,
    taSubmittedAt: nowIso,
    taSubmittedBy: viewer
  });

  const updated = Object.assign({}, row, {
    Status: 'PROF_SIGN_PENDING',
    Secure_Token: nextToken,
    Token_Expiry: expiryIso,
    Last_Action_Date: nowIso,
    Timesheet_URL: tsUrl || row.Timesheet_URL || '',
    Data_Payload: JSON.stringify(nextPayload)
  });

  const sh = getSafeModeEvalTab_();
  writeSafeModeEvalRow_(sh, row._rowNumber, updated);
  try { SpreadsheetApp.flush(); } catch (e) {}

  const mail = composeSafeModeEvalEmail_('PROF_SIGN', updated, {
    settings: settings,
    formUrl: nextFormUrl
  });
  const deliveredTo = sendSafeModeEvalEmailAndLog_(mail, updated, settings);
  syncSafeModeEvalBackToAssignment_(updated.Source_Assignment_ID, {
    Eval_ID: updated.Evaluation_ID,
    Eval_Status: 'PROF_SIGN_PENDING',
    Eval_Timesheet_Uploaded: 'YES'
  });

  return {
    ok: true,
    evalId: updated.Evaluation_ID,
    status: 'PROF_SIGN_PENDING',
    nextToken: nextToken,
    nextFormUrl: nextFormUrl,
    deliveredTo: deliveredTo
  };
  });
}

function submitSafeModeProfFinalSign(token, payload) {
  return withEvalBridgeScriptLock_(function () {
  const viewer = assertUwUser_();
  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  assertSafeModeSandboxAllowed_(settings, cycle);

  const isAdmin = typeof isAdminEmail_ === 'function' ? isAdminEmail_(viewer) : false;
  const row = findSafeModeEvalRowByToken_(token, isAdmin);
  const st3 = String(row.Status || '').trim().toUpperCase();
  if (st3 !== 'PROF_SIGN_PENDING') {
    throw new Error('Stage 3 cannot be submitted because this evaluation is currently in status: ' + (st3 || 'UNKNOWN') + '.');
  }
  const profEmail = String(row.Prof_Email || '').trim().toLowerCase();
  if (!isAdmin && viewer !== profEmail) {
    throw new Error('Only the course instructor or GPC admin may countersign Stage 3.');
  }

  const p = payload || {};
  let parsed = {};
  try { parsed = JSON.parse(row.Data_Payload || '{}'); } catch (e) {}
  const nowIso = new Date().toISOString();

  const nextPayload = Object.assign({}, parsed, {
    profFinalNotes: String(p.profFinalNotes || '').trim(),
    profFinalSignedAt: nowIso,
    profFinalSignedBy: viewer
  });

  const pdfHtml = buildSafeModeEvalPdfHtml_(Object.assign({}, row, { Completed_Date: nowIso }), nextPayload);
  const safeFileName = 'SAFE_MODE_TA_Eval_' + String(row.Evaluation_ID || 'EVAL').replace(/[^A-Za-z0-9_-]/g, '_') + '.pdf';
  let pdfFileId = '';
  let pdfUrl = '';
  try {
    if (typeof Utilities !== 'undefined' && typeof DriveApp !== 'undefined' && Utilities.newBlob) {
      const pdfBlob = Utilities.newBlob(pdfHtml, 'text/html', safeFileName.replace(/\.pdf$/, '.html')).getAs('application/pdf').setName(safeFileName);
      const folder = settings.ARCHIVE_FOLDER_ID ? DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID) : DriveApp.getRootFolder();
      const created = folder.createFile(pdfBlob);
      if (typeof uwSetDriveFilePrivate_ === 'function') uwSetDriveFilePrivate_(created);
      pdfFileId = created.getId();
      pdfUrl = created.getUrl ? created.getUrl() : ('https://drive.google.com/file/d/' + pdfFileId + '/view');
    } else {
      pdfFileId = 'SAFE-PDF-' + String(row.Evaluation_ID || 'TEST');
      pdfUrl = 'https://drive.google.com/file/d/' + pdfFileId + '/view';
    }
  } catch (pdfErr) {
    pdfFileId = 'SAFE-PDF-' + String(row.Evaluation_ID || 'TEST');
    pdfUrl = 'https://drive.google.com/file/d/' + pdfFileId + '/view';
  }

  const updated = Object.assign({}, row, {
    Status: 'COMPLETED',
    Secure_Token: '',
    Token_Expiry: '',
    Completed_Date: nowIso,
    Last_Action_Date: nowIso,
    Final_PDF_Link: pdfUrl,
    Final_PDF_File_ID: pdfFileId,
    Data_Payload: JSON.stringify(nextPayload)
  });

  const sh = getSafeModeEvalTab_();
  writeSafeModeEvalRow_(sh, row._rowNumber, updated);
  try { SpreadsheetApp.flush(); } catch (e) {}

  const mail = composeSafeModeEvalEmail_('COMPLETED', updated, {
    settings: settings,
    pdfUrl: pdfUrl
  });
  const deliveredTo = sendSafeModeEvalEmailAndLog_(mail, updated, settings);

  syncSafeModeEvalBackToAssignment_(updated.Source_Assignment_ID, {
    Eval_ID: updated.Evaluation_ID,
    Eval_Status: 'COMPLETED',
    Eval_Timesheet_Uploaded: 'YES',
    Eval_PDF_URL: pdfUrl
  });

  try {
    if (typeof clearAssignmentLifecycleSyncGate_ === 'function') {
      clearAssignmentLifecycleSyncGate_(updated.Cycle_ID || cycle.Cycle_ID);
    }
    if (typeof syncAssignmentLifecycleStatuses_ === 'function') {
      syncAssignmentLifecycleStatuses_(updated.Cycle_ID || cycle.Cycle_ID);
    }
  } catch (e) {}

  return {
    ok: true,
    evalId: updated.Evaluation_ID,
    status: 'COMPLETED',
    pdfUrl: pdfUrl,
    deliveredTo: deliveredTo
  };
  });
}

function sendSafeModeEvalReminder(evalId) {
  const actor = assertAdmin_();
  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  assertSafeModeSandboxAllowed_(settings, cycle);

  const targetId = String(evalId || '').trim();
  const rows = readSafeModeEvalRows_();
  const row = rows.find(function (r) { return String(r.Evaluation_ID || '').trim() === targetId; });
  if (!row) throw new Error('Safe-Mode evaluation not found: ' + targetId);

  const st = String(row.Status || '').trim().toUpperCase();
  if (['PROF_EVAL_PENDING', 'TA_RESPONSE_PENDING', 'PROF_SIGN_PENDING'].indexOf(st) === -1) {
    throw new Error('Reminders can only be sent for pending Safe-Mode evaluations (current status: ' + st + ').');
  }

  const appUrl = getAppUrl_();
  let token = String(row.Secure_Token || '').trim();
  if (!token) token = Utilities.getUuid();
  const formUrl = safeModeSandboxUrl_(appUrl, token);
  const nowIso = new Date().toISOString();
  const nextCount = Number(row.Reminder_Count || 0) + 1;

  const updated = Object.assign({}, row, {
    Secure_Token: token,
    Reminder_Count: nextCount,
    Last_Action_Date: nowIso
  });

  const sh = getSafeModeEvalTab_();
  writeSafeModeEvalRow_(sh, row._rowNumber, updated);
  try { SpreadsheetApp.flush(); } catch (e) {}

  const mail = composeSafeModeEvalEmail_('REMINDER', updated, { settings: settings, formUrl: formUrl });
  const deliveredTo = sendSafeModeEvalEmailAndLog_(mail, updated, settings);
  logAudit_('SEND_SAFE_MODE_EVAL_REMINDER', 'Evaluation', targetId, String(nextCount - 1), String(nextCount), {
    status: st,
    deliveredTo: deliveredTo,
    actor: actor
  });

  return {
    ok: true,
    evalId: targetId,
    status: st,
    reminderCount: nextCount,
    deliveredTo: deliveredTo
  };
}

function cleanupSafeModeEvaluations() {
  const actor = assertAdmin_();
  const settings = getSettings_();
  const cycle = getActiveCycleRow_();
  assertSafeModeSandboxAllowed_(settings, cycle);

  const sh = getSafeModeEvalTab_();
  const headers = safeModeEvalHeaders_();
  const existing = readSafeModeEvalRows_();
  const clearedRows = existing.length;
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).clearContent();
  }

  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const isActiveDryRun = String(cycle.Status || '').trim().toUpperCase() === 'DRY_RUN' ||
    /-DRYRUN$/i.test(String(cycle.Cycle_ID || '').trim());
  let resetAssignments = 0;

  assignments.forEach(function (a) {
    const cid = String(a.Cycle_ID || '').trim();
    const isDryRow = /-DRYRUN$/i.test(cid) || (isActiveDryRun && cid === String(cycle.Cycle_ID || '').trim());
    if (!isDryRow) return;
    if (!a.Eval_ID && !a.Eval_Status && !a.Eval_Timesheet_Uploaded && !a.Eval_PDF_URL) return;
    ['Eval_ID', 'Eval_Status', 'Eval_Timesheet_Uploaded', 'Eval_PDF_URL'].forEach(function (col) {
      const idx = asgHeaders.indexOf(col);
      if (idx !== -1) asgTab.getRange(a._rowNumber, idx + 1).setValue('');
    });
    resetAssignments++;
  });

  try { SpreadsheetApp.flush(); } catch (e) {}
  logAudit_('CLEANUP_SAFE_MODE_EVALUATIONS', 'Cycle', cycle.Cycle_ID, String(clearedRows), '0', {
    clearedRows: clearedRows,
    resetAssignments: resetAssignments,
    actor: actor
  });

  return { clearedRows: clearedRows, resetAssignments: resetAssignments };
}

// ============================================================================
// Wave O7: Full Live TA Evaluation Control from Launch & Workbench
// ============================================================================
// All live mutating endpoints call assertAdmin_() AND assertCanPushToTaEvaluations_()
// so Safe Mode / -DRYRUN cycles can never write to TA_EVAL_SPREADSHEET_ID.

const LIVE_EVAL_POLICY_URLS_ = {
  eo28: 'https://policy.uw.edu/directory/po/executive-orders/eo-28-graduate-student-service-appointments/',
  gs51: 'https://grad.uw.edu/policies/5-1-departmental-responsibilities-regarding-instruction-by-tas/',
  contract: 'https://hr.uw.edu/labor/academic-and-student-unions/uaw-ase/ase-contract'
};

/**
 * Pure helper (Wave O7): compute the next sequential EVAL-<num> integer
 * (starting at 1001, matching ta-evaluation-workflow/SheetAdmin.gs).
 */
function nextLiveEvaluationNumber_(evalRows) {
  let max = 1000;
  (evalRows || []).forEach(function (r) {
    const raw = (r && typeof r === 'object')
      ? (r.Evaluation_ID || r.evaluationId || '')
      : r;
    const m = String(raw || '').trim().match(/^EVAL-(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > max) max = n;
    }
  });
  return max + 1;
}

const TA_EVAL_SETTINGS_TAB_NAME_ = 'Settings';
const TA_EVAL_SETTINGS_HEADERS_ = ['Section', 'Setting', 'Value', 'Description'];
const TA_EVAL_TOKEN_GRACE_DAYS_ = 60;
const TA_EVAL_DEFAULT_DEADLINES_ = {
  prof_eval: 14,
  ta_respond: 7,
  prof_sign: 0,
  minStepDays: 3,
  dueDays: 14,
  reminderIntervalDays: 5,
  maxReminders: 2,
  tokenTtlDays: 90,
  evalMinutes: 10
};

/**
 * Pure helper: computes a token expiry ISO string that is at least tokenTtlDays from `nowDate`
 * AND at least TA_EVAL_TOKEN_GRACE_DAYS_ (60) days past the term's quarter end date (if known),
 * mirroring ta-evaluation-workflow/Config.gs computeTokenExpiryIso_().
 */
function computeTaEvalTokenExpiryIso_(term, nowDate, evalSettings) {
  const begin = (nowDate instanceof Date && !isNaN(nowDate.getTime())) ? nowDate : new Date();
  const dayMs = 24 * 60 * 60 * 1000;
  const es = evalSettings || {};
  const ttlDays = (es.tokenTtlDays !== undefined && es.tokenTtlDays !== null && Number(es.tokenTtlDays) > 0)
    ? Number(es.tokenTtlDays)
    : TA_EVAL_DEFAULT_DEADLINES_.tokenTtlDays;
  let expiryMs = begin.getTime() + ttlDays * dayMs;

  let end = null;
  const qKey = typeof quarterKey_ === 'function' ? quarterKey_(term) : null;
  if (qKey && es.quarterEndDates && es.quarterEndDates[qKey]) {
    const iso = String(es.quarterEndDates[qKey]).trim();
    if (isValidTaEvalIsoDate_(iso)) {
      const p = iso.split('-').map(Number);
      end = new Date(Date.UTC(p[0], p[1] - 1, p[2], 20, 0, 0));
    }
  }
  if (!end && typeof quarterEndDate_ === 'function') {
    end = quarterEndDate_(term);
  }
  if (end && !isNaN(end.getTime())) {
    const graceMs = end.getTime() + TA_EVAL_TOKEN_GRACE_DAYS_ * dayMs;
    if (graceMs > expiryMs) expiryMs = graceMs;
  }
  return new Date(expiryMs).toISOString();
}

/**
 * Pure helper: recovers the active pending stage for a legacy ESCALATED row from its Data_Payload.
 */
function inferPendingStageForTaEvalPayload_(rawPayload) {
  let payload = {};
  if (rawPayload && typeof rawPayload === 'object') {
    payload = rawPayload;
  } else if (typeof rawPayload === 'string' && rawPayload.trim()) {
    try {
      const parsed = JSON.parse(rawPayload);
      if (parsed && typeof parsed === 'object') payload = parsed;
    } catch (e) {}
  }
  const savedStage = String(payload.escalatedStage || '').trim().toUpperCase();
  if (savedStage === 'PROF_EVAL_PENDING' || savedStage === 'TA_RESPONSE_PENDING' || savedStage === 'PROF_SIGN_PENDING') {
    return savedStage;
  }
  if (payload.taSignatureName || payload.taSignatureTimestamp ||
      (payload.responses && (payload.responses.self_eval || payload.responses.context || payload.responses.looking_ahead))) {
    return 'PROF_SIGN_PENDING';
  }
  if (payload.signatureName || payload.signatureTimestamp) {
    return 'TA_RESPONSE_PENDING';
  }
  return 'PROF_EVAL_PENDING';
}

function isValidTaEvalIsoDate_(iso) {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function formatTaEvalIsoDateCell_(val, tz) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const zone = tz || 'America/Los_Angeles';
    if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
      return Utilities.formatDate(val, zone, 'yyyy-MM-dd');
    }
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(val);
  }
  const s = String(val).trim();
  if (!s) return null;
  if (isValidTaEvalIsoDate_(s)) return s;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    const iso = us[3] + '-' + String(us[1]).padStart(2, '0') + '-' + String(us[2]).padStart(2, '0');
    return isValidTaEvalIsoDate_(iso) ? iso : null;
  }
  return null;
}

function parseTaEvalIntCell_(val, minVal, maxVal) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  const s = String(val).trim();
  if (!s || !/^-?\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  if (isNaN(n)) return null;
  if (minVal !== undefined && n < minVal) return null;
  if (maxVal !== undefined && n > maxVal) return null;
  return n;
}

function canonicalTaEvalSettingKey_(rawKey) {
  const k = String(rawKey || '').trim();
  if (!k) return '';
  const stripped = k.indexOf('QUARTER_END.') === 0 ? k.slice('QUARTER_END.'.length).trim() : k;
  const qk = typeof quarterKey_ === 'function' ? quarterKey_(stripped) : null;
  if (qk) return 'QUARTER_END.' + qk;
  return k;
}

/**
 * Pure parser: reads rows from the companion TA Evaluation spreadsheet's `Settings` tab
 * and merges deadline/schedule overrides over Config.gs defaults.
 */
function parseExternalTaEvalSettings_(rows, tz) {
  const quarterEndDates = Object.assign({}, typeof QUARTER_END_DATES_ !== 'undefined' ? QUARTER_END_DATES_ : {});
  const out = {
    stepDaysBeforeEnd: {
      prof_eval: TA_EVAL_DEFAULT_DEADLINES_.prof_eval,
      ta_respond: TA_EVAL_DEFAULT_DEADLINES_.ta_respond,
      prof_sign: TA_EVAL_DEFAULT_DEADLINES_.prof_sign
    },
    minStepDays: TA_EVAL_DEFAULT_DEADLINES_.minStepDays,
    dueDays: TA_EVAL_DEFAULT_DEADLINES_.dueDays,
    reminderIntervalDays: TA_EVAL_DEFAULT_DEADLINES_.reminderIntervalDays,
    maxReminders: TA_EVAL_DEFAULT_DEADLINES_.maxReminders,
    tokenTtlDays: TA_EVAL_DEFAULT_DEADLINES_.tokenTtlDays,
    evalMinutes: TA_EVAL_DEFAULT_DEADLINES_.evalMinutes,
    quarterEndDates: quarterEndDates
  };
  if (!Array.isArray(rows) || rows.length <= 1) return out;

  const header = rows[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
  let keyCol = header.indexOf('setting');
  if (keyCol === -1) keyCol = header.indexOf('setting_key');
  if (keyCol === -1) keyCol = header.indexOf('key');
  let valCol = header.indexOf('value');
  if (keyCol === -1 || valCol === -1) {
    if (rows[0].length >= 3) { keyCol = 1; valCol = 2; }
    else { keyCol = 0; valCol = 1; }
  }

  for (let r = 1; r < rows.length; r++) {
    const rawKey = String(rows[r][keyCol] || '').trim();
    if (!rawKey) continue;
    const rawVal = rows[r][valCol];
    const stripped = rawKey.indexOf('QUARTER_END.') === 0 ? rawKey.slice('QUARTER_END.'.length).trim() : rawKey;
    const qk = typeof quarterKey_ === 'function' ? quarterKey_(stripped) : null;
    if (qk) {
      const iso = formatTaEvalIsoDateCell_(rawVal, tz);
      if (iso) out.quarterEndDates[qk] = iso;
      continue;
    }

    if (rawKey === 'STEP_DAYS_BEFORE_END.prof_eval') {
      const n = parseTaEvalIntCell_(rawVal, -60, 90);
      if (n !== null) out.stepDaysBeforeEnd.prof_eval = n;
    } else if (rawKey === 'STEP_DAYS_BEFORE_END.ta_respond') {
      const n = parseTaEvalIntCell_(rawVal, -60, 90);
      if (n !== null) out.stepDaysBeforeEnd.ta_respond = n;
    } else if (rawKey === 'STEP_DAYS_BEFORE_END.prof_sign') {
      const n = parseTaEvalIntCell_(rawVal, -60, 90);
      if (n !== null) out.stepDaysBeforeEnd.prof_sign = n;
    } else if (rawKey === 'MIN_STEP_DAYS') {
      const n = parseTaEvalIntCell_(rawVal, 0, 60);
      if (n !== null) out.minStepDays = n;
    } else if (rawKey === 'DUE_DAYS') {
      const n = parseTaEvalIntCell_(rawVal, 1, 90);
      if (n !== null) out.dueDays = n;
    } else if (rawKey === 'REMINDER_INTERVAL_DAYS') {
      const n = parseTaEvalIntCell_(rawVal, 1, 60);
      if (n !== null) out.reminderIntervalDays = n;
    } else if (rawKey === 'MAX_REMINDERS') {
      const n = parseTaEvalIntCell_(rawVal, 0, 20);
      if (n !== null) out.maxReminders = n;
    } else if (rawKey === 'TOKEN_TTL_DAYS') {
      const n = parseTaEvalIntCell_(rawVal, 1, 365);
      if (n !== null) out.tokenTtlDays = n;
    } else if (rawKey === 'EVAL_MINUTES') {
      const n = parseTaEvalIntCell_(rawVal, 1, 180);
      if (n !== null) out.evalMinutes = n;
    }
  }
  return out;
}

/**
 * Reads the companion TA Evaluation spreadsheet's `Settings` tab (read-only).
 * Never fails hard if the Settings tab does not exist yet; falls back cleanly to defaults.
 */
function readExternalTaEvalSettings_(settingsOverride, evalSsOverride) {
  const settings = settingsOverride || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  const ssId = String((settings && settings.TA_EVAL_SPREADSHEET_ID) || CONFIG.TA_EVAL_SPREADSHEET_ID || '').trim();
  const baseUrl = ssId ? ('https://docs.google.com/spreadsheets/d/' + ssId + '/edit') : '';
  const fallback = {
    exists: false,
    settingsTabGid: null,
    settingsTabUrl: baseUrl,
    parsed: parseExternalTaEvalSettings_([], 'America/Los_Angeles'),
    error: ''
  };
  if (!ssId && !evalSsOverride) return fallback;
  try {
    if (!evalSsOverride && ssId && typeof uwGetExternalRawTabCache_ === 'function') {
      let rawSettings = uwGetExternalRawTabCache_(ssId, TA_EVAL_SETTINGS_TAB_NAME_);
      if (!rawSettings && typeof uwLoadReadsPreload_ === 'function') {
        uwLoadReadsPreload_(ssId, [TA_EVAL_SETTINGS_TAB_NAME_], { label: 'TA Evaluations Settings' });
        rawSettings = uwGetExternalRawTabCache_(ssId, TA_EVAL_SETTINGS_TAB_NAME_);
      }
      if (Array.isArray(rawSettings)) {
        if (!rawSettings.length) return fallback;
        const cachedGid = typeof uwGetExternalSheetId_ === 'function' ? uwGetExternalSheetId_(ssId, TA_EVAL_SETTINGS_TAB_NAME_) : null;
        const cachedUrl = (baseUrl && cachedGid !== null && cachedGid !== undefined)
          ? (baseUrl + '#gid=' + cachedGid)
          : baseUrl;
        return {
          exists: true,
          settingsTabGid: cachedGid,
          settingsTabUrl: cachedUrl,
          parsed: parseExternalTaEvalSettings_(rawSettings, 'America/Los_Angeles'),
          error: ''
        };
      }
    }
    const evalSs = evalSsOverride || (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(ssId, 'TA Evaluations') : SpreadsheetApp.openById(ssId));
    if (!evalSs) return fallback;
    const sh = evalSs.getSheetByName(TA_EVAL_SETTINGS_TAB_NAME_);
    if (!sh) return fallback;
    const gid = typeof sh.getSheetId === 'function' ? sh.getSheetId() : null;
    const tabUrl = (baseUrl && gid !== null && gid !== undefined)
      ? (baseUrl + '#gid=' + gid)
      : baseUrl;
    const rows = sh.getLastRow() > 0 ? sh.getDataRange().getValues() : [];
    const tz = typeof evalSs.getSpreadsheetTimeZone === 'function'
      ? (evalSs.getSpreadsheetTimeZone() || 'America/Los_Angeles')
      : 'America/Los_Angeles';
    return {
      exists: true,
      settingsTabGid: gid,
      settingsTabUrl: tabUrl,
      parsed: parseExternalTaEvalSettings_(rows, tz),
      error: ''
    };
  } catch (e) {
    fallback.error = e && e.message ? e.message : String(e);
    return fallback;
  }
}

function liveTaEvalDueDate_(term, step, nowDate, evalSettings) {
  const begin = (nowDate instanceof Date && !isNaN(nowDate.getTime())) ? nowDate : new Date();
  const dayMs = 24 * 60 * 60 * 1000;
  const es = evalSettings || {};
  const dueDays = (es.dueDays !== undefined && es.dueDays !== null) ? Number(es.dueDays) : TA_EVAL_DEFAULT_DEADLINES_.dueDays;
  const fallback = new Date(begin.getTime() + dueDays * dayMs);

  let end = null;
  const qKey = typeof quarterKey_ === 'function' ? quarterKey_(term) : null;
  if (qKey && es.quarterEndDates && es.quarterEndDates[qKey]) {
    const iso = String(es.quarterEndDates[qKey]).trim();
    if (isValidTaEvalIsoDate_(iso)) {
      const p = iso.split('-').map(Number);
      end = new Date(Date.UTC(p[0], p[1] - 1, p[2], 20, 0, 0));
    }
  }
  if (!end) {
    end = typeof quarterEndDate_ === 'function' ? quarterEndDate_(term) : null;
  }
  if (!end || isNaN(end.getTime()) || end.getTime() < begin.getTime()) {
    return fallback;
  }
  const offsets = es.stepDaysBeforeEnd || {};
  const defaultOffset = step === 'prof_eval' ? TA_EVAL_DEFAULT_DEADLINES_.prof_eval
    : (step === 'ta_respond' ? TA_EVAL_DEFAULT_DEADLINES_.ta_respond : TA_EVAL_DEFAULT_DEADLINES_.prof_sign);
  const daysBefore = (offsets[step] !== undefined && offsets[step] !== null) ? Number(offsets[step]) : defaultOffset;
  const minStepDays = (es.minStepDays !== undefined && es.minStepDays !== null) ? Number(es.minStepDays) : TA_EVAL_DEFAULT_DEADLINES_.minStepDays;
  const target = end.getTime() - daysBefore * dayMs;
  const earliest = begin.getTime() + minStepDays * dayMs;
  return new Date(Math.max(target, earliest));
}

function formatLiveEvalDueDate_(dateObj, style) {
  const d = (dateObj instanceof Date && !isNaN(dateObj.getTime())) ? dateObj : new Date();
  const daysLong = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const daysShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthsLong = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (style === 'short') {
    return daysShort[d.getUTCDay()] + ', ' + monthsShort[d.getUTCMonth()] + ' ' + d.getUTCDate();
  }
  return daysLong[d.getUTCDay()] + ', ' + monthsLong[d.getUTCMonth()] + ' ' + d.getUTCDate();
}

function liveActionForStatus_(status) {
  const st = String(status || '').trim().toUpperCase();
  if (st === 'TA_RESPONSE_PENDING') return 'ta_respond';
  if (st === 'PROF_SIGN_PENDING') return 'prof_sign';
  if (st === 'PROF_EVAL_PENDING') return 'prof_eval';
  return '';
}

/**
 * Pure email composer (Wave O7): builds clean plain-prose live TA Evaluation
 * emails (`PROF_EVAL` invite or `REMINDER`) via renderTaAllocEmail_() with
 * [TA Evaluation] subject, clean O1 sender name, TA Evaluation System footer,
 * Prof. Surname greeting, exact TA_EVAL_WEB_APP_URL?action=...&token=... link,
 * UW EO 28 / Policy 5.1 / UAW Article 22 policy context, and quarterEndDate_() due date.
 */
function composeLiveTaEvalEmail_(stage, row, opts) {
  const o = opts || {};
  const r = row || {};
  const settings = o.settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const gpcName = String(settings.GPC_NAME || (typeof CONFIG !== 'undefined' && CONFIG.GPC_NAME) || 'Ben Marwick').trim();
  const baseUrl = String(o.webAppUrl || settings.TA_EVAL_WEB_APP_URL || (typeof CONFIG !== 'undefined' && CONFIG.TA_EVAL_WEB_APP_URL) || '').trim();

  const evalId = String(r.Evaluation_ID || r.evaluationId || '').trim();
  const courseCode = String(r.Course_Code || r.courseCode || '').trim();
  const term = String(r.Term || r.term || '').trim();
  const profNameRaw = String(r.Prof_Name || r.profName || '').trim();
  const profEmail = String(r.Prof_Email || r.profEmail || '').trim();
  const taName = String(r.TA_Name || r.taName || 'Teaching Assistant').trim();
  const taEmail = String(r.TA_Email || r.taEmail || '').trim();
  const token = String(o.token || r.Secure_Token || r.secureToken || '').trim();
  const rowStatus = String(r.Status || r.status || '').trim().toUpperCase();
  const st = String(stage || 'PROF_EVAL').trim().toUpperCase();

  const profGreeting = typeof formatProfessorName_ === 'function'
    ? formatProfessorName_(profNameRaw, '')
    : String(profNameRaw || '').trim();
  const taFirst = typeof taExtractFirstName_ === 'function'
    ? taExtractFirstName_(taName, r.Preferred_First)
    : (typeof firstNameOf_ === 'function' ? firstNameOf_(taName) : '');

  const isReminder = st === 'REMINDER';
  const action = isReminder ? (liveActionForStatus_(rowStatus) || 'prof_eval') : 'prof_eval';
  const isTaRecipient = action === 'ta_respond';
  const recipientEmail = isTaRecipient ? taEmail : profEmail;
  const greeting = isTaRecipient
    ? (taFirst ? ('Dear ' + taFirst + ',') : 'Hello,')
    : (profGreeting ? ('Dear ' + profGreeting + ',') : 'Hello,');
  const due = liveTaEvalDueDate_(term, action, o.now, o.evalSettings);
  const evalMinutes = (o.evalSettings && o.evalSettings.evalMinutes) ? Number(o.evalSettings.evalMinutes) : 10;
  const dueShort = formatLiveEvalDueDate_(due, 'short');
  const dueLong = formatLiveEvalDueDate_(due, 'long');
  const formUrl = o.formUrl || (baseUrl && token
    ? (baseUrl + '?action=' + action + '&token=' + encodeURIComponent(token))
    : baseUrl);

  let subject = '';
  let before = [];
  let after = [];
  const templateCode = isReminder ? 'LIVE-EVAL-REMINDER' : 'LIVE-EVAL-PROF';

  if (isReminder) {
    const stepText = action === 'ta_respond'
      ? ('your TA evaluation review and response for ' + courseCode + ' (' + term + ')')
      : (action === 'prof_sign'
        ? ('your final instructor sign-off on the TA evaluation for ' + taName + ' in ' + courseCode + ' (' + term + ')')
        : ('the end-of-quarter TA evaluation for ' + taName + ' in ' + courseCode + ' (' + term + ')'));
    const linkLabel = action === 'ta_respond'
      ? 'Review and Respond to TA Evaluation'
      : (action === 'prof_sign' ? 'Review and Sign TA Evaluation' : 'Open TA Evaluation Form');

    subject = '[TA Evaluation] Reminder (due ' + dueShort + '): ' + courseCode + ' (' + term + ') — ' + taName;
    before = [
      epara_(
        et_('Friendly reminder: '),
        eb_(stepText),
        et_(' is still pending. Please complete this step by '),
        eb_(dueLong),
        et_(' using the '),
        formUrl ? el_(linkLabel, formUrl) : et_(linkLabel),
        et_('.')
      )
    ];
    if (isTaRecipient) {
      after = [
        epara_(
          et_('Under UW '),
          el_('Executive Order 28', LIVE_EVAL_POLICY_URLS_.eo28),
          et_(' and the '),
          el_('UAW ASE contract (Article 22)', LIVE_EVAL_POLICY_URLS_.contract),
          et_(', your evaluation and response become part of your personnel file. Please have your time sheet ready to upload when you submit.')
        )
      ];
    } else {
      after = [
        epara_(
          et_('UW '),
          el_('Executive Order 28', LIVE_EVAL_POLICY_URLS_.eo28),
          et_(', Graduate School '),
          el_('Policy 5.1', LIVE_EVAL_POLICY_URLS_.gs51),
          et_(', and the '),
          el_('UAW ASE contract (Article 22)', LIVE_EVAL_POLICY_URLS_.contract),
          et_(' require timely written TA evaluations for each quarter of employment.')
        )
      ];
    }
  } else {
    subject = '[TA Evaluation] Action needed by ' + dueShort + ': evaluate your TA ' + taName + ' (' + courseCode + ', ' + term + ')';
    before = [
      epara_(
        et_('Please evaluate '),
        eb_(taName),
        et_(', your Teaching Assistant for '),
        eb_(courseCode + ' (' + term + ')'),
        et_('. Open the '),
        formUrl ? el_('Start TA Evaluation Form', formUrl) : et_('Start TA Evaluation Form'),
        et_(' to submit Stage 1. It takes about ' + evalMinutes + ' minutes, and your draft saves automatically as you work.')
      ),
      epara_(
        et_('Why this matters: UW '),
        el_('Executive Order 28', LIVE_EVAL_POLICY_URLS_.eo28),
        et_(' calls for regular written evaluations of graduate student appointees with an opportunity to respond. Graduate School '),
        el_('Policy 5.1', LIVE_EVAL_POLICY_URLS_.gs51),
        et_(' requires faculty observation during a TA\'s first two quarters, and Anthropology collects an evaluation every quarter for the TA\'s personnel file ('),
        el_('UAW ASE contract, Article 22', LIVE_EVAL_POLICY_URLS_.contract),
        et_(').')
      )
    ];
    after = [
      epara_(
        et_('Please complete your evaluation by '),
        eb_(dueLong),
        et_('. After you submit, '),
        eb_(taName),
        et_(' will review and respond, and you will be asked to sign off. You, '),
        eb_(taName),
        et_(', and the Graduate Program Coordinator will receive the final signed PDF.')
      )
    ];
  }

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: greeting,
    before: before,
    after: after,
    senderName: gpcName + ', Graduate Program Coordinator (UW Anthropology)',
    systemLabel: 'TA Evaluation System',
    signInNote: 'Open the link while signed in to Google as ' + recipientEmail + '. If you see a sign-in prompt, try a private browser window.',
    referenceId: evalId || (courseCode + '-' + term)
  });

  return {
    templateCode: templateCode,
    to: recipientEmail,
    cc: '',
    action: action,
    formUrl: formUrl,
    dueDate: due.toISOString(),
    subject: subject,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

/**
 * Pure summary helper (Wave O7): summarize external TA_Evaluations rows with
 * optional quarter filter and live status breakdown.
 */
function summarizeLiveTaEvaluations_(evalRows, quarterInput, webAppUrl) {
  const targetTerm = quarterInput ? normalizeTermForEval_(quarterInput) : '';
  const baseUrl = String(webAppUrl || (typeof CONFIG !== 'undefined' && CONFIG.TA_EVAL_WEB_APP_URL) || '').trim();
  const byStatus = {
    NOT_STARTED: 0,
    PROF_EVAL_PENDING: 0,
    TA_RESPONSE_PENDING: 0,
    PROF_SIGN_PENDING: 0,
    PDF_GENERATING: 0,
    COMPLETED: 0,
    ESCALATED: 0
  };
  const rows = [];

  (evalRows || []).forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    const evalId = String(r.Evaluation_ID || '').trim();
    const courseCode = String(r.Course_Code || '').trim();
    const taEmail = String(r.TA_Email || '').trim();
    if (!evalId && !courseCode && !taEmail) return;
    const term = String(r.Term || '').trim();
    if (targetTerm && normalizeTermForEval_(term) !== targetTerm) return;

    const st = String(r.Status || 'NOT_STARTED').trim().toUpperCase() || 'NOT_STARTED';
    byStatus[st] = (byStatus[st] || 0) + 1;

    const action = liveActionForStatus_(st);
    const token = String(r.Secure_Token || '').trim();
    const formUrl = (action && token && baseUrl)
      ? (baseUrl + '?action=' + action + '&token=' + encodeURIComponent(token))
      : '';

    let timesheetUploaded = Boolean(r._timesheetUploaded);
    if (!timesheetUploaded && r.Data_Payload) {
      try {
        const p = JSON.parse(r.Data_Payload);
        if (p && p.timesheetFileId) timesheetUploaded = true;
      } catch (e) {}
    }

    rows.push({
      evaluationId: evalId,
      courseCode: courseCode,
      term: term,
      profName: String(r.Prof_Name || '').trim(),
      profEmail: String(r.Prof_Email || '').trim(),
      taName: String(r.TA_Name || '').trim(),
      taEmail: taEmail,
      status: st,
      reminderCount: Number(r.Reminder_Count || 0),
      timesheetUploaded: timesheetUploaded,
      pdfUrl: String(r.Final_PDF_Link || '').trim(),
      lastActionDate: r.Last_Action_Date instanceof Date ? r.Last_Action_Date.toISOString() : String(r.Last_Action_Date || '').trim(),
      formUrl: formUrl
    });
  });

  return {
    term: targetTerm,
    total: rows.length,
    byStatus: byStatus,
    rows: rows
  };
}

function getLiveTaEvaluationsSummary(quarterInput) {
  assertAdmin_();
  const settings = getSettings_();
  const evalRows = readExternalTaEvaluations_();
  return summarizeLiveTaEvaluations_(evalRows, quarterInput, settings.TA_EVAL_WEB_APP_URL);
}

/**
 * Admin endpoint (Wave O7): launch NOT_STARTED live TA Evaluations directly from
 * Launch or Workbench. Strictly blocked in Safe Mode / -DRYRUN cycles.
 */
function launchLiveTaEvaluationsFromApp(opts) {
  return withEvalBridgeScriptLock_(function () {
  const actor = assertAdmin_();
  const o = (typeof opts === 'string') ? { quarter: opts } : (opts || {});
  const settings = getSettings_();
  let activeCycle = null;
  try { activeCycle = getActiveCycleRow_(); } catch (e) {}
  assertCanPushToTaEvaluations_(settings, activeCycle);

  const targetTerm = o.quarter ? normalizeTermForEval_(o.quarter) : '';
  const limit = Number(o.limit || 0);
  let evalIdFilter = null;
  if (Array.isArray(o.evalIds) && o.evalIds.length) {
    evalIdFilter = {};
    o.evalIds.forEach(function (id) {
      const k = String(id || '').trim();
      if (k) evalIdFilter[k] = true;
    });
  }

  const evalSs = SpreadsheetApp.openById(settings.TA_EVAL_SPREADSHEET_ID);
  const evalSh = evalSs.getSheetByName(settings.TA_EVAL_SHEET_NAME);
  if (!evalSh) throw new Error('Could not open the evaluations sheet in the TA Evaluation spreadsheet.');
  if (evalSh.getLastRow() < 2) {
    return { ok: true, term: targetTerm, launched: 0, skippedCount: 0, skipped: [], items: [] };
  }

  const data = evalSh.getDataRange().getValues();
  const headers = data[0].map(function (h) { return String(h || '').trim(); });
  const col = {};
  headers.forEach(function (h, i) { if (h) col[h] = i; });

  const allExistingIds = [];
  for (let i = 1; i < data.length; i++) {
    allExistingIds.push(col.Evaluation_ID !== undefined ? data[i][col.Evaluation_ID] : '');
  }
  let nextNum = nextLiveEvaluationNumber_(allExistingIds);

  const extAuditSh = evalSs.getSheetByName('Audit_Log');
  const extSettings = readExternalTaEvalSettings_(settings, evalSs);
  const evalSettings = extSettings.parsed;
  const now = new Date();
  const nowIso = now.toISOString();
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function setCol(rowNumber, colName, value) {
    if (col[colName] !== undefined) {
      evalSh.getRange(rowNumber, col[colName] + 1).setValue(value);
    }
  }

  let launched = 0;
  const skipped = [];
  const items = [];

  for (let r = 1; r < data.length; r++) {
    if (limit > 0 && launched >= limit) break;
    const row = data[r];
    const rowNum = r + 1;
    const status = String(col.Status !== undefined ? row[col.Status] : '').trim().toUpperCase();
    if (status !== 'NOT_STARTED') continue;

    const term = String(col.Term !== undefined ? row[col.Term] : '').trim();
    if (targetTerm && normalizeTermForEval_(term) !== targetTerm) continue;

    let evaluationId = String(col.Evaluation_ID !== undefined ? row[col.Evaluation_ID] : '').trim();
    if (evalIdFilter && (!evaluationId || !evalIdFilter[evaluationId])) continue;

    const courseCode = String(col.Course_Code !== undefined ? row[col.Course_Code] : '').trim();
    const profName = String(col.Prof_Name !== undefined ? row[col.Prof_Name] : '').trim();
    const profEmail = String(col.Prof_Email !== undefined ? row[col.Prof_Email] : '').trim();
    const taName = String(col.TA_Name !== undefined ? row[col.TA_Name] : '').trim();
    const taEmail = String(col.TA_Email !== undefined ? row[col.TA_Email] : '').trim();

    if (!emailRe.test(profEmail) || !emailRe.test(taEmail)) {
      skipped.push({
        rowNumber: rowNum,
        evaluationId: evaluationId,
        courseCode: courseCode,
        reason: !emailRe.test(profEmail) ? 'Invalid or blank Prof_Email' : 'Invalid or blank TA_Email'
      });
      continue;
    }

    if (!evaluationId) {
      evaluationId = 'EVAL-' + (nextNum++);
      setCol(rowNum, 'Evaluation_ID', evaluationId);
    }

    const token = Utilities.getUuid();
    const rowTokenExpiryIso = computeTaEvalTokenExpiryIso_(term, now, evalSettings);
    let existingPayload = {};
    if (col.Data_Payload !== undefined && row[col.Data_Payload]) {
      try {
        const parsedPayload = JSON.parse(String(row[col.Data_Payload]));
        if (parsedPayload && typeof parsedPayload === 'object') existingPayload = parsedPayload;
      } catch (e) {}
    }
    existingPayload.stepStartedAt = nowIso;

    setCol(rowNum, 'Secure_Token', token);
    setCol(rowNum, 'Token_Expiry', rowTokenExpiryIso);
    setCol(rowNum, 'Status', 'PROF_EVAL_PENDING');
    setCol(rowNum, 'Created_Date', nowIso);
    setCol(rowNum, 'Last_Action_Date', nowIso);
    setCol(rowNum, 'Reminder_Count', 0);
    setCol(rowNum, 'Data_Payload', JSON.stringify(existingPayload));
    setCol(rowNum, 'Payload_Version', 1);

    if (extAuditSh) {
      try {
        extAuditSh.appendRow([
          nowIso,
          actor,
          'LAUNCH',
          evaluationId,
          'NOT_STARTED',
          'PROF_EVAL_PENDING',
          JSON.stringify({ source: 'ta-allocation-workflow' }),
          ''
        ]);
      } catch (extAudErr) {}
    }

    const mail = composeLiveTaEvalEmail_('PROF_EVAL', {
      Evaluation_ID: evaluationId,
      Course_Code: courseCode,
      Term: term,
      Prof_Name: profName,
      Prof_Email: profEmail,
      TA_Name: taName,
      TA_Email: taEmail,
      Secure_Token: token,
      Status: 'PROF_EVAL_PENDING'
    }, {
      settings: settings,
      evalSettings: evalSettings,
      token: token,
      now: now
    });

    if (typeof sendFormattedTaEmail_ === 'function') {
      sendFormattedTaEmail_({
        to: mail.to,
        subject: mail.subject,
        body: mail.body,
        htmlBody: mail.htmlBody,
        senderName: mail.senderName,
        replyTo: mail.replyTo,
        cycleId: activeCycle ? activeCycle.Cycle_ID : settings.ACTIVE_CYCLE_ID
      });
    } else {
      GmailApp.sendEmail(mail.to, mail.subject, mail.body, {
        name: mail.senderName,
        replyTo: mail.replyTo,
        htmlBody: mail.htmlBody
      });
    }

    items.push({
      evaluationId: evaluationId,
      courseCode: courseCode,
      term: term,
      profEmail: profEmail,
      taEmail: taEmail,
      status: 'PROF_EVAL_PENDING',
      formUrl: mail.formUrl
    });
    launched++;
  }

  try { SpreadsheetApp.flush(); } catch (e) {}

  try {
    syncTaEvaluationsBack_(null, { recordAudit: false });
  } catch (syncErr) {}

  logAudit_('LAUNCH_LIVE_TA_EVALUATIONS', 'Evaluations', targetTerm || 'ALL', '', launched + ' launched', {
    term: targetTerm,
    launched: launched,
    skippedCount: skipped.length,
    actor: actor
  });

  return {
    ok: true,
    term: targetTerm,
    launched: launched,
    skippedCount: skipped.length,
    skipped: skipped,
    items: items
  };
  });
}

/**
 * Admin endpoint (Wave O7): send a live TA Evaluation reminder to the currently
 * responsible party (`Prof_Email` or `TA_Email`) with their live action URL.
 * Strictly blocked in Safe Mode / -DRYRUN cycles.
 */
function sendLiveTaEvaluationReminderFromApp(evalId) {
  return withEvalBridgeScriptLock_(function () {
  const actor = assertAdmin_();
  const settings = getSettings_();
  let activeCycle = null;
  try { activeCycle = getActiveCycleRow_(); } catch (e) {}
  assertCanPushToTaEvaluations_(settings, activeCycle);

  const targetId = String(evalId || '').trim();
  if (!targetId) throw new Error('Specify an Evaluation_ID to send a reminder.');

  const evalSs = SpreadsheetApp.openById(settings.TA_EVAL_SPREADSHEET_ID);
  const evalSh = evalSs.getSheetByName(settings.TA_EVAL_SHEET_NAME);
  if (!evalSh || evalSh.getLastRow() < 2) {
    throw new Error('Could not open the evaluations sheet in the TA Evaluation spreadsheet.');
  }

  const data = evalSh.getDataRange().getValues();
  const headers = data[0].map(function (h) { return String(h || '').trim(); });
  const col = {};
  headers.forEach(function (h, i) { if (h) col[h] = i; });

  let foundIdx = -1;
  for (let r = 1; r < data.length; r++) {
    const id = String(col.Evaluation_ID !== undefined ? data[r][col.Evaluation_ID] : '').trim();
    if (id === targetId) {
      foundIdx = r;
      break;
    }
  }
  if (foundIdx === -1) {
    throw new Error('Live TA evaluation not found: ' + targetId);
  }

  const row = data[foundIdx];
  const rowNum = foundIdx + 1;
  const rawStatus = String(col.Status !== undefined ? row[col.Status] : '').trim().toUpperCase();
  const rawPayloadVal = col.Data_Payload !== undefined ? row[col.Data_Payload] : '';
  let status = rawStatus;
  let reopenedFromEscalated = false;
  if (rawStatus === 'ESCALATED') {
    status = inferPendingStageForTaEvalPayload_(rawPayloadVal);
    reopenedFromEscalated = true;
  }
  if (['PROF_EVAL_PENDING', 'TA_RESPONSE_PENDING', 'PROF_SIGN_PENDING'].indexOf(status) === -1) {
    throw new Error('Reminders can only be sent for pending evaluations (current status: ' + rawStatus + ').');
  }

  const extSettings = readExternalTaEvalSettings_(settings, evalSs);
  const evalSettings = extSettings.parsed;
  const now = new Date();
  const nowIso = now.toISOString();
  const term = String(col.Term !== undefined ? row[col.Term] : '').trim();
  const minExpiryIso = computeTaEvalTokenExpiryIso_(term, now, evalSettings);
  const existingExpVal = col.Token_Expiry !== undefined ? row[col.Token_Expiry] : '';
  const existingExpMs = existingExpVal ? new Date(existingExpVal).getTime() : NaN;
  const fourteenDaysAheadMs = now.getTime() + 14 * 24 * 60 * 60 * 1000;
  let token = String(col.Secure_Token !== undefined ? row[col.Secure_Token] : '').trim();
  let tokenExtended = false;
  if (!token) {
    token = Utilities.getUuid();
    if (col.Secure_Token !== undefined) evalSh.getRange(rowNum, col.Secure_Token + 1).setValue(token);
    tokenExtended = true;
  }
  if (tokenExtended || isNaN(existingExpMs) || existingExpMs < fourteenDaysAheadMs) {
    if (col.Token_Expiry !== undefined) {
      evalSh.getRange(rowNum, col.Token_Expiry + 1).setValue(minExpiryIso);
    }
    tokenExtended = true;
  }
  if (reopenedFromEscalated) {
    let payloadObj = {};
    if (rawPayloadVal && typeof rawPayloadVal === 'string') {
      try {
        const parsed = JSON.parse(rawPayloadVal);
        if (parsed && typeof parsed === 'object') payloadObj = parsed;
      } catch (e) {}
    }
    if (!payloadObj.escalatedAt) payloadObj.escalatedAt = nowIso;
    if (!payloadObj.escalatedStage) payloadObj.escalatedStage = status;
    if (col.Status !== undefined) evalSh.getRange(rowNum, col.Status + 1).setValue(status);
    if (col.Data_Payload !== undefined) evalSh.getRange(rowNum, col.Data_Payload + 1).setValue(JSON.stringify(payloadObj));
  }

  const rowObj = {
    Evaluation_ID: targetId,
    Course_Code: String(col.Course_Code !== undefined ? row[col.Course_Code] : '').trim(),
    Term: term,
    Prof_Name: String(col.Prof_Name !== undefined ? row[col.Prof_Name] : '').trim(),
    Prof_Email: String(col.Prof_Email !== undefined ? row[col.Prof_Email] : '').trim(),
    TA_Name: String(col.TA_Name !== undefined ? row[col.TA_Name] : '').trim(),
    TA_Email: String(col.TA_Email !== undefined ? row[col.TA_Email] : '').trim(),
    Status: status,
    Secure_Token: token
  };

  const mail = composeLiveTaEvalEmail_('REMINDER', rowObj, {
    settings: settings,
    evalSettings: evalSettings,
    token: token,
    now: now
  });

  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(String(mail.to || '').trim())) {
    throw new Error('Cannot send reminder for ' + targetId + ': responsible party email is invalid or missing.');
  }

  if (typeof sendFormattedTaEmail_ === 'function') {
    sendFormattedTaEmail_({
      to: mail.to,
      subject: mail.subject,
      body: mail.body,
      htmlBody: mail.htmlBody,
      senderName: mail.senderName,
      replyTo: mail.replyTo,
      cycleId: activeCycle ? activeCycle.Cycle_ID : settings.ACTIVE_CYCLE_ID
    });
  } else {
    GmailApp.sendEmail(mail.to, mail.subject, mail.body, {
      name: mail.senderName,
      replyTo: mail.replyTo,
      htmlBody: mail.htmlBody
    });
  }

  const prevCount = Number(col.Reminder_Count !== undefined ? row[col.Reminder_Count] : 0) || 0;
  const nextCount = prevCount + 1;
  if (col.Reminder_Count !== undefined) evalSh.getRange(rowNum, col.Reminder_Count + 1).setValue(nextCount);
  if (col.Last_Action_Date !== undefined) evalSh.getRange(rowNum, col.Last_Action_Date + 1).setValue(nowIso);

  const extAuditSh = evalSs.getSheetByName('Audit_Log');
  if (extAuditSh) {
    try {
      extAuditSh.appendRow([
        nowIso,
        actor,
        'REMINDER_SENT',
        targetId,
        status,
        status,
        JSON.stringify({ recipient: mail.to, reminderCount: nextCount, source: 'ta-allocation-workflow' }),
        ''
      ]);
    } catch (extAudErr) {}
  }

  try { SpreadsheetApp.flush(); } catch (e) {}

  logAudit_('SEND_LIVE_TA_EVAL_REMINDER', 'Evaluation', targetId, String(prevCount), String(nextCount), {
    recipient: mail.to,
    status: status,
    reminderCount: nextCount,
    actor: actor
  });

  return {
    ok: true,
    evalId: targetId,
    recipient: mail.to,
    status: status,
    reminderCount: nextCount,
    tokenExtended: tokenExtended,
    reopenedFromEscalated: reopenedFromEscalated
  };
  });
}

/**
 * Pure validation helper for saving the 4 TA Evaluation deadline fields from Step 8
 * (Quarter End Date for the selected quarter + 3 STEP_DAYS_BEFORE_END.* offsets).
 */
function validateTaEvalDeadlineUpdate_(payload) {
  const p = payload || {};
  const rawQuarter = String(p.quarter || p.term || '').trim();
  const canonicalQuarter = typeof quarterKey_ === 'function' ? quarterKey_(rawQuarter) : normalizeTermForEval_(rawQuarter);
  if (!canonicalQuarter || !/^(Autumn|Winter|Spring|Summer)\s+\d{4}$/.test(canonicalQuarter)) {
    throw new Error('Select a valid quarter (for example, Autumn 2026 or AUT26).');
  }
  const quarterEndDate = String(p.quarterEndDate || '').trim();
  if (!isValidTaEvalIsoDate_(quarterEndDate)) {
    throw new Error('Quarter End Date must be a valid YYYY-MM-DD calendar date.');
  }
  const profEval = parseTaEvalIntCell_(p.profEvalDays, -60, 90);
  const taRespond = parseTaEvalIntCell_(p.taRespondDays, -60, 90);
  const profSign = parseTaEvalIntCell_(p.profSignDays, -60, 90);
  if (profEval === null || taRespond === null || profSign === null) {
    throw new Error('Step offsets must be whole numbers between -60 and 90 days.');
  }
  return {
    quarter: canonicalQuarter,
    quarterEndDate: quarterEndDate,
    stepDaysBeforeEnd: {
      prof_eval: profEval,
      ta_respond: taRespond,
      prof_sign: profSign
    }
  };
}

/**
 * Admin endpoint: reads the companion TA Evaluation spreadsheet's `Settings` tab
 * for Step 8 deadline controls.
 */
function getLiveTaEvalDeadlineSettings() {
  assertAdmin_();
  const settings = getSettings_();
  const ext = readExternalTaEvalSettings_(settings);
  return {
    ok: true,
    exists: ext.exists,
    settingsTabGid: ext.settingsTabGid,
    settingsTabUrl: ext.settingsTabUrl,
    stepDaysBeforeEnd: ext.parsed.stepDaysBeforeEnd,
    minStepDays: ext.parsed.minStepDays,
    dueDays: ext.parsed.dueDays,
    reminderIntervalDays: ext.parsed.reminderIntervalDays,
    maxReminders: ext.parsed.maxReminders,
    tokenTtlDays: ext.parsed.tokenTtlDays,
    quarterEndDates: ext.parsed.quarterEndDates,
    error: ext.error || ''
  };
}

/**
 * Admin endpoint: saves the selected quarter's end date and the 3 STEP_DAYS_BEFORE_END.*
 * offsets directly into the companion TA Evaluation spreadsheet's `Settings` tab.
 * Strictly blocked in Safe Mode / -DRYRUN cycles so sandbox testing never edits live deadlines.
 */
function saveLiveTaEvalDeadlineSettings(payload) {
  const actor = assertAdmin_();
  const settings = getSettings_();
  let activeCycle = null;
  try { activeCycle = getActiveCycleRow_(); } catch (e) {}
  assertCanPushToTaEvaluations_(settings, activeCycle);

  const clean = validateTaEvalDeadlineUpdate_(payload);
  const ssId = String(settings.TA_EVAL_SPREADSHEET_ID || CONFIG.TA_EVAL_SPREADSHEET_ID || '').trim();
  if (!ssId) throw new Error('The TA Evaluation spreadsheet is not set up yet (setting TA_EVAL_SPREADSHEET_ID).');

  const evalSs = SpreadsheetApp.openById(ssId);
  const beforeExt = readExternalTaEvalSettings_(settings, evalSs);
  const beforeParsed = beforeExt.parsed;

  let sh = evalSs.getSheetByName(TA_EVAL_SETTINGS_TAB_NAME_);
  if (!sh) {
    sh = evalSs.insertSheet(TA_EVAL_SETTINGS_TAB_NAME_);
    sh.getRange(1, 1, 1, TA_EVAL_SETTINGS_HEADERS_.length)
      .setValues([TA_EVAL_SETTINGS_HEADERS_])
      .setFontWeight('bold')
      .setBackground('#4B2E83')
      .setFontColor('#FFFFFF');
    if (typeof sh.setFrozenRows === 'function') sh.setFrozenRows(1);
    if (typeof sh.setColumnWidth === 'function') {
      sh.setColumnWidth(1, 185);
      sh.setColumnWidth(2, 310);
      sh.setColumnWidth(3, 280);
      sh.setColumnWidth(4, 520);
    }
  } else if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, TA_EVAL_SETTINGS_HEADERS_.length)
      .setValues([TA_EVAL_SETTINGS_HEADERS_])
      .setFontWeight('bold')
      .setBackground('#4B2E83')
      .setFontColor('#FFFFFF');
    if (typeof sh.setFrozenRows === 'function') sh.setFrozenRows(1);
  }

  const allValues = sh.getDataRange().getValues();
  const header = (allValues[0] || []).map(function (h) { return String(h || '').trim().toLowerCase(); });
  let keyCol = header.indexOf('setting');
  if (keyCol === -1) keyCol = header.indexOf('setting_key');
  if (keyCol === -1) keyCol = header.indexOf('key');
  let valCol = header.indexOf('value');
  if (keyCol === -1 || valCol === -1) {
    if ((allValues[0] || []).length >= 3) { keyCol = 1; valCol = 2; }
    else { keyCol = 0; valCol = 1; }
  }

  const rowIndexByCanonicalKey = {};
  for (let r = 1; r < allValues.length; r++) {
    const ck = canonicalTaEvalSettingKey_(allValues[r][keyCol]);
    if (ck && rowIndexByCanonicalKey[ck] === undefined) {
      rowIndexByCanonicalKey[ck] = r + 1;
    }
  }

  const isSummer = clean.quarter.indexOf('Summer ') === 0;
  const updates = [
    {
      section: 'Schedule & Deadlines',
      setting: 'STEP_DAYS_BEFORE_END.prof_eval',
      value: String(clean.stepDaysBeforeEnd.prof_eval),
      description: 'Days before quarter end that instructor evaluation is due (negative = days after quarter end)'
    },
    {
      section: 'Schedule & Deadlines',
      setting: 'STEP_DAYS_BEFORE_END.ta_respond',
      value: String(clean.stepDaysBeforeEnd.ta_respond),
      description: 'Days before quarter end that TA response is due (negative = days after quarter end)'
    },
    {
      section: 'Schedule & Deadlines',
      setting: 'STEP_DAYS_BEFORE_END.prof_sign',
      value: String(clean.stepDaysBeforeEnd.prof_sign),
      description: 'Days before quarter end that instructor sign-off is due (0 = last day of finals; negative = days after)'
    },
    {
      section: 'Quarter End Dates',
      setting: clean.quarter,
      value: clean.quarterEndDate,
      description: isSummer ? 'Last day of full-term instruction (YYYY-MM-DD)' : 'Last day of finals (YYYY-MM-DD)'
    }
  ];

  updates.forEach(function (u) {
    const ck = canonicalTaEvalSettingKey_(u.setting);
    const existingRow = rowIndexByCanonicalKey[ck];
    if (existingRow) {
      const cell = sh.getRange(existingRow, valCol + 1);
      if (typeof cell.setNumberFormat === 'function') cell.setNumberFormat('@');
      cell.setValue(u.value);
    } else {
      const nextRow = Math.max(2, sh.getLastRow() + 1);
      const valCell = sh.getRange(nextRow, valCol + 1);
      if (typeof valCell.setNumberFormat === 'function') valCell.setNumberFormat('@');
      if (keyCol === 1 && valCol === 2) {
        sh.getRange(nextRow, 1, 1, 4).setValues([[u.section, u.setting, u.value, u.description]]);
      } else {
        const rowArr = [];
        const width = Math.max(keyCol, valCol) + 1;
        for (let c = 0; c < width; c++) rowArr.push('');
        rowArr[keyCol] = u.setting;
        rowArr[valCol] = u.value;
        sh.getRange(nextRow, 1, 1, width).setValues([rowArr]);
      }
      rowIndexByCanonicalKey[ck] = nextRow;
    }
  });

  try { SpreadsheetApp.flush(); } catch (e) {}

  const afterExt = readExternalTaEvalSettings_(settings, evalSs);

  // Sync open rows for the updated quarter: extend Token_Expiry in-place (preserving Secure_Token)
  // and reopen any legacy ESCALATED rows so extending deadlines immediately restores instructor/TA access.
  let extendedTokenCount = 0;
  let reopenedEscalatedCount = 0;
  const evalTabName = String(settings.TA_EVAL_SHEET_NAME || CONFIG.TA_EVAL_SHEET_NAME || 'TA_Evaluations').trim();
  const evalSh = evalSs.getSheetByName(evalTabName);
  if (evalSh && evalSh.getLastRow() > 1) {
    const evalData = evalSh.getDataRange().getValues();
    const evalHeaders = (evalData[0] || []).map(function (h) { return String(h || '').trim(); });
    const eCol = {};
    evalHeaders.forEach(function (h, i) { if (h) eCol[h] = i; });
    if (eCol.Term !== undefined && eCol.Status !== undefined) {
      const nowSync = new Date();
      const nowSyncIso = nowSync.toISOString();
      const targetMinExpiryIso = computeTaEvalTokenExpiryIso_(clean.quarter, nowSync, afterExt.parsed);
      const targetMinExpiryMs = new Date(targetMinExpiryIso).getTime();
      const openSet = {
        PROF_EVAL_PENDING: true,
        TA_RESPONSE_PENDING: true,
        PROF_SIGN_PENDING: true,
        ESCALATED: true
      };
      for (let r = 1; r < evalData.length; r++) {
        const row = evalData[r];
        const rowNum = r + 1;
        const st = String(row[eCol.Status] || '').trim().toUpperCase();
        if (!openSet[st]) continue;
        const rowTermCanon = normalizeTermForEval_(row[eCol.Term]);
        if (rowTermCanon !== clean.quarter) continue;

        if (eCol.Token_Expiry !== undefined) {
          const curExpVal = row[eCol.Token_Expiry];
          const curExpMs = curExpVal ? new Date(curExpVal).getTime() : NaN;
          if (isNaN(curExpMs) || curExpMs < targetMinExpiryMs) {
            evalSh.getRange(rowNum, eCol.Token_Expiry + 1).setValue(targetMinExpiryIso);
            extendedTokenCount++;
          }
        }
        if (st === 'ESCALATED') {
          const rawPayload = eCol.Data_Payload !== undefined ? row[eCol.Data_Payload] : '';
          const recoveredStage = inferPendingStageForTaEvalPayload_(rawPayload);
          let payloadObj = {};
          if (rawPayload && typeof rawPayload === 'string') {
            try {
              const parsed = JSON.parse(rawPayload);
              if (parsed && typeof parsed === 'object') payloadObj = parsed;
            } catch (e) {}
          }
          if (!payloadObj.escalatedAt) payloadObj.escalatedAt = nowSyncIso;
          if (!payloadObj.escalatedStage) payloadObj.escalatedStage = recoveredStage;
          evalSh.getRange(rowNum, eCol.Status + 1).setValue(recoveredStage);
          if (eCol.Reminder_Count !== undefined) evalSh.getRange(rowNum, eCol.Reminder_Count + 1).setValue(0);
          if (eCol.Last_Action_Date !== undefined) evalSh.getRange(rowNum, eCol.Last_Action_Date + 1).setValue(nowSyncIso);
          if (eCol.Data_Payload !== undefined) evalSh.getRange(rowNum, eCol.Data_Payload + 1).setValue(JSON.stringify(payloadObj));
          reopenedEscalatedCount++;
        }
      }
      if (extendedTokenCount > 0 || reopenedEscalatedCount > 0) {
        try { SpreadsheetApp.flush(); } catch (e) {}
      }
    }
  }

  const beforeSummary = {
    quarter: clean.quarter,
    quarterEndDate: beforeParsed.quarterEndDates[clean.quarter] || '',
    stepDaysBeforeEnd: beforeParsed.stepDaysBeforeEnd
  };
  const afterSummary = {
    quarter: clean.quarter,
    quarterEndDate: clean.quarterEndDate,
    stepDaysBeforeEnd: clean.stepDaysBeforeEnd,
    extendedTokenCount: extendedTokenCount,
    reopenedEscalatedCount: reopenedEscalatedCount
  };

  const extAuditSh = evalSs.getSheetByName('Audit_Log');
  if (extAuditSh) {
    try {
      extAuditSh.appendRow([
        new Date().toISOString(),
        actor,
        'MANUAL_OVERRIDE',
        'SETTINGS',
        JSON.stringify(beforeSummary),
        JSON.stringify(afterSummary),
        JSON.stringify({
          source: 'ta-allocation-workflow',
          updatedKeys: updates.map(function (u) { return u.setting; }),
          extendedTokenCount: extendedTokenCount,
          reopenedEscalatedCount: reopenedEscalatedCount
        }),
        ''
      ]);
    } catch (extAudErr) {}
  }

  logAudit_('UPDATE_TA_EVAL_DEADLINES', 'Settings', clean.quarter, JSON.stringify(beforeSummary), JSON.stringify(afterSummary), {
    source: 'launch-step-8',
    actor: actor,
    extendedTokenCount: extendedTokenCount,
    reopenedEscalatedCount: reopenedEscalatedCount
  });

  return {
    ok: true,
    exists: afterExt.exists,
    settingsTabGid: afterExt.settingsTabGid,
    settingsTabUrl: afterExt.settingsTabUrl,
    quarter: clean.quarter,
    quarterEndDate: clean.quarterEndDate,
    stepDaysBeforeEnd: afterExt.parsed.stepDaysBeforeEnd,
    minStepDays: afterExt.parsed.minStepDays,
    dueDays: afterExt.parsed.dueDays,
    reminderIntervalDays: afterExt.parsed.reminderIntervalDays,
    maxReminders: afterExt.parsed.maxReminders,
    tokenTtlDays: afterExt.parsed.tokenTtlDays,
    quarterEndDates: afterExt.parsed.quarterEndDates,
    extendedTokenCount: extendedTokenCount,
    reopenedEscalatedCount: reopenedEscalatedCount
  };
}

// ============================================================================
// Wave V4: Workbench TA Evaluations Read & Full-Text Normalization
// ============================================================================

/**
 * Pure helper (Wave V4): normalize a row from either Live `TA_Evaluations`
 * (ta-evaluation-workflow Data_Payload schema) or `TA_Evaluations_SafeMode`
 * into one unified Workbench object carrying full evaluation text.
 */
function normalizeTaEvaluationForWorkbench_(rawRow, opts) {
  const row = rawRow || {};
  const o = opts || {};

  function strVal(v) {
    if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
    return String(v == null ? '' : v).trim();
  }

  function decodeEntities(s) {
    return String(s || '')
      .replace(/&apos;/g, "'")
      .replace(/&#x2F;/g, '/')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
  }

  let payload = {};
  if (row.Data_Payload && typeof row.Data_Payload === 'object') {
    payload = row.Data_Payload;
  } else if (typeof row.Data_Payload === 'string' && row.Data_Payload.trim()) {
    try {
      const parsed = JSON.parse(row.Data_Payload);
      if (parsed && typeof parsed === 'object') payload = parsed;
    } catch (e) {}
  }

  const evalId = strVal(row.Evaluation_ID || row.evaluationId);
  const status = strVal(row.Status || row.status || 'NOT_STARTED').toUpperCase();
  const isSafeMode = o.isSafeMode !== undefined
    ? Boolean(o.isSafeMode)
    : (/^SAFE-/i.test(evalId) || Boolean(row.Cycle_ID && !row.Term));

  // Ratings list & overall rating
  const ratingsList = [];
  if (payload.ratings && typeof payload.ratings === 'object' && !Array.isArray(payload.ratings)) {
    Object.keys(payload.ratings).forEach(function (k) {
      const val = strVal(payload.ratings[k]);
      if (!val) return;
      ratingsList.push({ criterion: decodeEntities(k).trim(), rating: val });
    });
  } else if (strVal(payload.overallRating)) {
    ratingsList.push({ criterion: 'Overall Rating', rating: strVal(payload.overallRating) });
  }

  let overallRating = strVal(payload.overallRating);
  if (!overallRating && ratingsList.length) {
    const overallMatch = ratingsList.find(function (item) {
      return /^overall(\s+performance|\s+rating)?$/i.test(item.criterion);
    });
    overallRating = overallMatch ? overallMatch.rating : ratingsList[0].rating;
  }

  // Duties list (selectedDuties array for sandbox OR performed keys of taskStatus for live)
  const dutiesList = [];
  if (Array.isArray(payload.selectedDuties) && payload.selectedDuties.length) {
    payload.selectedDuties.forEach(function (d) {
      const s = strVal(d);
      if (s) dutiesList.push(s);
    });
  } else if (payload.taskStatus && typeof payload.taskStatus === 'object' && !Array.isArray(payload.taskStatus)) {
    const dutyLookup = {};
    if (typeof DUTY_LIST_ !== 'undefined' && Array.isArray(DUTY_LIST_)) {
      DUTY_LIST_.forEach(function (d) {
        dutyLookup['task_' + String(d).replace(/ /g, '_').toLowerCase()] = String(d);
      });
    }
    Object.keys(payload.taskStatus).forEach(function (rawKey) {
      const val = payload.taskStatus[rawKey];
      if (!val) return;
      if (typeof val === 'string') {
        const vNorm = val.trim();
        if (!vNorm || /^(na|n\/a|not\s+applicable|none|false|0)$/i.test(vNorm)) return;
      }
      const cleanKey = decodeEntities(rawKey).trim();
      let label = dutyLookup[cleanKey] || '';
      if (!label) {
        if (/^task_/i.test(cleanKey)) {
          const stripped = cleanKey.replace(/^task_/i, '').replace(/_/g, ' ').trim();
          label = stripped ? (stripped.charAt(0).toUpperCase() + stripped.slice(1)) : cleanKey;
        } else {
          label = cleanKey;
        }
      }
      if (!label) return;
      if (typeof val === 'string' && /^unsatisfactory$/i.test(val.trim())) {
        dutiesList.push(label + ' (Unsatisfactory)');
      } else {
        dutiesList.push(label);
      }
    });
  }

  // Evaluation basis & observation details
  let evalBasis = strVal(payload.evalBasis);
  if (/^class_visitation$/i.test(evalBasis)) evalBasis = 'Class Visitation';
  else if (/^other$/i.test(evalBasis)) evalBasis = 'Other';
  else if (!evalBasis && payload.observationCompleted === true) evalBasis = 'UW Policy 5.1 Observation Completed';

  const visitationDate = strVal(payload.visitationDate || payload.observationDate);
  const visitationDescription = strVal(payload.visitationDescription || payload.observationNote);
  const otherDuties = strVal(payload.otherDuties);

  // Instructor & TA narratives
  const strengths = strVal(payload.strengths || payload.strengthsText);
  const concerns = strVal(payload.concerns || payload.improvementsText || payload.growthText);
  const feedback = strVal(payload.feedback || payload.profFinalNotes);

  let taResponse = '';
  if (payload.responses && typeof payload.responses === 'object' && !Array.isArray(payload.responses)) {
    const respLabels = { context: 'Context', self_eval: 'Self-Evaluation', looking_ahead: 'Looking Ahead' };
    const respParts = [];
    Object.keys(payload.responses).forEach(function (k) {
      const v = strVal(payload.responses[k]);
      if (!v) return;
      respParts.push((respLabels[k] || k) + ': ' + v);
    });
    taResponse = respParts.join('\n\n');
  } else {
    taResponse = strVal(payload.responses || payload.taResponseText || payload.taComments);
  }

  // Signatures
  function formatSignature(nameVal, byVal, dateVal) {
    const nm = strVal(nameVal) || strVal(byVal);
    const dt = strVal(dateVal).slice(0, 10);
    if (nm && dt) return nm + ' (' + dt + ')';
    return nm || dt || '';
  }
  const profSignature = formatSignature(
    payload.profSignatureName || payload.signatureName,
    payload.profFinalSignedBy || payload.profSubmittedBy,
    payload.profSignatureTimestamp || payload.finalProfSignedAt || payload.profFinalSignedAt || payload.profSignedAt || payload.profSubmittedAt
  );
  const taSignature = formatSignature(
    payload.taSignatureName,
    payload.taSubmittedBy,
    payload.taSignatureTimestamp || payload.taSignedAt || payload.taSubmittedAt
  );

  // Document & Form URLs
  const timesheetUploaded = Boolean(
    row._timesheetUploaded ||
    payload.timesheetUploaded ||
    payload.timesheetConfirmed ||
    strVal(payload.timesheetFileId)
  );
  const timesheetUrl = strVal(row.Timesheet_URL || payload.timesheetUrl) || driveViewUrl_(payload.timesheetFileId);
  const jobDescPdfUrl = strVal(row.Job_Desc_PDF_URL || payload.jobDescPdfUrl);
  const pdfUrl = strVal(row.Final_PDF_Link) || driveViewUrl_(row.Final_PDF_File_ID);

  const token = strVal(row.Secure_Token);
  const appUrl = strVal(o.appUrl);
  const evalWebAppUrl = strVal(
    o.taEvalWebAppUrl ||
    (o.settings && o.settings.TA_EVAL_WEB_APP_URL) ||
    (typeof CONFIG !== 'undefined' && CONFIG.TA_EVAL_WEB_APP_URL)
  );
  let formUrl = '';
  if (token) {
    if (isSafeMode) {
      formUrl = safeModeSandboxUrl_(appUrl, token);
    } else if (evalWebAppUrl) {
      const actionMap = {
        PROF_EVAL_PENDING: 'prof_eval',
        TA_RESPONSE_PENDING: 'ta_respond',
        PROF_SIGN_PENDING: 'prof_sign'
      };
      const act = actionMap[status] || '';
      if (act) formUrl = evalWebAppUrl + '?action=' + act + '&token=' + encodeURIComponent(token);
    }
  }

  const hasFullText = Boolean(
    strengths ||
    concerns ||
    feedback ||
    taResponse ||
    dutiesList.length ||
    ratingsList.length ||
    visitationDescription ||
    evalBasis
  );

  const escalatedAt = strVal(payload.escalatedAt);
  const isEscalated = Boolean(
    status === 'ESCALATED' ||
    (escalatedAt && ['PROF_EVAL_PENDING', 'TA_RESPONSE_PENDING', 'PROF_SIGN_PENDING'].indexOf(status) !== -1)
  );

  return {
    evaluationId: evalId,
    sourceAssignmentId: strVal(row.Source_Assignment_ID || payload.sourceAssignmentId),
    term: strVal(row.Term || row.term),
    courseCode: strVal(row.Course_Code || row.courseCode),
    profName: strVal(row.Prof_Name || row.profName),
    profEmail: strVal(row.Prof_Email || row.profEmail),
    taName: strVal(row.TA_Name || row.taName),
    taEmail: strVal(row.TA_Email || row.taEmail),
    status: status,
    isEscalated: isEscalated,
    escalatedAt: escalatedAt,
    isSafeMode: isSafeMode,
    reminderCount: Number(row.Reminder_Count || 0) || 0,
    createdDate: strVal(row.Created_Date),
    completedDate: strVal(row.Completed_Date),
    lastActionDate: strVal(row.Last_Action_Date),
    timesheetUploaded: timesheetUploaded,
    timesheetUrl: timesheetUrl,
    jobDescPdfUrl: jobDescPdfUrl,
    pdfUrl: pdfUrl,
    formUrl: formUrl,
    overallRating: overallRating,
    ratingsList: ratingsList,
    evalBasis: evalBasis,
    visitationDate: visitationDate,
    visitationDescription: visitationDescription,
    dutiesList: dutiesList,
    otherDuties: otherDuties,
    strengths: strengths,
    concerns: concerns,
    feedback: feedback,
    taResponse: taResponse,
    profSignature: profSignature,
    taSignature: taSignature,
    hasFullText: hasFullText
  };
}

/**
 * Load and normalize TA Evaluations for the Workbench TA Evaluations tab.
 * Reading external `TA_Evaluations` is strictly read-only, so live evaluation
 * rows are ALWAYS read and matched to the active cycle (even when Safe Mode or
 * a -DRYRUN cycle is active). When Safe Mode is active, sandbox rows from
 * `TA_Evaluations_SafeMode` are also merged in, and live rows from other cycles
 * are summarized via `otherCyclesTotal` and `otherCyclesTerms`.
 */
function getWorkbenchTaEvaluations_(cycleObj, safeModeActive, appUrl, settings, preloaded) {
  const isSafe = Boolean(safeModeActive);
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : {});
  const baseUrl = String(appUrl || (typeof getAppUrl_ === 'function' ? getAppUrl_() : '') || '').trim();
  const cid = String(
    (cycleObj && typeof cycleObj === 'object' ? cycleObj.Cycle_ID : cycleObj) || ''
  ).trim();
  const pre = (preloaded && typeof preloaded === 'object') ? preloaded : null;

  function termMatchesCycle(termStr, cyc) {
    const cycObj = (cyc && typeof cyc === 'object')
      ? cyc
      : (cyc ? { Cycle_ID: String(cyc).trim() } : null);
    if (!cycObj) return true;
    const hasCycleBounds = Boolean(cycObj.Cycle_ID || cycObj.Quarter_AU || cycObj.Quarter_WI || cycObj.Quarter_SP);
    if (!hasCycleBounds) return true;
    if (typeof quarterBelongsToCycle_ === 'function') {
      return Boolean(quarterBelongsToCycle_(termStr, cycObj));
    }
    const baseCid = String(cycObj.Cycle_ID || '').replace(/-DRYRUN$/i, '').trim();
    if (!baseCid) return true;
    const parsed = cycleFromQuarterTerm_(termStr);
    if (parsed && parsed.cycleId) {
      return parsed.cycleId === baseCid;
    }
    const sumMatch = String(termStr || '').trim().match(/^(?:SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})$/i);
    if (sumMatch) {
      const yr = sumMatch[1].length === 2 ? parseInt('20' + sumMatch[1], 10) : parseInt(sumMatch[1], 10);
      const sumCid = (yr - 1) + '-' + String(yr).slice(-2);
      return sumCid === baseCid;
    }
    return true;
  }

  let allLiveRows = [];
  let liveError = '';
  try {
    const loadedLive = (pre && Array.isArray(pre.liveEvalRows)) ? pre.liveEvalRows : readExternalTaEvaluations_();
    if (Array.isArray(loadedLive)) allLiveRows = loadedLive;
  } catch (e) {
    allLiveRows = [];
    liveError = String(e && e.message ? e.message : e);
  }

  const matchingLiveRaw = [];
  const otherTermsSet = {};
  let otherCyclesTotal = 0;
  allLiveRows.forEach(function (r) {
    if (termMatchesCycle(r.Term, cycleObj)) {
      matchingLiveRaw.push(r);
    } else {
      otherCyclesTotal++;
      const tLabel = String(r.Term || '').trim();
      if (tLabel) otherTermsSet[tLabel] = true;
    }
  });
  const otherCyclesTerms = Object.keys(otherTermsSet).sort();

  const liveNormalized = matchingLiveRaw.map(function (r) {
    return normalizeTaEvaluationForWorkbench_(r, {
      isSafeMode: false,
      appUrl: baseUrl,
      settings: s
    });
  });

  let sandboxNormalized = [];
  let sandboxError = '';
  if (isSafe) {
    try {
      const safeSource = (pre && Array.isArray(pre.safeEvalRows)) ? pre.safeEvalRows : readSafeModeEvalRows_();
      const safeRaw = safeSource.filter(function (r) {
        return !cid || String(r.Cycle_ID || '').trim() === cid;
      });
      sandboxNormalized = safeRaw.map(function (r) {
        return normalizeTaEvaluationForWorkbench_(r, {
          isSafeMode: true,
          appUrl: baseUrl,
          settings: s
        });
      });
    } catch (e) {
      sandboxNormalized = [];
      sandboxError = String(e && e.message ? e.message : e);
    }
  }

  const seenIds = {};
  const rows = [];
  sandboxNormalized.forEach(function (item) {
    const idKey = item.evaluationId ? String(item.evaluationId).toUpperCase() : '';
    if (idKey && seenIds[idKey]) return;
    if (idKey) seenIds[idKey] = true;
    rows.push(item);
  });
  liveNormalized.forEach(function (item) {
    const idKey = item.evaluationId ? String(item.evaluationId).toUpperCase() : '';
    if (idKey && seenIds[idKey]) return;
    if (idKey) seenIds[idKey] = true;
    rows.push(item);
  });

  rows.sort(function (a, b) {
    const tCmp = String(a.term || '').localeCompare(String(b.term || ''));
    if (tCmp !== 0) return tCmp;
    const cCmp = String(a.courseCode || '').localeCompare(String(b.courseCode || ''));
    if (cCmp !== 0) return cCmp;
    const nCmp = String(a.taName || a.taEmail || '').localeCompare(String(b.taName || b.taEmail || ''));
    if (nCmp !== 0) return nCmp;
    return String(a.evaluationId || '').localeCompare(String(b.evaluationId || ''));
  });

  let completed = 0;
  let inProgress = 0;
  let notStarted = 0;
  let escalated = 0;
  let liveCount = 0;
  let sandboxCount = 0;
  rows.forEach(function (r) {
    if (r.isSafeMode) sandboxCount++;
    else liveCount++;
    const st = String(r.status || '').toUpperCase().trim();
    if (st === 'COMPLETED' || st === 'PDF_GENERATING') completed++;
    else if (st === 'ESCALATED' || st === 'OVERDUE' || st === 'EXPIRED' || r.isEscalated) escalated++;
    else if (st === 'NOT_STARTED' || !st) notStarted++;
    else inProgress++;
  });

  let sourceLabel = 'Live TA Evaluation System (TA_Evaluations)';
  if (liveCount > 0 && sandboxCount > 0) {
    sourceLabel = 'Live TA_Evaluations + Safe-Mode Sandbox';
  } else if (liveCount > 0) {
    sourceLabel = 'Live TA Evaluation System (TA_Evaluations)';
  } else if (sandboxCount > 0) {
    sourceLabel = 'Safe-Mode Sandbox (TA_Evaluations_SafeMode)';
  } else if (isSafe) {
    sourceLabel = 'Live TA_Evaluations + Safe-Mode Sandbox';
  }

  const error = [liveError, sandboxError].filter(Boolean).join('; ');

  return {
    rows: rows,
    summary: {
      total: rows.length,
      completed: completed,
      inProgress: inProgress,
      notStarted: notStarted,
      escalated: escalated,
      isSafeMode: isSafe,
      liveCount: liveCount,
      sandboxCount: sandboxCount,
      otherCyclesTotal: otherCyclesTotal,
      otherCyclesTerms: otherCyclesTerms
    },
    sourceLabel: sourceLabel,
    error: error
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeTermForEval_,
    evaluateStudentLeaveStatus_,
    stripMyGradHtml_,
    parseMyGradSnapshotRow_,
    evaluateStudentMilestoneFlags_,
    buildOeaScoreSeries_,
    parseGradCoursesSafe_,
    aggregateStudentProfile_,
    getUnifiedStudentProfile,
    reparseStudentOeaEvals,
    syncTaEvaluationsBack_,
    syncTaEvaluationsBack,
    assertCanPushToTaEvaluations_,
    pushQuarterToTaEvaluations,
    checkTaEvaluationGoLiveReadiness_,
    checkTaEvaluationGoLiveReadiness,
    buildCourseTitlesMap_,
    computeYearsInProgram_,
    resolveQualifiedCoursesForStudent_,
    summarizeAnnualReviews_,
    resolveGradReviewProfileAccess_,
    buildFundingTeachingTimeline_,
    validateSafeModeProfEval_,
    composeSafeModeEvalEmail_,
    buildSafeModeEvalPdfHtml_,
    getSafeModeEvaluationState_,
    pushQuarterToTaEvaluationsSafeMode,
    launchSafeModeEvaluations,
    getSafeModeEvaluationFormData,
    submitSafeModeProfEval,
    submitSafeModeTaResponse,
    submitSafeModeProfFinalSign,
    sendSafeModeEvalReminder,
    cleanupSafeModeEvaluations,
    nextLiveEvaluationNumber_,
    parseExternalTaEvalSettings_,
    readExternalTaEvalSettings_,
    computeTaEvalTokenExpiryIso_,
    inferPendingStageForTaEvalPayload_,
    liveTaEvalDueDate_,
    validateTaEvalDeadlineUpdate_,
    getLiveTaEvalDeadlineSettings,
    saveLiveTaEvalDeadlineSettings,
    composeLiveTaEvalEmail_,
    summarizeLiveTaEvaluations_,
    getLiveTaEvaluationsSummary,
    launchLiveTaEvaluationsFromApp,
    sendLiveTaEvaluationReminderFromApp,
    normalizeTaEvaluationForWorkbench_,
    getWorkbenchTaEvaluations_,
    getMyStudentProfile,
    buildMyStudentProfile_
  };
}

/**
 * Wave BA: Student self-service Unified Profile endpoint.
 * Strictly authenticates against Session.getActiveUser().getEmail() (ignores any email argument),
 * never reads or returns Advising Meeting Notes (GPA_Meeting_Notes), GPA_Todo_Items,
 * Academic_Progress_Actions (Policy 3.7), Assignment_Decision_Log, internal GPC_Notes,
 * ranking scores/rationales, or Graduate Review Confidential notes.
 */
function getMyStudentProfile(previewAsEmail) {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    const caller = String(typeof getActiveUserEmail_ === 'function' ? getActiveUserEmail_() : '').trim().toLowerCase();
    const preview = (previewAsEmail && typeof resolveStaffPreviewAs_ === 'function')
      ? resolveStaffPreviewAs_(previewAsEmail, caller, 'my-profile')
      : { active: false, effectiveEmail: caller, previewBy: '' };
    return buildMyStudentProfile_(preview.active ? preview.effectiveEmail : '', preview.active ? { previewBy: preview.previewBy } : null);
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

function buildMyStudentProfile_(overrideEmail, previewMeta) {
  const activeCaller = String(typeof getActiveUserEmail_ === 'function' ? getActiveUserEmail_() : '').trim().toLowerCase();
  const useOverride = Boolean(
    overrideEmail &&
    previewMeta &&
    previewMeta.previewBy &&
    typeof isAdminEmail_ === 'function' &&
    isAdminEmail_(activeCaller) &&
    /^[a-z0-9._%+-]+@uw\.edu$/i.test(String(overrideEmail).trim())
  );
  const emailLower = useOverride ? String(overrideEmail).trim().toLowerCase() : activeCaller;
  if (!emailLower || !/@uw\.edu$/i.test(emailLower)) {
    throw new Error('Please sign in with your @uw.edu account to view your profile.');
  }
  const settings = typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const appUrl = typeof getAppUrl_ === 'function' ? getAppUrl_() : String(settings.APP_URL || CONFIG.APP_URL || '');
  const gradWebAppBase = String((settings && settings.GRAD_REVIEW_WEB_APP_URL) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_WEB_APP_URL) || '').trim().replace(/\/+$/, '');
  const activeCycleId = String((settings && settings.ACTIVE_CYCLE_ID) || (typeof CONFIG !== 'undefined' && CONFIG.ACTIVE_CYCLE_ID) || '').trim();

  // Batch-preload ONLY non-sensitive student tabs (never advising/Policy 3.7/decision log/Confidential).
  if (typeof uwLoadReadsPreload_ === 'function') {
    const safeMasterTabs = [
      CONFIG.TABS.APPLICATIONS,
      CONFIG.TABS.STUDENT_FUNDING_LEDGER,
      CONFIG.TABS.ASSIGNMENTS,
      CONFIG.TABS.ANNUAL_OFFERS,
      CONFIG.TABS.STUDENT_TA_HISTORY,
      CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL,
      CONFIG.TABS.JOB_DESCRIPTIONS,
      CONFIG.TABS.MID_QUARTER_CHECKINS,
      CONFIG.TABS.COURSES,
      CONFIG.TABS.CYCLES
    ].filter(Boolean);
    uwLoadReadsPreload_(String(settings.MASTER_SPREADSHEET_ID || CONFIG.MASTER_SPREADSHEET_ID || ''), safeMasterTabs);
    const grId = String(settings.GRAD_REVIEW_SPREADSHEET_ID || CONFIG.GRAD_REVIEW_SPREADSHEET_ID || '').trim();
    if (grId) {
      uwLoadReadsPreload_(grId, ['Students', 'Reviews', 'Course_Feedback', 'Feedback_Records']);
    }
  }

  const readSafe = function (tab) {
    try { return readTabObjects_(tab) || []; } catch (_) { return []; }
  };
  const sameStudent = function (row, keys) {
    for (let i = 0; i < keys.length; i++) {
      if (String((row && row[keys[i]]) || '').trim().toLowerCase() === emailLower) return true;
    }
    return false;
  };
  const humanQuarter = function (code) {
    const raw = String(code || '').trim();
    if (!raw) return '';
    const m = raw.match(/^(AUT?|WIN?|SPR?|SUM?)\s*'?(\d{2,4})$/i);
    if (!m) return raw;
    const pref = m[1].toUpperCase();
    const yr = m[2].length === 2 ? ('20' + m[2]) : m[2];
    const name = pref.indexOf('AU') === 0 ? 'Autumn' : (pref.indexOf('WI') === 0 ? 'Winter' : (pref.indexOf('SP') === 0 ? 'Spring' : 'Summer'));
    return name + ' ' + yr;
  };

  // 1. Courses title lookup
  const courseTitles = {};
  readSafe(CONFIG.TABS.COURSES).forEach(function (c) {
    const code = String(c.Course_Code || '').trim().toUpperCase();
    if (code) courseTitles[code] = String(c.Title || c.Course_Title || '').trim();
  });

  // 2. Graduate Review public student record (strictly own row, zero Confidential)
  let grStudent = null;
  let grFeedback = [];
  let grReviews = [];
  const grOpenReviews = [];
  try {
    const grData = typeof readGradReviewPublicTables_ === 'function'
      ? readGradReviewPublicTables_(settings, { includeReviews: true, includeFeedback: true, includeRecords: false })
      : null;
    if (grData) {
      grStudent = (grData.students || []).find(function (s) {
        return String(s.Email || s.Student_Email || '').trim().toLowerCase() === emailLower;
      }) || null;
      // Only RELEASED or STUDENT_ONLY course feedback is visible to the student; strip internal GPC notes.
      grFeedback = (grData.courseFeedback || []).filter(function (f) {
        if (String(f.Student_Email || '').trim().toLowerCase() !== emailLower) return false;
        const st = String(f.Status || '').trim().toUpperCase();
        return st === 'RELEASED' || st === 'STUDENT_ONLY';
      }).map(function (f) {
        return {
          quarter: humanQuarter(f.Quarter || f.Term || ''),
          courseCode: String(f.Course_Code || f.Course || '').trim(),
          instructorName: String(f.Instructor_Name || '').trim(),
          status: String(f.Status || '').trim(),
          releasedAt: String(f.Released_At || '').trim().slice(0, 10)
        };
      });
      // Only COMPLETED or STUDENT_ACK_PENDING reviews in history (never pre-release ratings or calibration/Confidential notes).
      (grData.reviews || []).forEach(function (r) {
        if (String(r.Student_Email || '').trim().toLowerCase() !== emailLower) return;
        const st = String(r.Status || '').trim().toUpperCase();
        const cy = String(r.Cycle || r.Cycle_Year || '').trim();
        const rtype = String(r.Type || r.Review_Type || 'ANNUAL').trim();
        const prog = String(r.Program || '').trim().toUpperCase();
        const stuTok = String(r.Secure_Token || r.Student_Token || '').trim();
        if (st === 'COMPLETED' || st === 'STUDENT_ACK_PENDING') {
          const pdfId = String(r.Final_PDF_ID || r.PDF_File_ID || '').trim();
          grReviews.push({
            cycleYear: cy,
            reviewType: rtype,
            status: String(r.Status || '').trim(),
            completedAt: String(r.Updated_At || r.Completed_At || r.Letter_Released_At || '').trim().slice(0, 10),
            pdfUrl: pdfId ? ('https://drive.google.com/file/d/' + encodeURIComponent(pdfId) + '/view') : ''
          });
        }
        if (gradWebAppBase && stuTok && ['STUDENT_PENDING', 'STUDENT_REVISION_PENDING', 'STUDENT_ACK_PENDING'].indexOf(st) !== -1) {
          const isMa = /MA/i.test(rtype) || (rtype === 'INTERIM' && prog === 'MA');
          grOpenReviews.push({
            label: st === 'STUDENT_ACK_PENDING'
              ? ('Acknowledge your ' + (cy ? (cy + ' ') : '') + (isMa ? 'MA Check-In' : 'Annual Review') + ' letter')
              : ('Complete your ' + (isMa ? 'MA Check-In' : 'Annual Progress Review')),
            detail: cy ? ('Academic year ' + cy) : 'Action needed',
            href: gradWebAppBase + '?t=' + encodeURIComponent(stuTok)
          });
        }
      });
    }
  } catch (_) {}

  // 3. MyGrad prefill snapshot (own row, non-grade milestones)
  const prefillRow = readSafe(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL).find(function (r) {
    return sameStudent(r, ['Student_Email', 'Email']);
  }) || null;

  // 4. Own TA Applications (sanitized — no internal ranking scores or staff notes)
  const ownApps = readSafe(CONFIG.TABS.APPLICATIONS).filter(function (a) {
    return sameStudent(a, ['Student_Email', 'Email']);
  });
  const appsSanitized = ownApps.map(function (a) {
    return {
      cycleId: String(a.Cycle_ID || '').trim(),
      status: String(a.Status || '').trim(),
      submittedAt: String(a.Submitted_At || '').trim().slice(0, 10),
      requestedQuarters: [
        String(a.Avail_AU || '').toUpperCase() === 'YES' ? 'Autumn' : '',
        String(a.Avail_WI || '').toUpperCase() === 'YES' ? 'Winter' : '',
        String(a.Avail_SP || '').toUpperCase() === 'YES' ? 'Spring' : ''
      ].filter(Boolean).join(', ')
    };
  });

  // 5. Guaranteed Funding Ledger (sanitized — no internal verifier email or staff exception notes)
  const fundingLedger = readSafe(CONFIG.TABS.STUDENT_FUNDING_LEDGER).filter(function (f) {
    return sameStudent(f, ['Student_Email', 'Email']);
  }).map(function (f) {
    const qtrs = [];
    if (String(f.Funded_AU || '').toUpperCase() === 'YES') qtrs.push('Autumn');
    if (String(f.Funded_WI || '').toUpperCase() === 'YES') qtrs.push('Winter');
    if (String(f.Funded_SP || '').toUpperCase() === 'YES') qtrs.push('Spring');
    const st = String(f.Verification_Status || '').trim().toUpperCase();
    return {
      cycleId: String(f.Cycle_ID || '').trim(),
      quarters: qtrs.join(', ') || String(f.Funded_Quarters || '').trim() || 'Recorded on file',
      verified: st === 'VERIFIED' || st === 'GPC_VERIFIED'
    };
  });

  // 6. Own TA Assignments & Job Descriptions (sanitized — zero GPC_Notes or ranking rationales)
  const jdByAsg = {};
  const ownJds = readSafe(CONFIG.TABS.JOB_DESCRIPTIONS).filter(function (j) {
    return sameStudent(j, ['TA_Email', 'Student_Email']);
  });
  ownJds.forEach(function (j) {
    const aid = String(j.Assignment_ID || '').trim();
    if (aid) jdByAsg[aid] = j;
  });

  const ownAssignments = readSafe(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
    return sameStudent(a, ['TA_Email', 'Student_Email']);
  });
  const assignmentsSanitized = ownAssignments
    .filter(function (a) {
      const st = String(a.Assignment_Status || '').trim().toUpperCase();
      // Only show confirmed/sent/active/completed assignments to the student (never internal PROPOSED drafts!)
      return ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE', 'COMPLETED'].indexOf(st) !== -1;
    })
    .map(function (a) {
      const code = String(a.Course_Code || '').trim().toUpperCase();
      const aid = String(a.Assignment_ID || '').trim();
      const jd = jdByAsg[aid] || null;
      const jdStatus = jd ? String(jd.Status || '').trim().toUpperCase() : '';
      return {
        cycleId: String(a.Cycle_ID || '').trim(),
        quarter: humanQuarter(a.Quarter || ''),
        quarterCode: String(a.Quarter || '').trim(),
        courseCode: code,
        courseTitle: String(a.Course_Title || courseTitles[code] || '').trim(),
        instructorName: String(a.Instructor_Name || '').trim(),
        status: String(a.Assignment_Status || '').trim(),
        timesheetUrl: String(a.Timesheet_URL || '').trim(),
        jdStatus: jdStatus,
        jdPdfUrl: (jd && jdStatus === 'COMPLETED') ? String(jd.PDF_URL || '').trim() : ''
      };
    });

  // 7. Prior TA History (own rows)
  const priorHistory = readSafe(CONFIG.TABS.STUDENT_TA_HISTORY).filter(function (h) {
    return sameStudent(h, ['Student_Email', 'Email', 'TA_Email']);
  }).map(function (h) {
    const code = String(h.Course_Code || '').trim().toUpperCase();
    return {
      quarter: humanQuarter(h.Quarter || h.Term || ''),
      courseCode: code,
      courseTitle: String(h.Course_Title || courseTitles[code] || '').trim(),
      instructorName: String(h.Instructor_Name || '').trim()
    };
  });

  // 7b. Own TA Evaluations (completed signed PDFs + open TA response links; strictly own rows)
  const taEvaluations = [];
  const openTaEvalActions = [];
  const taEvalWebAppUrl = String((settings && settings.TA_EVAL_WEB_APP_URL) || (typeof CONFIG !== 'undefined' && CONFIG.TA_EVAL_WEB_APP_URL) || '').trim().replace(/\/+$/, '');
  try {
    if (typeof readExternalTaEvaluations_ === 'function') {
      const extEvals = readExternalTaEvaluations_() || [];
      extEvals.forEach(function (ev) {
        const evTa = String((ev && (ev.TA_Email || ev.taEmail)) || '').trim().toLowerCase();
        if (evTa !== emailLower) return;
        const st = String((ev && (ev.Status || ev.status)) || '').trim().toUpperCase();
        const code = String((ev && (ev.Course_Code || ev.courseCode)) || '').trim().toUpperCase();
        const qtr = humanQuarter((ev && (ev.Term || ev.Quarter || ev.term)) || '');
        const prof = String((ev && (ev.Prof_Name || ev.Instructor_Name || ev.profName)) || '').trim();
        if (st === 'COMPLETED') {
          const pdfFileId = String((ev && (ev.PDF_File_ID || ev.pdfFileId)) || '').trim();
          const pdfUrl = String((ev && (ev.PDF_URL || ev.pdfUrl)) || '').trim() ||
            (pdfFileId ? ('https://drive.google.com/file/d/' + encodeURIComponent(pdfFileId) + '/view') : '');
          taEvaluations.push({
            evaluationId: String((ev && (ev.Evaluation_ID || ev.evaluationId)) || '').trim(),
            quarter: qtr,
            courseCode: code,
            courseTitle: String(courseTitles[code] || '').trim(),
            instructorName: prof,
            status: 'COMPLETED',
            pdfUrl: pdfUrl
          });
        } else if (st === 'TA_RESPONSE_PENDING' && taEvalWebAppUrl) {
          const tok = String((ev && (ev.Secure_Token || ev.token)) || '').trim();
          if (tok) {
            openTaEvalActions.push({
              label: 'Respond to your TA Evaluation' + (code ? (' (' + code + ')') : ''),
              detail: qtr || 'Action needed',
              href: taEvalWebAppUrl + '?token=' + encodeURIComponent(tok)
            });
          }
        }
      });
    }
  } catch (_) {}

  // 7c. Open Mid-Quarter TA Check-Ins (strictly own INVITED rows not yet submitted)
  const openCheckInActions = [];
  if (CONFIG.TABS && CONFIG.TABS.MID_QUARTER_CHECKINS) {
    readSafe(CONFIG.TABS.MID_QUARTER_CHECKINS).forEach(function (ci) {
      if (!sameStudent(ci, ['TA_Email', 'Student_Email'])) return;
      const st = String(ci.Status || '').trim().toUpperCase();
      if (st === 'SUBMITTED' || st === 'REVIEWED' || String(ci.Submitted_At || '').trim()) return;
      if (st === 'INVITED' || String(ci.Invited_At || '').trim() || String(ci.Token || '').trim()) {
        const tok = String(ci.Token || '').trim();
        const qtr = humanQuarter(ci.Quarter || '');
        const code = String(ci.Course_Code || '').trim().toUpperCase();
        openCheckInActions.push({
          label: 'Submit Mid-Quarter TA Check-In' + (code ? (' (' + code + ')') : ''),
          detail: qtr || 'Invited',
          href: appUrl + '?view=mid-quarter-checkin' + (tok ? ('&token=' + encodeURIComponent(tok)) : '')
        });
      }
    });
  }

  // 8. Open Actions ("What's open for you right now")
  const openActions = [];
  const seenActionHrefs = {};
  const pushOpenAction = function (it) {
    if (!it || !it.label) return;
    const key = String(it.href || it.label).trim();
    if (seenActionHrefs[key]) return;
    seenActionHrefs[key] = true;
    openActions.push(it);
  };
  try {
    if (typeof getParticipantOpenItems_ === 'function') {
      const taItems = getParticipantOpenItems_(emailLower, settings) || [];
      taItems.forEach(pushOpenAction);
    }
  } catch (_) {}
  openCheckInActions.forEach(pushOpenAction);
  openTaEvalActions.forEach(pushOpenAction);
  grOpenReviews.forEach(pushOpenAction);
  if (gradWebAppBase && grFeedback.length > 0) {
    pushOpenAction({
      label: 'Read your released Course Feedback',
      detail: grFeedback.length + ' released ' + (grFeedback.length === 1 ? 'entry' : 'entries'),
      href: gradWebAppBase + '?view=student'
    });
  }

  // 9. Identity & Milestones
  const latestApp = ownApps[ownApps.length - 1] || {};
  const studentName = String(
    (grStudent && (grStudent.Name || grStudent.Student_Name)) ||
    latestApp.Student_Name ||
    (prefillRow && prefillRow.Student_Name) ||
    emailLower.split('@')[0]
  ).trim();
  const preferredFirst = String(
    (grStudent && grStudent.Preferred_First) ||
    (studentName.indexOf(',') !== -1 ? studentName.split(',').slice(1).join(' ').trim().split(/\s+/)[0] : studentName.split(/\s+/)[0]) ||
    ''
  ).trim();
  const yesish = function (v) {
    const s = String(v == null ? '' : v).trim().toUpperCase();
    return s === 'YES' || s === 'TRUE' || s === 'Y' || s === '1' || s === 'GRANTED' || s === 'ACTIVE' || s === 'PASSED';
  };
  const anth800 = Number(
    (grStudent && (grStudent.ANTH_800_Credits != null ? grStudent.ANTH_800_Credits : grStudent.Anth800_Credits)) ||
    (prefillRow && prefillRow.ANTH_800_Credits) ||
    0
  ) || 0;
  const uwDegrees = String((grStudent && grStudent.UW_Degrees) || (prefillRow && prefillRow.UW_Degrees) || '').trim();
  const hasAnthroMa = /anth/i.test(uwDegrees) && /\b(ma|m\.a\.|master)/i.test(uwDegrees);
  const candidacyDate = String((grStudent && grStudent.Candidacy_Date) || (prefillRow && prefillRow.Candidacy_Date) || '').trim();
  const hasDocComm = yesish((grStudent && grStudent.Has_Doctoral_Committee) || (prefillRow && prefillRow.Has_Doctoral_Committee));
  const graduated = yesish((grStudent && grStudent.Graduated) || (prefillRow && prefillRow.Graduated));

  const gpcEmail = (typeof parseUwEmailList_ === 'function' ? parseUwEmailList_(settings.GPC_EMAIL || CONFIG.GPC_EMAIL)[0] : '') ||
    String(settings.GPC_EMAIL || CONFIG.GPC_EMAIL || 'bmarwick@uw.edu').trim();
  const advisorEmail = (typeof parseUwEmailList_ === 'function' ? parseUwEmailList_(settings.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL)[0] : '') ||
    String(settings.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL || 'agp-advisor@uw.edu').trim();

  return {
    studentSelfMode: true,
    isStaffPreview: useOverride,
    previewedBy: useOverride ? activeCaller : '',
    foundRecord: Boolean(grStudent || prefillRow || ownApps.length || ownAssignments.length || priorHistory.length || fundingLedger.length),
    studentEmail: emailLower,
    studentName: studentName,
    preferredFirst: preferredFirst,
    program: String((grStudent && grStudent.Program) || latestApp.Program || '').trim(),
    subfield: String((grStudent && grStudent.Subfield) || latestApp.Subfield || '').trim(),
    entryQuarter: humanQuarter((grStudent && grStudent.Entry_Quarter) || latestApp.Entry_Quarter || ''),
    status: String((grStudent && grStudent.Status) || '').trim(),
    advisorNames: String((grStudent && (grStudent.Advisor_Names || grStudent.Advisor)) || (prefillRow && prefillRow.Advisor_Chair) || '').trim(),
    chairName: String((grStudent && grStudent.Chair_Name) || '').trim(),
    milestones: {
      hasAnthroMa: hasAnthroMa,
      uwDegrees: uwDegrees,
      hasDocCommittee: hasDocComm,
      candidacyGranted: Boolean(candidacyDate) || yesish(grStudent && grStudent.Candidacy_Granted),
      candidacyDate: candidacyDate,
      anth800Credits: anth800,
      graduated: graduated,
      mygradSyncedAt: String((prefillRow && (prefillRow.Synced_At || prefillRow.Updated_At)) || '').trim().slice(0, 10)
    },
    openActions: openActions,
    fundingLedger: fundingLedger,
    applications: appsSanitized,
    assignments: assignmentsSanitized,
    priorHistory: priorHistory,
    taEvaluations: taEvaluations,
    courseFeedback: grFeedback,
    annualReviews: grReviews,
    activeCycleId: activeCycleId,
    appUrl: appUrl,
    gradReviewBaseUrl: gradWebAppBase,
    advisorEmail: advisorEmail,
    gpcEmail: gpcEmail
  };
}
