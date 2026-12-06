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

function extractOeaAcmScores_(fullText) {
  const results = [];
  const textStr = String(fullText || '');
  let rawChunks = textStr.split(/Term:/i);
  let hasSplit = rawChunks.length > 1;
  if (!hasSplit) {
    const qChunks = textStr.split(/(?:^|[\r\n])\s*Quarter\s*:/i);
    if (qChunks.length > 1) {
      rawChunks = qChunks;
      hasSplit = true;
    }
  }
  const chunks = hasSplit ? rawChunks.slice(1) : [textStr];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const hasSummative = chunk.indexOf('Overall Summative Rating') !== -1;
    const medianMatch = chunk.match(/(\d\.\d)[\s\n]+(\d\.\d)[\s\n]*\(0=lowest;\s*5=highest\)/i);
    const inlineMatch = !medianMatch
      ? chunk.match(/Adjusted\s+Combined\s+Median\s*[:=\-]?\s*(\d\.\d)/i)
      : null;
    if (!medianMatch && !inlineMatch) continue;
    if (medianMatch && !hasSummative && hasSplit) continue;

    const acmVal = medianMatch ? parseFloat(medianMatch[2]) : parseFloat(inlineMatch[1]);
    if (isNaN(acmVal)) continue;

    // Extract raw term immediately following "Term:" / "Quarter:" (or inline term near top)
    let term = '';
    if (hasSplit) {
      const termLineMatch = chunk.match(/^\s*([^\r\n|;]+?)(?=\s+(?:Course|Instructor|Enrollment|Section|Overall|Department|Form)\b|\r|\n|$)/i);
      term = termLineMatch ? termLineMatch[1].trim() : '';
    }
    if (!term) {
      const topArea = chunk.slice(0, 450);
      const anyTermMatch = topArea.match(/\b((?:AUTUMN|AUT|FALL|WINTER|WTR|WIN|SPRING|SPR|SUMMER|SUM)\.?\s*'?\s*(?:20\d{2}|\d{2}))\b/i) ||
        chunk.match(/\b((?:AUTUMN|AUT|FALL|WINTER|WTR|WIN|SPRING|SPR|SUMMER|SUM)\.?\s*'?\s*(?:20\d{2}|\d{2}))\b/i);
      term = anyTermMatch ? anyTermMatch[1].trim() : '';
    }
    const quarterCode = normalizeOeaQuarterCode_(term) || normalizeOeaQuarterCode_(chunk.slice(0, 450)) || normalizeOeaQuarterCode_(chunk);

    // Extract course code (UW Anthropology prefixes first, then generic course pattern)
    let courseCode = '';
    let courseTitle = '';
    const courseLineMatch = chunk.match(/(?:^|[\r\n])\s*Course(?:\s*(?:Code|Number|#))?\s*[:\-]\s*([^\r\n]+)/i);
    const courseSearchArea = courseLineMatch ? courseLineMatch[1] : chunk.slice(0, 500);
    const anthroMatch = courseSearchArea.match(/\b(ANTH|ARCHY|BIO\s*A)\s+(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)?)\b/i) ||
      chunk.match(/\b(ANTH|ARCHY|BIO\s*A)\s+(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)?)\b/i);
    const genericMatch = !anthroMatch && courseLineMatch
      ? courseLineMatch[1].match(/\b([A-Z]{2,6}(?:\s+[A-Z])?)\s+(\d{3}[A-Z]?)\b/)
      : null;
    const codeMatch = anthroMatch || genericMatch;
    if (codeMatch) {
      let pref = codeMatch[1].replace(/\s+/g, ' ').trim().toUpperCase();
      if (pref === 'BIOA') pref = 'BIO A';
      courseCode = pref + ' ' + codeMatch[2].replace(/\s+/g, '').toUpperCase();
    }

    if (courseLineMatch && codeMatch && courseLineMatch[1].indexOf(codeMatch[0]) !== -1) {
      const afterCode = courseLineMatch[1].slice(courseLineMatch[1].indexOf(codeMatch[0]) + codeMatch[0].length);
      const cleanedTitle = afterCode
        .replace(/^\s*(?:[A-Z]{1,2}\b)?\s*[:\-\u2013\u2014|]*\s*/, '')
        .replace(/\s+(?:Section|Instructor|Enrollment|Term)\b[\s\S]*$/i, '')
        .trim();
      if (cleanedTitle && cleanedTitle.length >= 3) {
        courseTitle = cleanedTitle;
      }
    }
    if (!courseTitle) {
      const titleLineMatch = chunk.match(/(?:^|[\r\n])\s*(?:Course\s+Title|Title)\s*[:\-]\s*([^\r\n]+)/i);
      if (titleLineMatch) {
        courseTitle = titleLineMatch[1].trim();
      }
    }

    results.push({
      term: term,
      quarterCode: quarterCode,
      courseCode: courseCode,
      courseTitle: courseTitle,
      adjustedMedian: acmVal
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
    const fileIds = idsStr.split(/[\s,]+/).filter(Boolean);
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
    extractOeaAcmScores_,
    parseOeaEvaluationsDetailedForRow_,
    parseOeaEvaluationsForApplicationRow_,
    summarizeOeaScores_,
    parseOeaEvaluationsBatch
  };
}
