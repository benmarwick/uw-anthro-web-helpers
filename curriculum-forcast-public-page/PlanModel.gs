/**
 * The plan the course planner reads (course-planner/PLAN.md, "The Plan the Engine Reads" and step 4): every section on
 * every planning sheet for the plan year, and for the years before and after where those tabs exist, with Ref_Options
 * and Ref_GenEd for the rules. Nothing here changes a sheet.
 *
 * A section is built field by field, because google.script.run fails on a Date anywhere in its reply
 * (https://developers.google.com/apps-script/guides/html/communication). It also drops fields whose value is null (the
 * live check of 13 December 2026: 105 sections reached the page without a start), so the page puts them back. Fields:
 *   id ("ARCHY|2027-28!5": sheet, tab and row; rows move when rows are added, see Rules.gs), sheet, tab, row, quarter,
 *   year, y0, prefix, number (text), section, fullName, label, title, instructor, credits, tas, readers, enrollment
 *   (these four as the cells show them), seats, days (Mon to Fri cells), start, end (minutes after midnight, or null),
 *   tbd (whether the start and end cells have TBD, so a save that empties them can put TBD back: savePlannerMoves),
 *   joint, room, rooms, roomRequested, exempt; and, for the focus sheet's plan-year rows only, sheetRow (the row's filled
 *   cells with their headings, but not the sort key, the course, the days or the times: planSheetRow_), roomRequest (the
 *   Room Request cell, left out when the tab has no such column), assignedRoom (the assigned room cell, or '') and
 *   digest (planRowDigest_, for "Ready to submit").
 * The fields the rules read follow the Conflict Report (runScheduleChecks) and Data Check (dataCheckSections_). Where
 * those two differ, the planner does this:
 *   - quarter in capitals and prefix with single spaces, as the Conflict Report has them (Data Check only trims, and
 *     lists the rows where that matters);
 *   - number as text, as Data Check has it, and fullName as the prefix and that text: ARCHY 2xx and ARCHY 569/5xx,
 *     where the Conflict Report has ARCHY 2 and ARCHY 569. The rules find the same rows to be one course either way;
 *   - year from the tab and the quarter (AU 2027, WI and SP 2028 on the 2027-28 tab), so every row of a tab is in that
 *     tab's year; the Year cell counts only for another quarter. Data Check lists a Year cell that does not match;
 *   - times read as the Conflict Report reads them (a time cell, or a time typed as a fraction of a day);
 *   - every course row, with or without a time or a number: the Conflict Report skips rows without a number or a start,
 *     and the planner shows them in the tray. A row with no prefix, number or title is not a course row (Data Check);
 *   - the room from the row's own room columns, found as planningRooms_ finds them. (The Conflict Report matches rooms
 *     by quarter, year, prefix, number and section, so two rows with the same five get the last one's room.)
 */

/* The sheet the planner opens on when the address names none: ARCHY for everyone until the step 4 trial is done
   (Ben, 13 December 2026). When no planning sheet has this label, the first sheet the visitor may change, else the first. */
const PLANNER_DEFAULT_SHEET_ = 'ARCHY';

/* The columns the card details leave out, because the details or the grid show them already: the sort key (A), the
   course (quarter to section, and the title), and the days and times (Ben, 14 December 2026: "we don't need to see
   days/times there"). */
const PLAN_ROW_LEFT_OUT_ = ['sort', 'quarter', 'year', 'prefix', 'course', 'section', 'title', 'mon', 'tue', 'wed', 'thu', 'fri', 'start', 'end'];

/* Every other filled cell of a row as the sheet shows it, with its column's heading (or "Column X" under a blank
   heading): [[heading, text]] in column order, for the card details the planner shows on hover (Ben, 13 December 2026). */
function planSheetRow_(headings, shown) {
  const out = [], skip = {};
  PLAN_ROW_LEFT_OUT_.forEach(function(name) { skip[PLAN_COLS_[name]] = true; });
  (shown || []).forEach(function(x, k) {
    const text = String(x == null ? '' : x).trim();
    if (!text || skip[k]) return;
    const head = String(headings[k] == null ? '' : headings[k]).replace(/\s+/g, ' ').trim();
    out.push([head || 'Column ' + colLetter_(k + 1), text]);
  });
  return out;
}

/* A short digest of a row as the sheet shows it, for "Ready to submit" (course-planner/PLAN.md, step 6, "Sixth Part"):
   8 hex digits (FNV-1a, 32 bits) of every cell from column B to the row's last cell that is not blank. Column A, the
   sort key, is left out, so sorting the tab changes no digest; so are blank cells at the end, so a column typed into on
   one row changes no other row's digest. Two rows with the same cells have the same digest. */
