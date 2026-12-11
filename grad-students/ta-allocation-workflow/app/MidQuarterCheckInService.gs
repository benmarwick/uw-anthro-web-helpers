/**
 * Wave S: Native Mid-Quarter TA Check-In Workflow
 *
 * Replaces the external Google Form ("Anthropology Department Mid-Quarter TA Check-In")
 * with a native UW-authenticated check-in page (?view=mid-quarter-checkin), automated
 * tokenized invites, private weekly Google Sheet timesheet confirmation or file upload,
 * and GPC review notes synced directly to the Launch, Allocation Workbench,
 * and Unified Student TA Profile.
 */

function mq_normEmail_(v) {
  return String(v || '').trim().toLowerCase();
}

function mq_quarterRank_(q) {
  const s = String(q || '').trim().toUpperCase();
  const yrMatch = s.match(/(\d{2,4})$/);
  const yr = yrMatch ? (yrMatch[1].length === 2 ? (2000 + parseInt(yrMatch[1], 10)) : parseInt(yrMatch[1], 10)) : 9999;
  let ord = 9;
  if (/^(AU|AUT|FALL|FA)/.test(s)) ord = 1;
  else if (/^(WI|WIN)/.test(s)) ord = 2;
  else if (/^(SP|SPR)/.test(s)) ord = 3;
  else if (/^(SU|SUM)/.test(s)) ord = 4;
  return yr * 10 + ord;
}

function mq_quarterMatchesFilter_(quarterVal, filterVal) {
  const f = String(filterVal || '').trim().toUpperCase();
  if (!f || f === 'ALL') return true;
  const q = String(quarterVal || '').trim().toUpperCase();
  if (!q) return false;
  if (q === f) return true;
  function normQ(raw) {
    const m = String(raw || '').trim().toUpperCase().match(/^(AUTUMN|AUT|AU|FALL|FA|WINTER|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(\d{2,4})?$/);
    if (!m) return String(raw || '').trim().toUpperCase();
    const p = m[1];
    let code = p;
    if (p.indexOf('AU') === 0 || p.indexOf('FA') === 0) code = 'AU';
    else if (p.indexOf('WI') === 0) code = 'WI';
    else if (p.indexOf('SP') === 0) code = 'SP';
    else if (p.indexOf('SU') === 0) code = 'SU';
    const yr = m[2] ? m[2].slice(-2) : '';
    return code + yr;
  }
  const nq = normQ(q);
  const nf = normQ(f);
  if (nq === nf) return true;
  // Allow short season filter like "AU", "WI", "SP" to match "AU26", "WI27", etc.
  if (nf.length === 2 && nq.indexOf(nf) === 0) return true;
  return false;
}

function mq_normalizeStatus_(row) {
  if (!row) return 'NOT_SENT';
  const raw = String(row.Status || '').trim().toUpperCase();
  if (raw === 'REVIEWED') return 'REVIEWED';
  if (raw === 'SUBMITTED' || String(row.Submitted_At || '').trim()) return 'SUBMITTED';
  if (raw === 'INVITED' || String(row.Invited_At || '').trim() || String(row.Token || '').trim()) return 'INVITED';
  return 'NOT_SENT';
}

function mq_statusPriority_(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'REVIEWED') return 4;
  if (s === 'SUBMITTED') return 3;
  if (s === 'INVITED') return 2;
  return 1;
}

function mq_isEligibleAssignment_(asg) {
  if (!asg) return false;
  const st = String(asg.Assignment_Status || asg.Status || '').trim().toUpperCase();
  if (st === 'DECLINED' || st === 'CANCELLED' || st === 'CANCELED') return false;
  const hasTa = Boolean(mq_normEmail_(asg.TA_Email) || String(asg.TA_Name || '').trim());
  return hasTa;
}

function mq_isInvitableAssignment_(asg) {
  if (!mq_isEligibleAssignment_(asg)) return false;
  const st = String(asg.Assignment_Status || asg.Status || '').trim().toUpperCase();
  if (st === 'PROPOSED' || st === 'READY_TO_NOTIFY') return false;
  return mq_normEmail_(asg.TA_Email) !== '';
}

function mq_fallbackMatchKey_(cycleId, quarter, courseCode, taEmail) {
  return [
    String(cycleId || '').trim().toLowerCase(),
    String(quarter || '').trim().toUpperCase(),
    String(courseCode || '').replace(/\s+/g, ' ').trim().toUpperCase(),
    mq_normEmail_(taEmail)
  ].join('|');
}

function mq_buildCheckInUrl_(appUrl, token) {
  const base = String(appUrl || '').replace(/\/+$/, '');
  const tok = String(token || '').trim();
  if (!base || !tok) return '';
  return base + '?view=mid-quarter-checkin&token=' + encodeURIComponent(tok);
}

/**
 * Pure helper: merges active/accepted/completed (non-declined, assigned TA) assignments
 * with Mid_Quarter_CheckIns rows (also retaining any submitted/reviewed check-in whose
 * assignment was later removed), returning sorted canonical summary rows.
 */
