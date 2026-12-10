const CONFIG = {
  TEMPLATE_DOC_ID: '1VHHpZR0YgQWLFgaOQJDFtjsdVdjDzt4DMxf5oIy4CFA',
  ARCHIVE_FOLDER_ID: '1bV7kjbGotyrnJlOau6PEW0uqEJeLLyHA',
  ADMIN_EMAIL: 'bmarwick@uw.edu',
  GPC_NAME: 'Ben Marwick',
  COMPLETION_CC_EMAIL: 'agp-advisor@uw.edu',  // copied on the final signed PDF email (in addition to instructor and TA)
  SPREADSHEET_ID: '1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc',  // Create a Google Sheet and paste its ID here
  REMINDER_INTERVAL_DAYS: 5,   // reminders 5 days apart; a row escalates only once its step is past due
  DUE_DAYS: 14,                // fallback due date (days after a step starts) when the term is not in QUARTER_END_DATES_ or has ended
  EVAL_MINUTES: 10,            // time estimate shown in the emails
  MAX_REMINDERS: 2,
  APP_URL: 'https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec',
  TOKEN_TTL_DAYS: 90,
  AUDIT_LOG_SHEET_NAME: 'Audit_Log',
  LOGS_SHEET_NAME: 'Logs',
  DEAD_LETTER_SHEET_NAME: 'Dead_Letter_Queue',
  MASTER_SHEET_NAME: 'TA_Evaluations',
  SETTINGS_SHEET_NAME: 'Settings',
  STATUSES: {
    NOT_STARTED: 'NOT_STARTED',
    PROF_EVAL_PENDING: 'PROF_EVAL_PENDING',
    TA_RESPONSE_PENDING: 'TA_RESPONSE_PENDING',
    PROF_SIGN_PENDING: 'PROF_SIGN_PENDING',
    PDF_GENERATING: 'PDF_GENERATING',
    COMPLETED: 'COMPLETED',
    ESCALATED: 'ESCALATED'
  },
  ACTIONS: {
    LAUNCH: 'LAUNCH',
    PROF_EVAL_SUBMIT: 'PROF_EVAL_SUBMIT',
    TA_RESPONSE_SUBMIT: 'TA_RESPONSE_SUBMIT',
    PROF_SIGN_SUBMIT: 'PROF_SIGN_SUBMIT',
    PDF_GENERATED: 'PDF_GENERATED',
    PDF_FAILED: 'PDF_FAILED',
    REMINDER_SENT: 'REMINDER_SENT',
    ESCALATED: 'ESCALATED',
    TOKEN_REGENERATED: 'TOKEN_REGENERATED',
    MANUAL_OVERRIDE: 'MANUAL_OVERRIDE'
  },
  PAYLOAD_VERSION: 1,
  LOG_LEVEL: 'INFO',
  LOG_RETENTION_DAYS: 90,
  DEAD_LETTER_MAX_RETRIES: 3,
  DEAD_LETTER_BASE_DELAY_MS: 60000,
  ALERT_THRESHOLDS: {
    PDF_FAILURES_PER_HOUR: 5,
    EMAIL_FAILURES_PER_HOUR: 10,
    TRIGGER_FAILURES_PER_DAY: 3,
    QUOTA_USAGE_PCT: 80
  },
  SECURITY: {
    RATE_LIMIT_WINDOW_MS: 3600000,
    RATE_LIMIT_MAX_REQUESTS: 30,
    SANITIZE_MAX_LENGTH: 10000,
    TOKEN_ROTATION_ON_STAGE_CHANGE: true,
    CSP_NONCE_ENABLED: false,
    SHEET_PROTECTION_ENABLED: true
  },
  PDF: {
    MAX_RETRIES: 3,
    BASE_RETRY_DELAY_MS: 5000,
    MAX_FILE_SIZE_MB: 10,
  }
};

var CONFIG_CACHE_ = null;
var LOADING_CONFIG_ = false;
const CONFIG_SCRIPT_CACHE_KEY_ = 'ta_eval_config_v1';
const CONFIG_SCRIPT_CACHE_TTL_SEC_ = 300;

const MASTER_COLS_CACHE_KEY_ = 'TA_EVAL_MASTER_COLS_V1';
const MASTER_COLS_CACHE_TTL_SEC_ = 3600;

function invalidateConfigCache_() {
  CONFIG_CACHE_ = null;
  MASTER_COLS_ = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      if (cache && typeof cache.remove === 'function') {
        cache.remove(CONFIG_SCRIPT_CACHE_KEY_);
        cache.remove(MASTER_COLS_CACHE_KEY_);
      }
    }
  } catch (e) {}
}

function onEdit(e) {
  try {
    const sh = e && e.range && typeof e.range.getSheet === 'function' ? e.range.getSheet() : null;
    if (!sh || sh.getName() === CONFIG.SETTINGS_SHEET_NAME) invalidateConfigCache_();
  } catch (err) {}
}

