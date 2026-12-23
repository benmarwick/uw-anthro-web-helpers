/**
 * Phase 3 (+ Waves A/B): Student Application Portal Service & Workbench Controller
 *
 * - Allows ANY signed-in @uw.edu account to submit/save a TA application
 *   (supporting external non-Anthropology applicants).
 * - Q5: Pre-fills profile metadata from Graduate Review `Students` (read-only)
 *   with fallback to `Incoming_Students` for newly admitted cohorts, parsing
 *   MyGrad "Last, First Middle" names cleanly and preferring Preferred_First.
 * - Q1 + Q2: Pre-fills Step 3 eligibility checkboxes on new-cycle visits by
 *   unioning `Student_Transcript_Prefill` (AUTO_CHECK only; SUGGEST_CONFIRM
 *   shown as amber prompts), `Student_TA_History` (7 prior-TA criteria), and
 *   the student's most recent prior SUBMITTED `Application_Eligibility` rows
 *   (classifying unchanged, wording-modified, and retired criteria via stable
 *   `Criterion_ID`s). Active-cycle drafts/submissions always win.
 * - Q6: Reads `GPC_VERIFIED` rows in `Student_Funding_Ledger` to pre-fill
 *   guaranteed funding quarters and waive forced letter re-upload.
 * - Hides Curriculum Forecast badges on ?view=apply (per finalized decision).
 * - Handles base64 Drive uploads (funding letter, OEA PDFs, CV, transcript)
 *   into ARCHIVE_FOLDER_ID with strict size checks.
 * - Powers the GPC Allocation Workbench (?view=workbench) with persistent
 *   `GPC_Notes`, manual TA edits, and live recomputed analytics.
 */

const PRIOR_TA_CRITERIA_MAP_ = {
  'CRIT-ANTH-01B': ['ANTH203'],
  'CRIT-ANTH-03B': ['ANTH211', 'ANTH213'],
  'CRIT-ANTH-04B': ['ANTH215'],
  'CRIT-ARCHY-01B': ['ARCHY101'],
  'CRIT-ARCHY-02B': ['ARCHY105'],
  'CRIT-ARCHY-05B': ['ARCHY212'],
  'CRIT-BIOA-03B': ['BIOA201']
};

const MYGRAD_ID_SENTINEL_ = '__MYGRAD_ID__';
const MYGRAD_DETAIL_BASE_URL_ = 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=';
const MYGRAD_TRANSCRIPT_BASE_URL_ = 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/transcript?id=';

const NAME_PARTICLES_ = {
  da: 1, das: 1, de: 1, del: 1, della: 1, den: 1, der: 1, di: 1, dos: 1, du: 1,
  la: 1, le: 1, lo: 1, op: 1, st: 1, 'st.': 1, ten: 1, ter: 1, van: 1, von: 1
};

function normSimpleCourseKey_(code) {
  if (typeof normCodeKey_ === 'function') return normCodeKey_(code);
  return String(code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function normSimpleQuarterKey_(q) {
  const s = String(q || '').trim().toUpperCase();
  if (!s) return '';
  if (/^(AUT|AU|FA)/.test(s)) return 'AU';
  if (/^(WIN|WI|WT)/.test(s)) return 'WI';
  if (/^(SPR|SP)/.test(s)) return 'SP';
  if (/^(SUM|SU)/.test(s)) return 'SU';
  if (typeof normalizeQuarterKey_ === 'function') {
    const k = String(normalizeQuarterKey_(s) || '').trim().toUpperCase();
    if (k) return k;
  }
  return s.slice(0, 2);
}

/**
 * Wave AI4: Reads live Row 1 column headers from a Sheet tab so row updates
 * always align with actual spreadsheet column positions, falling back to the
 * schema array only when Row 1 is empty or mocked without headers.
 */
function readLiveTabHeaders_(sheet, fallbackSchema) {
  const fallback = Array.isArray(fallbackSchema) ? fallbackSchema.slice() : [];
  if (!sheet || typeof sheet.getLastColumn !== 'function' || typeof sheet.getRange !== 'function') {
    return fallback;
  }
  try {
    const lastCol = sheet.getLastColumn();
    if (lastCol >= 1) {
      const liveHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
        return String(h || '').trim();
      });
      if (liveHeaders.some(function (h) { return Boolean(h); })) {
        return liveHeaders;
      }
    }
  } catch (e) {}
  return fallback;
}

/**
 * Wave AI2: Normalizes a candidate email value, extracting `<user@domain>` if
 * wrapped in display text, trimming whitespace, and lowercasing.
 */
function normalizeCandidateEmailValue_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const angle = s.match(/<([^<>\s]+@[^<>\s]+)>/);
  const candidate = (angle ? angle[1] : s).trim().toLowerCase();
  return candidate.indexOf('@') !== -1 ? candidate : '';
}

/**
 * Wave AI2/AI3: Normalizes a student name to a canonical lowercase key, folding
 * "Last, First" into "first last" and collapsing punctuation and whitespace.
 */
function normalizeCandidateNameKey_(name) {
  let s = String(name || '').trim();
  if (!s) return '';
  if (s.indexOf(',') !== -1) {
    const parts = s.split(',').map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length >= 2) {
      s = parts.slice(1).join(' ') + ' ' + parts[0];
    }
  }
  return s.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Wave AI2: Builds a deterministic normalized-name -> email lookup map across
 * workbook sources, prioritizing target-cycle rows and @uw.edu addresses.
 */
function buildNameToEmailLookup_(sources, targetCycle) {
  const map = {};
  const prio = {};
  const target = String(targetCycle || '').trim();

  function register(name, rawEmail, rowCycle, basePriority) {
    const nk = normalizeCandidateNameKey_(name);
    const em = normalizeCandidateEmailValue_(rawEmail);
    if (!nk || !em) return;
    let score = Number(basePriority || 0);
    if (target && String(rowCycle || '').trim() === target) score += 20;
    if (/@uw\.edu$/i.test(em)) score += 10;
    if (!map[nk] || score > (prio[nk] || 0)) {
      map[nk] = em;
      prio[nk] = score;
    }
  }

  const src = sources || {};
  (Array.isArray(src.applications) ? src.applications : []).forEach(function (a) {
    if (!a) return;
    const fullName = (String(a.First_Name || '') + ' ' + String(a.Last_Name || '')).trim() || String(a.Student_Name || '').trim();
    register(fullName, a.Student_Email || a.Email, a.Cycle_ID, 60);
  });
  (Array.isArray(src.rankedApplicants) ? src.rankedApplicants : []).forEach(function (r) {
    if (!r) return;
    register(r.Applicant_Name || r.TA_Name, r.Email || r.TA_Email, r.Cycle_ID, 50);
  });
  (Array.isArray(src.assignments) ? src.assignments : []).forEach(function (a) {
    if (!a) return;
    register(a.TA_Name || a.Student_Name, a.TA_Email || a.Student_Email, a.Cycle_ID, 50);
  });
  (Array.isArray(src.fundingLedger) ? src.fundingLedger : []).forEach(function (l) {
    if (!l) return;
    register(l.Student_Name, l.Student_Email, l.Cycle_ID, 40);
  });
  (Array.isArray(src.taHistory) ? src.taHistory : []).forEach(function (h) {
    if (!h) return;
    register(h.Student_Name, h.Student_Email, '', 35);
  });
  (Array.isArray(src.incomingStudents) ? src.incomingStudents : []).forEach(function (inc) {
    if (!inc) return;
    const fullName = (String(inc.First_Name || '') + ' ' + String(inc.Last_Name || '')).trim();
    const prefName = inc.Preferred_First ? (String(inc.Preferred_First || '') + ' ' + String(inc.Last_Name || '')).trim() : '';
    register(fullName, inc.Email_Or_Pending_ID, inc.Cycle_ID, 30);
    if (prefName) register(prefName, inc.Email_Or_Pending_ID, inc.Cycle_ID, 30);
  });
  (Array.isArray(src.gradStudents) ? src.gradStudents : []).forEach(function (g) {
    if (!g) return;
    const fullName = String(g.Name || g.Student_Name || g.Full_Name || ((String(g.First_Name || '') + ' ' + String(g.Last_Name || '')).trim())).trim();
    const em = g.Email || g.UW_Email || g.Student_Email || '';
    register(fullName, em, '', 25);
  });
  return map;
}

/**
 * Wave AI2: Resolves a candidate email from explicit input or falls back to
 * workbook tabs by normalized student name when legacy Ranked_Applicants rows
 * omit the Email column.
 */
function resolveCandidateEmailFromWorkbook_(rawEmail, rawName, targetCycle, extraSources) {
  const direct = normalizeCandidateEmailValue_(rawEmail);
  if (direct) return direct;
  const nk = normalizeCandidateNameKey_(rawName);
  if (!nk) return '';

  const sources = Object.assign({}, extraSources || {});
  function safeReadTab(tabName) {
    if (!tabName || typeof readTabObjects_ !== 'function') return [];
    try { return readTabObjects_(tabName) || []; } catch (e) { return []; }
  }
  if (!sources.applications) sources.applications = safeReadTab(CONFIG && CONFIG.TABS && CONFIG.TABS.APPLICATIONS);
  if (!sources.rankedApplicants) sources.rankedApplicants = safeReadTab(CONFIG && CONFIG.TABS && CONFIG.TABS.RANKED_APPLICANTS);
  if (!sources.assignments) sources.assignments = safeReadTab(CONFIG && CONFIG.TABS && CONFIG.TABS.ASSIGNMENTS);
  if (!sources.fundingLedger) sources.fundingLedger = safeReadTab((CONFIG && CONFIG.TABS && CONFIG.TABS.STUDENT_FUNDING_LEDGER) || 'Student_Funding_Ledger');
  if (!sources.taHistory) sources.taHistory = safeReadTab(CONFIG && CONFIG.TABS && CONFIG.TABS.STUDENT_TA_HISTORY);
  if (!sources.incomingStudents) sources.incomingStudents = safeReadTab((CONFIG && CONFIG.TABS && CONFIG.TABS.INCOMING_STUDENTS) || 'Incoming_Students');

  let lookup = buildNameToEmailLookup_(sources, targetCycle);
  if (lookup[nk]) return lookup[nk];

  // Final fallback: external Graduate Review Students tab when configured
  if (!sources.gradStudents && typeof getSettings_ === 'function' && typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.openById) {
    try {
      const settings = getSettings_();
      if (settings && settings.GRAD_REVIEW_SPREADSHEET_ID && settings.GRAD_REVIEW_STUDENTS_SHEET) {
        const grSs = SpreadsheetApp.openById(settings.GRAD_REVIEW_SPREADSHEET_ID);
        const grSh = grSs && grSs.getSheetByName(settings.GRAD_REVIEW_STUDENTS_SHEET);
        if (grSh && grSh.getLastRow() >= 2) {
          const data = grSh.getDataRange().getValues();
          const hdrs = data.shift().map(function (h) { return String(h || '').trim(); });
          sources.gradStudents = data.map(function (r) {
            const obj = {};
            hdrs.forEach(function (h, i) { obj[h] = r[i]; });
            return obj;
          });
          lookup = buildNameToEmailLookup_(sources, targetCycle);
          if (lookup[nk]) return lookup[nk];
        }
      }
    } catch (e) {}
  }

  return '';
}

/**
 * Wave AB2/AB3: Pure indexer building quarter-scoped and course+quarter-scoped
 * decision history maps from `Assignment_Decision_Log` rows for a target cycle.
 * Decisions are sorted chronologically (Version_Number asc, Recorded_At asc).
 */
function buildAssignmentDecisionsIndex_(decisionRows, cycleId) {
  const targetCycle = String(cycleId || '').trim();
  const byQuarterEmail = {};
  const byCourseQuarterEmail = {};
  const allRows = [];
  let totalCount = 0;

  (Array.isArray(decisionRows) ? decisionRows : []).forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    const rowCycle = String(r.Cycle_ID || '').trim();
    if (targetCycle && rowCycle !== targetCycle) return;

    const qKey = normSimpleQuarterKey_(r.Quarter);
    const cKey = normSimpleCourseKey_(r.Course_Code);
    const emailLower = String(r.Student_Email || '').trim().toLowerCase();
    if (!qKey || !emailLower) return;

    const item = {
      Decision_ID: String(r.Decision_ID || '').trim(),
      Cycle_ID: rowCycle,
      Quarter: String(r.Quarter || '').trim(),
      Course_Code: String(r.Course_Code || '').trim(),
      Student_Email: emailLower,
      Student_Name: String(r.Student_Name || '').trim(),
      Action_Type: String(r.Action_Type || '').trim(),
      Previous_State: String(r.Previous_State || '').trim(),
      New_State: String(r.New_State || '').trim(),
      Slot_Index: (r.Slot_Index !== undefined && r.Slot_Index !== null && r.Slot_Index !== '') ? Number(r.Slot_Index) : '',
      Reason_Note: String(r.Reason_Note || '').trim(),
      Actor_Email: String(r.Actor_Email || '').trim(),
      Recorded_At: String(r.Recorded_At || '').trim(),
      Version_Number: Math.max(1, Number(r.Version_Number || 1) || 1)
    };

    const qeKey = qKey + '|' + emailLower;
    if (!byQuarterEmail[qeKey]) byQuarterEmail[qeKey] = [];
    byQuarterEmail[qeKey].push(item);

    if (cKey) {
      const cqeKey = qKey + '|' + cKey + '|' + emailLower;
      if (!byCourseQuarterEmail[cqeKey]) byCourseQuarterEmail[cqeKey] = [];
      byCourseQuarterEmail[cqeKey].push(item);
    }
    allRows.push(item);
    totalCount++;
  });

  function cmpDecisions(a, b) {
    const vDiff = Number(a.Version_Number || 0) - Number(b.Version_Number || 0);
    if (vDiff !== 0) return vDiff;
    return String(a.Recorded_At || '').localeCompare(String(b.Recorded_At || ''));
  }

  Object.keys(byQuarterEmail).forEach(function (k) {
    byQuarterEmail[k].sort(cmpDecisions);
  });
  Object.keys(byCourseQuarterEmail).forEach(function (k) {
    byCourseQuarterEmail[k].sort(cmpDecisions);
  });
  allRows.sort(function (a, b) {
    const tDiff = String(b.Recorded_At || '').localeCompare(String(a.Recorded_At || ''));
    if (tDiff !== 0) return tDiff;
    return Number(b.Version_Number || 0) - Number(a.Version_Number || 0);
  });

  return {
    byQuarterEmail: byQuarterEmail,
    byCourseQuarterEmail: byCourseQuarterEmail,
    rows: allRows,
    totalCount: totalCount
  };
}

/**
 * Wave AT Part 2: Compact, newest-first cycle-scoped projection of `Offers_History`
 * for the Workbench Advanced Offers History view (zero extra spreadsheet reads).
 */
function buildWorkbenchOffersHistoryRows_(offersHistoryRows) {
  return (Array.isArray(offersHistoryRows) ? offersHistoryRows : [])
    .filter(function (r) { return r && typeof r === 'object'; })
    .map(function (r) {
      return {
        Offer_ID: String(r.Offer_ID || '').trim(),
        Assignment_ID: String(r.Assignment_ID || '').trim(),
        Cycle_ID: String(r.Cycle_ID || '').trim(),
        Quarter: String(r.Quarter || '').trim(),
        Course_Code: String(r.Course_Code || '').trim(),
        Student_Email: String(r.Student_Email || '').trim().toLowerCase(),
        Student_Name: String(r.Student_Name || '').trim(),
        Instructor_Email: String(r.Instructor_Email || '').trim().toLowerCase(),
        Offer_Type: String(r.Offer_Type || '').trim(),
        Offered_At: String(r.Offered_At || '').trim(),
        Offered_By: String(r.Offered_By || '').trim(),
        Response_Status: String(r.Response_Status || '').trim(),
        Responded_At: String(r.Responded_At || '').trim(),
        Student_Note: String(r.Student_Note || '').trim(),
        GPC_Notes: String(r.GPC_Notes || '').trim(),
        Decline_Reason: String(r.Decline_Reason || '').trim()
      };
    })
    .sort(function (a, b) {
      const tDiff = String(b.Offered_At || b.Responded_At || '').localeCompare(String(a.Offered_At || a.Responded_At || ''));
      if (tDiff !== 0) return tDiff;
      return String(b.Offer_ID || '').localeCompare(String(a.Offer_ID || ''));
    });
}

/**
 * Wave AB2/AB3: Appends a version-controlled assignment status decision row
 * into `Assignment_Decision_Log`, auto-incrementing Version_Number per
 * (Cycle_ID, Quarter, Course_Code, Student_Email) starting at 1.
 */
function appendAssignmentDecisionRecord_(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const tabName = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.ASSIGNMENT_DECISION_LOG) || 'Assignment_Decision_Log';
  const cycleId = String(o.cycleId || o.Cycle_ID || '').trim();
  const quarter = String(o.quarter || o.Quarter || '').trim();
  const courseCode = String(o.courseCode || o.Course_Code || '').trim();
  const studentEmail = String(o.studentEmail || o.Student_Email || o.taEmail || '').trim().toLowerCase();
  const studentName = String(o.studentName || o.Student_Name || o.taName || '').trim();
  const actionType = String(o.actionType || o.Action_Type || '').trim().toUpperCase();
  const previousState = String(o.previousState || o.Previous_State || '').trim();
  const newState = String(o.newState || o.New_State || '').trim();
  const rawSlot = (o.slotIndex !== undefined && o.slotIndex !== null && o.slotIndex !== '')
    ? o.slotIndex
    : ((o.Slot_Index !== undefined && o.Slot_Index !== null && o.Slot_Index !== '') ? o.Slot_Index : '');
  const slotIndex = rawSlot !== '' ? Number(rawSlot) : '';
  const reasonNote = String(o.reasonNote || o.Reason_Note || '').trim();
  const actorEmail = String(o.actorEmail || o.Actor_Email || '').trim();
  const recordedAt = String(o.recordedAt || o.Recorded_At || new Date().toISOString()).trim();

  let existingRows = [];
  try {
    existingRows = readTabObjects_(tabName) || [];
  } catch (e) {
    existingRows = [];
  }

  const targetQKey = normSimpleQuarterKey_(quarter);
  const targetCKey = normSimpleCourseKey_(courseCode);
  let maxVersion = 0;
  existingRows.forEach(function (r) {
    if (!r) return;
    if (String(r.Cycle_ID || '').trim() !== cycleId) return;
    if (normSimpleQuarterKey_(r.Quarter) !== targetQKey) return;
    if (normSimpleCourseKey_(r.Course_Code) !== targetCKey) return;
    if (String(r.Student_Email || '').trim().toLowerCase() !== studentEmail) return;
    const v = Number(r.Version_Number || 0);
    if (!isNaN(v) && v > maxVersion) maxVersion = v;
  });
  const nextVersion = maxVersion + 1;

  const slugUser = (studentEmail.split('@')[0] || 'student').replace(/[^a-z0-9]/gi, '').slice(0, 16) || 'student';
  const decisionId = String(o.decisionId || o.Decision_ID || (
    'DEC-' + cycleId + '-' + targetCKey + '-' + targetQKey + '-' + slugUser + '-v' + nextVersion + '-' + Math.floor(100 + Math.random() * 900)
  )).trim();

  const record = {
    Decision_ID: decisionId,
    Cycle_ID: cycleId,
    Quarter: quarter,
    Course_Code: courseCode,
    Student_Email: studentEmail,
    Student_Name: studentName,
    Action_Type: actionType,
    Previous_State: previousState,
    New_State: newState,
    Slot_Index: slotIndex,
    Reason_Note: reasonNote,
    Actor_Email: actorEmail,
    Recorded_At: recordedAt,
    Version_Number: nextVersion
  };

  appendTabObject_(tabName, record);
  return record;
}

function isTruthyYes_(val) {
  const s = String(val === undefined || val === null ? '' : val).trim().toUpperCase();
  return val === true || s === 'YES' || s === 'TRUE' || s === '1' || s === 'Y';
}

/**
 * Q5: Parses MyGrad "Last, First Middle" names (and standard "First Last"
 * names) cleanly, preferring `preferredFirst` when supplied.
 */
function parseMyGradName_(rawName, preferredFirst) {
  let pref = String(preferredFirst || '').trim().replace(/\s+/g, ' ');
  if (pref.indexOf(',') !== -1) {
    const afterPref = pref.slice(pref.indexOf(',') + 1).trim();
    pref = afterPref ? (afterPref.split(/\s+/)[0] || '') : '';
  }
  const s = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!s) {
    return { firstName: pref, lastName: '', legalFirst: '' };
  }
  if (s.indexOf(',') !== -1) {
    const idx = s.indexOf(',');
    const lastPart = s.slice(0, idx).trim();
    const restPart = s.slice(idx + 1).trim();
    const firstToks = restPart ? restPart.split(/\s+/) : [];
    const legalFirst = firstToks[0] || '';
    const lastWords = lastPart ? lastPart.split(/\s+/).filter(Boolean) : [];
    const prefLow = pref.toLowerCase();
    if (pref && lastWords.length > 1 && prefLow === lastWords[0].toLowerCase() && prefLow !== legalFirst.toLowerCase()) {
      pref = '';
    }
    return {
      firstName: pref || legalFirst,
      lastName: lastPart,
      legalFirst: legalFirst
    };
  }
  const toks = s.split(/\s+/);
  if (toks.length === 1) {
    return { firstName: pref || toks[0], lastName: '', legalFirst: toks[0] };
  }
  let splitIdx = toks.length - 1;
  while (splitIdx > 1 && NAME_PARTICLES_[toks[splitIdx - 1].toLowerCase()]) {
    splitIdx--;
  }
  const legalFirst = toks[0];
  const lastPart = toks.slice(splitIdx).join(' ');
  return {
    firstName: pref || legalFirst,
    lastName: lastPart,
    legalFirst: legalFirst
  };
}

/**
 * Q5: Maps Graduate Review / Incoming_Students Program + Subfield columns into
 * the exact `<select id="program">` values on StudentApplyPage.html.
 */
function inferProgramFromRoster_(row) {
  if (!row || typeof row !== 'object') return '';
  const prog = String(row.Program || '').trim();
  const sub = String(row.Subfield || '').trim();
  const combined = (prog + ' ' + sub).toLowerCase();

  // Already an exact application program label
  if (/^sociocultural\s+phd$/i.test(prog)) return 'Sociocultural PhD';
  if (/^archaeology\s+phd$/i.test(prog)) return 'Archaeology PhD';
  if (/^biological\s+anthropology\s+phd$/i.test(prog)) return 'Biological Anthropology PhD';
  if (/^anthropology\s+ma/i.test(prog)) return 'Anthropology MA / MAGH';
  if (/^other\s+uw/i.test(prog)) return 'Other UW Graduate Program';

  if (/\bmagh\b|\bma\b|\bm\.a\.|\bmaster/i.test(prog) && !/\bphd\b|\bph\.d/i.test(prog)) {
    return 'Anthropology MA / MAGH';
  }
  if (/arch|archy/.test(combined)) return 'Archaeology PhD';
  if (/bio/.test(combined)) return 'Biological Anthropology PhD';
  if (/socio|cultural|anth/.test(combined)) {
    return /\bphd\b|\bph\.d/i.test(combined) || /socio|cultural/.test(sub.toLowerCase())
      ? 'Sociocultural PhD'
      : 'Anthropology MA / MAGH';
  }
  return '';
}

/**
 * Q5 / Wave AK1: Infers ASE Part I-A-4 Seniority tier from Graduate Review
 * Candidacy_Date and UW_Degrees columns. Splits UW_Degrees into individual
 * degree entries so non-Anthropology Master's degrees (e.g., Marine Affairs,
 * MPH) and BA-Anthropology + non-Anthro Master's combinations never trigger
 * false Priority 2 upgrades.
 */
function inferSeniorityFromRoster_(row) {
  if (!row || typeof row !== 'object') return '';
  if (String(row.Candidacy_Date || '').trim()) return 'PhD Candidate';
  const rawDeg = String(row.UW_Degrees || '').trim();
  if (rawDeg) {
    const entries = rawDeg.split(/[;\r\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    const hasAnthroMasters = entries.some(function (entry) {
      if (/\bbachelor\b|\bb\.?\s*a\.?\b|\bb\.?\s*s\.?\b/i.test(entry) && !/\bmaster\b|\bm\.?\s*a\.?\b|\bm\.?\s*s\.?\b/i.test(entry)) {
        return false;
      }
      const isMasters = /\b(?:master(?:\s+of\s+(?:arts|science))?|m\.?\s*a\.?|m\.?\s*s\.?)\b/i.test(entry) &&
        !/\bbachelor\b/i.test(entry);
      const isAnthro = /\b(?:anthropolog\w*|anth|archaeolog\w*|archy|bio\s*a|biological\s+anth\w*|sociocultural)\b/i.test(entry);
      return isMasters && isAnthro;
    });
    if (hasAnthroMasters) return 'Obtained UW MA';
  }
  return 'Pre-comprehensive';
}

/**
 * Pure helper (Wave AK1): normalizes any seniority label into one of the three
 * canonical ASE Part I-A-4 tiers ('PhD Candidate', 'Obtained UW MA', 'Pre-comprehensive').
 */
function normalizeSeniorityTier_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (typeof canonicalSeniorityLabel_ === 'function') {
    const canon = canonicalSeniorityLabel_(s);
    if (canon === 'PhD Candidate' || canon === 'Obtained UW MA' || canon === 'Pre-comprehensive') return canon;
  }
  const low = s.toLowerCase();
  if (/priority\s*1|phd\s*candidate|general\s*exam|candidacy/.test(low)) return 'PhD Candidate';
  if (/priority\s*2|obtained\s*uw\s*ma|passed\s*comp|research\s*competency|\bma\b/.test(low)) return 'Obtained UW MA';
  if (/priority\s*3|pre-?comp/.test(low)) return 'Pre-comprehensive';
  return s;
}

/**
 * Pure helper (Wave AK1): cross-checks submitted applications' self-reported
 * Seniority against MyGrad Graduate Review `Students` records and flags
 * discrepancies for GPC verification on the Allocation Workbench.
 */
function buildSeniorityMismatchAudit_(applications, gradStudentsRows) {
  const apps = Array.isArray(applications) ? applications : [];
  const roster = Array.isArray(gradStudentsRows) ? gradStudentsRows : [];
  const rosterByEmail = {};
  roster.forEach(function (r) {
    if (!r || typeof r !== 'object') return;
    const em = String(r.Email || r.Student_Email || '').trim().toLowerCase();
    if (em) rosterByEmail[em] = r;
  });

  const items = [];
  const byEmail = {};
  apps.forEach(function (app) {
    if (!app || typeof app !== 'object') return;
    const em = String(app.Student_Email || '').trim().toLowerCase();
    if (!em || !rosterByEmail[em]) return;
    const rRow = rosterByEmail[em];
    const reported = normalizeSeniorityTier_(app.Seniority);
    const inferred = inferSeniorityFromRoster_(rRow);
    if (!reported || !inferred || reported === inferred) return;

    const candDate = String(rRow.Candidacy_Date || '').trim();
    const uwDeg = String(rRow.UW_Degrees || '').trim();
    const anth800 = Number(rRow.ANTH800_Credits || 0);
    let evidence = '';
    if (inferred === 'PhD Candidate') {
      evidence = 'MyGrad shows Candidacy Date ' + candDate + ' (Priority 1: PhD Candidate).';
    } else if (inferred === 'Obtained UW MA') {
      evidence = 'MyGrad shows a UW Anthropology MA in UW_Degrees (Priority 2: Obtained UW MA).';
    } else {
      const notes = [];
      if (uwDeg) notes.push('non-Anthro UW degree(s) on file');
      if (anth800 > 0) notes.push(anth800 + ' ANTH 800 credits');
      evidence = 'MyGrad has no Candidacy Date or UW Anthropology MA on record' +
        (notes.length ? (' (' + notes.join('; ') + ')') : '') + '. Verify external MA, recent comps/RCP, or general exam.';
    }

    const name = (String(app.First_Name || '').trim() + ' ' + String(app.Last_Name || '').trim()).trim() ||
      String(rRow.Name || em).trim();
    const entry = {
      email: em,
      name: name,
      applicationId: String(app.Application_ID || '').trim(),
      program: String(app.Program || '').trim(),
      reportedSeniority: reported,
      mygradSeniority: inferred,
      candidacyDate: candDate,
      uwDegrees: uwDeg,
      anth800Credits: isNaN(anth800) ? 0 : anth800,
      evidence: evidence
    };
    items.push(entry);
    byEmail[em] = entry;
  });

  items.sort(function (a, b) {
    return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
  });
  return {
    count: items.length,
    items: items,
    byEmail: byEmail
  };
}

/**
 * Wave AS item 3: the three seniority levels, spelled as the application form saves them
 * and as the ranking reads them.
 */
const APPLICATION_SENIORITY_TIERS_ = ['PhD Candidate', 'Obtained UW MA', 'Pre-comprehensive'];

/**
 * Wave AS item 3 (pure): checks a request to correct the seniority saved on one application.
 * Returns { error } when the request is refused, or { seniority, previous, changed }.
 */
function planApplicationSeniorityChange_(applicationRow, payload) {
  const request = payload || {};
  const wanted = String(request.seniority || '').trim();
  if (APPLICATION_SENIORITY_TIERS_.indexOf(wanted) === -1) {
    return { error: 'Choose one of the three seniority levels.' };
  }
  if (!applicationRow) {
    return { error: 'Application not found. Reload the page to see the current list.' };
  }
  const viewedYear = String(request.cycleId || '').trim();
  const applicationYear = String(applicationRow.Cycle_ID || '').trim();
  if (viewedYear && applicationYear && viewedYear !== applicationYear) {
    return { error: 'This application belongs to a different academic year. Reload the page and try again.' };
  }
  const previous = String(applicationRow.Seniority || '').trim();
  return { seniority: wanted, previous: previous, changed: previous !== wanted };
}

/**
 * Wave AS item 3: corrects the seniority saved on one application, from the Workbench.
 * Replaces the earlier instruction to edit the spreadsheet by hand. The change is written
 * to the audit log with the old and new value. Ranked lists already built keep the old
 * value until the ranking is run again.
 */
function setApplicationSeniority(payload) {
  const actor = assertAdmin_();
  const request = payload || {};
  const applicationId = String(request.applicationId || '').trim();
  if (!applicationId) throw new Error('No application was named. Reload the page and try again.');

  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another change is being saved. Try again in a few seconds.');
  }
  try {
    const rows = readTabObjects_(CONFIG.TABS.APPLICATIONS);
    const row = rows.find(function (r) { return String(r.Application_ID || '').trim() === applicationId; }) || null;
    const plan = planApplicationSeniorityChange_(row, request);
    if (plan.error) throw new Error(plan.error);
    if (!plan.changed) {
      return { success: true, applicationId: applicationId, seniority: plan.seniority, previous: plan.previous, changed: false };
    }

    const tab = getTab_(CONFIG.TABS.APPLICATIONS);
    const headers = readLiveTabHeaders_(tab, SHEET_SCHEMAS_.Applications);
    const seniorityColumn = headers.indexOf('Seniority') + 1;
    if (seniorityColumn < 1) throw new Error('The seniority column was not found, so nothing was changed.');
    tab.getRange(row._rowNumber, seniorityColumn).setValue(plan.seniority);

    logAudit_('SET_APPLICATION_SENIORITY', 'Application', applicationId, plan.previous, plan.seniority, {
      actor: actor,
      studentEmail: String(row.Student_Email || '').trim().toLowerCase(),
      note: String(request.note || '').trim()
    });
    return { success: true, applicationId: applicationId, seniority: plan.seniority, previous: plan.previous, changed: true };
  } finally {
    if (lock) lock.releaseLock();
  }
}

function enrichRosterProfile_(row, sourceTag) {
  if (!row) return null;
  const rawName = row.Name || [row.First_Name || '', row.Last_Name || ''].filter(Boolean).join(' ');
  const parsed = row.First_Name || row.Last_Name
    ? {
        firstName: String(row.Preferred_First || row.First_Name || '').trim(),
        lastName: String(row.Last_Name || '').trim(),
        legalFirst: String(row.First_Name || '').trim()
      }
    : parseMyGradName_(rawName, row.Preferred_First);

  return Object.assign({}, row, {
    _source: sourceTag || 'GRAD_REVIEW',
    parsedFirstName: parsed.firstName,
    parsedLastName: parsed.lastName,
    inferredProgram: inferProgramFromRoster_(row),
    inferredSeniority: inferSeniorityFromRoster_(row)
  });
}

