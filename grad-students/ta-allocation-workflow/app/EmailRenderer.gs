/**
 * Minimalist Plain-Prose HTML + Plain-Text Email Renderer for TA Allocation & ASE Policy
 *
 * Clean personal-email layout: white canvas with a subtle 3px warm-ochre top rule (#8A5A00),
 * starting directly at the salutation (zero pre-salutation banner/metadata header, zero tables,
 * zero styled CTA buttons), inline warm-ochre links, Graduate Program Coordinator sign-off,
 * and a quiet 12px footer with Privacy Policy and reply routing.
 *
 * Also enforces the global Dry-Run Safe-Mode email lock inside sendFormattedTaEmail_().
 */

const EMAIL_SURNAME_PARTICLES_ = {
  van: true, von: true, de: true, del: true, della: true, di: true, da: true,
  dos: true, das: true, du: true, la: true, le: true, el: true, al: true,
  st: true, 'st.': true, saint: true, san: true, santa: true,
  der: true, den: true, ter: true, ten: true, mac: true, mc: true,
  bin: true, ibn: true, abu: true
};

/**
 * Formats one or more instructor names as "Prof. <Surname>" (e.g., "Ben Marwick" -> "Prof. Marwick",
 * "Marwick, Ben" -> "Prof. Marwick", "Prof. Ben Marwick" -> "Prof. Marwick",
 * "Dr. D. Glover" -> "Prof. Glover", "Ben Marwick / Jane Doe" -> "Prof. Marwick and Prof. Doe").
 * Handles multi-word surname particles (van, de, la, St.) and never double-prefixes "Prof. Prof.".
 */
