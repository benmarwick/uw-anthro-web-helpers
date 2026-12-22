'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP_DIR = path.resolve(__dirname, '..');
const cfg = require(path.join(APP_DIR, 'Config.gs'));
const stu = require(path.join(APP_DIR, 'StudentAppService.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS: ' + name);
    passed++;
  } catch (err) {
    console.error('  FAIL: ' + name);
    console.error('       ', err.stack || err.message);
    failed++;
  }
}

function createInMemorySheet(headers, initialObjs) {
  const rows = [headers.slice()];
  (initialObjs || []).forEach(obj => {
    rows.push(headers.map(h => (obj && obj[h] !== undefined && obj[h] !== null ? obj[h] : '')));
  });
  return {
    getLastRow: () => rows.length,
    getLastColumn: () => headers.length,
    getRange: (r, c, numR, numC) => ({
      getValues: () => {
        const out = [];
        for (let i = 0; i < numR; i++) {
          const row = rows[r - 1 + i] || [];
          out.push(row.slice(c - 1, c - 1 + numC));
        }
        return out;
      },
      setValues: (vals) => {
        for (let i = 0; i < vals.length; i++) {
          const ri = r - 1 + i;
          while (rows.length <= ri) rows.push(new Array(headers.length).fill(''));
          for (let j = 0; j < vals[i].length; j++) {
            rows[ri][c - 1 + j] = vals[i][j];
          }
        }
      },
      setValue: (v) => {
        const ri = r - 1;
        while (rows.length <= ri) rows.push(new Array(headers.length).fill(''));
        rows[ri][c - 1] = v;
      }
    }),
    appendRow: (arr) => {
      const padded = headers.map((_, i) => (arr[i] !== undefined ? arr[i] : ''));
      rows.push(padded);
    },
    deleteRow: (r) => {
      rows.splice(r - 1, 1);
    },
    toObjects: () => rows.slice(1).map((r, idx) => {
      const o = { _rowNumber: idx + 2 };
      headers.forEach((h, i) => { o[h] = r[i] !== undefined ? r[i] : ''; });
      return o;
    })
  };
}

function extractClientScript(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert(m, 'Could not find <script> block in ' + htmlPath);
  return m[1].replace(/<\?[\s\S]*?\?>/g, '""');
}

console.log('Running Workbench Same-Field Override Pool & Atomic Vacate Test Suite...\n');

test('1. normalizeVacateCourseCodes_ deduplicates, trims, and never includes destination course', () => {
  assert.deepStrictEqual(stu.normalizeVacateCourseCodes_(null, 'BIO A 351'), []);
  assert.deepStrictEqual(
    stu.normalizeVacateCourseCodes_(['ARCHY 469', 'archy469', ' BIO A 351 ', '', 'ANTH 210'], 'BIO A 351'),
    ['ARCHY 469', 'ANTH 210']
  );
});

