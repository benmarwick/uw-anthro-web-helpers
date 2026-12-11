function C_() { return getConfig_(); }
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;

/* Sliding-window rate limit in the script cache. The identifier is hashed, so the cache key
   stays short whatever the caller sends. */
function checkRateLimit_(identifier, action, maxRequests) {
  const sec = C_().SECURITY || {};
  const windowMs = sec.RATE_LIMIT_WINDOW_MS || RATE_LIMIT_WINDOW_MS;
  const max = maxRequests || sec.RATE_LIMIT_MAX_REQUESTS || RATE_LIMIT_MAX_REQUESTS;
  const cache = CacheService.getScriptCache();
  const digest = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(action) + '|' + String(identifier)));
  const key = 'rl_' + digest;
  const now = Date.now();
  const windowStart = now - windowMs;
  let requests = [];
  const cached = cache.get(key);
  if (cached) {
    try { requests = JSON.parse(cached).filter(function(t) { return t > windowStart; }); } catch (e) { requests = []; }
  }
  if (requests.length >= max) {
    const retryAfter = Math.ceil((Math.min.apply(null, requests) + windowMs - now) / 1000);
    return { allowed: false, retryAfter: retryAfter, remaining: 0 };
  }
  requests.push(now);
  cache.put(key, JSON.stringify(requests), Math.ceil(windowMs / 1000));
  return { allowed: true, retryAfter: 0, remaining: max - requests.length };
}

/* Stores text as the person typed it: length-capped, with control characters removed.
   Escaping happens on output (the pages use <?= ?>, the PDF is plain text, emails escape names). */
function sanitizeInput_(input, options = {}) {
  if (input === null || input === undefined) return '';
  const defaultMax = (C_().SECURITY && C_().SECURITY.SANITIZE_MAX_LENGTH) || 10000;
  const { maxLength = defaultMax, allowNewlines = true } = options;
  let output = String(input).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (!allowNewlines) output = output.replace(/[\n\t]+/g, ' ');
  if (output.length > maxLength) output = output.substring(0, maxLength);
  return output;
}

