/* ============================================================
   EmailEngine.gs: sending. Every text comes from CoreEmail.gs. A failed send is
   queued in the dead-letter queue and retried.
   ============================================================ */

function mailOptions_(p) {
  const o = { htmlBody: p.htmlBody, name: p.name || 'UW Anthropology Graduate Program' };
  if (C_().GPC_EMAIL) o.replyTo = C_().GPC_EMAIL;
  return o;
}

function rawSendEmail_(p) {
  GmailApp.sendEmail(p.to, p.subject, p.body || '', mailOptions_(p));
}

/* Renders and sends one template. to: an address; firstName: the greeting; reference: shown in the footer. */
function sendTemplate_(id, to, firstName, params, reference) {
  const out = renderEmailTemplate_(id, params, {
    firstName: firstName || '', gpcName: C_().GPC_NAME || 'The Graduate Program Coordinator',
    privacyUrl: C_().PRIVACY_URL,
    facultyHubUrl: C_().APP_URL ? (C_().APP_URL + '?view=faculty') : '',
    reference: reference || id
  });
  const emailParams = { to: to, subject: out.subject, body: out.text, htmlBody: out.html, name: out.senderName };
  try {
    rawSendEmail_(emailParams);
    logInfo_('EmailEngine.sendTemplate', 'Sent ' + id, { template: id, reference: reference });
  } catch (err) {
    logError_('EmailEngine.sendTemplate', 'Send failed for ' + id, { template: id, error: err.message });
    enqueueDeadLetter_(DLQ_ACTIONS.SEND_EMAIL, { emailParams: emailParams }, err);
  }
  return out;
}

/* First name for a greeting: Preferred_First -> parsed Name -> parsed Instructors.TS_Name -> empty string ("Hello,"). */
function firstNameFor_(email) {
  const s = findOne_(C_().SHEETS.STUDENTS, 'Email', normEmail_(email));
  if (s) {
    const sf = gprExtractFirstName_(s.Name, s.Preferred_First);
    if (sf) return sf;
  }
  const i = findOne_(C_().SHEETS.INSTRUCTORS, 'Email', normEmail_(email));
  if (i && i.TS_Name) {
    const inf = gprExtractFirstName_(i.TS_Name);
    if (inf) return inf;
  }
  return '';
}

function appUrl_(params) {
  const base = C_().APP_URL;
  const q = Object.keys(params).map(function(k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
  return base + (q ? '?' + q : '');
}
