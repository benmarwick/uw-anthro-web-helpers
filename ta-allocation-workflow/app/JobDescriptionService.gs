/**
 * Phase 4: Digital Start-of-Quarter Teaching Assistant Job Description Form
 *
 * Uses the exact 30-item DUTY_LIST_ shared with ta-evaluation-workflow/Config.gs.
 * Two-step tokenized flow:
 *   1. Instructor selects assigned duties, weekly hours, expectations, and
 *      written feedback plan, then signs.
 *   2. TA reviews, adds optional notes, and countersigns.
 *   3. App renders a signed PDF into Drive and emails it automatically to
 *      agp-advisor@uw.edu, the instructor, and the TA.
 */

function validateJobDescriptionDraft_(payload) {
  if (!payload || typeof payload !== 'object') return 'Invalid form payload.';
  const duties = payload.selectedDuties || [];
  if (!duties.length) return 'Please check at least one job duty from the 30-item checklist.';
  const hours = Number(payload.weeklyHours);
  if (isNaN(hours) || hours <= 0 || hours > 40) return 'Estimated weekly hours must be a positive number (typically up to 20 hours/week for a 50% TA appointment).';
  if ((payload.meetingCadence !== undefined || payload.requireMeetingCadence === true) && !String(payload.meetingCadence || '').trim()) {
    return 'Please enter the weekly instructor-TA meeting schedule.';
  }
  if (!String(payload.expectationsText || '').trim()) return 'Please describe what constitutes satisfactory performance of TA duties.';
  if (!String(payload.feedbackPlanText || '').trim()) return 'Please describe how you will provide written feedback during the quarter.';
  return null;
}

function resolveJobDescriptionViewerRole_(viewerEmail, instrEmail, taEmail, jdStatus, isAdmin) {
  const viewer = String(viewerEmail || '').trim().toLowerCase();
  const instr = String(instrEmail || '').trim().toLowerCase();
  const ta = String(taEmail || '').trim().toLowerCase();
  const status = String(jdStatus || '').trim().toUpperCase();
  const canActAsInstructor = Boolean((viewer && viewer === instr) || isAdmin);
  const canActAsTa = Boolean((viewer && viewer === ta) || isAdmin);

  let defaultRole = 'INSTRUCTOR';
  if (status === 'TA_REVIEW_PENDING' && canActAsTa) {
    defaultRole = 'TA';
  } else if (viewer && viewer === ta && viewer !== instr) {
    defaultRole = 'TA';
  }
  return {
    role: defaultRole,
    canActAsInstructor: canActAsInstructor,
    canActAsTa: canActAsTa
  };
}

/**
 * Pure email builder for the dedicated Instructor Job Description invite email
 * sent automatically when a TA accepts an offer (or manually from the Workbench).
 */
