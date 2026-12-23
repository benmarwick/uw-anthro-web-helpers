/**
 * Spreadsheet Menu & Schema Initializer
 *
 * Adds the "TA Allocation & ASE" menu to the Master Spreadsheet so the GPC can
 * initialize all 21 tabs, import the 2027-28 seed bundle, run safe-mode dry runs,
 * publish snapshots, and access the master timesheet template directly.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('TA Allocation & ASE')
    .addItem('Open Launch (?view=launch)', 'showLaunchDashboardDialog')
    .addItem('Initialize All Tabs & Settings', 'initializeAllSheets')
    .addItem('Bootstrap Workspace & Seed 2027-28 ASE Data', 'runBootstrapFromMenu')
    .addItem('Run Live Round-Trip Tests (Keep Rows so Email Links Work)', 'runRoundTripKeepFromMenu')
    .addItem('Run Live Round-Trip Tests (Auto-Cleanup)', 'runRoundTripFromMenu')
    .addItem('Clean Up Round-Trip Test Rows', 'cleanupAllRoundTripTestsFromMenu')
    .addSeparator()
    .addItem('Dry-Run: Import Legacy 2026-27 Form into 2026-27-DRYRUN (Safe Mode)', 'runLegacyDryRunImportFromMenu')
    .addItem('Import Legacy Manual Edit (AU26-SP27)', 'menuImportLegacyManualEdit_')
    .addItem('Dry-Run: Clean Up 2026-27-DRYRUN Cycle & Exit Safe Mode', 'cleanupLegacyDryRunFromMenu')
    .addSeparator()
    .addItem('1. Parse Uploaded Funding Offer Letters (OCR)', 'runFundingOcrFromMenu')
    .addItem('2. Extract OEA Evaluation ACM Scores (OCR)', 'runOeaOcrFromMenu')
    .addItem('3. Run ASE Ranking & Populate Assignments', 'runRankingAndPopulateAssignments')
    .addItem('Auto-Fill Instructors & Emails on Assignments', 'runAutoFillInstructorsFromMenu')
    .addItem('Sync Time Schedule JSON to Assignments', 'promptSyncTimeScheduleFromMenu')
    .addItem('Import Legacy Funding Offer Letters (Resumable OCR)', 'runLegacyFundingImportFromMenu')
    .addSeparator()
    .addItem('Install Business-Hours Cache Pre-Warmer (5 min)', 'installPrewarmTriggerFromMenu')
    .addItem('Remove Business-Hours Cache Pre-Warmer', 'removePrewarmTriggerFromMenu')
    .addSeparator()
    .addItem('Import & Match Prior TA History (from Drive JSON)', 'promptMatchTimeScheduleFromMenu')
    .addItem('Sync TA Evaluation Status & Timesheets Back', 'syncEvalsFromMenu')
    .addItem('Publish Official ASE Document Snapshot', 'publishCurrentCycleFromMenu')
    .addItem('Open Pinned Master Resources (Timesheet, Part I Doc)', 'showMasterLinksDialog')
    .addToUi();
}

function showLaunchDashboardDialog() {
  assertAdmin_();
  const url = getAppUrl_() + '?view=launch';
  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:system-ui,sans-serif;padding:14px;line-height:1.55">' +
    '<h3 style="margin-top:0;color:#4B2E83">MyAnthGrad</h3>' +
    '<p>Update GPC name/email, cycle dates, incoming cohort roster, and review live workflow progress.</p>' +
    '<p><a target="_blank" href="' + url + '" style="display:inline-block;padding:9px 16px;background:#4B2E83;color:#fff;text-decoration:none;border-radius:6px;font-weight:600">Open MyAnthGrad</a></p>' +
    '</div>'
  ).setWidth(420).setHeight(190);
  SpreadsheetApp.getUi().showModalDialog(html, 'MyAnthGrad');
}

function runAutoFillInstructorsFromMenu() {
  assertAdmin_();
  const res = autoFillInstructorsAndSchedules(null, {});
  const sc = res.sourceCounts || {};
  const srcLine = 'Directory sources: Grad Review Instructors (' + (sc.gradReviewInstructors || 0) +
    '), TA Evaluations (' + (sc.taEvaluations || 0) +
    '), Enrollments (' + (sc.gradReviewEnrollments || 0) +
    '), Students (' + (sc.gradReviewStudents || 0) +
    '), People Web (' + (sc.peopleDirectory || 0) + ')';
  SpreadsheetApp.getUi().alert(
    'Auto-Fill Instructors & Schedules Complete\n\n' +
    'Assignments updated: ' + res.updated + '\n' +
    'Instructor names filled: ' + res.instructorNamesFilled + '\n' +
    'Instructor emails resolved: ' + res.instructorEmailsFilled + '\n' +
    'Meeting schedules filled: ' + res.schedulesFilled + '\n' +
    srcLine + '\n' +
    (res.directoryError ? ('Directory warning: ' + res.directoryError + '\n') : '') +
    (res.unresolvedInstructors.length ? ('Unresolved instructor names: ' + res.unresolvedInstructors.join(', ')) : 'All instructor emails resolved.')
  );
}

function promptSyncTimeScheduleFromMenu() {
  assertAdmin_();
  const ui = SpreadsheetApp.getUi();
  const resp = ui.prompt(
    'Sync UW Time Schedule JSON to Assignments',
    'Paste JSON array [{quarter, courseCode, instructorName, schedule, sections}] (manual edits are preserved):',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  const raw = resp.getResponseText().trim();
  if (!raw) return;
  const res = syncTimeScheduleToAssignments(raw, null, {});
  ui.alert(
    'Time Schedule Sync Complete\n\n' +
    'Assignments updated: ' + res.updated + '\n' +
    'Matched courses: ' + res.matchedCourses + '\n' +
    (res.unmatchedCourses.length ? ('Unmatched courses: ' + res.unmatchedCourses.slice(0, 12).join(', ') + '\n') : '') +
    (res.unresolvedInstructors.length ? ('Unresolved instructors: ' + res.unresolvedInstructors.join(', ')) : '')
  );
}

function runLegacyDryRunImportFromMenu() {
  assertAdmin_();
  const ui = SpreadsheetApp.getUi();
  const confirmResp = ui.alert(
    'Start Safe-Mode Dry Run (2026-27-DRYRUN)',
    'This sets SAFE_MODE_EMAIL_ONLY = TRUE (all emails go only to GPC_EMAIL, CC stripped, Drive sharing skipped, TA Evaluation push blocked), imports legacy Form Responses 1, merges Student_TA_History, and runs ASE ranking.\n\nProceed?',
    ui.ButtonSet.OK_CANCEL
  );
  if (confirmResp !== ui.Button.OK) return;
  const res = importLegacyDryRunCycle(null, {});
  ui.alert(
    'Legacy Dry-Run Import Complete (' + res.cycleId + ')\n\n' +
    'Safe Mode Active: YES (emails redirected to GPC only)\n' +
    'Applicants imported: ' + res.applicantsImported + '\n' +
    'Eligibility rows mapped: ' + res.eligibilityRowsWritten + '\n' +
    'Students merged with Student_TA_History: ' + res.taHistoryMergedStudents + '\n' +
    'Ranked rows: ' + res.rankedRows + ' | Proposed slots: ' + res.proposedSlots + '\n' +
    (res.unmappedCodes.length ? ('Unmapped legacy course codes: ' + res.unmappedCodes.join(', ') + '\n') : '') +
    '\nOpen ?view=workbench to inspect live analytics, expanded ranked pools, and safe-mode emails.'
  );
}

function menuImportLegacyManualEdit_() {
  assertAdmin_();
  const ui = SpreadsheetApp.getUi();
  const confirmResp = ui.alert(
    'Import Legacy Manual Edit (AU26-SP27)',
    'This locks SAFE_MODE_EMAIL_ONLY = TRUE and imports the GPC manual-edited Ranked_Applicants and Assignments (including GPC Notes) from Ranked_Applicants_Manual_Edit (gid=1685914320) into 2026-27-DRYRUN.\n\nProceed?',
    ui.ButtonSet.OK_CANCEL
  );
  if (confirmResp !== ui.Button.OK) return;
  const res = importLegacyManualEditAssignments(null, {});
  const q = res.byQuarter || {};
  ui.alert(
    'Legacy Manual Edit Import Complete (' + res.cycleId + ')\n\n' +
    'Source tab: ' + res.tabName + ' (gid=' + res.sheetGid + ')\n' +
    'Total rows read: ' + res.totalRowsRead + '\n' +
    'Ranked rows imported: ' + res.rankedCount + '\n' +
    'Assignments imported: ' + res.assignmentsImported + ' (' +
      Object.keys(q).map(function (k) { return k + ': ' + q[k]; }).join(', ') + ')\n' +
    'GPC Notes preserved: ' + res.notesPreserved + '\n' +
    'Skipped rows: ' + res.skippedRows
  );
}

function cleanupLegacyDryRunFromMenu() {
  assertAdmin_();
  const ui = SpreadsheetApp.getUi();
  const confirmResp = ui.alert(
    'Clean Up 2026-27-DRYRUN Cycle',
    'Remove all rows for 2026-27-DRYRUN across operational tabs, restore the live cycle, and set SAFE_MODE_EMAIL_ONLY = FALSE?\n\nLive cycles and Student_TA_History are untouched.',
    ui.ButtonSet.OK_CANCEL
  );
  if (confirmResp !== ui.Button.OK) return;
  const res = cleanupDryRunCycle('2026-27-DRYRUN');
  ui.alert(
    'Dry-Run Cleanup Complete\n\n' +
    'Rows removed: ' + res.totalRemoved + '\n' +
    'Restored ACTIVE_CYCLE_ID: ' + res.restoredCycleId + '\n' +
    'SAFE_MODE_EMAIL_ONLY: FALSE'
  );
}

function runLegacyFundingImportFromMenu() {
  assertAdmin_();
  if (typeof importLegacyFundingLettersBatch !== 'function') {
    SpreadsheetApp.getUi().alert('importLegacyFundingLettersBatch is not loaded in this project.');
    return;
  }
  const res = importLegacyFundingLettersBatch(null);
  SpreadsheetApp.getUi().alert(
    'Legacy Funding Offer Letter Import:\n\n' +
    'Processed: ' + (res.processed || 0) + ' (' + (res.rowsCreated || 0) + ' ledger row(s) created)\n' +
    'Skipped (already imported): ' + (res.skippedAlreadyImported || 0) + '\n' +
    'Needs GPC review: ' + (res.needsReview || 0) + '\n' +
    ((res.remaining || 0) > 0
      ? ('\nTime budget reached (' + res.remaining + ' remaining). Run this menu item again to resume cleanly.')
      : '\nAll rows complete.')
  );
}

function promptMatchTimeScheduleFromMenu() {
  assertAdmin_();
  const ui = SpreadsheetApp.getUi();
  const resp = ui.prompt(
    'Match Prior TA History Inside UW Google Workspace',
    'Paste the Google Drive link (or File ID) for timeschd_10yr_anthro_merged.json:',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  const fileId = resp.getResponseText().trim();
  if (!fileId) return;
  const res = importAndMatchTimeScheduleFromDrive(fileId);
  ui.alert('Matched ' + res.matchedRecords + ' student-quarter-course TA records across ' + res.studentsLoaded + ' students.');
}

function runBootstrapFromMenu() {
  assertAdmin_();
  const res = bootstrapWorkspaceAndSeed2027_28();
  SpreadsheetApp.getUi().alert(
    'Bootstrap complete!\n\n' +
    'Seeded: ' + res.imported.courses + ' courses, ' + res.imported.criteria + ' standardized criteria.\n' +
    'Archive Folder: ' + res.archiveFolderUrl + '\n' +
    'Part I Google Doc: ' + res.part1DocUrl
  );
}

function runRoundTripKeepFromMenu() {
  assertAdmin_();
  const rep = runLiveRoundTripTests({ keepTestData: true });
  const lines = rep.steps.map(function (s) {
    return (s.ok ? 'PASS' : 'FAIL') + ' — ' + s.name + ': ' + (s.ok ? s.details : s.error);
  });
  SpreadsheetApp.getUi().alert(
    'Round-Trip Tests (rows KEPT so email links work): ' + rep.passed + ' passed / ' + rep.failed + ' failed (' + rep.emailsSent + ' emails sent to ' + rep.testEmail + ')\n\n' +
    lines.join('\n') +
    '\n\nClick every link in your emails to test them live, then run "Clean Up Round-Trip Test Rows" when done.'
  );
}

function cleanupAllRoundTripTestsFromMenu() {
  assertAdmin_();
  const res = cleanupAllSyntheticTestRows_();
  SpreadsheetApp.getUi().alert('Removed ' + res.removedRows + ' synthetic test row(s) across tabs.');
}

function runRoundTripFromMenu() {
  assertAdmin_();
  const rep = runLiveRoundTripTests({ keepTestData: false });
  const lines = rep.steps.map(function (s) {
    return (s.ok ? 'PASS' : 'FAIL') + ' — ' + s.name + ': ' + (s.ok ? s.details : s.error);
  });
  SpreadsheetApp.getUi().alert(
    'Round-Trip Tests: ' + rep.passed + ' passed / ' + rep.failed + ' failed (' + rep.emailsSent + ' emails sent to ' + rep.testEmail + ')\n\n' +
    lines.join('\n')
  );
}

function runFundingOcrFromMenu() {
  assertAdmin_();
  const res = parseFundingLettersBatch(null);
  SpreadsheetApp.getUi().alert('Funding letter OCR complete: ' + res.processed + ' parsed (' + res.matched + ' auto-matched, ' + res.flagged + ' flagged for GPC review).');
}

function runOeaOcrFromMenu() {
  assertAdmin_();
  const res = parseOeaEvaluationsBatch(null);
  SpreadsheetApp.getUi().alert('OEA evaluation OCR complete: ' + res.updated + ' applications processed.');
}

function syncEvalsFromMenu() {
  assertAdmin_();
  const res = syncTaEvaluationsBack();
  SpreadsheetApp.getUi().alert('Synced ' + res.synced + ' assignment rows from TA_Evaluations.');
}

/**
 * Pure helper (Wave J2): extract AU/WI/SP 4-digit academic years and canonical
 * quarter labels from a Cycles row or Cycle_ID string (e.g., '2026-27-DRYRUN').
 */
