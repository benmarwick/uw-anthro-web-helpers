/**
 * Wave AS Part 3: Students and Advising To-Dos (the TA Allocation side).
 *
 *   - A "needs attention" strip on each student profile: open and overdue to-dos, milestone flags,
 *     Policy 3.7 and the last meeting. Staff who cannot see meeting notes get no to-do or meeting
 *     part at all.
 *   - A to-do's status can be changed on the profile, and a to-do added there joins the note.
 *   - The link to Advising To-Dos carries the student, so that page opens on this student.
 *   - The open tab is kept when the profile is drawn again, and the timeline has a legend.
 *   - The Students list has a next-step card, and the page's wording is up to date.
 *
 * Run: node ta-allocation-workflow/app/tests/wave_as3.test.js
 */

require('./_normalize-eol');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = path.join(__dirname, '..');
const grAppDir = path.join(appDir, '..', '..', 'grad-progress-review-workflow', 'app');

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

function readFile(dir, fileName) {
  return fs.readFileSync(path.join(dir, fileName), 'utf8').replace(/\r\n/g, '\n');
}

const profilePage = readFile(appDir, 'StudentProfilePage.html');
const workbenchPage = readFile(appDir, 'WorkbenchPage.html');
const todosPage = readFile(grAppDir, 'GpaTodosPage.html');

/** One function of a page, found by its first line (four spaces of indent). */
function pageFunction(page, name) {
  const firstLine = '    function ' + name + '(';
  const start = page.indexOf(firstLine);
  assert(start !== -1, 'Function not found on the page: ' + name);
  const end = page.indexOf('\n    }\n', start);
  assert(end !== -1, 'End of function not found: ' + name);
  return page.slice(start, end + 7);
}

/** One "const NAME = ...;" block of a page, cut at the first line that closes it. */
function pageConstant(page, name, closer) {
  const firstLine = '    const ' + name + ' = ';
  const start = page.indexOf(firstLine);
  assert(start !== -1, 'Constant not found on the page: ' + name);
  const end = page.indexOf(closer, start);
  assert(end !== -1, 'End of constant not found: ' + name);
  return page.slice(start, end + closer.length);
}

