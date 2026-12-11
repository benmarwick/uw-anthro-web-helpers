/**
 * Wave AX Part 1 Regression Suite (Graduate Review)
 *
 * Covers:
 * - Sheets.gs: HEADERS_CACHE_ reused across headersOf_ / readTable_ and invalidated on write
 * - AuditLog.gs: ROSTER_FRESHNESS_PROP_KEY_ / CacheService freshness map updated in logEvent_ (replaces Audit_Log full scan)
 * - AdvisingService.gs: advReadTableSafe_ skips advEnsureSheetHeaders_ on read paths
 * - CourseFeedback.gs: cfScheduleOverrides_ CacheService caching & invalidation + deterministic Drive PDF URLs
 * - Security.gs: gpcRecusedFor_ backed by CacheService recused-student map + unified syncedTaSettingsEmailsSafe_
 * - RosterImport.gs & RosterPage.html: launchReview folded into rosterPageData (0 extra RPCs), TA course titles cached 6h & scoped
 * - Reviews.gs & Program.html: alertTracker merged into programViewData (0 extra RPCs), Has_GPC_Note skips Confidential open, deterministic CV URLs
 * - ReviewRelease.html: Check / Resolve / Return update client state in place without full reload
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const APP_DIR = path.join(__dirname, '..');

function readApp(name) {
  return fs.readFileSync(path.join(APP_DIR, name), 'utf8').replace(/\r\n/g, '\n');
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

function makeFakeProps() {
  const store = {};
  return {
    store,
    getProperty(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setProperty(k, v) { store[k] = String(v); },
    deleteProperty(k) { delete store[k]; }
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

console.log('Running Graduate Review Wave AX Part 1 Suite...\n');

// ---------------------------------------------------------------------------
// 1. AuditLog freshness map updated on logEvent_ and used by computeRosterButtonFreshness_
// ---------------------------------------------------------------------------
test('AX1-GR1: logEvent_ maintains roster freshness map in CacheService/ScriptProperties', () => {
  const cache = makeFakeCache();
  const props = makeFakeProps();
  const appended = [];

  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    HEADERS_CHECKED_: {},
    CacheService: { getScriptCache: () => cache },
    PropertiesService: { getScriptProperties: () => props },
    nowIso_: () => '2027-04-10T12:00:00Z',
    currentUserEmail_: () => 'gpc@uw.edu',
    getAuditLogSheet_: () => ({
      getLastRow: () => 1,
      getLastColumn: () => 5,
      getRange: () => ({
        getValues: () => [['Timestamp', 'Actor', 'Action', 'Entity', 'Detail']],
        setValues: () => ({ setFontWeight: () => ({ setBackground() {} }) }),
        setHorizontalAlignment() { return this; },
        setWrap() { return this; },
        setFontWeight() { return this; },
        setBackground() { return this; }
      }),
      setFrozenRows() {},
      setColumnWidths() {},
      setColumnWidth() {},
      appendRow: (row) => appended.push(row)
    })
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('AuditLog.gs'), ctx);

  ctx.logEvent_({ action: 'ROSTER_IMPORTED', evaluationId: 'STUDENTS', actorEmail: 'gpc@uw.edu', details: { added: 10 } });
  ctx.logEvent_({ action: 'CF_LAUNCHED', evaluationId: 'SPR27', actorEmail: 'gpc@uw.edu', details: { sent: 5 } });
  const map1 = ctx.readRosterFreshnessMap_();
  assert.strictEqual(typeof map1['students:STUDENTS'], 'string');
  assert.strictEqual(typeof map1['launch:SPR27'], 'string');
  assert.strictEqual(appended.length, 2);

  // Verify RosterImport uses readRosterFreshnessMap_ instead of reading full Audit_Log when populated
  const rosterSrc = readApp('RosterImport.gs');
  assert(rosterSrc.includes('readRosterFreshnessMap_'), 'RosterImport uses readRosterFreshnessMap_');
});

// ---------------------------------------------------------------------------
// 2. CourseFeedback: cfScheduleOverrides_ cached + deterministic Drive URLs
// ---------------------------------------------------------------------------
test('AX1-GR2: cfScheduleOverrides_ caches in CacheService and myCourseFeedback uses deterministic Drive URL', () => {
  const cfSrc = readApp('CourseFeedback.gs');
  assert(cfSrc.includes('CF_SCHEDULE_CACHE_KEY_'), 'cfScheduleOverrides_ defines cache key');
  assert(cfSrc.includes('clearCfScheduleOverridesCache_()'), 'cfScheduleOverrides_ clears cache on save/reset');
  assert(!cfSrc.includes('DriveApp.getFileById(pdfId).getUrl()'), 'myCourseFeedback no longer calls N+1 DriveApp.getFileById().getUrl()');
  assert(cfSrc.includes("'https://drive.google.com/file/d/' + encodeURIComponent(pdfId) + '/view'"), 'myCourseFeedback constructs deterministic Drive URL');
});

// ---------------------------------------------------------------------------
// 3. Security: gpcRecusedFor_ uses CacheService recused-student map + unified TA settings helper
// ---------------------------------------------------------------------------
test('AX1-GR3: gpcRecusedFor_ uses CacheService map and syncedAdvisorEmailsSafe_ delegates to unified helper', () => {
  const cache = makeFakeCache();
  let reviewReads = 0;

  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    PDF_FIELDS_: { student: ['a'], advisor: ['b'], gpc: ['c'] },
    CacheService: { getScriptCache: () => cache },
    normEmail_: (e) => String(e || '').trim().toLowerCase(),
    splitList_: (v) => String(v || '').split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean),
    C_: () => ({ GPC_EMAIL: 'gpc@uw.edu', SHEETS: { REVIEWS: 'Reviews' } }),
    readTable_(name) {
      if (name === 'Reviews') {
        reviewReads++;
        return [
          { Student_Email: 'stu1@uw.edu', Advisor_Emails: 'gpc@uw.edu', Chair_Email: '' },
          { Student_Email: 'stu2@uw.edu', Advisor_Emails: 'other@uw.edu', Chair_Email: 'other@uw.edu' }
        ];
      }
      return [];
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Security.gs'), ctx);

  assert.strictEqual(ctx.gpcRecusedFor_({ Email: 'stu1@uw.edu', Advisor_Emails: '', Chair_Email: '' }), true);
  assert.strictEqual(ctx.gpcRecusedFor_({ Email: 'stu2@uw.edu', Advisor_Emails: '', Chair_Email: '' }), false);
  assert.strictEqual(reviewReads, 1, 'Reviews scanned only once; subsequent calls hit CacheService');

  // Clear cache -> next check re-reads Reviews
  ctx.clearGpcRecusedCache_();
  assert.strictEqual(ctx.gpcRecusedFor_({ Email: 'stu1@uw.edu', Advisor_Emails: '', Chair_Email: '' }), true);
  assert.strictEqual(reviewReads, 2, 'clearGpcRecusedCache_ invalidates cached recusal map');

  const secSrc = readApp('Security.gs');
  assert(secSrc.includes('syncedTaSettingsEmailsSafe_'), 'Security delegates to unified syncedTaSettingsEmailsSafe_');
});

// ---------------------------------------------------------------------------
// 4. RosterImport & RosterPage: merged launchReview + cached/scoped TA course titles
// ---------------------------------------------------------------------------
test('AX1-GR4: rosterPageData bundles launchReview without duplicate pages array and caches TA course titles', () => {
  const rosterGs = readApp('RosterImport.gs');
  const rosterHtml = readApp('RosterPage.html');
  assert(rosterGs.includes('TA_COURSES_TITLES_CACHE_KEY_'), 'TA Allocation course titles cached in CacheService');
  assert(rosterGs.includes('function scopeCourseTitlesToOfferings_('), 'courseTitles scoped to active offerings');
  assert(rosterGs.includes('function buildLaunchReviewData_('), 'Shared buildLaunchReviewData_ helper extracted');
  assert(rosterGs.includes('launchReview: launchReview'), 'rosterPageData embeds launchReview');
  assert(rosterHtml.includes('c.launchReview') && rosterHtml.includes('renderReviewData(c.launchReview, false)'), 'RosterPage renders bundled launchReview without 2nd RPC');
});

// ---------------------------------------------------------------------------
// 5. Reviews & Program: merged alerts, Has_GPC_Note skips Confidential open, deterministic CV URLs
// ---------------------------------------------------------------------------
test('AX1-GR5: programViewData merges alerts, skips Confidential when Has_GPC_Note is FALSE, and uses deterministic CV URLs', () => {
  const revSrc = readApp('Reviews.gs');
  const progHtml = readApp('Program.html');
  const cfgSrc = readApp('Config.gs');
  assert(cfgSrc.includes("'Has_GPC_Note'") && cfgSrc.includes("'Has_Calibration_Notes'"), 'Reviews schema includes Has_GPC_Note and Has_Calibration_Notes');
  assert(!revSrc.includes('DriveApp.getFileById(id).getUrl()'), 'cvUrlFor_ no longer calls DriveApp.getFileById().getUrl()');
  assert(revSrc.includes('alerts: buildAlertTrackerRows_'), 'programViewData bundles alerts');
  assert(progHtml.includes('if (Array.isArray(d.alerts))'), 'Program.html renders bundled alerts without 2nd alertTracker RPC');
});

// ---------------------------------------------------------------------------
// 6. AdvisingService, Sheets, WebApp, ReviewRelease in-place updates
// ---------------------------------------------------------------------------
test('AX1-GR6: AdvisingService read-only path, Sheets HEADERS_CACHE_, WebApp staff-only pref reads, ReviewRelease in-place updates', () => {
  const advSrc = readApp('AdvisingService.gs');
  const advReadBody = advSrc.slice(advSrc.indexOf('function advReadTableSafe_('), advSrc.indexOf('function advArchiveOpenTodosForNote_('));
  assert(!advReadBody.includes('advEnsureSheetHeaders_('), 'advReadTableSafe_ never calls advEnsureSheetHeaders_');

  const sheetsSrc = readApp('Sheets.gs');
  assert(sheetsSrc.includes('var HEADERS_CACHE_ = {};'), 'Sheets.gs caches headers in HEADERS_CACHE_');
  assert(sheetsSrc.includes('clearGpcRecusedCache_()'), 'invalidateTable_(Reviews) clears GPC recusal cache');

  const webSrc = readApp('WebApp.gs');
  assert(webSrc.includes('syncedTaSettingsEmailsSafe_'), 'WebApp.gs defines unified syncedTaSettingsEmailsSafe_');
  const pageFn = webSrc.slice(webSrc.indexOf('function page_('), webSrc.indexOf('function message_('));
  assert(pageFn.includes('RosterPage') && pageFn.includes('ReviewRelease') && pageFn.includes('gprHiddenLinkIds_'), 'page_() restricts staff preference reads to staff templates');

  const relHtml = readApp('ReviewRelease.html');
  assert(relHtml.includes('function applyCommentUpdateInPlace('), 'ReviewRelease updates Check/Resolve/Return in place');
  assert(relHtml.includes('function renderReleaseBar('), 'ReviewRelease extracts renderReleaseBar for in-place updates');
});

// ===========================================================================
// Wave AX Part 2: Sheets API v4 batchReadTables_, column pruning, single-call dates, ?timing=1
// ===========================================================================
test('AX2-GR1: appsscript.json enables Sheets v4 advanced service with zero new OAuth scopes', () => {
  const manifest = JSON.parse(readApp('appsscript.json'));
  const svcs = (manifest.dependencies && manifest.dependencies.enabledAdvancedServices) || [];
  const sheetsSvc = svcs.find(s => s.userSymbol === 'Sheets' && s.serviceId === 'sheets' && s.version === 'v4');
  assert(sheetsSvc, 'Sheets v4 advanced service declared in Graduate Review appsscript.json');
  assert(manifest.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets'), 'spreadsheets scope already present');
});

test('AX2-GR2: batchReadTables_ prunes columns, normalizes short rows, re-reads full when needed, and formats dates in 1 call', () => {
  const cache = makeFakeCache();
  let batchCalls = 0;
  let lastRanges = null;
  let ssOpenCalls = 0;
  let formatDateCalls = 0;
  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    C_: () => ({
      SPREADSHEET_ID: 'GPR_SS_ID',
      SHEETS: { STUDENTS: 'Students', REVIEWS: 'Reviews', CONFIDENTIAL: 'Confidential' }
    }),
    CacheService: { getScriptCache: () => cache },
    SpreadsheetApp: { openById: () => { ssOpenCalls++; return {}; } },
    Utilities: {
      formatDate: (d, tz, fmt) => {
        formatDateCalls++;
        if (fmt === "yyyy-MM-dd'T'HH:mm:ss") {
          return d.getUTCHours() === 0 && d.getUTCMinutes() === 0 ? '2026-12-09T00:00:00' : '2026-12-09T14:30:00';
        }
        return '2026-12-09';
      }
    },
    Sheets: {
      Spreadsheets: {
        get: () => ({
          sheets: [
            { properties: { sheetId: 101, title: 'Students' } },
            { properties: { sheetId: 202, title: 'Reviews' } }
          ]
        }),
        Values: {
          batchGet: (id, params) => {
            batchCalls++;
            lastRanges = params.ranges;
            if (params.ranges.length === 2) {
              return {
                valueRanges: [
                  { values: [['Email', 'Name', 'Subfield'], ['stu@uw.edu', 'Maya']] }, // short row
                  { values: [['Review_ID', 'Status'], ['AR-1', 'PROGRAM_PENDING']] }
                ]
              };
            }
            return {
              valueRanges: [
                { values: [['Review_ID', 'Status', 'Advisor_Payload'], ['AR-1', 'PROGRAM_PENDING', '{"x":1}']] }
              ]
            };
          }
        }
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Sheets.gs'), ctx);

  ctx.gprTimingStart_();
  const res = ctx.batchReadTables_({ Students: 'A:T', Reviews: 'A:N', Missing_Optional: '' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(batchCalls, 1);
  assert.deepStrictEqual(Array.from(lastRanges), ["'Students'!A:T", "'Reviews'!A:N"]);
  assert.strictEqual(ssOpenCalls, 0, 'Zero SpreadsheetApp.openById calls during batchReadTables_');

  const students = ctx.readTable_('Students');
  assert.strictEqual(students.length, 1);
  assert.strictEqual(students[0].Subfield, '', 'Short trailing cell normalized to empty string');
  assert.strictEqual(students[0]._row, 2, '_row matches 1-based sheet row');

  // Cached sheetId lookup avoids SpreadsheetApp.openById
  assert.strictEqual(ctx.getSheetIdFast_('Students'), 101);
  assert.strictEqual(ssOpenCalls, 0, 'getSheetIdFast_ reads cached metadata with 0 SpreadsheetApp opens');

  // Asking for full Reviews after pruned Reviews triggers a full batchGet
  const fullRes = ctx.batchReadTables_({ Reviews: '' });
  assert.strictEqual(fullRes.ok, true);
  assert.strictEqual(batchCalls, 2);
  assert.deepStrictEqual(Array.from(lastRanges), ["'Reviews'"]);
  assert.strictEqual(ctx.readTable_('Reviews')[0].Advisor_Payload, '{"x":1}');

  // Single-call formatDateCell_
  formatDateCalls = 0;
  assert.strictEqual(ctx.formatDateCell_(new Date('2026-12-09T00:00:00Z')), '2026-12-09');
  assert.strictEqual(formatDateCalls, 1, 'Midnight date formatted in exactly 1 Utilities.formatDate call');
  assert.strictEqual(ctx.formatDateCell_(new Date('2026-12-09T14:30:00Z')), '2026-12-09T14:30:00');
  assert.strictEqual(formatDateCalls, 2, 'Non-midnight date formatted in exactly 1 Utilities.formatDate call');
});

test('AX2-GR3: Graduate Review admin pages wire batchReadTables_ and ?timing=1 readout', () => {
  assert(readApp('RosterImport.gs').includes('batchReadTables_(') && readApp('RosterImport.gs').includes('getSheetIdFast_('), 'RosterImport uses batchReadTables_ and getSheetIdFast_');
  assert(readApp('CourseFeedback.gs').includes("batchSpec[S.STUDENTS] = 'A:T'") && readApp('CourseFeedback.gs').includes("batchSpec[S.REVIEWS] = 'A:N'"), 'releasePageData prunes Students!A:T and Reviews!A:N');
  assert(readApp('Reviews.gs').includes("batchSpec[S.STUDENTS] = 'A:T'"), 'programViewData prunes Students!A:T');
  assert(readApp('AdvisingService.gs').includes("batchSpec[S.STUDENTS] = 'A:T'"), 'getGpaTodosPageData prunes Students!A:T');
  assert(readApp('WebApp.gs').includes('function getGprLoadTimingScript_('), 'WebApp.gs provides getGprLoadTimingScript_');
  ['RosterPage.html', 'ReviewRelease.html', 'Program.html', 'GpaTodosPage.html'].forEach(file => {
    const html = readApp(file);
    assert(html.includes('getGprLoadTimingScript_(showTiming, Date.now() - requestStartedAt)'), file + ' embeds timing script');
    assert(html.includes('window.uwShowLoadTiming'), file + ' invokes uwShowLoadTiming');
  });
});

// ===========================================================================
// Wave AX Part 3: Version-keyed gzipped Roster snapshot, inline bootstrap, pre-warmer, lazy tabs
// ===========================================================================
test('AX3-GR1: DATA_VERSION bumps in invalidateTable_, multi-chunk snapshots round-trip, business hours check works', () => {
  const cache = makeFakeCache();
  const props = makeFakeProps();
  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    C_: () => ({ SPREADSHEET_ID: 'GPR_SS_ID', SHEETS: { STUDENTS: 'Students', REVIEWS: 'Reviews' } }),
    CacheService: { getScriptCache: () => cache },
    PropertiesService: { getScriptProperties: () => props },
    clearGpcRecusedCache_: () => {}
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Sheets.gs'), ctx);

  assert.strictEqual(ctx.gprGetDataVersion_(), '1', 'DATA_VERSION starts at 1');
  const k1 = ctx.gprRosterSnapshotKey_('SPR27');
  assert.strictEqual(ctx.gprPutCompressedSnapshot_(k1, { quarter: 'SPR27', pad: 'Z'.repeat(95000) }, 300), true);
  const got = ctx.gprGetCompressedSnapshot_(k1);
  assert(got && got.pad.length === 95000, 'Multi-chunk (>88KB) Graduate Review snapshot round-trips cleanly');

  // Missing chunk returns null gracefully
  const chunk1 = Object.keys(cache.store).find(k => k.endsWith('_1'));
  assert(chunk1, 'Over-88KB snapshot splits into chunk _1');
  delete cache.store[chunk1];
  assert.strictEqual(ctx.gprGetCompressedSnapshot_(k1), null, 'Missing chunk falls back to null');

  // invalidateTable_ bumps DATA_VERSION so subsequent key changes automatically
  ctx.invalidateTable_('Students');
  assert.strictEqual(ctx.gprGetDataVersion_(), '2', 'invalidateTable_ bumps DATA_VERSION');
  const k2 = ctx.gprRosterSnapshotKey_('SPR27');
  assert.notStrictEqual(k1, k2, 'DATA_VERSION bump changes snapshot key for zero staleness');

  // Business-hours window (America/Los_Angeles M-F 07:00-18:59)
  assert.strictEqual(ctx.gprIsPacificBusinessHours_(new Date('2026-12-09T18:00:00Z')), true, 'Wed 10 AM PST is business hours');
  assert.strictEqual(ctx.gprIsPacificBusinessHours_(new Date('2026-12-09T06:00:00Z')), false, 'Tue 10 PM PST is outside business hours');
  assert.strictEqual(ctx.gprIsPacificBusinessHours_(new Date('2026-12-13T18:00:00Z')), false, 'Sun 10 AM PST is outside business hours');
});

test('AX3-GR2: RosterPage inline bootstrap, pre-warmer, and lazy rendering in ReviewRelease & GpaTodosPage', () => {
  const webGs = readApp('WebApp.gs');
  assert(webGs.includes('t.bootstrapJson'), 'WebApp injects bootstrapJson for RosterPage');
  const rosterGs = readApp('RosterImport.gs');
  assert(rosterGs.includes('gprRosterSnapshotKey_') && rosterGs.includes('gprPutCompressedSnapshot_'), 'rosterPageData reads/writes snapshot cache');
  assert(rosterGs.includes('function runGprBusinessHoursPrewarm_(') && rosterGs.includes('function installGprPrewarmTrigger('), 'RosterImport defines pre-warmer and trigger helpers');

  const rosterHtml = readApp('RosterPage.html');
  const bootPos = rosterHtml.indexOf('id="uw-bootstrap"');
  const timingPos = rosterHtml.indexOf('getGprLoadTimingScript_(');
  const mainPos = rosterHtml.indexOf('\n<script>\n');
  assert(bootPos > 0 && timingPos > 0 && mainPos > 0, 'RosterPage contains bootstrap, timing, and main script');
  assert(bootPos < mainPos && timingPos < mainPos, 'RosterPage places bootstrap and timing scripts BEFORE main <script>');
  assert(rosterHtml.includes('bypassCache'), 'RosterPage passes bypassCache on Refresh/reloads');

  const relHtml = readApp('ReviewRelease.html');
  assert(relHtml.includes('REL_SECTION_RENDERED') && relHtml.includes('function ensureReleaseSectionRendered('), 'ReviewRelease lazy-renders secondary sections');

  const todosHtml = readApp('GpaTodosPage.html');
  assert(todosHtml.includes('function buildDeletedNotesTableHtml(') && todosHtml.includes('function buildHiddenNotesTableHtml('), 'GpaTodosPage lazy-renders large collapsed note tables on toggle');
});

console.log('\n' + (failed ? (failed + ' WAVE AX TEST(S) FAILED, ' + passed + ' passed.') : ('ALL ' + passed + ' GRADUATE REVIEW WAVE AX TESTS PASSED.')));
process.exit(failed ? 1 : 0);
