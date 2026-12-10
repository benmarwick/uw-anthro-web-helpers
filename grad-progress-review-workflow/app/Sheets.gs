/* ============================================================
   Sheets.gs: spreadsheet access. Apps Script starts every server call with fresh globals, so these
   caches last for one request.
   ============================================================ */
var SS_CACHE_ = null;
var CONF_SS_CACHE_ = null;
var SHEET_CACHE_ = {};
var TABLE_CACHE_ = {};
var TABLE_PRUNED_ = {};
var HEADERS_CACHE_ = {};
var HEADERS_CHECKED_ = {};   // used by AuditLog.gs, Logs.gs and DeadLetterQueue.gs
var GPR_SHEET_META_MEM_ = null;
var GPR_TIMING_ = null;

const CELL_LIMIT_ = 45000; // Google Sheets cells hold at most 50,000 characters
const GPR_SHEET_META_CACHE_KEY_ = 'GPR_SHEET_META_V1';
const GPR_SHEET_META_TTL_SEC_ = 3600;
const GPR_DATA_VER_KEY_ = 'GPR_DATA_VER_V1';
const GPR_SNAPSHOT_TTL_SEC_ = 300; // 5 minutes
const GPR_SNAPSHOT_CHUNK_CHARS_ = 88000;
var GPR_DATA_VER_MEM_ = null;

function gprScriptPropsSafe_() {
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      return PropertiesService.getScriptProperties();
    }
  } catch (_) {}
  return null;
}

function gprGetDataVersion_() {
  if (GPR_DATA_VER_MEM_) return GPR_DATA_VER_MEM_;
  const cache = gprScriptCacheSafe_();
  if (cache) {
    try {
      const c = cache.get(GPR_DATA_VER_KEY_);
      if (c && /^\d+$/.test(String(c))) {
        GPR_DATA_VER_MEM_ = String(c);
        return GPR_DATA_VER_MEM_;
      }
    } catch (_) {}
  }
  const props = gprScriptPropsSafe_();
  let ver = '1';
  if (props) {
    try {
      const p = props.getProperty(GPR_DATA_VER_KEY_);
      if (p && /^\d+$/.test(String(p))) ver = String(p);
    } catch (_) {}
  }
  GPR_DATA_VER_MEM_ = ver;
  if (cache) {
    try { cache.put(GPR_DATA_VER_KEY_, ver, 21600); } catch (_) {}
  }
  return ver;
}

function gprBumpDataVersion_() {
  const cur = parseInt(gprGetDataVersion_(), 10) || 1;
  const next = String(cur + 1);
  GPR_DATA_VER_MEM_ = next;
  const props = gprScriptPropsSafe_();
  if (props) {
    try { props.setProperty(GPR_DATA_VER_KEY_, next); } catch (_) {}
  }
  const cache = gprScriptCacheSafe_();
  if (cache) {
    try { cache.put(GPR_DATA_VER_KEY_, next, 21600); } catch (_) {}
  }
  return next;
}

function gprPutCompressedSnapshot_(cacheKey, obj, ttlSec) {
  const cache = gprScriptCacheSafe_();
  if (!cache || !cacheKey || obj === undefined) return false;
  const ttl = Number(ttlSec) > 0 ? Number(ttlSec) : GPR_SNAPSHOT_TTL_SEC_;
  try {
    const json = JSON.stringify(obj);
    let payload = json;
    let gzipped = false;
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.gzip === 'function' &&
        typeof Utilities.newBlob === 'function' && typeof Utilities.base64Encode === 'function') {
      const gzBytes = Utilities.gzip(Utilities.newBlob(json, 'application/json')).getBytes();
      payload = Utilities.base64Encode(gzBytes);
      gzipped = true;
    }
    const chunks = [];
    for (let i = 0; i < payload.length; i += GPR_SNAPSHOT_CHUNK_CHARS_) {
      chunks.push(payload.slice(i, i + GPR_SNAPSHOT_CHUNK_CHARS_));
    }
    if (!chunks.length || chunks.length > 15) return false;
    const entries = {};
    entries[cacheKey] = JSON.stringify({ c: chunks.length, g: gzipped ? 1 : 0, ts: Date.now() });
    for (let i = 0; i < chunks.length; i++) entries[cacheKey + '_' + i] = chunks[i];
    if (typeof cache.putAll === 'function') cache.putAll(entries, ttl);
    else Object.keys(entries).forEach(function(k) { cache.put(k, entries[k], ttl); });
    return true;
  } catch (_) {
    return false;
  }
}

