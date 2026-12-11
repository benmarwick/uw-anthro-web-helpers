/**
 * Wave AA: UW Graduate School Policy 3.7 Academic Performance & Progress
 * Documentation + GPA/GPC Confidential Meeting Log & Cross-Student To-Do List.
 *
 * Tabs:
 *   - Academic_Progress_Actions (append-only Policy 3.7 record + verbatim email archive)
 *   - GPA_Meeting_Notes         (GPA & GPC only)
 *   - GPA_Todo_Items            (GPA & GPC only; NA placeholders excluded from cross-student To-Do page)
 */

const POLICY_37_URL_ = 'https://grad.uw.edu/policies/3-7-academic-performance-and-progress/';
const ADVISING_GRAD_REVIEW_SS_ID_DEFAULT_ = '1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q';
var ADVISING_SS_CACHE_ = null;

function withProgressScriptLock_(fn) {
  if (typeof LockService === 'undefined' || !LockService || typeof LockService.getScriptLock !== 'function') {
    return fn();
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * Wave AH2: Open the Graduate Review spreadsheet for Academic Advising records
 * (`Academic_Progress_Actions`, `GPA_Meeting_Notes`, `GPA_Todo_Items`) so ASE
 * employment records and academic advising records remain cleanly separated.
 * Returns null in unit tests where `SpreadsheetApp.openById` is mocked/absent.
 */
function getAdvisingSpreadsheet_(settings) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {}));
  const gradId = String((s && s.GRAD_REVIEW_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || ADVISING_GRAD_REVIEW_SS_ID_DEFAULT_).trim();
  if (!gradId) return null;
  if (ADVISING_SS_CACHE_ && typeof ADVISING_SS_CACHE_.getId === 'function') {
    try {
      if (ADVISING_SS_CACHE_.getId() === gradId) return ADVISING_SS_CACHE_;
    } catch (e) { ADVISING_SS_CACHE_ = null; }
  }
  if (typeof SpreadsheetApp === 'undefined' || !SpreadsheetApp || typeof SpreadsheetApp.openById !== 'function') {
    return null;
  }
  try {
    const ss = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(gradId, 'Graduate Review') : SpreadsheetApp.openById(gradId));
    if (ss && typeof ss.getSheetByName === 'function') {
      ADVISING_SS_CACHE_ = ss;
      return ss;
    }
  } catch (e) {}
  return null;
}

function getAdvisingTab_(tabName, settings) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {}));
  const gradId = String((s && s.GRAD_REVIEW_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || ADVISING_GRAD_REVIEW_SS_ID_DEFAULT_).trim();
  if (typeof uwClearExternalTabCache_ === 'function' && gradId) {
    uwClearExternalTabCache_(gradId, tabName);
  }
  const ss = getAdvisingSpreadsheet_(settings);
  if (!ss) return getTab_(tabName);
  const wantHeaders = (typeof SHEET_SCHEMAS_ !== 'undefined' && SHEET_SCHEMAS_[tabName])
    ? SHEET_SCHEMAS_[tabName]
    : (tabName === 'GPA_Meeting_Notes' ? GPA_MEETING_NOTES_AF3_COLS_ : []);
  let sh = ss.getSheetByName(tabName);
  if (!sh && typeof ss.insertSheet === 'function') {
    sh = ss.insertSheet(tabName);
    if (wantHeaders.length && typeof sh.getRange === 'function') {
      const hdrRng = sh.getRange(1, 1, 1, wantHeaders.length);
      hdrRng.setValues([wantHeaders]);
      if (typeof hdrRng.setFontWeight === 'function') hdrRng.setFontWeight('bold');
      if (typeof hdrRng.setBackground === 'function') hdrRng.setBackground('#FDECC8');
      if (typeof sh.setFrozenRows === 'function') sh.setFrozenRows(1);
    }
  } else if (sh && wantHeaders.length && typeof ensureSheetHeaderColumns_ === 'function') {
    ensureSheetHeaderColumns_(sh, wantHeaders);
  }
  return sh || getTab_(tabName);
}

function readAdvisingTabObjects_(tabName, settings) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {}));
  const gradId = String((s && s.GRAD_REVIEW_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || ADVISING_GRAD_REVIEW_SS_ID_DEFAULT_).trim();
  if (typeof uwGetExternalTabCache_ === 'function' && gradId) {
    const cached = uwGetExternalTabCache_(gradId, tabName);
    if (cached) return cached;
  }
  const ss = getAdvisingSpreadsheet_(settings);
  if (!ss) return readTabObjects_(tabName);
  // Wave AX Part 1: Read-only lookup — never call getAdvisingTab_/ensureSheetHeaderColumns_ on reads.
  const sh = typeof ss.getSheetByName === 'function' ? ss.getSheetByName(tabName) : null;
  if (!sh || typeof sh.getLastRow !== 'function' || sh.getLastRow() < 2) {
    if (typeof uwSetExternalTabCache_ === 'function' && gradId) uwSetExternalTabCache_(gradId, tabName, []);
    return [];
  }
  const data = sh.getDataRange().getValues();
  if (!data || data.length < 2) {
    if (typeof uwSetExternalTabCache_ === 'function' && gradId) uwSetExternalTabCache_(gradId, tabName, []);
    return [];
  }
  const headers = data.shift().map(function (h) { return String(h || '').trim(); });
  const rows = data.map(function (r, idx) {
    const obj = { _rowNumber: idx + 2 };
    headers.forEach(function (h, i) {
      if (!h) return;
      obj[h] = r[i] instanceof Date ? r[i].toISOString() : r[i];
    });
    return obj;
  });
  if (typeof uwSetExternalTabCache_ === 'function' && gradId) uwSetExternalTabCache_(gradId, tabName, rows);
  return rows;
}

function appendAdvisingTabObject_(tabName, rowObj, settings) {
  const ss = getAdvisingSpreadsheet_(settings);
  if (!ss) return appendTabObject_(tabName, rowObj);
  const sh = getAdvisingTab_(tabName, settings);
  const wantHeaders = (typeof SHEET_SCHEMAS_ !== 'undefined' && SHEET_SCHEMAS_[tabName])
    ? SHEET_SCHEMAS_[tabName]
    : Object.keys(rowObj || {});
  const liveHeaders = typeof ensureSheetHeaderColumns_ === 'function'
    ? ensureSheetHeaderColumns_(sh, wantHeaders)
    : wantHeaders;
  const rowArr = liveHeaders.map(function (h) {
    const raw = (rowObj && rowObj[h] !== undefined && rowObj[h] !== null) ? rowObj[h] : '';
    return typeof sanitizeSheetCell_ === 'function' ? sanitizeSheetCell_(raw) : raw;
  });
  const nextRow = (typeof sh.getLastRow === 'function' ? sh.getLastRow() : 1) + 1;
  sh.getRange(nextRow, 1, 1, liveHeaders.length).setValues([rowArr]);
  return nextRow;
}

/**
 * Wave AH2: Idempotent one-time migration copying legacy Academic Advising rows
 * (`Academic_Progress_Actions`, `GPA_Meeting_Notes`, `GPA_Todo_Items`) from the
 * TA Allocation Master Spreadsheet into the Graduate Review Spreadsheet when the
 * destination tab has 0 data rows. Never duplicates or overwrites existing rows.
 */
function migrateAdvisingRecordsToGradReview_(settings) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {}));
  const destSs = getAdvisingSpreadsheet_(s);
  if (!destSs) {
    return { ok: false, skipped: true, reason: 'Graduate Review spreadsheet unavailable', copied: {} };
  }
  const srcSs = typeof getMasterSpreadsheet_ === 'function' ? getMasterSpreadsheet_() : null;
  if (!srcSs) {
    return { ok: false, skipped: true, reason: 'Legacy TA Allocation spreadsheet unavailable', copied: {} };
  }
  const tabs = [
    (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS) || 'Academic_Progress_Actions',
    (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.GPA_MEETING_NOTES) || 'GPA_Meeting_Notes',
    (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.GPA_TODO_ITEMS) || 'GPA_Todo_Items'
  ];
  const copied = {};
  tabs.forEach(function (tabName) {
    copied[tabName] = 0;
    const destSh = getAdvisingTab_(tabName, s);
    if (!destSh || destSh.getLastRow() >= 2) return;
    const srcSh = srcSs.getSheetByName(tabName);
    if (!srcSh || srcSh.getLastRow() < 2) return;
    const srcVals = srcSh.getDataRange().getValues();
    if (!srcVals || srcVals.length < 2) return;
    const srcHeaders = srcVals.shift().map(function (h) { return String(h || '').trim(); });
    const wantHeaders = (typeof SHEET_SCHEMAS_ !== 'undefined' && SHEET_SCHEMAS_[tabName]) ? SHEET_SCHEMAS_[tabName] : srcHeaders;
    const destHeaders = ensureSheetHeaderColumns_(destSh, wantHeaders);
    const outRows = srcVals.map(function (row) {
      const obj = {};
      srcHeaders.forEach(function (h, i) { if (h) obj[h] = row[i]; });
      return destHeaders.map(function (h) { return obj[h] !== undefined && obj[h] !== null ? obj[h] : ''; });
    });
    if (outRows.length) {
      destSh.getRange(2, 1, outRows.length, destHeaders.length).setValues(outRows);
      copied[tabName] = outRows.length;
    }
  });
  try { SpreadsheetApp.flush(); } catch (e) {}
  if (typeof logAudit_ === 'function') {
    logAudit_('MIGRATE_ADVISING_RECORDS', 'GradReviewAdvising', 'ALL', '', JSON.stringify(copied), { copied: copied });
  }
  return { ok: true, copied: copied };
}

function migrateAdvisingRecordsToGradReview() {
  if (typeof assertAdmin_ === 'function') assertAdmin_();
  return withProgressScriptLock_(function () {
    return migrateAdvisingRecordsToGradReview_();
  });
}

const POLICY_37_STAGES_ = {
  NOTIFICATION: {
    code: 'NOTIFICATION',
    label: 'Academic Notification',
    blocksTaEligibility: false,
    gradSchoolNotified: false,
    onOfficialTranscript: false,
    summary: 'Optional early program-level written notice alerting a student to emerging academic or progress concerns before formal Academic Alert. The Graduate School is not formally notified, and TA eligibility is NOT blocked.',
    requirements: [
      'Provide written notice identifying specific academic or progress concerns.',
      'State concrete corrective steps and a review timeline.',
      'Keep documentation in the departmental program record (Graduate School is not formally notified).',
      'Student remains eligible for TA / ASE appointments during Academic Notification.'
    ],
    defaultEmailSubjectPrefix: 'Academic Notification'
  },
  ALERT: {
    code: 'ALERT',
    label: 'Academic Alert',
    blocksTaEligibility: true,
    gradSchoolNotified: true,
    onOfficialTranscript: false,
    summary: 'Formal written status recorded in program and Graduate School records (not on the official UW transcript) when a student fails to meet GPA, coursework, milestone, or satisfactory progress standards. Blocks TA eligibility until resolved.',
    requirements: [
      'Deliver formal written notice stating specific academic deficiencies under UW Graduate School Policy 3.7.',
      'Specify clear, measurable conditions for resolution and an explicit resolution deadline.',
      'Record status in program and Graduate School records (not shown on the official transcript).',
      'Student is ineligible for TA / ASE appointments while Academic Alert is active.'
    ],
    defaultEmailSubjectPrefix: 'Academic Alert (UW Policy 3.7)'
  },
  FINAL_ALERT: {
    code: 'FINAL_ALERT',
    label: 'Final Academic Alert',
    blocksTaEligibility: true,
    gradSchoolNotified: true,
    onOfficialTranscript: false,
    summary: 'Final formal written warning when Academic Alert conditions are not met by the deadline, or under documented program standards for severe failure. Warns that failure to satisfy conditions results in Academic Drop. Blocks TA eligibility.',
    requirements: [
      'Document unmet Academic Alert conditions or severe performance failure under program standards.',
      'State exact final conditions for return to satisfactory progress and the firm final deadline.',
      'Explicitly notify the student that unresolved Final Academic Alert results in recommendation for Academic Drop.',
      'Notify the Graduate School and mark student ineligible for TA / ASE appointments.'
    ],
    defaultEmailSubjectPrefix: 'Final Academic Alert (UW Policy 3.7)'
  },
  DROP: {
    code: 'DROP',
    label: 'Academic Drop',
    blocksTaEligibility: true,
    gradSchoolNotified: true,
    onOfficialTranscript: true,
    summary: 'Formal administrative recommendation removing a student from the graduate program after unmet Final Academic Alert terms (or documented program grounds). Recorded permanently on the official UW transcript. Blocks TA eligibility.',
    requirements: [
      'Confirm prior written notice and unmet Final Academic Alert conditions (or documented program policy basis).',
      'Provide written notice of the Academic Drop recommendation, effective date, and UW appeal/petition rights under Policy 3.7.',
      'Submit formal Academic Drop action to the Graduate School (recorded permanently on the official UW transcript).',
      'Student is ineligible for TA / ASE appointments.'
    ],
    defaultEmailSubjectPrefix: 'Academic Drop Notice (UW Policy 3.7)'
  },
  RESOLVED: {
    code: 'RESOLVED',
    label: 'Return to Satisfactory Progress',
    blocksTaEligibility: false,
    gradSchoolNotified: true,
    onOfficialTranscript: false,
    summary: 'Written confirmation that the student has satisfied the required conditions, lifting the prior Policy 3.7 status and restoring TA eligibility.',
    requirements: [
      'Confirm in writing that all conditions for resolution have been met.',
      'Update departmental and Graduate School records where prior formal status was filed.',
      'Restore TA / ASE appointment eligibility.'
    ],
    defaultEmailSubjectPrefix: 'Return to Satisfactory Progress (UW Policy 3.7)'
  }
};

const GPA_TODO_STATUSES_ = ['Not started', 'In progress', 'Completed'];

function progressStr_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
  return String(v == null ? '' : v).trim();
}

function formatIsoDateOnly_(v) {
  const s = progressStr_(v);
  if (!s) return '';
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  return s;
}

function setPlainTextDateCells_(sh, rowNumber, headers, colNames) {
  if (!sh || !rowNumber || !Array.isArray(headers)) return;
  (colNames || []).forEach(function (name) {
    const idx = headers.indexOf(name);
    if (idx !== -1) {
      try {
        sh.getRange(rowNumber, idx + 1).setNumberFormat('@');
      } catch (e) {}
    }
  });
}

function normalizeEmailListStr_(raw) {
  if (Array.isArray(raw)) {
    return raw.map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(', ');
  }
  return String(raw || '')
    .split(/[,;\r\n]+/)
    .map(function (x) { return x.trim(); })
    .filter(Boolean)
    .join(', ');
}

/**
 * Pure helper (Wave AE5): guarantees that the Graduate Program Advisor
 * (`settings.ADVISOR_EMAIL` / `CONFIG.ADVISOR_EMAIL`, default `agp-advisor@uw.edu`)
 * is always included in Policy 3.7 CC lists, deduplicated case-insensitively.
 */
function ensurePolicy37AdvisorCc_(rawCc, settings) {
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const rawAdv = String((s && s.ADVISOR_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.ADVISOR_EMAIL) || 'agp-advisor@uw.edu').trim();
  const advisorEmail = (rawAdv.split(/[,;\r\n]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean)[0]) || 'agp-advisor@uw.edu';
  const rawItems = Array.isArray(rawCc)
    ? rawCc.map(function (x) { return String(x || '').trim(); })
    : String(rawCc || '').split(/[,;\r\n]+/).map(function (x) { return x.trim(); });
  const seen = {};
  const out = [];
  rawItems.forEach(function (em) {
    if (!em) return;
    const low = em.toLowerCase();
    if (!seen[low]) {
      seen[low] = true;
      out.push(em);
    }
  });
  if (advisorEmail && !seen[advisorEmail]) {
    seen[advisorEmail] = true;
    out.push(advisorEmail);
  }
  return out.join(', ');
}

