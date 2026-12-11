function C_() { return getConfig_(); }

const GENERIC_ERROR_ = 'Something went wrong. Please try again; if it keeps happening, contact the Graduate Program Coordinator.';

function doGet(e) {
  try {
    return handleRequest_(e);
  } catch (err) {
    logError_('WebApp.doGet', err.message, { stack: err.stack });
    return renderError_(GENERIC_ERROR_);
  }
}

function adminJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function buildEvalPageUrl_(action, token) {
  const base = String((C_() && C_().APP_URL) || '').trim();
  if (!base) return '';
  const parts = [];
  if (action) parts.push('action=' + encodeURIComponent(action));
  if (token) parts.push('token=' + encodeURIComponent(token));
  return parts.length ? (base + '?' + parts.join('&')) : base;
}

function appendPriorToken_(existingArr, entry) {
  const list = Array.isArray(existingArr) ? existingArr.filter(function(item) {
    return item && item.hash && item.hash !== entry.hash;
  }) : [];
  list.push(entry);
  return list.slice(-12);
}

function safeJsonForHtmlScript_(obj) {
  return JSON.stringify(obj == null ? {} : obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function findRowByPriorToken_(token, masterRows) {
  if (!isTokenShape_(token)) return null;
  const h = hashToken_(token);
  if (!h) return null;
  const m = masterRows || readMasterRows_();
  for (let r = 1; r < m.data.length; r++) {
    const rawPayload = String(m.data[r][m.col.Data_Payload] || '');
    if (rawPayload.indexOf(h) === -1) continue;
    const row = rowObject_(m.data, m.col, r);
    const list = row.dataPayload && Array.isArray(row.dataPayload._priorTokens) ? row.dataPayload._priorTokens : [];
    for (let j = list.length - 1; j >= 0; j--) {
      if (list[j] && list[j].hash === h) {
        return { row: row, entry: list[j] };
      }
    }
  }
  return null;
}

function describeNextEvalHolder_(row) {
  const st = String((row && row.status) || '').trim().toUpperCase();
  if (st === CONFIG.STATUSES.PROF_EVAL_PENDING) return 'the course instructor (Step 1)';
  if (st === CONFIG.STATUSES.TA_RESPONSE_PENDING) return (row && row.taName ? row.taName : 'the Teaching Assistant') + ' for Step 2 (TA Self-Evaluation & Time Sheet)';
  if (st === CONFIG.STATUSES.PROF_SIGN_PENDING) return (row && row.profName ? row.profName : 'the course instructor') + ' for Step 3 (Final Sign-Off)';
  if (st === CONFIG.STATUSES.PDF_GENERATING) return 'generating the signed PDF (emailed within 1–5 minutes)';
  if (st === CONFIG.STATUSES.COMPLETED) return 'finalized and archived';
  return 'the Graduate Program Office';
}

function buildReceiptSummary_(row, stage) {
  const p = (row && row.dataPayload) || {};
  if (stage === 'prof_eval') {
    const ts = p.taskStatus || {};
    const sat = [], unsat = [];
    let naCount = 0;
    (DUTY_LIST_ || []).forEach(function(d) {
      const k = 'task_' + String(d).replace(/ /g, '_').toLowerCase();
      const v = ts[k] || '';
      if (v === 'satisfactory') sat.push(d);
      else if (v === 'unsatisfactory') unsat.push(d);
      else if (v === 'na') naCount++;
    });
    return {
      stage: 'prof_eval',
      stageNum: 1,
      stageTitle: 'Instructor Evaluation',
      evalBasis: p.evalBasis === 'class_visitation' ? 'Class visitation' : (p.evalBasis ? 'Other observation / review' : ''),
      visitationDate: p.visitationDate || '',
      visitationDescription: p.visitationDescription || '',
      satCount: sat.length,
      unsatCount: unsat.length,
      naCount: naCount,
      satDuties: sat,
      unsatDuties: unsat,
      otherDuties: p.otherDuties || '',
      strengths: p.strengths || '',
      concerns: p.concerns || '',
      feedback: p.feedback || '',
      signatureName: p.signatureName || ''
    };
  }
  if (stage === 'ta_respond') {
    const resp = p.responses || {};
    return {
      stage: 'ta_respond',
      stageNum: 2,
      stageTitle: 'TA Self-Evaluation & Time Sheet',
      context: resp.context || '',
      selfEval: resp.self_eval || '',
      lookingAhead: resp.looking_ahead || '',
      timesheetName: p.timesheetOriginalName || p.timesheetFileName || '',
      signatureName: p.taSignatureName || ''
    };
  }
  return {
    stage: 'prof_sign',
    stageNum: 3,
    stageTitle: 'Instructor Final Sign-Off',
    signatureName: p.profSignatureName || ''
  };
}

function isTaEvalStaffViewer_() {
  if (typeof isAdminUser_ === 'function' && isAdminUser_()) return true;
  const em = typeof activeEmail_ === 'function' ? activeEmail_() : '';
  const cc = (C_() && C_().COMPLETION_CC_EMAIL) ? normEmail_(C_().COMPLETION_CC_EMAIL) : '';
  return Boolean(em && cc && normEmail_(em) === cc);
}

function handleRequest_(e) {
  const params = (e && e.parameter) || {};
  const action = params.action;
  const token = params.token;
  const pageUrl = buildEvalPageUrl_(action, token);

  if (action === 'ping') {
    return ContentService.createTextOutput('pong').setMimeType(ContentService.MimeType.TEXT);
  }
  if (action === 'health') {
    // Health data is read-only and for the Graduate Program Coordinator only.
    if (!isAdminUser_()) {
      logWarn_('WebApp.handleRequest', 'Admin endpoint refused', { action: action, user: activeEmail_() || 'ANONYMOUS' });
      return adminJson_({ success: false, error: 'Not authorized.' });
    }
    return handleHealthCheck_();
  }
  if (action === 'regen' || action === 'regen_pdf') {
    // SEC-07: Mutating admin actions must never run over HTTP GET (CSRF risk); use the Google Sheets admin menu.
    logWarn_('WebApp.handleRequest', 'Mutating GET admin action refused', { action: action, user: activeEmail_() || 'ANONYMOUS' });
    return adminJson_({ success: false, error: 'This action is no longer available via URL. Use the TA Evaluation System menu in Google Sheets.' });
  }

  if (!token) {
    return renderError_(
      'This link is incomplete. Open the link from your [TA Evaluation] email again, or choose one of your open evaluations below.',
      findOpenRowsForActiveUser_(),
      { errorKind: 'incomplete', pageUrl: pageUrl }
    );
  }
  if (!isTokenShape_(token)) {
    return renderError_(
      'This evaluation link is invalid or outdated. Links rotate automatically between steps — check your inbox for a newer [TA Evaluation] email, or open an active evaluation below.',
      findOpenRowsForActiveUser_(),
      { errorKind: 'invalid_or_rotated', pageUrl: pageUrl }
    );
  }

  // Wave AX Part 2: O(1) single-row lookup via cached row index + TextFinder on Secure_Token only.
  // Only scan the full sheet (readMasterRows_) lazily if token is rotated/missing or an error/completed view needs open rows.
  let cachedMasterRows = null;
  const getMasterRowsLazy = function() {
    if (!cachedMasterRows) cachedMasterRows = readMasterRows_();
    return cachedMasterRows;
  };
  const row = findRowByToken_(token);
  if (!row) {
    const masterRows = getMasterRowsLazy();
    const prior = findRowByPriorToken_(token, masterRows);
    if (prior) {
      const rAcc = checkReceiptAccess_(prior.row, prior.entry.stage);
      if (!rAcc.ok) {
        const kind = !activeEmail_() ? 'not_signed_in' : 'wrong_account';
        return renderError_(rAcc.error, findOpenRowsForActiveUser_(masterRows), {
          errorKind: kind,
          evalId: prior.row.evaluationId,
          expectedRole: rAcc.expectedRole,
          expectedMasked: maskUwEmail_(rAcc.expectedEmail),
          pageUrl: pageUrl
        });
      }
      const subIso = prior.entry.submittedAt || '';
      let subFormatted = '';
      if (subIso) {
        try { subFormatted = Utilities.formatDate(new Date(subIso), Session.getScriptTimeZone(), 'MMMM d, yyyy'); } catch (err) { subFormatted = String(subIso).slice(0, 10); }
      }
      const summary = buildReceiptSummary_(prior.row, prior.entry.stage);
      return renderCompleted_(
        'You submitted Step ' + summary.stageNum + ' (' + summary.stageTitle + ')' + (subFormatted ? (' on ' + subFormatted) : '') + '.',
        prior.row,
        prior.row.status === CONFIG.STATUSES.PDF_GENERATING,
        {
          isReceipt: true,
          receiptStage: prior.entry.stage,
          submittedDate: subFormatted,
          nextHolder: describeNextEvalHolder_(prior.row),
          ownSummary: summary,
          pageUrl: pageUrl,
          masterRows: masterRows
        }
      );
    }
    return renderError_(
      'This evaluation link is outdated or has been replaced by a newer step link. If you already submitted an earlier step, check your inbox for a newer [TA Evaluation] email, or open an active evaluation below.',
      findOpenRowsForActiveUser_(masterRows),
      { errorKind: 'invalid_or_rotated', pageUrl: pageUrl }
    );
  }
  if (row.status === CONFIG.STATUSES.COMPLETED || row.status === CONFIG.STATUSES.PDF_GENERATING) {
    const cAcc = checkCompletedViewAccess_(row);
    if (!cAcc.ok) {
      const kind = !activeEmail_() ? 'not_signed_in' : 'wrong_account';
      // Wave AW Part 2: Omit evalId from unauthorized ErrorView metadata.
      return renderError_(cAcc.error, findOpenRowsForActiveUser_(getMasterRowsLazy()), {
        errorKind: kind,
        evalId: '',
        expectedRole: cAcc.expectedRole,
        expectedMasked: maskUwEmail_(cAcc.expectedEmail),
        pageUrl: pageUrl
      });
    }
    const isGen = row.status === CONFIG.STATUSES.PDF_GENERATING;
    return renderCompleted_(
      isGen
        ? 'This evaluation is signed and locked. The signed PDF is being generated now and will be emailed within 1 to 5 minutes.'
        : 'This evaluation is finalized. The signed PDF copy has been emailed to the instructor, the TA, and the Graduate Program Advisor.',
      row,
      isGen,
      { pageUrl: pageUrl, masterRows: getMasterRowsLazy() }
    );
  }

  // The stage comes from the row's status, not from the link's action parameter.
  // Legacy ESCALATED rows map back to their pending stage so overdue users are never locked out.
  const effectiveStatus = effectiveStatusForAccess_(row);
  const stage = stageActionForStatus_(effectiveStatus);
  if (!stage) {
    return renderError_(
      'This evaluation is not open for input right now. Contact the Graduate Program Coordinator if you believe this is an error.',
      findOpenRowsForActiveUser_(getMasterRowsLazy()),
      { errorKind: 'closed', evalId: '', pageUrl: pageUrl }
    );
  }
  const staffPreviewRequested = String(params.preview || '').trim() === '1' && isTaEvalStaffViewer_();
  const access = staffPreviewRequested
    ? { ok: true, email: activeEmail_(), isStaffPreview: true }
    : checkStageAccess_(row, stage);
  if (!access.ok) {
    const viewerNow = activeEmail_();
    logWarn_('WebApp.handleRequest', 'Access refused', { evaluationId: row.evaluationId, action: stage, user: viewerNow || 'ANONYMOUS' });
    const kind = !viewerNow ? 'not_signed_in' : 'wrong_account';
    const isTaStage = stage === 'ta_respond';
    // Wave AW Part 2: Omit evalId from unauthorized ErrorView, and only show stage/role hints
    // if the caller is the OTHER participant on this evaluation (not an unrelated stranger).
    const isRowParticipant = Boolean(viewerNow && (viewerNow === normEmail_(row.profEmail) || viewerNow === normEmail_(row.taEmail)));
    return renderError_(access.error, findOpenRowsForActiveUser_(getMasterRowsLazy()), {
      errorKind: kind,
      evalId: '',
      expectedRole: isRowParticipant ? (isTaStage ? 'The assigned Teaching Assistant' : 'The course instructor') : '',
      expectedMasked: isRowParticipant ? maskUwEmail_(isTaStage ? row.taEmail : row.profEmail) : '',
      pageUrl: pageUrl
    });
  }

  // Verified UW participant: auto-reopen legacy ESCALATED rows and auto-extend expired tokens (capped; no blocking flush in doGet).
  // In read-only staff preview, never mutate token expiry or row status.
  if (staffPreviewRequested) {
    try { logInfo_('STAFF_PREVIEW_AS', 'TA Evaluation staff read-only preview', { evaluationId: row.evaluationId, stage: stage, viewer: activeEmail_() }); } catch (_) {}
  } else {
    const rec = ensureRowAccessibleForVerifiedUser_(row, effectiveStatus, access.email, { skipFlush: true });
    if (rec && rec.expiredCapped) {
      return renderError_(
        'This evaluation link has expired and reached the automatic renewal limit. Contact the Graduate Program Coordinator for a fresh link.',
        findOpenRowsForActiveUser_(getMasterRowsLazy()),
        { errorKind: 'expired', evalId: '', pageUrl: pageUrl }
      );
    }
  }

  const cfg = C_();
  let dueDateFormatted = '';
  let isPastDue = false;
  try {
    const start = typeof stepStartForRow_ === 'function' ? stepStartForRow_(row) : stepStartFromExpiry_(row.tokenExpiry);
    const due = dueDateForStep_(row.term, stage, start);
    if (due && !isNaN(due.getTime())) {
      dueDateFormatted = Utilities.formatDate(due, Session.getScriptTimeZone(), 'EEEE, MMMM d, yyyy');
      const endOfDue = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 23, 59, 59);
      isPastDue = Date.now() > endOfDue.getTime();
    }
  } catch (err) {
    dueDateFormatted = '';
  }

  const nonce = cfg.SECURITY.CSP_NONCE_ENABLED ? validateCspNonce_() : null;
  const html = HtmlService.createTemplateFromFile('Index');
  html.action = stage;
  html.token = token;
  html.pageUrl = pageUrl;
  html.row = row;
  html.nonce = nonce;
  html.duties = DUTY_LIST_;
  html.privacyUrl = POLICY_LINKS_.privacy;
  html.facultyHubUrl = (typeof POLICY_LINKS_ !== 'undefined' && POLICY_LINKS_.facultyHub) || '';
  html.dueDateFormatted = dueDateFormatted;
  html.isPastDue = isPastDue;
  html.evalMinutes = cfg.EVAL_MINUTES || 10;
  html.signedInEmail = staffPreviewRequested ? (stage === 'ta_respond' ? row.taEmail : row.profEmail) : (access.email || activeEmail_() || '');
  html.isStaffPreview = Boolean(staffPreviewRequested);
  html.previewTargetName = stage === 'ta_respond' ? (row.taName || '') : (row.profName || '');
  html.coordinatorEmail = cfg.ADMIN_EMAIL || 'bmarwick@uw.edu';
  html.completionCcEmail = cfg.COMPLETION_CC_EMAIL || 'agp-advisor@uw.edu';
  // Wave AX Part 1: Embed sanitized stage draft directly in HTML so Index.html needs zero post-load loadDraftData RPC.
  const initialDraft = (stage === 'prof_eval' || stage === 'ta_respond')
    ? pickStageFields_(stage, row.dataPayload)
    : {};
  html.initialDraftJson = safeJsonForHtmlScript_(initialDraft);
  const stageLabels = { prof_eval: 'Instructor Evaluation', ta_respond: 'TA Response', prof_sign: 'Instructor Sign-Off' };
  return html.evaluate()
    .setTitle('TA Evaluation (' + (stageLabels[stage] || stage) + '): ' + row.courseCode + ' · UW Anthropology')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

const MAX_PAYLOAD_CHARS_ = 45000;      // a Sheets cell holds 50,000 characters
const DRAFT_RATE_LIMIT_ = 300;         // draft saves/loads per account per hour

/* Cheap checks that run before anything reads the sheet or takes the lock:
   the link must be a UUID and the caller must be a signed-in UW account under its rate limit.
   Returns { email } or { error }. */
function precheckCaller_(token, bucket, maxPerHour) {
  if (!isTokenShape_(token)) return { error: 'Invalid or expired evaluation link.' };
  const email = activeEmail_();
  if (!email) return { error: 'Sign in with your UW Google account to open this evaluation.' };
  const rate = checkRateLimit_(email, bucket, maxPerHour);
  if (!rate.allowed) return { error: 'Too many attempts. Please wait ' + rate.retryAfter + ' seconds and try again.' };
  return { email: email };
}

function acquireLock_(ms) {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(ms); } catch (e) { return null; }
  return lock;
}

/* Called from the page with google.script.run. Every check runs on the server:
   link shape, signed-in account and rate limit; then token, expiry, stage and identity
   (once without the lock, and again inside it); then the stage's required fields.
   timesheet: the TA's time sheet file, { name, data (base64) }, for the ta_respond stage only. */
function submitForm(token, action, payload, timesheet) {
  const pre = precheckCaller_(token, 'submitForm');
  if (pre.error) return { success: false, error: pre.error };
  // The time sheet is saved before the row is updated. If the update does not happen, it is deleted again.
  let uploadedFileId = '';
  let committed = false;
  try {
    const nextStatus = {
      prof_eval: C_().STATUSES.TA_RESPONSE_PENDING,
      ta_respond: C_().STATUSES.PROF_SIGN_PENDING,
      prof_sign: C_().STATUSES.PDF_GENERATING
    }[action];
    if (!nextStatus || !Object.prototype.hasOwnProperty.call(STAGE_FIELDS_, action)) {
      return { success: false, error: 'Unknown action.' };
    }

    // Identity and stage first, without the lock, so callers who may not act never wait on it.
    const first = loadAuthorizedRow_(token, action);
    if (first.error) return { success: false, error: first.error };

    const fields = pickStageFields_(action, sanitizePayload_(payload || {}));
    const signatureKey = { prof_eval: 'signatureName', ta_respond: 'taSignatureName', prof_sign: 'profSignatureName' }[action];
    if (!fields[signatureKey] || !String(fields[signatureKey]).trim()) {
      return { success: false, error: 'Type your full name and tick the acknowledgment to sign.' };
    }
    const incomplete = validateStageFields_(action, fields);
    if (incomplete) return { success: false, error: incomplete };

    // The TA's time sheet: checked, then saved to Drive before the lock, so a slow upload never holds it.
    // The server records the file; a file ID sent by the page would have been dropped above.
    if (action === 'ta_respond') {
      const checked = checkTimesheetFile_(timesheet);
      if (checked.error) return { success: false, error: checked.error };
      const saved = saveTimesheet_(first.row, checked);
      uploadedFileId = saved.timesheetFileId;
      Object.assign(fields, saved);
    }

    // Lock only the check-and-update of the row, so two submissions cannot both pass the status check.
    const lock = acquireLock_(30000);
    if (!lock) return { success: false, error: 'The system is busy. Please try again in a minute.' };

    let row, email, oldStatus, updatedPayload;
    // SEC-16: Always rotate Secure_Token on every stage transition including prof_sign
    // (the instructor's Stage 3 link still works as an authenticated receipt via _priorTokens).
    const shouldRotateToken = !!C_().SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE;
    try {
      const ctx = loadAuthorizedRow_(token, action);
      if (ctx.error) return { success: false, error: ctx.error };
      row = ctx.row;
      email = ctx.email;
      oldStatus = row.status;

      // The server records who signed and when; client-supplied values are ignored.
      const now = new Date().toISOString();
      if (action === 'prof_eval') { fields.signatureTimestamp = now; fields.signatureEmail = email; }
      if (action === 'ta_respond') { fields.taSignatureTimestamp = now; fields.taSignatureEmail = email; }
      if (action === 'prof_sign') { fields.profSignatureTimestamp = now; fields.profSignatureEmail = email; }

      updatedPayload = mergePayload_(row.dataPayload, fields);
      updatedPayload.stepStartedAt = now;
      updatedPayload.escalatedAt = '';
      updatedPayload.escalatedStage = '';
      updatedPayload._priorTokens = appendPriorToken_(updatedPayload._priorTokens, {
        hash: hashToken_(token),
        stage: action,
        submittedAt: now,
        submittedBy: email
      });
      if (JSON.stringify(updatedPayload).length > MAX_PAYLOAD_CHARS_) {
        return { success: false, error: 'Your text is too long to save. Please shorten your answers and try again.' };
      }
      // A new token is generated on every stage transition (including final sign-off) so no emailed link
      // remains a live token; prior stage links open authenticated receipts via _priorTokens.
      if (shouldRotateToken) {
        evictCachedTokenRow_(token);
        row.secureToken = Utilities.getUuid();
        row.tokenExpiry = computeTokenExpiryIso_(row.term, new Date(now));
      }
      updateRow_(row.rowNum, {
        status: nextStatus,
        dataPayload: updatedPayload,
        lastActionDate: now,
        // Each stage starts with its own reminders, so a slow earlier stage does not escalate the next one.
        reminderCount: 0,
        secureToken: row.secureToken,
        tokenExpiry: row.tokenExpiry
      });
      committed = true;
    } finally {
      lock.releaseLock();
    }

    logEvent_({
      action: getAuditAction_(action),
      evaluationId: row.evaluationId,
      oldStatus: oldStatus,
      newStatus: nextStatus,
      details: { fields: Object.keys(fields), tokenRotated: shouldRotateToken, timesheetFileId: uploadedFileId || undefined },
      actorEmail: email
    });

    const invite = {
      evaluationId: row.evaluationId, token: row.secureToken, courseCode: row.courseCode, term: row.term,
      profName: row.profName, profEmail: row.profEmail, taName: row.taName, taEmail: row.taEmail
    };
    if (action === 'prof_eval') {
      sendTAResponseInvite_(invite);
    } else if (action === 'ta_respond') {
      sendProfSignInvite_(invite);
    } else if (action === 'prof_sign') {
      // The PDF is built and emailed by a trigger, so the instructor does not wait for it.
      schedulePdfRun_();
    }

    // Wave AV Part 4 (item 26): On submit only (never on page load), find remaining open
    // TA evaluations for this signed-in user so instructors with multiple TAs can jump right to the next one.
    let nextOpenLinks = [];
    try {
      if (typeof findOpenRowsForActiveUser_ === 'function') {
        nextOpenLinks = findOpenRowsForActiveUser_().filter(function (item) {
          return item && String(item.evaluationId || '') !== String(row.evaluationId || '');
        });
      }
    } catch (_) {
      nextOpenLinks = [];
    }

    return {
      success: true,
      newStatus: nextStatus,
      nextOpenLinks: nextOpenLinks,
      message: action === 'prof_sign'
        ? 'Your sign-off is saved. The signed PDF will be emailed to you, the TA, and the Graduate Program Coordinator within a few minutes.'
        : 'Submitted successfully.'
    };
  } catch (err) {
    logError_('WebApp.submitForm', err.message, { stack: err.stack, action: String(action).slice(0, 40) });
    return { success: false, error: GENERIC_ERROR_ };
  } finally {
    if (uploadedFileId && !committed) trashTimesheet_(uploadedFileId);
  }
}

/* Draft autosave for Stage 1 (prof_eval) and Stage 2 (ta_respond). Takes the same lock as submitForm
   and re-checks the active stage inside it so a save can never land after (and undo) a submission. */
function detectDraftStage_(token) {
  const row = findRowByToken_(token);
  if (!row) return null;
  const st = stageActionForStatus_(effectiveStatusForAccess_(row));
  return (st === 'prof_eval' || st === 'ta_respond') ? st : null;
}

function saveDraftData(token, payload) {
  const pre = precheckCaller_(token, 'draft', DRAFT_RATE_LIMIT_);
  if (pre.error) return { success: false, error: pre.error };
  try {
    // Wave AX Part 1: Single pre-lock lookup derives stage and verifies access in one sheet read.
    const first = loadAuthorizedRow_(token, ['prof_eval', 'ta_respond']);
    if (first.error) return { success: false, error: first.error };
    const stage = first.stage;
    const fields = pickStageFields_(stage, sanitizePayload_(payload || {}));
    const lock = acquireLock_(10000);
    if (!lock) return { success: false, error: 'busy' };
    try {
      const ctx = loadAuthorizedRow_(token, stage);
      if (ctx.error) return { success: false, error: ctx.error };
      const merged = mergePayload_(ctx.row.dataPayload, fields);
      const savedIso = new Date().toISOString();
      merged.draftSavedAt = savedIso;
      if (JSON.stringify(merged).length > MAX_PAYLOAD_CHARS_) return { success: false, error: 'too long' };
      /* Do NOT overwrite Last_Action_Date on draft saves so reminder/escalation cadence stays accurate;
         write Last_Draft_Date separately when that column is present. */
      updateRow_(ctx.row.rowNum, { dataPayload: merged, lastDraftDate: savedIso });
    } finally {
      lock.releaseLock();
    }
    return { success: true, message: 'Draft saved', savedAt: new Date().toISOString() };
  } catch (err) {
    logError_('WebApp.saveDraftData', err.message, { stack: err.stack });
    return { success: false, error: GENERIC_ERROR_ };
  }
}

function loadDraftData(token) {
  const pre = precheckCaller_(token, 'draft', DRAFT_RATE_LIMIT_);
  if (pre.error) return { success: false, payload: {} };
  try {
    const ctx = loadAuthorizedRow_(token, ['prof_eval', 'ta_respond']);
    if (ctx.error) return { success: false, payload: {} };
    return { success: true, payload: pickStageFields_(ctx.stage, ctx.row.dataPayload) };
  } catch (err) {
    logError_('WebApp.loadDraftData', err.message, { stack: err.stack });
    return { success: false, payload: {} };
  }
}

/* The master sheet's rows and column map, read once. */
function readMasterRows_() {
  const data = getMasterSheet_().getDataRange().getValues();
  const col = {};
  (data[0] || []).forEach(function(h, i) { col[h] = i; });
  MASTER_COLS_ = col;
  return { data: data, col: col };
}

const TOKEN_ROW_CACHE_PREFIX_ = 'tok_';
const TOKEN_ROW_CACHE_TTL_SEC_ = 21600; // 6 hours

function tokenRowCacheSafe_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      return CacheService.getScriptCache();
    }
  } catch (_) {}
  return null;
}

