/**
 * Data Check: reads each planning sheet's tab for each year on the Dashboard and
 * lists every row that breaks the column rules, with a link to the cell. It writes
 * only to the "Data Check" tab of this spreadsheet and never changes a planning sheet.
 *
 * Run from the forecast spreadsheet: Admin Tools > Run Data Check.
 * "Fix" rows break a rule the scripts or formulas depend on. "Check" rows may be
 * correct (for example, an independent study with no instructor) and need a look.
 */

const QUARTER_KEYS = { AU: 1, WI: 2, SP: 3 };

function runDataCheck() {
  requireDirectRun_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = planningSources_(ss);
  const catalog = catalogCourses_(ss);
  const prefixes = planningPrefixes_();
  const all = [], notes = [];
  if (!src.sheets.length) notes.push('No planning sheets found: add them with Forecast setup > Set up or change settings.');
  if (!src.years.length) notes.push('No academic years found in Dashboard B4, B5 or B8.');
  src.sheets.forEach(function(s) {
    let file;
    try { file = SpreadsheetApp.openById(s.id); } catch (e) { notes.push(s.label + ': cannot open the planning sheet.'); return; }
    src.years.forEach(function(year) {
      const tab = file.getSheetByName(year);
      if (!tab) { notes.push(s.label + ': no tab named ' + year + '.'); return; }
      const last = tab.getLastRow();
      if (last < 2) return;
      if (last > 200) notes.push(s.label + ' ' + year + ': ' + (last - 1) + ' rows. All are checked here, but the forecast reads only rows 1 to 200, so later rows are not on the web page.');
      if (!hasReadersColumn_(tab.getRange(1, 1, 1, PLAN_WIDTH_).getDisplayValues()[0])) { notes.push(noReadersColumnMessage_(s.label, year)); return; }
      const rows = tab.getRange(2, 1, last - 1, PLAN_WIDTH_).getValues().map(function(v, i) {
        return { values: v, rowNum: i + 2, sheet: s.label, tab: year, url: file.getUrl().replace(/\/edit.*$/, '') + '/edit#gid=' + tab.getSheetId() + '&range=A' + (i + 2) };
      });
      all.push({ y0: Number(year.slice(0, 4)), rows: rows });
    });
  });
  let problems = [];
  all.forEach(function(t) { problems = problems.concat(checkPlanningRows_(t.rows, { y0: t.y0, prefixes: prefixes, catalog: catalog })); });
  problems = problems.concat(checkPartners_(all, prefixes));
  problems = problems.concat(checkRepeats_(all));
  writeDataCheck_(ss, problems, notes);
}

/* Course IDs ("ANTH 203") from Ref_GenEd, which the monthly update fills from the UW catalog; null if empty. */
function catalogCourses_(ss) {
  const sh = ss.getSheetByName('Ref_GenEd');
  if (!sh || sh.getLastRow() < 2) return null;
  const set = {};
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function(r) { if (r[0]) set[String(r[0]).trim()] = true; });
  return set;
}

/* Month/day of a date, for showing an enrollment split that Sheets turned into a date. */
function monthDay_(d) { return (d.getMonth() + 1) + '/' + d.getDate(); }

/* Minutes after midnight for a time cell, read the way the conflict report reads it; null if not a time. */
function cellMinutes_(v) {
  if (v && typeof v.getHours === 'function') return v.getHours() * 60 + v.getMinutes();
  return null;
}

/* A placeholder for a course without a number yet: 2xx, or parts joined by / such as 569/5xx (at least one Nxx). */
function isPlaceholderNumber_(num) {
  const t = String(num == null ? '' : num).trim();
  return /^(\d{3}|\d[xX]{2})(\/(\d{3}|\d[xX]{2}))*$/.test(t) && /[xX]/.test(t);
}

/* Readers typed as text ("1 reader", "2 readers"): the number of readers, or null. Such text in # TAs belongs in # Readers. */
function readerCount_(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d+)\s*readers?$/i);
  return m ? Number(m[1]) : null;
}

/* A time cell holding TBD: the time is not known yet. */
function isTbd_(v) { return String(v == null ? '' : v).trim().toUpperCase() === 'TBD'; }

function courseLabel_(v) {
  const num = String(v[4] === null || v[4] === undefined ? '' : v[4]).replace(/\.0$/, '');
  return [String(v[1] || '').trim(), String(v[3] || '').trim(), num, String(v[5] || '').trim()].filter(String).join(' ');
}

/**
 * Checks rows of one year tab. Each row is { values: [A..T], rowNum, sheet, tab, url }; columns as in PLAN_COLS_.
 * ctx: { y0 (first calendar year of the tab), prefixes (array or null), catalog (set or null) }.
 * Returns [{ level: 'Fix'|'Check', type, sheet, tab, rowNum, course, value, url }].
 */
