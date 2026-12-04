/**
 * Phase 4: Assignment Notification Emails, Auto-Created Personal Timesheets,
 * and TA Offer Confirm / Decline Workflow
 */

const DECLINE_REASONS_ = [
  'Obtained funding from elsewhere (fellowship, RA, grant, external TA)',
  'Academic leave / fieldwork / not enrolled this quarter',
  'Scheduling conflict with courses or research',
  'Personal or health reasons',
  'Other (please explain)'
];

function firstNameOf_(fullName) {
  const s = String(fullName || '').trim();
  return s ? s.split(/\s+/)[0] : 'there';
}

function quarterDisplayName_(q) {
  const s = String(q || '').trim().toUpperCase();
  const m = s.match(/^(AUT|AU|WIN|WI|SPR|SP|SUM|SU)\s*(\d{2,4})$/);
  if (!m) return String(q || '');
  const names = { AUT: 'Autumn', AU: 'Autumn', WIN: 'Winter', WI: 'Winter', SPR: 'Spring', SP: 'Spring', SUM: 'Summer', SU: 'Summer' };
  const yr = m[2].length === 2 ? '20' + m[2] : m[2];
  return names[m[1]] + ' ' + yr;
}

/**
 * Formats ISO YYYY-MM-DD contract start dates (e.g., '2027-12-16') cleanly as
 * '16 Dec 27' while preserving legacy human-formatted strings (e.g., '16 Dec 26').
 */
function formatContractStartDate_(rawVal) {
  if (!rawVal && rawVal !== 0) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
    const d = rawVal.getUTCDate();
    const m = months[rawVal.getUTCMonth()];
    const y = String(rawVal.getUTCFullYear()).slice(-2);
    return d + ' ' + m + ' ' + y;
  }
  const s = String(rawVal).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (iso) {
    const yr = iso[1].slice(-2);
    const mo = parseInt(iso[2], 10);
    const dy = parseInt(iso[3], 10);
    if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
      return dy + ' ' + months[mo - 1] + ' ' + yr;
    }
  }
  return s;
}

/**
 * Pure email builder for Initial (TA-1) and Change (TA-2) TA assignment emails.
 * Uses renderTaAllocEmail_() for consistent UW Anthropology HTML + plain-text formatting,
 * Graduate Program Coordinator sender identity, CTA buttons, and Privacy Policy footer.
 */
