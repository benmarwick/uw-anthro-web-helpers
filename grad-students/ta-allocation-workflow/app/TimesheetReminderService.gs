/**
 * Build Question 3: Automated Weekly Warm Timesheet Reminder Emails
 *
 * Sends a warm, branded weekly check-in to active TAs with a direct button to
 * their private weekly timesheet copy, stopping automatically for each TA as
 * soon as their row in TA_Evaluations moves past NOT_STARTED (or passes the
 * quarter end / configured evaluation launch date).
 *
 * Designed for unattended Apps Script time-driven triggers:
 *   - Uses LockService.getScriptLock() to prevent overlapping sends
 *   - Never calls assertAdmin_() on a real trigger event (e && e.triggerUid)
 *   - Reads TA_Evaluations live via readExternalTaEvaluations_()
 *   - Enforces a 6-day duplicate-send guard against Email_Log ('TS-REMINDER')
 */

const TIMESHEET_REMINDER_TEMPLATE_CODE_ = 'TS-REMINDER';
const TIMESHEET_REMINDER_DEDUP_DAYS_ = 6;
const TIMESHEET_REMINDER_HANDLER_ = 'sendWeeklyTimesheetReminders';

const MONTH_INDEX_MAP_ = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

/**
 * Parses ISO dates ('2027-09-16', ISO timestamps), Date objects, and legacy
 * contract start strings ('16 Sep 27', '16 Dec 2027', 'Sep 16, 2027') into a
 * UTC-noon Date so calendar-day comparisons are immune to timezone drift.
 */
function parseFlexibleDate_(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val;
  }
  const s = String(val).trim();
  if (!s) return null;

  // ISO date-only YYYY-MM-DD (or YYYY-MM-DDT...)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    return new Date(Date.UTC(y, m - 1, d, 20, 0, 0));
  }

  // Legacy DD Mon YY or DD Mon YYYY (e.g., '16 Sep 27', '16 Dec 2027')
  const dmyMatch = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{2}|\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const mon = MONTH_INDEX_MAP_[dmyMatch[2].toLowerCase()];
    let yr = parseInt(dmyMatch[3], 10);
    if (yr < 100) yr += 2000;
    if (mon !== undefined) return new Date(Date.UTC(yr, mon, day, 20, 0, 0));
  }

  // Month DD, YYYY (e.g., 'Sep 16, 2027')
  const mdyMatch = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2}|\d{4})$/);
  if (mdyMatch) {
    const mon = MONTH_INDEX_MAP_[mdyMatch[1].toLowerCase()];
    const day = parseInt(mdyMatch[2], 10);
    let yr = parseInt(mdyMatch[3], 10);
    if (yr < 100) yr += 2000;
    if (mon !== undefined) return new Date(Date.UTC(yr, mon, day, 20, 0, 0));
  }

  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formats a Date into YYYY-MM-DD in America/Los_Angeles (using a fixed UTC-8/
 * UTC-7 safe offset fallback in Node when Utilities is unavailable).
 */
function dateKeyLocal_(dateObj) {
  const d = dateObj instanceof Date ? dateObj : parseFlexibleDate_(dateObj);
  if (!d || isNaN(d.getTime())) return '';
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    return Utilities.formatDate(d, 'America/Los_Angeles', 'yyyy-MM-dd');
  }
  // In Node unit tests, compute YYYY-MM-DD in America/Los_Angeles via Intl
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    if (map.year && map.month && map.day) return map.year + '-' + map.month + '-' + map.day;
  } catch (e) {}
  return d.toISOString().slice(0, 10);
}

function quarterPrefixFromTerm_(quarterStr) {
  const s = String(quarterStr || '').trim().toUpperCase();
  if (/^(AUT|AU|FA)/.test(s)) return 'AU';
  if (/^(WIN|WI)/.test(s)) return 'WI';
  if (/^(SPR|SP)/.test(s)) return 'SP';
  if (/^(SUM|SU)/.test(s)) return 'SU';
  return '';
}

function resolveQuarterEndDate_(quarterStr) {
  if (typeof quarterEndDate_ === 'function') {
    const d = quarterEndDate_(quarterStr);
    if (d) return d;
  }
  const term = typeof normalizeTermForEval_ === 'function'
    ? normalizeTermForEval_(quarterStr)
    : (typeof quarterKey_ === 'function'
        ? (quarterKey_(quarterStr) || String(quarterStr || '').trim())
        : String(quarterStr || '').trim());
  if (typeof QUARTER_END_DATES_ !== 'undefined' && QUARTER_END_DATES_ && QUARTER_END_DATES_[term]) {
    return parseFlexibleDate_(QUARTER_END_DATES_[term]);
  }
  return null;
}

/**
 * Wave G6: Normalizes a Date or ISO/flexible date string to YYYY-MM-DD for
 * deterministic calendar-day lifecycle comparisons.
 */
function normalizeLifecycleDayIso_(todayIsoOrDate) {
  if (!todayIsoOrDate) return dateKeyLocal_(new Date());
  if (typeof todayIsoOrDate === 'string') {
    const s = todayIsoOrDate.trim();
    const iso = s.match(/^(\d{4}-\d{2}-\d{2})(?:$|T|\s)/);
    if (iso) return iso[1];
  }
  return dateKeyLocal_(todayIsoOrDate);
}