function gprGetCompressedSnapshot_(cacheKey) {
  const cache = gprScriptCacheSafe_();
  if (!cache || !cacheKey) return null;
  try {
    const rawMeta = cache.get(cacheKey);
    if (!rawMeta) return null;
    const meta = JSON.parse(rawMeta);
    const count = Number(meta && meta.c);
    if (!count || count < 1 || count > 15) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(cacheKey + '_' + i);
    const parts = [];
    if (count === 1) {
      const single = cache.get(keys[0]);
      if (single === null || single === undefined) return null;
      parts.push(single);
    } else if (typeof cache.getAll === 'function') {
      const all = cache.getAll(keys) || {};
      for (let i = 0; i < count; i++) {
        if (all[keys[i]] === undefined || all[keys[i]] === null) return null;
        parts.push(all[keys[i]]);
      }
    } else {
      for (let i = 0; i < count; i++) {
        const chunk = cache.get(keys[i]);
        if (chunk === null || chunk === undefined) return null;
        parts.push(chunk);
      }
    }
    const joined = parts.join('');
    let jsonStr = joined;
    if (meta.g) {
      if (typeof Utilities === 'undefined' || !Utilities || typeof Utilities.ungzip !== 'function' ||
          typeof Utilities.base64Decode !== 'function' || typeof Utilities.newBlob !== 'function') {
        return null;
      }
      const bytes = Utilities.base64Decode(joined);
      jsonStr = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString('UTF-8');
    }
    return JSON.parse(jsonStr);
  } catch (_) {
    return null;
  }
}

function gprRosterSnapshotKey_(quarter, versionOverride) {
  const ver = versionOverride || gprGetDataVersion_();
  const qClean = String(quarter || 'active').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return 'gpr_v' + ver + '_roster_' + qClean;
}

function gprIsPacificBusinessHours_(nowDate) {
  const d = (nowDate && typeof nowDate.getTime === 'function' && !isNaN(nowDate.getTime())) ? nowDate : new Date();
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
    const dow = Utilities.formatDate(d, 'America/Los_Angeles', 'u');
    const hr = parseInt(Utilities.formatDate(d, 'America/Los_Angeles', 'H'), 10);
    return Number(dow) >= 1 && Number(dow) <= 5 && hr >= 7 && hr < 19;
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', weekday: 'short', hour: '2-digit', hour12: false
  }).formatToParts(d);
  let wd = '', hr = -1;
  parts.forEach(function(p) {
    if (p.type === 'weekday') wd = p.value;
    if (p.type === 'hour') hr = parseInt(p.value, 10);
  });
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(wd) !== -1 && hr >= 7 && hr < 19;
}

/* ---- Load timing (Wave AX Part 2) ---- */
function gprTimingStart_() {
  const now = Date.now();
  GPR_TIMING_ = { startedAt: now, lastMarkAt: now, marks: [], reads: [], opens: [] };
}

function gprTimingMark_(label) {
  if (!GPR_TIMING_) return;
  const now = Date.now();
  GPR_TIMING_.marks.push({ label: label, ms: now - GPR_TIMING_.lastMarkAt });
  GPR_TIMING_.lastMarkAt = now;
}

