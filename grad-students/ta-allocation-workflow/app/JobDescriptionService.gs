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
 * Pure helper (Wave L11): locate the active `Job_Descriptions` row for an assignment.
 * - Matches `Assignment_ID` and ignores `SUPERSEDED` rows.
 * - Verifies `TA_Email` and `Instructor_Email` match when both sides are non-empty.
 * - Ignores stale `COMPLETED` rows whenever `asg.Job_Desc_Status` is `NOT_SENT` or `INSTRUCTOR_PENDING`.
 * - Returns the latest matching row (last match), or null if none match.
 */
function findActiveJobDescriptionRow_(jdRows, asg) {
  if (!asg || !Array.isArray(jdRows) || !jdRows.length) return null;
  const targetAid = String(asg.Assignment_ID || '').trim();
  if (!targetAid) return null;
  const asgTa = String(asg.TA_Email || '').trim().toLowerCase();
  const asgInstr = String(asg.Instructor_Email || '').trim().toLowerCase();
  const asgJdSt = String(asg.Job_Desc_Status || '').trim().toUpperCase();
  const ignoreStaleCompleted = (!asgJdSt || asgJdSt === 'NOT_SENT' || asgJdSt === 'AWAITING_TA_ACCEPT' || asgJdSt === 'INSTRUCTOR_PENDING');

  const matches = jdRows.filter(function (j) {
    if (!j) return false;
    if (String(j.Assignment_ID || '').trim() !== targetAid) return false;
    const rowSt = String(j.Status || '').trim().toUpperCase();
    if (rowSt === 'SUPERSEDED') return false;
    if (ignoreStaleCompleted && rowSt === 'COMPLETED') return false;
    const rowTa = String(j.TA_Email || '').trim().toLowerCase();
    const rowInstr = String(j.Instructor_Email || '').trim().toLowerCase();
    if (asgTa && rowTa && rowTa !== asgTa) return false;
    if (asgInstr && rowInstr && rowInstr !== asgInstr) return false;
    return true;
  });

  return matches.length ? matches[matches.length - 1] : null;
}

function supersedeJobDescriptionRowsForAssignment_(assignmentId) {
  const aid = String(assignmentId || '').trim();
  if (!aid) return 0;
  const jdTab = getTab_(CONFIG.TABS.JOB_DESCRIPTIONS);
  const jdHeaders = SHEET_SCHEMAS_.Job_Descriptions;
  const stCol = jdHeaders.indexOf('Status') + 1;
  if (stCol < 1) return 0;
  let count = 0;
  readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS).forEach(function (j) {
    if (String(j.Assignment_ID || '').trim() !== aid) return;
    if (String(j.Status || '').trim().toUpperCase() === 'SUPERSEDED') return;
    jdTab.getRange(j._rowNumber, stCol).setValue('SUPERSEDED');
    count++;
  });
  return count;
}

/**
 * Pure email builder for the dedicated Instructor Job Description invite email
 * sent automatically when a TA accepts an offer (or manually from the Workbench).
 * Plain inline-linked prose (zero tables, zero buttons, zero pre-salutation header).
 */