function lookupStudentFromGradReview_(email, activeCycleId) {
  const settings = getSettings_();
  const target = String(email || '').trim().toLowerCase();
  if (!target) return null;

  // 1. Primary source: Graduate Review `Students` tab (read-only)
  try {
    const grId = settings.GRAD_REVIEW_SPREADSHEET_ID;
    const grStudentsTab = settings.GRAD_REVIEW_STUDENTS_SHEET || 'Students';
    let cachedGr = (typeof uwGetExternalTabCache_ === 'function' && grId)
      ? uwGetExternalTabCache_(grId, grStudentsTab)
      : null;
    if (!cachedGr && grId && typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(grId, [{ tab: grStudentsTab, range: 'A:T' }], { label: 'Graduate Review' });
      cachedGr = typeof uwGetExternalTabCache_ === 'function' ? uwGetExternalTabCache_(grId, grStudentsTab) : null;
    }
    if (Array.isArray(cachedGr)) {
      const hit = cachedGr.find(function (row) {
        return String((row && row.Email) || '').trim().toLowerCase() === target;
      });
      if (hit) return enrichRosterProfile_(hit, 'GRAD_REVIEW');
    } else {
      const ss = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(grId, 'Graduate Review') : SpreadsheetApp.openById(grId));
      const sh = ss.getSheetByName(grStudentsTab);
      if (sh && sh.getLastRow() >= 2) {
        const data = sh.getDataRange().getValues();
        const headers = data[0].map(function (h) { return String(h || '').trim(); });
        const emIdx = headers.indexOf('Email');
        if (emIdx !== -1) {
          for (let i = 1; i < data.length; i++) {
            if (String(data[i][emIdx] || '').trim().toLowerCase() === target) {
              const obj = {};
              headers.forEach(function (h, c) { obj[h] = data[i][c]; });
              return enrichRosterProfile_(obj, 'GRAD_REVIEW');
            }
          }
        }
      }
    }
  } catch (e) {}

  // 2. Fallback: TA Allocation `Incoming_Students` tab for newly admitted cohorts
  try {
    const incomingTabName = (CONFIG.TABS && CONFIG.TABS.INCOMING_STUDENTS) || 'Incoming_Students';
    const incomingRows = readTabObjects_(incomingTabName).filter(function (r) {
      return String(r.Email_Or_Pending_ID || '').trim().toLowerCase() === target;
    });
    if (incomingRows.length) {
      const exactCycle = activeCycleId
        ? incomingRows.find(function (r) { return String(r.Cycle_ID || '').trim() === String(activeCycleId); })
        : null;
      return enrichRosterProfile_(exactCycle || incomingRows[incomingRows.length - 1], 'INCOMING_STUDENTS');
    }
  } catch (e) {}

  return null;
}

/**
 * Q6: Pure helper resolving whether a student already has a GPC_VERIFIED
 * funding offer letter in Student_Funding_Ledger for the active cycle (or a
 * funding hint from Incoming_Students).
 */
function resolveVerifiedFundingForStudent_(email, cycleId, ledgerRows, incomingRow) {
  const target = String(email || '').trim().toLowerCase();
  const targetCycle = String(cycleId || '').trim();
  const cycleMatches = (ledgerRows || []).filter(function (r) {
    return r &&
      String(r.Student_Email || '').trim().toLowerCase() === target &&
      String(r.Cycle_ID || '').trim() === targetCycle;
  });
  const verifiedMatches = cycleMatches.filter(function (r) {
    return String(r.Verification_Status || '').trim().toUpperCase() === 'GPC_VERIFIED';
  });

  if (verifiedMatches.length) {
    const row = verifiedMatches[verifiedMatches.length - 1];
    const fundedAU = isTruthyYes_(row.Funded_AU);
    const fundedWI = isTruthyYes_(row.Funded_WI);
    const fundedSP = isTruthyYes_(row.Funded_SP);
    const anyFunded = fundedAU || fundedWI || fundedSP;
    const archiveFileId = String(row.Archive_File_ID || row.Original_Legacy_File_ID || '').trim();
    return {
      verified: true,
      hasLetterOnFile: true,
      anyFunded: anyFunded,
      ledgerId: String(row.Ledger_ID || ''),
      cycleId: targetCycle,
      fundedAU: fundedAU,
      fundedWI: fundedWI,
      fundedSP: fundedSP,
      fundingType: String(row.Funding_Type || 'TA'),
      archiveFileId: archiveFileId,
      parsedExcerpt: String(row.Parsed_Excerpt || '').trim(),
      verifiedAt: String(row.Verified_At || ''),
      source: 'LEDGER'
    };
  }

  // Wave AJ3a: Also detect any non-EXEMPT ledger entry for this cycle that already has an offer letter file archived
  const letterFileMatches = cycleMatches.filter(function (r) {
    const st = String(r.Verification_Status || '').trim().toUpperCase();
    const fid = String(r.Archive_File_ID || r.Original_Legacy_File_ID || '').trim();
    return st !== 'EXEMPT' && Boolean(fid);
  });
  if (letterFileMatches.length) {
    const row = letterFileMatches[letterFileMatches.length - 1];
    const fundedAU = isTruthyYes_(row.Funded_AU);
    const fundedWI = isTruthyYes_(row.Funded_WI);
    const fundedSP = isTruthyYes_(row.Funded_SP);
    const anyFunded = fundedAU || fundedWI || fundedSP;
    const archiveFileId = String(row.Archive_File_ID || row.Original_Legacy_File_ID || '').trim();
    return {
      verified: false,
      hasLetterOnFile: true,
      anyFunded: anyFunded,
      ledgerId: String(row.Ledger_ID || ''),
      cycleId: targetCycle,
      fundedAU: fundedAU,
      fundedWI: fundedWI,
      fundedSP: fundedSP,
      fundingType: String(row.Funding_Type || 'TA'),
      archiveFileId: archiveFileId,
      parsedExcerpt: String(row.Parsed_Excerpt || '').trim(),
      verifiedAt: String(row.Verified_At || ''),
      source: 'LEDGER_FILE'
    };
  }

  if (incomingRow && (isTruthyYes_(incomingRow.Funded_AU) || isTruthyYes_(incomingRow.Funded_WI) || isTruthyYes_(incomingRow.Funded_SP))) {
    return {
      verified: false,
      hasLetterOnFile: false,
      hasIncomingFundingHint: true,
      anyFunded: true,
      ledgerId: '',
      cycleId: targetCycle,
      fundedAU: isTruthyYes_(incomingRow.Funded_AU),
      fundedWI: isTruthyYes_(incomingRow.Funded_WI),
      fundedSP: isTruthyYes_(incomingRow.Funded_SP),
      fundingType: 'TA',
      archiveFileId: '',
      parsedExcerpt: String(incomingRow.Notes || '').trim(),
      verifiedAt: '',
      source: 'INCOMING_STUDENTS'
    };
  }

  return null;
}

function extractPriorTaMatchCourses_(catalogRow) {
  const cid = String((catalogRow && catalogRow.Criterion_ID) || '').trim().toUpperCase();
  const codes = (PRIOR_TA_CRITERIA_MAP_[cid] || []).slice();
  if (catalogRow && catalogRow.Match_Rule_JSON) {
    try {
      const rule = typeof catalogRow.Match_Rule_JSON === 'string'
        ? JSON.parse(catalogRow.Match_Rule_JSON)
        : catalogRow.Match_Rule_JSON;
      if (rule && Array.isArray(rule.priorTaCourses)) {
        rule.priorTaCourses.forEach(function (c) {
          const k = normSimpleCourseKey_(c);
          if (k && codes.indexOf(k) === -1) codes.push(k);
        });
      }
      if (rule && String(rule.type || '').toLowerCase() === 'prior_ta' && Array.isArray(rule.courses)) {
        rule.courses.forEach(function (c) {
          const k = normSimpleCourseKey_(c);
          if (k && codes.indexOf(k) === -1) codes.push(k);
        });
      }
    } catch (e) {}
  }
  return codes;
}

/**
 * Q1 + Q2 + Prior TA History pure eligibility pre-fill resolver.
 *
 * Precedence & rules:
 *   1. If an active-cycle Application (DRAFT or SUBMITTED) exists, its saved
 *      `Application_Eligibility` rows always win so edits are never overwritten.
 *   2. On a first visit to a new cycle (`existingApp === null`):
 *      - Q2: Find the student's most recent prior SUBMITTED application
 *        (ignoring prior DRAFTs) and classify its `Criterion_ID`s into:
 *          * carriedIds (active, unchanged)
 *          * modifiedCarriedIds (active, wording/mapping updated since submission)
 *          * retiredItems (inactive or removed; NOT pre-checked)
 *      - Q1: Read `Student_Transcript_Prefill` for this student:
 *          * AUTO_CHECK -> pre-checked with transcript evidence
 *          * SUGGEST_CONFIRM -> NOT pre-checked; returned as amber confirm prompt
 *      - TA History: Match `priorHistory` courses against the 7 canonical
 *        prior-TA criteria (and any Match_Rule_JSON prior_ta rules).
 *      - Union all active auto-checked IDs and compute per-criterion provenance
 *        with badge priority: TRANSCRIPT > PRIOR_TA > PRIOR_CYCLE.
 */
function resolveApplicationCriteriaPrefill_(opts) {
  const email = String((opts && opts.email) || '').trim().toLowerCase();
  const activeCycleId = String((opts && opts.activeCycleId) || '').trim();
  const applications = (opts && opts.applications) || [];
  const applicationEligibility = (opts && opts.applicationEligibility) || [];
  const catalogRows = (opts && opts.catalogRows) || [];
  const criteriaBySubfield = (opts && opts.criteriaBySubfield) || {};
  const transcriptPrefillRows = (opts && opts.transcriptPrefillRows) || [];
  const priorHistory = (opts && opts.priorHistory) || [];

  // Build active criterion lookup from criteriaBySubfield + catalogRows
  const activeCritMap = {};
  const catalogById = {};
  catalogRows.forEach(function (r) {
    const cid = String((r && r.Criterion_ID) || '').trim();
    if (cid) catalogById[cid] = r;
  });
  Object.keys(criteriaBySubfield).forEach(function (sub) {
    (criteriaBySubfield[sub] || []).forEach(function (cr) {
      if (cr && cr.criterionId) activeCritMap[String(cr.criterionId).trim()] = cr;
    });
  });
  // Fallback if caller passed catalogRows without criteriaBySubfield
  if (Object.keys(activeCritMap).length === 0) {
    catalogRows.forEach(function (r) {
      if (String(r.Active).toUpperCase() === 'FALSE') return;
      const cid = String(r.Criterion_ID || '').trim();
      if (!cid) return;
      activeCritMap[cid] = {
        criterionId: cid,
        subfield: String(r.Subfield || '').trim(),
        renderedLabel: String(r.Rendered_Label || r.Prompt_Text || '').trim()
      };
    });
  }

  // Always collect Q1 SUGGEST_CONFIRM prompts for active criteria
  const transcriptConfirmItems = {};
  const transcriptAutoIds = [];
  const transcriptEvidence = {};
  transcriptPrefillRows.forEach(function (row) {
    if (!row) return;
    if (row.Student_Email && String(row.Student_Email).trim().toLowerCase() !== email) return;
    const cid = String(row.Criterion_ID || '').trim();
    const mode = String(row.Prefill_Mode || '').trim().toUpperCase();
    if (!cid || cid === MYGRAD_ID_SENTINEL_ || cid === '__MYGRAD_SNAPSHOT__' || mode === 'ID_ONLY' || mode === 'MYGRAD_SNAPSHOT' || !activeCritMap[cid]) return;
    const evidence = String(row.Evidence_Text || '').trim();
    if (mode === 'AUTO_CHECK') {
      if (transcriptAutoIds.indexOf(cid) === -1) transcriptAutoIds.push(cid);
      transcriptEvidence[cid] = evidence;
    } else if (mode === 'SUGGEST_CONFIRM') {
      transcriptConfirmItems[cid] = { criterionId: cid, evidenceText: evidence };
    }
  });

  // Check active-cycle application first
  const existingApp = applications.find(function (a) {
    return a &&
      String(a.Cycle_ID || '').trim() === activeCycleId &&
      String(a.Student_Email || '').trim().toLowerCase() === email;
  }) || null;

  if (existingApp) {
    const savedIds = applicationEligibility
      .filter(function (e) { return e && String(e.Application_ID) === String(existingApp.Application_ID); })
      .map(function (e) { return String(e.Criterion_ID || '').trim(); })
      .filter(Boolean);
    return {
      source: 'EXISTING_APP',
      existingApp: existingApp,
      selectedCriteriaIds: Array.from(new Set(savedIds)),
      hasPrefilledCriteria: false,
      priorPrefill: null,
      provenanceById: {},
      transcriptConfirmItems: transcriptConfirmItems
    };
  }

  // Q2: Find most recent prior SUBMITTED application for this student
  const priorSubmitted = applications.filter(function (a) {
    return a &&
      String(a.Student_Email || '').trim().toLowerCase() === email &&
      String(a.Cycle_ID || '').trim() !== activeCycleId &&
      String(a.Status || '').trim().toUpperCase() === 'SUBMITTED';
  }).sort(function (a, b) {
    const cCmp = String(b.Cycle_ID || '').localeCompare(String(a.Cycle_ID || ''));
    if (cCmp !== 0) return cCmp;
    const tA = new Date(a.Submitted_At || a.Updated_At || 0).getTime() || 0;
    const tB = new Date(b.Submitted_At || b.Updated_At || 0).getTime() || 0;
    return tB - tA;
  });

  const priorApp = priorSubmitted.length ? priorSubmitted[0] : null;
  const carriedIds = [];
  const modifiedCarriedIds = [];
  const modifiedDetails = {};
  const retiredItems = [];
  let priorProfile = null;

  if (priorApp) {
    const priorSubMs = new Date(priorApp.Submitted_At || priorApp.Updated_At || 0).getTime() || 0;
    const priorRows = applicationEligibility.filter(function (e) {
      return e && String(e.Application_ID) === String(priorApp.Application_ID);
    });
    const seenPrior = new Set();
    priorRows.forEach(function (pr) {
      const cid = String(pr.Criterion_ID || '').trim();
      if (!cid || seenPrior.has(cid)) return;
      seenPrior.add(cid);
      const active = activeCritMap[cid];
      const catRow = catalogById[cid];
      if (!active || (catRow && String(catRow.Active).toUpperCase() === 'FALSE')) {
        retiredItems.push({
          criterionId: cid,
          subfield: String(pr.Subfield || '').trim(),
          priorLabel: String(pr.Rendered_Label || cid).trim()
        });
        return;
      }
      const priorLabel = String(pr.Rendered_Label || '').trim();
      const currentLabel = String(active.renderedLabel || (catRow && catRow.Rendered_Label) || '').trim();
      const catUpdatedMs = catRow && catRow.Updated_At ? (new Date(catRow.Updated_At).getTime() || 0) : 0;
      const labelChanged = Boolean(priorLabel && currentLabel && priorLabel !== currentLabel);
      const updatedAfterSubmit = Boolean(priorSubMs && catUpdatedMs && catUpdatedMs > priorSubMs);
      if (labelChanged || updatedAfterSubmit) {
        modifiedCarriedIds.push(cid);
        modifiedDetails[cid] = { priorLabel: priorLabel, currentLabel: currentLabel };
      } else {
        carriedIds.push(cid);
      }
    });

    priorProfile = {
      program: String(priorApp.Program || '').trim(),
      subfield: String(priorApp.Subfield || '').trim(),
      seniority: String(priorApp.Seniority || '').trim(),
      teachingUwStatus: String(priorApp.Teaching_UW_Status || '').trim(),
      additionalDetails: String(priorApp.Additional_Details || '').trim()
    };
  }

  // Prior TA History matching against active criteria
  const taCourseByKey = {};
  priorHistory.forEach(function (h) {
    const code = String((h && (h.courseCode || h.Course_Code)) || '').trim();
    const q = String((h && (h.quarter || h.Quarter)) || '').trim();
    const k = normSimpleCourseKey_(code);
    if (k && !taCourseByKey[k]) {
      taCourseByKey[k] = q ? (code + ' (' + q + ')') : code;
    }
  });

  const priorTaCriteriaIds = [];
  const priorTaEvidence = {};
  Object.keys(activeCritMap).forEach(function (cid) {
    const catRow = catalogById[cid] || { Criterion_ID: cid };
    const expectedCodes = extractPriorTaMatchCourses_(catRow);
    for (let i = 0; i < expectedCodes.length; i++) {
      if (taCourseByKey[expectedCodes[i]]) {
        priorTaCriteriaIds.push(cid);
        priorTaEvidence[cid] = taCourseByKey[expectedCodes[i]];
        break;
      }
    }
  });

  // Union & Provenance with strict priority: TRANSCRIPT > PRIOR_TA > PRIOR_CYCLE
  const unionSet = new Set();
  const provenanceById = {};
  const sourceCycleLabel = priorApp ? String(priorApp.Cycle_ID || '').trim() : '';

  function addSource(cid, sourceType, badgeText, evidenceText, needsVerify, priorLabel) {
    if (!activeCritMap[cid]) return;
    unionSet.add(cid);
    if (!provenanceById[cid]) {
      provenanceById[cid] = {
        primarySource: sourceType,
        sources: [sourceType],
        badgeText: badgeText,
        evidenceText: evidenceText || '',
        needsVerify: Boolean(needsVerify),
        priorLabel: priorLabel || ''
      };
    } else {
      if (provenanceById[cid].sources.indexOf(sourceType) === -1) {
        provenanceById[cid].sources.push(sourceType);
      }
      if (needsVerify) {
        provenanceById[cid].needsVerify = true;
        if (priorLabel && !provenanceById[cid].priorLabel) {
          provenanceById[cid].priorLabel = priorLabel;
        }
      }
    }
  }

  transcriptAutoIds.forEach(function (cid) {
    const ev = transcriptEvidence[cid] || '';
    addSource(cid, 'TRANSCRIPT', ev ? ('Verified from UW transcript: ' + ev) : 'Verified from UW transcript', ev, false, '');
  });
  priorTaCriteriaIds.forEach(function (cid) {
    const ev = priorTaEvidence[cid] || '';
    addSource(cid, 'PRIOR_TA', ev ? ('From Prior TA History: ' + ev) : 'From Prior TA History', ev, false, '');
  });
  carriedIds.forEach(function (cid) {
    addSource(cid, 'PRIOR_CYCLE', 'Carried over from ' + sourceCycleLabel, '', false, '');
  });
  modifiedCarriedIds.forEach(function (cid) {
    const det = modifiedDetails[cid] || {};
    addSource(
      cid,
      'PRIOR_CYCLE',
      'Carried over from ' + sourceCycleLabel + ' · Wording updated — please verify',
      '',
      true,
      det.priorLabel || ''
    );
  });

  const selectedIds = Array.from(unionSet);
  const priorPrefill = priorApp ? {
    sourceCycleId: sourceCycleLabel,
    sourceAppId: String(priorApp.Application_ID || ''),
    carriedIds: carriedIds,
    modifiedCarriedIds: modifiedCarriedIds,
    modifiedDetails: modifiedDetails,
    retiredItems: retiredItems,
    profile: priorProfile
  } : null;

  return {
    source: selectedIds.length ? 'PREFILLED' : 'FRESH',
    existingApp: null,
    selectedCriteriaIds: selectedIds,
    hasPrefilledCriteria: selectedIds.length > 0 || Object.keys(transcriptConfirmItems).length > 0 || retiredItems.length > 0,
    priorPrefill: priorPrefill,
    provenanceById: provenanceById,
    transcriptConfirmItems: transcriptConfirmItems,
    counts: {
      transcriptAuto: transcriptAutoIds.length,
      transcriptConfirm: Object.keys(transcriptConfirmItems).length,
      priorTa: priorTaCriteriaIds.length,
      carriedUnchanged: carriedIds.length,
      carriedModified: modifiedCarriedIds.length,
      retired: retiredItems.length
    }
  };
}

/**
 * Normalizes both flat Student_Transcript_Prefill row arrays and nested
 * bookmarklet payloads ({ email, matchedCriteria: [...] }) into canonical rows.
 */
function normalizeTranscriptPrefillInput_(input, syncedAtIso) {
  const now = syncedAtIso || new Date().toISOString();
  const out = [];
  const touchedEmails = new Set();

  (input || []).forEach(function (item) {
    if (!item || typeof item !== 'object') return;
    const email = String(item.Student_Email || item.email || '').trim().toLowerCase();
    if (!email) return;
    const itemMygradId = String(item.MyGrad_ID || item.mygradId || item.StudentID || '').trim();

    if (Array.isArray(item.matchedCriteria)) {
      touchedEmails.add(email);
      item.matchedCriteria.forEach(function (mc) {
        if (!mc) return;
        const cid = String(mc.Criterion_ID || mc.criterionId || '').trim();
        if (!cid) return;
        const mode = String(mc.Prefill_Mode || mc.prefillMode || 'AUTO_CHECK').trim().toUpperCase();
        if (mode !== 'AUTO_CHECK' && mode !== 'SUGGEST_CONFIRM') return;
        out.push({
          Student_Email: email,
          Criterion_ID: cid,
          Prefill_Mode: mode,
          Evidence_Text: String(mc.Evidence_Text || mc.evidenceText || '').trim(),
          Synced_At: String(mc.Synced_At || item.Synced_At || now),
          MyGrad_ID: String(mc.MyGrad_ID || mc.mygradId || itemMygradId || '').trim()
        });
      });
      return;
    }

    const cid = String(item.Criterion_ID || item.criterionId || '').trim();
    if (!cid) return;
    touchedEmails.add(email);
    const mode = String(item.Prefill_Mode || item.prefillMode || 'AUTO_CHECK').trim().toUpperCase();
    if (mode !== 'AUTO_CHECK' && mode !== 'SUGGEST_CONFIRM') return;
    out.push({
      Student_Email: email,
      Criterion_ID: cid,
      Prefill_Mode: mode,
      Evidence_Text: String(item.Evidence_Text || item.evidenceText || '').trim(),
      Synced_At: String(item.Synced_At || now),
      MyGrad_ID: itemMygradId
    });
  });

  // Deduplicate by (Student_Email, Criterion_ID), keeping latest
  const dedupMap = {};
  out.forEach(function (r) {
    dedupMap[r.Student_Email + '|' + r.Criterion_ID] = r;
  });

  return {
    rows: Object.keys(dedupMap).map(function (k) { return dedupMap[k]; }),
    touchedEmails: Array.from(touchedEmails)
  };
}

/**
 * Q1: Admin-gated batch writer storing derived transcript eligibility matches
 * (zero numeric grades) into `Student_Transcript_Prefill`.
 */
function saveTranscriptPrefillBatch(rows) {
  const actor = assertAdmin_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    throw new Error('Another transcript pre-fill import is in progress. Please retry in a few seconds.');
  }
  try {
    const now = new Date().toISOString();
    const normalized = normalizeTranscriptPrefillInput_(rows, now);
    const tabName = (CONFIG.TABS && CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL) || 'Student_Transcript_Prefill';
    const tab = getTab_(tabName);
    const headers = (SHEET_SCHEMAS_ && SHEET_SCHEMAS_.Student_Transcript_Prefill) ||
      ['Student_Email', 'Criterion_ID', 'Prefill_Mode', 'Evidence_Text', 'Synced_At', 'MyGrad_ID'];

    const existing = readTabObjects_(tabName);
    const touchedSet = new Set(normalized.touchedEmails);
    const kept = existing.filter(function (r) {
      const cid = String(r.Criterion_ID || '').trim();
      const mode = String(r.Prefill_Mode || '').trim().toUpperCase();
      if (cid === '__MYGRAD_SNAPSHOT__' || mode === 'MYGRAD_SNAPSHOT') return true;
      return !touchedSet.has(String(r.Student_Email || '').trim().toLowerCase());
    });
    const combined = kept.concat(normalized.rows);

    if (tab.getLastRow() > 1) {
      tab.getRange(2, 1, tab.getLastRow() - 1, headers.length).clearContent();
    }
    if (combined.length) {
      tab.getRange(2, 1, combined.length, headers.length).setValues(
        combined.map(function (r) {
          return headers.map(function (h) { return r[h] !== undefined && r[h] !== null ? r[h] : ''; });
        })
      );
    }
    SpreadsheetApp.flush();

    logAudit_('SAVE_TRANSCRIPT_PREFILL', 'Student_Transcript_Prefill', tabName, '', normalized.rows.length + ' rows', {
      studentsUpdated: normalized.touchedEmails.length,
      actor: actor
    });

    return {
      success: true,
      studentsUpdated: normalized.touchedEmails.length,
      rowsWritten: normalized.rows.length,
      syncedAt: now
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Wave E1: Normalizes fast 2-second MyGrad ID payloads (array of student objects,
 * flat CSV rows, or `{ students, rows }` wrapper) into deduplicated email -> mygradId entries.
 */
function normalizeMyGradIdRows_(studentsOrRows, syncedAtIso) {
  const now = syncedAtIso || new Date().toISOString();
  let list = [];
  if (Array.isArray(studentsOrRows)) {
    list = studentsOrRows;
  } else if (studentsOrRows && typeof studentsOrRows === 'object') {
    list = Array.isArray(studentsOrRows.students)
      ? studentsOrRows.students
      : (Array.isArray(studentsOrRows.rows) ? studentsOrRows.rows : []);
  }

  const byEmail = {};
  const nameByEmail = {};
  list.forEach(function (item) {
    if (!item || typeof item !== 'object') return;
    const email = String(item.Student_Email || item.Email || item.email || '').trim().toLowerCase();
    const mygradId = String(item.MyGrad_ID || item.mygradId || item.StudentID || item.SystemKey || '').trim();
    if (!email || !mygradId) return;
    byEmail[email] = mygradId;
    const nm = String(item.Name || item.name || item.Student_Name || '').trim();
    if (nm) nameByEmail[email] = nm;
  });

  const entries = Object.keys(byEmail).map(function (em) {
    return {
      email: em,
      mygradId: byEmail[em],
      name: nameByEmail[em] || ''
    };
  });

  return { entries: entries, byEmail: byEmail, syncedAt: now };
}

/**
 * Wave E1: Admin-gated fast writer storing MyGrad_IDs in `Student_Transcript_Prefill`.
 * Updates `MyGrad_ID` on all existing rows for each matched student, and inserts
 * a lightweight sentinel row (`Criterion_ID = '__MYGRAD_ID__'`, `Prefill_Mode = 'ID_ONLY'`)
 * when a student has no criteria rows yet.
 */
function saveMyGradIdsBatch(studentsOrRows) {
  const actor = assertAdmin_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    throw new Error('Another MyGrad ID sync is in progress. Please retry in a few seconds.');
  }
  try {
    const now = new Date().toISOString();
    const normalized = normalizeMyGradIdRows_(studentsOrRows, now);
    const tabName = (CONFIG.TABS && CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL) || 'Student_Transcript_Prefill';
    const tab = getTab_(tabName);
    const headers = (SHEET_SCHEMAS_ && SHEET_SCHEMAS_.Student_Transcript_Prefill) ||
      ['Student_Email', 'Criterion_ID', 'Prefill_Mode', 'Evidence_Text', 'Synced_At', 'MyGrad_ID'];

    const existing = readTabObjects_(tabName);
    const seenEmails = new Set();
    let rowsUpdated = 0;

    const updatedRows = existing.map(function (r) {
      const em = String(r.Student_Email || '').trim().toLowerCase();
      if (em && normalized.byEmail[em]) {
        seenEmails.add(em);
        if (String(r.MyGrad_ID || '').trim() !== normalized.byEmail[em]) rowsUpdated++;
        return Object.assign({}, r, { MyGrad_ID: normalized.byEmail[em] });
      }
      return r;
    });

    let rowsCreated = 0;
    normalized.entries.forEach(function (entry) {
      if (seenEmails.has(entry.email)) return;
      updatedRows.push({
        Student_Email: entry.email,
        Criterion_ID: MYGRAD_ID_SENTINEL_,
        Prefill_Mode: 'ID_ONLY',
        Evidence_Text: entry.name ? ('MyGrad ID sync: ' + entry.name) : 'MyGrad ID sync',
        Synced_At: now,
        MyGrad_ID: entry.mygradId
      });
      rowsCreated++;
    });

    if (tab.getLastRow() > 1) {
      tab.getRange(2, 1, tab.getLastRow() - 1, headers.length).clearContent();
    }
    if (updatedRows.length) {
      tab.getRange(2, 1, updatedRows.length, headers.length).setValues(
        updatedRows.map(function (r) {
          return headers.map(function (h) { return r[h] !== undefined && r[h] !== null ? r[h] : ''; });
        })
      );
    }
    SpreadsheetApp.flush();

    logAudit_('SAVE_MYGRAD_IDS', 'Student_Transcript_Prefill', tabName, '', normalized.entries.length + ' IDs', {
      studentsUpdated: normalized.entries.length,
      rowsUpdated: rowsUpdated,
      rowsCreated: rowsCreated,
      actor: actor
    });

    return {
      success: true,
      studentsUpdated: normalized.entries.length,
      idsSaved: normalized.entries.length,
      rowsUpdated: rowsUpdated,
      rowsCreated: rowsCreated,
      syncedAt: now
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Wave E1: Builds `{ [emailLower]: { mygradId, detailUrl, transcriptUrl } }`
 * from Student_Transcript_Prefill (incl. ID_ONLY sentinels), Incoming_Students,
 * and Graduate Review Students. Never fabricates links when mygradId is absent.
 */
function buildMyGradLinksMap_(prefillRows, incomingRows, gradStudentsRows) {
  const map = {};
  function register(emailRaw, idRaw) {
    const em = String(emailRaw || '').trim().toLowerCase();
    const id = String(idRaw || '').trim();
    if (!em || !id || map[em]) return;
    map[em] = {
      mygradId: id,
      detailUrl: MYGRAD_DETAIL_BASE_URL_ + encodeURIComponent(id),
      transcriptUrl: MYGRAD_TRANSCRIPT_BASE_URL_ + encodeURIComponent(id)
    };
  }
  (prefillRows || []).forEach(function (r) {
    if (r) register(r.Student_Email || r.email, r.MyGrad_ID || r.mygradId);
  });
  (incomingRows || []).forEach(function (r) {
    if (r) register(r.Email_Or_Pending_ID || r.Student_Email || r.email, r.MyGrad_ID || r.mygradId);
  });
  (gradStudentsRows || []).forEach(function (r) {
    if (r) register(r.Email || r.Student_Email || r.email, r.MyGrad_ID || r.StudentID || r.SystemKey);
  });
  return map;
}

/**
 * Pure helper (Wave AJ1): resolves which cycle ?view=apply serves.
 * Regular students always receive Settings.ACTIVE_CYCLE_ID; admins opening
 * ?view=apply&cycle=<cycleId> from Launch preview that exact requested cycle.
 */
function resolveApplicationTargetCycle_(requestedCycleId, isAdmin, settings, allCycles) {
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const activePortalCycleId = String(s.ACTIVE_CYCLE_ID || (typeof CONFIG !== 'undefined' ? CONFIG.ACTIVE_CYCLE_ID : '') || '2027-28').trim();
  const rows = Array.isArray(allCycles) ? allCycles : [];
  const req = isAdmin ? String(requestedCycleId || '').trim() : '';
  let targetCycleId = activePortalCycleId;
  if (req) {
    if (typeof resolveExistingOrPromotedCycleId_ === 'function') {
      const resolved = resolveExistingOrPromotedCycleId_(req, rows, activePortalCycleId);
      targetCycleId = String((resolved && resolved.cycleId) || req).trim();
    } else {
      targetCycleId = req;
    }
  }
  const targetLower = targetCycleId.toLowerCase();
  const matches = rows.filter(function (c) {
    return c && String(c.Cycle_ID || '').trim().toLowerCase() === targetLower;
  });
  let cycle = matches.length ? matches[matches.length - 1] : null;
  if (!cycle) {
    const ym = targetCycleId.match(/^(\d{4})-(\d{2})/);
    const sy2 = ym ? ym[1].slice(-2) : '27';
    const ey2 = ym ? ym[2] : '28';
    cycle = {
      Cycle_ID: targetCycleId,
      Status: /-DRYRUN$/i.test(targetCycleId) ? 'DRY_RUN' : 'DRAFT',
      Quarter_AU: 'AUT' + sy2,
      Quarter_WI: 'WIN' + ey2,
      Quarter_SP: 'SPR' + ey2,
      Contract_Start_AU: '16 Sep ' + sy2,
      Contract_Start_WI: '16 Dec ' + sy2,
      Contract_Start_SP: '16 Mar ' + ey2,
      Faculty_Review_Open: '',
      Faculty_Review_Due: '',
      App_Open_Date: '',
      App_Due_Date: ''
    };
  }
  const canonicalCycleId = String(cycle.Cycle_ID || targetCycleId).trim();
  const isCyclePreview = Boolean(isAdmin && activePortalCycleId && canonicalCycleId.toLowerCase() !== activePortalCycleId.toLowerCase());
  return {
    cycle: cycle,
    activePortalCycleId: activePortalCycleId,
    isCyclePreview: isCyclePreview
  };
}

function computeSubmissionLateInfo_(submittedAt, dueDate) {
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
  const isLate = isLateFn ? isLateFn(submittedAt, dueDate) : false;
  if (!isLate) return { isLate: false, submittedLateLabel: '' };
  const isoDay = isoFn ? isoFn(submittedAt) : String(submittedAt || '').slice(0, 10);
  const shortDate = shortFn ? shortFn(isoDay) : isoDay;
  return {
    isLate: true,
    submittedLateLabel: shortDate ? ('Submitted late on ' + shortDate) : 'Submitted late'
  };
}

function getStudentApplicationData(requestedCycleId, previewAsEmail) {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    if (typeof uwTimingStart_ === 'function') uwTimingStart_();
    const markStep = typeof uwTimingMark_ === 'function' ? uwTimingMark_ : function () {};
    const callerEmail = assertUwUser_();
    const isAdmin = typeof isAdminEmail_ === 'function' ? isAdminEmail_(callerEmail) : false;
    const preview = (previewAsEmail && isAdmin && typeof resolveStaffPreviewAs_ === 'function')
      ? resolveStaffPreviewAs_(previewAsEmail, callerEmail, 'apply')
      : { active: false, effectiveEmail: callerEmail, previewBy: '' };
    const email = preview.active ? preview.effectiveEmail : callerEmail;
    const settings = getSettings_();
    if (typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(null, [
        CONFIG.TABS.CYCLES,
        CONFIG.TABS.COURSES,
        CONFIG.TABS.CRITERIA_CATALOG,
        CONFIG.TABS.COURSE_CRITERIA_MAP,
        CONFIG.TABS.STUDENT_TA_HISTORY,
        CONFIG.TABS.APPLICATIONS,
        CONFIG.TABS.APPLICATION_ELIGIBILITY,
        CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL,
        CONFIG.TABS.STUDENT_FUNDING_LEDGER,
        CONFIG.TABS.INCOMING_STUDENTS
      ], { label: 'Master batchGet (Apply)' });
    }
    markStep('Master preload');
    let allCycles = [];
    try { allCycles = readTabObjects_(CONFIG.TABS.CYCLES); } catch (e) {}
    const targetInfo = resolveApplicationTargetCycle_(requestedCycleId, isAdmin, settings, allCycles);
    const cycle = targetInfo.cycle || getActiveCycleRow_();
    // Wave AX Part 1: Student application form only needs Part II courses/criteria/links (no DocumentApp.openById or Cycle_Snapshots).
    const ase = typeof buildAsePart2Data_ === 'function'
      ? buildAsePart2Data_(settings)
      : buildAseDocumentPayload_(cycle.Cycle_ID);

    // Exclude Summer-only courses from academic-year eligibility display
    const nonSummerCourses = {};
    ase.courses.forEach(function (c) {
      if (!c.summerOnly) nonSummerCourses[c.courseCode] = c;
    });

    // Pre-filled prior TA history from Student_TA_History
    const priorHistory = readTabObjects_(CONFIG.TABS.STUDENT_TA_HISTORY).filter(function (h) {
      return String(h.Student_Email || '').trim().toLowerCase() === email;
    }).map(function (h) {
      return { quarter: h.Quarter, courseCode: h.Course_Code, source: h.Source || 'Department Record' };
    });

    const allApps = readTabObjects_(CONFIG.TABS.APPLICATIONS);
    const allElig = readTabObjects_(CONFIG.TABS.APPLICATION_ELIGIBILITY);
    const catalogRows = Array.isArray(ase.catalogRows)
      ? ase.catalogRows
      : readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG);

    let transcriptPrefillRows = [];
    try {
      const prefillTab = (CONFIG.TABS && CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL) || 'Student_Transcript_Prefill';
      transcriptPrefillRows = readTabObjects_(prefillTab).filter(function (r) {
        return String(r.Student_Email || '').trim().toLowerCase() === email;
      });
    } catch (e) {}

    const resolved = resolveApplicationCriteriaPrefill_({
      email: email,
      activeCycleId: cycle.Cycle_ID,
      applications: allApps,
      applicationEligibility: allElig,
      catalogRows: catalogRows,
      criteriaBySubfield: ase.criteriaBySubfield,
      transcriptPrefillRows: transcriptPrefillRows,
      priorHistory: priorHistory
    });

    const rosterProfile = lookupStudentFromGradReview_(email, cycle.Cycle_ID);

    let ledgerRows = [];
    try {
      const ledgerTab = (CONFIG.TABS && CONFIG.TABS.STUDENT_FUNDING_LEDGER) || 'Student_Funding_Ledger';
      ledgerRows = readTabObjects_(ledgerTab);
    } catch (e) {}
    const incomingHintRow = rosterProfile && rosterProfile._source === 'INCOMING_STUDENTS' ? rosterProfile : null;
    const verifiedFunding = resolveVerifiedFundingForStudent_(email, cycle.Cycle_ID, ledgerRows, incomingHintRow);

    const appDueDate = String((cycle && cycle.App_Due_Date) || '').trim();
    const appDueDateLabel = typeof formatShortDateLabel_ === 'function'
      ? formatShortDateLabel_(appDueDate)
      : appDueDate;
    const existingIsSubmitted = Boolean(resolved.existingApp && String(resolved.existingApp.Status || '').trim().toUpperCase() === 'SUBMITTED');
    const lateInfo = existingIsSubmitted
      ? computeSubmissionLateInfo_(resolved.existingApp.Submitted_At, appDueDate)
      : { isLate: false, submittedLateLabel: '' };

    return {
      viewerEmail: email,
      isAdmin: preview.active ? false : isAdmin,
      isStaffPreview: preview.active,
      previewedBy: preview.active ? callerEmail : '',
      appUrl: getAppUrl_(),
      cycle: cycle,
      activePortalCycleId: targetInfo.activePortalCycleId,
      isCyclePreview: targetInfo.isCyclePreview,
      rosterProfile: rosterProfile,
      priorHistory: priorHistory,
      criteriaBySubfield: ase.criteriaBySubfield,
      coursesIndex: nonSummerCourses,
      existingApp: resolved.existingApp,
      isLate: lateInfo.isLate,
      submittedLateLabel: lateInfo.submittedLateLabel,
      appDueDate: appDueDate,
      appDueDateLabel: appDueDateLabel,
      selectedCriteriaIds: resolved.selectedCriteriaIds,
      hasPrefilledCriteria: resolved.hasPrefilledCriteria,
      priorPrefill: resolved.priorPrefill,
      provenanceById: resolved.provenanceById,
      transcriptConfirmItems: resolved.transcriptConfirmItems,
      verifiedFunding: verifiedFunding,
      links: ase.links,
      timing: isAdmin && typeof uwTimingReport_ === 'function' ? uwTimingReport_() : null
    };
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

const ALLOWED_UPLOAD_DOCS_ = {
  exts: { pdf: true, docx: true, doc: true },
  mimes: {
    'application/pdf': true,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': true,
    'application/msword': true,
    'application/octet-stream': true
  }
};
const ALLOWED_UPLOAD_TIMESHEET_EXTRA_ = {
  exts: { xlsx: true, xls: true, csv: true },
  mimes: {
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': true,
    'application/vnd.ms-excel': true,
    'text/csv': true,
    'text/plain': true
  }
};
const BLOCKED_UPLOAD_EXTS_ = {
  html: true, htm: true, js: true, mjs: true, cjs: true, exe: true, svg: true,
  sh: true, bat: true, cmd: true, php: true, xml: true, xhtml: true, msi: true, dll: true
};

function validateUploadedFile_(fileObj, folderName) {
  if (!fileObj || !fileObj.name) {
    return { ok: false, error: 'Missing uploaded file name.' };
  }
  const rawName = String(fileObj.name || '').trim();
  const dotIdx = rawName.lastIndexOf('.');
  const ext = dotIdx !== -1 ? rawName.slice(dotIdx + 1).toLowerCase().trim() : '';
  const mime = String(fileObj.mimeType || '').split(';')[0].trim().toLowerCase();

  if (!ext || BLOCKED_UPLOAD_EXTS_[ext]) {
    return { ok: false, error: 'Unsupported or disallowed file type (.' + (ext || 'unknown') + '). Only PDF or Word (.pdf, .docx, .doc) files are allowed.' };
  }
  if (/^(text\/html|application\/javascript|text\/javascript|image\/svg\+xml|application\/x-msdownload|application\/x-sh)/i.test(mime)) {
    return { ok: false, error: 'Disallowed MIME type (' + mime + '). Only PDF or Word (.pdf, .docx, .doc) files are allowed.' };
  }

  const isTimesheetFolder = String(folderName || '').trim() === 'Mid_Quarter_Timesheets';
  const extAllowed = Boolean(ALLOWED_UPLOAD_DOCS_.exts[ext] || (isTimesheetFolder && ALLOWED_UPLOAD_TIMESHEET_EXTRA_.exts[ext]));
  if (!extAllowed) {
    return {
      ok: false,
      error: isTimesheetFolder
        ? 'Unsupported timesheet file type (.' + ext + '). Please upload a PDF, Word, Excel, or CSV file.'
        : 'Unsupported file type (.' + ext + '). Please upload a PDF or Word (.pdf, .docx, .doc) file.'
    };
  }
  if (mime && !ALLOWED_UPLOAD_DOCS_.mimes[mime] && !(isTimesheetFolder && ALLOWED_UPLOAD_TIMESHEET_EXTRA_.mimes[mime])) {
    return { ok: false, error: 'Unsupported MIME type (' + mime + ') for file "' + rawName + '".' };
  }
  return { ok: true, ext: ext, mimeType: mime || (ext === 'pdf' ? 'application/pdf' : 'application/octet-stream') };
}

function recordUploadReceipt_(ownerEmail, fileId) {
  const em = String(ownerEmail || '').trim().toLowerCase();
  const fid = String(fileId || '').trim();
  if (!em || !fid) return;
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      CacheService.getScriptCache().put('UPLOAD_RCPT_' + fid, em, 21600);
    }
  } catch (e) {}
}

function isUploadReceiptValidForUser_(ownerEmail, fileId) {
  const em = String(ownerEmail || '').trim().toLowerCase();
  const fid = String(fileId || '').trim();
  if (!em || !fid) return false;
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cached = CacheService.getScriptCache().get('UPLOAD_RCPT_' + fid);
      if (cached && String(cached).trim().toLowerCase() === em) return true;
    }
  } catch (e) {}
  return false;
}