function checkPlanningRows_(rows, ctx) {
  const out = [];
  const seen = {};
  rows.forEach(function(r) {
    const v = r.values;
    const txt = function(i) { return v[i] === null || v[i] === undefined ? '' : String(v[i]); };
    const blank = function(i) { return txt(i).trim() === ''; };
    if (blank(3) && blank(4) && blank(7)) return;          // no prefix, number or title: not a course row
    const add = function(level, type, value) {
      out.push({ level: level, type: type, sheet: r.sheet || '', tab: r.tab || '', rowNum: r.rowNum, course: courseLabel_(v), value: value === undefined ? '' : String(value), url: r.url || '' });
    };
    const rawQ = txt(1);
    const q = rawQ.trim();
    if (!(q in QUARTER_KEYS)) add('Fix', 'Quarter is not AU, WI or SP', rawQ);
    else {
      if (rawQ !== q) add('Fix', 'Quarter has extra spaces', JSON.stringify(rawQ));
      const want = q === 'AU' ? ctx.y0 : ctx.y0 + 1;
      if (Number(txt(2)) !== want) add('Fix', 'Year does not match the quarter', txt(2) + ' (expected ' + want + ')');
    }
    const pre = txt(3);
    if (!pre.trim()) add('Fix', 'No prefix', '');
    else if (pre !== pre.trim() || /\s{2,}/.test(pre)) add('Fix', 'Prefix has extra spaces', JSON.stringify(pre));
    else if (ctx.prefixes && ctx.prefixes.indexOf(pre) === -1) add('Fix', 'Prefix is not one of ' + ctx.prefixes.join(', '), pre);
    const num = txt(4).trim().replace(/\.0$/, '');
    const placeholder = isPlaceholderNumber_(num);
    if (placeholder) add('Check', 'Course number is a placeholder (new course?)', num);
    else if (num && !/^\d{3}$/.test(num)) add('Fix', 'Course number is not three digits', num);
    if (blank(7)) add('Check', 'No title', '');
    if (blank(8)) add('Check', 'No instructor (fine for an independent study; otherwise type TBA)', '');
    const cr = txt(6).trim();
    if (cr && !/^(\d+(\.\d)?(-\d+)?|CR\/NC)$/.test(cr)) add('Check', 'Credits are not a number, a range or CR/NC', cr);
    const jt = txt(9).trim();
    if (jt && !/(?:[A-Za-z][A-Za-z&]+|[A-Za-z] [A-Za-z&]+)(?: [A-Za-z&]+)?\s*\d{3}/.test(jt)) add('Check', 'Joint/withered does not name a course with its prefix', jt);
    const C = PLAN_COLS_;
    const whole = function(x) { return typeof x === 'number' && x >= 0 && x === Math.floor(x); };
    if (!blank(C.tas) && !whole(v[C.tas])) {
      if (readerCount_(v[C.tas]) !== null) add('Fix', 'Readers typed in # TAs (they go in # Readers, column L)', txt(C.tas));
      else add('Fix', '# TAs is not a whole number', txt(C.tas));
    }
    if (!blank(C.readers) && !whole(v[C.readers])) add('Fix', '# Readers is not a whole number', txt(C.readers));
    if (!blank(C.enroll) && !(typeof v[C.enroll] === 'number' && v[C.enroll] >= 0 && v[C.enroll] <= 2000 && v[C.enroll] === Math.floor(v[C.enroll]))) {
      if (v[C.enroll] && typeof v[C.enroll].getFullYear === 'function') add('Check', 'Enrollment became a date (format the cell as plain text and retype the split)', monthDay_(v[C.enroll]));
      else if (!/^\s*\d+\s*(\/\s*\d+\s*)?$/.test(txt(C.enroll))) add('Check', 'Enrollment is not a whole number or a split such as 30/15', txt(C.enroll));
    }
    const days = [C.mon, C.tue, C.wed, C.thu, C.fri].map(txt);
    const badDay = days.filter(function(d) { return d !== '' && ['X', 'Q'].indexOf(d.trim().toUpperCase()) === -1; });
    if (badDay.length) add('Fix', 'Day cell is not X or Q', JSON.stringify(badDay[0]));
    else {
      const spaceDay = days.filter(function(d) { return d !== '' && d !== d.trim(); });
      if (spaceDay.length) add('Fix', 'Day cell has extra spaces', JSON.stringify(spaceDay[0]));
    }
    const meets = days.some(function(d) { return d.trim().toUpperCase() === 'X'; });
    const anyDay = days.some(function(d) { return d.trim() !== ''; });
    const S = C.start, E = C.end;
    const s = cellMinutes_(v[S]), e = cellMinutes_(v[E]);
    // TBD in the start time (and blank or TBD in the end time) is a time not known yet: one Check row, no Fix rows that follow from it.
    const tbd = isTbd_(v[S]);
    const endTbd = isTbd_(v[E]);
    if (tbd) add('Check', 'Time is TBD', endTbd || blank(E) ? 'TBD' : 'TBD to ' + txt(E));
    if (!blank(S) && s === null && !tbd) add('Fix', 'Start time is text, not a time', txt(S));
    if (!blank(E) && e === null && !(tbd && endTbd)) add('Fix', 'End time is text, not a time', txt(E));
    const hhmm = function(m) { return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); };
    if (s !== null && (s < 7 * 60 || s > 22 * 60)) add('Fix', 'Start time is outside 7:00 to 22:00 (AM/PM?)', hhmm(s));
    if (e !== null && (e < 7 * 60 || e > 22 * 60)) add('Fix', 'End time is outside 7:00 to 22:00 (AM/PM?)', hhmm(e));
    if (s !== null && e !== null && e <= s) add('Fix', 'End time is not after the start time', hhmm(s) + ' to ' + hhmm(e));
    if (!tbd && (s !== null || !blank(S) || !blank(E)) && !anyDay) add('Fix', 'Times but no days marked', '');
    if (meets && blank(S)) add('Fix', 'Days marked but no start time', '');
    if (!tbd && (meets || !blank(S)) && blank(E)) add('Fix', 'Missing end time', '');
    if (num && q) {
      const key = q + '|' + pre.trim() + '|' + num + '|' + txt(5).trim();
      if (seen[key] && !placeholder) add('Fix', 'Same quarter, course and section as another row', 'row ' + seen[key]);
      else seen[key] = r.rowNum;
      if (ctx.catalog && pre.trim() && !placeholder && !ctx.catalog[pre.trim() + ' ' + num]) add('Check', 'Not in the UW catalog (new number or typo?)', pre.trim() + ' ' + num);
    }
  });
  return out;
}

