function C_() { return getConfig_(); }

const POLICY_LINKS_ = {
  eo28: 'https://policy.uw.edu/directory/po/executive-orders/eo-28-graduate-student-service-appointments/',
  gs51: 'https://grad.uw.edu/policies/5-1-departmental-responsibilities-regarding-instruction-by-tas/',
  contract: 'https://hr.uw.edu/labor/academic-and-student-unions/uaw-ase/ase-contract',
  privacy: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/ta-evaluation-workflow/README.md#privacy-policy',
  facultyHub: 'https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=faculty'
};

const EMAIL_SURNAME_PARTICLES_ = {
  van: true, von: true, de: true, del: true, della: true, di: true, da: true,
  dos: true, das: true, du: true, la: true, le: true, el: true, al: true,
  st: true, 'st.': true, saint: true, san: true, santa: true,
  der: true, den: true, ter: true, ten: true, mac: true, mc: true,
  bin: true, ibn: true, abu: true
};

function gpcDisplayName_() {
  const cfg = C_();
  return String((cfg && cfg.GPC_NAME) || 'Ben Marwick').trim() || 'Ben Marwick';
}

function emailSenderName_() {
  const gpc = gpcDisplayName_();
  return gpc + ', Graduate Program Coordinator (UW Anthropology)';
}

/**
 * Formats one or more instructor names as "Prof. <Surname>" (e.g., "Ben Marwick" -> "Prof. Marwick",
 * "Marwick, Ben" -> "Prof. Marwick", "Prof. Ben Marwick" -> "Prof. Marwick",
 * "Dr. D. Glover" -> "Prof. Glover", "Ben Marwick / Jane Doe" -> "Prof. Marwick and Prof. Doe").
 * Handles multi-word surname particles and never double-prefixes "Prof. Prof.".
 */
function formatProfessorName_(rawName, fallback) {
  const defaultFallback = fallback !== undefined ? String(fallback) : 'Instructor';
  const raw = String(rawName || '').trim();
  if (!raw) return defaultFallback;
  if (/^(your\s+course\s+instructor|your\s+instructor|instructor|tbd|staff|n\/a|unknown)$/i.test(raw)) {
    return defaultFallback;
  }

  function formatSingle(entry) {
    let s = String(entry || '').trim();
    if (!s) return '';
    s = s.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    let prev = '';
    while (s !== prev) {
      prev = s;
      s = s.replace(/^(?:(?:assoc|associate|asst|assistant|adjunct|visiting|emeritus|affiliate)\.?\s+)?(?:prof(?:essor)?\.?|dr\.?|mr\.?|mrs\.?|ms\.?|mx\.?)\s+/i, '').trim();
    }
    s = s.replace(/,?\s+(?:ph\.?\s*d\.?|m\.?\s*d\.?|ed\.?\s*d\.?|j\.?\s*d\.?|jr\.?|sr\.?|ii|iii|iv)\.?$/i, '').trim();
    if (!s) return '';

    let surname = '';
    if (s.indexOf(',') !== -1) {
      surname = s.split(',')[0].trim();
      surname = surname.replace(/^(?:prof(?:essor)?\.?|dr\.?)\s+/i, '').trim();
    } else {
      const tokens = s.split(/\s+/).filter(Boolean);
      if (!tokens.length) return '';
      if (tokens.length === 1) {
        surname = tokens[0];
      } else {
        let idx = tokens.length - 1;
        const parts = [tokens[idx]];
        idx--;
        while (idx > 0 && EMAIL_SURNAME_PARTICLES_[tokens[idx].toLowerCase()]) {
          parts.unshift(tokens[idx]);
          idx--;
        }
        surname = parts.join(' ');
      }
    }
    surname = surname.replace(/[,;]+$/g, '').trim();
    if (!surname) return '';
    return 'Prof. ' + surname;
  }

  const segments = raw
    .split(/\s*(?:\/|;|&|\band\b)\s*/i)
    .map(formatSingle)
    .filter(Boolean);

  if (!segments.length) return defaultFallback;
  if (segments.length === 1) return segments[0];
  if (segments.length === 2) return segments[0] + ' and ' + segments[1];
  return segments.slice(0, -1).join(', ') + ', and ' + segments[segments.length - 1];
}