/**
 * Wave G6: Pure automatic lifecycle transition evaluator for an Assignment row.
 *
 * Rules:
 *   - ACCEPTED -> ACTIVE ONLY when BOTH Job_Desc_Status is 'COMPLETED' or 'SIGNED'
 *     AND todayIso >= contractStartIso. If also past quarter end or
 *     Eval_Status === 'COMPLETED', transitions directly to 'COMPLETED'.
 *   - ACTIVE -> COMPLETED when Eval_Status === 'COMPLETED' OR
 *     todayIso > quarterEndIso (using resolveQuarterEndDate_ / QUARTER_END_DATES_).
 *   - Never modifies PROPOSED, READY_TO_NOTIFY, OFFER_SENT, CHANGE_PENDING,
 *     CHANGE_SENT, DECLINED, or COMPLETED.
 */
function evaluateAssignmentLifecycleTransition_(asg, cycle, todayIso) {
  const curStatus = String((asg && asg.Assignment_Status) || '').trim().toUpperCase();
  const todayKey = normalizeLifecycleDayIso_(todayIso);
  const startDate = contractStartForAssignment_(asg, cycle);
  const contractStartIso = startDate ? dateKeyLocal_(startDate) : '';
  const qEndDate = resolveQuarterEndDate_(asg && asg.Quarter);
  const quarterEndIso = qEndDate ? dateKeyLocal_(qEndDate) : '';

  const jdStatus = String((asg && asg.Job_Desc_Status) || '').trim().toUpperCase();
  const jdDone = jdStatus === 'COMPLETED' || jdStatus === 'SIGNED';
  const evalStatus = String((asg && asg.Eval_Status) || '').trim().toUpperCase();
  const evalCompleted = evalStatus === 'COMPLETED';
  const isOnOrAfterStart = Boolean(contractStartIso && todayKey && todayKey >= contractStartIso);
  const isPastQuarterEnd = Boolean(quarterEndIso && todayKey && todayKey > quarterEndIso);

  function out(toStatus, reason) {
    return {
      changed: Boolean(toStatus && toStatus !== curStatus),
      fromStatus: curStatus,
      toStatus: toStatus || curStatus,
      reason: reason,
      contractStartIso: contractStartIso,
      quarterEndIso: quarterEndIso
    };
  }

  if (curStatus === 'ACCEPTED') {
    if (jdDone && isOnOrAfterStart) {
      if (evalCompleted) return out('COMPLETED', 'EVAL_COMPLETED');
      if (isPastQuarterEnd) return out('COMPLETED', 'PAST_QUARTER_END');
      return out('ACTIVE', 'JD_SIGNED_AND_CONTRACT_STARTED');
    }
    if (!jdDone && !isOnOrAfterStart) return out('ACCEPTED', 'AWAITING_JD_AND_CONTRACT_START');
    if (!jdDone) return out('ACCEPTED', 'AWAITING_JD_COMPLETION');
    return out('ACCEPTED', 'BEFORE_CONTRACT_START');
  }

  if (curStatus === 'ACTIVE') {
    if (evalCompleted) return out('COMPLETED', 'EVAL_COMPLETED');
    if (isPastQuarterEnd) return out('COMPLETED', 'PAST_QUARTER_END');
    return out('ACTIVE', 'STILL_ACTIVE');
  }

  return out(curStatus, 'NON_TRANSITIONAL_STATUS');
}

/**
 * Pure helper (Wave P14): safely parse Settings.MANUAL_STATUS_OVERRIDES_JSON
 * into a map of `{ [Assignment_ID]: { status, at, by } }`.
 */
function parseManualStatusOverrides_(settings) {
  const raw = settings && settings.MANUAL_STATUS_OVERRIDES_JSON;
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
  } catch (e) {
    return {};
  }
}

function readManualStatusOverridesForLifecycle_() {
  try {
    if (typeof getSettings_ === 'function') {
      const s = getSettings_();
      if (s && s.MANUAL_STATUS_OVERRIDES_JSON) {
        return parseManualStatusOverrides_(s);
      }
    }
  } catch (e) {}
  // Fallback for live Apps Script where Config.gs getSettings_() filters by keys in CONFIG
  try {
    if (typeof readTabObjects_ === 'function' && typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.SETTINGS) {
      const rows = readTabObjects_(CONFIG.TABS.SETTINGS) || [];
      const found = rows.find(function (r) {
        return String(r.Setting_Key || '').trim() === 'MANUAL_STATUS_OVERRIDES_JSON';
      });
      if (found && found.Value) {
        return parseManualStatusOverrides_({ MANUAL_STATUS_OVERRIDES_JSON: found.Value });
      }
    }
  } catch (e) {}
  return {};
}

const LIFECYCLE_SYNC_GATE_CACHE_PREFIX_ = 'UW_LIFECYCLE_SYNC_DAY_V1_';
const LIFECYCLE_SYNC_GATE_PROP_KEY_ = 'UW_LIFECYCLE_SYNC_DAYS_JSON';
const LIFECYCLE_SYNC_GATE_TTL_SEC_ = 21600;

function clearAssignmentLifecycleSyncGate_(cycleId) {
  const scope = cycleId ? String(cycleId).trim() : '';
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      cache = CacheService.getScriptCache();
    }
  } catch (_) { cache = null; }
  let props = null;
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      props = PropertiesService.getScriptProperties();
    }
  } catch (_) { props = null; }

  let map = {};
  if (props) {
    try {
      const raw = props.getProperty(LIFECYCLE_SYNC_GATE_PROP_KEY_);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) map = parsed;
      }
    } catch (_) { map = {}; }
  }

  const keysToClear = scope ? [scope, 'ALL'] : Object.keys(map).concat(['ALL']);
  if (cache) {
    keysToClear.forEach(function (k) {
      const ck = LIFECYCLE_SYNC_GATE_CACHE_PREFIX_ + k;
      try {
        if (typeof cache.remove === 'function') cache.remove(ck);
        else if (typeof cache.put === 'function') cache.put(ck, '', 1);
      } catch (_) {}
    });
  }
  if (props) {
    try {
      if (!scope) {
        if (typeof props.deleteProperty === 'function') props.deleteProperty(LIFECYCLE_SYNC_GATE_PROP_KEY_);
        else props.setProperty(LIFECYCLE_SYNC_GATE_PROP_KEY_, '{}');
      } else {
        delete map[scope];
        delete map.ALL;
        props.setProperty(LIFECYCLE_SYNC_GATE_PROP_KEY_, JSON.stringify(map));
      }
    } catch (_) {}
  }
}