function resolveTrustedApplicationFileId_(clientFileId, existingFileId, isReceiptValid, isAdmin) {
  const cid = String(clientFileId || '').trim();
  const eid = String(existingFileId || '').trim();
  if (!cid) return eid;
  if (eid && cid === eid) return cid;
  if (isReceiptValid || isAdmin) return cid;
  return eid;
}

function saveUploadedBlob_(folderName, filePrefix, fileObj) {
  if (!fileObj || !fileObj.data || !fileObj.name) return '';
  const check = validateUploadedFile_(fileObj, folderName);
  if (!check.ok) {
    throw new Error(check.error);
  }
  const maxBytes = 10 * 1024 * 1024; // 10 MB cap
  const bytes = Utilities.base64Decode(fileObj.data);
  if (bytes.length > maxBytes) throw new Error('File "' + fileObj.name + '" exceeds the 10 MB upload limit.');
  const settings = getSettings_();
  const root = settings.ARCHIVE_FOLDER_ID ? DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID) : DriveApp.getRootFolder();
  const subIter = root.getFoldersByName(folderName);
  const folder = subIter.hasNext() ? subIter.next() : root.createFolder(folderName);
  const safeName = filePrefix + '_' + String(fileObj.name).replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = Utilities.newBlob(bytes, check.mimeType || 'application/pdf', safeName);
  const created = folder.createFile(blob);
  if (typeof uwSetDriveFilePrivate_ === 'function') uwSetDriveFilePrivate_(created);
  const createdId = created.getId();
  try {
    const activeEm = typeof getActiveUserEmail_ === 'function' ? getActiveUserEmail_() : '';
    if (activeEm) recordUploadReceipt_(activeEm, createdId);
  } catch (e) {}
  return createdId;
}

/**
 * Wave AJ3a: Pure validator requiring an offer letter with guaranteed funding
 * details whenever a student submits a final application claiming guaranteed
 * funding AND the department does not already have a funding offer letter on
 * file for that student in this cycle (via existingApp or Student_Funding_Ledger).
 */
function validateFundingLetterUploadRequirement_(payload, existingApp, verifiedFunding) {
  const p = payload || {};
  if (!p.submitFinal) return { ok: true, error: '' };
  const anyFunded = Boolean(p.selfFundedAU || p.selfFundedWI || p.selfFundedSP);
  if (!anyFunded) return { ok: true, error: '' };
  const hasLetterAlreadyOnFile = Boolean(
    String(p.fundingLetterFileId || '').trim() ||
    (p.uploads && p.uploads.fundingLetter) ||
    (existingApp && String(existingApp.Funding_Letter_File_ID || '').trim()) ||
    (verifiedFunding && (verifiedFunding.hasLetterOnFile || verifiedFunding.verified || String(verifiedFunding.archiveFileId || '').trim()))
  );
  if (!hasLetterAlreadyOnFile) {
    return {
      ok: false,
      error: 'Please upload your offer letter with details of your guaranteed funding (PDF or Word) in Section 4 before submitting.'
    };
  }
  return { ok: true, error: '' };
}

/**
 * Pure helper (Wave AJ5): builds the automatic warm-ochre confirmation email
 * sent to a graduate student right after submitting their TA application.
 */
function buildStudentApplicationConfirmationEmail_(opts) {
  const o = opts || {};
  const settings = o.settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const cycle = o.cycle || {};
  const cycleId = String(cycle.Cycle_ID || o.cycleId || '').trim() || '2027-28';
  const yearName = typeof uwShellYearName_ === 'function' ? uwShellYearName_(cycleId) : cycleId.replace(/-DRYRUN$/i, ' (test)');
  const rec = o.record || {};
  const isUpdate = Boolean(o.isUpdate);
  const preferredFirst = String(rec.Preferred_First || o.preferredFirst || '').trim();
  const rawName = String(rec.First_Name || o.firstName || rec.Student_Name || '').trim();
  const receiptGreeting = typeof taFormatGreeting_ === 'function'
    ? taFormatGreeting_(rawName, preferredFirst)
    : (preferredFirst || rawName ? ('Dear ' + (preferredFirst || rawName) + ',') : 'Hello,');
  const appId = String(rec.Application_ID || o.applicationId || '').trim();
  const appUrl = String(o.appUrl || settings.APP_URL || '').replace(/\/+$/, '');
  const applyLinkUrl = appUrl ? (appUrl + '?view=apply') : '';
  const dueDate = String(cycle.App_Due_Date || '').trim();

  const qAU = String(cycle.Quarter_AU || 'Autumn').trim();
  const qWI = String(cycle.Quarter_WI || 'Winter').trim();
  const qSP = String(cycle.Quarter_SP || 'Spring').trim();
  const availList = [
    String(rec.Avail_AU || '').toUpperCase() === 'YES' ? qAU : '',
    String(rec.Avail_WI || '').toUpperCase() === 'YES' ? qWI : '',
    String(rec.Avail_SP || '').toUpperCase() === 'YES' ? qSP : ''
  ].filter(Boolean);
  const fundedList = [
    String(rec.Self_Funded_AU || '').toUpperCase() === 'YES' ? qAU : '',
    String(rec.Self_Funded_WI || '').toUpperCase() === 'YES' ? qWI : '',
    String(rec.Self_Funded_SP || '').toUpperCase() === 'YES' ? qSP : ''
  ].filter(Boolean);

  const criteriaCount = Number(o.criteriaCount || 0);
  const priorTaCount = Number(rec.Prior_TA_Count || 0);
  const fileNotes = [];
  if (fundedList.length) {
    if (o.uploadedNewFundingLetter) fileNotes.push('guaranteed funding offer letter uploaded');
    else if (o.reusedVerifiedFunding || rec.Funding_Letter_File_ID) fileNotes.push('guaranteed funding offer letter on file');
  }
  if (rec.CV_File_ID) fileNotes.push('CV on file');
  const oeaCount = String(rec.OEA_File_IDs || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).length;
  if (oeaCount) fileNotes.push(oeaCount + ' OEA evaluation PDF(s) on file');

  const prefix = (settings && settings.EMAIL_PREFIX_ALLOC) || '[TA Allocation]';
  const subject = prefix + ' ' + (isUpdate ? 'Application Updated' : 'Application Received') +
    ' — ' + yearName + ' Graduate TA Application';

  const summaryBits = [
    'Program: ' + (rec.Program || 'Not specified'),
    'Seniority: ' + (rec.Seniority || 'Not specified'),
    'Available quarters: ' + (availList.length ? availList.join(', ') : 'None selected'),
    'Guaranteed funding quarters: ' + (fundedList.length ? fundedList.join(', ') : 'None'),
    'Prior TA quarters listed: ' + priorTaCount,
    'Eligibility criteria checked: ' + criteriaCount
  ];
  if (fileNotes.length) {
    summaryBits.push('Supporting documents: ' + fileNotes.join(', '));
  }

  const lateInfo = computeSubmissionLateInfo_(rec.Submitted_At || o.submittedAt, dueDate);
  const dueDateDisplay = (typeof formatShortDateLabel_ === 'function' && formatShortDateLabel_(dueDate)) || dueDate;
  const offersTargetRaw = String((cycle && cycle.Offers_Target_Date) || '').trim();
  const offersTargetDisplay = (typeof formatShortDateLabel_ === 'function' && formatShortDateLabel_(offersTargetRaw)) || '';
  const contractStartAuRaw = String((cycle && cycle.Contract_Start_AU) || '').trim();
  const contractStartAuDisplay = (typeof formatShortDateLabel_ === 'function' && formatShortDateLabel_(contractStartAuRaw)) || '';
  const lateDateIso = typeof formatIsoDateInSeattle_ === 'function'
    ? formatIsoDateInSeattle_(rec.Submitted_At || o.submittedAt)
    : String(rec.Submitted_At || o.submittedAt || '').slice(0, 10);
  const lateDateDisplay = (typeof formatShortDateLabel_ === 'function' && formatShortDateLabel_(lateDateIso)) || lateDateIso;

  const beforeParas = [
    epara_(
      et_('We have received your '),
      eb_(yearName + ' UW Anthropology Graduate TA Application'),
      et_(' (Reference ID: ' + appId + ').')
    )
  ];
  if (lateInfo.isLate) {
    beforeParas.push(
      epara_(
        eb_('Received late on ' + (lateDateDisplay || 'submission date')),
        et_(dueDateDisplay ? (' (after the ' + dueDateDisplay + ' deadline). Your application has been recorded for coordinator review.') : ' (after the application deadline). Your application has been recorded for coordinator review.')
      )
    );
  }
  const summaryHtmlLines = summaryBits.map(function (line) {
    const idx = line.indexOf(': ');
    if (idx === -1) return escapeEmailHtml_(line);
    return '<strong>' + escapeEmailHtml_(line.slice(0, idx + 1)) + '</strong> ' + escapeEmailHtml_(line.slice(idx + 2));
  }).join('<br>');
  beforeParas.push({
    html: '<strong>Submission summary</strong><br>' + summaryHtmlLines,
    text: 'Submission summary:\n' + summaryBits.map(function (line) { return '- ' + line; }).join('\n')
  });
  beforeParas.push(epara_(eb_('What happens next:')));

  const nextSteps = [
    epara_(
      et_('After the application deadline' + (dueDateDisplay ? (' (' + dueDateDisplay + ')') : '') + ', the Graduate Program Coordinator verifies guaranteed funding and academic standing.')
    ),
    epara_(
      et_('Applicants are matched to courses using the department\'s published TA eligibility guidelines.')
    ),
    epara_(
      et_('Annual TA appointment offers are emailed ' + (offersTargetDisplay ? ('around ' + offersTargetDisplay) : 'in late spring') + (contractStartAuDisplay ? (', ahead of Autumn contracts starting ' + contractStartAuDisplay) : '') + '.')
    )
  ];

  const editWindowText = lateInfo.isLate
    ? ('Your application was submitted after the ' + (dueDateDisplay || 'application') + ' deadline, and you can still review or update your details')
    : ('You can review or update your application anytime' + (dueDateDisplay ? (' before ' + dueDateDisplay) : ' before the application deadline'));
  const afterParas = [
    applyLinkUrl
      ? epara_(
          et_(editWindowText + ' at the '),
          el_('Graduate TA Application portal', applyLinkUrl),
          et_('.')
        )
      : epara_(et_(editWindowText + '.')),
    epara_(et_('If you notice anything that needs correction or have questions about guaranteed funding or course eligibility, simply reply to this email.'))
  ];

  const rendered = typeof renderTaAllocEmail_ === 'function'
    ? renderTaAllocEmail_({
        settings: settings,
        greeting: receiptGreeting,
        before: beforeParas,
        nextSteps: nextSteps,
        after: afterParas,
        signInNote: 'Sign in with your @uw.edu Google account when opening the application portal.',
        includeStudentProfileLink: true,
        referenceId: appId || ('APP-' + cycleId)
      })
    : {
        htmlBody: '<div style="border-top:3px solid #8A5A00"><p>' + receiptGreeting + '</p><p>We have received your ' + yearName + ' TA Application (' + appId + ').</p></div>',
        body: receiptGreeting + '\n\nWe have received your ' + yearName + ' TA Application (' + appId + ').\n\n' + summaryBits.join('\n'),
        senderName: (settings.GPC_NAME || 'Ben Marwick') + ', Graduate Program Coordinator (UW Anthropology)',
        replyTo: settings.GPC_EMAIL || 'bmarwick@uw.edu'
      };

  return {
    to: String(rec.Student_Email || o.email || '').trim().toLowerCase(),
    subject: subject,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo,
    cycle: cycle,
    cycleId: cycleId
  };
}

function checkStudentAppRateLimit_(email) {
  if (!email || typeof CacheService === 'undefined' || !CacheService || typeof CacheService.getScriptCache !== 'function') return;
  try {
    const cache = CacheService.getScriptCache();
    const key = 'uw_app_rl_' + String(email).toLowerCase().replace(/[^a-z0-9]/g, '_');
    const count = Number(cache.get(key) || '0') || 0;
    if (count >= 30) {
      throw new Error('Too many application saves in the past hour. Please wait a few minutes before saving again.');
    }
    cache.put(key, String(count + 1), 3600);
  } catch (err) {
    if (err && /Too many application saves/i.test(err.message)) throw err;
  }
}

function saveStudentApplication(rawPayload) {
  if (rawPayload && rawPayload.isStaffPreview) {
    throw new Error('Read-only preview mode — changes cannot be saved while previewing another user.');
  }
  const email = assertUwUser_();
  const isAdmin = typeof isAdminEmail_ === 'function' ? isAdminEmail_(email) : false;
  if (!isAdmin) checkStudentAppRateLimit_(email);
  const settings = getSettings_();
  let allCycles = [];
  try { allCycles = readTabObjects_(CONFIG.TABS.CYCLES); } catch (e) {}
  const inputPayload = rawPayload || {};
  const targetInfo = resolveApplicationTargetCycle_(inputPayload.cycleId, isAdmin, settings, allCycles);
  const cycle = targetInfo.cycle || getActiveCycleRow_();
  const isFinal = Boolean(inputPayload.submitFinal);
  const now = new Date().toISOString();

  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another application save is in progress. Please retry in a few seconds.');
  }
  try {
    // Check Student_Funding_Ledger for existing offer letter & verified funding for this cycle (Wave AJ3a)
    let verifiedFunding = null;
    try {
      const ledgerTab = (CONFIG.TABS && CONFIG.TABS.STUDENT_FUNDING_LEDGER) || 'Student_Funding_Ledger';
      verifiedFunding = resolveVerifiedFundingForStudent_(email, cycle.Cycle_ID, readTabObjects_(ledgerTab), null);
    } catch (e) {}

    const appTab = getTab_(CONFIG.TABS.APPLICATIONS);
    const liveAppLastCol = typeof appTab.getLastColumn === 'function' ? appTab.getLastColumn() : 0;
    const headers = (liveAppLastCol >= 1 && typeof appTab.getRange === 'function')
      ? appTab.getRange(1, 1, 1, liveAppLastCol).getValues()[0].map(function (h) { return String(h || '').trim(); })
      : SHEET_SCHEMAS_.Applications;
    const existing = readTabObjects_(CONFIG.TABS.APPLICATIONS).find(function (a) {
      return String(a.Cycle_ID) === String(cycle.Cycle_ID) &&
        String(a.Student_Email || '').trim().toLowerCase() === email;
    });

    const trustedFundingClientId = resolveTrustedApplicationFileId_(
      inputPayload.fundingLetterFileId,
      existing ? existing.Funding_Letter_File_ID : '',
      isUploadReceiptValidForUser_(email, inputPayload.fundingLetterFileId),
      isAdmin
    );
    const trustedCvClientId = resolveTrustedApplicationFileId_(
      inputPayload.cvFileId,
      existing ? existing.CV_File_ID : '',
      isUploadReceiptValidForUser_(email, inputPayload.cvFileId),
      isAdmin
    );
    const trustedTranscriptClientId = resolveTrustedApplicationFileId_(
      inputPayload.transcriptFileId,
      existing ? existing.Transcript_File_ID : '',
      isUploadReceiptValidForUser_(email, inputPayload.transcriptFileId),
      isAdmin
    );
    const payload = Object.assign({}, inputPayload, {
      fundingLetterFileId: trustedFundingClientId,
      cvFileId: trustedCvClientId,
      transcriptFileId: trustedTranscriptClientId
    });

    // Wave AP3: a submitted application is never demoted to DRAFT by a later save.
    // "Save changes" on a submitted application keeps it SUBMITTED, so it stays in the
    // ranking pool, and it must therefore pass the same checks as a first submission.
    const wasAlreadySubmitted = Boolean(existing && String(existing.Status || '').toUpperCase() === 'SUBMITTED');
    const willBeSubmitted = isFinal || wasAlreadySubmitted;

    if (willBeSubmitted) {
      if (!String(payload.firstName || '').trim() || !String(payload.lastName || '').trim()) {
        throw new Error('First and last name are required.');
      }
      if (!String(payload.program || '').trim()) {
        throw new Error('Please select your graduate program.');
      }
      const fundingReq = validateFundingLetterUploadRequirement_(payload, existing, verifiedFunding);
      if (!fundingReq.ok) {
        throw new Error(fundingReq.error);
      }
    }

    const appId = existing ? existing.Application_ID : ('APP-' + cycle.Cycle_ID + '-' + email.split('@')[0] + '-' + Math.floor(100 + Math.random() * 900));
    const uploads = payload.uploads || {};
    const filePrefix = cycle.Cycle_ID + '_' + email.split('@')[0];

    const uploadedNewFundingLetter = Boolean(uploads.fundingLetter);
    let fundingFileId = uploadedNewFundingLetter
      ? saveUploadedBlob_('Funding_Letters', filePrefix + '_Funding', uploads.fundingLetter)
      : trustedFundingClientId;
    if (!fundingFileId && verifiedFunding && verifiedFunding.archiveFileId && (payload.selfFundedAU || payload.selfFundedWI || payload.selfFundedSP)) {
      fundingFileId = verifiedFunding.archiveFileId;
    }

    const cvFileId = uploads.cv
      ? saveUploadedBlob_('CVs', filePrefix + '_CV', uploads.cv)
      : trustedCvClientId;

    const transcriptFileId = uploads.transcript
      ? saveUploadedBlob_('Transcripts', filePrefix + '_Transcript', uploads.transcript)
      : trustedTranscriptClientId;

    let oeaIds = existing ? String(existing.OEA_File_IDs || '') : '';
    if (uploads.oeaFiles && uploads.oeaFiles.length) {
      // Wave AW Part 3: Cap OEA file uploads per submission to prevent Drive/quota abuse.
      if (uploads.oeaFiles.length > 10) {
        throw new Error('You may upload at most 10 OEA evaluation files per submission.');
      }
      const saved = uploads.oeaFiles.map(function (f, i) {
        return saveUploadedBlob_('OEA_Evaluations', filePrefix + '_OEA_' + (i + 1), f);
      }).filter(Boolean);
      oeaIds = saved.join(',');
    }

    // Resolve funding verification fields when reusing ledger offer letter on file
    const selfAU = Boolean(payload.selfFundedAU);
    const selfWI = Boolean(payload.selfFundedWI);
    const selfSP = Boolean(payload.selfFundedSP);
    const anySelfFunded = selfAU || selfWI || selfSP;

    let fundingVerificationStatus = existing ? existing.Funding_Verification_Status : (anySelfFunded ? 'PENDING_OCR' : '');
    let verifiedAU = existing ? existing.Verified_Funded_AU : '';
    let verifiedWI = existing ? existing.Verified_Funded_WI : '';
    let verifiedSP = existing ? existing.Verified_Funded_SP : '';
    let parsedQuarters = existing ? existing.Funding_Letter_Parsed_Quarters : '';
    let parsedSnippet = existing ? existing.Funding_Letter_Snippet : '';

    if (uploadedNewFundingLetter) {
      fundingVerificationStatus = 'PENDING_OCR';
    } else if (verifiedFunding && verifiedFunding.verified && !existing) {
      const matchesLedger = (selfAU === verifiedFunding.fundedAU) &&
        (selfWI === verifiedFunding.fundedWI) &&
        (selfSP === verifiedFunding.fundedSP);
      fundingVerificationStatus = matchesLedger ? 'GPC_VERIFIED' : 'MISMATCH';
      verifiedAU = verifiedFunding.fundedAU ? 'YES' : 'NO';
      verifiedWI = verifiedFunding.fundedWI ? 'YES' : 'NO';
      verifiedSP = verifiedFunding.fundedSP ? 'YES' : 'NO';
      parsedQuarters = [
        verifiedFunding.fundedAU ? 'AU' : '',
        verifiedFunding.fundedWI ? 'WI' : '',
        verifiedFunding.fundedSP ? 'SP' : ''
      ].filter(Boolean).join(',');
      parsedSnippet = verifiedFunding.parsedExcerpt || ('Verified from Student_Funding_Ledger (' + verifiedFunding.ledgerId + ')');
    }

    const priorRows = (payload.priorTaRows || []).filter(function (r) { return r && (r.courseCode || r.quarter); });
    const record = {
      Application_ID: appId,
      Cycle_ID: cycle.Cycle_ID,
      Status: willBeSubmitted ? 'SUBMITTED' : 'DRAFT',
      Submitted_At: (existing && existing.Submitted_At) ? existing.Submitted_At : (willBeSubmitted ? now : ''),
      Updated_At: now,
      Student_Email: email,
      First_Name: String(payload.firstName || '').trim(),
      Last_Name: String(payload.lastName || '').trim(),
      Program: String(payload.program || '').trim(),
      Subfield: String(payload.subfield || '').trim(),
      Seniority: String(payload.seniority || '').trim(),
      Academic_Alert: payload.academicAlert ? 'YES' : 'NO',
      Teaching_UW_Status: String(payload.teachingUwStatus || '').trim(),
      Avail_AU: payload.availAU ? 'YES' : 'NO',
      Avail_WI: payload.availWI ? 'YES' : 'NO',
      Avail_SP: payload.availSP ? 'YES' : 'NO',
      Self_Funded_AU: selfAU ? 'YES' : 'NO',
      Self_Funded_WI: selfWI ? 'YES' : 'NO',
      Self_Funded_SP: selfSP ? 'YES' : 'NO',
      Funding_Letter_File_ID: fundingFileId,
      Funding_Letter_Parsed_Quarters: parsedQuarters,
      Funding_Letter_Snippet: parsedSnippet,
      Funding_Verification_Status: fundingVerificationStatus,
      Verified_Funded_AU: verifiedAU,
      Verified_Funded_WI: verifiedWI,
      Verified_Funded_SP: verifiedSP,
      Funding_Exception_Note: existing ? existing.Funding_Exception_Note : '',
      Prior_TA_Count: priorRows.length,
      Prior_TA_Courses_JSON: JSON.stringify(priorRows),
      Additional_Details: String(payload.additionalDetails || '').trim(),
      OEA_File_IDs: oeaIds,
      OEA_Mean_ACM: existing ? existing.OEA_Mean_ACM : '',
      OEA_Evals_JSON: existing ? (existing.OEA_Evals_JSON || '') : '',
      CV_File_ID: cvFileId,
      Transcript_File_ID: transcriptFileId
    };

    const cleanCell = typeof sanitizeSheetCell_ === 'function' ? sanitizeSheetCell_ : function (v) { return v; };
    if (existing) {
      appTab.getRange(existing._rowNumber, 1, 1, headers.length)
        .setValues([headers.map(function (h) {
          const val = record[h] !== undefined ? record[h] : (existing[h] !== undefined ? existing[h] : '');
          return cleanCell(val);
        })]);
    } else {
      appendTabObject_(CONFIG.TABS.APPLICATIONS, record);
    }

    // Replace Application_Eligibility rows for this caller's Application_ID only (preserving all other students & prior-cycle rows)
    const eligTab = getTab_(CONFIG.TABS.APPLICATION_ELIGIBILITY);
    const allElig = readTabObjects_(CONFIG.TABS.APPLICATION_ELIGIBILITY);
    const kept = allElig.filter(function (e) {
      return !(String(e.Application_ID) === String(appId) &&
        String(e.Student_Email || '').trim().toLowerCase() === email);
    });
    const catById = {};
    readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG).forEach(function (c) { catById[c.Criterion_ID] = c; });

    const newRows = (payload.selectedCriteriaIds || []).map(function (cid) {
      const cat = catById[cid] || {};
      return {
        Application_ID: appId,
        Cycle_ID: cycle.Cycle_ID,
        Student_Email: email,
        Criterion_ID: cid,
        Subfield: cat.Subfield || '',
        Rendered_Label: cat.Rendered_Label || ''
      };
    });
    const combined = kept.concat(newRows);
    // Wave AW Part 3: Write updated rows first, then trim ONLY trailing surplus rows (no full-tab wipe window).
    const oldLastRow = eligTab.getLastRow();
    if (combined.length) {
      eligTab.getRange(2, 1, combined.length, 6).setValues(
        combined.map(function (r) {
          return [
            cleanCell(r.Application_ID), cleanCell(r.Cycle_ID), cleanCell(r.Student_Email),
            cleanCell(r.Criterion_ID), cleanCell(r.Subfield), cleanCell(r.Rendered_Label)
          ];
        })
      );
    }
    const newLastRow = 1 + combined.length;
    if (oldLastRow > newLastRow) {
      eligTab.getRange(newLastRow + 1, 1, oldLastRow - newLastRow, 6).clearContent();
    }

    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();

    // Wave AJ5: Automatic warm-ochre confirmation email to student after final submission (best-effort; respects Safe Mode)
    let confirmationEmailSent = false;
    let confirmationEmailRedirected = false;
    let confirmationEmailError = '';
    if (isFinal && typeof sendFormattedTaEmail_ === 'function') {
      try {
        const mailParams = buildStudentApplicationConfirmationEmail_({
          settings: settings,
          cycle: cycle,
          record: record,
          email: email,
          isUpdate: wasAlreadySubmitted,
          criteriaCount: newRows.length,
          uploadedNewFundingLetter: uploadedNewFundingLetter,
          reusedVerifiedFunding: Boolean(!uploadedNewFundingLetter && verifiedFunding && (verifiedFunding.hasLetterOnFile || verifiedFunding.verified)),
          appUrl: typeof getAppUrl_ === 'function' ? getAppUrl_() : (settings.APP_URL || '')
        });
        const mailRes = sendFormattedTaEmail_(mailParams);
        confirmationEmailSent = true;
        confirmationEmailRedirected = Boolean(mailRes && mailRes.redirected);
        try {
          appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
            Timestamp: now,
            Template_Code: 'APPLICATION_CONFIRMATION',
            To_Email: (mailRes && mailRes.to) || email,
            CC_Email: (mailRes && mailRes.cc) || '',
            Subject: (mailRes && mailRes.subject) || mailParams.subject,
            Cycle_ID: cycle.Cycle_ID,
            Entity_ID: appId,
            Status: confirmationEmailRedirected ? 'SENT_SAFE_MODE' : 'SENT',
            Error_Message: ''
          });
        } catch (logErr) {}
      } catch (mailErr) {
        confirmationEmailError = mailErr && mailErr.message ? mailErr.message : String(mailErr);
      }
    }

    let auditAction = 'APPLICATION_DRAFT_SAVED';
    if (isFinal) {
      auditAction = 'APPLICATION_SUBMITTED';
    } else if (wasAlreadySubmitted) {
      auditAction = 'APPLICATION_UPDATED_AFTER_SUBMIT';
    }
    logAudit_(auditAction, 'Application', appId, existing ? existing.Status : '', record.Status, {
      cycleId: cycle.Cycle_ID,
      criteriaCount: newRows.length,
      priorTaCount: priorRows.length,
      prefillReviewed: Boolean(payload.prefillReviewed),
      reusedVerifiedFunding: Boolean(!uploadedNewFundingLetter && verifiedFunding && (verifiedFunding.hasLetterOnFile || verifiedFunding.verified)),
      confirmationEmailSent: confirmationEmailSent,
      confirmationEmailRedirected: confirmationEmailRedirected
    });

    const saveLateInfo = record.Status === 'SUBMITTED'
      ? computeSubmissionLateInfo_(record.Submitted_At, cycle.App_Due_Date)
      : { isLate: false, submittedLateLabel: '' };

    return {
      success: true,
      applicationId: appId,
      cycleId: cycle.Cycle_ID,
      status: record.Status,
      savedAt: now,
      submittedAt: record.Submitted_At,
      isLate: saveLateInfo.isLate,
      submittedLateLabel: saveLateInfo.submittedLateLabel,
      fundingLetterFileId: fundingFileId,
      cvFileId: cvFileId,
      oeaFileIds: oeaIds,
      confirmationEmailSent: confirmationEmailSent,
      confirmationEmailRedirected: confirmationEmailRedirected,
      confirmationEmailError: confirmationEmailError
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Wave C1: Attaches the latest structured Decline_Reason and Student_Note from
 * `Offers_History` onto declined `Assignments` rows without mutating originals.
 */
function attachDeclineReasonsToAssignments_(assignments, offersHistoryRows) {
  const byAssignmentId = {};
  const byCourseQEmail = {};

  (offersHistoryRows || []).forEach(function (o) {
    if (!o) return;
    if (String(o.Response_Status || '').trim().toUpperCase() !== 'DECLINED') return;
    const reason = String(o.Decline_Reason || '').trim();
    const note = String(o.Student_Note || '').trim();
    const info = {
      reason: reason,
      note: note,
      respondedAt: String(o.Responded_At || o.Offered_At || '')
    };
    const aid = String(o.Assignment_ID || '').trim();
    if (aid) byAssignmentId[aid] = info;
    const qKey = typeof normalizeQuarterKey_ === 'function'
      ? normalizeQuarterKey_(o.Quarter)
      : String(o.Quarter || '').trim().toUpperCase().slice(0, 2);
    const ck = [normSimpleCourseKey_(o.Course_Code), qKey, String(o.Student_Email || '').trim().toLowerCase()].join('|');
    byCourseQEmail[ck] = info;
  });

  return (assignments || []).map(function (a) {
    const st = String(a.Assignment_Status || '').trim().toUpperCase();
    if (st !== 'DECLINED') return a;
    const qKey = typeof normalizeQuarterKey_ === 'function'
      ? normalizeQuarterKey_(a.Quarter)
      : String(a.Quarter || '').trim().toUpperCase().slice(0, 2);
    const ck = [normSimpleCourseKey_(a.Course_Code), qKey, String(a.TA_Email || '').trim().toLowerCase()].join('|');
    const info = byAssignmentId[String(a.Assignment_ID || '').trim()] || byCourseQEmail[ck] || null;
    if (!info) return a;
    return Object.assign({}, a, {
      Decline_Reason: info.reason || '',
      Decline_Note: info.note || '',
      Declined_At: info.respondedAt || ''
    });
  });
}

/**
 * Wave AS item 3 (pure): adds the date the latest course notice was sent to each assignment,
 * read from the offers history the page load already has. A notice counts only when it went
 * to the person who holds the assignment now, so a reassigned slot does not show the earlier
 * person's date. Adds Notice_Sent_At and Notice_Type ('INITIAL' or 'CHANGE'); originals are not changed.
 */
function workbenchTimeText_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  return String(value == null ? '' : value).trim();
}

