/**
 * Wave C (Q3): Legacy 2026-27 Form Dry-Run Importer & Safe-Mode Cleanup
 *
 * Imports raw applicant rows from the legacy TA Application Form Responses sheet
 * (`1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw`, tab `Form Responses 1`) into an
 * isolated dry-run cycle (`2026-27-DRYRUN`, `Status = 'DRY_RUN'`), locks global
 * `SAFE_MODE_EMAIL_ONLY = 'TRUE'`, merges scraped `Student_TA_History` by email,
 * executes `runAllocationAlgorithm_()` end-to-end, and provides 1-click cleanup
 * that refuses to touch live cycles.
 */

function isDryRunCycleId_(cycleId) {
  return /-DRYRUN$/i.test(String(cycleId || '').trim());
}

function normDryRunCourseKey_(code) {
  return String(code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function expandDryRunCourseKeys_(code) {
  const s = String(code || '').trim();
  const keys = [];
  const base = normDryRunCourseKey_(s);
  if (base) keys.push(base);
  const m = s.match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
  if (m) {
    const p = m[1].replace(/\s+/g, '').toUpperCase();
    keys.push(p + m[2].toUpperCase());
    keys.push(p + m[3].toUpperCase());
  }
  return Array.from(new Set(keys));
}

function parseLegacyCourseList_(courseListStr) {
  const codes = [];
  let currentPrefix = null;
  const parts = String(courseListStr || '').split(/,|(?:\s+and\s+)|(?:\s+or\s+)|&/i);
  parts.forEach(function (rawPart) {
    const part = rawPart.trim();
    if (!part) return;
    const fullMatch = part.match(/(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)*)/i);
    if (fullMatch) {
      currentPrefix = fullMatch[1].replace(/\s+/g, ' ').toUpperCase();
      if (currentPrefix === 'BIOA') currentPrefix = 'BIO A';
      fullMatch[2].split('/').forEach(function (num) {
        const cleanNum = num.trim().toUpperCase();
        if (cleanNum) {
          codes.push({
            display: currentPrefix + ' ' + cleanNum,
            key: normDryRunCourseKey_(currentPrefix + cleanNum)
          });
        }
      });
      return;
    }
    if (currentPrefix) {
      const numMatch = part.match(/^(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)*)\b/i);
      if (numMatch) {
        numMatch[1].split('/').forEach(function (num) {
          const cleanNum = num.trim().toUpperCase();
          if (cleanNum) {
            codes.push({
              display: currentPrefix + ' ' + cleanNum,
              key: normDryRunCourseKey_(currentPrefix + cleanNum)
            });
          }
        });
      }
    }
  });
  return codes;
}

/**
 * Pure parser: extract `(satisfies requirements of ...)` and
 * `(relevant to requirements of ...)` course codes from legacy Google Form
 * criteria checkbox strings.
 */
function extractLegacyCriteriaCodes_(criteriaText) {
  const text = String(criteriaText || '');
  const parenRe = /\(([^)]*(?:satisfies requirements of|relevant to requirements of)[^)]*)\)/gi;
  const subRe = /(satisfies requirements of|relevant to requirements of)\s+([\s\S]*?)(?=(?:[,;]?\s*(?:satisfies requirements of|relevant to requirements of)\b)|$)/gi;
  const satSet = {};
  const relSet = {};
  const satisfies = [];
  const relevant = [];
  const clauses = [];
  let lastIndex = 0;
  let pm;

  while ((pm = parenRe.exec(text)) !== null) {
    const rawReason = text.slice(lastIndex, pm.index);
    lastIndex = parenRe.lastIndex;
    const reasonText = rawReason.replace(/^[\s,;]+|[\s,;]+$/g, '').replace(/^(?:or[\s,]+)+/i, '');
    const inner = pm[1];
    subRe.lastIndex = 0;
    let sm;
    while ((sm = subRe.exec(inner)) !== null) {
      const kind = sm[1].toLowerCase().indexOf('satisfies') === 0 ? 'SATISFIES' : 'RELEVANT';
      const parsed = parseLegacyCourseList_(sm[2]);
      const codeKeys = [];
      parsed.forEach(function (c) {
        codeKeys.push(c.key);
        if (kind === 'SATISFIES') {
          if (!satSet[c.key]) { satSet[c.key] = true; satisfies.push(c.key); }
        } else {
          if (!relSet[c.key]) { relSet[c.key] = true; relevant.push(c.key); }
        }
      });
      clauses.push({ kind: kind, reasonText: reasonText, codes: codeKeys });
    }
  }

  return { satisfies: satisfies, relevant: relevant, clauses: clauses };
}

/**
 * Map extracted legacy course-eligibility clauses to structured `Criterion_ID`s
 * using `Course_Criteria_Map` and optional `Criteria_Catalog`. Logs any course
 * codes that do not match an entry in `Course_Criteria_Map`.
 */
function mapLegacyCriteriaToIds_(criteriaText, mapRows, catalogRows) {
  const extracted = extractLegacyCriteriaCodes_(criteriaText);
  const catById = {};
  (catalogRows || []).forEach(function (c) {
    catById[String(c.Criterion_ID || '').trim()] = c;
  });

  const satByCode = {};
  const relByCode = {};
  (mapRows || []).forEach(function (m) {
    const cid = String(m.Criterion_ID || '').trim();
    const strength = String(m.Strength || '').toUpperCase().trim();
    if (!cid) return;
    expandDryRunCourseKeys_(m.Course_Code).forEach(function (k) {
      if (strength === 'SATISFIES') {
        if (!satByCode[k]) satByCode[k] = [];
        if (satByCode[k].indexOf(cid) === -1) satByCode[k].push(cid);
      } else {
        if (!relByCode[k]) relByCode[k] = [];
        if (relByCode[k].indexOf(cid) === -1) relByCode[k].push(cid);
      }
    });
  });

  function isPriorTaCriterion(cid) {
    const cat = catById[cid];
    if (!cat) return false;
    return /previously\s+(?:held\s+a\s+ta|been\s+a\s+ta|taken\s+or\s+ta)|previous\s+work\s+as\s+a\s+ta/i.test(String(cat.Prompt_Text || ''));
  }

  const selectedSet = {};
  const criterionIds = [];
  const unmappedSet = {};
  const unmappedCodes = [];

  extracted.clauses.forEach(function (cl) {
    const reasonLooksLikeTa = /previously\s+(?:held\s+a\s+ta|been\s+a\s+ta|ta['’]?d)|previous\s+work\s+as\s+a\s+ta/i.test(cl.reasonText);
    cl.codes.forEach(function (codeKey) {
      const candidates = cl.kind === 'SATISFIES'
        ? (satByCode[codeKey] || [])
        : ((relByCode[codeKey] && relByCode[codeKey].length) ? relByCode[codeKey] : (satByCode[codeKey] || []));

      if (!candidates.length) {
        if (!unmappedSet[codeKey]) {
          unmappedSet[codeKey] = true;
          unmappedCodes.push(codeKey);
        }
        return;
      }

      // Prefer a criterion whose TA vs coursework polarity matches the legacy clause
      let chosen = candidates.find(function (cid) { return isPriorTaCriterion(cid) === reasonLooksLikeTa; });
      if (!chosen) chosen = candidates[0];
      if (!selectedSet[chosen]) {
        selectedSet[chosen] = true;
        criterionIds.push(chosen);
      }
    });
  });

  return { criterionIds: criterionIds, unmappedCodes: unmappedCodes };
}

function normalizeLegacyQuarterToken_(rawStr) {
  const m = String(rawStr || '').match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})\b/i);
  if (!m) return '';
  const q = m[1].toUpperCase();
  const yr = m[2].length === 2 ? ('20' + m[2]) : m[2];
  const prefix = /^(AU|FA)/.test(q) ? 'AUT' : /^(WI|WT)/.test(q) ? 'WIN' : /^SP/.test(q) ? 'SPR' : 'SUM';
  return prefix + yr;
}

/**
 * Pure merger: combine scraped `Student_TA_History` rows for a student with
 * legacy form `list your .* TA position` strings, deduplicated by normalized
 * `(quarter, courseCode)` so TA quarters are never double-counted.
 */
