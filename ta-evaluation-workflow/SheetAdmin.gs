function C_() { return getConfig_(); }
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('TA Evaluation System')
    .addItem('Initialize Sheets', 'initializeSheets')
    .addSeparator()
    .addItem('Launch Selected Evaluation(s)', 'launchEvaluations')
    .addItem('Send Reminders / Check Escalations Now', 'runRemindersAndEscalations')
    .addSeparator()
    .addItem('Generate Sample Data', 'generateSampleData')
    .addSeparator()
    .addItem('View Audit Log (Last 50)', 'viewRecentAuditLog')
    .addItem('View Error Logs (Last 50)', 'viewRecentErrorLogs')
    .addSeparator()
    .addItem('View Dead Letter Queue', 'viewDeadLetterQueue')
    .addItem('Process Dead Letter Queue Now', 'processDeadLetterQueueNow')
    .addSeparator()
    .addItem('Run Health Check', 'runHealthCheckNow')
    .addItem('Check Alert Thresholds', 'checkAlertThresholdsNow')
    .addSeparator()
    .addItem('Protect Admin Sheets', 'protectAdminSheetsNow')
    .addItem('Regenerate Token for Evaluation', 'regenerateTokenPrompt')
    .addItem('Regenerate PDF for Evaluation', 'regeneratePdfPrompt')
    .addItem('Unlock & Extend Open Evaluations', 'unlockAndExtendOpenEvaluations')
    .addItem('Fix Corrupted Task Keys', 'fixCorruptedTaskKeys')
    .addSeparator()
    .addItem('Create/Refresh All Triggers', 'createAllTriggers')
    .addToUi();
}

function initializeSheets() {
  assertOwner_();
  ensureSchema_();
  ensureAuditLogSheet_();
  ensureLogsSheet_();
  ensureDeadLetterSheet_();
  ensureSettingsSheet_();
  logInfo_('SheetAdmin.initializeSheets', 'All sheets initialized successfully.');
}

function ensureSchema_() {
  const sheet = getMasterSheet_();
  const expectedHeaders = [
    'Evaluation_ID',
    'Course_Code',
    'Term',
    'Prof_Name',
    'Prof_Email',
    'TA_Name',
    'TA_Email',
    'Status',
    'Created_Date',
    'Completed_Date',
    'Last_Action_Date',
    'Reminder_Count',
    'Secure_Token',
    'Token_Expiry',
    'Data_Payload',
    'Final_PDF_Link',
    'Final_PDF_File_ID',
    'Payload_Version'
  ];

  const existingHeaders = sheet.getRange(1, 1, 1, expectedHeaders.length).getValues()[0];
  const needsUpdate = expectedHeaders.some((h, i) => existingHeaders[i] !== h);

  if (needsUpdate || sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, expectedHeaders.length, 150);
    Logger.log('Schema updated/created for TA_Evaluations');
  }
  return sheet;
}

