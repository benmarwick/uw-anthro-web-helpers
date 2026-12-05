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

function extractOeaAcmScores_(fullText) {
  const results = [];
  const chunks = String(fullText || '').split(/Term:/i);
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (chunk.indexOf('Overall Summative Rating') === -1) continue;
    const medianMatch = chunk.match(/(\d\.\d)[\s\n]+(\d\.\d)[\s\n]*\(0=lowest;\s*5=highest\)/i);
    if (!medianMatch) continue;

    // Extract raw term immediately following "Term:"
    const termLineMatch = chunk.match(/^\s*([^\r\n|;]+?)(?=\s+(?:Course|Instructor|Enrollment|Section|Overall|Department|Form)\b|\r|\n|$)/i);
    const term = termLineMatch ? termLineMatch[1].trim() : '';
    const quarterCode = normalizeOeaQuarterCode_(term) || normalizeOeaQuarterCode_(chunk.slice(0, 260));

    // Extract course code (UW Anthropology prefixes first, then generic course pattern)
    let courseCode = '';
    let courseTitle = '';
    const courseLineMatch = chunk.match(/(?:^|[\r\n])\s*Course(?:\s*(?:Code|Number|#))?\s*[:\-]\s*([^\r\n]+)/i);
    const courseSearchArea = courseLineMatch ? courseLineMatch[1] : chunk.slice(0, 400);
    const anthroMatch = courseSearchArea.match(/\b(ANTH|ARCHY|BIO\s*A)\s+(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)?)\b/i);
    const genericMatch = !anthroMatch && courseLineMatch
      ? courseLineMatch[1].match(/\b([A-Z]{2,6}(?:\s+[A-Z])?)\s+(\d{3}[A-Z]?)\b/)
      : null;
    const codeMatch = anthroMatch || genericMatch;
    if (codeMatch) {
      let pref = codeMatch[1].replace(/\s+/g, ' ').trim().toUpperCase();
      if (pref === 'BIOA') pref = 'BIO A';
      courseCode = pref + ' ' + codeMatch[2].replace(/\s+/g, '').toUpperCase();
    }

    if (courseLineMatch && codeMatch) {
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
      adjustedMedian: parseFloat(medianMatch[2])
    });
  }
  return results;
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
    extractOeaAcmScores_,
    summarizeOeaScores_,
    parseOeaEvaluationsBatch
  };
}