/**
 * Joint and withered partners: when column J names a course with one of our
 * prefixes, that course should be planned in the same quarter of the same year,
 * at the same start time. Returns 'Check' rows.
 */
function checkPartners_(tabs, prefixes) {
  const out = [];
  if (!prefixes || !prefixes.length) return out;
  const pat = new RegExp('\\b(' + prefixes.map(function(p) {
    return String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
  }).join('|') + ')\\s*(\\d{3})(?!\\d)\\b', 'gi');
  const compact = prefixMap_(prefixes);
  // One index per academic year, across every planning sheet, so a partner in another prefix's sheet is found.
  const byYear = {};
  tabs.forEach(function(t) {
    const index = byYear[t.y0] = byYear[t.y0] || {};
    t.rows.forEach(function(r) {
      const v = r.values, num = String(v[4] === null ? '' : v[4]).replace(/\.0$/, '').trim();
      const k = String(v[1]).trim() + '|' + String(v[3]).trim() + ' ' + num;
      if (num) (index[k] = index[k] || []).push(r);
    });
  });
  tabs.forEach(function(t) {
    const index = byYear[t.y0];
    t.rows.forEach(function(r) {
      const v = r.values, q = String(v[1] || '').trim(), self = String(v[3] || '').trim() + ' ' + String(v[4] === null ? '' : v[4]).replace(/\.0$/, '').trim();
      const jt = String(v[9] || ''); let m;
      pat.lastIndex = 0;
      while ((m = pat.exec(jt)) !== null) {
        const partner = compact[m[1].replace(/\s+/g, '').toUpperCase()] + ' ' + m[2];
        if (partner === self) continue;
        const hits = index[q + '|' + partner];
        const base = { sheet: r.sheet || '', tab: r.tab || '', rowNum: r.rowNum, course: courseLabel_(v), url: r.url || '' };
        if (!hits) out.push(Object.assign({ level: 'Check', type: 'Linked course not planned in this quarter', value: partner }, base));
        else {
          const s = cellMinutes_(v[PLAN_COLS_.start]);
          if (s !== null) {
            const partnerStarts = hits.map(function(h) { return cellMinutes_(h.values[PLAN_COLS_.start]); }).filter(function(m) { return m !== null; });
            if (partnerStarts.length && partnerStarts.indexOf(s) === -1) {
              out.push(Object.assign({ level: 'Check', type: 'Linked course starts at a different time', value: partner }, base));
            }
          }
        }
      }
    });
  });
  return out;
}

/**
 * Repeats: a course (prefix and number) planned in two quarters in a row (SP to the next AU counts),
 * or in two academic years in a row. Often intended, so these are 'Check' rows, one per course per
 * quarter however many sections it has. Only the Dashboard's years are read, so a repeat in a year
 * not on the Dashboard is not listed here (the purple highlight in the planning sheet still shows it).
 */