function cloneDefaultConfig_() {
  return {
    TEMPLATE_DOC_ID: CONFIG.TEMPLATE_DOC_ID,
    ARCHIVE_FOLDER_ID: CONFIG.ARCHIVE_FOLDER_ID,
    ADMIN_EMAIL: CONFIG.ADMIN_EMAIL,
    GPC_NAME: CONFIG.GPC_NAME,
    COMPLETION_CC_EMAIL: CONFIG.COMPLETION_CC_EMAIL,
    SPREADSHEET_ID: CONFIG.SPREADSHEET_ID,
    REMINDER_INTERVAL_DAYS: CONFIG.REMINDER_INTERVAL_DAYS,
    DUE_DAYS: CONFIG.DUE_DAYS,
    EVAL_MINUTES: CONFIG.EVAL_MINUTES,
    MAX_REMINDERS: CONFIG.MAX_REMINDERS,
    APP_URL: CONFIG.APP_URL,
    TOKEN_TTL_DAYS: CONFIG.TOKEN_TTL_DAYS,
    AUDIT_LOG_SHEET_NAME: CONFIG.AUDIT_LOG_SHEET_NAME,
    LOGS_SHEET_NAME: CONFIG.LOGS_SHEET_NAME,
    DEAD_LETTER_SHEET_NAME: CONFIG.DEAD_LETTER_SHEET_NAME,
    MASTER_SHEET_NAME: CONFIG.MASTER_SHEET_NAME,
    SETTINGS_SHEET_NAME: CONFIG.SETTINGS_SHEET_NAME,
    STATUSES: Object.assign({}, CONFIG.STATUSES),
    ACTIONS: Object.assign({}, CONFIG.ACTIONS),
    PAYLOAD_VERSION: CONFIG.PAYLOAD_VERSION,
    LOG_LEVEL: CONFIG.LOG_LEVEL,
    LOG_RETENTION_DAYS: CONFIG.LOG_RETENTION_DAYS,
    DEAD_LETTER_MAX_RETRIES: CONFIG.DEAD_LETTER_MAX_RETRIES,
    DEAD_LETTER_BASE_DELAY_MS: CONFIG.DEAD_LETTER_BASE_DELAY_MS,
    ALERT_THRESHOLDS: Object.assign({}, CONFIG.ALERT_THRESHOLDS),
    SECURITY: Object.assign({}, CONFIG.SECURITY),
    PDF: Object.assign({}, CONFIG.PDF),
    QUARTER_END_DATES: Object.assign({}, QUARTER_END_DATES_),
    STEP_DAYS_BEFORE_END: Object.assign({}, STEP_DAYS_BEFORE_END_),
    MIN_STEP_DAYS: MIN_STEP_DAYS_
  };
}

/**
 * Wave AW Part 1 (SEC-02): Security-critical config keys (ADMIN_EMAIL, APP_URL,
 * ARCHIVE_FOLDER_ID, TEMPLATE_DOC_ID, SHEET_PROTECTION_ENABLED) are pinned to
 * ScriptProperties / Config.gs defaults and NEVER overridden from the editable Settings sheet.
 */
const STRICT_EVAL_APP_URL_RE_ = /^https:\/\/script\.google\.com\/a\/macros\/uw\.edu\/s\/[A-Za-z0-9_-]+\/exec$/;

function applyPinnedScriptProperties_(cfg) {
  try {
    if (typeof PropertiesService === 'undefined' || !PropertiesService.getScriptProperties) return cfg;
    const props = PropertiesService.getScriptProperties();
    if (!props || typeof props.getProperty !== 'function') return cfg;
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const adminProp = String(props.getProperty('ADMIN_EMAIL') || '').trim();
    if (adminProp && emailRe.test(adminProp)) cfg.ADMIN_EMAIL = adminProp;
    const appUrlProp = String(props.getProperty('APP_URL') || '').trim();
    if (appUrlProp && STRICT_EVAL_APP_URL_RE_.test(appUrlProp)) cfg.APP_URL = appUrlProp;
    const archiveProp = String(props.getProperty('ARCHIVE_FOLDER_ID') || '').trim();
    if (archiveProp) cfg.ARCHIVE_FOLDER_ID = archiveProp;
    const tplProp = String(props.getProperty('TEMPLATE_DOC_ID') || '').trim();
    if (tplProp) cfg.TEMPLATE_DOC_ID = tplProp;
    const protProp = String(props.getProperty('SHEET_PROTECTION_ENABLED') || '').trim().toUpperCase();
    if (protProp === 'TRUE' || protProp === 'FALSE') {
      cfg.SECURITY.SHEET_PROTECTION_ENABLED = protProp === 'TRUE';
    }
  } catch (e) {}
  return cfg;
}

function mergeCachedConfig_(parsed) {
  const base = cloneDefaultConfig_();
  if (!parsed || typeof parsed !== 'object') return applyPinnedScriptProperties_(base);
  const out = Object.assign({}, base, parsed);
  out.STATUSES = Object.assign({}, CONFIG.STATUSES);
  out.ACTIONS = Object.assign({}, CONFIG.ACTIONS);
  out.ALERT_THRESHOLDS = Object.assign({}, base.ALERT_THRESHOLDS, parsed.ALERT_THRESHOLDS || {});
  out.SECURITY = Object.assign({}, base.SECURITY, parsed.SECURITY || {});
  out.PDF = Object.assign({}, base.PDF, parsed.PDF || {});
  out.QUARTER_END_DATES = Object.assign({}, base.QUARTER_END_DATES, parsed.QUARTER_END_DATES || {});
  out.STEP_DAYS_BEFORE_END = Object.assign({}, base.STEP_DAYS_BEFORE_END, parsed.STEP_DAYS_BEFORE_END || {});
  // SEC-02: Reset all 5 pinned security-critical keys before applying ScriptProperties so a cached blob can never override them.
  out.ADMIN_EMAIL = CONFIG.ADMIN_EMAIL;
  out.APP_URL = CONFIG.APP_URL;
  out.ARCHIVE_FOLDER_ID = CONFIG.ARCHIVE_FOLDER_ID;
  out.TEMPLATE_DOC_ID = CONFIG.TEMPLATE_DOC_ID;
  out.SECURITY.SHEET_PROTECTION_ENABLED = CONFIG.SECURITY.SHEET_PROTECTION_ENABLED;
  return applyPinnedScriptProperties_(out);
}