function gprTimingReport_() {
  if (!GPR_TIMING_) return null;
  return {
    totalMs: Date.now() - GPR_TIMING_.startedAt,
    marks: GPR_TIMING_.marks,
    reads: GPR_TIMING_.reads,
    opens: GPR_TIMING_.opens
  };
}

function gprScriptCacheSafe_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      return CacheService.getScriptCache();
    }
  } catch (_) {}
  return null;
}

function gprInvalidateSheetMetaCache_() {
  GPR_SHEET_META_MEM_ = null;
  const cache = gprScriptCacheSafe_();
  if (cache) {
    try {
      if (typeof cache.remove === 'function') cache.remove(GPR_SHEET_META_CACHE_KEY_);
      else if (typeof cache.put === 'function') cache.put(GPR_SHEET_META_CACHE_KEY_, '', 1);
    } catch (_) {}
  }
}

function gprQuoteA1Tab_(tabName) {
  return "'" + String(tabName || '').replace(/'/g, "''") + "'";
}

function gprGetSheetMetaForBatch_() {
  if (GPR_SHEET_META_MEM_) return GPR_SHEET_META_MEM_;
  const cache = gprScriptCacheSafe_();
  if (cache) {
    try {
      const raw = cache.get(GPR_SHEET_META_CACHE_KEY_);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.byTitle) {
          GPR_SHEET_META_MEM_ = parsed;
          return parsed;
        }
      }
    } catch (_) {}
  }
  if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets || typeof Sheets.Spreadsheets.get !== 'function') {
    return null;
  }
  const ssId = C_().SPREADSHEET_ID;
  if (!ssId) return null;
  try {
    const meta = Sheets.Spreadsheets.get(ssId, { fields: 'sheets.properties(sheetId,title)' });
    const byTitle = {};
    const titles = [];
    (meta && Array.isArray(meta.sheets) ? meta.sheets : []).forEach(function(s) {
      const props = s && s.properties;
      if (props && props.title) {
        const t = String(props.title);
        titles.push(t);
        byTitle[t] = props.sheetId;
      }
    });
    if (titles.length) {
      const out = { titles: titles, byTitle: byTitle };
      GPR_SHEET_META_MEM_ = out;
      if (cache) {
        try { cache.put(GPR_SHEET_META_CACHE_KEY_, JSON.stringify(out), GPR_SHEET_META_TTL_SEC_); } catch (_) {}
      }
      return out;
    }
  } catch (_) {}
  return null;
}

function getSheetIdFast_(name) {
  const meta = gprGetSheetMetaForBatch_();
  if (meta && meta.byTitle && Object.prototype.hasOwnProperty.call(meta.byTitle, name)) {
    return meta.byTitle[name];
  }
  return getSheetCached_(name).getSheetId();
}

function getSpreadsheet_() {
  if (SS_CACHE_) return SS_CACHE_;
  if (!C_().SPREADSHEET_ID) throw new Error('SPREADSHEET_ID is not set in Config.gs');
  SS_CACHE_ = SpreadsheetApp.openById(C_().SPREADSHEET_ID);
  return SS_CACHE_;
}

function getConfidentialSpreadsheet_() {
  if (CONF_SS_CACHE_) return CONF_SS_CACHE_;
  if (!C_().CONFIDENTIAL_SPREADSHEET_ID) throw new Error('CONFIDENTIAL_SPREADSHEET_ID is not set in Config.gs');
  CONF_SS_CACHE_ = SpreadsheetApp.openById(C_().CONFIDENTIAL_SPREADSHEET_ID);
  return CONF_SS_CACHE_;
}

function getSheetCached_(name) {
  if (SHEET_CACHE_[name]) return SHEET_CACHE_[name];
  const ss = name === C_().SHEETS.CONFIDENTIAL ? getConfidentialSpreadsheet_() : getSpreadsheet_();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (name !== C_().SHEETS.CONFIDENTIAL) gprInvalidateSheetMetaCache_();
  }
  SHEET_CACHE_[name] = sheet;
  return sheet;
}