function attachNoticeSentToAssignments_(assignments, offersHistoryRows) {
  const latestByAssignmentAndPerson = {};
  (offersHistoryRows || []).forEach(function (o) {
    if (!o) return;
    const assignmentId = String(o.Assignment_ID || '').trim();
    const person = String(o.Student_Email || '').trim().toLowerCase();
    const sentAt = workbenchTimeText_(o.Offered_At);
    if (!assignmentId || !person || !sentAt) return;
    const key = assignmentId + '|' + person;
    const known = latestByAssignmentAndPerson[key];
    if (known && known.sentAt >= sentAt) return;
    latestByAssignmentAndPerson[key] = {
      sentAt: sentAt,
      type: String(o.Offer_Type || '').trim().toUpperCase() === 'CHANGE' ? 'CHANGE' : 'INITIAL'
    };
  });

  return (assignments || []).map(function (a) {
    const assignmentId = String(a.Assignment_ID || '').trim();
    const person = String(a.TA_Email || '').trim().toLowerCase();
    const latest = latestByAssignmentAndPerson[assignmentId + '|' + person] || null;
    if (!latest) return a;
    return Object.assign({}, a, { Notice_Sent_At: latest.sentAt, Notice_Type: latest.type });
  });
}

/**
 * Wave AS item 3: the annual appointment offers for one academic year, for the Workbench.
 * Asked for after the page has drawn, so it adds nothing to the load time. Returns one
 * entry per student: { studentEmail, studentName, offerStatus, sentAt, respondedAt,
 * offeredQuarters, guaranteedQuarters }.
 */
function getWorkbenchAnnualOffers(cycleId) {
  assertAdmin_();
  const wantedYear = String(cycleId || '').trim() || String((getActiveCycleRow_() || {}).Cycle_ID || '').trim();
  const tabName = (CONFIG.TABS && CONFIG.TABS.ANNUAL_OFFERS) || 'Annual_Offers';
  const rows = readTabObjects_(tabName);
  return { cycleId: wantedYear, annualOffers: summarizeAnnualOffersForWorkbench_(rows, wantedYear) };
}

/**
 * Wave AS item 3 (pure): keeps the annual offers of one academic year, one per student
 * (the last row wins), matched as the mailer matches them: Cycle_ID plus Student_Email.
 */
function summarizeAnnualOffersForWorkbench_(annualOfferRows, cycleId) {
  const wantedYear = String(cycleId || '').trim();
  const splitQuarters = function (raw) {
    return String(raw == null ? '' : raw).split(/[,;\n]+/).map(function (q) { return String(q || '').trim(); }).filter(Boolean);
  };
  const byEmail = {};
  (annualOfferRows || []).forEach(function (r) {
    if (!r) return;
    if (String(r.Cycle_ID || '').trim() !== wantedYear) return;
    const studentEmail = String(r.Student_Email || '').trim().toLowerCase();
    if (!studentEmail) return;
    byEmail[studentEmail] = {
      studentEmail: studentEmail,
      studentName: String(r.Student_Name || '').trim(),
      offerStatus: String(r.Offer_Status || '').trim().toUpperCase() || 'NOT_SENT',
      sentAt: workbenchTimeText_(r.Sent_At),
      respondedAt: workbenchTimeText_(r.Responded_At),
      offeredQuarters: splitQuarters(r.Offered_Quarters),
      guaranteedQuarters: splitQuarters(r.Guaranteed_Funding_Quarters)
    };
  });
  return Object.keys(byEmail).sort().map(function (studentEmail) { return byEmail[studentEmail]; });
}

/**
 * Wave C1: Pure builder for upserting a manually assigned candidate into an
 * `Assignments` slot (supports both updating an existing slot and creating a
 * brand-new row for understaffed/0-TA courses with no initial proposal row).
 */
function buildManualSlotUpsertRecord_(existingRow, payload, context) {
  const p = payload || {};
  const ctx = context || {};
  const cycle = ctx.cycle || {};
  const cycleId = String(p.cycleId || cycle.Cycle_ID || (existingRow && existingRow.Cycle_ID) || '').trim();
  const quarter = String(p.quarter || (existingRow && existingRow.Quarter) || '').trim();
  const courseCode = String(p.courseCode || (existingRow && existingRow.Course_Code) || '').trim();
  const slotIndex = Math.max(1, Number(p.slotIndex || (existingRow && existingRow.Slot_Index) || 1));
  const taEmail = normalizeCandidateEmailValue_(p.taEmail) || String(p.taEmail || '').trim().toLowerCase();
  const qKey = typeof normalizeQuarterKey_ === 'function'
    ? normalizeQuarterKey_(quarter)
    : quarter.slice(0, 2).toUpperCase();

  if (!courseCode || !quarter || !taEmail) {
    throw new Error('Course code, quarter, and TA email are required to assign a candidate to a slot.');
  }

  const now = ctx.now || new Date().toISOString();
  const actor = ctx.actor || 'admin';
  const defaultContractStart = qKey === 'AU'
    ? (cycle.Contract_Start_AU || '')
    : (qKey === 'WI' ? (cycle.Contract_Start_WI || '') : (cycle.Contract_Start_SP || ''));

  const taName = String(p.taName || ctx.taName || '').trim() || taEmail;
  const taProgram = String(p.taProgram || ctx.taProgram || '').trim();
  const guaranteedFundingQuarter = p.guaranteedFundingQuarter !== undefined && p.guaranteedFundingQuarter !== ''
    ? String(p.guaranteedFundingQuarter)
    : (ctx.guaranteedFundingQuarter || 'No');
  const credentialStrength = String(p.credentialStrength || ctx.credentialStrength || 'Manual Override').trim();

  if (existingRow) {
    const prevStatus = String(existingRow.Assignment_Status || 'PROPOSED').trim().toUpperCase();
    const activeStatusSet = {
      PROPOSED: 1, READY_TO_NOTIFY: 1, OFFER_SENT: 1,
      CHANGE_PENDING: 1, CHANGE_SENT: 1, ACCEPTED: 1, ACTIVE: 1, COMPLETED: 1
    };
    const emailChanged = normalizeCandidateEmailValue_(existingRow.TA_Email) !== taEmail;
    const nextStatus = p.assignmentStatus
      ? String(p.assignmentStatus).trim().toUpperCase()
      : ((!activeStatusSet[prevStatus] || emailChanged) ? 'PROPOSED' : prevStatus);

    const artifactReset = emailChanged
      ? {
          Offer_Token: '',
          Timesheet_File_ID: '',
          Timesheet_URL: '',
          Job_Desc_Status: 'NOT_SENT',
          Job_Desc_Token: '',
          Job_Desc_PDF_URL: '',
          Last_Email_Type: '',
          Last_Email_Sent_At: ''
        }
      : {};

    return Object.assign({}, existingRow, artifactReset, {
      Cycle_ID: cycleId,
      Quarter: quarter,
      Course_Code: courseCode,
      Slot_Index: slotIndex,
      TA_Name: taName,
      TA_Email: taEmail,
      TA_Program: taProgram || existingRow.TA_Program || '',
      Guaranteed_Funding_Quarter: guaranteedFundingQuarter,
      Credential_Strength: credentialStrength,
      Assignment_Source: 'Manual Override',
      Assignment_Status: nextStatus,
      GPC_Notes: p.gpcNotes !== undefined ? String(p.gpcNotes) : (existingRow.GPC_Notes || ''),
      Updated_At: now,
      Updated_By: actor
    });
  }

  const assignmentId = 'ASG-' + cycleId + '-' + normSimpleCourseKey_(courseCode) + '-' + qKey + '-' + slotIndex;
  return {
    Assignment_ID: assignmentId,
    Cycle_ID: cycleId,
    Quarter: quarter,
    Course_Code: courseCode,
    Slot_Index: slotIndex,
    Meeting_Schedule: String(p.meetingSchedule || '').trim(),
    Instructor_Name: String(p.instructorName || '').trim(),
    Instructor_Email: String(p.instructorEmail || '').trim(),
    TA_Name: taName,
    TA_Email: taEmail,
    TA_Program: taProgram,
    Guaranteed_Funding_Quarter: guaranteedFundingQuarter,
    Credential_Strength: credentialStrength,
    Assignment_Source: 'Manual Override',
    Contract_Start_Date: String(p.contractStartDate || defaultContractStart || '').trim(),
    Assignment_Status: String(p.assignmentStatus || 'PROPOSED').trim().toUpperCase(),
    Offer_Token: '',
    Timesheet_File_ID: '',
    Timesheet_URL: '',
    Job_Desc_Status: 'NOT_SENT',
    Job_Desc_Token: '',
    Job_Desc_PDF_URL: '',
    Eval_ID: '',
    Eval_Status: '',
    Eval_Timesheet_Uploaded: '',
    Eval_PDF_URL: '',
    Last_Email_Type: '',
    Last_Email_Sent_At: '',
    GPC_Notes: p.gpcNotes !== undefined ? String(p.gpcNotes) : '',
    Updated_At: now,
    Updated_By: actor
  };
}

/**
 * Wave D1: Builds a course-title lookup keyed by both display code ("ANTH 210")
 * and normalized code ("ANTH210"), plus split slash codes ("ARCHY 235/535").
 */
function buildWorkbenchCourseTitlesMap_(courseRows) {
  const map = {};
  (courseRows || []).forEach(function (c) {
    if (!c) return;
    const code = String(c.Course_Code || c.courseCode || '').trim();
    const title = String(c.Title || c.title || '').trim();
    if (!code || !title) return;
    map[code] = title;
    const norm = normSimpleCourseKey_(code);
    if (norm) map[norm] = title;
    const m = code.match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
    if (m) {
      const dispPref = m[1].replace(/\s+/g, ' ').toUpperCase();
      const normPref = dispPref.replace(/\s+/g, '');
      map[dispPref + ' ' + m[2].toUpperCase()] = title;
      map[dispPref + ' ' + m[3].toUpperCase()] = title;
      map[normPref + m[2].toUpperCase()] = title;
      map[normPref + m[3].toUpperCase()] = title;
    }
  });
  return map;
}

/**
 * Wave H8/H9: Computes relative age strings matching LaunchService.formatRelativeAge_
 * ('just now', 'today', '1 day ago', 'N days ago', 'never') so Workbench works
 * standalone in Node unit tests and identically in Apps Script.
 */
function wbRelativeAge_(isoStr, nowMs) {
  if (typeof formatRelativeAge_ === 'function') {
    return formatRelativeAge_(isoStr, nowMs);
  }
  if (!isoStr) return 'never';
  const ts = (isoStr instanceof Date) ? isoStr.getTime() : Date.parse(String(isoStr).trim());
  if (isNaN(ts)) return 'never';
  const now = (nowMs !== undefined && nowMs !== null && !isNaN(Number(nowMs))) ? Number(nowMs) : Date.now();
  const diffMs = Math.max(0, now - ts);
  const diffMin = Math.floor(diffMs / 60000);
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffMin < 5) return 'just now';
  if (diffDays < 1) return 'today';
  if (diffDays === 1) return '1 day ago';
  return diffDays + ' days ago';
}

/**
 * Wave H8/H9: Pure aggregator reading Audit_Log rows to compute the latest ISO
 * timestamps, relative ages, and short button labels for all Workbench header
 * actions (Auto-Fill Instructors, Time Schedule Sync, Funding OCR, Push to
 * TA Evaluations, and Ranking Run).
 */
function buildWorkbenchActionTimestamps_(auditRows, nowMs) {
  const now = (nowMs !== undefined && nowMs !== null && !isNaN(Number(nowMs))) ? Number(nowMs) : Date.now();
  const actionMap = {
    AUTO_FILL_INSTRUCTORS: 'autoFillInstructorsAt',
    SYNC_TIME_SCHEDULE: 'timeScheduleSyncAt',
    PARSE_FUNDING_LETTERS: 'fundingOcrAt',
    PUSH_TO_TA_EVALUATIONS: 'pushToEvalsAt',
    RUN_RANKING: 'rankingRunAt'
  };
  const latest = {
    autoFillInstructorsAt: '',
    timeScheduleSyncAt: '',
    fundingOcrAt: '',
    pushToEvalsAt: '',
    rankingRunAt: ''
  };
  const latestMs = {
    autoFillInstructorsAt: -1,
    timeScheduleSyncAt: -1,
    fundingOcrAt: -1,
    pushToEvalsAt: -1,
    rankingRunAt: -1
  };

  (auditRows || []).forEach(function (row) {
    if (!row) return;
    const action = String(row.Action || '').trim().toUpperCase();
    const key = actionMap[action];
    if (!key) return;
    const rawTs = row.Timestamp;
    if (!rawTs) return;
    const iso = (rawTs instanceof Date && !isNaN(rawTs.getTime())) ? rawTs.toISOString() : String(rawTs).trim();
    if (!iso) return;
    const ms = Date.parse(iso);
    if (!isNaN(ms)) {
      if (ms >= latestMs[key]) {
        latestMs[key] = ms;
        latest[key] = iso;
      }
    } else if (iso > latest[key]) {
      latest[key] = iso;
    }
  });

  const autoFillAge = wbRelativeAge_(latest.autoFillInstructorsAt, now);
  const tsSyncAge = wbRelativeAge_(latest.timeScheduleSyncAt, now);
  const fundingAge = wbRelativeAge_(latest.fundingOcrAt, now);
  const pushAge = wbRelativeAge_(latest.pushToEvalsAt, now);
  const rankAge = wbRelativeAge_(latest.rankingRunAt, now);

  return {
    autoFillInstructorsAt: latest.autoFillInstructorsAt,
    autoFillInstructorsAge: autoFillAge,
    autoFillInstructorsLabel: latest.autoFillInstructorsAt ? ('last synced ' + autoFillAge) : 'never synced',
    timeScheduleSyncAt: latest.timeScheduleSyncAt,
    timeScheduleSyncAge: tsSyncAge,
    timeScheduleSyncLabel: latest.timeScheduleSyncAt ? ('last synced ' + tsSyncAge) : 'never synced',
    fundingOcrAt: latest.fundingOcrAt,
    fundingOcrAge: fundingAge,
    fundingOcrLabel: latest.fundingOcrAt ? ('last parsed ' + fundingAge) : 'never parsed',
    pushToEvalsAt: latest.pushToEvalsAt,
    pushToEvalsAge: pushAge,
    pushToEvalsLabel: latest.pushToEvalsAt ? ('last pushed ' + pushAge) : 'never pushed',
    rankingRunAt: latest.rankingRunAt,
    rankingRunAge: rankAge,
    rankingRunLabel: latest.rankingRunAt ? ('last ranked ' + rankAge) : 'never ranked'
  };
}

/**
 * Wave I4: Pure join builder combining active-cycle Assignments (excluding DECLINED)
 * with Job_Descriptions rows to power the Workbench 4th tab (Job Descriptions).
 */
function buildJobDescriptionSummaryRows_(assignments, jobDescRows, appUrl) {
  const jdByAssignmentId = {};
  (jobDescRows || []).forEach(function (jd) {
    if (!jd) return;
    const aid = String(jd.Assignment_ID || '').trim();
    if (!aid) return;
    jdByAssignmentId[aid] = jd;
  });

  const baseUrl = String(appUrl || '').trim();
  const rows = [];
  let completed = 0;
  let taPending = 0;
  let instrPending = 0;
  let notSent = 0;

  (assignments || []).forEach(function (a) {
    if (!a) return;
    const asgStatus = String(a.Assignment_Status || '').trim().toUpperCase();
    if (asgStatus === 'DECLINED') return;

    const aid = String(a.Assignment_ID || '').trim();
    const jd = aid ? (jdByAssignmentId[aid] || null) : null;

    const rawJdStatus = String((jd && jd.Status) || a.Job_Desc_Status || 'NOT_SENT').trim().toUpperCase() || 'NOT_SENT';
    const instructorSignedAt = String((jd && jd.Instructor_Signed_At) || '').trim();
    const taSignedAt = String((jd && jd.TA_Signed_At) || '').trim();
    const isCompleted = rawJdStatus === 'COMPLETED' || rawJdStatus === 'SIGNED' || Boolean(instructorSignedAt && taSignedAt);
    const instructorCompleted = Boolean(instructorSignedAt || rawJdStatus === 'TA_REVIEW_PENDING' || isCompleted);
    const taReviewed = Boolean(taSignedAt || isCompleted);
    const jobDescStatus = isCompleted
      ? 'COMPLETED'
      : (instructorCompleted ? 'TA_REVIEW_PENDING' : (rawJdStatus === 'INSTRUCTOR_PENDING' ? 'INSTRUCTOR_PENDING' : 'NOT_SENT'));

    if (jobDescStatus === 'COMPLETED') completed++;
    else if (jobDescStatus === 'TA_REVIEW_PENDING') taPending++;
    else if (jobDescStatus === 'INSTRUCTOR_PENDING') instrPending++;
    else notSent++;

    const token = String((jd && jd.Token) || a.Job_Desc_Token || '').trim();
    const pdfUrl = String((jd && jd.PDF_URL) || a.Job_Desc_PDF_URL || '').trim();
    const formUrl = token
      ? ((baseUrl ? baseUrl : '') + '?view=job-description&token=' + encodeURIComponent(token))
      : '';
    const rawHours = jd && jd.Weekly_Hours !== undefined && jd.Weekly_Hours !== null && jd.Weekly_Hours !== ''
      ? Number(jd.Weekly_Hours)
      : null;
    const weeklyHours = (rawHours !== null && !isNaN(rawHours)) ? rawHours : null;

    rows.push({
      assignmentId: aid,
      quarter: String(a.Quarter || '').trim(),
      courseCode: String(a.Course_Code || '').trim(),
      slotIndex: Number(a.Slot_Index || 1),
      instructorName: String(a.Instructor_Name || '').trim(),
      instructorEmail: String(a.Instructor_Email || '').trim(),
      taName: String(a.TA_Name || '').trim(),
      taEmail: String(a.TA_Email || '').trim(),
      guaranteedFunding: String(a.Guaranteed_Funding_Quarter || '').trim().toLowerCase() === 'yes',
      assignmentStatus: String(a.Assignment_Status || '').trim(),
      jobDescStatus: jobDescStatus,
      instructorCompleted: instructorCompleted,
      instructorSignedAt: instructorSignedAt,
      taReviewed: taReviewed,
      taSignedAt: taSignedAt,
      weeklyHours: weeklyHours,
      pdfUrl: pdfUrl,
      formUrl: formUrl
    });
  });

  return {
    rows: rows,
    counts: {
      total: rows.length,
      completed: completed,
      taPending: taPending,
      instrPending: instrPending,
      notSent: notSent
    }
  };
}

/**
 * Wave J2: Filters live Curriculum Forecast (`TA needs`) rows to the target cycle's
 * academic year so dry-run cycles (e.g., 2026-27-DRYRUN) never leak 2027-28 courses
 * into Workbench analytics or Course Fill. Delegates to SheetAdmin's canonical
 * `filterForecastRowsForCycle_()` when available, with an identical inline fallback.
 */
function filterWorkbenchForecastRowsForCycle_(rawForecast, cycle) {
  const rows = Array.isArray(rawForecast) ? rawForecast : [];
  if (!rows.length || !cycle) return rows;
  if (typeof filterForecastRowsForCycle_ === 'function') {
    return filterForecastRowsForCycle_(rows, cycle);
  }

  // Inline fallback: derive expected AU/WI/SP/SU calendar years from cycle row
  const expectedYearByQ = {};
  function extractYear(val) {
    const m = String(val || '').trim().match(/(20\d{2}|\d{2})\s*$/);
    if (!m) return null;
    const yr = parseInt(m[1], 10);
    return yr < 100 ? (2000 + yr) : yr;
  }
  const cidMatch = String(cycle.Cycle_ID || '').trim().match(/(20\d{2})\s*-\s*(\d{2}|\d{4})/);
  if (cidMatch) {
    const y1 = parseInt(cidMatch[1], 10);
    const y2Raw = parseInt(cidMatch[2], 10);
    const y2 = y2Raw < 100 ? (2000 + y2Raw) : y2Raw;
    expectedYearByQ.AU = y1;
    expectedYearByQ.WI = y2;
    expectedYearByQ.SP = y2;
    expectedYearByQ.SU = y2;
  }
  const qAuYr = extractYear(cycle.Quarter_AU);
  const qWiYr = extractYear(cycle.Quarter_WI);
  const qSpYr = extractYear(cycle.Quarter_SP);
  if (qAuYr) expectedYearByQ.AU = qAuYr;
  if (qWiYr) expectedYearByQ.WI = qWiYr;
  if (qSpYr) expectedYearByQ.SP = qSpYr;
  if (!expectedYearByQ.AU && !expectedYearByQ.WI && !expectedYearByQ.SP) return rows;

  function normQKey(rawQ) {
    const s = String(rawQ || '').trim().toUpperCase();
    if (/^(AUT|AU|FA)/.test(s)) return 'AU';
    if (/^(WIN|WI|WT)/.test(s)) return 'WI';
    if (/^(SPR|SP)/.test(s)) return 'SP';
    if (/^(SUM|SU)/.test(s)) return 'SU';
    return s.slice(0, 2);
  }

  let anyRowHasYear = false;
  rows.forEach(function (r) {
    if (!r) return;
    if (extractYear(r.Year !== undefined ? r.Year : r.Quarter)) anyRowHasYear = true;
  });
  if (!anyRowHasYear) return rows;

  return rows.filter(function (r) {
    if (!r) return false;
    const qk = normQKey(r.Quarter);
    const rowYr = extractYear(r.Year !== undefined && String(r.Year).trim() !== '' ? r.Year : r.Quarter);
    const wantYr = expectedYearByQ[qk];
    if (!wantYr) return false;
    if (!rowYr) return false;
    return rowYr === wantYr;
  });
}

/**
 * Fallback cycle switcher classifier when LaunchService.buildCycleSwitcherInfo_()
 * is unavailable (e.g., isolated unit test). Mirrors LaunchService's contract.
 */
function buildWorkbenchCycleSwitcherFallback_(allCycles, selectedCycleId) {
  const rows = Array.isArray(allCycles) ? allCycles.filter(function (c) {
    return c && String(c.Cycle_ID || '').trim();
  }) : [];
  const selected = String(selectedCycleId || '').trim();

  function parseStartYear(cid) {
    const m = String(cid || '').trim().match(/^(\d{4})-\d{2}/);
    return m ? Number(m[1]) : null;
  }

  function compactQ(raw, fallbackPrefix, yr) {
    const s = String(raw || '').trim().toUpperCase();
    const m = s.match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP)\.?\s*'?\s*(\d{4}|\d{2})$/);
    if (m) {
      const p = /^(AU|FA)/.test(m[1]) ? 'AU' : (/^WI|^WT/.test(m[1]) ? 'WI' : 'SP');
      return p + m[2].slice(-2);
    }
    return fallbackPrefix + (yr ? String(yr).slice(-2) : '');
  }

  function quartersLabelFor(c, sy) {
    const au = compactQ(c.Quarter_AU, 'AU', sy);
    const wi = compactQ(c.Quarter_WI, 'WI', sy ? sy + 1 : '');
    const sp = compactQ(c.Quarter_SP, 'SP', sy ? sy + 1 : '');
    return au + '–' + wi + '–' + sp;
  }

  const now = new Date();
  const calStartYear = now.getMonth() >= 6 ? now.getFullYear() : (now.getFullYear() - 1);
  const yearsPresent = rows.map(function (c) { return parseStartYear(c.Cycle_ID); }).filter(Boolean);
  let curYear = yearsPresent.indexOf(calStartYear) !== -1 ? calStartYear : null;
  if (!curYear && yearsPresent.length) {
    curYear = Math.min.apply(null, yearsPresent);
  }
  const nextYear = curYear ? (curYear + 1) : null;

  const entries = rows.map(function (c) {
    const cid = String(c.Cycle_ID || '').trim();
    const sy = parseStartYear(cid);
    const qLbl = quartersLabelFor(c, sy);
    const st = String(c.Status || '').trim().toUpperCase();
    const isDry = st === 'DRY_RUN' || /-DRYRUN$/i.test(cid);
    let role = 'other';
    let label = cid + ' · ' + qLbl;
    if (curYear && sy === curYear) {
      role = 'current';
      label = 'Current Academic Year (' + cid + ' · ' + qLbl + ')';
    } else if (nextYear && sy === nextYear) {
      role = 'next';
      label = 'Next Academic Year (' + cid + ' · ' + qLbl + ')';
    }
    return {
      cycleId: cid,
      role: role,
      label: label,
      quartersLabel: qLbl,
      status: st || (isDry ? 'DRY_RUN' : 'ACTIVE'),
      isDryRun: isDry,
      startYear: sy || 0
    };
  }).sort(function (a, b) {
    return (a.startYear - b.startYear) || (Number(a.isDryRun) - Number(b.isDryRun)) || a.cycleId.localeCompare(b.cycleId);
  });

  function pickForRole(roleName) {
    const matches = entries.filter(function (e) { return e.role === roleName; });
    if (!matches.length) return null;
    const selectedMatch = matches.find(function (e) { return e.cycleId === selected; });
    if (selectedMatch) return selectedMatch;
    return matches.find(function (e) { return !e.isDryRun; }) || matches[0];
  }

  return {
    selectedCycleId: selected || (entries[0] ? entries[0].cycleId : ''),
    currentAcademicYear: pickForRole('current'),
    nextAcademicYear: pickForRole('next'),
    cycles: entries
  };
}

/**
 * Wave S: Pure fallback merger building Mid-Quarter Check-In summary rows when
 * MidQuarterCheckInService.buildMidQuarterSummaryRows_() is not loaded (e.g. isolated tests).
 */