function parseCycleAcademicYears_(cycle) {
  const cyc = (cycle && typeof cycle === 'object') ? cycle : { Cycle_ID: String(cycle || '') };
  const cid = String(cyc.Cycle_ID || '').trim();
  const cm = cid.match(/(\d{4})-(\d{2,4})/);
  const defaultStart = cm ? parseInt(cm[1], 10) : 2027;
  const defaultEnd = cm ? (cm[2].length === 2 ? parseInt(String(defaultStart).slice(0, 2) + cm[2], 10) : parseInt(cm[2], 10)) : (defaultStart + 1);

  function extractYear(raw, fallback) {
    const m = String(raw || '').trim().match(/(20\d{2}|\d{2})$/);
    if (!m) return fallback;
    return m[1].length === 2 ? parseInt('20' + m[1], 10) : parseInt(m[1], 10);
  }

  const auYear = extractYear(cyc.Quarter_AU, defaultStart);
  const wiYear = extractYear(cyc.Quarter_WI, defaultEnd);
  const spYear = extractYear(cyc.Quarter_SP, defaultEnd);

  return {
    AU: auYear,
    WI: wiYear,
    SP: spYear,
    labels: {
      AU: String(cyc.Quarter_AU || ('AUT' + String(auYear).slice(-2))).trim(),
      WI: String(cyc.Quarter_WI || ('WIN' + String(wiYear).slice(-2))).trim(),
      SP: String(cyc.Quarter_SP || ('SPR' + String(spYear).slice(-2))).trim()
    }
  };
}

