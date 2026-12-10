function C_() { return getConfig_(); }
const DLQ_ACTIONS = {
  SEND_EMAIL: 'SEND_EMAIL',
  GENERATE_PDF: 'GENERATE_PDF',
  SEND_REMINDER: 'SEND_REMINDER',
  SEND_ESCALATION: 'SEND_ESCALATION',
  SEND_COMPLETION: 'SEND_COMPLETION'
};

function ensureDeadLetterSheet_() {
  const sheet = getDeadLetterSheet_();
  if (HEADERS_CHECKED_.dlq) return sheet;
  HEADERS_CHECKED_.dlq = true;
  const headers = [
    'ID',
    'Created_Timestamp',
    'Action',
    'Payload_JSON',
    'Error_Message',
    'Error_Stack',
    'Retry_Count',
    'Max_Retries',
    'Next_Retry_Timestamp',
    'Status',
    'Last_Attempt_Timestamp',
    'Last_Attempt_Error'
  ];
  const existing = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  const needsHeaders = existing.some((h, i) => h !== headers[i]);
  if (needsHeaders || sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, headers.length, 180);
  }
  return sheet;
}

function enqueueDeadLetter_(action, payload, error, maxRetries = C_().DEAD_LETTER_MAX_RETRIES) {
  const sheet = ensureDeadLetterSheet_();
  const id = 'DLQ_' + Utilities.getUuid();
  const now = new Date();
  const delayMs = C_().DEAD_LETTER_BASE_DELAY_MS;
  const nextRetry = new Date(now.getTime() + delayMs);

  const row = [
    id,
    now.toISOString(),
    action,
    JSON.stringify(payload),
    error.message || String(error),
    error.stack || '',
    0,
    maxRetries,
    nextRetry.toISOString(),
    'PENDING',
    '',
    ''
  ];

  const cleanRow = typeof sanitizeSheetRow_ === 'function' ? sanitizeSheetRow_(row) : row;
  sheet.appendRow(cleanRow);
  SpreadsheetApp.flush();

  logWarn_('DeadLetterQueue.enqueueDeadLetter', `Enqueued failed ${action}`, { id, action, error: error.message, maxRetries }, { evaluationId: payload.evaluationId });
  return id;
}

/* 10-minute trigger. It runs only for a real trigger event or for the script owner. */
function processDeadLetterQueue(e) {
  assertTriggerOrOwner_(e, 'processDeadLetterQueue');
  const result = processDeadLetterQueue_();
  // Safety net for the background PDF: build any PDF still waiting after its one-off trigger.
  try { generatePendingPdfs_(); } catch (err) { logError_('DeadLetterQueue.processDeadLetterQueue', 'Pending PDF run failed', { error: err.message }); }
  return result;
}

