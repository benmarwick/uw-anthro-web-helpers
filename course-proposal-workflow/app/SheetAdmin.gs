/**
 * SheetAdmin.gs — Spreadsheet access, initialization, menu, settings, locking,
 * sanitization, logging, and audit helpers for Course Proposal Workflow.
 */

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Anthro Curriculum')
      .addItem('Initialize / Repair Tabs', 'cpInitializeSpreadsheet')
      .addItem('Set / Update Gemini API Key (Private)', 'cpPromptSetGeminiApiKey')
      .addItem('Test Gemini Connection (Authorize)', 'cpTestGeminiConnection')
      .addSeparator()
      .addItem('Run Reminder Check Now', 'runCourseProposalReminders')
      .addItem('Create Daily Reminder Trigger (9 AM)', 'cpCreateDailyReminderTrigger')
      .addItem('Remove Reminder Triggers', 'cpRemoveReminderTriggers')
      .addToUi();
  } catch (_) {}
}

function cpGetSpreadsheet_() {
  var id = String((CP_CONFIG && CP_CONFIG.SPREADSHEET_ID) || '').trim();
  if (!id && typeof PropertiesService !== 'undefined') {
    try {
      id = String(PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID') || '').trim();
    } catch (_) {}
  }
  if (id) return SpreadsheetApp.openById(id);
  return SpreadsheetApp.getActiveSpreadsheet();
}

function cpSanitizeCell_(v) {
  if (v === null || v === undefined) return '';
  var s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) return "'" + s;
  return s;
}

function cpSafeHref_(url, opts) {
  var s = String(url == null ? '' : url).trim();
  if (!s || /[\u0000-\u001f\u007f\s"'<>]/.test(s)) return '';
  if (/^https:\/\//i.test(s)) return s;
  if (opts && opts.allowMailto && /^mailto:/i.test(s)) return s;
  return '';
}

function cpWithLock_(fn) {
  var lock = (typeof LockService !== 'undefined' && LockService.getScriptLock) ? LockService.getScriptLock() : null;
  if (lock) {
    if (!lock.tryLock(20000)) {
      throw new Error('Another curriculum update is currently in progress. Please wait a few seconds and try again.');
    }
  }
  try {
    return fn();
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

function cpInitializeSpreadsheet() {
  var ss = cpGetSpreadsheet_();
  var descriptions = {
    APP_URL: 'Deployed /exec web app URL for Course Proposal Workflow',
    ARCHIVE_FOLDER_ID: 'Google Drive folder ID where uploaded syllabi are archived privately',
    CHAIR_EMAIL: 'UW email of the Anthropology Curriculum Committee Chair',
    CHAIR_NAME: 'Display name of the Curriculum Committee Chair',
    COORD_ARCHY_EMAIL: 'UW email of the ARCHY Sub-Discipline Curriculum Coordinator',
    COORD_ARCHY_NAME: 'Display name of the ARCHY Coordinator',
    COORD_BIOA_EMAIL: 'UW email of the BIO A Sub-Discipline Curriculum Coordinator',
    COORD_BIOA_NAME: 'Display name of the BIO A Coordinator',
    COORD_ANTH_EMAIL: 'UW email of the ANTH (Sociocultural) Sub-Discipline Curriculum Coordinator',
    COORD_ANTH_NAME: 'Display name of the ANTH Coordinator',
    ADDITIONAL_ADMIN_EMAILS: 'Optional comma-separated @uw.edu staff emails with Committee Queue access',
    SYLLABUS_TEMPLATE_URL: 'Department Syllabus Template Google Doc URL',
    PRIVACY_URL: 'Privacy and access notice URL linked from footers and emails',
    SAFE_MODE: 'TRUE redirects all emails to CHAIR_EMAIL for safe testing; FALSE sends live emails',
    REMIND_COORD_DAYS: 'Days waiting in Sub-Discipline Review before gentle reminder (0 disables)',
    REMIND_INSTRUCTOR_DAYS: 'Days waiting in Revisions Requested before gentle reminder (0 disables)',
    REMIND_CHAIR_DAYS: 'Days waiting in Chair Review before gentle reminder (0 disables)',
    MAX_REMINDERS: 'Maximum automatic reminders per stage',
    LOG_RETENTION_DAYS: 'Days to retain operational Logs entries before auto-pruning'
  };

  Object.keys(CP_SCHEMAS).forEach(function (tabName) {
    var headers = CP_SCHEMAS[tabName];
    var sh = ss.getSheetByName(tabName);
    if (!sh) sh = ss.insertSheet(tabName);
    if (sh.getLastRow() === 0) {
      sh.appendRow(headers);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, headers.length)
        .setBackground('#1F4E5F')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold');
    } else {
      var existing = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h || '').trim(); });
      headers.forEach(function (h) {
        if (existing.indexOf(h) === -1) {
          existing.push(h);
          sh.getRange(1, existing.length).setValue(h).setBackground('#1F4E5F').setFontColor('#FFFFFF').setFontWeight('bold');
        }
      });
    }
  });

  // Seed missing Settings keys without overwriting existing values
  var settingsSh = ss.getSheetByName(CP_CONFIG.TABS.SETTINGS);
  var existingKeys = {};
  if (settingsSh.getLastRow() >= 2) {
    settingsSh.getRange(2, 1, settingsSh.getLastRow() - 1, 1).getValues().forEach(function (r) {
      var k = String(r[0] || '').trim();
      if (k) existingKeys[k] = true;
    });
  }
  Object.keys(CP_CONFIG.DEFAULT_SETTINGS).forEach(function (k) {
    if (!existingKeys[k]) {
      settingsSh.appendRow([k, CP_CONFIG.DEFAULT_SETTINGS[k], descriptions[k] || '']);
    }
  });

  // Remove empty default Sheet1 if present
  try {
    var defSh = ss.getSheetByName('Sheet1');
    if (defSh && defSh.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(defSh);
    }
  } catch (_) {}

  // Ensure private syllabus archive folder exists in Drive
  var folderId = '';
  try {
    folderId = cpEnsureArchiveFolder_(cpGetSettings_());
  } catch (_) {}

  return { ok: true, tabs: Object.keys(CP_SCHEMAS), archiveFolderId: folderId };
}

function cpEnsureArchiveFolder_(settings) {
  var existingId = String((settings && settings.ARCHIVE_FOLDER_ID) || CP_CONFIG.ARCHIVE_FOLDER_ID || '').trim();
  if (existingId) return existingId;
  if (typeof DriveApp === 'undefined' || !DriveApp.getFoldersByName) return '';
  var folderName = 'UW Anthro Course Proposal Syllabi (Private)';
  var it = DriveApp.getFoldersByName(folderName);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(folderName);
  try { folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (_) {}
  var id = folder.getId();
  try { cpUpsertSettings_({ ARCHIVE_FOLDER_ID: id }); } catch (_) {}
  return id;
}

function cpGetTab_(tabName) {
  var ss = cpGetSpreadsheet_();
  var sh = ss.getSheetByName(tabName);
  if (!sh) {
    cpInitializeSpreadsheet();
    sh = ss.getSheetByName(tabName);
  }
  return sh;
}

function cpReadTabObjects_(tabName) {
  var sh = cpGetTab_(tabName);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getDataRange().getValues();
  var hdr = vals.shift().map(function (h) { return String(h || '').trim(); });
  return vals.map(function (row, idx) {
    var obj = { _rowNumber: idx + 2 };
    hdr.forEach(function (h, i) {
      if (h) obj[h] = row[i] === null || row[i] === undefined ? '' : row[i];
    });
    return obj;
  });
}

function cpAppendTabObject_(tabName, obj) {
  var sh = cpGetTab_(tabName);
  var hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h || '').trim(); });
  var row = hdr.map(function (h) {
    var v = obj && Object.prototype.hasOwnProperty.call(obj, h) ? obj[h] : '';
    if (/_JSON$/i.test(h)) return v === null || v === undefined ? '' : String(v);
    return cpSanitizeCell_(v);
  });
  sh.appendRow(row);
  return sh.getLastRow();
}