/* Wave AV Part 1: Shared greeting helper for TA Evaluation.
   Preference order: preferredFirst -> parsed first name from rawName (handling
   "Last, First" and stripping honorifics/trailing commas) -> empty string ("Hello,"). */
function evalExtractFirstName_(rawName, preferredFirst) {
  const GENERIC = /^(there|colleague|student|graduate\s+student|ta|teaching\s+assistant|instructor|unknown|n\/a|tbd|staff)$/i;
  function normalizeToken(val) {
    let s = String(val == null ? '' : val).trim();
    if (!s || s.indexOf('@') !== -1 || GENERIC.test(s)) return '';
    s = s.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    let prev = '';
    while (s !== prev) {
      prev = s;
      s = s.replace(/^(?:(?:assoc|associate|asst|assistant|adjunct|visiting|emeritus|affiliate)\.?\s+)?(?:prof(?:essor)?\.?|dr\.?|mr\.?|mrs\.?|ms\.?|mx\.?)\s+/i, '').trim();
    }
    if (!s) return '';
    if (s.indexOf(',') !== -1) {
      const after = s.split(',').slice(1).join(' ').trim();
      if (!after) return '';
      s = after;
      prev = '';
      while (s !== prev) {
        prev = s;
        s = s.replace(/^(?:prof(?:essor)?\.?|dr\.?|mr\.?|mrs\.?|ms\.?|mx\.?)\s+/i, '').trim();
      }
    }
    let tok = (s.split(/\s+/)[0] || '').replace(/^[,;:\s]+|[,;:\s]+$/g, '');
    if (!tok || tok.indexOf('@') !== -1 || GENERIC.test(tok)) return '';
    if (tok === tok.toUpperCase() || tok === tok.toLowerCase()) {
      tok = tok.charAt(0).toUpperCase() + tok.slice(1).toLowerCase();
    }
    return tok;
  }
  const pref = normalizeToken(preferredFirst);
  if (pref) return pref;
  return normalizeToken(rawName);
}

function evalFormatGreeting_(rawName, preferredFirst) {
  const first = evalExtractFirstName_(rawName, preferredFirst);
  return first ? ('Dear ' + first + ',') : 'Hello,';
}

function firstNameOf_(rawName, fallback) {
  const extracted = evalExtractFirstName_(rawName);
  if (extracted) return extracted;
  const fb = fallback !== undefined ? String(fallback).trim() : '';
  if (!fb || /^(there|colleague|student|ta|instructor|unknown|n\/a)$/i.test(fb)) return '';
  return fb;
}

/* Gmail options shared by every email: sender name, reply-to and a plain-text body. */
function mailOptions_(params) {
  const options = { name: (params && params.name) || emailSenderName_() };
  if (params.htmlBody) options.htmlBody = params.htmlBody;
  if (params.attachments) options.attachments = params.attachments;
  if (params.cc) options.cc = params.cc;
  if (params.bcc) options.bcc = params.bcc;
  options.replyTo = params.replyTo || C_().ADMIN_EMAIL;
  return options;
}

function rawSendEmail_(params) {
  GmailApp.sendEmail(params.to, params.subject, params.body || '', mailOptions_(params));
}

