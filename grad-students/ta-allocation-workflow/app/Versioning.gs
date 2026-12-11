/**
 * ASE Document Version Control & Snapshot Publisher
 *
 * Records immutable field-level history in `ASE_Versions` for every approved
 * course, criterion, or mapping change, supports side-by-side diff inspection,
 * and freezes published snapshots into `Cycle_Snapshots` + Drive Google Doc / PDF.
 */

function computeFieldDiff_(beforeObj, afterObj) {
  const before = beforeObj || {};
  const after = afterObj || {};
  const keys = Array.from(new Set(Object.keys(before).concat(Object.keys(after)))).sort();
  const changes = [];
  keys.forEach(function (k) {
    if (k.indexOf('_') === 0 || k === 'Updated_At' || k === 'Updated_By') return;
    const oldVal = before[k] === undefined || before[k] === null ? '' : String(before[k]);
    const newVal = after[k] === undefined || after[k] === null ? '' : String(after[k]);
    if (oldVal !== newVal) {
      changes.push({ field: k, before: oldVal, after: newVal });
    }
  });
  return changes;
}

function formatDiffSummary_(changes) {
  if (!changes || !changes.length) return 'No field changes';
  return changes.map(function (c) {
    if (!c.before && c.after) return c.field + ' added';
    if (c.before && !c.after) return c.field + ' cleared';
    return c.field + ' updated';
  }).join('; ');
}

function recordAseVersion_(opts) {
  const beforeObj = opts.beforeObj || {};
  const afterObj = opts.afterObj || {};
  const changes = computeFieldDiff_(beforeObj, afterObj);
  const versionId = 'VER-' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);
  const record = {
    Version_ID: versionId,
    Cycle_ID: opts.cycleId || getSettings_().ACTIVE_CYCLE_ID,
    Timestamp: new Date().toISOString(),
    Actor_Email: opts.actorEmail || getActiveUserEmail_() || 'system',
    Entity_Type: opts.entityType || 'COURSE',
    Entity_ID: opts.entityId || '',
    Change_Type: opts.changeType || 'UPDATE',
    Change_Note: opts.changeNote || '',
    Diff_Summary: opts.diffSummary || formatDiffSummary_(changes),
    Before_JSON: JSON.stringify(beforeObj),
    After_JSON: JSON.stringify(afterObj)
  };
  appendTabObject_(CONFIG.TABS.ASE_VERSIONS, record);
  return record;
}

function getAseVersionHistory(limit) {
  assertUwUser_();
  const maxRows = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows = readTabObjects_(CONFIG.TABS.ASE_VERSIONS);
  rows.sort(function (a, b) {
    return String(b.Timestamp || '').localeCompare(String(a.Timestamp || ''));
  });
  return rows.slice(0, maxRows).map(function (r) {
    let beforeObj = {};
    let afterObj = {};
    try { beforeObj = JSON.parse(r.Before_JSON || '{}'); } catch (e) {}
    try { afterObj = JSON.parse(r.After_JSON || '{}'); } catch (e) {}
    return {
      versionId: r.Version_ID,
      cycleId: r.Cycle_ID,
      timestamp: r.Timestamp,
      actorEmail: r.Actor_Email,
      entityType: r.Entity_Type,
      entityId: r.Entity_ID,
      changeType: r.Change_Type,
      changeNote: r.Change_Note,
      diffSummary: r.Diff_Summary,
      fieldDiffs: computeFieldDiff_(beforeObj, afterObj)
    };
  });
}

/**
 * Wave AP16: What is still open before an ASE Document is published.
 * Pure helper: faculty requests still waiting for review in this academic year,
 * and forecast courses that are missing from Part II or have no "satisfies" criterion.
 */
function buildAsePublishReadiness_(cycleId, facultyRequests, forecastCoverage) {
  const targetCycle = String(cycleId || '').trim();
  const pendingRequests = (facultyRequests || []).filter(function (request) {
    const requestCycle = String((request && request.Cycle_ID) || '').trim();
    const isThisCycle = !requestCycle || requestCycle === targetCycle;
    const isPending = String((request && request.Review_Status) || '').trim().toUpperCase() === 'PENDING';
    return isThisCycle && isPending;
  }).map(function (request) {
    return {
      courseCode: String(request.Course_Code || '').trim(),
      requestedBy: String(request.Instructor_Name || request.Instructor_Email || '').trim(),
      submittedAt: String(request.Submitted_At || '').trim()
    };
  });
  const coverage = forecastCoverage || {};
  const missingCourses = (coverage.missingCourses || []).map(function (gap) { return String(gap.course || '').trim(); });
  const missingCriteria = (coverage.missingCriteria || []).map(function (gap) { return String(gap.course || '').trim(); });
  return {
    cycleId: targetCycle,
    pendingRequests: pendingRequests,
    missingCourses: missingCourses,
    missingCriteria: missingCriteria,
    ready: pendingRequests.length === 0 && missingCourses.length === 0 && missingCriteria.length === 0
  };
}

