const CF_CACHE_TTL_SEC_ = 1200; // 20 minutes
const CF_CACHE_CHUNK_CHARS_ = 88000;
const CF_FORECAST_CACHE_KEY_ = 'CF_PUB_FORECAST_V1';
const CF_SCHEDULE_CACHE_KEY_ = 'CF_PUB_SCHEDULE_V1';
const CF_DEBUG_LOG_ = false;

const CF_UW_FETCH_RE_ = /^https:\/\/([a-z0-9-]+\.)?washington\.edu(\/|$)/i;

function cfIsAllowedFetchUrl_(url) {
  const s = String(url == null ? '' : url).trim();
  return Boolean(s && !/[\u0000-\u001f\u007f\s"'<>]/.test(s) && CF_UW_FETCH_RE_.test(s));
}

function cfSanitizeCell_(v) {
  if (typeof v !== 'string') return v;
  if (/^[\s\t\r]*[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function cfScriptCacheSafe_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      return CacheService.getScriptCache();
    }
  } catch (_) {}
  return null;
}

function cfSafeJsonForScript_(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function cfPutCache_(cacheKey, obj, ttlSec) {
  const cache = cfScriptCacheSafe_();
  if (!cache || !cacheKey || obj === undefined) return false;
  const ttl = Number(ttlSec) > 0 ? Number(ttlSec) : CF_CACHE_TTL_SEC_;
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
    for (let i = 0; i < payload.length; i += CF_CACHE_CHUNK_CHARS_) {
      chunks.push(payload.slice(i, i + CF_CACHE_CHUNK_CHARS_));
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

function cfGetCache_(cacheKey) {
  const cache = cfScriptCacheSafe_();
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

function clearForecastCache_() {
  const cache = cfScriptCacheSafe_();
  if (!cache) return;
  const keys = [CF_FORECAST_CACHE_KEY_, CF_SCHEDULE_CACHE_KEY_];
  for (let i = 0; i < 6; i++) {
    keys.push(CF_FORECAST_CACHE_KEY_ + '_' + i, CF_SCHEDULE_CACHE_KEY_ + '_' + i);
  }
  try {
    if (typeof cache.removeAll === 'function') cache.removeAll(keys);
    else if (typeof cache.remove === 'function') keys.forEach(function(k) { cache.remove(k); });
  } catch (_) {}
}

function clearForecastCache() {
  requireDirectRun_();
  clearForecastCache_();
  try {
    SpreadsheetApp.getUi().alert('Public Curriculum Forecast & Schedule page cache cleared.');
  } catch (_) {}
  return { ok: true };
}

function cfIsBusinessHours_(nowDate) {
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

function runForecastPrewarm_(e) {
  if (!cfIsBusinessHours_(new Date())) return { skipped: true, reason: 'outside_business_hours' };
  const warmed = [];
  if (!cfGetCache_(CF_FORECAST_CACHE_KEY_)) {
    getForecastBundle();
    warmed.push('forecast');
  }
  if (!cfGetCache_(CF_SCHEDULE_CACHE_KEY_)) {
    getScheduleBundle();
    warmed.push('schedule');
  }
  return { skipped: false, warmed: warmed };
}

function installForecastPrewarmTrigger() {
  requireDirectRun_();
  let removed = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'runForecastPrewarm_') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  ScriptApp.newTrigger('runForecastPrewarm_').timeBased().everyMinutes(5).create();
  try {
    SpreadsheetApp.getUi().alert('Business-hours cache pre-warmer installed (every 5 minutes, active M–F 7 AM–7 PM Pacific).');
  } catch (_) {}
  return { ok: true, removedExisting: removed };
}

function removeForecastPrewarmTrigger() {
  requireDirectRun_();
  let removed = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'runForecastPrewarm_') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  try {
    SpreadsheetApp.getUi().alert('Removed ' + removed + ' cache pre-warmer trigger(s).');
  } catch (_) {}
  return { ok: true, removed: removed };
}

function cfBatchReadTabs_(ss, tabNames) {
  const out = {};
  if (!ss || !Array.isArray(tabNames) || !tabNames.length) return out;
  if (typeof Sheets !== 'undefined' && Sheets && Sheets.Spreadsheets && Sheets.Spreadsheets.Values &&
      typeof Sheets.Spreadsheets.Values.batchGet === 'function' && typeof ss.getId === 'function') {
    try {
      const ssId = ss.getId();
      const existing = ss.getSheets().map(function(sh) { return sh.getName(); });
      const present = tabNames.filter(function(n) { return existing.indexOf(n) !== -1; });
      if (present.length) {
        const ranges = present.map(function(n) { return "'" + String(n).replace(/'/g, "''") + "'"; });
        const resp = Sheets.Spreadsheets.Values.batchGet(ssId, { ranges: ranges, valueRenderOption: 'FORMATTED_VALUE' });
        const vrs = (resp && Array.isArray(resp.valueRanges)) ? resp.valueRanges : [];
        present.forEach(function(name, i) {
          out[name] = (vrs[i] && Array.isArray(vrs[i].values)) ? vrs[i].values : [];
        });
        return out;
      }
    } catch (_) {}
  }
  tabNames.forEach(function(name) {
    const sh = ss.getSheetByName(name);
    if (sh) out[name] = sh.getDataRange().getDisplayValues();
  });
  return out;
}

function doGet(e) {
  if (e && e.parameter && e.parameter.page === 'planner') return plannerPage_(e.parameter);
  const isSchedule = Boolean(e && e.parameter && e.parameter.page === 'schedule');
  const cached = cfGetCache_(isSchedule ? CF_SCHEDULE_CACHE_KEY_ : CF_FORECAST_CACHE_KEY_);
  const dept = (cached && cached.settings && cached.settings.department) ? cached.settings.department : settings_().department;
  const title = function(what) { return (dept ? dept + ' ' : '') + 'Curriculum ' + what; };
  if (isSchedule) {
    const schedTpl = HtmlService.createTemplateFromFile('ScheduleDashboard');
    schedTpl.bootstrapJson = cached ? cfSafeJsonForScript_(cached) : '';
    return schedTpl.evaluate()
      .setTitle(title('Schedule'))
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  }
  const indexTpl = HtmlService.createTemplateFromFile('Index');
  indexTpl.bootstrapJson = cached ? cfSafeJsonForScript_(cached) : '';
  return indexTpl.evaluate()
    .setTitle(title('Forecast'))
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function getForecastBundle() {
  const cached = cfGetCache_(CF_FORECAST_CACHE_KEY_);
  if (cached) return cached;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const batch = cfBatchReadTabs_(ss, ['Settings', 'Current and Next Academic Year', 'Ref_GenEd', 'Ref_Options']);
  if (batch['Settings']) settingsCache_ = parseSettingsRows_(batch['Settings']);
  const bundle = {
    settings: getPageSettings(),
    courses: getCourseData_(ss, batch)
  };
  cfPutCache_(CF_FORECAST_CACHE_KEY_, bundle);
  return bundle;
}

function getScheduleBundle() {
  const cached = cfGetCache_(CF_SCHEDULE_CACHE_KEY_);
  if (cached) return cached;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pageSettings = getPageSettings();
  const prefixes = settings_().prefixes;
  const sheetNames = prefixes.map(function(p) { return adminTabName_(p.prefix); });
  const batch = cfBatchReadTabs_(ss, sheetNames);
  const bundle = {
    settings: pageSettings,
    schedule: getScheduleData_(ss, batch)
  };
  cfPutCache_(CF_SCHEDULE_CACHE_KEY_, bundle);
  return bundle;
}

// ==========================================
// ORIGINAL DASHBOARD DATA FUNCTION
// ==========================================
function getCourseData() {
  const cached = cfGetCache_(CF_FORECAST_CACHE_KEY_);
  if (cached && Array.isArray(cached.courses)) return cached.courses;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return getCourseData_(ss, null);
}

function getCourseData_(ss, batch) {
  const data = (batch && batch['Current and Next Academic Year'])
    ? batch['Current and Next Academic Year']
    : (function() {
        const sheet = ss.getSheetByName("Current and Next Academic Year");
        return sheet ? sheet.getDataRange().getDisplayValues() : null;
      })();
  if (!data || !data.length) return [];

  const genEdMap = getGenEdMap_(ss, batch);
  const optionsMap = getOptionsMap_(ss, batch);
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(20, data.length); i++) {
    // Look for Quarter and Course (or Course #) to find the header row
    if (data[i].indexOf("Quarter") > -1 && (data[i].indexOf("Course #") > -1 || data[i].indexOf("Course") > -1)) {
      headerRowIdx = i;
      break;
    }
  }
  if (headerRowIdx === -1) return [];
  
  const headers = data[headerRowIdx].map(h => h.trim().toLowerCase());
  const courses =[];

  // The tab holds one block of columns per academic year, side by side
  // (current year in B:I, next year in L:S). Each block starts at a
  // "Quarter" header, so read every block, not only the first one.
  const blockStarts = [];
  headers.forEach((h, i) => { if (h === "quarter") blockStarts.push(i); });

  blockStarts.forEach((start, b) => {
    const end = b + 1 < blockStarts.length ? blockStarts[b + 1] : headers.length;
    const find = name => {
      const i = headers.indexOf(name, start);
      return (i > -1 && i < end) ? i : -1;
    };

    const idxQtr = start;
    const idxYr = find("year");
    const idxPre = find("prefix");
    // Check for "course #" or "course"
    const idxNum = find("course #") > -1 ? find("course #") : find("course");
    const idxTit = find("title");
    const idxInst = find("instructor");
    if (idxPre === -1 || idxNum === -1) return;

    for (let j = headerRowIdx + 1; j < data.length; j++) {
      const row = data[j];
      // The Sheets API leaves out empty cells at the end of a row, so a cell can be missing: read it as empty text.
      const cell = i => (i > -1 && row[i] != null) ? String(row[i]) : '';
      if (!cell(idxPre) && !cell(idxNum)) continue;

      let prefix = cell(idxPre).trim();
      let num = cell(idxNum).trim();
      // Skip placeholder rows (prefix only, no course number or title yet)
      if (!num && !cell(idxTit).trim()) continue;
      let courseID = `${prefix} ${num}`;

      let ref = genEdMap[courseID] || { codes: "", w: "FALSE", desc: "Description not found in catalog index." };
      let optData = optionsMap[courseID] ||[];

      courses.push({
        quarter: row[idxQtr],
        year: cell(idxYr),
        prefix: prefix,
        courseNum: num,
        title: cell(idxTit),
        instructor: cell(idxInst),
        genEd: ref.codes,
        description: ref.desc,
        options: optData
      });
    }
  });
  return courses;
}

function getGenEdMap_(ss, batch) {
  let data = batch && batch['Ref_GenEd'];
  if (!data) {
    const sheet = ss.getSheetByName("Ref_GenEd");
    if (!sheet) return {};
    data = sheet.getDataRange().getValues();
  }
  let map = {};
  for (let i = 1; i < data.length; i++) {
    map[data[i][0]] = { codes: data[i][1] || "", w: data[i][2] || "FALSE", desc: data[i][3] || "" };
  }
  return map;
}

function getOptionsMap_(ss, batch) {
  let data = batch && batch['Ref_Options'];
  if (!data) {
    const sheet = ss.getSheetByName("Ref_Options");
    if (!sheet) return {};
    data = sheet.getDataRange().getValues();
  }
  let map = {};
  for (let i = 1; i < data.length; i++) {
    let id = data[i][0];
    let optName = data[i][1];
    let isCore = data[i][2] === true || String(data[i][2] || '').toUpperCase() === 'TRUE';
    let isReqd = data[i][3] === true || String(data[i][3] || '').toUpperCase() === 'TRUE';
    let status = isCore ? "Core" : (isReqd ? "Reqd" : "Aprvd");
    if (!map[id]) map[id] = [];
    map[id].push({ name: optName, label: `${optName}-${status}`, isBold: (isCore || isReqd) });
  }
  return map;
}

// ==========================================
//  SCHEDULE DASHBOARD DATA FUNCTION
// (Renamed to getScheduleData to prevent conflicts)
// ==========================================

function getScheduleData() {
  const cached = cfGetCache_(CF_SCHEDULE_CACHE_KEY_);
  if (cached && Array.isArray(cached.schedule)) return cached.schedule;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return getScheduleData_(ss, null);
}

function getScheduleData_(ss, batch) {
  if (CF_DEBUG_LOG_) console.log("--- Starting getScheduleData() ---");

  // The forAdmin tabs to pull schedule data from: one per prefix on the Settings tab
  const prefixes = settings_().prefixes;
  const pMap = prefixMap_(prefixes);
  const sheetNames = prefixes.map(function(p) { return adminTabName_(p.prefix); });
  let cleanData = [];

  sheetNames.forEach(sheetName => {
    if (CF_DEBUG_LOG_) console.log(`Processing sheet: ${sheetName}`);
    let data = batch && batch[sheetName];
    if (!data) {
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        if (CF_DEBUG_LOG_) console.error(`WARNING: Sheet '${sheetName}' not found. Check spelling.`);
        return; // Skip to the next sheet
      }
      data = sheet.getDataRange().getDisplayValues();
    }
    if (CF_DEBUG_LOG_) console.log(`Read ${data.length} rows from ${sheetName}`);

    // Find the header row
    let headerRowIdx = -1;
    for (let i = 0; i < Math.min(20, data.length); i++) {
      let rowStr = data[i].map(c => String(c).trim().toLowerCase());
      if (rowStr.includes("quarter") && (rowStr.includes("course") || rowStr.includes("course #") || rowStr.includes("prefix"))) {
        headerRowIdx = i;
        break;
      }
    }

    if (headerRowIdx === -1) {
      if (CF_DEBUG_LOG_) console.error(`WARNING: Could not find header row (missing 'Quarter' or 'Course') in ${sheetName}.`);
      return;
    }

    if (CF_DEBUG_LOG_) console.log(`Found headers at row ${headerRowIdx + 1} in ${sheetName}`);
    const headers = data[headerRowIdx].map(h => String(h).trim().toLowerCase());
    const rows = data.slice(headerRowIdx + 1);

    const col = {
      quarter: headers.indexOf('quarter'),
      year: headers.indexOf('year'),
      prefix: headers.indexOf('prefix'),
      course: headers.indexOf('course') > -1 ? headers.indexOf('course') : headers.indexOf('course #'),
      title: headers.indexOf('title'),
      instructor: headers.indexOf('instructor'),
      mon: headers.indexOf('mon'),
      tue: headers.indexOf('tue'),
      wed: headers.indexOf('wed'),
      thu: headers.indexOf('thu'),
      fri: headers.indexOf('fri'),
      start: headers.indexOf('time start'),
      end: headers.indexOf('time end')
    };

    if (CF_DEBUG_LOG_) console.log(`Column mappings for ${sheetName}:`, col);

    let addedCount = 0;
    rows.forEach((row) => {
      // Skip if essential timing columns are totally missing
      if (col.start === -1 || col.end === -1) return;

      let startVal = row[col.start] ? String(row[col.start]).trim() : '';
      let endVal = row[col.end] ? String(row[col.end]).trim() : '';
      let courseVal = col.course > -1 && row[col.course] ? String(row[col.course]).trim() : '';

      // Fallback: If 'Prefix' column is missing/blank, guess it from the sheet name!
      let rawPrefix = col.prefix > -1 && row[col.prefix] ? String(row[col.prefix]).trim() : sheetName.replace('forAdmin', '');
      let prefixVal = pMap[rawPrefix.replace(/\s+/g, '').toUpperCase()] || rawPrefix;

      // Skip empty rows or classes without times
      if (!startVal || !endVal || !courseVal) return;

      // Extract course level safely (e.g. "208A" -> 200)
      let courseNum = parseInt(courseVal.replace(/\D/g, ''), 10) || 0;
      let level = Math.floor(courseNum / 100) * 100;

      let courseObj = {
        quarter: col.quarter > -1 && row[col.quarter] ? String(row[col.quarter]).trim() : '',
        year: col.year > -1 && row[col.year] ? String(row[col.year]).trim() : '',
        prefix: prefixVal,
        course: courseVal,
        fullCode: `${prefixVal} ${courseVal}`,
        title: col.title > -1 && row[col.title] ? String(row[col.title]).trim() : '',
        instructor: col.instructor > -1 && row[col.instructor] ? String(row[col.instructor]).trim() : '',
        level: level.toString(),
        days: [],
        start: startVal,
        end: endVal
      };

      // Safely check days
      if (col.mon > -1 && row[col.mon] && String(row[col.mon]).trim() !== '') courseObj.days.push('Mon');
      if (col.tue > -1 && row[col.tue] && String(row[col.tue]).trim() !== '') courseObj.days.push('Tue');
      if (col.wed > -1 && row[col.wed] && String(row[col.wed]).trim() !== '') courseObj.days.push('Wed');
      if (col.thu > -1 && row[col.thu] && String(row[col.thu]).trim() !== '') courseObj.days.push('Thu');
      if (col.fri > -1 && row[col.fri] && String(row[col.fri]).trim() !== '') courseObj.days.push('Fri');

      // Only add to dataset if it meets on at least one day
      if (courseObj.days.length > 0) {
        cleanData.push(courseObj);
        addedCount++;
      }
    });
    if (CF_DEBUG_LOG_) console.log(`Successfully extracted ${addedCount} courses from ${sheetName}`);
  });

  if (CF_DEBUG_LOG_) console.log(`--- Finished! Total courses sent to dashboard: ${cleanData.length} ---`);
  return cleanData;
}