function hasLifecycleSyncedToday_(scopeKey, todayIso) {
  if (!todayIso) return false;
  const scope = String(scopeKey || 'ALL');
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      cache = CacheService.getScriptCache();
    }
  } catch (_) { cache = null; }
  if (cache) {
    try {
      if (cache.get(LIFECYCLE_SYNC_GATE_CACHE_PREFIX_ + scope) === todayIso) return true;
      if (scope !== 'ALL' && cache.get(LIFECYCLE_SYNC_GATE_CACHE_PREFIX_ + 'ALL') === todayIso) return true;
    } catch (_) {}
  }
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      const props = PropertiesService.getScriptProperties();
      const raw = props.getProperty(LIFECYCLE_SYNC_GATE_PROP_KEY_);
      if (raw) {
        const map = JSON.parse(raw);
        if (map && (map[scope] === todayIso || (scope !== 'ALL' && map.ALL === todayIso))) {
          if (cache) {
            try { cache.put(LIFECYCLE_SYNC_GATE_CACHE_PREFIX_ + scope, todayIso, LIFECYCLE_SYNC_GATE_TTL_SEC_); } catch (_) {}
          }
          return true;
        }
      }
    }
  } catch (_) {}
  return false;
}

function markLifecycleSyncedToday_(scopeKey, todayIso) {
  if (!todayIso) return;
  const scope = String(scopeKey || 'ALL');
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      if (cache && typeof cache.put === 'function') {
        cache.put(LIFECYCLE_SYNC_GATE_CACHE_PREFIX_ + scope, todayIso, LIFECYCLE_SYNC_GATE_TTL_SEC_);
      }
    }
  } catch (_) {}
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      const props = PropertiesService.getScriptProperties();
      let map = {};
      try {
        const raw = props.getProperty(LIFECYCLE_SYNC_GATE_PROP_KEY_);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) map = parsed;
        }
      } catch (_) { map = {}; }
      // Prune stale days to keep the property tiny
      Object.keys(map).forEach(function (k) {
        if (map[k] !== todayIso) delete map[k];
      });
      map[scope] = todayIso;
      props.setProperty(LIFECYCLE_SYNC_GATE_PROP_KEY_, JSON.stringify(map));
    }
  } catch (_) {}
}

/**
 * Wave G6 + P14 + AX1: Applies automatic lifecycle status transitions (ACCEPTED -> ACTIVE,
 * ACTIVE -> COMPLETED) to persisted Assignments rows for a cycle (or all cycles
 * when cycleId is omitted), while respecting explicit GPC manual status overrides
 * recorded in Settings.MANUAL_STATUS_OVERRIDES_JSON. Gated to at most once per Pacific
 * calendar day per cycle (bypassed automatically whenever a write path calls
 * clearAssignmentLifecycleSyncGate_). Safe for unattended triggers and dashboard loads.
 */
function syncAssignmentLifecycleStatuses_(cycleId, todayDate) {
  const todayIso = normalizeLifecycleDayIso_(todayDate || new Date());
  const nowIso = new Date().toISOString();
  const filterCycle = cycleId ? String(cycleId).trim() : '';
  const scopeKey = filterCycle || 'ALL';

  if (hasLifecycleSyncedToday_(scopeKey, todayIso)) {
    return { checked: 0, updated: 0, activated: 0, completed: 0, todayIso: todayIso, transitions: [], skippedByDailyGate: true };
  }

  let cyclesById = {};
  let activeCycle = null;
  try { cyclesById = cycleRowMap_(); } catch (e) {}
  try { activeCycle = getActiveCycleRow_(); } catch (e) {}
  const overrides = readManualStatusOverridesForLifecycle_();

  const headers = (typeof SHEET_SCHEMAS_ !== 'undefined' && SHEET_SCHEMAS_.Assignments)
    ? SHEET_SCHEMAS_.Assignments
    : [];
  const statusCol = headers.indexOf('Assignment_Status') + 1;
  const updatedAtCol = headers.indexOf('Updated_At') + 1;
  const updatedByCol = headers.indexOf('Updated_By') + 1;
  if (statusCol <= 0) {
    return { checked: 0, updated: 0, activated: 0, completed: 0, todayIso: todayIso, transitions: [] };
  }

  const allAssignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const targetRows = filterCycle
    ? allAssignments.filter(function (a) { return String(a.Cycle_ID || '').trim() === filterCycle; })
    : allAssignments;

  let asgTab = null;
  const transitions = [];
  let activated = 0;
  let completed = 0;

  targetRows.forEach(function (asg) {
    if (!asg || !asg._rowNumber) return;
    const asgId = String(asg.Assignment_ID || '').trim();
    const pin = asgId ? overrides[asgId] : null;
    if (pin && String(pin.status || '').trim().toUpperCase() === String(asg.Assignment_Status || '').trim().toUpperCase()) {
      return;
    }
    const cycleRow = cyclesById[String(asg.Cycle_ID || '').trim()] || activeCycle;
    const tr = evaluateAssignmentLifecycleTransition_(asg, cycleRow, todayIso);
    if (!tr.changed) return;

    if (!asgTab) asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    asgTab.getRange(asg._rowNumber, statusCol).setValue(tr.toStatus);
    if (updatedAtCol > 0) asgTab.getRange(asg._rowNumber, updatedAtCol).setValue(nowIso);
    if (updatedByCol > 0) asgTab.getRange(asg._rowNumber, updatedByCol).setValue('system:lifecycle');

    if (tr.toStatus === 'ACTIVE') activated++;
    if (tr.toStatus === 'COMPLETED') completed++;
    transitions.push({
      assignmentId: String(asg.Assignment_ID || ''),
      fromStatus: tr.fromStatus,
      toStatus: tr.toStatus,
      reason: tr.reason
    });
  });

  if (transitions.length) {
    try {
      if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    } catch (e) {}
    try {
      if (typeof logAudit_ === 'function') {
        logAudit_('AUTO_SYNC_ASSIGNMENT_LIFECYCLE', 'Assignment', filterCycle || 'ALL', '', transitions.length + ' updated', {
          activated: activated,
          completed: completed,
          todayIso: todayIso,
          transitions: transitions
        });
      }
    } catch (e) {}
  }

  markLifecycleSyncedToday_(scopeKey, todayIso);

  return {
    checked: targetRows.length,
    updated: transitions.length,
    activated: activated,
    completed: completed,
    todayIso: todayIso,
    transitions: transitions
  };
}