function composeInstructorJobDescriptionInviteEmail_(asg, opts) {
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const instrName = String(asg.Instructor_Name || 'Instructor').trim();
  const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
  const taName = String(asg.TA_Name || 'your assigned TA').trim();
  const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
  const qShort = String(asg.Quarter || '').trim();
  const qFull = typeof quarterDisplayName_ === 'function' ? quarterDisplayName_(qShort) : qShort;
  const contractStart = typeof formatContractStartDate_ === 'function'
    ? (formatContractStartDate_(asg.Contract_Start_Date) || 'before the first day of class')
    : (String(asg.Contract_Start_Date || '').trim() || 'before the first day of class');
  const jdUrl = o.jdUrl || '';
  const timesheetUrl = o.timesheetUrl || asg.Timesheet_URL || '';

  const detailsGrid = [
    { label: 'Course', value: asg.Course_Code + (asg.Meeting_Schedule ? ' (' + asg.Meeting_Schedule + ')' : '') },
    { label: 'Quarter', value: qFull + (qShort && qFull !== qShort ? ' (' + qShort + ')' : '') },
    { label: 'Assigned TA', value: taName + (taEmail ? ' (' + taEmail + ')' : '') },
    { label: 'Contract Start', value: contractStart }
  ];
  if (timesheetUrl) {
    detailsGrid.push({ label: 'Weekly Timesheet', value: el_('View TA weekly timesheet', timesheetUrl) });
  }

  const nextSteps = [
    epara_(eb_('Step 1 (Instructor): '), et_('Open the '), jdUrl ? el_('Teaching Assistant Job Description form', jdUrl) : et_('Teaching Assistant Job Description form'), et_(', select assigned duties from the 30-item UW Anthropology TA checklist, enter expected weekly hours, expectations for satisfactory performance, and your written feedback plan, then sign.')),
    epara_(eb_('Step 2 (TA): '), et_(taName + ' automatically receives a link to review and countersign before the first day of class.')),
    epara_(eb_('Step 3 (Archive): '), et_('Once both parties sign, a completed PDF is archived in UW Anthropology Drive and emailed to ' + settings.ADVISOR_EMAIL + ', you, and ' + taName + '.'))
  ];

  const greetingName = typeof firstNameOf_ === 'function' ? firstNameOf_(instrName) : instrName;
  const rendered = renderTaAllocEmail_({
    settings: settings,
    bannerTitle: 'ACTION NEEDED — COMPLETE TA JOB DESCRIPTION',
    role: 'Course Instructor',
    scope: asg.Course_Code + ' (' + qFull + ') · Start-of-quarter TA Job Description (due before first day of class)',
    greeting: 'Dear ' + greetingName + ',',
    before: [
      epara_(eb_(taName), et_(' has confirmed their TA assignment for '), eb_(asg.Course_Code + ' (' + qFull + ')'), et_('. Please complete and sign the digital Teaching Assistant Job Description form before the first day of class.'))
    ],
    detailsGrid: detailsGrid,
    buttons: jdUrl ? [{ label: 'Complete TA Job Description Form', url: jdUrl }] : [],
    nextSteps: nextSteps,
    signInNote: 'Open this link while signed in to Google as ' + instrEmail + '. If you see a sign-in prompt or "this link is for…", try a private browser window.',
    referenceId: asg.Assignment_ID || (asg.Course_Code + '-' + qShort)
  });

  const subjectPrefix = String(o.subjectPrefix || '');
  return {
    templateCode: 'JD-INSTRUCTOR-INVITE',
    to: instrEmail,
    subject: subjectPrefix + settings.EMAIL_PREFIX_ALLOC + ' Action Needed: Complete TA Job Description — ' + asg.Course_Code + ' (' + qShort + ')',
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

/**
 * Internal helper: sends the dedicated Instructor Job Description invite email
 * for an assignment row (callable automatically on TA accept or manually by GPC).
 */
function sendInstructorJobDescriptionInviteForRow_(asg, opts) {
  const o = opts || {};
  if (!asg) throw new Error('Assignment row is required.');
  const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
  if (!instrEmail) {
    return { sent: false, skipped: true, reason: 'Instructor_Email is missing on this assignment.' };
  }
  const curJdStatus = String(asg.Job_Desc_Status || '').trim().toUpperCase();
  if (curJdStatus === 'COMPLETED') {
    return { sent: false, skipped: true, reason: 'Job Description is already COMPLETED.' };
  }
  if (o.skipIfAlreadySent && (curJdStatus === 'INSTRUCTOR_PENDING' || curJdStatus === 'TA_REVIEW_PENDING')) {
    return { sent: false, skipped: true, reason: 'Job Description invite already sent (' + curJdStatus + ').' };
  }

  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  let jdToken = String(asg.Job_Desc_Token || '').trim();
  if (!jdToken) {
    jdToken = Utilities.getUuid();
    asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Job_Desc_Token') + 1).setValue(jdToken);
    asg.Job_Desc_Token = jdToken;
  }

  const settings = getSettings_();
  const appUrl = getAppUrl_();
  const jdUrl = appUrl ? (appUrl + '?view=job-description&token=' + encodeURIComponent(jdToken)) : '';
  const mail = composeInstructorJobDescriptionInviteEmail_(asg, {
    settings: settings,
    jdUrl: jdUrl,
    timesheetUrl: asg.Timesheet_URL || '',
    subjectPrefix: o.subjectPrefix || ''
  });

  const delivered = sendFormattedTaEmail_({
    to: mail.to,
    subject: mail.subject,
    body: mail.body,
    htmlBody: mail.htmlBody,
    senderName: mail.senderName,
    replyTo: mail.replyTo,
    templateCode: mail.templateCode,
    cycleId: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
    entityId: asg.Assignment_ID || ''
  });

  appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
    Timestamp: new Date().toISOString(),
    Template_Code: mail.templateCode,
    To_Email: delivered.to,
    CC_Email: delivered.cc || '',
    Subject: delivered.subject,
    Cycle_ID: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
    Entity_ID: asg.Assignment_ID || '',
    Status: delivered.redirected ? 'SENT_SAFE_MODE' : 'SENT',
    Error_Message: ''
  });

  if (curJdStatus !== 'TA_REVIEW_PENDING') {
    asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Job_Desc_Status') + 1).setValue('INSTRUCTOR_PENDING');
    asg.Job_Desc_Status = 'INSTRUCTOR_PENDING';
  }

  logAudit_('JOB_DESC_INSTRUCTOR_INVITED', 'Assignment', asg.Assignment_ID, curJdStatus || 'NOT_SENT', asg.Job_Desc_Status, {
    instructorEmail: instrEmail,
    deliveredTo: delivered.to,
    redirected: Boolean(delivered.redirected),
    trigger: o.trigger || 'MANUAL'
  });

  return {
    sent: true,
    to: delivered.to,
    intendedTo: mail.to,
    redirected: Boolean(delivered.redirected),
    jobDescUrl: jdUrl,
    jobDescStatus: asg.Job_Desc_Status
  };
}