function getConfig_() {
  if (CONFIG_CACHE_) return CONFIG_CACHE_;
  const base = applyPinnedScriptProperties_(cloneDefaultConfig_());
  if (LOADING_CONFIG_) return base;
  LOADING_CONFIG_ = true;
  try {
    // Wave AX Part 1: Check ScriptCache before opening Settings sheet.
    let cache = null;
    try {
      if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
        cache = CacheService.getScriptCache();
        const cachedRaw = cache && typeof cache.get === 'function' ? cache.get(CONFIG_SCRIPT_CACHE_KEY_) : null;
        if (cachedRaw) {
          CONFIG_CACHE_ = mergeCachedConfig_(JSON.parse(cachedRaw));
          return CONFIG_CACHE_;
        }
      }
    } catch (cacheErr) {}

    const ss = getSpreadsheet_();
    const sh = ss.getSheetByName(CONFIG.SETTINGS_SHEET_NAME);
    if (sh && sh.getLastRow() > 1) {
      const values = sh.getDataRange().getValues();
      const tz = ss.getSpreadsheetTimeZone() || 'America/Los_Angeles';
      CONFIG_CACHE_ = applyPinnedScriptProperties_(parseSettingsRows_(values, tz, base));
    } else {
      CONFIG_CACHE_ = base;
    }
    try {
      if (cache && typeof cache.put === 'function') {
        cache.put(CONFIG_SCRIPT_CACHE_KEY_, JSON.stringify(CONFIG_CACHE_), CONFIG_SCRIPT_CACHE_TTL_SEC_);
      }
    } catch (putErr) {}
  } catch (e) {
    CONFIG_CACHE_ = base;
  } finally {
    LOADING_CONFIG_ = false;
  }
  return CONFIG_CACHE_;
}

/* Apps Script starts every server call (page request, google.script.run call, trigger run) with
   fresh globals, so these caches last for one request. They stop each helper from opening the
   spreadsheet and looking up its sheets again. */
var SS_CACHE_ = null;
var SHEET_CACHE_ = {};
var HEADERS_CHECKED_ = {};
var MASTER_COLS_ = null;

function getSpreadsheet_() {
  if (SS_CACHE_) return SS_CACHE_;
  const id = CONFIG.SPREADSHEET_ID;
  if (!id || id.includes('YOUR_')) {
    throw new Error('SPREADSHEET_ID not configured in Config.gs');
  }
  SS_CACHE_ = SpreadsheetApp.openById(id);
  return SS_CACHE_;
}

function getSheetCached_(name) {
  if (SHEET_CACHE_[name]) return SHEET_CACHE_[name];
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  SHEET_CACHE_[name] = sheet;
  return sheet;
}

function getMasterSheet_() { return getSheetCached_(CONFIG.MASTER_SHEET_NAME); }
function getAuditLogSheet_() { return getSheetCached_(CONFIG.AUDIT_LOG_SHEET_NAME); }
function getLogsSheet_() { return getSheetCached_(CONFIG.LOGS_SHEET_NAME); }
function getDeadLetterSheet_() { return getSheetCached_(CONFIG.DEAD_LETTER_SHEET_NAME); }
function getSettingsSheet_() { return getSheetCached_(CONFIG.SETTINGS_SHEET_NAME); }

/* Header name -> 0-based column index for TA_Evaluations, cached in memory & ScriptCache (Wave AX Part 2). */
function masterColumns_() {
  if (MASTER_COLS_) return MASTER_COLS_;
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      cache = CacheService.getScriptCache();
      const raw = cache && typeof cache.get === 'function' ? cache.get(MASTER_COLS_CACHE_KEY_) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.Secure_Token !== undefined) {
          MASTER_COLS_ = parsed;
          return MASTER_COLS_;
        }
      }
    }
  } catch (_) {}
  const sheet = getMasterSheet_();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  MASTER_COLS_ = {};
  headers.forEach(function(h, i) { MASTER_COLS_[h] = i; });
  try {
    if (cache && typeof cache.put === 'function') {
      cache.put(MASTER_COLS_CACHE_KEY_, JSON.stringify(MASTER_COLS_), MASTER_COLS_CACHE_TTL_SEC_);
    }
  } catch (_) {}
  return MASTER_COLS_;
}


/* The job-description duties on the form and the PDF. The form, the server check and the PDF all use this list. */
const DUTY_LIST_ = [
  'Attend lectures', 'Conduct quiz section meetings', 'Facilitate discussions',
  'Prepare lectures for quiz sections', 'Prepare review materials for quiz sections',
  'Hold extra review sessions for exams', 'Obtain room for review sessions',
  'Request or acquire necessary equipment', 'Hold regular office hours', 'Tutor students',
  'Manage and respond to course-related e-mail', 'Prepare webpage for course materials',
  'Maintain (update) webpage for course materials',
  'Develop and maintain electronic bulletin boards, discussion sites, etc.',
  'Prepare test questions', 'Proctor exams', 'Score exams', 'Maintain grading records',
  'Maintain records on individual students\' assignment completion',
  'Calculate quarter grades', 'Request student assessments for course',
  'Coordinate with OEA for course evaluations', 'Prepare lecture materials',
  'Present lectures', 'Prepare overheads', 'Prepare handout materials', 'Review literature',
  'Place course materials on library reserve', 'Attend instructor/TA meetings',
  'Act as liaison/mediator between student and professor'
];