function composeAssignmentEmail_(asg, opts) {
  const settings = opts.settings || CONFIG;
  const isChange = Boolean(opts.isChange);
  const taFirst = firstNameOf_(asg.TA_Name);
  const instrName = String(asg.Instructor_Name || 'your course instructor').trim();
  const qShort = String(asg.Quarter || '').trim();
  const qFull = quarterDisplayName_(qShort);
  const schedPart = asg.Meeting_Schedule ? (asg.Meeting_Schedule + ', ') : '';
  const contractStart = formatContractStartDate_(asg.Contract_Start_Date) || 'the contract start date';
  const timesheetUrl = opts.timesheetUrl || ('https://docs.google.com/spreadsheets/d/' + settings.MASTER_TIMESHEET_ID + '/edit');
  const offerUrl = opts.offerUrl || '';
  const jobDescUrl = opts.jobDescUrl || '';

  const subject = settings.EMAIL_PREFIX_ALLOC + ' ' +
    (isChange ? 'Change to your TA assignment' : 'Your TA assignment') +
    ' for ' + qShort + ' — ' + asg.Course_Code;

  const openingPara = isChange
    ? epara_(
        et_('I am writing to let you know of a change to your TA assignment for '), eb_(qShort),
        et_('. Your assignment is now '), eb_(asg.Course_Code),
        et_(' (' + schedPart + 'the instructor is ' + instrName + ').')
      )
    : epara_(
        et_('I am writing to let you know of your TA assignment for '), eb_(qShort),
        et_('. Your assignment is '), eb_(asg.Course_Code),
        et_(' (' + schedPart + 'the instructor is ' + instrName + ').')
      );

  const buttons = [];
  if (offerUrl) {
    buttons.push({ label: taFirst + ': Confirm or Decline TA Assignment', url: offerUrl });
  }

  const detailsGrid = [
    { label: 'Course', value: asg.Course_Code + (asg.Meeting_Schedule ? ' (' + asg.Meeting_Schedule + ')' : '') },
    { label: 'Quarter', value: qFull + ' (' + qShort + ')' },
    { label: 'Contract Start', value: contractStart },
    { label: 'Instructor', value: instrName + (asg.Instructor_Email ? ' (' + asg.Instructor_Email + ')' : '') },
    { label: 'Weekly Timesheet', value: el_('Open your private weekly TA timesheet', timesheetUrl) }
  ];

  const nextSteps = [
    epara_(
      eb_(instrName + ': '),
      et_('Once ' + taFirst + ' confirms this assignment, you will receive a dedicated email with the link to complete the '),
      jobDescUrl ? el_('Teaching Assistant Job Description form', jobDescUrl) : et_('Teaching Assistant Job Description form'),
      et_(' before the first day of class (contract starts ' + contractStart + '). Once both of you sign, a completed PDF copy is emailed automatically to ' + settings.ADVISOR_EMAIL + ' and to both of you. Please make clear what you expect from your TA, what constitutes satisfactory performance, and how you will provide written feedback.')
    ),
    epara_(
      eb_(taFirst + ': '),
      et_('Update your '),
      el_('private weekly TA timesheet', timesheetUrl),
      et_(' every week of your contract and share it in your weekly meetings with the instructor so workload stays aligned with your appointment.')
    ),
    epara_(
      eb_('Both: '),
      et_('Review '),
      el_('Working Together for Student Success', settings.WORKING_TOGETHER_GUIDE_URL),
      et_(' and the '),
      el_('UW / UAW Local 4121 ASE Contract', settings.UAW_CONTRACT_URL),
      et_(' before the contract begins. For Denny Hall 4th floor loft desk space in ' + qFull + ', contact ' + settings.DESK_EMAIL + '.')
    )
  ];

  const rendered = renderTaAllocEmail_({
    settings: settings,
    bannerTitle: isChange ? 'TA Assignment Change' : 'TA Assignment Offer',
    role: 'Assigned Teaching Assistant (cc: Course Instructor)',
    scope: asg.Course_Code + ' (' + qFull + ') · TA appointment, job description, and weekly timesheet',
    greeting: 'Dear ' + taFirst + ', (cc ' + instrName + ' as instructor),',
    before: [openingPara],
    detailsGrid: detailsGrid,
    buttons: buttons,
    nextSteps: nextSteps,
    after: [
      epara_(
        et_('I hope you both have a satisfying quarter working together. Please reply directly to this email with any questions.')
      )
    ],
    signInNote: 'Open portal links while signed in to Google with your @uw.edu account (' + String(asg.TA_Email || '').trim() + ' / ' + String(asg.Instructor_Email || '').trim() + '). If you see a sign-in prompt or "this link is for…", try a private browser window.',
    referenceId: asg.Assignment_ID || (asg.Course_Code + '-' + qShort)
  });

  return {
    templateCode: isChange ? 'TA-2' : 'TA-1',
    to: String(asg.TA_Email || '').trim(),
    cc: String(asg.Instructor_Email || '').trim(),
    subject: subject,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

/**
 * Auto-creates one private Google Sheet timesheet copy per TA from the
 * master template (`MASTER_TIMESHEET_ID`), giving the TA Edit access and the
 * instructor View access.
 */
function ensurePrivateTimesheetCopy_(asg) {
  if (asg.Timesheet_File_ID && asg.Timesheet_URL) {
    return { fileId: asg.Timesheet_File_ID, url: asg.Timesheet_URL };
  }
  const settings = getSettings_();
  const root = settings.ARCHIVE_FOLDER_ID ? DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID) : DriveApp.getRootFolder();
  const tsRootIter = root.getFoldersByName('TA_Timesheets');
  const tsRoot = tsRootIter.hasNext() ? tsRootIter.next() : root.createFolder('TA_Timesheets');
  const qName = String(asg.Quarter || 'Term').replace(/[^a-zA-Z0-9_-]/g, '_');
  const qIter = tsRoot.getFoldersByName(qName);
  const qFolder = qIter.hasNext() ? qIter.next() : tsRoot.createFolder(qName);

  const safeCourse = String(asg.Course_Code || 'Course').replace(/[^a-zA-Z0-9]/g, '');
  const safeTa = String(asg.TA_Name || 'TA').replace(/[^a-zA-Z0-9_-]/g, '_');
  const copyName = 'TA_Timesheet_' + qName + '_' + safeCourse + '_' + safeTa;

  const masterFile = DriveApp.getFileById(settings.MASTER_TIMESHEET_ID);
  const copyFile = masterFile.makeCopy(copyName, qFolder);

  // Skip Drive sharing notifications when Dry-Run Safe-Mode is active
  const safeMode = typeof resolveSafeModeActive_ === 'function'
    ? resolveSafeModeActive_(settings, asg.Cycle_ID || settings.ACTIVE_CYCLE_ID)
    : false;
  if (!safeMode) {
    if (asg.TA_Email) {
      try { copyFile.addEditor(String(asg.TA_Email).trim()); } catch (e) {}
    }
    if (asg.Instructor_Email) {
      try { copyFile.addViewer(String(asg.Instructor_Email).trim()); } catch (e) {}
    }
  }

  return { fileId: copyFile.getId(), url: copyFile.getUrl(), sharedSkippedSafeMode: safeMode };
}

function sendAssignmentEmail(payload) {
  const actor = assertAdmin_();
  const assignmentId = String(payload.assignmentId || '').trim();
  const isChange = Boolean(payload.isChange);
  const tab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const headers = SHEET_SCHEMAS_.Assignments;
  const rows = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const asg = rows.find(function (r) { return String(r.Assignment_ID) === assignmentId; });
  if (!asg) throw new Error('Assignment not found: ' + assignmentId);
  if (!asg.TA_Email) throw new Error('TA email is required before sending an assignment email.');

  const settings = getSettings_();
  const ts = ensurePrivateTimesheetCopy_(asg);
  const offerToken = asg.Offer_Token || Utilities.getUuid();
  const jdToken = asg.Job_Desc_Token || Utilities.getUuid();
  const appUrl = getAppUrl_();
  const offerUrl = appUrl ? (appUrl + '?view=offer&token=' + encodeURIComponent(offerToken)) : '';
  const jobDescUrl = appUrl ? (appUrl + '?view=job-description&token=' + encodeURIComponent(jdToken)) : '';

  const msg = composeAssignmentEmail_(asg, {
    settings: settings,
    isChange: isChange,
    timesheetUrl: ts.url,
    offerUrl: offerUrl,
    jobDescUrl: ''
  });

  const delivered = sendFormattedTaEmail_({
    to: msg.to,
    cc: msg.cc,
    subject: msg.subject,
    body: msg.body,
    htmlBody: msg.htmlBody,
    senderName: msg.senderName,
    replyTo: msg.replyTo
  });

  const now = new Date().toISOString();
  const newStatus = isChange ? 'CHANGE_SENT' : 'OFFER_SENT';
  const updates = {
    Assignment_Status: newStatus,
    Offer_Token: offerToken,
    Timesheet_File_ID: ts.fileId,
    Timesheet_URL: ts.url,
    Job_Desc_Status: asg.Job_Desc_Status || 'INSTRUCTOR_PENDING',
    Job_Desc_Token: jdToken,
    Last_Email_Type: msg.templateCode,
    Last_Email_Sent_At: now,
    Updated_At: now,
    Updated_By: actor
  };
  Object.keys(updates).forEach(function (k) {
    tab.getRange(asg._rowNumber, headers.indexOf(k) + 1).setValue(updates[k]);
  });

  // Record in Offers_History ledger
  const offerId = 'OFR-' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);
  appendTabObject_(CONFIG.TABS.OFFERS_HISTORY, {
    Offer_ID: offerId,
    Assignment_ID: assignmentId,
    Cycle_ID: asg.Cycle_ID,
    Quarter: asg.Quarter,
    Course_Code: asg.Course_Code,
    Student_Email: String(asg.TA_Email).trim().toLowerCase(),
    Student_Name: asg.TA_Name,
    Instructor_Email: asg.Instructor_Email,
    Offer_Type: isChange ? 'CHANGE' : 'INITIAL',
    Offered_At: now,
    Offered_By: actor,
    Response_Status: 'PENDING',
    Responded_At: '',
    Student_Note: '',
    GPC_Notes: asg.GPC_Notes || ''
  });

  appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
    Timestamp: now,
    Template_Code: msg.templateCode,
    To_Email: delivered.to,
    CC_Email: delivered.cc || '',
    Subject: delivered.subject,
    Cycle_ID: asg.Cycle_ID,
    Entity_ID: assignmentId,
    Status: delivered.redirected ? 'SENT_SAFE_MODE' : 'SENT',
    Error_Message: ''
  });

  logAudit_('SEND_ASSIGNMENT_EMAIL', 'Assignment', assignmentId, asg.Assignment_Status, newStatus, {
    offerId: offerId, timesheetFileId: ts.fileId, deliveredTo: delivered.to, redirected: Boolean(delivered.redirected)
  });

  return {
    success: true,
    to: delivered.to,
    cc: delivered.cc || '',
    intendedTo: msg.to,
    intendedCc: msg.cc,
    redirected: Boolean(delivered.redirected),
    offerId: offerId,
    timesheetUrl: ts.url,
    status: newStatus
  };
}

