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

/* Wave AM5 / AX Part 1: Delegates to unified cached TA settings reader in WebApp.gs
   (retained for legacy compatibility; global isAdmin_() never calls this per SEC-03). */
function syncedAdvisorEmailsSafe_() {
  try {
    if (typeof syncedTaSettingsEmailsSafe_ === 'function') {
      const res = syncedTaSettingsEmailsSafe_();
      return (res && Array.isArray(res.advisorEmails)) ? res.advisorEmails : [];
    }
  } catch (e) {}
  return [];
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

/* Wave AX Part 1: Cache the set of student emails where the GPC is listed as advisor/chair on
   any Reviews row so gpcRecusedFor_() does O(1) lookups without scanning Reviews repeatedly. */
function gpcRecusedCacheKey_(gpc) {
  return 'gpr_gpc_recused_reviews_v1_' + normEmail_(gpc);
}

var GPC_RECUSED_MEM_ = {};

function clearGpcRecusedCache_() {
  GPC_RECUSED_MEM_ = {};
  try {
    const gpc = normEmail_(C_().GPC_EMAIL);
    if (!gpc) return;
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      const key = gpcRecusedCacheKey_(gpc);
      if (cache && typeof cache.remove === 'function') cache.remove(key);
      else if (cache && typeof cache.put === 'function') cache.put(key, '', 1);
    }
  } catch (e) {}
}

function gpcRecusedReviewStudentsMap_(gpc) {
  const key = gpcRecusedCacheKey_(gpc);
  if (GPC_RECUSED_MEM_[key]) return GPC_RECUSED_MEM_[key];
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      cache = CacheService.getScriptCache();
      const cached = cache && typeof cache.get === 'function' ? cache.get(key) : null;
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          GPC_RECUSED_MEM_[key] = parsed;
          return parsed;
        }
      }
    }
  } catch (e) {}
  const map = {};
  if (typeof readTable_ === 'function') {
    try {
      const revRows = readTable_(C_().SHEETS.REVIEWS) || [];
      for (let i = 0; i < revRows.length; i++) {
        const r = revRows[i];
        if (!r) continue;
        if (splitList_(r.Advisor_Emails).indexOf(gpc) !== -1 || normEmail_(r.Chair_Email) === gpc) {
          const se = normEmail_(r.Student_Email);
          if (se) map[se] = 1;
        }
      }
      GPC_RECUSED_MEM_[key] = map;
      try { if (cache && typeof cache.put === 'function') cache.put(key, JSON.stringify(map), 300); } catch (ce) {}
    } catch (e) {}
  }
  return map;
}

/* The GPC is recused from a student they advise, co-advise or chair (principle 5).
   Checks BOTH live Students fields AND snapshotted Reviews Advisor_Emails/Chair_Email so
   mid-cycle roster edits cannot bypass recusal.
   Wave AW Part 2 (SEC-14): Fails closed (returns true) when neither student nor review
   supplies recusal metadata (Advisor_Emails / Chair_Email) so a missing Students row can
   never grant a recused GPC access. */
function gpcRecusedFor_(student, review) {
  const gpc = normEmail_(C_().GPC_EMAIL);
  if (!gpc) return false;
  const s = (student && typeof student === 'object') ? student : null;
  const rev = (review && typeof review === 'object') ? review : null;
  if (s && (splitList_(s.Advisor_Emails).indexOf(gpc) !== -1 || normEmail_(s.Chair_Email) === gpc)) return true;
  if (rev && (splitList_(rev.Advisor_Emails).indexOf(gpc) !== -1 || normEmail_(rev.Chair_Email) === gpc)) return true;
  const stuEmail = normEmail_((s && (s.Email || s.Student_Email)) || (rev && rev.Student_Email));
  if (stuEmail) {
    const recusedMap = gpcRecusedReviewStudentsMap_(gpc);
    if (recusedMap[stuEmail]) return true;
  }
  const hasRecusalFields = Boolean(
    (s && (Object.prototype.hasOwnProperty.call(s, 'Advisor_Emails') || Object.prototype.hasOwnProperty.call(s, 'Chair_Email'))) ||
    (rev && (Object.prototype.hasOwnProperty.call(rev, 'Advisor_Emails') || Object.prototype.hasOwnProperty.call(rev, 'Chair_Email')))
  );
  if (!hasRecusalFields) return true;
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