function progressFirstName_(rawName, fallback, preferredFirst) {
  if (typeof taExtractFirstName_ === 'function') {
    const extracted = taExtractFirstName_(rawName, preferredFirst);
    return extracted || (fallback !== undefined ? String(fallback) : '');
  }
  const s = String(preferredFirst || rawName || '').trim();
  if (!s || s.indexOf('@') !== -1) return fallback !== undefined ? String(fallback) : '';
  if (s.indexOf(',') !== -1) {
    const after = s.split(',').slice(1).join(' ').trim();
    if (after) return after.split(/\s+/)[0].replace(/[,;:]+$/, '');
    return fallback !== undefined ? String(fallback) : '';
  }
  return s.split(/\s+/)[0].replace(/[,;:]+$/, '') || (fallback !== undefined ? String(fallback) : '');
}

/**
 * Pure helper (Wave AA9): summarize a student's append-only Policy 3.7 history
 * in chronological order, computing active status, TA-eligibility blocking flag,
 * and live days remaining / overdue countdown.
 */
function summarizeStudentPolicy37_(actionsRows, studentEmail, nowDate) {
  const target = String(studentEmail || '').trim().toLowerCase();
  const matched = [];
  (actionsRows || []).forEach(function (r, idx) {
    if (!r || typeof r !== 'object') return;
    const em = String(r.Student_Email || r.studentEmail || '').trim().toLowerCase();
    if (em !== target) return;
    matched.push({ row: r, idx: idx });
  });

  matched.sort(function (a, b) {
    const ka = progressStr_(a.row.Recorded_At || a.row.Effective_Date);
    const kb = progressStr_(b.row.Recorded_At || b.row.Effective_Date);
    const cmp = ka.localeCompare(kb);
    return cmp !== 0 ? cmp : (a.idx - b.idx);
  });

  const history = matched.map(function (entry) {
    const r = entry.row;
    const rawStage = progressStr_(r.Stage).toUpperCase();
    const rawState = progressStr_(r.Status_State).toUpperCase();
    const stage = (rawStage === 'RESOLVED' || rawState === 'RESOLVED') ? 'RESOLVED' : (rawStage || 'NOTIFICATION');
    const info = POLICY_37_STAGES_[stage] || POLICY_37_STAGES_.NOTIFICATION;
    return {
      actionId: progressStr_(r.Action_ID),
      studentEmail: target,
      studentName: progressStr_(r.Student_Name),
      stage: stage,
      stageLabel: info.label,
      statusState: rawState || (stage === 'RESOLVED' ? 'RESOLVED' : 'ACTIVE'),
      effectiveDate: formatIsoDateOnly_(r.Effective_Date),
      resolutionDeadline: formatIsoDateOnly_(r.Resolution_Deadline),
      quarter: progressStr_(r.Quarter),
      policyBasis: progressStr_(r.Policy_Basis) || POLICY_37_URL_,
      conditionsForResolution: progressStr_(r.Conditions_For_Resolution),
      emailSubject: progressStr_(r.Email_Subject),
      emailTo: progressStr_(r.Email_To),
      emailCc: progressStr_(r.Email_CC),
      emailSender: progressStr_(r.Email_Sender),
      emailFullText: progressStr_(r.Email_Full_Text),
      emailSentAt: progressStr_(r.Email_Sent_At),
      gradSchoolNotifiedAt: progressStr_(r.Grad_School_Notified_At),
      decisionRationale: progressStr_(r.Decision_Rationale),
      recordedBy: progressStr_(r.Recorded_By),
      recordedAt: progressStr_(r.Recorded_At),
      resolutionNote: progressStr_(r.Resolution_Note),
      resolvedAt: progressStr_(r.Resolved_At),
      blocksTaEligibility: Boolean(info.blocksTaEligibility)
    };
  });

  const latest = history.length ? history[history.length - 1] : null;
  const isResolved = !latest || latest.stage === 'RESOLVED' || latest.statusState === 'RESOLVED';
  const latestActive = isResolved ? null : latest;
  const blocksTaEligibility = Boolean(latestActive && latestActive.blocksTaEligibility);

  let daysRemaining = null;
  let isOverdue = false;
  if (latestActive && latestActive.resolutionDeadline) {
    const dm = latestActive.resolutionDeadline.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dm) {
      const ref = (nowDate instanceof Date && !isNaN(nowDate.getTime())) ? nowDate : new Date();
      const todayUtc = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate());
      const dueUtc = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]));
      daysRemaining = Math.round((dueUtc - todayUtc) / 86400000);
      isOverdue = daysRemaining < 0;
    }
  }

  return {
    latestActive: latestActive,
    blocksTaEligibility: blocksTaEligibility,
    daysRemaining: daysRemaining,
    isOverdue: isOverdue,
    history: history,
    stageGuidance: POLICY_37_STAGES_,
    policyUrl: POLICY_37_URL_
  };
}

/**
 * Pure helper (Wave AA9): compose a plain-prose warm-ochre UW Policy 3.7 email
 * via renderTaAllocEmail_() (with safe standalone fallback).
 */
function composePolicy37Email_(payload, settings) {
  const p = payload || {};
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const stageKey = progressStr_(p.stage || 'ALERT').toUpperCase();
  const stageInfo = POLICY_37_STAGES_[stageKey] || POLICY_37_STAGES_.ALERT;
  const studentName = progressStr_(p.studentName) || progressStr_(p.studentEmail) || 'Student';
  const policyGreeting = typeof taFormatGreeting_ === 'function'
    ? taFormatGreeting_(progressStr_(p.studentName), progressStr_(p.preferredFirst || p.Preferred_First))
    : (function () {
        const fn = progressFirstName_(progressStr_(p.studentName), '', progressStr_(p.preferredFirst || p.Preferred_First));
        return fn ? ('Dear ' + fn + ',') : 'Hello,';
      })();
  const to = progressStr_(p.emailTo || p.studentEmail);
  const cc = ensurePolicy37AdvisorCc_(p.emailCc !== undefined ? p.emailCc : p.cc, s);
  const quarter = progressStr_(p.quarter);
  const effectiveDate = formatIsoDateOnly_(p.effectiveDate) || new Date().toISOString().slice(0, 10);
  const deadline = formatIsoDateOnly_(p.resolutionDeadline);
  const conditions = progressStr_(p.conditionsForResolution);
  const resolutionNote = progressStr_(p.resolutionNote);
  const rationale = progressStr_(p.decisionRationale);
  const gpcName = String(s.GPC_NAME || 'Ben Marwick').trim();
  const gpcEmail = String(s.GPC_EMAIL || 'bmarwick@uw.edu').trim();

  const defaultSubject = '[UW Anthropology] ' + stageInfo.defaultEmailSubjectPrefix +
    (quarter ? (' (' + quarter + ')') : '') + ': ' + studentName;
  const subject = progressStr_(p.customSubject || p.emailSubject) || defaultSubject;

  const customBody = progressStr_(p.customBody || p.emailBody);
  const hasRenderer = typeof renderTaAllocEmail_ === 'function' &&
    typeof epara_ === 'function' && typeof et_ === 'function' &&
    typeof eb_ === 'function' && typeof el_ === 'function';

  let rendered;
  if (hasRenderer) {
    let before = [];
    let after = [];
    if (customBody) {
      before = customBody.split(/\n{2,}/).map(function (blk) { return blk.trim(); }).filter(Boolean).map(function (blk) {
        return epara_(et_(blk));
      });
    } else if (stageKey === 'RESOLVED') {
      before.push(epara_(
        et_('I am writing to confirm that you have met the departmental conditions for '),
        eb_(stageInfo.label),
        et_(quarter ? (' for ' + quarter) : ''),
        et_(' effective '),
        eb_(effectiveDate),
        et_(' under '),
        el_('UW Graduate School Policy 3.7', POLICY_37_URL_),
        et_('.')
      ));
      if (resolutionNote) {
        before.push(epara_(eb_('Resolution summary: '), et_(resolutionNote)));
      }
      after.push(epara_(
        et_('Your prior academic progress status has been lifted in departmental records, and your eligibility for departmental TA / ASE appointments is restored. Please reply to this email or contact the Graduate Program Advisor if you have any questions.')
      ));
    } else {
      const openingSentence = stageKey === 'NOTIFICATION'
        ? 'This written Academic Notification documents program-level academic progress concerns'
        : (stageKey === 'ALERT'
          ? 'This formal written notice places you on Academic Alert'
          : (stageKey === 'FINAL_ALERT'
            ? 'This formal written notice places you on Final Academic Alert'
            : 'This formal written notice informs you that the Department of Anthropology is recommending Academic Drop'));
      before.push(epara_(
        et_(openingSentence + ' in the UW Department of Anthropology'),
        et_(quarter ? (' (' + quarter + ')') : ''),
        et_(' effective '),
        eb_(effectiveDate),
        et_(' under '),
        el_('UW Graduate School Policy 3.7', POLICY_37_URL_),
        et_('.')
      ));
      if (rationale) {
        before.push(epara_(eb_('Basis for this notice: '), et_(rationale)));
      }
      if (conditions) {
        before.push(epara_(eb_('Conditions for resolution: '), et_(conditions)));
      }
      if (deadline) {
        before.push(epara_(eb_('Resolution deadline: '), eb_(deadline), et_('.')));
      }
      if (stageKey === 'NOTIFICATION') {
        after.push(epara_(
          et_('This Academic Notification is an informal program-level notice; the Graduate School is not formally notified, and it does not affect your TA / ASE appointment eligibility. Meeting the steps above will keep you in good standing.')
        ));
      } else if (stageKey === 'ALERT') {
        after.push(epara_(
          et_('Academic Alert is recorded in program and Graduate School records and does not appear on your official UW transcript. While Academic Alert is active, you are ineligible for departmental TA / ASE appointments. Meeting the conditions above by the deadline returns you to satisfactory progress.')
        ));
      } else if (stageKey === 'FINAL_ALERT') {
        after.push(epara_(
          et_('Final Academic Alert is a formal warning recorded with the Graduate School (not on your official transcript). While Final Academic Alert is active, you are ineligible for departmental TA / ASE appointments. Failure to meet the stated conditions by the deadline will result in a recommendation for Academic Drop under '),
          el_('UW Graduate School Policy 3.7', POLICY_37_URL_),
          et_('.')
        ));
      } else if (stageKey === 'DROP') {
        after.push(epara_(
          et_('Academic Drop removes a student from the graduate program and is recorded permanently on the official UW transcript. You are ineligible for TA / ASE appointments. Information regarding review and petition procedures is available in '),
          el_('UW Graduate School Policy 3.7', POLICY_37_URL_),
          et_('.')
        ));
      }
      after.push(epara_(
        et_('Please reply to this email or contact your faculty advisor and the Graduate Program Advisor to schedule a meeting to review this plan.')
      ));
    }

    const policyClosing = (stageKey === 'ALERT' || stageKey === 'FINAL_ALERT' || stageKey === 'DROP')
      ? 'Sincerely,'
      : 'Warmly,';
    rendered = renderTaAllocEmail_({
      settings: s,
      greeting: policyGreeting,
      before: before,
      after: after,
      closing: policyClosing,
      referenceId: 'POLICY37-' + stageKey,
      systemLabel: 'Graduate Academic Progress (UW Policy 3.7)'
    });
  } else {
    const policyClosingFallback = (stageKey === 'ALERT' || stageKey === 'FINAL_ALERT' || stageKey === 'DROP')
      ? 'Sincerely,'
      : 'Warmly,';
    const lines = [
      policyGreeting,
      '',
      customBody || (stageInfo.label + ' (' + (quarter || 'Current Term') + ') effective ' + effectiveDate + ' under UW Graduate School Policy 3.7 (' + POLICY_37_URL_ + ').'),
      conditions ? ('Conditions for resolution: ' + conditions) : '',
      deadline ? ('Resolution deadline: ' + deadline) : '',
      resolutionNote ? ('Resolution summary: ' + resolutionNote) : '',
      '',
      policyClosingFallback,
      gpcName,
      'Graduate Program Coordinator, Department of Anthropology'
    ].filter(function (x, i, arr) { return x !== '' || (i > 0 && arr[i - 1] !== ''); });
    const bodyText = lines.join('\n');
    rendered = {
      body: bodyText,
      htmlBody: '<div style="font-family:system-ui,sans-serif;max-width:600px;border-top:3px solid #8A5A00;padding:14px 4px">' +
        bodyText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>') + '</div>',
      senderName: gpcName + ', Graduate Program Coordinator (UW Anthropology)',
      replyTo: gpcEmail
    };
  }

  return {
    subject: subject,
    to: to,
    cc: cc,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    stageGuidance: stageInfo
  };
}

/**
 * Wave AW Part 2 (SEC-09): Checks whether viewerEmail is recused from Policy 3.7 records/actions
 * for studentEmail (listed as Advisor or Committee Chair on Grad Review Students/Reviews).
 */
function isPolicy37Recused_(viewerEmail, studentEmail, settings, preloadedTables) {
  const viewer = progressStr_(viewerEmail).toLowerCase();
  const target = progressStr_(studentEmail).toLowerCase();
  if (!viewer || !target) return false;
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : {});
  const isGpc = typeof isGpcEmail_ === 'function'
    ? Boolean(isGpcEmail_(viewer, s))
    : (progressStr_(s.GPC_EMAIL).toLowerCase() === viewer);
  if (!isGpc) return false; // Recusal applies when the GPC is the student's advisor or committee chair

  const splitEmails = function (val) {
    return String(val || '').split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  };
  const rowNamesViewer = function (row) {
    if (!row || typeof row !== 'object') return false;
    if (splitEmails(row.Advisor_Emails).indexOf(viewer) !== -1) return true;
    return progressStr_(row.Chair_Email).toLowerCase() === viewer;
  };

  let students = (preloadedTables && Array.isArray(preloadedTables.gradStudents)) ? preloadedTables.gradStudents : null;
  let reviews = (preloadedTables && Array.isArray(preloadedTables.gradReviews)) ? preloadedTables.gradReviews : null;
  if (students === null) {
    try {
      const studentsTab = (s && s.GRAD_REVIEW_STUDENTS_SHEET) || 'Students';
      students = readAdvisingTabObjects_(studentsTab, s);
    } catch (e) {
      students = [];
    }
  }
  const stuRow = students.find(function (r) {
    return progressStr_(r.Email || r.Student_Email).toLowerCase() === target;
  });
  if (stuRow && rowNamesViewer(stuRow)) return true;

  if (reviews === null) {
    try {
      reviews = readAdvisingTabObjects_('Reviews', s);
    } catch (e) {
      reviews = [];
    }
  }
  if (reviews.some(function (r) {
    return progressStr_(r.Student_Email).toLowerCase() === target && rowNamesViewer(r);
  })) {
    return true;
  }
  return false;
}

/**
 * Wave AW Part 2 (SEC-09): Restricts Policy 3.7 preview/record/resolve RPCs to the
 * Graduate Program Advisor (GPA) and non-recused Graduate Program Coordinator (GPC).
 */
function assertPolicy37Authorized_(studentEmail, settings) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : {});
  const actor = assertGpaOrGpc_();
  if (studentEmail && isPolicy37Recused_(actor, studentEmail, s)) {
    throw new Error('Access denied: you are recused from UW Policy 3.7 actions for your own advisee or committee student.');
  }
  return actor;
}

function composePolicy37EmailPreview(payload) {
  const settings = getSettings_();
  const p = payload || {};
  assertPolicy37Authorized_(progressStr_(p.studentEmail).toLowerCase(), settings);
  return composePolicy37Email_(payload, settings);
}