/* The form field name for a duty, e.g. 'task_attend_lectures'. */
function dutyKey_(d) {
  return 'task_' + String(d).replace(/ /g, '_').toLowerCase();
}

/* ---------- Quarter end dates ----------
   The last day of final examinations for each quarter (for summer, the last day of instruction of
   the full term, since summer has no separate finals week). Source: UW Office of the Registrar,
   Academic Calendar Summaries 2025-2033, https://www.washington.edu/students/reg/begendcal.html
   Add new years here when the registrar publishes them. */
const QUARTER_END_DATES_ = {
  'Autumn 2025': '2025-12-12', 'Winter 2026': '2026-03-20', 'Spring 2026': '2026-06-12', 'Summer 2026': '2026-08-21',
  'Autumn 2026': '2026-12-18', 'Winter 2027': '2027-03-19', 'Spring 2027': '2027-06-11', 'Summer 2027': '2027-08-20',
  'Autumn 2027': '2027-12-17', 'Winter 2028': '2028-03-17', 'Spring 2028': '2028-06-09', 'Summer 2028': '2028-08-18',
  'Autumn 2028': '2028-12-15', 'Winter 2029': '2029-03-16', 'Spring 2029': '2029-06-08', 'Summer 2029': '2029-08-17',
  'Autumn 2029': '2029-12-14', 'Winter 2030': '2030-03-22', 'Spring 2030': '2030-06-14', 'Summer 2030': '2030-08-23',
  'Autumn 2030': '2030-12-13', 'Winter 2031': '2031-03-21', 'Spring 2031': '2031-06-13', 'Summer 2031': '2031-08-22',
  'Autumn 2031': '2031-12-12', 'Winter 2032': '2032-03-19', 'Spring 2032': '2032-06-11', 'Summer 2032': '2032-08-20',
  'Autumn 2032': '2032-12-17', 'Winter 2033': '2033-03-18', 'Spring 2033': '2033-06-10', 'Summer 2033': '2033-08-19'
};

/* How many days before the quarter's end each step is due, so all three finish by the end date. */
const STEP_DAYS_BEFORE_END_ = { prof_eval: 14, ta_respond: 7, prof_sign: 0 };

/* A step that starts late still gets at least this many days. */
const MIN_STEP_DAYS_ = 3;

const DAY_MS_ = 24 * 60 * 60 * 1000;
const TOKEN_GRACE_DAYS_AFTER_QUARTER_ = 60;

