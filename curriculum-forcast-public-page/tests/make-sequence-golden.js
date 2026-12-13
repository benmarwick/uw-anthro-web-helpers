/*
 * Builds tests/fixtures/sequence-golden.json: what Time Schedule Viz's own code says about prerequisites (S1), the
 * rotation calendar (S4) and courses not offered for three years (S5), for the tests of the same rules in Rules.gs.
 *
 *   node curriculum-forcast-public-page/tests/make-sequence-golden.js bookmarklet-time-schedule-viz-generic.js \
 *     curriculum-forcast-public-page/tests/fixtures/catalog-2026-12-13.json \
 *     curriculum-forcast-public-page/tests/fixtures/sequence-golden.json
 *
 * The bookmarklet builds its dashboard from a template literal. This script evaluates that literal (every ${...} as an
 * empty string) to get the dashboard's code as the browser runs it, takes out rotBuild and its helpers, prereqClauses
 * and the "Not offered" block, and runs them on generated offering histories. The histories are random but seeded, so
 * the output is the same on every run. The catalog fixture is the public UW catalog (ANTH, ARCHY, BIO A), read with
 * Scraper.gs's parseCatalogPage_ on 13 December 2026: [Course ID, Gen Ed, W, Description, Title].
 */
'use strict';
const fs = require('fs');
const vm = require('vm');

const [vizPath, catalogPath, outPath] = process.argv.slice(2);
if (!vizPath || !catalogPath || !outPath) { console.error('usage: make-sequence-golden.js <viz bookmarklet> <catalog json> <out json>'); process.exit(2); }

// ---------- The dashboard's code, as the browser runs it ----------

const src = fs.readFileSync(vizPath, 'utf8');
const start = src.indexOf('`<!DOCTYPE html>');
if (start === -1) throw new Error('dashboard template not found');
let end = start + 1;
while (src[end] !== '`' || src[end - 1] === '\\') end++;
const anything = new Proxy({}, { has: () => true, get: (t, k) => (k === Symbol.unscopables ? undefined : '') });
const dashboard = new Function('scope', 'with (scope) { return ' + src.slice(start, end + 1) + '; }')(anything);

/* The text from `from` to the brace that closes the first "{" after it, skipping strings, comments and regexes. */
function block(text, from) {
  let i = text.indexOf('{', from), depth = 0, prev = '';
  const regexBefore = /[(,=:[!&|?{};+\-*%<>~^]|^$/;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      for (i++; text[i] !== ch; i++) if (text[i] === '\\') i++;
    } else if (ch === '/' && text[i + 1] === '/') {
      while (text[i] !== '\n') i++;
    } else if (ch === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) + 1;
    } else if (ch === '/' && regexBefore.test(prev)) {
      let inClass = false;
      for (i++; text[i] !== '/' || inClass; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '[') inClass = true;
        else if (text[i] === ']') inClass = false;
      }
    } else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return text.slice(from, i + 1);
    if (!/\s/.test(ch)) prev = ch;
  }
  throw new Error('unbalanced block from ' + from);
}
function fn(name) {
  const at = dashboard.indexOf('function ' + name + '(');
  if (at === -1) throw new Error(name + ' not found');
  return block(dashboard, at);
}
const prereqAt = dashboard.indexOf('const prereqClauses = function(txt)');
const s5From = dashboard.indexOf('/* 17 in the catalog but not offered');
const s5To = dashboard.indexOf('/* rotation overdue');
if (prereqAt === -1 || s5From === -1 || s5To === -1) throw new Error('prereqClauses or the Not offered block not found');
const oracleCode = [fn('flTime'), fn('rotAY'), fn('rotAYLabel'), fn('rotQuarters'), fn('rotBuild'),
  'var prereqClauses = ' + block(dashboard, dashboard.indexOf('function', prereqAt)) + ';',
  'function notOffered(){ const out = []; ' + dashboard.slice(s5From, s5To) + ' return out; }'].join('\n');

/* A fresh copy of the oracle with the dashboard state it reads. */
function oracle(state) {
  const ctx = vm.createContext(Object.assign({ console }, state));
  vm.runInContext(oracleCode, ctx);
  return ctx;
}