function getCachedTokenRow_(token) {
  const cache = tokenRowCacheSafe_();
  if (!cache || !token) return null;
  try {
    const raw = cache.get(TOKEN_ROW_CACHE_PREFIX_ + token);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.rowNum === 'number' && parsed.rowNum >= 2 && parsed.col && parsed.col.Secure_Token !== undefined) {
      return parsed;
    }
  } catch (_) {}
  return null;
}

function putCachedTokenRow_(token, rowNum, col) {
  const cache = tokenRowCacheSafe_();
  if (!cache || !token || !rowNum || rowNum < 2 || !col || col.Secure_Token === undefined) return;
  try {
    cache.put(TOKEN_ROW_CACHE_PREFIX_ + token, JSON.stringify({ rowNum: rowNum, col: col }), TOKEN_ROW_CACHE_TTL_SEC_);
  } catch (_) {}
}

function evictCachedTokenRow_(token) {
  const cache = tokenRowCacheSafe_();
  if (!cache || !token) return;
  try {
    if (typeof cache.remove === 'function') cache.remove(TOKEN_ROW_CACHE_PREFIX_ + token);
    else if (typeof cache.put === 'function') cache.put(TOKEN_ROW_CACHE_PREFIX_ + token, '', 1);
  } catch (_) {}
}