function processDeadLetterQueue_() {
  const sheet = ensureDeadLetterSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { processed: 0, succeeded: 0, failed: 0 };

  const headers = data[0];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  const now = new Date();
  let processed = 0, succeeded = 0, failed = 0;

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    const status = row[col.Status];
    const retryCount = row[col.Retry_Count];
    const maxRetries = row[col.Max_Retries];
    const nextRetryStr = row[col.Next_Retry_Timestamp];

    if (status !== 'PENDING') continue;
    if (retryCount >= maxRetries) {
      updateDeadLetterStatus_(r + 1, col, 'MAX_RETRIES_EXCEEDED', now, 'Max retries exceeded');
      // Wave AH2: Preserve Payload_JSON on MAX_RETRIES_EXCEEDED so requeueDeadLetter_() can recover emails/PDFs
      failed++;
      continue;
    }

    const nextRetry = new Date(nextRetryStr);
    if (nextRetry > now) continue;

    processed++;
    const action = row[col.Action];
    const payload = JSON.parse(row[col.Payload_JSON] || '{}');

    try {
      let result;
      switch (action) {
        case DLQ_ACTIONS.SEND_EMAIL:
          result = executeEmailRetry_(payload);
          break;
        case DLQ_ACTIONS.GENERATE_PDF:
          result = executePdfRetry_(payload);
          break;
        case DLQ_ACTIONS.SEND_REMINDER:
          result = executeReminderRetry_(payload);
          break;
        case DLQ_ACTIONS.SEND_ESCALATION:
          result = executeEscalationRetry_(payload);
          break;
        case DLQ_ACTIONS.SEND_COMPLETION:
          result = executeCompletionRetry_(payload);
          break;
        default:
          throw new Error('Unknown DLQ action: ' + action);
      }

      if (result && result.success === false) {
        throw new Error(result.error || 'Retry returned failure');
      }

      updateDeadLetterStatus_(r + 1, col, 'SUCCESS', now, '');
      sheet.getRange(r + 1, col.Payload_JSON + 1).setValue('');
      succeeded++;
      logInfo_('DeadLetterQueue.processDeadLetterQueue', `Retry succeeded for ${action}`, { id: row[col.ID], action }, { evaluationId: payload.evaluationId });
    } catch (err) {
      const newRetryCount = retryCount + 1;
      const nextRetry = new Date(now.getTime() + C_().DEAD_LETTER_BASE_DELAY_MS * Math.pow(2, newRetryCount));
      const newStatus = newRetryCount >= maxRetries ? 'MAX_RETRIES_EXCEEDED' : 'PENDING';

      sheet.getRange(r + 1, col.Retry_Count + 1).setValue(newRetryCount);
      sheet.getRange(r + 1, col.Next_Retry_Timestamp + 1).setValue(nextRetry.toISOString());
      sheet.getRange(r + 1, col.Last_Attempt_Timestamp + 1).setValue(now.toISOString());
      sheet.getRange(r + 1, col.Last_Attempt_Error + 1).setValue(err.message);
      sheet.getRange(r + 1, col.Status + 1).setValue(newStatus);
      // Wave AH2: Preserve Payload_JSON on MAX_RETRIES_EXCEEDED so requeueDeadLetter_() can recover failed items

      failed++;
      logError_('DeadLetterQueue.processDeadLetterQueue', `Retry failed for ${action}`, { id: row[col.ID], action, error: err.message, retryCount: newRetryCount, nextRetry: nextRetry.toISOString() }, { evaluationId: payload.evaluationId });

      if (newStatus === 'MAX_RETRIES_EXCEEDED') {
        sendAdminAlert_({
          subject: 'Dead Letter Queue: Max Retries Exceeded',
          body: `Action: ${action}\nID: ${row[col.ID]}\nEvaluation: ${payload.evaluationId || 'N/A'}\nError: ${err.message}\nStack: ${err.stack}\nRetries: ${newRetryCount}`
        });
      }
    }
  }

  SpreadsheetApp.flush();
  logInfo_('DeadLetterQueue.processDeadLetterQueue', 'DLQ processing complete', { processed, succeeded, failed });
  return { processed, succeeded, failed };
}

function updateDeadLetterStatus_(rowNum, col, status, timestamp, error) {
  const sheet = getDeadLetterSheet_();
  sheet.getRange(rowNum, col.Status + 1).setValue(status);
  sheet.getRange(rowNum, col.Last_Attempt_Timestamp + 1).setValue(timestamp.toISOString());
  if (error) sheet.getRange(rowNum, col.Last_Attempt_Error + 1).setValue(error);
}