function launchEvaluations() {
  assertOwner_();
  const sheet = ensureSchema_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    try { SpreadsheetApp.getUi().alert('No data rows found.'); } catch (e) {}
    return;
  }

  const headers = data[0];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  const now = new Date();
  const nowIso = now.toISOString();
  let launched = 0;
  const skipped = [];
  const unknownTerms = [];
  let nextIdNum = nextEvaluationNumber_(data, col);

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    // Trim so a stray space typed or pasted into the Status cell does not hide the row.
    const status = String(row[col.Status]).trim();

    if (status === C_().STATUSES.NOT_STARTED) {
      const problem = addressProblem_(row[col.Prof_Email], row[col.TA_Email]);
      if (problem) {
        skipped.push('Row ' + (r + 1) + ': ' + problem);
        continue;
      }
      if (!quarterEndDate_(row[col.Term])) {
        unknownTerms.push('Row ' + (r + 1) + ': "' + row[col.Term] + '"');
      }
      // Give the row an ID if the coordinator left Evaluation_ID blank.
      let evaluationId = String(row[col.Evaluation_ID] || '').trim();
      if (!evaluationId) {
        evaluationId = 'EVAL-' + nextIdNum++;
        sheet.getRange(r + 1, col.Evaluation_ID + 1).setValue(evaluationId);
      }
      const token = Utilities.getUuid();
      const rowTokenExpiryIso = computeTokenExpiryIso_(row[col.Term], now);
      const existingPayload = parsePayload_(col.Data_Payload !== undefined ? row[col.Data_Payload] : '');
      existingPayload.stepStartedAt = nowIso;

      sheet.getRange(r + 1, col.Secure_Token + 1).setValue(token);
      sheet.getRange(r + 1, col.Token_Expiry + 1).setValue(rowTokenExpiryIso);
      sheet.getRange(r + 1, col.Status + 1).setValue(C_().STATUSES.PROF_EVAL_PENDING);
      sheet.getRange(r + 1, col.Created_Date + 1).setValue(nowIso);
      sheet.getRange(r + 1, col.Last_Action_Date + 1).setValue(nowIso);
      sheet.getRange(r + 1, col.Reminder_Count + 1).setValue(0);
      if (col.Data_Payload !== undefined) {
        sheet.getRange(r + 1, col.Data_Payload + 1).setValue(JSON.stringify(existingPayload));
      }
      sheet.getRange(r + 1, col.Payload_Version + 1).setValue(C_().PAYLOAD_VERSION);

      logEvent_({
        action: C_().ACTIONS.LAUNCH,
        evaluationId,
        oldStatus: C_().STATUSES.NOT_STARTED,
        newStatus: C_().STATUSES.PROF_EVAL_PENDING,
        details: {}
      });

      sendProfEvaluationInvite_({
        evaluationId,
        token,
        courseCode: row[col.Course_Code],
        term: row[col.Term],
        profName: row[col.Prof_Name],
        profEmail: row[col.Prof_Email],
        taName: row[col.TA_Name],
        taEmail: row[col.TA_Email]
      });

      launched++;
    }
  }

  SpreadsheetApp.flush();
  const report = 'Launched ' + launched + ' evaluation(s).' + (skipped.length
    ? '\n\nNot launched (fix the row and launch again):\n' + skipped.join('\n')
    : '') + (unknownTerms.length
    ? '\n\nLaunched, but the Term is not in the quarter-end table, so due dates are ' + C_().DUE_DAYS + ' days from each step (write it like "Autumn 2026", or add the quarter to the Settings sheet):\n' + unknownTerms.join('\n')
    : '');
  try { SpreadsheetApp.getUi().alert(report); } catch (e) {}
  return launched;
}