function rowObjectFromValues_(row, col, rowNum) {
  return {
    rowNum: rowNum,
    evaluationId: row[col.Evaluation_ID],
    courseCode: row[col.Course_Code],
    term: row[col.Term],
    profName: row[col.Prof_Name],
    profEmail: row[col.Prof_Email],
    taName: row[col.TA_Name],
    taEmail: row[col.TA_Email],
    status: row[col.Status],
    createdDate: row[col.Created_Date],
    completedDate: row[col.Completed_Date],
    lastActionDate: row[col.Last_Action_Date],
    reminderCount: row[col.Reminder_Count],
    secureToken: row[col.Secure_Token],
    tokenExpiry: row[col.Token_Expiry],
    dataPayload: parsePayload_(row[col.Data_Payload]),
    finalPdfLink: row[col.Final_PDF_Link],
    finalPdfFileId: row[col.Final_PDF_File_ID],
    payloadVersion: row[col.Payload_Version]
  };
}

function rowObject_(data, col, r) {
  return rowObjectFromValues_(data[r], col, r + 1);
}

/* Wave AX Part 2: O(1) token lookup via ScriptCache row index + single-row read,
   falling back to TextFinder on ONLY the Secure_Token column (skipping 45 KB Data_Payload blobs),
   with safe full-scan fallback when masterRows is supplied or createTextFinder is unavailable. */