function planRowDigest_(shown) {
  const cells = (shown || []).slice(1).map(function(x) { return String(x == null ? '' : x); });
  while (cells.length && !cells[cells.length - 1].trim()) cells.pop();
  const text = cells.join('\u001f');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}

/* Sections from one planning tab: values (getValues) and shown (getDisplayValues) of the same cells, headings first.
   withRow: give each section sheetRow (planSheetRow_), which only the focus sheet's plan-year cards need. */
function planTabSections_(label, tab, values, shown, exemptRooms, withRow) {
  const C = PLAN_COLS_;
  const y0 = Number(String(tab).slice(0, 4));
  const cols = roomColumns_(shown[0] || []);
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const v = values[i], d = shown[i] || [];
    // A cell's text; a date (Sheets turns some typing into dates) gives the text the sheet shows.
    const text = function(k) {
      const x = v[k];
      if (x && typeof x.getTime === 'function') return String(d[k] == null ? '' : d[k]);
      return x == null ? '' : String(x);
    };
    const minutes = function(k) { const m = getMinutesFromMidnight_(v[k]); return typeof m === 'number' && isFinite(m) ? m : null; };
    if (!text(C.prefix).trim() && !text(C.course).trim() && !text(C.title).trim()) continue;
    const quarter = text(C.quarter).trim().toUpperCase();
    const prefix = text(C.prefix).replace(/\s+/g, ' ').trim();
    const number = text(C.course).replace(/\.0$/, '').trim();
    const year = quarter === 'AU' ? String(y0) : quarter === 'WI' || quarter === 'SP' ? String(y0 + 1) : text(C.year).trim().replace(/\.0$/, '');
    const seats = seatCount_(v[C.enroll]);
    const found = rowRoom_(d, cols) || { room: '', requested: false };
    out.push({
      id: label + '|' + tab + '!' + (i + 1), sheet: label, tab: tab, row: i + 1,
      quarter: quarter, year: year, y0: y0, prefix: prefix, number: number, section: text(C.section).trim(),
      fullName: prefix + ' ' + number, label: courseLabel_(v.map(function(x, k) { return text(k); })),
      title: text(C.title).trim(), instructor: text(C.instructor),
      credits: String(d[C.credits] == null ? '' : d[C.credits]), tas: String(d[C.tas] == null ? '' : d[C.tas]),
      readers: String(d[C.readers] == null ? '' : d[C.readers]), enrollment: String(d[C.enroll] == null ? '' : d[C.enroll]),
      seats: typeof seats === 'number' && isFinite(seats) ? seats : null,
      days: [C.mon, C.tue, C.wed, C.thu, C.fri].map(text),
      start: minutes(C.start), end: minutes(C.end), tbd: [isTbd_(v[C.start]), isTbd_(v[C.end])],
      joint: v[C.joint] ? text(C.joint) : '',
      room: found.room, rooms: parseRooms_(found.room).map(function(r) { return r.building + ' ' + r.room; }),
      roomRequested: found.requested, exempt: isExemptRoom_(found.room, exemptRooms)
    });
    if (withRow) {
      const last = out[out.length - 1];
      last.sheetRow = planSheetRow_(shown[0] || [], d);
      // For the panel's fields (savePlannerFields): the Room Request cell, when the tab has that column, and the
      // assigned room, which the rules read before the request (rowRoom_).
      const asked = planRequestColumn_(shown[0] || []);
      if (asked > -1) last.roomRequest = String(d[asked] == null ? '' : d[asked]).trim();
      last.assignedRoom = cols.assigned > -1 ? String(d[cols.assigned] == null ? '' : d[cols.assigned]).trim() : '';
      last.digest = planRowDigest_(d);
    }
  }
  return out;
}

/* The Room Request column a planning tab's headings give (roomColumns_), or -1. Only a column from U is one: the
   planner never writes a room request into columns A to T. */
function planRequestColumn_(headings) {
  const k = roomColumns_(headings).requested;
  return k >= PLAN_WIDTH_ ? k : -1;
}

/* The sheet and year a planner request names, as buildPlan_ and getPlannerGhosts read them: { labels, years, year,
   focus }. The year must be one of the Dashboard's years (the latest by default); the prefix must name a planning sheet
   (by default PLANNER_DEFAULT_SHEET_). Only text is read from the request: anything else counts as not given. */
