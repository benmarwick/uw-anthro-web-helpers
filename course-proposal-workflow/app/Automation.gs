/**
 * Automation.gs — Daily gentle reminder engine and 90-day log pruning for
 * UW Anthropology Course Proposal Workflow.
 */

function cpSelectReminderCandidates_(proposals, settings, nowMs) {
  var s = settings || CP_CONFIG.DEFAULT_SETTINGS;
  var now = typeof nowMs === 'number' ? nowMs : Date.now();
  var maxReminders = Math.max(0, Number(s.MAX_REMINDERS || 3));
  if (maxReminders === 0) return [];

  var daysByStatus = {};
  daysByStatus[CP_CONFIG.STATUSES.SUBDISCIPLINE_REVIEW] = Number(s.REMIND_COORD_DAYS || 7);
  daysByStatus[CP_CONFIG.STATUSES.REVISIONS_REQUESTED] = Number(s.REMIND_INSTRUCTOR_DAYS || 14);
  daysByStatus[CP_CONFIG.STATUSES.CHAIR_REVIEW] = Number(s.REMIND_CHAIR_DAYS || 14);

  var out = [];
  (proposals || []).forEach(function (row) {
    if (!row || !row.Proposal_ID) return;
    var thresholdDays = daysByStatus[row.Status];
    if (!thresholdDays || thresholdDays <= 0) return;
    var remCount = Number(row.Reminder_Count || 0);
    if (remCount >= maxReminders) return;

    var refIso = String(row.Last_Reminded_At || row.Updated_At || row.Submitted_At || '').trim();
    var refMs = Date.parse(refIso);
    if (isNaN(refMs)) return;
    var elapsedDays = (now - refMs) / 86400000;
    if (elapsedDays < thresholdDays) return;

    var recipient = '';
    var recipientName = '';
    var linkView = 'review';
    if (row.Status === CP_CONFIG.STATUSES.SUBDISCIPLINE_REVIEW) {
      var coord = cpCoordinatorForPrefix_(row.Course_Prefix, s);
      recipient = coord.email;
      recipientName = coord.name;
    } else if (row.Status === CP_CONFIG.STATUSES.REVISIONS_REQUESTED) {
      recipient = String(row.Submitter_Email || '').trim().toLowerCase();
      recipientName = String(row.Submitter_Name || '').trim() || recipient;
      linkView = 'apply';
    } else if (row.Status === CP_CONFIG.STATUSES.CHAIR_REVIEW) {
      recipient = String(s.CHAIR_EMAIL || '').trim().toLowerCase();
      recipientName = String(s.CHAIR_NAME || 'Curriculum Chair').trim();
    }
    if (!recipient) return;

    out.push({
      proposalId: row.Proposal_ID,
      status: row.Status,
      courseLabel: String(row.Course_Prefix || '') + ' ' + String(row.Course_Number || '') + ': ' + String(row.Course_Title || ''),
      recipient: recipient,
      recipientName: recipientName,
      linkView: linkView,
      elapsedDays: Math.floor(elapsedDays),
      nextReminderCount: remCount + 1
    });
  });
  return out;
}

function runCourseProposalReminders() {
  var settings = cpGetSettings_();
  cpPruneOldLogs_(settings.LOG_RETENTION_DAYS || 90);
  var proposals = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
  var due = cpSelectReminderCandidates_(proposals, settings, Date.now());
  var sent = 0;

  due.forEach(function (item) {
    var msg = item.status === CP_CONFIG.STATUSES.SUBDISCIPLINE_REVIEW
      ? ('has been awaiting sub-discipline curriculum review for ' + item.elapsedDays + ' days.')
      : (item.status === CP_CONFIG.STATUSES.REVISIONS_REQUESTED
        ? ('was returned for revisions ' + item.elapsedDays + ' days ago and is ready whenever you would like to update and resubmit.')
        : ('has been awaiting Curriculum Committee Chair review for ' + item.elapsedDays + ' days.'));
    var res = cpSendEmail_({
      settings: settings,
      proposalId: item.proposalId,
      event: 'AUTO_REMINDER',
      to: item.recipient,
      greeting: item.recipientName,
      subject: 'Reminder: ' + item.courseLabel,
      paragraphs: [
        'This is a gentle reminder that the course proposal for ' + item.courseLabel + ' ' + msg
      ],
      ctaLabel: item.linkView === 'apply' ? 'Resume & Revise Proposal' : 'Open Proposal for Review',
      ctaUrl: cpProposalUrl_(settings, item.linkView, item.proposalId)
    });
    if (res.sent) {
      sent++;
      cpUpdateTabRowByKey_(CP_CONFIG.TABS.PROPOSALS, 'Proposal_ID', item.proposalId, {
        Reminder_Count: item.nextReminderCount,
        Last_Reminded_At: new Date().toISOString()
      });
    }
  });

  cpLog_('INFO', 'runCourseProposalReminders', 'Checked ' + proposals.length + ' proposals; sent ' + sent + ' reminder(s).');
  return { checked: proposals.length, due: due.length, sent: sent };
}

function cpCreateDailyReminderTrigger() {
  cpRemoveReminderTriggers();
  ScriptApp.newTrigger('runCourseProposalReminders')
    .timeBased()
    .everyDays(1)
    .atHour(9)
    .create();
  return { ok: true };
}

function cpRemoveReminderTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runCourseProposalReminders') {
      ScriptApp.deleteTrigger(t);
    }
  });
  return { ok: true };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { cpSelectReminderCandidates_: cpSelectReminderCandidates_ };
}
