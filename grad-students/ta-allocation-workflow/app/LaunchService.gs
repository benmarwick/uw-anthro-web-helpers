/**
 * Launch & End-to-End Status Dashboard Service (?view=launch)
 *
 * Implements:
 *   - Q4: Editable GPC Name & Email (Settings), editable Cycle launch/due/contract dates
 *         (Cycles, mirroring grad-progress-review-workflow CF_Schedule), weekly timesheet
 *         reminder settings (Q3), minimalist inline SVG workflow status
 *         metrics, one-click portal drilldowns, and pinned master resource links.
 *   - Q5: Step 1 Annual Student Roster freshness check (Graduate Review Students tab) +
 *         Quick-Add and CSV/TSV bulk import for newly admitted cohorts (Incoming_Students).
 *   - Q1 / Q6 Launch hooks: MyGrad transcript pre-fill bridge config & importer +
 *         funding ledger summary for the Launch page.
 */

const VALID_REMINDER_DAYS_ = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/** The calendar day in Seattle time as yyyy-mm-dd, or '' for no date. Takes a yyyy-mm-dd text, a Date or a time in ms. */
function launchDateIso_(dateValue) {
  if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateValue.trim())) {
    return dateValue.trim().slice(0, 10);
  }
  const when = (dateValue instanceof Date) ? dateValue : new Date(dateValue);
  if (isNaN(when.getTime())) return '';
  let iso = '';
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    try {
      iso = Utilities.formatDate(when, 'America/Los_Angeles', 'yyyy-MM-dd');
    } catch (e) {}
  }
  if (!iso) iso = when.toISOString().slice(0, 10);
  return iso;
}

/** A date in words in Seattle time, for example "5 December 2026". Takes a yyyy-mm-dd text, a Date or a time in ms. */
function launchDateWords_(dateValue) {
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const iso = launchDateIso_(dateValue);
  if (!iso) return '';
  return Number(iso.slice(8, 10)) + ' ' + months[Number(iso.slice(5, 7)) - 1] + ' ' + iso.slice(0, 4);
}

/** How far a yyyy-mm-dd date is from today, in words: "today", "tomorrow", "in 10 days", "yesterday" or "3 days ago". */
function launchDaysAwayWords_(todayIso, dateIso) {
  const days = Math.round((calIsoToUtcMs_(dateIso) - calIsoToUtcMs_(todayIso)) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (days > 1) return 'in ' + days + ' days';
  return (-days) + ' days ago';
}

/**
 * Formats an ISO timestamp or Date as a concise human-readable relative age
 * ('just now', 'today', '1 day ago (5 December 2026)', 'N days ago (date)', or 'never') for
 * Launch freshness labels (G1/G2). Wave AS item 2 added the date beside the age.
 */
function formatRelativeAge_(isoStr, nowMs) {
  if (!isoStr) return 'never';
  const ts = (isoStr instanceof Date) ? isoStr.getTime() : Date.parse(String(isoStr).trim());
  if (isNaN(ts)) return 'never';
  const now = (nowMs !== undefined && nowMs !== null && !isNaN(Number(nowMs))) ? Number(nowMs) : Date.now();
  const diffMs = Math.max(0, now - ts);
  const diffMin = Math.floor(diffMs / 60000);
  // Count calendar days in Seattle time, so the age always agrees with the date shown beside it.
  const dayMs = calIsoToUtcMs_(launchDateIso_(ts));
  const todayMs = calIsoToUtcMs_(launchDateIso_(now));
  const diffDays = Math.max(0, Math.round((todayMs - dayMs) / 86400000));
  if (diffMin < 5) return 'just now';
  if (diffDays < 1) return 'today';
  const dateWords = launchDateWords_(ts);
  if (diffDays === 1) return '1 day ago (' + dateWords + ')';
  return diffDays + ' days ago (' + dateWords + ')';
}

function maxIsoTimestamp_(candidates) {
  let best = '';
  let bestMs = -1;
  (candidates || []).forEach(function (val) {
    if (!val) return;
    const iso = (val instanceof Date && !isNaN(val.getTime())) ? val.toISOString() : String(val).trim();
    if (!iso) return;
    const ms = Date.parse(iso);
    if (!isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      best = iso;
    } else if (isNaN(ms) && iso > best) {
      best = iso;
    }
  });
  return best;
}

/**
 * Pure aggregator that computes raw ISO timestamps and formatted relative age labels
 * for all Launch hub data sync actions and the Refresh Status button (G1 & G2).
 */
function buildLaunchFreshness_(sources, nowMs) {
  const src = sources || {};
  const now = (nowMs !== undefined && nowMs !== null && !isNaN(Number(nowMs))) ? Number(nowMs) : Date.now();
  const auditLog = Array.isArray(src.auditLog) ? src.auditLog : [];
  const emailLog = Array.isArray(src.emailLog) ? src.emailLog : [];
  const transcriptPrefill = Array.isArray(src.transcriptPrefill) ? src.transcriptPrefill : [];
  const fundingLedger = Array.isArray(src.fundingLedger) ? src.fundingLedger : [];
  const incomingStudents = Array.isArray(src.incomingStudents) ? src.incomingStudents : [];
  const cycleSnapshots = Array.isArray(src.cycleSnapshots) ? src.cycleSnapshots : [];
  const midQuarterCheckIns = Array.isArray(src.midQuarterCheckIns) ? src.midQuarterCheckIns : [];
  const cycle = src.cycle || {};
  const roster = src.roster || {};

  function latestAuditFor(actions) {
    return maxIsoTimestamp_(auditLog.filter(function (a) {
      return actions.indexOf(String(a.Action || '').trim().toUpperCase()) !== -1;
    }).map(function (a) { return a.Timestamp; }));
  }

  const rosterUpdatedAt = maxIsoTimestamp_(
    [roster.lastUpdatedAt, latestAuditFor(['SYNC_CONTINUING_ROSTER'])]
      .concat(incomingStudents.map(function (r) { return r.Updated_At; }))
  );
  const mygradIdsSyncedAt = maxIsoTimestamp_(
    transcriptPrefill
      .filter(function (r) { return String(r.MyGrad_ID || '').trim() !== ''; })
      .map(function (r) { return r.Synced_At; })
      .concat([latestAuditFor(['IMPORT_MYGRAD_IDS'])])
  );
  const transcriptPrefillSyncedAt = maxIsoTimestamp_(
    transcriptPrefill
      .filter(function (r) {
        const cid = String(r.Criterion_ID || '').trim();
        return cid !== '__MYGRAD_ID__' && cid !== '__MYGRAD_SNAPSHOT__';
      })
      .map(function (r) { return r.Synced_At; })
      .concat([latestAuditFor(['IMPORT_TRANSCRIPT_PREFILL'])])
  );
  const legacyFundingSyncedAt = maxIsoTimestamp_(
    fundingLedger.map(function (l) { return l.Verified_At; })
      .concat([latestAuditFor(['IMPORT_LEGACY_FUNDING_LETTERS', 'VERIFY_FUNDING_LEDGER', 'CREATE_FUNDING_LEDGER'])])
  );
  const instructorsSyncedAt = latestAuditFor(['AUTO_FILL_INSTRUCTORS', 'SYNC_TIME_SCHEDULE']);
  const taEvalsSyncedAt = latestAuditFor(['SYNC_TA_EVALUATIONS', 'PUSH_TO_TA_EVALUATIONS', 'PUSH_TO_TA_EVALUATIONS_SAFE_MODE']);
  const midQuarterCheckInAt = maxIsoTimestamp_(
    midQuarterCheckIns.reduce(function (acc, ci) {
      if (ci && ci.Submitted_At) acc.push(ci.Submitted_At);
      if (ci && ci.Invited_At) acc.push(ci.Invited_At);
      if (ci && ci.GPC_Reviewed_At) acc.push(ci.GPC_Reviewed_At);
      return acc;
    }, [])
      .concat(emailLog.filter(function (e) {
        return String(e.Template_Code || '').trim().toUpperCase() === 'MQ-CHECKIN-INVITE' &&
          String(e.Status || '').trim().toUpperCase() === 'SENT';
      }).map(function (e) { return e.Timestamp; }))
      .concat([latestAuditFor(['SEND_MID_QUARTER_CHECKIN_INVITES', 'SUBMIT_MID_QUARTER_CHECKIN', 'REVIEW_MID_QUARTER_CHECKIN'])])
  );
  const targetCycleLower = String((cycle && cycle.Cycle_ID) || '').trim().toLowerCase();
  const scheduleAudits = auditLog.filter(function (a) {
    const act = String(a.Action || '').trim().toUpperCase();
    return act === 'SAVE_CYCLE_SCHEDULE' || act === 'RESET_CYCLE_SCHEDULE';
  });
  const scopedScheduleAudits = targetCycleLower
    ? scheduleAudits.filter(function (a) {
        return String(a.Entity_ID || '').trim().toLowerCase() === targetCycleLower;
      })
    : [];
  const hasAnyEntityIds = scheduleAudits.some(function (a) { return String(a.Entity_ID || '').trim() !== ''; });
  const cycleDatesSavedAt = maxIsoTimestamp_(
    (scopedScheduleAudits.length
      ? scopedScheduleAudits
      : ((!targetCycleLower || !hasAnyEntityIds) ? scheduleAudits : [])
    ).map(function (a) { return a.Timestamp; })
  );
  const remindersLastSentAt = maxIsoTimestamp_(
    emailLog.filter(function (e) {
      return String(e.Template_Code || '').trim().toUpperCase() === 'TS-REMINDER' &&
        String(e.Status || '').trim().toUpperCase() === 'SENT';
    }).map(function (e) { return e.Timestamp; })
  );
  const asePublishedAt = maxIsoTimestamp_(
    cycleSnapshots.map(function (s) { return s.Published_At; })
      .concat([cycle.Published_At, latestAuditFor(['PUBLISH_ASE_DOCUMENT', 'PUBLISH_ASE_SNAPSHOT'])])
  );
  const asePublishedAge = formatRelativeAge_(asePublishedAt, now);
  const asePublishedDate = toIsoDateOrEmpty_(asePublishedAt);
  const asePublishedLabel = asePublishedAge === 'never'
    ? 'never published'
    : ('last published ' + asePublishedAge);
  const dashboardLoadedAt = new Date(now).toISOString();

  function phrase(verb, iso) {
    const age = formatRelativeAge_(iso, now);
    if (age === 'never') return 'never ' + verb;
    return 'last ' + verb + ' ' + age;
  }

  return {
    rosterUpdatedAt: rosterUpdatedAt,
    mygradIdsSyncedAt: mygradIdsSyncedAt,
    transcriptPrefillSyncedAt: transcriptPrefillSyncedAt,
    legacyFundingSyncedAt: legacyFundingSyncedAt,
    instructorsSyncedAt: instructorsSyncedAt,
    taEvalsSyncedAt: taEvalsSyncedAt,
    midQuarterCheckInAt: midQuarterCheckInAt,
    cycleDatesSavedAt: cycleDatesSavedAt,
    remindersLastSentAt: remindersLastSentAt,
    asePublishedAt: asePublishedAt,
    dashboardLoadedAt: dashboardLoadedAt,
    rosterAge: formatRelativeAge_(rosterUpdatedAt, now),
    mygradIdsAge: formatRelativeAge_(mygradIdsSyncedAt, now),
    transcriptPrefillAge: formatRelativeAge_(transcriptPrefillSyncedAt, now),
    legacyFundingAge: formatRelativeAge_(legacyFundingSyncedAt, now),
    instructorsAge: formatRelativeAge_(instructorsSyncedAt, now),
    taEvalsSyncedAge: formatRelativeAge_(taEvalsSyncedAt, now),
    midQuarterCheckInAge: formatRelativeAge_(midQuarterCheckInAt, now),
    cycleDatesSavedAge: formatRelativeAge_(cycleDatesSavedAt, now),
    remindersAge: formatRelativeAge_(remindersLastSentAt, now),
    asePublishedAge: asePublishedAge,
    asePublishedDate: asePublishedDate,
    dashboardLoadedAge: formatRelativeAge_(dashboardLoadedAt, now),
    rosterLabel: phrase('refreshed', rosterUpdatedAt),
    mygradIdsLabel: phrase('synced', mygradIdsSyncedAt),
    transcriptPrefillLabel: phrase('synced', transcriptPrefillSyncedAt),
    legacyFundingLabel: phrase('synced', legacyFundingSyncedAt),
    instructorsLabel: phrase('synced', instructorsSyncedAt),
    taEvalsSyncedLabel: phrase('synced', taEvalsSyncedAt),
    midQuarterCheckInLabel: phrase('updated', midQuarterCheckInAt),
    cycleDatesSavedLabel: phrase('saved', cycleDatesSavedAt),
    remindersLabel: phrase('sent', remindersLastSentAt),
    asePublishedLabel: asePublishedLabel,
    dashboardLoadedLabel: phrase('refreshed', dashboardLoadedAt)
  };
}

/**
 * Generates a minimalist segmented horizontal bar SVG with direct
 * compact legend captions underneath (zero chartjunk, zero inner <title> tags).
 */
function buildMetricStackedBarSvg_(segments, opts) {
  const o = opts || {};
  const w = Number(o.width || 276);
  const barH = 10;
  const barY = 4;
  const segs = Array.isArray(segments) ? segments.filter(function (s) { return s && Number(s.value || 0) >= 0; }) : [];
  const total = Math.max(0, Number(o.total !== undefined ? o.total : segs.reduce(function (acc, s) { return acc + Number(s.value || 0); }, 0)));
  const denom = total > 0 ? total : Math.max(1, segs.reduce(function (acc, s) { return acc + Number(s.value || 0); }, 0));

  const aria = String(o.ariaLabel || segs.map(function (s) { return s.label + ': ' + Number(s.value || 0); }).join(', '))
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const legendItems = segs.filter(function (s) { return s.showZero || Number(s.value || 0) > 0; });
  const cols = legendItems.length <= 2 ? 2 : 2;
  const rows = Math.max(1, Math.ceil(legendItems.length / cols));
  const h = barY + barH + 10 + rows * 15;

  let svg = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + aria + '" style="display:block;max-width:100%;overflow:visible">';
  svg += '<rect x="0" y="' + barY + '" width="' + w + '" height="' + barH + '" rx="1.5" fill="#ECEAE4"/>';

  let cursor = 0;
  segs.forEach(function (s) {
    const val = Math.max(0, Number(s.value || 0));
    if (!val) return;
    const sw = Math.max(2, Math.round((val / denom) * w));
    const drawW = Math.min(w - cursor, sw);
    if (drawW > 0) {
      svg += '<rect x="' + cursor + '" y="' + barY + '" width="' + drawW + '" height="' + barH + '" fill="' + (s.color || '#4B2E83') + '"/>';
      cursor += drawW;
    }
  });
  if (total > 0) {
    svg += '<line x1="' + (w - 0.5) + '" y1="1" x2="' + (w - 0.5) + '" y2="' + (barY + barH + 3) + '" stroke="#6B7280" stroke-width="1"/>';
  }

  const colW = Math.floor(w / cols);
  legendItems.forEach(function (s, idx) {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const lx = col * colW;
    const ly = barY + barH + 18 + row * 15;
    const lbl = String(s.label || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    svg += '<rect x="' + lx + '" y="' + (ly - 8) + '" width="7" height="7" rx="1" fill="' + (s.color || '#4B2E83') + '"/>';
    svg += '<text x="' + (lx + 11) + '" y="' + (ly - 1) + '" font-size="10.5" fill="#374151">' + lbl + ': ' + Number(s.value || 0) + '</text>';
  });
  svg += '</svg>';
  return svg;
}

function isValidIsoDate_(s) {
  const str = String(s || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const parts = str.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (isNaN(dt.getTime())) return false;
  const iso = dt.getUTCFullYear() + '-' +
    String(dt.getUTCMonth() + 1).padStart(2, '0') + '-' +
    String(dt.getUTCDate()).padStart(2, '0');
  return iso === str;
}

/**
 * Normalizes ISO strings, Date objects, US M/D/YYYY strings, or legacy '16 Sep 27' strings to YYYY-MM-DD.
 */
function toIsoDateOrEmpty_(val) {
  if (!val && val !== 0) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    try {
      if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
        const formatted = Utilities.formatDate(val, 'America/Los_Angeles', 'yyyy-MM-dd');
        if (isValidIsoDate_(formatted)) return formatted;
      }
    } catch (_) {}
    return val.getUTCFullYear() + '-' +
      String(val.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(val.getUTCDate()).padStart(2, '0');
  }
  const s = String(val).trim();
  if (!s) return '';
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch && isValidIsoDate_(isoMatch[1])) return isoMatch[1];

  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+.*)?$/);
  if (mdy) {
    const yr = mdy[3].length === 2 ? ('20' + mdy[3]) : mdy[3];
    const candidate = yr + '-' +
      String(parseInt(mdy[1], 10)).padStart(2, '0') + '-' +
      String(parseInt(mdy[2], 10)).padStart(2, '0');
    if (isValidIsoDate_(candidate)) return candidate;
  }

  const monMap = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };
  const dmy = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{2,4})$/);
  if (dmy) {
    const mon = monMap[dmy[2].slice(0, 3).toLowerCase()];
    if (mon) {
      const yr = dmy[3].length === 2 ? ('20' + dmy[3]) : dmy[3];
      const candidate = yr + '-' + mon + '-' + String(parseInt(dmy[1], 10)).padStart(2, '0');
      if (isValidIsoDate_(candidate)) return candidate;
    }
  }
  return '';
}

/**
 * Strips <br/> and any stray HTML tags from MyGrad string values cleanly (Wave Q2).
 */
function cleanMyGradText_(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/<br\s*\/?>/gi, '; ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00A0/g, ' ')
    .replace(/\s*;\s*/g, '; ')
    .replace(/(?:;\s*){2,}/g, '; ')
    .replace(/\s+/g, ' ')
    .replace(/^[;\s]+|[;\s]+$/g, '')
    .trim();
}

/**
 * Pure parser for redundant per-cycle schedule backup stored in Settings.CYCLE_SCHEDULES_JSON (Wave Q6).
 */
function parseCycleSchedulesBackup_(settings, cycleId) {
  let parsed = {};
  try {
    const raw = settings && settings.CYCLE_SCHEDULES_JSON;
    if (raw && typeof raw === 'string') {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) parsed = obj;
    } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      parsed = raw;
    }
  } catch (_) {
    parsed = {};
  }
  if (cycleId !== undefined && cycleId !== null && String(cycleId).trim() !== '') {
    const targetLower = String(cycleId).trim().toLowerCase();
    const keys = Object.keys(parsed);
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].trim().toLowerCase() === targetLower && parsed[keys[i]] && typeof parsed[keys[i]] === 'object') {
        return parsed[keys[i]];
      }
    }
    return {};
  }
  return parsed;
}

/**
 * Reads CYCLE_SCHEDULES_JSON from settings with direct Settings tab fallback (Wave Q6).
 */
function readCycleScheduleBackupForLaunch_(settings, cycleId) {
  if (settings && settings.CYCLE_SCHEDULES_JSON) {
    return parseCycleSchedulesBackup_(settings, cycleId);
  }
  let rawFromTab = '';
  try {
    if (typeof readTabObjects_ === 'function' && CONFIG && CONFIG.TABS && CONFIG.TABS.SETTINGS) {
      const rows = readTabObjects_(CONFIG.TABS.SETTINGS);
      for (let i = 0; i < rows.length; i++) {
        if (String(rows[i].Setting_Key || '').trim() === 'CYCLE_SCHEDULES_JSON') {
          rawFromTab = String(rows[i].Value || '').trim();
          break;
        }
      }
    }
  } catch (_) {
    rawFromTab = '';
  }
  return parseCycleSchedulesBackup_({ CYCLE_SCHEDULES_JSON: rawFromTab }, cycleId);
}

/**
 * Computes default UW ASE contract start dates (Sep 16, Dec 16, Mar 16) for a cycle
 * such as '2027-28'.
 */
function defaultCycleDatesFor_(cycleId) {
  const m = String(cycleId || '2027-28').trim().match(/^(\d{4})-(\d{2,4})/);
  const startYr = m ? parseInt(m[1], 10) : 2027;
  const endYr = startYr + 1;
  const s2 = String(startYr).slice(-2);
  const e2 = String(endYr).slice(-2);
  return {
    cycleId: startYr + '-' + e2,
    quarterAu: 'AUT' + s2,
    quarterWi: 'WIN' + e2,
    quarterSp: 'SPR' + e2,
    contractStartAu: startYr + '-09-16',
    contractStartWi: startYr + '-12-16',
    contractStartSp: endYr + '-03-16',
    facultyReviewOpen: '',
    facultyReviewDue: '',
    appOpenDate: '',
    appDueDate: '',
    evalLaunchAu: '',
    evalLaunchWi: '',
    evalLaunchSp: ''
  };
}

/**
 * Validates cycle schedule ISO dates and chronological ordering.
 * Mirrors grad-progress-review-workflow/app/CourseFeedback.gs validation discipline.
 */
function validateCycleSchedule_(dates) {
  const d = dates || {};
  const errors = [];
  const warnings = [];
  const fields = [
    ['facultyReviewOpen', 'Faculty review open'],
    ['facultyReviewDue', 'Faculty review due'],
    ['appOpenDate', 'Student application open'],
    ['appDueDate', 'Student application due'],
    ['offersTargetDate', 'Target date for annual TA offers'],
    ['contractStartAu', 'Autumn contract start'],
    ['contractStartWi', 'Winter contract start'],
    ['contractStartSp', 'Spring contract start'],
    ['evalLaunchAu', 'Autumn evaluation launch'],
    ['evalLaunchWi', 'Winter evaluation launch'],
    ['evalLaunchSp', 'Spring evaluation launch']
  ];

  const clean = {};
  fields.forEach(function (pair) {
    const key = pair[0];
    const label = pair[1];
    const v = String(d[key] || '').trim();
    if (!v) {
      clean[key] = '';
      return;
    }
    if (!isValidIsoDate_(v)) {
      errors.push(label + ' must be a valid YYYY-MM-DD date.');
    } else {
      clean[key] = v;
    }
  });

  if (clean.facultyReviewOpen && clean.facultyReviewDue && clean.facultyReviewOpen > clean.facultyReviewDue) {
    errors.push('Faculty review open date must be on or before the due date.');
  }
  if (clean.appOpenDate && clean.appDueDate && clean.appOpenDate > clean.appDueDate) {
    errors.push('Student application open date must be on or before the due date.');
  }
  if (clean.contractStartAu && clean.contractStartWi && clean.contractStartAu > clean.contractStartWi) {
    errors.push('Autumn contract start date must precede Winter contract start date.');
  }
  if (clean.contractStartWi && clean.contractStartSp && clean.contractStartWi > clean.contractStartSp) {
    errors.push('Winter contract start date must precede Spring contract start date.');
  }
  if (clean.facultyReviewDue && clean.appOpenDate && clean.appOpenDate < clean.facultyReviewDue) {
    warnings.push('Student application open date is earlier than the faculty review due date.');
  }

  return { ok: errors.length === 0, errors: errors, warnings: warnings, clean: clean };
}

/**
 * Builds an N-day daily count series ending on nowDate (UTC date buckets) for sparklines.
 */
function buildDailyCadence_(isoTimestamps, daysCount, nowDate) {
  const n = Math.max(2, Number(daysCount || 14));
  const end = nowDate ? new Date(nowDate) : new Date();
  const endDayUtc = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const dayMs = 86400000;
  const counts = new Array(n).fill(0);

  (isoTimestamps || []).forEach(function (ts) {
    if (!ts) return;
    const dt = new Date(ts);
    if (isNaN(dt.getTime())) return;
    const dayUtc = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
    const diffDays = Math.floor((endDayUtc - dayUtc) / dayMs);
    if (diffDays >= 0 && diffDays < n) {
      counts[n - 1 - diffDays]++;
    }
  });
  return counts;
}

/**
 * Generates a minimalist inline SVG horizontal bullet bar.
 * Zero chartjunk: thin light-gray track, uniform Husky Purple (#4B2E83) data bar,
 * optional muted secondary segment (e.g., pending items), and crisp target tick.
 */
function buildMetricBulletSvg_(done, total, opts) {
  const o = opts || {};
  const w = Number(o.width || 160);
  const h = Number(o.height || 16);
  const d = Math.max(0, Number(done || 0));
  const t = Math.max(0, Number(total || 0));
  const pending = Math.max(0, Number(o.pending || 0));
  const denom = t > 0 ? t : Math.max(1, d + pending);
  const pct = Math.min(1, d / denom);
  const pendPct = Math.min(1 - pct, pending / denom);
  const barW = Math.round(pct * w);
  const pendW = Math.round(pendPct * w);
  const barColor = (o.forceAlertColor === true && o.alert) ? '#991B1B' : (o.color || '#4B2E83');
  const label = (o.ariaLabel || (d + ' of ' + t))
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const trackY = Math.round((h - 8) / 2);
  const barY = Math.round((h - 6) / 2);
  let svg = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + label + '" style="display:block;overflow:visible">';
  svg += '<rect x="0" y="' + trackY + '" width="' + w + '" height="8" rx="1" fill="#ECEAE4"/>';
  if (pendW > 0) {
    svg += '<rect x="' + barW + '" y="' + barY + '" width="' + pendW + '" height="6" fill="#E5C07B"/>';
  }
  if (barW > 0) {
    svg += '<rect x="0" y="' + barY + '" width="' + barW + '" height="6" fill="' + barColor + '"/>';
  }
  if (t > 0) {
    svg += '<line x1="' + (w - 0.5) + '" y1="2" x2="' + (w - 0.5) + '" y2="' + (h - 2) + '" stroke="#6B7280" stroke-width="1"/>';
  }
  svg += '</svg>';
  return svg;
}

/**
 * Generates a minimalist inline SVG micro-sparkline with terminal dot.
 */
function buildMetricSparklineSvg_(values, opts) {
  const o = opts || {};
  const w = Number(o.width || 84);
  const h = Number(o.height || 18);
  const vals = Array.isArray(values) && values.length ? values.map(Number) : [0, 0];
  const maxV = Math.max.apply(null, vals.concat([1]));
  const padX = 3;
  const padY = 3;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const stepX = vals.length > 1 ? innerW / (vals.length - 1) : 0;

  const pts = vals.map(function (v, idx) {
    const x = +(padX + idx * stepX).toFixed(1);
    const y = +(padY + innerH - (Math.max(0, v) / maxV) * innerH).toFixed(1);
    return [x, y];
  });
  const poly = pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' ');
  const last = pts[pts.length - 1];
  const stroke = o.stroke || '#4B2E83';
  const sum = vals.reduce(function (a, b) { return a + b; }, 0);
  const label = (o.ariaLabel || ('14-day total: ' + sum))
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + label + '" style="display:block;overflow:visible">' +
    '<polyline fill="none" stroke="' + stroke + '" stroke-width="1.35" points="' + poly + '"/>' +
    '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="2.1" fill="' + stroke + '"/>' +
    '</svg>';
}

function launchQuarterSeasonYearKey_(rawQ) {
  const s = String(rawQ || '').trim().toUpperCase();
  if (!s) return '';
  const m = s.match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(\d{2,4})?$/);
  if (!m) return s;
  const p = m[1];
  const season = (p.indexOf('AU') === 0 || p.indexOf('FA') === 0) ? 'AU'
    : (p.indexOf('WI') === 0 ? 'WI' : (p.indexOf('SP') === 0 ? 'SP' : 'SU'));
  const yr = m[2] ? m[2].slice(-2) : '';
  return season + yr;
}

/**
 * Pure aggregator for non-confidential Graduate Progress Review metrics (Wave Z6 + Z8).
 * Summarizes Annual Reviews (Reviews + Feedback_Records) and Quarterly Course Feedback
 * (Feedback_Requests + Course_Feedback + CF_Schedule) for the target academic cycle.
 * Never reads or processes the Confidential tab.
 */
function buildGradReviewLaunchMetrics_(gradData, cycle) {
  const gd = gradData || {};
  const cyc = cycle || {};
  const cycleId = String(cyc.Cycle_ID || (typeof CONFIG !== 'undefined' ? CONFIG.ACTIVE_CYCLE_ID : '') || '').trim();
  const baseCycleId = cycleId.replace(/-DRYRUN$/i, '').trim();
  const defs = defaultCycleDatesFor_(cycleId || '2026-27');

  // Derive Spring end year (e.g., "2026-27" -> "2027", "2027-2028" -> "2028")
  let springEndYear = '';
  const yrSpan = baseCycleId.match(/^(20\d{2})\s*[-–]\s*(\d{2,4})$/);
  if (yrSpan) {
    springEndYear = yrSpan[2].length === 2
      ? String(parseInt(yrSpan[1], 10) + 1)
      : yrSpan[2];
  } else {
    const singleYr = baseCycleId.match(/(20\d{2})/);
    if (singleYr) springEndYear = singleYr[1];
  }

  const cycleQuarterCodes = [];
  [cyc.Quarter_AU || defs.quarterAu, cyc.Quarter_WI || defs.quarterWi, cyc.Quarter_SP || defs.quarterSp].forEach(function (q) {
    const clean = String(q || '').trim();
    if (clean && cycleQuarterCodes.indexOf(clean) === -1) cycleQuarterCodes.push(clean);
  });

  function matchesAnnualCycle(val) {
    const v = String(val || '').trim();
    if (!v) return false;
    if (springEndYear && v === springEndYear) return true;
    const vl = v.toLowerCase();
    if (baseCycleId && vl === baseCycleId.toLowerCase()) return true;
    if (cycleId && vl === cycleId.toLowerCase()) return true;
    return false;
  }

  // Build non-confidential student metadata map for A7 & Q4 detailed tables (Wave AY Items 2 & 6)
  const studentByEmail = {};
  const activeStudentsList = [];
  (Array.isArray(gd.students) ? gd.students : []).forEach(function (s) {
    if (!s) return;
    const em = String(s.Email || '').trim().toLowerCase();
    if (!em) return;
    const rec = {
      email: em,
      name: String(s.Name || '').trim() || em,
      program: String(s.Program || '').trim(),
      subfield: String(s.Subfield || '').trim(),
      advisorEmails: String(s.Advisor_Emails || '').trim(),
      status: String(s.Status || 'ACTIVE').trim().toUpperCase() || 'ACTIVE'
    };
    studentByEmail[em] = rec;
    if (rec.status === 'ACTIVE') activeStudentsList.push(rec);
  });

  // 1. Annual Review (Reviews + Feedback_Records)
  const reviews = (Array.isArray(gd.reviews) ? gd.reviews : []).filter(function (r) {
    return r && matchesAnnualCycle(r.Cycle);
  });
  let completed = 0;
  let programPending = 0;
  let advisorPending = 0;
  let studentPending = 0;
  let responsePending = 0;
  let escalated = 0;
  reviews.forEach(function (r) {
    const st = String(r.Status || '').trim().toUpperCase();
    if (st === 'COMPLETED') completed++;
    else if (st === 'PROGRAM_PENDING') programPending++;
    else if (st === 'ADVISOR_PENDING') advisorPending++;
    else if (st === 'STUDENT_PENDING') studentPending++;
    else if (st === 'RESPONSE_PENDING' || st === 'STUDENT_ACK_PENDING') responsePending++;
    else if (st === 'ESCALATED') escalated++;
  });

  const feedbackRecords = (Array.isArray(gd.feedbackRecords) ? gd.feedbackRecords : []).filter(function (r) {
    return r && matchesAnnualCycle(r.Feedback_Year || r.Cycle);
  });
  const releasedRecordByEmail = {};
  const recordsReleased = feedbackRecords.filter(function (r) {
    const rel = toIsoDateOrEmpty_(r.Released_At) || String(r.Released_At || '').trim();
    if (rel) {
      const em = String(r.Student_Email || '').trim().toLowerCase();
      if (em) releasedRecordByEmail[em] = rel;
      return true;
    }
    return false;
  }).length;

  const reviewedEmails = {};
  const annualReviewRows = reviews.map(function (r) {
    const em = String(r.Student_Email || '').trim().toLowerCase();
    if (em) reviewedEmails[em] = true;
    const stu = studentByEmail[em] || null;
    return {
      reviewId: String(r.Review_ID || '').trim(),
      studentEmail: em,
      studentName: (stu && stu.name) || em || '—',
      program: String(r.Program || (stu && stu.program) || '').trim(),
      subfield: (stu && stu.subfield) || '',
      type: String(r.Type || 'ANNUAL').trim().toUpperCase(),
      advisors: String(r.Advisor_Emails || (stu && stu.advisorEmails) || '').trim(),
      status: String(r.Status || '').trim().toUpperCase() || 'NOT_STARTED',
      dueDate: toIsoDateOrEmpty_(r.Due_Date) || String(r.Due_Date || '').trim(),
      recordReleasedAt: releasedRecordByEmail[em] || ''
    };
  });
  annualReviewRows.sort(function (a, b) {
    return String(a.studentName || '').localeCompare(String(b.studentName || ''));
  });
  // Wave AZ-2: separate submitted reviews (past STUDENT_PENDING) from all launched reviews and pre-launch active students.
  const annualSubmittedRows = annualReviewRows.filter(function (r) {
    const st = String(r.status || '').toUpperCase();
    return Boolean(st) && st !== 'NOT_STARTED' && st !== 'STUDENT_PENDING' && st !== 'ON_LEAVE' && st !== 'EXEMPT';
  });
  // When no annual reviews have started yet for the cycle, include active graduate students as NOT_STARTED.
  const annualStudentPreviewRows = annualReviewRows.length
    ? annualReviewRows
    : activeStudentsList.map(function (stu) {
        return {
          reviewId: '',
          studentEmail: stu.email,
          studentName: stu.name,
          program: stu.program,
          subfield: stu.subfield,
          type: 'ANNUAL',
          advisors: stu.advisorEmails,
          status: 'NOT_STARTED',
          dueDate: '',
          recordReleasedAt: releasedRecordByEmail[stu.email] || ''
        };
      });
  annualStudentPreviewRows.sort(function (a, b) {
    return String(a.studentName || '').localeCompare(String(b.studentName || ''));
  });

  // 2. Quarterly Course Feedback (Feedback_Requests + Enrollments + Course_Feedback + CF_Schedule)
  const allReqs = Array.isArray(gd.feedbackRequests) ? gd.feedbackRequests : [];
  const allComments = Array.isArray(gd.courseFeedback) ? gd.courseFeedback : [];
  const allSched = Array.isArray(gd.cfSchedule) ? gd.cfSchedule : [];
  const allEnrollments = Array.isArray(gd.enrollments) ? gd.enrollments : [];

  const byQuarter = {};
  let requestsTotal = 0;
  let requestsSubmitted = 0;
  let requestsPending = 0;
  let commentsTotal = 0;
  let commentsReleased = 0;
  let followupFlags = 0;

  cycleQuarterCodes.forEach(function (qCode) {
    const qNorm = launchQuarterSeasonYearKey_(qCode);
    const qReqs = allReqs.filter(function (r) {
      return r && launchQuarterSeasonYearKey_(r.Quarter) === qNorm;
    });
    const qComments = allComments.filter(function (c) {
      return c && launchQuarterSeasonYearKey_(c.Quarter) === qNorm;
    });
    const qSchedRow = allSched.find(function (s) {
      return s && launchQuarterSeasonYearKey_(s.Quarter) === qNorm;
    }) || null;
    const qEnr = allEnrollments.filter(function (e) {
      return e && launchQuarterSeasonYearKey_(e.Quarter) === qNorm;
    });

    const studentsByReqKey = {};
    const seenByReqKey = {};
    const exclCounts = {};
    qEnr.forEach(function (e) {
      const excl = String(e.Exclusion_Reason || '').trim();
      if (excl) {
        exclCounts[excl] = (exclCounts[excl] || 0) + 1;
        return;
      }
      const rk = String(e.Request_Key || '').trim();
      const em = String(e.Student_Email || '').trim().toLowerCase();
      if (!rk || !em) return;
      if (!studentsByReqKey[rk]) {
        studentsByReqKey[rk] = [];
        seenByReqKey[rk] = {};
      }
      if (seenByReqKey[rk][em]) return;
      seenByReqKey[rk][em] = true;
      const stu = studentByEmail[em] || null;
      studentsByReqKey[rk].push({
        email: em,
        name: (stu && stu.name) || em,
        program: (stu && stu.program) || '',
        section: String(e.Section || '').trim(),
        advisee: Boolean(String(e.Advisee_Of || '').trim())
      });
    });

    const pages = qReqs.map(function (req) {
      const rk = String(req.Request_Key || '').trim();
      const stList = (studentsByReqKey[rk] || []).slice().sort(function (a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
      return {
        requestId: String(req.Request_ID || '').trim(),
        requestKey: rk,
        quarter: qCode,
        offering: String(req.Offering || '').trim(),
        instructors: String(req.Instructor_Names || '').trim(),
        emails: String(req.Instructor_Emails || '').trim(),
        status: String(req.Status || 'NOT_STARTED').trim().toUpperCase() || 'NOT_STARTED',
        dueDate: toIsoDateOrEmpty_(req.Due_Date) || String(req.Due_Date || '').trim(),
        submittedAt: toIsoDateOrEmpty_(req.Submitted_At) || String(req.Submitted_At || '').trim(),
        students: stList
      };
    }).sort(function (a, b) {
      return String(a.offering || '').localeCompare(String(b.offering || ''));
    });

    const excluded = Object.keys(exclCounts).sort().map(function (reason) {
      return { reason: reason, n: exclCounts[reason] };
    });

    const reqTot = qReqs.length;
    const reqSub = qReqs.filter(function (r) {
      return String(r.Status || '').trim().toUpperCase() === 'SUBMITTED';
    }).length;
    const reqPend = Math.max(0, reqTot - reqSub);
    const cTot = qComments.length;
    const cRel = qComments.filter(function (c) {
      return Boolean(String(c.Released_At || '').trim()) || String(c.Status || '').trim().toUpperCase() === 'RELEASED';
    }).length;
    const fFlags = qComments.filter(function (c) {
      const f = c.Followup_Flag;
      if (f === true) return true;
      const fs = String(f || '').trim().toUpperCase();
      return fs === 'TRUE' || fs === 'YES' || fs === '1' || fs === 'Y';
    }).length;

    requestsTotal += reqTot;
    requestsSubmitted += reqSub;
    requestsPending += reqPend;
    commentsTotal += cTot;
    commentsReleased += cRel;
    followupFlags += fFlags;

    byQuarter[qCode] = {
      quarter: qCode,
      requestsTotal: reqTot,
      requestsSubmitted: reqSub,
      requestsPending: reqPend,
      commentsTotal: cTot,
      commentsReleased: cRel,
      followupFlags: fFlags,
      due: qSchedRow ? (toIsoDateOrEmpty_(qSchedRow.Due) || String(qSchedRow.Due || '').trim()) : '',
      release: qSchedRow ? (toIsoDateOrEmpty_(qSchedRow.Release) || String(qSchedRow.Release || '').trim()) : '',
      pages: pages,
      excluded: excluded
    };
  });

  return {
    cycleId: cycleId,
    cycleYear: springEndYear,
    annualReview: {
      total: reviews.length,
      completed: completed,
      programPending: programPending,
      advisorPending: advisorPending,
      studentPending: studentPending,
      responsePending: responsePending,
      escalated: escalated,
      recordsReleased: recordsReleased,
      hasLaunchedReviews: reviews.length > 0,
      launchedRows: annualReviewRows,
      submittedRows: annualSubmittedRows,
      rows: annualStudentPreviewRows
    },
    courseFeedback: {
      requestsTotal: requestsTotal,
      requestsSubmitted: requestsSubmitted,
      requestsPending: requestsPending,
      commentsTotal: commentsTotal,
      commentsReleased: commentsReleased,
      followupFlags: followupFlags,
      byQuarter: byQuarter
    },
    error: String(gd.error || '')
  };
}

function readExternalSheetTabObjectsSafe_(ss, tabName) {
  try {
    const sh = ss && typeof ss.getSheetByName === 'function' ? ss.getSheetByName(tabName) : null;
    if (!sh) return [];
    const lastRow = sh.getLastRow();
    const lastCol = sh.getLastColumn();
    if (lastRow < 2 || lastCol < 1) return [];
    const values = sh.getRange(1, 1, lastRow, lastCol).getValues();
    const headers = values[0].map(function (h) { return String(h || '').trim(); });
    const rows = [];
    for (let i = 1; i < values.length; i++) {
      const obj = {};
      let nonEmpty = false;
      for (let c = 0; c < headers.length; c++) {
        if (!headers[c]) continue;
        const v = values[i][c];
        if (v !== '' && v !== null && v !== undefined) nonEmpty = true;
        obj[headers[c]] = v;
      }
      if (nonEmpty) rows.push(obj);
    }
    return rows;
  } catch (_) {
    return [];
  }
}

function readGradReviewDataForLaunch_(settings) {
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const ssId = String(s.GRAD_REVIEW_SPREADSHEET_ID || (typeof CONFIG !== 'undefined' ? CONFIG.GRAD_REVIEW_SPREADSHEET_ID : '') || '').trim();
  const studentsTabName = String(s.GRAD_REVIEW_STUDENTS_SHEET || (typeof CONFIG !== 'undefined' ? CONFIG.GRAD_REVIEW_STUDENTS_SHEET : '') || 'Students').trim();
  if (!ssId || (typeof SpreadsheetApp === 'undefined' && typeof Sheets === 'undefined')) {
    return { students: [], reviews: [], feedbackRecords: [], feedbackRequests: [], enrollments: [], courseFeedback: [], cfSchedule: [], error: '' };
  }
  try {
    // Wave AX Part 2 + AY Items 2 & 6: Batch-preload all 7 non-confidential tabs in ONE Sheets v4 batchGet call
    // (pruning Reviews to A:N to skip giant JSON payloads; NEVER reads Confidential!).
    if (typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(ssId, [
        studentsTabName,
        { tab: 'Reviews', range: 'A:N' },
        'Feedback_Records',
        'Feedback_Requests',
        'Enrollments',
        'Course_Feedback',
        'CF_Schedule'
      ], { label: 'Graduate Review' });
    }
    let extSs = null;
    const readOne = function (tabName) {
      if (typeof uwGetExternalTabCache_ === 'function') {
        const hit = uwGetExternalTabCache_(ssId, tabName);
        if (hit) return hit;
      }
      if (!extSs) {
        extSs = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(ssId, 'Graduate Review') : SpreadsheetApp.openById(ssId));
      }
      const rows = readExternalSheetTabObjectsSafe_(extSs, tabName);
      if (typeof uwSetExternalTabCache_ === 'function') uwSetExternalTabCache_(ssId, tabName, rows);
      return rows;
    };
    return {
      students: readOne(studentsTabName),
      reviews: readOne('Reviews'),
      feedbackRecords: readOne('Feedback_Records'),
      feedbackRequests: readOne('Feedback_Requests'),
      enrollments: readOne('Enrollments'),
      courseFeedback: readOne('Course_Feedback'),
      cfSchedule: readOne('CF_Schedule'),
      error: ''
    };
  } catch (err) {
    return {
      students: [],
      reviews: [],
      feedbackRecords: [],
      feedbackRequests: [],
      enrollments: [],
      courseFeedback: [],
      cfSchedule: [],
      error: err && err.message ? err.message : String(err)
    };
  }
}

/**
 * Departmental notice template for A1 Advisor & Committee Audit (Wave AD5, PLAN.md lines 614-634).
 */
const ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_ = [
  'Hello PhD students and faculty in the Anthropology Department,',
  '',
  'I am writing as the Anthropology Graduate Program Coordinator as part of a routine check on our program milestones, specifically regarding PhD Chairs and Supervisory Committees.',
  '',
  'Our departmental policies require students to have a chair and formal committee structure in place well before the General Exam to ensure consistent mentorship.',
  '',
  'A routine review of MyGrad records indicates that several graduate students currently lack an advisor/chair and/or formal committee. These are vital to ensuring that every doctoral student has the structural support and diverse faculty mentorship required for their research.',
  '',
  'If you are a PhD student at any stage in your program, here\'s what you need to do:',
  '',
  '- Verify: Please log in to your MyGrad portal this week to ensure your Advisor is listed, and if you are past the deadline for your program to have a committee formed, ensure that your Doctoral Supervisory Committee is listed.',
  '',
  '- Update: If your records are incomplete, please confirm with relevant faculty that they consent to serve, then email the names (and your GSR choice) to agp-advisor@uw.edu so we can update your MyGrad record.',
  '',
  'If you are a faculty advisor of a PhD student: please check with your student to confirm they have officially registered you on MyGrad as their advisor. Make it a high priority to help them form and register a committee if they are overdue.',
  '',
  'To maintain compliance with Graduate School Policy 3.7, students who remain past these departmental milestones by the end of this quarter will be considered to be making unsatisfactory progress and will receive a formal Academic Notification in the next quarter. This is an administrative step to ensure all doctoral students are properly supported by the committee structure required by department and university policy.',
  '',
  'Per Graduate School guidance, the Graduate Program Coordinator, Graduate Program Advisor, and Department Chair remain available to assist students and advisors in the search for potential committee members if they are experiencing difficulties in committee formation. We want you to succeed, and we are here to help.',
  '',
  'Thank you for your cooperation in ensuring our program records are accurate and that we are in compliance with university milestones.',
  '',
  'With thanks,',
  'Graduate Program Coordinator',
  'Department of Anthropology'
].join('\n');

const DISBANDED_COMMITTEE_RE_ = /disband|dissolv|inactive|terminat|expired/i;

function isDisbandedCommitteeText_(hasDocCommVal, docCommStatusVal) {
  return DISBANDED_COMMITTEE_RE_.test(String(hasDocCommVal || '') + ' ' + String(docCommStatusVal || ''));
}

/**
 * Pure active doctoral committee guard (Wave AD5).
 * Returns true ONLY if hasDocCommVal is affirmative (Yes/true/1) AND neither value
 * indicates a disbanded, dissolved, inactive, terminated, or expired committee.
 */
function isActiveDoctoralCommittee_(hasDocCommVal, docCommStatusVal) {
  if (isDisbandedCommitteeText_(hasDocCommVal, docCommStatusVal)) return false;
  if (hasDocCommVal === true || hasDocCommVal === 1) return true;
  const s = String(hasDocCommVal || '').trim().toLowerCase();
  return s === 'yes' || s === 'y' || s === 'true' || s === '1';
}

function parseAdvisorCommitteeAuditLog_(settings) {
  let raw = settings && settings.ADVISOR_COMMITTEE_AUDIT_LOG_JSON;
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(function (x) { return x && typeof x === 'object'; })
      .slice()
      .sort(function (a, b) {
        return String(b.sentAt || '').localeCompare(String(a.sentAt || ''));
      });
  } catch (_) {
    return [];
  }
}

function readAdvisorCommitteeAuditLogForLaunch_(settings) {
  if (settings && settings.ADVISOR_COMMITTEE_AUDIT_LOG_JSON !== undefined) {
    return parseAdvisorCommitteeAuditLog_(settings);
  }
  let rawFromTab = '';
  try {
    if (typeof readTabObjects_ === 'function' && CONFIG && CONFIG.TABS && CONFIG.TABS.SETTINGS) {
      const rows = readTabObjects_(CONFIG.TABS.SETTINGS);
      for (let i = 0; i < rows.length; i++) {
        if (String(rows[i].Setting_Key || '').trim() === 'ADVISOR_COMMITTEE_AUDIT_LOG_JSON') {
          rawFromTab = String(rows[i].Value || '').trim();
          break;
        }
      }
    }
  } catch (_) {
    rawFromTab = '';
  }
  return parseAdvisorCommitteeAuditLog_({ ADVISOR_COMMITTEE_AUDIT_LOG_JSON: rawFromTab });
}

function parseEntryStartYearForAudit_(entryQuarter) {
  const s = String(entryQuarter || '').trim();
  if (!s) return null;
  const m = s.match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})\b/i);
  if (m) {
    const q = m[1].toUpperCase();
    const yr = m[2].length === 2 ? parseInt('20' + m[2], 10) : parseInt(m[2], 10);
    return /^(WI|WT|SP)/.test(q) ? (yr - 1) : yr;
  }
  const ym = s.match(/\b(20\d{2})\b/);
  return ym ? parseInt(ym[1], 10) : null;
}

function estimateYearsInProgramForAudit_(entryQuarter, nowDate) {
  const entryStartYear = parseEntryStartYearForAudit_(entryQuarter);
  if (entryStartYear === null || isNaN(entryStartYear)) return null;
  const ref = (nowDate instanceof Date && !isNaN(nowDate.getTime())) ? nowDate : new Date();
  const refMonth = ref.getUTCMonth();
  const curAcademicYear = refMonth >= 8 ? ref.getUTCFullYear() : (ref.getUTCFullYear() - 1);
  return Math.max(0, curAcademicYear - entryStartYear);
}

/**
 * Pure Post-MA Doctoral Committee classifier (Wave AG5).
 * Distinguishes PhD-track UW Anthropology MA/MS from non-Anthropology UW Master's degrees
 * (e.g. Master of Marine Affairs, MPH, Museology) and separate 2-year Archaeological Heritage
 * MA degrees (< 2 full academic years post-conferral). For non-Anthropology Master's and
 * recent separate Archaeological Heritage MAs, resets effectivePhdYears to start at
 * Math.max(entryStartYear, priorMasterConferralYear).
 */
function classifyPostMaDoctoralStatus_(program, uwDegrees, entryQuarter, refDate) {
  const progStr = String(program || '').trim();
  const isPhd = /ph\.?\s*d|doctor/i.test(progStr) && !/^\s*(m\.?\s*a\.?|m\.?\s*s\.?|master'?s?|magh)\s*$/i.test(progStr);
  const isMaOnly = !isPhd && /^\s*(m\.?\s*a\.?|m\.?\s*s\.?|master'?s?|magh)\b/i.test(progStr);

  const ref = (refDate instanceof Date && !isNaN(refDate.getTime())) ? refDate : new Date();
  const curAcademicYear = ref.getUTCMonth() >= 8 ? ref.getUTCFullYear() : (ref.getUTCFullYear() - 1);
  const entryStartYear = parseEntryStartYearForAudit_(entryQuarter);
  const rawYears = (entryStartYear !== null && !isNaN(entryStartYear))
    ? Math.max(0, curAcademicYear - entryStartYear)
    : null;

  if (!isPhd) {
    return {
      isPhd: false,
      isMaOnly: isMaOnly,
      hasAnthroMa: false,
      hasNonAnthroMaster: false,
      hasRecentArchHeritageMa: false,
      priorMasterConferralYear: null,
      rawYearsInProgram: rawYears,
      effectivePhdYears: rawYears,
      isPostMa: false
    };
  }

  const masterRe = /\b(M\.?\s*A\.?|M\.?\s*S\.?|M\.?\s*P\.?\s*H\.?|M\.?\s*M\.?\s*A\.?|M\.?\s*P\.?\s*A\.?|M\.?\s*B\.?\s*A\.?|M\.?\s*F\.?\s*A\.?|M\.?\s*S\.?\s*W\.?|M\.?\s*L\.?\s*I\.?\s*S\.?|M\.?\s*U\.?\s*P\.?|M\.?\s*Ed\.?|Master(?:'s)?)\b/i;
  const archHeritageRe = /ARCHAEOLOGICAL\s+HERITAGE|\bMAGH\b/i;
  const anthroWordRe = /\b(ANTHROPOLOG|ANTHRO|BIO[\s-]*ANTH|BIOCULTURAL|SOCIOCULTURAL|ARCHAEOLOG)/i;
  const explicitNonAnthroRe = /\b(MASTER\s+OF\s+(?!ARTS\b|SCIENCE\b)[A-Z]+|M\.?\s*P\.?\s*H\.?|M\.?\s*M\.?\s*A\.?|M\.?\s*P\.?\s*A\.?|M\.?\s*B\.?\s*A\.?|M\.?\s*F\.?\s*A\.?|M\.?\s*S\.?\s*W\.?|M\.?\s*L\.?\s*I\.?\s*S\.?|M\.?\s*U\.?\s*P\.?|M\.?\s*Ed\.?|MARINE\s+AFFAIRS|PUBLIC\s+HEALTH|MUSEOLOGY|EPIDEMIOLOGY|GLOBAL\s+HEALTH|PUBLIC\s+ADMINISTRATION|SOCIAL\s+WORK|LIBRARY|INFORMATION|EDUCATION|NURSING|LAW|FOREST|ENVIRONMENTAL|GEOGRAPHY|HISTORY|SOCIOLOGY|LINGUISTICS|PSYCHOLOGY|INTERNATIONAL\s+STUDIES|DATA\s+SCIENCE|COMPUTER\s+SCIENCE|STATISTICS|COMMUNICATION|URBAN\s+PLANNING|ARCHITECTURE|FINE\s+ARTS|BUSINESS|ENGINEERING)\b/i;

  const rawDegStr = String(uwDegrees || '').trim();
  const segments = rawDegStr
    ? rawDegStr
        .split(/(?:[;\r\n|]+|\s+(?=(?:Autumn|Winter|Spring|Summer)\s*,?\s*(?:19|20)\d{2}\s*[-–—]))/i)
        .map(function (s) { return s.trim(); })
        .filter(Boolean)
    : [];

  let hasAnthroMa = false;
  let hasNonAnthroMaster = false;
  let hasRecentArchHeritageMa = false;
  let priorMasterConferralYear = null;

  segments.forEach(function (seg) {
    if (!masterRe.test(seg)) return;
    const yrMatch = seg.match(/\b(19\d{2}|20\d{2})\b/);
    const conferralYear = yrMatch ? parseInt(yrMatch[1], 10) : null;

    if (archHeritageRe.test(seg)) {
      const yearsSince = conferralYear !== null ? (curAcademicYear - conferralYear) : null;
      if (yearsSince !== null && yearsSince < 2) {
        hasRecentArchHeritageMa = true;
        if (priorMasterConferralYear === null || conferralYear > priorMasterConferralYear) {
          priorMasterConferralYear = conferralYear;
        }
      } else {
        hasAnthroMa = true;
      }
      return;
    }

    const parenMatch = seg.match(/MASTER\s+OF\s+(?:ARTS|SCIENCE)\s*\(([^)]+)\)/i);
    const parenIsNonAnthro = Boolean(parenMatch && !anthroWordRe.test(parenMatch[1]));
    const isNonAnthro = parenIsNonAnthro || (explicitNonAnthroRe.test(seg) && !anthroWordRe.test(seg));

    if (isNonAnthro) {
      hasNonAnthroMaster = true;
      if (conferralYear !== null && (priorMasterConferralYear === null || conferralYear > priorMasterConferralYear)) {
        priorMasterConferralYear = conferralYear;
      }
      return;
    }

    hasAnthroMa = true;
  });

  let effectivePhdYears = rawYears;
  if (priorMasterConferralYear !== null && !hasAnthroMa) {
    const effectiveStartYear = (entryStartYear !== null && !isNaN(entryStartYear))
      ? Math.max(entryStartYear, priorMasterConferralYear)
      : priorMasterConferralYear;
    effectivePhdYears = Math.max(0, curAcademicYear - effectiveStartYear);
  }

  const isPostMa = Boolean(isPhd && (hasAnthroMa || (effectivePhdYears !== null && effectivePhdYears >= 3)));
  return {
    isPhd: true,
    isMaOnly: false,
    hasAnthroMa: hasAnthroMa,
    hasNonAnthroMaster: hasNonAnthroMaster,
    hasRecentArchHeritageMa: hasRecentArchHeritageMa,
    priorMasterConferralYear: priorMasterConferralYear,
    rawYearsInProgram: rawYears,
    effectivePhdYears: effectivePhdYears,
    isPostMa: isPostMa
  };
}

/**
 * Pure aggregator for A1 Advisor & Committee Audit (Wave AD5).
 * Evaluates all Active and On-Leave graduate students (excluding Graduated, Withdrawn,
 * Inactive, Alumni, Dropped, Deferred):
 *   1. Missing Advisor/Chair on MyGrad (all active & on-leave students)
 *   2. Post-MA PhD missing an active Doctoral Supervisory Committee (triggers on UW MA/MS
 *      on record OR Year 3+ PhD; disbanded/inactive committees never count as active).
 */
function buildAdvisorCommitteeAudit_(gradStudents, prefillRows, incomingStudents, auditLogEntries, academicCalendar, nowDate) {
  const gsList = Array.isArray(gradStudents) ? gradStudents : [];
  const pfList = Array.isArray(prefillRows) ? prefillRows : [];
  const incList = Array.isArray(incomingStudents) ? incomingStudents : [];
  const logList = Array.isArray(auditLogEntries)
    ? auditLogEntries.slice().sort(function (a, b) {
        return String((b && b.sentAt) || '').localeCompare(String((a && a.sentAt) || ''));
      })
    : [];
  const cal = academicCalendar || {};

  // Index MyGrad snapshots & MyGrad IDs from Student_Transcript_Prefill
  const snapByEmail = {};
  const mygradIdByEmail = {};
  let latestSnapSyncedAt = '';
  pfList.forEach(function (r) {
    if (!r) return;
    const em = String(r.Student_Email || r.email || '').trim().toLowerCase();
    if (!em) return;
    const mgid = String(r.MyGrad_ID || r.mygradId || '').trim();
    if (mgid && !mygradIdByEmail[em]) mygradIdByEmail[em] = mgid;
    const cid = String(r.Criterion_ID || '').trim();
    if (cid === '__MYGRAD_SNAPSHOT__') {
      const ts = String(r.Synced_At || '').trim();
      if (ts && ts > latestSnapSyncedAt) latestSnapSyncedAt = ts;
      try {
        const parsed = typeof r.Evidence_Text === 'string'
          ? JSON.parse(r.Evidence_Text || '{}')
          : (r.Evidence_Text && typeof r.Evidence_Text === 'object' ? r.Evidence_Text : {});
        if (parsed && typeof parsed === 'object') {
          snapByEmail[em] = Object.assign({}, snapByEmail[em] || {}, parsed);
        }
      } catch (_) {}
    }
  });

  const excludedStatusRe = /\b(GRADUATED|WITHDRAWN|INACTIVE|ALUMNI|DROPPED|DEFERRED|LEFT)\b/i;
  const onLeaveRe = /ON[_\s-]*LEAVE|\bLEAVE\b/i;
  const blankAdvRe = /^(none|tbd|n\/?a|unassigned|null|undefined|-|—|not recorded)$/i;
  const noValRe = /^(n|no|false|0)$/i;

  const rosterByEmail = {};
  const orderedEmails = [];

  gsList.forEach(function (stu) {
    if (!stu) return;
    const em = String(stu.Email || stu.email || '').trim().toLowerCase();
    if (!em) return;
    const rawStatus = String(stu.Status || '').trim();
    const stUp = rawStatus.toUpperCase().replace(/\s+/g, '_');
    if (rawStatus && (excludedStatusRe.test(rawStatus) || excludedStatusRe.test(stUp.replace(/_/g, ' ')))) return;
    rosterByEmail[em] = {
      email: em,
      name: cleanMyGradText_(stu.Name || stu.Student_Name || ((stu.First_Name || '') + ' ' + (stu.Last_Name || '')) || em),
      status: rawStatus || 'ACTIVE',
      program: cleanMyGradText_(stu.Program || ''),
      entryQuarter: cleanMyGradText_(stu.Entry_Quarter || ''),
      uwDegrees: cleanMyGradText_(stu.UW_Degrees || ''),
      hasAdvisor: stu.Has_Advisor,
      advisorEmails: cleanMyGradText_(stu.Advisor_Emails || ''),
      chairEmail: cleanMyGradText_(stu.Chair_Email || ''),
      hasDocComm: stu.Has_Doc_Comm,
      docCommStatus: cleanMyGradText_(stu.Doc_Comm_Status || stu.Active_Doc_Comm_Status || ''),
      leaveEnds: cleanMyGradText_(stu.Leave_Ends || ''),
      mygradId: String(stu.MyGrad_ID || '').trim()
    };
    orderedEmails.push(em);
  });

  // Include non-merged incoming students who already have a @uw.edu email
  incList.forEach(function (inc) {
    if (!inc || String(inc.Merged_To_GradReview_At || '').trim()) return;
    const em = String(inc.Email_Or_Pending_ID || '').trim().toLowerCase();
    if (!em || em.indexOf('@') === -1 || rosterByEmail[em]) return;
    rosterByEmail[em] = {
      email: em,
      name: cleanMyGradText_(((inc.First_Name || '') + ' ' + (inc.Last_Name || '')).trim() || em),
      status: 'ACTIVE',
      program: cleanMyGradText_(inc.Program || ''),
      entryQuarter: cleanMyGradText_(inc.Entry_Quarter || ''),
      uwDegrees: '',
      hasAdvisor: '',
      advisorEmails: '',
      chairEmail: '',
      hasDocComm: '',
      docCommStatus: '',
      leaveEnds: '',
      mygradId: String(inc.MyGrad_ID || '').trim()
    };
    orderedEmails.push(em);
  });

  const refDate = (nowDate instanceof Date && !isNaN(nowDate.getTime()))
    ? nowDate
    : (cal.todayIso ? new Date(cal.todayIso + 'T12:00:00Z') : new Date());

  let activeCount = 0;
  let onLeaveCount = 0;
  let compliantCount = 0;
  let missingAdvisorOnlyCount = 0;
  let missingCommitteeOnlyCount = 0;
  let missingBothCount = 0;
  const flaggedStudents = [];
  const evaluatedMap = {};

  orderedEmails.forEach(function (em) {
    const base = rosterByEmail[em];
    const snap = snapByEmail[em] || null;
    const hasSnap = Boolean(snap && Object.keys(snap).length > 0);
    const leaveEnds = cleanMyGradText_((snap && snap.leaveEnds) || base.leaveEnds || '');
    const isOnLeave = onLeaveRe.test(base.status) || Boolean(leaveEnds && cal.todayIso && toIsoDateOrEmpty_(leaveEnds) >= cal.todayIso);
    if (isOnLeave) onLeaveCount++;
    else activeCount++;

    const program = cleanMyGradText_((snap && snap.degLevel) || base.program || '');
    const entryQuarter = cleanMyGradText_((snap && snap.entryQuarter) || base.entryQuarter || '');
    const uwDegrees = cleanMyGradText_((snap && snap.uwDegrees) || base.uwDegrees || '');
    const postMaInfo = classifyPostMaDoctoralStatus_(program, uwDegrees, entryQuarter, refDate);
    const yearsInProgram = postMaInfo.effectivePhdYears !== null ? postMaInfo.effectivePhdYears : estimateYearsInProgramForAudit_(entryQuarter, refDate);
    const mygradId = String(mygradIdByEmail[em] || base.mygradId || '').trim();
    const mygradDetailUrl = mygradId
      ? ('https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=' + encodeURIComponent(mygradId))
      : '';
    const mygradCommitteeUrl = mygradId
      ? ('https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/committee/index?id=' + encodeURIComponent(mygradId))
      : '';

    // 1. Missing Advisor/Chair check (all active & on-leave students; AE4: recorded advisor/Doc Chair name satisfies check even if MyGrad HasAdvisor="No")
    const snapHasAdv = hasSnap && snap.hasAdvisor !== undefined ? snap.hasAdvisor : undefined;
    const snapAdvChair = hasSnap && snap.advisorChair !== undefined ? cleanMyGradText_(snap.advisorChair) : '';
    const fallbackAdv = cleanMyGradText_(base.advisorEmails || base.chairEmail || '');
    const resolvedAdv = snapAdvChair || fallbackAdv;
    const hasRecordedAdvisorName = Boolean(resolvedAdv && !blankAdvRe.test(resolvedAdv));
    const advFlagIsYes = (snapHasAdv !== undefined
      ? (/^(y|yes|true|1)$/i.test(String(snapHasAdv).trim()) || snapHasAdv === true)
      : (/^(y|yes|true|1)$/i.test(String(base.hasAdvisor || '').trim()) || base.hasAdvisor === true));
    const missingAdvisor = !hasRecordedAdvisorName && !advFlagIsYes;

    // 2. Post-MA Missing Active Doctoral Committee (Wave AG5: PhD-track Anthro MA/MS or effective PhD Year 3+; excludes non-Anthro Master's & recent Arch Heritage MA < 2 yrs)
    const isPostMa = postMaInfo.isPostMa;
    const hasDocCommVal = (hasSnap && snap.hasDocComm !== undefined && String(snap.hasDocComm).trim() !== '')
      ? snap.hasDocComm
      : base.hasDocComm;
    const docCommStatusVal = cleanMyGradText_(
      (hasSnap && (snap.docCommStatus || snap.activeDocCommStatus)) || base.docCommStatus || ''
    );
    const hasDisbandedCommittee = isDisbandedCommitteeText_(hasDocCommVal, docCommStatusVal);
    const hasActiveCommittee = isActiveDoctoralCommittee_(hasDocCommVal, docCommStatusVal);
    const missingActiveCommittee = Boolean(isPostMa && !hasActiveCommittee);

    const gaps = [];
    if (missingAdvisor) gaps.push('Missing Advisor/Chair on MyGrad');
    if (missingActiveCommittee) {
      gaps.push(hasDisbandedCommittee
        ? 'Missing Active Doctoral Committee (prior committee disbanded/inactive)'
        : 'Missing Active Doctoral Committee (Post-MA PhD)');
    }

    const isFlagged = missingAdvisor || missingActiveCommittee;
    evaluatedMap[em] = {
      email: em,
      name: base.name,
      isFlagged: isFlagged,
      status: isOnLeave ? 'On Leave' : 'Active'
    };

    if (!isFlagged) {
      compliantCount++;
    } else {
      if (missingAdvisor && missingActiveCommittee) missingBothCount++;
      else if (missingAdvisor) missingAdvisorOnlyCount++;
      else missingCommitteeOnlyCount++;
      flaggedStudents.push({
        email: em,
        name: base.name,
        status: isOnLeave ? 'On Leave' : 'Active',
        isOnLeave: isOnLeave,
        program: program || 'PhD',
        entryQuarter: entryQuarter,
        yearsInProgram: yearsInProgram,
        isPostMa: isPostMa,
        mygradId: mygradId,
        mygradDetailUrl: mygradDetailUrl,
        mygradCommitteeUrl: mygradCommitteeUrl,
        missingAdvisor: missingAdvisor,
        missingActiveCommittee: missingActiveCommittee,
        hasDisbandedCommittee: hasDisbandedCommittee,
        gaps: gaps,
        gapSummary: gaps.join('; ')
      });
    }
  });

  flaggedStudents.sort(function (a, b) {
    const scoreA = (a.missingAdvisor && a.missingActiveCommittee) ? 0 : (a.missingAdvisor ? 1 : 2);
    const scoreB = (b.missingAdvisor && b.missingActiveCommittee) ? 0 : (b.missingAdvisor ? 1 : 2);
    if (scoreA !== scoreB) return scoreA - scoreB;
    return String(a.name || a.email).localeCompare(String(b.name || b.email));
  });

  const latestAudit = logList.length ? logList[0] : null;
  const resolvedSinceLastAudit = [];
  if (latestAudit && Array.isArray(latestAudit.flaggedStudents)) {
    latestAudit.flaggedStudents.forEach(function (prev) {
      const em = String((prev && (prev.email || prev)) || '').trim().toLowerCase();
      if (!em) return;
      const cur = evaluatedMap[em];
      if (cur && !cur.isFlagged) {
        resolvedSinceLastAudit.push({
          email: em,
          name: (prev && prev.name) || cur.name || em,
          previousGap: (prev && (prev.gapSummary || (Array.isArray(prev.gaps) ? prev.gaps.join('; ') : ''))) || ''
        });
      }
    });
  }

  const totalEvaluated = orderedEmails.length;
  const flaggedCount = flaggedStudents.length;
  const pct = totalEvaluated ? Math.round((compliantCount / totalEvaluated) * 100) : 0;
  const currentQuarterLabel = String(cal.quarterLabel || cal.quarterShort || '').trim() || 'Current Quarter';
  let suggestedDeadline = '';
  if (typeof QUARTER_END_DATES_ !== 'undefined' && QUARTER_END_DATES_ && currentQuarterLabel && QUARTER_END_DATES_[currentQuarterLabel]) {
    suggestedDeadline = QUARTER_END_DATES_[currentQuarterLabel];
  } else if (cal.quarterEndIso) {
    suggestedDeadline = String(cal.quarterEndIso).trim();
  }

  return {
    totalEvaluated: totalEvaluated,
    activeCount: activeCount,
    onLeaveCount: onLeaveCount,
    compliantCount: compliantCount,
    missingAdvisorOnlyCount: missingAdvisorOnlyCount,
    missingCommitteeOnlyCount: missingCommitteeOnlyCount,
    missingBothCount: missingBothCount,
    flaggedCount: flaggedCount,
    pct: pct,
    flaggedStudents: flaggedStudents,
    resolvedSinceLastAudit: resolvedSinceLastAudit,
    latestAudit: latestAudit,
    historyCount: logList.length,
    mygradSnapshotSyncedAt: latestSnapSyncedAt,
    noticeText: ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_,
    currentQuarterLabel: currentQuarterLabel,
    suggestedDeadline: suggestedDeadline
  };
}

/**
 * Admin-gated server endpoint to record that the A1 Advisor & Committee Audit
 * departmental notice was sent (Wave AD5). Persists to Settings.ADVISOR_COMMITTEE_AUDIT_LOG_JSON.
 */
function recordAdvisorCommitteeAuditNotice(payload) {
  const actor = assertAdmin_();
  const p = payload || {};
  const settings = getSettings_();
  const cycleId = String(p.cycleId || settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  const quarter = String(p.quarter || '').trim() || 'Current Quarter';
  const resolutionDeadline = toIsoDateOrEmpty_(p.resolutionDeadline) || String(p.resolutionDeadline || '').trim();
  const emailText = String(p.emailText || ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_).trim();
  const rawFlagged = Array.isArray(p.flaggedStudents) ? p.flaggedStudents : [];
  const compactFlagged = rawFlagged.map(function (s) {
    return {
      email: String((s && s.email) || '').trim().toLowerCase(),
      name: String((s && s.name) || '').trim(),
      gaps: Array.isArray(s && s.gaps) ? s.gaps.slice() : [],
      gapSummary: String((s && s.gapSummary) || '').trim()
    };
  }).filter(function (s) { return Boolean(s.email); });

  const nowIso = new Date().toISOString();
  const auditId = 'AUDIT-' + nowIso.slice(0, 10).replace(/-/g, '') + '-' + Math.floor(100 + Math.random() * 900);
  const entry = {
    auditId: auditId,
    cycleId: cycleId,
    quarter: quarter,
    sentAt: nowIso,
    resolutionDeadline: resolutionDeadline,
    sentBy: actor,
    totalEvaluated: Number(p.totalEvaluated || 0),
    flaggedCount: Number(p.flaggedCount !== undefined ? p.flaggedCount : compactFlagged.length),
    flaggedStudents: compactFlagged,
    emailText: emailText
  };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const existing = readAdvisorCommitteeAuditLogForLaunch_(getSettings_());
    const nextList = [entry].concat(existing).slice(0, 25);
    upsertSetting_(
      'ADVISOR_COMMITTEE_AUDIT_LOG_JSON',
      JSON.stringify(nextList),
      'Recorded A1 Advisor & Committee Audit departmental notices (Wave AD5)'
    );
    if (typeof invalidateSettingsCache_ === 'function') {
      invalidateSettingsCache_();
    } else if (typeof SETTINGS_CACHE_ !== 'undefined') {
      SETTINGS_CACHE_ = null;
    }
    SpreadsheetApp.flush();
    logAudit_('RECORD_ADVISOR_COMMITTEE_AUDIT', 'AdvisorCommitteeAudit', auditId, '', quarter + ' (' + entry.flaggedCount + ' flagged)', {
      actor: actor,
      cycleId: cycleId,
      resolutionDeadline: resolutionDeadline
    });
    return { ok: true, audit: entry, historyCount: nextList.length };
  } finally {
    lock.releaseLock();
  }
}

function buildGradReviewLinks_(settings) {
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const webApp = String(
    s.GRAD_REVIEW_WEB_APP_URL ||
    (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_WEB_APP_URL) ||
    'https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec'
  ).replace(/\/+$/, '');
  const ssId = String(s.GRAD_REVIEW_SPREADSHEET_ID || (typeof CONFIG !== 'undefined' ? CONFIG.GRAD_REVIEW_SPREADSHEET_ID : '') || '').trim();
  const readmeUrl = String(
    s.GRAD_REVIEW_README_URL ||
    (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_README_URL) ||
    'https://github.com/benmarwick/uw-anthro-web-helpers/tree/main/grad-students/grad-progress-review-workflow'
  ).trim();
  return {
    webAppUrl: webApp,
    rosterUrl: webApp ? (webApp + '?view=roster') : '',
    releaseUrl: webApp ? (webApp + '?view=release') : '',
    programUrl: webApp ? (webApp + '?view=program') : '',
    coordinatorUrl: webApp ? (webApp + '?view=coordinator') : '',
    homeUrl: webApp ? (webApp + '?view=advisor') : '',
    sheetUrl: ssId ? ('https://docs.google.com/spreadsheets/d/' + ssId + '/edit') : '',
    readmeUrl: readmeUrl
  };
}

/**
 * Pure aggregator for Annual TA Appointment Offers (TA-0, Wave AE1).
 * Delegates to AssignmentMailer.buildAnnualOfferCandidates_() when loaded,
 * with a standalone fallback so isolated LaunchService unit tests stay green.
 */
function buildLaunchAnnualOffersSummary_(assignments, annualOffers, cycleId) {
  const cid = String(cycleId || '').trim();
  const cidLower = cid.toLowerCase();
  const rawAsgs = Array.isArray(assignments) ? assignments : [];
  const rawAnnual = Array.isArray(annualOffers) ? annualOffers : [];
  const cycleAnnual = rawAnnual.filter(function (row) {
    if (!row) return false;
    const rowCid = String(row.Cycle_ID || '').trim().toLowerCase();
    return !cidLower || !rowCid || rowCid === cidLower;
  });

  function sortQuarters(list) {
    const order = { AU: 1, WI: 2, SP: 3, SU: 4 };
    const seen = {};
    const out = [];
    (list || []).forEach(function (q) {
      const clean = String(q || '').trim().toUpperCase();
      if (!clean || seen[clean]) return;
      seen[clean] = true;
      out.push(clean);
    });
    out.sort(function (a, b) {
      const oa = order[a.slice(0, 2)] || 9;
      const ob = order[b.slice(0, 2)] || 9;
      if (oa !== ob) return oa - ob;
      return a < b ? -1 : (a > b ? 1 : 0);
    });
    return out;
  }

  function splitQ(val) {
    if (Array.isArray(val)) return sortQuarters(val);
    return sortQuarters(String(val || '').split(/[,;\s]+/));
  }

  let candidates;
  if (typeof buildAnnualOfferCandidates_ === 'function') {
    candidates = buildAnnualOfferCandidates_(rawAsgs, cycleAnnual, cid) || [];
  } else {
    const byEmail = {};
    rawAsgs.forEach(function (a) {
      if (!a) return;
      const rowCid = String(a.Cycle_ID || '').trim().toLowerCase();
      if (cidLower && rowCid && rowCid !== cidLower) return;
      const st = String(a.Assignment_Status || '').toUpperCase().trim();
      if (st === 'DECLINED' || st === 'CANCELLED' || st === 'CANCELED') return;
      const em = String(a.TA_Email || '').trim().toLowerCase();
      if (!em) return;
      if (!byEmail[em]) {
        byEmail[em] = {
          studentEmail: em,
          studentName: String(a.TA_Name || '').trim() || em,
          offeredQuarters: [],
          guaranteedQuarters: [],
          assignmentCount: 0,
          offerStatus: 'NOT_SENT',
          annualOfferId: '',
          offerToken: '',
          sentAt: '',
          respondedAt: '',
          declineReason: '',
          studentNote: ''
        };
      }
      const rec = byEmail[em];
      if (!rec.studentName || rec.studentName === em) {
        rec.studentName = String(a.TA_Name || '').trim() || rec.studentName;
      }
      const q = String(a.Quarter || '').trim().toUpperCase();
      if (q) {
        rec.offeredQuarters.push(q);
        if (String(a.Guaranteed_Funding_Quarter || '').toUpperCase() === 'YES') {
          rec.guaranteedQuarters.push(q);
        }
      }
      rec.assignmentCount++;
    });

    cycleAnnual.forEach(function (ao) {
      const em = String(ao.Student_Email || ao.studentEmail || '').trim().toLowerCase();
      if (!em) return;
      const rowOffered = splitQ(ao.Offered_Quarters || ao.offeredQuarters);
      const rowGuar = splitQ(ao.Guaranteed_Funding_Quarters || ao.guaranteedQuarters);
      if (!byEmail[em]) {
        byEmail[em] = {
          studentEmail: em,
          studentName: String(ao.Student_Name || ao.studentName || '').trim() || em,
          offeredQuarters: rowOffered,
          guaranteedQuarters: rowGuar,
          assignmentCount: 0,
          offerStatus: String(ao.Offer_Status || ao.offerStatus || 'NOT_SENT').toUpperCase().trim() || 'NOT_SENT',
          annualOfferId: String(ao.Annual_Offer_ID || ao.annualOfferId || '').trim(),
          offerToken: String(ao.Offer_Token || ao.offerToken || '').trim(),
          sentAt: String(ao.Sent_At || ao.sentAt || '').trim(),
          respondedAt: String(ao.Responded_At || ao.respondedAt || '').trim(),
          declineReason: String(ao.Decline_Reason || ao.declineReason || '').trim(),
          studentNote: String(ao.Student_Note || ao.studentNote || '').trim()
        };
      } else {
        const rec = byEmail[em];
        if (!rec.offeredQuarters.length && rowOffered.length) rec.offeredQuarters = rowOffered;
        if (!rec.guaranteedQuarters.length && rowGuar.length) rec.guaranteedQuarters = rowGuar;
        rec.offerStatus = String(ao.Offer_Status || ao.offerStatus || rec.offerStatus || 'NOT_SENT').toUpperCase().trim() || 'NOT_SENT';
        rec.annualOfferId = String(ao.Annual_Offer_ID || ao.annualOfferId || '').trim();
        rec.offerToken = String(ao.Offer_Token || ao.offerToken || '').trim();
        rec.sentAt = String(ao.Sent_At || ao.sentAt || '').trim();
        rec.respondedAt = String(ao.Responded_At || ao.respondedAt || '').trim();
        rec.declineReason = String(ao.Decline_Reason || ao.declineReason || '').trim();
        rec.studentNote = String(ao.Student_Note || ao.studentNote || '').trim();
      }
    });

    candidates = Object.keys(byEmail).map(function (em) {
      const rec = byEmail[em];
      rec.offeredQuarters = sortQuarters(rec.offeredQuarters);
      rec.guaranteedQuarters = sortQuarters(rec.guaranteedQuarters);
      return rec;
    }).sort(function (a, b) {
      return String(a.studentName || a.studentEmail).localeCompare(String(b.studentName || b.studentEmail));
    });
  }

  let acceptedCount = 0;
  let sentCount = 0;
  let declinedCount = 0;
  let notSentCount = 0;
  candidates.forEach(function (c) {
    const st = String((c && c.offerStatus) || 'NOT_SENT').toUpperCase().trim();
    if (st === 'ACCEPTED') acceptedCount++;
    else if (st === 'OFFER_SENT') sentCount++;
    else if (st === 'DECLINED') declinedCount++;
    else notSentCount++;
  });

  return {
    cycleId: cid,
    hasAnnualRows: cycleAnnual.length > 0,
    totalStudents: candidates.length,
    acceptedCount: acceptedCount,
    sentCount: sentCount,
    declinedCount: declinedCount,
    notSentCount: notSentCount,
    candidates: candidates
  };
}

/**
 * Pure aggregator powering the workflow status strip, micro-sparklines,
 * 3-quarter small-multiple fill bars, and portal drilldown badges.
 */
function buildLaunchStageMetrics_(datasets) {
  const ds = datasets || {};
  const cycle = ds.cycle || {};
  const cycleId = String(cycle.Cycle_ID || CONFIG.ACTIVE_CYCLE_ID || '');
  const courses = (ds.courses || []).filter(function (c) {
    return String(c.Active).toUpperCase() !== 'FALSE' && String(c.Summer_Only).toUpperCase() !== 'TRUE';
  });
  const requests = (ds.facultyRequests || []).filter(function (r) {
    return !r.Cycle_ID || String(r.Cycle_ID) === cycleId;
  });

  // Stage 1: Faculty Review completion
  const reviewedCourseCodes = new Set();
  const pendingCourseCodes = new Set();
  requests.forEach(function (r) {
    const code = String(r.Course_Code || '').trim().toUpperCase();
    const st = String(r.Review_Status || '').toUpperCase().trim();
    if (!code) return;
    if (st === 'CONFIRMED' || st === 'APPROVED') reviewedCourseCodes.add(code);
    else if (st === 'PENDING') pendingCourseCodes.add(code);
  });
  const pendingFacultyCount = requests.filter(function (r) {
    return String(r.Review_Status || '').toUpperCase().trim() === 'PENDING';
  }).length;

  // Stage 2: Forecast Coverage
  const fcCov = ds.forecastCoverage || { checkedForecastCourses: 0, missingCourses: [], missingCriteria: [], allCovered: true };
  const fcMissingCount = (fcCov.missingCourses ? fcCov.missingCourses.length : 0) +
    (fcCov.missingCriteria ? fcCov.missingCriteria.length : 0);
  const fcCoveredCount = Math.max(0, Number(fcCov.checkedForecastCourses || 0) - fcMissingCount);

  // Stage 3: Student Applications & Funding Letter Verification (+ Q6 Ledger)
  const allApps = (ds.applications || []).filter(function (a) {
    return !a.Cycle_ID || String(a.Cycle_ID) === cycleId;
  });
  const submittedApps = allApps.filter(function (a) { return String(a.Status || '').toUpperCase() === 'SUBMITTED'; });
  const draftApps = allApps.filter(function (a) { return String(a.Status || '').toUpperCase() === 'DRAFT'; });

  let fundingVerifiedApps = 0;
  let fundingFlaggedApps = 0;
  let fundingClaimedApps = 0;
  submittedApps.forEach(function (a) {
    const claimed = ['Self_Funded_AU', 'Self_Funded_WI', 'Self_Funded_SP'].some(function (k) {
      return String(a[k] || '').toUpperCase() === 'YES';
    });
    const st = String(a.Funding_Verification_Status || '').toUpperCase().trim();
    if (claimed || st) {
      fundingClaimedApps++;
      if (st === 'GPC_VERIFIED' || st === 'AUTO_MATCHED') fundingVerifiedApps++;
      else if (st === 'MISMATCH' || st === 'NEEDS_REVIEW' || st === 'MISSING_LETTER') fundingFlaggedApps++;
    }
  });

  const ledgerRows = (ds.fundingLedger || []).filter(function (l) {
    return !l.Cycle_ID || String(l.Cycle_ID) === cycleId;
  });
  const ledgerVerified = ledgerRows.filter(function (l) {
    return String(l.Verification_Status || '').toUpperCase() === 'GPC_VERIFIED';
  }).length;
  const ledgerNeedsReview = ledgerRows.filter(function (l) {
    const st = String(l.Verification_Status || '').toUpperCase();
    return st === 'NEEDS_REVIEW' || st === 'AUTO_PARSED';
  }).length;

  // Stage 4 & 5: Guaranteed Funding Coverage & Offer Funnel (reusing analytics if supplied)
  const analytics = ds.analytics || null;
  const gCov = (analytics && analytics.guaranteedCoverage) || ds.guaranteedCoverage || {
    totalObligations: 0, coveredCount: 0, uncoveredCount: 0, doubleBookedCount: 0, allCovered: true, uncoveredItems: []
  };

  const assignments = (ds.assignments || []).filter(function (a) {
    return !a.Cycle_ID || String(a.Cycle_ID) === cycleId;
  });
  const funnel = (analytics && analytics.funnel) || (function () {
    const f = { PROPOSED: 0, READY_TO_NOTIFY: 0, OFFER_SENT: 0, CHANGE_SENT: 0, ACCEPTED: 0, DECLINED: 0, ACTIVE: 0, COMPLETED: 0 };
    assignments.forEach(function (a) {
      const st = String(a.Assignment_Status || 'PROPOSED').toUpperCase().trim();
      if (f[st] !== undefined) f[st]++;
    });
    return f;
  })();
  const acceptedOrActive = (funnel.ACCEPTED || 0) + (funnel.ACTIVE || 0) + (funnel.COMPLETED || 0);
  const offersOut = (funnel.OFFER_SENT || 0) + (funnel.CHANGE_SENT || 0);
  const totalOffersMade = acceptedOrActive + offersOut + (funnel.DECLINED || 0);

  // Stage 6: Job Description Sign-Offs
  const activeAssignments = assignments.filter(function (a) {
    const st = String(a.Assignment_Status || '').toUpperCase().trim();
    return ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE', 'COMPLETED'].indexOf(st) !== -1;
  });
  function launchQuarterNormKey_(rawQ) {
    const s = String(rawQ || '').trim().toUpperCase();
    if (!s) return '';
    const m = s.match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(\d{2,4})?$/);
    if (!m) return s;
    const p = m[1];
    const season = (p.indexOf('AU') === 0 || p.indexOf('FA') === 0) ? 'AU'
      : (p.indexOf('WI') === 0 ? 'WI' : (p.indexOf('SP') === 0 ? 'SP' : 'SU'));
    const yr = m[2] ? m[2].slice(-2) : '';
    return season + yr;
  }
  const cycleQuarterCodes = (function () {
    const defs = defaultCycleDatesFor_(cycleId);
    const list = [
      cycle.Quarter_AU || defs.quarterAu,
      cycle.Quarter_WI || defs.quarterWi,
      cycle.Quarter_SP || defs.quarterSp
    ].map(function (q) { return String(q || '').trim(); }).filter(Boolean);
    const seenQ = {};
    const out = [];
    list.forEach(function (q) {
      if (!seenQ[q]) { seenQ[q] = true; out.push(q); }
    });
    return out;
  })();

  // Wave AE1: Annual TA Appointment Offers (A6, TA-0) & Quarterly Course Notices (Q1, TA-1/TA-2)
  const annualSummary = buildLaunchAnnualOffersSummary_(assignments, ds.annualOffers || [], cycleId);
  const q1NotifiedStatuses = { OFFER_SENT: true, CHANGE_SENT: true, ACCEPTED: true, ACTIVE: true, COMPLETED: true };
  function isQ1CourseNotified(a) {
    const et = String((a && a.Last_Email_Type) || '').toUpperCase().trim();
    const st = String((a && a.Assignment_Status) || '').toUpperCase().trim();
    return et === 'TA-1' || et === 'TA-2' || Boolean(q1NotifiedStatuses[st]);
  }
  const q1PlannedAssignments = assignments.filter(function (a) {
    const st = String((a && a.Assignment_Status) || '').toUpperCase().trim();
    return st !== 'DECLINED' && st !== 'CANCELLED' && st !== 'CANCELED';
  });
  let q1NotifiedCount = 0;
  let q1ReadyCount = 0;
  let q1ProposedCount = 0;
  q1PlannedAssignments.forEach(function (a) {
    if (isQ1CourseNotified(a)) {
      q1NotifiedCount++;
    } else {
      const st = String(a.Assignment_Status || '').toUpperCase().trim();
      if (st === 'READY_TO_NOTIFY' || st === 'CHANGE_PENDING') q1ReadyCount++;
      else q1ProposedCount++;
    }
  });
  const q1TotalCount = q1PlannedAssignments.length;
  const q1UnsentCount = Math.max(0, q1TotalCount - q1NotifiedCount);
  const q1Pct = q1TotalCount ? Math.round((q1NotifiedCount / q1TotalCount) * 100) : 0;
  const q1ByQuarter = {};
  cycleQuarterCodes.forEach(function (qCode) {
    const qNorm = launchQuarterNormKey_(qCode);
    const qAsgs = q1PlannedAssignments.filter(function (a) { return launchQuarterNormKey_(a.Quarter) === qNorm; });
    let qSent = 0;
    let qReady = 0;
    let qProp = 0;
    const courseMap = {};
    qAsgs.forEach(function (a) {
      const notified = isQ1CourseNotified(a);
      const st = String(a.Assignment_Status || 'PROPOSED').toUpperCase().trim();
      if (notified) {
        qSent++;
      } else {
        if (st === 'READY_TO_NOTIFY' || st === 'CHANGE_PENDING') qReady++;
        else qProp++;
      }
      // Wave AZ-3a: Group Q1 course notices one row per course for the current-quarter table.
      const code = String(a.Course_Code || 'Unassigned').trim() || 'Unassigned';
      const cKey = code.toUpperCase().replace(/\s+/g, ' ');
      if (!courseMap[cKey]) {
        courseMap[cKey] = {
          courseCode: code,
          quarter: qCode,
          instructorName: '',
          instructorEmail: '',
          tas: [],
          notifiedCount: 0,
          readyCount: 0,
          totalCount: 0,
          lastSentAt: ''
        };
      }
      const cRec = courseMap[cKey];
      const instrName = String(a.Instructor_Name || '').trim();
      const instrEmail = String(a.Instructor_Email || '').trim();
      if (!cRec.instructorName && instrName) cRec.instructorName = instrName;
      if (!cRec.instructorEmail && instrEmail) cRec.instructorEmail = instrEmail;
      const taName = String(a.TA_Name || '').trim();
      const taEmail = String(a.TA_Email || '').trim().toLowerCase();
      cRec.tas.push({
        name: taName || taEmail || 'TBD',
        email: taEmail,
        status: st,
        notified: notified
      });
      cRec.totalCount++;
      if (notified) cRec.notifiedCount++;
      else if (st === 'READY_TO_NOTIFY' || st === 'CHANGE_PENDING') cRec.readyCount++;
      const sentIso = toIsoDateOrEmpty_(a.Last_Email_Sent_At);
      if (sentIso && sentIso > cRec.lastSentAt) cRec.lastSentAt = sentIso;
    });
    const qCourses = Object.keys(courseMap).map(function (k) {
      const c = courseMap[k];
      let cStatus = 'PROPOSED';
      if (c.totalCount > 0 && c.notifiedCount >= c.totalCount) cStatus = 'SENT';
      else if (c.notifiedCount > 0) cStatus = 'PARTIAL';
      else if (c.readyCount > 0) cStatus = 'READY_TO_NOTIFY';
      return {
        courseCode: c.courseCode,
        quarter: c.quarter,
        instructorName: c.instructorName,
        instructorEmail: c.instructorEmail,
        tas: c.tas,
        notifiedCount: c.notifiedCount,
        totalCount: c.totalCount,
        status: cStatus,
        lastSentAt: c.lastSentAt
      };
    }).sort(function (a, b) {
      return String(a.courseCode || '').localeCompare(String(b.courseCode || ''));
    });
    const qTot = qAsgs.length;
    const qPend = Math.max(0, qTot - qSent);
    const qP = qTot ? Math.round((qSent / qTot) * 100) : 0;
    q1ByQuarter[qCode] = {
      quarter: qCode,
      done: qSent,
      total: qTot,
      pending: qPend,
      readyToSend: qReady,
      proposed: qProp,
      pct: qP,
      courses: qCourses,
      detail: qSent + '/' + qTot + ' course notices sent' +
        (qReady ? (' · ' + qReady + ' ready to notify') : '') +
        (qProp ? (' · ' + qProp + ' proposed') : ''),
      bulletSvg: buildMetricBulletSvg_(qSent, qTot, {
        pending: qPend,
        alert: false,
        ariaLabel: 'Q1 Quarterly Course Notices (' + qCode + '): ' + qSent + ' of ' + qTot + ' (' + qP + '%)'
      })
    };
  });

  let jdCompleted = 0;
  let jdTaPending = 0;
  let jdInstrPending = 0;
  activeAssignments.forEach(function (a) {
    const js = String(a.Job_Desc_Status || '').toUpperCase().trim();
    if (js === 'COMPLETED' || js === 'SIGNED') jdCompleted++;
    else if (js === 'TA_REVIEW_PENDING') jdTaPending++;
    else jdInstrPending++;
  });
  const jdByQuarter = {};
  cycleQuarterCodes.forEach(function (qCode) {
    const qNorm = launchQuarterNormKey_(qCode);
    const qAsgs = activeAssignments.filter(function (a) { return launchQuarterNormKey_(a.Quarter) === qNorm; });
    let qDone = 0;
    let qTa = 0;
    let qInstr = 0;
    qAsgs.forEach(function (a) {
      const js = String(a.Job_Desc_Status || '').toUpperCase().trim();
      if (js === 'COMPLETED' || js === 'SIGNED') qDone++;
      else if (js === 'TA_REVIEW_PENDING') qTa++;
      else qInstr++;
    });
    const qTotal = qAsgs.length;
    const qPct = qTotal ? Math.round((qDone / qTotal) * 100) : 0;
    jdByQuarter[qCode] = {
      quarter: qCode,
      done: qDone,
      total: qTotal,
      pending: qTa,
      pct: qPct,
      detail: qDone + ' signed · ' + qTa + ' awaiting TA · ' + qInstr + ' awaiting instructor',
      bulletSvg: buildMetricBulletSvg_(qDone, qTotal, {
        pending: qTa,
        alert: false,
        ariaLabel: 'Q2 Job Descriptions (' + qCode + '): ' + qDone + ' of ' + qTotal + ' (' + qPct + '%)'
      })
    };
  });

  // Stage 7 (Wave S): Mid-Quarter TA Check-Ins
  const rawCheckIns = (ds.midQuarterCheckIns || []).filter(function (ci) {
    return !ci.Cycle_ID || String(ci.Cycle_ID).trim() === cycleId;
  });
  const mqRows = typeof buildMidQuarterSummaryRows_ === 'function'
    ? buildMidQuarterSummaryRows_(activeAssignments, rawCheckIns, '')
    : (function () {
        const byAid = {};
        rawCheckIns.forEach(function (ci) {
          const aid = String(ci.Assignment_ID || '').trim();
          if (aid) byAid[aid] = ci;
        });
        const out = activeAssignments.filter(function (a) {
          return Boolean(String(a.TA_Email || '').trim() || String(a.TA_Name || '').trim());
        }).map(function (a) {
          const ci = byAid[String(a.Assignment_ID || '').trim()] || null;
          const rawSt = ci ? String(ci.Status || '').trim().toUpperCase() : '';
          let st = 'NOT_SENT';
          if (rawSt === 'REVIEWED') st = 'REVIEWED';
          else if (rawSt === 'SUBMITTED' || (ci && String(ci.Submitted_At || '').trim())) st = 'SUBMITTED';
          else if (rawSt === 'INVITED' || (ci && (String(ci.Invited_At || '').trim() || String(ci.Token || '').trim()))) st = 'INVITED';
          return {
            quarter: String(a.Quarter || '').trim(),
            status: st
          };
        });
        return out;
      })();
  let mqSubmitted = 0;
  let mqReviewed = 0;
  let mqInvited = 0;
  let mqNotSent = 0;
  const mqPendingByQuarter = { ALL: 0 };
  [cycle.Quarter_AU, cycle.Quarter_WI, cycle.Quarter_SP].forEach(function (qLbl) {
    const qClean = String(qLbl || '').trim();
    if (qClean) mqPendingByQuarter[qClean] = 0;
  });
  mqRows.forEach(function (r) {
    const st = String(r.status || 'NOT_SENT').toUpperCase();
    if (st === 'REVIEWED') mqReviewed++;
    else if (st === 'SUBMITTED') mqSubmitted++;
    else if (st === 'INVITED') mqInvited++;
    else mqNotSent++;
    if (st !== 'SUBMITTED' && st !== 'REVIEWED') {
      mqPendingByQuarter.ALL++;
      const qClean = String(r.quarter || '').trim();
      if (qClean) {
        mqPendingByQuarter[qClean] = (mqPendingByQuarter[qClean] || 0) + 1;
      }
    }
  });
  const mqTotalActive = mqRows.length;
  const mqResponded = mqSubmitted + mqReviewed;
  const mqByQuarter = {};
  cycleQuarterCodes.forEach(function (qCode) {
    const qNorm = launchQuarterNormKey_(qCode);
    const qRows = mqRows.filter(function (r) { return launchQuarterNormKey_(r.quarter) === qNorm; });
    let qRev = 0;
    let qSub = 0;
    let qInv = 0;
    let qNot = 0;
    qRows.forEach(function (r) {
      const st = String(r.status || 'NOT_SENT').toUpperCase();
      if (st === 'REVIEWED') qRev++;
      else if (st === 'SUBMITTED') qSub++;
      else if (st === 'INVITED') qInv++;
      else qNot++;
    });
    const qTotal = qRows.length;
    const qResp = qRev + qSub;
    const qPct = qTotal ? Math.round((qResp / qTotal) * 100) : 0;
    mqByQuarter[qCode] = {
      quarter: qCode,
      done: qResp,
      total: qTotal,
      pending: qInv,
      pct: qPct,
      detail: qResp + ' responded (' + qRev + ' reviewed, ' + qSub + ' awaiting review) · ' + qInv + ' invited · ' + qNot + ' not sent',
      bulletSvg: buildMetricBulletSvg_(qResp, qTotal, {
        pending: qInv,
        alert: false,
        ariaLabel: 'Q3 Mid-Quarter Check-In (' + qCode + '): ' + qResp + ' of ' + qTotal + ' (' + qPct + '%)'
      })
    };
  });

  // Stage 8: Synced TA Evaluations & Weekly Timesheets (+ per-quarter summary for Wave J3)
  let evalCompleted = 0;
  let timesheetUploaded = 0;
  let evalStarted = 0;
  const evalQuarterSummary = {};
  activeAssignments.forEach(function (a) {
    const es = String(a.Eval_Status || '').toUpperCase().trim();
    const tsUp = String(a.Eval_Timesheet_Uploaded || '').toUpperCase() === 'YES';
    if (es === 'COMPLETED') evalCompleted++;
    if (es && es !== 'NOT_STARTED') evalStarted++;
    if (tsUp) timesheetUploaded++;

    const qKey = String(a.Quarter || '').trim().toUpperCase();
    if (qKey) {
      if (!evalQuarterSummary[qKey]) {
        evalQuarterSummary[qKey] = {
          quarter: qKey,
          activeAssignments: 0,
          evalCompleted: 0,
          evalStarted: 0,
          timesheetUploaded: 0,
          readyToPush: 0
        };
      }
      const bucket = evalQuarterSummary[qKey];
      bucket.activeAssignments++;
      if (es === 'COMPLETED') bucket.evalCompleted++;
      if (es && es !== 'NOT_STARTED') bucket.evalStarted++;
      if (tsUp) bucket.timesheetUploaded++;
      if (!es || es === 'NOT_STARTED') bucket.readyToPush++;
    }
  });

  const reminderLogs = (ds.emailLog || []).filter(function (e) {
    return String(e.Template_Code || '').toUpperCase() === 'TS-REMINDER' &&
      String(e.Status || '').toUpperCase() === 'SENT';
  });
  let lastReminderAt = '';
  reminderLogs.forEach(function (e) {
    const ts = String(e.Timestamp || '');
    if (ts > lastReminderAt) lastReminderAt = ts;
  });

  // 14-day cadence sparklines
  const faculty14d = buildDailyCadence_(requests.map(function (r) { return r.Submitted_At; }), 14, ds.nowDate);
  const applications14d = buildDailyCadence_(submittedApps.map(function (a) { return a.Submitted_At || a.Updated_At; }), 14, ds.nowDate);

  // 3-quarter small multiples (from analytics.courseFill)
  const qMap = {};
  ((analytics && analytics.courseFill) || []).forEach(function (cf) {
    const q = String(cf.quarter || 'Unknown').trim();
    if (!qMap[q]) qMap[q] = { quarter: q, needed: 0, filled: 0, gap: 0 };
    qMap[q].needed += Number(cf.slotsNeeded || 0);
    qMap[q].filled += Number(cf.filled || 0);
    qMap[q].gap += Math.max(0, Number(cf.gap || 0));
  });
  const quarterFill = Object.keys(qMap).map(function (k) { return qMap[k]; });

  const snapsForCycle = (ds.cycleSnapshots || []).filter(function (s) {
    return String(s.Cycle_ID || '').trim() === cycleId;
  });
  const latestSnapVer = snapsForCycle.length ? String(snapsForCycle[snapsForCycle.length - 1].Version_Label || '').trim() : '';
  const rawPubVer = String(cycle.Published_Version || '').trim();
  const effectivePubVer = (rawPubVer && rawPubVer !== 'v0.0') ? rawPubVer : (latestSnapVer || rawPubVer || 'v0.0');
  const isPublished = Boolean((effectivePubVer && effectivePubVer !== 'v0.0') || snapsForCycle.length > 0);

  const stageTooltips = {
    advisorCommitteeAudit: 'A1 (GPC): Audits all active and on-leave graduate students on MyGrad to verify every student has an advisor/chair and every post-MA PhD student (UW MA/MS on record or Year 3+) has an active doctoral committee (excluding disbanded committees).',
    facultyReview: 'A3 (Faculty & GPC): Instructors review current Part II course descriptions and TA eligibility criteria on the Faculty Course Update page, confirming no changes or proposing edits and new courses. Completes once faculty updates are reviewed or the ASE Document for the academic year is published.',
    forecastCoverage: 'A4 (GPC): Cross-checks the Curriculum Forecast (TA needs) against active Part II courses and standardized criteria, then merges Part I + Part II to publish the official ASE Document. Any forecasted course without specific ASE criteria remains open to all eligible students. Completes as soon as the ASE Document is published.',
    applicationsAndFunding: 'A5 (Graduate Students & GPC): Graduate students submit TA applications, subfield criteria checkboxes, availability, and guaranteed funding offer letters (read automatically and checked against the multi-year funding ledger). Completes once applications are submitted and funding letters are verified.',
    guaranteedCoverage: 'A6 (GPC): Runs ASE Part I Sections C/D ranking and checks that every verified guaranteed-funding obligation has an active TA placement (no uncovered or double-booked funded quarters). Completes once all funded obligations are placed and offers begin going out.',
    offerYield: 'A6 (GPC & TAs): Sends annual TA appointment offers (TA-0) informing graduate students of their offered TA quarters for the academic year (without course or instructor names) and tracks acceptances and guaranteed funding coverage.',
    quarterlyCourseNotices: 'Q1 (GPC, TAs & Instructors): Sends course-specific quarterly assignment emails (TA-1 initial / TA-2 change) naming the course, quarter, and instructor (CC instructor) with an auto-created private weekly TA timesheet copy before each quarter begins.',
    jobDescriptions: 'Q2 (Instructors & TAs): After a TA confirms an offer and receives a quarterly course notice, the instructor receives a dedicated Job Description form (30-item UW Anthropology duty checklist) to complete before classes start, followed by TA countersignature and archived PDF delivery to agp-advisor@uw.edu. Completes once all active TAs have signed job descriptions.',
    annualGradReview: 'A7 (Students, Advisors & GPC): Annual Graduate Student Progress Review across Student self-report, Advisor evaluation, Program/GPC review, Student response, and archived signed PDF in the Graduate Review app.',
    midQuarterCheckIn: 'Q3 (TAs & GPC): Midway through each quarter, active TAs receive a personal link to the confidential Mid-Quarter TA Check-In form to report what is going well, what could be improved, and confirm or upload their weekly hours timesheet. Responses stay private with the GPC and appear on the Workbench and Student Profile.',
    courseFeedback: 'Q4 (Instructors & GPC): Quarterly Instructor Feedback on Graduate Students in Courses via the Graduate Review app (MyGrad enrollment import, instructor feedback form, GPC review and release, and synthesis record).',
    evaluationsAndTimesheets: 'Q5 (GPC, Instructors & TAs): Confirmed assignments push to the TA Evaluation app, syncing completed signed evaluations and archived timesheets back here. Completes once evaluations are signed for active quarters.'
  };

  const stages = [
    {
      key: 'facultyReview',
      step: '1',
      label: 'Faculty Course Review',
      tooltip: stageTooltips.facultyReview,
      done: reviewedCourseCodes.size,
      total: courses.length,
      pending: pendingCourseCodes.size,
      pct: courses.length ? Math.round((reviewedCourseCodes.size / courses.length) * 100) : 0,
      detail: pendingFacultyCount + ' pending review',
      alert: false,
      view: 'curation'
    },
    {
      key: 'forecastCoverage',
      step: '2',
      label: 'Curate & Publish ASE Document',
      tooltip: stageTooltips.forecastCoverage,
      done: fcCoveredCount,
      total: Number(fcCov.checkedForecastCourses || 0),
      pending: 0,
      pct: fcCov.checkedForecastCourses ? Math.round((fcCoveredCount / fcCov.checkedForecastCourses) * 100) : 100,
      detail: isPublished
        ? ('Published ' + effectivePubVer + (fcMissingCount ? (' · ' + fcMissingCount + ' open-eligibility course(s) without ASE criteria') : ' · all forecast courses mapped'))
        : (fcMissingCount ? (fcMissingCount + ' course/criteria gap(s)') : 'All forecasted courses mapped'),
      alert: !isPublished && fcMissingCount > 0,
      isPublished: isPublished,
      publishedVersion: effectivePubVer,
      view: 'curation'
    },
    {
      key: 'applicationsAndFunding',
      step: '3',
      label: 'Applications & Funding Verification',
      tooltip: stageTooltips.applicationsAndFunding,
      done: fundingClaimedApps ? fundingVerifiedApps : submittedApps.length,
      total: fundingClaimedApps ? fundingClaimedApps : (submittedApps.length + draftApps.length),
      pending: draftApps.length,
      pct: fundingClaimedApps
        ? Math.round((fundingVerifiedApps / fundingClaimedApps) * 100)
        : (submittedApps.length + draftApps.length ? Math.round((submittedApps.length / (submittedApps.length + draftApps.length)) * 100) : 0),
      detail: submittedApps.length + ' submitted, ' + draftApps.length + ' draft' +
        (fundingFlaggedApps ? '; ' + fundingFlaggedApps + ' letter(s) need review' : '') +
        (ledgerRows.length ? '; ledger: ' + ledgerVerified + '/' + ledgerRows.length + ' verified' : ''),
      alert: fundingFlaggedApps > 0 || ledgerNeedsReview > 0,
      view: 'workbench',
      submittedCount: submittedApps.length,
      draftCount: draftApps.length,
      fundingVerifiedApps: fundingVerifiedApps,
      fundingFlaggedApps: fundingFlaggedApps,
      ledgerVerified: ledgerVerified,
      ledgerNeedsReview: ledgerNeedsReview,
      ledgerTotal: ledgerRows.length
    },
    {
      key: 'guaranteedCoverage',
      step: '4',
      label: 'Guaranteed-Funding Coverage',
      tooltip: stageTooltips.guaranteedCoverage,
      done: Number(gCov.coveredCount || 0),
      total: Number(gCov.totalObligations || 0),
      pending: 0,
      pct: gCov.totalObligations ? Math.round((gCov.coveredCount / gCov.totalObligations) * 100) : 100,
      detail: gCov.allCovered
        ? 'All funded obligations covered'
        : (gCov.uncoveredCount + ' uncovered' +
            ((gCov.doubleBookedCount || 0) > 0 ? (', ' + gCov.doubleBookedCount + ' double-booked') : '') +
            ((gCov.missingApplicationCount || 0) > 0 ? (', ' + gCov.missingApplicationCount + ' missing application(s)') : '')),
      alert: !gCov.allCovered,
      view: 'workbench'
    },
    {
      key: 'offerYield',
      step: '5',
      label: 'TA Offer Acceptance Yield',
      tooltip: stageTooltips.offerYield,
      done: acceptedOrActive,
      total: totalOffersMade || assignments.length,
      pending: offersOut,
      pct: totalOffersMade ? Math.round((acceptedOrActive / totalOffersMade) * 100) : 0,
      detail: acceptedOrActive + ' accepted, ' + offersOut + ' pending, ' + (funnel.DECLINED || 0) + ' declined',
      alert: (funnel.DECLINED || 0) > 0,
      view: 'workbench'
    },
    {
      key: 'jobDescriptions',
      step: '6',
      label: 'Job Description Sign-Offs',
      tooltip: stageTooltips.jobDescriptions,
      done: jdCompleted,
      total: activeAssignments.length,
      pending: jdTaPending,
      pct: activeAssignments.length ? Math.round((jdCompleted / activeAssignments.length) * 100) : 0,
      detail: jdCompleted + ' signed, ' + jdTaPending + ' awaiting TA, ' + jdInstrPending + ' awaiting instructor',
      alert: false,
      view: 'workbench'
    },
    {
      key: 'evaluationsAndTimesheets',
      step: '7',
      label: 'TA Evaluations & Timesheets',
      tooltip: stageTooltips.evaluationsAndTimesheets,
      done: evalCompleted,
      total: activeAssignments.length,
      pending: Math.max(0, evalStarted - evalCompleted),
      pct: activeAssignments.length ? Math.round((evalCompleted / activeAssignments.length) * 100) : 0,
      detail: timesheetUploaded + '/' + activeAssignments.length + ' timesheets archived',
      alert: false,
      view: 'workbench',
      timesheetUploaded: timesheetUploaded,
      evalQuarterSummary: evalQuarterSummary
    }
  ];

  stages.forEach(function (st) {
    st.bulletSvg = buildMetricBulletSvg_(st.done, st.total, {
      pending: st.pending,
      alert: st.alert,
      ariaLabel: st.label + ': ' + st.done + ' of ' + st.total + ' (' + st.pct + '%)'
    });
  });

  const quarterFillWithSvgs = quarterFill.map(function (q) {
    return Object.assign({}, q, {
      bulletSvg: buildMetricBulletSvg_(q.filled, q.needed, {
        width: 58,
        height: 9,
        alert: q.gap > 0,
        ariaLabel: q.quarter + ': ' + q.filled + ' of ' + q.needed + ' slots filled'
      })
    });
  });

  const totalNeededSlots = quarterFill.reduce(function (a, q) { return a + Number(q.needed || 0); }, 0);
  const totalFilledSlots = quarterFill.reduce(function (a, q) { return a + Number(q.filled || 0); }, 0);
  const totalGapSlots = quarterFill.reduce(function (a, q) { return a + Math.max(0, Number(q.gap || 0)); }, 0);
  const qFillPct = totalNeededSlots ? Math.round((totalFilledSlots / totalNeededSlots) * 100) : 100;
  const qFillDetail = quarterFill.length
    ? quarterFill.map(function (q) { return q.quarter + ' ' + q.filled + '/' + q.needed; }).join(' · ')
    : 'No active forecast rows loaded';

  // Wave G7 / H6: Live Status Monitors (outside the numbered workflow task table)
  const monitors = [
    {
      key: 'guaranteedCoverage',
      label: 'Guaranteed-Funding Coverage',
      done: Number(gCov.coveredCount || 0),
      total: Number(gCov.totalObligations || 0),
      pct: gCov.totalObligations ? Math.round((gCov.coveredCount / gCov.totalObligations) * 100) : 100,
      detail: gCov.allCovered
        ? 'All funded obligations covered'
        : (gCov.uncoveredCount + ' uncovered' +
            ((gCov.doubleBookedCount || 0) > 0 ? (', ' + gCov.doubleBookedCount + ' double-booked') : '') +
            ((gCov.missingApplicationCount || 0) > 0 ? (', ' + gCov.missingApplicationCount + ' missing app') : '')),
      alert: !gCov.allCovered,
      view: 'workbench',
      actionLabel: 'Open Workbench',
      tooltip: 'Live monitor: checks that every verified guaranteed-funding quarter has an active TA placement with zero double-bookings or missing applications.',
      bulletSvg: buildMetricBulletSvg_(gCov.coveredCount || 0, gCov.totalObligations || 0, {
        width: 180,
        height: 14,
        alert: !gCov.allCovered,
        ariaLabel: 'Guaranteed-Funding Coverage: ' + (gCov.coveredCount || 0) + ' of ' + (gCov.totalObligations || 0)
      })
    },
    {
      key: 'offerYield',
      label: 'TA Offer Acceptance Yield',
      done: acceptedOrActive,
      total: totalOffersMade || assignments.length,
      pending: offersOut,
      declined: funnel.DECLINED || 0,
      pct: totalOffersMade ? Math.round((acceptedOrActive / totalOffersMade) * 100) : 0,
      detail: acceptedOrActive + ' accepted · ' + offersOut + ' pending · ' + (funnel.DECLINED || 0) + ' declined',
      alert: (funnel.DECLINED || 0) > 0,
      view: 'workbench',
      actionLabel: 'Review Offers',
      tooltip: 'Live monitor: tracks confirmed TA offers, pending responses, and declined offers needing backfill on the Workbench.',
      bulletSvg: buildMetricBulletSvg_(acceptedOrActive, totalOffersMade || assignments.length, {
        width: 180,
        height: 14,
        pending: offersOut,
        alert: (funnel.DECLINED || 0) > 0,
        ariaLabel: 'TA Offer Acceptance Yield: ' + acceptedOrActive + ' accepted of ' + (totalOffersMade || assignments.length)
      })
    },
    {
      key: 'quarterFill',
      label: 'Quarterly TA Slot Fill',
      done: totalFilledSlots,
      total: totalNeededSlots,
      gap: totalGapSlots,
      pct: qFillPct,
      detail: qFillDetail,
      alert: totalGapSlots > 0,
      view: 'workbench',
      actionLabel: 'Staff Open Slots',
      tooltip: 'Live monitor: quarterly TA staffing progress across Autumn, Winter, and Spring compared against Curriculum Forecast needs.',
      quarters: quarterFillWithSvgs,
      bulletSvg: buildMetricBulletSvg_(totalFilledSlots, totalNeededSlots, {
        width: 180,
        height: 14,
        alert: totalGapSlots > 0,
        ariaLabel: 'Quarterly TA Slot Fill: ' + totalFilledSlots + ' of ' + totalNeededSlots + ' slots filled'
      })
    }
  ];

  // Wave G7 & G8 + Wave S + Wave Z: Actionable Core Workflow Tasks (10 tasks: A1-A6 Annual + Q1-Q4 Quarterly)
  const gradReviewMetrics = (ds.gradReview && ds.gradReview.annualReview && ds.gradReview.courseFeedback)
    ? ds.gradReview
    : buildGradReviewLaunchMetrics_(ds.gradReviewData || {}, cycle);
  const ar = gradReviewMetrics.annualReview || { total: 0, completed: 0, programPending: 0, advisorPending: 0, studentPending: 0, responsePending: 0, escalated: 0, recordsReleased: 0 };
  const arPending = Math.max(0, Number(ar.total || 0) - Number(ar.completed || 0));
  const arAdvisorOrStudent = Number(ar.advisorPending || 0) + Number(ar.studentPending || 0) + Number(ar.responsePending || 0);
  const arPct = ar.total ? Math.round((ar.completed / ar.total) * 100) : 0;

  const cf = gradReviewMetrics.courseFeedback || { requestsTotal: 0, requestsSubmitted: 0, requestsPending: 0, commentsTotal: 0, commentsReleased: 0, followupFlags: 0, byQuarter: {} };
  const cfPct = cf.requestsTotal ? Math.round((cf.requestsSubmitted / cf.requestsTotal) * 100) : 0;
  const cfByQuarter = {};
  cycleQuarterCodes.forEach(function (qCode) {
    const qCf = (cf.byQuarter && cf.byQuarter[qCode]) || { quarter: qCode, requestsTotal: 0, requestsSubmitted: 0, requestsPending: 0, commentsTotal: 0, commentsReleased: 0, followupFlags: 0, due: '', release: '' };
    const qTot = Number(qCf.requestsTotal || 0);
    const qDone = Number(qCf.requestsSubmitted || 0);
    const qPend = Number(qCf.requestsPending || 0);
    const qPct = qTot ? Math.round((qDone / qTot) * 100) : 0;
    const qDetail = qDone + '/' + qTot + ' forms submitted · ' + Number(qCf.commentsReleased || 0) + '/' + Number(qCf.commentsTotal || 0) + ' comments released' +
      (Number(qCf.followupFlags || 0) ? (' · ' + qCf.followupFlags + ' follow-up flag(s)') : '');
    cfByQuarter[qCode] = {
      quarter: qCode,
      done: qDone,
      total: qTot,
      pending: qPend,
      pct: qPct,
      detail: qDetail,
      commentsTotal: Number(qCf.commentsTotal || 0),
      commentsReleased: Number(qCf.commentsReleased || 0),
      followupFlags: Number(qCf.followupFlags || 0),
      due: String(qCf.due || ''),
      release: String(qCf.release || ''),
      bulletSvg: buildMetricBulletSvg_(qDone, qTot, {
        pending: qPend,
        alert: false,
        ariaLabel: 'Q4 Course Feedback (' + qCode + '): ' + qDone + ' of ' + qTot + ' (' + qPct + '%)'
      })
    };
  });
  const rosterData = ds.roster || {};
  const tpData = ds.transcriptPrefill || {};
  const rosterActiveCount = Number(rosterData.gradReviewActiveCount || 0);
  const incomingCount = Number(rosterData.incomingCount !== undefined ? rosterData.incomingCount : (ds.incomingStudents ? ds.incomingStudents.length : 0));
  const mygradIdCount = Number(tpData.mygradIdSyncedCount || 0);
  const prefillStuCount = Number(tpData.studentCount || 0);
  const hasCycleDates = Boolean(cycle.Contract_Start_AU || cycle.Faculty_Review_Open || cycle.App_Open_Date);
  const step0ReadyCount = (hasCycleDates ? 1 : 0) +
    ((rosterActiveCount > 0 || incomingCount > 0) ? 1 : 0) +
    ((mygradIdCount > 0 || prefillStuCount > 0) ? 1 : 0) +
    (ledgerRows.length > 0 ? 1 : 0);

  const unreviewedCourses = Math.max(0, courses.length - reviewedCourseCodes.size - pendingCourseCodes.size);
  const proposedOrReady = (funnel.PROPOSED || 0) + (funnel.READY_TO_NOTIFY || 0);
  const offersSentOrAccepted = acceptedOrActive + offersOut;
  const rankOfferTotal = totalNeededSlots || assignments.length;
  const evalInProgress = Math.max(0, evalStarted - evalCompleted);
  const evalNotStarted = Math.max(0, activeAssignments.length - evalStarted);
  const evalByQuarter = {};
  cycleQuarterCodes.forEach(function (qCode) {
    const qNorm = launchQuarterNormKey_(qCode);
    const qAsgs = activeAssignments.filter(function (a) { return launchQuarterNormKey_(a.Quarter) === qNorm; });
    let qEvalDone = 0;
    let qEvalStart = 0;
    let qTsUp = 0;
    qAsgs.forEach(function (a) {
      const es = String(a.Eval_Status || '').toUpperCase().trim();
      if (es === 'COMPLETED') qEvalDone++;
      if (es && es !== 'NOT_STARTED') qEvalStart++;
      if (String(a.Eval_Timesheet_Uploaded || '').toUpperCase() === 'YES') qTsUp++;
    });
    const qTotal = qAsgs.length;
    const qPend = Math.max(0, qEvalStart - qEvalDone);
    const qPct = qTotal ? Math.round((qEvalDone / qTotal) * 100) : 0;
    evalByQuarter[qCode] = {
      quarter: qCode,
      done: qEvalDone,
      total: qTotal,
      pending: qPend,
      pct: qPct,
      detail: qTsUp + '/' + qTotal + ' timesheets archived · ' + qEvalDone + '/' + qTotal + ' evals signed',
      bulletSvg: buildMetricBulletSvg_(qEvalDone, qTotal, {
        pending: qPend,
        alert: false,
        ariaLabel: 'Q5 Evaluations & Timesheets (' + qCode + '): ' + qEvalDone + ' of ' + qTotal + ' (' + qPct + '%)'
      })
    };
  });

  const advisorAuditObj = (ds.advisorAudit && typeof ds.advisorAudit === 'object' && ds.advisorAudit.totalEvaluated !== undefined)
    ? ds.advisorAudit
    : buildAdvisorCommitteeAudit_(
        (ds.gradReviewData && ds.gradReviewData.students) || ds.gradStudents || [],
        ds.transcriptPrefillRows || [],
        ds.incomingStudents || [],
        ds.advisorAuditLog || [],
        ds.academicCalendar || null
      );
  const advTotal = Number(advisorAuditObj.totalEvaluated || 0);
  const advCompliant = Number(advisorAuditObj.compliantCount || 0);
  const advFlagged = Number(advisorAuditObj.flaggedCount || 0);
  const advPct = Number(advisorAuditObj.pct || 0);
  const advDetail = advTotal > 0
    ? (advFlagged === 0
        ? ('All ' + advTotal + ' active/on-leave student(s) compliant on MyGrad')
        : (advFlagged + ' flagged (' + Number(advisorAuditObj.missingAdvisorOnlyCount || 0) + ' advisor, ' + Number(advisorAuditObj.missingCommitteeOnlyCount || 0) + ' committee, ' + Number(advisorAuditObj.missingBothCount || 0) + ' both) · ' + advCompliant + '/' + advTotal + ' compliant'))
    : 'Sync continuing student roster from MyGrad in A2 to run audit';

  const tasks = [
    {
      key: 'advisorCommitteeAudit',
      step: '1',
      cadence: 'annual',
      cadenceCode: 'A1',
      prerequisite: 'Needs a continuing student roster to read. A2 syncs the roster from MyGrad.',
      label: 'Advisor & Committee Audit',
      tooltip: stageTooltips.advisorCommitteeAudit,
      description: 'Checks all active and on-leave graduate students against MyGrad snapshots to confirm every student has a registered faculty advisor/chair and every post-MA PhD student (UW MA/MS on record or Year 3+ PhD) has an active Doctoral Supervisory Committee (excluding disbanded committees). Generates the copy-ready departmental email notice and links directly to UW Policy 3.7 documentation.',
      completionCriteria: 'Complete once all active and on-leave graduate students have a registered advisor/chair and all post-MA PhD students have an active doctoral committee on MyGrad.',
      done: advCompliant,
      total: advTotal,
      pending: advFlagged,
      pct: advPct,
      detail: advDetail,
      alert: advFlagged > 0,
      view: 'launch',
      primaryActionLabel: 'Expand Audit Panel',
      flaggedCount: advFlagged,
      totalEvaluated: advTotal,
      breakdown: {
        totalEvaluated: advTotal,
        activeCount: Number(advisorAuditObj.activeCount || 0),
        onLeaveCount: Number(advisorAuditObj.onLeaveCount || 0),
        compliantCount: advCompliant,
        missingAdvisorOnlyCount: Number(advisorAuditObj.missingAdvisorOnlyCount || 0),
        missingCommitteeOnlyCount: Number(advisorAuditObj.missingCommitteeOnlyCount || 0),
        missingBothCount: Number(advisorAuditObj.missingBothCount || 0),
        flaggedCount: advFlagged
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Compliant', value: advCompliant, color: '#1B5E38', showZero: true },
        { label: 'Missing Advisor', value: Number(advisorAuditObj.missingAdvisorOnlyCount || 0), color: '#85754D', showZero: true },
        { label: 'Missing Committee', value: Number(advisorAuditObj.missingCommitteeOnlyCount || 0), color: '#4B2E83', showZero: true },
        { label: 'Missing Both', value: Number(advisorAuditObj.missingBothCount || 0), color: '#991B1B', showZero: false }
      ], { total: Math.max(1, advTotal), ariaLabel: 'Advisor & Committee Audit: ' + advCompliant + ' compliant, ' + advFlagged + ' flagged of ' + advTotal })
    },
    {
      key: 'prepareCycle',
      step: '2',
      cadence: 'annual',
      cadenceCode: 'A2',
      prerequisite: '',
      label: 'Prepare Year, Roster & Pre-Fill',
      tooltip: 'A2 (GPC): Confirm the academic year dates and contract starts, verify continuing and incoming graduate student rosters, sync MyGrad IDs and transcript eligibility pre-fill, and read earlier funding offer letters.',
      description: 'Set the academic year dates, confirm active and newly admitted graduate students, run the MyGrad ID sync and optional transcript eligibility pre-fill, and read earlier funding offer letters before opening the faculty and student pages.',
      completionCriteria: 'Complete once the academic year dates are confirmed, continuing and incoming rosters are checked, MyGrad IDs are synced and the funding ledger has rows. If later tasks start first, this task reads "Moved on" and has no tick.',
      done: step0ReadyCount,
      total: 4,
      pending: 0,
      pct: Math.round((step0ReadyCount / 4) * 100),
      detail: (rosterActiveCount ? (rosterActiveCount + ' active roster') : (incomingCount + ' incoming')) +
        ' · ' + mygradIdCount + ' MyGrad IDs · ' + ledgerRows.length + ' ledger rows',
      alert: false,
      view: 'launch',
      primaryActionLabel: 'Expand Prep Panel',
      breakdown: {
        hasCycleDates: hasCycleDates,
        rosterActiveCount: rosterActiveCount,
        incomingCount: incomingCount,
        mygradIdCount: mygradIdCount,
        prefillStuCount: prefillStuCount,
        ledgerTotal: ledgerRows.length
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Dates Ready', value: hasCycleDates ? 1 : 0, color: '#4B2E83', showZero: true },
        { label: 'Roster Checked', value: (rosterActiveCount > 0 || incomingCount > 0) ? 1 : 0, color: '#1B5E38', showZero: true },
        { label: 'MyGrad Synced', value: (mygradIdCount > 0 || prefillStuCount > 0) ? 1 : 0, color: '#85754D', showZero: true },
        { label: 'Funding Ledger', value: ledgerRows.length > 0 ? 1 : 0, color: '#B7A57A', showZero: true }
      ], { total: 4, ariaLabel: 'A2 readiness: ' + step0ReadyCount + ' of 4 prep checks ready' })
    },
    {
      key: 'facultyReview',
      step: '3',
      cadence: 'annual',
      cadenceCode: 'A3',
      prerequisite: 'Needs the faculty update due date, which is saved with the academic year dates in A2.',
      label: 'Collect Faculty Course Updates',
      tooltip: stageTooltips.facultyReview,
      description: 'Instructors review current Part II course descriptions and TA eligibility criteria on the Faculty Course Update page, confirming no changes or proposing edits and new courses for the coming academic year.',
      completionCriteria: 'Complete once every active course is confirmed and no faculty request is waiting for review. If the ASE Document is published first, this task reads "Moved on" and has no tick.',
      done: reviewedCourseCodes.size,
      total: courses.length,
      pending: pendingCourseCodes.size,
      pct: courses.length ? Math.round((reviewedCourseCodes.size / courses.length) * 100) : 0,
      detail: reviewedCourseCodes.size + ' confirmed · ' + pendingFacultyCount + ' pending review · ' + unreviewedCourses + ' unreviewed',
      alert: false,
      view: 'curation',
      primaryActionLabel: 'Review Faculty Updates',
      breakdown: {
        confirmed: reviewedCourseCodes.size,
        pending: pendingCourseCodes.size,
        unreviewed: unreviewedCourses,
        totalCourses: courses.length
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Confirmed', value: reviewedCourseCodes.size, color: '#1B5E38', showZero: true },
        { label: 'Pending Review', value: pendingCourseCodes.size, color: '#85754D', showZero: true },
        { label: 'Unreviewed', value: unreviewedCourses, color: '#D1D5DB', showZero: true }
      ], { total: courses.length, ariaLabel: 'Faculty course review: ' + reviewedCourseCodes.size + ' confirmed, ' + pendingCourseCodes.size + ' pending, ' + unreviewedCourses + ' unreviewed' })
    },
    {
      key: 'forecastCoverage',
      step: '4',
      cadence: 'annual',
      cadenceCode: 'A4',
      prerequisite: 'Review every faculty request waiting in A3 before publishing. A course with no reply from faculty does not hold publishing back.',
      label: 'Curate & Publish ASE Document',
      tooltip: stageTooltips.forecastCoverage,
      description: 'Cross-check the Curriculum Forecast against active Part II courses and standardized criteria in the ASE Document Editor, then merge Part I and Part II to publish the official ASE Document. Courses without ASE criteria remain open to all eligible graduate students.',
      completionCriteria: 'Complete as soon as the official ASE Document for the academic year is published.',
      done: fcCoveredCount,
      total: Number(fcCov.checkedForecastCourses || 0),
      pending: 0,
      pct: fcCov.checkedForecastCourses ? Math.round((fcCoveredCount / fcCov.checkedForecastCourses) * 100) : 100,
      detail: isPublished
        ? ('Published ' + effectivePubVer + (fcMissingCount ? (' · ' + fcMissingCount + ' open-eligibility course(s) without ASE criteria') : ' · all forecast courses mapped'))
        : (fcMissingCount ? (fcMissingCount + ' course/criteria gap(s)') : 'All forecasted courses mapped'),
      alert: !isPublished && fcMissingCount > 0,
      isPublished: isPublished,
      publishedVersion: effectivePubVer,
      view: 'curation',
      primaryActionLabel: 'Open ASE Document Editor',
      breakdown: {
        mappedCourses: fcCoveredCount,
        openEligibilityCourses: fcMissingCount,
        checkedForecastCourses: Number(fcCov.checkedForecastCourses || 0),
        isPublished: isPublished,
        publishedVersion: effectivePubVer
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Mapped ASE Courses', value: fcCoveredCount, color: '#4B2E83', showZero: true },
        { label: 'Open-Eligibility Courses', value: fcMissingCount, color: '#B7A57A', showZero: true }
      ], { total: Number(fcCov.checkedForecastCourses || 0), ariaLabel: 'Forecast mapping: ' + fcCoveredCount + ' mapped ASE courses, ' + fcMissingCount + ' open-eligibility courses' })
    },
    {
      key: 'applicationsAndFunding',
      step: '5',
      cadence: 'annual',
      cadenceCode: 'A5',
      prerequisite: 'Needs the ASE Document to be published (A4): students read it before they apply.',
      label: 'Collect Student Applications & Verify Funding',
      tooltip: stageTooltips.applicationsAndFunding,
      description: 'Graduate students submit TA applications, subfield eligibility checkboxes, availability, CVs, and guaranteed funding offer letters. Funding letters are read automatically and checked against the multi-year funding ledger.',
      completionCriteria: 'Complete once student applications are submitted and all claimed funding letters and ledger items are verified.',
      done: fundingClaimedApps ? fundingVerifiedApps : submittedApps.length,
      total: fundingClaimedApps ? fundingClaimedApps : (submittedApps.length + draftApps.length),
      pending: draftApps.length,
      pct: fundingClaimedApps
        ? Math.round((fundingVerifiedApps / fundingClaimedApps) * 100)
        : (submittedApps.length + draftApps.length ? Math.round((submittedApps.length / (submittedApps.length + draftApps.length)) * 100) : 0),
      detail: submittedApps.length + ' submitted, ' + draftApps.length + ' draft' +
        (fundingFlaggedApps ? '; ' + fundingFlaggedApps + ' letter(s) need review' : '') +
        (ledgerRows.length ? '; ledger: ' + ledgerVerified + '/' + ledgerRows.length + ' verified' : ''),
      alert: fundingFlaggedApps > 0 || ledgerNeedsReview > 0,
      view: 'workbench',
      primaryActionLabel: 'Review Applications & Funding',
      submittedCount: submittedApps.length,
      draftCount: draftApps.length,
      fundingVerifiedApps: fundingVerifiedApps,
      fundingFlaggedApps: fundingFlaggedApps,
      ledgerVerified: ledgerVerified,
      ledgerNeedsReview: ledgerNeedsReview,
      ledgerTotal: ledgerRows.length,
      breakdown: {
        submitted: submittedApps.length,
        draft: draftApps.length,
        fundingVerifiedApps: fundingVerifiedApps,
        fundingFlaggedApps: fundingFlaggedApps,
        ledgerVerified: ledgerVerified,
        ledgerNeedsReview: ledgerNeedsReview,
        ledgerTotal: ledgerRows.length
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Submitted Verified', value: fundingClaimedApps ? fundingVerifiedApps : submittedApps.length, color: '#1B5E38', showZero: true },
        { label: 'Needs Funding Review', value: fundingFlaggedApps + ledgerNeedsReview, color: '#85754D', showZero: true },
        { label: 'Drafts', value: draftApps.length, color: '#B7A57A', showZero: true }
      ], { total: Math.max(1, submittedApps.length + draftApps.length + ledgerNeedsReview), ariaLabel: 'Applications and funding: ' + submittedApps.length + ' submitted, ' + draftApps.length + ' drafts, ' + (fundingFlaggedApps + ledgerNeedsReview) + ' needing review' })
    },
    {
      key: 'rankAndSendOffers',
      step: '6',
      cadence: 'annual',
      cadenceCode: 'A6',
      prerequisite: 'Needs at least one submitted application (A5). Check the funding letters before ranking.',
      label: 'Rank, Review & Send Annual TA Offers',
      tooltip: 'A6 (GPC & TAs): Run ASE Part I Sections C/D ranking, inspect guaranteed funding coverage and course staffing on the Workbench, and send Annual TA Appointment Offers (TA-0) informing students of their offered TA quarters for the coming year (without course or instructor names; specific quarterly course notices run in Q1).',
      description: 'Run the ASE Part I Sections C/D ranking, resolve guaranteed-funding or staffing gaps in the Workbench, and send Annual TA Appointment Offers listing each student\'s offered TA quarters for the academic year without course or instructor names. Specific quarterly course and instructor notices are sent separately in task Q1.',
      completionCriteria: 'Complete once guaranteed funding obligations are covered and all annual TA appointment offers are sent and accepted (or all active TA offers are confirmed).',
      done: annualSummary.hasAnnualRows ? annualSummary.acceptedCount : acceptedOrActive,
      total: annualSummary.hasAnnualRows ? annualSummary.totalStudents : rankOfferTotal,
      pending: annualSummary.hasAnnualRows ? (annualSummary.sentCount + annualSummary.notSentCount) : (offersOut + proposedOrReady),
      pct: annualSummary.hasAnnualRows
        ? (annualSummary.totalStudents ? Math.round((annualSummary.acceptedCount / annualSummary.totalStudents) * 100) : 0)
        : (rankOfferTotal ? Math.round((acceptedOrActive / rankOfferTotal) * 100) : 0),
      detail: annualSummary.hasAnnualRows
        ? (annualSummary.acceptedCount + ' accepted · ' + annualSummary.sentCount + ' sent · ' + annualSummary.notSentCount + ' not sent' +
            (annualSummary.declinedCount ? (' · ' + annualSummary.declinedCount + ' declined') : '') +
            (!gCov.allCovered ? (' · ' + gCov.uncoveredCount + ' funded uncovered') : ''))
        : (acceptedOrActive + ' accepted · ' + offersOut + ' sent · ' + proposedOrReady + ' proposed/ready' +
            ((funnel.DECLINED || 0) ? (' · ' + funnel.DECLINED + ' declined') : '') +
            (!gCov.allCovered ? (' · ' + gCov.uncoveredCount + ' funded uncovered') : '')),
      alert: annualSummary.hasAnnualRows
        ? (!gCov.allCovered || annualSummary.declinedCount > 0)
        : (!gCov.allCovered || (funnel.DECLINED || 0) > 0),
      view: 'workbench',
      primaryActionLabel: 'Open Workbench',
      acceptedCount: acceptedOrActive,
      offersOutCount: offersOut,
      proposedOrReadyCount: proposedOrReady,
      declinedCount: funnel.DECLINED || 0,
      annualSummary: annualSummary,
      breakdown: {
        accepted: acceptedOrActive,
        offersOut: offersOut,
        proposedOrReady: proposedOrReady,
        declined: funnel.DECLINED || 0,
        offersSentOrAccepted: offersSentOrAccepted,
        uncoveredFunded: Number(gCov.uncoveredCount || 0),
        hasAnnualRows: annualSummary.hasAnnualRows,
        annualTotalStudents: annualSummary.totalStudents,
        annualAccepted: annualSummary.acceptedCount,
        annualSent: annualSummary.sentCount,
        annualNotSent: annualSummary.notSentCount,
        annualDeclined: annualSummary.declinedCount
      },
      detailSvg: annualSummary.hasAnnualRows
        ? buildMetricStackedBarSvg_([
            { label: 'Annual Accepted', value: annualSummary.acceptedCount, color: '#1B5E38', showZero: true },
            { label: 'Annual Offer Sent', value: annualSummary.sentCount, color: '#4B2E83', showZero: true },
            { label: 'Not Sent', value: annualSummary.notSentCount, color: '#B7A57A', showZero: true },
            { label: 'Declined', value: annualSummary.declinedCount, color: '#6B7280', showZero: false }
          ], { total: Math.max(1, annualSummary.totalStudents), ariaLabel: 'Annual TA offers: ' + annualSummary.acceptedCount + ' accepted, ' + annualSummary.sentCount + ' sent, ' + annualSummary.notSentCount + ' not sent, ' + annualSummary.declinedCount + ' declined' })
        : buildMetricStackedBarSvg_([
            { label: 'Accepted / Active', value: acceptedOrActive, color: '#1B5E38', showZero: true },
            { label: 'Offer Sent', value: offersOut, color: '#4B2E83', showZero: true },
            { label: 'Proposed / Ready', value: proposedOrReady, color: '#B7A57A', showZero: true },
            { label: 'Declined', value: funnel.DECLINED || 0, color: '#6B7280', showZero: false }
          ], { total: Math.max(1, acceptedOrActive + offersOut + proposedOrReady + (funnel.DECLINED || 0)), ariaLabel: 'Offers and staffing: ' + acceptedOrActive + ' accepted, ' + offersOut + ' sent, ' + proposedOrReady + ' proposed or ready, ' + (funnel.DECLINED || 0) + ' declined' })
    },
    {
      key: 'annualGradReview',
      step: '7',
      cadence: 'annual',
      cadenceCode: 'A7',
      prerequisite: 'Runs in the Graduate Review app each spring. Needs the student roster there to be up to date.',
      label: 'Annual Review of Graduate Students',
      tooltip: stageTooltips.annualGradReview,
      description: 'Runs in the Graduate Review app each Spring: students submit annual self-reports, advisors complete evaluations, the GPC completes the program review on the Annual Review page, students acknowledge or respond, and signed PDFs are archived.',
      completionCriteria: 'Complete once all active graduate student annual reviews for the academic year are completed and feedback records released.',
      done: Number(ar.completed || 0),
      total: Number(ar.total || 0),
      pending: arPending,
      pct: arPct,
      detail: ar.total
        ? (ar.completed + ' completed · ' + ar.programPending + ' program stage · ' + arAdvisorOrStudent + ' advisor/student' + (ar.escalated ? (' · ' + ar.escalated + ' escalated') : ''))
        : 'No annual review records yet for ' + (gradReviewMetrics.cycleYear || cycleId),
      alert: Number(ar.escalated || 0) > 0,
      view: 'grad-review-annual',
      primaryActionLabel: 'Open Annual Review',
      breakdown: ar,
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Completed', value: Number(ar.completed || 0), color: '#1B5E38', showZero: true },
        { label: 'Program Stage', value: Number(ar.programPending || 0), color: '#4B2E83', showZero: true },
        { label: 'Advisor / Student', value: arAdvisorOrStudent, color: '#85754D', showZero: true },
        { label: 'Escalated', value: Number(ar.escalated || 0), color: '#991B1B', showZero: false }
      ], { total: Math.max(1, Number(ar.total || 0)), ariaLabel: 'Annual Review of Graduate Students: ' + ar.completed + ' completed, ' + ar.programPending + ' program stage, ' + arAdvisorOrStudent + ' advisor or student, ' + ar.escalated + ' escalated' })
    },
    {
      key: 'quarterlyCourseNotices',
      step: '8',
      cadence: 'quarterly',
      cadenceCode: 'Q1',
      prerequisite: 'Needs course assignments, which the ranking in A6 creates.',
      byQuarter: q1ByQuarter,
      label: 'Notify TAs & Instructors of Quarterly Course Assignments',
      tooltip: stageTooltips.quarterlyCourseNotices,
      description: 'Before each quarter begins, send the course notice emails from the Workbench notifying each TA and course instructor (CC instructor) of the exact course, schedule, and auto-created private weekly TA timesheet copy.',
      completionCriteria: 'Complete once all planned and active TA assignments have received quarterly course and instructor notices.',
      done: q1NotifiedCount,
      total: q1TotalCount,
      pending: q1UnsentCount,
      pct: q1Pct,
      detail: q1TotalCount
        ? (q1NotifiedCount + '/' + q1TotalCount + ' course notices sent' +
            (q1ReadyCount ? (' · ' + q1ReadyCount + ' ready to notify') : '') +
            (q1ProposedCount ? (' · ' + q1ProposedCount + ' proposed') : ''))
        : 'No planned TA course assignments yet for ' + cycleId,
      alert: false,
      view: 'workbench',
      primaryActionLabel: 'Send Q1 Course Notices',
      breakdown: {
        notified: q1NotifiedCount,
        readyToSend: q1ReadyCount,
        proposed: q1ProposedCount,
        unsent: q1UnsentCount,
        totalPlanned: q1TotalCount
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Course Notice Sent', value: q1NotifiedCount, color: '#1B5E38', showZero: true },
        { label: 'Ready to Notify', value: q1ReadyCount, color: '#4B2E83', showZero: true },
        { label: 'Proposed', value: q1ProposedCount, color: '#B7A57A', showZero: true }
      ], { total: Math.max(1, q1TotalCount), ariaLabel: 'Quarterly course notices: ' + q1NotifiedCount + ' sent, ' + q1ReadyCount + ' ready to notify, ' + q1ProposedCount + ' proposed' })
    },
    {
      key: 'jobDescriptions',
      step: '9',
      cadence: 'quarterly',
      cadenceCode: 'Q2',
      prerequisite: 'Needs at least one course notice sent (Q1): the instructor gets the job description link once the notice is sent and the TA accepts.',
      byQuarter: jdByQuarter,
      label: 'Complete Start-of-Quarter TA Job Descriptions',
      tooltip: stageTooltips.jobDescriptions,
      description: 'After a TA confirms an offer, the course instructor automatically receives a dedicated link to the 30-item UW Anthropology TA Job Description form to complete before the first day of class, followed by TA countersignature and archived PDF delivery to agp-advisor@uw.edu.',
      completionCriteria: 'Complete once all confirmed and active TA assignments have countersigned Job Description PDFs.',
      done: jdCompleted,
      total: activeAssignments.length,
      pending: jdTaPending,
      pct: activeAssignments.length ? Math.round((jdCompleted / activeAssignments.length) * 100) : 0,
      detail: jdCompleted + ' signed · ' + jdTaPending + ' awaiting TA · ' + jdInstrPending + ' awaiting instructor',
      alert: false,
      view: 'workbench',
      primaryActionLabel: 'Track Job Descriptions',
      breakdown: {
        signed: jdCompleted,
        awaitingTa: jdTaPending,
        awaitingInstructor: jdInstrPending,
        totalActive: activeAssignments.length
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Signed PDF', value: jdCompleted, color: '#1B5E38', showZero: true },
        { label: 'Awaiting TA', value: jdTaPending, color: '#85754D', showZero: true },
        { label: 'Awaiting Instructor', value: jdInstrPending, color: '#D1D5DB', showZero: true }
      ], { total: activeAssignments.length, ariaLabel: 'Job descriptions: ' + jdCompleted + ' signed, ' + jdTaPending + ' awaiting TA, ' + jdInstrPending + ' awaiting instructor' })
    },
    {
      key: 'midQuarterCheckIn',
      step: '10',
      cadence: 'quarterly',
      cadenceCode: 'Q3',
      prerequisite: 'Needs at least one course notice sent (Q1): only TAs with a current course assignment are invited.',
      byQuarter: mqByQuarter,
      label: 'Mid-Quarter Check-In',
      tooltip: stageTooltips.midQuarterCheckIn,
      description: 'Send confidential mid-quarter check-in invites to active TAs so they can share what is going well, flag any support needs, and confirm their linked Google Sheet weekly timesheet (or upload a timesheet file). Review responses and record private GPC notes on the Workbench.',
      completionCriteria: 'Complete once all active TAs for the quarter have submitted their Mid-Quarter TA Check-In and timesheet confirmation.',
      done: mqResponded,
      total: mqTotalActive,
      pending: mqInvited,
      pct: mqTotalActive ? Math.round((mqResponded / mqTotalActive) * 100) : 0,
      detail: mqResponded + ' responded (' + mqReviewed + ' reviewed, ' + mqSubmitted + ' awaiting review) · ' + mqInvited + ' invited · ' + mqNotSent + ' not sent',
      alert: false,
      view: 'workbench',
      primaryActionLabel: 'View Mid-Quarter Check-Ins',
      submittedCount: mqSubmitted,
      reviewedCount: mqReviewed,
      invitedCount: mqInvited,
      notSentCount: mqNotSent,
      totalActive: mqTotalActive,
      breakdown: {
        submittedCount: mqSubmitted,
        reviewedCount: mqReviewed,
        invitedCount: mqInvited,
        notSentCount: mqNotSent,
        totalActive: mqTotalActive,
        pendingByQuarter: mqPendingByQuarter
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Reviewed', value: mqReviewed, color: '#1B5E38', showZero: true },
        { label: 'Submitted', value: mqSubmitted, color: '#4B2E83', showZero: true },
        { label: 'Invited', value: mqInvited, color: '#85754D', showZero: true },
        { label: 'Not Sent', value: mqNotSent, color: '#D1D5DB', showZero: true }
      ], { total: Math.max(1, mqTotalActive), ariaLabel: 'Mid-Quarter Check-Ins: ' + mqReviewed + ' reviewed, ' + mqSubmitted + ' submitted, ' + mqInvited + ' invited, ' + mqNotSent + ' not sent' })
    },
    {
      key: 'courseFeedback',
      step: '11',
      cadence: 'quarterly',
      cadenceCode: 'Q4',
      prerequisite: 'Runs in the Graduate Review app. Needs the quarter\'s registrations imported on its Roster page.',
      byQuarter: cfByQuarter,
      label: 'Instructor Feedback on Graduate Students in Courses',
      tooltip: stageTooltips.courseFeedback,
      description: 'Runs each quarter in the Graduate Review app: import MyGrad enrollments, launch instructor feedback forms, review and release comments to students, and archive synthesis records.',
      completionCriteria: 'Complete once instructor course feedback forms for active quarters are submitted and reviewed and released by the Graduate Program Coordinator.',
      done: Number(cf.requestsSubmitted || 0),
      total: Number(cf.requestsTotal || 0),
      pending: Number(cf.requestsPending || 0),
      pct: cfPct,
      detail: cf.requestsTotal
        ? (cf.requestsSubmitted + '/' + cf.requestsTotal + ' forms submitted · ' + cf.commentsReleased + '/' + cf.commentsTotal + ' comments released' + (cf.followupFlags ? (' · ' + cf.followupFlags + ' follow-up flag(s)') : ''))
        : 'No quarterly course feedback requests yet for ' + (typeof uwShellYearName_ === 'function' ? uwShellYearName_(cycleId) : cycleId),
      alert: false,
      view: 'grad-review-feedback',
      primaryActionLabel: 'Open Release',
      breakdown: cf,
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Submitted', value: Number(cf.requestsSubmitted || 0), color: '#1B5E38', showZero: true },
        { label: 'Pending', value: Number(cf.requestsPending || 0), color: '#85754D', showZero: true },
        { label: 'Released Comments', value: Number(cf.commentsReleased || 0), color: '#4B2E83', showZero: true }
      ], { total: Math.max(1, Number(cf.requestsTotal || 0)), ariaLabel: 'Course feedback: ' + cf.requestsSubmitted + ' submitted, ' + cf.requestsPending + ' pending, ' + cf.commentsReleased + ' released comments' })
    },
    {
      key: 'evaluationsAndTimesheets',
      step: '12',
      cadence: 'quarterly',
      cadenceCode: 'Q5',
      byQuarter: evalByQuarter,
      prerequisite: 'Needs at least one course notice sent (Q1): only confirmed assignments are sent to the TA Evaluation app.',
      label: 'TA Evaluations',
      tooltip: stageTooltips.evaluationsAndTimesheets,
      description: 'Confirmed assignments push to the TA Evaluation app, syncing completed evaluations and archived timesheets back here.',
      completionCriteria: 'Complete once active-quarter timesheets are archived and end-of-quarter TA evaluations are signed.',
      done: evalCompleted,
      total: activeAssignments.length,
      pending: evalInProgress,
      pct: activeAssignments.length ? Math.round((evalCompleted / activeAssignments.length) * 100) : 0,
      detail: timesheetUploaded + '/' + activeAssignments.length + ' timesheets archived',
      alert: false,
      view: 'workbench',
      primaryActionLabel: 'Sync TA Evaluations',
      timesheetUploaded: timesheetUploaded,
      evalQuarterSummary: evalQuarterSummary,
      breakdown: {
        evalCompleted: evalCompleted,
        evalInProgress: evalInProgress,
        evalNotStarted: evalNotStarted,
        timesheetUploaded: timesheetUploaded,
        totalActive: activeAssignments.length
      },
      detailSvg: buildMetricStackedBarSvg_([
        { label: 'Eval Signed', value: evalCompleted, color: '#1B5E38', showZero: true },
        { label: 'Eval In Progress', value: evalInProgress, color: '#85754D', showZero: true },
        { label: 'Timesheet Archived', value: timesheetUploaded, color: '#4B2E83', showZero: true },
        { label: 'Not Started', value: evalNotStarted, color: '#D1D5DB', showZero: false }
      ], { total: Math.max(1, activeAssignments.length), ariaLabel: 'Evaluations and timesheets: ' + evalCompleted + ' evaluations signed, ' + evalInProgress + ' in progress, ' + timesheetUploaded + ' timesheets archived' })
    }
  ];

  tasks.forEach(function (tk) {
    tk.bulletSvg = buildMetricBulletSvg_(tk.done, tk.total, {
      pending: tk.pending,
      alert: tk.alert,
      ariaLabel: (tk.cadenceCode || ('Step ' + tk.step)) + ' ' + tk.label + ': ' + tk.done + ' of ' + tk.total + ' (' + tk.pct + '%)'
    });
  });

  return {
    cycleId: cycleId,
    stages: stages,
    monitors: monitors,
    tasks: tasks,
    annualOffers: annualSummary,
    evalQuarterSummary: evalQuarterSummary,
    cadence: {
      faculty14d: faculty14d,
      applications14d: applications14d,
      facultySparkSvg: buildMetricSparklineSvg_(faculty14d, { ariaLabel: 'Faculty updates over last 14 days' }),
      applicationsSparkSvg: buildMetricSparklineSvg_(applications14d, { ariaLabel: 'Student applications over last 14 days' })
    },
    quarterFill: quarterFillWithSvgs,
    drilldownBadges: {
      'ase-doc': String(cycle.Published_Version || 'v0.0'),
      'faculty-update': pendingFacultyCount + ' pending',
      'curation': fcMissingCount ? (fcMissingCount + ' gap(s)') : 'Coverage OK',
      'apply': submittedApps.length + ' submitted',
      'mid-quarter-checkin': mqResponded + '/' + mqTotalActive + ' responded',
      'workbench': gCov.allCovered ? 'Funding OK' : (gCov.uncoveredCount + ' uncovered'),
      'selftest': '6-stage check'
    }
  };
}

const UW_ACADEMIC_CALENDAR_URL_ = 'https://www.washington.edu/students/reg/calendar.html';

const LAUNCH_FALLBACK_QUARTER_CALENDAR_ = {
  WIN2026: ['2026-01-05', '2026-03-13', '2026-03-20'],
  SPR2026: ['2026-03-30', '2026-06-05', '2026-06-12'],
  SUM2026: ['2026-06-22', '2026-08-21', '2026-08-21'],
  AUT2026: ['2026-09-30', '2026-12-11', '2026-12-18'],
  WIN2027: ['2027-01-04', '2027-03-12', '2027-03-19'],
  SPR2027: ['2027-03-29', '2027-06-04', '2027-06-11'],
  SUM2027: ['2027-06-21', '2027-08-20', '2027-08-20'],
  AUT2027: ['2027-09-29', '2027-12-10', '2027-12-17'],
  WIN2028: ['2028-01-03', '2028-03-10', '2028-03-17'],
  SPR2028: ['2028-03-27', '2028-06-02', '2028-06-09'],
  SUM2028: ['2028-06-20', '2028-08-18', '2028-08-18'],
  AUT2028: ['2028-09-27', '2028-12-08', '2028-12-15'],
  WIN2029: ['2029-01-03', '2029-03-09', '2029-03-16'],
  SPR2029: ['2029-03-26', '2029-06-01', '2029-06-08']
};

const LAUNCH_FALLBACK_BOOKMARKLET_URLS_ = {
  installGuide: 'https://github.com/benmarwick/uw-anthro-web-helpers#how-to-install-a-bookmarklet',
  mygradTableAudit: 'https://github.com/benmarwick/uw-anthro-web-helpers#mygrad-table-audit-bookmarklet',
  timeScheduleSections: 'https://github.com/benmarwick/uw-anthro-web-helpers#time-schedule-sections-bookmarklet'
};

function calIsoToUtcMs_(iso) {
  const p = String(iso || '').slice(0, 10).split('-').map(Number);
  if (p.length !== 3 || isNaN(p[0]) || isNaN(p[1]) || isNaN(p[2])) return NaN;
  return Date.UTC(p[0], p[1] - 1, p[2]);
}

function calUtcMsToIso_(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function calAddDays_(iso, days) {
  return calUtcMsToIso_(calIsoToUtcMs_(iso) + Number(days || 0) * 86400000);
}

function calMondayOfWeek_(iso) {
  const ms = calIsoToUtcMs_(iso);
  const dow = new Date(ms).getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const offsetToMon = dow === 0 ? -6 : (1 - dow);
  return calUtcMsToIso_(ms + offsetToMon * 86400000);
}

function calNormalizeQuarterCode4_(raw) {
  const s = String(raw || '').trim().toUpperCase();
  const m = s.match(/^(AUTUMN|AUT|AU|FALL|WINTER|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\s*(\d{2,4})$/);
  if (!m) return '';
  const p = /^(AUT|AU|FA)/.test(m[1]) ? 'AUT'
    : (/^WI/.test(m[1]) ? 'WIN' : (/^SP/.test(m[1]) ? 'SPR' : 'SUM'));
  const yr = m[2].length === 2 ? ('20' + m[2]) : m[2];
  return p + yr;
}

function calTodayPacificIso_(todayIso) {
  if (todayIso) return String(todayIso).trim().slice(0, 10);
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    try {
      return Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
    } catch (e) {}
  }
  return new Date().toISOString().slice(0, 10);
}

/**
 * Pure UW Registrar academic calendar calculator (Wave J3 & J4).
 * Computes the active UW quarter, year, week of quarter (anchored to Monday of
 * Week 1), finals week, end-of-quarter TA evaluation launch window, and whether
 * the current quarter matches the active cycle.
 */
function computeAcademicQuarterStatus_(todayIso, cycle) {
  const today = calTodayPacificIso_(todayIso);
  const cyc = cycle || {};
  const table = (typeof UW_QUARTER_CALENDAR_ !== 'undefined' && UW_QUARTER_CALENDAR_)
    ? UW_QUARTER_CALENDAR_
    : LAUNCH_FALLBACK_QUARTER_CALENDAR_;
  const qFullNames = { AUT: 'Autumn', WIN: 'Winter', SPR: 'Spring', SUM: 'Summer' };

  const entries = Object.keys(table).map(function (code) {
    const arr = table[code];
    const m = code.match(/^(AUT|WIN|SPR|SUM)(\d{4})$/);
    if (!m || !Array.isArray(arr) || arr.length < 3) return null;
    return {
      quarterCode: code,
      prefix: m[1],
      year: parseInt(m[2], 10),
      quarterShort: m[1] + m[2].slice(-2),
      quarterName: qFullNames[m[1]] || m[1],
      label: (qFullNames[m[1]] || m[1]) + ' ' + m[2],
      instructionBegins: arr[0],
      lastDayOfInstruction: arr[1],
      finalsEnd: arr[2]
    };
  }).filter(Boolean).sort(function (a, b) {
    return a.instructionBegins < b.instructionBegins ? -1 : (a.instructionBegins > b.instructionBegins ? 1 : 0);
  });

  function resolveCycleMatch(entry) {
    if (!entry) return { matchesActiveCycle: false, cycleQuarterCode: '' };
    const qMap = [
      { raw: cyc.Quarter_AU, norm: calNormalizeQuarterCode4_(cyc.Quarter_AU), evalLaunch: toIsoDateOrEmpty_(cyc.Eval_Launch_AU) },
      { raw: cyc.Quarter_WI, norm: calNormalizeQuarterCode4_(cyc.Quarter_WI), evalLaunch: toIsoDateOrEmpty_(cyc.Eval_Launch_WI) },
      { raw: cyc.Quarter_SP, norm: calNormalizeQuarterCode4_(cyc.Quarter_SP), evalLaunch: toIsoDateOrEmpty_(cyc.Eval_Launch_SP) }
    ];
    for (let i = 0; i < qMap.length; i++) {
      if (qMap[i].norm && qMap[i].norm === entry.quarterCode) {
        return {
          matchesActiveCycle: true,
          cycleQuarterCode: String(qMap[i].raw || entry.quarterShort).trim(),
          evalLaunchIso: qMap[i].evalLaunch
        };
      }
    }
    const cidMatch = String(cyc.Cycle_ID || '').trim().match(/^(\d{4})-(\d{2})/);
    if (cidMatch) {
      const startYr = parseInt(cidMatch[1], 10);
      const endYr = startYr + 1;
      if (
        (entry.prefix === 'AUT' && entry.year === startYr) ||
        (entry.prefix === 'WIN' && entry.year === endYr) ||
        (entry.prefix === 'SPR' && entry.year === endYr)
      ) {
        const evalLaunch = entry.prefix === 'AUT' ? toIsoDateOrEmpty_(cyc.Eval_Launch_AU)
          : (entry.prefix === 'WIN' ? toIsoDateOrEmpty_(cyc.Eval_Launch_WI) : toIsoDateOrEmpty_(cyc.Eval_Launch_SP));
        return {
          matchesActiveCycle: true,
          cycleQuarterCode: entry.quarterShort,
          evalLaunchIso: evalLaunch
        };
      }
    }
    return { matchesActiveCycle: false, cycleQuarterCode: entry.quarterShort, evalLaunchIso: '' };
  }

  // 1. Inside an active quarter (instructionBegins .. finalsEnd)
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (today >= e.instructionBegins && today <= e.finalsEnd) {
      const week1Mon = calMondayOfWeek_(e.instructionBegins);
      const totalInstructionWeeks = Math.floor((calIsoToUtcMs_(e.lastDayOfInstruction) - calIsoToUtcMs_(week1Mon)) / (7 * 86400000)) + 1;
      const inFinals = today > e.lastDayOfInstruction && today <= e.finalsEnd;
      const rawWeek = Math.floor((calIsoToUtcMs_(today) - calIsoToUtcMs_(week1Mon)) / (7 * 86400000)) + 1;
      const weekNumber = inFinals ? (totalInstructionWeeks + 1) : Math.max(1, Math.min(totalInstructionWeeks, rawWeek));
      const weekLabel = inFinals ? 'Finals Week' : ('Week ' + weekNumber + ' of ' + totalInstructionWeeks);

      const cycInfo = resolveCycleMatch(e);
      const evalStartDefault = calAddDays_(e.lastDayOfInstruction, -14);
      const evalEndDefault = calAddDays_(e.finalsEnd, 14);
      const inDefaultEval = today >= evalStartDefault && today <= evalEndDefault;
      const inConfiguredEval = Boolean(cycInfo.evalLaunchIso && today >= cycInfo.evalLaunchIso && today <= evalEndDefault);
      const isEvalWindow = inFinals || inDefaultEval || inConfiguredEval;
      const phase = inFinals ? 'FINALS_WEEK' : (isEvalWindow ? 'END_OF_QUARTER_EVALS' : 'INSTRUCTION');

      return {
        todayIso: today,
        quarterCode: e.quarterCode,
        quarterShort: e.quarterShort,
        quarterName: e.quarterName,
        year: e.year,
        label: e.label,
        weekNumber: weekNumber,
        totalInstructionWeeks: totalInstructionWeeks,
        weekLabel: weekLabel,
        phase: phase,
        instructionBegins: e.instructionBegins,
        lastDayOfInstruction: e.lastDayOfInstruction,
        finalsEnd: e.finalsEnd,
        isEvalWindow: isEvalWindow,
        evalWindowQuarter: isEvalWindow ? (cycInfo.cycleQuarterCode || e.quarterShort) : '',
        evalWindowLabel: isEvalWindow ? e.label : '',
        matchesActiveCycle: cycInfo.matchesActiveCycle,
        headerSummary: e.label + ' · ' + weekLabel
      };
    }
  }

  // 2. Inter-quarter break (between prev.finalsEnd and next.instructionBegins)
  let prev = null;
  let next = null;
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].finalsEnd < today) prev = entries[i];
    if (!next && entries[i].instructionBegins > today) next = entries[i];
  }
  if (prev) {
    const postFinalsEnd = calAddDays_(prev.finalsEnd, 14);
    const inPostEval = today <= postFinalsEnd;
    const prevCyc = resolveCycleMatch(prev);
    const nextCyc = resolveCycleMatch(next);
    const breakLabel = next ? ('Inter-Quarter Break (next: ' + next.label + ')') : ('Post-' + prev.label + ' Break');
    return {
      todayIso: today,
      quarterCode: inPostEval ? prev.quarterCode : (next ? next.quarterCode : prev.quarterCode),
      quarterShort: inPostEval ? prev.quarterShort : (next ? next.quarterShort : prev.quarterShort),
      quarterName: inPostEval ? prev.quarterName : (next ? next.quarterName : prev.quarterName),
      year: inPostEval ? prev.year : (next ? next.year : prev.year),
      label: inPostEval ? prev.label : (next ? next.label : prev.label),
      weekNumber: 0,
      totalInstructionWeeks: 0,
      weekLabel: 'Inter-Quarter Break',
      phase: inPostEval ? 'END_OF_QUARTER_EVALS' : 'BREAK',
      instructionBegins: prev.instructionBegins,
      lastDayOfInstruction: prev.lastDayOfInstruction,
      finalsEnd: prev.finalsEnd,
      isEvalWindow: inPostEval,
      evalWindowQuarter: inPostEval ? (prevCyc.cycleQuarterCode || prev.quarterShort) : '',
      evalWindowLabel: inPostEval ? prev.label : '',
      matchesActiveCycle: inPostEval ? prevCyc.matchesActiveCycle : nextCyc.matchesActiveCycle,
      headerSummary: inPostEval ? (prev.label + ' · Post-Finals Break') : breakLabel
    };
  }

  const first = entries[0] || { quarterCode: '', quarterShort: '', quarterName: '', year: Number(today.slice(0, 4)), label: today.slice(0, 4), instructionBegins: '', lastDayOfInstruction: '', finalsEnd: '' };
  return {
    todayIso: today,
    quarterCode: first.quarterCode,
    quarterShort: first.quarterShort,
    quarterName: first.quarterName,
    year: first.year,
    label: first.label,
    weekNumber: 0,
    totalInstructionWeeks: 0,
    weekLabel: 'Upcoming',
    phase: 'BREAK',
    instructionBegins: first.instructionBegins,
    lastDayOfInstruction: first.lastDayOfInstruction,
    finalsEnd: first.finalsEnd,
    isEvalWindow: false,
    evalWindowQuarter: '',
    evalWindowLabel: '',
    matchesActiveCycle: false,
    headerSummary: first.label ? ('Before ' + first.label) : today
  };
}

function findEvalQuarterStats_(evalItem, quarterCode, quarterShort) {
  const map = (evalItem && evalItem.evalQuarterSummary) || {};
  const keys = Object.keys(map);
  const targets = [
    String(quarterCode || '').trim().toUpperCase(),
    String(quarterShort || '').trim().toUpperCase(),
    calNormalizeQuarterCode4_(quarterCode),
    calNormalizeQuarterCode4_(quarterShort)
  ].filter(Boolean);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const normK = calNormalizeQuarterCode4_(k);
    if (targets.indexOf(k) !== -1 || (normK && targets.indexOf(normK) !== -1)) {
      return map[k];
    }
  }
  return null;
}

/**
 * Pure lifecycle stage state classifier (Wave E Q4 & Q5 + Wave J3 end-of-quarter eval spotlight).
 * Maps the 7 README Lifecycle steps to 'completed' | 'current' | 'upcoming' and
 * returns { stages, currentStage } so the Launch hub highlights exactly where we
 * are in the cycle and what action is needed right now.
 */
function computeLifecycleStageState_(stages, cycle, todayIso, cycleSnapshots) {
  const list = Array.isArray(stages) ? stages : [];
  const cyc = cycle || {};
  const today = calTodayPacificIso_(todayIso);
  const cycleId = String(cyc.Cycle_ID || '').trim();
  const pubVer = String(cyc.Published_Version || '').trim();
  const hasCycleSnapshot = Array.isArray(cycleSnapshots) && cycleSnapshots.some(function (s) {
    return String(s.Cycle_ID || '').trim() === cycleId;
  });
  const s2Obj = list.find(function (s) { return s && s.key === 'forecastCoverage'; });
  const isPublished = Boolean((pubVer && pubVer !== 'v0.0') || hasCycleSnapshot || (s2Obj && s2Obj.isPublished));

  const byKey = {};
  list.forEach(function (s) { if (s && s.key) byKey[s.key] = s; });

  const s1 = byKey.facultyReview || {};
  const s2 = byKey.forecastCoverage || {};
  const s3 = byKey.applicationsAndFunding || {};
  const s4 = byKey.guaranteedCoverage || {};
  const s5 = byKey.offerYield || {};
  const s6 = byKey.jobDescriptions || {};
  const s7 = byKey.evaluationsAndTimesheets || {};

  const hasApps = Number(s3.submittedCount !== undefined ? s3.submittedCount : (s3.done || 0)) > 0;
  const hasAssignments = Number(s5.total || 0) > 0 || Number(s6.total || 0) > 0;
  const offersStarted = Number(s5.done || 0) > 0 || Number(s5.pending || 0) > 0;
  const appDue = toIsoDateOrEmpty_(cyc.App_Due_Date);
  const appWindowOpen = Boolean(appDue && today <= appDue);

  const stageMeta = {
    facultyReview: {
      title: 'Faculty Course Review',
      actionLabel: 'Review Faculty Updates',
      actionView: 'curation'
    },
    forecastCoverage: {
      title: 'Curate & Publish ASE Document',
      actionLabel: 'Open ASE Document Editor',
      actionView: 'curation'
    },
    applicationsAndFunding: {
      title: 'Student Applications & Funding Verification',
      actionLabel: 'Review Applications & Funding',
      actionView: 'workbench'
    },
    guaranteedCoverage: {
      title: 'Rank, Verify Funding & Manual Edits',
      actionLabel: 'Open Workbench',
      actionView: 'workbench'
    },
    offerYield: {
      title: 'Send TA Offers & Track Acceptance',
      actionLabel: 'Review & Batch Send Offers',
      actionView: 'workbench'
    },
    jobDescriptions: {
      title: 'Start-of-Quarter TA Job Descriptions',
      actionLabel: 'Track Job Descriptions',
      actionView: 'workbench'
    },
    evaluationsAndTimesheets: {
      title: 'End-of-Quarter TA Evaluations & Timesheets',
      actionLabel: 'Sync TA Evaluations',
      actionView: 'workbench'
    }
  };

  function isStageDone(st) {
    if (!st) return false;
    switch (st.key) {
      case 'facultyReview':
        return isPublished || hasApps || hasAssignments || (Number(st.total || 0) > 0 && Number(st.done || 0) >= Number(st.total || 0) && Number(st.pending || 0) === 0);
      case 'forecastCoverage':
        return isPublished || (!st.alert && (hasApps || hasAssignments));
      case 'applicationsAndFunding':
        return hasApps && !st.alert && (hasAssignments || !appWindowOpen);
      case 'guaranteedCoverage':
        return hasAssignments && !st.alert && (offersStarted || (Number(st.total || 0) > 0 && Number(st.done || 0) >= Number(st.total || 0) && Number(s5.done || 0) > 0));
      case 'offerYield':
        return Number(st.total || 0) > 0 && Number(st.done || 0) >= Number(st.total || 0) && !st.alert;
      case 'jobDescriptions':
        return Number(st.total || 0) > 0 && Number(st.done || 0) >= Number(st.total || 0);
      case 'evaluationsAndTimesheets':
        return Number(st.total || 0) > 0 && Number(st.done || 0) >= Number(st.total || 0);
      default:
        return Number(st.total || 0) > 0 && Number(st.done || 0) >= Number(st.total || 0) && !st.alert;
    }
  }

  // Wave J3: Spotlight End-of-Quarter TA Evaluations when today is in the active cycle's eval window
  const cal = computeAcademicQuarterStatus_(today, cyc);
  const evalIdx = list.findIndex(function (s) { return s && s.key === 'evaluationsAndTimesheets'; });
  const evalStage = evalIdx !== -1 ? list[evalIdx] : null;
  const qStats = findEvalQuarterStats_(evalStage, cal.evalWindowQuarter, cal.quarterShort);
  const evalQuarterPending = qStats
    ? (qStats.activeAssignments > 0 && qStats.evalCompleted < qStats.activeAssignments)
    : (!isStageDone(evalStage));

  if (cal.matchesActiveCycle && cal.isEvalWindow && evalStage && evalQuarterPending) {
    const evalAnnotated = list.map(function (st, idx) {
      if (idx === evalIdx) return Object.assign({}, st, { state: 'current' });
      const state = idx < evalIdx ? 'completed' : 'upcoming';
      return Object.assign({}, st, { state: state });
    });
    const qNote = qStats
      ? (' (' + qStats.activeAssignments + ' active ' + cal.evalWindowQuarter + ' assignment(s); ' + qStats.readyToPush + ' ready to push, ' + qStats.evalCompleted + ' completed).')
      : '.';
    return {
      stages: evalAnnotated,
      currentStage: {
        step: String(evalStage.step || (evalIdx + 1)),
        stepLabel: 'Step ' + String(evalStage.step || (evalIdx + 1)) + ' of ' + list.length + ' · End of ' + cal.evalWindowLabel,
        key: 'evaluationsAndTimesheets',
        title: 'End of ' + cal.evalWindowLabel + ' (' + cal.weekLabel + '): Send TA Evaluations',
        summary: 'Ready to push ' + cal.evalWindowQuarter + ' confirmed TA assignments to the TA Evaluation System and launch instructor and TA evaluations' + qNote,
        primaryActionLabel: 'Push ' + cal.evalWindowQuarter + ' to TA Evaluations',
        primaryActionView: 'workbench',
        evalWindowQuarter: cal.evalWindowQuarter,
        evalWindowLabel: cal.evalWindowLabel,
        isEvalWindowActive: true
      }
    };
  }

  let currentIdx = -1;
  for (let i = 0; i < list.length; i++) {
    if (!isStageDone(list[i])) {
      currentIdx = i;
      break;
    }
  }

  const annotated = list.map(function (st, idx) {
    const state = currentIdx === -1
      ? 'completed'
      : (idx < currentIdx ? 'completed' : (idx === currentIdx ? 'current' : 'upcoming'));
    return Object.assign({}, st, { state: state });
  });

  let currentStage;
  if (currentIdx === -1) {
    currentStage = {
      step: String(list.length || 7),
      stepLabel: 'Year Complete',
      key: 'completed',
      title: 'All 7 Steps Complete',
      summary: 'All TA offers, job descriptions, timesheets, and evaluations for ' + (cycleId || 'this academic year') + ' are complete.',
      primaryActionLabel: 'Open Workbench',
      primaryActionView: 'workbench'
    };
  } else {
    const cur = annotated[currentIdx];
    const meta = stageMeta[cur.key] || { title: cur.label, actionLabel: 'Open Page', actionView: cur.view || 'workbench' };
    currentStage = {
      step: String(cur.step || (currentIdx + 1)),
      stepLabel: 'Step ' + String(cur.step || (currentIdx + 1)) + ' of ' + list.length,
      key: cur.key,
      title: meta.title,
      summary: cur.detail || (cur.done + ' of ' + cur.total + ' completed.'),
      primaryActionLabel: meta.actionLabel,
      primaryActionView: meta.actionView
    };
  }

  return { stages: annotated, currentStage: currentStage };
}

/**
 * Classifies available Cycles into Current Academic Year, Next Academic Year,
 * and full cycle list for the concurrent two-year switcher (Wave O2/O3).
 */
function buildCycleSwitcherInfo_(allCycles, selectedCycleId, academicCalendar) {
  const rawList = Array.isArray(allCycles) ? allCycles : [];
  const cal = academicCalendar || {};
  let curStartYr = null;
  const qCode = String(cal.quarterCode || '').trim().toUpperCase();
  const calYear = Number(cal.year || 0);
  if (/^AUT\d{4}$/.test(qCode) && calYear >= 2020) {
    curStartYr = calYear;
  } else if (/^(WIN|SPR|SUM)\d{4}$/.test(qCode) && calYear >= 2020) {
    curStartYr = calYear - 1;
  } else {
    const tIso = String(cal.todayIso || '').trim();
    const dm = tIso.match(/^(\d{4})-(\d{2})-/);
    if (dm) {
      const y = parseInt(dm[1], 10);
      const mo = parseInt(dm[2], 10);
      curStartYr = mo >= 9 ? y : (y - 1);
    } else {
      const dNow = new Date();
      curStartYr = (dNow.getMonth() + 1) >= 9 ? dNow.getFullYear() : (dNow.getFullYear() - 1);
    }
  }

  function ayKeyFor(yr) {
    return yr + '-' + String(yr + 1).slice(-2);
  }
  function shortQ(val, fallback) {
    const s = String(val || fallback || '').trim().toUpperCase();
    return s.replace(/^AUT/, 'AU').replace(/^WIN/, 'WI').replace(/^SPR/, 'SP').replace(/^SUM/, 'SU');
  }
  function quartersLabelFor(c, cid) {
    const defs = defaultCycleDatesFor_(cid);
    const au = shortQ(c && c.Quarter_AU, defs.quarterAu);
    const wi = shortQ(c && c.Quarter_WI, defs.quarterWi);
    const sp = shortQ(c && c.Quarter_SP, defs.quarterSp);
    return au + '–' + wi + '–' + sp;
  }

  const curAyKey = ayKeyFor(curStartYr);
  const nextAyKey = ayKeyFor(curStartYr + 1);
  const selId = String(selectedCycleId || '').trim();

  const seen = {};
  const normalized = [];
  rawList.forEach(function (c) {
    const cid = String((c && c.Cycle_ID) || '').trim();
    if (!cid || seen[cid]) return;
    seen[cid] = true;
    const isDry = /-DRYRUN$/i.test(cid) || String((c && c.Status) || '').toUpperCase() === 'DRY_RUN';
    const baseKey = cid.replace(/-DRYRUN$/i, '');
    const role = baseKey === curAyKey
      ? 'currentAcademicYear'
      : (baseKey === nextAyKey ? 'nextAcademicYear' : 'other');
    const qLbl = quartersLabelFor(c, cid);
    const prefix = role === 'currentAcademicYear'
      ? 'Current Academic Year'
      : (role === 'nextAcademicYear' ? 'Next Academic Year' : 'Academic Year');
    normalized.push({
      cycleId: cid,
      baseAy: baseKey,
      isDryRun: isDry,
      role: role,
      quartersLabel: qLbl,
      label: prefix + ' (' + cid + ' · ' + qLbl + ')',
      status: String((c && c.Status) || (isDry ? 'DRY_RUN' : 'DRAFT')).trim()
    });
  });

  function pickForRole(roleName, fallbackKey) {
    const matches = normalized.filter(function (x) { return x.role === roleName; });
    if (matches.length) {
      // Prefer live cycle over DRYRUN when both exist; otherwise match selected or first
      const liveMatch = matches.find(function (x) { return !x.isDryRun; });
      if (liveMatch) return liveMatch;
      const selMatch = matches.find(function (x) { return x.cycleId === selId; });
      return selMatch || matches[0];
    }
    const qLbl = quartersLabelFor(null, fallbackKey);
    const prefix = roleName === 'currentAcademicYear' ? 'Current Academic Year' : 'Next Academic Year';
    const synth = {
      cycleId: fallbackKey,
      baseAy: fallbackKey,
      isDryRun: false,
      role: roleName,
      quartersLabel: qLbl,
      label: prefix + ' (' + fallbackKey + ' · ' + qLbl + ')',
      status: 'DRAFT'
    };
    normalized.push(synth);
    return synth;
  }

  const currentAcademicYear = pickForRole('currentAcademicYear', curAyKey);
  const nextAcademicYear = pickForRole('nextAcademicYear', nextAyKey);

  // Sort deterministically: currentAcademicYear, nextAcademicYear, then any extras
  const roleOrder = { currentAcademicYear: 0, nextAcademicYear: 1, other: 2 };
  normalized.sort(function (a, b) {
    const ra = roleOrder[a.role] !== undefined ? roleOrder[a.role] : 2;
    const rb = roleOrder[b.role] !== undefined ? roleOrder[b.role] : 2;
    if (ra !== rb) return ra - rb;
    if (a.isDryRun !== b.isDryRun) return a.isDryRun ? 1 : -1;
    return a.cycleId < b.cycleId ? -1 : (a.cycleId > b.cycleId ? 1 : 0);
  });

  return {
    currentAcademicYear: currentAcademicYear,
    nextAcademicYear: nextAcademicYear,
    selectedCycleId: selId || currentAcademicYear.cycleId,
    cycles: normalized
  };
}

/**
 * Pure parser for per-cycle manual End-to-End Workflow Status overrides stored in
 * Settings.WORKFLOW_STATUS_OVERRIDES_JSON (Wave P2).
 * Format: { [cycleId]: { [taskKey]: 'in_progress' | 'idle' | 'completed' } }
 */
function parseWorkflowStatusOverrides_(settings, cycleId) {
  const validStates = { in_progress: true, idle: true, completed: true };
  let parsed = {};
  try {
    const raw = settings && settings.WORKFLOW_STATUS_OVERRIDES_JSON;
    if (raw && typeof raw === 'string') {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) parsed = obj;
    } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      parsed = raw;
    }
  } catch (_) {
    parsed = {};
  }
  if (cycleId !== undefined && cycleId !== null && String(cycleId).trim() !== '') {
    const cid = String(cycleId).trim();
    const cycMap = (parsed[cid] && typeof parsed[cid] === 'object' && !Array.isArray(parsed[cid])) ? parsed[cid] : {};
    const clean = {};
    Object.keys(cycMap).forEach(function (k) {
      const v = String(cycMap[k] || '').trim().toLowerCase();
      if (validStates[v]) clean[k] = v;
    });
    return clean;
  }
  return parsed;
}

/**
 * Reads WORKFLOW_STATUS_OVERRIDES_JSON from settings, falling back to reading the
 * Settings tab directly because Config.gs getSettings_() only copies keys declared in CONFIG.
 */
function readWorkflowStatusOverridesForLaunch_(settings, cycleId) {
  if (settings && settings.WORKFLOW_STATUS_OVERRIDES_JSON !== undefined) {
    return parseWorkflowStatusOverrides_(settings, cycleId);
  }
  let rawFromTab = '';
  try {
    if (typeof readTabObjects_ === 'function' && CONFIG && CONFIG.TABS && CONFIG.TABS.SETTINGS) {
      const rows = readTabObjects_(CONFIG.TABS.SETTINGS);
      for (let i = 0; i < rows.length; i++) {
        if (String(rows[i].Setting_Key || '').trim() === 'WORKFLOW_STATUS_OVERRIDES_JSON') {
          rawFromTab = String(rows[i].Value || '').trim();
          break;
        }
      }
    }
  } catch (_) {
    rawFromTab = '';
  }
  return parseWorkflowStatusOverrides_({ WORKFLOW_STATUS_OVERRIDES_JSON: rawFromTab }, cycleId);
}

/**
 * Wave AS item 2: who is still outstanding for each task, with names and dates. Pure.
 * Returns { taskKey: { heading, rows: [{ who, what, when, quarter }], totalCount, moreCount, note } }.
 * options.canSeeCheckInNames: when false, mid-quarter check-ins (Q3) give a count but no names.
 * Course feedback (Q4) and the annual review (A7) are not listed here: Launch cannot apply
 * Graduate Review's recusal rule, so those two get a count and a link in attachLaunchOutstanding_.
 */
/**
 * Wave BD: Pure builder for the compact A3 Faculty Course Updates table on MyAnthGrad
 * (one row per active non-summer course; zero extra sheet reads).
 */
function buildLaunchFacultyCourseRows_(courses, facultyRequests, cycleId) {
  const cid = String(cycleId || '').trim();
  const reqByCode = {};
  (facultyRequests || []).forEach(function (r) {
    if (!r) return;
    if (cid && r.Cycle_ID && String(r.Cycle_ID).trim() !== cid) return;
    const code = String(r.Course_Code || '').toUpperCase().trim();
    if (!code) return;
    const prev = reqByCode[code];
    const st = String(r.Review_Status || '').toUpperCase().trim();
    const score = st === 'APPROVED' || st === 'CONFIRMED' ? 3 : (st === 'PENDING' ? 2 : 1);
    const prevScore = prev ? (prev._score || 0) : 0;
    if (!prev || score >= prevScore) {
      reqByCode[code] = {
        status: st || 'PENDING',
        actionType: String(r.Action_Type || r.Request_Type || '').toUpperCase().trim(),
        instructorName: String(r.Instructor_Name || r.Instructor_Email || '').trim(),
        submittedAt: String(r.Submitted_At || r.Updated_At || '').trim().slice(0, 10),
        _score: score
      };
    }
  });
  return (courses || [])
    .filter(function (c) {
      if (!c) return false;
      const active = String(c.Active || '').toUpperCase().trim();
      const summer = String(c.Summer_Only || '').toUpperCase().trim();
      return active !== 'FALSE' && summer !== 'TRUE' && String(c.Course_Code || '').trim();
    })
    .map(function (c) {
      const code = String(c.Course_Code || '').toUpperCase().trim();
      const req = reqByCode[code] || null;
      let status = 'NOT_RESPONDED';
      if (req) {
        if (req.status === 'CONFIRMED' || req.status === 'APPROVED') status = 'CONFIRMED';
        else if (req.status === 'PENDING') status = 'EDITS_PROPOSED';
        else status = req.status;
      }
      return {
        courseCode: code,
        courseTitle: String(c.Title || c.Course_Title || '').trim(),
        leadInstructor: String((req && req.instructorName) || c.Lead_Instructors || '').trim(),
        status: status,
        updatedAt: req ? req.submittedAt : ''
      };
    })
    .sort(function (a, b) {
      return a.courseCode.localeCompare(b.courseCode);
    });
}

/**
 * Wave BC: Pure builder for the compact Q2 Job Descriptions unfold table on MyAnthGrad
 * (one row per active/confirmed TA assignment; zero extra sheet reads).
 */
function buildLaunchJobDescriptionRows_(assignments, cycleId) {
  const cid = String(cycleId || '').trim();
  const activeStatuses = ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE', 'COMPLETED'];
  return (assignments || [])
    .filter(function (a) {
      if (!a) return false;
      if (cid && a.Cycle_ID && String(a.Cycle_ID).trim() !== cid) return false;
      return activeStatuses.indexOf(String(a.Assignment_Status || '').toUpperCase().trim()) !== -1;
    })
    .map(function (a) {
      const jdSt = String(a.Job_Desc_Status || '').toUpperCase().trim() || 'NOT_SENT';
      return {
        assignmentId: String(a.Assignment_ID || '').trim(),
        taName: String(a.TA_Name || a.TA_Email || '').trim(),
        taEmail: String(a.TA_Email || '').trim().toLowerCase(),
        courseCode: String(a.Course_Code || '').trim(),
        quarter: String(a.Quarter || '').trim(),
        instructorName: String(a.Instructor_Name || a.Instructor_Email || '').trim(),
        jdStatus: jdSt,
        pdfUrl: String(a.Job_Desc_PDF_URL || '').trim()
      };
    })
    .sort(function (a, b) {
      return (a.quarter || '').localeCompare(b.quarter || '') ||
        (a.taName || '').localeCompare(b.taName || '') ||
        (a.courseCode || '').localeCompare(b.courseCode || '');
    });
}

/**
 * Wave BC: Pure builder for the compact Q3 Mid-Quarter TA Check-In results table on MyAnthGrad
 * (one row per active TA; honors canSeeCheckInNames privacy boundary and never ships free-text prose).
 */
function buildLaunchMidQuarterRows_(assignments, checkIns, cycleId, canSeeCheckInNames) {
  const cid = String(cycleId || '').trim();
  const activeStatuses = ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE', 'COMPLETED'];
  const activeAsgs = (assignments || []).filter(function (a) {
    if (!a) return false;
    if (cid && a.Cycle_ID && String(a.Cycle_ID).trim() !== cid) return false;
    return activeStatuses.indexOf(String(a.Assignment_Status || '').toUpperCase().trim()) !== -1;
  });
  if (!canSeeCheckInNames) {
    return { allowed: false, totalActive: activeAsgs.length, rows: [] };
  }
  const byAsg = {};
  (checkIns || []).forEach(function (ci) {
    if (!ci) return;
    if (cid && ci.Cycle_ID && String(ci.Cycle_ID).trim() !== cid) return;
    const aid = String(ci.Assignment_ID || '').trim();
    if (aid) byAsg[aid] = ci;
  });
  const rows = activeAsgs.map(function (a) {
    const aid = String(a.Assignment_ID || '').trim();
    const ci = byAsg[aid] || null;
    const rawSt = ci ? String(ci.Status || '').toUpperCase().trim() : '';
    let st = 'NOT_SENT';
    if (rawSt === 'REVIEWED') st = 'REVIEWED';
    else if (rawSt === 'SUBMITTED' || (ci && String(ci.Submitted_At || '').trim())) st = 'SUBMITTED';
    else if (rawSt === 'INVITED' || (ci && (String(ci.Invited_At || '').trim() || String(ci.Token || '').trim()))) st = 'INVITED';
    const wantsRaw = ci ? String(ci.Wants_GPC_CheckIn || '').toUpperCase().trim() : '';
    const wantsChat = wantsRaw === 'YES' || wantsRaw === 'TRUE' || wantsRaw === '1';
    const tsConfirmed = Boolean(ci && (String(ci.Timesheet_Source || '').trim() || String(ci.Timesheet_File_ID || '').trim() || (st === 'SUBMITTED' || st === 'REVIEWED') && String(ci.Timesheet_URL || '').trim()));
    return {
      assignmentId: aid,
      taName: String(a.TA_Name || a.TA_Email || '').trim(),
      taEmail: String(a.TA_Email || '').trim().toLowerCase(),
      courseCode: String(a.Course_Code || '').trim(),
      quarter: String(a.Quarter || '').trim(),
      instructorName: String(a.Instructor_Name || a.Instructor_Email || '').trim(),
      status: st,
      wantsChat: wantsChat,
      timesheetConfirmed: tsConfirmed,
      submittedAt: ci ? String(ci.Submitted_At || '').trim().slice(0, 10) : '',
      invitedAt: ci ? String(ci.Invited_At || '').trim().slice(0, 10) : ''
    };
  }).sort(function (a, b) {
    return (a.quarter || '').localeCompare(b.quarter || '') ||
      (a.taName || '').localeCompare(b.taName || '') ||
      (a.courseCode || '').localeCompare(b.courseCode || '');
  });
  return { allowed: true, totalActive: activeAsgs.length, rows: rows };
}

function buildLaunchOutstanding_(datasets, options) {
  const ds = datasets || {};
  const opts = options || {};
  const cycleId = String((ds.cycle || {}).Cycle_ID || '').trim();
  const maxRows = 40;

  function inThisYear(row) {
    return !row.Cycle_ID || String(row.Cycle_ID).trim() === cycleId;
  }
  function upper(value) {
    return String(value || '').toUpperCase().trim();
  }
  function onDate(prefix, value) {
    if (!value) return '';
    const words = launchDateWords_((value instanceof Date) ? value : String(value).trim());
    return words ? (prefix + ' ' + words) : '';
  }
  function courseOf(assignment) {
    return (String(assignment.Quarter || '').trim() + ' ' + String(assignment.Course_Code || '').trim()).trim();
  }
  function listOf(heading, allRows) {
    return {
      heading: heading,
      rows: allRows.slice(0, maxRows),
      totalCount: allRows.length,
      moreCount: Math.max(0, allRows.length - maxRows),
      note: ''
    };
  }

  // A3: faculty requests waiting for review, then courses nobody has reviewed.
  const activeCourses = (ds.courses || []).filter(function (course) {
    return upper(course.Active) !== 'FALSE' && upper(course.Summer_Only) !== 'TRUE';
  });
  const requests = (ds.facultyRequests || []).filter(inThisYear);
  const handledCodes = {};
  const facultyRows = [];
  requests.forEach(function (request) {
    const code = upper(request.Course_Code);
    const status = upper(request.Review_Status);
    if (!code) return;
    if (status === 'CONFIRMED' || status === 'APPROVED' || status === 'PENDING') handledCodes[code] = true;
    if (status !== 'PENDING') return;
    facultyRows.push({
      who: String(request.Instructor_Name || request.Instructor_Email || 'Instructor not recorded').trim(),
      what: code + ': request waiting for coordinator review',
      when: onDate('sent', request.Submitted_At)
    });
  });
  activeCourses.forEach(function (course) {
    const code = upper(course.Course_Code);
    if (!code || handledCodes[code]) return;
    facultyRows.push({
      who: String(course.Lead_Instructors || '').trim() || 'No lead instructor listed',
      what: code + ': not reviewed by an instructor yet',
      when: ''
    });
  });

  // A5: drafts not submitted, then submitted applications whose funding letter needs a look.
  const applications = (ds.applications || []).filter(inThisYear);
  const applicationRows = [];
  function applicantName(application) {
    const fullName = (String(application.First_Name || '').trim() + ' ' + String(application.Last_Name || '').trim()).trim();
    return fullName || String(application.Student_Email || 'Name not recorded').trim();
  }
  applications.forEach(function (application) {
    if (upper(application.Status) !== 'DRAFT') return;
    applicationRows.push({
      who: applicantName(application),
      studentEmail: String(application.Student_Email || '').trim().toLowerCase(),
      what: 'Application started but not submitted',
      when: onDate('last saved', application.Updated_At)
    });
  });
  applications.forEach(function (application) {
    if (upper(application.Status) !== 'SUBMITTED') return;
    const fundingStatus = upper(application.Funding_Verification_Status);
    if (['MISMATCH', 'NEEDS_REVIEW', 'MISSING_LETTER'].indexOf(fundingStatus) === -1) return;
    const whatByStatus = {
      MISMATCH: 'Funding letter does not match the funding claimed',
      NEEDS_REVIEW: 'Funding letter needs checking',
      MISSING_LETTER: 'Funding claimed but no letter uploaded'
    };
    applicationRows.push({
      who: applicantName(application),
      studentEmail: String(application.Student_Email || '').trim().toLowerCase(),
      what: whatByStatus[fundingStatus],
      when: onDate('submitted', application.Submitted_At)
    });
  });

  // Q1: planned assignments whose course notice has not been sent.
  const assignments = (ds.assignments || []).filter(inThisYear);
  const noticeSentStatuses = ['OFFER_SENT', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE', 'COMPLETED'];
  const noticeRows = [];
  assignments.forEach(function (assignment) {
    const status = upper(assignment.Assignment_Status);
    if (status === 'DECLINED' || status === 'CANCELLED' || status === 'CANCELED') return;
    const emailType = upper(assignment.Last_Email_Type);
    const noticeSent = emailType === 'TA-1' || emailType === 'TA-2' || noticeSentStatuses.indexOf(status) !== -1;
    if (noticeSent) return;
    const isReady = status === 'READY_TO_NOTIFY' || status === 'CHANGE_PENDING';
    noticeRows.push({
      who: String(assignment.TA_Name || assignment.TA_Email || 'No TA chosen yet').trim(),
      studentEmail: String(assignment.TA_Email || '').trim().toLowerCase(),
      what: courseOf(assignment) + ': ' + (isReady ? 'notice ready to send' : 'still a proposal'),
      when: '',
      quarter: String(assignment.Quarter || '').trim()
    });
  });

  // Q2: confirmed assignments whose job description is not signed by both people.
  const activeAssignments = assignments.filter(function (assignment) {
    return noticeSentStatuses.indexOf(upper(assignment.Assignment_Status)) !== -1;
  });
  const jobDescriptionRows = [];
  activeAssignments.forEach(function (assignment) {
    const jobStatus = upper(assignment.Job_Desc_Status);
    if (jobStatus === 'COMPLETED' || jobStatus === 'SIGNED') return;
    const waitingForTa = jobStatus === 'TA_REVIEW_PENDING';
    const person = waitingForTa
      ? String(assignment.TA_Name || assignment.TA_Email || 'TA not recorded').trim()
      : String(assignment.Instructor_Name || assignment.Instructor_Email || 'Instructor not recorded').trim();
    jobDescriptionRows.push({
      who: person,
      studentEmail: waitingForTa ? String(assignment.TA_Email || '').trim().toLowerCase() : '',
      what: courseOf(assignment) + ': ' + (waitingForTa ? 'waiting for the TA to sign' : 'waiting for the instructor to fill it in'),
      when: onDate('last email', assignment.Last_Email_Sent_At),
      quarter: String(assignment.Quarter || '').trim()
    });
  });

  // Q3: TAs who were invited and have not answered, then TAs not invited yet.
  const checkInByAssignment = {};
  (ds.midQuarterCheckIns || []).filter(inThisYear).forEach(function (checkIn) {
    const assignmentId = String(checkIn.Assignment_ID || '').trim();
    if (assignmentId) checkInByAssignment[assignmentId] = checkIn;
  });
  const invitedRows = [];
  const notInvitedRows = [];
  activeAssignments.forEach(function (assignment) {
    const taName = String(assignment.TA_Name || assignment.TA_Email || '').trim();
    if (!taName) return;
    const checkIn = checkInByAssignment[String(assignment.Assignment_ID || '').trim()] || null;
    const checkInStatus = checkIn ? upper(checkIn.Status) : '';
    const hasAnswered = checkInStatus === 'REVIEWED' || checkInStatus === 'SUBMITTED' || Boolean(checkIn && String(checkIn.Submitted_At || '').trim());
    if (hasAnswered) return;
    const wasInvited = Boolean(checkIn && (checkInStatus === 'INVITED' || String(checkIn.Invited_At || '').trim() || String(checkIn.Token || '').trim()));
    const row = {
      who: taName,
      studentEmail: String(assignment.TA_Email || '').trim().toLowerCase(),
      what: courseOf(assignment) + ': ' + (wasInvited ? 'invited, no answer yet' : 'not invited yet'),
      when: wasInvited ? onDate('invited', checkIn.Invited_At) : '',
      quarter: String(assignment.Quarter || '').trim()
    };
    if (wasInvited) invitedRows.push(row);
    else notInvitedRows.push(row);
  });
  const checkInList = listOf('Mid-quarter check-ins not answered', invitedRows.concat(notInvitedRows));
  if (!opts.canSeeCheckInNames) {
    checkInList.rows = [];
    checkInList.moreCount = 0;
    checkInList.note = checkInList.totalCount + ' TA(s) have not answered yet. Their names are shown only to the Graduate Program Coordinator and the Graduate Program Advisor.';
  }

  return {
    facultyReview: listOf('Courses and requests still open', facultyRows),
    applicationsAndFunding: listOf('Applications and funding letters still open', applicationRows),
    quarterlyCourseNotices: listOf('Course notices not sent', noticeRows),
    jobDescriptions: listOf('Job descriptions not signed', jobDescriptionRows),
    midQuarterCheckIn: checkInList
  };
}

/**
 * Wave AS item 2: copies of the tasks, each with its "outstanding" list. Course feedback (Q4) and
 * the annual review (A7) get a count and the name of the Graduate Review page that lists the people.
 */
function attachLaunchOutstanding_(tasks, outstandingByTask) {
  const lists = outstandingByTask || {};
  return (tasks || []).map(function (task) {
    if (!task) return task;
    let outstanding = lists[task.key] || null;
    const notDone = Math.max(0, Number(task.total || 0) - Number(task.done || 0));
    if (task.key === 'courseFeedback') {
      outstanding = {
        heading: 'Instructor feedback forms not submitted',
        rows: [],
        totalCount: Number(task.pending || 0),
        moreCount: 0,
        note: Number(task.pending || 0) + ' instructor feedback form(s) not submitted yet. The names are on the Roster page of Graduate Review, where its recusal rule applies.',
        linkKind: 'roster'
      };
    }
    if (task.key === 'annualGradReview') {
      outstanding = {
        heading: 'Annual reviews not complete',
        rows: [],
        totalCount: notDone,
        moreCount: 0,
        note: notDone + ' annual review(s) not complete yet. The names are on the Annual Review page of Graduate Review, where its recusal rule applies.',
        linkKind: 'annualReview'
      };
    }
    return Object.assign({}, task, { outstanding: outstanding });
  });
}

/**
 * Wave AS item 7: the words shown on a task that the year has moved past although its count is
 * not complete, for example "Moved on: 0 of 40 confirmed".
 */
function launchMovedOnText_(task) {
  const t = task || {};
  const breakdown = t.breakdown || {};
  const done = Number(t.done || 0);
  const total = Number(t.total || 0);
  const countsApplications = Number(breakdown.submitted || 0) + Number(breakdown.draft || 0) === total;
  const wordsByKey = {
    prepareCycle: 'preparation checks ready',
    facultyReview: 'confirmed',
    forecastCoverage: 'courses mapped, not published',
    applicationsAndFunding: countsApplications ? 'applications submitted' : 'funding letters verified'
  };
  const words = wordsByKey[t.key] || 'complete';
  return 'Moved on: ' + done + ' of ' + total + ' ' + words;
}

/**
 * Pure checkmark explainer for every GPC Task Table row (Wave AD2).
 * Explains WHY a task has or does not have ✓ using live counts/blockers and
 * states the concrete next step required to earn ✓.
 */
function explainTaskCheckmark_(tk, isDone, resolved, ctx) {
  const t = tk || {};
  const res = resolved || { activityState: isDone ? 'completed' : 'idle', manualOverride: false };
  const c = ctx || {};
  const earned = res.activityState === 'completed';
  const done = Number(t.done || 0);
  const total = Number(t.total || 0);
  const pending = Number(t.pending || 0);
  const bd = t.breakdown || {};
  const pubVer = String(c.pubVer || t.publishedVersion || '').trim();
  const isPublished = Boolean(c.isPublished);
  const hasApps = Boolean(c.hasApps);
  const hasAssignments = Boolean(c.hasAssignments);
  const hasFacultyActivity = Boolean(c.hasFacultyActivity);
  const appWindowOpen = Boolean(c.appWindowOpen);
  const evalSpotlightActive = Boolean(c.evalSpotlightActive);

  let reason = '';
  let action = earned
    ? 'Already marked ✓ (complete). Click Set in progress if work reopens.'
    : 'Complete the remaining items in this step to earn ✓.';

  if (res.manualOverride) {
    if (earned) {
      reason = 'Marked complete by hand, not by its count.';
      action = 'Already marked ✓ (complete). Click Set in progress if work reopens.';
    } else if (res.activityState === 'in_progress') {
      reason = 'Not earned: manually set to In progress by GPC override.';
      action = 'Click In progress to return to automatic tracking once complete.';
    } else {
      reason = 'Not earned: manually set to Idle by GPC override.';
      action = 'Clear the override or complete this step to earn ✓.';
    }
    return {
      earned: earned,
      reason: reason,
      action: action,
      tooltip: earned
        ? ('✓ Complete: ' + reason + ' ' + action)
        : ('No ✓ yet: ' + reason + ' To earn ✓: ' + action)
    };
  }

  if (res.activityState === 'moved_on') {
    reason = launchMovedOnText_(t) + '. Later tasks have started, so this task is not offered as the next step.';
    action = 'Finish the remaining items in this task.';
    return {
      earned: false,
      movedOn: true,
      reason: reason,
      action: action,
      tooltip: 'No ✓ yet: ' + reason + ' To earn ✓: ' + action
    };
  }

  switch (t.key) {
    case 'advisorCommitteeAudit': {
      const flagged = Number(bd.flaggedCount !== undefined ? bd.flaggedCount : pending);
      if (earned) {
        reason = 'Earned: all ' + total + ' active/on-leave graduate student(s) have a registered advisor and active post-MA committee on MyGrad.';
      } else if (total === 0) {
        reason = 'Not earned: no active or on-leave graduate student records loaded yet.';
        action = 'Sync continuing students from MyGrad in A2 so the audit can verify advisors and committees.';
      } else {
        reason = 'Not earned: ' + flagged + ' active/on-leave student(s) still lack an advisor or active post-MA committee on MyGrad.';
        action = 'Send the departmental notice in A1, update MyGrad records via agp-advisor@uw.edu, and re-sync from MyGrad until 0 students are flagged.';
      }
      break;
    }
    case 'prepareCycle': {
      if (earned) {
        reason = 'Earned: all 4 preparation checks (academic year dates, roster, MyGrad sync, and funding ledger) are ready.';
      } else {
        const missing = [];
        if (!bd.hasCycleDates) missing.push('academic year dates');
        if (!Number(bd.rosterActiveCount || 0) && !Number(bd.incomingCount || 0)) missing.push('student roster');
        if (!Number(bd.mygradIdCount || 0) && !Number(bd.prefillStuCount || 0)) missing.push('MyGrad IDs/pre-fill');
        if (!Number(bd.ledgerTotal || 0)) missing.push('funding ledger');
        reason = 'Not earned: ' + done + ' of ' + (total || 4) + ' prep checks ready' + (missing.length ? (' (missing ' + missing.join(', ') + ')') : '') + '.';
        action = 'Complete the missing checks in A2.';
      }
      break;
    }
    case 'facultyReview': {
      if (earned) {
        reason = 'Earned: all ' + total + ' active Part II course(s) are confirmed with 0 pending requests.';
      } else {
        const unrev = Math.max(0, total - done - pending);
        reason = 'Not earned: ' + pending + ' faculty change request(s) pending review and ' + unrev + ' course(s) unreviewed out of ' + total + '.';
        action = 'Review pending requests in the ASE Document Editor and ask instructors to confirm the remaining courses.';
      }
      break;
    }
    case 'forecastCoverage': {
      if (earned) {
        reason = 'Earned: ASE Document ' + (pubVer || 'snapshot') + ' is published.';
      } else {
        const gaps = Number(bd.openEligibilityCourses || 0);
        reason = 'Not earned: official ASE Document for this academic year has not been published yet' + (gaps ? (' (' + gaps + ' forecasted course(s) lack ASE criteria)') : '') + '.';
        action = 'Review course criteria in the ASE Document Editor and click Publish Official ASE Document in A4.';
      }
      break;
    }
    case 'applicationsAndFunding': {
      const subCnt = Number(t.submittedCount !== undefined ? t.submittedCount : done);
      const flaggedApps = Number(t.fundingFlaggedApps || bd.fundingFlaggedApps || 0);
      const ledgerNeed = Number(t.ledgerNeedsReview || bd.ledgerNeedsReview || 0);
      if (earned) {
        reason = 'Earned: ' + subCnt + ' student application(s) submitted and all funding letters/ledger rows verified.';
      } else if (!hasApps) {
        reason = 'Not earned: 0 student TA applications submitted for this academic year yet.';
        action = 'Open the Call for Applications in A5 and collect submitted applications.';
      } else if (flaggedApps > 0 || ledgerNeed > 0) {
        reason = 'Not earned: ' + flaggedApps + ' application funding letter(s) and ' + ledgerNeed + ' ledger row(s) still need verification.';
        action = 'Verify all flagged funding letters on the Workbench or Funding Ledger Queue.';
      } else if (appWindowOpen) {
        reason = 'Not earned: the student application window is still open (due ' + (c.appDue || 'upcoming') + ') and no assignments exist yet.';
        action = 'Wait for the application due date to pass or begin ranking assignments on the Workbench.';
      } else {
        reason = 'Not earned: funding verification or application intake is still incomplete.';
        action = 'Confirm all submitted applications and funding verifications on the Workbench.';
      }
      break;
    }
    case 'rankAndSendOffers': {
      const ao = t.annualSummary || null;
      const uncovered = Number(bd.uncoveredFunded || 0);
      if (ao && ao.hasAnnualRows) {
        const aoTot = Number(ao.totalStudents || 0);
        const aoAcc = Number(ao.acceptedCount || 0);
        const aoSent = Number(ao.sentCount || 0);
        const aoNotSent = Number(ao.notSentCount || 0);
        const aoDec = Number(ao.declinedCount || 0);
        if (earned) {
          reason = 'Earned: all guaranteed funding obligations are covered and all ' + aoAcc + ' annual TA appointment offer(s) are accepted.';
        } else {
          const parts = [];
          if (uncovered > 0) parts.push(uncovered + ' funded student-quarter(s) remain uncovered');
          if (aoDec > 0) parts.push(aoDec + ' declined annual offer(s) need backfill');
          if (aoNotSent > 0) parts.push(aoNotSent + ' student(s) have not been sent an annual TA offer yet');
          if (aoSent > 0) parts.push(aoSent + ' annual TA offer(s) are awaiting student response');
          if (aoTot === 0) parts.push('no annual TA offers have been created yet');
          reason = 'Not earned: ' + (parts.length ? parts.join(' and ') : 'annual TA offers are not yet finalized') + '.';
          action = 'Cover all guaranteed-funding quarters and send/confirm all Annual TA Appointment Offers in A6 or on the Workbench.';
        }
      } else {
        const accepted = Number(t.acceptedCount !== undefined ? t.acceptedCount : done);
        const pendingOffers = Number(t.offersOutCount || 0) + Number(t.proposedOrReadyCount || 0);
        const declined = Number(t.declinedCount || bd.declined || 0);
        if (earned) {
          reason = 'Earned: all guaranteed funding obligations are covered and ' + accepted + ' TA offer(s) are accepted/active with 0 pending.';
        } else if (!hasAssignments) {
          reason = 'Not earned: no TA assignments have been ranked or created yet.';
          action = 'Run ranking and create TA assignments on the Workbench.';
        } else {
          const parts = [];
          if (uncovered > 0) parts.push(uncovered + ' funded student-quarter(s) remain uncovered');
          if (declined > 0) parts.push(declined + ' declined offer(s) need backfill');
          if (pendingOffers > 0) parts.push(pendingOffers + ' offer(s) are still proposed or awaiting acceptance');
          if (accepted === 0) parts.push('0 offers have been accepted yet');
          reason = 'Not earned: ' + (parts.length ? parts.join(' and ') : 'offers are not yet finalized') + '.';
          action = 'Cover all guaranteed-funding quarters, backfill declines, and send/confirm all annual TA offers in A6 or on the Workbench.';
        }
      }
      break;
    }
    case 'annualGradReview': {
      const rem = Math.max(0, total - done);
      if (earned) {
        reason = 'Earned: all ' + total + ' graduate student annual review(s) for this academic year are completed.';
      } else if (total === 0) {
        reason = 'Not earned: no annual review records exist yet for this academic year in Graduate Review.';
        action = 'Start the annual reviews in the Graduate Review app.';
      } else {
        reason = 'Not earned: ' + rem + ' of ' + total + ' annual review(s) are still in progress' + (Number(bd.escalated || 0) ? (' (' + bd.escalated + ' escalated)') : '') + '.';
        action = 'Complete the program reviews on the Annual Review page and finish the remaining annual reviews in Graduate Review.';
      }
      break;
    }
    case 'quarterlyCourseNotices': {
      const rem = Math.max(0, total - done);
      if (earned) {
        reason = 'Earned: all ' + total + ' planned/active TA assignment(s) have received quarterly course and instructor notices.';
      } else if (total === 0) {
        reason = 'Not earned: no planned or active TA assignments exist yet for quarterly course notices.';
        action = 'Rank and create TA assignments on the Workbench in A6 before sending Q1 course notices.';
      } else {
        reason = 'Not earned: ' + rem + ' of ' + total + ' planned assignment(s) have not yet received a quarterly course & instructor notice.';
        action = 'Open the Workbench, select rows for the upcoming quarter, and click Send Course Notices.';
      }
      break;
    }
    case 'jobDescriptions': {
      const rem = Math.max(0, total - done);
      if (earned) {
        reason = 'Earned: all ' + total + ' active TA assignment(s) have countersigned Job Description PDFs.';
      } else if (total === 0) {
        reason = 'Not earned: no confirmed/active TA assignments exist yet for Job Descriptions.';
        action = 'Confirm TA offers in A6 and send Q1 course notices so instructors receive Job Description links.';
      } else {
        reason = 'Not earned: ' + rem + ' of ' + total + ' active TA assignment(s) still await signed Job Description PDFs (' + Number(bd.awaitingTa || 0) + ' awaiting TA, ' + Number(bd.awaitingInstructor || 0) + ' awaiting instructor).';
        action = 'Follow up with instructors and TAs from the Workbench until all Job Descriptions are signed.';
      }
      break;
    }
    case 'midQuarterCheckIn': {
      const rem = Math.max(0, total - done);
      if (earned) {
        reason = 'Earned: all ' + total + ' active TA(s) have submitted their Mid-Quarter Check-In.';
      } else if (total === 0) {
        reason = 'Not earned: no active TA assignments are ready for Mid-Quarter Check-Ins yet.';
        action = 'Send Mid-Quarter TA Check-In invites from Q3 once quarterly TA assignments are active.';
      } else {
        reason = 'Not earned: ' + rem + ' of ' + total + ' active TA(s) have not yet submitted their Mid-Quarter Check-In.';
        action = 'Send invites or reminders in Q3 and collect remaining check-in responses.';
      }
      break;
    }
    case 'courseFeedback': {
      const rem = Math.max(0, total - done);
      if (earned) {
        reason = 'Earned: all ' + total + ' instructor course feedback request(s) for this academic year are submitted.';
      } else if (total === 0) {
        reason = 'Not earned: no quarterly course feedback requests have been launched yet for this academic year.';
        action = 'Start quarterly course feedback on the Roster page of Graduate Review, then check what comes in on the Release page.';
      } else {
        reason = 'Not earned: ' + rem + ' of ' + total + ' instructor course feedback form(s) are still pending submission.';
        action = 'Collect remaining instructor feedback forms and release comments on the Release page of Graduate Review.';
      }
      break;
    }
    case 'evaluationsAndTimesheets': {
      const rem = Math.max(0, total - done);
      if (earned) {
        reason = 'Earned: all ' + total + ' active TA assignment(s) have completed end-of-quarter TA evaluations.';
      } else if (evalSpotlightActive) {
        reason = 'Not earned: end-of-quarter TA evaluation window is currently active with ' + rem + ' evaluation(s) still open.';
        action = 'Push confirmed assignments to the TA Evaluation app, launch instructor invitations, and sync completed evaluations back in Q5.';
      } else if (total === 0) {
        reason = 'Not earned: no active TA assignments exist yet for end-of-quarter evaluations.';
        action = 'Confirm TA assignments and push active quarters to the TA Evaluation System near finals week.';
      } else {
        reason = 'Not earned: ' + rem + ' of ' + total + ' active TA assignment(s) still await completed signed TA evaluations.';
        action = 'Launch or remind pending evaluations in Q5 and sync signed evaluation PDFs back.';
      }
      break;
    }
    default: {
      reason = earned
        ? ('Earned: ' + done + ' of ' + total + ' completed.')
        : ('Not earned: ' + done + ' of ' + total + ' completed.');
      break;
    }
  }

  return {
    earned: earned,
    reason: reason,
    action: action,
    tooltip: earned
      ? ('✓ Complete: ' + reason + ' ' + action)
      : ('No ✓ yet: ' + reason + ' To earn ✓: ' + action)
  };
}

/**
 * Pure core workflow task state classifier (Wave G7 & G8 + Wave J3 + Wave O2/O5 + Wave P2 + Wave R4 + Wave S + Wave Z + Wave AD 11-step lifecycle).
 * Maps the 11 strictly actionable Core Workflow Tasks (A1-A7 Annual + Q1-Q4 Quarterly) to
 * state ('completed' | 'in_progress' | 'current' | 'upcoming'), independent
 * activityState ('in_progress' | 'completed' | 'idle'), and explicit checkmarkStatus explanations (AD2).
 */
function computeTaskLifecycleState_(tasks, cycle, todayIso, cycleSnapshots, statusOverrides) {
  const list = Array.isArray(tasks) ? tasks : [];
  const cyc = cycle || {};
  const today = calTodayPacificIso_(todayIso);
  const cycleId = String(cyc.Cycle_ID || '').trim();
  const pubVer = String(cyc.Published_Version || '').trim();
  const hasCycleSnapshot = Array.isArray(cycleSnapshots) && cycleSnapshots.some(function (s) {
    return String(s.Cycle_ID || '').trim() === cycleId;
  });

  const byKey = {};
  list.forEach(function (t) { if (t && t.key) byKey[t.key] = t; });
  const t1 = byKey.facultyReview || {};
  const t2 = byKey.forecastCoverage || {};
  const t3 = byKey.applicationsAndFunding || {};
  const t4 = byKey.rankAndSendOffers || {};
  const tQ1 = byKey.quarterlyCourseNotices || {};
  const t5 = byKey.jobDescriptions || {};

  const isPublished = Boolean((pubVer && pubVer !== 'v0.0') || hasCycleSnapshot || Boolean(t2.isPublished));
  const hasFacultyActivity = Number(t1.done || 0) > 0 || Number(t1.pending || 0) > 0;
  const hasApps = Number(t3.submittedCount !== undefined ? t3.submittedCount : (t3.done || 0)) > 0;
  const hasAssignments = Number(t4.total || 0) > 0 || Number(tQ1.total || 0) > 0 || Number(t5.total || 0) > 0;
  // Real course assignments only. The A6 total counts slots still to fill, which are not assignments.
  const hasCourseAssignments = Number(tQ1.total || 0) > 0 || Number(t5.total || 0) > 0;
  const appDue = toIsoDateOrEmpty_(cyc.App_Due_Date);
  const appWindowOpen = Boolean(appDue && today <= appDue);

  /**
   * Wave AS item 7: true when later tasks have started although this task's own count is not
   * complete. Such a task shows "Moved on" with no tick, and is not offered as the next step.
   */
  function hasMovedOn(tk) {
    if (!tk) return false;
    if (isCountComplete(tk)) return false;
    switch (tk.key) {
      case 'prepareCycle':
        return isPublished || hasFacultyActivity || hasApps || hasAssignments;
      case 'facultyReview':
        return isPublished || hasApps || hasAssignments;
      case 'forecastCoverage':
        return !tk.alert && (hasApps || hasAssignments);
      case 'applicationsAndFunding':
        return hasApps && !tk.alert && (hasAssignments || !appWindowOpen);
      default:
        return false;
    }
  }

  /** True when a task needs no more attention: its work is complete, or the year has moved past it. */
  function isTaskDone(tk) {
    return isCountComplete(tk) || hasMovedOn(tk);
  }

  /** True when the task's own work is complete: its count is full, or the event it waits for has happened. */
  function isCountComplete(tk) {
    if (!tk) return false;
    const countIsFull = Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0);
    switch (tk.key) {
      case 'advisorCommitteeAudit':
        return Number(tk.total || 0) > 0 && Number(tk.pending || 0) === 0 && !tk.alert;
      case 'prepareCycle':
        return countIsFull;
      case 'facultyReview':
        return countIsFull && Number(tk.pending || 0) === 0;
      case 'forecastCoverage':
        return isPublished;
      case 'applicationsAndFunding':
        return countIsFull && hasApps && !tk.alert && (hasAssignments || !appWindowOpen);
      case 'rankAndSendOffers': {
        if (tk.annualSummary && tk.annualSummary.hasAnnualRows) {
          const ao = tk.annualSummary;
          return !tk.alert && Number(ao.totalStudents || 0) > 0 &&
            Number(ao.acceptedCount || 0) >= Number(ao.totalStudents || 0) &&
            Number(ao.sentCount || 0) === 0 && Number(ao.notSentCount || 0) === 0;
        }
        const accepted = Number(tk.acceptedCount !== undefined ? tk.acceptedCount : (tk.done || 0));
        const pendingOffers = Number(tk.offersOutCount || 0) + Number(tk.proposedOrReadyCount || 0);
        return hasAssignments && !tk.alert && accepted > 0 && pendingOffers === 0;
      }
      case 'quarterlyCourseNotices':
        return Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0);
      case 'jobDescriptions':
        return Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0);
      case 'annualGradReview':
        return Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0);
      case 'midQuarterCheckIn':
        return Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0);
      case 'courseFeedback':
        return Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0);
      case 'evaluationsAndTimesheets':
        return Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0);
      default:
        return Number(tk.total || 0) > 0 && Number(tk.done || 0) >= Number(tk.total || 0) && !tk.alert;
    }
  }

  // Wave J3 / Wave S / Wave Z / Wave AD: Spotlight Q4 (TA Evaluations) during the active cycle's end-of-quarter evaluation window
  const cal = computeAcademicQuarterStatus_(today, cyc);
  const evalIdx = list.findIndex(function (t) { return t && t.key === 'evaluationsAndTimesheets'; });
  const evalTask = evalIdx !== -1 ? list[evalIdx] : null;
  const qStats = findEvalQuarterStats_(evalTask, cal.evalWindowQuarter, cal.quarterShort);
  const evalQuarterPending = qStats
    ? (qStats.activeAssignments > 0 && qStats.evalCompleted < qStats.activeAssignments)
    : (!isTaskDone(evalTask));
  const evalSpotlightActive = Boolean(cal.matchesActiveCycle && cal.isEvalWindow && evalTask && evalQuarterPending);

  const facOpen = toIsoDateOrEmpty_(cyc.Faculty_Review_Open);
  const facDue = toIsoDateOrEmpty_(cyc.Faculty_Review_Due);
  const appOpen = toIsoDateOrEmpty_(cyc.App_Open_Date);
  const facWindowOpen = Boolean((facOpen && facDue && today >= facOpen && today <= facDue) || (!facOpen && facDue && today <= facDue));
  const appDateWindowOpen = Boolean((appOpen && appDue && today >= appOpen && today <= appDue) || (!appOpen && appDue && today <= appDue));

  function computeActivityState(tk) {
    if (!tk) return 'idle';
    const doneCount = Number(tk.done || 0);
    const pendCount = Number(tk.pending || 0);
    if (tk.key === 'evaluationsAndTimesheets') {
      if (evalSpotlightActive) return 'in_progress';
      if (isTaskDone(tk)) return 'completed';
      if (doneCount > 0 || pendCount > 0 || Number(tk.timesheetUploaded || 0) > 0) return 'in_progress';
      return 'idle';
    }
    if (isCountComplete(tk)) return 'completed';
    if (hasMovedOn(tk)) return 'moved_on';
    switch (tk.key) {
      case 'advisorCommitteeAudit':
        return (Number(tk.total || 0) > 0 && pendCount > 0) ? 'in_progress' : 'idle';
      case 'prepareCycle':
        return doneCount > 0 ? 'in_progress' : 'idle';
      case 'facultyReview':
        return (facWindowOpen || doneCount > 0 || pendCount > 0) ? 'in_progress' : 'idle';
      case 'forecastCoverage':
        return (doneCount > 0 || hasFacultyActivity || Boolean(tk.alert)) ? 'in_progress' : 'idle';
      case 'applicationsAndFunding':
        return (appDateWindowOpen || hasApps || doneCount > 0 || pendCount > 0 || Number(tk.ledgerNeedsReview || 0) > 0) ? 'in_progress' : 'idle';
      case 'rankAndSendOffers':
        return (hasApps || hasAssignments || doneCount > 0 || pendCount > 0) ? 'in_progress' : 'idle';
      case 'quarterlyCourseNotices':
        return (hasCourseAssignments || doneCount > 0 || pendCount > 0) ? 'in_progress' : 'idle';
      case 'jobDescriptions':
        return (hasCourseAssignments || doneCount > 0 || pendCount > 0) ? 'in_progress' : 'idle';
      case 'annualGradReview':
        return (doneCount > 0 || pendCount > 0 || Number(tk.total || 0) > 0) ? 'in_progress' : 'idle';
      case 'midQuarterCheckIn':
        return (doneCount > 0 || pendCount > 0 || Number(tk.invitedCount || 0) > 0) ? 'in_progress' : 'idle';
      case 'courseFeedback':
        return (doneCount > 0 || pendCount > 0 || Number(tk.total || 0) > 0) ? 'in_progress' : 'idle';
      default:
        return (doneCount > 0 || pendCount > 0) ? 'in_progress' : 'idle';
    }
  }

  const manualMap = (statusOverrides && typeof statusOverrides === 'object') ? statusOverrides : {};
  // A task is held by hand only as "in progress" or "complete". A saved "idle" (what turning the
  // toggle off used to save) reads as automatic, so the task follows its counts again.
  const validManualStates = { in_progress: true, completed: true };
  function resolveActivityAndOverride(tk) {
    const rawOv = tk && tk.key ? String(manualMap[tk.key] || '').trim().toLowerCase() : '';
    if (rawOv && validManualStates[rawOv]) {
      return { activityState: rawOv, manualOverride: true };
    }
    return { activityState: computeActivityState(tk), manualOverride: false };
  }

  const explainCtx = {
    pubVer: pubVer,
    isPublished: isPublished,
    hasFacultyActivity: hasFacultyActivity,
    hasApps: hasApps,
    hasAssignments: hasAssignments,
    appDue: appDue,
    appWindowOpen: appWindowOpen,
    evalSpotlightActive: evalSpotlightActive
  };

  /**
   * Wave AS item 2: whether what a task needs first is in place. It checks the real condition
   * (for example, at least one course notice sent), not whether the earlier task is finished.
   * null when there is nothing Launch can check.
   */
  function prerequisiteReady(tk) {
    const someNoticesSent = Number(tQ1.done || 0) > 0;
    switch (tk.key) {
      case 'advisorCommitteeAudit':
        return Number(tk.total || 0) > 0;
      case 'facultyReview':
        return Boolean(facDue);
      case 'forecastCoverage':
        return Number(t1.pending || 0) === 0;
      case 'applicationsAndFunding':
        return isPublished;
      case 'rankAndSendOffers':
        return hasApps;
      case 'quarterlyCourseNotices':
        // The Q1 count is the planned course assignments; open slots in A6 are not assignments.
        return Number(tQ1.total || 0) > 0;
      case 'jobDescriptions':
        return someNoticesSent;
      case 'midQuarterCheckIn':
        return someNoticesSent;
      case 'evaluationsAndTimesheets':
        return someNoticesSent;
      default:
        return null;
    }
  }

  function annotateTask(tk, state) {
    const resolved = resolveActivityAndOverride(tk);
    const cm = explainTaskCheckmark_(tk, isTaskDone(tk), resolved, explainCtx);
    return Object.assign({}, tk, {
      state: state,
      activityState: resolved.activityState,
      manualOverride: resolved.manualOverride,
      movedOnText: resolved.activityState === 'moved_on' ? launchMovedOnText_(tk) : '',
      prerequisiteMet: prerequisiteReady(tk),
      checkmarkStatus: cm,
      checkmarkTooltip: cm.tooltip
    });
  }

  /**
   * Wave AS item 1: the window that makes a task urgent now, or null when it has none.
   * Returns { dueIso, why, isClosed }. A closed window explains an unfinished task but does not
   * put it ahead of a window that is still open.
   */
  function focusWindowFor(tk) {
    if (tk.key === 'evaluationsAndTimesheets' && evalSpotlightActive) {
      return { dueIso: today, why: 'The end-of-quarter TA evaluation window is open for ' + cal.evalWindowLabel + '.' };
    }
    if (tk.key === 'facultyReview' && facDue && facWindowOpen) {
      return { dueIso: facDue, why: 'Faculty course updates are due ' + launchDateWords_(facDue) + ' (' + launchDaysAwayWords_(today, facDue) + ').' };
    }
    if (tk.key === 'facultyReview' && facDue && today > facDue) {
      return { dueIso: facDue, isClosed: true, why: 'Faculty course updates were due ' + launchDateWords_(facDue) + ' (' + launchDaysAwayWords_(today, facDue) + ').' };
    }
    if (tk.key === 'applicationsAndFunding' && appDue && appDateWindowOpen) {
      return { dueIso: appDue, why: 'TA applications are due ' + launchDateWords_(appDue) + ' (' + launchDaysAwayWords_(today, appDue) + ').' };
    }
    if (tk.key === 'applicationsAndFunding' && appDue && today > appDue) {
      return { dueIso: appDue, isClosed: true, why: 'TA applications closed on ' + launchDateWords_(appDue) + ' (' + launchDaysAwayWords_(today, appDue) + ').' };
    }
    const isMidQuarter = cal.matchesActiveCycle && cal.phase === 'INSTRUCTION' && cal.weekNumber >= 4 && cal.weekNumber <= 7;
    const checkInsWaiting = Number(tk.total || 0) > Number(tk.done || 0);
    if (tk.key === 'midQuarterCheckIn' && isMidQuarter && checkInsWaiting) {
      const lastMidQuarterDay = calAddDays_(today, (7 - cal.weekNumber) * 7);
      return { dueIso: lastMidQuarterDay, why: 'It is mid-quarter: ' + cal.label + ', ' + String(cal.weekLabel || '').toLowerCase() + '.' };
    }
    return null;
  }

  /**
   * Wave AS item 1: the tasks to work on now, most urgent first. A task with an open window comes
   * first (soonest due date first), then unfinished tasks past a closed window (most recently due
   * first), then other tasks in progress, then the first task that has not started. A task that is
   * complete, or that the year has moved past, is never offered.
   */
  function buildFocusTasks(annotatedTasks) {
    const candidates = [];
    annotatedTasks.forEach(function (tk, index) {
      if (!tk) return;
      if (tk.activityState === 'completed' || tk.activityState === 'moved_on') return;
      const openWindow = focusWindowFor(tk);
      const windowIsOpen = Boolean(openWindow && !openWindow.isClosed);
      const windowIsClosed = Boolean(openWindow && openWindow.isClosed);
      let tier = 3;
      if (tk.activityState === 'in_progress' || windowIsClosed) tier = 2;
      if (windowIsOpen) tier = 1;
      candidates.push({ task: tk, index: index, tier: tier, openWindow: openWindow, windowIsClosed: windowIsClosed });
    });
    candidates.sort(function (a, b) {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.tier === 1 && a.openWindow.dueIso !== b.openWindow.dueIso) {
        return a.openWindow.dueIso < b.openWindow.dueIso ? -1 : 1;
      }
      // An overdue task comes before work that is only in progress; the most recently due comes first.
      if (a.windowIsClosed !== b.windowIsClosed) return a.windowIsClosed ? -1 : 1;
      if (a.windowIsClosed && a.openWindow.dueIso !== b.openWindow.dueIso) {
        return a.openWindow.dueIso > b.openWindow.dueIso ? -1 : 1;
      }
      return a.index - b.index;
    });
    const reasonByTier = { 1: 'open_window', 2: 'in_progress', 3: 'next_not_started' };
    const focusTasks = [];
    let notStartedOffered = false;
    candidates.forEach(function (candidate) {
      if (candidate.tier === 3 && notStartedOffered) return;
      if (candidate.tier === 3) notStartedOffered = true;
      const tk = candidate.task;
      focusTasks.push({
        key: tk.key,
        cadenceCode: String(tk.cadenceCode || ''),
        label: String(tk.label || ''),
        reason: candidate.windowIsClosed ? 'window_closed' : reasonByTier[candidate.tier],
        why: candidate.openWindow ? candidate.openWindow.why : '',
        dueIso: candidate.openWindow ? candidate.openWindow.dueIso : '',
        detail: String(tk.detail || ''),
        done: Number(tk.done || 0),
        total: Number(tk.total || 0),
        activityState: tk.activityState
      });
    });
    return focusTasks;
  }

  const totalTaskCount = list.length || 12;
  if (evalSpotlightActive) {
    const evalAnnotated = list.map(function (tk, idx) {
      let state = idx === evalIdx ? 'current' : (idx < evalIdx ? 'completed' : 'upcoming');
      if (tk && tk.key === 'advisorCommitteeAudit') {
        state = isTaskDone(tk) ? 'completed' : 'upcoming';
      }
      return annotateTask(tk, state);
    });
    const qNote = qStats
      ? (' (' + qStats.activeAssignments + ' active ' + cal.evalWindowQuarter + ' assignment(s); ' + qStats.readyToPush + ' ready to push, ' + qStats.evalCompleted + ' completed).')
      : '.';
    const evalStepStr = String(evalTask.step !== undefined ? evalTask.step : (evalIdx + 1));
    const evalCodeStr = String(evalTask.cadenceCode || 'Q5');
    return {
      tasks: evalAnnotated,
      focusTasks: buildFocusTasks(evalAnnotated),
      currentTask: {
        step: evalStepStr,
        cadenceCode: evalCodeStr,
        stepLabel: evalCodeStr + ' (Step ' + evalStepStr + ' of ' + totalTaskCount + ') · End of ' + cal.evalWindowLabel,
        key: 'evaluationsAndTimesheets',
        title: 'End of ' + cal.evalWindowLabel + ' (' + cal.weekLabel + '): Send TA Evaluations',
        summary: 'Ready to push ' + cal.evalWindowQuarter + ' confirmed TA assignments to the TA Evaluation System and launch instructor and TA evaluations' + qNote,
        primaryActionLabel: 'Push ' + cal.evalWindowQuarter + ' to TA Evaluations',
        primaryActionView: 'workbench',
        evalWindowQuarter: cal.evalWindowQuarter,
        evalWindowLabel: cal.evalWindowLabel,
        isEvalWindowActive: true
      }
    };
  }

  const hasDownstreamActivity = isPublished || hasFacultyActivity || hasApps || hasAssignments;
  let currentIdx = -1;
  for (let i = 0; i < list.length; i++) {
    const tk = list[i];
    if (tk && tk.key === 'advisorCommitteeAudit' && (hasDownstreamActivity || Number(tk.total || 0) === 0)) {
      continue;
    }
    if (!isTaskDone(tk)) {
      currentIdx = i;
      break;
    }
  }

  const annotated = list.map(function (tk, idx) {
    let state;
    if (tk && tk.key === 'advisorCommitteeAudit') {
      state = isTaskDone(tk) ? 'completed' : (idx === currentIdx ? 'current' : 'upcoming');
    } else {
      state = currentIdx === -1
        ? 'completed'
        : (idx < currentIdx ? 'completed' : (idx === currentIdx ? 'current' : 'upcoming'));
    }
    return annotateTask(tk, state);
  });

  let currentTask;
  if (currentIdx === -1) {
    currentTask = {
      step: String(totalTaskCount),
      cadenceCode: 'Q5',
      stepLabel: 'Year Complete',
      key: 'completed',
      title: 'All Core Workflow Tasks Complete',
      summary: 'All advisor audits, annual TA offers, quarterly course notices, job descriptions, mid-quarter check-ins, course feedback, annual reviews, timesheets, and evaluations for ' + (cycleId || 'this academic year') + ' are complete.',
      primaryActionLabel: 'Open Workbench',
      primaryActionView: 'workbench'
    };
  } else {
    const cur = annotated[currentIdx];
    const curStepStr = String(cur.step !== undefined ? cur.step : (currentIdx + 1));
    const curCodeStr = String(cur.cadenceCode || (Number(curStepStr) <= 7 ? ('A' + curStepStr) : ('Q' + (Number(curStepStr) - 7))));
    currentTask = {
      step: curStepStr,
      cadenceCode: curCodeStr,
      stepLabel: 'Step ' + curStepStr + ' of ' + totalTaskCount,
      key: cur.key,
      title: cur.label,
      summary: cur.detail || (cur.done + ' of ' + cur.total + ' completed.'),
      primaryActionLabel: cur.primaryActionLabel || 'Open Page',
      primaryActionView: cur.view || 'workbench'
    };
  }

  return { tasks: annotated, currentTask: currentTask, focusTasks: buildFocusTasks(annotated) };
}

const WORKFLOW_STEP_SHORT_LABELS_ = {
  advisorCommitteeAudit: 'Advisors',
  prepareCycle: 'Prep',
  facultyReview: 'Faculty',
  forecastCoverage: 'ASE',
  applicationsAndFunding: 'Apply',
  rankAndSendOffers: 'Offers',
  annualGradReview: 'Annual Rev',
  quarterlyCourseNotices: 'Notify',
  jobDescriptions: 'JDs',
  midQuarterCheckIn: 'Check-In',
  courseFeedback: 'Course Fb',
  evaluationsAndTimesheets: 'Evals'
};

/**
 * Pure 8-step workflow timeline summary for the inline progress graphic on LaunchPage (Wave U3).
 * Reuses already-loaded tab arrays with zero extra spreadsheet reads and computes
 * independent step positions for both Current Academic Year and Next Academic Year.
 */
function computeWorkflowTimelineSummary_(opts) {
  const o = opts || {};
  const activeCycleId = String(o.activeCycleId || '').trim();
  const appUrl = String(o.appUrl || '').replace(/\/+$/, '');
  const settings = o.settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const allCycles = Array.isArray(o.allCycles) ? o.allCycles : [];
  const allAssignments = Array.isArray(o.allAssignments) ? o.allAssignments : (Array.isArray(o.assignments) ? o.assignments : []);
  const allAnnualOffers = Array.isArray(o.allAnnualOffers) ? o.allAnnualOffers : (Array.isArray(o.annualOffers) ? o.annualOffers : []);
  const allMidQuarter = Array.isArray(o.allMidQuarterCheckIns) ? o.allMidQuarterCheckIns : (Array.isArray(o.midQuarterCheckIns) ? o.midQuarterCheckIns : []);
  const allSnapshots = Array.isArray(o.allCycleSnapshots) ? o.allCycleSnapshots : (Array.isArray(o.cycleSnapshots) ? o.cycleSnapshots : []);
  const todayIso = o.todayIso || null;

  const gradReviewLinks = o.gradReviewLinks || buildGradReviewLinks_(settings);

  function portalUrlForStep(tk, cid) {
    if (tk.key === 'annualGradReview') return gradReviewLinks.programUrl || '';
    if (tk.key === 'courseFeedback') return gradReviewLinks.releaseUrl || '';
    if (!appUrl) return '';
    const encCid = encodeURIComponent(cid || activeCycleId);
    if (tk.key === 'midQuarterCheckIn') {
      return appUrl + '?view=workbench&cycle=' + encCid + '#checkins';
    }
    const vw = String(tk.view || 'workbench').trim();
    if (vw === 'launch') return appUrl + '?view=launch&cycle=' + encCid;
    if (vw === 'workbench') return appUrl + '?view=workbench&cycle=' + encCid;
    return appUrl + '?view=' + encodeURIComponent(vw);
  }

  function evaluateCycleLifecycle(cid) {
    const targetCid = String(cid || '').trim();
    if (!targetCid) return null;
    if (targetCid === activeCycleId && Array.isArray(o.activeTasks) && o.activeTasks.length) {
      return {
        tasks: o.activeTasks,
        currentTask: o.activeCurrentTask || computeTaskLifecycleState_(o.activeTasks, o.activeCycle || { Cycle_ID: targetCid }, todayIso, allSnapshots).currentTask
      };
    }

    const cidLower = targetCid.toLowerCase();
    const cycRow = allCycles.find(function (c) {
      return String((c && c.Cycle_ID) || '').trim().toLowerCase() === cidLower;
    }) || {};
    const snaps = allSnapshots.filter(function (s) {
      return String((s && s.Cycle_ID) || '').trim().toLowerCase() === cidLower;
    });
    const latestSnap = snaps.length ? snaps[snaps.length - 1] : null;
    const defs = defaultCycleDatesFor_(targetCid);
    const backup = readCycleScheduleBackupForLaunch_(settings, targetCid) || {};
    const rawPub = String(cycRow.Published_Version || '').trim();
    const resolvedPub = (rawPub && rawPub !== 'v0.0')
      ? rawPub
      : ((latestSnap && latestSnap.Version_Label) ? String(latestSnap.Version_Label).trim() : (rawPub || 'v0.0'));

    const normCyc = {
      Cycle_ID: targetCid,
      Status: cycRow.Status || (/-DRYRUN$/i.test(targetCid) ? 'DRY_RUN' : 'DRAFT'),
      Quarter_AU: cycRow.Quarter_AU || defs.quarterAu,
      Quarter_WI: cycRow.Quarter_WI || defs.quarterWi,
      Quarter_SP: cycRow.Quarter_SP || defs.quarterSp,
      Contract_Start_AU: toIsoDateOrEmpty_(cycRow.Contract_Start_AU) || toIsoDateOrEmpty_(backup.Contract_Start_AU) || defs.contractStartAu,
      Contract_Start_WI: toIsoDateOrEmpty_(cycRow.Contract_Start_WI) || toIsoDateOrEmpty_(backup.Contract_Start_WI) || defs.contractStartWi,
      Contract_Start_SP: toIsoDateOrEmpty_(cycRow.Contract_Start_SP) || toIsoDateOrEmpty_(backup.Contract_Start_SP) || defs.contractStartSp,
      Faculty_Review_Open: toIsoDateOrEmpty_(cycRow.Faculty_Review_Open) || toIsoDateOrEmpty_(backup.Faculty_Review_Open),
      Faculty_Review_Due: toIsoDateOrEmpty_(cycRow.Faculty_Review_Due) || toIsoDateOrEmpty_(backup.Faculty_Review_Due),
      App_Open_Date: toIsoDateOrEmpty_(cycRow.App_Open_Date) || toIsoDateOrEmpty_(backup.App_Open_Date),
      App_Due_Date: toIsoDateOrEmpty_(cycRow.App_Due_Date) || toIsoDateOrEmpty_(backup.App_Due_Date),
      Eval_Launch_AU: toIsoDateOrEmpty_(cycRow.Eval_Launch_AU) || toIsoDateOrEmpty_(backup.Eval_Launch_AU),
      Eval_Launch_WI: toIsoDateOrEmpty_(cycRow.Eval_Launch_WI) || toIsoDateOrEmpty_(backup.Eval_Launch_WI),
      Eval_Launch_SP: toIsoDateOrEmpty_(cycRow.Eval_Launch_SP) || toIsoDateOrEmpty_(backup.Eval_Launch_SP),
      Published_Version: resolvedPub,
      Published_At: cycRow.Published_At || (latestSnap && latestSnap.Published_At) || ''
    };

    const cycAsgs = allAssignments.filter(function (a) {
      return String((a && a.Cycle_ID) || '').trim().toLowerCase() === cidLower;
    });
    const cycAnnualOffers = allAnnualOffers.filter(function (ao) {
      return String((ao && ao.Cycle_ID) || '').trim().toLowerCase() === cidLower;
    });
    const cycMq = allMidQuarter.filter(function (ci) {
      return String((ci && ci.Cycle_ID) || '').trim().toLowerCase() === cidLower;
    });
    const m = buildLaunchStageMetrics_({
      cycle: normCyc,
      cycleSnapshots: snaps,
      courses: o.courses || [],
      facultyRequests: o.facultyRequests || [],
      forecastCoverage: o.forecastCoverage || {},
      applications: o.applications || [],
      fundingLedger: o.fundingLedger || [],
      assignments: cycAsgs,
      annualOffers: cycAnnualOffers,
      midQuarterCheckIns: cycMq,
      gradReviewData: o.gradReviewData || {},
      advisorAudit: o.advisorAudit || null,
      emailLog: o.emailLog || [],
      incomingStudents: o.incomingStudents || [],
      roster: o.roster || {},
      transcriptPrefill: o.transcriptPrefill || {}
    });
    const ov = readWorkflowStatusOverridesForLaunch_(settings, targetCid);
    return computeTaskLifecycleState_(m.tasks, normCyc, todayIso, snaps, ov);
  }

  function buildYearMarker(roleObj) {
    if (!roleObj || !roleObj.cycleId) return null;
    const cid = String(roleObj.cycleId).trim();
    const lc = evaluateCycleLifecycle(cid);
    if (!lc || !Array.isArray(lc.tasks)) return null;
    const totalSteps = lc.tasks.length || 12;
    const completedCount = lc.tasks.filter(function (t) {
      const activity = t ? String(t.activityState || (t.state === 'completed' ? 'completed' : '')) : '';
      return activity === 'completed';
    }).length;
    const cur = lc.currentTask || {};
    const stepNum = Math.max(1, Math.min(totalSteps, parseInt(cur.step || '1', 10) || 1));
    const stepObj = lc.tasks[stepNum - 1] || null;
    const currentKey = (cur.key && cur.key !== 'completed')
      ? String(cur.key)
      : (stepObj ? String(stepObj.key) : 'evaluationsAndTimesheets');
    const currentCode = String(
      cur.cadenceCode ||
      (stepObj && stepObj.cadenceCode) ||
      (stepNum <= 7 ? ('A' + stepNum) : ('Q' + (stepNum - 7)))
    );
    const currentTitle = String(cur.title || (stepObj && stepObj.label) || currentCode).trim();
    const summary = String(cur.summary || '').trim();
    return {
      cycleId: cid,
      label: String(roleObj.label || cid).trim(),
      currentStep: stepNum,
      currentCode: currentCode,
      currentKey: currentKey,
      currentTitle: currentTitle,
      summary: summary,
      completedCount: completedCount,
      totalSteps: totalSteps,
      isSelected: cid === activeCycleId
    };
  }

  const activeLc = evaluateCycleLifecycle(activeCycleId) || { tasks: [] };
  const steps = (activeLc.tasks || []).map(function (t, idx) {
    const stepNum = parseInt(t.step || String(idx + 1), 10) || (idx + 1);
    const actState = String(t.activityState || (t.state === 'completed' ? 'completed' : (t.state === 'current' ? 'in_progress' : 'idle')));
    const cadence = String(t.cadence || (stepNum <= 7 ? 'annual' : 'quarterly'));
    const cadenceCode = String(t.cadenceCode || (cadence === 'annual' ? ('A' + stepNum) : ('Q' + (stepNum - 7))));
    return {
      step: stepNum,
      key: String(t.key || ''),
      cadence: cadence,
      cadenceCode: cadenceCode,
      shortLabel: WORKFLOW_STEP_SHORT_LABELS_[t.key] || cadenceCode,
      label: String(t.label || ''),
      done: Number(t.done || 0),
      total: Number(t.total || 0),
      pct: Number(t.pct || 0),
      activityState: actState,
      detail: String(t.detail || ''),
      manualOverride: Boolean(t.manualOverride),
      movedOnText: String(t.movedOnText || ''),
      checkmarkStatus: t.checkmarkStatus || null,
      checkmarkTooltip: String(t.checkmarkTooltip || ''),
      view: String(t.view || 'workbench'),
      portalUrl: portalUrlForStep(t, activeCycleId)
    };
  });

  const sw = o.cycleSwitcher || {};
  return {
    activeCycleId: activeCycleId,
    steps: steps,
    currentAcademicYear: buildYearMarker(sw.currentAcademicYear),
    nextAcademicYear: buildYearMarker(sw.nextAcademicYear)
  };
}

/**
 * Parses a pasted CSV or TSV block of incoming admitted graduate students.
 * Supports headered CSV/TSV with flexible column names and "Last, First" Name cells.
 */
function parseIncomingStudentsCsv_(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  const firstLine = text.split(/\r?\n/)[0] || '';
  const delim = (firstLine.split('\t').length > firstLine.split(',').length) ? '\t' : ',';

  const rows = [];
  let row = [];
  let cell = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(function (v) { return v !== ''; })) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell || row.length) {
    row.push(cell.trim());
    if (row.some(function (v) { return v !== ''; })) rows.push(row);
  }
  if (rows.length < 2) return [];

  const headers = rows[0].map(function (h) {
    return String(h || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  });

  function pick(obj, keys) {
    for (let i = 0; i < keys.length; i++) {
      if (obj[keys[i]] !== undefined && String(obj[keys[i]]).trim() !== '') {
        return String(obj[keys[i]]).trim();
      }
    }
    return '';
  }

  function yesNo(val) {
    return /^(y|yes|true|1|funded)$/i.test(String(val || '').trim()) ? 'YES' : 'NO';
  }

  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const rec = {};
    headers.forEach(function (h, idx) { rec[h] = rows[r][idx] || ''; });
    let firstName = pick(rec, ['first_name', 'first', 'given_name']);
    let lastName = pick(rec, ['last_name', 'last', 'surname', 'family_name']);
    const fullName = pick(rec, ['name', 'student_name', 'full_name']);
    if ((!firstName || !lastName) && fullName) {
      if (fullName.indexOf(',') !== -1) {
        const parts = fullName.split(',');
        if (!lastName) lastName = parts[0].trim();
        if (!firstName) firstName = parts.slice(1).join(' ').trim().split(/\s+/)[0] || '';
      } else {
        const toks = fullName.split(/\s+/).filter(Boolean);
        if (!firstName && toks.length) firstName = toks[0];
        if (!lastName && toks.length > 1) lastName = toks.slice(1).join(' ');
      }
    }
    const email = pick(rec, ['email_or_pending_id', 'email', 'uw_email', 'student_email', 'netid']).toLowerCase();
    if (!firstName && !lastName && !email) continue;
    const fundedAll = pick(rec, ['guaranteed_funding_quarters', 'funded_quarters', 'funding_quarters']).toUpperCase();
    const hasAll = /ALL|3|AY|YEAR/.test(fundedAll);
    const fAu = rec.funded_au !== undefined ? yesNo(rec.funded_au) : ((hasAll || /AU/.test(fundedAll)) ? 'YES' : 'NO');
    const fWi = rec.funded_wi !== undefined ? yesNo(rec.funded_wi) : ((hasAll || /WI/.test(fundedAll)) ? 'YES' : 'NO');
    const fSp = rec.funded_sp !== undefined ? yesNo(rec.funded_sp) : ((hasAll || /SP/.test(fundedAll)) ? 'YES' : 'NO');

    const netIdStatus = pick(rec, ['netid_status']) || (/@uw\.edu$/i.test(email) ? 'ACTIVE_UW' : 'PENDING_NETID');
    out.push({
      Email_Or_Pending_ID: email || ('pending-' + (lastName + '-' + firstName).toLowerCase().replace(/[^a-z0-9]+/g, '-')),
      First_Name: firstName,
      Last_Name: lastName,
      Preferred_First: pick(rec, ['preferred_first', 'preferred_name']),
      Program: pick(rec, ['program', 'degree_program']),
      Subfield: pick(rec, ['subfield', 'track']),
      Entry_Quarter: pick(rec, ['entry_quarter', 'admit_quarter', 'cohort']) || 'AUT27',
      NetID_Status: netIdStatus,
      Funded_AU: fAu,
      Funded_WI: fWi,
      Funded_SP: fSp,
      Notes: pick(rec, ['notes', 'funding_notes']),
      MyGrad_ID: pick(rec, ['mygrad_id', 'student_id', 'studentid', 'system_key', 'systemkey'])
    });
  }
  return out;
}

/**
 * Reads Graduate Review Students tab freshness and cross-checks Incoming_Students
 * and active-cycle Applications to flag newly admitted or missing applicants.
 */
function getRosterFreshnessSummary(cycleId, preloaded) {
  assertAdmin_();
  const pre = (preloaded && typeof preloaded === 'object') ? preloaded : null;
  const settings = (pre && pre.settings) || getSettings_();
  const cycle = (pre && pre.cycle) || getActiveCycleRow_();
  const targetCycle = String(cycleId || cycle.Cycle_ID || settings.ACTIVE_CYCLE_ID);

  let gradActiveCount = 0;
  let gradTotalCount = 0;
  let lastUpdatedAt = '';
  let gradError = (pre && pre.gradError) ? String(pre.gradError) : '';
  const gradEmailSet = new Set();

  if (pre && Array.isArray(pre.gradStudents)) {
    pre.gradStudents.forEach(function (row) {
      const em = String((row && row.Email) || '').trim().toLowerCase();
      if (!em) return;
      gradTotalCount++;
      const st = String((row && row.Status) || '').trim().toUpperCase();
      if (!st || st === 'ACTIVE') {
        gradActiveCount++;
        gradEmailSet.add(em);
      }
      if (row && row.Updated_At) {
        const val = row.Updated_At instanceof Date ? row.Updated_At.toISOString() : String(row.Updated_At).trim();
        if (val > lastUpdatedAt) lastUpdatedAt = val;
      }
    });
  } else {
    try {
      const gss = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(settings.GRAD_REVIEW_SPREADSHEET_ID, 'Graduate Review') : SpreadsheetApp.openById(settings.GRAD_REVIEW_SPREADSHEET_ID));
      const gsh = gss.getSheetByName(settings.GRAD_REVIEW_STUDENTS_SHEET);
      if (gsh && gsh.getLastRow() > 1) {
        const data = gsh.getDataRange().getValues();
        const hdr = data[0].map(function (h) { return String(h || '').trim(); });
        const emailIdx = hdr.indexOf('Email');
        const statusIdx = hdr.indexOf('Status');
        const updIdx = hdr.indexOf('Updated_At');
        for (let i = 1; i < data.length; i++) {
          const em = emailIdx !== -1 ? String(data[i][emailIdx] || '').trim().toLowerCase() : '';
          if (!em) continue;
          gradTotalCount++;
          const st = statusIdx !== -1 ? String(data[i][statusIdx] || '').trim().toUpperCase() : 'ACTIVE';
          if (!st || st === 'ACTIVE') {
            gradActiveCount++;
            gradEmailSet.add(em);
          }
          if (updIdx !== -1 && data[i][updIdx]) {
            const val = data[i][updIdx] instanceof Date ? data[i][updIdx].toISOString() : String(data[i][updIdx]).trim();
            if (val > lastUpdatedAt) lastUpdatedAt = val;
          }
        }
      }
    } catch (e) {
      gradError = e.message;
    }
  }

  // Auto-mark Incoming_Students rows whose UW email now appears in Graduate Review Students
  let incTab = null;
  const incHeaders = SHEET_SCHEMAS_.Incoming_Students;
  const rawIncoming = (pre && Array.isArray(pre.incomingAll)) ? pre.incomingAll : readTabObjects_(CONFIG.TABS.INCOMING_STUDENTS);
  const incomingAll = rawIncoming.filter(function (r) {
    return String(r.Cycle_ID || '') === targetCycle;
  });
  const now = new Date().toISOString();
  let newlyMerged = 0;
  incomingAll.forEach(function (r) {
    const em = String(r.Email_Or_Pending_ID || '').trim().toLowerCase();
    if (em && gradEmailSet.has(em) && !String(r.Merged_To_GradReview_At || '').trim()) {
      if (!incTab) incTab = getTab_(CONFIG.TABS.INCOMING_STUDENTS);
      incTab.getRange(r._rowNumber, incHeaders.indexOf('Merged_To_GradReview_At') + 1).setValue(now);
      r.Merged_To_GradReview_At = now;
      newlyMerged++;
    }
  });

  const rawApplications = (pre && Array.isArray(pre.applications)) ? pre.applications : readTabObjects_(CONFIG.TABS.APPLICATIONS);
  const submittedEmails = new Set(
    rawApplications
      .filter(function (a) { return String(a.Cycle_ID || '') === targetCycle && String(a.Status || '').toUpperCase() === 'SUBMITTED'; })
      .map(function (a) { return String(a.Student_Email || '').trim().toLowerCase(); })
  );

  const incomingActive = incomingAll.filter(function (r) { return !String(r.Merged_To_GradReview_At || '').trim(); });
  const missingIncomingFunded = incomingActive.filter(function (r) {
    const funded = ['Funded_AU', 'Funded_WI', 'Funded_SP'].some(function (k) { return String(r[k] || '').toUpperCase() === 'YES'; });
    const em = String(r.Email_Or_Pending_ID || '').trim().toLowerCase();
    return funded && !submittedEmails.has(em);
  });

  const rawLedger = (pre && Array.isArray(pre.fundingLedger)) ? pre.fundingLedger : readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER);
  const ledgerFundedMissingApp = rawLedger.filter(function (l) {
    const st = String(l.Verification_Status || '').toUpperCase();
    const funded = ['Funded_AU', 'Funded_WI', 'Funded_SP'].some(function (k) { return String(l[k] || '').toUpperCase() === 'YES'; });
    const em = String(l.Student_Email || '').trim().toLowerCase();
    return String(l.Cycle_ID || '') === targetCycle && st === 'GPC_VERIFIED' && funded && em && !submittedEmails.has(em);
  });

  return {
    cycleId: targetCycle,
    gradReviewActiveCount: gradActiveCount,
    gradReviewTotalCount: gradTotalCount,
    lastUpdatedAt: lastUpdatedAt,
    gradReviewError: gradError,
    incomingCount: incomingAll.length,
    incomingPendingCount: incomingActive.length,
    newlyMergedCount: newlyMerged,
    incomingRows: incomingAll,
    missingIncomingFundedCount: missingIncomingFunded.length,
    missingLedgerFundedCount: ledgerFundedMissingApp.length,
    gradReviewRosterUrl: (settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL) + '?view=roster#studentsData'
  };
}

function getActiveTriggerInfo_() {
  try {
    const triggers = ScriptApp.getProjectTriggers();
    const match = triggers.find(function (t) {
      return t.getHandlerFunction() === 'sendWeeklyTimesheetReminders';
    });
    return { installed: Boolean(match), triggerId: match ? match.getUniqueId() : '' };
  } catch (e) {
    return { installed: false, triggerId: '', error: e.message };
  }
}

/**
 * Main data loader for ?view=launch (Launch & Status Dashboard).
 */
function getLaunchDashboardData(cycleId) {
  // Wave AQ9: while the page loads, tabs are read with fewer calls (see "Reads while a page loads" in Config.gs).
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    return buildLaunchDashboardData_(cycleId);
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

/**
 * Wave AX Part 3: Explicit fresh reload (Refresh Status button / post-mutation reload) that
 * bypasses the CacheService snapshot and rewrites a fresh compressed snapshot.
 */
function getLaunchDashboardDataFresh(cycleId) {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    return buildLaunchDashboardData_(cycleId, { bypassCache: true });
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

/**
 * Wave AX Part 3: Lightweight M–F 7 AM–7 PM Pacific 5-minute pre-warmer trigger.
 * Pre-warms Launch & Workbench CacheService snapshots for the active academic year
 * so the first staff click of the morning hits an instant <1 s inline bootstrap cache!
 */
function runBusinessHoursPrewarm_(opts) {
  const force = Boolean(opts && opts.force);
  if (!force && typeof uwIsPacificBusinessHours_ === 'function' && !uwIsPacificBusinessHours_(new Date())) {
    return { skipped: true, reason: 'outside_business_hours' };
  }
  const settings = getSettings_();
  const activeCycle = String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  const gpcEmail = String(settings.GPC_EMAIL || CONFIG.GPC_EMAIL || '').trim().toLowerCase();
  const warmed = [];

  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    const launchHit = !force && typeof uwGetViewSnapshot_ === 'function'
      ? uwGetViewSnapshot_('launch', activeCycle, gpcEmail, settings)
      : null;
    if (!launchHit) {
      const launchData = buildLaunchDashboardData_(activeCycle);
      if (launchData && typeof uwPutViewSnapshot_ === 'function') {
        uwPutViewSnapshot_('launch', activeCycle, gpcEmail, settings, launchData);
        warmed.push('launch:' + activeCycle);
      }
    }
    if (typeof buildWorkbenchData_ === 'function') {
      const wbHit = !force && typeof uwGetViewSnapshot_ === 'function'
        ? uwGetViewSnapshot_('workbench', activeCycle, gpcEmail, settings)
        : null;
      if (!wbHit) {
        const wbData = buildWorkbenchData_(activeCycle);
        if (wbData && typeof uwPutViewSnapshot_ === 'function') {
          uwPutViewSnapshot_('workbench', activeCycle, gpcEmail, settings, wbData);
          warmed.push('workbench:' + activeCycle);
        }
      }
    }
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
  return { skipped: false, cycleId: activeCycle, warmed: warmed };
}

function installBusinessHoursPrewarmTrigger() {
  if (typeof assertAdmin_ === 'function') assertAdmin_();
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'runBusinessHoursPrewarm_') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  ScriptApp.newTrigger('runBusinessHoursPrewarm_').timeBased().everyMinutes(5).create();
  return { ok: true, removedExisting: removed, schedule: 'Every 5 minutes (active M–F 7 AM–7 PM Pacific)' };
}

function removeBusinessHoursPrewarmTrigger() {
  if (typeof assertAdmin_ === 'function') assertAdmin_();
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'runBusinessHoursPrewarm_') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  return { ok: true, removed: removed };
}

/**
 * Wave AZ-1: Compact Applications + Guaranteed-Funding Students summary for the A5 unfold on MyAnthGrad.
 * Pure helper built strictly from already-loaded tab arrays (zero extra spreadsheet reads).
 */
function buildLaunchApplicationsSummary_(applications, cycle, guaranteedCoverage, fundingLedger, incomingStudents) {
  const cyc = cycle || {};
  const cycleId = String(cyc.Cycle_ID || '').trim();
  const qAu = String(cyc.Quarter_AU || 'AU').trim();
  const qWi = String(cyc.Quarter_WI || 'WI').trim();
  const qSp = String(cyc.Quarter_SP || 'SP').trim();
  const isYes = function (v) {
    const s = String(v || '').trim().toUpperCase();
    return s === 'YES' || s === 'TRUE' || s === '1' || s === 'Y';
  };

  const cycApps = (Array.isArray(applications) ? applications : []).filter(function (a) {
    return a && (!cycleId || !a.Cycle_ID || String(a.Cycle_ID).trim() === cycleId);
  });

  let submittedCount = 0;
  let draftCount = 0;
  const appRows = cycApps.map(function (a) {
    const st = String(a.Status || 'DRAFT').trim().toUpperCase();
    if (st === 'SUBMITTED') submittedCount++;
    else if (st === 'DRAFT') draftCount++;
    const em = String(a.Student_Email || '').trim().toLowerCase();
    const fullName = (String(a.First_Name || '').trim() + ' ' + String(a.Last_Name || '').trim()).trim() || em || '—';
    const availQuarters = [];
    if (isYes(a.Avail_AU)) availQuarters.push(qAu);
    if (isYes(a.Avail_WI)) availQuarters.push(qWi);
    if (isYes(a.Avail_SP)) availQuarters.push(qSp);
    const verSt = String(a.Funding_Verification_Status || '').trim().toUpperCase();
    const hasVer = verSt === 'GPC_VERIFIED' || verSt === 'AUTO_VERIFIED';
    const fundedQuarters = [];
    if (hasVer ? isYes(a.Verified_Funded_AU) : isYes(a.Self_Funded_AU)) fundedQuarters.push(qAu);
    if (hasVer ? isYes(a.Verified_Funded_WI) : isYes(a.Self_Funded_WI)) fundedQuarters.push(qWi);
    if (hasVer ? isYes(a.Verified_Funded_SP) : isYes(a.Self_Funded_SP)) fundedQuarters.push(qSp);
    return {
      studentName: fullName,
      studentEmail: em,
      program: String(a.Program || '').trim(),
      subfield: String(a.Subfield || '').trim(),
      status: st,
      availQuarters: availQuarters,
      fundedQuarters: fundedQuarters,
      fundingStatus: verSt || (fundedQuarters.length ? 'UNVERIFIED' : ''),
      submittedAt: toIsoDateOrEmpty_(a.Submitted_At) || toIsoDateOrEmpty_(a.Updated_At) || ''
    };
  });
  appRows.sort(function (a, b) {
    const sa = a.status === 'SUBMITTED' ? 0 : 1;
    const sb = b.status === 'SUBMITTED' ? 0 : 1;
    if (sa !== sb) return sa - sb;
    return String(a.studentName || '').localeCompare(String(b.studentName || ''));
  });

  // Aggregate guaranteed-funding students (one row per student)
  const fundedMap = {};
  const obligations = (guaranteedCoverage && Array.isArray(guaranteedCoverage.obligations)) ? guaranteedCoverage.obligations : [];
  obligations.forEach(function (ob) {
    if (!ob) return;
    const em = String(ob.studentEmail || '').trim().toLowerCase();
    const key = em || String(ob.studentName || '').trim().toLowerCase();
    if (!key) return;
    if (!fundedMap[key]) {
      fundedMap[key] = {
        studentName: String(ob.studentName || em || '—').trim(),
        studentEmail: em,
        program: String(ob.program || '').trim(),
        fundedQuarters: [],
        coveredCount: 0,
        totalCount: 0,
        states: {},
        verificationStatus: String(ob.verificationStatus || '').trim().toUpperCase(),
        assignedCourses: []
      };
    }
    const rec = fundedMap[key];
    const qLbl = String(ob.quarterLabel || ob.quarterKey || '').trim();
    if (qLbl && rec.fundedQuarters.indexOf(qLbl) === -1) rec.fundedQuarters.push(qLbl);
    rec.totalCount++;
    const st = String(ob.state || 'UNASSIGNED').trim().toUpperCase();
    rec.states[st] = true;
    if (st === 'COVERED' || st === 'DOUBLE_BOOKED' || st === 'EXEMPT') rec.coveredCount++;
    if (Array.isArray(ob.assignedCourses) && ob.assignedCourses.length) {
      ob.assignedCourses.forEach(function (cc) {
        const tag = qLbl ? (qLbl + ': ' + cc) : cc;
        if (rec.assignedCourses.indexOf(tag) === -1) rec.assignedCourses.push(tag);
      });
    }
  });

  // Fallback when guaranteedCoverage.obligations wasn't populated (e.g. direct unit tests): include verified ledger/incoming rows.
  if (!obligations.length) {
    (Array.isArray(fundingLedger) ? fundingLedger : []).forEach(function (lr) {
      if (!lr) return;
      if (cycleId && lr.Cycle_ID && String(lr.Cycle_ID).trim() !== cycleId) return;
      const qs = [];
      if (isYes(lr.Funded_AU)) qs.push(qAu);
      if (isYes(lr.Funded_WI)) qs.push(qWi);
      if (isYes(lr.Funded_SP)) qs.push(qSp);
      if (!qs.length) return;
      const em = String(lr.Student_Email || '').trim().toLowerCase();
      const key = em || String(lr.Student_Name || '').trim().toLowerCase();
      if (!key || fundedMap[key]) return;
      fundedMap[key] = {
        studentName: String(lr.Student_Name || em || '—').trim(),
        studentEmail: em,
        program: String(lr.Program || '').trim(),
        fundedQuarters: qs,
        coveredCount: 0,
        totalCount: qs.length,
        states: { UNASSIGNED: true },
        verificationStatus: String(lr.Verification_Status || 'UNVERIFIED').trim().toUpperCase(),
        assignedCourses: []
      };
    });
    (Array.isArray(incomingStudents) ? incomingStudents : []).forEach(function (inc) {
      if (!inc) return;
      if (cycleId && inc.Cycle_ID && String(inc.Cycle_ID).trim() !== cycleId) return;
      const qs = [];
      if (isYes(inc.Funded_AU)) qs.push(qAu);
      if (isYes(inc.Funded_WI)) qs.push(qWi);
      if (isYes(inc.Funded_SP)) qs.push(qSp);
      if (!qs.length) return;
      const em = String(inc.Email_Or_Pending_ID || '').trim().toLowerCase();
      const nm = (String(inc.First_Name || '').trim() + ' ' + String(inc.Last_Name || '').trim()).trim() || em;
      const key = em || nm.toLowerCase();
      if (!key || fundedMap[key]) return;
      fundedMap[key] = {
        studentName: nm,
        studentEmail: em,
        program: String(inc.Program || '').trim(),
        fundedQuarters: qs,
        coveredCount: 0,
        totalCount: qs.length,
        states: { INCOMING_NOT_APPLIED: true },
        verificationStatus: 'INCOMING_ADMIT',
        assignedCourses: []
      };
    });
  }

  const fundedStudents = Object.keys(fundedMap).map(function (k) {
    const r = fundedMap[k];
    let overallState = 'COVERED';
    if (r.states.DOUBLE_BOOKED) overallState = 'DOUBLE_BOOKED';
    else if (r.states.DECLINED_NEEDS_REPLACEMENT) overallState = 'DECLINED_NEEDS_REPLACEMENT';
    else if (r.states.MISSING_APPLICATION) overallState = 'MISSING_APPLICATION';
    else if (r.states.INCOMING_NOT_APPLIED) overallState = 'INCOMING_NOT_APPLIED';
    else if (r.coveredCount < r.totalCount) overallState = 'UNASSIGNED';
    else if (r.states.EXEMPT && r.coveredCount === r.totalCount && !r.states.COVERED) overallState = 'EXEMPT';
    return {
      studentName: r.studentName,
      studentEmail: r.studentEmail,
      program: r.program,
      fundedQuarters: r.fundedQuarters,
      coveredCount: r.coveredCount,
      totalCount: r.totalCount,
      state: overallState,
      verificationStatus: r.verificationStatus,
      assignedCourses: r.assignedCourses
    };
  }).sort(function (a, b) {
    return String(a.studentName || '').localeCompare(String(b.studentName || ''));
  });

  return {
    totalCount: appRows.length,
    submittedCount: submittedCount,
    draftCount: draftCount,
    applications: appRows,
    fundedStudents: fundedStudents
  };
}

function buildLaunchDashboardData_(cycleId) {
  const opts = arguments.length > 1 ? arguments[1] : null;
  // Wave AQ9: time the steps of this load for the staff timing readout.
  if (typeof uwTimingStart_ === 'function') uwTimingStart_();
  const markStep = typeof uwTimingMark_ === 'function' ? uwTimingMark_ : function () {};
  const email = assertAdmin_();
  const settings = getSettings_();
  const bypassCache = Boolean(opts && opts.bypassCache);
  const cacheCycleId = String(cycleId || '').trim() || String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  if (!bypassCache && typeof uwGetViewSnapshot_ === 'function') {
    const cached = uwGetViewSnapshot_('launch', cacheCycleId, email, settings);
    if (cached) return cached;
  }
  const allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
  const defaultActiveCycle = String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID).trim();
  const resolvedCycleInfo = typeof resolveExistingOrPromotedCycleId_ === 'function'
    ? resolveExistingOrPromotedCycleId_(cycleId, allCycles, defaultActiveCycle)
    : (function () {
        const req = String(cycleId || '').trim();
        if (!req) return { cycleId: defaultActiveCycle, promotedFromCycleId: '' };
        const exact = allCycles.find(function (c) {
          return String((c && c.Cycle_ID) || '').trim().toLowerCase() === req.toLowerCase();
        });
        if (exact) return { cycleId: String(exact.Cycle_ID).trim(), promotedFromCycleId: '' };
        if (/-DRYRUN$/i.test(req)) {
          const liveCand = req.replace(/-DRYRUN$/i, '');
          const liveHit = allCycles.find(function (c) {
            return String((c && c.Cycle_ID) || '').trim().toLowerCase() === liveCand.toLowerCase();
          });
          if (liveHit) return { cycleId: String(liveHit.Cycle_ID).trim(), promotedFromCycleId: req };
          if (defaultActiveCycle && defaultActiveCycle.toLowerCase() === liveCand.toLowerCase()) {
            return { cycleId: defaultActiveCycle, promotedFromCycleId: req };
          }
        }
        return { cycleId: req, promotedFromCycleId: '' };
      })();
  const targetCycleId = String(resolvedCycleInfo.cycleId || defaultActiveCycle).trim();
  const promotedFromCycleId = String(resolvedCycleInfo.promotedFromCycleId || '').trim();

  // Wave G6: auto-transition ACCEPTED -> ACTIVE and ACTIVE -> COMPLETED safely before reading Assignments
  try {
    if (typeof syncAssignmentLifecycleStatuses_ === 'function') {
      syncAssignmentLifecycleStatuses_(targetCycleId);
    }
  } catch (lifecycleErr) {
    Logger.log('Launch lifecycle status sync skipped: ' + lifecycleErr.message);
  }

  markStep('Start-up and assignment status sync');
  // Wave AX Part 2: Batch-preload all Master tabs needed by Launch in ONE Sheets v4 batchGet call.
  if (typeof uwLoadReadsPreload_ === 'function') {
    uwLoadReadsPreload_(null, [
      CONFIG.TABS.CYCLES,
      CONFIG.TABS.SETTINGS,
      CONFIG.TABS.CYCLE_SNAPSHOTS,
      CONFIG.TABS.COURSES,
      CONFIG.TABS.CRITERIA_CATALOG,
      CONFIG.TABS.COURSE_CRITERIA_MAP,
      CONFIG.TABS.FACULTY_REQUESTS,
      CONFIG.TABS.APPLICATIONS,
      CONFIG.TABS.ASSIGNMENTS,
      CONFIG.TABS.STUDENT_FUNDING_LEDGER,
      CONFIG.TABS.ANNUAL_OFFERS,
      CONFIG.TABS.MID_QUARTER_CHECKINS,
      CONFIG.TABS.INCOMING_STUDENTS,
      CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL,
      CONFIG.TABS.AUDIT_LOG,
      CONFIG.TABS.EMAIL_LOG
    ], { label: 'Master batchGet (Launch)' });
  }
  const targetCycleLower = targetCycleId.toLowerCase();
  const matchingCycleRows = allCycles.filter(function (c) {
    return String(c.Cycle_ID || '').trim().toLowerCase() === targetCycleLower;
  });
  const dateFieldKeys = [
    'Faculty_Review_Open', 'Faculty_Review_Due', 'App_Open_Date', 'App_Due_Date',
    'Contract_Start_AU', 'Contract_Start_WI', 'Contract_Start_SP',
    'Eval_Launch_AU', 'Eval_Launch_WI', 'Eval_Launch_SP'
  ];
  let foundCycleRow = null;
  if (matchingCycleRows.length === 1) {
    foundCycleRow = matchingCycleRows[0];
  } else if (matchingCycleRows.length > 1) {
    foundCycleRow = matchingCycleRows.slice().sort(function (a, b) {
      const scoreA = dateFieldKeys.filter(function (k) { return Boolean(toIsoDateOrEmpty_(a[k])); }).length;
      const scoreB = dateFieldKeys.filter(function (k) { return Boolean(toIsoDateOrEmpty_(b[k])); }).length;
      if (scoreA !== scoreB) return scoreB - scoreA;
      return Number(b._rowNumber || 0) - Number(a._rowNumber || 0);
    })[0];
  }
  const cycleRow = foundCycleRow || (cycleId ? {} : getActiveCycleRow_());
  const defaults = defaultCycleDatesFor_(targetCycleId);
  const savedScheduleBackup = readCycleScheduleBackupForLaunch_(settings, targetCycleId) || {};

  const allCycleSnapshots = readTabObjects_(CONFIG.TABS.CYCLE_SNAPSHOTS);
  const cycleSnapshots = allCycleSnapshots.filter(function (s) {
    return String(s.Cycle_ID || '').trim().toLowerCase() === targetCycleLower;
  });
  const latestSnap = cycleSnapshots.length ? cycleSnapshots[cycleSnapshots.length - 1] : null;
  const resolvedPubVer = (cycleRow.Published_Version && String(cycleRow.Published_Version).trim() !== 'v0.0')
    ? String(cycleRow.Published_Version).trim()
    : ((latestSnap && latestSnap.Version_Label) ? String(latestSnap.Version_Label).trim() : (cycleRow.Published_Version || 'v0.0'));

  const normalizedCycle = {
    Cycle_ID: targetCycleId,
    Status: cycleRow.Status || (/-DRYRUN$/i.test(targetCycleId) ? 'DRY_RUN' : 'DRAFT'),
    Quarter_AU: cycleRow.Quarter_AU || defaults.quarterAu,
    Quarter_WI: cycleRow.Quarter_WI || defaults.quarterWi,
    Quarter_SP: cycleRow.Quarter_SP || defaults.quarterSp,
    Contract_Start_AU: toIsoDateOrEmpty_(cycleRow.Contract_Start_AU) || toIsoDateOrEmpty_(savedScheduleBackup.Contract_Start_AU) || defaults.contractStartAu,
    Contract_Start_WI: toIsoDateOrEmpty_(cycleRow.Contract_Start_WI) || toIsoDateOrEmpty_(savedScheduleBackup.Contract_Start_WI) || defaults.contractStartWi,
    Contract_Start_SP: toIsoDateOrEmpty_(cycleRow.Contract_Start_SP) || toIsoDateOrEmpty_(savedScheduleBackup.Contract_Start_SP) || defaults.contractStartSp,
    Faculty_Review_Open: toIsoDateOrEmpty_(cycleRow.Faculty_Review_Open) || toIsoDateOrEmpty_(savedScheduleBackup.Faculty_Review_Open),
    Faculty_Review_Due: toIsoDateOrEmpty_(cycleRow.Faculty_Review_Due) || toIsoDateOrEmpty_(savedScheduleBackup.Faculty_Review_Due),
    App_Open_Date: toIsoDateOrEmpty_(cycleRow.App_Open_Date) || toIsoDateOrEmpty_(savedScheduleBackup.App_Open_Date),
    App_Due_Date: toIsoDateOrEmpty_(cycleRow.App_Due_Date) || toIsoDateOrEmpty_(savedScheduleBackup.App_Due_Date),
    Eval_Launch_AU: toIsoDateOrEmpty_(cycleRow.Eval_Launch_AU) || toIsoDateOrEmpty_(savedScheduleBackup.Eval_Launch_AU),
    Eval_Launch_WI: toIsoDateOrEmpty_(cycleRow.Eval_Launch_WI) || toIsoDateOrEmpty_(savedScheduleBackup.Eval_Launch_WI),
    Eval_Launch_SP: toIsoDateOrEmpty_(cycleRow.Eval_Launch_SP) || toIsoDateOrEmpty_(savedScheduleBackup.Eval_Launch_SP),
    Published_Version: resolvedPubVer,
    Published_At: cycleRow.Published_At || (latestSnap && latestSnap.Published_At) || '',
    Published_Doc_URL: cycleRow.Published_Doc_URL || (latestSnap && latestSnap.Export_Doc_ID ? ('https://docs.google.com/document/d/' + latestSnap.Export_Doc_ID + '/edit') : ''),
    Published_PDF_URL: cycleRow.Published_PDF_URL || (latestSnap && latestSnap.Export_PDF_ID ? ('https://drive.google.com/file/d/' + latestSnap.Export_PDF_ID + '/view') : '')
  };
  const isCustomDates = Boolean(
    normalizedCycle.Faculty_Review_Open || normalizedCycle.Faculty_Review_Due ||
    normalizedCycle.App_Open_Date || normalizedCycle.App_Due_Date ||
    normalizedCycle.Eval_Launch_AU || normalizedCycle.Eval_Launch_WI || normalizedCycle.Eval_Launch_SP ||
    normalizedCycle.Contract_Start_AU !== defaults.contractStartAu ||
    normalizedCycle.Contract_Start_WI !== defaults.contractStartWi ||
    normalizedCycle.Contract_Start_SP !== defaults.contractStartSp
  );

  const courses = readTabObjects_(CONFIG.TABS.COURSES);
  const mapRows = readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP);
  const facultyRequests = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS);
  markStep('Year dates, snapshots and course tabs');
  const rawForecastAll = readLiveForecastRows_();
  markStep('Course forecast');
  const rawForecast = typeof filterForecastRowsForCycle_ === 'function'
    ? filterForecastRowsForCycle_(rawForecastAll, normalizedCycle)
    : rawForecastAll;
  const forecastCoverage = checkForecastCoverage_(courses, mapRows, rawForecast);

  const forecastRaw = rawForecast.map(function (r) {
    const p = String(r.Prefix || '').trim();
    const n = String(r['Course #'] || '').trim();
    const q = String(r.Quarter || '').trim();
    const y = String(r.Year || '').trim();
    return {
      quarterKey: q.slice(0, 2).toUpperCase(),
      quarterLabel: (q + ' ' + y).trim(),
      prefixKey: p.replace(/\s+/g, '').toUpperCase(),
      displayCode: (p + ' ' + n).trim(),
      normalizedCode: normCodeKey_(p + n),
      tasNeeded: Number(r['# TAs'] || 0)
    };
  }).filter(function (c) { return c.normalizedCode && c.tasNeeded > 0; });
  const forecast = typeof filterExcludedCourseFill_ === 'function'
    ? filterExcludedCourseFill_(forecastRaw, targetCycleId, settings)
    : forecastRaw;

  const applications = readTabObjects_(CONFIG.TABS.APPLICATIONS);
  const submittedApps = applications.filter(function (a) {
    return String(a.Cycle_ID) === targetCycleId && String(a.Status).toUpperCase() === 'SUBMITTED';
  });
  const allAssignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const assignments = allAssignments.filter(function (a) {
    return String(a.Cycle_ID) === targetCycleId;
  });
  const fundingLedger = readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER);
  const incomingStudents = readTabObjects_(CONFIG.TABS.INCOMING_STUDENTS);
  const emailLog = readTabObjects_(CONFIG.TABS.EMAIL_LOG);
  const auditLog = readTabObjects_(CONFIG.TABS.AUDIT_LOG);
  const transcriptPrefill = readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
  let allAnnualOffers = [];
  let annualOffers = [];
  try {
    const aoTab = (CONFIG.TABS && CONFIG.TABS.ANNUAL_OFFERS) || 'Annual_Offers';
    if (aoTab) {
      const ss = getMasterSpreadsheet_();
      if (ss && ss.getSheetByName && ss.getSheetByName(aoTab)) {
        allAnnualOffers = readTabObjects_(aoTab);
        annualOffers = allAnnualOffers.filter(function (ao) {
          return !ao.Cycle_ID || String(ao.Cycle_ID).trim() === targetCycleId;
        });
      }
    }
  } catch (_) {
    allAnnualOffers = [];
    annualOffers = [];
  }
  let allMidQuarterCheckIns = [];
  let midQuarterCheckIns = [];
  try {
    const mqTab = CONFIG.TABS && CONFIG.TABS.MID_QUARTER_CHECKINS;
    if (mqTab) {
      const ss = getMasterSpreadsheet_();
      if (ss && ss.getSheetByName && ss.getSheetByName(mqTab)) {
        // Launch only counts check-ins. The answers and notes are blanked here so they can
        // never reach the page, whoever is looking.
        allMidQuarterCheckIns = readTabObjects_(mqTab).map(function (ci) {
          return Object.assign({}, ci, { Going_Well: '', Could_Be_Improved: '', GPC_Notes: '' });
        });
        midQuarterCheckIns = allMidQuarterCheckIns.filter(function (ci) {
          return !ci.Cycle_ID || String(ci.Cycle_ID).trim() === targetCycleId;
        });
      }
    }
  } catch (_) {
    allMidQuarterCheckIns = [];
    midQuarterCheckIns = [];
  }

  markStep('Applications, assignments, ledgers and logs');
  const appUrl = getAppUrl_();
  const gradReviewData = readGradReviewDataForLaunch_(settings);
  markStep('Graduate Review data');
  const roster = getRosterFreshnessSummary(targetCycleId, {
    settings: settings,
    cycle: normalizedCycle,
    gradStudents: gradReviewData.students,
    gradError: gradReviewData.error,
    incomingAll: incomingStudents,
    applications: applications,
    fundingLedger: fundingLedger
  });
  markStep('Roster freshness');
  const gradReviewSummary = buildGradReviewLaunchMetrics_(gradReviewData, normalizedCycle);
  const gradReviewLinks = buildGradReviewLinks_(settings);

  const distinctPrefillStudents = new Set(
    transcriptPrefill
      .filter(function (r) {
        const cid = String(r.Criterion_ID || '').trim();
        return cid !== '__MYGRAD_ID__' && cid !== '__MYGRAD_SNAPSHOT__';
      })
      .map(function (r) { return String(r.Student_Email || '').trim().toLowerCase(); })
      .filter(Boolean)
  ).size;
  const mygradIdSyncedCount = new Set(
    transcriptPrefill
      .filter(function (r) { return String(r.MyGrad_ID || '').trim() !== ''; })
      .map(function (r) { return String(r.Student_Email || '').trim().toLowerCase(); })
      .filter(Boolean)
  ).size;
  let lastPrefillSyncAt = '';
  transcriptPrefill.forEach(function (r) {
    const ts = String(r.Synced_At || '');
    if (ts > lastPrefillSyncAt) lastPrefillSyncAt = ts;
  });

  const transcriptPrefillSummary = {
    studentCount: distinctPrefillStudents,
    mygradIdSyncedCount: mygradIdSyncedCount,
    rowCount: transcriptPrefill.length,
    lastSyncedAt: lastPrefillSyncAt
  };

  const academicCalendar = computeAcademicQuarterStatus_(null, normalizedCycle);
  markStep('Transcript counts and calendar');
  const advisorAuditLog = readAdvisorCommitteeAuditLogForLaunch_(settings);
  markStep('Advisor committee audit log');
  const advisorAudit = buildAdvisorCommitteeAudit_(
    gradReviewData.students || [],
    transcriptPrefill,
    incomingStudents,
    advisorAuditLog,
    academicCalendar
  );

  const analytics = computeWorkbenchAnalytics_(submittedApps, assignments, forecast, normalizedCycle);
  const fullCoverage = computeGuaranteedFundingCoverage_(submittedApps, assignments, normalizedCycle, fundingLedger, incomingStudents);
  analytics.guaranteedCoverage = fullCoverage;
  const metrics = buildLaunchStageMetrics_({
    cycle: normalizedCycle,
    cycleSnapshots: cycleSnapshots,
    courses: courses,
    facultyRequests: facultyRequests,
    forecastCoverage: forecastCoverage,
    applications: applications,
    fundingLedger: fundingLedger,
    assignments: assignments,
    annualOffers: annualOffers,
    midQuarterCheckIns: midQuarterCheckIns,
    gradReview: gradReviewSummary,
    advisorAudit: advisorAudit,
    emailLog: emailLog,
    incomingStudents: incomingStudents,
    roster: roster,
    transcriptPrefill: transcriptPrefillSummary,
    analytics: analytics
  });
  const lifecycle = computeLifecycleStageState_(metrics.stages, normalizedCycle, null, cycleSnapshots);
  metrics.stages = lifecycle.stages;
  metrics.currentStage = lifecycle.currentStage;
  const statusOverrides = readWorkflowStatusOverridesForLaunch_(settings, targetCycleId);
  const taskLifecycle = computeTaskLifecycleState_(metrics.tasks, normalizedCycle, null, cycleSnapshots, statusOverrides);
  metrics.tasks = taskLifecycle.tasks;
  metrics.currentTask = taskLifecycle.currentTask;
  metrics.focusTasks = taskLifecycle.focusTasks;
  // Wave AS item 2: who is still outstanding for each task (built from rows already read above).
  const canSeeCheckInNames = typeof canReadMidQuarterResponses_ === 'function'
    ? canReadMidQuarterResponses_(email, settings)
    : false;
  const outstandingByTask = buildLaunchOutstanding_({
    cycle: normalizedCycle,
    courses: courses,
    facultyRequests: facultyRequests,
    applications: applications,
    assignments: assignments,
    midQuarterCheckIns: midQuarterCheckIns
  }, { canSeeCheckInNames: canSeeCheckInNames });
  metrics.tasks = attachLaunchOutstanding_(metrics.tasks, outstandingByTask);

  const freshness = buildLaunchFreshness_({
    roster: roster,
    incomingStudents: incomingStudents,
    transcriptPrefill: transcriptPrefill,
    fundingLedger: fundingLedger,
    cycleSnapshots: cycleSnapshots,
    midQuarterCheckIns: midQuarterCheckIns,
    cycle: normalizedCycle,
    auditLog: auditLog,
    emailLog: emailLog
  });

  const isDryRunCycle = String(normalizedCycle.Status || '').toUpperCase() === 'DRY_RUN' ||
    /-DRYRUN$/i.test(String(normalizedCycle.Cycle_ID || ''));
  const safeModeActive = typeof resolveSafeModeActive_ === 'function'
    ? resolveSafeModeActive_(settings, normalizedCycle)
    : (typeof isSafeModeActive_ === 'function'
      ? Boolean(isSafeModeActive_(settings, normalizedCycle))
      : (String(settings.SAFE_MODE_EMAIL_ONLY || '').toUpperCase() === 'TRUE' || isDryRunCycle));

  const cycleSwitcher = buildCycleSwitcherInfo_(allCycles, targetCycleId, academicCalendar);
  const workflowTimeline = computeWorkflowTimelineSummary_({
    activeCycleId: targetCycleId,
    activeCycle: normalizedCycle,
    activeTasks: metrics.tasks,
    activeCurrentTask: metrics.currentTask,
    cycleSwitcher: cycleSwitcher,
    allCycles: allCycles,
    courses: courses,
    facultyRequests: facultyRequests,
    forecastCoverage: forecastCoverage,
    applications: applications,
    allAssignments: allAssignments,
    allAnnualOffers: allAnnualOffers,
    fundingLedger: fundingLedger,
    incomingStudents: incomingStudents,
    allMidQuarterCheckIns: allMidQuarterCheckIns,
    allCycleSnapshots: allCycleSnapshots,
    gradReviewData: gradReviewData,
    gradReviewLinks: gradReviewLinks,
    advisorAudit: advisorAudit,
    emailLog: emailLog,
    transcriptPrefill: transcriptPrefillSummary,
    roster: roster,
    settings: settings,
    appUrl: appUrl
  });
  const bookmarkletLinks = (typeof BOOKMARKLET_README_URLS_ !== 'undefined' && BOOKMARKLET_README_URLS_)
    ? BOOKMARKLET_README_URLS_
    : LAUNCH_FALLBACK_BOOKMARKLET_URLS_;
  const prefillBridgeRaw = buildTranscriptPrefillBridgeConfig_(settings);
  // Wave AX Part 3: Omit heavy prefillBridge.rules from initial Launch payload (getTranscriptPrefillBridgeConfig() loads them on demand).
  const prefillBridge = Object.assign({}, prefillBridgeRaw, {
    ruleCount: Array.isArray(prefillBridgeRaw && prefillBridgeRaw.rules) ? prefillBridgeRaw.rules.length : 0,
    rules: []
  });

  markStep('Counts, task status and timeline');
  // Wave L12: Load isolated Safe-Mode TA Evaluation Sandbox state when Safe Mode or Dry-Run is active
  let safeModeEvaluations = { count: 0, byStatus: {}, rows: [] };
  if (safeModeActive || isDryRunCycle) {
    try {
      if (typeof getSafeModeEvaluationState_ === 'function') {
        safeModeEvaluations = getSafeModeEvaluationState_(targetCycleId) || safeModeEvaluations;
      } else {
        const smTabName = (CONFIG.TABS && CONFIG.TABS.TA_EVALUATIONS_SAFEMODE) || 'TA_Evaluations_SafeMode';
        const ss = getMasterSpreadsheet_();
        const smSheet = ss && ss.getSheetByName ? ss.getSheetByName(smTabName) : null;
        if (smSheet) {
          const allSmRows = readTabObjects_(smTabName).filter(function (r) {
            return !r.Cycle_ID || String(r.Cycle_ID).trim() === targetCycleId;
          });
          const byStatus = {};
          const rows = allSmRows.map(function (r) {
            const st = String(r.Status || 'NOT_STARTED').trim().toUpperCase();
            byStatus[st] = (byStatus[st] || 0) + 1;
            const tok = String(r.Secure_Token || '').trim();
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
              formUrl: tok ? (appUrl + '?view=ta-eval-sandbox&token=' + encodeURIComponent(tok)) : '',
              pdfUrl: String(r.Final_PDF_Link || '').trim()
            };
          });
          safeModeEvaluations = { count: rows.length, byStatus: byStatus, rows: rows };
        }
      }
    } catch (_) {
      safeModeEvaluations = { count: 0, byStatus: {}, rows: [] };
    }
  }

  // Wave O7: Load live TA_Evaluations summary when in Live Mode
  let liveTaEvaluations = null;
  if (!safeModeActive && !isDryRunCycle) {
    try {
      if (typeof getLiveTaEvaluationsSummary === 'function') {
        liveTaEvaluations = getLiveTaEvaluationsSummary();
      }
    } catch (_) {
      liveTaEvaluations = { term: '', total: 0, byStatus: {}, rows: [] };
    }
  }

  // Load companion TA_Evaluations Settings tab deadlines (always read-only here; writes blocked in Safe Mode)
  let taEvalDeadlines = null;
  try {
    if (typeof readExternalTaEvalSettings_ === 'function') {
      const extSet = readExternalTaEvalSettings_(settings);
      taEvalDeadlines = {
        exists: Boolean(extSet && extSet.exists),
        settingsTabGid: extSet ? extSet.settingsTabGid : null,
        settingsTabUrl: (extSet && extSet.settingsTabUrl) || ('https://docs.google.com/spreadsheets/d/' + settings.TA_EVAL_SPREADSHEET_ID + '/edit'),
        stepDaysBeforeEnd: (extSet && extSet.parsed && extSet.parsed.stepDaysBeforeEnd) || { prof_eval: 14, ta_respond: 7, prof_sign: 0 },
        minStepDays: (extSet && extSet.parsed && extSet.parsed.minStepDays !== undefined) ? extSet.parsed.minStepDays : 3,
        dueDays: (extSet && extSet.parsed && extSet.parsed.dueDays !== undefined) ? extSet.parsed.dueDays : 14,
        reminderIntervalDays: (extSet && extSet.parsed && extSet.parsed.reminderIntervalDays !== undefined) ? extSet.parsed.reminderIntervalDays : 5,
        maxReminders: (extSet && extSet.parsed && extSet.parsed.maxReminders !== undefined) ? extSet.parsed.maxReminders : 2,
        tokenTtlDays: (extSet && extSet.parsed && extSet.parsed.tokenTtlDays !== undefined) ? extSet.parsed.tokenTtlDays : 30,
        quarterEndDates: (extSet && extSet.parsed && extSet.parsed.quarterEndDates) || Object.assign({}, QUARTER_END_DATES_),
        error: (extSet && extSet.error) || ''
      };
    }
  } catch (extSetErr) {
    taEvalDeadlines = {
      exists: false,
      settingsTabGid: null,
      settingsTabUrl: 'https://docs.google.com/spreadsheets/d/' + settings.TA_EVAL_SPREADSHEET_ID + '/edit',
      stepDaysBeforeEnd: { prof_eval: 14, ta_respond: 7, prof_sign: 0 },
      minStepDays: 3,
      dueDays: 14,
      reminderIntervalDays: 5,
      maxReminders: 2,
      tokenTtlDays: 30,
      quarterEndDates: Object.assign({}, QUARTER_END_DATES_),
      error: extSetErr && extSetErr.message ? extSetErr.message : String(extSetErr)
    };
  }

  const gpcEmailNorm = String(settings.GPC_EMAIL || CONFIG.GPC_EMAIL || '').trim().toLowerCase();
  const advisorEmailNorm = String(settings.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL || '').trim().toLowerCase();
  markStep('TA evaluation data');
  const rawAdminList = Array.isArray(settings.ADMIN_EMAILS) ? settings.ADMIN_EMAILS : (CONFIG.ADMIN_EMAILS || []);
  const canonicalAdmins = [];
  [gpcEmailNorm, advisorEmailNorm].concat(rawAdminList).forEach(function (em) {
    const clean = String(em || '').trim().toLowerCase();
    if (clean && canonicalAdmins.indexOf(clean) === -1) canonicalAdmins.push(clean);
  });
  const additionalAdminEmails = canonicalAdmins.filter(function (em) {
    return em !== gpcEmailNorm && em !== advisorEmailNorm;
  });

  // Wave AX Part 3: LaunchPage reads metrics.tasks (keep computeLaunchDashboardMetrics_ untouched for unit tests).
  const payloadMetrics = Object.assign({}, metrics);
  delete payloadMetrics.stages;

  const result = {
    viewerEmail: email,
    appUrl: appUrl,
    studentApplyUrl: appUrl + '?view=apply',
    aseDocUrl: appUrl + '?view=ase-doc',
    myGradUrl: prefillBridge.myGradUrl,
    prefillBridge: prefillBridge,
    academicCalendarUrl: UW_ACADEMIC_CALENDAR_URL_,
    academicCalendar: academicCalendar,
    // Wave AQ2: the status strip for the year this data describes (the page can change year without reloading).
    statusStripHtml: typeof taStatusStripHtmlFor_ === 'function' ? taStatusStripHtmlFor_(settings, targetCycleId, allCycles) : null,
    // Wave AQ9: where the time went, for the staff timing readout (address ends with &timing=1).
    loadTiming: typeof uwTimingReport_ === 'function' ? uwTimingReport_() : null,
    cycleSwitcher: cycleSwitcher,
    bookmarkletLinks: bookmarkletLinks,
    links: {
      UW_ACADEMIC_CALENDAR_URL: UW_ACADEMIC_CALENDAR_URL_,
      academicCalendarUrl: UW_ACADEMIC_CALENDAR_URL_
    },
    safeModeActive: safeModeActive,
    safeModeEmailOnly: String(settings.SAFE_MODE_EMAIL_ONLY || '').toUpperCase().trim() === 'TRUE',
    isGpc: Boolean(gpcEmailNorm && String(email || '').trim().toLowerCase() === gpcEmailNorm),
    isAdvisor: Boolean(email && (typeof parseUwEmailList_ === 'function'
      ? parseUwEmailList_(settings.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL)
      : String(settings.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL || '').toLowerCase().split(/[,;\s]+/).filter(Boolean)
    ).indexOf(String(email || '').trim().toLowerCase()) !== -1),
    isDryRunCycle: isDryRunCycle,
    activePortalCycleId: String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim(),
    promotedFromCycleId: promotedFromCycleId,
    safeModeEvaluations: safeModeEvaluations,
    liveTaEvaluations: liveTaEvaluations,
    taEvalDeadlines: taEvalDeadlines,
    cyclesList: allCycles.map(function (c) { return String(c.Cycle_ID || '').trim(); }).filter(Boolean),
    cycle: normalizedCycle,
    cycleDefaults: defaults,
    isCustomDates: isCustomDates,
    freshness: freshness,
    gpc: {
      name: settings.GPC_NAME || CONFIG.GPC_NAME,
      email: gpcEmailNorm,
      advisorName: String(settings.ADVISOR_NAME || CONFIG.ADVISOR_NAME || '').trim(),
      advisorEmail: advisorEmailNorm,
      additionalAdminEmails: additionalAdminEmails,
      adminEmails: canonicalAdmins,
      senderPreview: senderDisplayName_(settings)
    },
    transcriptPrefill: transcriptPrefillSummary,
    roster: roster,
    applicationsSummary: buildLaunchApplicationsSummary_(applications, normalizedCycle, fullCoverage, fundingLedger, incomingStudents),
    facultyCourseRows: buildLaunchFacultyCourseRows_(courses, facultyRequests, targetCycleId),
    jobDescriptionRows: buildLaunchJobDescriptionRows_(assignments, targetCycleId),
    midQuarterCheckInTable: buildLaunchMidQuarterRows_(assignments, midQuarterCheckIns, targetCycleId, canSeeCheckInNames),
    metrics: payloadMetrics,
    annualOffers: payloadMetrics.annualOffers,
    advisorAudit: advisorAudit,
    gradReviewSummary: gradReviewSummary,
    gradReviewLinks: gradReviewLinks,
    workflowTimeline: workflowTimeline,
    midQuarterInviteTemplate: typeof buildDefaultMidQuarterInviteTemplate_ === 'function'
      ? buildDefaultMidQuarterInviteTemplate_(settings)
      : null,
    portalLinks: [
      { view: 'ase-doc', label: 'ASE Document & History', url: appUrl + '?view=ase-doc', badge: metrics.drilldownBadges['ase-doc'] },
      { view: 'faculty-update', label: 'Faculty Course Update', url: appUrl + '?view=faculty-update', badge: metrics.drilldownBadges['faculty-update'] },
      { view: 'curation', label: 'ASE Document Editor', url: appUrl + '?view=curation', badge: metrics.drilldownBadges.curation },
      { view: 'apply', label: 'Student TA Application', url: appUrl + '?view=apply', badge: metrics.drilldownBadges.apply },
      { view: 'mid-quarter-checkin', label: 'Mid-Quarter TA Check-In', url: appUrl + '?view=mid-quarter-checkin', badge: metrics.drilldownBadges['mid-quarter-checkin'] },
      { view: 'workbench', label: 'Workbench', url: appUrl + '?view=workbench', badge: metrics.drilldownBadges.workbench },
      { view: 'gpa-todos', label: 'Advising To-Dos', url: (settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL) + '?view=gpa-todos', badge: 'Staff page' },
      { view: 'selftest', label: 'Live Self-Test Runner', url: appUrl + '?view=selftest', badge: metrics.drilldownBadges.selftest }
    ],
    resourceLinks: {
      masterSpreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + settings.MASTER_SPREADSHEET_ID + '/edit',
      part1DocUrl: settings.PART1_DOC_ID ? ('https://docs.google.com/document/d/' + settings.PART1_DOC_ID + '/edit') : '',
      masterTimesheetUrl: 'https://docs.google.com/spreadsheets/d/' + settings.MASTER_TIMESHEET_ID + '/edit',
      forecastUrl: 'https://docs.google.com/spreadsheets/d/' + settings.FORECAST_SPREADSHEET_ID + '/edit',
      taEvalSheetUrl: 'https://docs.google.com/spreadsheets/d/' + settings.TA_EVAL_SPREADSHEET_ID + '/edit',
      taEvalWebAppUrl: settings.TA_EVAL_WEB_APP_URL || CONFIG.TA_EVAL_WEB_APP_URL,
      gradReviewSheetUrl: 'https://docs.google.com/spreadsheets/d/' + settings.GRAD_REVIEW_SPREADSHEET_ID + '/edit',
      gradReviewRosterUrl: (settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL) + '?view=roster#studentsData',
      gpaTodosUrl: (settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL) + '?view=gpa-todos',
      uawContractUrl: settings.UAW_CONTRACT_URL || CONFIG.UAW_CONTRACT_URL,
      workingTogetherUrl: settings.WORKING_TOGETHER_GUIDE_URL || CONFIG.WORKING_TOGETHER_GUIDE_URL,
      midQuarterFormUrl: settings.MID_QUARTER_FORM_URL || CONFIG.MID_QUARTER_FORM_URL,
      academicCalendarUrl: UW_ACADEMIC_CALENDAR_URL_
    }
  };
  if (typeof uwPutViewSnapshot_ === 'function') {
    const resolvedId = String((result.cycle && result.cycle.Cycle_ID) || cacheCycleId || '').trim();
    uwPutViewSnapshot_('launch', resolvedId, email, settings, result);
    if (cacheCycleId && cacheCycleId !== resolvedId) {
      uwPutViewSnapshot_('launch', cacheCycleId, email, settings, result);
    }
  }
  return result;
}

/**
 * Pure parser and validator for comma-, semicolon-, or newline-separated UW admin emails (Wave R7).
 */
function parseAdditionalAdminEmails_(rawInput) {
  let parts = [];
  if (Array.isArray(rawInput)) {
    rawInput.forEach(function (item) {
      String(item || '').split(/[,;\r\n]+/).forEach(function (tok) { parts.push(tok); });
    });
  } else {
    parts = String(rawInput || '').split(/[,;\r\n]+/);
  }
  const clean = [];
  const invalid = [];
  parts.forEach(function (tok) {
    const em = String(tok || '').trim().toLowerCase();
    if (!em) return;
    if (!/^[^\s@]+@uw\.edu$/i.test(em)) {
      invalid.push(em);
      return;
    }
    if (clean.indexOf(em) === -1) clean.push(em);
  });
  if (invalid.length) {
    throw new Error('Additional authorized access emails must be valid @uw.edu addresses: ' + invalid.join(', '));
  }
  return clean;
}

/**
 * Updates GPC_NAME, GPC_EMAIL, optional ADVISOR_EMAIL, and ADMIN_EMAILS in Settings,
 * immediately propagating to outgoing email headers and portal admin access (Wave R7).
 */
function saveGpcSettings(payload) {
  const prevCheck = getSettings_();
  const actor = (typeof assertGpc_ === 'function')
    ? assertGpc_(prevCheck)
    : (function () {
        const a = assertAdmin_();
        const gpcEm = String((prevCheck && prevCheck.GPC_EMAIL) || CONFIG.GPC_EMAIL || '').trim().toLowerCase();
        if (!gpcEm || String(a || '').trim().toLowerCase() !== gpcEm) {
          throw new Error('Access denied: only the Graduate Program Coordinator (' + (gpcEm || 'GPC_EMAIL') + ') may change GPC or staff access settings.');
        }
        return a;
      })();
  const p = payload || {};
  const gpcName = String(p.gpcName || '').trim();
  const gpcEmail = String(p.gpcEmail || '').trim().toLowerCase();
  if (!gpcName) throw new Error('GPC full name is required.');
  if (!gpcEmail || !/^[^\s@]+@uw\.edu$/i.test(gpcEmail)) {
    throw new Error('GPC email must be a valid @uw.edu address.');
  }

  const hasAdvisorField = p.advisorEmail !== undefined;
  const hasAdditionalField = p.additionalAdminEmails !== undefined;
  let advisorEmail = '';
  let advisorEmailList = [];
  if (hasAdvisorField) {
    const rawAdv = String(p.advisorEmail || '').trim();
    if (!rawAdv) {
      const prevAdv = String((prevCheck && prevCheck.ADVISOR_EMAIL) || '').trim();
      if (prevAdv && p.allowBlankAdvisor !== true) {
        throw new Error('Graduate Program Advisor email cannot be blanked out while an advisor is configured.');
      }
    } else {
      advisorEmailList = rawAdv.split(/[,;\r\n]+/).map(function (s) { return String(s || '').trim().toLowerCase(); }).filter(Boolean);
      const invalidAdv = advisorEmailList.find(function (em) { return !/^[^\s@]+@uw\.edu$/i.test(em); });
      if (invalidAdv) {
        throw new Error('Graduate Program Advisor email must be valid @uw.edu address(es) (comma-separated if listing both agp-advisor@uw.edu and personal NetID). Invalid: ' + invalidAdv);
      }
      advisorEmail = advisorEmailList.join(', ');
    }
  }
  const parsedAdditional = hasAdditionalField ? parseAdditionalAdminEmails_(p.additionalAdminEmails) : null;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const prev = getSettings_();
    const effectiveAdvisor = hasAdvisorField
      ? advisorEmail
      : String(prev.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL || '').trim().toLowerCase();
    const effectiveAdvisorList = effectiveAdvisor
      ? effectiveAdvisor.split(/[,;\r\n]+/).map(function (s) { return String(s || '').trim().toLowerCase(); }).filter(Boolean)
      : [];

    const admins = [];
    function addAdmin(em) {
      const clean = String(em || '').trim().toLowerCase();
      if (clean && admins.indexOf(clean) === -1) admins.push(clean);
    }

    if (hasAdvisorField || hasAdditionalField) {
      const prevAdvList = String(prev.ADVISOR_EMAIL || '').split(/[,;\r\n]+/).map(function (s) { return String(s || '').trim().toLowerCase(); }).filter(Boolean);
      addAdmin(gpcEmail);
      effectiveAdvisorList.forEach(addAdmin);
      const extras = parsedAdditional !== null
        ? parsedAdditional
        : (Array.isArray(prev.ADMIN_EMAILS) ? prev.ADMIN_EMAILS : []).filter(function (em) {
            const c = String(em || '').trim().toLowerCase();
            return c && c !== String(prev.GPC_EMAIL || '').trim().toLowerCase() && prevAdvList.indexOf(c) === -1;
          });
      extras.forEach(addAdmin);
      // Wave AT2: guard against locking the signed-in staff member out of admin access.
      if (actor && admins.indexOf(String(actor).trim().toLowerCase()) === -1) {
        throw new Error('Cannot save because this would remove your own account (' + actor + ') from staff access. Keep your address in Coordinator email, Graduate Program Advisor email, or Additional authorized access emails.');
      }
      upsertSetting_('GPC_NAME', gpcName, 'Graduate Program Coordinator full name (used in email headers and signatures)');
      upsertSetting_('GPC_EMAIL', gpcEmail, 'Graduate Program Coordinator email (used for replyTo and alerts)');
      if (hasAdvisorField) {
        upsertSetting_('ADVISOR_EMAIL', advisorEmail, 'Graduate Program Advisor UW email(s) (comma-separated role alias and personal UW NetID)');
      }
      upsertSetting_('ADMIN_EMAILS', admins.join(', '), 'Comma-separated UW emails with GPC/Admin access');
    } else {
      const existingAdmins = Array.isArray(prev.ADMIN_EMAILS) ? prev.ADMIN_EMAILS.slice() : [];
      existingAdmins.forEach(addAdmin);
      const hadGpc = admins.indexOf(gpcEmail) !== -1;
      addAdmin(gpcEmail);
      upsertSetting_('GPC_NAME', gpcName, 'Graduate Program Coordinator full name (used in email headers and signatures)');
      upsertSetting_('GPC_EMAIL', gpcEmail, 'Graduate Program Coordinator email (used for replyTo and alerts)');
      if (!hadGpc) {
        upsertSetting_('ADMIN_EMAILS', admins.join(', '), 'Comma-separated UW emails with GPC/Admin access');
      }
    }

    if (typeof invalidateSettingsCache_ === 'function') {
      invalidateSettingsCache_();
    } else if (typeof SETTINGS_CACHE_ !== 'undefined') {
      SETTINGS_CACHE_ = null;
    }
    SpreadsheetApp.flush();

    const updated = getSettings_();
    const finalAdvisor = hasAdvisorField ? advisorEmail : String(updated.ADVISOR_EMAIL || '').trim().toLowerCase();
    const finalAdmins = [];
    [String(updated.GPC_EMAIL || gpcEmail).trim().toLowerCase(), finalAdvisor]
      .concat(Array.isArray(updated.ADMIN_EMAILS) ? updated.ADMIN_EMAILS : admins)
      .forEach(function (em) {
        const c = String(em || '').trim().toLowerCase();
        if (c && finalAdmins.indexOf(c) === -1) finalAdmins.push(c);
      });
    const finalAdditional = finalAdmins.filter(function (em) {
      return em !== String(updated.GPC_EMAIL || gpcEmail).trim().toLowerCase() && em !== finalAdvisor;
    });

    logAudit_(
      'SAVE_GPC_SETTINGS',
      'Settings',
      'GPC',
      prev.GPC_NAME + ' <' + prev.GPC_EMAIL + '>',
      gpcName + ' <' + gpcEmail + '> (advisor: ' + (finalAdvisor || 'none') + '; admins: ' + finalAdmins.join(', ') + ')',
      { actor: actor, advisorEmail: finalAdvisor, adminEmails: finalAdmins }
    );
    return {
      success: true,
      gpcName: updated.GPC_NAME || gpcName,
      gpcEmail: updated.GPC_EMAIL || gpcEmail,
      advisorEmail: finalAdvisor,
      additionalAdminEmails: finalAdditional,
      adminEmails: finalAdmins,
      senderPreview: senderDisplayName_(updated)
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Wave AT Part 2: GPC-only Safe Mode switch (SAFE_MODE_EMAIL_ONLY in Settings).
 * Only the configured Graduate Program Coordinator (GPC_EMAIL) may toggle it.
 * Test (-DRYRUN / DRY_RUN) cycles always remain locked in Safe Mode.
 */
function setSafeModeEmailOnly(enabled, cycleId) {
  const settingsBefore = getSettings_();
  const gpcEmail = String(settingsBefore.GPC_EMAIL || CONFIG.GPC_EMAIL || '').trim().toLowerCase();
  const actor = (typeof assertGpc_ === 'function')
    ? assertGpc_(settingsBefore)
    : (function () {
        const a = assertAdmin_();
        if (!gpcEmail || String(a || '').trim().toLowerCase() !== gpcEmail) {
          throw new Error('Only the Graduate Program Coordinator (' + (gpcEmail || 'GPC_EMAIL') + ') may change Safe Mode.');
        }
        return a;
      })();
  const nextBool = enabled === true || String(enabled || '').toUpperCase().trim() === 'TRUE';
  const liveCycleId = String(settingsBefore.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  const targetCycleId = String(cycleId || liveCycleId).trim();
  if (!nextBool && /-DRYRUN$/i.test(targetCycleId)) {
    throw new Error('Test academic years (' + targetCycleId + ') stay locked in Safe Mode. Switch to the live academic year (' + liveCycleId + ') to turn Safe Mode off.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const settings = getSettings_();
    const prevBool = String(settings.SAFE_MODE_EMAIL_ONLY || '').toUpperCase().trim() === 'TRUE';
    upsertSetting_(
      'SAFE_MODE_EMAIL_ONLY',
      nextBool ? 'TRUE' : 'FALSE',
      'When TRUE, all outgoing emails go to GPC_EMAIL only with no CC and no Drive sharing'
    );
    if (typeof invalidateSettingsCache_ === 'function') {
      invalidateSettingsCache_();
    } else if (typeof SETTINGS_CACHE_ !== 'undefined') {
      SETTINGS_CACHE_ = null;
    }
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
      SpreadsheetApp.flush();
    }
    logAudit_(
      'SET_SAFE_MODE_EMAIL_ONLY',
      'Settings',
      'SAFE_MODE_EMAIL_ONLY',
      prevBool ? 'TRUE' : 'FALSE',
      nextBool ? 'TRUE' : 'FALSE',
      { actor: actor, liveCycleId: liveCycleId, targetCycleId: targetCycleId }
    );
    return {
      ok: true,
      safeModeEmailOnly: nextBool,
      previous: prevBool,
      liveCycleId: liveCycleId,
      safeModeActive: nextBool || /-DRYRUN$/i.test(targetCycleId)
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Admin-gated manual status override for any row in the GPC Task Table (Wave P2 / AD5).
 * Persists per-cycle overrides in Settings.WORKFLOW_STATUS_OVERRIDES_JSON.
 */
function setWorkflowTaskStatusOverride(cycleId, taskKey, status) {
  const actor = assertAdmin_();
  const validKeys = [
    'advisorCommitteeAudit', 'prepareCycle', 'facultyReview', 'forecastCoverage',
    'applicationsAndFunding', 'rankAndSendOffers', 'annualGradReview',
    'quarterlyCourseNotices', 'jobDescriptions', 'midQuarterCheckIn', 'courseFeedback',
    'evaluationsAndTimesheets'
  ];
  const cid = String(cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  const tk = String(taskKey || '').trim();
  if (validKeys.indexOf(tk) === -1) {
    throw new Error('Invalid workflow task key: ' + tk);
  }
  const rawSt = String(status || '').trim().toLowerCase();
  const validStatuses = ['', 'auto', 'in_progress', 'idle', 'completed'];
  if (validStatuses.indexOf(rawSt) === -1) {
    throw new Error('Status must be one of: auto, in_progress, idle, completed.');
  }
  // "idle" is still accepted from a page opened before this change; it means the same as "auto".
  const meansAutomatic = !rawSt || rawSt === 'auto' || rawSt === 'idle';
  const cleanSt = meansAutomatic ? 'auto' : rawSt;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const settings = getSettings_();
    const allMap = readWorkflowStatusOverridesForLaunch_(settings, null);
    if (!allMap[cid] || typeof allMap[cid] !== 'object') allMap[cid] = {};
    const prevVal = allMap[cid][tk] || 'auto';
    if (cleanSt === 'auto') {
      delete allMap[cid][tk];
      if (!Object.keys(allMap[cid]).length) delete allMap[cid];
    } else {
      allMap[cid][tk] = cleanSt;
    }
    upsertSetting_(
      'WORKFLOW_STATUS_OVERRIDES_JSON',
      JSON.stringify(allMap),
      'Per-cycle manual In-Progress / Idle / Completed overrides for GPC Task Table rows'
    );
    if (typeof invalidateSettingsCache_ === 'function') {
      invalidateSettingsCache_();
    } else if (typeof SETTINGS_CACHE_ !== 'undefined') {
      SETTINGS_CACHE_ = null;
    }
    SpreadsheetApp.flush();
    logAudit_('SET_WORKFLOW_TASK_STATUS', 'WorkflowTask', cid + ':' + tk, prevVal, cleanSt, { actor: actor });
    return { ok: true, cycleId: cid, taskKey: tk, status: cleanSt, previous: prevVal };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Saves cycle launch/due/contract dates to Cycles and optionally syncs un-sent
 * PROPOSED rows in Assignments when contract start dates change.
 */
function saveCycleSchedule(cycleId, dates) {
  const actor = assertAdmin_();
  const cid = String(cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  if (!/^\d{4}-\d{2}(?:-DRYRUN)?$/i.test(cid)) {
    throw new Error('An academic year must look like 2027-28 (or 2026-27-DRYRUN for a test academic year).');
  }

  const check = validateCycleSchedule_(dates);
  if (!check.ok) throw new Error(check.errors.join(' '));
  const c = check.clean;
  const defs = defaultCycleDatesFor_(cid);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const tab = getTab_(CONFIG.TABS.CYCLES);
    const schemaHeaders = SHEET_SCHEMAS_.Cycles;
    let actualHeaders = schemaHeaders.slice();
    try {
      const lastCol0 = typeof tab.getLastColumn === 'function' ? tab.getLastColumn() : 0;
      if (lastCol0 >= 1 && typeof tab.getRange === 'function') {
        actualHeaders = tab.getRange(1, 1, 1, lastCol0).getValues()[0].map(function (h) {
          return String(h || '').trim();
        });
        const missingCols = schemaHeaders.filter(function (h) { return actualHeaders.indexOf(h) === -1; });
        if (missingCols.length) {
          tab.getRange(1, actualHeaders.length + 1, 1, missingCols.length).setValues([missingCols]);
          actualHeaders = actualHeaders.concat(missingCols);
        }
      }
    } catch (_) {
      actualHeaders = schemaHeaders.slice();
    }

    function writePlainCell(sheet, rowNum, colNum, value) {
      const rng = sheet.getRange(rowNum, colNum);
      if (rng && typeof rng.setNumberFormat === 'function') {
        rng.setNumberFormat('@');
      }
      rng.setValue(value);
    }

    const rows = readTabObjects_(CONFIG.TABS.CYCLES);
    const cidLower = cid.toLowerCase();
    const matchingRows = rows.filter(function (r) {
      return String(r.Cycle_ID || '').trim().toLowerCase() === cidLower;
    });

    const updates = {
      Faculty_Review_Open: c.facultyReviewOpen,
      Faculty_Review_Due: c.facultyReviewDue,
      App_Open_Date: c.appOpenDate,
      App_Due_Date: c.appDueDate,
      Offers_Target_Date: c.offersTargetDate || '',
      Contract_Start_AU: c.contractStartAu || defs.contractStartAu,
      Contract_Start_WI: c.contractStartWi || defs.contractStartWi,
      Contract_Start_SP: c.contractStartSp || defs.contractStartSp,
      Eval_Launch_AU: c.evalLaunchAu,
      Eval_Launch_WI: c.evalLaunchWi,
      Eval_Launch_SP: c.evalLaunchSp
    };

    if (matchingRows.length > 0) {
      matchingRows.forEach(function (existing) {
        Object.keys(updates).forEach(function (col) {
          const colIdx = actualHeaders.indexOf(col);
          if (colIdx !== -1) {
            writePlainCell(tab, existing._rowNumber, colIdx + 1, updates[col]);
          }
        });
      });
    } else {
      const appendedRowNum = appendTabObject_(CONFIG.TABS.CYCLES, Object.assign({
        Cycle_ID: cid,
        Status: /-DRYRUN$/i.test(cid) ? 'DRY_RUN' : 'DRAFT',
        Quarter_AU: defs.quarterAu,
        Quarter_WI: defs.quarterWi,
        Quarter_SP: defs.quarterSp,
        Published_Version: 'v0.0'
      }, updates));
      if (appendedRowNum && typeof tab.getRange === 'function') {
        Object.keys(updates).forEach(function (col) {
          const colIdx = actualHeaders.indexOf(col);
          if (colIdx !== -1) {
            writePlainCell(tab, appendedRowNum, colIdx + 1, updates[col]);
          }
        });
      }
    }

    // Persist redundant canonical JSON backup in Settings.CYCLE_SCHEDULES_JSON (Wave Q6)
    try {
      const allBackups = readCycleScheduleBackupForLaunch_(getSettings_(), null);
      allBackups[cid] = Object.assign({}, updates);
      upsertSetting_(
        'CYCLE_SCHEDULES_JSON',
        JSON.stringify(allBackups),
        'Canonical per-cycle backup of custom schedule and contract start dates'
      );
      if (typeof SETTINGS_CACHE_ !== 'undefined') SETTINGS_CACHE_ = null;
    } catch (_) {}

    // Mirror CourseFeedback.gs syncOpenRequestsWindow_: sync un-sent PROPOSED rows in Assignments
    const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    let asgActualHeaders = SHEET_SCHEMAS_.Assignments;
    try {
      const asgLastCol = typeof asgTab.getLastColumn === 'function' ? asgTab.getLastColumn() : 0;
      if (asgLastCol >= 1 && typeof asgTab.getRange === 'function') {
        const liveAsgHeaders = asgTab.getRange(1, 1, 1, asgLastCol).getValues()[0].map(function (h) {
          return String(h || '').trim();
        });
        if (liveAsgHeaders.indexOf('Contract_Start_Date') !== -1) asgActualHeaders = liveAsgHeaders;
      }
    } catch (_) {}
    const csCol = asgActualHeaders.indexOf('Contract_Start_Date') + 1;
    let syncedProposals = 0;
    readTabObjects_(CONFIG.TABS.ASSIGNMENTS).forEach(function (a) {
      if (String(a.Cycle_ID || '').trim().toLowerCase() !== cidLower) return;
      if (String(a.Assignment_Status || '').toUpperCase() !== 'PROPOSED') return;
      const qShort = String(a.Quarter || '').slice(0, 2).toUpperCase();
      const targetStart = qShort === 'AU' ? updates.Contract_Start_AU
        : (qShort === 'WI' ? updates.Contract_Start_WI : (qShort === 'SP' ? updates.Contract_Start_SP : ''));
      if (targetStart && csCol > 0) {
        writePlainCell(asgTab, a._rowNumber, csCol, targetStart);
        syncedProposals++;
      }
    });

    SpreadsheetApp.flush();
    if (typeof invalidateCyclesCache_ === 'function') invalidateCyclesCache_();

    // Post-write verification readback on Cycles (Wave Q6)
    const verifiedRows = readTabObjects_(CONFIG.TABS.CYCLES).filter(function (r) {
      return String(r.Cycle_ID || '').trim().toLowerCase() === cidLower;
    });
    if (!verifiedRows.length) {
      throw new Error('The dates could not be confirmed as saved: academic year ' + cid + ' was not found after saving.');
    }
    const verifyTarget = verifiedRows[verifiedRows.length - 1];
    Object.keys(updates).forEach(function (col) {
      const expected = toIsoDateOrEmpty_(updates[col]);
      const actual = toIsoDateOrEmpty_(verifyTarget[col]);
      if (expected !== actual) {
        throw new Error('The dates could not be confirmed as saved: ' + col + ' should read "' + expected + '" but reads "' + actual + '".');
      }
    });

    logAudit_('SAVE_CYCLE_SCHEDULE', 'Cycle', cid, '', JSON.stringify(updates), {
      actor: actor, syncedProposals: syncedProposals, warnings: check.warnings, verified: true
    });
    return { success: true, verified: true, cycleId: cid, saved: updates, warnings: check.warnings, syncedProposals: syncedProposals };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Resets a cycle's schedule to UW default contract start dates and clears custom
 * review/application/evaluation launch overrides.
 */
function resetCycleScheduleDefaults(cycleId) {
  const actor = assertAdmin_();
  const cid = String(cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  const defs = defaultCycleDatesFor_(cid);
  const res = saveCycleSchedule(cid, {
    facultyReviewOpen: '',
    facultyReviewDue: '',
    appOpenDate: '',
    appDueDate: '',
    contractStartAu: defs.contractStartAu,
    contractStartWi: defs.contractStartWi,
    contractStartSp: defs.contractStartSp,
    evalLaunchAu: '',
    evalLaunchWi: '',
    evalLaunchSp: ''
  });
  logAudit_('RESET_CYCLE_SCHEDULE', 'Cycle', cid, '', 'defaults restored', { actor: actor });
  return Object.assign({ reset: true }, res);
}

/**
 * Admin-gated active portal cycle switcher (Wave AH4).
 * Validates targetCycleId exists in Cycles and is not a -DRYRUN / DRY_RUN cycle,
 * updates Settings.ACTIVE_CYCLE_ID and the Cycles row Status = 'ACTIVE', logs
 * SET_ACTIVE_CYCLE to Audit_Log, and returns resolved portal URLs and publish status.
 */
function setActiveCycleId(targetCycleId) {
  const actor = assertAdmin_();
  const requestedId = String(targetCycleId || '').trim();
  if (!requestedId) {
    throw new Error('Choose an academic year first.');
  }
  if (/-DRYRUN$/i.test(requestedId)) {
    throw new Error('Test academic year "' + requestedId + '" cannot be made the live academic year. Promote it to live first.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const settings = getSettings_();
    const previousCycleId = String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
    const allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
    const reqLower = requestedId.toLowerCase();
    const matchingRows = allCycles.filter(function (c) {
      return String(c.Cycle_ID || '').trim().toLowerCase() === reqLower;
    });
    if (!matchingRows.length) {
      throw new Error('Academic year "' + requestedId + '" was not found.');
    }
    const targetRow = matchingRows[matchingRows.length - 1];
    const canonicalCycleId = String(targetRow.Cycle_ID || requestedId).trim();
    if (String(targetRow.Status || '').toUpperCase().trim() === 'DRY_RUN' || /-DRYRUN$/i.test(canonicalCycleId)) {
      throw new Error('Test academic year "' + canonicalCycleId + '" cannot be made the live academic year. Promote it to live first.');
    }

    upsertSetting_('ACTIVE_CYCLE_ID', canonicalCycleId, 'Active academic cycle ID served by student, faculty, and ASE portals');
    if (typeof invalidateSettingsCache_ === 'function') invalidateSettingsCache_();

    const cycTab = getTab_(CONFIG.TABS.CYCLES);
    if (typeof writeCellByHeader_ === 'function') {
      writeCellByHeader_(cycTab, targetRow._rowNumber, 'Status', 'ACTIVE');
    } else {
      const lastCol = Math.max(1, cycTab.getLastColumn ? cycTab.getLastColumn() : SHEET_SCHEMAS_.Cycles.length);
      const liveHeaders = cycTab.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); });
      const statusIdx = liveHeaders.indexOf('Status');
      if (statusIdx !== -1) {
        cycTab.getRange(targetRow._rowNumber, statusIdx + 1).setValue('ACTIVE');
      }
    }

    SpreadsheetApp.flush();
    if (typeof invalidateSettingsCache_ === 'function') invalidateSettingsCache_();
    if (typeof invalidateCyclesCache_ === 'function') invalidateCyclesCache_();
    const verifiedSettings = getSettings_();
    const safeModeEmailOnly = String((verifiedSettings && verifiedSettings.SAFE_MODE_EMAIL_ONLY) || '').toUpperCase().trim() === 'TRUE';

    const appUrl = typeof getAppUrl_ === 'function' ? String(getAppUrl_() || '').replace(/\/+$/, '') : '';
    let publishedVersion = String(targetRow.Published_Version || 'v0.0').trim() || 'v0.0';
    if (publishedVersion === 'v0.0') {
      try {
        const snaps = readTabObjects_(CONFIG.TABS.CYCLE_SNAPSHOTS).filter(function (s) {
          return String(s.Cycle_ID || '').trim().toLowerCase() === canonicalCycleId.toLowerCase();
        });
        if (snaps.length && snaps[snaps.length - 1].Version_Label) {
          publishedVersion = String(snaps[snaps.length - 1].Version_Label).trim() || 'v0.0';
        }
      } catch (_) {}
    }
    const isPublished = publishedVersion !== 'v0.0';

    logAudit_('SET_ACTIVE_CYCLE', 'Cycle', canonicalCycleId, previousCycleId, 'ACTIVE', {
      actor: actor,
      previousCycleId: previousCycleId,
      activeCycleId: canonicalCycleId,
      publishedVersion: publishedVersion,
      isPublished: isPublished,
      safeModeEmailOnly: safeModeEmailOnly
    });

    return {
      success: true,
      previousCycleId: previousCycleId,
      activeCycleId: canonicalCycleId,
      applyUrl: appUrl ? (appUrl + '?view=apply') : '?view=apply',
      facultyUpdateUrl: appUrl ? (appUrl + '?view=faculty-update') : '?view=faculty-update',
      aseDocUrl: appUrl ? (appUrl + '?view=ase-doc') : '?view=ase-doc',
      publishedVersion: publishedVersion,
      isPublished: isPublished,
      safeModeEmailOnly: safeModeEmailOnly,
      safeModeActive: safeModeEmailOnly
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Retired: weekly TA timesheet reminders are no longer used. Removes any legacy trigger if present.
 */
function saveTimesheetReminderSettings() {
  assertAdmin_();
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === 'sendWeeklyTimesheetReminders') ScriptApp.deleteTrigger(t);
    });
  } catch (_) {}
  return { success: true, enabled: false, retired: true };
}

/**
 * Adds or updates a single incoming admitted graduate student in Incoming_Students (Q5).
 */
function addIncomingStudent(payload) {
  const actor = assertAdmin_();
  const p = payload || {};
  const cycleId = String(p.cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  const firstName = String(p.firstName || '').trim();
  const lastName = String(p.lastName || '').trim();
  if (!firstName || !lastName) throw new Error('First name and last name are required.');

  const rawId = String(p.emailOrPendingId || '').trim().toLowerCase();
  const emailOrPending = rawId || ('pending-' + (lastName + '-' + firstName).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const netIdStatus = String(p.netIdStatus || '').trim() || (/@uw\.edu$/i.test(emailOrPending) ? 'ACTIVE_UW' : 'PENDING_NETID');
  const now = new Date().toISOString();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const tab = getTab_(CONFIG.TABS.INCOMING_STUDENTS);
    const headers = SHEET_SCHEMAS_.Incoming_Students;
    const rows = readTabObjects_(CONFIG.TABS.INCOMING_STUDENTS);
    const existing = rows.find(function (r) {
      return String(r.Cycle_ID || '') === cycleId &&
        String(r.Email_Or_Pending_ID || '').trim().toLowerCase() === emailOrPending;
    });

    const incomingId = existing ? existing.Incoming_ID : ('INC-' + cycleId + '-' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyyMMddHHmmss') + '-' + Math.floor(100 + Math.random() * 900));
    const rec = {
      Incoming_ID: incomingId,
      Cycle_ID: cycleId,
      Email_Or_Pending_ID: emailOrPending,
      First_Name: firstName,
      Last_Name: lastName,
      Preferred_First: String(p.preferredFirst || '').trim(),
      Program: String(p.program || '').trim(),
      Subfield: String(p.subfield || '').trim(),
      Entry_Quarter: String(p.entryQuarter || ('AUT' + cycleId.slice(2, 4))).trim(),
      NetID_Status: netIdStatus,
      Funded_AU: String(p.fundedAu || 'NO').toUpperCase() === 'YES' ? 'YES' : 'NO',
      Funded_WI: String(p.fundedWi || 'NO').toUpperCase() === 'YES' ? 'YES' : 'NO',
      Funded_SP: String(p.fundedSp || 'NO').toUpperCase() === 'YES' ? 'YES' : 'NO',
      Notes: String(p.notes || '').trim(),
      Merged_To_GradReview_At: existing ? (existing.Merged_To_GradReview_At || '') : '',
      Updated_At: now,
      Updated_By: actor,
      MyGrad_ID: String(p.mygradId || p.MyGrad_ID || (existing && existing.MyGrad_ID) || '').trim()
    };

    if (existing) {
      tab.getRange(existing._rowNumber, 1, 1, headers.length)
        .setValues([headers.map(function (h) { return rec[h] !== undefined ? rec[h] : ''; })]);
    } else {
      appendTabObject_(CONFIG.TABS.INCOMING_STUDENTS, rec);
    }
    SpreadsheetApp.flush();
    logAudit_('UPSERT_INCOMING_STUDENT', 'Incoming_Student', incomingId, existing ? 'updated' : '', emailOrPending, { cycleId: cycleId });
    return { success: true, incomingId: incomingId, updated: Boolean(existing), record: rec };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Bulk imports incoming admitted students from pasted CSV/TSV text (Q5).
 */
function bulkImportIncomingStudents(rawCsvText, cycleId) {
  const actor = assertAdmin_();
  const parsed = parseIncomingStudentsCsv_(rawCsvText);
  if (!parsed.length) {
    throw new Error('No student rows parsed. Include a header row (for example: Email, First_Name, Last_Name, Program, Subfield, Funded_AU, Funded_WI, Funded_SP).');
  }
  const cid = String(cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  let added = 0;
  let updated = 0;
  parsed.forEach(function (row) {
    const res = addIncomingStudent({
      cycleId: cid,
      emailOrPendingId: row.Email_Or_Pending_ID,
      firstName: row.First_Name,
      lastName: row.Last_Name,
      preferredFirst: row.Preferred_First,
      program: row.Program,
      subfield: row.Subfield,
      entryQuarter: row.Entry_Quarter,
      netIdStatus: row.NetID_Status,
      fundedAu: row.Funded_AU,
      fundedWi: row.Funded_WI,
      fundedSp: row.Funded_SP,
      notes: row.Notes,
      mygradId: row.MyGrad_ID || ''
    });
    if (res.updated) updated++;
    else added++;
  });
  logAudit_('BULK_IMPORT_INCOMING_STUDENTS', 'Cycle', cid, '', added + ' added, ' + updated + ' updated', { actor: actor });
  return { success: true, added: added, updated: updated, total: parsed.length };
}

/**
 * Internal helper assembling the MyGrad Student List URL and active Criteria_Catalog
 * Match_Rule_JSON rules so both getLaunchDashboardData() (synchronous window.open on click)
 * and getTranscriptPrefillBridgeConfig() share one source of truth (Wave K2).
 */
function buildTranscriptPrefillBridgeConfig_(settings) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  const catalog = readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG).filter(function (r) {
    return String(r.Active).toUpperCase() !== 'FALSE';
  });
  const rules = [];
  catalog.forEach(function (r) {
    const raw = String(r.Match_Rule_JSON || '').trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      rules.push({
        criterionId: String(r.Criterion_ID || '').trim(),
        subfield: String(r.Subfield || '').trim(),
        rule: parsed
      });
    } catch (e) {}
  });
  return {
    myGradUrl: s.MYGRAD_STUDENT_LIST_URL || CONFIG.MYGRAD_STUDENT_LIST_URL,
    ruleCount: rules.length,
    rules: rules
  };
}

/**
 * Returns active Criteria_Catalog Match_Rule_JSON rules and MyGrad URL so
 * LaunchPage.html can initiate the Q1 bookmarklet postMessage handshake.
 */
function getTranscriptPrefillBridgeConfig() {
  assertAdmin_();
  return buildTranscriptPrefillBridgeConfig_(getSettings_());
}

/**
 * Receives derived Q1 transcript pre-fill matches from LaunchPage.html
 * (never raw numeric grades) and delegates to saveTranscriptPrefillBatch() or
 * upserts directly into Student_Transcript_Prefill.
 */
function importTranscriptPrefillFromBridge(payload) {
  const actor = assertAdmin_();
  const p = payload || {};
  const now = new Date().toISOString();
  const flatRows = [];

  if (Array.isArray(p.rows)) {
    p.rows.forEach(function (r) {
      const em = String(r.Student_Email || r.email || '').trim().toLowerCase();
      const cid = String(r.Criterion_ID || r.criterionId || '').trim();
      if (!em || !cid) return;
      flatRows.push({
        Student_Email: em,
        Criterion_ID: cid,
        Prefill_Mode: String(r.Prefill_Mode || r.prefillMode || 'AUTO_CHECK').trim().toUpperCase(),
        Evidence_Text: String(r.Evidence_Text || r.evidenceText || r.evidence || '').trim(),
        Synced_At: now,
        MyGrad_ID: String(r.MyGrad_ID || r.mygradId || r.StudentID || '').trim()
      });
    });
  } else if (Array.isArray(p.students)) {
    p.students.forEach(function (s) {
      const em = String(s.email || s.Student_Email || '').trim().toLowerCase();
      if (!em) return;
      const stuMyGradId = String(s.mygradId || s.MyGrad_ID || s.StudentID || '').trim();
      (s.matchedCriteria || []).forEach(function (m) {
        const cid = String(m.criterionId || m.Criterion_ID || '').trim();
        if (!cid) return;
        flatRows.push({
          Student_Email: em,
          Criterion_ID: cid,
          Prefill_Mode: String(m.prefillMode || m.Prefill_Mode || 'AUTO_CHECK').trim().toUpperCase(),
          Evidence_Text: String(m.evidenceText || m.evidence || m.Evidence_Text || '').trim(),
          Synced_At: now,
          MyGrad_ID: String(m.mygradId || m.MyGrad_ID || stuMyGradId || '').trim()
        });
      });
    });
  }

  if (typeof saveTranscriptPrefillBatch === 'function') {
    const res = saveTranscriptPrefillBatch(flatRows);
    logAudit_('IMPORT_TRANSCRIPT_PREFILL', 'Student_Transcript_Prefill', 'bridge', '', flatRows.length + ' matches', { actor: actor });
    return Object.assign({ success: true, imported: flatRows.length }, res || {});
  }

  // Fallback direct upsert if StudentAppService.saveTranscriptPrefillBatch is not loaded
  const tab = getTab_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
  const headers = SHEET_SCHEMAS_.Student_Transcript_Prefill;
  const existing = readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
  const byKey = {};
  existing.forEach(function (r) {
    byKey[String(r.Student_Email || '').trim().toLowerCase() + '|' + String(r.Criterion_ID || '').trim()] = r;
  });
  flatRows.forEach(function (r) {
    byKey[r.Student_Email + '|' + r.Criterion_ID] = r;
  });
  const merged = Object.keys(byKey).map(function (k) {
    const o = byKey[k];
    return headers.map(function (h) { return o[h] !== undefined ? o[h] : ''; });
  });
  if (tab.getLastRow() > 1) tab.getRange(2, 1, tab.getLastRow() - 1, headers.length).clearContent();
  if (merged.length) tab.getRange(2, 1, merged.length, headers.length).setValues(merged);
  SpreadsheetApp.flush();
  logAudit_('IMPORT_TRANSCRIPT_PREFILL', 'Student_Transcript_Prefill', 'bridge', '', flatRows.length + ' matches', { actor: actor });
  return { success: true, imported: flatRows.length, totalStored: merged.length };
}

const MYGRAD_SNAPSHOT_FIELDS_ = [
  'name', 'enrollmentStatus', 'status', 'lastEnrolledQtr',
  'currentCredits', 'degLevel', 'advisorChair', 'leaveEnds', 'gpa', 'entryQuarter',
  'uwDegrees', 'hasAdvisor', 'hasDocComm', 'docCommStatus', 'activeDocCommStatus',
  'hasMastersComm', 'hasReadingComm', 'candidacyDate', 'anth800Credits'
];

function extractMyGradSnapshotObject_(stu) {
  if (!stu || typeof stu !== 'object') return null;
  const snap = {};
  let hasAny = false;
  MYGRAD_SNAPSHOT_FIELDS_.forEach(function (k) {
    if (stu[k] !== undefined) {
      const v = typeof stu[k] === 'string' ? cleanMyGradText_(stu[k]) : stu[k];
      snap[k] = v;
      if (v !== '' && v !== null) hasAny = true;
    }
  });
  return hasAny ? snap : null;
}

/**
 * Upserts one __MYGRAD_SNAPSHOT__ row per student in Student_Transcript_Prefill
 * (Wave J1 companion) whenever incoming MyGrad payloads carry zero-cost grid or
 * prefill snapshot fields, non-destructively merging with any previously saved JSON.
 */
function upsertMyGradSnapshots_(studentList, nowIso) {
  const list = Array.isArray(studentList) ? studentList : [];
  const snapByEmail = {};
  list.forEach(function (stu) {
    if (!stu || typeof stu !== 'object') return;
    const em = String(stu.email || stu.Student_Email || stu.Email || '').trim().toLowerCase();
    if (!em) return;
    const snap = extractMyGradSnapshotObject_(stu);
    if (!snap) return;
    snapByEmail[em] = {
      snap: snap,
      mygradId: String(stu.mygradId || stu.MyGrad_ID || stu.StudentID || stu.SystemKey || '').trim()
    };
  });
  const emails = Object.keys(snapByEmail);
  if (!emails.length) return 0;

  const ts = String(nowIso || new Date().toISOString());
  const tab = getTab_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
  const headers = SHEET_SCHEMAS_.Student_Transcript_Prefill;
  const existing = readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
  const touched = {};

  const nextRows = existing.map(function (row) {
    const em = String(row.Student_Email || '').trim().toLowerCase();
    const cid = String(row.Criterion_ID || '').trim();
    if (cid === '__MYGRAD_SNAPSHOT__' && snapByEmail[em]) {
      touched[em] = true;
      let prevObj = {};
      try { prevObj = JSON.parse(String(row.Evidence_Text || '{}')) || {}; } catch (e) {}
      const mergedSnap = Object.assign({}, prevObj, snapByEmail[em].snap);
      return Object.assign({}, row, {
        Prefill_Mode: 'MYGRAD_SNAPSHOT',
        Evidence_Text: JSON.stringify(mergedSnap),
        Synced_At: ts,
        MyGrad_ID: snapByEmail[em].mygradId || row.MyGrad_ID || ''
      });
    }
    return row;
  });

  emails.forEach(function (em) {
    if (!touched[em]) {
      nextRows.push({
        Student_Email: em,
        Criterion_ID: '__MYGRAD_SNAPSHOT__',
        Prefill_Mode: 'MYGRAD_SNAPSHOT',
        Evidence_Text: JSON.stringify(snapByEmail[em].snap),
        Synced_At: ts,
        MyGrad_ID: snapByEmail[em].mygradId || ''
      });
    }
  });

  if (tab.getLastRow() > 1) tab.getRange(2, 1, tab.getLastRow() - 1, headers.length).clearContent();
  if (nextRows.length) {
    tab.getRange(2, 1, nextRows.length, headers.length).setValues(
      nextRows.map(function (o) { return headers.map(function (h) { return o[h] !== undefined ? o[h] : ''; }); })
    );
  }
  SpreadsheetApp.flush();
  return emails.length;
}

/**
 * Fast 2-second MyGrad ID sync endpoint (Wave E Q2 & Q11 + Wave J1 snapshot).
 * Accepts { students: [{ email, mygradId, name, ... }] } or { rows: [...] } from the
 * MyGrad bookmarklet ('mygrad-ids' mode) or CSV fallback, delegating to
 * StudentAppService.saveMyGradIdsBatch() when loaded and storing any zero-cost
 * MyGrad snapshot fields under Criterion_ID = '__MYGRAD_SNAPSHOT__'.
 */
function importMyGradIdsFromBridge(payload) {
  const actor = assertAdmin_();
  const p = payload || {};
  const list = Array.isArray(p) ? p : (Array.isArray(p.students) ? p.students : (Array.isArray(p.rows) ? p.rows : []));
  const now = new Date().toISOString();

  if (typeof saveMyGradIdsBatch === 'function') {
    const res = saveMyGradIdsBatch(list);
    let snapshotsSaved = 0;
    try { snapshotsSaved = upsertMyGradSnapshots_(list, now); } catch (snapErr) {
      Logger.log('MyGrad snapshot save skipped: ' + snapErr.message);
    }
    logAudit_('IMPORT_MYGRAD_IDS', 'Student_Transcript_Prefill', 'mygrad-ids', '', list.length + ' students', { actor: actor, snapshotsSaved: snapshotsSaved });
    return Object.assign({ success: true, received: list.length, snapshotsSaved: snapshotsSaved }, res || {});
  }

  // Fallback direct write if saveMyGradIdsBatch is not loaded
  const tab = getTab_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
  const headers = SHEET_SCHEMAS_.Student_Transcript_Prefill;
  const existing = readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
  const idByEmail = {};
  list.forEach(function (r) {
    const em = String((r && (r.email || r.Student_Email || r.Email)) || '').trim().toLowerCase();
    const mgid = String((r && (r.mygradId || r.MyGrad_ID || r.StudentID || r.SystemKey)) || '').trim();
    if (em && mgid) idByEmail[em] = mgid;
  });

  const touched = {};
  const updatedRows = existing.map(function (row) {
    const em = String(row.Student_Email || '').trim().toLowerCase();
    if (idByEmail[em]) {
      touched[em] = true;
      return Object.assign({}, row, { MyGrad_ID: idByEmail[em], Synced_At: now });
    }
    return row;
  });
  Object.keys(idByEmail).forEach(function (em) {
    if (!touched[em]) {
      updatedRows.push({
        Student_Email: em,
        Criterion_ID: '__MYGRAD_ID__',
        Prefill_Mode: 'ID_ONLY',
        Evidence_Text: 'MyGrad ID synced',
        Synced_At: now,
        MyGrad_ID: idByEmail[em]
      });
    }
  });
  if (tab.getLastRow() > 1) tab.getRange(2, 1, tab.getLastRow() - 1, headers.length).clearContent();
  if (updatedRows.length) {
    tab.getRange(2, 1, updatedRows.length, headers.length).setValues(
      updatedRows.map(function (o) { return headers.map(function (h) { return o[h] !== undefined ? o[h] : ''; }); })
    );
  }
  SpreadsheetApp.flush();
  let snapshotsSaved = 0;
  try { snapshotsSaved = upsertMyGradSnapshots_(list, now); } catch (snapErr) {}
  const count = Object.keys(idByEmail).length;
  logAudit_('IMPORT_MYGRAD_IDS', 'Student_Transcript_Prefill', 'mygrad-ids', '', count + ' students', { actor: actor, snapshotsSaved: snapshotsSaved });
  return { success: true, savedCount: count, received: list.length, snapshotsSaved: snapshotsSaved };
}

const GRAD_REVIEW_STUDENTS_HEADERS_ = [
  'Email', 'Name', 'Preferred_First', 'Program', 'Subfield', 'Entry_Quarter',
  'Advisor_Emails', 'Chair_Email', 'GSR_Email', 'Alternate_Reviewer', 'Status',
  'GPA', 'Leave_Ends', 'Has_Advisor', 'Has_Doc_Comm', 'Has_Masters_Comm',
  'Has_Reading_Comm', 'UW_Degrees', 'Candidacy_Date', 'ANTH800_Credits',
  'Courses_JSON', 'Updated_At'
];

/**
 * Pure helper (Wave AH4): returns true when a MyGrad Leave_Ends value represents an
 * active or future leave (non-empty, not a placeholder, and not a clearly past date/quarter).
 */
function isActiveLeaveEnds_(leaveEndsRaw, nowIso) {
  const s = String(leaveEndsRaw == null ? '' : leaveEndsRaw).replace(/\s+/g, ' ').trim();
  if (!s || /^(none|n\/?a|no|null|undefined|-+|—+)$/i.test(s)) return false;

  const refDate = nowIso ? new Date(nowIso) : new Date();
  const refMs = isNaN(refDate.getTime()) ? Date.now() : refDate.getTime();
  const refDayStart = Date.UTC(
    new Date(refMs).getUTCFullYear(),
    new Date(refMs).getUTCMonth(),
    new Date(refMs).getUTCDate()
  );

  // ISO date: YYYY-MM-DD
  const isoM = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoM) {
    const endMs = Date.UTC(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3]));
    return endMs >= refDayStart;
  }

  // US date: M/D/YYYY or M/D/YY
  const usM = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (usM) {
    let yr = Number(usM[3]);
    if (yr < 100) yr += 2000;
    const endMs = Date.UTC(yr, Number(usM[1]) - 1, Number(usM[2]));
    return endMs >= refDayStart;
  }

  // Quarter code or label: AUT2026 / Autumn 2026 / WIN 2027 / Spring 2027 / SUM2026
  const qM = s.match(/^(AUT(?:UMN)?|FALL|WIN(?:TER)?|SPR(?:ING)?|SUM(?:MER)?)\s*(\d{4})$/i);
  if (qM) {
    const term = qM[1].toUpperCase().slice(0, 3);
    const yr = Number(qM[2]);
    let endMs;
    if (term === 'WIN') endMs = Date.UTC(yr, 2, 31);
    else if (term === 'SPR') endMs = Date.UTC(yr, 5, 30);
    else if (term === 'SUM') endMs = Date.UTC(yr, 8, 15);
    else endMs = Date.UTC(yr, 11, 31);
    return endMs >= refDayStart;
  }

  return true;
}

/**
 * Resolves Students.Status from MyGrad Kendo grid enrollment status (AO2).
 * Preserves manual terminal statuses (LEFT, GRADUATED, WITHDRAWN, ALUMNI).
 * Checks inactive / not-enrolled phrases BEFORE on-leave because MyGrad's
 * "Enrolled last quarter, not enrolled or on-leave this quarter" contains "on-leave".
 */
function resolveMyGradContinuingStatus_(existingStatus, incomingStudent, mergedLeaveEnds, nowIso) {
  const ex = String(existingStatus || '').trim();
  const exUp = ex.toUpperCase();
  if (/^(LEFT|GRADUATED|WITHDRAWN|ALUMNI)$/.test(exUp)) return exUp;

  const inc = incomingStudent && typeof incomingStudent === 'object' ? incomingStudent : {};
  const raw = String(inc.enrollmentStatus || inc.status || inc.Status || '').trim();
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

  const leaveActive = isActiveLeaveEnds_(mergedLeaveEnds, nowIso);
  if (mapped === 'INACTIVE') return 'INACTIVE';
  if (mapped === 'ON_LEAVE') return 'ON_LEAVE';
  if (mapped === 'ACTIVE') return leaveActive ? 'ON_LEAVE' : 'ACTIVE';
  if (ex) return ex;
  return leaveActive ? 'ON_LEAVE' : 'ACTIVE';
}

/**
 * Pure non-destructive merge of a MyGrad `prefill` student object into a Graduate
 * Review `Students` row (Wave I1 + Wave AH4 + Wave AO2).
 *
 * Strictly preserves manual Graduate Review columns (`Advisor_Emails`, `Chair_Email`,
 * `GSR_Email`, `Alternate_Reviewer`, `Subfield`, `Courses_JSON`, manual terminal
 * statuses, and any non-empty `Preferred_First`). Updates `Status` cleanly across
 * `ACTIVE`, `ON_LEAVE`, and `INACTIVE` when MyGrad supplies `enrollmentStatus`.
 * Never overwrites `Candidacy_Date` or `ANTH800_Credits` when omitted (`undefined`)
 * due to a failed MyGrad fetch.
 */
function mergeContinuingStudentRow_(existingRow, incomingStudent, nowIso) {
  const ex = existingRow && typeof existingRow === 'object' ? existingRow : {};
  const inc = incomingStudent && typeof incomingStudent === 'object' ? incomingStudent : {};
  const email = String(inc.email || inc.Email || ex.Email || '').trim().toLowerCase();
  const ts = String(nowIso || new Date().toISOString());

  function pickIncoming(val, existingVal) {
    if (val === undefined) return existingVal !== undefined && existingVal !== null ? String(existingVal) : '';
    return val === null ? '' : String(val).trim();
  }

  const existingPref = String(ex.Preferred_First || '').trim();
  const incomingPref = String(inc.preferredFirst !== undefined ? inc.preferredFirst : (inc.Preferred_First || '')).trim();
  const existingStatus = String(ex.Status || '').trim();
  const mergedLeaveEnds = pickIncoming(inc.leaveEnds !== undefined ? inc.leaveEnds : inc.Leave_Ends, ex.Leave_Ends);
  const resolvedStatus = resolveMyGradContinuingStatus_(existingStatus, inc, mergedLeaveEnds, ts);

  const mergedCandidacy = inc.candidacyDate !== undefined
    ? (inc.candidacyDate === null ? '' : String(inc.candidacyDate).trim())
    : (ex.Candidacy_Date !== undefined && ex.Candidacy_Date !== null ? String(ex.Candidacy_Date) : '');

  const mergedAnth800 = inc.anth800Credits !== undefined
    ? inc.anth800Credits
    : (ex.ANTH800_Credits !== undefined && ex.ANTH800_Credits !== null ? ex.ANTH800_Credits : '');

  return {
    Email: email,
    Name: pickIncoming(inc.name !== undefined ? inc.name : inc.Name, ex.Name),
    Preferred_First: existingPref || incomingPref,
    Program: pickIncoming(inc.program !== undefined ? inc.program : inc.Program, ex.Program),
    Subfield: ex.Subfield !== undefined && ex.Subfield !== null ? String(ex.Subfield) : '',
    Entry_Quarter: pickIncoming(inc.entryQuarter !== undefined ? inc.entryQuarter : inc.Entry_Quarter, ex.Entry_Quarter),
    Advisor_Emails: ex.Advisor_Emails !== undefined && ex.Advisor_Emails !== null ? String(ex.Advisor_Emails) : '',
    Chair_Email: ex.Chair_Email !== undefined && ex.Chair_Email !== null ? String(ex.Chair_Email) : '',
    GSR_Email: ex.GSR_Email !== undefined && ex.GSR_Email !== null ? String(ex.GSR_Email) : '',
    Alternate_Reviewer: ex.Alternate_Reviewer !== undefined && ex.Alternate_Reviewer !== null ? String(ex.Alternate_Reviewer) : '',
    Status: resolvedStatus,
    GPA: pickIncoming(inc.gpa !== undefined ? inc.gpa : inc.GPA, ex.GPA),
    Leave_Ends: mergedLeaveEnds,
    Has_Advisor: pickIncoming(inc.hasAdvisor !== undefined ? inc.hasAdvisor : inc.Has_Advisor, ex.Has_Advisor),
    Has_Doc_Comm: pickIncoming(inc.hasDocComm !== undefined ? inc.hasDocComm : inc.Has_Doc_Comm, ex.Has_Doc_Comm),
    Has_Masters_Comm: pickIncoming(inc.hasMastersComm !== undefined ? inc.hasMastersComm : inc.Has_Masters_Comm, ex.Has_Masters_Comm),
    Has_Reading_Comm: pickIncoming(inc.hasReadingComm !== undefined ? inc.hasReadingComm : inc.Has_Reading_Comm, ex.Has_Reading_Comm),
    UW_Degrees: cleanMyGradText_(pickIncoming(inc.uwDegrees !== undefined ? inc.uwDegrees : inc.UW_Degrees, ex.UW_Degrees)),
    Candidacy_Date: mergedCandidacy,
    ANTH800_Credits: mergedAnth800,
    Courses_JSON: ex.Courses_JSON !== undefined && ex.Courses_JSON !== null ? String(ex.Courses_JSON) : '',
    Updated_At: ts
  };
}

/**
 * Admin-gated 1-click continuing student roster sync from MyGrad `prefill` bridge (Wave I1 + AH4).
 * Respects Safe Mode, validates @uw.edu email format, opens Graduate Review (`GRAD_REVIEW_SPREADSHEET_ID` -> `Students`),
 * non-destructively merges every incoming student via `mergeContinuingStudentRow_()`, saves every student's `MyGrad_ID`
 * via `saveMyGradIdsBatch()` in the same pass, and logs `SYNC_CONTINUING_ROSTER` to `Audit_Log`.
 */
function syncContinuingRosterFromMyGrad(payload) {
  const actor = assertAdmin_();
  const p = payload || {};
  const list = Array.isArray(p)
    ? p
    : (Array.isArray(p.students) ? p.students : (Array.isArray(p.rows) ? p.rows : []));
  const failures = Array.isArray(p.failures) ? p.failures : [];
  if (!list.length) {
    throw new Error('No continuing student rows received from MyGrad.');
  }

  const settings = getSettings_();
  const requestedCycleId = String(p.cycleId || '').trim();
  const isDryRunReq = /-DRYRUN$/i.test(requestedCycleId);
  const safeModeActive = typeof resolveSafeModeActive_ === 'function'
    ? resolveSafeModeActive_(settings, requestedCycleId || null)
    : (typeof isSafeModeActive_ === 'function'
      ? Boolean(isSafeModeActive_(settings, requestedCycleId || null))
      : String(settings.SAFE_MODE_EMAIL_ONLY || '').toUpperCase() === 'TRUE');
  if (safeModeActive || isDryRunReq) {
    throw new Error('Safe Mode is active: live continuing-student roster writes to the Graduate Review spreadsheet are blocked.');
  }

  const nowIso = new Date().toISOString();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let added = 0;
  let updated = 0;
  const skippedInvalidEmails = [];
  const idRows = [];
  const validStudents = [];
  const uwEmailRe = /^[^@\s]+@uw\.edu$/i;

  try {
    const gss = SpreadsheetApp.openById(settings.GRAD_REVIEW_SPREADSHEET_ID);
    const sheetName = settings.GRAD_REVIEW_STUDENTS_SHEET || CONFIG.GRAD_REVIEW_STUDENTS_SHEET || 'Students';
    const gsh = gss.getSheetByName(sheetName) || gss.insertSheet(sheetName);

    let headers;
    let existingData = [];
    if (gsh.getLastRow() === 0) {
      headers = GRAD_REVIEW_STUDENTS_HEADERS_.slice();
      gsh.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else {
      existingData = gsh.getDataRange().getValues();
      headers = existingData[0].map(function (h) { return String(h || '').trim(); });
      const missingCols = GRAD_REVIEW_STUDENTS_HEADERS_.filter(function (col) {
        return headers.indexOf(col) === -1;
      });
      if (missingCols.length) {
        const startCol = headers.length + 1;
        headers = headers.concat(missingCols);
        gsh.getRange(1, startCol, 1, missingCols.length).setValues([missingCols]);
      }
    }

    const emailIdx = headers.indexOf('Email');
    const existingByEmail = {};
    for (let r = 1; r < existingData.length; r++) {
      const em = emailIdx !== -1 ? String(existingData[r][emailIdx] || '').trim().toLowerCase() : '';
      if (!em) continue;
      const obj = {};
      headers.forEach(function (h, c) { obj[h] = c < existingData[r].length ? existingData[r][c] : ''; });
      existingByEmail[em] = { rowNumber: r + 1, obj: obj };
    }

    const rowsToAppend = [];
    const seenEmails = {};
    list.forEach(function (stu) {
      if (!stu || typeof stu !== 'object') return;
      const em = String(stu.email || stu.Email || '').trim().toLowerCase();
      if (!em || !uwEmailRe.test(em)) {
        if (em) skippedInvalidEmails.push(em);
        return;
      }
      if (seenEmails[em]) return;
      seenEmails[em] = true;
      validStudents.push(stu);

      const mgid = String(stu.mygradId || stu.MyGrad_ID || stu.StudentID || stu.SystemKey || '').trim();
      if (mgid) {
        idRows.push({ email: em, mygradId: mgid, name: String(stu.name || stu.Name || '').trim() });
      }

      const match = existingByEmail[em];
      const merged = mergeContinuingStudentRow_(match ? match.obj : null, stu, nowIso);
      const rowValues = headers.map(function (h) {
        if (merged[h] !== undefined) return merged[h];
        return (match && match.obj[h] !== undefined) ? match.obj[h] : '';
      });

      if (match) {
        gsh.getRange(match.rowNumber, 1, 1, headers.length).setValues([rowValues]);
        updated++;
      } else {
        rowsToAppend.push(rowValues);
        added++;
      }
    });

    if (rowsToAppend.length) {
      gsh.getRange(gsh.getLastRow() + 1, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  // Save every student's MyGrad_ID and __MYGRAD_SNAPSHOT__ in the same pass
  let mygradIdsSaved = 0;
  if (idRows.length) {
    try {
      if (typeof saveMyGradIdsBatch === 'function') {
        const idRes = saveMyGradIdsBatch(idRows);
        mygradIdsSaved = (idRes && (idRes.savedCount !== undefined ? idRes.savedCount : idRes.updatedEmails)) || idRows.length;
      } else {
        const idRes = importMyGradIdsFromBridge({ students: idRows });
        mygradIdsSaved = (idRes && idRes.savedCount) || idRows.length;
      }
    } catch (idErr) {
      Logger.log('MyGrad IDs companion save during roster sync failed: ' + idErr.message);
    }
  }
  let snapshotsSaved = 0;
  try {
    snapshotsSaved = upsertMyGradSnapshots_(validStudents, nowIso);
  } catch (snapErr) {
    Logger.log('MyGrad snapshot save during roster sync failed: ' + snapErr.message);
  }

  const total = added + updated;
  logAudit_('SYNC_CONTINUING_ROSTER', 'Students', 'mygrad-prefill', '', total + ' synced (' + added + ' added, ' + updated + ' updated)', {
    actor: actor,
    total: total,
    added: added,
    updated: updated,
    skippedInvalidCount: skippedInvalidEmails.length,
    mygradIdsSaved: mygradIdsSaved,
    snapshotsSaved: snapshotsSaved,
    failuresCount: failures.length
  });

  return {
    success: true,
    total: total,
    added: added,
    updated: updated,
    skippedInvalidCount: skippedInvalidEmails.length,
    mygradIdsSaved: mygradIdsSaved,
    snapshotsSaved: snapshotsSaved,
    failuresCount: failures.length
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    UW_ACADEMIC_CALENDAR_URL_,
    GRAD_REVIEW_STUDENTS_HEADERS_,
    MYGRAD_SNAPSHOT_FIELDS_,
    isValidIsoDate_,
    toIsoDateOrEmpty_,
    cleanMyGradText_,
    parseCycleSchedulesBackup_,
    readCycleScheduleBackupForLaunch_,
    formatRelativeAge_,
    launchDateIso_,
    launchDateWords_,
    launchDaysAwayWords_,
    launchMovedOnText_,
    buildLaunchOutstanding_,
    attachLaunchOutstanding_,
    buildLaunchFreshness_,
    defaultCycleDatesFor_,
    validateCycleSchedule_,
    buildDailyCadence_,
    buildMetricBulletSvg_,
    buildMetricStackedBarSvg_,
    buildMetricSparklineSvg_,
    WORKFLOW_STEP_SHORT_LABELS_,
    ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_,
    isActiveDoctoralCommittee_,
    isDisbandedCommitteeText_,
    parseAdvisorCommitteeAuditLog_,
    readAdvisorCommitteeAuditLogForLaunch_,
    estimateYearsInProgramForAudit_,
    classifyPostMaDoctoralStatus_,
    buildAdvisorCommitteeAudit_,
    recordAdvisorCommitteeAuditNotice,
    explainTaskCheckmark_,
    launchQuarterSeasonYearKey_,
    buildGradReviewLaunchMetrics_,
    buildGradReviewLinks_,
    buildLaunchApplicationsSummary_,
    buildLaunchFacultyCourseRows_,
    buildLaunchJobDescriptionRows_,
    buildLaunchMidQuarterRows_,
    buildLaunchOutstanding_,
    buildLaunchAnnualOffersSummary_,
    buildLaunchStageMetrics_,
    computeAcademicQuarterStatus_,
    buildCycleSwitcherInfo_,
    parseWorkflowStatusOverrides_,
    readWorkflowStatusOverridesForLaunch_,
    setWorkflowTaskStatusOverride,
    parseAdditionalAdminEmails_,
    saveGpcSettings,
    setSafeModeEmailOnly,
    addIncomingStudent,
    bulkImportIncomingStudents,
    computeLifecycleStageState_,
    computeTaskLifecycleState_,
    computeWorkflowTimelineSummary_,
    saveCycleSchedule,
    resetCycleScheduleDefaults,
    setActiveCycleId,
    parseIncomingStudentsCsv_,
    isActiveLeaveEnds_,
    resolveMyGradContinuingStatus_,
    mergeContinuingStudentRow_,
    syncContinuingRosterFromMyGrad,
    extractMyGradSnapshotObject_
  };
}