function planFocusYear_(src, request, access, s) {
  request = request || {};
  const labels = src.sheets.map(function(x) { return x.label; });
  const years = src.years.slice().sort();
  const textOf = function(x) { return typeof x === 'string' ? x : ''; };
  const asked = textOf(request.year).trim();
  const year = years.indexOf(asked) > -1 ? asked : years.length ? years[years.length - 1] : '';
  const wanted = canonicalPrefix_(textOf(request.prefix).slice(0, 20), s.prefixes);
  const focus = labels.indexOf(wanted) > -1 ? wanted : labels.indexOf(PLANNER_DEFAULT_SHEET_) > -1 ? PLANNER_DEFAULT_SHEET_
    : (access && access.sheets && access.sheets[0]) || labels[0] || '';
  return { labels: labels, years: years, year: year, focus: focus };
}

/* The headings planGhostRows_ needs, as the planning tabs write them, and how each is matched (case and spaces ignored). */
const PLAN_GHOST_HEADINGS_ = [['quarter', 'Quarter', /^quarter$/], ['prefix', 'Prefix', /^prefix$/], ['number', 'Course #', /^course ?#$/],
  ['section', 'Section', /^section$/], ['mon', 'Mon', /^mon(day)?$/], ['tue', 'Tue', /^tue(sday)?$/], ['wed', 'Wed', /^wed(nesday)?$/],
  ['thu', 'Thu', /^thu(rsday)?$/], ['fri', 'Fri', /^fri(day)?$/], ['start', 'Time Start', /^time start$/], ['end', 'Time End', /^time end$/]];

/*
 * The rows of an older planning tab for the planner's ghost list (PLAN.md, step 7): values (getValues) and shown
 * (getDisplayValues) of the same cells, headings first. Columns are found by their headings, since tabs before 2026-27
 * have no # Readers column and the rest sit one column to the left. Returns { rows, missing }: missing lists the
 * headings not found, and then no row is read. A row is kept when its quarter is AU, WI or SP and its course number has
 * three digits. Each row has only { quarter, prefix, number, section, days (the five day cells' text), start, end
 * (minutes after midnight, or null) }: no instructor, enrollment, room or other cell. A time stored as text, such as the
 * start times of ANTH's 2025-26 tab, is read from its text (planTextMinutes_).
 */
function planGhostRows_(values, shown) {
  const head = (shown[0] || []).map(function(h) { return String(h == null ? '' : h).replace(/\s+/g, ' ').trim().toLowerCase(); });
  const at = {}, missing = [];
  PLAN_GHOST_HEADINGS_.forEach(function(h) {
    const k = head.findIndex(function(x) { return h[2].test(x); });
    if (k === -1) missing.push(h[1]); else at[h[0]] = k;
  });
  const rows = [];
  if (missing.length) return { rows: rows, missing: missing };
  for (let i = 1; i < shown.length; i++) {
    const d = shown[i] || [], v = values[i] || [];
    const text = function(k) { return String(d[at[k]] == null ? '' : d[at[k]]).replace(/\s+/g, ' ').trim(); };
    const minutes = function(k) {
      const m = getMinutesFromMidnight_(v[at[k]]);
      return typeof m === 'number' && isFinite(m) ? m : planTextMinutes_(text(k));
    };
    const quarter = text('quarter').toUpperCase(), number = text('number').replace(/\.0$/, '');
    if (['AU', 'WI', 'SP'].indexOf(quarter) === -1 || !/^\d{3}$/.test(number)) continue;
    rows.push({ quarter: quarter, prefix: text('prefix'), number: number, section: text('section').toUpperCase(),
      days: ['mon', 'tue', 'wed', 'thu', 'fri'].map(text), start: minutes('start'), end: minutes('end') });
  }
  return { rows: rows, missing: [] };
}

/*
 * A time typed as text, as ANTH's 2025-26 tab has them ("9:30:00 AM", "1:30 PM", "10:30 am", "1:30p", "9:30A", "1:30"):
 * minutes after midnight, or null for anything else ("TBD", "930", "9:75", "13:30 PM"). With no AM or PM, 8 to 11 are
 * read as morning, 12 as noon and 1 to 7 as afternoon, the hours classes meet; 0 and 13 to 23 are read as written. Only
 * the ghost list reads text times this way: getMinutesFromMidnight_, used by the plan and the Conflict Report, does not.
 */
function planTextMinutes_(s) {
  const m = String(s == null ? '' : s).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:([AaPp])\.?\s*[Mm]?\.?)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]), half = (m[3] || '').toUpperCase();
  if (min > 59 || h > 23) return null;
  if (half) {
    if (h < 1 || h > 12) return null;
    h = h % 12 + (half === 'P' ? 12 : 0);
  } else if (h >= 1 && h <= 7) {
    h += 12;
  }
  return h * 60 + min;
}