function buildMidQuarterSummaryRowsFallback_(assignments, checkIns, appUrl) {
  const baseUrl = String(appUrl || '').trim();
  const ciList = Array.isArray(checkIns) ? checkIns : [];
  const asgList = Array.isArray(assignments) ? assignments : [];

  function normQWeight(q) {
    const s = String(q || '').trim().toUpperCase();
    if (/^(AUT|AU|FA)/.test(s)) return 1;
    if (/^(WIN|WI|WT)/.test(s)) return 2;
    if (/^(SPR|SP)/.test(s)) return 3;
    if (/^(SUM|SU)/.test(s)) return 4;
    return 9;
  }

  function matchFallbackKey(email, course, quarter) {
    const em = String(email || '').trim().toLowerCase();
    const c = String(course || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const q = String(quarter || '').trim().toUpperCase().slice(0, 2);
    return em + '|' + c + '|' + q;
  }

  function normStatus(rawSt, ci) {
    const st = String(rawSt || '').trim().toUpperCase();
    if (st === 'REVIEWED' || (ci && String(ci.GPC_Reviewed_At || '').trim())) return 'REVIEWED';
    if (st === 'SUBMITTED' || (ci && String(ci.Submitted_At || '').trim())) return 'SUBMITTED';
    if (st === 'INVITED' || (ci && (String(ci.Invited_At || '').trim() || String(ci.Token || '').trim()))) return 'INVITED';
    return 'NOT_SENT';
  }

  function checkInLink(token) {
    const tok = String(token || '').trim();
    if (!tok) return '';
    return (baseUrl ? baseUrl : '') + '?view=mid-quarter-checkin&token=' + encodeURIComponent(tok);
  }

  const ciByAsgId = {};
  const ciByFallback = {};
  const usedCiIds = new Set();
  ciList.forEach(function (ci, idx) {
    if (!ci) return;
    const keyTag = String(ci.CheckIn_ID || ('IDX-' + idx));
    const aid = String(ci.Assignment_ID || '').trim();
    if (aid) ciByAsgId[aid] = { ci: ci, keyTag: keyTag };
    const fk = matchFallbackKey(ci.TA_Email, ci.Course_Code, ci.Quarter);
    if (fk !== '||') ciByFallback[fk] = { ci: ci, keyTag: keyTag };
  });

  const rows = [];
  asgList.forEach(function (a) {
    if (!a) return;
    const asgSt = String(a.Assignment_Status || '').trim().toUpperCase();
    if (asgSt === 'DECLINED') return;
    const taEmail = String(a.TA_Email || '').trim().toLowerCase();
    const taName = String(a.TA_Name || '').trim();
    if (!taEmail && !taName) return;

    const aid = String(a.Assignment_ID || '').trim();
    const fk = matchFallbackKey(taEmail, a.Course_Code, a.Quarter);
    const hit = (aid && ciByAsgId[aid]) || ciByFallback[fk] || null;
    const ci = hit ? hit.ci : null;
    if (hit) usedCiIds.add(hit.keyTag);

    const token = ci ? String(ci.Token || '').trim() : '';
    const ciTsUrl = ci ? String(ci.Timesheet_URL || '').trim() : '';
    const asgTsUrl = String(a.Timesheet_URL || '').trim();

    rows.push({
      checkInId: ci ? String(ci.CheckIn_ID || '').trim() : '',
      assignmentId: aid,
      cycleId: String(a.Cycle_ID || (ci && ci.Cycle_ID) || '').trim(),
      quarter: String(a.Quarter || (ci && ci.Quarter) || '').trim(),
      courseCode: String(a.Course_Code || (ci && ci.Course_Code) || '').trim(),
      taEmail: taEmail || String((ci && ci.TA_Email) || '').trim().toLowerCase(),
      taName: taName || String((ci && ci.TA_Name) || '').trim(),
      instructorName: String(a.Instructor_Name || (ci && ci.Instructor_Name) || '').trim(),
      status: normStatus(ci && ci.Status, ci),
      invitedAt: ci ? String(ci.Invited_At || '').trim() : '',
      submittedAt: ci ? String(ci.Submitted_At || '').trim() : '',
      goingWell: ci ? String(ci.Going_Well || '').trim() : '',
      couldBeImproved: ci ? String(ci.Could_Be_Improved || '').trim() : '',
      timesheetFileId: ci ? String(ci.Timesheet_File_ID || '').trim() : '',
      timesheetUrl: ciTsUrl,
      timesheetSource: ci ? String(ci.Timesheet_Source || '').trim() : '',
      assignmentTimesheetUrl: asgTsUrl,
      gpcReviewedBy: ci ? String(ci.GPC_Reviewed_By || '').trim() : '',
      gpcReviewedAt: ci ? String(ci.GPC_Reviewed_At || '').trim() : '',
      gpcNotes: ci ? String(ci.GPC_Notes || '').trim() : '',
      wantsGpcCheckIn: Boolean(ci && String(ci.Wants_GPC_CheckIn || '').trim().toUpperCase() === 'YES'),
      token: token,
      checkInUrl: checkInLink(token)
    });
  });

  // Retain any submitted or reviewed check-ins whose assignment was later removed
  ciList.forEach(function (ci, idx) {
    if (!ci) return;
    const keyTag = String(ci.CheckIn_ID || ('IDX-' + idx));
    if (usedCiIds.has(keyTag)) return;
    const st = normStatus(ci.Status, ci);
    if (st !== 'SUBMITTED' && st !== 'REVIEWED') return;
    const token = String(ci.Token || '').trim();
    rows.push({
      checkInId: String(ci.CheckIn_ID || '').trim(),
      assignmentId: String(ci.Assignment_ID || '').trim(),
      cycleId: String(ci.Cycle_ID || '').trim(),
      quarter: String(ci.Quarter || '').trim(),
      courseCode: String(ci.Course_Code || '').trim(),
      taEmail: String(ci.TA_Email || '').trim().toLowerCase(),
      taName: String(ci.TA_Name || '').trim(),
      instructorName: String(ci.Instructor_Name || '').trim(),
      status: st,
      invitedAt: String(ci.Invited_At || '').trim(),
      submittedAt: String(ci.Submitted_At || '').trim(),
      goingWell: String(ci.Going_Well || '').trim(),
      couldBeImproved: String(ci.Could_Be_Improved || '').trim(),
      timesheetFileId: String(ci.Timesheet_File_ID || '').trim(),
      timesheetUrl: String(ci.Timesheet_URL || '').trim(),
      timesheetSource: String(ci.Timesheet_Source || '').trim(),
      assignmentTimesheetUrl: '',
      gpcReviewedBy: String(ci.GPC_Reviewed_By || '').trim(),
      gpcReviewedAt: String(ci.GPC_Reviewed_At || '').trim(),
      gpcNotes: String(ci.GPC_Notes || '').trim(),
      token: token,
      checkInUrl: checkInLink(token)
    });
  });

  return rows.sort(function (a, b) {
    return (normQWeight(a.quarter) - normQWeight(b.quarter)) ||
      String(a.courseCode || '').localeCompare(String(b.courseCode || ''), undefined, { numeric: true }) ||
      String(a.taName || '').localeCompare(String(b.taName || ''));
  });
}

/**
 * GPC Workbench data loader & manual edit persistence (with GPC_Notes).
 */
/**
 * Wave AM6: Pure helper building one richly detailed row per student for the
 * Workbench "Applications" tab (submitted + draft rows for the active cycle),
 * attaching eligibility items, Drive document URLs (including funding ledger
 * fallback), prior TA courses, OEA breakdowns, seniority audit mismatches,
 * Policy 3.7 alerts, and current-cycle assignments.
 */
function buildWorkbenchApplicationsRows_(cycleAppsAll, eligibilityRows, ledgerRows, seniorityAudit, priorTaCountByEmail, mygradLinksByEmail, policy37ByEmail, assignments, cycleOrDueDate) {
  const appDueDate = (cycleOrDueDate && typeof cycleOrDueDate === 'object')
    ? String(cycleOrDueDate.App_Due_Date || '').trim()
    : String(cycleOrDueDate || '').trim();
  function parseJsonSafe(raw, fallback) {
    if (Array.isArray(raw) || (raw && typeof raw === 'object')) return raw;
    const s = String(raw || '').trim();
    if (!s) return fallback;
    try { return JSON.parse(s); } catch (e) { return fallback; }
  }
  function driveUrlFromId(rawId) {
    const id = String(rawId || '').trim();
    if (!id) return '';
    if (/^https?:\/\//i.test(id)) return id;
    return 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
  }
  function parseDriveUrlList(rawIds) {
    if (!rawIds) return [];
    const arr = Array.isArray(rawIds) ? rawIds : String(rawIds).split(/[,;\r\n]+/);
    const out = [];
    const seen = {};
    arr.forEach(function (v) {
      const clean = String(v || '').trim();
      if (!clean || seen[clean]) return;
      seen[clean] = true;
      out.push(driveUrlFromId(clean));
    });
    return out;
  }
  function isTruthyFlag(v) {
    return v === true || String(v || '').trim().toUpperCase() === 'TRUE' || String(v || '').trim().toUpperCase() === 'YES' || String(v || '').trim() === '1';
  }

  const eligByApp = {};
  (eligibilityRows || []).forEach(function (e) {
    if (!e || typeof e !== 'object') return;
    const aid = String(e.Application_ID || '').trim();
    const em = String(e.Student_Email || '').trim().toLowerCase();
    const item = {
      criterionId: String(e.Criterion_ID || '').trim(),
      subfield: String(e.Subfield || '').trim(),
      label: String(e.Rendered_Label || e.Criterion_ID || '').trim()
    };
    if (aid) {
      if (!eligByApp[aid]) eligByApp[aid] = [];
      eligByApp[aid].push(item);
    }
    if (em) {
      const emKey = '__em__' + em;
      if (!eligByApp[emKey]) eligByApp[emKey] = [];
      eligByApp[emKey].push(item);
    }
  });

  const ledgerByEmail = {};
  (ledgerRows || []).forEach(function (l) {
    if (!l || typeof l !== 'object') return;
    const em = String(l.Student_Email || '').trim().toLowerCase();
    if (!em) return;
    const prev = ledgerByEmail[em];
    const st = String(l.Verification_Status || l.Funding_Verification_Status || '').trim().toUpperCase();
    if (!prev || st === 'VERIFIED') ledgerByEmail[em] = l;
  });

  const asgByEmail = {};
  (assignments || []).forEach(function (a) {
    if (!a || typeof a !== 'object') return;
    const em = String(a.TA_Email || '').trim().toLowerCase();
    if (!em) return;
    if (!asgByEmail[em]) asgByEmail[em] = [];
    asgByEmail[em].push({
      quarter: String(a.Quarter || '').trim(),
      course: String(a.Course_Code || '').trim(),
      status: String(a.Assignment_Status || 'PROPOSED').trim().toUpperCase()
    });
  });

  const auditByEmail = (seniorityAudit && seniorityAudit.byEmail) || {};
  const priorMap = priorTaCountByEmail || {};
  const mgMap = mygradLinksByEmail || {};
  const p37Map = policy37ByEmail || {};

  // Deduplicate per student email, preferring SUBMITTED over DRAFT and newest timestamp
  const bestByEmail = {};
  const extraNoEmail = [];
  (cycleAppsAll || []).forEach(function (a) {
    if (!a || typeof a !== 'object') return;
    const em = String(a.Student_Email || '').trim().toLowerCase();
    const st = String(a.Status || 'DRAFT').trim().toUpperCase();
    const ts = String(a.Submitted_At || a.Updated_At || '').trim();
    if (!em) { extraNoEmail.push(a); return; }
    const prev = bestByEmail[em];
    if (!prev) {
      bestByEmail[em] = a;
      return;
    }
    const prevSt = String(prev.Status || 'DRAFT').trim().toUpperCase();
    const prevTs = String(prev.Submitted_At || prev.Updated_At || '').trim();
    if ((st === 'SUBMITTED' && prevSt !== 'SUBMITTED') || (st === prevSt && ts.localeCompare(prevTs) > 0)) {
      bestByEmail[em] = a;
    }
  });

  const rows = Object.keys(bestByEmail).map(function (k) { return bestByEmail[k]; }).concat(extraNoEmail).map(function (a) {
    const aid = String(a.Application_ID || '').trim();
    const em = String(a.Student_Email || '').trim().toLowerCase();
    const first = String(a.First_Name || '').trim();
    const last = String(a.Last_Name || '').trim();
    const fullName = [first, last].filter(Boolean).join(' ') || String(a.Student_Name || '').trim() || em;
    const status = String(a.Status || 'DRAFT').trim().toUpperCase();

    const availQuarters = [];
    if (isTruthyFlag(a.Avail_AU)) availQuarters.push('AU');
    if (isTruthyFlag(a.Avail_WI)) availQuarters.push('WI');
    if (isTruthyFlag(a.Avail_SP)) availQuarters.push('SP');

    const selfFundedQuarters = [];
    if (isTruthyFlag(a.Self_Funded_AU)) selfFundedQuarters.push('AU');
    if (isTruthyFlag(a.Self_Funded_WI)) selfFundedQuarters.push('WI');
    if (isTruthyFlag(a.Self_Funded_SP)) selfFundedQuarters.push('SP');

    const verifiedFundedQuarters = [];
    if (isTruthyFlag(a.Verified_Funded_AU)) verifiedFundedQuarters.push('AU');
    if (isTruthyFlag(a.Verified_Funded_WI)) verifiedFundedQuarters.push('WI');
    if (isTruthyFlag(a.Verified_Funded_SP)) verifiedFundedQuarters.push('SP');

    const led = ledgerByEmail[em] || null;
    const fundingStatus = String(a.Funding_Verification_Status || (led && (led.Verification_Status || led.Funding_Verification_Status)) || 'NONE').trim().toUpperCase();
    const effectiveFundedQuarters = verifiedFundedQuarters.length ? verifiedFundedQuarters : selfFundedQuarters;
    const hasGuaranteedFunding = effectiveFundedQuarters.length > 0;

    const fundingFileId = String(a.Funding_Letter_File_ID || (led && (led.Offer_Letter_File_ID || led.Funding_Letter_File_ID)) || '').trim();
    const priorCourses = parseJsonSafe(a.Prior_TA_Courses_JSON, []);
    const oeaEvals = parseJsonSafe(a.OEA_Evals_JSON, []);
    const eligItems = (aid && eligByApp[aid]) ? eligByApp[aid] : (eligByApp['__em__' + em] || []);
    const mg = mgMap[em] || null;
    const priorCnt = a.Prior_TA_Count !== '' && a.Prior_TA_Count != null
      ? Number(a.Prior_TA_Count)
      : (priorMap[em] !== undefined ? Number(priorMap[em]) : (Array.isArray(priorCourses) ? priorCourses.length : 0));

    const rowLateInfo = status === 'SUBMITTED'
      ? computeSubmissionLateInfo_(a.Submitted_At, appDueDate)
      : { isLate: false, submittedLateLabel: '' };

    return {
      applicationId: aid,
      status: status,
      submittedAt: String(a.Submitted_At || '').trim(),
      updatedAt: String(a.Updated_At || '').trim(),
      isLate: rowLateInfo.isLate,
      submittedLateLabel: rowLateInfo.submittedLateLabel,
      studentEmail: em,
      studentName: fullName,
      program: String(a.Program || '').trim(),
      subfield: String(a.Subfield || '').trim(),
      seniority: String(a.Seniority || '').trim(),
      academicAlert: String(a.Academic_Alert || '').trim(),
      teachingUwStatus: String(a.Teaching_UW_Status || '').trim(),
      availQuarters: availQuarters,
      selfFundedQuarters: selfFundedQuarters,
      verifiedFundedQuarters: verifiedFundedQuarters,
      effectiveFundedQuarters: effectiveFundedQuarters,
      hasGuaranteedFunding: hasGuaranteedFunding,
      fundingStatus: fundingStatus,
      fundingParsedQuarters: String(a.Funding_Letter_Parsed_Quarters || '').trim(),
      fundingSnippet: String(a.Funding_Letter_Snippet || (led && led.Parsed_Snippet) || '').trim(),
      fundingExceptionNote: String(a.Funding_Exception_Note || '').trim(),
      fundingLetterUrl: driveUrlFromId(fundingFileId),
      cvUrl: driveUrlFromId(a.CV_File_ID),
      transcriptUrl: driveUrlFromId(a.Transcript_File_ID),
      oeaUrls: parseDriveUrlList(a.OEA_File_IDs),
      oeaMeanAcm: a.OEA_Mean_ACM !== '' && a.OEA_Mean_ACM != null ? Number(a.OEA_Mean_ACM) : null,
      oeaEvals: Array.isArray(oeaEvals) ? oeaEvals : [],
      priorTaCount: isNaN(priorCnt) ? 0 : priorCnt,
      priorTaCourses: Array.isArray(priorCourses) ? priorCourses : [],
      additionalDetails: String(a.Additional_Details || '').trim(),
      eligibilityItems: eligItems,
      seniorityMismatch: auditByEmail[em] || null,
      policy37Alert: p37Map[em] || null,
      mygradStudentUrl: String((mg && (mg.studentUrl || mg.detailUrl)) || '').trim(),
      currentAssignments: asgByEmail[em] || []
    };
  });

  rows.sort(function (a, b) {
    if (a.status !== b.status) return a.status === 'SUBMITTED' ? -1 : 1;
    const ta = a.submittedAt || a.updatedAt || '';
    const tb = b.submittedAt || b.updatedAt || '';
    const cmp = tb.localeCompare(ta);
    if (cmp !== 0) return cmp;
    return a.studentName.localeCompare(b.studentName, undefined, { sensitivity: 'base' });
  });
  return rows;
}

function getWorkbenchData(cycleId) {
  // Wave AQ9: while the page loads, tabs are read with fewer calls (see "Reads while a page loads" in Config.gs).
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    return buildWorkbenchData_(cycleId);
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

/**
 * Wave AX Part 3: Explicit fresh reload (Refresh / post-mutation reload) that bypasses
 * the CacheService snapshot and stores a fresh compressed snapshot.
 */
function getWorkbenchDataFresh(cycleId) {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    return buildWorkbenchData_(cycleId, { bypassCache: true });
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

function buildWorkbenchData_(cycleId) {
  const opts = arguments.length > 1 ? arguments[1] : null;
  // Wave AQ9: time the steps of this load for the staff timing readout.
  if (typeof uwTimingStart_ === 'function') uwTimingStart_();
  const markStep = typeof uwTimingMark_ === 'function' ? uwTimingMark_ : function () {};
  const email = assertAdmin_();
  const settings = getSettings_();
  const bypassCache = Boolean(opts && opts.bypassCache);
  const cacheCycleId = String(cycleId || '').trim() || String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  if (!bypassCache && typeof uwGetViewSnapshot_ === 'function') {
    const cached = uwGetViewSnapshot_('workbench', cacheCycleId, email, settings);
    if (cached) return cached;
  }
  const cycle = getActiveCycleRow_();

  let allCycles = [];
  try {
    allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
  } catch (e) {}

  const requestedCycle = String(cycleId || '').trim();
  let resolvedCycle = null;
  if (typeof resolveExistingOrPromotedCycleId_ === 'function') {
    resolvedCycle = resolveExistingOrPromotedCycleId_(requestedCycle, allCycles, cycle.Cycle_ID);
  } else {
    const req = requestedCycle;
    const act = String((cycle && cycle.Cycle_ID) || '').trim();
    if (!req) {
      resolvedCycle = { cycleId: act, promotedFromCycleId: '' };
    } else {
      const exactHit = allCycles.find(function (c) {
        return String(c.Cycle_ID || '').trim().toLowerCase() === req.toLowerCase();
      });
      if (exactHit) {
        resolvedCycle = { cycleId: String(exactHit.Cycle_ID).trim(), promotedFromCycleId: '' };
      } else if (/-DRYRUN$/i.test(req)) {
        const liveCandidate = req.replace(/-DRYRUN$/i, '');
        const liveHit = allCycles.find(function (c) {
          return String(c.Cycle_ID || '').trim().toLowerCase() === liveCandidate.toLowerCase();
        });
        if (liveHit) {
          resolvedCycle = { cycleId: String(liveHit.Cycle_ID).trim(), promotedFromCycleId: req };
        } else if (act && act.toLowerCase() === liveCandidate.toLowerCase()) {
          resolvedCycle = { cycleId: act, promotedFromCycleId: req };
        } else {
          resolvedCycle = { cycleId: req, promotedFromCycleId: '' };
        }
      } else {
        resolvedCycle = { cycleId: req, promotedFromCycleId: '' };
      }
    }
  }
  const targetCycle = (resolvedCycle && resolvedCycle.cycleId) || cycle.Cycle_ID;
  const promotedFromCycleId = (resolvedCycle && resolvedCycle.promotedFromCycleId) || '';

  const canonForTarget = typeof deriveCanonicalCycleQuarters_ === 'function'
    ? deriveCanonicalCycleQuarters_(targetCycle)
    : null;
  let targetCycleObj = String(targetCycle) === String(cycle.Cycle_ID)
    ? Object.assign({}, cycle)
    : null;
  if (!targetCycleObj) {
    const matchedCycle = allCycles.find(function (c) {
      return String(c.Cycle_ID || '').trim() === String(targetCycle).trim();
    });
    if (matchedCycle) {
      targetCycleObj = Object.assign({}, matchedCycle);
    } else {
      targetCycleObj = {
        Cycle_ID: targetCycle,
        Status: /-DRYRUN$/i.test(String(targetCycle)) ? 'DRY_RUN' : 'PLANNING',
        Quarter_AU: canonForTarget ? canonForTarget.AU : '',
        Quarter_WI: canonForTarget ? canonForTarget.WI : '',
        Quarter_SP: canonForTarget ? canonForTarget.SP : ''
      };
    }
  }
  // Wave P12: Guarantee targetCycleObj's Quarter_AU/WI/SP always belong to targetCycle and use canonical 3-letter+2-digit labels
  if (canonForTarget) {
    ['AU', 'WI', 'SP'].forEach(function (qk) {
      const col = 'Quarter_' + qk;
      const rawVal = String(targetCycleObj[col] || '').trim();
      const validForCycle = rawVal && (typeof quarterBelongsToCycle_ !== 'function' || quarterBelongsToCycle_(rawVal, targetCycleObj));
      targetCycleObj[col] = validForCycle
        ? (typeof formatCanonicalQuarterCode_ === 'function' ? formatCanonicalQuarterCode_(rawVal, targetCycleObj) : rawVal)
        : canonForTarget[qk];
    });
  }

  // Wave G6: Sync automatic ACCEPTED -> ACTIVE / ACTIVE -> COMPLETED transitions before reading Assignments
  try {
    if (typeof syncAssignmentLifecycleStatuses_ === 'function') {
      syncAssignmentLifecycleStatuses_(targetCycle);
    }
  } catch (e) {}

  markStep('Start-up and assignment status sync');
  // Wave AX Part 2: Batch-preload all Master tabs needed by Workbench in ONE Sheets v4 batchGet call.
  if (typeof uwLoadReadsPreload_ === 'function') {
    uwLoadReadsPreload_(null, [
      CONFIG.TABS.CYCLES,
      CONFIG.TABS.SETTINGS,
      CONFIG.TABS.APPLICATIONS,
      CONFIG.TABS.APPLICATION_ELIGIBILITY,
      CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS,
      CONFIG.TABS.ASSIGNMENTS,
      CONFIG.TABS.RANKED_APPLICANTS,
      CONFIG.TABS.OFFERS_HISTORY,
      CONFIG.TABS.ANNUAL_OFFERS,
      CONFIG.TABS.STUDENT_FUNDING_LEDGER,
      CONFIG.TABS.COURSES,
      CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL,
      CONFIG.TABS.INCOMING_STUDENTS,
      CONFIG.TABS.STUDENT_TA_HISTORY,
      CONFIG.TABS.AUDIT_LOG,
      CONFIG.TABS.JOB_DESCRIPTIONS,
      CONFIG.TABS.MID_QUARTER_CHECKINS,
      CONFIG.TABS.ASSIGNMENT_DECISION_LOG
    ], { label: 'Master batchGet (Workbench)' });
  }
  const allCycleApplications = readTabObjects_(CONFIG.TABS.APPLICATIONS).filter(function (a) {
    return String(a.Cycle_ID) === String(targetCycle);
  });
  let applications = allCycleApplications.filter(function (a) {
    return String(a.Status) === 'SUBMITTED';
  });

  // Wave AA4 + Wave AW Part 2 (SEC-09): Overlay active UW Policy 3.7 TA-blocking alerts
  // from the Graduate Review advising spreadsheet (where recordPolicy37Action writes them).
  let policy37BlockingByEmail = {};
  try {
    const pTab = (CONFIG.TABS && CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS) || 'Academic_Progress_Actions';
    const gradIdForP37 = String((settings && settings.GRAD_REVIEW_SPREADSHEET_ID) || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_SPREADSHEET_ID) || '').trim();
    if (gradIdForP37 && typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(gradIdForP37, [pTab], { label: 'Graduate Review (Policy 3.7)' });
    }
    const progressRows = typeof readAdvisingTabObjects_ === 'function'
      ? readAdvisingTabObjects_(pTab, settings)
      : readTabObjects_(pTab);
    const p37Alerts = typeof getActivePolicy37BlockingAlerts_ === 'function'
      ? getActivePolicy37BlockingAlerts_(progressRows)
      : {};
    Object.keys(p37Alerts || {}).forEach(function (em) {
      if (p37Alerts[em] && p37Alerts[em].blocksTaEligibility) {
        policy37BlockingByEmail[em] = {
          blocksTaEligibility: true,
          stage: p37Alerts[em].stage || '',
          stageLabel: p37Alerts[em].stageLabel || ''
        };
      }
    });
    if (typeof applyPolicy37EligibilityToApplications_ === 'function') {
      applications = applyPolicy37EligibilityToApplications_(applications, p37Alerts);
    }
  } catch (e) {}
  const rawAssignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
    if (String(a.Cycle_ID || '').trim() !== String(targetCycle).trim()) return false;
    if (typeof quarterBelongsToCycle_ === 'function' && !quarterBelongsToCycle_(a.Quarter, targetCycleObj)) return false;
    return true;
  }).map(function (a) {
    const patch = {
      Cycle_ID: String(a.Cycle_ID || '').trim(),
      Assignment_Status: String(a.Assignment_Status || 'PROPOSED').trim().toUpperCase()
    };
    if (typeof formatCanonicalQuarterCode_ === 'function' && a.Quarter) {
      patch.Quarter = formatCanonicalQuarterCode_(a.Quarter, targetCycleObj);
    }
    return Object.assign({}, a, patch);
  });
  let ranked = readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS).filter(function (r) {
    if (String(r.Cycle_ID || '').trim() !== String(targetCycle).trim()) return false;
    if (typeof quarterBelongsToCycle_ === 'function' && !quarterBelongsToCycle_(r.Quarter, targetCycleObj)) return false;
    return true;
  }).map(function (r) {
    const patch = { Cycle_ID: String(r.Cycle_ID || '').trim() };
    if (typeof formatCanonicalQuarterCode_ === 'function' && r.Quarter) {
      patch.Quarter = formatCanonicalQuarterCode_(r.Quarter, targetCycleObj);
    }
    return Object.assign({}, r, patch);
  });
  let offersHistory = [];
  try {
    offersHistory = readTabObjects_(CONFIG.TABS.OFFERS_HISTORY).filter(function (o) {
      return String(o.Cycle_ID || '').trim() === String(targetCycle).trim();
    });
  } catch (e) {}
  const assignmentsWithDeclines = attachDeclineReasonsToAssignments_(rawAssignments, offersHistory);
  // Wave AS item 3: the sent date shown on each assignment row comes from the same history rows.
  const assignments = attachNoticeSentToAssignments_(assignmentsWithDeclines, offersHistory);

  // Q5 + Q6 guardrail closure + AI2 email backfill sources
  let ledgerRows = [];
  let incomingRows = [];
  try {
    const ledgerTab = (CONFIG.TABS && CONFIG.TABS.STUDENT_FUNDING_LEDGER) || 'Student_Funding_Ledger';
    ledgerRows = readTabObjects_(ledgerTab);
  } catch (e) {}
  try {
    const incomingTab = (CONFIG.TABS && CONFIG.TABS.INCOMING_STUDENTS) || 'Incoming_Students';
    incomingRows = readTabObjects_(incomingTab);
  } catch (e) {}

  // Wave AI2 + AI3: Backfill missing legacy Ranked_Applicants emails by normalized name,
  // then deterministically deduplicate per (Course, Quarter) before analytics and UI render.
  const nameToEmailMap = buildNameToEmailLookup_({
    applications: applications,
    rankedApplicants: ranked,
    assignments: assignments,
    fundingLedger: ledgerRows,
    incomingStudents: incomingRows
  }, targetCycle);
  ranked = ranked.map(function (r) {
    const existingEm = normalizeCandidateEmailValue_(r.Email);
    if (existingEm) {
      return existingEm === String(r.Email || '') ? r : Object.assign({}, r, { Email: existingEm });
    }
    const nk = normalizeCandidateNameKey_(r.Applicant_Name);
    const resolved = nk ? nameToEmailMap[nk] : '';
    return resolved ? Object.assign({}, r, { Email: resolved }) : r;
  });
  if (typeof dedupeRankedApplicantsByCourseQuarter_ === 'function') {
    ranked = dedupeRankedApplicantsByCourseQuarter_(ranked, assignments);
  }

  markStep('Applications, assignments, ranking and ledgers');
  const rawForecast = readLiveForecastRows_();
  const cycleForecastRows = filterWorkbenchForecastRowsForCycle_(rawForecast, targetCycleObj);
  markStep('Course forecast');
  const cycleQuarterLabels = {
    AU: String(targetCycleObj.Quarter_AU || (canonForTarget && canonForTarget.AU) || '').trim(),
    WI: String(targetCycleObj.Quarter_WI || (canonForTarget && canonForTarget.WI) || '').trim(),
    SP: String(targetCycleObj.Quarter_SP || (canonForTarget && canonForTarget.SP) || '').trim()
  };
  let forecast = cycleForecastRows.map(function (r) {
    const p = String(r.Prefix || '').trim();
    const n = String(r['Course #'] || '').trim();
    const q = String(r.Quarter || '').trim();
    const y = String(r.Year || '').trim();
    const qk = q.slice(0, 2).toUpperCase();
    const rawQLabel = cycleQuarterLabels[qk] || (q + ' ' + y).trim();
    const canonQLabel = typeof formatCanonicalQuarterCode_ === 'function'
      ? formatCanonicalQuarterCode_(rawQLabel, targetCycleObj)
      : rawQLabel;
    return {
      quarterKey: qk,
      quarterLabel: canonQLabel,
      prefixKey: p.replace(/\s+/g, '').toUpperCase(),
      displayCode: (p + ' ' + n).trim(),
      normalizedCode: normCodeKey_(p + n),
      tasNeeded: Number(r['# TAs'] || 0)
    };
  }).filter(function (c) {
    if (!c.normalizedCode || !(c.tasNeeded > 0)) return false;
    if (typeof quarterBelongsToCycle_ === 'function' && !quarterBelongsToCycle_(c.quarterLabel, targetCycleObj)) return false;
    return true;
  });

  if (forecast.length === 0 && typeof deriveForecastFromRankedAndAssignments_ === 'function') {
    forecast = deriveForecastFromRankedAndAssignments_(ranked, assignments, targetCycleObj);
  }

  // Wave Z12: Filter out any course+quarter rows explicitly excluded by the GPC for this cycle
  if (typeof filterExcludedCourseFill_ === 'function') {
    forecast = filterExcludedCourseFill_(forecast, targetCycle, settings);
  } else if (settings && settings.EXCLUDED_COURSE_FILL_JSON) {
    try {
      const exclAll = JSON.parse(String(settings.EXCLUDED_COURSE_FILL_JSON));
      const exclForCycle = exclAll && typeof exclAll === 'object' ? exclAll[String(targetCycle || '').trim()] : null;
      if (exclForCycle && typeof exclForCycle === 'object') {
        forecast = forecast.filter(function (row) {
          const rawQ = String(row.quarterLabel || row.quarter || row.quarterKey || '').trim().toUpperCase();
          const qk = /^(AUT|AU|FA)/.test(rawQ) ? 'AU' : (/^(WIN|WI|WT)/.test(rawQ) ? 'WI' : (/^(SPR|SP)/.test(rawQ) ? 'SP' : (/^(SUM|SU)/.test(rawQ) ? 'SU' : rawQ.slice(0, 2))));
          const nc = String(row.displayCode || row.course || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
          return !exclForCycle[qk + '|' + nc];
        });
      }
    } catch (e) {}
  }

  let applicationEligibility = [];
  try {
    const eligTab = (CONFIG.TABS && CONFIG.TABS.APPLICATION_ELIGIBILITY) || 'Application_Eligibility';
    applicationEligibility = readTabObjects_(eligTab).filter(function (r) {
      return String(r.Cycle_ID || '').trim() === String(targetCycle).trim();
    });
  } catch (e) {}

  const analytics = computeWorkbenchAnalytics_(applications, assignments, forecast, targetCycleObj, ranked);

  if (typeof computeGuaranteedFundingCoverage_ === 'function') {
    analytics.guaranteedCoverage = computeGuaranteedFundingCoverage_(applications, assignments, targetCycleObj, ledgerRows, incomingRows);
  }

  const isDryRunCycle = String(targetCycleObj.Status || '').trim().toUpperCase() === 'DRY_RUN' ||
    /-DRYRUN$/i.test(String(targetCycleObj.Cycle_ID || '').trim());
  const safeModeActive = typeof isSafeModeActive_ === 'function'
    ? Boolean(isSafeModeActive_(settings, targetCycleObj))
    : (String(settings.SAFE_MODE_EMAIL_ONLY || '').trim().toUpperCase() === 'TRUE' || isDryRunCycle);

  let courseRows = [];
  let courseTitles = {};
  try {
    courseRows = readTabObjects_(CONFIG.TABS.COURSES);
    courseTitles = buildWorkbenchCourseTitlesMap_(courseRows);
  } catch (e) {}

  let prefillRows = [];
  try {
    const prefillTab = (CONFIG.TABS && CONFIG.TABS.STUDENT_TRANSCRIPT_PREFILL) || 'Student_Transcript_Prefill';
    prefillRows = readTabObjects_(prefillTab);
  } catch (e) {}
  let gradStudentsRows = [];
  try {
    const grId = settings.GRAD_REVIEW_SPREADSHEET_ID;
    const grStudentsTab = settings.GRAD_REVIEW_STUDENTS_SHEET || 'Students';
    let cachedGr = (typeof uwGetExternalTabCache_ === 'function' && grId)
      ? uwGetExternalTabCache_(grId, grStudentsTab)
      : null;
    if (!cachedGr && grId && typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(grId, [{ tab: grStudentsTab, range: 'A:T' }], { label: 'Graduate Review' });
      cachedGr = typeof uwGetExternalTabCache_ === 'function' ? uwGetExternalTabCache_(grId, grStudentsTab) : null;
    }
    if (Array.isArray(cachedGr)) {
      gradStudentsRows = cachedGr;
    } else {
      const grSs = (typeof uwOpenSpreadsheet_ === 'function' ? uwOpenSpreadsheet_(grId, 'Graduate Review') : SpreadsheetApp.openById(grId));
      const grSh = grSs.getSheetByName(grStudentsTab);
      if (grSh && grSh.getLastRow() >= 2) {
        const data = grSh.getDataRange().getValues();
        const hdrs = data.shift().map(function (h) { return String(h || '').trim(); });
        gradStudentsRows = data.map(function (r) {
          const obj = {};
          hdrs.forEach(function (h, i) { obj[h] = r[i]; });
          return obj;
        });
        if (typeof uwSetExternalTabCache_ === 'function' && grId) uwSetExternalTabCache_(grId, grStudentsTab, gradStudentsRows);
      }
    }
  } catch (e) {}
  markStep('Fill counts, courses, transcripts and Graduate Review roster');
  const mygradLinksByEmail = buildMyGradLinksMap_(prefillRows, incomingRows, gradStudentsRows);
  const seniorityAudit = buildSeniorityMismatchAudit_(applications, gradStudentsRows);

  // Wave AI2: Backfill any still-blank Ranked_Applicants emails from Grad Review Students roster
  if (gradStudentsRows.length && ranked.some(function (r) { return !normalizeCandidateEmailValue_(r.Email); })) {
    const grNameMap = buildNameToEmailLookup_({ gradStudents: gradStudentsRows }, targetCycle);
    ranked = ranked.map(function (r) {
      if (normalizeCandidateEmailValue_(r.Email)) return r;
      const nk = normalizeCandidateNameKey_(r.Applicant_Name);
      return (nk && grNameMap[nk]) ? Object.assign({}, r, { Email: grNameMap[nk] }) : r;
    });
    if (typeof dedupeRankedApplicantsByCourseQuarter_ === 'function') {
      ranked = dedupeRankedApplicantsByCourseQuarter_(ranked, assignments);
    }
  }

  const priorTaCountByEmail = {};
  try {
    const histCounts = {};
    readTabObjects_(CONFIG.TABS.STUDENT_TA_HISTORY).forEach(function (h) {
      const em = String(h.Student_Email || '').trim().toLowerCase();
      if (em) histCounts[em] = (histCounts[em] || 0) + 1;
    });
    Object.keys(histCounts).forEach(function (em) { priorTaCountByEmail[em] = histCounts[em]; });
  } catch (e) {}
  applications.forEach(function (a) {
    const em = String(a.Student_Email || '').trim().toLowerCase();
    if (!em) return;
    if (a.Prior_TA_Count !== '' && a.Prior_TA_Count !== null && a.Prior_TA_Count !== undefined) {
      priorTaCountByEmail[em] = Number(a.Prior_TA_Count);
    }
  });

  let actionTimestamps = buildWorkbenchActionTimestamps_([]);
  try {
    actionTimestamps = buildWorkbenchActionTimestamps_(readTabObjects_(CONFIG.TABS.AUDIT_LOG));
  } catch (e) {}

  const appUrl = getAppUrl_();
  let jobDescRows = [];
  try {
    jobDescRows = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS);
  } catch (e) {}
  markStep('Seniority check, TA history and audit log');
  const jobDescriptionSummary = buildJobDescriptionSummaryRows_(assignments, jobDescRows, appUrl);

  let rawCheckIns = [];
  try {
    const ciTab = (CONFIG.TABS && CONFIG.TABS.MID_QUARTER_CHECKINS) || 'Mid_Quarter_CheckIns';
    rawCheckIns = readTabObjects_(ciTab).filter(function (r) {
      return String(r.Cycle_ID || '').trim() === String(targetCycle).trim();
    });
  } catch (e) {}
  // Wave AP8: only the Graduate Program Coordinator and Graduate Program Advisor read what
  // a TA wrote. For any other administrator the text is removed here, on the server.
  const midQuarterResponsesVisible = typeof canReadMidQuarterResponses_ === 'function'
    ? canReadMidQuarterResponses_(email, settings)
    : false;
  if (!midQuarterResponsesVisible) {
    rawCheckIns = typeof withholdMidQuarterResponseText_ === 'function'
      ? withholdMidQuarterResponseText_(rawCheckIns)
      : [];
  }
  const midQuarterCheckIns = typeof buildMidQuarterSummaryRows_ === 'function'
    ? buildMidQuarterSummaryRows_(assignments, rawCheckIns, appUrl)
    : buildMidQuarterSummaryRowsFallback_(assignments, rawCheckIns, appUrl);
  const midQuarterSummary = { total: midQuarterCheckIns.length, submitted: 0, reviewed: 0, invited: 0, notSent: 0 };
  midQuarterCheckIns.forEach(function (r) {
    const st = String(r.status || 'NOT_SENT').toUpperCase();
    if (st === 'REVIEWED') midQuarterSummary.reviewed++;
    else if (st === 'SUBMITTED') midQuarterSummary.submitted++;
    else if (st === 'INVITED') midQuarterSummary.invited++;
    else midQuarterSummary.notSent++;
  });

  const bookmarkletLinks = (typeof BOOKMARKLET_README_URLS_ !== 'undefined' && BOOKMARKLET_README_URLS_)
    ? {
        installGuide: BOOKMARKLET_README_URLS_.installGuide || 'https://github.com/benmarwick/uw-anthro-web-helpers#how-to-install-a-bookmarklet',
        mygradTableAudit: BOOKMARKLET_README_URLS_.mygradTableAudit || 'https://github.com/benmarwick/uw-anthro-web-helpers#mygrad-table-audit-bookmarklet',
        timeScheduleSections: BOOKMARKLET_README_URLS_.timeScheduleSections || 'https://github.com/benmarwick/uw-anthro-web-helpers#time-schedule-sections-bookmarklet'
      }
    : {
        installGuide: 'https://github.com/benmarwick/uw-anthro-web-helpers#how-to-install-a-bookmarklet',
        mygradTableAudit: 'https://github.com/benmarwick/uw-anthro-web-helpers#mygrad-table-audit-bookmarklet',
        timeScheduleSections: 'https://github.com/benmarwick/uw-anthro-web-helpers#time-schedule-sections-bookmarklet'
      };

  let cycleSwitcher = null;
  try {
    const cal = typeof computeCurrentAcademicCalendar_ === 'function'
      ? computeCurrentAcademicCalendar_(new Date(), targetCycleObj)
      : null;
    if (typeof buildCycleSwitcherInfo_ === 'function') {
      cycleSwitcher = buildCycleSwitcherInfo_(allCycles, targetCycle, cal);
    } else {
      cycleSwitcher = buildWorkbenchCycleSwitcherFallback_(allCycles, targetCycle);
    }
  } catch (e) {
    cycleSwitcher = buildWorkbenchCycleSwitcherFallback_(allCycles, targetCycle);
  }

  markStep('Job descriptions and mid-quarter check-ins');
  let liveTaEvaluations = null;
  let safeModeEvaluations = null;
  if (safeModeActive || isDryRunCycle) {
    try {
      if (typeof getSafeModeEvaluationState_ === 'function') {
        safeModeEvaluations = getSafeModeEvaluationState_(targetCycle);
      }
    } catch (e) {}
  } else {
    try {
      if (typeof getLiveTaEvaluationsSummary === 'function') {
        liveTaEvaluations = getLiveTaEvaluationsSummary();
      }
    } catch (e) {}
  }

  const rosterAndCourses = buildWorkbenchRosterAndCourseOptions_(
    applications,
    ledgerRows,
    incomingRows,
    assignments,
    courseRows,
    forecast
  );

  let evalBundle = {
    rows: [],
    summary: {
      total: 0, completed: 0, inProgress: 0, notStarted: 0, escalated: 0,
      isSafeMode: Boolean(safeModeActive || isDryRunCycle),
      liveCount: 0, sandboxCount: 0, otherCyclesTotal: 0, otherCyclesTerms: []
    },
    sourceLabel: (safeModeActive || isDryRunCycle) ? 'Safe-Mode Sandbox (TA_Evaluations_SafeMode)' : 'Live TA Evaluation System (TA_Evaluations)',
    error: ''
  };
  try {
    if (typeof getWorkbenchTaEvaluations_ === 'function') {
      const loadedEvals = getWorkbenchTaEvaluations_(targetCycleObj, Boolean(safeModeActive || isDryRunCycle), appUrl, settings);
      if (loadedEvals && typeof loadedEvals === 'object') {
        evalBundle = loadedEvals;
      }
    }
  } catch (e) {
    evalBundle.error = e && e.message ? e.message : String(e);
  }

  let taEvalDeadlines = {
    exists: false,
    settingsTabUrl: (settings && settings.TA_EVAL_SPREADSHEET_ID)
      ? ('https://docs.google.com/spreadsheets/d/' + settings.TA_EVAL_SPREADSHEET_ID + '/edit')
      : '',
    stepDaysBeforeEnd: { prof_eval: 14, ta_respond: 7, prof_sign: 0 },
    quarterEndDates: typeof QUARTER_END_DATES_ !== 'undefined' ? Object.assign({}, QUARTER_END_DATES_) : {},
    termDueDates: {}
  };
  let parsedEvalSettings = {
    stepDaysBeforeEnd: taEvalDeadlines.stepDaysBeforeEnd,
    quarterEndDates: taEvalDeadlines.quarterEndDates,
    minStepDays: 3,
    dueDays: 14
  };
  try {
    if (typeof readExternalTaEvalSettings_ === 'function') {
      const extSet = readExternalTaEvalSettings_(settings);
      if (extSet && typeof extSet === 'object') {
        parsedEvalSettings = (extSet.parsed && typeof extSet.parsed === 'object') ? extSet.parsed : parsedEvalSettings;
        taEvalDeadlines = {
          exists: Boolean(extSet.exists),
          settingsTabUrl: extSet.settingsTabUrl || taEvalDeadlines.settingsTabUrl,
          stepDaysBeforeEnd: (parsedEvalSettings && parsedEvalSettings.stepDaysBeforeEnd) || { prof_eval: 14, ta_respond: 7, prof_sign: 0 },
          quarterEndDates: (parsedEvalSettings && parsedEvalSettings.quarterEndDates) || taEvalDeadlines.quarterEndDates,
          termDueDates: {}
        };
      }
    }
  } catch (e) {}
  taEvalDeadlines.termDueDates = buildWorkbenchEvalTermDueDates_(
    Array.isArray(evalBundle.rows) ? evalBundle.rows : [],
    targetCycleObj,
    parsedEvalSettings
  );
  const launchEvalDeadlinesUrl = (appUrl || '') + '?view=launch&cycle=' + encodeURIComponent(targetCycle) + '&section=eval-deadlines';

  markStep('TA evaluation data');
  let assignmentDecisions = buildAssignmentDecisionsIndex_([], targetCycle);
  try {
    const decTab = (CONFIG.TABS && CONFIG.TABS.ASSIGNMENT_DECISION_LOG) || 'Assignment_Decision_Log';
    const decisionRows = readTabObjects_(decTab);
    assignmentDecisions = buildAssignmentDecisionsIndex_(decisionRows, targetCycle);
  } catch (e) {}

  // Wave AX Part 1: Fold Annual_Offers summary into getWorkbenchData so the page avoids a 2nd post-load RPC.
  let annualOffers = [];
  try {
    const aoTab = (CONFIG.TABS && CONFIG.TABS.ANNUAL_OFFERS) || 'Annual_Offers';
    const aoRows = readTabObjects_(aoTab);
    annualOffers = typeof summarizeAnnualOffersForWorkbench_ === 'function'
      ? summarizeAnnualOffersForWorkbench_(aoRows, targetCycle)
      : [];
  } catch (e) {}

  const result = {
    viewerEmail: email,
    appUrl: appUrl,
    // Wave AQ2: the status strip for the year this data describes (the page can change year without reloading).
    statusStripHtml: typeof taStatusStripHtmlFor_ === 'function' ? taStatusStripHtmlFor_(settings, targetCycle, allCycles) : null,
    // Wave AQ9: where the time went, for the staff timing readout (address ends with &timing=1).
    loadTiming: typeof uwTimingReport_ === 'function' ? uwTimingReport_() : null,
    cycle: targetCycleObj,
    // Wave AS item 3: where the calendar stands, so the page can open on the tab with work waiting. No spreadsheet read.
    academicCalendar: typeof computeAcademicQuarterStatus_ === 'function' ? computeAcademicQuarterStatus_(null, targetCycleObj) : null,
    annualOffers: annualOffers,
    promotedFromCycleId: promotedFromCycleId || '',
    cycleSwitcher: cycleSwitcher,
    safeModeActive: safeModeActive,
    isDryRunCycle: isDryRunCycle,
    liveTaEvaluations: liveTaEvaluations,
    safeModeEvaluations: safeModeEvaluations,
    taEvaluations: Array.isArray(evalBundle.rows) ? evalBundle.rows : [],
    taEvaluationsSummary: evalBundle.summary || {
      total: 0, completed: 0, inProgress: 0, notStarted: 0, escalated: 0,
      isSafeMode: Boolean(safeModeActive || isDryRunCycle),
      liveCount: 0, sandboxCount: 0, otherCyclesTotal: 0, otherCyclesTerms: []
    },
    taEvaluationsSourceLabel: String(evalBundle.sourceLabel || ''),
    taEvaluationsError: String(evalBundle.error || ''),
    taEvalWebAppUrl: String(settings.TA_EVAL_WEB_APP_URL || (typeof CONFIG !== 'undefined' && CONFIG.TA_EVAL_WEB_APP_URL) || '').trim(),
    taEvalDeadlines: taEvalDeadlines,
    launchEvalDeadlinesUrl: launchEvalDeadlinesUrl,
    studentRosterOptions: rosterAndCourses.studentRosterOptions,
    knownCourseOptions: rosterAndCourses.knownCourseOptions,
    courseTitles: courseTitles,
    mygradLinksByEmail: mygradLinksByEmail,
    seniorityAudit: seniorityAudit,
    priorTaCountByEmail: priorTaCountByEmail,
    actionTimestamps: actionTimestamps,
    jobDescriptionSummary: jobDescriptionSummary,
    midQuarterCheckIns: midQuarterCheckIns,
    midQuarterResponsesVisible: midQuarterResponsesVisible,
    midQuarterSummary: midQuarterSummary,
    bookmarkletLinks: bookmarkletLinks,
    policy37BlockingByEmail: policy37BlockingByEmail,
    assignmentDecisions: assignmentDecisions,
    offersHistory: buildWorkbenchOffersHistoryRows_(offersHistory),
    // Wave AX Part 3: Slim raw applications & applicationEligibility arrays (workbenchApplications holds the full UI rows).
    applications: applications.map(function (a) {
      const slim = Object.assign({}, a);
      delete slim.Prior_TA_Courses_JSON;
      delete slim.Additional_Details;
      delete slim.Funding_OCR_Excerpt;
      return slim;
    }),
    workbenchApplications: buildWorkbenchApplicationsRows_(
      allCycleApplications,
      applicationEligibility,
      ledgerRows,
      seniorityAudit,
      priorTaCountByEmail,
      mygradLinksByEmail,
      policy37BlockingByEmail,
      assignments,
      cycle
    ),
    applicationEligibility: applicationEligibility.map(function (el) {
      return {
        Student_Email: el.Student_Email || '',
        Subfield: el.Subfield || '',
        Criterion_ID: el.Criterion_ID || '',
        Rendered_Label: el.Rendered_Label || ''
      };
    }),
    assignments: assignments,
    rankedApplicants: ranked,
    analytics: analytics,
    masterLinks: {
      timesheetUrl: 'https://docs.google.com/spreadsheets/d/' + settings.MASTER_TIMESHEET_ID + '/edit',
      part1DocUrl: settings.PART1_DOC_ID ? 'https://docs.google.com/document/d/' + settings.PART1_DOC_ID + '/edit' : ''
    }
  };
  if (typeof uwPutViewSnapshot_ === 'function') {
    const resolvedId = String((result.cycle && result.cycle.Cycle_ID) || cacheCycleId || '').trim();
    uwPutViewSnapshot_('workbench', resolvedId, email, settings, result);
    if (cacheCycleId && cacheCycleId !== resolvedId) {
      uwPutViewSnapshot_('workbench', cacheCycleId, email, settings, result);
    }
  }
  return result;
}