function recordPolicy37Action(payload) {
  const p = payload || {};
  const studentEmail = progressStr_(p.studentEmail).toLowerCase();
  if (!studentEmail) throw new Error('studentEmail is required.');
  const settings = getSettings_();
  const actor = assertPolicy37Authorized_(studentEmail, settings);
  const stage = progressStr_(p.stage).toUpperCase();
  if (['NOTIFICATION', 'ALERT', 'FINAL_ALERT', 'DROP'].indexOf(stage) === -1) {
    throw new Error('Invalid Policy 3.7 stage: ' + stage + '. Use NOTIFICATION, ALERT, FINAL_ALERT, or DROP.');
  }
  const sendEmail = Boolean(p.sendEmail);
  if (sendEmail && p.confirmedHighConsequence !== true) {
    throw new Error('High-consequence confirmation is required before sending a Policy 3.7 email.');
  }

  return withProgressScriptLock_(function () {
  const nowIso = new Date().toISOString();
  const activeCycleId = String(settings.ACTIVE_CYCLE_ID || (typeof CONFIG !== 'undefined' && CONFIG.ACTIVE_CYCLE_ID) || '').trim();
  const effectiveDate = formatIsoDateOnly_(p.effectiveDate) || nowIso.slice(0, 10);
  const resolutionDeadline = formatIsoDateOnly_(p.resolutionDeadline);
  const studentName = progressStr_(p.studentName) || studentEmail;
  const emailDraft = composePolicy37Email_(Object.assign({}, p, {
    studentEmail: studentEmail,
    studentName: studentName,
    stage: stage,
    effectiveDate: effectiveDate,
    resolutionDeadline: resolutionDeadline
  }), settings);

  let emailSentAt = '';
  let redirected = false;
  if (sendEmail) {
    const mailRes = sendFormattedTaEmail_({
      to: emailDraft.to,
      cc: ensurePolicy37AdvisorCc_(emailDraft.cc, settings),
      subject: emailDraft.subject,
      body: emailDraft.body,
      htmlBody: emailDraft.htmlBody,
      senderName: emailDraft.senderName,
      replyTo: emailDraft.replyTo,
      cycleId: activeCycleId
    });
    emailSentAt = nowIso;
    redirected = Boolean(mailRes && mailRes.redirected);
    try {
      appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
        Timestamp: nowIso,
        Template_Code: 'POLICY37_' + stage,
        To_Email: (mailRes && mailRes.to) || emailDraft.to,
        CC_Email: (mailRes && mailRes.cc) || '',
        Subject: (mailRes && mailRes.subject) || emailDraft.subject,
        Cycle_ID: activeCycleId,
        Entity_ID: studentEmail,
        Status: redirected ? 'SENT_SAFE_MODE' : 'SENT',
        Error_Message: ''
      });
    } catch (e) {}
  }

  const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
  const actionId = 'P37-' + effectiveDate.replace(/-/g, '') + '-' + netId + '-' + Math.floor(100 + Math.random() * 900);
  const stageInfo = POLICY_37_STAGES_[stage];
  const rowObj = {
    Action_ID: actionId,
    Student_Email: studentEmail,
    Student_Name: studentName,
    Stage: stage,
    Status_State: 'ACTIVE',
    Effective_Date: effectiveDate,
    Resolution_Deadline: resolutionDeadline,
    Quarter: progressStr_(p.quarter),
    Policy_Basis: progressStr_(p.policyBasis) || POLICY_37_URL_,
    Conditions_For_Resolution: progressStr_(p.conditionsForResolution),
    Email_Subject: sendEmail ? emailDraft.subject : progressStr_(p.customSubject || emailDraft.subject),
    Email_To: emailDraft.to,
    Email_CC: emailDraft.cc,
    Email_Sender: emailDraft.senderName,
    Email_Full_Text: sendEmail ? emailDraft.body : progressStr_(p.customBody || emailDraft.body),
    Email_Sent_At: emailSentAt,
    Grad_School_Notified_At: progressStr_(p.gradSchoolNotifiedAt) || (stageInfo.gradSchoolNotified && p.gradSchoolNotified ? nowIso : ''),
    Decision_Rationale: progressStr_(p.decisionRationale),
    Recorded_By: actor,
    Recorded_At: nowIso,
    Resolution_Note: '',
    Resolved_At: ''
  };

  const tab = getAdvisingTab_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, settings);
  const newRowNum = appendAdvisingTabObject_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, rowObj, settings);
  setPlainTextDateCells_(tab, newRowNum, SHEET_SCHEMAS_.Academic_Progress_Actions, ['Effective_Date', 'Resolution_Deadline']);
  try { SpreadsheetApp.flush(); } catch (e) {}

  if (typeof logAudit_ === 'function') {
    logAudit_('RECORD_POLICY37_ACTION', 'Academic_Progress_Actions', actionId, '', stage, {
      studentEmail: studentEmail,
      sendEmail: sendEmail,
      redirected: redirected,
      resolutionDeadline: resolutionDeadline,
      actor: actor
    });
  }

  const summary = summarizeStudentPolicy37_(readAdvisingTabObjects_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, settings), studentEmail);
  return Object.assign({}, summary, {
    ok: true,
    actionId: actionId,
    emailSent: sendEmail,
    redirected: redirected
  });
  });
}

function resolvePolicy37Action(payload) {
  const p = payload || {};
  const studentEmail = progressStr_(p.studentEmail).toLowerCase();
  if (!studentEmail) throw new Error('studentEmail is required.');
  const settings = getSettings_();
  const actor = assertPolicy37Authorized_(studentEmail, settings);
  const sendEmail = Boolean(p.sendEmail);
  if (sendEmail && p.confirmedHighConsequence !== true) {
    throw new Error('High-consequence confirmation is required before sending a Policy 3.7 resolution email.');
  }
  // Wave AP4: a resolution is a formal record, so it always carries a note saying why.
  const requiredResolutionNote = progressStr_(p.resolutionNote || p.decisionRationale);
  if (!requiredResolutionNote) {
    throw new Error('A resolution note is required to record Return to Satisfactory Progress.');
  }

  return withProgressScriptLock_(function () {
  const nowIso = new Date().toISOString();
  const activeCycleId = String(settings.ACTIVE_CYCLE_ID || (typeof CONFIG !== 'undefined' && CONFIG.ACTIVE_CYCLE_ID) || '').trim();
  const effectiveDate = formatIsoDateOnly_(p.effectiveDate) || nowIso.slice(0, 10);
  const studentName = progressStr_(p.studentName) || studentEmail;
  const resolutionNote = progressStr_(p.resolutionNote || p.decisionRationale);
  const emailDraft = composePolicy37Email_(Object.assign({}, p, {
    studentEmail: studentEmail,
    studentName: studentName,
    stage: 'RESOLVED',
    effectiveDate: effectiveDate,
    resolutionNote: resolutionNote
  }), settings);

  let emailSentAt = '';
  let redirected = false;
  if (sendEmail) {
    const mailRes = sendFormattedTaEmail_({
      to: emailDraft.to,
      cc: ensurePolicy37AdvisorCc_(emailDraft.cc, settings),
      subject: emailDraft.subject,
      body: emailDraft.body,
      htmlBody: emailDraft.htmlBody,
      senderName: emailDraft.senderName,
      replyTo: emailDraft.replyTo,
      cycleId: activeCycleId
    });
    emailSentAt = nowIso;
    redirected = Boolean(mailRes && mailRes.redirected);
  }

  const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
  const actionId = 'P37-RES-' + effectiveDate.replace(/-/g, '') + '-' + netId + '-' + Math.floor(100 + Math.random() * 900);
  const rowObj = {
    Action_ID: actionId,
    Student_Email: studentEmail,
    Student_Name: studentName,
    Stage: 'RESOLVED',
    Status_State: 'RESOLVED',
    Effective_Date: effectiveDate,
    Resolution_Deadline: '',
    Quarter: progressStr_(p.quarter),
    Policy_Basis: POLICY_37_URL_,
    Conditions_For_Resolution: '',
    Email_Subject: sendEmail ? emailDraft.subject : '',
    Email_To: sendEmail ? emailDraft.to : '',
    Email_CC: sendEmail ? emailDraft.cc : '',
    Email_Sender: sendEmail ? emailDraft.senderName : '',
    Email_Full_Text: sendEmail ? emailDraft.body : '',
    Email_Sent_At: emailSentAt,
    Grad_School_Notified_At: '',
    Decision_Rationale: progressStr_(p.decisionRationale),
    Recorded_By: actor,
    Recorded_At: nowIso,
    Resolution_Note: resolutionNote,
    Resolved_At: nowIso
  };

  const tab = getAdvisingTab_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, settings);
  const newRowNum = appendAdvisingTabObject_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, rowObj, settings);
  setPlainTextDateCells_(tab, newRowNum, SHEET_SCHEMAS_.Academic_Progress_Actions, ['Effective_Date']);
  try { SpreadsheetApp.flush(); } catch (e) {}

  if (typeof logAudit_ === 'function') {
    logAudit_('RESOLVE_POLICY37_ACTION', 'Academic_Progress_Actions', actionId, '', 'RESOLVED', {
      studentEmail: studentEmail,
      sendEmail: sendEmail,
      redirected: redirected,
      actor: actor
    });
  }

  const summary = summarizeStudentPolicy37_(readAdvisingTabObjects_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, settings), studentEmail);
  return Object.assign({}, summary, {
    ok: true,
    actionId: actionId,
    emailSent: sendEmail,
    redirected: redirected
  });
  });
}

// ============================================================================
// Wave AA5 & AA6: GPA/GPC Meeting Log & Cross-Student To-Do List
// ============================================================================

/**
 * Pure helper (Wave AA6): returns true for empty strings or "NA" / "N/A" /
 * "n.a." / "none" placeholders so they never clutter the cross-student To-Do page.
 */
function isIgnoredNaTodoText_(text) {
  const s = String(text == null ? '' : text).trim();
  return !s || /^(n\/?a|n\.a\.?|none)$/i.test(s);
}

function normalizeTodoStatus_(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'archived' || s === 'archive') return 'Archived';
  if (s === 'completed' || s === 'complete' || s === 'done') return 'Completed';
  if (s === 'in progress' || s === 'in_progress') return 'In progress';
  return 'Not started';
}

const GPA_MEETING_NOTES_AF3_COLS_ = [
  'Note_ID', 'Student_Email', 'Student_Name', 'Meeting_Date', 'Note_Text',
  'Created_By', 'Created_At', 'Updated_At',
  'Attachment_File_ID', 'Attachment_File_Name', 'Attachment_URL', 'Attachments_JSON',
  'Record_Status', 'Version', 'Updated_By', 'Revision_History_JSON'
];

function normalizeGpaNoteRecordStatus_(raw) {
  const s = progressStr_(raw).toUpperCase();
  if (s === 'HIDDEN') return 'HIDDEN';
  if (s === 'DELETED') return 'DELETED';
  return 'ACTIVE';
}

function normalizeGpaNoteVersion_(raw) {
  const n = parseInt(raw, 10);
  return (!isNaN(n) && n >= 1) ? n : 1;
}

/**
 * Pure helper (Wave AF3): parse `Revision_History_JSON` safely into a
 * chronological array of prior revision entries.
 */
function parseGpaRevisionHistory_(rawJson) {
  if (!rawJson) return [];
  let parsed = rawJson;
  if (typeof rawJson === 'string') {
    const trimmed = rawJson.trim();
    if (!trimmed) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(function (item) {
    return item && typeof item === 'object';
  }).map(function (item) {
    return {
      version: normalizeGpaNoteVersion_(item.version),
      action: progressStr_(item.action).toUpperCase() || 'EDIT',
      previousText: progressStr_(item.previousText),
      previousDate: formatIsoDateOnly_(item.previousDate),
      previousStatus: normalizeGpaNoteRecordStatus_(item.previousStatus),
      reason: progressStr_(item.reason),
      actor: progressStr_(item.actor).toLowerCase(),
      timestamp: progressStr_(item.timestamp)
    };
  });
}

/**
 * Pure helper (Wave AF3): validate protected GPA Meeting Note mutations
 * (`EDIT`, `HIDE`, `UNHIDE`, `DELETE`) enforcing mandatory audit reasons,
 * typed confirmations, and GPC-or-author authorization on `DELETE`.
 */
function validateGpaNoteMutation_(action, payload, noteRow, actorEmail, settings) {
  const act = progressStr_(action).toUpperCase();
  const p = (payload && typeof payload === 'object') ? payload : {};
  const row = (noteRow && typeof noteRow === 'object') ? noteRow : null;
  if (!row || !progressStr_(row.Note_ID)) {
    throw new Error('Meeting note not found.');
  }
  const currentStatus = normalizeGpaNoteRecordStatus_(row.Record_Status);
  const actor = progressStr_(actorEmail).toLowerCase();
  const reason = progressStr_(p.reason);
  const confirmText = progressStr_(p.confirmText).toUpperCase();
  const s = settings || {};
  const gpcEmail = progressStr_(s.GPC_EMAIL || (typeof CONFIG !== 'undefined' && CONFIG.GPC_EMAIL)).toLowerCase();
  const noteAuthor = progressStr_(row.Created_By).toLowerCase();

  if (act === 'EDIT') {
    if (currentStatus === 'DELETED') {
      throw new Error('Cannot edit a deleted meeting note.');
    }
    const noteText = progressStr_(p.noteText);
    if (!noteText) {
      throw new Error('Meeting note text cannot be empty.');
    }
    if (reason.length < 8) {
      throw new Error('Please provide a reason for editing this note (at least 8 characters).');
    }
    return {
      ok: true,
      action: 'EDIT',
      noteText: noteText,
      meetingDate: formatIsoDateOnly_(p.meetingDate) || formatIsoDateOnly_(row.Meeting_Date),
      reason: reason
    };
  }

  if (act === 'HIDE') {
    if (currentStatus === 'DELETED') {
      throw new Error('Cannot hide a deleted meeting note.');
    }
    if (reason.length < 8) {
      throw new Error('Please provide a reason for hiding this note (at least 8 characters).');
    }
    if (confirmText !== 'HIDE') {
      throw new Error('Type HIDE to confirm hiding this meeting note.');
    }
    return {
      ok: true,
      action: 'HIDE',
      reason: reason,
      archiveLinkedTodos: Boolean(p.archiveLinkedTodos)
    };
  }

  if (act === 'UNHIDE') {
    if (currentStatus === 'DELETED') {
      throw new Error('Cannot unhide a deleted meeting note.');
    }
    if (reason.length < 5) {
      throw new Error('Please provide a reason for restoring this hidden note (at least 5 characters).');
    }
    return {
      ok: true,
      action: 'UNHIDE',
      reason: reason
    };
  }

  if (act === 'DELETE') {
    if (currentStatus === 'DELETED') {
      throw new Error('This meeting note is already deleted.');
    }
    const isGpc = Boolean(gpcEmail && actor === gpcEmail);
    const isOriginalAuthor = Boolean(noteAuthor && actor === noteAuthor);
    if (!isGpc && !isOriginalAuthor) {
      throw new Error('Only the Graduate Program Coordinator (GPC) or the original note author (' + (noteAuthor || 'unknown') + ') may delete a meeting note.');
    }
    if (reason.length < 8) {
      throw new Error('Please provide a reason for deleting this note (at least 8 characters).');
    }
    if (p.confirmChecked !== true) {
      throw new Error('You must check the confirmation box before deleting a meeting note.');
    }
    if (confirmText !== 'DELETE') {
      throw new Error('Type DELETE to confirm removing this meeting note from the student profile timeline.');
    }
    return {
      ok: true,
      action: 'DELETE',
      reason: reason,
      archiveLinkedTodos: Boolean(p.archiveLinkedTodos)
    };
  }

  if (act === 'RESTORE_DELETED') {
    if (currentStatus !== 'DELETED') {
      throw new Error('Only a deleted meeting note can be restored here.');
    }
    const isGpc = Boolean(gpcEmail && actor === gpcEmail);
    const isOriginalAuthor = Boolean(noteAuthor && actor === noteAuthor);
    if (!isGpc && !isOriginalAuthor) {
      throw new Error('Only the Graduate Program Coordinator (GPC) or the original note author (' + (noteAuthor || 'unknown') + ') may restore a deleted meeting note.');
    }
    if (reason.length < 5) {
      throw new Error('Please provide a reason for restoring this deleted note (at least 5 characters).');
    }
    return {
      ok: true,
      action: 'RESTORE_DELETED',
      reason: reason
    };
  }

  throw new Error('Unsupported GPA meeting note action: ' + act);
}

function assertGpaOrGpc_() {
  const email = getActiveUserEmail_();
  if (!isGpaOrGpcEmail_(email)) {
    throw new Error('Access denied: the GPA Meeting Log and To-Do List are restricted to the Graduate Program Advisor (GPA) and Graduate Program Coordinator (GPC).');
  }
  return email;
}

/**
 * Pure helper (Wave AC5 + Wave AW Part 2 SEC-10): validate GPA meeting note document upload.
 * Strictly requires non-empty meeting note content, fileName, base64Data,
 * allowed document extension/MIME (rejecting HTML/SVG/JS/executables), and decoded size <= 10 MB.
 */
function validateGpaNoteAttachment_(noteText, fileName, base64Data, mimeType) {
  if (!progressStr_(noteText)) {
    throw new Error('Please enter a meeting note first. Every uploaded document must be associated with a note with content.');
  }
  const fname = progressStr_(fileName);
  if (!fname) {
    throw new Error('Please choose a document file to upload.');
  }
  if (typeof validateUploadedFile_ === 'function') {
    const chk = validateUploadedFile_({ name: fname, mimeType: mimeType || '' }, 'GPA_Note_Attachments');
    if (!chk.ok) throw new Error(chk.error || 'Unsupported attachment file type.');
  } else {
    const dotIdx = fname.lastIndexOf('.');
    const ext = dotIdx !== -1 ? fname.slice(dotIdx + 1).toLowerCase().trim() : '';
    const allowedExts = { pdf: true, doc: true, docx: true };
    if (!ext || !allowedExts[ext]) {
      throw new Error('Unsupported or disallowed file type (.' + (ext || 'unknown') + '). Only PDF or Word (.pdf, .docx, .doc) files are allowed.');
    }
    const mime = String(mimeType || '').split(';')[0].trim().toLowerCase();
    if (mime && /^(text\/html|application\/javascript|text\/javascript|image\/svg\+xml|application\/x-msdownload|application\/x-sh)/i.test(mime)) {
      throw new Error('Disallowed MIME type (' + mime + '). Only PDF or Word (.pdf, .docx, .doc) files are allowed.');
    }
  }
  const b64 = String(base64Data || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '').trim();
  if (!b64) {
    throw new Error('Uploaded file content is empty.');
  }
  const padding = b64.endsWith('==') ? 2 : (b64.endsWith('=') ? 1 : 0);
  const bytes = Math.floor((b64.length * 3) / 4) - padding;
  if (bytes > 10 * 1024 * 1024) {
    throw new Error('Uploaded document exceeds the 10 MB size limit.');
  }
  return { ok: true, fileName: fname, base64Clean: b64, bytes: bytes };
}

/**
 * Pure helper (Wave AC5): parse a GPA_Meeting_Notes row's attachments from
 * `Attachments_JSON` (falling back to single-file columns if present).
 */
function parseNoteAttachments_(noteRow) {
  if (!noteRow || typeof noteRow !== 'object') return [];
  const rawJson = noteRow.Attachments_JSON;
  let parsed = null;
  if (Array.isArray(rawJson)) {
    parsed = rawJson;
  } else if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const arr = JSON.parse(rawJson);
      if (Array.isArray(arr)) parsed = arr;
    } catch (e) {}
  }
  if (Array.isArray(parsed) && parsed.length) {
    return parsed.map(function (a) {
      if (!a || typeof a !== 'object') return null;
      const fid = progressStr_(a.fileId || a.Attachment_File_ID);
      const url = progressStr_(a.url || a.Attachment_URL) || (fid ? ('https://drive.google.com/file/d/' + fid + '/view') : '');
      const fname = progressStr_(a.fileName || a.Attachment_File_Name) || 'Document';
      if (!fid && !url) return null;
      return {
        fileId: fid,
        fileName: fname,
        url: url,
        uploadedAt: progressStr_(a.uploadedAt),
        uploadedBy: progressStr_(a.uploadedBy)
      };
    }).filter(Boolean);
  }
  const singleId = progressStr_(noteRow.Attachment_File_ID);
  const singleUrl = progressStr_(noteRow.Attachment_URL) || (singleId ? ('https://drive.google.com/file/d/' + singleId + '/view') : '');
  const singleName = progressStr_(noteRow.Attachment_File_Name);
  if (singleId || singleUrl) {
    return [{
      fileId: singleId,
      fileName: singleName || 'Document',
      url: singleUrl,
      uploadedAt: progressStr_(noteRow.Updated_At || noteRow.Created_At),
      uploadedBy: progressStr_(noteRow.Created_By)
    }];
  }
  return [];
}