/**
 * Pure helper (Wave J2): filter live Curriculum Forecast (`TA needs`) rows to
 * ONLY the active cycle's academic year (e.g., AU 2026 / WI 2027 / SP 2027 for
 * `2026-27-DRYRUN`), preventing other years from leaking into Workbench or ranking.
 * Falls back to unfiltered rows only when NO row has a parseable Year.
 */
function filterForecastRowsForCycle_(rawForecast, cycle) {
  const rows = Array.isArray(rawForecast) ? rawForecast : [];
  if (!rows.length) return [];
  const targetYears = parseCycleAcademicYears_(cycle);

  function parseRowQuarterYear(r) {
    const qRaw = String((r && r.Quarter) || '').trim();
    const yRaw = String((r && r.Year) != null ? r.Year : '').trim();
    const qUp = qRaw.toUpperCase();
    let qShort = '';
    if (/^(AU|FA)/.test(qUp)) qShort = 'AU';
    else if (/^(WI|WT)/.test(qUp)) qShort = 'WI';
    else if (/^SP/.test(qUp)) qShort = 'SP';
    else if (/^SU/.test(qUp)) qShort = 'SU';

    let yr = null;
    const ym = yRaw.match(/^(20\d{2}|\d{2})$/);
    if (ym) {
      yr = ym[1].length === 2 ? parseInt('20' + ym[1], 10) : parseInt(ym[1], 10);
    } else {
      const qym = qRaw.match(/(20\d{2}|\d{2})\s*$/);
      if (qym) yr = qym[1].length === 2 ? parseInt('20' + qym[1], 10) : parseInt(qym[1], 10);
    }
    return { qShort: qShort, year: yr };
  }

  const parsed = rows.map(function (r) { return { row: r, info: parseRowQuarterYear(r) }; });
  const anyHasYear = parsed.some(function (x) { return x.info.year !== null; });
  if (!anyHasYear) return rows.slice();

  return parsed.filter(function (x) {
    if (!x.info.qShort || x.info.qShort === 'SU') return false;
    return x.info.year === targetYears[x.info.qShort];
  }).map(function (x) { return x.row; });
}

/**
 * Orchestrates the full Phase 3 ranking run from structured Sheet tabs and
 * writes Ranked_Applicants + non-destructively merges proposed slots into
 * Assignments (preserving existing GPC_Notes, sent emails, and overrides).
 */
/**
 * Wave AO3 (AN2): Pure helper classifying existing cycle assignment rows into
 * protected slots (sent, accepted, declined, active, completed, manual edits,
 * or rows with GPC_Notes) vs. replaceable un-sent PROPOSED slots without notes.
 */
function classifyExistingAssignmentSlots_(existingAsg, proposedAssignments) {
  const norm = typeof normCodeKey_ === 'function'
    ? normCodeKey_
    : function (c) { return String(c || '').replace(/\s+/g, '').toUpperCase(); };
  const protectedKeys = {};
  const unsentProposedKeys = {};
  const allExistingKeys = {};
  const replaceableRows = [];

  (existingAsg || []).forEach(function (x) {
    if (!x || typeof x !== 'object') return;
    const key = [x.Quarter, norm(x.Course_Code), String(x.Slot_Index)].join('|');
    allExistingKeys[key] = true;
    const st = String(x.Assignment_Status || 'PROPOSED').trim().toUpperCase();
    const hasNotes = Boolean(String(x.GPC_Notes || '').trim());
    const hasOffer = Boolean(String(x.Offer_Token || '').trim() || String(x.Offer_Sent_At || '').trim());
    const isManualSource = /MANUAL|LEGACY/i.test(String(x.Assignment_Source || ''));
    const isProtected = st !== 'PROPOSED' || hasNotes || hasOffer || isManualSource;
    if (isProtected) {
      protectedKeys[key] = true;
    } else {
      unsentProposedKeys[key] = true;
      replaceableRows.push({ key: key, rowIndex: x._rowNumber || x._rowIndex || x._row || null, assignmentId: x.Assignment_ID || '' });
    }
  });

  let newSlotsKeepAll = 0;
  let newSlotsIfReplace = 0;
  (proposedAssignments || []).forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    const key = [p.Quarter, norm(p.Course_Code), String(p.Slot_Index)].join('|');
    if (!allExistingKeys[key]) newSlotsKeepAll++;
    if (!protectedKeys[key]) newSlotsIfReplace++;
  });

  return {
    totalExisting: Object.keys(allExistingKeys).length,
    protectedCount: Object.keys(protectedKeys).length,
    replaceableProposedCount: Object.keys(unsentProposedKeys).length,
    newSlotsKeepAll: newSlotsKeepAll,
    newSlotsIfReplace: newSlotsIfReplace,
    allExistingKeys: allExistingKeys,
    protectedKeys: protectedKeys,
    replaceableRows: replaceableRows
  };
}