function getAuditLogSheet_() { return getSheetCached_(C_().AUDIT_LOG_SHEET_NAME); }
function getLogsSheet_() { return getSheetCached_(C_().LOGS_SHEET_NAME); }
function getDeadLetterSheet_() { return getSheetCached_(C_().DEAD_LETTER_SHEET_NAME); }

/* Creates every sheet in SCHEMA_ and appends any missing header columns (never reorders or deletes). */
function ensureSchema_() {
  getSpreadsheet_().setSpreadsheetTimeZone('America/Los_Angeles');
  Object.keys(SCHEMA_).forEach(function(name) {
    const sheet = getSheetCached_(name);
    const want = SCHEMA_[name];
    const lastCol = sheet.getLastColumn();
    const have = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
    const missing = want.filter(function(h) { return have.indexOf(h) === -1; });
    if (missing.length) {
      sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]);
      sheet.setFrozenRows(1);
      delete HEADERS_CACHE_[name];
    }
  });
}

/* Appends any missing column headers to one sheet (used when a new column like PDF_Error
   is written before Initialize has been run on an existing spreadsheet). */
function ensureSheetColumns_(name, cols) {
  const want = Array.isArray(cols) ? cols : [];
  if (!want.length) return;
  const sheet = getSheetCached_(name);
  const lastCol = sheet.getLastColumn();
  const have = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  const missing = want.filter(function(h) { return have.indexOf(h) === -1; });
  if (missing.length) {
    sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]);
    sheet.setFrozenRows(1);
    delete HEADERS_CACHE_[name];
  }
}

function headersOf_(name) {
  if (SHEET_CACHE_[name] && HEADERS_CACHE_[name]) return HEADERS_CACHE_[name];
  const sheet = getSheetCached_(name);
  const lastCol = sheet.getLastColumn();
  if (!lastCol) throw new Error('The ' + name + ' sheet has no header row yet. In the spreadsheet, run Graduate review → Initialize, then try again.');
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  HEADERS_CACHE_[name] = headers;
  return headers;
}

function sheetValuesToObjects_(values) {
  if (!values || values.length < 2) return [];
  const headers = values[0].map(String);
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const line = Array.isArray(values[r]) ? values[r] : [];
    const o = { _row: r + 1 };
    headers.forEach(function(h, i) {
      const raw = i < line.length ? line[i] : '';
      const v = (raw === undefined || raw === null) ? '' : raw;
      o[h] = v instanceof Date ? formatDateCell_(v) : v;
    });
    rows.push(o);
  }
  return rows;
}

/**
 * Wave AX Part 2: Batch-read multiple Main Spreadsheet tabs in ONE Sheets API v4 `batchGet` call,
 * with optional column pruning (e.g. `{ Students: 'A:T', Reviews: 'A:N', Feedback_Requests: '' }`).
 * Guards with `typeof Sheets !== 'undefined'` and falls back transparently to `readTable_()`.
 */
