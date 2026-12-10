/* ============================================================
   PdfEngine.gs: the completed review as a PDF, built only from buildReviewPdfModel_() (CoreRecords.gs),
   which leaves out GPC-only fields, the development modules and calibration notes by design. The PDF
   is shared with the UW accounts of the student, advisor(s), committee chair and reviewer, and emails
   link to it; it is never an attachment.
   ============================================================ */

const PDF_LABELS_ = {
  status: 'Status', milestones: 'Milestones', behindSchedule: 'Behind schedule: explanation and plan', coursework: 'Coursework',
  courseFeedbackResponse: 'Next steps from course feedback', research: 'Research progress', publications: 'Publications and other outputs',
  presentations: 'Presentations', grants: 'Grants and fellowships', appointments: 'Teaching and research appointments', service: 'Service and outreach',
  lastGoals: "Last year's goals", nextPlan: "Next year's plan", funding: 'Funding and TA requests', actionItemsProgress: 'Action items from last year',
  compactCheck: 'Compact check', challenges: 'Challenges', actualMeetings: 'Advisor meetings this year', advising: 'Advising', asks: 'Asks for faculty', signatureName: 'Signed',
  meetingDate: 'Date of meeting', milestoneDeterminations: 'Milestone determinations', mentorChecklist: 'Mentor checklist', actionItems: 'Action items',
  planToCompletion: 'Plan to completion', agreement: 'Agreement with the self-assessment', accomplishments: 'Notable accomplishments',
  developmentAreas: 'Areas for development', timelineComments: 'Comments on the timeline', goalsAdded: 'Goals added or amended',
  recommendedRating: 'Recommended rating', concerns: 'Benchmark, deadline, support and consequence', letterParagraph: 'Paragraph for the letter',
  discussedCourseFeedback: 'Discussed course feedback', benchmarkProgress: 'Progress on each benchmark', verdict: 'Advisor verdict',
  finalRating: 'Final rating', letterText: 'Letter', acknowledged: 'Acknowledged',
  responseText: 'Student response', meetGpc: 'Would like to meet with the GPC'
};

const PDF_SUBFIELD_LABELS_ = {
  milestone: 'Milestone', doneOn: 'Done on', plannedFor: 'Planned for',
  quarter: 'Quarter', course: 'Course', title: 'Title', grade: 'Grade',
  citation: 'Citation', stage: 'Stage', peerReviewed: 'Peer reviewed', type: 'Type',
  venue: 'Venue', date: 'Date',
  funder: 'Funder', amount: 'Amount', outcome: 'Outcome',
  role: 'Role', courseOrProject: 'Course or project',
  goal: 'Goal', status: 'Status', comment: 'Comment', category: 'Category',
  action: 'Action', note: 'Note', owner: 'Owner', due: 'Due',
  result: 'Result', reason: 'Reason',
  deadlinesKnown: 'Knows upcoming milestone deadlines', feasiblePlan: 'Has a feasible plan',
  standardDiscussed: 'Discussed standard for next milestone', roadblocks: 'Roadblocks advisor can remove',
  area: 'Area', agree: 'Agree', seriousness: 'Seriousness',
  benchmark: 'Benchmark', deadline: 'Deadline', support: 'Support', consequence: 'Consequence'
};

function humanizePdfKey_(k) {
  const s = String(k || '').replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
}

function pdfSubLabel_(k) {
  return PDF_SUBFIELD_LABELS_[k] || humanizePdfKey_(k);
}

function pdfValue_(v) {
  if (v === true) return 'Yes';
  if (v === false) return 'No';
  if (Array.isArray(v)) return v.map(function(x) { return x && typeof x === 'object' ? Object.keys(x).map(function(k) { return pdfSubLabel_(k) + ': ' + x[k]; }).join('; ') : String(x); }).join('\n');
  if (v && typeof v === 'object') return Object.keys(v).map(function(k) { return pdfSubLabel_(k) + ': ' + (typeof v[k] === 'object' ? JSON.stringify(v[k]) : v[k]); }).join('\n');
  return String(v);
}

function addPdfSection_(body, title, data, labelOverrides) {
  const keys = Object.keys(data || {}).filter(function(k) {
    const v = data[k];
    return !(Array.isArray(v) && v.length === 0);
  });
  if (!keys.length) return;
  const overrides = labelOverrides || {};
  body.appendParagraph(title).setHeading(DocumentApp.ParagraphHeading.HEADING2);
  keys.forEach(function(k) {
    body.appendParagraph(overrides[k] || PDF_LABELS_[k] || humanizePdfKey_(k)).setHeading(DocumentApp.ParagraphHeading.HEADING3);
    body.appendParagraph(pdfValue_(data[k]));
  });
}