function rankingPreviewSlot_(p) {
  return {
    quarter: p.Quarter,
    course: p.Course_Code,
    slotIndex: p.Slot_Index,
    taName: p.TA_Name,
    taEmail: p.TA_Email,
    funded: p.Guaranteed_Funding_Quarter,
    strength: p.Credential_Strength
  };
}

/** Pure helper: the coordinator decisions a ranking run follows, for the preview. */
function listKeptRankingDecisions_(constraints) {
  return Object.keys(constraints.decisions).map(function (key) {
    const row = constraints.latestDecisionRows[key];
    return {
      student: String(row.Student_Name || row.Student_Email || '').trim(),
      course: String(row.Course_Code || '').trim(),
      quarter: String(row.Quarter || '').trim(),
      decision: constraints.decisions[key] === 'REMOVED' ? 'removed from the course' : 'kept on the waitlist'
    };
  });
}

/** Pure helper: earlier ranked rows of students who keep a slot but were not ranked for that course this time. */
function priorRankRowsForHeldStudents_(priorRows, newRows, held) {
  const keysOf = function (r) {
    const place = normalizeQuarterKey_(r.Quarter) + '|' + normCodeKey_(r.Course) + '|';
    return { email: place + normalizeRankedEmailKey_(r.Email), name: place + normalizeRankedStudentNameKey_(r.Applicant_Name) };
  };
  const ranked = {};
  newRows.forEach(function (r) { const k = keysOf(r); ranked[k.email] = true; ranked[k.name] = true; });
  return priorRows.filter(function (r) {
    const k = keysOf(r);
    if (ranked[k.email] || ranked[k.name]) return false;
    return held.some(function (h) {
      const place = h.quarterKey + '|' + h.courseKey + '|';
      return h.email ? place + h.email === k.email : place + h.nameKey === k.name;
    });
  });
}

/**
 * Wave AO3 (AN2): Cycle-scoped, script-locked ASE filtering and ranking engine
 * supporting dry-run preview (`dryRun: true`) and live write (`dryRun: false`)
 * from either Launch Hub Task A6 or the Master Spreadsheet menu.
 * Reads Policy 3.7 alerts from Graduate Review advising tabs when available.
 */