function batchReadTables_(rangesMap) {
  if (!rangesMap || typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets ||
      !Sheets.Spreadsheets.Values || typeof Sheets.Spreadsheets.Values.batchGet !== 'function') {
    return { ok: false, loaded: [] };
  }
  const ssId = C_().SPREADSHEET_ID;
  if (!ssId) return { ok: false, loaded: [] };

  const specs = [];
  if (Array.isArray(rangesMap)) {
    rangesMap.forEach(function(name) {
      const n = String(name || '').trim();
      if (n) specs.push({ name: n, range: '' });
    });
  } else {
    Object.keys(rangesMap).forEach(function(name) {
      const n = String(name || '').trim();
      if (!n) return;
      const val = rangesMap[name];
      const range = (typeof val === 'string') ? val.trim() : '';
      specs.push({ name: n, range: range });
    });
  }

  const needed = specs.filter(function(sp) {
    if (!TABLE_CACHE_[sp.name]) return true;
    // If cached copy was column-pruned and caller now asks for full range, re-read full.
    if (!sp.range && TABLE_PRUNED_[sp.name]) return true;
    return false;
  });
  if (!needed.length) return { ok: true, loaded: [], skippedAll: true };

  const meta = gprGetSheetMetaForBatch_();
  let present = needed;
  if (meta && meta.byTitle) {
    present = needed.filter(function(sp) {
      return Object.prototype.hasOwnProperty.call(meta.byTitle, sp.name);
    });
  }
  if (!present.length) return { ok: true, loaded: [] };

  const a1Ranges = present.map(function(sp) {
    return sp.range ? (gprQuoteA1Tab_(sp.name) + '!' + sp.range) : gprQuoteA1Tab_(sp.name);
  });

  const startedAt = Date.now();
  let resp;
  try {
    resp = Sheets.Spreadsheets.Values.batchGet(ssId, {
      ranges: a1Ranges,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING'
    });
  } catch (err) {
    gprInvalidateSheetMetaCache_();
    return { ok: false, loaded: [], error: err && err.message ? err.message : String(err) };
  }

  const valueRanges = (resp && Array.isArray(resp.valueRanges)) ? resp.valueRanges : [];
  const loaded = [];
  let totalRows = 0;

  for (let i = 0; i < present.length; i++) {
    const sp = present[i];
    const vr = valueRanges[i] || {};
    const values = Array.isArray(vr.values) ? vr.values : [];
    if (!values.length) {
      TABLE_CACHE_[sp.name] = [];
      TABLE_PRUNED_[sp.name] = Boolean(sp.range);
      loaded.push(sp.name);
      continue;
    }
    if (!sp.range) {
      HEADERS_CACHE_[sp.name] = values[0].map(String);
    }
    const rows = sheetValuesToObjects_(values);
    TABLE_CACHE_[sp.name] = rows;
    TABLE_PRUNED_[sp.name] = Boolean(sp.range);
    totalRows += rows.length;
    loaded.push(sp.name);
  }

  if (GPR_TIMING_) {
    GPR_TIMING_.reads.push({
      tab: 'Main batchGet (' + present.length + ' tabs)',
      ms: Date.now() - startedAt,
      rows: totalRows,
      reused: false,
      batched: true
    });
  }

  return { ok: true, loaded: loaded, ms: Date.now() - startedAt };
}

/* All rows as objects keyed by header, each with _row (1-based sheet row). */
function readTable_(name) {
  const startedAt = Date.now();
  if (TABLE_CACHE_[name]) {
    if (GPR_TIMING_) GPR_TIMING_.reads.push({ tab: name, ms: Date.now() - startedAt, rows: TABLE_CACHE_[name].length, reused: true });
    return TABLE_CACHE_[name];
  }
  const sheet = getSheetCached_(name);
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    if (values.length === 1 && values[0].length) HEADERS_CACHE_[name] = values[0].map(String);
    TABLE_PRUNED_[name] = false;
    if (GPR_TIMING_) GPR_TIMING_.reads.push({ tab: name, ms: Date.now() - startedAt, rows: 0, reused: false });
    return (TABLE_CACHE_[name] = []);
  }
  const headers = values[0].map(String);
  HEADERS_CACHE_[name] = headers;
  TABLE_PRUNED_[name] = false;
  const rows = sheetValuesToObjects_(values);
  if (GPR_TIMING_) GPR_TIMING_.reads.push({ tab: name, ms: Date.now() - startedAt, rows: rows.length, reused: false });
  return (TABLE_CACHE_[name] = rows);
}

function invalidateTable_(name) {
  delete TABLE_CACHE_[name];
  delete TABLE_PRUNED_[name];
  if (typeof gprBumpDataVersion_ === 'function') gprBumpDataVersion_();
  try {
    if (typeof clearGpcRecusedCache_ === 'function' && typeof C_ === 'function' && C_().SHEETS && name === C_().SHEETS.REVIEWS) {
      clearGpcRecusedCache_();
    }
  } catch (e) {}
}