/**
 * Admin-gated endpoint callable from the Workbench to send or resend the
 * dedicated Instructor Job Description invite email for an assignment.
 */
function sendInstructorJobDescriptionInvite(assignmentId) {
  assertAdmin_();
  const aid = String(assignmentId || '').trim();
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Assignment_ID || '').trim() === aid;
  });
  if (!asg) throw new Error('Assignment not found: ' + aid);
  if (!String(asg.Instructor_Email || '').trim()) {
    throw new Error('Add an Instructor Email on this row and click Save before sending a Job Description invite.');
  }
  const res = sendInstructorJobDescriptionInviteForRow_(asg, { skipIfAlreadySent: false, trigger: 'WORKBENCH_MANUAL' });
  if (!res.sent && res.reason) {
    throw new Error(res.reason);
  }
  return res;
}

function getJobDescriptionData(token) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Job_Desc_Token || '').trim() === tok;
  });
  if (!asg) throw new Error('Job Description link not found.');

  const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
  const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
  const admin = isAdminEmail_(email);
  const existing = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS).find(function (j) {
    return String(j.Assignment_ID) === String(asg.Assignment_ID);
  }) || null;
  const effectiveJdStatus = (existing && existing.Status) || asg.Job_Desc_Status || 'INSTRUCTOR_PENDING';
  const roleInfo = resolveJobDescriptionViewerRole_(email, instrEmail, taEmail, effectiveJdStatus, admin);

  if (!roleInfo.canActAsInstructor && !roleInfo.canActAsTa) {
    throw new Error('This Job Description form is restricted to the course instructor (' + instrEmail + ') and assigned TA (' + taEmail + ').');
  }

  return {
    viewerEmail: email,
    role: roleInfo.role,
    canActAsInstructor: roleInfo.canActAsInstructor,
    canActAsTa: roleInfo.canActAsTa,
    isAdmin: admin,
    dutyList: DUTY_LIST_,
    assignment: {
      assignmentId: asg.Assignment_ID,
      cycleId: asg.Cycle_ID,
      quarter: asg.Quarter,
      courseCode: asg.Course_Code,
      meetingSchedule: asg.Meeting_Schedule,
      instructorName: asg.Instructor_Name,
      instructorEmail: instrEmail,
      taName: asg.TA_Name,
      taEmail: taEmail,
      contractStartDate: asg.Contract_Start_Date,
      jobDescStatus: effectiveJdStatus
    },
    existing: existing
  };
}

