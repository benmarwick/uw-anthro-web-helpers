/* Wave AS Part 3: Advising To-Dos (the Graduate Review side).
   - The page can be limited to one student, with a bar that names the student and links back.
   - "+ Add To-Do" on a meeting note adds the to-do to that note; the server checks the note.
   - A next-step card, the page's name and wording, and Advanced-only tooltip detail.
   Run with: node --test "grad-progress-review-workflow/app/tests/*.test.js" */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(APP, name), 'utf8').replace(/\r\n/g, '\n');

const todosPage = read('GpaTodosPage.html');
const webApp = read('WebApp.gs');
const common = read('Common.html');
const serviceSource = read('AdvisingService.gs');

const ADVISOR = 'advisor@uw.edu';
const STUDENT = 'student@uw.edu';
const OTHER_STUDENT = 'other@uw.edu';

/* ---------- The server: adding a to-do to a note that already exists ---------- */

/* AdvisingService.gs with its sheets replaced by lists held in memory. */
function loadService(noteRows) {
  const sheets = { GPA_MEETING_NOTES: 'GPA_Meeting_Notes', GPA_TODO_ITEMS: 'GPA_Todo_Items', STUDENTS: 'Students' };
  const tables = { GPA_Meeting_Notes: noteRows.slice(), GPA_Todo_Items: [] };
  const events = [];
  const fakeSheet = {
    getLastColumn: () => 0,
    getRange: () => ({ getValues: () => [[]], setValues: () => {} }),
    setFrozenRows: () => {}
  };
  const context = {
    console: console,
    module: { exports: {} },
    C_: () => ({ SHEETS: sheets, SPREADSHEET_ID: 'sheet-id', APP_URL: 'https://example.test/gr/exec' }),
    assertAdminOrGpc_: () => ADVISOR,
    getSheetCached_: () => fakeSheet,
    invalidateTable_: () => {},
    readTable_: name => tables[name] || [],
    appendObjects_: (name, rows) => { tables[name] = (tables[name] || []).concat(rows); },
    updateRow_: () => {},
    findOne_: () => null,
    nowIso_: () => '2026-12-09T18:00:00.000Z',
    logEvent_: event => { events.push(event); }
  };
  vm.createContext(context);
  vm.runInContext(serviceSource, context);
  return { api: context.module.exports, tables: tables, events: events };
}

const ACTIVE_NOTE = { Note_ID: 'NOTE-1', Student_Email: 'Student@UW.edu', Student_Name: 'Sample Student', Meeting_Date: '2026-12-01', Record_Status: 'ACTIVE' };
const HIDDEN_NOTE = { Note_ID: 'NOTE-2', Student_Email: STUDENT, Student_Name: 'Sample Student', Record_Status: 'HIDDEN' };
const DELETED_NOTE = { Note_ID: 'NOTE-3', Student_Email: STUDENT, Student_Name: 'Sample Student', Record_Status: 'DELETED' };

test('AS3: a to-do added to a note joins that note, with the student read from the note', () => {
  const service = loadService([ACTIVE_NOTE]);
  const result = service.api.addGpaTodoForNote({ noteId: 'NOTE-1', taskText: '  Send the committee form ', dueDate: '2026-12-20' });
  assert.equal(result.ok, true);
  assert.equal(result.noteId, 'NOTE-1');
  assert.equal(result.studentEmail, STUDENT);
  assert.equal(service.tables.GPA_Meeting_Notes.length, 1, 'no new note is created');
  assert.equal(service.tables.GPA_Todo_Items.length, 1);
  const row = service.tables.GPA_Todo_Items[0];
  assert.equal(row.Todo_ID, result.todoId);
  assert.match(row.Todo_ID, /^TODO-20261209-student-\d{3}$/);
  assert.equal(row.Note_ID, 'NOTE-1');
  assert.equal(row.Student_Email, STUDENT);
  assert.equal(row.Student_Name, 'Sample Student');
  assert.equal(row.Task_Text, 'Send the committee form');
  assert.equal(row.Due_Date, '2026-12-20');
  assert.equal(row.Status, 'Not started');
  assert.equal(row.Created_By, ADVISOR);
  assert.equal(row.Completed_At, '');
  assert.equal(service.events.length, 1);
  assert.equal(service.events[0].action, 'ADD_GPA_TODO');
});