function rebuildAndSendEvalEmail_(payload) {
  const evalId = String((payload && payload.evaluationId) || '').trim();
  const stage = String((payload && payload.stage) || '').trim().toUpperCase();
  const kind = String((payload && payload.kind) || 'invite').trim().toLowerCase();
  const row = (evalId && typeof findRowByEvaluationId_ === 'function')
    ? findRowByEvaluationId_(evalId)
    : null;
  if (!row) {
    throw new Error('Cannot retry email: master row not found for ' + (evalId || '(missing ID)'));
  }
  const currentStatus = String(row.status || '').trim().toUpperCase();
  if (kind === 'escalation') {
    return sendEscalationEmail_({
      adminEmail: C_().ADMIN_EMAIL,
      evaluationId: row.evaluationId,
      courseCode: row.courseCode,
      term: row.term,
      profName: row.profName,
      taName: row.taName,
      pendingStage: stage || currentStatus,
      daysOverdue: payload.daysOverdue != null ? payload.daysOverdue : ''
    }, { enqueue: false });
  }
  // If evaluation has already progressed past the queued stage, skip cleanly without re-sending stale links.
  if (stage && currentStatus && currentStatus !== stage) {
    if (typeof logInfo_ === 'function') {
      logInfo_('DeadLetterQueue.rebuildAndSendEvalEmail', 'Skipping stale email retry because evaluation moved to ' + currentStatus, {
        evaluationId: evalId, queuedStage: stage, currentStatus: currentStatus, kind: kind
      }, { evaluationId: evalId });
    }
    return { success: true, skipped: true };
  }
  const activeStage = stage || currentStatus;
  if (kind === 'reminder') {
    const actionMap = {
      PROF_EVAL_PENDING: { email: row.profEmail, name: row.profName, queryAction: 'prof_eval' },
      TA_RESPONSE_PENDING: { email: row.taEmail, name: row.taName, queryAction: 'ta_respond' },
      PROF_SIGN_PENDING: { email: row.profEmail, name: row.profName, queryAction: 'prof_sign' }
    };
    const info = actionMap[activeStage];
    if (!info) return { success: true, skipped: true };
    const link = C_().APP_URL + '?action=' + info.queryAction + '&token=' + row.secureToken;
    return sendReminderEmail_({
      email: info.email,
      name: info.name,
      action: activeStage,
      link: link,
      evaluationId: row.evaluationId,
      courseCode: row.courseCode,
      term: row.term,
      reminderCount: payload.reminderCount != null ? payload.reminderCount : (Number(row.reminderCount) || 1),
      taName: row.taName,
      profName: row.profName,
      tokenExpiry: row.tokenExpiry,
      stepStartedAt: row.lastActionDate
    }, { enqueue: false });
  }
  if (activeStage === 'PROF_EVAL_PENDING') {
    return sendProfEvaluationInvite_({
      evaluationId: row.evaluationId, token: row.secureToken, courseCode: row.courseCode,
      term: row.term, profName: row.profName, profEmail: row.profEmail, taName: row.taName
    }, { enqueue: false });
  }
  if (activeStage === 'TA_RESPONSE_PENDING') {
    return sendTAResponseInvite_({
      evaluationId: row.evaluationId, token: row.secureToken, courseCode: row.courseCode,
      term: row.term, profName: row.profName, taName: row.taName, taEmail: row.taEmail
    }, { enqueue: false });
  }
  if (activeStage === 'PROF_SIGN_PENDING') {
    return sendProfSignInvite_({
      evaluationId: row.evaluationId, token: row.secureToken, courseCode: row.courseCode,
      term: row.term, profName: row.profName, profEmail: row.profEmail, taName: row.taName
    }, { enqueue: false });
  }
  return { success: true, skipped: true };
}

function executeEmailRetry_(payload) {
  if (payload && payload.evaluationId && (payload.stage || payload.kind) && !payload.emailParams) {
    return rebuildAndSendEvalEmail_(payload);
  }
  const params = (payload && payload.emailParams) || payload;
  rawSendEmail_(params);
}

function executePdfRetry_(payload) {
  return generateAndDistributePdf_(payload, { enqueue: false });
}

function executeReminderRetry_(payload) {
  if (payload && payload.evaluationId && (payload.stage || payload.kind) && !payload.emailParams) {
    return rebuildAndSendEvalEmail_(Object.assign({ kind: 'reminder' }, payload));
  }
  rawSendEmail_((payload && payload.emailParams) || payload);
}

function executeEscalationRetry_(payload) {
  if (payload && payload.evaluationId && (payload.stage || payload.kind) && !payload.emailParams) {
    return rebuildAndSendEvalEmail_(Object.assign({ kind: 'escalation' }, payload));
  }
  rawSendEmail_((payload && payload.emailParams) || payload);
}

