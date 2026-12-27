/* Tests for the curriculum forecast scripts. Run: node curriculum-forcast-public-page/tests/run.js [planning-rows.json]
   1. Loads every .gs file into one sandbox, as Apps Script does, so a syntax error or a name
      defined twice in two files fails here instead of breaking the live menus and trigger.
   2. Checks the Data Check logic on small invented rows.
   3. With a JSON export of real planning tabs (optional argument), prints the problem counts. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const DIR = path.join(__dirname, '..');
const ctx = { console };
vm.createContext(ctx);
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.gs')).sort();
for (const f of files) vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f });
// A name declared in two files with const/let throws above; a function defined twice silently wins, so check that too.
const fnNames = {};
for (const f of files) for (const m of fs.readFileSync(path.join(DIR, f), 'utf8').matchAll(/^function\s+([A-Za-z0-9_$]+)/gm)) {
  assert(!fnNames[m[1]], `function ${m[1]} is defined in both ${fnNames[m[1]]} and ${f}`);
  fnNames[m[1]] = f;
}
// Apps Script names a file without its extension, so a script and a page may not share a name (Planner.gs and
// Planner.html made clasp push refuse with "A file with this name already exists", 13 December 2026).
const projectNames = {};
for (const f of fs.readdirSync(DIR).filter(f => /\.(gs|html)$/.test(f))) {
  const base = f.replace(/\.(gs|html)$/, '').toLowerCase();
  assert(!projectNames[base], `${projectNames[base]} and ${f} would have the same name in Apps Script`);
  projectNames[base] = f;
}
console.log('loaded', files.length, 'files,', Object.keys(fnNames).length, 'functions, no duplicates; no script and page share a name');

const t = (h, m) => ({ getHours: () => h, getMinutes: () => m });
const row = (n, o) => { const v = Array(20).fill(''); Object.keys(o).forEach(k => { v['ABCDEFGHIJKLMNOPQRST'.indexOf(k)] = o[k]; }); return { values: v, rowNum: n }; };
const ok = { B: 'AU', C: 2026, D: 'ANTH', E: 203, F: 'A', G: 5, H: 'Intro', I: 'Rivera', K: 2, M: 150, N: 'X', P: 'X', S: t(10, 30), T: t(12, 20) };
// Results cross from the sandbox through JSON, because arrays from another context are not deepStrictEqual to local ones.
const plain = x => JSON.parse(JSON.stringify(x));
const run = (rows, extra) => plain(vm.runInContext('checkPlanningRows_', ctx)(rows, Object.assign({ y0: 2026, prefixes: ['ANTH', 'ARCHY', 'BIO A'], catalog: null }, extra)));
const types = probs => probs.map(p => p.type);

assert.deepStrictEqual(run([row(2, ok)]), [], 'a correct row has no problems');
assert.deepStrictEqual(run([row(2, { B: 'SP' })]), [], 'a row with only a quarter is a placeholder, not a course');
const cases = [
  [{ B: 'Fall' }, 'Quarter is not AU, WI or SP'],
  [{ C: 2027 }, 'Year does not match the quarter'],
  [{ D: 'ANTH ' }, 'Prefix has extra spaces'],
  [{ D: 'GEOG' }, 'Prefix is not one of ANTH, ARCHY, BIO A'],
  [{ E: '2xx' }, 'Course number is a placeholder (new course?)'],
  [{ E: '569/5xx' }, 'Course number is a placeholder (new course?)'],
  [{ E: '2x' }, 'Course number is not three digits'],
  [{ E: '203/204' }, 'Course number is not three digits'],
  [{ I: '' }, 'No instructor (fine for an independent study; otherwise type TBA)'],
  [{ G: '1-9' }, null],
  [{ G: 'five' }, 'Credits are not a number, a range or CR/NC'],
  [{ J: '524' }, 'Joint/withered does not name a course with its prefix'],
  [{ K: '1 reader' }, 'Readers typed in # TAs (they go in # Readers, column L)'],
  [{ K: '2 Readers' }, 'Readers typed in # TAs (they go in # Readers, column L)'],
  [{ K: 'one reader' }, '# TAs is not a whole number'],
  [{ K: 1.5 }, '# TAs is not a whole number'],
  [{ L: 1 }, null],
  [{ L: '1 reader' }, '# Readers is not a whole number'],
  [{ M: '30/15' }, null],
  [{ M: '75 (54 + 21)' }, 'Enrollment is not a whole number or a split such as 30/15'],
  [{ M: new Date(2026, 9, 10) }, 'Enrollment became a date (format the cell as plain text and retype the split)'],
  [{ M: '25' }, null],
  [{ O: ' ' }, 'Day cell is not X or Q'],
  [{ S: 'soon' }, 'Start time is text, not a time'],
  [{ T: t(1, 20) }, 'End time is outside 7:00 to 22:00 (AM/PM?)'],
  [{ S: t(11, 30), T: t(10, 50) }, 'End time is not after the start time'],
  [{ N: '', P: '' }, 'Times but no days marked'],
  [{ S: '', T: '' }, 'Days marked but no start time']
];
for (const [change, want] of cases) {
  const got = types(run([row(2, Object.assign({}, ok, change))]));
  if (want === null) assert.deepStrictEqual(got, [], JSON.stringify(change) + ' should pass');
  else assert(got.includes(want), JSON.stringify(change) + ' should give "' + want + '", got ' + JSON.stringify(got));
}
assert(types(run([row(2, ok), row(3, ok)])).some(x => x === 'Same quarter, course and section as another row'), 'duplicate section');
assert(types(run([row(2, ok)], { catalog: { 'ANTH 101': true } })).includes('Not in the UW catalog (new number or typo?)'), 'catalog check');
// Linked courses across sheets: ARCHY 459 names ARCHY 560 (planned, same time) and ANTH 999 (not planned).
const partners = plain(vm.runInContext('checkPartners_', ctx)([{ y0: 2026, rows: [
  row(2, Object.assign({}, ok, { D: 'ARCHY', E: 459, J: 'ARCHY 560 A' })),
  row(3, Object.assign({}, ok, { D: 'ARCHY', E: 560, J: 'ARCHY 459 A' })),
  row(4, Object.assign({}, ok, { E: 410, J: 'ANTH 999', S: t(9, 30), T: t(10, 20) }))] }], ['ANTH', 'ARCHY', 'BIO A']));
assert.deepStrictEqual(partners.map(p => p.rowNum + ' ' + p.type), ['4 Linked course not planned in this quarter']);
const S0 = name => vm.runInContext(name, ctx);
// Repeats: ANTH 203 in AU and WI 2026-27 (two sections in WI) and AU 2027-28; ANTH 210 in SP 2027 and AU 2027;
// ANTH 300 in AU 2026 and SP 2027 only (not consecutive, same year); a row with no number is ignored.
const rep = plain(vm.runInContext('checkRepeats_', ctx)([
  { y0: 2026, rows: [row(2, Object.assign({}, ok)), row(3, Object.assign({}, ok, { B: 'WI', C: 2027 })), row(4, Object.assign({}, ok, { B: 'WI', C: 2027, F: 'B' })),
                     row(5, Object.assign({}, ok, { B: 'SP', C: 2027, E: 210 })), row(6, Object.assign({}, ok, { E: 300 })), row(7, Object.assign({}, ok, { B: 'SP', C: 2027, E: 300 })),
                     row(8, Object.assign({}, ok, { E: '' }))] },
  { y0: 2027, rows: [row(2, Object.assign({}, ok, { C: 2027 })), row(3, Object.assign({}, ok, { C: 2027, E: 210 }))] }]));
const repSeen = rep.map(p => p.tab + ' ' + p.rowNum + ' ' + p.type.split(' ').slice(-4).join(' ') + ': ' + p.value);
assert.deepStrictEqual(repSeen, [
  ' 2 quarter before or after: WI 2027', ' 2 year before or after: 2027-28',
  ' 3 quarter before or after: AU 2026', ' 3 year before or after: 2027-28',
  ' 5 quarter before or after: AU 2027', ' 5 year before or after: 2027-28',
  ' 2 year before or after: 2026-27',
  ' 3 quarter before or after: SP 2027', ' 3 year before or after: 2026-27'], 'repeats: ' + JSON.stringify(repSeen));
assert(rep.every(p => p.level === 'Check'), 'repeats are reminders (Check), never Fix');
// The highlight formulas name the neighbouring year tabs and read them through INDIRECT.
assert.strictEqual(S0('yearTabName_')(2026, -1), '2025-26'); assert.strictEqual(S0('yearTabName_')(2026, 1), '2027-28'); assert.strictEqual(S0('yearTabName_')(2099, 1), '2100-01');
const qf = S0('repeatQuarterFormula_')(2026), yf = S0('repeatYearFormula_')(2026);
assert(qf.includes('INDIRECT("\'2025-26\'!B2:B"),"SP"') && qf.includes('INDIRECT("\'2027-28\'!B2:B"),"AU"'), 'quarter rule reads SP of the year before and AU of the year after');
assert(yf.includes("'2025-26'!D2:D") && yf.includes("'2027-28'!E2:E") && !yf.includes('!B2:B'), 'year rule reads both neighbouring tabs, any quarter');
assert.strictEqual((qf.match(/\(/g) || []).length, (qf.match(/\)/g) || []).length, 'quarter rule brackets balance');
assert.strictEqual((yf.match(/\(/g) || []).length, (yf.match(/\)/g) || []).length, 'year rule brackets balance');
// TBD: one Check row and no Fix rows, with or without days marked; text other than TBD is still a Fix.
const only = (change, want, msg) => assert.deepStrictEqual(types(run([row(2, Object.assign({}, ok, change))])), want, msg);
only({ S: 'TBD', T: '', N: '', P: '' }, ['Time is TBD'], 'TBD start, no end, no days (the BIO A 590 rows)');
only({ S: 'tbd', T: '' }, ['Time is TBD'], 'TBD start with days marked');
only({ S: 'TBD', T: 'TBD', N: '', P: '' }, ['Time is TBD'], 'TBD start and end');
assert(types(run([row(2, Object.assign({}, ok, { T: 'TBD' }))])).includes('End time is text, not a time'), 'TBD end beside a real start is a Fix');
// Placeholders: no catalog Check, no duplicate-row Fix, no repeat reminder.
only({ E: '2xx' }, ['Course number is a placeholder (new course?)'], 'placeholder alone');
assert.deepStrictEqual(types(run([row(2, Object.assign({}, ok, { E: '2xx' })), row(3, Object.assign({}, ok, { E: '2xx', H: 'Other' }))], { catalog: { 'ANTH 101': true } })),
  ['Course number is a placeholder (new course?)', 'Course number is a placeholder (new course?)'], 'two placeholders in one quarter: no duplicate Fix, no catalog Check');
assert.deepStrictEqual(plain(vm.runInContext('checkRepeats_', ctx)([{ y0: 2026, rows: [row(2, Object.assign({}, ok, { E: '2xx' })), row(3, Object.assign({}, ok, { B: 'WI', C: 2027, E: '2xx' }))] }])), [], 'placeholders are not repeats');
console.log('Data Check rules:', cases.length + 4, 'cases pass; repeat reminders: 9 checks pass');

// Settings: defaults, round trip through the tab layout, prefix helpers, and the patterns that replaced fixed ones.
const S = name => vm.runInContext(name, ctx);
ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: () => null }) };   // no Settings tab: defaults apply
const defaults = plain(S('DEFAULT_SETTINGS_'));
assert.deepStrictEqual(plain(S('settings_')()), defaults, 'without a Settings tab, settings_() returns the defaults');
assert.strictEqual(defaults.department, ''); assert.deepStrictEqual(defaults.prefixes, []); assert.deepStrictEqual(defaults.options, []);
// Anthropology's values, as they were in the scripts before the Settings tab (the live forecast's Settings tab has these).
const anthro = Object.assign(JSON.parse(JSON.stringify(defaults)), {
  department: 'Anthropology',
  prefixes: [{ prefix: 'ANTH', sheetId: '', catalogUrl: 'https://www.washington.edu/students/crscat/anthro.html' },
             { prefix: 'ARCHY', sheetId: '', catalogUrl: 'https://www.washington.edu/students/crscat/archeo.html' },
             { prefix: 'BIO A', sheetId: '', catalogUrl: 'https://www.washington.edu/students/crscat/bioanth.html' }],
  options: ['MAGH', 'GLOB', 'ASCI', 'HEB', 'INDG'].map(c => ({ code: c, url: 'https://anthropology.washington.edu/' + c })) });
const back = plain(S('parseSettingsRows_')(S('settingsRows_')(anthro)));
assert.deepStrictEqual(back, anthro, 'writing the Settings tab and reading it back gives the same settings');
assert.deepStrictEqual(plain(S('parseSettingsRows_')(S('settingsRows_')(defaults))), defaults, 'round trip of the neutral defaults');
const custom = JSON.parse(JSON.stringify(defaults));
custom.department = 'Geography'; custom.prefixes = [{ prefix: 'GEOG', sheetId: '1'.repeat(44), catalogUrl: 'https://www.washington.edu/students/crscat/geog.html' }, { prefix: 'JSIS A', sheetId: '', catalogUrl: '' }];
custom.options = []; custom.phrases.core = ['Core'];
assert.deepStrictEqual(plain(S('parseSettingsRows_')(S('settingsRows_')(custom))), custom, 'round trip with other values, a prefix with a space and no options');
assert.strictEqual(S('canonicalPrefix_')('BIOA', anthro.prefixes), 'BIO A');
assert.strictEqual(S('canonicalPrefix_')('ANTH', anthro.prefixes), 'ANTH');
assert.strictEqual(S('canonicalPrefix_')('LING', anthro.prefixes), 'LING', 'a prefix not on the list is left as read');
assert.strictEqual(S('adminTabName_')('BIO A'), 'forAdminBIOA');
// The generated patterns match the configured prefixes with word boundaries and exact 3-digit numbers.
assert.strictEqual(S('prefixCoursePattern_')(anthro.prefixes).source, /\b(ANTH|ARCHY|BIO\s?A)\s*(\d{3})(?!\d)\b/gi.source);
assert.strictEqual(S('phrasePattern_')(defaults.phrases.core).source, /Core Coursework|Core Requirements|Required Coursework|Required Core/i.source);
assert.strictEqual(S('phrasePattern_')(defaults.phrases.reqd).source, /Specific Courses Required|Choose one|Select from|one of the following|Choose from|Students are required to take two of the courses|ASc core list|credits from approved IA core list|Global Health Option Courses/i.source);
assert.strictEqual(S('phrasePattern_')(defaults.phrases.aprvd).source, /Approved Electives|Elective Courses|approved elective list|department-approved list|15 credits from the department approved elective list|15 credits from the following|credits from the department approved list/i.source);
const tabRows = S('settingsRows_')(anthro);
ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => tabRows }) } : null }) };
vm.runInContext('settingsCache_ = null', ctx);
const page = plain(S('getPageSettings')());
assert.deepStrictEqual(page.prefixes, ['ANTH', 'ARCHY', 'BIO A']);
assert.strictEqual(page.catalogLinks['BIO A'], 'https://www.washington.edu/students/crscat/bioanth.html');
assert.deepStrictEqual(Object.keys(page.optionLinks), ['MAGH', 'GLOB', 'ASCI', 'HEB', 'INDG']);
assert.deepStrictEqual(page.optionOrder, ['MAGH', 'GLOB', 'ASCI', 'HEB', 'INDG'], 'the options also come as a list, in the Settings order');
assert.strictEqual(page.department, 'Anthropology', 'page settings come from the Settings tab');
assert(!JSON.stringify(page).includes('sheetId'), 'page settings carry no sheet IDs');
console.log('Settings: 22 checks pass');

if (process.argv[2]) {
  const tabs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const fix = v => (v && v.__t ? t(v.__t[0], v.__t[1]) : v);
  tabs.forEach(tb => tb.rows.forEach(r => { r.values = r.values.map(fix); }));
  let all = [];
  tabs.forEach(tb => { all = all.concat(run(tb.rows, { y0: tb.y0 })); });
  all = all.concat(plain(vm.runInContext('checkPartners_', ctx)(tabs, ['ANTH', 'ARCHY', 'BIO A'])));
  const counts = {};
  all.forEach(p => { const k = p.level + ': ' + p.type; counts[k] = (counts[k] || 0) + 1; });
  console.log(JSON.stringify(counts, null, 1));
  const timeRows = all.filter(p => /outside 7:00|not after the start/.test(p.type)).map(p => `${p.sheet} ${p.tab} ${p.course}`);
  console.log('time-order rows:', [...new Set(timeRows)]);
}

// Formula builders (Setup.gs) against the live forecast's formulas, read 19 Nov 2026.
const live = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'live-formulas-2026-11-19.json'), 'utf8'));
const ID = { ANTH: 'ID_ANTH', 'BIO A': 'ID_BIOA', ARCHY: 'ID_ARCHY' };
const KEY = { ANTH: 'ANTHkey', 'BIO A': 'BIOAkey', ARCHY: 'ARCHYkey' };
// The live formulas use named ranges; the builders write each sheet ID as text. Swap one for the other before comparing.
// Function names are case-insensitive in Sheets, and forAdminBIOA spells importrange in lowercase.
const asText = f => Object.keys(KEY).reduce((x, p) => x.split('""&' + KEY[p] + '&""').join('"' + ID[p] + '"').split(KEY[p]).join('"' + ID[p] + '"'), f).replace(/\n$/, '').replace(/importrange\(/g, 'IMPORTRANGE(');
const liveOrder = ['ANTH', 'BIO A', 'ARCHY'].map(p => ({ prefix: p, sheetId: ID[p] }));
assert.strictEqual(S('combineFormula_')(liveOrder, 'AY1_sheetrange', 'AY1_quarters'), asText(live.student_A6), 'student tab A6');
assert.strictEqual(S('combineFormula_')(liveOrder, 'AY2_sheetrange', 'AY2_quarters'), asText(live.student_K6), 'student tab K6');
// TA needs A2 read the current year (AY1_sheetrange_more) on 19 Nov 2026; it now reads the next year (Dashboard C19, B23), the
// TA allocation app's cycle. The same builder makes both, so the 19 Nov formula still checks the builder.
assert.strictEqual(S('combineFormula_')(liveOrder, 'AY1_sheetrange_more', 'AY1_quarters', ' AND Col11 is not null'), asText(live.ta_A2), 'TA needs A2 builder');
assert.strictEqual(S('TA_RANGE_'), 'Dashboard!C19', 'TA needs reads the Student Next AY range with columns to K');
assert.strictEqual(S('TA_QUARTERS_'), 'Dashboard!B23', 'TA needs uses the Student Next AY quarters');
{ const setupSrc = fs.readFileSync(path.join(DIR, 'Setup.gs'), 'utf8');
  assert(/getRange\('A2'\)\.setFormula\(combineFormula_\(s\.prefixes, TA_RANGE_, TA_QUARTERS_/.test(setupSrc) && /readerNeedsFormula_\(s\.prefixes, READER_RANGE_, TA_QUARTERS_\)/.test(setupSrc), 'Set up writes TA needs A2 and Reader needs A2 for the next year');
  assert(!/readersFormula_|READERS_CELL_/.test(setupSrc), 'the readers list on TA needs is gone');
  assert(S('combineFormula_')(liveOrder, S('TA_RANGE_'), S('TA_QUARTERS_'), '').includes('IMPORTRANGE("ID_ANTH", Dashboard!C19)'), 'IMPORTRANGE takes the Dashboard cell'); }
// Reader needs (Setup.gs): every planning sheet once, columns A to L of the next year's tab, rows with # Readers above 0.
{
  const rf = S('readerNeedsFormula_')(liveOrder, S('READER_RANGE_'), S('TA_QUARTERS_'));
  for (const p of liveOrder) assert(rf.includes('      IMPORTRANGE("' + p.sheetId + '", Dashboard!B5 & "!A2:L200")'), 'Reader needs imports ' + p.prefix + ' A2 to L200 of the Dashboard B5 tab');
  assert(!rf.includes('offset') && (rf.match(/QUERY/g) || []).length === 1, 'no heading row enters the QUERY, so # Readers stays numeric');
  assert.strictEqual((rf.match(/IMPORTRANGE/g) || []).length, 3, 'one import per planning sheet');
  assert(rf.startsWith('=IFNA(') && !rf.includes('IFERROR'), 'only an empty result shows None; other errors stay visible');
  assert(rf.includes('WHERE (" & Dashboard!B23 & ") AND Col12 > 0'), 'Reader needs filters the TA needs quarters and # Readers (L, Col12) above 0');
  const sel = rf.match(/SELECT ([^W]+) WHERE/)[1].split(',').map(x => x.trim());
  assert.deepStrictEqual(sel, ['Col2', 'Col3', 'Col4', 'Col5', 'Col6', 'Col8', 'Col9', 'Col12'], 'Quarter, Year, Prefix, Course #, Section, Title, Instructor, # Readers');
  assert.strictEqual(plain(S('READER_HEADINGS_')).length, sel.length, 'one heading per selected column');
  assert.strictEqual(plain(S('READER_HEADINGS_'))[7], '# Readers');
  assert.strictEqual((rf.match(/\(/g) || []).length, (rf.match(/\)/g) || []).length, 'Reader needs formula brackets balance');
  const tot = plain(S('readerTotals_')());
  assert.deepStrictEqual(Object.keys(tot), ['J1', 'J2', 'M1', 'M2', 'P1', 'P2'], 'three totals tables, title above formula');
  assert(/GROUP BY A /.test(tot.J2) && /GROUP BY C /.test(tot.M2) && /GROUP BY C PIVOT A/.test(tot.P2), 'totals by quarter, by prefix, by prefix and quarter');
  for (const a of ['J2', 'M2', 'P2']) {
    assert(tot[a].startsWith('=IF(SUM($H$2:$H) = 0, "None", IFNA(QUERY($A$2:$H, "') && tot[a].includes('SUM(H)'), a + ' sums # Readers from A2:H');
    assert.strictEqual((tot[a].match(/\(/g) || []).length, (tot[a].match(/\)/g) || []).length, a + ' brackets balance');
  }
  assert.deepStrictEqual(plain(S('OLD_READERS_COLS_')), { first: 18, last: 24 }, 'the old readers list area R to X is cleared');
  // forAdmin tabs: only the layout before # Readers (Enrollment in M) gets a new column, so a second run adds none.
  const adm = plain(S('ADMIN_HEADINGS_'));
  assert.strictEqual(adm[11], '# Readers', 'ADMIN_HEADINGS_ puts # Readers in M (written from B)');
  const oldRow1 = [''].concat(adm.filter(h => h !== '# Readers'));
  assert.strictEqual(S('forAdminNeedsReadersColumn_')(oldRow1), true, 'old forAdmin layout: Enrollment in M');
  assert.strictEqual(S('forAdminNeedsReadersColumn_')([''].concat(adm)), false, 'new forAdmin layout: # Readers in M');
  assert.strictEqual(S('forAdminNeedsReadersColumn_')([]), false, 'a blank new tab gets no column');
  // Times read as Dates where the cell is formatted as a time, as day fractions where it is not.
  const mins = S('getMinutesFromMidnight_');
  assert.strictEqual(mins(0.5625), 810, '0.5625 of a day is 1:30 PM');
  assert.strictEqual(mins(0.6388888888905058), 920, '0.63888... is 3:20 PM, rounded to the minute');
  assert.strictEqual(mins({ getHours: () => 13, getMinutes: () => 30 }), 810, 'a Date still reads by hours and minutes');
  for (const v of [0, 1, 830, '', 'X', null]) assert.strictEqual(mins(v), null, JSON.stringify(v) + ' is not a time');
}
// Entry rules (PlanningRules.gs), run on a fake tab: every rule lands on the column PLAN_COLS_ names.
{
  const fakeRules = (head) => {
    const rec = { valid: {}, cf: [], notes: {}, formulas: {} };
    const rangeObj = (a1) => ({
      getDisplayValues: () => [head], getValues: () => [Array(20).fill('')], getFormulas: () => [Array(5).fill('')],
      clearContent() {}, setFormula(f) { rec.formulas[a1] = f; }, protect: () => ({ setDescription: () => ({ setWarningOnly() {} }) }),
      setDataValidation(v) { rec.valid[a1] = v; }, getNote: () => '', setNote(n) { rec.notes[a1] = n; }, setValues() {}, getCell: () => ({ setValue() {} }), getA1: () => a1
    });
    const sheet = { getName: () => '2027-28', getMaxRows: () => 3, getLastRow: () => 2, getProtections: () => [],
      getRange: (a, c, nr, nc) => rangeObj(typeof a === 'string' ? a : S('colLetter_')(c) + a + ':' + S('colLetter_')(c + (nc || 1) - 1) + (a + (nr || 1) - 1)),
      getConditionalFormatRules: () => [], setConditionalFormatRules(r) { rec.cf = r; } };
    const builder = () => { const b = { f: null, list: null, allow: null }; const o = {
      requireValueInList(l) { b.list = l; return o; }, requireFormulaSatisfied(f) { b.f = f; return o; }, setAllowInvalid(x) { b.allow = x; return o; },
      setHelpText() { return o; }, build: () => b }; return o; };
    const cfb = () => { const b = {}; const o = { whenFormulaSatisfied(f) { b.f = f; return o; }, setBackground() { return o; }, setRanges(r) { b.range = r[0].getA1(); return o; }, build: () => b }; return o; };
    const saved = ctx.SpreadsheetApp;
    ctx.SpreadsheetApp = { newDataValidation: builder, newConditionalFormatRule: cfb, ProtectionType: { RANGE: 'RANGE' }, flush() {} };
    try { S('applyPlanningRules_')(sheet, ['ANTH', 'ARCHY', 'BIO A']); } finally { ctx.SpreadsheetApp = saved; }
    return rec;
  };
  const newHead = ['', 'Quarter', 'Year', 'Prefix', 'Course #', 'Section', 'Credits', 'Title', 'Instructor', 'Joint/Withered', '# TAs', '# Readers', 'Enrollment', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Time Start', 'Time End'];
  const oldHead = newHead.slice(0, 11).concat(newHead.slice(12), ['Assigned Room']);
  assert.throws(() => fakeRules(oldHead), /column L is not # Readers/, 'entry rules refuse a tab without # Readers in L');
  const r = fakeRules(newHead);
  const v = a1 => { assert(r.valid[a1], 'a rule on ' + a1 + ' (have ' + Object.keys(r.valid).join(' ') + ')'); return r.valid[a1]; };
  assert(v('K2:K3').f === '=OR(K2="",IF(ISNUMBER(K2),AND(K2>=0,K2=INT(K2)),FALSE))' && v('K2:K3').allow === false, 'K: # TAs, whole numbers only, refused otherwise');
  assert(v('L2:L3').f === '=OR(L2="",IF(ISNUMBER(L2),AND(L2>=0,L2=INT(L2)),FALSE))' && v('L2:L3').allow === false, 'L: # Readers, whole numbers only, refused otherwise');
  assert(/^=OR\(M2="",IF\(ISNUMBER\(M2\)/.test(v('M2:M3').f) && v('M2:M3').allow === true, 'M: enrollment, warning only');
  assert.deepStrictEqual(plain(v('N2:R3').list), ['X', 'Q'], 'N to R: days');
  assert(/UPPER\(TRIM\(TO_TEXT\(S2\)\)\)="TBD"/.test(v('S2:S3').f) && !/[LMR]2/.test(v('S2:S3').f), 'S: start time, TBD allowed');
  assert(/AND\(UPPER\(TRIM\(TO_TEXT\(T2\)\)\)="TBD",UPPER\(TRIM\(TO_TEXT\(S2\)\)\)="TBD"\)/.test(v('T2:T3').f) && /MOD\(T2,1\)>MOD\(S2,1\)/.test(v('T2:T3').f), 'T: end time after S; TBD only beside a TBD start');
  const enroll = new RegExp(v('M2:M3').f.match(/REGEXMATCH\(TRIM\(TO_TEXT\(M2\)\),"([^"]+)"/)[1].replace(/\\\\/g, '\\'));
  for (const x of ['40', '30/15', '30 / 15']) assert(enroll.test(x), 'M accepts ' + x);
  assert(!/\{[a-z]+\}/.test(JSON.stringify(r.valid) + JSON.stringify(r.cf)), 'every {column} token was replaced');
  const cfAt = range => r.cf.filter(c => c.range === range).map(c => c.f);
  assert(cfAt('K2:L3').some(f => f.includes('K2<>"",NOT(ISNUMBER(K2))')), 'K and L are red when not a number');
  assert(cfAt('N2:R3').some(f => f.includes('COUNTIF($N2:$R2,"?*")=0,OR($S2<>"",$T2<>"")') && f.includes('"TBD"')), 'days red when times but no days; TBD not red');
  assert(cfAt('S2:S3').some(f => f.includes('COUNTIF($N2:$R2,"x")>0,$S2=""')), 'start time red when days but no start');
  assert(cfAt('S2:T3').some(f => f.includes('"TBD"')) && cfAt('T2:T3').some(f => f.includes('MOD($T2,1)<=MOD($S2,1)')), 'time range and order highlights on S and T');
  assert(cfAt('E2:F3').some(f => f.includes('[xX]')) && S0('repeatQuarterFormula_')(2026).includes('[xX]') && S0('repeatYearFormula_')(2026).includes('[xX]'), 'placeholders get no duplicate or repeat highlight');
  for (const c of ['K', 'L', 'M', 'N', 'R', 'S', 'T']) assert(r.notes[c + '1'], 'heading note on ' + c);
  assert(/# Readers/.test(r.notes.K1) && /Reader needs/.test(r.notes.L1) && /split/.test(r.notes.M1) && /quiz/.test(r.notes.N1) && /TBD/.test(r.notes.S1), 'each note describes its own column');
  // The placeholder pattern on E, tried with JavaScript's RegExp.
  const ph = new RegExp(v('E2:E3').f.match(/AND\(REGEXMATCH\(TO_TEXT\(E2\),"([^"]+)"/)[1].replace(/\\\\/g, '\\'));
  for (const x of ['2xx', '569/5xx', '5XX']) assert(ph.test(x) && /[xX]/.test(x), 'E accepts ' + x);
  for (const x of ['2x', '2xxx', 'abc']) assert(!ph.test(x), 'E refuses ' + x);
}
console.log('Reader needs, entry rules on the A to T layout, TBD, placeholders: all checks pass');
for (const p of ['ANTH', 'ARCHY', 'BIO A']) {
  assert.strictEqual(S('forAdminFormula_')({ prefix: p, sheetId: ID[p] }), asText(live.forAdmin_B2[S('adminTabName_')(p)]), 'forAdmin B2 for ' + p);
}
const headings = plain(S('ADMIN_HEADINGS_'));
// The 19 Nov 2026 forAdmin headings, with # Readers added after # TAs (December 2026).
assert.strictEqual(headings[S('PLAN_COLS_').readers], '# Readers', 'forAdmin has # Readers where the planning tab has it');
headings.filter(h => h !== '# Readers').forEach((h, i) => assert.strictEqual(h, live.forAdmin_row1[S('colLetter_')(2 + i) + '1'], 'forAdmin heading ' + (2 + i)));
assert.strictEqual(headings.length, S('PLAN_WIDTH_'), 'one forAdmin heading per planning column, A to T');
// Summaries: intended differences from the 19 Nov 2026 live snapshot: R7 (reads $C2, not $C3),
// P3 (BIO A, not BIOA), and row 10 percentage cells (wrapped in IFERROR(...,0) against #DIV/0!).
const expected = Object.assign({}, live.summaries, { R7: live.summaries.R7.replace('$C3:$F', '$C2:$F'), P3: 'BIO A' });
Object.keys(expected).forEach(a1 => {
  if (/^[A-Z]+10$/.test(a1) && expected[a1].startsWith('=round(')) {
    expected[a1] = '=IFERROR(' + expected[a1].slice(1) + ',0)';
  }
});
const built = {};
['ANTH', 'ARCHY', 'BIO A'].forEach((p, i) => Object.assign(built, plain(S('summariesBlock_')({ prefix: p }, i))));
Object.keys(built).forEach(a1 => { built[a1] = String(built[a1]); });
assert.deepStrictEqual(built, expected, 'Summaries blocks');
// Shapes for other prefix counts: one prefix, and four with a space and a quote-needing tab name.
const one = S('combineFormula_')([{ prefix: 'GEOG', sheetId: 'G' }], 'AY1_sheetrange', 'AY1_quarters');
assert(!one.includes(';') && one.includes('IMPORTRANGE("G", AY1_sheetrange)'), 'one prefix: one line, no separator');
const four = S('combineFormula_')(['A', 'B', 'C', 'D'].map(x => ({ prefix: x, sheetId: x })), 'AY1_sheetrange', 'AY1_quarters');
assert.strictEqual((four.match(/;\n/g) || []).length, 3, 'four prefixes: three separators');
assert.strictEqual(plain(S('summariesBlock_')({ prefix: 'JSIS A' }, 3))['X5'], '=COUNTUNIQUE(IFERROR(QUERY(forAdminJSISA!$C2:$F, "SELECT F WHERE C = \'AU\' AND F LIKE \'1%\'"), ))', 'fourth block: labels in W, first count in X');
assert.strictEqual(S('sheetRef_')("forAdminB&A"), "'forAdminB&A'", 'tab names with other characters are quoted');
console.log('Formula builders: match the live formulas (' + Object.keys(built).length + ' Summaries cells), 4 shape checks pass');

// Setup form helpers (Setup.gs).
assert.strictEqual(S('sheetIdFromUrl_')('https://docs.google.com/spreadsheets/d/1qu6Dl1ua2dLnkeR-j3ek1OJWAEVATlIdSJzjpH8CoAQ/edit#gid=0'), '1qu6Dl1ua2dLnkeR-j3ek1OJWAEVATlIdSJzjpH8CoAQ');
assert.strictEqual(S('sheetIdFromUrl_')('1qu6Dl1ua2dLnkeR-j3ek1OJWAEVATlIdSJzjpH8CoAQ'), '1qu6Dl1ua2dLnkeR-j3ek1OJWAEVATlIdSJzjpH8CoAQ');
assert.strictEqual(S('sheetIdFromUrl_')('not a sheet'), '');
const idx = plain(S('catalogIndex_')('<li><a href="anthro.html">Anthropology (ANTH)</a></li><li><a href="bioanth.html">Biological Anthropology (BIO&nbsp;A)</a></li>' +
  '<li><a href="jsisa.html">International Studies (Area Studies) (JSIS A)</a></li><li>China Studies -- See <a href="#JSIS">Jackson School</a></li>'));
assert.deepStrictEqual(idx, { ANTH: 'https://www.washington.edu/students/crscat/anthro.html', 'BIO A': 'https://www.washington.edu/students/crscat/bioanth.html',
  'JSIS A': 'https://www.washington.edu/students/crscat/jsisa.html' }, 'catalog index: last bracketed group, &nbsp; as a space, cross-references ignored');
const goodRow = ['', 'Quarter', 'Year', 'Prefix', 'Course #', 'Section', 'Credits', 'Title', 'Instructor', 'Joint/Withered', '# TAs', '# Readers', 'Total Enrollment', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Time Start', 'Time End'];
assert.deepStrictEqual(plain(S('planningHeadingProblems_')(goodRow)), [], 'the ANTH headings (with "Total Enrollment" and "Time Start") pass');
const oldRow = goodRow.slice(0, 13).concat(['W Course?', 'Add Code Permission', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
assert(plain(S('planningHeadingProblems_')(oldRow)).length >= 5, 'an older layout (W Course? at N) is caught');
const noReaders = goodRow.slice(0, 11).concat(goodRow.slice(12));
assert(plain(S('planningHeadingProblems_')(noReaders)).some(x => /^L should be the reader column/.test(x)), 'the layout before # Readers is caught at L');
assert(!S('hasReadersColumn_')(noReaders) && S('hasReadersColumn_')(goodRow) && !S('hasReadersColumn_')([]), 'hasReadersColumn_ reads L1');
const fs1 = plain(S('settingsFromForm_')({ department: ' Geography ', prefixes: [{ prefix: 'geog', mode: 'make' }, { prefix: 'jsis  a', mode: 'use', sheet: 'https://docs.google.com/spreadsheets/d/' + 'x'.repeat(40) + '/edit' }, { prefix: '' }],
  options: [{ code: '', url: 'x' }], genEd: 'NSc, DIV', core: '', reqd: '', aprvd: '' }));
assert.deepStrictEqual(fs1.prefixes.map(p => [p.prefix, p.mode, p.sheetId.length]), [['GEOG', 'make', 0], ['JSIS A', 'use', 40]], 'form prefixes: upper case, single spaces, blanks dropped');
assert.strictEqual(fs1.department, 'Geography'); assert.deepStrictEqual(fs1.options, []); assert.deepStrictEqual(fs1.genEd, ['NSc', 'DIV']);
assert.deepStrictEqual(fs1.phrases, defaults.phrases, 'empty phrase boxes keep the defaults');
assert.deepStrictEqual(defaults.exemptRooms, ['DEN 313', 'DEN 403', 'DEN 410'], "Anthropology's own rooms are the default exempt rooms");
assert.deepStrictEqual(fs1.exemptRooms, defaults.exemptRooms, 'a form without the rooms box keeps the defaults');
assert.deepStrictEqual(plain(S('settingsFromForm_')({ exemptRooms: 'brk, den  403' })).exemptRooms, ['BRK', 'DEN 403'], 'form rooms: upper case, single spaces');
assert.deepStrictEqual(plain(S('settingsFromForm_')({ exemptRooms: '' })).exemptRooms, [], 'an emptied rooms box means no exempt rooms');
const customRooms = Object.assign(JSON.parse(JSON.stringify(defaults)), { exemptRooms: ['BRK', 'DEN 403'] });
assert.deepStrictEqual(plain(S('parseSettingsRows_')(S('settingsRows_')(customRooms))).exemptRooms, ['BRK', 'DEN 403'], 'exempt rooms round trip');
const keptList = [{ email: 'ed.archy@uw.edu', sheets: ['ARCHY'] }, { email: 'chair@uw.edu', sheets: [] }];
assert.deepStrictEqual(plain(S('settingsFromForm_')({}, { plannerEditors: keptList })).plannerEditors, keptList, 'Set up keeps the planner editors list, which its form does not show');
assert.deepStrictEqual(fs1.plannerEditors, [], 'without current settings, the list is empty');
const withList = Object.assign(JSON.parse(JSON.stringify(defaults)), { plannerEditors: keptList });
assert.deepStrictEqual(plain(S('parseSettingsRows_')(S('settingsRows_')(withList))).plannerEditors, keptList, 'planner editors round trip');
assert(S('settingsRows_')(withList).some(r => r[0] === 'chair@uw.edu' && r[1] === 'All'), 'every sheet is written as All');
assert(/settingsFromForm_\(form, settings_\(\)\)/.test(S('runSetup').toString()), 'Set up passes the current settings to settingsFromForm_');
console.log('Setup form helpers: 16 checks pass');

// Scraper (Scraper.gs): Gen Ed codes from catalog headers, which write A&H as A&amp;H. Lines copied from the live ANTH page, 19 Nov 2026.
const catalogHtml = '<a name="anth203"><p><b>ANTH 203 Introduction to Anthropological Linguistics (5) SSc/A&amp;H</b><br/>Linguistic methods. Offered: jointly with LING 203.<br/><a href="x">View course details in MyPlan: ANTH 203</a></p></a>' +
  '<a name="anth358"><p><b>ANTH 358 Culture and Cognition (5) SSc/NSc</b><br/>Surveys theories.<br/><a href="x">View course details in MyPlan: ANTH 358</a></p></a>' +
  '<a name="anth394"><p><b>ANTH 394 Embodied Liberation Theory and Praxis (3/5) A&amp;H/SSc, DIV</b><br/>Explores praxis.<br/><a href="x">View course details in MyPlan: ANTH 394</a></p></a>';
const parsed = plain(S('parseCatalogPage_')(catalogHtml, anthro.prefixes, defaults.genEd));
assert.deepStrictEqual(parsed.map(r => r[0] + ': ' + r[1]), ['ANTH 203: SSc, A&H', 'ANTH 358: NSc, SSc', 'ANTH 394: SSc, A&H, DIV'], 'Gen Ed codes, including A&H written as A&amp;H');
assert.strictEqual(S('decodeEntities_')('A&amp;H&nbsp;&lt;b&gt;'), 'A&H <b>');

// Reference tabs are left alone when a page failed, nothing was found, or the list shrank by more than half.
const fakeSheet = oldRows => {
  const sh = { written: null, cleared: false, getName: () => 'Ref_GenEd', getLastRow: () => oldRows + 1, clear: () => { sh.cleared = true; } };
  sh.getRange = () => ({ setValues: v => { if (v.length > 1 || sh.cleared) sh.written = (sh.written || []).concat(v); return { setFontWeight: () => {} }; } });
  return sh;
};
ctx.SpreadsheetApp = { flush: () => {} };
const rowsOf = n => Array.from({ length: n }, (_, i) => ['ANTH ' + (100 + i), '', 'FALSE', 'd']);
const update = S('updateReferenceTab_');
let sh = fakeSheet(170);
assert(/could not be read/.test(update(sh, ['A'], rowsOf(100), ['ARCHY catalog page could not be read (timeout)'])) && !sh.cleared, 'a failed page leaves the tab as it was');
sh = fakeSheet(170);
assert(/no courses found/.test(update(sh, ['A'], [], [])) && !sh.cleared, 'nothing found leaves the tab as it was');
sh = fakeSheet(170);
assert(/under half/.test(update(sh, ['A'], rowsOf(80), [])) && !sh.cleared, 'a list under half the old one leaves the tab as it was');
sh = fakeSheet(170);
assert.strictEqual(update(sh, ['A'], rowsOf(160), []), '', 'a normal update is written');
assert(sh.cleared, 'a normal update rewrites the tab');
sh = fakeSheet(0);
assert.strictEqual(update(sh, ['A'], rowsOf(5), []), '', 'an empty tab is filled');
// A failed fetch is reported, not swallowed.
ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => tabRows }) } : null }) };
vm.runInContext('settingsCache_ = null', ctx);
ctx.UrlFetchApp = { fetch: url => { if (/archeo/.test(url)) throw new Error('timeout'); return { getContentText: () => catalogHtml }; } };
const scraped = plain(S('scrapeMasterGenEd_')());
assert.deepStrictEqual(scraped.failures, ['ARCHY catalog page could not be read (Error: timeout)'], 'the failed page is named');
ctx.UrlFetchApp = { fetch: () => ({ getContentText: () => '<html>Site maintenance</html>' }) };
assert.strictEqual(plain(S('scrapeMasterGenEd_')()).failures.length, 3, 'a page with no courses counts as a failure');
console.log('Scraper: 11 checks pass');

// Access (Settings.gs): writing functions refuse calls from the web page.
const asUser = (active, runsAs, triggerIds) => {
  ctx.Session = { getActiveUser: () => ({ getEmail: () => active }), getEffectiveUser: () => ({ getEmail: () => runsAs }) };
  ctx.ScriptApp = { getProjectTriggers: () => (triggerIds || []).map(id => ({ getUniqueId: () => id })) };
};
const allowed = e => { try { S('requireDirectRun_')(e); return true; } catch (err) { return false; } };
asUser('owner@uw.edu', 'owner@uw.edu'); assert(allowed(), 'the owner running it from the spreadsheet');
asUser('Editor@uw.edu', 'editor@uw.edu'); assert(allowed(), 'an editor running it from the spreadsheet (the script runs as them)');
asUser('student@uw.edu', 'owner@uw.edu'); assert(!allowed(), 'a visitor to the web page');
asUser('', 'owner@uw.edu'); assert(!allowed(), 'a visitor whose address is hidden');
asUser('', 'owner@uw.edu', ['123']); assert(allowed({ triggerUid: '123' }), 'the monthly trigger');
asUser('student@uw.edu', 'owner@uw.edu', ['123']); assert(!allowed({ triggerUid: '999' }), 'a made-up trigger ID');
asUser('student@uw.edu', 'owner@uw.edu');
for (const f of ['applySettings', 'getSetupState', 'checkSetup', 'runSetup', 'saveWebAppUrl', 'runFullUpdate', 'runDataCheck', 'runScheduleChecks', 'applyPlanningRulesFromMenu', 'addReadersColumnFromMenu', 'addReadersColumnToTemplateFromMenu', 'clearForecastCache', 'installForecastPrewarmTrigger', 'removeForecastPrewarmTrigger',
  'openHistoryDialog', 'getHistoryState', 'readPublicHistory', 'saveBookmarkletHistory', 'getCoEnrollmentState', 'saveCoEnrollment']) {
  assert.throws(() => S(f)({}), /only be run from the forecast spreadsheet/, f + ' refuses a web page visitor');
}
// Every function a page can call (no trailing _) either is meant for the pages, needs objects a page cannot send, or checks access.
// getPlannerData, savePlannerFields, savePlannerMoves, savePlannerRow, savePlannerRows, dismissPlannerNote, bringBackPlannerNote,
// markPlannerReady and endPlannerReady check access themselves (plannerAccess_): the planner block at the end tests them.
// getPlannerGhosts reads, for every visitor as getPlannerData does, one older tab of the focus sheet, and only a few cells of each row.
// getPlannerChanges, for every visitor too, reads the planning sheets' change tabs, and leaves out the names and notes.
const pageSafe = ['doGet', 'getCourseData', 'getScheduleData', 'getForecastBundle', 'getScheduleBundle', 'getPageSettings', 'onOpen', 'openSetupForm', 'getPlannerData', 'getPlannerGhosts', 'getPlannerChanges', 'savePlannerFields', 'savePlannerMoves', 'savePlannerRow', 'savePlannerRows',
  'dismissPlannerNote', 'bringBackPlannerNote', 'markPlannerReady', 'endPlannerReady'];
for (const f of files) for (const m of fs.readFileSync(path.join(DIR, f), 'utf8').matchAll(/^function\s+([A-Za-z0-9_$]*[A-Za-z0-9$])\s*\(([^)]*)\)\s*\{\s*\n\s*(.*)/gm)) {
  if (m[1].endsWith('_') || pageSafe.includes(m[1])) continue;
  assert(/requireDirectRun_\(/.test(m[3]), m[1] + ' (' + f + ') can be called from the web page but does not call requireDirectRun_ first');
}
console.log('Access: 17 checks pass, every other callable function checks access');
ctx.SpreadsheetApp = { flush: () => {} };
sh = fakeSheet(170);
assert.strictEqual(update(sh, ['A'], rowsOf(30), [], true), '', 'Set up may shorten the list (a prefix or option removed)');
sh = fakeSheet(170);
assert(/could not be read/.test(update(sh, ['A'], rowsOf(30), ['x could not be read'], true)) && !sh.cleared, 'but not when a page failed');
// Option pages: one with none of our courses, or with no address, is a note; a page that cannot be read blocks the update.
ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => tabRows }) } : null }) };
vm.runInContext('settingsCache_ = null', ctx);
const quiet = { log() {}, warn() {}, error() {} };
ctx.console = quiet;
ctx.UrlFetchApp = { fetch: url => { if (/HEB/.test(url)) throw new Error('404'); return { getContentText: () => /MAGH/.test(url) ? 'Core Coursework ANTH 203 Approved Electives ARCHY 205' : 'nothing here' }; } };
const opts = plain(S('scrapeMasterOptions_')());
ctx.console = console;
assert.deepStrictEqual(opts.failures, ['Option HEB page could not be read (Error: 404)'], 'only the unreadable option page blocks');
assert.deepStrictEqual(opts.rows.map(r => r[0] + ' ' + r[1]), ['ANTH 203 MAGH', 'ARCHY 205 MAGH']);
console.log('Scraper (Set up and option pages): 4 checks pass');

// ---------- Items 5 to 12 (review of Nov 2026) ----------
// 5. Set up on a Shared Drive: no owner, so whoever runs it from the spreadsheet may run Set up.
const ownerOf = (me, owner) => {
  ctx.Session = { getActiveUser: () => ({ getEmail: () => me }) };
  return plain(S('ownerStatus_')({ getOwner: () => owner ? { getEmail: () => owner } : null }));
};
assert(ownerOf('owner@uw.edu', 'owner@uw.edu').isOwner, 'the owner may run Set up');
assert(!ownerOf('editor@uw.edu', 'owner@uw.edu').isOwner, 'an editor may not, when the file has an owner');
const shared = ownerOf('editor@uw.edu', null);
assert(shared.isOwner && shared.sharedDrive, 'on a Shared Drive (no owner) the person running it may');
assert(!ownerOf('', null).isOwner, 'but not someone whose address is hidden');
console.log('Set up on a Shared Drive: 4 checks pass');

// 9. Data Check reads every row of a planning tab, not only the first 200.
assert(!/Math\.min\(last, 200\)/.test(fs.readFileSync(path.join(DIR, 'DataCheck.gs'), 'utf8')), 'Data Check has no 200-row cap');

// 10. Conflict report: sections of one course and joint/withered partners meet together on purpose.
// The rule engine (Rules.gs): its helpers are reached through rules_().
const R = () => S('rules_')();
const together = (a, b) => R().meetTogether(a, b);
assert(together({ fullName: 'ANTH 469', joint: '' }, { fullName: 'ANTH 469', joint: '' }), 'two sections of one course');
assert(together({ fullName: 'ANTH 469', joint: 'ARCHY 469' }, { fullName: 'ARCHY 469', joint: '' }), 'partner named on the first row');
assert(together({ fullName: 'ARCHY 469', joint: '' }, { fullName: 'ANTH 469', joint: 'archy  469' }), 'partner named on the second row, any case and spacing');
assert(!together({ fullName: 'ANTH 469', joint: '' }, { fullName: 'ANTH 470', joint: '' }), 'two different courses still count');
assert(!together({ fullName: 'ANTH 469', joint: 'LING 469' }, { fullName: 'ARCHY 469', joint: '' }), 'a partner elsewhere does not excuse an unrelated course');
console.log('Conflict report partners: 5 checks pass');

// 12. Option tagging ignores the site menu, header and footer.
const menuPage = '<header>Choose from many programs</header><nav><a>Core Coursework</a><a>Approved Electives</a></nav>' +
  '<main><h2>Core Coursework</h2> ANTH 203 <h2>Approved Electives</h2> ARCHY 205</main><footer>ANTH 999</footer>';
const body = S('mainContent_')(menuPage);
assert(!/Choose from many/.test(body) && !/ANTH 999/.test(body) && /ANTH 203/.test(body), 'only the main content is kept');
assert.strictEqual(S('mainContent_')('<p>no main here</p>'), '<p>no main here</p>', 'a page with no <main> is used whole');
ctx.console = quiet;
ctx.UrlFetchApp = { fetch: url => ({ getContentText: () => /MAGH/.test(url) ? menuPage : 'nothing here' }) };
const tagged = plain(S('scrapeMasterOptions_')());
ctx.console = console;
const magh = tagged.rows.filter(r => r[1] === 'MAGH');
assert.deepStrictEqual(magh.map(r => r[0]), ['ANTH 203', 'ARCHY 205'], 'the footer course is not tagged');
assert.deepStrictEqual(magh.map(r => [r[2], r[4]]), [[true, false], [false, true]], 'core and approved come from the page body, not the menu');
console.log('Option tagging: 4 checks pass');

// Pages: run the page scripts in a small fake browser.
const pageScript = file => [...fs.readFileSync(path.join(DIR, file), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');

// 6, 7, 8. Student page: a failed request shows a retry; sheet text is escaped; no link to "undefined"; lazy descriptions & inline bootstrap.
const els = {};
const el = id => els[id] || (els[id] = {
  id, innerHTML: '', style: {}, textContent: '', _attrs: {},
  getAttribute(k) { return this._attrs[k] || null; },
  setAttribute(k, v) { this._attrs[k] = String(v); }
});
let failWith = null;
let rpcCalls = 0;
const sampleSettings = { catalogLinks: { ANTH: 'https://cat/anth' }, optionLinks: {}, genEd: ['A&H'], department: 'Anth', subtitle: 'Sub' };
const sampleCourses = [
  { quarter: 'AU', year: '2026', prefix: 'ANTH', courseNum: '101', title: 'Sex & <b>Gender</b>', instructor: 'O\'Neil', genEd: 'A&H', description: 'Kinship &amp; family', options: [] },
  { quarter: 'AU', year: '2026', prefix: 'BIO A', courseNum: '201', title: 'Bones', instructor: 'Lee', genEd: '', description: '', options: [] }
];
const runner = () => {
  const r = { ok: null, fail: null };
  const chain = new Proxy({}, { get: (t, k) => {
    if (k === 'withSuccessHandler') return f => { r.ok = f; return chain; };
    if (k === 'withFailureHandler') return f => { r.fail = f; return chain; };
    return () => {
      rpcCalls++;
      if (failWith && r.fail) return r.fail(new Error(failWith));
      if (k === 'getForecastBundle') r.ok({ settings: sampleSettings, courses: sampleCourses });
      if (k === 'getPageSettings') r.ok(sampleSettings);
      if (k === 'getCourseData') r.ok(sampleCourses);
    };
  } });
  return chain;
};
const pageCtx = { console, location: { reload() {} }, document: { readyState: 'loading', addEventListener() {}, getElementById: el, querySelectorAll: () => [] } };
pageCtx.window = pageCtx;
pageCtx.google = { script: { get run() { return runner(); } } };
vm.createContext(pageCtx);
vm.runInContext(pageScript('Index.html'), pageCtx);
// Boot via RPC fallback (empty #cf-bootstrap)
el('cf-bootstrap').textContent = '';
pageCtx.window.onload();
assert.strictEqual(rpcCalls, 1, 'cold boot fetches single getForecastBundle RPC');
const rowsHtml = els['course-body'].innerHTML;
assert(rowsHtml.includes('Sex &amp; &lt;b&gt;Gender&lt;/b&gt;') && !rowsHtml.includes('<b>Gender'), 'a title is shown as text');
assert(rowsHtml.includes('O&#39;Neil'), 'an instructor is escaped');
assert(!rowsHtml.includes('Kinship &amp; family'), 'description is lazy-loaded only on click');
pageCtx.toggleDescription(0);
assert(els['desc-0'].innerHTML.includes('Kinship &amp; family') && !els['desc-0'].innerHTML.includes('&amp;amp;'), 'a catalog description is decoded once and escaped once on toggle');
const sidebar = els['sidebar-filters'].innerHTML;
assert(sidebar.includes('href="https://cat/anth"') && !sidebar.includes('undefined'), 'a prefix with no catalog page has no link');
// Boot via inline #cf-bootstrap (0 RPCs)
el('cf-bootstrap').textContent = JSON.stringify({ settings: sampleSettings, courses: sampleCourses });
const callsBeforeInline = rpcCalls;
pageCtx.bootForecast();
assert.strictEqual(rpcCalls, callsBeforeInline, 'inline #cf-bootstrap hydrates with 0 RPCs');
// Failure shows retry
el('cf-bootstrap').textContent = '';
failWith = 'boom';
els.loading.innerHTML = '';
pageCtx.window.onload();
assert(/could not be loaded/.test(els.loading.innerHTML) && /Try again/.test(els.loading.innerHTML), 'a failed request offers a retry');
// The Options filter follows optionOrder, whatever order optionLinks' keys arrive in (google.script.run can change it).
failWith = null;
const optionValues = () => (els['sidebar-filters'].innerHTML.match(/value="([^"]*)" class="filter-cb" data-category="option"/g) || []).map(x => x.split('"')[1]);
const scrambled = { GLOB: 'https://o/glob', INDG: 'https://o/indg', HEB: 'https://o/heb', MAGH: 'https://o/magh', ASCI: 'https://o/asci' };
const bootWith = settings => { el('cf-bootstrap').textContent = JSON.stringify({ settings: Object.assign({}, sampleSettings, settings), courses: sampleCourses }); pageCtx.bootForecast(); };
bootWith({ optionLinks: scrambled, optionOrder: ['MAGH', 'GLOB', 'ASCI', 'HEB', 'INDG'] });
assert.deepStrictEqual(optionValues(), ['MAGH', 'GLOB', 'ASCI', 'HEB', 'INDG'], 'the filter lists the options in optionOrder');
assert(els['sidebar-filters'].innerHTML.includes('href="https://o/magh"'), 'each option keeps its link');
bootWith({ optionLinks: scrambled });
assert.deepStrictEqual(optionValues(), ['GLOB', 'INDG', 'HEB', 'MAGH', 'ASCI'], 'with no list (a bundle cached before it was sent), the keys\' order');
bootWith({ optionLinks: scrambled, optionOrder: ['NOPE', 'ASCI', 'MAGH'] });
assert.deepStrictEqual(optionValues(), ['ASCI', 'MAGH', 'GLOB', 'INDG', 'HEB'], 'a listed code with no link is skipped, and unlisted options follow');
console.log('Student page: 11 checks pass');

// 11. Schedule dashboard: zero external CDNs, pure CSS Grid/SVG, time axis fits evening classes, pathway stays in the quarter, unreadable times are named.
const dashHtml = fs.readFileSync(path.join(DIR, 'ScheduleDashboard.html'), 'utf8');
assert(!/<script\b[^>]*\bsrc=|cdn\.plot\.ly|cdnjs\.cloudflare|code\.jquery\.com/i.test(dashHtml), 'ScheduleDashboard has zero Plotly/jQuery/Select2 external CDN dependencies');
const dashEls = {};
const dashEl = id => dashEls[id] || (dashEls[id] = { id, value: id === 'quarterFilter' ? 'AU' : 'ALL', innerHTML: '', textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {} }, addEventListener() {}, appendChild() {} });
const dashCtx = { console, document: { readyState: 'loading', addEventListener() {}, getElementById: dashEl, createElement: () => ({ value: '', textContent: '' }) }, google: { script: { run: {} } } };
vm.createContext(dashCtx);
vm.runInContext(pageScript('ScheduleDashboard.html'), dashCtx);
const parse = s => { const r = dashCtx.parseTimeData(s); return r && r.plotStr; };
assert.strictEqual(parse('10:30 AM'), '1970-01-01 10:30:00');
assert.strictEqual(parse('12:20 PM'), '1970-01-01 12:20:00');
assert.strictEqual(parse('18:30:00'), '1970-01-01 18:30:00', 'a 24-hour clock time');
assert.strictEqual(parse('TBA'), null, 'text that is not a time');
const course = (code, q, start, end) => ({ fullCode: code, quarter: q, prefix: code.split(' ')[0], level: '300', title: 'T', instructor: 'I', days: ['Mon'], start, end });
dashCtx.rawData = [course('ANTH 301', 'AU', '6:30 PM', '9:20 PM'), course('ANTH 301', 'WI', '10:30 AM', '11:20 AM'), course('ANTH 302', 'AU', 'TBA', 'TBA')];
vm.runInContext('rawData = this.rawData; selectedPathway = [];', dashCtx);
dashCtx.drawChart();
let layout = plain(vm.runInContext('lastLayout', dashCtx));
assert.deepStrictEqual(layout.axisRange, ['1970-01-01 08:00:00', '1970-01-01 22:00:00'], 'the axis stretches to a 9:20 PM end');
assert(layout.unreadable.includes('ANTH 302') && dashEls.chartDiv.innerHTML.includes('ANTH 302'), 'a course with an unreadable time is named');
vm.runInContext("selectedPathway = ['ANTH 301'];", dashCtx);
dashCtx.drawChart();
layout = plain(vm.runInContext('lastLayout', dashCtx));
assert.strictEqual(layout.totalBars, 1, 'the pathway check shows only the chosen quarter');
console.log('Schedule dashboard: 8 checks pass');

// ---------- Audit MUSTFIX regression checks (Nov 2026) ----------
// MUSTFIX #1: Empty options (or options without URLs) clears Ref_Options to headers only and succeeds.
{
  const mkRefSheet = (name, oldRows) => {
    const sh = { name, cleared: false, ops: [], getName: () => name, getLastRow: () => oldRows + 1, clear: () => { sh.cleared = true; sh.ops = []; } };
    sh.getRange = (r, c, nr, nc) => ({
      setValues: v => { sh.ops.push({ r, c, nr, nc, v }); return { setFontWeight: () => {} }; }
    });
    return sh;
  };
  const noOptSettings = Object.assign(JSON.parse(JSON.stringify(anthro)), { options: [] });
  const noOptTabRows = S('settingsRows_')(noOptSettings);
  const genEdSh = mkRefSheet('Ref_GenEd', 3);
  const optSh = mkRefSheet('Ref_Options', 12);
  ctx.SpreadsheetApp = {
    flush: () => {},
    getActiveSpreadsheet: () => ({
      getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => noOptTabRows }) }
        : n === 'Ref_GenEd' ? genEdSh : n === 'Ref_Options' ? optSh : null
    })
  };
  ctx.UrlFetchApp = { fetch: () => ({ getContentText: () => catalogHtml }) };
  vm.runInContext('settingsCache_ = null', ctx);
  ctx.console = quiet;
  const probs = plain(S('updateReferenceTabs_')());
  ctx.console = console;
  assert.deepStrictEqual(probs, [], 'no options configured: updateReferenceTabs_ succeeds with no problems');
  assert(optSh.cleared && optSh.ops.length === 1 && optSh.ops[0].v[0][0] === 'Course ID', 'Ref_Options is cleared to headers only');

  const urlLessSettings = Object.assign(JSON.parse(JSON.stringify(anthro)), { options: [{ code: 'MAGH', url: '' }] });
  const urlLessRows = S('settingsRows_')(urlLessSettings);
  const optSh2 = mkRefSheet('Ref_Options', 5);
  ctx.SpreadsheetApp = {
    flush: () => {},
    getActiveSpreadsheet: () => ({
      getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => urlLessRows }) }
        : n === 'Ref_GenEd' ? mkRefSheet('Ref_GenEd', 3) : n === 'Ref_Options' ? optSh2 : null
    })
  };
  vm.runInContext('settingsCache_ = null', ctx);
  ctx.console = quiet;
  assert.deepStrictEqual(plain(S('updateReferenceTabs_')()), [], 'options without URLs also clear Ref_Options cleanly');
  ctx.console = console;
  assert(optSh2.cleared && optSh2.ops.length === 1, 'url-less options clear Ref_Options to headers only');
}

// MUSTFIX #3: prefixCoursePattern_ boundaries & empty guard; scrapeMasterOptions_ HTML stripping & heading order.
{
  const emptyPat = S('prefixCoursePattern_')([]);
  assert.strictEqual('ANTH 203'.match(emptyPat), null, 'empty prefixes never match');
  const pat = S('prefixCoursePattern_')([{ prefix: 'ANTH' }, { prefix: 'ART' }]);
  assert.strictEqual('href="/files/anth2026-flyer.pdf" and part 101'.match(pat), null, 'URLs and word substrings do not match');
  assert.deepStrictEqual(plain('Take ANTH 203 and ART 101.'.match(pat)), ['ANTH 203', 'ART 101'], 'real courses still match');

  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => tabRows }) } : null }) };
  vm.runInContext('settingsCache_ = null', ctx);
  const reorderedPage = '<main><a href="/files/anth2026-flyer.pdf">Flyer</a><a href="/anth202">Link</a>' +
    '<h2>Choose one</h2><p>ANTH 201</p>' +
    '<h2>Core Coursework</h2><p>ARCHY 205</p>' +
    '<h2>Approved Electives</h2><p>BIO A 201</p></main>';
  const noCorePage = '<main><h2>Choose one</h2><p>ANTH 301</p><h2>Approved Electives</h2><p>ARCHY 302</p></main>';
  ctx.console = quiet;
  ctx.UrlFetchApp = {
    fetch: url => ({
      getContentText: () => /MAGH/.test(url) ? reorderedPage : /GLOB/.test(url) ? noCorePage : 'none'
    })
  };
  const out = plain(S('scrapeMasterOptions_')());
  ctx.console = console;
  const byOpt = code => Object.fromEntries(out.rows.filter(r => r[1] === code).map(r => [r[0], { Core: r[2], Reqd: r[3], Aprvd: r[4] }]));
  const maghMap = byOpt('MAGH');
  assert(!maghMap['ANTH 202'], 'href="/files/anth2026-flyer.pdf" and href="/anth202" do not create phantom courses');
  assert.deepStrictEqual(maghMap['ANTH 201'], { Core: false, Reqd: true, Aprvd: false }, 'Reqd before Core is classified as Reqd');
  assert.deepStrictEqual(maghMap['ARCHY 205'], { Core: true, Reqd: false, Aprvd: false }, 'Core after Reqd is classified as Core');
  assert.deepStrictEqual(maghMap['BIO A 201'], { Core: false, Reqd: false, Aprvd: true }, 'Approved after Core is classified as Aprvd');
  const globMap = byOpt('GLOB');
  assert.deepStrictEqual(globMap['ANTH 301'], { Core: false, Reqd: true, Aprvd: false }, 'Reqd without Core heading is classified as Reqd');
  assert.deepStrictEqual(globMap['ARCHY 302'], { Core: false, Reqd: false, Aprvd: true }, 'Aprvd without Core heading is classified as Aprvd');
}

// MUSTFIX #4 & #5: Whitespace trimming, blank prefix, zero-padded minutes, clean expectedStarts.
{
  const blankPreProbs = run([row(2, Object.assign({}, ok, { D: '' }))]);
  assert(blankPreProbs.some(p => p.level === 'Fix' && p.type === 'No prefix'), 'blank prefix on populated row is Fix');
  const spaceQProbs = run([row(2, Object.assign({}, ok, { B: 'AU ' }))]);
  assert(spaceQProbs.some(p => p.level === 'Fix' && p.type === 'Quarter has extra spaces'), 'trailing space on quarter is Fix');
  const spaceDayProbs = run([row(2, Object.assign({}, ok, { N: 'X ' }))]);
  assert(spaceDayProbs.some(p => p.level === 'Fix' && p.type === 'Day cell has extra spaces'), 'trailing space on day cell is Fix');

  assert(R().daysOverlap(['X ', '', '', '', ''], ['x', '', '', '', '']), 'daysOverlap trims whitespace');
  assert.strictEqual(R().formatMinutes(8 * 60 + 5), '8:05', 'single-digit minutes are zero-padded');
  assert.strictEqual(R().formatMinutes(10 * 60), '10:00', 'zero minutes are zero-padded');

  // End-to-end runScheduleChecks with trailing spaces and 8:05 start time.
  asUser('owner@uw.edu', 'owner@uw.edu');
  let conflictOut = null;
  const adminHeaders = plain(S('ADMIN_HEADINGS_'));
  const anthRows = [
    adminHeaders,
    [1, 'AU ', '2026 ', 'ANTH ', 203, 'A', 5, 'T1', 'I1', '', 1, '', 50, 'X ', '', 'X', '', '', t(8, 5), t(9, 25)],
    [1, 'AU', '2026', 'ANTH', 210, 'A', 5, 'T2', 'I2', '', 1, 1, 50, '', 'X', '', 'X', '', t(10, 0), t(11, 20)]
  ];
  const archyRows = [
    adminHeaders,
    [1, 'AU', '2026', 'ARCHY', 205, 'A', 5, 'T3', 'I3', '', 1, '', 50, 'X', '', 'X', '', '', t(8, 5), t(9, 25)]
  ];
  const reportSh = {
    clear() {},
    getRange: () => ({
      setValues: v => { conflictOut = v; },
      setValue: v => { conflictOut = [[v]]; },
      setFontWeight: () => ({ setBackground: () => {} })
    }),
    autoResizeColumns() {}
  };
  ctx.SpreadsheetApp = {
    getActiveSpreadsheet: () => ({
      getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => tabRows }) }
        : n === 'forAdminANTH' ? { getDataRange: () => ({ getValues: () => anthRows }) }
        : n === 'forAdminARCHY' ? { getDataRange: () => ({ getValues: () => archyRows }) }
        : n === 'Conflict Report' ? reportSh : null
    })
  };
  ctx.Logger = { log() {} };
  vm.runInContext('settingsCache_ = null', ctx);
  S('runScheduleChecks')();
  assert(conflictOut.some(r => r[0] === '200-level courses at the same time' && r[1] === 'AU 2026' && /ANTH 203 & ARCHY 205/.test(r[2])), 'trimmed AU / ANTH / X still detect 200-level conflict');
  const blockRow = conflictOut.find(r => r[0] === 'Block schedule: start times' && r[2] === 'ANTH 203');
  assert(blockRow && /starts at 8:05\./.test(blockRow[3]) && /Expected: 8:30, 10:00, 11:30, 13:00$/.test(blockRow[3]), 'block report formats 8:05 and clean expectedStarts');
  assert(!conflictOut.some(r => r[2] === 'ANTH 210'), '80-minute class at 10:00 has no block violation');

  // Learning Spaces Policy additions: 110 minutes at 1:30, day patterns, the 12% per-hour limit.
  anthRows.push([1, 'AU', '2026', 'ANTH', 330, 'A', 5, 'T4', 'I4', '', 0, '', 40, 'X', '', '', 'X', '', t(13, 30), t(15, 20)]);
  vm.runInContext('settingsCache_ = null', ctx);
  S('runScheduleChecks')();
  assert(!conflictOut.some(r => r[0] === 'Block schedule: start times' && r[2] === 'ANTH 330'), '110-minute class at 1:30 is allowed');
  assert(conflictOut.some(r => r[0] === 'Block schedule: days' && r[2] === 'ANTH 330' && /Meets M\/Th/.test(r[3])), 'M/Th is not an allowed two-day pattern');
  const dp = R().dayPatternProblem;
  assert.strictEqual(dp(['X', '', 'X', '', 'X'], 40), '', 'M/W/F');
  assert(/must be M\/W\/F/.test(dp(['X', 'X', '', 'X', ''], 40)), 'M/T/Th');
  for (const two of [['X', '', 'X', '', ''], ['X', '', '', '', 'X'], ['', '', 'X', '', 'X'], ['', 'X', '', 'X', '']]) assert.strictEqual(dp(two, 40), '', 'allowed pair ' + two.join(''));
  assert(/250 or more seats must be T\/Th/.test(dp(['X', '', 'X', '', ''], 300)), 'big class on M/W');
  assert.strictEqual(dp(['', 'X', '', 'X', ''], 300), '', 'big class on T/Th');
  assert.strictEqual(dp(['X', 'Q', 'X', '', 'X'], 40), '', 'quiz days are not meetings');
  assert.strictEqual(dp(['X', 'X', 'X', 'X', ''], 40) + dp(['', '', '', 'X', ''], 40) + dp(['X', 'X', 'X', 'X', 'X'], 40), '', 'one, four and five meetings are not flagged');
  assert.strictEqual(S('seatCount_')('30/15'), 45); assert.strictEqual(S('seatCount_')(40), 40); assert.strictEqual(S('seatCount_')(''), null);
  // 12%: with under 50 hours the limit is 6 per hour. Seven M/W/F 9:30 classes put 7 hours in each of Mon, Wed and Fri 9:30.
  const mk = (n, joint, days) => ({ fullName: 'ANTH ' + n, joint: joint || '', days: days || ['X', '', 'X', '', 'X'], start: 570, end: 620 });
  const hd = R().hourDistribution;
  const seven = [301, 302, 303, 304, 305, 306, 307].map(n => mk(n));
  assert.deepStrictEqual(plain(hd(seven)).map(p => p.detail.split(':')[0] + ':' + p.detail.split(':')[1].slice(0, 2)), ['Mon 9:30', 'Wed 9:30', 'Fri 9:30'], 'seven classes in one hour exceed a limit of 6');
  assert(/7 of 21 weekly hours; the limit is 6/.test(plain(hd(seven))[0].detail), 'passing time makes each meeting a full hour');
  assert.deepStrictEqual(plain(hd(seven.slice(0, 6))), [], 'six is within the limit');
  assert.deepStrictEqual(plain(hd(seven.slice(0, 6).concat([mk(560, 'ANTH 306')]))), [], 'a withered partner meeting together counts once');
  // P3's results, pinned: the expected arrays below are what hourDistribution gave before its count moved into
  // hourTally for the hour-load meter (20 December 2026), with and without a catalog pair. Friday's sections come first,
  // so its hour comes first: P3 lists hours in the order the sections first reach them.
  const MWd = ['X', '', 'X', '', ''], Fd = ['', '', '', '', 'X'];
  const gold = [
    { id: 'g5', fullName: 'ARCHY 450', joint: '', days: Fd, start: 810, end: 980 }, { id: 'g6', fullName: 'ARCHY 550', joint: '', days: Fd, start: 810, end: 980 },
    ...[401, 402, 403, 404, 405].map((n, i) => ({ id: 'k' + i, fullName: 'BIO A ' + n, joint: '', days: Fd, start: 810, end: 860 })),
    { id: 'g1', fullName: 'ANTH 301', joint: '', days: MWd, start: 570, end: 620 }, { id: 'g2', fullName: 'ANTH 301', joint: '', days: MWd, start: 570, end: 620 },
    { id: 'g3', fullName: 'ARCHY 301', joint: 'ANTH 301', days: MWd, start: 570, end: 620 }, { id: 'g4', fullName: 'ANTH 302', joint: '', days: MWd, start: 600, end: 680 },
    ...[303, 304, 305, 306, 307, 308].map((n, i) => ({ id: 'h' + i, fullName: 'ANTH ' + n, joint: '', days: MWd, start: 570, end: 620 })),
    { id: 'n1', fullName: 'ANTH 309', joint: '', days: MWd, start: null, end: null }, { id: 'n2', fullName: 'ANTH 310', joint: '', days: ['', 'Q', '', '', ''], start: 570, end: 620 }];
  const goldPairs = { 'ARCHY 450': { 'ARCHY 550': true }, 'ARCHY 550': { 'ARCHY 450': true } };
  const p3 = (slot, ids, courses, hours, totalHours) => ({ slot, ids, courses, hours, totalHours, cap: 6,
    detail: slot + ' hour: ' + hours + ' of ' + totalHours + ' weekly hours; the limit is 6 (12%, at least 50 hours assumed). Classes in non-general-assignment rooms are not counted.' });
  const mw930 = ['g1', 'g2', 'g3', 'g4', 'h0', 'h1', 'h2', 'h3', 'h4', 'h5'], mwNames = 'ANTH 301/ARCHY 301, ANTH 302, ANTH 303, ANTH 304, ANTH 305, ANTH 306, ANTH 307, ANTH 308';
  assert.deepStrictEqual(plain(hd(gold, goldPairs)), [p3('Mon 9:30', mw930, mwNames, 7.5, 25), p3('Wed 9:30', mw930, mwNames, 7.5, 25)],
    'P3 as before: two sections, a joint partner and a catalog pair each meet once; Friday 1:30 at the limit; no time or a Q day not counted');
  assert.deepStrictEqual(plain(hd(gold)), [p3('Fri 13:30', ['g5', 'g6', 'k0', 'k1', 'k2', 'k3', 'k4'], 'ARCHY 450, ARCHY 550, BIO A 401, BIO A 402, BIO A 403, BIO A 404, BIO A 405', 7, 28),
    p3('Mon 9:30', mw930, mwNames, 7.5, 28), p3('Wed 9:30', mw930, mwNames, 7.5, 28)], 'P3 as before without the pair: Friday over, and first');
  // The hour-load meter's numbers (PLAN.md, step 7): every hour of the week, from the count P3 makes.
  const hl = (cs, pairs) => plain(R().hourLoad(cs, pairs));
  const none = hl([]);
  assert.deepStrictEqual([none.totalHours, none.cap, none.hours.length, none.hours.filter(h => h.hours || h.over || h.ids.length || h.courses).length],
    [0, 6, 50, 0], 'no classes: 50 empty hours, and the limit of 6 that 50 assumed hours give');
  assert.deepStrictEqual([none.hours[0], none.hours[9].slot, none.hours[10].slot, none.hours[49]],
    [{ slot: 'Mon 8:30', day: 0, start: 510, hours: 0, ids: [], courses: '', over: false }, 'Mon 17:30', 'Tue 8:30',
      { slot: 'Fri 17:30', day: 4, start: 1050, hours: 0, ids: [], courses: '', over: false }], 'Monday 8:30 AM first, ten hours a day, Friday 5:30 PM last');
  const ids7 = seven.map((c, i) => Object.assign({ id: 's' + i }, c));
  const load7 = hl(ids7), at = (load, slot) => load.hours.find(h => h.slot === slot);
  assert.deepStrictEqual([load7.totalHours, load7.cap, at(load7, 'Mon 9:30').hours, at(load7, 'Mon 9:30').over, at(load7, 'Tue 9:30').hours, at(load7, 'Mon 10:30').hours],
    [21, 6, 7, true, 0, 0], 'seven M/W/F 9:30 classes: 7 hours in Mon 9:30, over the limit of 6; none on Tuesday or at 10:30');
  assert.deepStrictEqual([at(load7, 'Fri 9:30').ids, at(load7, 'Fri 9:30').courses], [ids7.map(c => c.id), seven.map(c => c.fullName).join(', ')], 'the sections and courses of an hour');
  assert.deepStrictEqual(load7.hours.filter(h => h.over).map(h => [h.slot, h.ids]), plain(hd(ids7)).map(p => [p.slot, p.ids]), 'over: the hours P3 names, with its sections');
  const load6 = hl(seven.slice(0, 6));
  assert.deepStrictEqual([at(load6, 'Wed 9:30').hours, load6.cap, load6.hours.filter(h => h.over).length], [6, 6, 0], 'six hours is at the limit, not over it');
  // Passing time: a 10:00 to 11:20 class ends at 11:30 with it, so it fills half of the 9:30 hour and all of the 10:30 hour.
  const split = hl([{ id: 'p', fullName: 'ANTH 330', joint: '', days: ['', 'X', '', '', ''], start: 600, end: 680 }]);
  assert.deepStrictEqual([split.totalHours, at(split, 'Tue 9:30').hours, at(split, 'Tue 10:30').hours, at(split, 'Tue 11:30').hours], [1.5, 0.5, 1, 0],
    'the 10 minutes of passing time count toward the class before them');
  // Two sections of one course at one time count once; a pair from the catalog counts once only when pairs are given.
  const twice = [{ id: 'a', fullName: 'ARCHY 450', joint: '', days: ['X', '', '', '', ''], start: 630, end: 680 },
    { id: 'b', fullName: 'ARCHY 450', joint: '', days: ['X', '', '', '', ''], start: 630, end: 680 },
    { id: 'c', fullName: 'ARCHY 550', joint: '', days: ['X', '', '', '', ''], start: 630, end: 680 }];
  assert.deepStrictEqual([at(hl(twice.slice(0, 2)), 'Mon 10:30').hours, at(hl(twice.slice(0, 2)), 'Mon 10:30').courses, at(hl(twice), 'Mon 10:30').hours,
    at(hl(twice, { 'ARCHY 450': { 'ARCHY 550': true }, 'ARCHY 550': { 'ARCHY 450': true } }), 'Mon 10:30').courses],
    [1, 'ARCHY 450', 2, 'ARCHY 450/ARCHY 550'], 'sections that meet together count once');
  // The limit: 12% of the week's hours, at least 50 assumed, rounded up. 50 hours give 6; 51 give 7 (6.12 rounded up).
  const week = n => Array.from({ length: n }, (_, i) => ({ id: 'w' + i, fullName: 'ANTH ' + (400 + i), joint: '', days: ['X', '', '', '', ''].map((d, k) => k === i % 5 ? 'X' : ''),
    start: 510 + 60 * (Math.floor(i / 5) % 10), end: 560 + 60 * (Math.floor(i / 5) % 10) }));
  assert.deepStrictEqual([50, 51, 100].map(n => [hl(week(n)).totalHours, hl(week(n)).cap]), [[50, 6], [51, 7], [100, 12]], 'the limit for 50, 51 and 100 weekly hours');
  const tw = R().termHourLoad;
  assert.deepStrictEqual([plain(tw(ids7.slice(0, 6).concat([Object.assign({}, ids7[6], { exempt: true })]), {})).hours.filter(h => h.over).length,
    at(plain(tw(twice.slice(0, 1).concat(twice.slice(2)), { genEdRows: [['ARCHY 450', '', '', '', 'Lab Methods'], ['ARCHY 550', '', '', '', 'Lab  methods']] })), 'Mon 10:30').hours],
    [0, 1], 'termHourLoad: a class in an exempt room is not counted, and a catalog pair from settings counts once');

  // Non-general-assignment rooms are exempt from blocks, day patterns and the hour limit.
  const ex = (t, l) => S('isExemptRoom_')(t, l || ['DEN 313', 'DEN 403', 'DEN 410']);
  for (const yes of ['DEN 403', 'Denny 403', 'DEN403', 'den  410', 'DEN 313']) assert(ex(yes), yes + ' is exempt');
  for (const no of ['DEN 303', '', 'GA assign', 'room in Denny', 'DEN 403/SMI 102', 'Burke classroom secured', 'BRK 007']) assert(!ex(no), JSON.stringify(no) + ' is not exempt');
  assert(ex('BRK 7', ['BRK 007']) && ex('Burke 007', ['BRK 007']), 'Burke rooms with and without leading zeros');
  assert(ex('Burke classroom secured', ['BRK']) && ex('BRK 007/BRK 008', ['BRK']), 'a bare building code covers the building');
  assert(!ex('DEN 403', []), 'an empty list exempts nothing');
  // Rooms are read from the planning sheets: the assigned-room column, else the room-request column.
  const planHead = ['', 'Quarter', 'Year', 'Prefix', 'Course #', 'Section', 'Credits', 'Title', 'Instructor', 'Joint/Withered', '# TAs', '# Readers', 'Enrollment',
    'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Time Start', 'Time End', 'Assigned Room', 'Room Request', 'DEN403'];
  const planRow = (q, y, n, sec, room, req) => ['', q, y, 'ANTH', n, sec, '5', 'T', 'I', '', '', '', '', '', '', '', '', '', '', '', room, req, ''];
  const planVals = [planHead, planRow('AU', '2026', '330', 'A', '', 'DEN 403'), planRow('WI', '2027', '331', 'A', 'SMI 102', 'DEN 403'), planRow('SP', '2027', '332', 'B', '', '')];
  const savedApp = ctx.SpreadsheetApp;
  ctx.SpreadsheetApp = {
    getActiveSpreadsheet: () => savedApp.getActiveSpreadsheet(),
    openById: () => ({ getSheetByName: n => n === '2026-27' ? { getLastRow: () => planVals.length, getLastColumn: () => planHead.length,
      getRange: () => ({ getDisplayValues: () => planVals }) } : null })
  };
  const fakeSs = { getSheetByName: n => n === 'Dashboard' ? { getRange: a => ({ getDisplayValue: () => a === 'B4' ? '2026-27' : '' }) } : null };
  vm.runInContext('settingsCache_ = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_)); settingsCache_.prefixes = [{ prefix: "ANTH", sheetId: "' + 'x'.repeat(40) + '", catalogUrl: "" }];', ctx);
  const roomsRead = plain(S('planningRooms_')(fakeSs));
  vm.runInContext('settingsCache_ = null', ctx);
  assert.deepStrictEqual(roomsRead, { 'AU|2026|ANTH|330|A': { room: 'DEN 403', requested: true }, 'WI|2027|ANTH|331|A': { room: 'SMI 102', requested: false } },
    'assigned room first, then the request (marked requested); blank rows left out: ' + JSON.stringify(roomsRead));
  // A tab without # Readers in L: rooms are not read (the room columns would be one place off).
  planVals[0] = planHead.slice(0, 11).concat(planHead.slice(12));
  vm.runInContext('settingsCache_ = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_)); settingsCache_.prefixes = [{ prefix: "ANTH", sheetId: "' + 'x'.repeat(40) + '", catalogUrl: "" }];', ctx);
  assert.deepStrictEqual(plain(S('planningRooms_')(fakeSs)), {}, 'no rooms from a tab without # Readers');
  vm.runInContext('settingsCache_ = null', ctx);
  planVals[0] = planHead;
  ctx.SpreadsheetApp = savedApp;
  // End to end: ANTH 330 (M/Th, a day-pattern violation in a general classroom) is exempt in DEN 403.
  vm.runInContext('var planningRoomsSaved_ = planningRooms_; planningRooms_ = function() { return { "AU|2026|ANTH|330|A": { room: "DEN 403", requested: false } }; };', ctx);
  vm.runInContext('settingsCache_ = null', ctx);
  S('runScheduleChecks')();
  vm.runInContext('planningRooms_ = planningRoomsSaved_;', ctx);
  assert(!conflictOut.some(r => r[2] === 'ANTH 330' && /Day Pattern|Block/.test(r[0])), 'a class in DEN 403 is exempt from day patterns and blocks');
  assert(conflictOut.some(r => r[0] === '200-level courses at the same time'), 'overlap checks still run');
}

// MUSTFIX #6: Joint-listing prefixes, meetTogether_ boundaries/spaces, checkPartners_ multi-section, missing end time, Data Check Value text format.
{
  for (const goodJoint of ['G H 101', 'B H 311', 'E E 215', 'A A 210', 'M E 230', 'CS&SS 523']) {
    assert.deepStrictEqual(run([row(2, Object.assign({}, ok, { J: goodJoint }))]), [], 'DataCheck accepts joint prefix ' + goodJoint);
  }
  assert(types(run([row(2, Object.assign({}, ok, { J: 'A 524' }))])).includes('Joint/withered does not name a course with its prefix'), 'single letter without second token still flagged');
  const rulesSrc = fs.readFileSync(path.join(DIR, 'PlanningRules.gs'), 'utf8');
  const jRuleMatch = rulesSrc.match(/REGEXMATCH\(TO_TEXT\(J2\),"([^"]+)"\)/);
  assert(jRuleMatch, 'PlanningRules J regex found');
  const jRe = new RegExp(jRuleMatch[1].replace(/\\\\/g, '\\'));
  for (const goodJoint of ['G H 101', 'B H 311', 'E E 215', 'CS&SS 523']) assert(jRe.test(goodJoint), 'PlanningRules accepts ' + goodJoint);
  assert(!jRe.test('524'), 'PlanningRules rejects bare number');

  assert(together({ fullName: 'BIO A 482', joint: '' }, { fullName: 'BIOA 482', joint: '' }), 'BIO A and BIOA same course match');
  assert(together({ fullName: 'ANTH 482', joint: 'BIOA 482' }, { fullName: 'BIO A 482', joint: '' }), 'joint BIOA matches BIO A');
  assert(together({ fullName: 'ANTH 482', joint: 'BIO A 482' }, { fullName: 'BIOA 482', joint: '' }), 'joint BIO A matches BIOA');
  assert(!together({ fullName: 'ANTH 301', joint: 'BIO A 301' }, { fullName: 'A 301', joint: '' }), 'A 301 does not false-match inside BIO A 301');
  assert(!together({ fullName: 'ANTH 101', joint: 'G H 101' }, { fullName: 'H 101', joint: '' }), 'H 101 does not false-match inside G H 101');
  assert(together({ fullName: 'ANTH 523', joint: 'Joint with CS&SS 523' }, { fullName: 'CS&SS 523', joint: '' }), 'CS&SS joint listing matches');

  const multiSec = plain(S('checkPartners_')([{ y0: 2026, rows: [
    row(2, Object.assign({}, ok, { D: 'ANTH', E: 203, J: 'ARCHY 203', S: t(10, 30), T: t(11, 20) })),
    row(3, Object.assign({}, ok, { D: 'ARCHY', E: 203, F: 'A', J: '', S: t(9, 30), T: t(10, 20) })),
    row(4, Object.assign({}, ok, { D: 'ARCHY', E: 203, F: 'B', J: '', S: t(10, 30), T: t(11, 20) })),
    row(5, Object.assign({}, ok, { D: 'ANTH', E: 204, J: 'ARCHY 203', S: t(13, 30), T: t(14, 20) }))
  ] }], ['ANTH', 'ARCHY', 'BIO A']));
  assert.deepStrictEqual(multiSec.map(p => p.rowNum + ' ' + p.type), ['5 Linked course starts at a different time'], 'checkPartners_ checks all partner sections, not only hits[0]');

  const noEndProbs = run([row(2, Object.assign({}, ok, { T: '' }))]);
  assert(noEndProbs.some(p => p.level === 'Fix' && p.type === 'Missing end time'), 'missing end time is flagged as Fix');

  // writeDataCheck_ sets plain-text @ format on column 7 before writing values and neutralizes formula-like values.
  const dcEvents = [];
  const dcSheet = {
    clear() {},
    getRange: (r, c, nr, nc) => ({
      setNumberFormat: fmt => { dcEvents.push({ op: 'fmt', r, c, nr, nc, fmt }); return { setValues: () => {} }; },
      setValues: v => { dcEvents.push({ op: 'vals', r, c, nr, nc, v }); return { setFontWeight: () => {} }; },
      setFontWeight() {},
      setWrapStrategy() {},
      setHorizontalAlignment() {}
    }),
    autoResizeColumns() {},
    setColumnWidth() {}
  };
  ctx.Utilities = { formatDate: () => '2026-11-30 12:00' };
  ctx.Session = { getScriptTimeZone: () => 'America/Los_Angeles' };
  ctx.SpreadsheetApp = { WrapStrategy: { OVERFLOW: 'OVERFLOW' } };
  S('writeDataCheck_')({ getSheetByName: () => dcSheet, setActiveSheet() {} }, [
    { level: 'Check', type: 'Enrollment became a date', sheet: 'ANTH', tab: '2026-27', rowNum: 2, course: 'AU ANTH 203', value: '10/10', url: 'https://example/1',
      dismissed: 'Dismissed: different students (ed@uw.edu, 2026-12-17)' },
    { level: 'Fix', type: 'Start time is text, not a time', sheet: 'ANTH', tab: '2026-27', rowNum: 3, course: 'AU ANTH 204', value: '=1+1', url: '' }
  ], []);
  const fmtIdx = dcEvents.findIndex(e => e.op === 'fmt' && e.c === 7 && e.fmt === '@');
  const bodyIdx = dcEvents.findIndex(e => e.op === 'vals' && e.nc === 9 && e.nr === 2);
  // The Dismissed column (step 6, sixth part) has a heading, and the planner's text on a dismissed row only.
  assert(dcEvents.some(e => e.op === 'vals' && e.nr === 1 && e.nc === 9 && e.v[0][8] === 'Dismissed'), 'the Dismissed heading in column I');
  assert(fmtIdx !== -1 && bodyIdx !== -1 && fmtIdx < bodyIdx, 'Value column gets @ number format before setValues');
  const writtenBody = dcEvents[bodyIdx].v;
  assert.strictEqual(writtenBody[0][6], "'=1+1", 'formula-like Value is escaped as text');
  assert.strictEqual(writtenBody[1][6], '10/10', 'date-like Value 10/10 is written to @ formatted column');
  assert.strictEqual(writtenBody[1][7], '=HYPERLINK("https://example/1","Open")', 'Open hyperlink formula is preserved');
  assert.deepStrictEqual(writtenBody.map(r => r[8]), ['', 'Dismissed: different students (ed@uw.edu, 2026-12-17)'], 'the dismissal in column I, blank elsewhere');
}

// MUSTFIX #7: checkSetup HTTP error handling & mainContent_, needsAllowAccess_ distinguishes #REF! from #N/A.
{
  assert(S('needsAllowAccess_')('#REF!'), '#REF! needs Allow access');
  assert(!S('needsAllowAccess_')('#N/A'), '#N/A from empty QUERY does not need Allow access');
  assert(!S('needsAllowAccess_')('1'), 'loaded data does not need Allow access');

  asUser('owner@uw.edu', 'owner@uw.edu');
  var tplHead = goodRow;
  const fakeDash = { getRange: a => ({ getDisplayValue: () => a === 'B4' ? '2026-27' : '' }) };
  ctx.SpreadsheetApp = {
    getActiveSpreadsheet: () => ({
      getOwner: () => ({ getEmail: () => 'owner@uw.edu' }),
      getSheetByName: n => n === 'Dashboard' ? fakeDash : null
    }),
    openById: () => ({ getName: () => 'Tpl', getSheets: () => [{ getName: () => '2027-28', getRange: () => ({ getDisplayValues: () => [tplHead] }) }] })
  };
  ctx.UrlFetchApp = {
    fetch: url => {
      if (/crscat\/$/.test(url)) return { getResponseCode: () => 200, getContentText: () => '<a href="anthro.html">Anthropology (ANTH)</a>' };
      if (/missing/.test(url)) return { getResponseCode: () => 404, getContentText: () => 'Not found ANTH 203' };
      if (/menu-only/.test(url)) return { getResponseCode: () => 200, getContentText: () => '<nav>ANTH 203</nav><main><a href="/anth2026.pdf">PDF</a></main>' };
      return { getResponseCode: () => 200, getContentText: () => '<main>Core Coursework ANTH 203</main>' };
    }
  };
  const checkRes = plain(S('checkSetup')({
    department: 'Anthropology',
    prefixes: [{ prefix: 'ANTH', mode: 'make' }],
    options: [
      { code: 'BAD', url: 'https://anthro.washington.edu/missing' },
      { code: 'MENU', url: 'https://anthro.washington.edu/menu-only' },
      { code: 'GOOD', url: 'https://anthro.washington.edu/good' }
    ]
  }));
  assert(checkRes.items.some(i => i.level === 'error' && /Option BAD.*HTTP 404/.test(i.text)), '404 option page is reported as error');
  assert(checkRes.items.some(i => i.level === 'warn' && /Option MENU.*no course numbers/.test(i.text)), 'checkSetup ignores nav and href attributes');
  assert(checkRes.items.some(i => i.level === 'ok' && /Option GOOD.*1 course numbers/.test(i.text)), 'valid option page reports ok');
  assert(checkRes.items.some(i => i.level === 'ok' && /ANTH: a planning sheet will be made from the template/.test(i.text)), 'a template with # Readers in L passes');
  tplHead = noReaders;
  const oldTpl = plain(S('checkSetup')({ department: 'Anthropology', prefixes: [{ prefix: 'ANTH', mode: 'make' }], options: [] }));
  assert(oldTpl.items.some(i => i.level === 'error' && /planning template's 2027-28 tab has no # Readers column in L/.test(i.text)), 'a template without # Readers is refused');
  tplHead = goodRow;
}

// MUSTFIX #8: ScheduleDashboard overlapping same-level lanes, swapped AM/PM rejection, post-11 PM axis cap.
{
  dashEl('quarterFilter').value = 'AU';
  dashEl('prefixFilter').value = 'ALL';
  dashCtx.rawData = [
    course('ANTH 301', 'AU', '10:30 AM', '12:20 PM'),
    course('ANTH 302', 'AU', '10:30 AM', '11:20 AM'),
    course('ANTH 303', 'AU', '11:30 AM', '12:20 PM'),
    course('ANTH 304', 'AU', '1:30 PM', '10:20 AM'), // swapped AM/PM -> negative duration
    course('ANTH 305', 'AU', '10:30 PM', '11:30 PM')  // post-11 PM
  ];
  vm.runInContext('rawData = this.rawData; selectedPathway = [];', dashCtx);
  dashCtx.drawChart();
  const layout2 = plain(vm.runInContext('lastLayout', dashCtx));
  assert.strictEqual(layout2.lanesByDay.Mon.length, 2, 'overlapping courses split into 2 lanes and pack non-overlapping course into lane 1');
  assert(layout2.unreadable.includes('ANTH 304') && dashEls.chartDiv.innerHTML.includes('ANTH 304'), 'swapped AM/PM course is reported as unreadable');
  assert(!dashEls.chartDiv.innerHTML.includes('data-code="ANTH 304"'), 'swapped AM/PM course is not drawn as a backwards bar');
  assert.deepStrictEqual(layout2.axisRange, ['1970-01-01 08:00:00', '1970-01-02 00:00:00'], 'axis extends to 24:00 so post-11 PM classes are not clipped');
}

// MUSTFIX #9: SetupForm references README Part 4, not nonexistent Part 5.
{
  const setupHtml = fs.readFileSync(path.join(DIR, 'SetupForm.html'), 'utf8');
  assert(setupHtml.includes('(README, Part 4)') && !setupHtml.includes('Part 5'), 'SetupForm cites README Part 4');
}
console.log('Audit MUSTFIX regressions: all checks pass');

// ---------- Wave AW Part 1 (SEC-06): XFrameOptionsMode.DEFAULT & HTTPS URL allowlists ----------
{
  const codeGs = fs.readFileSync(path.join(DIR, 'Code.gs'), 'utf8');
  assert(!codeGs.includes('XFrameOptionsMode.ALLOWALL'), 'Code.gs must not use XFrameOptionsMode.ALLOWALL');
  assert((codeGs.match(/XFrameOptionsMode\.DEFAULT/g) || []).length >= 2, 'Code.gs must set XFrameOptionsMode.DEFAULT on both HTML views');

  // safeForecastUrl_ allows https:// only
  assert.strictEqual(S('safeForecastUrl_')('https://washington.edu/catalog'), 'https://washington.edu/catalog');
  assert.strictEqual(S('safeForecastUrl_')('javascript:alert(1)'), '');
  assert.strictEqual(S('safeForecastUrl_')('http://insecure.example/'), '');
  assert.strictEqual(S('safeForecastUrl_')('data:text/html,evil'), '');

  // checkSetup rejects javascript: or non-https webAppUrl / catalogUrl / option url with error level
  const badCheck = plain(S('checkSetup')({
    department: 'Anth',
    webAppUrl: 'javascript:alert(1)',
    prefixes: [{ prefix: 'ANTH', mode: 'make', catalogUrl: 'javascript:alert(2)' }],
    options: [{ code: 'BAD', url: 'http://evil.example/opt' }]
  }));
  assert(badCheck.items.some(i => i.level === 'error' && /web page address must start with https:\/\/script\.google\.com/i.test(i.text)), 'Invalid webAppUrl must fail checkSetup with error');
  assert(badCheck.items.some(i => i.level === 'error' && /catalog page address must start with https:\/\//i.test(i.text)), 'Non-HTTPS catalogUrl must fail checkSetup with error');
  assert(badCheck.items.some(i => i.level === 'error' && /Option BAD.*https:\/\//i.test(i.text)), 'Non-HTTPS option URL must fail checkSetup with error');

  const indexHtml = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8');
  assert(indexHtml.includes('function safeHref('), 'Index.html must define safeHref guard');
  const setupHtml = fs.readFileSync(path.join(DIR, 'SetupForm.html'), 'utf8');
  assert(setupHtml.includes('function safeHttpsUrl('), 'SetupForm.html must define safeHttpsUrl guard');
}
console.log('Wave AW Part 1 (SEC-06): all checks pass');

// ---------- Wave AX Part 3: CacheService snapshot, invalidation, pre-warmer, batchGet ----------
{
  const cacheStore = {};
  ctx.CacheService = {
    getScriptCache: () => ({
      get: k => Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null,
      getAll: keys => { const o = {}; keys.forEach(k => { if (Object.prototype.hasOwnProperty.call(cacheStore, k)) o[k] = cacheStore[k]; }); return o; },
      put: (k, v) => { cacheStore[k] = String(v); },
      putAll: obj => { Object.keys(obj).forEach(k => { cacheStore[k] = String(obj[k]); }); },
      remove: k => { delete cacheStore[k]; },
      removeAll: keys => { keys.forEach(k => delete cacheStore[k]); }
    })
  };
  ctx.Utilities = undefined; // Test plain chunked fallback
  const bigObj = { settings: { department: 'Anth' }, courses: [{ title: 'A'.repeat(95000) }] };
  assert.strictEqual(S('cfPutCache_')('CF_PUB_FORECAST_V1', bigObj, 1200), true, 'multi-chunk cfPutCache_ succeeds');
  assert(cacheStore['CF_PUB_FORECAST_V1_0'] && cacheStore['CF_PUB_FORECAST_V1_1'], 'payload over 88KB splits across chunks');
  const got = plain(S('cfGetCache_')('CF_PUB_FORECAST_V1'));
  assert.strictEqual(got.courses[0].title.length, 95000, 'cfGetCache_ reassembles multi-chunk payload');
  S('clearForecastCache_')();
  assert.strictEqual(S('cfGetCache_')('CF_PUB_FORECAST_V1'), null, 'clearForecastCache_ evicts cached snapshot');

  // Business-hours window check (America/Los_Angeles M-F 07:00-18:59)
  // Wed 2026-12-09 18:00 UTC = 10:00 AM PST (inside)
  assert.strictEqual(S('cfIsBusinessHours_')(new Date('2026-12-09T18:00:00Z')), true, 'Weekday 10 AM Pacific is business hours');
  // Wed 2026-12-09 06:00 UTC = Tue 10:00 PM PST (outside)
  assert.strictEqual(S('cfIsBusinessHours_')(new Date('2026-12-09T06:00:00Z')), false, 'Weekday 10 PM Pacific is outside business hours');
  // Sun 2026-12-13 18:00 UTC = Sun 10:00 AM PST (outside)
  assert.strictEqual(S('cfIsBusinessHours_')(new Date('2026-12-13T18:00:00Z')), false, 'Sunday 10 AM Pacific is outside business hours');

  // Verify invalidation hooks wired into Settings.gs, Setup.gs, Scraper.gs and prewarm menu in Conflict Report Script.gs
  assert(fs.readFileSync(path.join(DIR, 'Settings.gs'), 'utf8').includes('clearForecastCache_()'), 'Settings.gs invalidates public cache');
  assert(fs.readFileSync(path.join(DIR, 'Setup.gs'), 'utf8').includes('clearForecastCache_()'), 'Setup.gs invalidates public cache');
  assert(fs.readFileSync(path.join(DIR, 'Scraper.gs'), 'utf8').includes('clearForecastCache_()'), 'Scraper.gs invalidates public cache');
  const menuSrc = fs.readFileSync(path.join(DIR, 'Conflict Report Script.gs'), 'utf8');
  assert(menuSrc.includes('installForecastPrewarmTrigger') && menuSrc.includes('clearForecastCache'), 'Menu exposes cache clear and pre-warmer controls');
}
console.log('Wave AX Part 3: all checks pass');

// ---------- Wave AW Part 3: SSRF allowlist (*.washington.edu) & formula-injection neutralization ----------
{
  assert.strictEqual(S('cfIsAllowedFetchUrl_')('https://www.washington.edu/students/crscat/anthro.html'), true);
  assert.strictEqual(S('cfIsAllowedFetchUrl_')('https://anthro.washington.edu/magh'), true);
  assert.strictEqual(S('cfIsAllowedFetchUrl_')('https://evil.example/washington.edu'), false, 'Non-UW host rejected');
  assert.strictEqual(S('cfIsAllowedFetchUrl_')('http://www.washington.edu/insecure'), false, 'HTTP rejected');

  assert.strictEqual(S('cfSanitizeCell_')('=IMPORTDATA("http://evil")'), "'=IMPORTDATA(\"http://evil\")");
  assert.strictEqual(S('cfSanitizeCell_')('+123'), "'+123");
  assert.strictEqual(S('cfSanitizeCell_')('ANTH 201'), 'ANTH 201');

  const ssrfCheck = plain(S('checkSetup')({
    department: 'Anth',
    prefixes: [{ prefix: 'ANTH', mode: 'make' }],
    options: [{ code: 'SSRF', url: 'https://evil.example/internal' }]
  }));
  assert(ssrfCheck.items.some(i => i.level === 'error' && /washington\.edu/i.test(i.text)), 'checkSetup blocks non-washington.edu option URLs');
}
console.log('Wave AW Part 3 (SSRF & SEC-18): all checks pass');

// ---------- Wave AW Part 4: Pinned appsscript.json, requireDirectRun_ handler check, internal _ helpers, rel=noopener noreferrer ----------
{
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'appsscript.json'), 'utf8'));
  assert(Array.isArray(manifest.oauthScopes) && manifest.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets'), 'appsscript.json pins least-privilege scopes');
  assert(!manifest.oauthScopes.some(s => /drive|gmail|documents/i.test(s)), 'appsscript.json excludes unused Drive/Gmail/Docs scopes');
  assert.strictEqual(manifest.webapp && manifest.webapp.access, 'DOMAIN');

  // Internal helpers renamed with trailing _
  ['getGenEdMap_', 'getOptionsMap_', 'getMinutesFromMidnight_', 'planRules_', 'rules_'].forEach(fn => {
    assert(fnNames[fn], fn + ' must be defined with trailing underscore');
    assert(!fnNames[fn.slice(0, -1)], fn.slice(0, -1) + ' must not be exposed without trailing underscore');
  });

  // requireDirectRun_(e, handlerName) rejects trigger ID belonging to a different handler
  ctx.Session = { getActiveUser: () => ({ getEmail: () => '' }), getEffectiveUser: () => ({ getEmail: () => 'owner@uw.edu' }) };
  ctx.ScriptApp = { getProjectTriggers: () => [{ getUniqueId: () => 'T-1', getHandlerFunction: () => 'otherHandler' }] };
  assert.throws(() => S('requireDirectRun_')({ triggerUid: 'T-1' }, 'runFullUpdate'), /only be run from the forecast spreadsheet/, 'Mismatched trigger handler must be rejected');
  ctx.ScriptApp = { getProjectTriggers: () => [{ getUniqueId: () => 'T-1', getHandlerFunction: () => 'runFullUpdate' }] };
  assert.doesNotThrow(() => S('requireDirectRun_')({ triggerUid: 'T-1' }, 'runFullUpdate'), 'Matching trigger handler is allowed');

  // All target="_blank" links across HTML templates carry rel="noopener noreferrer"
  ['Index.html', 'ScheduleDashboard.html', 'SetupForm.html'].forEach(f => {
    const html = fs.readFileSync(path.join(DIR, f), 'utf8');
    const blankTags = html.match(/<a\b[^>]*target="_blank"[^>]*>/gi) || [];
    blankTags.forEach(tag => {
      assert(/rel="noopener noreferrer"/i.test(tag), f + ' target="_blank" link missing rel="noopener noreferrer": ' + tag);
    });
  });
}
console.log('Wave AW Part 4 (Manifest, Trigger Handler & Links): all checks pass');

// ---------- # Readers migration (ReadersColumn.gs), December 2026 ----------
{
  assert.deepStrictEqual(plain(S('readersTabsInScope_')(['2025-26', '2026-27', '2027-28', 'course time overlap checker', '2030-31 copy'])), ['2026-27', '2027-28'], 'tabs from 2026-27 on');
  const mv = plain(S('readersMoves_')([2, '1 reader', '2 Readers', 'one reader', '', 1.5, '1 reader', 0, ' '], ['', '', '', '', 'x', '', 3, '', '']));
  assert.deepStrictEqual(mv.moves, [{ row: 3, tas: '1 reader', readers: 1 }, { row: 4, tas: '2 Readers', readers: 2 }], 'exact "N reader(s)" values move');
  assert.deepStrictEqual(mv.left.map(l => [l.row, l.column, l.value, l.why]), [
    [5, '# TAs', 'one reader', 'not a whole number'], [6, '# Readers', 'x', 'not a whole number'],
    [7, '# TAs', '1.5', 'not a whole number'], [8, '# TAs', '1 reader', '# Readers already has 3']], 'everything else is left and listed');
  // The template's 2027-28 row 1 (export of 12 Dec 2026): # Readers at AF, Enrollment notes at AG.
  const tplRow1 = ['', 'Quarter', 'Year', 'Prefix', 'Course #', 'Section', 'Credits', 'Title', 'Instructor', 'Joint/Withered', '# TAs', 'Enrollment',
    'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Time Start', 'Time End', 'Assigned Room', 'Room Request', 'Room 2', 'Quiz Section Scheduling', 'Restrictions 1',
    'Restrictions 2', 'Room Attributes 1', 'Room Attributes 2', 'Enroll Requirements', 'Major option Y/N', 'Course fee?', 'Course Notes', '# Readers', 'Enrollment notes'];
  assert.strictEqual(S('oldReadersColumn_')(tplRow1), 31, 'the template has # Readers at AF');
  assert.strictEqual(S('oldReadersColumn_')(tplRow1.slice(0, 31)), -1, 'a live tab without one');

  // A tab as a grid, with insertColumnAfter and moveColumns as Apps Script documents them.
  const fakeTab = (name, grid) => {
    const g = grid.map(r => r.slice()), fmt = {};
    const width = () => Math.max(...g.map(r => r.length));
    g.forEach(r => { while (r.length < width()) r.push(''); });
    const range = (r, c, nr, nc) => ({ col: c,
      getValues: () => g.slice(r - 1, r - 1 + (nr || 1)).map(x => x.slice(c - 1, c - 1 + (nc || 1))),
      getDisplayValues: () => g.slice(r - 1, r - 1 + (nr || 1)).map(x => x.slice(c - 1, c - 1 + (nc || 1)).map(String)),
      setValue(v) { g[r - 1][c - 1] = v; return this; }, setNumberFormat(f) { fmt[c] = f; return this; } });
    return { g, fmt, getName: () => name, getMaxRows: () => g.length, getLastRow: () => g.length, getLastColumn: () => width(),
      insertColumnAfter(c) { g.forEach(r => r.splice(c, 0, '')); },
      moveColumns(spec, dest) { assert(dest < spec.col, 'moves left only'); g.forEach(r => { const v = r.splice(spec.col - 1, 1)[0]; r.splice(dest - 1, 0, v); }); },
      getRange: range };
  };
  const A5 = fs.readFileSync(path.join(__dirname, 'fixtures', 'overlap-checker-A5-template.txt'), 'utf8').trim();
  const fakeFile = tabs => ({ getSheets: () => tabs, getSheetByName: n => n === 'course time overlap checker' ? { getRange: () => ({ getFormula: () => A5 }) } : tabs.find(t => t.getName() === n) || null });
  // Template: its own # Readers column moves to L; "1 reader" in # TAs moves only where L is blank.
  const tplRow = (n, tas, rd) => { const r = Array(33).fill(''); r[1] = 'AU'; r[2] = 2027; r[3] = 'ANTH'; r[4] = n; r[10] = tas; r[11] = 40; r[12] = 'X'; r[31] = rd; r[32] = 'note ' + n; return r; };
  const tpl = fakeTab('2027-28', [tplRow1, tplRow(203, 2, ''), tplRow(483, '1 reader', ''), tplRow(484, '1 reader', 2)]);
  const old = fakeTab('2025-26', [tplRow1.slice(0, 31)]);
  const plan = plain(S('planReadersMigration_')(fakeFile([old, tpl])));
  assert.deepStrictEqual(plan.tabs.map(t => [t.name, t.done, t.oldCol, t.moves.length, t.left.length]), [['2027-28', false, 31, 1, 1]], 'dry run: one tab in scope, one move, one left');
  assert.strictEqual(plan.checker.status, 'change', 'the template overlap checker formula is recognised');
  const rep = plain(S('readersReport_')([{ label: 'Planning template', plan }]));
  assert(rep[0] === 'Planning template 2027-28: move its # Readers column (AF) to L; move 1 reader count out of # TAs; 1 value left for you.', rep[0]);
  assert(rep.includes('   row 3: # TAs "1 reader" becomes # Readers 1') && rep.includes('   row 4: # TAs "1 reader" left as is (# Readers already has 2)'), rep.join('\n'));
  const logRows = plain(S('migrateReadersTab_')(tpl, plan.tabs[0]));
  assert.deepStrictEqual(logRows[0], ['Moved the # Readers column from AF to L', '', '', '', '']);
  const h = tpl.g[0];
  assert.deepStrictEqual([h[10], h[11], h[12], h[13], h[18], h[19], h[20], h[31], h[32]], ['# TAs', '# Readers', 'Enrollment', 'Mon', 'Time Start', 'Time End', 'Assigned Room', 'Course Notes', 'Enrollment notes'], 'template layout after: A to T, rooms from U, notes in place');
  assert.deepStrictEqual(plain(S('planningHeadingProblems_')(h)), [], 'the moved template passes the Set up heading check');
  assert.deepStrictEqual(tpl.g.slice(1).map(r => [r[4], r[10], r[11], r[12], r[32]]), [[203, 2, '', 40, 'note 203'], [483, '', 1, 40, 'note 483'], [484, '1 reader', 2, 40, 'note 484']], 'values moved with their rows');
  assert.strictEqual(tpl.g[1][13], 'X', 'Mon moved from M to N');
  assert(plain(S('planReadersMigration_')(fakeFile([tpl]))).tabs[0].done, 'a second run skips the tab');
  // A live tab without its own column: a new L, numbers formatted as whole numbers.
  const liveRow1 = tplRow1.slice(0, 31);
  const live1 = fakeTab('2026-27', [liveRow1, ['', 'AU', 2026, 'ANTH', 228, 'A', 5, 'T', 'I', '', '1 reader', 50, 'X', '', 'X']]);
  const p2 = plain(S('planReadersMigration_')(fakeFile([live1]))).tabs[0];
  S('migrateReadersTab_')(live1, p2);
  assert.deepStrictEqual(live1.g[1].slice(10, 14), ['', 1, 50, 'X'], '# TAs emptied, # Readers 1, enrollment and days one column right');
  assert.strictEqual(live1.g[0][11], '# Readers'); assert.strictEqual(live1.fmt[12], '0', 'L formatted as whole numbers');

  // Overlap checker: fixed letters become heading lookups; everything after the column definitions is unchanged.
  const oc = S('overlapCheckerFormula_')(A5);
  assert.strictEqual(oc.status, 'change');
  assert(!/INDIRECT\(sheet & "[A-Z]+:[A-Z]+"\)/.test(oc.formula), 'no fixed column left');
  assert(oc.formula.includes('qtr, colOf("^(quarter|qtr)", 2),') && oc.formula.includes('course, ARRAYFORMULA(colOf("^prefix", 4) & " " & colOf("^course", 5)),') &&
    oc.formula.includes('startT, colOf("^(time )?start", 18),') && oc.formula.includes('mon, colOf("^mon", 13),'), 'each name reads its heading, with the old column as fallback');
  assert(oc.formula.includes('IFNA(MATCH(TRUE, ARRAYFORMULA(REGEXMATCH(hdr, re)), 0), n)'), 'no matching heading falls back to the old column');
  assert.strictEqual(oc.formula.slice(oc.formula.indexOf('vMon,')), A5.slice(A5.indexOf('vMon,')), 'the grid part is unchanged');
  assert.strictEqual((oc.formula.match(/\(/g) || []).length, (oc.formula.match(/\)/g) || []).length, 'brackets balance');
  assert.strictEqual(S('overlapCheckerFormula_')(oc.formula).status, 'done', 'a second run leaves it alone');
  assert.strictEqual(S('overlapCheckerFormula_')('=LET(sheet, "x", qtr, INDIRECT(sheet & "Z:Z"), qtr)').status, 'unknown', 'an unexpected formula is left alone');
  // The heading patterns pick the same columns as the old letters on the old layout, and the new columns on the new one
  // (MATCH returns the first heading that matches, as findIndex does).
  const re = plain(S('OVERLAP_HEADING_RE_'));
  const pick = (row, r) => row.map(x => String(x).trim().toLowerCase()).findIndex(x => new RegExp(r).test(x));
  Object.keys(re).forEach(letter => {
    assert.strictEqual(S('colLetter_')(pick(tplRow1, re[letter]) + 1), letter, re[letter] + ' finds ' + letter + ' on the old layout');
    assert.strictEqual(pick(h, re[letter]), pick(tplRow1, re[letter]) + (letter > 'K' ? 1 : 0), re[letter] + ' finds the moved column on the new layout');
  });
}
console.log('# Readers migration: helpers, template and live tabs, overlap checker: all checks pass');

// ---------- Rule engine (Rules.gs), course-planner/PLAN.md step 2 ----------
// tests/fixtures/rule-engine-golden.json contains generated plans and what the Conflict Report, checkPartners_ and
// checkRepeats_ produced from them at commit 9a510df, before the engine. Moving the checks into Rules.gs must not
// change a single row: same rows, same order, same text. tests/make-rule-engine-golden.js made the fixture.
// The one intended change: O2 (Upper-Level Overlap) now counts only courses that are both Core or Reqd in one major
// option, so the new O2 rows must be some of the old ones and every other row must be unchanged. The fixture keeps the
// report's old names; since 14 December 2026 the report names each rule as the planner does (ruleInfo in Rules.gs).
{
  const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rule-engine-golden.json'), 'utf8'));
  const g = golden.input;
  const revive = x => Array.isArray(x) ? x.map(revive) : x && x.$t ? t(x.$t[0], x.$t[1])
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, revive(v)])) : x;
  let out = null;
  const heads = plain(S('ADMIN_HEADINGS_'));
  const report = { clear() {}, getRange: () => ({ setValues: v => { out = v; }, setValue: v => { out = [[v]]; }, setFontWeight: () => ({ setBackground: () => {} }) }), autoResizeColumns() {} };
  // Hand-written Ref_Options rows (Course ID, Option, Core, Reqd, Aprvd) for courses in the fixture.
  const optionRows = [['ARCHY 304', 'Archaeology', true, false, false], ['ARCHY 369', 'Archaeology', 'TRUE', 'FALSE', 'FALSE'], ['ANTH 469', 'Archaeology', false, true, false],
    ['ARCHY 460', 'Archaeology', false, false, true], ['BIO A 370', 'Biocultural', true, false, false], ['BIOA 482', 'Biocultural', false, true, false],
    ['ANTH 469', 'Biocultural', true, false, false], ['ANTH 330', 'Medical', true, false, false], ['ANTH 358', 'Medical', false, true, false],
    ['BIO A 482', 'Medical', true, false, false], ['ANTH 417', 'Medical', false, false, true]];
  const catalogRows = [['ANTH 998', 'SSc', 'FALSE', 'Made up.', 'Made-Up Pair'], ['ANTH 999', '', 'FALSE', 'Made up.', 'Made-Up Pair']];
  const savedApp = ctx.SpreadsheetApp;
  asUser('owner@uw.edu', 'owner@uw.edu');
  ctx.Logger = { log() {} };
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: n => {
    const p = g.prefixes.find(x => 'forAdmin' + x.replace(/\s+/g, '') === n);
    if (p) return { getDataRange: () => ({ getValues: () => [heads].concat(revive(g.admin[p])) }) };
    if (n === 'Ref_Options') return { getDataRange: () => ({ getValues: () => [['Course ID', 'Option', 'Core', 'Reqd', 'Aprvd']].concat(optionRows) }) };
    if (n === 'Ref_GenEd') return { getDataRange: () => ({ getValues: () => [['Course ID', 'Gen Ed', 'W', 'Description', 'Title']].concat(catalogRows) }) };
    return n === 'Conflict Report' ? report : null;
  } }) };
  // The fixture's rooms predate requested rooms: they count as assigned, except one marked requested to check it reaches the engine.
  const roomKeys = Object.keys(g.rooms), askedKey = roomKeys[0];
  ctx.__rooms = Object.fromEntries(roomKeys.map(k => [k, { room: g.rooms[k], requested: k === askedKey }]));
  ctx.__exempt = g.exemptRooms; ctx.__captured = null;
  vm.runInContext('settingsCache_ = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_)); settingsCache_.prefixes = [{prefix:"ANTH"},{prefix:"ARCHY"},{prefix:"BIO A"}];' +
    'settingsCache_.exemptRooms = __exempt; var planningRoomsKept_ = planningRooms_; planningRooms_ = function() { return __rooms; };' +
    // Keep the sections the Conflict Report hands the engine, to run them again in a fresh context below.
    'var rulesKept_ = rules_; rules_ = function() { var r = rulesKept_(); return Object.assign({}, r, { scheduleChecks: function(s, st) { __captured = JSON.parse(JSON.stringify(s)); __capturedSettings = JSON.parse(JSON.stringify(st)); return r.scheduleChecks(s, st); } }); };', ctx);
  S('runScheduleChecks')();
  vm.runInContext('planningRooms_ = planningRoomsKept_; rules_ = rulesKept_; settingsCache_ = null;', ctx);
  ctx.SpreadsheetApp = savedApp;
  // The Conflict Report passes the Ref_GenEd rows, whose titles pair courses (made-up courses here, so the golden rows stay the same).
  assert.deepStrictEqual(plain(ctx.__capturedSettings.genEdRows), catalogRows, 'the Conflict Report passes Ref_GenEd to the engine');
  // The Conflict Report passes a requested room to the engine as roomRequested.
  const askedParts = askedKey.split('|').slice(0, 4).join('|');
  const askedSecs = ctx.__captured.filter(c => c.roomRequested === true);
  assert(askedSecs.length >= 1 && askedSecs.every(c => [c.quarter, c.year, c.prefix, c.number].join('|') === askedParts && c.room === g.rooms[askedKey]),
    'roomRequested marks the requested room only: ' + askedSecs.map(c => c.id).join(', '));
  assert(ctx.__captured.some(c => c.room && c.roomRequested === false), 'assigned rooms have roomRequested false');
  const isO2 = r => r[0] === 'Option courses at the same time';
  const renamed = { 'Type of Issue': 'Type of Issue', 'Block Policy Violation': 'Block schedule: start times', 'Day Pattern Violation': 'Block schedule: days',
    'Hour Distribution Over Cap': '12% hour limit', '200-Level Conflict': '200-level courses at the same time', 'Upper-Level Overlap': 'Option courses at the same time' };
  assert(golden.expected.conflictReport.every(r => renamed.hasOwnProperty(r[0])), 'every old row type has a new name');
  // Since step 6's sixth part the report has a fifth column, Dismissed, blank here: the fake spreadsheet has no Planner notes tab.
  const fullRows = plain(out);
  assert.deepStrictEqual(fullRows[0], ['Type of Issue', 'Quarter & Year', 'Courses Involved', 'Details', 'Dismissed'], 'the Dismissed heading');
  assert(fullRows.slice(1).every(r => r.length === 5 && r[4] === ''), 'no row is marked dismissed without a Planner notes tab');
  const oldRows = golden.expected.conflictReport.map(r => [renamed[r[0]]].concat(r.slice(1))), newRows = fullRows.map(r => r.slice(0, 4));
  assert.deepStrictEqual([...new Set(newRows.map(r => r[0]))].sort(), Object.values(renamed).sort(), 'the report uses each new name, and only those');
  assert.deepStrictEqual(newRows.filter(r => !isO2(r)), oldRows.filter(r => !isO2(r)), 'Conflict Report: every row but O2 unchanged, in the same order');
  const oldO2 = oldRows.filter(isO2).map(r => r.slice(0, 3).join('|')), newO2 = newRows.filter(isO2);
  assert(newO2.length > 0 && newO2.length < oldO2.length / 4, 'O2 keeps only same-option pairs: ' + newO2.length + ' of ' + oldO2.length);
  newO2.forEach(r => {
    const i = oldO2.indexOf(r.slice(0, 3).join('|'));
    assert(i !== -1, 'a new O2 row was an old O2 row: ' + r.join(' | '));
    oldO2.splice(i, 1);
    assert(/^Potential student schedule conflict: both are Core or Reqd in the (Archaeology|Biocultural|Medical)/.test(r[3]), 'O2 detail names the option: ' + r[3]);
  });
  assert(newO2.some(r => /BIO A 482/.test(r[2]) && /BIO A 370/.test(r[2])), 'BIOA 482 in Ref_Options matches BIO A 482 in the plan');
  // Dismissals on the Planner notes tab (step 6, sixth part): column E marks the rows whose note a record names with
  // the same fingerprint, and a department note (P3) by its key alone; every other cell stays the same.
  {
    const RE = R();
    const crSecs = plain(ctx.__captured), crIds = Object.fromEntries(crSecs.map(c => [c.id, c]));
    const crRes = plain(RE.scheduleChecks(crSecs, ctx.__capturedSettings));
    // Notes whose row text is unique, so the test can find their rows (two SP 2027 rows both read "ARCHY 465 & ARCHY 372").
    const textOf = r => [r.rule, r.quarter, r.subject].join('|');
    // O1 and O2 only: the report leaves out O3 to O5 (CONFLICT_REPORT_RULES_).
    const free = crRes.filter(r => (r.rule === 'O1' || r.rule === 'O2') && !RE.noteOf(r, crIds).why && crRes.filter(x => textOf(x) === textOf(r)).length === 1);
    const p3 = crRes.find(r => r.rule === 'P3' && r.level === 'think');
    assert(free.length >= 2 && p3, 'amber Conflict Report notes to dismiss: ' + free.length + ' and a P3');
    const nOf = r => RE.noteOf(r, crIds);
    const rows = [['Id', 'When', 'Who', 'Kind', 'Sheets', 'Year', 'Quarter', 'Rule', 'Note', 'Courses', 'Reason', 'Fingerprint', 'Ended', 'Ended by'],
      ['n1', new Date(Date.UTC(2026, 11, 17)), 'ed@uw.edu', 'Dismissed', 'ARCHY', '2026-27', free[0].quarter, free[0].rule, nOf(free[0]).name, free[0].subject, 'Taught to different students', nOf(free[0]).fingerprint + ' ', '', ''],
      ['n2', new Date(Date.UTC(2026, 11, 17)), 'ed@uw.edu', 'Dismissed', 'ARCHY', '2026-27', free[1].quarter, free[1].rule, nOf(free[1]).name, free[1].subject, 'Old reason', 'an old fingerprint', '', ''],
      ['n3', new Date(Date.UTC(2026, 11, 17)), 'owner@uw.edu', 'Dismissed', '', '2026-27', p3.quarter, 'P3', p3.key, '', '-Planned on purpose', '', '', ''],
      ['n4', new Date(Date.UTC(2026, 11, 17)), 'ed@uw.edu', 'Dismissed', 'ARCHY', '2026-27', free[1].quarter, free[1].rule, nOf(free[1]).name, free[1].subject, 'Brought back', nOf(free[1]).fingerprint, new Date(), 'ed@uw.edu']];
    const notesSheet = { getLastRow: () => rows.length, getLastColumn: () => rows[0].length, getRange: (r0, c0, nr, nc) => ({ getValues: () => rows.slice(r0 - 1, r0 - 1 + nr).map(x => x.slice(c0 - 1, c0 - 1 + nc)) }) };
    const keepUtil = ctx.Utilities;
    ctx.Utilities = { formatDate: () => '2026-12-17' };
    ctx.Session.getScriptTimeZone = () => 'America/Los_Angeles';
    out = null;
    ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: n => {
      const p = g.prefixes.find(x => 'forAdmin' + x.replace(/\s+/g, '') === n);
      if (p) return { getDataRange: () => ({ getValues: () => [heads].concat(revive(g.admin[p])) }) };
      if (n === 'Ref_Options') return { getDataRange: () => ({ getValues: () => [['Course ID', 'Option', 'Core', 'Reqd', 'Aprvd']].concat(optionRows) }) };
      if (n === 'Ref_GenEd') return { getDataRange: () => ({ getValues: () => [['Course ID', 'Gen Ed', 'W', 'Description', 'Title']].concat(catalogRows) }) };
      if (n === 'Planner notes') return notesSheet;
      return n === 'Conflict Report' ? report : null;
    } }) };
    vm.runInContext('settingsCache_ = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_)); settingsCache_.prefixes = [{prefix:"ANTH"},{prefix:"ARCHY"},{prefix:"BIO A"}];' +
      'settingsCache_.exemptRooms = __exempt; var planningRoomsKept_ = planningRooms_; planningRooms_ = function() { return __rooms; };', ctx);
    S('runScheduleChecks')();
    vm.runInContext('planningRooms_ = planningRoomsKept_; settingsCache_ = null;', ctx);
    ctx.SpreadsheetApp = savedApp;
    ctx.Utilities = keepUtil;
    const marked = plain(out);
    assert.deepStrictEqual(marked.map(r => r.slice(0, 4)), fullRows.map(r => r.slice(0, 4)), 'the same rows, in the same order');
    const name = r => RE.ruleInfo(r.rule).name;
    const want = marked.slice(1).map(r => r[0] === name(free[0]) && r[1] === free[0].quarter && r[2] === free[0].subject ? 'Dismissed: Taught to different students (ed@uw.edu, 2026-12-17)'
      : r[0] === name(p3) && r[1] === p3.quarter && r[2] === p3.subject ? "'-Planned on purpose (owner@uw.edu, 2026-12-17)".replace("'-", 'Dismissed: -') : '');
    assert.deepStrictEqual(marked.slice(1).map(r => r[4]), want, 'column E marks the dismissed O1 or O2 note and the P3 hour, and nothing else');
    assert.strictEqual(want.filter(Boolean).length, 2, 'two rows marked: not the note with an old fingerprint, nor the one brought back');
  }
  const tabs = revive(g.tabs);
  assert.deepStrictEqual(plain(S('checkPartners_')(tabs, g.prefixes)), golden.expected.partners, 'linked courses (L1, L2): same Data Check rows');
  assert.deepStrictEqual(plain(S('checkRepeats_')(tabs)), golden.expected.repeats, 'repeats (S2, S3): same Data Check rows');

  // The engine runs alone, as it will in the planner page: its source, evaluated in an empty context, gives the same
  // results from the same JSON sections. It names no Apps Script service and nothing from another file.
  const src = S('planRules_').toString();
  for (const name of ['SpreadsheetApp', 'Session', 'Logger', 'Utilities', 'ScriptApp', 'PropertiesService', 'CacheService', 'LockService',
    'UrlFetchApp', 'HtmlService', 'DriveApp', 'PLAN_COLS_', 'settings_', 'QUARTER_KEYS', 'yearTabName_', 'prefixMap_']) {
    assert(!new RegExp('\\b' + name + '\\b').test(src), 'Rules.gs does not use ' + name);
  }
  const page = vm.createContext({});
  const engine = vm.runInContext('(' + src + ')()', page);
  const server = plain(R().scheduleChecks(ctx.__captured, ctx.__capturedSettings));
  assert.deepStrictEqual(plain(engine.scheduleChecks(JSON.parse(JSON.stringify(ctx.__captured)), JSON.parse(JSON.stringify(ctx.__capturedSettings)))), server, 'scheduleChecks: same results in a fresh context');
  // With an empty Ref_Options tab, O2 says it was not checked instead of finding nothing.
  const unchecked = plain(R().scheduleChecks(ctx.__captured, { options: [] })).filter(r => r.rule === 'O2');
  assert.deepStrictEqual(unchecked.map(r => r.detail), ['Not checked: the Ref_Options tab lists no Core or Reqd courses.'], 'O2 not checked without option data');
  const dcSections = plain(S('dataCheckSections_')(tabs));
  assert.deepStrictEqual(plain(engine.linkedCourses(dcSections, g.prefixes)), plain(R().linkedCourses(dcSections, g.prefixes)), 'linkedCourses: same results in a fresh context');
  assert.deepStrictEqual(plain(engine.repeats(dcSections)), plain(R().repeats(dcSections)), 'repeats: same results in a fresh context');

  // Results: levels from the rulebook, one plain sentence each, and a key that names each Conflict Report result once.
  const levels = { P1: 'must', P2: 'must', P3: 'think', O1: 'think', O2: 'think', O3: 'think', O5: 'must', L1: 'think', L2: 'must', S2: 'think', S3: 'think' };
  const all = server.concat(plain(R().linkedCourses(dcSections, g.prefixes)), plain(R().repeats(dcSections)));
  for (const r of all) {
    if (r.rule === 'O4') assert(r.level === (/requested/.test(r.detail) ? 'think' : 'must'), 'O4 is must-fix for assigned rooms, think-about-it for a requested one');
    else assert.strictEqual(r.level, levels[r.rule], r.rule + ' is ' + levels[r.rule]);
    assert(/^[A-Z].*\.$/.test(r.message) && !/undefined|null|NaN/.test(r.message), 'a plain sentence: ' + r.message);
    assert(Array.isArray(r.fixes) && (r.sections.length >= 1 || /not checked/.test(r.key)), r.key + ' names its sections');
  }
  assert.deepStrictEqual(['P1', 'P2', 'P3', 'O1', 'O2', 'L1', 'L2', 'S2', 'S3'].filter(k => !all.some(r => r.rule === k)), [], 'the fixture produces every ported rule');
  assert(!all.some(r => /\ba 80-minute/.test(r.message)) && all.some(r => /\ban 80-minute/.test(r.message)), 'an 80-minute class');
  const keys = server.map(r => r.key);
  assert.strictEqual(new Set(keys).size, keys.length, 'Conflict Report results have distinct keys');
  const p1 = server.find(r => r.rule === 'P1' && / 8:05;/.test(r.message));
  assert(p1 && /must start at 8:30, /.test(p1.message), 'P1 message: ' + (p1 && p1.message));
  assert(server.some(r => r.rule === 'O2' && /^[A-Z ]+ \d{3} and [A-Z ]+ \d{3} meet at the same time, and both are required in the [A-Za-z, ]+ options?\.$/.test(r.message)), 'O2 message names both courses and the option');
}
console.log('Rule engine: Conflict Report and Data Check rows match the pre-engine output; Rules.gs runs alone; levels and messages: all checks pass');

// Google removes // comments from a page's scripts when it serves them. It skips quoted strings but not template literals,
// so a // inside a template literal cuts the line and the script no longer runs (the student page stopped at "Syncing").
for (const f of ['Index.html', 'ScheduleDashboard.html', 'SetupForm.html', 'PlannerCheck.html', 'PlannerPage.html']) {
  const src = pageScript(f).replace(/^\s*\/\/.*$/gm, '');
  const ticks = (src.match(/`/g) || []).length;
  assert.strictEqual(ticks % 2, 0, f + ': template literals are balanced');
  for (const t of src.match(/`[^`]*`/g) || []) assert(!t.includes('//'), f + ': no // inside a template literal: ' + t.slice(0, 80));
}
// The student page writes <\/ for </ in its template literals (handoff, "The student page", 15 December 2026).
for (const t of pageScript('Index.html').match(/`[^`]*`/g) || []) assert(!t.includes('</'), 'Index.html: no </ inside a template literal: ' + t.slice(0, 80));
console.log('Page scripts survive comment stripping: all checks pass');

// The Sheets API leaves out empty cells at the end of a row. A row with only a prefix, or a block whose last rows are short,
// must not stop the student page's course list (the TEST copy failed with "reading 'trim'").
{
  const getCourseData = vm.runInContext('getCourseData_', ctx);
  const batch = {
    'Current and Next Academic Year': [
      ['', 'Quarter', 'Year', 'Prefix', 'Course #', 'Title', 'Instructor', '', '', '', '', 'Quarter', 'Year', 'Prefix', 'Course #', 'Title', 'Instructor'],
      ['', 'AU', '2026', 'ANTH', '203', 'Intro', 'Rivera', '', '', '', '', 'AU', '2027', 'ANTH'],
      ['', 'WI', '2027', 'ANTH'],
      ['', 'SP', '2027', 'ARCHY', '205'],
      [''],
    ],
    'Ref_GenEd': [['Course']], 'Ref_Options': [['Course']],
  };
  const courses = plain(getCourseData({}, batch));
  assert.deepStrictEqual(courses.map(c => [c.quarter, c.year, c.prefix, c.courseNum, c.title, c.instructor]),
    [['AU', '2026', 'ANTH', '203', 'Intro', 'Rivera'], ['SP', '2027', 'ARCHY', '205', '', '']], 'short rows: placeholders skipped, missing cells empty');
}
console.log('Student course list reads short rows: all checks pass');

// ---------- New rules in the engine: O2 by major option, O3, O4, O5, C1, C2 (course-planner/RULEBOOK.md) ----------
{
  const E = R();
  const sec = (id, name, o) => Object.assign({ id, quarter: 'AU', year: '2026', prefix: name.replace(/ \d{3}$/, ''), number: Number(name.slice(-3)), fullName: name,
    days: ['X', '', 'X', '', 'X'], start: 570, end: 620, joint: '', seats: 40, rooms: [], instructor: 'Rivera', exempt: false }, o || {});
  const run = (secs, options) => plain(E.scheduleChecks(secs, { options: options || [['ANTH 999', 'Any', true, false]] }));
  const only = (res, rule) => res.filter(r => r.rule === rule);
  const opts = [['ARCHY 304', 'Archaeology', true, false, false], ['ARCHY 369', 'Archaeology', false, 'TRUE', false], ['ANTH 417', 'Archaeology', false, false, true],
    ['ARCHY 369', 'Biocultural', true, false, false], ['ARCHY 304', 'Biocultural', false, true, false]];
  // O2: upper-division pairs only when both are Core or Reqd in one option; Aprvd does not count.
  let res = only(run([sec(1, 'ARCHY 304'), sec(2, 'ARCHY 369', { instructor: 'Lee' })], opts), 'O2');
  assert.deepStrictEqual(res.map(r => [r.level, r.value, r.message]), [['think', 'Archaeology, Biocultural',
    'ARCHY 304 and ARCHY 369 meet at the same time, and both are required in the Archaeology, Biocultural options.']], 'O2 names both shared options');
  assert.deepStrictEqual(only(run([sec(1, 'ARCHY 304'), sec(2, 'ANTH 417', { instructor: 'Lee' })], opts), 'O2'), [], 'O2: an approved elective is not required');
  assert.deepStrictEqual(only(run([sec(1, 'ARCHY 304'), sec(2, 'ARCHY 369', { start: 630, end: 680, instructor: 'Lee' })], opts), 'O2'), [], 'O2: no overlap, no result');
  // O3: both 100 seats or more; unknown seats are not large.
  assert.strictEqual(only(run([sec(1, 'ANTH 101', { seats: 100 }), sec(2, 'BIO A 201', { seats: 300, instructor: 'Lee' })]), 'O3').length, 1, 'O3 at 100 and 300 seats');
  assert.strictEqual(only(run([sec(1, 'ANTH 101', { seats: 99 }), sec(2, 'BIO A 201', { seats: 300, instructor: 'Lee' })]), 'O3').length, 0, 'O3 not at 99 seats');
  assert.strictEqual(only(run([sec(1, 'ANTH 101', { seats: null }), sec(2, 'BIO A 201', { seats: 300, instructor: 'Lee' })]), 'O3').length, 0, 'O3 not with unknown seats');
  assert.strictEqual(only(run([sec(1, 'ANTH 101', { seats: 150 }), sec(2, 'ANTH 101', { seats: 150, instructor: 'Lee' })]), 'O3').length, 0, 'O3: two sections of one course meet together');
  // O4: a shared room is must-fix; unknown rooms never match; joint partners meeting together share a room on purpose.
  res = only(run([sec(1, 'ANTH 301', { rooms: ['DEN 403'] }), sec(2, 'ARCHY 304', { rooms: ['SMI 102', 'DEN 403'], instructor: 'Lee' })]), 'O4');
  assert.deepStrictEqual(res.map(r => [r.level, r.value]), [['must', 'DEN 403']], 'O4 in DEN 403');
  // O4 with a requested room (none assigned yet) is think-about-it, whether one or both sections only requested it.
  res = only(run([sec(1, 'ANTH 301', { rooms: ['DEN 403'] }), sec(2, 'ARCHY 304', { rooms: ['DEN 403'], roomRequested: true, instructor: 'Lee' })]), 'O4');
  assert.deepStrictEqual(res.map(r => [r.level, r.value, r.detail, r.message]), [['think', 'DEN 403', 'Same room, requested: DEN 403',
    'ANTH 301 and ARCHY 304 are both in DEN 403 at the same time, but ARCHY 304 has only requested it.']], 'O4: one room requested');
  res = only(run([sec(1, 'ANTH 301', { rooms: ['DEN 403'], roomRequested: true }), sec(2, 'ARCHY 304', { rooms: ['DEN 403'], roomRequested: true, instructor: 'Lee' })]), 'O4');
  assert.deepStrictEqual(res.map(r => [r.level, r.message]), [['think',
    'ANTH 301 and ARCHY 304 have both requested DEN 403 at the same time, and neither has a room assigned yet.']], 'O4: both rooms requested');
  res = only(run([sec(1, 'ANTH 301', { rooms: ['DEN 403'], roomRequested: false }), sec(2, 'ARCHY 304', { rooms: ['DEN 403'], instructor: 'Lee' })]), 'O4');
  assert.deepStrictEqual(res.map(r => r.level), ['must'], 'O4: roomRequested false or missing counts as assigned');
  assert.strictEqual(only(run([sec(1, 'ANTH 301'), sec(2, 'ARCHY 304', { instructor: 'Lee' })]), 'O4').length, 0, 'O4: no rooms known');
  assert.strictEqual(only(run([sec(1, 'ANTH 469', { rooms: ['DEN 403'], joint: 'jointly with ARCHY 469' }), sec(2, 'ARCHY 469', { rooms: ['DEN 403'] })]), 'O4').length, 0, 'O4: joint partners');
  assert.deepStrictEqual(plain(S('parseRooms_')('GA assign')), [], 'an unrecognised room cell names no room');
  // O5: the same named instructor is must-fix; neither named, or one named and one TBA, is nothing.
  assert.deepStrictEqual(plain(E.instructorNames('Smith / J. Jones and TBA')), ['smith', 'j jones'], 'instructor names split, TBA dropped');
  res = only(run([sec(1, 'ANTH 301', { instructor: 'Smith' }), sec(2, 'ANTH 303', { instructor: 'smith/Jones' })]), 'O5');
  assert.deepStrictEqual(res.map(r => [r.level, r.value]), [['must', 'Smith']], 'O5: Smith teaches both');
  assert.strictEqual(only(run([sec(1, 'ANTH 301', { instructor: 'TBA' }), sec(2, 'ANTH 303', { instructor: '' })]), 'O5').length, 0, 'O5: neither named');
  assert.strictEqual(only(run([sec(1, 'ANTH 301', { instructor: 'Staff' }), sec(2, 'ANTH 303', { instructor: 'TBD' })]), 'O5').length, 0, 'O5: Staff and TBD');
  assert.strictEqual(only(run([sec(1, 'ANTH 301', { instructor: 'Smith' }), sec(2, 'ANTH 303', { instructor: 'Staff' })]), 'O5').length, 0, 'O5: one named, one not');
  assert.strictEqual(only(run([sec(1, 'ANTH 301', { instructor: 'Smith' }), sec(2, 'ANTH 301', { instructor: 'Smith' })]), 'O5').length, 0, 'O5: two sections of one course');

  // "No wither/Joint b/w ARCHY 481 & 469": the two courses can start at the same time (Ben, 14 December 2026).
  const nw = 'No wither/Joint b/w ARCHY 481 & 469';
  const both = [['ARCHY 469', 'Archaeology', false, true, false], ['ARCHY 481', 'Archaeology', false, true, false]];
  const lab = sec(1, 'ARCHY 469', { rooms: ['DEN 403'], joint: nw }), lec = sec(2, 'ARCHY 481', { rooms: ['DEN 403'], joint: nw });
  const bare = s => Object.assign({}, s, { joint: '' });
  assert.deepStrictEqual(run([bare(lab), bare(lec)], both).map(r => r.rule).sort(), ['O2', 'O4', 'O5'], 'without the note, the pair gives O2, O4 and O5');
  assert.deepStrictEqual(run([lab, lec], both), [], 'No wither: no overlap rule compares the two courses');
  assert.deepStrictEqual(run([lab, bare(lec)], both), [], 'No wither: the note on the ARCHY 469 row names ARCHY 481');
  assert.deepStrictEqual(run([bare(lab), lec], both), [], 'No wither: "& 469" takes the prefix before it');
  assert.deepStrictEqual(run([Object.assign({}, lab, { joint: 'no wither / joint b/w 481 & 469' }), bare(lec)], both), [], 'No wither: any case and spacing; a number alone takes the row\'s prefix');
  assert.deepStrictEqual(only(run([lab, sec(3, 'ARCHY 483', { rooms: ['DEN 403'], instructor: 'Lee' })], both), 'O4').map(r => r.level), ['must'], 'No wither: a course the note does not name is still compared');
  assert.deepStrictEqual(plain(E.jointCourseKeys(nw)), {}, 'No wither: the cell names no joint or withered partner');
  assert.deepStrictEqual(plain(E.jointCourseKeys('no wither / joint b / w 481 & 469')), {}, 'No wither: any case and spacing, as a partner');
  assert.deepStrictEqual(plain(E.partners(lab, [lab, lec])), [], 'No wither: the courses do not move together in the planner');
  const linked = (id, number, joint, start) => ({ id, quarter: 'AU', y0: 2026, prefix: 'ARCHY', number: String(number), joint, start, label: 'AU ARCHY ' + number + ' A' });
  assert.deepStrictEqual(plain(E.linkedCourses([linked(1, 469, nw, 750), linked(2, 481, nw, 690)], ['ARCHY'])), [], 'No wither: no L2 for different start times');
  assert.deepStrictEqual(plain(E.linkedCourses([linked(1, 469, nw, 750)], ['ARCHY'])).map(r => r.rule + ' ' + r.value), ['L1 ARCHY 481'], 'No wither: L1 still applies when the other course is not planned');
  assert.deepStrictEqual(plain(E.linkedCourses([linked(1, 469, 'jointly with ARCHY 481', 750), linked(2, 481, '', 690)], ['ARCHY'])).map(r => r.rule), ['L2'],
    'a joint cell without the note still gives L2');

  // Catalog pairs (Ben, 14 December 2026): one prefix, one catalog title, one number below 500 and one at 500 or above.
  const cat = [['ARCHY 450', 'SSc', 'FALSE', 'Laws and cases.', 'Cultural Resource Management in Practice'],
    ['ARCHY 550', '', 'FALSE', 'Laws and cases, for graduate students.', 'cultural resource  management in practice'],
    ['BIO A 388', 'NSc', 'FALSE', 'Part one.', 'Human Fossils and Evolution'], ['BIO A 389', 'NSc', 'FALSE', 'Part two.', 'Human Fossils and Evolution'],
    ['ANTH 236', 'SSc', 'FALSE', 'Objects.', 'Material Worlds'], ['ARCHY 536', '', 'FALSE', 'Objects.', 'Material Worlds'],
    ['ANTH 306', 'SSc', 'FALSE', 'Health.', 'Health and Place'], ['ANTH 506', '', 'FALSE', 'Health.', 'Health and Place']];
  const runCat = (secs, rows) => plain(E.scheduleChecks(secs, { options: both, genEdRows: rows }));
  const rulesOf = res => res.map(r => r.rule).sort();
  const crm = [sec(1, 'ARCHY 450', { rooms: ['DEN 403'] }), sec(2, 'ARCHY 550', { rooms: ['DEN 403'] })];
  assert.deepStrictEqual(rulesOf(runCat(crm, [])), ['O4', 'O5'], 'without catalog rows, ARCHY 450 and ARCHY 550 clash');
  assert.deepStrictEqual(runCat(crm, cat), [], 'one catalog title, one undergraduate and one graduate number: they meet together');
  assert.deepStrictEqual(rulesOf(runCat(crm, cat.map(r => r.slice(0, 4)))), ['O4', 'O5'], 'rows without the Title column pair nothing');
  assert.deepStrictEqual(rulesOf(runCat([sec(1, 'BIO A 388', { rooms: ['DEN 403'] }), sec(2, 'BIO A 389', { rooms: ['DEN 403'] })], cat)), ['O4', 'O5'],
    'one title at one level (a sequence) is still compared');
  assert.deepStrictEqual(rulesOf(runCat([sec(1, 'ANTH 236', { rooms: ['DEN 403'] }), sec(2, 'ARCHY 536', { rooms: ['DEN 403'] })], cat)), ['O4', 'O5'],
    'one title under two prefixes is still compared');
  assert.deepStrictEqual(rulesOf(runCat([sec(1, 'ARCHY 450', { rooms: ['DEN 403'] }), sec(2, 'ANTH 506', { rooms: ['DEN 403'] })], cat)), ['O4', 'O5'],
    'different titles are still compared');
  assert.deepStrictEqual(plain(E.partners(crm[0], crm)), [], 'a catalog pair does not move together');
  // P3 counts a catalog pair once: seven sections in one hour exceed a limit of 6, but ANTH 306 and ANTH 506 are one meeting.
  const hour = [301, 302, 303, 304, 305, 306, 506].map((n, i) => sec(10 + i, 'ANTH ' + n, { instructor: 'I' + i }));
  assert.strictEqual(only(runCat(hour, []), 'P3').length, 3, 'without catalog rows, seven sections exceed the hour limit on M, W and F');
  assert.strictEqual(only(runCat(hour, cat), 'P3').length, 0, 'the catalog pair counts once');
  // The planner's markers: ARCHY 450 held over ARCHY 550's slot gets no O4 or O5 marker once the catalog pairs them.
  const slot = rows => plain(E.placements(crm[0], crm, { genEdRows: rows })).find(p => p.start === 570 && p.label === 'M/W/F');
  assert.deepStrictEqual(slot([]).markers.map(r => r.rule).sort(), ['O4', 'O5'], 'markers without catalog rows');
  assert.deepStrictEqual(slot(cat).markers, [], 'no markers for a catalog pair');
  // ARCHY 450 and ARCHY 550 both name ANTH 450, so both move with it and are compared with each other.
  const hub = sec(30, 'ANTH 450'), spokes = [sec(31, 'ARCHY 450', { joint: 'with ANTH 450', rooms: ['DEN 403'] }), sec(32, 'ARCHY 550', { joint: 'with ANTH 450', rooms: ['DEN 403'] })];
  const hubSlot = rows => plain(E.placements(hub, [hub].concat(spokes), { genEdRows: rows })).find(p => p.start === 570 && p.label === 'M/W/F');
  assert.deepStrictEqual(hubSlot([]).markers.map(r => r.rule).sort(), ['O4', 'O5'], 'two partners that move together clash without catalog rows');
  assert.deepStrictEqual(hubSlot(cat).markers, [], 'two partners that are a catalog pair do not');

  // C1: Core courses of each option planned once in the year; a joint listing counts; other departments' courses are left out.
  const settings = { prefixes: ['ANTH', 'ARCHY', 'BIO A'], genEd: ['NSc', 'SSc', 'A&H', 'DIV'],
    options: [['ARCHY 304', 'Archaeology', true, false], ['ARCHY 469', 'Archaeology', 'TRUE', false], ['STAT 311', 'Archaeology', true, false], ['ANTH 330', 'Medical', false, true]],
    genEdRows: [['ANTH 101', 'SSc, DIV'], ['ANTH 203', 'SSc'], ['BIO A 201', 'NSc'], ['STAT 311', 'NSc, A&H']] };
  const plan = [{ quarter: 'AU', year: '2026', prefix: 'ANTH', number: 101, joint: '' }, { quarter: 'AU', year: '2026', prefix: 'BIO A', number: 201, joint: '' },
    { quarter: 'WI', year: '2027', prefix: 'ANTH', number: 469, joint: 'jointly with ARCHY 469' }, { quarter: 'WI', year: '2027', prefix: 'ANTH', number: 203, joint: '' },
    { quarter: 'SP', year: '2027', prefix: 'ANTH', number: '2xx', joint: '' }];
  res = plain(E.coverageChecks(plan, settings));
  assert.deepStrictEqual(only(res, 'C1').map(r => r.message), ['ARCHY 304, a Core course of the Archaeology option, is not planned in 2026-27.',
    'The Medical option has no Core courses in the Ref_Options tab, so its requirements were not checked.'], 'C1');
  // C2: a code on any of our courses needs a course every quarter; only STAT 311 has A&H, so A&H is not checked; 2xx does not count.
  assert.deepStrictEqual(only(res, 'C2').map(r => r.quarter + ' ' + r.value), ['WI 2027 NSc', 'WI 2027 DIV', 'SP 2027 NSc', 'SP 2027 SSc', 'SP 2027 DIV'], 'C2');
  assert(res.every(r => r.level === 'think' && r.sections.length === 0 && /\.$/.test(r.message)), 'C1 and C2 are think-about-it and name no section');
  assert.strictEqual(new Set(res.map(r => r.key)).size, res.length, 'C1 and C2 keys are distinct');
  // A placeholder such as 330/3xx is not yet a course, so it does not plan ANTH 330.
  const withPlaceholder = plan.concat([{ quarter: 'SP', year: '2027', prefix: 'ANTH', number: '330/3xx', joint: '' }]);
  const medical = [['ANTH 330', 'Medical', true, false]];
  assert.deepStrictEqual(only(plain(E.coverageChecks(withPlaceholder, Object.assign({}, settings, { options: medical }))), 'C1').map(r => r.value), ['ANTH 330'], 'C1: 330/3xx does not plan ANTH 330');
  res = plain(E.coverageChecks(plan, { prefixes: settings.prefixes, genEd: settings.genEd, options: [], genEdRows: [] }));
  assert.deepStrictEqual(res.map(r => r.key), ['C1|not checked', 'C2|not checked'], 'C1 and C2 say when their tab is empty');
  // The Conflict Report lists P1, P2, P3, O1 and O2 only; the other rules wait for the planner.
  assert.deepStrictEqual(plain(S('CONFLICT_REPORT_RULES_')).slice().sort(), ['O1', 'O2', 'P1', 'P2', 'P3'], 'Conflict Report rules');
}
console.log('New rules O2 (by option), O3, O4, O5, C1, C2: all checks pass');

// ---------- Rule names and links (Ben, 14 December 2026; course-planner/PLAN.md, "Links and Rule Names") ----------
{
  const E = R();
  const lsp = 'https://registrar.washington.edu/classrooms/learning-spaces-policy/';
  const book = 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/course-planner/RULEBOOK.md';
  // The names Ben approved, and the pages: the registrar's policy (its FAQ opens #lsp6 and #lsp9), the rulebook's
  // sections, and UW's Gen Ed page. S1 and C1 link to the course's catalog entry and the option's page later.
  const want = {
    P1: ['Block schedule: start times', lsp + '#lsp6'], P2: ['Block schedule: days', lsp + '#lsp6'], P3: ['12% hour limit', lsp + '#lsp9'],
    O1: ['200-level courses at the same time', book + '#overlaps-within-a-quarter'], O2: ['Option courses at the same time', book + '#overlaps-within-a-quarter'],
    O3: ['Large courses at the same time', book + '#overlaps-within-a-quarter'], O4: ['Room booked twice', book + '#overlaps-within-a-quarter'],
    O5: ['Instructor booked twice', book + '#overlaps-within-a-quarter'], S1: ['Prerequisite not offered before', ''],
    S2: ['Also planned the quarter before or after', book + '#sequence-and-rotation-across-quarters-and-years'],
    S3: ['Also planned the academic year before or after', book + '#sequence-and-rotation-across-quarters-and-years'],
    S4: ['Rotation overdue', book + '#sequence-and-rotation-across-quarters-and-years'],
    S5: ['Not offered for three years', book + '#sequence-and-rotation-across-quarters-and-years'],
    L1: ['Linked course not planned in this quarter', book + '#linked-courses'], L2: ['Linked course starts at a different time', book + '#linked-courses'],
    C1: ['Option Core course not planned', ''], C2: ['Gen Ed coverage', 'https://advising.uw.edu/degree-overview/general-education/'] };
  Object.keys(want).forEach(code => assert.deepStrictEqual(plain(E.ruleInfo(code)), { code, name: want[code][0], url: want[code][1] }, code + ': name and link'));
  ['', 'p1', 'S6', 'X9', 'toString', 'hasOwnProperty', '__proto__', null, undefined].forEach(code => assert.strictEqual(E.ruleInfo(code), null, 'no rule ' + String(code)));
  // A caller that changes a result does not change the table.
  E.ruleInfo('P1').name = 'changed';
  assert.strictEqual(E.ruleInfo('P1').name, 'Block schedule: start times', 'each call returns a new object');
  // Every rule the engine returns has a name; the Data Check's detail for S2, S3, L1 and L2 is that name.
  const names = new Set(Object.values(want).map(w => w[0]));
  assert.strictEqual(names.size, 17, 'seventeen different names');
  const src = S('planRules_').toString();
  const quoted = [...new Set([...src.matchAll(/'([A-Z]\d)'/g)].map(m => m[1]))].sort();
  assert.deepStrictEqual(quoted, Object.keys(want).sort(), 'the engine quotes these seventeen rule codes, and each has a name');
  const linked = plain(E.linkedCourses([{ id: 1, quarter: 'AU', y0: 2026, prefix: 'ARCHY', number: '469', joint: 'jointly with ARCHY 481', start: 750, label: 'AU ARCHY 469 A' },
    { id: 2, quarter: 'AU', y0: 2026, prefix: 'ARCHY', number: '481', joint: '', start: 690, label: 'AU ARCHY 481 A' },
    { id: 3, quarter: 'WI', y0: 2026, prefix: 'ARCHY', number: '470', joint: 'jointly with ARCHY 482', start: 690, label: 'WI ARCHY 470 A' }], ['ARCHY']));
  assert.deepStrictEqual(linked.map(r => [r.rule, r.detail]), [['L2', want.L2[0]], ['L1', want.L1[0]]], 'L1 and L2: the Data Check detail is the name');
  const rep = plain(E.repeats([{ id: 1, quarter: 'AU', y0: 2026, prefix: 'ANTH', number: '101', label: 'AU ANTH 101 A' },
    { id: 2, quarter: 'WI', y0: 2026, prefix: 'ANTH', number: '101', label: 'WI ANTH 101 A' }]));
  assert.deepStrictEqual([...new Set(rep.map(r => r.rule + ' ' + r.detail))].sort(), ['S2 ' + want.S2[0]], 'S2: the Data Check detail is the name');
  const rep3 = plain(E.repeats([{ id: 1, quarter: 'AU', y0: 2026, prefix: 'ANTH', number: '101', label: 'AU ANTH 101 A' },
    { id: 2, quarter: 'AU', y0: 2027, prefix: 'ANTH', number: '101', label: 'AU ANTH 101 A' }]));
  assert.deepStrictEqual([...new Set(rep3.map(r => r.rule + ' ' + r.detail))].sort(), ['S3 ' + want.S3[0]], 'S3: the Data Check detail is the name');
  // The same table in an empty context, as the planner page runs the engine.
  const fresh = vm.runInContext('(' + src + ')()', vm.createContext({}));
  Object.keys(want).forEach(code => assert.deepStrictEqual(plain(fresh.ruleInfo(code)), plain(E.ruleInfo(code)), code + ': the same in an empty context'));
}
console.log('Rule names and links: all checks pass');

// ---------- Dismissed notes: names and fingerprints (course-planner/PLAN.md, step 6, "Sixth Part") ----------
{
  const E = R();
  const sec = (id, more) => Object.assign({ id, sheet: 'ARCHY', quarter: 'AU', year: '2027', prefix: 'ARCHY', number: '205', section: 'A', days: ['X', '', 'X', '', ''],
    start: 600, end: 680, rooms: [], seats: 40, roomRequested: false, joint: '' }, more);
  const res = (rule, level, ids, more) => Object.assign({ key: [rule].concat(ids.slice().sort()).join('|'), rule, level, sections: ids, value: '' }, more);
  const ids = list => Object.fromEntries(list.map(c => [c.id, c]));
  // Names: the same course written as the planner, the Conflict Report and Data Check have it.
  assert.deepStrictEqual([E.noteCourseName(sec('a')), E.noteCourseName(sec('a', { quarter: ' au ', year: 2027.0, prefix: 'bio  a', number: '201.0', section: ' b ' })),
    E.noteCourseName(sec('a', { year: '2027.0', number: 450 })), E.noteCourseName(sec('a', { section: '' }))],
    ['AU 2027 ARCHY 205 A', 'AU 2027 BIO A 201 B', 'AU 2027 ARCHY 450 A', 'AU 2027 ARCHY 205'], 'course names, written one way');
  const a = sec('x|2027-28!5'), b = sec('y|2027-28!9', { sheet: 'ANTH', prefix: 'ANTH', number: '215', rooms: ['SAV 264', 'DEN 201'] });
  const o1 = res('O1', 'think', [a.id, b.id]);
  const n = plain(E.noteOf(o1, ids([a, b])));
  assert.deepStrictEqual(n, { name: 'O1 | AU 2027 ANTH 215 A | AU 2027 ARCHY 205 A', fingerprint: 'AU 2027 ANTH 215 A | X,,X,, | 600 | 680 | DEN 201+SAV 264 ; AU 2027 ARCHY 205 A | X,,X,, | 600 | 680 | ',
    sheets: ['ANTH', 'ARCHY'], department: false, why: '' }, 'an O1 note: courses sorted by name, rooms sorted, both sheets');
  assert.deepStrictEqual(plain(E.noteOf(res('O1', 'think', [b.id, a.id]), ids([a, b]))), n, 'the same whichever order the result names them');
  // What changes the fingerprint: days, times and rooms for every rule; seats for O3; requested or assigned for O4; the
  // linked-course cell for L1. Ids, titles and instructors do not.
  const fp = (rule, more, level) => E.noteOf(res(rule, level || 'think', [a.id, b.id]), ids([Object.assign({}, a, more), b])).fingerprint;
  const base = rule => fp(rule, {});
  for (const rule of ['O1', 'O3', 'O4', 'L1']) {
    for (const change of [{ days: ['X', '', '', '', ''] }, { start: 610 }, { end: 690 }, { rooms: ['DEN 201'] }]) {
      assert.notStrictEqual(fp(rule, change), base(rule), rule + ': ' + JSON.stringify(change) + ' changes the fingerprint');
    }
    assert.strictEqual(fp(rule, { title: 'Other', instructor: 'Someone', row: 12 }), base(rule), rule + ': a title or instructor does not');
    assert.strictEqual(fp(rule, { days: ['x', ' ', 'X ', '', ''] }), base(rule), rule + ': days written in other case or with spaces do not');
  }
  assert.deepStrictEqual(['O1', 'O3', 'O4', 'L1'].map(rule => fp(rule, { seats: 120 }) !== base(rule)), [false, true, false, false], 'seats count for O3 only');
  assert.deepStrictEqual(['O1', 'O3', 'O4', 'L1'].map(rule => fp(rule, { roomRequested: true }) !== base(rule)), [false, false, true, false], 'a requested room counts for O4 only');
  assert.deepStrictEqual(['O1', 'O3', 'O4', 'L1'].map(rule => fp(rule, { joint: 'with ANTH 469' }) !== base(rule)), [false, false, false, true], 'the linked-course cell counts for L1 only');
  assert.strictEqual(E.noteOf(res('L1', 'think', [a.id], { value: 'ANTH 469' }), ids([a])).name, 'L1 | AU 2027 ARCHY 205 A | ANTH 469', 'an L1 name has the course its cell names');
  // Notes that cannot be dismissed say why.
  const why = (r, list) => E.noteOf(r, ids(list || [a, b])).why;
  assert.deepStrictEqual([why(res('P1', 'must', [a.id])), why(res('O2', 'think', [], { key: 'O2|not checked' })), why(res('C1', 'think', [], { key: 'C1|HEB|no core' })),
    why(res('S1', 'think', [], { key: 'S1|not checked' })), why(res('O1', 'think', [a.id, 'z']), [a, sec('z', { number: '2xx' })]), why(res('O1', 'think', [a.id, 'z']), [a, sec('z', { number: '' })]),
    why(res('O1', 'think', [a.id, 'gone'])), why(res('O1', 'think', []))],
    ['Only a think-about-it note can be dismissed.', 'A note that says something was not checked cannot be dismissed.', 'A note that says something was not checked cannot be dismissed.',
      'A note that says something was not checked cannot be dismissed.', 'This note names a course without a three-digit number, so it cannot be dismissed.',
      'This note names a course without a three-digit number, so it cannot be dismissed.', 'This note names a course without a three-digit number, so it cannot be dismissed.',
      'This note names a course without a three-digit number, so it cannot be dismissed.'], 'why a note cannot be dismissed');
  // Department notes: named by key, no fingerprint, the owner only.
  const p3 = res('P3', 'think', [a.id, b.id], { key: 'P3|AU 2027|10:00' }), c1 = res('C1', 'think', [], { key: 'C1|2027-28|ASCI|BIOA 201' });
  assert.deepStrictEqual([plain(E.noteOf(p3, ids([a, b]))), plain(E.noteOf(c1, {}))],
    [{ name: 'P3|AU 2027|10:00', fingerprint: '', sheets: ['ANTH', 'ARCHY'], department: true, why: '' }, { name: 'C1|2027-28|ASCI|BIOA 201', fingerprint: '', sheets: [], department: true, why: '' }],
    'P3 and C1: by key, with no fingerprint');
  assert.deepStrictEqual(plain(E.departmentNotes), ['P3', 'C1', 'C2'], 'the department notes');
  // S4 and S5: about a course not in the plan, so named by key and lasting the year, for the editors of its sheet. S1: its
  // course and the prerequisites not offered, since it reads no day, time or room.
  const s4 = res('S4', 'think', [], { key: 'S4|2027-28|BIO A 206', subject: 'BIO A 206' });
  assert.deepStrictEqual([plain(E.noteOf(s4, {})), plain(E.noteOf(Object.assign({}, s4, { rule: 'S5', key: 'S5|2027-28|BIO A 206' }), {})), why(res('S4', 'think', [], { key: 'S4|2027-28|not checked' }))],
    [{ name: 'S4|2027-28|BIO A 206', fingerprint: '', sheets: ['BIO A'], department: false, why: '' }, { name: 'S5|2027-28|BIO A 206', fingerprint: '', sheets: ['BIO A'], department: false, why: '' },
      'A note that says something was not checked cannot be dismissed.'], 'S4 and S5: by key, the course\'s sheet');
  assert.deepStrictEqual(plain(E.yearNotes), ['P3', 'C1', 'C2', 'S4', 'S5'], 'the notes that last the year');
  const s1 = more => plain(E.noteOf(res('S1', 'think', [a.id], { value: 'ANTH 215' }), ids([Object.assign({}, a, more)])));
  assert.deepStrictEqual(s1(), { name: 'S1 | AU 2027 ARCHY 205 A', fingerprint: 'AU 2027 ARCHY 205 A | ANTH 215', sheets: ['ARCHY'], department: false, why: '' }, 'an S1 note');
  assert.deepStrictEqual(s1({ days: ['', 'X', '', 'X', ''], start: 700, end: 780, rooms: ['DEN 201'] }), s1(), 'S1: another time or room does not bring it back');
  assert.notStrictEqual(E.noteOf(res('S1', 'think', [a.id], { value: 'ANTH 215; ARCHY 105' }), ids([a])).fingerprint, s1().fingerprint, 'S1: another missing prerequisite does');
  // dismissalOf: a record applies while its name and fingerprint match; else the newest by name is "before".
  const rec = (id, at, more) => Object.assign({ id, at, note: n.name, fingerprint: n.fingerprint }, more);
  const d = (r, list, map) => { const x = E.dismissalOf(r, map || ids([a, b]), list); return [x.record && x.record.id, x.before && x.before.id]; };
  assert.deepStrictEqual(d(o1, []), [null, null], 'no records');
  assert.deepStrictEqual(d(o1, [rec('r1', 1)]), ['r1', null], 'a matching record applies');
  assert.deepStrictEqual(d(o1, [rec('r1', 1, { fingerprint: n.fingerprint + '  ', note: ' ' + n.name })]), ['r1', null], 'compared trimmed, as the tab is read');
  assert.deepStrictEqual(d(o1, [rec('r1', 1), rec('r2', 5)]), ['r2', null], 'the newest of those that match');
  assert.deepStrictEqual(d(o1, [rec('r1', 5, { fingerprint: 'old' }), rec('r2', 1)]), ['r2', null], 'an older matching record still applies (two rows can share a name)');
  assert.deepStrictEqual(d(o1, [rec('r1', 1, { fingerprint: 'old' }), rec('r2', 3, { fingerprint: 'older' })]), [null, 'r2'], 'none match: the newest by name comes back as before');
  assert.deepStrictEqual(d(o1, [rec('r1', 1, { note: 'O1 | something else' })]), [null, null], 'another note\'s record is not before');
  assert.deepStrictEqual(d(p3, [{ id: 'r3', at: 1, note: 'P3|AU 2027|10:00', fingerprint: 'anything' }]), ['r3', null], 'a department note ignores the fingerprint');
  assert.deepStrictEqual(d(res('O1', 'think', [a.id, 'z']), [rec('r4', 1, { note: 'O1 | AU 2027 ARCHY 205 A | AU 2027 ARCHY 2XX A' })], ids([a, sec('z', { number: '2xx' })])), [null, null],
    'a note that cannot be dismissed has no dismissal');
  // In an empty context (the page), the same.
  const src = S('planRules_').toString();
  const fresh = vm.runInContext('(' + src + ')()', vm.createContext({}));
  assert.deepStrictEqual(plain(fresh.noteOf(o1, ids([a, b]))), n, 'noteOf: the same in an empty context');
}
console.log('Dismissed notes (Rules.gs): names, fingerprints by rule, why not, department notes, which record applies: all checks pass');

// ---------- Sequence rules S1, S4 and S5 (course-planner/PLAN.md, step 3) ----------
// tests/fixtures/sequence-golden.json contains what Time Schedule Viz's own code (bookmarklet-time-schedule-viz-generic.js)
// says about the 80 prerequisites in the public catalog and about generated offering histories; the engine must agree.
// tests/make-sequence-golden.js made it from tests/fixtures/catalog-2026-12-13.json, the public catalog pages for ANTH,
// ARCHY and BIO A as Scraper.gs reads them (descriptions cut to their "Prerequisite:" text).
{
  const E = R();
  const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'sequence-golden.json'), 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'catalog-2026-12-13.json'), 'utf8'));
  const ours = ['ANTH', 'ARCHY', 'BIO A'];
  const spaced = k => k.replace(/^BIOA /, 'BIO A ');   // the engine writes prefixes without spaces
  const tsq = term => ({ AU: 'AUT', WI: 'WIN', SP: 'SPR' })[term.slice(0, 2)] + term.slice(3);

  // The catalog's titles, as Scraper.gs now saves them in a fifth column.
  const honors = plain(S('parseCatalogPage_')('<p><b>ANTH 466 Anthropology Honors Thesis ([1-9]-, max. 18) SSc</b><br/>Thesis. Prerequisite: ANTH 213.<br/><a href="x">View course details in MyPlan: ANTH 466</a></p>', [{ prefix: 'ANTH' }], ['SSc']));
  assert.deepStrictEqual(honors, [['ANTH 466', 'SSc', 'FALSE', 'Thesis. Prerequisite: ANTH 213.', 'Anthropology Honors Thesis']], 'catalog row with its title');
  assert(catalog.length === 310 && catalog.every(r => r.length === 5 && r[4] && !/\(/.test(r[4])), 'every catalog fixture row has a title without credits');
  // The forecast page reads Ref_GenEd's first four columns by position, so the Title column changes nothing it shows.
  const four = [['Course ID', 'Gen Ed', 'W', 'Description']].concat(catalog.map(r => r.slice(0, 4)));
  const five = [['Course ID', 'Gen Ed', 'W', 'Description', 'Title']].concat(catalog);
  assert.deepStrictEqual(plain(S('getGenEdMap_')(null, { Ref_GenEd: five })), plain(S('getGenEdMap_')(null, { Ref_GenEd: four })), 'the forecast Gen Ed map is the same with the Title column');

  // Prerequisites: the same parts as Time Schedule Viz for all 80 catalog texts, apart from the parts that name a level
  // ("one 200-level ARCHY course"), which S1 checks and Time Schedule Viz leaves out (Ben, 13 December 2026).
  assert.strictEqual(golden.prerequisites.length, 80, '80 catalog prerequisites');
  const isLevel = k => /^\S+ \dxx$/.test(k), withLevel = [];
  golden.prerequisites.forEach(p => {
    assert.strictEqual(E.prerequisiteText(catalog.find(r => r[0] === p.id)[3]), p.text, 'prerequisite text of ' + p.id);
    const parts = plain(E.prerequisiteParts(p.text, ours));
    assert.deepStrictEqual(parts.filter(part => !part.some(isLevel)).map(part => part.map(spaced)), p.parts, 'prerequisite parts of ' + p.id + ': ' + p.text);
    if (parts.some(part => part.some(isLevel))) withLevel.push(p.id);
    if (p.parts.length || parts.length) assert(parts.length, 'S1 checks ' + p.id);
  });
  assert.strictEqual(golden.prerequisites.filter(p => p.parts.length).length, 24, 'Time Schedule Viz checks 24 of the 80');
  assert.deepStrictEqual(withLevel, ['ANTH 361', 'ANTH 371', 'ANTH 373', 'ANTH 412', 'ANTH 423', 'ANTH 437', 'ANTH 442', 'ANTH 458', 'ARCHY 304', 'ARCHY 319',
    'ARCHY 325', 'ARCHY 372', 'ARCHY 373', 'ARCHY 377', 'ARCHY 403', 'ARCHY 450', 'ARCHY 459', 'ARCHY 465', 'ARCHY 469', 'ARCHY 472', 'ARCHY 473', 'ARCHY 480',
    'ARCHY 484', 'ARCHY 510'], 'the 24 prerequisites with a level part');
  assert.strictEqual(golden.prerequisites.filter(p => E.prerequisiteParts(p.text, ours).length).length, 48, 'S1 checks 48 of the 80');
  assert.deepStrictEqual(plain(E.prerequisiteParts('either BIO A 201, ARCHY 205, or one 200-level ANTH course', ours)), [['BIOA 201', 'ARCHY 205', 'ANTH 2xx']], 'ANTH 458: a level among alternatives, in order');
  assert.deepStrictEqual(plain(E.prerequisiteParts('any 200 level ARCHY course', ours)), [['ARCHY 2xx']], '"any 200 level", without the hyphen');
  for (const t of ['either one 200-level ANTH course or LING 203', 'either one 200-level ANTH course or one AAS/AES course', 'one 200-level CHEM course', 'upper-level graduate standing'])
    assert.deepStrictEqual(plain(E.prerequisiteParts(t, ours)), [], 'left out: ' + t);
  // Another department's course as an alternative: S1 never flags the part, since that department may offer it (Ben, 13 December 2026).
  assert.deepStrictEqual(plain(E.prerequisiteParts('either BIO A 201 or BIOL 180', ours)), [], 'a part with BIOL 180 is left out');
  // In the catalog, "permission" comes with "instructor"; a part that names only permission is left out too.
  assert.deepStrictEqual(plain(E.prerequisiteParts('ARCHY 205 or permission of the department', ours)), [], 'a part with another way in is left out');
  assert.deepStrictEqual(plain(E.prerequisiteParts('ARCHY 205 or BIO A 201', ours)), [['ARCHY 205', 'BIOA 201']], 'alternatives, with BIO A written BIOA');

  // The rotation calendar (S4) and Not offered (S5), case by case.
  const decode = c => ({
    planned: c.planned.map(s => { const [quarter, year, prefix, number] = s.split('|'); return { quarter, year: Number(year), prefix, number, joint: '' }; }),
    settings: { prefixes: ours, planYears: c.planYears, planY0: c.planY0, genEdRows: catalog,
      history: { rows: c.rows.map(s => { const [q, k, e] = s.split('|'); return [q, k, 1, Number(e), 60]; }), reads: c.reads.map(s => s.split('|').concat(['2026-12-13'])) } }
  });
  let compared = 0, over = 0, notOffered = 0;
  golden.cases.forEach((gc, i) => {
    const { planned, settings } = decode(gc.input);
    const cal = plain(E.rotationCalendar(planned, settings, gc.input.planY0));
    assert.strictEqual(Object.values(cal.ready).every(Boolean), gc.expected.ready, 'case ' + i + ': every quarter read');
    const results = plain(E.sequenceChecks(planned, settings));
    if (!gc.expected.ready) {
      assert(results.some(r => r.key === 'S4|2027-28|not checked') && results.some(r => r.key === 'S5|2027-28|not checked'), 'case ' + i + ': S4 and S5 say they were not checked');
      return;
    }
    compared++;
    // Time Schedule Viz's "next" (due the year after the plan) is "later" here; its "due" cannot occur, because the
    // plan year counts as complete.
    const mine = {}, theirs = {};
    Object.keys(cal.courses).forEach(k => { const c = cal.courses[k]; mine[spaced(k)] = [c.years.join(','), c.max, c.status, c.status === 'over' ? c.exp : null]; });
    Object.keys(gc.expected.rotation).forEach(k => { const r = gc.expected.rotation[k]; theirs[k] = [r[0], r[1], r[2] === 'next' ? 'later' : r[2], r[3]]; });
    assert.deepStrictEqual(mine, theirs, 'case ' + i + ': rotation calendar');
    const s4 = results.filter(r => r.rule === 'S4').map(r => r.subject).sort();
    assert.deepStrictEqual(s4, Object.keys(theirs).filter(k => theirs[k][2] === 'over').sort(), 'case ' + i + ': S4 for every overdue course');
    const s5 = {};
    results.filter(r => r.rule === 'S5').forEach(r => { s5[r.subject] = r.value ? tsq(r.value) : null; });
    assert.deepStrictEqual(s5, gc.expected.notOffered, 'case ' + i + ': S5 matches Not offered');
    over += s4.length; notOffered += Object.keys(s5).length;
  });
  assert(compared >= 6 && over > 50 && notOffered > 100, 'the cases exercise S4 and S5: ' + compared + ' cases, ' + over + ' overdue, ' + notOffered + ' not offered');

  // S1 by hand. The plan has tabs for 2026-27 and 2027-28.
  const row = (id, quarter, year, name, joint) => ({ id, quarter, year, prefix: name.replace(/ \d{3}$/, ''), number: name.slice(-3), joint: joint || '' });
  const s1 = (planned, extra) => plain(E.sequenceChecks(planned, Object.assign({ prefixes: ours, planYears: [2026, 2027], genEdRows: catalog, history: { rows: [], reads: [] } }, extra || {}))).filter(r => r.rule === 'S1');
  let res = s1([row(1, 'WI', 2028, 'ARCHY 299'), row(2, 'WI', 2028, 'ARCHY 299')]);
  assert.deepStrictEqual(res.map(r => [r.key, r.level, r.value, r.sections]), [['S1|WI 2028|ARCHY 299', 'think', 'ARCHY 105 or ARCHY 205', [1, 2]]], 'S1: ARCHY 299 without ARCHY 105 or 205');
  assert.strictEqual(res[0].message, 'ARCHY 299 in WI 2028: no course offered in WI 2027, SP 2027 or AU 2027 meets its prerequisite ARCHY 105 or ARCHY 205.', 'S1 message');
  assert.deepStrictEqual(s1([row(1, 'WI', 2028, 'ARCHY 299'), row(2, 'AU', 2027, 'ARCHY 205')]), [], 'S1: ARCHY 205 in AU 2027 is enough');
  assert.deepStrictEqual(s1([row(1, 'WI', 2028, 'ARCHY 299'), row(2, 'WI', 2028, 'ARCHY 205')]), s1([row(1, 'WI', 2028, 'ARCHY 299')]).map(r => Object.assign(r, { sections: [1] })), 'S1: the same quarter does not count');
  assert.deepStrictEqual(s1([row(1, 'SP', 2028, 'BIO A 420')]).map(r => r.value), ['ANTH 215'], 'S1: BIO A 420 needs ANTH 215');
  assert.deepStrictEqual(s1([row(1, 'SP', 2028, 'BIO A 420'), row(2, 'AU', 2027, 'BIO A 215', 'jointly with ANTH 215')]), [], 'S1: a joint listing in the plan offers ANTH 215');
  // "one 200-level ARCHY course": any 200-level ARCHY course in the three quarters before. Other courses in these plans have
  // prerequisites of their own, so the checks below look at the course under test only.
  const s1of = (name, planned) => s1(planned).filter(r => r.subject === name);
  res = s1of('ARCHY 304', [row(1, 'AU', 2027, 'ARCHY 304')]);
  assert.deepStrictEqual(res.map(r => [r.key, r.value]), [['S1|AU 2027|ARCHY 304', 'any 200-level ARCHY course']], 'S1: ARCHY 304 without a 200-level ARCHY course');
  assert.strictEqual(res[0].message, 'ARCHY 304 in AU 2027: no course offered in AU 2026, WI 2027 or SP 2027 meets its prerequisite any 200-level ARCHY course.', 'S1 level message');
  assert.deepStrictEqual(s1of('ARCHY 304', [row(1, 'AU', 2027, 'ARCHY 304'), row(2, 'WI', 2027, 'ARCHY 299')]), [], 'S1: ARCHY 299 in WI 2027 is a 200-level ARCHY course');
  for (const [q, y, other] of [['AU', 2027, 'ARCHY 205'], ['WI', 2027, 'ARCHY 305'], ['WI', 2027, 'ANTH 205'], ['WI', 2027, 'ARCHY 105']])
    assert.deepStrictEqual(s1of('ARCHY 304', [row(1, 'AU', 2027, 'ARCHY 304'), row(2, q, y, other)]).map(r => r.key), ['S1|AU 2027|ARCHY 304'], 'S1: ' + other + ' in ' + q + ' ' + y + ' does not meet it');
  assert.deepStrictEqual(s1of('ANTH 458', [row(1, 'AU', 2027, 'ANTH 458'), row(2, 'SP', 2027, 'ANTH 210')]), [], 'S1: ANTH 458 met by a 200-level ANTH course');
  assert.deepStrictEqual(s1of('ANTH 458', [row(1, 'AU', 2027, 'ANTH 458')]).map(r => r.value), ['BIO A 201 or ARCHY 205 or any 200-level ANTH course'], 'S1: ANTH 458 names all three');
  assert.deepStrictEqual(s1of('ARCHY 304', [row(1, 'AU', 2027, 'ARCHY 304'), row(2, 'SP', 2027, 'ANTH 299', 'jointly with ARCHY 299')]), [], 'S1: a joint listing counts for the level');
  assert.deepStrictEqual(s1([row(1, 'SP', 2028, 'BIO A 355')]), [], 'S1: BIO A 355 ("either BIO A 201 or BIOL 180") is never flagged');
  assert.deepStrictEqual(s1([row(1, 'AU', 2027, 'ANTH 566')]).map(r => r.value), ['ANTH 565'], 'S1 checks 500-level courses too');
  // Before the plan years, the history decides; a quarter neither covers makes S1 say it was not checked.
  const early = [row(1, 'AU', 2026, 'ARCHY 299')];
  res = s1(early);
  assert.deepStrictEqual(res.map(r => r.key), ['S1|AU 2026|ARCHY 299|not checked'], 'S1 not checked without history');
  assert.strictEqual(res[0].message, 'The prerequisite of ARCHY 299 in AU 2026 was not checked, because AU 2025, WI 2026 and SP 2026 are in no planning tab and have not been read from the Time Schedule.', 'S1 not-checked message');
  const reads = ['AUT2025', 'WIN2026', 'SPR2026'].map(q => [q, 'ARCHY', '2026-12-13', 3]);
  assert.deepStrictEqual(s1(early, { history: { rows: [['WIN2026', 'ARCHY 205', 1, 41, 50]], reads } }), [], 'S1: ARCHY 205 in the WIN 2026 history');
  assert.deepStrictEqual(s1(early, { history: { rows: [['WIN2026', 'ARCHY 205', 1, 0, 50]], reads } }).map(r => r.key), ['S1|AU 2026|ARCHY 299'], 'S1: a section with no students was not offered');
  const early304 = [row(1, 'AU', 2026, 'ARCHY 304')];
  assert.deepStrictEqual(s1(early304, { history: { rows: [['WIN2026', 'ARCHY 270', 1, 12, 20]], reads } }), [], 'S1: a 200-level ARCHY course in the history');
  assert.deepStrictEqual(s1(early304, { history: { rows: [['WIN2026', 'ARCHY 370', 1, 12, 20]], reads } }).map(r => r.key), ['S1|AU 2026|ARCHY 304'], 'S1: a 300-level course in the history does not count');

  // S4 and S5 by hand, for the 2027-28 plan: ANTH 469 every other year until SP 2025; ANTH 371 last in WI 2025 and
  // ANTH 373 last in SP 2025 (the cut-off is Winter three years before SP 2028); ANTH 101 in the plan.
  const allReads = [];
  for (let a = 2021; a <= 2026; a++) ['AUT' + (a - 1), 'WIN' + a, 'SPR' + a].forEach(q => ours.forEach(p => allReads.push([q, p, '2026-12-13', 1])));
  const hist = [['SPR2021', 'ANTH 469', 1, 30, 40], ['SPR2023', 'ANTH 469', 1, 28, 40], ['SPR2025', 'ANTH 469', 1, 31, 40],
    ['WIN2025', 'ANTH 371', 1, 20, 40], ['SPR2025', 'ANTH 373', 1, 20, 40]];
  const seq = (reads, planned) => plain(E.sequenceChecks(planned || [row(1, 'AU', 2027, 'ANTH 101')], { prefixes: ours, planYears: [2026, 2027], genEdRows: catalog.filter(r => /^ANTH (101|371|373|469)$/.test(r[0])), history: { rows: hist, reads } }));
  res = seq(allReads).filter(r => r.rule !== 'S1');
  assert.deepStrictEqual(res.map(r => r.key), ['S5|2027-28|ANTH 371', 'S4|2027-28|ANTH 469'], 'S4 for ANTH 469; S5 for ANTH 371 but not ANTH 373');
  assert.strictEqual(res[1].message, 'ANTH 469 was offered in 2020-21, 2022-23 and 2024-25 (every 2 years) and was expected by 2026-27, but it is not in the 2027-28 plan.', 'S4 message');
  assert.strictEqual(res[0].message, 'ANTH 371 is in the catalog but was last offered in WI 2025, and it is not in the 2027-28 plan.', 'S5 message');
  assert.deepStrictEqual(seq(allReads, [row(1, 'AU', 2027, 'ANTH 101'), row(2, 'SP', 2028, 'ANTH 469')]).filter(r => r.rule === 'S4'), [], 'S4: ANTH 469 in the plan year');
  hist[2][0] = 'WIN2025';   // last offered in Winter: overdue and not offered for three years, as Time Schedule Viz flags it twice
  assert.deepStrictEqual(seq(allReads).filter(r => r.subject === 'ANTH 469').map(r => r.rule), ['S4', 'S5'], 'S4 and S5 for ANTH 469 last offered WI 2025');
  hist[2][0] = 'SPR2025';
  res = seq(allReads.filter(r => !(r[0] === 'WIN2024' && r[1] === 'BIO A')));
  assert.deepStrictEqual(res.map(r => r.key), ['S4|2027-28|not checked', 'S5|2027-28|not checked', 'S5|2027-28|ANTH 371', 'S4|2027-28|ANTH 469'], 'S4 and S5: BIO A not checked, ANTH still checked');
  assert(/could not be checked for BIO A, because/.test(res[0].message), 'not-checked message names BIO A: ' + res[0].message);

  // A prefix whose 2026-27 tab was not read (missing, or skipped by Data Check) is unknown for that year, not empty.
  const partTabs = { planYears: { ANTH: [2026, 2027], ARCHY: [2026, 2027], 'BIO A': [2027] } };
  res = s1([row(1, 'AU', 2027, 'BIO A 389'), row(2, 'AU', 2027, 'BIO A 420')], partTabs);
  assert.deepStrictEqual(res.map(r => r.key), ['S1|AU 2027|BIO A 389|not checked', 'S1|AU 2027|BIO A 420'], 'S1: BIO A 388 unknown in 2026-27; ANTH 215 known and not offered');
  assert.deepStrictEqual(s1([row(1, 'AU', 2027, 'BIO A 389')], { planYears: [2026, 2027] }).map(r => r.key), ['S1|AU 2027|BIO A 389'], 'S1: with every tab read, BIO A 388 is not offered');
  // Without planYears, each prefix's years come from its own rows: ANTH rows in 2026-27 say nothing about BIO A.
  assert.deepStrictEqual(s1([row(1, 'AU', 2026, 'ANTH 101'), row(2, 'AU', 2027, 'BIO A 389')], { planYears: undefined }).map(r => r.key), ['S1|AU 2027|BIO A 389|not checked'], 'S1: tabs by prefix when planYears is not given');
  res = plain(E.sequenceChecks([row(1, 'AU', 2027, 'ANTH 101')], Object.assign({ prefixes: ours, genEdRows: catalog.filter(r => /^(ANTH (101|371|373|469)|BIO A 201)$/.test(r[0])), history: { rows: hist, reads: allReads.filter(r => Number(r[0].slice(3)) < 2026 || r[0] === 'WIN2026' || r[0] === 'SPR2026') } }, partTabs)));
  assert.deepStrictEqual(res.map(r => r.key), ['S4|2027-28|not checked', 'S5|2027-28|not checked', 'S5|2027-28|ANTH 371', 'S4|2027-28|ANTH 469'], 'S4 and S5: BIO A not checked when its 2026-27 tab is missing; ANTH checked');
  assert(/for BIO A,/.test(res[0].message), 'names BIO A: ' + res[0].message);

  // Every S result: think-about-it, a plain sentence, a distinct key; and the engine gives the same in a fresh context.
  const { planned, settings } = decode(golden.cases[0].input);
  const all = plain(E.sequenceChecks(planned, settings)).concat(s1([row(1, 'WI', 2028, 'ARCHY 299'), row(2, 'SP', 2028, 'BIO A 389')]));
  for (const r of all) {
    assert.strictEqual(r.level, 'think', r.key + ' is think-about-it');
    assert(/^[A-Z].*\.$/.test(r.message) && !/undefined|null|NaN/.test(r.message), 'a plain sentence: ' + r.message);
  }
  assert.strictEqual(new Set(all.map(r => r.key)).size, all.length, 'S1, S4 and S5 keys are distinct');
  const engine = vm.runInContext('(' + S('planRules_').toString() + ')()', vm.createContext({}));
  assert.deepStrictEqual(plain(engine.sequenceChecks(JSON.parse(JSON.stringify(planned)), JSON.parse(JSON.stringify(settings)))), plain(E.sequenceChecks(planned, settings)), 'sequenceChecks: same results in a fresh context');
}
console.log('Sequence rules S1, S4, S5: prerequisites and rotation match Time Schedule Viz; hand cases: all checks pass');

// Comments cut by lines: // to the end of the line and /* ... */ whole, except inside '...' or "..." strings, which
// end at their quote or the line's end. For our page scripts this removes the comments and nothing else.
const cutComments = src => {
  let out = '', i = 0, quote = null;
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      out += ch;
      if (ch === '\\') { out += src[i + 1] || ''; i += 2; continue; }
      if (ch === quote || ch === '\n') quote = null;
      i++; continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; i++; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); i = end === -1 ? src.length : end + 2; continue; }
    out += ch; i++;
  }
  return out;
};
assert.strictEqual(cutComments("a = 1; // note\nb = '//x'; /* one\ntwo */ c = \"/*y*/\";"), "a = 1; \nb = '//x';  c = \"/*y*/\";", 'comments cut, strings kept');

// A model of Google's comment stripping, fitted on 15 December 2026 to three scripts as Google served them (the student
// page at /dev and at /exec, and the planner): it gives each exactly, apart from spaces and blank lines. It cuts // to
// the end of the line and /* ... */ whole. It skips '...' and "..." strings, which run across line breaks to their
// closing quote. It skips a "regular expression", a / after an operator, a bracket or a keyword such as return, which
// also runs across line breaks, to the next /. It does not skip template literals. In the model, `</h3>` in a template
// literal starts such a "regular expression" (handoff, "The student page"). Google's own rules were not seen.
const stripComments = src => {
  const opens = '(,=:[!&|?{};+-*%<>~^', words = ['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof'];
  let out = '', i = 0, quote = null, last = '', word = '';
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      out += ch;
      if (ch === '\\') { out += src[i + 1] || ''; i += 2; continue; }
      if (ch === quote) { quote = null; last = ch; word = ''; }
      i++; continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; i++; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); i = end === -1 ? src.length : end + 2; continue; }
    if (ch === '/' && (last === '' || opens.includes(last) || words.includes(word))) {
      let j = i + 1, inClass = false;
      while (j < src.length) {
        const c = src[j];
        if (c === '\\') { j += 2; continue; }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
        j++;
      }
      out += src.slice(i, j + 1); i = j + 1; last = '/'; word = ''; continue;
    }
    out += ch;
    if (/[\w$]/.test(ch)) { word = (/[\w$]/.test(last) ? word : '') + ch; last = ch; } else if (!/\s/.test(ch)) { last = ch; word = ''; }
    i++;
  }
  return out;
};
assert.strictEqual(stripComments("a = 1; // note\nb = '//x'; /* one\ntwo */ c = \"/*y*/\";"), "a = 1; \nb = '//x';  c = \"/*y*/\";", 'the stripping model skips strings');
// What broke the student page on 15 December 2026, and the way round it.
const broke = "html += `<h3>Options</h3>`;\n// The Settings tab's order\nconst myPlan = 'https://myplan.uw.edu/';\nf();";
assert(/const myPlan = 'https:\n/.test(stripComments(broke)), 'a closing tag in a template literal, then an apostrophe in a comment, cuts a later link');
assert.strictEqual(stripComments(broke.replace('</h3>', '<\\/h3>')), cutComments(broke.replace('</h3>', '<\\/h3>')), 'written <\\/h3>, only the comment goes');
assert.strictEqual(stripComments('x = a / b; y = 1; // c\n'), 'x = a / b; y = 1; \n', 'a division is not a regular expression');
assert.strictEqual(stripComments("if (!s || /[\"'<>]/.test(s)) return ''; // c\n"), "if (!s || /[\"'<>]/.test(s)) return ''; \n", 'quotes inside a regular expression');
// Every page script, as Google strips it, loses its comments and nothing else.
for (const f of ['Index.html', 'ScheduleDashboard.html', 'SetupForm.html', 'PlannerCheck.html', 'PlannerPage.html']) {
  [...fs.readFileSync(path.join(DIR, f), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].forEach((m, n) => {
    const got = stripComments(m[1]), want = cutComments(m[1]);
    let k = 0; while (k < got.length && got[k] === want[k]) k++;
    assert(got === want, f + ', script ' + (n + 1) + ': Google\'s stripping goes out of step at line ' + m[1].slice(0, k).split('\n').length + ' of the script');
  });
}

// ---------- Course planner, step 4, first part: the page check (Planner.gs, PlannerCheck.html) ----------
{
  const sample = plain(S('plannerSample_')());
  const server = plain(R().scheduleChecks(sample.sections, sample.settings));
  assert.deepStrictEqual([...new Set(server.map(r => r.rule))].sort(), ['O1', 'O4', 'O5', 'P1', 'P2'], 'the made-up sections break P1, P2, O1, O4 and O5: ' + server.map(r => r.rule));
  assert(server.every(r => r.rule !== 'O2'), 'O2 is checked (the sample has option data) and finds nothing');

  // The engine written into a <script>: no text that would end the script or a template scriptlet, and it still runs,
  // with the same results, after the stripping above removes its // comments.
  const inline = S('plannerEngineSource_')();
  assert(!/<\/script|<!--|<\?|\?>/i.test(inline), 'the engine source has no </script, <!--, <? or ?>');
  const stripped = stripComments(inline);
  assert(stripped.length < inline.length, 'the stripping model removes the engine\'s comments (' + (inline.length - stripped.length) + ' characters)');
  const fromInline = vm.runInContext(stripped + '()', vm.createContext({}));
  assert.deepStrictEqual(plain(fromInline.scheduleChecks(JSON.parse(JSON.stringify(sample.sections)), sample.settings)), server, 'stripped engine: same results as the server');
  if (ctx.__captured) {
    assert.deepStrictEqual(plain(fromInline.scheduleChecks(JSON.parse(JSON.stringify(ctx.__captured)), JSON.parse(JSON.stringify(ctx.__capturedSettings)))),
      plain(R().scheduleChecks(ctx.__captured, ctx.__capturedSettings)), 'stripped engine: same results on the golden Conflict Report sections');
  }

  // The engine sent as JSON text: no "/" at all, so nothing for the stripping to cut, and it parses back exactly.
  const json = S('plannerEngineJson_')();
  assert(!/[\/<>&]/.test(json), 'the engine JSON has no /, <, > or &');
  assert.strictEqual(JSON.parse(json), S('planRules_').toString(), 'the engine JSON parses back to the source');
  assert.strictEqual(stripComments(json), json, 'the stripping model leaves the engine JSON alone');

  // doGet serves ?page=planner&check=1 from the PlannerCheck template, with the four values the page reads.
  let made = null;
  const out = { setTitle(t) { this.title = t; return this; }, setXFrameOptionsMode() { return this; } };
  ctx.HtmlService = { XFrameOptionsMode: { DEFAULT: 'DEFAULT' }, createTemplateFromFile: name => (made = { name, evaluate() { return out; } }) };
  vm.runInContext('settingsCache_ = { department: "Anthropology", prefixes: [] }', ctx);
  assert.strictEqual(S('doGet')({ parameter: { page: 'planner', check: '1' } }), out, 'doGet returns the page check');
  assert.strictEqual(made.name, 'PlannerCheck', 'from PlannerCheck.html');
  assert.strictEqual(out.title, 'Anthropology Course Planner Check', 'titled with the department');
  assert.strictEqual(made.engineSource, inline);
  assert.strictEqual(made.engineJson, json);
  assert.deepStrictEqual(JSON.parse(made.sampleJson), sample);
  assert.deepStrictEqual(JSON.parse(made.expectedJson), server);

  // The page as Apps Script would serve it: scriptlets filled in, then run with a small fake document. Both ways of
  // sending the engine must give the server's results, before and after the stripping model.
  const html = fs.readFileSync(path.join(DIR, 'PlannerCheck.html'), 'utf8')
    .replace(/<\?!=\s*(\w+)\s*\?>/g, (m, k) => { assert(typeof made[k] === 'string', 'the template sets ' + k); return made[k]; });
  // Scripts run in page order; each script's text is what the page sees as served (stripped, when strip is true).
  // serve(id, text) may replace a script's text, to stand in for a change Google might make.
  const scripts = [...html.matchAll(/<script(?: id="([\w-]+)")?( type="application\/json")?>([\s\S]*?)<\/script>/g)];
  assert.deepStrictEqual(scripts.map(m => m[1] || '-'), ['pl-sample', 'pl-expected', 'pl-engine', '-', 'pl-inline', '-'], 'the page has its six scripts in order');
  const runPage = (strip, reply, serve, location) => {
    const els = {};
    const el = id => els[id] || (els[id] = { id, textContent: '', className: '', children: [], appendChild(c) { this.children.push(c); } });
    const calls = [];
    const runner = { withSuccessHandler(f) { this.ok = f; return this; }, withFailureHandler(f) { this.fail = f; return this; },
      getPlannerData(request) { calls.push('getPlannerData'); this.request = plain(request); reply(this); } };
    const page = vm.createContext({ JSON, String, Error, Math, document: { getElementById: el, createElement: () => ({ textContent: '', className: '' }) } });
    page.window = page;
    page.google = { script: { run: runner } };
    if (location) page.google.script.url = { getLocation: cb => cb(location) };
    for (const [, id, isJson, text] of scripts) {
      let served = isJson || !strip ? text : stripComments(text);
      if (serve) served = serve(id, served);
      if (id) el(id).textContent = served;
      if (isJson) continue;
      try { vm.runInContext(served, page); } catch (e) { assert.strictEqual(id, 'pl-inline', 'only the engine script may fail: ' + e.message); }
    }
    return { el, calls, runner };
  };
  const visitor = { access: { email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false }, plan: null, ms: 12 };
  for (const strip of [false, true]) {
    const p = runPage(strip, r => r.ok(visitor));
    const tag = strip ? ' (after stripping)' : '';
    assert(/^Engine written into the page: \d+ results \([A-Z0-9, ]+\), the same as the server’s\.$/.test(p.el('engInline').textContent),
      'inline engine matches the server' + tag + ': ' + p.el('engInline').textContent);
    assert.strictEqual(p.el('engInline').className, 'verdict ok', 'inline verdict is green' + tag);
    assert(/^Engine sent as text: .*the same as the server’s\.$/.test(p.el('engJson').textContent), 'JSON engine matches the server' + tag + ': ' + p.el('engJson').textContent);
    assert.strictEqual(p.el('engResults').children.length, server.length, 'every result is listed' + tag);
    assert.deepStrictEqual(p.calls, ['getPlannerData'], 'the page asks the server once' + tag);
    assert.strictEqual(p.el('whoEmail').textContent, 'The script sees you as student@uw.edu; it runs as its owner.');
    assert(/^You can view the planner but not change it\. To change courses, your email must be on the Planner editors list/.test(p.el('whoSheets').textContent),
      'a visitor not on the list is told they can view but not change');
  }
  // Which way to keep: the page says so for each outcome, using the length of the engine as served.
  const plain0 = runPage(false, r => r.ok(visitor));
  assert(/Google served it unchanged\.$/.test(plain0.el('engServed').textContent), 'unstripped: ' + plain0.el('engServed').textContent);
  assert.strictEqual(plain0.el('engKeep').textContent, 'Keep the engine written into the page: both ways work, and Google served it unchanged.');
  assert.strictEqual(plain0.el('engKeep').className, 'verdict ok');
  const cut = runPage(true, r => r.ok(visitor));
  assert(new RegExp('Google changed it \\(' + (inline.length - stripped.length) + ' characters fewer\\)\\.$').test(cut.el('engServed').textContent),
    'stripped: the page counts the characters Google removed: ' + cut.el('engServed').textContent);
  assert(/^Keep the engine sent as text: both ways work, but Google changed/.test(cut.el('engKeep').textContent), 'stripped: keep the text copy');
  const crlf = runPage(false, r => r.ok(visitor), (id, t) => id === 'pl-inline' ? t.replace(/\n/g, '\r\n') : t);
  assert(/served it unchanged/.test(crlf.el('engKeep').textContent), 'a change of line endings alone is not a change');
  const broken = runPage(false, r => r.ok(visitor), (id, t) => id === 'pl-inline' ? t.replace('function', 'functio n') : t);
  assert.strictEqual(broken.el('engInline').className, 'verdict bad', 'an engine script that does not parse is shown in red');
  assert.strictEqual(broken.el('engKeep').textContent, 'Keep the engine sent as text: the written one did not work.');
  assert.strictEqual(broken.el('engResults').children.length, server.length, 'the text copy\'s results are listed instead');
  const noText = runPage(false, r => r.ok(visitor), (id, t) => id === 'pl-engine' ? '' : t);
  assert.strictEqual(noText.el('engKeep').textContent, 'Keep the engine written into the page: the text copy did not work.');
  assert(/nothing to compare it with/.test(noText.el('engServed').textContent), 'no text copy, no comparison');
  const neither = runPage(false, r => r.ok(visitor), (id, t) => id === 'pl-engine' ? '' : id === 'pl-inline' ? 'x(' : t);
  assert.strictEqual(neither.el('engKeep').className, 'verdict bad', 'neither way works: red');
  assert(/must run on the server/.test(neither.el('engKeep').textContent));
  assert.deepStrictEqual(neither.calls, ['getPlannerData'], 'the email check still runs when the engine fails');

  const owner = runPage(false, r => r.ok({ access: { email: 'owner@uw.edu', isScriptUser: true, sheets: ['ANTH', 'ARCHY', 'BIO A'], editor: true }, plan: null, ms: 900 }));
  assert.strictEqual(owner.el('whoSheets').textContent, 'You can view the planner and change courses on the planning sheets for ANTH, ARCHY, BIO A.');
  const hidden = runPage(false, r => r.ok({ access: { email: '', isScriptUser: false, sheets: [], editor: false }, plan: null, ms: 3 }));
  assert.strictEqual(hidden.el('whoEmail').className, 'verdict bad', 'a hidden address is shown in red');
  const failed = runPage(false, r => r.fail(new Error('Authorization is required to perform that action.')));
  assert(/refused or failed: Authorization is required/.test(failed.el('whoEmail').textContent), 'a server error is shown');
  assert.strictEqual(failed.el('planWhat').textContent, 'No plan: the server refused or failed.');

  // The plan card: the server's counts, the rules run in the page on the plan, and notes. Made-up sections.
  const sampleSecs = plain(S('plannerSample_')()).sections.map(c => Object.assign(c, { sheet: c.prefix, tab: '2027-28', y0: 2027, label: 'AU ' + c.fullName }));
  sampleSecs.push(Object.assign({}, sampleSecs[0], { id: 's6', days: ['', '', '', '', ''], start: null, end: null }));
  const planReply = { access: visitor.access, error: '', ms: 1500, plan: { year: '2027-28', y0: 2027, years: ['2026-27', '2027-28'], focus: 'ARCHY',
    sheets: ['ANTH', 'ARCHY', 'BIO A'], tabs: ['2026-27', '2027-28'], sections: sampleSecs, notes: ['BIO A: no tab named 2027-28.'],
    settings: { prefixes: ['ANTH', 'ARCHY', 'BIO A'], options: [], genEd: [], genEdRows: [], planYears: { ARCHY: [2027] }, planY0: 2027, movable: [] },
    summary: { sections: 5, placed: 4, unplaced: 1, P1: 1, P2: 1, everySlotLit: 1, shapeUnknown: 1 } } };
  for (const strip of [false, true]) {
    const pl = runPage(strip, r => r.ok(planReply), null, { parameter: { prefix: 'ARCHY', year: '2027-28' } });
    assert.deepStrictEqual(pl.runner.request, { prefix: 'ARCHY', year: '2027-28' }, 'the page sends the address\'s prefix and year');
    assert.strictEqual(pl.el('planWhat').textContent, '2027-28 ARCHY: 5 sections, 4 with days and times and 1 without.');
    assert.strictEqual(pl.el('planWhat').className, 'verdict ok');
    assert.strictEqual(pl.el('planCounts').textContent, 'Start times outside the block schedule (P1): 1. Day patterns the policy does not allow (P2): 1. ' +
      'Cards that light every slot: 1. Cards with no length or days yet: 1.');
    const mustHere = plain(R().scheduleChecks(sampleSecs, planReply.plan.settings)).filter(x => x.level === 'must' && x.sections.some(id => sampleSecs.find(c => c.id === id && c.sheet === 'ARCHY')));
    const placedHere = sampleSecs.filter(c => c.sheet === 'ARCHY' && c.start !== null && c.days.includes('X')).length;
    assert(new RegExp('^The rules in this page found ' + mustHere.length + ' must-fix results and \\d+ think-about-it results? for ARCHY in 2027-28, in \\d+ ms\\. ' +
      'The slots for one card took median \\d+ ms, slowest \\d+ ms \\(' + placedHere + ' cards\\)\\. ' +
      'The fixes for one result took median \\d+ ms, slowest \\d+ ms \\(\\d+ results?\\)\\.$').test(pl.el('planRules').textContent), 'the rules ran on the plan' + (strip ? ' (after stripping)' : '') + ': ' + pl.el('planRules').textContent);
    assert.strictEqual(pl.el('planNotes').children.length, 1);
    assert.strictEqual(pl.el('planOther').textContent, 'Read from the tabs 2026-27, 2027-28 of ANTH, ARCHY, BIO A. Another sheet or year: add &prefix=ANTH or &year=2026-27 to the address.',
      'the hint names a sheet and a year other than the ones shown');
  }
  assert.deepStrictEqual(runPage(false, r => r.ok(planReply)).runner.request, {}, 'without google.script.url the page asks for the default');

  // google.script.run drops object fields whose value is null (live check, 13 December 2026), and the page puts them
  // back. Eight ARCHY classes at 10:30 on M/W/F fill that hour past the 12% limit (P3, three think-about-it results);
  // a row with days and no time is skipped by P3 when its start is null, but makes the totals NaN when it is missing.
  const dropNulls = x => Array.isArray(x) ? x.map(dropNulls) : x && typeof x === 'object'
    ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null).map(([k, v]) => [k, dropNulls(v)])) : x;
  const busy = [301, 302, 303, 304, 305, 306, 307, 308].map(n => ({ id: 'b' + n, sheet: 'ARCHY', tab: '2027-28', quarter: 'AU', year: '2027', y0: 2027,
    prefix: 'ARCHY', number: String(n), fullName: 'ARCHY ' + n, label: 'AU ARCHY ' + n, days: ['X', '', 'X', '', 'X'], start: 630, end: 680, joint: '',
    seats: 30, exempt: false, rooms: [], roomRequested: false, instructor: 'TBA' }));
  busy.push(Object.assign({}, busy[0], { id: 'b399', number: '399', fullName: 'ARCHY 399', label: 'AU ARCHY 399', start: null, end: null, seats: null }));
  const busySettings = { prefixes: ['ANTH', 'ARCHY', 'BIO A'], options: [], genEd: [], genEdRows: [], planYears: { ARCHY: [2027] }, planY0: 2027, movable: [] };
  const serverThink = plain(R().scheduleChecks(busy, busySettings)).concat(plain(R().linkedCourses(busy, busySettings.prefixes))).filter(x => x.level === 'think' && x.sections.length > 0);
  assert.strictEqual(serverThink.filter(x => x.rule === 'P3').length, 3, 'P3 on the server, with the null start');
  assert.strictEqual(plain(R().scheduleChecks(dropNulls(busy), busySettings)).filter(x => x.rule === 'P3').length, 0, 'and none when the start is missing: the case the page must repair');
  const busyReply = dropNulls({ access: visitor.access, error: '', ms: 7000, plan: Object.assign({}, planReply.plan, { sections: busy, settings: busySettings,
    summary: { sections: 9, placed: 8, unplaced: 1, P1: 0, P2: 0, everySlotLit: 0, shapeUnknown: 1 }, ms: { sheets: 5000, refs: 600, summary: 900 } }) });
  assert(!('start' in busyReply.plan.sections[8]), 'the reply as the page receives it has no start for ARCHY 399');
  const busyPage = runPage(false, r => r.ok(busyReply));
  const thinkShown = Number((busyPage.el('planRules').textContent.match(/and (\d+) think-about-it/) || [])[1]);
  assert.strictEqual(thinkShown, serverThink.length, 'the page finds the server\'s ' + serverThink.length + ' think-about-it results: ' + busyPage.el('planRules').textContent);
  assert(/\(8 cards\)/.test(busyPage.el('planRules').textContent), 'the move times count only the cards that meet');
  assert.strictEqual(busyPage.el('whoTime').textContent, 'The server took 7000 ms to check who you are and read the plan: 5000 ms for the planning sheets, ' +
    '600 ms for Ref_Options and Ref_GenEd, 900 ms for the counts.');
  const noEngine = runPage(false, r => r.ok(planReply), (id, t) => id === 'pl-engine' ? '' : id === 'pl-inline' ? 'x(' : t);
  assert.strictEqual(noEngine.el('planRules').textContent, 'The rules could not run in this page, so they did not check the plan.');
  const planError = runPage(false, r => r.ok(Object.assign({}, planReply, { plan: null, error: 'The plan could not be read. The script owner can see why in the script’s executions log.' })));
  assert.strictEqual(planError.el('planWhat').className, 'verdict bad', 'an unread plan is shown in red');
  assert(/^The plan could not be read/.test(planError.el('planWhat').textContent));

  // Who may change courses (Ben, 13 December 2026): the account the script runs as, and the people on the Settings tab's
  // [Planner editors] list, each on the sheets listed for them; anyone else at UW may only view.
  const ids = { ANTH: 'a'.repeat(40), ARCHY: 'b'.repeat(40), 'BIO A': 'c'.repeat(40) };
  ctx.__plSources = { sheets: Object.keys(ids).map(label => ({ label, id: ids[label] })), years: ['2027-28'] };
  const keptSources = S('planningSources_');
  vm.runInContext('planningSources_ = function() { return __plSources; }', ctx);
  const opened = [];
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: () => null }), openById: id => { opened.push(id); throw new Error('Exception: no access to ' + id); } };
  const listRows = [['[Prefixes]'], ['Prefix', 'Planning sheet ID', 'Catalog page'], ['ANTH', ids.ANTH], ['ARCHY', ids.ARCHY], ['BIO A', ids['BIO A']],
    ['[Planner editors]'], ['Email', 'Sheets they may change (prefixes, or All)'],
    [' Ed.Archy@uw.edu ', 'archy'], ['bio.lead@uw.edu', 'BIOA, GEOG'], ['chair@uw.edu', 'All'], ['coord@uw.edu', ''], ['twice@uw.edu', 'ANTH'], ['twice@uw.edu', 'ANTH, ARCHY'],
    ['not an email', 'ANTH']];
  ctx.__plSettings = S('parseSettingsRows_')(listRows);
  assert.deepStrictEqual(plain(ctx.__plSettings.plannerEditors.map(r => [r.email, r.sheets.join('|')])),
    [['ed.archy@uw.edu', 'ARCHY'], ['bio.lead@uw.edu', 'BIOA|GEOG'], ['chair@uw.edu', ''], ['coord@uw.edu', ''], ['twice@uw.edu', 'ANTH'], ['twice@uw.edu', 'ANTH|ARCHY']],
    'the list as read: emails in lower case, prefixes in capitals, All or blank kept as an empty list, a row without an email skipped');
  vm.runInContext('settingsCache_ = __plSettings', ctx);
  const as = (active, runsAs) => {
    ctx.Session = { getActiveUser: () => ({ getEmail: () => active }), getEffectiveUser: () => ({ getEmail: () => runsAs }) };
    return plain(S('getPlannerData')());
  };
  let d = as('owner@uw.edu', 'owner@uw.edu');
  assert.deepStrictEqual(d.access, { email: 'owner@uw.edu', isScriptUser: true, sheets: ['ANTH', 'ARCHY', 'BIO A'], editor: true }, 'the account the script runs as may change every sheet');
  assert.deepStrictEqual(plain(d.plan.notes), ['ANTH: the planning sheet could not be opened.', 'ARCHY: the planning sheet could not be opened.', 'BIO A: the planning sheet could not be opened.'],
    'a sheet that cannot be opened is named, without its ID or Google\'s error text');
  assert.strictEqual(d.error, '', 'and the rest of the plan still comes back');
  assert(typeof d.ms === 'number', 'the time taken');
  d = as('ed.archy@uw.edu', 'owner@uw.edu');
  assert.deepStrictEqual(d.access, { email: 'ed.archy@uw.edu', isScriptUser: false, sheets: ['ARCHY'], editor: true }, 'an editor written with capitals and spaces, for one sheet');
  assert.deepStrictEqual(as('Bio.Lead@uw.edu', 'owner@uw.edu').access.sheets, ['BIO A'], 'BIOA is BIO A; GEOG names no planning sheet and is ignored');
  assert.deepStrictEqual(as('chair@uw.edu', 'owner@uw.edu').access.sheets, ['ANTH', 'ARCHY', 'BIO A'], 'All means every sheet');
  assert.deepStrictEqual(as('coord@uw.edu', 'owner@uw.edu').access.sheets, ['ANTH', 'ARCHY', 'BIO A'], 'a blank means every sheet');
  assert.deepStrictEqual(as('twice@uw.edu', 'owner@uw.edu').access.sheets, ['ANTH', 'ARCHY'], 'two rows for one email add up, each sheet once, in Settings order');
  d = as('Student@uw.edu', 'owner@uw.edu');
  assert.deepStrictEqual(d.access, { email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false }, 'a visitor not on the list may only view');
  assert(!Object.values(ids).some(id => JSON.stringify(d).includes(id)), 'no sheet ID goes to the page');
  assert(!/ed\.archy|bio\.lead|chair@|coord@|twice@/.test(JSON.stringify(d)), 'no other person\'s address goes to the page');
  assert(!/ed\.archy|bio\.lead/.test(JSON.stringify(plain(as('chair@uw.edu', 'owner@uw.edu')))), 'nor to an editor\'s page');
  d = as('', 'owner@uw.edu');
  assert.deepStrictEqual(d.access, { email: '', isScriptUser: false, sheets: [], editor: false }, 'a hidden address may change nothing');
  opened.length = 0;
  S('plannerAccess_')();
  assert.strictEqual(opened.length, 0, 'the access check opens no planning sheet');
  assert(d.plan && d.plan.sections.length === 0, 'a visitor who may change nothing still gets the plan');
  assert(!/plannerEditors/.test(JSON.stringify(plain(S('getPageSettings')()))), 'the public pages\' settings do not include the list');
  ctx.planningSources_ = keptSources;
  vm.runInContext('settingsCache_ = null', ctx);
}
console.log('Course planner page check (step 4): engine in the page both ways, page script, access: all checks pass');

// ---------- Course planner, step 4: placements and fixes (Rules.gs) ----------
{
  const E = R();
  const MWF = ['X', '', 'X', '', 'X'], MW = ['X', '', 'X', '', ''], TTH = ['', 'X', '', 'X', ''];
  let n = 0;
  const sec = (prefix, number, days, start, end, more) => Object.assign({ id: 't' + (++n), quarter: 'AU', year: '2027', y0: 2027,
    prefix, number: String(number), fullName: prefix + ' ' + number, label: 'AU ' + prefix + ' ' + number + ' A', days: days.slice(), start, end, joint: '',
    seats: 40, exempt: false, rooms: [], roomRequested: false, instructor: 'TBA' }, more || {});
  const settings = { prefixes: ['ANTH', 'ARCHY', 'BIO A'] };
  const at = (list, label, start) => list.find(p => p.label === label && p.start === start);
  const hm = m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');

  // A 50-minute M/W/F card in a general-assignment room: before 2:30 only the six standard starts light, on M/W/F only.
  const c50 = sec('ARCHY', 205, MWF, 540, 590);
  let ps = plain(E.placements(c50, [c50], settings));
  assert.strictEqual(ps.length, 10 * 27, 'ten 3-day patterns, starts 8:00 to 9:00 PM every 30 minutes (a 50-minute class ends by 10 PM)');
  assert.deepStrictEqual(ps.filter(p => p.lit && p.start < 870).map(p => p.label + ' ' + hm(p.start)),
    ['M/W/F 8:30', 'M/W/F 9:30', 'M/W/F 10:30', 'M/W/F 11:30', 'M/W/F 12:30', 'M/W/F 13:30'], 'before 2:30: the six standard starts, M/W/F only');
  assert(ps.filter(p => p.start >= 870).every(p => p.lit), 'from 2:30 every pattern and start lights');
  assert.strictEqual(at(ps, 'M/W/F', 540).reason, 'ARCHY 205 starts at 9:00; a 50-minute class before 2:30 must start at 8:30, 9:30, 10:30, 11:30, 12:30, 1:30.', 'a dim slot gives P1\'s sentence');
  assert(/^ARCHY 205: Meets M\/T\/W\. Three meetings a week must be M\/W\/F\.$/.test(at(ps, 'M/T/W', 510).reason), 'a dim day pattern gives P2\'s sentence: ' + at(ps, 'M/T/W', 510).reason);
  assert(ps.every(p => p.end - p.start === 50 && p.end <= 22 * 60 && p.start >= 8 * 60 && p.start % 30 === 0), 'the length is kept; starts every 30 minutes from 8:00; ends by 10 PM');

  // 300 seats on two meetings: before 2:30 only T/Th lights, at the 80-minute starts.
  const big = sec('ARCHY', 269, MW, 600, 680, { seats: 300 });
  ps = plain(E.placements(big, [big], settings));
  assert.deepStrictEqual([...new Set(ps.filter(p => p.lit && p.start < 870).map(p => p.label))], ['T/Th'], 'a 300-seat two-meeting card lights only T/Th before 2:30');
  assert.deepStrictEqual(ps.filter(p => p.lit && p.start < 870).map(p => hm(p.start)), ['8:30', '10:00', '11:30', '13:00'], 'at the 80-minute starts');
  assert.strictEqual(new Set(ps.filter(p => p.start >= 870 && p.lit).map(p => p.label)).size, 10, 'from 2:30 all ten two-day patterns light');

  // An exempt room lights every start; four meetings keep their days; an unplaced card needs a length and a number of meetings.
  const den = sec('ARCHY', 482, MWF, 540, 590, { exempt: true, rooms: ['DEN 403'] });
  assert(E.placements(den, [den], settings).every(p => p.lit), 'a card in DEN 403 lights every start');
  const four = sec('ARCHY', 101, ['X', 'X', '', 'X', 'X'], 600, 650);
  assert.deepStrictEqual([...new Set(plain(E.placements(four, [four], settings)).map(p => p.label))], ['M/T/Th/F'], 'four meetings keep their days and move only in time');
  const tray = sec('ARCHY', 300, ['', '', '', '', ''], null, null);
  assert.deepStrictEqual(plain(E.placements(tray, [tray], settings)), [], 'no times and no shape: no placements');
  assert.strictEqual(plain(E.placements(Object.assign({}, tray, { length: 80, meetings: 2 }), [tray], settings)).filter(p => p.lit && p.start < 870).length, 4 * 4,
    'an unplaced card with a chosen shape (80 minutes, twice) lights the four 80-minute starts on M/W, M/F, W/F and T/Th');

  // Markers on lit slots: O1 (200-level, other prefix), O4 (same room), O5 (same instructor), L2 (a partner that stays).
  const a = sec('ARCHY', 205, MWF, 570, 620, { rooms: ['DEN 256'], instructor: 'Instructor A' });
  const b = sec('ANTH', 215, MWF, 630, 680, { rooms: ['DEN 256'] });
  const d = sec('ARCHY', 469, TTH, 600, 680, { instructor: 'Instructor A' });
  ps = plain(E.placements(a, [a, b, d], settings));
  const markersAt = (label, start) => at(ps, label, start).markers.map(r => r.rule).sort();
  assert.deepStrictEqual(markersAt('M/W/F', 630), ['O1', 'O4'], 'ARCHY 205 at ANTH 215\'s time: O1 and O4');
  assert.deepStrictEqual(markersAt('M/W/F', 570), [], 'its own slot clashes with nothing');
  ps = plain(E.placements(Object.assign({}, a, { days: TTH, start: 600, end: 680 }), [a, b, d], settings));
  assert.deepStrictEqual(markersAt('T/Th', 600), ['O5'], 'at ARCHY 469\'s time: O5');
  assert.strictEqual(at(ps, 'T/Th', 600).markers[0].level, 'must');
  const j1 = sec('ARCHY', 482, TTH, 600, 680, { joint: 'withered with ANTH 482' });
  const j2 = sec('ANTH', 482, TTH, 600, 680);
  assert.deepStrictEqual(plain(E.partners(j1, [j1, j2, d])).map(x => x.id), [j2.id], 'partners: the course named in Joint/Withered');
  assert.deepStrictEqual(plain(E.partners(j2, [j1, j2, d])).map(x => x.id), [j1.id], 'and the course that names it');
  ps = plain(E.placements(j1, [j1, j2], Object.assign({ movable: ['ARCHY'] }, settings)));
  assert.deepStrictEqual(at(ps, 'T/Th', 870).markers.map(r => r.rule), ['L2'], 'a partner on a sheet the person may not change stays put: L2');
  ps = plain(E.placements(j1, [j1, j2], settings));
  assert.deepStrictEqual(at(ps, 'T/Th', 870).markers, [], 'a partner the person may change moves too: no L2');
  assert.strictEqual(plain(E.placements(a, [a, b, d], Object.assign({ markers: false }, settings))).every(p => !p.markers.length), true, 'markers: false leaves them out');

  // Fixes: the smallest change first; each clears its result and adds no must-fix result.
  const p1 = plain(E.scheduleChecks([c50], {})).find(r => r.rule === 'P1');
  let fx = plain(E.suggestFixes(p1, [c50], settings));
  assert.deepStrictEqual(fx.map(f => f.label + ' ' + hm(f.start)), ['M/W/F 8:30', 'M/W/F 9:30', 'M/W/F 10:30'], 'P1 at 9:00: 8:30, 9:30, then 10:30, keeping M/W/F');
  assert.strictEqual(fx[0].message, 'Move ARCHY 205 to M/W/F at 8:30.');
  assert.deepStrictEqual(fx[0].moves, [{ id: c50.id, days: MWF, start: 510, end: 560 }]);
  const o4 = plain(E.scheduleChecks([Object.assign({}, a, { start: 630, end: 680 }), b], {})).find(r => r.rule === 'O4');
  const aAt = Object.assign({}, a, { start: 630, end: 680 });
  fx = plain(E.suggestFixes(o4, [aAt, b], settings));
  assert(fx.length === 3 && fx.every(f => f.label === 'M/W/F'), 'O4: three moves that keep M/W/F');
  assert.deepStrictEqual(plain(E.suggestFixes(o4, [aAt, b], Object.assign({ movable: ['ARCHY'] }, settings))).map(f => f.section), [aAt.id, aAt.id, aAt.id], 'only cards the person may change move');
  // Permission is by sheet: a row on the ARCHY sheet whose Prefix cell says ANTH moves for an ARCHY editor, and an ANTH row on the ANTH sheet does not.
  const onArchy = Object.assign({}, b, { sheet: 'ARCHY' }), onAnth = Object.assign({}, aAt, { sheet: 'ANTH' });
  assert.deepStrictEqual(plain(E.suggestFixes(o4, [onAnth, onArchy], Object.assign({ movable: ['ARCHY'] }, settings))).map(f => f.section), [b.id, b.id, b.id],
    'the sheet decides, not the Prefix cell');
  assert.deepStrictEqual(plain(E.suggestFixes(plain(E.scheduleChecks([a, b], {})).find(r => r.rule === 'O1') || { level: 'think', sections: [a.id] }, [a, b], settings)), [], 'no fixes for a think-about-it result');
  assert.deepStrictEqual(plain(E.suggestFixes(Object.assign({}, p1, { key: 'P1|' + c50.id + '|old' }), [c50], settings)), [], 'no fixes for a result the plan does not give now');
  assert.deepStrictEqual(plain(E.suggestFixes({ key: 'L1|' + c50.id, rule: 'L1', level: 'must', sections: [c50.id] }, [c50], settings)), [], 'nor for a rule a move is not checked against');
  const names = E.instructorNames('Instructor A');
  names.push('changed');
  assert.deepStrictEqual(plain(E.instructorNames('Instructor A')), ['instructor a'], 'a caller cannot change the remembered names');
  const jl = sec('ARCHY', 483, TTH, 600, 680, { joint: 'jointly with ANTH 483' });
  const jr = sec('ANTH', 483, TTH, 690, 770);
  const l2 = plain(E.linkedCourses([jl, jr], settings.prefixes)).find(r => r.rule === 'L2' && r.sections[0] === jl.id);
  fx = plain(E.suggestFixes(l2, [jl, jr], Object.assign({ movable: ['ARCHY'] }, settings)));
  assert.strictEqual(fx[0].label + ' ' + hm(fx[0].start), 'T/Th 11:30', 'L2 with a partner that stays: first, the partner\'s start on the same days');
  assert(fx.every(f => f.start === 690), 'L2 compares start times only, so every fix starts at 11:30: ' + fx.map(f => f.label).join(', '));
  const jr2 = Object.assign({}, jr, { start: 630, end: 710 });
  const l2b = plain(E.linkedCourses([jl, jr2], settings.prefixes)).find(r => r.rule === 'L2');
  assert.deepStrictEqual(plain(E.suggestFixes(l2b, [jl, jr2], Object.assign({ movable: ['ARCHY'] }, settings))), [], 'none when the partner\'s start (10:30) is not a lit slot for an 80-minute class');

  // Two partners that each name a third course, but not each other, move with it, so they can clash with each other:
  // in one room, ARCHY 101 and BIO A 101 meet at different times now and at the same time after any move.
  const hub = sec('ANTH', 101, TTH, 540, 620);
  const spokeA = sec('ARCHY', 101, TTH, 600, 680, { joint: 'with ANTH 101', rooms: ['DEN 201'] });
  const spokeB = sec('BIO A', 101, TTH, 690, 770, { joint: 'with ANTH 101', rooms: ['DEN 201'] });
  const hubP1 = plain(E.scheduleChecks([hub], {})).find(r => r.rule === 'P1');
  assert.deepStrictEqual(plain(E.suggestFixes(hubP1, [hub, spokeA, spokeB], settings)), [], 'no move of ANTH 101 that puts its two partners in one room at one time');
  assert(plain(E.placements(hub, [hub, spokeA, spokeB], settings)).filter(p => p.lit)
    .every(p => p.markers.some(r => r.rule === 'O4' && r.sections.slice().sort().join() === [spokeA.id, spokeB.id].sort().join())), 'and every lit slot is marked O4 for the two partners');
  assert.strictEqual(plain(E.suggestFixes(hubP1, [hub, spokeA, Object.assign({}, spokeB, { rooms: ['DEN 202'] })], settings)).length, 3, 'in two rooms, three moves');

  // Each placement lists its moves, as a fix does. A partner keeps its own length, and its own days when they differ.
  ps = plain(E.placements(c50, [c50], settings));
  assert(ps.every(p => p.moves.length === 1 && p.moves[0].id === c50.id && p.moves[0].start === p.start && p.moves[0].end === p.end && p.moves[0].days.join() === p.days.join()),
    'a card alone moves to the placement');
  const card80 = sec('ARCHY', 486, TTH, 600, 680, { joint: 'with ANTH 486' });
  const long110 = sec('ANTH', 486, TTH, 600, 710);
  let at870 = at(plain(E.placements(card80, [card80, long110], settings)), 'T/Th', 870);
  assert.deepStrictEqual(at870.moves, [{ id: card80.id, days: TTH, start: 870, end: 950 }, { id: long110.id, days: TTH, start: 870, end: 980 }],
    'a 110-minute partner keeps its length and takes the new days it shared');
  const monOnly = Object.assign({}, long110, { days: ['X', '', '', '', ''] });
  at870 = at(plain(E.placements(card80, [card80, monOnly], settings)), 'M/W', 870);
  assert.deepStrictEqual(at870.moves[1], { id: monOnly.id, days: ['X', '', '', '', ''], start: 870, end: 980 }, 'a partner on other days keeps them');
  // Q marks a quiz-section day (Ben, 14 December 2026: 50 minutes, usually taught by a TA). A move keeps it, and a slot
  // that would put the class on that day too is dim, since the planning sheet has one cell a day.
  const quiz = sec('ARCHY', 208, ['', 'X', '', 'X', 'Q'], 630, 710);
  ps = plain(E.placements(quiz, [quiz], settings));
  assert.deepStrictEqual(at(ps, 'M/W', 870).moves[0].days, ['X', '', 'X', '', 'Q'], 'a move keeps the Q');
  const qSays = 'ARCHY 208 has its quiz section (Q) on Friday on the planning sheet, so its class cannot meet then too.';
  assert(ps.filter(p => p.days[4] === 'X').every(p => !p.lit && p.reason.endsWith(qSays)) && ps.some(p => p.days[4] === 'X'), 'every slot on Friday is dim, and says why');
  assert.strictEqual(at(ps, 'W/F', 870).reason, qSays, 'after 2:30, the quiz day alone');
  assert(ps.filter(p => p.days[4] !== 'X' && p.start >= 870).every(p => p.lit), 'the other days light as before');
  const quizB = Object.assign({}, quiz, { section: 'B', days: ['', 'X', '', 'X', ' q '] });
  assert.strictEqual(at(plain(E.placements(quizB, [quizB], settings)), 'T/F', 870).reason, 'ARCHY 208 B has its quiz section (Q) on Friday on the planning sheet, so its class cannot meet then too.',
    'any case and spaces, and the section is named');
  const odd = Object.assign({}, quiz, { days: ['Y', 'X', '', 'X', ''] });
  assert.strictEqual(at(plain(E.placements(odd, [odd], settings)), 'M/W', 870).reason, 'ARCHY 208 has "Y" in its Monday cell on the planning sheet, so its class cannot meet then too.', 'other text too');
  // A partner's Q: the partner takes the new days, keeps its Q, and dims the slots on its quiz day.
  const qPartner = Object.assign(sec('ANTH', 486, ['', 'X', '', 'X', 'Q'], 600, 680));
  ps = plain(E.placements(card80, [card80, qPartner], settings));
  assert.deepStrictEqual(at(ps, 'M/W', 870).moves[1].days, ['X', '', 'X', '', 'Q'], 'the partner keeps its Q');
  assert(!at(ps, 'W/F', 870).lit && /^ANTH 486 has its quiz section \(Q\) on Friday/.test(at(ps, 'W/F', 870).reason), 'the partner\'s quiz day dims the slot');
  // A fix never puts a class on its quiz day: ARCHY 208 (T/Th 10:30) shares its instructor with a T/Th 10:30 class.
  const clash = sec('ARCHY', 300, TTH, 630, 710, { instructor: 'Instructor Q' });
  const quizI = Object.assign({}, quiz, { instructor: 'Instructor Q', exempt: true });
  const o5 = E.scheduleChecks([quizI, clash], settings).find(r => r.rule === 'O5');
  const fixes = plain(E.suggestFixes(o5, [quizI, clash], settings));
  assert(fixes.length > 0 && fixes.every(f => f.moves.every(m => m.id !== quizI.id || m.days[4] === 'Q')), 'fixes keep the Q and avoid Friday: ' + fixes.map(f => f.message).join(' '));
  // Courses that never meet: no days, no times, (IS) or (PR) in the title.
  const never = (title, more) => E.arranged(Object.assign(sec('ARCHY', 499, ['', '', '', '', ''], null, null), { title }, more || {}));
  assert(never('Honors Thesis (IS)') && never('Internship (IS, CR/NC)') && never('Museum Practicum (PR)') && never("Master's Project (is)"), 'IS and PR titles that never meet');
  assert(!never('Honors Thesis (IS)', { days: TTH }) && !never('Honors Thesis (IS)', { start: 600, end: 650 }), 'not when the row has days or times');
  assert(!never('Islands (ISS)') && !never('Pacific Islands') && !never(''), 'not other titles');

  // Every fix, on random plans, checked against the rules run again on the whole term.
  let seed = 7;
  // mulberry32: the low bits of a plain LCG repeat, which made nearly every section exempt, 25 seats and TBA.
  const rnd = k => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % k;
  };
  const patterns = [MWF, MW, TTH, ['X', '', '', '', 'X'], ['', 'X', '', '', ''], ['X', 'X', '', '', '']];
  const randomPlan = size => {
    const out = [];
    for (let i = 0; i < size; i++) {
      const prefix = ['ANTH', 'ARCHY', 'BIO A'][rnd(3)], number = [101, 205, 215, 269, 304, 369, 469, 482][rnd(8)];
      const len = [50, 80, 110, 170][rnd(4)], start = 480 + 30 * rnd(14);
      out.push(sec(prefix, number + i % 2, patterns[rnd(patterns.length)], start, start + len, {
        seats: [25, 40, 120, 300][rnd(4)], rooms: rnd(3) ? ['DEN ' + (200 + rnd(4))] : [], exempt: rnd(8) === 0,
        instructor: ['TBA', 'Instructor A', 'Instructor B', 'Instructor C'][rnd(4)],
        joint: rnd(10) === 0 ? 'withered with ' + ['ANTH', 'ARCHY'][rnd(2)] + ' ' + (number + i % 2) : '' }));
    }
    return out;
  };
  const allMust = (plan) => plain(E.scheduleChecks(plan, {})).concat(plain(E.linkedCourses(plan, settings.prefixes))).filter(r => r.level === 'must');
  let checked = 0;
  const fixedRules = {}, groupMoves = { fixes: 0 };
  for (let round = 0; round < 6; round++) {
    const plan = randomPlan(24);
    allMust(plan).forEach(res => {
      const before = new Set(allMust(plan).map(r => r.key));
      plain(E.suggestFixes(res, plan, settings)).forEach(f => {
        const moved = plan.map(s => { const m = f.moves.find(x => x.id === s.id); return m ? Object.assign({}, s, { days: m.days, start: m.start, end: m.end }) : s; });
        const after = allMust(moved).map(r => r.key);
        assert(!after.includes(res.key), 'a fix clears its result: ' + res.key + ' with ' + f.message);
        assert(after.every(k => before.has(k)), 'a fix adds no must-fix result: ' + after.filter(k => !before.has(k)) + ' after ' + f.message);
        checked++;
        fixedRules[res.rule] = (fixedRules[res.rule] || 0) + 1;
        if (f.moves.length > 1) groupMoves.fixes++;
      });
    });
  }
  assert(checked > 50, 'enough fixes were checked: ' + checked);
  // The random plans must reach every rule a fix clears, and moves of a card with its partners.
  assert(['P1', 'P2', 'O4', 'O5', 'L2'].every(r => fixedRules[r] > 0), 'fixes checked for P1, P2, O4, O5 and L2: ' + JSON.stringify(fixedRules));
  assert(groupMoves.fixes > 0, 'fixes that move a card with its partners: ' + groupMoves.fixes);

  // O2 markers (Ben, 13 December 2026: option feedback on the grid): a lit slot where the card would meet with another
  // Core or Reqd course of one of its options gets an O2 marker naming the options; none without Ref_Options rows or
  // with markers off, and none for an Aprvd course.
  {
    const optRows = [['ARCHY 469', 'ASCI', 'FALSE', 'TRUE', 'FALSE'], ['ARCHY 481', 'ASCI', 'FALSE', 'TRUE', 'FALSE'],
      ['ARCHY 481', 'IA', 'FALSE', 'TRUE', 'FALSE'], ['ARCHY 469', 'IA', 'FALSE', 'FALSE', 'TRUE'], ['ARCHY 345', 'ASCI', 'FALSE', 'FALSE', 'TRUE']];
    const o469 = sec('ARCHY', 469, MW, 750, 860), o481 = sec('ARCHY', 481, MW, 690, 800), o345 = sec('ARCHY', 345, MW, 870, 980);
    const withOpt = Object.assign({}, settings, { options: optRows });
    const slot = (s, label, start) => plain(at(E.placements(o469, [o469, o481, o345], s), label, start));
    const o2At = (s, label, start) => { const p = slot(s, label, start); assert(p.lit, 'a lit slot'); return p.markers.filter(r => r.rule === 'O2'); };
    assert.deepStrictEqual(o2At(withOpt, 'M/W', 630).map(r => [r.value, r.sections.slice().sort()]), [['ASCI', [o469.id, o481.id].sort()]],
      'M/W 10:30 meets ARCHY 481, Reqd in ASCI as ARCHY 469 is: one O2 marker naming ASCI (469 is only Aprvd in IA)');
    assert.deepStrictEqual(o2At(withOpt, 'M/W', 870), [], 'M/W 2:30 meets ARCHY 345, only Aprvd: no O2 marker');
    assert.deepStrictEqual([o2At(settings, 'M/W', 630).length, slot(Object.assign({}, withOpt, { markers: false }), 'M/W', 630).markers.length], [0, 0],
      'no O2 marker without Ref_Options rows, and no marker at all with markers off');
  }

  // The same results from the engine source in an empty context, and the time a move takes on a plan the size of a year.
  const fresh = vm.runInContext('(' + S('planRules_').toString() + ')()', vm.createContext({}));
  const plan = randomPlan(24);
  const res0 = allMust(plan)[0];
  assert.deepStrictEqual(plain(fresh.placements(plan[0], plan, settings)), plain(E.placements(plan[0], plan, settings)), 'placements: same in a fresh context');
  assert.deepStrictEqual(plain(fresh.suggestFixes(res0, plan, settings)), plain(E.suggestFixes(res0, plan, settings)), 'suggestFixes: same in a fresh context');
  seed = 11;
  const year = [];
  ['AU', 'WI', 'SP'].forEach(q => randomPlan(120).forEach(s => year.push(Object.assign(s, { quarter: q, year: q === 'AU' ? '2027' : '2028' }))));
  // A move: the placements of one card and the fixes for one result. The slow case is every room exempt, so every
  // placement lights and gets markers, with a fix about two cards that clash in a room or over an instructor.
  const moveTimes = (sections, s) => {
    const au = sections.filter(x => x.quarter === 'AU');
    const must = allMust(au).filter(r => r.sections.length === 2);
    assert(must.length >= 5, 'enough must-fix results about two cards to time: ' + must.length);
    const times = [];
    for (let k = 0; k < 5; k++) {
      const t0 = process.hrtime.bigint();
      E.placements(au[k * 7], sections, s || settings);
      E.suggestFixes(must[k], sections, s || settings);
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    return times.sort((x, y) => x - y);
  };
  // With option data: every 300- and 400-level course of the year Reqd in one option and Aprvd in another, so every
  // upper-division pair that meets together gets an O2 marker (the live Ref_Options tab had 242 rows on 13 December 2026).
  const upper = [...new Set(year.filter(x => /^[34]\d\d$/.test(x.number)).map(x => x.fullName))];
  const optionSettings = Object.assign({}, settings, { options: upper.map(k => [k, 'OPT1', 'FALSE', 'TRUE', 'FALSE']).concat(upper.map(k => [k, 'OPT2', 'FALSE', 'FALSE', 'TRUE'])) });
  const times = moveTimes(year), worst = moveTimes(year.map(s => Object.assign({}, s, { exempt: true })));
  const withOptions = moveTimes(year.map(s => Object.assign({}, s, { exempt: true })), optionSettings);
  assert(times[2] < 100, 'a move (placements and fixes) on 360 sections takes under 100 ms here: ' + times.map(t => t.toFixed(1)).join(', '));
  assert(worst[2] < 100, 'and with every room exempt: ' + worst.map(t => t.toFixed(1)).join(', '));
  assert(withOptions[2] < 100, 'and with option data too: ' + withOptions.map(t => t.toFixed(1)).join(', '));
  console.log('Planner engine: placements, markers, fixes (' + checked + ' fixes checked against the whole term, ' + JSON.stringify(fixedRules) + ', ' + groupMoves.fixes + ' moving partners), ' + times[2].toFixed(1) +
    ' ms a move, ' + worst[2].toFixed(1) + ' ms with every room exempt, ' + withOptions[2].toFixed(1) + ' ms with option data for ' + upper.length + ' upper-division courses too: all checks pass');
}

// ---------- Course planner, step 4: the plan (PlanModel.gs) ----------
// The planner reads the planning sheets itself. From the same rows it must build the sections the Conflict Report and
// Data Check build, field by field, with the differences PlanModel.gs lists at its top.
{
  const E = R();
  const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rule-engine-golden.json'), 'utf8'));
  const g = golden.input;
  const revive = x => Array.isArray(x) ? x.map(revive) : x && x.$t ? t(x.$t[0], x.$t[1])
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, revive(v)])) : x;
  const planHeads = plain(S('ADMIN_HEADINGS_')).concat(['Assigned Room', 'Room Request']);
  // A cell as Sheets shows it: times as h:mm, dates as m/d/yyyy.
  const shownOf = x => x == null ? '' : typeof x.getTime === 'function' ? (x.getMonth() + 1) + '/' + x.getDate() + '/' + x.getFullYear()
    : typeof x.getHours === 'function' ? x.getHours() + ':' + String(x.getMinutes()).padStart(2, '0') : String(x);
  const build = (label, tab, values) => plain(S('planTabSections_')(label, tab, values, values.map(r => r.map(shownOf)), g.exemptRooms));
  const keyOf = (r, map) => r.rule + '|' + r.sections.map(id => map ? map[id] : id).sort().join(',');

  // The Conflict Report's rows (the forAdmin tabs of the golden fixture) as 2026-27 planning tabs, with each row's room
  // in column U (assigned) or V (requested), as the golden test hands rooms to the Conflict Report.
  const cr = plain(ctx.__captured);
  assert(cr && cr.length > 100, 'the golden test kept the Conflict Report\'s sections');
  const roomKey = S('roomKey_'), askedKey = Object.keys(g.rooms)[0];
  const mine = [];
  g.prefixes.forEach(p => {
    const rows = revive(g.admin[p]).map(r => {
      const k = roomKey(r[1], r[2], r[3], r[4], r[5]), room = g.rooms[k] || '';
      return r.concat(k === askedKey ? ['', room] : [room, '']);
    });
    build(p, '2026-27', [planHeads].concat(rows)).forEach(c => mine.push(c));
  });
  const byRow = Object.fromEntries(mine.map(c => [c.sheet + '!' + c.row, c]));
  const crMap = {};
  let exact = 0, keyed = 0;
  cr.forEach(c => {
    const label = g.prefixes.find(p => 'forAdmin' + p.replace(/\s+/g, '') === c.ref.tab);
    const m = byRow[label + '!' + c.ref.rowNum];
    assert(m, 'the planner has the Conflict Report\'s row ' + c.id);
    crMap[c.id] = m.id;
    for (const f of ['quarter', 'year', 'prefix', 'days', 'start', 'end', 'joint', 'seats', 'room', 'rooms', 'roomRequested', 'instructor', 'exempt']) {
      assert.deepStrictEqual(m[f], c[f], f + ' of ' + c.id + ': ' + JSON.stringify(m[f]) + ' and ' + JSON.stringify(c[f]));
    }
    if (/^\d{3}$/.test(m.number)) {
      assert.strictEqual(m.number, String(c.number));
      assert.strictEqual(m.fullName, c.fullName);
      exact++;
    } else {
      // The Conflict Report reads 2xx as 2 and 569/5xx as 569 (parseInt); the planner keeps the text. The level is the same.
      assert.strictEqual(E.levelOf(m.number), E.levelOf(c.number), 'level of ' + m.fullName + ' and ' + c.fullName);
      keyed++;
    }
  });
  assert(exact > 100 && keyed > 3, 'rows compared: ' + exact + ' with three-digit numbers, ' + keyed + ' such as 2xx and 569/5xx');
  // The rules treat two rows as one course when their names give the same key: the same pairs must match both ways.
  const ck = c => E.courseKey(c.fullName), mineOf = c => byId0[crMap[c.id]];
  const byId0 = Object.fromEntries(mine.map(c => [c.id, c]));
  let pairs = 0;
  cr.forEach((c1, i) => cr.slice(i + 1).forEach(c2 => {
    assert.strictEqual(ck(mineOf(c1)) === ck(mineOf(c2)), ck(c1) === ck(c2), 'same course or not: ' + c1.fullName + ' and ' + c2.fullName + ' (' + mineOf(c1).fullName + ', ' + mineOf(c2).fullName + ')');
    if (ck(c1) === ck(c2)) pairs++;
  }));
  assert(pairs > 10, 'pairs of rows of one course: ' + pairs);
  const inReport = new Set(Object.values(crMap));
  const extra = mine.filter(c => !inReport.has(c.id));
  assert(extra.length > 0 && extra.every(c => !c.prefix || isNaN(parseInt(c.number, 10)) || c.start === null),
    'the planner also has the rows the Conflict Report skips (no number or no start), and only those: ' + extra.length);
  assert.deepStrictEqual(plain(E.scheduleChecks(mine.filter(c => inReport.has(c.id)), ctx.__capturedSettings)).map(r => keyOf(r)).sort(),
    plain(E.scheduleChecks(cr, ctx.__capturedSettings)).map(r => keyOf(r, crMap)).sort(), 'the same rule results on the same rows');
  // Dismissals (step 6, sixth part): each note the planner can dismiss has the same name and fingerprint (noteOf in
  // Rules.gs) from the Conflict Report's rows, so the report marks it. (The report reads 569/5xx as 569, so it would call
  // a few more notes dismissable; only the planner makes dismissals, so none can exist for those.)
  const crById = Object.fromEntries(cr.map(c => [c.id, c]));
  const byKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  const notesOf = (secs, ids, map) => plain(E.scheduleChecks(secs, ctx.__capturedSettings)).map(r => ({ key: keyOf(r, map), n: plain(E.noteOf(r, ids)) })).sort(byKey);
  const pNotes = notesOf(mine.filter(c => inReport.has(c.id)), byId0), cNotes = notesOf(cr, crById, crMap);
  let sameNotes = 0;
  pNotes.forEach((x, i) => {
    assert.strictEqual(x.key, cNotes[i].key, 'results in the same order');
    if (x.n.why) return;
    assert.strictEqual(cNotes[i].n.why, '', x.key + ' can be dismissed in the report\'s rows too');
    assert.deepStrictEqual([x.n.name, x.n.fingerprint], [cNotes[i].n.name, cNotes[i].n.fingerprint], 'the note name and fingerprint of ' + x.key);
    sameNotes++;
  });
  assert(sameNotes > 10 && pNotes.some(x => !x.n.why && x.n.fingerprint.indexOf('+') > -1 || /[A-Z]{2,} \d/.test(x.n.fingerprint.split(' | ')[4] || '')), 'dismissable notes compared, some with rooms: ' + sameNotes);

  // Data Check's rows (every Dashboard tab of the golden fixture).
  const tabs = revive(g.tabs);
  const dc = plain(S('dataCheckSections_')(tabs));
  const mine2 = [], rawRow = {};
  tabs.forEach(tb => {
    const label = tb.rows[0].sheet, tab = tb.rows[0].tab;
    const values = [planHeads];
    tb.rows.forEach(r => { values[r.rowNum - 1] = r.values.concat(['', '']); rawRow[label + '|' + tab + '!' + r.rowNum] = r.values; });
    for (let i = 0; i < values.length; i++) if (!values[i]) values[i] = planHeads.map(() => '');
    build(label, tab, values).forEach(c => mine2.push(c));
  });
  const byId2 = Object.fromEntries(mine2.map(c => [c.id, c]));
  const dcMap = {};
  let compared = 0, skipped = 0;
  dc.forEach(d => {
    const id = d.id.replace(/^\d+:/, ''), m = byId2[id];
    if (!m) {
      const v = rawRow[id];
      assert(![3, 4, 7].some(k => String(v[k] == null ? '' : v[k]).trim()), 'only rows with no prefix, number or title are left out: ' + id);
      skipped++;
      return;
    }
    dcMap[d.id] = m.id;
    assert.strictEqual(m.quarter, d.quarter.toUpperCase(), 'quarter of ' + id);
    assert.strictEqual(m.prefix, d.prefix.replace(/\s+/g, ' '), 'prefix of ' + id);
    for (const f of ['y0', 'number', 'joint', 'start', 'label']) assert.deepStrictEqual(m[f], d[f], f + ' of ' + id);
    compared++;
  });
  assert(compared > 200, 'Data Check rows compared: ' + compared + ' (' + skipped + ' rows that are not courses)');
  const linkKeys = (fn, secs, map) => plain(fn(secs)).map(r => keyOf(r, map)).sort();
  const links = secs => E.linkedCourses(secs, g.prefixes);
  assert.deepStrictEqual(linkKeys(links, mine2), linkKeys(links, dc, dcMap), 'the same L1 and L2 results');
  assert.deepStrictEqual(linkKeys(E.repeats, mine2), linkKeys(E.repeats, dc, dcMap), 'the same S2 and S3 results');
  assert(linkKeys(links, mine2).length > 5 && linkKeys(E.repeats, mine2).length > 5, 'with results to compare');
  // Dismissed L1 notes (step 6, sixth part): Data Check marks a row when the planner's dismissal names its note, read
  // from the Data Check's own rows (noteFacts) as from the planner's.
  const records = [];
  plain(links(mine2)).forEach(r => {
    const n = E.noteOf(r, byId2);
    // One row can name two partners, so its L1 results differ by the partner (value), as their names do.
    if (!n.why) records.push({ id: 'n' + records.length, key: keyOf(r) + '|' + r.value, note: n.name, fingerprint: n.fingerprint, at: 1 });
  });
  assert(records.length > 3, 'dismissable L1 notes: ' + records.length);
  const marker = (r, ids) => { const d = E.dismissalOf(r, ids, records).record; return d ? 'D:' + d.id : ''; };
  const dcRows = plain(S('checkPartners_')(tabs, g.prefixes, { mark: marker, rooms: {} }));
  const wantMarks = plain(links(dc)).map(r => { const d = records.find(x => x.key === keyOf(r, dcMap) + '|' + r.value); return d ? 'D:' + d.id : undefined; });
  assert.deepStrictEqual(dcRows.map(x => x.dismissed), wantMarks, 'Data Check marks the rows of the L1 notes the planner dismissed');
  assert.strictEqual(wantMarks.filter(Boolean).length, records.length, 'every one');
  assert(plain(S('checkPartners_')(tabs, g.prefixes)).every(x => !('dismissed' in x)), 'with no dismissals, no marks');
  // Rooms in a Data Check mark come from planningRooms_, which keys a room by the year cell (C) as the sheet has it: the
  // mark appears when the room found there is the one the planner read from the row, also when C is blank.
  for (const yearCell of [2027, '']) {
    const row = planHeads.slice(0, 20).map(() => '');
    Object.assign(row, { 1: 'AU', 2: yearCell, 3: 'ARCHY', 4: 486, 5: 'A', 6: 5, 7: 'Title', 9: 'with ANTH 486', 13: 'X', 15: 'X', 18: t(10, 30), 19: t(11, 50) });
    const pSecs = build('ARCHY', '2027-28', [planHeads, row.concat(['DEN 201', ''])]);
    const l1 = plain(E.linkedCourses(pSecs, g.prefixes)).filter(r => r.rule === 'L1');
    assert.strictEqual(l1.length, 1, 'one L1 note: ANTH 486 is not planned');
    const n1 = E.noteOf(l1[0], Object.fromEntries(pSecs.map(c => [c.id, c])));
    assert(!n1.why && / DEN 201 /.test(n1.fingerprint), 'it can be dismissed, and its fingerprint has the room: ' + n1.fingerprint);
    const rec1 = [{ id: 'r1', note: n1.name, fingerprint: n1.fingerprint, at: 1 }];
    const mark1 = (r, m) => { const d = E.dismissalOf(r, m, rec1).record; return d ? 'D:' + d.id : ''; };
    const dcTabs = [{ y0: 2027, rows: [{ values: row, rowNum: 2, sheet: 'ARCHY', tab: '2027-28', url: '' }] }];
    const rooms = { [S('roomKey_')('AU', String(yearCell), 'ARCHY', '486', 'A')]: { room: 'DEN 201', requested: false } };
    assert.deepStrictEqual(plain(S('checkPartners_')(dcTabs, g.prefixes, { mark: mark1, rooms })).map(x => x.dismissed), ['D:r1'], 'marked, with the room; year cell ' + JSON.stringify(yearCell));
    assert.deepStrictEqual(plain(S('checkPartners_')(dcTabs, g.prefixes, { mark: mark1, rooms: {} })).map(x => x.dismissed), [undefined], 'without the room, not marked');
  }

  // buildPlan_ and getPlannerData on a made-up forecast: three planning sheets, Dashboard years 2026-27 and 2027-28.
  const ids = { ANTH: 'a'.repeat(40), ARCHY: 'b'.repeat(40), 'BIO A': 'c'.repeat(40) };
  const blank = () => planHeads.map(() => '');
  const r = o => { const v = blank(); Object.keys(o).forEach(k => { v['ABCDEFGHIJKLMNOPQRSTUV'.indexOf(k)] = o[k]; }); return v; };
  const course = (q, y, p, n, more) => r(Object.assign({ B: q, C: y, D: p, E: n, F: 'A', G: 5, H: 'Title', I: 'TBA', M: 40 }, more));
  const MWF9 = { N: 'X', P: 'X', R: 'X', S: t(9, 0), T: t(9, 50) };
  const tabOf = rows => ({ getLastRow: () => rows.length, getLastColumn: () => rows[0].length, getRange: (row, col, nr, nc) => {
    const cut = rows.slice(row - 1, row - 1 + nr).map(x => { const y = x.slice(col - 1, col - 1 + nc); while (y.length < nc) y.push(''); return y; });
    return { getValues: () => cut, getDisplayValues: () => cut.map(x => x.map(shownOf)) };
  } });
  const enrollDate = new Date(2026, 2, 15);
  const archy = [planHeads,
    course('AU', 2027, 'ARCHY', 205, Object.assign({ U: 'DEN 201' }, MWF9)),                                       // P1: 9:00
    course('AU', 2027, 'ARCHY', 269, { M: 300, N: 'X', P: 'X', S: t(10, 0), T: t(11, 20) }),                      // P2: 300 seats on M/W
    course('WI', 2028, 'ARCHY', 482, { O: 'X', Q: 'X', S: '9:30', T: '10:50' }),                                  // times typed as text
    course('SP', 2028, 'ARCHY', 300, { M: enrollDate }),                                                          // no days or times; a date in Enrollment
    course('AU', 2027, 'ARCHY', 469, Object.assign({ U: 'DEN 403' }, MWF9)),                                      // exempt: every slot lights
    course('AU', 2027, 'ARCHY', 205, { F: 'B', O: 'X', Q: 'X', S: 0.5625, T: 1250 / 1440 - 0.25 }),              // 13:30 to 14:50, typed as fractions
    blank(),
    course('AU', 2027, 'ARCHY', '3xx', { H: 'New course', I: '' }),
    course('SP', 2028, 'ARCHY', 499, { H: 'Undergraduate Research (IS)', M: '' })];                               // never meets
  const oldLayout = [planHeads.slice(0, 11).concat(planHeads.slice(12)), blank()];
  const files = {
    [ids.ANTH]: { '2026-27': [planHeads, course('AU', 2026, 'ANTH', 101, MWF9)], '2027-28': [planHeads, course('AU', 2027, 'ANTH', 215, MWF9)] },
    [ids.ARCHY]: { '2026-27': [planHeads, course('AU', 2026, 'ARCHY', 205, MWF9)], '2027-28': archy, '2028-29': oldLayout },
    [ids['BIO A']]: { '2026-27': [planHeads, course('AU', 2026, 'BIO A', 201, MWF9)] }
  };
  const dash = { B4: '2026-27', B5: '2027-28', B8: '2026-27' };
  let refThrows = false;
  const ss = { getSheetByName: n => {
    if (n === 'Dashboard') return { getRange: a => ({ getDisplayValue: () => dash[a] || '' }) };
    if (refThrows && n === 'Ref_Options') throw new Error('Exception: secret-detail ' + ids.ANTH);
    if (n === 'Ref_Options') return tabOf([['Course ID', 'Option', 'Core', 'Reqd', 'Aprvd'], ['ARCHY 469', 'Archaeology', 'TRUE', 'FALSE', 'FALSE']]);
    if (n === 'Ref_GenEd') return tabOf([['Course ID', 'Gen Ed', 'W', 'Description', 'Title'], ['ARCHY 205', 'SSc', '', 'Prerequisite: none.', 'Introduction to Archaeology']]);
    return null;
  } };
  const savedApp = ctx.SpreadsheetApp, logged = [];
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ss, openById: id => ({ getSheetByName: n => files[id][n] ? tabOf(files[id][n]) : null }) };
  ctx.Logger = { log: m => logged.push(String(m)) };
  ctx.__plSettings = S('parseSettingsRows_')([['[Prefixes]'], ['Prefix', 'Planning sheet ID', 'Catalog page'], ['ANTH', ids.ANTH, 'https://example.edu/crscat/anthro.html#top'],
    ['ARCHY', ids.ARCHY, 'http://example.edu/crscat/archeo.html'], ['BIO A', ids['BIO A'], ''],
    ['[Exempt rooms]'], ['Room'], ['DEN 403'], ['[Planner editors]'], ['Email', 'Sheets they may change (prefixes, or All)'], ['ed.archy@uw.edu', 'ARCHY'],
    ['[Major options]'], ['Code', 'Page'], ['Archaeology', 'https://example.edu/options/archaeology'], ['IA', 'http://example.edu/options/ia'], ['HEB', 'https://example.edu/"heb'], ['GLOB', '']]);
  vm.runInContext('settingsCache_ = __plSettings', ctx);
  const ask = (who, request) => { asUser(who, 'owner@uw.edu'); return S('getPlannerData')(request); };

  // Nothing in the reply that google.script.run cannot send: no Date, undefined, NaN, Infinity or function.
  const walk = (x, at) => {
    if (x === null || typeof x === 'string' || typeof x === 'boolean') return;
    if (typeof x === 'number') { assert(isFinite(x), 'a number that is not finite at ' + at); return; }
    assert(typeof x === 'object' && typeof x.getTime !== 'function', 'a ' + (typeof x === 'object' ? 'Date' : typeof x) + ' at ' + at);
    Object.keys(x).forEach(k => { assert(x[k] !== undefined, 'undefined at ' + at + '.' + k); walk(x[k], at + '.' + k); });
  };
  let d = ask('owner@uw.edu', { prefix: 'archy' });
  walk(d, 'reply');
  d = plain(d);
  assert.strictEqual(d.error, '');
  const p = d.plan;
  assert.deepStrictEqual([p.year, p.y0, p.years, p.focus, p.sheets, p.tabs], ['2027-28', 2027, ['2026-27', '2027-28'], 'ARCHY', ['ANTH', 'ARCHY', 'BIO A'], ['2026-27', '2027-28']],
    'the latest Dashboard year, the prefix asked for, and the tabs read');
  assert.deepStrictEqual(p.notes, ['ARCHY 2028-29: column L is not # Readers. Run Admin Tools > Add # Readers column first. The tab was not read.', 'BIO A: no tab named 2027-28.'],
    'a tab on the old layout and a missing plan-year tab are named; a missing year after is not');
  assert.deepStrictEqual(p.settings.planYears, { ANTH: [2026, 2027], ARCHY: [2026, 2027], 'BIO A': [2026] }, 'the tabs read, by sheet, for the sequence rules');
  assert.deepStrictEqual(p.settings.options, [['ARCHY 469', 'Archaeology', 'TRUE', 'FALSE', 'FALSE']]);
  assert.deepStrictEqual(p.settings.genEdRows[0], ['ARCHY 205', 'SSc', '', 'Prerequisite: none.', 'Introduction to Archaeology']);
  assert.deepStrictEqual(p.settings.movable, ['ANTH', 'ARCHY', 'BIO A'], 'the owner may move every sheet\'s cards');
  assert.deepStrictEqual(p.settings.history, { rows: [], reads: [] }, 'no Course history tab: nothing read');
  {
    const hist = { 'Course history': [['Quarter', 'Course ID', 'Lecture sections', 'Enrolled', 'Limit'], ['WIN2025', 'ARCHY 205', 2, 71, 80], ['WIN2025', 'ARCHY 208', 1, 0, 30]],
      'History reads': [['Quarter', 'Prefix', 'Read on', 'Courses'], ['WIN2025', 'ARCHY', '2026-12-24', 2]] };
    const hss = { getSheetByName: n => hist[n] ? tabOf(hist[n]) : null };
    assert.deepStrictEqual(plain(S('planHistory_')(hss)), { rows: [['WIN2025', 'ARCHY 205', 2, 71, 80]], reads: [['WIN2025', 'ARCHY']] },
      'the page gets the counts of the courses that had students, and no date');
    hist['Course history'][0] = ['My notes', '', '', '', ''];
    logged.length = 0;
    assert.deepStrictEqual([plain(S('planHistory_')(hss)), logged.some(m => /does not have the headings/.test(m))], [{ rows: [], reads: [] }, true], 'a tab with other headings: nothing, and the log says why');
    logged.length = 0;
  }
  // The change tabs (step 8, third part). The rows and names are made up.
  {
    const changesFor = who => { asUser(who, 'owner@uw.edu'); return S('getPlannerChanges')(); };
    assert(!('changes' in p), 'the plan does not wait for the change tabs');
    assert.deepStrictEqual(plain(changesFor('student@uw.edu')).changes, [], 'no change tabs: nothing');
    const changeFiles = { 'course change tracker': [['Quarter', 'Year', 'Prefix', 'Course #', 'Section', 'Specific change requested', 'Name of Requester', 'Response', 'Date done', 'Notes'],
      ['AUT', 2026, 'ARCHY', 205, 'A', ' move to\nDEN 403 ', 'Pat Secret', 'secret answer', '10/9/2026', 'secret note'], ['', 2026, 'ARCHY', '', '', 'no course', '', '', '', ''], ['', 2026, '', 205, '', 'no prefix', '', '', '', ''], ['', 2026, 'ARCHY', 300, '', '', '', '', '', '']] };
    const changeLog = [['Date requested', 'Year ', 'Prefix', 'Course # ', 'Section', 'Change requested', 'Name of Handler', 'Date done'], ['1/2/2026', 2027, 'ANTH', '324/524', 'a', 'add a note', 'Pat Secret', '']];
    files[ids.ARCHY]['course change tracker'] = changeFiles['course change tracker'];
    files[ids.ANTH]['Change Log'] = changeLog;
    files[ids.ANTH]['course change tracker'] = [changeLog[0]];
    files[ids['BIO A']]['course change tracker'] = [['My notes', 'Year'], ['x', 'y']];
    files[ids['BIO A']]['Change Log'] = [];
    logged.length = 0;
    const cd = changesFor('student@uw.edu');
    walk(cd, 'changes');
    assert.deepStrictEqual(plain(cd.changes), [['', '2027', 'ANTH', '324/524', 'a', 'add a note', ''], ['AUT', '2026', 'ARCHY', '205', 'A', 'move to DEN 403', '10/9/2026']],
      'every sheet and both tabs, columns by heading; rows with no course, prefix or change left out');
    assert(!/secret/i.test(JSON.stringify(cd)), 'no names, response or notes in the reply');
    assert.deepStrictEqual([logged.length, /course change tracker tab of BIO A was not read.*heading/.test(logged[0]), cd.error, typeof cd.ms], [1, true, '', 'number'], 'a tab with other headings: only the log says so, and an empty tab is no failure');
    const keepC = ctx.SpreadsheetApp;
    logged.length = 0;
    const askedTabs = [];
    ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ss, openById: id => { if (id === ids.ANTH) throw new Error('Exception: secret-detail ' + id); return { getSheetByName: n => { askedTabs.push(n); return keepC.openById(id).getSheetByName(n); } }; } };
    let part = plain(changesFor('student@uw.edu'));
    assert.deepStrictEqual([part.changes.length, part.error, logged.some(m => /changes of ANTH were not read.*secret-detail/.test(m))], [1, '', true], 'a sheet that cannot be opened: the others are read');
    assert.deepStrictEqual([...new Set(askedTabs)], ['course change tracker', 'Change Log'], 'no other tab is read');
    ctx.SpreadsheetApp = { getActiveSpreadsheet: () => { throw new Error('Exception: secret-detail'); } };
    part = plain(S('getPlannerChanges')());
    assert.deepStrictEqual([part.changes, part.error, logged.some(m => /requested changes were not read.*secret-detail/.test(m))], [[], 'The requested changes could not be read.', true], 'a failure: a plain sentence, and the reason only in the log');
    ctx.SpreadsheetApp = keepC;
    [ids.ARCHY, ids.ANTH, ids['BIO A']].forEach(i => { delete files[i]['course change tracker']; delete files[i]['Change Log']; });
    logged.length = 0;
  }
  assert.deepStrictEqual(p.links, { options: { Archaeology: 'https://example.edu/options/archaeology' }, catalog: { ANTH: 'https://example.edu/crscat/anthro.html#top' } },
    'the option pages and the catalog pages, https only (Ben, 14 December 2026)');
  const a27 = p.sections.filter(c => c.sheet === 'ARCHY' && c.tab === '2027-28');
  assert.deepStrictEqual(a27.map(c => c.id), ['ARCHY|2027-28!2', 'ARCHY|2027-28!3', 'ARCHY|2027-28!4', 'ARCHY|2027-28!5', 'ARCHY|2027-28!6', 'ARCHY|2027-28!7', 'ARCHY|2027-28!9', 'ARCHY|2027-28!10'],
    'every course row, the blank row left out');
  const by = Object.fromEntries(a27.map(c => [c.row, c]));
  assert.deepStrictEqual([by[2].room, by[2].rooms, by[2].roomRequested, by[2].exempt, by[6].exempt], ['DEN 201', ['DEN 201'], false, false, true], 'rooms and exempt rooms');
  assert.deepStrictEqual([by[3].seats, by[5].seats, by[5].enrollment], [300, null, '3/15/2026'], 'a date in Enrollment counts no seats and is shown as the sheet shows it');
  assert.deepStrictEqual([by[4].start, by[4].end, by[4].days], [null, null, ['', 'X', '', 'X', '']], 'times typed as text are not times');
  assert.deepStrictEqual([by[7].start, by[7].end], [810, 890], 'times typed as fractions of a day');
  assert.deepStrictEqual([by[9].number, by[9].fullName, by[9].instructor], ['3xx', 'ARCHY 3xx', ''], 'a placeholder number is kept');
  assert.deepStrictEqual([by[4].year, by[4].y0, by[2].year], ['2028', 2027, '2027'], 'year from the tab and quarter');
  // The card details (hover): the filled cells of the row as the sheet shows them, with their headings, for the focus
  // sheet's plan-year rows only; not the sort key, the course, the days or the times, which the details and grid show.
  assert.deepStrictEqual(by[2].sheetRow, [['Credits', '5'], ['Instructor', 'TBA'], ['Enrollment', '40'], ['Assigned Room', 'DEN 201']],
    'ARCHY 205 A: its other filled cells, as shown, with their headings');
  assert.deepStrictEqual(by[5].sheetRow.find(x => x[0] === 'Enrollment'), ['Enrollment', '3/15/2026'], 'a date shown as the sheet shows it');
  assert(a27.every(c => Array.isArray(c.sheetRow)) && p.sections.filter(c => !(c.sheet === 'ARCHY' && c.tab === '2027-28')).every(c => !('sheetRow' in c)),
    'only the focus sheet\'s plan-year rows carry their sheet row');
  const heads22 = Array(22).fill('Heading'), cells22 = Array(22).fill('v');
  Object.assign(heads22, { 6: ' ', 8: 'Long\n heading', 21: 'Notes' });
  Object.assign(cells22, { 8: ' y ', 21: '  ' });
  assert.deepStrictEqual(plain(S('planSheetRow_')(heads22, cells22)), [['Column G', 'v'], ['Long heading', 'y']].concat(Array(5).fill(['Heading', 'v'])),
    'a blank heading is named by its column; blank cells, the sort key (A), the course (B to F, H), the days and the times (N to T) are left out');
  assert.deepStrictEqual(Object.keys(p.ms), ['sheets', 'refs', 'summary'], 'where the server\'s time went');
  assert(Object.values(p.ms).every(x => typeof x === 'number' && x >= 0));
  assert.deepStrictEqual(p.summary, { sections: 8, placed: 4, unplaced: 3, noMeeting: 1, P1: 2, P2: 1, everySlotLit: 1, shapeUnknown: 3 },
    'counts for ARCHY in 2027-28 only: P1 in ANTH 2027-28 and ARCHY 2026-27 are not counted; ARCHY 499 (IS) never meets');
  const json = JSON.stringify(d);
  assert(!Object.values(ids).some(id => json.includes(id)), 'no sheet ID in the reply');
  // The engine runs on the plan as it arrives.
  assert(E.scheduleChecks(p.sections, p.settings).some(x => x.rule === 'P1' && x.sections[0] === 'ARCHY|2027-28!2'), 'scheduleChecks on the plan');
  assert(Array.isArray(E.coverageChecks(p.sections.filter(c => c.tab === p.year), p.settings)) && Array.isArray(E.sequenceChecks(p.sections, p.settings)), 'coverage and sequence rules run on it');
  assert(E.placements(by[2], p.sections, p.settings).some(x => x.lit), 'placements on it');

  // The request is checked: a year not on the Dashboard and a prefix with no sheet fall back.
  const focusOf = (who, request) => { const x = plain(ask(who, request)).plan; return [x.year, x.focus]; };
  assert.deepStrictEqual(focusOf('owner@uw.edu', { year: '2026-27', prefix: 'BIOA' }), ['2026-27', 'BIO A'], 'a Dashboard year and a prefix written without its space');
  assert.deepStrictEqual(focusOf('owner@uw.edu', { year: '2030-31', prefix: 'GEOG' }), ['2027-28', 'ARCHY'], 'otherwise the latest year and ARCHY, for the trial');
  assert.deepStrictEqual(focusOf('ed.archy@uw.edu', {}), ['2027-28', 'ARCHY'], 'an editor of ARCHY starts on ARCHY');
  assert.deepStrictEqual(focusOf('student@uw.edu', null), ['2027-28', 'ARCHY'], 'a viewer starts on ARCHY too');
  assert.deepStrictEqual(focusOf('student@uw.edu', { prefix: 'anth' }), ['2027-28', 'ANTH'], 'a prefix in the address still wins');
  const viewer = plain(ask('student@uw.edu', { prefix: 'ARCHY' }));
  assert(viewer.plan.sections.length === p.sections.length && viewer.plan.settings.movable.length === 0, 'a viewer gets the whole plan and may move nothing');
  assert.strictEqual(plain(ask('student@uw.edu', { prefix: { toString: null }, year: 2026 })).plan.focus, 'ARCHY', 'a request field that is not text counts as not given');
  // With no ARCHY sheet, the first sheet the visitor may change, else the first.
  ctx.__plSettings2 = S('parseSettingsRows_')([['[Prefixes]'], ['Prefix', 'Planning sheet ID', 'Catalog page'], ['ANTH', ids.ANTH], ['BIO A', ids['BIO A']],
    ['[Planner editors]'], ['Email', 'Sheets they may change (prefixes, or All)'], ['ed.bioa@uw.edu', 'BIO A']]);
  vm.runInContext('settingsCache_ = __plSettings2', ctx);
  assert.deepStrictEqual([focusOf('ed.bioa@uw.edu', {})[1], focusOf('student@uw.edu', {})[1]], ['BIO A', 'ANTH'], 'no ARCHY sheet: the editor\'s sheet, else the first');
  vm.runInContext('settingsCache_ = __plSettings', ctx);

  // A failure: the page gets a plain sentence; Google's text, which could name a sheet, goes only to the log.
  refThrows = true;
  d = plain(ask('student@uw.edu', {}));
  refThrows = false;
  assert.strictEqual(d.plan, null);
  assert.strictEqual(d.error, 'The plan could not be read. The script owner can see why in the script’s executions log.');
  assert(!JSON.stringify(d).includes('secret-detail') && logged.some(m => /secret-detail/.test(m)), 'the reason is logged, not sent');
  assert.strictEqual(d.access.email, 'student@uw.edu', 'who the script sees still comes back');

  // getPlannerGhosts (step 7, ghost cards; Ben, 20 December 2026): the focus sheet's tab from two years back, on the layout
  // before # Readers, read by its headings. Only the quarter, prefix, number, section, days and times of a row come back.
  const oldHeads = planHeads.slice(0, 11).concat(planHeads.slice(12));   // no # Readers: Enrollment in L, times in R and S
  assert.deepStrictEqual([oldHeads[11], oldHeads[12], oldHeads[17], oldHeads[18]], ['Enrollment', 'Mon', 'Time start', 'Time end'], 'the older layout');
  const o = cells => { const v = oldHeads.map(() => ''); Object.keys(cells).forEach(k => { v['ABCDEFGHIJKLMNOPQRSTU'.indexOf(k)] = cells[k]; }); return v; };
  const old25 = [oldHeads,
    o({ B: 'AU', C: 2025, D: 'ARCHY', E: 372, F: 'A', G: 5, H: 'Title', I: 'Instructor Z', L: 30, M: 'X', O: 'X', R: t(13, 30), S: t(15, 20), T: 'DEN 201' }),
    o({ B: 'wi', C: 2026, D: 'ARCHY', E: '205', F: 'b', I: 'Instructor Y', L: '20/20', N: ' x ', P: 'X', R: 0.4375, S: 'TBD' }),   // text number, lower case
    o({ B: 'SP', C: 2026, D: 'ARCHY', E: '3xx', I: 'Instructor X', M: 'X', R: t(9, 0), S: t(9, 50) }),                         // a placeholder: left out
    o({ B: 'SU', C: 2026, D: 'ARCHY', E: 101, M: 'X', R: t(9, 0), S: t(9, 50) }),                                             // summer: left out
    o({ B: 'SP', C: 2026, D: 'ARCHY', E: 499, H: 'Undergraduate Research (IS)' }),                                           // no days or times
    oldHeads.map(() => '')];
  const ghostRows = rows => plain(S('planGhostRows_')(rows, rows.map(r => r.map(shownOf))));
  const want25 = [
    { quarter: 'AU', prefix: 'ARCHY', number: '372', section: 'A', days: ['X', '', 'X', '', ''], start: 810, end: 920 },
    { quarter: 'WI', prefix: 'ARCHY', number: '205', section: 'B', days: ['', 'x', '', 'X', ''], start: 630, end: null },
    { quarter: 'SP', prefix: 'ARCHY', number: '499', section: '', days: ['', '', '', '', ''], start: null, end: null }];
  assert.deepStrictEqual(ghostRows(old25), { rows: want25, missing: [] },
    'the older layout by its headings: times as times, fractions or TBD; a text number; no placeholder, no summer, no blank row');
  assert.deepStrictEqual(ghostRows([planHeads, course('AU', 2027, 'ARCHY', 205, MWF9)]).rows,
    [{ quarter: 'AU', prefix: 'ARCHY', number: '205', section: 'A', days: ['X', '', 'X', '', 'X'], start: 540, end: 590 }], 'a tab with # Readers reads alike');
  assert.deepStrictEqual(ghostRows([oldHeads.map(h => h === 'Time end' ? 'End' : h === 'Section' ? '' : h), old25[1]]), { rows: [], missing: ['Section', 'Time End'] },
    'a heading not found: no rows, and its name');
  assert.deepStrictEqual(ghostRows([oldHeads, o({ B: 'AU', D: 'ARCHY', E: '372.0', F: 'A' })]).rows.map(r => r.number), ['372'], 'a number shown as 372.0');
  // Times typed as text (ANTH's 2025-26 tab, seen live on 21 December 2026): the ghost list reads them from their text.
  const textMin = x => S('planTextMinutes_')(x);
  assert.deepStrictEqual(['9:30:00 AM', '1:30 PM', '10:30 am', '1:30p', '9:30A', '1:30 p.m.', ' 2:30  pm ', '12:00 AM', '12:00 PM'].map(textMin),
    [570, 810, 630, 810, 570, 810, 870, 0, 720], 'times typed as text, in the forms ANTH\'s 2025-26 tab has');
  assert.deepStrictEqual(['7:30', '8:30', '11:30', '12:30', '1:30', '13:30', '0:30'].map(textMin), [1170, 510, 690, 750, 810, 810, 30],
    'no AM or PM: 8 to 11 morning, 12 noon, 1 to 7 afternoon, 0 and 13 to 23 as written');
  assert.deepStrictEqual(['TBD', '', '930', '9:75', '24:00', '13:30 PM', '0:30 AM', '9:30 xm', '9:30 AMish', 'at 9:30', null, undefined].map(textMin), Array(12).fill(null),
    'anything else is no time');
  assert.deepStrictEqual(ghostRows([oldHeads,
    o({ B: 'AU', D: 'ANTH', E: 111, F: 'A', M: 'x', O: 'x', R: '11:30:00 AM', S: t(12, 50) }),  // a text start and a real end, as ANTH's tab has them
    o({ B: 'WI', D: 'ANTH', E: 122, F: 'A', N: 'x', P: 'x', R: '2:30p', S: '4:20p' }),           // both text
    o({ B: 'SP', D: 'ANTH', E: 133, F: 'A', O: 'x', Q: 'x', R: '4:30', S: t(6, 20) })]).rows    // a real end before the start: kept as read
    .map(r => [r.number, r.start, r.end]), [['111', 690, 770], ['122', 870, 980], ['133', 990, 380]], 'text times read from their text, real ones as times');
  assert.deepStrictEqual(plain(S('planGhostRows_')([oldHeads, o({ B: 'AU', D: 'ANTH', E: 111, F: 'A', R: t(9, 0), S: t(9, 50) })],
    [oldHeads, o({ B: 'AU', D: 'ANTH', E: '111', F: 'A', R: '1:30 PM', S: '2:20 PM' })])).rows.map(r => [r.start, r.end]), [[540, 590]],
    'a real time wins over its shown text');
  assert.deepStrictEqual(ghostRows([oldHeads.map(h => '  ' + h.toUpperCase().replace(' ', '   ') + ' ')].concat(old25.slice(1))).rows, want25, 'headings in any case and spacing');
  files[ids.ARCHY]['2025-26'] = old25;
  const asked = [];
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ss, openById: id => ({ getSheetByName: n => { asked.push(n); return files[id][n] ? tabOf(files[id][n]) : null; } }) };
  const ghostsFor = (who, request) => { asUser(who, 'owner@uw.edu'); return S('getPlannerGhosts')(request); };
  let gh = ghostsFor('student@uw.edu', { prefix: 'archy' });
  walk(gh, 'ghosts');
  gh = plain(gh);
  assert.deepStrictEqual([gh.year, gh.focus, gh.tab, gh.ghosts, gh.note, asked], ['2027-28', 'ARCHY', '2025-26', want25, '', ['2025-26']],
    'a viewer gets the plan year\'s rows from two years back, reading only that tab');
  assert(typeof gh.ms === 'number' && gh.ms >= 0, 'how long it took');
  assert(!/Instructor|DEN 201|20\/20|Title|Research/.test(JSON.stringify(gh)) && !Object.values(ids).some(id => JSON.stringify(gh).includes(id)),
    'no instructor, enrollment, room, title or sheet ID in the reply');
  assert.deepStrictEqual(plain(ghostsFor('student@uw.edu', null)).tab, '2025-26', 'no request: the latest year and ARCHY, as for the plan');
  assert.deepStrictEqual(plain(ghostsFor('student@uw.edu', { prefix: { toString: null }, year: 7 })).focus, 'ARCHY', 'a request field that is not text counts as not given');
  gh = plain(ghostsFor('student@uw.edu', { prefix: 'ARCHY', year: '2026-27' }));
  assert.deepStrictEqual([gh.tab, gh.ghosts, gh.note], ['2024-25', [], 'The ARCHY planning sheet has no 2024-25 tab, so there are no ghost cards.'], 'another Dashboard year: its own tab two years back');
  // back: 1 (the Last year switch) reads the year before; anything else reads two years back.
  files[ids.ARCHY]['2024-25'] = [oldHeads, old25[5]];
  asked.length = 0;
  gh = plain(ghostsFor('student@uw.edu', { prefix: 'ARCHY', year: '2026-27', back: 1 }));
  assert.deepStrictEqual([gh.year, gh.tab, gh.ghosts, gh.note, asked], ['2026-27', '2025-26', want25, '', ['2025-26']], 'back: 1: the year before, and only that tab');
  assert.deepStrictEqual([2, '1', true, 3, null].map(back => plain(ghostsFor('student@uw.edu', { prefix: 'ARCHY', year: '2026-27', back })).tab), Array(5).fill('2024-25'), 'any other back: two years');
  delete files[ids.ARCHY]['2024-25'];
  gh = plain(ghostsFor('ed.archy@uw.edu', { prefix: 'ANTH' }));
  assert.deepStrictEqual([gh.focus, gh.tab, gh.ghosts, gh.note], ['ANTH', '2025-26', [], 'The ANTH planning sheet has no 2025-26 tab, so there are no ghost cards.'], 'a sheet with no such tab');
  files[ids['BIO A']]['2025-26'] = [oldHeads.map(h => h === 'Mon' ? 'Monday?' : h), o({ B: 'AU', D: 'BIO A', E: 201, M: 'X' })];
  gh = plain(ghostsFor('student@uw.edu', { prefix: 'BIO A' }));
  assert.deepStrictEqual([gh.ghosts, gh.note], [[], 'The 2025-26 tab of the BIO A planning sheet has no column headed Mon, so there are no ghost cards.'], 'a heading not found');
  files[ids['BIO A']]['2025-26'] = [oldHeads];
  gh = plain(ghostsFor('student@uw.edu', { prefix: 'BIO A' }));
  assert.deepStrictEqual([gh.ghosts, gh.note], [[], ''], 'headings only: no rows, and no note');
  files[ids['BIO A']]['2025-26'] = [];
  gh = plain(ghostsFor('student@uw.edu', { prefix: 'BIO A' }));
  assert.deepStrictEqual([gh.ghosts, gh.note], [[], ''], 'an empty tab: no rows, and no note');
  delete files[ids['BIO A']]['2025-26'];
  // A failure: a plain sentence for the page; Google's text, which could name a sheet, goes only to the log.
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ss, openById: id => { throw new Error('Exception: secret-detail ' + id); } };
  logged.length = 0;
  gh = plain(ghostsFor('student@uw.edu', { prefix: 'ARCHY' }));
  assert.deepStrictEqual([gh.ghosts, gh.note], [[], 'The plan from two years back could not be read, so there are no ghost cards. The script owner can see why in the script\u2019s executions log.'], 'a failure');
  assert.strictEqual(plain(ghostsFor('student@uw.edu', { prefix: 'ARCHY', back: 1 })).note, 'The plan from the year before could not be read, so there are no ghost cards. The script owner can see why in the script\u2019s executions log.', 'a failure for the year before');
  assert(!JSON.stringify(gh).includes('secret-detail') && logged.some(m => /ghost cards were not read.*secret-detail/.test(m)), 'the reason goes only to the log');
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ss, openById: id => ({ getSheetByName: n => files[id][n] ? tabOf(files[id][n]) : null }) };
  delete files[ids.ARCHY]['2025-26'];

  // savePlannerFields (step 6, first part): # TAs and # Readers written to a planning sheet, under the lock, only when
  // the row still names the same course and has the values the page read; each change is logged with who made it.
  // A tab that can be written: writes are recorded; failWrite or failWhen(row, col) makes a write throw, and twist(value)
  // changes what a write stores, as Sheets might. Cells have formulas and number formats by "row,col"; a time column
  // (S, T) is formatted as a time unless set otherwise.
  // The last row is the last with anything in it, and rows past it read as blank, as in Sheets. clearContent empties a
  // range (failClear makes it throw; clearSkips lists columns it leaves); copyTo with formatOnly copies number formats;
  // setNumberFormats sets them (failFormats makes it throw); maxRows is the tab's size.
  // With parse set, a write of text is read as Sheets reads typing, unless the cell is plain text (@): "205" becomes a
  // number, "10/10" a date (and the cell a date format), a leading apostrophe is dropped (the cell keeps text), and "=..."
  // becomes a formula. A number written to a cell formatted as a date or a time reads back as a Date.
  const wtab = rows => ({
    rows, writes: [], formulas: {}, formats: {},
    getLastRow() { let n = rows.length; while (n > 1 && rows[n - 1].every(x => x === '' || x === null || x === undefined)) n--; return n; },
    getLastColumn() { return rows[0].length; }, getMaxRows() { return this.maxRows || 1000; },
    getRange(row, col, nr, nc) {
      nr = nr || 1; nc = nc || 1;
      const tab = this;
      const fill = () => { while (rows.length < row - 1 + nr) rows.push(rows[0].map(() => '')); };
      const cut = () => { fill(); return rows.slice(row - 1, row - 1 + nr).map(x => { const y = x.slice(col - 1, col - 1 + nc); while (y.length < nc) y.push(''); return y; }); };
      const grid = f => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => f(row + i, col + j)));
      const fmt = (r, c) => tab.formats[r + ',' + c] || (c === 19 || c === 20 ? 'h:mm:ss am/pm' : 'General');
      const put = vals => {
        if (tab.failWrite || (tab.failWhen && tab.failWhen(row, col))) throw new Error('Exception: secret-detail ' + ids.ARCHY);
        fill();
        tab.writes.push([row, col, plain(vals)]);
        vals.forEach((v, i) => v.forEach((x, j) => { const y = typed(row + i, col + j, x); rows[row - 1 + i][col - 1 + j] = tab.twist ? tab.twist(y) : y; }));
      };
      const typed = (r, c, x) => {
        // A number in a cell formatted as a time reads back as a Date, as getValues gives it.
        if (tab.parse && typeof x === 'number' && /h/.test(fmt(r, c))) return new Date(1899, 11, 30, 0, Math.round(x * 1440), 0);
        // So does a number in a cell formatted as a date.
        if (tab.parse && typeof x === 'number' && /[dy]/i.test(fmt(r, c))) return new Date(1899, 11, 30 + x);
        if (!tab.parse || typeof x !== 'string' || fmt(r, c) === '@') return x;
        if (x.charAt(0) === "'") return x.slice(1);
        if (x.charAt(0) === '=') { tab.formulas[r + ',' + c] = x; return '#NAME?'; }
        // A month and a day, such as 10/10, becomes a date, as Sheets reads typing in the US; 30/15 stays text.
        const md = /^\s*(\d{1,2}) ?\/ ?(\d{1,2})\s*$/.exec(x);
        if (md && +md[1] >= 1 && +md[1] <= 12 && +md[2] >= 1 && +md[2] <= 31) { tab.formats[r + ',' + c] = 'M/d/yyyy'; return new Date(2026, +md[1] - 1, +md[2]); }
        return /^\s*-?\d+(\.\d+)?\s*$/.test(x) ? Number(x) : x;
      };
      // shownAs(row, col, value), when a test sets it, is what a cell shows in place of shownOf's text.
      const shows = (r, c, x) => tab.shownAs && tab.shownAs(r, c, x) !== undefined ? tab.shownAs(r, c, x) : shownOf(x);
      return { getValues: cut, getDisplayValues: () => cut().map((x, i) => x.map((y, j) => shows(row + i, col + j, y))), setValue: v => put([[v]]), setValues: put,
        getFormulas: () => grid((r, c) => tab.formulas[r + ',' + c] || ''),
        getNumberFormats: () => grid(fmt), getNumberFormat: () => fmt(row, col),
        setNumberFormat: f => { tab.writes.push([row, col, 'format ' + f]); tab.formats[row + ',' + col] = f; },
        setNumberFormats: fs => {
          if (tab.failFormats) throw new Error('Exception: secret-detail ' + ids.ARCHY);
          tab.writes.push([row, col, 'formats ' + fs.length + 'x' + fs[0].length]);
          fs.forEach((x, i) => x.forEach((f, j) => { tab.formats[(row + i) + ',' + (col + j)] = f; }));
        },
        clearContent: () => {
          if (tab.failClear) throw new Error('Exception: secret-detail ' + ids.ARCHY);
          fill();
          tab.writes.push([row, col, 'clear ' + nr + 'x' + nc]);
          for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (!(tab.clearSkips || []).includes(col + j)) { rows[row - 1 + i][col - 1 + j] = ''; delete tab.formulas[(row + i) + ',' + (col + j)]; }
        },
        copyTo: (dest, opts) => {
          assert(opts && opts.formatOnly, 'only formats are copied');
          tab.writes.push([row, col, 'copy formats to ' + dest.at]);
          for (let j = 0; j < nc; j++) if (tab.formats[row + ',' + (col + j)]) tab.formats[dest.at + ',' + (col + j)] = tab.formats[row + ',' + (col + j)];
        },
        at: row };
    }
  });
  const wrows = () => [planHeads.slice(), course('AU', 2027, 'ARCHY', 205, { K: 1 }), course('WI', 2028, 'ARCHY', 482, { F: 'B' }), course('AU', 2027, 'ARCHY', 469, { L: 2 }),
    r({ B: 'AU', C: 2027, K: 1 })];                                                                                          // not a course row
  let wfiles, logRows, logTab, lockFree, lockCalls;
  const resetW = () => {
    wfiles = { [ids.ARCHY]: { '2027-28': wtab(wrows()), '2028-29': wtab(wrows()) }, [ids.ANTH]: { '2027-28': wtab([planHeads.slice(), course('AU', 2027, 'ANTH', 215, {})]) },
      [ids['BIO A']]: { '2026-27': wtab([oldLayout[0].slice(), course('AU', 2026, 'BIO A', 201, {})]) } };
    logRows = []; logTab = null; lockFree = true; lockCalls = [];
  };
  resetW();
  const wss = Object.assign({}, ss, {
    getSheetByName: n => n === 'Planner changes' ? logTab : ss.getSheetByName(n),
    insertSheet: n => { assert.strictEqual(n, 'Planner changes'); logTab = { getLastRow: () => logRows.length, appendRow: r => { if (logTab.fail) throw new Error('log full'); logRows.push(r); } }; return logTab; }
  });
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => wss, openById: id => ({ getSheetByName: n => (wfiles[id] || {})[n] || null }), flush: () => {} };
  ctx.LockService = { getScriptLock: () => ({ tryLock: ms => { lockCalls.push('try ' + ms); return lockFree; }, releaseLock: () => lockCalls.push('release') }) };
  const exp205 = { quarter: 'AU', prefix: 'ARCHY', number: '205', section: 'A', tas: '1', readers: '' };
  const save = (who, req) => { asUser(who, 'owner@uw.edu'); const x = S('savePlannerFields')(req); walk(x, 'save reply'); return plain(x); };
  const req = (more) => Object.assign({ sheet: 'ARCHY', tab: '2027-28', row: 2, expect: exp205, values: { tas: '2' } }, more);
  const arch = () => wfiles[ids.ARCHY]['2027-28'];

  // The owner writes # TAs: a number in K, logged with the owner's email; the reply has the row's new values.
  let w = save('owner@uw.edu', req());
  assert.deepStrictEqual([w.ok, w.conflict, w.sameCourse, w.message], [true, false, true, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has 2 TAs.'], 'the owner saves # TAs');
  assert.deepStrictEqual(arch().writes, [[2, 11, [[2]]]], 'one write, to K2, as a number');
  assert.deepStrictEqual([w.row.tas, w.row.readers], ['2', ''], 'the reply has the row as it is now');
  assert.deepStrictEqual(w.row.sheetRow, [['Credits', '5'], ['Instructor', 'TBA'], ['# TAs', '2'], ['Enrollment', '40']], 'and its new sheet row for the details');
  assert.deepStrictEqual(lockCalls, ['try 10000', 'release'], 'under the script lock, released after');
  assert.deepStrictEqual(plain(logRows.map(r => r.slice(1))), [['Who', 'Sheet', 'Tab', 'Row', 'Course', 'Field', 'Was', 'Now'], ['owner@uw.edu', 'ARCHY', '2027-28', 2, 'AU ARCHY 205 A', '# TAs', '1', '2']],
    'the Planner changes tab is made with headings, and the change is logged with who made it');
  assert(typeof logRows[1][0].getTime === 'function' && logRows[0][0] === 'When', 'with the time');

  // An editor of ARCHY writes both fields in one write; blank clears a cell.
  w = save('ed.archy@uw.edu', req({ expect: Object.assign({}, exp205, { tas: '2' }), values: { tas: '', readers: 1 } }));
  assert.deepStrictEqual([w.ok, w.message], [true, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has no TAs and 1 reader.'], 'an editor saves both fields');
  assert.deepStrictEqual(arch().writes[1], [2, 11, [['', 1]]], 'K2 and L2 in one write');
  assert.deepStrictEqual(plain(logRows.slice(2).map(r => r.slice(1, 2).concat(r.slice(6)))), [['ed.archy@uw.edu', '# TAs', '2', ''], ['ed.archy@uw.edu', '# Readers', '', '1']], 'one log row for each field');
  w = save('owner@uw.edu', { sheet: 'ARCHY', tab: '2027-28', row: 4, expect: { quarter: 'AU', prefix: 'ARCHY', number: '469', section: 'A', tas: '', readers: '2' }, values: { readers: '0' } });
  assert.deepStrictEqual([w.ok, w.message, arch().writes[2]], [true, 'Saved to the ARCHY planning sheet: ARCHY 469 A now has 0 readers.', [4, 12, [[0]]]], 'a zero is a number');

  // Refusals: nothing written, nothing logged, a plain sentence.
  resetW();
  const refusals = [
    ['', req(), /cannot see which account/, 'a hidden email'],
    ['student@uw.edu', req(), /view this plan but not change it\. To change ARCHY courses/, 'a viewer'],
    ['ed.archy@uw.edu', req({ sheet: 'ANTH', expect: { quarter: 'AU', prefix: 'ANTH', number: '215', section: 'A', tas: '', readers: '' } }), /To change ANTH courses/, 'an editor on another sheet'],
    ['owner@uw.edu', req({ sheet: 'GEOG' }), /No planning sheet has that name/, 'a sheet that is not listed'],
    ['owner@uw.edu', req({ sheet: ids.ARCHY }), /No planning sheet has that name/, 'a sheet ID'],
    ['owner@uw.edu', req({ tab: '2028-29' }), /tabs of the academic years on the Dashboard/, 'a tab that is not a Dashboard year'],
    ['owner@uw.edu', req({ tab: 'Settings' }), /tabs of the academic years on the Dashboard/, 'another tab'],
    ['owner@uw.edu', req({ row: 1 }), /not a course row/, 'the headings'],
    ['owner@uw.edu', req({ row: 2.5 }), /not a course row/, 'a row that is not a whole number'],
    ['owner@uw.edu', req({ row: '2' }), /not a course row/, 'a row as text'],
    ['owner@uw.edu', req({ values: {} }), /nothing to save/, 'no values'],
    ['owner@uw.edu', req({ values: { title: 'Someone' } }), /cannot change that field yet/, 'another field'],
    ['owner@uw.edu', req({ values: { instructor: 'Someone' } }), /did not say what the row’s Instructor cell had/, 'an instructor, with no instructor in expect'],
    ['owner@uw.edu', req({ values: { enrollment: '40' }, expect: Object.assign({}, exp205, { enrollment: null }) }), /did not say what the row’s Enrollment cell had/, 'an enrollment, with null in expect'],
    ['owner@uw.edu', req({ values: { roomRequest: 'DEN 403' } }), /did not say what the row’s Room Request cell had/, 'a room request, with none in expect'],
    ['owner@uw.edu', req({ values: { instructor: 5 }, expect: Object.assign({}, exp205, { instructor: 'TBA' }) }), /^Instructor must be one line of at most 100 characters/, 'an instructor sent as a number'],
    ['owner@uw.edu', req({ values: { instructor: '=IMPORTRANGE("x")' }, expect: Object.assign({}, exp205, { instructor: 'TBA' }) }), /does not start with =, \+, - or @/, 'an instructor that is a formula'],
    ['owner@uw.edu', req({ values: { instructor: '-Smith' }, expect: Object.assign({}, exp205, { instructor: 'TBA' }) }), /does not start with/, 'an instructor starting with -'],
    ['owner@uw.edu', req({ values: { instructor: 'A\nB' }, expect: Object.assign({}, exp205, { instructor: 'TBA' }) }), /must be one line/, 'two lines'],
    ['owner@uw.edu', req({ values: { instructor: 'x'.repeat(101) }, expect: Object.assign({}, exp205, { instructor: 'TBA' }) }), /at most 100 characters/, '101 characters'],
    ['owner@uw.edu', req({ values: { roomRequest: '@DEN' }, expect: Object.assign({}, exp205, { roomRequest: '' }) }), /^Room Request must be one line of at most 60 characters/, 'a room request starting with @'],
    ['owner@uw.edu', req({ values: { roomRequest: 'x'.repeat(61) }, expect: Object.assign({}, exp205, { roomRequest: '' }) }), /at most 60 characters/, '61 characters'],
    ...['forty', '2001', '10-10', '10/', '1/2/3', '30//15', '-5', '4.5', '=40', '20000/1', '1/2001'].map(x =>
      ['owner@uw.edu', req({ values: { enrollment: x }, expect: Object.assign({}, exp205, { enrollment: '40' }) }), /^Enrollment must be blank, a whole number up to 2000 such as 40, or a split such as 30\/15/, 'an enrollment of ' + x]),
    ['owner@uw.edu', req({ values: { enrollment: null }, expect: Object.assign({}, exp205, { enrollment: '40' }) }), /^Enrollment must be blank/, 'a null enrollment'],
    ['owner@uw.edu', req({ values: { tas: '2', title: 'x' } }), /cannot change that field yet/, 'another field beside # TAs'],
    ['owner@uw.edu', req({ values: { tas: '1.5' } }), /# TAs must be blank or a whole number/, 'a fraction'],
    ['owner@uw.edu', req({ values: { tas: '-1' } }), /# TAs must be blank or a whole number/, 'a negative number'],
    ['owner@uw.edu', req({ values: { tas: -1 } }), /# TAs must be blank or a whole number/, 'a negative number sent as a number'],
    ['owner@uw.edu', req({ values: { readers: 'one' } }), /# Readers must be blank or a whole number/, 'a word'],
    ['owner@uw.edu', req({ values: { tas: '=1+1' } }), /# TAs must be blank or a whole number/, 'a formula'],
    ['owner@uw.edu', req({ values: { tas: '1000' } }), /# TAs must be blank or a whole number/, 'four digits'],
    ['owner@uw.edu', req({ values: { tas: null } }), /# TAs must be blank or a whole number/, 'null'],
    ['owner@uw.edu', req({ expect: null }), /did not say which course/, 'no expect'],
    ['owner@uw.edu', null, /No planning sheet has that name/, 'no request']
  ];
  refusals.forEach(([who, r, re, what]) => {
    const x = save(who, r);
    assert(x.ok === false && x.conflict === false && x.sameCourse === false && x.row === null && re.test(x.message), what + ': ' + x.message);
  });
  assert(Object.values(wfiles).every(f => Object.values(f).every(tb => !tb.writes.length)) && !logRows.length && !lockCalls.length, 'the refusals wrote nothing and took no lock');

  // A tab on the old layout, and a tab the sheet does not have.
  vm.runInContext("settingsCache_ = null", ctx);
  ctx.__plSettings3 = S('parseSettingsRows_')([['[Prefixes]'], ['Prefix', 'Planning sheet ID', 'Catalog page'], ['ANTH', ids.ANTH], ['ARCHY', ids.ARCHY], ['BIO A', ids['BIO A']]]);
  vm.runInContext('settingsCache_ = __plSettings3', ctx);
  w = save('owner@uw.edu', req({ sheet: 'BIO A', tab: '2026-27', expect: { quarter: 'AU', prefix: 'BIO A', number: '201', section: 'A', tas: '', readers: '' } }));
  assert(!w.ok && /column L is not # Readers.*Nothing was saved\./.test(w.message) && !wfiles[ids['BIO A']]['2026-27'].writes.length, 'the old layout: ' + w.message);
  w = save('owner@uw.edu', req({ sheet: 'ANTH', tab: '2026-27', expect: { quarter: 'AU', prefix: 'ANTH', number: '101', section: 'A', tas: '', readers: '' } }));
  assert(!w.ok && /has no tab named 2026-27/.test(w.message), 'a missing tab: ' + w.message);
  assert.deepStrictEqual(lockCalls, ['try 10000', 'release', 'try 10000', 'release'], 'the lock is released after a refusal under it');
  vm.runInContext('settingsCache_ = __plSettings', ctx);

  // The row has changed since the page read it: nothing is written. Another course there means the page's row numbers
  // are out of date, so it must reload; the same course with other numbers comes back, so the page can save again.
  resetW();
  [[req({ expect: Object.assign({}, exp205, { number: '206' }) }), 'another course (a row added above)'],
    [req({ expect: Object.assign({}, exp205, { section: 'B' }) }), 'another section'],
    [req({ expect: Object.assign({}, exp205, { quarter: 'WI' }) }), 'another quarter'],
    [req({ row: 3 }), 'the row below']
  ].forEach(([r, what]) => {
    const x = save('owner@uw.edu', r);
    assert(!x.ok && x.conflict && !x.sameCourse && x.row === null && /where the planner read .*Nothing was saved\. Reload the page.*and this change\.$/.test(x.message), what + ': ' + x.message);
  });
  assert.strictEqual(save('owner@uw.edu', req({ row: 3 })).message, 'Row 3 of the 2027-28 tab now has WI ARCHY 482 B, where the planner read AU ARCHY 205 A: rows have been added or deleted since. ' +
    'Nothing was saved. Reload the page to read the planning sheet again. A reload loses Undo, Redo, the list of removed courses and this change.', 'another course: both are named');
  [[req({ expect: Object.assign({}, exp205, { tas: '2' }) }), 'the # TAs the page read'],
    [req({ expect: Object.assign({}, exp205, { readers: '1' }) }), 'the # Readers the page read']
  ].forEach(([r, what]) => {
    const x = save('owner@uw.edu', r);
    assert(!x.ok && x.conflict && x.sameCourse && x.row.tas === '1' && x.row.readers === '' && x.row.sheetRow.some(c => c[0] === '# TAs'), what + ': ' + x.message);
  });
  assert.strictEqual(save('owner@uw.edu', req({ expect: Object.assign({}, exp205, { tas: '2' }) })).message,
    'The planning sheet’s row for ARCHY 205 A changed since the planner read it: it now has 1 TA. Nothing was saved. The panel now shows what the sheet has, except where you typed a change; save again to write your changes.', 'the same course: the field that changed');
  const past = save('owner@uw.edu', req({ row: 9 }));
  assert(!past.ok && !past.conflict && /^Row 9 is past the end of the 2027-28 tab.*and this change\.$/.test(past.message), 'a row past the end: ' + past.message);
  const empty = save('owner@uw.edu', { sheet: 'ARCHY', tab: '2027-28', row: 5, expect: {}, values: { tas: '2' } });
  assert(!empty.ok && !empty.conflict && /^Row 5 of the 2027-28 tab is not a course row/.test(empty.message), 'a row with no course, even when the page expects none: ' + empty.message);
  assert(!arch().writes.length && !logRows.length, 'no conflict or refusal wrote or logged anything');
  assert.deepStrictEqual(plain(S('plannerRowFacts_')(['', ' au ', '2027', 'ARCHY  ', '205.0', ' A ', '', '', '', '', ' 2 ', '', ''])),
    { quarter: 'AU', prefix: 'ARCHY', number: '205', section: 'A', tas: '2', readers: '' }, 'the row is read as PlanModel.gs reads it');

  // The lock is busy; the write fails; the log fails after a write.
  resetW();
  lockFree = false;
  w = save('owner@uw.edu', req());
  assert(!w.ok && /Another change is being saved/.test(w.message) && !arch().writes.length && !lockCalls.includes('release'), 'a busy lock: nothing written, nothing to release');
  lockFree = true;
  arch().failWrite = true;
  logged.length = 0;
  w = save('owner@uw.edu', req());
  assert.strictEqual(w.message, 'The change could not be saved, so the planning sheet was left as it was. The script owner can see why in the script’s executions log.', 'a failed write');
  assert(!JSON.stringify(w).includes('secret-detail') && logged.some(m => /secret-detail/.test(m)) && lockCalls[lockCalls.length - 1] === 'release', 'Google\'s text goes only to the log, and the lock is released');
  arch().failWrite = false;
  save('owner@uw.edu', req({ expect: exp205 }));
  logTab.fail = true;
  w = save('owner@uw.edu', req({ expect: Object.assign({}, exp205, { tas: '2' }), values: { tas: '3' } }));
  assert(w.ok && /now has 3 TAs\. It was not recorded on the Planner changes tab/.test(w.message) && logged.some(m => /not recorded on Planner changes/.test(m)), 'a write the log missed is said: ' + w.message);
  // A course text that looks like a formula is logged as text.
  resetW();
  arch().rows[1][1] = '=HYPERLINK("x")';
  w = save('owner@uw.edu', req({ expect: Object.assign({}, exp205, { quarter: '=HYPERLINK("X")' }) }));
  assert(w.ok && logRows[1][5] === "'=HYPERLINK(\"x\") ARCHY 205 A", 'a course that would start a formula is logged as text: ' + logRows[1][5]);

  // Instructor, Enrollment and Room Request (step 6, fifth part): checked as the sheets' entry rules check them, written
  // in column order, read back, and logged one row a field. (The saves above send no instructor, enrollment or room
  // request in expect, as a page made before this part does: the row's TBA and 40 are not compared.)
  const fin = (f, v) => { const x = S('plannerFieldIn_')(f, v); return x && [x.text, x.value, x.split]; };
  assert.deepStrictEqual(['30 / 15', '30/ 15', ' 040 ', '2000', '0', '12/3', 40, '', '0/0'].map(v => fin('enrollment', v)),
    [['30/15', '30/15', true], ['30/15', '30/15', true], ['40', 40, false], ['2000', 2000, false], ['0', 0, false], ['12/3', '12/3', true], ['40', 40, false], ['', '', false], ['0/0', '0/0', true]],
    'enrollments the sheets accept: a split without spaces, a whole number as a number');
  assert.deepStrictEqual([fin('instructor', '  Smith/Jones '), fin('instructor', ''), fin('roomRequest', 'DEN 403'), fin('instructor', 'x'.repeat(100))[0].length],
    [['Smith/Jones', 'Smith/Jones', false], ['', '', false], ['DEN 403', 'DEN 403', false], 100], 'text fields: trimmed; 100 characters is allowed');
  assert.deepStrictEqual([S('planRequestColumn_')(planHeads), S('planRequestColumn_')(['Sort', 'Room request']), S('planRequestColumn_')(planHeads.slice(0, 21))], [21, -1, -1],
    'the Room Request column: V; never one of A to T; none on a tab without it');
  const withRow = rows => plain(S('planTabSections_')('ARCHY', '2027-28', rows, rows.map(x => x.map(shownOf)), [], true));
  const roomRow = course('AU', 2027, 'ARCHY', 205, { U: ' DEN 313 ', V: 'SAV 264 ' });
  assert.deepStrictEqual([withRow([planHeads.slice(), roomRow])[0].roomRequest, withRow([planHeads.slice(), roomRow])[0].assignedRoom], ['SAV 264', 'DEN 313'], 'the plan has the request and the assigned room');
  const noAsk = withRow([planHeads.slice(0, 21), roomRow.slice(0, 21)])[0];
  assert.deepStrictEqual(['roomRequest' in noAsk, noAsk.assignedRoom], [false, 'DEN 313'], 'a tab with no Room Request column: no roomRequest');
  const notFocus = build('ARCHY', '2027-28', [planHeads.slice(), roomRow])[0];
  assert(!('roomRequest' in notFocus) && !('assignedRoom' in notFocus), 'rows the panel cannot change get neither');

  resetW();
  const exp5 = Object.assign({}, exp205, { instructor: 'TBA', enrollment: '40', roomRequest: '' });
  const req5 = (values, more) => req(Object.assign({ expect: exp5, values }, more));
  w = save('ed.archy@uw.edu', req5({ roomRequest: 'SAV 264', enrollment: '30 / 15', tas: '3', instructor: ' Dr. Example ' }));
  assert.deepStrictEqual([w.ok, w.conflict, w.message], [true, false, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has instructor Dr. Example, 3 TAs, an enrollment limit of 30/15 and a room request for SAV 264.'],
    'four fields in one save, named in column order');
  assert.deepStrictEqual(arch().writes, [[2, 13, 'format @'], [2, 9, [['Dr. Example']]], [2, 11, [[3]]], [2, 13, [['30/15']]], [2, 22, [['SAV 264']]]],
    'the split\'s cell is made plain text first; then each cell, in column order');
  assert.deepStrictEqual(arch().rows[1].slice(8, 13).concat([arch().rows[1][21]]), ['Dr. Example', '', 3, '', '30/15', 'SAV 264'], 'the cells');
  assert.deepStrictEqual(w.row, { instructor: 'Dr. Example', tas: '3', readers: '', enrollment: '30/15', seats: 45, room: 'SAV 264', rooms: ['SAV 264'], roomRequested: true, exempt: false,
    roomRequest: 'SAV 264', assignedRoom: '', sheetRow: [['Credits', '5'], ['Instructor', 'Dr. Example'], ['# TAs', '3'], ['Enrollment', '30/15'], ['Room Request', 'SAV 264']] },
    'the reply: the row as the plan has it, with what the rules read');
  assert.deepStrictEqual(plain(logRows.slice(1).map(x => x.slice(1, 2).concat(x.slice(6)))), [['ed.archy@uw.edu', 'Instructor', 'TBA', 'Dr. Example'], ['ed.archy@uw.edu', '# TAs', '1', '3'],
    ['ed.archy@uw.edu', 'Enrollment', '40', '30/15'], ['ed.archy@uw.edu', 'Room Request', '', 'SAV 264']], 'one log row a field');
  // Blanks clear the cells.
  const exp5b = Object.assign({}, exp5, { instructor: 'Dr. Example', tas: '3', enrollment: '30/15', roomRequest: 'SAV 264' });
  w = save('owner@uw.edu', req5({ instructor: '', enrollment: '', roomRequest: '' }, { expect: exp5b }));
  assert.deepStrictEqual([w.ok, w.message, arch().writes.slice(5), w.row.seats, w.row.room], [true, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has no instructor, no enrollment limit and no room request.',
    [[2, 9, [['']]], [2, 13, [['']]], [2, 22, [['']]]], null, ''], 'blanks: no format change, and no seats or room');

  // As Sheets reads typing: a split in a plain-text cell stays text; text that comes back as a number or a date is
  // written again after an apostrophe; a whole number in a plain-text cell gets a number format first.
  resetW();
  arch().parse = true;
  w = save('owner@uw.edu', req5({ instructor: '123', enrollment: '10/10', roomRequest: '3/4' }));
  assert.deepStrictEqual([w.ok, w.message], [true, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has instructor 123, an enrollment limit of 10/10 and a room request for 3/4.'], 'text as text');
  assert.deepStrictEqual(arch().writes, [[2, 13, 'format @'], [2, 9, [['123']]], [2, 13, [['10/10']]], [2, 22, [['3/4']]], [2, 9, [["'123"]]], [2, 22, [["'3/4"]]]],
    'the split goes in a plain-text cell; 123 and 3/4 again after an apostrophe');
  assert.deepStrictEqual([arch().rows[1][8], arch().rows[1][12], arch().rows[1][21]], ['123', '10/10', '3/4'], 'all three are text');
  w = save('owner@uw.edu', req5({ enrollment: 25 }, { expect: Object.assign({}, exp5, { instructor: '123', enrollment: '10/10', roomRequest: '3/4' }) }));
  assert.deepStrictEqual([w.ok, arch().writes.slice(6), arch().rows[1][12], w.row.seats], [true, [[2, 13, 'format General'], [2, 13, [[25]]]], 25, 25], 'a whole number: General first, then the number');
  w = save('owner@uw.edu', req5({ enrollment: '30/15' }, { expect: Object.assign({}, exp5, { instructor: '123', enrollment: '25', roomRequest: '3/4' }) }));
  assert.deepStrictEqual([w.ok, arch().writes.slice(8), arch().rows[1][12]], [true, [[2, 13, 'format @'], [2, 13, [['30/15']]]], '30/15'], 'and a split again');
  // An enrollment Sheets turned into a date (3/15), as Data Check reports: a whole number replaces it, in a cell that is
  // no longer formatted as a date; so it does after the cell was blanked, when only the format is left.
  const dateRow = () => { resetW(); arch().parse = true; arch().rows[1][12] = new Date(2026, 2, 15); arch().formats['2,13'] = 'M/d/yyyy'; };
  const expDate = Object.assign({}, exp5, { enrollment: '3/15/2026' });
  dateRow();
  w = save('owner@uw.edu', req5({ enrollment: '40' }, { expect: expDate }));
  assert.deepStrictEqual([w.ok, arch().writes, arch().rows[1][12], w.row.seats], [true, [[2, 13, 'format General'], [2, 13, [[40]]]], 40, 40], 'a date replaced by a number');
  dateRow();
  w = save('owner@uw.edu', req5({ enrollment: '' }, { expect: expDate }));
  assert.deepStrictEqual([w.ok, arch().writes, arch().formats['2,13']], [true, [[2, 13, [['']]]], 'M/d/yyyy'], 'blanked: the date format stays');
  w = save('owner@uw.edu', req5({ enrollment: '40' }, { expect: Object.assign({}, exp5, { enrollment: '' }) }));
  assert.deepStrictEqual([w.ok, arch().writes.slice(1), arch().rows[1][12]], [true, [[2, 13, 'format General'], [2, 13, [[40]]]], 40], 'then a number, after the format is changed');
  // The instructor is compared as the plan reads it, from the cell's value: a number shown with a number format
  // ("7.00") is "7", as the page has it, and gives no conflict.
  resetW();
  arch().rows[1][8] = 7;
  arch().shownAs = (r, c, x) => r === 2 && c === 9 ? '7.00' : undefined;
  assert.strictEqual(build('ARCHY', '2027-28', [planHeads.slice(), arch().rows[1]])[0].instructor, '7', 'the plan reads 7');
  w = save('owner@uw.edu', req5({ tas: '2' }, { expect: Object.assign({}, exp5, { instructor: '7' }) }));
  assert(w.ok, 'no conflict over an instructor shown in another form: ' + w.message);
  // A date in a cell whose format is not a date's also gets the number format first.
  dateRow();
  arch().formats['2,13'] = 'General';
  w = save('owner@uw.edu', req5({ enrollment: '40' }, { expect: expDate }));
  assert.deepStrictEqual([w.ok, arch().writes], [true, [[2, 13, 'format General'], [2, 13, [[40]]]]], 'a date value, whatever the format');
  // When the number does not read back, the date and its format come back.
  dateRow();
  arch().twist = y => y === 40 ? 41 : y;
  w = save('owner@uw.edu', req5({ enrollment: '40' }, { expect: expDate }));
  assert.deepStrictEqual([w.ok, /left as it was/.test(w.message), arch().rows[1][12] instanceof Date && arch().rows[1][12].getTime() === new Date(2026, 2, 15).getTime(), arch().formats['2,13']],
    [false, true, true, 'M/d/yyyy'], 'the undo puts the date and its format back');

  // A row with an assigned room: the rules check it, and the message says so when the request differs.
  resetW();
  arch().rows[1][20] = 'DEN 313';
  w = save('owner@uw.edu', req5({ roomRequest: 'SAV 264' }));
  assert.deepStrictEqual([w.message, w.row.room, w.row.roomRequested, w.row.exempt, w.row.assignedRoom, w.row.roomRequest],
    ['Saved to the ARCHY planning sheet: ARCHY 205 A now has a room request for SAV 264. The rules check its assigned room, DEN 313, while that cell is filled in.', 'DEN 313', false, true, 'DEN 313', 'SAV 264'],
    'a request beside an assigned room');
  w = save('owner@uw.edu', req5({ roomRequest: 'den 313' }, { expect: Object.assign({}, exp5, { roomRequest: 'SAV 264' }) }));
  assert.strictEqual(w.message, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has a room request for den 313.', 'no note when the request is the assigned room');

  // Someone changed the row: nothing is written, and the message names the fields that differ.
  resetW();
  w = save('owner@uw.edu', req5({ tas: '2' }, { expect: Object.assign({}, exp5, { instructor: 'Someone Else', enrollment: '35' }) }));
  assert.deepStrictEqual([w.ok, w.conflict, w.sameCourse, w.message, w.row.instructor, w.row.enrollment, w.row.seats],
    [false, true, true, 'The planning sheet’s row for ARCHY 205 A changed since the planner read it: it now has instructor TBA and an enrollment limit of 40. Nothing was saved. ' +
      'The panel now shows what the sheet has, except where you typed a change; save again to write your changes.', 'TBA', '40', 40], 'a conflict over the new fields');
  assert(!arch().writes.length && !logRows.length, 'nothing written or logged');

  // A formula in a cell to be written is refused; one elsewhere in the row is not.
  resetW();
  arch().formulas['2,14'] = '=IF(TRUE,"X","")';
  w = save('owner@uw.edu', req5({ enrollment: '45' }));
  assert(w.ok, 'a formula in Monday does not stop a save of Enrollment');
  arch().formulas['2,9'] = '=VLOOKUP(1,A:B,2)';
  w = save('owner@uw.edu', req5({ tas: '2', instructor: 'Dr. Example' }, { expect: Object.assign({}, exp5, { enrollment: '45' }) }));
  assert.deepStrictEqual([w.ok, w.message, arch().writes.length], [false, 'ARCHY 205 A has a formula in its Instructor cell on the planning sheet, so the planner cannot change it. Nothing was saved.', 1], 'a formula in Instructor');

  // A tab with no Room Request column: a request is refused; the other fields save, and the reply has no roomRequest.
  resetW();
  wfiles[ids.ARCHY]['2027-28'] = wtab(wrows().map(x => x.slice(0, 21)));
  w = save('owner@uw.edu', req5({ roomRequest: 'SAV 264', tas: '2' }));
  assert(!w.ok && w.message === 'The 2027-28 tab of the ARCHY planning sheet has no Room Request column, so nothing was saved.' && !arch().writes.length, 'no Room Request column: ' + w.message);
  w = save('owner@uw.edu', req5({ instructor: 'Dr. Example' }));
  assert(w.ok && !('roomRequest' in w.row) && w.row.assignedRoom === '', 'the other fields save');

  // A cell that does not read back as written: every cell written, and its number format, go back; nothing is logged.
  resetW();
  let before5 = JSON.stringify(arch().rows);
  arch().twist = y => y === 'Dr. Example' ? 'Dr. Exampel' : y;
  logged.length = 0;
  w = save('owner@uw.edu', req5({ instructor: 'Dr. Example', enrollment: '30/15' }));
  assert.deepStrictEqual([w.ok, w.message], [false, 'The change could not be saved, so the planning sheet was left as it was. The script owner can see why in the script’s executions log.'], 'a wrong read-back');
  assert.deepStrictEqual([JSON.stringify(arch().rows) === before5, arch().getRange(2, 13).getNumberFormat(), logRows.length], [true, 'General', 0], 'the row and the format are back; no log');
  assert(logged.some(m => /Instructor of AU ARCHY 205 A reads back as "Dr\. Exampel" \(string\) where "Dr\. Example" was written/.test(m)), 'the executions log says which cell');
  // A number or a blank that does not read back as written goes back too.
  resetW();
  arch().twist = y => y === 45 ? '45' : y;
  w = save('owner@uw.edu', req5({ enrollment: '45' }));
  assert.deepStrictEqual([w.ok, /left as it was/.test(w.message), arch().rows[1][12]], [false, true, 40], 'a number that reads back as text');
  resetW();
  arch().twist = y => y === '' ? 'TBA' : y;
  w = save('owner@uw.edu', req5({ instructor: '' }));
  assert.deepStrictEqual([w.ok, /left as it was/.test(w.message), arch().rows[1][8], logRows.length], [false, true, 'TBA', 0], 'a blank that reads back filled');
  // A write that fails part way: the cells written before it go back.
  resetW();
  before5 = JSON.stringify(arch().rows);
  arch().failWhen = (row, col) => col === 13;
  w = save('owner@uw.edu', req5({ instructor: 'Dr. Example', enrollment: '45' }));
  assert.deepStrictEqual([w.ok, /left as it was/.test(w.message), JSON.stringify(arch().rows) === before5, arch().writes], [false, true, true, [[2, 9, [['Dr. Example']]], [2, 9, [['TBA']]]]],
    'Instructor written, Enrollment failed: Instructor goes back');
  assert(!JSON.stringify(w).includes('secret-detail'), 'Google\'s text goes only to the log');
  // A row that cannot be put back is named, and the page is asked to reload.
  resetW();
  arch().twist = y => y === 'TBA' || y === 'Dr. Example' ? 'Someone' : y;
  w = save('owner@uw.edu', req5({ instructor: 'Dr. Example' }));
  assert.strictEqual(w.message, 'The change could not be saved, and the planner could not put row 2 of the 2027-28 tab of the ARCHY planning sheet back as it was. Check that row. ' +
    'The script owner can see why in the script’s executions log. Reload the page to read the planning sheet again. A reload loses Undo, Redo, the list of removed courses and this change.', 'not put back');
  assert(lockCalls[lockCalls.length - 1] === 'release', 'the lock is released');

  // savePlannerMoves (step 6, second part): days and times written as cards move, every row checked before any is
  // written; a Q (quiz-section day) is never changed; a write that does not read back is put back.
  const tm = (h, m) => new Date(1899, 11, 30, h, m, 0);                   // a time cell, as getValues gives it
  const MWFd = ['X', '', 'X', '', 'X'], MWd = ['X', '', 'X', '', ''], TTHd = ['', 'X', '', 'X', ''], NO = ['', '', '', '', ''];
  const mrows = () => [planHeads.slice(),
    course('AU', 2027, 'ARCHY', 205, { N: 'X', P: 'X', R: 'X', S: tm(9, 0), T: tm(9, 50) }),                       // 2
    course('AU', 2027, 'ARCHY', 208, { O: 'X', Q: 'X', R: 'Q', S: tm(10, 30), T: tm(11, 50) }),                    // 3: quiz section on Friday
    course('AU', 2027, 'ARCHY', 300, { S: 'TBD', T: 'TBD' }),                                                      // 4: no time yet
    course('AU', 2027, 'ARCHY', 469, { J: 'with ANTH 469', N: 'X', P: 'X', S: tm(13, 30), T: tm(14, 50) }),        // 5: partner on ANTH
    course('AU', 2027, 'ARCHY', 482, { N: 'X', P: 'X', S: '9:30', T: '10:50' }),                                   // 6: times typed as text
    course('AU', 2027, 'ARCHY', 361, { N: 'X', P: 'X', S: tm(9, 30), T: tm(10, 20) }),                             // 7: a formula in Monday
    r({ B: 'AU', C: 2027 })];                                                                                      // 8: not a course row
  let mfiles;
  const resetM = () => {
    mfiles = { [ids.ARCHY]: { '2027-28': wtab(mrows()) },
      [ids.ANTH]: { '2027-28': wtab([planHeads.slice(), course('AU', 2027, 'ANTH', 469, { N: 'x', P: 'X', S: tm(13, 30), T: tm(14, 50) })]) } };
    Object.assign(mfiles[ids.ARCHY]['2027-28'].formulas, { '7,14': '=IF(TRUE,"X","")' });
    Object.assign(mfiles[ids.ARCHY]['2027-28'].formats, { '4,19': 'General', '4,20': 'General' });
    logRows = []; logTab = null; lockFree = true; lockCalls = [];
  };
  // The plan marks the time cells that have TBD (tbd), so a save that empties them again can put TBD back.
  assert.deepStrictEqual(build('ARCHY', '2027-28', mrows()).slice(0, 5).map(c => c.tbd), [[false, false], [false, false], [true, true], [false, false], [false, false]], 'tbd in the plan');
  assert.deepStrictEqual(build('ARCHY', '2027-28', [planHeads.slice(), course('AU', 2027, 'ARCHY', 300, { S: ' tbd ', T: '' })])[0].tbd, [true, false], 'a TBD start alone');
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => wss, openById: id => ({ getSheetByName: n => (mfiles[id] || {})[n] || null }), flush: () => {} };
  const mv = (who, rows) => { asUser(who, 'owner@uw.edu'); const x = S('savePlannerMoves')(rows === undefined ? undefined : { rows }); walk(x, 'move reply'); return plain(x); };
  const ex = (n, days, start, end, more) => Object.assign({ quarter: 'AU', prefix: 'ARCHY', number: String(n), section: 'A', days, start, end }, more);
  const mrow = (row, n, was, now, more) => Object.assign({ sheet: 'ARCHY', tab: '2027-28', row, days: now[0], start: now[1], end: now[2], expect: ex(n, was[0], was[1], was[2]) }, more);
  const am = () => mfiles[ids.ARCHY]['2027-28'], an = () => mfiles[ids.ANTH]['2027-28'];
  const logged2 = () => plain(logRows.slice(1).map(x => x.slice(2)));
  const reply = (ok, message, rows, more) => Object.assign({ ok, conflict: false, sameCourse: ok, stale: false, busy: false, message, rows }, more);

  // A move in time: the start, then the end, as fractions of a day; the days stay; logged with the old and new slot.
  resetM();
  let m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, 540, 590], [MWFd, 630, 680])]);
  assert.deepStrictEqual(m, reply(true, 'Saved to the ARCHY planning sheet: ARCHY 205 A now meets M/W/F 10:30 AM to 11:20 AM.', [{ days: MWFd, start: 630, end: 680 }]), 'the owner moves a card');
  assert.deepStrictEqual(am().writes, [[2, 19, [[630 / 1440]]], [2, 20, [[680 / 1440]]]], 'two cells written');
  assert.deepStrictEqual(lockCalls, ['try 10000', 'release'], 'under the script lock');
  assert.deepStrictEqual(logged2(), [['ARCHY', '2027-28', 2, 'AU ARCHY 205 A', 'Days and times', 'M/W/F 9:00 AM to 9:50 AM', 'M/W/F 10:30 AM to 11:20 AM']], 'logged');
  assert.strictEqual(logRows[1][1], 'owner@uw.edu', 'with who');
  // New days and times: each day cell that changes, then the start, then the end.
  m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, 630, 680], [TTHd, 600, 680])]);
  assert.strictEqual(m.message, 'Saved to the ARCHY planning sheet: ARCHY 205 A now meets T/Th 10:00 AM to 11:20 AM.');
  assert.deepStrictEqual(am().writes.slice(2), [[2, 14, [['']]], [2, 15, [['X']]], [2, 16, [['']]], [2, 17, [['X']]], [2, 18, [['']]], [2, 19, [[600 / 1440]]]], 'days, then the start; the end stays');
  // A quiz-section day stays where it is, and the reply has it; an editor of the sheet may save.
  m = mv('ed.archy@uw.edu', [mrow(3, 208, [TTHd, 630, 710], [MWd, 630, 710])]);
  assert.deepStrictEqual([m.ok, m.message, m.rows], [true, 'Saved to the ARCHY planning sheet: ARCHY 208 A now meets M/W 10:30 AM to 11:50 AM; quiz section F.', [{ days: ['X', '', 'X', '', 'Q'], start: 630, end: 710 }]], 'an editor; the Q stays');
  assert.deepStrictEqual(am().writes.slice(8), [[3, 14, [['X']]], [3, 15, [['']]], [3, 16, [['X']]], [3, 17, [['']]]], 'only the day cells that change');
  // A move that needs X where the row has Q is refused, with the row as the sheet has it.
  let shot = JSON.stringify(am().rows);
  m = mv('owner@uw.edu', [mrow(3, 208, [MWd, 630, 710], [['X', '', '', '', 'X'], 630, 710])]);
  assert.deepStrictEqual(m, reply(false, 'ARCHY 208 A has its quiz section (Q) on Friday on the planning sheet, so the planner cannot save its move. Nothing was saved.',
    [{ days: ['X', '', 'X', '', 'Q'], start: 630, end: 710 }]), 'X on a quiz day is refused');
  assert.strictEqual(JSON.stringify(am().rows), shot, 'and nothing is written');
  // Back to the tray: no days or times. A TBD row placed: a time format on cells that had none; TBD in the log.
  m = mv('owner@uw.edu', [mrow(2, 205, [TTHd, 600, 680], [NO, '', ''])]);
  assert.deepStrictEqual([m.message, m.rows], ['Saved to the ARCHY planning sheet: ARCHY 205 A now has no days or times.', [{ days: NO, start: null, end: null }]], 'back to the tray');
  m = mv('owner@uw.edu', [mrow(4, 300, [NO, null, null], [MWd, 630, 710])]);
  assert.deepStrictEqual(am().writes.slice(-6), [[4, 14, [['X']]], [4, 16, [['X']]], [4, 19, 'format h:mm am/pm'], [4, 19, [[630 / 1440]]], [4, 20, 'format h:mm am/pm'], [4, 20, [[710 / 1440]]]],
    'a time format first where the cell had none');
  assert.deepStrictEqual(logged2().slice(-1)[0].slice(5), ['no days, start TBD, end TBD', 'M/W 10:30 AM to 11:50 AM'], 'TBD in the log');
  assert.strictEqual(logged2().length, 5, 'one log row for each row written');
  // Undo of that move: the page asks for TBD where the sheet had it (c.tbd), and TBD goes back. A TBD cell the page
  // asks to leave blank stays TBD, since its minutes do not change.
  m = mv('owner@uw.edu', [mrow(4, 300, [MWd, 630, 710], [NO, ' tbd', 'TBD'])]);
  assert.deepStrictEqual([m.ok, m.message, m.rows, am().writes.slice(-4)], [true, 'Saved to the ARCHY planning sheet: ARCHY 300 A now has no days, start TBD, end TBD.',
    [{ days: NO, start: null, end: null }], [[4, 14, [['']]], [4, 16, [['']]], [4, 19, [['TBD']]], [4, 20, [['TBD']]]]], 'Undo puts TBD back');
  assert.deepStrictEqual(logged2().slice(-1)[0].slice(5), ['M/W 10:30 AM to 11:50 AM', 'no days, start TBD, end TBD'], 'and the log says so');
  const writesBefore = am().writes.length;
  m = mv('owner@uw.edu', [mrow(4, 300, [NO, null, null], [MWd, '', ''])]);
  assert.deepStrictEqual([m.ok, am().writes.slice(writesBefore), m.rows], [true, [[4, 14, [['X']]], [4, 16, [['X']]]], [{ days: MWd, start: null, end: null }]],
    'a TBD cell the page asks to leave blank stays TBD');
  // Days with no times, and times with no days, which the entry rules allow: so Undo can put such a row back.
  resetM();
  m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, 540, 590], [MWFd, '', ''])]);
  assert.deepStrictEqual([m.ok, m.message, am().writes], [true, 'Saved to the ARCHY planning sheet: ARCHY 205 A now meets M/W/F, no times.', [[2, 19, [['']]], [2, 20, [['']]]]], 'days with no times');
  m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, null, null], [NO, 540, 590])]);
  assert.strictEqual(m.message, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has no days, 9:00 AM to 9:50 AM.', 'times with no days');
  m = mv('owner@uw.edu', [mrow(2, 205, [NO, 540, 590], [NO, '', 590])]);
  assert.strictEqual(m.message, 'Saved to the ARCHY planning sheet: ARCHY 205 A now has no days, start blank, end 9:50 AM.', 'an end with no start');

  // Partners on two sheets go in one save; a lowercase x counts as X and is left alone when the day stays.
  resetM();
  const anthRow = (days, start, end, was) => ({ sheet: 'ANTH', tab: '2027-28', row: 2, days, start, end, expect: ex(469, was[0], was[1], was[2], { prefix: 'ANTH' }) });
  m = mv('owner@uw.edu', [mrow(5, 469, [MWd, 810, 890], [MWd, 930, 1010]), anthRow(MWd, 930, 1010, [MWd, 810, 890])]);
  assert.strictEqual(m.message, 'Saved to the ARCHY and ANTH planning sheets: ARCHY 469 A now meets M/W 3:30 PM to 4:50 PM; ANTH 469 A now meets M/W 3:30 PM to 4:50 PM.');
  assert.deepStrictEqual([an().writes.map(x => x[1]), an().rows[1][13]], [[19, 20], 'x'], 'the lowercase x stays');
  assert.deepStrictEqual(logged2().map(x => x[0] + ' ' + x[3]), ['ARCHY AU ARCHY 469 A', 'ANTH AU ANTH 469 A'], 'a log row for each');
  m = mv('owner@uw.edu', [mrow(5, 469, [MWd, 930, 1010], [TTHd, 930, 1010]), anthRow(TTHd, 930, 1010, [MWd, 930, 1010])]);
  assert.deepStrictEqual(an().writes.slice(2).map(x => [x[1], x[2][0][0]]), [[14, ''], [15, 'X'], [16, ''], [17, 'X']], 'x to blank, blank to X');
  // An editor of one sheet cannot save a partner on another: nothing is written on either.
  resetM();
  m = mv('ed.archy@uw.edu', [mrow(5, 469, [MWd, 810, 890], [MWd, 930, 1010]), anthRow(MWd, 930, 1010, [MWd, 810, 890])]);
  assert(!m.ok && /To change ANTH courses/.test(m.message) && !am().writes.length && !an().writes.length && !lockCalls.length, 'a partner on a sheet the editor may not change: ' + m.message);

  // Refusals before the lock: nothing written, a plain sentence.
  const good = () => mrow(2, 205, [MWFd, 540, 590], [MWFd, 630, 680]);
  const withExpect = more => { const x = good(); x.expect = Object.assign({}, x.expect, more); return x; };
  const tooMany = Array.from({ length: 41 }, (_, i) => mrow(2 + i, 205, [MWFd, 540, 590], [MWFd, 630, 680]));
  const moveRefusals = [
    ['', [good()], /cannot see which account/, 'a hidden email'],
    ['student@uw.edu', [good()], /view this plan but not change it\. To change ARCHY courses/, 'a viewer'],
    ['owner@uw.edu', undefined, /nothing to save/, 'no request'],
    ['owner@uw.edu', [], /nothing to save/, 'no rows'],
    ['owner@uw.edu', tooMany, /at most 40 rows/, '41 rows'],
    ['owner@uw.edu', [good(), good()], /one row twice/, 'one row twice'],
    ['owner@uw.edu', [Object.assign(good(), { sheet: ids.ARCHY })], /No planning sheet has that name/, 'a sheet ID'],
    ['owner@uw.edu', [Object.assign(good(), { tab: 'Settings' })], /tabs of the academic years/, 'another tab'],
    ['owner@uw.edu', [Object.assign(good(), { row: 1 })], /not a course row/, 'the headings'],
    ['owner@uw.edu', [Object.assign(good(), { row: '2' })], /not a course row/, 'a row as text'],
    ['owner@uw.edu', [Object.assign(good(), { days: ['X', '', 'X', ''] })], /sent days the planner cannot save/, 'four days'],
    ['owner@uw.edu', [Object.assign(good(), { days: ['X', '', 'X', '', null] })], /sent days the planner cannot save/, 'a day that is not text'],
    ['owner@uw.edu', [Object.assign(good(), { start: 419 })], /^A start or end time must be blank, TBD \(the end only when the start is TBD\), or from 7:00 AM to 10:00 PM/, 'a start before 7:00 AM'],
    ['owner@uw.edu', [Object.assign(good(), { end: 1321 })], /^A start or end time must be blank, TBD \(the end only when the start is TBD\), or from 7:00 AM to 10:00 PM/, 'an end after 10:00 PM'],
    ['owner@uw.edu', [Object.assign(good(), { end: 630 })], /^A start or end time must be blank, TBD \(the end only when the start is TBD\), or from 7:00 AM to 10:00 PM/, 'an end at the start'],
    ['owner@uw.edu', [Object.assign(good(), { start: 630.5 })], /^A start or end time must be blank, TBD \(the end only when the start is TBD\), or from 7:00 AM to 10:00 PM/, 'a start that is not whole minutes'],
    ['owner@uw.edu', [Object.assign(good(), { start: '630' })], /^A start or end time must be blank, TBD \(the end only when the start is TBD\), or from 7:00 AM to 10:00 PM/, 'a start as text'],
    ['owner@uw.edu', [Object.assign(good(), { end: 'TBD' })], /^A start or end time must be blank, TBD \(the end only when the start is TBD\)/, 'an end TBD beside a start time'],
    ['owner@uw.edu', [Object.assign(good(), { start: '', end: 'TBD' })], /^A start or end time must be blank, TBD \(the end only when the start is TBD\)/, 'an end TBD beside a blank start'],
    ['owner@uw.edu', [Object.assign(good(), { expect: null })], /did not say which course/, 'no expect'],
    ['owner@uw.edu', [withExpect({ days: 'MWF' })], /did not say which course/, 'expected days that are not five cells'],
    ['owner@uw.edu', [withExpect({ start: -1 })], /did not say which course/, 'an expected start that is not a time']
  ];
  resetM();
  moveRefusals.forEach(([who, rows, re, what]) => {
    const x = mv(who, rows);
    assert(x.ok === false && !x.conflict && !x.stale && !x.busy && x.rows === null && re.test(x.message), what + ': ' + x.message);
  });
  assert(!am().writes.length && !an().writes.length && !logRows.length && !lockCalls.length, 'the refusals wrote nothing and took no lock');

  // Under the lock, the rows are read again first. Another course: a reload is needed. Other days or times: they
  // come back, for every row sent. A row past the end or with no course: a reload.
  [[[withExpect({ number: '206' })], 'another course'], [[withExpect({ section: 'B' })], 'another section'],
    [[good(), mrow(5, 469, [MWd, 810, 890], [TTHd, 810, 890], { expect: ex(470, MWd, 810, 890) })], 'another course in the second row']
  ].forEach(([rows, what]) => {
    const x = mv('owner@uw.edu', rows);
    assert(!x.ok && x.conflict && !x.sameCourse && x.stale && x.rows === null && /where the planner read .*Nothing was saved\. Reload the page.*and this change\.$/.test(x.message), what + ': ' + x.message);
  });
  m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, 600, 650], [MWFd, 630, 680]), mrow(5, 469, [MWd, 810, 890], [TTHd, 810, 890])]);
  assert.deepStrictEqual(m, reply(false, 'The planning sheet\u2019s days and times for ARCHY 205 A changed since the planner read them: it now has M/W/F 9:00 AM to 9:50 AM. Nothing was saved. ' +
    'The planner now shows what the planning sheet has; make the move again if you still want it.', [{ days: MWFd, start: 540, end: 590 }, { days: MWd, start: 810, end: 890 }], { conflict: true, sameCourse: true }),
    'other times: the sheet\'s rows come back');
  m = mv('owner@uw.edu', [withExpect({ days: TTHd })]);
  assert(m.conflict && m.sameCourse && /it now has M\/W\/F 9:00 AM/.test(m.message), 'other days: ' + m.message);
  m = mv('owner@uw.edu', [withExpect({ end: 600 })]);
  assert(m.conflict && m.sameCourse && /it now has M\/W\/F 9:00 AM to 9:50 AM\./.test(m.message), 'another end time: ' + m.message);
  m = mv('owner@uw.edu', [mrow(20, 205, [MWFd, 540, 590], [MWFd, 630, 680])]);
  assert(!m.ok && m.stale && !m.conflict && /^Row 20 is past the end of the 2027-28 tab of the ARCHY planning sheet/.test(m.message), 'past the end: ' + m.message);
  m = mv('owner@uw.edu', [mrow(8, 205, [MWFd, 540, 590], [MWFd, 630, 680])]);
  assert(!m.ok && m.stale && /^Row 8 of the 2027-28 tab of the ARCHY planning sheet is not a course row/.test(m.message), 'not a course row: ' + m.message);
  // Cells the planner will not write over: a formula in a day that changes, a time typed as text.
  m = mv('owner@uw.edu', [mrow(7, 361, [MWd, 570, 620], [TTHd, 570, 620])]);
  assert.deepStrictEqual([m.ok, m.stale, m.message, m.rows], [false, false, 'ARCHY 361 A has a formula in its Monday cell on the planning sheet, so the planner cannot save its move. Nothing was saved.',
    [{ days: MWd, start: 570, end: 620 }]], 'a formula');
  m = mv('owner@uw.edu', [mrow(6, 482, [MWd, null, null], [MWd, 570, 650])]);
  assert.strictEqual(m.message, 'ARCHY 482 A has "9:30" in its start time cell on the planning sheet, so the planner cannot save its move. Nothing was saved.', 'a time typed as text');
  assert(!am().writes.length && !logRows.length, 'no conflict or refusal under the lock wrote anything');
  m = mv('owner@uw.edu', [mrow(7, 361, [MWd, 570, 620], [MWd, 600, 650])]);
  assert(m.ok && am().writes.every(x => x[1] > 14), 'a move in time leaves the formula alone');
  m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, 540, 590], [MWFd, 540, 590])]);
  assert.deepStrictEqual([m.ok, m.message, m.rows, am().writes.length, logged2().length], [true, 'Nothing to save: the planning sheet already has these days and times.', [{ days: MWFd, start: 540, end: 590 }], 2, 1],
    'nothing to change: nothing written or logged');
  lockFree = false;
  m = mv('owner@uw.edu', [good()]);
  assert(!m.ok && m.busy && !m.stale && /Another change is being saved/.test(m.message) && am().writes.length === 2, 'a busy lock');
  lockFree = true;

  // A write that does not read back as asked, or that fails, is put back: the times from their Date values, the start
  // before the end.
  resetM();
  let twisted = false;
  am().twist = x => { if (typeof x === 'number' && !twisted) { twisted = true; return x + 1 / 1440; } return x; };
  logged.length = 0;
  m = mv('owner@uw.edu', [good()]);
  assert.deepStrictEqual(m, reply(false, 'The move could not be saved, so the planning sheet was left as it was. The script owner can see why in the script\u2019s executions log.',
    [{ days: MWFd, start: 540, end: 590 }]), 'a start that reads back a minute off');
  assert.deepStrictEqual(am().writes, [[2, 19, [[630 / 1440]]], [2, 20, [[680 / 1440]]], [2, 19, [[540 / 1440]]], [2, 20, [[590 / 1440]]]], 'put back as it was');
  assert(logged.some(x => /reads back as M\/W\/F 10:31 AM to 11:20 AM/.test(x)) && !logRows.length, 'the reason is logged; nothing goes on Planner changes');
  // TBD that reads back as other text is put back too, though its minutes (none) are as asked.
  resetM();
  am().twist = x => x === 'TBD' ? 'TBA' : x;
  m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, 540, 590], [NO, 'TBD', ''])]);
  assert.deepStrictEqual([m.ok, m.rows, am().writes.slice(-5)], [false, [{ days: MWFd, start: 540, end: 590 }],
    [[2, 14, [['X']]], [2, 16, [['X']]], [2, 18, [['X']]], [2, 19, [[540 / 1440]]], [2, 20, [[590 / 1440]]]]], 'TBD that reads back as TBA is put back');
  delete am().twist;
  let once = true;
  am().failWhen = (row, col) => col === 20 && once && !(once = false);
  logged.length = 0;
  m = mv('owner@uw.edu', [good()]);
  assert(!m.ok && !m.stale && /left as it was/.test(m.message) && !JSON.stringify(m).includes('secret-detail') && logged.some(x => /secret-detail/.test(x)), 'a write that fails: ' + m.message);
  assert.deepStrictEqual(plain(S('plannerRowSlot_')(am().rows[1], am().rows[1].map(shownOf))), { days: MWFd, start: 540, end: 590, startText: String(540 / 1440), endText: String(590 / 1440) }, 'the row is as it was');
  am().failWhen = (row, col) => col === 20;
  m = mv('owner@uw.edu', [good()]);
  assert.deepStrictEqual([m.ok, m.stale, m.message], [false, true, 'The move could not be saved, and the planner could not put every cell back as it was. Check the days and times in row 2 of the 2027-28 tab of the ARCHY planning sheet (ARCHY 205 A): ' +
    'they should be M/W/F 9:00 AM to 9:50 AM. The script owner can see why in the script\u2019s executions log. Reload the page to read the planning sheet again. A reload loses Undo, Redo, the list of removed courses and this change.'],
    'a cell that cannot be put back: the row is named, and a reload is needed');
  assert.deepStrictEqual(lockCalls.slice(-2), ['try 10000', 'release'], 'the lock is released');
  delete am().failWhen;
  // A failure while reading the rows: a plain sentence; Google's text only in the log; nothing written.
  resetM();
  const keepApp = ctx.SpreadsheetApp;
  ctx.SpreadsheetApp = Object.assign({}, keepApp, { openById: id => { if (id === ids.ANTH) throw new Error('Exception: secret-detail ' + ids.ANTH); return keepApp.openById(id); } });
  logged.length = 0;
  m = mv('owner@uw.edu', [mrow(5, 469, [MWd, 810, 890], [MWd, 930, 1010]), anthRow(MWd, 930, 1010, [MWd, 810, 890])]);
  assert.deepStrictEqual([m.ok, m.stale, m.message], [false, false, 'The move could not be saved. The script owner can see why in the script\u2019s executions log.'], 'a failure while reading');
  assert(!JSON.stringify(m).includes('secret-detail') && logged.some(x => /secret-detail/.test(x)) && !am().writes.length && lockCalls[lockCalls.length - 1] === 'release',
    'Google\'s text goes only to the log; nothing is written; the lock is released');
  ctx.SpreadsheetApp = keepApp;
  // The log fails after a save.
  resetM();
  mv('owner@uw.edu', [good()]);
  logTab.fail = true;
  m = mv('owner@uw.edu', [mrow(2, 205, [MWFd, 630, 680], [MWFd, 690, 740])]);
  assert(m.ok && /now meets M\/W\/F 11:30 AM to 12:20 PM\. It was not recorded on the Planner changes tab/.test(m.message), 'a save the log missed is said: ' + m.message);
  assert.deepStrictEqual([S('plannerSlotText_')({ days: ['X', '', 'X', '', 'Q'], start: 540, end: 590 }), S('plannerSlotText_')({ days: NO, start: 540, end: 590 }),
    S('plannerSlotText_')({ days: MWd, start: null, end: null, startText: '', endText: '' }), S('plannerSlotText_')({ days: ['Y', '', '', '', ''], start: null, end: null, startText: '', endText: '' })],
    ['M/W 9:00 AM to 9:50 AM; quiz section F', 'no days, 9:00 AM to 9:50 AM', 'M/W, no times', 'no days or times; "Y" on M'], 'slots in words');
  assert.deepStrictEqual([0, 59, 720, 779, 1320].map(x => S('plannerClock_')(x)), ['12:00 AM', '12:59 AM', '12:00 PM', '12:59 PM', '10:00 PM'], 'a 12-hour clock');
  // savePlannerRow (step 6, third part): a removed section's row cleared from column B, its cells kept in the script
  // properties so Put back can write them again; a new course written after the tab's last course row.
  const keepProps = ctx.PropertiesService;
  let props = {}, propsFail = false;
  ctx.PropertiesService = { getScriptProperties: () => ({
    getProperty: k => Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null,
    setProperty: (k, v) => { if (propsFail) throw new Error('Exception: secret-detail ' + ids.ARCHY); props[k] = String(v); },
    deleteProperty: k => { delete props[k]; },
    getProperties: () => Object.assign({}, props) }) };
  const rss = Object.assign({}, wss, { getSheetByName: n => n === 'Ref_GenEd'
    ? tabOf([['Course ID', 'Gen Ed', 'W', 'Description', 'Title'], ['ARCHY 205', 'SSc', '', '', 'Introduction to Archaeology'], ['ARCHY  317', '', '', '', ' Archaeology of Food ']])
    : wss.getSheetByName(n) });
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => rss, openById: id => ({ getSheetByName: n => (mfiles[id] || {})[n] || null }), flush: () => {} };
  // Year, Course # and Credits as text, as on the live sheets; Year and Course # of row 2 formatted as plain text. Row 2
  // has a sort key in A; the other rows have none, as if the formula in A1 left them blank.
  const rhead = planHeads.concat(['Course Notes']);
  const rrow = (q, y, n, more, note) => course(q, y, 'ARCHY', n, Object.assign({ G: '5' }, more)).concat([note || '']);
  const rrows = () => [rhead.slice(),
    rrow('AU', '2027', '205', { A: 1, N: 'X', P: 'X', R: 'X', S: tm(9, 0), T: tm(9, 50), U: 'DEN 201' }, 'Field trip'),   // 2
    rrow('AU', '2027', '208', { O: 'X', Q: 'X', S: tm(10, 30), T: tm(11, 50) }),                                          // 3
    rrow('WI', '2028', '300', { S: 'TBD' }),                                                                               // 4: start TBD
    rrow('SP', '2028', '361', { N: 'X', P: 'X', S: tm(9, 30), T: tm(10, 20) })];                                           // 5: a formula in Course Notes
  const resetR = (rows, more) => {
    resetM();
    mfiles[ids.ARCHY]['2027-28'] = Object.assign(wtab(rows || rrows()), { parse: true }, more);
    if (!rows) { Object.assign(am().formats, { '2,3': '@', '2,5': '@' }); Object.assign(am().formulas, { '5,23': '=UPPER("x")' }); }
    props = {}; propsFail = false; logged.length = 0;
  };
  const rs = (who, request) => { asUser(who, 'owner@uw.edu'); const x = S('savePlannerRow')(request); walk(x, 'row reply'); return plain(x); };
  const KEY = (n, c) => 'plannerCleared|ARCHY|2027-28|' + n + '|' + (c || 'AU|ARCHY|205|A');
  const clr = (row, n, was, more) => Object.assign({ kind: 'clear', sheet: 'ARCHY', tab: '2027-28', row, expect: ex(n, was[0], was[1], was[2]) }, more);
  const rst = (row, n, more) => Object.assign({ kind: 'restore', sheet: 'ARCHY', tab: '2027-28', row, expect: { quarter: 'AU', prefix: 'ARCHY', number: String(n), section: 'A' } }, more);
  const addq = more => Object.assign({ kind: 'add', sheet: 'ARCHY', tab: '2027-28', quarter: 'SP', number: '317', section: 'A', days: MWd, start: 'TBD', end: '' }, more);
  const rreply = (ok, message, row, more) => Object.assign({ ok, conflict: false, sameCourse: ok, stale: false, busy: false, message, row }, more);
  const kinds = row => row.map(x => x && typeof x.getTime === 'function' ? 'date' : typeof x);
  const left = 'The change could not be saved, so the planning sheet was left as it was. The script owner can see why in the script’s executions log.';
  const notBack = n => 'The change could not be saved, and the planner could not put row ' + n + ' of the 2027-28 tab of the ARCHY planning sheet back as it was. Check that row. ' +
    'The script owner can see why in the script’s executions log. Reload the page to read the planning sheet again. A reload loses Undo, Redo, the list of removed courses and this change.';
  const row205 = 'Quarter: AU; Year: 2027; Prefix: ARCHY; Course #: 205; Section: A; Credits: 5; Title: Title; Instructor: TBA; Enrollment: 40; Mon: X; Wed: X; Fri: X; ' +
    'Time start: 12/30/1899; Time end: 12/30/1899; Assigned Room: DEN 201; Course Notes: Field trip';

  // Remove: the row's cells from column B are kept, then cleared in one call; column A (the sort key) is not written.
  resetR();
  const was2 = plain(am().rows[1]), kinds2 = kinds(am().rows[1]);
  props['plannerCleared|ANTH|2027-28|9'] = JSON.stringify({ at: Date.now() - 91 * 86400000 });
  props['plannerCleared|ANTH|2027-28|8'] = JSON.stringify({ at: Date.now() - 1000, values: [], shown: ['x'.repeat(399900)] });
  let x = rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  assert.deepStrictEqual(x, rreply(true, 'Removed from the ARCHY planning sheet: ARCHY 205 A, row 2 of the 2027-28 tab, is now a blank row.', { row: 2, days: NO, start: null, end: null }), 'a removal');
  assert.deepStrictEqual([am().writes, am().rows[1][0], am().rows[1].slice(1).every(v => v === '')], [[[2, 2, 'clear 1x22']], 1, true], 'B to W cleared in one call; A stays');
  let kept = JSON.parse(props[KEY(2)]);
  assert.deepStrictEqual(kept.heads, rhead.slice(1), 'with the headings from B');
  const fmt2 = rhead.slice(1).map((h, k) => ({ 3: '@', 5: '@', 19: 'h:mm:ss am/pm', 20: 'h:mm:ss am/pm' })[k + 2] || 'General');
  assert.deepStrictEqual(kept.formats, fmt2, 'and the number formats from B');
  assert.deepStrictEqual([Object.keys(props).length, kept.by, kept.values.slice(0, 7), kept.values[17], kept.shown[17], kept.values[21], typeof kept.at],
    [1, 'owner@uw.edu', ['AU', '2027', 'ARCHY', '205', 'A', '5', 'Title'], { d: tm(9, 0).getTime() }, '12/30/1899', 'Field trip', 'number'], 'the cells are kept, a time as its milliseconds; a row kept 91 days ago is gone, and one so long that this row would not fit');
  assert.deepStrictEqual(logged2(), [['ARCHY', '2027-28', 2, 'AU ARCHY 205 A', 'Row removed', row205, 'blank row']], 'logged with the row in words');
  assert.deepStrictEqual(lockCalls, ['try 10000', 'release'], 'under the script lock');
  // Put back to the same row, still blank: each kept cell written; text Sheets reads as a number ("5" in a General
  // cell) is written again after an apostrophe; text in a plain-text cell stays as written.
  x = rs('owner@uw.edu', rst(2, 205));
  assert.deepStrictEqual(x, rreply(true, 'Put back on the ARCHY planning sheet: ARCHY 205 A, in row 2 of the 2027-28 tab.', { row: 2, days: MWFd, start: 540, end: 590 }), 'Put back');
  assert.deepStrictEqual([plain(am().rows[1]), kinds(am().rows[1])], [was2, kinds2], 'the row is as it was, each cell of the same type');
  assert.deepStrictEqual(am().writes[1], [2, 2, 'formats 1x22'], 'the kept number formats first');
  assert.deepStrictEqual(am().writes.slice(2).map(w => w[1]), [2, 3, 4, 5, 6, 7, 8, 9, 13, 14, 16, 18, 19, 20, 21, 23, 7], 'then the filled cells in column order, then Credits again');
  assert.deepStrictEqual(am().writes.slice(-1), [[2, 7, [["'5"]]]], 'after an apostrophe');
  const timeWrites = () => am().writes.filter(w => w[1] === 19 || w[1] === 20).map(w => w[2]);
  assert.deepStrictEqual(timeWrites(), [[[540 / 1440]], [[590 / 1440]]], 'the times as fractions of a day, as a move writes them');
  assert.deepStrictEqual([props, logged2()[1]], [{}, ['ARCHY', '2027-28', 2, 'AU ARCHY 205 A', 'Row put back', 'blank row', row205]], 'the kept cells are deleted; logged');
  // No kept cells: refused. Kept cells that name another course: refused.
  x = rs('owner@uw.edu', rst(2, 205));
  assert.deepStrictEqual(x, rreply(false, 'The planner no longer has the cells of ARCHY 205 A, so it cannot put it back. Nothing was saved. The Planner changes tab lists what the row had.', null), 'no kept cells');
  props[KEY(3)] = JSON.stringify({ at: 1, heads: [], values: [], shown: ['AU', '2027', 'ARCHY', '208', 'A'] });
  x = rs('owner@uw.edu', rst(3, 205));
  assert.strictEqual(x.message, 'The cells the planner kept for row 3 of the 2027-28 tab of the ARCHY planning sheet are for AU ARCHY 208 A, so it cannot put ARCHY 205 A back. Nothing was saved.', 'kept cells for another course');
  props[KEY(3)] = '{"at":1,"heads":[],"shown":[]}';
  assert(/no longer has the cells of ARCHY 205 A/.test(rs('owner@uw.edu', rst(3, 205)).message), 'kept cells with no values');
  props[KEY(3)] = '{"at":1,"values":[],"shown":[]}';
  assert(/no longer has the cells of ARCHY 205 A/.test(rs('owner@uw.edu', rst(3, 205)).message), 'kept cells with no headings');
  props[KEY(3)] = '{';
  assert(/no longer has the cells of ARCHY 205 A/.test(rs('owner@uw.edu', rst(3, 205)).message), 'kept cells that are not JSON');
  assert.strictEqual(am().writes.length, 19, 'the refusals wrote nothing');

  // The last course row removed, a new course added in its place and then removed, then the first put back: each
  // removal keeps its own cells.
  resetR();
  delete am().formulas['5,23'];
  const wasLast = plain(am().rows[4]);
  const sp361 = { expect: ex(361, MWd, 570, 620, { quarter: 'SP' }) };
  assert(rs('owner@uw.edu', clr(5, 361, [MWd, 570, 620], sp361)).ok, 'the last course row removed');
  assert.strictEqual(rs('owner@uw.edu', addq()).row.row, 5, 'a new course takes its row');
  assert(rs('owner@uw.edu', clr(5, 317, [MWd, null, null], { expect: ex(317, MWd, null, null, { quarter: 'SP' }) })).ok, 'and is removed');
  assert.deepStrictEqual(Object.keys(props), [KEY(5, 'SP|ARCHY|361|A'), KEY(5, 'SP|ARCHY|317|A')], 'both rows are kept');
  x = rs('owner@uw.edu', Object.assign(rst(5, 361), { expect: { quarter: 'SP', prefix: 'ARCHY', number: '361', section: 'A' } }));
  assert.deepStrictEqual([x.ok, x.message, plain(am().rows[4]), Object.keys(props)], [true, 'Put back on the ARCHY planning sheet: ARCHY 361 A, in row 5 of the 2027-28 tab.', wasLast,
    [KEY(5, 'SP|ARCHY|317|A')]], 'the first course is put back; the new course\'s cells are still kept');
  // A date in another column goes back as a date.
  resetR();
  const sept = new Date(2027, 8, 1);
  am().rows[2][22] = sept;
  assert(rs('owner@uw.edu', clr(3, 208, [TTHd, 630, 710])).ok && rs('owner@uw.edu', rst(3, 208)).ok, 'a row with a date in Course Notes, removed and put back');
  assert.deepStrictEqual([kinds(am().rows[2])[22], am().rows[2][22].getTime(), am().writes.filter(w => w[1] === 23).map(w => w[2])], ['date', sept.getTime(), [[[sept.toISOString()]]]],
    'the date written as a date (writes are recorded as JSON)');
  // Put back when a column was added, deleted or renamed since the removal: refused, the cells still kept.
  resetR();
  rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  am().rows[0][12] = 'Seats';
  x = rs('owner@uw.edu', rst(2, 205));
  assert.deepStrictEqual([x, am().writes.length, Object.keys(props)], [rreply(false, 'The columns of the 2027-28 tab of the ARCHY planning sheet have changed since ARCHY 205 A was removed (column M was "Enrollment" and is now "Seats"), ' +
    'so the planner cannot put it back. Nothing was saved. The Planner changes tab lists what the row had.', null), 1, [KEY(2)]], 'a column renamed');
  am().rows[0][12] = 'Enrollment';
  am().rows.forEach(r => r.pop());
  assert(/column W was "Course Notes" and is now ""/.test(rs('owner@uw.edu', rst(2, 205)).message), 'a column deleted');
  am().rows.forEach((r, i) => r.push(i ? '' : 'Course Notes', i ? '' : 'Room Notes'));
  am().rows[0][12] = ' Enrollment ';
  assert(rs('owner@uw.edu', rst(2, 205)).ok, 'a column added after the last, and spaces around a heading: put back');
  // Put back when the row is no longer blank: after the tab's last filled row, with the old row's formats.
  resetR();
  rs('ed.archy@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  am().rows[1] = rrow('AU', '2027', '210', { A: 1 });
  x = rs('ed.archy@uw.edu', rst(2, 205));
  assert.deepStrictEqual([x.ok, x.message, x.row], [true, 'Put back on the ARCHY planning sheet: ARCHY 205 A, in row 6 of the 2027-28 tab, since row 2 is no longer blank.', { row: 6, days: MWFd, start: 540, end: 590 }], 'put back at the end');
  assert.deepStrictEqual([am().writes[1], am().formats['6,3'], am().writes.filter(w => w[1] === 7).length], [[2, 2, 'copy formats to 6'], '@', 2], 'the old row\'s formats first');
  assert.deepStrictEqual([plain(am().rows[5].slice(1)), kinds(am().rows[5]).slice(1)], [was2.slice(1), kinds2.slice(1)], 'the cells from B, of the same types');
  assert.deepStrictEqual(logged2()[1].slice(0, 6), ['ARCHY', '2027-28', 6, 'AU ARCHY 205 A', 'Row put back', 'blank row (it was row 2)'], 'logged with the old row; by the editor');
  assert.strictEqual(logRows[2][1], 'ed.archy@uw.edu');
  // The course now in the old row has other number formats (here a start cell with no time format, as a new course
  // gets from a last course row with no times; seen live on 14 December 2026): the kept formats are set after the
  // copy and before any value, so the times read back as times.
  resetR();
  rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  am().rows[1] = rrow('AU', '2027', '210', { A: 1 });
  am().formats['2,19'] = 'General';
  x = rs('owner@uw.edu', rst(2, 205));
  assert.deepStrictEqual([x.ok, x.row, am().writes.slice(1, 4).map(w => w.slice(0, 3)), am().formats['6,19'], kinds(am().rows[5])[18]],
    [true, { row: 6, days: MWFd, start: 540, end: 590 }, [[2, 2, 'copy formats to 6'], [6, 2, 'formats 1x22'], [6, 2, [['AU']]]], 'h:mm:ss am/pm', 'date'],
    'the old row\'s formatting, then the kept number formats, then the cells');
  // Cells kept without number formats (before they were kept), or with one that is not text: the formats copied from
  // the old row are left as they are.
  [f => { delete f.formats; }, f => { f.formats[3] = null; }, f => { f.formats = 'General'; }, f => { f.formats = []; }].forEach((change, i) => {
    resetR();
    rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
    const f = JSON.parse(props[KEY(2)]);
    change(f);
    props[KEY(2)] = JSON.stringify(f);
    x = rs('owner@uw.edu', rst(2, 205));
    assert.deepStrictEqual([x.ok, am().writes.filter(w => /^formats/.test(w[2])).length], [true, 0], 'kept cells with no usable formats (' + i + '): put back without setting them');
  });
  // Formats that cannot be set: the change is undone; the cells are still kept.
  resetR();
  rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  am().failFormats = true;
  x = rs('owner@uw.edu', rst(2, 205));
  assert.deepStrictEqual([x, Object.keys(props), am().rows[1].slice(1).every(v => v === '')], [rreply(false, left, null), [KEY(2)], true], 'formats that cannot be set: undone, the cells still kept');
  delete am().failFormats;
  // A row with a formula is not blank, though it shows nothing.
  resetR();
  rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  am().formulas['2,10'] = '=""';
  assert.strictEqual(rs('owner@uw.edu', rst(2, 205)).row.row, 6, 'a formula in the cleared row: put back at the end');
  // The last row, once cleared, is past the tab's last filled row: it is put back where it was.
  resetR();
  delete am().formulas['5,23'];
  const was5 = plain(am().rows[4]);
  assert(rs('owner@uw.edu', clr(5, 361, [MWd, 570, 620], { expect: ex(361, MWd, 570, 620, { quarter: 'SP' }) })).ok && am().getLastRow() === 4, 'the last row removed');
  x = rs('owner@uw.edu', Object.assign(rst(5, 361), { expect: { quarter: 'SP', prefix: 'ARCHY', number: '361', section: 'A' } }));
  assert.deepStrictEqual([x.ok, x.row.row, plain(am().rows[4])], [true, 5, was5], 'and put back in its row');
  // A row with start TBD: the page reads its start as none; Put back writes TBD again.
  resetR();
  x = rs('owner@uw.edu', clr(4, 300, [NO, null, null], { expect: ex(300, NO, null, null, { quarter: 'WI' }) }));
  assert(x.ok, 'start TBD: ' + x.message);
  x = rs('owner@uw.edu', Object.assign(rst(4, 300), { expect: { quarter: 'WI', prefix: 'ARCHY', number: '300', section: 'A' } }));
  assert.deepStrictEqual([x.ok, am().rows[3][18]], [true, 'TBD'], 'TBD put back');
  // Text that starts with = is put back as text, not a formula; a formula in column A is not the planner's to refuse.
  resetR();
  am().rows[2][22] = '=not a formula';
  am().formulas['3,1'] = '=ROW()';
  assert(rs('owner@uw.edu', clr(3, 208, [TTHd, 630, 710])).ok, 'a formula in A');
  x = rs('owner@uw.edu', rst(3, 208));
  assert.deepStrictEqual([x.ok, am().rows[2][22], am().formulas['3,23'], am().writes.filter(w => w[1] === 23)], [true, '=not a formula', undefined, [[3, 23, [["'=not a formula"]]]]], 'text that starts with =');
  // A clear that leaves a cell: the row is written again.
  resetR();
  am().clearSkips = [9];
  x = rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  assert.deepStrictEqual([x, plain(am().rows[1]), props], [rreply(false, left, null), was2, {}], 'a cell left after the clear');
  assert(logged.some(m => /ARCHY 205 A was not blank after clearing/.test(m)), 'logged');
  // A tab on the layout before # Readers.
  resetR([oldLayout[0].concat(['Course Notes']), rrow('AU', '2027', '205', {}).slice(0, 11).concat(rrow('AU', '2027', '205', {}).slice(12))]);
  x = rs('owner@uw.edu', addq());
  assert.deepStrictEqual([x.message, am().writes.length], ['ARCHY 2027-28: column L is not # Readers. Run Admin Tools > Add # Readers column first. Nothing was saved.', 0], 'the old layout');

  // Refusals under the lock: another course, other days or times, a formula, a row past the end or with no course, a
  // row too long to keep. Nothing is written or kept.
  resetR(rrows().concat([r({ B: 'AU', C: '2027' }).concat(['']), rrow('AU', '2027', '209', { A: 1 }, 'n'.repeat(4000))]));
  Object.assign(am().formulas, { '5,23': '=UPPER("x")' });
  [[clr(3, 209, [TTHd, 630, 710]), { conflict: true, stale: true }, /^Row 3 of the 2027-28 tab of the ARCHY planning sheet now has AU ARCHY 208 A, where the planner read AU ARCHY 209 A: rows have been added or deleted since\. Nothing was saved\. Reload the page/, 'another course'],
    [clr(3, 208, [TTHd, 630, 710], { expect: ex(208, TTHd, 630, 710, { section: 'B' }) }), { conflict: true, stale: true }, /now has AU ARCHY 208 A, where the planner read AU ARCHY 208 B/, 'another section'],
    [clr(40, 208, [TTHd, 630, 710]), { stale: true }, /^Row 40 is past the end of the 2027-28 tab of the ARCHY planning sheet, so rows have been deleted since the planner read it\. Nothing was saved\. Reload/, 'past the end'],
    [clr(6, 208, [TTHd, 630, 710]), { stale: true }, /^Row 6 of the 2027-28 tab of the ARCHY planning sheet is not a course row, so nothing was saved\. Reload/, 'no course'],
    [clr(5, 361, [MWd, 570, 620], { expect: ex(361, MWd, 570, 620, { quarter: 'SP' }) }), {}, /^ARCHY 361 A has a formula in its Course Notes cell on the planning sheet, so the planner cannot remove it\. Nothing was saved\.$/, 'a formula'],
    [clr(7, 209, [NO, null, null]), {}, /^ARCHY 209 A’s row has more text than the planner can keep for Put back, so it was not removed\. Nothing was saved\.$/, 'too long to keep']
  ].forEach(([request, more, re, what]) => {
    x = rs('owner@uw.edu', request);
    assert(!x.ok && !x.busy && x.row === null && x.conflict === !!more.conflict && x.stale === !!more.stale && re.test(x.message), what + ': ' + x.message);
  });
  [[TTHd, 630, 680], [MWd, 630, 710], [['X', 'X', '', 'X', ''], 630, 710], [TTHd, null, 710]].forEach(was => {
    x = rs('owner@uw.edu', clr(3, 208, was));
    assert.deepStrictEqual(x, rreply(false, 'The planning sheet’s days and times for ARCHY 208 A changed since the planner read them: it now has T/Th 10:30 AM to 11:50 AM. Nothing was removed. ' +
      'The planner shows it again as the planning sheet has it; remove it again if you still want to.', { row: 3, days: TTHd, start: 630, end: 710 }, { conflict: true, sameCourse: true }), 'other days or times: ' + JSON.stringify(was));
  });
  assert(rs('owner@uw.edu', clr(3, 208, [['', 'x', '', 'X', ''], 630, 710])).ok, 'a lowercase x counts as X');
  assert.deepStrictEqual([am().writes.length, Object.keys(props), logged2().length], [1, [KEY(3, 'AU|ARCHY|208|A')], 1], 'only that removal wrote or kept anything');
  // Before the lock: nothing written, no lock taken.
  resetR();
  const rowRefusals = [
    ['owner@uw.edu', undefined, /^The page asked for a change the planner cannot make/, 'no request'],
    ['owner@uw.edu', { kind: 'move' }, /^The page asked for a change the planner cannot make/, 'another kind'],
    ['', clr(2, 205, [MWFd, 540, 590]), /cannot see which account/, 'a hidden email'],
    ['student@uw.edu', clr(2, 205, [MWFd, 540, 590]), /view this plan but not change it\. To change ARCHY courses/, 'a viewer'],
    ['ed.archy@uw.edu', addq({ sheet: 'ANTH' }), /view this plan but not change it\. To change ANTH courses/, 'an editor of another sheet'],
    ['owner@uw.edu', clr(2, 205, [MWFd, 540, 590], { sheet: ids.ARCHY }), /No planning sheet has that name/, 'a sheet ID'],
    ['owner@uw.edu', addq({ tab: 'Settings' }), /tabs of the academic years/, 'another tab'],
    ['owner@uw.edu', clr(1, 205, [MWFd, 540, 590]), /^That is not a course row/, 'the headings'],
    ['owner@uw.edu', clr('2', 205, [MWFd, 540, 590]), /^That is not a course row/, 'a row as text'],
    ['owner@uw.edu', rst(2.5, 205), /^That is not a course row/, 'a row that is not whole'],
    ['owner@uw.edu', clr(2, 205, [MWFd, 540, 590], { expect: null }), /did not say which course/, 'no expect'],
    ['owner@uw.edu', rst(2, 205, { expect: { quarter: 'AU', prefix: 'ARCHY', number: '205' } }), /did not say which course/, 'no section'],
    ['owner@uw.edu', clr(2, 205, [MWFd, 540, 590], { expect: { quarter: 'AU', prefix: 'ARCHY', number: '205', section: 'A' } }), /did not say which course/, 'a removal with no days'],
    ['owner@uw.edu', clr(2, 205, [MWFd, -1, 590]), /did not say which course/, 'an expected start that is not a time'],
    ['owner@uw.edu', clr(2, 205, [MWFd, 540, '590']), /did not say which course/, 'an expected end as text'],
    ['owner@uw.edu', addq({ quarter: 'SU' }), /quarter of AU, WI or SP/, 'summer'],
    ['owner@uw.edu', addq({ number: '31' }), /three-digit course number/, 'two digits'],
    ['owner@uw.edu', addq({ number: '3xx' }), /three-digit course number/, 'a number with letters'],
    ['owner@uw.edu', addq({ section: 'a' }), /section must be blank or one or two capital letters/, 'a lowercase section'],
    ['owner@uw.edu', addq({ section: 'ABC' }), /section must be blank or one or two capital letters/, 'three letters'],
    ['owner@uw.edu', addq({ section: null }), /section must be blank or one or two capital letters/, 'no section'],
    ['owner@uw.edu', addq({ days: ['X', '', 'X', ''] }), /sent days the planner cannot save/, 'four days'],
    ['owner@uw.edu', addq({ start: 419, end: 500 }), /^A start or end time must be blank, or TBD for a start not known yet, or from 7:00 AM to 10:00 PM/, 'a start before 7:00 AM'],
    ['owner@uw.edu', addq({ start: 600, end: 1321 }), /^A start or end time must be blank/, 'an end after 10:00 PM'],
    ['owner@uw.edu', addq({ start: 600, end: 600 }), /^A start or end time must be blank/, 'an end at the start'],
    ['owner@uw.edu', addq({ start: 600, end: '' }), /^A start or end time must be blank/, 'a start with no end'],
    ['owner@uw.edu', addq({ start: 'TBD', end: 600 }), /^A start or end time must be blank/, 'an end beside a TBD start'],
    ['owner@uw.edu', addq({ start: '600', end: 680 }), /^A start or end time must be blank/, 'a start as text'],
    ['owner@uw.edu', addq({ number: '999' }), /^ARCHY 999 is not on the forecast’s catalog list \(the Ref_GenEd tab\), so the planner cannot add it\. Nothing was saved\.$/, 'a course not in the catalog']
  ];
  rowRefusals.forEach(([who, request, re, what]) => {
    x = rs(who, request);
    assert(x.ok === false && !x.conflict && !x.stale && !x.busy && x.row === null && re.test(x.message), what + ': ' + x.message);
  });
  assert(!am().writes.length && !Object.keys(props).length && !logRows.length && !lockCalls.length, 'the refusals wrote nothing and took no lock');

  // Add: after the last course row, with its formats; Year and Course # as text, as the tab has them; the title from
  // Ref_GenEd; TBA as the instructor; X on the days; TBD for a start not known yet.
  resetR();
  am().formats['5,7'] = '0';
  x = rs('owner@uw.edu', addq());
  assert.deepStrictEqual(x, rreply(true, 'Added to the ARCHY planning sheet: SP ARCHY 317 A, in row 6 of the 2027-28 tab, with M/W, start TBD, end blank.', { row: 6, days: MWd, start: null, end: null }), 'a new course');
  assert.deepStrictEqual(am().writes, [[5, 2, 'copy formats to 6'], [6, 2, [['SP']]], [6, 3, 'format @'], [6, 3, [['2028']]], [6, 4, [['ARCHY']]], [6, 5, 'format @'], [6, 5, [['317']]], [6, 6, [['A']]],
    [6, 8, [['Archaeology of Food']]], [6, 9, [['TBA']]], [6, 14, [['X']]], [6, 16, [['X']]], [6, 19, [['TBD']]]], 'the cells written');
  assert.deepStrictEqual([am().formats['6,7'], am().rows[5][0], kinds(am().rows[5]).slice(2, 5)], ['0', '', ['string', 'string', 'string']], 'formats copied; A not written; text kept');
  assert.deepStrictEqual(logged2(), [['ARCHY', '2027-28', 6, 'SP ARCHY 317 A', 'Row added', 'blank row', 'Quarter: SP; Year: 2028; Prefix: ARCHY; Course #: 317; Section: A; Title: Archaeology of Food; Instructor: TBA; Mon: X; Wed: X; Time start: TBD']], 'logged');
  // Times, in AU (the first year of the tab), as fractions of a day; another section of a course the tab has.
  x = rs('owner@uw.edu', addq({ quarter: 'AU', number: '205', section: 'B', days: TTHd, start: 600, end: 680 }));
  assert.deepStrictEqual([x.message, x.row], ['Added to the ARCHY planning sheet: AU ARCHY 205 B, in row 7 of the 2027-28 tab, with T/Th 10:00 AM to 11:20 AM.', { row: 7, days: TTHd, start: 600, end: 680 }], 'times');
  assert.deepStrictEqual([am().rows[6][2], am().rows[6][7], am().writes.slice(-2)], ['2027', 'Introduction to Archaeology', [[7, 19, [[600 / 1440]]], [7, 20, [[680 / 1440]]]]], 'the year from the tab; the start, then the end');
  assert.deepStrictEqual(rs('owner@uw.edu', addq({ quarter: 'AU', number: '205', section: 'B', days: NO, start: '', end: '' })), rreply(false,
    'The 2027-28 tab of the ARCHY planning sheet already has AU ARCHY 205 B, so the planner did not add it again. Nothing was saved. Reload the page to see it.', null), 'a course the tab has');
  x = rs('owner@uw.edu', addq({ number: '205', section: '', days: NO, start: '', end: '' }));
  assert.deepStrictEqual([x.message, am().rows[7][5], am().writes.filter(w => w[0] === 8).map(w => w[1])], ['Added to the ARCHY planning sheet: SP ARCHY 205, in row 8 of the 2027-28 tab, with no days or times.', '', [2, 3, 3, 4, 5, 5, 8, 9]],
    'no section, no days, no times');
  // A time cell with no time format gets one first.
  resetR();
  am().formats['5,19'] = 'General';
  rs('owner@uw.edu', addq({ start: 600, end: 680 }));
  assert.deepStrictEqual(am().writes.slice(-3), [[6, 19, 'format h:mm am/pm'], [6, 19, [[600 / 1440]]], [6, 20, [[680 / 1440]]]], 'a time format where the copied format had none');
  // Numbers, where most of the tab's rows have numbers; text on a tie and on an empty tab.
  resetR([rhead.slice(), rrow('AU', 2027, 205, {}), rrow('AU', 2027, 208, {}), rrow('WI', '2028', 300, {})]);
  x = rs('owner@uw.edu', addq());
  assert.deepStrictEqual([x.ok, am().writes.filter(w => w[1] === 3 || w[1] === 5), kinds(am().rows[4]).slice(2, 5)], [true, [[5, 3, [[2028]]], [5, 5, [[317]]]], ['number', 'string', 'number']], 'numbers');
  const note = rhead.map((h, i) => i === 22 ? 'A note' : '');
  resetR([rhead.slice(), rrow('AU', 2027, 205, {}), rrow('AU', 2027, 208, {}), note, note.slice(), note.slice()]);
  assert.deepStrictEqual([rs('owner@uw.edu', addq()).row.row, kinds(am().rows[6]).slice(2, 5)], [7, ['number', 'string', 'number']], 'blank cells are not counted as text');
  resetR([rhead.slice(), rrow('AU', 2027, 205, {}), rrow('AU', '2027', '208', {})]);
  rs('owner@uw.edu', addq());
  assert.deepStrictEqual(am().writes.filter(w => w[1] === 3), [[4, 3, 'format @'], [4, 3, [['2028']]]], 'text on a tie');
  resetR([rhead.slice()]);
  x = rs('owner@uw.edu', addq());
  assert.deepStrictEqual([x.row.row, am().writes.slice(0, 3)], [2, [[2, 2, [['SP']]], [2, 3, 'format @'], [2, 3, [['2028']]]]], 'an empty tab: row 2, text, no formats to copy');
  // The row after the last course when it is blank, even with filled rows below; else after the last filled row.
  resetR(rrows().concat([rhead.map(() => ''), rhead.map((h, i) => i === 22 ? 'A note' : '')]));
  assert.strictEqual(rs('owner@uw.edu', addq()).row.row, 6, 'the blank row after the last course');
  resetR(rrows().concat([rhead.map((h, i) => i === 22 ? 'A note' : '')]));
  assert.strictEqual(rs('owner@uw.edu', addq()).row.row, 7, 'after the last filled row');
  // Not past row 200, which the forecast reads to; not past the tab's last row.
  resetR([rhead.slice()].concat(Array.from({ length: 198 }, () => rrow('AU', '2027', '205', {}))));
  x = rs('owner@uw.edu', addq());
  assert.deepStrictEqual([x.ok, x.row.row], [true, 200], 'row 200');
  const writes200 = am().writes.length;
  x = rs('owner@uw.edu', addq({ number: '205', section: 'C' }));
  assert.deepStrictEqual([x, am().writes.length], [rreply(false, 'ARCHY 205 C was not added: it would be row 201 of the 2027-28 tab of the ARCHY planning sheet, past row 200, the last row the forecast reads. Nothing was saved.', null), writes200], 'row 201');
  resetR(null, { maxRows: 5 });
  x = rs('owner@uw.edu', addq());
  assert.deepStrictEqual([x.message, am().writes.length], ['ARCHY 317 A was not added: the 2027-28 tab of the ARCHY planning sheet has no empty row after its last course. Nothing was saved.', 0], 'a full tab');
  rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  am().rows[1] = rrow('AU', '2027', '210', { A: 1 });
  x = rs('owner@uw.edu', rst(2, 205));
  assert.deepStrictEqual([x.message, am().writes.length, Object.keys(props)], ['ARCHY 205 A cannot be put back: row 2 is no longer blank, and the 2027-28 tab of the ARCHY planning sheet has no empty row after its last course. Nothing was saved.',
    1, [KEY(2)]], 'Put back into a full tab: refused; the cells are still kept');

  // A write that fails or reads back wrong is undone; the kept cells go only once the row is as it was.
  resetR();
  am().failClear = true;
  x = rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  assert.deepStrictEqual([x, plain(am().rows[1]), kinds(am().rows[1]), props, timeWrites()], [rreply(false, left, null), was2, kinds2, {}, [[[540 / 1440]], [[590 / 1440]]]],
    'a clear that fails: the row is written again, of the same types, its times as fractions of a day, and nothing is kept');
  assert(!JSON.stringify(x).includes('secret-detail') && logged.some(m => /secret-detail/.test(m)) && !logRows.length, 'Google\'s text only in the executions log; nothing on Planner changes');
  am().failWhen = () => true;
  x = rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  assert.deepStrictEqual([x, Object.keys(props)], [rreply(false, notBack(2), null, { stale: true }), [KEY(2)]], 'a row that cannot be written again: named, a reload needed, the cells still kept');
  delete am().failWhen; delete am().failClear;
  resetR();
  rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  am().twist = v => v === 'Field trip' ? 'Field Trip' : v;
  x = rs('owner@uw.edu', rst(2, 205));
  assert.deepStrictEqual([x, am().rows[1].slice(1).every(v => v === ''), Object.keys(props)], [rreply(false, left, null), true, [KEY(2)]], 'a cell that reads back wrong: cleared again; the cells still kept');
  assert(logged.some(m => /reads back with "Field Trip" \(string\) where it had "Field trip" \(string\) in column W/.test(m)), 'the reason is logged');
  am().twist = v => v === '5' ? 5 : v;
  x = rs('owner@uw.edu', rst(2, 205));
  assert(!x.ok && logged.some(m => /reads back with "5" \(number\) where it had "5" \(string\) in column G/.test(m)), 'text that stays a number is not put back');
  am().twist = v => v === 'Field trip' ? 'Field Trip' : v;
  am().failClear = true;
  assert.deepStrictEqual(rs('owner@uw.edu', rst(2, 205)), rreply(false, notBack(2), null, { stale: true }), 'and when it cannot be cleared again');
  delete am().failClear;
  am().rows[1] = rrow('AU', '2027', '210', {});
  am().failClear = true;
  assert.deepStrictEqual(rs('owner@uw.edu', rst(2, 205)), rreply(false, notBack(6), null, { stale: true }), 'the row named is the one written: row 6');
  resetR();
  am().failClear = true;
  am().twist = v => v === 'Field trip' ? 'Field Trip' : v;
  assert.deepStrictEqual([rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590])), Object.keys(props)], [rreply(false, notBack(2), null, { stale: true }), [KEY(2)]],
    'a clear whose row is written again but reads back wrong: named; the cells still kept');
  resetR();
  am().twist = v => v === '317' ? '318' : v;
  x = rs('owner@uw.edu', addq());
  assert.deepStrictEqual([x, am().rows[5].every(v => v === ''), logRows.length], [rreply(false, left, null), true, 0], 'an add that reads back wrong is cleared');
  assert(logged.some(m => /ARCHY 317 A reads back as SP ARCHY 318 A, M\/W, start TBD, end blank, Year and Course # as string and string$/.test(m)), 'the reason is logged');
  am().twist = v => v === '2028' ? 2028 : v;
  assert(!rs('owner@uw.edu', addq()).ok && logged.some(m => /Year and Course # as number and string/.test(m)), 'a Year that comes back a number');
  am().twist = v => v === '317' ? 317 : v;
  assert(!rs('owner@uw.edu', addq()).ok && logged.some(m => /Year and Course # as string and number/.test(m)), 'a Course # that comes back a number');
  // A time cell that reads back a minute after m (a number written to a time cell reads back as a Date).
  const offAt = m => v => v && typeof v.getTime === 'function' && v.getHours() * 60 + v.getMinutes() === m ? new Date(1899, 11, 30, 0, m + 1, 0) : v;
  [[v => v === 'TBD' ? 'TBA' : v, {}, 'TBD that reads back as TBA'], [v => v === 'X' ? '' : v, {}, 'a day that reads back blank'],
    [offAt(600), { start: 600, end: 680 }, 'a start a minute off'], [offAt(680), { start: 600, end: 680 }, 'an end a minute off'],
    [v => v === 'A' ? 'B' : v, {}, 'another section'], [v => v === 'SP' ? 'WI' : v, {}, 'another quarter'], [v => v === 'ARCHY' ? 'ANTH' : v, {}, 'another prefix']
  ].forEach(([tw, more, what]) => {
    am().twist = tw;
    x = rs('owner@uw.edu', addq(more));
    assert.deepStrictEqual([x, am().rows[5].every(v => v === '')], [rreply(false, left, null), true], what);
  });
  delete am().twist;
  am().failWhen = (row, col) => col === 8;
  assert.deepStrictEqual([rs('owner@uw.edu', addq()), am().rows[5].every(v => v === '')], [rreply(false, left, null), true], 'a write that fails');
  am().failClear = true;
  assert.deepStrictEqual(rs('owner@uw.edu', addq()), rreply(false, notBack(6), null, { stale: true }), 'and cannot be cleared');
  // A busy lock; a failure while reading; kept cells that cannot be saved; a tab that is missing.
  resetR();
  lockFree = false;
  x = rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  assert.deepStrictEqual([x, am().writes.length], [rreply(false, 'Another change is being saved. Try again in a moment.', null, { busy: true }), 0], 'a busy lock');
  lockFree = true;
  propsFail = true;
  x = rs('owner@uw.edu', clr(2, 205, [MWFd, 540, 590]));
  assert.deepStrictEqual([x, am().writes.length, lockCalls.slice(-1)], [rreply(false, 'The change could not be saved. The script owner can see why in the script’s executions log.', null), 0, ['release']],
    'cells that cannot be kept: nothing cleared');
  propsFail = false;
  const keepRowApp = ctx.SpreadsheetApp;
  ctx.SpreadsheetApp = Object.assign({}, keepRowApp, { openById: () => { throw new Error('Exception: secret-detail ' + ids.ARCHY); } });
  x = rs('owner@uw.edu', addq());
  ctx.SpreadsheetApp = keepRowApp;
  assert(!x.ok && !x.stale && !JSON.stringify(x).includes('secret-detail') && lockCalls.slice(-1)[0] === 'release', 'a failure while reading');
  assert.strictEqual(rs('owner@uw.edu', addq({ tab: '2026-27' })).message, 'The ARCHY planning sheet has no tab named 2026-27, so nothing was saved.', 'a tab that is missing');
  logTab = null;
  rs('owner@uw.edu', addq());
  logTab.fail = true;
  x = rs('owner@uw.edu', clr(6, 317, [MWd, null, null], { expect: ex(317, MWd, null, null, { quarter: 'SP' }) }));
  assert(x.ok && /is now a blank row\. It was not recorded on the Planner changes tab/.test(x.message), 'a removal the log missed is said: ' + x.message);

  // savePlannerRows (step 7, Use all): several row changes to one tab in one call, under one lock, the tab opened and
  // Ref_GenEd read once; each change made as savePlannerRow makes it; the first change not saved ends the call.
  const rsm = (who, request) => { asUser(who, 'owner@uw.edu'); const y = S('savePlannerRows')(request); walk(y, 'rows reply'); return plain(y); };
  const bare = c => { const o = Object.assign({}, c); delete o.sheet; delete o.tab; return o; };
  const many = changes => ({ sheet: 'ARCHY', tab: '2027-28', changes: changes.map(bare) });
  const keepManyApp = ctx.SpreadsheetApp, keepRefGet = rss.getSheetByName;
  let opened = 0, refReads = 0;
  ctx.SpreadsheetApp = Object.assign({}, keepManyApp, { openById: id => { opened++; return keepManyApp.openById(id); } });
  rss.getSheetByName = n => { if (n === 'Ref_GenEd') refReads++; return keepRefGet(n); };
  resetR();
  const add205B = addq({ quarter: 'AU', number: '205', section: 'B', days: TTHd, start: 600, end: 680 });
  const add205 = addq({ number: '205', section: '', days: NO, start: '', end: '' });
  x = rsm('owner@uw.edu', many([addq(), add205B, add205]));
  assert.deepStrictEqual(x, { answers: [
    rreply(true, 'Added to the ARCHY planning sheet: SP ARCHY 317 A, in row 6 of the 2027-28 tab, with M/W, start TBD, end blank.', { row: 6, days: MWd, start: null, end: null }),
    rreply(true, 'Added to the ARCHY planning sheet: AU ARCHY 205 B, in row 7 of the 2027-28 tab, with T/Th 10:00 AM to 11:20 AM.', { row: 7, days: TTHd, start: 600, end: 680 }),
    rreply(true, 'Added to the ARCHY planning sheet: SP ARCHY 205, in row 8 of the 2027-28 tab, with no days or times.', { row: 8, days: NO, start: null, end: null })] }, 'three adds, in order');
  assert.deepStrictEqual([lockCalls, opened, refReads, logged2().map(l => l[2] + ' ' + l[3])], [['try 10000', 'release'], 1, 1, ['6 SP ARCHY 317 A', '7 AU ARCHY 205 B', '8 SP ARCHY 205']],
    'one lock, the tab opened once, Ref_GenEd read once, each row logged');
  const rowsAfter3 = plain(am().rows);
  // The same three, one call each, leave the tab as the one call did.
  resetR();
  [addq(), add205B, add205].forEach(c => rs('owner@uw.edu', c));
  assert.deepStrictEqual(plain(am().rows), rowsAfter3, 'the same rows as three savePlannerRow calls');
  // A change refused under the lock ends the call; the rows before it stay saved.
  resetR();
  x = rsm('owner@uw.edu', many([addq(), add205B, add205B, add205]));
  assert.deepStrictEqual([x.answers.map(a => a.ok), x.answers[2].message, am().rows.length, lockCalls], [[true, true, false],
    'The 2027-28 tab of the ARCHY planning sheet already has AU ARCHY 205 B, so the planner did not add it again. Nothing was saved. Reload the page to see it.', 7, ['try 10000', 'release']],
    'a course the tab has: the call ends there; rows 6 and 7 stay');
  // A change refused before the lock ends the call too; one first: no lock taken, nothing written.
  resetR();
  x = rsm('owner@uw.edu', many([addq(), addq({ number: '31' }), add205]));
  assert.deepStrictEqual([x.answers.map(a => a.ok), /three-digit course number/.test(x.answers[1].message), am().rows.length], [[true, false], true, 6], 'a bad second change: the first stays');
  resetR();
  x = rsm('owner@uw.edu', many([addq({ number: '999' }), add205]));
  assert.deepStrictEqual([x.answers.length, /not on the forecast\u2019s catalog list/.test(x.answers[0].message), am().writes.length, lockCalls], [1, true, 0, []], 'a bad first change: no lock, nothing written');
  // Clears and restores: two rows removed in one call, then put back in one call.
  resetR();
  x = rsm('owner@uw.edu', many([clr(2, 205, [MWFd, 540, 590]), clr(3, 208, [TTHd, 630, 710])]));
  assert.deepStrictEqual([x.answers.map(a => a.ok), x.answers.map(a => a.row.row), Object.keys(props)], [[true, true], [2, 3], [KEY(2), KEY(3, 'AU|ARCHY|208|A')]], 'two removals');
  x = rsm('owner@uw.edu', many([rst(2, 205), rst(3, 208)]));
  assert.deepStrictEqual([x.answers.map(a => a.ok), plain(am().rows.slice(1, 3)).map(r => r.slice(1)), props], [[true, true], plain(rrows().slice(1, 3)).map(r => r.slice(1)), {}], 'both put back as they were');
  // A clear that finds another course ends the call with its own reply.
  resetR();
  x = rsm('owner@uw.edu', many([clr(2, 205, [MWFd, 540, 590]), clr(3, 209, [TTHd, 630, 710]), clr(4, 300, [NO, null, null], { expect: ex(300, NO, null, null, { quarter: 'WI' }) })]));
  assert.deepStrictEqual([x.answers.map(a => a.ok), x.answers[1].conflict, x.answers[1].stale, am().rows[3][4]], [[true, false], true, true, '300'], 'a stale row: the call ends there');
  // Refusals of the whole call, as the first and only answer: no lock, nothing written.
  resetR();
  const fortyOne = Array.from({ length: 41 }, () => addq());
  [['owner@uw.edu', undefined, /^There was nothing to save\.$/, 'no request'],
    ['owner@uw.edu', { sheet: 'ARCHY', tab: '2027-28' }, /^There was nothing to save\.$/, 'no changes'],
    ['owner@uw.edu', many([]), /^There was nothing to save\.$/, 'an empty list'],
    ['owner@uw.edu', many(fortyOne), /^One save can change at most 40 rows, so nothing was saved\.$/, '41 changes'],
    ['student@uw.edu', many([addq()]), /view this plan but not change it\. To change ARCHY courses/, 'a viewer'],
    ['ed.archy@uw.edu', Object.assign(many([addq()]), { sheet: 'ANTH' }), /To change ANTH courses/, 'an editor of another sheet'],
    ['owner@uw.edu', Object.assign(many([addq()]), { tab: 'Settings' }), /tabs of the academic years/, 'another tab'],
    ['owner@uw.edu', many([null]), /^The page asked for a change the planner cannot make/, 'a change that is not an object'],
    ['owner@uw.edu', many([{ kind: 'move' }]), /^The page asked for a change the planner cannot make/, 'another kind']
  ].forEach(([who, request, re, what]) => {
    x = rsm(who, request);
    assert(x.answers.length === 1 && x.answers[0].ok === false && !x.answers[0].busy && x.answers[0].row === null && re.test(x.answers[0].message), what + ': ' + JSON.stringify(x));
  });
  assert(!am().writes.length && !logRows.length && !lockCalls.length, 'the refusals wrote nothing and took no lock');
  x = rsm('owner@uw.edu', many(fortyOne.slice(1)));
  assert.deepStrictEqual([x.answers.length, x.answers[0].ok, x.answers[1].ok], [2, true, false], '40 changes are taken (the second 317 A is refused as a course the tab has)');
  // A busy lock: one answer, nothing written.
  resetR();
  lockFree = false;
  x = rsm('owner@uw.edu', many([addq(), add205B]));
  assert.deepStrictEqual([x, am().writes.length], [{ answers: [rreply(false, 'Another change is being saved. Try again in a moment.', null, { busy: true })] }, 0], 'a busy lock');
  lockFree = true;
  // A failure while reading: the lock is released; the tab is opened again by the next call.
  resetR();
  opened = 0;
  ctx.SpreadsheetApp = Object.assign({}, keepManyApp, { openById: () => { opened++; throw new Error('Exception: secret-detail ' + ids.ARCHY); } });
  x = rsm('owner@uw.edu', many([addq(), add205B]));
  assert(x.answers.length === 1 && !x.answers[0].ok && !JSON.stringify(x).includes('secret-detail') && opened === 1 && lockCalls.slice(-1)[0] === 'release', 'a failure while reading: ' + JSON.stringify(x));
  ctx.SpreadsheetApp = keepManyApp;
  rss.getSheetByName = keepRefGet;
  assert.strictEqual(rsm('owner@uw.edu', Object.assign(many([addq(), add205B]), { tab: '2026-27' })).answers[0].message, 'The ARCHY planning sheet has no tab named 2026-27, so nothing was saved.', 'a tab that is missing');

  // Kept cells: those older than 90 days go, then the oldest, so at most 150 are kept; other properties stay.
  const pp = {}, day = 86400000, now0 = Date.UTC(2026, 11, 14);
  const fakeProps = { getProperties: () => Object.assign({}, pp), deleteProperty: k => { delete pp[k]; } };
  Object.assign(pp, { other: 'x', 'plannerCleared|old': JSON.stringify({ at: now0 - 90 * day - 1 }), 'plannerCleared|edge': JSON.stringify({ at: now0 - 90 * day }), 'plannerCleared|bad': '{' });
  S('plannerPruneCleared_')(fakeProps, now0, 100);
  assert.deepStrictEqual(Object.keys(pp).sort(), ['other', 'plannerCleared|edge'], 'older than 90 days, or unreadable: deleted');
  for (let i = 0; i < 150; i++) pp['plannerCleared|r' + i] = JSON.stringify({ at: now0 - i * 1000 });
  S('plannerPruneCleared_')(fakeProps, now0, 100);
  assert.deepStrictEqual([Object.keys(pp).length, 'other' in pp, 'plannerCleared|edge' in pp, 'plannerCleared|r149' in pp, 'plannerCleared|r148' in pp], [150, true, false, false, true], 'the oldest go, so one more fits under 150');
  // And the oldest go until the new row fits under 400,000 characters; the size counts the key too.
  Object.keys(pp).forEach(k => delete pp[k]);
  const big = n => JSON.stringify({ at: now0 - n * 1000, v: 'x'.repeat(149980) });
  Object.assign(pp, { 'plannerCleared|a': big(3), 'plannerCleared|b': big(2), 'plannerCleared|c': big(1) });
  const sizeOf = k => k.length + pp[k].length;
  const room = 400000 - sizeOf('plannerCleared|b') - sizeOf('plannerCleared|c');
  S('plannerPruneCleared_')(fakeProps, now0, room);
  assert.deepStrictEqual(Object.keys(pp), ['plannerCleared|b', 'plannerCleared|c'], 'the oldest goes so the new row fits exactly');
  S('plannerPruneCleared_')(fakeProps, now0, room + 1);
  assert.deepStrictEqual(Object.keys(pp), ['plannerCleared|c'], 'one character more: the next oldest goes too');
  assert.deepStrictEqual([S('plannerRowText_')(['Sort', 'Quarter', ' ', 'Notes'], ['1', ' AU ', '2027', '']), S('plannerRowText_')(['Sort', 'Quarter'], ['1', ' '])],
    ['Quarter: AU; Column C: 2027', 'blank row'], 'a row in words');
  assert.deepStrictEqual(plain([S('plannerCellOut_')(tm(9, 0)), S('plannerCellOut_')('x'), S('plannerCellIn_')({ d: 5 }).getTime(), S('plannerCellIn_')(5)]), [{ d: tm(9, 0).getTime() }, 'x', 5, 5], 'a time kept as milliseconds');
  // dismissPlannerNote and bringBackPlannerNote (PLAN.md, step 6, "Sixth Part") on a made-up forecast: in AU 2027,
  // ARCHY 205 and ANTH 215 meet at once (O1, think about it), ARCHY 310 starts at 9:00 (P1, must fix), and ARCHY 469, a
  // Core course of the Archaeology option, is not planned (C1, about the whole department).
  {
    const MW1030 = { N: 'X', P: 'X', S: t(10, 30), T: t(11, 50) };
    const nfiles = {
      [ids.ARCHY]: { '2027-28': [planHeads, course('AU', 2027, 'ARCHY', 205, MW1030), course('AU', 2027, 'ARCHY', 310, MWF9)] },
      [ids.ANTH]: { '2027-28': [planHeads, course('AU', 2027, 'ANTH', 215, MW1030)] },
      [ids['BIO A']]: { '2027-28': [planHeads] }
    };
    // The Planner notes tab: cells by row; a write to it can fail (fail); number formats by "row,col".
    const notesTab = () => {
      const rows = [];
      const tab = { rows, formats: {}, writes: 0,
        getLastRow: () => rows.length, getLastColumn: () => rows.reduce((m, x) => Math.max(m, x.length), 0),
        getRange(row, col, nr, nc) {
          nr = nr || 1; nc = nc || 1;
          const fill = () => { while (rows.length < row - 1 + nr) rows.push([]); rows.forEach(x => { while (x.length < col - 1 + nc) x.push(''); }); };
          const range = {
            getValues: () => { fill(); return rows.slice(row - 1, row - 1 + nr).map(x => x.slice(col - 1, col - 1 + nc)); },
            setValues: v => { if (tab.fail) throw new Error('Exception: secret-detail ' + ids.ARCHY); fill(); tab.writes++; v.forEach((x, i) => x.forEach((y, j) => { rows[row - 1 + i][col - 1 + j] = y; })); },
            setValue: v => { if (tab.fail) throw new Error('Exception: secret-detail ' + ids.ARCHY); fill(); tab.writes++; rows[row - 1][col - 1] = v; return range; },
            setNumberFormat: f => { tab.formats[row + ',' + col] = f; return range; },
            setNumberFormats: fs => { fs.forEach((x, i) => x.forEach((f, j) => { tab.formats[(row + i) + ',' + (col + j)] = f; })); return range; }
          };
          return range;
        } };
      return tab;
    };
    let notes = null, lockOk = true;
    const nlock = [];
    const nss = Object.assign({}, ss, {
      getSheetByName: n => n === 'Planner notes' ? notes : ss.getSheetByName(n),
      insertSheet: n => { assert.strictEqual(n, 'Planner notes', 'only the Planner notes tab is made'); return (notes = notesTab()); }
    });
    const keep = { app: ctx.SpreadsheetApp, lock: ctx.LockService, util: ctx.Utilities };
    ctx.SpreadsheetApp = { getActiveSpreadsheet: () => nss, openById: id => ({ getSheetByName: n => nfiles[id] && nfiles[id][n] ? tabOf(nfiles[id][n]) : null }) };
    ctx.LockService = { getScriptLock: () => ({ tryLock: ms => { nlock.push('try ' + ms); return lockOk; }, releaseLock: () => nlock.push('release') }) };
    let uuids = 0;
    ctx.Utilities = { getUuid: () => 'id-' + (++uuids), formatDate: (d, tz, f) => {
      assert(typeof d.getTime === 'function' && tz === 'America/Los_Angeles' && f === 'yyyy-MM-dd', 'a day in the script\'s time zone');
      return '2026-12-17';
    } };
    ctx.__dmSettings = S('parseSettingsRows_')([['[Prefixes]'], ['Prefix', 'Planning sheet ID'], ['ANTH', ids.ANTH], ['ARCHY', ids.ARCHY], ['BIO A', ids['BIO A']],
      ['[Planner editors]'], ['Email', 'Sheets they may change (prefixes, or All)'], ['ed.archy@uw.edu', 'ARCHY'], ['ed.bioa@uw.edu', 'BIO A']]);
    vm.runInContext('settingsCache_ = __dmSettings', ctx);
    const V = S('planView_')(E);
    const as = who => { asUser(who, 'owner@uw.edu'); ctx.Session.getScriptTimeZone = () => 'America/Los_Angeles'; };
    const dm = (who, req) => { as(who); const x = S('dismissPlannerNote')(req); walk(x, 'dismiss reply'); return plain(x); };
    const bb = (who, req) => { as(who); const x = S('bringBackPlannerNote')(req); walk(x, 'bring back reply'); return plain(x); };

    // The notes as the page works them out, from the plan getPlannerData sends.
    as('owner@uw.edu');
    const np = plain(S('getPlannerData')({ prefix: 'ARCHY' }));
    assert.deepStrictEqual(np.dismissals, [], 'no Planner notes tab: no dismissals');
    const nById = {};
    np.plan.sections.forEach(c => { nById[c.id] = c; });
    const au27 = np.plan.sections.filter(c => c.quarter === 'AU' && c.tab === '2027-28');
    const auRes = E.scheduleChecks(au27, np.plan.settings).concat(E.linkedCourses(au27, np.plan.settings.prefixes));
    const o1r = auRes.find(x => x.rule === 'O1'), p1r = auRes.find(x => x.rule === 'P1' && x.sections.some(id => nById[id].number === '310'));
    const c1r = E.coverageChecks(np.plan.sections.filter(c => c.tab === '2027-28'), np.plan.settings).find(x => x.rule === 'C1');
    const o1n = E.noteOf(o1r, nById), p1n = E.noteOf(p1r, nById), c1n = E.noteOf(c1r, nById);
    assert.deepStrictEqual([o1n.name, plain(o1n.sheets), p1n.name, c1n.name, c1n.fingerprint, c1n.department],
      ['O1 | AU 2027 ANTH 215 A | AU 2027 ARCHY 205 A', ['ANTH', 'ARCHY'], 'P1 | AU 2027 ARCHY 310 A', 'C1|2027-28|Archaeology|ARCHY 469', '', true], 'the three notes');
    const ask1 = more => Object.assign({ year: '2027-28', quarter: 'AU 2027', name: o1n.name, fingerprint: o1n.fingerprint, reason: 'Different students take them' }, more);

    // Refusals, each before anything is written and, but for the lock, before the lock is asked for.
    const refusals = [
      ['', ask1(), 'The planner cannot see which account you are signed in with, so it saved nothing.'],
      ['student@uw.edu', ask1(), 'You can view this plan but not change it, so you cannot dismiss its notes.'],
      ['ed.archy@uw.edu', ask1({ reason: '   ' }), 'Type a reason for dismissing the note. Nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ reason: 5 }), 'Type a reason for dismissing the note. Nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ reason: 'x'.repeat(201) }), 'A reason may have at most 200 characters. Nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ reason: '=HYPERLINK("x")' }), 'A reason may not start with =, +, - or @, which Sheets would read as a formula. Nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ reason: 'two\nlines' }), 'A reason must be one line of text. Nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ year: '2030-31' }), 'The planner dismisses notes only for the academic years on the Dashboard, so nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ quarter: 'AU 2028' }), 'That note is not about 2027-28, so nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ name: '' }), 'The page did not say which note to dismiss, so nothing was saved.'],
      ['ed.archy@uw.edu', ask1({ name: 'O1 | AU 2027 ANTH 215 A | AU 2027 ARCHY 999 A' }), /^That note is no longer there: the planning sheets have changed since the page read them\. Nothing was saved\. Reload the page/],
      ['ed.archy@uw.edu', ask1({ quarter: 'WI 2028' }), /^That note is no longer there/],
      ['ed.archy@uw.edu', ask1({ name: p1n.name, fingerprint: p1n.fingerprint }), 'Only a think-about-it note can be dismissed.'],
      ['ed.archy@uw.edu', ask1({ fingerprint: o1n.fingerprint.replace('630', '600') }), /^Something that note checks has changed since the page read the planning sheets, so it was not dismissed\. Reload/],
      ['ed.bioa@uw.edu', ask1(), 'You may not change any course this note names, so you cannot dismiss it.'],
      ['ed.archy@uw.edu', ask1({ quarter: '2027-28', name: c1n.name, fingerprint: '' }), 'Only the account the forecast runs as can dismiss a note about the whole department.']
    ];
    refusals.forEach(([who, req, want], i) => {
      const x = dm(who, req);
      assert(!x.ok && (typeof want === 'string' ? x.message === want : want.test(x.message)) && x.record === null, 'refusal ' + i + ': ' + x.message);
    });
    assert.deepStrictEqual([notes, nlock], [null, []], 'the refusals wrote nothing and took no lock');
    lockOk = false;
    assert.strictEqual(dm('ed.archy@uw.edu', ask1()).message, 'Another change is being saved. Try again in a moment.', 'the lock is busy');
    assert.deepStrictEqual([notes, nlock], [null, ['try 10000']], 'nothing written, and no release of a lock not taken');
    lockOk = true;
    nlock.length = 0;

    // An editor of either sheet dismisses O1: the tab is made with its headings, and the row is text but for the time.
    let x = dm('ed.archy@uw.edu', ask1({ reason: '  Different students take them  ' }));
    assert.deepStrictEqual([x.ok, x.message], [true, 'Dismissed \u201c200-level courses at the same time\u201d for ' + o1r.subject + '. It comes back if something the rule checks for those courses changes.'], 'dismissed');
    assert.deepStrictEqual(x.record, { id: 'id-1', at: x.record.at, when: '2026-12-17', who: 'ed.archy@uw.edu', sheets: 'ANTH, ARCHY', year: '2027-28', quarter: 'AU 2027', rule: 'O1',
      note: o1n.name, courses: o1r.subject, reason: 'Different students take them', fingerprint: o1n.fingerprint }, 'the record, for the page');
    assert.deepStrictEqual(nlock, ['try 10000', 'release'], 'under the lock');
    assert.deepStrictEqual(notes.rows[0], ['Id', 'When', 'Who', 'Kind', 'Sheets', 'Year', 'Quarter', 'Rule', 'Note', 'Courses', 'Reason', 'Fingerprint', 'Ended', 'Ended by'], 'the headings');
    assert(typeof notes.rows[1][1].getTime === 'function' && notes.rows[1][1].getTime() === x.record.at, 'When is the time');
    assert.deepStrictEqual(notes.rows[1].filter((v, i) => i !== 1), ['id-1', 'ed.archy@uw.edu', 'Dismissed', 'ANTH, ARCHY', '2027-28', 'AU 2027', 'O1', o1n.name, o1r.subject,
      'Different students take them', o1n.fingerprint, '', ''], 'the row');
    assert.deepStrictEqual(Array.from({ length: 14 }, (_, j) => notes.formats['2,' + (j + 1)]), ['@', 'yyyy-mm-dd hh:mm'].concat(Array(12).fill('@')), 'every cell is text but the time');
    // Asked again (two pages, or a second tap): no second row.
    x = dm('ed.bioa@uw.edu', ask1());
    assert.deepStrictEqual([x.ok, x.message], [false, 'You may not change any course this note names, so you cannot dismiss it.'], 'an editor of BIO A still may not');
    nlock.length = 0;
    x = dm('owner@uw.edu', ask1({ reason: 'Another reason' }));
    assert.deepStrictEqual([x.ok, x.message, x.record.id, notes.rows.length], [true, 'That note was dismissed already, by ed.archy@uw.edu on 2026-12-17.', 'id-1', 2], 'dismissed already: the first record');
    // C1, by the owner: no fingerprint; it stays dismissed for the year.
    x = dm('owner@uw.edu', ask1({ quarter: '2027-28', name: c1n.name, fingerprint: '', reason: 'Taught by Biology this year' }));
    assert.deepStrictEqual([x.ok, x.message, x.record.rule, x.record.quarter, x.record.sheets, x.record.fingerprint],
      [true, 'Dismissed \u201cOption Core course not planned\u201d for ARCHY 469. It stays dismissed for the rest of 2027-28.', 'C1', '2027-28', '', ''], 'a C1 dismissal by the owner');
    // getPlannerData sends the year's dismissals in force: not another year's, not one brought back, not another kind.
    notes.rows.push(['id-old', new Date(Date.UTC(2026, 0, 5)), 'ed.archy@uw.edu', 'Dismissed', 'ARCHY', '2026-27', 'AU 2026', 'O1', 'O1 | x', '', 'old', 'fp', '', '']);
    notes.rows.push(['id-ended', new Date(Date.UTC(2026, 0, 6)), 'ed.archy@uw.edu', 'Dismissed', 'ARCHY', '2027-28', 'AU 2027', 'O1', 'O1 | y', '', 'ended', 'fp', new Date(), 'ed.archy@uw.edu']);
    notes.rows.push(['id-ready', new Date(Date.UTC(2026, 0, 7)), 'ed.archy@uw.edu', 'Ready', 'ARCHY', '2027-28', '', '', '', '', '', '', '', '']);
    notes.rows.push(['', '', '', '', '', '', '', '', '', '', '', '', '', '']);
    as('student@uw.edu');
    const got = S('getPlannerData')({ prefix: 'ARCHY' });
    walk(got, 'reply with dismissals');
    assert.deepStrictEqual(plain(got).dismissals.map(n => [n.id, n.who, n.reason]), [['id-1', 'ed.archy@uw.edu', 'Different students take them'], ['id-2', 'owner@uw.edu', 'Taught by Biology this year']],
      'every visitor gets the dismissals in force for the year, with who and why (Ben, 17 December 2026)');
    // The page splits the notes with them: O1 and C1 dismissed, P1 open.
    const sp = V.splitNotes(auRes, np.plan.sections, plain(got).dismissals);
    assert.deepStrictEqual(plain([sp.open.map(r => r.rule).indexOf('O1'), sp.dismissed.map(d => d.result.rule), sp.dismissed[0].record.id]), [-1, ['O1'], 'id-1'], 'the page leaves O1 out');
    assert.strictEqual(V.splitNotes([c1r], np.plan.sections, plain(got).dismissals).dismissed.length, 1, 'and C1');
    // The reports mark them the same way.
    const marks = S('plannerDismissalMarks_')(nss);
    assert.deepStrictEqual([marks(o1r, nById), marks(p1r, nById), marks(c1r, nById), plain(marks.rules)],
      ['Dismissed: Different students take them (ed.archy@uw.edu, 2026-12-17)', '', 'Dismissed: Taught by Biology this year (owner@uw.edu, 2026-12-17)', ['O1', 'C1', 'O1']],
      'report marks; the reports read every year\'s dismissals in force (the Conflict Report covers the Admin year)');
    // Once ANTH 215 moves, O1 is back (a new fingerprint), and its old dismissal is named as before.
    const moved = np.plan.sections.map(c => c.prefix === 'ANTH' ? Object.assign({}, c, { start: 640, end: 720 }) : c);
    const o1Moved = E.scheduleChecks(moved.filter(c => c.quarter === 'AU' && c.tab === '2027-28'), np.plan.settings).find(r => r.rule === 'O1');
    const back = V.splitNotes([o1Moved], moved, plain(got).dismissals);
    assert.deepStrictEqual([back.open.length, back.notes[o1Moved.key].before.id, marks(o1Moved, Object.fromEntries(moved.map(c => [c.id, c])))], [1, 'id-1', ''], 'a moved course brings the note back, in the planner and the reports');

    // Bring back.
    const backRefusals = [
      ['', { id: 'id-1' }, 'The planner cannot see which account you are signed in with, so it saved nothing.'],
      ['student@uw.edu', { id: 'id-1' }, 'You can view this plan but not change it, so you cannot bring back its notes.'],
      ['ed.archy@uw.edu', { id: '' }, 'The page did not say which note to bring back, so nothing was saved.'],
      ['ed.archy@uw.edu', { id: 'x'.repeat(65) }, 'The page did not say which note to bring back, so nothing was saved.'],
      ['ed.archy@uw.edu', { id: 7 }, 'The page did not say which note to bring back, so nothing was saved.'],
      ['ed.archy@uw.edu', { id: 'id-9' }, /^That dismissal is no longer on the Planner notes tab, so nothing was saved\. Reload/],
      ['ed.archy@uw.edu', { id: 'id-ready' }, /^That dismissal is no longer on the Planner notes tab/],
      ['ed.bioa@uw.edu', { id: 'id-1' }, 'You may not change any course this note names, so you cannot bring it back.'],
      ['ed.archy@uw.edu', { id: 'id-2' }, 'Only the account the forecast runs as can bring back a note about the whole department.']
    ];
    backRefusals.forEach(([who, req, want], i) => {
      const y = bb(who, req);
      assert(!y.ok && (typeof want === 'string' ? y.message === want : want.test(y.message)), 'bring back refusal ' + i + ': ' + y.message);
    });
    lockOk = false;
    assert.strictEqual(bb('ed.archy@uw.edu', { id: 'id-1' }).message, 'Another change is being saved. Try again in a moment.');
    lockOk = true;
    assert.deepStrictEqual(notes.rows[1].slice(12), ['', ''], 'refusals end nothing');
    nlock.length = 0;
    x = bb('ed.archy@uw.edu', { id: 'id-1' });
    assert.deepStrictEqual([x.ok, x.message, x.id, nlock], [true, 'Brought back the note for ' + o1r.subject + '.', 'id-1', ['try 10000', 'release']], 'brought back, under the lock');
    assert.deepStrictEqual([typeof notes.rows[1][12].getTime, notes.formats['2,13'], notes.rows[1][13], notes.formats['2,14']], ['function', 'yyyy-mm-dd hh:mm', 'ed.archy@uw.edu', '@'],
      'Ended, shown to the minute as When is, and Ended by');
    assert.deepStrictEqual(bb('owner@uw.edu', { id: 'id-1' }), { ok: true, message: 'That note was brought back already.', id: 'id-1' }, 'brought back already');
    assert.strictEqual(bb('owner@uw.edu', { id: 'id-2' }).ok, true, 'the owner brings back C1');
    as('owner@uw.edu');
    assert.deepStrictEqual(plain(S('getPlannerData')({ prefix: 'ARCHY' })).dismissals, [], 'nothing dismissed now');
    // Dismissed again: a new row, so the tab keeps the history.
    x = dm('ed.archy@uw.edu', ask1({ reason: 'Second look: still different students' }));
    assert.deepStrictEqual([x.ok, x.record.id, notes.rows.length, notes.rows[notes.rows.length - 1][0]], [true, 'id-3', 8, 'id-3'], 'a new row after the others');

    // Two sections with one name (the section letter A on two rows) give two notes with one name: each can be
    // dismissed, the second first, and dismissing the first does not bring the second back.
    const keepArchy = nfiles[ids.ARCHY]['2027-28'], keepAnth = nfiles[ids.ANTH]['2027-28'];
    const TTH1030 = { O: 'X', Q: 'X', S: t(10, 30), T: t(11, 50) };
    nfiles[ids.ARCHY]['2027-28'] = [planHeads, course('AU', 2027, 'ARCHY', 205, MW1030), course('AU', 2027, 'ARCHY', 205, TTH1030)];
    nfiles[ids.ANTH]['2027-28'] = [planHeads, course('AU', 2027, 'ANTH', 215, MW1030), course('AU', 2027, 'ANTH', 215, TTH1030)];
    notes = notesTab();
    as('owner@uw.edu');
    const tp = plain(S('getPlannerData')({ prefix: 'ARCHY' }));
    const tIds = Object.fromEntries(tp.plan.sections.map(c => [c.id, c]));
    const twins = E.scheduleChecks(tp.plan.sections.filter(c => c.quarter === 'AU' && c.tab === '2027-28'), tp.plan.settings).filter(r => r.rule === 'O1');
    const tn = twins.map(r => E.noteOf(r, tIds));
    assert.deepStrictEqual([twins.length, tn[0].name === tn[1].name, tn[0].fingerprint !== tn[1].fingerprint], [2, true, true], 'two O1 notes with one name');
    const tue = tn.findIndex(nt => / ,X,,X, /.test(nt.fingerprint)), mon = 1 - tue;
    assert(tue > -1, 'one of them meets T/Th');
    x = dm('ed.archy@uw.edu', ask1({ name: tn[tue].name, fingerprint: tn[tue].fingerprint, reason: 'The T/Th pair' }));
    assert.deepStrictEqual([x.ok, x.record && x.record.fingerprint], [true, tn[tue].fingerprint], 'the second twin is dismissed, found by its fingerprint');
    // While only the T/Th note is dismissed, that dismissal is not the M/W note's "Dismissed before", which the page
    // would offer to end; an older dismissal of the M/W note itself is.
    const tNow = plain(S('getPlannerData')({ prefix: 'ARCHY' })).dismissals;
    let tOne = V.splitNotes(twins, tp.plan.sections, tNow);
    assert.deepStrictEqual([tOne.dismissed.length, tOne.notes[twins[mon].key].before], [1, null], 'a twin\'s dismissal is not the other note\'s before');
    const olderMon = Object.assign({}, tNow[0], { id: 'old-mon', at: tNow[0].at - 1000, fingerprint: 'an older fingerprint' });
    tOne = V.splitNotes(twins, tp.plan.sections, tNow.concat([olderMon]));
    assert.deepStrictEqual([tOne.dismissed.length, tOne.notes[twins[mon].key].before && tOne.notes[twins[mon].key].before.id, tOne.notes[twins[tue].key].before],
      [1, 'old-mon', null], 'an older dismissal of its own is, and a dismissed note has no before');
    x = dm('ed.archy@uw.edu', ask1({ name: tn[mon].name, fingerprint: tn[mon].fingerprint, reason: 'The M/W pair' }));
    assert.deepStrictEqual([x.ok, x.record && x.record.fingerprint, notes.rows.length], [true, tn[mon].fingerprint, 3], 'then the first, in a row of its own');
    const tSplit = V.splitNotes(twins, tp.plan.sections, plain(S('getPlannerData')({ prefix: 'ARCHY' })).dismissals);
    assert.deepStrictEqual([tSplit.open.length, tSplit.dismissed.length], [0, 2], 'both stay dismissed');
    nfiles[ids.ARCHY]['2027-28'] = keepArchy;
    nfiles[ids.ANTH]['2027-28'] = keepAnth;

    // S1, S4 and S5: the server works them out from the years around the plan year and the course history. ARCHY 310 needs
    // ANTH 215, which ANTH's 2026-27 tab lacks; ARCHY 388 ran every year to 2025-26, and ARCHY 320 never.
    {
      const refs = { 'Ref_GenEd': [['Course ID', 'Gen Ed', 'W', 'Description', 'Title'], ['ARCHY 310', '', '', 'Prerequisite: ANTH 215.', 'Methods'], ['ARCHY 320', '', '', '', 'Never'],
        ['ARCHY 388', '', '', '', 'Yearly']], 'Course history': [['Quarter', 'Course ID', 'Lecture sections', 'Enrolled', 'Limit']], 'History reads': [['Quarter', 'Prefix', 'Read on', 'Courses']] };
      for (let y = 2019; y <= 2026; y++) ['AUT' + y, 'WIN' + (y + 1), 'SPR' + (y + 1)].forEach(qid => ['ANTH', 'ARCHY', 'BIO A'].forEach(px => {
        if (y < 2026 || px !== 'ANTH') refs['History reads'].push([qid, px, '2026-12-24', 1]);
        if (y < 2026 && px === 'ARCHY' && /^AUT/.test(qid)) refs['Course history'].push([qid, 'ARCHY 388', 1, 20, 30]);
      }));
      const keepGet = nss.getSheetByName;
      nss.getSheetByName = n => refs[n] ? tabOf(refs[n]) : keepGet(n);
      nfiles[ids.ANTH]['2026-27'] = [planHeads, course('AU', 2026, 'ANTH', 101, MW1030)];
      notes = notesTab();
      as('owner@uw.edu');
      const sq = plain(S('getPlannerData')({ prefix: 'ARCHY' })).plan, sById = Object.fromEntries(sq.sections.map(c => [c.id, c]));
      const s1r = V.results(sq, sq.sections, V.terms(sq)[0]).find(r => r.rule === 'S1'), yr = V.yearSequence(sq, sq.sections);
      assert.deepStrictEqual([s1r.subject, s1r.value, plain(yr.S4.map(r => r.subject)), plain(yr.S5.map(r => r.subject)), plain(yr.unchecked)], ['ARCHY 310', 'ANTH 215', ['ARCHY 388'], ['ARCHY 320'], []], 'what the page shows');
      const askOf = r => { const n = E.noteOf(r, sById); return { year: '2027-28', quarter: r.quarter, name: n.name, fingerprint: n.fingerprint, reason: 'Known' }; };
      assert.strictEqual(dm('ed.bioa@uw.edu', askOf(yr.S4[0])).message, 'You may not change any course this note names, so you cannot dismiss it.', 'S4: not by another sheet\'s editor');
      assert(/^That note is no longer there/.test(dm('ed.archy@uw.edu', Object.assign(askOf(yr.S4[0]), { quarter: 'AU 2027' })).message), 'S4 is a note of the year');
      assert(/^Something that note checks has changed/.test(dm('ed.archy@uw.edu', Object.assign(askOf(s1r), { fingerprint: 'AU 2027 ARCHY 310 A | ANTH 999' })).message), 'S1: another prerequisite');
      const said = [yr.S4[0], yr.S5[0], s1r].map(r => { const y = dm('ed.archy@uw.edu', askOf(r)); return [y.ok, y.message, y.record && y.record.sheets, y.record && y.record.quarter]; });
      assert.deepStrictEqual(said, [
        [true, 'Dismissed \u201cRotation overdue\u201d for ARCHY 388. It stays dismissed for the rest of 2027-28.', 'ARCHY', '2027-28'],
        [true, 'Dismissed \u201cNot offered for three years\u201d for ARCHY 320. It stays dismissed for the rest of 2027-28.', 'ARCHY', '2027-28'],
        [true, 'Dismissed \u201cPrerequisite not offered before\u201d for ARCHY 310. It comes back if something the rule checks for those courses changes.', 'ARCHY', 'AU 2027']], 'dismissed by the sheet\'s editor');
      const y26 = dm('ed.archy@uw.edu', { year: '2026-27', quarter: '2026-27', name: 'S4|2026-27|ARCHY 388', fingerprint: '', reason: 'Known' });
      assert.deepStrictEqual([y26.ok, y26.record && y26.record.year], [true, '2026-27'], 'for the plan year asked about, not only the latest');
      const now = plain(S('getPlannerData')({ prefix: 'ARCHY' })).dismissals;
      const left = V.splitNotes(yr.S4.concat(yr.S5, [s1r]), sq.sections, now);
      assert.deepStrictEqual([left.open.length, left.dismissed.length], [0, 3], 'the page leaves them out');
      assert.strictEqual(bb('ed.bioa@uw.edu', { id: now[0].id }).ok, false, 'another sheet\'s editor may not bring S4 back');
      assert.strictEqual(bb('ed.archy@uw.edu', { id: now[0].id }).message, 'Brought back the note for ARCHY 388.', 'its own may');
      delete nfiles[ids.ANTH]['2026-27'];
      nss.getSheetByName = keepGet;
    }

    // Columns moved by hand are found by their headings.
    notes = notesTab();
    notes.rows.push(['Reason', 'Id', 'Kind', 'When', 'Who', 'Year', 'Note', 'Fingerprint', 'Sheets', 'Quarter', 'Rule', 'Courses', 'Ended by', 'Ended', 'Extra']);
    x = dm('ed.archy@uw.edu', ask1());
    assert.deepStrictEqual([x.ok, notes.rows[1][0], notes.rows[1][1], notes.rows[1][2], notes.rows[1][7], notes.rows[1][14]], [true, 'Different students take them', x.record.id, 'Dismissed', o1n.fingerprint, ''], 'by heading');
    assert.strictEqual(plain(S('getPlannerData')({ prefix: 'ARCHY' })).dismissals[0].id, x.record.id, 'and read back by heading');
    // A failed write: a plain sentence for the page, Google's text for the log only.
    notes = notesTab();
    notes.fail = true;
    logged.length = 0;
    x = dm('ed.archy@uw.edu', ask1());
    assert.deepStrictEqual([x.ok, x.message], [false, 'The note could not be dismissed. The script owner can see why in the script\u2019s executions log.'], 'a failed write');
    assert(!JSON.stringify(x).includes('secret-detail') && logged.some(m => /secret-detail/.test(m)), 'the reason is logged, not sent');
    // A tab that cannot be read gives no dismissals and no marks, and the page still gets its plan.
    const badNotes = { getLastRow: () => { throw new Error('Exception: secret-detail'); } };
    notes = badNotes;
    as('owner@uw.edu');
    const still = plain(S('getPlannerData')({ prefix: 'ARCHY' }));
    assert.deepStrictEqual([still.error, still.dismissals, S('plannerDismissalMarks_')(nss)(o1r, nById)], ['', [], ''], 'an unreadable tab: no dismissals, no marks');

    // "Ready to submit" (PLAN.md, step 6, "Sixth Part"; Ben, 17 and 19 December 2026) on the same made-up forecast: ARCHY
    // 2027-28 has ARCHY 205 (M/W 10:30 to 11:50) and ARCHY 310 (M/W/F 9:00), each a P1 must-fix.
    {
      notes = null;
      nlock.length = 0;
      let onLock = null;
      ctx.LockService = { getScriptLock: () => ({ tryLock: ms => { nlock.push('try ' + ms); if (onLock) onLock(); return lockOk; }, releaseLock: () => nlock.push('release') }) };
      const logRows = [];
      const keepGet = nss.getSheetByName;
      nss.getSheetByName = n => n === 'Planner changes' ? (logRows.length ? tabOf(logRows) : null) : keepGet(n);
      const mk = (who, req) => { as(who); const y = S('markPlannerReady')(req); walk(y, 'mark reply'); return plain(y); };
      const nr = (who, req) => { as(who); const y = S('endPlannerReady')(req); walk(y, 'Not ready reply'); return plain(y); };
      const rd = who => { as(who); const y = S('getPlannerData')({ prefix: 'ARCHY' }); walk(y, 'reply with a Ready mark'); return plain(y); };
      const dg = row => S('planRowDigest_')(row.map(shownOf));
      const pd_ = S('planRowDigest_');
      assert.deepStrictEqual([pd_(['x', 'AU', '2027', '', ' ']), pd_(['y', 'AU', '2027']), pd_([]), pd_(null), /^[0-9a-f]{8}$/.test(pd_(['', 'BIO A', 201]))],
        [pd_(['z', 'AU', '2027']), pd_(['z', 'AU', '2027']), '811c9dc5', '811c9dc5', true], 'a digest leaves out column A and blank cells at the end');
      assert.notStrictEqual(pd_(['x', 'AU', '', '2027']), pd_(['x', 'AU', '2027']), 'a blank cell inside the row counts');
      assert.notStrictEqual(pd_(['x', 'AU 2027']), pd_(['x', 'AU', '2027']), 'cells are kept apart');
      const want = { sheet: 'ARCHY', year: '2027-28', again: '' };
      const reload = ' Reload the page to read the planning sheets again; a reload loses Undo, Redo and the list of removed courses.';
      const rows0 = nfiles[ids.ARCHY]['2027-28'];
      // Starts that P1 allows: 10:00 for 80 minutes before 2:30, 9:30 for 50 minutes, 1:00 PM for 80 minutes.
      const MW10 = { N: 'X', P: 'X', S: t(10, 0), T: t(11, 20) }, MWF930 = { N: 'X', P: 'X', R: 'X', S: t(9, 30), T: t(10, 20) };
      const TTH10 = { O: 'X', Q: 'X', S: t(10, 0), T: t(11, 20) }, TTH1 = { O: 'X', Q: 'X', S: t(13, 0), T: t(14, 20) };
      const r205 = course('AU', 2027, 'ARCHY', 205, MW10);
      let pd = rd('owner@uw.edu');
      assert.deepStrictEqual(pd.ready, { mark: null, changed: [] }, 'no mark yet');
      // What blocks the year, for the page's button and the server's check; the page passes the terms it has worked out.
      const byTerm = pl => V.terms(pl).map(tm => { const sorted = V.sortCards(pl, pl.sections, tm.quarter); return { t: tm, sorted, counts: V.counts(V.results(pl, pl.sections, tm), sorted) }; });
      assert.deepStrictEqual(plain(V.readyBlockers(pd.plan, pd.plan.sections)), { must: 2, waiting: 0, text: '2 to fix in Autumn 2027' }, 'P1 blocks the year');
      assert.deepStrictEqual(plain(V.readyBlockers(pd.plan, pd.plan.sections, byTerm(pd.plan))), plain(V.readyBlockers(pd.plan, pd.plan.sections)), 'the same from the page\'s terms');
      // Two rows with one name: the copy lists both digests, in one order whatever the rows' order.
      const twinA = Object.assign({}, pd.plan.sections.find(c => c.number === '205'), { id: 'ta', digest: 'bbbbbbbb' }), twinB = Object.assign({}, twinA, { id: 'tb', digest: 'aaaaaaaa' });
      assert.deepStrictEqual([plain(V.readyDigests(pd.plan, [twinA, twinB])), plain(V.readyDigests(pd.plan, [twinB, twinA]))],
        [{ 'AU 2027 ARCHY 205 A': ['aaaaaaaa', 'bbbbbbbb'] }, { 'AU 2027 ARCHY 205 A': ['aaaaaaaa', 'bbbbbbbb'] }], 'two rows with one name, in either order');
      assert.deepStrictEqual(plain(V.readyDigests(pd.plan, [Object.assign({}, twinA, { digest: undefined }), Object.assign({}, twinA, { sheet: 'ANTH' })])), {}, 'only the focus sheet\'s rows with a digest');

      // Refusals, each before anything is written and before the lock is asked for.
      const noSheet = 'The page did not say which planning sheet to mark ready, so nothing was saved.';
      const readyRefusals = [
        ['', want, 'The planner cannot see which account you are signed in with, so it saved nothing.'],
        ['student@uw.edu', want, 'You can view this plan but not change it, so you cannot mark it ready.'],
        ['ed.archy@uw.edu', Object.assign({}, want, { sheet: 'HIST' }), noSheet],
        ['ed.archy@uw.edu', Object.assign({}, want, { sheet: 5 }), noSheet],
        ['ed.archy@uw.edu', Object.assign({}, want, { again: 'x'.repeat(65) }), noSheet],
        ['ed.archy@uw.edu', Object.assign({}, want, { year: '2030-31' }), 'The planner marks only the academic years on the Dashboard ready, so nothing was saved.'],
        ['ed.bioa@uw.edu', want, 'You may not change the ARCHY planning sheet, so you cannot mark it ready.'],
        ['ed.archy@uw.edu', want, 'ARCHY 2027-28 cannot be marked ready yet: 2 to fix in Autumn 2027.' + reload],
        ['ed.bioa@uw.edu', { sheet: 'BIO A', year: '2027-28', again: '' }, 'The planner found no course rows on the 2027-28 tab of the BIO A planning sheet, so it did not mark the year ready.']
      ];
      readyRefusals.forEach(([who, req, msg], i) => {
        const y = mk(who, req);
        assert.deepStrictEqual([y.ok, y.message, y.mark], [false, msg, null], 'mark refusal ' + i);
      });
      assert.deepStrictEqual([notes, nlock], [null, []], 'the refusals wrote nothing and took no lock');

      // ARCHY 205 moves to 10:00 and ARCHY 310 to 9:30: nothing blocks the year.
      const r310b = course('AU', 2027, 'ARCHY', 310, MWF930);
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r205, r310b];
      pd = rd('owner@uw.edu');
      assert.strictEqual(V.readyBlockers(pd.plan, pd.plan.sections).text, '', 'nothing blocks');
      const waits = pd.plan.sections.map(c => c.number === '310' ? Object.assign({}, c, { start: null, end: null }) : c);
      const c205 = pd.plan.sections.find(c => c.number === '205' && c.tab === '2027-28');
      waits.push(Object.assign({}, c205, { id: 'x1', quarter: 'WI', year: '2028', start: null, end: null }), Object.assign({}, c205, { id: 'x2', quarter: 'SU' }));
      assert.deepStrictEqual(plain(V.readyBlockers(pd.plan, waits)), { must: 0, waiting: 3,
        text: '1 waiting for a time in Autumn 2027, 1 waiting for a time in Winter 2028 and 1 row with a quarter other than AU, WI or SP' }, 'courses waiting for a time, and a quarter the grid does not have');
      assert.strictEqual(V.readyBlockers(pd.plan, waits.filter(c => c.id !== 'x2' && c.id !== 'x1')).text, '1 waiting for a time in Autumn 2027', 'one course waiting');
      lockOk = false;
      assert.strictEqual(mk('ed.archy@uw.edu', want).message, 'Another change is being saved. Try again in a moment.', 'the lock is busy');
      assert.deepStrictEqual([notes, nlock], [null, ['try 10000']], 'nothing written');
      lockOk = true;
      nlock.length = 0;
      // A row changed between the plan's read and the lock: refused.
      onLock = () => { nfiles[ids.ARCHY]['2027-28'][1] = course('AU', 2027, 'ARCHY', 205, Object.assign({ I: 'Someone' }, MW10)); };
      let x = mk('ed.archy@uw.edu', want);
      assert.deepStrictEqual([x.ok, x.message, notes, nlock], [false, 'A row of ARCHY 2027-28 changed while the planner checked the year, so it was not marked ready. Try again in a moment.', null, ['try 10000', 'release']],
        'a row changed meanwhile');
      // Sorted meanwhile: the same rows, so the year is marked.
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r205, r310b];
      nlock.length = 0;
      onLock = () => { const tb = nfiles[ids.ARCHY]['2027-28']; tb.splice(1, 2, tb[2], tb[1]); };
      x = mk('ed.archy@uw.edu', want);
      onLock = null;
      assert.deepStrictEqual([x.ok, x.message, x.already], [true, 'Marked ARCHY 2027-28 ready to submit. Everyone who opens the planner sees the mark, with your email.', undefined], 'marked, though the tab was sorted');
      const mark1 = x.mark;
      assert.deepStrictEqual(mark1, { id: mark1.id, at: mark1.at, when: '2026-12-17', who: 'ed.archy@uw.edu', sheet: 'ARCHY', year: '2027-28' }, 'the mark, for the page');
      assert.deepStrictEqual(nlock, ['try 10000', 'release'], 'under the lock');
      const fp1 = JSON.stringify({ 'AU 2027 ARCHY 205 A': [dg(r205)], 'AU 2027 ARCHY 310 A': [dg(r310b)] });
      assert.deepStrictEqual(notes.rows[1].filter((v, i) => i !== 1), [mark1.id, 'ed.archy@uw.edu', 'Ready', 'ARCHY', '2027-28', '', '', 'Ready | ARCHY | 2027-28', '2 rows', '', fp1, '', ''], 'the Ready row, with a copy of the rows');
      assert(typeof notes.rows[1][1].getTime === 'function' && notes.rows[1][1].getTime() === mark1.at, 'When is the time');
      assert.deepStrictEqual(Array.from({ length: 14 }, (_, j) => notes.formats['2,' + (j + 1)]), ['@', 'yyyy-mm-dd hh:mm'].concat(Array(12).fill('@')), 'every cell is text but the time');
      // Asked again (two pages): no second row.
      x = mk('owner@uw.edu', want);
      assert.deepStrictEqual([x.ok, x.already, x.message, x.mark.id, notes.rows.length], [true, true, 'ARCHY 2027-28 was marked ready already, by ed.archy@uw.edu on 2026-12-17.', mark1.id, 2], 'marked already');
      // Every visitor sees the mark, with the email (Ben, 17 December 2026).
      pd = rd('student@uw.edu');
      assert.deepStrictEqual(pd.ready, { mark: mark1, changed: [] }, 'the mark for a viewer, with nothing changed');

      // Changes after the mark: ARCHY 205 in the sheet, ARCHY 310 through the planner, ARCHY 234 added through the
      // planner. Planner changes rows before the mark, or for another tab or sheet, name no one.
      const later = new Date(mark1.at + 60000), earlier = new Date(mark1.at - 3600000);
      const r205b = course('AU', 2027, 'ARCHY', 205, Object.assign({ I: 'Someone' }, MW10));
      const r310c = course('AU', 2027, 'ARCHY', 310, Object.assign({ M: 35 }, MWF930));
      const r234 = course('AU', 2027, 'ARCHY', 234, TTH1);
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r310c, r234, r205b];
      logRows.push(['When', 'Who', 'Sheet', 'Tab', 'Row', 'Course', 'Field', 'Was', 'Now'],
        [earlier, 'early@uw.edu', 'ARCHY', '2027-28', 2, 'AU ARCHY 205 A', 'Instructor', 'TBA', 'Someone'],
        [later, 'tab@uw.edu', 'ARCHY', '2026-27', 2, 'AU ARCHY 205 A', 'Instructor', 'TBA', 'Someone'],
        [later, 'sheet@uw.edu', 'ANTH', '2027-28', 2, 'AU ARCHY 205 A', 'Instructor', 'TBA', 'Someone'],
        [later, 'ed.archy@uw.edu', 'ARCHY', '2027-28', 3, 'AU ARCHY 310 A', 'Enrollment', '40', '35'],
        [later, 'owner@uw.edu', 'ARCHY', '2027-28', 3, ' au  archy 310 a ', 'Enrollment', '35', '35'],
        [later, 'ed.archy@uw.edu', 'ARCHY', '2027-28', 3, 'AU ARCHY 310 A', 'Enrollment', '35', '35'],
        ['', 'blank@uw.edu', 'ARCHY', '2027-28', 3, 'AU ARCHY 205 A', 'Enrollment', '35', '35'],
        [later, 'ed.archy@uw.edu', 'ARCHY', '2027-28', 4, 'AU ARCHY 234 A', 'Row added', 'blank row', 'Quarter: AU']);
      const changed1 = [{ name: 'AU 2027 ARCHY 205 A', kind: 'changed', who: [] }, { name: 'AU 2027 ARCHY 234 A', kind: 'added', who: ['ed.archy@uw.edu'] },
        { name: 'AU 2027 ARCHY 310 A', kind: 'changed', who: ['ed.archy@uw.edu', 'owner@uw.edu'] }];
      pd = rd('student@uw.edu');
      assert.deepStrictEqual(pd.ready, { mark: mark1, changed: changed1 }, 'changed since marked ready, with who changed each course through the planner');
      assert.deepStrictEqual(pd.ready.changed.map(V.readyItemText), ['AU 2027 ARCHY 205 A: changed in the sheet', 'AU 2027 ARCHY 234 A: added by ed.archy@uw.edu',
        'AU 2027 ARCHY 310 A: changed by ed.archy@uw.edu and owner@uw.edu'], 'as the page writes them');
      // The Planner changes columns are found by their headings.
      const moved = logRows.map(rw => [rw[5], rw[0], rw[1], rw[2], rw[3], rw[4], rw[6], rw[7], rw[8]]);
      logRows.splice(0, logRows.length, ...moved);
      assert.deepStrictEqual(rd('student@uw.edu').ready.changed, changed1, 'Planner changes columns found by heading');
      // A course removed.
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r234, r205b];
      assert.deepStrictEqual(rd('student@uw.edu').ready.changed.map(c => [c.name, c.kind]), [['AU 2027 ARCHY 205 A', 'changed'], ['AU 2027 ARCHY 234 A', 'added'], ['AU 2027 ARCHY 310 A', 'removed']], 'removed');
      // A copy that cannot be read: the mark, and no list.
      const keepFp = notes.rows[1][11];
      notes.rows[1][11] = 'not a copy';
      assert.deepStrictEqual(rd('student@uw.edu').ready, { mark: mark1, changed: [], broken: true }, 'a copy that cannot be read');
      notes.rows[1][11] = '[]';
      assert.strictEqual(rd('student@uw.edu').ready.broken, true, 'a list is not a copy either');
      notes.rows[1][11] = '{"AU 2027 ARCHY 205 A":"abc"}';
      assert.deepStrictEqual(rd('student@uw.edu').ready, { mark: mark1, changed: [], broken: true }, 'nor is one whose entries are not lists: the mark still shows');
      notes.rows[1][11] = keepFp;

      // Mark ready again.
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r310c, r234, r205b];
      nlock.length = 0;
      x = mk('owner@uw.edu', Object.assign({}, want, { again: 'not-the-mark' }));
      assert.deepStrictEqual([x.ok, x.message, notes.rows.length], [false, 'The Ready mark of ARCHY 2027-28 has changed since the page read it, so nothing was saved.' + reload, 2], 'again, with a mark the page did not read');
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r310c, r234, course('AU', 2027, 'ARCHY', 205, Object.assign({ I: 'Someone' }, MWF9))];
      x = mk('owner@uw.edu', Object.assign({}, want, { again: mark1.id }));
      assert.deepStrictEqual([x.ok, x.message, notes.rows.length], [false, 'ARCHY 2027-28 cannot be marked ready yet: 1 to fix in Autumn 2027.' + reload, 2], 'again, while P1 blocks');
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r310c, r234, r205b];
      nlock.length = 0;
      x = mk('owner@uw.edu', Object.assign({}, want, { again: mark1.id }));
      assert.deepStrictEqual([x.ok, x.message, x.mark.who, nlock], [true, 'Marked ARCHY 2027-28 ready again, with its rows as they are now.', 'owner@uw.edu', ['try 10000', 'release']], 'marked ready again');
      const mark2 = x.mark;
      assert.deepStrictEqual([notes.rows.length, notes.rows[2][0], notes.rows[2][9], notes.rows[2][11], notes.rows[2][12]],
        [3, mark2.id, '3 rows', JSON.stringify({ 'AU 2027 ARCHY 205 A': [dg(r205b)], 'AU 2027 ARCHY 234 A': [dg(r234)], 'AU 2027 ARCHY 310 A': [dg(r310c)] }), ''], 'a new row with a new copy');
      assert.deepStrictEqual([typeof notes.rows[1][12].getTime, notes.formats['2,13'], notes.rows[1][13]], ['function', 'yyyy-mm-dd hh:mm', 'owner@uw.edu'], 'the old mark ends, with who');
      pd = rd('ed.archy@uw.edu');
      assert.deepStrictEqual(pd.ready, { mark: mark2, changed: [] }, 'the new mark, with nothing changed since');
      // Of two marks not ended, the newer is in force.
      notes.rows.push(['old-open', earlier, 'ed.archy@uw.edu', 'Ready', 'ARCHY', '2027-28', '', '', 'Ready | ARCHY | 2027-28', '1 row', '', '{}', '', '']);
      notes.rows.push(['other-year', later, 'ed.archy@uw.edu', 'Ready', 'ARCHY', '2026-27', '', '', 'Ready | ARCHY | 2026-27', '1 row', '', '{}', '', '']);
      notes.rows.push(['other-sheet', later, 'ed.anth@uw.edu', 'Ready', 'ANTH', '2027-28', '', '', 'Ready | ANTH | 2027-28', '1 row', '', '{}', '', '']);
      notes.rows.push(['a-dismissal', later, 'ed.archy@uw.edu', 'Dismissed', 'ARCHY', '2027-28', 'AU 2027', 'O1', 'O1 | x', '', 'why', 'fp', '', '']);
      assert.strictEqual(rd('student@uw.edu').ready.mark.id, mark2.id, 'the newest mark of the sheet and year, of the Ready rows only');

      // Not ready.
      const notRefusals = [
        ['', { id: mark2.id }, 'The planner cannot see which account you are signed in with, so it saved nothing.'],
        ['student@uw.edu', { id: mark2.id }, 'You can view this plan but not change it, so you cannot take its Ready mark away.'],
        ['ed.archy@uw.edu', { id: '' }, 'The page did not say which Ready mark to take away, so nothing was saved.'],
        ['ed.archy@uw.edu', { id: 7 }, 'The page did not say which Ready mark to take away, so nothing was saved.'],
        ['ed.archy@uw.edu', { id: 'x'.repeat(65) }, 'The page did not say which Ready mark to take away, so nothing was saved.'],
        ['ed.archy@uw.edu', { id: 'id-none' }, 'That Ready mark is no longer on the Planner notes tab, so nothing was saved.' + reload],
        ['ed.archy@uw.edu', { id: 'a-dismissal' }, 'That Ready mark is no longer on the Planner notes tab, so nothing was saved.' + reload],
        ['ed.archy@uw.edu', { id: 'other-sheet' }, 'You may not change the ANTH planning sheet, so you cannot take its Ready mark away.'],
        ['ed.bioa@uw.edu', { id: mark2.id }, 'You may not change the ARCHY planning sheet, so you cannot take its Ready mark away.']
      ];
      notRefusals.forEach(([who, req, msg], i) => {
        const y = nr(who, req);
        assert.deepStrictEqual([y.ok, y.message, y.id], [false, msg, ''], 'Not ready refusal ' + i);
      });
      lockOk = false;
      assert.strictEqual(nr('ed.archy@uw.edu', { id: mark2.id }).message, 'Another change is being saved. Try again in a moment.', 'the lock is busy');
      lockOk = true;
      assert.deepStrictEqual([notes.rows[2][12], notes.rows[3][12], notes.rows[5][12], notes.rows[6][12]], ['', '', '', ''], 'the refusals ended nothing');
      nlock.length = 0;
      x = nr('ed.archy@uw.edu', { id: mark2.id });
      assert.deepStrictEqual([x, nlock], [{ ok: true, message: 'ARCHY 2027-28 is no longer marked ready.', id: mark2.id }, ['try 10000', 'release']], 'Not ready, under the lock');
      assert.deepStrictEqual([typeof notes.rows[2][12].getTime, notes.formats['3,13'], notes.rows[2][13], notes.formats['3,14']], ['function', 'yyyy-mm-dd hh:mm', 'ed.archy@uw.edu', '@'], 'Ended and Ended by');
      assert.deepStrictEqual(nr('owner@uw.edu', { id: mark2.id }), { ok: true, message: 'That Ready mark was taken away already.', id: mark2.id }, 'taken away already');
      assert.strictEqual(rd('student@uw.edu').ready.mark.id, 'old-open', 'the older mark not ended is in force again');
      assert.strictEqual(nr('owner@uw.edu', { id: 'old-open' }).ok, true, 'and ends the same way');
      assert.deepStrictEqual(rd('student@uw.edu').ready, { mark: null, changed: [] }, 'no mark now');

      // A copy too long for one cell is refused before the lock.
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r310c, r234, r205b, course('AU', 2027, 'ARCHY', 999, Object.assign({ F: 'A'.repeat(46000) }, TTH10))];
      nlock.length = 0;
      x = mk('ed.archy@uw.edu', want);
      assert.deepStrictEqual([x.ok, x.message, nlock, notes.rows.length], [false, 'ARCHY 2027-28 has too many rows for the Planner notes tab to keep a copy, so it was not marked ready.', [], 7], 'too long');
      nfiles[ids.ARCHY]['2027-28'] = [planHeads, r310c, r234, r205b];
      // A failed write: a plain sentence for the page, Google's text for the log only.
      notes.fail = true;
      logged.length = 0;
      x = mk('ed.archy@uw.edu', want);
      assert.deepStrictEqual([x.ok, x.message], [false, 'The year could not be marked ready. The script owner can see why in the script’s executions log.'], 'a failed write');
      assert(!JSON.stringify(x).includes('secret-detail') && logged.some(m => /secret-detail/.test(m)), 'the reason is logged, not sent');
      x = nr('ed.archy@uw.edu', { id: 'other-year' });
      assert.deepStrictEqual([x.ok, x.message], [false, 'The Ready mark could not be taken away. The script owner can see why in the script’s executions log.'], 'a failed Not ready');
      notes.fail = false;
      // A tab that cannot be read: no mark, a sentence that says so, and the plan.
      notes = badNotes;
      logged.length = 0;
      pd = rd('student@uw.edu');
      assert.deepStrictEqual([pd.error, !!pd.plan, pd.ready], ['', true, { mark: null, changed: [],
        error: 'Whether ARCHY 2027-28 is marked ready could not be read. The script owner can see why in the script’s executions log.' }], 'an unreadable Planner notes tab');
      assert(!JSON.stringify(pd).includes('secret-detail') && logged.some(m => /secret-detail/.test(m)), 'logged, not sent');
      nfiles[ids.ARCHY]['2027-28'] = rows0;
      nss.getSheetByName = keepGet;
    }

    ctx.SpreadsheetApp = keep.app;
    ctx.LockService = keep.lock;
    ctx.Utilities = keep.util;
  }

  ctx.PropertiesService = keepProps;
  delete ctx.LockService;

  ctx.SpreadsheetApp = savedApp;
  vm.runInContext('settingsCache_ = null', ctx);
  console.log('Planner plan (PlanModel.gs): ' + exact + ' + ' + keyed + ' Conflict Report rows and ' + compared + ' Data Check rows built alike; buildPlan_, request checks, summary, safe reply, savePlannerFields (access, checks, conflicts, lock, log; Instructor, Enrollment and Room Request: entry rules, plain text, formulas, read-back and undo), savePlannerMoves (' + moveRefusals.length + ' refusals, conflicts, Q, formulas, put back, partners), savePlannerRow (' + rowRefusals.length + ' refusals; remove, Put back, add, conflicts, types, undo, kept cells), savePlannerRows (several rows under one lock, the tab opened once, the first change not saved ends it, refusals of the whole call), dismissPlannerNote and bringBackPlannerNote (refusals, lock, rows, headings found by name, history, marks), markPlannerReady and endPlannerReady (blockers, refusals, lock, a copy of the rows, changes since and who made them, again, Not ready): all checks pass');
}

// ---------- Course planner, step 4: the grid (PlannerView.gs, PlannerPage.html) ----------
// Made-up sections: ARCHY 2027-28 with a P1 card, two cards side by side, a card with a partner on the ANTH sheet, a
// tray card with no shape, an (IS) row, a row in SU, and a course planned in 2026-27 for "New course".
{
  const E = R();
  const V = S('planView_')(E);
  const MWF = ['X', '', 'X', '', 'X'], MW = ['X', '', 'X', '', ''], TTH = ['', 'X', '', 'X', ''], NONE = ['', '', '', '', ''];
  let row = 1;
  const mk = (sheet, tab, q, number, days, start, end, more) => {
    const y0 = Number(tab.slice(0, 4)), r = ++row, section = (more && more.section) || 'A';
    return Object.assign({ id: sheet + '|' + tab + '!' + r, sheet, tab, row: r, quarter: q, year: String(q === 'AU' ? y0 : y0 + 1), y0,
      prefix: sheet, number: String(number), section, fullName: sheet + ' ' + number, label: [q, sheet, number, section].join(' '),
      title: 'Course ' + number, instructor: 'TBA', credits: '5', tas: '', readers: '', enrollment: '40', seats: 40, days: days.slice(),
      start, end, joint: '', room: '', rooms: [], roomRequested: false, exempt: false }, more || {});
  };
  const secs = [
    mk('ARCHY', '2027-28', 'AU', 205, MWF, 540, 590, { title: 'Introduction to Archaeology', instructor: 'Instructor A' }), // P1: 9:00
    mk('ARCHY', '2027-28', 'AU', 269, TTH, 600, 680, { instructor: 'Instructor B' }),
    mk('ARCHY', '2027-28', 'AU', 300, MW, 600, 680, { instructor: 'Instructor C' }),                                        // side by side
    mk('ARCHY', '2027-28', 'AU', 482, MW, 600, 680, { instructor: 'Instructor D' }),
    mk('ARCHY', '2027-28', 'AU', 486, TTH, 780, 860, { joint: 'with ANTH 486' }),                                           // partner on ANTH
    mk('ARCHY', '2027-28', 'AU', 361, NONE, null, null, { title: 'Lithic Analysis', seats: null, enrollment: '' }),          // tray, no shape
    mk('ARCHY', '2027-28', 'AU', 499, NONE, null, null, { title: 'Undergraduate Research (IS)' }),                          // never meets
    mk('ARCHY', '2027-28', 'SU', 299, NONE, null, null),                                                                     // no grid quarter
    mk('ARCHY', '2027-28', 'WI', 205, MWF, 570, 620),
    mk('ARCHY', '2026-27', 'AU', 317, TTH, 690, 770),                                                                        // last year's shape
    mk('ANTH', '2027-28', 'AU', 486, TTH, 780, 860),
    mk('ANTH', '2027-28', 'AU', 101, MWF, 545, 595),                                                                         // P1 on ANTH only
    mk('ARCHY', '2027-28', 'AU', 410, ['', '', '', '', 'X'], 960, 1000, { instructor: 'Instructor A' })                     // 40 minutes, Fri
  ];
  const [a1, a2, a3, a4, a5, a6, a7, a8, a9, , n1, n2, a10] = secs;
  const genEdRows = [['ARCHY 205', 'SSc', '', '', 'Introduction to Archaeology'], ['ARCHY 317', 'SSc', '', '', 'Archaeology of Food'],
    ['ARCHY 361', '', '', '', 'Lithic Analysis'], ['ARCHY 361', 'NSc', '', '', 'Lithic Analysis'], ['ANTH 100', 'SSc', '', '', 'Anthropology'], ['BIO A 201', 'NSc', '', '', 'Human Evolution']];
  const plan = { year: '2027-28', y0: 2027, years: ['2026-27', '2027-28'], focus: 'ARCHY', sheets: ['ANTH', 'ARCHY', 'BIO A'], tabs: ['2026-27', '2027-28'],
    sections: secs, notes: [], summary: {},
    settings: { prefixes: ['ANTH', 'ARCHY', 'BIO A'], options: [], genEd: [], genEdRows, planYears: { ARCHY: [2026, 2027], ANTH: [2027] }, planY0: 2027,
      movable: ['ANTH', 'ARCHY', 'BIO A'] } };
  const AU = V.terms(plan)[0];

  // Terms, levels, sorting.
  assert.deepStrictEqual(plain(V.terms(plan)).map(t => [t.term, t.label]), [['AU 2027', 'Autumn 2027'], ['WI 2028', 'Winter 2028'], ['SP 2028', 'Spring 2028']]);
  assert.deepStrictEqual(V.terms({ y0: null }).length, 0, 'no year, no terms');
  assert.deepStrictEqual(['205', '2xx', '569/5xx', '600', '710', 'xxx', '099', ''].map(x => V.level({ number: x })), [200, 200, 500, 500, 500, 0, 0, 0], 'levels');
  const au = plain(V.sortCards(plan, secs, 'AU'));
  assert.deepStrictEqual(au.grid.map(c => c.id), [a1, a2, a3, a4, a5, a10].map(c => c.id), 'placed ARCHY cards, by start');
  assert.deepStrictEqual([au.tray.map(c => c.id), au.noMeeting.map(c => c.id)], [[a6.id], [a7.id]], 'the tray, and the (IS) row apart');
  assert.deepStrictEqual(au.other.map(o => [o.card.id, o.reason]), [[a8.id, 'Its quarter, SU, is not AU, WI or SP.']], 'a row in no grid quarter is listed with the reason');
  assert.deepStrictEqual(plain(V.sortCards(plan, secs, 'WI')).grid.map(c => c.id), [a9.id], 'Winter');
  assert.deepStrictEqual([V.trayReason(a6), V.trayReason({ days: MW, start: null }), V.trayReason({ days: NONE, start: 600 }), V.trayReason({ days: MW, start: 600, end: null })],
    ['No days or times yet.', 'No start time yet.', 'No days yet.', 'No end time yet.']);

  // Range and lanes.
  assert.deepStrictEqual(plain(V.range(au.grid)), { from: 480, to: 1080 }, '8:00 AM to 6:00 PM');
  assert.deepStrictEqual(plain(V.range([{ start: 455, end: 505 }, { start: 1290, end: 1400 }])), { from: 450, to: 1410 }, 'widened by half hours to fit');
  const mon = plain(V.boxes(au.grid)).filter(b => b.day === 0).map(b => [b.id, b.lane, b.lanes]);
  assert.deepStrictEqual(mon, [[a1.id, 0, 1], [a3.id, 0, 2], [a4.id, 1, 2]], 'two cards at once sit side by side');
  assert.strictEqual(plain(V.boxes(au.grid)).length, 3 + 2 + 2 + 2 + 2 + 1, 'a box for each day a card meets');
  const chain = [{ id: 'x', days: MW, start: 600, end: 680 }, { id: 'y', days: MW, start: 630, end: 710 }, { id: 'z', days: MW, start: 680, end: 740 }, { id: 'w', days: MW, start: 800, end: 850 }];
  assert.deepStrictEqual(plain(V.boxes(chain)).filter(b => b.day === 0).map(b => [b.id, b.lane, b.lanes]), [['x', 0, 2], ['y', 1, 2], ['z', 0, 2], ['w', 0, 1]],
    'a run of overlaps shares its lanes; a card starting as another ends takes its lane');

  // What a tap does (PLAN.md): the day tapped picks the days.
  const tap = (shape, chosen) => [0, 1, 2, 3, 4].map(d => { const x = V.tapPattern(shape, d, chosen); return x ? E.dayName(x) : null; });
  assert.deepStrictEqual(tap({ meetings: 2, days: [] }, null), ['M/W', 'T/Th', 'M/W', 'T/Th', 'W/F'], 'two meetings: Mon or Wed M/W, Tue or Thu T/Th, Fri W/F');
  assert.deepStrictEqual(tap({ meetings: 2, days: [] }, [0, 4]), ['M/F', 'T/Th', 'M/W', 'T/Th', 'M/F'], 'chosen days win when they have the day tapped');
  assert.deepStrictEqual(tap({ meetings: 3, days: [] }, null), ['M/W/F', null, 'M/W/F', null, 'M/W/F'], 'three meetings: M/W/F, and no cell on Tue or Thu');
  assert.deepStrictEqual(tap({ meetings: 1, days: [] }, null), ['M', 'T', 'W', 'Th', 'F'], 'one meeting: the day tapped');
  assert.deepStrictEqual(tap({ meetings: 4, days: [0, 1, 2, 3] }, null), ['M/T/W/Th', 'M/T/W/Th', 'M/T/W/Th', 'M/T/W/Th', null], 'four meetings keep their days');
  assert.deepStrictEqual(plain(V.defaultPattern(E.shapeOf(a2), a2)), [1, 3], 'a card starts with its own days chosen');
  const mtw = Object.assign({}, a1, { days: ['X', 'X', 'X', '', ''], start: 570, end: 620 }), big = Object.assign({}, a3, { seats: 300 });
  assert.deepStrictEqual([mtw, Object.assign({}, mtw, { start: 930, end: 980 }), Object.assign({}, mtw, { exempt: true }), big, Object.assign({}, big, { seats: 40, days: NONE, start: null, end: null, length: 80, meetings: 2 })]
    .map(c => E.dayName(plain(V.defaultPattern(E.shapeOf(c), c)))), ['M/W/F', 'M/T/W', 'M/T/W', 'T/Th', 'M/W'],
    'its own days only where P2 allows them: not M/T/W before 2:30 in a general-assignment room; T/Th for 300 seats');

  // The cells: a lit cell lands on a lit placement with the card on the day tapped; a dim cell is a dim placement.
  let cellsChecked = 0;
  const shapes = [a1, a2, a3, a5, Object.assign({}, a6, { length: 80, meetings: 2 }), Object.assign({}, a6, { length: 170, meetings: 1 }),
    Object.assign({}, a2, { exempt: true }), Object.assign({}, a1, { days: ['X', 'X', 'X', 'X', ''], start: 900, end: 950 })];
  shapes.forEach(c => {
    const shape = E.shapeOf(c), places = E.placements(c, secs, plan.settings);
    [null, V.defaultPattern(shape)].concat(V.patterns(shape, places).map(p => p.days)).forEach(chosen => {
      V.cells(c, places, chosen, { from: 480, to: 1080 }).forEach(cell => {
        const p = cell.placement, on = E.meetingDays(p.days);
        assert(on.includes(cell.day) && p.start === cell.start, 'a cell is on a day the card would meet, at its start');
        if (cell.state === 'lit') {
          assert(p.lit, 'a lit cell is a lit placement');
          const m = p.moves.find(x => x.id === c.id);
          assert(m && E.meetingDays(m.days).includes(cell.day) && m.start === cell.start, 'a lit cell moves the card to the day and start tapped');
        }
        if (cell.state === 'dim') assert(!p.lit && p.reason, 'a dim cell is a dim placement, with its reason');
        cellsChecked++;
      });
    });
  });
  assert(cellsChecked > 1000, 'enough cells checked: ' + cellsChecked);
  const exemptCells = V.cells(Object.assign({}, a2, { exempt: true }), E.placements(Object.assign({}, a2, { exempt: true }), secs, plan.settings), [1, 3], { from: 480, to: 1080 });
  assert(exemptCells.every(c => c.state !== 'dim'), 'an exempt room lights every cell');
  const a1Places = E.placements(a1, secs, plan.settings);
  assert.deepStrictEqual(plain(V.moveTo(a1, a1Places, [0, 2, 4]).filter(p => p.start < 870).map(p => p.start)), [510, 570, 630, 690, 750, 810], 'Move to: the lit starts on the chosen days');
  assert.deepStrictEqual(plain(V.patterns(E.shapeOf(a1), a1Places)).length, 10, 'a day-pattern button for each set of three days');
  assert.deepStrictEqual(V.patterns(E.shapeOf(Object.assign({}, a1, { days: ['X', 'X', 'X', 'X', ''] })), []).length, 0, 'none for four meetings');
  assert.strictEqual(V.slotLabel(MWF, 630, 680), 'M/W/F 10:30 AM to 11:20 AM');
  assert.deepStrictEqual([V.timeLabel(480), V.timeLabel(720), V.timeLabel(810), V.timeLabel(0)], ['8:00 AM', '12:00 PM', '1:30 PM', '12:00 AM']);
  assert.strictEqual(V.markerText({ markers: [{ rule: 'O4' }, { rule: 'O5' }, { rule: 'O4' }] }), 'room in use, instructor busy');

  // History: a step and its undo give back the same sections; Redo applies it again; a new step clears Redo.
  const p630 = a1Places.find(p => p.start === 630 && p.label === 'M/W/F');
  const s1 = V.moveStep(secs, p630.moves, 'move ARCHY 205 A');
  const moved = V.applyStep(secs, s1, 'after');
  assert.deepStrictEqual([moved[0].start, moved[0].end, secs[0].start], [630, 680, 540], 'a step changes a copy');
  let h = V.record({ past: [], future: [] }, s1);
  const u = V.undo(h, moved);
  assert.deepStrictEqual(plain(u.sections), plain(secs), 'undo gives back the sections');
  const r1 = V.redo(u.history, u.sections);
  assert.deepStrictEqual(plain(r1.sections), plain(moved), 'redo applies the step again');
  assert.strictEqual(V.redo(r1.history, r1.sections), null, 'nothing more to redo');
  assert.strictEqual(V.record(u.history, s1).future.length, 0, 'a new step clears Redo');
  const partnerMove = E.placements(a5, secs, plan.settings).find(p => p.start === 870 && p.label === 'T/Th');
  const s2 = V.moveStep(secs, partnerMove.moves, 'move ARCHY 486 A');
  assert.deepStrictEqual(plain(V.offSheet(plan, secs, s2)), ['ANTH 486 A (ANTH sheet)'], 'a partner on a sheet the grid does not draw is named');
  const shaped = V.applyStep(secs, V.shapeStep(a6, V.SHAPES[1], 'give'), 'after').find(c => c.id === a6.id);
  assert.deepStrictEqual([shaped.length, shaped.meetings, E.shapeOf(shaped).length], [80, 2, 80], 'a shape step gives a card a length and meetings');

  // The rules panel, badges and the status line.
  const res = plain(V.results(plan, secs, AU));
  assert.deepStrictEqual(res.map(r => r.rule + ':' + r.sections.length), ['P1:1', 'O2:0'], 'P1 for ARCHY 205, then "O2 not checked"; P1 for ANTH 101 alone is not shown');
  assert.deepStrictEqual(plain(V.badges(res))[a1.id], { must: 1, think: 0 });
  const auCounts = V.counts(res, au);
  assert.deepStrictEqual(plain(auCounts), { must: 1, think: 1, waiting: 1 });
  assert.deepStrictEqual(plain(V.status(plan, AU, auCounts, { must: 1, think: 1, waiting: 2 })), { text: 'Autumn 2027: 1 to fix, 1 to look at, 1 waiting for a time.', good: false });
  assert.deepStrictEqual(plain(V.status(plan, AU, { must: 0, think: 1, waiting: 0 }, { must: 2, think: 1, waiting: 0 })),
    { text: 'Every ARCHY section in Autumn 2027 is placed, and nothing must be fixed. 1 to look at.', good: true }, 'green for the quarter');
  assert.deepStrictEqual(plain(V.status(plan, AU, { must: 0, think: 0, waiting: 0 }, { must: 0, think: 0, waiting: 0 })),
    { text: 'Every ARCHY section in 2027-28 is placed, and nothing must be fixed.', good: true }, 'green for the year');

  // New course: the catalog, and a new card with the length and days of the latest tab that had the course.
  const names = list => plain(list).map(x => x.fullName + ' ' + x.title);
  assert.deepStrictEqual(names(V.catalog(plan, '', 12).list), ['ARCHY 205 Introduction to Archaeology', 'ARCHY 317 Archaeology of Food', 'ARCHY 361 Lithic Analysis'], 'ARCHY courses, each once');
  assert.deepStrictEqual(names(V.catalog(plan, 'FOOD', 12).list), ['ARCHY 317 Archaeology of Food'], 'by title, any case');
  assert.deepStrictEqual(names(V.catalog(plan, 'archy  3', 12).list), ['ARCHY 317 Archaeology of Food', 'ARCHY 361 Lithic Analysis'], 'by course ID');
  assert.deepStrictEqual(plain(V.catalog(plan, '', 1)), { list: [{ fullName: 'ARCHY 205', number: '205', title: 'Introduction to Archaeology' }], total: 3 }, 'a limit, with the total');
  assert.deepStrictEqual(names(V.catalog(Object.assign({}, plan, { focus: 'BIO A' }), '', 12).list), ['BIO A 201 Human Evolution'], 'BIO A, with its space');
  const c317 = plain(V.newCard(plan, secs, { fullName: 'ARCHY 317', number: '317', title: 'Archaeology of Food' }, 'AU', 1));
  assert.deepStrictEqual([c317.id, c317.section, c317.days, c317.start, c317.length, c317.meetings, c317.from, c317.instructor, c317.year, c317.label],
    ['new|ARCHY|2027-28|1', 'A', TTH, null, 80, 2, 'AU 2026', 'TBA', '2027', 'AU ARCHY 317 A'], 'ARCHY 317: T/Th, 80 minutes, from AU 2026');
  const c205 = plain(V.newCard(plan, secs, { fullName: 'ARCHY 205', number: '205', title: 'Introduction to Archaeology' }, 'AU', 2));
  assert.deepStrictEqual([c205.section, c205.length, c205.from], ['B', 50, 'WI 2028'], 'section B beside A; the latest tab and quarter with a time');
  const c361 = plain(V.newCard(plan, secs, { fullName: 'ARCHY 361', number: '361', title: 'Lithic Analysis' }, 'AU', 3));
  assert.deepStrictEqual([c361.length, c361.meetings, c361.from, E.shapeOf(c361)], [null, null, '', null], 'never planned with a time: no shape');
  assert.deepStrictEqual(['roomRequest' in c317, c317.assignedRoom], [false, ''], 'no Room Request column on the tab: none on the new card');
  const withAsk = secs.map(c => c.sheet === 'ARCHY' && c.tab === '2027-28' ? Object.assign({}, c, { roomRequest: '' }) : c);
  assert.strictEqual(plain(V.newCard(plan, withAsk, { fullName: 'ARCHY 317', number: '317', title: 'Archaeology of Food' }, 'AU', 4)).roomRequest, '', 'with the column: a blank room request');
  assert(V.sortCards(plan, secs.concat([c317]), 'AU').tray.some(c => c.id === c317.id), 'a new card waits in the tray');
  assert(Array.isArray(E.scheduleChecks(secs.concat([c317]), plan.settings)) && Array.isArray(E.linkedCourses(secs.concat([c317]), plan.settings.prefixes)), 'the rules run with a new card');

  // Ghost cards (step 7; Ben, 20 December 2026): the list for a quarter, from getPlannerGhosts' rows, and the card Use this makes.
  const older = { tab: '2025-26', ghosts: [
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: MW, start: 810, end: 920 },          // 0: a ghost
    { quarter: 'AU', prefix: 'ARCHY', number: '205', section: 'A', days: MWF, start: 540, end: 590 },         // 1: AU 2027 has ARCHY 205
    { quarter: 'AU', prefix: 'ANTH', number: '101', section: 'A', days: MWF, start: 540, end: 590 },          // 2: another prefix
    { quarter: 'WI', prefix: 'ARCHY', number: '300', section: 'A', days: MW, start: 600, end: 680 },          // 3: Winter's list
    { quarter: 'AU', prefix: 'ARCHY', number: '373', section: 'A', days: TTH, start: 780, end: 860 },         // 4: not in the catalog
    { quarter: 'SP', prefix: 'ARCHY', number: '317', section: 'C', days: NONE },                              // 5: no time; nulls dropped
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'B', days: MW, start: 810, end: 920 },          // 6: a second section
    { quarter: 'AU', prefix: 'ARCHY', number: '210', section: '', days: MW, start: 600 },                     // 7: no end: no time
    { quarter: 'AU', prefix: 'BIO A', number: '201', section: 'A', days: TTH, start: 600, end: 680 }] };      // 8: another prefix
  const gIds = list => plain(list).map(x => x.id.split('|')[3]);
  const auGhosts = plain(V.ghosts(plan, secs, older, 'AU'));
  assert.deepStrictEqual(gIds(auGhosts), ['7', '0', '6', '4'], 'Autumn: the sheet\'s rows whose course Autumn 2027 lacks, by number and section');
  assert.deepStrictEqual(auGhosts[1], { id: 'ghost|ARCHY|2025-26|0', quarter: 'AU', number: '317', fullName: 'ARCHY 317', section: 'A', name: 'ARCHY 317 A',
    days: MW, start: 810, end: 920, timed: true, slot: 'M/W 1:30 PM to 3:20 PM', term: 'AU 2025', title: 'Archaeology of Food', inCatalog: true, elsewhere: [], moved: false, order: 0 },
    'a ghost: its old slot and term, and the catalog title');
  assert.deepStrictEqual([auGhosts[0].timed, auGhosts[0].slot, auGhosts[0].start, auGhosts[0].end, auGhosts[0].name], [false, '', 600, null, 'ARCHY 210'],
    'a start with no end is no time; no section, no letter');
  assert.deepStrictEqual(plain(V.ghosts(plan, secs, { tab: '2025-26', ghosts: [{ quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'D', days: NONE, start: 810, end: 920 },
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'E', days: MW, start: 920, end: 810 }] }, 'AU'))
    .map(x => [x.section, x.timed, x.slot]), [['D', false, ''], ['E', false, '']], 'times with no day, or an end before the start, are no time');
  assert.deepStrictEqual([auGhosts[3].title, auGhosts[3].inCatalog], ['', false], 'not in the catalog');
  const wiGhosts = plain(V.ghosts(plan, secs, older, 'WI')), spGhosts = plain(V.ghosts(plan, secs, older, 'SP'));
  assert.deepStrictEqual([gIds(wiGhosts), wiGhosts[0].elsewhere, wiGhosts[0].moved, wiGhosts[0].term], [['3'], ['Autumn 2027'], true, 'WI 2026'], 'Winter: ARCHY 300, which 2027-28 has in Autumn');
  assert.deepStrictEqual([gIds(spGhosts), spGhosts[0].timed, spGhosts[0].start, spGhosts[0].end, spGhosts[0].slot, spGhosts[0].term],
    [['5'], false, null, null, '', 'SP 2026'], 'Spring: a row with no time, its missing start and end read as none');
  assert.deepStrictEqual([V.ghosts(plan, secs, null, 'AU').length, V.ghosts(plan, secs, { tab: '2025-26', ghosts: [] }, 'AU').length,
    V.ghosts(Object.assign({}, plan, { y0: null }), secs, older, 'AU').length, V.ghosts(plan, secs, older, 'SU').length], [0, 0, 0, 0], 'no rows, no year or no grid quarter: none');
  const bioPlan = Object.assign({}, plan, { focus: 'BIO A' });
  assert.deepStrictEqual(gIds(V.ghosts(bioPlan, secs, older, 'AU')), ['8'], 'on the BIO A page, BIO A\'s rows: a prefix with a space');
  assert.deepStrictEqual(plain(V.ghosts(bioPlan, secs, older, 'AU'))[0].title, 'Human Evolution', 'and its catalog title');
  // Use this: a new card as New course makes one, with the ghost's own days and length; nothing else from the older row.
  const g317 = plain(V.ghostCard(plan, secs, auGhosts[1], 7));
  assert.deepStrictEqual([g317.id, g317.section, g317.days, g317.start, g317.end, g317.length, g317.meetings, g317.from, g317.instructor, g317.title, g317.quarter, g317.year, g317.added],
    ['new|ARCHY|2027-28|7', 'A', MW, null, null, 110, 2, 'AU 2025', 'TBA', 'Archaeology of Food', 'AU', '2027', true],
    'ARCHY 317 from its 2025-26 row: M/W, 110 minutes, where New course would take T/Th and 80 from 2026-27');
  assert.deepStrictEqual(plain(E.shapeOf(g317)), { length: 110, meetings: 2, days: [0, 2] }, 'its shape');
  const gNone = plain(V.ghostCard(plan, secs, spGhosts[0], 8));
  assert.deepStrictEqual([gNone.days, gNone.length, gNone.meetings, gNone.from, E.shapeOf(gNone), gNone.quarter, gNone.section],
    [NONE, null, null, '', null, 'SP', 'A'], 'a ghost with no time: no shape, though ARCHY 317 had one in 2026-27');
  assert.deepStrictEqual(plain(V.ghostCard(plan, secs, Object.assign({}, auGhosts[1], { days: ['x', '', ' x', '', ''] }), 9)).days, MW, 'lower-case day marks give X days');
  // The list follows the cards: the course added takes away both of its sections' ghosts, and Undo brings them back.
  const addG = V.addStep(g317, 'add ARCHY 317 A to Autumn 2027');
  let hg = V.record({ past: [], future: [] }, addG);
  const withG = V.applyStep(secs, addG, 'after');
  assert.deepStrictEqual(gIds(V.ghosts(plan, withG, older, 'AU')), ['7', '4'], 'ARCHY 317 added: neither section is a ghost');
  assert.deepStrictEqual(gIds(V.ghosts(plan, V.undo(hg, withG).sections, older, 'AU')), ['7', '0', '6', '4'], 'Undo: both come back');
  const ghostless = secs.filter(c => !(c.fullName === 'ARCHY 205' && c.quarter === 'AU'));
  assert.deepStrictEqual(gIds(V.ghosts(plan, ghostless, older, 'AU')), ['1', '7', '0', '6', '4'], 'ARCHY 205 removed from Autumn: its row is a ghost again, first by number');
  assert.deepStrictEqual(gIds(V.ghosts(plan, secs.map(c => c.sheet === 'ARCHY' && c.tab === '2027-28' ? c : Object.assign({}, c, { fullName: 'ARCHY 317', quarter: 'AU' })), older, 'AU')),
    ['7', '0', '6', '4'], 'only the focus sheet\'s plan-year cards count');
  // Use all (step 7; Ben, 21 December 2026): one group step that adds a card for each ghost in the catalog, except a
  // course the plan year has in a quarter 2025-26 did not (Ben, 23 December 2026); each card at its old days and times when that placement is lit and moves no other
  // card, else in the tray.
  const uaRows = genEdRows.concat([320, 321, 340, 350, 352, 360, 362].map(n => ['ARCHY ' + n, '', '', '', 'Course ' + n]));
  const uaPlan = Object.assign({}, plan, { settings: Object.assign({}, plan.settings, { genEdRows: uaRows }) });
  const anth350 = mk('ANTH', '2027-28', 'AU', 350, ['', 'x', '', ' x', ''], 780, 860, { joint: 'with ARCHY 350' });   // at the ghost's old time, in lower case
  const anth352 = mk('ANTH', '2027-28', 'AU', 352, MW, 600, 680, { joint: 'with ARCHY 352' });     // at another time
  const uaSecs = secs.concat([anth350, anth352, mk('ARCHY', '2027-28', 'WI', 360, MW, 600, 680)]);
  const uaOld = { tab: '2025-26', ghosts: [
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: MW, start: 810, end: 920 },   // 0: lit
    { quarter: 'AU', prefix: 'ARCHY', number: '320', section: 'A', days: MWF, start: 540, end: 590 },  // 1: P1, 50 minutes at 9:00
    { quarter: 'AU', prefix: 'ARCHY', number: '321', section: 'A', days: MW, start: 845, end: 955 },   // 2: off the half hour
    { quarter: 'AU', prefix: 'ARCHY', number: '340', section: 'A', days: NONE },                       // 3: no time
    { quarter: 'AU', prefix: 'ARCHY', number: '350', section: 'A', days: TTH, start: 780, end: 860 },  // 4: its partner, ANTH 350, already there
    { quarter: 'AU', prefix: 'ARCHY', number: '360', section: 'A', days: MW, start: 600, end: 680 },   // 5: 2027-28 has it in Winter
    { quarter: 'AU', prefix: 'ARCHY', number: '373', section: 'A', days: TTH, start: 780, end: 860 },  // 6: not in the catalog
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'C', days: MW, start: 810, end: 920 },   // 7: a second section, lit
    { quarter: 'AU', prefix: 'ARCHY', number: '205', section: 'A', days: MWF, start: 570, end: 620 },  // 8: Autumn 2027 has it
    { quarter: 'AU', prefix: 'ARCHY', number: '352', section: 'A', days: TTH, start: 780, end: 860 },  // 9: would move ANTH 352, its partner
    { quarter: 'AU', prefix: 'ARCHY', number: '362', section: 'A', days: NONE },                       // 10: Autumn and Winter
    { quarter: 'WI', prefix: 'ARCHY', number: '362', section: 'A', days: NONE }] };
  let uaN = 20;
  const ua = V.useAll(uaPlan, uaSecs, uaOld, 'AU', () => ++uaN);
  assert.deepStrictEqual(plain([ua.placed, ua.tray, ua.untimed, uaN]), [['ARCHY 317 A', 'ARCHY 317 B', 'ARCHY 350 A'], ['ARCHY 320 A', 'ARCHY 321 A', 'ARCHY 352 A'], ['ARCHY 340 A', 'ARCHY 362 A'], 28],
    'Autumn: three at their old times, one beside its partner; P1, a start off the half hour and a partner that would move go to the tray; two with no time; 360 left out');
  assert.deepStrictEqual(plain([ua.step.label, ua.step.steps.map(s => s.label)]), ['add the courses of 2025-26 to Autumn 2027 (Use all)',
    ['add ARCHY 317 A to Autumn 2027', 'add ARCHY 317 B to Autumn 2027', 'add ARCHY 320 A to Autumn 2027', 'add ARCHY 321 A to Autumn 2027', 'add ARCHY 340 A to Autumn 2027', 'add ARCHY 350 A to Autumn 2027',
      'add ARCHY 352 A to Autumn 2027', 'add ARCHY 362 A to Autumn 2027']],
    'one group of add steps, in the list\'s order; the second 317 is B');
  const uaCards = plain(ua.step.steps.map(s => s.added));
  assert.deepStrictEqual(uaCards.map(c => [c.id, c.section, c.days, c.start, c.end, c.length, c.meetings]), [
    ['new|ARCHY|2027-28|21', 'A', MW, 810, 920, 110, 2], ['new|ARCHY|2027-28|22', 'B', MW, 810, 920, 110, 2], ['new|ARCHY|2027-28|23', 'A', MWF, null, null, 50, 3],
    ['new|ARCHY|2027-28|24', 'A', MW, null, null, 110, 2], ['new|ARCHY|2027-28|25', 'A', NONE, null, null, null, null], ['new|ARCHY|2027-28|26', 'A', TTH, 780, 860, 80, 2],
    ['new|ARCHY|2027-28|27', 'A', TTH, null, null, 80, 2], ['new|ARCHY|2027-28|28', 'A', NONE, null, null, null, null]],
    'placed at the old days and times; in the tray with the old days and length; no shape for no time');
  assert.deepStrictEqual(uaCards.map(c => [c.instructor, c.title, c.from, c.tbd]).slice(0, 2), [['TBA', 'Archaeology of Food', 'AU 2025', [true, false]], ['TBA', 'Archaeology of Food', 'AU 2025', [true, false]]],
    'as ghostCard makes them');
  const uaAfter = V.applyStep(uaSecs, ua.step, 'after');
  assert.deepStrictEqual([uaAfter.length - uaSecs.length, gIds(V.ghosts(uaPlan, uaAfter, uaOld, 'AU'))], [8, ['5', '6']], 'the cards are in; the ghosts left are 360 and 373');
  assert.deepStrictEqual(plain(V.sortCards(uaPlan, uaAfter, 'AU').tray.filter(c => /^new/.test(c.id)).map(c => c.id.split('|')[3]).sort()), ['23', '24', '25', '27', '28'], 'five wait in the tray');
  assert.deepStrictEqual([anth350, anth352].map(c => { const x = uaAfter.find(y => y.id === c.id); return [x.days, x.start, x.end]; }), [[['', 'x', '', ' x', ''], 780, 860], [MW, 600, 680]], 'the partners stay as they were');
  // The order of presses does not matter: 2025-26 had ARCHY 362 in Autumn and Winter, so each press adds it.
  assert.deepStrictEqual([V.useAll(uaPlan, uaSecs, uaOld, 'WI', () => 0).untimed, V.useAll(uaPlan, uaAfter, uaOld, 'WI', () => 0).untimed].map(plain), [['ARCHY 362 A'], ['ARCHY 362 A']],
    'Winter adds ARCHY 362, alone or after Autumn\'s press');
  // 2025-26 had ARCHY 362 in Autumn and Winter. In Winter only, 2027-28 still lacks Autumn's; in Spring too, it has moved.
  const in362 = qs => uaSecs.concat(qs.map(q => mk('ARCHY', '2027-28', q, 362, MW, 600, 680)));
  const of362 = (qs, q) => plain(V.ghosts(uaPlan, in362(qs), uaOld, q)).filter(x => x.number === '362').map(x => [x.elsewhere, x.moved]);
  const uses362 = qs => plain(V.useAll(uaPlan, in362(qs), uaOld, 'AU', () => 0).untimed).includes('ARCHY 362 A');
  assert.deepStrictEqual([of362(['WI'], 'AU'), uses362(['WI'])], [[[['Winter 2028'], false]], true], 'in one of its two old quarters: Use all adds the other');
  assert.deepStrictEqual([of362(['SP'], 'AU'), uses362(['SP'])], [[[['Spring 2028'], true]], false], 'in a new quarter: left out');
  assert.deepStrictEqual([of362(['WI', 'SP'], 'AU'), uses362(['WI', 'SP'])], [[[['Winter 2028', 'Spring 2028'], true]], false], 'in an old quarter and a new one: left out');
  const uaH = V.record({ past: [], future: [] }, ua.step);
  const uaUndo = V.undo(uaH, uaAfter);
  assert.deepStrictEqual([plain(uaUndo.sections), uaUndo.step.label], [plain(uaSecs), 'add the courses of 2025-26 to Autumn 2027 (Use all)'], 'one Undo takes all eight back');
  assert.deepStrictEqual(plain(V.redo(uaUndo.history, uaUndo.sections).sections), plain(uaAfter), 'one Redo puts them back where they were');
  assert.deepStrictEqual(plain(V.stepParts(ua.step)), plain(ua.step.steps), 'a group\'s parts');
  assert.deepStrictEqual(plain(V.stepParts(ua.step.steps[0])), [plain(ua.step.steps[0])], 'a plain step is its own part');
  // A group is taken back in reverse: two removals come back in their places.
  const ur1 = V.removeStep(secs, a2.id, 'remove'), ur2 = V.removeStep(secs.filter(c => c.id !== a2.id), a3.id, 'remove');
  const both = V.groupStep([ur1, ur2], 'remove two');
  const bothAfter = V.applyStep(secs, both, 'after');
  assert.deepStrictEqual([bothAfter.length, plain(V.applyStep(bothAfter, both, 'before')).map(c => c.id)], [secs.length - 2, secs.map(c => c.id)], 'removed, and back in order');
  assert.deepStrictEqual(plain(V.removedCards({ past: [both], future: [] }, bothAfter).map(c => c.id)), [a2.id, a3.id], 'removedCards reads a group\'s parts');
  // Nothing to add: null.
  assert.deepStrictEqual([V.useAll(uaPlan, uaSecs, { tab: '2025-26', ghosts: [uaOld.ghosts[5]] }, 'WI', () => 0), V.useAll(uaPlan, uaSecs, null, 'AU', () => 0),
    V.useAll(uaPlan, uaSecs, { tab: '2025-26', ghosts: [uaOld.ghosts[5], uaOld.ghosts[6]] }, 'AU', () => 0)], [null, null, null], 'no rows, or only ghosts Use all leaves out: null');

  // Major options (Ben, 13 December 2026): roles on each card, the quarter's summary and C1 for the year.
  const optRows = [['ARCHY 300', 'ASCI', 'FALSE', 'TRUE', 'FALSE'], ['ARCHY 482', 'ASCI', 'FALSE', 'TRUE', 'FALSE'], ['ARCHY 482', 'IA', 'TRUE', 'FALSE', 'FALSE'],
    ['ARCHY 300', 'IA', 'FALSE', 'FALSE', 'TRUE'], ['ANTH 486', 'IA', 'FALSE', 'TRUE', 'FALSE'], ['BIO A 201', 'ASCI', 'TRUE', 'TRUE', 'FALSE'], ['ARCHY 205', 'IA', 'FALSE', 'FALSE', '']];
  const a3Row = [['Quarter', 'AU'], ['Course #', '300'], ['Instructor', 'Instructor C'], ['Course Notes', 'Lab fee\nwaived']];
  const optSecs = secs.map(c => c.id === a3.id ? Object.assign({}, c, { sheetRow: a3Row }) : c);
  // The option pages (Ben, 14 December 2026): ASCI's is https; IA's is not, so IA stays plain text.
  const optPlan = Object.assign({}, plan, { sections: optSecs, settings: Object.assign({}, plan.settings, { options: optRows }),
    links: { options: { ASCI: 'https://example.edu/options/asci', IA: 'http://example.edu/options/ia' } } });
  assert.deepStrictEqual(plain(V.cardOptions(optPlan, a3)), [{ option: 'ASCI', role: 'Reqd' }, { option: 'IA', role: 'Aprvd' }], 'ARCHY 300: Reqd in ASCI, Aprvd in IA');
  assert.deepStrictEqual([a3, a4, a5, a1].map(c => V.optionTag(optPlan, c)), ['Reqd ASCI', 'Core IA · Reqd ASCI', 'Reqd IA', ''],
    'tags: Core and Reqd only; ARCHY 486 through its joint ANTH 486; ARCHY 205 has no flag set');
  assert.deepStrictEqual(V.optionTag(optPlan, { fullName: 'BIO A 201', joint: '' }), 'Core ASCI', 'Core and Reqd both set: Core');
  assert.deepStrictEqual(V.optionTag(plan, a3), '', 'no Ref_Options rows, no tag');
  const dupPlan = Object.assign({}, optPlan, { settings: Object.assign({}, optPlan.settings, { options: [['ARCHY 300', 'ASCI', 'FALSE', 'FALSE', 'TRUE'],
    ['ARCHY 300', 'ASCI', 'FALSE', 'TRUE', 'FALSE'], ['ARCHY 300', 'ASCI', 'FALSE', 'FALSE', 'TRUE']] }) });
  assert.deepStrictEqual(plain(V.cardOptions(dupPlan, a3)), [{ option: 'ASCI', role: 'Reqd' }], 'several rows for one course and option: the strongest flag');
  const bio = mk('BIO A', '2027-28', 'AU', 201, NONE, null, null);
  assert.deepStrictEqual(plain(V.optionSummary(optPlan, secs.concat([bio]), AU)),
    [{ option: 'ASCI', required: ['ARCHY 300', 'ARCHY 482', 'BIO A 201'], approved: 0 }, { option: 'IA', required: ['ANTH 486', 'ARCHY 482'], approved: 1 }],
    'Autumn on every sheet: each course once, by name, BIO A with its space; a course with no time counts');
  assert.deepStrictEqual(plain(V.optionSummary(optPlan, secs, V.terms(plan)[1])), [{ option: 'ASCI', required: [], approved: 0 }, { option: 'IA', required: [], approved: 0 }], 'Winter has none');
  assert.deepStrictEqual(plain(V.optionSummary(plan, secs, AU)), [], 'no Ref_Options rows, no summary');
  // Each item also has the engine's result, for dismissing it (step 6, sixth part).
  // Who may dismiss or bring back a note (step 6, sixth part): an editor of one of its sheets; the owner for a
  // department note; never a viewer, whatever else the access says.
  assert.deepStrictEqual([
    V.mayDismiss({ editor: true, sheets: ['ARCHY'] }, false, ['ANTH', 'ARCHY']), V.mayDismiss({ editor: true, sheets: ['ARCHY'] }, false, 'ANTH, ARCHY'),
    V.mayDismiss({ editor: true, sheets: ['BIO A'] }, false, 'ANTH, ARCHY'), V.mayDismiss({ editor: false, sheets: ['ARCHY'] }, false, ['ARCHY']),
    V.mayDismiss({ editor: true, sheets: ['ARCHY'], isScriptUser: false }, true, []), V.mayDismiss({ editor: true, sheets: ['ARCHY'], isScriptUser: true }, true, []),
    V.mayDismiss({ editor: false, isScriptUser: true, sheets: [] }, true, []), V.mayDismiss(null, false, ['ARCHY']), V.mayDismiss({ editor: true, sheets: ['ARCHY'] }, false, '')],
    [true, true, false, false, false, true, false, false, false], 'mayDismiss: by sheet, by owner for a department note, never a viewer');
  const textOption = list => plain(list).map(m => ({ text: m.text, option: m.option, key: m.result.key }));
  assert.deepStrictEqual(textOption(V.coreCoverage(optPlan, secs)), [{ text: 'BIO A 201, a Core course of the ASCI option, is not planned in 2027-28.', option: 'ASCI', key: 'C1|2027-28|ASCI|BIOA 201' }], 'C1: BIO A 201 is not planned, with its option');
  assert.deepStrictEqual(textOption(V.coreCoverage(Object.assign({}, optPlan, { settings: Object.assign({}, optPlan.settings, { options: [] }) }), secs)),
    [{ text: 'Major-option requirements were not checked, because the Ref_Options tab is empty.', option: '', key: 'C1|not checked' }], 'C1 not checked: no option');
  assert.deepStrictEqual(textOption(V.coreCoverage(Object.assign({}, optPlan, { settings: Object.assign({}, optPlan.settings, { options: [['ARCHY 300', 'HEB', false, true, false]] }) }), secs)),
    [{ text: 'The HEB option has no Core courses in the Ref_Options tab, so its requirements were not checked.', option: 'HEB', key: 'C1|HEB|no core' }], 'C1 with no Core course: its option');
  assert.deepStrictEqual(plain(V.coreCoverage(optPlan, secs.filter(c => c.id !== a4.id))).length, 2, 'without ARCHY 482, two Core courses are missing');
  assert.strictEqual(V.markerText({ markers: [{ rule: 'O4' }, { rule: 'O2', value: 'ASCI' }, { rule: 'O2', value: 'ASCI, IA' }] }), 'room in use, another required course in ASCI, IA', 'an O2 marker names its options');

  // Card details: where the planner and the sheet have the card, its options, and the sheet row.
  const optA3 = optSecs.find(c => c.id === a3.id);
  assert.deepStrictEqual(plain(V.details(optPlan, optA3, optA3)), { name: 'ARCHY 300 A', title: 'Course 300', now: 'M/W 10:00 AM to 11:20 AM', sheet: '',
    options: [{ option: 'ASCI', role: 'Reqd' }, { option: 'IA', role: 'Aprvd' }], source: 'Row ' + a3.row + ' of the 2027-28 tab, ARCHY planning sheet', rows: a3Row, catalog: [], history: null, changes: ["Reading the requested changes\u2026"] });
  assert.deepStrictEqual(plain(V.details(optPlan, Object.assign({}, optA3, { start: 630, end: 710 }), optA3)).sheet, 'M/W 10:00 AM to 11:20 AM', 'moved in the planner: what the sheet still has');
  assert.deepStrictEqual(plain(V.details(optPlan, Object.assign({}, optA3, { days: NONE, start: null, end: null }), optA3)).now, 'no days or times yet', 'sent to the tray');
  const newDetails = plain(V.details(optPlan, c317, null));
  assert.deepStrictEqual([newDetails.source, newDetails.rows, newDetails.sheet], ['Added in the planner; not on the planning sheet', [], ''], 'a new card');
  assert.strictEqual(plain(V.details(optPlan, c317, Object.assign({}, c317, { row: 60 }))).source, 'Row 60 of the 2027-28 tab, ARCHY planning sheet', 'a new card once its row is written: the row from the sheet');
  assert.strictEqual(plain(V.details(optPlan, optA3, Object.assign({}, optA3, { row: 70 }))).source, 'Row 70 of the 2027-28 tab, ARCHY planning sheet', 'a card put back after the last row');
  const clearedDetails = plain(V.details(optPlan, Object.assign({}, optA3, { start: 630, end: 710 }), Object.assign({}, optA3, { present: false })));
  assert.deepStrictEqual([clearedDetails.source, clearedDetails.sheet, clearedDetails.rows, a3Row.length > 0],
    ['Removed from the planning sheet; the planner is writing its row again', '', [], true], 'a cleared row being written again: no sheet slot or sheet row');

  // Remove and Back to the tray: Undo gives back the same sections; removedCards lists what is gone.
  const rm = V.removeStep(secs, a3.id, 'remove ARCHY 300 A from the plan');
  const gone = V.applyStep(secs, rm, 'after');
  assert.deepStrictEqual([gone.length, gone.some(c => c.id === a3.id), V.removeStep(secs, 'nope', 'x')], [secs.length - 1, false, null], 'a remove step');
  let hr = V.record({ past: [], future: [] }, rm);
  assert.deepStrictEqual(plain(V.removedCards(hr, gone)).map(c => c.id), [a3.id], 'listed as removed');
  const ur = V.undo(hr, gone);
  assert.deepStrictEqual([plain(ur.sections), V.removedCards(ur.history, ur.sections).length], [plain(secs), 0], 'Undo puts it back in its place');
  const back = V.applyStep(gone, V.addStep(rm.removed, 'put back'), 'after');
  hr = V.record(hr, V.addStep(rm.removed, 'put back'));
  assert.deepStrictEqual([back.some(c => c.id === a3.id), V.removedCards(hr, back).length], [true, 0], 'put back: no longer listed');
  const ts = V.trayStep(a3, 'send ARCHY 300 A back to the tray');
  const trayed = V.applyStep(secs, ts, 'after').find(c => c.id === a3.id);
  assert.deepStrictEqual(plain([trayed.days, trayed.start, trayed.end, E.shapeOf(trayed)]), [NONE, null, null, { length: 80, meetings: 2, days: [] }], 'back in the tray with its length and meetings');
  assert(V.sortCards(plan, V.applyStep(secs, ts, 'after'), 'AU').tray.some(c => c.id === a3.id), 'it waits in the tray');
  const untrayed = V.applyStep(V.applyStep(secs, ts, 'after'), ts, 'before').find(c => c.id === a3.id);
  assert.deepStrictEqual(plain([untrayed.days, untrayed.start, untrayed.end]), [MW, 600, 680], 'Undo puts it back on the grid');
  const quizTray = V.trayStep(Object.assign({}, a3, { days: ['X', '', 'X', ' q ', 'Q'] }), 'send it back');
  assert.deepStrictEqual(plain(quizTray.changes[0].after.days), ['', '', '', 'q', 'Q'], 'the tray keeps a quiz-section day (Q)');

  // The view sent to the page: JSON text with no /, <, > or &, the same results in an empty context.
  const viewJson = S('plannerViewJson_')();
  assert(!/[\/<>&]/.test(viewJson), 'the view JSON has no /, <, > or &');
  assert.strictEqual(JSON.parse(viewJson), S('planView_').toString(), 'the view JSON parses back to the source');
  const freshCtx = vm.createContext({});
  const freshE = vm.runInContext('(' + S('planRules_').toString() + ')()', freshCtx);
  const freshV = vm.runInContext('(' + stripComments(JSON.parse(viewJson)) + ')', freshCtx)(freshE);
  assert.deepStrictEqual(plain(freshV.results(plan, secs, AU)), res, 'results: the same in an empty context, after comment stripping');
  assert.deepStrictEqual(plain(freshV.cells(a1, freshE.placements(a1, secs, plan.settings), [0, 2, 4], { from: 480, to: 1080 })),
    plain(V.cells(a1, a1Places, [0, 2, 4], { from: 480, to: 1080 })), 'cells: the same in an empty context');

  // doGet serves the grid at ?page=planner with the engine and the view as JSON text.
  let made = null;
  const out = { setTitle(t) { this.title = t; return this; }, setXFrameOptionsMode() { return this; } };
  ctx.HtmlService = { XFrameOptionsMode: { DEFAULT: 'DEFAULT' }, createTemplateFromFile: name => (made = { name, evaluate() { return out; } }) };
  vm.runInContext('settingsCache_ = { department: "Anthropology", prefixes: [] }', ctx);
  assert.strictEqual(S('doGet')({ parameter: { page: 'planner', prefix: 'ARCHY' } }), out, 'doGet returns the grid');
  assert.deepStrictEqual([made.name, out.title, made.engineJson, made.viewJson], ['PlannerPage', 'Anthropology Course Planner', S('plannerEngineJson_')(), viewJson]);
  vm.runInContext('settingsCache_ = null', ctx);

  // The page, run with a small fake document: what it draws, and what taps, Undo, Redo, fixes and New course do.
  const html = fs.readFileSync(path.join(DIR, 'PlannerPage.html'), 'utf8')
    .replace(/<\?!=\s*(\w+)\s*\?>/g, (m, k) => { assert(typeof made[k] === 'string', 'the template sets ' + k); return made[k]; });
  const scripts = [...html.matchAll(/<script(?: id="([\w-]+)")?( type="application\/json")?>([\s\S]*?)<\/script>/g)];
  assert.deepStrictEqual(scripts.map(m => m[1] || '-'), ['pl-engine', 'pl-view', '-'], 'the grid page has its three scripts in order');
  const mainScript = scripts[2][3];
  // The held card sits under the cells, so it never hides a slot it could move to.
  const z = re => Number((html.match(re) || [])[1]);
  assert(z(/\.holding \.card\.held \{[^}]*z-index: (\d+)/) < z(/\.cell \{[^}]*z-index: (\d+)/), 'the held card is under the cells');
  assert(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(mainScript), 'sheet text reaches the page only through textContent');
  const dropNulls = x => Array.isArray(x) ? x.map(dropNulls) : x && typeof x === 'object'
    ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null).map(([k, v]) => [k, dropNulls(v)])) : x;
  const runGrid = (strip, reply, serve) => {
    const doc = { activeElement: null, listeners: {}, addEventListener(type, f) { (this.listeners[type] = this.listeners[type] || []).push(f); } };
    // The page's body classes, and the pointer the page captures while dragging.
    const bodyClasses = new Set();
    doc.body = { classList: { add: c => bodyClasses.add(c), remove: c => bodyClasses.delete(c), contains: c => bodyClasses.has(c) } };
    doc.documentElement = { setPointerCapture: id => { doc.captured = id; } };
    class El {
      constructor(tag, id) { Object.assign(this, { tagName: tag, id: id || '', children: [], attrs: {}, style: {}, className: '', listeners: {}, hidden: false, disabled: false, value: '', type: '' }); }
      // A text box's value has no line breaks: a browser removes them.
      get value() { return this._value; }
      set value(v) { this._value = this.tagName === 'input' ? String(v).replace(/[\r\n]/g, '') : v; }
      // Text set with textContent is a text node, as in a browser: children appended later follow it.
      get textContent() { return this.children.map(c => c.textContent).join(''); }
      set textContent(v) { this.children = String(v) === '' ? [] : [{ textContent: String(v), all: () => [] }]; }
      appendChild(c) { this.children.push(c); return c; }
      setAttribute(k, v) { this.attrs[k] = String(v); }
      removeAttribute(k) { delete this.attrs[k]; }
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
      addEventListener(type, f) { (this.listeners[type] = this.listeners[type] || []).push(f); }
      // As in a browser, focus() blurs the element that had the focus, with nothing focused while its blur listeners
      // run and the new element as their relatedTarget, then fires the new element's focus listeners.
      focus() {
        const was = doc.activeElement;
        if (was === this) return;
        doc.activeElement = null;
        if (was && was.listeners) (was.listeners.blur || []).forEach(f => f.call(was, { type: 'blur', relatedTarget: doc.noRelatedTarget ? null : this }));
        doc.activeElement = this;
        (this.listeners.focus || []).forEach(f => f.call(this, { type: 'focus', relatedTarget: was || null }));
      }
      contains(x) { return this.all().includes(x); }
      // Where it is on the screen: a test that drags sets doc.rectOf; else nothing has a size.
      getBoundingClientRect() { return doc.rectOf ? doc.rectOf(this) : { left: 0, right: 0, top: 0, bottom: 0 }; }
      click() { assert(!this.disabled, 'a click on a disabled button'); (this.listeners.click || []).forEach(f => f.call(this, { type: 'click' })); }
      all() { return [this].concat(...this.children.map(c => c.all())); }
    }
    const els = {};
    const el = id => els[id] || (els[id] = new El('div', id));
    doc.getElementById = el;
    doc.createElement = tag => new El(tag);
    // The elements Tab can reach, in the page's order: the header, the Ready band, the note and save lines, the tray and
    // its lists, the grid, the panel, then the box.
    doc.querySelectorAll = () => ['quarters', 'undo', 'redo', 'readyBar', 'note', 'saveState', 'trayList', 'newCourse', 'newList', 'ghostBox', 'noMeetList', 'otherBox', 'removedBox', 'grid',
      'panelHead', 'panelBody', 'tip']
      .flatMap(id => el(id).all()).filter(e => /^(button|a|input|select|textarea|summary)$/.test(e.tagName));
    const runner = { withSuccessHandler(f) { this.ok = f; return this; }, withFailureHandler(f) { this.fail = f; return this; },
      getPlannerData(request) { this.request = plain(request); reply(this); },
      // The ghost list (step 7) waits for the test to answer it, as a save does.
      getPlannerGhosts(request) { (this.ghostReqs = this.ghostReqs || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); },
      // The requested changes (step 8): none, at once, unless the test holds the call to answer it itself.
      getPlannerChanges() { if (this.holdChanges) (this.changeReqs = this.changeReqs || []).push({ ok: this.ok, fail: this.fail }); else this.ok({ changes: [], error: '', ms: 1 }); },
      // A save waits for the test to answer it with runner.ok or runner.fail.
      savePlannerFields(request) { (this.saves = this.saves || []).push(plain(request)); },
      // So does a save of moves; each keeps its own handlers, so a test can answer an older one.
      savePlannerMoves(request) { (this.moves = this.moves || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); },
      // And a save of a whole row (removed, put back or added).
      savePlannerRow(request) { (this.rowSaves = this.rowSaves || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); },
      // And a save of several whole rows of one tab (Use all, and its Undo and Redo).
      savePlannerRows(request) { (this.rowsSaves = this.rowsSaves || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); },
      // And a dismissal, or a note brought back (step 6, sixth part).
      dismissPlannerNote(request) { (this.noteReqs = this.noteReqs || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); },
      bringBackPlannerNote(request) { (this.backReqs = this.backReqs || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); },
      // And a Ready mark made, or taken away ("Ready to submit").
      markPlannerReady(request) { (this.readyReqs = this.readyReqs || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); },
      endPlannerReady(request) { (this.endReqs = this.endReqs || []).push({ request: plain(request), ok: this.ok, fail: this.fail }); } };
    // Timers wait in a queue until the test runs them (flush), so a delay can be checked step by step.
    const timers = new Map(), intervals = new Map();
    let timerId = 0;
    const page = vm.createContext({ document: doc, google: { script: { run: runner, url: { getLocation: cb => cb({ parameter: { prefix: 'ARCHY' } }) } } },
      setTimeout: (f, ms) => { timers.set(++timerId, f); return timerId; }, clearTimeout: id => { timers.delete(id); },
      // Repeating timers run once each time the test calls tick.
      setInterval: (f, ms) => { intervals.set(++timerId, f); return timerId; }, clearInterval: id => { intervals.delete(id); } });
    page.window = page;
    const winListeners = {};
    page.addEventListener = (type, f) => { (winListeners[type] = winListeners[type] || []).push(f); };
    for (const [, id, isJson, text] of scripts) {
      let served = isJson || !strip ? text : stripComments(text);
      if (serve) served = serve(id, served);
      if (id) el(id).textContent = served;
      if (!isJson) vm.runInContext(served, page);
    }
    const find = (root, f) => root.all().filter(f);
    return {
      el, doc, runner,
      boxes: id => find(el('grid'), e => e.getAttribute('data-id') === id),
      cell: (day, start) => find(el('grid'), e => e.getAttribute('data-day') === String(day) && e.getAttribute('data-start') === String(start))[0],
      cells: () => find(el('grid'), e => /^cell /.test(e.className)),
      buttons: (id, re) => find(el(id), e => e.tagName === 'button' && re.test(e.textContent)),
      key: k => (doc.listeners.keydown || []).forEach(f => f({ key: k, preventDefault() {} })),
      fire: (e, type) => (e.listeners[type] || []).forEach(f => f.call(e, { type })),
      // A press of the pointer; with a target, on that element first, as a browser sends it.
      mouse: target => {
        if (target) (target.listeners.mousedown || []).forEach(f => f.call(target, { type: 'mousedown', target }));
        (doc.listeners.mousedown || []).forEach(f => f({ type: 'mousedown', target }));
      },
      mouseUp: () => (doc.listeners.mouseup || []).forEach(f => f({ type: 'mouseup' })),
      // A key pressed on an element: its keydown listeners, then the document's. True when the page prevented the default.
      press: (e, key, shiftKey) => {
        let prevented = false;
        const ev = { type: 'keydown', key, shiftKey: !!shiftKey, target: e, preventDefault() { prevented = true; } };
        (e.listeners.keydown || []).forEach(f => f.call(e, ev));
        (doc.listeners.keydown || []).forEach(f => f(ev));
        return prevented;
      },
      scroll: target => (winListeners.scroll || []).forEach(f => f({ type: 'scroll', target })),
      // True when leaving the page would ask first (beforeunload).
      leave: () => { let asked = false; (winListeners.beforeunload || []).forEach(f => f({ type: 'beforeunload', preventDefault() { asked = true; } })); return asked; },
      flush: () => { const due = [...timers.values()]; timers.clear(); due.forEach(f => f()); },
      tick: () => [...intervals.values()].forEach(f => f()), intervals: () => intervals.size,
      page, win: (type, ev) => (winListeners[type] || []).forEach(f => f(ev || { type })),
      type: (id, v) => { el(id).value = v; (el(id).listeners.input || []).forEach(f => f({})); }
    };
  };
  const owner = { email: 'owner@uw.edu', isScriptUser: true, sheets: ['ANTH', 'ARCHY', 'BIO A'], editor: true };
  const replyFor = (access, p) => dropNulls({ access, error: '', ms: 100, plan: Object.assign({}, p || plan, { settings: Object.assign({}, (p || plan).settings, { movable: access.sheets }) }) });
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner)));
    assert.deepStrictEqual(g.runner.request, { prefix: 'ARCHY', year: '' }, 'the page asks for the address\'s sheet' + tag);
    assert.strictEqual(g.el('title').textContent, 'Course planner · ARCHY · 2027-28' + '', 'the header' + tag);
    assert.deepStrictEqual(g.el('quarters').children.filter(b => b.tagName).map(b => [b.textContent, b.getAttribute('aria-pressed')]),
      [['Autumn 2027 · 1 to fix', 'true'], ['Winter 2028', 'false'], ['Spring 2028', 'false']], 'quarter buttons with must-fix counts' + tag);
    assert.strictEqual(g.el('status').textContent, 'Autumn 2027: 1 to fix, 1 to look at, 1 waiting for a time.', 'the status line' + tag);
    assert.deepStrictEqual([g.el('undo').disabled, g.el('redo').disabled], [true, true], 'nothing to undo yet');
    // The grid: a box per meeting day, by minutes at 2 px a minute, side by side when two overlap.
    assert.strictEqual(g.boxes(a1.id).length, 3, 'ARCHY 205 on M, W and F' + tag);
    assert.deepStrictEqual([g.boxes(a1.id)[0].style.top, g.boxes(a1.id)[0].style.height, g.boxes(a3.id)[0].style.width, g.boxes(a4.id)[0].style.left],
      ['120px', '100px', 'calc((100% - 10px) / 2)', 'calc(10px + (100% - 10px) * 1 / 2)'], 'two lanes in what the 10 px meter leaves' + tag);
    assert(/^ARCHY 205 A1Introduction to ArchaeologyInstructor A40 seats$/.test(g.boxes(a1.id)[0].textContent), 'a card: course, problem badge, title, instructor, seats: ' + g.boxes(a1.id)[0].textContent);
    assert.strictEqual(g.boxes(a1.id)[0].className, 'card lv200');
    assert(/M\/W\/F 9:00 AM to 9:50 AM, 1 must-fix$/.test(g.boxes(a1.id)[0].getAttribute('aria-label')), 'its label has the time');
    // Tray, no meeting time, rows the grid cannot show, and the panel.
    assert.strictEqual(g.el('trayHead').textContent, 'Waiting for a time (1)');
    assert.strictEqual(g.el('trayList').textContent, 'ARCHY 361 ALithic AnalysisTBASeats not setNo days or times yet. No length or days.');
    assert.deepStrictEqual([g.el('noMeetHead').textContent, g.el('noMeetList').textContent], ['No meeting time (1)', 'ARCHY 499 A Undergraduate Research (IS)']);
    assert.strictEqual(g.el('otherBox').textContent, 'Rows the grid cannot show (1)ARCHY 299 A, row ' + a8.row + ' of the 2027-28 tab. Its quarter, SU, is not AU, WI or SP.');
    assert.strictEqual(g.el('panelHead').textContent, 'Rules for ARCHY, Autumn 2027');
    const items = g.el('panelBody').all().filter(e => e.tagName === 'li');
    assert.deepStrictEqual(items.map(li => li.className), ['must', 'think'], 'must-fix first' + tag);
    // Each result names its rule, linked in a new tab to the page that explains it, with no code (Ben, 14 December 2026).
    const heads = items.map(li => li.children[0]);
    assert.deepStrictEqual(heads.map(h => [h.tagName, h.className, h.textContent]),
      [['span', 'rule', 'Must fix · Block schedule: start times'], ['span', 'rule', 'Think about it · Option courses at the same time']], 'rule names' + tag);
    assert.deepStrictEqual(heads.map(h => h.children.filter(c => c.tagName).map(a => [a.tagName, a.textContent, a.href, a.target, a.rel])),
      [[['a', 'Block schedule: start times', 'https://registrar.washington.edu/classrooms/learning-spaces-policy/#lsp6', '_blank', 'noopener noreferrer']],
       [['a', 'Option courses at the same time', 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/course-planner/RULEBOOK.md#overlaps-within-a-quarter', '_blank', 'noopener noreferrer']]],
      'each name links to its page in a new tab' + tag);
    assert(!items.some(li => /\b[POSLC]\d\b/.test(li.children[0].textContent)), 'no rule code in the panel' + tag);
    assert.deepStrictEqual(g.buttons('panelBody', /^Move /).map(b => b.textContent).slice(0, 1), ['Move ARCHY 205 to M/W/F at 8:30'], 'fix buttons, nearest first');

    // Pick up ARCHY 205: lit, dim and here cells on M, W and F only; the panel has the days and the Move to list.
    g.boxes(a1.id)[0].click();
    assert.strictEqual(g.el('grid').className, 'grid holding');
    assert.strictEqual(g.doc.activeElement, g.boxes(a1.id)[0], 'focus stays on the card picked up');
    const states = {};
    g.cells().forEach(c => { const k = c.getAttribute('data-day') + ':' + c.className; states[k] = (states[k] || 0) + 1; });
    assert.deepStrictEqual(states, { '0:cell lit': 13, '0:cell here': 1, '0:cell dim': 6, '2:cell lit': 13, '2:cell here': 1, '2:cell dim': 6, '4:cell lit': 13, '4:cell here': 1, '4:cell dim': 6 },
      'M/W/F: 6 lit starts before 2:30 and 7 from 2:30 to 5:30, the card\'s own slot, and 6 dim' + tag);
    assert.strictEqual(g.el('panelHead').textContent, 'ARCHY 205 A');
    assert.strictEqual(g.buttons('panelBody', /starts?$/).length, 10, 'ten day-pattern buttons');
    assert.strictEqual(g.buttons('panelBody', /starts?$/).filter(b => b.getAttribute('aria-pressed') === 'true')[0].textContent.split(' · ')[0], 'M/W/F', 'its own days chosen');
    // A dim cell says why and moves nothing.
    g.cell(0, 480).click();
    assert(/^M\/W\/F 8:00 AM is not allowed\. ARCHY 205 starts at 8:00; a 50-minute class before 2:30 must start at 8:30/.test(g.el('note').textContent), 'a dim cell says why: ' + g.el('note').textContent);
    assert.strictEqual(g.boxes(a1.id)[0].style.top, '120px', 'and moves nothing');
    assert.strictEqual(g.el('undo').disabled, true);
    // The card's own cell puts it down.
    g.cell(0, 540).click();
    assert.deepStrictEqual([g.el('grid').className, g.doc.activeElement === g.boxes(a1.id)[0], g.el('note').textContent], ['grid', true, ''], 'its own cell puts it down');
    g.boxes(a1.id)[0].click();
    // A lit cell moves the card; the P1 problem goes; Undo and Redo.
    g.cell(2, 630).click();
    assert.strictEqual(g.el('note').textContent, 'Moved ARCHY 205 A to M/W/F 10:30 AM to 11:20 AM.');
    assert.deepStrictEqual([g.boxes(a1.id)[0].style.top, g.el('grid').className], ['300px', 'grid'], 'moved, and put down');
    assert.strictEqual(g.doc.activeElement, g.boxes(a1.id)[0], 'focus stays on the moved card');
    assert.strictEqual(g.el('status').textContent, 'Autumn 2027: 1 to look at, 1 waiting for a time.');
    assert.strictEqual(g.el('quarters').children[0].textContent, 'Autumn 2027');
    assert.strictEqual(g.el('undo').getAttribute('aria-label'), 'Undo: move ARCHY 205 A to M/W/F 10:30 AM');
    g.el('undo').click();
    assert.deepStrictEqual([g.boxes(a1.id)[0].style.top, g.el('note').textContent, g.el('redo').disabled], ['120px', 'Undid: move ARCHY 205 A to M/W/F 10:30 AM.', false]);
    g.el('redo').click();
    assert.deepStrictEqual([g.boxes(a1.id)[0].style.top, g.el('note').textContent], ['300px', 'Redid: move ARCHY 205 A to M/W/F 10:30 AM.']);
    g.el('undo').click();
    // Fixes follow the plan: with ARCHY 410 (same instructor) moved to Fri 8:00 to 8:40, a move of ARCHY 205 to 8:30
    // would add a clash (O5), so the first fix becomes 9:30; Undo brings 8:30 back.
    const firstFix = () => g.el('panelBody').all().filter(e => e.tagName === 'li' && /^Must fix · Block schedule: start times/.test(e.textContent))[0]
      .all().filter(e => e.tagName === 'button').map(b => b.textContent)[0];
    assert.strictEqual(firstFix(), 'Move ARCHY 205 to M/W/F at 8:30');
    g.boxes(a10.id)[0].click();
    g.cell(4, 480).click();
    assert.strictEqual(g.el('note').textContent, 'Moved ARCHY 410 A to F 8:00 AM to 8:40 AM.');
    assert.strictEqual(firstFix(), 'Move ARCHY 205 to M/W/F at 9:30', 'the fixes are worked out again after a move');
    g.el('undo').click();
    assert.strictEqual(firstFix(), 'Move ARCHY 205 to M/W/F at 8:30', 'and after Undo');
    // A fix button.
    g.buttons('panelBody', /^Move ARCHY 205 to M\/W\/F at 8:30$/)[0].click();
    assert.deepStrictEqual([g.boxes(a1.id)[0].style.top, g.el('note').textContent], ['60px', 'Moved ARCHY 205 to M/W/F at 8:30.'], 'a fix moves the card');
    assert.strictEqual(g.el('undo').getAttribute('aria-label'), 'Undo: move ARCHY 205 to M/W/F at 8:30');
    // Escape puts a card down, with the focus on it.
    g.boxes(a2.id)[0].click();
    g.key('Escape');
    assert.deepStrictEqual([g.el('grid').className, g.doc.activeElement === g.boxes(a2.id)[0], g.cells().length], ['grid', true, 0], 'Escape puts it down, with the focus on the card');
    // Tapping a held card puts it down too.
    g.boxes(a2.id)[1].click();
    g.boxes(a2.id)[0].click();
    assert.strictEqual(g.el('grid').className, 'grid', 'a second tap puts it down');
    // A partner on the ANTH sheet moves with the card, and the note says so.
    g.boxes(a5.id)[0].click();
    g.cell(1, 870).click();
    assert.strictEqual(g.el('note').textContent, 'Moved ARCHY 486 A to T/Th 2:30 PM to 3:50 PM. ANTH 486 A (ANTH sheet) moved with it.');
    // A tray card with no shape: choose one, then place it.
    g.buttons('trayList', /ARCHY 361/)[0].click();
    assert.deepStrictEqual(g.buttons('panelBody', /minutes/).map(b => b.textContent), ['50 minutes, 3 times a week', '80 minutes, twice a week', '110 minutes, twice a week', '170 minutes, once a week']);
    assert.strictEqual(g.cells().length, 0, 'no cells before it has a shape');
    g.buttons('panelBody', /^80 minutes/)[0].click();
    assert.strictEqual(g.el('note').textContent, 'ARCHY 361 A now meets for 80 minutes, twice a week. Tap a lit slot to place it.');
    assert(g.cells().length > 0 && g.cell(1, 600).className === 'cell lit', 'then lit cells');
    g.cell(3, 600).click();
    assert.strictEqual(g.boxes(a6.id).length, 2, 'placed on T/Th');
    assert.strictEqual(g.el('status').textContent, 'Every ARCHY section in Autumn 2027 is placed, and nothing must be fixed. 1 to look at.');
    assert.strictEqual(g.el('status').className, 'status good', 'green');
    g.el('undo').click();
    g.el('undo').click();
    assert(/^ARCHY 361 A/.test(g.el('trayList').textContent) && /No length or days\.$/.test(g.el('trayList').textContent), 'two undos: back in the tray with no shape');
    // New course: search, add, undo.
    g.el('newCourse').click();
    assert.deepStrictEqual([g.el('newBox').hidden, g.el('newCourse').getAttribute('aria-expanded'), g.doc.activeElement.id], [false, 'true', 'newQuery']);
    g.type('newQuery', 'food');
    assert.deepStrictEqual(g.buttons('newList', /./).map(b => b.textContent), ['ARCHY 317 Archaeology of Food']);
    g.buttons('newList', /317/)[0].click();
    assert.strictEqual(g.el('note').textContent, 'Added ARCHY 317 A to Autumn 2027, with the length and days it had in AU 2026.');
    assert.deepStrictEqual([g.el('newBox').hidden, g.el('trayHead').textContent], [true, 'Waiting for a time (2)']);
    assert.strictEqual(g.buttons('panelBody', /starts?$/).filter(b => b.getAttribute('aria-pressed') === 'true')[0].textContent.split(' · ')[0], 'T/Th', 'picked up, with last year\'s days');
    g.el('undo').click();
    assert.deepStrictEqual([g.el('note').textContent, g.el('trayHead').textContent], ['Undid: add ARCHY 317 A to Autumn 2027.', 'Waiting for a time (1)']);
    // Another quarter.
    g.el('quarters').children[1].click();
    assert.deepStrictEqual([g.boxes(a9.id).length, g.boxes(a1.id).length, g.el('panelHead').textContent, g.doc.activeElement === g.el('quarters').children[1]], [3, 0, 'Rules for ARCHY, Winter 2028', true]);
  }

  // S1, S4 and S5 in the planner (PLAN.md, step 3): ARCHY 361 needs ANTH 215, which no quarter before has; ARCHY 388 and
  // ANTH 388 ran every year to 2025-26; ARCHY 320 never ran. S1 is in its quarter's list; S4 and S5 are year lists of the
  // focus sheet's courses, in closed boxes, in no count.
  {
    const hist = { rows: [], reads: [] };
    for (let y = 2020; y < 2026; y++) ['AUT' + y, 'WIN' + (y + 1), 'SPR' + (y + 1)].forEach(q => ['ANTH', 'ARCHY', 'BIO A'].forEach(px => {
      hist.reads.push([q, px]);
      if (/^AUT/.test(q) && px !== 'BIO A') hist.rows.push([q, px + ' 388', '', 1]);
    }));
    const catalogRows = [['ARCHY 361', '', '', 'Prerequisite: ANTH 215.', 'Lithic Analysis'], ['ARCHY 320', '', '', '', 'Never'], ['ARCHY 388', '', '', '', 'Yearly'], ['ANTH 388', '', '', '', 'Yearly'], ['ANTH 320', '', '', '', 'Never']];
    const both = [2026, 2027];
    const seqPlan = Object.assign({}, plan, { settings: Object.assign({}, plan.settings, { genEdRows: catalogRows, planYears: { ANTH: both, ARCHY: both, 'BIO A': both }, history: hist }) });
    const names = l => plain(l.map(r => r.subject));
    const s1In = t => V.results(seqPlan, secs, t).filter(r => r.rule === 'S1');
    assert.deepStrictEqual(plain(V.terms(seqPlan).map(t => names(s1In(t)))), [['ARCHY 361'], [], []], 'S1 in its own quarter');
    assert.deepStrictEqual(plain(V.badges(s1In(AU))), { [a6.id]: { must: 0, think: 1 } }, 'and on its card');
    assert.deepStrictEqual(V.results(Object.assign({}, seqPlan, { focus: 'ANTH' }), secs, AU).filter(r => r.rule === 'S1').length, 0, 'not on another sheet\'s page');
    const ys = V.yearSequence(seqPlan, secs);
    assert.deepStrictEqual([names(ys.S4), names(ys.S5), plain(ys.unchecked)], [['ARCHY 388'], ['ARCHY 320'], []], 'S4 and S5: the focus sheet\'s courses only');
    const planned = secs.concat([Object.assign({}, a1, { id: 'n1', number: '388', fullName: 'ARCHY 388' }), Object.assign({}, a1, { id: 'n2', number: '320', fullName: 'ARCHY 320' })]);
    assert.deepStrictEqual([V.yearSequence(seqPlan, planned).S4.length, V.yearSequence(seqPlan, planned).S5.length], [0, 0], 'a course added to the plan leaves the lists');
    // Without the history: said once, and not in the quarters.
    const bare = Object.assign({}, seqPlan, { settings: Object.assign({}, seqPlan.settings, { history: undefined, planYears: { ANTH: [2027], ARCHY: [2027], 'BIO A': [2027] } }) });
    const un = V.yearSequence(bare, secs);
    assert.deepStrictEqual([V.results(bare, secs, AU).filter(r => r.rule === 'S1').length, un.S4.length, un.S5.length, un.unchecked.length], [0, 0, 0, 3], 'no history: three sentences');
    assert.deepStrictEqual(V.yearSequence(Object.assign({}, bare, { focus: 'ANTH' }), secs).unchecked.length, 2, 'another sheet\'s page does not name ARCHY 361');
    assert(/^Rotation could not be checked for ARCHY,/.test(un.unchecked[0]) && un.unchecked[2] === 'Prerequisites could not be checked for ARCHY 361 (AU 2027), because some of the quarters before are in no planning tab and have not been read from the Time Schedule.', 'which, and why');

    for (const strip of [false, true]) {
      const tag = strip ? ' (after comment stripping)' : '';
      const editor = { email: 'archy@uw.edu', isScriptUser: false, sheets: ['ARCHY'], editor: true };
      const g = runGrid(strip, r => r.ok(Object.assign(replyFor(editor, seqPlan), { dismissals: [] })));
      const block = () => g.el('panelBody').children.find(e => e.className === 'rotation');
      const boxes = () => block().children.filter(e => e.tagName === 'details');
      const sums = () => boxes().map(b => [b.children[0].textContent, b.getAttribute('open')]);
      const btn = (root, re) => root.all().filter(e => e.tagName === 'button' && re.test(e.textContent));
      assert.deepStrictEqual([block().children[0].textContent, sums()], ['Courses not in the 2027-28 plan', [['Rotation overdue (1)', null], ['Not offered for three years (1)', null]]], 'two closed lists' + tag);
      assert(/^ARCHY 388 was offered in 2020-21, .* it is not in the 2027-28 plan\.Dismiss$/.test(boxes()[0].children[2].children[0].textContent), 'the note, with Dismiss' + tag);
      assert.strictEqual(g.el('status').textContent, 'Autumn 2027: 1 to fix, 2 to look at, 1 waiting for a time.', 'the status counts S1 (and O2 not checked), and not S4 or S5' + tag);
      assert(g.el('panelBody').all().some(e => e.tagName === 'li' && /^Think about it \u00b7 Prerequisite not offered beforeARCHY 361 in AU 2027: no course offered in AU 2026, WI 2027 or SP 2027 meets its prerequisite ANTH 215\./.test(e.textContent)), 'S1 in the quarter\'s list' + tag);
      // An opened list stays open after a redraw; a dismissal moves the note to the Dismissed list, and Bring back opens its list.
      const open = i => { const b = boxes()[i]; b.open = true; g.fire(b, 'toggle'); };
      open(0);
      btn(boxes()[0], /^Dismiss$/)[0].click();
      assert.deepStrictEqual(sums().map(x => x[1]), ['', null], 'the opened list stays open' + tag);
      const input = g.el('panelBody').all().find(e => e.id === 'dismissReason');
      input.value = 'On leave';
      g.press(input, 'Enter');
      assert.deepStrictEqual(g.runner.noteReqs.map(x => x.request), [{ year: '2027-28', quarter: '2027-28', name: 'S4|2027-28|ARCHY 388', fingerprint: '', reason: 'On leave' }], 'what is sent' + tag);
      g.runner.noteReqs[0].ok({ ok: true, message: 'Dismissed.', record: { id: 'q1', at: 1, when: '2026-12-24', who: 'archy@uw.edu', sheets: 'ARCHY', year: '2027-28', quarter: '2027-28', rule: 'S4',
        note: 'S4|2027-28|ARCHY 388', courses: 'ARCHY 388', reason: 'On leave', fingerprint: '' } });
      const dismissed = () => g.el('panelBody').children.find(e => e.className === 'dismissed');
      assert.deepStrictEqual([sums().map(x => x[0]), dismissed().children[0].textContent, /Dismissed earlier/.test(dismissed().textContent)], [['Not offered for three years (1)'], 'Dismissed (1)', false], 'gone from its list, and in the Dismissed one, in use' + tag);
      assert(block().all().some(e => e.tagName === 'p' && e.textContent === 'Rotation overdue: none.'), 'an empty list says none' + tag);
      btn(dismissed(), /^Bring back$/)[0].click();
      g.runner.backReqs[0].ok({ ok: true, message: 'Brought back the note for ARCHY 388.', id: 'q1' });
      assert.deepStrictEqual([sums()[0], g.doc.activeElement && g.doc.activeElement.textContent], [['Rotation overdue (1)', ''], 'Dismiss'], 'back, with its list open and the focus on Dismiss' + tag);
      // The same with the list never opened: Bring back opens it, so its button can take the focus.
      const c = runGrid(strip, r => r.ok(Object.assign(replyFor(editor, seqPlan), { dismissals: [{ id: 'q3', at: 1, when: '2026-12-24', who: 'archy@uw.edu', sheets: 'ARCHY',
        year: '2027-28', quarter: '2027-28', rule: 'S5', note: 'S5|2027-28|ARCHY 320', courses: 'ARCHY 320', reason: 'Old', fingerprint: '' }] })));
      btn(c.el('panelBody').children.find(e => e.className === 'dismissed'), /^Bring back$/)[0].click();
      c.runner.backReqs[0].ok({ ok: true, message: 'x', id: 'q3' });
      assert.deepStrictEqual(c.el('panelBody').children.find(e => e.className === 'rotation').children.filter(e => e.tagName === 'details').map(b => b.getAttribute('open')), [null, ''], 'Bring back opens the note\'s list only' + tag);
      // A dismissal of a course since planned waits in the Dismissed list, which says it lasts the year.
      const wait = runGrid(strip, r => r.ok(Object.assign(replyFor(editor, seqPlan), { dismissals: [{ id: 'q2', at: 1, when: '2026-12-24', who: 'archy@uw.edu', sheets: 'ARCHY', year: '2027-28', quarter: '2027-28', rule: 'S5',
        note: 'S5|2027-28|ARCHY 205', courses: 'ARCHY 205', reason: 'Old', fingerprint: '' }] })));
      const w = wait.el('panelBody').children.find(e => e.className === 'dismissed');
      assert(/Dismissed earlier/.test(w.textContent) && /Its note is not showing now\. If the note returns, this dismissal applies to it again\./.test(w.textContent), 'a waiting S5 dismissal' + tag);
      btn(w, /^End that dismissal$/)[0].click();
      wait.runner.backReqs[0].ok({ ok: true, message: 'x', id: 'q2' });
      assert.strictEqual(wait.el('note').textContent, 'Ended the earlier dismissal of the note for ARCHY 205. It does not apply again if the note returns.', 'ended' + tag);
      // A viewer reads the lists and has no buttons; with no history the block says what was not checked.
      const v = runGrid(strip, r => r.ok(Object.assign(replyFor({ email: 's@uw.edu', isScriptUser: false, sheets: [], editor: false }, seqPlan), { dismissals: [] })));
      assert.strictEqual(btn(v.el('panelBody').children.find(e => e.className === 'rotation'), /./).length, 0, 'a viewer' + tag);
      const b = runGrid(strip, r => r.ok(Object.assign(replyFor(editor, bare), { dismissals: [] })));
      const bb = b.el('panelBody').children.find(e => e.className === 'rotation');
      assert.deepStrictEqual([bb.children.length, bb.all().filter(e => e.tagName === 'details').length, /none\./.test(bb.textContent)], [4, 0, false], 'not checked, and no "none"' + tag);
    }
  }
  console.log('S1, S4 and S5 in the planner: history sent, quarter and year lists, dismissals, the page: all checks pass');

  // Gen Ed and prerequisites both ways in the card details (step 8, second part), on the 310 catalog rows.
  {
    const cat = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'catalog-2026-12-13.json'), 'utf8'));
    const toward = (k, text) => S('rules_')().countsToward(k, text);
    assert.deepStrictEqual([toward('ANTH 203', 'either LING 200, ANTH/LING 203, or LING 400'), toward('LING 203', 'ANTH/LING 203'), toward('BIOA 201', 'either BIO A 201 or BIOL 180'), toward('ARCHY 205', 'ARCHY 205 or permission of instructor'), toward('ANTH 204', 'ANTH 203')],
      ['named', 'named', 'named', 'named', ''], 'named, also as one choice or beside another way in');
    assert.deepStrictEqual([toward('ANTH 215', 'either one 200-level ANTH course or LING 203'), toward('ARCHY 205', 'any 200 level ARCHY course'), toward('ANTH 101', 'either a 100- 200-level ANTH course'), toward('ANTH 215', 'either a 100- 200-level ANTH course'), toward('ANTH 301', 'one 200-level ANTH course'), toward('ARCHY 205', 'one 200-level ANTH course'), toward('ANTH 215', 'ANTH 215, or one 200-level ANTH course'), toward('ANTH 215', 'permission of instructor'), toward('BIOA 201', 'one 200-level BIO A course')],
      ['level', 'level', 'level', 'level', '', '', 'named', '', 'level'], 'by level');
    const card = (prefix, number, quarter, more) => Object.assign({ prefix, number, quarter, tab: '2027-28', joint: '' }, more || {});
    const cp = (rows, year) => ({ year: year || '2027-28', settings: { prefixes: ['ANTH', 'ARCHY', 'BIO A'], genEdRows: rows || cat } });
    const lines = (prefix, number, sections, rows) => plain(V.catalogLines(cp(rows), sections || [], card(prefix, number)));
    const planned = [card('BIO A', '388', 'SP'), card('BIO A', '388', 'AU'), card('BIO A', '388', 'AU'), card('BIO A', '382', 'WI', { tab: '2026-27' }), card('BIO A', '3xx', 'AU'), card('ANTH', '499', 'WI', { joint: 'BIO A 348' }), card('ANTH', '361', 'SP')];
    assert.deepStrictEqual(lines('BIO A', '201', planned), ['Gen Ed: NSc.', 'Prerequisite: none in the catalog.',
      'Counts toward the prerequisite of BIO A 348 (WI) and BIO A 388 (AU, SP) in the 2027-28 plan. Not in the plan: ANTH 458, BIO A 355, BIO A 382, BIO A 387, BIO A 459, BIO A 465, BIO A 470, BIO A 473, BIO A 476, BIO A 477, BIO A 482, BIO A 488 and BIO A 559.'],
      'planned in this year only, joint courses too, each quarter once');
    assert.deepStrictEqual(lines('ANTH', '215', planned), ['Gen Ed: SSc, DIV.', 'Prerequisite: none in the catalog.', 'Counts toward the prerequisite of ANTH 303, ANTH 422 and BIO A 420, none of them in the 2027-28 plan.',
      'Any 200-level ANTH course counts toward the prerequisite of ANTH 361 (SP) in the 2027-28 plan, and of 13 courses not in it.'], 'by name and by level');
    assert.deepStrictEqual(lines('BIO A', '388'), ['Gen Ed: NSc.', 'Prerequisite: either BIO A 201 or BIOL 180.', 'Counts toward the prerequisite of BIO A 389 and BIO A 491, none of them in the 2027-28 plan.'], 'its own prerequisite, as the catalog words it');
    assert.deepStrictEqual([lines('ANTH', '101')[2], lines('ANTH', '215')[3], lines('ARCHY', '495')[2]], ['Any 100-level ANTH course counts toward the prerequisite of 1 course, which is not in the 2027-28 plan.', 'Any 200-level ANTH course counts toward the prerequisite of 14 courses, none of them in the 2027-28 plan.',
      'Counts toward the prerequisite of BIO A 423, which is not in the 2027-28 plan.'], 'none planned');
    assert.deepStrictEqual(lines('ANTH', '551'), ['Gen Ed: none.', 'Prerequisite: permission of instructor.'], 'no Gen Ed, and nothing needs it');
    const few = [['ANTH 201', 'SSc', '', '', ''], ['ANTH 301', '', '', 'Prerequisite: one 200-level ANTH course. Offered: A.', ''], ['ANTH 301', '', '', 'Prerequisite: ANTH 201.', ''], ['ANTH 302', '', '', 'Prerequisite: one 200-level ANTH course.', ''], ['ANTH 202', '', '', 'Prerequisite: ANTH 202.', '']];
    assert.deepStrictEqual([lines('ANTH', '201', [card('ANTH', '301', 'AU')], few), lines('ANTH', '201', [card('ANTH', '301', 'AU'), card('ANTH', '302', 'WI')], few)[2], lines('ANTH', '202', [], few)],
      [['Gen Ed: SSc.', 'Prerequisite: none in the catalog.', 'Any 200-level ANTH course counts toward the prerequisite of ANTH 301 (AU) in the 2027-28 plan, and of 1 course not in it.'], 'Any 200-level ANTH course counts toward the prerequisite of ANTH 301 (AU) and ANTH 302 (WI) in the 2027-28 plan.',
        ['Gen Ed: none.', 'Prerequisite: ANTH 202.', 'Any 200-level ANTH course counts toward the prerequisite of 2 courses, none of them in the 2027-28 plan.']], 'a course listed twice counts once, and never toward itself');
    assert.deepStrictEqual([lines('BIO A', '999'), lines('ANTH', '3xx'), lines('ANTH', '101', [], [])], [[], [], []], 'not in the catalog: nothing');
    // The page: after the options, as plain text, with the page's own cards (a removed one no longer counts).
    const pp = Object.assign({}, optPlan, { settings: Object.assign({}, optPlan.settings, { genEdRows: [['ARCHY 300', 'SSc', '', 'Prerequisite: ARCHY 205.', ''], ['ARCHY 482', '', '', 'Prerequisite: ARCHY 300.', '']] }) });
    for (const strip of [false, true]) {
      const g = runGrid(strip, r => r.ok(replyFor(owner, pp)));
      const show = () => { g.fire(g.boxes(a3.id)[0], 'mouseenter'); g.flush(); return g.el('tip'); };
      assert.deepStrictEqual(show().children.slice(1, 5).map(k => k.textContent), ['Major options: Reqd in ASCI, Aprvd in IA.', 'Gen Ed: SSc.', 'Prerequisite: ARCHY 205.', 'Counts toward the prerequisite of ARCHY 482 (AU) in the 2027-28 plan.'], 'their place in the box');
      assert(!g.el('tip').children.slice(2, 5).some(k => k.all().some(e => e.tagName === 'a')), 'no links');
      g.key('Escape');
      g.boxes(a4.id)[0].click();
      g.el('panelBody').all().concat(g.el('panelHead').all()).filter(e => e.tagName === 'button' && /^Remove/.test(e.textContent))[0].click();
      assert.strictEqual(show().children[4].textContent, 'Counts toward the prerequisite of ARCHY 482, which is not in the 2027-28 plan.', 'after ARCHY 482 is removed');
    }
    console.log('Gen Ed and prerequisites in the card details: by name, by level, planned and not, the page: all checks pass');
  }

  // The requested changes in the card details (step 8, third part). The rows are made up.
  {
    const of = (changes, prefix, number) => plain(V.changeLines({ changes: changes && { changes, error: '' } }, { prefix, number }));
    const row = (q, y, p, n, s, text, done) => [q, y, p, n, s, text, done || ''];
    const rows = [row('AUT', '2026', 'ANTH', '324/524', 'a', 'first', '5/1/2026'), row('AUT', '2026', 'anth', '324', '', 'second'), row('WI', '2027', 'ANTH', '324', 'B', 'third'), row('SPR', '2026', 'ANTH', '324', 'A', 'fourth'),
      row('', '2026', 'ANTH', '324', 'A', 'fifth'), row('AUT', '2025', 'ANTH', '324', 'A', 'sixth'), row('AUT', '2026', 'ARCHY', '324', 'A', 'other'), row('AUT', '2026', 'BIO A', '201', 'A', 'x'.repeat(150) + ' ' + 'y'.repeat(20))];
    assert.deepStrictEqual(of(rows, 'ANTH', '324'), ['Changes requested for ANTH 324:', 'WI 2027 B: third (no date done)', 'AU 2026: second (no date done)', 'AU 2026 A: first (done 5/1/2026)', 'SP 2026 A: fourth (no date done)', '2 earlier requests not shown.'],
      'newest first, the lower row first in a quarter, four at most');
    assert.deepStrictEqual(of(rows.slice(0, 5), 'ANTH', 324).slice(-1), ['1 earlier request not shown.']);
    assert.deepStrictEqual(of(rows.slice(0, 4), 'ANTH', '324').length, 5, 'four: no last line');
    assert.deepStrictEqual(of(rows, 'ANTH', '524'), ['Changes requested for ANTH 524:', 'AU 2026 A: first (done 5/1/2026)'], 'the second number of a joint row');
    assert.deepStrictEqual(of([row('SUM', '2026', 'ANTH', '324', '', 'b'), row('AUT', '2026', 'ANTH', '324', '', 'c'), row('SPR', '2026', 'ANTH', '324', '', 'a'), row('WIN', '2026', 'ANTH', '324', '', 'w')], 'ANTH', '324').slice(1).map(t => t.split(' ')[0]), ['AU', 'SU', 'SP', 'WI'], 'quarters in calendar order');
    assert.deepStrictEqual(of(rows, 'BIO A', '201')[1], 'AU 2026 A: ' + 'x'.repeat(150) + '\u2026 (no date done)', 'a long request is cut between words');
    assert.deepStrictEqual([of(rows, 'ANTH', '3xx'), of(rows, 'ANTH', ''), of(rows, 'ANTH', '325'), of(undefined, 'ANTH', '3xx'), of([row('AUT', '2026', 'ANTH', '3245', '', 'n')], 'ANTH', '324')], [[], [], [], [], []], 'none');
    assert.deepStrictEqual([of(undefined, 'ANTH', '324'), plain(V.changeLines({ changes: { changes: [], error: 'Not read.' } }, { prefix: 'ANTH', number: '324' }))], [['Reading the requested changes\u2026'], ['Not read.']], 'on their way, and a failure');
    const got = { changes: [row('AUT', '2026', 'ARCHY', '300', 'A', '<b>room</b> to DEN 403', '10/9/2026')], error: '' };
    for (const strip of [false, true]) {
      const start = () => { const x = runGrid(strip, r => { r.holdChanges = true; r.ok(replyFor(owner, optPlan)); }); x.open = c => { x.fire(x.boxes(c.id)[0], 'mouseenter'); x.flush(); }; x.said = () => x.el('tip').all().filter(k => k.tagName === 'p').map(k => k.textContent).filter(t => /requested/i.test(t)); return x; };
      const g = start();
      assert.strictEqual(g.runner.changeReqs.length, 1, 'asked for once, after the plan');
      g.open(a3);
      assert.deepStrictEqual(g.said(), ['Reading the requested changes\u2026'], 'a box opened before the answer');
      const height = g.el('tip').style.top;
      g.el('tip').style.top = 'moved';
      g.runner.changeReqs[0].ok(got);
      assert.deepStrictEqual([g.said(), g.el('tip').hidden, g.el('tip').style.top], [['Changes requested for ARCHY 300:'], false, height], 'the open box gets them, stays open and is placed again');
      const none = start();
      none.open(a4);
      none.runner.changeReqs[0].ok(got);
      assert.deepStrictEqual(none.said(), [], 'a course with none: the line goes');
      const closed = start();
      closed.runner.changeReqs[0].ok(got);
      assert(closed.el('tip').hidden !== false || !closed.el('tip').children.length, 'no box is opened by the answer');
      for (const answer of [r => r.fail(new Error('x')), r => r.ok({ changes: [], error: 'The requested changes could not be read.' })]) {
        const bad = start();
        answer(bad.runner.changeReqs[0]);
        bad.open(a3);
        assert.deepStrictEqual(bad.said(), ['The requested changes could not be read.'], 'a failure');
      }
      const kids = g.el('tip').children.flatMap(k => k.tagName === 'div' && !k.className ? k.children : [k]), at = kids.findIndex(k => k.textContent === 'Changes requested for ARCHY 300:');
      assert(at > 0 && kids[at + 1].textContent === 'AU 2026 A: <b>room</b> to DEN 403 (done 10/9/2026)' && !kids[at + 1].all().some(e => e.tagName === 'b' || e.tagName === 'a'), 'on the page, as plain text');
      assert(kids[at + 2].className === 'muted', 'just before the sheet row');
      g.key('Escape');
      g.fire(g.boxes(a4.id)[0], 'mouseenter'); g.flush();
      assert(!g.el('tip').children.some(k => /^Changes requested/.test(k.textContent)), 'another course: nothing');
    }
    console.log('Requested changes in the card details: the courses, the order, the page: all checks pass');
  }

  // The enrollment history in the card details (step 8, first part). The counts are made up.
  {
    const three = y => ['AUT' + y, 'WIN' + (y + 1), 'SPR' + (y + 1)];
    const reads = (...qs) => [].concat(...qs).map(q => [q, 'ARCHY']);
    const of = (history, card) => plain(V.courseHistory({ settings: { history } }, Object.assign({ prefix: 'ARCHY', number: '300', fullName: 'ARCHY 300' }, card || {})));
    const rows = [['WIN2025', 'ARCHY 300', 2, 71, 80], ['AUT2022', 'ARCHY 300', 1, 90, 60], ['AUT2023', 'ARCHY 300', 1, 1, 0], ['WIN2024', 'ARCHY 301', 1, 500, 500], ['WIN2024', 'ANTH 300', 1, 500, 500], ['SPR2023', 'ARCHY 300', 1, 0, 40]];
    let h = of({ rows, reads: reads(three(2024), three(2022), three(2023)).concat([['AUT2010', 'ANTH'], ['junk', 'ARCHY']]) });
    assert.deepStrictEqual([h.head, h.max, h.lines], ['Students in ARCHY 300, AU 2022 to SP 2025', 90,
      ['Last offered in WI 2025: 71 students (limit 80) in 2 lecture sections. Highest: 90 in AU 2022.', 'Offered in 3 of 3 academic years: AU twice and WI once.']], 'in words');
    assert.deepStrictEqual(h.points.map(p => p.text), ['AU 2022: 90 students (limit 60)', 'WI 2023: not offered', 'SP 2023: not offered', 'AU 2023: 1 student', 'WI 2024: not offered', 'SP 2024: not offered', 'AU 2024: not offered',
      'WI 2025: 71 students (limit 80) in 2 lecture sections', 'SP 2025: not offered'], 'every quarter in order; other courses and a section with no students left out');
    assert.deepStrictEqual(of({ rows: [['AUT2022', 'ARCHY 300', 1, 20, 80]], reads: reads('AUT2022') }).max, 80, 'the scale reaches the limit');
    // A quarter in between that was not read is unread, even with a row; a year counts when it is all read or the course ran in it.
    h = of({ rows: rows.concat([['WIN2024', 'ARCHY 300', 1, 99, 99]]), reads: reads(three(2022), 'AUT2023', 'SPR2024', 'AUT2024') });
    assert.deepStrictEqual([h.points.map(p => p.state), h.lines], [['offered', 'none', 'none', 'offered', 'unread', 'none', 'none'], ['Last offered in AU 2023: 1 student. Highest: 90 in AU 2022.', 'Offered in 2 of 2 academic years: AU twice.', '1 quarter has not been read from the Time Schedule.']], 'a gap in the reads, and an unfinished year');
    h = of({ rows: [['AUT2020', 'ARCHY 300', 1, 9, 9], ['AUT2022', 'ARCHY 300', 1, 9, 9], ['WIN2023', 'ARCHY 300', 1, 9, 9], ['AUT2023', 'ARCHY 300', 1, 9, 9]], reads: reads(three(2020), three(2021), three(2022), 'AUT2023') });
    assert.deepStrictEqual(h.lines, ['Last offered in AU 2023: 9 students (limit 9).', 'Offered in 3 of 4 academic years: AU 3 times and WI once.'], 'no Highest when the last is as high');
    // Never offered: words only. Nothing read for the prefix, or no three-digit number: nothing.
    assert.deepStrictEqual(of({ rows: [], reads: reads(three(2022)) }), { head: 'Students in ARCHY 300, AU 2022 to SP 2023', points: [], lines: ['Not offered from AU 2022 to SP 2023.'], max: 0 }, 'never');
    assert.deepStrictEqual(of({ rows: [], reads: reads('AUT2022', 'AUT2023') }).lines, ['Not offered from AU 2022 to AU 2023.', '2 quarters have not been read from the Time Schedule.'], 'never, with a gap');
    assert.deepStrictEqual([of({ rows, reads: [['AUT2022', 'ANTH']] }), of({ rows: [], reads: [] }), of(undefined), of({ rows, reads: reads(three(2022)) }, { number: '3xx' }), of({ rows, reads: reads(three(2022)) }, { number: '469/569' })], [null, null, null, null, null], 'no history to show');
    assert.strictEqual(of({ rows: [['AUT2022', 'BIO A 201', 1, 9, 9]], reads: [['AUT2022', 'BIO A']] }, { prefix: 'BIO A', number: '201', fullName: 'BIO A 201' }).max, 9, 'a prefix with a space');

    // The page: after the options and before the sheet row; also for an outline of another sheet.
    const history = { rows: [['AUT2022', 'ARCHY 300', 1, 30, 40], ['WIN2023', 'ARCHY 300', 1, 10, 0]], reads: reads('AUT2022', 'WIN2023', 'SPR2023', 'WIN2024') };
    const hp = Object.assign({}, optPlan, { settings: Object.assign({}, optPlan.settings, { history }) });
    for (const strip of [false, true]) {
      const g = runGrid(strip, r => r.ok(replyFor(owner, hp)));
      const show = id => { g.fire(g.boxes(id)[0], 'mouseenter'); g.flush(); return g.el('tip'); };
      const kids = show(a3.id).children;
      assert.deepStrictEqual(kids.slice(2, 6).map(k => k.className || k.textContent), ['Students in ARCHY 300, AU 2022 to WI 2024:', 'hist', 'hist-ends', 'Last offered in WI 2023: 10 students. Highest: 30 in AU 2022. Offered in 1 of 1 academic year: AU once and WI once. 1 quarter has not been read from the Time Schedule.'], 'its place in the box');
      assert(kids[6].textContent === '' && /^Row /.test(kids[7].textContent), 'then the requested changes (none here) and the sheet row');
      assert.deepStrictEqual(kids[3].children.map(q => [q.className, q.title, q.children.map(b => [b.className, b.style.height || b.style.bottom])]), [
        ['hist-q autumn', 'AU 2022: 30 students (limit 40)', [['hist-bar', '75%'], ['hist-limit', 'calc(100% - 2px)']]], ['hist-q', 'WI 2023: 10 students', [['hist-bar', '25%']]],
        ['hist-q', 'SP 2023: not offered', []], ['hist-q autumn unread', 'AU 2023: not read', []], ['hist-q', 'WI 2024: not offered', []]], 'a column for each quarter, and a line at a limit');
      assert.deepStrictEqual([kids[3].getAttribute('aria-hidden'), kids[4].getAttribute('aria-hidden'), kids[4].children.map(e => e.textContent)], ['true', 'true', ['AU 2022', 'columns: students; lines: seat limit', 'WI 2024']], 'a screen reader gets the words');
      const other = show(a4.id).children;
      assert.deepStrictEqual([other[2].textContent, other.some(k => k.className === 'hist')], ['Not offered from AU 2022 to WI 2024. 1 quarter has not been read from the Time Schedule.', false], 'a course never offered has no chart');
    }
    console.log('Enrollment history in the card details: the words, the quarters, gaps, the chart: all checks pass');
  }

  // Trial feedback (Ben, 13 December 2026): option tags and the options block, card details on hover or keyboard
  // focus, and Remove, Put back and Back to the tray.
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner, optPlan)));
    // The panel's paragraphs, but not those of the "Courses not in the plan" block, which has its own tests.
    const texts = id => { const rot = g.el(id).children.find(e => e.className === 'rotation'), skip = rot ? rot.all() : [];
      return g.el(id).all().filter(e => e.tagName === 'p' && !skip.includes(e)).map(e => e.textContent); };
    const box = id => g.boxes(id)[0];
    // Tags, the O2 result they explain, and the options block.
    assert.strictEqual(box(a3.id).textContent, 'ARCHY 300 A1Reqd ASCICourse 300Instructor C40 seats', 'a card shows its option roles' + tag);
    assert(/, Reqd ASCI, M\/W 10:00 AM/.test(box(a3.id).getAttribute('aria-label')), 'and its label says them');
    assert(texts('panelBody').some(t => /^ARCHY (300|482) and ARCHY (300|482) meet at the same time, and both are required in the ASCI option\.$/.test(t)), 'O2 in the panel');
    const optionLines = ['ASCI: 2 Core or Reqd (ARCHY 300, ARCHY 482); 0 Aprvd.', 'IA: 2 Core or Reqd (ANTH 486, ARCHY 482); 1 Aprvd.',
      'BIO A 201, a Core course of the ASCI option, is not planned in 2027-28.'];
    assert.deepStrictEqual(texts('panelBody').slice(-3), optionLines, 'the options block: each option this quarter on every sheet, then C1' + tag);
    assert(g.el('panelBody').all().some(e => e.tagName === 'h3' && e.textContent === 'Major options, Autumn 2027'));

    // Hover: the details open after a short rest on a card, and close once the pointer has left the card and the box.
    g.fire(box(a3.id), 'mouseenter');
    assert.strictEqual(g.el('tip').hidden, true, 'not at once' + tag);
    g.flush();
    assert.strictEqual(g.el('tip').hidden, false, 'after a rest on a card, its details' + tag);
    assert.deepStrictEqual(g.el('tip').children.map(c => c.textContent), ['ARCHY 300 A · Course 300',
      'Major options: Reqd in ASCI, Aprvd in IA.', '', 'Row ' + a3.row + ' of the 2027-28 tab, ARCHY planning sheet:',
      'QuarterAUCourse #300InstructorInstructor CCourse NotesLab fee\nwaived', 'Tap the card to move it, send it back to the tray, change its instructor, enrollment, TAs, readers and room request, or remove it from the plan.'], 'the details' + tag);
    assert.deepStrictEqual(g.el('tip').all().filter(e => e.tagName === 'dt').map(e => e.textContent), ['Quarter', 'Course #', 'Instructor', 'Course Notes'], 'one heading for each filled cell');
    // Option links (Ben, 14 December 2026): ASCI links to its page in a new tab; IA, with no https address, is text.
    const linksIn = root => root.all().filter(e => e.tagName === 'a').map(e => [e.textContent, e.href, e.target, e.rel]);
    assert.deepStrictEqual(linksIn(g.el('tip')), [['ASCI', 'https://example.edu/options/asci', '_blank', 'noopener noreferrer']], 'the details link ASCI only' + tag);
    // The options block and its C1 sentence link ASCI too, with the same text as before.
    assert.deepStrictEqual(linksIn(g.el('panelBody')).filter(x => x[0] === 'ASCI'),
      [['ASCI', 'https://example.edu/options/asci', '_blank', 'noopener noreferrer'], ['ASCI', 'https://example.edu/options/asci', '_blank', 'noopener noreferrer']],
      'the options block and C1 link ASCI' + tag);
    assert.deepStrictEqual(texts('panelBody').slice(-3), optionLines, 'their text is unchanged' + tag);
    assert(!linksIn(g.el('panelBody')).some(x => x[0] === 'IA'), 'IA stays text' + tag);
    assert.strictEqual(box(a3.id).getAttribute('aria-describedby'), 'tip');
    g.scroll(g.el('tip'));
    assert.strictEqual(g.el('tip').hidden, false, 'scrolling inside the details keeps them open');
    g.scroll(g.el('panelBody'));
    assert.strictEqual(g.el('tip').hidden, true, 'scrolling anything else closes them');
    g.fire(box(a3.id), 'mouseenter');
    g.flush();
    g.fire(box(a3.id), 'mouseleave');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, true, 'leaving the card closes the box');
    g.fire(box(a3.id), 'mouseenter');
    g.flush();
    g.fire(box(a3.id), 'mouseleave');
    assert.strictEqual(g.el('tip').hidden, false, 'after a moment, so the pointer can move into it');
    g.fire(g.el('tip'), 'mouseenter');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, false, 'and stays while the pointer is on it');
    g.fire(g.el('tip'), 'mouseleave');
    g.flush();
    assert.deepStrictEqual([g.el('tip').hidden, box(a3.id).getAttribute('aria-describedby')], [true, null], 'leaving the box closes it');
    g.fire(box(a3.id), 'mouseenter');
    g.fire(box(a3.id), 'mouseleave');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, true, 'a pointer passing over a card opens nothing');
    g.fire(box(a3.id), 'mouseenter');
    g.mouse();
    g.flush();
    assert.strictEqual(g.el('tip').hidden, true, 'nor does pressing on it');
    const t361 = g.buttons('trayList', /ARCHY 361/)[0];
    g.fire(t361, 'mouseenter');
    g.flush();
    assert(g.el('tip').children.map(c => c.textContent).some(t => /^ARCHY 361 /.test(t)), 'a tray card has details too');
    assert(g.el('tip').children.map(c => c.textContent).includes('Major options: none.'), 'none, when no option names it');
    g.fire(t361, 'mouseleave');
    g.flush();
    // Keyboard: a focus that a key moved opens the details at once; Escape closes them; a focus after a tap opens nothing.
    g.key('Tab');
    box(a4.id).focus();
    assert.deepStrictEqual([g.el('tip').hidden, g.el('tip').children[0].textContent], [false, 'ARCHY 482 A · Course 482'], 'keyboard focus opens the details' + tag);
    g.key('Escape');
    assert.deepStrictEqual([g.el('tip').hidden, g.el('grid').className], [true, 'grid'], 'Escape closes them');
    // The pointer rests on ARCHY 269 while the focus is on ARCHY 482; a key moves the focus to ARCHY 300.
    g.fire(box(a2.id), 'mouseenter');
    g.flush();
    g.key('Tab');
    box(a3.id).focus();
    assert.deepStrictEqual([g.el('tip').children[0].textContent, box(a2.id).getAttribute('aria-describedby'), box(a3.id).getAttribute('aria-describedby')],
      ['ARCHY 300 A · Course 300', null, 'tip'], 'only the card whose details are open is described by them');
    g.key('Escape');
    g.mouse();
    box(a4.id).focus();
    assert.strictEqual(g.el('tip').hidden, true, 'a focus after a tap opens nothing');
    // A focus the page sets after a key opens nothing: Enter to pick up, Escape to put down, Enter on a slot, Undo.
    g.key('Enter');
    box(a2.id).click();
    assert.strictEqual(g.el('tip').hidden, true, 'picking up by key opens nothing' + tag);
    g.key('Escape');
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === box(a2.id), g.el('grid').className], [true, true, 'grid'], 'Escape puts it down, focused, with no details' + tag);
    g.key('Enter');
    box(a1.id).click();
    g.key('Enter');
    g.cell(2, 630).click();
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === box(a1.id)], [true, true], 'a move by key opens nothing');
    g.key('Enter');
    g.el('undo').click();
    assert.deepStrictEqual([g.el('tip').hidden, box(a1.id).style.top], [true, '120px'], 'nor does Undo');
    // Picking a card up closes the details, and none open while a card is held.
    g.mouse();
    g.fire(box(a3.id), 'mouseenter');
    g.flush();
    box(a3.id).click();
    assert.deepStrictEqual([g.el('tip').hidden, g.el('grid').className], [true, 'grid holding'], 'picking up closes the details');
    // The panel of a picked-up card has its options, with the same links, so a tap reaches them (Ben, 14 December 2026).
    const heldLine = g.el('panelBody').all().filter(e => e.tagName === 'p' && /^Major options: /.test(e.textContent))[0];
    assert.deepStrictEqual([heldLine.textContent, linksIn(heldLine)], ['Major options: Reqd in ASCI, Aprvd in IA.', [['ASCI', 'https://example.edu/options/asci', '_blank', 'noopener noreferrer']]],
      'the picked-up card\'s options, linked' + tag);
    g.fire(box(a4.id), 'mouseenter');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, true, 'none while a card is held');

    // Remove from the plan: no question asked; Undo, Redo and Put back.
    assert.strictEqual(g.el('note').textContent, 'Picked up ARCHY 300 A. Tap a lit slot on the grid or a time in the panel; the panel can also change its instructor, enrollment, TAs, readers and room request, or remove it from the plan. Tap the card again or press Escape to put it down.');
    assert.deepStrictEqual(g.buttons('panelBody', /^(Put down|Back to the tray|Remove from the plan)$/).map(b => b.textContent), ['Put down', 'Back to the tray', 'Remove from the plan'], 'the held card\'s actions' + tag);
    g.buttons('panelBody', /^Remove from the plan$/)[0].click();
    assert.deepStrictEqual([g.boxes(a3.id).length, g.el('grid').className], [0, 'grid'], 'removed from the grid' + tag);
    assert.strictEqual(g.el('note').textContent, 'Removed ARCHY 300 A from the plan. Undo or Put back returns it.');
    assert.strictEqual(g.el('removedBox').textContent, 'Removed from the plan (1)ARCHY 300 A, AU 2027 Put back');
    assert.deepStrictEqual([g.doc.activeElement === g.el('undo'), g.el('undo').getAttribute('aria-label')], [true, 'Undo: remove ARCHY 300 A from the plan'], 'the focus goes to Undo');
    assert.deepStrictEqual(texts('panelBody').slice(-3, -1), ['ASCI: 1 Core or Reqd (ARCHY 482); 0 Aprvd.', 'IA: 2 Core or Reqd (ANTH 486, ARCHY 482); 0 Aprvd.'], 'the options block follows');
    assert.strictEqual(box(a4.id).textContent, 'ARCHY 482 ACore IA · Reqd ASCICourse 482Instructor D40 seats', 'and the O2 badge on ARCHY 482 goes');
    g.el('undo').click();
    assert.deepStrictEqual([g.boxes(a3.id).length, g.el('removedBox').textContent, g.doc.activeElement === box(a3.id)], [2, '', true], 'Undo puts it back, with the focus on it' + tag);
    g.el('redo').click();
    assert.deepStrictEqual([g.boxes(a3.id).length, g.doc.activeElement === g.el('undo'), g.el('removedBox').textContent.slice(0, 26)], [0, true, 'Removed from the plan (1)A'], 'Redo removes it again');
    g.buttons('removedBox', /^Put back$/)[0].click();
    assert.deepStrictEqual([g.boxes(a3.id).length, g.el('note').textContent, g.el('removedBox').textContent, g.doc.activeElement === box(a3.id)], [2, 'Put back ARCHY 300 A.', '', true], 'Put back' + tag);
    assert.strictEqual(g.el('undo').getAttribute('aria-label'), 'Undo: put back ARCHY 300 A');
    g.el('undo').click();
    assert.deepStrictEqual([g.boxes(a3.id).length, /^Removed from the plan \(1\)/.test(g.el('removedBox').textContent)], [0, true], 'undoing Put back removes it again');
    g.el('undo').click();
    assert.deepStrictEqual([g.boxes(a3.id).length, g.el('removedBox').textContent], [2, ''], 'and undoing the remove puts it back');

    // Back to the tray: the card waits there with its length, and can be placed again.
    box(a4.id).click();
    g.buttons('panelBody', /^Back to the tray$/)[0].click();
    assert.deepStrictEqual([g.boxes(a4.id).length, g.el('trayHead').textContent], [0, 'Waiting for a time (2)'], 'back in the tray' + tag);
    assert.strictEqual(g.el('note').textContent, 'Sent ARCHY 482 A back to the tray. It keeps its length: 80 minutes, twice a week.');
    const trayCard = () => g.el('trayList').all().filter(e => e.getAttribute && e.getAttribute('data-id') === a4.id)[0];
    assert(/^ARCHY 482 A.*No days or times yet\.$/.test(trayCard().textContent) && g.doc.activeElement === trayCard(), 'with its length (no "No length or days"), and the focus on it');
    trayCard().click();
    assert.deepStrictEqual(g.buttons('panelBody', /^(Put down|Back to the tray|Remove from the plan)$/).map(b => b.textContent), ['Put down', 'Remove from the plan'], 'a tray card cannot go back to the tray');
    assert.strictEqual(g.cell(0, 600).className, 'cell lit', 'it lights its starts again');
    g.cell(0, 600).click();
    assert.strictEqual(g.boxes(a4.id).length, 2, 'placed again');
    // A tray card with no shape can be removed too; the list keeps every quarter, and Put back returns to its quarter.
    g.buttons('trayList', /ARCHY 361/)[0].click();
    g.buttons('panelBody', /^Remove from the plan$/)[0].click();
    assert.deepStrictEqual([g.el('trayHead').textContent, g.el('removedBox').textContent], ['Waiting for a time (0)', 'Removed from the plan (1)ARCHY 361 A, AU 2027 Put back']);
    g.el('quarters').children[1].click();
    assert.strictEqual(g.el('removedBox').textContent, 'Removed from the plan (1)ARCHY 361 A, AU 2027 Put back', 'listed in every quarter');
    g.buttons('removedBox', /^Put back$/)[0].click();
    assert.deepStrictEqual([g.el('quarters').children[0].getAttribute('aria-pressed'), g.el('trayHead').textContent], ['true', 'Waiting for a time (1)'], 'Put back shows its quarter' + tag);
    // Removing a card whose partner is on another sheet says the partner stays.
    box(a5.id).click();
    g.buttons('panelBody', /^Remove from the plan$/)[0].click();
    assert.strictEqual(g.el('note').textContent, 'Removed ARCHY 486 A from the plan. Undo or Put back returns it. Its partner ANTH 486 A (ANTH sheet) stays in the plan.', 'a partner left in the plan is named' + tag);
    g.el('undo').click();
    assert.strictEqual(g.boxes(a5.id).length, 2);
  }

  // Outlines of the other sheets' 200-level courses (PLAN.md, step 7): V.outlines, then the grid.
  const o215 = mk('ANTH', '2027-28', 'AU', 215, MWF, 450, 500, { instructor: 'Instructor L' });   // 7:30 AM, before the grid's 8:00
  const o220 = mk('ANTH', '2027-28', 'AU', 220, TTH, 600, 680, { instructor: 'Instructor M' });   // T/Th 10:00, as ARCHY 269
  const o201 = mk('BIO A', '2027-28', 'AU', 201, TTH, 600, 680, { instructor: 'Instructor N' });  // beside ANTH 220
  const o205 = mk('ANTH', '2027-28', 'AU', 205, MWF, 540, 590, { joint: 'with ARCHY 205' });      // ARCHY 205's partner, beside its card
  const noOutline = [mk('ANTH', '2027-28', 'WI', 216, MWF, 600, 650), mk('ANTH', '2027-28', 'AU', 230, NONE, null, null),
    mk('ANTH', '2026-27', 'AU', 217, MWF, 600, 650), mk('BIO A', '2027-28', 'AU', 301, MWF, 600, 650), mk('ANTH', '2027-28', 'AU', '2XX', MWF, 600, 650)];
  const oSecs = secs.concat(noOutline, [o201, o220, o205, o215]);
  const a205b = mk('ARCHY', '2027-28', 'AU', 205, MWF, 540, 590, { section: 'B' });                // a second card ANTH 205 is a partner of
  const b205 = mk('BIO A', '2027-28', 'AU', 205, MWF, 540, 590, { joint: 'with ANTH 205' });        // a partner on a third sheet, not named
  const oPlan = Object.assign({}, plan, { sections: oSecs });
  assert.deepStrictEqual([V.outlines(oPlan, oSecs, 'AU').map(c => c.id), V.outlines(oPlan, oSecs, 'WI').map(c => c.fullName)], [[o215.id, o205.id, o220.id, o201.id], ['ANTH 216']],
    'the other sheets\' 200-level sections of the quarter and plan year with a time, by start and name; not ARCHY\'s, a 300, "2XX", one with no time, or last year\'s');
  // The strip at the right of each day (Ben, 20 December 2026): 24 px for one outline at a time, 20 px more for each
  // other one at once, none on a day with no outline.
  const oBoxes = V.boxes(V.outlines(oPlan, oSecs, 'AU'));
  assert.deepStrictEqual([V.STRIP_LANE, plain(V.strips([])), plain(V.strips(oBoxes))], [20, [0, 0, 0, 0, 0], [24, 44, 24, 44, 24]],
    'strips: none with no outline; one lane on M/W/F, where ANTH 215 and ANTH 205 do not meet at once; two on T/Th');
  const t221 = mk('ANTH', '2027-28', 'AU', 221, MW, 600, 680), t222 = mk('ANTH', '2027-28', 'AU', 222, MW, 600, 680);
  const t223 = mk('BIO A', '2027-28', 'AU', 223, MW, 600, 680), t224 = mk('BIO A', '2027-28', 'AU', 224, ['X', '', '', '', ''], 870, 920);
  const tSecs = secs.concat([t221, t222, t223, t224]), tPlan = Object.assign({}, plan, { sections: tSecs });
  assert.deepStrictEqual(plain(V.strips(V.boxes(V.outlines(tPlan, tSecs, 'AU')))), [64, 0, 64, 0, 0], 'three at once on M/W, as on ARCHY\'s Winter Monday: 64 px');
  // The hour-load meter (PLAN.md, step 7): P3's count for the quarter, from every sheet's sections.
  const meter = plain(V.hourMeter(plan, secs, AU)), hourOf = (m, slot) => m.hours.find(h => h.slot === slot);
  assert.deepStrictEqual([meter.hours.length, Math.round(meter.totalHours * 60), meter.cap], [50, 1130, 6],
    'Autumn 2027, all sheets: 1130 minutes, ARCHY 486 and its partner ANTH 486 counted once; not Winter, Summer or last year');
  assert.deepStrictEqual([hourOf(meter, 'Mon 10:30').hours, hourOf(meter, 'Mon 10:30').ids, hourOf(meter, 'Tue 13:30').ids, hourOf(meter, 'Tue 13:30').courses],
    [2, [a3.id, a4.id], [a5.id, n1.id], 'ARCHY 486/ANTH 486'], 'ARCHY 300 and ARCHY 482 side by side; a joint pair on two sheets as one meeting');
  const p3Slots = (pl, list) => plain(E.scheduleChecks(list.filter(c => c.quarter === 'AU' && c.year === '2027'), pl.settings)).filter(r => r.rule === 'P3').map(r => r.key.split('|')[2]);
  const overSlots = m => m.hours.filter(h => h.over).map(h => h.slot);
  const crowd = [0, 1, 2, 3, 4, 5, 6].map(i => mk('ANTH', '2027-28', 'AU', 340 + i, MWF, 690, 740));
  const cSecs = secs.concat(crowd), cPlan = Object.assign({}, plan, { sections: cSecs }), cMeter = plain(V.hourMeter(cPlan, cSecs, AU));
  assert.deepStrictEqual([overSlots(meter), overSlots(cMeter), p3Slots(cPlan, cSecs)], [[], ['Mon 11:30', 'Wed 11:30', 'Fri 11:30'], ['Mon 11:30', 'Wed 11:30', 'Fri 11:30']],
    'seven ANTH classes at 11:30 put M/W/F 11:30 over the limit, the hours of the P3 notes');
  const toNoon = V.moveStep(cSecs, [{ id: a3.id, days: MW, start: 690, end: 770 }], 'move ARCHY 300 A');
  const cMoved = V.applyStep(cSecs, toNoon, 'after'), movedMeter = plain(V.hourMeter(cPlan, cMoved, AU));
  const cBack = V.undo(V.record({ past: [], future: [] }, toNoon), cMoved).sections;
  assert.deepStrictEqual([hourOf(movedMeter, 'Mon 11:30').hours, hourOf(movedMeter, 'Mon 12:30').hours, hourOf(movedMeter, 'Mon 10:30').hours, overSlots(movedMeter)],
    [8, 0.5, 1, p3Slots(cPlan, cMoved)], 'after a move: 8 hours at Mon 11:30, ARCHY 300\'s last half hour in 12:30, ARCHY 482 alone at 10:30, and the over hours still those of P3');
  assert.deepStrictEqual(plain(V.hourMeter(cPlan, cBack, AU)), cMeter, 'Undo puts the meter back');
  // A pair from the catalog (Ref_GenEd titles in the plan's settings) meeting at one time counts once, as for P3.
  const pairRows = plan.settings.genEdRows.concat([['ARCHY 450', '', '', '', 'Lab Methods'], ['ARCHY 550', '', '', '', 'Lab Methods']]);
  const pSecs = secs.concat([mk('ARCHY', '2027-28', 'AU', 450, ['', '', '', '', 'X'], 630, 680), mk('ARCHY', '2027-28', 'AU', 550, ['', '', '', '', 'X'], 630, 680)]);
  const pPlan = Object.assign({}, plan, { sections: pSecs, settings: Object.assign({}, plan.settings, { genEdRows: pairRows }) });
  assert.deepStrictEqual([hourOf(plain(V.hourMeter(pPlan, pSecs, AU)), 'Fri 10:30').hours, hourOf(plain(V.hourMeter(plan, pSecs, AU)), 'Fri 10:30').hours], [1, 2],
    'ARCHY 450 and ARCHY 550, one title in the catalog, count once at Friday 10:30; without the titles, twice');
  // Style rules the test page cannot draw: bars in the 200-level colour, named sideways in one line, and no taps (but
  // no dimming) while a card is picked up.
  assert(/\n    \.outline \{ position: absolute; z-index: 0; [^}]*border: 1px solid var\(--lc\);/.test(html) &&
    /\n    \.outline \.line \{ display: inline-block; writing-mode: vertical-rl; white-space: nowrap; font-size: 14px; font-weight: 700; \}/.test(html) &&
    /\n    \.holding \.outline \{ pointer-events: none; \}/.test(html) && !/\.holding \.outline \{[^}]*opacity/.test(html) &&
    /\n    \.outline:focus-visible \{ z-index: 2; \}/.test(html),
    'outlines: bars in the 200-level colour, named sideways, not tappable but not dimmed while a card is picked up, and in front of the cards with the focus');
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner, oPlan)));
    const cols = () => g.el('grid').children.filter(e => e.className === 'day-col');
    const outs = id => g.el('grid').all().filter(e => e.getAttribute('data-outline') === id);
    const placed = () => cols().map(col => col.children.filter(e => e.getAttribute('data-outline')).map(e => [e.textContent, e.style.top, e.style.height, e.style.left, e.style.width]));
    const mon = [['ANTH 215 A', '0px', '100px', 'calc(100% - 21px)', '18px'], ['ANTH 205 A', '180px', '100px', 'calc(100% - 21px)', '18px']];
    const tue = [['ANTH 220 A', '300px', '160px', 'calc(100% - 41px)', '18px'], ['BIO A 201 A', '300px', '160px', 'calc(100% - 21px)', '18px']];
    assert.deepStrictEqual(placed(), [mon, tue, mon, tue, mon], 'a bar in the strip on each day at its time; two at one time side by side' + tag);
    // The cards share what the meter and the strip leave: 10 + 24 px on M/W/F, 10 + 44 px on T/Th.
    assert.deepStrictEqual([a1, a3, a4, a2].map(c => [g.boxes(c.id)[0].style.left, g.boxes(c.id)[0].style.width]),
      [['calc(10px + (100% - 34px) * 0 / 1)', 'calc((100% - 34px) / 1)'], ['calc(10px + (100% - 34px) * 0 / 2)', 'calc((100% - 34px) / 2)'],
        ['calc(10px + (100% - 34px) * 1 / 2)', 'calc((100% - 34px) / 2)'], ['calc(10px + (100% - 54px) * 0 / 1)', 'calc((100% - 54px) / 1)']], 'the cards stop at the meter and the strip' + tag);
    assert.strictEqual(g.boxes(a1.id)[0].style.top, '180px', 'the grid starts at 7:30 to fit ANTH 215, so ARCHY 205 at 9:00 is 180 px down' + tag);
    const meterAt = slot => g.el('grid').all().find(e => e.getAttribute && e.getAttribute('data-hour') === slot);
    assert.deepStrictEqual([meterAt('Mon 8:30').style.top, meterAt('Mon 17:30').style.top, meterAt('Mon 17:30').style.height], ['120px', '1200px', '60px'],
      'the meter from 7:30 too: 8:30 is 120 px down, and the 5:30 hour is cut at 6:00' + tag);
    // The ghost layer (step 7) is last in each column and takes no focus, so it is left out here.
    assert(cols().every(col => { const k = col.children.filter(e => e.className !== 'ghost-layer').map(e => !!e.getAttribute('data-outline')); return k.indexOf(true) === -1 || k.slice(k.indexOf(true)).every(Boolean); }),
      'each day\'s outlines come after its cards' + tag);
    const o = outs(o215.id)[0];
    assert.deepStrictEqual([o.tagName, o.className, o.getAttribute('data-id'), o.getAttribute('data-drag'), o.getAttribute('aria-label')],
      ['button', 'outline lv200', null, null, 'ANTH 215 A, Course 215, M/W/F 7:30 AM to 8:20 AM, from the ANTH sheet'], 'a button, not a card: nothing drags it' + tag);
    assert.strictEqual(g.el('gridNote').textContent, 'The grid shows ARCHY cards, and the other sheets\u2019 200-level courses as bars at the right of each day; the rules check every sheet.' +
      ' The hour-load meter at the left of each day shows the class hours of every sheet in each hour, against the limit of rule P3. Each hour is grey up to the limit and amber with stripes over it.',
      'the note under the grid' + tag);
    // A tap, even by the owner, who may change ANTH: the details, and nothing picked up; a second tap closes them.
    o.click();
    const oTip = ['ANTH 215 A \u00b7 Course 215', 'Major options: none.', '', 'Row ' + o215.row + ' of the 2027-28 tab, ANTH planning sheet.',
      'Shown because 200-level courses in different sub-disciplines should not meet at the same time. An editor of the ANTH sheet moves it on that sheet\u2019s planner page.'];
    assert.deepStrictEqual([g.el('grid').className, g.cells().length, g.el('tip').hidden, g.el('tip').children.map(c => c.textContent), o.getAttribute('aria-describedby')],
      ['grid', 0, false, oTip, 'tip'], 'a tap by the owner opens the details and picks nothing up' + tag);
    outs(o215.id)[0].click();
    assert.strictEqual(g.el('tip').hidden, true, 'a second tap closes them' + tag);
    // A partner of an ARCHY card meets with it, so its details say so, and who moves it.
    outs(o205.id)[0].click();
    assert.strictEqual(g.el('tip').children.slice(-1)[0].textContent, 'It is a partner of ARCHY 205 A and meets with it. It moves with that card for a person who may change both sheets; ' +
      'otherwise an editor of the ANTH sheet moves it on that sheet\u2019s planner page.', 'a partner\'s details' + tag);
    outs(o205.id)[0].click();
    const g2 = runGrid(strip, r => r.ok(replyFor(owner, Object.assign({}, plan, { sections: secs.concat([a205b, o205, b205]) }))));
    g2.el('grid').all().filter(e => e.getAttribute('data-outline') === o205.id)[0].click();
    assert.strictEqual(g2.el('tip').children.slice(-1)[0].textContent, 'It is a partner of ARCHY 205 A and ARCHY 205 B and meets with them. It moves with those cards for a person who may change both ' +
      'sheets; otherwise an editor of the ANTH sheet moves it on that sheet\u2019s planner page.', 'a partner of two cards' + tag);
    // A rest of the pointer, and a focus a key moved, open them too.
    g.fire(outs(o220.id)[0], 'mouseenter');
    g.flush();
    assert.deepStrictEqual([g.el('tip').hidden, g.el('tip').children[0].textContent], [false, 'ANTH 220 A \u00b7 Course 220'], 'on a rest of the pointer' + tag);
    g.fire(outs(o220.id)[0], 'mouseleave');
    g.flush();
    g.key('Tab');
    outs(o201.id)[0].focus();
    assert.deepStrictEqual([g.el('tip').hidden, g.el('tip').children[0].textContent], [false, 'BIO A 201 A \u00b7 Course 201'], 'on a focus from the keyboard' + tag);
    g.key('Escape');
    // While a card is held, a tap on an outline does nothing.
    g.boxes(a1.id)[0].click();
    outs(o215.id)[0].click();
    assert.deepStrictEqual([g.el('grid').className, g.boxes(a1.id)[0].getAttribute('aria-pressed'), g.el('tip').hidden], ['grid holding', 'true', true],
      'a tap on an outline while ARCHY 205 is held leaves it held and opens nothing' + tag);
    // The slots stop at the strip, so the bars stay in view while the card is placed.
    const rights = {};
    g.cells().forEach(c => { rights[c.getAttribute('data-day')] = (rights[c.getAttribute('data-day')] || new Set()).add(c.style.right); });
    assert.deepStrictEqual(Object.keys(rights).sort().map(d => [d, [...rights[d]]]), [['0', ['26px']], ['2', ['26px']], ['4', ['26px']]],
      'every slot of ARCHY 205, on M/W/F, ends 2 px before the 24 px strip' + tag);
    // Three at once, as on ARCHY's Winter Monday: three lanes in a 64 px strip; a bar alone later that day takes the
    // whole strip; no strip on T/Th, where the cards keep the column.
    const g3 = runGrid(strip, r => r.ok(replyFor(owner, tPlan)));
    const bars3 = g3.el('grid').children.filter(e => e.className === 'day-col')[0].children.filter(e => e.getAttribute('data-outline'))
      .map(e => [e.textContent, e.style.left, e.style.width]);
    assert.deepStrictEqual(bars3, [['ANTH 221 A', 'calc(100% - 61px)', '18px'], ['ANTH 222 A', 'calc(100% - 41px)', '18px'], ['BIO A 223 A', 'calc(100% - 21px)', '18px'],
      ['BIO A 224 A', 'calc(100% - 61px)', '58px']], 'three lanes on Monday, and one bar alone across the strip' + tag);
    assert.deepStrictEqual([a3, a2].map(c => g3.boxes(c.id)[0].style.width), ['calc((100% - 74px) / 2)', 'calc((100% - 10px) / 1)'],
      'cards beside the meter and a 64 px strip; on Tuesday, with no strip, beside the meter only' + tag);
    const slotRights = (gg, id) => {
      gg.boxes(id)[0].click();
      const r = {};
      gg.cells().forEach(c => { r[c.getAttribute('data-day')] = (r[c.getAttribute('data-day')] || new Set()).add(c.style.right); });
      gg.key('Escape');
      return Object.keys(r).sort().map(d => [d, [...r[d]]]);
    };
    assert.deepStrictEqual(slotRights(g3, a3.id), [['0', ['66px']], ['1', [undefined]], ['2', ['66px']], ['3', [undefined]], ['4', [undefined]]],
      'the slots of ARCHY 300 stop at the 64 px strip on M/W, and keep the column on the days with none' + tag);
  }

  // The hour-load meter on the page (PLAN.md, step 7), with seven ANTH classes at 11:30 on M/W/F.
  assert(/\n    \.meter-hour \{ position: absolute; left: 0; width: 10px; z-index: 0; \}/.test(html) &&
    /\n    \.meter-bar \{ position: absolute; left: 2px; width: 6px; top: 1px; bottom: 1px; overflow: hidden; border-radius: 2px; background: #E9E6EF;\s+forced-color-adjust: none; \}/.test(html) &&
    /\n    \.meter-fill \{ position: absolute; left: 0; right: 0; bottom: 0; background: #7E7889; \}/.test(html) &&
    /\n    \.meter-hour\.over \.meter-fill \{ background: repeating-linear-gradient\(45deg, var\(--think\) 0, var\(--think\) 3px, var\(--think-bg\) 3px, var\(--think-bg\) 5px\); \}/.test(html) &&
    /\n    \.cell \{ position: absolute; left: 12px; right: 2px;/.test(html),
    'the meter: a 6 px bar in a 10 px lane, grey on a light track, amber with stripes over the limit, its colours kept in forced colours; the slots start after it');
  assert(/<p id="gridNote" class="muted"><\/p>\s*<details id="meterBox" class="meter-table">\s*<summary>Hour load \(rule P3\) as a table<\/summary>\s*<table id="meterTable"><\/table>\s*<\/details>/.test(html),
    'the table view, closed, under the note');
  const hw = V.hourText(cMeter, hourOf(cMeter, 'Mon 11:30'), 'ARCHY', false), hw1 = V.hourText(meter, hourOf(meter, 'Tue 10:30'), 'ARCHY', true);
  assert.deepStrictEqual(plain([hw, hw1.lines[0][1], V.hourText(meter, hourOf(meter, 'Thu 17:30'), 'ARCHY', false).lines.map(l => l[1])[1]]),
    [{ head: 'Monday, 11:30 AM to 12:30 PM', lines: [[null, '7 class hours of the quarter\u2019s 39.8 weekly class hours. The limit is 6 an hour: 12% of the weekly hours, with at least 50 assumed.'],
      ['think-text', 'Over the limit (rule P3). No ARCHY card meets in this hour, so the Rules list has no note for it.'],
      [null, 'Classes: ANTH 340, ANTH 341, ANTH 342, ANTH 343, ANTH 344, ANTH 345, ANTH 346.'],
      ['muted', 'Counted as rule P3 counts: the classes of every sheet, each with the 10 minutes of passing time after it, sections that meet together once, and none in rooms the policy exempts.']] },
    '1 class hour of the quarter\u2019s 18.8 weekly class hours. The limit is 6 an hour: 12% of the weekly hours, with at least 50 assumed.', 'No class meets in this hour.'],
    'the words of an hour: over, with no focus card; one hour; none');
  assert.deepStrictEqual(V.hourText(cMeter, Object.assign({}, hourOf(cMeter, 'Mon 11:30'), { ids: [a3.id] }), 'ARCHY', true).lines[1][1], 'Over the limit (rule P3).', 'with a focus card, the note is in the list');
  assert.deepStrictEqual([hw1.lines.length, plain(hw1.lines).map(l => l[0]), hw1.head, V.hourText(meter, hourOf(meter, 'Thu 17:30'), 'ARCHY', false).head],
    [3, [null, null, 'muted'], 'Tuesday, 10:30 AM to 11:30 AM', 'Thursday, 5:30 PM to 6:30 PM'], 'an hour within the limit has no over line; the day and times of the hour');
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner, cPlan)));
    const cols = () => g.el('grid').children.filter(e => e.className === 'day-col');
    const hours = () => g.el('grid').all().filter(e => e.getAttribute && e.getAttribute('data-hour'));
    const hourEl = slot => hours().find(e => e.getAttribute('data-hour') === slot);
    const fillOf = slot => hourEl(slot).children[0].children[0].style.height;
    assert.deepStrictEqual(cols().map(col => col.children.slice(0, 10).map(e => e.getAttribute('data-hour'))),
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => [8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(h => d + ' ' + h + ':30')), 'ten hours a day, first in each day column, before its cards' + tag);
    assert(hours().every(e => e.tagName === 'div' && e.getAttribute('aria-hidden') === 'true' && e.children.length === 1 && e.children[0].className === 'meter-bar' &&
      e.children[0].children.length === 1 && e.children[0].children[0].className === 'meter-fill'), 'hidden from screen readers, not buttons; a bar and its fill' + tag);
    assert.deepStrictEqual([hourEl('Mon 8:30').style.top, hourEl('Mon 8:30').style.height, hourEl('Mon 17:30').style.top, hourEl('Mon 17:30').style.height],
      ['60px', '120px', '1140px', '60px'], 'from 8:30 at 2 px a minute; the 5:30 hour cut at 6:00, where the grid ends' + tag);
    assert.deepStrictEqual([fillOf('Mon 8:30'), fillOf('Mon 10:30'), fillOf('Tue 8:30'), fillOf('Mon 11:30'), hourEl('Mon 11:30').className, hourEl('Mon 10:30').className],
      ['15.3%', '33.3%', '0%', '100%', 'meter-hour over', 'meter-hour'], 'filled to the share of the limit: 55 minutes, 2 hours, none, and 7 hours over the limit of 6' + tag);
    // The details box on a rest of the pointer, and closed when it leaves.
    g.fire(hourEl('Mon 11:30'), 'mouseenter');
    assert.strictEqual(g.el('tip').hidden, true, 'not at once' + tag);
    g.flush();
    assert.deepStrictEqual([g.el('tip').hidden, g.el('tip').children.map(e => e.textContent), g.el('tip').children.map(e => e.className)],
      [false, [hw.head].concat(hw.lines.map(l => l[1])), ['', '', 'think-text', '', 'muted']], 'the hour\'s words in the box' + tag);
    g.fire(hourEl('Mon 11:30'), 'mouseleave');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, true, 'closed when the pointer leaves' + tag);
    // The table: a caption, a heading for each day, and a row for each hour.
    const table = g.el('meterTable');
    const rowsOf = () => table.children[2].children.map(tr => tr.children.map(c => c.textContent));
    assert.deepStrictEqual([table.children.map(e => e.tagName), table.children[0].textContent, table.children[1].children[0].children.map(c => [c.tagName, c.textContent, c.getAttribute('scope')])],
      [['caption', 'thead', 'tbody'], 'Class hours of every sheet in each hour of Autumn 2027: 39.8 weekly class hours, and a limit of 6 an hour (rule P3).',
        [['th', 'Hour', 'col'], ['th', 'Mon', 'col'], ['th', 'Tue', 'col'], ['th', 'Wed', 'col'], ['th', 'Thu', 'col'], ['th', 'Fri', 'col']]], 'the table: caption and day headings' + tag);
    assert.deepStrictEqual([rowsOf().length, rowsOf()[0], rowsOf()[2], rowsOf()[3], table.children[2].children[3].children.map(c => c.className),
      table.children[2].children[3].children[0].getAttribute('scope')],
      [10, ['8:30 AM', '0.9', '0', '0.9', '0', '0.9'], ['10:30 AM', '2', '1', '2', '1', '0'], ['11:30 AM', '7 (over)', '0', '7 (over)', '0', '7 (over)'],
        ['', 'over', '', 'over', '', 'over'], 'row'], 'ten rows; hours to one decimal place; over the limit marked in words' + tag);
    // A move and its Undo redraw the meter and the table.
    g.boxes(a1.id)[0].click();
    assert.strictEqual(hours().length, 50, 'the meter stays while a card is picked up' + tag);
    g.fire(hourEl('Mon 10:30'), 'mouseenter');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, true, 'but opens no details then, so the box never covers the slots' + tag);
    g.cell(0, 690).click();
    assert.deepStrictEqual([g.el('note').textContent, fillOf('Mon 8:30'), rowsOf()[3][1], hourEl('Mon 11:30').className],
      ['Moved ARCHY 205 A to M/W/F 11:30 AM to 12:20 PM.', '6.9%', '8 (over)', 'meter-hour over'], 'after a move: ARCHY 205 leaves 8:30 and makes 8 hours at 11:30' + tag);
    g.el('undo').click();
    assert.deepStrictEqual([fillOf('Mon 8:30'), rowsOf()[3][1]], ['15.3%', '7 (over)'], 'Undo puts the meter back' + tag);
  }

  // Tab into the details' links and out again (Ben, 14 December 2026). The box has links, so it has no tooltip role.
  assert(/<div id="tip" class="tip" hidden><\/div>/.test(html) && !/role="tooltip"/.test(html), 'the details box has no tooltip role');
  assert(/\n    a \{ color: inherit; text-decoration: underline; \}\n/.test(html), 'every link keeps its text\'s colour, underlined');
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner, optPlan)));
    const box = id => g.boxes(id)[0];
    const tipLinks = () => g.el('tip').all().filter(e => e.tagName === 'a');
    const card = box(a3.id);
    g.key('Tab');
    card.focus();
    assert.deepStrictEqual([g.el('tip').hidden, tipLinks().map(a => a.textContent)], [false, ['ASCI']], 'a key opens the details, with one link' + tag);
    const asci = tipLinks()[0];
    assert.strictEqual(g.press(card, 'Tab'), true, 'Tab on the card is the page\'s' + tag);
    assert.deepStrictEqual([g.doc.activeElement === asci, g.el('tip').hidden, card.getAttribute('aria-describedby')], [true, false, 'tip'], 'Tab moves into the details, which stay open' + tag);
    g.fire(card, 'mouseleave');
    g.fire(g.el('tip'), 'mouseleave');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, false, 'the pointer leaving does not close them while the focus is in them' + tag);
    assert.strictEqual(g.press(asci, 'Tab', true), true);
    assert.deepStrictEqual([g.doc.activeElement === card, g.el('tip').hidden], [true, false], 'Shift+Tab on the first link: back to the card, details open' + tag);
    assert.strictEqual(tipLinks()[0], asci, 'and not drawn again' + tag);
    assert.strictEqual(g.press(card, 'Tab', true), false, 'Shift+Tab on the card is the browser\'s');
    // Tab on the last link goes on to the element after the card, as Tab would have; the details close.
    g.press(card, 'Tab');
    const reach = g.doc.querySelectorAll().filter(e => !g.el('tip').contains(e) && !e.hidden && !e.disabled);
    const next = reach[reach.indexOf(card) + 1];
    assert(next && next !== card, 'something follows the card');
    let hops = 0;
    card.addEventListener('focus', () => { hops++; });
    assert.strictEqual(g.press(g.doc.activeElement, 'Tab'), true);
    assert.strictEqual(hops, 0, 'the focus goes straight to the next element' + tag);
    assert.deepStrictEqual([g.doc.activeElement === next, card.getAttribute('aria-describedby')], [true, null], 'Tab on the last link: the element after the card' + tag);
    assert.strictEqual(g.el('tip').hidden, !(next.getAttribute && next.getAttribute('data-id')), 'the details close, or show the next card\'s' + tag);
    // Escape in the box closes it and puts the focus back on the card, opening nothing.
    g.key('Escape');
    g.key('Tab');
    card.focus();
    g.press(card, 'Tab');
    g.press(g.doc.activeElement, 'Escape');
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === card], [true, true], 'Escape: closed, the focus on the card' + tag);
    // Scrolling the page closes the box and puts the focus back on the card too.
    g.key('Tab');
    card.focus();
    g.press(card, 'Tab');
    g.scroll(g.el('grid'));
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === card], [true, true], 'scrolling: closed, the focus on the card' + tag);
    // Focus moving elsewhere from a link (a click on Undo) closes the box and leaves the focus there.
    g.key('Tab');
    card.focus();
    g.press(card, 'Tab');
    g.el('undo').focus();
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === g.el('undo')], [true, true], 'the focus leaving the box closes it' + tag);
    // A press on the box's text keeps it open when the link loses the focus to nothing, as Safari does.
    g.key('Tab');
    card.focus();
    g.press(card, 'Tab');
    const link = g.doc.activeElement;
    g.mouse(g.el('tip'));
    (link.listeners.blur || []).forEach(f => f.call(link, { type: 'blur', relatedTarget: null }));
    assert.strictEqual(g.el('tip').hidden, false, 'a press on the box keeps it open' + tag);
    g.mouseUp();
    (link.listeners.blur || []).forEach(f => f.call(link, { type: 'blur', relatedTarget: null }));
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === card], [true, true], 'after the press, losing the focus to nothing (as when a link opens its tab) closes it, the focus back on the card' + tag);
    // A touch, which some browsers send as pointer events alone: on the box it keeps the box open; elsewhere it closes it.
    const pointer = (type, target) => { (target && target.listeners[type] || []).forEach(f => f.call(target, { type, target })); (g.doc.listeners[type] || []).forEach(f => f({ type, target })); };
    g.el('undo').focus();
    g.key('Tab');
    card.focus();
    g.press(card, 'Tab');
    const link2 = g.doc.activeElement;
    assert.strictEqual(link2.tagName, 'a');
    pointer('pointerdown', g.el('tip'));
    (link2.listeners.blur || []).forEach(f => f.call(link2, { type: 'blur', relatedTarget: null }));
    assert.strictEqual(g.el('tip').hidden, false, 'a touch on the box keeps it open' + tag);
    pointer('pointerup');
    (link2.listeners.blur || []).forEach(f => f.call(link2, { type: 'blur', relatedTarget: null }));
    assert.strictEqual(g.el('tip').hidden, true, 'after the touch, losing the focus to nothing closes it' + tag);
    g.el('undo').focus();
    g.key('Tab');
    card.focus();
    assert.strictEqual(g.el('tip').hidden, false);
    pointer('pointerdown', g.el('panelBody'));
    assert.strictEqual(g.el('tip').hidden, true, 'a touch elsewhere closes it' + tag);
    pointer('pointerup');
    // A card whose details have no link: Tab is the browser's.
    const t361 = g.buttons('trayList', /ARCHY 361/)[0];
    g.key('Tab');
    t361.focus();
    assert.deepStrictEqual([g.el('tip').hidden, tipLinks().length, g.press(t361, 'Tab')], [false, 0, false], 'no link: Tab goes on' + tag);
    g.key('Escape');
    // A click on a link while the card has the focus: the focus goes to the link, and the box stays.
    g.key('Tab');
    card.focus();
    const first = tipLinks()[0];
    g.mouse(first);
    first.focus();
    g.mouseUp();
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === first], [false, true], 'a click on a link keeps the box' + tag);
    // A click on the card while a link has the focus: the box stays too.
    g.mouse(card);
    card.focus();
    g.mouseUp();
    assert.deepStrictEqual([g.el('tip').hidden, g.doc.activeElement === card], [false, true], 'a click back on the card keeps it' + tag);
    // A press on the box's text while the card has the focus, which goes to nothing.
    g.mouse(g.el('tip'));
    (card.listeners.blur || []).forEach(f => f.call(card, { type: 'blur', relatedTarget: null }));
    assert.strictEqual(g.el('tip').hidden, false, 'a press on the box keeps it, the card having had the focus' + tag);
    g.mouseUp();
    (card.listeners.blur || []).forEach(f => f.call(card, { type: 'blur', relatedTarget: null }));
    assert.strictEqual(g.el('tip').hidden, true, 'after it, the card losing the focus closes the box' + tag);
    // Two links: Tab and Shift+Tab between them are the browser's; Tab on the second goes on past the card.
    const g2 = runGrid(strip, r => r.ok(replyFor(owner, Object.assign({}, optPlan, { links: { options: { ASCI: 'https://example.edu/options/asci', IA: 'https://example.edu/options/ia' } } }))));
    const card2 = g2.boxes(a3.id)[0];
    g2.key('Tab');
    card2.focus();
    g2.press(card2, 'Tab');
    const [l1, l2] = g2.el('tip').all().filter(e => e.tagName === 'a');
    assert.deepStrictEqual([l1.textContent, l2.textContent, g2.doc.activeElement === l1], ['ASCI', 'IA', true], 'two links, the first focused' + tag);
    assert.strictEqual(g2.press(l1, 'Tab'), false, 'Tab on the first of two is the browser\'s' + tag);
    l2.focus();
    assert.strictEqual(g2.el('tip').hidden, false, 'the focus moving between links keeps the box' + tag);
    assert.strictEqual(g2.press(l2, 'Tab', true), false, 'Shift+Tab on the second is the browser\'s' + tag);
    l1.focus();
    l2.focus();
    assert.deepStrictEqual([g2.press(l2, 'Tab'), g2.el('tip').hidden || g2.el('tip').children[0].textContent.split(' · ')[0] !== 'ARCHY 300 A'], [true, true], 'Tab on the second goes on, closing the box' + tag);
    // The box placed right after the card, a hidden button, then a button that is not a card: Tab on the last link
    // skips the box and the hidden button, and the box closes.
    const g3 = runGrid(strip, r => r.ok(replyFor(owner, optPlan)));
    const card3 = g3.boxes(a3.id)[0], ghost = g3.doc.createElement('button'), plainBtn = g3.doc.createElement('button');
    ghost.hidden = true;
    const qsa = g3.doc.querySelectorAll;
    g3.doc.querySelectorAll = () => {
      const all = qsa(), inBox = all.filter(e => g3.el('tip').contains(e)), rest = all.filter(e => !inBox.includes(e)), i = rest.indexOf(card3);
      return rest.slice(0, i + 1).concat(inBox, [ghost, plainBtn], rest.slice(i + 1));
    };
    g3.key('Tab');
    card3.focus();
    g3.press(card3, 'Tab');
    assert.strictEqual(g3.press(g3.doc.activeElement, 'Tab'), true);
    assert.deepStrictEqual([g3.doc.activeElement === plainBtn, g3.el('tip').hidden], [true, true], 'past the box and a hidden button; the box closes' + tag);
    // The page's own focus moves keep the box open even when a blur names no relatedTarget.
    g3.doc.noRelatedTarget = true;
    g3.key('Tab');
    card3.focus();
    g3.press(card3, 'Tab');
    assert.deepStrictEqual([g3.el('tip').hidden, g3.doc.activeElement.tagName], [false, 'a'], 'into the box, with no relatedTarget' + tag);
    g3.press(g3.doc.activeElement, 'Tab', true);
    assert.deepStrictEqual([g3.el('tip').hidden, g3.doc.activeElement === card3], [false, true], 'and back to the card' + tag);
    g3.doc.noRelatedTarget = false;
    g3.key('Escape');
    // Tab on a card while another card's box is open is the browser's.
    const a1Card = g3.boxes(a1.id)[0];
    g3.mouse(a1Card);
    a1Card.focus();
    g3.mouseUp();
    g3.fire(card3, 'mouseenter');
    g3.flush();
    assert.deepStrictEqual([g3.el('tip').hidden, g3.el('tip').all().filter(e => e.tagName === 'a').length, g3.press(a1Card, 'Tab')], [false, 1, false],
      'Tab on a card while another card\'s box is open' + tag);
  }

  // Links to the UW catalog (Ben, 14 December 2026). The view: a course's entry, and text cut into parts.
  const catalog = { ARCHY: 'https://example.edu/crscat/archeo.html#top', 'BIO A': 'https://example.edu/crscat/bioanth.html', ANTH: 'http://example.edu/crscat/anthro.html' };
  const catRows = genEdRows.concat([['ARCHY 499', '', '', '', 'Undergraduate Research'], ['ARCHY 300', '', '', '', 'Course 300']]);
  const catPlan = Object.assign({}, plan, { settings: Object.assign({}, plan.settings, { genEdRows: catRows }), links: { options: {}, catalog } });
  const arch = n => 'https://example.edu/crscat/archeo.html#archy' + n, bioa201 = 'https://example.edu/crscat/bioanth.html#bioa201';
  assert.deepStrictEqual([V.coursePattern(catPlan).source, V.coursePattern(catPlan).flags], [S('prefixCoursePattern_')(catPlan.settings.prefixes).source, 'gi'],
    'the page finds course names as the server does');
  assert.strictEqual(V.coursePattern({ settings: { prefixes: [] } }), null, 'no prefixes, no pattern');
  assert.deepStrictEqual(['ARCHY 205', 'BIO A 201', 'BIOA 201', ' ARCHY 317 ', 'ANTH 100', 'ARCHY 269', 'ARCHY 2xx', 'ARCHY 205/305', 'ARCHY 205 A', 'STAT 311', ''].map(n => V.catalogUrl(catPlan, n)),
    [arch(205), bioa201, bioa201, arch(317), '', '', '', '', '', '', ''],
    'a catalog course\'s entry, without the page\'s #part; none for an http page, a course not on Ref_GenEd, a placeholder, a pair, a section or another department');
  assert.strictEqual(V.catalogUrl(plan, 'ARCHY 205'), '', 'no catalog pages, no links');
  assert.strictEqual(V.catalogUrl(Object.assign({}, catPlan, { links: { catalog: { ARCHY: 'https://example.edu/"x' } } }), 'ARCHY 205'), '', 'an address with a quote mark is not used');
  assert.strictEqual(V.catalogUrl(Object.assign({}, catPlan, { links: { catalog: { toString: 'https://example.edu/x' } } }), 'ARCHY 205'), '', 'a prefix the catalog list lacks');
  const said = 'ANTH 215 and ARCHY 205 meet at the same time, as does BIOA 201; the ARCHY 2027-28 tab; ARCHY 205/305; STAT 311; ARCHY 317.';
  const parts = plain(V.courseParts(catPlan, said));
  assert.deepStrictEqual(parts, [{ text: 'ANTH 215 and ', url: '' }, { text: 'ARCHY 205', url: arch(205) }, { text: ' meet at the same time, as does ', url: '' },
    { text: 'BIOA 201', url: bioa201 }, { text: '; the ARCHY 2027-28 tab; ARCHY 205/305; STAT 311; ', url: '' }, { text: 'ARCHY 317', url: arch(317) }, { text: '.', url: '' }],
    'each catalog course in a sentence, as written; a year, a pair, an http page and another department stay text');
  assert.deepStrictEqual(plain(V.courseParts(catPlan, said)), parts, 'the same again: the pattern starts afresh');
  assert.strictEqual(parts.map(x => x.text).join(''), said, 'the parts join into the sentence');
  assert.deepStrictEqual([plain(V.courseParts(catPlan, '')), plain(V.courseParts(null, 'ARCHY 205')), plain(V.courseParts(catPlan, null)), plain(V.courseParts(catPlan, 'ARCHY 205'))],
    [[], [{ text: 'ARCHY 205', url: '' }], [], [{ text: 'ARCHY 205', url: arch(205) }]]);
  // The page: the same text as without links, and no link inside a button.
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner, catPlan)));
    const base = runGrid(strip, r => r.ok(replyFor(owner, Object.assign({}, catPlan, { links: { options: {}, catalog: {} } }))));
    const linksIn = root => root.all().filter(e => e.tagName === 'a').map(e => [e.textContent, e.href, e.target, e.rel]);
    const link = (text, url) => [text, url, '_blank', 'noopener noreferrer'];
    const noLinkInButton = gg => ['quarters', 'trayList', 'newList', 'noMeetList', 'otherBox', 'removedBox', 'grid', 'panelBody'].every(id =>
      gg.el(id).all().filter(e => e.tagName === 'button').every(b => !b.all().some(x => x.tagName === 'a')));
    const same = what => ['note', 'saveState', 'trayList', 'noMeetList', 'otherBox', 'removedBox', 'grid', 'panelHead', 'panelBody'].forEach(id =>
      assert.strictEqual(g.el(id).textContent, base.el(id).textContent, id + ': the same text with links as without, ' + what + tag));
    same('at the start');
    assert(noLinkInButton(g), 'no link inside a button' + tag);
    assert.deepStrictEqual(linksIn(g.el('grid')).concat(linksIn(g.el('trayList'))), [], 'cards have no links' + tag);
    const sentence = g.el('panelBody').all().filter(e => e.tagName === 'p' && /^ARCHY 205 /.test(e.textContent))[0];
    assert.deepStrictEqual(linksIn(sentence), [link('ARCHY 205', arch(205))], 'a rule\'s sentence links ARCHY 205' + tag);
    assert.deepStrictEqual(linksIn(g.el('noMeetList')), [link('ARCHY 499 A', arch(499))], 'No meeting time: the name links' + tag);
    assert.deepStrictEqual([/ARCHY 299 A, row /.test(g.el('otherBox').textContent), linksIn(g.el('otherBox'))], [true, []], 'a course not on Ref_GenEd stays text' + tag);
    const g299 = runGrid(strip, r => r.ok(replyFor(owner, Object.assign({}, catPlan, { settings: Object.assign({}, catPlan.settings, { genEdRows: catRows.concat([['ARCHY 299', '', '', '', 'Field School']]) }) }))));
    assert.deepStrictEqual(linksIn(g299.el('otherBox')), [link('ARCHY 299 A', arch(299))], 'on Ref_GenEd, it links' + tag);
    // The details' heading is the link.
    g.fire(g.boxes(a1.id)[0], 'mouseenter');
    g.flush();
    const h3 = g.el('tip').all().filter(e => e.tagName === 'h3')[0];
    assert.deepStrictEqual(linksIn(h3), [link('ARCHY 205 A · Introduction to Archaeology', arch(205))], 'the details\' heading links the catalog entry' + tag);
    g.fire(g.boxes(a1.id)[0], 'mouseleave');
    g.flush();
    const t361 = g.buttons('trayList', /ARCHY 361/)[0];
    g.fire(t361, 'mouseenter');
    g.flush();
    assert.deepStrictEqual(linksIn(g.el('tip')), [link('ARCHY 361 A · Lithic Analysis', arch(361))], 'a tray card\'s details too' + tag);
    g.fire(t361, 'mouseleave');
    g.flush();
    g.fire(g.boxes(a2.id)[0], 'mouseenter');
    g.flush();
    assert.deepStrictEqual([g.el('tip').hidden, linksIn(g.el('tip'))], [false, []], 'ARCHY 269 is not on Ref_GenEd: a plain heading' + tag);
    g.fire(g.boxes(a2.id)[0], 'mouseleave');
    g.flush();
    // A picked-up card's heading; then removed, its name in the list, the save line and the note.
    g.boxes(a1.id)[0].click();
    assert.deepStrictEqual(linksIn(g.el('panelHead')), [link('ARCHY 205 A', arch(205))], 'the picked-up card\'s heading links its entry' + tag);
    assert(noLinkInButton(g), 'no link inside a button, a card picked up' + tag);
    base.boxes(a1.id)[0].click();
    same('a card picked up');
    for (const gg of [g, base]) {
      gg.buttons('panelBody', /^Remove from the plan$/)[0].click();
      gg.runner.rowSaves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Removed from the ARCHY planning sheet: ARCHY 205 A, row ' + a1.row + '.', row: null }));
    }
    same('a card removed');
    assert.deepStrictEqual([linksIn(g.el('removedBox')), g.buttons('removedBox', /^Put back$/).length], [[link('ARCHY 205 A', arch(205))], 1], 'Removed from the plan: the name links; Put back stays a button' + tag);
    assert.deepStrictEqual(linksIn(g.el('saveState')), [link('ARCHY 205', arch(205))], 'the save line links ARCHY 205' + tag);
    assert(linksIn(g.el('note')).length >= 1 && linksIn(g.el('note')).every(x => x[0] === 'ARCHY 205' && x[1] === arch(205)), 'so does the note' + tag);
    assert(noLinkInButton(g), 'no link inside a button, a card removed' + tag);
    // A redraw that leaves the note's text as it was (New course opens) keeps its nodes, so a screen reader has nothing
    // new to read; the New course choices are buttons with no link.
    const kept = g.el('note').children.slice();
    g.el('newCourse').click();
    assert.deepStrictEqual([g.el('note').children.length === kept.length && g.el('note').children.every((x, i) => x === kept[i]), linksIn(g.el('note')).length > 0],
      [true, true], 'an unchanged note is left as it is' + tag);
    assert(g.buttons('newList', /^ARCHY /).length > 0 && noLinkInButton(g), 'New course choices stay plain' + tag);
    // With a heading link and an option link, Tab goes to the heading first; Shift+Tab on it goes back to the card.
    const go = runGrid(strip, r => r.ok(replyFor(owner, Object.assign({}, optPlan, { settings: Object.assign({}, optPlan.settings, { genEdRows: catRows }),
      links: Object.assign({}, optPlan.links, { catalog }) }))));
    const c3 = go.boxes(a3.id)[0], tl = () => go.el('tip').all().filter(e => e.tagName === 'a');
    go.key('Tab');
    c3.focus();
    assert.deepStrictEqual(tl().map(x => x.textContent), ['ARCHY 300 A · Course 300', 'ASCI'], 'the heading, then the option' + tag);
    const [hl, ol] = tl();
    go.press(c3, 'Tab');
    assert.strictEqual(go.doc.activeElement, hl, 'Tab on the card goes to the heading' + tag);
    assert.strictEqual(go.press(hl, 'Tab'), false, 'Tab on the heading is the browser\'s, to the option' + tag);
    ol.focus();
    assert.deepStrictEqual([go.el('tip').hidden, go.press(ol, 'Tab', true)], [false, false], 'Shift+Tab on the option is the browser\'s' + tag);
    hl.focus();
    assert.strictEqual(go.press(hl, 'Tab', true), true);
    assert.deepStrictEqual([go.doc.activeElement === c3, go.el('tip').hidden], [true, false], 'Shift+Tab on the heading: back to the card, the box open' + tag);
    // The "Major options" block and its C1 sentence link their catalog courses as well as the option.
    const optLines = go.el('panelBody').all().filter(e => e.tagName === 'p' && /^(ASCI|IA): |a Core course of the/.test(e.textContent));
    const named = p => (p.textContent.match(/\b(ARCHY|BIO A) \d{3}\b/g) || []).filter(n => catRows.some(r => r[0] === n));
    optLines.forEach(p => assert.deepStrictEqual(linksIn(p).map(x => x[0]).filter(t => !/^(ASCI|IA)$/.test(t)), named(p), p.textContent + ': its catalog courses link' + tag));
    assert(optLines.filter(p => /^(ASCI|IA): /.test(p.textContent)).some(p => named(p).length), 'an options line names a catalog course' + tag);
    assert.deepStrictEqual(linksIn(optLines.filter(p => /a Core course of the/.test(p.textContent))[0]),
      [link('BIO A 201', bioa201), link('ASCI', 'https://example.edu/options/asci')], 'the C1 sentence links BIO A 201 and ASCI' + tag);
    // The note while # TAs are saving links the course too.
    go.key('Escape');
    go.boxes(a3.id)[0].click();
    go.el('panelBody').all().filter(e => e.tagName === 'input' && e.id === 'field-tas')[0].value = '2';
    go.buttons('panelBody', /^Save to the planning sheet$/)[0].click();
    assert.deepStrictEqual([go.el('note').textContent, linksIn(go.el('note'))], ['Saving ARCHY 300 A to the ARCHY planning sheet\u2026', [link('ARCHY 300', arch(300))]],
      'the note while saving links ARCHY 300' + tag);
  }

  // A viewer: the plan is drawn, nothing moves, and no fix is offered.
  const viewer = runGrid(false, r => r.ok(replyFor({ email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false })));
  // A tap shows a viewer the card's details in place of a note (Ben, 14 December 2026); a second tap, or a press outside
  // the box and the card, closes them.
  const v1 = viewer.boxes(a1.id)[0], v2 = viewer.boxes(a2.id)[0];
  v1.click();
  assert.deepStrictEqual([viewer.el('tip').hidden, viewer.el('note').textContent, viewer.el('grid').className, viewer.el('tip').children[0].textContent.split(' · ')[0]],
    [false, '', 'grid', 'ARCHY 205 A'], 'a viewer cannot pick up a card; a tap shows its details');
  assert.strictEqual(viewer.el('tip').children.slice(-1)[0].textContent,
    'You can view this course but not change it. To change ARCHY courses, your email must be on the Planner editors list on the forecast spreadsheet’s Settings tab.', 'and says why it cannot move');
  viewer.mouse(v1);
  v1.click();
  assert.strictEqual(viewer.el('tip').hidden, true, 'a second tap on the card closes them');
  v1.click();
  viewer.mouse(viewer.el('tip'));
  assert.strictEqual(viewer.el('tip').hidden, false, 'a press on the box keeps them');
  viewer.mouseUp();
  viewer.mouse(v2);
  assert.strictEqual(viewer.el('tip').hidden, true, 'a press on another card closes them');
  v2.click();
  assert.strictEqual(viewer.el('tip').children[0].textContent.split(' · ')[0], 'ARCHY 269 A', 'and its tap opens that card\'s');
  viewer.mouse(viewer.el('panelBody'));
  assert.strictEqual(viewer.el('tip').hidden, true, 'a press elsewhere closes them');
  // Enter on a card while a hover on another waits: the hover opens nothing later.
  viewer.fire(v2, 'mouseenter');
  v1.click();
  viewer.flush();
  assert.strictEqual(viewer.el('tip').children[0].textContent.split(' · ')[0], 'ARCHY 205 A', 'Enter on a card: its details, and the waiting hover opens nothing');
  viewer.fire(v2, 'mouseleave');
  v1.click();
    // A tap, then a hover on another card: that card's details; a tap on it keeps them.
  v1.click();
  viewer.fire(v2, 'mouseenter');
  viewer.flush();
  viewer.mouse(v2);
  v2.click();
  assert.deepStrictEqual([viewer.el('tip').hidden, viewer.el('tip').children[0].textContent.split(' · ')[0]], [false, 'ARCHY 269 A'], 'a tap after hovering on another card keeps its details');
  viewer.mouse(viewer.el('panelBody'));
  viewer.fire(v2, 'mouseleave');
  viewer.flush();
  // A hover opened the box: the click that follows keeps it open, and the next one closes it.
  viewer.fire(v1, 'mouseenter');
  viewer.flush();
  viewer.mouse(v1);
  v1.click();
  assert.strictEqual(viewer.el('tip').hidden, false, 'a click after a hover keeps the details');
  viewer.mouse(v1);
  v1.click();
  assert.strictEqual(viewer.el('tip').hidden, true, 'the next click closes them');
  viewer.fire(v1, 'mouseleave');
  viewer.flush();
  assert.strictEqual(viewer.buttons('panelBody', /^Move /).length, 0, 'and gets no fix buttons');
  assert.deepStrictEqual([viewer.el('newCourse').hidden, viewer.el('newBox').hidden], [true, true], 'and no New course button');
  viewer.fire(viewer.boxes(a1.id)[0], 'mouseenter');
  viewer.flush();
  assert(!viewer.el('tip').hidden && !/Tap the card/.test(viewer.el('tip').textContent), 'a viewer sees the details, without the hint about moving or removing');
  // # TAs and # Readers (step 6, first part): the held card's panel saves them to the planning sheet through the server.
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner)));
    const box = id => g.boxes(id)[0];
    const texts = id => g.el(id).all().filter(e => e.tagName === 'p').map(e => e.textContent);
    const field = f => g.el('panelBody').all().filter(e => e.tagName === 'input' && e.id === 'field-' + f)[0];
    const saveBtn = () => g.buttons('panelBody', /^(Save to the planning sheet|Saving…)$/)[0];
    const enter = f => (field(f).listeners.keydown || []).forEach(h => h({ key: 'Enter' }));
    box(a3.id).click();
    assert.deepStrictEqual([field('tas').value, field('readers').value, field('tas').type, field('tas').getAttribute('inputmode'), saveBtn().disabled], ['', '', 'text', 'numeric', false],
      'the held card\'s # TAs and # Readers, typed as text so a word is not read as blank' + tag);
    assert(texts('panelBody').includes('Saving writes row ' + a3.row + ' of the 2027-28 tab of the ARCHY planning sheet at once, and Undo does not change it back.'), 'the panel says a save is written at once' + tag);
    // A word, or no change: nothing is sent.
    field('tas').value = 'two';
    saveBtn().click();
    assert.deepStrictEqual([g.el('note').textContent, g.runner.saves], ['# TAs must be blank or a whole number such as 2. Nothing was saved.', undefined], 'a word is refused in the page' + tag);
    field('tas').value = ' ';
    saveBtn().click();
    assert.deepStrictEqual([g.el('note').textContent, g.runner.saves], ['Nothing to save: the planning sheet already has what the panel shows for ARCHY 300 A.', undefined], 'no change, no call' + tag);
    // A save names the sheet, the tab and the row, and the row as the page read it; only the changed field goes.
    field('tas').value = ' 2 ';
    saveBtn().click();
    const expect300 = { quarter: 'AU', prefix: 'ARCHY', number: '300', section: 'A', tas: '', readers: '', instructor: 'Instructor C', enrollment: '40' };
    assert.deepStrictEqual(g.runner.saves, [{ sheet: 'ARCHY', tab: '2027-28', row: a3.row, values: { tas: '2' }, expect: expect300 }], 'the request' + tag);
    assert.deepStrictEqual([saveBtn().disabled, saveBtn().textContent, g.el('note').textContent], [true, 'Saving…', 'Saving ARCHY 300 A to the ARCHY planning sheet…'], 'saving' + tag);
    enter('readers');
    assert.strictEqual(g.runner.saves.length, 1, 'a second save waits for the first' + tag);
    g.runner.ok({ ok: true, conflict: false, message: 'Saved to the ARCHY planning sheet: ARCHY 300 A now has 2 TAs.', row: { tas: '2', readers: '', sheetRow: [['Credits', '5'], ['# TAs', '2']] } });
    assert.deepStrictEqual([g.el('note').textContent, field('tas').value, saveBtn().disabled, saveBtn().textContent, g.doc.activeElement === saveBtn()],
      ['Saved to the ARCHY planning sheet: ARCHY 300 A now has 2 TAs.', '2', false, 'Save to the planning sheet', true], 'saved: the server\'s sentence, the new number, the focus back on Save' + tag);
    // The details show the new sheet row.
    g.key('Escape');
    g.fire(box(a3.id), 'mouseenter');
    g.flush();
    assert(/Credits5# TAs2/.test(g.el('tip').textContent), 'the details show the saved number' + tag);
    g.fire(box(a3.id), 'mouseleave');
    g.flush();
    // Enter saves too, and the next save expects what was saved.
    g.mouse();
    box(a3.id).click();
    field('readers').value = '1';
    enter('readers');
    assert.deepStrictEqual(g.runner.saves[1], { sheet: 'ARCHY', tab: '2027-28', row: a3.row, values: { readers: '1' }, expect: Object.assign({}, expect300, { tas: '2' }) }, 'Enter saves, expecting the saved # TAs' + tag);
    // Someone changed # TAs on the sheet: the page takes the sheet's row. The box the person changed (# Readers) keeps
    // what was typed, and the one they did not (# TAs) shows the sheet's number, so Save writes only their change.
    const conflict = 'The planning sheet’s row for ARCHY 300 A changed since the planner read it: it now has 5 TAs. Nothing was saved. The panel now shows what the sheet has, except where you typed a change; save again to write your changes.';
    g.runner.ok({ ok: false, conflict: true, sameCourse: true, message: conflict, row: { tas: '5', readers: '', sheetRow: [['# TAs', '5']] } });
    assert.deepStrictEqual([g.el('note').textContent, field('tas').value, field('readers').value, saveBtn().disabled], [conflict, '5', '1', false], 'a conflict: the change typed stays; the box not changed takes the sheet\'s number' + tag);
    saveBtn().click();
    assert.deepStrictEqual(g.runner.saves[2], { sheet: 'ARCHY', tab: '2027-28', row: a3.row, values: { readers: '1' }, expect: Object.assign({}, expect300, { tas: '5' }) },
      'the next save sends only the change, and expects the sheet\'s number' + tag);
    // A failure is said, and Save works again.
    g.runner.fail(new Error('Authorization is required.'));
    assert.deepStrictEqual([g.el('note').textContent, field('readers').value, saveBtn().disabled, g.runner.saves.length],
      ['The server refused or failed, so nothing was saved: Authorization is required.', '1', false, 3], 'a failure' + tag);
    // Another course in the row: nothing changes in the page; the note asks for a reload.
    saveBtn().click();
    const moved = 'Row ' + a3.row + ' of the 2027-28 tab now has AU ARCHY 301 A, where the planner read AU ARCHY 300 A: rows have been added or deleted since. Nothing was saved.';
    g.runner.ok({ ok: false, conflict: true, sameCourse: false, message: moved, row: null });
    assert.strictEqual(g.el('note').textContent, moved, 'another course: the note says so' + tag);
    g.key('Escape');
    g.fire(box(a3.id), 'mouseenter');
    g.flush();
    assert(/# TAs5/.test(g.el('tip').textContent), 'and the card keeps the last numbers read' + tag);
    g.fire(box(a3.id), 'mouseleave');
    g.flush();
    g.mouse();
    // What is typed survives a redraw while the card is held, and goes when it is put down.
    box(a3.id).click();
    assert.deepStrictEqual([field('tas').value, field('readers').value], ['5', ''], 'putting the card down dropped what was typed' + tag);
    field('tas').value = '7';
    g.fire(field('tas'), 'input');
    g.buttons('panelBody', /starts?$/)[0].click();
    assert.strictEqual(field('tas').value, '7', 'choosing days keeps what was typed' + tag);
    // Copies kept for Undo and Put back take the saved numbers: remove, put back, save, then undo both. The row is
    // cleared and written back first (savePlannerRow), and the TA Save waits for those saves.
    const rowOk = x => g.runner.rowSaves[g.runner.rowSaves.length - 1].ok(dropNulls(Object.assign({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', row: null }, x)));
    g.buttons('panelBody', /^Remove from the plan$/)[0].click();
    rowOk({ row: { row: a3.row, days: NONE, start: null, end: null } });
    g.buttons('removedBox', /^Put back$/)[0].click();
    rowOk({ row: { row: a3.row, days: a3.days, start: a3.start, end: a3.end } });
    box(a3.id).click();
    field('readers').value = '';
    field('tas').value = '3';
    saveBtn().click();
    g.runner.ok({ ok: true, conflict: false, message: 'Saved to the ARCHY planning sheet: ARCHY 300 A now has 3 TAs.', row: { tas: '3', readers: '', sheetRow: [['# TAs', '3']] } });
    g.el('undo').click();
    g.el('undo').click();
    assert.strictEqual(g.boxes(a3.id).length, 2, 'back on the grid after two undos' + tag);
    box(a3.id).click();
    assert.deepStrictEqual([field('tas').value, field('readers').value], ['3', ''], 'Undo brings the card back with the saved numbers' + tag);
    g.key('Escape');
    // A card added in the planner has no row to save to.
    g.el('newCourse').click();
    g.type('newQuery', 'food');
    g.buttons('newList', /317/)[0].click();
    assert(texts('panelBody').includes('This course is not on the planning sheet yet, so its instructor, enrollment, TAs, readers and room request cannot be saved until the planner has written its row.') && !field('tas'), 'a new card: no fields until its row is written' + tag);
  }

  // Instructor, Enrollment and Room Request (step 6, fifth part): more boxes for the same Save button. ARCHY 300 A and
  // ARCHY 269 A come from a tab with a Room Request column, and 269 has an assigned room; the other cards have none.
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    // ARCHY 269 A's enrollment is a date, as Sheets can make of 3/15; ARCHY 499 and 299 have instructors that sort first
    // and that repeat another in lower case.
    const p5 = Object.assign({}, plan, { sections: plan.sections.map(s => s.id === a3.id ? Object.assign({}, s, { roomRequest: '', assignedRoom: '' })
      : s.id === a2.id ? Object.assign({}, s, { roomRequest: 'DEN 404', assignedRoom: 'DEN 403', room: 'DEN 403', rooms: ['DEN 403'], exempt: true, enrollment: '3/15/2026', seats: null })
      : s.id === a7.id ? Object.assign({}, s, { instructor: 'Example Person/Instructor B' }) : s.id === a8.id ? Object.assign({}, s, { instructor: 'instructor b' })
      : s.id === a6.id ? Object.assign({}, s, { instructor: 'Instructor E\nInstructor F' }) : s) });
    const g = runGrid(strip, r => r.ok(replyFor(owner, p5)));
    const box = id => g.boxes(id)[0];
    const texts = id => g.el(id).all().filter(e => e.tagName === 'p').map(e => e.textContent);
    const inputs = () => g.el('panelBody').all().filter(e => e.tagName === 'input' && /^field-/.test(e.id));
    const field = f => inputs().filter(e => e.id === 'field-' + f)[0];
    const shown = () => inputs().map(e => [e.id.slice(6), e.value]);
    const saveBtn = () => g.buttons('panelBody', /^(Save to the planning sheet|Saving…)$/)[0];
    const press = (f, key) => (field(f).listeners.keydown || []).forEach(h => h({ key }));
    const note = () => g.el('note').textContent;
    const saves = () => g.runner.saves || [];
    const answer = (x, more) => g.runner.ok(dropNulls(Object.assign({ ok: true, conflict: false, sameCourse: true, message: 'Saved.', row: x }, more)));
    const results = () => g.el('panelBody').all().filter(e => e.tagName === 'li').map(e => e.textContent);
    const exp3 = { quarter: 'AU', prefix: 'ARCHY', number: '300', section: 'A', tas: '', readers: '', instructor: 'Instructor C', enrollment: '40', roomRequest: '' };
    const card3 = box(a3.id).textContent, top3 = box(a3.id).style.top;
    box(a3.id).click();
    assert.deepStrictEqual(shown(), [['instructor', 'Instructor C'], ['tas', ''], ['readers', ''], ['enrollment', '40'], ['roomRequest', '']], 'five boxes in column order, with the row\'s values' + tag);
    assert.deepStrictEqual(['instructor', 'tas', 'enrollment', 'roomRequest'].map(f => [field(f).getAttribute('inputmode'), field(f).getAttribute('placeholder')]),
      [[null, 'Name or TBA'], ['numeric', null], [null, '40 or 30/15'], [null, 'DEN 403']], 'a number keyboard only for # TAs and # Readers, since an enrollment can have a slash' + tag);
    const names = g.el('panelBody').all().filter(e => e.tagName === 'datalist');
    assert.deepStrictEqual([names.length, names[0].id, field('instructor').getAttribute('list'), names[0].children.map(o => o.value)],
      [1, 'instructorNames', 'instructorNames', ['Example Person/Instructor B', 'Instructor A', 'Instructor B', 'Instructor C', 'Instructor D', 'Instructor E\nInstructor F', 'TBA']],
      'the Instructor box suggests each instructor cell once, whatever its case, in order' + tag);
    assert(!texts('panelBody').some(t => /^Assigned room/.test(t)), 'no assigned room, no note' + tag);
    // Each changed box is checked as the sheets' entry rules check it; nothing is sent until all are right.
    const wrongEnrollment = 'Enrollment must be blank, a whole number up to 2000 such as 40, or a split such as 30/15.';
    [['enrollment', '10-10', wrongEnrollment], ['enrollment', '2001', wrongEnrollment], ['enrollment', '30/15/5', wrongEnrollment],
      ['instructor', '=HYPERLINK("x")', 'Instructor must be at most 100 characters and not start with =, +, - or @.'],
      ['roomRequest', 'x'.repeat(61), 'Room request must be at most 60 characters and not start with =, +, - or @.']
    ].forEach(([f, text, said]) => {
      const was = field(f).value;
      field(f).value = text;
      saveBtn().click();
      assert.deepStrictEqual([note(), saves().length], [said + ' Nothing was saved.', 0], 'refused in the page: ' + f + ' ' + text + tag);
      field(f).value = was;
    });
    field('enrollment').value = '040';
    saveBtn().click();
    assert.strictEqual(note(), 'Nothing to save: the planning sheet already has what the panel shows for ARCHY 300 A.', '040 is the 40 the sheet has' + tag);
    // Enter in the Instructor box does not save, since a browser may use it to choose a suggestion; Enter in another does.
    field('instructor').value = 'Instructor A ';
    field('enrollment').value = '30 / 15';
    field('roomRequest').value = 'SAV 264';
    press('instructor', 'Enter');
    assert.strictEqual(saves().length, 0, 'Enter in Instructor does not save' + tag);
    press('roomRequest', 'Enter');
    assert.deepStrictEqual(saves(), [{ sheet: 'ARCHY', tab: '2027-28', row: a3.row, values: { instructor: 'Instructor A', enrollment: '30/15', roomRequest: 'SAV 264' }, expect: exp3 }],
      'the changed boxes, an enrollment split without spaces, and the row as the page read it' + tag);
    // The card takes the cells and what the rules read from them; a row, days or times in the answer are not taken.
    const row3 = { instructor: 'Instructor A', tas: '', readers: '', enrollment: '30/15', seats: 45, room: 'SAV 264', rooms: ['SAV 264'], roomRequested: true, exempt: false,
      roomRequest: 'SAV 264', assignedRoom: '', sheetRow: [['Instructor', 'Instructor A'], ['Enrollment', '30/15'], ['Room Request', 'SAV 264']] };
    answer(Object.assign({ row: 99, days: NONE, start: null, end: null }, row3));
    assert.deepStrictEqual([box(a3.id).textContent, box(a3.id).style.top, shown().map(x => x[1]), (g.runner.moves || []).length],
      [card3.replace('Instructor C', 'Instructor A').replace('40 seats', '45 seats'), top3, ['Instructor A', '', '', '30/15', 'SAV 264'], 0], 'the card has the new cells, where it was, with nothing to move' + tag);
    // A new instructor runs the rules again: Instructor D teaches ARCHY 482 A at the same time, a must-fix clash (O5).
    assert(!results().some(t => /Instructor booked twice/.test(t)), 'no clash before' + tag);
    field('instructor').value = 'Instructor D';
    saveBtn().click();
    assert.deepStrictEqual(saves()[1].values, { instructor: 'Instructor D' }, 'only the instructor' + tag);
    answer(Object.assign({}, row3, { instructor: 'Instructor D' }));
    g.key('Escape');
    assert(results().some(t => /^Must fix · Instructor booked twice/.test(t) && /ARCHY 300/.test(t) && /ARCHY 482/.test(t)), 'the clash, after the save: ' + results().join(' | ') + tag);
    // The fixes are worked out again after a save: with ARCHY 410 A (Instructor A) on Friday at 8:00, the first fix for
    // ARCHY 205 A (Instructor A) is 9:30; once 410 has Instructor B, 8:30 is free again.
    const firstFix = () => g.el('panelBody').all().filter(e => e.tagName === 'li' && /^Must fix · Block schedule: start times/.test(e.textContent))[0]
      .all().filter(e => e.tagName === 'button').map(b => b.textContent)[0];
    box(a10.id).click();
    g.cell(4, 480).click();
    g.runner.moves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: ['', '', '', '', 'X'], start: 480, end: 520 }] }));
    assert.strictEqual(firstFix(), 'Move ARCHY 205 to M/W/F at 9:30', 'Instructor A at Friday 8:00' + tag);
    box(a10.id).click();
    assert.deepStrictEqual(shown().map(x => x[0]), ['instructor', 'tas', 'readers', 'enrollment'], 'a row with no Room Request column has no box for it' + tag);
    field('instructor').value = 'Instructor B';
    saveBtn().click();
    assert(!('roomRequest' in saves()[2].expect), 'and its save does not expect one' + tag);
    answer({ instructor: 'Instructor B', tas: '', readers: '', enrollment: '40', seats: 40, room: '', rooms: [], roomRequested: false, exempt: false, assignedRoom: '', sheetRow: [] });
    g.key('Escape');
    assert.strictEqual(firstFix(), 'Move ARCHY 205 to M/W/F at 8:30', 'the fixes are worked out again after the save' + tag);
    // Someone changed the instructor and the enrollment on the sheet while # TAs was typed: the boxes not changed take
    // the sheet's values, # TAs keeps what was typed, and the card has no seats now.
    box(a3.id).click();
    field('tas').value = '2';
    saveBtn().click();
    assert.deepStrictEqual(saves()[3].expect, Object.assign({}, exp3, { instructor: 'Instructor D', enrollment: '30/15', roomRequest: 'SAV 264' }), 'the save expects the saved cells' + tag);
    answer(Object.assign({}, row3, { instructor: 'Instructor B', enrollment: '', seats: null }), { ok: false, conflict: true, message: 'Changed.' });
    assert.deepStrictEqual([shown().map(x => x[1]), box(a3.id).textContent], [['Instructor B', '2', '', '', 'SAV 264'], card3.replace('Instructor C', 'Instructor B').replace('40 seats', 'Seats not set')],
      'the sheet\'s instructor and blank enrollment, and the typed # TAs' + tag);
    saveBtn().click();
    assert.deepStrictEqual([saves()[4].values, saves()[4].expect.instructor, saves()[4].expect.enrollment], [{ tas: '2' }, 'Instructor B', ''], 'Save again sends only # TAs' + tag);
    answer(Object.assign({}, row3, { instructor: 'Instructor B', enrollment: '', seats: null, tas: '2' }));
    g.key('Escape');
    // A row with an assigned room: the panel says the rules check it.
    box(a2.id).click();
    assert.deepStrictEqual([field('roomRequest').value, texts('panelBody').filter(t => /^Assigned room/.test(t))], ['DEN 404', ['Assigned room: DEN 403. The rules check the assigned room while that cell is filled in.']],
      'the request, and the assigned room the rules check' + tag);
    // Its enrollment, a date, is not checked or sent when it is not changed, so # TAs saves.
    field('tas').value = '1';
    saveBtn().click();
    assert.deepStrictEqual([saves()[5].values, saves()[5].expect.enrollment], [{ tas: '1' }, '3/15/2026'], 'an enrollment the sheet has in another form does not stop a save' + tag);
    answer({ tas: '1', readers: '', instructor: 'Instructor B', enrollment: '3/15/2026', room: 'DEN 403', rooms: ['DEN 403'], roomRequested: false, exempt: true, roomRequest: 'DEN 404', assignedRoom: 'DEN 403', sheetRow: [] });
    g.key('Escape');
    // A cell with a line break shows a space in its box, and a save of another box leaves it as it is.
    g.el('trayList').all().find(e => e.getAttribute && e.getAttribute('data-id') === a6.id).click();
    assert.strictEqual(field('instructor').value, 'Instructor E Instructor F', 'a line break shows as a space' + tag);
    field('tas').value = '1';
    saveBtn().click();
    assert.deepStrictEqual([saves()[6].values, saves()[6].expect.instructor], [{ tas: '1' }, 'Instructor E\nInstructor F'], 'only # TAs is sent, and expect has the cell' + tag);
    // After a conflict, the box shows the sheet's new instructor: the space it showed was no change of the person's.
    answer({ tas: '', readers: '', instructor: 'Instructor G', enrollment: '', room: '', rooms: [], roomRequested: false, exempt: false, assignedRoom: '', sheetRow: [] }, { ok: false, conflict: true, message: 'Changed.' });
    assert.deepStrictEqual([field('instructor').value, field('tas').value], ['Instructor G', '1'], 'the conflict merge beside a line break' + tag);
    saveBtn().click();
    assert.deepStrictEqual([saves()[7].values, saves()[7].expect.instructor], [{ tas: '1' }, 'Instructor G'], 'and Save again sends only # TAs' + tag);
    answer({ tas: '1', readers: '', instructor: 'Instructor G', enrollment: '', room: '', rooms: [], roomRequested: false, exempt: false, assignedRoom: '', sheetRow: [] });
    g.key('Escape');
    // A course the planner adds gets its boxes once its row is written: TBA, and blank enrollment and room request, as
    // the server writes the row.
    g.el('newCourse').click();
    g.type('newQuery', 'food');
    g.buttons('newList', /317/)[0].click();
    const added = g.runner.rowSaves[g.runner.rowSaves.length - 1];
    assert.strictEqual(added.request.kind, 'add', 'the new row is saved' + tag);
    added.ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Added.', row: { row: 70, days: added.request.days, start: null, end: null } }));
    assert.deepStrictEqual(shown(), [['instructor', 'TBA'], ['tas', ''], ['readers', ''], ['enrollment', ''], ['roomRequest', '']], 'the new card\'s boxes' + tag);
    field('tas').value = '1';
    saveBtn().click();
    assert.deepStrictEqual(saves()[8], { sheet: 'ARCHY', tab: '2027-28', row: 70, values: { tas: '1' },
      expect: { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', tas: '', readers: '', instructor: 'TBA', enrollment: '', roomRequest: '' } }, 'its save, to row 70, expecting the row as written' + tag);
  }

  // Moves (step 6, second part): after each change, the cards whose days or times differ from their rows go to the
  // server in one save, one save at a time; the answer's rows become what the page knows of the sheet.
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner)));
    const box = id => g.boxes(id)[0];
    const calls = () => g.runner.moves || [];
    const state = () => [g.el('saveState').textContent, g.el('saveState').className];
    const want = (c, days, start, end, was) => ({ sheet: c.sheet, tab: c.tab, row: c.row, days, start, end,
      expect: { quarter: c.quarter, prefix: c.prefix, number: c.number, section: c.section, days: was[0], start: was[1], end: was[2] } });
    // As google.script.run gives it: fields whose value is null are left out.
    const answer = (call, ok, rows, more) => call.ok(dropNulls(Object.assign({ ok, conflict: false, sameCourse: ok, stale: false, busy: false, message: ok ? 'Saved.' : 'Refused.', rows }, more)));
    const top = m => (m - 480) * 2 + 'px';
    assert.deepStrictEqual([calls().length, state()[0]], [0, ''], 'nothing to save at first' + tag);
    // A move: one save of the card, expecting the row as the page read it.
    box(a1.id).click();
    g.cell(2, 630).click();
    assert.deepStrictEqual(calls().map(c => c.request), [{ rows: [want(a1, MWF, 630, 680, [MWF, 540, 590])] }], 'a move is saved at once' + tag);
    assert.deepStrictEqual([state(), g.el('note').textContent], [['Saving to the planning sheet…', 'save-state'], 'Moved ARCHY 205 A to M/W/F 10:30 AM to 11:20 AM.'], 'saving; the note is the move\'s' + tag);
    assert(g.leave(), 'leaving asks first while a save is on its way' + tag);
    // Undo while the save is on its way: it waits, then goes, expecting what the first save wrote.
    g.el('undo').click();
    assert.deepStrictEqual([calls().length, state()[0], box(a1.id).style.top], [1, 'Saving to the planning sheet…', top(540)], 'one save at a time' + tag);
    answer(calls()[0], true, [{ days: MWF, start: 630, end: 680 }]);
    assert.deepStrictEqual(calls()[1].request, { rows: [want(a1, MWF, 540, 590, [MWF, 630, 680])] }, 'then Undo is saved' + tag);
    answer(calls()[1], true, [{ days: MWF, start: 540, end: 590 }], { message: 'Saved to the ARCHY planning sheet: ARCHY 205 A now meets M/W/F 9:00 AM to 9:50 AM.' });
    assert.deepStrictEqual([calls().length, state()], [2, ['Saved to the ARCHY planning sheet: ARCHY 205 A now meets M/W/F 9:00 AM to 9:50 AM.', 'save-state']], 'saved: the server\'s sentence' + tag);
    assert(!g.leave(), 'nothing waiting: leaving does not ask' + tag);
    // Redo, but someone has moved the row on the sheet: the card goes where the sheet has it, and Undo and Redo
    // forget its moves.
    g.el('redo').click();
    assert.deepStrictEqual(calls()[2].request, { rows: [want(a1, MWF, 630, 680, [MWF, 540, 590])] }, 'Redo is saved' + tag);
    const other = 'The planning sheet’s days and times for ARCHY 205 A changed since the planner read them: it now has T/Th 10:00 AM to 11:20 AM.';
    answer(calls()[2], false, [{ days: TTH, start: 600, end: 680 }], { conflict: true, sameCourse: true, message: other });
    assert.deepStrictEqual([g.boxes(a1.id).length, box(a1.id).style.top, g.el('note').textContent, g.el('undo').disabled, g.el('redo').disabled, calls().length, state()],
      [2, top(600), other + ' ARCHY 205 A is back where the planning sheet has it. Undo and Redo no longer include those moves.', true, true, 3, ['', 'save-state']],
      'a conflict: the sheet\'s days and times, no history for the card, nothing more to save' + tag);
    // A partner on another sheet goes in the same save.
    box(a5.id).click();
    g.cell(1, 870).click();
    assert.deepStrictEqual(calls()[3].request.rows, [want(a5, TTH, 870, 950, [TTH, 780, 860]), want(n1, TTH, 870, 950, [TTH, 780, 860])], 'the card and its partner in one save' + tag);
    // While a move is on its way, the TA and reader Save waits too.
    box(a3.id).click();
    const saveBtn = () => g.buttons('panelBody', /^(Save to the planning sheet|Saving…)$/)[0];
    assert(saveBtn().disabled, 'Save waits for the move' + tag);
    answer(calls()[3], true, [{ days: TTH, start: 870, end: 950 }, { days: TTH, start: 870, end: 950 }]);
    assert(!saveBtn().disabled, 'and works after it' + tag);
    // A move made while TAs are being saved waits for that save.
    g.el('panelBody').all().filter(e => e.tagName === 'input' && e.id === 'field-tas')[0].value = '2';
    saveBtn().click();
    g.key('Escape');
    box(a4.id).click();
    g.cell(0, 960).click();
    assert.strictEqual(calls().length, 4, 'the move waits for the TA save' + tag);
    g.runner.ok({ ok: true, conflict: false, message: 'Saved to the ARCHY planning sheet: ARCHY 300 A now has 2 TAs.', row: { tas: '2', readers: '', sheetRow: [] } });
    assert.deepStrictEqual(calls()[4].request.rows, [want(a4, MW, 960, 1040, [MW, 600, 680])], 'then goes' + tag);
    answer(calls()[4], true, [{ days: MW, start: 960, end: 1040 }]);
    box(a3.id).click();
    // Back to the tray: no days or times. A busy lock: the same save goes again after a wait.
    g.buttons('panelBody', /^Back to the tray$/)[0].click();
    assert.deepStrictEqual(calls()[5].request.rows, [want(a3, NONE, '', '', [MW, 600, 680])], 'back to the tray' + tag);
    answer(calls()[5], false, null, { busy: true, message: 'Another change is being saved. Try again in a moment.' });
    assert.deepStrictEqual([calls().length, state()[0], g.boxes(a3.id).length], [6, '1 course is waiting to be saved…', 0], 'a busy lock: the move stays and waits' + tag);
    g.flush();
    assert.deepStrictEqual(calls()[6].request, calls()[5].request, 'then goes again' + tag);
    answer(calls()[6], true, [{ days: NONE, start: null, end: null }]);
    assert.strictEqual(state()[0], 'Saved.', 'saved after the wait' + tag);
    // A course added in the planner gets its row at once (savePlannerRow), with TBD for its start. Placing it while
    // that save is on its way waits; then the move goes, to the new row.
    g.el('newCourse').click();
    g.type('newQuery', 'food');
    g.buttons('newList', /317/)[0].click();
    const adds = () => g.runner.rowSaves || [];
    const n317 = adds()[0].request;
    assert.deepStrictEqual(Object.assign({}, n317, { days: null }), { kind: 'add', sheet: 'ARCHY', tab: '2027-28', quarter: 'AU', number: '317', section: 'A', days: null, start: 'TBD', end: '' },
      'a new course is added to the sheet at once' + tag);
    assert(n317.days.length === 5 && n317.days.every(d => d === 'X' || d === ''), 'with X days only' + tag);
    assert.deepStrictEqual([state()[0], g.leave()], ['Saving to the planning sheet…', true], 'saving; leaving asks' + tag);
    g.cells().filter(c => c.className === 'cell lit')[0].click();
    assert(/^Moved ARCHY 317 A to [^.]*\.$/.test(g.el('note').textContent) && calls().length === 7, 'placed while the add is on its way: the move waits: ' + g.el('note').textContent + tag);
    adds()[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Added.', row: { row: 60, days: n317.days, start: null, end: null } }));
    const moved317 = calls()[7].request.rows[0];
    assert.deepStrictEqual([moved317.row, moved317.expect, typeof moved317.start, typeof moved317.end, adds().length],
      [60, { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: n317.days, start: '', end: '' }, 'number', 'number', 1], 'then the move goes to the new row' + tag);
    answer(calls()[7], true, [{ days: moved317.days, start: moved317.start, end: moved317.end }]);
    // At most 40 rows in one save; the rest go in the next.
    const extra = Array.from({ length: 42 }, (_, i) => Object.assign({}, a2, { id: 'ARCHY|2027-28!' + (100 + i), row: 100 + i, section: 'Z' + i }));
    const many = runGrid(strip, r => r.ok(replyFor(owner, Object.assign({}, plan, { sections: secs.concat(extra) }))));
    extra.forEach(c => { many.boxes(c.id)[0].click(); many.cell(1, 960).click(); });
    const done = call => call.ok(dropNulls({ ok: true, rows: call.request.rows.map(x => ({ days: x.days, start: x.start, end: x.end })), message: 'Saved.' }));
    done(many.runner.moves[0]);
    done(many.runner.moves[1]);
    done(many.runner.moves[2]);
    assert.deepStrictEqual(many.runner.moves.map(c => c.request.rows.length), [1, 40, 1], '41 moves made during a save: 40, then 1' + tag);
    // Another course in a row: the card goes back, and nothing more is changed or saved until a reload.
    box(a2.id).click();
    g.cell(1, 960).click();
    assert.deepStrictEqual(calls()[8].request.rows, [want(a2, TTH, 960, 1040, [TTH, 600, 680])], 'a move of ARCHY 269' + tag);
    const moved = 'Row ' + a2.row + ' of the 2027-28 tab of the ARCHY planning sheet now has AU ARCHY 270 A, where the planner read AU ARCHY 269 A: rows have been added or deleted since. Nothing was saved. Reload the page.';
    answer(calls()[8], false, null, { conflict: true, stale: true, message: moved });
    assert.deepStrictEqual([box(a2.id).style.top, g.el('note').textContent, state()],
      [top(600), moved + ' ARCHY 269 A is back where the planning sheet has it. Undo and Redo no longer include those moves.', ['Changes are not being saved: reload the page.', 'save-state stale']], 'a reload is needed' + tag);
    box(a4.id).click();
    assert.deepStrictEqual([g.el('grid').className, g.el('note').textContent], ['grid', moved], 'a card cannot be picked up' + tag);
    g.el('undo').click();
    assert.deepStrictEqual([g.el('note').textContent, calls().length, g.leave()], [moved, 9, false], 'nor can Undo change anything; leaving does not ask' + tag);
    // A reload needed while a card is held: it is put down, and a fix button moves nothing.
    const z = runGrid(strip, r => r.ok(replyFor(owner)));
    z.boxes(a10.id)[0].click();
    z.cell(4, 1020).click();
    z.boxes(a3.id)[0].click();
    z.runner.moves[0].ok(dropNulls({ ok: false, conflict: true, sameCourse: false, stale: true, busy: false, message: 'Rows moved.', rows: null }));
    assert.deepStrictEqual([z.el('grid').className, z.el('panelHead').textContent], ['grid', 'Rules for ARCHY, Autumn 2027'], 'the held card is put down' + tag);
    z.buttons('panelBody', /^Move ARCHY 205 to M\/W\/F at 8:30$/)[0].click();
    assert.deepStrictEqual([z.boxes(a1.id)[0].style.top, z.el('note').textContent, z.runner.moves.length], [top(540), 'Rows moved.', 1], 'a fix moves nothing' + tag);
    // Undo to times the entry rules refuse (a start at 11:30 PM): the server refuses, and the card stays where it was saved.
    const WF = ['', '', 'X', '', 'X'];
    const u = runGrid(strip, r => r.ok(replyFor(owner, Object.assign({}, plan, { sections: secs.map(c => c.id === a6.id ? Object.assign({}, c, { days: WF, start: 1410, end: 800 }) : c) }))));
    u.buttons('trayList', /ARCHY 361/)[0].click();
    u.buttons('panelBody', /^80 minutes/)[0].click();
    u.cell(2, 960).click();
    assert.deepStrictEqual(u.runner.moves[0].request.rows, [want(a6, WF, 960, 1040, [WF, 1410, 800])], 'placed and saved' + tag);
    u.runner.moves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: WF, start: 960, end: 1040 }] }));
    u.el('undo').click();
    assert.deepStrictEqual(u.runner.moves[1].request.rows, [want(a6, WF, 1410, 800, [WF, 960, 1040])], 'Undo asks for the old times' + tag);
    const bad = 'A start or end time must be blank, TBD (the end only when the start is TBD), or from 7:00 AM to 10:00 PM with the end after the start, as the planning sheets’ entry rules require, so nothing was saved.';
    u.runner.moves[1].ok(dropNulls({ ok: false, conflict: false, sameCourse: false, stale: false, busy: false, message: bad, rows: null }));
    assert.deepStrictEqual([u.boxes(a6.id).length, u.boxes(a6.id)[0].style.top, u.el('note').textContent],
      [2, top(960), bad + ' ARCHY 361 A is back where the planning sheet has it. Undo and Redo no longer include those moves.'], 'an Undo the server refuses' + tag);
    // A failure, or no answer: the planner cannot tell whether the move was saved, so it asks for a reload.
    const f = runGrid(strip, r => r.ok(replyFor(owner)));
    f.boxes(a1.id)[0].click();
    f.cell(2, 630).click();
    f.runner.moves[0].fail(new Error('Authorization is required.'));
    assert.deepStrictEqual([f.el('note').textContent, f.el('saveState').textContent, f.boxes(a1.id)[0].style.top],
      ['The server refused or failed, so the planner cannot tell whether the moves were saved: Authorization is required. Reload the page to see the planning sheet.', 'Changes are not being saved: reload the page.', top(630)],
      'a failure: the card stays where it was put' + tag);
    const n = runGrid(strip, r => r.ok(replyFor(owner)));
    n.boxes(a1.id)[0].click();
    n.cell(2, 630).click();
    n.runner.moves[0].ok(null);
    assert.strictEqual(n.el('note').textContent, 'No answer came back from the server, so the planner cannot tell whether the moves were saved. Reload the page to see the planning sheet.', 'no answer' + tag);
    // A quiz-section day (Q): the server gets X days only, the card keeps its Q, and Friday is dim for it.
    const qPlan = Object.assign({}, plan, { sections: secs.map(c => c.id === a2.id ? Object.assign({}, c, { days: ['', 'X', '', 'X', 'Q'] }) : c) });
    const q = runGrid(strip, r => r.ok(replyFor(owner, qPlan)));
    q.boxes(a2.id)[0].click();
    q.buttons('panelBody', /^M\/W ·/)[0].click();
    q.cell(0, 960).click();
    assert.deepStrictEqual(q.runner.moves[0].request.rows, [want(a2, MW, 960, 1040, [TTH, 600, 680])], 'X days only' + tag);
    q.runner.moves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: ['X', '', 'X', '', 'Q'], start: 960, end: 1040 }] }));
    q.boxes(a2.id)[0].click();
    assert.deepStrictEqual(q.buttons('panelBody', /·/).map(b => b.textContent).filter(t => /F ·/.test(t)), ['M/F · 0 starts', 'T/F · 0 starts', 'W/F · 0 starts', 'Th/F · 0 starts'], 'no start on Friday' + tag);
    q.buttons('panelBody', /^W\/F ·/)[0].click();
    q.cell(4, 960).click();
    assert.strictEqual(q.el('note').textContent, 'W/F 4:00 PM is not allowed. ARCHY 269 A has its quiz section (Q) on Friday on the planning sheet, so its class cannot meet then too.', 'a dim Friday says why' + tag);
    // A row whose start had TBD when the planner read it (tbd): when Undo empties the times again, the server is asked
    // for TBD there, and blank in the end, as the sheet had them.
    const tPlan = Object.assign({}, plan, { sections: secs.map(c => c.id === a6.id ? Object.assign({}, c, { tbd: [true, false] }) : c) });
    const t = runGrid(strip, r => r.ok(replyFor(owner, tPlan)));
    t.buttons('trayList', /ARCHY 361/)[0].click();
    t.buttons('panelBody', /^80 minutes/)[0].click();
    t.cell(2, 960).click();
    const placed = t.runner.moves[0].request.rows[0];
    assert.deepStrictEqual([placed.start, placed.end, placed.expect.start, placed.expect.end], [960, 1040, '', ''], 'a TBD row placed' + tag);
    t.runner.moves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: placed.days, start: 960, end: 1040 }] }));
    t.el('undo').click();
    const undone = t.runner.moves[1].request.rows[0];
    assert.deepStrictEqual([undone.days, undone.start, undone.end, undone.expect.start], [['', '', '', '', ''], 'TBD', '', 960], 'Undo asks for TBD where the sheet had it' + tag);
  }

  // Whole rows (step 6, third part): a removed card's row is cleared, a card put back has its row written again, and a
  // course added in the planner gets a row. One save at a time, rows before moves; the answer's row becomes what the
  // page knows of the sheet.
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const grid = () => runGrid(strip, r => r.ok(replyFor(owner)));
    const kit = g => ({
      box: id => g.boxes(id)[0],
      rows: () => g.runner.rowSaves || [],
      moves: () => g.runner.moves || [],
      state: () => g.el('saveState').textContent,
      note: () => g.el('note').textContent,
      paras: () => g.el('panelBody').all().filter(e => e.tagName === 'p').map(e => e.textContent),
      remove: id => { g.boxes(id)[0].click(); g.buttons('panelBody', /^Remove from the plan$/)[0].click(); },
      addFood: () => { g.el('newCourse').click(); g.type('newQuery', 'food'); g.buttons('newList', /317/)[0].click(); }
    });
    // As google.script.run gives it: fields whose value is null are left out.
    const answer = (call, x) => call.ok(dropNulls(Object.assign({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', row: null }, x)));
    const refuse = (call, x) => answer(call, Object.assign({ ok: false, sameCourse: false }, x));
    const who = c => ({ quarter: c.quarter, prefix: c.prefix, number: c.number, section: c.section });
    const clearOf = (c, days, start, end, row) => ({ kind: 'clear', sheet: c.sheet, tab: c.tab, row: row || c.row, expect: Object.assign(who(c), { days, start, end }) });
    const restoreOf = (c, row) => ({ kind: 'restore', sheet: c.sheet, tab: c.tab, row: row || c.row, expect: who(c) });
    const blankRow = c => ({ row: { row: c.row, days: NONE, start: null, end: null } });
    const notYet = 'This course is not on the planning sheet yet, so its instructor, enrollment, TAs, readers and room request cannot be saved until the planner has written its row.';

    // Remove: the row is cleared at once, expecting what the page read; leaving asks until the answer.
    let g = grid(), k = kit(g);
    k.remove(a1.id);
    assert.deepStrictEqual([k.rows().map(x => x.request), k.state(), g.leave(), k.note()],
      [[clearOf(a1, MWF, 540, 590)], 'Saving to the planning sheet…', true, 'Removed ARCHY 205 A from the plan. Undo or Put back returns it.'], 'a removal clears its row' + tag);
    const cleared = 'Removed from the ARCHY planning sheet: ARCHY 205 A, row 2 of the 2027-28 tab, is now a blank row.';
    answer(k.rows()[0], Object.assign({ message: cleared }, blankRow(a1)));
    assert.deepStrictEqual([k.state(), g.leave(), k.rows().length, k.moves().length], [cleared, false, 1, 0], 'cleared: the server\'s sentence; nothing waits' + tag);
    // Undo writes the row back; until the answer, the card's TAs cannot be saved.
    g.el('undo').click();
    assert.deepStrictEqual([k.rows()[1].request, g.leave()], [restoreOf(a1), true], 'Undo puts the row back' + tag);
    k.box(a1.id).click();
    assert(k.paras().includes(notYet), 'no TA fields while the row is blank' + tag);
    g.key('Escape');
    answer(k.rows()[1], { message: 'Put back on the ARCHY planning sheet: ARCHY 205 A, in row 2 of the 2027-28 tab.', row: { row: a1.row, days: MWF, start: 540, end: 590 } });
    k.box(a1.id).click();
    assert(!k.paras().includes(notYet) && /^Saving writes row 2 of the 2027-28 tab/.test(k.paras().filter(p => /^Saving writes/.test(p))[0]), 'the fields are back, for row 2' + tag);
    g.key('Escape');
    // Redo clears it again; Put back writes it back, and the server put it after the last row (row 70), since row 2
    // was no longer blank: a move then goes to row 70, and so does the next removal.
    g.el('redo').click();
    assert.deepStrictEqual(k.rows()[2].request, clearOf(a1, MWF, 540, 590), 'Redo clears it again' + tag);
    answer(k.rows()[2], blankRow(a1));
    g.buttons('removedBox', /^Put back$/)[0].click();
    assert.deepStrictEqual(k.rows()[3].request, restoreOf(a1), 'Put back' + tag);
    answer(k.rows()[3], { message: 'Put back on the ARCHY planning sheet: ARCHY 205 A, in row 70 of the 2027-28 tab, since row 2 is no longer blank.', row: { row: 70, days: MWF, start: 540, end: 590 } });
    k.box(a1.id).click();
    g.cell(2, 630).click();
    assert.deepStrictEqual([k.moves().length, k.moves()[0].request.rows[0].row, k.moves()[0].request.rows[0].expect], [1, 70, Object.assign(who(a1), { days: MWF, start: 540, end: 590 })], 'a move goes to row 70' + tag);
    k.moves()[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: MWF, start: 630, end: 680 }] }));
    k.remove(a1.id);
    assert.deepStrictEqual(k.rows()[4].request, clearOf(a1, MWF, 630, 680, 70), 'and a removal clears row 70, as moved' + tag);
    answer(k.rows()[4], blankRow(Object.assign({}, a1, { row: 70 })));

    // Rows go before moves, one save at a time: a removal made while a move is on its way waits, and a move made while
    // a row is on its way waits.
    k.box(a2.id).click();
    g.cell(1, 960).click();
    k.remove(a3.id);
    assert.deepStrictEqual([k.moves().length, k.rows().length, k.state()], [2, 5, 'Saving to the planning sheet…'], 'the removal waits for the move' + tag);
    k.moves()[1].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: TTH, start: 960, end: 1040 }] }));
    assert.deepStrictEqual(k.rows()[5].request, clearOf(a3, MW, 600, 680), 'then goes' + tag);
    k.box(a4.id).click();
    g.cell(0, 960).click();
    assert.strictEqual(k.moves().length, 2, 'a move waits for the row' + tag);
    answer(k.rows()[5], blankRow(a3));
    assert.deepStrictEqual(k.moves()[2].request.rows.map(x => x.row), [a4.row], 'then goes' + tag);
    // While # TAs are being saved, rows and moves wait, and the status line counts them.
    k.moves()[2].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: MW, start: 960, end: 1040 }] }));
    k.box(a2.id).click();
    g.el('panelBody').all().filter(e => e.tagName === 'input' && e.id === 'field-tas')[0].value = '2';
    g.buttons('panelBody', /^Save to the planning sheet$/)[0].click();
    g.key('Escape');
    k.box(a10.id).click();
    g.cells().filter(c => c.className === 'cell lit')[0].click();
    k.remove(a4.id);
    assert.deepStrictEqual([k.state(), k.rows().length, k.moves().length], ['2 courses are waiting to be saved…', 6, 3], 'a row and a move waiting' + tag);
    g.runner.ok({ ok: true, conflict: false, message: 'Saved to the ARCHY planning sheet: ARCHY 269 A now has 2 TAs.', row: { tas: '2', readers: '', sheetRow: [] } });
    assert.deepStrictEqual([k.rows()[6].request, k.moves().length], [clearOf(a4, MW, 960, 1040), 3], 'the row first' + tag);

    // A removal the server refuses: the card comes back as the sheet has it, and Undo and Redo forget its steps.
    g = grid(); k = kit(g);
    k.remove(a3.id);
    const other = 'The planning sheet’s days and times for ARCHY 300 A changed since the planner read them: it now has T/Th 10:00 AM to 11:20 AM. Nothing was removed.';
    refuse(k.rows()[0], { conflict: true, sameCourse: true, message: other, row: { row: a3.row, days: TTH, start: 600, end: 680 } });
    assert.deepStrictEqual([g.boxes(a3.id).length, k.box(a3.id).style.top, k.note(), g.el('undo').disabled, g.el('removedBox').textContent, k.state(), g.leave()],
      [2, '240px', other + ' ARCHY 300 A is back in the plan. Undo and Redo no longer include its changes.', true, '', '', false], 'a refused removal: the card is back, at the sheet\'s time' + tag);
    k.box(a3.id).click();
    g.cell(1, 960).click();
    assert.deepStrictEqual(k.moves()[0].request.rows[0].expect, Object.assign(who(a3), { days: TTH, start: 600, end: 680 }), 'a move then expects the sheet\'s time' + tag);
    k.moves()[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: TTH, start: 960, end: 1040 }] }));
    // Put back the server refuses (it no longer has the cells): the card leaves the plan again, and nothing more is sent.
    k.remove(a4.id);
    answer(k.rows()[1], blankRow(a4));
    g.buttons('removedBox', /^Put back$/)[0].click();
    const lost = 'The planner no longer has the cells of ARCHY 482 A, so it cannot put it back. Nothing was saved. The Planner changes tab lists what the row had.';
    refuse(k.rows()[2], { message: lost });
    assert.deepStrictEqual([g.boxes(a4.id).length, k.note(), g.el('removedBox').textContent, k.rows().length, k.state(), g.leave()],
      [0, lost + ' ARCHY 482 A is not in the plan. Undo and Redo no longer include its changes.', '', 3, '', false], 'a refused Put back: the card stays out' + tag);
    // A removal refused because the row has another course: a reload is needed, and the card is back; a removal
    // waiting behind it is not sent.
    k.remove(a2.id);
    k.remove(a10.id);
    const rowsMoved = 'Row 3 of the 2027-28 tab of the ARCHY planning sheet now has AU ARCHY 270 A, where the planner read AU ARCHY 269 A: rows have been added or deleted since. Nothing was saved. Reload the page.';
    refuse(k.rows()[3], { conflict: true, stale: true, message: rowsMoved });
    assert.deepStrictEqual([g.boxes(a2.id).length, k.note(), k.state()], [2, rowsMoved + ' ARCHY 269 A is back in the plan. Undo and Redo no longer include its changes.', 'Changes are not being saved: reload the page.'], 'stale' + tag);
    k.box(a1.id).click();
    assert.deepStrictEqual([g.buttons('panelBody', /^Remove from the plan$/).length, g.boxes(a1.id).length, k.rows().length], [0, 3, 4], 'nothing more is changed or sent' + tag);

    // A card moved while its row is being written back: one course waits; its row goes first, then the move, to the row
    // written. The server refuses the move: Undo and Redo forget the move only, and Undo still takes back Put back.
    g = grid(); k = kit(g);
    k.remove(a1.id);
    answer(k.rows()[0], blankRow(a1));
    g.buttons('removedBox', /^Put back$/)[0].click();
    k.box(a1.id).click();
    g.cell(2, 630).click();
    refuse(k.rows()[1], { busy: true, message: 'Another change is being saved. Try again in a moment.' });
    assert.deepStrictEqual([k.state(), k.moves().length], ['1 course is waiting to be saved…', 0], 'one course waiting, its row first' + tag);
    g.flush();
    answer(k.rows()[2], { row: { row: 71, days: MWF, start: 540, end: 590 } });
    assert.deepStrictEqual([k.moves()[0].request.rows[0].row, k.moves()[0].request.rows[0].start], [71, 630], 'then the move, to row 71' + tag);
    k.moves()[0].ok(dropNulls({ ok: false, conflict: true, sameCourse: true, stale: false, busy: false, message: 'Other times.', rows: [{ days: MWF, start: 540, end: 590 }] }));
    assert.deepStrictEqual([k.note(), g.el('undo').disabled, g.el('undo').getAttribute('aria-label')],
      ['Other times. ARCHY 205 A is back where the planning sheet has it. Undo and Redo no longer include those moves.', false, 'Undo: put back ARCHY 205 A'], 'a refused move keeps Put back in Undo' + tag);

    // A new course: added at once. Refused (here, already on the sheet): it leaves the plan.
    g = grid(); k = kit(g);
    k.addFood();
    const add317 = { kind: 'add', sheet: 'ARCHY', tab: '2027-28', quarter: 'AU', number: '317', section: 'A', days: TTH, start: 'TBD', end: '' };
    assert.deepStrictEqual(k.rows()[0].request, add317, 'a new course' + tag);
    const dup = 'The 2027-28 tab of the ARCHY planning sheet already has AU ARCHY 317 A, so the planner did not add it again. Nothing was saved. Reload the page to see it.';
    g.cells().filter(c => c.className === 'cell lit')[0].click();
    refuse(k.rows()[0], { message: dup });
    assert.deepStrictEqual([g.boxes('new|ARCHY|2027-28|1').length, k.note(), g.el('undo').disabled, g.el('redo').disabled, k.moves().length, k.state()],
      [0, dup + ' ARCHY 317 A is not in the plan. Undo and Redo no longer include its changes.', true, true, 0, ''], 'a refused add: the card and its steps go; its move is not sent' + tag);
    // Undone while the add is on its way: once the row exists, it is cleared, expecting what the server wrote.
    k.addFood();
    assert.deepStrictEqual(k.rows()[1].request, add317, 'added again' + tag);
    g.key('Escape');
    g.el('undo').click();
    assert.deepStrictEqual([g.boxes('new|ARCHY|2027-28|2').length, k.rows().length, k.state()], [0, 2, 'Saving to the planning sheet…'], 'undone: the add is still on its way' + tag);
    answer(k.rows()[1], { message: 'Added.', row: { row: 60, days: TTH, start: null, end: null } });
    assert.deepStrictEqual(k.rows()[2].request, { kind: 'clear', sheet: 'ARCHY', tab: '2027-28', row: 60, expect: { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: TTH, start: '', end: '' } },
      'then its row is cleared' + tag);
    answer(k.rows()[2], { row: { row: 60, days: NONE, start: null, end: null } });
    // Redo brings it back: its row is written again.
    g.el('redo').click();
    assert.deepStrictEqual(k.rows()[3].request, { kind: 'restore', sheet: 'ARCHY', tab: '2027-28', row: 60, expect: { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A' } }, 'Redo writes it back' + tag);
    answer(k.rows()[3], { row: { row: 60, days: TTH, start: null, end: null } });
    assert.deepStrictEqual([k.rows().length, k.state(), g.leave()], [4, 'Saved.', false], 'nothing more to save' + tag);

    // A removed course's row taken by a new course, which is then removed too: each Put back names its own course, so
    // the server writes back the cells it kept for that course.
    g = grid(); k = kit(g);
    k.remove(a1.id);
    answer(k.rows()[0], blankRow(a1));
    k.addFood();
    g.cells().filter(c => c.className === 'cell lit')[0].click();
    answer(k.rows()[1], { message: 'Added.', row: { row: a1.row, days: TTH, start: null, end: null } });
    const placed = k.moves()[0].request.rows[0];
    assert.strictEqual(placed.row, a1.row, 'the new course is placed in its row' + tag);
    k.moves()[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: placed.days, start: placed.start, end: placed.end }] }));
    k.remove('new|ARCHY|2027-28|1');
    assert.deepStrictEqual(k.rows()[2].request, { kind: 'clear', sheet: 'ARCHY', tab: '2027-28', row: a1.row, expect: { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: placed.days, start: placed.start, end: placed.end } },
      'the new course\'s row cleared' + tag);
    answer(k.rows()[2], blankRow(a1));
    const backOf = n => g.buttons('removedBox', /^Put back$/).filter(b => new RegExp('^Put back ARCHY ' + n + ' A,').test(b.getAttribute('aria-label')))[0];
    backOf(205).click();
    assert.deepStrictEqual(k.rows()[3].request, restoreOf(a1), 'Put back ARCHY 205 A names it' + tag);
    answer(k.rows()[3], { row: { row: a1.row, days: MWF, start: 540, end: 590 } });
    backOf(317).click();
    assert.deepStrictEqual(k.rows()[4].request, { kind: 'restore', sheet: 'ARCHY', tab: '2027-28', row: a1.row, expect: { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A' } },
      'Put back ARCHY 317 A names it' + tag);

    // A busy lock: the same row goes again after a wait. A failure, or no answer: a reload is needed.
    g = grid(); k = kit(g);
    k.remove(a1.id);
    refuse(k.rows()[0], { busy: true, message: 'Another change is being saved. Try again in a moment.' });
    assert.deepStrictEqual([k.rows().length, k.state(), g.boxes(a1.id).length, g.leave()], [1, '1 course is waiting to be saved…', 0, true], 'busy: the removal waits; leaving asks' + tag);
    g.flush();
    assert.deepStrictEqual(k.rows()[1].request, k.rows()[0].request, 'then goes again' + tag);
    k.rows()[1].fail(new Error('Authorization is required.'));
    assert.deepStrictEqual([k.note(), k.state(), g.boxes(a1.id).length],
      ['The server refused or failed, so the planner cannot tell whether the change was saved: Authorization is required. Reload the page to see the planning sheet.', 'Changes are not being saved: reload the page.', 0], 'a failure' + tag);
    g = grid(); k = kit(g);
    k.addFood();
    k.rows()[0].ok(null);
    assert.deepStrictEqual([k.note(), k.state()], ['No answer came back from the server, so the planner cannot tell whether the change was saved. Reload the page to see the planning sheet.', 'Changes are not being saved: reload the page.'], 'no answer' + tag);
  }

  // Failures are said in the status line, and the spinner stops whatever the outcome.
  const noStart = runGrid(false, r => r.ok(replyFor(owner)), (id, t) => id === 'pl-engine' ? '' : t);
  assert(/^The planner could not start in this page: /.test(noStart.el('status').textContent));
  const refused = runGrid(false, r => r.fail(new Error('Authorization is required.')));
  assert.strictEqual(refused.el('status').textContent, 'The server refused or failed: Authorization is required.');
  const noPlan = runGrid(false, r => r.ok({ access: owner, plan: null, error: 'The plan could not be read.', ms: 1 }));
  assert.strictEqual(noPlan.el('status').textContent, 'The plan could not be read.');
  const waiting = runGrid(false, () => {});
  assert.strictEqual(waiting.el('spinner').hidden, false, 'the spinner turns while the server reads the plan');
  assert([noStart, refused, noPlan, runGrid(false, r => r.ok(replyFor(owner)))].every(x => x.el('spinner').hidden === true), 'the spinner stops on every answer');
  // A rule name stays plain text when its address is not https, and the code shows when the engine has no name for it.
  let served = 0;
  const odd = runGrid(false, r => r.ok(replyFor(owner)), (id, t) => {
    if (id !== 'pl-engine') return t;
    const p1 = "P1: ['Block schedule: start times', lsp + '#lsp6'],", o2 = "O2: ['Option courses at the same time', overlaps],";
    assert(t.includes(p1) && t.includes(o2), 'the served engine has the table');
    served++;
    return t.replace(p1, "P1: ['Block schedule: start times', 'http:\\u002f\\u002fexample.edu'],").replace(o2, '');
  });
  assert.strictEqual(served, 1, 'the engine was changed');
  const oddHeads = odd.el('panelBody').all().filter(e => e.tagName === 'li').map(li => li.children[0]);
  assert.deepStrictEqual(oddHeads.map(h => [h.textContent, h.all().filter(e => e.tagName === 'a').length]),
    [['Must fix · Block schedule: start times', 0], ['Think about it · O2', 0]], 'no link without an https address; the code without a name');
  // ---------- Step 6, fourth part: typed times and dragging (PLAN.md) ----------
  // The reader: the UW Time Schedule's way with AM and PM, days as the Time Schedule writes them, and an end time.
  {
    const rt = t => { const r = V.readTime(t); return r.error ? 'error ' + r.error : (r.days ? E.dayName(r.days) + ' ' : '') + V.timeLabel(r.start) + (r.end != null ? ' to ' + V.timeLabel(r.end) : ''); };
    const cases = [
      ['TTh 10:30', 'T/Th 10:30 AM'], ['T/Th 10.30', 'T/Th 10:30 AM'], ['tu th 1030', 'T/Th 10:30 AM'], ['tu th 130', 'T/Th 1:30 PM'], ['tth 10 30', 'T/Th 10:30 AM'],
      ['10:30am', '10:30 AM'], ['10:30 a.m.', '10:30 AM'], ['1030p', '10:30 PM'], ['m 10', 'M 10:00 AM'], ['TH 1', 'Th 1:00 PM'], ['mwf 9:30', 'M/W/F 9:30 AM'],
      ['Mon/Wed 2:30 p.m.', 'M/W 2:30 PM'], ['Tue, Thu 12:30', 'T/Th 12:30 PM'], ['FM 9', 'M/F 9:00 AM'], ['MMW 9', 'M/W 9:00 AM'], ['mtwthf 8:30', 'M/T/W/Th/F 8:30 AM'], ['thursday 9', 'error days'],
      ['7', '7:00 AM'], ['6:59', '6:59 PM'], ['12', '12:00 PM'], ['2130', '9:30 PM'], ['0930', '9:30 AM'], ['930', '9:30 AM'],
      ['700-920P', '7:00 PM to 9:20 PM'], ['11:30-12:20pm', '11:30 AM to 12:20 PM'], ['10:30am-12:20', '10:30 AM to 12:20 PM'], ['1130-120', '11:30 AM to 1:20 PM'],
      ['tue thu 10:30 - 11:50', 'T/Th 10:30 AM to 11:50 AM'], ['10:30 to 11:50', '10:30 AM to 11:50 AM'], ['10:30\u201311:50', '10:30 AM to 11:50 AM'], ['13:30-15:20', '1:30 PM to 3:20 PM'],
      ['', 'error empty'], ['   ', 'error empty'], [null, 'error empty'], ['xyz 10', 'error days'], ['abc', 'error time'], ['TTh', 'error time'], ['10:75', 'error time'], ['10:60', 'error time'],
      ['25:00', 'error time'], ['13am', 'error time'], ['0pm', 'error time'], ['2pm-1pm', 'error order'], ['14:00-13:00', 'error order'], ['10:30 -', 'error time']
    ];
    cases.forEach(([t, want]) => assert.strictEqual(rt(t), want, 'reads ' + JSON.stringify(t)));
    assert.deepStrictEqual([V.readTime('7:30').bare, V.readTime('7:30am').bare, V.readTime('700-920P').bare, V.readTime('19:30').bare, V.readTime('1-13:50').bare], [true, false, false, false, false], 'bare: no AM, PM or end fixed it');

    // What a typed time does for a card: its placements decide, as for a tap.
    const settings = plan.settings;
    const places1 = E.placements(a1, secs, settings);
    const typed = (c, places, chosen, text) => V.typedPlace(c, places, chosen, text);
    const at = (places, days, start) => places.find(x => E.dayName(E.meetingDays(x.days)) === days && x.start === start);
    let r = typed(a1, places1, [0, 2, 4], 'MWF 10:30');
    assert.deepStrictEqual([r.state, r.placement], ['lit', at(places1, 'M/W/F', 630)], 'a lit placement moves the card');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], '10:30').placement, at(places1, 'M/W/F', 630), 'with no days, the chosen days');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'MWF 10:30-11:20').state, 'lit', 'an end time that fits');
    r = typed(a1, places1, [0, 2, 4], 'MWF 10');
    assert.deepStrictEqual([r.state, r.placement, r.message], ['dim', at(places1, 'M/W/F', 600), 'M/W/F 10:00 AM is not allowed. ' + at(places1, 'M/W/F', 600).reason], 'a dim placement says why, as a tap does');
    r = typed(a1, places1, [0, 2, 4], 'mwf 9');
    assert.deepStrictEqual([r.state, r.placement === at(places1, 'M/W/F', 540), r.message], ['here', true, 'ARCHY 205 A already meets M/W/F 9:00 AM to 9:50 AM.'], 'where it is now');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'MWF 10:30-11:50').message, 'ARCHY 205 A meets for 50 minutes, so a 10:30 AM start ends at 11:20 AM.', 'an end time that does not fit (Ben chose)');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'TTh 10:30').message, 'ARCHY 205 A meets 3 times a week, so type 3 days, such as M/W/F 10:30 AM.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'MWF 10:45').message, 'The planner offers starts on the hour and the half hour, from 8:00 AM, ending by 10:00 PM, so ARCHY 205 A cannot start at 10:45 AM.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'MWF 9:30 PM').message, 'The planner offers starts on the hour and the half hour, from 8:00 AM, ending by 10:00 PM, so ARCHY 205 A cannot start at 9:30 PM.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'MWF 7:30').message, '7:30 AM is before the first start the planner offers, 8:00 AM. For an evening class, type 7:30 PM or 730P.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'MWF 7:30am').message, 'The planner offers starts on the hour and the half hour, from 8:00 AM, ending by 10:00 PM, so ARCHY 205 A cannot start at 7:30 AM.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], '').message, 'Type a day and time, such as TTh 10:30, or a time alone, such as 1:30.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'xyz 10').message, 'The days could not be read: write them as M, T, W, Th and F, such as TTh 10:30, or a time alone, such as 1:30.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], 'soon').message, 'The time could not be read: write it as 10:30, 10.30 or 1030, with the days first, such as TTh 10:30, or a time alone, such as 1:30.');
    assert.strictEqual(typed(a1, places1, [0, 2, 4], '2pm-1pm').message, 'The end time comes before the start.');
    assert.strictEqual(typed(a6, [], null, 'TTh 10:30').message, 'ARCHY 361 A has no length or days yet: choose how it meets first.');
    // An 80-minute T/Th card: typed days, chosen days, and chosen days of the wrong number.
    const places2 = E.placements(a2, secs, settings);
    ['MW 1:30', 'TTh 12:30', 'F 10'].forEach(text => {
      const t = V.readTime(text), want = places2.find(x => x.start === t.start && E.dayName(E.meetingDays(x.days)) === E.dayName(t.days));
      const got = typed(a2, places2, [1, 3], text);
      if (t.days.length === 1) assert.strictEqual(got.message, 'ARCHY 269 A meets twice a week, so type 2 days, such as T/Th 10:00 AM.', text);
      else assert.deepStrictEqual([got.state, got.placement], [want.lit ? 'lit' : 'dim', want], text);
    });
    assert.strictEqual(typed(a2, places2, [0, 2], '12:30').placement, at(places2, 'M/W', 750), 'a time alone takes the chosen days');
    assert.strictEqual(typed(a2, places2, [0, 2, 4], '12:30').placement, at(places2, 'T/Th', 750), 'chosen days of the wrong number give way to its own');
    // A card that meets four times keeps its days.
    const four = Object.assign({}, a1, { id: 'four', number: '206', fullName: 'ARCHY 206', days: ['X', 'X', 'X', 'X', ''] });
    const places4 = E.placements(four, secs.concat([four]), settings);
    assert.strictEqual(typed(four, places4, [0, 1, 2, 3], 'MWF 10:30').message, 'ARCHY 206 A meets 4 times a week, so it keeps its days (M/T/W/Th).');
    assert.strictEqual(typed(four, places4, [0, 1, 2, 3], '10:30').placement, at(places4, 'M/T/W/Th', 630), 'a time alone keeps its days');

    // From the pointer to a slot: the column under it, and the card's top to the nearest half hour, at 2 px a minute.
    const cols5 = [0, 1, 2, 3, 4].map(i => ({ left: 100 + 120 * i, right: 220 + 120 * i, top: 50 }));
    const span = { from: 480, to: 1080 };
    assert.deepStrictEqual(plain(V.dropAt(cols5, span, 150, 350, 0)), { day: 0, start: 630 });
    assert.deepStrictEqual(plain(V.dropAt(cols5, span, 150, 360, 10)), { day: 0, start: 630 }, 'the card\'s top, 10 px above the pointer');
    assert.deepStrictEqual([350 + 28, 350 + 29, 350 + 30, 350 - 28, 350 - 31].map(y => V.dropAt(cols5, span, 150, y, 0).start), [630, 630, 660, 630, 600], 'to the nearest half hour');
    assert.deepStrictEqual([V.dropAt(cols5, span, 219, 100, 0).day, V.dropAt(cols5, span, 220, 100, 0).day, V.dropAt(cols5, span, 699, 100, 0).day], [0, 1, 4], 'a column\'s right edge belongs to the next');
    assert.deepStrictEqual([V.dropAt(cols5, span, 99, 100, 0), V.dropAt(cols5, span, 700, 100, 0), V.dropAt([null, cols5[1]], span, 150, 100, 0)], [null, null, null], 'over no column');
    assert.strictEqual(V.dropAt(cols5, span, 150, 0, 0).start, 450, 'above the grid: a start the grid draws no slot for');
  }

  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    // Where things are on the screen: the day columns from x = 100, 120 px wide, their tops at y = 50; a card or slot
    // at its minutes (a slot sits 2 px below its start).
    const colX = { Mon: 100, Tue: 220, Wed: 340, Thu: 460, Fri: 580 };
    let gridTop = 50;
    const layout = e => {
      if (e.className === 'day-col') { const l = colX[e.getAttribute('aria-label')]; return { left: l, right: l + 120, top: gridTop, bottom: gridTop + parseFloat(e.style.height) }; }
      if (/^(card|cell) /.test(e.className)) { const t = gridTop + parseFloat(e.style.top) + (/^cell /.test(e.className) ? 2 : 0); return { left: 0, right: 0, top: t, bottom: t + 56 }; }
      return { left: 0, right: 0, top: 0, bottom: 0 };
    };
    const yOf = minutes => gridTop + (minutes - 480) * 2;
    const kit = g => {
      g.doc.rectOf = layout;
      // A pointer event: on the target first, then on the document, as a browser sends it. A mouse with its main button
      // down, unless more says otherwise.
      const ptr = (type, target, x, y, more) => {
        const ev = Object.assign({ type, target, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, prevented: false, preventDefault() { ev.prevented = true; } }, more || {});
        if (target) (target.listeners[type] || []).forEach(f => f.call(target, ev));
        (g.doc.listeners[type] || []).forEach(f => f(ev));
        return ev;
      };
      // The click after a press and release: the page's listener on the document catches it first; true when it reaches
      // the element.
      const clickAt = target => {
        let stopped = false;
        const ev = { type: 'click', target, stopPropagation() { stopped = true; }, preventDefault() {} };
        (g.doc.listeners.click || []).forEach(f => f(ev));
        if (!stopped) target.click();
        return !stopped;
      };
      const label = () => g.el('dragLabel');
      const box = id => g.boxes(id)[0];
      // The grid's class, and whether no label follows the pointer.
      const state = () => [g.el('grid').className, label().textContent === ''];
      return { ptr, clickAt, label, box, state };
    };

    // A drag from 9:00 to 10:30 on Monday, with the pointer 10 px below the card's top.
    let g = runGrid(strip, r => r.ok(replyFor(owner)));
    let k = kit(g);
    assert.strictEqual(k.box(a1.id).getAttribute('data-drag'), 'mouse', 'a card the person can change drags' + tag);
    assert.strictEqual(g.el('trayList').all().find(e => e.getAttribute('data-id') === a6.id).getAttribute('data-drag'), null, 'a card with no length or days does not');
    const saves = () => (g.runner.moves || []).length;
    k.ptr('pointerdown', k.box(a1.id), 150, yOf(540) + 10);
    k.ptr('pointermove', null, 154, yOf(540) + 15);
    assert.deepStrictEqual(k.state(), ['grid', true], 'a move under 6 px starts nothing' + tag);
    const mv = k.ptr('pointermove', null, 160, yOf(630) + 10);
    assert.deepStrictEqual(k.state(), ['grid holding', false], 'a move of 6 px or more picks the card up' + tag);
    g.fire(g.el('grid').all().find(e => e.getAttribute && e.getAttribute('data-hour') === 'Mon 10:30'), 'mouseenter');
    g.flush();
    assert.strictEqual(g.el('tip').hidden, true, 'the pointer passing over the meter in a drag opens no details' + tag);
    assert(mv.prevented, 'a drag move prevents the default');
    assert.deepStrictEqual([g.doc.body.classList.contains('dragging'), g.doc.captured], [true, 7], 'the grabbing pointer, and the pointer captured' + tag);
    assert.strictEqual(g.el('note').textContent, 'Dragging ARCHY 205 A: let go on a lit slot to move it there.');
    assert.strictEqual(g.cell(0, 630).className, 'cell lit target', 'the slot under the card\'s top is outlined' + tag);
    assert.deepStrictEqual([k.label().textContent, k.label().style.left, k.label().style.top], ['ARCHY 205 A: M/W/F 10:30 AM to 11:20 AM', '174px', (yOf(630) + 24) + 'px'], 'the label beside the pointer');
    k.ptr('pointermove', null, 160, yOf(630) + 10 + 24);
    assert.strictEqual(g.cell(0, 630).className, 'cell lit target', 'near is enough');
    k.ptr('pointermove', null, 160, yOf(480) + 10);
    assert.deepStrictEqual([g.cell(0, 630).className, g.cell(0, 480).className, k.label().textContent], ['cell lit', 'cell dim target', 'ARCHY 205 A: not allowed here'], 'a dim slot' + tag);
    k.ptr('pointermove', null, 270, yOf(630) + 10);
    assert.deepStrictEqual([g.cell(0, 480).className, k.label().textContent], ['cell dim', 'ARCHY 205 A: let go on a lit slot'], 'Tuesday has no slot for an M/W/F card');
    k.ptr('pointermove', null, 160, yOf(630) + 10);
    const before = saves();
    k.ptr('pointerup', null, 160, yOf(630) + 10);
    assert.deepStrictEqual([k.state(), k.box(a1.id).style.top, g.el('undo').disabled], [['grid', true], '300px', false], 'letting go on a lit slot moves the card' + tag);
    assert(/^Moved ARCHY 205 A to M\/W\/F 10:30 AM to 11:20 AM\./.test(g.el('note').textContent), g.el('note').textContent);
    assert.strictEqual(saves(), before + 1, 'and saves it, as a tap does');
    assert.deepStrictEqual([k.label().hidden, g.doc.body.classList.contains('dragging')], [true, false], 'the label is hidden again, and the pointer is a plain one');
    assert.strictEqual(k.clickAt(k.box(a1.id)), false, 'the click after a drag does nothing' + tag);
    assert.deepStrictEqual(k.state(), ['grid', true]);
    g.flush();
    // A press and release with no move is a tap: the click picks the card up.
    k.ptr('pointerdown', k.box(a1.id), 150, yOf(630) + 5);
    k.ptr('pointerup', null, 150, yOf(630) + 5);
    assert.strictEqual(k.clickAt(k.box(a1.id)), true, 'a click after a press with no move');
    assert.deepStrictEqual(k.state(), ['grid holding', true], 'is a tap' + tag);
    // Picked up before: it drags from its own slot, and letting go away from the grid leaves it picked up.
    assert.strictEqual(g.cell(0, 630).className, 'cell here');
    k.ptr('pointerdown', g.cell(0, 630), 150, yOf(630) + 12);
    k.ptr('pointermove', null, 30, yOf(700));
    assert.strictEqual(k.label().textContent, 'ARCHY 205 A: let go on a lit slot');
    k.ptr('pointerup', null, 30, yOf(700));
    assert.deepStrictEqual([k.state(), g.el('note').textContent, k.box(a1.id).style.top], [['grid holding', true], 'ARCHY 205 A was not moved. It is still picked up: tap a lit slot or a time in the panel.', '300px'], 'away from the grid' + tag);
    g.flush();
    // From its own slot to 9:30: the pointer was 10 px below the slot's top, 2 px below the card's.
    k.ptr('pointerdown', g.cell(0, 630), 150, yOf(630) + 12);
    k.ptr('pointermove', null, 150, yOf(570) + 10);
    assert.strictEqual(g.cell(0, 570).className, 'cell lit target');
    k.ptr('pointerup', null, 150, yOf(570) + 10);
    assert.deepStrictEqual([k.state(), k.box(a1.id).style.top], [['grid', true], '180px'], 'a held card drags from its own slot' + tag);
    g.flush();
    // A browser that sends no click after the drag: once the timers have run, the next click, from the keyboard, works.
    assert.strictEqual(k.clickAt(k.box(a1.id)), true, 'a later click from the keyboard reaches the card' + tag);
    assert.deepStrictEqual(k.state(), ['grid holding', true]);
    g.key('Escape');
    // Letting go on a dim slot says why; the card stays picked up and unmoved.
    k.ptr('pointerdown', k.box(a1.id), 150, yOf(570) + 5);
    k.ptr('pointermove', null, 150, yOf(480) + 5);
    k.ptr('pointerup', null, 150, yOf(480) + 5);
    assert(/^M\/W\/F 8:00 AM is not allowed\. /.test(g.el('note').textContent), 'a dim slot says why: ' + g.el('note').textContent);
    assert.deepStrictEqual([k.state(), k.box(a1.id).style.top], [['grid holding', true], '180px'], 'and keeps the card picked up' + tag);
    g.key('Escape');
    g.flush();
    // Escape ends a drag: nothing moves and a card the drag picked up is put down.
    k.ptr('pointerdown', k.box(a1.id), 150, yOf(570) + 5);
    k.ptr('pointermove', null, 150, yOf(630) + 5);
    assert.strictEqual(g.press(g.el('grid'), 'Escape'), true, 'Escape during a drag is taken');
    assert.deepStrictEqual([k.state(), g.el('note').textContent, k.box(a1.id).style.top], [['grid', true], 'ARCHY 205 A was not moved.', '180px'], 'Escape' + tag);
    k.ptr('pointerup', null, 150, yOf(630) + 5);
    assert.deepStrictEqual([k.state(), k.box(a1.id).style.top], [['grid', true], '180px'], 'and the release after it does nothing');
    g.flush();
    // A release outside the page (a move with no button down), a cancelled pointer, and the window losing the focus.
    for (const end of [() => k.ptr('pointermove', null, 150, 400, { buttons: 0 }), () => k.ptr('pointercancel', null, 150, 400), () => g.win('blur')]) {
      k.ptr('pointerdown', k.box(a1.id), 150, yOf(570) + 5);
      k.ptr('pointermove', null, 150, yOf(630) + 5);
      k.ptr('pointermove', null, 150, yOf(660) + 5, { pointerId: 8 });
      assert.strictEqual(g.cell(0, 630).className, 'cell lit target', 'another pointer is not followed');
      end();
      assert.deepStrictEqual([k.state(), g.el('note').textContent, k.box(a1.id).style.top], [['grid', true], 'ARCHY 205 A was not moved.', '180px'], 'ended' + tag);
      g.flush();
    }
    // A finger, and the mouse's other buttons, start nothing.
    for (const more of [{ pointerType: 'touch' }, { button: 2 }]) {
      k.ptr('pointerdown', k.box(a1.id), 150, yOf(570) + 5, more);
      k.ptr('pointermove', null, 150, yOf(630) + 5, more);
      assert.deepStrictEqual(k.state(), ['grid', true], 'no drag: ' + JSON.stringify(more) + tag);
      k.ptr('pointerup', null, 150, yOf(630) + 5, more);
    }
    // Near the window's bottom or top the page scrolls; the slot under a still pointer follows the scroll.
    const scrolled = [];
    g.page.innerHeight = 800;
    g.page.scrollBy = (x, y) => scrolled.push(y);
    k.ptr('pointerdown', k.box(a1.id), 150, yOf(570) + 5);
    k.ptr('pointermove', null, 150, 790);
    assert.strictEqual(g.intervals(), 1, 'scrolling starts near the bottom');
    g.tick();
    k.ptr('pointermove', null, 150, 20);
    g.tick();
    assert.deepStrictEqual(scrolled, [16, -16], 'down, then up');
    k.ptr('pointermove', null, 150, yOf(630) + 5);
    assert.strictEqual(g.intervals(), 0, 'and stops away from the edges');
    gridTop = -70;
    g.scroll(null);
    assert.deepStrictEqual([g.cell(0, 630).className, g.cell(0, 690).className], ['cell lit', 'cell lit target'], 'after a scroll, the slot under the pointer' + tag);
    gridTop = 50;
    g.key('Escape');
    g.flush();
    // A card in the tray drags once it has a length: its top is at the pointer.
    g.el('trayList').all().find(e => e.getAttribute('data-id') === a6.id).click();
    g.buttons('panelBody', /^80 minutes/)[0].click();
    const tray = g.el('trayList').all().find(e => e.getAttribute('data-id') === a6.id);
    assert.strictEqual(tray.getAttribute('data-drag'), 'mouse', 'with a length, it drags');
    const lit = g.cells().find(c => c.getAttribute('data-day') === '1' && c.className === 'cell lit');
    const start = Number(lit.getAttribute('data-start'));
    k.ptr('pointerdown', tray, 20, 300);
    k.ptr('pointermove', null, 280, yOf(start) + 4);
    k.ptr('pointerup', null, 280, yOf(start) + 4);
    assert.deepStrictEqual(g.boxes(a6.id).map(b => b.style.top), [(start - 480) * 2 + 'px', (start - 480) * 2 + 'px'], 'from the tray to T/Th' + tag);
    g.flush();
    // A column takes the days a tap on it would: a T/Th card dragged to Monday goes to M/W.
    k.ptr('pointerdown', k.box(a2.id), 250, yOf(600) + 5);
    k.ptr('pointermove', null, 250, yOf(600) + 25);
    const mon = g.cells().find(c => c.getAttribute('data-day') === '0' && c.className === 'cell lit');
    const monStart = Number(mon.getAttribute('data-start'));
    k.ptr('pointermove', null, 150, yOf(monStart) + 5);
    k.ptr('pointerup', null, 150, yOf(monStart) + 5);
    assert(new RegExp('^Moved ARCHY 269 A to M/W ' + V.timeLabel(monStart).replace(/([.:])/g, '\\$1') + ' ').test(g.el('note').textContent), 'to M/W: ' + g.el('note').textContent + tag);
    g.flush();
    // A viewer's cards do not drag.
    const v = runGrid(strip, r => r.ok(replyFor({ email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false })));
    const vk = kit(v);
    assert.strictEqual(vk.box(a1.id).getAttribute('data-drag'), null, 'a viewer\'s card has no grab pointer');
    const viewNote = v.el('note').textContent;
    vk.ptr('pointerdown', vk.box(a1.id), 150, yOf(540) + 5);
    vk.ptr('pointermove', null, 150, yOf(630) + 5);
    assert.deepStrictEqual([vk.state(), v.el('note').textContent], [['grid', true], viewNote], 'and does not drag, or say anything' + tag);

    // Typed times: the box in a picked-up card's panel.
    g = runGrid(strip, r => r.ok(replyFor(owner)));
    k = kit(g);
    k.box(a1.id).click();
    const input = () => g.el('panelBody').all().find(e => e.tagName === 'input' && e.id === 'typedTime');
    const moveBtn = () => g.buttons('panelBody', /^Move$/)[0];
    assert(input() && moveBtn(), 'the panel has the box and its Move button' + tag);
    assert.deepStrictEqual([input().getAttribute('placeholder'), input().value], ['TTh 10:30', '']);
    const typeIn = v => { input().value = v; (input().listeners.input || []).forEach(f => f({})); };
    const inp = input();
    typeIn('MWF 10');
    inp.focus();
    g.press(inp, 'Enter');
    assert(/^M\/W\/F 10:00 AM is not allowed\. /.test(g.el('note').textContent), 'a dim placement says why: ' + g.el('note').textContent);
    assert.deepStrictEqual([input() === inp, inp.value, g.doc.activeElement === inp, k.state()[0]], [true, 'MWF 10', true, 'grid holding'], 'the box, its text and the focus stay' + tag);
    inp.value = 'MWF 10:30-11:50';
    g.press(inp, 'Enter');
    assert.strictEqual(g.el('note').textContent, 'ARCHY 205 A meets for 50 minutes, so a 10:30 AM start ends at 11:20 AM.');
    g.buttons('panelBody', /^T\/W\/Th · /)[0].click();
    assert.strictEqual(input().value, 'MWF 10:30-11:50', 'the text stays through a redraw while the card is held' + tag);
    typeIn('MWF 10:30');
    moveBtn().click();
    assert(/^Moved ARCHY 205 A to M\/W\/F 10:30 AM to 11:20 AM\./.test(g.el('note').textContent), g.el('note').textContent);
    assert.deepStrictEqual([k.state()[0], k.box(a1.id).style.top, g.doc.activeElement === k.box(a1.id)], ['grid', '300px', true], 'the Move button moves it, and the focus goes to the card' + tag);
    g.el('undo').click();
    assert.strictEqual(k.box(a1.id).style.top, '120px', 'Undo puts it back');
    k.box(a1.id).click();
    assert.strictEqual(input().value, '', 'the box starts empty for the next card picked up');
    typeIn('1:30');
    g.press(input(), 'Enter');
    assert(/^Moved ARCHY 205 A to M\/W\/F 1:30 PM to 2:20 PM\./.test(g.el('note').textContent), 'a time alone, with Enter: ' + g.el('note').textContent);
    // Text typed and not moved goes when the card is put down.
    k.box(a1.id).click();
    typeIn('W 9');
    g.buttons('panelBody', /^Put down$/)[0].click();
    k.box(a1.id).click();
    assert.strictEqual(input().value, '', 'text left in the box goes when the card is put down' + tag);
    g.key('Escape');
    g.el('trayList').all().find(e => e.getAttribute('data-id') === a6.id).click();
    assert.strictEqual(input(), undefined, 'no box for a card with no length or days');

    // Dismissed notes (PLAN.md, step 6, "Sixth Part"): Dismiss opens a reason box in place; the page checks the reason,
    // sends the note's name and fingerprint, and on the reply moves the note to the Dismissed list; Bring back undoes it.
    const withNotes = (access, list, p) => Object.assign(replyFor(access, p), { dismissals: list });
    const btnIn = (root, re) => root.all().filter(e => e.tagName === 'button' && re.test(e.textContent));
    // With no Ref_Options rows, O2 says it was not checked: no Dismiss, and nothing said about it.
    const gx = runGrid(strip, r => r.ok(withNotes(owner, [])));
    const notChecked = gx.el('panelBody').all().find(e => e.tagName === 'li' && e.className === 'think');
    assert.deepStrictEqual([notChecked.children.length, btnIn(notChecked, /./).length], [2, 0], 'a not-checked note: its rule and text only' + tag);
    // With them, ARCHY 300 and ARCHY 482, both Reqd in ASCI, meet at once (O2).
    const o1 = V.results(optPlan, optSecs, AU).find(r => r.level === 'think');
    const secById = {};
    optSecs.forEach(c => { secById[c.id] = c; });
    const o1Note = E.noteOf(o1, secById);
    assert.deepStrictEqual([o1.rule, o1Note.name, o1Note.fingerprint, plain(o1Note.sheets)],
      ['O2', 'O2 | AU 2027 ARCHY 300 A | AU 2027 ARCHY 482 A', 'AU 2027 ARCHY 300 A | X,,X,, | 600 | 680 |  ; AU 2027 ARCHY 482 A | X,,X,, | 600 | 680 | ', ['ARCHY']],
      'the think-about-it note: ARCHY 300 and ARCHY 482 at the same time');
    const record = { id: 'd-1', at: 1797500000000, when: '2026-12-17', who: 'ed@uw.edu', sheets: 'ARCHY', year: '2027-28', quarter: 'AU 2027', rule: 'O2',
      note: o1Note.name, courses: o1.subject, reason: 'Different students take them', fingerprint: o1Note.fingerprint };
    g = runGrid(strip, r => r.ok(withNotes(owner, [], optPlan)));
    k = kit(g);
    const lis = cls => g.el('panelBody').all().filter(e => e.tagName === 'li' && e.className === cls);
    const reasonBox = () => g.el('panelBody').all().find(e => e.tagName === 'input' && e.id === 'dismissReason');
    const dismissedBox = () => g.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed');
    assert.deepStrictEqual([lis('must').length, btnIn(lis('must')[0], /^Dismiss$/).length, btnIn(lis('think')[0], /^Dismiss$/).length], [1, 0, 1],
      'Dismiss under the think-about-it note only' + tag);
    assert(/, 1 to think about$/.test(k.box(a3.id).getAttribute('aria-label')), 'ARCHY 300 has the note on its card');
    btnIn(lis('think')[0], /^Dismiss$/)[0].click();
    const rb = reasonBox();
    assert(rb && g.doc.activeElement === rb, 'Dismiss opens the reason box, which takes the focus' + tag);
    assert.deepStrictEqual([rb.getAttribute('maxlength'), lis('think')[0].textContent.indexOf('Why dismiss this note?') > -1], ['200', true]);
    assert(/everyone who opens the planner sees them\.$/.test(lis('think')[0].textContent), 'it says who sees the reason');
    btnIn(lis('think')[0], /^Dismiss note$/)[0].click();
    assert.deepStrictEqual([g.el('note').textContent, g.runner.noteReqs], ['Type a reason for dismissing the note. Nothing was saved.', undefined], 'no reason, no request' + tag);
    rb.value = '=SUM(A1)';
    g.fire(rb, 'input');
    assert.strictEqual(g.press(rb, 'Enter'), true, 'Enter in the box sends');
    assert.strictEqual(g.el('note').textContent, 'A reason may not start with =, +, - or @, which Sheets would read as a formula. Nothing was saved.');
    assert.strictEqual(reasonBox().value, '=SUM(A1)', 'a refused reason stays in the box');
    reasonBox().value = '  Different students take them  ';
    g.fire(reasonBox(), 'input');
    btnIn(lis('think')[0], /^Dismiss note$/)[0].click();
    assert.deepStrictEqual(g.runner.noteReqs.map(x => x.request),
      [{ year: '2027-28', quarter: 'AU 2027', name: o1Note.name, fingerprint: o1Note.fingerprint, reason: 'Different students take them' }], 'the request: the note, trimmed reason' + tag);
    assert.deepStrictEqual([g.el('note').textContent, btnIn(lis('think')[0], /^Dismissing\u2026$/).map(b => b.disabled), btnIn(lis('think')[0], /^Cancel$/)[0].disabled],
      ['Dismissing the note\u2026', [true], true], 'its buttons wait for the answer');
    btnIn(lis('think')[0], /^Dismiss$/).forEach(() => assert.fail('no second Dismiss while one is open'));
    const said = 'Dismissed \u201cOption courses at the same time\u201d for ' + o1.subject + '. It comes back if something the rule checks for those courses changes.';
    g.runner.noteReqs[0].ok({ ok: true, message: said, record });
    assert.deepStrictEqual([lis('think').length, g.el('note').textContent, g.el('status').textContent, g.el('quarters').children.filter(b => b.tagName)[0].textContent],
      [0, said, 'Autumn 2027: 1 to fix, 1 waiting for a time.', 'Autumn 2027 · 1 to fix'], 'a dismissed note leaves the list and the counts' + tag);
    assert(!/to think about/.test(k.box(a3.id).getAttribute('aria-label')), 'and the card\'s badge');
    let det = dismissedBox();
    assert.deepStrictEqual([det.children[0].tagName, det.children[0].textContent, det.getAttribute('open')], ['summary', 'Dismissed (1)', null], 'the Dismissed list, closed' + tag);
    assert.strictEqual(g.doc.activeElement, det.children[0], 'the focus goes to the list, since the note and its buttons are gone' + tag);
    assert(det.textContent.indexOf('Dismissed \u00b7 Option courses at the same time') > -1 && det.textContent.indexOf(o1.message) > -1, 'with the rule and the note');
    assert(det.textContent.indexOf('Dismissed by ed@uw.edu on 2026-12-17: Different students take them') > -1, 'who, when and why');
    det.open = true;
    g.fire(det, 'toggle');
    g.el('quarters').children.filter(b => b.tagName)[0].click();
    det = dismissedBox();
    assert.strictEqual(det.getAttribute('open'), '', 'an opened list stays open after a redraw' + tag);
    // Bring back.
    btnIn(dismissedBox(), /^Bring back$/)[0].click();
    assert.deepStrictEqual([g.runner.backReqs.map(x => x.request), g.el('note').textContent, btnIn(dismissedBox(), /^Bringing back\u2026$/)[0].disabled],
      [[{ id: 'd-1' }], 'Bringing the note back\u2026', true], 'Bring back sends the dismissal\'s id' + tag);
    // A refusal first: the note stays dismissed, and the focus goes back to Bring back.
    g.runner.backReqs[0].ok({ ok: false, message: 'Another change is being saved. Try again in a moment.', id: '' });
    assert.deepStrictEqual([g.el('note').textContent, lis('think').length, g.doc.activeElement === btnIn(dismissedBox(), /^Bring back$/)[0]],
      ['Another change is being saved. Try again in a moment.', 0, true], 'a refused Bring back' + tag);
    btnIn(dismissedBox(), /^Bring back$/)[0].click();
    g.runner.backReqs[1].ok({ ok: true, message: 'Brought back the note for ' + o1.subject + '.', id: 'd-1' });
    assert.deepStrictEqual([lis('think').length, dismissedBox(), g.el('note').textContent], [1, undefined, 'Brought back the note for ' + o1.subject + '.'], 'the note is back' + tag);
    assert.strictEqual(g.doc.activeElement, btnIn(lis('think')[0], /^Dismiss$/)[0], 'and its Dismiss button has the focus');
    // A failure, then a refusal: the box and its text stay, and nothing is dismissed.
    btnIn(lis('think')[0], /^Dismiss$/)[0].click();
    reasonBox().value = 'Taught to different cohorts';
    g.fire(reasonBox(), 'input');
    btnIn(lis('think')[0], /^Dismiss note$/)[0].click();
    g.runner.noteReqs[1].fail(new Error('Exceeded maximum execution time'));
    assert.deepStrictEqual([g.el('note').textContent, reasonBox().value, g.doc.activeElement === reasonBox(), lis('think').length],
      ['The server refused or failed, so the note was not dismissed: Exceeded maximum execution time', 'Taught to different cohorts', true, 1], 'a failure keeps the box' + tag);
    btnIn(lis('think')[0], /^Dismiss note$/)[0].click();
    const changed = 'Something that note checks has changed since the page read the planning sheets, so it was not dismissed.';
    g.runner.noteReqs[2].ok({ ok: false, message: changed, record: null });
    assert.deepStrictEqual([g.el('note').textContent, reasonBox().value, lis('think').length], [changed, 'Taught to different cohorts', 1], 'so does a refusal');
    btnIn(lis('think')[0], /^Cancel$/)[0].click();
    assert.deepStrictEqual([reasonBox(), g.doc.activeElement === btnIn(lis('think')[0], /^Dismiss$/)[0]], [undefined, true], 'Cancel closes the box' + tag);
    // Changes waiting to be saved go first.
    g.buttons('panelBody', /^Move ARCHY 205 to M\/W\/F at 8:30$/)[0].click();
    btnIn(lis('think')[0], /^Dismiss$/)[0].click();
    assert.deepStrictEqual([g.el('note').textContent, reasonBox(), g.runner.noteReqs.length], ['Wait until the changes are saved to the planning sheet, then try again.', undefined, 3],
      'no dismissing while a move waits to be saved' + tag);

    // A dismissal from the server applies when its fingerprint matches; one that does not says the note came back.
    const g4 = runGrid(strip, r => r.ok(withNotes(owner, [record], optPlan)));
    assert.deepStrictEqual([g4.el('panelBody').all().filter(e => e.tagName === 'li').map(li => li.className), g4.el('status').textContent],
      [['must'], 'Autumn 2027: 1 to fix, 1 waiting for a time.'], 'a dismissal from getPlannerData applies' + tag);
    const old = Object.assign({}, record, { fingerprint: o1Note.fingerprint.replace(/\| 680/g, '| 670') });
    const g5 = runGrid(strip, r => r.ok(withNotes(owner, [old], optPlan)));
    const back = g5.el('panelBody').all().find(e => e.tagName === 'li' && e.className === 'think');
    assert(back && back.textContent.indexOf('Dismissed before by ed@uw.edu on 2026-12-17: Different students take them. Something it checks has changed since, so it is back.') > -1,
      'a note whose courses changed is back, saying who had dismissed it' + tag);
    assert.strictEqual(btnIn(back, /^Dismiss$/).length, 1, 'and it can be dismissed again');
    // That older dismissal applies again if the courses return, so a person who may bring it back can end it from its
    // line; the note stays in the list.
    assert(back.textContent.indexOf('so it is back. If the courses return to how they were, that dismissal applies again.') > -1, 'it says when the old dismissal applies' + tag);
    const backLi = gx2 => gx2.el('panelBody').all().find(e => e.tagName === 'li' && e.className === 'think');
    btnIn(back, /^End that dismissal$/)[0].click();
    assert.deepStrictEqual([g5.runner.backReqs.map(x => x.request), g5.el('note').textContent, btnIn(backLi(g5), /^Ending\u2026$/).map(b => b.disabled)],
      [[{ id: 'd-1' }], 'Ending the earlier dismissal\u2026', [true]], 'End that dismissal sends its id and waits' + tag);
    g5.runner.backReqs[0].fail(new Error('Exceeded maximum execution time'));
    assert.deepStrictEqual([g5.el('note').textContent, /Dismissed before by/.test(backLi(g5).textContent), btnIn(backLi(g5), /^End that dismissal$/).map(b => b.disabled)],
      ['The server refused or failed, so the earlier dismissal was not ended: Exceeded maximum execution time', true, [false]], 'a failure keeps it' + tag);
    assert.strictEqual(g5.doc.activeElement, btnIn(backLi(g5), /^End that dismissal$/)[0], 'with the focus on its button, for another try' + tag);
    btnIn(backLi(g5), /^End that dismissal$/)[0].click();
    g5.runner.backReqs[1].ok({ ok: true, message: 'Brought back the note for ' + o1.subject + '.', id: 'd-1' });
    assert.deepStrictEqual([g5.el('note').textContent, /Dismissed before/.test(backLi(g5).textContent), btnIn(backLi(g5), /^End that dismissal$/).length, g5.el('status').textContent],
      ['Ended the earlier dismissal of the note for ' + o1.subject + '. It does not apply again if the courses return to how they were.', false, 0, 'Autumn 2027: 1 to fix, 1 to look at, 1 waiting for a time.'],
      'ended: the note stays, without its before line' + tag);
    assert.strictEqual(g5.doc.activeElement, btnIn(backLi(g5), /^Dismiss$/)[0], 'and its Dismiss button has the focus' + tag);
    // Two older dismissals end one at a time, the newer first; the Dismissed list (here, C1's) stays closed.
    const older2 = Object.assign({}, old, { id: 'd-3', at: record.at + 1000, when: '2026-12-18', reason: 'Checked again', fingerprint: 'an older fingerprint' });
    const c1rec = { id: 'd-4', at: record.at, when: '2026-12-17', who: 'owner@uw.edu', sheets: '', year: '2027-28', quarter: '2027-28', rule: 'C1',
      note: 'C1|2027-28|ASCI|BIOA 201', courses: 'BIOA 201', reason: 'Offered by Biology every other year', fingerprint: '' };
    const g6 = runGrid(strip, r => r.ok(withNotes(owner, [old, older2, c1rec], optPlan)));
    const det6 = () => g6.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed');
    assert(/Dismissed before by ed@uw\.edu on 2026-12-18: Checked again\./.test(backLi(g6).textContent) && det6().getAttribute('open') === null, 'the newer one shows first' + tag);
    btnIn(backLi(g6), /^End that dismissal$/)[0].click();
    g6.runner.backReqs[0].ok({ ok: true, message: 'Brought back the note for ' + o1.subject + '.', id: 'd-3' });
    assert.deepStrictEqual([g6.runner.backReqs[0].request, /on 2026-12-17: Different students take them\./.test(backLi(g6).textContent), det6().getAttribute('open')],
      [{ id: 'd-3' }, true, null], 'then the older one, and the Dismissed list stays closed' + tag);
    btnIn(backLi(g6), /^End that dismissal$/)[0].click();
    g6.runner.backReqs[1].ok({ ok: true, message: 'That note was brought back already.', id: 'd-1' });
    assert.deepStrictEqual([g6.runner.backReqs[1].request, /Dismissed before/.test(backLi(g6).textContent), g6.el('note').textContent],
      [{ id: 'd-1' }, false, 'Ended the earlier dismissal of the note for ' + o1.subject + '. It does not apply again if the courses return to how they were.'], 'then none' + tag);

    // Dismissals no note uses (Ben, 19 December 2026): V.waitingDismissals, then the Dismissed list's "Dismissed earlier"
    // items with End that dismissal.
    const gone = Object.assign({}, record, { id: 'd-5', note: 'O2 | AU 2027 ARCHY 300 A | AU 2027 ARCHY 999 A', courses: 'ARCHY 300 & ARCHY 999', fingerprint: 'then' });
    const c1gone = Object.assign({}, c1rec, { id: 'd-6', note: 'C1|2027-28|ASCI|BIOA 999', courses: 'BIOA 999', reason: 'Not needed' });
    const wiGone = Object.assign({}, gone, { id: 'd-7', quarter: 'WI 2028' });
    const anthGone = Object.assign({}, gone, { id: 'd-8', sheets: 'ANTH' });
    const both = Object.assign({}, gone, { id: 'd-9', sheets: 'ANTH, ARCHY' });
    const optTerms = V.terms(optPlan);
    const waitingIn = (recs, t) => {
      const splits = optTerms.map(x => V.splitNotes(V.results(optPlan, optSecs, x), optSecs, recs))
        .concat([V.splitNotes(V.coreCoverage(optPlan, optSecs).map(m => m.result), optSecs, recs)]);
      return V.waitingDismissals(optPlan, optSecs, recs, splits, t).map(d => d.id);
    };
    assert.deepStrictEqual([waitingIn([record], optTerms[0]), waitingIn([old], optTerms[0]), waitingIn([c1rec], optTerms[0])], [[], [], []],
      'a dismissal that applies, a note\'s before and a C1 dismissal that applies are in use' + tag);
    assert.deepStrictEqual([waitingIn([old, older2], optTerms[0]), waitingIn([old, older2], optTerms[1])], [['d-1'], []],
      'of two with one name, the one that is not the before waits, in its own quarter' + tag);
    assert.deepStrictEqual(waitingIn([null, gone, c1gone, wiGone, anthGone, both], optTerms[0]), ['d-5', 'd-6', 'd-9'],
      'a dismissal of a note not shown waits; one of another quarter or of another sheet only does not' + tag);
    assert.deepStrictEqual([waitingIn([gone, c1gone, wiGone], optTerms[1]), waitingIn([gone, c1gone, wiGone], optTerms[2])], [['d-6', 'd-7'], ['d-6']],
      'a C1 dismissal, with its year as its quarter, waits in every quarter' + tag);
    assert.deepStrictEqual(plain(V.waitingDismissals(optPlan, optSecs, undefined, undefined, optTerms[0])), [], 'no records, none');
    // A P3 note of an hour where only ANTH cards meet: ARCHY's list leaves it out, but its dismissal (made when an ARCHY
    // card met in that hour too) still applies on ANTH's page, so it does not wait. One of an hour with no note does.
    const busy = [0, 1, 2, 3, 4, 5, 6].map(i => mk('ANTH', '2027-28', 'AU', 310 + i, MWF, 690, 740, { instructor: 'Instructor ' + 'EFGHIJK'[i] }));
    const busySecs = optSecs.concat(busy), busyPlan = Object.assign({}, optPlan, { sections: busySecs });
    assert.deepStrictEqual([E.scheduleChecks(busySecs.filter(c => c.quarter === 'AU' && c.tab === '2027-28'), busyPlan.settings).some(r => r.key === 'P3|AU 2027|Mon 11:30'),
      V.results(busyPlan, busySecs, optTerms[0]).some(r => r.rule === 'P3')], [true, false], 'the Mon 11:30 hour has a P3 note, which names no ARCHY card' + tag);
    const p3rec = { id: 'd-10', at: record.at, when: '2026-12-17', who: 'owner@uw.edu', sheets: 'ANTH, ARCHY', year: '2027-28', quarter: 'AU 2027', rule: 'P3',
      note: 'P3|AU 2027|Mon 11:30', courses: 'ANTH 310, ARCHY 300', reason: 'Rooms are free then', fingerprint: '' };
    const p3free = Object.assign({}, p3rec, { id: 'd-11', note: 'P3|AU 2027|Tue 11:30' });
    const busySplits = recs => optTerms.map(x => V.splitNotes(V.results(busyPlan, busySecs, x), busySecs, recs))
      .concat([V.splitNotes(V.coreCoverage(busyPlan, busySecs).map(m => m.result), busySecs, recs)]);
    assert.deepStrictEqual(V.waitingDismissals(busyPlan, busySecs, [p3rec, p3free], busySplits([p3rec, p3free]), optTerms[0]).map(d => d.id), ['d-11'],
      'a P3 dismissal another sheet\'s note uses does not wait; one no note uses does' + tag);
    // On the page.
    const g7 = runGrid(strip, r => r.ok(withNotes(owner, [gone], optPlan)));
    const det7 = () => g7.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed');
    const endIn = root => btnIn(root, /^End that dismissal$/);
    assert.deepStrictEqual([g7.el('panelBody').all().filter(e => e.tagName === 'li').map(li => li.className), det7().children[0].textContent, det7().getAttribute('open')],
      [['must', 'think'], 'Dismissed (1)', null], 'the note stays open, and the Dismissed list, closed, has the waiting dismissal' + tag);
    const item7 = det7().children[1];
    assert.deepStrictEqual(item7.children.map(e => e.textContent),
      ['Dismissed earlier \u00b7 Option courses at the same time', 'ARCHY 300 & ARCHY 999', 'Dismissed by ed@uw.edu on 2026-12-17: Different students take them',
        'It was made for the courses as they were then, and they have changed since. If they return to how they were, it applies again.', 'End that dismissal'],
      'its rule, courses, who, when and why, when it applies, and End that dismissal' + tag);
    endIn(det7())[0].click();
    assert.deepStrictEqual([g7.runner.backReqs.map(x => x.request), g7.el('note').textContent, btnIn(det7(), /^Ending\u2026$/).map(b => b.disabled)],
      [[{ id: 'd-5' }], 'Ending the earlier dismissal\u2026', [true]], 'End sends its id and waits' + tag);
    g7.runner.backReqs[0].fail(new Error('Exceeded maximum execution time'));
    assert.deepStrictEqual([g7.el('note').textContent, endIn(det7()).map(b => b.disabled), g7.doc.activeElement === endIn(det7())[0]],
      ['The server refused or failed, so the earlier dismissal was not ended: Exceeded maximum execution time', [false], true], 'a failure keeps it, with the focus on its button' + tag);
    endIn(det7())[0].click();
    g7.runner.backReqs[1].ok({ ok: false, message: 'Another change is being saved. Try again in a moment.', id: '' });
    assert.deepStrictEqual([g7.el('note').textContent, g7.doc.activeElement === endIn(det7())[0]], ['Another change is being saved. Try again in a moment.', true], 'so does a refusal' + tag);
    endIn(det7())[0].click();
    g7.runner.backReqs[2].ok({ ok: true, message: 'Brought back the note for ARCHY 300 & ARCHY 999.', id: 'd-5' });
    assert.deepStrictEqual([g7.el('note').textContent, det7(), g7.doc.activeElement === g7.el('panelHead'), g7.el('status').textContent],
      ['Ended the earlier dismissal of the note for ARCHY 300 & ARCHY 999. It does not apply again if the courses return to how they were.', undefined, true,
        'Autumn 2027: 1 to fix, 1 to look at, 1 waiting for a time.'], 'ended: the list goes, and the panel\'s heading takes the focus' + tag);
    assert.strictEqual(g7.el('panelHead').tabIndex, -1, 'the heading can take the focus from the page, not by Tab' + tag);
    // A C1 dismissal waits in every quarter, with its own sentence; with one left, the list keeps the focus.
    const g8 = runGrid(strip, r => r.ok(withNotes(owner, [gone, c1gone], optPlan)));
    const det8 = () => g8.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed');
    assert.strictEqual(det8().children[0].textContent, 'Dismissed (2)', 'two waiting' + tag);
    const c1item = det8().children.find(e => /Dismissed earlier \u00b7 /.test(e.textContent) && /Not needed/.test(e.textContent));
    assert(c1item && c1item.children[1].textContent === 'BIO A 999' && c1item.textContent.indexOf('Its note is not showing now. If the note returns, this dismissal applies to it again.') > -1,
      'the C1 one names its course as the sheets write it, and says when it applies' + tag);
    endIn(det8())[0].click();
    g8.runner.backReqs[0].ok({ ok: true, message: 'Brought back.', id: 'd-5' });
    assert.deepStrictEqual([det8().children[0].textContent, g8.doc.activeElement === det8().children[0]], ['Dismissed (1)', true], 'one left: the list keeps the focus' + tag);
    g8.el('quarters').children.filter(b => b.tagName)[1].click();
    assert.strictEqual(det8().children[0].textContent, 'Dismissed (1)', 'and the C1 one shows in Winter too' + tag);
    endIn(det8())[0].click();
    g8.runner.backReqs[1].ok({ ok: true, message: 'Brought back.', id: 'd-6' });
    assert.deepStrictEqual([g8.runner.backReqs[1].request, g8.el('note').textContent, det8()],
      [{ id: 'd-6' }, 'Ended the earlier dismissal of the note for BIO A 999. It does not apply again if the note returns.', undefined], 'a C1 one ended' + tag);
    // A C1 dismissal that applies is listed once, as dismissed, and not also as waiting.
    const g10 = runGrid(strip, r => r.ok(withNotes(owner, [c1rec], optPlan)));
    const det10 = g10.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed');
    assert.deepStrictEqual([det10.children[0].textContent, /Dismissed earlier/.test(det10.textContent)], ['Dismissed (1)', false], 'a C1 dismissal that applies is not waiting' + tag);
    // A dismissal of another sheet's note only, or of another quarter, is not listed.
    const g9 = runGrid(strip, r => r.ok(withNotes(owner, [anthGone, wiGone], optPlan)));
    assert.strictEqual(g9.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed'), undefined, 'none in Autumn' + tag);
    // On the page too, the P3 dismissal that ANTH's note uses is not listed on ARCHY's.
    const g12 = runGrid(strip, r => r.ok(withNotes(owner, [p3rec], busyPlan)));
    assert.strictEqual(g12.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed'), undefined, 'no P3 dismissal waits' + tag);
    // How a dismissal comes to wait: its courses move apart. ARCHY 300 leaves the hour it shares with ARCHY 482, so the
    // O2 note goes and its dismissal waits, with End; Undo brings the note back, dismissed again, with Bring back.
    const g11 = runGrid(strip, r => r.ok(withNotes(owner, [record], optPlan)));
    const det11 = () => g11.el('panelBody').all().find(e => e.tagName === 'details' && e.className === 'dismissed');
    const state11 = () => [/Dismissed \u00b7 Option courses at the same time/.test(det11().textContent), /Dismissed earlier/.test(det11().textContent),
      btnIn(det11(), /^Bring back$/).length, endIn(det11()).length];
    assert.deepStrictEqual(state11(), [true, false, 1, 0], 'at first the note is dismissed' + tag);
    g11.boxes(a3.id)[0].click();
    g11.cell(0, 780).click();
    assert.strictEqual(g11.el('note').textContent, 'Moved ARCHY 300 A to M/W 1:00 PM to 2:20 PM.', 'ARCHY 300 moves' + tag);
    assert.deepStrictEqual(state11(), [false, true, 0, 1], 'its courses apart, the dismissal waits, with End' + tag);
    g11.el('undo').click();
    assert.deepStrictEqual(state11(), [true, false, 1, 0], 'Undo: the note is back, and the dismissal applies again' + tag);
    // A viewer, and an editor of ANTH only, see the list but cannot dismiss or bring back an ARCHY note.
    for (const who of [{ email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false }, { email: 'anth@uw.edu', isScriptUser: false, sheets: ['ANTH'], editor: true }]) {
      const gv = runGrid(strip, r => r.ok(withNotes(who, [record], optPlan)));
      const box = gv.el('panelBody').all().find(e => e.tagName === 'details');
      assert(box && /^Dismissed \(1\)/.test(box.textContent), who.email + ' sees the Dismissed list' + tag);
      assert.strictEqual(btnIn(gv.el('panelBody'), /^(Dismiss|Bring back)$/).length, 0, who.email + ' has no Dismiss or Bring back');
      const gw = runGrid(strip, r => r.ok(withNotes(who, [], optPlan)));
      const li = gw.el('panelBody').all().find(e => e.tagName === 'li' && e.className === 'think');
      assert(li && btnIn(li, /^Dismiss$/).length === 0, who.email + ': no Dismiss under the note' + tag);
      const gb = runGrid(strip, r => r.ok(withNotes(who, [old], optPlan)));
      const lb = gb.el('panelBody').all().find(e => e.tagName === 'li' && e.className === 'think');
      assert(lb && /Dismissed before by ed@uw\.edu/.test(lb.textContent) && btnIn(lb, /^(Dismiss|End that dismissal)$/).length === 0, who.email + ': the before line, without buttons' + tag);
      const gg = runGrid(strip, r => r.ok(withNotes(who, [gone], optPlan)));
      const gbox = gg.el('panelBody').all().find(e => e.tagName === 'details');
      assert(gbox && /Dismissed earlier/.test(gbox.textContent) && endIn(gbox).length === 0, who.email + ': a waiting dismissal, without End' + tag);
    }
    const ga = runGrid(strip, r => r.ok(withNotes({ email: 'anth@uw.edu', isScriptUser: false, sheets: ['ANTH'], editor: true }, [both], optPlan)));
    assert.strictEqual(endIn(ga.el('panelBody').all().find(e => e.tagName === 'details')).length, 1, 'an editor of ANTH may end a waiting dismissal that names an ANTH course' + tag);
    // C1, a note about the whole department: only the account the forecast runs as dismisses it.
    const gc = runGrid(strip, r => r.ok(withNotes(owner, [], optPlan)));
    const coreLine = () => gc.el('panelBody').all().find(e => e.tagName === 'p' && e.className === 'think-text');
    assert(/^BIO A 201, a Core course of the ASCI option/.test(coreLine().textContent), 'the C1 line' + tag);
    const coreBtn = () => btnIn(gc.el('panelBody'), /^Dismiss$/).filter(b => !gc.el('panelBody').all().filter(e => e.tagName === 'li').some(li => li.contains(b)))[0];
    coreBtn().click();
    const crb = gc.el('panelBody').all().find(e => e.id === 'dismissReason');
    crb.value = 'Offered by Biology every other year';
    gc.fire(crb, 'input');
    gc.press(crb, 'Enter');
    assert.deepStrictEqual(gc.runner.noteReqs.map(x => x.request), [{ year: '2027-28', quarter: '2027-28', name: 'C1|2027-28|ASCI|BIOA 201', fingerprint: '', reason: 'Offered by Biology every other year' }],
      'a C1 dismissal: its year, its key and no fingerprint' + tag);
    gc.runner.noteReqs[0].ok({ ok: true, message: 'Dismissed.', record: { id: 'd-2', at: 1797500000000, when: '2026-12-17', who: 'owner@uw.edu', sheets: '', year: '2027-28', quarter: '2027-28',
      rule: 'C1', note: 'C1|2027-28|ASCI|BIOA 201', courses: 'BIOA 201', reason: 'Offered by Biology every other year', fingerprint: '' } });
    assert.strictEqual(coreLine(), undefined, 'the C1 line leaves the options block' + tag);
    assert(gc.el('panelBody').textContent.indexOf('Every Core course of every option is planned') === -1, 'which does not claim every Core course is planned');
    const cbox = gc.el('panelBody').all().find(e => e.tagName === 'details');
    assert(cbox.textContent.indexOf('BIO A 201, a Core course of the ASCI option, is not planned in 2027-28.') > -1 && btnIn(cbox, /^Bring back$/).length === 1, 'it is in the Dismissed list, with Bring back');
    const archyEditor = { email: 'archy@uw.edu', isScriptUser: false, sheets: ['ARCHY'], editor: true };
    const ge = runGrid(strip, r => r.ok(withNotes(archyEditor, [], optPlan)));
    const line = ge.el('panelBody').all().find(e => e.tagName === 'p' && e.className === 'think-text');
    const after = ge.el('panelBody').children[ge.el('panelBody').children.indexOf(line) + 1];
    assert.deepStrictEqual(after && after.textContent, 'Only the account the forecast runs as can dismiss a note about the whole department.', 'an editor is told who can dismiss C1' + tag);
    const gn = runGrid(strip, r => r.ok(withNotes(owner, [], Object.assign({}, optPlan, { settings: Object.assign({}, optPlan.settings, { options: [['ARCHY 300', 'HEB', false, true, false]] }) }))));
    const nc = gn.el('panelBody').all().find(e => e.tagName === 'p' && e.className === 'think-text');
    const outside = btnIn(gn.el('panelBody'), /^Dismiss$/).filter(b => !gn.el('panelBody').all().filter(e => e.tagName === 'li').some(li => li.contains(b)));
    assert.deepStrictEqual([/has no Core courses/.test(nc.textContent), gn.el('panelBody').children.filter(e => e.className !== 'rotation').slice(-1)[0] === nc, outside.length], [true, true, 0], 'a not-checked C1 note has no controls' + tag);
    // "Ready to submit" (PLAN.md, step 6, "Sixth Part"; Ben, 17 and 19 December 2026): the band under the header.
    const withReady = (access, ready, p) => Object.assign(replyFor(access, p), { dismissals: [] }, ready === undefined ? {} : { ready: dropNulls(ready) });
    const rBar = gg => gg.el('readyBar');
    const rParas = gg => rBar(gg).all().filter(e => e.tagName === 'p').map(e => e.textContent);
    const rBtns = gg => btnIn(rBar(gg), /./).map(b => [b.textContent, b.disabled]);
    const rBtn = (gg, re) => btnIn(rBar(gg), re)[0];
    const rItems = gg => rBar(gg).all().filter(e => e.tagName === 'li').map(e => e.textContent);
    const viewerAccess = { email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false };
    const anthAccess = { email: 'anth@uw.edu', isScriptUser: false, sheets: ['ANTH'], editor: true };
    const blocked = 'ARCHY 2027-28 cannot be marked ready yet: 1 to fix in Autumn 2027, 1 waiting for a time in Autumn 2027 and 1 row with a quarter other than AU, WI or SP.';
    const afterMark = ' ARCHY 2027-28 is marked ready to submit, so the change shows under “Changed since marked ready”.';
    // An editor while the year is blocked: the button is disabled and the line beside it says why.
    let gr = runGrid(strip, r => r.ok(withReady(owner)));
    assert.deepStrictEqual([rBar(gr).hidden, rBtns(gr), rParas(gr)], [false, [['Ready to submit', true]], [blocked]], 'blocked: a disabled button and why' + tag);
    assert.deepStrictEqual([rBtn(gr, /^Ready to submit$/).getAttribute('aria-describedby'), rBar(gr).all().find(e => e.id === 'readyWhy').textContent], ['readyWhy', blocked],
      'the button is described by the line' + tag);
    // A viewer, and an editor of another sheet, see nothing while the year is not marked.
    for (const who of [viewerAccess, anthAccess]) assert.strictEqual(rBar(runGrid(strip, r => r.ok(withReady(who)))).hidden, true, who.email + ': no band' + tag);

    // Nothing blocks the year: Ready to submit, a failure, a Dismiss while the mark waits, then the mark.
    const fineSecs = optSecs.filter(c => c.id !== a6.id && c.id !== a8.id).map(c => c.id === a1.id ? Object.assign({}, c, { start: 510, end: 560 }) : c);
    const finePlan = Object.assign({}, optPlan, { sections: fineSecs });
    const nothing = 'Nothing blocks ARCHY 2027-28. Marking it ready records your email and the time, and sends nothing to anyone.';
    gr = runGrid(strip, r => r.ok(withReady(owner, { mark: null, changed: [] }, finePlan)));
    assert.deepStrictEqual([rBtns(gr), rParas(gr), gr.el('status').className], [[['Ready to submit', false]], [nothing], 'status good'], 'nothing blocks: the button' + tag);
    rBtn(gr, /^Ready to submit$/).click();
    assert.deepStrictEqual([gr.runner.readyReqs.map(x => x.request), gr.el('note').textContent, rBtns(gr)],
      [[{ sheet: 'ARCHY', year: '2027-28', again: '' }], 'Marking ARCHY 2027-28 ready to submit… The server reads the planning sheets first, which takes a few seconds.', [['Marking…', true]]],
      'Ready to submit sends the sheet and the year, and waits' + tag);
    const rThink = () => gr.el('panelBody').all().find(e => e.tagName === 'li' && e.className === 'think');
    btnIn(rThink(), /^Dismiss$/)[0].click();
    assert.deepStrictEqual([gr.el('note').textContent, gr.runner.noteReqs], ['Wait for the server to answer about the Ready mark, then try again.', undefined], 'notes wait for the mark' + tag);
    gr.runner.readyReqs[0].fail(new Error('Exceeded maximum execution time'));
    assert.deepStrictEqual([gr.el('note').textContent, rBtns(gr), gr.doc.activeElement === rBtn(gr, /^Ready to submit$/)],
      ['The server refused or failed, so ARCHY 2027-28 was not marked ready: Exceeded maximum execution time', [['Ready to submit', false]], true], 'a failure: the button again, with the focus' + tag);
    rBtn(gr, /^Ready to submit$/).click();
    const m1 = { id: 'm-1', at: 1797600000000, when: '2026-12-19', who: 'owner@uw.edu', sheet: 'ARCHY', year: '2027-28' };
    const marked = 'Marked ARCHY 2027-28 ready to submit. Everyone who opens the planner sees the mark, with your email.';
    gr.runner.readyReqs[1].ok({ ok: true, message: marked, mark: m1 });
    assert.deepStrictEqual([rParas(gr), rBtns(gr), gr.el('note').textContent, gr.doc.activeElement === rBtn(gr, /^Not ready$/)],
      [['Marked ready to submit by owner@uw.edu on 2026-12-19.'], [['Not ready', false]], marked, true], 'marked: who and when, and Not ready, with the focus; no Mark ready again' + tag);
    // A move saved after the mark: the save line says so, the course is listed, and Mark ready again appears.
    gr.boxes(a1.id)[0].click();
    gr.cell(0, 630).click();
    const moveMsg = 'Saved to the ARCHY planning sheet: ARCHY 205 A now meets M/W/F 10:30 AM to 11:20 AM.';
    gr.runner.moves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: moveMsg, rows: [{ days: MWF, start: 630, end: 680 }] }));
    assert.deepStrictEqual([gr.el('saveState').textContent, rItems(gr), rBtns(gr)],
      [moveMsg + afterMark, ['AU 2027 ARCHY 205 A: changed by owner@uw.edu'], [['Mark ready again', false], ['Not ready', false]]], 'a move saved after the mark' + tag);
    const rDet = () => rBar(gr).all().find(e => e.tagName === 'details');
    assert.deepStrictEqual([rDet().children[0].textContent, rDet().getAttribute('open')], ['Changed since marked ready (1)', ''], 'the list, open' + tag);
    // Undo puts the course back where the mark had it: nothing is listed, and the save line says nothing of the mark.
    gr.el('undo').click();
    gr.runner.moves[1].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: MWF, start: 510, end: 560 }] }));
    assert.deepStrictEqual([gr.el('saveState').textContent, rItems(gr), rBtns(gr)], ['Saved.', [], [['Not ready', false]]], 'back as marked: no list' + tag);
    gr.el('redo').click();
    gr.runner.moves[2].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Saved.', rows: [{ days: MWF, start: 630, end: 680 }] }));
    // The list's open state lasts through a redraw.
    rDet().open = false;
    gr.fire(rDet(), 'toggle');
    gr.el('quarters').children[1].click();
    assert.deepStrictEqual([rDet().getAttribute('open'), (gr.runner.moves || []).length], [null, 3], 'closed stays closed through a redraw' + tag);
    gr.el('quarters').children[0].click();
    rDet().open = true;
    gr.fire(rDet(), 'toggle');
    // Mark ready again: refused, then done.
    rBtn(gr, /^Mark ready again$/).click();
    assert.deepStrictEqual([gr.runner.readyReqs[2].request, gr.el('note').textContent, rBtns(gr)],
      [{ sheet: 'ARCHY', year: '2027-28', again: 'm-1' }, 'Marking ARCHY 2027-28 ready again… The server reads the planning sheets first, which takes a few seconds.', [['Marking…', true], ['Not ready', true]]],
      'Mark ready again sends the mark\'s id' + tag);
    const moved = 'The Ready mark of ARCHY 2027-28 has changed since the page read it, so nothing was saved.';
    gr.runner.readyReqs[2].ok({ ok: false, message: moved, mark: null });
    assert.deepStrictEqual([gr.el('note').textContent, rItems(gr).length, gr.doc.activeElement === rBtn(gr, /^Mark ready again$/)], [moved, 1, true], 'a refusal keeps the mark and the list' + tag);
    assert.strictEqual(gr.el('saveState').textContent, 'Saved.' + afterMark, 'before: the save line names the list' + tag);
    rBtn(gr, /^Mark ready again$/).click();
    gr.runner.readyReqs[3].ok({ ok: true, message: 'Marked ARCHY 2027-28 ready again, with its rows as they are now.', mark: Object.assign({}, m1, { id: 'm-2' }) });
    assert.deepStrictEqual([rParas(gr), rItems(gr), rBtns(gr), gr.doc.activeElement === rBtn(gr, /^Not ready$/), gr.el('saveState').textContent],
      [['Marked ready to submit by owner@uw.edu on 2026-12-19.'], [], [['Not ready', false]], true, ''], 'marked again: the list starts over, and the save line no longer names it' + tag);
    // Not ready: refused, then done; the focus goes back to Ready to submit.
    rBtn(gr, /^Not ready$/).click();
    assert.deepStrictEqual([gr.runner.endReqs.map(x => x.request), gr.el('note').textContent, rBtns(gr)], [[{ id: 'm-2' }], 'Taking the Ready mark away…', [['Taking the mark away…', true]]],
      'Not ready sends the mark\'s id' + tag);
    gr.runner.endReqs[0].ok({ ok: false, message: 'Another change is being saved. Try again in a moment.', id: '' });
    assert.deepStrictEqual([rBtns(gr), gr.doc.activeElement === rBtn(gr, /^Not ready$/)], [[['Not ready', false]], true], 'a refusal: Not ready again, with the focus' + tag);
    rBtn(gr, /^Not ready$/).click();
    gr.runner.endReqs[1].ok({ ok: true, message: 'ARCHY 2027-28 is no longer marked ready.', id: 'm-2' });
    assert.deepStrictEqual([rParas(gr), rBtns(gr), gr.el('note').textContent, gr.doc.activeElement === rBtn(gr, /^Ready to submit$/)],
      [[nothing], [['Ready to submit', false]], 'ARCHY 2027-28 is no longer marked ready.', true], 'not marked: Ready to submit, with the focus' + tag);
    // Someone else marked it first: their mark, and no list, since the page cannot tell what changed since.
    rBtn(gr, /^Ready to submit$/).click();
    gr.runner.readyReqs[4].ok({ ok: true, already: true, message: 'ARCHY 2027-28 was marked ready already, by ed@uw.edu on 2026-12-19.', mark: Object.assign({}, m1, { id: 'm-3', who: 'ed@uw.edu' }) });
    assert.deepStrictEqual(rParas(gr), ['Marked ready to submit by ed@uw.edu on 2026-12-19.', 'Reload the page to see whether any course changed since it was marked.'], 'marked already' + tag);
    // Changes waiting to be saved go first.
    gr.boxes(a1.id)[0].click();
    gr.cell(0, 690).click();
    rBtn(gr, /^Not ready$/).click();
    assert.deepStrictEqual([gr.el('note').textContent, gr.runner.endReqs.length], ['Wait until the changes are saved to the planning sheet, then try again.', 2], 'no Not ready while a move waits' + tag);

    // Ready to submit waits for changes still to be saved.
    const gw3 = runGrid(strip, r => r.ok(withReady(owner, undefined, finePlan)));
    gw3.boxes(a1.id)[0].click();
    gw3.cell(0, 630).click();
    btnIn(gw3.el('readyBar'), /^Ready to submit$/)[0].click();
    assert.deepStrictEqual([gw3.el('note').textContent, gw3.runner.readyReqs], ['Wait until the changes are saved to the planning sheet, then try again.', undefined], 'no mark while a move waits' + tag);

    // Marked, with courses changed: a viewer and an editor of ANTH see the mark and the list, without buttons.
    const mEd = { id: 'm-9', at: 1797500000000, when: '2026-12-18', who: 'ed@uw.edu', sheet: 'ARCHY', year: '2027-28' };
    const serverList = [{ name: 'AU 2027 ARCHY 269 A', kind: 'changed', who: [] }, { name: 'AU 2027 ARCHY 300 A', kind: 'changed', who: ['ed@uw.edu'] }];
    for (const who of [viewerAccess, anthAccess]) {
      const gv2 = runGrid(strip, r => r.ok(withReady(who, { mark: mEd, changed: serverList })));
      assert.deepStrictEqual([rBar(gv2).hidden, rParas(gv2), rBtns(gv2), rItems(gv2)], [false, ['Marked ready to submit by ed@uw.edu on 2026-12-18.'], [],
        ['AU 2027 ARCHY 269 A: changed in the sheet', 'AU 2027 ARCHY 300 A: changed by ed@uw.edu']], who.email + ' sees the mark and the list' + tag);
    }
    // An editor while the year is blocked: Mark ready again is disabled, and a line says why.
    gr = runGrid(strip, r => r.ok(withReady(owner, { mark: mEd, changed: serverList })));
    const blockedAgain = 'It cannot be marked ready again yet: 1 to fix in Autumn 2027, 1 waiting for a time in Autumn 2027 and 1 row with a quarter other than AU, WI or SP.';
    assert.deepStrictEqual([rBtns(gr), rParas(gr), rBtn(gr, /^Mark ready again$/).getAttribute('aria-describedby')],
      [[['Mark ready again', true], ['Not ready', false]], ['Marked ready to submit by ed@uw.edu on 2026-12-18.', blockedAgain], 'readyAgainWhy'], 'blocked: Mark ready again disabled, and why' + tag);
    // A saved field of a course the sheet changed: changed in the sheet and by this person.
    gr.boxes(a2.id)[0].click();
    gr.el('panelBody').all().find(e => e.tagName === 'input' && e.id === 'field-tas').value = '2';
    gr.buttons('panelBody', /^Save to the planning sheet$/)[0].click();
    gr.runner.ok({ ok: true, conflict: false, message: 'Saved to the ARCHY planning sheet: ARCHY 269 A now has 2 TAs.', row: { tas: '2', readers: '', sheetRow: [] } });
    assert.deepStrictEqual([gr.el('note').textContent, rItems(gr)], ['Saved to the ARCHY planning sheet: ARCHY 269 A now has 2 TAs.' + afterMark,
      ['AU 2027 ARCHY 269 A: changed in the sheet and by owner@uw.edu', 'AU 2027 ARCHY 300 A: changed by ed@uw.edu']], 'a saved field' + tag);
    // A save that finds the row changed in the sheet: the change is not this person's.
    gr.key('Escape');
    gr.boxes(a4.id)[0].click();
    gr.el('panelBody').all().find(e => e.tagName === 'input' && e.id === 'field-tas').value = '2';
    gr.buttons('panelBody', /^Save to the planning sheet$/)[0].click();
    gr.runner.ok({ ok: false, conflict: true, sameCourse: true, message: 'The planning sheet changed since the page read it, so nothing was saved.', row: { tas: '3', readers: '', sheetRow: [] } });
    assert.deepStrictEqual([gr.el('note').textContent, rItems(gr)[2]], ['The planning sheet changed since the page read it, so nothing was saved.', 'AU 2027 ARCHY 482 A: changed in the sheet'],
      'a change found by a conflict is listed as made in the sheet, and the refusal says nothing of the mark' + tag);
    // A removed course.
    gr.key('Escape');
    gr.boxes(a10.id)[0].click();
    gr.buttons('panelBody', /^Remove from the plan$/)[0].click();
    const removedMsg = 'Removed from the ARCHY planning sheet: ARCHY 410 A, row ' + a10.row + '.';
    gr.runner.rowSaves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: removedMsg, row: null }));
    assert.deepStrictEqual([gr.el('saveState').textContent, rItems(gr)], [removedMsg + afterMark, ['AU 2027 ARCHY 269 A: changed in the sheet and by owner@uw.edu',
      'AU 2027 ARCHY 300 A: changed by ed@uw.edu', 'AU 2027 ARCHY 410 A: removed by owner@uw.edu', 'AU 2027 ARCHY 482 A: changed in the sheet']], 'a removed course, in order by name' + tag);
    // Not ready while the year is blocked: Ready to submit is disabled, so the line takes the focus.
    rBtn(gr, /^Not ready$/).click();
    gr.runner.endReqs[0].ok({ ok: true, message: 'ARCHY 2027-28 is no longer marked ready.', id: 'm-9' });
    assert.deepStrictEqual([rBtns(gr), gr.doc.activeElement === rBar(gr).all().find(e => e.id === 'readyWhy'), gr.el('saveState').textContent], [[['Ready to submit', true]], true, ''],
      'the focus goes to the line, and the save line no longer says the year is marked' + tag);
    // A mark whose copy cannot be read, and a Planner notes tab that cannot be read.
    gr = runGrid(strip, r => r.ok(withReady(owner, { mark: mEd, changed: [], broken: true }, finePlan)));
    assert.deepStrictEqual([rParas(gr), rBtns(gr)], [['Marked ready to submit by ed@uw.edu on 2026-12-18.', 'The copy of the rows kept with the mark cannot be read, so the planner cannot tell what changed since.'],
      [['Mark ready again', false], ['Not ready', false]]], 'a copy that cannot be read: Mark ready again' + tag);
    const unread = 'Whether ARCHY 2027-28 is marked ready could not be read. The script owner can see why in the script’s executions log.';
    for (const who of [owner, viewerAccess]) {
      const ge2 = runGrid(strip, r => r.ok(withReady(who, { mark: null, changed: [], error: unread })));
      assert.deepStrictEqual([rBar(ge2).hidden, rParas(ge2), rBtns(ge2)], [false, [unread], []], who.email + ': the sentence, and no buttons' + tag);
    }
  }
  // "Changed since marked ready" in the page: the rows as the page read or saved them (readySnapshot), and the server's
  // list with the page's own changes (readyMerge).
  {
    const sp = { focus: 'ARCHY', year: '2027-28' };
    const snap = rows => plain(V.readySnapshot(sp, rows));
    const base = snap([a1, a2, Object.assign({}, a3, { present: false }), n1, secs[9]]);
    assert.deepStrictEqual(Object.keys(base), ['AU 2027 ARCHY 205 A', 'AU 2027 ARCHY 269 A'], 'the focus sheet\'s plan-year rows the planner has not cleared');
    assert.deepStrictEqual(snap([a2, a1]), base, 'in any order');
    assert.deepStrictEqual(snap([Object.assign({}, a1, { days: ['x', '', ' X ', '', 'x'] }), a2]), base, 'an x in any case counts as X');
    const twice = snap([a1, a2, Object.assign({}, a1, { id: 'z', start: 600, end: 650 })]);
    assert.strictEqual(twice['AU 2027 ARCHY 205 A'].length, 2, 'two rows with one name are both kept');
    for (const [k, v] of [['days', ['X', '', '', '', '']], ['start', 600], ['end', 600], ['instructor', 'Someone'], ['tas', '1'], ['readers', '1'], ['enrollment', '30'], ['roomRequest', 'DEN 201']]) {
      assert.deepStrictEqual(plain(V.readyChanges(base, snap([Object.assign({}, a1, { [k]: v }), a2]))), [{ name: 'AU 2027 ARCHY 205 A', kind: 'changed' }], k + ' counts as a change');
    }
    assert.deepStrictEqual(plain(V.readyChanges(base, snap([Object.assign({}, a1, { title: 'Another title', credits: '3', joint: 'x', sheetRow: [] }), a2]))), [], 'other fields are not compared');
    assert.deepStrictEqual(plain(V.readyChanges(base, snap([Object.assign({}, a1, { present: false }), a3]))),
      [{ name: 'AU 2027 ARCHY 205 A', kind: 'removed' }, { name: 'AU 2027 ARCHY 269 A', kind: 'removed' }, { name: 'AU 2027 ARCHY 300 A', kind: 'added' }], 'removed and added');
    const srv = [{ name: 'A', kind: 'changed', who: [] }, { name: 'B', kind: 'added', who: ['x@uw.edu'] }, { name: 'C', kind: 'removed', who: ['x@uw.edu'] },
      { name: 'D', kind: 'changed', who: ['me@uw.edu'] }, { name: 'G', kind: 'changed', who: ['x@uw.edu'] }];
    const loc = [{ name: 'A', kind: 'changed', mine: true }, { name: 'B', kind: 'removed', mine: true }, { name: 'C', kind: 'added', mine: true },
      { name: 'D', kind: 'removed', mine: true }, { name: 'E', kind: 'changed', mine: false }, { name: 'F', kind: 'added', mine: true }, { name: 'G', kind: 'changed', mine: false }];
    const merged = plain(V.readyMerge(srv, loc, 'me@uw.edu'));
    assert.deepStrictEqual(merged, [
      { name: 'A', kind: 'changed', who: ['me@uw.edu'], sheet: true }, { name: 'C', kind: 'changed', who: ['x@uw.edu', 'me@uw.edu'], sheet: false },
      { name: 'D', kind: 'removed', who: ['me@uw.edu'], sheet: false }, { name: 'E', kind: 'changed', who: [], sheet: false },
      { name: 'F', kind: 'added', who: ['me@uw.edu'], sheet: false }, { name: 'G', kind: 'changed', who: ['x@uw.edu'], sheet: true }],
      'merged: added then removed is no change; removed wins; added back is changed; a change not made here is in the sheet');
    assert.deepStrictEqual(merged.map(V.readyItemText), ['A: changed in the sheet and by me@uw.edu', 'C: changed by x@uw.edu and me@uw.edu', 'D: removed by me@uw.edu',
      'E: changed in the sheet', 'F: added by me@uw.edu', 'G: changed in the sheet and by x@uw.edu'], 'as the page writes them');
    assert.deepStrictEqual([plain(V.readyMerge(srv, [], 'me@uw.edu')).map(V.readyItemText)[0], plain(V.readyMerge(undefined, undefined, ''))], ['A: changed in the sheet', []], 'the server\'s list alone');
  }
  const pageHtml = fs.readFileSync(path.join(DIR, 'PlannerPage.html'), 'utf8');
  assert(/<span id="spinner" class="spinner" aria-hidden="true"><\/span>\s*<p id="status" class="status" role="status">Loading the plan&hellip;<\/p>/.test(pageHtml),
    'the spinner sits before the status line, hidden from screen readers, which read the status text');
  assert(/@media \(prefers-reduced-motion: reduce\) \{ \.spinner \{ animation: none; \} \}/.test(pageHtml), 'no turning for people who ask for less motion');
  // Ghost cards on the page (step 7; Ben, 20 December 2026): one more call after the plan; the list beside the tray; the
  // old slot on the grid only while the pointer or the focus is on a ghost; Use this; Undo; a failure; a late answer.
  const ghostRows = [
    { quarter: 'AU', prefix: 'ARCHY', number: '373', section: 'A', days: TTH, start: 780, end: 860 },   // not in the catalog
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: MW, start: 810, end: 920 },
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'C', days: NONE },                       // no time
    { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'B', days: MW, start: 1050, end: 1170 }, // past the grid's end
    { quarter: 'WI', prefix: 'ARCHY', number: '300', section: 'A', days: MW, start: 600, end: 680 },   // Autumn 2027 has it
    { quarter: 'AU', prefix: 'ARCHY', number: '205', section: 'A', days: MWF, start: 540, end: 590 }]; // Autumn 2027 has it
  const ghostAnswer = (req, more) => Object.assign({ year: req.year, focus: req.prefix, tab: '2025-26', note: '', ms: 5, ghosts: ghostRows }, more || {});
  const ghostItems = g => g.el('ghostBox').all().filter(e => e.className === 'ghost');
  const ghostLines = g => ghostItems(g).map(li => li.children.map(c => c.textContent));
  const ghostSlots = g => g.el('grid').all().filter(e => e.className === 'ghost-slot');
  const ghostKids = g => g.el('ghostBox').children.filter(c => c.className !== 'ghost-years');   // all but the Last year switch
  const ghostHead = g => ghostKids(g).map(c => c.textContent).slice(0, 2);
  const auLines = [
    ['ARCHY 317 A', 'Archaeology of Food', 'M/W 1:30 PM to 3:20 PM in AU 2025', 'Use this'],
    ['ARCHY 317 B', 'Archaeology of Food', 'M/W 5:30 PM to 7:30 PM in AU 2025', 'Use this'],
    ['ARCHY 317 C', 'Archaeology of Food', 'No time in 2025-26', 'Use this'],
    ['ARCHY 373 A', 'T/Th 1:00 PM to 2:20 PM in AU 2025', 'ARCHY 373 is not on the forecast\u2019s catalog list (the Ref_GenEd tab), so the planner cannot add it.']];
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner)));
    assert.deepStrictEqual(g.runner.ghostReqs.map(x => x.request), [{ prefix: 'ARCHY', year: '2027-28' }], 'one ghost call, after the plan, for its sheet and year' + tag);
    assert.deepStrictEqual(g.el('ghostBox').children, [], 'no list until it answers' + tag);
    const before = ['status', 'quarters', 'meterTable', 'panelBody', 'trayList', 'saveState'].map(id => g.el(id).textContent);
    const gridKids = g.el('grid').all();
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    assert.deepStrictEqual(ghostHead(g), ['From 2025-26 (4)', 'ARCHY courses of 2025-26 that Autumn 2027 does not have. Pointing at one shows its old time on the grid.'], 'the list\'s heading' + tag);
    assert.deepStrictEqual(ghostLines(g), auLines, 'Autumn\'s ghosts, by number and section, with Use this for an editor' + tag);
    assert.deepStrictEqual(['status', 'quarters', 'meterTable', 'panelBody', 'trayList', 'saveState'].map(id => g.el(id).textContent), before,
      'the ghosts change no count, note, meter, tray or save line' + tag);
    assert(g.el('grid').all().length === gridKids.length && g.el('grid').all().every((e, i) => e === gridKids[i]), 'the grid is not drawn again' + tag);
    const use = ghostItems(g).map(li => li.children.find(c => c.tagName === 'button'));
    assert.deepStrictEqual([use[0].getAttribute('aria-label'), use[2].getAttribute('aria-label'), use[3]],
      ['Use ARCHY 317 A: add ARCHY 317 to Autumn 2027 and pick it up, with its AU 2025 days and length', 'Use ARCHY 317 C: add ARCHY 317 to Autumn 2027 and pick it up, with no time yet', undefined],
      'what each Use this does, in its name' + tag);
    // The old slot: on M and W, dashed, in the layer in front of the cards, while the pointer is on the ghost.
    const cols = g.el('grid').children.filter(e => e.className === 'day-col');
    assert(cols.every(col => { const l = col.children[col.children.length - 1]; return l.className === 'ghost-layer' && l.getAttribute('aria-hidden') === 'true' && l.children.length === 0; }),
      'an empty layer last in each day, hidden from screen readers' + tag);
    g.fire(ghostItems(g)[0], 'mouseenter');
    assert.deepStrictEqual(ghostSlots(g).map(e => [cols.findIndex(c => c.all().includes(e)), e.style.top, e.style.height, e.style.left, e.style.right, e.getAttribute('data-ghost'), e.textContent]),
      [[0, '660px', '220px', '10px', '0px', 'ghost|ARCHY|2025-26|1', 'ARCHY 317 A, AU 2025'], [2, '660px', '220px', '10px', '0px', 'ghost|ARCHY|2025-26|1', 'ARCHY 317 A, AU 2025']],
      'ARCHY 317 A\'s old slot, M/W 1:30 PM, on the grid' + tag);
    g.fire(ghostItems(g)[0], 'mouseleave');
    assert.strictEqual(ghostSlots(g).length, 0, 'gone when the pointer leaves' + tag);
    g.fire(ghostItems(g)[1], 'mouseenter');
    assert.deepStrictEqual(ghostSlots(g).map(e => [e.style.top, e.style.height]), [['1140px', '60px'], ['1140px', '60px']], 'cut at the grid\'s end, 6:00 PM' + tag);
    g.fire(ghostItems(g)[2], 'mouseenter');
    assert.strictEqual(ghostSlots(g).length, 2, 'a ghost with no time draws nothing, and the last one stays until the pointer leaves it' + tag);
    g.fire(use[2], 'focus');
    assert.strictEqual(ghostSlots(g).length, 2, 'nor does the focus on its Use this' + tag);
    g.fire(use[2], 'blur');
    g.fire(ghostItems(g)[1], 'mouseleave');
    g.fire(use[0], 'focus');
    assert.strictEqual(ghostSlots(g).length, 2, 'the focus on Use this shows the slot' + tag);
    g.fire(use[0], 'blur');
    assert.strictEqual(ghostSlots(g).length, 0, 'and leaving it takes the slot away' + tag);
    g.fire(ghostItems(g)[0], 'mouseenter');
    g.fire(use[1], 'focus');
    assert.deepStrictEqual(ghostSlots(g).map(e => e.getAttribute('data-ghost')), ['ghost|ARCHY|2025-26|3', 'ghost|ARCHY|2025-26|3'], 'the focus on another ghost shows its slot only' + tag);
    g.fire(use[1], 'blur');
    g.fire(ghostItems(g)[0], 'mouseleave');
    g.fire(ghostItems(g)[3], 'mouseenter');
    assert.strictEqual(ghostSlots(g).length, 2, 'a ghost not in the catalog shows its slot too' + tag);
    g.fire(ghostItems(g)[3], 'mouseleave');
    // Use this: a new card, picked up, with the ghost's days and length. All three ARCHY 317 ghosts then leave the list.
    use[0].click();
    const made = 'new|ARCHY|2027-28|1';
    assert.strictEqual(g.el('note').textContent, 'Added ARCHY 317 A to Autumn 2027, with the days and length it had in AU 2025 (M/W 1:30 PM to 3:20 PM).', 'Use this says what it did' + tag);
    assert.strictEqual(g.doc.activeElement && g.doc.activeElement.getAttribute('data-id'), made, 'the new card has the focus' + tag);
    assert.deepStrictEqual(g.runner.rowSaves.map(s => s.request), [{ kind: 'add', sheet: 'ARCHY', tab: '2027-28', quarter: 'AU', number: '317', section: 'A', days: MW, start: 'TBD', end: '' }],
      'its row is added at once, with the M/W days and TBD for its start, as New course does' + tag);
    assert.strictEqual(g.buttons('panelBody', /starts?$/).filter(b => b.getAttribute('aria-pressed') === 'true')[0].textContent.split(' \u00b7 ')[0], 'M/W', 'M/W is the chosen days' + tag);
    assert(g.cell(0, 810) && g.cell(2, 810), 'the old slot is among its slots' + tag);
    assert.deepStrictEqual(ghostHead(g)[0], 'From 2025-26 (1)', 'ARCHY 317 in the plan now: its three ghosts are gone' + tag);
    assert.deepStrictEqual(ghostLines(g), [auLines[3]], 'ARCHY 373 is left' + tag);
    assert.strictEqual(ghostSlots(g).length, 0, 'no slot left on the grid' + tag);
    g.el('undo').click();
    assert.deepStrictEqual(ghostLines(g), auLines, 'Undo brings them back' + tag);
    // A ghost with no time: a card with no time, as New course makes for a course never planned with one.
    ghostItems(g)[2].children.find(c => c.tagName === 'button').click();
    assert.strictEqual(g.el('note').textContent, 'Added ARCHY 317 A to Autumn 2027. It had no time in 2025-26: choose how it meets.', 'Use this on a ghost with no time' + tag);
    assert(g.el('trayList').all().some(e => e.getAttribute('data-id') === 'new|ARCHY|2027-28|2'), 'it waits in the tray' + tag);
    g.el('undo').click();
    // Winter: ARCHY 300, which 2027-28 has in Autumn. The 2025-26 rows have no Spring course.
    g.el('quarters').children[1].click();
    assert.deepStrictEqual([ghostHead(g)[0], ghostLines(g)], ['From 2025-26 (1)', [['ARCHY 300 A', 'M/W 10:00 AM to 11:20 AM in WI 2026', '2027-28 has it in Autumn 2027.',
      'ARCHY 300 is not on the forecast\u2019s catalog list (the Ref_GenEd tab), so the planner cannot add it.']]], 'Winter names the quarter that has the course' + tag);
    g.el('quarters').children[2].click();
    assert.deepStrictEqual(ghostHead(g), ['From 2025-26 (0)', '2025-26 has no ARCHY courses in this quarter.'], 'Spring has none' + tag);
  }
  // A viewer sees the list and the slots, and no Use this.
  {
    const g = runGrid(false, r => r.ok(replyFor({ email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false })));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    assert.deepStrictEqual(ghostLines(g), auLines.map(l => l.slice(0, l[0] === 'ARCHY 373 A' ? 2 : 3)), 'a viewer: no Use this, and no catalog sentence');
    g.fire(ghostItems(g)[0], 'mouseenter');
    assert.strictEqual(ghostSlots(g).length, 2, 'a viewer sees the old slot');
  }
  // An answer that comes while a card is picked up: the list is drawn, and the card and its slots stay as they were.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.boxes(a1.id)[0].click();
    const cellsBefore = g.cells();
    assert(cellsBefore.length > 0, 'a card is picked up');
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    assert.deepStrictEqual([ghostLines(g).length, g.cells().every((c, i) => c === cellsBefore[i]) && g.cells().length === cellsBefore.length], [4, true], 'the list, and the same slots');
    g.key('Escape');
    assert.deepStrictEqual([g.cells().length, ghostLines(g).length], [0, 4], 'put down: the list stays');
  }
  // Use this, then a tap on the old slot: the row is added, then the move goes to it, M/W 1:30 PM to 3:20 PM.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    ghostItems(g)[0].children.find(c => c.tagName === 'button').click();
    assert.deepStrictEqual([g.cell(0, 810).className, g.cell(2, 810).className], ['cell lit', 'cell lit'], 'the old slot is lit on M and W');
    g.cell(0, 810).click();
    assert.strictEqual(g.el('note').textContent, 'Moved ARCHY 317 A to M/W 1:30 PM to 3:20 PM.', 'placed in its old slot');
    assert.strictEqual((g.runner.moves || []).length, 0, 'the move waits for the add');
    g.runner.rowSaves[0].ok(dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message: 'Added.', row: { row: 60, days: MW, start: null, end: null } }));
    const mv = g.runner.moves[0].request.rows[0];
    assert.deepStrictEqual([mv.row, mv.days, mv.start, mv.end, mv.expect], [60, MW, 810, 920, { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: MW, start: '', end: '' }],
      'then the move goes to the new row, with the old days and times');
  }
  // Use all (step 7; Ben, 21 December 2026): one step, one save of the rows, Undo and Redo as one save each.
  const useAllButton = g => g.el('ghostBox').children.find(c => c.tagName === 'button');
  const okRow = (message, row) => dropNulls({ ok: true, conflict: false, sameCourse: true, stale: false, busy: false, message, row });
  const addOk = (n, days, start, end) => okRow('Added.', { row: n, days, start, end });
  const add317 = (section, days, start, end) => ({ kind: 'add', quarter: 'AU', number: '317', section, days, start, end });
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    assert.deepStrictEqual(ghostKids(g).slice(2, 4).map(c => c.textContent), ['Use all adds 3 of these, each at its old time where the planner can put it, else in the tray. It leaves out courses that 2027-28 has in a quarter 2025-26 did not. Undo takes back everything it adds.',
      'Use all (3)'], 'Use all, after the list\'s heading, counts the three ARCHY 317 ghosts; ARCHY 373 is not in the catalog');
    assert.strictEqual(useAllButton(g).getAttribute('aria-label'), 'Use all: add 3 courses from 2025-26 to Autumn 2027, each at its old time where the planner can put it, else in the tray', 'what it does, in its name');
    g.boxes(a1.id)[0].click();
    assert(g.cells().length > 0, 'a card is picked up');
    useAllButton(g).click();
    assert.strictEqual(g.el('note').textContent, 'Added 3 courses from 2025-26 to Autumn 2027: 2 in their 2025-26 days and times; 1 in the tray with no time, as in 2025-26 (ARCHY 317 C). Undo takes them all back.',
      'the note says where each went');
    assert.deepStrictEqual([g.doc.activeElement === g.el('undo'), g.el('undo').getAttribute('aria-label'), g.cells().length], [true, 'Undo: add the courses of 2025-26 to Autumn 2027 (Use all)', 0],
      'the card picked up is put down, and none is picked up; the focus is on Undo, which names the step');
    assert.deepStrictEqual([g.boxes('new|ARCHY|2027-28|1').length, g.boxes('new|ARCHY|2027-28|2').length, g.el('trayList').all().some(e => e.getAttribute('data-id') === 'new|ARCHY|2027-28|3')], [2, 2, true],
      'ARCHY 317 A on M and W at 1:30 PM, ARCHY 317 B on M and W at 5:30 PM, ARCHY 317 C in the tray');
    assert.deepStrictEqual([ghostHead(g)[0], ghostLines(g), useAllButton(g)], ['From 2025-26 (1)', [auLines[3]], undefined], 'only ARCHY 373 is left, and no Use all');
    assert.deepStrictEqual([g.runner.rowSaves, g.runner.rowsSaves.map(s => s.request)], [undefined, [{ sheet: 'ARCHY', tab: '2027-28', changes: [add317('A', MW, 810, 920), add317('B', MW, 1050, 1170), add317('C', NONE, 'TBD', '')] }]],
      'one save of the three rows, each with its days and times, TBD for a start not known');
    assert.strictEqual(g.el('saveState').textContent, 'Saving to the planning sheet\u2026', 'saving');
    g.runner.rowsSaves[0].ok({ answers: [addOk(60, MW, 810, 920), addOk(61, MW, 1050, 1170), addOk(62, NONE, null, null)] });
    assert.deepStrictEqual([g.el('saveState').textContent, g.runner.rowsSaves.length, g.runner.rowSaves, g.runner.moves], ['Saved to the 2027-28 tab of the ARCHY planning sheet: 3 courses added (rows 60, 61, 62).', 1, undefined, undefined],
      'saved: the rows, and nothing more to save');
    // A save of ARCHY 317 A's TAs reaches the copy Undo keeps, so Redo brings the card back with it.
    const tasField = () => g.el('panelBody').all().filter(e => e.tagName === 'input' && e.id === 'field-tas')[0];
    g.boxes('new|ARCHY|2027-28|1')[0].click();
    tasField().value = '3';
    g.buttons('panelBody', /^Save to the planning sheet$/)[0].click();
    assert.deepStrictEqual([g.runner.saves.length, g.runner.saves[0].row], [1, 60], 'the TAs saved to row 60');
    g.runner.ok({ ok: true, conflict: false, message: 'Saved to the ARCHY planning sheet: ARCHY 317 A now has 3 TAs.', row: { tas: '3', sheetRow: [['# TAs', '3']] } });
    g.key('Escape');
    // Undo from Winter: the plan shows Autumn again, where the step was.
    g.el('quarters').children[1].click();
    g.el('undo').click();
    assert(g.el('status').textContent.startsWith('Autumn 2027'), 'Undo shows Autumn 2027: ' + g.el('status').textContent);
    assert.deepStrictEqual([g.el('note').textContent, g.boxes('new|ARCHY|2027-28|1').length, ghostLines(g), useAllButton(g).textContent],
      ['Undid: add the courses of 2025-26 to Autumn 2027 (Use all).', 0, auLines, 'Use all (3)'], 'one Undo takes all three back; the ghosts return');
    const was = w => ({ quarter: 'AU', prefix: 'ARCHY', number: '317', section: w[0], days: w[1], start: w[2], end: w[3] });
    assert.deepStrictEqual(g.runner.rowsSaves[1].request, { sheet: 'ARCHY', tab: '2027-28', changes: [
      { kind: 'clear', row: 60, expect: was(['A', MW, 810, 920]) }, { kind: 'clear', row: 61, expect: was(['B', MW, 1050, 1170]) }, { kind: 'clear', row: 62, expect: was(['C', NONE, '', '']) }] },
      'one save clears the three rows');
    g.runner.rowsSaves[1].ok({ answers: [60, 61, 62].map(n => okRow('Removed.', { row: n, days: NONE, start: null, end: null })) });
    assert.strictEqual(g.el('saveState').textContent, 'Saved to the 2027-28 tab of the ARCHY planning sheet: 3 courses removed (rows 60, 61, 62).', 'cleared');
    g.el('redo').click();
    assert.strictEqual(g.doc.activeElement && g.doc.activeElement.getAttribute('data-id'), 'new|ARCHY|2027-28|1', 'after Redo the focus is on the first card');
    assert.deepStrictEqual([g.boxes('new|ARCHY|2027-28|1').length, g.runner.rowsSaves[2].request.changes], [2, [60, 61, 62].map((n, i) => ({ kind: 'restore', row: n, expect: { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'ABC'[i] } }))],
      'one Redo puts them back, in one save');
    g.runner.rowsSaves[2].ok({ answers: [addOk(60, MW, 810, 920), addOk(61, MW, 1050, 1170), addOk(62, NONE, null, null)] });
    assert.deepStrictEqual([g.el('saveState').textContent, g.runner.rowsSaves.length, g.runner.moves], ['Saved to the 2027-28 tab of the ARCHY planning sheet: 3 courses put back (rows 60, 61, 62).', 3, undefined], 'put back');
    g.boxes('new|ARCHY|2027-28|1')[0].click();
    assert.strictEqual(tasField().value, '3', 'Redo brings ARCHY 317 A back with its saved TAs');
  }
  // A refusal in the middle: the card refused leaves the plan and Undo; the rows before it stay; the rest go next.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    useAllButton(g).click();
    const refused = 'The 2027-28 tab of the ARCHY planning sheet already has AU ARCHY 317 B, so the planner did not add it again. Nothing was saved. Reload the page to see it.';
    g.runner.rowsSaves[0].ok({ answers: [addOk(60, MW, 810, 920), dropNulls({ ok: false, conflict: false, sameCourse: false, stale: false, busy: false, message: refused, row: null })] });
    assert.deepStrictEqual([g.el('note').textContent, g.boxes('new|ARCHY|2027-28|2').length, g.el('saveState').textContent],
      [refused + ' ARCHY 317 B is not in the plan. Undo and Redo no longer include its changes.', 0, 'Saving to the planning sheet\u2026'], 'ARCHY 317 B is out; the save line says the next save is on its way');
    assert.deepStrictEqual(g.runner.rowSaves.map(s => s.request), [Object.assign({ sheet: 'ARCHY', tab: '2027-28' }, add317('C', NONE, 'TBD', ''))], 'ARCHY 317 C, the one left, goes alone');
    g.runner.rowSaves[0].ok(addOk(61, NONE, null, null));
    g.el('undo').click();
    assert.deepStrictEqual([g.el('undo').disabled, g.runner.rowsSaves[1].request.changes.map(c => [c.kind, c.row, c.expect.section])], [true, [['clear', 60, 'A'], ['clear', 61, 'C']]],
      'Undo takes back the two left, in one save');
  }
  // Undo before the answer: the rows are saved, then cleared in the next save. A tray card's reason is in the note.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner, uaPlan)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request, { ghosts: [uaOld.ghosts[0], uaOld.ghosts[1]] }));
    useAllButton(g).click();
    assert.strictEqual(g.el('note').textContent, 'Added 2 courses from 2025-26 to Autumn 2027: 1 in its 2025-26 days and times; 1 in the tray, since the planner could not put it at its old time (ARCHY 320 A). Undo takes them all back.',
      'one placed, one in the tray (P1: 50 minutes at 9:00 AM)');
    g.el('undo').click();
    g.runner.rowsSaves[0].ok({ answers: [addOk(60, MW, 810, 920), addOk(61, MWF, null, null)] });
    assert.deepStrictEqual([g.el('saveState').textContent, g.runner.rowsSaves[1].request.changes.map(c => [c.kind, c.row, c.expect.number])],
      ['Saving to the planning sheet\u2026', [['clear', 60, '317'], ['clear', 61, '320']]], 'the answer is taken, and the two rows are cleared next');
    g.runner.rowsSaves[1].ok({ answers: [60, 61].map(n => okRow('Removed.', { row: n, days: NONE, start: null, end: null })) });
    assert.strictEqual(g.el('saveState').textContent, 'Saved to the 2027-28 tab of the ARCHY planning sheet: 2 courses removed (rows 60, 61).', 'cleared');
  }
  // A busy lock: tried again after 3 s; a failure, or no answer, stops the saving.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    useAllButton(g).click();
    g.runner.rowsSaves[0].ok({ answers: [dropNulls({ ok: false, conflict: false, sameCourse: false, stale: false, busy: true, message: 'Another change is being saved. Try again in a moment.', row: null })] });
    assert.deepStrictEqual([g.runner.rowsSaves.length, g.boxes('new|ARCHY|2027-28|1').length], [1, 2], 'busy: the cards stay, and nothing is sent yet');
    g.flush();
    assert.deepStrictEqual([g.runner.rowsSaves.length, g.runner.rowsSaves[1].request], [2, g.runner.rowsSaves[0].request], 'then the same save again');
    g.runner.rowsSaves[1].fail(new Error('Authorization is required.'));
    assert.strictEqual(g.el('note').textContent, 'The server refused or failed, so the planner cannot tell whether the change was saved: Authorization is required. Reload the page to see the planning sheet.', 'a failure');
    for (const answer of [null, {}, { answers: [] }]) {
      const h = runGrid(false, r => r.ok(replyFor(owner)));
      h.runner.ghostReqs[0].ok(ghostAnswer(h.runner.ghostReqs[0].request));
      useAllButton(h).click();
      h.runner.rowsSaves[0].ok(answer);
      assert.deepStrictEqual([h.el('note').textContent, h.el('saveState').textContent], ['No answer came back from the server, so the planner cannot tell whether the change was saved. Reload the page to see the planning sheet.',
        'Changes are not being saved: reload the page.'], 'no answers: ' + JSON.stringify(answer));
    }
  }
  // A viewer has no Use all; nor has Winter, whose ghost the plan year has in Autumn.
  {
    const g = runGrid(false, r => r.ok(replyFor({ email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false })));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    assert.deepStrictEqual([useAllButton(g), ghostKids(g).length], [undefined, 3], 'a viewer: heading, sentence and list only');
    const h = runGrid(false, r => r.ok(replyFor(owner, uaPlan)));
    h.runner.ghostReqs[0].ok(ghostAnswer(h.runner.ghostReqs[0].request, { ghosts: [{ quarter: 'WI', prefix: 'ARCHY', number: '205', section: 'B', days: MW, start: 600, end: 680 }] }));
    h.el('quarters').children[1].click();
    assert.deepStrictEqual([ghostHead(h)[0], useAllButton(h)], ['From 2025-26 (0)', undefined], 'Winter 2028 has ARCHY 205: no ghost, no Use all');
  }
  // The count and the press agree (Ben, 23 December 2026). 2027-28 has ARCHY 205 in Autumn and Winter. When 2025-26 had it
  // only in Spring, it has moved, and Spring's Use all leaves it out; when 2025-26 had it in all three, Use all adds it.
  [[['SP'], ['317']], [['AU', 'WI', 'SP'], ['205', '317']]].forEach(([had, want]) => {
    const g = runGrid(false, r => r.ok(replyFor(owner, uaPlan)));
    const row = (quarter, number) => ({ quarter, prefix: 'ARCHY', number, section: 'A', days: NONE });
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request, { ghosts: had.map(q => row(q, '205')).concat([row('SP', '317')]) }));
    g.el('quarters').children[2].click();
    assert.deepStrictEqual([ghostHead(g)[0], useAllButton(g).textContent], ['From 2025-26 (2)', 'Use all (' + want.length + ')'], 'ARCHY 205 in 2025-26 in ' + had.join(', ') + ': the count');
    useAllButton(g).click();
    const sent = want.length === 1 ? g.runner.rowSaves.map(s => s.request.number) : g.runner.rowsSaves[0].request.changes.map(c => c.number);
    assert.deepStrictEqual(sent, want, 'and the rows the press adds');
  });
  // At most 40 rows a save: 41 courses go as 40, then one.
  {
    const many = Array.from({ length: 41 }, (x, i) => 600 + i);
    const mPlan = Object.assign({}, plan, { settings: Object.assign({}, plan.settings, { genEdRows: plan.settings.genEdRows.concat(many.map(n => ['ARCHY ' + n, '', '', '', 'Course ' + n])) }) });
    const g = runGrid(false, r => r.ok(replyFor(owner, mPlan)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request, { ghosts: many.map(n => ({ quarter: 'AU', prefix: 'ARCHY', number: String(n), section: 'A', days: NONE })) }));
    assert.strictEqual(useAllButton(g).textContent, 'Use all (41)', '41 ghosts');
    useAllButton(g).click();
    assert.deepStrictEqual([g.runner.rowsSaves.length, g.runner.rowsSaves[0].request.changes.length, g.runner.rowsSaves[0].request.changes[39].number], [1, 40, '639'], 'the first 40');
    g.runner.rowsSaves[0].ok({ answers: many.slice(0, 40).map((n, i) => addOk(60 + i, NONE, null, null)) });
    assert.deepStrictEqual(g.runner.rowSaves.map(s => [s.request.kind, s.request.number]), [['add', '640']], 'then the 41st, alone');
  }
  // Beside a strip: the old slot stops where the strip starts, as the cards do.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner, tPlan)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    g.fire(ghostItems(g)[0], 'mouseenter');
    assert.deepStrictEqual(ghostSlots(g).map(e => [e.textContent, e.style.left, e.style.right]), [['ARCHY 317 A, AU 2025', '10px', '64px'], ['ARCHY 317 A, AU 2025', '10px', '64px']],
      'ARCHY 317 A\'s old slot on M/W ends at the 64 px strip');
  }
  // After a save fails, Use this adds nothing and the note asks for a reload again.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    g.boxes(a1.id)[0].click();
    g.cell(2, 630).click();
    g.runner.moves[0].fail(new Error('Authorization is required.'));
    const stale = g.el('note').textContent;
    g.el('note').textContent = '';
    ghostItems(g)[0].children.find(c => c.tagName === 'button').click();
    assert.deepStrictEqual([g.el('note').textContent, ghostLines(g).length, g.el('grid').className, g.boxes('new|ARCHY|2027-28|1').length,
      g.el('trayList').all().some(e => e.getAttribute('data-id') === 'new|ARCHY|2027-28|1')], [stale, 4, 'grid', 0, false], 'a stale page: no card, and the reload note');
  }
  // An answer for a plan the page has since replaced is left out; the newer plan's answer is drawn.
  {
    let showPlan = null;
    const g = runGrid(false, r => { showPlan = r.ok; r.ok(replyFor(owner)); });
    showPlan(replyFor(owner));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request, { note: 'The first plan\'s answer.' }));
    assert.deepStrictEqual([g.runner.ghostReqs.length, g.el('ghostBox').children], [2, []], 'the first plan\'s answer is not drawn');
    g.runner.ghostReqs[1].ok(ghostAnswer(g.runner.ghostReqs[1].request));
    assert.strictEqual(ghostLines(g).length, 4, 'the second plan\'s answer is');
    g.fire(ghostItems(g)[0], 'mouseenter');
    g.runner.ghostReqs[1].ok(ghostAnswer(g.runner.ghostReqs[1].request));
    assert.deepStrictEqual([ghostLines(g).length, ghostSlots(g).length], [4, 0], 'a list drawn again takes away the slot its old item showed');
  }
  // No list: every old course already in the plan, a failure, a plain note from the server, or an answer for another plan.
  {
    const all = runGrid(false, r => r.ok(replyFor(owner)));
    all.runner.ghostReqs[0].ok(ghostAnswer(all.runner.ghostReqs[0].request, { ghosts: [ghostRows[5]] }));
    assert.deepStrictEqual(ghostHead(all), ['From 2025-26 (0)', 'Every ARCHY course 2025-26 had in this quarter is in Autumn 2027.'], 'only ARCHY 205, which Autumn 2027 has');
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].fail(new Error('Exception: secret-detail'));
    assert.deepStrictEqual(ghostKids(g).map(c => c.textContent), ['From two years back', 'The plan from two years back could not be read, so there are no ghost cards.'], 'a failure');
    assert(!g.el('ghostBox').textContent.includes('secret-detail') && g.el('status').textContent.startsWith('Autumn 2027'), 'the reason is not shown, and the planner works on');
    const h = runGrid(false, r => r.ok(replyFor(owner)));
    h.runner.ghostReqs[0].ok({ year: '2027-28', focus: 'ARCHY', tab: '2025-26', ghosts: [], note: 'The ARCHY planning sheet has no 2025-26 tab, so there are no ghost cards.', ms: 3 });
    assert.deepStrictEqual(ghostKids(h).map(c => c.textContent), ['From 2025-26 (0)', 'The ARCHY planning sheet has no 2025-26 tab, so there are no ghost cards.'], 'the server\'s note');
    const k = runGrid(false, r => r.ok(replyFor(owner)));
    k.runner.ghostReqs[0].ok(ghostAnswer({ prefix: 'ARCHY', year: '2026-27' }));
    assert.deepStrictEqual(ghostKids(k).map(c => c.textContent)[1], 'The plan from two years back could not be read, so there are no ghost cards.', 'an answer for another year is not shown');
    const m = runGrid(false, r => r.ok(replyFor(owner)));
    m.runner.ghostReqs[0].ok(ghostAnswer({ prefix: 'ANTH', year: '2027-28' }));
    assert.deepStrictEqual(ghostKids(m).map(c => c.textContent)[1], 'The plan from two years back could not be read, so there are no ghost cards.', 'nor one for another sheet');
    const noYear = runGrid(false, r => r.ok(replyFor(owner, Object.assign({}, plan, { year: '' }))));
    assert.strictEqual(noYear.runner.ghostReqs, undefined, 'no plan year: no ghost call');
  }
  // The Last year switch (step 7): 2025-26 or 2026-27, last year read when first asked for, each year's answer kept.
  const yearButtons = g => (g.el('ghostBox').children.find(c => c.className === 'ghost-years') || { children: [] }).children;
  const pressed = g => yearButtons(g).map(b => b.textContent + ' ' + b.getAttribute('aria-pressed'));
  const lastRows = [{ quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'A', days: TTH, start: 600, end: 680 }, { quarter: 'AU', prefix: 'ARCHY', number: '317', section: 'B', days: NONE }];
  const lastAnswer = (req, more) => ghostAnswer(req, Object.assign({ tab: '2026-27', ghosts: lastRows }, more || {}));
  const lastLines = [['ARCHY 317 A', 'Archaeology of Food', 'T/Th 10:00 AM to 11:20 AM in AU 2026', 'Use this'], ['ARCHY 317 B', 'Archaeology of Food', 'No time in 2026-27', 'Use this']];
  for (const strip of [false, true]) {
    const tag = strip ? ' (after comment stripping)' : '';
    const g = runGrid(strip, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    const row = g.el('ghostBox').children[1];
    assert.deepStrictEqual([row.className, row.getAttribute('role'), row.getAttribute('aria-label'), pressed(g)], ['ghost-years', 'group', 'Year the list shows', ['2025-26 true', '2026-27 false']],
      'the switch, under the heading, starts two years back' + tag);
    yearButtons(g)[0].click();
    assert.strictEqual(g.runner.ghostReqs.length, 1, 'the shown year\'s button reads nothing' + tag);
    // Last year, with a card picked up: only the list changes, and the focus stays on the button.
    g.boxes(a1.id)[0].click();
    const cellsBefore = g.cells(), noteBefore = g.el('note').textContent;
    g.fire(ghostItems(g)[0], 'mouseenter');
    yearButtons(g)[1].focus();
    yearButtons(g)[1].click();
    assert.deepStrictEqual(g.runner.ghostReqs.map(x => x.request), [{ prefix: 'ARCHY', year: '2027-28' }, { prefix: 'ARCHY', year: '2027-28', back: 1 }], 'one call for the year before' + tag);
    assert.deepStrictEqual([ghostKids(g).map(c => c.textContent), pressed(g), ghostSlots(g).length], [['From 2026-27', 'Reading the 2026-27 plan\u2026'], ['2025-26 false', '2026-27 true'], 0], 'while it is read' + tag);
    assert.strictEqual(g.doc.activeElement, yearButtons(g)[1], 'the focus is on the same button' + tag);
    g.runner.ghostReqs[1].ok(lastAnswer(g.runner.ghostReqs[1].request));
    assert.deepStrictEqual([ghostHead(g), ghostLines(g), pressed(g)], [['From 2026-27 (2)', 'ARCHY courses of 2026-27 that Autumn 2027 does not have. Pointing at one shows its old time on the grid.'], lastLines, ['2025-26 false', '2026-27 true']],
      'last year\'s ghosts, with their own times and terms' + tag);
    assert.strictEqual(g.doc.activeElement, yearButtons(g)[1], 'and still after the answer' + tag);
    assert(cellsBefore.length > 0 && g.cells().length === cellsBefore.length && g.cells().every((c, i) => c === cellsBefore[i]) && g.el('note').textContent === noteBefore, 'the card stays picked up' + tag);
    // The year stays through a change of quarter, and going back and forth reads nothing more.
    g.key('Escape');
    g.el('quarters').children[1].click();
    assert.deepStrictEqual(ghostHead(g), ['From 2026-27 (0)', '2026-27 has no ARCHY courses in this quarter.'], 'Winter, still last year' + tag);
    g.el('quarters').children[0].click();
    yearButtons(g)[0].click();
    assert.deepStrictEqual([ghostLines(g), pressed(g)], [auLines, ['2025-26 true', '2026-27 false']], 'back to 2025-26' + tag);
    yearButtons(g)[1].click();
    assert.deepStrictEqual([ghostLines(g), g.runner.ghostReqs.length], [lastLines, 2], 'last year again, from the kept answer' + tag);
    // Use all and its Undo take last year's rows.
    assert.strictEqual(useAllButton(g).textContent, 'Use all (2)', 'Use all counts last year\'s' + tag);
    useAllButton(g).click();
    assert.deepStrictEqual(g.runner.rowsSaves[0].request.changes.map(c => [c.number, c.days, c.start, c.end]), [['317', TTH, 600, 680], ['317', NONE, 'TBD', '']], 'and adds them at last year\'s times' + tag);
    assert.strictEqual(g.el('undo').getAttribute('aria-label'), 'Undo: add the courses of 2026-27 to Autumn 2027 (Use all)', 'Undo names the year' + tag);
  }
  // Two years back, read again after a failure: the switch and the focus stay while it is read.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].fail(new Error('Exception: secret-detail'));
    yearButtons(g)[0].focus();
    yearButtons(g)[0].click();
    assert.deepStrictEqual([ghostKids(g).map(c => c.textContent), pressed(g), g.doc.activeElement === yearButtons(g)[0], g.runner.ghostReqs.map(x => x.request.back)],
      [['From 2025-26', 'Reading the 2025-26 plan\u2026'], ['2025-26 true', '2026-27 false'], true, [undefined, undefined]], 'read again');
    g.runner.ghostReqs[1].ok(ghostAnswer(g.runner.ghostReqs[1].request));
    assert.deepStrictEqual(ghostLines(g), auLines, 'and drawn');
  }
  // A new plan while last year is being read: the old answer is dropped, and last year can be asked for again.
  {
    let showPlan = null;
    const g = runGrid(false, r => { showPlan = r.ok; r.ok(replyFor(owner)); });
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    yearButtons(g)[1].click();
    showPlan(replyFor(owner));
    g.runner.ghostReqs[1].ok(lastAnswer(g.runner.ghostReqs[1].request));
    g.runner.ghostReqs[2].ok(ghostAnswer(g.runner.ghostReqs[2].request));
    yearButtons(g)[1].click();
    assert.deepStrictEqual([g.runner.ghostReqs.length, g.runner.ghostReqs[3].request.back], [4, 1], 'the new plan reads last year itself');
  }
  // Use this on last year's list: last year's days and length.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    yearButtons(g)[1].click();
    g.runner.ghostReqs[1].ok(lastAnswer(g.runner.ghostReqs[1].request));
    ghostItems(g)[0].children.find(c => c.tagName === 'button').click();
    assert.deepStrictEqual([g.el('note').textContent, g.runner.rowSaves[0].request.days], ['Added ARCHY 317 A to Autumn 2027, with the days and length it had in AU 2026 (T/Th 10:00 AM to 11:20 AM).', TTH], 'Use this, from last year');
  }
  // An answer for the year no longer shown is kept, not drawn; while a year is being read, it is not asked for twice.
  {
    const g = runGrid(false, r => r.ok(replyFor(owner)));
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    yearButtons(g)[1].click();
    yearButtons(g)[0].click();
    yearButtons(g)[1].click();
    yearButtons(g)[0].click();
    assert.strictEqual(g.runner.ghostReqs.length, 2, 'asked once');
    g.runner.ghostReqs[1].ok(lastAnswer(g.runner.ghostReqs[1].request));
    assert.deepStrictEqual([ghostLines(g), pressed(g)[0]], [auLines, '2025-26 true'], 'a late answer leaves 2025-26 shown');
    yearButtons(g)[1].click();
    assert.deepStrictEqual([ghostLines(g), g.runner.ghostReqs.length], [lastLines, 2], 'and is there when asked for');
  }
  // A failure names the year before, and its button reads again; a viewer has the switch; a new plan starts two years back.
  {
    let showPlan = null;
    const g = runGrid(false, r => { showPlan = r.ok; r.ok(replyFor({ email: 'student@uw.edu', isScriptUser: false, sheets: [], editor: false })); });
    g.runner.ghostReqs[0].ok(ghostAnswer(g.runner.ghostReqs[0].request));
    yearButtons(g)[1].click();
    g.runner.ghostReqs[1].fail(new Error('Exception: secret-detail'));
    assert.deepStrictEqual([ghostKids(g).map(c => c.textContent), pressed(g)], [['From the year before', 'The plan from the year before could not be read, so there are no ghost cards.'], ['2025-26 false', '2026-27 true']], 'a failure');
    yearButtons(g)[1].click();
    assert.deepStrictEqual([g.runner.ghostReqs.length, ghostKids(g)[1].textContent], [3, 'Reading the 2026-27 plan\u2026'], 'pressed again: read again');
    g.runner.ghostReqs[2].ok(lastAnswer(g.runner.ghostReqs[2].request));
    assert.deepStrictEqual(ghostLines(g), lastLines.map(l => l.slice(0, 3)), 'a viewer: last year\'s list, no Use this');
    showPlan(replyFor(owner));
    assert.deepStrictEqual([g.el('ghostBox').children, g.runner.ghostReqs[3].request], [[], { prefix: 'ARCHY', year: '2027-28' }], 'a new plan: nothing until its own answer, two years back');
  }
  // The style rules the test page cannot draw: the slot in front of the cards and slots, taking no taps.
  const zOf = re => Number((html.match(re) || [])[1]);
  assert(zOf(/\.ghost-layer \{[^}]*z-index: (\d+)/) > zOf(/\.cell \{[^}]*z-index: (\d+)/) && zOf(/\.cell \{[^}]*z-index: (\d+)/) > zOf(/\.card \{[^}]*z-index: (\d+)/), 'the ghost layer is in front of the slots and cards');
  assert(/\.ghost-layer \{[^}]*pointer-events: none;/.test(html) && /\.ghost-slot \{[^}]*border: 2px dashed var\(--dark\);/.test(html) && /\.ghost \{[^}]*border: 1px dashed var\(--muted\);/.test(html),
    'the layer takes no taps; the slot and the list item are dashed');
  assert(/<div id="newBox" hidden>[\s\S]*?<\/div>\s*<div id="ghostBox"><\/div>\s*<details id="noMeet">/.test(html), 'the list sits after New course, before No meeting time');
  console.log('Planner grid (PlannerView.gs, PlannerPage.html): ' + cellsChecked + ' cells checked; taps, Undo, Redo, fixes, partners, shapes, New course, option tags and summary, details on hover, by Tab and by a tap for viewers, option and catalog links, dragging and typed times, Remove, Put back, Back to the tray, # TAs and # Readers saved, Instructor, Enrollment and Room Request saved (suggestions, checks, merge after a conflict, rules run again), moves saved, rows removed, put back and added, viewer, 200-level outlines from the other sheets in a strip at the right of each day, the hour-load meter (bars, details and table), ghost cards from two years back (the list, the old slot on point, Use this, Undo, a late answer; Use all: one step, one save of the rows, Undo and Redo, a refusal, busy, 40 a save), dismissed notes, Ready to submit (the band, marks, changes since, again, Not ready): all checks pass');
}

// Course level colours (PLAN.md, "Look and Feel"): CIEDE2000 differences between the five level colours, and between
// each and the must-fix red and think-about-it amber, which mean problems and nothing else, and the grey of the
// hour-load meter (step 7), which means hours and nothing else.
{
  const lab = hex => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    const X = (0.4124564 * c[0] + 0.3575761 * c[1] + 0.1804375 * c[2]) / 0.95047, Y = 0.2126729 * c[0] + 0.7151522 * c[1] + 0.0721750 * c[2];
    const Z = (0.0193339 * c[0] + 0.1191920 * c[1] + 0.9503041 * c[2]) / 1.08883;
    const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  };
  // Sharma, Wu and Dalal (2005), "The CIEDE2000 color-difference formula: implementation notes", Color Research and
  // Application 30(1): 21-30.
  const de00 = ([L1, a1, b1], [L2, a2, b2]) => {
    const rad = Math.PI / 180, deg = 180 / Math.PI, p7 = x => Math.pow(x, 7);
    const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 0.5 * (1 - Math.sqrt(p7(Cb) / (p7(Cb) + p7(25))));
    const a1p = (1 + G) * a1, a2p = (1 + G) * a2, C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    const hue = (b, a) => { if (b === 0 && a === 0) return 0; const x = Math.atan2(b, a) * deg; return x < 0 ? x + 360 : x; };
    const h1p = hue(b1, a1p), h2p = hue(b2, a2p);
    let dhp = 0;
    if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
    const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp / 2 * rad), Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
    let hbp = h1p + h2p;
    if (C1p * C2p !== 0) hbp = Math.abs(h1p - h2p) <= 180 ? hbp / 2 : hbp < 360 ? (hbp + 360) / 2 : (hbp - 360) / 2;
    const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.20 * Math.cos((4 * hbp - 63) * rad);
    const RT = -Math.sin(2 * 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2)) * rad) * 2 * Math.sqrt(p7(Cbp) / (p7(Cbp) + p7(25)));
    const SL = 1 + 0.015 * Math.pow(Lbp - 50, 2) / Math.sqrt(20 + Math.pow(Lbp - 50, 2)), SC = 1 + 0.045 * Cbp, SH = 1 + 0.015 * Cbp * T;
    return Math.sqrt(Math.pow((L2 - L1) / SL, 2) + Math.pow((C2p - C1p) / SC, 2) + Math.pow(dHp / SH, 2) + RT * ((C2p - C1p) / SC) * (dHp / SH));
  };
  // Rows 1, 7, 17, 25 and 34 of the paper's companion test data (ciede2000testdata.txt, linked from
  // https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/).
  [[[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 0, 0], [50, -1, 2], 2.3669], [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644], [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082]]
    .forEach(([p, q, want]) => assert.strictEqual(de00(p, q).toFixed(4), want.toFixed(4), 'CIEDE2000 test pair'));
  const css = fs.readFileSync(path.join(DIR, 'PlannerPage.html'), 'utf8');
  const levels = [100, 200, 300, 400, 500].map(l => [String(l), (css.match(new RegExp('\\.lv' + l + '[^{]*\\{ --lc: (#[0-9A-Fa-f]{6})')) || [])[1]]);
  assert.deepStrictEqual(levels.map(x => x[1]), ['#85754D', '#4B2E83', '#1B365D', '#14535B', '#5F6368'], 'the level colours in PLAN.md');
  const problems = [['red', (css.match(/--must: (#[0-9A-Fa-f]{6})/) || [])[1]], ['amber', (css.match(/--think: (#[0-9A-Fa-f]{6})/) || [])[1]]];
  const meterGrey = ['meter', (css.match(/\.meter-fill \{[^}]*background: (#[0-9A-Fa-f]{6})/) || [])[1]];
  assert.strictEqual(meterGrey[1], '#7E7889', 'the meter grey');
  const pairs = [];
  levels.forEach(([a, x], i) => levels.slice(i + 1).concat(problems, [meterGrey]).forEach(([b, y]) => pairs.push([a + '/' + b, de00(lab(x), lab(y))])));
  problems.forEach(([b, y]) => pairs.push(['meter/' + b, de00(lab(meterGrey[1]), lab(y))]));
  pairs.sort((p, q) => p[1] - q[1]);
  assert(pairs[0][1] >= 10, 'every pair at least 10 apart: ' + pairs[0][0] + ' is ' + pairs[0][1].toFixed(1));
  console.log('Level colours: closest pairs ' + pairs.slice(0, 3).map(p => p[0] + ' ' + p[1].toFixed(1)).join(', ') + ' (CIEDE2000): all checks pass');
}

// Time Schedule history (History.gs; PLAN.md, step 3, second pull request). The pages in fixtures/time-schedule are real
// ones with every name, title and note masked (X, x and 0); headers, section IDs, enrollment and codes are as they were.
{
  const mark = require(path.join(DIR, '..', 'bookmarklet-time-schedule-sections.js'));
  const page = n => fs.readFileSync(path.join(__dirname, 'fixtures', 'time-schedule', n + '.html'), 'utf8');
  const keep = list => plain(list).map(x => ({ curric: x.curric, number: x.number, section: x.section, enrolled: x.enrolled, limit: x.limit }));
  const sizes = {};
  for (const n of ['AUT2019-anthro', 'WIN2025-anthro', 'WIN2025-archeo', 'WIN2025-bioanth']) {
    const mine = plain(S('parseTimeSchedule_')(page(n)));
    assert.deepStrictEqual(mine, keep(mark.parseSections(page(n), n.slice(0, 7))), n + ': the script and the bookmarklet read the same sections');
    sizes[n] = [mine.length, mine.filter(x => /^[A-Z]$/.test(x.section)).length];
  }
  assert.deepStrictEqual(sizes, { 'AUT2019-anthro': [60, 27], 'WIN2025-anthro': [42, 28], 'WIN2025-archeo': [14, 12], 'WIN2025-bioanth': [20, 16] }, 'sections, and lecture sections, on each page');
  const indexHtml = '<a href="anthro.html">Anthropology (ANTH)</a><a href="archeo.html">Archaeology (ARCHY)</a><a href="bioanth.html">Biological\nAnthropology (BIO A)</a><a href="help.html">Help</a><a href="ae.html">Aeronautics &amp; Astronautics (A A)</a>';
  assert.deepStrictEqual(plain(S('parseTimeScheduleIndex_')(indexHtml)), { ANTH: 'anthro.html', ARCHY: 'archeo.html', BIOA: 'bioanth.html', AA: 'ae.html' }, 'the list of departments');

  // Finished quarters, from seven years before the earliest Dashboard year.
  const qs = (years, today) => plain(S('historyQuarters_')(years, today));
  let q = qs(['2026-27', '2027-28'], '2026-12-23');
  assert.deepStrictEqual([q.length, q[0], q[1], q[2], q[q.length - 1]], [21, 'AUT2019', 'WIN2020', 'SPR2020', 'SPR2026'], 'December 2026: Autumn 2019 to Spring 2026');
  assert.deepStrictEqual([['2026-12-31', 'SPR2026'], ['2027-01-01', 'AUT2026'], ['2027-03-31', 'AUT2026'], ['2027-04-01', 'WIN2027'], ['2027-06-30', 'WIN2027'], ['2027-07-01', 'SPR2027']].map(x => qs(['2027-28', '2026-27'], x[0]).pop()),
    ['SPR2026', 'AUT2026', 'AUT2026', 'WIN2027', 'WIN2027', 'SPR2027'], 'a quarter is read from the first of the month after it ends');
  assert.deepStrictEqual([qs([], '2026-12-23'), qs(['TBD'], '2026-12-23')], [[], []], 'no Dashboard year, no quarters');

  // A spreadsheet whose tabs can be written, with the Dashboard's years and the Settings tab's prefixes.
  const ID30 = 'x'.repeat(33);
  const tab = rows => ({
    rows, failNext: false, formats: [],
    getLastRow() { let n = rows.length; while (n && rows[n - 1].every(v => v === '')) n--; return n; },
    getRange(r, c, nr, nc) {
      const me = this;
      return {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] === undefined ? '' : rows[r - 1 + i][c - 1 + j])),
        setValues(v) {
          if (me.failNext) { me.failNext = false; throw new Error('write failed'); }
          assert(v.length === nr && v.every(x => x.length === nc), 'the values fit the range');
          v.forEach((x, i) => { while (rows.length < r + i) rows.push([]); x.forEach((y, j) => { rows[r - 1 + i][c - 1 + j] = y; }); });
          return this;
        },
        setNumberFormat(f) { me.formats.push([c, f]); return this; }, setFontWeight() { return this; },
        clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (rows[r - 1 + i]) rows[r - 1 + i][c - 1 + j] = ''; return this; }
      };
    }
  });
  let tabs, locks, fetched, web;
  const reset = () => {
    tabs = { Dashboard: { getRange: a => ({ getDisplayValue: () => ({ B4: '2026-27', B5: '2027-28', B8: '2026-27' })[a] || '' }) } };
    locks = { taken: 0, free: true };
    fetched = [];
    vm.runInContext('settingsCache_ = null', ctx);
  };
  const settingsRows = [['[Prefixes]', '', ''], ['Prefix', 'Sheet', 'Catalog'], ['ANTH', ID30, ''], ['ARCHY', ID30, ''], ['BIO A', ID30, '']];
  const book = { getSheetByName: n => n === 'Settings' ? { getDataRange: () => ({ getDisplayValues: () => settingsRows }) } : tabs[n] || null, insertSheet: n => (tabs[n] = tab([])) };
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => book, flush: () => {} };
  ctx.LockService = { getScriptLock: () => ({ tryLock: () => { if (locks.free) locks.taken++; return locks.free; }, releaseLock: () => { locks.taken--; } }) };
  ctx.Utilities = Object.assign({}, ctx.Utilities, { formatDate: () => '2026-12-23' });
  const signInPage = '<html><head><title>Shibboleth Authentication Request</title></head><body></body></html>';
  const files = { 'anthro.html': 'WIN2025-anthro', 'archeo.html': 'WIN2025-archeo', 'bioanth.html': 'WIN2025-bioanth' };
  const publicWeb = url => {
    const m = url.match(/^https:\/\/www\.washington\.edu\/students\/timeschd\/((?:AUT|WIN|SPR)(\d{4}))\/([a-z]*\.html)?$/);
    assert(m, 'only Time Schedule pages are fetched: ' + url);
    if (Number(m[2]) > 2025 || m[1] === 'AUT2025') return [200, signInPage];
    return [200, m[3] ? page(files[m[3]]) : indexHtml];
  };
  ctx.UrlFetchApp = { fetch: (url, o) => { assert(o && o.muteHttpExceptions, 'a status is read, not thrown'); fetched.push(url); const [code, text] = web(url); return { getResponseCode: () => code, getContentText: () => text }; } };
  const update = budget => plain(S('updateHistory_')(book, '2026-12-23', budget === undefined ? 1e9 : budget));
  const state = () => plain(S('historyState_')(book, '2026-12-23'));
  const wi25 = () => tabs['Course history'].rows.filter(r => r[0] === 'WIN2025');

  reset(); web = publicWeb;
  let st = state();
  assert.deepStrictEqual([st.total, st.done, st.missing.length, st.missing[0]], [21, 0, 21, { quarter: 'AUT2019', label: 'Autumn 2019', prefixes: ['ANTH', 'ARCHY', 'BIO A'] }], 'nothing read yet, and no tab needed');
  let r = update();
  assert.deepStrictEqual([r.read.length, r.read[0], r.read[17], r.signIn, r.problems, r.more], [18, 'Autumn 2019', 'Spring 2025', ['Autumn 2025', 'Winter 2026', 'Spring 2026'], [], false], '18 public quarters read, 3 behind the sign-in');
  assert.strictEqual(fetched.length, 18 * 4 + 3, 'four pages a public quarter, one for each other');
  assert.strictEqual(locks.taken, 0, 'the lock is released');
  assert.deepStrictEqual(tabs['Course history'].rows[0], ['Quarter', 'Course ID', 'Lecture sections', 'Enrolled', 'Limit'], 'headings');
  assert.deepStrictEqual([wi25().length, wi25().reduce((n, x) => n + x[2], 0)], [25 + 12 + 15, 28 + 12 + 16], 'one row a course; every lecture section counted once');
  // The sums, against the bookmarklet's own sections.
  const sum = (n, k) => mark.parseSections(page(n), 'WIN2025').filter(x => /^[A-Z]$/.test(x.section)).reduce((t, x) => t + x[k], 0);
  assert.deepStrictEqual([3, 4].map(i => wi25().reduce((t, x) => t + x[i], 0)), ['enrolled', 'limit'].map(k => ['WIN2025-anthro', 'WIN2025-archeo', 'WIN2025-bioanth'].reduce((t, n) => t + sum(n, k), 0)), 'students and limits');
  assert(wi25().some(x => /^BIO A \d{3}$/.test(x[1])) && tabs['Course history'].rows.slice(1).every(x => x.length === 5 && /^(ANTH|ARCHY|BIO A) \d{3}$/.test(x[1])), 'course IDs as Ref_GenEd writes them, and five columns only');
  assert.deepStrictEqual(tabs['History reads'].rows.filter(x => x[0] === 'WIN2025'), [['WIN2025', 'ANTH', '2026-12-23', 25], ['WIN2025', 'ARCHY', '2026-12-23', 12], ['WIN2025', 'BIO A', '2026-12-23', 15]], 'what was read, when, and how many courses');
  assert(tabs['History reads'].formats.every(x => x[0] === 3 && x[1] === '@') && tabs['History reads'].formats.length > 0, 'the date read is kept as text');
  assert.deepStrictEqual(tabs['History reads'].rows.slice(1).map(x => x[0]).filter((x, i, a) => a.indexOf(x) === i), qs(['2026-27'], '2025-07-02'), 'in order of time');
  st = state();
  assert.deepStrictEqual([st.done, st.missing.map(m => m.quarter)], [18, ['AUT2025', 'WIN2026', 'SPR2026']], 'three left');
  fetched.length = 0;
  r = update();
  assert.deepStrictEqual([r.read, fetched.length], [[], 3], 'a quarter read once is not read again');

  // The rules take the two tabs as they are.
  const seqOf = () => plain(S('planRules_')().sequenceChecks([{ id: 'r1', label: 'AU', quarter: 'AU', y0: 2026, year: '2026', prefix: 'ANTH', number: '101', joint: '' }],
    { prefixes: ['ANTH', 'ARCHY', 'BIO A'], planYears: [2026], planY0: 2026, genEdRows: [], history: { rows: tabs['Course history'].rows.slice(1), reads: tabs['History reads'].rows.slice(1) } }));
  assert(seqOf().some(x => x.key === 'S4|2026-27|not checked'), 'S4 is not checked while three quarters are missing');

  // From the bookmarklet: only a missing quarter, and only counts.
  asUser('owner@uw.edu', 'owner@uw.edu');
  const send = (quarter, names, more) => plain(S('saveBookmarkletHistory')(Object.assign({ quarter, sections: [].concat(...names.map(n => mark.parseSections(page(n), quarter))) }, more || {})));
  r = send('AUT2025', ['WIN2025-anthro', 'WIN2025-archeo', 'WIN2025-bioanth']);
  assert.deepStrictEqual([r.read, r.problems, r.state.done], [['ANTH', 'ARCHY', 'BIO A'], [], 19], 'Autumn 2025 saved');
  assert.throws(() => send('AUT2025', ['WIN2025-anthro']), /not one the course history still needs/, 'a quarter already saved');
  for (const bad of ['AUT2026', 'SUM2025', '', null, 'constructor']) assert.throws(() => send(bad, []), /not one the course history still needs/, 'not a wanted quarter: ' + bad);
  assert.throws(() => S('saveBookmarkletHistory')(null), /not one the course history/, 'no payload');
  for (const bad of ['x', new Array(5001).fill(null)]) assert.throws(() => S('saveBookmarkletHistory')({ quarter: 'WIN2026', sections: bad }), /no list of sections/, 'no list, or one too long');
  r = send('WIN2026', ['WIN2025-anthro', 'WIN2025-archeo']);
  assert.deepStrictEqual([r.read, r.problems, r.state.missing.map(m => [m.quarter, m.prefixes])], [['ANTH', 'ARCHY'], ['Winter 2026: no BIO A lecture sections were found, so it was not saved.'], [['WIN2026', ['BIO A']], ['SPR2026', ['ANTH', 'ARCHY', 'BIO A']]]],
    'a department with no sections stays missing');
  const one = x => Object.assign({ curric: 'BIO A', number: '201', section: 'A', enrolled: 5, limit: 9 }, x);
  for (const bad of [{ enrolled: null }, { enrolled: '5' }, { limit: -1 }, { limit: 1.5 }, { enrolled: Infinity }]) {
    r = plain(S('saveBookmarkletHistory')({ quarter: 'WIN2026', sections: [one(), one(bad)] }));
    assert.deepStrictEqual([r.read, r.problems], [[], ['Winter 2026: some BIO A sections have no enrollment, so it was not saved.']], 'a bad count: ' + JSON.stringify(bad));
  }
  r = plain(S('saveBookmarkletHistory')({ quarter: 'WIN2026', sections: [one(), one({ section: 'B', enrolled: 7 }), one({ section: 'AA', enrolled: 99 }), one({ curric: 'ANTH' }), one({ number: '=1+1' }), one({ number: '180', enrolled: 0 }), null] }));
  assert.deepStrictEqual([r.read, tabs['Course history'].rows.filter(x => x[0] === 'WIN2026' && /^BIO A/.test(x[1]))], [['BIO A'], [['WIN2026', 'BIO A 180', 1, 0, 9], ['WIN2026', 'BIO A 201', 2, 12, 18]]],
    'lecture sections of the missing department only, added up; quiz sections left out');
  assert(tabs['Course history'].rows.some(x => x[0] === 'WIN2026' && /^ANTH/.test(x[1])), 'the departments saved before stay');
  send('SPR2026', ['WIN2025-anthro', 'WIN2025-archeo', 'WIN2025-bioanth']);
  assert.deepStrictEqual(state().missing, [], 'nothing missing');
  assert(!seqOf().some(x => /not checked/.test(x.key) && /^S[45]/.test(x.key)), 'and S4 and S5 are checked');
  asUser('student@uw.edu', 'owner@uw.edu');

  // Failures: a page that does not load, no departments, a time limit, a busy lock, a failed write, another tab's headings.
  reset(); web = u => /AUT2019\/archeo/.test(u) ? [500, ''] : /WIN2020\/$/.test(u) ? [200, '<a href="anthro.html">Anthropology (ANTH)</a>'] : /SPR2020\/bioanth/.test(u) ? [200, signInPage] : publicWeb(u);
  r = update();
  assert.deepStrictEqual(r.problems, ['Autumn 2019 could not be read (the page answered with status 500)', 'Winter 2020: ARCHY is not on the Time Schedule\u2019s list of departments.', 'Winter 2020: BIO A is not on the Time Schedule\u2019s list of departments.'], 'each named');
  assert.deepStrictEqual([r.read.length, r.signIn[0], state().missing.slice(0, 3).map(m => [m.quarter, m.prefixes.length])], [16, 'Spring 2020', [['AUT2019', 3], ['WIN2020', 2], ['SPR2020', 3]]], 'what loaded is saved; the rest stays missing');
  reset(); web = publicWeb;
  r = update(-1);
  assert.deepStrictEqual([r.more, r.read, fetched.length], [true, [], 0], 'out of time');
  reset(); locks.free = false;
  r = update();
  assert.deepStrictEqual([r.read, r.problems.length, /another change is being saved/.test(r.problems[0]), tabs['Course history']], [[], 18, true, undefined], 'a busy lock writes nothing');
  reset(); tabs['History reads'] = tab([]); tabs['History reads'].failNext = true;
  r = update();
  assert.deepStrictEqual([r.problems, r.read.length, locks.taken], [['Autumn 2019 could not be read (write failed)'], 17, 0], 'a failed write of the reads');
  assert.deepStrictEqual([state().missing[0].quarter, tabs['Course history'].rows.filter(x => x[0] === 'AUT2019').length > 0], ['AUT2019', true], 'its courses are there, and it still counts as missing');
  const n0 = tabs['Course history'].rows.length;
  r = update();
  assert.deepStrictEqual([r.read, tabs['Course history'].rows.length], [['Autumn 2019'], n0], 'read again in place, with no row twice');
  reset(); tabs['Course history'] = tab([['My own notes', '', '', '', '']]);
  r = update();
  assert(r.read.length === 0 && /does not have the headings Quarter, Course ID/.test(r.problems[0]) && tabs['Course history'].rows.length === 1, 'a tab with other headings is left alone');
  // Rows left below a shorter list are cleared.
  reset(); book.insertSheet('Course history'); S('writeHistoryTab_')(book, 'Course history', S('HISTORY_HEADINGS_'), [['WIN2025', 'ANTH 101', 1, 2, 3], ['AUT2024', 'ANTH 101', 1, 2, 3], ['SPR2024', 'ANTH 101', 1, 2, 3]]);
  assert.deepStrictEqual(tabs['Course history'].rows.slice(1).map(x => x[0]), ['SPR2024', 'AUT2024', 'WIN2025'], 'in order of time');
  S('writeHistoryTab_')(book, 'Course history', S('HISTORY_HEADINGS_'), [['WIN2025', 'ANTH 101', 1, 2, 3]]);
  assert.deepStrictEqual([tabs['Course history'].getLastRow(), tabs['Course history'].rows[2]], [2, ['', '', '', '', '']], 'cleared');

  // The monthly update reads them after the catalog; a sign-in quarter is no problem, a failed page is.
  reset(); asUser('owner@uw.edu', 'owner@uw.edu');
  const monthly = `(function(){ const was = updateReferenceTabs_; updateReferenceTabs_ = function() { return []; }; try { runFullUpdate(); return ''; } catch (e) { return e.message; } finally { updateReferenceTabs_ = was; } })()`;
  assert.deepStrictEqual([vm.runInContext(monthly, ctx), state().done], ['', 18], 'the monthly update');
  reset(); web = u => /SPR2025\/$/.test(u) ? [404, ''] : publicWeb(u);
  assert.strictEqual(vm.runInContext(monthly, ctx), 'Monthly update incomplete: Spring 2025 could not be read (the page answered with status 404)', 'a failed page ends the run with an error');
  reset(); web = publicWeb; tabs['History reads'] = tab([['My own notes', '', '', '']]);
  assert(/^Monthly update incomplete: Course history: The History reads tab does not have the headings/.test(vm.runInContext(monthly, ctx)), 'so does a tab that is not ours');

  // Courses taken together (CoEnrollment.gs; PLAN.md, step 3, third pull request). The shares are made up: DawgPath's
  // data are for UW NetID holders only.
  const course = (list, more) => Object.assign({ course_id: 'ANTH 101', concurrent_courses: list }, more || {});
  assert.deepStrictEqual(mark.takenTogether(course({ 'ANTH 215': { percent: 0.123456, title: 'T' }, 'BIOL 180': { percent: 0.01 }, 'ANTH 305': { percent: 0.0099 } })), { 'ANTH 215': 0.123, 'BIOL 180': 0.01 }, 'from 1%, three decimals');
  assert.deepStrictEqual([mark.takenTogether(course(null)), mark.takenTogether(course({}))], [{}, {}], 'null and an empty list alike');
  for (const bad of [null, {}, course({ 'ANTH 215': {} }), course({ 'ANTH 215': null }), course({ 'ANTH 215': { percent: '0.1' } })]) assert.throws(() => mark.takenTogether(bad), /not in the form expected/, 'another form: ' + JSON.stringify(bad));

  reset();
  tabs.Ref_GenEd = tab([['Course ID', 'GenEd', 'W', 'Description', 'Title'], ['ANTH 101', '', '', '', ''], ['ANTH 215', '', '', '', ''], ['BIO A 201', '', '', '', ''], ['ANTH 101', '', '', '', ''], ['ARCHY 205', '', '', '', ''], ['BIOL 180', '', '', '', ''], ['ANTH', '', '', '', '']]);
  tabs.Ref_GenEd.getLastColumn = () => 5;
  { const range = tabs.Ref_GenEd.getRange; tabs.Ref_GenEd.getRange = function(...a) { const g = range.apply(this, a); g.getDisplayValues = g.getValues; return g; }; }
  const coState = () => plain(S('getCoEnrollmentState')()), save = courses => plain(S('saveCoEnrollment')({ courses }));
  const asked = ['ANTH 101', 'ANTH 215', 'BIO A 201', 'ARCHY 205'], co = () => tabs['Co-enrollment'] && tabs['Co-enrollment'].rows;
  assert.deepStrictEqual(coState(), { courses: asked, readOn: '' }, 'our catalog courses, once each; not read yet');
  const full = { 'ANTH 101': { 'BIO A 201': 0.2, 'ANTH 215': 0.05, 'BIOL 180': 0.3, 'ANTH 101': 1, 'ANTH 2XX': 0.4 }, 'ANTH 215': { 'BIOL 180': 0.3 }, 'BIO A 201': {}, 'ARCHY 205': null };
  // Refused, and nothing written.
  for (const bad of [null, {}, { courses: null }, { courses: 'x' }]) assert.throws(() => S('saveCoEnrollment')(bad), /no list of courses/, 'no list: ' + JSON.stringify(bad));
  for (const id of asked) { const part = Object.assign({}, full); delete part[id]; assert.throws(() => save(part), new RegExp('nothing for ' + id), 'an answer without ' + id); }
  assert.throws(() => save(Object.assign({}, full, { 'ANTH 215': 'x' })), /nothing for ANTH 215/, 'not a list of pairs');
  for (const share of ['0.2', 0, -0.1, 1.01, NaN, null]) assert.throws(() => save(Object.assign({}, full, { 'ANTH 215': { 'ANTH 101': share } })), /ANTH 215 with ANTH 101 is not between 0 and 1/, 'a bad share: ' + share);
  assert.throws(() => save({ 'ANTH 101': {}, 'ANTH 215': {}, 'BIO A 201': null, 'ARCHY 205': null }), /no courses taken together/, 'no pair at all');
  locks.free = false; assert.throws(() => save(full), /Another change is being saved/, 'a busy lock'); locks.free = true;
  assert.strictEqual(co(), undefined, 'none of these wrote anything');
  // Saved: a row for each pair of ours, and one for each course without any.
  r = save(full);
  assert.deepStrictEqual([r, locks.taken], [{ listed: 1, state: { courses: asked, readOn: '2026-12-23' } }, 0], 'the reply; the lock is released');
  assert.deepStrictEqual(plain(co()), [['Course ID', 'Taken with', 'Share', 'Read on'], ['ANTH 101', 'ANTH 215', 0.05, '2026-12-23'], ['ANTH 101', 'BIO A 201', 0.2, '2026-12-23'], ['ANTH 215', 'none listed', '', '2026-12-23'], ['BIO A 201', 'none listed', '', '2026-12-23'], ['ARCHY 205', 'not in DawgPath', '', '2026-12-23']],
    'other departments, the course itself and a number that is not three digits are left out');
  assert.deepStrictEqual(tabs['Co-enrollment'].formats, [[4, '@']], 'the date read is kept as text');
  // A new read replaces the one before; a failed one leaves it.
  save({ 'ANTH 101': { 'ANTH 215': 0.07 }, 'ANTH 215': {}, 'BIO A 201': {}, 'ARCHY 205': null });
  assert.deepStrictEqual([tabs['Co-enrollment'].getLastRow(), co()[1][2], co()[5]], [5, 0.07, ['', '', '', '']], 'replaced, and the row left below cleared');
  tabs['Co-enrollment'].failNext = true; assert.throws(() => save(full), /write failed/); assert.deepStrictEqual([co()[1][2], locks.taken], [0.07, 0], 'a failed write');
  tabs['Co-enrollment'] = tab([['My own notes', '', '', '']]);
  assert.throws(() => save(full), /Co-enrollment tab does not have the headings/); assert.strictEqual(co().length, 1, 'a tab with other headings is left alone');
  console.log('Courses taken together (CoEnrollment.gs): the bookmarklet\'s reader, what is asked for, refused and saved: all checks pass');
  asUser('student@uw.edu', 'owner@uw.edu');
  console.log('Time Schedule history (History.gs): the bookmarklet\'s sections on 4 pages, finished quarters, public and sign-in quarters, the store, the rules, the bookmarklet\'s path, failures, the monthly update: all checks pass');
}
