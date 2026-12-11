/**
 * Wave T Test Suite: Mid-Quarter Polish, Editable Invite Template, Workbench Filtered Counts & Roster App Link
 *
 * Covers:
 *   T1: LaunchPage.html removes Legacy Google Form (Reference) from Step 7 Resources and uses
 *       native Mid-Quarter TA Check-In Form in Pinned Master Resources
 *   T2: MidQuarterCheckInService.gs buildDefaultMidQuarterInviteTemplate_ (dynamic GPC_NAME/GPC_EMAIL,
 *       zero hardcoded "Ben Marwick"), composeMidQuarterCheckInInviteEmail_ customSubject/customBody
 *       placeholder substitution, URL auto-linking & omitted check-in link fallback,
 *       sendMidQuarterCheckInInvites forwarding custom subject/body; LaunchService.gs exposing
 *       breakdown.pendingByQuarter and midQuarterInviteTemplate; LaunchPage.html buildStep7ToolsHtml
 *       (#subMidQuarterEmail, #mqInviteSubject, #mqInviteBody, #resetMqTemplateBtn, toolsAboveActions,
 *       dynamic TA count on #sendMqInvitesBtn)
 *   T3: MidQuarterCheckInService.gs sendMidQuarterCheckInInvites(cycleId, null, { assignmentIds })
 *       strictly emailing only eligible unsubmitted assignments in assignmentIds (empty [] sends 0,
 *       skips SUBMITTED/REVIEWED, respects Safe Mode); WorkbenchPage.html live filtered/total counts
 *       on all 4 filterable tabs (#tabCntAsg, #tabCntFill, #tabCntJd, #tabCntCheckIns), removal of
 *       #checkInInviteQuarter, dynamic Send Mid-Quarter Invites (N students) label/disabled state
 *       passing exact { assignmentIds }, Select Ready / Change Pending (N visible), and
 *       Batch Send Emails (N selected)
 *   T4: LaunchPage.html Pinned Master Resources includes Graduate Review Roster (Web App)
 *       linking to res.gradReviewRosterUrl
 *   Guards: Combined Apps Script V8 global scope across all 22 .gs files + strict visual/a11y/zero-Tufte/
 *           vm.Script checks across all 12 HTML pages in ta-allocation-workflow/app/.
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
    getLastColumn: () => headers.length,
    getLastRow: () => grid.length,
    getRange: (row, col, numRows, numCols) => ({
      getValues: () => {
        const out = [];
        for (let r = 0; r < (numRows || 1); r++) {
          const src = grid[row - 1 + r] || [];
          const slice = [];
          for (let c = 0; c < (numCols || 1); c++) {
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

console.log('Running Wave T (T1-T4: Native Check-In Resources, Editable Invite Template, Workbench Filtered Counts & Roster Web App Link) Test Suite...\n');

// ---------------------------------------------------------------------------
// 1. T1 & T4: LaunchPage.html Pinned Master Resources & Step 7 Resources
// ---------------------------------------------------------------------------
test('T1 & T4: LaunchPage removes Legacy Google Form from Step 7 & Pinned Master Resources, links native Check-In Form & Graduate Review Roster Web App', () => {
  const html = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  assert(!html.includes('Legacy Google Form (Reference)'), 'Step 7 Resources must not include Legacy Google Form (Reference)');
  assert(!html.includes('Mid-Quarter TA Check-In (Legacy Form)'), 'Pinned Master Resources must not include Legacy Form label');

  assert(
    html.includes("{ label: 'Mid-Quarter TA Check-In Form', url: appUrl + '?view=mid-quarter-checkin', tag: 'In-App Form' }"),
    'Pinned Master Resources must include native Mid-Quarter TA Check-In Form'
  );
  assert(
    html.includes("{ label: 'Roster (Graduate Review)', url: res.gradReviewRosterUrl, tag: 'Staff page' }"),
    'T4: Pinned Master Resources must include Graduate Review Roster (Web App) linking to res.gradReviewRosterUrl'
  );
  // Step 7 Resources links native form (not legacy form)
  const step7Start = html.indexOf("t.key === 'midQuarterCheckIn'");
  const step7End = html.indexOf("t.key === 'evaluationsAndTimesheets'", step7Start);
  assert(step7Start !== -1 && step7End > step7Start);
  const step7Chunk = html.slice(step7Start, step7End);
  assert(step7Chunk.includes("label: 'Mid-Quarter TA Check-In Form'"), 'Step 7 Resources must link native Mid-Quarter TA Check-In Form');
  assert(!step7Chunk.includes('midQuarterFormUrl'), 'Step 7 Resources must not reference legacy midQuarterFormUrl');
});

// ---------------------------------------------------------------------------
// 2. T2 (Backend): buildDefaultMidQuarterInviteTemplate_ & composeMidQuarterCheckInInviteEmail_
// ---------------------------------------------------------------------------
test('T2 (Backend): buildDefaultMidQuarterInviteTemplate_ uses dynamic GPC; composeMidQuarterCheckInInviteEmail_ substitutes placeholders, auto-links URLs & appends missing link', () => {
  const customSettings = Object.assign({}, cfg.CONFIG, {
    GPC_NAME: 'Dr. Maya Lin',
    GPC_EMAIL: 'mayalin@uw.edu',
    EMAIL_PREFIX_ALLOC: '[TA Allocation]'
  });

  const tpl = mq.buildDefaultMidQuarterInviteTemplate_(customSettings);
  assert(tpl.subjectTemplate.includes('{{COURSE_CODE}}') && tpl.subjectTemplate.includes('{{QUARTER}}'));
  assert(tpl.bodyTemplate.includes('Dr. Maya Lin') && tpl.bodyTemplate.includes('mayalin@uw.edu'));
  assert(!/Ben Marwick/i.test(tpl.subjectTemplate + tpl.bodyTemplate), 'Default template must never hardcode Ben Marwick');
  ['{{COURSE_CODE}}', '{{QUARTER}}', '{{CHECKIN_URL}}', '{{TIMESHEET_URL}}'].forEach(ph => {
    assert(tpl.bodyTemplate.includes(ph), 'Default body template missing placeholder ' + ph);
  });

  const asg = {
    Assignment_ID: 'A-10',
    Course_Code: 'ANTH 202',
    Quarter: 'AUT26',
    TA_Name: 'Jordan Lee',
    TA_Email: 'jlee@uw.edu',
    Timesheet_URL: 'https://docs.google.com/spreadsheets/d/ts-jlee/edit'
  };
  const checkInUrl = 'https://script.google.com/macros/s/exec?view=mid-quarter-checkin&token=tok-jlee';

  // Custom subject/body WITH {{CHECKIN_URL}} and {{TIMESHEET_URL}}
  const customMail = mq.composeMidQuarterCheckInInviteEmail_(asg, {
    settings: customSettings,
    checkInUrl: checkInUrl,
    timesheetUrl: asg.Timesheet_URL,
    customSubject: 'Mid-Quarter Note for {{TA_FIRST_NAME}} in {{COURSE_CODE}} ({{QUARTER}})',
    customBody: 'Hi {{TA_FIRST_NAME}} ({{TA_NAME}}), please complete {{CHECKIN_URL}} for {{COURSE_CODE}}.\n\nReview hours at {{TIMESHEET_URL}} and contact {{GPC_NAME}} ({{GPC_EMAIL}}) with questions.'
  });
  assert(customMail.subject.includes('Jordan') && customMail.subject.includes('ANTH 202'));
  assert(customMail.body.startsWith('Dear Jordan,'), 'Must preserve Dear <FirstName>, greeting');
  assert(customMail.body.includes(checkInUrl), 'Must substitute {{CHECKIN_URL}}');
  assert(customMail.body.includes(asg.Timesheet_URL), 'Must substitute {{TIMESHEET_URL}}');
  assert(customMail.body.includes('Dr. Maya Lin') && customMail.body.includes('mayalin@uw.edu'));
  assert(customMail.htmlBody.includes('href="' + checkInUrl.replace(/&/g, '&amp;') + '"'), 'HTML email must auto-link checkInUrl');
  assert(customMail.htmlBody.includes('href="' + asg.Timesheet_URL + '"'), 'HTML email must auto-link timesheetUrl');

  // Custom body OMITTING {{CHECKIN_URL}} must append fallback check-in link paragraph
  const omittedLinkMail = mq.composeMidQuarterCheckInInviteEmail_(asg, {
    settings: customSettings,
    checkInUrl: checkInUrl,
    customSubject: 'Check-In Reminder: {{COURSE_CODE}}',
    customBody: 'Quick mid-quarter check-in for {{COURSE_CODE}}. Let me know how things are going.'
  });
  assert(omittedLinkMail.body.includes(checkInUrl), 'Fallback paragraph must include checkInUrl when omitted from customBody');
  assert(omittedLinkMail.htmlBody.includes('Mid-Quarter TA Check-In form'), 'Fallback paragraph must label Mid-Quarter TA Check-In form');
});

// ---------------------------------------------------------------------------
// 3. T2 (LaunchService & LaunchPage): pendingByQuarter, midQuarterInviteTemplate & #subMidQuarterEmail
// ---------------------------------------------------------------------------
test('T2 (Launch): LaunchService computes breakdown.pendingByQuarter & exposes midQuarterInviteTemplate; LaunchPage renders #subMidQuarterEmail above Step 7 actions', () => {
  const metrics = ls.buildLaunchStageMetrics_({
    cycle: { Cycle_ID: '2026-27', Published_Version: 'v1.0', Quarter_AU: 'AUT26', Quarter_WI: 'WIN27', Quarter_SP: 'SPR27' },
    courses: [{ Course_Code: 'ANTH 202', Active: 'TRUE', Summer_Only: 'FALSE' }],
    facultyRequests: [],
    forecastCoverage: { checkedForecastCourses: 1, missingCourses: [], missingCriteria: [], allCovered: true },
    applications: [],
    assignments: [
      { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'a@uw.edu', TA_Name: 'Alice', Assignment_Status: 'ACTIVE' },
      { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'b@uw.edu', TA_Name: 'Bob', Assignment_Status: 'ACTIVE' },
      { Assignment_ID: 'A3', Cycle_ID: '2026-27', Quarter: 'WIN27', Course_Code: 'ARCHY 205', TA_Email: 'c@uw.edu', TA_Name: 'Cara', Assignment_Status: 'ACCEPTED' }
    ],
    midQuarterCheckIns: [
      { CheckIn_ID: 'MQ-1', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'a@uw.edu', Status: 'SUBMITTED', Submitted_At: '2026-11-04T10:00:00Z' }
    ]
  });

  const mqTask = metrics.tasks.find(t => t.key === 'midQuarterCheckIn');
  assert(mqTask && mqTask.breakdown && mqTask.breakdown.pendingByQuarter, 'midQuarterCheckIn must include breakdown.pendingByQuarter');
  assert.strictEqual(mqTask.breakdown.pendingByQuarter.AUT26, 1, 'AUT26 should have 1 pending TA (A2)');
  assert.strictEqual(mqTask.breakdown.pendingByQuarter.WIN27, 1, 'WIN27 should have 1 pending TA (A3)');
  assert.strictEqual(mqTask.breakdown.pendingByQuarter.SPR27, 0, 'SPR27 should have 0 pending TAs');
  assert.strictEqual(mqTask.breakdown.pendingByQuarter.ALL, 2, 'ALL should sum to 2 pending TAs');

  const launchGs = fs.readFileSync(path.join(appDir, 'LaunchService.gs'), 'utf8');
  assert(launchGs.includes('midQuarterInviteTemplate:'), 'getLaunchDashboardData must expose midQuarterInviteTemplate');

  const launchHtml = fs.readFileSync(path.join(appDir, 'LaunchPage.html'), 'utf8');
  [
    'function buildStep7ToolsHtml(d)',
    'id="subMidQuarterEmail"',
    'id="mqInviteSubject"',
    'id="mqInviteBody"',
    'id="resetMqTemplateBtn"',
    'onMqInviteQuarterChange',
    "t.key === 'applicationsAndFunding' || t.key === 'midQuarterCheckIn'",
    'UI_CACHE.mqCustomSubject',
    'UI_CACHE.mqCustomBody',
    'customSubject: customSubject',
    'customBody: customBody'
  ].forEach(tok => {
    assert(launchHtml.includes(tok), 'LaunchPage.html missing Wave T2 token: ' + tok);
  });
});

// ---------------------------------------------------------------------------
// 4. T3 (Backend): sendMidQuarterCheckInInvites({ assignmentIds, customSubject, customBody })
// ---------------------------------------------------------------------------
test('T3 (Backend): sendMidQuarterCheckInInvites strictly filters by options.assignmentIds, sends 0 on empty [], skips submitted, respects Safe Mode & custom text', () => {
  const sh = makeMockSheet(cfg.SHEET_SCHEMAS_.Mid_Quarter_CheckIns, [
    { CheckIn_ID: 'MQ-SUB', Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'sub@uw.edu', TA_Name: 'Submitted TA', Status: 'SUBMITTED', Token: 'tok-sub', Submitted_At: '2026-11-04T10:00:00Z' }
  ]);
  const assignments = [
    { Assignment_ID: 'A1', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ANTH 202', TA_Email: 'sub@uw.edu', TA_Name: 'Submitted TA', Assignment_Status: 'ACTIVE' },
    { Assignment_ID: 'A2', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'BIO A 201', TA_Email: 'alice@uw.edu', TA_Name: 'Alice TA', Assignment_Status: 'ACTIVE' },
    { Assignment_ID: 'A3', Cycle_ID: '2026-27', Quarter: 'AUT26', Course_Code: 'ARCHY 205', TA_Email: 'bob@uw.edu', TA_Name: 'Bob TA', Assignment_Status: 'ACTIVE' }
  ];
  const customSettings = Object.assign({}, cfg.CONFIG, {
    ACTIVE_CYCLE_ID: '2026-27',
    GPC_NAME: 'Dr. Maya Lin',
    GPC_EMAIL: 'mayalin@uw.edu',
    SAFE_MODE: 'TRUE'
  });

  const sentEmails = [];
  const saved = {
    assertAdmin_: global.assertAdmin_,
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
  let uuidN = 0;
  try {
    global.assertAdmin_ = () => 'mayalin@uw.edu';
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
    global.appendTabObject_ = () => {};
    global.sendFormattedTaEmail_ = (opts) => {
      sentEmails.push(opts);
      return { to: 'mayalin@uw.edu', cc: '', subject: '[SAFE MODE] ' + opts.subject, redirected: true };
    };
    global.logAudit_ = () => {};
    global.LockService = { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) };
    global.SpreadsheetApp = { flush: () => {} };
    global.Utilities = { getUuid: () => 't3uuid0' + (++uuidN) + '-aaaa-bbbb-cccc-1234567890ab' };

    // Empty assignmentIds [] sends 0 cleanly
    const emptyRes = mq.sendMidQuarterCheckInInvites('2026-27', null, { assignmentIds: [] });
    assert.strictEqual(emptyRes.sent, 0);
    assert.strictEqual(sentEmails.length, 0);

    // Filtered subset ['A1', 'A2'] skips submitted A1, emails ONLY A2 (never A3!), respects Safe Mode & custom text
    const subsetRes = mq.sendMidQuarterCheckInInvites('2026-27', null, {
      assignmentIds: ['A1', 'A2'],
      customSubject: 'Custom Check-In for {{COURSE_CODE}}',
      customBody: 'Custom note for {{TA_FIRST_NAME}} in {{COURSE_CODE}}: {{CHECKIN_URL}}'
    });
    assert.strictEqual(subsetRes.sent, 1, 'Must send strictly to A2 (skipping submitted A1 and unfiltered A3)');
    assert.strictEqual(subsetRes.skippedSubmitted, 1);
    assert.strictEqual(subsetRes.safeModeActive, true);
    assert.strictEqual(subsetRes.recipients.length, 1);
    assert.strictEqual(subsetRes.recipients[0].assignmentId, 'A2');
    assert.strictEqual(subsetRes.recipients[0].redirected, true);
    assert.strictEqual(sentEmails.length, 1);
    assert.strictEqual(sentEmails[0].subject, 'Custom Check-In for BIO A 201');
    assert(sentEmails[0].body.includes('Custom note for Alice in BIO A 201'));
  } finally {
    Object.keys(saved).forEach(k => { global[k] = saved[k]; });
  }
});

// ---------------------------------------------------------------------------
// 5. T3 (Frontend): WorkbenchPage.html live filtered/total counts & strict filtered sending
// ---------------------------------------------------------------------------
test('T3 (Workbench): WorkbenchPage removes #checkInInviteQuarter, updates filtered/total counts on all 4 tabs & sends strict { assignmentIds }', () => {
  const wbHtml = fs.readFileSync(path.join(appDir, 'WorkbenchPage.html'), 'utf8');
  assert(!wbHtml.includes('checkInInviteQuarter'), 'Redundant #checkInInviteQuarter must be removed from WorkbenchPage.html');
  [
    'function formatTabCount(filteredCount, totalCount)',
    'tabCntAsg.textContent = formatTabCount(',
    'tabCntFill.textContent = formatTabCount(',
    'tabCntJd.textContent = formatTabCount(',
    'tabCntCi.textContent = formatTabCount(',
    'CURRENT_FILTERED_CHECKINS',
    'id="btnSendCheckInInvites"',
    'id="btnSelectReadyChange"',
    // Wave AS Part 2: the button reads "Select Ready to Send"; it still counts both statuses.
    "Select Ready to Send (' + visibleReadyOrChangeCount + ' visible)'",
    "return s === 'READY_TO_NOTIFY' || s === 'CHANGE_PENDING';",
    "Send Course Notices (' + SELECTED_ASG_IDS.size + ' selected)'",
    'Filtered view (',
    'sendMidQuarterCheckInInvites(ACTIVE_CYCLE_ID, null, { assignmentIds: assignmentIds })'
  ].forEach(tok => {
    assert(wbHtml.includes(tok), 'WorkbenchPage.html missing Wave T3 token: ' + tok);
  });

  // Execute formatTabCount directly
  const fnMatch = wbHtml.match(/function\s+formatTabCount\s*\([\s\S]*?\n\s*\}/);
  assert(fnMatch, 'WorkbenchPage.html must define formatTabCount');
  const fmtFn = vm.runInNewContext('(' + fnMatch[0] + ')');
  assert.strictEqual(fmtFn(5, 12), '5/12');
  assert.strictEqual(fmtFn(12, 12), '12');
  assert.strictEqual(fmtFn(0, 8), '0/8');
});

// ---------------------------------------------------------------------------
// 6. T-GUARD-1: Combined Apps Script V8 global scope across all 22 .gs files
// ---------------------------------------------------------------------------
test('T-GUARD-1: All 22 .gs files in ta-allocation-workflow/app/ compile cleanly in combined Apps Script V8 global scope', () => {
  const gsFiles = fs.readdirSync(appDir).filter(f => f.endsWith('.gs')).sort();
  assert.strictEqual(gsFiles.length, 23, 'Expected 23 .gs files in ta-allocation-workflow/app/');
  const combined = gsFiles.map(f => '// === ' + f + ' ===\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
  new vm.Script(combined, { filename: 'ta_allocation_combined_wave_t_v8.gs' });
});

// ---------------------------------------------------------------------------
// 7. T-GUARD-2: Strict visual/a11y/zero-Tufte/vm.Script guards across all 12 HTML pages
// ---------------------------------------------------------------------------
test('T-GUARD-2: All 12 TA HTML pages pass Husky, sans-serif, zero 999px pills, zero title=, zero SVG <title>, zero Tufte, zero <?= JSON.stringify, and vm.Script', () => {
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

console.log('\nALL ' + passed + ' WAVE T TESTS PASSED.');