/* The rows of a reference tab below its headings, as the sheet shows them (text only), columns A to E. */
function planRefRows_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(5, Math.max(1, sh.getLastColumn()))).getDisplayValues();
}

/*
 * The Time Schedule history the sequence rules read (offerings in Rules.gs), from the tabs History.gs keeps: { rows:
 * [[Quarter, Course ID, Lecture sections, Enrolled, Limit]] for each course with students in a quarter, reads: [[Quarter,
 * Prefix]] }. The rules need only which courses had students; the card details show the counts (courseHistory in
 * PlannerView.gs). With no tabs, or tabs with other headings, both are empty and the rules say what was not checked; the
 * reason goes to the executions log.
 */
function planHistory_(ss) {
  try {
    return {
      rows: historyTabRows_(ss, HISTORY_TAB_, HISTORY_HEADINGS_).filter(function(r) { return Number(r[3]) > 0; })
        .map(function(r) { return [String(r[0]), String(r[1]), Number(r[2]) || 0, Number(r[3]), Number(r[4]) || 0]; }),
      reads: historyTabRows_(ss, HISTORY_READS_TAB_, HISTORY_READS_HEADINGS_).map(function(r) { return [String(r[0]), String(r[1])]; })
    };
  } catch (e) {
    Logger.log('Planner: the course history was not read: ' + (e && e.stack ? e.stack : e));
    return { rows: [], reads: [] };
  }
}

/* The tabs of a planning sheet that list requested changes, all read when the sheet has them: ANTH keeps its list in
   Change Log (its other tab has no complete row), ARCHY in the tracker (both seen on 24 December 2026). */
const CHANGE_TABS_ = ['course change tracker', 'Change Log'];

/*
 * The changes requested on a planning sheet (file, labelled label), for the card details (changeLines in PlannerView.gs):
 * [[Quarter, Year, Prefix, Course #, Section, change requested, Date done]] as the sheet shows them, in the tab's order.
 * Columns are found by heading, because the tabs differ; a tab with no Quarter column gives ''. Only rows with a prefix,
 * a course and a change. The requester's and handler's names, the response and the notes stay on the server: the notes
 * have remarks about people. A tab that cannot be read gives nothing, and the reason goes to the executions log.
 */
function planChanges_(file, label) {
  const out = [];
  CHANGE_TABS_.forEach(function(name) {
    try {
      const tab = file.getSheetByName(name);
      if (!tab || tab.getLastRow() < 2) return;
      const shown = tab.getRange(1, 1, tab.getLastRow(), tab.getLastColumn()).getDisplayValues();
      const heads = shown[0].map(function(h) { return h.replace(/\s+/g, ' ').trim().toLowerCase(); });
      const at = [/^quarter$/, /^year$/, /^prefix$/, /^course ?#$/, /^section$/, /change requested$/, /^date done$/].map(function(re) {
        return heads.findIndex(function(h) { return re.test(h); });
      });
      if (at.slice(1).indexOf(-1) > -1) throw new Error('a column was not found by its heading');
      shown.slice(1).forEach(function(r) {
        const row = at.map(function(i) { return i < 0 ? '' : r[i].replace(/\s+/g, ' ').trim(); });
        if (row[2] && row[3] && row[5]) out.push(row);
      });
    } catch (e) {
      Logger.log('Planner: the ' + name + ' tab of ' + label + ' was not read: ' + (e && e.stack ? e.stack : e));
    }
  });
  return out;
}

/**
 * The plan for the planner page. request: { prefix, year } from the page, both optional and checked here. The year
 * must be one of the Dashboard's years (the latest by default); the prefix must name a planning sheet (by default
 * PLANNER_DEFAULT_SHEET_). access: plannerAccess_()'s answer. src: planningSources_(ss), when the
 * caller has it. The reply has no sheet IDs, links to sheets or error text from Google, only the notes written here;
 * its links are the https pages on the Settings tab (links).
 */