function submitInstructorJobDescription(token, payload) {
  const email = assertUwUser_();
  const checkedPayload = Object.assign({ meetingCadence: '' }, payload || {});
  const err = validateJobDescriptionDraft_(checkedPayload);
  if (err) throw new Error(err);

  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Job_Desc_Token || '').trim() === String(token || '').trim();
  });
  if (!asg) throw new Error('Assignment not found for this token.');
  const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
  if (email !== instrEmail && !isAdminEmail_(email)) {
    throw new Error('Only the course instructor (' + instrEmail + ') or GPC can submit the instructor draft.');
  }

  const now = new Date().toISOString();
  const jdTab = getTab_(CONFIG.TABS.JOB_DESCRIPTIONS);
  const jdHeaders = SHEET_SCHEMAS_.Job_Descriptions;
  const existing = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS).find(function (j) {
    return String(j.Assignment_ID) === String(asg.Assignment_ID);
  });

  const jdId = existing ? existing.Job_Desc_ID : ('JD-' + asg.Assignment_ID);
  const rec = {
    Job_Desc_ID: jdId,
    Assignment_ID: asg.Assignment_ID,
    Cycle_ID: asg.Cycle_ID,
    Quarter: asg.Quarter,
    Course_Code: asg.Course_Code,
    Instructor_Email: instrEmail,
    TA_Email: String(asg.TA_Email || '').trim().toLowerCase(),
    Status: 'TA_REVIEW_PENDING',
    Token: token,
    Duties_JSON: JSON.stringify(payload.selectedDuties),
    Weekly_Hours: Number(payload.weeklyHours),
    Meeting_Cadence: String(payload.meetingCadence || '').trim(),
    Expectations_Text: String(payload.expectationsText || '').trim(),
    Feedback_Plan_Text: String(payload.feedbackPlanText || '').trim(),
    Instructor_Signed_At: now,
    TA_Signed_At: '',
    TA_Notes: '',
    PDF_File_ID: '',
    PDF_URL: ''
  };

  if (existing) {
    jdTab.getRange(existing._rowNumber, 1, 1, jdHeaders.length)
      .setValues([jdHeaders.map(function (h) { return rec[h] !== undefined ? rec[h] : ''; })]);
  } else {
    appendTabObject_(CONFIG.TABS.JOB_DESCRIPTIONS, rec);
  }

  asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Job_Desc_Status') + 1).setValue('TA_REVIEW_PENDING');

  // Notify TA to review and countersign
  const appUrl = getAppUrl_();
  const jdUrl = appUrl ? (appUrl + '?view=job-description&token=' + encodeURIComponent(token)) : '';
  const settings = getSettings_();
  if (rec.TA_Email) {
    const jdInvite = renderTaAllocEmail_({
      settings: settings,
      bannerTitle: 'TA JOB DESCRIPTION — READY FOR YOUR SIGNATURE',
      role: 'Teaching Assistant',
      scope: asg.Course_Code + ' (' + asg.Quarter + ') · Start-of-quarter job description (before first day of class)',
      greeting: 'Dear ' + firstNameOf_(asg.TA_Name) + ',',
      before: [
        epara_(eb_(asg.Instructor_Name), et_(' has completed the Teaching Assistant Job Description form for '), eb_(asg.Course_Code + ' (' + asg.Quarter + ')'), et_('.')),
        epara_(et_('Please review the selected duties, estimated weekly hours, expectations for satisfactory performance, and written feedback plan, then add your signature before the first day of class.'))
      ],
      buttons: [{ label: 'Review & Sign TA Job Description', url: jdUrl }],
      after: [
        epara_(et_('Once you sign, a completed PDF copy is archived automatically and emailed to ' + settings.ADVISOR_EMAIL + ', your instructor, and you.'))
      ],
      signInNote: 'Open this link while signed in to Google as ' + rec.TA_Email + '. If you see a sign-in prompt or "this link is for…", try a private browser window.',
      referenceId: jdId
    });
    sendFormattedTaEmail_({
      to: rec.TA_Email,
      subject: settings.EMAIL_PREFIX_ALLOC + ' Review & Sign TA Job Description — ' + asg.Course_Code + ' (' + asg.Quarter + ')',
      body: jdInvite.body,
      htmlBody: jdInvite.htmlBody,
      senderName: jdInvite.senderName,
      replyTo: jdInvite.replyTo,
      templateCode: 'JD-TA-INVITE',
      cycleId: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
      entityId: jdId
    });
  }

  logAudit_('JOB_DESC_INSTRUCTOR_SIGNED', 'Job_Description', jdId, '', 'TA_REVIEW_PENDING', { dutiesCount: payload.selectedDuties.length });
  return { success: true, jobDescId: jdId, status: 'TA_REVIEW_PENDING' };
}