// ---------- Generated histories ----------

let seed = 20261213;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = list => list[Math.floor(rand() * list.length)];

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const OURS = ['ANTH', 'ARCHY', 'BIO A'];
const prefixOf = id => OURS.filter(p => id.indexOf(p + ' ') === 0)[0];
// Time Schedule Viz's catalog list: below 500, no 99s, no Honors.
const catalogList = {};
OURS.forEach(p => { catalogList[p] = []; });
catalog.forEach(r => {
  const p = prefixOf(r[0]), n = r[0].slice(-3);
  if (p && !/^[5678]/.test(n) && !n.endsWith('99') && !/HONORS/i.test(r[4])) catalogList[p].push({ n: n, name: r[4] });
});

const ayQuarters = a => ['AUT' + (a - 1), 'WIN' + a, 'SPR' + a];

/* One case: offerings for some catalog courses (and a few courses not in the catalog) over eight academic years. */
function makeCase(i) {
  const planY0 = 2027, a0 = planY0 + 1, planYears = [planY0 - 1, planY0];
  const offers = {};   // "ANTH 469" -> { quarter: enrolled }
  const courses = [];
  OURS.forEach(p => catalogList[p].forEach(c => { if (rand() < 0.7) courses.push(p + ' ' + c.n); }));
  ['ANTH 298', 'ARCHY 297', 'BIO A 296'].forEach(k => { if (rand() < 0.5) courses.push(k); });
  courses.forEach(k => {
    const o = offers[k] = {};
    const kind = pick(['yearly', 'yearly', 'cycle2', 'cycle3', 'irregular', 'rare', 'stopped', 'none']);
    const phase = Math.floor(rand() * 3);
    for (let a = a0 - 7; a <= a0; a++) {
      const yes = kind === 'yearly' ? rand() < 0.9
        : kind === 'cycle2' ? (a + phase) % 2 === 0
        : kind === 'cycle3' ? (a + phase) % 3 === 0
        : kind === 'irregular' ? rand() < 0.4
        : kind === 'rare' ? rand() < 0.12
        : kind === 'stopped' ? a < a0 - 2 - phase && rand() < 0.8
        : false;
      if (!yes) continue;
      const qs = ayQuarters(a).filter(() => rand() < 0.45);
      (qs.length ? qs : [pick(ayQuarters(a))]).forEach(q => { o[q] = rand() < 0.08 ? 0 : 5 + Math.floor(rand() * 60); });
    }
  });
  // A history read for every prefix and quarter before the plan years, except a few missing ones in some cases.
  const reads = [];
  for (let a = a0 - 7; a < a0 - 1; a++) ayQuarters(a).forEach(q => OURS.forEach(p => {
    if (!(i % 5 === 4 && rand() < 0.06)) reads.push([q, p, '2026-12-13']);
  }));
  return { planY0, a0, planYears, offers, reads };
}

/* The engine's inputs for a case: plan rows for the plan years, history rows and reads for the years before. */
function engineInput(c) {
  const planned = [], rows = [];
  const inPlan = q => c.planYears.indexOf(({ AUT: 1, WIN: 0, SPR: 0 })[q.slice(0, 3)] + Number(q.slice(3)) - 1) !== -1;
  Object.keys(c.offers).forEach(k => Object.keys(c.offers[k]).forEach(q => {
    const enrl = c.offers[k][q];
    if (inPlan(q)) {
      if (enrl > 0) planned.push({ quarter: { AUT: 'AU', WIN: 'WI', SPR: 'SP' }[q.slice(0, 3)], year: Number(q.slice(3)), prefix: prefixOf(k), number: k.slice(-3), joint: '' });
    } else rows.push([q, k, 1, enrl, 60]);
  }));
  // Written compactly; tests/run.js turns them back into rows (see decodeCase there).
  return { planned: planned.map(r => [r.quarter, r.year, r.prefix, r.number].join('|')), rows: rows.map(r => [r[0], r[1], r[3]].join('|')),
    reads: c.reads.map(r => r[0] + '|' + r[1]), planYears: c.planYears, planY0: c.planY0 };
}