function sanitizePayload_(payload) {
  if (!payload || typeof payload !== 'object') return payload;

  const sanitized = {};

  for (const [key, value] of Object.entries(payload)) {
    if (key === 'ratings' && typeof value === 'object') {
      sanitized[key] = {};
      for (const [rKey, rVal] of Object.entries(value)) {
        const num = Number(rVal);
        sanitized[key][sanitizeInput_(rKey, { maxLength: 50, allowHtml: false })] = isNaN(num) ? 0 : Math.max(1, Math.min(5, num));
      }
    } else if (key === 'responses' && typeof value === 'object') {
      sanitized[key] = {};
      for (const [rKey, rVal] of Object.entries(value)) {
        sanitized[key][sanitizeInput_(rKey, { maxLength: 50, allowHtml: false })] = sanitizeInput_(rVal, { maxLength: 5000, allowHtml: false, allowNewlines: true });
      }
    } else if (key === 'taskStatus' && typeof value === 'object') {
      sanitized[key] = {};
      for (const [tKey, tVal] of Object.entries(value)) {
        if (!/^task_[\w()\/,.'&;#-]{1,150}$/.test(tKey)) continue;
        var safeVal = String(tVal).replace(/[<>"'&]/g, '').substring(0, 20);
        if (['satisfactory', 'unsatisfactory', 'na'].includes(safeVal)) {
          sanitized[key][tKey] = safeVal;
        }
      }
    } else if (key === 'feedback') {
      sanitized[key] = sanitizeInput_(value, { maxLength: (C_().SECURITY && C_().SECURITY.SANITIZE_MAX_LENGTH) || 10000, allowHtml: false, allowNewlines: true });
    } else if (key === 'signatureName' || key === 'taSignatureName' || key === 'profSignatureName') {
      sanitized[key] = sanitizeInput_(value, { maxLength: 200, allowHtml: false, allowNewlines: false });
    } else if (key === 'signatureTimestamp' || key === 'taSignatureTimestamp' || key === 'profSignatureTimestamp') {
      sanitized[key] = sanitizeInput_(value, { maxLength: 50, allowHtml: false });
    } else {
      sanitized[key] = sanitizeInput_(value, { maxLength: 5000, allowHtml: false, allowNewlines: true });
    }
  }

  return sanitized;
}

function rotateToken_(evaluationId) {
  const sheet = getMasterSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return null;

  const headers = data[0];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  for (let r = 1; r < data.length; r++) {
    if (data[r][col.Evaluation_ID] === evaluationId) {
      const row = rowObject_(data, col, r);
      const now = new Date();
      const nowIso = now.toISOString();
      const newToken = Utilities.getUuid();
      const newExpiryIso = computeTokenExpiryIso_(row.term, now);
      const oldStatus = row.status;
      const effectiveStatus = effectiveStatusForAccess_(row);
      const reopened = oldStatus === C_().STATUSES.ESCALATED && effectiveStatus !== oldStatus;

      sheet.getRange(r + 1, col.Secure_Token + 1).setValue(newToken);
      sheet.getRange(r + 1, col.Token_Expiry + 1).setValue(newExpiryIso);

      if (reopened) {
        const updatedPayload = Object.assign({}, row.dataPayload || {});
        if (!updatedPayload.escalatedAt) updatedPayload.escalatedAt = nowIso;
        if (!updatedPayload.escalatedStage) updatedPayload.escalatedStage = effectiveStatus;
        sheet.getRange(r + 1, col.Status + 1).setValue(effectiveStatus);
        if (col.Reminder_Count !== undefined) sheet.getRange(r + 1, col.Reminder_Count + 1).setValue(0);
        if (col.Last_Action_Date !== undefined) sheet.getRange(r + 1, col.Last_Action_Date + 1).setValue(nowIso);
        if (col.Data_Payload !== undefined) sheet.getRange(r + 1, col.Data_Payload + 1).setValue(JSON.stringify(updatedPayload));
      }

      logEvent_({
        action: C_().ACTIONS.TOKEN_REGENERATED,
        evaluationId,
        oldStatus: oldStatus,
        newStatus: reopened ? effectiveStatus : oldStatus,
        details: { reason: 'rotation', reopenedFromEscalated: reopened },
        actorEmail: activeEmail_() || 'SYSTEM'
      });

      logInfo_('Security.rotateToken', `Token rotated for ${evaluationId}`, { evaluationId, reopenedFromEscalated: reopened });
      SpreadsheetApp.flush();

      const finalStatus = reopened ? effectiveStatus : oldStatus;
      const action = stageActionForStatus_(finalStatus) || 'prof_eval';
      const link = C_().APP_URL + '?action=' + action + '&token=' + newToken;
      return {
        token: newToken,
        expiry: newExpiryIso,
        status: finalStatus,
        action: action,
        link: link,
        reopened: reopened
      };
    }
  }
  return null;
}

/* Extends Token_Expiry in-place (preserving Secure_Token so existing emailed links keep working)
   and reopens legacy ESCALATED rows to their pending stage. */
function extendTokenExpiryInPlace_(evaluationId, nowDate) {
  const row = findRowByEvaluationId_(evaluationId);
  if (!row) return null;
  if (row.status === C_().STATUSES.COMPLETED || row.status === C_().STATUSES.PDF_GENERATING) return null;

  const now = (nowDate instanceof Date && !isNaN(nowDate.getTime())) ? nowDate : new Date();
  const nowIso = now.toISOString();
  const effectiveStatus = effectiveStatusForAccess_(row);
  const reopened = row.status === C_().STATUSES.ESCALATED && effectiveStatus !== row.status;
  const minExpiryIso = computeTokenExpiryIso_(row.term, now);
  const existingExpMs = row.tokenExpiry ? new Date(row.tokenExpiry).getTime() : NaN;
  const minExpMs = new Date(minExpiryIso).getTime();
  const needsExpiryUpdate = isNaN(existingExpMs) || existingExpMs < minExpMs;
  const token = isTokenShape_(row.secureToken) ? row.secureToken : Utilities.getUuid();
  const tokenCreated = token !== row.secureToken;

  const updates = {};
  if (tokenCreated) updates.secureToken = token;
  if (needsExpiryUpdate || tokenCreated) updates.tokenExpiry = minExpiryIso;
  if (reopened) {
    const updatedPayload = Object.assign({}, row.dataPayload || {});
    if (!updatedPayload.escalatedAt) updatedPayload.escalatedAt = nowIso;
    if (!updatedPayload.escalatedStage) updatedPayload.escalatedStage = effectiveStatus;
    updates.status = effectiveStatus;
    updates.reminderCount = 0;
    updates.lastActionDate = nowIso;
    updates.dataPayload = updatedPayload;
  }

  if (Object.keys(updates).length > 0) {
    updateRow_(row.rowNum, updates);
    logEvent_({
      action: C_().ACTIONS.TOKEN_REGENERATED,
      evaluationId: row.evaluationId,
      oldStatus: row.status,
      newStatus: reopened ? effectiveStatus : row.status,
      details: { reason: 'extend_in_place', tokenCreated: tokenCreated, reopenedFromEscalated: reopened },
      actorEmail: activeEmail_() || 'SYSTEM'
    });
  }

  const finalStatus = reopened ? effectiveStatus : row.status;
  const action = stageActionForStatus_(finalStatus) || 'prof_eval';
  return {
    token: token,
    expiry: updates.tokenExpiry || row.tokenExpiry,
    status: finalStatus,
    action: action,
    link: C_().APP_URL + '?action=' + action + '&token=' + token,
    reopened: reopened,
    extended: needsExpiryUpdate || tokenCreated
  };
}

function protectAdminSheets_() {
  if (C_().SECURITY && C_().SECURITY.SHEET_PROTECTION_ENABLED === false) {
    logInfo_('Security.protectAdminSheets', 'Sheet protection skipped (SECURITY.SHEET_PROTECTION_ENABLED is false)');
    return false;
  }
  const ss = getSpreadsheet_();
  const adminEmails = [C_().ADMIN_EMAIL];

  const sheetsToProtect = [
    C_().AUDIT_LOG_SHEET_NAME,
    C_().LOGS_SHEET_NAME,
    C_().DEAD_LETTER_SHEET_NAME,
    C_().MASTER_SHEET_NAME,
    C_().SETTINGS_SHEET_NAME
  ];

  sheetsToProtect.forEach(sheetName => {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) return;

    const protections = sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET);
    protections.forEach(p => p.remove());

    const protection = sheet.protect();
    protection.setDescription('Protected by TA Evaluation System');
    protection.removeEditors(protection.getEditors());
    protection.addEditors(adminEmails);

    if (sheetName === C_().MASTER_SHEET_NAME) {
      const headerRange = sheet.getRange(1, 1, 1, sheet.getLastColumn());
      const headerProtection = headerRange.protect();
      headerProtection.setDescription('Header row protected');
      headerProtection.removeEditors(headerProtection.getEditors());
      headerProtection.addEditors(adminEmails);

      const dataRange = sheet.getRange(2, 1, sheet.getMaxRows() - 1, sheet.getLastColumn());
      const dataProtection = dataRange.protect();
      dataProtection.setDescription('Data rows - coordinators only');
      dataProtection.removeEditors(dataProtection.getEditors());
      dataProtection.addEditors(adminEmails);
    }
  });

  logInfo_('Security.protectAdminSheets', 'Sheet protections applied', { sheets: sheetsToProtect });
  return true;
}

function validateCspNonce_() {
  const nonce = Utilities.base64Encode(Utilities.computeHmacSha256Signature('secret', Utilities.getUuid()));
  return nonce;
}

function generateCspHeader_(nonce) {
  return `default-src 'self'; script-src 'self' 'unsafe-inline' https://script.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://script.google.com; base-uri 'self'; form-action 'self'`;
}

function isTokenExpired_(expiryStr) {
  // A launched row always has an expiry; a missing or unparseable one is treated as expired.
  if (!expiryStr) return true;
  const t = new Date(expiryStr).getTime();
  if (isNaN(t)) return true;
  return t < Date.now();
}

function isTokenExpiringSoon_(expiryStr, minRemainingDays) {
  if (!expiryStr) return true;
  const t = new Date(expiryStr).getTime();
  if (isNaN(t)) return true;
  const days = (minRemainingDays !== undefined && minRemainingDays !== null) ? Number(minRemainingDays) : 14;
  return t < (Date.now() + days * DAY_MS_);
}

function getCurrentUserEmailSafe_() {
  try {
    const email = Session.getActiveUser().getEmail();
    return (email && email.includes('@uw.edu')) ? email : 'ANONYMOUS';
  } catch (e) {
    return 'ANONYMOUS';
  }
}

/* ---------- Who is calling ---------- */

/* The signed-in visitor's email, lowercased, or '' when Google does not reveal it. */
function activeEmail_() {
  try { return normEmail_(Session.getActiveUser().getEmail()); } catch (e) { return ''; }
}

/* The account the script runs as: the owner for the web app ("Execute as: Me") and for triggers. */
function ownerEmail_() {
  try { return normEmail_(Session.getEffectiveUser().getEmail()); } catch (e) { return ''; }
}

/* Menu items: only ADMIN_EMAIL may run them. This does not depend on how the web app is
   deployed: a web app visitor is a different account, so calls through google.script.run fail. */
function assertOwner_() {
  const active = activeEmail_();
  if (!active || active !== normEmail_(C_().ADMIN_EMAIL)) {
    throw new Error('Only the Graduate Program Coordinator of the TA Evaluation System can run this.');
  }
}

/* Trigger handlers: allow ADMIN_EMAIL, script owner, or a trigger event whose triggerUid is one of this
   project's own triggers for this handler. A forged event object does not carry a real ID. */
function assertTriggerOrOwner_(e, handlerName) {
  const active = activeEmail_();
  const owner = ownerEmail_();
  if (active && (active === normEmail_(C_().ADMIN_EMAIL) || (owner && active === owner))) return;
  const uid = e && e.triggerUid ? String(e.triggerUid) : '';
  if (!active && uid) {
    const match = ScriptApp.getProjectTriggers().some(function(t) {
      return String(t.getUniqueId()) === uid && (!handlerName || t.getHandlerFunction() === handlerName);
    });
    if (match) return;
    logWarn_('Security.assertTriggerOrOwner', 'Trigger ID not recognised', { handler: handlerName, triggerUid: uid });
  }
  throw new Error('Not authorized.');
}

/* ---------- Evaluation access ---------- */

const STAGE_ACTIONS_ = {
  PROF_EVAL_PENDING: 'prof_eval',
  TA_RESPONSE_PENDING: 'ta_respond',
  PROF_SIGN_PENDING: 'prof_sign'
};

/* Fields each stage may write into Data_Payload. Anything else in a submission is dropped,
   so a TA cannot overwrite the instructor's evaluation and the reverse. */
const STAGE_FIELDS_ = {
  prof_eval: ['evalBasis', 'visitationDate', 'visitationDescription', 'taskStatus', 'otherDuties',
              'strengths', 'concerns', 'feedback', 'ratings', 'signatureName'],
  ta_respond: ['responses', 'taSignatureName'],
  prof_sign: ['profSignatureName']
};

function stageActionForStatus_(status) {
  return STAGE_ACTIONS_[status] || null;
}

/* Recovers the active pending stage for any legacy row whose Status was overwritten with ESCALATED. */
function inferPendingStageForEscalatedRow_(row) {
  const payload = (row && row.dataPayload && typeof row.dataPayload === 'object') ? row.dataPayload : {};
  if (payload.escalatedStage && STAGE_ACTIONS_[payload.escalatedStage]) {
    return payload.escalatedStage;
  }
  if (payload.taSignatureName || payload.taSignatureTimestamp ||
      (payload.responses && (payload.responses.self_eval || payload.responses.context || payload.responses.looking_ahead))) {
    return C_().STATUSES.PROF_SIGN_PENDING;
  }
  if (payload.signatureName || payload.signatureTimestamp) {
    return C_().STATUSES.TA_RESPONSE_PENDING;
  }
  return C_().STATUSES.PROF_EVAL_PENDING;
}

/* Returns the effective workflow status for access control: legacy ESCALATED rows map back to
   their open pending stage so overdue instructors/TAs are never locked out. */
function effectiveStatusForAccess_(row) {
  if (!row) return '';
  if (row.status === C_().STATUSES.ESCALATED) {
    return inferPendingStageForEscalatedRow_(row);
  }
  return row.status;
}

const MAX_TOKEN_AUTO_EXTENSIONS_ = 3;

/* Self-heals an open row for a verified UW participant (checkStageAccess_ MUST already have passed):
   1) Reopens legacy ESCALATED rows back to their active pending stage while preserving escalatedAt.
   2) Auto-extends expired Token_Expiry in-place (preserving Secure_Token) up to MAX_TOKEN_AUTO_EXTENSIONS_
      times (Wave AW Part 2 cap so links cannot be refreshed indefinitely). */
function ensureRowAccessibleForVerifiedUser_(row, effectiveStatus, actorEmail, opts) {
  if (!row) return { ok: false, expiredCapped: false };
  const wasEscalated = row.status === CONFIG.STATUSES.ESCALATED && effectiveStatus && effectiveStatus !== row.status;
  const wasExpired = isTokenExpired_(row.tokenExpiry);
  if (!wasEscalated && !wasExpired) return { ok: true, extended: false, expiredCapped: false };

  const curPayload = (row.dataPayload && typeof row.dataPayload === 'object') ? row.dataPayload : {};
  const extCount = Number(curPayload.tokenAutoExtendCount || 0);
  if (wasExpired && extCount >= MAX_TOKEN_AUTO_EXTENSIONS_) {
    logWarn_('Security.ensureRowAccessibleForVerifiedUser', 'Token auto-extension cap reached', {
      evaluationId: row.evaluationId, extCount: extCount
    });
    return { ok: false, extended: false, expiredCapped: true };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const oldStatus = row.status;
  const updates = {};
  const updatedPayload = Object.assign({}, curPayload);
  let payloadChanged = false;

  if (wasEscalated) {
    if (!updatedPayload.escalatedAt) updatedPayload.escalatedAt = nowIso;
    if (!updatedPayload.escalatedStage) updatedPayload.escalatedStage = effectiveStatus;
    updates.status = effectiveStatus;
    updates.reminderCount = 0;
    updates.lastActionDate = nowIso;
    row.status = effectiveStatus;
    row.reminderCount = 0;
    row.lastActionDate = nowIso;
    payloadChanged = true;
  }

  if (wasExpired) {
    const newExpiryIso = computeTokenExpiryIso_(row.term, now);
    updates.tokenExpiry = newExpiryIso;
    row.tokenExpiry = newExpiryIso;
    updatedPayload.tokenAutoExtendCount = extCount + 1;
    updatedPayload.lastTokenAutoExtendAt = nowIso;
    payloadChanged = true;
  }

  if (payloadChanged) {
    updates.dataPayload = updatedPayload;
    row.dataPayload = updatedPayload;
  }

  try {
    updateRow_(row.rowNum, updates, { flush: !(opts && opts.skipFlush) });
    logEvent_({
      action: CONFIG.ACTIONS.TOKEN_REGENERATED,
      evaluationId: row.evaluationId,
      oldStatus: oldStatus,
      newStatus: row.status,
      details: {
        reason: 'auto_recovered_for_verified_user',
        reopenedFromEscalated: wasEscalated,
        autoExtendedExpiry: wasExpired,
        autoExtendCount: wasExpired ? (extCount + 1) : extCount
      },
      actorEmail: actorEmail || activeEmail_() || 'SYSTEM'
    });
  } catch (err) {
    logWarn_('Security.ensureRowAccessibleForVerifiedUser', 'Could not persist auto-recovery', {
      evaluationId: row.evaluationId, error: err.message
    });
  }
  return { ok: true, extended: true, expiredCapped: false };
}

function pickStageFields_(action, payload) {
  const allowed = STAGE_FIELDS_[action] || [];
  const out = {};
  allowed.forEach(function(k) {
    if (payload && Object.prototype.hasOwnProperty.call(payload, k)) out[k] = payload[k];
  });
  return out;
}

/* Checks that the signed-in user is the person this stage belongs to.
   Returns { ok: true, email } or { ok: false, error }. */
function checkStageAccess_(row, action) {
  const email = activeEmail_();
  if (!email) {
    return { ok: false, error: 'Sign in with your UW Google account to open this evaluation.' };
  }
  const problem = addressProblem_(row.profEmail, row.taEmail);
  if (problem) {
    return { ok: false, error: 'This evaluation cannot be opened because ' + problem + '. Contact the Graduate Program Coordinator.' };
  }
  const isTaStage = action === 'ta_respond';
  const expected = normEmail_(isTaStage ? row.taEmail : row.profEmail);
  if (!expected || email !== expected) {
    return {
      ok: false,
      error: 'This evaluation link is for the ' + (isTaStage ? 'TA' : 'instructor') +
        '. You are signed in as ' + email + '. Sign in with the UW account the email was sent to, or contact the Graduate Program Coordinator.'
    };
  }
  return { ok: true, email: email };
}

/* Loads the row for a token and checks stage, identity, and auto-recovers expired/escalated access
   for verified UW participants.
   requiredAction: stage string (e.g. 'prof_eval') OR array of allowed stages (e.g. ['prof_eval', 'ta_respond']).
   Returns { row, email, stage } or { error }. */
function loadAuthorizedRow_(token, requiredAction) {
  const row = findRowByToken_(token);
  if (!row) return { error: 'Invalid or expired evaluation link.' };
  if (row.status === CONFIG.STATUSES.COMPLETED || row.status === CONFIG.STATUSES.PDF_GENERATING) {
    return { error: 'This evaluation has already been signed and is closed for input.' };
  }
  const effectiveStatus = effectiveStatusForAccess_(row);
  const stage = stageActionForStatus_(effectiveStatus);
  const stageAllowed = Array.isArray(requiredAction)
    ? (stage && requiredAction.indexOf(stage) !== -1)
    : (stage && stage === requiredAction);
  if (!stageAllowed) return { error: 'This step is not open for input.' };
  const access = checkStageAccess_(row, stage);
  if (!access.ok) {
    logWarn_('Security.loadAuthorizedRow', 'Access refused', { evaluationId: row.evaluationId, action: stage, user: activeEmail_() || 'ANONYMOUS' });
    return { error: access.error };
  }
  const rec = ensureRowAccessibleForVerifiedUser_(row, effectiveStatus, access.email);
  if (rec && rec.expiredCapped) {
    return { error: 'This evaluation link has expired and reached the automatic renewal limit. Contact the Graduate Program Coordinator for a fresh link.' };
  }
  return { row: row, email: access.email, stage: stage };
}

/* What each stage must contain. Returns an error message, or '' when the submission is complete. */
function validateStageFields_(action, f) {
  const filled = function(v) { return typeof v === 'string' && v.trim().length > 0; };
  if (action === 'prof_eval') {
    const missing = [];
    if (['class_visitation', 'other'].indexOf(f.evalBasis) === -1) missing.push('basis of evaluation');
    const ts = f.taskStatus || {};
    const unrated = DUTY_LIST_.filter(function(d) { return ['satisfactory', 'unsatisfactory', 'na'].indexOf(ts[dutyKey_(d)]) === -1; });
    if (unrated.length) missing.push('a rating for every duty (' + unrated.length + ' missing)');
    if (!filled(f.strengths)) missing.push('strengths');
    if (!filled(f.concerns)) missing.push('concerns/challenges');
    if (!filled(f.feedback) || f.feedback.trim().length < 10) missing.push('additional feedback (at least 10 characters)');
    return missing.length ? 'Please complete: ' + missing.join('; ') + '.' : '';
  }
  if (action === 'ta_respond') {
    const r = f.responses || {};
    const missing = [['context', 'Context'], ['self_eval', 'Self-evaluation'], ['looking_ahead', 'Looking ahead']]
      .filter(function(p) { return !filled(r[p[0]]); }).map(function(p) { return p[1]; });
    return missing.length ? 'Please complete: ' + missing.join('; ') + '.' : '';
  }
  return '';
}

const TOKEN_RE_ = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Links carry a UUID. Anything else is refused before the cache, the lock or the sheet is touched. */
function isTokenShape_(token) {
  return typeof token === 'string' && TOKEN_RE_.test(token);
}

/* SHA-256 hash of a token so used stage links can open read-only receipts without storing raw old tokens. */
function hashToken_(token) {
  const s = String(token || '').trim();
  if (!s) return '';
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.computeDigest === 'function' && Utilities.DigestAlgorithm && Utilities.DigestAlgorithm.SHA_256) {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s);
    return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
  }
  let h1 = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h1 ^= s.charCodeAt(i);
    h1 = (h1 + ((h1 << 1) + (h1 << 4) + (h1 << 7) + (h1 << 8) + (h1 << 24))) >>> 0;
  }
  return 'fnv_' + h1.toString(16) + '_' + s.length;
}

