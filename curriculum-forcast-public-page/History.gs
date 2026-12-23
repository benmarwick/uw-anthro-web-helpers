/**
 * The Time Schedule history (course-planner/PLAN.md, step 3, second pull request): for each course and each finished
 * Autumn, Winter and Spring quarter, its lecture sections, students enrolled and limit, in two tabs of the forecast
 * spreadsheet. The rules S1, S4 and S5 read it (settings.history in Rules.gs), and the planner's card details will.
 *
 * Older quarters' Time Schedule pages are public, and this script reads them itself: from the dialog (Admin Tools >
 * Course history) and on the monthly update. The recent ones need a UW NetID, so for those the dialog asks the Time
 * Schedule Sections bookmarklet (bookmarklet-time-schedule-sections.js), which runs in the person's own signed-in tab.
 * Only finished quarters are read, so a count does not change later and each quarter is read once. No instructor name
 * is kept: the dialog drops them before it sends anything here.
 */
const HISTORY_TAB_ = 'Course history';
const HISTORY_HEADINGS_ = ['Quarter', 'Course ID', 'Lecture sections', 'Enrolled', 'Limit'];
const HISTORY_READS_TAB_ = 'History reads';
const HISTORY_READS_HEADINGS_ = ['Quarter', 'Prefix', 'Read on', 'Courses'];
const HISTORY_BASE_ = 'https://www.washington.edu/students/timeschd/';

/* How long one run reads pages before it stops and reports what is left; Apps Script ends a run after 6 minutes. */
const HISTORY_BUDGET_MS_ = 210000;

/* Admin Tools > Course history. */
function openHistoryDialog() {
  requireDirectRun_();
  SpreadsheetApp.getUi().showModelessDialog(HtmlService.createHtmlOutputFromFile('HistoryDialog').setWidth(560).setHeight(540), 'Course history from the Time Schedule');
}

/* What the dialog shows: { total, done, missing: [{ quarter, label, prefixes }] }, oldest quarter first. */
function getHistoryState() {
  requireDirectRun_();
  return historyState_(SpreadsheetApp.getActiveSpreadsheet(), historyToday_());
}

/* The dialog's first button: reads the public quarters. Returns updateHistory_'s reply and the new state. */
function readPublicHistory() {
  requireDirectRun_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const out = updateHistory_(ss, historyToday_(), HISTORY_BUDGET_MS_);
  out.state = historyState_(ss, historyToday_());
  return out;
}

/*
 * One quarter from the bookmarklet, by way of the dialog: { quarter, sections: [{ curric, number, section, enrolled,
 * limit }] }. Only a quarter and prefix still missing is saved. Returns { read: [prefix], problems, state }.
 */
function saveBookmarkletHistory(payload) {
  requireDirectRun_();
  const ss = SpreadsheetApp.getActiveSpreadsheet(), today = historyToday_();
  const p = payload && typeof payload === 'object' ? payload : {};
  const want = historyState_(ss, today).missing.filter(function(m) { return m.quarter === p.quarter; })[0];
  if (!want) throw new Error('That quarter is not one the course history still needs.');
  if (!Array.isArray(p.sections) || p.sections.length > 5000) throw new Error('The bookmarklet sent no list of sections.');
  const found = historyFound_(p.sections, want.quarter, want.prefixes);
  saveHistory_(ss, want.quarter, found.parts, today);
  return { read: found.parts.map(function(x) { return x.prefix; }), problems: found.problems, state: historyState_(ss, today) };
}