function sendEmailSafely_(dlqPayload, params, opts) {
  const shouldEnqueue = !(opts && opts.enqueue === false);
  try {
    GmailApp.sendEmail(params.to, params.subject, params.body || '', mailOptions_(params));
    return { success: true };
  } catch (err) {
    logError_('EmailEngine.sendEmailSafely', 'Failed to send email: ' + (err.message || String(err)), {
      to: params.to,
      subject: params.subject,
      error: err.message || String(err)
    }, { evaluationId: dlqPayload && dlqPayload.evaluationId });
    if (shouldEnqueue) {
      // Wave AW Part 4: Never store live Secure_Token URLs or email bodies in Dead_Letter_Queue.
      const minimalPayload = {
        evaluationId: String((dlqPayload && dlqPayload.evaluationId) || '').trim(),
        stage: String((dlqPayload && dlqPayload.stage) || '').trim(),
        kind: String((dlqPayload && dlqPayload.kind) || 'invite').trim()
      };
      if (dlqPayload && dlqPayload.reminderCount !== undefined) minimalPayload.reminderCount = Number(dlqPayload.reminderCount) || 0;
      if (dlqPayload && dlqPayload.daysOverdue !== undefined) minimalPayload.daysOverdue = Number(dlqPayload.daysOverdue) || 0;
      enqueueDeadLetter_(DLQ_ACTIONS.SEND_EMAIL, minimalPayload, err);
    } else {
      throw err;
    }
    return { success: false };
  }
}

/* ---------- Building blocks for the emails people receive ---------- */

function escapeHtml_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatDueLong_(d) {
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'EEEE, MMMM d');
}

function formatDueShort_(d) {
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'EEE, MMM d');
}

/* A paragraph with an HTML version and a plain-text version. Use t_() for text, b_() for bold, and l_() for inline links. */
function t_(s) { return { html: escapeHtml_(s), text: String(s == null ? '' : s) }; }
function l_(label, url) {
  const safeUrl = escapeHtml_(url);
  return {
    html: '<a href="' + safeUrl + '" style="color:#8A5A00;font-weight:600;text-decoration:underline;">' + escapeHtml_(label) + '</a>',
    text: label + ' <' + url + '>'
  };
}
function b_(s) { return { html: '<strong>' + escapeHtml_(s) + '</strong>', text: String(s == null ? '' : s) }; }
function para_() {
  const pieces = Array.prototype.slice.call(arguments);
  return {
    html: pieces.map(function(p) { return p.html; }).join(''),
    text: pieces.map(function(p) { return p.text; }).join('')
  };
}

/* Renders { htmlBody, body } in the minimalist plain-prose personal email layout:
   white canvas with a subtle 3px warm-ochre top rule (#8A5A00), starting directly at the
   salutation (zero purple banner, zero metadata box, zero CTA buttons, zero tables),
   inline warm-ochre links, warm GPC sign-off, and a quiet 12px footer. */