function mergePriorTaHistoryForStudent_(studentEmail, legacyTaStrings, historyRows) {
  const target = String(studentEmail || '').trim().toLowerCase();
  const merged = [];
  const seenKey = {};
  const seenCourseFromHistory = {};
  let mergedFromHistoryCount = 0;

  (historyRows || []).forEach(function (h) {
    if (String(h.Student_Email || '').trim().toLowerCase() !== target) return;
    const q = normalizeLegacyQuarterToken_(h.Quarter) || String(h.Quarter || '').trim().toUpperCase();
    const cc = String(h.Course_Code || '').trim().toUpperCase();
    const key = q + '|' + normDryRunCourseKey_(cc);
    if (!cc || seenKey[key]) return;
    seenKey[key] = true;
    seenCourseFromHistory[normDryRunCourseKey_(cc)] = true;
    merged.push({ quarter: q, courseCode: cc, source: h.Source || 'Student_TA_History' });
    mergedFromHistoryCount++;
  });

  (legacyTaStrings || []).forEach(function (raw) {
    const s = String(raw || '').trim();
    const upper = s.toUpperCase();
    if (!s || upper === 'N/A' || upper === 'NA' || upper === 'NONE' || upper === '-') return;
    const q = normalizeLegacyQuarterToken_(s);
    const parsedCourses = parseLegacyCourseList_(s);
    if (parsedCourses.length) {
      parsedCourses.forEach(function (c) {
        // Avoid double-counting a quarterless legacy entry already verified in Student_TA_History
        if (!q && seenCourseFromHistory[c.key]) return;
        const key = q + '|' + c.key;
        if (seenKey[key]) return;
        seenKey[key] = true;
        merged.push({ quarter: q, courseCode: c.display, source: 'Legacy Form' });
      });
    } else {
      const key = q + '|' + normDryRunCourseKey_(s);
      if (!seenKey[key]) {
        seenKey[key] = true;
        merged.push({ quarter: q, courseCode: s, source: 'Legacy Form' });
      }
    }
  });

  return {
    rows: merged,
    count: merged.length,
    mergedFromHistoryCount: mergedFromHistoryCount
  };
}

function extractLegacyDriveIdsLocal_(cell) {
  if (typeof extractDriveIdsFromUrlCell_ === 'function') {
    return extractDriveIdsFromUrlCell_(String(cell || ''));
  }
  const s = String(cell || '');
  const out = [];
  const seen = {};
  s.split(/[\s,]+/).forEach(function (part) {
    const p = part.trim();
    if (!p) return;
    const m = p.match(/[?&]id=([-\w]{20,})/) || p.match(/\/d\/([-\w]{20,})/);
    if (m && !seen[m[1]]) { seen[m[1]] = true; out.push(m[1]); }
  });
  return out;
}

function deriveSubfieldFromProgram_(program) {
  const p = String(program || '').toLowerCase();
  if (p.indexOf('archaeolog') !== -1 || p.indexOf('archy') !== -1) return 'ARCHY';
  if (p.indexOf('biolog') !== -1 || p.indexOf('bio a') !== -1) return 'BIO A';
  if (p.indexOf('sociocultural') !== -1 || p.indexOf('anthropolog') !== -1) return 'ANTH';
  return '';
}

/**
 * Pure mapper: convert one legacy `Form Responses 1` row object into an
 * `Applications` record + `Application_Eligibility` rows + unmapped course list.
 */
function mapLegacyFormRowToApplication_(rowObj, headers, options) {
  const opts = options || {};
  const cycleId = String(opts.cycleId || '2026-27-DRYRUN').trim();
  const row = rowObj || {};
  const hdrs = Array.isArray(headers) && headers.length ? headers : Object.keys(row);

  function findVal(re) {
    const h = hdrs.find(function (k) { return re.test(String(k || '')); });
    return h !== undefined ? row[h] : '';
  }
  function findAllVals(re) {
    return hdrs.filter(function (k) { return re.test(String(k || '')); }).map(function (k) { return row[k]; });
  }
  function toIso(v) {
    if (!v) return new Date().toISOString();
    if (v instanceof Date) return v.toISOString();
    const d = new Date(v);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  function isYes(v) {
    return String(v || '').trim().toUpperCase().indexOf('YES') === 0 ||
      String(v || '').trim().toUpperCase() === 'TRUE';
  }

  const email = String(findVal(/^email\s*address$|email/i) || '').trim().toLowerCase();
  const firstName = String(findVal(/first\s*name/i) || '').trim();
  const lastName = String(findVal(/last\s*name/i) || '').trim();
  const program = String(findVal(/which\s+program|graduate\s+program/i) || '').trim();
  const seniority = String(findVal(/seniority/i) || '').trim();
  const academicAlertRaw = String(findVal(/academic\s*(notification|alert)/i) || '');
  const academicAlert = /YES/i.test(academicAlertRaw) ? 'YES' : 'NO';
  const teachingUw = String(findVal(/teaching@uw/i) || '').trim();

  const fundAu = isYes(findVal(/guaranteed\s+funding.*(?:aut|au\b|fall)/i)) ? 'YES' : 'NO';
  const fundWi = isYes(findVal(/guaranteed\s+funding.*(?:win|wtr|wi\b)/i)) ? 'YES' : 'NO';
  const fundSp = isYes(findVal(/guaranteed\s+funding.*(?:spr|sp\b)/i)) ? 'YES' : 'NO';

  const availAuRaw = findVal(/availab.*(?:aut|au\b|fall)/i);
  const availWiRaw = findVal(/availab.*(?:win|wtr|wi\b)/i);
  const availSpRaw = findVal(/availab.*(?:spr|sp\b)/i);
  const availAu = String(availAuRaw || '').trim() ? (String(availAuRaw).toUpperCase().indexOf('NO') === 0 ? 'NO' : 'YES') : 'YES';
  const availWi = String(availWiRaw || '').trim() ? (String(availWiRaw).toUpperCase().indexOf('NO') === 0 ? 'NO' : 'YES') : 'YES';
  const availSp = String(availSpRaw || '').trim() ? (String(availSpRaw).toUpperCase().indexOf('NO') === 0 ? 'NO' : 'YES') : 'YES';

  const evalSummaryStr = String(findVal(/evaluation\s+summary\s*\(auto\)/i) || '');
  const acmMatch = evalSummaryStr.match(/Mean\s+ACM\s+([\d.]+)/i);
  const oeaMeanAcm = acmMatch ? parseFloat(acmMatch[1]) : '';

  const oeaIds = extractLegacyDriveIdsLocal_(findVal(/upload.*oea|oea\/faculty\s+evaluations/i)).join(',');
  const cvId = extractLegacyDriveIdsLocal_(findVal(/\bcv\b|curriculum\s+vitae|resume/i))[0] || '';
  const transcriptId = extractLegacyDriveIdsLocal_(findVal(/transcript/i))[0] || '';
  const fundingLetterId = extractLegacyDriveIdsLocal_(findVal(/funding.*letter|offer.*letter|upload.*funding|letter.*funding/i))[0] || '';

  const legacyTaStrings = findAllVals(/list\s+your\s+.*\s+TA\s+position/i);
  const mergedTa = mergePriorTaHistoryForStudent_(email, legacyTaStrings, opts.historyRows || []);

  const criteriaVals = findAllVals(/choose\s+\*?all\*?\s+criteria|eligible\s+to\s+ta|eligibility\s+criteria/i);
  const criteriaText = criteriaVals.filter(Boolean).join('; ');
  const mappedCriteria = mapLegacyCriteriaToIds_(criteriaText, opts.mapRows || [], opts.catalogRows || []);

  const submittedAt = toIso(findVal(/timestamp/i));
  const netId = (email.split('@')[0] || 'applicant').replace(/[^a-z0-9._-]/gi, '');
  const appId = 'APP-' + cycleId + '-' + netId;

  const catById = {};
  (opts.catalogRows || []).forEach(function (c) { catById[String(c.Criterion_ID || '').trim()] = c; });

  const eligibilityRows = mappedCriteria.criterionIds.map(function (cid) {
    const cat = catById[cid] || {};
    return {
      Application_ID: appId,
      Cycle_ID: cycleId,
      Student_Email: email,
      Criterion_ID: cid,
      Subfield: cat.Subfield || '',
      Rendered_Label: cat.Rendered_Label || ''
    };
  });

  const application = {
    Application_ID: appId,
    Cycle_ID: cycleId,
    Status: 'SUBMITTED',
    Submitted_At: submittedAt,
    Updated_At: new Date().toISOString(),
    Student_Email: email,
    First_Name: firstName,
    Last_Name: lastName,
    Program: program,
    Subfield: deriveSubfieldFromProgram_(program),
    Seniority: seniority,
    Academic_Alert: academicAlert,
    Teaching_UW_Status: teachingUw,
    Avail_AU: availAu,
    Avail_WI: availWi,
    Avail_SP: availSp,
    Self_Funded_AU: fundAu,
    Self_Funded_WI: fundWi,
    Self_Funded_SP: fundSp,
    Funding_Letter_File_ID: fundingLetterId,
    Funding_Letter_Parsed_Quarters: '',
    Funding_Letter_Snippet: '',
    Funding_Verification_Status: (fundAu === 'YES' || fundWi === 'YES' || fundSp === 'YES') ? (fundingLetterId ? 'PENDING_OCR' : 'MISSING_LETTER') : '',
    Verified_Funded_AU: '',
    Verified_Funded_WI: '',
    Verified_Funded_SP: '',
    Funding_Exception_Note: '',
    Prior_TA_Count: mergedTa.count,
    Prior_TA_Courses_JSON: JSON.stringify(mergedTa.rows),
    Additional_Details: String(findVal(/additional\s+details/i) || '').trim(),
    OEA_File_IDs: oeaIds,
    OEA_Mean_ACM: oeaMeanAcm,
    CV_File_ID: cvId,
    Transcript_File_ID: transcriptId
  };

  return {
    application: application,
    eligibilityRows: eligibilityRows,
    unmappedCodes: mappedCriteria.unmappedCodes,
    mergedFromHistoryCount: mergedTa.mergedFromHistoryCount
  };
}

function deleteRowsMatchingCycle_(tabName, cycleId) {
  const sh = getTab_(tabName);
  const headers = SHEET_SCHEMAS_[tabName];
  if (!headers || sh.getLastRow() < 2) return 0;
  const rows = readTabObjects_(tabName);
  const kept = rows.filter(function (r) { return String(r.Cycle_ID || '').trim() !== String(cycleId); });
  const removed = rows.length - kept.length;
  if (removed === 0) return 0;
  sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(sh.getLastColumn(), headers.length)).clearContent();
  if (kept.length) {
    sh.getRange(2, 1, kept.length, headers.length).setValues(
      kept.map(function (r) {
        return headers.map(function (h) { return r[h] !== undefined && r[h] !== null ? r[h] : ''; });
      })
    );
  }
  return removed;
}