function cpUpdateTabRowByKey_(tabName, keyCol, keyVal, updates) {
  var sh = cpGetTab_(tabName);
  if (!sh || sh.getLastRow() < 2) return false;
  var vals = sh.getDataRange().getValues();
  var hdr = vals[0].map(function (h) { return String(h || '').trim(); });
  var keyIdx = hdr.indexOf(keyCol);
  if (keyIdx === -1) return false;
  var target = String(keyVal || '').trim();
  for (var r = 1; r < vals.length; r++) {
    if (String(vals[r][keyIdx] || '').trim() === target) {
      var rowNum = r + 1;
      var newRow = vals[r].slice();
      Object.keys(updates || {}).forEach(function (colName) {
        var cIdx = hdr.indexOf(colName);
        if (cIdx !== -1) {
          var val = updates[colName];
          newRow[cIdx] = /_JSON$/i.test(colName)
            ? (val === null || val === undefined ? '' : String(val))
            : cpSanitizeCell_(val);
        }
      });
      sh.getRange(rowNum, 1, 1, hdr.length).setValues([newRow]);
      return true;
    }
  }
  return false;
}

function cpDeleteTabRowsByKey_(tabName, keyCol, keyVal) {
  var sh = cpGetTab_(tabName);
  if (!sh || sh.getLastRow() < 2) return 0;
  var vals = sh.getDataRange().getValues();
  var hdr = vals[0].map(function (h) { return String(h || '').trim(); });
  var keyIdx = hdr.indexOf(keyCol);
  if (keyIdx === -1) return 0;
  var target = String(keyVal || '').trim();
  if (!target) return 0;
  var deleted = 0;
  for (var r = vals.length - 1; r >= 1; r--) {
    if (String(vals[r][keyIdx] || '').trim() === target) {
      sh.deleteRow(r + 1);
      deleted++;
    }
  }
  return deleted;
}

