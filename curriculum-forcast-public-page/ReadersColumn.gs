/**
 * One-time change, December 2026: a # Readers column in L of each planning tab from 2026-27 on (see PLAN_COLS_ in
 * Settings.gs), with reader counts typed in # TAs ("1 reader") moved into it.
 *
 * Admin Tools > Add # Readers column: the planning sheets on the Settings tab.
 * Admin Tools > Add # Readers column to the planning template: the template that "Make one for me" copies.
 *
 * Each run shows a dry run first and changes nothing until the owner clicks Yes. Then, for each planning sheet:
 *   1. a backup: a new spreadsheet in the owner's Drive with each tab to be changed and the overlap checker copied in;
 *   2. a # Readers column in L of each tab not yet changed: the tab's own far-right # Readers column moved there, if it
 *      has one, otherwise a new column;
 *   3. each # TAs cell that reads exactly "N reader" or "N readers" emptied, and N written in # Readers;
 *      anything else in # TAs that is not a whole number is left alone and listed;
 *   4. the overlap checker's A5 formula changed to find columns by their headings, so it reads old and new layouts.
 * Then it rebuilds the forecast (forAdmin headings, TA needs, Reader needs, the page cache) and the entry rules, and
 * writes every change to the "Readers migration log" tab. A tab whose L1 already mentions readers is skipped, so a
 * second run changes nothing.
 */

const READERS_LOG_TAB_ = 'Readers migration log';
const OVERLAP_CHECKER_TAB_ = 'course time overlap checker';

function addReadersColumnFromMenu() {
  requireDirectRun_();
  runReadersMigration_(false);
}

function addReadersColumnToTemplateFromMenu() {
  requireDirectRun_();
  runReadersMigration_(true);
}

/* Tab names in scope: named like 2026-27, from READERS_FROM_YEAR_ on. */
function readersTabsInScope_(names) {
  return names.filter(function(n) { return /^\d{4}-\d{2}$/.test(n) && Number(n.slice(0, 4)) >= READERS_FROM_YEAR_; });
}

/* The 0-based index of a # Readers column already on a tab that has not been changed (the template has one at AF), or -1. */
function oldReadersColumn_(headings) {
  for (let i = PLAN_COLS_.tas + 1; i < headings.length; i++) if (/reader/i.test(String(headings[i] || ''))) return i;
  return -1;
}

/*
 * What to do with each row. tas: # TAs values (rows 2 on); readers: values already in # Readers (the moved column), or [].
 * Returns { moves: [{ row, tas, readers }], left: [{ row, column, value, why }] }, row numbers as on the sheet.
 */
function readersMoves_(tas, readers) {
  const blank = function(x) { return x === null || x === undefined || String(x).trim() === ''; };   // as Data Check: a lone space is blank
  const whole = function(x) { return typeof x === 'number' && x >= 0 && x === Math.floor(x); };
  const out = { moves: [], left: [] };
  tas.forEach(function(k, i) {
    const row = i + 2, have = readers[i];
    if (!blank(have) && !whole(have)) out.left.push({ row: row, column: '# Readers', value: String(have), why: 'not a whole number' });
    if (blank(k) || whole(k)) return;
    const n = readerCount_(k);
    if (n === null) out.left.push({ row: row, column: '# TAs', value: String(k), why: 'not a whole number' });
    else if (!blank(have)) out.left.push({ row: row, column: '# TAs', value: String(k), why: '# Readers already has ' + have });
    else out.moves.push({ row: row, tas: String(k), readers: n });
  });
  return out;
}

/*
 * The overlap checker's A5 formula with each fixed column (INDIRECT(sheet & "M:M")) replaced by a lookup of the column
 * by its heading in the chosen tab, or by the old letter when no heading matches (a blank heading on some old tabs).
 * Returns { status: 'change'|'done'|'unknown', formula }.
 * 'done': already finds columns by heading. 'unknown': not the expected formula; left alone and reported.
 */