/* Masks UW email local part(s) for wrong-account screens (e.g., jdoe@uw.edu -> j***@uw.edu). */
function maskUwEmail_(rawEmail) {
  const str = String(rawEmail || '').trim();
  if (!str) return '';
  return str.split(/[,;\r\n]+/).map(function(part) {
    const clean = String(part || '').trim().toLowerCase();
    if (!clean) return '';
    const at = clean.indexOf('@');
    if (at === -1) return clean.slice(0, 1) + '***';
    return clean.slice(0, 1) + '***' + clean.slice(at);
  }).filter(Boolean).join(', ');
}

/* Verifies that a viewer of a COMPLETED / PDF_GENERATING evaluation is the instructor, the TA, or the GPC. */
function checkCompletedViewAccess_(row) {
  const email = activeEmail_();
  if (!email) {
    return {
      ok: false,
      error: 'Sign in with your UW Google account to view this completed evaluation.',
      expectedRole: 'The course instructor or assigned TA',
      expectedEmail: [row && row.profEmail, row && row.taEmail].filter(Boolean).join(', ')
    };
  }
  const prof = normEmail_(row && row.profEmail);
  const ta = normEmail_(row && row.taEmail);
  if (email === prof || email === ta || isAdminUser_()) {
    return { ok: true, email: email };
  }
  return {
    ok: false,
    error: 'This completed evaluation is only visible to the course instructor, the assigned TA, and the Graduate Program Coordinator. You are signed in as ' + email + '.',
    expectedRole: 'The course instructor or assigned TA',
    expectedEmail: [row && row.profEmail, row && row.taEmail].filter(Boolean).join(', ')
  };
}