const LEGACY_MANUAL_EDIT_TAB_NAME_ = 'Ranked_Applicants_Manual_Edit';
const LEGACY_MANUAL_EDIT_GID_ = 1685914320;
const LEGACY_RANKED_TAB_NAME_ = 'Ranked_Applicants';
const LEGACY_RANKED_GID_ = 1776536234;

/**
 * Pure helper (Wave J2): normalize legacy quarter strings while preserving exact
 * academic years (e.g., 'AU 2026'/'AU26'/'Autumn 2026' -> 'AUT26', 'WI 2027' -> 'WIN27',
 * 'SP 2027' -> 'SPR27'). Never silently rewrites 2026-27 into 2027-28.
 */
function normalizeLegacyQuarterToCycle_(rawQuarter, cycle) {
  const s = String(rawQuarter || '').trim();
  if (!s) return '';
  const m = s.match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})?\b/i);
  if (!m) return s.toUpperCase();
  const q = m[1].toUpperCase();
  const qShort = /^(AU|FA)/.test(q) ? 'AU' : /^(WI|WT)/.test(q) ? 'WI' : /^SP/.test(q) ? 'SP' : 'SU';
  const prefix = qShort === 'AU' ? 'AUT' : (qShort === 'WI' ? 'WIN' : (qShort === 'SP' ? 'SPR' : 'SUM'));

  if (m[2]) {
    const yy = m[2].length === 4 ? m[2].slice(-2) : m[2];
    return prefix + yy;
  }

  // Yearless quarter word: infer from cycle metadata (defaulting to 2026-27)
  const cyc = (cycle && typeof cycle === 'object') ? cycle : { Cycle_ID: String(cycle || '2026-27-DRYRUN') };
  const cid = String(cyc.Cycle_ID || '2026-27').trim();
  const cm = cid.match(/(\d{4})-(\d{2,4})/);
  const startYr = cm ? parseInt(cm[1], 10) : 2026;
  const endYr = cm ? (cm[2].length === 2 ? parseInt(String(startYr).slice(0, 2) + cm[2], 10) : parseInt(cm[2], 10)) : (startYr + 1);
  if (qShort === 'AU' && cyc.Quarter_AU) return normalizeLegacyQuarterToCycle_(cyc.Quarter_AU, null) || ('AUT' + String(startYr).slice(-2));
  if (qShort === 'WI' && cyc.Quarter_WI) return normalizeLegacyQuarterToCycle_(cyc.Quarter_WI, null) || ('WIN' + String(endYr).slice(-2));
  if (qShort === 'SP' && cyc.Quarter_SP) return normalizeLegacyQuarterToCycle_(cyc.Quarter_SP, null) || ('SPR' + String(endYr).slice(-2));
  const yr = qShort === 'AU' ? startYr : endYr;
  return prefix + String(yr).slice(-2);
}

function contractStartForNormalizedQuarter_(normQuarter, cycle) {
  const q = String(normQuarter || '').trim().toUpperCase();
  const m = q.match(/^(AUT|WIN|SPR|SUM)(\d{2})$/);
  if (!m) return '';
  const yr = 2000 + parseInt(m[2], 10);
  if (m[1] === 'AUT') return yr + '-09-16';
  if (m[1] === 'WIN') return (yr - 1) + '-12-16';
  if (m[1] === 'SPR') return yr + '-03-16';
  if (cycle && typeof cycle === 'object') {
    if (m[1] === 'AUT' && cycle.Contract_Start_AU) return String(cycle.Contract_Start_AU);
    if (m[1] === 'WIN' && cycle.Contract_Start_WI) return String(cycle.Contract_Start_WI);
    if (m[1] === 'SPR' && cycle.Contract_Start_SP) return String(cycle.Contract_Start_SP);
  }
  return '';
}

/**
 * Pure parser (Wave J2): parse `Ranked_Applicants_Manual_Edit` rows (2D sheet values
 * or array of objects) into `Ranked_Applicants` rows + `Assignments` rows while
 * preserving exact Quarters (AUT26/WIN27/SPR27), TAs, GPC_Notes, and slot indices.
 */