function ensureSheetHeaderColumns_(tab, requiredCols) {
  const lastCol = typeof tab.getLastColumn === 'function' ? tab.getLastColumn() : 0;
  let liveHeaders = [];
  if (lastCol >= 1 && typeof tab.getRange === 'function') {
    liveHeaders = tab.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
  }
  const missing = (requiredCols || []).filter(function (c) {
    return liveHeaders.indexOf(c) === -1;
  });
  if (missing.length && typeof tab.getRange === 'function') {
    const startCol = Math.max(1, liveHeaders.length + 1);
    const rng = tab.getRange(1, startCol, 1, missing.length);
    rng.setValues([missing]);
    if (typeof rng.setFontWeight === 'function') rng.setFontWeight('bold');
    if (typeof rng.setBackground === 'function') rng.setBackground('#FDECC8');
    liveHeaders = liveHeaders.concat(missing);
  }
  return liveHeaders;
}

/**
 * Pure helper (Wave AF3): return `{ notes, hiddenNotes }` for a student,
 * normalizing `recordStatus`, `version`, `updatedAt`, `updatedBy`, and
 * `revisionHistory`, separating `HIDDEN` notes, and excluding `DELETED` rows.
 */
function getStudentGpaMeetingLog_(noteRows, todoRows, studentEmail) {
  const target = String(studentEmail || '').trim().toLowerCase();
  const todosByNote = {};
  (todoRows || []).forEach(function (t) {
    if (!t || typeof t !== 'object') return;
    const em = progressStr_(t.Student_Email).toLowerCase();
    if (target && em !== target) return;
    const nid = progressStr_(t.Note_ID);
    if (!todosByNote[nid]) todosByNote[nid] = [];
    const taskText = progressStr_(t.Task_Text);
    todosByNote[nid].push({
      todoId: progressStr_(t.Todo_ID),
      noteId: nid,
      studentEmail: em,
      studentName: progressStr_(t.Student_Name),
      taskText: taskText,
      dueDate: formatIsoDateOnly_(t.Due_Date),
      status: normalizeTodoStatus_(t.Status),
      isNaPlaceholder: isIgnoredNaTodoText_(taskText),
      createdBy: progressStr_(t.Created_By),
      createdAt: progressStr_(t.Created_At),
      completedAt: progressStr_(t.Completed_At),
      updatedAt: progressStr_(t.Updated_At)
    });
  });

  const activeNotes = [];
  const hiddenNotes = [];
  const deletedNotes = [];
  (noteRows || []).forEach(function (n) {
    if (!n || typeof n !== 'object') return;
    if (target && progressStr_(n.Student_Email).toLowerCase() !== target) return;
    const recordStatus = normalizeGpaNoteRecordStatus_(n.Record_Status);
    const nid = progressStr_(n.Note_ID);
    const normalized = {
      noteId: nid,
      studentEmail: progressStr_(n.Student_Email).toLowerCase(),
      studentName: progressStr_(n.Student_Name),
      meetingDate: formatIsoDateOnly_(n.Meeting_Date),
      noteText: progressStr_(n.Note_Text),
      createdBy: progressStr_(n.Created_By),
      createdAt: progressStr_(n.Created_At),
      updatedAt: progressStr_(n.Updated_At),
      updatedBy: progressStr_(n.Updated_By),
      recordStatus: recordStatus,
      version: normalizeGpaNoteVersion_(n.Version),
      revisionHistory: parseGpaRevisionHistory_(n.Revision_History_JSON),
      attachments: parseNoteAttachments_(n),
      todos: todosByNote[nid] || []
    };
    if (recordStatus === 'DELETED') deletedNotes.push(normalized);
    else if (recordStatus === 'HIDDEN') hiddenNotes.push(normalized);
    else activeNotes.push(normalized);
  });

  const sortNewest = function (a, b) {
    const da = a.meetingDate || a.createdAt || '';
    const db = b.meetingDate || b.createdAt || '';
    const cmp = db.localeCompare(da);
    if (cmp !== 0) return cmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  };
  activeNotes.sort(sortNewest);
  hiddenNotes.sort(sortNewest);
  deletedNotes.sort(sortNewest);

  return {
    notes: activeNotes,
    hiddenNotes: hiddenNotes,
    deletedNotes: deletedNotes
  };
}

/**
 * Pure helper (Wave AA5 + AC5 + AF3): build a student's active GPA Meeting Log
 * sorted newest Meeting_Date / Created_At first, with each note's attached
 * To-Do items, documents, version, and revision history.
 */
function buildStudentGpaMeetingLog_(noteRows, todoRows, studentEmail) {
  return getStudentGpaMeetingLog_(noteRows, todoRows, studentEmail).notes;
}

/**
 * Pure helper (Wave AA6 + AB11): build the cross-student GPA To-Do list,
 * strictly excluding all NA / N/A / none placeholder rows while tracking
 * `naIgnoredCount` and returning `recentNotes` so the GPA can always see saved
 * meeting notes even when all entries were marked NA.
 */
function buildGpaTodosList_(todoRows, noteRows, mygradLinksByEmail, appUrl, studentStatusByEmail) {
  const baseUrl = String(appUrl || '').replace(/\/+$/, '');
  const mgMap = mygradLinksByEmail || {};
  const stMap = studentStatusByEmail || {};
  const noteById = {};
  (noteRows || []).forEach(function (n) {
    if (!n || typeof n !== 'object') return;
    const nid = progressStr_(n.Note_ID);
    if (nid) noteById[nid] = n;
  });

  let notStarted = 0;
  let inProgress = 0;
  let completed = 0;
  let naIgnoredCount = 0;
  const todoCountsByNote = {};

  const todos = [];
  (todoRows || []).forEach(function (t) {
    if (!t || typeof t !== 'object') return;
    const nid = progressStr_(t.Note_ID);
    if (nid && !todoCountsByNote[nid]) todoCountsByNote[nid] = { open: 0, completed: 0, na: 0 };
    const taskText = progressStr_(t.Task_Text);
    if (isIgnoredNaTodoText_(taskText)) {
      naIgnoredCount++;
      if (nid) todoCountsByNote[nid].na++;
      return;
    }
    const status = normalizeTodoStatus_(t.Status);
    if (status === 'Archived') return;
    if (nid) {
      if (status === 'Completed') todoCountsByNote[nid].completed++;
      else todoCountsByNote[nid].open++;
    }

    const em = progressStr_(t.Student_Email).toLowerCase();
    const parent = noteById[nid] || {};
    if (status === 'Completed') completed++;
    else if (status === 'In progress') inProgress++;
    else notStarted++;

    const noteText = progressStr_(parent.Note_Text);
    const notePreview = noteText.length > 180 ? (noteText.slice(0, 177) + '...') : noteText;
    const mg = mgMap[em] || null;
    const mygradStudentUrl = progressStr_(mg && (mg.studentUrl || mg.detailUrl));
    const profileUrl = (baseUrl ? baseUrl : '') + '?view=student-profile&email=' + encodeURIComponent(em);

    todos.push({
      todoId: progressStr_(t.Todo_ID),
      noteId: nid,
      studentEmail: em,
      studentName: progressStr_(t.Student_Name || parent.Student_Name) || em,
      studentStatus: progressStr_(stMap[em]),
      taskText: taskText,
      dueDate: formatIsoDateOnly_(t.Due_Date),
      status: status,
      meetingDate: formatIsoDateOnly_(parent.Meeting_Date),
      noteText: noteText,
      notePreview: notePreview,
      profileUrl: profileUrl,
      mygradStudentUrl: mygradStudentUrl,
      createdBy: progressStr_(t.Created_By),
      createdAt: progressStr_(t.Created_At),
      completedAt: progressStr_(t.Completed_At),
      updatedAt: progressStr_(t.Updated_At)
    });
  });

  const statusOrder = { 'In progress': 0, 'Not started': 1, 'Completed': 2 };
  todos.sort(function (a, b) {
    const sa = statusOrder[a.status] !== undefined ? statusOrder[a.status] : 1;
    const sb = statusOrder[b.status] !== undefined ? statusOrder[b.status] : 1;
    if (sa !== sb) return sa - sb;
    const ma = a.meetingDate || a.createdAt || '';
    const mb = b.meetingDate || b.createdAt || '';
    const mCmp = mb.localeCompare(ma);
    if (mCmp !== 0) return mCmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });

  const buildNoteSummaryObj = function (n, recordStatusVal) {
    const nid = progressStr_(n.Note_ID);
    const em = progressStr_(n.Student_Email).toLowerCase();
    const noteText = progressStr_(n.Note_Text);
    const notePreview = noteText.length > 180 ? (noteText.slice(0, 177) + '...') : noteText;
    const mg = mgMap[em] || null;
    const mygradStudentUrl = progressStr_(mg && (mg.studentUrl || mg.detailUrl));
    const profileUrl = (baseUrl ? baseUrl : '') + '?view=student-profile&email=' + encodeURIComponent(em);
    const tc = (nid && todoCountsByNote[nid]) || { open: 0, completed: 0, na: 0 };
    return {
      noteId: nid,
      studentEmail: em,
      studentName: progressStr_(n.Student_Name) || em,
      studentStatus: progressStr_(stMap[em]),
      meetingDate: formatIsoDateOnly_(n.Meeting_Date),
      noteText: noteText,
      notePreview: notePreview,
      createdBy: progressStr_(n.Created_By),
      createdAt: progressStr_(n.Created_At),
      updatedAt: progressStr_(n.Updated_At),
      updatedBy: progressStr_(n.Updated_By),
      recordStatus: recordStatusVal,
      version: normalizeGpaNoteVersion_(n.Version),
      revisionHistory: parseGpaRevisionHistory_(n.Revision_History_JSON),
      profileUrl: profileUrl,
      mygradStudentUrl: mygradStudentUrl,
      attachments: parseNoteAttachments_(n),
      activeTodoCount: tc.open,
      completedTodoCount: tc.completed,
      naTodoCount: tc.na,
      totalTodoCount: tc.open + tc.completed + tc.na
    };
  };
  const sortNotesNewest = function (a, b) {
    const da = a.meetingDate || a.createdAt || '';
    const db = b.meetingDate || b.createdAt || '';
    const cmp = db.localeCompare(da);
    if (cmp !== 0) return cmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  };

  const recentNotes = (noteRows || []).filter(function (n) {
    if (!n || typeof n !== 'object') return false;
    if (normalizeGpaNoteRecordStatus_(n.Record_Status) !== 'ACTIVE') return false;
    return Boolean(progressStr_(n.Note_ID) || progressStr_(n.Note_Text));
  }).map(function (n) {
    return buildNoteSummaryObj(n, 'ACTIVE');
  }).sort(sortNotesNewest);

  const hiddenNotes = (noteRows || []).filter(function (n) {
    if (!n || typeof n !== 'object') return false;
    if (normalizeGpaNoteRecordStatus_(n.Record_Status) !== 'HIDDEN') return false;
    return Boolean(progressStr_(n.Note_ID) || progressStr_(n.Note_Text));
  }).map(function (n) {
    return buildNoteSummaryObj(n, 'HIDDEN');
  }).sort(sortNotesNewest);

  return {
    todos: todos,
    counts: {
      notStarted: notStarted,
      inProgress: inProgress,
      completed: completed,
      total: todos.length
    },
    naIgnoredCount: naIgnoredCount,
    totalNotesCount: recentNotes.length,
    recentNotes: recentNotes,
    hiddenNotes: hiddenNotes
  };
}