function renderEmail_(o) {
  const opts = o || {};
  const html = [];
  const text = [];
  const gpcName = gpcDisplayName_();
  const adminEmail = String(C_().ADMIN_EMAIL || 'bmarwick@uw.edu').trim();
  const ref = String(opts.evaluationId || opts.referenceId || 'TA-EVAL').trim();

  html.push(
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;font-size:14.5px;line-height:1.55;color:#1F2937;max-width:600px;background:#FFFFFF;border-top:3px solid #8A5A00;padding:14px 4px 10px;">'
  );

  if (opts.greeting) {
    html.push('<p style="margin:0 0 12px;">' + escapeHtml_(opts.greeting) + '</p>');
    text.push(opts.greeting, '');
  } else if (opts.greetName !== undefined) {
    const cleanGreet = String(opts.greetName || '').trim().replace(/,+$/g, '');
    const isGeneric = !cleanGreet || /^(there|colleague|student|ta|instructor|unknown|n\/a)$/i.test(cleanGreet) || cleanGreet.indexOf('@') !== -1;
    const greeting = isGeneric ? 'Hello,' : ('Dear ' + cleanGreet + ',');
    html.push('<p style="margin:0 0 12px;">' + escapeHtml_(greeting) + '</p>');
    text.push(greeting, '');
  }

  (opts.before || []).forEach(function(p) {
    html.push('<p style="margin:0 0 12px;">' + p.html + '</p>');
    text.push(p.text, '');
  });

  // Backward-compatible support if a caller still supplies o.button: render as clean inline link prose.
  if (opts.button && opts.button.link) {
    const btnPara = para_(t_('Open '), l_(opts.button.label || 'the TA Evaluation Form', opts.button.link), t_('.'));
    html.push('<p style="margin:0 0 12px;">' + btnPara.html + '</p>');
    text.push(btnPara.text, '');
  }

  (opts.after || []).forEach(function(p) {
    html.push('<p style="margin:0 0 12px;">' + p.html + '</p>');
    text.push(p.text, '');
  });

  if (opts.signInEmail) {
    const note = 'Open the link while signed in to Google as ' + opts.signInEmail + '. If you see a sign-in message or "this link is for...", try a private browser window.';
    html.push('<p style="font-size:12px;color:#6B7280;margin:10px 0 12px;">' + escapeHtml_(note) + '</p>');
    text.push(note, '');
  }

  if (opts.includeFacultyHubLink && POLICY_LINKS_.facultyHub) {
    const hubLink = l_('Your Faculty Hub', POLICY_LINKS_.facultyHub);
    html.push('<p style="font-size:13px;color:#4B5563;margin:8px 0 12px;">You can view all your open UW Anthropology faculty items anytime on ' + hubLink.html + '.</p>');
    text.push('You can view all your open UW Anthropology faculty items anytime on ' + hubLink.text + '.', '');
  }

  const defaultClosing = String(opts.closing || 'Warmly,').trim();
  const signoffLines = opts.signoff || [
    defaultClosing,
    gpcName,
    'Graduate Program Coordinator, Department of Anthropology'
  ];
  html.push('<p style="margin:12px 0 14px;">' + signoffLines.map(escapeHtml_).join('<br>') + '</p>');
  text.push(signoffLines.join('\n'), '');

  const privacyLink = l_('Privacy Policy', POLICY_LINKS_.privacy);
  html.push(
    '<div style="border-top:1px solid #E5E7EB;padding-top:10px;font-size:12px;color:#6B7280;">' +
    'UW Department of Anthropology &middot; TA Evaluation System &middot; ' +
    privacyLink.html + ' &middot; Ref: ' + escapeHtml_(ref) +
    '. Replies go to ' + escapeHtml_(gpcName) + ', Graduate Program Coordinator (' + escapeHtml_(adminEmail) + ').' +
    '</div></div>'
  );
  text.push(
    '--',
    'UW Department of Anthropology · TA Evaluation System · Ref: ' + ref,
    privacyLink.text,
    'Replies go to ' + gpcName + ', Graduate Program Coordinator (' + adminEmail + ').'
  );

  return { htmlBody: html.join('\n'), body: text.join('\n') };
}

/* Why the evaluation matters, with the policy sources that support each part. */
function whyInstructor_() {
  return para_(
    t_('Your evaluation supports the professional development of our graduate students. UW '),
    l_('Executive Order 28', POLICY_LINKS_.eo28),
    t_(' directs departments to evaluate graduate appointees regularly and invite a response. Graduate School '),
    l_('Policy 5.1', POLICY_LINKS_.gs51),
    t_(' requires a faculty observation in each of a TA\'s first two quarters, and Anthropology collects an evaluation every quarter for the TA\'s personnel file ('),
    l_('UAW ASE contract, Article 22', POLICY_LINKS_.contract),
    t_(').')
  );
}

function whyTa_() {
  return para_(
    t_('This step gives you a chance to add your own voice and account of the quarter before the evaluation is finalized. Signing confirms that you read the evaluation; it does not mean you have to agree with every word. UW '),
    l_('Executive Order 28', POLICY_LINKS_.eo28),
    t_(' specifies that departmental evaluations allow for student response. The signed evaluation and your written response stay permanently attached in your personnel file, which you may review, ask to have corrected, and respond to ('),
    l_('UAW ASE contract, Article 22', POLICY_LINKS_.contract),
    t_(').')
  );
}

