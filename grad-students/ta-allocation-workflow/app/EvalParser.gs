/**
 * Phase 3: OEA / Faculty Evaluation PDF ACM Score Extractor
 *
 * Ported cleanly from google-apps-ta-allocation-workflow.gs for Section D.2
 * tie-breaking. Extracts Adjusted Combined Median (ACM) scores from uploaded
 * UW Office of Educational Assessment (OEA) PDF evaluations.
 */

function normalizeOeaQuarterCode_(rawTerm) {
  const s = String(rawTerm || '').trim();
  if (!s) return '';
  const m = s.match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})\b/i);
  if (!m) return '';
  const q = m[1].toUpperCase();
  const yy = m[2].length === 4 ? m[2].slice(-2) : m[2];
  const prefix = /^(AU|FA)/.test(q) ? 'AUT' : /^(WI|WT)/.test(q) ? 'WIN' : /^SP/.test(q) ? 'SPR' : 'SUM';
  return prefix + yy;
}

function extractOeaDriveFileIds_(rawCell) {
  const s = String(rawCell || '').trim();
  if (!s) return [];
  const seen = {};
  const ids = [];
  function pushId(id) {
    const clean = String(id || '').trim();
    if (clean && !seen[clean]) {
      seen[clean] = true;
      ids.push(clean);
    }
  }
  if (typeof extractDriveIdsFromUrlCell_ === 'function') {
    extractDriveIdsFromUrlCell_(s).forEach(pushId);
  }
  s.split(/[\s,;]+/).forEach(function (part) {
    const p = part.trim();
    if (!p) return;
    const urlMatch = p.match(/[?&]id=([-\w]{15,})/) || p.match(/^id=([-\w]{15,})/) || p.match(/\/d\/([-\w]{15,})/);
    if (urlMatch) {
      pushId(urlMatch[1]);
    } else if (!/^https?:\/\//i.test(p) && /^[-\w]+$/.test(p)) {
      pushId(p);
    }
  });
  return ids;
}

function isValidOeaSummativeScore_(val) {
  return typeof val === 'number' && !isNaN(val) && val >= 0 && val <= 5.0;
}

function extractOeaSummativeBlock_(chunk) {
  const s = String(chunk || '');
  const osrMatch = s.match(/Overall\s+Summative\s+Rating/i);
  if (!osrMatch) return '';
  const startIdx = osrMatch.index;
  const afterStart = s.slice(startIdx + osrMatch[0].length);
  const ceiMatch = afterStart.match(/Challenge\s+and\s+Engagement\s+Index|\bCEI\s*[:=]/i);
  const headingMatch = afterStart.match(/(?:^|[\r\n])\s*(?:SUMMATIVE\s+ITEMS|STANDARD\s+FORMATIVE\s+ITEMS)\b/);
  let stopIdx = -1;
  if (ceiMatch) stopIdx = ceiMatch.index;
  if (headingMatch && (stopIdx === -1 || headingMatch.index < stopIdx)) {
    stopIdx = headingMatch.index;
  }
  if (stopIdx === -1) return s.slice(startIdx);
  return s.slice(startIdx, startIdx + osrMatch[0].length + stopIdx);
}