function composeInstructorJobDescriptionInviteEmail_(asg, opts) {
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const profName = typeof formatProfessorName_ === 'function'
    ? formatProfessorName_(asg.Instructor_Name, '')
    : String(asg.Instructor_Name || '').trim();
  const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
  const taName = String(asg.TA_Name || 'your assigned TA').trim();
  const taFirstRaw = typeof taExtractFirstName_ === 'function'
    ? taExtractFirstName_(asg.TA_Name, asg.Preferred_First)
    : (typeof firstNameOf_ === 'function' ? firstNameOf_(taName) : '');
  const taFirst = taFirstRaw || 'your TA';
  const qShort = String(asg.Quarter || '').trim();
  const qFull = typeof quarterDisplayName_ === 'function' ? quarterDisplayName_(qShort) : qShort;
  const contractStart = typeof formatContractStartDate_ === 'function'
    ? (formatContractStartDate_(asg.Contract_Start_Date) || 'the contract start date')
    : (String(asg.Contract_Start_Date || '').trim() || 'the contract start date');
  const jdUrl = o.jdUrl || '';

  const beforeParas = [
    epara_(
      eb_(taName),
      et_(' has confirmed their TA assignment for '),
      eb_(asg.Course_Code + ' (' + qFull + ')'),
      et_('.')
    ),
    epara_(
      et_('Please complete the '),
      jdUrl ? el_('Teaching Assistant Job Description form', jdUrl) : et_('Teaching Assistant Job Description form'),
      et_(' before the first day of class (contract starts ' + contractStart + '). After you complete this, a copy will be sent to ' + taFirst + ' for review and signature.')
    )
  ];

  const afterParas = [
    epara_(
      et_('Once both of you sign, a completed PDF copy will be archived in UW Anthropology Drive and emailed automatically to ' + settings.ADVISOR_EMAIL + ', you, and ' + taFirst + '.')
    )
  ];

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: profName ? ('Dear ' + profName + ',') : 'Hello,',
    before: beforeParas,
    after: afterParas,
    closing: 'With thanks,',
    signInNote: 'Open this link while signed in to Google as ' + instrEmail + '. If you see a sign-in prompt or "this link is for…", try a private browser window.',
    includeFacultyHubLink: true,
    referenceId: asg.Assignment_ID || (asg.Course_Code + '-' + qShort)
  });

  const subjectPrefix = String(o.subjectPrefix || '');
  return {
    templateCode: 'JD-INSTRUCTOR-INVITE',
    to: instrEmail,
    subject: subjectPrefix + settings.EMAIL_PREFIX_ALLOC + ' Action Needed: Complete TA Job Description — ' + asg.Course_Code + ' (' + (qFull || qShort) + ')',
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
    return { sent: false, skipped: true, reason: 'Instructor email is missing on this assignment.' };
  }
  const curJdStatus = String(asg.Job_Desc_Status || '').trim().toUpperCase();
  if (curJdStatus === 'COMPLETED') {
    return { sent: false, skipped: true, reason: 'Job Description is already completed.' };
  }
  if (o.skipIfAlreadySent && (curJdStatus === 'INSTRUCTOR_PENDING' || curJdStatus === 'TA_REVIEW_PENDING')) {
    const jdStatusLbl = typeof uwShellStatusLabels_ === 'function' ? (uwShellStatusLabels_()[curJdStatus] || curJdStatus) : curJdStatus;
    return { sent: false, skipped: true, reason: 'Job Description invite already sent (' + jdStatusLbl + ').' };
  }

  // Wave L11: when sending a fresh invite for NOT_SENT/AWAITING_TA_ACCEPT/INSTRUCTOR_PENDING, supersede any orphaned old JD rows
  if (!curJdStatus || curJdStatus === 'NOT_SENT' || curJdStatus === 'AWAITING_TA_ACCEPT' || curJdStatus === 'INSTRUCTOR_PENDING') {
    supersedeJobDescriptionRowsForAssignment_(asg.Assignment_ID);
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
    cycle: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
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

/**
 * Wave AV Part 4 (item 24): Zero-extra-read lookup of the instructor's most recent completed
 * Job Description for the same course. Strictly copies duties, hours, cadence, expectations,
 * and feedback plan — NEVER copies prior TA names, emails, notes, or signatures.
 */
function findPriorCompletedCourseJd_(allJdRows, courseCode, instrEmail, excludeAssignmentId) {
  const normCourse = String(courseCode || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const normInstr = String(instrEmail || '').trim().toLowerCase();
  const exclAid = String(excludeAssignmentId || '').trim();
  if (!normCourse || !normInstr || !Array.isArray(allJdRows)) return null;

  const matches = allJdRows.filter(function (j) {
    if (!j) return false;
    if (String(j.Status || '').trim().toUpperCase() !== 'COMPLETED') return false;
    if (String(j.Course_Code || '').trim().toUpperCase().replace(/\s+/g, ' ') !== normCourse) return false;
    if (String(j.Instructor_Email || '').trim().toLowerCase() !== normInstr) return false;
    if (exclAid && String(j.Assignment_ID || '').trim() === exclAid) return false;
    return true;
  });
  if (!matches.length) return null;

  matches.sort(function (a, b) {
    const ta = String(a.Instructor_Signed_At || a.TA_Signed_At || '');
    const tb = String(b.Instructor_Signed_At || b.TA_Signed_At || '');
    return ta.localeCompare(tb);
  });
  const latest = matches[matches.length - 1];
  let duties = [];
  try {
    const parsed = JSON.parse(latest.Duties_JSON || '[]');
    if (Array.isArray(parsed)) duties = parsed.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  } catch (e) {}
  return {
    quarter: String(latest.Quarter || '').trim(),
    cycleId: String(latest.Cycle_ID || '').trim(),
    duties: duties,
    weeklyHours: Number(latest.Weekly_Hours || 20) || 20,
    meetingCadence: String(latest.Meeting_Cadence || '').trim(),
    expectationsText: String(latest.Expectations_Text || '').trim(),
    feedbackPlanText: String(latest.Feedback_Plan_Text || '').trim()
  };
}

function getJobDescriptionData(token) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  if (!tok) {
    throw new Error('Job Description link is missing or invalid.');
  }
  const allAssignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const allJdRows = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS);

  let asg = allAssignments.find(function (r) {
    return String(r.Job_Desc_Token || '').trim() === tok;
  }) || null;
  let existing = asg ? findActiveJobDescriptionRow_(allJdRows, asg) : null;

  // Wave AC8 fallback: if token is not on Assignments, search Job_Descriptions directly
  if (!asg && tok) {
    const tokenMatches = allJdRows.filter(function (j) {
      return j && String(j.Token || '').trim() === tok;
    });
    const nonSuperseded = tokenMatches.filter(function (j) {
      return String(j.Status || '').trim().toUpperCase() !== 'SUPERSEDED';
    });
    const jdMatch = nonSuperseded.length
      ? nonSuperseded[nonSuperseded.length - 1]
      : (tokenMatches.length ? tokenMatches[tokenMatches.length - 1] : null);
    if (jdMatch) {
      const linkedAid = String(jdMatch.Assignment_ID || '').trim();
      const linkedAsg = linkedAid
        ? allAssignments.find(function (r) { return String(r.Assignment_ID || '').trim() === linkedAid; })
        : null;
      asg = linkedAsg || {
        Assignment_ID: linkedAid || jdMatch.Job_Desc_ID || '',
        Cycle_ID: jdMatch.Cycle_ID || '',
        Quarter: jdMatch.Quarter || '',
        Course_Code: jdMatch.Course_Code || '',
        Meeting_Schedule: '',
        Instructor_Name: jdMatch.Instructor_Email || 'Instructor',
        Instructor_Email: jdMatch.Instructor_Email || '',
        TA_Name: jdMatch.TA_Email || 'Teaching Assistant',
        TA_Email: jdMatch.TA_Email || '',
        Contract_Start_Date: '',
        Job_Desc_Status: jdMatch.Status || 'INSTRUCTOR_PENDING'
      };
      existing = jdMatch;
    }
  }

  if (!asg) {
    throw new Error('Job Description link not found. Ask the Graduate Program Coordinator to send a fresh Job Description invite from the Workbench.');
  }

  const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
  const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
  const admin = isAdminEmail_(email);
  const effectiveJdStatus = (existing && existing.Status) || asg.Job_Desc_Status || 'INSTRUCTOR_PENDING';
  const roleInfo = resolveJobDescriptionViewerRole_(email, instrEmail, taEmail, effectiveJdStatus, admin);

  if (!roleInfo.canActAsInstructor && !roleInfo.canActAsTa) {
    throw new Error('Access denied: you are not authorized to access this Job Description form.');
  }

  const jdDeadline = typeof computeJdDeadlineInfo_ === 'function'
    ? computeJdDeadlineInfo_(asg.Quarter, asg.Contract_Start_Date)
    : { iso: '', firstDayOfClass: '', contractStartDate: String(asg.Contract_Start_Date || ''), label: 'Before first day of class' };
  const priorCourseJd = (roleInfo.canActAsInstructor && String(effectiveJdStatus || '').toUpperCase() !== 'COMPLETED')
    ? findPriorCompletedCourseJd_(allJdRows, asg.Course_Code, instrEmail, asg.Assignment_ID)
    : null;
  return {
    viewerEmail: email,
    role: roleInfo.role,
    canActAsInstructor: roleInfo.canActAsInstructor,
    canActAsTa: roleInfo.canActAsTa,
    isAdmin: admin,
    // Wave AP9: a staff member has opened a link that belongs to the instructor or the TA.
    staffActingAsInstructor: Boolean(admin && email !== instrEmail),
    staffActingAsTa: Boolean(admin && email !== taEmail),
    launchUrl: admin ? (getAppUrl_() + '?view=launch') : '',
    deadline: jdDeadline,
    dutyList: DUTY_LIST_,
    priorCourseJd: priorCourseJd,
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

function getJobDescriptionByToken(token) {
  const tok = String(token || '').trim();
  if (!tok) {
    throw new Error('Job Description link is missing or invalid.');
  }
  return getJobDescriptionData(tok);
}

function submitInstructorJobDescription(token, payload) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  if (!tok) {
    throw new Error('Job Description link is missing or invalid.');
  }
  const checkedPayload = Object.assign({ meetingCadence: '' }, payload || {});
  const err = validateJobDescriptionDraft_(checkedPayload);
  if (err) throw new Error(err);

  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another Job Description update is in progress. Please retry in a few seconds.');
  }
  try {
    const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
      return String(r.Job_Desc_Token || '').trim() === tok;
    });
    if (!asg) throw new Error('Assignment not found for this Job Description link.');
    const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
    if (email !== instrEmail && !isAdminEmail_(email)) {
      throw new Error('Access denied: you are not authorized to submit this instructor Job Description.');
    }
    // Wave AP9: staff signing for the instructor confirm it first; the actor is the signed-in account.
    const actingAsStaff = Boolean(email !== instrEmail && isAdminEmail_(email));
    if (actingAsStaff && checkedPayload.confirmedActingAsStaff !== true) {
      throw new Error('Please confirm that you are acting as staff on behalf of ' + String(asg.Instructor_Name || instrEmail).trim() + '.');
    }

    const now = new Date().toISOString();
    const jdTab = getTab_(CONFIG.TABS.JOB_DESCRIPTIONS);
    const jdHeaders = SHEET_SCHEMAS_.Job_Descriptions;
    const existing = findActiveJobDescriptionRow_(readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS), asg);
    // Wave AW Part 2 (SEC-17): Reject edits to already-COMPLETED signed Job Descriptions.
    const existingJdStatus = String((existing && existing.Status) || asg.Job_Desc_Status || '').trim().toUpperCase();
    if (existingJdStatus === 'COMPLETED') {
      throw new Error('This Job Description has already been completed and signed by both parties. Contact the Graduate Program Coordinator if an amendment is needed.');
    }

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
      Token: tok,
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

    // Notify TA to review and countersign (plain prose with inline link)
    const appUrl = getAppUrl_();
    const jdUrl = appUrl ? (appUrl + '?view=job-description&token=' + encodeURIComponent(tok)) : '';
    const settings = getSettings_();
    const profName = typeof formatProfessorName_ === 'function'
      ? formatProfessorName_(asg.Instructor_Name, 'your course instructor')
      : String(asg.Instructor_Name || 'your course instructor').trim();
    if (rec.TA_Email) {
      const qFullTa = typeof quarterDisplayName_ === 'function' ? (quarterDisplayName_(asg.Quarter) || asg.Quarter) : asg.Quarter;
      const taGreeting = typeof taFormatGreeting_ === 'function'
        ? taFormatGreeting_(asg.TA_Name, asg.Preferred_First)
        : (firstNameOf_(asg.TA_Name) ? ('Dear ' + firstNameOf_(asg.TA_Name) + ',') : 'Hello,');
      const jdInvite = renderTaAllocEmail_({
        settings: settings,
        greeting: taGreeting,
        before: [
          epara_(eb_(profName), et_(' has completed the Teaching Assistant Job Description form for '), eb_(asg.Course_Code + ' (' + qFullTa + ')'), et_('.')),
          epara_(
            et_('Please '),
            jdUrl ? el_('review and sign the Teaching Assistant Job Description form', jdUrl) : et_('review and sign the Teaching Assistant Job Description form'),
            et_(' before the first day of class, confirming the selected duties, estimated weekly hours, expectations for satisfactory performance, and written feedback plan.')
          )
        ],
        after: [
          epara_(et_('Once you sign, a completed PDF copy is archived automatically and emailed to ' + settings.ADVISOR_EMAIL + ', ' + profName + ', and you.'))
        ],
        signInNote: 'Open this link while signed in to Google as ' + rec.TA_Email + '. If you see a sign-in prompt or "this link is for…", try a private browser window.',
        referenceId: jdId
      });
      sendFormattedTaEmail_({
        to: rec.TA_Email,
        subject: settings.EMAIL_PREFIX_ALLOC + ' Review & Sign TA Job Description — ' + asg.Course_Code + ' (' + qFullTa + ')',
        body: jdInvite.body,
        htmlBody: jdInvite.htmlBody,
        senderName: jdInvite.senderName,
        replyTo: jdInvite.replyTo,
        templateCode: 'JD-TA-INVITE',
        cycle: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
        cycleId: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
        entityId: jdId
      });
    }

    logAudit_('JOB_DESC_INSTRUCTOR_SIGNED', 'Job_Description', jdId, '', 'TA_REVIEW_PENDING', {
      dutiesCount: payload.selectedDuties.length,
      actor: email,
      actedAsStaff: actingAsStaff,
      onBehalfOf: actingAsStaff ? instrEmail : ''
    });
    return { success: true, jobDescId: jdId, status: 'TA_REVIEW_PENDING' };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Wave AU Part 1: Server-side draft autosave for Instructor Job Description form.
 * Saves INSTRUCTOR_DRAFT without sending any email to the TA or requiring signature/complete fields.
 */