/**
 * Wave X9: Pure helper computing formatted short TA evaluation due dates
 * (`profEval`, `taRespond`, `profSign`, plus `quarterEnd`) for every distinct
 * term in `evalRows` and the active cycle's canonical AU/WI/SP quarters.
 */
function buildWorkbenchEvalTermDueDates_(evalRows, cycleObj, evalSettings, nowDate) {
  const refDate = (nowDate && typeof nowDate.getTime === 'function' && !isNaN(nowDate.getTime()))
    ? new Date(nowDate.getTime())
    : new Date();
  const es = (evalSettings && typeof evalSettings === 'object') ? evalSettings : {};
  const dayMs = 24 * 60 * 60 * 1000;
  const daysShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function fallbackQuarterKey(rawTerm) {
    const m = String(rawTerm || '').trim().match(/^(autumn|aut|au|fall|fa|winter|win|wi|spring|spr|sp|summer|sum|su)\.?\s*'?\s*(\d{4}|\d{2})$/i);
    if (!m) return null;
    const q = m[1].toLowerCase();
    const name = /^(au|fa)/.test(q) ? 'Autumn' : /^wi/.test(q) ? 'Winter' : /^sp/.test(q) ? 'Spring' : 'Summer';
    return name + ' ' + (m[2].length === 2 ? '20' + m[2] : m[2]);
  }

  function resolveQuarterKey(term) {
    if (typeof quarterKey_ === 'function') return quarterKey_(term);
    return fallbackQuarterKey(term);
  }

  function parseIsoEnd(iso) {
    const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 20, 0, 0));
  }

  function resolveEndDate(term, qKey) {
    if (qKey && es.quarterEndDates && es.quarterEndDates[qKey]) {
      const parsed = parseIsoEnd(es.quarterEndDates[qKey]);
      if (parsed) return parsed;
    }
    if (typeof quarterEndDate_ === 'function') {
      const d = quarterEndDate_(term);
      if (d instanceof Date && !isNaN(d.getTime())) return d;
    }
    if (qKey && typeof QUARTER_END_DATES_ !== 'undefined' && QUARTER_END_DATES_[qKey]) {
      return parseIsoEnd(QUARTER_END_DATES_[qKey]);
    }
    return null;
  }

  function resolveStepDate(term, step, endDate) {
    if (typeof liveTaEvalDueDate_ === 'function') {
      return liveTaEvalDueDate_(term, step, refDate, es);
    }
    const dueDays = (es.dueDays !== undefined && es.dueDays !== null) ? Number(es.dueDays) : 14;
    if (!endDate || isNaN(endDate.getTime()) || endDate.getTime() < refDate.getTime()) {
      return new Date(refDate.getTime() + dueDays * dayMs);
    }
    const offsets = es.stepDaysBeforeEnd || {};
    const defOff = step === 'prof_eval' ? 14 : (step === 'ta_respond' ? 7 : 0);
    const daysBefore = (offsets[step] !== undefined && offsets[step] !== null) ? Number(offsets[step]) : defOff;
    const minStepDays = (es.minStepDays !== undefined && es.minStepDays !== null) ? Number(es.minStepDays) : 3;
    return new Date(Math.max(endDate.getTime() - daysBefore * dayMs, refDate.getTime() + minStepDays * dayMs));
  }

  function fmtShort(dateObj) {
    if (!(dateObj instanceof Date) || isNaN(dateObj.getTime())) return '';
    if (typeof formatLiveEvalDueDate_ === 'function') return formatLiveEvalDueDate_(dateObj, 'short');
    return daysShort[dateObj.getUTCDay()] + ', ' + monthsShort[dateObj.getUTCMonth()] + ' ' + dateObj.getUTCDate();
  }

  const terms = [];
  const seen = new Set();
  function addTerm(raw) {
    const t = String(raw || '').trim();
    if (!t || seen.has(t)) return;
    seen.add(t);
    terms.push(t);
  }

  (evalRows || []).forEach(function (r) {
    if (r && r.term) addTerm(r.term);
  });
  if (cycleObj && typeof cycleObj === 'object') {
    addTerm(cycleObj.Quarter_AU);
    addTerm(cycleObj.Quarter_WI);
    addTerm(cycleObj.Quarter_SP);
  }

  const out = {};
  terms.forEach(function (term) {
    const qKey = resolveQuarterKey(term);
    const endDate = resolveEndDate(term, qKey);
    const entry = {
      term: term,
      quarterKey: qKey || term,
      quarterEnd: endDate ? fmtShort(endDate) : '',
      profEval: fmtShort(resolveStepDate(term, 'prof_eval', endDate)),
      taRespond: fmtShort(resolveStepDate(term, 'ta_respond', endDate)),
      profSign: fmtShort(resolveStepDate(term, 'prof_sign', endDate))
    };
    out[term] = entry;
    if (qKey && !out[qKey]) out[qKey] = entry;
  });
  return out;
}

/**
 * Wave V2: Pure helper building deduplicated sorted student roster options and
 * known course options for the Workbench "+ Add TA / Course Row" modal datalists.
 */
function buildWorkbenchRosterAndCourseOptions_(applications, ledgerRows, incomingRows, assignments, courseRows, forecast) {
  const studentsByKey = {};
  function addStudent(name, email, program) {
    const em = String(email || '').trim().toLowerCase();
    const nm = String(name || '').trim();
    const pr = String(program || '').trim();
    if (!em && !nm) return;
    const key = em || ('name:' + nm.toLowerCase());
    if (!studentsByKey[key]) {
      studentsByKey[key] = { name: nm || em, email: em, program: pr };
    } else {
      if (nm && (!studentsByKey[key].name || studentsByKey[key].name === studentsByKey[key].email)) {
        studentsByKey[key].name = nm;
      }
      if (pr && !studentsByKey[key].program) studentsByKey[key].program = pr;
    }
  }

  (applications || []).forEach(function (a) {
    const nm = (String(a.First_Name || '').trim() + ' ' + String(a.Last_Name || '').trim()).trim() || String(a.Student_Name || '').trim();
    addStudent(nm, a.Student_Email, a.Program);
  });
  (ledgerRows || []).forEach(function (r) {
    addStudent(r.Student_Name || r.Name, r.Student_Email || r.Email, r.Program);
  });
  (incomingRows || []).forEach(function (r) {
    const nm = String(r.Student_Name || r.Full_Name || '').trim() ||
      (String(r.First_Name || '').trim() + ' ' + String(r.Last_Name || '').trim()).trim();
    addStudent(nm, r.Student_Email || r.UW_Email || r.Email, r.Program);
  });
  (assignments || []).forEach(function (a) {
    addStudent(a.TA_Name, a.TA_Email, a.TA_Program);
  });

  const studentRosterOptions = Object.keys(studentsByKey).map(function (k) {
    return studentsByKey[k];
  }).sort(function (a, b) {
    return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }) ||
      String(a.email || '').localeCompare(String(b.email || ''));
  });

  const coursesByKey = {};
  function addCourse(code, title, instrName, instrEmail) {
    const c = String(code || '').trim().replace(/\s+/g, ' ').toUpperCase();
    if (!c) return;
    const key = typeof normSimpleCourseKey_ === 'function' ? normSimpleCourseKey_(c) : c.replace(/[^A-Z0-9]/g, '');
    if (!key) return;
    const t = String(title || '').trim();
    const iname = String(instrName || '').trim();
    const iemail = String(instrEmail || '').trim();
    if (!coursesByKey[key]) {
      coursesByKey[key] = { code: c, title: t, instructorName: iname, instructorEmail: iemail };
    } else {
      if (t && !coursesByKey[key].title) coursesByKey[key].title = t;
      if (iname && !coursesByKey[key].instructorName) coursesByKey[key].instructorName = iname;
      if (iemail && !coursesByKey[key].instructorEmail) coursesByKey[key].instructorEmail = iemail;
    }
  }

  (courseRows || []).forEach(function (c) {
    const code = c.Course_Code || ((String(c.Prefix || '').trim() + ' ' + String(c.Course_Number || c['Course #'] || '').trim()).trim());
    const leadInstr = String(c.Instructor_Name || c.Lead_Instructors || '').split(/[;,]/)[0].trim();
    addCourse(code, c.Course_Title || c.Title || '', leadInstr, c.Instructor_Email || '');
  });
  (forecast || []).forEach(function (f) {
    addCourse(f.displayCode || f.Course_Code, f.title || '', f.instructorName || '', f.instructorEmail || '');
  });
  (assignments || []).forEach(function (a) {
    addCourse(a.Course_Code, '', a.Instructor_Name || '', a.Instructor_Email || '');
  });

  const knownCourseOptions = Object.keys(coursesByKey).map(function (k) {
    return coursesByKey[k];
  }).sort(function (a, b) {
    return String(a.code || '').localeCompare(String(b.code || ''), undefined, { numeric: true });
  });

  return {
    studentRosterOptions: studentRosterOptions,
    knownCourseOptions: knownCourseOptions
  };
}

/**
 * Wave V2: Admin-gated endpoint allowing the GPC to manually add a new TA
 * and/or course row (including brand-new courses not yet in Courses) directly
 * to Assignments from the Allocation Workbench.
 */
