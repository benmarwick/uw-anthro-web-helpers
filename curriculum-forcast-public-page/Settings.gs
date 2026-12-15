/**
 * Settings: every department-specific value, read from the "Settings" tab.
 *
 * The tab is laid out in blocks. A cell in column A such as [Prefixes] starts a block;
 * the rows below it, up to the next block, belong to it. Table blocks ([Prefixes],
 * [Major options], [Planner editors]) have a row of column headings first. See writeSettingsTab_ for the layout.
 *
 * Without a Settings tab, settings_() returns the neutral values below (no department,
 * prefixes or options). Forecast setup > Set up or change settings writes the tab.
 */

const SETTINGS_TAB = 'Settings';

const DEFAULT_SETTINGS_ = {
  department: '',
  subtitle: 'Future listings are tentative and subject to change at any time.',
  contactEmail: '',
  prefixes: [],
  options: [],
  genEd: ['NSc', 'SSc', 'A&H', 'DIV'],
  // Rooms that are not general-assignment classrooms (UW Anthropology's own: confirmed December 2026). Sections in them are
  // exempt from the Learning Spaces Policy's block schedule, day patterns and hour distribution. A bare building code
  // (for example BRK) covers every room in that building.
  exemptRooms: ['DEN 313', 'DEN 403', 'DEN 410'],
  phrases: {
    // A list students choose from counts as Reqd (Ben, 13 December 2026): the ASc and IA core lists, and MAGH's
    // "ANTH 215 OR ANTH 302", which sits under the heading "Medical Anthropology & Global Health Option Courses".
    core: ['Core Coursework', 'Core Requirements', 'Required Coursework', 'Required Core'],
    reqd: ['Specific Courses Required', 'Choose one', 'Select from', 'one of the following', 'Choose from',
           'Students are required to take two of the courses', 'ASc core list', 'credits from approved IA core list',
           'Global Health Option Courses'],
    aprvd: ['Approved Electives', 'Elective Courses', 'approved elective list', 'department-approved list',
            '15 credits from the department approved elective list', '15 credits from the following',
            'credits from the department approved list']
  },
  planningTemplateId: '1Fx3asQB6QjXnjsz0nxGQvF_23SsN_EM66icjySsCxDA',
  webAppUrl: '',
  // Who may change courses in the course planner (course-planner/PLAN.md, step 4): { email, sheets }, where sheets lists
  // prefixes and an empty list means every planning sheet. Anyone at UW may view the planner (Ben, 13 December 2026).
  plannerEditors: []
};

let settingsCache_ = null;

/* The settings for this spreadsheet, read once per run. */
function settings_() {
  if (settingsCache_) return settingsCache_;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SETTINGS_TAB);
  settingsCache_ = sh ? parseSettingsRows_(sh.getDataRange().getDisplayValues()) : JSON.parse(JSON.stringify(DEFAULT_SETTINGS_));
  return settingsCache_;
}

/* Reads the Settings tab's rows (display values) into a settings object. Missing values fall back to the defaults. */
function parseSettingsRows_(rows) {
  const d = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_));
  const out = { department: '', subtitle: '', contactEmail: '', prefixes: [], options: [], genEd: d.genEd, exemptRooms: d.exemptRooms, phrases: d.phrases,
                planningTemplateId: d.planningTemplateId, webAppUrl: '', plannerEditors: [] };
  let section = '', headingSkipped = false;
  const lines = function(t) { return String(t || '').split(/\r?\n/).map(function(x) { return x.trim(); }).filter(String); };
  rows.forEach(function(r) {
    const a = String(r[0] || '').trim(), b = String(r[1] || '').trim(), c = String(r[2] || '').trim();
    const m = a.match(/^\[(.+)\]$/);
    if (m) { section = m[1].trim().toLowerCase(); headingSkipped = false; return; }
    if (!a) return;
    if (section === 'prefixes' || section === 'major options' || section === 'planner editors') {
      if (!headingSkipped) { headingSkipped = true; return; }
      if (section === 'prefixes') out.prefixes.push({ prefix: a.replace(/\s+/g, ' '), sheetId: b, catalogUrl: c });
      else if (section === 'major options') out.options.push({ code: a, url: b });
      else if (a.indexOf('@') > 0) out.plannerEditors.push(plannerEditorRow_(a, b));
      return;
    }
    const key = a.toLowerCase();
    if (section === 'department') {
      if (key === 'department name') out.department = b;
      else if (key === 'page subtitle') out.subtitle = b;
      else if (key === 'contact email') out.contactEmail = b;
    } else if (section === 'gen ed codes' && key === 'codes') {
      out.genEd = b.split(',').map(function(x) { return x.trim(); }).filter(String);
    } else if (section === 'non-general-assignment rooms' && key === 'rooms') {
      out.exemptRooms = b.split(',').map(function(x) { return x.trim().toUpperCase().replace(/\s+/g, ' '); }).filter(String);
    } else if (section === 'option-page phrases') {
      const list = lines(r[1]);
      if (key === 'core' && list.length) out.phrases.core = list;
      else if (key === 'required' && list.length) out.phrases.reqd = list;
      else if (key === 'approved' && list.length) out.phrases.aprvd = list;
    } else if (section === 'planning template' && key === 'file id' && b) {
      out.planningTemplateId = b;
    } else if (section === 'web app' && key === 'address') {
      out.webAppUrl = b;
    }
  });
  return out;
}