function saveInstructorJobDescriptionDraft(token, payload) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  if (!tok) throw new Error('Job Description link is missing or invalid.');
  const p = payload || {};
  const lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(15000);
  try {
    const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
      return String(r.Job_Desc_Token || '').trim() === tok;
    });
    if (!asg) throw new Error('Job Description link not found.');
    const instrEmail = String(asg.Instructor_Email || '').trim().toLowerCase();
    const admin = isAdminEmail_(email);
    if (email !== instrEmail && !admin) {
      throw new Error('Only the course instructor or staff can save a Job Description draft.');
    }
    const existing = findActiveJobDescriptionRow_(readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS), asg);
    const curSt = String((existing && existing.Status) || asg.Job_Desc_Status || 'INSTRUCTOR_PENDING').trim().toUpperCase();
    if (curSt === 'COMPLETED' || curSt === 'TA_REVIEW_PENDING' || curSt === 'AWAITING_TA_ACCEPT') {
      return { ok: false, skipped: true, reason: 'Already submitted for TA review.' };
    }
    const nowIso = new Date().toISOString();
    const jdId = (existing && existing.Job_Desc_ID) || ('JD-' + asg.Assignment_ID + '-' + Date.now());
    const jdTab = getTab_(CONFIG.TABS.JOB_DESCRIPTIONS);
    const jdHeaders = SHEET_SCHEMAS_.Job_Descriptions;
    const dutiesArr = Array.isArray(p.selectedDuties) ? p.selectedDuties : [];
    const rec = {
      Job_Desc_ID: jdId,
      Assignment_ID: asg.Assignment_ID,
      Cycle_ID: asg.Cycle_ID,
      Quarter: asg.Quarter,
      Course_Code: asg.Course_Code,
      Instructor_Email: instrEmail,
      TA_Email: String(asg.TA_Email || '').trim().toLowerCase(),
      Token: tok,
      Status: 'INSTRUCTOR_DRAFT',
      Selected_Duties_JSON: JSON.stringify(dutiesArr),
      Other_Duty_Text: String(p.otherDutyText || '').trim(),
      Estimated_Weekly_Hours: String(p.estimatedWeeklyHours || '').trim(),
      Additional_Expectations: String(p.additionalExpectations || '').trim(),
      Feedback_Plan: String(p.feedbackPlan || '').trim(),
      Instructor_Signed_At: (existing && existing.Instructor_Signed_At) || '',
      Instructor_Signed_Name: (existing && existing.Instructor_Signed_Name) || '',
      TA_Signed_At: (existing && existing.TA_Signed_At) || '',
      TA_Signed_Name: (existing && existing.TA_Signed_Name) || '',
      TA_Notes: (existing && existing.TA_Notes) || '',
      PDF_File_ID: (existing && existing.PDF_File_ID) || '',
      PDF_URL: (existing && existing.PDF_URL) || '',
      Updated_At: nowIso
    };
    if (existing) {
      jdTab.getRange(existing._rowNumber, 1, 1, jdHeaders.length)
        .setValues([jdHeaders.map(function (h) { return rec[h] !== undefined ? rec[h] : ''; })]);
    } else {
      appendTabObject_(CONFIG.TABS.JOB_DESCRIPTIONS, rec);
    }
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    return { ok: true, jobDescId: jdId, status: 'INSTRUCTOR_DRAFT', savedAt: nowIso };
  } finally {
    if (lock) lock.releaseLock();
  }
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
  try {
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
    if (typeof uwSetDriveFilePrivate_ === 'function') uwSetDriveFilePrivate_(pdfFile);
    return { fileId: pdfFile.getId(), url: pdfFile.getUrl(), blob: pdfBlob };
  } finally {
    if (typeof uwScrubAndTrashTempDoc_ === 'function') uwScrubAndTrashTempDoc_(doc.getId());
    else { try { DriveApp.getFileById(doc.getId()).setTrashed(true); } catch (_) {} }
  }
}

