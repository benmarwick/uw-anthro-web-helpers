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

/**
 * Admin endpoint: import legacy `Form Responses 1` rows from
 * `1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw` into an isolated dry-run cycle
 * (`2026-27-DRYRUN`), lock `SAFE_MODE_EMAIL_ONLY = 'TRUE'`, merge `Student_TA_History`,
 * and run `runRankingAndPopulateAssignments()`.
 */
function importLegacyDryRunCycle(legacySheetId, options) {
  const actor = assertAdmin_();
  const opts = options || {};
  const dryRunCycleId = String(opts.cycleId || '2026-27-DRYRUN').trim();
  if (!isDryRunCycleId_(dryRunCycleId)) {
    throw new Error('Dry-run import requires a Cycle_ID ending with "-DRYRUN" (got "' + dryRunCycleId + '").');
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
  upsertSetting_('ACTIVE_CYCLE_ID', dryRunCycleId, 'Current academic year cycle');

  // 3. Read legacy Form Responses 1 and deduplicate by normalized email (latest submission wins)
  const legacySs = SpreadsheetApp.openById(sheetId);
  const legacySh = legacySs.getSheetByName(sheetName);
  if (!legacySh || legacySh.getLastRow() < 2) {
    throw new Error('Legacy response tab "' + sheetName + '" is empty or not found in spreadsheet ' + sheetId);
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

  // 5. Run ASE ranking and populate Ranked_Applicants + Assignments for dryRunCycleId
  const rankOut = runRankingAndPopulateAssignments();
  const unmappedCodes = Object.keys(unmappedAll).sort();

  logAudit_('IMPORT_LEGACY_DRY_RUN', 'Cycle', dryRunCycleId, previousActiveCycle, 'DRY_RUN_READY', {
    legacySheetId: sheetId,
    applicantsImported: appRowsToAppend.length,
    eligibilityRowsWritten: eligRowsToAppend.length,
    taHistoryMergedStudents: taHistoryMergedStudents,
    unmappedCodes: unmappedCodes,
    rankedRows: (rankOut && rankOut.rankedResults) ? rankOut.rankedResults.length : 0,
    proposedSlots: (rankOut && rankOut.proposedAssignments) ? rankOut.proposedAssignments.length : 0,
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
    rankedRows: (rankOut && rankOut.rankedResults) ? rankOut.rankedResults.length : 0,
    proposedSlots: (rankOut && rankOut.proposedAssignments) ? rankOut.proposedAssignments.length : 0,
    warningsCount: (rankOut && rankOut.warnings) ? rankOut.warnings.length : 0
  };
}

/**
 * Admin endpoint: delete all rows for a DRY_RUN cycle across operational tabs,
 * restore the live ACTIVE_CYCLE_ID, and disable SAFE_MODE_EMAIL_ONLY.
 * Refuses to delete any non-dry-run cycle.
 */
function cleanupDryRunCycle(cycleId) {
  const actor = assertAdmin_();
  const targetCycleId = String(cycleId || '2026-27-DRYRUN').trim();
  const cycles = readTabObjects_(CONFIG.TABS.CYCLES);
  const targetRow = cycles.find(function (c) { return String(c.Cycle_ID || '').trim() === targetCycleId; });
  const isDryStatus = targetRow && String(targetRow.Status || '').toUpperCase().trim() === 'DRY_RUN';

  if (!isDryRunCycleId_(targetCycleId) && !isDryStatus) {
    throw new Error('Refusing cleanup: "' + targetCycleId + '" is not a DRY_RUN cycle.');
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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    isDryRunCycleId_,
    extractLegacyCriteriaCodes_,
    mapLegacyCriteriaToIds_,
    mergePriorTaHistoryForStudent_,
    mapLegacyFormRowToApplication_
  };
}