/* Sheets turns a written 'YYYY-MM-DD' string into a date cell at midnight in the spreadsheet's time zone.
   Read it back the same way: a midnight value becomes 'YYYY-MM-DD', anything else a local date-time.
   Wave AX Part 2: Single Utilities.formatDate call instead of two per Date cell. */
var SS_TZ_ = null;
function formatDateCell_(d) {
  if (!SS_TZ_) SS_TZ_ = 'America/Los_Angeles';
  const formatted = Utilities.formatDate(d, SS_TZ_, "yyyy-MM-dd'T'HH:mm:ss");
  return formatted.slice(-9) === 'T00:00:00' ? formatted.slice(0, 10) : formatted;
}

function findRows_(name, field, value) {
  return readTable_(name).filter(function(r) { return String(r[field]) === String(value); });
}

function findOne_(name, field, value) {
  return findRows_(name, field, value)[0] || null;
}

/* User text must be stored as typed. Without the plain-text format, Sheets turns '3-4' or '1/2' into a date
   and text starting with = + - @ into a formula. So every non-empty string cell gets the '@' (plain text)
   format before its value is written. Numbers, booleans and Date objects are written as before. */
function isTextValue_(v) {
  return typeof v === 'string' && v !== '';
}

/* Range.setValue and setValues always read a value beginning with '=' as a formula (Apps Script
   reference), so those strings are written as a Rich Text value instead, which is meant to hold text. */
function startsLikeFormula_(v) {
  return isTextValue_(v) && v.charAt(0) === '=';
}

function writeTextCell_(range, text) {
  range.setNumberFormat('@');
  if (startsLikeFormula_(text)) {
    const rich = SpreadsheetApp.newRichTextValue().setText(text).build();
    range.setRichTextValue(rich);
    return;
  }
  range.setValue(text);
}

/* Writes a number, boolean, date or ''. A cell left as plain text by an earlier string write goes back
   to the automatic format first, so a number or boolean keeps its type. */
function writeTypedCell_(range, value) {
  if (value !== '' && range.getNumberFormat() === '@') range.setNumberFormat('General');
  range.setValue(value);
}