function contractStartForAssignment_(asg, cycleRow) {
  const direct = parseFlexibleDate_(asg && asg.Contract_Start_Date);
  if (direct) return direct;
  if (!cycleRow) return null;
  const qp = quarterPrefixFromTerm_(asg && asg.Quarter);
  if (qp === 'AU') return parseFlexibleDate_(cycleRow.Contract_Start_AU);
  if (qp === 'WI') return parseFlexibleDate_(cycleRow.Contract_Start_WI);
  if (qp === 'SP') return parseFlexibleDate_(cycleRow.Contract_Start_SP);
  return null;
}

function evalLaunchCutoffForQuarter_(quarterStr, cycleRow) {
  if (!cycleRow) return null;
  const qp = quarterPrefixFromTerm_(quarterStr);
  if (qp === 'AU') return parseFlexibleDate_(cycleRow.Eval_Launch_AU);
  if (qp === 'WI') return parseFlexibleDate_(cycleRow.Eval_Launch_WI);
  if (qp === 'SP') return parseFlexibleDate_(cycleRow.Eval_Launch_SP);
  return null;
}

function buildEvalLookupKey_(term, courseCode, taEmail) {
  const normTerm = typeof normalizeTermForEval_ === 'function'
    ? normalizeTermForEval_(term)
    : String(term || '').trim();
  const normCourse = typeof normCodeKey_ === 'function'
    ? normCodeKey_(courseCode)
    : String(courseCode || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const normEmail = String(taEmail || '').trim().toLowerCase();
  return [normTerm, normCourse, normEmail].join('|');
}

/**
 * Checks Email_Log for a SENT TS-REMINDER for this Assignment_ID within the
 * last `dedupDays` days (default 6) to prevent duplicate weekly reminders.
 */
function wasReminderRecentlySent_(assignmentId, emailLogRows, nowDate, dedupDays) {
  const targetId = String(assignmentId || '').trim();
  if (!targetId) return false;
  const nowMs = (nowDate instanceof Date ? nowDate : new Date()).getTime();
  const windowMs = (Number(dedupDays) > 0 ? Number(dedupDays) : TIMESHEET_REMINDER_DEDUP_DAYS_) * 24 * 60 * 60 * 1000;

  return (emailLogRows || []).some(function (row) {
    if (!row) return false;
    if (String(row.Template_Code || '').trim().toUpperCase() !== TIMESHEET_REMINDER_TEMPLATE_CODE_) return false;
    if (String(row.Entity_ID || '').trim() !== targetId) return false;
    if (String(row.Status || '').trim().toUpperCase() !== 'SENT') return false;
    const ts = new Date(row.Timestamp);
    if (isNaN(ts.getTime())) return false;
    const diff = nowMs - ts.getTime();
    return diff >= 0 && diff < windowMs;
  });
}

/**
 * Pure 5-check eligibility evaluator for weekly TA timesheet reminders.
 *
 * Checks:
 *   0. Global toggle: settings.TIMESHEET_REMINDER_ENABLED !== 'FALSE'
 *   1. Confirmed active TA: Assignment_Status in ['ACCEPTED', 'ACTIVE'] with TA_Email + Timesheet_URL
 *   2. Inside contract start window: today >= Contract_Start_Date (or Cycles.Contract_Start_*)
 *   3. Primary shutoff: live TA_Evaluations status is absent or 'NOT_STARTED' (and timesheet not yet uploaded)
 *      plus fail-safe local Assignments.Eval_Status / Eval_Timesheet_Uploaded check
 *   4. Fallback shutoff: today <= quarter end (QUARTER_END_DATES_) and < optional Eval_Launch_* date
 *   5. Duplicate guard: no SENT TS-REMINDER in Email_Log within the last 6 days
 */
function evaluateTimesheetReminderEligibility_(asg, ctx) {
  const opts = ctx || {};
  const settings = opts.settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const now = opts.now instanceof Date ? opts.now : new Date();
  const nowDay = dateKeyLocal_(now);
  const cycleRow = opts.cycleRow || null;
  const evalByKey = opts.evalByKey || {};
  const emailLogRows = opts.emailLogRows || [];
  const dedupDays = opts.dedupDays || TIMESHEET_REMINDER_DEDUP_DAYS_;

  const startDate = contractStartForAssignment_(asg, cycleRow);
  const startDay = startDate ? dateKeyLocal_(startDate) : '';
  const quarterEnd = resolveQuarterEndDate_(asg && asg.Quarter);
  const quarterEndDay = quarterEnd ? dateKeyLocal_(quarterEnd) : '';
  const evalLaunchDate = evalLaunchCutoffForQuarter_(asg && asg.Quarter, cycleRow);
  const evalLaunchDay = evalLaunchDate ? dateKeyLocal_(evalLaunchDate) : '';

  const key = buildEvalLookupKey_(asg && asg.Quarter, asg && asg.Course_Code, asg && asg.TA_Email);
  const liveEval = evalByKey[key] || null;
  const liveEvalStatus = liveEval ? String(liveEval.Status || '').trim().toUpperCase() : '';
  const localEvalStatus = String((asg && asg.Eval_Status) || '').trim().toUpperCase();

  function result(eligible, reason) {
    return {
      eligible: eligible,
      reason: reason,
      assignmentId: String((asg && asg.Assignment_ID) || ''),
      courseCode: String((asg && asg.Course_Code) || ''),
      quarter: String((asg && asg.Quarter) || ''),
      taEmail: String((asg && asg.TA_Email) || '').trim().toLowerCase(),
      taName: String((asg && asg.TA_Name) || '').trim(),
      evalStatus: liveEvalStatus || localEvalStatus || 'NOT_PUSHED',
      contractStartDate: startDay,
      quarterEndDate: quarterEndDay,
      evalLaunchDate: evalLaunchDay
    };
  }

  // 0. Global toggle
  const enabledVal = settings.TIMESHEET_REMINDER_ENABLED !== undefined
    ? String(settings.TIMESHEET_REMINDER_ENABLED).trim().toUpperCase()
    : 'TRUE';
  if (enabledVal === 'FALSE' || enabledVal === 'NO' || enabledVal === '0' || enabledVal === 'OFF') {
    return result(false, 'REMINDERS_DISABLED');
  }

  // 1. Confirmed active TA with email and personal timesheet link
  const status = String((asg && asg.Assignment_Status) || '').trim().toUpperCase();
  if (status !== 'ACCEPTED' && status !== 'ACTIVE') {
    return result(false, 'STATUS_NOT_ACTIVE:' + (status || 'EMPTY'));
  }
  if (!String((asg && asg.TA_Email) || '').trim()) {
    return result(false, 'MISSING_TA_EMAIL');
  }
  if (!String((asg && asg.Timesheet_URL) || '').trim()) {
    return result(false, 'MISSING_TIMESHEET_URL');
  }

  // 2. Inside active contract start window
  if (startDay && nowDay < startDay) {
    return result(false, 'BEFORE_CONTRACT_START');
  }

  // 3. Primary shutoff: live TA_Evaluations row moved past NOT_STARTED or uploaded timesheet
  if (liveEval) {
    if (liveEvalStatus && liveEvalStatus !== 'NOT_STARTED') {
      return result(false, 'EVAL_STARTED:' + liveEvalStatus);
    }
    if (liveEval._timesheetUploaded) {
      return result(false, 'EVAL_TIMESHEET_UPLOADED');
    }
  }
  // Fail-safe local Eval_Status / Eval_Timesheet_Uploaded guard
  if (localEvalStatus && localEvalStatus !== 'NOT_STARTED') {
    return result(false, 'LOCAL_EVAL_STARTED:' + localEvalStatus);
  }
  if (String((asg && asg.Eval_Timesheet_Uploaded) || '').trim().toUpperCase() === 'YES') {
    return result(false, 'LOCAL_TIMESHEET_UPLOADED');
  }

  // 4. Fallback shutoff: configured Eval_Launch_* cutoff or UW quarter end date
  if (evalLaunchDay && nowDay >= evalLaunchDay) {
    return result(false, 'PAST_EVAL_LAUNCH_DATE');
  }
  if (quarterEndDay && nowDay > quarterEndDay) {
    return result(false, 'PAST_QUARTER_END');
  }

  // 5. Duplicate-send prevention via Email_Log (6-day rolling window)
  if (wasReminderRecentlySent_(asg.Assignment_ID, emailLogRows, now, dedupDays)) {
    return result(false, 'ALREADY_SENT_RECENTLY');
  }

  return result(true, 'ELIGIBLE');
}

/**
 * Wave AV Part 4 (item 22): derive the current quarter week number (1..11)
 * from already-loaded assignment/cycle contract start date (0 extra reads).
 */
function computeTimesheetQuarterWeek_(asg, cycleRow, nowDate) {
  const ref = nowDate instanceof Date && !isNaN(nowDate.getTime()) ? nowDate : new Date();
  let startDate = null;
  if (typeof contractStartForAssignment_ === 'function') {
    startDate = contractStartForAssignment_(asg || {}, cycleRow || null);
  }
  if (!startDate && typeof normalizeCalendarQuarterKey_ === 'function' && typeof UW_QUARTER_CALENDAR_ !== 'undefined') {
    const qKey = normalizeCalendarQuarterKey_(asg && asg.Quarter);
    const cal = qKey && UW_QUARTER_CALENDAR_[qKey];
    if (cal && cal[0]) {
      const m = String(cal[0]).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) startDate = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
  }
  if (!startDate || isNaN(startDate.getTime())) return null;
  const startMidnight = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const refMidnight = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const diffDays = Math.floor((refMidnight.getTime() - startMidnight.getTime()) / 86400000);
  if (diffDays < 0) return 1;
  const wk = Math.floor(diffDays / 7) + 1;
  return wk <= 12 ? wk : null;
}

function timesheetWeekOpeningText_(weekNum) {
  const wk = Number(weekNum || 0);
  if (wk >= 1 && wk <= 2) {
    return 'As the quarter gets underway (Week ' + wk + '), here is a quick reminder to take two minutes to log your hours for ';
  }
  if (wk === 5) {
    return 'You are halfway through the quarter (Week 5) — here is a quick reminder to take two minutes to log your hours for ';
  }
  if (wk >= 9 && wk <= 10) {
    return 'You are in the home stretch of the quarter (Week ' + wk + ') — here is a quick reminder to take two minutes to log your hours for ';
  }
  return 'Here is a friendly weekly reminder to take two minutes to log your hours for ';
}

/**
 * Composes a warm, plain-prose weekly timesheet reminder email for an active TA
 * (To TA only, no instructor CC; inline warm-ochre link, zero tables, zero buttons).
 */
function composeTimesheetReminderEmail_(asg, settings, opts) {
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const o = opts || {};
  const taFirst = typeof taExtractFirstName_ === 'function'
    ? taExtractFirstName_(asg.TA_Name, asg.Preferred_First || asg.preferredFirst)
    : (typeof firstNameOf_ === 'function' ? firstNameOf_(asg.TA_Name, asg.Preferred_First || asg.preferredFirst) : '');
  const tsGreeting = typeof taFormatGreeting_ === 'function'
    ? taFormatGreeting_(asg.TA_Name, asg.Preferred_First || asg.preferredFirst, { salutation: 'Hi' })
    : (taFirst ? ('Hi ' + taFirst + ',') : 'Hello,');
  const profName = (asg.Instructor_Name && typeof formatProfessorName_ === 'function')
    ? formatProfessorName_(asg.Instructor_Name, 'your instructor')
    : 'your instructor';
  const qShort = String(asg.Quarter || '').trim();
  const qFull = typeof quarterDisplayName_ === 'function' ? quarterDisplayName_(qShort) : qShort;
  const courseCode = String(asg.Course_Code || '').trim();
  const timesheetUrl = String(asg.Timesheet_URL || '').trim();
  const prefix = s.EMAIL_PREFIX_ALLOC || '[TA Allocation]';
  const weekNum = o.weekNum !== undefined
    ? o.weekNum
    : (o.now || o.cycleRow ? computeTimesheetQuarterWeek_(asg, o.cycleRow || null, o.now || null) : null);

  const subject = prefix + ' Weekly timesheet check-in - ' + courseCode + ' (' + (qFull || qShort) + ')';
  const rendered = renderTaAllocEmail_({
    settings: s,
    greeting: tsGreeting,
    before: [
      epara_(
        et_(timesheetWeekOpeningText_(weekNum)),
        eb_(courseCode + ' (' + qFull + ')'),
        et_(' in your '),
        timesheetUrl ? el_('private weekly TA timesheet', timesheetUrl) : et_('private weekly TA timesheet'),
        et_('. This quick 2-minute habit is for your protection within your Academic Student Employee (ASE) appointment under the UAW Local 4121 contract (20 hours/week average; 220 hours/quarter cap) — keeping it current helps you and ' + profName + ' spot and rebalance heavy weeks early, never to micromanage you, and makes end-of-quarter upload effortless.')
      )
    ],
    after: [
      epara_(
        et_('Please bring your updated timesheet to your weekly check-in with ' + profName + '. If your hours are ever trending above your appointment limit or you would like a private, supportive conversation about your TA workload, simply reply to this email anytime.')
      ),
      epara_(
        et_('These weekly reminders stop automatically as soon as end-of-quarter TA evaluations begin for your course.')
      )
    ],
    signInNote: 'Sign in to Google with your @uw.edu account (' + String(asg.TA_Email || '').trim() + ') to edit your private timesheet.',
    referenceId: asg.Assignment_ID || (courseCode + '-' + qShort)
  });

  return {
    templateCode: TIMESHEET_REMINDER_TEMPLATE_CODE_,
    to: String(asg.TA_Email || '').trim(),
    cc: '',
    subject: subject,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

function buildLiveEvalMap_() {
  const evalRows = readExternalTaEvaluations_();
  const evalByKey = {};
  evalRows.forEach(function (ev) {
    const k = buildEvalLookupKey_(ev.Term, ev.Course_Code, ev.TA_Email);
    evalByKey[k] = ev;
  });
  return { evalRows: evalRows, evalByKey: evalByKey };
}

function cycleRowMap_() {
  const map = {};
  readTabObjects_(CONFIG.TABS.CYCLES).forEach(function (c) {
    if (c.Cycle_ID) map[String(c.Cycle_ID).trim()] = c;
  });
  return map;
}

/**
 * Admin-only dry run returning who would receive a weekly timesheet reminder
 * today and the exact skip reason for every other assignment row.
 */
function previewWeeklyTimesheetReminders() {
  assertAdmin_();
  const settings = getSettings_();
  const now = new Date();
  const cyclesById = cycleRowMap_();
  const activeCycle = getActiveCycleRow_();
  const live = buildLiveEvalMap_();
  const emailLogRows = readTabObjects_(CONFIG.TABS.EMAIL_LOG);
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);

  const items = assignments.map(function (asg) {
    const cycleRow = cyclesById[String(asg.Cycle_ID || '').trim()] || activeCycle;
    return evaluateTimesheetReminderEligibility_(asg, {
      now: now,
      settings: settings,
      cycleRow: cycleRow,
      evalByKey: live.evalByKey,
      emailLogRows: emailLogRows,
      dedupDays: TIMESHEET_REMINDER_DEDUP_DAYS_
    });
  });

  const eligible = items.filter(function (x) { return x.eligible; });
  return {
    enabled: String(settings.TIMESHEET_REMINDER_ENABLED || 'TRUE').toUpperCase() !== 'FALSE',
    day: settings.TIMESHEET_REMINDER_DAY || 'FRIDAY',
    hour: Number(settings.TIMESHEET_REMINDER_HOUR || 9),
    trigger: getWeeklyTimesheetTriggerStatus_(),
    checkedCount: items.length,
    eligibleCount: eligible.length,
    skippedCount: items.length - eligible.length,
    items: items
  };
}

function isVerifiedTimesheetTriggerCall_(e) {
  const uid = e && e.triggerUid ? String(e.triggerUid).trim() : '';
  if (!uid) return false;
  let activeEmail = '';
  let effectiveEmail = '';
  try {
    activeEmail = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  } catch (err) {
    activeEmail = '';
  }
  try {
    effectiveEmail = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  } catch (err) {
    effectiveEmail = '';
  }
  // If an interactive non-admin user calls this with a spoofed triggerUid, reject immediately
  if (activeEmail && activeEmail !== effectiveEmail && !isAdminEmail_(activeEmail)) {
    return false;
  }
  try {
    const triggers = ScriptApp.getProjectTriggers();
    return triggers.some(function (t) {
      return String(t.getUniqueId() || '').trim() === uid &&
        t.getHandlerFunction() === TIMESHEET_REMINDER_HANDLER_;
    });
  } catch (err) {
    return false;
  }
}

/**
 * Weekly time-driven trigger handler (also callable manually by GPC/Admin).
 * Verifies genuine installed triggerUid + empty/admin/owner Session before bypassing assertAdmin_().
 */
function sendWeeklyTimesheetReminders(e) {
  const isTrigger = isVerifiedTimesheetTriggerCall_(e);
  if (!isTrigger) {
    assertAdmin_();
  }
  // Weekly timesheet reminders are retired: delete any leftover trigger and send zero emails.
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === TIMESHEET_REMINDER_HANDLER_) ScriptApp.deleteTrigger(t);
    });
  } catch (_) {}
  return { enabled: false, retired: true, sent: 0, skipped: 0, errors: 0, message: 'Weekly timesheet reminders are retired.' };
}