function findRowByToken_(token, masterRows) {
  // Only a full UUID can match, so a blank or cleared token matches nothing.
  if (!isTokenShape_(token)) return null;
  if (masterRows) {
    for (let r = 1; r < masterRows.data.length; r++) {
      if (masterRows.data[r][masterRows.col.Secure_Token] === token) return rowObject_(masterRows.data, masterRows.col, r);
    }
    return null;
  }

  const sheet = getMasterSheet_();
  const lastRow = typeof sheet.getLastRow === 'function' ? sheet.getLastRow() : 0;
  const lastCol = typeof sheet.getLastColumn === 'function' ? sheet.getLastColumn() : 0;

  // 1. O(1) Cache HIT: verify single row in place.
  const cached = getCachedTokenRow_(token);
  if (cached && lastRow >= cached.rowNum && lastCol >= 1 && typeof sheet.getRange === 'function') {
    try {
      const col = cached.col;
      const width = Math.max(lastCol, Object.keys(col).length);
      const vals = sheet.getRange(cached.rowNum, 1, 1, Math.min(width, lastCol)).getValues()[0];
      if (vals && vals[col.Secure_Token] === token) {
        MASTER_COLS_ = col;
        return rowObjectFromValues_(vals, col, cached.rowNum);
      }
      // Sheet was sorted or token rotated — evict stale pointer and fall through.
      evictCachedTokenRow_(token);
    } catch (_) {
      evictCachedTokenRow_(token);
    }
  }

  // 2. Cache MISS: search ONLY the Secure_Token column via createTextFinder (never reads Data_Payload blobs).
  if (lastRow >= 2 && lastCol >= 1 && typeof sheet.getRange === 'function') {
    try {
      const col = masterColumns_();
      if (col && col.Secure_Token !== undefined) {
        const tokenColRange = sheet.getRange(2, col.Secure_Token + 1, lastRow - 1, 1);
        if (tokenColRange && typeof tokenColRange.createTextFinder === 'function') {
          const matchCell = tokenColRange.createTextFinder(token).matchEntireCell(true).matchCase(true).findNext();
          if (!matchCell) return null;
          const foundRow = matchCell.getRow();
          const vals = sheet.getRange(foundRow, 1, 1, lastCol).getValues()[0];
          if (vals && vals[col.Secure_Token] === token) {
            putCachedTokenRow_(token, foundRow, col);
            return rowObjectFromValues_(vals, col, foundRow);
          }
          return null;
        }
      }
    } catch (_) {
      // Fall through to full scan below on unexpected error
    }
  }

  // 3. Fallback full scan (for unit-test mocks without createTextFinder).
  const m = readMasterRows_();
  for (let r = 1; r < m.data.length; r++) {
    if (m.data[r][m.col.Secure_Token] === token) {
      putCachedTokenRow_(token, r + 1, m.col);
      return rowObject_(m.data, m.col, r);
    }
  }
  return null;
}

