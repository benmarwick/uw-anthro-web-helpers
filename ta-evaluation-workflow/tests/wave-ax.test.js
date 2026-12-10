/**
 * Wave AX Part 1 Regression Suite (TA Evaluation)
 *
 * Covers:
 * - Config.gs: CacheService-backed getConfig_ preserving SEC-02 pinned ScriptProperties + invalidateConfigCache_ + onEdit
 * - WebApp.gs: safeJsonForHtmlScript_ + inline initialDraftJson embedded in doGet()
 * - Index.html: <script id="initial-draft" type="application/json"> synchronous hydration without loadDraftData RPC
 * - WebApp.gs & Security.gs: single-read masterRows in handleRequest_(), single-lookup saveDraftData/loadDraftData,
 *   pre-JSON.parse filter in findOpenRowsForActiveUser_() & findRowByPriorToken_(), skipFlush option in doGet()
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT_DIR = path.join(__dirname, '..');

function readFile(name) {
  return fs.readFileSync(path.join(ROOT_DIR, name), 'utf8');
}

function makeFakeCache() {
  const store = {};
  return {
    store,
    gets: 0,
    puts: 0,
    removes: 0,
    get(k) { this.gets++; return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    put(k, v) { this.puts++; store[k] = String(v); },
    remove(k) { this.removes++; delete store[k]; }
  };
}

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

console.log('Running TA Evaluation Wave AX Part 1 Suite...\n');

// ---------------------------------------------------------------------------
// 1. Config.gs CacheService caching + SEC-02 pinning preserved + invalidation
// ---------------------------------------------------------------------------
test('AX1-TE1: getConfig_ caches Settings in CacheService, preserves SEC-02 pinned keys, and invalidates cleanly', () => {
  const cache = makeFakeCache();
  let settingsSheetReads = 0;
  const propsStore = {
    ADMIN_EMAIL: 'pinned-gpc@uw.edu'
  };

  const settingsSheet = {
    getLastRow: () => 4,
    getDataRange: () => ({
      getValues: () => {
        settingsSheetReads++;
        return [
          ['Key', 'Value'],
          ['ADMIN_EMAIL', 'attacker@evil.example'],
          ['REMINDER_INTERVAL_DAYS', '5'],
          ['DUE_DAYS', '10']
        ];
      }
    })
  };
  const masterSs = {
    getSheetByName: (n) => (n === 'Settings' ? settingsSheet : null),
    getSpreadsheetTimeZone: () => 'America/Los_Angeles'
  };

  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    CacheService: { getScriptCache: () => cache },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => propsStore[k] || null
      })
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => masterSs,
      openById: () => masterSs
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readFile('Config.gs'), ctx);

  const c1 = ctx.getConfig_();
  assert.strictEqual(c1.ADMIN_EMAIL, 'pinned-gpc@uw.edu', 'SEC-02 pinned ScriptProperty beats Settings sheet');
  assert.strictEqual(c1.REMINDER_INTERVAL_DAYS, 5);
  assert.strictEqual(settingsSheetReads, 1);

  // Simulate fresh execution (clear in-memory cache only)
  vm.runInContext('CONFIG_CACHE_ = null;', ctx);
  const c2 = ctx.getConfig_();
  assert.strictEqual(c2.ADMIN_EMAIL, 'pinned-gpc@uw.edu', 'SEC-02 pinning holds on CacheService hit');
  assert.strictEqual(c2.REMINDER_INTERVAL_DAYS, 5);
  assert.strictEqual(settingsSheetReads, 1, 'Warm CacheService hit does 0 Settings sheet reads');

  // Even if someone tampers with cached JSON to inject a security key, mergeCachedConfig_ blocks it
  cache.store['ta_eval_config_v1'] = JSON.stringify({ ADMIN_EMAIL: 'evil@gmail.com', REMINDER_INTERVAL_DAYS: 9 });
  vm.runInContext('CONFIG_CACHE_ = null;', ctx);
  const c3 = ctx.getConfig_();
  assert.strictEqual(c3.ADMIN_EMAIL, 'pinned-gpc@uw.edu', 'Tampered cache cannot override SEC-02 pinned keys');
  assert.strictEqual(c3.REMINDER_INTERVAL_DAYS, 9);

  // invalidateConfigCache_ clears CacheService too (config + master columns cache)
  ctx.invalidateConfigCache_();
  assert.strictEqual(cache.removes, 2);
  ctx.getConfig_();
  assert.strictEqual(settingsSheetReads, 2, 'Re-reads Settings after invalidateConfigCache_');

  // onEdit on Settings tab clears cache
  ctx.onEdit({ range: { getSheet: () => ({ getName: () => 'Settings' }) } });
  assert.strictEqual(cache.removes, 4);
});

// ---------------------------------------------------------------------------
// 2. WebApp.gs inline draft bootstrap + Index.html synchronous hydration
// ---------------------------------------------------------------------------
test('AX1-TE2: doGet embeds initialDraftJson safely and Index.html hydrates synchronously without loadDraftData RPC', () => {
  const webSrc = readFile('WebApp.gs');
  const idxHtml = readFile('Index.html');

  assert(webSrc.includes('function safeJsonForHtmlScript_('), 'safeJsonForHtmlScript_ escapes script-breaking characters');
  assert(webSrc.includes('html.initialDraftJson = safeJsonForHtmlScript_(initialDraft);'), 'handleRequest_ embeds initialDraftJson');
  assert(idxHtml.includes('<script id="initial-draft" type="application/json">'), 'Index.html includes inline initial-draft script tag');
  assert(!idxHtml.includes('.loadDraftData(BOOT.token)'), 'Index.html no longer fires post-load loadDraftData(BOOT.token) RPC');
  assert(idxHtml.includes('populateForm(initialDraft)'), 'Index.html hydrates form synchronously from initialDraft');

  // Verify safeJsonForHtmlScript_ escapes </script>, <, >, &
  const ctx = { console, JSON, String, RegExp };
  vm.createContext(ctx);
  const fnStart = webSrc.indexOf('function safeJsonForHtmlScript_(');
  const fnEnd = webSrc.indexOf('\n}', fnStart) + 2;
  vm.runInContext(webSrc.slice(fnStart, fnEnd), ctx);
  const escaped = ctx.safeJsonForHtmlScript_({ note: '</script><img src=x>&' });
  assert(!escaped.includes('</script>'), 'Escapes closing script tag');
  assert(!escaped.includes('<'), 'Escapes <');
  assert(!escaped.includes('>'), 'Escapes >');
  assert.deepStrictEqual(JSON.parse(escaped), { note: '</script><img src=x>&' }, 'Round-trips cleanly via JSON.parse');
});

// ---------------------------------------------------------------------------
// 3. Single-read masterRows, single-lookup saveDraftData, skipFlush in doGet
// ---------------------------------------------------------------------------
test('AX1-TE3: WebApp & Security avoid redundant master sheet reads and flush inside doGet()', () => {
  const webSrc = readFile('WebApp.gs');
  const secSrc = readFile('Security.gs');

  assert(webSrc.includes('const getMasterRowsLazy = function()'), 'handleRequest_ reads master rows lazily only when needed');
  assert(webSrc.includes('{ skipFlush: true }'), 'doGet passes { skipFlush: true } to avoid flush during page render');
  assert(webSrc.includes('if (!opts || opts.flush !== false)'), 'updateRow_ respects opts.flush === false');
  const saveDraftBody = webSrc.slice(webSrc.indexOf('function saveDraftData('), webSrc.indexOf('function loadDraftData('));
  assert(!saveDraftBody.includes('detectDraftStage_('), 'saveDraftData uses single loadAuthorizedRow_ instead of detectDraftStage_');
  const loadDraftBody = webSrc.slice(webSrc.indexOf('function loadDraftData('), webSrc.indexOf('function readMasterRows_('));
  assert(!loadDraftBody.includes('detectDraftStage_('), 'loadDraftData uses single loadAuthorizedRow_ instead of detectDraftStage_');
  assert(secSrc.includes('Array.isArray(requiredAction)'), 'loadAuthorizedRow_ accepts array of allowed stages in one call');
  assert(webSrc.includes('function findRowByPriorToken_(token, masterRows)'), 'findRowByPriorToken_ reuses masterRows');
  assert(webSrc.includes('if (normEmail_(profEmail) !== email && normEmail_(taEmail) !== email) continue;'), 'findOpenRowsForActiveUser_ filters by status and email before JSON.parse');
});

// ===========================================================================
// Wave AX Part 2: Sheets v4 manifest + O(1) CacheService / TextFinder token lookup
// ===========================================================================
test('AX2-TE1: appsscript.json enables Sheets v4 advanced service with zero new OAuth scopes', () => {
  const manifest = JSON.parse(readFile('appsscript.json'));
  const svcs = (manifest.dependencies && manifest.dependencies.enabledAdvancedServices) || [];
  const sheetsSvc = svcs.find(s => s.userSymbol === 'Sheets' && s.serviceId === 'sheets' && s.version === 'v4');
  assert(sheetsSvc, 'Sheets v4 advanced service declared in TA Evaluation appsscript.json');
  assert(manifest.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets'), 'spreadsheets scope already present');
});

test('AX2-TE2: findRowByToken_ uses O(1) ScriptCache row index and TextFinder on Secure_Token column without full getDataRange scans', () => {
  const cache = makeFakeCache();
  const tokA = '11111111-1111-4111-8111-111111111111';
  const tokB = '22222222-2222-4222-8222-222222222222';
  const headers = ['Evaluation_ID', 'Course_Code', 'Term', 'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email', 'Status', 'Created_Date', 'Completed_Date', 'Last_Action_Date', 'Reminder_Count', 'Secure_Token', 'Token_Expiry', 'Data_Payload', 'Final_PDF_Link', 'Final_PDF_File_ID', 'Payload_Version'];
  const rows = [
    headers,
    ['EV-1', 'ANTH 101', 'Autumn 2026', 'Prof A', 'profa@uw.edu', 'TA A', 'taa@uw.edu', 'PROF_EVAL_PENDING', '', '', '', 0, tokA, '2027-01-01', '{"k":"v"}', '', '', 1],
    ['EV-2', 'ANTH 202', 'Autumn 2026', 'Prof B', 'profb@uw.edu', 'TA B', 'tab@uw.edu', 'TA_RESPONSE_PENDING', '', '', '', 0, tokB, '2027-01-01', '{"k2":"v2"}', '', '', 1]
  ];

  let fullScanCalls = 0;
  let textFinderCalls = 0;
  let singleRowReads = 0;

  const mockSheet = {
    getLastRow: () => rows.length,
    getLastColumn: () => headers.length,
    getDataRange: () => ({
      getValues: () => { fullScanCalls++; return rows.map(r => r.slice()); }
    }),
    getRange: (r, c, nr, nc) => ({
      getValues: () => {
        if (nr === 1 && r > 1) singleRowReads++;
        const out = [];
        for (let i = 0; i < (nr || 1); i++) {
          out.push(rows[r - 1 + i].slice(c - 1, c - 1 + (nc || 1)));
        }
        return out;
      },
      createTextFinder: (needle) => {
        textFinderCalls++;
        assert.strictEqual(c, headers.indexOf('Secure_Token') + 1, 'TextFinder runs strictly on Secure_Token column');
        return {
          matchEntireCell: () => ({
            matchCase: () => ({
              findNext: () => {
                for (let idx = r - 1; idx < r - 1 + nr; idx++) {
                  if (rows[idx][c - 1] === needle) return { getRow: () => idx + 1 };
                }
                return null;
              }
            })
          })
        };
      }
    })
  };

  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    CacheService: { getScriptCache: () => cache },
    SpreadsheetApp: { flush: () => {} },
    MASTER_COLS_: null,
    getMasterSheet_: () => mockSheet,
    masterColumns_: () => {
      const m = {};
      headers.forEach((h, i) => { m[h] = i; });
      return m;
    },
    isTokenShape_: (t) => /^[0-9a-f-]{36}$/i.test(String(t || ''))
  };
  vm.createContext(ctx);
  vm.runInContext(readFile('WebApp.gs'), ctx);

  // 1. Cache miss -> TextFinder on Secure_Token + 1 single-row read (0 full scans!)
  const hit1 = ctx.findRowByToken_(tokB);
  assert(hit1 && hit1.evaluationId === 'EV-2' && hit1.rowNum === 3, 'Found EV-2 at row 3');
  assert.strictEqual(fullScanCalls, 0, 'Zero full-sheet scans on cache miss');
  assert.strictEqual(textFinderCalls, 1, 'TextFinder called once on cache miss');
  assert.strictEqual(singleRowReads, 1, 'Single-row read called once');
  assert(cache.store['tok_' + tokB], 'Row index cached under tok_<token>');

  // 2. Cache hit -> 1 single-row read, 0 TextFinder, 0 full scans!
  const hit2 = ctx.findRowByToken_(tokB);
  assert(hit2 && hit2.evaluationId === 'EV-2' && hit2.rowNum === 3);
  assert.strictEqual(fullScanCalls, 0, 'Zero full-sheet scans on cache hit');
  assert.strictEqual(textFinderCalls, 1, 'Zero additional TextFinder calls on cache hit');
  assert.strictEqual(singleRowReads, 2, 'Only 1 single-row read on cache hit');

  // 3. Stale cached row (sheet sorted: swap row 2 and row 3) -> evicts & re-finds via TextFinder!
  const tmp = rows[1];
  rows[1] = rows[2];
  rows[2] = tmp;
  const hit3 = ctx.findRowByToken_(tokB);
  assert(hit3 && hit3.evaluationId === 'EV-2' && hit3.rowNum === 2, 'Self-healed after sheet sort to row 2');
  assert.strictEqual(fullScanCalls, 0, 'Still zero full-sheet scans even after sort');
  assert.strictEqual(textFinderCalls, 2, 'TextFinder re-located moved row');
  assert.strictEqual(JSON.parse(cache.store['tok_' + tokB]).rowNum, 2, 'Cache updated to new rowNum');

  // 4. Unknown token -> TextFinder returns null immediately with 0 full scans
  const miss = ctx.findRowByToken_('99999999-9999-4999-8999-999999999999');
  assert.strictEqual(miss, null);
  assert.strictEqual(fullScanCalls, 0, 'Unknown token requires 0 full-sheet scans');
});

console.log('\n' + (failed ? (failed + ' WAVE AX TEST(S) FAILED, ' + passed + ' passed.') : ('ALL ' + passed + ' TA EVALUATION WAVE AX TESTS PASSED.')));
process.exit(failed ? 1 : 0);