/**
 * Pure planner for batch TA assignment email sends (Wave E Q9).
 * Deduplicates assignmentIds, infers Initial (TA-1) vs Change (TA-2), and separates
 * ready rows from invalid rows (missing row or missing TA_Email).
 */
function planBatchEmailSend_(assignments, requestedItems) {
  const byId = {};
  (assignments || []).forEach(function (a) {
    const id = String(a.Assignment_ID || '').trim();
    if (id) byId[id] = a;
  });

  const seen = {};
  const ready = [];
  const invalid = [];

  (requestedItems || []).forEach(function (item) {
    const assignmentId = String(typeof item === 'string' ? item : (item && (item.assignmentId || item.Assignment_ID)) || '').trim();
    if (!assignmentId || seen[assignmentId]) return;
    seen[assignmentId] = true;

    const asg = byId[assignmentId];
    if (!asg) {
      invalid.push({ assignmentId: assignmentId, reason: 'Assignment not found' });
      return;
    }
    const taEmail = String(asg.TA_Email || '').trim();
    if (!taEmail) {
      invalid.push({ assignmentId: assignmentId, courseCode: asg.Course_Code || '', quarter: asg.Quarter || '', reason: 'TA email is missing' });
      return;
    }
    const st = String(asg.Assignment_Status || '').toUpperCase().trim();
    const isChange = (item && typeof item === 'object' && item.isChange !== undefined)
      ? Boolean(item.isChange)
      : (st === 'CHANGE_PENDING' || st === 'CHANGE_SENT');

    ready.push({
      assignmentId: assignmentId,
      isChange: isChange,
      templateCode: isChange ? 'TA-2' : 'TA-1',
      to: taEmail,
      cc: String(asg.Instructor_Email || '').trim(),
      taName: String(asg.TA_Name || '').trim(),
      courseCode: String(asg.Course_Code || '').trim(),
      quarter: String(asg.Quarter || '').trim()
    });
  });

  return { ready: ready, invalid: invalid };
}

