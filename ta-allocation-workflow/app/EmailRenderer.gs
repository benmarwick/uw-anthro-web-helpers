/**
 * Minimalist Editorial HTML + Plain-Text Email Renderer for TA Allocation & ASE Policy
 *
 * Streamlined low-bloat layout: clean white card with a crisp 3px warm-ochre top rule
 * (#8A5A00), uppercase department kicker, compact metadata hairline, optional key-value
 * detailsGrid, clear primary CTA with subtle copyable URL, numbered Next Steps, and a
 * quiet footer preserving Graduate Program Coordinator identity, replyTo, and Privacy Policy.
 *
 * Also enforces the global Dry-Run Safe-Mode email lock inside sendFormattedTaEmail_().
 */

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
  const safeUrl = escapeEmailHtml_(url);
  return {
    html: '<a href="' + safeUrl + '" style="color:#8A5A00;font-weight:600;text-decoration:underline;">' + escapeEmailHtml_(label) + '</a>',
    text: label + ' <' + url + '>'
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
  return gpcName + ', Graduate Program Coordinator (UW Anthropology TA Allocation)';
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
  const tag = '[DRY-RUN: would send to ' + origTo + ' cc:' + origCc + '] ';
  const gpcTarget = String(s.GPC_EMAIL || (typeof CONFIG !== 'undefined' ? CONFIG.GPC_EMAIL : '') || '').trim();
  const safeHtmlNotice =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#991B1B;background:#FEF2F2;border:1px solid #FECACA;padding:8px 12px;margin-bottom:14px;border-radius:4px;">' +
    '<strong>' + escapeEmailHtml_(tag.trim()) + '</strong> — Safe-mode email lock redirected this message to ' + escapeEmailHtml_(gpcTarget) + ' and stripped CC.' +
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
 * Renders { htmlBody, body, senderName, replyTo } in a minimalist, high-readability
 * editorial email format:
 *   - 3px warm-ochre top rule (#8A5A00) on white background (no chunky dark banner box)
 *   - Compact metadata line over a 1px hairline
 *   - Optional key-value detailsGrid hairline strip
 *   - Clear primary CTA button + subtle 11px fallback link
 *   - Optional numbered nextSteps list
 *   - Quiet 12px footer with Privacy Policy, Reference ID, and GPC reply routing
 */
function renderTaAllocEmail_(opts) {
  const s = opts.settings || CONFIG;
  const primary = s.THEME_PRIMARY || '#8A5A00';
  const gpcName = s.GPC_NAME || 'Ben Marwick';
  const gpcEmail = s.GPC_EMAIL || 'bmarwick@uw.edu';
  const privacyUrl = s.PRIVACY_POLICY_URL || CONFIG.PRIVACY_POLICY_URL;
  const bannerTitle = opts.bannerTitle || 'TA Allocation & ASE Appointments';
  const senderLabel = gpcName + ', Graduate Program Coordinator (Department of Anthropology)';

  const text = [];
  const html = [];

  // Plain-text identity header
  const headerLines = [
    bannerTitle.toUpperCase(),
    'From: ' + senderLabel
  ];
  if (opts.role) headerLines.push('Role: ' + opts.role);
  if (opts.scope) headerLines.push('Scope: ' + opts.scope);
  text.push(headerLines.join('\n'), '');

  // Minimalist white editorial card with 3px warm-ochre top rule
  html.push(
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;font-size:14.5px;line-height:1.55;color:#1F2937;max-width:600px;background:#FFFFFF;border-top:3px solid ' + primary + ';padding:16px 4px 10px;">'
  );
  html.push(
    '<div style="font-size:11px;letter-spacing:0.07em;text-transform:uppercase;color:' + primary + ';font-weight:700;">UW Department of Anthropology</div>' +
    '<div style="font-size:18px;font-weight:700;color:#111827;margin:3px 0 6px;">' + escapeEmailHtml_(bannerTitle) + '</div>' +
    '<div style="font-size:12.5px;color:#4B5563;padding-bottom:10px;margin-bottom:14px;border-bottom:1px solid #E5E7EB;">' +
    '<span><strong>From:</strong> ' + escapeEmailHtml_(senderLabel) + '</span>' +
    (opts.role ? ' &middot; <span><strong>Role:</strong> ' + escapeEmailHtml_(opts.role) + '</span>' : '') +
    (opts.scope ? '<div style="margin-top:2px;color:#6B7280;">' + escapeEmailHtml_(opts.scope) + '</div>' : '') +
    '</div>'
  );

  // Greeting
  if (opts.greeting) {
    html.push('<p style="margin:0 0 12px;">' + escapeEmailHtml_(opts.greeting) + '</p>');
    text.push(opts.greeting, '');
  }

  // Body paragraphs before detailsGrid / buttons
  (opts.before || []).forEach(function (p) {
    html.push('<p style="margin:0 0 12px;">' + p.html + '</p>');
    text.push(p.text, '');
  });

  // Optional compact key-value detailsGrid (hairline rows, zero heavy fills)
  if (Array.isArray(opts.detailsGrid) && opts.detailsGrid.length) {
    const gridRowsHtml = opts.detailsGrid.map(function (item) {
      const valHtml = (item.value && typeof item.value === 'object' && item.value.html !== undefined)
        ? item.value.html
        : escapeEmailHtml_(item.value);
      return '<tr>' +
        '<td style="padding:5px 12px 5px 0;color:#6B7280;font-size:12.5px;white-space:nowrap;vertical-align:top;width:120px;">' + escapeEmailHtml_(item.label) + '</td>' +
        '<td style="padding:5px 0;color:#111827;font-size:13.5px;vertical-align:top;">' + valHtml + '</td>' +
        '</tr>';
    }).join('');
    html.push(
      '<table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E5E7EB;border-bottom:1px solid #E5E7EB;margin:12px 0 16px;">' +
      gridRowsHtml +
      '</table>'
    );
    const gridText = opts.detailsGrid.map(function (item) {
      const valTxt = (item.value && typeof item.value === 'object' && item.value.text !== undefined)
        ? item.value.text
        : String(item.value || '');
      return item.label + ': ' + valTxt;
    });
    text.push(gridText.join('\n'), '');
  }

  // Optional numbered Next Steps list (rendered BEFORE action buttons so recipients read Next Steps first)
  if (Array.isArray(opts.nextSteps) && opts.nextSteps.length) {
    html.push(
      '<div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#4B5563;margin:14px 0 6px;">Next Steps</div>' +
      '<ol style="margin:0 0 14px;padding-left:20px;">' +
      opts.nextSteps.map(function (step) {
        return '<li style="margin:0 0 8px;">' + step.html + '</li>';
      }).join('') +
      '</ol>'
    );
    text.push(
      'Next Steps:\n' + opts.nextSteps.map(function (step, idx) {
        return (idx + 1) + '. ' + step.text;
      }).join('\n'),
      ''
    );
  }

  // Body paragraphs before action button(s)
  (opts.after || []).forEach(function (p) {
    html.push('<p style="margin:0 0 12px;">' + p.html + '</p>');
    text.push(p.text, '');
  });

  // Primary CTA button (and optional secondary CTA) + subtle 11px copyable fallback link (at bottom before sign-in note)
  (opts.buttons || []).forEach(function (btn) {
    if (!btn || !btn.url) return;
    const bg = btn.secondary ? '#FFFFFF' : primary;
    const fg = btn.secondary ? primary : '#FFFFFF';
    const border = btn.secondary ? ('border:1px solid ' + primary + ';') : ('border:1px solid ' + primary + ';');
    html.push(
      '<p style="margin:14px 0 4px;"><a href="' + escapeEmailHtml_(btn.url) + '" style="display:inline-block;padding:9px 18px;background:' + bg + ';color:' + fg + ';' + border + 'text-decoration:none;border-radius:4px;font-weight:600;font-size:14px;">' + escapeEmailHtml_(btn.label) + '</a></p>' +
      '<p style="font-size:11px;color:#6B7280;margin:0 0 12px;">Or copy this link into your browser: <a href="' + escapeEmailHtml_(btn.url) + '" style="color:' + primary + ';word-break:break-all;">' + escapeEmailHtml_(btn.url) + '</a></p>'
    );
    text.push(btn.label + ' <' + btn.url + '>', '');
  });

  // Sign-in guidance note
  if (opts.signInNote) {
    html.push('<p style="font-size:12px;color:#6B7280;margin:10px 0 12px;">' + escapeEmailHtml_(opts.signInNote) + '</p>');
    text.push(opts.signInNote, '');
  }

  // Sign-off clearly naming Graduate Program Coordinator
  const signoffLines = opts.signoff || [
    'Warmly,',
    gpcName,
    'Graduate Program Coordinator, Department of Anthropology'
  ];
  html.push('<p style="margin:12px 0 14px;">' + signoffLines.map(escapeEmailHtml_).join('<br>') + '</p>');
  text.push(signoffLines.join('\n'), '');

  // Quiet 12px footer with Privacy Policy link, Reference ID, and reply routing
  const ref = opts.referenceId || 'TA-ALLOC';
  const privacyLink = el_('Privacy Policy', privacyUrl);
  html.push(
    '<div style="border-top:1px solid #E5E7EB;padding-top:10px;font-size:12px;color:#6B7280;">' +
    'UW Department of Anthropology &middot; TA Allocation &amp; ASE Policy System &middot; ' +
    privacyLink.html + ' &middot; Ref: ' + escapeEmailHtml_(ref) +
    '. Replies go to ' + escapeEmailHtml_(gpcName) + ', Graduate Program Coordinator (' + escapeEmailHtml_(gpcEmail) + ').' +
    '</div></div>'
  );
  text.push(
    '--',
    'UW Department of Anthropology · TA Allocation & ASE Policy System · Ref: ' + ref,
    privacyLink.text,
    'Replies go to ' + gpcName + ', Graduate Program Coordinator (' + gpcEmail + ').'
  );

  return {
    htmlBody: html.join('\n'),
    body: text.join('\n'),
    senderName: senderDisplayName_(s),
    replyTo: gpcEmail
  };
}

function sendFormattedTaEmail_(params) {
  const settings = getSettings_();
  let cycleObj = params && params.cycle ? params.cycle : null;
  if (!cycleObj && typeof getActiveCycleRow_ === 'function') {
    try { cycleObj = getActiveCycleRow_(); } catch (e) {}
  }
  const guarded = applySafeModeEmailGuard_(params, settings, cycleObj || settings.ACTIVE_CYCLE_ID);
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
    et_,
    eb_,
    el_,
    epara_,
    senderDisplayName_,
    resolveSafeModeActive_,
    applySafeModeEmailGuard_,
    renderTaAllocEmail_
  };
}