/* The current row for an Evaluation ID (its row number can change if the sheet is sorted). */
function findRowByEvaluationId_(evaluationId) {
  if (!evaluationId) return null;
  const m = readMasterRows_();
  for (let r = 1; r < m.data.length; r++) {
    if (m.data[r][m.col.Evaluation_ID] === evaluationId) return rowObject_(m.data, m.col, r);
  }
  return null;
}

function parsePayload_(str) {
  try {
    return str ? JSON.parse(str) : {};
  } catch (e) {
    return {};
  }
}

function mergePayload_(existing, incoming) {
  const merged = { ...existing };
  Object.keys(incoming).forEach(key => {
    if (typeof incoming[key] === 'object' && incoming[key] !== null && !Array.isArray(incoming[key])) {
      merged[key] = { ...(merged[key] || {}), ...incoming[key] };
    } else {
      merged[key] = incoming[key];
    }
  });
  return merged;
}

const UPDATE_HEADERS_ = {
  status: 'Status',
  dataPayload: 'Data_Payload',
  lastActionDate: 'Last_Action_Date',
  lastDraftDate: 'Last_Draft_Date',
  completedDate: 'Completed_Date',
  finalPdfLink: 'Final_PDF_Link',
  finalPdfFileId: 'Final_PDF_File_ID',
  secureToken: 'Secure_Token',
  tokenExpiry: 'Token_Expiry',
  reminderCount: 'Reminder_Count',
  evaluationId: 'Evaluation_ID',
  courseCode: 'Course_Code',
  term: 'Term',
  profName: 'Prof_Name',
  profEmail: 'Prof_Email',
  taName: 'TA_Name',
  taEmail: 'TA_Email',
  payloadVersion: 'Payload_Version'
};