function buildMidQuarterSummaryRows_(assignments, checkIns, appUrl) {
  const asgList = Array.isArray(assignments) ? assignments : [];
  const ciList = Array.isArray(checkIns) ? checkIns : [];
  const baseUrl = String(appUrl || '').replace(/\/+$/, '');

  const ciByAid = {};
  const ciByFallback = {};

  function pickBetterCheckIn(existing, candidate) {
    if (!existing) return candidate;
    const pNew = mq_statusPriority_(mq_normalizeStatus_(candidate));
    const pOld = mq_statusPriority_(mq_normalizeStatus_(existing));
    if (pNew !== pOld) return pNew > pOld ? candidate : existing;
    const tNew = String(candidate.Submitted_At || candidate.Invited_At || '');
    const tOld = String(existing.Submitted_At || existing.Invited_At || '');
    return tNew >= tOld ? candidate : existing;
  }

  ciList.forEach(function (ci) {
    if (!ci) return;
    const aid = String(ci.Assignment_ID || '').trim();
    if (aid) {
      ciByAid[aid] = pickBetterCheckIn(ciByAid[aid], ci);
    }
    const fKey = mq_fallbackMatchKey_(ci.Cycle_ID, ci.Quarter, ci.Course_Code, ci.TA_Email);
    if (fKey) {
      ciByFallback[fKey] = pickBetterCheckIn(ciByFallback[fKey], ci);
    }
  });

  const matchedCheckInIds = {};
  const rows = [];

  asgList.forEach(function (asg) {
    if (!mq_isEligibleAssignment_(asg)) return;
    const aid = String(asg.Assignment_ID || '').trim();
    const fKey = mq_fallbackMatchKey_(asg.Cycle_ID, asg.Quarter, asg.Course_Code, asg.TA_Email);
    const ci = (aid && ciByAid[aid]) || ciByFallback[fKey] || null;
    if (ci) {
      const cidKey = String(ci.CheckIn_ID || ci.Token || aid || fKey);
      matchedCheckInIds[cidKey] = true;
    }
    const status = mq_normalizeStatus_(ci);
    const token = ci ? String(ci.Token || '').trim() : '';
    const assignmentTimesheetUrl = String(asg.Timesheet_URL || '').trim();
    const timesheetUrl = ci && String(ci.Timesheet_URL || '').trim()
      ? String(ci.Timesheet_URL || '').trim()
      : '';

    rows.push({
      checkInId: ci ? String(ci.CheckIn_ID || '').trim() : '',
      assignmentId: aid,
      cycleId: String(asg.Cycle_ID || (ci && ci.Cycle_ID) || '').trim(),
      quarter: String(asg.Quarter || (ci && ci.Quarter) || '').trim(),
      courseCode: String(asg.Course_Code || (ci && ci.Course_Code) || '').trim(),
      taEmail: mq_normEmail_(asg.TA_Email || (ci && ci.TA_Email)),
      taName: String(asg.TA_Name || (ci && ci.TA_Name) || '').trim(),
      instructorName: String(asg.Instructor_Name || (ci && ci.Instructor_Name) || '').trim(),
      status: status,
      invitedAt: ci ? String(ci.Invited_At || '').trim() : '',
      submittedAt: ci ? String(ci.Submitted_At || '').trim() : '',
      goingWell: ci ? String(ci.Going_Well || '').trim() : '',
      couldBeImproved: ci ? String(ci.Could_Be_Improved || '').trim() : '',
      timesheetFileId: ci ? String(ci.Timesheet_File_ID || '').trim() : '',
      timesheetUrl: timesheetUrl,
      timesheetSource: ci ? String(ci.Timesheet_Source || '').trim() : '',
      assignmentTimesheetUrl: assignmentTimesheetUrl,
      gpcReviewedBy: ci ? String(ci.GPC_Reviewed_By || '').trim() : '',
      gpcReviewedAt: ci ? String(ci.GPC_Reviewed_At || '').trim() : '',
      gpcNotes: ci ? String(ci.GPC_Notes || '').trim() : '',
      wantsGpcCheckIn: Boolean(ci && String(ci.Wants_GPC_CheckIn || '').trim().toUpperCase() === 'YES'),
      token: token,
      checkInUrl: mq_buildCheckInUrl_(baseUrl, token)
    });
  });

  // Retain any submitted or reviewed check-in whose assignment was later removed
  ciList.forEach(function (ci) {
    if (!ci) return;
    const aid = String(ci.Assignment_ID || '').trim();
    const fKey = mq_fallbackMatchKey_(ci.Cycle_ID, ci.Quarter, ci.Course_Code, ci.TA_Email);
    const cidKey = String(ci.CheckIn_ID || ci.Token || aid || fKey);
    if (matchedCheckInIds[cidKey]) return;
    const status = mq_normalizeStatus_(ci);
    if (status !== 'SUBMITTED' && status !== 'REVIEWED') return;
    matchedCheckInIds[cidKey] = true;
    const token = String(ci.Token || '').trim();
    rows.push({
      checkInId: String(ci.CheckIn_ID || '').trim(),
      assignmentId: aid,
      cycleId: String(ci.Cycle_ID || '').trim(),
      quarter: String(ci.Quarter || '').trim(),
      courseCode: String(ci.Course_Code || '').trim(),
      taEmail: mq_normEmail_(ci.TA_Email),
      taName: String(ci.TA_Name || '').trim(),
      instructorName: String(ci.Instructor_Name || '').trim(),
      status: status,
      invitedAt: String(ci.Invited_At || '').trim(),
      submittedAt: String(ci.Submitted_At || '').trim(),
      goingWell: String(ci.Going_Well || '').trim(),
      couldBeImproved: String(ci.Could_Be_Improved || '').trim(),
      timesheetFileId: String(ci.Timesheet_File_ID || '').trim(),
      timesheetUrl: String(ci.Timesheet_URL || '').trim(),
      timesheetSource: String(ci.Timesheet_Source || '').trim(),
      assignmentTimesheetUrl: '',
      gpcReviewedBy: String(ci.GPC_Reviewed_By || '').trim(),
      gpcReviewedAt: String(ci.GPC_Reviewed_At || '').trim(),
      gpcNotes: String(ci.GPC_Notes || '').trim(),
      wantsGpcCheckIn: String(ci.Wants_GPC_CheckIn || '').trim().toUpperCase() === 'YES',
      token: token,
      checkInUrl: mq_buildCheckInUrl_(baseUrl, token)
    });
  });

  rows.sort(function (a, b) {
    const qDiff = mq_quarterRank_(a.quarter) - mq_quarterRank_(b.quarter);
    if (qDiff !== 0) return qDiff;
    const cDiff = String(a.courseCode || '').localeCompare(String(b.courseCode || ''));
    if (cDiff !== 0) return cDiff;
    return String(a.taName || a.taEmail || '').localeCompare(String(b.taName || b.taEmail || ''));
  });

  return rows;
}

/**
 * Pure default editable invite template builder (Wave T2).
 * Uses dynamic settings.GPC_NAME and settings.GPC_EMAIL (never hardcoded).
 */
function buildDefaultMidQuarterInviteTemplate_(settings) {
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const prefix = String(s.EMAIL_PREFIX_ALLOC || '[TA Allocation]').trim();
  const gpcName = String(s.GPC_NAME || 'Graduate Program Coordinator').trim();
  const gpcEmail = mq_normEmail_(s.GPC_EMAIL);
  const gpcContact = gpcEmail ? (gpcName + ', ' + gpcEmail) : gpcName;

  return {
    subjectTemplate: prefix + ' Mid-Quarter TA Check-In — {{COURSE_CODE}} ({{QUARTER}})',
    bodyTemplate: [
      'Now that we are midway through {{QUARTER}}, please take 3–5 minutes to complete the confidential Mid-Quarter TA Check-In form for {{COURSE_CODE}} ({{QUARTER}}): {{CHECKIN_URL}}',
      '',
      'The check-in asks what is going well, what could be improved, and asks for your weekly hours timesheet so far this quarter (to protect your UAW Local 4121 20-hour/week boundary and catch any workload pressure early — never to micromanage you).',
      '',
      'If your hours are up to date in your linked Google Sheet weekly TA timesheet ({{TIMESHEET_URL}}), you can check the confirmation box on the form instead of uploading a separate file.',
      '',
      'Your responses are strictly confidential. Only I (' + gpcContact + '), as Graduate Program Coordinator, and the Graduate Program Advisor see them — your course instructor never sees what you write without your explicit permission. If you need a few extra days or want to talk privately anytime, just reply to this email.'
    ].join('\n')
  };
}

function mq_substituteTemplate_(rawText, vars) {
  let out = String(rawText == null ? '' : rawText);
  const v = vars || {};
  out = out.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, function (match, key) {
    if (Object.prototype.hasOwnProperty.call(v, key)) {
      return String(v[key] == null ? '' : v[key]);
    }
    return match;
  });
  // Clean empty parentheses if an optional placeholder such as {{TIMESHEET_URL}} resolved blank
  out = out.replace(/\s*\(\s*\)/g, '');
  return out;
}

function mq_buildLinkedParagraph_(paraText, checkInUrl, timesheetUrl) {
  const cleanText = String(paraText || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanText) return null;
  const urlRe = /https?:\/\/[^\s<>)"']+/g;
  const parts = [];
  let lastIdx = 0;
  let m;
  while ((m = urlRe.exec(cleanText)) !== null) {
    if (m.index > lastIdx) {
      parts.push(et_(cleanText.slice(lastIdx, m.index)));
    }
    let url = m[0];
    let trailing = '';
    while (url.length && /[.,;:!?)]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    let label = url;
    if (checkInUrl && url === checkInUrl) {
      label = 'Mid-Quarter TA Check-In form';
    } else if (timesheetUrl && url === timesheetUrl) {
      label = 'linked Google Sheet weekly TA timesheet';
    }
    parts.push(el_(label, url));
    if (trailing) parts.push(et_(trailing));
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < cleanText.length) {
    parts.push(et_(cleanText.slice(lastIdx)));
  }
  return parts.length ? epara_.apply(null, parts) : null;
}

