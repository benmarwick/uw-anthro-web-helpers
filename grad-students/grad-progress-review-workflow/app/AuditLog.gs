function ensureAuditLogSheet_() {
  const sheet = getAuditLogSheet_();
  if (HEADERS_CHECKED_.audit) return sheet;
  HEADERS_CHECKED_.audit = true;
  const headers = [
    'Timestamp',
    'Actor_Email',
    'Action',
    'Record_ID',
    'Old_Status',
    'New_Status',
    'Details',
    'Client_IP'
  ];

  const existingHeaders = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  const needsHeaders = existingHeaders.some((h, i) => h !== headers[i]);

  if (needsHeaders || sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, headers.length, 150);
    sheet.getRange(1, 1, 1, headers.length).setHorizontalAlignment('center');
  }
  return sheet;
}

function logEvent_(params) {
  const {
    action,
    evaluationId,
    oldStatus,
    newStatus,
    details = {},
    actorEmail,
    clientIp
  } = params;

  const sheet = ensureAuditLogSheet_();
  const timestamp = new Date().toISOString();
  const email = actorEmail || getCurrentUserEmail_();
  const ip = clientIp || getClientIpFromContext_();

  const row = [
    timestamp,
    email,
    action,
    evaluationId,
    oldStatus || '',
    newStatus || '',
    JSON.stringify(details),
    ip
  ];

  const cleanRow = typeof sanitizeSheetRow_ === 'function' ? sanitizeSheetRow_(row) : row;
  sheet.appendRow(cleanRow);
  try { recordRosterFreshnessEvent_(action, evaluationId, details, timestamp); } catch (e) {}
}

/* Wave AX Part 1: Lightweight latest-action timestamp map in ScriptProperties + CacheService so
   Roster never has to scan the entire growing Audit_Log sheet just to label button freshness. */
const ROSTER_FRESHNESS_PROP_KEY_ = 'ROSTER_FRESHNESS_MAP_V1';
const ROSTER_FRESHNESS_CACHE_KEY_ = 'roster_freshness_map_v1';

function readRosterFreshnessMap_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      const cached = cache && typeof cache.get === 'function' ? cache.get(ROSTER_FRESHNESS_CACHE_KEY_) : null;
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
  } catch (e) {}
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      const props = PropertiesService.getScriptProperties();
      const raw = props && typeof props.getProperty === 'function' ? props.getProperty(ROSTER_FRESHNESS_PROP_KEY_) : '';
      const map = raw ? JSON.parse(raw) : {};
      if (map && typeof map === 'object') {
        try {
          if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
            CacheService.getScriptCache().put(ROSTER_FRESHNESS_CACHE_KEY_, JSON.stringify(map), 21600);
          }
        } catch (ce) {}
        return map;
      }
    }
  } catch (e) {}
  return {};
}

function rosterFreshnessKeysForEvent_(action, evaluationId, details) {
  const act = String(action || '').trim().toUpperCase();
  const recId = String(evaluationId || '').trim().toUpperCase();
  const det = typeof details === 'string' ? details : JSON.stringify(details || {});
  const keys = [];
  if (act === 'CF_SCHEDULE_SAVED' || (act === 'MANUAL_OVERRIDE' && /"schedule"\s*:\s*"saved"/i.test(det))) {
    if (recId) keys.push('saveDates:' + recId);
  }
  if (act === 'CF_SCHEDULE_RESET' || (act === 'MANUAL_OVERRIDE' && /"schedule"\s*:\s*"reset"/i.test(det))) {
    if (recId) keys.push('resetDates:' + recId);
  }
  if (act === 'CF_LAUNCHED' || act === 'LAUNCH') {
    if (recId) keys.push('launch:' + recId);
  }
  if (act === 'ROSTER_IMPORTED') {
    if (recId === 'STUDENTS') keys.push('students:STUDENTS');
    else if (recId) keys.push('importQuarter:' + recId);
  }
  if (act === 'TOKEN_REGENERATED' || act === 'CF_NOT_MY_COURSE' || act === 'MANUAL_OVERRIDE') {
    if (recId) keys.push('reissue:' + recId);
  }
  return keys;
}

function recordRosterFreshnessEvent_(action, evaluationId, details, timestamp) {
  const keys = rosterFreshnessKeysForEvent_(action, evaluationId, details);
  if (!keys.length) return;
  const ts = String(timestamp || new Date().toISOString());
  const map = readRosterFreshnessMap_();
  keys.forEach(function (k) {
    if (!map[k] || ts > map[k]) map[k] = ts;
  });
  // Bound size well below the 9 KB ScriptProperties single-value limit.
  const allKeys = Object.keys(map);
  if (allKeys.length > 60) {
    allKeys.sort(function (a, b) { return String(map[b] || '').localeCompare(String(map[a] || '')); });
    allKeys.slice(60).forEach(function (oldK) { delete map[oldK]; });
  }
  const encoded = JSON.stringify(map);
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      const props = PropertiesService.getScriptProperties();
      if (props && typeof props.setProperty === 'function') props.setProperty(ROSTER_FRESHNESS_PROP_KEY_, encoded);
    }
  } catch (e) {}
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      if (cache && typeof cache.put === 'function') cache.put(ROSTER_FRESHNESS_CACHE_KEY_, encoded, 21600);
    }
  } catch (e) {}
}

function getCurrentUserEmail_() {
  try {
    const user = Session.getActiveUser();
    const email = user.getEmail();
    if (email && email.includes('@uw.edu')) {
      return email;
    }
  } catch (e) {
    // Session.getActiveUser() may not be available in trigger context
  }
  return 'SYSTEM';
}

function getClientIpFromContext_() {
  try {
    const htmlService = HtmlService.getUserAgent();
    // Note: In Apps Script web apps, IP is not directly available
    // This would need to be passed from client-side or via X-Forwarded-For header
    return '';
  } catch (e) {
    return '';
  }
}

function queryAuditLog_(filter = {}) {
  const sheet = getAuditLogSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  const headers = data[0];
  const rows = data.slice(1);

  return rows
    .map(row => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = row[i]; });
      return obj;
    })
    .filter(entry => {
      if (filter.evaluationId && entry.Record_ID !== filter.evaluationId) return false;
      if (filter.actorEmail && entry.Actor_Email !== filter.actorEmail) return false;
      if (filter.action && entry.Action !== filter.action) return false;
      if (filter.startDate && new Date(entry.Timestamp) < new Date(filter.startDate)) return false;
      if (filter.endDate && new Date(entry.Timestamp) > new Date(filter.endDate)) return false;
      if (filter.status && entry.New_Status !== filter.status) return false;
      return true;
    })
    .sort((a, b) => new Date(b.Timestamp) - new Date(a.Timestamp));
}

function getAuditLogForEvaluation_(evaluationId) {
  return queryAuditLog_({ evaluationId });
}

function getRecentAuditLog_(limit = 100) {
  const sheet = getAuditLogSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  const headers = data[0];
  const rows = data.slice(1).slice(-limit).reverse();

  return rows.map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}