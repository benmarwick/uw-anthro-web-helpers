/* ============================================================
   10-Year UW Time Schedule Prior-TA Scraper (ANTH / ARCHY / BIO A)
   ============================================================
   How to run (takes ~20-40 seconds, uses your logged-in UW session):
   1. Open https://www.washington.edu/students/timeschd/AUT2026/anthro.html
      in Chrome and complete the UW NetID sign-in (opening a 2025/2026 quarter
      directly triggers Shibboleth login; the root index page does not).
   2. Open DevTools Console (Cmd+Option+J), paste this script, and press Enter.
   3. Wait for the progress messages; it downloads:
        timeschd_10yr_anthro_raw.json
        timeschd_10yr_anthro_raw.csv
   4. Move the downloaded JSON or CSV into grad-students/ta-allocation-workflow/data/ and run:
        python3 grad-students/ta-allocation-workflow/scripts/match_prior_ta_history.py \
          --timeschd grad-students/ta-allocation-workflow/data/timeschd_10yr_anthro_raw.json \
          --students <Students.csv exported from Graduate Review System>

   No AI is used. Reuses the tested UW Time Schedule & CEC parser from
   bookmarklet-time-schedule-sections.js.
   ============================================================ */
(async function scrapeTenYearTimeSchedule() {
  'use strict';

  const START_YEAR = 2016; // AUT2016 through current year (~10 academic years)
  const END_YEAR = new Date().getFullYear();
  const QUARTERS_ORDER = ['WIN', 'SPR', 'SUM', 'AUT'];
  const DEPTS = [
    { prefix: 'ANTH', file: 'anthro.html' },
    { prefix: 'ARCHY', file: 'archeo.html' },
    { prefix: 'BIO A', file: 'bioanth.html' }
  ];
  const TS_BASE = 'https://www.washington.edu/students/timeschd/';
  const CEC_BASE = 'https://www.washington.edu/cec/';
  const CONCURRENCY = 4;

  const SUR_PART = '(?:(?:van|von|de|del|della|da|di|du|la|le|lo|der|den|ten|ter|dos|das|op|st\\.?) )+';
  const NAME_RE = new RegExp(
    '(?:' + SUR_PART + ")?(?:[a-z]'[A-Z]|[A-Z])[A-Za-z'\\-]*(?: (?:" +
    SUR_PART + ")?(?:[a-z]'[A-Z]|[A-Z])[A-Za-z'\\-]*)*,[ ]*[A-Za-z][A-Za-z'\\-.]*(?: [A-Za-z][A-Za-z'\\-.]*)*\\.?"
  );

  function stripPronouns(s) {
    return String(s || '')
      .replace(/\s*[\{\(][^}\)]*[\}\)](?=\s*,)/g, '')
      .replace(/\s+(?:she|he|they|ze|xe)[./](?:her|him|them|hers|his|theirs|hir|zir)(?:[./](?:hers|his|theirs))?(?=\s*,)/gi, '');
  }

  function decodeHtml(s) {
    return String(s)
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  function pageText(html) {
    return decodeHtml(
      String(html)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/tr>/gi, '\n')
        .replace(/<\/table>/gi, '\n')
        .replace(/<[^>]*>/g, '')
    );
  }

  function parseSections(html, quarter, fallbackPrefix) {
    const lines = pageText(html).split('\n');
    const out = [];
    let course = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/\s+$/, '');
      const h = line.match(/^([A-Z][A-Z&]*(?: [A-Z&]+)?)\s+(\d{3})\s+(\S.*)$/);
      if (h) {
        course = { curric: h[1].trim(), number: h[2], title: h[3].trim() };
        continue;
      }
      const r = line.match(/^\s*((?:Restr|IS)\s+)*>?\s*(\d{4,5})\s+([A-Z][A-Z0-9]{0,2})\s+(\S+)\s*(.*)$/);
      if (!r || !course) continue;
      const rest = r[5];
      const em = rest.match(/(\d+)\s*\/\s*(\d+)E?/);
      const before = stripPronouns(
        (em ? rest.slice(0, em.index) : rest).replace(/\s+(Open|Closed)\s*$/, '').replace(/\s+$/, '')
      );
      const after = em ? rest.slice(em.index + em[0].length) : '';
      const nm = before.match(NAME_RE);
      let instructors = [];
      let meeting = before.trim();
      if (nm) {
        instructors = before
          .slice(nm.index)
          .trim()
          .split(/\s*\/\s*/)
          .filter(x => NAME_RE.test(x));
        meeting = before.slice(0, nm.index).trim();
      }
      const typeOrCred = r[4];
      const secType = /^\d/.test(typeOrCred) ? 'credit' : typeOrCred;
      const isIndep = /^\s*(?:Restr\s+)?IS\b/.test(line);
      if (isIndep) continue; // Independent study rows are not TAships

      instructors.forEach(rawName => {
        out.push({
          quarter,
          prefix: course.curric || fallbackPrefix,
          course_num: course.number,
          course_code: `${course.curric || fallbackPrefix} ${course.number}`,
          course_title: course.title,
          section: r[3],
          sln: r[2],
          section_type: secType,
          instructor_raw: rawName.trim(),
          meeting: meeting.replace(/\s+/g, ' '),
          enrolled: em ? Number(em[1]) : '',
          limit: em ? Number(em[2]) : '',
          codes: after.split(/\s+/).filter(t => /^[A-Z%]{1,4}$/.test(t)).join(' ')
        });
      });
    }
    return out;
  }

  function buildQuarterList() {
    const list = [];
    for (let y = START_YEAR; y <= END_YEAR; y++) {
      for (const q of QUARTERS_ORDER) {
        if (y === START_YEAR && q !== 'AUT') continue;
        list.push(`${q}${y}`);
      }
    }
    return list;
  }

  async function fetchTextSafe(url, allowShibbolethSkip) {
    try {
      const resp = await fetch(url, { credentials: 'include' });
      if (!resp.ok) return null;
      const txt = await resp.text();
      if (/Shibboleth Authentication Request/i.test(txt)) {
        if (allowShibbolethSkip) return '__SHIB__';
        throw new Error('UW NetID session missing for recent quarters. Open https://www.washington.edu/students/timeschd/AUT2026/anthro.html, sign in, and run this script from that tab.');
      }
      return txt;
    } catch (err) {
      if (/UW NetID session missing/.test(err.message)) throw err;
      return null;
    }
  }

  // Pre-flight check on a Shibboleth-protected recent quarter before scraping all 123 pages
  const authProbe = await fetchTextSafe(`${TS_BASE}AUT2026/anthro.html`, true);
  if (authProbe === '__SHIB__') {
    console.error('[Scraper] Not signed in for 2025-2026 quarters! Please open https://www.washington.edu/students/timeschd/AUT2026/anthro.html, sign in with UW NetID, and re-run this script on that page.');
    return;
  }

  async function fetchCecRanks() {
    console.log('[Scraper] Fetching UW CEC index for graduate appointment ranks...');
    const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');
    const cecRows = [];
    let cecGated = false;
    for (let i = 0; i < letters.length; i += 6) {
      const batch = letters.slice(i, i + 6);
      const pages = await Promise.all(batch.map(ch => fetchTextSafe(`${CEC_BASE}${ch}-toc.htm`, true)));
      pages.forEach(html => {
        if (html === '__SHIB__') { cecGated = true; return; }
        if (!html) return;
        const linkRe = /<a[^>]+href="[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
        let m;
        while ((m = linkRe.exec(html)) !== null) {
          const text = m[1].replace(/<[^>]*>/g, '');
          if (!/(?:Anthropology|Archaeology|Biological Anthropology|ANTH|ARCHY|BIO A)/i.test(text)) continue;
          const parts = text.replace(/&amp;/g, '&').split(/(?:\s*&nbsp;)+\s*/).map(x => x.trim()).filter(Boolean);
          if (parts.length < 3) continue;
          const qm = parts[parts.length - 1].match(/^(AU|WI|SP|SU)(\d{2})$/);
          const cm = parts[0].match(/([A-Z][A-Z&]*(?: [A-Z&]+)?)\s+(\d{3})\s+([A-Z0-9]{1,2})$/);
          if (!qm || !cm) continue;
          const qMap = { AU: 'AUT', WI: 'WIN', SP: 'SPR', SU: 'SUM' };
          cecRows.push({
            quarter: qMap[qm[1]] + '20' + qm[2],
            course_code: `${cm[1]} ${cm[2]}`,
            section: cm[3],
            name: parts[1],
            rank: parts.length > 3 ? parts.slice(2, -1).join(' ') : ''
          });
        }
      });
    }
    if (cecGated) {
      console.warn('[Scraper] UW CEC required separate login; skipped CEC ranks (Time Schedule scrape still complete).');
    } else {
      console.log(`[Scraper] Collected ${cecRows.length} Anthropology CEC rank entries.`);
    }
    return cecRows;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function toCsv(rows) {
    if (!rows.length) return '';
    const cols = Object.keys(rows[0]);
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n');
  }

  const quarters = buildQuarterList();
  const tasks = [];
  quarters.forEach(q => DEPTS.forEach(d => tasks.push({ quarter: q, ...d })));
  console.log(`[Scraper] Starting 10-year scrape across ${quarters.length} quarters (${tasks.length} pages)...`);

  const allRows = [];
  const skippedShib = [];
  let done = 0;
  for (let i = 0; i < tasks.length; i += CONCURRENCY) {
    const batch = tasks.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async t => {
        const html = await fetchTextSafe(`${TS_BASE}${t.quarter}/${t.file}`, true);
        if (html === '__SHIB__') { skippedShib.push(`${t.quarter}/${t.file}`); return []; }
        if (!html) return [];
        return parseSections(html, t.quarter, t.prefix);
      })
    );
    results.forEach(r => allRows.push(...r));
    done += batch.length;
    if (done % 24 === 0 || done === tasks.length) {
      console.log(`[Scraper] Progress: ${done}/${tasks.length} pages (${allRows.length} instructor-section rows)`);
    }
  }
  if (skippedShib.length) {
    console.warn(`[Scraper] Skipped ${skippedShib.length} Shibboleth-gated pages:`, skippedShib);
  }

  const cecRows = await fetchCecRanks();
  const payload = {
    scraped_at: new Date().toISOString(),
    quarters,
    row_count: allRows.length,
    cec_count: cecRows.length,
    rows: allRows,
    cec_rows: cecRows
  };

  downloadFile('timeschd_10yr_anthro_raw.json', JSON.stringify(payload, null, 2), 'application/json');
  downloadFile('timeschd_10yr_anthro_raw.csv', toCsv(allRows), 'text/csv');
  console.log(`[Scraper] Done! Downloaded ${allRows.length} Time Schedule rows and ${cecRows.length} CEC rank entries.`);
})();