function submitTaJobDescriptionSignoff(token, taNotes, confirmedActingAsStaff) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  if (!tok) {
    throw new Error('Job Description link is missing or invalid.');
  }

  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another Job Description update is in progress. Please retry in a few seconds.');
  }
  try {
    const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
      return String(r.Job_Desc_Token || '').trim() === tok;
    });
    if (!asg) throw new Error('Assignment not found.');

    const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
    if (email !== taEmail && !isAdminEmail_(email)) {
      throw new Error('Access denied: you are not authorized to countersign this Job Description.');
    }
    // Wave AP9: staff countersigning for the TA confirm it first; the actor is the signed-in account.
    const actingAsStaff = Boolean(email !== taEmail && isAdminEmail_(email));
    if (actingAsStaff && confirmedActingAsStaff !== true) {
      throw new Error('Please confirm that you are acting as staff on behalf of ' + String(asg.TA_Name || taEmail).trim() + '.');
    }

    const jdTab = getTab_(CONFIG.TABS.JOB_DESCRIPTIONS);
    const jdHeaders = SHEET_SCHEMAS_.Job_Descriptions;
    const jd = findActiveJobDescriptionRow_(readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS), asg);
    if (!jd) throw new Error('Instructor has not submitted the Job Description draft yet.');
    // Wave AW Part 2 (SEC-17): Require TA_REVIEW_PENDING for TA countersignature (blocks COMPLETED replays).
    const jdStatusNow = String(jd.Status || '').trim().toUpperCase();
    if (jdStatusNow !== 'TA_REVIEW_PENDING') {
      throw new Error('This Job Description cannot be countersigned in its current state (' + (jdStatusNow || 'UNKNOWN') + ').');
    }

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
    const profName = typeof formatProfessorName_ === 'function'
      ? formatProfessorName_(asg.Instructor_Name, 'Instructor')
      : String(asg.Instructor_Name || 'Instructor').trim();
    const taFirst = typeof taExtractFirstName_ === 'function'
      ? taExtractFirstName_(asg.TA_Name, asg.Preferred_First)
      : (typeof firstNameOf_ === 'function' ? firstNameOf_(asg.TA_Name) : '');
    const recipients = [settings.ADVISOR_EMAIL, asg.Instructor_Email, asg.TA_Email].filter(Boolean).join(',');
    const doneGreeting = profName && profName !== 'Instructor'
      ? ('Dear ' + profName + (taFirst ? (' and ' + taFirst) : '') + ',')
      : (taFirst ? ('Dear ' + taFirst + ',') : 'Hello,');
    const qFullDone = typeof quarterDisplayName_ === 'function' ? (quarterDisplayName_(asg.Quarter) || asg.Quarter) : asg.Quarter;
    const doneMail = renderTaAllocEmail_({
      settings: settings,
      greeting: doneGreeting,
      before: [
        epara_(
          et_('You\'re all set for the first day of class — both of you have signed the Teaching Assistant Job Description form for '),
          eb_(asg.Course_Code + ' (' + qFullDone + ')'),
          et_('. The signed PDF is attached to this email, and you can also '),
          pdf.url ? el_('open the archived Job Description PDF', pdf.url) : et_('view the archived Job Description PDF'),
          et_(' in UW Anthropology Drive.')
        ),
        epara_(et_('Instructor: ' + profName + ' (' + asg.Instructor_Email + '). Teaching Assistant: ' + asg.TA_Name + ' (' + asg.TA_Email + ').'))
      ],
      after: [epara_(et_('A copy has been delivered automatically to ' + settings.ADVISOR_EMAIL + '.'))],
      includeStudentProfileLink: true,
      referenceId: jd.Job_Desc_ID
    });
    sendFormattedTaEmail_({
      to: recipients,
      subject: settings.EMAIL_PREFIX_ALLOC + ' Completed TA Job Description — ' + asg.Course_Code + ' (' + qFullDone + ')',
      body: doneMail.body,
      htmlBody: doneMail.htmlBody,
      senderName: doneMail.senderName,
      replyTo: doneMail.replyTo,
      attachments: [pdf.blob],
      templateCode: 'JD-COMPLETED',
      cycle: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
      cycleId: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
      entityId: jd.Job_Desc_ID
    });

    logAudit_('JOB_DESC_COMPLETED', 'Job_Description', jd.Job_Desc_ID, 'TA_REVIEW_PENDING', 'COMPLETED', {
      pdfFileId: pdf.fileId,
      actor: email,
      actedAsStaff: actingAsStaff,
      onBehalfOf: actingAsStaff ? taEmail : ''
    });
    return { success: true, status: 'COMPLETED', pdfUrl: pdf.url };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Admin-only endpoint (Wave L11): supersede active `Job_Descriptions` rows for an
 * assignment token and reopen the form in `INSTRUCTOR_PENDING` state.
 */