function taScopeSeparation_() {
  return para_(
    t_('This request is for a '),
    b_('TA / Academic Student Employee (ASE) employment evaluation'),
    t_(' covering paid teaching assistant duties for the UAW ASE personnel file. It is separate from Graduate Student Course Feedback and Graduate Student Annual Reviews.')
  );
}

/* What the TA needs to have ready: their time sheet, or an explanation. */
function timesheetNote_() {
  return para_(
    t_('Please have your '),
    b_('time sheet'),
    t_(' ready to upload. It only needs to show the hours you have worked up to the day you submit, rather than the total for the whole quarter. If you do not have a time sheet, upload a short document explaining why.')
  );
}

/* ---------- The emails ---------- */

function sendProfEvaluationInvite_(params, opts) {
  const { evaluationId, token, courseCode, term, profName, profEmail, taName } = params;
  const link = C_().APP_URL + '?action=prof_eval&token=' + token;
  const due = dueDateForStep_(term, 'prof_eval');

  const subject = '[TA Evaluation] Action needed by ' + formatDueShort_(due) + ': evaluate your TA ' + taName + ' (' + courseCode + ', ' + term + ')';
  const mail = renderEmail_({
    greetName: formatProfessorName_(profName, ''),
    evaluationId: evaluationId,
    signInEmail: profEmail,
    includeFacultyHubLink: true,
    closing: 'With thanks,',
    before: [
      para_(
        t_('It is time to evaluate '),
        b_(taName),
        t_(', your paid Teaching Assistant (TA) for '),
        b_(courseCode),
        t_(' (' + term + '). Open the '),
        l_('Start TA Evaluation Form', link),
        t_(' to submit Stage 1. It takes about ' + C_().EVAL_MINUTES + ' minutes, and your draft saves automatically so you can pause and return later.')
      ),
      taScopeSeparation_(),
      whyInstructor_()
    ],
    after: [
      para_(
        t_('Please complete your evaluation by '),
        b_(formatDueLong_(due)),
        t_('. ' + taName + ' will then review your evaluation and respond, after which you will receive a final sign-off link. Once signed, you, ' + taName + ', and the Graduate Program Coordinator will receive the PDF.')
      ),
      t_('Please also discuss the evaluation directly with ' + taName + ', per department guidelines.')
    ]
  });

  const emailParams = { to: profEmail, subject: subject, htmlBody: mail.htmlBody, body: mail.body };
  return sendEmailSafely_({ evaluationId, stage: 'PROF_EVAL_PENDING', kind: 'invite' }, emailParams, opts);
}

function sendTAResponseInvite_(params, opts) {
  const { evaluationId, token, courseCode, term, profName, taName, taEmail } = params;
  const link = C_().APP_URL + '?action=ta_respond&token=' + token;
  const due = dueDateForStep_(term, 'ta_respond');
  const profLabel = formatProfessorName_(profName, profName || 'Your instructor');

  const subject = '[TA Evaluation] Action needed by ' + formatDueShort_(due) + ': respond to your TA evaluation (' + courseCode + ', ' + term + ')';
  const mail = renderEmail_({
    greetName: evalExtractFirstName_(taName),
    evaluationId: evaluationId,
    signInEmail: taEmail,
    before: [
      para_(
        b_(profLabel),
        t_(' has completed your paid TA evaluation for '),
        b_(courseCode),
        t_(' (' + term + '). Open the '),
        l_('Review and Respond to TA Evaluation', link),
        t_(' form to view their ratings and comments and write three short responses (Context, Self-evaluation, and Looking ahead). It takes about ' + C_().EVAL_MINUTES + ' minutes.')
      ),
      para_(
        t_('This is your '),
        b_('TA / Academic Student Employee (ASE) employment evaluation'),
        t_(' for the UAW ASE personnel file, separate from Graduate Student Course Feedback and Graduate Student Annual Reviews.')
      ),
      timesheetNote_(),
      whyTa_()
    ],
    after: [
      para_(
        t_('Please submit your response by '),
        b_(formatDueLong_(due)),
        t_('. ' + profLabel + ' will then review your response and add a final signature, after which you, ' + profLabel + ', and the Graduate Program Coordinator will receive the signed PDF. If you need a few extra days or would like to talk anything through privately, simply reply to this email; asking for time is always okay.')
      )
    ]
  });

  const emailParams = { to: taEmail, subject: subject, htmlBody: mail.htmlBody, body: mail.body };
  return sendEmailSafely_({ evaluationId, stage: 'TA_RESPONSE_PENDING', kind: 'invite' }, emailParams, opts);
}