/* "Autumn 2026", "AUT 2026", "AU26", "Fall 2026", "WI 2027", "Spr 2027" ... -> "Autumn 2026" etc., or null. */
function quarterKey_(term) {
  const m = String(term || '').trim().match(/^(autumn|aut|au|fall|fa|winter|win|wi|spring|spr|sp|summer|sum|su)\.?\s*'?\s*(\d{4}|\d{2})$/i);
  if (!m) return null;
  const q = m[1].toLowerCase();
  const name = /^(au|fa)/.test(q) ? 'Autumn' : /^wi/.test(q) ? 'Winter' : /^sp/.test(q) ? 'Spring' : 'Summer';
  return name + ' ' + (m[2].length === 2 ? '20' + m[2] : m[2]);
}

/* The quarter's end date (noon Pacific time on that day), or null when the term is not in the table. */
function quarterEndDate_(term) {
  const key = quarterKey_(term);
  const dates = C_().QUARTER_END_DATES || QUARTER_END_DATES_;
  const iso = key && dates[key];
  if (!iso) return null;
  const p = String(iso).split('-').map(Number);
  if (p.length !== 3 || p.some(isNaN)) return null;
  return new Date(Date.UTC(p[0], p[1] - 1, p[2], 20, 0, 0));
}

/* The due date for a step that started at `start`:
   STEP_DAYS_BEFORE_END days before the quarter's end, but never less than MIN_STEP_DAYS after the start.
   If the term is unknown or its quarter had already ended when the step started, DUE_DAYS after the start. */
function dueDateForStep_(term, step, start) {
  const cfg = C_();
  const begin = start ? new Date(start) : new Date();
  const fallback = new Date(begin.getTime() + cfg.DUE_DAYS * DAY_MS_);
  const end = quarterEndDate_(term);
  if (!end || end.getTime() < begin.getTime()) return fallback;
  const offsets = cfg.STEP_DAYS_BEFORE_END || STEP_DAYS_BEFORE_END_;
  const offset = offsets[step] !== undefined ? offsets[step] : 0;
  const minDays = cfg.MIN_STEP_DAYS !== undefined ? cfg.MIN_STEP_DAYS : MIN_STEP_DAYS_;
  const target = end.getTime() - offset * DAY_MS_;
  const earliest = begin.getTime() + minDays * DAY_MS_;
  return new Date(Math.max(target, earliest));
}

/* Computes a token expiry ISO string that is at least TOKEN_TTL_DAYS from `nowDate` AND
   at least TOKEN_GRACE_DAYS_AFTER_QUARTER_ days after the term's quarter end date (if known),
   so links never expire mid-quarter or during routine end-of-quarter deadline extensions. */
function computeTokenExpiryIso_(term, nowDate, ttlDaysOverride) {
  const cfg = C_();
  const begin = (nowDate instanceof Date && !isNaN(nowDate.getTime())) ? nowDate : new Date();
  const ttlDays = (ttlDaysOverride !== undefined && ttlDaysOverride !== null && Number(ttlDaysOverride) > 0)
    ? Number(ttlDaysOverride)
    : Number(cfg.TOKEN_TTL_DAYS || 90);
  let expiryMs = begin.getTime() + ttlDays * DAY_MS_;
  const end = quarterEndDate_(term);
  if (end && !isNaN(end.getTime())) {
    const graceMs = end.getTime() + TOKEN_GRACE_DAYS_AFTER_QUARTER_ * DAY_MS_;
    if (graceMs > expiryMs) expiryMs = graceMs;
  }
  return new Date(expiryMs).toISOString();
}

/* When the current step started: prefers explicit stepStartedAt in Data_Payload, then stage
   timestamps/Created_Date, falling back to Token_Expiry - TOKEN_TTL_DAYS for legacy rows. */
function stepStartFromExpiry_(expiry) {
  const exp = new Date(expiry);
  if (isNaN(exp.getTime())) return new Date();
  return new Date(exp.getTime() - C_().TOKEN_TTL_DAYS * DAY_MS_);
}

function stepStartForRow_(row) {
  const payload = (row && row.dataPayload && typeof row.dataPayload === 'object') ? row.dataPayload : {};
  const candidates = [payload.stepStartedAt];
  const st = String((row && row.status) || '').trim();
  if (st === 'PROF_EVAL_PENDING') candidates.push(row && row.createdDate);
  else if (st === 'TA_RESPONSE_PENDING') candidates.push(payload.signatureTimestamp);
  else if (st === 'PROF_SIGN_PENDING') candidates.push(payload.taSignatureTimestamp);
  for (let i = 0; i < candidates.length; i++) {
    if (!candidates[i]) continue;
    const d = new Date(candidates[i]);
    if (!isNaN(d.getTime())) return d;
  }
  return stepStartFromExpiry_(row && row.tokenExpiry);
}

/* True once the due day has ended (Pacific time). */
function isPastDue_(due) {
  return Date.now() > due.getTime() + 12 * 60 * 60 * 1000;
}

/* ---------- Settings sheet (live overrides over Config.gs defaults) ---------- */

const SETTINGS_HEADERS_ = ['Section', 'Setting', 'Value', 'Description'];

function isValidCalendarIso_(iso) {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/* Normalizes a spreadsheet cell (Date object, YYYY-MM-DD, or M/D/YYYY) to YYYY-MM-DD, or null. */
function formatIsoDateCell_(val, tz) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const zone = tz || 'America/Los_Angeles';
    if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
      return Utilities.formatDate(val, zone, 'yyyy-MM-dd');
    }
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(val);
  }
  const s = String(val).trim();
  if (!s) return null;
  if (isValidCalendarIso_(s)) return s;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    const iso = us[3] + '-' + String(us[1]).padStart(2, '0') + '-' + String(us[2]).padStart(2, '0');
    return isValidCalendarIso_(iso) ? iso : null;
  }
  return null;
}

function parseIntCell_(val, minVal) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'boolean') return null;
  const s = String(val).trim();
  if (!s || !/^-?\d+$/.test(s)) return null;
  const n = parseInt(s, 10);
  if (isNaN(n)) return null;
  if (minVal !== undefined && n < minVal) return null;
  return n;
}

function parseBoolCell_(val) {
  if (typeof val === 'boolean') return val;
  const s = String(val == null ? '' : val).trim().toLowerCase();
  if (s === 'true' || s === 'yes' || s === '1') return true;
  if (s === 'false' || s === 'no' || s === '0') return false;
  return null;
}

/* Normalizes a Settings sheet key so "Autumn 2026" and "QUARTER_END.Autumn 2026" match identically. */
function canonicalSettingKey_(rawKey) {
  const k = String(rawKey || '').trim();
  if (!k) return '';
  const stripped = k.indexOf('QUARTER_END.') === 0 ? k.slice('QUARTER_END.'.length).trim() : k;
  const qk = quarterKey_(stripped);
  if (qk) return 'QUARTER_END.' + qk;
  return k;
}

/* Parses rows from the Settings sheet over a cloned default config object.
   Invalid or blank cells fall back to the defaults in Config.gs (except COMPLETION_CC_EMAIL,
   which can be left blank or set to NONE to disable CC). */