function cpGetSettings_() {
  var out = Object.assign({}, CP_CONFIG.DEFAULT_SETTINGS);
  try {
    var rows = cpReadTabObjects_(CP_CONFIG.TABS.SETTINGS);
    rows.forEach(function (r) {
      var k = String(r.Key || '').trim();
      if (k) out[k] = String(r.Value == null ? '' : r.Value).trim();
    });
  } catch (_) {}
  if (!out.APP_URL && CP_CONFIG.APP_URL) out.APP_URL = CP_CONFIG.APP_URL;
  if (!out.APP_URL && typeof ScriptApp !== 'undefined' && ScriptApp.getService) {
    try {
      var svcUrl = ScriptApp.getService().getUrl();
      if (svcUrl && /\/exec$/i.test(svcUrl)) out.APP_URL = svcUrl;
    } catch (_) {}
  }
  if (out.APP_URL && /^https:\/\/script\.google\.com\/macros\/s\//i.test(out.APP_URL)) {
    out.APP_URL = out.APP_URL.replace(/^https:\/\/script\.google\.com\/macros\/s\//i, 'https://script.google.com/a/macros/uw.edu/s/');
  }
  if (!out.ARCHIVE_FOLDER_ID && CP_CONFIG.ARCHIVE_FOLDER_ID) out.ARCHIVE_FOLDER_ID = CP_CONFIG.ARCHIVE_FOLDER_ID;
  return out;
}

function cpUpsertSettings_(updates) {
  var sh = cpGetTab_(CP_CONFIG.TABS.SETTINGS);
  var vals = sh.getDataRange().getValues();
  var rowByKey = {};
  for (var r = 1; r < vals.length; r++) {
    var k = String(vals[r][0] || '').trim();
    if (k) rowByKey[k] = r + 1;
  }
  Object.keys(updates || {}).forEach(function (k) {
    var cleanVal = cpSanitizeCell_(String(updates[k] == null ? '' : updates[k]).trim());
    if (rowByKey[k]) {
      sh.getRange(rowByKey[k], 2).setValue(cleanVal);
    } else {
      sh.appendRow([k, cleanVal, '']);
    }
  });
  return cpGetSettings_();
}

function cpLog_(level, location, message, details) {
  try {
    cpAppendTabObject_(CP_CONFIG.TABS.LOGS, {
      Timestamp: new Date().toISOString(),
      Level: String(level || 'INFO'),
      Location: String(location || ''),
      Message: String(message || ''),
      Details_JSON: details ? JSON.stringify(details) : ''
    });
  } catch (_) {}
}

function cpAudit_(actorEmail, action, proposalId, beforeStatus, afterStatus, details) {
  try {
    cpAppendTabObject_(CP_CONFIG.TABS.AUDIT_LOG, {
      Timestamp: new Date().toISOString(),
      Actor_Email: String(actorEmail || ''),
      Action: String(action || ''),
      Proposal_ID: String(proposalId || ''),
      Before_Status: String(beforeStatus || ''),
      After_Status: String(afterStatus || ''),
      Details_JSON: details ? JSON.stringify(details) : ''
    });
  } catch (_) {}
}

function cpPruneOldLogs_(retentionDays) {
  var days = Math.max(7, Number(retentionDays || 90));
  var cutoff = Date.now() - days * 86400000;
  try {
    var sh = cpGetTab_(CP_CONFIG.TABS.LOGS);
    if (!sh || sh.getLastRow() < 2) return 0;
    var vals = sh.getDataRange().getValues();
    var kept = [vals[0]];
    var removed = 0;
    for (var r = 1; r < vals.length; r++) {
      var ts = Date.parse(String(vals[r][0] || ''));
      if (!isNaN(ts) && ts < cutoff) removed++;
      else kept.push(vals[r]);
    }
    if (removed > 0) {
      sh.clearContents();
      sh.getRange(1, 1, kept.length, kept[0].length).setValues(kept);
    }
    return removed;
  } catch (_) {
    return 0;
  }
}

function cpGetActiveEmail_() {
  try {
    return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  } catch (_) {
    return '';
  }
}

function cpAssertUwUser_() {
  var email = cpGetActiveEmail_();
  if (!email || !/^[a-z0-9._%+-]+@uw\.edu$/i.test(email)) {
    throw new Error('Please sign in with your @uw.edu Google account to use the UW Anthropology Course Proposal portal.');
  }
  return email;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cpSanitizeCell_: cpSanitizeCell_,
    cpSafeHref_: cpSafeHref_
  };
}