function upsertGpaMeetingNoteDraft_(opts) {
  const o = opts || {};
  const studentEmail = progressStr_(o.studentEmail).toLowerCase();
  const studentName = progressStr_(o.studentName) || studentEmail;
  const noteText = progressStr_(o.noteText);
  const actor = progressStr_(o.actor);
  const nowIso = new Date().toISOString();
  const meetingDate = formatIsoDateOnly_(o.meetingDate) || nowIso.slice(0, 10);
  const reqNoteId = progressStr_(o.noteId);

  const noteTab = getAdvisingTab_(CONFIG.TABS.GPA_MEETING_NOTES);
  const liveHeaders = ensureSheetHeaderColumns_(noteTab, GPA_MEETING_NOTES_AF3_COLS_);
  const existingRows = readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES);
  const match = reqNoteId
    ? existingRows.find(function (r) {
        return progressStr_(r.Note_ID) === reqNoteId &&
          progressStr_(r.Student_Email).toLowerCase() === studentEmail;
      })
    : null;

  if (match) {
    const dateIdx = liveHeaders.indexOf('Meeting_Date');
    const textIdx = liveHeaders.indexOf('Note_Text');
    const updIdx = liveHeaders.indexOf('Updated_At');
    const nameIdx = liveHeaders.indexOf('Student_Name');
    if (dateIdx !== -1 && meetingDate) {
      const rng = noteTab.getRange(match._rowNumber, dateIdx + 1);
      if (typeof rng.setNumberFormat === 'function') rng.setNumberFormat('@');
      rng.setValue(meetingDate);
    }
    if (textIdx !== -1 && noteText) {
      noteTab.getRange(match._rowNumber, textIdx + 1).setValue(noteText);
    }
    if (nameIdx !== -1 && studentName && !progressStr_(match.Student_Name)) {
      noteTab.getRange(match._rowNumber, nameIdx + 1).setValue(studentName);
    }
    if (updIdx !== -1) {
      noteTab.getRange(match._rowNumber, updIdx + 1).setValue(nowIso);
    }
    return { noteId: reqNoteId, rowNumber: match._rowNumber, isNew: false, nowIso: nowIso, meetingDate: meetingDate, existingRow: match };
  }

  const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
  const noteId = 'NOTE-' + meetingDate.replace(/-/g, '') + '-' + netId + '-' + Math.floor(100 + Math.random() * 900);
  const noteRowNum = appendAdvisingTabObject_(CONFIG.TABS.GPA_MEETING_NOTES, {
    Note_ID: noteId,
    Student_Email: studentEmail,
    Student_Name: studentName,
    Meeting_Date: meetingDate,
    Note_Text: noteText,
    Created_By: actor,
    Created_At: nowIso,
    Updated_At: nowIso,
    Attachment_File_ID: '',
    Attachment_File_Name: '',
    Attachment_URL: '',
    Attachments_JSON: '',
    Record_Status: 'ACTIVE',
    Version: 1,
    Updated_By: actor,
    Revision_History_JSON: '[]'
  });
  setPlainTextDateCells_(noteTab, noteRowNum, liveHeaders, ['Meeting_Date']);
  return { noteId: noteId, rowNumber: noteRowNum, isNew: true, nowIso: nowIso, meetingDate: meetingDate, existingRow: null };
}

function archiveLinkedOpenTodosForNote_(noteId, nowIso) {
  const targetNoteId = progressStr_(noteId);
  if (!targetNoteId) return 0;
  const todoTab = getAdvisingTab_(CONFIG.TABS.GPA_TODO_ITEMS);
  const lastCol = typeof todoTab.getLastColumn === 'function' ? todoTab.getLastColumn() : 0;
  const liveHeaders = lastCol >= 1
    ? todoTab.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); })
    : (SHEET_SCHEMAS_.GPA_Todo_Items || []);
  const stIdx = liveHeaders.indexOf('Status');
  const updIdx = liveHeaders.indexOf('Updated_At');
  const todoRows = readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS);
  let archivedCount = 0;
  todoRows.forEach(function (t) {
    if (!t || progressStr_(t.Note_ID) !== targetNoteId) return;
    const st = normalizeTodoStatus_(t.Status);
    if (st === 'Completed' || st === 'Archived') return;
    if (stIdx !== -1 && t._rowNumber) todoTab.getRange(t._rowNumber, stIdx + 1).setValue('Archived');
    if (updIdx !== -1 && t._rowNumber) todoTab.getRange(t._rowNumber, updIdx + 1).setValue(nowIso);
    archivedCount++;
  });
  return archivedCount;
}

function findStudentGpaNoteRow_(noteId, studentEmail) {
  const targetId = progressStr_(noteId);
  const targetEmail = progressStr_(studentEmail).toLowerCase();
  if (!targetId) throw new Error('noteId is required.');
  const rows = readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES);
  const match = rows.find(function (r) {
    if (progressStr_(r.Note_ID) !== targetId) return false;
    if (targetEmail && progressStr_(r.Student_Email).toLowerCase() !== targetEmail) return false;
    return true;
  });
  if (!match) throw new Error('Meeting note not found: ' + targetId);
  return match;
}

function writeGpaNoteMutationFields_(noteTab, rowNumber, liveHeaders, updates) {
  Object.keys(updates || {}).forEach(function (colName) {
    const idx = liveHeaders.indexOf(colName);
    if (idx === -1) return;
    const rng = noteTab.getRange(rowNumber, idx + 1);
    if (colName === 'Meeting_Date' && typeof rng.setNumberFormat === 'function') {
      rng.setNumberFormat('@');
    }
    rng.setValue(updates[colName]);
  });
}

function editGpaMeetingNote(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const settings = getSettings_();
  return withProgressScriptLock_(function () {
    const match = findStudentGpaNoteRow_(p.noteId, p.studentEmail);
    const studentEmail = progressStr_(match.Student_Email || p.studentEmail).toLowerCase();
    const valid = validateGpaNoteMutation_('EDIT', p, match, actor, settings);

    const nowIso = new Date().toISOString();
    const prevVersion = normalizeGpaNoteVersion_(match.Version);
    const nextVersion = prevVersion + 1;
    const prevStatus = normalizeGpaNoteRecordStatus_(match.Record_Status);
    const history = parseGpaRevisionHistory_(match.Revision_History_JSON);
    history.push({
      version: prevVersion,
      action: 'EDIT',
      previousText: progressStr_(match.Note_Text),
      previousDate: formatIsoDateOnly_(match.Meeting_Date),
      previousStatus: prevStatus,
      reason: valid.reason,
      actor: actor,
      timestamp: nowIso
    });

    const noteTab = getAdvisingTab_(CONFIG.TABS.GPA_MEETING_NOTES, settings);
    const liveHeaders = ensureSheetHeaderColumns_(noteTab, GPA_MEETING_NOTES_AF3_COLS_);
    writeGpaNoteMutationFields_(noteTab, match._rowNumber, liveHeaders, {
      Note_Text: valid.noteText,
      Meeting_Date: valid.meetingDate,
      Version: nextVersion,
      Updated_At: nowIso,
      Updated_By: actor,
      Record_Status: prevStatus,
      Revision_History_JSON: JSON.stringify(history)
    });
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('EDIT_GPA_NOTE', 'GPA_Meeting_Notes', match.Note_ID, 'v' + prevVersion, 'v' + nextVersion, {
        studentEmail: studentEmail,
        reason: valid.reason,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES, settings),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings),
      studentEmail
    );
    return {
      ok: true,
      noteId: match.Note_ID,
      version: nextVersion,
      recordStatus: prevStatus,
      notes: logBundle.notes,
      hiddenNotes: logBundle.hiddenNotes,
      deletedNotes: logBundle.deletedNotes
    };
  });
}

function hideGpaMeetingNote(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const settings = getSettings_();
  return withProgressScriptLock_(function () {
    const match = findStudentGpaNoteRow_(p.noteId, p.studentEmail);
    const studentEmail = progressStr_(match.Student_Email || p.studentEmail).toLowerCase();
    const valid = validateGpaNoteMutation_('HIDE', p, match, actor, settings);

    const nowIso = new Date().toISOString();
    const prevVersion = normalizeGpaNoteVersion_(match.Version);
    const nextVersion = prevVersion + 1;
    const prevStatus = normalizeGpaNoteRecordStatus_(match.Record_Status);
    const history = parseGpaRevisionHistory_(match.Revision_History_JSON);
    history.push({
      version: prevVersion,
      action: 'HIDE',
      previousText: progressStr_(match.Note_Text),
      previousDate: formatIsoDateOnly_(match.Meeting_Date),
      previousStatus: prevStatus,
      reason: valid.reason,
      actor: actor,
      timestamp: nowIso
    });

    const noteTab = getAdvisingTab_(CONFIG.TABS.GPA_MEETING_NOTES, settings);
    const liveHeaders = ensureSheetHeaderColumns_(noteTab, GPA_MEETING_NOTES_AF3_COLS_);
    writeGpaNoteMutationFields_(noteTab, match._rowNumber, liveHeaders, {
      Record_Status: 'HIDDEN',
      Version: nextVersion,
      Updated_At: nowIso,
      Updated_By: actor,
      Revision_History_JSON: JSON.stringify(history)
    });

    let archivedTodoCount = 0;
    if (valid.archiveLinkedTodos) {
      archivedTodoCount = archiveLinkedOpenTodosForNote_(match.Note_ID, nowIso);
    }
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('HIDE_GPA_NOTE', 'GPA_Meeting_Notes', match.Note_ID, prevStatus, 'HIDDEN', {
        studentEmail: studentEmail,
        reason: valid.reason,
        archiveLinkedTodos: valid.archiveLinkedTodos,
        archivedTodoCount: archivedTodoCount,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES, settings),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings),
      studentEmail
    );
    return {
      ok: true,
      noteId: match.Note_ID,
      version: nextVersion,
      recordStatus: 'HIDDEN',
      archivedTodoCount: archivedTodoCount,
      notes: logBundle.notes,
      hiddenNotes: logBundle.hiddenNotes,
      deletedNotes: logBundle.deletedNotes
    };
  });
}

function unhideGpaMeetingNote(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const settings = getSettings_();
  return withProgressScriptLock_(function () {
    const match = findStudentGpaNoteRow_(p.noteId, p.studentEmail);
    const studentEmail = progressStr_(match.Student_Email || p.studentEmail).toLowerCase();
    const valid = validateGpaNoteMutation_('UNHIDE', p, match, actor, settings);

    const nowIso = new Date().toISOString();
    const prevVersion = normalizeGpaNoteVersion_(match.Version);
    const nextVersion = prevVersion + 1;
    const prevStatus = normalizeGpaNoteRecordStatus_(match.Record_Status);
    const history = parseGpaRevisionHistory_(match.Revision_History_JSON);
    history.push({
      version: prevVersion,
      action: 'UNHIDE',
      previousText: progressStr_(match.Note_Text),
      previousDate: formatIsoDateOnly_(match.Meeting_Date),
      previousStatus: prevStatus,
      reason: valid.reason,
      actor: actor,
      timestamp: nowIso
    });

    const noteTab = getAdvisingTab_(CONFIG.TABS.GPA_MEETING_NOTES, settings);
    const liveHeaders = ensureSheetHeaderColumns_(noteTab, GPA_MEETING_NOTES_AF3_COLS_);
    writeGpaNoteMutationFields_(noteTab, match._rowNumber, liveHeaders, {
      Record_Status: 'ACTIVE',
      Version: nextVersion,
      Updated_At: nowIso,
      Updated_By: actor,
      Revision_History_JSON: JSON.stringify(history)
    });
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('UNHIDE_GPA_NOTE', 'GPA_Meeting_Notes', match.Note_ID, prevStatus, 'ACTIVE', {
        studentEmail: studentEmail,
        reason: valid.reason,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES, settings),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings),
      studentEmail
    );
    return {
      ok: true,
      noteId: match.Note_ID,
      version: nextVersion,
      recordStatus: 'ACTIVE',
      notes: logBundle.notes,
      hiddenNotes: logBundle.hiddenNotes,
      deletedNotes: logBundle.deletedNotes
    };
  });
}

function softDeleteGpaMeetingNote(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const settings = getSettings_();
  return withProgressScriptLock_(function () {
    const match = findStudentGpaNoteRow_(p.noteId, p.studentEmail);
    const studentEmail = progressStr_(match.Student_Email || p.studentEmail).toLowerCase();
    const valid = validateGpaNoteMutation_('DELETE', p, match, actor, settings);

    const nowIso = new Date().toISOString();
    const prevVersion = normalizeGpaNoteVersion_(match.Version);
    const nextVersion = prevVersion + 1;
    const prevStatus = normalizeGpaNoteRecordStatus_(match.Record_Status);
    const history = parseGpaRevisionHistory_(match.Revision_History_JSON);
    history.push({
      version: prevVersion,
      action: 'DELETE',
      previousText: progressStr_(match.Note_Text),
      previousDate: formatIsoDateOnly_(match.Meeting_Date),
      previousStatus: prevStatus,
      reason: valid.reason,
      actor: actor,
      timestamp: nowIso
    });

    const noteTab = getAdvisingTab_(CONFIG.TABS.GPA_MEETING_NOTES, settings);
    const liveHeaders = ensureSheetHeaderColumns_(noteTab, GPA_MEETING_NOTES_AF3_COLS_);
    writeGpaNoteMutationFields_(noteTab, match._rowNumber, liveHeaders, {
      Record_Status: 'DELETED',
      Version: nextVersion,
      Updated_At: nowIso,
      Updated_By: actor,
      Revision_History_JSON: JSON.stringify(history)
    });

    let archivedTodoCount = 0;
    if (valid.archiveLinkedTodos) {
      archivedTodoCount = archiveLinkedOpenTodosForNote_(match.Note_ID, nowIso);
    }
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('SOFT_DELETE_GPA_NOTE', 'GPA_Meeting_Notes', match.Note_ID, prevStatus, 'DELETED', {
        studentEmail: studentEmail,
        reason: valid.reason,
        archiveLinkedTodos: valid.archiveLinkedTodos,
        archivedTodoCount: archivedTodoCount,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES, settings),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings),
      studentEmail
    );
    return {
      ok: true,
      noteId: match.Note_ID,
      version: nextVersion,
      recordStatus: 'DELETED',
      archivedTodoCount: archivedTodoCount,
      notes: logBundle.notes,
      hiddenNotes: logBundle.hiddenNotes,
      deletedNotes: logBundle.deletedNotes
    };
  });
}

function restoreDeletedGpaMeetingNote(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const settings = getSettings_();
  return withProgressScriptLock_(function () {
    const match = findStudentGpaNoteRow_(p.noteId, p.studentEmail);
    const studentEmail = progressStr_(match.Student_Email || p.studentEmail).toLowerCase();
    const valid = validateGpaNoteMutation_('RESTORE_DELETED', p, match, actor, settings);

    const nowIso = new Date().toISOString();
    const prevVersion = normalizeGpaNoteVersion_(match.Version);
    const nextVersion = prevVersion + 1;
    const history = parseGpaRevisionHistory_(match.Revision_History_JSON);
    history.push({
      version: prevVersion,
      action: 'RESTORE_DELETED',
      previousText: progressStr_(match.Note_Text),
      previousDate: formatIsoDateOnly_(match.Meeting_Date),
      previousStatus: 'DELETED',
      reason: valid.reason,
      actor: actor,
      timestamp: nowIso
    });

    const noteTab = getAdvisingTab_(CONFIG.TABS.GPA_MEETING_NOTES, settings);
    const liveHeaders = ensureSheetHeaderColumns_(noteTab, GPA_MEETING_NOTES_AF3_COLS_);
    writeGpaNoteMutationFields_(noteTab, match._rowNumber, liveHeaders, {
      Record_Status: 'ACTIVE',
      Version: nextVersion,
      Updated_At: nowIso,
      Updated_By: actor,
      Revision_History_JSON: JSON.stringify(history)
    });
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('RESTORE_DELETED_GPA_NOTE', 'GPA_Meeting_Notes', match.Note_ID, 'DELETED', 'ACTIVE', {
        studentEmail: studentEmail,
        reason: valid.reason,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES, settings),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings),
      studentEmail
    );
    return {
      ok: true,
      noteId: match.Note_ID,
      version: nextVersion,
      recordStatus: 'ACTIVE',
      notes: logBundle.notes,
      hiddenNotes: logBundle.hiddenNotes,
      deletedNotes: logBundle.deletedNotes
    };
  });
}