function parseLegacyManualEditRows_(rawValues, options) {
  const opts = options || {};
  const cycleId = String(opts.cycleId || '2026-27-DRYRUN').trim();
  const cycle = opts.cycle || {
    Cycle_ID: cycleId,
    Quarter_AU: 'AUT26',
    Quarter_WI: 'WIN27',
    Quarter_SP: 'SPR27',
    Contract_Start_AU: '2026-09-16',
    Contract_Start_WI: '2026-12-16',
    Contract_Start_SP: '2027-03-16'
  };
  const actor = String(opts.actor || 'legacy-manual-edit').trim();
  const nowIso = String(opts.nowIso || new Date().toISOString());

  let rowObjs = [];
  if (Array.isArray(rawValues) && rawValues.length && Array.isArray(rawValues[0])) {
    const hdrs = rawValues[0].map(function (h) { return String(h || '').trim(); });
    for (let i = 1; i < rawValues.length; i++) {
      const r = rawValues[i];
      if (!r || !r.some(function (v) { return String(v == null ? '' : v).trim() !== ''; })) continue;
      const obj = {};
      hdrs.forEach(function (h, c) { if (h) obj[h] = r[c]; });
      rowObjs.push(obj);
    }
  } else if (Array.isArray(rawValues)) {
    rowObjs = rawValues.filter(function (o) { return o && typeof o === 'object'; });
  }

  function normHdrKey(k) {
    return String(k || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }
  function getField(normObj, candidates) {
    for (let i = 0; i < candidates.length; i++) {
      const k = candidates[i];
      if (normObj[k] !== undefined && normObj[k] !== null && String(normObj[k]).trim() !== '') {
        return String(normObj[k]).trim();
      }
    }
    return '';
  }

  const rankedRows = [];
  const assignmentRows = [];
  const byQuarter = {};
  const slotCounterByQC = {};
  const usedSlotByQC = {};
  const seenAppointedIdx = {};
  let notesPreserved = 0;
  let skippedRows = 0;
  let duplicateAssignmentsSkipped = 0;

  rowObjs.forEach(function (rawObj) {
    const normObj = {};
    Object.keys(rawObj).forEach(function (k) {
      const nk = normHdrKey(k);
      if (nk && normObj[nk] === undefined) normObj[nk] = rawObj[k];
    });

    const rawQuarter = getField(normObj, ['quarter', 'term', 'qtr']);
    const courseCode = getField(normObj, ['course_code', 'course', 'course_number']);
    const taName = getField(normObj, ['ta_name', 'applicant_name', 'student_name', 'name']);
    const taEmail = getField(normObj, ['ta_email', 'email', 'student_email', 'applicant_email']).toLowerCase();

    if (!courseCode || (!taName && !taEmail)) {
      skippedRows++;
      return;
    }

    const normQuarter = normalizeLegacyQuarterToCycle_(rawQuarter, cycle);
    const normCourseKey = normDryRunCourseKey_(courseCode);
    const tasNeededRaw = getField(normObj, ['tas_needed', 'ta_needed', 'slots_needed', 'slots']);
    const tasNeeded = tasNeededRaw && !isNaN(Number(tasNeededRaw)) ? Number(tasNeededRaw) : 1;
    const rankRaw = getField(normObj, ['rank', 'ranking']);
    const rankNum = rankRaw && !isNaN(Number(rankRaw)) ? Number(rankRaw) : '';
    const apptStatus = getField(normObj, ['appointment_status']);
    const asgStatusRaw = getField(normObj, ['assignment_status', 'status']);
    const assignType = getField(normObj, ['assignment_type', 'assignment_source', 'source']);
    const program = getField(normObj, ['program', 'ta_program']);
    const credStrength = getField(normObj, ['credential_strength', 'credential']);
    const rawFunded = getField(normObj, ['guaranteed_funding', 'guaranteed_funding_quarter', 'funded']);
    const fundedYesNo = /^(YES|TRUE|1|Y|GUARANTEED)/i.test(rawFunded) ? 'YES' : 'NO';
    const cRankGroup = getField(normObj, ['c_rank_group', 'rank_group']);
    const seniority = getField(normObj, ['seniority']);
    const taHist = getField(normObj, ['ta_quarters_history', 'prior_ta_count', 'ta_history']);
    const d1 = getField(normObj, ['readiness_d1']);
    const d2 = getField(normObj, ['acm_score_d2', 'oea_mean_acm']);
    const d3 = getField(normObj, ['cv_status_d3']);
    const d4 = getField(normObj, ['transcript_status_d4']);
    const eligReasons = getField(normObj, ['eligibility_reasons', 'matched_criteria', 'course_familiarity']);
    const gpcNotes = getField(normObj, ['gpc_notes', 'notes', 'comments', 'note', 'manual_notes']);
    const instrName = getField(normObj, ['instructor_name', 'instructor', 'prof_name']);
    const instrEmail = getField(normObj, ['instructor_email', 'prof_email']).toLowerCase();
    const schedule = getField(normObj, ['meeting_schedule', 'schedule']);
    const slotRaw = getField(normObj, ['slot_index', 'slot']);

    rankedRows.push({
      Cycle_ID: cycleId,
      Quarter: normQuarter,
      Course: courseCode,
      TAs_Needed: tasNeeded,
      Rank: rankNum,
      Appointment_Status: apptStatus || (asgStatusRaw ? 'Appointed' : 'Waitlist'),
      Assignment_Type: assignType,
      Applicant_Name: taName,
      Email: taEmail,
      Program: program,
      Credential_Strength: credStrength,
      Guaranteed_Funding: fundedYesNo,
      C_Rank_Group: cRankGroup,
      Seniority: seniority,
      TA_Quarters_History: taHist,
      Readiness_D1: d1,
      ACM_Score_D2: d2,
      CV_Status_D3: d3,
      Transcript_Status_D4: d4,
      Eligibility_Reasons: eligReasons
    });

    const isAppointed = apptStatus
      ? /^appoint/i.test(apptStatus)
      : /^(ACCEPTED|ACTIVE|OFFER_SENT|CHANGE_SENT|READY_TO_NOTIFY|COMPLETED|PROPOSED)$/i.test(asgStatusRaw);
    if (!isAppointed) return;

    const dedupKey = [normQuarter, normCourseKey, taEmail || taName.toLowerCase()].join('|');
    if (seenAppointedIdx[dedupKey] !== undefined) {
      duplicateAssignmentsSkipped++;
      const prev = assignmentRows[seenAppointedIdx[dedupKey]];
      if (gpcNotes && !prev.GPC_Notes) {
        prev.GPC_Notes = gpcNotes;
        notesPreserved++;
      }
      return;
    }

    const qcKey = normQuarter + '|' + normCourseKey;
    if (!usedSlotByQC[qcKey]) usedSlotByQC[qcKey] = {};
    let slotIdx = (slotRaw && !isNaN(parseInt(slotRaw, 10)) && parseInt(slotRaw, 10) > 0)
      ? parseInt(slotRaw, 10)
      : ((slotCounterByQC[qcKey] || 0) + 1);
    while (usedSlotByQC[qcKey][slotIdx]) slotIdx++;
    usedSlotByQC[qcKey][slotIdx] = true;
    slotCounterByQC[qcKey] = Math.max(slotCounterByQC[qcKey] || 0, slotIdx);

    const validStatuses = ['PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT', 'CHANGE_PENDING', 'CHANGE_SENT', 'ACCEPTED', 'DECLINED', 'ACTIVE', 'COMPLETED'];
    const asgUp = asgStatusRaw.toUpperCase();
    const resolvedStatus = validStatuses.indexOf(asgUp) !== -1 ? asgUp : 'PROPOSED';
    const qShort = normQuarter.slice(0, 2) || 'AU';
    const contractStart = contractStartForNormalizedQuarter_(normQuarter, cycle);
    const asgSource = assignType ? ('Manual Edit Import (' + assignType + ')') : 'Manual Edit Import';

    const asgObj = {
      Assignment_ID: 'ASG-' + cycleId + '-' + normCourseKey + '-' + qShort + '-' + slotIdx,
      Cycle_ID: cycleId,
      Quarter: normQuarter,
      Course_Code: courseCode,
      Slot_Index: slotIdx,
      Meeting_Schedule: schedule,
      Instructor_Name: instrName,
      Instructor_Email: instrEmail,
      TA_Name: taName,
      TA_Email: taEmail,
      TA_Program: program,
      Guaranteed_Funding_Quarter: fundedYesNo,
      Credential_Strength: credStrength,
      Assignment_Source: asgSource,
      Contract_Start_Date: contractStart,
      Assignment_Status: resolvedStatus,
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
      GPC_Notes: gpcNotes,
      Updated_At: nowIso,
      Updated_By: actor
    };

    seenAppointedIdx[dedupKey] = assignmentRows.length;
    assignmentRows.push(asgObj);
    byQuarter[normQuarter] = (byQuarter[normQuarter] || 0) + 1;
    if (gpcNotes) notesPreserved++;
  });

  return {
    totalRowsRead: rowObjs.length,
    rankedRows: rankedRows,
    assignmentRows: assignmentRows,
    byQuarter: byQuarter,
    notesPreserved: notesPreserved,
    skippedRows: skippedRows,
    duplicateAssignmentsSkipped: duplicateAssignmentsSkipped
  };
}

function findLegacyManualEditSheet_(ss) {
  if (!ss) return null;
  const byName = ss.getSheetByName(LEGACY_MANUAL_EDIT_TAB_NAME_);
  if (byName) return byName;
  const all = ss.getSheets();
  for (let i = 0; i < all.length; i++) {
    if (all[i].getSheetId() === LEGACY_MANUAL_EDIT_GID_) return all[i];
  }
  return null;
}

function findLegacyRankedSheet_(ss) {
  if (!ss) return null;
  const byName = ss.getSheetByName(LEGACY_RANKED_TAB_NAME_);
  if (byName) return byName;
  const all = ss.getSheets();
  for (let i = 0; i < all.length; i++) {
    if (all[i].getSheetId() === LEGACY_RANKED_GID_) return all[i];
  }
  return null;
}

/**
 * Pure helper (Wave K5): combine parsed full `Ranked_Applicants` (`gid=1776536234`)
 * and `Ranked_Applicants_Manual_Edit` (`gid=1685914320`) payloads.
 * - Uses full `Ranked_Applicants` as the primary source for `rankedRows` (so Course Fill,
 *   TAs_Needed, eligible counts, and waitlists cover every AU26/WI27/SP27 course),
 *   merging any extra rows present only in `Ranked_Applicants_Manual_Edit` without
 *   duplicating `(Quarter, Course, Email)`.
 * - Uses `Ranked_Applicants_Manual_Edit` as the authoritative source for `assignmentRows`
 *   (appointed TAs, manual overrides, and `GPC_Notes`), falling back to `rankedParsed`
 *   only when manual edit is missing or has zero appointed rows.
 */
function mergeLegacyRankedAndManualEdit_(rankedParsed, manualParsed, meta) {
  const m = meta || {};
  const rp = rankedParsed || null;
  const mp = manualParsed || null;
  const rankedRows = [];
  const seenRankedKey = {};

  function addRankedRow(r) {
    if (!r) return;
    const q = String(r.Quarter || '').trim().toUpperCase();
    const cc = normDryRunCourseKey_(r.Course || r.Course_Code);
    const em = String(r.Email || r.Applicant_Name || '').trim().toLowerCase();
    const key = [q, cc, em].join('|');
    if (seenRankedKey[key]) return;
    seenRankedKey[key] = true;
    rankedRows.push(r);
  }

  if (rp && Array.isArray(rp.rankedRows)) {
    rp.rankedRows.forEach(addRankedRow);
  }
  if (mp && Array.isArray(mp.rankedRows)) {
    mp.rankedRows.forEach(addRankedRow);
  }

  const useManualAsg = Boolean(mp && Array.isArray(mp.assignmentRows) && mp.assignmentRows.length > 0);
  const asgSource = useManualAsg ? mp : (rp || { assignmentRows: [], byQuarter: {}, notesPreserved: 0, skippedRows: 0, duplicateAssignmentsSkipped: 0 });
  const assignmentRows = Array.isArray(asgSource.assignmentRows) ? asgSource.assignmentRows.slice() : [];
  const byQuarter = {};
  let notesPreserved = 0;
  assignmentRows.forEach(function (a) {
    const q = String(a.Quarter || '').trim();
    if (q) byQuarter[q] = (byQuarter[q] || 0) + 1;
    if (String(a.GPC_Notes || '').trim()) notesPreserved++;
  });

  return {
    rankedTabName: String(m.rankedTabName || (rp ? LEGACY_RANKED_TAB_NAME_ : '')),
    manualTabName: String(m.manualTabName || (mp ? LEGACY_MANUAL_EDIT_TAB_NAME_ : '')),
    totalRowsRead: ((rp && rp.totalRowsRead) || 0) + ((mp && mp.totalRowsRead) || 0),
    rankedRows: rankedRows,
    assignmentRows: assignmentRows,
    rankedCount: rankedRows.length,
    assignmentsImported: assignmentRows.length,
    assignmentsSourceTab: useManualAsg ? (m.manualTabName || LEGACY_MANUAL_EDIT_TAB_NAME_) : (m.rankedTabName || LEGACY_RANKED_TAB_NAME_),
    byQuarter: byQuarter,
    notesPreserved: notesPreserved,
    skippedRows: ((rp && rp.skippedRows) || 0) + ((mp && mp.skippedRows) || 0),
    duplicateAssignmentsSkipped: (asgSource.duplicateAssignmentsSkipped || 0)
  };
}

/**
 * Admin endpoint (Wave J2 + K5): import full `Ranked_Applicants` (`gid=1776536234`)
 * and GPC manual-edited AU26/WI27/SP27 assignments (with `GPC_Notes`) from
 * `Ranked_Applicants_Manual_Edit` (`gid=1685914320`) in
 * `1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw` into the isolated dry-run cycle.
 */
function importLegacyManualEditAssignments(legacySheetId, options) {
  const actor = assertAdmin_();
  const opts = options || {};
  const settings = getSettings_();
  const activeCycleId = String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID).trim();
  const dryRunCycleId = String(opts.cycleId || opts.dryRunCycleId || (isDryRunCycleId_(activeCycleId) ? activeCycleId : '2026-27-DRYRUN')).trim();

  if (!isDryRunCycleId_(dryRunCycleId) && opts.allowLive !== true) {
    throw new Error('Cannot overwrite the live academic year "' + dryRunCycleId + '". Choose a test academic year instead.');
  }

  // Lock Safe Mode first before writing dry-run assignments
  if (isDryRunCycleId_(dryRunCycleId)) {
    upsertSetting_('SAFE_MODE_EMAIL_ONLY', 'TRUE', 'Global dry-run email & Drive-share safety lock');
  }

  // Ensure isolated DRY_RUN cycle row exists
  const cyclesTab = getTab_(CONFIG.TABS.CYCLES);
  const cycleHeaders = SHEET_SCHEMAS_.Cycles;
  const existingCycles = readTabObjects_(CONFIG.TABS.CYCLES);
  const existingDry = existingCycles.find(function (c) { return String(c.Cycle_ID || '').trim() === dryRunCycleId; });
  const dryCycleObj = existingDry || {
    Cycle_ID: dryRunCycleId,
    Status: 'DRY_RUN',
    Quarter_AU: String(opts.quarterAU || 'AUT26'),
    Quarter_WI: String(opts.quarterWI || 'WIN27'),
    Quarter_SP: String(opts.quarterSP || 'SPR27'),
    Contract_Start_AU: '2026-09-16',
    Contract_Start_WI: '2026-12-16',
    Contract_Start_SP: '2027-03-16',
    Published_Version: 'DRY-RUN'
  };
  if (!existingDry) {
    appendTabObject_(CONFIG.TABS.CYCLES, dryCycleObj);
  } else if (isDryRunCycleId_(dryRunCycleId)) {
    ['Status', 'Quarter_AU', 'Quarter_WI', 'Quarter_SP', 'Contract_Start_AU', 'Contract_Start_WI', 'Contract_Start_SP'].forEach(function (col) {
      if (!existingDry[col] && dryCycleObj[col]) {
        const idx = cycleHeaders.indexOf(col);
        if (idx !== -1) cyclesTab.getRange(existingDry._rowNumber, idx + 1).setValue(dryCycleObj[col]);
      }
    });
  }
  if (typeof invalidateCyclesCache_ === 'function') invalidateCyclesCache_();

  const sheetId = String(legacySheetId || settings.LEGACY_RESPONSES_SPREADSHEET_ID || CONFIG.LEGACY_RESPONSES_SPREADSHEET_ID).trim();
  const legacySs = opts.legacySpreadsheet || SpreadsheetApp.openById(sheetId);
  const manualSh = findLegacyManualEditSheet_(legacySs);
  const rankedSh = findLegacyRankedSheet_(legacySs);
  const hasManual = Boolean(manualSh && manualSh.getLastRow() >= 2);
  const hasRanked = Boolean(rankedSh && rankedSh.getLastRow() >= 2);
  if (!hasManual && !hasRanked) {
    throw new Error(
      'Could not find non-empty tab "' + LEGACY_MANUAL_EDIT_TAB_NAME_ + '" (gid=' + LEGACY_MANUAL_EDIT_GID_ +
      ') or "' + LEGACY_RANKED_TAB_NAME_ + '" (gid=' + LEGACY_RANKED_GID_ + ') in spreadsheet ' + sheetId
    );
  }

  const parseOpts = { cycleId: dryRunCycleId, cycle: dryCycleObj, actor: actor };
  const rankedParsed = hasRanked ? parseLegacyManualEditRows_(rankedSh.getDataRange().getValues(), parseOpts) : null;
  const manualParsed = hasManual ? parseLegacyManualEditRows_(manualSh.getDataRange().getValues(), parseOpts) : null;
  const parsed = mergeLegacyRankedAndManualEdit_(rankedParsed, manualParsed, {
    rankedTabName: hasRanked ? rankedSh.getName() : '',
    manualTabName: hasManual ? manualSh.getName() : ''
  });

  // Enrich ONLY missing Instructor_Name / Instructor_Email / Meeting_Schedule without altering Quarter/Course/TA/GPC_Notes
  let forecastMeta = null;
  let instDir = null;
  try {
    const rawForecastAll = readLiveForecastRows_();
    const filteredForecast = (typeof filterForecastRowsForCycle_ === 'function')
      ? filterForecastRowsForCycle_(rawForecastAll, dryCycleObj)
      : rawForecastAll;
    if (typeof extractForecastMetadata_ === 'function') {
      forecastMeta = extractForecastMetadata_(filteredForecast, readTabObjects_(CONFIG.TABS.COURSES));
    }
    if (typeof resolveInstructorDirectory_ === 'function') {
      instDir = resolveInstructorDirectory_(false);
    }
  } catch (e) {}

  parsed.assignmentRows.forEach(function (a) {
    if (forecastMeta && typeof lookupForecastMeta_ === 'function') {
      const meta = lookupForecastMeta_(forecastMeta, a.Quarter, a.Course_Code);
      if (meta) {
        if (!a.Instructor_Name && meta.instructorName) a.Instructor_Name = meta.instructorName;
        if (!a.Meeting_Schedule && meta.schedule) a.Meeting_Schedule = meta.schedule;
      }
    }
    if (a.Instructor_Name && !a.Instructor_Email && instDir && typeof matchInstructorEmail_ === 'function') {
      const m = matchInstructorEmail_(a.Instructor_Name, instDir.gradReviewInstructors, instDir.peopleDirectory, instDir.extraInstructors);
      if (m && m.email) a.Instructor_Email = m.email;
    }
  });

  // Replace Ranked_Applicants, Assignments, and stale Job_Descriptions rows for dryRunCycleId ONLY
  deleteRowsMatchingCycle_(CONFIG.TABS.RANKED_APPLICANTS, dryRunCycleId);
  deleteRowsMatchingCycle_(CONFIG.TABS.ASSIGNMENTS, dryRunCycleId);
  deleteRowsMatchingCycle_(CONFIG.TABS.JOB_DESCRIPTIONS, dryRunCycleId);

  if (parsed.rankedRows.length) {
    const rankTab = getTab_(CONFIG.TABS.RANKED_APPLICANTS);
    const rankHeaders = SHEET_SCHEMAS_.Ranked_Applicants;
    rankTab.getRange(rankTab.getLastRow() + 1, 1, parsed.rankedRows.length, rankHeaders.length).setValues(
      parsed.rankedRows.map(function (r) {
        return rankHeaders.map(function (h) { return r[h] !== undefined && r[h] !== null ? r[h] : ''; });
      })
    );
  }

  if (parsed.assignmentRows.length) {
    const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    asgTab.getRange(asgTab.getLastRow() + 1, 1, parsed.assignmentRows.length, asgHeaders.length).setValues(
      parsed.assignmentRows.map(function (a) {
        return asgHeaders.map(function (h) { return a[h] !== undefined && a[h] !== null ? a[h] : ''; });
      })
    );
  }

  SpreadsheetApp.flush();

  const primarySh = hasManual ? manualSh : rankedSh;
  const summary = {
    cycleId: dryRunCycleId,
    safeModeActive: isDryRunCycleId_(dryRunCycleId),
    tabName: primarySh.getName(),
    sheetGid: primarySh.getSheetId(),
    rankedTabName: parsed.rankedTabName,
    manualTabName: parsed.manualTabName,
    rankedSheetGid: hasRanked ? rankedSh.getSheetId() : '',
    totalRowsRead: parsed.totalRowsRead,
    rankedCount: parsed.rankedCount,
    assignmentsImported: parsed.assignmentsImported,
    byQuarter: parsed.byQuarter,
    notesPreserved: parsed.notesPreserved,
    skippedRows: parsed.skippedRows,
    duplicateAssignmentsSkipped: parsed.duplicateAssignmentsSkipped
  };

  logAudit_('IMPORT_LEGACY_MANUAL_EDIT', 'Cycle', dryRunCycleId, summary.tabName, summary.assignmentsImported + ' assignments', {
    sheetGid: summary.sheetGid,
    rankedTabName: summary.rankedTabName,
    manualTabName: summary.manualTabName,
    rankedCount: summary.rankedCount,
    byQuarter: summary.byQuarter,
    notesPreserved: summary.notesPreserved,
    skippedRows: summary.skippedRows,
    actor: actor
  });

  return summary;
}