/* Column number to letters: 1 -> A, 27 -> AA. Builds A1 addresses without a call to the sheet. */
function columnLetters_(n) {
  let letters = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    letters = String.fromCharCode(65 + m) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/* Wave AW Part 3 (SEC-18): Neutralizes spreadsheet formula injection on raw cell writes. */
function sanitizeSheetCell_(v) {
  if (typeof v !== 'string') return v;
  if (/^[\s\t\r]*[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function sanitizeSheetRow_(row) {
  return Array.isArray(row) ? row.map(sanitizeSheetCell_) : row;
}

/* Wave AW Part 3: Explicitly lock Drive files to PRIVATE/NONE before sharing with specific viewers. */
function gprSetDriveFilePrivate_(file) {
  try {
    if (file && typeof file.setSharing === 'function' && typeof DriveApp !== 'undefined' && DriveApp.Access && DriveApp.Permission) {
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    }
  } catch (_) {}
}

/* Wave AW Part 3: Clear temporary FERPA Google Doc body before trashing/removing it. */
function gprScrubAndTrashTempDoc_(docId) {
  if (!docId) return;
  try {
    if (typeof DocumentApp !== 'undefined' && typeof DocumentApp.openById === 'function') {
      const d = DocumentApp.openById(docId);
      d.getBody().clear();
      d.saveAndClose();
    }
  } catch (_) {}
  try {
    if (typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.remove === 'function') {
      Drive.Files.remove(docId);
      return;
    }
  } catch (_) {}
  try {
    if (typeof DriveApp !== 'undefined' && typeof DriveApp.getFileById === 'function') {
      DriveApp.getFileById(docId).setTrashed(true);
    }
  } catch (_) {}
}

/* Wave AW Part 3: Shared ScriptLock helper that invalidates in-memory table caches inside the lock. */
function withGprScriptLock_(fn, tablesToInvalidate) {
  const lock = (typeof LockService !== 'undefined' && LockService && typeof LockService.getScriptLock === 'function')
    ? LockService.getScriptLock()
    : null;
  if (lock) {
    if (typeof lock.waitLock === 'function') lock.waitLock(25000);
    else if (typeof lock.tryLock === 'function' && !lock.tryLock(25000)) {
      throw new Error('Another update is currently in progress. Please retry in a few seconds.');
    }
  }
  try {
    if (Array.isArray(tablesToInvalidate) && typeof invalidateTable_ === 'function') {
      tablesToInvalidate.forEach(function(t) { if (t) invalidateTable_(t); });
    }
    return fn();
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

/* Appends objects as rows in header order. Returns the first new row number. */
function appendObjects_(name, objs) {
  if (!objs.length) return 0;
  const sheet = getSheetCached_(name);
  const headers = headersOf_(name);
  const rows = objs.map(function(o) { return headers.map(function(h) { return o[h] === undefined ? '' : o[h]; }); });
  const start = sheet.getLastRow() + 1;
  if (typeof sheet.getMaxRows === 'function' && typeof sheet.insertRowsAfter === 'function') {
    const maxRows = sheet.getMaxRows();
    if (typeof maxRows === 'number') {
      const needed = start + rows.length - 1 - maxRows;
      if (needed > 0) sheet.insertRowsAfter(Math.max(1, maxRows), needed);
    }
  }
  const textCells = [];
  const formulaLike = [];
  rows.forEach(function(row, r) {
    row.forEach(function(v, c) {
      if (!isTextValue_(v)) return;
      textCells.push(columnLetters_(c + 1) + (start + r));
      if (startsLikeFormula_(v)) formulaLike.push({ row: start + r, col: c + 1, text: v });
    });
  });
  if (textCells.length) sheet.getRangeList(textCells).setNumberFormat('@');
  const safeRows = rows.map(function(row) { return row.map(function(v) { return startsLikeFormula_(v) ? '' : v; }); });
  sheet.getRange(start, 1, rows.length, headers.length).setValues(safeRows);
  formulaLike.forEach(function(x) { writeTextCell_(sheet.getRange(x.row, x.col), x.text); });
  invalidateTable_(name);
  return start;
}

/* Writes the given fields of one row. Unknown field names throw, so a typo cannot fail silently. */
function updateRow_(name, rowNum, fields) {
  const sheet = getSheetCached_(name);
  const headers = headersOf_(name);
  Object.keys(fields).forEach(function(k) {
    const i = headers.indexOf(k);
    if (i === -1) throw new Error('Unknown column ' + k + ' in ' + name);
    const cell = sheet.getRange(rowNum, i + 1);
    const value = fields[k];
    if (isTextValue_(value)) writeTextCell_(cell, value);
    else writeTypedCell_(cell, value);
  });
  invalidateTable_(name);
}

function parseJson_(s, fallback) {
  if (s === null || s === undefined || s === '') return fallback === undefined ? {} : fallback;
  try { return JSON.parse(s); } catch (e) { return fallback === undefined ? {} : fallback; }
}

/* JSON for one cell; refuses anything that would not fit. */
function jsonCell_(obj) {
  const s = JSON.stringify(obj || {});
  if (s.length > CELL_LIMIT_) throw new Error('This section is too long to save (' + s.length + ' characters). Please shorten it.');
  return s;
}

function nowIso_() { return new Date().toISOString(); }

/* Today's date in Pacific time, as 'YYYY-MM-DD'. */
function todayIso_() { return Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'); }

function newId_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 8);
}

function splitList_(s) {
  return String(s || '').split(/[,;\s]+/).map(function(x) { return x.trim().toLowerCase(); }).filter(Boolean);
}

function normEmail_(x) { return String(x || '').trim().toLowerCase(); }