function fileInArchiveFolder_(file, archiveFolderId) {
  if (!file || !archiveFolderId) return false;
  try {
    if (typeof file.isTrashed === 'function' && file.isTrashed()) return false;
    if (typeof file.getParents !== 'function') return false;
    const parents = file.getParents();
    while (parents && parents.hasNext()) {
      const parent = parents.next();
      if (parent && typeof parent.getId === 'function' && parent.getId() === archiveFolderId) {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

function executeCompletionRetry_(payload) {
  const evaluationId = payload && payload.evaluationId;
  // SEC-02 & Wave AW Part 4: Never trust fileId, recipient emails, or stale HTML from mutable Dead_Letter_Queue Payload_JSON.
  // Resolve authoritative row & finalPdfFileId from the master sheet and rebuild email content if omitted.
  const row = (evaluationId && typeof findRowByEvaluationId_ === 'function')
    ? findRowByEvaluationId_(evaluationId)
    : null;
  if (!row) {
    throw new Error('Cannot retry completion email: master row not found for ' + String(evaluationId || '(missing ID)'));
  }
  const built = (typeof buildCompletionEmail_ === 'function') ? buildCompletionEmail_(row) : null;
  const subject = (built && built.subject) || (payload && payload.subject) || ('[TA Evaluation] Signed: ' + row.taName);
  const htmlBody = (built && built.htmlBody) || (payload && payload.htmlBody) || '';
  const body = (built && built.body) || (payload && payload.body) || '';
  const profEmail = row.profEmail;
  const taEmail = row.taEmail;
  const cc = completionCc_(profEmail, taEmail);
  const authFileId = String(row.finalPdfFileId || '').trim();
  const archiveFolderId = String(C_().ARCHIVE_FOLDER_ID || '').trim();
  let pdfBlob = null;
  if (authFileId && archiveFolderId) {
    try {
      const file = DriveApp.getFileById(authFileId);
      if (fileInArchiveFolder_(file, archiveFolderId)) {
        pdfBlob = file.getBlob().getAs('application/pdf');
      }
    } catch (e) {
      pdfBlob = null;
    }
  }
  if (pdfBlob) {
    GmailApp.sendEmail([profEmail, taEmail].join(','), subject, body || '', mailOptions_({ htmlBody: htmlBody, attachments: [pdfBlob], cc: cc }));
  } else {
    return generateAndDistributePdf_({ evaluationId: evaluationId }, { enqueue: false });
  }
}

function getDeadLetterStats_() {
  const sheet = ensureDeadLetterSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { pending: 0, success: 0, maxRetries: 0, total: 0 };

  const headers = data[0];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  let pending = 0, success = 0, maxRetries = 0;
  for (let r = 1; r < data.length; r++) {
    const status = data[r][col.Status];
    if (status === 'PENDING') pending++;
    else if (status === 'SUCCESS') success++;
    else if (status === 'MAX_RETRIES_EXCEEDED') maxRetries++;
  }
  return { pending, success, maxRetries, total: data.length - 1 };
}

function requeueDeadLetter_(id) {
  const sheet = ensureDeadLetterSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return false;

  const headers = data[0];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  for (let r = 1; r < data.length; r++) {
    if (data[r][col.ID] === id) {
      const now = new Date();
      sheet.getRange(r + 1, col.Status + 1).setValue('PENDING');
      sheet.getRange(r + 1, col.Retry_Count + 1).setValue(0);
      sheet.getRange(r + 1, col.Next_Retry_Timestamp + 1).setValue(now.toISOString());
      sheet.getRange(r + 1, col.Last_Attempt_Timestamp + 1).setValue('');
      sheet.getRange(r + 1, col.Last_Attempt_Error + 1).setValue('');
      SpreadsheetApp.flush();
      logInfo_('DeadLetterQueue.requeueDeadLetter', `Requeued DLQ item`, { id });
      return true;
    }
  }
  return false;
}

function createDeadLetterTrigger_() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'processDeadLetterQueue') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('processDeadLetterQueue')
    .timeBased()
    .everyMinutes(10)
    .create();
}
/* Deletes finished queue entries (succeeded or out of retries) older than the given number of days. */
function pruneDeadLetters_(daysToKeep) {
  const sheet = ensureDeadLetterSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return 0;
  const col = {};
  data[0].forEach(function(h, i) { col[h] = i; });
  const cutoff = Date.now() - daysToKeep * 24 * 60 * 60 * 1000;
  const keep = data.slice(1).filter(function(row) {
    if (row[col.Status] === 'PENDING') return true;
    const t = new Date(row[col.Created_Timestamp]).getTime();
    return isNaN(t) || t >= cutoff;
  });
  const deleted = data.length - 1 - keep.length;
  if (deleted > 0) {
    sheet.getRange(2, 1, data.length - 1, data[0].length).clearContent();
    if (keep.length) {
      const safeKeep = typeof sanitizeSheetRow_ === 'function' ? keep.map(sanitizeSheetRow_) : keep;
      sheet.getRange(2, 1, safeKeep.length, data[0].length).setValues(safeKeep);
    }
    SpreadsheetApp.flush();
  }
  return deleted;
}
