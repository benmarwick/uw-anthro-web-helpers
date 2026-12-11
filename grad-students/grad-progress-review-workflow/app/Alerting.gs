
/* Hourly trigger. It runs only for a real trigger event or for the script owner. */
function checkAlertThresholds(e) {
  assertTriggerOrOwner_(e, 'checkAlertThresholds');
  return checkAlertThresholds_();
}

function checkAlertThresholds_() {
  const alerts = [];

  alerts.push(...checkPdfFailureRate_());
  alerts.push(...checkEmailFailureRate_());
  alerts.push(...checkTriggerHealth_());
  alerts.push(...checkQuotaUsage_());
  alerts.push(...checkDeadLetterBacklog_());
  alerts.push(...checkStaleEvaluations_());

  if (alerts.length > 0) {
    sendAlertSummary_(alerts);
  }

  return alerts;
}

function checkPdfFailureRate_() {
  const alerts = [];
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const logs = queryLogs_({
    level: 'ERROR',
    function: 'PdfEngine',
    startDate: oneHourAgo.toISOString()
  });

  const pdfFailures = logs.filter(l =>
    l.Message.includes('PDF') || l.Message.includes('generateAndDistributePdf')
  ).length;

  if (pdfFailures >= C_().ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR) {
    alerts.push({
      type: 'PDF_FAILURE_RATE',
      severity: 'HIGH',
      message: `PDF generation failures in last hour: ${pdfFailures} (threshold: ${C_().ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR})`,
      count: pdfFailures,
      threshold: C_().ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR,
      window: '1 hour'
    });
    logWarn_('Alerting.checkPdfFailureRate', 'PDF failure rate threshold exceeded', { count: pdfFailures, threshold: C_().ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR });
  }
  return alerts;
}

function checkEmailFailureRate_() {
  const alerts = [];
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const logs = queryLogs_({
    level: 'ERROR',
    function: 'EmailEngine',
    startDate: oneHourAgo.toISOString()
  });

  const emailFailures = logs.length;

  if (emailFailures >= C_().ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR) {
    alerts.push({
      type: 'EMAIL_FAILURE_RATE',
      severity: 'HIGH',
      message: `Email failures in last hour: ${emailFailures} (threshold: ${C_().ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR})`,
      count: emailFailures,
      threshold: C_().ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR,
      window: '1 hour'
    });
    logWarn_('Alerting.checkEmailFailureRate', 'Email failure rate threshold exceeded', { count: emailFailures, threshold: C_().ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR });
  }
  return alerts;
}

function checkTriggerHealth_() {
  const alerts = [];
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const logs = queryLogs_({
    level: 'ERROR',
    startDate: oneDayAgo.toISOString()
  });

  const triggerFailures = logs.filter(l =>
    l.Function.includes('Automation') || l.Function.includes('dailyRun') ||
    l.Function.includes('DeadLetterQueue') || l.Function.includes('processDeadLetterQueue')
  ).length;

  if (triggerFailures >= C_().ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY) {
    alerts.push({
      type: 'TRIGGER_FAILURE_RATE',
      severity: 'HIGH',
      message: `Trigger failures in last 24 hours: ${triggerFailures} (threshold: ${C_().ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY})`,
      count: triggerFailures,
      threshold: C_().ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY,
      window: '24 hours'
    });
    logWarn_('Alerting.checkTriggerHealth', 'Trigger failure rate threshold exceeded', { count: triggerFailures, threshold: C_().ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY });
  }

  const triggers = ScriptApp.getProjectTriggers();
  /* The triggers createTriggers_() (Automation.gs) makes. */
  const expected = ['dailyRun', 'processDeadLetterQueue', 'checkAlertThresholds'];
  const found = triggers.map(t => t.getHandlerFunction());
  const missing = expected.filter(f => !found.includes(f));

  if (missing.length > 0) {
    alerts.push({
      type: 'MISSING_TRIGGERS',
      severity: 'CRITICAL',
      message: `Missing expected triggers: ${missing.join(', ')}`,
      missing
    });
    logError_('Alerting.checkTriggerHealth', 'Missing expected triggers', { missing });
  }
  return alerts;
}

function checkQuotaUsage_() {
  const alerts = [];
  const quota = getQuotaStatus_();

  if (quota.maxUsagePct > C_().ALERT_THRESHOLDS.QUOTA_USAGE_PCT) {
    alerts.push({
      type: 'QUOTA_HIGH',
      severity: 'WARNING',
      message: `Quota usage at ${quota.maxUsagePct}% (threshold: ${C_().ALERT_THRESHOLDS.QUOTA_USAGE_PCT}%)`,
      usagePct: quota.maxUsagePct,
      threshold: C_().ALERT_THRESHOLDS.QUOTA_USAGE_PCT,
      details: quota
    });
    logWarn_('Alerting.checkQuotaUsage', 'Quota usage threshold exceeded', { usagePct: quota.maxUsagePct, threshold: C_().ALERT_THRESHOLDS.QUOTA_USAGE_PCT });
  }
  return alerts;
}