function sendProfSignInvite_(params, opts) {
  const { evaluationId, token, courseCode, term, profName, profEmail, taName } = params;
  const link = C_().APP_URL + '?action=prof_sign&token=' + token;
  const due = dueDateForStep_(term, 'prof_sign');

  const subject = '[TA Evaluation] Action needed by ' + formatDueShort_(due) + ': sign off TA evaluation for ' + taName + ' (' + courseCode + ', ' + term + ')';
  const mail = renderEmail_({
    greetName: formatProfessorName_(profName, ''),
    evaluationId: evaluationId,
    signInEmail: profEmail,
    includeFacultyHubLink: true,
    closing: 'With thanks,',
    before: [
      para_(
        b_(taName),
        t_(' has responded to your TA evaluation for '),
        b_(courseCode),
        t_(' (' + term + '). Open the '),
        l_('Review and Sign TA Evaluation', link),
        t_(' form to read their response, download their time sheet if you want to check it, and add your final signature. Nothing in your original evaluation needs to change.')
      ),
      taScopeSeparation_()
    ],
    after: [
      para_(
        t_('Please sign by '),
        b_(formatDueLong_(due)),
        t_('. Within a few minutes of your signature, you, ' + taName + ', and the Graduate Program Coordinator will receive the signed TA evaluation PDF.')
      )
    ]
  });

  const emailParams = { to: profEmail, subject: subject, htmlBody: mail.htmlBody, body: mail.body };
  return sendEmailSafely_({ evaluationId, stage: 'PROF_SIGN_PENDING', kind: 'invite' }, emailParams, opts);
}

/* Extra recipient(s) copied on the signed completion PDF, excluding anyone already in To. */
function completionCc_(profEmail, taEmail) {
  const raw = C_().COMPLETION_CC_EMAIL;
  if (!raw) return '';
  const seen = {};
  [profEmail, taEmail].forEach(function(addr) {
    const n = normEmail_(addr);
    if (n) seen[n] = true;
  });
  const list = Array.isArray(raw) ? raw : String(raw).split(',');
  const out = [];
  list.forEach(function(addr) {
    const trimmed = String(addr || '').trim();
    const n = normEmail_(trimmed);
    if (n && !seen[n]) {
      seen[n] = true;
      out.push(trimmed);
    }
  });
  return out.join(',');
}

function buildCompletionEmail_(row) {
  const subject = '[TA Evaluation] Signed: ' + row.taName + ' (' + row.courseCode + ', ' + row.term + ')';
  const profPart = formatProfessorName_(row.profName, '');
  const taPart = evalExtractFirstName_(row.taName);
  const combinedGreet = (profPart && taPart) ? (profPart + ' and ' + taPart) : (profPart || taPart);
  const mail = renderEmail_({
    greetName: combinedGreet,
    evaluationId: row.evaluationId,
    before: [
      para_(
        t_('The TA evaluation for '),
        b_(row.taName),
        t_(' in '),
        b_(row.courseCode),
        t_(' (' + row.term + ') is complete. The signed PDF is attached, and the department has archived a copy. Nothing further is needed from either of you.')
      ),
      para_(
        t_('Thank you, ' + (profPart || row.profName || 'instructor') + ' and ' + (taPart || row.taName || 'TA') + ', for teaching together in ' + row.courseCode + ' this quarter.')
      ),
      para_(
        t_('This evaluation becomes part of the TA\'s personnel file. The TA may review the file, request corrections, and attach a written statement in response ('),
        l_('UAW Academic Student Employee (ASE) contract, Article 22', POLICY_LINKS_.contract),
        t_(').')
      )
    ]
  });
  return { subject: subject, htmlBody: mail.htmlBody, body: mail.body };
}