/**
 * Admin-gated batch assignment email sender wrapping sendAssignmentEmail() per item.
 * Inherits Safe Mode email redirects, CC stripping, and Drive timesheet sharing locks.
 */
function sendAssignmentEmailsBatch(items) {
  const actor = assertAdmin_();
  const settings = getSettings_();
  let cycleObj = null;
  if (typeof getActiveCycleRow_ === 'function') {
    try { cycleObj = getActiveCycleRow_(); } catch (e) {}
  }
  const safeModeActive = typeof resolveSafeModeActive_ === 'function'
    ? resolveSafeModeActive_(settings, cycleObj || settings.ACTIVE_CYCLE_ID)
    : false;

  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const plan = planBatchEmailSend_(assignments, items);

  const results = [];
  let sent = 0;
  let failed = 0;

  plan.invalid.forEach(function (bad) {
    failed++;
    results.push({ assignmentId: bad.assignmentId, ok: false, error: bad.reason });
  });

  plan.ready.forEach(function (entry) {
    try {
      const r = sendAssignmentEmail({ assignmentId: entry.assignmentId, isChange: entry.isChange });
      sent++;
      results.push({
        assignmentId: entry.assignmentId,
        ok: true,
        templateCode: entry.templateCode,
        to: r.to,
        cc: r.cc,
        status: r.status,
        timesheetUrl: r.timesheetUrl
      });
    } catch (err) {
      failed++;
      results.push({
        assignmentId: entry.assignmentId,
        ok: false,
        templateCode: entry.templateCode,
        error: err.message || String(err)
      });
    }
  });

  logAudit_('SEND_ASSIGNMENT_EMAILS_BATCH', 'Assignments', 'batch', '', sent + ' sent, ' + failed + ' failed', {
    actor: actor,
    safeModeActive: safeModeActive,
    requestedCount: (items || []).length
  });

  return {
    sent: sent,
    failed: failed,
    safeModeActive: safeModeActive,
    results: results
  };
}

