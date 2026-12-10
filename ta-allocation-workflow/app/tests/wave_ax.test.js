/**
 * Wave AX Part 1 Regression Suite (TA Allocation)
 *
 * Covers:
 * - Settings + Cycles CacheService caching & write invalidation (zero-read doGet)
 * - Nested uwLoadReadsStart_/uwLoadReadsStop_ + externalTabs per-load cache
 * - readPart1DocText_ CacheService caching + buildAsePart2Data_ skipping DocumentApp.openById & Cycle_Snapshots
 * - getStudentApplicationData / getFacultyUpdateData using buildAsePart2Data_ (zero Doc reads)
 * - syncAssignmentLifecycleStatuses_ once-per-Pacific-calendar-day gate + clearAssignmentLifecycleSyncGate_ + lazy getTab_
 * - EvaluationBridge: uwOpenSpreadsheet_ + externalTabs cache in readExternalTaEvaluations_ & readGradReviewPublicTables_
 * - getUnifiedStudentProfile two-stage recusal skipping Reviews/Course_Feedback/Feedback_Records when !allowed
 * - StudentProgressService: readAdvisingTabObjects_ read-only (no getAdvisingTab_/ensureSheetHeaderColumns_), preloaded links/students
 * - LaunchService: getRosterFreshnessSummary preloaded reuse & lazy getTab_(INCOMING_STUDENTS)
 * - Workbench: Annual_Offers folded into getWorkbenchData & hydrated synchronously without extra RPC
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const APP_DIR = path.join(__dirname, '..');

function readApp(name) {
  return fs.readFileSync(path.join(APP_DIR, name), 'utf8');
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

function makeSheet(name, headers, rows) {
  const data = [headers.slice()].concat((rows || []).map(r => r.slice()));
  let getValuesCalls = 0;
  return {
    name,
    data,
    get getValuesCalls() { return getValuesCalls; },
    getLastRow() { return data.length; },
    getLastColumn() { return data[0] ? data[0].length : 0; },
    getDataRange() {
      return {
        getValues() {
          getValuesCalls++;
          return data.map(r => r.slice());
        }
      };
    },
    getRange(row, col, numRows, numCols) {
      const r0 = row - 1;
      const c0 = col - 1;
      const nr = numRows || 1;
      const nc = numCols || 1;
      return {
        getValues() {
          getValuesCalls++;
          const out = [];
          for (let r = 0; r < nr; r++) {
            const line = [];
            for (let c = 0; c < nc; c++) {
              line.push(data[r0 + r] ? data[r0 + r][c0 + c] : '');
            }
            out.push(line);
          }
          return out;
        },
        setValue(v) {
          while (data.length <= r0) data.push([]);
          data[r0][c0] = v;
        },
        setValues(vals) {
          for (let r = 0; r < vals.length; r++) {
            while (data.length <= r0 + r) data.push([]);
            for (let c = 0; c < vals[r].length; c++) data[r0 + r][c0 + c] = vals[r][c];
          }
          return this;
        },
        setFontWeight() { return this; },
        setBackground() { return this; }
      };
    },
    appendRow(row) { data.push(row.slice()); },
    setFrozenRows() {}
  };
}

function makeSpreadsheet(id, sheetMap) {
  return {
    getId() { return id; },
    getSheetByName(n) { return sheetMap[n] || null; },
    insertSheet(n) {
      const sh = makeSheet(n, [], []);
      sheetMap[n] = sh;
      return sh;
    }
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

console.log('Running TA Allocation Wave AX Part 1 Suite...\n');

// ---------------------------------------------------------------------------
// 1. Settings & Cycles CacheService + write invalidation
// ---------------------------------------------------------------------------
test('AX1-TA1: getSettings_ and Cycles readTabObjects_ hit CacheService and invalidate on write', () => {
  const cache = makeFakeCache();
  const settingsSheet = makeSheet('Settings', ['Setting_Key', 'Value', 'Description'], [
    ['ACTIVE_CYCLE_ID', '2027-28', 'Active cycle'],
    ['GPC_EMAIL', 'gpc@uw.edu', 'GPC']
  ]);
  const cyclesSheet = makeSheet('Cycles', [
    'Cycle_ID', 'Status', 'Quarter_AU', 'Quarter_WI', 'Quarter_SP',
    'Contract_Start_AU', 'Contract_Start_WI', 'Contract_Start_SP', 'Published_Version'
  ], [
    ['2027-28', 'ACTIVE', 'AUT27', 'WIN28', 'SPR28', '2027-09-16', '2027-12-16', '2028-03-16', 'v1.0']
  ]);
  const masterSs = makeSpreadsheet('master-id', { Settings: settingsSheet, Cycles: cyclesSheet });
  let masterOpens = 0;

  const ctx = {
    console,
    Date,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Math,
    RegExp,
    Error,
    CacheService: { getScriptCache: () => cache },
    PropertiesService: { getScriptProperties: () => makeFakeProps() },
    SpreadsheetApp: {
      openById(id) { masterOpens++; return masterSs; },
      getActiveSpreadsheet() { masterOpens++; return masterSs; }
    },
    Session: { getActiveUser: () => ({ getEmail: () => 'gpc@uw.edu' }) }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Config.gs'), ctx);

  // First read populates CacheService
  const s1 = ctx.getSettings_();
  assert.strictEqual(s1.ACTIVE_CYCLE_ID, '2027-28');
  assert.strictEqual(settingsSheet.getValuesCalls, 1);

  // Simulate a new request (clear in-memory SETTINGS_CACHE_ and SS_CACHE_)
  vm.runInContext('SETTINGS_CACHE_ = null; SS_CACHE_ = null;', ctx);
  const opensBefore = masterOpens;
  const s2 = ctx.getSettings_();
  assert.strictEqual(s2.ACTIVE_CYCLE_ID, '2027-28');
  assert.strictEqual(masterOpens, opensBefore, 'Warm CacheService hit for Settings opens 0 spreadsheets');
  assert.strictEqual(settingsSheet.getValuesCalls, 1, 'Warm CacheService hit for Settings does 0 sheet reads');

  // Cycles: first read caches in CacheService, second read in fresh request hits CacheService
  const c1 = ctx.readTabObjects_('Cycles');
  assert.strictEqual(c1.length, 1);
  assert.strictEqual(c1[0].Cycle_ID, '2027-28');
  const cycReadsAfterFirst = cyclesSheet.getValuesCalls;
  vm.runInContext('SS_CACHE_ = null;', ctx);
  const opensBeforeCyc = masterOpens;
  const c2 = ctx.readTabObjects_('Cycles');
  assert.strictEqual(c2.length, 1);
  assert.strictEqual(masterOpens, opensBeforeCyc, 'Warm CacheService hit for Cycles opens 0 spreadsheets');
  assert.strictEqual(cyclesSheet.getValuesCalls, cycReadsAfterFirst, 'Warm CacheService hit for Cycles does 0 sheet reads');

  // Write invalidates Settings cache
  ctx.upsertSetting_('ACTIVE_CYCLE_ID', '2028-29', 'Next cycle');
  const s3 = ctx.getSettings_();
  assert.strictEqual(s3.ACTIVE_CYCLE_ID, '2028-29', 'upsertSetting_ invalidates Settings CacheService entry');

  // Write invalidates Cycles cache
  ctx.appendTabObject_('Cycles', { Cycle_ID: '2028-29', Status: 'DRAFT' });
  const c3 = ctx.readTabObjects_('Cycles');
  assert.strictEqual(c3.length, 2, 'appendTabObject_ invalidates Cycles CacheService entry');
});

// ---------------------------------------------------------------------------
// 2. Nested uwLoadReadsStart_/Stop_ and externalTabs cache
// ---------------------------------------------------------------------------
test('AX1-TA2: uwLoadReadsStart_/Stop_ nests safely and caches external tabs as copies', () => {
  const ctx = { console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error };
  vm.createContext(ctx);
  vm.runInContext(readApp('Config.gs'), ctx);

  ctx.uwLoadReadsStart_();
  ctx.uwSetExternalTabCache_('ext-1', 'Students', [{ Email: 'a@uw.edu' }]);
  ctx.uwLoadReadsStart_(); // nested start must not clear existing cache
  const hit1 = ctx.uwGetExternalTabCache_('ext-1', 'Students');
  assert.strictEqual(hit1.length, 1);
  hit1[0].Email = 'mutated@uw.edu';
  assert.strictEqual(ctx.uwGetExternalTabCache_('ext-1', 'Students')[0].Email, 'a@uw.edu', 'Returns defensive copies');
  ctx.uwLoadReadsStop_(); // inner stop keeps outer load alive
  assert.strictEqual(ctx.uwGetExternalTabCache_('ext-1', 'Students').length, 1);
  ctx.uwClearExternalTabCache_('ext-1', 'Students');
  assert.strictEqual(ctx.uwGetExternalTabCache_('ext-1', 'Students'), null);
  ctx.uwLoadReadsStop_(); // outer stop clears UW_LOAD_READS_
  assert.strictEqual(ctx.UW_LOAD_READS_, null);
});

// ---------------------------------------------------------------------------
// 3. AseDocService: readPart1DocText_ cache + buildAsePart2Data_ zero Doc/Snapshots reads
// ---------------------------------------------------------------------------
test('AX1-TA3: readPart1DocText_ caches in CacheService and buildAsePart2Data_ skips DocumentApp.openById', () => {
  const cache = makeFakeCache();
  let docOpens = 0;
  let snapshotReads = 0;

  const ctx = {
    console,
    Date,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Math,
    RegExp,
    Error,
    CONFIG: {
      ACTIVE_CYCLE_ID: '2027-28',
      TABS: {
        COURSES: 'Courses',
        CRITERIA_CATALOG: 'Criteria_Catalog',
        COURSE_CRITERIA_MAP: 'Course_Criteria_Map',
        CYCLE_SNAPSHOTS: 'Cycle_Snapshots'
      }
    },
    getSettings_: () => ({
      ACTIVE_CYCLE_ID: '2027-28',
      PART1_DOC_ID: 'doc-123',
      MASTER_TIMESHEET_ID: 'ts-1',
      WORKING_TOGETHER_GUIDE_URL: 'https://guide.example',
      UAW_CONTRACT_URL: 'https://uaw.example'
    }),
    readTabObjects_(tab) {
      if (tab === 'Cycle_Snapshots') { snapshotReads++; return []; }
      if (tab === 'Courses') {
        return [{ Course_Code: 'ANTH 201', Subfield: 'ANTH', Title: 'Intro', Active: 'TRUE', Quarters_Offered: 'AU' }];
      }
      if (tab === 'Criteria_Catalog') {
        return [{ Criterion_ID: 'C1', Subfield: 'ANTH', Criterion_Label: 'Prior Anth' }];
      }
      if (tab === 'Course_Criteria_Map') {
        return [{ Course_Code: 'ANTH 201', Criterion_ID: 'C1', Strength: 'Satisfies' }];
      }
      return [];
    },
    CacheService: { getScriptCache: () => cache },
    DocumentApp: {
      ElementType: { PARAGRAPH: 'PARAGRAPH', LIST_ITEM: 'LIST_ITEM' },
      openById() {
        docOpens++;
        return {
          getUrl: () => 'https://docs.google.com/document/d/doc-123/edit',
          getBody: () => ({
            getNumChildren: () => 1,
            getChild: () => ({
              getType: () => 'PARAGRAPH',
              asParagraph: () => ({ getHeading: () => 'HEADING1', getText: () => 'Overview' })
            })
          })
        };
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('AseDocService.gs'), ctx);

  // buildAsePart2Data_ opens 0 docs and reads 0 snapshots
  const p2 = ctx.buildAsePart2Data_();
  assert.strictEqual(docOpens, 0, 'buildAsePart2Data_ never calls DocumentApp.openById');
  assert.strictEqual(snapshotReads, 0, 'buildAsePart2Data_ never reads Cycle_Snapshots');
  assert.strictEqual(p2.courses.length, 1);
  assert.strictEqual(p2.catalogRows.length, 1);

  // readPart1DocText_ caches on first hit and reuses on second
  const d1 = ctx.readPart1DocText_('doc-123');
  const d2 = ctx.readPart1DocText_('doc-123');
  assert.strictEqual(d1.linked, true);
  assert.strictEqual(d2.linked, true);
  assert.strictEqual(docOpens, 1, 'Second readPart1DocText_ call hits CacheService');

  // Verify callers use buildAsePart2Data_
  assert(readApp('StudentAppService.gs').includes('buildAsePart2Data_(settings)'), 'StudentAppService uses buildAsePart2Data_');
  assert(readApp('FacultyUpdateService.gs').includes('buildAsePart2Data_()'), 'FacultyUpdateService uses buildAsePart2Data_');
});

// ---------------------------------------------------------------------------
// 4. TimesheetReminderService: daily lifecycle sync gate + lazy getTab_
// ---------------------------------------------------------------------------
test('AX1-TA4: syncAssignmentLifecycleStatuses_ gates to once per day, clears on write, and defers getTab_', () => {
  const cache = makeFakeCache();
  const props = makeFakeProps();
  let getTabCalls = 0;
  let readAsgCalls = 0;
  const asgRows = [
    { _rowNumber: 2, Assignment_ID: 'ASG-1', Cycle_ID: '2027-28', Quarter: 'AUT27', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'SIGNED', Eval_Status: '', Contract_Start_Date: '2027-09-16' }
  ];

  const ctx = {
    console,
    Date,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Math,
    RegExp,
    Error,
    CONFIG: { TABS: { ASSIGNMENTS: 'Assignments' } },
    SHEET_SCHEMAS_: { Assignments: ['Assignment_ID', 'Assignment_Status', 'Updated_At', 'Updated_By'] },
    CacheService: { getScriptCache: () => cache },
    PropertiesService: { getScriptProperties: () => props },
    getSettings_: () => ({ MANUAL_STATUS_OVERRIDES_JSON: '{}' }),
    cycleRowMap_: () => ({ '2027-28': { Cycle_ID: '2027-28', Contract_Start_AU: '2027-09-16' } }),
    getActiveCycleRow_: () => ({ Cycle_ID: '2027-28', Contract_Start_AU: '2027-09-16' }),
    getTab_(tab) {
      getTabCalls++;
      return { getRange: () => ({ setValue() {} }) };
    },
    readTabObjects_(tab) {
      if (tab === 'Assignments') { readAsgCalls++; return asgRows.map(r => Object.assign({}, r)); }
      return [];
    },
    SpreadsheetApp: { flush() {} }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('TimesheetReminderService.gs'), ctx);

  // Day 1 (before contract start): 0 transitions -> getTab_ NEVER called!
  const r1 = ctx.syncAssignmentLifecycleStatuses_('2027-28', new Date('2027-09-01T12:00:00Z'));
  assert.strictEqual(r1.updated, 0);
  assert.strictEqual(getTabCalls, 0, 'Zero-transition sync never calls getTab_(Assignments)');
  assert.strictEqual(readAsgCalls, 1);

  // Same day 2nd call: skipped by daily gate -> 0 reads!
  const r2 = ctx.syncAssignmentLifecycleStatuses_('2027-28', new Date('2027-09-01T18:00:00Z'));
  assert.strictEqual(r2.skippedByDailyGate, true);
  assert.strictEqual(readAsgCalls, 1, 'Second call same day is skipped by daily gate');

  // Clear gate (write path) -> runs immediately even on same day
  ctx.clearAssignmentLifecycleSyncGate_('2027-28');
  const r3 = ctx.syncAssignmentLifecycleStatuses_('2027-28', new Date('2027-09-01T19:00:00Z'));
  assert.strictEqual(Boolean(r3.skippedByDailyGate), false);
  assert.strictEqual(readAsgCalls, 2);

  // Next day (on contract start): runs and transitions ACCEPTED -> ACTIVE
  const r4 = ctx.syncAssignmentLifecycleStatuses_('2027-28', new Date('2027-09-16T12:00:00Z'));
  assert.strictEqual(r4.activated, 1);
  assert.strictEqual(getTabCalls, 1, 'getTab_ called only when a row actually transitions');
});

// ---------------------------------------------------------------------------
// 5. EvaluationBridge: two-stage recusal skips Reviews/Course_Feedback/Feedback_Records
// ---------------------------------------------------------------------------
test('AX1-TA5: readGradReviewPublicTables_ supports selective tabs + externalTabs cache and skips tabs for non-GPC/recused viewers', () => {
  const gradReads = [];
  const grSheets = {
    Students: makeSheet('Students', ['Email', 'Name', 'Advisor_Emails', 'Chair_Email'], [
      ['stu1@uw.edu', 'Student One', 'adv@uw.edu', 'chair@uw.edu'],
      ['stu2@uw.edu', 'Student Two', 'gpc@uw.edu', '']
    ]),
    Instructors: makeSheet('Instructors', ['Email', 'Name'], [['adv@uw.edu', 'Advisor']]),
    Reviews: makeSheet('Reviews', ['Student_Email', 'Advisor_Emails', 'Chair_Email'], [['stu1@uw.edu', '', '']]),
    Course_Feedback: makeSheet('Course_Feedback', ['Student_Email', 'Course'], [['stu1@uw.edu', 'ANTH 201']]),
    Feedback_Records: makeSheet('Feedback_Records', ['Student_Email', 'Course'], [['stu1@uw.edu', 'ANTH 201']])
  };
  const grSs = {
    getId: () => 'gr-ss-id',
    getSheetByName(n) { gradReads.push(n); return grSheets[n] || null; }
  };
  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Set,
    SpreadsheetApp: { openById: () => grSs }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Config.gs'), ctx);
  vm.runInContext(readApp('EvaluationBridge.gs'), ctx);
  ctx.getSettings_ = () => ({ GRAD_REVIEW_SPREADSHEET_ID: 'gr-ss-id', GRAD_REVIEW_STUDENTS_SHEET: 'Students', GPC_EMAIL: 'gpc@uw.edu' });

  // Selective read inside load reads only requested tabs and caches them
  ctx.uwLoadReadsStart_();
  const s1 = ctx.readGradReviewPublicTables_({ tabs: ['gradStudents', 'gradInstructors'] });
  assert.strictEqual(s1.gradStudents.length, 2);
  assert.strictEqual(s1.gradReviews.length, 0);
  assert.deepStrictEqual(gradReads, ['Students', 'Instructors']);
  // Repeat read hits externalTabs cache (0 new reads)
  ctx.readGradReviewPublicTables_({ tabs: ['gradStudents'] });
  assert.deepStrictEqual(gradReads, ['Students', 'Instructors']);
  ctx.uwLoadReadsStop_();

  // Verify buildUnifiedStudentProfile_ performs two-stage recusal check
  const bridgeSrc = readApp('EvaluationBridge.gs');
  assert(bridgeSrc.includes("readGradReviewPublicTables_({ tabs: ['gradStudents', 'gradInstructors'] })"), 'Stage 1 reads only Students and Instructors');
  assert(bridgeSrc.includes("readGradReviewPublicTables_({ tabs: ['gradReviews'] })"), 'Stage 2 reads Reviews only when preAccess.allowed');
  assert(bridgeSrc.includes("readGradReviewPublicTables_({ tabs: ['gradCourseFeedback', 'gradFeedbackRecords'] })"), 'Stage 3 reads feedback tabs only when still allowed after Reviews check');
});

// ---------------------------------------------------------------------------
// 6. StudentProgressService: readAdvisingTabObjects_ is strictly read-only
// ---------------------------------------------------------------------------
test('AX1-TA6: readAdvisingTabObjects_ never calls insertSheet or ensureSheetHeaderColumns_ on reads', () => {
  let insertCalls = 0;
  let ensureHeaderCalls = 0;
  const todoSh = makeSheet('GPA_Todo_Items', ['Todo_ID', 'Status'], [['T1', 'OPEN']]);
  const grSs = {
    getId: () => 'gr-ss-id',
    getSheetByName: (n) => (n === 'GPA_Todo_Items' ? todoSh : null),
    insertSheet() { insertCalls++; return todoSh; }
  };
  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Set,
    SpreadsheetApp: { openById: () => grSs }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Config.gs'), ctx);
  vm.runInContext(readApp('StudentProgressService.gs'), ctx);
  ctx.ensureSheetHeaderColumns_ = () => { ensureHeaderCalls++; return []; };

  ctx.uwLoadReadsStart_();
  const rows1 = ctx.readAdvisingTabObjects_('GPA_Todo_Items', { GRAD_REVIEW_SPREADSHEET_ID: 'gr-ss-id' });
  assert.strictEqual(rows1.length, 1);
  const missing = ctx.readAdvisingTabObjects_('Missing_Optional_Tab', { GRAD_REVIEW_SPREADSHEET_ID: 'gr-ss-id' });
  assert.strictEqual(missing.length, 0);
  assert.strictEqual(insertCalls, 0, 'Read path never inserts missing advising tabs');
  assert.strictEqual(ensureHeaderCalls, 0, 'Read path never calls ensureSheetHeaderColumns_');

  // Second read in same load hits externalTabs cache
  const callsBefore = todoSh.getValuesCalls;
  const rows2 = ctx.readAdvisingTabObjects_('GPA_Todo_Items', { GRAD_REVIEW_SPREADSHEET_ID: 'gr-ss-id' });
  assert.strictEqual(rows2.length, 1);
  assert.strictEqual(todoSh.getValuesCalls, callsBefore, 'Second readAdvisingTabObjects_ hits externalTabs cache');
  ctx.uwLoadReadsStop_();
});

// ---------------------------------------------------------------------------
// 7. LaunchService: getRosterFreshnessSummary reuses preloaded tabs & defers getTab_
// ---------------------------------------------------------------------------
test('AX1-TA7: getRosterFreshnessSummary reuses preloaded tabs with 0 extra reads/opens', () => {
  let openCalls = 0;
  let readTabCalls = 0;
  let getTabCalls = 0;
  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error, Set,
    CONFIG: {
      ACTIVE_CYCLE_ID: '2027-28',
      GRAD_REVIEW_WEB_APP_URL: 'https://gr.example',
      TABS: { INCOMING_STUDENTS: 'Incoming_Students', APPLICATIONS: 'Applications', STUDENT_FUNDING_LEDGER: 'Student_Funding_Ledger' }
    },
    SHEET_SCHEMAS_: { Incoming_Students: ['Cycle_ID', 'Email_Or_Pending_ID', 'Merged_To_GradReview_At'] },
    assertAdmin_: () => 'gpc@uw.edu',
    getSettings_: () => ({ ACTIVE_CYCLE_ID: '2027-28', GRAD_REVIEW_WEB_APP_URL: 'https://gr.example' }),
    getActiveCycleRow_: () => ({ Cycle_ID: '2027-28' }),
    getTab_: () => { getTabCalls++; return makeSheet('Incoming_Students', [], []); },
    readTabObjects_: () => { readTabCalls++; return []; },
    SpreadsheetApp: { openById: () => { openCalls++; return {}; } }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('LaunchService.gs'), ctx);

  const summary = ctx.getRosterFreshnessSummary('2027-28', {
    settings: { ACTIVE_CYCLE_ID: '2027-28', GRAD_REVIEW_WEB_APP_URL: 'https://gr.example' },
    cycle: { Cycle_ID: '2027-28' },
    gradStudents: [{ Email: 'stu1@uw.edu', Status: 'ACTIVE', Updated_At: '2027-01-10T00:00:00Z' }],
    gradError: '',
    incomingAll: [{ _rowNumber: 2, Cycle_ID: '2027-28', Email_Or_Pending_ID: 'newbie@uw.edu', Funded_AU: 'YES', Merged_To_GradReview_At: '' }],
    applications: [{ Cycle_ID: '2027-28', Student_Email: 'stu1@uw.edu', Status: 'SUBMITTED' }],
    fundingLedger: []
  });

  assert.strictEqual(summary.gradReviewActiveCount, 1);
  assert.strictEqual(summary.missingIncomingFundedCount, 1);
  assert.strictEqual(openCalls, 0, 'Preloaded gradStudents skips SpreadsheetApp.openById');
  assert.strictEqual(readTabCalls, 0, 'Preloaded tables skip all readTabObjects_ calls');
  assert.strictEqual(getTabCalls, 0, 'Zero newly merged rows skips getTab_(INCOMING_STUDENTS)');
});

// ---------------------------------------------------------------------------
// 8. Workbench: Annual_Offers folded into getWorkbenchData & hydrated in WorkbenchPage
// ---------------------------------------------------------------------------
test('AX1-TA8: Workbench folds Annual_Offers into getWorkbenchData and avoids extra RPC when present', () => {
  const sasSrc = readApp('StudentAppService.gs');
  const wbHtml = readApp('WorkbenchPage.html');
  assert(sasSrc.includes('summarizeAnnualOffersForWorkbench_(aoRows, targetCycle)'), 'buildWorkbenchData_ summarizes Annual_Offers');
  assert(sasSrc.includes('annualOffers: annualOffers,'), 'buildWorkbenchData_ returns annualOffers');
  assert(wbHtml.includes('if (Array.isArray(d.annualOffers))'), 'applyWorkbenchData hydrates annualOffers directly');
  assert(wbHtml.includes('if (!Array.isArray(d.annualOffers)) loadAnnualOffers();'), 'applyWorkbenchData only calls loadAnnualOffers when omitted');
});

// ===========================================================================
// Wave AX Part 2: Sheets API v4 batchGet, short-row normalization, extended ?timing=1
// ===========================================================================
test('AX2-TA1: appsscript.json enables Sheets v4 advanced service with zero new OAuth scopes', () => {
  const manifest = JSON.parse(readApp('appsscript.json'));
  const svcs = (manifest.dependencies && manifest.dependencies.enabledAdvancedServices) || [];
  const sheetsSvc = svcs.find(s => s.userSymbol === 'Sheets' && s.serviceId === 'sheets' && s.version === 'v4');
  assert(sheetsSvc, 'Sheets v4 advanced service declared in appsscript.json');
  assert(manifest.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets'), 'spreadsheets scope already present');
});

test('AX2-TA2: uwLoadReadsPreload_ batches Master tabs, normalizes short rows, skips missing/incomplete tabs, and handles fallback', () => {
  const cache = makeFakeCache();
  let batchGetCalls = 0;
  let lastBatchArgs = null;
  let getMetaCalls = 0;
  let ssOpenCalls = 0;
  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    CacheService: { getScriptCache: () => cache },
    SpreadsheetApp: {
      openById: () => { ssOpenCalls++; return makeSpreadsheet('MASTER_ID', {}); },
      getActiveSpreadsheet: () => makeSpreadsheet('MASTER_ID', {})
    },
    Sheets: {
      Spreadsheets: {
        get: (id, opts) => {
          getMetaCalls++;
          assert.strictEqual(opts.fields, 'sheets.properties(sheetId,title)');
          return {
            sheets: [
              { properties: { title: 'Courses' } },
              { properties: { title: 'Assignments' } },
              { properties: { title: 'Incomplete_Tab' } }
            ]
          };
        },
        Values: {
          batchGet: (id, params) => {
            batchGetCalls++;
            lastBatchArgs = { id, params };
            return {
              valueRanges: [
                {
                  // Short trailing row (missing trailing columns)
                  values: [
                    ['Course_Code', 'Subfield', 'Title', 'Quarters_Offered', 'Summer_Only', 'Job_Description', 'Raw_Course_Eligibility', 'Other_Criteria', 'Lead_Instructors', 'Active', 'Cycle_ID', 'Updated_At', 'Updated_By'],
                    ['ANTH 101', 'ANTH', 'Intro'] // intentionally short!
                  ]
                },
                {
                  values: [
                    ['Assignment_ID', 'Cycle_ID', 'Quarter', 'Course_Code', 'Slot_Index', 'TA_Email', 'TA_Name', 'Instructor_Email', 'Instructor_Name', 'Schedule_Sections', 'Assignment_Status', 'GPC_Notes', 'Timesheet_File_ID', 'Timesheet_URL', 'Job_Desc_Status', 'Job_Desc_File_ID', 'Job_Desc_URL', 'Eval_ID', 'Eval_Status', 'Eval_PDF_URL', 'Offer_Token', 'Offer_Sent_At', 'Offer_Response_At', 'Offer_Decline_Reason', 'Last_Updated_At'],
                    ['A1', '2027-28', 'AUT27', 'ANTH 101']
                  ]
                },
                {
                  // Missing expected schema columns -> must NOT be cached into kept
                  values: [['Only_One_Col'], ['x']]
                }
              ]
            };
          }
        }
      }
    },
    Session: { getActiveUser: () => ({ getEmail: () => 'gpc@uw.edu' }) }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Config.gs'), ctx);
  vm.runInContext("CONFIG.MASTER_SPREADSHEET_ID = 'MASTER_ID'; SHEET_SCHEMAS_.Incomplete_Tab = ['Only_One_Col', 'Missing_Required_Col'];", ctx);

  ctx.uwTimingStart_();
  ctx.uwLoadReadsStart_();
  const res = ctx.uwLoadReadsPreload_(null, ['Courses', 'Assignments', 'Optional_Missing_Tab', 'Incomplete_Tab'], { label: 'Master batchGet' });

  assert.strictEqual(res.ok, true);
  assert.strictEqual(batchGetCalls, 1, 'Single batchGet HTTP call for all existing tabs');
  assert.strictEqual(getMetaCalls, 1, 'Sheet titles fetched once and cached');
  assert.strictEqual(ssOpenCalls, 0, 'Zero SpreadsheetApp.openById calls during batchGet preload');
  assert.deepStrictEqual(Array.from(lastBatchArgs.params.ranges), ["'Courses'", "'Assignments'", "'Incomplete_Tab'"], 'Missing optional tab omitted from batchGet ranges');
  assert.strictEqual(lastBatchArgs.params.valueRenderOption, 'UNFORMATTED_VALUE');
  assert.strictEqual(lastBatchArgs.params.dateTimeRenderOption, 'FORMATTED_STRING');
  assert(res.missing.includes('Optional_Missing_Tab'), 'Reports missing optional tab');
  assert(!res.loaded.includes('Incomplete_Tab'), 'Tab missing schema columns is skipped so getTab_ can repair it');

  // Verify short trailing rows normalize to '' (never undefined)
  const courses = ctx.readTabObjects_('Courses');
  assert.strictEqual(courses.length, 1);
  assert.strictEqual(courses[0].Course_Code, 'ANTH 101');
  assert.strictEqual(courses[0].Lead_Instructors, '', 'Short trailing cell normalized to empty string');
  assert.strictEqual(courses[0].Active, '', 'Short trailing cell normalized to empty string');
  assert.strictEqual(ssOpenCalls, 0, 'Reading preloaded Courses never opens SpreadsheetApp');

  // External preload with A1 column range pruning
  ctx.Sheets.Spreadsheets.get = () => ({ sheets: [{ properties: { title: 'Students' } }, { properties: { title: 'Reviews' } }] });
  ctx.Sheets.Spreadsheets.Values.batchGet = (id, params) => {
    batchGetCalls++;
    lastBatchArgs = { id, params };
    return {
      valueRanges: [
        { values: [['Email', 'Name'], ['stu@uw.edu', 'Maya']] },
        { values: [['Review_ID', 'Status'], ['AR-1', 'PROGRAM_PENDING']] }
      ]
    };
  };
  const extRes = ctx.uwLoadReadsPreload_('GRAD_ID', [{ tab: 'Students', range: 'A:T' }, { tab: 'Reviews', range: 'A:N' }], { label: 'Graduate Review' });
  assert.strictEqual(extRes.ok, true);
  assert.deepStrictEqual(Array.from(lastBatchArgs.params.ranges), ["'Students'!A:T", "'Reviews'!A:N"], 'Pruned A1 ranges passed verbatim');
  const cachedStu = ctx.uwGetExternalTabCache_('GRAD_ID', 'Students');
  assert.strictEqual(cachedStu.length, 1);
  assert.strictEqual(cachedStu[0].Email, 'stu@uw.edu');

  const timing = ctx.uwTimingReport_();
  assert(timing.reads.some(r => r.batched === true && r.tab.includes('Master batchGet')), 'Timing records batched Master read');
  ctx.uwLoadReadsStop_();

  // Error fallback invalidates title cache and returns ok: false
  ctx.uwLoadReadsStart_();
  ctx.Sheets.Spreadsheets.Values.batchGet = () => { throw new Error('Simulated 400'); };
  const errRes = ctx.uwLoadReadsPreload_('GRAD_ID', ['Students']);
  assert.strictEqual(errRes.ok, false);
  ctx.uwLoadReadsStop_();
});

test('AX2-TA3: Extended ?timing=1 wired into StudentProfilePage, CurationPage, StudentApplyPage and their services', () => {
  ['StudentProfilePage.html', 'CurationPage.html', 'StudentApplyPage.html'].forEach(file => {
    const html = readApp(file);
    assert(html.includes('getTaLoadTimingScript_(showTiming, Date.now() - requestStartedAt)'), file + ' embeds timing script');
    assert(html.includes('window.uwShowLoadTiming'), file + ' invokes uwShowLoadTiming');
  });
  assert(readApp('EvaluationBridge.gs').includes('profile.timing = typeof uwTimingReport_'), 'getUnifiedStudentProfile returns timing');
  assert(readApp('StudentProgressService.gs').includes('dir.timing = typeof uwTimingReport_'), 'getUnifiedStudentDirectory returns timing');
  assert(readApp('FacultyUpdateService.gs').includes('timing: typeof uwTimingReport_'), 'getCurationQueueData returns timing');
  assert(readApp('StudentAppService.gs').includes('timing: isAdmin && typeof uwTimingReport_'), 'getStudentApplicationData returns timing for admins');
});

// ===========================================================================
// Wave AX Part 3: Version-keyed gzipped snapshots, inline bootstrap, pre-warmer, lazy render
// ===========================================================================
test('AX3-TA1: DATA_VERSION bumps on writes and isolates snapshot keys by viewer tier', () => {
  const cache = makeFakeCache();
  const props = makeFakeProps();
  const settingsSheet = makeSheet('Settings', ['Setting_Key', 'Value', 'Description'], [
    ['ACTIVE_CYCLE_ID', '2027-28', 'Active'],
    ['GPC_EMAIL', 'gpc@uw.edu', 'GPC'],
    ['GPA_EMAIL', 'gpa@uw.edu', 'GPA']
  ]);
  const coursesSheet = makeSheet('Courses', ['Course_Code', 'Title'], [['ANTH 101', 'Intro']]);
  const masterSs = makeSpreadsheet('master-id', { Settings: settingsSheet, Courses: coursesSheet });

  const ctx = {
    console, Date, JSON, Object, Array, String, Number, Boolean, Math, RegExp, Error,
    CacheService: { getScriptCache: () => cache },
    PropertiesService: { getScriptProperties: () => props },
    SpreadsheetApp: {
      openById: () => masterSs,
      getActiveSpreadsheet: () => masterSs
    },
    Session: { getActiveUser: () => ({ getEmail: () => 'gpc@uw.edu' }) }
  };
  vm.createContext(ctx);
  vm.runInContext(readApp('Config.gs'), ctx);

  assert.strictEqual(ctx.uwGetDataVersion_(), '1', 'DATA_VERSION initializes to 1');
  assert.strictEqual(ctx.uwViewerCacheTier_('gpc@uw.edu', { GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu' }), 'gpc');
  assert.strictEqual(ctx.uwViewerCacheTier_('gpa@uw.edu', { GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu' }), 'gpa');
  assert.strictEqual(ctx.uwViewerCacheTier_('chair@uw.edu', { GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu' }), 'admin');

  const testSettings = { GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu' };
  const kGpc1 = ctx.uwViewSnapshotKey_('launch', '2027-28', 'gpc');
  const kAdmin1 = ctx.uwViewSnapshotKey_('launch', '2027-28', 'admin');
  assert.notStrictEqual(kGpc1, kAdmin1, 'GPC and admin snapshot keys are strictly isolated');

  ctx.uwPutViewSnapshot_('launch', '2027-28', 'gpc@uw.edu', testSettings, { ok: true, big: 'X'.repeat(95000) }, 300);
  assert.strictEqual(ctx.uwGetViewSnapshot_('launch', '2027-28', 'chair@uw.edu', testSettings), null, 'Admin never receives GPC snapshot');
  const gotGpc = ctx.uwGetViewSnapshot_('launch', '2027-28', 'gpc@uw.edu', testSettings);
  assert(gotGpc && gotGpc.big.length === 95000, 'Multi-chunk (>88KB) snapshot round-trips cleanly');

  // Corrupt/missing chunk returns null gracefully
  const chunkKey = Object.keys(cache.store).find(k => k.endsWith('_1'));
  assert(chunkKey, 'Over-88KB payload creates chunk _1');
  delete cache.store[chunkKey];
  assert.strictEqual(ctx.uwGetViewSnapshot_('launch', '2027-28', 'gpc@uw.edu', testSettings), null, 'Missing chunk falls back to null');

  // Re-store and verify writes bump DATA_VERSION -> instant zero-staleness invalidation
  ctx.uwPutViewSnapshot_('launch', '2027-28', 'gpc@uw.edu', testSettings, { fresh: true }, 300);
  assert.strictEqual(ctx.uwGetViewSnapshot_('launch', '2027-28', 'gpc@uw.edu', testSettings).fresh, true);
  ctx.upsertSetting_('ACTIVE_CYCLE_ID', '2028-29', 'Next');
  assert.strictEqual(ctx.uwGetDataVersion_(), '2', 'upsertSetting_ bumps DATA_VERSION');
  assert.strictEqual(ctx.uwGetViewSnapshot_('launch', '2027-28', 'gpc@uw.edu', testSettings), null, 'Version bump instantly invalidates prior snapshot');

  ctx.appendTabObject_('Courses', { Course_Code: 'ANTH 201', Title: 'Bio' });
  assert.strictEqual(ctx.uwGetDataVersion_(), '3', 'appendTabObject_ bumps DATA_VERSION');

  ctx.writeCellByHeader_(coursesSheet, 2, 'Title', 'Intro Updated');
  assert.strictEqual(ctx.uwGetDataVersion_(), '4', 'writeCellByHeader_ bumps DATA_VERSION');

  // Business-hours window (America/Los_Angeles M-F 07:00-18:59)
  assert.strictEqual(ctx.uwIsPacificBusinessHours_(new Date('2026-12-09T18:00:00Z')), true, 'Wed 10 AM PST is business hours');
  assert.strictEqual(ctx.uwIsPacificBusinessHours_(new Date('2026-12-09T06:00:00Z')), false, 'Tue 10 PM PST is outside business hours');
  assert.strictEqual(ctx.uwIsPacificBusinessHours_(new Date('2026-12-13T18:00:00Z')), false, 'Sun 10 AM PST is outside business hours');
});

test('AX3-TA2: Inline bootstrap ordering, tooltip caching, slimmed payloads, lazy Workbench tabs, and pre-warmer', () => {
  const webGs = readApp('WebApp.gs');
  assert(webGs.includes('function uwSafeJsonForScript_('), 'WebApp defines uwSafeJsonForScript_');
  assert(webGs.includes('tpl.bootstrapJson'), 'WebApp embeds bootstrapJson in doGet');
  assert(webGs.includes('var tipW=240,tipH='), 'initTooltips caches tooltip dimensions off mousemove');

  const launchGs = readApp('LaunchService.gs');
  assert(launchGs.includes('uwGetViewSnapshot_') && launchGs.includes('uwPutViewSnapshot_'), 'getLaunchDashboardData reads/writes snapshot cache');
  assert(launchGs.includes('function runBusinessHoursPrewarm_('), 'LaunchService defines runBusinessHoursPrewarm_');
  assert(launchGs.includes('function installBusinessHoursPrewarmTrigger('), 'LaunchService defines installBusinessHoursPrewarmTrigger');
  assert(launchGs.includes('function removeBusinessHoursPrewarmTrigger('), 'LaunchService defines removeBusinessHoursPrewarmTrigger');

  const appGs = readApp('StudentAppService.gs');
  assert(appGs.includes("uwGetViewSnapshot_('workbench'"), 'getWorkbenchData reads/writes snapshot cache');

  ['LaunchPage.html', 'WorkbenchPage.html'].forEach(file => {
    const html = readApp(file);
    const commonPos = html.indexOf('getTaUiCommonScript_()');
    const bootPos = html.indexOf('id="uw-bootstrap"');
    const timingPos = html.indexOf('getTaLoadTimingScript_(');
    const mainScriptPos = html.search(/\r?\n  <script>\r?\n/);
    assert(commonPos > 0 && bootPos > 0 && timingPos > 0 && mainScriptPos > 0, file + ' contains all bootstrap/timing blocks');
    assert(commonPos < mainScriptPos && bootPos < mainScriptPos, file + ' places common and bootstrap scripts BEFORE main <script>');
    assert(/getTaLoadTimingScript_\(showTiming, Date\.now\(\) - requestStartedAt\) \?>\r?\n<\/body>/.test(html), file + ' keeps timing script last');
    assert(html.includes('bypassCache'), file + ' supports bypassCache on Refresh/reloads');
  });

  const wbHtml = readApp('WorkbenchPage.html');
  assert(wbHtml.includes('WB_JD_STATUS_BY_ASG_ID') && wbHtml.includes('WB_EVAL_STATUS_BY_ASG_ID'), 'Workbench uses O(1) assignment lookup maps');
  assert(wbHtml.includes('WB_TAB_RENDERED') && wbHtml.includes('function ensureWorkbenchTabRendered('), 'Workbench lazy-renders secondary tabs');
});

// ===========================================================================
// Wave AX Part 4: Staging-folder deploy-time HTML/CSS/JS minification
// ===========================================================================
test('AX4-TA1: Staging minifier preserves scriptlets, URLs, regexes, template literals, calc(), and <pre>', () => {
  const minifier = require(path.join(APP_DIR, '..', 'scripts', 'clasp-push-minified.js'));
  const sample = [
    '<!DOCTYPE html><html><head><style>',
    '  /* comment to strip */',
    '  .box { width: calc(100% - 24px); content: "/* keep */"; }',
    '  @media (max-width: 600px) and (min-width: 300px) { .box { margin: 0; } }',
    '</style></head><body>',
    '  <!-- HTML comment to strip -->',
    '  <?!= renderTaAdminNav_("launch", viewerEmail) ?>',
    '  <pre>  keep   spaces\n    and lines  </pre>',
    '  <script id="uw-bootstrap" type="application/json"><?!= bootstrapJson ?></script>',
    '  <script>',
    '    // line comment to strip',
    '    const url = "https://script.google.com/a/macros/uw.edu/s/abc/exec?a=1&b=2";',
    '    const re = /^https?:\\/\\/[^\\s"\'<>]+$/i;',
    '    const tpl = `line1\n      indented ${1 + 2} /* keep in tpl */`;',
    '    const sum = a + ++b;',
    '    const str = 123 .toString();',
    '    /* block comment',
    '       spanning lines */',
    '    function greet(x) { return x / 2; }',
    '  </script>',
    '</body></html>'
  ].join('\n');

  const out = minifier.minifyHtmlTemplate(sample);
  const check = minifier.verifyMinifiedHtml('sample.html', sample, out);
  assert.strictEqual(check.scriptlets, 2, 'All Apps Script scriptlets preserved');
  assert.strictEqual(check.scriptsVerified, 1, 'Executable script verified with vm.Script');
  assert(out.includes('calc(100% - 24px)'), 'CSS calc() subtraction spacing preserved');
  assert(out.includes('content:"/* keep */"'), 'CSS quoted comment-like string preserved');
  assert(out.includes('and (min-width:300px)'), 'CSS media query `and (` space preserved');
  assert(!out.includes('HTML comment to strip'), 'HTML comments stripped');
  assert(!out.includes('line comment to strip'), 'JS line comments stripped');
  assert(out.includes('<pre>  keep   spaces\n    and lines  </pre>'), '<pre> whitespace preserved verbatim');
  assert(out.includes('https://script.google.com/a/macros/uw.edu/s/abc/exec?a=1&b=2'), 'URLs inside JS strings preserved');
  assert(out.includes('/^https?:\\/\\/[^\\s"\'<>]+$/i'), 'Regex literals preserved');
  assert(out.includes('`line1\n      indented ${1 + 2} /* keep in tpl */`'), 'Template literals preserved verbatim');
  assert(out.includes('a+ ++b'), 'Adjacent plus operator spacing preserved');
  assert(out.includes('123 .toString()'), 'Numeric literal member access space preserved');
});