test('2. updateRankedCandidateStatus atomically assigns new slot AND vacates old quarter slot back to waitlist', () => {
  const sheets = {
    Cycles: createInMemorySheet(cfg.SHEET_SCHEMAS_.Cycles, [
      { Cycle_ID: '2027-28', Academic_Year: '2027-28', Quarter_AU: 'AUT27', Quarter_WI: 'WIN28', Quarter_SP: 'SPR28', Status: 'ACTIVE' }
    ]),
    Applications: createInMemorySheet(cfg.SHEET_SCHEMAS_.Applications, [
      { Cycle_ID: '2027-28', Student_Email: 'bio_fb@uw.edu', First_Name: 'Bio', Last_Name: 'Fallback', Program: 'Biological Anthropology PhD', Status: 'SUBMITTED' },
      { Cycle_ID: '2027-28', Student_Email: 'open1@uw.edu', First_Name: 'Open', Last_Name: 'Holder', Program: 'Biological Anthropology PhD', Status: 'SUBMITTED' }
    ]),
    Ranked_Applicants: createInMemorySheet(cfg.SHEET_SCHEMAS_.Ranked_Applicants, [
      {
        Cycle_ID: '2027-28', Quarter: 'AUT27', Course: 'BIO A 351', Rank: 1,
        Applicant_Name: 'Open Holder', Email: 'open1@uw.edu', Program: 'Biological Anthropology PhD',
        Appointment_Status: 'Appoint', Assignment_Type: 'Open Pool', Credential_Strength: 'Prior TA History', Guaranteed_Funding: 'No'
      },
      {
        Cycle_ID: '2027-28', Quarter: 'AUT27', Course: 'ARCHY 469', Rank: 1,
        Applicant_Name: 'Bio Fallback', Email: 'bio_fb@uw.edu', Program: 'Biological Anthropology PhD',
        Appointment_Status: 'Appoint', Assignment_Type: 'Guaranteed (Fallback)', Credential_Strength: 'Open Eligibility (No ASE Criteria)', Guaranteed_Funding: 'Yes'
      }
    ]),
    Assignments: createInMemorySheet(cfg.SHEET_SCHEMAS_.Assignments, [
      {
        Assignment_ID: 'ASG-2027-28-BIOA351-AU-1', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'BIO A 351',
        Slot_Index: 1, TA_Name: 'Open Holder', TA_Email: 'open1@uw.edu', TA_Program: 'Biological Anthropology PhD',
        Guaranteed_Funding_Quarter: 'No', Credential_Strength: 'Prior TA History', Assignment_Source: 'Open Pool', Assignment_Status: 'PROPOSED'
      },
      {
        Assignment_ID: 'ASG-2027-28-ARCHY469-AU-1', Cycle_ID: '2027-28', Quarter: 'AUT27', Course_Code: 'ARCHY 469',
        Slot_Index: 1, TA_Name: 'Bio Fallback', TA_Email: 'bio_fb@uw.edu', TA_Program: 'Biological Anthropology PhD',
        Guaranteed_Funding_Quarter: 'Yes', Credential_Strength: 'Open Eligibility (No ASE Criteria)', Assignment_Source: 'Guaranteed (Fallback)', Assignment_Status: 'PROPOSED'
      }
    ]),
    Assignment_Decision_Log: createInMemorySheet(cfg.SHEET_SCHEMAS_.Assignment_Decision_Log, []),
    Audit_Log: createInMemorySheet(cfg.SHEET_SCHEMAS_.Audit_Log, []),
    Courses: createInMemorySheet(cfg.SHEET_SCHEMAS_.Courses, [
      { Course_Code: 'BIO A 351', Title: 'Evolutionary Medicine' },
      { Course_Code: 'ARCHY 469', Title: 'Special Topics' }
    ]),
    Settings: createInMemorySheet(cfg.SHEET_SCHEMAS_.Settings, [])
  };

  const auditEntries = [];
  const ctx = {
    console, Date, Math, Object, Array, Set, Map, JSON, String, Number, Boolean, RegExp, Error,
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'gpc@uw.edu',
    getActiveCycleRow_: () => sheets.Cycles.toObjects()[0],
    getTab_: (name) => {
      if (!sheets[name]) sheets[name] = createInMemorySheet(['ID'], []);
      return sheets[name];
    },
    readTabObjects_: (name) => (sheets[name] ? sheets[name].toObjects() : []),
    appendTabObject_: (name, obj) => {
      const tab = sheets[name];
      const headers = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0];
      tab.appendRow(headers.map(h => (obj[h] !== undefined && obj[h] !== null ? obj[h] : '')));
    },
    logAudit_: (action, entityType, entityId, oldVal, newVal, details) => {
      auditEntries.push({ action, entityType, entityId, oldVal, newVal, details });
    },
    getWorkbenchData: () => ({ ok: true }),
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    SpreadsheetApp: { flush: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => '', setProperty: () => {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(APP_DIR, 'RankingEngine.gs'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(APP_DIR, 'StudentAppService.gs'), 'utf8'), ctx);
  ctx.getWorkbenchData = () => ({ ok: true });

  const res = ctx.updateRankedCandidateStatus({
    cycleId: '2027-28',
    courseCode: 'BIO A 351',
    quarter: 'AUT27',
    taEmail: 'bio_fb@uw.edu',
    taName: 'Bio Fallback',
    taProgram: 'Biological Anthropology PhD',
    credentialStrength: 'General Provisions Accommodation',
    guaranteedFundingQuarter: 'Yes',
    action: 'ASSIGN_SLOT',
    slotIndex: 1,
    vacateCourses: ['ARCHY 469', 'BIO A 351'],
    reasonNote: 'ASE Part I General Provisions #1/#2 same-field accommodation after instructor consultation.'
  });

  assert.strictEqual(res.ok, true);
  assert.deepStrictEqual(Array.from(res.vacatedCourses), ['ARCHY 469'], 'Must vacate ARCHY 469 and never vacate destination BIO A 351');

  const asgsAfter = sheets.Assignments.toObjects();
  assert.strictEqual(asgsAfter.length, 1, 'Old ARCHY 469 assignment row must be deleted, leaving only BIO A 351');
  assert.strictEqual(asgsAfter[0].Course_Code, 'BIO A 351');
  assert.strictEqual(asgsAfter[0].TA_Email, 'bio_fb@uw.edu');
  assert.strictEqual(asgsAfter[0].Guaranteed_Funding_Quarter, 'Yes');

  const rankedAfter = sheets.Ranked_Applicants.toObjects();
  const oldArchyRanked = rankedAfter.find(r => r.Course === 'ARCHY 469' && r.Email === 'bio_fb@uw.edu');
  const displacedOpen = rankedAfter.find(r => r.Course === 'BIO A 351' && r.Email === 'open1@uw.edu');
  assert.strictEqual(oldArchyRanked.Appointment_Status, 'Waitlist', 'Vacated ARCHY 469 row must return to Waitlist');
  assert.strictEqual(displacedOpen.Appointment_Status, 'Waitlist', 'Displaced Open Pool TA in BIO A 351 must return to Waitlist');

  const decisions = sheets.Assignment_Decision_Log.toObjects();
  assert.strictEqual(decisions.length, 2, 'Both ASSIGN_TO_SLOT (BIO A 351) and MOVE_TO_WAITLIST (ARCHY 469) must be logged');
  assert.strictEqual(decisions[0].Action_Type, 'ASSIGN_TO_SLOT');
  assert.strictEqual(decisions[0].Course_Code, 'BIO A 351');
  assert.strictEqual(decisions[1].Action_Type, 'MOVE_TO_WAITLIST');
  assert.strictEqual(decisions[1].Course_Code, 'ARCHY 469');
  assert(String(decisions[1].Reason_Note).includes('Moved to BIO A 351 Slot #1'), 'Vacate decision must link to destination course');
});

test('3. Client buildSameFieldFundedOverrideCandidates splits primary (Unplaced/Fallback) vs secondary (Same-field/Unavailable) without duplicating ranked rows', () => {
  const script = extractClientScript(path.join(APP_DIR, 'WorkbenchPage.html'));
  const sandbox = {
    console, Date, Math, Object, Array, Set, Map, JSON, String, Number, Boolean, RegExp, Error,
    setTimeout: () => 0,
    clearTimeout: () => {},
    window: { addEventListener: () => {}, location: { search: '', hash: '' } },
    document: { addEventListener: () => {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    localStorage: { getItem: () => null, setItem: () => {} },
    history: { replaceState: () => {} },
    google: { script: { run: { withSuccessHandler: () => ({ withFailureHandler: () => ({ getWorkbenchData: () => {}, getWorkbenchDataForCycle: () => {} }) }) } } }
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);

  const courseRow = { course: 'BIO A 351', prefix: 'BIO A', quarter: 'AUT27', quarterKey: 'AU' };
  const existingCandidates = [
    { Email: 'already_ranked@uw.edu', Applicant_Name: 'Already Ranked' }
  ];
  const fundingGrid = [
    { studentName: 'Already Ranked', studentEmail: 'already_ranked@uw.edu', program: 'Biological Anthropology PhD', verified: true, quarters: { AU: { funded: true, status: 'Field Match', courses: [] } } },
    { studentName: 'Bio Unplaced', studentEmail: 'bio_unp@uw.edu', program: 'Biological Anthropology PhD', verified: true, quarters: { AU: { funded: true, status: 'UNPLACED', courses: [] } } },
    { studentName: 'Bio Fallback', studentEmail: 'bio_fb@uw.edu', program: 'Biological Anthropology PhD', verified: true, quarters: { AU: { funded: true, status: 'Fallback', courses: ['ARCHY 469'] } } },
    { studentName: 'Bio SameField', studentEmail: 'bio_sf@uw.edu', program: 'Biological Anthropology PhD', verified: true, quarters: { AU: { funded: true, status: 'Field Match', courses: ['BIO A 201'] } } },
    { studentName: 'Bio Unavail', studentEmail: 'bio_unav@uw.edu', program: 'Biological Anthropology PhD', verified: true, quarters: { AU: { funded: true, status: 'UNPLACED', courses: [] } } },
    { studentName: 'Bio SpringOnly', studentEmail: 'bio_sp@uw.edu', program: 'Biological Anthropology PhD', verified: true, quarters: { AU: { funded: false, status: 'NONE', courses: [] }, SP: { funded: true, status: 'UNPLACED', courses: [] } } },
    { studentName: 'Archy Funded', studentEmail: 'archy@uw.edu', program: 'Archaeology PhD', verified: true, quarters: { AU: { funded: true, status: 'UNPLACED', courses: [] } } }
  ];
  const appByEmail = {
    'bio_unp@uw.edu': { Prior_TA_Count: 0, Seniority: 'Pre-comprehensive', Avail_AU: 'YES' },
    'bio_fb@uw.edu': { Prior_TA_Count: 7, Seniority: 'Obtained UW MA', Avail_AU: 'YES' },
    'bio_sf@uw.edu': { Prior_TA_Count: 1, Seniority: 'Pre-comprehensive', Avail_AU: 'YES' },
    'bio_unav@uw.edu': { Prior_TA_Count: 2, Seniority: 'PhD Candidate', Avail_AU: 'NO' }
  };
  const activeByEmailQ = {
    'bio_fb@uw.edu|AU': [{ Course_Code: 'ARCHY 469', Quarter: 'AUT27', Slot_Index: 1, Assignment_Status: 'PROPOSED' }],
    'bio_sf@uw.edu|AU': [{ Course_Code: 'BIO A 201', Quarter: 'AUT27', Slot_Index: 1, Assignment_Status: 'PROPOSED' }]
  };

  const out = sandbox.buildSameFieldFundedOverrideCandidates(
    courseRow, existingCandidates, fundingGrid, appByEmail, activeByEmailQ, [], ['PROPOSED'], {}
  );

  assert.deepStrictEqual(Array.from(out.primary.map(x => x.studentEmail)), ['bio_unp@uw.edu', 'bio_fb@uw.edu'],
    'Primary list must show Unplaced first, then Cross-Field Fallback');
  assert.deepStrictEqual(Array.from(out.secondary.map(x => x.studentEmail)), ['bio_sf@uw.edu', 'bio_unav@uw.edu'],
    'Secondary (behind compact toggle) must show Same-Field Placed first, then Unavailable');
  assert.strictEqual(out.all.some(x => x.studentEmail === 'already_ranked@uw.edu'), false, 'Must not duplicate already-ranked candidate');
  assert.strictEqual(out.all.some(x => x.studentEmail === 'bio_sp@uw.edu'), false, 'Must not include student funded only in a different quarter');
  assert.strictEqual(out.all.some(x => x.studentEmail === 'archy@uw.edu'), false, 'Must not include student from another subfield');
});

test('4. WorkbenchPage.html wires compact toggle and modal vacate-old-slot checkbox cleanly', () => {
  const wbHtml = fs.readFileSync(path.join(APP_DIR, 'WorkbenchPage.html'), 'utf8');
  assert(wbHtml.includes('id="poolDecisionVacateBox"'), 'Modal must include #poolDecisionVacateBox');
  assert(wbHtml.includes('id="chkPoolDecisionVacate"'), 'Modal must include #chkPoolDecisionVacate checkbox');
  assert(wbHtml.includes('function configurePoolDecisionVacateBox('), 'Must define configurePoolDecisionVacateBox');
  assert(wbHtml.includes('function toggleOverrideShowAll('), 'Must define toggleOverrideShowAll for compact toggle');
  assert(wbHtml.includes('Same-Field Guaranteed-Funding Students — Not Eligible Under Part II Criteria'), 'Must render clear General Provisions divider row');
  assert(wbHtml.includes('vacateCourses: vacateCourses'), 'confirmPoolDecision must forward vacateCourses to updateRankedCandidateStatus');
});

console.log('\nSummary: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
