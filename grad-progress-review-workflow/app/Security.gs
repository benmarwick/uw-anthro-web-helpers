/* ============================================================
   Security.gs: who is calling, what they may see, and input cleaning.
   The web app runs as the system account and checks the signed-in user on every call, so recusal is
   enforced in the app .
   ============================================================ */

/* ---------- Rate limit and input cleaning (from the TA system) ---------- */

function checkRateLimit_(identifier, action, maxRequests) {
  const max = maxRequests || C_().SECURITY.RATE_LIMIT_MAX_REQUESTS;
  const windowMs = C_().SECURITY.RATE_LIMIT_WINDOW_MS;
  const cache = CacheService.getScriptCache();
  const key = 'rl_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(action) + '|' + String(identifier)));
  const now = Date.now();
  let hits = [];
  const cached = cache.get(key);
  if (cached) { try { hits = JSON.parse(cached).filter(function(t) { return t > now - windowMs; }); } catch (e) { hits = []; } }
  if (hits.length >= max) return { allowed: false };
  hits.push(now);
  cache.put(key, JSON.stringify(hits), Math.ceil(windowMs / 1000));
  return { allowed: true };
}

/* Text as typed: length-capped, control characters removed. Escaping happens on output. */
function sanitizeText_(input, maxLength, allowNewlines) {
  if (input === null || input === undefined) return '';
  let out = String(input).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (allowNewlines === false) out = out.replace(/[\n\t]+/g, ' ');
  const max = maxLength || C_().SECURITY.SANITIZE_MAX_LENGTH;
  return out.length > max ? out.substring(0, max) : out;
}

/* Cleans a nested payload: strings capped, arrays limited to 40 rows, at most 3 levels deep. */
function sanitizeDeep_(value, depth) {
  depth = depth || 0;
  if (depth > 3) return '';
  if (Array.isArray(value)) return value.slice(0, 40).map(function(v) { return sanitizeDeep_(v, depth + 1); });
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).slice(0, 80).forEach(function(k) {
      if (/^[A-Za-z0-9_]{1,60}$/.test(k)) out[k] = sanitizeDeep_(value[k], depth + 1);
    });
    return out;
  }
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  return sanitizeText_(value, 6000, true);
}

/* ---------- Identity ---------- */

function activeEmail_() {
  try { return normEmail_(Session.getActiveUser().getEmail()); } catch (e) { return ''; }
}

function parseAdminEmailList_(raw) {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(/[,;\r\n]+/);
  return arr.map(function(s) { return normEmail_(s); }).filter(Boolean);
}

/* Wave AM5: Safely mirror TA Allocation Settings.ADVISOR_EMAIL (cached 5 min) so adding the
   GPA's personal UW NetID alongside agp-advisor@uw.edu in Launch Hub grants read/write access
   to Graduate Review's GPA Meeting To-Do List automatically. */
function syncedAdvisorEmailsSafe_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cached = CacheService.getScriptCache().get('ta_advisor_emails_v1');
      if (cached) return JSON.parse(cached);
    }
  } catch (e) {}
  let list = [];
  try {
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.openById) {
      const taSsId = (typeof ROSTER_TA_ALLOC_SPREADSHEET_ID_ !== 'undefined' && ROSTER_TA_ALLOC_SPREADSHEET_ID_) || '1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw';
      const ss = SpreadsheetApp.openById(taSsId);
      const sh = ss && ss.getSheetByName ? ss.getSheetByName('Settings') : null;
      if (sh && sh.getLastRow() >= 2) {
        const vals = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
        for (let i = 1; i < vals.length; i++) {
          if (String(vals[i][0] || '').trim() === 'ADVISOR_EMAIL') {
            list = parseAdminEmailList_(vals[i][1]);
            break;
          }
        }
      }
    }
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      CacheService.getScriptCache().put('ta_advisor_emails_v1', JSON.stringify(list), 300);
    }
  } catch (e) { list = []; }
  return list;
}