function escapeHtml(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The profile page's own helpers, run outside the browser. */
function profileContext() {
  const names = [
    'statusWords', 'dateWords', 'daysBetweenDays', 'countWords', 'todoIsOpen', 'todoIsOverdue',
    'openingProfileTab', 'profileAttention', 'buildAttentionStripHtml', 'todoStatusClass',
    'todoStatusSelectHtml', 'todosToShow', 'todoLineHtml', 'studentTodosUrl', 'timelineLegendHtml',
    'buildDirectoryNextStepHtml'
  ];
  const source = [
    pageConstant(profilePage, 'SP_STATUS_WORDS', '\n    };\n'),
    pageConstant(profilePage, 'PROFILE_TAB_KEYS', ';\n'),
    pageConstant(profilePage, 'TODO_STATUS_CHOICES', ';\n'),
    pageConstant(profilePage, 'TIMELINE_LEGEND', '\n    ];\n')
  ].concat(names.map(name => pageFunction(profilePage, name))).join('\n') +
    '\nthis.api = { ' + names.join(', ') + ', SP_STATUS_WORDS, TIMELINE_LEGEND };';
  const context = { esc: escapeHtml, uwHumanStatus: code => code };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context.api;
}

const TODAY = '2026-12-09';

/** A profile as the server sends it, with two meeting notes. */
function sampleProfile(canAccess) {
  return {
    gpaMeetingLog: {
      canAccess: canAccess,
      notes: canAccess ? [
        {
          noteId: 'NOTE-2',
          meetingDate: '2026-12-01',
          todos: [
            { todoId: 'T1', status: 'Not started', taskText: 'Send committee form', dueDate: '2026-12-05' },
            { todoId: 'T2', status: 'In progress', taskText: 'Draft proposal', dueDate: '2027-01-15' },
            { todoId: 'T3', status: 'Completed', taskText: 'Book room', dueDate: '2026-11-01' },
            { todoId: 'T4', status: 'Archived', taskText: 'Old item', dueDate: '2026-11-01' }
          ]
        },
        {
          noteId: 'NOTE-1',
          meetingDate: '2026-10-01',
          todos: [{ todoId: 'T5', status: 'Not started', taskText: 'NA', isNaPlaceholder: true }]
        }
      ] : []
    },
    gradRecord: { milestoneFlags: [{ code: 'COMMITTEE', label: 'Committee not formed' }] },
    policy37: {}
  };
}

// ---------------------------------------------------------------------------------------------
// The "needs attention" strip
// ---------------------------------------------------------------------------------------------

test('Strip: counts open and overdue to-dos, leaving out completed, archived and "NA" rows', () => {
  const api = profileContext();
  const attention = api.profileAttention(sampleProfile(true), TODAY);
  const todoItem = attention.items.find(item => item.kind === 'todos');
  assert(todoItem, 'The strip has a to-do item');
  assert.strictEqual(todoItem.text, '2 open to-dos, 1 overdue');
  assert.strictEqual(todoItem.tone, 'bad', 'An overdue to-do makes the item stand out');
  assert.strictEqual(todoItem.section, 'secGpaMeetingLog');
  const flagItem = attention.items.find(item => item.kind === 'milestones');
  assert.strictEqual(flagItem.text, '1 milestone flag: Committee not formed');
  assert.strictEqual(attention.lastMeetingText, 'Last meeting ' + api.dateWords('2026-12-01') + ' (8 days ago)');
});

test('Strip: staff who cannot see meeting notes get no to-do count and no last meeting', () => {
  const api = profileContext();
  const attention = api.profileAttention(sampleProfile(false), TODAY);
  assert.strictEqual(attention.canSeeNotes, false);
  assert.strictEqual(attention.items.some(item => item.kind === 'todos'), false, 'No to-do item');
  assert.strictEqual(attention.lastMeetingText, '', 'No last meeting');
  const html = api.buildAttentionStripHtml(sampleProfile(false), TODAY);
  assert(html.includes('id="attentionStrip"'));
  assert(!html.includes('open to-do'), 'The strip does not say "0 open to-dos" to someone who cannot see them');
  assert(!html.includes('No meeting recorded'), 'The strip does not claim there was no meeting');
  assert(html.includes('shown to the Graduate Program Advisor and Graduate Program Coordinator only'));
});

test('Strip: with nothing waiting it says so, and Policy 3.7 that blocks TA work stands out', () => {
  const api = profileContext();
  const quiet = { gpaMeetingLog: { canAccess: true, notes: [] }, gradRecord: { milestoneFlags: [] }, policy37: {} };
  const quietHtml = api.buildAttentionStripHtml(quiet, TODAY);
  assert(quietHtml.includes('Nothing needs attention.'));
  assert(quietHtml.includes('No meeting recorded'));
  assert(!quietHtml.includes('has-items'));

  const alert = {
    gpaMeetingLog: { canAccess: false },
    policy37: {
      latestActive: { stageLabel: 'Academic Alert', resolutionDeadline: '2026-12-20' },
      daysRemaining: 11,
      isOverdue: false,
      blocksTaEligibility: true
    }
  };
  const item = api.profileAttention(alert, TODAY).items[0];
  assert.strictEqual(item.kind, 'policy37');
  assert.strictEqual(item.tone, 'bad');
  assert(item.text.includes('11 days left') && item.text.includes('not eligible to TA'), item.text);
  assert.strictEqual(item.tab, 'reviews');
});

test('Strip: it is drawn again after a note or a to-do changes in place', () => {
  const mutation = pageFunction(profilePage, 'applyGpaLogMutationResponse');
  assert(mutation.includes('refreshAttentionStrip();'), 'A changed note re-draws the strip');
  const change = pageFunction(profilePage, 'changeTodoStatus');
  assert(change.includes('updateGpaTodoStatus(') && change.includes('refreshAttentionStrip()'), 'A changed to-do status re-draws the strip');
  assert(!profilePage.includes('function buildPolicy37TopBannerHtml'), 'The strip replaces the separate Policy 3.7 banner');
});

// ---------------------------------------------------------------------------------------------
// One overdue rule on both pages
// ---------------------------------------------------------------------------------------------

test('Overdue: the profile and Advising To-Dos agree on every sample to-do', () => {
  const api = profileContext();
  const todosContext = {};
  vm.createContext(todosContext);
  vm.runInContext(
    pageFunction(todosPage, 'todoIsOpen') + '\n' + pageFunction(todosPage, 'todoIsOverdue') + '\nthis.todoIsOverdue = todoIsOverdue;',
    todosContext
  );
  const samples = [
    { status: 'Not started', dueDate: '2026-12-08' },
    { status: 'Not started', dueDate: '2026-12-09' },
    { status: 'In progress', dueDate: '2026-01-01' },
    { status: 'Completed', dueDate: '2026-01-01' },
    { status: 'Archived', dueDate: '2026-01-01' },
    { status: 'Not started', dueDate: '' },
    { status: 'In progress', dueDate: '2027-03-01T00:00:00.000Z' }
  ];
  const onProfile = samples.map(t => api.todoIsOverdue(t, TODAY));
  const onTodosPage = samples.map(t => todosContext.todoIsOverdue(t, TODAY));
  assert.deepStrictEqual(onProfile, [true, false, true, false, false, false, false]);
  assert.deepStrictEqual(onTodosPage, onProfile);
});

// ---------------------------------------------------------------------------------------------
// To-dos on the profile
// ---------------------------------------------------------------------------------------------

test('To-do line: a status menu with the three saved values, the due day in words, overdue marked', () => {
  const api = profileContext();
  const line = api.todoLineHtml({ todoId: 'T1', status: 'Not started', taskText: 'Send <form>', dueDate: '2026-12-05' }, TODAY);
  assert(line.includes('data-todo-id="T1"') && line.includes('onchange="changeTodoStatus(this)"'));
  ['Not started', 'In progress', 'Completed'].forEach(choice => {
    assert(line.includes('<option value="' + choice + '"'), 'Menu offers ' + choice);
  });
  assert(line.includes('Send &lt;form&gt;'), 'The to-do text is escaped');
  assert(line.includes(api.dateWords('2026-12-05') + ', overdue'));
  const archived = api.todoLineHtml({ todoId: 'T4', status: 'Archived', taskText: 'Old item' }, TODAY);
  assert(!archived.includes('<select'), 'An archived to-do has no menu');
});

test('To-do line: a "NA" row is shown only while the note has no real to-do', () => {
  const api = profileContext();
  const placeholder = { todoId: 'T5', taskText: 'NA', isNaPlaceholder: true };
  const real = { todoId: 'T6', taskText: 'Email the chair', status: 'Not started' };
  assert.deepStrictEqual(Array.from(api.todosToShow([placeholder])), [placeholder]);
  assert.deepStrictEqual(Array.from(api.todosToShow([placeholder, real])), [real]);
  assert(api.todoLineHtml(placeholder, TODAY).includes('No to-dos from this meeting.'));
  assert(profilePage.includes('todosToShow(todos).map(t => todoLineHtml(t, todayIsoDate()))'));
});

test('Add To-Do on the profile joins the existing note and updates the page in place', () => {
  const submit = pageFunction(profilePage, 'submitInlineAddTodo');
  assert(submit.includes('applyGpaLogMutationResponse(res)'), 'The notes list is updated without a full reload');
  assert(submit.includes('To-do added to this meeting note.'));
});

test('The link to Advising To-Dos carries the student, lower-cased and encoded', () => {
  const api = profileContext();
  assert.strictEqual(
    api.studentTodosUrl('https://example.test/gr/exec?view=gpa-todos', ' Some.Student+x@UW.edu '),
    'https://example.test/gr/exec?view=gpa-todos&student=some.student%2Bx%40uw.edu'
  );
  assert.strictEqual(api.studentTodosUrl('https://example.test/gr/exec', 'a@uw.edu'), 'https://example.test/gr/exec?student=a%40uw.edu');
  assert.strictEqual(api.studentTodosUrl('https://example.test/gr/exec?view=gpa-todos', ''), 'https://example.test/gr/exec?view=gpa-todos');
  assert(profilePage.includes('This student on Advising To-Dos ↗'));
});

// ---------------------------------------------------------------------------------------------
// Tabs and timeline
// ---------------------------------------------------------------------------------------------

test('Tabs: the opening tab comes from the address, and the open tab is kept when drawn again', () => {
  const api = profileContext();
  assert.strictEqual(api.openingProfileTab('funding', '', '', ''), 'funding');
  assert.strictEqual(api.openingProfileTab('nonsense', '', '', ''), 'overview', 'An unknown tab name is ignored');
  assert.strictEqual(api.openingProfileTab('', '#secTaFunding', '', ''), 'funding');
  assert.strictEqual(api.openingProfileTab('', '#secPolicy37', '', ''), 'reviews');
  assert.strictEqual(api.openingProfileTab('', '', 'policy37-audit', ''), 'reviews');
  assert.strictEqual(api.openingProfileTab('', '', '', ''), 'overview');
  assert(profilePage.includes('if (!PROFILE_TAB) {'), 'The address is read on the first draw only');
  assert(profilePage.includes('setProfileTab(PROFILE_TAB);'), 'Later draws return to the tab that was open');
  const setTab = pageFunction(profilePage, 'setProfileTab');
  assert(setTab.includes('PROFILE_TAB_KEYS') && setTab.includes('PROFILE_TAB = '), 'The chosen tab is checked and remembered');
});

test('Timeline: a legend names each colour the timeline uses', () => {
  const api = profileContext();
  const legend = api.timelineLegendHtml();
  assert(legend.includes('id="timelineLegend"'));
  assert.strictEqual(api.TIMELINE_LEGEND.length, 5);
  api.TIMELINE_LEGEND.forEach(entry => {
    assert(legend.includes('swatch ' + entry.cls) && legend.includes(entry.words), 'Legend entry for ' + entry.cls);
    assert(profilePage.includes('.' + entry.cls), 'The colour class exists on the page: ' + entry.cls);
  });
});

// ---------------------------------------------------------------------------------------------
// Students list and wording
// ---------------------------------------------------------------------------------------------

test('Students list: the next-step card gives counts only, never names', () => {
  const api = profileContext();
  const none = api.buildDirectoryNextStepHtml({ withOpenTodos: 0, openTodos: 0 }, '');
  assert(none.includes('no student has an open advising to-do'));
  const some = api.buildDirectoryNextStepHtml({ withOpenTodos: 3, openTodos: 7 }, 'https://example.test/gr/exec?view=gpa-todos');
  assert(some.includes('3 students have 7 open advising to-dos.'));
  assert(some.includes("setDirectoryFilter('open_todos')"), 'The button shows those students');
  assert(some.includes('Open Advising To-Dos ↗'));
  const one = api.buildDirectoryNextStepHtml({ withOpenTodos: 1, openTodos: 1 }, '');
  assert(one.includes('1 student has 1 open advising to-do.'));
  assert(profilePage.includes('id="dirNextStepCard" class="uw-next-card"'));
});

test('Status words: the profile uses the same words as the Workbench for every code they share', () => {
  const api = profileContext();
  const workbenchContext = {};
  vm.createContext(workbenchContext);
  vm.runInContext(pageConstant(workbenchPage, 'WB_STATUS_WORDS', '\n    };\n') + '\nthis.words = WB_STATUS_WORDS;', workbenchContext);
  const workbenchWords = workbenchContext.words;
  const profileWords = api.SP_STATUS_WORDS;
  Object.keys(workbenchWords).forEach(code => {
    assert.strictEqual(profileWords[code], workbenchWords[code], 'Same words for ' + code);
  });
  assert.strictEqual(api.statusWords('GPC_VERIFIED'), 'Confirmed by the coordinator');
  assert.strictEqual(api.statusWords('REVIEWED'), 'Read');
  assert.strictEqual(api.statusWords('ON_LEAVE'), 'On leave');
  assert.strictEqual(api.statusWords('SOME_NEW_CODE'), 'Some new code', 'An unknown code is still put in words');
  assert.strictEqual(api.statusWords('Graduated Spring 2025'), 'Graduated Spring 2025', 'Text that is not a code is left as it is');
  assert.strictEqual(api.statusWords(''), '');
});

test('Wording: page names match the banner, and codes and tab names are out of ordinary view', () => {
  const oldNames = [
    'Graduate Student Directory', 'Unified Profile', 'Unified Student Profile', 'Unified Per-Student',
    'GPA Meeting To-Do List', 'GPA To-Do List', 'Active Cycle', 'active-cycle', 'ledger cycle(s)'
  ];
  oldNames.forEach(name => {
    assert(!profilePage.includes(name), 'Old name still on the profile page: ' + name);
  });
  assert(profilePage.includes('>Advising To-Dos ↗</a>'));
  assert(profilePage.includes("hdrName.textContent = 'Students';"));
  // Meeting notes are kept in the Graduate Review spreadsheet, and that detail is for Advanced.
  assert(!profilePage.includes('archived in the Master Spreadsheet'));
  assert(profilePage.includes('<span class="uw-adv-only"> The earlier text stays in the GPA_Meeting_Notes tab of the Graduate Review spreadsheet.</span>'));
  // Status codes are put in words where they are shown.
  [
    'esc(statusWords(f.status))', 'esc(statusWords(r.verificationStatus))', 'esc(statusWords(e.status))',
    'esc(statusWords(r.status))', 'statusWords(c.status)', 'esc(statusWords(g.enrollmentStatus))',
    'esc(statusWords(o.Response_Status))'
  ].forEach(call => {
    assert(profilePage.includes(call), 'Status shown in words: ' + call);
  });
  // The funding tips keep their technical detail, for Advanced only.
  const tipStart = profilePage.indexOf('const buildFundingStatusTip =');
  const tipEnd = profilePage.indexOf('const buildFundingStatusAdvTip =');
  assert(tipStart !== -1 && tipEnd > tipStart);
  const plainTip = profilePage.slice(tipStart, tipEnd);
  ['Verified_Funded_AU', 'Funding_Verification_Status', 'GPC_VERIFIED', 'Student_Funding_Ledger'].forEach(name => {
    assert(!plainTip.includes(name), 'The ordinary funding tip has no technical name: ' + name);
  });
  const advTip = profilePage.slice(tipEnd, profilePage.indexOf('const fSelfStr'));
  assert(advTip.includes('Funding_Verification_Status') && advTip.includes('Student_Funding_Ledger'), 'The technical names are kept for Advanced');
  assert(profilePage.includes('data-tip-adv="\' + esc(fStatusAdvTip) + \'"'));
});

// ---------------------------------------------------------------------------------------------
// Changing a to-do's status on the profile (the server is a stand-in)
// ---------------------------------------------------------------------------------------------

/** The page's changeTodoStatus with a stand-in server that either saves or fails. */
function statusChangeContext(serverFails) {
  const profile = sampleProfile(true);
  const calls = { saved: [], toasts: [], stripDraws: 0, listDraws: 0 };
  const listEl = { innerHTML: '' };
  const runner = {
    withSuccessHandler(fn) { this.onSuccess = fn; return this; },
    withFailureHandler(fn) { this.onFailure = fn; return this; },
    updateGpaTodoStatus(todoId, status) {
      calls.saved.push({ todoId: todoId, status: status });
      if (serverFails) this.onFailure(new Error('The sheet is busy.'));
      else this.onSuccess({ ok: true, todoId: todoId, status: status, completedAt: status === 'Completed' ? '2026-12-09T18:00:00.000Z' : '' });
    }
  };
  const context = {
    CURRENT_PROFILE: profile,
    google: { script: { run: runner } },
    document: { getElementById: id => (id === 'gpaNotesList' ? listEl : null) },
    renderGpaNotesListHtml: () => { calls.listDraws++; return '<ul></ul>'; },
    refreshAttentionStrip: () => { calls.stripDraws++; },
    spToast: (message, options) => { calls.toasts.push({ message: message, type: options && options.type }); }
  };
  vm.createContext(context);
  vm.runInContext(pageFunction(profilePage, 'changeTodoStatus') + '\nthis.changeTodoStatus = changeTodoStatus;', context);
  const menu = {
    value: 'Completed',
    disabled: false,
    attributes: { 'data-todo-id': 'T1', 'data-was': 'Not started' },
    getAttribute(name) { return this.attributes[name]; }
  };
  return { context: context, profile: profile, calls: calls, menu: menu };
}

test('Status menu: a saved change updates the profile the page holds, the list and the strip', () => {
  const api = profileContext();
  const run = statusChangeContext(false);
  assert.strictEqual(api.profileAttention(run.profile, TODAY).items[0].text, '2 open to-dos, 1 overdue');
  run.context.changeTodoStatus(run.menu);
  assert.deepStrictEqual(run.calls.saved, [{ todoId: 'T1', status: 'Completed' }]);
  const changed = run.profile.gpaMeetingLog.notes[0].todos[0];
  assert.strictEqual(changed.status, 'Completed');
  assert.strictEqual(changed.completedAt, '2026-12-09T18:00:00.000Z');
  assert.strictEqual(run.calls.listDraws, 1, 'The note list is drawn again');
  assert.strictEqual(run.calls.stripDraws, 1, 'The strip is drawn again');
  assert.strictEqual(run.calls.toasts[0].type, 'ok');
  assert.strictEqual(api.profileAttention(run.profile, TODAY).items[0].text, '1 open to-do', 'The strip count follows the change');
});

test('Status menu: a failed save puts the menu back and changes nothing on the page', () => {
  const run = statusChangeContext(true);
  run.context.changeTodoStatus(run.menu);
  assert.strictEqual(run.menu.value, 'Not started', 'The menu shows the saved value again');
  assert.strictEqual(run.menu.disabled, false);
  assert.strictEqual(run.profile.gpaMeetingLog.notes[0].todos[0].status, 'Not started');
  assert.strictEqual(run.calls.stripDraws, 0);
  assert.strictEqual(run.calls.toasts[0].type, 'bad');
  assert(run.calls.toasts[0].message.includes('was not saved'));
});

test('Status menu: choosing the value already saved asks the server for nothing', () => {
  const run = statusChangeContext(false);
  run.menu.value = 'Not started';
  run.context.changeTodoStatus(run.menu);
  assert.strictEqual(run.calls.saved.length, 0);
});

test('Strip: the Policy 3.7 item keeps what the old banner had (dates, form opened, right tab)', () => {
  const api = profileContext();
  const profile = {
    gpaMeetingLog: { canAccess: false },
    policy37: {
      latestActive: { stage: 'Final Probation', effectiveDate: '2026-10-01', resolutionDeadline: '2026-12-01' },
      daysRemaining: -8,
      isOverdue: true,
      blocksTaEligibility: false
    }
  };
  const item = api.profileAttention(profile, TODAY).items[0];
  assert(item.text.startsWith('Policy 3.7: Final Probation ('), item.text);
  assert(item.text.includes('effective ' + api.dateWords('2026-10-01')));
  assert(item.text.includes('resolve by ' + api.dateWords('2026-12-01')));
  assert(item.text.includes('overdue by 8 days') && item.text.includes('eligible to TA'));
  assert.strictEqual(item.tone, 'bad', 'An overdue case stands out');
  const html = api.buildAttentionStripHtml(profile, TODAY);
  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-sp-action="attention-item" + delegated listener
  assert(html.includes('data-attention="policy37" data-sp-action="attention-item"'), 'It opens the section with its form, as the banner did');
  assert(profilePage.includes("if (btn.getAttribute('data-attention') === 'policy37') openPolicy37Section();"));
  const opener = pageFunction(profilePage, 'openPolicy37Section');
  assert(opener.includes("setProfileTab('reviews');") && opener.includes('togglePolicy37Composer(true);'));
  // Every section the strip points to exists, under the tab the strip names.
  assert(profilePage.includes('id="secMilestones" data-sp-tab="overview"'));
  assert(profilePage.includes('id="secGpaMeetingLog" data-sp-tab="overview"'));
  assert(profilePage.includes('id="secPolicy37" data-sp-tab="reviews"'));
});

// ---------------------------------------------------------------------------------------------
// Follow-up after Part 3: four loose ends
// ---------------------------------------------------------------------------------------------

/** The page's address helpers with a stand-in for the Apps Script address and history calls. */
function addressContext(addressParts, historyFails) {
  const writes = [];
  const context = {
    google: {
      script: {
        url: { getLocation: callback => callback({ parameter: addressParts, hash: '' }) },
        history: {
          replace: (state, parts, hash) => {
            if (historyFails) throw new Error('not available');
            writes.push({ parts: Object.assign({}, parts), hash: hash });
          }
        }
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(
    pageConstant(profilePage, 'PROFILE_TAB_KEYS', ';\n') + '\nlet PROFILE_ADDRESS = null;\n' +
    ['openingProfileTab', 'rememberProfileAddress', 'writeTabToAddress'].map(name => pageFunction(profilePage, name)).join('\n') +
    '\nthis.rememberProfileAddress = rememberProfileAddress; this.writeTabToAddress = writeTabToAddress;',
    context
  );
  return { context: context, writes: writes };
}

test('Tab in the address: a changed tab is written there, so a browser refresh returns to it', () => {
  const run = addressContext({ view: 'student-profile', email: 'a@uw.edu', section: 'policy37-audit', adv: '1' }, false);
  run.context.rememberProfileAddress();
  run.context.writeTabToAddress('reviews');
  assert.strictEqual(run.writes.length, 0, 'The first draw opens what the address already asks for, so nothing is written');
  run.context.writeTabToAddress('funding');
  assert.strictEqual(run.writes.length, 1);
  assert.deepStrictEqual(run.writes[0].parts, { view: 'student-profile', email: 'a@uw.edu', adv: '1', tab: 'funding' }, 'Other parts are kept; the one-time section is taken out');
  run.context.writeTabToAddress('funding');
  assert.strictEqual(run.writes.length, 1, 'The same tab is not written twice');
  run.context.writeTabToAddress('overview');
  assert.strictEqual(run.writes[1].parts.tab, 'overview');
  assert(pageFunction(profilePage, 'setProfileTab').includes('writeTabToAddress(key);'));
  assert(profilePage.includes('if (TARGET_EMAIL) rememberProfileAddress();'), 'Only a profile reads its address, not the Students list');
});

test('Tab in the address: nothing breaks when the address is not known or cannot be written', () => {
  const unread = addressContext({ view: 'student-profile' }, false);
  unread.context.writeTabToAddress('funding');
  assert.strictEqual(unread.writes.length, 0, 'No write before the address has been read');
  const failing = addressContext({ view: 'student-profile' }, true);
  failing.context.rememberProfileAddress();
  failing.context.writeTabToAddress('funding');
  failing.context.writeTabToAddress('funding');
  assert.strictEqual(failing.writes.length, 0);
});

/** The two funding tip builders of the profile, cut out of renderProfile. */
function fundingTips() {
  const start = profilePage.indexOf('const buildFundingStatusTip =');
  const end = profilePage.indexOf('const fSelfStr');
  assert(start !== -1 && end > start);
  const context = { statusWords: code => 'words for ' + code };
  vm.createContext(context);
  vm.runInContext(profilePage.slice(start, end) + '\nthis.tip = buildFundingStatusTip; this.advTip = buildFundingStatusAdvTip;', context);
  return context;
}

test('Funding tip: a ledger row whose letter differs is settled in that row, in any academic year', () => {
  const tips = fundingTips();
  const rowTip = tips.tip('MISMATCH', 'AU, WI', 'AU, WI', 'AU, WI', 'two quarters of support', true);
  assert(rowTip.includes('tick the AU, WI and SP boxes to match the letter, and click Verify.'), rowTip);
  assert(!rowTip.includes('Workbench'), 'A ledger row is not sent to the Workbench');
  assert(rowTip.includes('Excerpt: "two quarters of support"'));
  const applicationTip = tips.tip('MISMATCH', 'AU', 'AU, WI', 'AU', '', false);
  assert(applicationTip.includes('Confirm funding on the row of this student in the Workbench (Applications tab)'));
  assert(tips.advTip('MISMATCH', true).includes('Student_Funding_Ledger'));
  assert(tips.advTip('MISMATCH', false).includes('Applications tab'));
  // The row has the control its tip names.
  assert(profilePage.includes("const needsVerify = stUp === 'NEEDS_REVIEW' || stUp === 'AUTO_PARSED' || stUp === 'MISMATCH';"));
  assert(profilePage.includes("buildFundingStatusTip(r.verificationStatus, rowQStr, rowQStr, rowQStr, r.parsedSnippet || '', true)"));
});

test('Students list: when the to-dos could not be read it says so, with no count', () => {
  const api = profileContext();
  const failed = api.buildDirectoryNextStepHtml({ withOpenTodos: 0, openTodos: 0 }, 'https://example.test/gr/exec?view=gpa-todos', true);
  assert(failed.includes('The advising to-dos could not be read just now.'));
  assert(!failed.includes('no student has an open advising to-do'));
  assert(profilePage.includes("DIRECTORY_DATA.todosReadFailed ? 'open advising to-dos not known'"));
  assert(profilePage.includes('buildDirectoryNextStepHtml(counts, DIRECTORY_DATA.gpaTodosUrl, DIRECTORY_DATA.todosReadFailed)'));
  const service = readFile(appDir, 'StudentProgressService.gs');
  assert(service.includes('todosReadFailed = !getAdvisingSpreadsheet_(settings);'), 'A spreadsheet that cannot be opened counts as a failed read');
  assert(service.includes('if (!todosReadFailed) todoRows = readAdvisingTabObjects_(CONFIG.TABS.GPA_TODO_ITEMS, settings);'));
  assert(service.includes('dir.todosReadFailed = todosReadFailed;'));
});

console.log('\nWave AS Part 3 Results: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) process.exit(1);