/* Verifies that a viewer reopening a used stage link matches that stage's participant role (or GPC). */
function checkReceiptAccess_(row, stage) {
  const email = activeEmail_();
  const isTaStage = stage === 'ta_respond';
  const expectedEmail = isTaStage ? (row && row.taEmail) : (row && row.profEmail);
  const expectedRole = isTaStage ? 'The assigned Teaching Assistant' : 'The course instructor';
  if (!email) {
    return {
      ok: false,
      error: 'Sign in with your UW Google account to view your submitted receipt.',
      expectedRole: expectedRole,
      expectedEmail: expectedEmail || ''
    };
  }
  if (email === normEmail_(expectedEmail) || isAdminUser_()) {
    return { ok: true, email: email };
  }
  return {
    ok: false,
    error: 'This evaluation link belongs to ' + (isTaStage ? 'the assigned TA' : 'the course instructor') + '. You are signed in as ' + email + '.',
    expectedRole: expectedRole,
    expectedEmail: expectedEmail || ''
  };
}

/* A row's addresses are usable when both are UW addresses and they belong to different people.
   The one exception is a test row where ADMIN_EMAIL is both the instructor and the TA.
   Returns an error message, or ''. */
function addressProblem_(profEmail, taEmail) {
  const p = normEmail_(profEmail), t = normEmail_(taEmail), admin = normEmail_(C_().ADMIN_EMAIL);
  const uw = /^[^@\s]+@uw\.edu$/;
  if (!uw.test(p)) return 'the instructor address is not a @uw.edu address';
  if (!uw.test(t)) return 'the TA address is not a @uw.edu address';
  if (p === t && p !== admin) return 'the instructor and TA addresses are the same';
  return '';
}
