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

  // invalidateConfigCache_ clears CacheService too
  ctx.invalidateConfigCache_();
  assert.strictEqual(cache.removes, 1);
  ctx.getConfig_();
  assert.strictEqual(settingsSheetReads, 2, 'Re-reads Settings after invalidateConfigCache_');

  // onEdit on Settings tab clears cache
  ctx.onEdit({ range: { getSheet: () => ({ getName: () => 'Settings' }) } });
  assert.strictEqual(cache.removes, 2);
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

  assert(webSrc.includes('const masterRows = readMasterRows_();'), 'handleRequest_ reads master rows once');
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

console.log('\n' + (failed ? (failed + ' WAVE AX TEST(S) FAILED, ' + passed + ' passed.') : ('ALL ' + passed + ' TA EVALUATION WAVE AX TESTS PASSED.')));
process.exit(failed ? 1 : 0);