function sendCompletionEmail_(profEmail, taEmail, pdfBlob, row) {
  const built = buildCompletionEmail_(row);
  const subject = built.subject;
  const htmlBody = built.htmlBody;
  const cc = completionCc_(profEmail, taEmail);
  const options = mailOptions_({ htmlBody: htmlBody, attachments: [pdfBlob], cc: cc });

  try {
    GmailApp.sendEmail([profEmail, taEmail].join(','), subject, built.body, options);
    return { success: true };
  } catch (err) {
    logError_('EmailEngine.sendCompletionEmail', 'Failed to send completion email: ' + (err.message || String(err)), {
      to: [profEmail, taEmail].join(','),
      subject: subject,
      error: err.message || String(err)
    }, { evaluationId: row.evaluationId });
    // Wave AW Part 4: Store only { evaluationId, stage, kind } in DLQ; rebuild recipients, PDF, and body from live master row on retry.
    enqueueDeadLetter_(DLQ_ACTIONS.SEND_COMPLETION, {
      evaluationId: row.evaluationId,
      stage: 'COMPLETED',
      kind: 'completion'
    }, err);
    return { success: false };
  }
}

function sendReminderEmail_(params, opts) {
  const { email, name, action, link, evaluationId, courseCode, term, reminderCount, taName, profName, tokenExpiry, stepStartedAt } = params;
  const parsedStart = stepStartedAt ? new Date(stepStartedAt) : null;
  const started = (parsedStart && !isNaN(parsedStart.getTime())) ? parsedStart : stepStartFromExpiry_(tokenExpiry);
  const due = dueDateForStep_(term, stageActionForStatus_(action), started);
  const daysWaiting = Math.max(1, Math.floor((Date.now() - started.getTime()) / DAY_MS_));
  const last = reminderCount >= C_().MAX_REMINDERS;
  const profLabel = formatProfessorName_(profName, profName || 'your instructor');

  const steps = {
    PROF_EVAL_PENDING: {
      subject: '[TA Evaluation] Reminder: evaluate your TA ' + taName + ' by ' + formatDueShort_(due) + ' (' + courseCode + ')',
      greet: formatProfessorName_(name || profName, ''),
      what: para_(
        t_('Your TA evaluation of '),
        b_(taName),
        t_(' for ' + courseCode + ' (' + term + ') has been waiting ' + daysWaiting + ' days, and ' + taName + ' cannot respond until you submit it. Open the '),
        l_('Finish TA Evaluation', link),
        t_(' form to complete Stage 1. It takes about ' + C_().EVAL_MINUTES + ' minutes, and any saved draft is preserved.')
      ),
      facultyScope: true
    },
    TA_RESPONSE_PENDING: {
      subject: '[TA Evaluation] Reminder: respond to your TA evaluation by ' + formatDueShort_(due) + ' (' + courseCode + ')',
      greet: evalExtractFirstName_(name || taName),
      what: para_(
        t_('Your response to ' + profLabel + '\'s TA evaluation for ' + courseCode + ' (' + term + ') has been waiting ' + daysWaiting + ' days, and the evaluation cannot be finalized until you respond. Open the '),
        l_('Review and Respond to TA Evaluation', link),
        t_(' form to submit your response. It takes about ' + C_().EVAL_MINUTES + ' minutes.')
      ),
      facultyScope: false
    },
    PROF_SIGN_PENDING: {
      subject: '[TA Evaluation] Reminder: sign off TA evaluation for ' + taName + ' by ' + formatDueShort_(due) + ' (' + courseCode + ')',
      greet: formatProfessorName_(name || profName, ''),
      what: para_(
        t_(taName + ' responded ' + daysWaiting + ' days ago, and the TA evaluation for ' + courseCode + ' (' + term + ') is waiting for your final signature. Open the '),
        l_('Review and Sign TA Evaluation', link),
        t_(' form to review their response and sign.')
      ),
      facultyScope: true
    }
  };
  const step = steps[action] || steps.PROF_EVAL_PENDING;

  const before = [step.what];
  if (step.facultyScope) before.push(taScopeSeparation_());
  if (action === 'TA_RESPONSE_PENDING') before.push(timesheetNote_());

  const mail = renderEmail_({
    greetName: step.greet,
    evaluationId: evaluationId,
    signInEmail: email,
    closing: step.facultyScope ? 'With thanks,' : 'Warmly,',
    before: before,
    after: [
      para_(
        t_('Please finish by '),
        b_(formatDueLong_(due)),
        t_('. ' + (last
          ? 'This is the last automatic reminder; after this the Graduate Program Coordinator will follow up with you directly.'
          : 'If you have already completed this step, you may ignore this message.'))
      )
    ]
  });

  const emailParams = { to: email, subject: step.subject, htmlBody: mail.htmlBody, body: mail.body };
  return sendEmailSafely_({ evaluationId, stage: action, kind: 'reminder', reminderCount: reminderCount }, emailParams, opts);
}

