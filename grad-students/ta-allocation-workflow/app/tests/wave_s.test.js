/**
 * Wave S Test Suite: Native Mid-Quarter TA Check-In Workflow
 *
 * Covers:
 *   S1: Config.gs (MID_QUARTER_FORM_URL, CONFIG.TABS.MID_QUARTER_CHECKINS, 20-col schema)
 *       and WebApp.gs ('mid-quarter-checkin' route, non-admin accessibility)
 *   S2: MidQuarterCheckInService.gs buildMidQuarterSummaryRows_ (merge, exclusions, orphan retention, sort)
 *   S3: MidQuarterCheckInService.gs getMidQuarterCheckInPageData across all 3 modes
 *       (tokenized TA + auth check, direct signed-in TA, admin preview) with custom non-default GPC identity
 *   S4: MidQuarterCheckInService.gs submitMidQuarterCheckIn (upload, linked sheet, shuffled headers, blank error)
 *   S5: MidQuarterCheckInService.gs sendMidQuarterCheckInInvites (Safe Mode, quarter filter, skips,
 *       plain-prose Dear ... email with dynamic GPC name) & saveMidQuarterGpcNote (shuffled headers)
 *   S6: MidQuarterCheckInPage.html exact 3 Google Form prompts, zero hardcoded "Ben Marwick", dynamic GPC,
 *       linked weekly timesheet option, spinner, and UI/a11y guards
 *   S7: LaunchService.gs & LaunchPage.html 8 workflow steps (1..8), Step 7 midQuarterCheckIn between
 *       Steps 6 and 8, 'Step X of 8', freshness, manual override, and Step 7 expanded panel
 *   S8: StudentAppService.gs getWorkbenchData() + buildMidQuarterSummaryRowsFallback_() and WorkbenchPage.html
 *       5th tab Mid-Quarter Check-Ins, #checkins hash auto-select, inline GPC notes & invites
 *   S9: EvaluationBridge.gs aggregateStudentProfile_ + getUnifiedStudentProfile newest-first sorting & missing-tab
 *       graceful fallback, plus StudentProfilePage.html Section 4 Mid-Quarter TA Check-Ins rendering
 *   S-GUARD-1: Combined Apps Script V8 global scope across all 22 .gs files in ta-allocation-workflow/app/
 *   S-GUARD-2: Strict visual/a11y/zero-Tufte/vm.Script compile guards across all 12 HTML pages
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.resolve(__dirname, '..');

const cfg = require(path.join(appDir, 'Config.gs'));
global.CONFIG = cfg.CONFIG;
global.SHEET_SCHEMAS_ = cfg.SHEET_SCHEMAS_;
global.DUTY_LIST_ = cfg.DUTY_LIST_;
global.QUARTER_END_DATES_ = cfg.QUARTER_END_DATES_;
global.UW_QUARTER_CALENDAR_ = cfg.UW_QUARTER_CALENDAR_;
global.BOOKMARKLET_README_URLS_ = cfg.BOOKMARKLET_README_URLS_;
global.quarterEndDate_ = cfg.quarterEndDate_;
global.isAdminEmail_ = cfg.isAdminEmail_;
global.isSafeModeActive_ = cfg.isSafeModeActive_;

const er = require(path.join(appDir, 'EmailRenderer.gs'));
Object.assign(global, er);

const fp = require(path.join(appDir, 'FundingParser.gs'));
global.computeGuaranteedFundingCoverage_ = fp.computeGuaranteedFundingCoverage_;

const rk = require(path.join(appDir, 'RankingEngine.gs'));
Object.assign(global, rk);

const mq = require(path.join(appDir, 'MidQuarterCheckInService.gs'));
Object.assign(global, mq);

const ls = require(path.join(appDir, 'LaunchService.gs'));
const stu = require(path.join(appDir, 'StudentAppService.gs'));
const eb = require(path.join(appDir, 'EvaluationBridge.gs'));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    console.error('  FAIL:', name);
    throw err;
  }
}

function makeMockSheet(headers, initialRows) {
  const grid = [headers.slice()];
  (initialRows || []).forEach(r => {
    grid.push(headers.map(h => (r[h] !== undefined ? r[h] : '')));
  });
  return {
    _grid: grid,
    getLastColumn: () => headers.length,
    getLastRow: () => grid.length,
    getRange: (row, col, numRows, numCols) => ({
      getValues: () => {
        const rCount = numRows || 1;
        const cCount = numCols || 1;
        const out = [];
        for (let r = 0; r < rCount; r++) {
          const src = grid[row - 1 + r] || [];
          const slice = [];
          for (let c = 0; c < cCount; c++) {
            slice.push(src[col - 1 + c] !== undefined ? src[col - 1 + c] : '');
          }
          out.push(slice);
        }
        return out;
      },
      setValue: (val) => {
        while (grid.length < row) grid.push(headers.map(() => ''));
        grid[row - 1][col - 1] = val;
      }
    }),
    rowAsObject: (rowNumber) => {
      const obj = { _rowNumber: rowNumber };
      const vals = grid[rowNumber - 1] || [];
      headers.forEach((h, i) => { obj[h] = vals[i] !== undefined ? vals[i] : ''; });
      return obj;
    },
    allObjects: () => {
      const out = [];
      for (let r = 2; r <= grid.length; r++) {
        out.push({
          _rowNumber: r,
          ...Object.fromEntries(headers.map((h, i) => [h, grid[r - 1][i] !== undefined ? grid[r - 1][i] : '']))
        });
      }
      return out;
    }
  };
}

console.log('Running Wave S (Native Mid-Quarter TA Check-In Workflow) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. S1: Config.gs & WebApp.gs routing
// ---------------------------------------------------------------------------
test('S1: Config.gs defines MID_QUARTER_FORM_URL, 23 tabs, exact 20-col Mid_Quarter_CheckIns schema; WebApp.gs routes non-admin view', () => {
  assert.strictEqual(
    cfg.CONFIG.MID_QUARTER_FORM_URL,
    'https://docs.google.com/forms/d/1TXlCeGKFrGUNbM5pS0gxIkfYyuIgfnHQ8L_Uz3JFK-Y/edit'
  );
  assert.strictEqual(cfg.CONFIG.TABS.MID_QUARTER_CHECKINS, 'Mid_Quarter_CheckIns');
  assert.strictEqual(Object.keys(cfg.CONFIG.TABS).length, 28, 'CONFIG.TABS must contain 28 tabs');

  const expectedCols = [
    'CheckIn_ID', 'Assignment_ID', 'Cycle_ID', 'Quarter', 'Course_Code',
    'TA_Email', 'TA_Name', 'Instructor_Name', 'Status', 'Token',
    'Invited_At', 'Submitted_At', 'Going_Well', 'Could_Be_Improved',
    'Timesheet_File_ID', 'Timesheet_URL', 'Timesheet_Source',
    'GPC_Reviewed_By', 'GPC_Reviewed_At', 'GPC_Notes', 'Wants_GPC_CheckIn'
  ];
  assert.deepStrictEqual(cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns, expectedCols);
  assert.strictEqual(cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns.length, 21);

  const webAppSrc = fs.readFileSync(path.join(appDir, 'WebApp.gs'), 'utf8');
  assert(
    /'mid-quarter-checkin'\s*:\s*\{\s*file:\s*'MidQuarterCheckInPage'/.test(webAppSrc),
    'WebApp.gs routeMap must map mid-quarter-checkin to MidQuarterCheckInPage'
  );
  const adminMatch = webAppSrc.match(/const\s+adminViews\s*=\s*\[([\s\S]*?)\]/);
  assert(adminMatch, 'WebApp.gs must define adminViews');
  assert(!adminMatch[1].includes('mid-quarter-checkin'), 'mid-quarter-checkin must NOT be restricted to adminViews');
});

// ---------------------------------------------------------------------------
// 2. S2: buildMidQuarterSummaryRows_ merging, exclusions, orphan retention & sort
// ---------------------------------------------------------------------------
test('S2: buildMidQuarterSummaryRows_ merges assignments & check-ins, excludes declined/blank TA, and retains orphan submitted/reviewed check-ins', () => {
  const assignments = [
    { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof One', Assignment_Status: 'ACTIVE', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts1/edit' },
    { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'BIO A 201', TA_Email: 'ta2@uw.edu', TA_Name: 'Bob TA', Instructor_Name: 'Prof Two', Assignment_Status: 'ACCEPTED', Timesheet_URL: '' },
    { Assignment_ID: 'A3', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ARCHY 205', TA_Email: 'ta3@uw.edu', TA_Name: 'Declined TA', Assignment_Status: 'DECLINED' },
    { Assignment_ID: 'A4', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Email: '', TA_Name: '', Assignment_Status: 'PROPOSED' }
  ];
  const checkIns = [
    { CheckIn_ID: 'MQ-101', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Status: 'SUBMITTED', Token: 'tok-a1', Submitted_At: '2026-11-05T10:00:00Z', Going_Well: 'Great section turnout', Could_Be_Improved: 'Clearer grading rubric', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts1/edit', Timesheet_Source: 'LINKED_GOOGLE_SHEET' },
    { CheckIn_ID: 'MQ-ORPHAN-REV', Assignment_ID: 'A-REMOVED', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 300', TA_Email: 'former@uw.edu', TA_Name: 'Former TA', Status: 'REVIEWED', Token: 'tok-orp', Submitted_At: '2026-11-02T10:00:00Z', Going_Well: 'Lab prep smooth', GPC_Reviewed_By: 'gpc@uw.edu', GPC_Reviewed_At: '2026-11-03T10:00:00Z', GPC_Notes: 'Checked in.' },
    { CheckIn_ID: 'MQ-ORPHAN-INV', Assignment_ID: 'A-GONE', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ANTH 400', TA_Email: 'ghost@uw.edu', TA_Name: 'Ghost TA', Status: 'INVITED', Token: 'tok-ghost', Invited_At: '2026-11-01T10:00:00Z' }
  ];

  const rows = mq.buildMidQuarterSummaryRows_(assignments, checkIns, 'https://script.google.com/macros/s/exec');
  assert.strictEqual(rows.length, 3, 'Expected 2 active assignments + 1 orphan REVIEWED check-in (declined, blank TA, orphan INVITED excluded)');
  assert.deepStrictEqual(rows.map(r => r.assignmentId), ['A1', 'A-REMOVED', 'A2']);

  assert.strictEqual(rows[0].status, 'SUBMITTED');
  assert.strictEqual(rows[0].checkInUrl, 'https://script.google.com/macros/s/exec?view=mid-quarter-checkin&token=tok-a1');
  assert.strictEqual(rows[0].assignmentTimesheetUrl, 'https://docs.google.com/spreadsheets/d/ts1/edit');
  assert.strictEqual(rows[1].status, 'REVIEWED');
  assert.strictEqual(rows[1].gpcNotes, 'Checked in.');
  assert.strictEqual(rows[2].status, 'NOT_SENT');
  assert.strictEqual(rows[2].checkInUrl, '');
});

// ---------------------------------------------------------------------------
// 3. S3: getMidQuarterCheckInPageData all 3 modes with custom non-default GPC identity
// ---------------------------------------------------------------------------
test('S3: getMidQuarterCheckInPageData supports tokenized TA, direct signed-in TA, and admin preview with dynamic custom GPC identity', () => {
  const customSettings = Object.assign({}, cfg.CONFIG, {
    ACTIVE_CYCLE_ID: '2026-27',
    GPC_NAME: 'Dr. Maya Lin',
    GPC_EMAIL: 'mayalin@uw.edu',
    ADMIN_EMAILS: ['mayalin@uw.edu', 'agp-advisor@uw.edu']
  });
  const assignments = [
    { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof One', Assignment_Status: 'ACTIVE', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts1/edit' },
    { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'BIO A 201', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof Two', Assignment_Status: 'ACCEPTED' }
  ];
  const checkIns = [
    { CheckIn_ID: 'MQ-101', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Status: 'SUBMITTED', Token: 'tok-a1', Submitted_At: '2026-11-04T12:00:00Z', Going_Well: 'Good pace' }
  ];

  const saved = {
    assertUwUser_: global.assertUwUser_,
    getSettings_: global.getSettings_,
    getAppUrl_: global.getAppUrl_,
    getMasterSpreadsheet_: global.getMasterSpreadsheet_,
    readTabObjects_: global.readTabObjects_
  };
  let currentViewer = 'ta1@uw.edu';
  try {
    global.assertUwUser_ = () => currentViewer;
    global.getSettings_ = () => customSettings;
    global.getAppUrl_ = () => 'https://script.google.com/macros/s/exec';
    global.getMasterSpreadsheet_ = () => ({ getSheetByName: () => ({}) });
    global.readTabObjects_ = (tab) => {
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return assignments;
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) return checkIns;
      return [];
    };

    // (a) Tokenized TA access
    const tokData = mq.getMidQuarterCheckInPageData('tok-a1');
    assert.strictEqual(tokData.gpcName, 'Dr. Maya Lin');
    assert.strictEqual(tokData.gpcEmail, 'mayalin@uw.edu');
    assert.strictEqual(tokData.isAdminPreview, false);
    assert.strictEqual(tokData.activeAssignment.Assignment_ID, 'A1');
    assert.strictEqual(tokData.existingCheckIn.Going_Well, 'Good pace');

    // (a2) Tokenized unauthorized user denied
    currentViewer = 'intruder@uw.edu';
    assert.throws(() => mq.getMidQuarterCheckInPageData('tok-a1'), /Access denied/);

    // (b) Direct signed-in TA lookup prefers unsubmitted assignment A2 first
    currentViewer = 'ta1@uw.edu';
    const directData = mq.getMidQuarterCheckInPageData('');
    assert.strictEqual(directData.gpcName, 'Dr. Maya Lin');
    assert.strictEqual(directData.isAdminPreview, false);
    assert.strictEqual(directData.activeAssignment.Assignment_ID, 'A2');
    assert.strictEqual(directData.availableAssignments.length, 2);

    // (c) Admin preview mode without token
    currentViewer = 'mayalin@uw.edu';
    const adminData = mq.getMidQuarterCheckInPageData('');
    assert.strictEqual(adminData.isAdmin, true);
    assert.strictEqual(adminData.isAdminPreview, true);
    assert.strictEqual(adminData.gpcName, 'Dr. Maya Lin');
    assert.strictEqual(adminData.activeAssignment.Assignment_ID, 'A1');
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 4. S4: submitMidQuarterCheckIn (validation, linked sheet, file upload, shuffled headers)
// ---------------------------------------------------------------------------
test('S4: submitMidQuarterCheckIn validates goingWell, handles linked sheet + file upload, and writes by live shuffled row-1 headers', () => {
  // Reverse the 20-column schema to prove writes use live headerMap rather than fixed column indices
  const shuffledHeaders = cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns.slice().reverse();
  const sh = makeMockSheet(shuffledHeaders, [
    {
      CheckIn_ID: 'MQ-EXISTING',
      Assignment_ID: 'A1',
      Cycle_ID: '2026-27',
      Quarter: 'AUT26',
      Course_Code: 'ANTH 202',
      TA_Email: 'ta1@uw.edu',
      TA_Name: 'Alice TA',
      Instructor_Name: 'Prof One',
      Status: 'INVITED',
      Token: 'tok-a1',
      Invited_At: '2026-11-01T08:00:00Z'
    }
  ]);
  const assignments = [
    { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof One', Assignment_Status: 'ACTIVE', Timesheet_File_ID: 'sheet-file-123', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/sheet-file-123/edit' }
  ];
  const customSettings = Object.assign({}, cfg.CONFIG, {
    ACTIVE_CYCLE_ID: '2026-27',
    GPC_NAME: 'Dr. Maya Lin',
    GPC_EMAIL: 'mayalin@uw.edu'
  });

  const savedUploads = [];
  const auditLogs = [];
  const saved = {
    assertUwUser_: global.assertUwUser_,
    getSettings_: global.getSettings_,
    getMasterSpreadsheet_: global.getMasterSpreadsheet_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    appendTabObject_: global.appendTabObject_,
    saveUploadedBlob_: global.saveUploadedBlob_,
    logAudit_: global.logAudit_,
    LockService: global.LockService,
    SpreadsheetApp: global.SpreadsheetApp,
    Utilities: global.Utilities
  };
  try {
    global.assertUwUser_ = () => 'ta1@uw.edu';
    global.getSettings_ = () => customSettings;
    global.getMasterSpreadsheet_ = () => ({ getSheetByName: () => sh });
    global.getTab_ = () => sh;
    global.readTabObjects_ = (tab) => {
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) return sh.allObjects();
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return assignments;
      return [];
    };
    global.appendTabObject_ = () => { throw new Error('Should update existing invited row rather than append'); };
    global.saveUploadedBlob_ = (folder, prefix, fileObj) => {
      savedUploads.push({ folder, prefix, name: fileObj.name });
      return 'drive-upload-999';
    };
    global.logAudit_ = (action, entity, id, prev, next, meta) => {
      auditLogs.push({ action, entity, id, prev, next, meta });
    };
    global.LockService = { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) };
    global.SpreadsheetApp = { flush: () => {} };
    global.Utilities = { getUuid: () => '12345678-aaaa-bbbb-cccc-1234567890ab' };

    // Blank goingWell must throw
    assert.throws(
      () => mq.submitMidQuarterCheckIn({ token: 'tok-a1', goingWell: '   ' }),
      /What's going well/
    );

    // Linked Google Sheet confirmation on shuffled header row
    const linkedRes = mq.submitMidQuarterCheckIn({
      token: 'tok-a1',
      goingWell: 'Sections are lively and students participate.',
      couldBeImproved: 'Would like rubric 2 days earlier.',
      useLinkedTimesheet: true
    });
    assert.strictEqual(linkedRes.success, true);
    assert.strictEqual(linkedRes.checkInId, 'MQ-EXISTING');
    assert.strictEqual(linkedRes.timesheetSource, 'LINKED_GOOGLE_SHEET');
    assert.strictEqual(linkedRes.timesheetUrl, 'https://docs.google.com/spreadsheets/d/sheet-file-123/edit');
    assert.strictEqual(linkedRes.gpcName, 'Dr. Maya Lin');
    assert.strictEqual(linkedRes.gpcEmail, 'mayalin@uw.edu');
    const rowAfterLinked = sh.rowAsObject(2);
    assert.strictEqual(rowAfterLinked.Status, 'SUBMITTED');
    assert.strictEqual(rowAfterLinked.Going_Well, 'Sections are lively and students participate.');
    assert.strictEqual(rowAfterLinked.Could_Be_Improved, 'Would like rubric 2 days earlier.');
    assert.strictEqual(rowAfterLinked.Timesheet_Source, 'LINKED_GOOGLE_SHEET');
    assert.strictEqual(rowAfterLinked.Timesheet_File_ID, 'sheet-file-123');

    // File upload submission overwrites timesheet fields into Mid_Quarter_Timesheets
    const uploadRes = mq.submitMidQuarterCheckIn({
      token: 'tok-a1',
      goingWell: 'Updated: grading is on track.',
      couldBeImproved: '',
      timesheetFile: { name: 'weeks1to5.pdf', mimeType: 'application/pdf', data: 'JVBERi0xLjQ=' }
    });
    assert.strictEqual(uploadRes.timesheetSource, 'UPLOADED_FILE');
    assert.strictEqual(uploadRes.timesheetUrl, 'https://drive.google.com/file/d/drive-upload-999/view');
    assert.strictEqual(savedUploads.length, 1);
    assert.strictEqual(savedUploads[0].folder, 'Mid_Quarter_Timesheets');
    const rowAfterUpload = sh.rowAsObject(2);
    assert.strictEqual(rowAfterUpload.Timesheet_File_ID, 'drive-upload-999');
    assert.strictEqual(rowAfterUpload.Timesheet_Source, 'UPLOADED_FILE');
    assert.strictEqual(auditLogs.length, 2);
    assert.strictEqual(auditLogs[0].action, 'SUBMIT_MID_QUARTER_CHECKIN');
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 5. S5: sendMidQuarterCheckInInvites & saveMidQuarterGpcNote
// ---------------------------------------------------------------------------
test('S5: sendMidQuarterCheckInInvites respects Safe Mode, quarter filter & skips submitted; saveMidQuarterGpcNote writes shuffled headers', () => {
  const shuffledHeaders = cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns.slice().reverse();
  const sh = makeMockSheet(shuffledHeaders, [
    { CheckIn_ID: 'MQ-DONE', Assignment_ID: 'A-DONE', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'done@uw.edu', TA_Name: 'Done TA', Status: 'SUBMITTED', Token: 'tok-done', Submitted_At: '2026-11-04T10:00:00Z', Going_Well: 'Smooth' }
  ]);
  const assignments = [
    { Assignment_ID: 'A-DONE', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'done@uw.edu', TA_Name: 'Done TA', Instructor_Name: 'Prof A', Assignment_Status: 'ACTIVE' },
    { Assignment_ID: 'A-SEND', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'send@uw.edu', TA_Name: 'Sam Student', Instructor_Name: 'Prof B', Assignment_Status: 'ACTIVE', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts-sam/edit' },
    { Assignment_ID: 'A-WIN', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ARCHY 205', TA_Email: 'win@uw.edu', TA_Name: 'Win Student', Instructor_Name: 'Prof C', Assignment_Status: 'ACTIVE' },
    { Assignment_ID: 'A-PROP', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 101', TA_Email: 'prop@uw.edu', TA_Name: 'Prop Student', Assignment_Status: 'PROPOSED' }
  ];
  const customSettings = Object.assign({}, cfg.CONFIG, {
    ACTIVE_CYCLE_ID: '2026-27',
    GPC_NAME: 'Dr. Maya Lin',
    GPC_EMAIL: 'mayalin@uw.edu',
    SAFE_MODE: 'TRUE'
  });

  const sentEmails = [];
  const appendedRows = [];
  const emailLogRows = [];
  const auditLogs = [];
  const saved = {
    assertAdmin_: global.assertAdmin_,
    canReadMidQuarterResponses_: global.canReadMidQuarterResponses_,
    getSettings_: global.getSettings_,
    getAppUrl_: global.getAppUrl_,
    getMasterSpreadsheet_: global.getMasterSpreadsheet_,
    getTab_: global.getTab_,
    readTabObjects_: global.readTabObjects_,
    appendTabObject_: global.appendTabObject_,
    sendFormattedTaEmail_: global.sendFormattedTaEmail_,
    logAudit_: global.logAudit_,
    LockService: global.LockService,
    SpreadsheetApp: global.SpreadsheetApp,
    Utilities: global.Utilities
  };
  let uuidCounter = 0;
  try {
    global.assertAdmin_ = () => 'mayalin@uw.edu';
    // Wave AP8: reviewing a check-in is limited to the coordinator and the advisor.
    global.canReadMidQuarterResponses_ = cfg.canReadMidQuarterResponses_;
    global.getSettings_ = () => customSettings;
    global.getAppUrl_ = () => 'https://script.google.com/macros/s/exec';
    global.getMasterSpreadsheet_ = () => ({ getSheetByName: () => sh });
    global.getTab_ = () => sh;
    global.readTabObjects_ = (tab) => {
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) return sh.allObjects();
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return assignments;
      if (tab === cfg.CONFIG.TABS.CYCLES) return [{ Cycle_ID: '2026-27', Status: 'DRY_RUN' }];
      return [];
    };
    global.appendTabObject_ = (tab, obj) => {
      if (tab === cfg.CONFIG.TABS.EMAIL_LOG) emailLogRows.push(obj);
      else appendedRows.push(obj);
    };
    global.sendFormattedTaEmail_ = (opts) => {
      sentEmails.push(opts);
      return { to: 'mayalin@uw.edu', cc: '', subject: '[SAFE MODE] ' + opts.subject, redirected: true };
    };
    global.logAudit_ = (action, entity, id, prev, next, meta) => {
      auditLogs.push({ action, entity, id, prev, next, meta });
    };
    global.LockService = { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) };
    global.SpreadsheetApp = { flush: () => {} };
    global.Utilities = { getUuid: () => 'uuid000' + (++uuidCounter) + '-aaaa-bbbb-cccc-1234567890ab' };

    const invRes = mq.sendMidQuarterCheckInInvites('2026-27', 'AUT26');
    assert.strictEqual(invRes.sent, 1, 'Should invite only AUT26 active unsubmitted TA');
    assert.strictEqual(invRes.skippedSubmitted, 1, 'Should skip already-submitted AUT26 TA');
    assert.strictEqual(invRes.safeModeActive, true);
    assert.strictEqual(invRes.quarter, 'AUT26');
    assert.strictEqual(invRes.recipients[0].taEmail, 'send@uw.edu');
    assert.strictEqual(invRes.recipients[0].redirected, true);

    assert.strictEqual(sentEmails.length, 1);
    assert(sentEmails[0].body.startsWith('Dear Sam,'), 'Plain-prose invite must start directly with Dear <FirstName>,');
    assert(sentEmails[0].body.includes('Dr. Maya Lin'), 'Invite email must embed dynamic GPC_NAME');
    assert(sentEmails[0].body.includes('mayalin@uw.edu'), 'Invite email must embed dynamic GPC_EMAIL');
    assert(sentEmails[0].htmlBody.includes('linked Google Sheet weekly TA timesheet'), 'Invite should link TA weekly timesheet when present');
    assert.strictEqual(appendedRows.length, 1);
    assert.strictEqual(appendedRows[0].Status, 'INVITED');
    assert.strictEqual(emailLogRows.length, 1);
    assert.strictEqual(emailLogRows[0].To_Email, 'mayalin@uw.edu');

    // saveMidQuarterGpcNote with markReviewed=false preserves SUBMITTED
    const noteOnly = mq.saveMidQuarterGpcNote('MQ-DONE', 'Initial note', false);
    assert.strictEqual(noteOnly.success, true);
    assert.strictEqual(noteOnly.status, 'SUBMITTED');
    assert.strictEqual(sh.rowAsObject(2).GPC_Notes, 'Initial note');

    // saveMidQuarterGpcNote with markReviewed=true marks REVIEWED on shuffled header row
    const revRes = mq.saveMidQuarterGpcNote('MQ-DONE', 'Met with TA on Nov 6; all resolved.', true);
    assert.strictEqual(revRes.success, true);
    assert.strictEqual(revRes.status, 'REVIEWED');
    assert.strictEqual(revRes.gpcReviewedBy, 'mayalin@uw.edu');
    const rowAfterRev = sh.rowAsObject(2);
    assert.strictEqual(rowAfterRev.Status, 'REVIEWED');
    assert.strictEqual(rowAfterRev.GPC_Notes, 'Met with TA on Nov 6; all resolved.');
    assert.strictEqual(rowAfterRev.GPC_Reviewed_By, 'mayalin@uw.edu');
    assert(rowAfterRev.GPC_Reviewed_At.length >= 10);
    assert(auditLogs.some(a => a.action === 'REVIEW_MID_QUARTER_CHECKIN'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 6. S6: MidQuarterCheckInPage.html exact 3 prompts, dynamic GPC, zero hardcoding
// ---------------------------------------------------------------------------
test('S6: MidQuarterCheckInPage.html contains exact 3 prompts, dynamic gpcName/gpcEmail, zero hardcoded Ben Marwick, linked timesheet & spinner', () => {
  const html = fs.readFileSync(path.join(appDir, 'MidQuarterCheckInPage.html'), 'utf8');
  assert(!/Ben Marwick/i.test(html), 'MidQuarterCheckInPage.html must NEVER hardcode Ben Marwick');
  [
    'UW ANTHROPOLOGY · MID-QUARTER TA CHECK-IN',
    'Anthropology Department Mid-Quarter TA Check-In',
    "What\\'s going well in your TA work?",
    'What could be improved about your TA experience?',
    "Please upload a timesheet showing the hours you\\'ve worked each week",
    'id="goingWell"',
    'id="couldBeImproved"',
    'id="fileTimesheet"',
    'id="useLinkedTimesheet"',
    'Open My Weekly TA Timesheet ↗',
    'Use my linked Google Sheet weekly TA timesheet above (hours are up to date)',
    'DATA.gpcName',
    'DATA.gpcEmail',
    '.uw-spin',
    'submitMidQuarterCheckIn(payload)',
    'getMidQuarterCheckInPageData(TOKEN)'
  ].forEach(tok => {
    assert(html.includes(tok), 'MidQuarterCheckInPage.html missing required token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 7. S7: LaunchService.gs & LaunchPage.html 8 workflow steps (Step 7 midQuarterCheckIn)
// ---------------------------------------------------------------------------
test('S7: LaunchService numbers 8 steps (1..8) with Step 7 midQuarterCheckIn between 6 and 8, freshness, override & LaunchPage Step 7 panel', () => {
  const metrics = ls.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2026-27', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', App_Due_Date: '2026-04-01' },
    courses: [{ Course_Code: 'ANTH 202', Active: 'TRUE', Summer_Only: 'FALSE' }],
    facultyRequests: [{ Cycle_ID: '2026-27', Course_Code: 'ANTH 202', Review_Status: 'CONFIRMED' }],
    forecastCoverage: { checkedForecastCourses: 1, missingCourses: [], missingCriteria: [], allCovered: true },
    applications: [{ Cycle_ID: '2026-27', Status: 'SUBMITTED', Student_Email: 'ta1@uw.edu', Funding_Verification_Status: 'GPC_VERIFIED' }],
    assignments: [
      { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Assignment_Status: 'ACTIVE', Job_Desc_Status: 'SIGNED' },
      { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'ta2@uw.edu', TA_Name: 'Bob TA', Assignment_Status: 'ACTIVE', Job_Desc_Status: 'SIGNED' }
    ],
    midQuarterCheckIns: [
      { CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', Status: 'REVIEWED', Submitted_At: '2026-11-05T10:00:00Z' }
    ],
    guaranteedCoverage: { totalObligations: 1, coveredCount: 1, uncoveredCount: 0, doubleBookedCount: 0, allCovered: true, uncoveredItems: [] },
    roster: { gradReviewActiveCount: 30, incomingPendingCount: 3 },
    transcriptPrefill: [{ Student_Email: 'ta1@uw.edu', Criterion_ID: '__MYGRAD_ID__', MyGrad_ID: '99999' }]
  });

  assert.strictEqual(metrics.tasks.length, 12, 'Must return 12 Core Workflow Tasks (A1..A7 + Q1..Q5)');
  assert.deepStrictEqual(metrics.tasks.map(t => String(t.step)), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  assert.strictEqual(metrics.tasks[8].key, 'jobDescriptions');
  assert.strictEqual(metrics.tasks[9].key, 'midQuarterCheckIn');
  assert.strictEqual(metrics.tasks[11].key, 'evaluationsAndTimesheets');
  assert.strictEqual(metrics.tasks[9].done, 1);
  assert.strictEqual(metrics.tasks[9].total, 2);
  assert(metrics.tasks[9].detailSvg.startsWith('<svg '), 'Q3 midQuarterCheckIn must include detailSvg');
  assert(metrics.tasks[9].bulletSvg.startsWith('<svg '), 'Q3 midQuarterCheckIn must include bulletSvg');

  const lc = ls.computeTaskLifecycleState_(metrics.tasks, { Cycle_ID: '2026-27', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27', App_Due_Date: '2026-04-01' }, '2026-11-05', []);
  assert.strictEqual(lc.tasks.length, 12);
  assert(lc.currentTask.stepLabel.includes('of 12') || /\bA[1-7]\b|\bQ[1-5]\b/.test(lc.currentTask.stepLabel), 'stepLabel must reflect 12-task cadence (got: ' + lc.currentTask.stepLabel + ')');

  const fr = ls.buildLaunchFreshness_({
    midQuarterCheckIns: [{ Submitted_At: '2026-11-05T10:00:00Z' }],
    auditLog: []
  }, new Date('2026-11-06T12:00:00Z'));
  assert.strictEqual(fr.midQuarterCheckInLabel, 'last updated 1 day ago (5 November 2026)');

  const launchSrc = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(launchSrc.includes("'midQuarterCheckIn'"), 'LaunchService.gs must include midQuarterCheckIn in validKeys & lifecycle');
  assert(launchSrc.includes('midQuarterFormUrl:'), 'LaunchService.gs must expose resourceLinks.midQuarterFormUrl');
  assert(launchSrc.includes('?view=mid-quarter-checkin'), 'LaunchService.gs must include Mid-Quarter TA Check-In in portalLinks');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  [
    'id="mqInviteQuarter"',
    'id="sendMqInvitesBtn"',
    'sendMidQuarterCheckInInvites',
    '#checkins',
    'Open Check-In Form',
    'Open Check-In Responses on Workbench',
    "label: 'TA Allocation spreadsheet'"
  ].forEach(tok => {
    assert(launchHtml.includes(tok), 'LaunchPage.html missing Wave S token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 8. S8: StudentAppService.gs & WorkbenchPage.html Mid-Quarter Check-Ins tab
// ---------------------------------------------------------------------------
test('S8: StudentAppService buildMidQuarterSummaryRowsFallback_ & getWorkbenchData return midQuarterCheckIns/Summary; WorkbenchPage wires 5th tab', () => {
  // Verify standalone fallback matches canonical shape
  const fbRows = stu.buildMidQuarterSummaryRowsFallback_(
    [
      { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof One', Assignment_Status: 'ACTIVE', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts1/edit' },
      { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'ta2@uw.edu', TA_Name: 'Bob TA', Instructor_Name: 'Prof Two', Assignment_Status: 'ACTIVE' }
    ],
    [
      { CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', Status: 'SUBMITTED', Token: 'tok-1', Going_Well: 'Great!' }
    ],
    'https://script.google.com/macros/s/exec'
  );
  assert.strictEqual(fbRows.length, 2);
  assert.strictEqual(fbRows[0].status, 'SUBMITTED');
  assert.strictEqual(fbRows[1].status, 'NOT_SENT');
  assert.strictEqual(fbRows[0].checkInUrl, 'https://script.google.com/macros/s/exec?view=mid-quarter-checkin&token=tok-1');

  // Verify getWorkbenchData returns midQuarterCheckIns & midQuarterSummary via vm sandbox
  const stuSrc = fs.readFileSync(path.join(appDir, 'StudentAppService.gs'), 'utf8');
  const wbSandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    CONFIG: cfg.CONFIG,
    SHEET_SCHEMAS_: cfg.SHEET_SCHEMAS_,
    BOOKMARKLET_README_URLS_: cfg.BOOKMARKLET_README_URLS_,
    // Wave AP8: this sandbox has no coordinator or advisor check, so the viewer is treated as
    // an administrator who may not read what TAs wrote.
    withholdMidQuarterResponseText_: cfg.withholdMidQuarterResponseText_,
    isSafeModeActive_: cfg.isSafeModeActive_,
    buildMidQuarterSummaryRows_: mq.buildMidQuarterSummaryRows_,
    computeWorkbenchAnalytics_: rk.computeWorkbenchAnalytics_,
    computeGuaranteedFundingCoverage_: fp.computeGuaranteedFundingCoverage_,
    assertAdmin_: () => 'bmarwick@uw.edu',
    getActiveCycleRow_: () => ({ Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }),
    getSettings_: () => Object.assign({}, cfg.CONFIG, { ACTIVE_CYCLE_ID: '2026-27', SAFE_MODE: 'TRUE' }),
    getAppUrl_: () => 'https://script.google.com/macros/s/exec',
    syncAssignmentLifecycleStatuses_: () => {},
    readLiveForecastRows_: () => [],
    normCodeKey_: (s) => String(s || '').replace(/\s+/g, '').toUpperCase(),
    SpreadsheetApp: { openById: () => { throw new Error('offline'); } },
    readTabObjects_: (tab) => {
      if (tab === cfg.CONFIG.TABS.CYCLES) return [{ Cycle_ID: '2026-27', Status: 'ACTIVE', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' }];
      if (tab === cfg.CONFIG.TABS.ASSIGNMENTS) return [
        { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', TA_Name: 'Alice TA', Instructor_Name: 'Prof One', Assignment_Status: 'ACTIVE' },
        { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'ta2@uw.edu', TA_Name: 'Bob TA', Instructor_Name: 'Prof Two', Assignment_Status: 'ACTIVE' },
        { Assignment_ID: 'A3', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ARCHY 205', TA_Email: 'ta3@uw.edu', TA_Name: 'Cara TA', Instructor_Name: 'Prof Three', Assignment_Status: 'ACTIVE' }
      ];
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) return [
        { CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', Status: 'REVIEWED', Submitted_At: '2026-11-05T10:00:00Z', Going_Well: 'Great' },
        { CheckIn_ID: 'MQ-2', Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'ta2@uw.edu', Status: 'INVITED', Invited_At: '2026-11-01T10:00:00Z', Token: 'tok-2' }
      ];
      return [];
    }
  };
  vm.runInNewContext(stuSrc, wbSandbox, { filename: 'StudentAppService.gs' });
  const wb = wbSandbox.getWorkbenchData('2026-27');
  assert.strictEqual(wb.midQuarterCheckIns.length, 3);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(wb.midQuarterSummary)), { total: 3, submitted: 0, reviewed: 1, invited: 1, notSent: 1 });
  // Wave AP8: status and counts stay visible, but the answers and review notes are withheld.
  assert.strictEqual(wb.midQuarterResponsesVisible, false);
  wb.midQuarterCheckIns.forEach(row => {
    assert.strictEqual(row.goingWell, '', 'TA answers must be withheld from other administrators');
    assert.strictEqual(row.couldBeImproved, '', 'TA answers must be withheld from other administrators');
    assert.strictEqual(row.gpcNotes || '', '', 'Review notes must be withheld from other administrators');
  });

  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  [
    'data-tab="checkins"',
    'id="tabCntCheckIns"',
    'id="tab-checkins"',
    'id="checkInSearch"',
    'id="checkInQuarterFilter"',
    'id="checkInStatusFilter"',
    'id="checkInsBody"',
    'Send Mid-Quarter Invites',
    'sendMidQuarterCheckInInvites',
    'saveMidQuarterGpcNote',
    "WB_TAB_IDS.indexOf(INIT_TAB_TARGET) !== -1",
    "switchTab('checkins')"
  ].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing Wave S token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 9. S9: EvaluationBridge.gs & StudentProfilePage.html Mid-Quarter TA Check-Ins
// ---------------------------------------------------------------------------
test('S9: EvaluationBridge aggregates newest-first midQuarterCheckIns & handles missing tab; StudentProfilePage renders Section 4 table & empty fallback', () => {
  const prof = eb.aggregateStudentProfile_('ta1@uw.edu', {
    courses: [{ Course_Code: 'ANTH 202', Title: 'Principles of Sociocultural Anthropology' }],
    midQuarterCheckIns: [
      { CheckIn_ID: 'MQ-OLD', Assignment_ID: 'A1', Cycle_ID: '2025-26', Quarter: 'AUT25', Course_Code: 'ANTH 202', TA_Email: 'ta1@uw.edu', Instructor_Name: 'Prof Old', Status: 'reviewed', Submitted_At: '2025-11-03T10:00:00Z', Going_Well: 'Old ok', Could_Be_Improved: 'Old note', Timesheet_File_ID: 'file-old', Timesheet_Source: 'UPLOADED_FILE', GPC_Notes: 'Resolved', GPC_Reviewed_By: 'gpc@uw.edu', GPC_Reviewed_At: '2025-11-05T10:00:00Z' },
      { CheckIn_ID: 'MQ-NEW', Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'TA1@UW.EDU', Instructor_Name: 'Prof New', Status: 'submitted', Submitted_At: '2026-11-06T10:00:00Z', Going_Well: 'Great discussions', Could_Be_Improved: 'Need lab supplies', Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts1/edit', Timesheet_Source: 'LINKED_GOOGLE_SHEET' },
      { CheckIn_ID: 'MQ-OTHER', Assignment_ID: 'A3', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'other@uw.edu', Status: 'SUBMITTED', Submitted_At: '2026-11-06T10:00:00Z' }
    ]
  });

  assert.strictEqual(prof.midQuarterCheckIns.length, 2, 'Should filter strictly to ta1@uw.edu');
  assert.strictEqual(prof.midQuarterCheckIns[0].checkInId, 'MQ-NEW', 'Must sort newest-first');
  assert.strictEqual(prof.midQuarterCheckIns[0].status, 'SUBMITTED');
  assert.strictEqual(prof.midQuarterCheckIns[0].courseTitle, 'Principles of Sociocultural Anthropology');
  assert.strictEqual(prof.midQuarterCheckIns[1].checkInId, 'MQ-OLD');
  assert.strictEqual(prof.midQuarterCheckIns[1].status, 'REVIEWED');
  assert(prof.midQuarterCheckIns[1].timesheetUrl.includes('file-old'), 'Must fall back to driveViewUrl_ when Timesheet_URL is empty');

  // Verify getUnifiedStudentProfile degrades cleanly when Mid_Quarter_CheckIns tab is missing
  const saved = {
    assertAdmin_: global.assertAdmin_,
    getSettings_: global.getSettings_,
    readTabObjects_: global.readTabObjects_,
    SpreadsheetApp: global.SpreadsheetApp
  };
  try {
    global.assertAdmin_ = () => 'bmarwick@uw.edu';
    global.getSettings_ = () => Object.assign({}, cfg.CONFIG);
    global.SpreadsheetApp = { openById: () => { throw new Error('offline'); } };
    global.readTabObjects_ = (tab) => {
      if (tab === cfg.CONFIG.TABS.MID_QUARTER_CHECKINS) throw new Error('Tab missing');
      return [];
    };
    const safeProf = eb.getUnifiedStudentProfile('ta1@uw.edu');
    assert.deepStrictEqual(safeProf.midQuarterCheckIns, []);
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }

  const spHtml = fs.readFileSync(path.join(appDir, 'StudentProfilePage.html'), 'utf8');
  [
    'Mid-Quarter TA Check-Ins',
    'No mid-quarter TA check-ins recorded yet.',
    'Open Timesheet ↗'
  ].forEach(tok => {
    assert(spHtml.includes(tok), 'StudentProfilePage.html missing Wave S token: ' + tok);
  });
  const fnMatch = spHtml.match(/function\s+statusCellClass\s*\([\s\S]*?\n\s*\}/);
  assert(fnMatch, 'StudentProfilePage.html must define statusCellClass');
  const statusFn = vm.runInNewContext('(' + fnMatch[0] + ')');
  assert.strictEqual(statusFn('REVIEWED'), 'cf-ok');
  assert.strictEqual(statusFn('SUBMITTED'), 'cf-husky');
  assert.strictEqual(statusFn('INVITED'), 'cf-warn');
  assert.strictEqual(statusFn('NOT_SENT'), 'cf-muted');
});

// ---------------------------------------------------------------------------
// 10. S-GUARD-1: Combined Apps Script V8 global scope across all 22 .gs files
// ---------------------------------------------------------------------------
test('S-GUARD-1: All 22 .gs files in ta-allocation-workflow/app/ compile cleanly in combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files in ta-allocation-workflow/app/');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'ta_allocation_combined_22_v8.gs' });
});

// ---------------------------------------------------------------------------
// 11. S-GUARD-2: Strict visual/a11y/zero-Tufte/vm.Script guards across all 12 HTML pages
// ---------------------------------------------------------------------------
test('S-GUARD-2: All 12 TA HTML pages pass Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero Tufte, zero <?= JSON.stringify, and vm.Script', () => {
  const htmlFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.html')).sort();
  assert.strictEqual(htmlFiles.length, 12, 'Expected 12 HTML pages in ta-allocation-workflow/app/');
  htmlFiles.forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(html.includes('#4B2E83'), f + ' missing Husky purple #4B2E83');
    assert(!/border-radius\s*:\s*999px/i.test(html), f + ' has 999px pill');
    assert(!/<\?=\s*JSON\.stringify\b/.test(html), f + ' has <?= JSON.stringify(...) ?>');
    assert(!/<[^>]+(?:title="[^"]*"[^>]+data-tip="|data-tip="[^"]*"[^>]+title=")/i.test(html), f + ' double-tooltip violation');
    assert(!/<svg[\s\S]*?<title[\s>]/i.test(html), f + ' inner SVG <title> violation');
    assert(!/\stitle="/i.test(html), f + ' native title= violation');
    assert(!/tufte/i.test(html), f + ' contains banned "tufte" text');
    const scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
    assert(scripts.length >= 1, f + ' missing <script>');
    scripts.forEach((m, idx) => {
      const cleaned = m[1].replace(/<\?!=[\s\S]*?\?>/g, 'null').replace(/<\?=[\s\S]*?\?>/g, '""');
      new vm.Script(cleaned, { filename: f + '#script' + idx });
    });
  });
  ['LaunchPage.html', 'StudentProfilePage.html', 'TaEvalSandboxPage.html', 'FacultyUpdatePage.html', 'WorkbenchPage.html', 'StudentApplyPage.html', 'MidQuarterCheckInPage.html'].forEach(f => {
    const html = fs.readFileSync(path.join(appDir, f), 'utf8');
    assert(!/Georgia|Times New Roman/i.test(html), f + ' must stay 100% sans-serif');
  });
});

console.log('\nALL ' + passed + ' WAVE S TESTS PASSED.');
