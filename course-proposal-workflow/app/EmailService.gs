/**
 * EmailService.gs — Plain-prose UW Anthropology Curriculum email renderer & sender.
 * Distinct teal-slate (#1F4E5F) top rule and [Anthro Curriculum] prefix so faculty
 * never confuse course proposals with TA Allocation or Graduate Review emails.
 */

function cpEmailEsc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function cpIsSafeMode_(settings) {
  var s = settings || cpGetSettings_();
  return String(s.SAFE_MODE || 'TRUE').trim().toUpperCase() !== 'FALSE';
}

function cpBuildDiffHtml_(diffs) {
  if (!Array.isArray(diffs) || !diffs.length) return '';
  var rows = diffs.map(function (d) {
    return '<tr>' +
      '<td style="padding:6px 8px;border-top:1px solid #d9e2e6;font-weight:600;vertical-align:top;color:#1F4E5F">' + cpEmailEsc_(d.label) + '</td>' +
      '<td style="padding:6px 8px;border-top:1px solid #d9e2e6;vertical-align:top;color:#7f1d1d;background:#fef2f2">' + cpEmailEsc_(d.before) + '</td>' +
      '<td style="padding:6px 8px;border-top:1px solid #d9e2e6;vertical-align:top;color:#14532d;background:#f0fdf4">' + cpEmailEsc_(d.after) + '</td>' +
    '</tr>';
  }).join('');
  return '<div style="margin:14px 0;padding:10px 12px;background:#f7fafb;border:1px solid #cfe0e6;border-radius:4px">' +
    '<div style="font-weight:700;color:#1F4E5F;margin-bottom:6px">Coordinator Edits Summary (' + diffs.length + ' field' + (diffs.length === 1 ? '' : 's') + ' updated)</div>' +
    '<table style="width:100%;border-collapse:collapse;font-size:12.5px">' +
      '<thead><tr><th style="text-align:left;padding:5px 8px;color:#475569">Field</th><th style="text-align:left;padding:5px 8px;color:#475569">Before</th><th style="text-align:left;padding:5px 8px;color:#475569">After</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table></div>';
}

function cpBuildDiffText_(diffs) {
  if (!Array.isArray(diffs) || !diffs.length) return '';
  var lines = ['Coordinator Edits Summary (' + diffs.length + ' field(s) updated):'];
  diffs.forEach(function (d) {
    lines.push('  - ' + d.label + ': "' + d.before + '" -> "' + d.after + '"');
  });
  return lines.join('\n');
}