/* The number after the highest existing EVAL-<number> ID, starting at 1001. */
function nextEvaluationNumber_(data, col) {
  let max = 1000;
  for (let r = 1; r < data.length; r++) {
    const m = String(data[r][col.Evaluation_ID] || '').trim().match(/^EVAL-(\d+)$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max + 1;
}

function generateSampleData() {
  assertOwner_();
  const sheet = ensureSchema_();
  // Sample rows use the account running this menu item for both roles, so the whole flow can be
  // tested by one person: the forms only open for the instructor and TA named in the row.
  // Evaluation_ID is left blank; Launch fills in the next free number.
  const me = activeEmail_();
  const sampleRows = [
    ['', 'CS 101', 'Autumn 2025', 'Dr. Smith', me, 'Alex Johnson', me, C_().STATUSES.NOT_STARTED, '', '', '', 0, '', '', '{}', '', '', C_().PAYLOAD_VERSION],
    ['', 'CS 102', 'Autumn 2025', 'Dr. Lee', me, 'Sam Chen', me, C_().STATUSES.NOT_STARTED, '', '', '', 0, '', '', '{}', '', '', C_().PAYLOAD_VERSION],
    ['', 'PHYS 121', 'Autumn 2025', 'Prof. Garcia', me, 'Jordan Kim', me, C_().STATUSES.NOT_STARTED, '', '', '', 0, '', '', '{}', '', '', C_().PAYLOAD_VERSION]
  ];

  sheet.getRange(sheet.getLastRow() + 1, 1, sampleRows.length, sampleRows[0].length).setValues(sampleRows);
  SpreadsheetApp.flush();
  try { SpreadsheetApp.getUi().alert('Sample data generated.'); } catch (e) {}
}

function escapeAdminHtml_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function viewRecentAuditLog() {
  assertOwner_();
  const entries = getRecentAuditLog_(50);
  if (entries.length === 0) {
    try { SpreadsheetApp.getUi().alert('Audit log is empty.'); } catch (e) {}
    return;
  }

  const html = entries.map(e => `<tr><td>${escapeAdminHtml_(e.Timestamp)}</td><td>${escapeAdminHtml_(e.Actor_Email)}</td><td>${escapeAdminHtml_(e.Action)}</td><td>${escapeAdminHtml_(e.Evaluation_ID)}</td><td>${escapeAdminHtml_(e.Old_Status)}</td><td>${escapeAdminHtml_(e.New_Status)}</td><td>${escapeAdminHtml_(e.Details)}</td><td>${escapeAdminHtml_(e.Client_IP)}</td></tr>`).join('');
  const output = HtmlService.createHtmlOutput(`
    <style>
      table { border-collapse: collapse; width: 100%; font-family: sans-serif; font-size: 12px; }
      th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
      th { background: #f5f5f5; }
    </style>
    <table>
      <tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Eval ID</th><th>Old Status</th><th>New Status</th><th>Details</th><th>Client IP</th></tr>
      ${html}
    </table>
  `).setWidth(1000).setHeight(600);
  try { SpreadsheetApp.getUi().showModalDialog(output, 'Recent Audit Log (Last 50)'); } catch (e) {}
}

function runRemindersAndEscalations() {
  assertOwner_();
  checkRemindersAndEscalations_();
  try { SpreadsheetApp.getUi().alert('Reminders and escalations check completed.'); } catch (e) {}
}

function viewRecentErrorLogs() {
  assertOwner_();
  const entries = getRecentErrors_(50);
  if (entries.length === 0) {
    try { SpreadsheetApp.getUi().alert('No error logs found.'); } catch (e) {}
    return;
  }

  const html = entries.map(e => `<tr><td>${escapeAdminHtml_(e.Timestamp)}</td><td>${escapeAdminHtml_(e.Level)}</td><td>${escapeAdminHtml_(e.Function)}</td><td>${escapeAdminHtml_(e.Message)}</td><td>${escapeAdminHtml_(e.Context_JSON)}</td><td>${escapeAdminHtml_(e.Actor_Email)}</td><td>${escapeAdminHtml_(e.Evaluation_ID)}</td><td>${escapeAdminHtml_(e.Duration_MS)}</td></tr>`).join('');
  const output = HtmlService.createHtmlOutput(`
    <style>
      table { border-collapse: collapse; width: 100%; font-family: sans-serif; font-size: 11px; }
      th, td { border: 1px solid #ddd; padding: 6px; text-align: left; }
      th { background: #f5f5f5; }
      td:nth-child(4) { max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    </style>
    <table>
      <tr><th>Timestamp</th><th>Level</th><th>Function</th><th>Message</th><th>Context</th><th>Actor</th><th>Eval ID</th><th>Duration (ms)</th></tr>
      ${html}
    </table>
  `).setWidth(1200).setHeight(600);
  try { SpreadsheetApp.getUi().showModalDialog(output, 'Recent Error Logs (Last 50)'); } catch (e) {}
}

function viewDeadLetterQueue() {
  assertOwner_();
  const stats = getDeadLetterStats_();
  const sheet = getDeadLetterSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    try { SpreadsheetApp.getUi().alert('Dead letter queue is empty.'); } catch (e) {}
    return;
  }

  const headers = data[0];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  const rows = data.slice(1).slice(-50).reverse();
  const html = rows.map(row => `<tr><td>${escapeAdminHtml_(row[col.ID])}</td><td>${escapeAdminHtml_(row[col.Created_Timestamp])}</td><td>${escapeAdminHtml_(row[col.Action])}</td><td>${escapeAdminHtml_(row[col.Status])}</td><td>${escapeAdminHtml_(row[col.Retry_Count])}/${escapeAdminHtml_(row[col.Max_Retries])}</td><td>${escapeAdminHtml_(row[col.Next_Retry_Timestamp])}</td><td>${escapeAdminHtml_(row[col.Error_Message])}</td><td>${escapeAdminHtml_(row[col.Last_Attempt_Error])}</td></tr>`).join('');

  const output = HtmlService.createHtmlOutput(`
    <div style="padding:16px;font-family:sans-serif;">
      <h3>Dead Letter Queue Stats</h3>
      <p>Pending: ${escapeAdminHtml_(stats.pending)} | Success: ${escapeAdminHtml_(stats.success)} | Max Retries Exceeded: ${escapeAdminHtml_(stats.maxRetries)} | Total: ${escapeAdminHtml_(stats.total)}</p>
      <h3>Recent Items (Last 50)</h3>
      <table style="border-collapse:collapse;width:100%;font-size:11px;">
        <tr style="background:#f5f5f5;"><th style="border:1px solid #ddd;padding:6px;">ID</th><th style="border:1px solid #ddd;padding:6px;">Created</th><th style="border:1px solid #ddd;padding:6px;">Action</th><th style="border:1px solid #ddd;padding:6px;">Status</th><th style="border:1px solid #ddd;padding:6px;">Retries</th><th style="border:1px solid #ddd;padding:6px;">Next Retry</th><th style="border:1px solid #ddd;padding:6px;">Error</th><th style="border:1px solid #ddd;padding:6px;">Last Error</th></tr>
        ${html}
      </table>
    </div>
  `).setWidth(1200).setHeight(600);
  try { SpreadsheetApp.getUi().showModalDialog(output, 'Dead Letter Queue'); } catch (e) {}
}

function processDeadLetterQueueNow() {
  assertOwner_();
  const result = processDeadLetterQueue_();
  try { SpreadsheetApp.getUi().alert(`DLQ Processing Complete\nProcessed: ${result.processed}\nSucceeded: ${result.succeeded}\nFailed: ${result.failed}`); } catch (e) {}
  return result;
}

function runHealthCheckNow() {
  assertOwner_();
  const health = runHealthCheck_();
  const output = HtmlService.createHtmlOutput(`
    <div style="padding:16px;font-family:sans-serif;font-size:13px;">
      <h3>Health Check Result</h3>
      <p><strong>Status:</strong> <span style="color:${health.status === 'healthy' ? '#28A745' : '#FD7E14'};font-weight:bold;">${escapeAdminHtml_(String(health.status || '').toUpperCase())}</span></p>
      <p><strong>Timestamp:</strong> ${escapeAdminHtml_(health.timestamp)}</p>
      <p><strong>Total Evaluations:</strong> ${escapeAdminHtml_(health.evaluations.total)}</p>
      <p><strong>By Status:</strong> ${escapeAdminHtml_(JSON.stringify(health.evaluations.byStatus, null, 2))}</p>
      <p><strong>DLQ:</strong> ${escapeAdminHtml_(JSON.stringify(health.deadLetterQueue))}</p>
      <p><strong>Triggers Healthy:</strong> ${health.triggers.healthy ? 'Yes' : 'No (Missing: ' + escapeAdminHtml_(health.triggers.missing.join(', ')) + ')'}</p>
      <p><strong>Quota Max Usage:</strong> ${escapeAdminHtml_(health.quota.maxUsagePct)}%</p>
      <p><strong>Checks:</strong> ${escapeAdminHtml_(JSON.stringify(health.checks, null, 2))}</p>
      ${health.warnings ? `<p style="color:#FD7E14;"><strong>Warnings:</strong> ${escapeAdminHtml_(health.warnings.join('; '))}</p>` : ''}
      ${health.degradedChecks ? `<p style="color:#FD7E14;"><strong>Degraded Checks:</strong> ${escapeAdminHtml_(health.degradedChecks.join(', '))}</p>` : ''}
    </div>
  `).setWidth(700).setHeight(600);
  try { SpreadsheetApp.getUi().showModalDialog(output, 'Health Check'); } catch (e) {}
}

function checkAlertThresholdsNow() {
  assertOwner_();
  const alerts = checkAlertThresholds_();
  if (alerts.length === 0) {
    try { SpreadsheetApp.getUi().alert('No alerts triggered. All systems nominal.'); } catch (e) {}
    return;
  }

  const html = alerts.map(a => `<tr><td>${escapeAdminHtml_(a.type)}</td><td style="color:${a.severity === 'CRITICAL' ? '#DC3545' : (a.severity === 'HIGH' ? '#FD7E14' : '#FFC107')}">${escapeAdminHtml_(a.severity)}</td><td>${escapeAdminHtml_(a.message)}</td></tr>`).join('');
  const output = HtmlService.createHtmlOutput(`
    <div style="padding:16px;font-family:sans-serif;">
      <h3>Alerts Triggered (${alerts.length})</h3>
      <table style="border-collapse:collapse;width:100%;font-size:12px;">
        <tr style="background:#f5f5f5;"><th style="border:1px solid #ddd;padding:8px;">Type</th><th style="border:1px solid #ddd;padding:8px;">Severity</th><th style="border:1px solid #ddd;padding:8px;">Message</th></tr>
        ${html}
      </table>
    </div>
  `).setWidth(900).setHeight(400);
  try { SpreadsheetApp.getUi().showModalDialog(output, 'Alert Thresholds Check'); } catch (e) {}
}

function createAllTriggers() {
  assertOwner_();
  createDailyTrigger_();
  createDeadLetterTrigger_();
  createAlertingTrigger_();
  logInfo_('SheetAdmin.createAllTriggers', 'All triggers created/refreshed');
}

function protectAdminSheetsNow() {
  assertOwner_();
  const applied = protectAdminSheets_();
  const msg = applied === false
    ? 'Sheet protection is disabled in Settings (SECURITY.SHEET_PROTECTION_ENABLED = FALSE).'
    : 'Admin sheet protection applied.';
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) {}
}