/* Wave AW Part 1 (SEC-03): Global isAdmin_() is strictly local to Graduate Review
   (Config.gs ADMIN_EMAIL / ADDITIONAL_ADMIN_EMAILS + ScriptProperties GPR_ADMIN_EMAILS)
   and NEVER grants global admin access from the external TA Allocation spreadsheet. */
function localScriptAdminEmails_() {
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
      const props = PropertiesService.getScriptProperties();
      const raw = props && typeof props.getProperty === 'function' ? props.getProperty('GPR_ADMIN_EMAILS') : '';
      return parseAdminEmailList_(raw);
    }
  } catch (e) {}
  return [];
}

function isAdmin_(email) {
  if (!email) return false;
  const em = normEmail_(email);
  if (!em) return false;
  const cfgList = parseAdminEmailList_(C_().ADMIN_EMAIL)
    .concat(parseAdminEmailList_(C_().ADDITIONAL_ADMIN_EMAILS))
    .concat(localScriptAdminEmails_());
  return cfgList.indexOf(em) !== -1;
}
function isGpc_(email) { return !!email && email === normEmail_(C_().GPC_EMAIL); }
function isAlternate_(email) { return !!email && email === normEmail_(C_().ALTERNATE_EMAIL); }

function coordinatorSubfields_(email) {
  const map = C_().SUBFIELD_COORDINATORS || {};
  return Object.keys(map).filter(function(k) { return normEmail_(map[k]) === email; });
}

/* The GPC is recused from a student they advise, co-advise or chair (principle 5).
   Checks BOTH live Students fields AND snapshotted Reviews Advisor_Emails/Chair_Email so
   mid-cycle roster edits cannot bypass recusal. */
function gpcRecusedFor_(student, review) {
  const gpc = normEmail_(C_().GPC_EMAIL);
  if (!gpc) return false;
  const s = student || {};
  if (splitList_(s.Advisor_Emails).indexOf(gpc) !== -1 || normEmail_(s.Chair_Email) === gpc) return true;
  if (review && typeof review === 'object') {
    if (splitList_(review.Advisor_Emails).indexOf(gpc) !== -1 || normEmail_(review.Chair_Email) === gpc) return true;
  }
  const stuEmail = normEmail_(s.Email || (review && review.Student_Email));
  if (stuEmail && typeof readTable_ === 'function') {
    try {
      const revRows = readTable_(C_().SHEETS.REVIEWS) || [];
      for (let i = 0; i < revRows.length; i++) {
        const r = revRows[i];
        if (!r || normEmail_(r.Student_Email) !== stuEmail) continue;
        if (splitList_(r.Advisor_Emails).indexOf(gpc) !== -1 || normEmail_(r.Chair_Email) === gpc) return true;
      }
    } catch (e) {}
  }
  return false;
}

/* Who does the GPC's work for this student. */
function reviewerFor_(student, review) {
  if (!gpcRecusedFor_(student, review)) return normEmail_(C_().GPC_EMAIL);
  return normEmail_((student && student.Alternate_Reviewer) || '') || normEmail_(C_().ALTERNATE_EMAIL);
}

function canReviewStudent_(email, student, review) {
  return !!email && email === reviewerFor_(student, review);
}

/* Menu items and the Roster page: the administrator, or the GPC. */
function assertAdminOrGpc_() {
  const e = activeEmail_();
  if (!isAdmin_(e) && !isGpc_(e)) throw new Error('Only the Graduate Program Advisor or the Graduate Program Coordinator can do this.');
  return e;
}

function assertAdmin_() {
  const e = activeEmail_();
  if (!isAdmin_(e)) throw new Error('Only the Graduate Program Advisor can do this.');
  return e;
}

/* Trigger handlers: the administrator, the GPC, or one of this project's own triggers. A trigger runs as
   the account that created it (the owner), so a trigger call shows either no active user or the owner. */