function getOfferViewData(token) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Offer_Token || '').trim() === tok;
  });
  if (!asg) throw new Error('Assignment offer link not found or expired.');
  const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
  if (email !== taEmail && !isAdminEmail_(email)) {
    throw new Error('This offer link belongs to ' + taEmail + '. You are signed in as ' + email + '.');
  }
  return {
    viewerEmail: email,
    assignmentId: asg.Assignment_ID,
    cycleId: asg.Cycle_ID,
    quarter: asg.Quarter,
    courseCode: asg.Course_Code,
    meetingSchedule: asg.Meeting_Schedule,
    instructorName: asg.Instructor_Name,
    instructorEmail: asg.Instructor_Email,
    taName: asg.TA_Name,
    contractStartDate: asg.Contract_Start_Date,
    status: asg.Assignment_Status,
    timesheetUrl: asg.Timesheet_URL
  };
}

/**
 * Pure validation helper for TA offer responses (structured decline reason capture).
 */
function validateDeclinePayload_(decision, declineReason, studentNote) {
  const dec = String(decision || '').toUpperCase().trim();
  const reason = String(declineReason || '').trim();
  const note = String(studentNote || '').trim();
  if (dec !== 'ACCEPTED' && dec !== 'DECLINED') {
    return { ok: false, error: 'Decision must be ACCEPTED or DECLINED.' };
  }
  if (dec === 'ACCEPTED') {
    return { ok: true, declineReason: '', studentNote: note, isExternalFunding: false };
  }
  if (!reason) {
    return { ok: false, error: 'Please select a reason for declining this TA assignment.' };
  }
  const isExternalFunding = /funding from elsewhere/i.test(reason);
  const isOther = /^other\b/i.test(reason);
  if ((isExternalFunding || isOther) && note.length < 3) {
    return {
      ok: false,
      error: isExternalFunding
        ? 'Please provide brief details about your external funding source and covered quarters.'
        : 'Please explain your reason for declining in the details box.'
    };
  }
  return { ok: true, declineReason: reason, studentNote: note, isExternalFunding: isExternalFunding };
}

/**
 * Pure builder for the GPC alert email sent when a TA declines an assignment offer.
 */