function regenerateTokenPrompt() {
  assertOwner_();
  try {
    const ui = SpreadsheetApp.getUi();
    const response = ui.prompt('Regenerate Token', 'Enter Evaluation ID:', ui.ButtonSet.OK_CANCEL);
    if (response.getSelectedButton() !== ui.Button.OK) return;

    const evaluationId = response.getResponseText().trim();
    if (!evaluationId) {
      ui.alert('Evaluation ID is required.');
      return;
    }

    const rotated = rotateToken_(evaluationId);
    if (rotated) {
      const note = rotated.reopened ? '\nStatus reopened from ESCALATED to: ' + rotated.status : '\nStatus: ' + rotated.status;
      const sendChoice = ui.alert(
        'Token Regenerated for ' + evaluationId,
        'New Link:\n' + rotated.link + note + '\nExpires: ' + rotated.expiry +
          '\n\nEmail this new link to the responsible participant now?',
        ui.ButtonSet.YES_NO
      );
      if (sendChoice === ui.Button.YES) {
        const freshRow = findRowByEvaluationId_(evaluationId);
        if (freshRow && stageActionForStatus_(effectiveStatusForAccess_(freshRow))) {
          sendReminderForRow_(freshRow, Number(freshRow.reminderCount) || 0);
          ui.alert('Fresh link emailed for ' + evaluationId + '.');
        }
      }
    } else {
      ui.alert('Evaluation not found: ' + evaluationId);
    }
  } catch (e) {}
}