function assertTriggerOrAdmin_(e, handlerName) {
  const active = activeEmail_();
  if (active && (isAdmin_(active) || isGpc_(active))) return;
  const uid = e && e.triggerUid ? String(e.triggerUid) : '';
  let owner = '';
  try { owner = normEmail_(Session.getEffectiveUser().getEmail()); } catch (err) { owner = ''; }
  if ((!active || active === owner) && uid && ScriptApp.getProjectTriggers().some(function(t) {
    return String(t.getUniqueId()) === uid && t.getHandlerFunction() === handlerName;
  })) return;
  throw new Error('Not authorized.');
}

/* ---------- Tokens ---------- */

const TOKEN_RE_ = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isTokenShape_(token) { return typeof token === 'string' && TOKEN_RE_.test(token); }

function newToken_() {
  return { token: Utilities.getUuid(), expiry: new Date(Date.now() + C_().TOKEN_TTL_DAYS * 86400000).toISOString() };
}

function isExpired_(iso) { return !iso || new Date(iso).getTime() < Date.now(); }

/* SHA-256 hash of a token for storing used-link receipts without keeping raw prior tokens. */
function hashToken_(token) {
  const s = String(token || '').trim();
  if (!s) return '';
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.computeDigest === 'function' && Utilities.DigestAlgorithm && Utilities.DigestAlgorithm.SHA_256) {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s);
    return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
  }
  // Safe fallback for Node unit tests when Utilities.computeDigest is not mocked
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

/* ---------- Annual review stage access ---------- */

const STAGE_OF_STATUS_ = {
  STUDENT_PENDING: 'student', ADVISOR_PENDING: 'advisor', STUDENT_ACK_PENDING: 'ack', PROGRAM_PENDING: 'program'
};

/* Fields each stage may write. Anything else in a submission is dropped. */
const STAGE_FIELDS_ = {
  student: PDF_FIELDS_.student.concat(['careerCheckin', 'mentoringMap', 'skillsAssessment', 'gpcOnly', 'gpcOnlyAdvising', 'actualMeetings']),
  advisor: PDF_FIELDS_.advisor.concat(['careerSkillsComment', 'advisingChallenges', 'checkinMonths', 'verdict', 'benchmarkProgress']),
  program: ['finalRating', 'overrideReason', 'letterText', 'calibrationNotes', 'statusAction', 'fundingPriority', 'alertQuarter', 'timeLimitDecision'],
  ack: PDF_FIELDS_.response
};

/* Development modules go to Development_Payload; GPC-only text goes to the Confidential spreadsheet. */
const DEVELOPMENT_FIELDS_ = ['careerCheckin', 'mentoringMap', 'skillsAssessment', 'careerSkillsComment'];
const CONFIDENTIAL_STAGE_FIELDS_ = ['gpcOnly', 'gpcOnlyAdvising', 'advisingChallenges', 'calibrationNotes'];

function pickStageFields_(stage, payload) {
  const out = {};
  (STAGE_FIELDS_[stage] || []).forEach(function(k) {
    if (payload && Object.prototype.hasOwnProperty.call(payload, k)) out[k] = payload[k];
  });
  return sanitizeDeep_(out);
}

/* Checks the signed-in user against the review's current stage. Returns { ok, email, stage } or { ok:false, error }. */
function checkReviewAccess_(review) {
  const email = activeEmail_();
  if (!email) return { ok: false, error: 'Sign in with your UW Google account to open this review.' };
  if (review.Type === 'INTERIM' && review.Status === 'COMPLETED') {
    if (email !== normEmail_(review.Student_Email)) return { ok: false, error: 'This link is for the student. You are signed in as ' + email + '.' };
    return { ok: true, email: email, stage: 'summary', readOnly: true };
  }
  const stage = STAGE_OF_STATUS_[review.Status];
  if (!stage || stage === 'program') return { ok: false, error: 'This step is not open for input.' };
  if (stage === 'student' || stage === 'ack') {
    if (email !== normEmail_(review.Student_Email)) return { ok: false, error: 'This link is for the student. You are signed in as ' + email + '.' };
  } else if (splitList_(review.Advisor_Emails).indexOf(email) === -1) {
    return { ok: false, error: 'This link is for the advisor. You are signed in as ' + email + '.' };
  }
  return { ok: true, email: email, stage: stage };
}