/* What the dashboard's own code says for a case. The plan years are given to it as Time Schedule pages, a planned
   course as a lecture section with students, as the Time Schedule would show once the plan is taught. */
function oracleRun(c) {
  const known = {};
  c.reads.forEach(r => { known[r[0] + '|' + r[1]] = true; });
  const inPlan = q => c.planYears.indexOf(({ AUT: 1, WIN: 0, SPR: 0 })[q.slice(0, 3)] + Number(q.slice(3)) - 1) !== -1;
  const rowsFor = (q, p) => {
    if (!inPlan(q) && !known[q + '|' + p]) return null;
    return Object.keys(c.offers).filter(k => prefixOf(k) === p && c.offers[k][q] !== undefined && (!inPlan(q) || c.offers[k][q] > 0))
      .map(k => ({ section: 'A', number: k.slice(-3), name: k, prefix: p, enrl: c.offers[k][q], lim: 60, instructor: 'X' }));
  };
  const cur = 'SPR' + c.a0;
  const quarters = [];
  for (let a = c.a0 - 7; a <= c.a0; a++) ayQuarters(a).forEach(q => quarters.push(q));
  const state = {
    currQuarterId: cur, activePrefixes: OURS.slice(), excludedCourses: [], catalogCache: catalogList,
    flLevelsOff: () => ({}), flQuarterEnded: () => true, flRowsFor: rowsFor,
    flSum: (list, f) => list.reduce((s, d) => s + (f(d) || 0), 0),
    // the Not offered block
    win: quarters.filter(q => q !== cur).map(q => ({ str: q, q: q.slice(0, 3) })),
    rawData: (rowsFor(cur, 'ANTH') || []).concat(rowsFor(cur, 'ARCHY') || [], rowsFor(cur, 'BIO A') || []),
    courseKey: d => d.prefix + ' ' + d.number, levelsOff: {}, courses: {},
    flQLabel: q => q.slice(0, 3) + ' ' + q.slice(3)
  };
  const ctx = oracle(state);
  const R = ctx.rotBuild();
  const rotation = {};
  // [years offered, longest gap of a regular cycle, status, year expected when overdue]
  R.rows.forEach(r => { rotation[r.key] = [r.years.join(','), r.cycle.max, r.status.k, r.status.exp || null]; });
  const notOffered = {};
  // The block reads every prefix's pages, so it is only compared when all of them were read.
  // Each flag's evidence starts "Last offered AUT 2023", or says the course was not offered at all.
  if (R.ready) ctx.notOffered().forEach(r => r.flags.forEach(f => {
    if (f.label !== 'Not offered') return;
    const m = f.ev.match(/^Last offered ([A-Z]{3}) (\d{4})/);
    notOffered[r.key] = m ? m[1] + m[2] : null;
  }));
  return { ready: R.ready, rotation, notOffered };
}

// ---------- Prerequisites ----------

const prereq = oracle({ activePrefixes: OURS.slice(), flPrefixKey: p => p.toUpperCase().replace(/\s+/g, ' ').trim() });
const prerequisites = catalog.filter(r => /Prerequisite:/i.test(r[3])).map(r => {
  const text = r[3].match(/Prerequisite:\s*(.*?)\s*(?:Offered:|$)/i)[1].replace(/\.$/, '');
  return { id: r[0], text, parts: JSON.parse(JSON.stringify(prereq.prereqClauses(text))) };
});

const cases = [];
for (let i = 0; i < 10; i++) {
  const c = makeCase(i);
  cases.push({ input: engineInput(c), expected: oracleRun(c) });
}
fs.writeFileSync(outPath, JSON.stringify({ source: 'bookmarklet-time-schedule-viz-generic.js', prerequisites, cases }) + '\n');
const readyCases = cases.filter(c => c.expected.ready).length;
const over = cases.reduce((n, c) => n + Object.keys(c.expected.rotation).filter(k => c.expected.rotation[k][2] === 'over').length, 0);
const notOff = cases.reduce((n, c) => n + Object.keys(c.expected.notOffered).length, 0);
console.log(prerequisites.length + ' prerequisites; ' + cases.length + ' cases, ' + readyCases + ' with every quarter read; ' + over + ' overdue; ' + notOff + ' not offered');