function addManualAssignmentRow(payload) {
  const actor = assertAdmin_();
  const p = payload && typeof payload === 'object' ? payload : {};

  const rawQuarter = String(p.quarter || '').trim();
  const courseCode = String(p.courseCode || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!rawQuarter) throw new Error('Quarter is required.');
  if (!courseCode) throw new Error('Course code is required.');

  const taEmail = String(p.taEmail || '').trim().toLowerCase();
  if (taEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(taEmail)) {
    throw new Error('TA email must be a valid email address (got: ' + taEmail + ').');
  }

  const allowedStatuses = [
    'PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT', 'CHANGE_PENDING',
    'CHANGE_SENT', 'ACCEPTED', 'DECLINED', 'ACTIVE', 'COMPLETED'
  ];
  const status = String(p.status || 'PROPOSED').trim().toUpperCase() || 'PROPOSED';
  if (allowedStatuses.indexOf(status) === -1) {
    throw new Error('Invalid assignment status: ' + status);
  }

  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    const activeCycle = getActiveCycleRow_();
    const targetCycle = String(p.cycleId || (activeCycle && activeCycle.Cycle_ID) || '').trim();
    if (!targetCycle) throw new Error('Could not determine the academic year.');

    let allCycles = [];
    try {
      allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
    } catch (e) {}
    let targetCycleObj = (activeCycle && String(activeCycle.Cycle_ID || '').trim() === targetCycle)
      ? Object.assign({}, activeCycle)
      : (allCycles.find(function (c) { return String(c.Cycle_ID || '').trim() === targetCycle; }) || Object.assign({}, activeCycle || {}, { Cycle_ID: targetCycle }));

    const canonQuarter = typeof formatCanonicalQuarterCode_ === 'function'
      ? formatCanonicalQuarterCode_(rawQuarter, targetCycleObj)
      : rawQuarter;
    const qKey = typeof normalizeQuarterKey_ === 'function'
      ? normalizeQuarterKey_(canonQuarter)
      : canonQuarter.slice(0, 2).toUpperCase();

    const defaultDates = typeof defaultCycleDatesFor_ === 'function' ? (defaultCycleDatesFor_(targetCycle) || {}) : {};
    const contractCol = 'Contract_Start_' + qKey;
    const contractStart = String(
      p.contractStartDate ||
      (targetCycleObj && targetCycleObj[contractCol]) ||
      defaultDates[contractCol] ||
      ''
    ).trim();

    const normCode = typeof normSimpleCourseKey_ === 'function'
      ? normSimpleCourseKey_(courseCode)
      : courseCode.replace(/[^A-Z0-9]/g, '');
    const matchKey = typeof courseQuarterMatchKey_ === 'function'
      ? courseQuarterMatchKey_(courseCode, canonQuarter)
      : (normCode + '|' + qKey);

    const existingRows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
    const existingIds = new Set();
    let maxSlot = 0;
    existingRows.forEach(function (r) {
      const rid = String(r.Assignment_ID || '').trim();
      if (rid) existingIds.add(rid);
      if (String(r.Cycle_ID || '').trim() !== targetCycle) return;
      const rk = typeof courseQuarterMatchKey_ === 'function'
        ? courseQuarterMatchKey_(r.Course_Code, r.Quarter)
        : ((typeof normSimpleCourseKey_ === 'function' ? normSimpleCourseKey_(r.Course_Code) : String(r.Course_Code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase()) + '|' + String(r.Quarter || '').slice(0, 2).toUpperCase());
      if (rk === matchKey) {
        const sIdx = Number(r.Slot_Index || 1);
        if (sIdx > maxSlot) maxSlot = sIdx;
      }
    });
    const slotIndex = maxSlot + 1;

    let assignmentId = 'ASG-' + targetCycle + '-' + normCode + '-' + qKey + '-' + slotIndex;
    let suffix = 2;
    while (existingIds.has(assignmentId)) {
      assignmentId = 'ASG-' + targetCycle + '-' + normCode + '-' + qKey + '-' + slotIndex + '-' + suffix;
      suffix++;
    }

    // Check Guaranteed_Funding_Quarter across Applications, Student_Funding_Ledger, and Incoming_Students
    let isFunded = false;
    let taProgram = String(p.taProgram || '').trim();
    let taName = String(p.taName || '').trim();
    const truthyYes = function (v) {
      const s = String(v || '').trim().toLowerCase();
      return v === true || s === 'yes' || s === 'true' || s === '1' || s === 'funded' || s === 'y';
    };

    if (taEmail) {
      try {
        const apps = readTabObjects_(CONFIG.TABS.APPLICATIONS);
        const appHit = apps.find(function (a) {
          return String(a.Cycle_ID || '').trim() === targetCycle &&
            String(a.Student_Email || '').trim().toLowerCase() === taEmail;
        }) || apps.find(function (a) {
          return String(a.Student_Email || '').trim().toLowerCase() === taEmail;
        });
        if (appHit) {
          if (!taName) taName = (String(appHit.First_Name || '').trim() + ' ' + String(appHit.Last_Name || '').trim()).trim();
          if (!taProgram) taProgram = String(appHit.Program || '').trim();
          if (typeof effectiveFundedFlags_ === 'function') {
            const flags = effectiveFundedFlags_(appHit);
            if (flags && flags[qKey]) isFunded = true;
          } else if (truthyYes(appHit['Funding_' + qKey]) || truthyYes(appHit['Guaranteed_' + qKey])) {
            isFunded = true;
          }
        }
      } catch (e) {}

      if (!isFunded || !taProgram || !taName) {
        try {
          const ledgerTab = (CONFIG.TABS && CONFIG.TABS.STUDENT_FUNDING_LEDGER) || 'Student_Funding_Ledger';
          const ledger = readTabObjects_(ledgerTab);
          const baseCycle = targetCycle.replace(/-DRYRUN$/i, '');
          ledger.forEach(function (r) {
            if (String(r.Student_Email || r.Email || '').trim().toLowerCase() !== taEmail) return;
            if (!taName && (r.Student_Name || r.Name)) taName = String(r.Student_Name || r.Name).trim();
            if (!taProgram && r.Program) taProgram = String(r.Program).trim();
            const rCycle = String(r.Cycle_ID || '').trim().replace(/-DRYRUN$/i, '');
            if (rCycle && rCycle !== baseCycle) return;
            const st = String(r.Verification_Status || r.Status || '').trim().toUpperCase();
            if (st === 'DENIED' || st === 'REVOKED' || st === 'INACTIVE') return;
            if (truthyYes(r['Funded_' + qKey]) || truthyYes(r[qKey]) || truthyYes(r['Guaranteed_' + qKey])) {
              isFunded = true;
            }
          });
        } catch (e) {}
      }

      if (!isFunded || !taProgram || !taName) {
        try {
          const incomingTab = (CONFIG.TABS && CONFIG.TABS.INCOMING_STUDENTS) || 'Incoming_Students';
          const incoming = readTabObjects_(incomingTab);
          incoming.forEach(function (r) {
            if (String(r.Student_Email || r.UW_Email || r.Email || '').trim().toLowerCase() !== taEmail) return;
            if (!taName) {
              taName = String(r.Student_Name || r.Full_Name || '').trim() ||
                (String(r.First_Name || '').trim() + ' ' + String(r.Last_Name || '').trim()).trim();
            }
            if (!taProgram && r.Program) taProgram = String(r.Program).trim();
            if (truthyYes(r['Funded_' + qKey]) || truthyYes(r['Funding_' + qKey]) || truthyYes(r.Guaranteed_Funding)) {
              isFunded = true;
            }
          });
        } catch (e) {}
      }
    }

    const guaranteedFundingQuarter = isFunded ? 'Yes' : 'No';

    // Check whether courseCode exists in Courses catalog
    let isNewCourse = true;
    try {
      const catalog = readTabObjects_(CONFIG.TABS.COURSES);
      isNewCourse = !catalog.some(function (c) {
        const rawC = c.Course_Code || ((String(c.Prefix || '').trim() + ' ' + String(c.Course_Number || c['Course #'] || '').trim()).trim());
        const keyC = typeof normSimpleCourseKey_ === 'function'
          ? normSimpleCourseKey_(rawC)
          : String(rawC || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
        return keyC && keyC === normCode;
      });
    } catch (e) {}

    const nowIso = new Date().toISOString();
    const record = {
      Assignment_ID: assignmentId,
      Cycle_ID: targetCycle,
      Quarter: canonQuarter,
      Course_Code: courseCode,
      Slot_Index: slotIndex,
      Meeting_Schedule: String(p.meetingSchedule || '').trim(),
      Instructor_Name: String(p.instructorName || '').trim(),
      Instructor_Email: String(p.instructorEmail || '').trim(),
      TA_Name: taName,
      TA_Email: taEmail,
      TA_Program: taProgram,
      Guaranteed_Funding_Quarter: guaranteedFundingQuarter,
      Credential_Strength: 'Manual Override',
      Assignment_Source: 'Manual Override',
      Contract_Start_Date: contractStart,
      Assignment_Status: status,
      Offer_Token: '',
      Timesheet_File_ID: '',
      Timesheet_URL: '',
      Job_Desc_Status: 'NOT_SENT',
      Job_Desc_Token: '',
      Job_Desc_PDF_URL: '',
      Eval_ID: '',
      Eval_Status: '',
      Eval_Timesheet_Uploaded: '',
      Eval_PDF_URL: '',
      Last_Email_Type: '',
      Last_Email_Sent_At: '',
      GPC_Notes: String(p.gpcNotes || '').trim(),
      Updated_At: nowIso,
      Updated_By: actor
    };

    appendTabObject_(CONFIG.TABS.ASSIGNMENTS, record);
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
      SpreadsheetApp.flush();
    }

    logAudit_(
      'ADD_MANUAL_ASSIGNMENT',
      'Assignment',
      assignmentId,
      '',
      courseCode + ' (' + canonQuarter + ') ' + (taName || taEmail || 'Unassigned'),
      {
        actor: actor,
        cycleId: targetCycle,
        slotIndex: slotIndex,
        status: status,
        isNewCourse: isNewCourse,
        guaranteedFundingQuarter: guaranteedFundingQuarter
      }
    );

    return {
      success: true,
      assignmentId: assignmentId,
      slotIndex: slotIndex,
      quarter: canonQuarter,
      courseCode: courseCode,
      isNewCourse: isNewCourse,
      guaranteedFundingQuarter: guaranteedFundingQuarter,
      row: record
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Internal shared slot-assignment helper (caller holds script lock).
 * Reused by both assignCandidateToCourseSlot and updateRankedCandidateStatus.
 */
function upsertCandidateIntoCourseSlotLocked_(payload, actor, targetCycle, targetCycleObj) {
  const courseCode = String((payload && payload.courseCode) || '').trim();
  const rawQuarter = String((payload && payload.quarter) || '').trim();
  const quarter = (typeof formatCanonicalQuarterCode_ === 'function' && rawQuarter)
    ? formatCanonicalQuarterCode_(rawQuarter, targetCycleObj)
    : rawQuarter;
  const slotIndex = Math.max(1, Number((payload && payload.slotIndex) || 1));
  const rawTaName = String((payload && payload.taName) || '').trim();
  const taEmail = resolveCandidateEmailFromWorkbook_(payload && payload.taEmail, rawTaName, targetCycle);
  const taNameKey = normalizeCandidateNameKey_(rawTaName);
  const normQKey = normSimpleQuarterKey_(quarter);
  const normCKey = normSimpleCourseKey_(courseCode);
  const matchKey = normCKey + '|' + normQKey;

  // Enrich candidate details from Ranked_Applicants & Applications when omitted
  const allRankedRows = readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS);
  const matchingRankedRows = allRankedRows.filter(function (r) {
    if (!r || !r._rowNumber) return false;
    const rk = normSimpleCourseKey_(r.Course) + '|' + normSimpleQuarterKey_(r.Quarter);
    if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== matchKey) return false;
    const rEm = normalizeCandidateEmailValue_(r.Email);
    const rNk = normalizeCandidateNameKey_(r.Applicant_Name);
    if (taEmail && rEm && rEm === taEmail) return true;
    if (taNameKey && rNk && rNk === taNameKey) return true;
    return false;
  });
  const rankedRow = matchingRankedRows.find(function (r) { return Boolean(normalizeCandidateEmailValue_(r.Email)); }) ||
    matchingRankedRows[0] || null;

  const appRow = readTabObjects_(CONFIG.TABS.APPLICATIONS).find(function (a) {
    if (String(a.Cycle_ID || '').trim() !== targetCycle) return false;
    const aEm = normalizeCandidateEmailValue_(a.Student_Email);
    if (taEmail && aEm === taEmail) return true;
    if (!taEmail && taNameKey) {
      const aNk = normalizeCandidateNameKey_((String(a.First_Name || '') + ' ' + String(a.Last_Name || '')).trim());
      return aNk === taNameKey;
    }
    return false;
  }) || null;

  const qk = normQKey;
  let derivedFunding = 'No';
  if (rankedRow && rankedRow.Guaranteed_Funding) {
    derivedFunding = String(rankedRow.Guaranteed_Funding);
  } else if (appRow && typeof effectiveFundedFlags_ === 'function') {
    const f = effectiveFundedFlags_(appRow);
    derivedFunding = f[qk] ? 'Yes' : 'No';
  }

  const derivedName = rawTaName || (rankedRow && rankedRow.Applicant_Name) ||
    (appRow ? (String(appRow.First_Name || '') + ' ' + String(appRow.Last_Name || '')).trim() : '') ||
    taEmail;
  const derivedNameKey = normalizeCandidateNameKey_(derivedName);
  const derivedProgram = (rankedRow && rankedRow.Program) || (appRow && appRow.Program) || '';
  const derivedStrength = (rankedRow && rankedRow.Credential_Strength) || 'Manual Override';

  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const headers = readLiveTabHeaders_(asgTab, SHEET_SCHEMAS_.Assignments);
  const existingRows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const inactiveStatuses = { DECLINED: 1, CANCELLED: 1, CANCELED: 1 };

  // Capture candidate's prior state for this course+quarter before mutating
  const candidatePriorAsgs = existingRows.filter(function (r) {
    const rk = normSimpleCourseKey_(r.Course_Code) + '|' + normSimpleQuarterKey_(r.Quarter);
    if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== matchKey) return false;
    const rEm = normalizeCandidateEmailValue_(r.TA_Email);
    const rNk = normalizeCandidateNameKey_(r.TA_Name);
    if (taEmail && rEm && rEm === taEmail) return true;
    if (!rEm && derivedNameKey && rNk && rNk === derivedNameKey) return true;
    return false;
  });
  const activeCandidateAsg = candidatePriorAsgs.find(function (r) {
    return !inactiveStatuses[String(r.Assignment_Status || '').trim().toUpperCase()];
  }) || null;
  let previousState = 'Unassigned';
  if (activeCandidateAsg) {
    previousState = 'Assigned Slot #' + (activeCandidateAsg.Slot_Index || 1) + ' [' + (activeCandidateAsg.Assignment_Status || 'PROPOSED') + ']';
  } else if (candidatePriorAsgs.length) {
    previousState = 'Declined Slot #' + (candidatePriorAsgs[0].Slot_Index || 1);
  } else if (rankedRow) {
    previousState = String(rankedRow.Appointment_Status || 'Waitlist').trim() || 'Waitlist';
  }

  // Prefer an active Assignments row at the target slotIndex before reusing a DECLINED/CANCELLED row
  const slotMatches = existingRows.filter(function (r) {
    const rk = normSimpleCourseKey_(r.Course_Code) + '|' + normSimpleQuarterKey_(r.Quarter);
    return String(r.Cycle_ID || '').trim() === targetCycle &&
      rk === matchKey &&
      Number(r.Slot_Index || 1) === slotIndex;
  });
  const existing = slotMatches.find(function (r) {
    return !inactiveStatuses[String(r.Assignment_Status || '').trim().toUpperCase()];
  }) || slotMatches[0] || null;

  const displacedEmail = (existing && !inactiveStatuses[String(existing.Assignment_Status || '').trim().toUpperCase()])
    ? normalizeCandidateEmailValue_(existing.TA_Email)
    : '';
  const displacedNameKey = (existing && !inactiveStatuses[String(existing.Assignment_Status || '').trim().toUpperCase()])
    ? normalizeCandidateNameKey_(existing.TA_Name)
    : '';
  const isDifferentDisplacedTa = Boolean(
    existing &&
    ((displacedEmail && displacedEmail !== taEmail) ||
     (!displacedEmail && displacedNameKey && displacedNameKey !== derivedNameKey))
  );

  let enrichedPayload = Object.assign({}, payload, {
    courseCode: courseCode,
    quarter: quarter,
    slotIndex: slotIndex,
    taEmail: taEmail,
    taName: derivedName
  });
  if (!existing && typeof extractForecastMetadata_ === 'function') {
    try {
      const rawForecast = readLiveForecastRows_();
      const fcMeta = extractForecastMetadata_(rawForecast);
      const hit = typeof lookupForecastMeta_ === 'function'
        ? lookupForecastMeta_(fcMeta, quarter, courseCode)
        : (fcMeta && ((fcMeta.byQuarterCourse && fcMeta.byQuarterCourse[qk + '|' + normCKey]) ||
            (fcMeta.byCourse && fcMeta.byCourse[normCKey])));
      if (hit) {
        const iName = String(hit.instructorName || hit.Instructor_Name || '').trim();
        const sched = String(hit.schedule || hit.meetingSchedule || hit.Meeting_Schedule || '').trim();
        let iEmail = String(hit.instructorEmail || hit.Instructor_Email || '').trim();
        if (!iEmail && iName && typeof matchInstructorEmail_ === 'function') {
          const dir = typeof resolveInstructorDirectory_ === 'function' ? resolveInstructorDirectory_() : null;
          const matched = matchInstructorEmail_(
            iName,
            dir && dir.gradReviewInstructors ? dir.gradReviewInstructors : [],
            dir && dir.peopleDirectory ? dir.peopleDirectory : []
          );
          iEmail = typeof matched === 'string' ? matched : String((matched && matched.email) || '');
        }
        enrichedPayload = Object.assign({}, enrichedPayload, {
          instructorName: enrichedPayload.instructorName || iName,
          instructorEmail: enrichedPayload.instructorEmail || iEmail,
          meetingSchedule: enrichedPayload.meetingSchedule || sched
        });
      }
    } catch (e) {}
  }

  const nowIso = new Date().toISOString();
  const record = buildManualSlotUpsertRecord_(existing, enrichedPayload, {
    cycle: targetCycleObj,
    actor: actor,
    now: nowIso,
    taName: derivedName,
    taProgram: derivedProgram,
    guaranteedFundingQuarter: derivedFunding,
    credentialStrength: derivedStrength
  });

  if (existing && existing._rowNumber) {
    asgTab.getRange(existing._rowNumber, 1, 1, headers.length).setValues([
      headers.map(function (h) { return h && record[h] !== undefined && record[h] !== null ? record[h] : ''; })
    ]);
  } else {
    appendTabObject_(CONFIG.TABS.ASSIGNMENTS, record);
  }

  // Wave AI3/AI4: Prevent duplicate active Assignments rows for the same candidate
  // in the same course+quarter (for example when moving from Slot #2 to Slot #1).
  const duplicateActiveRowsToDelete = candidatePriorAsgs.filter(function (r) {
    if (!r || !r._rowNumber) return false;
    if (existing && r._rowNumber === existing._rowNumber) return false;
    return !inactiveStatuses[String(r.Assignment_Status || '').trim().toUpperCase()];
  }).sort(function (a, b) { return b._rowNumber - a._rowNumber; });
  duplicateActiveRowsToDelete.forEach(function (r) {
    asgTab.deleteRow(r._rowNumber);
  });

  // Clear stale manual status pin if the TA on an existing slot changed
  if (existing && isDifferentDisplacedTa && record.Assignment_ID) {
    try {
      let overridesMap = readManualStatusOverridesMap_();
      if (overridesMap[record.Assignment_ID]) {
        overridesMap = updateManualStatusOverridesMap_(overridesMap, record.Assignment_ID, '', false, actor, nowIso);
        writeManualStatusOverridesMap_(overridesMap);
      }
    } catch (e) {}
  }

  // Wave AI3/AI4: Atomically synchronize Ranked_Applicants using live Row 1 headers
  // so Appointment_Status, Assignment_Type, canonical Quarter, and backfilled Email
  // persist cleanly and any duplicate Ranked_Applicants rows for this candidate are consolidated.
  try {
    const rankedTab = getTab_(CONFIG.TABS.RANKED_APPLICANTS);
    const rankedHeaders = readLiveTabHeaders_(rankedTab, SHEET_SCHEMAS_.Ranked_Applicants);

    if (matchingRankedRows.length) {
      const sortedMatches = matchingRankedRows.slice().sort(function (a, b) { return a._rowNumber - b._rowNumber; });
      const primaryRanked = Object.assign({}, sortedMatches[0]);
      sortedMatches.slice(1).forEach(function (dup) {
        Object.keys(dup).forEach(function (k) {
          if (k === '_rowNumber') return;
          if ((primaryRanked[k] === undefined || primaryRanked[k] === null || String(primaryRanked[k]).trim() === '') &&
              dup[k] !== undefined && dup[k] !== null && String(dup[k]).trim() !== '') {
            primaryRanked[k] = dup[k];
          }
        });
      });
      primaryRanked.Cycle_ID = targetCycle;
      primaryRanked.Quarter = quarter;
      primaryRanked.Email = taEmail;
      if (!primaryRanked.Applicant_Name && derivedName) primaryRanked.Applicant_Name = derivedName;
      primaryRanked.Appointment_Status = 'Appoint';
      primaryRanked.Assignment_Type = 'Manual Override (Slot #' + slotIndex + ')';

      rankedTab.getRange(sortedMatches[0]._rowNumber, 1, 1, rankedHeaders.length).setValues([
        rankedHeaders.map(function (h) { return h && primaryRanked[h] !== undefined && primaryRanked[h] !== null ? primaryRanked[h] : ''; })
      ]);
      sortedMatches.slice(1).sort(function (a, b) { return b._rowNumber - a._rowNumber; }).forEach(function (dup) {
        rankedTab.deleteRow(dup._rowNumber);
      });
    }

    if (isDifferentDisplacedTa) {
      const remainingAsgsAfter = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
      const displacedStillActive = remainingAsgsAfter.some(function (r) {
        const rk = normSimpleCourseKey_(r.Course_Code) + '|' + normSimpleQuarterKey_(r.Quarter);
        if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== matchKey) return false;
        if (inactiveStatuses[String(r.Assignment_Status || '').trim().toUpperCase()]) return false;
        const rEm = normalizeCandidateEmailValue_(r.TA_Email);
        const rNk = normalizeCandidateNameKey_(r.TA_Name);
        if (displacedEmail && rEm === displacedEmail) return true;
        if (!displacedEmail && displacedNameKey && rNk === displacedNameKey) return true;
        return false;
      });
      if (!displacedStillActive) {
        const freshRanked = readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS);
        freshRanked.filter(function (r) {
          if (!r || !r._rowNumber) return false;
          const rk = normSimpleCourseKey_(r.Course) + '|' + normSimpleQuarterKey_(r.Quarter);
          if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== matchKey) return false;
          const rEm = normalizeCandidateEmailValue_(r.Email);
          const rNk = normalizeCandidateNameKey_(r.Applicant_Name);
          if (displacedEmail && rEm === displacedEmail) return true;
          if (!rEm && displacedNameKey && rNk === displacedNameKey) return true;
          return false;
        }).forEach(function (r) {
          const updatedDisplaced = Object.assign({}, r, {
            Appointment_Status: 'Waitlist',
            Assignment_Type: 'Waitlist (Displaced by Manual Override)'
          });
          rankedTab.getRange(r._rowNumber, 1, 1, rankedHeaders.length).setValues([
            rankedHeaders.map(function (h) { return h && updatedDisplaced[h] !== undefined && updatedDisplaced[h] !== null ? updatedDisplaced[h] : ''; })
          ]);
        });
      }
    }
  } catch (e) {}

  logAudit_('ASSIGN_CANDIDATE_SLOT', 'Assignment', record.Assignment_ID, existing ? existing.TA_Email : '', record.TA_Email, {
    course: courseCode,
    quarter: quarter,
    slotIndex: slotIndex,
    created: !existing,
    credentialStrength: record.Credential_Strength,
    guaranteedFunding: record.Guaranteed_Funding_Quarter,
    reasonNote: String((payload && payload.reasonNote) || '').trim()
  });

  return {
    record: record,
    existing: existing,
    previousState: previousState,
    quarter: quarter,
    courseCode: courseCode,
    slotIndex: slotIndex,
    taEmail: taEmail,
    taName: record.TA_Name || derivedName,
    nowIso: nowIso
  };
}

/**
 * Wave C1 (Q2) + Wave AB2/AB3 + Wave AI2/AI4: Upserts a candidate from the
 * expanded Ranked_Applicants panel into a course slot in `Assignments` (creating
 * a new row for 0-TA courses without an initial proposal row), setting
 * `Assignment_Source = 'Manual Override'` and recording a versioned entry in
 * `Assignment_Decision_Log`.
 */
function assignCandidateToCourseSlot(payload) {
  const actor = assertAdmin_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    const cycle = getActiveCycleRow_();
    let allCycles = [];
    try { allCycles = readTabObjects_(CONFIG.TABS.CYCLES); } catch (e) {}
    const requestedCycle = String((payload && payload.cycleId) || (cycle && cycle.Cycle_ID) || '').trim();
    let targetCycle = requestedCycle;
    if (typeof resolveExistingOrPromotedCycleId_ === 'function') {
      const resolvedC = resolveExistingOrPromotedCycleId_(requestedCycle, allCycles, cycle && cycle.Cycle_ID);
      if (resolvedC && typeof resolvedC === 'object' && resolvedC.cycleId) targetCycle = resolvedC.cycleId;
      else if (typeof resolvedC === 'string' && resolvedC.trim()) targetCycle = resolvedC.trim();
    }
    const targetCycleObj = (cycle && String(cycle.Cycle_ID || '').trim() === targetCycle)
      ? cycle
      : (allCycles.find(function (c) { return String(c.Cycle_ID || '').trim() === targetCycle; }) || Object.assign({}, cycle || {}, { Cycle_ID: targetCycle }));

    const result = upsertCandidateIntoCourseSlotLocked_(payload, actor, targetCycle, targetCycleObj);

    let decision = null;
    const shouldRecord = Boolean((payload && payload.reasonNote) || !payload || payload.recordDecision !== false);
    if (shouldRecord) {
      try {
        decision = appendAssignmentDecisionRecord_({
          cycleId: targetCycle,
          quarter: result.quarter,
          courseCode: result.courseCode,
          studentEmail: result.taEmail,
          studentName: result.taName,
          actionType: 'ASSIGN_TO_SLOT',
          previousState: result.previousState,
          newState: 'Assigned Slot #' + result.slotIndex,
          slotIndex: result.slotIndex,
          reasonNote: String((payload && payload.reasonNote) || '').trim(),
          actorEmail: actor,
          recordedAt: result.nowIso
        });
      } catch (e) {}
    }

    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
      SpreadsheetApp.flush();
    }

    return {
      success: true,
      assignmentId: result.record.Assignment_ID,
      created: !result.existing,
      decision: decision,
      workbench: getWorkbenchData(targetCycle)
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Wave AB1/AB2/AB3 + Wave AI2/AI3/AI4: Admin-gated endpoint for updating a
 * ranked candidate's status in a course+quarter (`ASSIGN_SLOT`, `MOVE_TO_WAITLIST`,
 * `REMOVE_FROM_COURSE`) with mandatory decision rationale logged as a versioned
 * record in `Assignment_Decision_Log`.
 */
/**
 * Pure helper: normalizes and deduplicates an array of course codes to vacate
 * back to waitlist during an atomic slot reassignment, strictly excluding the
 * destination course code so the newly assigned slot is never vacated.
 */
function normalizeVacateCourseCodes_(vacateCourses, targetCourseCode) {
  const list = Array.isArray(vacateCourses) ? vacateCourses : [];
  const targetKey = normSimpleCourseKey_(targetCourseCode);
  const seen = {};
  const out = [];
  list.forEach(function (c) {
    const clean = String(c || '').trim();
    const k = normSimpleCourseKey_(clean);
    if (!clean || !k || (targetKey && k === targetKey) || seen[k]) return;
    seen[k] = true;
    out.push(clean);
  });
  return out;
}