function parseSettingsRows_(rows, tz, baseConfig) {
  const out = baseConfig ? baseConfig : cloneDefaultConfig_();
  if (!rows || rows.length <= 1) return out;

  const header = rows[0].map(function(h) { return String(h || '').trim().toLowerCase(); });
  let keyCol = header.indexOf('setting');
  if (keyCol === -1) keyCol = header.indexOf('setting_key');
  if (keyCol === -1) keyCol = header.indexOf('key');
  let valCol = header.indexOf('value');
  if (keyCol === -1 || valCol === -1) {
    // Support default 4-column layout (Section, Setting, Value, Description) or 2-column (Setting, Value)
    if (rows[0].length >= 3) { keyCol = 1; valCol = 2; }
    else { keyCol = 0; valCol = 1; }
  }

  const emailRe = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const logLevels = { DEBUG: true, INFO: true, WARN: true, ERROR: true, FATAL: true };

  for (let r = 1; r < rows.length; r++) {
    const rawKey = String(rows[r][keyCol] || '').trim();
    if (!rawKey) continue;
    const rawVal = rows[r][valCol];
    const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();

    // Quarter end dates: either "Autumn 2026" or "QUARTER_END.Autumn 2026"
    const stripped = rawKey.indexOf('QUARTER_END.') === 0 ? rawKey.slice('QUARTER_END.'.length).trim() : rawKey;
    const qk = quarterKey_(stripped);
    if (qk) {
      const iso = formatIsoDateCell_(rawVal, tz);
      if (iso) out.QUARTER_END_DATES[qk] = iso;
      continue;
    }

    switch (rawKey) {
      // Schedule & Deadlines
      case 'STEP_DAYS_BEFORE_END.prof_eval': {
        const n = parseIntCell_(rawVal);
        if (n !== null) out.STEP_DAYS_BEFORE_END.prof_eval = n;
        break;
      }
      case 'STEP_DAYS_BEFORE_END.ta_respond': {
        const n = parseIntCell_(rawVal);
        if (n !== null) out.STEP_DAYS_BEFORE_END.ta_respond = n;
        break;
      }
      case 'STEP_DAYS_BEFORE_END.prof_sign': {
        const n = parseIntCell_(rawVal);
        if (n !== null) out.STEP_DAYS_BEFORE_END.prof_sign = n;
        break;
      }
      case 'MIN_STEP_DAYS': {
        const n = parseIntCell_(rawVal, 0);
        if (n !== null) out.MIN_STEP_DAYS = n;
        break;
      }
      case 'DUE_DAYS': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.DUE_DAYS = n;
        break;
      }
      case 'REMINDER_INTERVAL_DAYS': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.REMINDER_INTERVAL_DAYS = n;
        break;
      }
      case 'MAX_REMINDERS': {
        const n = parseIntCell_(rawVal, 0);
        if (n !== null) out.MAX_REMINDERS = n;
        break;
      }
      case 'TOKEN_TTL_DAYS': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.TOKEN_TTL_DAYS = n;
        break;
      }
      case 'EVAL_MINUTES': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.EVAL_MINUTES = n;
        break;
      }

      // Contacts & IDs (SEC-02: ADMIN_EMAIL, APP_URL, ARCHIVE_FOLDER_ID, TEMPLATE_DOC_ID are pinned in Config.gs / ScriptProperties and ignored here)
      case 'ADMIN_EMAIL':
      case 'APP_URL':
      case 'ARCHIVE_FOLDER_ID':
      case 'TEMPLATE_DOC_ID': {
        break;
      }
      case 'GPC_NAME': {
        if (strVal) out.GPC_NAME = strVal;
        break;
      }
      case 'COMPLETION_CC_EMAIL': {
        out.COMPLETION_CC_EMAIL = (!strVal || strVal.toUpperCase() === 'NONE') ? '' : strVal;
        break;
      }

      // Logging & Retries
      case 'LOG_LEVEL': {
        const lvl = strVal.toUpperCase();
        if (logLevels[lvl]) out.LOG_LEVEL = lvl;
        break;
      }
      case 'LOG_RETENTION_DAYS': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.LOG_RETENTION_DAYS = n;
        break;
      }
      case 'DEAD_LETTER_MAX_RETRIES': {
        const n = parseIntCell_(rawVal, 0);
        if (n !== null) out.DEAD_LETTER_MAX_RETRIES = n;
        break;
      }
      case 'DEAD_LETTER_BASE_DELAY_MS': {
        const n = parseIntCell_(rawVal, 1000);
        if (n !== null) out.DEAD_LETTER_BASE_DELAY_MS = n;
        break;
      }

      // Alert Thresholds
      case 'ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR = n;
        break;
      }
      case 'ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR = n;
        break;
      }
      case 'ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY = n;
        break;
      }
      case 'ALERT_THRESHOLDS.QUOTA_USAGE_PCT': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null && n <= 100) out.ALERT_THRESHOLDS.QUOTA_USAGE_PCT = n;
        break;
      }

      // Security
      case 'SECURITY.RATE_LIMIT_WINDOW_MS': {
        const n = parseIntCell_(rawVal, 1000);
        if (n !== null) out.SECURITY.RATE_LIMIT_WINDOW_MS = n;
        break;
      }
      case 'SECURITY.RATE_LIMIT_MAX_REQUESTS': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.SECURITY.RATE_LIMIT_MAX_REQUESTS = n;
        break;
      }
      case 'SECURITY.SANITIZE_MAX_LENGTH': {
        const n = parseIntCell_(rawVal, 100);
        if (n !== null) out.SECURITY.SANITIZE_MAX_LENGTH = n;
        break;
      }
      case 'SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE': {
        const b = parseBoolCell_(rawVal);
        if (b !== null) out.SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE = b;
        break;
      }
      case 'SECURITY.CSP_NONCE_ENABLED': {
        const b = parseBoolCell_(rawVal);
        if (b !== null) out.SECURITY.CSP_NONCE_ENABLED = b;
        break;
      }
      case 'SECURITY.SHEET_PROTECTION_ENABLED': {
        // SEC-02: Pinned to Config.gs / ScriptProperties; cannot be disabled via Settings sheet.
        break;
      }

      // PDF
      case 'PDF.MAX_RETRIES': {
        const n = parseIntCell_(rawVal, 0);
        if (n !== null) out.PDF.MAX_RETRIES = n;
        break;
      }
      case 'PDF.BASE_RETRY_DELAY_MS': {
        const n = parseIntCell_(rawVal, 100);
        if (n !== null) out.PDF.BASE_RETRY_DELAY_MS = n;
        break;
      }
      case 'PDF.MAX_FILE_SIZE_MB': {
        const n = parseIntCell_(rawVal, 1);
        if (n !== null) out.PDF.MAX_FILE_SIZE_MB = n;
        break;
      }

      // Bootstrap / reference-only keys (SPREADSHEET_ID, *_SHEET_NAME) are intentionally not overridden from the sheet.
      default:
        break;
    }
  }
  return out;
}