/**
 * Admin endpoint: import legacy `Form Responses 1` rows from
 * `1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw` into an isolated dry-run cycle
 * (`2026-27-DRYRUN`), lock `SAFE_MODE_EMAIL_ONLY = 'TRUE'`, merge `Student_TA_History`,
 * and import `Ranked_Applicants_Manual_Edit` (falling back to `runRankingAndPopulateAssignments()`
 * only when the manual-edit tab is absent).
 */
function importLegacyDryRunCycle(legacySheetId, options) {
  const actor = assertAdmin_();
  const opts = options || {};
  const dryRunCycleId = String(opts.cycleId || '2026-27-DRYRUN').trim();
  if (!isDryRunCycleId_(dryRunCycleId)) {
    throw new Error('Test import requires a test academic year (got "' + dryRunCycleId + '").');
  }

  const settings = getSettings_();
  const previousActiveCycle = String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID).trim();
  const sheetId = String(legacySheetId || settings.LEGACY_RESPONSES_SPREADSHEET_ID || CONFIG.LEGACY_RESPONSES_SPREADSHEET_ID).trim();
  const sheetName = String(opts.sheetName || 'Form Responses 1');

  // 1. Lock Safe Mode FIRST before writing any dry-run records
  upsertSetting_('SAFE_MODE_EMAIL_ONLY', 'TRUE', 'Global dry-run email & Drive-share safety lock');

  // 2. Upsert isolated DRY_RUN cycle row in Cycles
  const cyclesTab = getTab_(CONFIG.TABS.CYCLES);
  const cycleHeaders = SHEET_SCHEMAS_.Cycles;
  const existingCycles = readTabObjects_(CONFIG.TABS.CYCLES);
  const existingDry = existingCycles.find(function (c) { return String(c.Cycle_ID || '').trim() === dryRunCycleId; });
  const dryCycleObj = {
    Cycle_ID: dryRunCycleId,
    Status: 'DRY_RUN',
    Quarter_AU: String(opts.quarterAU || 'AUT26'),
    Quarter_WI: String(opts.quarterWI || 'WIN27'),
    Quarter_SP: String(opts.quarterSP || 'SPR27'),
    Contract_Start_AU: '2026-09-16',
    Contract_Start_WI: '2026-12-16',
    Contract_Start_SP: '2027-03-16',
    Published_Version: 'DRY-RUN'
  };
  if (existingDry) {
    Object.keys(dryCycleObj).forEach(function (col) {
      const idx = cycleHeaders.indexOf(col);
      if (idx !== -1) cyclesTab.getRange(existingDry._rowNumber, idx + 1).setValue(dryCycleObj[col]);
    });
  } else {
    appendTabObject_(CONFIG.TABS.CYCLES, dryCycleObj);
  }
  if (typeof invalidateCyclesCache_ === 'function') invalidateCyclesCache_();
  upsertSetting_('ACTIVE_CYCLE_ID', dryRunCycleId, 'Current academic year cycle');

  // 3. Read legacy Form Responses 1 and deduplicate by normalized email (latest submission wins)
  const legacySs = SpreadsheetApp.openById(sheetId);
  const legacySh = legacySs.getSheetByName(sheetName);
  if (!legacySh || legacySh.getLastRow() < 2) {
    throw new Error('The legacy form responses sheet ("' + sheetName + '") is empty or could not be found.');
  }
  const rawValues = legacySh.getDataRange().getValues();
  const headers = rawValues.shift().map(function (h) { return String(h || '').trim(); });
  const emailIdx = headers.findIndex(function (h) { return /email/i.test(h); });
  const tsIdx = headers.findIndex(function (h) { return /timestamp/i.test(h); });
  if (emailIdx === -1) throw new Error('Could not find an Email column in legacy sheet.');

  const latestByEmail = {};
  rawValues.forEach(function (r, idx) {
    const em = String(r[emailIdx] || '').trim().toLowerCase();
    if (!em) return;
    const ts = tsIdx !== -1 && r[tsIdx] ? new Date(r[tsIdx]).getTime() : idx;
    const obj = {};
    headers.forEach(function (h, c) { obj[h] = r[c]; });
    if (!latestByEmail[em] || ts >= latestByEmail[em].ts) {
      latestByEmail[em] = { ts: ts, row: obj };
    }
  });

  // 4. Clear any prior rows for dryRunCycleId only (never touching live cycles or Student_TA_History)
  [
    CONFIG.TABS.APPLICATIONS,
    CONFIG.TABS.APPLICATION_ELIGIBILITY,
    CONFIG.TABS.RANKED_APPLICANTS,
    CONFIG.TABS.ASSIGNMENTS,
    CONFIG.TABS.OFFERS_HISTORY,
    CONFIG.TABS.JOB_DESCRIPTIONS
  ].forEach(function (tabName) {
    deleteRowsMatchingCycle_(tabName, dryRunCycleId);
  });

  const mapRows = readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP);
  const catalogRows = readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG);
  const historyRows = readTabObjects_(CONFIG.TABS.STUDENT_TA_HISTORY);

  const appRowsToAppend = [];
  const eligRowsToAppend = [];
  const unmappedAll = {};
  let taHistoryMergedStudents = 0;

  Object.keys(latestByEmail).sort().forEach(function (em) {
    const mapped = mapLegacyFormRowToApplication_(latestByEmail[em].row, headers, {
      cycleId: dryRunCycleId,
      mapRows: mapRows,
      catalogRows: catalogRows,
      historyRows: historyRows
    });
    appRowsToAppend.push(mapped.application);
    mapped.eligibilityRows.forEach(function (er) { eligRowsToAppend.push(er); });
    if (mapped.mergedFromHistoryCount > 0) taHistoryMergedStudents++;
    mapped.unmappedCodes.forEach(function (c) { unmappedAll[c] = true; });
  });

  if (appRowsToAppend.length) {
    const appTab = getTab_(CONFIG.TABS.APPLICATIONS);
    const appHeaders = SHEET_SCHEMAS_.Applications;
    appTab.getRange(appTab.getLastRow() + 1, 1, appRowsToAppend.length, appHeaders.length).setValues(
      appRowsToAppend.map(function (a) {
        return appHeaders.map(function (h) { return a[h] !== undefined && a[h] !== null ? a[h] : ''; });
      })
    );
  }

  if (eligRowsToAppend.length) {
    const eligTab = getTab_(CONFIG.TABS.APPLICATION_ELIGIBILITY);
    const eligHeaders = SHEET_SCHEMAS_.Application_Eligibility;
    eligTab.getRange(eligTab.getLastRow() + 1, 1, eligRowsToAppend.length, eligHeaders.length).setValues(
      eligRowsToAppend.map(function (e) {
        return eligHeaders.map(function (h) { return e[h] !== undefined && e[h] !== null ? e[h] : ''; });
      })
    );
  }

  // 5. Import GPC manual-edited AU26/WI27/SP27 Ranked_Applicants + Assignments if present;
  //    fall back to fresh ASE ranking only when the manual-edit tab is not found.
  const hasManualEdit = opts.useManualEdit !== false &&
    Boolean(findLegacyManualEditSheet_(legacySs) || findLegacyRankedSheet_(legacySs));
  let manualRes = null;
  let rankOut = null;
  if (hasManualEdit) {
    manualRes = importLegacyManualEditAssignments(sheetId, {
      cycleId: dryRunCycleId,
      legacySpreadsheet: legacySs
    });
  } else {
    rankOut = runRankingAndPopulateAssignments();
  }
  const unmappedCodes = Object.keys(unmappedAll).sort();
  const rankedCount = manualRes ? manualRes.rankedCount : ((rankOut && rankOut.rankedResults) ? rankOut.rankedResults.length : 0);
  const slotsCount = manualRes ? manualRes.assignmentsImported : ((rankOut && rankOut.proposedAssignments) ? rankOut.proposedAssignments.length : 0);

  logAudit_('IMPORT_LEGACY_DRY_RUN', 'Cycle', dryRunCycleId, previousActiveCycle, 'DRY_RUN_READY', {
    legacySheetId: sheetId,
    applicantsImported: appRowsToAppend.length,
    eligibilityRowsWritten: eligRowsToAppend.length,
    taHistoryMergedStudents: taHistoryMergedStudents,
    unmappedCodes: unmappedCodes,
    manualEditImported: Boolean(manualRes),
    rankedRows: rankedCount,
    proposedSlots: slotsCount,
    byQuarter: manualRes ? manualRes.byQuarter : {},
    notesPreserved: manualRes ? manualRes.notesPreserved : 0,
    actor: actor
  });

  return {
    cycleId: dryRunCycleId,
    safeModeActive: true,
    previousActiveCycle: previousActiveCycle,
    applicantsImported: appRowsToAppend.length,
    eligibilityRowsWritten: eligRowsToAppend.length,
    taHistoryMergedStudents: taHistoryMergedStudents,
    unmappedCodes: unmappedCodes,
    manualEditImported: Boolean(manualRes),
    byQuarter: manualRes ? manualRes.byQuarter : {},
    notesPreserved: manualRes ? manualRes.notesPreserved : 0,
    rankedRows: rankedCount,
    proposedSlots: slotsCount,
    warningsCount: (rankOut && rankOut.warnings) ? rankOut.warnings.length : 0
  };
}