/**
 * Pure email builder for the Mid-Quarter TA Check-In invite email.
 * Plain inline-linked prose starting directly at Dear <FirstName>, using dynamic
 * settings.GPC_NAME and settings.GPC_EMAIL. Supports optional customSubject and customBody
 * with {{COURSE_CODE}}, {{QUARTER}}, {{CHECKIN_URL}}, {{TIMESHEET_URL}}, etc. (Wave T2).
 */
function composeMidQuarterCheckInInviteEmail_(asg, opts) {
  const o = opts || {};
  const settings = o.settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const taEmail = mq_normEmail_(asg && asg.TA_Email);
  const taName = String((asg && asg.TA_Name) || '').trim();
  const taPref = String((asg && (asg.Preferred_First || asg.preferredFirst)) || '').trim();
  const taFirst = typeof taExtractFirstName_ === 'function'
    ? taExtractFirstName_(taName, taPref)
    : (typeof firstNameOf_ === 'function' ? firstNameOf_(taName, taPref) : '');
  const courseCode = String((asg && asg.Course_Code) || 'your course').trim();
  const qShort = String((asg && asg.Quarter) || '').trim();
  const qFull = typeof quarterDisplayName_ === 'function' ? quarterDisplayName_(qShort) : qShort;
  const checkInUrl = String(o.checkInUrl || '').trim();
  const timesheetUrl = String(o.timesheetUrl || (asg && asg.Timesheet_URL) || '').trim();
  const gpcName = String(settings.GPC_NAME || 'Graduate Program Coordinator').trim();
  const gpcEmail = mq_normEmail_(settings.GPC_EMAIL);
  const prefix = String(settings.EMAIL_PREFIX_ALLOC || '[TA Allocation]').trim();
  const greeting = typeof taFormatGreeting_ === 'function'
    ? taFormatGreeting_(taName, taPref)
    : (taFirst ? ('Dear ' + taFirst + ',') : 'Hello,');

  const vars = {
    TA_FIRST_NAME: taFirst,
    TA_NAME: taName || taFirst,
    COURSE_CODE: courseCode,
    QUARTER: qFull || qShort,
    QUARTER_SHORT: qShort,
    CHECKIN_URL: checkInUrl,
    TIMESHEET_URL: timesheetUrl,
    GPC_NAME: gpcName,
    GPC_EMAIL: gpcEmail
  };

  const rawCustomSubject = String(o.customSubject || '').trim();
  const rawCustomBody = String(o.customBody || '').trim();
  const resolvedSubject = rawCustomSubject
    ? mq_substituteTemplate_(rawCustomSubject, vars).trim()
    : (prefix + ' Mid-Quarter TA Check-In — ' + courseCode + ((qFull || qShort) ? (' (' + (qFull || qShort) + ')') : ''));

  if (typeof renderTaAllocEmail_ === 'function' && typeof epara_ === 'function') {
    let beforeParas = [];
    let afterParas = [];

    if (rawCustomBody) {
      const substitutedBody = mq_substituteTemplate_(rawCustomBody, vars);
      const rawParas = substitutedBody.split(/\r?\n\s*\r?\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
      rawParas.forEach(function (paraText) {
        const built = mq_buildLinkedParagraph_(paraText, checkInUrl, timesheetUrl);
        if (built) beforeParas.push(built);
      });
      if (checkInUrl && substitutedBody.indexOf(checkInUrl) === -1) {
        afterParas.push(
          epara_(
            et_('Complete your check-in online here: '),
            el_('Mid-Quarter TA Check-In form', checkInUrl),
            et_('.')
          )
        );
      }
    } else {
      beforeParas = [
        epara_(
          et_('Now that we are midway through ' + (qFull || 'the quarter') + ', please take a few minutes to complete the '),
          checkInUrl ? el_('Mid-Quarter TA Check-In form', checkInUrl) : et_('Mid-Quarter TA Check-In form'),
          et_(' for '),
          eb_(courseCode + (qFull ? ' (' + qFull + ')' : '')),
          et_('.')
        ),
        epara_(
          et_('The check-in asks what is going well, what could be improved, and asks for your weekly hours timesheet so far this quarter. ')
        )
      ];

      if (timesheetUrl) {
        beforeParas.push(
          epara_(
            et_('If your hours are up to date in your '),
            el_('linked Google Sheet weekly TA timesheet', timesheetUrl),
            et_(', you can simply check the confirmation box on the form instead of uploading a separate file.')
          )
        );
      }

      afterParas = [
        epara_(
          et_('Your responses are confidential. Only I (' + gpcName + ', ' + gpcEmail + '), as Graduate Program Coordinator, and the Graduate Program Advisor see them, so we can support you during the quarter.')
        )
      ];
    }

    const rendered = renderTaAllocEmail_({
      settings: settings,
      greeting: greeting,
      before: beforeParas,
      after: afterParas,
      signInNote: 'Open this link while signed in to Google as ' + taEmail + '. If you see a sign-in prompt, try a private browser window.',
      referenceId: (asg && asg.Assignment_ID) || ('MQ-' + courseCode + '-' + qShort)
    });

    return {
      templateCode: 'MQ-CHECKIN-INVITE',
      to: taEmail,
      subject: resolvedSubject,
      body: rendered.body,
      htmlBody: rendered.htmlBody,
      senderName: rendered.senderName,
      replyTo: rendered.replyTo
    };
  }

  // Standalone fallback when EmailRenderer.gs is not loaded in an isolated unit test
  let bodyLines;
  if (rawCustomBody) {
    const subBody = mq_substituteTemplate_(rawCustomBody, vars);
    bodyLines = [greeting, '', subBody];
    if (checkInUrl && subBody.indexOf(checkInUrl) === -1) {
      bodyLines.push('', 'Mid-Quarter TA Check-In form: ' + checkInUrl);
    }
    bodyLines.push('', 'Warmly,', gpcName, 'Graduate Program Coordinator, Department of Anthropology');
  } else {
    bodyLines = [
      greeting,
      '',
      'Please complete your Mid-Quarter TA Check-In for ' + courseCode + (qFull ? (' (' + qFull + ')') : '') + ': ' + checkInUrl,
      '',
      'Your responses are confidential. Only the Graduate Program Coordinator (' + gpcName + ', ' + gpcEmail + ') and the Graduate Program Advisor see them.',
      '',
      'Warmly,',
      gpcName,
      'Graduate Program Coordinator, Department of Anthropology'
    ];
  }
  const plain = bodyLines.join('\n');

  const escHtml = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  return {
    templateCode: 'MQ-CHECKIN-INVITE',
    to: taEmail,
    subject: resolvedSubject,
    body: plain,
    htmlBody: '<p>' + escHtml(plain).replace(/\n/g, '<br>') + '</p>',
    senderName: gpcName + ', Graduate Program Coordinator (UW Anthropology)',
    replyTo: gpcEmail
  };
}

function mq_getHeaderMap_(sh) {
  const lastCol = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  const map = {};
  headers.forEach(function (h, idx) {
    const k = String(h || '').trim();
    if (k) map[k] = idx + 1;
  });
  return map;
}

function mq_writeFieldsByHeader_(sh, rowNumber, headerMap, fields) {
  Object.keys(fields || {}).forEach(function (colName) {
    const colIdx = headerMap[colName];
    if (!colIdx) return;
    const val = fields[colName];
    const clean = val !== undefined && val !== null ? (typeof sanitizeSheetCell_ === 'function' ? sanitizeSheetCell_(val) : val) : '';
    sh.getRange(rowNumber, colIdx).setValue(clean);
  });
}

function mq_readTabSafe_(tabName) {
  try {
    if (!tabName) return [];
    const ss = typeof getMasterSpreadsheet_ === 'function' ? getMasterSpreadsheet_() : null;
    if (ss && typeof ss.getSheetByName === 'function' && !ss.getSheetByName(tabName)) {
      return [];
    }
    return readTabObjects_(tabName);
  } catch (e) {
    return [];
  }
}

function mq_serializeAssignment_(asg) {
  if (!asg) return null;
  return {
    Assignment_ID: String(asg.Assignment_ID || '').trim(),
    Cycle_ID: String(asg.Cycle_ID || '').trim(),
    Quarter: String(asg.Quarter || '').trim(),
    Course_Code: String(asg.Course_Code || '').trim(),
    Instructor_Name: String(asg.Instructor_Name || '').trim(),
    Instructor_Email: mq_normEmail_(asg.Instructor_Email),
    TA_Name: String(asg.TA_Name || '').trim(),
    TA_Email: mq_normEmail_(asg.TA_Email),
    Status: String(asg.Assignment_Status || asg.Status || '').trim(),
    Assignment_Status: String(asg.Assignment_Status || asg.Status || '').trim(),
    Timesheet_File_ID: String(asg.Timesheet_File_ID || '').trim(),
    Timesheet_URL: String(asg.Timesheet_URL || '').trim()
  };
}

function mq_serializeCheckIn_(ci, isAdmin) {
  if (!ci) return null;
  const base = {
    CheckIn_ID: String(ci.CheckIn_ID || '').trim(),
    Assignment_ID: String(ci.Assignment_ID || '').trim(),
    Cycle_ID: String(ci.Cycle_ID || '').trim(),
    Quarter: String(ci.Quarter || '').trim(),
    Course_Code: String(ci.Course_Code || '').trim(),
    TA_Email: mq_normEmail_(ci.TA_Email),
    TA_Name: String(ci.TA_Name || '').trim(),
    Instructor_Name: String(ci.Instructor_Name || '').trim(),
    Status: mq_normalizeStatus_(ci),
    Invited_At: String(ci.Invited_At || '').trim(),
    Submitted_At: String(ci.Submitted_At || '').trim(),
    Going_Well: String(ci.Going_Well || '').trim(),
    Could_Be_Improved: String(ci.Could_Be_Improved || '').trim(),
    Timesheet_File_ID: String(ci.Timesheet_File_ID || '').trim(),
    Timesheet_URL: String(ci.Timesheet_URL || '').trim(),
    Timesheet_Source: String(ci.Timesheet_Source || '').trim(),
    Wants_GPC_CheckIn: String(ci.Wants_GPC_CheckIn || '').trim().toUpperCase() === 'YES' ? 'YES' : ''
  };
  if (isAdmin) {
    base.Token = String(ci.Token || '').trim();
    base.GPC_Reviewed_By = String(ci.GPC_Reviewed_By || '').trim();
    base.GPC_Reviewed_At = String(ci.GPC_Reviewed_At || '').trim();
    base.GPC_Notes = String(ci.GPC_Notes || '').trim();
  }
  return base;
}

/**
 * Loads Mid-Quarter TA Check-In page data for:
 *   (a) tokenized link (?view=mid-quarter-checkin&token=<tok>), authorized strictly
 *       for the named TA or GPC/admin,
 *   (b) direct signed-in TA lookup across their active assignments, or
 *   (c) clean admin preview mode when an admin opens without a token.
 */
function getMidQuarterCheckInPageData(token) {
  const viewerEmail = assertUwUser_();
  const settings = getSettings_();
  const isAdmin = isAdminEmail_(viewerEmail, settings);
  const appUrl = getAppUrl_();
  const cycleId = String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  const gpcName = String(settings.GPC_NAME || CONFIG.GPC_NAME || 'Graduate Program Coordinator').trim();
  const gpcEmail = mq_normEmail_(settings.GPC_EMAIL || CONFIG.GPC_EMAIL);
  const legacyFormUrl = String(settings.MID_QUARTER_FORM_URL || CONFIG.MID_QUARTER_FORM_URL || '').trim();
  const tok = String(token || '').trim();

  const allAssignments = mq_readTabSafe_(CONFIG.TABS.ASSIGNMENTS);
  const allCheckIns = mq_readTabSafe_(CONFIG.TABS.MID_QUARTER_CHECKINS);

  // Wave AP8: a TA's answers go to the TA, the Graduate Program Coordinator and the
  // Graduate Program Advisor. Any other administrator sees that a check-in exists, not its text.
  const canReadResponses = typeof canReadMidQuarterResponses_ === 'function'
    ? canReadMidQuarterResponses_(viewerEmail, settings)
    : false;
  const serializeForViewer = function (ci) {
    const serialized = mq_serializeCheckIn_(ci, isAdmin);
    if (!serialized) return serialized;
    const isOwnCheckIn = mq_normEmail_(ci.TA_Email) === viewerEmail;
    if (isOwnCheckIn || canReadResponses) return serialized;
    serialized.Going_Well = '';
    serialized.Could_Be_Improved = '';
    serialized.Wants_GPC_CheckIn = '';
    if (Object.prototype.hasOwnProperty.call(serialized, 'GPC_Notes')) serialized.GPC_Notes = '';
    serialized.Responses_Withheld = true;
    return serialized;
  };

  const checkInByAid = {};
  allCheckIns.forEach(function (ci) {
    const aid = String(ci.Assignment_ID || '').trim();
    if (aid) checkInByAid[aid] = serializeForViewer(ci);
  });

  // (a) Tokenized mode
  if (tok) {
    const matchedCi = allCheckIns.find(function (ci) {
      return String(ci.Token || '').trim() === tok;
    });
    if (!matchedCi) {
      throw new Error(
        'This Mid-Quarter TA Check-In link is invalid or expired. Please open the check-in page directly while signed in with your @uw.edu account, or contact ' +
        gpcName + ' (' + gpcEmail + ').'
      );
    }
    const namedTa = mq_normEmail_(matchedCi.TA_Email);
    if (!isAdmin && viewerEmail !== namedTa) {
      throw new Error(
        'Access denied: you are not authorized to open this Mid-Quarter TA Check-In link.'
      );
    }

    const aid = String(matchedCi.Assignment_ID || '').trim();
    let matchedAsg = allAssignments.find(function (a) {
      return String(a.Assignment_ID || '').trim() === aid;
    }) || null;

    if (!matchedAsg) {
      matchedAsg = {
        Assignment_ID: aid,
        Cycle_ID: String(matchedCi.Cycle_ID || cycleId).trim(),
        Quarter: String(matchedCi.Quarter || '').trim(),
        Course_Code: String(matchedCi.Course_Code || '').trim(),
        Instructor_Name: String(matchedCi.Instructor_Name || '').trim(),
        Instructor_Email: '',
        TA_Name: String(matchedCi.TA_Name || '').trim(),
        TA_Email: namedTa,
        Status: 'ACTIVE',
        Timesheet_File_ID: '',
        Timesheet_URL: ''
      };
    }

    const taAssignments = allAssignments.filter(function (a) {
      return mq_isEligibleAssignment_(a) && mq_normEmail_(a.TA_Email) === namedTa &&
        String(a.Cycle_ID || '').trim() === String(matchedAsg.Cycle_ID || cycleId).trim();
    });
    const serializedAvail = taAssignments.length
      ? taAssignments.map(mq_serializeAssignment_)
      : [mq_serializeAssignment_(matchedAsg)];

    // FERPA IDOR fix (Wave AH2): strictly scope existingCheckInsByAssignment to this TA's own Assignment_IDs
    const scopedCheckInsMap = {};
    serializedAvail.forEach(function (a) {
      if (a && a.Assignment_ID && checkInByAid[a.Assignment_ID]) {
        scopedCheckInsMap[a.Assignment_ID] = checkInByAid[a.Assignment_ID];
      }
    });
    if (aid && checkInByAid[aid]) {
      scopedCheckInsMap[aid] = checkInByAid[aid];
    }

    const mqDueTok = typeof computeMidQuarterDeadlineIso_ === 'function'
      ? computeMidQuarterDeadlineIso_(matchedAsg.Quarter)
      : { iso: '', label: 'Mid-quarter (Weeks 5–6)' };
    return {
      viewerEmail: viewerEmail,
      isAdmin: isAdmin,
      isAdminPreview: false,
      gpcName: gpcName,
      gpcEmail: gpcEmail,
      appUrl: appUrl,
      cycleId: String(matchedAsg.Cycle_ID || cycleId).trim(),
      deadline: mqDueTok,
      activeAssignment: mq_serializeAssignment_(matchedAsg),
      availableAssignments: serializedAvail,
      existingCheckIn: serializeForViewer(matchedCi),
      existingCheckInsByAssignment: scopedCheckInsMap,
      legacyFormUrl: legacyFormUrl,
      // Wave AP9: a staff member has opened a TA's personal link.
      viewingAsStaff: isAdmin && viewerEmail !== namedTa,
      canReadResponses: canReadResponses || viewerEmail === namedTa,
      participantName: String(matchedAsg.TA_Name || matchedCi.TA_Name || namedTa).trim(),
      launchUrl: isAdmin ? (appUrl + '?view=launch') : ''
    };
  }

  // (b) Direct signed-in TA lookup
  const eligibleAll = allAssignments.filter(mq_isEligibleAssignment_);
  const ownActiveCycle = eligibleAll.filter(function (a) {
    return mq_normEmail_(a.TA_Email) === viewerEmail && String(a.Cycle_ID || '').trim() === cycleId;
  });
  const ownAnyCycle = ownActiveCycle.length
    ? ownActiveCycle
    : eligibleAll.filter(function (a) { return mq_normEmail_(a.TA_Email) === viewerEmail; });

  if (ownAnyCycle.length) {
    ownAnyCycle.sort(function (a, b) {
      return mq_quarterRank_(a.Quarter) - mq_quarterRank_(b.Quarter);
    });
    const serializedOwn = ownAnyCycle.map(mq_serializeAssignment_);
    // Prefer first unsubmitted assignment, else latest
    let chosen = serializedOwn.find(function (a) {
      const ci = checkInByAid[a.Assignment_ID];
      return !ci || (ci.Status !== 'SUBMITTED' && ci.Status !== 'REVIEWED');
    }) || serializedOwn[serializedOwn.length - 1];

    const existingCi = checkInByAid[chosen.Assignment_ID] || null;
    const ownCheckInsMap = {};
    serializedOwn.forEach(function (a) {
      if (checkInByAid[a.Assignment_ID]) ownCheckInsMap[a.Assignment_ID] = checkInByAid[a.Assignment_ID];
    });

    const mqDueDirect = typeof computeMidQuarterDeadlineIso_ === 'function'
      ? computeMidQuarterDeadlineIso_(chosen.Quarter)
      : { iso: '', label: 'Mid-quarter (Weeks 5–6)' };
    return {
      viewerEmail: viewerEmail,
      isAdmin: isAdmin,
      isAdminPreview: false,
      gpcName: gpcName,
      gpcEmail: gpcEmail,
      appUrl: appUrl,
      cycleId: String(chosen.Cycle_ID || cycleId).trim(),
      deadline: mqDueDirect,
      activeAssignment: chosen,
      availableAssignments: serializedOwn,
      existingCheckIn: existingCi,
      existingCheckInsByAssignment: ownCheckInsMap,
      legacyFormUrl: legacyFormUrl
    };
  }

  // (c) Admin preview mode (no token and no personal TA assignment)
  if (isAdmin) {
    const cycleAsgs = eligibleAll.filter(function (a) {
      return String(a.Cycle_ID || '').trim() === cycleId;
    });
    cycleAsgs.sort(function (a, b) {
      const qDiff = mq_quarterRank_(a.Quarter) - mq_quarterRank_(b.Quarter);
      if (qDiff !== 0) return qDiff;
      return String(a.Course_Code || '').localeCompare(String(b.Course_Code || ''));
    });
    const serializedPreview = cycleAsgs.map(mq_serializeAssignment_);
    const firstAsg = serializedPreview.length ? serializedPreview[0] : null;
    const firstCi = firstAsg ? (checkInByAid[firstAsg.Assignment_ID] || null) : null;
    const mqDuePrev = typeof computeMidQuarterDeadlineIso_ === 'function' && firstAsg
      ? computeMidQuarterDeadlineIso_(firstAsg.Quarter)
      : { iso: '', label: 'Mid-quarter (Weeks 5–6)' };
    return {
      viewerEmail: viewerEmail,
      isAdmin: true,
      isAdminPreview: true,
      gpcName: gpcName,
      gpcEmail: gpcEmail,
      appUrl: appUrl,
      cycleId: cycleId,
      deadline: mqDuePrev,
      activeAssignment: firstAsg,
      availableAssignments: serializedPreview,
      existingCheckIn: firstCi,
      existingCheckInsByAssignment: checkInByAid,
      legacyFormUrl: legacyFormUrl,
      // Wave AP9: preview mode is always a staff member looking at TAs' forms.
      viewingAsStaff: true,
      canReadResponses: canReadResponses,
      participantName: firstAsg ? String(firstAsg.TA_Name || firstAsg.TA_Email || '').trim() : '',
      launchUrl: appUrl + '?view=launch'
    };
  }

  // Non-admin @uw.edu user with no active TA assignment
  return {
    viewerEmail: viewerEmail,
    isAdmin: false,
    isAdminPreview: false,
    gpcName: gpcName,
    gpcEmail: gpcEmail,
    appUrl: appUrl,
    cycleId: cycleId,
    activeAssignment: null,
    availableAssignments: [],
    existingCheckIn: null,
    existingCheckInsByAssignment: {},
    legacyFormUrl: legacyFormUrl
  };
}

/**
 * Wave AU Part 1: Server-side draft autosave for Mid-Quarter TA Check-In.
 * Saves DRAFT text without requiring goingWell or marking the check-in SUBMITTED.
 * Never demotes an already SUBMITTED/REVIEWED check-in.
 */
function saveMidQuarterCheckInDraft(payload) {
  const viewerEmail = assertUwUser_();
  const settings = getSettings_();
  const isAdmin = isAdminEmail_(viewerEmail, settings);
  const p = payload || {};
  const tok = String(p.token || '').trim();
  const reqAid = String(p.assignmentId || '').trim();
  const goingWell = String(p.goingWell || '').trim();
  const couldBeImproved = String(p.couldBeImproved || '').trim();
  const wantsGpcCheckIn = (p.wantsGpcCheckIn === true || String(p.wantsGpcCheckIn || '').trim().toUpperCase() === 'YES') ? 'YES' : 'NO';

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = getTab_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    const headerMap = mq_getHeaderMap_(sh);
    const allCheckIns = readTabObjects_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    const allAssignments = mq_readTabSafe_(CONFIG.TABS.ASSIGNMENTS);

    let existingRow = tok
      ? (allCheckIns.find(function (ci) { return String(ci.Token || '').trim() === tok; }) || null)
      : null;
    if (!existingRow && reqAid) {
      existingRow = allCheckIns.find(function (ci) { return String(ci.Assignment_ID || '').trim() === reqAid; }) || null;
    }
    const lookupAid = reqAid || (existingRow ? String(existingRow.Assignment_ID || '').trim() : '');
    const asg = lookupAid
      ? (allAssignments.find(function (a) { return String(a.Assignment_ID || '').trim() === lookupAid; }) || null)
      : null;
    if (!asg && !existingRow) return { ok: false, skipped: true, reason: 'No active TA assignment.' };

    const ownerEmail = mq_normEmail_((asg && asg.TA_Email) || (existingRow && existingRow.TA_Email));
    if (!isAdmin && (!ownerEmail || viewerEmail !== ownerEmail)) {
      throw new Error('Access denied: you may only save a draft for your own TA assignment.');
    }
    if (isAdmin && ownerEmail && viewerEmail !== ownerEmail) {
      return { ok: false, skipped: true, reason: 'Staff preview does not autosave over TA responses.' };
    }
    const curSt = mq_normalizeStatus_(existingRow);
    if (curSt === 'SUBMITTED' || curSt === 'REVIEWED') {
      return { ok: false, skipped: true, reason: 'Already submitted; click Update Check-In to save edits.' };
    }

    const nowIso = new Date().toISOString();
    const checkInId = (existingRow && existingRow.CheckIn_ID) || ('MQCI-' + lookupAid + '-' + Date.now());
    const cycleId = String((asg && asg.Cycle_ID) || (existingRow && existingRow.Cycle_ID) || settings.ACTIVE_CYCLE_ID || '').trim();
    const rec = {
      CheckIn_ID: checkInId,
      Assignment_ID: lookupAid,
      Cycle_ID: cycleId,
      Quarter: String((asg && asg.Quarter) || (existingRow && existingRow.Quarter) || '').trim(),
      Course_Code: String((asg && asg.Course_Code) || (existingRow && existingRow.Course_Code) || '').trim(),
      Instructor_Name: String((asg && asg.Instructor_Name) || (existingRow && existingRow.Instructor_Name) || '').trim(),
      TA_Name: String((asg && asg.TA_Name) || (existingRow && existingRow.TA_Name) || ownerEmail).trim(),
      TA_Email: ownerEmail,
      Token: (existingRow && existingRow.Token) || tok || Utilities.getUuid(),
      Status: 'DRAFT',
      Going_Well: goingWell,
      Could_Be_Improved: couldBeImproved,
      Wants_GPC_CheckIn: wantsGpcCheckIn,
      Updated_At: nowIso
    };
    if (existingRow) {
      Object.keys(rec).forEach(function (k) {
        const colIdx = headerMap[k];
        if (colIdx) sh.getRange(existingRow._rowNumber, colIdx).setValue(rec[k]);
      });
    } else {
      appendTabObject_(CONFIG.TABS.MID_QUARTER_CHECKINS, rec);
    }
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    return { ok: true, checkInId: checkInId, status: 'DRAFT', savedAt: nowIso };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Submits (or updates) a TA's Mid-Quarter Check-In response.
 * Saves uploaded timesheet via saveUploadedBlob_('Mid_Quarter_Timesheets', ...) OR uses
 * the assignment's linked private Google Sheet Timesheet_URL/Timesheet_File_ID when
 * useLinkedTimesheet is true. Upserts Mid_Quarter_CheckIns using live row-1 header positions.
 */
function submitMidQuarterCheckIn(payload) {
  const viewerEmail = assertUwUser_();
  const settings = getSettings_();
  const isAdmin = isAdminEmail_(viewerEmail, settings);
  const gpcName = String(settings.GPC_NAME || CONFIG.GPC_NAME || 'Graduate Program Coordinator').trim();
  const gpcEmail = mq_normEmail_(settings.GPC_EMAIL || CONFIG.GPC_EMAIL);
  const p = payload || {};

  const goingWell = String(p.goingWell || '').trim();
  if (!goingWell) {
    throw new Error('Please answer "What\'s going well in your TA work?" before submitting.');
  }
  const couldBeImproved = String(p.couldBeImproved || '').trim();
  const wantsGpcCheckIn = (p.wantsGpcCheckIn === true || String(p.wantsGpcCheckIn || '').trim().toUpperCase() === 'YES') ? 'YES' : 'NO';
  const tok = String(p.token || '').trim();
  const reqAid = String(p.assignmentId || '').trim();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = getTab_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    const headerMap = mq_getHeaderMap_(sh);
    const allCheckIns = readTabObjects_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    const allAssignments = mq_readTabSafe_(CONFIG.TABS.ASSIGNMENTS);

    let existingRow = null;
    if (tok) {
      existingRow = allCheckIns.find(function (ci) { return String(ci.Token || '').trim() === tok; }) || null;
    }
    if (!existingRow && reqAid) {
      existingRow = allCheckIns.find(function (ci) { return String(ci.Assignment_ID || '').trim() === reqAid; }) || null;
    }

    let asg = null;
    const lookupAid = reqAid || (existingRow ? String(existingRow.Assignment_ID || '').trim() : '');
    if (lookupAid) {
      asg = allAssignments.find(function (a) { return String(a.Assignment_ID || '').trim() === lookupAid; }) || null;
    }
    if (!asg && !existingRow) {
      const cycleId = String(settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
      asg = allAssignments.find(function (a) {
        return mq_isEligibleAssignment_(a) && mq_normEmail_(a.TA_Email) === viewerEmail &&
          String(a.Cycle_ID || '').trim() === cycleId;
      }) || allAssignments.find(function (a) {
        return mq_isEligibleAssignment_(a) && mq_normEmail_(a.TA_Email) === viewerEmail;
      }) || null;
      if (asg) {
        const asgAid = String(asg.Assignment_ID || '').trim();
        existingRow = allCheckIns.find(function (ci) { return String(ci.Assignment_ID || '').trim() === asgAid; }) || null;
      }
    }

    if (!asg && !existingRow) {
      throw new Error('No active TA assignment was found for your account. Please contact ' + gpcName + ' (' + gpcEmail + ').');
    }

    const ownerEmail = mq_normEmail_((asg && asg.TA_Email) || (existingRow && existingRow.TA_Email));
    if (!isAdmin && (!ownerEmail || viewerEmail !== ownerEmail)) {
      throw new Error('Access denied: you may only submit a Mid-Quarter TA Check-In for your own TA assignment.');
    }

    // Wave AP8 + AP9: a staff member saving a check-in for a TA. The actor always comes
    // from the signed-in account, never from the browser. Only someone who may read the
    // answers may replace them, and only after confirming they are acting for the TA.
    const actingAsStaff = Boolean(isAdmin && ownerEmail && viewerEmail !== ownerEmail);
    if (actingAsStaff) {
      const staffCanReadResponses = typeof canReadMidQuarterResponses_ === 'function'
        ? canReadMidQuarterResponses_(viewerEmail, settings)
        : false;
      if (!staffCanReadResponses) {
        throw new Error('Only the Graduate Program Coordinator or the Graduate Program Advisor can save a Mid-Quarter Check-In on a TA\'s behalf.');
      }
      if (p.confirmedActingAsStaff !== true) {
        throw new Error('Please confirm that you are saving this check-in as staff on the TA\'s behalf.');
      }
    }

    const cycleId = String((asg && asg.Cycle_ID) || (existingRow && existingRow.Cycle_ID) || settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
    const quarter = String((asg && asg.Quarter) || (existingRow && existingRow.Quarter) || '').trim();
    const courseCode = String((asg && asg.Course_Code) || (existingRow && existingRow.Course_Code) || '').trim();
    const taName = String((asg && asg.TA_Name) || (existingRow && existingRow.TA_Name) || '').trim();
    const instructorName = String((asg && asg.Instructor_Name) || (existingRow && existingRow.Instructor_Name) || '').trim();
    const assignmentId = String((asg && asg.Assignment_ID) || (existingRow && existingRow.Assignment_ID) || '').trim();

    let timesheetFileId = existingRow ? String(existingRow.Timesheet_File_ID || '').trim() : '';
    let timesheetUrl = existingRow ? String(existingRow.Timesheet_URL || '').trim() : '';
    let timesheetSource = existingRow ? String(existingRow.Timesheet_Source || '').trim() : '';

    if (p.timesheetFile && p.timesheetFile.data && p.timesheetFile.name) {
      const safePrefix = [cycleId, quarter, courseCode.replace(/\s+/g, ''), ownerEmail.split('@')[0]]
        .filter(Boolean).join('_').replace(/[^a-zA-Z0-9_-]/g, '_');
      timesheetFileId = saveUploadedBlob_('Mid_Quarter_Timesheets', safePrefix || 'timesheet', p.timesheetFile);
      timesheetUrl = timesheetFileId ? ('https://drive.google.com/file/d/' + timesheetFileId + '/view') : '';
      timesheetSource = 'UPLOADED_FILE';
    } else if (p.useLinkedTimesheet && asg && (String(asg.Timesheet_URL || '').trim() || String(asg.Timesheet_File_ID || '').trim())) {
      timesheetFileId = String(asg.Timesheet_File_ID || '').trim();
      timesheetUrl = String(asg.Timesheet_URL || '').trim() ||
        (timesheetFileId ? ('https://docs.google.com/spreadsheets/d/' + timesheetFileId + '/edit') : '');
      timesheetSource = 'LINKED_GOOGLE_SHEET';
    } else if (!timesheetUrl && !timesheetFileId) {
      timesheetSource = 'NONE';
    }

    const nowIso = new Date().toISOString();
    const prevStatus = existingRow ? mq_normalizeStatus_(existingRow) : 'NOT_SENT';
    const checkInId = (existingRow && String(existingRow.CheckIn_ID || '').trim()) ||
      ('MQ-' + Utilities.getUuid().slice(0, 8).toUpperCase());
    const finalToken = (existingRow && String(existingRow.Token || '').trim()) || Utilities.getUuid();

    const recordFields = {
      CheckIn_ID: checkInId,
      Assignment_ID: assignmentId,
      Cycle_ID: cycleId,
      Quarter: quarter,
      Course_Code: courseCode,
      TA_Email: ownerEmail,
      TA_Name: taName,
      Instructor_Name: instructorName,
      Status: 'SUBMITTED',
      Token: finalToken,
      Invited_At: (existingRow && String(existingRow.Invited_At || '').trim()) || '',
      Submitted_At: nowIso,
      Going_Well: goingWell,
      Could_Be_Improved: couldBeImproved,
      Timesheet_File_ID: timesheetFileId,
      Timesheet_URL: timesheetUrl,
      Timesheet_Source: timesheetSource,
      Wants_GPC_CheckIn: wantsGpcCheckIn
    };

    if (existingRow && existingRow._rowNumber) {
      mq_writeFieldsByHeader_(sh, existingRow._rowNumber, headerMap, recordFields);
    } else {
      appendTabObject_(CONFIG.TABS.MID_QUARTER_CHECKINS, Object.assign({
        GPC_Reviewed_By: '',
        GPC_Reviewed_At: '',
        GPC_Notes: ''
      }, recordFields));
    }

    SpreadsheetApp.flush();
    logAudit_(
      'SUBMIT_MID_QUARTER_CHECKIN',
      'MidQuarterCheckIn',
      checkInId,
      prevStatus,
      'SUBMITTED',
      {
        actor: viewerEmail,
        actedAsStaff: actingAsStaff,
        onBehalfOf: actingAsStaff ? ownerEmail : '',
        assignmentId: assignmentId,
        cycleId: cycleId,
        quarter: quarter,
        courseCode: courseCode,
        timesheetSource: timesheetSource
      }
    );

    return {
      success: true,
      checkInId: checkInId,
      submittedAt: nowIso,
      timesheetUrl: timesheetUrl,
      timesheetSource: timesheetSource,
      gpcName: gpcName,
      gpcEmail: gpcEmail
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Admin-gated batch invite sender for Mid-Quarter TA Check-Ins.
 * Finds eligible assignments in cycleId (optionally filtered to quarterFilter and/or
 * options.assignmentIds) not yet submitted/reviewed, creates/reuses Mid_Quarter_CheckIns
 * rows with UUID Token & Status='INVITED', sends personal plain-prose emails via
 * sendFormattedTaEmail_() (respecting Safe Mode!), logs to Email_Log and Audit_Log,
 * and returns summary counts.
 */
function sendMidQuarterCheckInInvites(cycleId, quarterFilter, options) {
  const actor = assertAdmin_();
  const settings = getSettings_();
  const appUrl = getAppUrl_();
  const cid = String(cycleId || settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  const qFilter = String(quarterFilter || '').trim();
  const opt = (options && typeof options === 'object') ? options : {};
  const hasExplicitIds = Array.isArray(opt.assignmentIds);
  const explicitIdSet = {};
  if (hasExplicitIds) {
    opt.assignmentIds.forEach(function (id) {
      const cleanId = String(id || '').trim();
      if (cleanId) explicitIdSet[cleanId] = true;
    });
  }
  const customSubject = String(opt.customSubject || '').trim();
  const customBody = String(opt.customBody || '').trim();

  const cycles = mq_readTabSafe_(CONFIG.TABS.CYCLES);
  const cycleObj = cycles.find(function (c) { return String(c.Cycle_ID || '').trim() === cid; }) || { Cycle_ID: cid };
  const safeModeActive = typeof resolveSafeModeActive_ === 'function'
    ? resolveSafeModeActive_(settings, cycleObj)
    : (typeof isSafeModeActive_ === 'function' ? Boolean(isSafeModeActive_(settings, cycleObj)) : false);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = getTab_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    const headerMap = mq_getHeaderMap_(sh);
    let allAssignments = mq_readTabSafe_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
      return String(a.Cycle_ID || '').trim() === cid && mq_isInvitableAssignment_(a) &&
        mq_quarterMatchesFilter_(a.Quarter, qFilter);
    });
    if (hasExplicitIds) {
      allAssignments = opt.assignmentIds.length
        ? allAssignments.filter(function (a) { return Boolean(explicitIdSet[String(a.Assignment_ID || '').trim()]); })
        : [];
    }
    const allCheckIns = readTabObjects_(CONFIG.TABS.MID_QUARTER_CHECKINS);

    const ciByAid = {};
    allCheckIns.forEach(function (ci) {
      const aid = String(ci.Assignment_ID || '').trim();
      if (aid) ciByAid[aid] = ci;
    });

    let sent = 0;
    let skippedSubmitted = 0;
    const recipients = [];
    const nowIso = new Date().toISOString();

    allAssignments.forEach(function (asg) {
      const aid = String(asg.Assignment_ID || '').trim();
      const existing = aid ? ciByAid[aid] : null;
      const existingStatus = mq_normalizeStatus_(existing);
      if (existingStatus === 'SUBMITTED' || existingStatus === 'REVIEWED') {
        skippedSubmitted++;
        return;
      }

      const checkInId = (existing && String(existing.CheckIn_ID || '').trim()) ||
        ('MQ-' + Utilities.getUuid().slice(0, 8).toUpperCase());
      const token = (existing && String(existing.Token || '').trim()) || Utilities.getUuid();
      const taEmail = mq_normEmail_(asg.TA_Email);
      const checkInUrl = mq_buildCheckInUrl_(appUrl, token);

      const inviteFields = {
        CheckIn_ID: checkInId,
        Assignment_ID: aid,
        Cycle_ID: cid,
        Quarter: String(asg.Quarter || '').trim(),
        Course_Code: String(asg.Course_Code || '').trim(),
        TA_Email: taEmail,
        TA_Name: String(asg.TA_Name || '').trim(),
        Instructor_Name: String(asg.Instructor_Name || '').trim(),
        Status: 'INVITED',
        Token: token,
        Invited_At: nowIso
      };

      if (existing && existing._rowNumber) {
        mq_writeFieldsByHeader_(sh, existing._rowNumber, headerMap, inviteFields);
      } else {
        appendTabObject_(CONFIG.TABS.MID_QUARTER_CHECKINS, Object.assign({
          Submitted_At: '',
          Going_Well: '',
          Could_Be_Improved: '',
          Timesheet_File_ID: '',
          Timesheet_URL: '',
          Timesheet_Source: '',
          GPC_Reviewed_By: '',
          GPC_Reviewed_At: '',
          GPC_Notes: ''
        }, inviteFields));
      }

      const mail = composeMidQuarterCheckInInviteEmail_(asg, {
        settings: settings,
        checkInUrl: checkInUrl,
        timesheetUrl: String(asg.Timesheet_URL || '').trim(),
        customSubject: customSubject,
        customBody: customBody
      });

      const sendResult = sendFormattedTaEmail_({
        to: mail.to,
        subject: mail.subject,
        body: mail.body,
        htmlBody: mail.htmlBody,
        senderName: mail.senderName,
        replyTo: mail.replyTo,
        cycle: cycleObj
      });

      appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
        Timestamp: new Date().toISOString(),
        Template_Code: mail.templateCode,
        To_Email: sendResult && sendResult.to ? sendResult.to : mail.to,
        CC_Email: sendResult && sendResult.cc ? sendResult.cc : '',
        Subject: sendResult && sendResult.subject ? sendResult.subject : mail.subject,
        Cycle_ID: cid,
        Entity_ID: checkInId,
        Status: 'SENT',
        Error_Message: ''
      });

      sent++;
      recipients.push({
        checkInId: checkInId,
        assignmentId: aid,
        taEmail: taEmail,
        taName: String(asg.TA_Name || '').trim(),
        courseCode: String(asg.Course_Code || '').trim(),
        quarter: String(asg.Quarter || '').trim(),
        redirected: Boolean(sendResult && sendResult.redirected)
      });
    });

    SpreadsheetApp.flush();
    logAudit_(
      'SEND_MID_QUARTER_CHECKIN_INVITES',
      'Cycle',
      cid,
      '',
      sent + ' invite(s) sent',
      {
        actor: actor,
        quarter: qFilter || 'ALL',
        sent: sent,
        skippedSubmitted: skippedSubmitted,
        safeModeActive: safeModeActive
      }
    );

    return {
      sent: sent,
      skippedSubmitted: skippedSubmitted,
      safeModeActive: safeModeActive,
      quarter: qFilter || 'ALL',
      recipients: recipients
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Admin-gated GPC note saver & optional 'REVIEWED' status updater for a Mid-Quarter Check-In.
 * Updates GPC_Notes, Status ('REVIEWED' if markReviewed), GPC_Reviewed_By, and GPC_Reviewed_At
 * using live row-1 header positions.
 */
function saveMidQuarterGpcNote(checkInId, gpcNotes, markReviewed) {
  const actor = assertAdmin_();
  // Wave AP8: reviewing means reading the answers, so it is limited to the same two roles.
  const actorCanReadResponses = typeof canReadMidQuarterResponses_ === 'function'
    ? canReadMidQuarterResponses_(actor, getSettings_())
    : false;
  if (!actorCanReadResponses) {
    throw new Error('Only the Graduate Program Coordinator or the Graduate Program Advisor can review Mid-Quarter Check-In responses.');
  }
  const targetId = String(checkInId || '').trim();
  if (!targetId) throw new Error('A check-in ID is required.');
  const notesClean = String(gpcNotes !== undefined && gpcNotes !== null ? gpcNotes : '').trim();
  const shouldMarkReviewed = Boolean(markReviewed);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = getTab_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    const headerMap = mq_getHeaderMap_(sh);
    const rows = readTabObjects_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    const target = rows.find(function (r) {
      return String(r.CheckIn_ID || '').trim() === targetId;
    });
    if (!target || !target._rowNumber) {
      throw new Error('Mid-Quarter Check-In record not found: ' + targetId);
    }

    const prevStatus = mq_normalizeStatus_(target);
    const nextStatus = shouldMarkReviewed ? 'REVIEWED' : prevStatus;
    const nowIso = new Date().toISOString();

    mq_writeFieldsByHeader_(sh, target._rowNumber, headerMap, {
      GPC_Notes: notesClean,
      Status: nextStatus,
      GPC_Reviewed_By: actor,
      GPC_Reviewed_At: nowIso
    });

    SpreadsheetApp.flush();
    logAudit_(
      'REVIEW_MID_QUARTER_CHECKIN',
      'MidQuarterCheckIn',
      targetId,
      prevStatus,
      nextStatus,
      {
        actor: actor,
        markReviewed: shouldMarkReviewed,
        hasNotes: Boolean(notesClean)
      }
    );

    return {
      success: true,
      checkInId: targetId,
      status: nextStatus,
      gpcReviewedBy: actor,
      gpcReviewedAt: nowIso,
      gpcNotes: notesClean
    };
  } finally {
    lock.releaseLock();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    mq_quarterMatchesFilter_,
    mq_normalizeStatus_,
    mq_serializeCheckIn_,
    buildDefaultMidQuarterInviteTemplate_,
    buildMidQuarterSummaryRows_,
    composeMidQuarterCheckInInviteEmail_,
    getMidQuarterCheckInPageData,
    saveMidQuarterCheckInDraft,
    submitMidQuarterCheckIn,
    sendMidQuarterCheckInInvites,
    saveMidQuarterGpcNote
  };
}