/* All default rows written when initializing the Settings tab. */
function defaultSettingsRows_() {
  const rows = [
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_eval', String(STEP_DAYS_BEFORE_END_.prof_eval), 'Days before quarter end that instructor evaluation is due (negative = days after quarter end)'],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.ta_respond', String(STEP_DAYS_BEFORE_END_.ta_respond), 'Days before quarter end that TA response is due (negative = days after quarter end)'],
    ['Schedule & Deadlines', 'STEP_DAYS_BEFORE_END.prof_sign', String(STEP_DAYS_BEFORE_END_.prof_sign), 'Days before quarter end that instructor sign-off is due (0 = last day of finals; negative = days after)'],
    ['Schedule & Deadlines', 'MIN_STEP_DAYS', String(MIN_STEP_DAYS_), 'Minimum days given to any step that starts late'],
    ['Schedule & Deadlines', 'DUE_DAYS', String(CONFIG.DUE_DAYS), 'Fallback due date (days from step start) when Term is unknown or the quarter already ended'],
    ['Schedule & Deadlines', 'REMINDER_INTERVAL_DAYS', String(CONFIG.REMINDER_INTERVAL_DAYS), 'Days without action before sending a reminder (measured from Last_Action_Date)'],
    ['Schedule & Deadlines', 'MAX_REMINDERS', String(CONFIG.MAX_REMINDERS), 'Automatic reminders sent per step before an overdue row can escalate'],
    ['Schedule & Deadlines', 'TOKEN_TTL_DAYS', String(CONFIG.TOKEN_TTL_DAYS), 'Minimum days before newly issued or extended links expire (links also stay valid at least 60 days past quarter end and auto-extend for verified UW participants)'],
    ['Schedule & Deadlines', 'EVAL_MINUTES', String(CONFIG.EVAL_MINUTES), 'Estimated completion time shown in emails (minutes)']
  ];

  const quarterKeys = Object.keys(QUARTER_END_DATES_);
  quarterKeys.forEach(function(q, idx) {
    const isSummer = q.indexOf('Summer ') === 0;
    const desc = idx === 0
      ? 'Last day of finals (YYYY-MM-DD; summer = last day of full-term instruction). Edit a date to shift/extend due dates for that quarter, or add new rows below.'
      : (isSummer ? 'Last day of full-term instruction (YYYY-MM-DD)' : 'Last day of finals (YYYY-MM-DD)');
    rows.push(['Quarter End Dates', q, QUARTER_END_DATES_[q], desc]);
  });

  rows.push(
    ['Contacts & IDs', 'ADMIN_EMAIL', CONFIG.ADMIN_EMAIL, 'Graduate Program Coordinator email: receives escalations/alerts, Reply-To on emails, authorized for menus & admin URLs'],
    ['Contacts & IDs', 'GPC_NAME', CONFIG.GPC_NAME, 'Graduate Program Coordinator display name used in outgoing email sender and sign-off'],
    ['Contacts & IDs', 'COMPLETION_CC_EMAIL', CONFIG.COMPLETION_CC_EMAIL, 'Copied on the final signed PDF email (comma-separated for multiple; leave blank or NONE for no CC)'],
    ['Contacts & IDs', 'APP_URL', CONFIG.APP_URL, 'Web app deployment URL used to build email links'],
    ['Contacts & IDs', 'ARCHIVE_FOLDER_ID', CONFIG.ARCHIVE_FOLDER_ID, 'Google Drive folder ID where final PDFs and the Time sheets subfolder are saved'],
    ['Contacts & IDs', 'TEMPLATE_DOC_ID', CONFIG.TEMPLATE_DOC_ID, 'Legacy template doc ID (only checked by Health Check)'],
    ['Contacts & IDs', 'SPREADSHEET_ID', CONFIG.SPREADSHEET_ID, 'Read-only reference: master spreadsheet ID (bootstrap setting; must be changed in Config.gs)'],
    ['Logging & Retries', 'LOG_LEVEL', CONFIG.LOG_LEVEL, 'Minimum log level written to Logs (DEBUG, INFO, WARN, ERROR, FATAL)'],
    ['Logging & Retries', 'LOG_RETENTION_DAYS', String(CONFIG.LOG_RETENTION_DAYS), 'Days to keep Logs and finished Dead_Letter_Queue rows (pruned daily)'],
    ['Logging & Retries', 'DEAD_LETTER_MAX_RETRIES', String(CONFIG.DEAD_LETTER_MAX_RETRIES), 'Maximum retry attempts for failed tasks in Dead_Letter_Queue'],
    ['Logging & Retries', 'DEAD_LETTER_BASE_DELAY_MS', String(CONFIG.DEAD_LETTER_BASE_DELAY_MS), 'Initial Dead_Letter_Queue retry delay in milliseconds (doubles per retry)'],
    ['Alert Thresholds', 'ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR', String(CONFIG.ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR), 'PDF failures per hour before sending a HIGH alert'],
    ['Alert Thresholds', 'ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR', String(CONFIG.ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR), 'Email failures per hour before sending a HIGH alert'],
    ['Alert Thresholds', 'ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY', String(CONFIG.ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY), 'Trigger failures in 24 hours before sending a HIGH alert'],
    ['Alert Thresholds', 'ALERT_THRESHOLDS.QUOTA_USAGE_PCT', String(CONFIG.ALERT_THRESHOLDS.QUOTA_USAGE_PCT), 'Daily email quota usage (%) before sending a WARNING alert'],
    ['Security', 'SECURITY.RATE_LIMIT_WINDOW_MS', String(CONFIG.SECURITY.RATE_LIMIT_WINDOW_MS), 'Rate-limit window in milliseconds (3600000 = 1 hour)'],
    ['Security', 'SECURITY.RATE_LIMIT_MAX_REQUESTS', String(CONFIG.SECURITY.RATE_LIMIT_MAX_REQUESTS), 'Maximum form submissions per UW account per rate-limit window'],
    ['Security', 'SECURITY.SANITIZE_MAX_LENGTH', String(CONFIG.SECURITY.SANITIZE_MAX_LENGTH), 'Maximum character length for sanitized text fields'],
    ['Security', 'SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE', CONFIG.SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE ? 'TRUE' : 'FALSE', 'Issue a new token on stage transitions (TRUE or FALSE)'],
    ['Security', 'SECURITY.CSP_NONCE_ENABLED', CONFIG.SECURITY.CSP_NONCE_ENABLED ? 'TRUE' : 'FALSE', 'Add CSP nonce attribute on inline script (TRUE or FALSE)'],
    ['Security', 'SECURITY.SHEET_PROTECTION_ENABLED', CONFIG.SECURITY.SHEET_PROTECTION_ENABLED ? 'TRUE' : 'FALSE', 'Enable sheet-level protection in Protect Admin Sheets (TRUE or FALSE)'],
    ['PDF', 'PDF.MAX_RETRIES', String(CONFIG.PDF.MAX_RETRIES), 'Immediate retry attempts on transient PDF errors'],
    ['PDF', 'PDF.BASE_RETRY_DELAY_MS', String(CONFIG.PDF.BASE_RETRY_DELAY_MS), 'Base backoff delay in milliseconds between immediate PDF retries'],
    ['PDF', 'PDF.MAX_FILE_SIZE_MB', String(CONFIG.PDF.MAX_FILE_SIZE_MB), 'Maximum generated PDF file size in MB'],
    ['Sheet Names (Reference)', 'MASTER_SHEET_NAME', CONFIG.MASTER_SHEET_NAME, 'Read-only reference: master sheet tab name (change in Config.gs if renaming tabs)'],
    ['Sheet Names (Reference)', 'AUDIT_LOG_SHEET_NAME', CONFIG.AUDIT_LOG_SHEET_NAME, 'Read-only reference: audit log tab name (change in Config.gs if renaming tabs)'],
    ['Sheet Names (Reference)', 'LOGS_SHEET_NAME', CONFIG.LOGS_SHEET_NAME, 'Read-only reference: structured logs tab name (change in Config.gs if renaming tabs)'],
    ['Sheet Names (Reference)', 'DEAD_LETTER_SHEET_NAME', CONFIG.DEAD_LETTER_SHEET_NAME, 'Read-only reference: dead letter queue tab name (change in Config.gs if renaming tabs)'],
    ['Sheet Names (Reference)', 'SETTINGS_SHEET_NAME', CONFIG.SETTINGS_SHEET_NAME, 'Read-only reference: this settings tab name (bootstrap setting in Config.gs)']
  );
  return rows;
}