function checkRepeats_(tabs) {
  const out = [];
  const offered = {};   // course -> [{ ord, y0, q }]
  const first = [];     // the first row of each course in each quarter of each tab
  const seen = {};
  const keyOf = function(v) {
    const pre = String(v[3] || '').trim(), num = String(v[4] === null || v[4] === undefined ? '' : v[4]).replace(/\.0$/, '').trim();
    return pre && /^\d{3}$/.test(num) ? pre + ' ' + num : '';
  };
  tabs.forEach(function(t) {
    t.rows.forEach(function(r) {
      const q = String(r.values[1] || '').trim(), k = keyOf(r.values);
      if (!k || !(q in QUARTER_KEYS)) return;
      const ord = t.y0 * 3 + QUARTER_KEYS[q] - 1;
      (offered[k] = offered[k] || []).push({ ord: ord, y0: t.y0, q: q });
      const once = k + '|' + ord;
      if (!seen[once]) { seen[once] = true; first.push({ r: r, k: k, ord: ord, y0: t.y0 }); }
    });
  });
  const label = function(o) { return o.q + ' ' + (o.q === 'AU' ? o.y0 : o.y0 + 1); };
  const uniq = function(list) { return list.filter(function(x, i) { return list.indexOf(x) === i; }); };
  first.forEach(function(f) {
    const base = { level: 'Check', sheet: f.r.sheet || '', tab: f.r.tab || '', rowNum: f.r.rowNum, course: courseLabel_(f.r.values), url: f.r.url || '' };
    const near = uniq(offered[f.k].filter(function(o) { return Math.abs(o.ord - f.ord) === 1; }).map(label));
    if (near.length) out.push(Object.assign({ type: 'Also planned the quarter before or after', value: near.join(', ') }, base));
    const years = uniq(offered[f.k].filter(function(o) { return Math.abs(o.y0 - f.y0) === 1; }).map(function(o) { return yearTabName_(o.y0, 0); }));
    if (years.length) out.push(Object.assign({ type: 'Also planned the academic year before or after', value: years.join(', ') }, base));
  });
  return out;
}

function writeDataCheck_(ss, problems, notes) {
  const sh = ss.getSheetByName('Data Check') || ss.insertSheet('Data Check');
  sh.clear();
  problems.sort(function(a, b) {
    return (a.level === b.level ? 0 : a.level === 'Fix' ? -1 : 1) || a.type.localeCompare(b.type) || a.sheet.localeCompare(b.sheet) || a.tab.localeCompare(b.tab) || a.rowNum - b.rowNum;
  });
  const counts = {};
  problems.forEach(function(p) { const k = p.level + ': ' + p.type; counts[k] = (counts[k] || 0) + 1; });
  const fix = problems.filter(function(p) { return p.level === 'Fix'; }).length;
  // Summary: counts in column A and text in column B, so the text runs over the empty cells to its right.
  const top = [['Data Check, ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'), ''],
               [fix + ' to fix, ' + (problems.length - fix) + ' to check. Fix rows break a rule the forecast depends on; Check rows may be correct.', '']];
  Object.keys(counts).forEach(function(k) { top.push([counts[k], k]); });
  notes.forEach(function(n) { top.push(['', n]); });
  top.push(['', '']);
  sh.getRange(1, 1, top.length, 2).setValues(top);
  sh.getRange(1, 1).setFontWeight('bold');
  sh.getRange(1, 1, top.length, 2).setWrapStrategy(SpreadsheetApp.WrapStrategy.OVERFLOW);
  sh.getRange(3, 1, Math.max(1, top.length - 2), 1).setHorizontalAlignment('right');
  const head = ['Level', 'Problem', 'Planning sheet', 'Tab', 'Row', 'Course', 'Value', 'Open'];
  const start = top.length + 1;
  const textVal = function(v) {
    const s = String(v == null ? '' : v);
    return typeof cfSanitizeCell_ === 'function' ? cfSanitizeCell_(s) : (/^[\s\t\r]*[=+\-@]/.test(s) ? "'" + s : s);
  };
  const body = problems.map(function(p) {
    return [textVal(p.level), textVal(p.type), textVal(p.sheet), textVal(p.tab), p.rowNum, textVal(p.course), textVal(p.value), p.url ? '=HYPERLINK("' + p.url + '","Open")' : ''];
  });
  sh.getRange(start, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  if (body.length) {
    sh.getRange(start + 1, 7, body.length, 1).setNumberFormat('@');
    sh.getRange(start + 1, 1, body.length, head.length).setValues(body);
  }
  sh.autoResizeColumns(2, head.length - 1);
  sh.setColumnWidth(1, 60);
  ss.setActiveSheet(sh);
}