function autoSaveGpaMeetingNoteDraft(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const studentEmail = progressStr_(p.studentEmail).toLowerCase();
  const studentName = progressStr_(p.studentName) || studentEmail;
  const noteText = progressStr_(p.noteText);
  if (!studentEmail) throw new Error('studentEmail is required.');
  if (!noteText) throw new Error('Please enter a meeting note before saving.');

  return withProgressScriptLock_(function () {
    const up = upsertGpaMeetingNoteDraft_({
      noteId: p.noteId,
      studentEmail: studentEmail,
      studentName: studentName,
      meetingDate: p.meetingDate,
      noteText: noteText,
      actor: actor
    });
    try { SpreadsheetApp.flush(); } catch (e) {}

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS),
      studentEmail
    );
    return { ok: true, noteId: up.noteId, savedAt: up.nowIso, isNew: up.isNew, notes: logBundle.notes, hiddenNotes: logBundle.hiddenNotes };
  });
}

function saveGpaMeetingNote(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const studentEmail = progressStr_(p.studentEmail).toLowerCase();
  const studentName = progressStr_(p.studentName) || studentEmail;
  const noteText = progressStr_(p.noteText);
  if (!studentEmail) throw new Error('studentEmail is required.');
  if (!noteText) throw new Error('Please enter a meeting note before saving.');

  const rawTodos = Array.isArray(p.todoItems) ? p.todoItems : [];
  const nonEmptyTodos = rawTodos.map(function (item) {
    if (typeof item === 'string') return { taskText: item.trim(), dueDate: '' };
    return {
      taskText: progressStr_(item && (item.taskText || item.text)),
      dueDate: formatIsoDateOnly_(item && item.dueDate)
    };
  }).filter(function (item) { return Boolean(item.taskText); });

  const todosToWrite = nonEmptyTodos.length ? nonEmptyTodos : [{ taskText: 'NA', dueDate: '' }];

  return withProgressScriptLock_(function () {
    const up = upsertGpaMeetingNoteDraft_({
      noteId: p.noteId,
      studentEmail: studentEmail,
      studentName: studentName,
      meetingDate: p.meetingDate,
      noteText: noteText,
      actor: actor
    });
    const noteId = up.noteId;
    const nowIso = up.nowIso;
    const meetingDate = up.meetingDate;
    const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');

    const todoTab = getAdvisingTab_(CONFIG.TABS.GPA_TODO_ITEMS);
    const createdTodoIds = [];
    todosToWrite.forEach(function (item, idx) {
      const todoId = 'TODO-' + meetingDate.replace(/-/g, '') + '-' + netId + '-' + (idx + 1) + '-' + Math.floor(100 + Math.random() * 900);
      const todoRowNum = appendAdvisingTabObject_(CONFIG.TABS.GPA_TODO_ITEMS, {
        Todo_ID: todoId,
        Note_ID: noteId,
        Student_Email: studentEmail,
        Student_Name: studentName,
        Task_Text: item.taskText,
        Due_Date: item.dueDate,
        Status: 'Not started',
        Created_By: actor,
        Created_At: nowIso,
        Completed_At: '',
        Updated_At: nowIso
      });
      setPlainTextDateCells_(todoTab, todoRowNum, SHEET_SCHEMAS_.GPA_Todo_Items, ['Due_Date']);
      createdTodoIds.push(todoId);
    });

    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('SAVE_GPA_MEETING_NOTE', 'GPA_Meeting_Notes', noteId, '', createdTodoIds.length + ' todo(s)', {
        studentEmail: studentEmail,
        meetingDate: meetingDate,
        updatedExistingDraft: !up.isNew,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS),
      studentEmail
    );
    return { ok: true, noteId: noteId, todoIds: createdTodoIds, notes: logBundle.notes, hiddenNotes: logBundle.hiddenNotes };
  });
}

function quickAddGpaMeetingNote(payload) {
  return saveGpaMeetingNote(payload);
}

function markGpaNoteNoTodosNa(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const studentEmail = progressStr_(p.studentEmail).toLowerCase();
  const studentName = progressStr_(p.studentName) || studentEmail;
  if (!studentEmail) throw new Error('studentEmail is required.');

  const reqNoteId = progressStr_(p.noteId);
  const noteText = progressStr_(p.noteText);
  if (!reqNoteId && !noteText) {
    throw new Error('Please enter a meeting note first.');
  }

  return withProgressScriptLock_(function () {
    const up = upsertGpaMeetingNoteDraft_({
      noteId: reqNoteId,
      studentEmail: studentEmail,
      studentName: studentName,
      meetingDate: p.meetingDate,
      noteText: noteText,
      actor: actor
    });
    const noteId = up.noteId;
    const nowIso = up.nowIso;
    const meetingDate = up.meetingDate;

    const existingTodos = readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS).filter(function (t) {
      return progressStr_(t.Note_ID) === noteId;
    });
    const hasNaAlready = existingTodos.some(function (t) {
      return isIgnoredNaTodoText_(t.Task_Text);
    });

    if (!hasNaAlready) {
      const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
      const todoId = 'TODO-' + meetingDate.replace(/-/g, '') + '-' + netId + '-NA-' + Math.floor(100 + Math.random() * 900);
      const todoTab = getAdvisingTab_(CONFIG.TABS.GPA_TODO_ITEMS);
      const todoRowNum = appendAdvisingTabObject_(CONFIG.TABS.GPA_TODO_ITEMS, {
        Todo_ID: todoId,
        Note_ID: noteId,
        Student_Email: studentEmail,
        Student_Name: studentName,
        Task_Text: 'NA',
        Due_Date: '',
        Status: 'Not started',
        Created_By: actor,
        Created_At: nowIso,
        Completed_At: '',
        Updated_At: nowIso
      });
      setPlainTextDateCells_(todoTab, todoRowNum, SHEET_SCHEMAS_.GPA_Todo_Items, ['Due_Date']);
    }

    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('MARK_GPA_NOTE_NA', 'GPA_Meeting_Notes', noteId, '', 'NA', {
        studentEmail: studentEmail,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS),
      studentEmail
    );
    return { ok: true, noteId: noteId, notes: logBundle.notes, hiddenNotes: logBundle.hiddenNotes };
  });
}

function uploadGpaNoteAttachment(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const studentEmail = progressStr_(p.studentEmail).toLowerCase();
  const studentName = progressStr_(p.studentName) || studentEmail;
  if (!studentEmail) throw new Error('studentEmail is required.');

  return withProgressScriptLock_(function () {
    const reqNoteId = progressStr_(p.noteId);
    const existingNotes = readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES);
    const existingNote = reqNoteId
      ? existingNotes.find(function (r) {
          return progressStr_(r.Note_ID) === reqNoteId &&
            progressStr_(r.Student_Email).toLowerCase() === studentEmail;
        })
      : null;
    const effectiveNoteText = progressStr_(p.noteText) || (existingNote ? progressStr_(existingNote.Note_Text) : '');
    const valid = validateGpaNoteAttachment_(effectiveNoteText, p.fileName, p.base64Data, p.mimeType);

    const up = upsertGpaMeetingNoteDraft_({
      noteId: existingNote ? existingNote.Note_ID : '',
      studentEmail: studentEmail,
      studentName: studentName,
      meetingDate: p.meetingDate || (existingNote && existingNote.Meeting_Date),
      noteText: effectiveNoteText,
      actor: actor
    });

    const bytes = Utilities.base64Decode(valid.base64Clean);
    if (bytes.length > 10 * 1024 * 1024) {
      throw new Error('Uploaded document exceeds the 10 MB size limit.');
    }
    const safeMime = progressStr_(p.mimeType) || 'application/octet-stream';
    const safeFileName = valid.fileName.replace(/[\\/:*?"<>|]+/g, '_');
    const blob = Utilities.newBlob(bytes, safeMime, safeFileName);

    // Wave AW Part 2 (SEC-10): Confidential GPA advising attachments must be stored ONLY in a
    // dedicated ADVISING_ARCHIVE_FOLDER_ID (fail closed; never fall back to shared ARCHIVE_FOLDER_ID or root Drive).
    const settings = getSettings_();
    const folderId = progressStr_(settings.ADVISING_ARCHIVE_FOLDER_ID || (typeof CONFIG !== 'undefined' && CONFIG.ADVISING_ARCHIVE_FOLDER_ID));
    if (!folderId) {
      throw new Error('Confidential advising attachments require Settings.ADVISING_ARCHIVE_FOLDER_ID to be configured to a dedicated, restricted Drive folder.');
    }
    if (typeof DriveApp === 'undefined' || typeof DriveApp.getFolderById !== 'function') {
      throw new Error('Google Drive service is unavailable; attachment could not be stored securely.');
    }
    let createdFile = null;
    try {
      const rootFolder = DriveApp.getFolderById(folderId);
      const subIter = rootFolder.getFoldersByName('GPA_Note_Attachments');
      const targetFolder = subIter.hasNext() ? subIter.next() : rootFolder.createFolder('GPA_Note_Attachments');
      createdFile = targetFolder.createFile(blob);
      if (createdFile && typeof createdFile.setSharing === 'function' && DriveApp.Access && DriveApp.Permission) {
        try { createdFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (_) {}
      }
    } catch (folderErr) {
      throw new Error('Could not store confidential advising attachment in ADVISING_ARCHIVE_FOLDER_ID: ' + (folderErr && folderErr.message ? folderErr.message : String(folderErr)));
    }

    const fileId = String(createdFile.getId());
    const rawUrl = typeof createdFile.getUrl === 'function' ? String(createdFile.getUrl() || '') : '';
    const finalUrl = rawUrl || ('https://drive.google.com/file/d/' + fileId + '/view');
    const nowIso = new Date().toISOString();
    const attachment = {
      fileId: fileId,
      fileName: valid.fileName,
      url: finalUrl,
      uploadedAt: nowIso,
      uploadedBy: actor
    };

    const noteTab = getAdvisingTab_(CONFIG.TABS.GPA_MEETING_NOTES);
    const liveHeaders = ensureSheetHeaderColumns_(noteTab, [
      'Attachment_File_ID', 'Attachment_File_Name', 'Attachment_URL', 'Attachments_JSON'
    ]);
    const refreshedNote = readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES).find(function (r) {
      return progressStr_(r.Note_ID) === up.noteId;
    }) || up.existingRow || {};
    const targetRowNum = refreshedNote._rowNumber || up.rowNumber;
    const nextAttachments = parseNoteAttachments_(refreshedNote).concat([attachment]);

    const idIdx = liveHeaders.indexOf('Attachment_File_ID');
    const nameIdx = liveHeaders.indexOf('Attachment_File_Name');
    const urlIdx = liveHeaders.indexOf('Attachment_URL');
    const jsonIdx = liveHeaders.indexOf('Attachments_JSON');
    const updIdx = liveHeaders.indexOf('Updated_At');
    if (idIdx !== -1) noteTab.getRange(targetRowNum, idIdx + 1).setValue(fileId);
    if (nameIdx !== -1) noteTab.getRange(targetRowNum, nameIdx + 1).setValue(valid.fileName);
    if (urlIdx !== -1) noteTab.getRange(targetRowNum, urlIdx + 1).setValue(finalUrl);
    if (jsonIdx !== -1) noteTab.getRange(targetRowNum, jsonIdx + 1).setValue(JSON.stringify(nextAttachments));
    if (updIdx !== -1) noteTab.getRange(targetRowNum, updIdx + 1).setValue(nowIso);
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('UPLOAD_GPA_NOTE_ATTACHMENT', 'GPA_Meeting_Notes', up.noteId, '', valid.fileName, {
        studentEmail: studentEmail,
        fileId: fileId,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS),
      studentEmail
    );
    return { ok: true, noteId: up.noteId, attachment: attachment, notes: logBundle.notes, hiddenNotes: logBundle.hiddenNotes };
  });
}

function addGpaTodoForNote(payload) {
  const actor = assertGpaOrGpc_();
  const p = payload || {};
  const noteId = progressStr_(p.noteId);
  const studentEmail = progressStr_(p.studentEmail).toLowerCase();
  const studentName = progressStr_(p.studentName) || studentEmail;
  const taskText = progressStr_(p.taskText || p.text);
  const dueDate = formatIsoDateOnly_(p.dueDate);
  if (!noteId) throw new Error('noteId is required.');
  if (!studentEmail) throw new Error('studentEmail is required.');
  if (!taskText) throw new Error('Please enter a To-Do item.');

  return withProgressScriptLock_(function () {
    const nowIso = new Date().toISOString();
    const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
    const todoId = 'TODO-' + nowIso.slice(0, 10).replace(/-/g, '') + '-' + netId + '-' + Math.floor(100 + Math.random() * 900);

    const todoTab = getAdvisingTab_(CONFIG.TABS.GPA_TODO_ITEMS);
    const todoRowNum = appendAdvisingTabObject_(CONFIG.TABS.GPA_TODO_ITEMS, {
      Todo_ID: todoId,
      Note_ID: noteId,
      Student_Email: studentEmail,
      Student_Name: studentName,
      Task_Text: taskText,
      Due_Date: dueDate,
      Status: 'Not started',
      Created_By: actor,
      Created_At: nowIso,
      Completed_At: '',
      Updated_At: nowIso
    });
    setPlainTextDateCells_(todoTab, todoRowNum, SHEET_SCHEMAS_.GPA_Todo_Items, ['Due_Date']);
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('ADD_GPA_TODO', 'GPA_Todo_Items', todoId, '', noteId, {
        studentEmail: studentEmail,
        actor: actor
      });
    }

    const logBundle = getStudentGpaMeetingLog_(
      readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES),
      readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS),
      studentEmail
    );
    return { ok: true, todoId: todoId, noteId: noteId, notes: logBundle.notes, hiddenNotes: logBundle.hiddenNotes };
  });
}

function addTodoToExistingGpaNote(payload) {
  return addGpaTodoForNote(payload);
}

function loadMyGradLinksForProgress_(preloaded) {
  const pre = (preloaded && typeof preloaded === 'object') ? preloaded : null;
  let prefillRows = (pre && Array.isArray(pre.prefillRows)) ? pre.prefillRows : null;
  let incomingRows = (pre && Array.isArray(pre.incomingRows)) ? pre.incomingRows : null;
  let gradStudentsRows = (pre && Array.isArray(pre.gradStudents)) ? pre.gradStudents : null;
  if (!prefillRows) {
    prefillRows = [];
    try { prefillRows = readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL); } catch (e) {}
  }
  if (!incomingRows) {
    incomingRows = [];
    try { incomingRows = readTabObjects_(CONFIG.TABS.INCOMING_STUDENTS); } catch (e) {}
  }
  if (!gradStudentsRows) {
    gradStudentsRows = [];
    try {
      const settings = (pre && pre.settings) || getSettings_();
      if (settings.GRAD_REVIEW_SPREADSHEET_ID) {
        const stuTab = settings.GRAD_REVIEW_STUDENTS_SHEET || 'Students';
        gradStudentsRows = readAdvisingTabObjects_(stuTab, settings);
      }
    } catch (e) {}
  }

  if (typeof buildMyGradLinksMap_ === 'function') {
    return buildMyGradLinksMap_(prefillRows, incomingRows, gradStudentsRows);
  }
  const base = 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=';
  const map = {};
  function reg(emRaw, idRaw) {
    const em = String(emRaw || '').trim().toLowerCase();
    const id = String(idRaw || '').trim();
    if (!em || !id || map[em]) return;
    map[em] = { mygradId: id, detailUrl: base + encodeURIComponent(id), studentUrl: base + encodeURIComponent(id) };
  }
  prefillRows.forEach(function (r) { if (r) reg(r.Student_Email, r.MyGrad_ID); });
  incomingRows.forEach(function (r) { if (r) reg(r.Email_Or_Pending_ID || r.Student_Email, r.MyGrad_ID); });
  gradStudentsRows.forEach(function (r) { if (r) reg(r.Email || r.Student_Email, r.MyGrad_ID || r.StudentID || r.SystemKey); });
  return map;
}

