/**
 * Wave AC Comprehensive Verification Suite (AC1–AC6, AC8–AC9 + V8 Global Scope + 12-HTML Guards).
 *
 * Covers:
 *   - AC1: EvalParser extractOeaDriveFileIds_, broadened extractOeaAcmScores_,
 *     parseOeaEvaluationsDetailedForRow_, EvaluationBridge reparseStudentOeaEvals 4 diagnostic branches,
 *     StudentProfilePage #oeaParseStatus feedback
 *   - AC2 + AC3: EvaluationBridge masterSheetLinks (#gid= URLs), StudentProfilePage #fundingLedgerEditGuide
 *     + Edit in Student_Funding_Ledger + Edit in Applications Sheet
 *   - AC4: FundingParser pre-matriculation offer-letter start-year fix (2022-23 vs phantom 2021-22),
 *     Matriculation Floor Guard, Incoming_Students fallback
 *   - AC5 + AC6 (Backend + GpaTodosPage): 12-column GPA_Meeting_Notes schema, validateGpaNoteAttachment_,
 *     uploadGpaNoteAttachment, autoSaveGpaMeetingNoteDraft in-place upsert, saveGpaMeetingNote promotion,
 *     markGpaNoteNoTodosNa idempotency, GpaTodosPage attachment chips
 *   - AC5 + AC6 + AC9 (StudentProfilePage VM): always-open <div class="card"> sections, Layers 1-3 auto-save /
 *     localStorage restore / post-save nudge, blank-note upload guard & attachment chips
 *   - AC8: JobDescriptionService Token fallback, missing-token diagnostic error, zero-ReferenceError
 *     instructor + TA submissions, JobDescriptionPage COMPLETED & TA_REVIEW_PENDING read-only + edit toggle
 *   - Guard 1: Combined Apps Script V8 global scope compile across all 23 .gs files
 *   - Guard 2: Visual, a11y, zero-Tufte, zero-999px, single-tooltip, Wave-D, and vm.Script across all 12 HTML pages
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');

const cfg = require(path.join(appDir, 'Config.gs'));
const evalParser = require(path.join(appDir, 'EvalParser.gs'));
const fundingParser = require(path.join(appDir, 'FundingParser.gs'));
const progressSvc = require(path.join(appDir, 'StudentProgressService.gs'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS:', name);
    passed++;
  } catch (err) {
    console.error('  FAIL:', name);
    console.error('       ', err && err.stack ? err.stack : err);
    failed++;
  }
}

function makeMockElement(id, tagName) {
  const classes = new Set();
  const attrs = {};
  return {
    id: id || '',
    tagName: (tagName || 'DIV').toUpperCase(),
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    checked: false,
    files: [],
    style: {},
    className: '',
    dataset: {},
    children: [],
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (x, force) => {
        if (force === undefined) {
          if (classes.has(x)) { classes.delete(x); return false; }
          classes.add(x); return true;
        }
        if (force) classes.add(x); else classes.delete(x);
        return Boolean(force);
      },
      contains: (x) => classes.has(x)
    },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    focus: () => {},
    scrollIntoView: () => {},
    closest: () => null
  };
}

console.log('Running Wave AC Verification Suite...\n');

// ---------------------------------------------------------------------------
// 1. AC1: EvalParser Detailed Parsing + EvaluationBridge 4 Diagnostic Branches + Profile UI
// ---------------------------------------------------------------------------
test('AC1: extractOeaDriveFileIds_, broadened extractOeaAcmScores_, parseOeaEvaluationsDetailedForRow_, reparseStudentOeaEvals 4 diagnostic branches, Profile #oeaParseStatus', () => {
  // Raw IDs + full Drive URLs
  const ids = evalParser.extractOeaDriveFileIds_(
    '1AbCdEfGhIjKlMnOpQrStUvWxYz, https://drive.google.com/file/d/2XyZaBcDeFgHiJkLmNoPqRsTuV/view?usp=sharing https://drive.google.com/open?id=3MnOpQrStUvWxYzAbCdEfGhIjK'
  );
  assert.deepStrictEqual(ids, [
    '1AbCdEfGhIjKlMnOpQrStUvWxYz',
    '2XyZaBcDeFgHiJkLmNoPqRsTuV',
    '3MnOpQrStUvWxYzAbCdEfGhIjK'
  ]);

  // Broadened Quarter: and top-of-doc quarter parsing without literal Term:
  const qPrefixText = [
    'Quarter: Autumn 2025',
    'Course: ANTH 302 Medical Anthropology',
    'Adjusted Combined Median: 4.7'
  ].join('\n');
  const qRes = evalParser.extractOeaAcmScores_(qPrefixText);
  assert.strictEqual(qRes.length, 1);
  assert.strictEqual(qRes[0].quarterCode, 'AUT25');
  assert.strictEqual(qRes[0].courseCode, 'ANTH 302');
  assert.strictEqual(qRes[0].adjustedMedian, 4.7);

  const topDocText = 'UW Course Evaluation Report\nSpring 2025\nARCHY 205 Principles of Archaeology\nAdjusted Combined Median: 4.4';
  const topRes = evalParser.extractOeaAcmScores_(topDocText);
  assert.strictEqual(topRes.length, 1);
  assert.strictEqual(topRes[0].quarterCode, 'SPR25');
  assert.strictEqual(topRes[0].courseCode, 'ARCHY 205');
  assert.strictEqual(topRes[0].adjustedMedian, 4.4);

  // parseOeaEvaluationsDetailedForRow_ tracks errors, noMatchFiles, and writes OEA_Evals_JSON
  const writes = [];
  const headers = ['Student_Email', 'OEA_File_IDs', 'OEA_Mean_ACM'];
  const mockTab = {
    getLastColumn: () => headers.length,
    getRange: (r, c) => ({
      getValues: () => [headers],
      setValue: (v) => writes.push({ r, c, v })
    })
  };
  const evalVm = {
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    ocrDriveFileText_: (fid) => {
      if (fid === 'file-err-1111111') throw new Error('Access denied on Drive file');
      if (fid === 'file-scan-222222') return 'Blank scanned image without scores';
      return qPrefixText;
    }
  };
  vm.createContext(evalVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EvalParser.gs'), 'utf8'), evalVm);

  const det = evalVm.parseOeaEvaluationsDetailedForRow_(
    { _rowNumber: 4, Student_Email: 'ta@uw.edu', OEA_File_IDs: 'file-err-1111111, file-scan-222222, file-ok-33333333', OEA_Mean_ACM: '' },
    mockTab,
    headers
  );
  assert.strictEqual(det.filesChecked, 3);
  assert.strictEqual(det.filesSucceeded, 2);
  assert.strictEqual(det.ocrErrors.length, 1);
  assert.strictEqual(det.ocrErrors[0].fileId, 'file-err-1111111');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(det.noMatchFiles)), ['file-scan-222222']);
  assert.strictEqual(det.scores.length, 1);
  assert(writes.some(w => w.r === 1 && w.v === 'OEA_Evals_JSON'));

  // Test all 4 diagnostic branches of EvaluationBridge.reparseStudentOeaEvals in VM
  let mockApps = [];
  let ocrImpl = () => '';
  const bridgeVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    assertAdmin_: () => 'gpc@uw.edu',
    getTab_: () => ({
      getLastColumn: () => 4,
      getRange: () => ({ getValues: () => [['Student_Email', 'OEA_File_IDs', 'OEA_Mean_ACM', 'OEA_Evals_JSON']], setValue: () => {} })
    }),
    readTabObjects_: (tab) => (tab === cfg.CONFIG.TABS.APPLICATIONS ? mockApps : []),
    ocrDriveFileText_: (fid) => ocrImpl(fid),
    SpreadsheetApp: { flush: () => {} },
    logAudit_: () => {}
  };
  vm.createContext(bridgeVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EvalParser.gs'), 'utf8'), bridgeVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8'), bridgeVm);

  // Branch 1: 0 PDFs
  mockApps = [{ _rowNumber: 2, Student_Email: 'stu@uw.edu', OEA_File_IDs: '' }];
  const b1 = bridgeVm.reparseStudentOeaEvals('stu@uw.edu');
  assert.strictEqual(b1.count, 0);
  assert.strictEqual(b1.filesChecked, 0);
  assert(b1.message.includes('No OEA evaluation PDFs are linked'), 'Branch 1 message mismatch: ' + b1.message);

  // Branch 2: OCR error on all files
  mockApps = [{ _rowNumber: 2, Student_Email: 'stu@uw.edu', OEA_File_IDs: 'file-bad-12345678' }];
  ocrImpl = () => { throw new Error('Permission denied'); };
  const b2 = bridgeVm.reparseStudentOeaEvals('stu@uw.edu');
  assert.strictEqual(b2.count, 0);
  assert.strictEqual(b2.ocrErrors.length, 1);
  assert(b2.message.includes('Could not read 1 OEA PDF(s) via Drive OCR') && b2.message.includes('Permission denied'), 'Branch 2 message mismatch: ' + b2.message);

  // Branch 3: Files read, 0 scores recognized
  ocrImpl = () => 'Scanned image only, no numbers';
  const b3 = bridgeVm.reparseStudentOeaEvals('stu@uw.edu');
  assert.strictEqual(b3.count, 0);
  assert.strictEqual(b3.filesSucceeded, 1);
  assert(b3.message.includes('no UW OEA summative median or ACM score block was recognized'), 'Branch 3 message mismatch: ' + b3.message);

  // Branch 4: Success
  ocrImpl = () => qPrefixText;
  const b4 = bridgeVm.reparseStudentOeaEvals('stu@uw.edu');
  assert.strictEqual(b4.count, 1);
  assert(b4.message.includes('Parsed 1 per-quarter OEA evaluation(s) from 1 of 1 PDF(s)'), 'Branch 4 message mismatch: ' + b4.message);

  // Profile UI #oeaParseStatus displays message on count === 0
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'stu@uw.edu';
  const spVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {} },
    document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: makeMockElement('body') },
    google: {
      script: {
        run: {
          withSuccessHandler: function (fn) { this._ok = fn; return this; },
          withFailureHandler: function (fn) { this._err = fn; return this; },
          getUnifiedStudentProfile: () => {},
          reparseStudentOeaEvals: function () { this._ok({ ok: true, count: 0, message: b3.message }); }
        }
      }
    },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    confirm: () => true,
    alert: () => {},
    console
  };
  vm.createContext(spVm);
  Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, 'stu@uw.edu'), spVm, { filename: 'sp_ac1_' + i });
  });
  const btn = makeMockElement('btnReparseOea', 'BUTTON');
  spVm.triggerReparseStudentOea(btn);
  assert(getEl('oeaParseStatus').textContent.includes('no UW OEA summative median or ACM score block was recognized'),
    'AC1 UI: #oeaParseStatus must display diagnostic message when count === 0');
});

// ---------------------------------------------------------------------------
// 2. AC2 + AC3: Master Sheet #gid= Links + Funding Ledger Edit Guide & Applications Link
// ---------------------------------------------------------------------------
test('AC2 + AC3: EvaluationBridge resolves masterSheetLinks #gid= URLs; StudentProfilePage renders #fundingLedgerEditGuide and Edit in Applications Sheet', () => {
  const bridgeSrc = fs.readFileSync(path.join(appDir, 'EvaluationBridge.gs'), 'utf8');
  assert(bridgeSrc.includes('masterSheetLinks') && bridgeSrc.includes('applicationsUrl') && bridgeSrc.includes('fundingLedgerUrl') && bridgeSrc.includes('#gid='),
    'AC3: EvaluationBridge.gs must build masterSheetLinks with #gid= links');

  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'stu@uw.edu';
  const spVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {} },
    document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: makeMockElement('body') },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getUnifiedStudentProfile: () => {} } } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    console
  };
  vm.createContext(spVm);
  Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '"alice@uw.edu"'), spVm, { filename: 'sp_ac23_' + i });
  });

  spVm.renderProfile({
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    program: 'PhD',
    masterSheetLinks: {
      spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/MASTER/edit',
      applicationsUrl: 'https://docs.google.com/spreadsheets/d/MASTER/edit#gid=111',
      fundingLedgerUrl: 'https://docs.google.com/spreadsheets/d/MASTER/edit#gid=222'
    },
    activeCycleApplication: {
      cycleId: '2026-27',
      fundingVerificationStatus: 'GPC_VERIFIED',
      verifiedFundedQuarters: ['AU', 'WI', 'SP'],
      fundingLetterUrl: 'https://drive.google.com/file/d/LETTER/view'
    },
    fundingLedger: [],
    offersLedger: [],
    taEvaluations: [],
    gradReviewHistory: [],
    priorTaHistory: [],
    qualifiedCourses: [],
    courseTitles: {},
    oeaSparkSeries: [],
    oeaFileIds: []
  });

  const mainHtml = getEl('main').innerHTML;
  assert(mainHtml.includes('id="fundingLedgerEditGuide"'), 'AC2: must render #fundingLedgerEditGuide');
  assert(mainHtml.includes('GPC_VERIFIED') && mainHtml.includes('NEEDS_REVIEW'), 'AC2: guide must explain reverting GPC_VERIFIED to NEEDS_REVIEW');
  assert(mainHtml.includes('https://docs.google.com/spreadsheets/d/MASTER/edit#gid=222') && mainHtml.includes('Edit in Student_Funding_Ledger ↗'),
    'AC2: must render direct Edit in Student_Funding_Ledger ↗ link');
  assert(mainHtml.includes('https://docs.google.com/spreadsheets/d/MASTER/edit#gid=111') && mainHtml.includes('Edit in Applications Sheet ↗'),
    'AC3: must render direct Edit in Applications Sheet ↗ link on Active Cycle Verification line');
});

// ---------------------------------------------------------------------------
// 3. AC4: FundingParser Offer Letter Start-Year Fix & Matriculation Floor Guard
// ---------------------------------------------------------------------------
test('AC4: Zdena-style Spring 2022 pre-enrollment letter starts at 2022-23..2026-27 (never 2021-22), Matriculation Floor Guard, Incoming_Students fallback', () => {
  const zdenaLetter = [
    'March 14, 2022',
    'Dear Zdena,',
    'We are delighted to admit you to the PhD program in Anthropology.',
    'Please plan to attend our Spring 2022 prospective student visit day and respond by April 15, 2022.',
    'If your undergraduate degree is conferred in Spring 2022, submit your final official transcript before enrollment.',
    'We are pleased to offer you five (5) years of guaranteed funding (Teaching Assistantship and fellowship support) beginning Autumn Quarter 2022 (Autumn, Winter, and Spring quarters each year).'
  ].join('\n');

  const resWithHint = fundingParser.parseMultiYearFundingLetter_(zdenaLetter, 'AUT22');
  const cyclesWithHint = resWithHint.entries.map(e => e.cycleId);
  assert.deepStrictEqual(cyclesWithHint, ['2022-23', '2023-24', '2024-25', '2025-26', '2026-27'],
    'With AUT22 hint must produce 2022-23..2026-27 (got ' + JSON.stringify(cyclesWithHint) + ')');
  assert(!cyclesWithHint.includes('2021-22'), 'Must never create phantom 2021-22 row');

  const resNoHint = fundingParser.parseMultiYearFundingLetter_(zdenaLetter, '');
  const cyclesNoHint = resNoHint.entries.map(e => e.cycleId);
  assert.deepStrictEqual(cyclesNoHint, ['2022-23', '2023-24', '2024-25', '2025-26', '2026-27'],
    'Even without entryQuarterHint must anchor on beginning Autumn Quarter 2022 (got ' + JSON.stringify(cyclesNoHint) + ')');

  // Alternative anchor phrasing: "starting in the 2022-23 academic year"
  const ayLetter = 'Dated February 2022. Reply deadline Spring 2022. You are awarded 4 years of TA funding starting in the 2022-23 academic year.';
  const ayRes = fundingParser.parseMultiYearFundingLetter_(ayLetter, '');
  assert.strictEqual(ayRes.entries[0].cycleId, '2022-23', 'Must anchor on "starting in the 2022-23 academic year"');

  // Matriculation Floor Guard: even if Winter 2022 appears near funding text, AUT22 entry floor drops 2021-22
  const noisyLetter = 'Winter 2022 fellowship orientation is optional. You are offered 3 years of TA funding support for Autumn, Winter, and Spring quarters.';
  const floorRes = fundingParser.parseMultiYearFundingLetter_(noisyLetter, 'AUT22');
  const floorCycles = floorRes.entries.map(e => e.cycleId);
  assert(!floorCycles.includes('2021-22'), 'Matriculation Floor Guard must drop pre-matriculation 2021-22 cycle');
  assert.strictEqual(floorCycles[0], '2022-23', 'Floor-guarded span must start at 2022-23');

  // Verify Incoming_Students fallback in FundingParser.gs
  const fpSrc = fs.readFileSync(path.join(appDir, 'FundingParser.gs'), 'utf8');
  assert(fpSrc.includes('INCOMING_STUDENTS') && fpSrc.includes('Entry_Quarter'),
    'FundingParser.gs must fall back to Incoming_Students Entry_Quarter');
});

// ---------------------------------------------------------------------------
// 4. AC5 + AC6 Backend + GpaTodosPage: 12-Col Schema, Attachment Validation/Upload, Auto-Save Draft Upsert & Mark NA
// ---------------------------------------------------------------------------
test('AC5 + AC6 (Backend + GpaTodosPage): 12-col GPA_Meeting_Notes, validateGpaNoteAttachment_, uploadGpaNoteAttachment, autoSaveGpaMeetingNoteDraft upsert, markGpaNoteNoTodosNa idempotency, GpaTodosPage chips', () => {
  assert.strictEqual(cfg.SHEET_SCHEMAS_.GPA_Meeting_Notes.length, 16, 'GPA_Meeting_Notes schema must have 16 unique columns');
  ['Attachment_File_ID', 'Attachment_File_Name', 'Attachment_URL', 'Attachments_JSON'].forEach(col => {
    assert(cfg.SHEET_SCHEMAS_.GPA_Meeting_Notes.includes(col), 'Missing column ' + col);
  });

  // Pure validator tests
  assert.throws(
    () => progressSvc.validateGpaNoteAttachment_('   ', 'form.pdf', 'SGVsbG8='),
    /Please enter a meeting note first\. Every uploaded document must be associated with a note with content\./
  );
  assert.throws(
    () => progressSvc.validateGpaNoteAttachment_('Valid note', '', 'SGVsbG8='),
    /file|name/i
  );
  // > 10 MB base64 string (~14M chars)
  const hugeBase64 = 'A'.repeat(14 * 1024 * 1024);
  assert.throws(
    () => progressSvc.validateGpaNoteAttachment_('Valid note', 'huge.pdf', hugeBase64),
    /10\s*MB/i
  );

  // Mocked Apps Script runtime for autoSave, save promotion, markNa, and uploadGpaNoteAttachment
  const tables = { GPA_Meeting_Notes: [], GPA_Todo_Items: [] };
  const liveNoteHeaders = cfg.SHEET_SCHEMAS_.GPA_Meeting_Notes.slice(0, 8); // Simulate older 8-col live sheet!
  const auditEvents = [];
  let driveCounter = 0;

  const makeTab = (tabName) => {
    const hdrs = tabName === 'GPA_Meeting_Notes' ? liveNoteHeaders : cfg.SHEET_SCHEMAS_.GPA_Todo_Items;
    return {
      getLastColumn: () => hdrs.length,
      getRange: (r, c, numRows, numCols) => ({
        getValues: () => [hdrs],
        setNumberFormat: () => {},
        setFontWeight: () => {},
        setValue: (v) => {
          if (r === 1) {
            hdrs[c - 1] = v;
          } else {
            const row = tables[tabName][r - 2];
            if (row && hdrs[c - 1]) row[hdrs[c - 1]] = v;
          }
        },
        setValues: (vals) => {
          if (r === 1) {
            vals[0].forEach((v, i) => { hdrs[c - 1 + i] = v; });
          } else {
            vals.forEach((arr, ro) => {
              const row = tables[tabName][r - 2 + ro];
              if (row) arr.forEach((v, ci) => { if (hdrs[c - 1 + ci]) row[hdrs[c - 1 + ci]] = v; });
            });
          }
        }
      })
    };
  };

  const mockFolder = {
    getFoldersByName: () => ({ hasNext: () => false }),
    createFolder: function () { return this; },
    createFile: (blob) => {
      driveCounter++;
      return {
        getId: () => 'DRV-' + driveCounter,
        getUrl: () => 'https://drive.google.com/file/d/DRV-' + driveCounter + '/view',
        getName: () => blob.name
      };
    }
  };

  const sb = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    getSettings_: () => ({ GPC_EMAIL: 'gpc@uw.edu', ADVISOR_EMAIL: 'gpa@uw.edu', ARCHIVE_FOLDER_ID: 'ARCH-1', ADVISING_ARCHIVE_FOLDER_ID: 'ADV-ARCH-1' }),
    getActiveUserEmail_: () => 'gpa@uw.edu',
    isGpaOrGpcEmail_: () => true,
    getTab_: (name) => makeTab(name),
    appendTabObject_: (name, obj) => {
      const rowNum = tables[name].length + 2;
      tables[name].push(Object.assign({ _rowNumber: rowNum }, obj));
      return rowNum;
    },
    readTabObjects_: (name) => tables[name].map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 })),
    Utilities: {
      base64Decode: (b64) => Buffer.from(b64, 'base64'),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name })
    },
    DriveApp: {
      getFolderById: () => mockFolder,
      createFile: (blob) => mockFolder.createFile(blob)
    },
    SpreadsheetApp: { flush: () => {} },
    logAudit_: (action, entity, id) => auditEvents.push({ action, entity, id })
  };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'StudentProgressService.gs'), 'utf8'), sb);

  // AC6 Layer 1: autoSave creates draft once, then updates same Note_ID in-place (zero duplicates)
  const d1 = sb.autoSaveGpaMeetingNoteDraft({ studentEmail: 'alice@uw.edu', studentName: 'Alice A', meetingDate: '2026-12-06', noteText: 'First draft sentence.' });
  assert.strictEqual(d1.ok, true);
  assert.strictEqual(d1.isNew, true);
  assert.strictEqual(tables.GPA_Meeting_Notes.length, 1);

  const d2 = sb.autoSaveGpaMeetingNoteDraft({ noteId: d1.noteId, studentEmail: 'alice@uw.edu', studentName: 'Alice A', meetingDate: '2026-12-06', noteText: 'Updated draft sentence.' });
  assert.strictEqual(d2.ok, true);
  assert.strictEqual(d2.noteId, d1.noteId);
  assert.strictEqual(d2.isNew, false);
  assert.strictEqual(tables.GPA_Meeting_Notes.length, 1, 'Auto-save must update existing Note_ID in-place without duplicates');
  assert.strictEqual(tables.GPA_Meeting_Notes[0].Note_Text, 'Updated draft sentence.');

  // AC6: saveGpaMeetingNote promotes existing draft Note_ID in-place while attaching todoItems
  const promoted = sb.saveGpaMeetingNote({
    noteId: d1.noteId,
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    meetingDate: '2026-12-06',
    noteText: 'Final promoted meeting note.',
    todoItems: [{ taskText: 'Submit committee form', dueDate: '2026-12-15' }]
  });
  assert.strictEqual(promoted.noteId, d1.noteId);
  assert.strictEqual(tables.GPA_Meeting_Notes.length, 1, 'Promoting auto-saved draft must NOT create duplicate note row');
  assert.strictEqual(tables.GPA_Todo_Items.length, 1);

  // AC5: uploadGpaNoteAttachment auto-extends 8-col header -> 12 cols, attaches file to existing note, and auto-creates note when !noteId
  const up1 = sb.uploadGpaNoteAttachment({
    noteId: d1.noteId,
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    fileName: 'committee_signatures.pdf',
    mimeType: 'application/pdf',
    base64Data: Buffer.from('PDFDATA').toString('base64')
  });
  assert.strictEqual(up1.ok, true);
  assert.strictEqual(up1.noteId, d1.noteId);
  assert.strictEqual(liveNoteHeaders.length, 16, 'Must auto-extend live 8-col header to 16 cols');
  assert(auditEvents.some(e => e.action === 'UPLOAD_GPA_NOTE_ATTACHMENT'));

  const upNew = sb.uploadGpaNoteAttachment({
    studentEmail: 'bob@uw.edu',
    studentName: 'Bob B',
    meetingDate: '2026-12-06',
    noteText: 'Signed milestone approval form.',
    fileName: 'milestone.pdf',
    mimeType: 'application/pdf',
    base64Data: Buffer.from('PDFDATA2').toString('base64')
  });
  assert.strictEqual(upNew.ok, true);
  assert(upNew.noteId && tables.GPA_Meeting_Notes.length === 2, 'Uploading without noteId must auto-create persisted note with content');

  // AC6 Layer 3: markGpaNoteNoTodosNa appends single NA row idempotently
  const na1 = sb.markGpaNoteNoTodosNa({ noteId: upNew.noteId, studentEmail: 'bob@uw.edu', studentName: 'Bob B', noteText: 'Signed milestone approval form.' });
  const na2 = sb.markGpaNoteNoTodosNa({ noteId: upNew.noteId, studentEmail: 'bob@uw.edu', studentName: 'Bob B', noteText: 'Signed milestone approval form.' });
  assert.strictEqual(na1.ok, true);
  assert.strictEqual(na2.ok, true);
  const bobNaRows = tables.GPA_Todo_Items.filter(t => t.Note_ID === upNew.noteId);
  assert.strictEqual(bobNaRows.length, 1, 'markGpaNoteNoTodosNa must be idempotent (only 1 NA row)');
  assert.strictEqual(bobNaRows[0].Task_Text, 'NA');
  assert(auditEvents.some(e => e.action === 'MARK_GPA_NOTE_NA'));

  // GpaTodosPage.html renders clickable attachment chip inside #recentNotesAcc
  const gpHtml = fs.readFileSync(path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app', 'GpaTodosPage.html'), 'utf8');
  const gpEls = {};
  const gpGet = (id) => (gpEls[id] || (gpEls[id] = makeMockElement(id)));
  const gpVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800 },
    document: { getElementById: gpGet, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    google: { script: { run: { withSuccessHandler: function () { return this; }, withFailureHandler: function () { return this; }, getGpaTodosPageData: () => {} } } },
    console
  };
  vm.createContext(gpVm);
  Array.from(gpHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""'), gpVm, { filename: 'gp_ac5_' + i });
  });
  const listOut = progressSvc.buildGpaTodosList_(tables.GPA_Todo_Items, tables.GPA_Meeting_Notes, {}, 'https://script.google.com/macros/s/TEST/exec');
  gpVm.applyPageData(listOut);
  const notesHtml = gpGet('recentNotesContainer').innerHTML;
  assert(notesHtml.includes('📎 committee_signatures.pdf ↗') && notesHtml.includes('📎 milestone.pdf ↗'),
    'AC5: GpaTodosPage #recentNotesAcc must render clickable attachment chips');
});

// ---------------------------------------------------------------------------
// 5. AC5 + AC6 + AC9 Frontend: StudentProfilePage.html Always-Open Cards, Layers 1-3 & Upload Guard
// ---------------------------------------------------------------------------
test('AC5 + AC6 + AC9 (StudentProfilePage VM): Always-open <div class="card"> sections, Layers 1-3 auto-save/localStorage/nudge, AC5 blank-note guard & attachment chips', () => {
  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'stu@uw.edu';
  const storage = {
    'uw_gpa_note_draft_alice@uw.edu': JSON.stringify({
      meetingDate: '2026-12-05',
      noteText: 'Recovered draft from earlier tab close.',
      savedAt: '2026-12-05T18:00:00Z'
    })
  };
  const alerts = [];
  let lastAutoSaveArg = null;
  let lastMarkNaArg = null;

  const spVm = {
    window: { addEventListener: () => {}, innerWidth: 1280, innerHeight: 800, open: () => {} },
    document: { getElementById: getEl, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: makeMockElement('body') },
    localStorage: {
      get length() { return Object.keys(storage).length; },
      key: (i) => Object.keys(storage)[i] || null,
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: (k) => { delete storage[k]; }
    },
    google: {
      script: {
        run: {
          withSuccessHandler: function (fn) { this._ok = fn; return this; },
          withFailureHandler: function (fn) { this._err = fn; return this; },
          getUnifiedStudentProfile: () => {},
          autoSaveGpaMeetingNoteDraft: function (arg) {
            lastAutoSaveArg = arg;
            this._ok({ ok: true, noteId: 'NOTE-AUTO-1', savedAt: '2026-12-06T12:00:00Z', isNew: true, notes: [{ noteId: 'NOTE-AUTO-1', meetingDate: arg.meetingDate, noteText: arg.noteText, todos: [], attachments: [] }] });
          },
          markGpaNoteNoTodosNa: function (arg) {
            lastMarkNaArg = arg;
            this._ok({ ok: true, noteId: arg.noteId, notes: [{ noteId: arg.noteId, meetingDate: arg.meetingDate, noteText: arg.noteText, todos: [{ todoId: 'T-NA', taskText: 'NA', isNaPlaceholder: true }], attachments: [] }] });
          }
        }
      }
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    alert: (m) => alerts.push(String(m)),
    confirm: () => true,
    console
  };
  vm.createContext(spVm);
  Array.from(spHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '"alice@uw.edu"'), spVm, { filename: 'sp_ac69_' + i });
  });

  spVm.renderProfile({
    studentEmail: 'alice@uw.edu',
    studentName: 'Alice A',
    program: 'PhD',
    gpaMeetingLog: {
      canAccess: true,
      gpaTodosUrl: '?view=gpa-todos',
      notes: [
        {
          noteId: 'NOTE-EXISTING',
          meetingDate: '2026-12-01',
          noteText: 'Existing meeting note.',
          createdBy: 'gpa@uw.edu',
          todos: [],
          attachments: [{ fileId: 'F1', fileName: 'signed_plan.pdf', url: 'https://drive.google.com/file/d/F1/view' }]
        }
      ]
    },
    policy37: { latestActive: null, blocksTaEligibility: false, history: [], stageGuidance: progressSvc.POLICY_37_STAGES_, policyUrl: progressSvc.POLICY_37_URL_ },
    fundingLedger: [],
    offersLedger: [],
    taEvaluations: [],
    gradReviewHistory: [],
    priorTaHistory: [],
    qualifiedCourses: [],
    courseTitles: {},
    oeaSparkSeries: [],
    oeaFileIds: []
  });

  const mainHtml = getEl('main').innerHTML;

  // AC9: Always-open <div class="card"> blocks (NO <details> folding on #secGpaMeetingLog or #secPolicy37)
  assert(/<div[^>]*class="[^"]*\bcard\b[^"]*"[^>]*id="secGpaMeetingLog"/i.test(mainHtml), 'AC9: #secGpaMeetingLog must be <div class="card">');
  assert(/<div[^>]*class="[^"]*\bcard\b[^"]*"[^>]*id="secPolicy37"/i.test(mainHtml), 'AC9: #secPolicy37 must be <div class="card">');
  assert(!/<details[^>]*id="secGpaMeetingLog"/i.test(mainHtml), 'AC9: #secGpaMeetingLog must NOT be a <details> accordion');
  assert(!/<details[^>]*id="secPolicy37"/i.test(mainHtml), 'AC9: #secPolicy37 must NOT be a <details> accordion');
  assert(mainHtml.indexOf('Degree Milestones &amp; Quantitative Progress') < mainHtml.indexOf('id="secGpaMeetingLog"'), 'AC9: GPA Meeting Log stays directly below Degree Milestones');
  assert(mainHtml.indexOf('Graduate Review Academic Progress') < mainHtml.indexOf('id="secPolicy37"'), 'AC9: Policy 3.7 stays at the bottom');

  // AC5 saved-note attachment chip + attach button
  assert(mainHtml.includes('📎 signed_plan.pdf ↗'), 'AC5: saved note must display clickable attachment chip');
  assert(mainHtml.includes('📎 Attach Document'), 'AC5: saved note must display Attach Document button');

  // Wave AV Part 1: legacy localStorage student draft keys are purged on load (zero third-party student text in localStorage)
  assert.strictEqual('uw_gpa_note_draft_alice@uw.edu' in storage, false, 'Wave AV Part 1: renderProfile must purge legacy localStorage draft key');

  // AC6 Layer 1 + Layer 3: typing + blur auto-saves draft to server, shows Saved automatically + #gpaTodoNudgeBox
  getEl('gpaMeetingDate').value = '2026-12-05';
  getEl('gpaNoteText').value = 'In-memory draft note for server autosave.';
  spVm.onGpaNoteBlur();
  assert(lastAutoSaveArg && lastAutoSaveArg.noteText === 'In-memory draft note for server autosave.', 'AC6 Layer 1: onGpaNoteBlur must invoke autoSaveGpaMeetingNoteDraft');
  assert.strictEqual(Object.keys(storage).length, 0, 'Wave AV Part 1: server auto-save must never write student text to localStorage');
  assert(getEl('gpaAutoSaveStatus').textContent.includes('Saved automatically at'), 'AC6 Layer 1: must display Saved automatically timestamp');
  assert.strictEqual(getEl('gpaTodoNudgeBox').classList.contains('open'), true, 'AC6 Layer 3: must display #gpaTodoNudgeBox after auto-save');

  // AC6 Layer 3: Mark NA calls markGpaNoteNoTodosNa and resets composer
  spVm.markCurrentDraftNoTodosNa();
  assert(lastMarkNaArg && lastMarkNaArg.noteId === 'NOTE-AUTO-1', 'AC6 Layer 3: markCurrentDraftNoTodosNa must pass ACTIVE_GPA_DRAFT_NOTE_ID');
  assert.strictEqual(getEl('gpaNoteText').value, '', 'AC6 Layer 3: composer must clear after Mark NA');

  // AC5 blank-note upload guard
  getEl('gpaNoteText').value = '   ';
  spVm.uploadGpaDocFromComposer(makeMockElement('btnUploadGpaDoc', 'BUTTON'));
  assert(alerts.some(a => a.includes('Please enter a meeting note first. Every uploaded document must be associated with a note with content.')),
    'AC5 UI: must block upload when #gpaNoteText is blank');
});

// ---------------------------------------------------------------------------
// 6. AC8: JobDescriptionService Fallback & Zero-ReferenceError Submissions + JobDescriptionPage UI
// ---------------------------------------------------------------------------
test('AC8: JobDescriptionService Token fallback, diagnostic missing-token error, zero-ReferenceError submissions, JobDescriptionPage COMPLETED & TA_REVIEW_PENDING views', () => {
  const tables = {
    Assignments: [
      { _rowNumber: 2, Assignment_ID: 'ASG-1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', Instructor_Name: 'Prof Smith', Instructor_Email: 'prof@uw.edu', TA_Name: 'Alice A', TA_Email: 'alice@uw.edu', Job_Desc_Token: 'TOK-ACTIVE', Job_Desc_Status: 'INSTRUCTOR_PENDING' }
    ],
    Job_Descriptions: [
      { _rowNumber: 2, Job_Desc_ID: 'JD-ORPHAN', Assignment_ID: 'ASG-DELETED', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 204', Instructor_Email: 'prof@uw.edu', TA_Email: 'alice@uw.edu', Status: 'COMPLETED', Token: 'TOK-FALLBACK', Duties_JSON: '["Lead quiz sections"]', Weekly_Hours: 20, Meeting_Cadence: 'Weekly Mondays', Expectations_Text: 'Grade promptly', Feedback_Plan_Text: 'Mid-quarter written memo', Instructor_Signed_At: '2026-09-20T10:00:00Z', TA_Signed_At: '2026-09-21T11:00:00Z', PDF_URL: 'https://drive.google.com/file/d/PDF1/view' }
    ]
  };
  let activeEmail = 'prof@uw.edu';

  const makeTab = (tabName) => {
    const hdrs = cfg.SHEET_SCHEMAS_[tabName];
    return {
      getRange: (r, c) => ({
        setValue: (v) => {
          const row = tables[tabName][r - 2];
          if (row) row[hdrs[c - 1]] = v;
        },
        setValues: (vals) => {
          const row = tables[tabName][r - 2];
          if (row) vals[0].forEach((v, i) => { row[hdrs[c - 1 + i]] = v; });
        }
      })
    };
  };

  const mockDoc = {
    getId: () => 'DOC-1',
    getBody: () => ({
      appendParagraph: () => ({ setHeading: () => {} }),
      appendListItem: () => {}
    }),
    saveAndClose: () => {}
  };
  const mockFolder = {
    getFoldersByName: () => ({ hasNext: () => false }),
    createFolder: function () { return this; },
    createFile: () => ({ getId: () => 'PDF-NEW', getUrl: () => 'https://drive.google.com/file/d/PDF-NEW/view' })
  };

  const jdVm = {
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    DUTY_LIST_: ['Lead quiz sections', 'Grade exams'],
    firstNameOf_: (s) => String(s || '').split(' ')[0] || 'Student',
    assertUwUser_: () => activeEmail,
    isAdminEmail_: () => false,
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ADVISOR_EMAIL: 'agp-advisor@uw.edu', SAFE_MODE: true, SAFE_MODE_EMAIL: 'safe@uw.edu' }),
    isSafeModeActive_: () => true,
    getAppUrl_: () => 'https://script.google.com/macros/s/TEST/exec',
    getTab_: (name) => makeTab(name),
    readTabObjects_: (name) => (tables[name] || []).map((r, i) => Object.assign({}, r, { _rowNumber: i + 2 })),
    appendTabObject_: (name, obj) => {
      const rowNum = tables[name].length + 2;
      tables[name].push(Object.assign({ _rowNumber: rowNum }, obj));
      return rowNum;
    },
    GmailApp: { sendEmail: () => {} },
    DocumentApp: { create: () => mockDoc, ParagraphHeading: { HEADING1: 'H1', HEADING2: 'H2' } },
    DriveApp: {
      getFolderById: () => mockFolder,
      getRootFolder: () => mockFolder,
      getFileById: () => ({ getAs: () => ({ setName: () => ({}) }), setTrashed: () => {} })
    },
    SpreadsheetApp: { flush: () => {} },
    logAudit_: () => {}
  };
  vm.createContext(jdVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'EmailRenderer.gs'), 'utf8'), jdVm);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'JobDescriptionService.gs'), 'utf8'), jdVm);

  // Fallback to Job_Descriptions.Token when absent from Assignments
  const fb = jdVm.getJobDescriptionData('TOK-FALLBACK');
  assert.strictEqual(fb.assignment.courseCode, 'ANTH 204');
  assert.strictEqual(fb.existing.Status, 'COMPLETED');

  // Missing token diagnostic error (Wave AR Part 4 plain wording)
  assert.throws(
    () => jdVm.getJobDescriptionData('TOK-MISSING'),
    /Job Description link not found.*send a fresh Job Description invite from the Workbench/
  );

  // Instructor submit -> TA_REVIEW_PENDING (zero ReferenceError!)
  const instrRes = jdVm.submitInstructorJobDescription('TOK-ACTIVE', {
    selectedDuties: ['Lead quiz sections', 'Grade exams'],
    weeklyHours: 20,
    meetingCadence: 'Weekly 30-minute Monday check-in',
    expectationsText: 'Attend lectures and grade within 5 days.',
    feedbackPlanText: 'Written mid-quarter feedback memo.'
  });
  assert.strictEqual(instrRes.success, true);
  assert.strictEqual(instrRes.status, 'TA_REVIEW_PENDING');

  // TA signoff -> COMPLETED (zero ReferenceError!)
  activeEmail = 'alice@uw.edu';
  const taRes = jdVm.submitTaJobDescriptionSignoff('TOK-ACTIVE', 'Looks great!');
  assert.strictEqual(taRes.success, true);
  assert.strictEqual(taRes.status, 'COMPLETED');
  assert.strictEqual(taRes.pdfUrl, 'https://drive.google.com/file/d/PDF-NEW/view');

  // JobDescriptionPage.html VM tests for COMPLETED and TA_REVIEW_PENDING (INSTRUCTOR)
  const jdHtml = fs.readFileSync(path.join(appDir, 'JobDescriptionPage.html'), 'utf8');
  const els = {};
  const getEl = (id) => (els[id] || (els[id] = makeMockElement(id)));
  getEl('main').dataset.email = 'stu@uw.edu';
  let nextJdPayload = null;
  const pageVm = {
    window: { addEventListener: () => {} },
    document: {
      getElementById: getEl,
      querySelector: (sel) => (sel === 'main' ? { dataset: { token: 'TOK-1' } } : null),
      querySelectorAll: () => []
    },
    google: {
      script: {
        run: {
          withSuccessHandler: function (fn) { this._ok = fn; return this; },
          withFailureHandler: function () { return this; },
          getJobDescriptionData: function () { if (nextJdPayload) this._ok(nextJdPayload); }
        }
      }
    },
    alert: () => {},
    confirm: () => true,
    console
  };
  vm.createContext(pageVm);
  Array.from(jdHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).forEach((m, i) => {
    vm.runInContext(m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '"TOK-1"'), pageVm, { filename: 'jd_page_' + i });
  });

  // View 1: COMPLETED
  nextJdPayload = {
    role: 'INSTRUCTOR',
    canActAsInstructor: true,
    canActAsTa: false,
    isAdmin: false,
    dutyList: ['Lead quiz sections'],
    assignment: { courseCode: 'ANTH 101', quarter: 'AUT26', instructorName: 'Prof Smith', taName: 'Alice A', jobDescStatus: 'COMPLETED' },
    existing: {
      Status: 'COMPLETED',
      Duties_JSON: '["Lead quiz sections"]',
      Weekly_Hours: 20,
      Meeting_Cadence: 'Weekly Mondays',
      Expectations_Text: 'Grade promptly',
      Feedback_Plan_Text: 'Mid-quarter memo',
      Instructor_Signed_At: '2026-09-20T10:00:00Z',
      TA_Signed_At: '2026-09-21T11:00:00Z',
      PDF_URL: 'https://drive.google.com/file/d/PDF1/view'
    }
  };
  pageVm.load();
  const completedHtml = getEl('content').innerHTML;
  assert(completedHtml.includes('jd-done-banner') && completedHtml.includes('Form completed on'), 'COMPLETED view must show green Form completed on banner');
  assert(completedHtml.includes('signed-summary') && completedHtml.includes('Download Signed Job Description PDF →'));

  // View 2: TA_REVIEW_PENDING as INSTRUCTOR -> read-only summary + edit toggle
  nextJdPayload.assignment.jobDescStatus = 'TA_REVIEW_PENDING';
  nextJdPayload.existing.Status = 'TA_REVIEW_PENDING';
  nextJdPayload.existing.TA_Signed_At = '';
  pageVm.load();
  const pendingHtml = getEl('content').innerHTML;
  assert(pendingHtml.includes('jd-done-banner') && pendingHtml.includes('Form completed on') && pendingHtml.includes('(awaiting TA countersignature)'),
    'TA_REVIEW_PENDING instructor view must show awaiting TA countersignature banner');
  assert(pendingHtml.includes('signed-summary') && pendingHtml.includes('id="btnEditInstrDraft"'),
    'TA_REVIEW_PENDING instructor view must show read-only summary and #btnEditInstrDraft');

  // Clicking Edit & Resubmit switches cleanly to editable form
  pageVm.enableInstructorDraftEdit();
  assert(getEl('content').innerHTML.includes('id="btnSubmitInstr"'), 'enableInstructorDraftEdit must reveal editable instructor form');
});

// ---------------------------------------------------------------------------
// 7. Guard 1: Combined Apps Script V8 Global Scope Compile Across All 23 .gs Files
// ---------------------------------------------------------------------------
test('Guard 1: Combined Apps Script V8 global scope compiles cleanly across all 23 .gs files', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files in ta-allocation-workflow/app/');
  const combined = gsFiles
    .map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8'))
    .join('\n\n');
  new vm.Script(combined, { filename: 'combined_ta_allocation_23_wave_ac.gs' });
});

// ---------------------------------------------------------------------------
// 8. Guard 2: Visual, A11y, Zero-Tufte, Single-Tooltip, Wave-D & vm.Script Across All 12 HTML Pages
// ---------------------------------------------------------------------------
test('Guard 2: All 12 HTML pages pass visual, a11y, zero-Tufte, zero-999px, single-tooltip, zero-scriptlet-JSON, sans-serif, and vm.Script guards', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages in ta-allocation-workflow/app/');

  for (const f of htmlFiles) {
    const text = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/\btufte\b/i.test(text), f + ' must not contain word Tufte');
    assert(!/border-radius\s*:\s*999px/i.test(text), f + ' must not use border-radius: 999px');
    assert(!text.includes('<?= JSON.stringify('), f + ' must not use <?= JSON.stringify( scriptlet');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(text), f + ' must not contain SVG <title> elements');
    assert(!/\stitle\s*=\s*"/i.test(text), f + ' must not use native title="..." attributes');
    assert(text.includes('#4B2E83') || text.includes('#4b2e83'), f + ' must use UW Husky Purple #4B2E83');
    assert(/sans-serif/i.test(text), f + ' must use sans-serif font stack');

    const scriptBlocks = Array.from(text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scriptBlocks.length >= 1, f + ' missing inline <script>');
    scriptBlocks.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  }

  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html', 'JobDescriptionPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\n============================================================');
console.log(`Wave AC Summary: ${passed} passed, ${failed} failed`);
console.log('============================================================');
if (failed > 0) process.exit(1);