/* The rows of a Settings tab for a settings object (the inverse of parseSettingsRows_). */
function settingsRows_(s) {
  const rows = [
    ['Settings', 'Every department-specific value. The scripts read this tab; edit it here.', ''],
    ['', '', ''],
    ['[Department]', '', ''],
    ['Department name', s.department, ''],
    ['Page subtitle', s.subtitle, ''],
    ['Contact email', s.contactEmail, ''],
    ['', '', ''],
    ['[Prefixes]', '', ''],
    ['Prefix', 'Planning sheet ID', 'Catalog page']
  ];
  s.prefixes.forEach(function(p) { rows.push([p.prefix, p.sheetId || '', p.catalogUrl || '']); });
  rows.push(['', '', ''], ['[Major options]', '', ''], ['Code', 'Page', '']);
  s.options.forEach(function(o) { rows.push([o.code, o.url, '']); });
  rows.push(['', '', ''], ['[Gen Ed codes]', '', ''], ['Codes', s.genEd.join(', '), '']);
  rows.push(['', '', ''], ['[Non-general-assignment rooms]', '', ''], ['Rooms', (s.exemptRooms || []).join(', '), '']);
  rows.push(['', '', ''], ['[Option-page phrases]', '', ''],
            ['Core', s.phrases.core.join('\n'), ''], ['Required', s.phrases.reqd.join('\n'), ''], ['Approved', s.phrases.aprvd.join('\n'), '']);
  rows.push(['', '', ''], ['[Planning template]', '', ''], ['File ID', s.planningTemplateId, '']);
  rows.push(['', '', ''], ['[Web app]', '', ''], ['Address', s.webAppUrl, '']);
  rows.push(['', '', ''], ['[Planner editors]', '', ''], ['Email', 'Sheets they may change (prefixes, or All)', '']);
  (s.plannerEditors || []).forEach(function(r) { rows.push([r.email, r.sheets.length ? r.sheets.join(', ') : 'All', '']); });
  return rows;
}

/* One [Planner editors] row: the email in lower case, and its prefixes in capitals with single spaces; blank or All means
   every planning sheet, kept as an empty list. */
function plannerEditorRow_(email, sheets) {
  const list = String(sheets || '').split(',').map(function(x) { return x.trim().toUpperCase().replace(/\s+/g, ' '); }).filter(String);
  return { email: String(email || '').trim().toLowerCase(), sheets: list.indexOf('ALL') > -1 ? [] : list };
}