function loadActiveStudentsForQuickAdd_(settings, preloaded) {
  const pre = (preloaded && typeof preloaded === 'object') ? preloaded : null;
  const seen = {};
  const list = [];
  function addStu(emailRaw, nameRaw, programRaw, statusRaw) {
    const em = progressStr_(emailRaw).toLowerCase();
    if (!em || em.indexOf('@') === -1 || seen[em]) return;
    const st = progressStr_(statusRaw).toUpperCase() || 'ACTIVE';
    seen[em] = true;
    list.push({ email: em, name: progressStr_(nameRaw) || em, program: progressStr_(programRaw), status: st });
  }
  try {
    let gradRows = (pre && Array.isArray(pre.gradStudents)) ? pre.gradStudents : null;
    if (!gradRows) {
      const stuTab = (settings && settings.GRAD_REVIEW_STUDENTS_SHEET) || 'Students';
      gradRows = readAdvisingTabObjects_(stuTab, settings);
    }
    gradRows.forEach(function (r) {
      if (r) addStu(r.Email, r.Name, r.Program, r.Status);
    });
  } catch (e) {}
  try {
    const prefillRows = (pre && Array.isArray(pre.prefillRows)) ? pre.prefillRows : readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL);
    prefillRows.forEach(function (r) {
      if (r) addStu(r.Student_Email, r.Student_Name, r.Program, r.Status);
    });
  } catch (e) {}
  list.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return list;
}

function getGpaTodosPageData() {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    const actor = assertGpaOrGpc_();
    const settings = getSettings_();
    const appUrl = getAppUrl_();
    let todoRows = [];
    let noteRows = [];
    let gradStudents = [];
    let prefillRows = [];
    try { todoRows = readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings); } catch (e) {}
    try { noteRows = readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES, settings); } catch (e) {}
    try { gradStudents = readAdvisingTabObjects_((settings && settings.GRAD_REVIEW_STUDENTS_SHEET) || 'Students', settings); } catch (e) {}
    try { prefillRows = readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL); } catch (e) {}
    const preloaded = { settings: settings, gradStudents: gradStudents, prefillRows: prefillRows };
    const mygradLinks = loadMyGradLinksForProgress_(preloaded);
    const studentsList = loadActiveStudentsForQuickAdd_(settings, preloaded);
    const studentStatusByEmail = {};
    studentsList.forEach(function (s) {
      if (s && s.email) studentStatusByEmail[s.email] = s.status || '';
    });
    const list = buildGpaTodosList_(todoRows, noteRows, mygradLinks, appUrl, studentStatusByEmail);
    const advisingId = String(settings.GRAD_REVIEW_SPREADSHEET_ID || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || ADVISING_GRAD_REVIEW_SS_ID_DEFAULT_).trim();
    const sheetUrl = advisingId ? ('https://docs.google.com/spreadsheets/d/' + advisingId + '/edit') : '';

    return {
      viewerEmail: actor,
      appUrl: appUrl,
      todos: list.todos,
      counts: list.counts,
      naIgnoredCount: list.naIgnoredCount,
      totalNotesCount: list.totalNotesCount,
      recentNotes: list.recentNotes,
      hiddenNotes: list.hiddenNotes || [],
      studentsList: studentsList,
      sheetUrl: sheetUrl,
      mygradListUrl: String(settings.MYGRAD_STUDENT_LIST_URL || CONFIG.MYGRAD_STUDENT_LIST_URL || '')
    };
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

function updateGpaTodoStatus(todoId, newStatus) {
  const actor = assertGpaOrGpc_();
  const targetId = progressStr_(todoId);
  if (!targetId) throw new Error('todoId is required.');
  const statusStr = progressStr_(newStatus);
  if (GPA_TODO_STATUSES_.indexOf(statusStr) === -1) {
    throw new Error('Invalid status: ' + statusStr + '. Must be one of: ' + GPA_TODO_STATUSES_.join(', '));
  }

  return withProgressScriptLock_(function () {
    const tab = getAdvisingTab_(CONFIG.TABS.GPA_TODO_ITEMS);
    const rows = readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS);
    const match = rows.find(function (r) { return progressStr_(r.Todo_ID) === targetId; });
    if (!match) throw new Error('To-Do item not found: ' + targetId);

    const lastCol = tab.getLastColumn();
    const liveHeaders = lastCol >= 1
      ? tab.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); })
      : SHEET_SCHEMAS_.GPA_Todo_Items;
    const nowIso = new Date().toISOString();
    const completedAt = statusStr === 'Completed' ? nowIso : '';

    const stIdx = liveHeaders.indexOf('Status');
    const compIdx = liveHeaders.indexOf('Completed_At');
    const updIdx = liveHeaders.indexOf('Updated_At');
    if (stIdx !== -1) tab.getRange(match._rowNumber, stIdx + 1).setValue(statusStr);
    if (compIdx !== -1) tab.getRange(match._rowNumber, compIdx + 1).setValue(completedAt);
    if (updIdx !== -1) tab.getRange(match._rowNumber, updIdx + 1).setValue(nowIso);
    try { SpreadsheetApp.flush(); } catch (e) {}

    if (typeof logAudit_ === 'function') {
      logAudit_('UPDATE_GPA_TODO_STATUS', 'GPA_Todo_Items', targetId, progressStr_(match.Status), statusStr, {
        studentEmail: progressStr_(match.Student_Email),
        actor: actor
      });
    }

    return { ok: true, todoId: targetId, status: statusStr, completedAt: completedAt };
  });
}

/**
 * Pure helper (Wave AD5): parse Settings.ADVISOR_COMMITTEE_AUDIT_LOG_JSON into
 * a chronologically sorted array of departmental audit log entries (oldest first).
 */
function parseAdvisorAuditLogEntries_(rawVal) {
  if (!rawVal) return [];
  let parsed = rawVal;
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    if (!trimmed) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      return [];
    }
  }
  let list = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.entries)) list = parsed.entries;
    else if (Array.isArray(parsed.logs)) list = parsed.logs;
    else if (parsed.auditId || parsed.sentAt || parsed.flaggedStudents) list = [parsed];
  }
  return list
    .filter(function (item) { return item && typeof item === 'object'; })
    .slice()
    .sort(function (a, b) {
      const ka = progressStr_(a.sentAt || a.recordedAt);
      const kb = progressStr_(b.sentAt || b.recordedAt);
      return ka.localeCompare(kb);
    });
}

/**
 * Pure helper (Wave AD5): compute a student's Advisor & Committee Audit status,
 * live MyGrad compliance gaps (enforcing Post-MA = UW MA/MS OR Year 3+ PhD and
 * rejecting disbanded/inactive doctoral committees), resolution status since
 * the latest departmental audit, and ready-to-apply Policy 3.7 Academic
 * Notification prefill payload.
 */
function buildStudentAdvisorAuditContext_(studentEmail, auditEntries, liveInfo) {
  const target = progressStr_(studentEmail).toLowerCase();
  const entries = parseAdvisorAuditLogEntries_(auditEntries);
  const info = (liveInfo && typeof liveInfo === 'object') ? liveInfo : {};

  const disbandedRe = /disband|dissolv|inactive|terminat|expired/i;
  const rawHasDoc = progressStr_(info.hasDocComm);
  const rawDocStatus = progressStr_(info.docCommStatus || info.activeDocCommStatus);
  const hasDisbandedCommittee = disbandedRe.test(rawHasDoc) || disbandedRe.test(rawDocStatus);
  const hasActiveDocComm = /^(y|yes|true|1)$/i.test(rawHasDoc) && !hasDisbandedCommittee;

  const rawHasAdv = progressStr_(info.hasAdvisor);
  const advChair = progressStr_(info.advisorChair || info.mygradAdvisorChair);
  const advEmails = progressStr_(info.advisorEmails);
  const advNames = Array.isArray(info.advisorNames)
    ? info.advisorNames.map(function (x) { return progressStr_(x); }).filter(Boolean).join(', ')
    : progressStr_(info.advisorNames);
  const chairName = progressStr_(info.chairName);
  const chairEmail = progressStr_(info.chairEmail);
  const advPlaceholderRe = /^(none|tbd|n\/?a|unassigned|null|-|—|not recorded)$/i;
  const advExplicitYes = /^(y|yes|true|1)$/i.test(rawHasAdv);
  const isRealAdv = function (v) { return Boolean(v && !advPlaceholderRe.test(v)); };
  const hasValidAdvText = isRealAdv(advChair) || isRealAdv(advEmails) || isRealAdv(advNames) || isRealAdv(chairName) || isRealAdv(chairEmail);
  const missingAdvisor = Boolean(!hasValidAdvText && !advExplicitYes);

  const progStr = progressStr_(info.program || info.degLevel);
  const degStr = progressStr_(info.degLevel || info.program);
  const isPhd = /ph\.?d|doctor/i.test(progStr) || /ph\.?d|doctor/i.test(degStr);
  const isMaOnly = !isPhd && (/^m\.?a\.?\b|\bm\.?s\.?\b|\bmaster|\bmagh\b/i.test(progStr) || /^m\.?a\.?\b|\bm\.?s\.?\b|\bmaster|\bmagh\b/i.test(degStr));
  const years = (info.yearsInProgram !== null && info.yearsInProgram !== undefined && info.yearsInProgram !== '' && !isNaN(Number(info.yearsInProgram)))
    ? Number(info.yearsInProgram)
    : null;
  const postMaInfo = resolvePostMaDoctoralStatusProgress_(progStr, degStr, progressStr_(info.uwDegrees), progressStr_(info.entryQuarter), years, info.refDate);
  const isPostMa = Boolean(!isMaOnly && postMaInfo.isPostMa);
  const missingActiveCommittee = Boolean(isPostMa && !hasActiveDocComm);

  const liveGaps = [];
  if (missingAdvisor) {
    liveGaps.push('Faculty Advisor / Chair not registered on MyGrad');
  }
  if (missingActiveCommittee) {
    liveGaps.push(
      hasDisbandedCommittee
        ? 'Active Doctoral Supervisory Committee not registered on MyGrad (disbanded/inactive committee on file)'
        : 'Active Doctoral Supervisory Committee not registered on MyGrad (Post-MA PhD)'
    );
  }
  const currentlyFlagged = liveGaps.length > 0;

  let wasFlaggedInAudit = false;
  let auditQuarter = '';
  let auditSentAt = '';
  let resolutionDeadline = '';
  let auditGaps = [];

  for (let i = entries.length - 1; i >= 0; i--) {
    const ent = entries[i];
    const flaggedList = Array.isArray(ent.flaggedStudents) ? ent.flaggedStudents : [];
    const hit = flaggedList.find(function (fs) {
      if (!fs) return false;
      const em = typeof fs === 'string'
        ? fs.trim().toLowerCase()
        : progressStr_(fs.email || fs.studentEmail || fs.Student_Email).toLowerCase();
      return Boolean(target && em === target);
    });
    if (hit) {
      wasFlaggedInAudit = true;
      auditQuarter = progressStr_(ent.quarter || ent.Quarter);
      auditSentAt = progressStr_(ent.sentAt || ent.recordedAt);
      resolutionDeadline = formatIsoDateOnly_(ent.resolutionDeadline);
      if (typeof hit === 'object') {
        if (Array.isArray(hit.gaps) && hit.gaps.length) {
          auditGaps = hit.gaps.map(function (g) { return progressStr_(g); }).filter(Boolean);
        } else if (progressStr_(hit.gapSummary)) {
          auditGaps = [progressStr_(hit.gapSummary)];
        }
      }
      if (!auditGaps.length && liveGaps.length) {
        auditGaps = liveGaps.slice();
      }
      break;
    }
  }

  const resolvedInMyGrad = Boolean(wasFlaggedInAudit && !currentlyFlagged);
  const prefillQuarter = auditQuarter || progressStr_(info.currentQuarterLabel);
  const prefillDeadline = resolutionDeadline || formatIsoDateOnly_(info.suggestedDeadline);
  const effectiveGaps = liveGaps.length ? liveGaps : auditGaps;
  const gapSummaryText = effectiveGaps.length
    ? effectiveGaps.join('; ')
    : 'Faculty Advisor/Chair or Active Doctoral Supervisory Committee not registered on MyGrad';

  const sentDateShort = formatIsoDateOnly_(auditSentAt);
  const decisionRationale = wasFlaggedInAudit
    ? ('Flagged in ' + (auditQuarter || 'departmental') + ' Advisor & Committee Audit' +
        (sentDateShort ? (' (departmental notice sent ' + sentDateShort + ')') : '') +
        ': ' + gapSummaryText + '.' +
        (hasDisbandedCommittee ? ' A disbanded or inactive doctoral committee on MyGrad does not satisfy active supervisory committee requirements.' : ''))
    : ('MyGrad advisor and supervisory committee review indicates: ' + gapSummaryText + '.' +
        (hasDisbandedCommittee ? ' A disbanded or inactive doctoral committee on MyGrad does not satisfy active supervisory committee requirements.' : ''));

  const deadlineClause = prefillDeadline ? (' by ' + prefillDeadline) : '';
  let conditionsForResolution = '';
  if (missingAdvisor && missingActiveCommittee) {
    conditionsForResolution = 'Confirm your Faculty Advisor/Chair and active Doctoral Supervisory Committee members, and contact the Graduate Program Advisor (agp-advisor@uw.edu) to have both registered on MyGrad' + deadlineClause + '.';
  } else if (missingAdvisor) {
    conditionsForResolution = 'Confirm your Faculty Advisor/Chair and contact the Graduate Program Advisor (agp-advisor@uw.edu) to have your advisor registered on MyGrad' + deadlineClause + '.';
  } else {
    conditionsForResolution = 'Confirm your active Doctoral Supervisory Committee members (replacing any disbanded committee) and contact the Graduate Program Advisor (agp-advisor@uw.edu) to have your active committee registered on MyGrad' + deadlineClause + '.';
  }

  return {
    wasFlaggedInAudit: wasFlaggedInAudit,
    currentlyFlagged: currentlyFlagged,
    resolvedInMyGrad: resolvedInMyGrad,
    auditQuarter: auditQuarter,
    auditSentAt: auditSentAt,
    resolutionDeadline: resolutionDeadline,
    auditGaps: auditGaps,
    liveGaps: liveGaps,
    hasDisbandedCommittee: hasDisbandedCommittee,
    prefillPayload: {
      stage: 'NOTIFICATION',
      quarter: prefillQuarter,
      resolutionDeadline: prefillDeadline,
      decisionRationale: decisionRationale,
      conditionsForResolution: conditionsForResolution
    }
  };
}

/**
 * Pure helper (Wave AG5): classify Post-MA doctoral status aligned with
 * LaunchService.classifyPostMaDoctoralStatus_ and EvaluationBridge.
 */
