function C_() { return getConfig_(); }
/* Daily trigger. It runs only for a real trigger event or for the script owner. */
function checkRemindersAndEscalations(e) {
  assertTriggerOrOwner_(e, 'checkRemindersAndEscalations');
  checkRemindersAndEscalations_();
  pruneOldLogs_(C_().LOG_RETENTION_DAYS);
  pruneDeadLetters_(C_().LOG_RETENTION_DAYS);
}

function checkRemindersAndEscalations_() {
  const pendingStatuses = [
    C_().STATUSES.PROF_EVAL_PENDING,
    C_().STATUSES.TA_RESPONSE_PENDING,
    C_().STATUSES.PROF_SIGN_PENDING
  ];
  const dayMs = 24 * 60 * 60 * 1000;
  const isDue = function(r, now) {
    if (pendingStatuses.indexOf(r.status) === -1 || !r.lastActionDate) return false;
    return Math.floor((now - new Date(r.lastActionDate)) / dayMs) >= C_().REMINDER_INTERVAL_DAYS;
  };

  // A quick look without the lock to find the rows that are due.
  const snap = readMasterRows_();
  const candidates = [];
  const start = new Date();
  for (let r = 1; r < snap.data.length; r++) {
    const row = rowObject_(snap.data, snap.col, r);
    if (row.evaluationId && isDue(row, start)) candidates.push(row);
  }

  candidates.forEach(function(seen) {
    // Re-read the row inside the lock and act only if nothing changed since the quick look,
    // so a submission arriving now is never overwritten with ESCALATED or a stale reminder count.
    const lock = acquireLock_(20000);
    if (!lock) return;
    let act = null, row = null;
    const now = new Date();
    try {
      row = findRowByEvaluationId_(seen.evaluationId);
      if (!row || row.status !== seen.status || String(row.lastActionDate) !== String(seen.lastActionDate) || !isDue(row, now)) return;
      const count = Number(row.reminderCount) || 0;
      const nowIso = now.toISOString();
      const needsTokenRefresh = !isTokenShape_(row.secureToken) || isTokenExpiringSoon_(row.tokenExpiry, 14);
      const refreshedToken = isTokenShape_(row.secureToken) ? row.secureToken : Utilities.getUuid();
      const refreshedExpiry = needsTokenRefresh ? computeTokenExpiryIso_(row.term, now) : row.tokenExpiry;

      if (count < C_().MAX_REMINDERS) {
        const updates = { reminderCount: count + 1, lastActionDate: nowIso };
        if (needsTokenRefresh) {
          updates.secureToken = refreshedToken;
          updates.tokenExpiry = refreshedExpiry;
          row.secureToken = refreshedToken;
          row.tokenExpiry = refreshedExpiry;
        }
        updateRow_(row.rowNum, updates);
        act = { kind: 'reminder', count: count + 1 };
      } else {
        // Out of reminders: escalate only once per stage, and only once the step is past its due date.
        // Keep Status in its pending stage so the form remains open when the coordinator follows up.
        const payload = (row.dataPayload && typeof row.dataPayload === 'object') ? row.dataPayload : {};
        if (payload.escalatedAt && payload.escalatedStage === row.status) return;
        const due = dueDateForStep_(row.term, stageActionForStatus_(row.status), stepStartForRow_(row));
        if (!isPastDue_(due)) return;
        const updatedPayload = Object.assign({}, payload, {
          escalatedAt: nowIso,
          escalatedStage: row.status
        });
        const updates = { dataPayload: updatedPayload };
        if (needsTokenRefresh) {
          updates.secureToken = refreshedToken;
          updates.tokenExpiry = refreshedExpiry;
          row.secureToken = refreshedToken;
          row.tokenExpiry = refreshedExpiry;
        }
        updateRow_(row.rowNum, updates);
        row.dataPayload = updatedPayload;
        act = { kind: 'escalate', days: Math.max(1, Math.floor((now - due) / dayMs)) };
      }
    } finally {
      lock.releaseLock();
    }
    if (!act) return;

    const profTurn = row.status === C_().STATUSES.PROF_EVAL_PENDING || row.status === C_().STATUSES.PROF_SIGN_PENDING;
    if (act.kind === 'reminder') {
      sendReminderForRow_(row, act.count);
      logEvent_({
        action: C_().ACTIONS.REMINDER_SENT, evaluationId: row.evaluationId,
        oldStatus: row.status, newStatus: row.status,
        details: { reminderCount: act.count, stage: row.status, recipient: profTurn ? row.profEmail : row.taEmail },
        actorEmail: 'SYSTEM'
      });
    } else {
      logEvent_({
        action: C_().ACTIONS.ESCALATED, evaluationId: row.evaluationId,
        oldStatus: row.status, newStatus: row.status,
        details: { stage: row.status, adminNotified: true, formKeptOpen: true },
        actorEmail: 'SYSTEM'
      });
      sendEscalationEmail_({
        adminEmail: C_().ADMIN_EMAIL, evaluationId: row.evaluationId, courseCode: row.courseCode, term: row.term,
        profName: row.profName, taName: row.taName, pendingStage: row.status, daysOverdue: act.days
      });
    }
  });
}

/* Reminder for the person whose turn it is, with the row's current link. */
function sendReminderForRow_(row, reminderCount) {
  const effectiveStatus = effectiveStatusForAccess_(row);
  const profTurn = effectiveStatus === C_().STATUSES.PROF_EVAL_PENDING || effectiveStatus === C_().STATUSES.PROF_SIGN_PENDING;
  const action = stageActionForStatus_(effectiveStatus);
  sendReminderEmail_({
    email: profTurn ? row.profEmail : row.taEmail,
    name: profTurn ? row.profName : row.taName,
    action: effectiveStatus,
    link: C_().APP_URL + '?action=' + action + '&token=' + row.secureToken,
    evaluationId: row.evaluationId,
    courseCode: row.courseCode,
    term: row.term,
    reminderCount: reminderCount,
    taName: row.taName,
    profName: row.profName,
    tokenExpiry: row.tokenExpiry,
    stepStartedAt: stepStartForRow_(row).toISOString()
  });
}

function createDailyTrigger_() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'checkRemindersAndEscalations') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('checkRemindersAndEscalations')
    .timeBased()
    .atHour(9)
    .everyDays(1)
    .create();
}

function deleteAllTriggers_() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
}