/* Wave AW Part 3 (SEC-18): Neutralize spreadsheet formula injection on raw cell writes. */
function sanitizeSheetCell_(v) {
  if (typeof v !== 'string') return v;
  if (/^[\s\t\r]*[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function sanitizeSheetRow_(row) {
  return Array.isArray(row) ? row.map(sanitizeSheetCell_) : row;
}

/* Writes the given fields of one row. Only those cells are written (adjacent ones together),
   and nothing is read first, so an update can never write back a value it read earlier. */
function updateRow_(rowNum, updates, opts) {
  const sheet = getMasterSheet_();
  const col = masterColumns_();
  const cells = [];
  Object.keys(updates).forEach(function(key) {
    const header = UPDATE_HEADERS_[key] || key;
    if (col[header] === undefined) return;
    const v = updates[key];
    const raw = (typeof v === 'object' && v !== null) ? JSON.stringify(v) : v;
    cells.push([col[header], sanitizeSheetCell_(raw)]);
  });
  if (!cells.length) return;
  cells.sort(function(a, b) { return a[0] - b[0]; });
  let start = 0;
  for (let i = 1; i <= cells.length; i++) {
    if (i === cells.length || cells[i][0] !== cells[i - 1][0] + 1) {
      const run = cells.slice(start, i);
      sheet.getRange(rowNum, run[0][0] + 1, 1, run.length).setValues([run.map(function(c) { return c[1]; })]);
      start = i;
    }
  }
  if (updates && updates.secureToken && isTokenShape_(updates.secureToken)) {
    putCachedTokenRow_(updates.secureToken, rowNum, col);
  }
  if (!opts || opts.flush !== false) SpreadsheetApp.flush();
}

function normEmail_(x) {
  return String(x || '').trim().toLowerCase();
}

function isAdminUser_() {
  const user = activeEmail_();
  return !!user && user === normEmail_(C_().ADMIN_EMAIL);
}

function getAuditAction_(action) {
  const map = {
    'prof_eval': CONFIG.ACTIONS.PROF_EVAL_SUBMIT,
    'ta_respond': CONFIG.ACTIONS.TA_RESPONSE_SUBMIT,
    'prof_sign': CONFIG.ACTIONS.PROF_SIGN_SUBMIT
  };
  return map[action] || action.toUpperCase();
}

function jsonResponse_(obj, statusCode = 200) {
  const output = ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  // Note: Apps Script ContentService doesn't support setting HTTP status codes directly
  // Status codes are handled by the platform; we include status in the response body
  return output;
}

/* Finds open evaluations waiting on the currently signed-in UW user so stale/rotated links
   can self-recover without exposing any other participant's rows or tokens. */
function findOpenRowsForActiveUser_(masterRows) {
  const email = activeEmail_();
  if (!email) return [];
  try {
    const m = masterRows || readMasterRows_();
    const out = [];
    const stageLabels = {
      prof_eval: 'Step 1: Instructor Evaluation',
      ta_respond: 'Step 2: TA Response',
      prof_sign: 'Step 3: Instructor Sign-Off'
    };
    const appUrl = C_().APP_URL;
    const col = m.col;
    for (let r = 1; r < m.data.length; r++) {
      const raw = m.data[r];
      const evalId = raw[col.Evaluation_ID];
      const secureToken = raw[col.Secure_Token];
      const status = raw[col.Status];
      if (!evalId || !isTokenShape_(secureToken)) continue;
      if (!status || status === CONFIG.STATUSES.COMPLETED || status === CONFIG.STATUSES.PDF_GENERATING || status === CONFIG.STATUSES.NOT_STARTED) continue;
      const profEmail = raw[col.Prof_Email];
      const taEmail = raw[col.TA_Email];
      if (normEmail_(profEmail) !== email && normEmail_(taEmail) !== email) continue;
      if (addressProblem_(profEmail, taEmail)) continue;
      // Only parse Data_Payload if row is legacy ESCALATED (normal pending stages need zero JSON.parse).
      let stage = stageActionForStatus_(status);
      if (!stage && status === CONFIG.STATUSES.ESCALATED) {
        const rowObj = rowObject_(m.data, col, r);
        stage = stageActionForStatus_(effectiveStatusForAccess_(rowObj));
      }
      if (!stage) continue;
      const expected = normEmail_(stage === 'ta_respond' ? taEmail : profEmail);
      if (!expected || expected !== email) continue;
      out.push({
        evaluationId: evalId,
        courseCode: raw[col.Course_Code],
        term: raw[col.Term],
        taName: raw[col.TA_Name],
        stageLabel: stageLabels[stage] || stage,
        url: appUrl + '?action=' + stage + '&token=' + secureToken
      });
    }
    return out;
  } catch (err) {
    return [];
  }
}

function renderError_(message, openLinks, meta) {
  const cfg = C_();
  const m = meta || {};
  const html = HtmlService.createTemplateFromFile('ErrorView');
  html.message = message;
  html.openLinks = Array.isArray(openLinks) ? openLinks : [];
  html.errorKind = m.errorKind || 'general';
  html.evalId = m.evalId || '';
  html.expectedRole = m.expectedRole || '';
  html.expectedMasked = m.expectedMasked || '';
  html.pageUrl = m.pageUrl || cfg.APP_URL || '';
  html.signedInEmail = activeEmail_() || '';
  html.coordinatorEmail = cfg.ADMIN_EMAIL || 'bmarwick@uw.edu';
  html.officeEmail = cfg.COMPLETION_CC_EMAIL || 'agp-advisor@uw.edu';
  html.privacyUrl = POLICY_LINKS_.privacy;
  return html.evaluate().setTitle('Unable to Access TA Evaluation · UW Anthropology').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function renderCompleted_(message, row, isGenerating, meta) {
  const cfg = C_();
  const m = meta || {};
  let openLinks = Array.isArray(m.openLinks) ? m.openLinks : null;
  if (openLinks === null) {
    try {
      const curId = row && row.evaluationId ? String(row.evaluationId) : '';
      openLinks = typeof findOpenRowsForActiveUser_ === 'function'
        ? findOpenRowsForActiveUser_(m.masterRows).filter(function (item) {
            return item && (!curId || String(item.evaluationId || '') !== curId);
          })
        : [];
    } catch (_) {
      openLinks = [];
    }
  }
  const html = HtmlService.createTemplateFromFile('CompletedView');
  html.message = message;
  html.row = row || null;
  html.isGenerating = !!isGenerating;
  html.isReceipt = !!m.isReceipt;
  html.receiptStage = m.receiptStage || '';
  html.submittedDate = m.submittedDate || '';
  html.nextHolder = m.nextHolder || '';
  html.ownSummary = m.ownSummary || null;
  html.openLinks = openLinks;
  html.pageUrl = m.pageUrl || cfg.APP_URL || '';
  html.signedInEmail = activeEmail_() || '';
  html.coordinatorEmail = cfg.ADMIN_EMAIL || 'bmarwick@uw.edu';
  html.completionCcEmail = cfg.COMPLETION_CC_EMAIL || 'agp-advisor@uw.edu';
  html.privacyUrl = POLICY_LINKS_.privacy;
  const ttl = m.isReceipt
    ? 'TA Evaluation Submitted Receipt · UW Anthropology'
    : (isGenerating ? 'TA Evaluation Signed (Building PDF) · UW Anthropology' : 'TA Evaluation Complete · UW Anthropology');
  return html.evaluate().setTitle(ttl).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function handleHealthCheck_() {
  const start = Date.now();
  const sheet = getMasterSheet_();
  const data = sheet.getDataRange().getValues();
  const totalEvals = data.length > 1 ? data.length - 1 : 0;

  const statusCounts = {};
  const headers = data[0] || [];
  const col = {};
  headers.forEach((h, i) => { col[h] = i; });

  if (col.Status !== undefined) {
    for (let r = 1; r < data.length; r++) {
      const status = data[r][col.Status];
      statusCounts[status] = (statusCounts[status] || 0) + 1;
    }
  }

  const dlqStats = getDeadLetterStats_();
  const triggerStatus = getTriggerStatus_();
  const quotaStatus = getQuotaStatus_();

  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: C_().PAYLOAD_VERSION,
    uptimeMs: Date.now() - start,
    evaluations: {
      total: totalEvals,
      byStatus: statusCounts
    },
    deadLetterQueue: dlqStats,
    triggers: triggerStatus,
    quota: quotaStatus,
    checks: {
      masterSheet: !!sheet,
      auditLogSheet: !!getAuditLogSheet_(),
      logsSheet: !!getLogsSheet_(),
      deadLetterSheet: !!getDeadLetterSheet_(),
      settingsSheet: !!getSpreadsheet_().getSheetByName(CONFIG.SETTINGS_SHEET_NAME),
      templateDoc: checkTemplateDoc_(),
      archiveFolder: checkArchiveFolder_()
    }
  };

  const unhealthyChecks = Object.entries(health.checks).filter(([k, v]) => !v).map(([k]) => k);
  if (unhealthyChecks.length > 0) {
    health.status = 'degraded';
    health.degradedChecks = unhealthyChecks;
  }

  if (dlqStats.pending > 50) {
    health.status = 'degraded';
    health.warnings = health.warnings || [];
    health.warnings.push('Dead letter queue backlog: ' + dlqStats.pending + ' items');
  }

  if (quotaStatus.maxUsagePct > C_().ALERT_THRESHOLDS.QUOTA_USAGE_PCT) {
    health.status = 'degraded';
    health.warnings = health.warnings || [];
    health.warnings.push('Quota usage high: ' + quotaStatus.maxUsagePct + '%');
  }

  return ContentService.createTextOutput(JSON.stringify(health, null, 2))
    .setMimeType(ContentService.MimeType.JSON);
}

function getTriggerStatus_() {
  const triggers = ScriptApp.getProjectTriggers();
  const expected = ['checkRemindersAndEscalations', 'processDeadLetterQueue'];
  const found = triggers.map(t => t.getHandlerFunction());
  const missing = expected.filter(f => !found.includes(f));
  return {
    total: triggers.length,
    expected,
    missing,
    healthy: missing.length === 0
  };
}

function getQuotaStatus_() {
  const emailLimit = 1500;
  const quota = {
    email: { used: 0, limit: emailLimit, remaining: 0, usagePct: 0 },
    urlFetch: { available: false, usagePct: 0, note: 'Not exposed by Apps Script' },
    properties: { available: false, usagePct: 0, note: 'Not exposed by Apps Script' }
  };
  try {
    const emailRemaining = MailApp.getRemainingDailyQuota();
    const used = Math.max(0, emailLimit - emailRemaining);
    const usagePct = Math.min(100, Math.round((used / emailLimit) * 100));
    quota.email = {
      used: used,
      limit: emailLimit,
      remaining: emailRemaining,
      usagePct: usagePct,
      note: 'Daily email sending limit (Google Workspace: 1500/day)'
    };
  } catch (e) {
    quota.email.error = e.message;
  }
  quota.maxUsagePct = quota.email.usagePct || 0;
  return quota;
}

function checkTemplateDoc_() {
  try {
    if (!C_().TEMPLATE_DOC_ID || C_().TEMPLATE_DOC_ID.includes('YOUR_')) return false;
    DriveApp.getFileById(C_().TEMPLATE_DOC_ID);
    return true;
  } catch (e) {
    return false;
  }
}

function checkArchiveFolder_() {
  try {
    if (!C_().ARCHIVE_FOLDER_ID || C_().ARCHIVE_FOLDER_ID.includes('YOUR_')) return false;
    DriveApp.getFolderById(C_().ARCHIVE_FOLDER_ID);
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Wave BA: Subtle Privacy Policy + frictionless "Report an issue" footer & modal for TA Evaluation.
 */
function renderTaEvalFooter_(pageName, refLabel) {
  const cfg = C_();
  const esc = function (v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  const privacyUrl = String((typeof POLICY_LINKS_ !== 'undefined' && POLICY_LINKS_.privacy) ||
    'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/ta-evaluation-workflow/README.md#privacy-policy').trim();
  const gpcEmail = String(cfg.ADMIN_EMAIL || 'bmarwick@uw.edu').trim();
  const gpcName = String(cfg.GPC_NAME || 'the Graduate Program Coordinator').trim();
  const safePage = String(pageName || 'TA Evaluation').trim();
  const cfgJson = JSON.stringify({
    appName: 'TA Evaluation',
    pageName: safePage,
    gpcEmail: gpcEmail,
    gpcName: gpcName
  }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const chips = [
    "Button didn't work",
    "Page didn't load",
    'Info looks wrong',
    'Confusing wording',
    'Something else'
  ];
  const chipsHtml = chips.map(function (c, i) {
    return '<button type="button" class="uw-issue-chip' + (i === 0 ? ' is-picked' : '') + '" data-uw-issue-cat="' + esc(c) + '">' + esc(c) + '</button>';
  }).join('');
  const refHtml = refLabel ? ('<span>Ref: ' + esc(refLabel) + '</span><span class="uw-ftr-dot" aria-hidden="true">&middot;</span>') : '';
  return '<style id="uwSiteFooterStyle">' +
    '.uw-site-footer{margin:28px auto 16px;padding:12px 18px 8px;border-top:1px solid #E5E7EB;text-align:center;font:12px/1.55 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#5F6368;display:flex;align-items:center;justify-content:center;gap:6px 10px;flex-wrap:wrap}' +
    '.uw-site-footer a,.uw-issue-link{color:#4B2E83;text-decoration:underline;background:none;border:none;padding:0;margin:0;font:inherit;font-weight:600;cursor:pointer}' +
    '.uw-site-footer .uw-ftr-dot{color:#B7A57A}' +
    '.uw-issue-backdrop{position:fixed;inset:0;background:rgba(31,41,51,.52);z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}' +
    '.uw-issue-backdrop[hidden]{display:none !important}' +
    '.uw-issue-dialog{background:#fff;border:1px solid #D9D4E3;border-top:4px solid #4B2E83;border-radius:8px;max-width:480px;width:100%;padding:20px 22px;box-shadow:0 14px 36px rgba(31,41,51,.22);color:#1F2933;text-align:left}' +
    '.uw-issue-dialog h3{margin:0 0 6px;font-size:16.5px;color:#331F5C}' +
    '.uw-issue-dialog .uw-issue-sub{margin:0 0 12px;font-size:13px;color:#5F6368;line-height:1.45}' +
    '.uw-issue-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}' +
    '.uw-issue-chip{padding:5px 10px;border-radius:4px;border:1px solid #D9D4E3;background:#F8F8FA;color:#1F2933;font:12.5px/1.3 inherit;font-weight:600;cursor:pointer;margin:0}' +
    '.uw-issue-chip.is-picked{background:#4B2E83;border-color:#4B2E83;color:#fff}' +
    '.uw-issue-dialog label{display:block;font-size:12.5px;font-weight:600;color:#1F2933;margin:0 0 5px}' +
    '.uw-issue-dialog textarea{width:100%;box-sizing:border-box;min-height:84px;padding:8px 10px;border:1px solid #CBD5E1;border-radius:4px;font:13.5px/1.45 inherit;color:#1F2933;resize:vertical}' +
    '.uw-issue-privacy{margin:8px 0 14px;font-size:11.5px;color:#5F6368;background:#F8F8FA;border:1px solid #E5E7EB;border-radius:4px;padding:7px 9px;line-height:1.4}' +
    '.uw-issue-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}' +
    '.uw-issue-btn{padding:7px 14px;border-radius:4px;font:13px/1.2 inherit;font-weight:600;cursor:pointer;border:1px solid #CBD5E1;background:#fff;color:#1F2933;text-decoration:none;display:inline-flex;align-items:center}' +
    '.uw-issue-btn.primary{background:#4B2E83;border-color:#4B2E83;color:#fff}' +
    '.uw-issue-status{margin-top:10px;font-size:13px;line-height:1.45;padding:9px 11px;border-radius:4px;display:none}' +
    '.uw-issue-status.ok{display:block;background:#EDF6F0;border:1px solid #C2DFCE;color:#1B5E38}' +
    '.uw-issue-status.bad{display:block;background:#FFF8EB;border:1px solid #E6D3A3;color:#7C5200}' +
    '@media print{.uw-site-footer,.uw-issue-backdrop{display:none !important}}' +
  '</style>' +
  '<footer class="uw-site-footer" id="uwSiteFooter" role="contentinfo">' +
    '<span>Private to UW Google Workspace &middot; No AI used</span>' +
    '<span class="uw-ftr-dot" aria-hidden="true">&middot;</span>' +
    refHtml +
    '<a href="' + esc(privacyUrl) + '" target="_blank" rel="noopener noreferrer">Privacy Policy</a>' +
    '<span class="uw-ftr-dot" aria-hidden="true">&middot;</span>' +
    '<button type="button" class="uw-issue-link" id="uwOpenIssueBtn">Something not working? Report an issue</button>' +
  '</footer>' +
  '<div id="uwIssueBackdrop" class="uw-issue-backdrop" role="dialog" aria-modal="true" aria-labelledby="uwIssueTitle" hidden>' +
    '<div class="uw-issue-dialog">' +
      '<h3 id="uwIssueTitle">Report a problem</h3>' +
      '<p class="uw-issue-sub">Tell ' + esc(gpcName) + ' what went wrong. Your current page will stay open and nothing you typed will be lost.</p>' +
      '<div class="uw-issue-chips" id="uwIssueChips" role="group" aria-label="Type of problem">' + chipsHtml + '</div>' +
      '<label for="uwIssueNote">What happened? <span style="font-weight:400;color:#5F6368">(optional)</span></label>' +
      '<textarea id="uwIssueNote" maxlength="1500" placeholder="Tell us briefly what you clicked or what looked wrong..."></textarea>' +
      '<div class="uw-issue-privacy">Sends a short note to the Graduate Program Coordinator (' + esc(gpcEmail) + ') with the page name and time. Please do not paste evaluation text, confidential notes, or other students\' names.</div>' +
      '<div class="uw-issue-actions">' +
        '<button type="button" class="uw-issue-btn" id="uwIssueCancelBtn">Cancel</button>' +
        '<button type="button" class="uw-issue-btn primary" id="uwIssueSendBtn">Send report</button>' +
      '</div>' +
      '<div id="uwIssueStatus" class="uw-issue-status" role="status" aria-live="polite"></div>' +
    '</div>' +
  '</div>' +
  '<script id="uwSiteFooterScript">(function(){' +
    'var CFG=' + cfgJson + ';' +
    'var lastErr="";' +
    'function scrubErr(s){return String(s||"").replace(/([?&](?:token|email)=)[^&#\\s]+/gi,"$1[redacted]").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/g,"[email]").slice(0,280);}' +
    'window.addEventListener("error",function(ev){try{var m=(ev&&ev.message)||"";var ln=(ev&&ev.lineno)?(" (line "+ev.lineno+")"):"";if(m)lastErr=scrubErr(m+ln);}catch(e){}});' +
    'window.addEventListener("unhandledrejection",function(ev){try{var r=ev&&ev.reason;var m=(r&&r.message)?r.message:String(r||"");if(m)lastErr=scrubErr("Promise: "+m);}catch(e){}});' +
    'var picked="Button didn\'t work";var prevFocus=null;' +
    'function getEl(id){return document.getElementById(id);}' +
    'function selectCat(cat){picked=String(cat||"Something else");var w=getEl("uwIssueChips");if(!w)return;Array.prototype.forEach.call(w.querySelectorAll(".uw-issue-chip"),function(b){b.classList.toggle("is-picked",b.getAttribute("data-uw-issue-cat")===picked);});}' +
    'function buildMailto(cat,note){var subj="[Issue Report — "+CFG.appName+"] "+cat;var body="Page: "+(CFG.pageName||document.title||"TA Evaluation")+"\\nCategory: "+cat+"\\n\\nWhat happened:\\n"+(note||"(no note added)")+(lastErr?("\\n\\nLast browser error: "+lastErr):"");return "mailto:"+encodeURIComponent(CFG.gpcEmail||"bmarwick@uw.edu")+"?subject="+encodeURIComponent(subj)+"&body="+encodeURIComponent(body);}' +
    'function openModal(opts){var bd=getEl("uwIssueBackdrop");if(!bd)return;prevFocus=document.activeElement;var st=getEl("uwIssueStatus");if(st){st.className="uw-issue-status";st.textContent="";}var sb=getEl("uwIssueSendBtn");if(sb){sb.disabled=false;sb.textContent="Send report";}if(opts&&opts.category)selectCat(opts.category);bd.hidden=false;var noteEl=getEl("uwIssueNote");if(noteEl)try{noteEl.focus();}catch(e){}}' +
    'function closeModal(){var bd=getEl("uwIssueBackdrop");if(!bd||bd.hidden)return;bd.hidden=true;if(prevFocus&&typeof prevFocus.focus==="function"){try{prevFocus.focus();}catch(e){}}}' +
    'window.uwOpenIssueReport=openModal;' +
    'function sendReport(){var sb=getEl("uwIssueSendBtn");var st=getEl("uwIssueStatus");var ta=getEl("uwIssueNote");var note=ta?String(ta.value||"").trim():"";var payload={appName:CFG.appName,pageName:CFG.pageName||document.title||"TA Evaluation",category:picked,message:note,lastClientError:lastErr,userAgent:String(navigator.userAgent||"").slice(0,160)};if(sb){sb.disabled=true;sb.textContent="Sending...";}if(st){st.className="uw-issue-status";st.textContent="";}function showFallback(errMsg){if(sb){sb.disabled=false;sb.textContent="Send report";}if(st){st.className="uw-issue-status bad";st.innerHTML="";var p=document.createElement("span");p.textContent=(errMsg?errMsg+" ":"Could not send right now. ")+"You can email "+CFG.gpcName+" directly instead: ";var a=document.createElement("a");a.href=buildMailto(picked,note);a.textContent="Open email draft";a.style.cssText="color:#4B2E83;font-weight:700;text-decoration:underline";st.appendChild(p);st.appendChild(a);}}if(typeof google==="undefined"||!google.script||!google.script.run){showFallback("Not connected to the server.");return;}try{google.script.run.withSuccessHandler(function(res){if(res&&res.ok){if(ta)ta.value="";if(sb){sb.disabled=false;sb.textContent="Send another";}if(st){st.className="uw-issue-status ok";st.textContent="Thank you — your note was sent to "+(res.sentTo||CFG.gpcName)+". You can close this box and keep working.";}}else{showFallback((res&&res.error)||"");}}).withFailureHandler(function(err){showFallback((err&&err.message)||"");}).submitIssueReport(payload);}catch(e){showFallback((e&&e.message)||"");}}' +
    'document.addEventListener("click",function(ev){var t=ev.target;if(!t)return;if(t.id==="uwOpenIssueBtn"||(t.closest&&t.closest("#uwOpenIssueBtn"))){ev.preventDefault();openModal();return;}if(t.id==="uwIssueCancelBtn"||t.id==="uwIssueBackdrop"){closeModal();return;}if(t.id==="uwIssueSendBtn"){sendReport();return;}var chip=t.closest?t.closest(".uw-issue-chip"):null;if(chip&&chip.getAttribute("data-uw-issue-cat")){selectCat(chip.getAttribute("data-uw-issue-cat"));}});' +
    'document.addEventListener("keydown",function(ev){if(ev.key==="Escape"){var bd=getEl("uwIssueBackdrop");if(bd&&!bd.hidden){ev.preventDefault();closeModal();}}});' +
  '})();</script>';
}

/**
 * Wave BA: Frictionless error/issue reporting endpoint for TA Evaluation.
 * Logs a sanitized ISSUE_REPORT entry to Logs and emails ADMIN_EMAIL (GPC) with Reply-To = reporter.
 */
function submitIssueReport(payload) {
  const reporter = typeof activeEmail_ === 'function' ? String(activeEmail_() || '').trim().toLowerCase() : '';
  if (!reporter || !/@uw\.edu$/i.test(reporter)) {
    return { ok: false, error: 'Please sign in with your @uw.edu account to report an issue.' };
  }

  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cache = CacheService.getScriptCache();
      const rk = 'UW_TE_ISSUE_RL_' + reporter.replace(/[^a-z0-9]/g, '_');
      const cur = Number(cache.get(rk) || 0);
      if (cur >= 5) {
        return { ok: false, error: 'You have sent several reports recently. Please wait a little while or email the Graduate Program Coordinator directly.' };
      }
      cache.put(rk, String(cur + 1), 3600);
    }
  } catch (_) {}

  const p = (payload && typeof payload === 'object') ? payload : {};
  const scrub = function (s, maxLen) {
    return String(s == null ? '' : s)
      .replace(/([?&](?:token|email)=)[^&#\s]+/gi, '$1[redacted]')
      .replace(/[\r\n]+/g, '\n')
      .trim()
      .slice(0, maxLen || 300);
  };
  const esc = function (v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  const category = scrub(p.category || 'Something else', 80) || 'Something else';
  const message = scrub(p.message || '', 1500);
  const pageName = scrub(p.pageName || 'TA Evaluation', 120);
  const lastErr = scrub(p.lastClientError || '', 280).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');
  const ua = scrub(p.userAgent || '', 160);

  const cfg = C_();
  const adminEmail = String(cfg.ADMIN_EMAIL || 'bmarwick@uw.edu').trim();
  const gpcName = String(cfg.GPC_NAME || 'the Graduate Program Coordinator').trim();
  const whenStr = (typeof Utilities !== 'undefined' && Utilities.formatDate)
    ? Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd h:mm a z')
    : new Date().toISOString();

  try {
    if (typeof logWarn_ === 'function') {
      logWarn_('WebApp.submitIssueReport', category + ' on ' + pageName, {
        reporter: reporter, message: message.slice(0, 300), lastClientError: lastErr
      });
    }
  } catch (_) {}

  const subject = '[Issue Report — TA Evaluation] ' + category + ' (' + pageName + ')';
  const plainBody = [
    'Issue report from the UW Anthropology TA Evaluation app:',
    '',
    'Reported by: ' + reporter,
    'Page: ' + pageName,
    'Category: ' + category,
    'Time: ' + whenStr,
    '',
    'What happened:',
    message || '(No additional note entered.)',
    lastErr ? ('\nLast browser error: ' + lastErr) : '',
    ua ? ('\nBrowser: ' + ua) : ''
  ].filter(function (x) { return x !== ''; }).join('\n');

  const htmlBody = '<div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;color:#1F2933;line-height:1.5;border-top:3px solid #8A5A00;padding-top:12px">' +
    '<p style="margin:0 0 10px"><strong>Issue report from UW Anthropology TA Evaluation</strong></p>' +
    '<table style="border-collapse:collapse;font-size:13.5px;margin-bottom:12px">' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Reported by</strong></td><td>' + esc(reporter) + '</td></tr>' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Page</strong></td><td>' + esc(pageName) + '</td></tr>' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Category</strong></td><td>' + esc(category) + '</td></tr>' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Time</strong></td><td>' + esc(whenStr) + '</td></tr>' +
    '</table>' +
    '<div style="background:#F8F8FA;border:1px solid #E5E7EB;border-radius:4px;padding:10px 12px;margin-bottom:10px;white-space:pre-wrap">' + esc(message || '(No additional note entered.)') + '</div>' +
    (lastErr ? '<p style="font-size:12px;color:#5F6368;margin:4px 0"><strong>Last browser error:</strong> ' + esc(lastErr) + '</p>' : '') +
    (ua ? '<p style="font-size:12px;color:#5F6368;margin:4px 0"><strong>Browser:</strong> ' + esc(ua) + '</p>' : '') +
    '<p style="font-size:12px;color:#5F6368;margin-top:12px">Reply directly to this email to respond to ' + esc(reporter) + '.</p>' +
  '</div>';

  try {
    if (typeof GmailApp !== 'undefined' && GmailApp.sendEmail) {
      GmailApp.sendEmail(adminEmail, subject, plainBody, {
        htmlBody: htmlBody,
        replyTo: reporter,
        name: 'UW Anthropology Issue Reporter'
      });
    } else if (typeof MailApp !== 'undefined' && MailApp.sendEmail) {
      MailApp.sendEmail({ to: adminEmail, subject: subject, body: plainBody, htmlBody: htmlBody, replyTo: reporter });
    }
  } catch (mailErr) {
    return { ok: false, error: 'Could not send email right now.' };
  }

  return { ok: true, sentTo: gpcName, sentToEmail: adminEmail };
}