function generateJobDescriptionPdf_(asg, jdRec) {
  const settings = getSettings_();
  const root = settings.ARCHIVE_FOLDER_ID ? DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID) : DriveApp.getRootFolder();
  const fIter = root.getFoldersByName('Job_Descriptions');
  const folder = fIter.hasNext() ? fIter.next() : root.createFolder('Job_Descriptions');

  const safeCourse = String(asg.Course_Code || '').replace(/[^a-zA-Z0-9]/g, '_');
  const safeTa = String(asg.TA_Name || '').replace(/[^a-zA-Z0-9]/g, '_');
  const title = 'TA_Job_Description_' + String(asg.Quarter || '').replace(/\s+/g, '') + '_' + safeCourse + '_' + safeTa;

  const doc = DocumentApp.create(title);
  const body = doc.getBody();
  body.appendParagraph('UW Department of Anthropology — Teaching Assistant Job Description').setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph('Quarter: ' + asg.Quarter + '  |  Course: ' + asg.Course_Code + '  |  Schedule: ' + (asg.Meeting_Schedule || 'TBD'));
  body.appendParagraph('Instructor: ' + asg.Instructor_Name + ' (' + asg.Instructor_Email + ')');
  body.appendParagraph('Teaching Assistant: ' + asg.TA_Name + ' (' + asg.TA_Email + ')');
  body.appendParagraph('Estimated Weekly Hours: ' + jdRec.Weekly_Hours + ' hrs/week  |  Weekly Meetings: ' + (jdRec.Meeting_Cadence || 'As scheduled'));

  body.appendParagraph('Assigned Duties (from 30-item UW Anthropology TA Duty Checklist)').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  let duties = [];
  try { duties = JSON.parse(jdRec.Duties_JSON || '[]'); } catch (e) {}
  duties.forEach(function (d) { body.appendListItem(d); });

  body.appendParagraph('Expectations for Satisfactory Performance').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  body.appendParagraph(jdRec.Expectations_Text || '');

  body.appendParagraph('Written Feedback Plan').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  body.appendParagraph(jdRec.Feedback_Plan_Text || '');

  if (jdRec.TA_Notes) {
    body.appendParagraph('TA Review Notes').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    body.appendParagraph(jdRec.TA_Notes);
  }

  body.appendParagraph('Signatures').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  body.appendParagraph('Instructor signed (' + jdRec.Instructor_Email + '): ' + jdRec.Instructor_Signed_At);
  body.appendParagraph('TA countersigned (' + jdRec.TA_Email + '): ' + jdRec.TA_Signed_At);
  doc.saveAndClose();

  const tempFile = DriveApp.getFileById(doc.getId());
  const pdfBlob = tempFile.getAs('application/pdf').setName(title + '.pdf');
  const pdfFile = folder.createFile(pdfBlob);
  tempFile.setTrashed(true);

  return { fileId: pdfFile.getId(), url: pdfFile.getUrl(), blob: pdfBlob };
}