function _retiredSendWeeklyTimesheetReminders_unused_(e) {
  const isTrigger = isVerifiedTimesheetTriggerCall_(e);
  if (!isTrigger) {
    assertAdmin_();
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { skippedLock: true, sent: 0, skipped: 0, errors: 0 };
  }

  try {
    const settings = getSettings_();
    if (String(settings.TIMESHEET_REMINDER_ENABLED || 'TRUE').trim().toUpperCase() === 'FALSE') {
      return { enabled: false, sent: 0, skipped: 0, errors: 0, message: 'Weekly timesheet reminders are currently paused.' };
    }

    const now = new Date();
    const cyclesById = cycleRowMap_();
    const activeCycle = getActiveCycleRow_();
    const live = buildLiveEvalMap_();

    // Keep local Assignments.Eval_Status fresh using preloaded external eval rows
    try {
      if (typeof syncTaEvaluationsBack_ === 'function') {
        syncTaEvaluationsBack_(live.evalRows);
      }
    } catch (syncErr) {}

    // Wave G6 + AX1: Automatically promote ACCEPTED -> ACTIVE and ACTIVE -> COMPLETED (trigger always bypasses daily gate)
    try {
      clearAssignmentLifecycleSyncGate_();
      syncAssignmentLifecycleStatuses_(null, now);
    } catch (lifeErr) {}

    const emailLogRows = readTabObjects_(CONFIG.TABS.EMAIL_LOG);
    const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);

    let sent = 0;
    let skipped = 0;
    let errors = 0;
    const skipCounts = {};
    let quotaRemaining = 999;
    try { quotaRemaining = MailApp.getRemainingDailyQuota(); } catch (qErr) {}

    assignments.forEach(function (asg) {
      const cycleRow = cyclesById[String(asg.Cycle_ID || '').trim()] || activeCycle;
      const check = evaluateTimesheetReminderEligibility_(asg, {
        now: now,
        settings: settings,
        cycleRow: cycleRow,
        evalByKey: live.evalByKey,
        emailLogRows: emailLogRows,
        dedupDays: TIMESHEET_REMINDER_DEDUP_DAYS_
      });
      if (!check.eligible) {
        skipped++;
        skipCounts[check.reason] = (skipCounts[check.reason] || 0) + 1;
        return;
      }
      if (quotaRemaining <= 5) {
        skipped++;
        skipCounts.LOW_MAIL_QUOTA = (skipCounts.LOW_MAIL_QUOTA || 0) + 1;
        return;
      }

      const msg = composeTimesheetReminderEmail_(asg, settings, { now: now, cycleRow: activeCycle });
      const sentAt = new Date().toISOString();
      try {
        sendFormattedTaEmail_({
          to: msg.to,
          subject: msg.subject,
          body: msg.body,
          htmlBody: msg.htmlBody,
          senderName: msg.senderName,
          replyTo: msg.replyTo,
          cycleId: asg.Cycle_ID || (activeCycle && activeCycle.Cycle_ID) || settings.ACTIVE_CYCLE_ID
        });
        appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
          Timestamp: sentAt,
          Template_Code: msg.templateCode,
          To_Email: msg.to,
          CC_Email: '',
          Subject: msg.subject,
          Cycle_ID: asg.Cycle_ID || activeCycle.Cycle_ID,
          Entity_ID: asg.Assignment_ID,
          Status: 'SENT',
          Error_Message: ''
        });
        emailLogRows.push({
          Timestamp: sentAt,
          Template_Code: msg.templateCode,
          Entity_ID: asg.Assignment_ID,
          Status: 'SENT'
        });
        sent++;
        quotaRemaining--;
      } catch (sendErr) {
        errors++;
        appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
          Timestamp: sentAt,
          Template_Code: msg.templateCode,
          To_Email: msg.to,
          CC_Email: '',
          Subject: msg.subject,
          Cycle_ID: asg.Cycle_ID || activeCycle.Cycle_ID,
          Entity_ID: asg.Assignment_ID,
          Status: 'ERROR',
          Error_Message: sendErr && sendErr.message ? sendErr.message : String(sendErr)
        });
      }
    });

    logAudit_('WEEKLY_TIMESHEET_REMINDERS_RUN', 'Trigger', isTrigger ? String(e.triggerUid) : 'manual', '', sent + ' sent', {
      sent: sent,
      skipped: skipped,
      errors: errors,
      skipCounts: skipCounts
    });

    return {
      enabled: true,
      sent: sent,
      skipped: skipped,
      errors: errors,
      skipCounts: skipCounts,
      quotaRemaining: quotaRemaining
    };
  } finally {
    lock.releaseLock();
  }
}