test('AS3: the note must exist, be active and belong to the student the page named', () => {
  const service = loadService([ACTIVE_NOTE, HIDDEN_NOTE, DELETED_NOTE]);
  const add = payload => () => service.api.addGpaTodoForNote(payload);
  assert.throws(add({ noteId: 'NOTE-9', taskText: 'Task' }), /was not found/);
  assert.throws(add({ noteId: 'NOTE-2', taskText: 'Task' }), /hidden or deleted/);
  assert.throws(add({ noteId: 'NOTE-3', taskText: 'Task' }), /hidden or deleted/);
  assert.throws(add({ noteId: 'NOTE-1', studentEmail: OTHER_STUDENT, taskText: 'Task' }), /different student/);
  assert.throws(add({ noteId: '', taskText: 'Task' }), /choose a meeting note/);
  assert.throws(add({ noteId: 'NOTE-1', taskText: '   ' }), /enter a to-do item/);
  assert.throws(add({ noteId: 'NOTE-1', taskText: 'n/a' }), /mean there is no to-do/);
  assert.throws(add({ noteId: 'NOTE-1', taskText: 'Task', dueDate: 'soon' }), /calendar date/);
  assert.equal(service.tables.GPA_Todo_Items.length, 0, 'nothing is written when a check fails');
  // The student's own address, in any letter case, is accepted.
  const ok = service.api.addGpaTodoForNote({ noteId: 'NOTE-1', studentEmail: 'STUDENT@uw.edu', taskText: 'Task' });
  assert.equal(ok.ok, true);
});

test('AS3: only the advisor and the coordinator can add a to-do', () => {
  const start = serviceSource.indexOf('function addGpaTodoForNote(payload) {');
  assert.ok(start !== -1);
  const firstLines = serviceSource.slice(start, start + 120);
  assert.ok(firstLines.includes('const actor = assertAdminOrGpc_();'), 'the role check is the first thing the function does');
  assert.ok(serviceSource.slice(start).includes('return advWithLock_(function () {'), 'the write holds the lock');
});

/* ---------- The address: ?view=gpa-todos&student=... ---------- */

test('AS3: only text shaped like an email address reaches the page as the student filter', () => {
  const start = webApp.indexOf('function gprStudentFilterParam_(params) {');
  const end = webApp.indexOf('\n}\n', start);
  assert.ok(start !== -1 && end > start);
  const context = {};
  vm.createContext(context);
  vm.runInContext(webApp.slice(start, end + 3) + '\nthis.read = gprStudentFilterParam_;', context);
  assert.equal(context.read({ student: ' Some.Student@UW.edu ' }), 'some.student@uw.edu');
  assert.equal(context.read({ student: '"><script>alert(1)</script>' }), '');
  assert.equal(context.read({ student: 'not an address' }), '');
  assert.equal(context.read({ student: 'a'.repeat(130) + '@uw.edu' }), '');
  assert.equal(context.read({}), '');
  assert.equal(context.read(null), '');
  assert.ok(webApp.includes("return page_('GpaTodosPage', 'Advising To-Dos', { viewerEmail: eUser, studentFilter: gprStudentFilterParam_(p) });"));
  // The role gate still comes first.
  const gate = webApp.indexOf("if (!isAdmin_(eUser) && !isGpc_(eUser)) return roleGate_('gpa-todos', eUser);");
  assert.ok(gate !== -1 && gate < webApp.indexOf("return page_('GpaTodosPage'"));
});

/* ---------- The page ---------- */

/* One function of the page, found by its first line (four spaces of indent). */
function pageFunction(name) {
  const firstLine = '    function ' + name + '(';
  const start = todosPage.indexOf(firstLine);
  assert.ok(start !== -1, 'function not found on the page: ' + name);
  const end = todosPage.indexOf('\n    }\n', start);
  assert.ok(end !== -1, 'end of function not found: ' + name);
  return todosPage.slice(start, end + 7);
}