/**
 * Admin endpoint: delete all rows for a DRY_RUN cycle across operational tabs,
 * restore the live ACTIVE_CYCLE_ID, and disable SAFE_MODE_EMAIL_ONLY.
 * Refuses to delete any non-dry-run cycle.
 */
function cleanupDryRunCycle(cycleId) {
  const settingsPre = getSettings_();
  const actor = (typeof assertGpc_ === 'function')
    ? assertGpc_(settingsPre)
    : (function () {
        const a = assertAdmin_();
        const gpcEm = String((settingsPre && settingsPre.GPC_EMAIL) || CONFIG.GPC_EMAIL || '').trim().toLowerCase();
        if (!gpcEm || String(a || '').trim().toLowerCase() !== gpcEm) {
          throw new Error('Access denied: only the Graduate Program Coordinator (' + (gpcEm || 'GPC_EMAIL') + ') may remove a test cycle or change Safe Mode.');
        }
        return a;
      })();
  const targetCycleId = String(cycleId || '2026-27-DRYRUN').trim();
  const cycles = readTabObjects_(CONFIG.TABS.CYCLES);
  const targetRow = cycles.find(function (c) { return String(c.Cycle_ID || '').trim() === targetCycleId; });
  const isDryStatus = targetRow && String(targetRow.Status || '').toUpperCase().trim() === 'DRY_RUN';

  if (!isDryRunCycleId_(targetCycleId) && !isDryStatus) {
    throw new Error('Cannot remove "' + targetCycleId + '" because it is not a test academic year.');
  }

  const tabsToClean = [
    CONFIG.TABS.APPLICATIONS,
    CONFIG.TABS.APPLICATION_ELIGIBILITY,
    CONFIG.TABS.RANKED_APPLICANTS,
    CONFIG.TABS.ASSIGNMENTS,
    CONFIG.TABS.OFFERS_HISTORY,
    CONFIG.TABS.JOB_DESCRIPTIONS,
    CONFIG.TABS.INCOMING_STUDENTS,
    CONFIG.TABS.CYCLES
  ];
  const removedByTab = {};
  let totalRemoved = 0;
  tabsToClean.forEach(function (tabName) {
    const n = deleteRowsMatchingCycle_(tabName, targetCycleId);
    removedByTab[tabName] = n;
    totalRemoved += n;
  });

  // Restore ACTIVE_CYCLE_ID to live cycle and turn off SAFE_MODE_EMAIL_ONLY
  const remainingCycles = readTabObjects_(CONFIG.TABS.CYCLES);
  const liveCycle = remainingCycles.find(function (c) {
    return String(c.Status || '').toUpperCase().trim() !== 'DRY_RUN' && !isDryRunCycleId_(c.Cycle_ID);
  });
  const restoredCycleId = liveCycle ? String(liveCycle.Cycle_ID) : CONFIG.ACTIVE_CYCLE_ID;
  if (String(getSettings_().ACTIVE_CYCLE_ID || '').trim() === targetCycleId) {
    upsertSetting_('ACTIVE_CYCLE_ID', restoredCycleId, 'Current academic year cycle');
  }
  upsertSetting_('SAFE_MODE_EMAIL_ONLY', 'FALSE', 'Global dry-run email & Drive-share safety lock');

  logAudit_('CLEANUP_DRY_RUN_CYCLE', 'Cycle', targetCycleId, 'DRY_RUN', restoredCycleId, {
    totalRemoved: totalRemoved,
    removedByTab: removedByTab,
    actor: actor
  });

  return {
    cycleId: targetCycleId,
    removedByTab: removedByTab,
    totalRemoved: totalRemoved,
    restoredCycleId: restoredCycleId,
    safeModeActive: false
  };
}