function submitTaJobDescriptionSignoff(token, taNotes) {
  const email = assertUwUser_();
  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Job_Desc_Token || '').trim() === String(token || '').trim();
  });
  if (!asg) throw new Error('Assignment not found.');

  const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
  if (email !== taEmail && !isAdminEmail_(email)) {
    throw new Error('Only the assigned TA (' + taEmail + ') or GPC can countersign this form.');
  }

  const jdTab = getTab_(CONFIG.TABS.JOB_DESCRIPTIONS);
  const jdHeaders = SHEET_SCHEMAS_.Job_Descriptions;
  const jd = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS).find(function (j) {
    return String(j.Assignment_ID) === String(asg.Assignment_ID);
  });
  if (!jd) throw new Error('Instructor has not submitted the Job Description draft yet.');

  const now = new Date().toISOString();
  jd.TA_Signed_At = now;
  jd.TA_Notes = String(taNotes || '').trim();
  jd.Status = 'COMPLETED';

  const pdf = generateJobDescriptionPdf_(asg, jd);
  jdTab.getRange(jd._rowNumber, jdHeaders.indexOf('Status') + 1).setValue('COMPLETED');
  jdTab.getRange(jd._rowNumber, jdHeaders.indexOf('TA_Signed_At') + 1).setValue(now);
  jdTab.getRange(jd._rowNumber, jdHeaders.indexOf('TA_Notes') + 1).setValue(jd.TA_Notes);
  jdTab.getRange(jd._rowNumber, jdHeaders.indexOf('PDF_File_ID') + 1).setValue(pdf.fileId);
  jdTab.getRange(jd._rowNumber, jdHeaders.indexOf('PDF_URL') + 1).setValue(pdf.url);

  asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Job_Desc_Status') + 1).setValue('COMPLETED');
  asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Job_Desc_PDF_URL') + 1).setValue(pdf.url);

  const settings = getSettings_();
  const recipients = [settings.ADVISOR_EMAIL, asg.Instructor_Email, asg.TA_Email].filter(Boolean).join(',');
  const doneMail = renderTaAllocEmail_({
    settings: settings,
    bannerTitle: 'TA JOB DESCRIPTION COMPLETED & ARCHIVED',
    role: 'Course Instructor, Teaching Assistant & Graduate Student Administrator',
    scope: asg.Course_Code + ' (' + asg.Quarter + ') · Signed start-of-quarter TA Job Description PDF',
    greeting: 'Hello ' + asg.Instructor_Name + ' and ' + asg.TA_Name + ',',
    before: [
      epara_(et_('Both parties have signed the Teaching Assistant Job Description form for '), eb_(asg.Course_Code + ' (' + asg.Quarter + ')'), et_('. The signed PDF is attached to this email and archived in UW Anthropology Drive.')),
      epara_(eb_('Instructor: '), et_(asg.Instructor_Name + ' (' + asg.Instructor_Email + ')')),
      epara_(eb_('Teaching Assistant: '), et_(asg.TA_Name + ' (' + asg.TA_Email + ')'))
    ],
    buttons: [{ label: 'Open Archived Job Description PDF', url: pdf.url }],
    after: [epara_(et_('A copy has been delivered automatically to ' + settings.ADVISOR_EMAIL + '.'))],
    referenceId: jd.Job_Desc_ID
  });
  sendFormattedTaEmail_({
    to: recipients,
    subject: settings.EMAIL_PREFIX_ALLOC + ' Completed TA Job Description — ' + asg.Course_Code + ' (' + asg.Quarter + ')',
    body: doneMail.body,
    htmlBody: doneMail.htmlBody,
    senderName: doneMail.senderName,
    replyTo: doneMail.replyTo,
    attachments: [pdf.blob],
    templateCode: 'JD-COMPLETED',
    cycleId: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
    entityId: jd.Job_Desc_ID
  });

  logAudit_('JOB_DESC_COMPLETED', 'Job_Description', jd.Job_Desc_ID, 'TA_REVIEW_PENDING', 'COMPLETED', { pdfFileId: pdf.fileId });
  return { success: true, status: 'COMPLETED', pdfUrl: pdf.url };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    validateJobDescriptionDraft_,
    resolveJobDescriptionViewerRole_,
    composeInstructorJobDescriptionInviteEmail_
  };
}