const escapeHtml = text => String(text === null || text === undefined ? '' : text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* The page's filter and next-step helpers, run outside the browser. */
function pageContext(studentFilter, pageData) {
  const names = [
    'inStudentScope', 'scopedTodos', 'scopedNotes', 'scopedHiddenNotes', 'countWords', 'todoIsOpen',
    'todoIsOverdue', 'studentFilterInfo', 'buildStudentFilterBarHtml', 'todosNextStep',
    'buildTodosNextStepHtml', 'noteActionWords'
  ];
  const source = 'let STUDENT_FILTER = ' + JSON.stringify(studentFilter) + ';\n' +
    'let PAGE_DATA = ' + JSON.stringify(pageData) + ';\n' +
    "const NOTE_ACTION_WORDS = { EDIT: 'Edited', HIDE: 'Hidden', UNHIDE: 'Restored', DELETE: 'Deleted' };\n" +
    names.map(pageFunction).join('\n') +
    '\nthis.api = { ' + names.join(', ') + ' };';
  const context = { esc: escapeHtml };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context.api;
}

const TODAY = '2026-12-09';
const PAGE_DATA = {
  studentsList: [{ email: STUDENT, name: 'Sample Student' }, { email: OTHER_STUDENT, name: 'Other Student' }],
  todos: [
    { todoId: 'T1', studentEmail: STUDENT, studentName: 'Sample Student', status: 'Not started', dueDate: '2026-12-01' },
    { todoId: 'T2', studentEmail: STUDENT, studentName: 'Sample Student', status: 'Completed', dueDate: '2026-11-01' },
    { todoId: 'T3', studentEmail: OTHER_STUDENT, studentName: 'Other Student', status: 'In progress', dueDate: '' },
    { todoId: 'T4', studentEmail: OTHER_STUDENT, studentName: 'Other Student', status: 'Not started', dueDate: '2027-02-01' }
  ],
  recentNotes: [
    { noteId: 'N1', studentEmail: STUDENT, studentName: 'Sample Student' },
    { noteId: 'N2', studentEmail: OTHER_STUDENT, studentName: 'Other Student' },
    { noteId: 'N3', studentEmail: OTHER_STUDENT, studentName: 'Other Student' }
  ],
  hiddenNotes: [{ noteId: 'N4', studentEmail: OTHER_STUDENT, studentName: 'Other Student' }]
};

test('AS3: with a student in the address, the page shows that student only', () => {
  const api = pageContext(STUDENT, PAGE_DATA);
  assert.deepEqual(Array.from(api.scopedTodos(), t => t.todoId), ['T1', 'T2']);
  assert.deepEqual(Array.from(api.scopedNotes(), n => n.noteId), ['N1']);
  assert.equal(api.scopedHiddenNotes().length, 0);
  const info = api.studentFilterInfo();
  assert.equal(info.name, 'Sample Student');
  assert.equal(info.known, true);
  const bar = api.buildStudentFilterBarHtml(info, 1, 1, 'https://example.test/ta/exec?view=student-profile&email=student%40uw.edu');
  assert.ok(bar.includes('Showing only Sample Student:'));
  assert.ok(bar.includes('1 open to-do and 1 meeting note.'));
  assert.ok(bar.includes('Back to the profile ↗'));
  assert.ok(bar.includes('view=student-profile&amp;email=student%40uw.edu'));
  assert.ok(bar.includes('onclick="clearStudentFilter()">Show all students</button>'));
});

test('AS3: with no student in the address, everything is in view', () => {
  const api = pageContext('', PAGE_DATA);
  assert.equal(api.scopedTodos().length, 4);
  assert.equal(api.scopedNotes().length, 3);
  assert.equal(api.scopedHiddenNotes().length, 1);
});

test('AS3: an address that matches no student says so and offers the way out', () => {
  const api = pageContext('nobody@uw.edu', PAGE_DATA);
  assert.equal(api.scopedTodos().length, 0);
  const info = api.studentFilterInfo();
  assert.equal(info.known, false);
  const bar = api.buildStudentFilterBarHtml(info, 0, 0, '');
  assert.ok(bar.includes('No meeting notes or to-dos are recorded for nobody@uw.edu.'));
  assert.ok(bar.includes('Show all students'));
  assert.ok(!bar.includes('Back to the profile'));
});

test('AS3: the student filter is applied wherever to-dos, notes and counts are worked out', () => {
  assert.ok(pageFunction('getFilteredSortedTodos').includes('const all = scopedTodos();'));
  assert.ok(pageFunction('renderTodosTable').includes('const all = scopedTodos();'));
  assert.ok(pageFunction('buildRecentNotesRowsHtml').includes('const recentNotes = scopedNotes();'));
  assert.ok(pageFunction('renderHiddenNotesSection').includes('const hiddenNotes = scopedHiddenNotes();'));
  const counts = pageFunction('recomputeCounts');
  assert.ok(counts.includes('const counted = inStudentScope(t);'), 'the counts on the status buttons follow the student in view');
  assert.ok(counts.includes('renderStudentFilterBar();') && counts.includes('renderTodosNextStep();'));
  assert.ok(todosPage.includes("let STUDENT_FILTER = String(INITIAL_DATA.studentFilter || '').trim().toLowerCase();"));
  const clear = pageFunction('clearStudentFilter');
  assert.ok(clear.includes("STUDENT_FILTER = '';") && clear.includes('applyPageData(PAGE_DATA);'));
});

test('AS3: the next step puts overdue first, then not started, then says nothing is waiting', () => {
  const api = pageContext('', PAGE_DATA);
  const all = api.todosNextStep(PAGE_DATA.todos, TODAY);
  assert.equal(all.kind, 'overdue');
  assert.equal(all.text, '1 to-do is overdue.');
  assert.ok(api.buildTodosNextStepHtml(all, false).includes('onclick="setOverdueOnly(true)">Show overdue to-dos</button>'));
  assert.ok(api.buildTodosNextStepHtml(all, true).includes('Showing only overdue to-dos.'));

  const notStarted = api.todosNextStep(PAGE_DATA.todos.filter(t => t.studentEmail === OTHER_STUDENT), TODAY);
  assert.equal(notStarted.kind, 'not_started');
  assert.equal(notStarted.text, '1 to-do has not been started.');
  assert.ok(api.buildTodosNextStepHtml(notStarted, false).includes("setStatusFilter('Not started')"));

  const inProgress = api.todosNextStep([{ status: 'In progress', dueDate: '' }, { status: 'In progress', dueDate: '2027-01-01' }], TODAY);
  assert.equal(inProgress.kind, 'in_progress');
  assert.ok(inProgress.text.includes('2 to-dos are in progress.'));

  const none = api.todosNextStep([{ status: 'Completed', dueDate: '2026-01-01' }], TODAY);
  assert.equal(none.kind, 'none');
  assert.ok(api.buildTodosNextStepHtml(none, false).includes('nothing is waiting. There are no open to-dos.'));
  assert.ok(todosPage.includes('id="todosNextStepCard" class="uw-next-card"'));
  assert.ok(pageFunction('getFilteredSortedTodos').includes('if (OVERDUE_ONLY && !todoIsOverdue(t, todayStr)) return false;'));
  assert.ok(pageFunction('buildTodoRowsHtml').includes('const isOverdue = todoIsOverdue(t, todayStr);'), 'the table and the card use one overdue rule');
});

test('AS3: "+ Add To-Do" on a note row adds to that note instead of opening Quick Add', () => {
  const rows = pageFunction('buildRecentNotesRowsHtml');
  // Wave AW Part 1 (SEC-04): refactored inline onclick to data-gpa-action + delegated listener
  assert.ok(rows.includes('data-gpa-action="add-todo" data-note-id="\' + esc(nid) + \'"'));
  // An old note with no id cannot take a to-do: its button opens Quick Add and says it makes a new note.
  assert.ok(rows.includes('const addTodoBtnHtml = nid\n'), 'the choice of button depends on the note having an id');
  assert.ok(rows.includes('data-gpa-action="quick-add-student"') && rows.includes('>+ New Note with To-Do</button>'));
  assert.ok(todosPage.includes("else if (action === 'add-todo') {\n          openGpaAddTodoModal("));
  assert.ok(todosPage.includes("else if (action === 'quick-add-student') {\n          openQuickAddForStudent("));
  assert.ok(rows.includes('which saves a new note with the to-do'));
  const submit = pageFunction('submitGpaAddTodoModal');
  assert.ok(submit.includes('.addGpaTodoForNote({'));
  assert.ok(submit.includes('noteId: ACTIVE_GPA_MUTATION_NOTE_ID'));
  assert.ok(submit.includes('loadTodos();'), 'the page reads the lists again after the to-do is added');
  assert.ok(todosPage.includes('id="gpaAddTodoModal"') && todosPage.includes('id="btnGpaAddTodoSubmit" disabled'));
});

test('AS3: the page is called Advising To-Dos, and technical names are for Advanced', () => {
  assert.ok(todosPage.includes('<h1>Advising To-Dos</h1>'));
  assert.ok(todosPage.includes('<title>Advising To-Dos — UW Anthropology</title>'));
  ['GPA Meeting To-Do List', 'Student Directory', 'Launch Control Center', 'Unified Per-Student', 'Unified Profile'].forEach(name => {
    assert.ok(!todosPage.includes(name), 'old name still on the page: ' + name);
  });
  assert.ok(todosPage.includes('data-tip="Read the meeting notes and to-dos again." data-tip-adv="They are kept in the GPA_Meeting_Notes and GPA_Todo_Items tabs of the Graduate Review spreadsheet."'));
  const api = pageContext('', PAGE_DATA);
  assert.equal(api.noteActionWords('HIDE'), 'Hidden');
  assert.equal(api.noteActionWords(''), 'Edited');
  assert.equal(api.noteActionWords('SOMETHING'), 'SOMETHING');
});

test('AS3: a tooltip adds its Advanced detail only when Advanced is on', () => {
  assert.ok(common.includes("var advTxt = el.getAttribute('data-tip-adv');"));
  assert.ok(common.includes("if (advTxt && document.body.classList.contains('uw-advanced-on')) txt = txt + '\\n\\n' + advTxt;"));
});