/**
 * SEC-07: Owner-only Sheets menu replacement for the removed GET ?action=regen_pdf endpoint.
 */
function regeneratePdfPrompt() {
  assertOwner_();
  try {
    const ui = SpreadsheetApp.getUi();
    const response = ui.prompt('Regenerate PDF', 'Enter Evaluation ID:', ui.ButtonSet.OK_CANCEL);
    if (response.getSelectedButton() !== ui.Button.OK) return;

    const evaluationId = response.getResponseText().trim();
    if (!evaluationId) {
      ui.alert('Evaluation ID is required.');
      return;
    }

    const row = findRowByEvaluationId_(evaluationId);
    if (!row) {
      ui.alert('Evaluation ID not found: ' + evaluationId);
      return;
    }

    const result = generateAndDistributePdf_(row, { enqueue: false, forceRebuild: true });
    if (result && result.success) {
      ui.alert('PDF Regenerated for ' + evaluationId + '\n\nFile URL:\n' + (result.fileUrl || result.fileId || 'Created'));
    } else {
      ui.alert('PDF regeneration failed for ' + evaluationId + ':\n' + ((result && result.error) || 'Unknown error'));
    }
  } catch (e) {
    Logger.log('regeneratePdfPrompt error: ' + e.message);
  }
}

/* Reopens any legacy ESCALATED rows and extends Token_Expiry in-place (keeping existing emailed
   links valid) across all open evaluations. Useful after editing deadlines in Settings. */