/**
 * Pure helper (Wave N3): derive the live YYYY-YY Cycle_ID from a valid
 * YYYY-YY-DRYRUN identifier (for example, '2026-27-DRYRUN' -> '2026-27').
 * Returns '' if the input is not a valid YYYY-YY-DRYRUN string.
 */
function deriveLiveCycleIdFromDryRun_(dryRunCycleId) {
  const s = String(dryRunCycleId || '').trim();
  const m = s.match(/^(\d{4}-\d{2})-DRYRUN$/i);
  return m ? m[1] : '';
}

/**
 * Pure validator (Wave N3): verify arguments before promoting a dry-run cycle
 * to a live production cycle.
 */
function validatePromoteDryRunArgs_(dryRunCycleId, liveCycleId, existingLiveAssignmentsCount, opts) {
  const o = opts || {};
  const fromId = String(dryRunCycleId || '').trim();
  const toId = String(liveCycleId || '').trim();
  const existingCount = Number(existingLiveAssignmentsCount || 0);

  if (!fromId || !isDryRunCycleId_(fromId)) {
    return {
      ok: false,
      error: '"' + fromId + '" is not a test academic year (its id must end in -DRYRUN).'
    };
  }
  if (!toId || isDryRunCycleId_(toId) || !/^\d{4}-\d{2}$/.test(toId)) {
    return {
      ok: false,
      error: 'The live academic year "' + toId + '" must look like 2026-27 and cannot end in -DRYRUN.'
    };
  }
  if (existingCount > 0 && !o.overwriteExisting) {
    return {
      ok: false,
      error: 'The live academic year "' + toId + '" already has ' + existingCount + ' assignment(s), so the test academic year was not promoted over them.'
    };
  }
  return { ok: true, error: '' };
}

function quartersMatchForPromote_(rowQuarter, targetQuarter, cycleId) {
  const rq = String(rowQuarter || '').trim();
  const tq = String(targetQuarter || '').trim();
  if (!rq || !tq) return false;
  if (rq.toUpperCase() === tq.toUpperCase()) return true;
  if (typeof normalizeTermForEval_ === 'function') {
    const nr = normalizeTermForEval_(rq);
    const nt = normalizeTermForEval_(tq);
    if (nr && nt && nr.toLowerCase() === nt.toLowerCase()) return true;
  }
  const nr2 = normalizeLegacyQuarterToCycle_(rq, { Cycle_ID: cycleId });
  const nt2 = normalizeLegacyQuarterToCycle_(tq, { Cycle_ID: cycleId });
  if (nr2 && nt2 && nr2.toUpperCase() === nt2.toUpperCase()) return true;
  if (!/\d/.test(tq)) {
    const mT = tq.match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)/i);
    const mR = rq.match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)/i);
    if (mT && mR) {
      const toPrefix = function (p) {
        const u = p.toUpperCase();
        return /^(AU|FA)/.test(u) ? 'AUT' : /^(WI|WT)/.test(u) ? 'WIN' : /^SP/.test(u) ? 'SPR' : 'SUM';
      };
      return toPrefix(mT[1]) === toPrefix(mR[1]);
    }
  }
  return false;
}

/**
 * Admin endpoint (Wave N3): guarded full live transition from a -DRYRUN cycle
 * to a live YYYY-YY production cycle across all 8 operational cycle tabs.
 */