const OVERLAP_HEADING_RE_ = { B: '^(quarter|qtr)', D: '^prefix', E: '^course', H: '^title', I: '^instructor',
  M: '^mon', N: '^tue', O: '^wed', P: '^thu', Q: '^fri', R: '^(time )?start', S: '^(time )?end' };
function overlapCheckerFormula_(formula) {
  const f = String(formula || '');
  if (/colOf\(/.test(f)) return { status: 'done', formula: f };
  const head = /(sheet,\s*"'"\s*&\s*\$B\$1\s*&\s*"'!",)/;
  const fixed = /INDIRECT\(\s*sheet\s*&\s*"([A-Z]+):\1"\s*\)/g;
  const letters = (f.match(fixed) || []).map(function(m) { return m.replace(fixed, '$1'); });
  if (!head.test(f) || !letters.length || letters.some(function(c) { return !OVERLAP_HEADING_RE_[c]; })) return { status: 'unknown', formula: f };
  const num = function(c) { let n = 0; for (let i = 0; i < c.length; i++) n = n * 26 + c.charCodeAt(i) - 64; return n; };
  const out = f.replace(fixed, function(m, c) { return 'colOf("' + OVERLAP_HEADING_RE_[c] + '", ' + num(c) + ')'; })
    .replace(head, '$1\n  hdr, ARRAYFORMULA(LOWER(TRIM(INDIRECT(sheet & "1:1")))),' +
      '\n  colOf, LAMBDA(re, n, LET(c, SUBSTITUTE(ADDRESS(1, IFNA(MATCH(TRUE, ARRAYFORMULA(REGEXMATCH(hdr, re)), 0), n), 4), "1", ""), INDIRECT(sheet & c & ":" & c))),');
  return { status: 'change', formula: out };
}

/* The dry run for one planning sheet: { tabs: [{ name, done, oldCol, moves, left }], checker: { status } or null }. */
function planReadersMigration_(file) {
  const tabs = readersTabsInScope_(file.getSheets().map(function(t) { return t.getName(); })).map(function(name) {
    const tab = file.getSheetByName(name);
    const width = Math.max(PLAN_WIDTH_, tab.getLastColumn());
    const head = tab.getRange(1, 1, 1, width).getDisplayValues()[0];
    if (hasReadersColumn_(head)) return { name: name, done: true, oldCol: -1, moves: [], left: [] };
    const oldCol = oldReadersColumn_(head);
    const n = Math.max(0, tab.getLastRow() - 1);
    const col = function(c) { return n ? tab.getRange(2, c + 1, n, 1).getValues().map(function(r) { return r[0]; }) : []; };
    const m = readersMoves_(col(PLAN_COLS_.tas), oldCol > -1 ? col(oldCol) : []);
    return { name: name, done: false, oldCol: oldCol, moves: m.moves, left: m.left };
  });
  const ck = file.getSheetByName(OVERLAP_CHECKER_TAB_);
  return { tabs: tabs, checker: ck ? overlapCheckerFormula_(ck.getRange('A5').getFormula()) : null };
}

/* The dry run as text for the confirmation box. plans: [{ label, plan }] or [{ label, error }]. */
function readersReport_(plans) {
  const lines = [];
  plans.forEach(function(p) {
    if (p.error) { lines.push(p.label + ': cannot open (' + p.error + ').'); return; }
    p.plan.tabs.forEach(function(t) {
      if (t.done) { lines.push(p.label + ' ' + t.name + ': already has # Readers in L; skipped.'); return; }
      lines.push(p.label + ' ' + t.name + ': ' + (t.oldCol > -1 ? 'move its # Readers column (' + colLetter_(t.oldCol + 1) + ') to L' : 'add # Readers in L') +
        '; move ' + t.moves.length + ' reader count' + (t.moves.length === 1 ? '' : 's') + ' out of # TAs' +
        (t.left.length ? '; ' + t.left.length + ' value' + (t.left.length === 1 ? '' : 's') + ' left for you' : '') + '.');
      t.moves.forEach(function(m) { lines.push('   row ' + m.row + ': # TAs "' + m.tas + '" becomes # Readers ' + m.readers); });
      t.left.forEach(function(l) { lines.push('   row ' + l.row + ': ' + l.column + ' "' + l.value + '" left as is (' + l.why + ')'); });
    });
    if (!p.plan.tabs.length) lines.push(p.label + ': no tab named ' + READERS_FROM_YEAR_ + '-' + String(READERS_FROM_YEAR_ + 1).slice(2) + ' or later.');
    const c = p.plan.checker;
    lines.push(p.label + ' overlap checker: ' + (!c ? 'no such tab.' : c.status === 'change' ? 'A5 will find columns by heading.' :
      c.status === 'done' ? 'already finds columns by heading.' : 'A5 is not the expected formula; left alone. Check it by hand.'));
  });
  return lines;
}

/* Changes one tab as planned. Returns log rows [what, row, old # TAs, new # Readers, note]. */
function migrateReadersTab_(tab, t) {
  const L = PLAN_COLS_.readers + 1, K = PLAN_COLS_.tas + 1;
  const out = [];
  if (t.oldCol > -1) {
    tab.moveColumns(tab.getRange(1, t.oldCol + 1), L);
    out.push(['Moved the # Readers column from ' + colLetter_(t.oldCol + 1) + ' to L', '', '', '', '']);
  } else {
    tab.insertColumnAfter(K);
    out.push(['Added # Readers in L', '', '', '', '']);
  }
  tab.getRange(1, L).setValue('# Readers');
  if (tab.getMaxRows() > 1) tab.getRange(2, L, tab.getMaxRows() - 1, 1).setNumberFormat('0');
  t.moves.forEach(function(m) {
    tab.getRange(m.row, L).setValue(m.readers);
    tab.getRange(m.row, K).setValue('');
    out.push(['Moved readers', m.row, m.tas, m.readers, '']);
  });
  t.left.forEach(function(l) { out.push(['Left for review', l.row, l.column === '# TAs' ? l.value : '', l.column === '# Readers' ? l.value : '', l.why]); });
  return out;
}

/* A new spreadsheet with copies of the tabs to be changed and the overlap checker. Returns its URL. */
function backupPlanningSheet_(file, plan) {
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  const out = SpreadsheetApp.create(file.getName() + ' backup before # Readers ' + stamp);
  const blank = out.getSheets()[0];
  const names = plan.tabs.filter(function(t) { return !t.done; }).map(function(t) { return t.name; });
  if (plan.checker) names.push(OVERLAP_CHECKER_TAB_);
  names.forEach(function(n) { file.getSheetByName(n).copyTo(out).setName(n); });
  if (names.length) out.deleteSheet(blank);
  return out.getUrl();
}

function runReadersMigration_(template) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  const own = ownerStatus_(ss);
  if (!own.isOwner) { ui.alert('Add # Readers column', 'Only the spreadsheet\'s owner (' + (own.owner || 'unknown') + ') can run this.', ui.ButtonSet.OK); return; }
  settingsCache_ = null;
  const s = settings_();
  const isId = function(x) { return /^[A-Za-z0-9_-]{30,}$/.test(String(x || '').trim()); };
  const targets = template
    ? (isId(s.planningTemplateId) ? [{ label: 'Planning template', id: s.planningTemplateId }] : [])
    : s.prefixes.filter(function(p) { return isId(p.sheetId); }).map(function(p) { return { label: p.prefix, id: String(p.sheetId).trim() }; });
  if (!targets.length) { ui.alert('Add # Readers column', template ? 'No planning template ID on the Settings tab.' : 'No planning sheets on the Settings tab.', ui.ButtonSet.OK); return; }

  // Dry run.
  const plans = targets.map(function(t) {
    try { const file = SpreadsheetApp.openById(t.id); return { label: t.label, file: file, plan: planReadersMigration_(file) }; }
    catch (e) { return { label: t.label, error: e.message }; }
  });
  const report = readersReport_(plans);
  const shown = report.length > 45 ? report.slice(0, 45).concat(['... and ' + (report.length - 45) + ' more lines (all go to the log).']) : report;
  if (plans.some(function(p) { return p.error; })) { ui.alert('Add # Readers column: stopped', shown.join('\n') + '\n\nNothing was changed.', ui.ButtonSet.OK); return; }
  const todo = plans.some(function(p) { return p.plan.tabs.some(function(t) { return !t.done; }) || (p.plan.checker && p.plan.checker.status === 'change'); });
  // Nothing left to move (a second run, or a first run that stopped after the column changes): offer the rebuild alone.
  const go = ui.alert('Add # Readers column: dry run', shown.join('\n') + (todo
    ? '\n\nYes: back up each planning sheet listed, then make these changes and rebuild. No: change nothing.'
    : '\n\nNo columns to change. Yes: rebuild the entry rules' + (template ? '' : ' and the forecast (forAdmin headings, TA needs, Reader needs)') + ' anyway. No: change nothing.'), ui.ButtonSet.YES_NO);
  if (go !== ui.Button.YES) return;

  const when = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  const log = [];
  const note = function(label, tab, r) { log.push([when, label, tab].concat(r)); };
  try {
    // Every backup first, so a failure stops before any planning sheet changes.
    if (todo) plans.forEach(function(p) { note(p.label, '', ['Backup', '', '', '', backupPlanningSheet_(p.file, p.plan)]); });
    plans.forEach(function(p) {
      p.plan.tabs.forEach(function(t) {
        if (t.done) return;
        migrateReadersTab_(p.file.getSheetByName(t.name), t).forEach(function(r) { note(p.label, t.name, r); });
      });
      const c = p.plan.checker;
      if (c && c.status === 'change') { p.file.getSheetByName(OVERLAP_CHECKER_TAB_).getRange('A5').setFormula(c.formula); note(p.label, OVERLAP_CHECKER_TAB_, ['A5 finds columns by heading', '', '', '', '']); }
      else if (c && c.status === 'unknown') note(p.label, OVERLAP_CHECKER_TAB_, ['A5 left alone (not the expected formula)', '', '', '', 'check by hand']);
    });
    SpreadsheetApp.flush();
    // Rebuild the forecast first: its forAdmin headings must match the new columns before the web page reads them again.
    if (!template) applySettings(false).forEach(function(x) { note('Forecast', '', ['Rebuilt', '', '', '', x]); });
    plans.forEach(function(p) {
      p.plan.tabs.forEach(function(t) {
        applyPlanningRules_(p.file.getSheetByName(t.name), template ? null : planningPrefixes_());
        note(p.label, t.name, ['Entry rules applied', '', '', '', '']);
      });
    });
  } finally {
    writeReadersLog_(ss, log);
  }
  ui.alert('Add # Readers column', 'Done. Every change and each backup\'s address is on the "' + READERS_LOG_TAB_ + '" tab.' +
    (template ? '' : ' Now run Admin Tools > Run Schedule Validation and Run Data Check.'), ui.ButtonSet.OK);
}

/* Appends rows to the log tab, made if missing. */
function writeReadersLog_(ss, rows) {
  let sh = ss.getSheetByName(READERS_LOG_TAB_);
  if (!sh) {
    sh = ss.insertSheet(READERS_LOG_TAB_);
    sh.getRange(1, 1, 1, 8).setValues([['When', 'Sheet', 'Tab', 'What', 'Row', 'Old # TAs', 'New # Readers', 'Note']]).setFontWeight('bold');
  }
  // Cell values can start with = or +; written as text so the log never runs them as formulas.
  const safe = rows.map(function(r) { return r.map(function(v) { return typeof v === 'string' ? cfSanitizeCell_(v) : v; }); });
  if (safe.length) sh.getRange(sh.getLastRow() + 1, 1, safe.length, 8).setValues(safe);
}