function cpRenderEmail_(opts) {
  var o = opts || {};
  var settings = o.settings || cpGetSettings_();
  var safeMode = cpIsSafeMode_(settings);
  var chairName = String(settings.CHAIR_NAME || 'Curriculum Committee Chair').trim();
  var chairEmail = String(settings.CHAIR_EMAIL || 'bmarwick@uw.edu').trim();
  var privacyUrl = cpSafeHref_(settings.PRIVACY_URL || CP_CONFIG.DEFAULT_SETTINGS.PRIVACY_URL);
  var subject = (safeMode ? '[SAFE MODE] ' : '') + '[Anthro Curriculum] ' + String(o.subject || 'Course Proposal Update');

  var safeBannerHtml = safeMode
    ? '<div style="margin:0 0 12px;padding:8px 12px;background:#FEF3C7;border:1px solid #F59E0B;border-radius:4px;font-size:12.5px;color:#78350F"><strong>SAFE MODE TEST EMAIL:</strong> Original To: ' +
      cpEmailEsc_(o.to || '') + (o.cc ? (' · Original CC: ' + cpEmailEsc_(o.cc)) : '') + ' — redirected to Chair only.</div>'
    : '';
  var safeBannerTxt = safeMode
    ? ('[SAFE MODE TEST EMAIL — Original To: ' + (o.to || '') + (o.cc ? (' | Original CC: ' + o.cc) : '') + ']\n\n')
    : '';

  var paras = Array.isArray(o.paragraphs) ? o.paragraphs : [];
  var ctaUrl = cpSafeHref_(o.ctaUrl || '');
  var ctaLabel = String(o.ctaLabel || 'Open Proposal').trim();
  var diffHtml = cpBuildDiffHtml_(o.diffs);
  var diffTxt = cpBuildDiffText_(o.diffs);

  var bodyHtml = '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:640px;color:#1F2933;line-height:1.55;font-size:14px">' +
    '<div style="border-top:4px solid #1F4E5F;padding-top:14px">' +
      safeBannerHtml +
      '<p style="margin:0 0 10px">Hello ' + cpEmailEsc_(o.greeting || 'colleague') + ',</p>' +
      paras.map(function (p) { return '<p style="margin:0 0 10px">' + cpEmailEsc_(p) + '</p>'; }).join('') +
      (o.noteBox ? ('<div style="margin:12px 0;padding:10px 14px;background:#f4f8f9;border-left:4px solid #1F4E5F;font-size:13.5px"><strong>Reviewer Note:</strong><br>' + cpEmailEsc_(o.noteBox).replace(/\n/g, '<br>') + '</div>') : '') +
      diffHtml +
      (ctaUrl ? ('<p style="margin:14px 0"><a href="' + cpEmailEsc_(ctaUrl) + '" style="color:#1F4E5F;font-weight:700;text-decoration:underline">' + cpEmailEsc_(ctaLabel) + ' &rarr;</a></p>') : '') +
      '<p style="margin:16px 0 0">Best regards,<br>' + cpEmailEsc_(chairName) + '<br><span style="color:#5c6672;font-size:12.5px">Chair, Anthropology Curriculum Committee · University of Washington</span></p>' +
      '<hr style="border:0;border-top:1px solid #e2e8f0;margin:18px 0 10px">' +
      '<p style="margin:0;font-size:12px;color:#64748b">UW Department of Anthropology · Course Proposal Workflow' +
        (o.proposalId ? (' · Ref: ' + cpEmailEsc_(o.proposalId)) : '') +
        (privacyUrl ? (' · <a href="' + cpEmailEsc_(privacyUrl) + '" style="color:#1F4E5F">Privacy &amp; Access</a>') : '') +
        ' · Replies go to ' + cpEmailEsc_(chairEmail) + '.</p>' +
    '</div></div>';

  var textParts = [
    safeBannerTxt + 'Hello ' + (o.greeting || 'colleague') + ',',
    ''
  ].concat(paras);
  if (o.noteBox) textParts.push('', 'Reviewer Note:\n' + o.noteBox);
  if (diffTxt) textParts.push('', diffTxt);
  if (ctaUrl) textParts.push('', ctaLabel + ': ' + ctaUrl);
  textParts.push(
    '',
    'Best regards,',
    chairName,
    'Chair, Anthropology Curriculum Committee, UW Anthropology',
    '---',
    'Ref: ' + (o.proposalId || 'Curriculum') + (privacyUrl ? (' | Privacy: ' + privacyUrl) : '')
  );

  return {
    subject: subject,
    htmlBody: bodyHtml,
    textBody: textParts.join('\n'),
    safeMode: safeMode,
    effectiveTo: safeMode ? chairEmail : String(o.to || '').trim(),
    effectiveCc: safeMode ? '' : String(o.cc || '').trim(),
    replyTo: chairEmail
  };
}

function cpSendEmail_(opts) {
  var o = opts || {};
  var settings = o.settings || cpGetSettings_();
  var rendered = cpRenderEmail_(Object.assign({}, o, { settings: settings }));
  if (!rendered.effectiveTo) return { sent: false, error: 'Missing recipient email.' };
  var status = 'SENT';
  var errMsg = '';
  try {
    var mailOpts = {
      htmlBody: rendered.htmlBody,
      name: 'UW Anthropology Curriculum Committee',
      replyTo: rendered.replyTo
    };
    if (rendered.effectiveCc) mailOpts.cc = rendered.effectiveCc;
    GmailApp.sendEmail(rendered.effectiveTo, rendered.subject, rendered.textBody, mailOpts);
  } catch (err) {
    status = 'FAILED';
    errMsg = err && err.message ? err.message : String(err);
    cpLog_('ERROR', 'cpSendEmail_', errMsg, { proposalId: o.proposalId, event: o.event, to: rendered.effectiveTo });
  }
  try {
    cpAppendTabObject_(CP_CONFIG.TABS.EMAIL_LOG, {
      Timestamp: new Date().toISOString(),
      Proposal_ID: o.proposalId || '',
      Event: o.event || '',
      Recipient: rendered.effectiveTo,
      CC: rendered.effectiveCc,
      Subject: rendered.subject,
      Safe_Mode: rendered.safeMode ? 'TRUE' : 'FALSE',
      Status: status,
      Error: errMsg
    });
  } catch (_) {}
  return { sent: status === 'SENT', safeMode: rendered.safeMode, subject: rendered.subject, to: rendered.effectiveTo, error: errMsg };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { cpRenderEmail_: cpRenderEmail_, cpIsSafeMode_: cpIsSafeMode_ };
}