function promoteDryRunCycleToLive(dryRunCycleId, liveCycleId, options) {
  const opts = options || {};
  const settings = getSettings_();
  const actor = (typeof assertGpc_ === 'function')
    ? assertGpc_(settings)
    : (function () {
        const a = assertAdmin_();
        const gpcEm = String((settings && settings.GPC_EMAIL) || CONFIG.GPC_EMAIL || '').trim().toLowerCase();
        if (!gpcEm || String(a || '').trim().toLowerCase() !== gpcEm) {
          throw new Error('Access denied: only the Graduate Program Coordinator (' + (gpcEm || 'GPC_EMAIL') + ') may promote a test cycle to live.');
        }
        return a;
      })();
  const fromCycleId = String(dryRunCycleId || settings.ACTIVE_CYCLE_ID || '').trim();
  const targetLiveId = String(liveCycleId || deriveLiveCycleIdFromDryRun_(fromCycleId) || '').trim();

  const existingAssignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const existingLiveAssignmentsCount = existingAssignments.filter(function (a) {
    return String(a.Cycle_ID || '').trim() === targetLiveId;
  }).length;

  const check = validatePromoteDryRunArgs_(fromCycleId, targetLiveId, existingLiveAssignmentsCount, opts);
  if (!check.ok) {
    throw new Error(check.error);
  }

  // Step 1 (Safety): pause weekly timesheet reminders and remove trigger unless explicitly kept
  const keepReminders = opts.keepRemindersEnabled === true;
  if (!keepReminders) {
    upsertSetting_('TIMESHEET_REMINDER_ENABLED', 'FALSE', 'TRUE or FALSE: send weekly warm timesheet reminder emails to active TAs');
    try {
      if (typeof deleteWeeklyTimesheetTriggers_ === 'function') {
        deleteWeeklyTimesheetTriggers_();
      } else if (typeof removeWeeklyTimesheetReminderTrigger === 'function') {
        removeWeeklyTimesheetReminderTrigger();
      } else if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getProjectTriggers === 'function') {
        ScriptApp.getProjectTriggers().forEach(function (t) {
          if (t.getHandlerFunction && t.getHandlerFunction() === 'sendWeeklyTimesheetReminders') {
            ScriptApp.deleteTrigger(t);
          }
        });
      }
    } catch (trigErr) {}
  }

  // Step 2 (Sandbox Cleanup): clear dry-run TA evaluation sandbox rows & assignment eval columns
  try {
    if (typeof cleanupSafeModeEvaluations === 'function') {
      cleanupSafeModeEvaluations();
    }
  } catch (sandboxErr) {}

  // Step 3 (Multi-tab Cycle Promotion): rewrite Cycle_ID across all 8 cycle-scoped tabs
  const tabsToPromote = [
    CONFIG.TABS.CYCLES,
    CONFIG.TABS.APPLICATIONS,
    CONFIG.TABS.APPLICATION_ELIGIBILITY,
    CONFIG.TABS.RANKED_APPLICANTS,
    CONFIG.TABS.ASSIGNMENTS,
    CONFIG.TABS.OFFERS_HISTORY,
    CONFIG.TABS.JOB_DESCRIPTIONS,
    CONFIG.TABS.INCOMING_STUDENTS
  ];
  const tablesUpdated = {};
  let rowsPromoted = 0;

  tabsToPromote.forEach(function (tabName) {
    if (opts.overwriteExisting === true) {
      deleteRowsMatchingCycle_(tabName, targetLiveId);
    }
    const sh = getTab_(tabName);
    const headers = SHEET_SCHEMAS_[tabName];
    if (!headers || sh.getLastRow() < 2) return;
    const cycleColIdx = headers.indexOf('Cycle_ID');
    if (cycleColIdx === -1) return;

    let rows = readTabObjects_(tabName);
    if (!opts.overwriteExisting && tabName === CONFIG.TABS.CYCLES) {
      const hasFrom = rows.some(function (r) { return String(r.Cycle_ID || '').trim() === fromCycleId; });
      const hasLive = rows.some(function (r) { return String(r.Cycle_ID || '').trim() === targetLiveId; });
      if (hasFrom && hasLive) {
        deleteRowsMatchingCycle_(CONFIG.TABS.CYCLES, targetLiveId);
        rows = readTabObjects_(CONFIG.TABS.CYCLES);
      }
    }

    const statusColIdx = tabName === CONFIG.TABS.CYCLES ? headers.indexOf('Status') : -1;
    let promotedInTab = 0;
    rows.forEach(function (r) {
      if (String(r.Cycle_ID || '').trim() !== fromCycleId) return;
      sh.getRange(r._rowNumber, cycleColIdx + 1).setValue(targetLiveId);
      if (statusColIdx !== -1) {
        sh.getRange(r._rowNumber, statusColIdx + 1).setValue('ACTIVE');
      }
      promotedInTab++;
    });

    if (promotedInTab > 0) {
      tablesUpdated[tabName] = promotedInTab;
      rowsPromoted += promotedInTab;
    }
  });

  // Step 4 (Optional Quarter Activation): mark eligible quarter rows ACTIVE when both emails are valid
  const quarterActivated = String(opts.markQuarterActive || '').trim();
  let quarterActivatedCount = 0;
  let quarterMissingEmailCount = 0;

  if (quarterActivated) {
    const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    const statusIdx = asgHeaders.indexOf('Assignment_Status');
    const updatedAtIdx = asgHeaders.indexOf('Updated_At');
    const updatedByIdx = asgHeaders.indexOf('Updated_By');
    const promotableStatuses = ['PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT'];
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const nowIso = new Date().toISOString();
    const promotedAsgs = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);

    promotedAsgs.forEach(function (a) {
      if (String(a.Cycle_ID || '').trim() !== targetLiveId) return;
      if (!quartersMatchForPromote_(a.Quarter, quarterActivated, targetLiveId)) return;
      const st = String(a.Assignment_Status || '').toUpperCase().trim();
      if (promotableStatuses.indexOf(st) === -1) return;

      const taEmail = String(a.TA_Email || '').trim();
      const instrEmail = String(a.Instructor_Email || '').trim();
      if (!emailRe.test(taEmail) || !emailRe.test(instrEmail)) {
        quarterMissingEmailCount++;
        return;
      }

      if (statusIdx !== -1) {
        asgTab.getRange(a._rowNumber, statusIdx + 1).setValue('ACTIVE');
      }
      if (updatedAtIdx !== -1) {
        asgTab.getRange(a._rowNumber, updatedAtIdx + 1).setValue(nowIso);
      }
      if (updatedByIdx !== -1) {
        asgTab.getRange(a._rowNumber, updatedByIdx + 1).setValue(actor);
      }
      quarterActivatedCount++;
    });
  }

  // Step 5: Switch live Settings, invalidate cache, flush, audit, and return summary
  upsertSetting_('ACTIVE_CYCLE_ID', targetLiveId, 'Current academic year cycle');
  upsertSetting_('SAFE_MODE_EMAIL_ONLY', 'FALSE', 'Global dry-run email & Drive-share safety lock');
  if (typeof invalidateSettingsCache_ === 'function') {
    invalidateSettingsCache_();
  }
  if (typeof invalidateCyclesCache_ === 'function') {
    invalidateCyclesCache_();
  }
  try { SpreadsheetApp.flush(); } catch (e) {}

  logAudit_('PROMOTE_DRY_RUN_TO_LIVE', 'Cycle', targetLiveId, fromCycleId, 'ACTIVE', {
    fromCycleId: fromCycleId,
    liveCycleId: targetLiveId,
    tablesUpdated: tablesUpdated,
    rowsPromoted: rowsPromoted,
    quarterActivated: quarterActivated,
    quarterActivatedCount: quarterActivatedCount,
    quarterMissingEmailCount: quarterMissingEmailCount,
    safeModeActive: false,
    weeklyRemindersEnabled: keepReminders,
    overwriteExisting: Boolean(opts.overwriteExisting),
    actor: actor
  });

  return {
    ok: true,
    fromCycleId: fromCycleId,
    liveCycleId: targetLiveId,
    tablesUpdated: tablesUpdated,
    rowsPromoted: rowsPromoted,
    quarterActivated: quarterActivated,
    quarterActivatedCount: quarterActivatedCount,
    quarterMissingEmailCount: quarterMissingEmailCount,
    safeModeActive: false,
    weeklyRemindersEnabled: keepReminders
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    isDryRunCycleId_,
    extractLegacyCriteriaCodes_,
    mapLegacyCriteriaToIds_,
    mergePriorTaHistoryForStudent_,
    mapLegacyFormRowToApplication_,
    normalizeLegacyQuarterToCycle_,
    parseLegacyManualEditRows_,
    mergeLegacyRankedAndManualEdit_,
    deriveLiveCycleIdFromDryRun_,
    validatePromoteDryRunArgs_,
    promoteDryRunCycleToLive
  };
}