/**
 * Wave AP16: Called by every "Publish" button (Launch, ASE Document Editor, ASE Document page)
 * before it publishes, so all three show the same open items.
 */
function getAsePublishReadiness(cycleId) {
  assertAdmin_();
  const settings = getSettings_();
  const targetCycle = String(cycleId || settings.ACTIVE_CYCLE_ID || '').trim();
  const facultyRequests = readTabObjects_(CONFIG.TABS.FACULTY_REQUESTS);
  const courses = readTabObjects_(CONFIG.TABS.COURSES);
  const mapRows = readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP);
  const cycleRow = readTabObjects_(CONFIG.TABS.CYCLES).find(function (cycle) {
    return String(cycle.Cycle_ID || '').trim() === targetCycle;
  }) || { Cycle_ID: targetCycle };
  const allForecastRows = readLiveForecastRows_();
  const forecastRows = typeof filterForecastRowsForCycle_ === 'function'
    ? filterForecastRowsForCycle_(allForecastRows, cycleRow)
    : allForecastRows;
  const forecastCoverage = checkForecastCoverage_(courses, mapRows, forecastRows);
  return buildAsePublishReadiness_(targetCycle, facultyRequests, forecastCoverage);
}

/**
 * Publish a frozen official ASE Document snapshot for the given cycle:
 *   1. Copies the linked Part I Google Doc (if configured) or creates a fresh Google Doc.
 *   2. Appends formatted Part II (all active courses grouped by subfield) + Appendix III (Revision Log).
 *   3. Exports a PDF copy into ARCHIVE_FOLDER_ID.
 *   4. Writes an immutable Cycle_Snapshots row and updates Cycles.
 */
