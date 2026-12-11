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

function firstNameOf_(fullName, preferredFirst) {
  if (typeof taExtractFirstName_ === 'function') {
    return taExtractFirstName_(fullName, preferredFirst);
  }
  const raw = String(preferredFirst || fullName || '').trim();
  if (!raw || raw.indexOf('@') !== -1) return '';
  let s = raw;
  if (s.indexOf(',') !== -1) {
    s = s.split(',').slice(1).join(' ').trim();
    if (!s) return '';
  }
  const tok = (s.split(/\s+/)[0] || '').replace(/^[,;:\s]+|[,;:\s]+$/g, '');
  if (!tok || /^(there|colleague|student|ta|instructor|unknown|n\/a)$/i.test(tok)) return '';
  return tok;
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
 * Wave AV Part 4 (item 18): Pure helper to determine whether a student is a first-time
 * Anthropology TA. Checks BOTH Applications.Prior_TA_Count === 0 (for the cycle or latest
 * application) AND zero rows in Student_TA_History for this student email.
 * Snapshotted onto Annual_Offers / Assignments at offer send time so getOfferViewData adds 0 reads.
 */
function computeIsFirstTaFlag_(studentEmail, cycleId, appsRows, historyRows) {
  const email = String(studentEmail || '').trim().toLowerCase();
  if (!email) return 'NO';
  const cid = String(cycleId || '').trim();
  const history = Array.isArray(historyRows) ? historyRows : [];
  const hasHistory = history.some(function (h) {
    return String(h && h.Student_Email || '').trim().toLowerCase() === email;
  });
  if (hasHistory) return 'NO';

  const apps = Array.isArray(appsRows) ? appsRows : [];
  const matchingApps = apps.filter(function (a) {
    return String(a && a.Student_Email || '').trim().toLowerCase() === email;
  });
  if (!matchingApps.length) return 'YES';
  const cycleApp = cid
    ? matchingApps.find(function (a) { return String(a.Cycle_ID || '').trim() === cid; })
    : null;
  const app = cycleApp || matchingApps[matchingApps.length - 1];
  const priorCount = Number(app && app.Prior_TA_Count);
  if (!isNaN(priorCount) && priorCount > 0) return 'NO';
  return 'YES';
}

function lookupIsFirstTaForStudent_(studentEmail, cycleId, existingFlag) {
  const cur = String(existingFlag || '').trim().toUpperCase();
  if (cur === 'YES' || cur === 'NO') return cur;
  let appsRows = [];
  let historyRows = [];
  try {
    if (typeof readTabObjects_ === 'function' && CONFIG && CONFIG.TABS) {
      if (CONFIG.TABS.APPLICATIONS) appsRows = readTabObjects_(CONFIG.TABS.APPLICATIONS) || [];
      if (CONFIG.TABS.HISTORY) historyRows = readTabObjects_(CONFIG.TABS.HISTORY) || [];
    }
  } catch (e) {
    return 'NO';
  }
  return computeIsFirstTaFlag_(studentEmail, cycleId, appsRows, historyRows);
}

/**
 * Pure email builder for Initial (TA-1) and Change (TA-2) TA assignment emails.
 * Uses renderTaAllocEmail_() for minimalist plain-prose formatting (zero tables,
 * zero buttons, zero pre-salutation header, Prof. <Surname> instructor formatting).
 */
function composeAssignmentEmail_(asg, opts) {
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const isChange = Boolean(o.isChange);
  const taFirst = firstNameOf_(asg.TA_Name, asg.Preferred_First || asg.preferredFirst);
  const profName = typeof formatProfessorName_ === 'function'
    ? formatProfessorName_(asg.Instructor_Name, 'your course instructor')
    : String(asg.Instructor_Name || 'your course instructor').trim();
  const taGreeting = typeof taFormatGreeting_ === 'function'
    ? taFormatGreeting_(asg.TA_Name, asg.Preferred_First || asg.preferredFirst)
    : (taFirst ? ('Dear ' + taFirst + ',') : 'Hello,');
  const qShort = String(asg.Quarter || '').trim();
  const qFull = quarterDisplayName_(qShort) || qShort;
  const schedPart = asg.Meeting_Schedule ? (' (' + asg.Meeting_Schedule + ')') : '';
  const contractStart = formatContractStartDate_(asg.Contract_Start_Date) || 'the contract start date';
  const timesheetUrl = o.timesheetUrl || ('https://docs.google.com/spreadsheets/d/' + settings.MASTER_TIMESHEET_ID + '/edit');
  const offerUrl = o.offerUrl || '';
  const jobDescUrl = o.jobDescUrl || '';
  const isFirstTa = o.isFirstTa === true || String(asg.Is_First_TA || o.isFirstTa || '').trim().toUpperCase() === 'YES';
  const teachingUwUrl = String(settings.TEACHING_UW_URL || CONFIG.TEACHING_UW_URL || 'https://teaching.washington.edu/').trim();

  const subject = settings.EMAIL_PREFIX_ALLOC + ' ' +
    (isChange ? 'Change to your TA assignment' : 'Your TA assignment') +
    ' for ' + qFull + ' — ' + asg.Course_Code;

  const openingPara = isChange
    ? epara_(
        et_('There has been a change to your TA assignment for '), eb_(qFull),
        et_(': you will be the TA for '), eb_(asg.Course_Code),
        et_(' with ' + profName + schedPart + '. ' + profName + ' is copied on this email as the course instructor.')
      )
    : epara_(
        et_('You will be the TA for '), eb_(asg.Course_Code),
        et_(' with ' + profName + ' in '), eb_(qFull),
        et_(schedPart + '. ' + profName + ' is copied on this email as the course instructor.')
      );

  const firstTaPara = (!isChange && isFirstTa)
    ? epara_(
        et_('This is your first TA appointment in Anthropology — welcome to the teaching team. You can explore teaching guides and workshops through '),
        el_('Teaching@UW', teachingUwUrl),
        et_('.')
      )
    : null;

  const taLeadPart = offerUrl
    ? {
        html: '<strong>' + (taFirst ? (escapeEmailHtml_(taFirst) + ': ') : '') + el_('Formally confirm or decline your assignment by clicking here', offerUrl).html + '.</strong> ',
        text: (taFirst ? (taFirst + ': ') : '') + el_('Formally confirm or decline your assignment by clicking here', offerUrl).text + '. '
      }
    : (taFirst ? eb_(taFirst + ': ') : et_(''));

  const taActionPara = epara_(
    taLeadPart,
    et_('Update your '),
    el_('private weekly TA timesheet', timesheetUrl),
    et_(' every week of your contract and share it in your weekly meetings with ' + profName + ' so workload stays aligned with your appointment.')
  );

  const instrNotePara = epara_(
    eb_(profName + ': '),
    et_('Once ' + (taFirst || 'your TA') + ' confirms this assignment, you will receive a direct link to complete the '),
    jobDescUrl ? el_('Teaching Assistant Job Description form', jobDescUrl) : et_('Teaching Assistant Job Description form'),
    et_(' before the first day of class (contract starts ' + contractStart + '). After both of you sign, a completed PDF copy is emailed automatically to ' + settings.ADVISOR_EMAIL + ' and to both of you. Please make clear what you expect from your TA, what constitutes satisfactory performance, and how you will provide written feedback.')
  );

  const resourcesPara = epara_(
    eb_('Both: '),
    et_('Review '),
    el_('Working Together for Student Success', settings.WORKING_TOGETHER_GUIDE_URL),
    et_(' and the '),
    el_('UW / UAW Local 4121 Academic Student Employee (ASE) Contract', settings.UAW_CONTRACT_URL),
    et_(' before the contract begins. For Denny Hall 4th floor loft desk space in ' + qFull + ', contact ' + settings.DESK_EMAIL + '.')
  );

  const beforeParas = [openingPara];
  if (firstTaPara) beforeParas.push(firstTaPara);
  beforeParas.push(taActionPara, instrNotePara, resourcesPara);

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: taGreeting,
    before: beforeParas,
    after: [
      epara_(
        et_('I hope you both have a satisfying quarter working together. Please reply directly to this email with any questions.')
      )
    ],
    signInNote: 'Open portal links while signed in to Google with your @uw.edu account (' + String(asg.TA_Email || '').trim() + ' / ' + String(asg.Instructor_Email || '').trim() + '). If you see a sign-in prompt or "this link is for…", try a private browser window.',
    includeStudentProfileLink: true,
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
 * Wave Q7: Format TA/Instructor names cleanly as "First Last" (converting
 * "Last, First Middle" into "First Middle Last").
 */
function formatTimesheetTaName_(rawName) {
  const s = String(rawName == null ? '' : rawName).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (s.indexOf(',') !== -1) {
    const idx = s.indexOf(',');
    const last = s.slice(0, idx).trim();
    const first = s.slice(idx + 1).trim();
    if (first && last) return (first + ' ' + last).replace(/\s+/g, ' ').trim();
    return (first || last).replace(/\s+/g, ' ').trim();
  }
  return s;
}

function isTimesheetPlaceholder_(val, formula) {
  if (String(formula || '').trim().indexOf('=') === 0) return false;
  const s = String(val == null ? '' : val).trim();
  if (!s) return true;
  if (/^[_.\-\u2013\u2014]+$/.test(s)) return true;
  if (/^(\[?\s*(?:enter|type|insert|your)?\s*(?:ta\s+|employee\s+|student\s+|ase\s+)?(?:name|course|quarter|term|instructor|tbd|blank)\s*\]?|<[^>]+>)$/i.test(s)) {
    return true;
  }
  return false;
}

function isTimesheetHeaderLabel_(val) {
  const s = String(val == null ? '' : val).trim();
  if (!s) return false;
  if (/:$/.test(s)) return true;
  return /^(ta\s+name|employee\s+name|student\s+name|ase\s+name|your\s+name|name|course(?:\s+(?:code|number|name|#))?|class|quarter|term|academic\s+quarter|instructor(?:\s+name)?|professor(?:\s+name)?|faculty(?:\s+supervisor)?|supervisor(?:\s+name)?|department|date|week|hours|total|fte|position|title|email|id)\s*:?$/i.test(s);
}

/**
 * Wave Q7: Dynamically scan the top header area (first sheet, rows 1..20, cols 1..12)
 * of a newly copied TA timesheet and prefill blank/placeholder TA Name (and
 * opportunistically Course, Quarter, and Instructor) fields without ever overwriting
 * formulas or existing non-placeholder entries.
 */
function prefillTimesheetHeaderFields_(fileId, asg) {
  if (!fileId || !asg || typeof SpreadsheetApp === 'undefined' || typeof SpreadsheetApp.openById !== 'function') {
    return { ok: false, filled: [], taName: '' };
  }
  const taName = formatTimesheetTaName_(asg.TA_Name);
  const courseCode = String(asg.Course_Code || '').trim();
  const quarterDisplay = quarterDisplayName_(asg.Quarter) || String(asg.Quarter || '').trim();
  const instructorName = formatTimesheetTaName_(asg.Instructor_Name);

  const ss = SpreadsheetApp.openById(fileId);
  const sheets = ss && typeof ss.getSheets === 'function' ? ss.getSheets() : [];
  const sh = sheets && sheets.length ? sheets[0] : null;
  if (!sh || typeof sh.getRange !== 'function') {
    return { ok: false, filled: [], taName: taName };
  }

  const maxRows = typeof sh.getMaxRows === 'function' ? sh.getMaxRows() : 20;
  const maxCols = typeof sh.getMaxColumns === 'function' ? sh.getMaxColumns() : 12;
  const scanRows = Math.min(20, Math.max(1, maxRows || 20));
  const scanCols = Math.min(12, Math.max(1, maxCols || 12));
  const range = sh.getRange(1, 1, scanRows, scanCols);
  const vals = range.getValues();
  const formulas = typeof range.getFormulas === 'function'
    ? range.getFormulas()
    : vals.map(function (row) { return row.map(function () { return ''; }); });

  const mergedByCell = {};
  try {
    if (typeof range.getMergedRanges === 'function') {
      (range.getMergedRanges() || []).forEach(function (mr) {
        const r1 = mr.getRow();
        const c1 = mr.getColumn();
        const r2 = mr.getLastRow();
        const c2 = mr.getLastColumn();
        for (let rr = r1; rr <= r2; rr++) {
          for (let cc = c1; cc <= c2; cc++) {
            mergedByCell[rr + ',' + cc] = { row: r1, col: c1, lastRow: r2, lastCol: c2 };
          }
        }
      });
    }
  } catch (e) {}

  const fieldSpecs = [
    {
      key: 'taName',
      value: taName,
      exactRe: /^(ta\s+name|employee\s+name|student\s+name|ase\s+name|your\s+name|name)\s*:?\s*$/i,
      inlineRe: /^((?:ta\s+|employee\s+|student\s+|ase\s+|your\s+)?name\s*:)\s*([_.\-\u2013\u2014]*|\[[^\]]*\]|<[^>]*>)?\s*$/i
    },
    {
      key: 'course',
      value: courseCode,
      exactRe: /^(course(?:\s+code|\s+number|\s+name|\s*#)?|class)\s*:?\s*$/i,
      inlineRe: /^((?:course(?:\s+code|\s+number|\s+name|\s*#)?|class)\s*:)\s*([_.\-\u2013\u2014]*|\[[^\]]*\]|<[^>]*>)?\s*$/i
    },
    {
      key: 'quarter',
      value: quarterDisplay,
      exactRe: /^(quarter|term|academic\s+quarter|quarter\s*\/\s*year)\s*:?\s*$/i,
      inlineRe: /^((?:quarter|term|academic\s+quarter|quarter\s*\/\s*year)\s*:)\s*([_.\-\u2013\u2014]*|\[[^\]]*\]|<[^>]*>)?\s*$/i
    },
    {
      key: 'instructor',
      value: instructorName,
      exactRe: /^(instructor(?:\s+name)?|professor(?:\s+name)?|faculty(?:\s+supervisor)?|supervisor(?:\s+name)?)\s*:?\s*$/i,
      inlineRe: /^((?:instructor(?:\s+name)?|professor(?:\s+name)?|faculty(?:\s+supervisor)?|supervisor(?:\s+name)?)\s*:)\s*([_.\-\u2013\u2014]*|\[[^\]]*\]|<[^>]*>)?\s*$/i
    }
  ];

  const filledSet = {};
  const filled = [];
  const writtenCells = {};

  function writeIfWritable(targetR, targetC, val, key) {
    if (targetR < 1 || targetR > scanRows || targetC < 1 || targetC > scanCols) return false;
    const cellKey = targetR + ',' + targetC;
    if (writtenCells[cellKey]) return false;
    const curVal = vals[targetR - 1][targetC - 1];
    const curFormula = formulas[targetR - 1] ? formulas[targetR - 1][targetC - 1] : '';
    if (!isTimesheetPlaceholder_(curVal, curFormula)) return false;
    if (isTimesheetHeaderLabel_(curVal)) return false;
    sh.getRange(targetR, targetC).setValue(val);
    vals[targetR - 1][targetC - 1] = val;
    writtenCells[cellKey] = true;
    filledSet[key] = true;
    filled.push({ field: key, row: targetR, col: targetC, value: val });
    return true;
  }

  for (let r = 0; r < vals.length; r++) {
    for (let c = 0; c < vals[r].length; c++) {
      const f = formulas[r] ? formulas[r][c] : '';
      if (String(f || '').trim().indexOf('=') === 0) continue;
      const cellText = String(vals[r][c] == null ? '' : vals[r][c]).trim();
      if (!cellText) continue;

      for (let sIdx = 0; sIdx < fieldSpecs.length; sIdx++) {
        const spec = fieldSpecs[sIdx];
        if (!spec.value || filledSet[spec.key]) continue;

        if (spec.exactRe.test(cellText)) {
          const r1 = r + 1;
          const c1 = c + 1;
          const mInfo = mergedByCell[r1 + ',' + c1];
          const rightCol = (mInfo ? mInfo.lastCol : c1) + 1;
          const belowRow = (mInfo ? mInfo.lastRow : r1) + 1;
          if (!writeIfWritable(r1, rightCol, spec.value, spec.key)) {
            writeIfWritable(belowRow, c1, spec.value, spec.key);
          }
          break;
        }

        const inlineMatch = cellText.match(spec.inlineRe);
        if (inlineMatch) {
          const r1 = r + 1;
          const c1 = c + 1;
          const cellKey = r1 + ',' + c1;
          if (!writtenCells[cellKey]) {
            const newVal = inlineMatch[1] + ' ' + spec.value;
            sh.getRange(r1, c1).setValue(newVal);
            vals[r][c] = newVal;
            writtenCells[cellKey] = true;
            filledSet[spec.key] = true;
            filled.push({ field: spec.key, row: r1, col: c1, value: newVal, inline: true });
          }
          break;
        }
      }
    }
  }

  if (filled.length) {
    try { if (typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush(); } catch (e) {}
  }

  return { ok: true, filled: filled, taName: taName };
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

  try {
    prefillTimesheetHeaderFields_(copyFile.getId(), asg);
  } catch (e) {}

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
  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another assignment email operation is in progress. Please retry in a few seconds.');
  }
  try {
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
    const isFirstTaFlag = lookupIsFirstTaForStudent_(asg.TA_Email, asg.Cycle_ID || settings.ACTIVE_CYCLE_ID, asg.Is_First_TA);

    const msg = composeAssignmentEmail_(asg, {
      settings: settings,
      isChange: isChange,
      timesheetUrl: ts.url,
      offerUrl: offerUrl,
      jobDescUrl: '',
      isFirstTa: isFirstTaFlag === 'YES'
    });

    const delivered = sendFormattedTaEmail_({
      to: msg.to,
      cc: msg.cc,
      subject: msg.subject,
      body: msg.body,
      htmlBody: msg.htmlBody,
      senderName: msg.senderName,
      replyTo: msg.replyTo,
      cycleId: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID,
      cycle: asg.Cycle_ID || settings.ACTIVE_CYCLE_ID
    });

    const now = new Date().toISOString();
    const newStatus = isChange ? 'CHANGE_SENT' : 'OFFER_SENT';
    const curJd = String(asg.Job_Desc_Status || '').trim();
    const updates = {
      Assignment_Status: newStatus,
      Offer_Token: offerToken,
      Timesheet_File_ID: ts.fileId,
      Timesheet_URL: ts.url,
      Job_Desc_Status: curJd && curJd !== 'NOT_SENT' ? curJd : 'AWAITING_TA_ACCEPT',
      Job_Desc_Token: jdToken,
      Last_Email_Type: msg.templateCode,
      Last_Email_Sent_At: now,
      Updated_At: now,
      Updated_By: actor,
      Is_First_TA: isFirstTaFlag
    };
    Object.keys(updates).forEach(function (k) {
      const colIdx = headers.indexOf(k);
      if (colIdx !== -1) tab.getRange(asg._rowNumber, colIdx + 1).setValue(updates[k]);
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
  } finally {
    if (lock) lock.releaseLock();
  }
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
  if (!tok) {
    throw new Error('Assignment offer link is missing or invalid.');
  }
  const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
    return String(r.Offer_Token || '').trim() === tok;
  });
  if (asg) {
    const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
    if (email !== taEmail && !isAdminEmail_(email)) {
      throw new Error('Access denied: you are not authorized to view this TA offer link.');
    }
    const settings = typeof getSettings_ === 'function' ? getSettings_() : CONFIG;
    const courseDue = typeof computeOfferDeadlineIso_ === 'function'
      ? computeOfferDeadlineIso_(asg.Last_Email_Sent_At || asg.Offer_Sent_At || asg.Updated_At || '', false, asg.Contract_Start_Date || '')
      : { iso: '', label: '' };
    return {
      offerKind: 'COURSE',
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
      responseDeadline: courseDue.iso,
      responseDeadlineLabel: courseDue.label,
      status: asg.Assignment_Status,
      timesheetUrl: asg.Timesheet_URL,
      isFirstTa: String(asg.Is_First_TA || '').trim().toUpperCase() === 'YES',
      teachingUwUrl: String((settings && settings.TEACHING_UW_URL) || CONFIG.TEACHING_UW_URL || 'https://teaching.washington.edu/').trim(),
      gpcName: String((settings && settings.GPC_NAME) || CONFIG.GPC_NAME || 'the Graduate Program Coordinator').trim(),
      // Wave AP9: a staff member has opened a TA personal link.
      viewingAsStaff: Boolean(email !== taEmail && isAdminEmail_(email)),
      participantName: String(asg.TA_Name || taEmail).trim(),
      launchUrl: isAdminEmail_(email) ? (getAppUrl_() + '?view=launch') : ''
    };
  }

  let annualMatch = null;
  try {
    if (CONFIG.TABS && CONFIG.TABS.ANNUAL_OFFERS) {
      annualMatch = readTabObjects_(CONFIG.TABS.ANNUAL_OFFERS).find(function (r) {
        return String(r.Offer_Token || '').trim() === tok;
      }) || null;
    }
  } catch (e) {
    annualMatch = null;
  }
  if (!annualMatch) throw new Error('Assignment offer link not found or expired.');
  const stuEmail = String(annualMatch.Student_Email || '').trim().toLowerCase();
  if (email !== stuEmail && !isAdminEmail_(email)) {
    throw new Error('Access denied: you are not authorized to view this TA offer link.');
  }
  const settingsAnn = typeof getSettings_ === 'function' ? getSettings_() : CONFIG;
  const offeredQuarters = splitAnnualQuarterList_(annualMatch.Offered_Quarters);
  const guaranteedQuarters = splitAnnualQuarterList_(annualMatch.Guaranteed_Funding_Quarters);
  const annualDue = typeof computeOfferDeadlineIso_ === 'function'
    ? computeOfferDeadlineIso_(annualMatch.Sent_At || annualMatch.Offer_Sent_At || annualMatch.Updated_At || '', true, '')
    : { iso: '', label: '' };
  return {
    offerKind: 'ANNUAL',
    viewerEmail: email,
    annualOfferId: String(annualMatch.Annual_Offer_ID || '').trim(),
    cycleId: String(annualMatch.Cycle_ID || '').trim(),
    studentName: String(annualMatch.Student_Name || '').trim(),
    studentEmail: stuEmail,
    offeredQuarters: offeredQuarters,
    offeredQuartersDisplay: formatAnnualQuartersDisplay_(offeredQuarters),
    guaranteedQuarters: guaranteedQuarters,
    responseDeadline: annualDue.iso,
    responseDeadlineLabel: annualDue.label,
    status: String(annualMatch.Offer_Status || 'OFFER_SENT').trim(),
    respondedAt: String(annualMatch.Responded_At || '').trim(),
    isFirstTa: String(annualMatch.Is_First_TA || '').trim().toUpperCase() === 'YES',
    teachingUwUrl: String((settingsAnn && settingsAnn.TEACHING_UW_URL) || CONFIG.TEACHING_UW_URL || 'https://teaching.washington.edu/').trim(),
    gpcName: String((settingsAnn && settingsAnn.GPC_NAME) || CONFIG.GPC_NAME || 'the Graduate Program Coordinator').trim(),
    // Wave AP9: a staff member has opened a student personal link.
    viewingAsStaff: Boolean(email !== stuEmail && isAdminEmail_(email)),
    participantName: String(annualMatch.Student_Name || stuEmail).trim(),
    launchUrl: isAdminEmail_(email) ? (getAppUrl_() + '?view=launch') : ''
  };
}

function getOfferByToken(token) {
  const tok = String(token || '').trim();
  if (!tok) {
    throw new Error('Assignment offer link is missing or invalid.');
  }
  return getOfferViewData(tok);
}

/**
 * Pure validation helper for TA offer responses (structured decline reason capture).
 */
function validateDeclinePayload_(decision, declineReason, studentNote) {
  const dec = String(decision || '').toUpperCase().trim();
  const reason = String(declineReason || '').trim();
  const note = String(studentNote || '').trim();
  if (dec !== 'ACCEPTED' && dec !== 'DECLINED') {
    return { ok: false, error: 'Decision must be accept or decline.' };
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
 * Plain prose with inline Allocation Workbench link (zero tables, zero buttons).
 */
function composeDeclineAlertEmail_(asg, opts) {
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const taEmail = String(o.taEmail || asg.TA_Email || '').trim().toLowerCase();
  const declineReason = String(o.declineReason || '').trim() || '(not specified)';
  const studentNote = String(o.studentNote || '').trim() || '(none provided)';
  const isExternalFunding = /funding from elsewhere/i.test(declineReason);
  const workbenchUrl = o.workbenchUrl || (typeof getAppUrl_ === 'function' ? (getAppUrl_() + '?view=workbench') : '');

  const bodyParas = [
    epara_(eb_(asg.TA_Name), et_(' (' + taEmail + ') declined the TA assignment offer for '), eb_(asg.Course_Code + ' (' + asg.Quarter + ')'), et_('.')),
    epara_(
      eb_('Decline reason: '), et_(declineReason + '. '),
      eb_('Details / note: '), et_(studentNote + '. '),
      eb_('Guaranteed funding quarter: '), et_(asg.Guaranteed_Funding_Quarter || 'No'), et_('.')
    )
  ];

  const afterParas = [
    epara_(
      et_('Open the '),
      workbenchUrl ? el_('Workbench', workbenchUrl) : et_('Workbench'),
      et_(' to assign a replacement and verify guaranteed-funding coverage.')
    )
  ];
  if (isExternalFunding) {
    afterParas.unshift(
      epara_(
        eb_('External funding noted: '),
        et_('Review and update the funding exception note in the '),
        workbenchUrl ? el_('Workbench', workbenchUrl) : et_('Workbench'),
        et_(' so guaranteed-funding coverage reflects this exception.')
      )
    );
  }

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: typeof taFormatGreeting_ === 'function'
      ? taFormatGreeting_(settings.GPC_NAME || 'Ben', '', { salutation: 'Hello' })
      : ('Hello ' + (firstNameOf_(settings.GPC_NAME || 'Ben') || '') + ',').replace(/\s+,$/, ','),
    before: bodyParas,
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

/**
 * Wave AV Part 4 (item 19): Short confirmation receipt emailed to the student when they
 * accept or decline an annual or quarterly TA offer (honors Safe Mode via sendFormattedTaEmail_).
 */
function composeOfferResponseReceiptEmail_(opts) {
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const decision = String(o.decision || '').trim().toUpperCase();
  const isAnnual = Boolean(o.isAnnual);
  const studentEmail = String(o.studentEmail || '').trim();
  const studentName = String(o.studentName || '').trim();
  const greeting = typeof taFormatGreeting_ === 'function'
    ? taFormatGreeting_(studentName, o.preferredFirst || '')
    : (firstNameOf_(studentName) ? ('Dear ' + firstNameOf_(studentName) + ',') : 'Hello,');
  const prefix = settings.EMAIL_PREFIX_ALLOC || '[TA Allocation]';
  const cycleId = String(o.cycleId || settings.ACTIVE_CYCLE_ID || '').trim();
  const yearName = typeof uwShellYearName_ === 'function' ? uwShellYearName_(cycleId) : cycleId.replace(/-DRYRUN$/i, ' (test)');
  const qFull = o.quarter ? (quarterDisplayName_(o.quarter) || String(o.quarter)) : '';
  const courseCode = String(o.courseCode || '').trim();
  const profName = o.instructorName
    ? (typeof formatProfessorName_ === 'function' ? formatProfessorName_(o.instructorName, String(o.instructorName)) : String(o.instructorName))
    : '';
  const contractStart = o.contractStartDate ? (formatContractStartDate_(o.contractStartDate) || String(o.contractStartDate)) : '';
  const timesheetUrl = String(o.timesheetUrl || '').trim();
  const quartersDisplay = String(o.quartersDisplay || '').trim();
  const declineReason = String(o.declineReason || '').trim();
  const isExternalFunding = /funding from elsewhere/i.test(declineReason);
  const gpcName = String(settings.GPC_NAME || CONFIG.GPC_NAME || 'the Graduate Program Coordinator').trim();

  let subject = '';
  const before = [];
  const after = [];

  if (decision === 'ACCEPTED') {
    if (isAnnual) {
      subject = prefix + ' Confirmed: Your ' + yearName + ' TA Appointment';
      before.push(epara_(
        et_('Thank you — you are confirmed for a TA appointment in UW Anthropology for '),
        eb_(yearName),
        quartersDisplay ? et_(' (' + quartersDisplay + ').') : et_('.')
      ));
      after.push(epara_(
        et_('Specific course and instructor assignments will be sent separately before each quarter begins. Reply directly to this email if your plans change or you have any questions.')
      ));
    } else {
      subject = prefix + ' Confirmed: TA for ' + courseCode + (qFull ? (' (' + qFull + ')') : '');
      before.push(epara_(
        et_('You are confirmed as TA for '),
        eb_(courseCode),
        profName ? et_(' with ' + profName) : et_(''),
        qFull ? et_(' in ' + qFull + '.') : et_('.')
      ));
      before.push(epara_(
        contractStart ? et_('Your contract starts on ') : et_(''),
        contractStart ? eb_(contractStart) : et_(''),
        contractStart ? et_('. ') : et_(''),
        timesheetUrl ? et_('You can bookmark your ') : et_(''),
        timesheetUrl ? el_('private weekly TA timesheet', timesheetUrl) : et_(''),
        timesheetUrl ? et_(' now so it is ready to log hours each week.') : et_('')
      ));
      after.push(epara_(
        et_((profName || 'Your instructor') + ' will next send you the Start-of-Quarter TA Job Description to review and co-sign before classes begin. Reply directly to this email with any questions.')
      ));
    }
  } else {
    subject = isAnnual
      ? (prefix + ' Response recorded: ' + yearName + ' TA Appointment Offer')
      : (prefix + ' Response recorded: ' + courseCode + (qFull ? (' (' + qFull + ')') : '') + ' TA Offer');
    if (isExternalFunding) {
      before.push(epara_(
        et_('Congratulations on your other funding, and thank you for letting us know about your '),
        isAnnual ? eb_(yearName + ' TA offer') : eb_(courseCode + (qFull ? (' (' + qFull + ')') : '') + ' TA offer'),
        et_('.')
      ));
    } else {
      before.push(epara_(
        et_('Thank you for letting us know. We have updated our TA records for your '),
        isAnnual ? eb_(yearName + ' TA offer') : eb_(courseCode + (qFull ? (' (' + qFull + ')') : '') + ' TA offer'),
        et_(' and notified ' + gpcName + '.')
      ));
    }
    if (declineReason) {
      before.push(epara_(eb_('Reason recorded: '), et_(declineReason + '.')));
    }
    after.push(epara_(
      et_('If your plans change or you have any questions, please reply directly to this email.')
    ));
  }

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: greeting,
    before: before,
    after: after,
    includeStudentProfileLink: true,
    referenceId: String(o.referenceId || cycleId)
  });

  return {
    templateCode: decision === 'ACCEPTED' ? 'TA-OFFER-ACCEPT-RECEIPT' : 'TA-OFFER-DECLINE-RECEIPT',
    to: studentEmail,
    cc: '',
    subject: subject,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

function respondToTaOffer(token, decision, studentNote, declineReason, confirmedActingAsStaff) {
  const email = assertUwUser_();
  const tok = String(token || '').trim();
  if (!tok) {
    throw new Error('Assignment offer link is missing or invalid.');
  }
  const dec = String(decision || '').toUpperCase().trim();
  const check = validateDeclinePayload_(dec, declineReason, studentNote);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another offer response is being recorded. Please retry in a few seconds.');
  }
  try {
    const asgTab = getTab_(CONFIG.TABS.ASSIGNMENTS);
    const asgHeaders = SHEET_SCHEMAS_.Assignments;
    const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
      return String(r.Offer_Token || '').trim() === tok;
    });
    if (!asg) {
      // Wave AE1: Fall back to Annual_Offers.Offer_Token
      let annualRows = [];
      try {
        if (CONFIG.TABS && CONFIG.TABS.ANNUAL_OFFERS) {
          annualRows = readTabObjects_(CONFIG.TABS.ANNUAL_OFFERS);
        }
      } catch (e) {
        annualRows = [];
      }
      const ann = annualRows.find(function (r) {
        return String(r.Offer_Token || '').trim() === tok;
      });
      if (!ann) throw new Error('Assignment offer not found.');
      const stuEmail = String(ann.Student_Email || '').trim().toLowerCase();
      if (email !== stuEmail && !isAdminEmail_(email)) {
        throw new Error('Access denied: you are not authorized to respond to this TA offer.');
      }
      // Wave AP9: staff answering for a student confirm it first; the actor is the signed-in account.
      const annActingAsStaff = Boolean(email !== stuEmail && isAdminEmail_(email));
      if (annActingAsStaff && confirmedActingAsStaff !== true) {
        throw new Error('Please confirm that you are acting as staff on behalf of ' + String(ann.Student_Name || stuEmail).trim() + '.');
      }
      // Wave AW Part 2 (SEC-17): Enforce strict offer state machine for non-staff responses.
      const annStatusNow = String(ann.Offer_Status || '').trim().toUpperCase();
      if (!annActingAsStaff && ['SENT', 'OFFER_SENT', 'CHANGE_SENT'].indexOf(annStatusNow) === -1) {
        throw new Error('This annual TA offer is no longer open for response (current status: ' + (annStatusNow || 'NOT_SENT') + '). Please contact the Graduate Program Coordinator.');
      }
      const nowAnn = new Date().toISOString();
      const annTab = getTab_(CONFIG.TABS.ANNUAL_OFFERS);
      const lastCol = typeof annTab.getLastColumn === 'function' ? annTab.getLastColumn() : 0;
      const annHeaders = (lastCol >= 1 && typeof annTab.getRange === 'function')
        ? annTab.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); })
        : SHEET_SCHEMAS_.Annual_Offers;
      const annUpdates = {
        Offer_Status: dec,
        Responded_At: nowAnn,
        Decline_Reason: check.declineReason,
        Student_Note: check.studentNote,
        Updated_At: nowAnn
      };
      Object.keys(annUpdates).forEach(function (col) {
        const idx = annHeaders.indexOf(col);
        if (idx !== -1) annTab.getRange(ann._rowNumber, idx + 1).setValue(annUpdates[col]);
      });
      const settingsAnn = getSettings_();
      if (dec === 'DECLINED') {
        try {
          const alertMail = composeAnnualDeclineAlertEmail_(ann, {
            settings: settingsAnn,
            studentEmail: stuEmail,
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
            replyTo: alertMail.replyTo,
            cycleId: ann.Cycle_ID || settingsAnn.ACTIVE_CYCLE_ID,
            cycle: ann.Cycle_ID || settingsAnn.ACTIVE_CYCLE_ID
          });
        } catch (e) {}
      }
      // Wave AV Part 4 (item 19): Send short receipt email on both accept and decline (honoring Safe Mode).
      try {
        const annReceipt = composeOfferResponseReceiptEmail_({
          settings: settingsAnn,
          decision: dec,
          isAnnual: true,
          studentEmail: stuEmail,
          studentName: ann.Student_Name || stuEmail,
          cycleId: ann.Cycle_ID || settingsAnn.ACTIVE_CYCLE_ID,
          quartersDisplay: formatAnnualQuartersDisplay_(ann.Offered_Quarters),
          declineReason: check.declineReason,
          referenceId: ann.Annual_Offer_ID
        });
        sendFormattedTaEmail_({
          to: annReceipt.to,
          cc: '',
          subject: annReceipt.subject,
          body: annReceipt.body,
          htmlBody: annReceipt.htmlBody,
          senderName: annReceipt.senderName,
          replyTo: annReceipt.replyTo,
          cycleId: ann.Cycle_ID || settingsAnn.ACTIVE_CYCLE_ID,
          cycle: ann.Cycle_ID || settingsAnn.ACTIVE_CYCLE_ID
        });
      } catch (e) {}
      logAudit_('TA_ANNUAL_OFFER_' + dec, 'Annual_Offer', ann.Annual_Offer_ID, ann.Offer_Status, dec, {
        studentEmail: stuEmail,
        cycleId: ann.Cycle_ID,
        declineReason: check.declineReason,
        note: check.studentNote,
        actor: email,
        actedAsStaff: annActingAsStaff,
        onBehalfOf: annActingAsStaff ? stuEmail : ''
      });
      return {
        success: true,
        offerKind: 'ANNUAL',
        annualOfferId: ann.Annual_Offer_ID,
        status: dec,
        declineReason: check.declineReason,
        instructorJdInviteSent: false,
        respondedAt: nowAnn
      };
    }
    const taEmail = String(asg.TA_Email || '').trim().toLowerCase();
    if (email !== taEmail && !isAdminEmail_(email)) {
      throw new Error('Access denied: you are not authorized to respond to this TA offer.');
    }
    // Wave AP9: staff answering for a TA confirm it first; the actor is the signed-in account.
    const actingAsStaff = Boolean(email !== taEmail && isAdminEmail_(email));
    if (actingAsStaff && confirmedActingAsStaff !== true) {
      throw new Error('Please confirm that you are acting as staff on behalf of ' + String(asg.TA_Name || taEmail).trim() + '.');
    }
    // Wave AW Part 2 (SEC-17): Restrict non-staff offer responses strictly to OFFER_SENT / CHANGE_SENT.
    const asgStatusNow = String(asg.Assignment_Status || '').trim().toUpperCase();
    if (!actingAsStaff && ['OFFER_SENT', 'CHANGE_SENT'].indexOf(asgStatusNow) === -1) {
      throw new Error('This TA assignment offer is no longer open for response (current status: ' + (asgStatusNow || 'UNKNOWN') + '). Please contact the Graduate Program Coordinator.');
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

    const settingsCourse = getSettings_();
    // Notify GPC immediately if a TA declines so funding guardrails and backfill happen promptly
    if (dec === 'DECLINED') {
      try {
        const alertMail = composeDeclineAlertEmail_(asg, {
          settings: settingsCourse,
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
          replyTo: alertMail.replyTo,
          cycleId: asg.Cycle_ID || settingsCourse.ACTIVE_CYCLE_ID,
          cycle: asg.Cycle_ID || settingsCourse.ACTIVE_CYCLE_ID
        });
      } catch (e) {}
    }

    // Wave AV Part 4 (item 19): Send short receipt email on both accept and decline (honoring Safe Mode).
    try {
      const courseReceipt = composeOfferResponseReceiptEmail_({
        settings: settingsCourse,
        decision: dec,
        isAnnual: false,
        studentEmail: taEmail,
        studentName: asg.TA_Name || taEmail,
        cycleId: asg.Cycle_ID || settingsCourse.ACTIVE_CYCLE_ID,
        quarter: asg.Quarter,
        courseCode: asg.Course_Code,
        instructorName: asg.Instructor_Name,
        contractStartDate: asg.Contract_Start_Date,
        timesheetUrl: asg.Timesheet_URL,
        declineReason: check.declineReason,
        referenceId: asg.Assignment_ID
      });
      sendFormattedTaEmail_({
        to: courseReceipt.to,
        cc: '',
        subject: courseReceipt.subject,
        body: courseReceipt.body,
        htmlBody: courseReceipt.htmlBody,
        senderName: courseReceipt.senderName,
        replyTo: courseReceipt.replyTo,
        cycleId: asg.Cycle_ID || settingsCourse.ACTIVE_CYCLE_ID,
        cycle: asg.Cycle_ID || settingsCourse.ACTIVE_CYCLE_ID
      });
    } catch (e) {}

    logAudit_('TA_OFFER_' + dec, 'Assignment', asg.Assignment_ID, asg.Assignment_Status, dec, {
      declineReason: check.declineReason,
      note: check.studentNote,
      instructorJdInviteSent: instructorJdInviteSent,
      actor: email,
      actedAsStaff: actingAsStaff,
      onBehalfOf: actingAsStaff ? taEmail : ''
    });
    return { success: true, status: dec, declineReason: check.declineReason, instructorJdInviteSent: instructorJdInviteSent, respondedAt: now };
  } finally {
    if (lock) lock.releaseLock();
  }
}

// ============================================================================
// Wave AE1: Annual TA Appointment Offers (A6, Template TA-0: NO Courses/Profs)
// ============================================================================

function annualQuarterSortOrder_(q) {
  const s = String(q || '').trim().toUpperCase();
  if (/^(AUT|AU|FA)/.test(s)) return 1;
  if (/^(WIN|WI|WT)/.test(s)) return 2;
  if (/^(SPR|SP)/.test(s)) return 3;
  if (/^(SUM|SU)/.test(s)) return 4;
  return 9;
}

function splitAnnualQuarterList_(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : String(raw == null ? '' : raw).split(/[,;\n]+/);
  const seen = {};
  const out = [];
  arr.forEach(function (item) {
    const q = String(item || '').trim();
    if (!q) return;
    const key = q.toUpperCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(q);
  });
  out.sort(function (a, b) {
    const oa = annualQuarterSortOrder_(a);
    const ob = annualQuarterSortOrder_(b);
    return oa !== ob ? (oa - ob) : a.localeCompare(b);
  });
  return out;
}

function formatAnnualQuartersDisplay_(quarters) {
  const list = splitAnnualQuarterList_(quarters).map(function (q) {
    return quarterDisplayName_(q) || q;
  });
  if (!list.length) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return list[0] + ' and ' + list[1];
  return list.slice(0, -1).join(', ') + ', and ' + list[list.length - 1];
}

/**
 * Pure helper (Wave AE1): group non-declined assignments in `cycleId` by TA_Email
 * into one annual TA appointment candidate per student, merging existing
 * `Annual_Offers` rows and retaining any annual offer without course rows yet.
 */
function buildAnnualOfferCandidates_(assignments, annualOffers, cycleId) {
  const targetCycle = String(cycleId || '').trim();
  const byEmail = {};

  function ensureEntry(emailLower, studentName) {
    if (!byEmail[emailLower]) {
      byEmail[emailLower] = {
        studentEmail: emailLower,
        studentName: String(studentName || '').trim() || emailLower,
        cycleId: targetCycle,
        offeredQuarters: [],
        guaranteedQuarters: [],
        assignmentCount: 0,
        offerStatus: 'NOT_SENT',
        annualOfferId: '',
        offerToken: '',
        sentAt: '',
        respondedAt: '',
        declineReason: '',
        studentNote: ''
      };
    } else if (studentName && byEmail[emailLower].studentName === emailLower) {
      byEmail[emailLower].studentName = String(studentName).trim();
    }
    return byEmail[emailLower];
  }

  (assignments || []).forEach(function (a) {
    if (!a || typeof a !== 'object') return;
    if (targetCycle && String(a.Cycle_ID || '').trim() !== targetCycle) return;
    const st = String(a.Assignment_Status || '').toUpperCase().trim();
    if (st === 'DECLINED') return;
    const em = String(a.TA_Email || '').trim().toLowerCase();
    if (!em) return;
    const entry = ensureEntry(em, a.TA_Name);
    const q = String(a.Quarter || '').trim();
    if (q) {
      entry.offeredQuarters.push(q);
      if (String(a.Guaranteed_Funding_Quarter || '').toUpperCase().trim() === 'YES') {
        entry.guaranteedQuarters.push(q);
      }
    }
    entry.assignmentCount++;
  });

  (annualOffers || []).forEach(function (o) {
    if (!o || typeof o !== 'object') return;
    if (targetCycle && String(o.Cycle_ID || '').trim() !== targetCycle) return;
    const em = String(o.Student_Email || '').trim().toLowerCase();
    if (!em) return;
    const entry = ensureEntry(em, o.Student_Name);
    if (!entry.cycleId && o.Cycle_ID) entry.cycleId = String(o.Cycle_ID).trim();
    if (!entry.offeredQuarters.length && o.Offered_Quarters) {
      entry.offeredQuarters = splitAnnualQuarterList_(o.Offered_Quarters);
    }
    if (!entry.guaranteedQuarters.length && o.Guaranteed_Funding_Quarters) {
      entry.guaranteedQuarters = splitAnnualQuarterList_(o.Guaranteed_Funding_Quarters);
    }
    entry.offerStatus = String(o.Offer_Status || 'NOT_SENT').toUpperCase().trim() || 'NOT_SENT';
    entry.annualOfferId = String(o.Annual_Offer_ID || '').trim();
    entry.offerToken = String(o.Offer_Token || '').trim();
    entry.sentAt = String(o.Sent_At || '').trim();
    entry.respondedAt = String(o.Responded_At || '').trim();
    entry.declineReason = String(o.Decline_Reason || '').trim();
    entry.studentNote = String(o.Student_Note || '').trim();
  });

  return Object.keys(byEmail).map(function (em) {
    const rec = byEmail[em];
    rec.offeredQuarters = splitAnnualQuarterList_(rec.offeredQuarters);
    rec.guaranteedQuarters = splitAnnualQuarterList_(rec.guaranteedQuarters);
    return rec;
  }).sort(function (a, b) {
    const nCmp = String(a.studentName || '').localeCompare(String(b.studentName || ''));
    return nCmp !== 0 ? nCmp : String(a.studentEmail || '').localeCompare(String(b.studentEmail || ''));
  });
}

/**
 * Pure email builder for Annual TA Appointment Offers (A6, Template TA-0).
 * Minimalist plain prose via renderTaAllocEmail_() with NO instructor CC,
 * NO course codes, and NO instructor names.
 */
function composeAnnualOfferEmail_(offerRow, opts) {
  const row = offerRow || {};
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const studentEmail = String(row.Student_Email || row.studentEmail || '').trim();
  const studentName = String(row.Student_Name || row.studentName || '').trim();
  const taFirst = firstNameOf_(studentName, row.Preferred_First || row.preferredFirst);
  const annualGreeting = typeof taFormatGreeting_ === 'function'
    ? taFormatGreeting_(studentName, row.Preferred_First || row.preferredFirst)
    : (taFirst ? ('Dear ' + taFirst + ',') : 'Hello,');
  const cycleId = String(row.Cycle_ID || row.cycleId || settings.ACTIVE_CYCLE_ID || '').trim();
  const yearName = typeof uwShellYearName_ === 'function' ? uwShellYearName_(cycleId) : cycleId.replace(/-DRYRUN$/i, ' (test)');
  const offeredQuarters = splitAnnualQuarterList_(row.Offered_Quarters || row.offeredQuarters);
  const guaranteedQuarters = splitAnnualQuarterList_(row.Guaranteed_Funding_Quarters || row.guaranteedQuarters);
  const quartersDisplay = formatAnnualQuartersDisplay_(offeredQuarters) || ('the ' + yearName + ' academic year');
  const guaranteedDisplay = formatAnnualQuartersDisplay_(guaranteedQuarters);
  const token = String(row.Offer_Token || row.offerToken || '').trim();
  const appUrl = String(o.appUrl || (typeof getAppUrl_ === 'function' ? getAppUrl_() : settings.APP_URL) || '').replace(/\/+$/, '');
  const offerUrl = o.offerUrl || (token && appUrl ? (appUrl + '?view=offer&type=annual&token=' + encodeURIComponent(token)) : '');

  const subject = (settings.EMAIL_PREFIX_ALLOC || '[TA Allocation]') +
    ' Annual TA Appointment Offer for ' + yearName;

  const isFirstTa = o.isFirstTa === true || String(row.Is_First_TA || o.isFirstTa || '').trim().toUpperCase() === 'YES';
  const teachingUwUrl = String(settings.TEACHING_UW_URL || CONFIG.TEACHING_UW_URL || 'https://teaching.washington.edu/').trim();
  const dueInfo = o.responseDeadlineLabel
    ? { label: String(o.responseDeadlineLabel).trim() }
    : (typeof computeOfferDeadlineIso_ === 'function'
        ? computeOfferDeadlineIso_(row.Sent_At || o.sentAt || new Date().toISOString(), true, '')
        : { label: '' });
  const deadlineSentence = dueInfo && dueInfo.label
    ? (' Please respond by ' + dueInfo.label + ' so the department can finalize staffing for the upcoming academic year.')
    : ' Confirming lets the department finalize staffing for the upcoming academic year.';

  const openingPara = epara_(
    et_('I am pleased to offer you a Teaching Assistant (TA) appointment in the UW Department of Anthropology for the '),
    eb_(yearName),
    et_(' academic year for the following quarter(s): '),
    eb_(quartersDisplay),
    et_('.')
  );

  const firstTaPara = isFirstTa
    ? epara_(
        et_('This is your first TA appointment in Anthropology — welcome to the teaching team. You can explore teaching guides and workshops through '),
        el_('Teaching@UW', teachingUwUrl),
        et_('.')
      )
    : null;

  const separateNoticePara = epara_(
    et_('Specific course and instructor assignments will be sent separately before each quarter begins.'),
    guaranteedDisplay
      ? et_(' Quarters fulfilling departmental guaranteed funding: ' + guaranteedDisplay + '.')
      : et_('')
  );

  const actionPara = offerUrl
    ? epara_(
        taFirst ? eb_(taFirst + ': ') : et_(''),
        el_('Formally confirm or decline your annual TA appointment offer by clicking here', offerUrl),
        et_('.' + deadlineSentence)
      )
    : epara_(
        et_('Please reply to this email to confirm or decline your annual TA appointment offer.' + (dueInfo && dueInfo.label ? (' Please respond by ' + dueInfo.label + '.') : ''))
      );

  const resourcesPara = epara_(
    et_('Before your appointment begins, please review '),
    el_('Working Together for Student Success', settings.WORKING_TOGETHER_GUIDE_URL || CONFIG.WORKING_TOGETHER_GUIDE_URL),
    et_(' and the '),
    el_('UW / UAW Local 4121 Academic Student Employee (ASE) Contract', settings.UAW_CONTRACT_URL || CONFIG.UAW_CONTRACT_URL),
    et_('.')
  );

  const annualBefore = [openingPara];
  if (firstTaPara) annualBefore.push(firstTaPara);
  annualBefore.push(separateNoticePara, actionPara, resourcesPara);

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: annualGreeting,
    before: annualBefore,
    after: [
      epara_(et_('Please reply directly to this email if you have any questions about your TA appointment or funding schedule.'))
    ],
    signInNote: 'Open portal links while signed in to Google with your @uw.edu account (' + studentEmail + '). If you see a sign-in prompt, try a private browser window.',
    includeStudentProfileLink: true,
    referenceId: String(row.Annual_Offer_ID || row.annualOfferId || ('ANNUAL-' + cycleId))
  });

  return {
    templateCode: 'TA-0',
    to: studentEmail,
    cc: '',
    subject: subject,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

/**
 * Pure builder for the GPC alert email sent when a student declines an Annual TA Offer.
 */
function composeAnnualDeclineAlertEmail_(offerRow, opts) {
  const row = offerRow || {};
  const o = opts || {};
  const settings = o.settings || CONFIG;
  const studentEmail = String(o.studentEmail || row.Student_Email || row.studentEmail || '').trim().toLowerCase();
  const studentName = String(row.Student_Name || row.studentName || studentEmail).trim();
  const cycleId = String(row.Cycle_ID || row.cycleId || settings.ACTIVE_CYCLE_ID || '').trim();
  const yearName = typeof uwShellYearName_ === 'function' ? uwShellYearName_(cycleId) : cycleId.replace(/-DRYRUN$/i, ' (test)');
  const quartersDisplay = formatAnnualQuartersDisplay_(row.Offered_Quarters || row.offeredQuarters) || 'unspecified quarters';
  const guaranteedDisplay = formatAnnualQuartersDisplay_(row.Guaranteed_Funding_Quarters || row.guaranteedQuarters) || 'None';
  const declineReason = String(o.declineReason || row.Decline_Reason || '').trim() || '(not specified)';
  const studentNote = String(o.studentNote || row.Student_Note || '').trim() || '(none provided)';
  const isExternalFunding = /funding from elsewhere/i.test(declineReason);
  const workbenchUrl = o.workbenchUrl || (typeof getAppUrl_ === 'function' ? (getAppUrl_() + '?view=workbench') : '');

  const bodyParas = [
    epara_(
      eb_(studentName),
      et_(' (' + studentEmail + ') declined the annual TA appointment offer for '),
      eb_(yearName),
      et_(' (' + quartersDisplay + ').')
    ),
    epara_(
      eb_('Decline reason: '), et_(declineReason + '. '),
      eb_('Details / note: '), et_(studentNote + '. '),
      eb_('Guaranteed funding quarters: '), et_(guaranteedDisplay + '.')
    )
  ];

  const afterParas = [
    epara_(
      et_('Open the '),
      workbenchUrl ? el_('Workbench', workbenchUrl) : et_('Workbench'),
      et_(' to reassign affected slots and review guaranteed-funding coverage.')
    )
  ];
  if (isExternalFunding) {
    afterParas.unshift(
      epara_(
        eb_('External funding noted: '),
        et_('Review and update the funding exception note in the '),
        workbenchUrl ? el_('Workbench', workbenchUrl) : et_('Workbench'),
        et_(' so guaranteed-funding coverage reflects this exception.')
      )
    );
  }

  const rendered = renderTaAllocEmail_({
    settings: settings,
    greeting: typeof taFormatGreeting_ === 'function'
      ? taFormatGreeting_(settings.GPC_NAME || 'Ben', '', { salutation: 'Hello' })
      : ('Hello ' + (firstNameOf_(settings.GPC_NAME || 'Ben') || '') + ',').replace(/\s+,$/, ','),
    before: bodyParas,
    after: afterParas,
    referenceId: String(row.Annual_Offer_ID || row.annualOfferId || ('ANNUAL-' + cycleId))
  });

  return {
    to: settings.GPC_EMAIL,
    subject: (settings.EMAIL_PREFIX_ALLOC || '[TA Allocation]') + ' Annual TA Offer Declined (' + yearName + '): ' + studentName,
    body: rendered.body,
    htmlBody: rendered.htmlBody,
    senderName: rendered.senderName,
    replyTo: rendered.replyTo
  };
}

function sendAnnualOfferEmail(payload) {
  const actor = assertAdmin_();
  const p = payload || {};
  const settings = getSettings_();
  const targetCycle = String(p.cycleId || settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  const studentEmail = String(p.studentEmail || '').trim().toLowerCase();
  if (!studentEmail) throw new Error('A student email address is required to send an annual TA appointment offer.');

  const lock = typeof LockService !== 'undefined' && LockService.getScriptLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) {
    throw new Error('Another annual offer operation is in progress. Please retry in a few seconds.');
  }
  try {
    const allAsgs = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
    const allAnnual = readTabObjects_(CONFIG.TABS.ANNUAL_OFFERS);
    const candidates = buildAnnualOfferCandidates_(allAsgs, allAnnual, targetCycle);
    const cand = candidates.find(function (c) { return c.studentEmail === studentEmail; }) || null;

    const offeredQuarters = splitAnnualQuarterList_(p.offeredQuarters || (cand && cand.offeredQuarters) || []);
    if (!offeredQuarters.length) {
      const targetYearLabel = typeof uwShellYearName_ === 'function' ? uwShellYearName_(targetCycle) : targetCycle.replace(/-DRYRUN$/i, ' (test)');
      throw new Error('At least one offered quarter is required for ' + studentEmail + ' in academic year ' + targetYearLabel + '.');
    }
    const guaranteedQuarters = splitAnnualQuarterList_(p.guaranteedQuarters || (cand && cand.guaranteedQuarters) || []);
    const studentName = String(p.studentName || (cand && cand.studentName) || studentEmail).trim();

    const existing = allAnnual.find(function (r) {
      return String(r.Cycle_ID || '').trim() === targetCycle &&
        String(r.Student_Email || '').trim().toLowerCase() === studentEmail;
    }) || null;

    const now = new Date().toISOString();
    const offerToken = (existing && String(existing.Offer_Token || '').trim()) || Utilities.getUuid();
    const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
    const annualOfferId = (existing && String(existing.Annual_Offer_ID || '').trim()) ||
      ('ANN-' + targetCycle + '-' + netId + '-' + Math.floor(100 + Math.random() * 900));

    const isFirstTaFlag = lookupIsFirstTaForStudent_(studentEmail, targetCycle, existing && existing.Is_First_TA);
    const rowObj = {
      Annual_Offer_ID: annualOfferId,
      Cycle_ID: targetCycle,
      Student_Email: studentEmail,
      Student_Name: studentName,
      Offered_Quarters: offeredQuarters.join(', '),
      Guaranteed_Funding_Quarters: guaranteedQuarters.join(', '),
      Offer_Status: 'OFFER_SENT',
      Offer_Token: offerToken,
      Sent_At: now,
      Sent_By: actor,
      Responded_At: existing ? String(existing.Responded_At || '') : '',
      Decline_Reason: existing ? String(existing.Decline_Reason || '') : '',
      Student_Note: existing ? String(existing.Student_Note || '') : '',
      GPC_Notes: String(p.gpcNotes !== undefined ? p.gpcNotes : ((existing && existing.GPC_Notes) || '')),
      Updated_At: now,
      Is_First_TA: isFirstTaFlag
    };

    const tab = getTab_(CONFIG.TABS.ANNUAL_OFFERS);
    if (existing && existing._rowNumber) {
      const lastCol = typeof tab.getLastColumn === 'function' ? tab.getLastColumn() : 0;
      const liveHeaders = (lastCol >= 1 && typeof tab.getRange === 'function')
        ? tab.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); })
        : SHEET_SCHEMAS_.Annual_Offers;
      Object.keys(rowObj).forEach(function (k) {
        const idx = liveHeaders.indexOf(k);
        if (idx !== -1) tab.getRange(existing._rowNumber, idx + 1).setValue(rowObj[k]);
      });
    } else {
      appendTabObject_(CONFIG.TABS.ANNUAL_OFFERS, rowObj);
    }

    const appUrl = getAppUrl_();
    const msg = composeAnnualOfferEmail_(rowObj, { settings: settings, appUrl: appUrl });
    const delivered = sendFormattedTaEmail_({
      to: msg.to,
      cc: '',
      subject: msg.subject,
      body: msg.body,
      htmlBody: msg.htmlBody,
      senderName: msg.senderName,
      replyTo: msg.replyTo,
      cycleId: targetCycle,
      cycle: targetCycle
    });

    appendTabObject_(CONFIG.TABS.EMAIL_LOG, {
      Timestamp: now,
      Template_Code: 'TA-0',
      To_Email: delivered.to,
      CC_Email: delivered.cc || '',
      Subject: delivered.subject,
      Cycle_ID: targetCycle,
      Entity_ID: annualOfferId,
      Status: delivered.redirected ? 'SENT_SAFE_MODE' : 'SENT',
      Error_Message: ''
    });

    logAudit_('SEND_ANNUAL_TA_OFFER', 'Annual_Offer', annualOfferId, existing ? existing.Offer_Status : 'NOT_SENT', 'OFFER_SENT', {
      cycleId: targetCycle,
      studentEmail: studentEmail,
      offeredQuarters: offeredQuarters,
      deliveredTo: delivered.to,
      redirected: Boolean(delivered.redirected),
      actor: actor
    });

    return {
      success: true,
      annualOfferId: annualOfferId,
      cycleId: targetCycle,
      studentEmail: studentEmail,
      studentName: studentName,
      offeredQuarters: offeredQuarters,
      to: delivered.to,
      intendedTo: msg.to,
      redirected: Boolean(delivered.redirected),
      status: 'OFFER_SENT',
      offerToken: offerToken
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

function sendAnnualOffersBatch(payload) {
  const actor = assertAdmin_();
  const settings = getSettings_();
  const isArr = Array.isArray(payload);
  const p = isArr ? { studentEmails: payload } : (payload || {});
  const targetCycle = String(p.cycleId || settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  const safeModeActive = typeof resolveSafeModeActive_ === 'function'
    ? resolveSafeModeActive_(settings, targetCycle)
    : false;

  const allAsgs = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
  const allAnnual = readTabObjects_(CONFIG.TABS.ANNUAL_OFFERS);
  const candidates = buildAnnualOfferCandidates_(allAsgs, allAnnual, targetCycle);

  let targetEmails = [];
  if (Array.isArray(p.studentEmails) && p.studentEmails.length) {
    const seen = {};
    p.studentEmails.forEach(function (em) {
      const norm = String(em || '').trim().toLowerCase();
      if (norm && !seen[norm]) {
        seen[norm] = true;
        targetEmails.push(norm);
      }
    });
  } else {
    targetEmails = candidates
      .filter(function (c) { return c.offerStatus === 'NOT_SENT' && c.offeredQuarters.length > 0; })
      .map(function (c) { return c.studentEmail; });
  }

  const candByEmail = {};
  candidates.forEach(function (c) { candByEmail[c.studentEmail] = c; });

  let sent = 0;
  let failed = 0;
  const results = [];

  targetEmails.forEach(function (em) {
    const c = candByEmail[em] || null;
    try {
      const r = sendAnnualOfferEmail({
        cycleId: targetCycle,
        studentEmail: em,
        studentName: c ? c.studentName : em,
        offeredQuarters: c ? c.offeredQuarters : [],
        guaranteedQuarters: c ? c.guaranteedQuarters : []
      });
      sent++;
      results.push({
        studentEmail: em,
        studentName: r.studentName,
        annualOfferId: r.annualOfferId,
        ok: true,
        templateCode: 'TA-0',
        to: r.to,
        status: r.status
      });
    } catch (err) {
      failed++;
      results.push({
        studentEmail: em,
        ok: false,
        templateCode: 'TA-0',
        error: err && err.message ? err.message : String(err)
      });
    }
  });

  logAudit_('SEND_ANNUAL_TA_OFFERS_BATCH', 'Annual_Offers', targetCycle, '', sent + ' sent, ' + failed + ' failed', {
    actor: actor,
    safeModeActive: safeModeActive,
    requestedCount: targetEmails.length
  });

  return {
    success: failed === 0,
    sent: sent,
    failed: failed,
    safeModeActive: safeModeActive,
    results: results
  };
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
    planBatchEmailSend_,
    formatTimesheetTaName_,
    prefillTimesheetHeaderFields_,
    buildAnnualOfferCandidates_,
    composeAnnualOfferEmail_,
    composeAnnualDeclineAlertEmail_,
    getOfferViewData,
    getOfferByToken,
    respondToTaOffer,
    sendAnnualOfferEmail,
    sendAnnualOffersBatch
  };
}