function runRankingForCycle_(requestedCycleId, options) {
  const actor = assertAdmin_();
  const opts = (options && typeof options === 'object') ? options : {};
  const dryRun = Boolean(opts.dryRun);
  const replaceUnsentProposed = Boolean(opts.replaceUnsentProposed);
  const showUiAlert = Boolean(opts.showUiAlert);

  const execute = function () {
    const reqCid = String(requestedCycleId || '').trim();
    let cycle = null;
    if (reqCid) {
      const allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
      cycle = allCycles.find(function (c) {
        return String(c.Cycle_ID || '').trim().toLowerCase() === reqCid.toLowerCase();
      }) || null;
      if (!cycle) throw new Error('Academic year not found: ' + reqCid);
    } else {
      cycle = getActiveCycleRow_();
    }

    const cycleYears = parseCycleAcademicYears_(cycle);
    const mapRows = readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP);
    const eligRows = readTabObjects_(CONFIG.TABS.APPLICATION_ELIGIBILITY).filter(function (e) {
      return String(e.Cycle_ID) === String(cycle.Cycle_ID);
    });
    const allCycleApps = readTabObjects_(CONFIG.TABS.APPLICATIONS).filter(function (a) {
      return String(a.Cycle_ID) === String(cycle.Cycle_ID);
    });
    const appRows = allCycleApps.filter(function (a) {
      return String(a.Status || '').trim().toUpperCase() === 'SUBMITTED';
    });
    const draftCount = allCycleApps.filter(function (a) {
      return String(a.Status || '').trim().toUpperCase() !== 'SUBMITTED';
    }).length;
    const fundingFlaggedCount = appRows.filter(function (a) {
      const st = String(a.Funding_Verification_Status || '').trim().toUpperCase();
      return st === 'MISMATCH' || st === 'NEEDS_REVIEW' || st === 'MISSING_LETTER';
    }).length;

    let seniorityMismatchCount = 0;
    try {
      const gradStudents = (typeof readGradReviewStudentsSafe_ === 'function')
        ? readGradReviewStudentsSafe_()
        : [];
      if (typeof buildSeniorityMismatchAudit_ === 'function' && gradStudents.length) {
        seniorityMismatchCount = buildSeniorityMismatchAudit_(appRows, gradStudents).count || 0;
      }
    } catch (e) {}

    const rawForecastAll = readLiveForecastRows_();
    const rawForecast = filterForecastRowsForCycle_(rawForecastAll, cycle);
    const forecastAllCourses = rawForecast.map(function (r) {
      const p = String(r.Prefix || '').trim();
      const n = String(r['Course #'] || '').trim();
      const q = String(r.Quarter || '').trim();
      const y = String(r.Year || '').trim();
      const qUp = q.toUpperCase();
      const qKey = /^(AU|FA)/.test(qUp) ? 'AU' : /^(WI|WT)/.test(qUp) ? 'WI' : /^SP/.test(qUp) ? 'SP' : qUp.slice(0, 2);
      return {
        quarterKey: qKey,
        quarterLabel: (cycleYears.labels && cycleYears.labels[qKey]) || (q + ' ' + y).trim(),
        prefixKey: p.replace(/\s+/g, '').toUpperCase(),
        displayCode: (p + ' ' + n).trim(),
        normalizedCode: normCodeKey_(p + n),
        tasNeeded: Number(r['# TAs'] || 0)
      };
    }).filter(function (c) { return c.normalizedCode && c.tasNeeded > 0; });
    // Courses the coordinator deleted from Course Fill for this academic year stay out of the ranking.
    const forecast = typeof filterExcludedCourseFill_ === 'function'
      ? filterExcludedCourseFill_(forecastAllCourses, cycle.Cycle_ID, getSettings_())
      : forecastAllCourses;
    const forecastSlotCount = forecast.reduce(function (sum, c) { return sum + Number(c.tasNeeded || 0); }, 0);

    const catalogRows = readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG);
    const unlistedKeys = typeof findUnlistedForecastCourseKeys_ === 'function'
      ? findUnlistedForecastCourseKeys_(forecast, mapRows, catalogRows)
      : Array.from(new Set(
          forecast.filter(function (c) {
            return !mapRows.some(function (m) { return expandCourseCodeKeys_(m.Course_Code).indexOf(c.normalizedCode) !== -1; });
          }).map(function (c) { return c.normalizedCode; })
        ));

    const eligByAppId = {};
    eligRows.forEach(function (e) {
      if (!eligByAppId[e.Application_ID]) eligByAppId[e.Application_ID] = [];
      eligByAppId[e.Application_ID].push(e.Criterion_ID);
    });

    // Wave AO3 (AN2): Read Policy 3.7 alerts from separated Graduate Review advising spreadsheet first
    let progressActionRows = [];
    try {
      if (CONFIG.TABS && CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS) {
        if (typeof readAdvisingTabObjects_ === 'function') {
          progressActionRows = readAdvisingTabObjects_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS, getSettings_());
        } else {
          progressActionRows = readTabObjects_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS);
        }
      }
    } catch (e) {
      try { progressActionRows = readTabObjects_(CONFIG.TABS.ACADEMIC_PROGRESS_ACTIONS); } catch (_) { progressActionRows = []; }
    }
    const policy37Alerts = typeof getActivePolicy37BlockingAlerts_ === 'function'
      ? getActivePolicy37BlockingAlerts_(progressActionRows)
      : {};

    let policy37BlockedCount = 0;
    const preparedApps = appRows.map(function (a) {
      let priorCourses = [];
      try {
        priorCourses = JSON.parse(a.Prior_TA_Courses_JSON || '[]').map(function (p) { return p.courseCode; }).filter(Boolean);
      } catch (e) {}
      const funded = effectiveFundedFlags_(a);
      const emailLower = String(a.Student_Email || '').trim().toLowerCase();
      const p37 = policy37Alerts[emailLower] || null;
      if (p37 && p37.blocksTaEligibility) policy37BlockedCount++;
      return {
        applicationId: a.Application_ID,
        name: (String(a.First_Name || '') + ' ' + String(a.Last_Name || '')).trim(),
        email: a.Student_Email,
        emailLower: emailLower,
        program: a.Program || '',
        isEligible: String(a.Academic_Alert || '').toUpperCase().indexOf('YES') === -1 && !(p37 && p37.blocksTaEligibility),
        guaranteedFunding: { AU: funded.AU, WI: funded.WI, SP: funded.SP },
        available: {
          AU: String(a.Avail_AU || 'YES').toUpperCase() !== 'NO',
          WI: String(a.Avail_WI || 'YES').toUpperCase() !== 'NO',
          SP: String(a.Avail_SP || 'YES').toUpperCase() !== 'NO'
        },
        taCount: Number(a.Prior_TA_Count || priorCourses.length || 0),
        seniorityScore: seniorityScoreFromText_(a.Seniority),
        seniorityText: a.Seniority || '',
        isReady: /YES|INTEND/i.test(String(a.Teaching_UW_Status || '')),
        acmScore: a.OEA_Mean_ACM !== '' && a.OEA_Mean_ACM !== null ? Number(a.OEA_Mean_ACM) : null,
        cvSubmitted: Boolean(String(a.CV_File_ID || '').trim()),
        transcriptSubmitted: Boolean(String(a.Transcript_File_ID || '').trim()),
        timestampMs: a.Submitted_At ? new Date(a.Submitted_At).getTime() : 0,
        eligibilityMap: buildStructuredEligibilityMap_(eligByAppId[a.Application_ID] || [], mapRows, priorCourses, unlistedKeys)
      };
    });

    const existingAsg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (x) {
      return String(x.Cycle_ID) === String(cycle.Cycle_ID);
    });
    const decisionRows = readTabObjects_(CONFIG.TABS.ASSIGNMENT_DECISION_LOG).filter(function (r) {
      return String(r.Cycle_ID || '').trim() === String(cycle.Cycle_ID);
    });
    const slotPlan = classifyExistingAssignmentSlots_(existingAsg, []);
    const replaceableIds = slotPlan.replaceableRows.map(function (r) { return r.rowIndex; });
    const protectedAsg = existingAsg.filter(function (x) { return replaceableIds.indexOf(x._rowNumber || null) === -1; });
    const rankKeeping = function (rowsToKeep) {
      return runAllocationAlgorithm_(preparedApps, forecast, buildRankingConstraints_(rowsToKeep, decisionRows));
    };
    const out = rankKeeping(replaceUnsentProposed ? protectedAsg : existingAsg);
    const outKeepAll = replaceUnsentProposed && dryRun ? rankKeeping(existingAsg) : out;
    const outIfReplace = !replaceUnsentProposed && dryRun && replaceableIds.length ? rankKeeping(protectedAsg) : out;
    const keptDecisions = listKeptRankingDecisions_(buildRankingConstraints_([], decisionRows));

    const readiness = {
      submittedCount: appRows.length,
      draftCount: draftCount,
      fundingFlaggedCount: fundingFlaggedCount,
      seniorityMismatchCount: seniorityMismatchCount,
      policy37BlockedCount: policy37BlockedCount,
      forecastCourseCount: forecast.length,
      forecastSlotCount: forecastSlotCount
    };

    if (dryRun) {
      return {
        dryRun: true,
        cycleId: cycle.Cycle_ID,
        readiness: readiness,
        summary: {
          rankedRowCount: out.rankedResults.length,
          proposedSlotCount: out.proposedAssignments.length,
          newSlotsToAdd: out.proposedAssignments.length,
          newSlotsKeepAll: outKeepAll.proposedAssignments.length,
          newSlotsIfReplace: outIfReplace.proposedAssignments.length,
          keptDecisionCount: keptDecisions.length,
          existingSlotCount: slotPlan.totalExisting,
          preservedSlotCount: replaceUnsentProposed ? slotPlan.protectedCount : slotPlan.totalExisting,
          protectedSlotCount: slotPlan.protectedCount,
          replaceableProposedCount: slotPlan.replaceableProposedCount,
          displacementCount: out.displacements.length,
          warningCount: out.warnings.length
        },
        displacements: outKeepAll.displacements.slice(0, 20),
        warnings: outKeepAll.warnings.slice(0, 20),
        displacementsIfReplace: outIfReplace.displacements.slice(0, 20),
        warningsIfReplace: outIfReplace.warnings.slice(0, 20),
        keptDecisions: keptDecisions.slice(0, 30),
        previewSlots: outKeepAll.proposedAssignments.slice(0, 200).map(rankingPreviewSlot_),
        previewSlotsIfReplace: outIfReplace.proposedAssignments.slice(0, 200).map(rankingPreviewSlot_)
      };
    }

    // Write Ranked_Applicants for this cycle only (preserving any other cycles' ranked rows)
    const rankTab = getTab_(CONFIG.TABS.RANKED_APPLICANTS);
    const rankHeaders = SHEET_SCHEMAS_.Ranked_Applicants;
    const allPriorRankRows = readTabObjects_(CONFIG.TABS.RANKED_APPLICANTS);
    const keptRankRows = allPriorRankRows.filter(function (r) {
      return String(r.Cycle_ID || '').trim() !== String(cycle.Cycle_ID);
    });
    const newRankRows = out.rankedResults.map(function (r) {
      r.Cycle_ID = cycle.Cycle_ID;
      return r;
    });
    // A student assigned by hand to a course they did not list has no newly ranked row: keep the earlier one.
    const heldRankRows = priorRankRowsForHeldStudents_(
      allPriorRankRows.filter(function (r) { return String(r.Cycle_ID || '').trim() === String(cycle.Cycle_ID); }),
      newRankRows,
      buildRankingConstraints_(replaceUnsentProposed ? protectedAsg : existingAsg, []).held
    );
    const allRankRows = keptRankRows.concat(newRankRows, heldRankRows);
    if (rankTab.getLastRow() > 1) rankTab.getRange(2, 1, rankTab.getLastRow() - 1, rankHeaders.length).clearContent();
    if (allRankRows.length) {
      rankTab.getRange(2, 1, allRankRows.length, rankHeaders.length).setValues(
        allRankRows.map(function (r) {
          return rankHeaders.map(function (h) { return r[h] !== undefined && r[h] !== null ? r[h] : ''; });
        })
      );
    }

    // Optionally remove un-sent PROPOSED slots without manual GPC_Notes before repopulating
    let removedUnsentCount = 0;
    if (replaceUnsentProposed && slotPlan.replaceableRows.length) {
      const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
      const rowNums = Array.from(new Set(
        slotPlan.replaceableRows
          .map(function (r) { return Number(r.rowIndex || 0); })
          .filter(function (n) { return n >= 2; })
      )).sort(function (a, b) { return b - a; });
      rowNums.forEach(function (rn) {
        asgTab.deleteRow(rn);
        removedUnsentCount++;
      });
    }

    const activeSkipKeys = replaceUnsentProposed ? slotPlan.protectedKeys : slotPlan.allExistingKeys;
    const now = new Date().toISOString();
    let forecastMeta = null;
    let instDir = null;
    try {
      if (typeof extractForecastMetadata_ === 'function') {
        forecastMeta = extractForecastMetadata_(rawForecast, readTabObjects_(CONFIG.TABS.COURSES));
      }
      if (typeof resolveInstructorDirectory_ === 'function') {
        instDir = resolveInstructorDirectory_(false);
      }
    } catch (e) {}

    let addedSlots = 0;
    out.proposedAssignments.forEach(function (p) {
      const slotKey = [p.Quarter, normCodeKey_(p.Course_Code), String(p.Slot_Index)].join('|');
      if (activeSkipKeys[slotKey]) return;
      const qShort = String(p.Quarter || '').slice(0, 2).toUpperCase();
      const cStart = qShort === 'AU' ? cycle.Contract_Start_AU : (qShort === 'WI' ? cycle.Contract_Start_WI : cycle.Contract_Start_SP);
      const meta = (forecastMeta && typeof lookupForecastMeta_ === 'function')
        ? lookupForecastMeta_(forecastMeta, p.Quarter, p.Course_Code)
        : null;
      const instName = (meta && meta.instructorName) || '';
      const sched = (meta && meta.schedule) || '';
      const instEmail = (instName && instDir && typeof matchInstructorEmail_ === 'function')
        ? matchInstructorEmail_(instName, instDir.gradReviewInstructors, instDir.peopleDirectory, instDir.extraInstructors).email
        : '';
      appendTabObject_(CONFIG.TABS.ASSIGNMENTS, {
        Assignment_ID: 'ASG-' + cycle.Cycle_ID + '-' + normCodeKey_(p.Course_Code) + '-' + qShort + '-' + p.Slot_Index,
        Cycle_ID: cycle.Cycle_ID,
        Quarter: p.Quarter,
        Course_Code: p.Course_Code,
        Slot_Index: p.Slot_Index,
        Meeting_Schedule: sched,
        Instructor_Name: instName,
        Instructor_Email: instEmail,
        Contract_Start_Date: cStart || '',
        TA_Name: p.TA_Name,
        TA_Email: p.TA_Email,
        TA_Program: p.TA_Program,
        Guaranteed_Funding_Quarter: p.Guaranteed_Funding_Quarter,
        Credential_Strength: p.Credential_Strength,
        Assignment_Source: p.Assignment_Source,
        Assignment_Status: 'PROPOSED',
        Job_Desc_Status: 'NOT_SENT',
        Updated_At: now,
        Updated_By: actor
      });
      addedSlots++;
    });

    logAudit_('RUN_RANKING', 'Cycle', cycle.Cycle_ID, '', out.rankedResults.length + ' ranked', {
      addedSlots: addedSlots,
      removedUnsentCount: removedUnsentCount,
      replaceUnsentProposed: replaceUnsentProposed,
      displacements: out.displacements.length,
      warnings: out.warnings.length
    });
    if (showUiAlert) {
      try {
        SpreadsheetApp.getUi().alert(
          'Ranking complete (' + cycle.Cycle_ID + '): ' + out.rankedResults.length + ' ranked rows, ' + addedSlots + ' new proposed assignment slots added, ' +
          out.displacements.length + ' Pass 1B displacement(s), ' + out.warnings.length + ' warning(s).'
        );
      } catch (e) {}
    }
    return {
      dryRun: false,
      cycleId: cycle.Cycle_ID,
      readiness: readiness,
      summary: {
        rankedRowCount: out.rankedResults.length,
        proposedSlotCount: out.proposedAssignments.length,
        addedSlots: addedSlots,
        removedUnsentCount: removedUnsentCount,
        preservedSlotCount: replaceUnsentProposed ? slotPlan.protectedCount : slotPlan.totalExisting,
        displacementCount: out.displacements.length,
        warningCount: out.warnings.length
      },
      displacements: out.displacements,
      warnings: out.warnings,
      rankedResults: out.rankedResults,
      proposedAssignments: out.proposedAssignments
    };
  };

  if (dryRun) return execute();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return execute();
  } finally {
    lock.releaseLock();
  }
}