function publishAseDocumentSnapshot(cycleId, summaryNote) {
  const actor = assertAdmin_();
  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(25000)) {
    throw new Error('Another ASE Document publication is already in progress. Please retry in a few seconds.');
  }
  try {
  const settings = getSettings_();
  const targetCycle = cycleId || settings.ACTIVE_CYCLE_ID;
  const aseData = buildAseDocumentPayload_(targetCycle);
  const versionLabel = 'v' + (readTabObjects_(CONFIG.TABS.CYCLE_SNAPSHOTS).filter(function (s) {
    return String(s.Cycle_ID) === String(targetCycle);
  }).length + 1) + '.0';

  const docTitle = 'UW Anthropology ASE Document ' + targetCycle + ' (' + versionLabel + ')';
  let doc;
  let docFile;
  if (settings.PART1_DOC_ID) {
    const templateFile = DriveApp.getFileById(settings.PART1_DOC_ID);
    const folder = settings.ARCHIVE_FOLDER_ID ? DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID) : DriveApp.getRootFolder();
    docFile = templateFile.makeCopy(docTitle, folder);
    doc = DocumentApp.openById(docFile.getId());
  } else {
    doc = DocumentApp.create(docTitle);
    docFile = DriveApp.getFileById(doc.getId());
    if (settings.ARCHIVE_FOLDER_ID) {
      docFile.moveTo(DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID));
    }
    doc.getBody().appendParagraph('Department of Anthropology Academic Student Employee Appointment Document for ' + targetCycle)
      .setHeading(DocumentApp.ParagraphHeading.TITLE);
    doc.getBody().appendParagraph('Note: Set PART1_DOC_ID in Settings to automatically merge Part I policy text into exported documents.');
  }

  const body = doc.getBody();
  body.appendPageBreak();
  body.appendParagraph('PART II: Job Description, Responsibilities, & Selection Criteria (Excluding Summer School Appointments)')
    .setHeading(DocumentApp.ParagraphHeading.HEADING1);

  const subfieldTitles = {
    ANTH: 'ANTHROPOLOGY (Sociocultural Anthropology)',
    ARCHY: 'ARCHAEOLOGY',
    'BIO A': 'BIOLOGICAL ANTHROPOLOGY'
  };

  CONFIG.SUBFIELDS.forEach(function (sub) {
    const subCourses = aseData.courses.filter(function (c) { return c.subfield === sub; });
    if (!subCourses.length) return;
    body.appendParagraph(subfieldTitles[sub] || sub).setHeading(DocumentApp.ParagraphHeading.HEADING2);
    subCourses.forEach(function (c) {
      body.appendParagraph(c.courseCode + ': ' + c.title).setHeading(DocumentApp.ParagraphHeading.HEADING3);
      if (c.quartersOffered && c.quartersOffered !== 'Unspecified') {
        body.appendParagraph('Quarters offered: ' + c.quartersOffered);
      }
      body.appendParagraph('Description of Job Responsibilities').setBold(true);
      body.appendParagraph(c.jobDescription || '');
      body.appendParagraph('Selection Criteria').setBold(true);
      if (c.renderedCriteria.length) {
        c.renderedCriteria.forEach(function (rc) {
          body.appendListItem('Course Eligibility (' + rc.strength + '): ' + rc.label);
        });
      } else if (c.rawCourseEligibility) {
        body.appendListItem('Course Eligibility: ' + c.rawCourseEligibility);
      }
      if (c.otherCriteria) {
        c.otherCriteria.split('|').forEach(function (oc) {
          const t = oc.trim();
          if (t) body.appendListItem(t);
        });
      }
    });
  });

  // Appendix III: Revision Log from ASE_Versions
  body.appendPageBreak();
  body.appendParagraph('APPENDIX III. Revision Log').setHeading(DocumentApp.ParagraphHeading.HEADING1);
  const versions = readTabObjects_(CONFIG.TABS.ASE_VERSIONS).slice(-50);
  const tableData = [['Date', 'Editor', 'Entity', 'Change', 'Summary']];
  versions.forEach(function (v) {
    tableData.push([
      String(v.Timestamp || '').slice(0, 10),
      String(v.Actor_Email || ''),
      String(v.Entity_ID || ''),
      String(v.Change_Type || ''),
      String(v.Change_Note || v.Diff_Summary || '')
    ]);
  });
  body.appendTable(tableData);
  doc.saveAndClose();

  // Export PDF alongside the Google Doc
  const pdfBlob = docFile.getAs('application/pdf').setName(docTitle + '.pdf');
  const outFolder = settings.ARCHIVE_FOLDER_ID ? DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID) : DriveApp.getRootFolder();
  const pdfFile = outFolder.createFile(pdfBlob);

  const snapshotId = 'SNAP-' + targetCycle + '-' + versionLabel;
  appendTabObject_(CONFIG.TABS.CYCLE_SNAPSHOTS, {
    Snapshot_ID: snapshotId,
    Cycle_ID: targetCycle,
    Version_Label: versionLabel,
    Published_At: new Date().toISOString(),
    Published_By: actor,
    Course_Count: aseData.courses.length,
    Criteria_Count: aseData.criteriaBySubfield.ANTH.length + aseData.criteriaBySubfield.ARCHY.length + aseData.criteriaBySubfield['BIO A'].length,
    Snapshot_JSON: JSON.stringify(aseData),
    Export_Doc_ID: docFile.getId(),
    Export_PDF_ID: pdfFile.getId()
  });

  recordAseVersion_({
    cycleId: targetCycle,
    actorEmail: actor,
    entityType: 'CYCLE_PUBLISH',
    entityId: snapshotId,
    changeType: 'PUBLISH',
    changeNote: summaryNote || ('Published ' + docTitle),
    beforeObj: {},
    afterObj: { versionLabel: versionLabel, docUrl: docFile.getUrl(), pdfUrl: pdfFile.getUrl() }
  });

  logAudit_('PUBLISH_ASE_DOC', 'Cycle', targetCycle, '', versionLabel, {
    docId: docFile.getId(),
    pdfId: pdfFile.getId()
  });

  return {
    snapshotId: snapshotId,
    versionLabel: versionLabel,
    docUrl: docFile.getUrl(),
    pdfUrl: pdfFile.getUrl()
  };
  } finally {
    if (lock) lock.releaseLock();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { computeFieldDiff_, formatDiffSummary_, buildAsePublishReadiness_ };
}