function resolvePostMaDoctoralStatusProgress_(program, degLevel, uwDegrees, entryQuarter, yearsInProgram, refDate) {
  const progStr = progressStr_(program || degLevel);
  const degStr = progressStr_(degLevel || program);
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

  if (typeof classifyPostMaDoctoralStatus_ === 'function' && progressStr_(entryQuarter)) {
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
  const eqStr = progressStr_(entryQuarter);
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
 * Pure helper: build a fast, searchable graduate student directory for the GSA/GPC
 * entry point at `?view=student-profile` (no email param) and the profile header quick-switcher.
 * Strictly reads non-confidential tables only (never touches Confidential).
 */
function buildUnifiedStudentDirectory_(gradStudents, instructors, todoRows, mygradLinksByEmail, appUrl, gpaTodosUrl, noteRows, prefillRows, fundingLedgerRows, activeCycleId) {
  const baseUrl = String(appUrl || '').replace(/\/+$/, '');
  const mgMap = mygradLinksByEmail || {};

  const instByEmail = {};
  (instructors || []).forEach(function (inst) {
    if (!inst || typeof inst !== 'object') return;
    const em = progressStr_(inst.Email).toLowerCase();
    if (!em) return;
    const label = progressStr_(inst.Display_Name || inst.Name || inst.TS_Name);
    if (label && !instByEmail[em]) instByEmail[em] = label;
  });

  function resolveAdvisorDisplay(advEmailsRaw, chairEmailRaw) {
    const combined = [progressStr_(advEmailsRaw), progressStr_(chairEmailRaw)].filter(Boolean).join(',');
    if (!combined) return '';
    const seen = {};
    const names = [];
    combined.split(/[,;\r\n]+/).forEach(function (part) {
      const em = String(part || '').trim().toLowerCase();
      if (!em || seen[em]) return;
      seen[em] = true;
      names.push(instByEmail[em] || em.replace(/@uw\.edu$/i, ''));
    });
    return names.join(', ');
  }

  const openTodoByEmail = {};
  const todoNameByEmail = {};
  let totalOpenTodos = 0;
  (todoRows || []).forEach(function (t) {
    if (!t || typeof t !== 'object') return;
    const em = progressStr_(t.Student_Email).toLowerCase();
    if (!em) return;
    const nm = progressStr_(t.Student_Name);
    if (nm && !todoNameByEmail[em]) todoNameByEmail[em] = nm;
    const taskText = progressStr_(t.Task_Text);
    if (isIgnoredNaTodoText_(taskText)) return;
    const st = normalizeTodoStatus_(t.Status);
    if (st === 'Completed' || st === 'Archived') return;
    openTodoByEmail[em] = (openTodoByEmail[em] || 0) + 1;
    totalOpenTodos++;
  });

  // Hoist MyGrad snapshot lookup so advising quick-filters (Wave BD) can inspect
  // candidacy, active doctoral committee, and UW degrees without extra sheet reads.
  const snapByEmail = {};
  (prefillRows || []).forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    const em = progressStr_(r.Student_Email).toLowerCase();
    if (!em) return;
    const cid = progressStr_(r.Criterion_ID);
    const mode = progressStr_(r.Prefill_Mode).toUpperCase();
    if (cid === '__MYGRAD_SNAPSHOT__' || mode === 'MYGRAD_SNAPSHOT') {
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

  const targetCycle = progressStr_(activeCycleId);
  const fundedActiveByEmail = {};
  function isYesFlag(v) {
    const s = String(v == null ? '' : v).trim().toUpperCase();
    return s === 'YES' || s === 'TRUE' || s === 'Y' || s === '1';
  }
  (fundingLedgerRows || []).forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    const em = progressStr_(r.Student_Email).toLowerCase();
    if (!em) return;
    const cyc = progressStr_(r.Cycle_ID);
    if (targetCycle && cyc && cyc !== targetCycle) return;
    const ver = progressStr_(r.Verification_Status).toUpperCase();
    if (/REJECT|DENI|REVOK|INACTIVE|VOID/.test(ver)) return;
    if (isYesFlag(r.Funded_AU) || isYesFlag(r.Funded_WI) || isYesFlag(r.Funded_SP)) {
      fundedActiveByEmail[em] = true;
    }
  });

  function classifyStatus(statusRaw) {
    const st = progressStr_(statusRaw).toUpperCase();
    if (/INACTIVE|NOT\s+(?:ENROLLED|REGISTERED)|ENROLLED\s+LAST\s+QUARTER|DISCONTINUED|GRADUATED|LEFT|WITHDRAWN|ALUMNI|DROPPED/.test(st)) {
      const cleanLabel = /^(INACTIVE|GRADUATED|LEFT|WITHDRAWN|ALUMNI)$/.test(st) ? st : 'INACTIVE';
      return { group: 'inactive', label: cleanLabel };
    }
    if (/ON[_\s-]*LEAVE|\bLEAVE\b/.test(st)) return { group: 'on_leave', label: st || 'ON_LEAVE' };
    return { group: 'active', label: st || 'ACTIVE' };
  }

  const advPlaceholderRe = /^(none|tbd|n\/?a|unassigned|null|-|—|not recorded)$/i;
  const disbandedRe = /disband|dissolv|inactive|terminat|expired/i;

  const seenEmail = {};
  const students = [];
  const counts = {
    total: 0,
    active: 0,
    onLeave: 0,
    inactive: 0,
    withOpenTodos: 0,
    openTodos: totalOpenTodos,
    missingAdvisorOrComm: 0,
    preCandidacyPhd: 0,
    guaranteedFundingActive: 0
  };

  function pushStudent(rec) {
    const em = progressStr_(rec.email).toLowerCase();
    if (!em || em.indexOf('@') === -1 || seenEmail[em]) return;
    seenEmail[em] = true;
    const cls = classifyStatus(rec.status);
    const openCnt = openTodoByEmail[em] || 0;
    const mg = mgMap[em] || null;
    const snap = snapByEmail[em] || {};
    const mygradStudentUrl = progressStr_(mg && (mg.studentUrl || mg.detailUrl));
    const profileUrl = (baseUrl ? baseUrl : '') + '?view=student-profile&email=' + encodeURIComponent(em);

    const advisorDisplay = progressStr_(rec.advisorDisplay) || progressStr_(snap.advisorChair);
    const progStr = progressStr_(rec.program);
    const degStr = progressStr_(snap.degLevel || rec.program);
    const entryQtr = progressStr_(rec.entryQuarter || snap.entryQuarter);
    const uwDegrees = progressStr_(rec.uwDegrees || snap.uwDegrees);
    const isActiveOrLeave = cls.group !== 'inactive';

    const hasValidAdvisor = Boolean(advisorDisplay && !advPlaceholderRe.test(advisorDisplay));
    const rawHasDoc = progressStr_(rec.hasDocComm !== undefined && rec.hasDocComm !== '' ? rec.hasDocComm : snap.hasDocComm);
    const rawDocStatus = progressStr_(snap.docCommStatus || snap.activeDocCommStatus);
    const hasDisbandedComm = disbandedRe.test(rawHasDoc) || disbandedRe.test(rawDocStatus);
    const hasActiveDocComm = /^(y|yes|true|1|active)$/i.test(rawHasDoc) && !hasDisbandedComm;

    const postMaInfo = resolvePostMaDoctoralStatusProgress_(progStr, degStr, uwDegrees, entryQtr, null);
    const isPhd = Boolean(postMaInfo.isPhd);
    const missingAdvisorOrComm = Boolean(isActiveOrLeave && (!hasValidAdvisor || (postMaInfo.isPostMa && !hasActiveDocComm)));

    const candidacyDate = progressStr_(rec.candidacyDate || snap.candidacyDate);
    const candidacyGranted = Boolean(candidacyDate) || /^(y|yes|true|1|granted|passed)$/i.test(progressStr_(rec.candidacyGranted));
    const preCandidacyPhd = Boolean(isActiveOrLeave && isPhd && !candidacyGranted);
    const guaranteedFundingActive = Boolean(isActiveOrLeave && fundedActiveByEmail[em]);

    counts.total++;
    if (cls.group === 'on_leave') counts.onLeave++;
    else if (cls.group === 'inactive') counts.inactive++;
    else counts.active++;
    if (openCnt > 0) counts.withOpenTodos++;
    if (missingAdvisorOrComm) counts.missingAdvisorOrComm++;
    if (preCandidacyPhd) counts.preCandidacyPhd++;
    if (guaranteedFundingActive) counts.guaranteedFundingActive++;

    students.push({
      email: em,
      netId: em.replace(/@uw\.edu$/i, ''),
      name: progressStr_(rec.name) || todoNameByEmail[em] || em,
      program: progStr,
      subfield: progressStr_(rec.subfield),
      entryQuarter: entryQtr,
      status: cls.label,
      statusGroup: cls.group,
      leaveEnds: progressStr_(rec.leaveEnds),
      advisorDisplay: advisorDisplay,
      openTodoCount: openCnt,
      missingAdvisorOrComm: missingAdvisorOrComm,
      preCandidacyPhd: preCandidacyPhd,
      guaranteedFundingActive: guaranteedFundingActive,
      profileUrl: profileUrl,
      mygradStudentUrl: mygradStudentUrl
    });
  }

  (gradStudents || []).forEach(function (s) {
    if (!s || typeof s !== 'object') return;
    pushStudent({
      email: s.Email || s.Student_Email,
      name: s.Name || s.Student_Name,
      program: s.Program,
      subfield: s.Subfield,
      entryQuarter: s.Entry_Quarter,
      status: s.Status,
      leaveEnds: s.Leave_Ends,
      advisorDisplay: resolveAdvisorDisplay(s.Advisor_Emails, s.Chair_Email),
      hasDocComm: s.Has_Doc_Comm !== undefined && s.Has_Doc_Comm !== '' ? s.Has_Doc_Comm : s.Has_Doctoral_Committee,
      candidacyDate: s.Candidacy_Date,
      candidacyGranted: s.Candidacy_Granted,
      uwDegrees: s.UW_Degrees
    });
  });

  Object.keys(openTodoByEmail).forEach(function (em) {
    if (!seenEmail[em]) {
      pushStudent({
        email: em,
        name: todoNameByEmail[em] || em,
        status: 'ACTIVE'
      });
    }
  });

  (noteRows || []).forEach(function (n) {
    if (!n || typeof n !== 'object') return;
    if (normalizeGpaNoteRecordStatus_(n.Record_Status) === 'DELETED') return;
    const em = progressStr_(n.Student_Email).toLowerCase();
    if (!em || seenEmail[em]) return;
    pushStudent({
      email: em,
      name: progressStr_(n.Student_Name) || em,
      status: 'INACTIVE'
    });
  });

  (prefillRows || []).forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    const em = progressStr_(r.Student_Email).toLowerCase();
    if (!em || seenEmail[em]) return;
    const snap = snapByEmail[em] || {};
    const degRaw = progressStr_(snap.degLevel || r.Program);
    const progNorm = /master/i.test(degRaw) ? 'MA' : (/doc|ph\.?d/i.test(degRaw) ? 'PHD' : degRaw);
    pushStudent({
      email: em,
      name: progressStr_(snap.name || r.Student_Name) || em,
      program: progNorm,
      entryQuarter: progressStr_(snap.entryQuarter),
      leaveEnds: progressStr_(snap.leaveEnds),
      advisorDisplay: progressStr_(snap.advisorChair),
      status: progressStr_(snap.status || snap.enrollmentStatus || r.Status) || 'INACTIVE'
    });
  });

  students.sort(function (a, b) {
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  return {
    students: students,
    counts: counts,
    appUrl: baseUrl,
    gpaTodosUrl: progressStr_(gpaTodosUrl) || (baseUrl ? (baseUrl + '?view=gpa-todos') : '?view=gpa-todos'),
    launchUrl: baseUrl ? (baseUrl + '?view=launch') : '?view=launch'
  };
}

function getUnifiedStudentDirectory() {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    if (typeof uwTimingStart_ === 'function') uwTimingStart_();
    const markStep = typeof uwTimingMark_ === 'function' ? uwTimingMark_ : function () {};
    const actor = assertAdmin_();
    const settings = getSettings_();
    const appUrl = getAppUrl_();
    const activeCycleId = (typeof getActiveCycleId_ === 'function') ? getActiveCycleId_() : String((settings && settings.ACTIVE_CYCLE_ID) || (typeof CONFIG !== 'undefined' && CONFIG.ACTIVE_CYCLE_ID) || '').trim();
    const canSeeGpaAdvising = typeof isGpaOrGpcEmail_ === 'function' ? Boolean(isGpaOrGpcEmail_(actor, settings)) : false;
    const gradId = String((settings && settings.GRAD_REVIEW_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || ADVISING_GRAD_REVIEW_SS_ID_DEFAULT_).trim();
    const studentsTabName = (settings && settings.GRAD_REVIEW_STUDENTS_SHEET) || 'Students';
    let gradPreloadOk = false;
    if (typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(null, [CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL, CONFIG.TABS.INCOMING_STUDENTS, CONFIG.TABS.STUDENT_FUNDING_LEDGER], { label: 'Master batchGet (Directory)' });
      if (gradId) {
        const dirGradTabs = [
          { tab: studentsTabName, range: 'A:T' },
          'Instructors'
        ];
        if (canSeeGpaAdvising) {
          dirGradTabs.push(CONFIG.TABS.GPA_TODO_ITEMS, CONFIG.TABS.GPA_MEETING_NOTES);
        }
        const preRes = uwLoadReadsPreload_(gradId, dirGradTabs, { label: 'Graduate Review (Directory)' });
        gradPreloadOk = Boolean(preRes && preRes.ok);
      }
    }
    markStep('Batch preload');
    let gradStudents = [];
    let instructors = [];
    try {
      if (gradPreloadOk || getAdvisingSpreadsheet_(settings)) {
        gradStudents = readAdvisingTabObjects_(studentsTabName, settings);
        instructors = readAdvisingTabObjects_('Instructors', settings);
      }
    } catch (e) {}

    let todoRows = [];
    let noteRows = [];
    let prefillRows = [];
    let fundingLedgerRows = [];
    // Wave AS + Wave AW Part 2: the to-dos and meeting notes are kept in the Graduate Review
    // spreadsheet and restricted to GPA + GPC only (general ADMIN_EMAILS do not read them).
    let todosReadFailed = false;
    if (canSeeGpaAdvising) {
      try {
        if (!gradPreloadOk) todosReadFailed = !getAdvisingSpreadsheet_(settings);
        if (!todosReadFailed) todoRows = readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings);
      } catch (e) {
        todosReadFailed = true;
      }
      try { noteRows = readAdvisingTabObjects_(CONFIG.TABS.GPA_MEETING_NOTES, settings); } catch (e) {}
    }
    try { prefillRows = readTabObjects_(CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL); } catch (e) {}
    try { fundingLedgerRows = readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER); } catch (e) {}
    const mygradLinks = loadMyGradLinksForProgress_({ settings: settings, prefillRows: prefillRows, gradStudents: gradStudents });
    // Wave AP7: the setting is GRAD_REVIEW_WEB_APP_URL. The old spelling here never matched, so the link fell back to this app.
    const gradWebAppBase = progressStr_((settings && settings.GRAD_REVIEW_WEB_APP_URL) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_WEB_APP_URL)).replace(/\/+$/, '');
    const gpaTodosUrl = gradWebAppBase ? (gradWebAppBase + '?view=gpa-todos') : (appUrl + '?view=gpa-todos');
    const dir = buildUnifiedStudentDirectory_(gradStudents, instructors, todoRows, mygradLinks, appUrl, gpaTodosUrl, noteRows, prefillRows, fundingLedgerRows, activeCycleId);
    dir.viewerEmail = actor;
    dir.todosReadFailed = todosReadFailed;
    markStep('Build directory');
    dir.timing = typeof uwTimingReport_ === 'function' ? uwTimingReport_() : null;
    return dir;
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    POLICY_37_URL_,
    POLICY_37_STAGES_,
    GPA_TODO_STATUSES_,
    ensurePolicy37AdvisorCc_,
    summarizeStudentPolicy37_,
    composePolicy37Email_,
    composePolicy37EmailPreview,
    isPolicy37Recused_,
    assertPolicy37Authorized_,
    recordPolicy37Action,
    resolvePolicy37Action,
    parseAdvisorAuditLogEntries_,
    buildStudentAdvisorAuditContext_,
    isIgnoredNaTodoText_,
    validateGpaNoteAttachment_,
    parseNoteAttachments_,
    parseGpaRevisionHistory_,
    validateGpaNoteMutation_,
    assertGpaOrGpc_,
    getAdvisingSpreadsheet_,
    getAdvisingTab_,
    readAdvisingTabObjects_,
    appendAdvisingTabObject_,
    migrateAdvisingRecordsToGradReview_,
    migrateAdvisingRecordsToGradReview,
    getStudentGpaMeetingLog_,
    buildStudentGpaMeetingLog_,
    buildGpaTodosList_,
    buildUnifiedStudentDirectory_,
    getUnifiedStudentDirectory,
    autoSaveGpaMeetingNoteDraft,
    saveGpaMeetingNote,
    quickAddGpaMeetingNote,
    markGpaNoteNoTodosNa,
    uploadGpaNoteAttachment,
    addGpaTodoForNote,
    addTodoToExistingGpaNote,
    editGpaMeetingNote,
    hideGpaMeetingNote,
    unhideGpaMeetingNote,
    softDeleteGpaMeetingNote,
    restoreDeletedGpaMeetingNote,
    getGpaTodosPageData,
    updateGpaTodoStatus
  };
}