function composeDeclineAlertEmail_(asg, opts) {
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const taEmail = String(o.taEmail || asg.TA_Email || '').trim().toLowerCase();
  const declineReason = String(o.declineReason || '').trim() || '(not specified)';
  const studentNote = String(o.studentNote || '').trim() || '(none provided)';
  const isExternalFunding = /funding from elsewhere/i.test(declineReason);
  const workbenchUrl = o.workbenchUrl || (typeof getAppUrl_ === 'function' ? (getAppUrl_() + '?view=workbench') : '');

  const afterParas = [
    epara_(et_('Open the Allocation Workbench to assign a replacement and verify guaranteed-funding coverage.'))
  ];
  if (isExternalFunding) {
    afterParas.unshift(
      epara_(
        eb_('External funding noted: '),
        et_('Review and update Funding_Exception_Note in the Allocation Workbench so guaranteed-funding coverage reflects this exception.')
      )
    );
  }

  const rendered = renderTaAllocEmail_({
    settings: settings,
    bannerTitle: 'TA Offer Declined — Action Needed',
    role: 'Graduate Program Coordinator',
    scope: asg.Course_Code + ' (' + asg.Quarter + ') · Replacement and funding guardrail review',
    greeting: 'Hello ' + firstNameOf_(settings.GPC_NAME || 'Ben') + ',',
    before: [
      epara_(eb_(asg.TA_Name), et_(' (' + taEmail + ') declined the TA assignment offer for '), eb_(asg.Course_Code + ' (' + asg.Quarter + ')'), et_('.'))
    ],
    detailsGrid: [
      { label: 'Decline Reason', value: declineReason },
      { label: 'Details / Note', value: studentNote },
      { label: 'Guaranteed Quarter', value: asg.Guaranteed_Funding_Quarter || 'No' }
    ],
    buttons: workbenchUrl ? [{ label: 'Open Allocation Workbench', url: workbenchUrl }] : [],
    after: afterParas,
    referenceId: asg.Assignment_ID
  });

  return {
    to: settings.GPC_EMAIL,
    subject: settings.EMAIL_PREFIX_ALLOC + ' TA Offer Declined — ' + asg.Course_Code + ' (' + asg.Quarter + ')',
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

function respondToTaOffer(token, decision, studentNote, declineReason) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  const dec = String(decision || '').toUpperCase().trim();
  const check = validateDeclinePayload_(dec, declineReason, studentNote);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Offer_Token || '').trim() === tok;
  });
  if (!asg) throw new Error('Assignment offer not found.');
  const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
  if (email !== taEmail && !isAdminEmail_(email)) {
    throw new Error('Only the assigned TA (' + taEmail + ') or GPC can respond to this offer.');
  }

  const now = new Date().toISOString();
  asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Assignment_Status') + 1).setValue(dec);
  asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Updated_At') + 1).setValue(now);
  asgTab.getRange(asg._rowNumber, asgHeaders.indexOf('Updated_By') + 1).setValue(email);

  // Update most recent matching Offers_History row
  const offTab = getTab_(CONFIG.TABS.OFFERS_HISTORY);
  const offHeaders = SHEET_SCHEMAS_.Offers_History;
  const offers = readTabObjects_(CONFIG.TABS.OFFERS_HISTORY).filter(function (o) {
    return String(o.Assignment_ID) === String(asg.Assignment_ID) &&
      String(o.Student_Email || '').trim().toLowerCase() === taEmail;
  });
  if (offers.length) {
    const latest = offers[offers.length - 1];
    offTab.getRange(latest._rowNumber, offHeaders.indexOf('Response_Status') + 1).setValue(dec);
    offTab.getRange(latest._rowNumber, offHeaders.indexOf('Responded_At') + 1).setValue(now);
    offTab.getRange(latest._rowNumber, offHeaders.indexOf('Student_Note') + 1).setValue(check.studentNote);
    const reasonCol = offHeaders.indexOf('Decline_Reason');
    if (reasonCol !== -1) {
      offTab.getRange(latest._rowNumber, reasonCol + 1).setValue(check.declineReason);
    }
  }

  // Automatically email the course instructor to complete the TA Job Description when the TA accepts
  let instructorJdInviteSent = false;
  if (dec === 'ACCEPTED' && typeof sendInstructorJobDescriptionInviteForRow_ === 'function') {
    try {
      const jdRes = sendInstructorJobDescriptionInviteForRow_(asg, { skipIfAlreadySent: true, trigger: 'TA_ACCEPTED' });
      instructorJdInviteSent = Boolean(jdRes && jdRes.sent);
    } catch (e) {}
  }

  // Notify GPC immediately if a TA declines so funding guardrails and backfill happen promptly
  if (dec === 'DECLINED') {
    const settings = getSettings_();
    try {
      const alertMail = composeDeclineAlertEmail_(asg, {
        settings: settings,
        taEmail: taEmail,
        declineReason: check.declineReason,
        studentNote: check.studentNote,
        workbenchUrl: getAppUrl_() + '?view=workbench'
      });
      sendFormattedTaEmail_({
        to: alertMail.to,
        subject: alertMail.subject,
        body: alertMail.body,
        htmlBody: alertMail.htmlBody,
        senderName: alertMail.senderName,
        replyTo: alertMail.replyTo
      });
    } catch (e) {}
  }

  logAudit_('TA_OFFER_' + dec, 'Assignment', asg.Assignment_ID, asg.Assignment_Status, dec, {
    declineReason: check.declineReason,
    note: check.studentNote,
    instructorJdInviteSent: instructorJdInviteSent
  });
  return { success: true, status: dec, declineReason: check.declineReason, instructorJdInviteSent: instructorJdInviteSent, respondedAt: now };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DECLINE_REASONS_,
    firstNameOf_,
    quarterDisplayName_,
    formatContractStartDate_,
    validateDeclinePayload_,
    composeDeclineAlertEmail_,
    composeAssignmentEmail_,
    planBatchEmailSend_
  };
}