function updateRankedCandidateStatus(payload) {
  const actor = assertAdmin_();
  const p = payload && typeof payload === 'object' ? payload : {};
  const reasonNote = String(p.reasonNote || '').trim();
  if (!reasonNote) {
    throw new Error('Reason for status change is required.');
  }

  const action = String(p.action || '').trim().toUpperCase();
  if (action !== 'ASSIGN_SLOT' && action !== 'MOVE_TO_WAITLIST' && action !== 'REMOVE_FROM_COURSE') {
    throw new Error('Unsupported candidate status action: ' + action);
  }

  const courseCode = String(p.courseCode || '').trim();
  const rawQuarter = String(p.quarter || '').trim();
  const rawTaName = String(p.taName || '').trim();
  if (!courseCode || !rawQuarter) {
    throw new Error('Course code, quarter, and TA email are required to update candidate status.');
  }

  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    const cycle = getActiveCycleRow_();
    let allCycles = [];
    try {
      allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
    } catch (e) {}
    const requestedCycle = String(p.cycleId || (cycle && cycle.Cycle_ID) || '').trim();
    let targetCycle = requestedCycle;
    if (typeof resolveExistingOrPromotedCycleId_ === 'function') {
      const resolvedC = resolveExistingOrPromotedCycleId_(requestedCycle, allCycles, cycle && cycle.Cycle_ID);
      if (resolvedC && typeof resolvedC === 'object' && resolvedC.cycleId) targetCycle = resolvedC.cycleId;
      else if (typeof resolvedC === 'string' && resolvedC.trim()) targetCycle = resolvedC.trim();
    }
    if (!targetCycle) throw new Error('Could not determine the academic year.');

    const taEmail = resolveCandidateEmailFromWorkbook_(p.taEmail, rawTaName, targetCycle);
    const taNameKey = normalizeCandidateNameKey_(rawTaName);
    if (!taEmail) {
      if (rawTaName) {
        throw new Error('No UW email is on file for ' + rawTaName + '. Enter their @uw.edu email in the dialog before saving.');
      }
      throw new Error('Course code, quarter, and TA email are required to update candidate status.');
    }

    const targetCycleObj = (cycle && String(cycle.Cycle_ID || '').trim() === targetCycle)
      ? cycle
      : (allCycles.find(function (c) { return String(c.Cycle_ID || '').trim() === targetCycle; }) || Object.assign({}, cycle || {}, { Cycle_ID: targetCycle }));

    const quarter = (typeof formatCanonicalQuarterCode_ === 'function' && rawQuarter)
      ? formatCanonicalQuarterCode_(rawQuarter, targetCycleObj)
      : rawQuarter;
    const matchKey = normSimpleCourseKey_(courseCode) + '|' + normSimpleQuarterKey_(quarter);
    const nowIso = new Date().toISOString();

    let decision = null;
    const vacatedCourses = [];

    if (action === 'ASSIGN_SLOT') {
      const slotIndex = Math.max(1, Number(p.slotIndex || 1));
      const res = upsertCandidateIntoCourseSlotLocked_(
        Object.assign({}, p, {
          cycleId: targetCycle,
          courseCode: courseCode,
          quarter: quarter,
          taEmail: taEmail,
          taName: rawTaName,
          slotIndex: slotIndex
        }),
        actor,
        targetCycle,
        targetCycleObj
      );
      decision = appendAssignmentDecisionRecord_({
        cycleId: targetCycle,
        quarter: res.quarter,
        courseCode: res.courseCode,
        studentEmail: res.taEmail,
        studentName: res.taName,
        actionType: 'ASSIGN_TO_SLOT',
        previousState: res.previousState,
        newState: 'Assigned Slot #' + slotIndex,
        slotIndex: slotIndex,
        reasonNote: reasonNote,
        actorEmail: actor,
        recordedAt: nowIso
      });

      const vacateList = normalizeVacateCourseCodes_(p.vacateCourses, res.courseCode || courseCode);
      vacateList.forEach(function (vacCourse) {
        const vacMatchKey = normSimpleCourseKey_(vacCourse) + '|' + normSimpleQuarterKey_(res.quarter || quarter);
        const allAsgRowsVac = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
        const vacActiveAsgs = allAsgRowsVac.filter(function (r) {
          if (!r || !r._rowNumber) return false;
          const rk = normSimpleCourseKey_(r.Course_Code) + '|' + normSimpleQuarterKey_(r.Quarter);
          const st = String(r.Assignment_Status || '').trim().toUpperCase();
          if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== vacMatchKey || st === 'DECLINED') return false;
          const rEm = normalizeCandidateEmailValue_(r.TA_Email);
          const rNk = normalizeCandidateNameKey_(r.TA_Name);
          if (rEm && rEm === res.taEmail) return true;
          if (!rEm && taNameKey && rNk === taNameKey) return true;
          return false;
        }).sort(function (a, b) { return b._rowNumber - a._rowNumber; });

        if (!vacActiveAsgs.length) return;

        const vacPrimary = vacActiveAsgs[vacActiveAsgs.length - 1];
        const vacCourseLabel = String(vacPrimary.Course_Code || vacCourse).trim() || vacCourse;
        const vacPrevSlot = Number(vacPrimary.Slot_Index || 1);
        const vacPrevState = 'Assigned Slot #' + vacPrevSlot + ' [' + (vacPrimary.Assignment_Status || 'PROPOSED') + ']';
        const asgTabVac = getTab_(CONFIG.TABS.ASSIGNMENTS);
        const vacDeletedIds = [];
        vacActiveAsgs.forEach(function (r) {
          asgTabVac.deleteRow(r._rowNumber);
          if (r.Assignment_ID) vacDeletedIds.push(String(r.Assignment_ID).trim());
        });

        if (vacDeletedIds.length) {
          try {
            let overridesMapVac = readManualStatusOverridesMap_();
            let changedVac = false;
            vacDeletedIds.forEach(function (aid) {
              if (overridesMapVac[aid]) {
                overridesMapVac = updateManualStatusOverridesMap_(overridesMapVac, aid, '', false, actor, nowIso);
                changedVac = true;
              }
            });
            if (changedVac) writeManualStatusOverridesMap_(overridesMapVac);
          } catch (e) {}
        }

        const allRankedVac = readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS);
        const vacRankedRows = allRankedVac.filter(function (r) {
          if (!r || !r._rowNumber) return false;
          const rk = normSimpleCourseKey_(r.Course) + '|' + normSimpleQuarterKey_(r.Quarter);
          if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== vacMatchKey) return false;
          const rEm = normalizeCandidateEmailValue_(r.Email);
          const rNk = normalizeCandidateNameKey_(r.Applicant_Name);
          if (rEm && rEm === res.taEmail) return true;
          if (taNameKey && rNk && rNk === taNameKey) return true;
          return false;
        }).sort(function (a, b) { return a._rowNumber - b._rowNumber; });

        if (vacRankedRows.length) {
          const rankedTabVac = getTab_(CONFIG.TABS.RANKED_APPLICANTS);
          const rankedHeadersVac = readLiveTabHeaders_(rankedTabVac, SHEET_SCHEMAS_.Ranked_Applicants);
          const primaryRankedVac = Object.assign({}, vacRankedRows[0], {
            Cycle_ID: targetCycle,
            Quarter: res.quarter || quarter,
            Email: res.taEmail,
            Appointment_Status: 'Waitlist',
            Assignment_Type: 'Waitlist (Manual Override)'
          });
          rankedTabVac.getRange(vacRankedRows[0]._rowNumber, 1, 1, rankedHeadersVac.length).setValues([
            rankedHeadersVac.map(function (h) { return h && primaryRankedVac[h] !== undefined && primaryRankedVac[h] !== null ? primaryRankedVac[h] : ''; })
          ]);
          vacRankedRows.slice(1).sort(function (a, b) { return b._rowNumber - a._rowNumber; }).forEach(function (dup) {
            rankedTabVac.deleteRow(dup._rowNumber);
          });
        }

        const vacReason = 'Moved to ' + res.courseCode + ' Slot #' + slotIndex + ': ' + reasonNote;
        const vacDecision = appendAssignmentDecisionRecord_({
          cycleId: targetCycle,
          quarter: res.quarter || quarter,
          courseCode: vacCourseLabel,
          studentEmail: res.taEmail,
          studentName: res.taName,
          actionType: 'MOVE_TO_WAITLIST',
          previousState: vacPrevState,
          newState: 'Waitlist',
          slotIndex: vacPrevSlot,
          reasonNote: vacReason,
          actorEmail: actor,
          recordedAt: nowIso
        });
        logAudit_(
          'MOVE_CANDIDATE_TO_WAITLIST',
          'RankedApplicant',
          targetCycle + ':' + vacMatchKey + ':' + res.taEmail,
          vacPrevState,
          'Waitlist',
          {
            actor: actor,
            courseCode: vacCourseLabel,
            quarter: res.quarter || quarter,
            taEmail: res.taEmail,
            taName: res.taName,
            deletedAssignmentIds: vacDeletedIds,
            rankedRowsUpdated: vacRankedRows.length,
            reasonNote: vacReason,
            movedToCourse: res.courseCode,
            movedToSlot: slotIndex,
            decisionId: vacDecision.Decision_ID,
            versionNumber: vacDecision.Version_Number
          }
        );
        vacatedCourses.push(vacCourseLabel);
      });
    } else {
      // Read Assignments & Ranked_Applicants to capture previousState before mutating
      const allAsgRows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
      const matchingActiveAsgs = allAsgRows.filter(function (r) {
        if (!r || !r._rowNumber) return false;
        const rk = normSimpleCourseKey_(r.Course_Code) + '|' + normSimpleQuarterKey_(r.Quarter);
        const st = String(r.Assignment_Status || '').trim().toUpperCase();
        if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== matchKey || st === 'DECLINED') return false;
        const rEm = normalizeCandidateEmailValue_(r.TA_Email);
        const rNk = normalizeCandidateNameKey_(r.TA_Name);
        if (rEm && rEm === taEmail) return true;
        if (!rEm && taNameKey && rNk === taNameKey) return true;
        return false;
      }).sort(function (a, b) { return b._rowNumber - a._rowNumber; });

      const allRankedRows = readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS);
      const matchingRankedRows = allRankedRows.filter(function (r) {
        if (!r || !r._rowNumber) return false;
        const rk = normSimpleCourseKey_(r.Course) + '|' + normSimpleQuarterKey_(r.Quarter);
        if (String(r.Cycle_ID || '').trim() !== targetCycle || rk !== matchKey) return false;
        const rEm = normalizeCandidateEmailValue_(r.Email);
        const rNk = normalizeCandidateNameKey_(r.Applicant_Name);
        if (rEm && rEm === taEmail) return true;
        if (taNameKey && rNk && rNk === taNameKey) return true;
        return false;
      }).sort(function (a, b) { return b._rowNumber - a._rowNumber; });

      const resolvedName = String(
        rawTaName ||
        (matchingActiveAsgs[0] && matchingActiveAsgs[0].TA_Name) ||
        (matchingRankedRows[0] && matchingRankedRows[0].Applicant_Name) ||
        taEmail
      ).trim();

      let previousState = 'Unassigned';
      let prevSlotIndex = '';
      if (matchingActiveAsgs.length) {
        const primaryAsg = matchingActiveAsgs[matchingActiveAsgs.length - 1];
        prevSlotIndex = Number(primaryAsg.Slot_Index || 1);
        previousState = 'Assigned Slot #' + prevSlotIndex + ' [' + (primaryAsg.Assignment_Status || 'PROPOSED') + ']';
      } else if (matchingRankedRows.length) {
        previousState = String(matchingRankedRows[0].Appointment_Status || 'Waitlist').trim() || 'Waitlist';
      }

      // Delete any active Assignments rows bottom-up and clear manual status overrides
      const deletedAsgIds = [];
      if (matchingActiveAsgs.length) {
        const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
        matchingActiveAsgs.forEach(function (r) {
          asgTab.deleteRow(r._rowNumber);
          if (r.Assignment_ID) deletedAsgIds.push(String(r.Assignment_ID).trim());
        });
      }
      if (deletedAsgIds.length) {
        try {
          let overridesMap = readManualStatusOverridesMap_();
          let changed = false;
          deletedAsgIds.forEach(function (aid) {
            if (overridesMap[aid]) {
              overridesMap = updateManualStatusOverridesMap_(overridesMap, aid, '', false, actor, nowIso);
              changed = true;
            }
          });
          if (changed) writeManualStatusOverridesMap_(overridesMap);
        } catch (e) {}
      }

      if (action === 'MOVE_TO_WAITLIST') {
        if (matchingRankedRows.length) {
          const rankedTab = getTab_(CONFIG.TABS.RANKED_APPLICANTS);
          const rankedHeaders = readLiveTabHeaders_(rankedTab, SHEET_SCHEMAS_.Ranked_Applicants);
          const ascMatches = matchingRankedRows.slice().sort(function (a, b) { return a._rowNumber - b._rowNumber; });
          const primaryRow = Object.assign({}, ascMatches[0], {
            Cycle_ID: targetCycle,
            Quarter: quarter,
            Email: taEmail,
            Appointment_Status: 'Waitlist',
            Assignment_Type: 'Waitlist (Manual Override)'
          });
          rankedTab.getRange(ascMatches[0]._rowNumber, 1, 1, rankedHeaders.length).setValues([
            rankedHeaders.map(function (h) { return h && primaryRow[h] !== undefined && primaryRow[h] !== null ? primaryRow[h] : ''; })
          ]);
          ascMatches.slice(1).sort(function (a, b) { return b._rowNumber - a._rowNumber; }).forEach(function (dup) {
            rankedTab.deleteRow(dup._rowNumber);
          });
        }
        decision = appendAssignmentDecisionRecord_({
          cycleId: targetCycle,
          quarter: quarter,
          courseCode: courseCode,
          studentEmail: taEmail,
          studentName: resolvedName,
          actionType: 'MOVE_TO_WAITLIST',
          previousState: previousState,
          newState: 'Waitlist',
          slotIndex: prevSlotIndex,
          reasonNote: reasonNote,
          actorEmail: actor,
          recordedAt: nowIso
        });
        logAudit_(
          'MOVE_CANDIDATE_TO_WAITLIST',
          'RankedApplicant',
          targetCycle + ':' + matchKey + ':' + taEmail,
          previousState,
          'Waitlist',
          {
            actor: actor,
            courseCode: courseCode,
            quarter: quarter,
            taEmail: taEmail,
            taName: resolvedName,
            deletedAssignmentIds: deletedAsgIds,
            rankedRowsUpdated: matchingRankedRows.length,
            reasonNote: reasonNote,
            decisionId: decision.Decision_ID,
            versionNumber: decision.Version_Number
          }
        );
      } else if (action === 'REMOVE_FROM_COURSE') {
        if (matchingRankedRows.length) {
          const rankedTab = getTab_(CONFIG.TABS.RANKED_APPLICANTS);
          matchingRankedRows.forEach(function (r) {
            rankedTab.deleteRow(r._rowNumber);
          });
        }
        decision = appendAssignmentDecisionRecord_({
          cycleId: targetCycle,
          quarter: quarter,
          courseCode: courseCode,
          studentEmail: taEmail,
          studentName: resolvedName,
          actionType: 'REMOVE_FROM_COURSE',
          previousState: previousState,
          newState: 'Removed from Course',
          slotIndex: prevSlotIndex,
          reasonNote: reasonNote,
          actorEmail: actor,
          recordedAt: nowIso
        });
        logAudit_(
          'REMOVE_CANDIDATE_FROM_COURSE',
          'RankedApplicant',
          targetCycle + ':' + matchKey + ':' + taEmail,
          previousState,
          'Removed from Course',
          {
            actor: actor,
            courseCode: courseCode,
            quarter: quarter,
            taEmail: taEmail,
            taName: resolvedName,
            deletedAssignmentIds: deletedAsgIds,
            deletedRankedRows: matchingRankedRows.length,
            reasonNote: reasonNote,
            decisionId: decision.Decision_ID,
            versionNumber: decision.Version_Number
          }
        );
      }
    }

    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
      SpreadsheetApp.flush();
    }

    return {
      ok: true,
      action: action,
      decision: decision,
      vacatedCourses: vacatedCourses,
      workbench: getWorkbenchData(targetCycle)
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Wave E1: Pure helper applying a single manual edit payload onto an existing
 * Assignments row object, marking Manual Override when TA_Email changes.
 */
function applyAssignmentEditToRow_(row, edit, actor, nowIso) {
  const updated = Object.assign({}, row);
  const updatable = {
    TA_Name: edit.taName,
    TA_Email: edit.taEmail,
    TA_Program: edit.taProgram,
    Meeting_Schedule: edit.meetingSchedule,
    Instructor_Name: edit.instructorName,
    Instructor_Email: edit.instructorEmail,
    Contract_Start_Date: edit.contractStartDate,
    Assignment_Status: edit.assignmentStatus,
    GPC_Notes: edit.gpcNotes
  };
  Object.keys(updatable).forEach(function (colName) {
    if (updatable[colName] !== undefined) updated[colName] = updatable[colName];
  });
  const taChanged = Boolean(
    edit.taEmail !== undefined &&
    String(edit.taEmail || '').trim().toLowerCase() !== String(row.TA_Email || '').trim().toLowerCase()
  );
  if (taChanged) {
    if (String(edit.taEmail || '').trim()) {
      updated.Assignment_Source = 'Manual Override';
    }
    // Wave AH2: Never let TA 2 inherit TA 1's timesheet, offer token, or Job Description!
    updated.Timesheet_File_ID = '';
    updated.Timesheet_URL = '';
    updated.Offer_Token = '';
    updated.Job_Desc_Status = '';
    updated.Job_Desc_Token = '';
    updated.Job_Desc_PDF_URL = '';
  }
  updated.Updated_At = nowIso || new Date().toISOString();
  updated.Updated_By = actor || 'admin';
  return updated;
}

/**
 * Wave P14: Pure helper updating Settings.MANUAL_STATUS_OVERRIDES_JSON map so
 * explicit GPC status overrides (e.g., reopening COMPLETED -> ACTIVE) are not
 * reverted by automatic lifecycle transitions on next Workbench reload.
 */
function updateManualStatusOverridesMap_(existingMap, assignmentId, newStatus, shouldPin, actor, nowIso) {
  const next = Object.assign({}, existingMap && typeof existingMap === 'object' ? existingMap : {});
  const aid = String(assignmentId || '').trim();
  if (!aid) return next;
  const st = String(newStatus || '').trim().toUpperCase();
  if (shouldPin && st) {
    next[aid] = {
      status: st,
      at: nowIso || new Date().toISOString(),
      by: actor || 'admin'
    };
  } else {
    delete next[aid];
  }
  return next;
}

function readManualStatusOverridesMap_() {
  let raw = '';
  try {
    const s = typeof getSettings_ === 'function' ? getSettings_() : {};
    if (s && s.MANUAL_STATUS_OVERRIDES_JSON) raw = String(s.MANUAL_STATUS_OVERRIDES_JSON);
  } catch (e) {}
  if (!raw) {
    try {
      const settingsRows = readTabObjects_(CONFIG.TABS.SETTINGS);
      const hit = settingsRows.find(function (r) {
        return String(r.Setting_Key || '').trim() === 'MANUAL_STATUS_OVERRIDES_JSON';
      });
      if (hit && hit.Value !== undefined && hit.Value !== null) raw = String(hit.Value);
    } catch (e) {}
  }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}

function writeManualStatusOverridesMap_(map) {
  const json = JSON.stringify(map && typeof map === 'object' ? map : {});
  if (typeof upsertSetting_ === 'function') {
    upsertSetting_('MANUAL_STATUS_OVERRIDES_JSON', json, 'Manual GPC Assignment_Status pins preventing automatic lifecycle revert');
    if (typeof invalidateSettingsCache_ === 'function') invalidateSettingsCache_();
  }
}

function wouldAutoLifecycleRevertStatus_(rowObj, cycleObj, todayDate) {
  if (!rowObj || typeof evaluateAssignmentLifecycleTransition_ !== 'function') return false;
  const savedStatus = String(rowObj.Assignment_Status || '').trim().toUpperCase();
  if (!savedStatus) return false;
  try {
    const res = evaluateAssignmentLifecycleTransition_(rowObj, cycleObj || null, todayDate || new Date());
    return Boolean(res && res.changed && String(res.nextStatus || '').trim().toUpperCase() !== savedStatus);
  } catch (e) {
    return false;
  }
}

/**
 * Wave E1 (Q9) + Wave P14: Admin-gated batch saver applying an array of edited
 * assignment payloads in a single locked pass and pinning manual status overrides
 * whenever auto-lifecycle sync would immediately revert the GPC's chosen status.
 */
function updateAssignmentsBatch(edits) {
  const actor = assertAdmin_();
  if (!Array.isArray(edits) || !edits.length) {
    return { success: true, updated: 0, failed: 0, results: [] };
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    const tab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const headers = readLiveTabHeaders_(tab, SHEET_SCHEMAS_.Assignments);
    const rows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
    const rowById = {};
    rows.forEach(function (r) { rowById[String(r.Assignment_ID || '').trim()] = r; });

    let cyclesById = {};
    try {
      readTabObjects_(CONFIG.TABS.CYCLES).forEach(function (c) {
        if (c && c.Cycle_ID) cyclesById[String(c.Cycle_ID).trim()] = c;
      });
    } catch (e) {}

    let overridesMap = readManualStatusOverridesMap_();
    let overridesChanged = false;
    const nowDate = new Date();
    const now = nowDate.toISOString();
    let updatedCount = 0;
    let failedCount = 0;
    const results = [];

    edits.forEach(function (edit) {
      const aid = String((edit && edit.assignmentId) || '').trim();
      const existing = rowById[aid];
      if (!aid || !existing) {
        failedCount++;
        results.push({ assignmentId: aid, ok: false, error: 'Assignment not found: ' + aid });
        return;
      }
      const nextRow = applyAssignmentEditToRow_(existing, edit, actor, now);
      tab.getRange(existing._rowNumber, 1, 1, headers.length).setValues([
        headers.map(function (h) { return nextRow[h] !== undefined && nextRow[h] !== null ? nextRow[h] : ''; })
      ]);
      rowById[aid] = nextRow;

      let manualStatusPinned = false;
      if (edit.assignmentStatus !== undefined) {
        const cycObj = cyclesById[String(nextRow.Cycle_ID || '').trim()] || null;
        const shouldPin = wouldAutoLifecycleRevertStatus_(nextRow, cycObj, nowDate);
        const beforeJson = JSON.stringify(overridesMap[aid] || null);
        overridesMap = updateManualStatusOverridesMap_(overridesMap, aid, nextRow.Assignment_Status, shouldPin, actor, now);
        if (JSON.stringify(overridesMap[aid] || null) !== beforeJson) overridesChanged = true;
        manualStatusPinned = shouldPin;
      }

      updatedCount++;
      results.push({
        assignmentId: aid,
        ok: true,
        assignmentStatus: nextRow.Assignment_Status,
        manualStatusPinned: manualStatusPinned
      });
    });

    if (overridesChanged) {
      writeManualStatusOverridesMap_(overridesMap);
    }

    SpreadsheetApp.flush();
    logAudit_('BATCH_MANUAL_EDIT_ASSIGNMENTS', 'Assignment', 'batch', '', updatedCount + ' updated', {
      updated: updatedCount,
      failed: failedCount,
      actor: actor
    });

    return { success: true, updated: updatedCount, failed: failedCount, results: results };
  } finally {
    lock.releaseLock();
  }
}

function updateAssignmentManualEdit(payload) {
  const actor = assertAdmin_();
  const assignmentId = String(payload.assignmentId || '').trim();
  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    const tab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const headers = readLiveTabHeaders_(tab, SHEET_SCHEMAS_.Assignments);
    const rows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
    const row = rows.find(function (r) { return String(r.Assignment_ID) === assignmentId; });
    if (!row) throw new Error('Assignment not found: ' + assignmentId);

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const nextRow = applyAssignmentEditToRow_(row, payload, actor, nowIso);
    const updatable = {
      TA_Name: payload.taName,
      TA_Email: payload.taEmail,
      TA_Program: payload.taProgram,
      Meeting_Schedule: payload.meetingSchedule,
      Instructor_Name: payload.instructorName,
      Instructor_Email: payload.instructorEmail,
      Contract_Start_Date: payload.contractStartDate,
      Assignment_Status: payload.assignmentStatus,
      GPC_Notes: payload.gpcNotes
    };

    Object.keys(updatable).forEach(function (colName) {
      if (updatable[colName] !== undefined) {
        const colIdx = headers.indexOf(colName);
        if (colIdx !== -1) tab.getRange(row._rowNumber, colIdx + 1).setValue(updatable[colName]);
      }
    });
    const taChanged = Boolean(
      payload.taEmail !== undefined &&
      String(payload.taEmail || '').trim().toLowerCase() !== String(row.TA_Email || '').trim().toLowerCase()
    );
    if (taChanged) {
      if (String(payload.taEmail || '').trim()) {
        const srcIdx = headers.indexOf('Assignment_Source');
        if (srcIdx !== -1) tab.getRange(row._rowNumber, srcIdx + 1).setValue('Manual Override');
      }
      ['Timesheet_File_ID', 'Timesheet_URL', 'Offer_Token', 'Job_Desc_Status', 'Job_Desc_Token', 'Job_Desc_PDF_URL'].forEach(function (resetCol) {
        const idx = headers.indexOf(resetCol);
        if (idx !== -1) tab.getRange(row._rowNumber, idx + 1).setValue('');
      });
    }
    const updAtIdx = headers.indexOf('Updated_At');
    if (updAtIdx !== -1) tab.getRange(row._rowNumber, updAtIdx + 1).setValue(nowIso);
    const updByIdx = headers.indexOf('Updated_By');
    if (updByIdx !== -1) tab.getRange(row._rowNumber, updByIdx + 1).setValue(actor);

    let manualStatusPinned = false;
    if (payload.assignmentStatus !== undefined) {
      let cycObj = null;
      try {
        cycObj = readTabObjects_(CONFIG.TABS.CYCLES).find(function (c) {
          return String(c.Cycle_ID || '').trim() === String(nextRow.Cycle_ID || '').trim();
        }) || null;
      } catch (e) {}
      const shouldPin = wouldAutoLifecycleRevertStatus_(nextRow, cycObj, nowDate);
      let overridesMap = readManualStatusOverridesMap_();
      const beforeJson = JSON.stringify(overridesMap[assignmentId] || null);
      overridesMap = updateManualStatusOverridesMap_(overridesMap, assignmentId, nextRow.Assignment_Status, shouldPin, actor, nowIso);
      if (JSON.stringify(overridesMap[assignmentId] || null) !== beforeJson) {
        writeManualStatusOverridesMap_(overridesMap);
      }
      manualStatusPinned = shouldPin;
    }

    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    logAudit_('MANUAL_EDIT_ASSIGNMENT', 'Assignment', assignmentId, row.TA_Email, payload.taEmail || row.TA_Email, {
      status: nextRow.Assignment_Status,
      manualStatusPinned: manualStatusPinned,
      taChangedResetArtifacts: taChanged,
      notes: payload.gpcNotes
    });
    return {
      success: true,
      assignmentId: assignmentId,
      assignmentStatus: nextRow.Assignment_Status,
      manualStatusPinned: manualStatusPinned,
      taChangedResetArtifacts: taChanged
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Wave P15: Admin-gated assignment row deletion returning a full snapshot
 * for the 5-second Undo bar in Workbench.
 */
function deleteAssignmentRow(assignmentId) {
  const actor = assertAdmin_();
  const aid = String(assignmentId || '').trim();
  if (!aid) throw new Error('An assignment ID is required to delete this row.');

  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    const tab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const headers = SHEET_SCHEMAS_.Assignments;
    const rows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
    const row = rows.find(function (r) { return String(r.Assignment_ID || '').trim() === aid; });
    if (!row || !row._rowNumber) throw new Error('Assignment not found: ' + aid);

    const deletedRow = {};
    headers.forEach(function (h) {
      deletedRow[h] = row[h] !== undefined && row[h] !== null ? row[h] : '';
    });

    tab.deleteRow(row._rowNumber);

    let overridesMap = readManualStatusOverridesMap_();
    if (overridesMap[aid]) {
      overridesMap = updateManualStatusOverridesMap_(overridesMap, aid, '', false, actor);
      writeManualStatusOverridesMap_(overridesMap);
    }

    SpreadsheetApp.flush();
    logAudit_('DELETE_ASSIGNMENT', 'Assignment', aid, deletedRow.Course_Code + ' (' + deletedRow.Quarter + ') ' + deletedRow.TA_Name, 'DELETED', {
      actor: actor,
      deletedRow: deletedRow
    });
    return { ok: true, assignmentId: aid, deletedRow: deletedRow };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Wave P15: Restores a deleted Assignments row from the 5-second Undo snapshot.
 */
function restoreDeletedAssignmentRow(rowObj) {
  const actor = assertAdmin_();
  if (!rowObj || typeof rowObj !== 'object') throw new Error('Invalid deleted assignment snapshot.');
  const aid = String(rowObj.Assignment_ID || '').trim();
  const cid = String(rowObj.Cycle_ID || '').trim();
  if (!aid || !cid) throw new Error('The deleted assignment record is missing an assignment ID or academic year.');

  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    const existing = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
      return String(r.Assignment_ID || '').trim() === aid;
    });
    if (existing) {
      return { ok: true, assignmentId: aid, alreadyPresent: true };
    }
    const headers = SHEET_SCHEMAS_.Assignments;
    const record = {};
    headers.forEach(function (h) {
      record[h] = rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : '';
    });
    record.Updated_At = new Date().toISOString();
    record.Updated_By = actor;
    appendTabObject_(CONFIG.TABS.ASSIGNMENTS, record);
    SpreadsheetApp.flush();
    logAudit_('RESTORE_ASSIGNMENT', 'Assignment', aid, 'DELETED', record.Course_Code + ' (' + record.Quarter + ') ' + record.TA_Name, {
      actor: actor,
      cycleId: cid
    });
    return { ok: true, assignmentId: aid, restored: true };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Wave Z12: Admin-gated deletion of a course+quarter row from Course Fill &
 * Ranked Pool. Removes all matching rows for that (Cycle_ID, Quarter, Course)
 * from Assignments and Ranked_Applicants bottom-up, and records a cycle-scoped
 * exclusion in Settings.EXCLUDED_COURSE_FILL_JSON so the course does not
 * reappear from the read-only external Curriculum Forecast sheet.
 */
function deleteCourseFillRow(payload) {
  const actor = assertAdmin_();
  const p = payload && typeof payload === 'object' ? payload : {};
  const activeCycle = typeof getActiveCycleRow_ === 'function' ? getActiveCycleRow_() : { Cycle_ID: '' };
  const targetCycle = String(p.cycleId || (activeCycle && activeCycle.Cycle_ID) || '').trim();
  const courseCode = String(p.courseCode || '').trim();
  const quarter = String(p.quarter || '').trim();
  if (!targetCycle) throw new Error('Could not determine the academic year for removing this course.');
  if (!courseCode || !quarter) throw new Error('Both a course code and quarter are required to remove a course row.');

  function normExclKey(courseRaw, quarterRaw) {
    if (typeof courseFillExclusionKey_ === 'function') {
      return courseFillExclusionKey_(courseRaw, quarterRaw);
    }
    const q = String(quarterRaw || '').trim().toUpperCase();
    const qk = /^(AUT|AU|FA)/.test(q) ? 'AU' : (/^(WIN|WI|WT)/.test(q) ? 'WI' : (/^(SPR|SP)/.test(q) ? 'SP' : (/^(SUM|SU)/.test(q) ? 'SU' : q.slice(0, 2))));
    const nc = String(courseRaw || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    return qk + '|' + nc;
  }

  const targetKey = normExclKey(courseCode, quarter);
  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    let deletedAssignmentsCount = 0;
    let deletedRankedCount = 0;
    const deletedAsgIds = [];
    const deletedAssignmentSnapshots = [];
    const deletedRankedSnapshots = [];

    // 1. Delete matching rows from Assignments bottom-up (capturing snapshots for restore)
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    const asgRows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (r) {
      return String(r.Cycle_ID || '').trim() === targetCycle &&
        normExclKey(r.Course_Code, r.Quarter) === targetKey &&
        r._rowNumber;
    }).sort(function (a, b) { return b._rowNumber - a._rowNumber; });
    if (asgRows.length) {
      const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
      asgRows.forEach(function (r) {
        const snap = {};
        asgHeaders.forEach(function (h) { snap[h] = r[h] !== undefined && r[h] !== null ? r[h] : ''; });
        deletedAssignmentSnapshots.push(snap);
        asgTab.deleteRow(r._rowNumber);
        deletedAssignmentsCount++;
        if (r.Assignment_ID) deletedAsgIds.push(String(r.Assignment_ID).trim());
      });
    }

    if (deletedAsgIds.length) {
      try {
        let overridesMap = readManualStatusOverridesMap_();
        let changed = false;
        deletedAsgIds.forEach(function (aid) {
          if (overridesMap[aid]) {
            overridesMap = updateManualStatusOverridesMap_(overridesMap, aid, '', false, actor);
            changed = true;
          }
        });
        if (changed) writeManualStatusOverridesMap_(overridesMap);
      } catch (e) {}
    }

    // 2. Delete matching rows from Ranked_Applicants bottom-up (capturing snapshots for restore)
    const rankedHeaders = SHEET_SCHEMAS_.Ranked_Applicants;
    const rankedRows = readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS).filter(function (r) {
      return String(r.Cycle_ID || '').trim() === targetCycle &&
        normExclKey(r.Course, r.Quarter) === targetKey &&
        r._rowNumber;
    }).sort(function (a, b) { return b._rowNumber - a._rowNumber; });
    if (rankedRows.length) {
      const rankedTab = getTab_(CONFIG.TABS.RANKED_APPLICANTS);
      rankedRows.forEach(function (r) {
        const snap = {};
        rankedHeaders.forEach(function (h) { snap[h] = r[h] !== undefined && r[h] !== null ? r[h] : ''; });
        deletedRankedSnapshots.push(snap);
        rankedTab.deleteRow(r._rowNumber);
        deletedRankedCount++;
      });
    }

    // 3. Persist cycle-scoped forecast exclusion in Settings.EXCLUDED_COURSE_FILL_JSON
    const settings = typeof getSettings_ === 'function' ? getSettings_() : {};
    let exclMap = {};
    if (typeof readExcludedCourseFillMap_ === 'function') {
      exclMap = Object.assign({}, readExcludedCourseFillMap_(settings));
    } else if (settings && settings.EXCLUDED_COURSE_FILL_JSON) {
      try {
        const parsed = JSON.parse(String(settings.EXCLUDED_COURSE_FILL_JSON));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) exclMap = parsed;
      } catch (e) {}
    }
    if (!exclMap[targetCycle] || typeof exclMap[targetCycle] !== 'object') {
      exclMap[targetCycle] = {};
    }
    exclMap[targetCycle][targetKey] = {
      course: courseCode,
      quarter: quarter,
      excludedAt: new Date().toISOString(),
      excludedBy: actor
    };
    if (typeof upsertSetting_ === 'function') {
      upsertSetting_(
        'EXCLUDED_COURSE_FILL_JSON',
        JSON.stringify(exclMap),
        'Cycle-scoped Course Fill rows deleted/excluded by GPC from external Curriculum Forecast'
      );
      if (typeof invalidateSettingsCache_ === 'function') invalidateSettingsCache_();
    }

    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
      SpreadsheetApp.flush();
    }

    logAudit_(
      'DELETE_COURSE_FILL_ROW',
      'CourseFill',
      targetCycle + ':' + targetKey,
      courseCode + ' (' + quarter + ')',
      'DELETED_AND_EXCLUDED',
      {
        actor: actor,
        cycleId: targetCycle,
        courseCode: courseCode,
        quarter: quarter,
        deletedAssignmentsCount: deletedAssignmentsCount,
        deletedRankedCount: deletedRankedCount
      }
    );

    return {
      ok: true,
      cycleId: targetCycle,
      courseCode: courseCode,
      quarter: quarter,
      deletedAssignmentsCount: deletedAssignmentsCount,
      deletedRankedCount: deletedRankedCount,
      excludedFromForecast: true,
      snapshot: {
        cycleId: targetCycle,
        courseCode: courseCode,
        quarter: quarter,
        targetKey: targetKey,
        assignments: deletedAssignmentSnapshots.reverse(),
        rankedApplicants: deletedRankedSnapshots.reverse()
      }
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Wave AT2: Restores a course row deleted from Course Fill & Ranked Pool, removing the
 * forecast exclusion and re-inserting any deleted Assignments and Ranked_Applicants rows.
 */
function restoreDeletedCourseFillRow(snapshot) {
  const actor = assertAdmin_();
  const s = snapshot && typeof snapshot === 'object' ? snapshot : null;
  const targetCycle = String((s && s.cycleId) || '').trim();
  const courseCode = String((s && s.courseCode) || '').trim();
  const quarter = String((s && s.quarter) || '').trim();
  if (!targetCycle || !courseCode || !quarter) {
    throw new Error('Deleted course record is missing academic year, course code, or quarter.');
  }
  const targetKey = String(s.targetKey || '').trim() || (typeof courseFillExclusionKey_ === 'function'
    ? courseFillExclusionKey_(courseCode, quarter)
    : (String(quarter).slice(0, 2).toUpperCase() + '|' + courseCode.replace(/[^A-Z0-9]/gi, '').toUpperCase()));

  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment edit is in progress. Please retry in a few seconds.');
  }
  try {
    // 1. Remove exclusion from Settings.EXCLUDED_COURSE_FILL_JSON
    const settings = typeof getSettings_ === 'function' ? getSettings_() : {};
    let exclMap = {};
    if (typeof readExcludedCourseFillMap_ === 'function') {
      exclMap = Object.assign({}, readExcludedCourseFillMap_(settings));
    } else if (settings && settings.EXCLUDED_COURSE_FILL_JSON) {
      try {
        const parsed = JSON.parse(String(settings.EXCLUDED_COURSE_FILL_JSON));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) exclMap = parsed;
      } catch (e) {}
    }
    if (exclMap[targetCycle] && exclMap[targetCycle][targetKey]) {
      delete exclMap[targetCycle][targetKey];
      if (!Object.keys(exclMap[targetCycle]).length) delete exclMap[targetCycle];
      if (typeof upsertSetting_ === 'function') {
        upsertSetting_(
          'EXCLUDED_COURSE_FILL_JSON',
          JSON.stringify(exclMap),
          'Cycle-scoped Course Fill rows deleted/excluded by GPC from external Curriculum Forecast'
        );
        if (typeof invalidateSettingsCache_ === 'function') invalidateSettingsCache_();
      }
    }

    // 2. Re-append Assignments rows that do not already exist
    const existingAsgIds = {};
    readTabObjects_(CONFIG.TABS.ASSIGNMENTS).forEach(function (r) {
      const aid = String(r.Assignment_ID || '').trim();
      if (aid) existingAsgIds[aid] = true;
    });
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    let restoredAssignments = 0;
    const nowIso = new Date().toISOString();
    (Array.isArray(s.assignments) ? s.assignments : []).forEach(function (rowObj) {
      const aid = String((rowObj && rowObj.Assignment_ID) || '').trim();
      if (aid && existingAsgIds[aid]) return;
      const rec = {};
      asgHeaders.forEach(function (h) { rec[h] = rowObj && rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : ''; });
      rec.Updated_At = nowIso;
      rec.Updated_By = actor;
      appendTabObject_(CONFIG.TABS.ASSIGNMENTS, rec);
      if (aid) existingAsgIds[aid] = true;
      restoredAssignments++;
    });

    // 3. Re-append Ranked_Applicants rows
    const existingRankedKeys = {};
    readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS).forEach(function (r) {
      if (String(r.Cycle_ID || '').trim() !== targetCycle) return;
      const k = [r.Course, r.Quarter, r.Email, r.Student_Name].map(function (x) { return String(x || '').trim().toLowerCase(); }).join('|');
      existingRankedKeys[k] = true;
    });
    const rankedHeaders = SHEET_SCHEMAS_.Ranked_Applicants;
    let restoredRanked = 0;
    (Array.isArray(s.rankedApplicants) ? s.rankedApplicants : []).forEach(function (rowObj) {
      const k = [rowObj.Course, rowObj.Quarter, rowObj.Email, rowObj.Student_Name].map(function (x) { return String(x || '').trim().toLowerCase(); }).join('|');
      if (existingRankedKeys[k]) return;
      const rec = {};
      rankedHeaders.forEach(function (h) { rec[h] = rowObj && rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : ''; });
      appendTabObject_(CONFIG.TABS.RANKED_APPLICANTS, rec);
      existingRankedKeys[k] = true;
      restoredRanked++;
    });

    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
      SpreadsheetApp.flush();
    }

    logAudit_(
      'RESTORE_COURSE_FILL_ROW',
      'CourseFill',
      targetCycle + ':' + targetKey,
      'DELETED_AND_EXCLUDED',
      courseCode + ' (' + quarter + ')',
      {
        actor: actor,
        cycleId: targetCycle,
        courseCode: courseCode,
        quarter: quarter,
        restoredAssignments: restoredAssignments,
        restoredRanked: restoredRanked
      }
    );

    return {
      ok: true,
      cycleId: targetCycle,
      courseCode: courseCode,
      quarter: quarter,
      restoredAssignments: restoredAssignments,
      restoredRanked: restoredRanked
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PRIOR_TA_CRITERIA_MAP_,
    MYGRAD_ID_SENTINEL_,
    parseMyGradName_,
    inferProgramFromRoster_,
    inferSeniorityFromRoster_,
    normalizeSeniorityTier_,
    buildSeniorityMismatchAudit_,
    buildWorkbenchApplicationsRows_,
    enrichRosterProfile_,
    resolveVerifiedFundingForStudent_,
    resolveApplicationTargetCycle_,
    buildStudentApplicationConfirmationEmail_,
    validateUploadedFile_,
    resolveTrustedApplicationFileId_,
    validateFundingLetterUploadRequirement_,
    saveStudentApplication,
    resolveApplicationCriteriaPrefill_,
    normalizeTranscriptPrefillInput_,
    normalizeMyGradIdRows_,
    buildMyGradLinksMap_,
    buildWorkbenchCourseTitlesMap_,
    buildWorkbenchActionTimestamps_,
    buildJobDescriptionSummaryRows_,
    buildMidQuarterSummaryRowsFallback_,
    filterWorkbenchForecastRowsForCycle_,
    buildWorkbenchCycleSwitcherFallback_,
    attachDeclineReasonsToAssignments_,
    attachNoticeSentToAssignments_,
    summarizeAnnualOffersForWorkbench_,
    getWorkbenchAnnualOffers,
    APPLICATION_SENIORITY_TIERS_,
    planApplicationSeniorityChange_,
    setApplicationSeniority,
    buildManualSlotUpsertRecord_,
    applyAssignmentEditToRow_,
    updateManualStatusOverridesMap_,
    buildWorkbenchEvalTermDueDates_,
    buildWorkbenchRosterAndCourseOptions_,
    normSimpleQuarterKey_,
    readLiveTabHeaders_,
    normalizeCandidateEmailValue_,
    normalizeCandidateNameKey_,
    buildNameToEmailLookup_,
    resolveCandidateEmailFromWorkbook_,
    buildAssignmentDecisionsIndex_,
    buildWorkbenchOffersHistoryRows_,
    appendAssignmentDecisionRecord_,
    addManualAssignmentRow,
    assignCandidateToCourseSlot,
    normalizeVacateCourseCodes_,
    updateRankedCandidateStatus,
    updateAssignmentsBatch,
    updateAssignmentManualEdit,
    deleteAssignmentRow,
    restoreDeletedAssignmentRow,
    deleteCourseFillRow,
    restoreDeletedCourseFillRow,
    computeSubmissionLateInfo_
  };
}