function resetJobDescriptionForAssignment(token) {
  const actor = assertAdmin_();
  const tok = String(token || '').trim();
  if (!tok) {
    throw new Error('Job Description link is missing or invalid.');
  }
  const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const asgHeaders = SHEET_SCHEMAS_.Assignments;
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Job_Desc_Token || '').trim() === tok;
  });
  if (!asg) throw new Error('Assignment not found for this Job Description link.');

  const prevStatus = String(asg.Job_Desc_Status || '').trim();
  const supersededCount = supersedeJobDescriptionRowsForAssignment_(asg.Assignment_ID);

  const stCol = asgHeaders.indexOf('Job_Desc_Status') + 1;
  const pdfCol = asgHeaders.indexOf('Job_Desc_PDF_URL') + 1;
  if (stCol > 0) asgTab.getRange(asg._rowNumber, stCol).setValue('INSTRUCTOR_PENDING');
  if (pdfCol > 0) asgTab.getRange(asg._rowNumber, pdfCol).setValue('');

  logAudit_('JOB_DESC_RESET', 'Assignment', asg.Assignment_ID, prevStatus, 'INSTRUCTOR_PENDING', {
    supersededCount: supersededCount,
    actor: actor
  });

  return {
    success: true,
    assignmentId: asg.Assignment_ID,
    supersededCount: supersededCount,
    jobDescStatus: 'INSTRUCTOR_PENDING'
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    validateJobDescriptionDraft_,
    resolveJobDescriptionViewerRole_,
    findActiveJobDescriptionRow_,
    composeInstructorJobDescriptionInviteEmail_,
    getJobDescriptionData,
    getJobDescriptionByToken,
    saveInstructorJobDescriptionDraft,
    submitInstructorJobDescription,
    submitTaJobDescriptionSignoff
  };
}