test('AX4-TA2: buildStagingDir minifies all 12 real TA Allocation HTML templates cleanly (>200 KB saved, zero source edits)', () => {
  const os = require('os');
  const minifier = require(path.join(APP_DIR, '..', 'scripts', 'clasp-push-minified.js'));
  const tmpBuild = path.join(os.tmpdir(), 'uw-ta-ax4-test-' + Date.now());
  try {
    const report = minifier.buildStagingDir({ appDir: APP_DIR, buildDir: tmpBuild });
    assert.strictEqual(report.htmlFiles.length, 12, 'All 12 TA Allocation HTML templates minified & verified');
    assert(report.totalSavedHtml > 200 * 1024, 'Saves >200 KB across TA Allocation HTML templates (saved ' + report.totalSavedHtml + ' bytes)');
    assert(!fs.existsSync(path.join(tmpBuild, 'tests')), 'Staging directory excludes tests/');
    assert(fs.existsSync(path.join(tmpBuild, 'appsscript.json')) && fs.existsSync(path.join(tmpBuild, '.clasp.json')), 'Staging directory includes appsscript.json and .clasp.json');
  } finally {
    fs.rmSync(tmpBuild, { recursive: true, force: true });
  }
});

console.log('\n' + (failed ? (failed + ' WAVE AX TEST(S) FAILED, ' + passed + ' passed.') : ('ALL ' + passed + ' TA ALLOCATION WAVE AX TESTS PASSED.')));
process.exit(failed ? 1 : 0);