function formatProfessorName_(rawName, fallback) {
  const defaultFallback = fallback !== undefined ? String(fallback) : 'your course instructor';
  const raw = String(rawName || '').trim();
  if (!raw) return defaultFallback;
  if (/^(your\s+course\s+instructor|your\s+instructor|instructor|tbd|staff|n\/a|unknown)$/i.test(raw)) {
    return defaultFallback;
  }

  function formatSingle(entry) {
    let s = String(entry || '').trim();
    if (!s) return '';
    // Remove parenthetical annotations such as "(ANTH)" or "(Co-Instructor)"
    s = s.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    // Strip leading titles/honorifics repeatedly so "Prof. Prof." or "Assoc. Prof. Dr." never sticks
    let prev = '';
    while (s !== prev) {
      prev = s;
      s = s.replace(/^(?:(?:assoc|associate|asst|assistant|adjunct|visiting|emeritus|affiliate)\.?\s+)?(?:prof(?:essor)?\.?|dr\.?|mr\.?|mrs\.?|ms\.?|mx\.?)\s+/i, '').trim();
    }
    // Strip trailing academic/generational suffixes
    s = s.replace(/,?\s+(?:ph\.?\s*d\.?|m\.?\s*d\.?|ed\.?\s*d\.?|j\.?\s*d\.?|jr\.?|sr\.?|ii|iii|iv)\.?$/i, '').trim();
    if (!s) return '';

    let surname = '';
    if (s.indexOf(',') !== -1) {
      // "Last, First Middle" format -> take portion before first comma
      surname = s.split(',')[0].trim();
      // Strip any accidental title still on the surname part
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

  // Split co-instructors on "/", ";", "&", or " and "
  const segments = raw
    .split(/\s*(?:\/|;|&|\band\b)\s*/i)
    .map(formatSingle)
    .filter(Boolean);

  if (!segments.length) return defaultFallback;
  if (segments.length === 1) return segments[0];
  if (segments.length === 2) return segments[0] + ' and ' + segments[1];
  return segments.slice(0, -1).join(', ') + ', and ' + segments[segments.length - 1];
}

/**
 * Extracts a clean first name for email salutations (Wave AV Part 1).
 * Preference order: preferredFirst -> parsed first name from rawName (handling
 * "Last, First Middle" and stripping honorifics/trailing commas) -> empty string.
 * Rejects email addresses and generic placeholders ("there", "colleague", "student", etc.).
 */
function taExtractFirstName_(rawName, preferredFirst) {
  const GENERIC = /^(there|colleague|student|graduate\s+student|ta|teaching\s+assistant|instructor|your\s+ta|your\s+instructor|unknown|n\/a|tbd|staff)$/i;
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

/**
 * Formats a warm, accurate email greeting (Wave AV Part 1).
 * Uses Preferred_First -> parsed first name -> name-free "Hello,".
 */
function taFormatGreeting_(rawName, preferredFirst, opts) {
  const o = opts || {};
  const first = taExtractFirstName_(rawName, preferredFirst);
  if (!first) return o.emptyGreeting || 'Hello,';
  const salutation = o.salutation || 'Dear';
  const suffix = o.suffix !== undefined ? o.suffix : ',';
  return salutation + ' ' + first + suffix;
}

function escapeEmailHtml_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function et_(s) {
  return { html: escapeEmailHtml_(s), text: String(s == null ? '' : s) };
}

function eb_(s) {
  return { html: '<strong>' + escapeEmailHtml_(s) + '</strong>', text: String(s == null ? '' : s) };
}

function el_(label, url) {
  const raw = String(url == null ? '' : url).trim();
  const allowed = typeof safeHref_ === 'function'
    ? safeHref_(raw, { allowHttp: true, allowMailto: true })
    : (/^(https?:\/\/|mailto:)[^\s"'<>]+$/i.test(raw) ? raw : '');
  if (!allowed) {
    return {
      html: escapeEmailHtml_(label),
      text: String(label == null ? '' : label)
    };
  }
  const safeUrl = escapeEmailHtml_(allowed);
  return {
    html: '<a href="' + safeUrl + '" style="color:#8A5A00;font-weight:600;text-decoration:underline;">' + escapeEmailHtml_(label) + '</a>',
    text: label + ' <' + allowed + '>'
  };
}

function epara_() {
  const parts = Array.prototype.slice.call(arguments);
  return {
    html: parts.map(function (p) { return p.html; }).join(''),
    text: parts.map(function (p) { return p.text; }).join('')
  };
}

function senderDisplayName_(settings) {
  const s = settings || CONFIG;
  const gpcName = s.GPC_NAME || CONFIG.GPC_NAME || 'Ben Marwick';
  return gpcName + ', Graduate Program Coordinator (UW Anthropology)';
}

/**
 * Resolves whether Dry-Run Safe-Mode is active, delegating to Config.gs isSafeModeActive_()
 * when available and falling back to an equivalent local check.
 */
function resolveSafeModeActive_(settings, cycleOrId) {
  if (typeof isSafeModeActive_ === 'function') {
    return Boolean(isSafeModeActive_(settings, cycleOrId));
  }
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  if (String(s.SAFE_MODE_EMAIL_ONLY || '').trim().toUpperCase() === 'TRUE') return true;
  if (cycleOrId && typeof cycleOrId === 'object') {
    if (String(cycleOrId.Status || '').trim().toUpperCase() === 'DRY_RUN') return true;
    if (/-DRYRUN$/i.test(String(cycleOrId.Cycle_ID || '').trim())) return true;
  } else if (typeof cycleOrId === 'string' && /-DRYRUN$/i.test(cycleOrId.trim())) {
    return true;
  }
  if (/-DRYRUN$/i.test(String(s.ACTIVE_CYCLE_ID || '').trim())) return true;
  return false;
}

/**
 * Pure safe-mode email guard. When safe mode is active, redirects To to settings.GPC_EMAIL,
 * strips CC, and prefixes subject, plain-text body, and HTML body with the original recipients
 * so real students or instructors are never emailed during dry runs.
 */
function applySafeModeEmailGuard_(params, settings, cycleOrId) {
  const p = params || {};
  const s = settings || (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const safeMode = resolveSafeModeActive_(s, cycleOrId);
  if (!safeMode) {
    return Object.assign({}, p, { redirected: false, originalTo: p.to || '', originalCc: p.cc || '' });
  }
  const origTo = String(p.to || '').trim() || 'none';
  const origCc = String(p.cc || '').trim() || 'none';
  const tag = '[SAFE MODE: would send to ' + origTo + ' cc:' + origCc + '] ';
  const gpcTarget = String(s.GPC_EMAIL || (typeof CONFIG !== 'undefined' ? CONFIG.GPC_EMAIL : '') || '').trim();
  const safeHtmlNotice =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#991B1B;background:#FEF2F2;border:1px solid #FECACA;padding:8px 12px;margin-bottom:14px;border-radius:4px;">' +
    '<strong>' + escapeEmailHtml_(tag.trim()) + '</strong> — Safe Mode redirected this message to ' + escapeEmailHtml_(gpcTarget) + ' and stripped CC.' +
    '</div>';
  return Object.assign({}, p, {
    to: gpcTarget,
    cc: '',
    subject: tag + String(p.subject || ''),
    body: tag + '\n\n' + String(p.body || ''),
    htmlBody: safeHtmlNotice + String(p.htmlBody || ''),
    redirected: true,
    originalTo: origTo,
    originalCc: origCc
  });
}

/**
 * Renders { htmlBody, body, senderName, replyTo } in a minimalist, plain-prose
 * personal email format (Wave H1-H3):
 *   - Subtle 3px warm-ochre top rule (#8A5A00) on white background
 *   - Begins directly at opts.greeting (zero pre-salutation header or metadata lines)
 *   - Zero HTML tables (no detailsGrid) and zero styled CTA buttons (no opts.buttons)
 *   - Inline warm-ochre links (#8A5A00), GPC sign-off, and quiet 12px footer with Privacy Policy
 */
function renderTaAllocEmail_(opts) {
  const s = opts.settings || CONFIG;
  const primary = s.THEME_PRIMARY || '#8A5A00';
  const gpcName = s.GPC_NAME || 'Ben Marwick';
  const gpcEmail = s.GPC_EMAIL || 'bmarwick@uw.edu';
  const rawPrivacyUrl = String(s.PRIVACY_POLICY_URL || CONFIG.PRIVACY_POLICY_URL || '').trim();
  const privacyUrl = /uw-anthro-web-helpers\/blob\/main\/(?:grad-students\/)?(?:ta-allocation-workflow|grad-progress-review-workflow|ta-evaluation-workflow)\/README\.md#privacy-(?:policy|notice)/i.test(rawPrivacyUrl)
    ? 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/README.md#privacy-policy'
    : rawPrivacyUrl;

  const text = [];
  const html = [];

  // Minimalist white email wrapper with subtle 3px warm-ochre top rule; starts directly at salutation
  html.push(
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;font-size:14.5px;line-height:1.55;color:#1F2937;max-width:600px;background:#FFFFFF;border-top:3px solid ' + primary + ';padding:14px 4px 10px;">'
  );

  // Greeting
  if (opts.greeting) {
    html.push('<p style="margin:0 0 12px;">' + escapeEmailHtml_(opts.greeting) + '</p>');
    text.push(opts.greeting, '');
  }

  // Main prose paragraphs
  (opts.before || []).forEach(function (p) {
    html.push('<p style="margin:0 0 12px;">' + p.html + '</p>');
    text.push(p.text, '');
  });

  // Optional numbered Next Steps list when explicitly supplied by a caller
  if (Array.isArray(opts.nextSteps) && opts.nextSteps.length) {
    html.push(
      '<ol style="margin:0 0 14px;padding-left:20px;">' +
      opts.nextSteps.map(function (step) {
        return '<li style="margin:0 0 8px;">' + step.html + '</li>';
      }).join('') +
      '</ol>'
    );
    text.push(
      opts.nextSteps.map(function (step, idx) {
        return (idx + 1) + '. ' + step.text;
      }).join('\n'),
      ''
    );
  }

  // Closing prose paragraphs
  (opts.after || []).forEach(function (p) {
    html.push('<p style="margin:0 0 12px;">' + p.html + '</p>');
    text.push(p.text, '');
  });

  // Sign-in guidance note
  if (opts.signInNote) {
    html.push('<p style="font-size:12px;color:#6B7280;margin:10px 0 12px;">' + escapeEmailHtml_(opts.signInNote) + '</p>');
    text.push(opts.signInNote, '');
  }

  // Wave BB: Optional student self-service profile discovery link
  var resolvedStudentProfileUrl = String(opts.studentProfileUrl || '').trim();
  if (!resolvedStudentProfileUrl && opts.includeStudentProfileLink) {
    var baseAppUrl = (typeof getAppUrl_ === 'function')
      ? String(getAppUrl_() || '').trim()
      : String(s.APP_URL || (typeof CONFIG !== 'undefined' && CONFIG.APP_URL) || '').trim();
    if (baseAppUrl) {
      resolvedStudentProfileUrl = baseAppUrl + (baseAppUrl.indexOf('?') === -1 ? '?view=my-profile' : '&view=my-profile');
    }
  }
  if (resolvedStudentProfileUrl) {
    var profileLink = el_('My Graduate Profile', resolvedStudentProfileUrl);
    html.push('<p style="font-size:13px;color:#4B5563;margin:8px 0 12px;">You can view your degree milestones, TA teaching history, and funding anytime on ' + profileLink.html + '.</p>');
    text.push('You can view your degree milestones, TA teaching history, and funding anytime on ' + profileLink.text + '.', '');
  }

  // Wave BD: Optional faculty open-items hub discovery link
  var resolvedFacultyHubUrl = String(opts.facultyHubUrl || '').trim();
  if (!resolvedFacultyHubUrl && opts.includeFacultyHubLink) {
    var grBaseUrl = String(s.GRAD_REVIEW_WEB_APP_URL || (typeof CONFIG !== 'undefined' && CONFIG.GRAD_REVIEW_WEB_APP_URL) || '').trim().replace(/\/+$/, '');
    if (grBaseUrl) {
      resolvedFacultyHubUrl = grBaseUrl + (grBaseUrl.indexOf('?') === -1 ? '?view=faculty' : '&view=faculty');
    }
  }
  if (resolvedFacultyHubUrl) {
    var facHubLink = el_('Your Faculty Hub', resolvedFacultyHubUrl);
    html.push('<p style="font-size:13px;color:#4B5563;margin:8px 0 12px;">You can view all your open UW Anthropology faculty items anytime on ' + facHubLink.html + '.</p>');
    text.push('You can view all your open UW Anthropology faculty items anytime on ' + facHubLink.text + '.', '');
  }

  // Sign-off clearly naming Graduate Program Coordinator
  const defaultClosing = String(opts.closing || 'Warmly,').trim();
  const signoffLines = opts.signoff || [
    defaultClosing,
    gpcName,
    'Graduate Program Coordinator, Department of Anthropology'
  ];
  html.push('<p style="margin:12px 0 14px;">' + signoffLines.map(escapeEmailHtml_).join('<br>') + '</p>');
  text.push(signoffLines.join('\n'), '');

  // Quiet 12px footer with Privacy Policy link, Reference ID, and reply routing
  const ref = opts.referenceId || 'TA-ALLOC';
  const systemLabel = String(opts.systemLabel || '').trim() || 'TA Allocation & Academic Student Employee (ASE) Policy System';
  const resolvedSenderName = String(opts.senderName || '').trim() || senderDisplayName_(s);
  const privacyLink = el_('Privacy Policy', privacyUrl);
  html.push(
    '<div style="border-top:1px solid #E5E7EB;padding-top:10px;font-size:12px;color:#6B7280;">' +
    'UW Department of Anthropology &middot; ' + escapeEmailHtml_(systemLabel) + ' &middot; ' +
    privacyLink.html + ' &middot; Ref: ' + escapeEmailHtml_(ref) +
    '. Replies go to ' + escapeEmailHtml_(gpcName) + ', Graduate Program Coordinator (' + escapeEmailHtml_(gpcEmail) + ').' +
    '</div></div>'
  );
  text.push(
    '--',
    'UW Department of Anthropology · ' + systemLabel + ' · Ref: ' + ref,
    privacyLink.text,
    'Replies go to ' + gpcName + ', Graduate Program Coordinator (' + gpcEmail + ').'
  );

  return {
    htmlBody: html.join('\n'),
    body: text.join('\n'),
    senderName: resolvedSenderName,
    replyTo: gpcEmail
  };
}

function sendFormattedTaEmail_(params) {
  const settings = getSettings_();
  let cycleOrId = (params && (params.cycle || params.cycleId)) || null;
  if (!cycleOrId && typeof getActiveCycleRow_ === 'function') {
    try { cycleOrId = getActiveCycleRow_(); } catch (e) {}
  }
  const guarded = applySafeModeEmailGuard_(params, settings, cycleOrId || settings.ACTIVE_CYCLE_ID);
  const options = {
    name: guarded.senderName || senderDisplayName_(settings),
    replyTo: guarded.replyTo || settings.GPC_EMAIL,
    htmlBody: guarded.htmlBody
  };
  if (guarded.cc) options.cc = guarded.cc;
  if (guarded.attachments) options.attachments = guarded.attachments;
  GmailApp.sendEmail(guarded.to, guarded.subject, guarded.body, options);
  return {
    to: guarded.to,
    cc: guarded.cc || '',
    originalTo: guarded.originalTo || String(params && params.to || ''),
    originalCc: guarded.originalCc || String(params && params.cc || ''),
    subject: guarded.subject,
    redirected: Boolean(guarded.redirected)
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    escapeEmailHtml_,
    formatProfessorName_,
    taExtractFirstName_,
    taFormatGreeting_,
    et_,
    eb_,
    el_,
    epara_,
    senderDisplayName_,
    resolveSafeModeActive_,
    applySafeModeEmailGuard_,
    renderTaAllocEmail_,
    sendFormattedTaEmail_
  };
}