/* Appends a Course Feedback Record (built with viewer='pdf') to a Google Doc body. */
function appendFeedbackRecordPdfSection_(body, rec, headingTitle) {
  if (!rec) return;
  body.appendParagraph(headingTitle || 'Course Feedback Record').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  if (rec.coverage) body.appendParagraph(rec.coverage);
  if (rec.thinNote) body.appendParagraph(rec.thinNote);
  if (rec.grid && rec.grid.length) {
    body.appendParagraph('Ratings by course').setHeading(DocumentApp.ParagraphHeading.HEADING3);
    rec.grid.forEach(function(g) {
      body.appendParagraph(g.course + ' (' + (g.quarterLabel || g.quarter) + '): Written work: ' + g.written +
        '; Discussion and presentation: ' + g.discussion + '; Literature, theory or methods: ' + g.literature);
    });
    body.appendParagraph("Levels are relative to the student's stage, are not averaged, and are not compared across instructors or students.");
  }
  if (rec.comments && rec.comments.length) {
    body.appendParagraph('Instructor comments').setHeading(DocumentApp.ParagraphHeading.HEADING3);
    rec.comments.forEach(function(c) {
      body.appendParagraph(c.course + ' (' + (c.quarterLabel || c.quarter) + (c.instructors ? ' · ' + c.instructors : '') + ')');
      body.appendParagraph('Did well: ' + c.strength);
      body.appendParagraph('Next step: ' + c.nextStep);
    });
  }
  if (rec.nextSteps && rec.nextSteps.length) {
    body.appendParagraph('All next steps').setHeading(DocumentApp.ParagraphHeading.HEADING3);
    rec.nextSteps.forEach(function(n) { body.appendParagraph(n.course + ': ' + n.nextStep); });
  }
  if (rec.flags && rec.flags.length) {
    body.appendParagraph('Follow-up conversations').setHeading(DocumentApp.ParagraphHeading.HEADING3);
    rec.flags.forEach(function(f) {
      body.appendParagraph((f.quarterLabel || f.quarter) + ': ' + f.outcome + (f.contactDate ? ' (' + f.contactDate + ')' : ''));
    });
  }
  if (rec.synthesis) {
    body.appendParagraph('Synthesis from the GPC').setHeading(DocumentApp.ParagraphHeading.HEADING3);
    body.appendParagraph(rec.synthesis);
  }
}

/* Builds, saves, and shares a standalone yearly Course Feedback Record PDF (using viewer='pdf'). */
function generateFeedbackRecordPdf_(recordRow) {
  if (!recordRow) throw new Error('Feedback record row is required.');
  const studentEmail = normEmail_(recordRow.Student_Email);
  const s = studentByEmail_(studentEmail) || { Email: studentEmail };
  const yr = Number(String(recordRow.Feedback_Year || '').slice(-4));
  const w = recordWindow_(yr);
  const rec = recordFor_(studentEmail, w.quarters, 'pdf').built;
  rec.synthesis = recordRow.GPC_Synthesis || '';
  let doc = null;
  try {
    doc = DocumentApp.create('Course Feedback Record ' + recordRow.Feedback_Year + ' - ' + (s.Name || studentEmail));
    const body = doc.getBody();
    body.appendParagraph('UW Department of Anthropology: Course Feedback Record (' + recordRow.Feedback_Year + ')').setHeading(DocumentApp.ParagraphHeading.HEADING1);
    body.appendParagraph('Student: ' + (s.Name || studentEmail) + '    Reference: ' + recordRow.Record_ID);
    appendFeedbackRecordPdfSection_(body, rec, 'Course Feedback Record');
    doc.saveAndClose();
    const safeYear = String(recordRow.Feedback_Year || yr).replace(/[^A-Za-z0-9_-]/g, '_');
    const blob = DriveApp.getFileById(doc.getId()).getAs('application/pdf').setName('CourseFeedbackRecord_' + safeYear + '_' + recordRow.Record_ID + '.pdf');
    const folder = DriveApp.getFolderById(C_().ARCHIVE_FOLDER_ID);
    const file = folder.createFile(blob);
    if (typeof gprSetDriveFilePrivate_ === 'function') gprSetDriveFilePrivate_(file);
    if (typeof gprScrubAndTrashTempDoc_ === 'function') gprScrubAndTrashTempDoc_(doc.getId());
    else DriveApp.getFileById(doc.getId()).setTrashed(true);
    doc = null;
    const readers = [studentEmail].concat(splitList_(s.Advisor_Emails));
    if (typeof reviewerFor_ === 'function') readers.push(reviewerFor_(s));
    readers.filter(function(e, i, a) { return e && a.indexOf(e) === i; }).forEach(function(e) {
      try { file.addViewer(e); } catch (err) { logWarn_('PdfEngine.shareRecord', 'Could not share feedback record PDF', { recordId: recordRow.Record_ID, error: err.message }); }
    });
    logEvent_({ action: C_().ACTIONS.PDF_GENERATED, evaluationId: recordRow.Record_ID, actorEmail: 'SYSTEM' });
    return { id: file.getId(), url: file.getUrl() };
  } catch (err) {
    if (doc) {
      if (typeof gprScrubAndTrashTempDoc_ === 'function') gprScrubAndTrashTempDoc_(doc.getId());
      else { try { DriveApp.getFileById(doc.getId()).setTrashed(true); } catch (e) {} }
    }
    logError_('PdfEngine.generateFeedbackRecordPdf', 'Course Feedback Record PDF generation failed', { recordId: recordRow.Record_ID, error: err.message }, { evaluationId: recordRow.Record_ID });
    throw err;
  }
}

