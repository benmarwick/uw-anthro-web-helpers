/* Wave AQ: one top banner shared with TA Allocation, one status-label map, no second account line
   on the Graduate Review admin pages, role gates on the staff pages, a remembered Advanced choice,
   and a staff landing page.
   Run with: node --test "grad-progress-review-workflow/app/tests/*.test.js" */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..');
const TA_APP = path.join(APP, '..', '..', 'ta-allocation-workflow', 'app');
const read = name => fs.readFileSync(path.join(APP, name), 'utf8').replace(/\r\n/g, '\n');
const readTa = name => fs.readFileSync(path.join(TA_APP, name), 'utf8').replace(/\r\n/g, '\n');

const BLOCK_START = '/* === UW SHARED SHELL: START ===';
const BLOCK_END = '/* === UW SHARED SHELL: END === */';

/* The shared shell block of one app's WebApp.gs. */
function sharedBlock(source) {
  const start = source.indexOf(BLOCK_START);
  const end = source.indexOf(BLOCK_END);
  assert.ok(start !== -1 && end > start, 'shared shell block not found');
  return source.slice(start, end + BLOCK_END.length);
}

const ADVISOR = 'advisor@uw.edu';
const COORDINATOR = 'coordinator@uw.edu';
const ALTERNATE = 'alternate@uw.edu';
const SPECIAL_REVIEWER = 'special@uw.edu';
const FACULTY = 'faculty@uw.edu';
const STUDENT = 'student@uw.edu';

/* Graduate Review's WebApp.gs with its configuration, roles, sheets and services stubbed.
   options: { files, viewer, taStaff (addresses in TA Allocation's Settings, or null when unreadable) } */
function loadWebApp(options) {
  const opts = options || {};
  const norm = x => String(x || '').trim().toLowerCase();
  const store = {};
  const cache = {};
  const served = [];
  const counts = { tableReads: 0, settingsReads: 0 };
  /* The coordinator advises the first student, so that student's reviewer is the special reviewer. */
  const students = [
    { Email: 'advisee@uw.edu', Alternate_Reviewer: SPECIAL_REVIEWER, recused: true },
    { Email: 'other@uw.edu', Alternate_Reviewer: '', recused: false }
  ];
  const reviewerOf = s => (s.recused ? (norm(s.Alternate_Reviewer) || ALTERNATE) : COORDINATOR);
  const taSettingsRows = opts.taStaff === null ? null : [
    ['Key', 'Value'],
    ['GPC_EMAIL', COORDINATOR],
    ['ADVISOR_EMAIL', ADVISOR],
    ['ADMIN_EMAILS', (opts.taStaff || []).join(', ')],
    ['SOMETHING_ELSE', 'not-staff@uw.edu']
  ];
  const ctx = {
    console: console,
    C_: () => ({
      APP_URL: 'https://example.test/gr/exec',
      GPC_EMAIL: COORDINATOR,
      ADMIN_EMAIL: ADVISOR + ', second-admin@uw.edu',
      ALTERNATE_EMAIL: ALTERNATE,
      CF_RELEASE_OFFSET_DAYS: { SPR: 14 },
      SHEETS: opts.schedule ? { STUDENTS: 'Students', REVIEWS: 'Reviews', SCHEDULE: 'Schedule' } : { STUDENTS: 'Students', REVIEWS: 'Reviews' }
    }),
    ADV_TA_APP_BASE_URL_: 'https://example.test/ta/exec',
    ROSTER_TA_ALLOC_SPREADSHEET_ID_: 'ta-sheet-id',
    normEmail_: norm,
    parseAdminEmailList_: raw => String(raw || '').split(/[,;\s]+/).map(norm).filter(Boolean),
    activeEmail_: () => norm(opts.viewer),
    isAdmin_: email => email === ADVISOR,
    isGpc_: email => email === COORDINATOR,
    isAlternate_: email => email === ALTERNATE,
    canReviewStudent_: (email, s) => !!email && email === reviewerOf(s),
    reviewableStudents_: email => students.filter(s => email === reviewerOf(s)).map(s => norm(s.Email)),
    readTable_: (name) => {
      counts.tableReads++;
      if (name === 'Schedule') {
        if (opts.scheduleFails) throw new Error('schedule sheet problem');
        return opts.schedule;
      }
      if (name === 'Students') return students;
      return [{ Student_Email: 'other@uw.edu' }];
    },
    activeCourseFeedbackQuarter_: () => 'AUT2026',
    logError_: () => {},
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
        setProperty: (key, value) => { store[key] = String(value); },
        deleteProperty: (key) => { delete store[key]; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: key => (Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null),
        put: (key, value) => { cache[key] = value; },
        remove: (key) => { delete cache[key]; }
      })
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: () => {
          counts.settingsReads++;
          if (!taSettingsRows) return null;
          return {
            getLastRow: () => taSettingsRows.length,
            getRange: () => ({ getValues: () => taSettingsRows })
          };
        }
      })
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT' },
      createHtmlOutputFromFile: name => ({ getContent: () => (opts.files && opts.files[name]) || '' }),
      createHtmlOutput: (html) => {
        const out = { kind: 'gate', html: html, setTitle: (title) => { out.title = title; return out; }, addMetaTag: () => out, setXFrameOptionsMode: () => out };
        served.push(out);
        return out;
      },
      createTemplateFromFile: (fileName) => {
        const tpl = { kind: 'page', file: fileName };
        tpl.evaluate = () => ({ setTitle: () => ({ addMetaTag: () => ({ setXFrameOptionsMode: () => tpl }) }), addMetaTag: () => tpl });
        served.push(tpl);
        return tpl;
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(read('WebApp.gs'), ctx);
  /* The real calendar rules and course feedback window, for the status strip. */
  if (opts.withDates) {
    vm.runInContext(read('CoreDates.gs'), ctx);
    vm.runInContext(read('CourseFeedback.gs'), ctx);
  }
  ctx.served = served;
  ctx.store = store;
  ctx.cacheStore = cache;
  ctx.counts = counts;
  return ctx;
}