function buildPlan_(ss, request, access, src) {
  src = src || planningSources_(ss);
  const s = settings_();
  const fy = planFocusYear_(src, request, access, s);
  const labels = fy.labels, years = fy.years, year = fy.year, focus = fy.focus;
  const notes = [];
  if (!labels.length) notes.push('No planning sheets are listed on the Settings tab.');
  if (!year) notes.push('No academic years found in Dashboard B4, B5 or B8.');
  const y0 = year ? Number(year.slice(0, 4)) : NaN;
  const tabs = year ? [yearTabName_(y0, -1), year, yearTabName_(y0, 1)] : [];
  const sections = [], planYears = {}, changes = [];
  const started = Date.now();
  src.sheets.forEach(function(sh) {
    let file;
    try { file = SpreadsheetApp.openById(sh.id); } catch (e) { notes.push(sh.label + ': the planning sheet could not be opened.'); return; }
    tabs.forEach(function(name) {
      const tab = file.getSheetByName(name);
      if (!tab) { if (name === year) notes.push(sh.label + ': no tab named ' + year + '.'); return; }
      const last = tab.getLastRow();
      if (last < 1) return;
      const range = tab.getRange(1, 1, last, Math.max(PLAN_WIDTH_ + 1, tab.getLastColumn()));
      const shown = range.getDisplayValues();
      if (!hasReadersColumn_(shown[0])) { notes.push(noReadersColumnMessage_(sh.label, name) + ' The tab was not read.'); return; }
      planTabSections_(sh.label, name, range.getValues(), shown, s.exemptRooms || [], sh.label === focus && name === year)
        .forEach(function(c) { sections.push(c); });
      (planYears[sh.label] = planYears[sh.label] || []).push(Number(name.slice(0, 4)));
    });
    planChanges_(file, sh.label).forEach(function(r) { changes.push(r); });
  });
  const sheetsRead = Date.now();
  const engineSettings = {
    prefixes: s.prefixes.map(function(p) { return p.prefix; }),
    options: planRefRows_(ss, 'Ref_Options'),
    genEd: (s.genEd || []).slice(),
    genEdRows: planRefRows_(ss, 'Ref_GenEd'),
    history: planHistory_(ss),
    planYears: planYears,
    planY0: isNaN(y0) ? null : y0,
    movable: (access && access.sheets) || []
  };
  const refsRead = Date.now();
  const summary = planSummary_(sections, focus, year, engineSettings);
  return {
    year: year, y0: isNaN(y0) ? null : y0, years: years, focus: focus, sheets: labels,
    tabs: tabs.filter(function(name) { return Object.keys(planYears).some(function(p) { return planYears[p].indexOf(Number(name.slice(0, 4))) > -1; }); }),
    sections: sections, changes: changes, settings: engineSettings, notes: notes, summary: summary,
    // The pages the planner links to (Ben, 14 December 2026): each major option's page, by code, and each prefix's
    // UW catalog page, by prefix.
    links: { options: optionLinks_(s), catalog: catalogLinks_(s) },
    // Where the server's time went, in milliseconds.
    ms: { sheets: sheetsRead - started, refs: refsRead - sheetsRead, summary: Date.now() - refsRead }
  };
}

/**
 * Counts for the focus sheet's sections in the plan year, the first thing the step 4 trial needs: how many there are,
 * how many never meet (no days or times, and (IS) or (PR) in the title: the engine's arranged), and of the rest, placed
 * (days and a start) or not, how many break P1 or P2, and how many light every placement (P1 and P2 cover none of their
 * slots: an exempt room, or a length and days the policy does not name). A section with no length or number of
 * meetings has no placements and is counted as unknown. sections = placed + unplaced + noMeeting.
 */
function planSummary_(sections, focus, year, engineSettings) {
  const R = rules_();
  const mine = sections.filter(function(c) { return c.sheet === focus && c.tab === year; });
  const quiet = Object.assign({}, engineSettings, { markers: false });
  const out = { sections: mine.length, placed: 0, unplaced: 0, noMeeting: 0, P1: 0, P2: 0, everySlotLit: 0, shapeUnknown: 0 };
  mine.forEach(function(c) {
    if (R.arranged(c)) { out.noMeeting++; return; }
    const meets = c.start !== null && c.days.some(function(x) { return String(x).trim().toUpperCase() === 'X'; });
    out[meets ? 'placed' : 'unplaced']++;
    if (R.blockSchedule(c)) out.P1++;
    if (R.dayPattern(c)) out.P2++;
    const ps = R.placements(c, sections, quiet);
    if (!ps.length) out.shapeUnknown++;
    else if (ps.every(function(p) { return p.lit; })) out.everySlotLit++;
  });
  return out;
}