function unlockAndExtendOpenEvaluations() {
  assertOwner_();
  const m = readMasterRows_();
  const openStatuses = [
    C_().STATUSES.PROF_EVAL_PENDING,
    C_().STATUSES.TA_RESPONSE_PENDING,
    C_().STATUSES.PROF_SIGN_PENDING,
    C_().STATUSES.ESCALATED
  ];
  const now = new Date();
  let extended = 0;
  let reopened = 0;
  let scanned = 0;

  for (let r = 1; r < m.data.length; r++) {
    const row = rowObject_(m.data, m.col, r);
    if (!row.evaluationId || openStatuses.indexOf(row.status) === -1) continue;
    scanned++;
    const res = extendTokenExpiryInPlace_(row.evaluationId, now);
    if (res) {
      if (res.extended) extended++;
      if (res.reopened) reopened++;
    }
  }

  const msg = 'Checked ' + scanned + ' open evaluation(s).\nExtended Token_Expiry on: ' + extended +
    '\nReopened from ESCALATED: ' + reopened +
    '\n\nExisting emailed links remain valid.';
  logInfo_('SheetAdmin.unlockAndExtendOpenEvaluations', msg, { scanned, extended, reopened });
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) {}
  return { scanned: scanned, extended: extended, reopened: reopened };
}

function testSendEmail_() {
  try {
    GmailApp.sendEmail(C_().ADMIN_EMAIL, 'TA Evaluation Test', 'This is a test email from the TA Evaluation System at ' + new Date().toISOString());
    logInfo_('testSendEmail', 'Test email sent successfully');
    return 'OK: email sent';
  } catch (err) {
    logError_('testSendEmail', err.message, { error: err.message, stack: err.stack });
    return 'FAIL: ' + err.message;
  }
}

function fixCorruptedTaskKeys() {
  assertOwner_();
  var sheet = getMasterSheet_();
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return 'No data rows.';

  var headers = data[0];
  var col = {};
  headers.forEach(function(h, i) { col[h] = i; });

  var fixed = 0;
  for (var r = 1; r < data.length; r++) {
    var raw = data[r][col.Data_Payload];
    if (!raw) continue;
    var payload;
    try { payload = JSON.parse(raw); } catch(e) { continue; }
    if (!payload || !payload.taskStatus) continue;

    var changed = false;
    var newTaskStatus = {};
    var keys = Object.keys(payload.taskStatus);
    for (var k = 0; k < keys.length; k++) {
      var oldKey = keys[k];
      var newKey = oldKey
        .replace(/&apos;/g, "'")
        .replace(/&#x2F;/g, '/')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#x27;/g, "'")
        .replace(/&nbsp;/g, ' ');
      newTaskStatus[newKey] = payload.taskStatus[oldKey];
      if (newKey !== oldKey) changed = true;
    }

    if (changed) {
      payload.taskStatus = newTaskStatus;
      sheet.getRange(r + 1, col.Data_Payload + 1).setValue(JSON.stringify(payload));
      fixed++;
    }
  }

  SpreadsheetApp.flush();
  var msg = 'Fixed ' + fixed + ' row(s) with corrupted taskStatus keys.';
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) {}
  return msg;
}