/* Builds, saves and shares the PDF. Returns { id, url } or null (queued for retry). */
function generateReviewPdf_(reviewId, opts) {
  opts = opts || {};
  const r = reviewById_(reviewId);
  if (!r) throw new Error('Review not found: ' + reviewId);
  const stuEmailRev = normEmail_(r.Student_Email);
  const s = studentByEmail_(stuEmailRev) || { Email: stuEmailRev };
  const model = buildReviewPdfModel_({
    reviewId: r.Review_ID, cycle: r.Cycle, studentName: s.Name || r.Student_Email,
    studentPayload: parseJson_(r.Student_Payload), advisorPayload: parseJson_(r.Advisor_Payload),
    programPayload: parseJson_(r.Program_Payload), responsePayload: parseJson_(r.Response_Payload), skippedStage: r.Skipped_Stage
  });
  let doc = null;
  try {
    doc = DocumentApp.create('Annual review ' + r.Cycle + ' - ' + (s.Name || r.Student_Email));
    const body = doc.getBody();
    body.appendParagraph('UW Department of Anthropology: ' + (r.Type === 'ANNUAL' ? 'Annual Review ' : 'Check-in ') + r.Cycle).setHeading(DocumentApp.ParagraphHeading.HEADING1);
    body.appendParagraph('Student: ' + model.studentName + '    Reference: ' + model.reviewId);
    if (model.skippedStage) body.appendParagraph('Stage completed without a response: ' + model.skippedStage);
    const studentLabels = r.Type === 'ANNUAL' ? null : { research: 'Quarterly reflection and next steps' };
    addPdfSection_(body, "Student's report", model.student, studentLabels);
    addPdfSection_(body, "Advisor's evaluation", model.advisor);
    addPdfSection_(body, 'Program decision and letter', model.program);
    addPdfSection_(body, 'Acknowledgement and response', model.response);
    if (r.Type === 'ANNUAL' && typeof courseFeedbackForReview_ === 'function') {
      const cfRecord = courseFeedbackForReview_(r, 'pdf');
      if (cfRecord) appendFeedbackRecordPdfSection_(body, cfRecord, 'Appendix: Course Feedback Record');
    }
    doc.saveAndClose();
    const blob = DriveApp.getFileById(doc.getId()).getAs('application/pdf').setName('AnnualReview_' + r.Cycle + '_' + r.Review_ID + '.pdf');
    const folder = DriveApp.getFolderById(C_().ARCHIVE_FOLDER_ID);
    const file = folder.createFile(blob);
    if (typeof gprSetDriveFilePrivate_ === 'function') gprSetDriveFilePrivate_(file);
    if (typeof gprScrubAndTrashTempDoc_ === 'function') gprScrubAndTrashTempDoc_(doc.getId());
    else DriveApp.getFileById(doc.getId()).setTrashed(true);
    doc = null;
    const readers = [normEmail_(r.Student_Email)].concat(splitList_(r.Advisor_Emails));
    if (r.Chair_Email) readers.push(normEmail_(r.Chair_Email));
    readers.push(reviewerFor_(s, r));
    readers.filter(function(e, i, a) { return e && a.indexOf(e) === i; }).forEach(function(e) {
      try { file.addViewer(e); } catch (err) { logWarn_('PdfEngine.share', 'Could not share with a reader', { reviewId: reviewId, error: err.message }); }
    });
    logEvent_({ action: C_().ACTIONS.PDF_GENERATED, evaluationId: reviewId, actorEmail: 'SYSTEM' });
    return { id: file.getId(), url: file.getUrl() };
  } catch (err) {
    if (doc) {
      if (typeof gprScrubAndTrashTempDoc_ === 'function') gprScrubAndTrashTempDoc_(doc.getId());
      else { try { DriveApp.getFileById(doc.getId()).setTrashed(true); } catch (e) {} }
    }
    try {
      if (typeof ensureSheetColumns_ === 'function') ensureSheetColumns_(C_().SHEETS.REVIEWS, ['PDF_Error']);
      const msg = typeof sanitizeText_ === 'function' ? sanitizeText_(err.message || 'Could not generate PDF.', 500) : String(err.message || 'Could not generate PDF.').slice(0, 500);
      updateRow_(C_().SHEETS.REVIEWS, r._row, { PDF_Error: msg, Updated_At: nowIso_() });
    } catch (e) {}
    logEvent_({ action: C_().ACTIONS.PDF_FAILED, evaluationId: reviewId, details: { error: err.message }, actorEmail: 'SYSTEM' });
    logError_('PdfEngine.generateReviewPdf', 'PDF generation failed', { reviewId: reviewId, error: err.message }, { evaluationId: reviewId });
    if (opts.enqueue) { enqueueDeadLetter_(DLQ_ACTIONS.GENERATE_PDF, { reviewId: reviewId }, err); return null; }
    throw err;
  }
}