function checkDeadLetterBacklog_() {
  const alerts = [];
  const dlqStats = getDeadLetterStats_();

  if (dlqStats.pending > 50) {
    alerts.push({
      type: 'DLQ_BACKLOG',
      severity: 'WARNING',
      message: `Dead letter queue backlog: ${dlqStats.pending} pending items`,
      pending: dlqStats.pending,
      maxRetriesExceeded: dlqStats.maxRetries
    });
    logWarn_('Alerting.checkDeadLetterBacklog', 'DLQ backlog threshold exceeded', { pending: dlqStats.pending });
  }

  if (dlqStats.maxRetries > 10) {
    alerts.push({
      type: 'DLQ_MAX_RETRIES_HIGH',
      severity: 'HIGH',
      message: `Dead letter queue: ${dlqStats.maxRetries} items exceeded max retries`,
      maxRetriesExceeded: dlqStats.maxRetries
    });
    logError_('Alerting.checkDeadLetterBacklog', 'DLQ max retries exceeded threshold', { maxRetriesExceeded: dlqStats.maxRetries });
  }
  return alerts;
}

/* Reviews that are past their due date and have sat in a pending stage for more than 14 days without
   any update (or stuck in PDF_GENERATING). Respects summer quiet for annual reviews and a 24-hour
   cooldown so normal annual windows or prolonged delays do not trigger hourly alert storms. */
function checkStaleEvaluations_() {
  const alerts = [];
  const rows = readTable_(C_().SHEETS.REVIEWS);
  const pending = ['STUDENT_PENDING', 'ADVISOR_PENDING', 'PROGRAM_PENDING', 'STUDENT_ACK_PENDING', 'PDF_GENERATING'];
  const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const today = typeof todayIso_ === 'function' ? todayIso_() : new Date().toISOString().slice(0, 10);
  const quiet = typeof inSummerQuiet_ === 'function' && inSummerQuiet_(today);
  let staleCount = 0;
  rows.forEach(function(r) {
    if (pending.indexOf(r.Status) === -1 || !r.Updated_At) return;
    if (quiet && r.Type === 'ANNUAL') return;
    if (r.Status !== 'PDF_GENERATING') {
      const due = String(r.Due_Date || '').slice(0, 10);
      if (!due || due >= today) return;
    }
    if (new Date(r.Updated_At).getTime() < cutoff) staleCount++;
  });
  if (staleCount > 20) {
    const cooldownMs = 24 * 60 * 60 * 1000;
    let props = null;
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      try { props = PropertiesService.getScriptProperties(); } catch (e) { props = null; }
    }
    const lastAlertMs = props ? Number(props.getProperty('LAST_STALE_REVIEWS_ALERT_MS') || 0) : 0;
    if (lastAlertMs && Date.now() - lastAlertMs < cooldownMs) return alerts;
    if (props) { try { props.setProperty('LAST_STALE_REVIEWS_ALERT_MS', String(Date.now())); } catch (e) {} }
    alerts.push({ type: 'STALE_REVIEWS', severity: 'WARNING', message: staleCount + ' overdue reviews stale (>14 days no activity)', count: staleCount });
    logWarn_('Alerting.checkStaleEvaluations', 'Stale reviews threshold exceeded', { count: staleCount });
  }
  return alerts;
}

function sendAlertSummary_(alerts) {
  const critical = alerts.filter(a => a.severity === 'CRITICAL');
  const high = alerts.filter(a => a.severity === 'HIGH');
  const warning = alerts.filter(a => a.severity === 'WARNING');

  const escAlert = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const subject = `[ALERT] Graduate Review System: ${critical.length} Critical, ${high.length} High, ${warning.length} Warning`;
  const htmlBody = `
    <h2>Graduate Review System - Alert Summary</h2>
    <p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>

    ${critical.length > 0 ? `
    <h3 style="color:#DC3545;">🔴 Critical (${critical.length})</h3>
    <ul>${critical.map(a => `<li><strong>${escAlert(a.type)}:</strong> ${escAlert(a.message)}</li>`).join('')}</ul>
    ` : ''}

    ${high.length > 0 ? `
    <h3 style="color:#FD7E14;">🟠 High (${high.length})</h3>
    <ul>${high.map(a => `<li><strong>${escAlert(a.type)}:</strong> ${escAlert(a.message)}</li>`).join('')}</ul>
    ` : ''}

    ${warning.length > 0 ? `
    <h3 style="color:#FFC107;">🟡 Warning (${warning.length})</h3>
    <ul>${warning.map(a => `<li><strong>${escAlert(a.type)}:</strong> ${escAlert(a.message)}</li>`).join('')}</ul>
    ` : ''}

    <hr>
    <p style="font-size:12px;color:#666;">Check the <strong>Logs</strong> sheet for detailed error context.</p>
  `;

  const to = C_().ALERT_EMAIL || C_().GPC_EMAIL;
  if (!to) return;
  const plainBody = alerts.map(a => `${a.severity} ${a.type}: ${a.message}`).join('\n');
  GmailApp.sendEmail(to, subject, plainBody, {
    htmlBody: htmlBody,
    name: 'Graduate Review System Alerts'
  });

  logInfo_('Alerting.sendAlertSummary', `Sent alert summary email`, { critical: critical.length, high: high.length, warning: warning.length });
}

function createAlertingTrigger_() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'checkAlertThresholds') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('checkAlertThresholds')
    .timeBased()
    .everyHours(1)
    .create();
}

function runHealthCheck_() {
  const health = JSON.parse(handleHealthCheck_().getContent());
  logInfo_('Alerting.runHealthCheck', 'Manual health check executed', health);
  return health;
}