/* Creates or updates the Settings tab with all Config.gs defaults without overwriting edited values. */
function ensureSettingsSheet_() {
  const sheet = getSettingsSheet_();
  const lastRow = sheet.getLastRow();
  const headers = SETTINGS_HEADERS_;
  const existingHeaders = lastRow > 0 ? sheet.getRange(1, 1, 1, headers.length).getValues()[0] : [];
  const needsHeaders = lastRow === 0 || headers.some(function(h, i) { return String(existingHeaders[i] || '').trim() !== h; });

  if (needsHeaders && lastRow === 0) {
    sheet.getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold')
      .setBackground('#4B2E83')
      .setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 185);
    sheet.setColumnWidth(2, 310);
    sheet.setColumnWidth(3, 280);
    sheet.setColumnWidth(4, 520);
  } else if (needsHeaders) {
    sheet.getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold')
      .setBackground('#4B2E83')
      .setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
  }

  const existingKeys = {};
  const currentLastRow = sheet.getLastRow();
  if (currentLastRow > 1) {
    const existingRows = sheet.getRange(2, 1, currentLastRow - 1, 2).getValues();
    existingRows.forEach(function(r) {
      const ck = canonicalSettingKey_(r[1]);
      if (ck) existingKeys[ck] = true;
    });
  }

  const toAppend = defaultSettingsRows_().filter(function(r) {
    return !existingKeys[canonicalSettingKey_(r[1])];
  });

  if (toAppend.length > 0) {
    const startRow = Math.max(2, sheet.getLastRow() + 1);
    const range = sheet.getRange(startRow, 1, toAppend.length, headers.length);
    // Keep Value column formatted as plain text so YYYY-MM-DD dates stay readable.
    sheet.getRange(startRow, 3, toAppend.length, 1).setNumberFormat('@');
    range.setValues(toAppend).setVerticalAlignment('top');
    sheet.getRange(startRow, 4, toAppend.length, 1).setWrap(true);
    SpreadsheetApp.flush();
  }

  invalidateConfigCache_();
  return sheet;
}
