/**
 * Phase 3: OEA / Faculty Evaluation PDF ACM Score Extractor
 *
 * Ported cleanly from google-apps-ta-allocation-workflow.gs for Section D.2
 * tie-breaking. Extracts Adjusted Combined Median (ACM) scores from uploaded
 * UW Office of Educational Assessment (OEA) PDF evaluations.
 */

function extractOeaAcmScores_(fullText) {
  const results = [];
  const chunks = String(fullText || '').split(/Term:/i);
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (chunk.indexOf('Overall Summative Rating') === -1) continue;
    const medianMatch = chunk.match(/(\d\.\d)[\s\n]+(\d\.\d)[\s\n]*\(0=lowest;\s*5=highest\)/i);
    if (medianMatch) {
      results.push({ adjustedMedian: parseFloat(medianMatch[2]) });
    }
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
  const headers = SHEET_SCHEMAS_.Applications;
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
    appTab.getRange(r._rowNumber, headers.indexOf('OEA_Mean_ACM') + 1).setValue(summary.meanAcm !== null ? summary.meanAcm : '');
    updated++;
  });

  logAudit_('PARSE_OEA_EVALS', 'Cycle', targetCycle, '', updated + ' applications parsed', {});
  return { updated: updated };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { extractOeaAcmScores_, summarizeOeaScores_ };
}
