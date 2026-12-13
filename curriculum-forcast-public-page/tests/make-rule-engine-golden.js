/* Records what the Conflict Report and Data Check's linked-course and repeat checks produced before the rule engine, on generated plans.
   Rebuild the fixture from the code before the engine (commit 9a510df):
     mkdir -p /tmp/pre-engine && git archive 9a510df curriculum-forcast-public-page | tar -x -C /tmp/pre-engine
     node curriculum-forcast-public-page/tests/make-rule-engine-golden.js /tmp/pre-engine/curriculum-forcast-public-page curriculum-forcast-public-page/tests/fixtures/rule-engine-golden.json
   The second step-2 pull request changes O2 on purpose; its tests filter or rebuild the O2 rows. Inputs use {"$t":[h,m]} for time cells. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const DIR = process.argv[2], OUT = process.argv[3];

// Seeded generator, so the fixture can be made again.
let seed = 20261212;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = a => a[Math.floor(rnd() * a.length)];
const T = (h, m) => ({ $t: [h, m] });

const prefixes = ['ANTH', 'ARCHY', 'BIO A'];
const numbers = { ANTH: [100, 101, 203, 210, 215, 228, 301, 303, 307, 330, 358, 369, 417, 458, 469, 483, 499, 560], ARCHY: [105, 203, 205, 270, 299, 304, 369, 459, 460, 480, 560, 570],
  'BIO A': [201, 203, 210, 350, 370, 455, 459, 482, 488, 559] };
const dayPats = [['X', '', 'X', '', 'X'], ['', 'X', '', 'X', ''], ['X', '', 'X', '', ''], ['X', '', '', '', 'X'], ['', '', 'X', '', 'X'], ['X', '', '', 'X', ''],
  ['X', 'X', '', 'X', ''], ['X', 'Q', 'X', '', 'X'], ['', '', '', 'X', ''], ['X', 'X', 'X', 'X', ''], ['X ', '', 'x', '', ''], ['', '', '', '', ''], ['X', 'X', 'X', 'X', 'X']];
const starts = [[8, 5], [8, 30], [8, 30], [9, 30], [9, 30], [10, 0], [10, 30], [10, 30], [11, 30], [11, 30], [12, 30], [13, 0], [13, 30], [14, 30], [15, 30], [17, 30]];
const lengths = [50, 50, 50, 80, 80, 110, 170, 60, 120, 48];
const seats = [20, 25, 40, 45, 60, 100, 150, 260, 300, '30/15', '', 'TBD'];
const rooms = ['DEN 403', 'Denny 410', 'DEN 256', 'Burke 007', 'SMI 102', 'RAI 230', 'LSB 401', 'DEN 403/SMI 102', 'GA assign', ''];
const course = () => { const p = pick(prefixes); return [p, pick(numbers[p])]; };
const jointText = () => { const [p, n] = course(); return pick(['', '', '', '', p + ' ' + n, 'jointly with ' + p.replace(' ', '') + ' ' + n, 'withered with ' + p + ' ' + n + '/ANTH 469', 'G H 101']); };
const time = (s, len) => { const e = s[0] * 60 + s[1] + len; return [T(s[0], s[1]), T(Math.floor(e / 60), e % 60)]; };

// Conflict Report input: one forAdmin tab per prefix, Admin year 2026-27, layout as ADMIN_HEADINGS_ (A to T).
const quarters = [['AU', '2026'], ['WI', '2027'], ['SP', '2027'], ['AU ', '2026 ']];
const admin = {}, roomMap = {};
prefixes.forEach(p => {
  const rows = [];
  for (let i = 0; i < 70; i++) {
    const [q, y] = i < 30 ? quarters[0] : pick(quarters);
    const n = pick(numbers[p].concat(['2xx', '569/5xx']));
    const sec = pick(['A', 'A', 'B', 'C']);
    const d = i < 30 && rnd() < 0.9 ? ['X', '', 'X', '', 'X'] : pick(dayPats);
    const noTime = rnd() < 0.08;
    const crowd = i < 30 && rnd() < 0.85;
    const [s, e] = noTime ? [pick(['', 'TBD']), ''] : crowd ? time([9, 30], 50) : time(pick(starts), pick(lengths));
    rows.push([1, q, y, p + (rnd() < 0.05 ? ' ' : ''), n, sec, 5, 'T', 'I', jointText(), 1, '', pick(seats), d[0], d[1], d[2], d[3], d[4], s, e]);
    if (rnd() < 0.5) roomMap[[q.trim().toUpperCase(), y.trim(), p, parseInt(n, 10), sec].join('|')] = pick(rooms);
  }
  admin[p] = rows;
});

// Data Check input: tabs 2025-26 to 2027-28 of each planning sheet, layout PLAN_COLS_ (A to T).
const tabs = [];
[2025, 2026, 2027].forEach(y0 => prefixes.forEach(p => {
  const rows = [];
  for (let i = 0; i < 30; i++) {
    const q = pick(['AU', 'WI', 'SP', 'AU', 'SP ']);
    const n = pick(numbers[p].concat(['2xx', '']));
    const d = pick(dayPats);
    const [s, e] = rnd() < 0.1 ? ['TBD', ''] : time(pick(starts), pick(lengths));
    const yr = q.trim() === 'AU' ? y0 : y0 + 1;
    const pre = rnd() < 0.05 ? p.replace(' ', '') : p;
    rows.push({ values: ['', q, yr, pre, n, pick(['A', 'B']), 5, 'Title', 'Inst', jointText(), 1, '', 40, d[0], d[1], d[2], d[3], d[4], s, e],
      rowNum: i + 2, sheet: p, tab: y0 + '-' + String(y0 + 1).slice(-2), url: 'https://example/' + p + '/' + y0 + '#' + (i + 2) });
  }
  tabs.push({ y0, rows });
}));
const exemptRooms = ['DEN 313', 'DEN 403', 'DEN 410', 'BRK', 'RAI 230', 'LSB 401'];

// Run the code in DIR on these inputs.
function run(dir) {
  const ctx = { console };
  vm.createContext(ctx);
  fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort().forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  const revive = x => Array.isArray(x) ? x.map(revive) : x && x.$t ? { getHours: () => x.$t[0], getMinutes: () => x.$t[1] } : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, revive(v)])) : x;
  let out = null;
  const heads = JSON.parse(JSON.stringify(vm.runInContext('ADMIN_HEADINGS_', ctx)));
  const report = { clear() {}, getRange: () => ({ setValues: v => { out = v; }, setValue: v => { out = [[v]]; }, setFontWeight: () => ({ setBackground: () => {} }) }), autoResizeColumns() {} };
  ctx.Session = { getActiveUser: () => ({ getEmail: () => 'o@uw.edu' }), getEffectiveUser: () => ({ getEmail: () => 'o@uw.edu' }) };
  ctx.Logger = { log() {} };
  ctx.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: n => {
    const p = prefixes.find(x => 'forAdmin' + x.replace(/\s+/g, '') === n);
    if (p) return { getDataRange: () => ({ getValues: () => [heads].concat(revive(admin[p])) }) };
    return n === 'Conflict Report' ? report : null;
  } }) };
  ctx.__rooms = roomMap; ctx.__exempt = exemptRooms;
  vm.runInContext('settingsCache_ = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_)); settingsCache_.prefixes = [{prefix:"ANTH"},{prefix:"ARCHY"},{prefix:"BIO A"}]; settingsCache_.exemptRooms = __exempt; planningRooms_ = function() { return __rooms; };', ctx);
  ctx.runScheduleChecks();
  const plain = x => JSON.parse(JSON.stringify(x));
  return { conflictReport: out, partners: plain(ctx.checkPartners_(revive(tabs), prefixes)), repeats: plain(ctx.checkRepeats_(revive(tabs))) };
}
const result = run(DIR);
fs.writeFileSync(OUT, JSON.stringify({ about: 'Inputs and the output of the Conflict Report, checkPartners_ and checkRepeats_ at commit 9a510df, before the rule engine. Made by a seeded generator; time cells are {"$t":[hour, minute]}.',
  input: { prefixes, exemptRooms, admin, rooms: roomMap, tabs }, expected: result }));
const c = {}; result.conflictReport.slice(1).forEach(r => { c[r[0]] = (c[r[0]] || 0) + 1; });
console.log('conflict rows by type', c, 'partners', result.partners.length, 'repeats', result.repeats.length);