function extractOeaCourseAndSection_(chunk) {
  const text = String(chunk || '');
  const osrIdx = text.search(/Overall\s+Summative\s+Rating/i);
  const headerArea = osrIdx > 0 ? text.slice(0, Math.min(osrIdx, 900)) : text.slice(0, 900);
  const lines = headerArea.split(/\r?\n/).map(function (ln) { return ln.trim(); }).filter(Boolean);

  let courseCode = '';
  let section = '';
  let courseTitle = '';

  const metadataLabelRe = /^(?:Course\s+type|Taught\s+by|Evaluation\s+Delivery|Evaluation\s+Form|Survey\s*(?:no|number|#)|Responses?|Term|Quarter|Instructor|Department|Overall\s+Summative|Enrollment|Section|Challenge\s+and\s+Engagement|CEI|STANDARD\s+FORMATIVE|SUMMATIVE\s+ITEMS)\b/i;

  function normalizeAnthroPrefix_(rawPref) {
    const p = String(rawPref || '').replace(/\s+/g, ' ').trim().toUpperCase();
    return p === 'BIOA' ? 'BIO A' : p;
  }

  // 1. Check labeled "Course:" / "Course Code:" line (never matches "Course type:" or "Course Title:")
  const courseLineMatch = text.match(/(?:^|[\r\n])\s*Course(?:\s*(?:Code|Number|#))?\s*[:\-]\s*([^\r\n]+)/i);
  if (courseLineMatch) {
    const val = courseLineMatch[1].trim();
    const anthroM = val.match(/\b(ANTH|ARCHY|BIO\s*A)\s+(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)?)\b/i);
    const genericM = !anthroM ? val.match(/\b([A-Z]{2,6}(?:\s+[A-Z])?)\s+(\d{3}[A-Z]?)\b/) : null;
    const codeM = anthroM || genericM;
    if (codeM) {
      courseCode = normalizeAnthroPrefix_(codeM[1]) + ' ' + codeM[2].replace(/\s+/g, '').toUpperCase();
      let afterCode = val.slice(val.indexOf(codeM[0]) + codeM[0].length);
      // Extract section token when uppercase 2-letter (e.g. AD, AA) or 1-letter followed by separator/comma/EOL
      const secM = afterCode.match(/^\s+([A-Z]{2})(?=\s|$|,|[:\-\u2013\u2014|])/) ||
        afterCode.match(/^\s+([A-Z])(?=\s*(?:$|,|[:\-\u2013\u2014|]))/);
      if (secM) {
        section = secM[1];
        afterCode = afterCode.slice(secM[0].length);
      }
      const cleanedTitle = afterCode
        .replace(/^\s*,?\s*Joint\s+with\s+[^\r\n]+$/i, '')
        .replace(/^\s*[:\-\u2013\u2014|]*\s*/, '')
        .replace(/\s+(?:Section|Instructor|Enrollment|Term)\b[\s\S]*$/i, '')
        .trim();
      if (cleanedTitle && cleanedTitle.length >= 3) {
        courseTitle = cleanedTitle;
      }
    }
  }

  // 2. Label-free bare course + section line (Form F / IASystem layout: "ARCHY 205 AD" or "ARCHY 212 AB, Joint with MELC 209 AB")
  if (!courseCode) {
    for (let li = 0; li < Math.min(lines.length, 16); li++) {
      const line = lines[li];
      if (metadataLabelRe.test(line)) continue;
      // Exact bare UW Anthro line: "ARCHY 205 AD", "ANTH 101 A", "BIO A 201 AA", "ARCHY 212 AB, Joint with MELC 209 AB"
      const bareAnthro = line.match(/^(ANTH|ARCHY|BIO\s*A)\s+(\d{3})(?:\s+([A-Z]{1,2}))?(?:\s*\/\s*(?:(?:ANTH|ARCHY|BIO\s*A)\s+)?\d{3}(?:\s+[A-Z]{1,2})?)?(?:\s*,\s*Joint\s+with\s+[^\r\n]+)?$/i);
      // Bare generic UW course line (uppercase prefix to avoid matching prose): "ESRM 150 A", "JSIS 200 AB, Joint with ..."
      const bareGeneric = !bareAnthro
        ? line.match(/^(?!TERM\b|FORM\b|PAGE\b|ITEM\b|SURVEY\b|COURSE\b)([A-Z]{2,6}(?:\s+[A-Z])?)\s+(\d{3})(?:\s+([A-Z]{1,2}))?(?:\s*,\s*Joint\s+with\s+[^\r\n]+)?$/)
        : null;
      const bareM = bareAnthro || bareGeneric;
      if (bareM) {
        courseCode = normalizeAnthroPrefix_(bareM[1]) + ' ' + bareM[2].toUpperCase();
        if (bareM[3]) section = bareM[3].toUpperCase();
        const nextLine = lines[li + 1] || '';
        if (nextLine && nextLine.length >= 3 && !metadataLabelRe.test(nextLine)) {
          courseTitle = nextLine;
        }
        break;
      }
      // Inline bare UW Anthro course + title on one line (e.g. "ARCHY 205 Principles of Archaeology" or "ARCHY 205 AD - Principles")
      const inlineAnthro = line.match(/^(ANTH|ARCHY|BIO\s*A)\s+(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)?)\b(.*)$/i);
      if (inlineAnthro) {
        courseCode = normalizeAnthroPrefix_(inlineAnthro[1]) + ' ' + inlineAnthro[2].replace(/\s+/g, '').toUpperCase();
        let rest = inlineAnthro[3] || '';
        const secM = rest.match(/^\s+([A-Z]{2})(?=\s|$|,|[:\-\u2013\u2014|])/) ||
          rest.match(/^\s+([A-Z])(?=\s*(?:$|,|[:\-\u2013\u2014|]))/);
        if (secM) {
          section = secM[1];
          rest = rest.slice(secM[0].length);
        }
        const cleaned = rest
          .replace(/^\s*,?\s*Joint\s+with\s+[^\r\n]+$/i, '')
          .replace(/^\s*[:\-\u2013\u2014|]*\s*/, '')
          .trim();
        if (cleaned && cleaned.length >= 3 && !metadataLabelRe.test(cleaned)) {
          courseTitle = cleaned;
        } else {
          const nextLine = lines[li + 1] || '';
          if (nextLine && nextLine.length >= 3 && !metadataLabelRe.test(nextLine)) {
            courseTitle = nextLine;
          }
        }
        break;
      }
    }
  }

  // 3. Fallback anywhere in chunk for UW Anthro course code
  if (!courseCode) {
    const anyAnthro = text.match(/\b(ANTH|ARCHY|BIO\s*A)\s+(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)?)\b/i);
    if (anyAnthro) {
      courseCode = normalizeAnthroPrefix_(anyAnthro[1]) + ' ' + anyAnthro[2].replace(/\s+/g, '').toUpperCase();
    }
  }

  // 4. Explicit Section: / Course Title: / Title: fallbacks
  if (!section) {
    const secLine = headerArea.match(/(?:^|[\r\n])\s*Section\s*[:\-]\s*([A-Z]{1,2})\b/);
    if (secLine) section = secLine[1];
  }
  if (!courseTitle) {
    const titleLineMatch = text.match(/(?:^|[\r\n])\s*(?:Course\s+Title|Title)\s*[:\-]\s*([^\r\n]+)/i);
    if (titleLineMatch) {
      courseTitle = titleLineMatch[1].trim();
    }
  }

  return { courseCode: courseCode, section: section, courseTitle: courseTitle };
}

function extractOeaAcmScores_(fullText) {
  const results = [];
  const textStr = String(fullText || '');

  // Part 1: Section-aware splitting (COURSE SUMMARY REPORT first, else Term:, else Quarter:)
  let rawChunks = textStr.split(/COURSE\s+SUMMARY\s+REPORT/i);
  let splitMode = 'none';
  if (rawChunks.length > 1) {
    splitMode = 'report';
  } else {
    rawChunks = textStr.split(/Term:/i);
    if (rawChunks.length > 1) {
      splitMode = 'term';
    } else {
      const qChunks = textStr.split(/(?:^|[\r\n])\s*Quarter\s*:/i);
      if (qChunks.length > 1) {
        rawChunks = qChunks;
        splitMode = 'quarter';
      }
    }
  }
  const hasSplit = splitMode !== 'none';
  const chunks = hasSplit ? rawChunks.slice(1) : [textStr];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const hasSummative = /Overall\s+Summative\s+Rating/i.test(chunk);
    const hasInlineAcmLabel = /Adjusted\s+Combined\s+Median/i.test(chunk);

    // Skip formative-only continuation pages (e.g. Page 2 repeating Term: + STANDARD FORMATIVE ITEMS)
    if (/STANDARD\s+FORMATIVE\s+ITEMS/i.test(chunk) && !hasSummative && !hasInlineAcmLabel) {
      continue;
    }

    // Part 2: 3-tier summative score extraction (strictly excluding CEI 1-7 scores)
    const summativeBlock = hasSummative ? extractOeaSummativeBlock_(chunk) : '';
    let scoreType = '';
    let rawMedian = null;
    let adjustedMedian = null;

    // Priority 1: Two-value ACM reports (Forms A/B/C) or explicit Adjusted Combined Median
    const p1Scope = hasSummative ? summativeBlock : chunk;
    const twoValMatch = p1Scope.match(/(\d\.\d)[\s\n]+(\d\.\d)[\s\n]*\(0=lowest;\s*5=highest\)/i);
    if (twoValMatch && (hasSummative || !hasSplit)) {
      const v1 = parseFloat(twoValMatch[1]);
      const v2 = parseFloat(twoValMatch[2]);
      if (isValidOeaSummativeScore_(v1) && isValidOeaSummativeScore_(v2)) {
        scoreType = 'ACM';
        rawMedian = v1;
        adjustedMedian = v2;
      }
    }
    if (adjustedMedian === null && hasInlineAcmLabel) {
      const inlineMatch = chunk.match(/Adjusted\s+Combined\s+Median\s*[:=\-]?\s*(\d\.\d)/i);
      if (inlineMatch) {
        const v2 = parseFloat(inlineMatch[1]);
        if (isValidOeaSummativeScore_(v2)) {
          const rawM = chunk.match(/(?:^|[\r\n])\s*(?:Combined|Raw)\s+Median\s*[:=\-]?\s*(\d\.\d)/i);
          const v1 = rawM ? parseFloat(rawM[1]) : v2;
          scoreType = 'ACM';
          rawMedian = isValidOeaSummativeScore_(v1) ? v1 : v2;
          adjustedMedian = v2;
        }
      }
    }

    // Priority 2: Single-value Median reports (Form F / small N) strictly inside Overall Summative Rating block
    if (adjustedMedian === null && hasSummative && summativeBlock) {
      const p2Match =
        summativeBlock.match(/\bMedian[\s:\n]+(\d\.\d)(?=[\s\S]{0,80}\(0=lowest;\s*5=highest\))/i) ||
        summativeBlock.match(/(\d\.\d)[\s\n]*\(0=lowest;\s*5=highest\)/i) ||
        summativeBlock.match(/\bMedian[\s:\n]+(\d\.\d)\b/i);
      if (p2Match) {
        const v1 = parseFloat(p2Match[1]);
        if (isValidOeaSummativeScore_(v1)) {
          scoreType = 'MEDIAN';
          rawMedian = v1;
          adjustedMedian = v1;
        }
      }
    }

    // Priority 3: Scrambled OCR fallback (up to 350 chars after Overall Summative Rating, before CEI / SUMMATIVE ITEMS)
    if (adjustedMedian === null && hasSummative && summativeBlock) {
      const fallbackWin = summativeBlock.slice(0, 350);
      const anchorMatch = fallbackWin.match(/\bMedian\b|\(0=lowest;\s*5=highest\)/i);
      if (anchorMatch) {
        const anchorIdx = anchorMatch.index;
        const decRe = /(?:^|[^\d.])([0-4]\.\d|5\.0)(?!\d|%)/g;
        let m;
        let bestVal = null;
        let bestDist = Infinity;
        while ((m = decRe.exec(fallbackWin)) !== null) {
          const cand = parseFloat(m[1]);
          if (!isValidOeaSummativeScore_(cand)) continue;
          const dist = Math.abs(m.index - anchorIdx);
          if (dist < bestDist) {
            bestDist = dist;
            bestVal = cand;
          }
        }
        if (bestVal !== null) {
          scoreType = 'MEDIAN';
          rawMedian = bestVal;
          adjustedMedian = bestVal;
        }
      }
    }

    if (adjustedMedian === null || !isValidOeaSummativeScore_(adjustedMedian)) continue;

    // Part 3: Term, quarterCode, label-free course + section + metadata extraction
    let term = '';
    if (splitMode === 'term' || splitMode === 'quarter') {
      const termLineMatch = chunk.match(/^\s*([^\r\n|;]+?)(?=\s+(?:Course|Instructor|Enrollment|Section|Overall|Department|Form|Survey|Evaluation)\b|\r|\n|$)/i);
      term = termLineMatch ? termLineMatch[1].trim() : '';
    } else {
      const labeledTerm = chunk.match(/(?:^|[\r\n])\s*(?:Term|Quarter)\s*:\s*([^\r\n|;]+?)(?=\s+(?:Course|Instructor|Enrollment|Section|Overall|Department|Form|Survey|Evaluation)\b|\r|\n|$)/i);
      term = labeledTerm ? labeledTerm[1].trim() : '';
    }
    if (!term) {
      const topArea = chunk.slice(0, 450);
      const anyTermMatch = topArea.match(/\b((?:AUTUMN|AUT|FALL|WINTER|WTR|WIN|SPRING|SPR|SUMMER|SUM)\.?\s*'?\s*(?:20\d{2}|\d{2}))\b/i) ||
        chunk.match(/\b((?:AUTUMN|AUT|FALL|WINTER|WTR|WIN|SPRING|SPR|SUMMER|SUM)\.?\s*'?\s*(?:20\d{2}|\d{2}))\b/i);
      term = anyTermMatch ? anyTermMatch[1].trim() : '';
    }
    const quarterCode = normalizeOeaQuarterCode_(term) || normalizeOeaQuarterCode_(chunk.slice(0, 450)) || normalizeOeaQuarterCode_(chunk);

    const courseMeta = extractOeaCourseAndSection_(chunk);
    const osrPos = chunk.search(/Overall\s+Summative\s+Rating/i);
    const metaHeader = osrPos > 0 ? chunk.slice(0, Math.min(osrPos, 900)) : chunk.slice(0, 900);
    const surveyMatch = chunk.match(/Survey\s*(?:no|number|#)\.?\s*[:\-]?\s*(\d+)/i);
    const surveyNo = surveyMatch ? surveyMatch[1].trim() : '';
    const formMatch =
      chunk.match(/Evaluation\s+Form[ \t]*[:\-][ \t]*([A-Z0-9]{1,3})\b/i) ||
      chunk.match(/(?:^|[\r\n])[ \t]*Form[ \t]*[:\-][ \t]*([A-Z0-9]{1,3})\b/i) ||
      metaHeader.match(/(?:^|[\r\n])[ \t]*([A-L])[ \t]*[\r\n]+[^\r\n]*\d+\s*\/\s*\d+[\s\S]{0,120}Evaluation\s+Form\s*:/i);
    const evalForm = formMatch ? formMatch[1].trim().toUpperCase() : '';
    const respMatch =
      chunk.match(/Responses?[ \t]*[:\-][ \t]*(\d+\s*\/\s*\d+(?:\s*\([^)]+\))?)/i) ||
      metaHeader.match(/(?:^|[\r\n])[ \t]*(\d+\s*\/\s*\d+\s*\(\s*\d+%[^)]*\))/i);
    const responses = respMatch ? respMatch[1].replace(/\s+/g, ' ').trim() : '';

    results.push({
      term: term,
      quarterCode: quarterCode,
      courseCode: courseMeta.courseCode,
      section: courseMeta.section,
      courseTitle: courseMeta.courseTitle,
      surveyNo: surveyNo,
      evalForm: evalForm,
      responses: responses,
      scoreType: scoreType,
      rawMedian: rawMedian,
      adjustedMedian: adjustedMedian
    });
  }
  return results;
}

/**
 * Wave AC1: Detailed OEA evaluation PDF parser for an Applications row.
 * Extracts Drive file IDs (both raw IDs and Drive URLs), tracks filesChecked,
 * filesSucceeded, ocrErrors, and noMatchFiles instead of silently swallowing
 * OCR failures, writes OEA_Evals_JSON (creating header if missing) and updates
 * blank OEA_Mean_ACM.
 */
function parseOeaEvaluationsDetailedForRow_(appRow, appTab, liveHeaders) {
  const emptyResult = {
    scores: [],
    filesChecked: 0,
    filesSucceeded: 0,
    ocrErrors: [],
    noMatchFiles: []
  };
  if (!appRow) return emptyResult;
  const fileIds = extractOeaDriveFileIds_(appRow.OEA_File_IDs);
  if (!fileIds.length) return emptyResult;

  const allScores = [];
  const ocrErrors = [];
  const noMatchFiles = [];
  let filesSucceeded = 0;

  fileIds.forEach(function (fid) {
    if (typeof ocrDriveFileText_ !== 'function') {
      ocrErrors.push({ fileId: fid, error: 'Drive OCR service is not available.' });
      return;
    }
    try {
      const text = ocrDriveFileText_(fid);
      filesSucceeded++;
      const parsed = extractOeaAcmScores_(text);
      if (parsed.length) {
        allScores.push.apply(allScores, parsed);
      } else {
        noMatchFiles.push(fid);
      }
    } catch (e) {
      ocrErrors.push({
        fileId: fid,
        error: (e && e.message) ? String(e.message) : String(e || 'Unknown Drive OCR error')
      });
    }
  });

  if (appTab && appRow._rowNumber) {
    let headers = Array.isArray(liveHeaders) && liveHeaders.length
      ? liveHeaders.slice()
      : ((appTab.getLastColumn && appTab.getLastColumn() >= 1)
          ? appTab.getRange(1, 1, 1, appTab.getLastColumn()).getValues()[0].map(function (h) { return String(h || '').trim(); })
          : (typeof SHEET_SCHEMAS_ !== 'undefined' && SHEET_SCHEMAS_.Applications ? SHEET_SCHEMAS_.Applications.slice() : []));
    let evalsJsonColIdx = headers.indexOf('OEA_Evals_JSON');
    if (evalsJsonColIdx === -1 && appTab.getRange) {
      evalsJsonColIdx = headers.length;
      headers.push('OEA_Evals_JSON');
      appTab.getRange(1, evalsJsonColIdx + 1).setValue('OEA_Evals_JSON');
      if (Array.isArray(liveHeaders)) liveHeaders.push('OEA_Evals_JSON');
    }
    const meanColIdx = headers.indexOf('OEA_Mean_ACM');
    const summary = summarizeOeaScores_(allScores);
    if (evalsJsonColIdx !== -1 && appTab.getRange && (allScores.length > 0 || filesSucceeded > 0)) {
      appTab.getRange(appRow._rowNumber, evalsJsonColIdx + 1).setValue(allScores.length ? JSON.stringify(allScores) : '');
    }
    const hasExistingMean = appRow.OEA_Mean_ACM !== '' && appRow.OEA_Mean_ACM !== null && appRow.OEA_Mean_ACM !== undefined;
    if (meanColIdx !== -1 && !hasExistingMean && summary.meanAcm !== null && appTab.getRange) {
      appTab.getRange(appRow._rowNumber, meanColIdx + 1).setValue(summary.meanAcm);
    }
  }

  return {
    scores: allScores,
    filesChecked: fileIds.length,
    filesSucceeded: filesSucceeded,
    ocrErrors: ocrErrors,
    noMatchFiles: noMatchFiles
  };
}

/**
 * Wave AA8: Backward-compatible wrapper delegating to parseOeaEvaluationsDetailedForRow_().
 */
function parseOeaEvaluationsForApplicationRow_(appRow, appTab, liveHeaders) {
  return parseOeaEvaluationsDetailedForRow_(appRow, appTab, liveHeaders).scores;
}

function summarizeOeaScores_(evals) {
  let sum = 0;
  let count = 0;
  (evals || []).forEach(function (e) {
    if (e && e.adjustedMedian !== null && !isNaN(e.adjustedMedian)) {
      sum += e.adjustedMedian;
      count++;
    }
  });
  if (!count) return { meanAcm: null, count: 0, label: 'No ACM scores found' };
  const mean = parseFloat((sum / count).toFixed(2));
  return { meanAcm: mean, count: count, label: 'Mean ACM ' + mean + ' from ' + count + ' evaluations' };
}

function parseOeaEvaluationsBatch(cycleId) {
  assertAdmin_();
  const targetCycle = cycleId || getSettings_().ACTIVE_CYCLE_ID;
  const appTab = getTab_(CONFIG.TABS.APPLICATIONS);
  const liveHeaders = (appTab.getLastColumn && appTab.getLastColumn() >= 1)
    ? appTab.getRange(1, 1, 1, appTab.getLastColumn()).getValues()[0].map(function (h) { return String(h || '').trim(); })
    : SHEET_SCHEMAS_.Applications;
  const meanColIdx = liveHeaders.indexOf('OEA_Mean_ACM');
  const evalsJsonColIdx = liveHeaders.indexOf('OEA_Evals_JSON');
  const rows = readTabObjects_(CONFIG.TABS.APPLICATIONS).filter(function (r) {
    return String(r.Cycle_ID) === String(targetCycle);
  });

  let updated = 0;
  rows.forEach(function (r) {
    const idsStr = String(r.OEA_File_IDs || '').trim();
    if (!idsStr) return;
    const fileIds = extractOeaDriveFileIds_(idsStr);
    const allScores = [];
    fileIds.forEach(function (fid) {
      try {
        const text = ocrDriveFileText_(fid);
        allScores.push.apply(allScores, extractOeaAcmScores_(text));
      } catch (e) {
        // Keep partial results if one file fails
      }
    });
    const summary = summarizeOeaScores_(allScores);
    if (meanColIdx !== -1) {
      appTab.getRange(r._rowNumber, meanColIdx + 1).setValue(summary.meanAcm !== null ? summary.meanAcm : '');
    }
    if (evalsJsonColIdx !== -1) {
      appTab.getRange(r._rowNumber, evalsJsonColIdx + 1).setValue(allScores.length ? JSON.stringify(allScores) : '');
    }
    updated++;
  });

  logAudit_('PARSE_OEA_EVALS', 'Cycle', targetCycle, '', updated + ' applications parsed', {});
  return { updated: updated };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeOeaQuarterCode_,
    extractOeaDriveFileIds_,
    isValidOeaSummativeScore_,
    extractOeaSummativeBlock_,
    extractOeaCourseAndSection_,
    extractOeaAcmScores_,
    parseOeaEvaluationsDetailedForRow_,
    parseOeaEvaluationsForApplicationRow_,
    summarizeOeaScores_,
    parseOeaEvaluationsBatch
  };
}