/* What doGet served for one view: the page file, or 'gate' for the role page. */
function servedFor(viewer, parameter) {
  const ctx = loadWebApp({ viewer: viewer, taStaff: [] });
  ctx.doGet({ parameter: parameter });
  const last = ctx.served[ctx.served.length - 1];
  return last.kind === 'gate' ? 'gate' : last.file;
}

const ADMIN_PAGES = [
  { file: 'RosterPage.html', view: 'roster' },
  { file: 'ReviewRelease.html', view: 'release' },
  { file: 'Program.html', view: 'program' },
  { file: 'GpaTodosPage.html', view: 'gpa-todos' }
];

/* ---------------- AQ5: the same banner code as TA Allocation ---------------- */

test('AQ5: the shared shell block is identical to the copy in TA Allocation', () => {
  assert.equal(sharedBlock(read('WebApp.gs')), sharedBlock(readTa('WebApp.gs')));
});

/* ---------------- AQ1: the banner on Graduate Review pages ---------------- */

test('AQ1: the Graduate Review wrapper draws the three groups, marks the current page and offers Switch account', () => {
  const ctx = loadWebApp({ viewer: COORDINATOR, taStaff: [] });
  const html = ctx.renderGprAdminNav_('release', COORDINATOR);
  ['TA Allocation', 'Students &amp; Advising', 'Graduate Review'].forEach((label) => {
    assert.ok(html.includes('<span class="uw-suite-group-label">' + label + '</span>'), 'group label: ' + label);
  });
  ['MyAnthGrad', 'Workbench', 'ASE Editor', 'Students', 'Advising To-Dos', 'Roster', 'Release', 'Annual Review'].forEach((label) => {
    assert.ok(html.includes('>' + label + '</a>'), 'link: ' + label);
  });
  assert.ok(html.includes('href="https://example.test/ta/exec?view=launch&amp;adv=0" target="_top" data-other-app="1"'), 'TA Allocation links use its address and carry the Advanced choice');
  assert.ok(html.includes('href="https://example.test/gr/exec?view=release" target="_top" class="is-active" aria-current="page"'));
  assert.equal(html.split('class="is-active"').length - 1, 1, 'one current page');
  const continueUrl = encodeURIComponent('https://example.test/gr/exec?view=release');
  assert.ok(html.includes('AccountChooser?continue=' + continueUrl), 'Switch account returns to this page');
  assert.equal(html.split(COORDINATOR).length - 1, 1, 'the address appears once');
  assert.ok(!html.includes('Signed in as') && !html.includes('uw-adv-banner'));
});