function humanEvalStage_(code) {
  const map = {
    PROF_EVAL_PENDING: 'Awaiting instructor evaluation',
    TA_RESPONSE_PENDING: 'Awaiting TA response',
    PROF_SIGN_PENDING: 'Awaiting instructor sign-off',
    COMPLETED: 'Completed',
    ESCALATED: 'Overdue / escalated'
  };
  const key = String(code || '').trim().toUpperCase();
  return map[key] || String(code || 'Unknown');
}

function sendEscalationEmail_(params, opts) {
  const { adminEmail, evaluationId, courseCode, term, profName, taName, pendingStage, daysOverdue } = params;

  const subject = '[TA Evaluation] Escalation: TA Evaluation Overdue (' + evaluationId + ', ' + courseCode + ', ' + term + ')';
  const mail = renderEmail_({
    greetName: evalExtractFirstName_(gpcDisplayName_()),
    evaluationId: evaluationId,
    before: [
      para_(
        t_('TA evaluation '),
        b_(evaluationId),
        t_(' for '),
        b_(courseCode + ' (' + term + ')'),
        t_(' has been escalated due to inactivity after automatic reminders.')
      ),
      para_(
        t_('Instructor: '), b_(profName || 'Unknown'),
        t_('. TA: '), b_(taName || 'Unknown'),
        t_('. Pending stage: '), b_(humanEvalStage_(pendingStage)),
        t_('. Days overdue: '), b_(String(daysOverdue == null ? '' : daysOverdue)),
        t_('.')
      )
    ],
    after: [
      t_('Please follow up directly with the responsible party to complete this evaluation. Their form link remains open so they can submit immediately without needing a manual unlock.')
    ]
  });

  const emailParams = {
    to: adminEmail,
    subject: subject,
    htmlBody: mail.htmlBody,
    body: mail.body,
    name: emailSenderName_()
  };
  return sendEmailSafely_({ evaluationId, stage: pendingStage || 'ESCALATED', kind: 'escalation', daysOverdue: daysOverdue }, emailParams, opts);
}

function sendAdminAlert_(params) {
  const { subject, body } = params;
  const emailParams = {
    to: C_().ADMIN_EMAIL,
    subject: '[TA Evaluation] [ALERT] ' + subject,
    body: String(body || ''),
    htmlBody: '<pre style="font-family:monospace;white-space:pre-wrap;">' + escapeHtml_(body) + '</pre>',
    name: emailSenderName_()
  };
  try {
    rawSendEmail_(emailParams);
    return { success: true };
  } catch (err) {
    logError_('EmailEngine.sendAdminAlert', 'Failed to send admin alert email: ' + (err.message || String(err)), {
      subject: emailParams.subject,
      error: err.message || String(err)
    });
    return { success: false, error: err.message || String(err) };
  }
}