function previewRankingForCycle(cycleId, options) {
  return runRankingForCycle_(cycleId, Object.assign({}, options || {}, { dryRun: true, showUiAlert: false }));
}

function runRankingForCycleFromLaunch(cycleId, options) {
  return runRankingForCycle_(cycleId, Object.assign({}, options || {}, { dryRun: false, showUiAlert: false }));
}

function runRankingAndPopulateAssignments() {
  assertAdmin_();
  return runRankingForCycle_(null, { dryRun: false, replaceUnsentProposed: false, showUiAlert: true });
}

function initializeAllSheets() {
  assertAdmin_();
  const ss = getMasterSpreadsheet_();
  Object.keys(SHEET_SCHEMAS_).forEach(function (tabName) {
    getTab_(tabName);
  });

  // Seed default Settings rows (and append any newly added defaults on re-run)
  const settingsTab = getTab_(CONFIG.TABS.SETTINGS);
  const defaults = [
    ['ACTIVE_CYCLE_ID', CONFIG.ACTIVE_CYCLE_ID, 'Current academic year cycle (e.g., 2027-28)'],
    ['APP_URL', CONFIG.APP_URL, 'Canonical deployed UW Web App URL used in emails and cross-view links'],
    ['PART1_DOC_ID', '', 'Google Doc ID for ASE Document Part I (merged on export)'],
    ['ARCHIVE_FOLDER_ID', '', 'Google Drive Folder ID for exported ASE Docs, PDFs, uploads, and TA timesheets'],
    ['ADVISING_ARCHIVE_FOLDER_ID', '', 'Dedicated restricted Drive Folder ID for confidential GPA advising note attachments (required for uploads)'],
    ['MASTER_TIMESHEET_ID', CONFIG.MASTER_TIMESHEET_ID, 'Master TA Timesheet Google Sheet template (edit directly to update future copies)'],
    ['FORECAST_SPREADSHEET_ID', CONFIG.FORECAST_SPREADSHEET_ID, 'Anthropology Curriculum Forecast spreadsheet ID'],
    ['FORECAST_SHEET_NAME', CONFIG.FORECAST_SHEET_NAME, 'Tab name in Forecast spreadsheet (default: TA needs)'],
    ['TA_EVAL_SPREADSHEET_ID', CONFIG.TA_EVAL_SPREADSHEET_ID, 'Master spreadsheet ID for the linked TA Evaluation System'],
    ['TA_EVAL_WEB_APP_URL', CONFIG.TA_EVAL_WEB_APP_URL, 'Web app URL for the linked TA Evaluation System'],
    ['GRAD_REVIEW_SPREADSHEET_ID', CONFIG.GRAD_REVIEW_SPREADSHEET_ID, 'Master spreadsheet ID for Graduate Review System (Students roster lookup)'],
    ['GRAD_REVIEW_WEB_APP_URL', CONFIG.GRAD_REVIEW_WEB_APP_URL, 'Web app URL for Graduate Review System (Roster refresh)'],
    ['LEGACY_RESPONSES_SPREADSHEET_ID', CONFIG.LEGACY_RESPONSES_SPREADSHEET_ID, 'Legacy 2026-27 TA Application Form Responses spreadsheet ID'],
    ['GPC_NAME', CONFIG.GPC_NAME, 'Graduate Program Coordinator full name (used in email headers and signatures)'],
    ['GPC_EMAIL', CONFIG.GPC_EMAIL, 'Graduate Program Coordinator email (used for replyTo and alerts)'],
    ['ADVISOR_EMAIL', CONFIG.ADVISOR_EMAIL, 'Graduate Student Administrator email (copied on job descriptions)'],
    ['ADMIN_EMAILS', CONFIG.ADMIN_EMAILS.join(', '), 'Comma-separated UW emails with GPC/Admin access'],
    ['SAFE_MODE_EMAIL_ONLY', CONFIG.SAFE_MODE_EMAIL_ONLY, 'TRUE redirects all emails to GPC_EMAIL, strips CC, skips Drive sharing, and blocks TA Evaluation pushes']
  ];
  if (settingsTab.getLastRow() < 2) {
    settingsTab.getRange(2, 1, defaults.length, 3).setValues(defaults);
    settingsTab.autoResizeColumns(1, 3);
  } else {
    const existingKeys = new Set(
      settingsTab.getRange(2, 1, settingsTab.getLastRow() - 1, 1).getValues()
        .map(function (r) { return String(r[0] || '').trim(); })
        .filter(Boolean)
    );
    const missingRows = defaults.filter(function (row) { return !existingKeys.has(row[0]); });
    if (missingRows.length) {
      settingsTab.getRange(settingsTab.getLastRow() + 1, 1, missingRows.length, 3).setValues(missingRows);
    }
  }
  invalidateSettingsCache_();

  // Seed initial 2027-28 Cycles row if empty
  const cyclesTab = getTab_(CONFIG.TABS.CYCLES);
  if (cyclesTab.getLastRow() < 2) {
    appendTabObject_(CONFIG.TABS.CYCLES, {
      Cycle_ID: '2027-28',
      Status: 'DRAFT',
      Quarter_AU: 'AUT27',
      Quarter_WI: 'WIN28',
      Quarter_SP: 'SPR28',
      Contract_Start_AU: '2027-09-16',
      Contract_Start_WI: '2027-12-16',
      Contract_Start_SP: '2028-03-16',
      Published_Version: 'v0.0'
    });
  }

  logAudit_('INITIALIZE_SHEETS', 'Workbook', ss.getId(), '', Object.keys(SHEET_SCHEMAS_).length + ' tabs ready', {});
  try {
    SpreadsheetApp.getUi().alert('All ' + Object.keys(SHEET_SCHEMAS_).length + ' tabs initialized. Fill in PART1_DOC_ID and ARCHIVE_FOLDER_ID on the Settings tab.');
  } catch (e) {}
}