test('AQ1: every Graduate Review admin page draws the banner once and names its own page', () => {
  ADMIN_PAGES.forEach((page) => {
    const calls = read(page.file).match(/<\?!= renderGprAdminNav_\('[^']+', viewerEmail\) \?>/g) || [];
    assert.equal(calls.length, 1, page.file + ' draws the banner once');
    assert.equal(calls[0], "<?!= renderGprAdminNav_('" + page.view + "', viewerEmail) ?>");
  });
});

/* ---------------- AQ3: what the banner replaces is gone ---------------- */

test('AQ3: admin pages do not repeat "Signed in as" or carry their own sign-out link', () => {
  ADMIN_PAGES.forEach((page) => {
    const html = read(page.file);
    assert.ok(!html.includes('Signed in as'), page.file + ' repeats "Signed in as"');
    assert.ok(!html.includes('accounts.google.com/Logout'), page.file + ' has its own sign-out link');
  });
});

test('AQ3 and AQ8: the page styles no longer style the banner or an Advanced band', () => {
  const styles = read('Styles.html');
  ['.uw-suite-', '.uw-adv-banner', '.uw-acct-chip', '.uw-adv-toggle'].forEach((selector) => {
    assert.ok(!styles.includes(selector), 'Styles.html still has ' + selector);
  });
  assert.ok(styles.includes('body:not(.uw-advanced-on) .uw-adv-only { display: none !important; }'), 'the Routine and Advanced rule stays');
});

/* ---------------- AQ5: one status-label map ---------------- */

test('AQ5: the common page script gets its status labels from the shared map', () => {
  const ctx = loadWebApp({ files: { Common: '<script>var COMMON_LOADED = true;</script>', Styles: '<style>body{}</style>' } });
  const common = ctx.include_('Common');
  assert.ok(common.startsWith('<script>var COMMON_LOADED = true;</script><script id="uwStatusLabelsScript">'));
  assert.equal(ctx.include_('Styles'), '<style>body{}</style>', 'other files are passed through unchanged');

  const browser = {};
  browser.window = browser;
  vm.createContext(browser);
  const appended = common.slice(common.indexOf('<script id="uwStatusLabelsScript">') + '<script id="uwStatusLabelsScript">'.length, common.lastIndexOf('</script>'));
  vm.runInContext(appended, browser);
  assert.equal(browser.uwHumanStatus('student_ack_pending'), 'Awaiting student sign-off');
  assert.equal(browser.uwHumanStatus('PROGRAM_PENDING'), 'Ready for program decision');
  assert.equal(browser.uwHumanStatus('OFFER_SENT'), 'Offer sent — awaiting TA', 'TA Allocation codes are labelled here too');
  assert.equal(browser.uwHumanStatus('UNKNOWN_CODE'), 'UNKNOWN_CODE');

  assert.ok(!read('Common.html').includes('function uwHumanStatus('), 'Common.html keeps no second map');
});

test('AQ5: pages that label statuses still load the common page script', () => {
  ['Program.html', 'ReviewRelease.html'].forEach((file) => {
    const html = read(file);
    assert.ok(html.includes('uwHumanStatus('), file + ' uses the labels');
    assert.ok(html.includes("<?!= include_('Common') ?>"), file + ' loads the common script');
    assert.ok(html.indexOf("<?!= include_('Common') ?>") < html.lastIndexOf('uwHumanStatus('), file + ' loads it before using it');
  });
});

/* ---------------- AQ4: role gates and hidden links ---------------- */

test('AQ4: each staff page opens only for the people its own data lets in', () => {
  const table = [
    /* viewer            roster         release          program    to-dos */
    [ADVISOR,          'RosterPage', 'gate',          'gate',    'GpaTodosPage'],
    [COORDINATOR,      'RosterPage', 'ReviewRelease', 'Program', 'GpaTodosPage'],
    [ALTERNATE,        'gate',       'ReviewRelease', 'Program', 'gate'],
    [SPECIAL_REVIEWER, 'gate',       'ReviewRelease', 'Program', 'gate'],
    [FACULTY,          'gate',       'gate',          'gate',    'gate'],
    ['',               'gate',       'gate',          'gate',    'gate']
  ];
  table.forEach((row) => {
    const got = ['roster', 'release', 'program', 'gpa-todos'].map(view => servedFor(row[0], { view: view }));
    assert.equal(got.join(' | '), row.slice(1).join(' | '), 'pages for ' + (row[0] || 'nobody signed in'));
  });
});

test('AQ4: the role page says who can use the page, who to contact, and how to switch account', () => {
  const ctx = loadWebApp({ viewer: FACULTY, taStaff: [] });
  ctx.doGet({ parameter: { view: 'release' } });
  const gate = ctx.served[0];
  assert.ok(gate.html.includes('<h2>This page is not available to your role</h2>'));
  assert.ok(gate.html.includes('<h1>Release</h1>'), 'the page is called by its banner name');
  assert.ok(gate.html.includes('You are signed in as <strong>' + FACULTY + '</strong>.'));
  assert.ok(gate.html.includes('Release is for the Graduate Program Coordinator, or the alternate reviewer for students the coordinator advises.'));
  assert.ok(gate.html.includes('Graduate Program Coordinator: <a href="mailto:' + COORDINATOR + '">'));
  assert.ok(gate.html.includes('Graduate Program Advisor: <a href="mailto:' + ADVISOR + '">'));
  assert.ok(!gate.html.includes('second-admin@uw.edu'), 'one contact per role');
  const continueUrl = encodeURIComponent('https://example.test/gr/exec?view=release');
  assert.ok(gate.html.includes('AccountChooser?continue=' + continueUrl + '" target="_top" rel="noopener">Switch account</a>'));
  assert.ok(gate.html.includes('href="https://example.test/gr/exec?view=student" target="_top">Open my course feedback page</a>'));
  assert.ok(gate.title.startsWith('Release is not available to your role'));
});

test('AQ4: the banner hides the links a person cannot use', () => {
  const hiddenFor = (viewer, taStaff) => loadWebApp({ viewer: viewer, taStaff: taStaff }).gprHiddenLinkIds_(viewer).join(', ');
  assert.equal(hiddenFor(COORDINATOR, []), '', 'the coordinator sees every link');
  assert.equal(hiddenFor(ADVISOR, []), 'release, program', 'the advisor does not review');
  assert.equal(hiddenFor(ALTERNATE, []), 'roster, gpa-todos, launch, workbench, curation, student-profile', 'the alternate reviews only');
  assert.equal(hiddenFor(ALTERNATE, [ALTERNATE]), 'roster, gpa-todos', 'TA Allocation links stay for someone its Settings lists as staff');
  assert.equal(hiddenFor(ALTERNATE, null), 'roster, gpa-todos', 'TA Allocation links stay when its Settings cannot be read');
  assert.equal(hiddenFor('', []), '', 'nothing is worked out for nobody');

  const bar = loadWebApp({ viewer: ADVISOR, taStaff: [] }).renderGprAdminNav_('roster', ADVISOR);
  assert.ok(bar.includes('>Roster</a>') && !bar.includes('>Release</a>') && !bar.includes('>Annual Review</a>'));
  assert.ok(bar.includes('>MyAnthGrad</a>') && bar.includes('>Advising To-Dos</a>'));
});

test('AQ4: the hidden links are worked out once and then kept, so a page does not re-read the sheets', () => {
  const ctx = loadWebApp({ viewer: ADVISOR, taStaff: [] });
  ctx.gprHiddenLinkIds_(ADVISOR);
  const tableReads = ctx.counts.tableReads;
  const settingsReads = ctx.counts.settingsReads;
  assert.ok(tableReads > 0 && settingsReads === 1, 'the first call reads');
  ctx.gprHiddenLinkIds_(ADVISOR);
  ctx.renderGprAdminNav_('roster', ADVISOR);
  assert.equal(ctx.counts.tableReads, tableReads, 'no more sheet reads');
  assert.equal(ctx.counts.settingsReads, settingsReads, 'no more Settings reads');

  const coordinatorCtx = loadWebApp({ viewer: COORDINATOR, taStaff: [] });
  coordinatorCtx.gprHiddenLinkIds_(COORDINATOR);
  assert.equal(coordinatorCtx.counts.tableReads, 0, 'the coordinator needs no sheet read at all');
});

test('AQ4: the alert tracker checks the same role as the Annual Review page', () => {
  const reviews = read('Reviews.gs');
  const start = reviews.indexOf('function alertTracker() {');
  const body = reviews.slice(start, start + 400);
  assert.ok(start !== -1 && body.includes("if (!canOpenProgramPage_(email)) throw new Error('This page is for the GPC.');"));
  assert.ok(body.indexOf('canOpenProgramPage_(email)') < body.indexOf('readTable_('), 'the check comes before any data is read');
});

/* ---------------- AQ6: the Advanced choice ---------------- */

test('AQ6: staff can save the choice, the next banner shows it, and a TA Allocation link can set it', () => {
  const ctx = loadWebApp({ viewer: ADVISOR, taStaff: [] });
  assert.equal(ctx.uwSaveAdvancedPreference(true), true);
  assert.equal(ctx.store['UW_ADVANCED_' + ADVISOR], '1');
  assert.ok(ctx.renderGprAdminNav_('roster', ADVISOR).includes('aria-pressed="true"'));
  ctx.doGet({ parameter: { view: 'roster', adv: '0' } });
  assert.equal(ctx.store['UW_ADVANCED_' + ADVISOR], undefined, 'adv=0 on a link turns it off');
  ctx.doGet({ parameter: { view: 'roster', adv: '1' } });
  assert.equal(ctx.store['UW_ADVANCED_' + ADVISOR], '1', 'adv=1 on a link turns it on');

  const facultyCtx = loadWebApp({ viewer: FACULTY, taStaff: [] });
  assert.throws(() => facultyCtx.uwSaveAdvancedPreference(true), /Only staff/);
  facultyCtx.doGet({ parameter: { view: 'student', adv: '1' } });
  assert.equal(Object.keys(facultyCtx.store).length, 0, 'a link cannot store anything for someone who is not staff');
});

/* ---------------- AQ7: landing and the way back ---------------- */

test('AQ7: the bare app address opens a staff hub for staff and the student page for everyone else', () => {
  assert.equal(servedFor(ADVISOR, {}), 'RosterPage');
  assert.equal(servedFor(COORDINATOR, {}), 'RosterPage');
  assert.equal(servedFor(ALTERNATE, {}), 'ReviewRelease');
  assert.equal(servedFor(FACULTY, {}), 'Home');
  assert.equal(servedFor(STUDENT, {}), 'Home');
  assert.equal(servedFor(COORDINATOR, { view: 'student' }), 'Home', 'staff can still open the student page by name');
  assert.equal(servedFor(COORDINATOR, { view: 'nonsense' }), 'Message', 'an unknown page is still "not found"');
});

test('AQ7: pages for students, advisors and instructors give staff one link back to their hub', () => {
  const ctx = loadWebApp({ viewer: COORDINATOR, taStaff: [] });
  const strip = ctx.renderGprStaffBack_(COORDINATOR);
  assert.ok(strip.includes('id="uwStaffBack"') && strip.includes('<a href="https://example.test/gr/exec?view=roster" target="_top"') && strip.includes('Back to Roster</a>'));
  assert.ok(ctx.renderGprStaffBack_(ALTERNATE).includes('?view=release') && ctx.renderGprStaffBack_(ALTERNATE).includes('Back to Release</a>'));
  assert.equal(ctx.renderGprStaffBack_(FACULTY), '', 'everyone else sees nothing extra');
  ['Home.html', 'Index.html', 'FeedbackForm.html'].forEach((file) => {
    const html = read(file);
    assert.equal(html.split('<?!= renderGprStaffBack_(viewerEmail) ?>').length - 1, 1, file + ' draws the strip once');
    assert.ok(/<body[^>]*>\n<\?!= renderGprStaffBack_\(viewerEmail\) \?>/.test(html), file + ': the strip is the first thing in the body');
  });
});

/* ---------------- AQ2: the status strip ---------------- */

/* The banner's status strip on one date, with this app's real calendar rules. */
function stripOn(ctx, dateIso) {
  ctx.uwShellTodayIso_ = () => dateIso;
  const html = ctx.renderGprAdminNav_('roster', COORDINATOR);
  const parts = html.split('<div class="uw-status-strip"');
  return parts.length > 1 ? parts[1] : '';
}

test('AQ2: Graduate Review pages show the quarter and week under the banner, from this app\'s calendar', () => {
  const ctx = loadWebApp({ viewer: COORDINATOR, taStaff: [], withDates: true });
  ctx.uwShellTodayIso_ = () => '2026-12-08';
  const html = ctx.renderGprAdminNav_('roster', COORDINATOR);
  assert.ok(html.includes('id="uwStatusQuarter"><strong>Autumn 2026 \u00b7 week 11 of 11</strong>'));
  assert.ok(html.indexOf('class="uw-suite-bar"') < html.indexOf('class="uw-status-strip"'), 'the strip sits under the banner');
  assert.ok(!html.includes('uwStatusYear') && !html.includes('Safe Mode'), 'no academic year or mode on Graduate Review pages');
});

test('AQ2: the strip flags the open course feedback page and names the nearest date someone must act by', () => {
  const ctx = loadWebApp({ viewer: COORDINATOR, taStaff: [], withDates: true });
  const flag = '<span class="uw-status-flag">Course feedback open</span>';

  const beforeOpening = stripOn(ctx, '2026-12-08');
  assert.ok(!beforeOpening.includes('uw-status-flag'), 'no flag before the page opens');
  assert.ok(beforeOpening.includes('Next deadline: <strong>Course feedback due (Autumn 2026) \u00b7 8 January 2027 (in 31 days)</strong>'));

  assert.ok(!stripOn(ctx, '2026-12-13').includes(flag), 'the day before it opens');
  assert.ok(stripOn(ctx, '2026-12-14').includes(flag), 'the Monday of finals week, when it opens');
  const dueDay = stripOn(ctx, '2027-01-08');
  assert.ok(dueDay.includes(flag) && dueDay.includes('8 January 2027 (today)'), 'still open on the due date');

  const afterDue = stripOn(ctx, '2027-01-09');
  assert.ok(!afterDue.includes('uw-status-flag'), 'no flag after the due date');
  assert.ok(afterDue.includes('Next deadline: <strong>Course feedback due (Winter 2027) \u00b7 2 April 2027 (in 83 days)</strong>'), 'the next quarter\'s due date takes over');

  const spring = stripOn(ctx, '2027-04-10');
  assert.ok(spring.includes('Next deadline: <strong>Annual review: student reports due \u00b7 23 April 2027 (in 13 days)</strong>'), 'annual review due dates are offered in spring');
  assert.ok(stripOn(ctx, '2027-04-24').includes('Annual review: advisor reviews due \u00b7 7 May 2027'));
  assert.ok(stripOn(ctx, '2027-05-08').includes('Annual review: letters due \u00b7 28 May 2027'));
  assert.ok(!/Release|Reminder|\bcycle\b/i.test(spring.replace(/<[^>]+>/g, ' ')), 'no automation dates and no "cycle" in the strip');
});

test('AQ2: the strip uses the dates the coordinator saved, reads the schedule once, and follows a change at once', () => {
  const schedule = [{ Quarter: 'AUT2026', Opens: '2026-12-10', Reminder_1: '2026-12-23', Reminder_2: '2027-01-09', Due: '2027-01-12', Release: '2027-01-19' }];
  const ctx = loadWebApp({ viewer: COORDINATOR, taStaff: [], withDates: true, schedule: schedule });

  const readsBefore = ctx.counts.tableReads;
  const first = stripOn(ctx, '2026-12-10');
  assert.ok(first.includes('Course feedback due (Autumn 2026) \u00b7 12 January 2027 (in 33 days)'), 'the saved due date, not the calendar default');
  assert.ok(first.includes('Course feedback open'), 'the saved opening date');
  assert.equal(ctx.counts.tableReads - readsBefore, 1, 'one read of the schedule sheet');

  stripOn(ctx, '2026-12-10');
  assert.equal(ctx.counts.tableReads - readsBefore, 1, 'the next page within five minutes reads nothing');

  schedule[0].Due = '2027-01-14';
  assert.ok(stripOn(ctx, '2026-12-10').includes('12 January 2027'), 'kept dates are used until they are cleared');
  ctx.gprClearStatusDatesCache_();
  assert.ok(stripOn(ctx, '2026-12-10').includes('14 January 2027 (in 35 days)'), 'after a save the new date shows at once');

  const source = read('CourseFeedback.gs');
  ['function saveCourseFeedbackWindow(', 'function resetCourseFeedbackWindow('].forEach((signature) => {
    const body = source.slice(source.indexOf(signature)).split('\n}\n')[0];
    assert.ok(body.includes('gprClearStatusDatesCache_();'), signature + ' clears the kept dates');
  });
});

test('AQ2: the days-left wording is worked out on each page, not kept', () => {
  const ctx = loadWebApp({ viewer: COORDINATOR, taStaff: [], withDates: true });
  assert.ok(stripOn(ctx, '2027-01-06').includes('(in 2 days)'));
  assert.ok(stripOn(ctx, '2027-01-07').includes('(tomorrow)'));
  const kept = Object.keys(ctx.cacheStore).filter(key => key.indexOf('gpr_strip_dates_v1_') === 0);
  assert.ok(kept.length >= 2, 'dates are kept per day');
  kept.forEach(key => assert.ok(!/days|today|tomorrow/.test(ctx.cacheStore[key]), 'no wording is kept'));
});

test('AQ2: summer has no finals week, breaks are named, and the banner is drawn whatever the dates do', () => {
  const ctx = loadWebApp({ viewer: COORDINATOR, taStaff: [], withDates: true });
  const textFor = dateIso => ctx.uwShellQuarterWeek_(ctx.QUARTER_CALENDAR_, dateIso).text;
  assert.equal(textFor('2026-06-22'), 'Summer 2026 \u00b7 week 1 of 9');
  assert.equal(textFor('2026-08-21'), 'Summer 2026 \u00b7 week 9 of 9', 'the last day of summer term is a class week');
  assert.equal(textFor('2026-08-22'), 'Break before Autumn 2026');
  assert.equal(textFor('2026-12-16'), 'Autumn 2026 \u00b7 finals week');

  ctx.uwShellTodayIso_ = () => '2090-01-01';
  const pastCalendar = ctx.renderGprAdminNav_('roster', COORDINATOR);
  assert.ok(!pastCalendar.includes('<div class="uw-status-strip"'), 'no strip when the calendar does not cover today');
  assert.ok(pastCalendar.includes('class="uw-suite-bar"'), 'the banner is still drawn');

  const broken = loadWebApp({ viewer: COORDINATOR, taStaff: [], withDates: true, schedule: [], scheduleFails: true });
  broken.cfScheduleOverrides_ = () => { throw new Error('schedule sheet problem'); };
  const strip = stripOn(broken, '2026-12-15');
  assert.ok(strip.includes('Autumn 2026 \u00b7 finals week'), 'the quarter and week are still shown');
  assert.ok(!strip.includes('uwStatusDeadline') && !strip.includes('uw-status-flag'), 'nothing is claimed about dates that could not be worked out');
});