function getWeeklyTimesheetTriggerStatus_() {
  try {
    const found = ScriptApp.getProjectTriggers().filter(function (t) {
      return t.getHandlerFunction() === TIMESHEET_REMINDER_HANDLER_;
    });
    return {
      installed: found.length > 0,
      count: found.length,
      handler: TIMESHEET_REMINDER_HANDLER_,
      triggerId: found.length ? found[0].getUniqueId() : ''
    };
  } catch (e) {
    return { installed: false, count: 0, handler: TIMESHEET_REMINDER_HANDLER_, triggerId: '', error: e.message };
  }
}

/**
 * Installs (or refreshes idempotently) the weekly Apps Script time-driven
 * trigger for sendWeeklyTimesheetReminders in America/Los_Angeles.
 */
function installWeeklyTimesheetReminderTrigger(dayName, hour) {
  const actor = assertAdmin_();
  const settings = getSettings_();
  const dayKey = String(dayName || settings.TIMESHEET_REMINDER_DAY || 'FRIDAY').trim().toUpperCase();
  const hr = Math.max(0, Math.min(23, Number(hour !== undefined && hour !== '' ? hour : (settings.TIMESHEET_REMINDER_HOUR || 9))));

  const weekDayMap = {
    MONDAY: ScriptApp.WeekDay.MONDAY,
    TUESDAY: ScriptApp.WeekDay.TUESDAY,
    WEDNESDAY: ScriptApp.WeekDay.WEDNESDAY,
    THURSDAY: ScriptApp.WeekDay.THURSDAY,
    FRIDAY: ScriptApp.WeekDay.FRIDAY,
    SATURDAY: ScriptApp.WeekDay.SATURDAY,
    SUNDAY: ScriptApp.WeekDay.SUNDAY
  };
  const weekDay = weekDayMap[dayKey] || ScriptApp.WeekDay.FRIDAY;

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === TIMESHEET_REMINDER_HANDLER_) {
      ScriptApp.deleteTrigger(t);
    }
  });

  const created = ScriptApp.newTrigger(TIMESHEET_REMINDER_HANDLER_)
    .timeBased()
    .onWeekDay(weekDay)
    .atHour(hr)
    .inTimezone('America/Los_Angeles')
    .create();

  logAudit_('INSTALL_TIMESHEET_TRIGGER', 'Trigger', created.getUniqueId(), '', dayKey + ' @ ' + hr + ':00', { actor: actor });
  return {
    success: true,
    triggerId: created.getUniqueId(),
    day: dayKey,
    hour: hr,
    timeZone: 'America/Los_Angeles'
  };
}

function removeWeeklyTimesheetReminderTrigger() {
  const actor = assertAdmin_();
  let removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === TIMESHEET_REMINDER_HANDLER_) {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  logAudit_('REMOVE_TIMESHEET_TRIGGER', 'Trigger', TIMESHEET_REMINDER_HANDLER_, String(removed), '0', { actor: actor });
  return { success: true, removed: removed };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TIMESHEET_REMINDER_TEMPLATE_CODE_,
    TIMESHEET_REMINDER_DEDUP_DAYS_,
    parseFlexibleDate_,
    dateKeyLocal_,
    quarterPrefixFromTerm_,
    resolveQuarterEndDate_,
    contractStartForAssignment_,
    evalLaunchCutoffForQuarter_,
    buildEvalLookupKey_,
    wasReminderRecentlySent_,
    evaluateTimesheetReminderEligibility_,
    composeTimesheetReminderEmail_,
    parseManualStatusOverrides_,
    evaluateAssignmentLifecycleTransition_,
    clearAssignmentLifecycleSyncGate_,
    syncAssignmentLifecycleStatuses_,
    isVerifiedTimesheetTriggerCall_,
    sendWeeklyTimesheetReminders
  };
}