function publishCurrentCycleFromMenu() {
  assertAdmin_();
  const res = publishAseDocumentSnapshot(getSettings_().ACTIVE_CYCLE_ID, 'Published from spreadsheet menu');
  try {
    SpreadsheetApp.getUi().alert(
      'Published ' + res.versionLabel + '\n\nGoogle Doc: ' + res.docUrl + '\nPDF: ' + res.pdfUrl
    );
  } catch (e) {}
}

function showMasterLinksDialog() {
  assertAdmin_();
  const s = getSettings_();
  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:system-ui,sans-serif;padding:12px;line-height:1.6">' +
    '<h3 style="margin-top:0;color:#4B2E83">Pinned Master Resources</h3>' +
    '<ul>' +
    '<li><a target="_blank" href="https://docs.google.com/spreadsheets/d/' + s.MASTER_TIMESHEET_ID + '/edit">Edit Master TA Timesheet Template</a></li>' +
    (s.PART1_DOC_ID ? '<li><a target="_blank" href="https://docs.google.com/document/d/' + s.PART1_DOC_ID + '/edit">Edit ASE Document Part I (Google Doc)</a></li>' : '<li>ASE Part I Google Doc: <em>set PART1_DOC_ID in Settings</em></li>') +
    '<li><a target="_blank" href="https://docs.google.com/spreadsheets/d/' + s.FORECAST_SPREADSHEET_ID + '/edit">Anthropology Curriculum Forecast (TA needs)</a></li>' +
    '<li><a target="_blank" href="https://docs.google.com/spreadsheets/d/' + s.TA_EVAL_SPREADSHEET_ID + '/edit">TA Evaluation System Master Sheet</a></li>' +
    '<li><a target="_blank" href="https://docs.google.com/spreadsheets/d/' + s.GRAD_REVIEW_SPREADSHEET_ID + '/edit">Graduate Review System (Students Roster)</a></li>' +
    '</ul></div>'
  ).setWidth(440).setHeight(240);
  SpreadsheetApp.getUi().showModalDialog(html, 'Master Resources');
}