function historyToday_() { return Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'); }

/*
 * The quarters the rules look back to and that have finished by today ('yyyy-MM-dd'), oldest first: from the Autumn
 * seven years before the earliest Dashboard year (S4 and S5 look at eight academic years ending with the plan year). A
 * quarter counts as finished from the first of the month after it ends: Autumn on 1 January, Winter on 1 April and
 * Spring on 1 July, so the monthly update of that day reads it.
 */
function historyQuarters_(years, today) {
  const y0s = (years || []).map(function(y) { return Number(String(y).slice(0, 4)); }).filter(function(y) { return y > 2000; });
  if (!y0s.length) return [];
  const out = [];
  for (let y0 = Math.min.apply(null, y0s) - 7; y0 <= Number(today.slice(0, 4)); y0++) {
    [['AUT', y0, (y0 + 1) + '-01-01'], ['WIN', y0 + 1, (y0 + 1) + '-04-01'], ['SPR', y0 + 1, (y0 + 1) + '-07-01']].forEach(function(q) {
      if (q[2] <= today) out.push(q[0] + q[1]);
    });
  }
  return out;
}

function historyLabel_(q) { return { AUT: 'Autumn ', WIN: 'Winter ', SPR: 'Spring ' }[q.slice(0, 3)] + q.slice(3); }

/* "BIO A", "bio a" and "BIOA" alike. */
function historyKey_(prefix) { return String(prefix == null ? '' : prefix).replace(/\s+/g, '').toUpperCase(); }

function historyState_(ss, today) {
  const prefixes = settings_().prefixes.map(function(p) { return p.prefix; });
  const quarters = historyQuarters_(planningSources_(ss).years, today);
  const read = {};
  historyTabRows_(ss, HISTORY_READS_TAB_, HISTORY_READS_HEADINGS_).forEach(function(r) { read[historyKey_(r[0]) + '|' + historyKey_(r[1])] = true; });
  const missing = quarters.map(function(q) {
    return { quarter: q, label: historyLabel_(q), prefixes: prefixes.filter(function(p) { return !read[q + '|' + historyKey_(p)]; }) };
  }).filter(function(m) { return m.prefixes.length; });
  return { total: quarters.length, done: quarters.length - missing.length, missing: missing };
}

/*
 * Reads every missing quarter whose pages are public, oldest first, and saves each quarter as it is read. Returns
 * { read: [label], signIn: [label] (quarters behind the UW sign-in), problems: [text], more: true when time ran out }.
 */
function updateHistory_(ss, today, budgetMs) {
  const started = Date.now();
  const out = { read: [], signIn: [], problems: [], more: false };
  const missing = historyState_(ss, today).missing;
  for (let i = 0; i < missing.length; i++) {
    if (Date.now() - started > budgetMs) { out.more = true; break; }
    const m = missing[i];
    try {
      const index = historyPage_(HISTORY_BASE_ + m.quarter + '/');
      if (index === null) { out.signIn.push(m.label); continue; }
      const files = parseTimeScheduleIndex_(index);
      let sections = [];
      const listed = m.prefixes.filter(function(p) {
        if (files[historyKey_(p)]) return true;
        out.problems.push(m.label + ': ' + p + ' is not on the Time Schedule\u2019s list of departments.');
        return false;
      });
      let closed = false;
      listed.forEach(function(p) {
        const page = closed ? null : historyPage_(HISTORY_BASE_ + m.quarter + '/' + files[historyKey_(p)]);
        if (page === null) closed = true; else sections = sections.concat(parseTimeSchedule_(page));
      });
      if (closed) { out.signIn.push(m.label); continue; }
      const found = historyFound_(sections, m.quarter, listed);
      saveHistory_(ss, m.quarter, found.parts, today);
      if (found.parts.length) out.read.push(m.label);
      out.problems = out.problems.concat(found.problems);
    } catch (e) {
      out.problems.push(m.label + ' could not be read (' + ((e && e.message) || e) + ')');
    }
  }
  return out;
}

/* A Time Schedule page's HTML, or null when UW answers with its sign-in page (which comes with status 200). */
function historyPage_(url) {
  if (!cfIsAllowedFetchUrl_(url)) throw new Error('not a washington.edu address');
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const code = res.getResponseCode(), html = res.getContentText();
  if (code === 401 || code === 403 || /<title>[^<]*(?:Shibboleth|UW NetID sign-in)/i.test(html)) return null;
  if (code !== 200) throw new Error('the page answered with status ' + code);
  return html;
}

/* The page as text, as the bookmarklet reads it (pageText and decode there). */
function timeScheduleText_(html) {
  return String(html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/tr>/gi, '\n').replace(/<\/table>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

/* A quarter's list of departments: { ANTH: 'anthro.html', BIOA: 'bioanth.html' }. */
function parseTimeScheduleIndex_(html) {
  const map = {}, re = /<a href="([a-z0-9_\-]+\.html)">([^<]*)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const c = timeScheduleText_(m[2]).replace(/\s+/g, ' ').trim().match(/\(([A-Z][A-Z& ]*)\)\s*$/);
    if (c && !map[historyKey_(c[1])]) map[historyKey_(c[1])] = m[1];
  }
  return map;
}

/* Every section row on one department page: { curric, number, section, enrolled, limit }. The two patterns are those of
   parseSections in bookmarklet-time-schedule-sections.js; tests/run.js checks that both read the same pages alike. */
function parseTimeSchedule_(html) {
  const out = [];
  let course = null;
  timeScheduleText_(html).split('\n').forEach(function(raw) {
    const line = raw.replace(/\s+$/, '');
    const h = line.match(/^([A-Z][A-Z&]*(?: [A-Z&]+)?)\s+(\d{3})\s+(\S.*)$/);
    if (h) { course = { curric: h[1].trim(), number: h[2] }; return; }
    const r = line.match(/^\s*((?:Restr|IS)\s+)*>?\s*(\d{4,5})\s+([A-Z][A-Z0-9]{0,2})\s+(\S+)\s*(.*)$/);
    if (!r || !course) return;
    const em = r[5].match(/(\d+)\s*\/\s*(\d+)E?/);
    out.push({ curric: course.curric, number: course.number, section: r[3], enrolled: em ? Number(em[1]) : null, limit: em ? Number(em[2]) : null });
  });
  return out;
}

/*
 * One quarter's sections as store rows, for each prefix asked for: { parts: [{ prefix, rows }], problems }. A lecture
 * section has a one-letter ID, as Time Schedule Viz counts them. A prefix with no lecture section, or with a count that
 * is missing or not a whole number, is a problem and gives no part, so the rules go on treating it as not read.
 */
function historyFound_(sections, quarter, prefixes) {
  const out = { parts: [], problems: [] };
  const whole = function(n) { return typeof n === 'number' && n >= 0 && n < 100000 && Math.floor(n) === n; };
  prefixes.forEach(function(prefix) {
    const mine = sections.filter(function(s) {
      return s && historyKey_(s.curric) === historyKey_(prefix) && /^[A-Z]$/.test(String(s.section)) && /^\d{3}$/.test(String(s.number));
    });
    if (!mine.length) { out.problems.push(historyLabel_(quarter) + ': no ' + prefix + ' lecture sections were found, so it was not saved.'); return; }
    if (!mine.every(function(s) { return whole(s.enrolled) && whole(s.limit); })) {
      out.problems.push(historyLabel_(quarter) + ': some ' + prefix + ' sections have no enrollment, so it was not saved.');
      return;
    }
    const by = {};
    mine.forEach(function(s) {
      const id = prefix + ' ' + s.number, r = by[id] || (by[id] = [quarter, id, 0, 0, 0]);
      r[2]++;
      r[3] += s.enrolled;
      r[4] += s.limit;
    });
    out.parts.push({ prefix: prefix, rows: Object.keys(by).sort().map(function(id) { return by[id]; }) });
  });
  return out;
}

/* A store tab's rows below its headings, or [] when there is no such tab or it is empty. A tab with other headings is
   not ours to read or write over. */
function historyTabRows_(ss, name, headings) {
  const sheet = ss.getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 1) return [];
  const rows = sheet.getRange(1, 1, sheet.getLastRow(), headings.length).getValues();
  if (rows[0].map(String).join('|') !== headings.join('|')) throw new Error('The ' + name + ' tab does not have the headings ' + headings.join(', ') + ', so it was not used.');
  return rows.slice(1).filter(function(r) { return String(r[0]) !== ''; });
}

/*
 * Saves one quarter's parts, in place of any rows it already has for them. The courses are written before the record that
 * the quarter was read: if a write fails between them, the quarter still counts as not read and is read again.
 */
function saveHistory_(ss, quarter, parts, today) {
  if (!parts.length) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('another change is being saved; try again in a moment');
  try {
    const mine = {};
    parts.forEach(function(p) { mine[historyKey_(p.prefix)] = true; });
    const other = function(prefixOf) { return function(r) { return !(String(r[0]) === quarter && mine[historyKey_(prefixOf(r))]); }; };
    const courses = historyTabRows_(ss, HISTORY_TAB_, HISTORY_HEADINGS_).filter(other(function(r) { return String(r[1]).replace(/\s*\d{3}$/, ''); }));
    const reads = historyTabRows_(ss, HISTORY_READS_TAB_, HISTORY_READS_HEADINGS_).filter(other(function(r) { return r[1]; }));
    parts.forEach(function(p) {
      p.rows.forEach(function(r) { courses.push(r); });
      reads.push([quarter, p.prefix, today, p.rows.length]);
    });
    writeHistoryTab_(ss, HISTORY_TAB_, HISTORY_HEADINGS_, courses);
    SpreadsheetApp.flush();
    writeHistoryTab_(ss, HISTORY_READS_TAB_, HISTORY_READS_HEADINGS_, reads);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/* Writes a store tab over the old rows, sorted by quarter and then course or prefix, and clears any rows left below. */
function writeHistoryTab_(ss, name, headings, rows) {
  const sheet = getOrCreateSheet_(ss, name);
  const when = function(q) { return Number(String(q).slice(3)) * 10 + { WIN: 1, SPR: 2, AUT: 3 }[String(q).slice(0, 3)]; };
  const sorted = rows.slice().sort(function(a, b) { return when(a[0]) - when(b[0]) || (String(a[1]) < String(b[1]) ? -1 : String(a[1]) > String(b[1]) ? 1 : 0); });
  const before = sheet.getLastRow(), after = sorted.length + 1;
  // Text, so that Sheets does not turn the date read into a date of its own format.
  if (headings[2] === 'Read on') sheet.getRange(1, 3, after, 1).setNumberFormat('@');
  sheet.getRange(1, 1, after, headings.length).setValues([headings].concat(sorted));
  sheet.getRange(1, 1, 1, headings.length).setFontWeight('bold');
  if (before > after) sheet.getRange(after + 1, 1, before - after, headings.length).clearContent();
}