/* Creates or replaces the Settings tab with the given settings (used by setup and by the live cutover). */
function writeSettingsTab_(ss, s) {
  const sh = ss.getSheetByName(SETTINGS_TAB) || ss.insertSheet(SETTINGS_TAB, 0);
  sh.clear();
  const rows = settingsRows_(s);
  sh.getRange(1, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
  sh.getRange(1, 1).setFontWeight('bold');
  rows.forEach(function(r, i) { if (/^\[.+\]$/.test(r[0])) sh.getRange(i + 1, 1).setFontWeight('bold'); });
  sh.setColumnWidth(1, 170); sh.setColumnWidth(2, 420); sh.setColumnWidth(3, 380);
  sh.getRange(1, 1, rows.length, 3).setVerticalAlignment('top').setWrap(true);
  settingsCache_ = null;
  if (typeof clearForecastCache_ === 'function') clearForecastCache_();
  return sh;
}

/* Prefix helpers: the prefix as written, keyed by the prefix with spaces removed (BIOA -> BIO A). */
function prefixMap_(prefixes) {
  const m = {};
  prefixes.forEach(function(p) { m[String(p.prefix || p).replace(/\s+/g, '').toUpperCase()] = String(p.prefix || p); });
  return m;
}
function canonicalPrefix_(raw, prefixes) {
  const t = String(raw || '').trim();
  return prefixMap_(prefixes)[t.replace(/\s+/g, '').toUpperCase()] || t;
}
/*
 * Planning-tab columns (0-based), from 2026-27 on: A Sort, B Quarter, C Year, D Prefix, E Course #, F Section, G Credits,
 * H Title, I Instructor, J Joint/Withered, K # TAs, L # Readers, M Enrollment, N to R Mon to Fri, S Time start, T Time end.
 * Rooms and other staff columns follow from U. Older tabs have no # Readers column (Enrollment in L, times in R and S).
 */
const PLAN_COLS_ = { sort: 0, quarter: 1, year: 2, prefix: 3, course: 4, section: 5, credits: 6, title: 7, instructor: 8, joint: 9,
  tas: 10, readers: 11, enroll: 12, mon: 13, tue: 14, wed: 15, thu: 16, fri: 17, start: 18, end: 19 };
const PLAN_WIDTH_ = 20;   // A to T
const READERS_FROM_YEAR_ = 2026;   // tabs from 2026-27 on have the # Readers column

/* True when a planning tab's row 1 (an array of headings) has # Readers in column L. */
function hasReadersColumn_(headings) { return /reader/i.test(String((headings || [])[PLAN_COLS_.readers] || '')); }

/* The message for a tab without the # Readers column. */
function noReadersColumnMessage_(label, tab) {
  return label + ' ' + tab + ': column L is not # Readers. Run Admin Tools > Add # Readers column first.';
}

/* forAdmin tab name for a prefix: forAdmin plus the prefix without spaces. */
function adminTabName_(prefix) { return 'forAdmin' + String(prefix).replace(/\s+/g, ''); }
/* A pattern matching any configured prefix followed by a course number, allowing optional spaces inside a prefix. */
function prefixCoursePattern_(prefixes) {
  const alts = (prefixes || []).map(function(p) {
    return String(p && p.prefix !== undefined ? p.prefix : p || '').trim();
  }).filter(Boolean).map(function(p) {
    return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s?');
  });
  if (!alts.length) return /(?!)/g;
  return new RegExp('\\b(' + alts.join('|') + ')\\s*(\\d{3})(?!\\d)\\b', 'gi');
}
/* A case-insensitive pattern matching any of the phrases. */
function phrasePattern_(list) {
  const clean = (list || []).map(function(x) { return String(x || '').trim(); }).filter(Boolean);
  if (!clean.length) return /(?!)/i;
  return new RegExp(clean.map(function(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), 'i');
}

/* Every function that changes something, or shows sheet IDs, calls this first.
   The web pages run as the owner, and a visitor can call any function whose name does not end in _ from the
   browser console. Allowed: a person running it directly (a menu, the setup form, the script editor), where the
   active user and the user the script runs as are the same person; and the monthly trigger, recognised by its ID. */
function requireDirectRun_(e, handlerName) {
  const active = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const runsAs = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (active && active === runsAs) return;
  const triggerId = e && e.triggerUid ? String(e.triggerUid) : '';
  const isOurTrigger = triggerId && ScriptApp.getProjectTriggers().some(function(t) {
    if (t.getUniqueId() !== triggerId) return false;
    if (handlerName && typeof t.getHandlerFunction === 'function' && t.getHandlerFunction() !== handlerName) return false;
    return true;
  });
  if (isOurTrigger) return;
  throw new Error('This can only be run from the forecast spreadsheet (its menus or the script editor).');
}

/* Wave AW Part 1 (SEC-06): Allow only https:// URLs without control chars or quotes. */
function safeForecastUrl_(url) {
  const s = String(url == null ? '' : url).trim();
  if (!s || /[\u0000-\u001f\u007f\s"'<>]/.test(s)) return '';
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : '';
}

/* Each major option's page from the Settings tab, by code, for the public page and the planner: only https:// addresses. */
function optionLinks_(s) {
  const optionLinks = {};
  s.options.forEach(function(o) {
    const safeOpt = safeForecastUrl_(o.url);
    if (safeOpt) optionLinks[o.code] = safeOpt;
  });
  return optionLinks;
}

/* Each prefix's UW catalog page from the Settings tab, by prefix, for the public page and the planner: only https://
   addresses. */
function catalogLinks_(s) {
  const catalogLinks = {};
  s.prefixes.forEach(function(p) {
    const safeCat = safeForecastUrl_(p.catalogUrl);
    if (safeCat) catalogLinks[p.prefix] = safeCat;
  });
  return catalogLinks;
}

/* For the web pages: the values they show. No sheet IDs. optionOrder lists optionLinks' codes in the Settings tab's
   order: an object's keys can come back in another order when google.script.run returns it (seen 14 December 2026),
   and a list keeps its order. */
function getPageSettings() {
  const s = settings_();
  const optionLinks = optionLinks_(s);
  return { department: s.department, subtitle: s.subtitle, prefixes: s.prefixes.map(function(p) { return p.prefix; }),
           catalogLinks: catalogLinks_(s), optionLinks: optionLinks, optionOrder: Object.keys(optionLinks), genEd: s.genEd };
}