/**
 * One-time helper: import JSON string (or parsed object) from data/seed_2027_28_bundle.json
 * into Courses, Criteria_Catalog, Course_Criteria_Map, and ASE_Versions.
 * Refuses to wipe non-empty policy tabs unless opts.forceOverwrite === true (Wave AH2).
 */
function importSeedBundleJson(jsonStringOrBundle, opts) {
  const actor = assertAdmin_();
  const forceOverwrite = Boolean(opts && opts.forceOverwrite === true);
  const bundle = typeof jsonStringOrBundle === 'string' ? JSON.parse(jsonStringOrBundle) : jsonStringOrBundle;
  const now = new Date().toISOString();

  const coursesTab = getTab_(CONFIG.TABS.COURSES);
  const catTab = getTab_(CONFIG.TABS.CRITERIA_CATALOG);
  const mapTab = getTab_(CONFIG.TABS.COURSE_CRITERIA_MAP);

  const hasExistingData =
    (coursesTab && coursesTab.getLastRow() > 1) ||
    (catTab && catTab.getLastRow() > 1) ||
    (mapTab && mapTab.getLastRow() > 1);
  if (hasExistingData && !forceOverwrite) {
    throw new Error(
      'Refusing to overwrite non-empty Courses, Criteria_Catalog, or Course_Criteria_Map tabs. ' +
      'Pass { forceOverwrite: true } only when intentionally resetting curated policy data.'
    );
  }

  if (coursesTab.getLastRow() > 1) coursesTab.getRange(2, 1, coursesTab.getLastRow() - 1, coursesTab.getLastColumn()).clearContent();
  if (catTab.getLastRow() > 1) catTab.getRange(2, 1, catTab.getLastRow() - 1, catTab.getLastColumn()).clearContent();
  if (mapTab.getLastRow() > 1) mapTab.getRange(2, 1, mapTab.getLastRow() - 1, mapTab.getLastColumn()).clearContent();

  const courseRows = bundle.courses.map(function (c) {
    return [
      c.Course_Code, c.Subfield, c.Title, c.Quarters_Offered, c.Summer_Only,
      c.Job_Description, c.Raw_Course_Eligibility, c.Other_Criteria,
      c.Lead_Instructors || '', 'TRUE', bundle.cycle_id, now, actor
    ];
  });
  if (courseRows.length) {
    coursesTab.getRange(2, 1, courseRows.length, SHEET_SCHEMAS_.Courses.length).setValues(courseRows);
  }

  const catRows = bundle.criteria_catalog.map(function (cr, idx) {
    return [
      cr.Criterion_ID, cr.Subfield, idx + 1, cr.Alt_Group_ID || '', cr.Alt_Order || 0,
      cr.Prompt_Text, cr.Rendered_Label, cr.Active ? 'TRUE' : 'FALSE', now, actor,
      cr.Match_Rule_JSON ? (typeof cr.Match_Rule_JSON === 'string' ? cr.Match_Rule_JSON : JSON.stringify(cr.Match_Rule_JSON)) : ''
    ];
  });
  if (catRows.length) {
    catTab.getRange(2, 1, catRows.length, SHEET_SCHEMAS_.Criteria_Catalog.length).setValues(catRows);
  }

  const mapRows = bundle.course_criteria_map.map(function (m) {
    return [m.Criterion_ID, m.Course_Code, m.Strength];
  });
  if (mapRows.length) {
    mapTab.getRange(2, 1, mapRows.length, SHEET_SCHEMAS_.Course_Criteria_Map.length).setValues(mapRows);
  }

  // Import prior revision log entries from Appendix III + record initial seed
  (bundle.revision_log || []).forEach(function (rev, idx) {
    recordAseVersion_({
      cycleId: bundle.cycle_id,
      actorEmail: rev.Author || 'GPC',
      entityType: 'LEGACY_LOG',
      entityId: 'APPENDIX-III-' + (idx + 1),
      changeType: 'IMPORTED',
      changeNote: (rev.Date ? '[' + rev.Date + '] ' : '') + (rev['Summary of Changes'] || ''),
      beforeObj: {},
      afterObj: rev
    });
  });

  recordAseVersion_({
    cycleId: bundle.cycle_id,
    actorEmail: actor,
    entityType: 'SEED_IMPORT',
    entityId: bundle.source_file || '2027-28 ASE Document.docx',
    changeType: 'CREATE',
    changeNote: 'Initial seed import: ' + courseRows.length + ' courses, ' + catRows.length + ' standardized criteria.',
    beforeObj: {},
    afterObj: { courses: courseRows.length, criteria: catRows.length, mappings: mapRows.length }
  });

  return { courses: courseRows.length, criteria: catRows.length, mappings: mapRows.length };
}

function installPrewarmTriggerFromMenu() {
  assertAdmin_();
  const res = installBusinessHoursPrewarmTrigger();
  SpreadsheetApp.getUi().alert('Business-Hours Cache Pre-Warmer Installed\n\n' + res.schedule + ' (replaced ' + res.removedExisting + ' existing trigger(s)).');
}

function removePrewarmTriggerFromMenu() {
  assertAdmin_();
  const res = removeBusinessHoursPrewarmTrigger();
  SpreadsheetApp.getUi().alert('Removed ' + res.removed + ' business-hours cache pre-warmer trigger(s).');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseCycleAcademicYears_,
    filterForecastRowsForCycle_,
    classifyExistingAssignmentSlots_,
    listKeptRankingDecisions_,
    priorRankRowsForHeldStudents_,
    runRankingForCycle_,
    previewRankingForCycle,
    runRankingForCycleFromLaunch,
    importSeedBundleJson
  };
}
