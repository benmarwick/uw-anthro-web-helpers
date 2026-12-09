/* Wave AP (Part 2): confirmations before email is sent, the release split in words, synthesis saved
   before records are released, and hidden notes reachable in the Routine view.
   Run with: node --test "grad-progress-review-workflow/app/tests/*.test.js" */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..');
const plain = x => JSON.parse(JSON.stringify(x));
const read = name => fs.readFileSync(path.join(APP, name), 'utf8').replace(/\r\n/g, '\n');

/* The inline script of a page, with Apps Script template tags blanked. */
function pageScript(name) {
  const html = read(name);
  const parts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) parts.push(m[1].replace(/<\?[\s\S]*?\?>/g, '""'));
  return parts.join('\n');
}

/* One block of page script: from its opening line to the first closing line at the same indent. */
function extractBlock(script, openingLine, closingLine) {
  const start = script.indexOf(openingLine);
  assert.notEqual(start, -1, 'not found: ' + openingLine);
  const end = script.indexOf(closingLine, start);
  assert.notEqual(end, -1, 'end not found: ' + openingLine);
  return script.slice(start, end + closingLine.length);
}
const extractFn = (script, openingLine) => extractBlock(script, openingLine, '\n  }\n');

/* A stand-in for the server: records each call and answers from a table of results. */
function fakeServer(answers) {
  const calls = [];
  const call = function (fnName) {
    const args = Array.prototype.slice.call(arguments, 1);
    calls.push({ fn: fnName, args: args });
    const answer = answers[fnName];
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve(typeof answer === 'function' ? answer.apply(null, args) : answer);
  };
  return { call, calls, names: () => calls.map(c => c.fn) };
}

/* ---------------- AP8: hidden notes ---------------- */

test('AP8: "Show hidden notes" is in the Routine view, where Hide promises it can be undone', () => {
  const html = read('GpaTodosPage.html');
  assert.ok(html.includes('<div id="gpaHiddenNotesBox"></div>'));
  assert.ok(!/id="gpaHiddenNotesBox"[^>]*uw-adv-only/.test(html), 'the box must not be Advanced-only');
  assert.ok(html.includes('Show hidden notes ('), 'the control is still drawn');
});

/* ---------------- AP11: who an import or a new co-instructor emails ---------------- */

function loadRosterImport(today) {
  const ctx = {
    normEmail_: e => String(e || '').trim().toLowerCase(),
    splitList_: s => String(s || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean),
    pageClosed_: r => r.Status === 'CLOSED' || r.Status === 'NOT_MY_COURSE' || r.Status === 'REISSUED' || Boolean(r.Due_Date && r.Due_Date < today)
  };
  vm.createContext(ctx);
  vm.runInContext(read('RosterImport.gs'), ctx, { filename: 'RosterImport.gs' });
  return ctx;
}

test('AP11: a page emails an added address only when it was already sent and is still open', () => {
  const ctx = loadRosterImport('2027-03-20');
  const sends = r => ctx.pageSendsLateInvitations_(r);
  assert.equal(sends({ Status: 'SENT', Secure_Token: 't', Due_Date: '2027-04-02' }), true);
  assert.equal(sends({ Status: 'DRAFT', Secure_Token: 't', Due_Date: '2027-04-02' }), true);
  assert.equal(sends({ Status: 'SUBMITTED', Secure_Token: 't', Due_Date: '2027-04-02' }), true);
  assert.equal(sends({ Status: 'NOT_STARTED', Secure_Token: '', Due_Date: '2027-04-02' }), false, 'not yet sent: waits for Launch');
  assert.equal(sends({ Status: 'SENT', Secure_Token: '', Due_Date: '2027-04-02' }), false, 'no link to send');
  assert.equal(sends({ Status: 'SENT', Secure_Token: 't', Due_Date: '2027-03-01' }), false, 'past its due date');
  assert.equal(sends({ Status: 'NOT_MY_COURSE', Secure_Token: 't', Due_Date: '2027-04-02' }), false);
});

test('AP11: the import preview lists exactly the addresses an import would email at once', () => {
  const ctx = loadRosterImport('2027-03-20');
  const existing = [
    { Quarter: 'WIN2027', Request_Key: 'K-SENT', Status: 'SENT', Secure_Token: 't1', Due_Date: '2027-04-02', Instructor_Emails: 'a@uw.edu' },
    { Quarter: 'WIN2027', Request_Key: 'K-NEW', Status: 'NOT_STARTED', Secure_Token: '', Due_Date: '', Instructor_Emails: 'c@uw.edu' },
    { Quarter: 'WIN2027', Request_Key: 'K-REDO', Status: 'REISSUED', Secure_Token: 't3', Due_Date: '2027-04-02', Instructor_Emails: 'old@uw.edu' },
    { Quarter: 'WIN2027', Request_Key: 'K-REDO', Status: 'SENT', Secure_Token: 't4', Due_Date: '2027-04-02', Instructor_Emails: 'chosen@uw.edu' },
    { Quarter: 'AUT2026', Request_Key: 'K-SENT', Status: 'SENT', Secure_Token: 't5', Due_Date: '2027-04-02', Instructor_Emails: 'x@uw.edu' }
  ];
  const joined = [
    { requestKey: 'K-SENT', offering: 'ANTH 101 A', instructorEmails: ['a@uw.edu', 'B@uw.edu'] },
    { requestKey: 'K-NEW', offering: 'ANTH 202 A', instructorEmails: ['c@uw.edu', 'd@uw.edu'] },
    { requestKey: 'K-REDO', offering: 'ANTH 303 A', instructorEmails: ['old@uw.edu', 'e@uw.edu'] },
    { requestKey: 'K-BRAND-NEW', offering: 'ANTH 404 A', instructorEmails: ['f@uw.edu'] }
  ];
  assert.deepEqual(plain(ctx.lateInvitesForImport_('WIN2027', joined, existing)),
    [{ offering: 'ANTH 101 A', emails: ['b@uw.edu'] }],
    'only the address added to the page already sent; unsent, re-sent and brand-new pages email no one now');
  assert.deepEqual(plain(ctx.lateInvitesForImport_('WIN2027', joined, [])), []);
  assert.deepEqual(plain(ctx.addedInstructorEmails_(['a@uw.edu'], ['A@uw.edu', 'b@uw.edu', 'b@uw.edu'])), ['b@uw.edu']);

  const src = read('RosterImport.gs');
  assert.ok(src.includes('lateInvites: lateInvitesForImport_(quarter, res.requests, readTable_(C_().SHEETS.REQUESTS)),'), 'the preview reports it');
  assert.ok(src.includes('const added = reissued[r.requestKey] ? [] : addedInstructorEmails_(existingEmails, r.instructorEmails);'),
    'the import itself uses the same rule, so the preview cannot disagree with it');
  assert.ok(src.includes('if (!pageSendsLateInvitations_(req)) return 0;'), 'and the same rule decides whether to send');
  assert.ok(src.includes('emailsAddedNow: pageSendsLateInvitations_(r),'), 'each listed page says whether an added address is emailed now');
});

function rosterContext(server, confirmAnswer) {
  const script = pageScript('RosterPage.html');
  const said = [];
  const dialogs = [];
  const elements = {};
  const ctx = {
    Promise: Promise,
    PAGE_ROWS: [
      { requestId: 'CF-1', offering: 'ANTH 101 A', status: 'SENT', emailsAddedNow: true },
      { requestId: 'CF-2', offering: 'ANTH 202 A', status: 'NOT_STARTED', emailsAddedNow: false },
      { requestId: 'CF-3', offering: 'ANTH 303 A', status: 'NOT_MY_COURSE', emailsAddedNow: false }
    ],
    CLIENT_FRESH: {},
    REG: { type: 'mygrad-data' },
    TSD: { type: 'ts-sections' },
    PREVIEW_DONE: false,
    IMPORT_DONE: false,
    q: () => 'WIN2027',
    call: server.call,
    say: (text, cls) => { said.push({ text, cls }); },
    setInlineMsg: () => {},
    setBtnBusy: () => {},
    markClientFresh: () => {},
    showPreview: () => {},
    tip: () => {},
    loadPages: () => {},
    uwConfirm: (opts) => { dialogs.push(opts); return Promise.resolve(confirmAnswer); },
    document: { getElementById: (id) => { elements[id] = elements[id] || { value: '' }; return elements[id]; } }
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFn(script, '  function findPageRow(requestId) {'),
    extractFn(script, '  function lateInviteConfirm(lateInvites) {'),
    extractFn(script, '  function coInstructorConfirm(page, email) {'),
    extractFn(script, '  function reissueConfirm(page, emailsText) {'),
    extractFn(script, '  function addCoInstructorAfterConfirm(requestId, btn) {'),
    extractFn(script, '  function reissuePageAfterConfirm(requestId, btn) {'),
    extractBlock(script, "  document.getElementById('import').onclick = function () {", '\n  };\n')
  ].join('\n'), ctx);
  return { ctx, said, dialogs, elements };
}

test('AP11: adding a co-instructor asks first, and says whether the address is emailed now', async () => {
  const empty = fakeServer({});
  const noAddress = rosterContext(empty, true);
  assert.equal(await noAddress.ctx.addCoInstructorAfterConfirm('CF-1', {}), false);
  assert.equal(noAddress.dialogs.length, 0, 'an empty address is caught before any dialog');
  assert.deepEqual(empty.names(), []);

  const cancelledServer = fakeServer({ addCoInstructor: { invited: true } });
  const cancelled = rosterContext(cancelledServer, false);
  cancelled.elements['co_CF-1'] = { value: ' new@uw.edu ' };
  assert.equal(await cancelled.ctx.addCoInstructorAfterConfirm('CF-1', {}), false);
  assert.deepEqual(cancelledServer.names(), [], 'Cancel or Escape adds no one and emails no one');
  assert.match(cancelled.dialogs[0].message, /ANTH 101 A/);
  assert.match(cancelled.dialogs[0].message, /already been sent, so new@uw\.edu is emailed the link now/);
  assert.equal(cancelled.dialogs[0].okText, 'Add and Email');

  const okServer = fakeServer({ addCoInstructor: { invited: false } });
  const unsent = rosterContext(okServer, true);
  unsent.elements['co_CF-2'] = { value: 'new@uw.edu' };
  assert.equal(await unsent.ctx.addCoInstructorAfterConfirm('CF-2', {}), true);
  assert.match(unsent.dialogs[0].message, /Nothing is emailed until you click Launch/);
  assert.equal(unsent.dialogs[0].okText, 'Add Co-instructor');
  assert.deepEqual(plain(okServer.calls), [{ fn: 'addCoInstructor', args: ['CF-2', 'new@uw.edu'] }]);
});

test('AP11: re-sending a page asks first and names the course and the addresses', async () => {
  const none = fakeServer({});
  const blank = rosterContext(none, true);
  assert.equal(await blank.ctx.reissuePageAfterConfirm('CF-3', {}), false);
  assert.equal(blank.dialogs.length, 0);

  const cancelledServer = fakeServer({ reissueRequest: 'CF-9' });
  const cancelled = rosterContext(cancelledServer, false);
  cancelled.elements['re_CF-3'] = { value: 'right@uw.edu, also@uw.edu' };
  assert.equal(await cancelled.ctx.reissuePageAfterConfirm('CF-3', {}), false);
  assert.deepEqual(cancelledServer.names(), []);
  assert.match(cancelled.dialogs[0].message, /ANTH 303 A to: right@uw\.edu, also@uw\.edu\? The email is sent now\./);

  const okServer = fakeServer({ reissueRequest: 'CF-9' });
  const sent = rosterContext(okServer, true);
  sent.elements['re_CF-3'] = { value: 'right@uw.edu' };
  assert.equal(await sent.ctx.reissuePageAfterConfirm('CF-3', {}), true);
  assert.deepEqual(plain(okServer.calls), [{ fn: 'reissueRequest', args: ['CF-3', 'right@uw.edu'] }]);
});

test('AP11: Import asks only when it would email someone, and Cancel saves and emails nothing', async () => {
  const late = [{ offering: 'ANTH 101 A', emails: ['b@uw.edu', 'c@uw.edu'] }];
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));

  const quietServer = fakeServer({ previewCourseFeedback: { lateInvites: [] }, importCourseFeedback: { created: 2, invited: 0 } });
  const quiet = rosterContext(quietServer, true);
  quiet.elements.import.onclick.call({});
  await settle();
  assert.equal(quiet.dialogs.length, 0, 'an import that emails no one needs no dialog');
  assert.deepEqual(quietServer.names(), ['previewCourseFeedback', 'importCourseFeedback']);

  const cancelledServer = fakeServer({ previewCourseFeedback: { lateInvites: late }, importCourseFeedback: { created: 0, invited: 2 } });
  const cancelled = rosterContext(cancelledServer, false);
  cancelled.elements.import.onclick.call({});
  await settle();
  assert.deepEqual(cancelledServer.names(), ['previewCourseFeedback'], 'the import itself never runs');
  assert.equal(cancelled.dialogs[0].title, 'Import and email 2 instructors?');
  assert.match(cancelled.dialogs[0].message, /ANTH 101 A: b@uw\.edu, c@uw\.edu/);
  assert.match(cancelled.said[cancelled.said.length - 1].text, /Import cancelled\. Nothing was saved or emailed\./);

  const agreedServer = fakeServer({ previewCourseFeedback: { lateInvites: late }, importCourseFeedback: { created: 0, invited: 2 } });
  const agreed = rosterContext(agreedServer, true);
  agreed.elements.import.onclick.call({});
  await settle();
  assert.deepEqual(agreedServer.names(), ['previewCourseFeedback', 'importCourseFeedback']);

  const brokenServer = fakeServer({ previewCourseFeedback: new Error('Get the MyGrad registrations first.') });
  const broken = rosterContext(brokenServer, true);
  broken.elements.import.onclick.call({});
  await settle();
  assert.deepEqual(brokenServer.names(), ['previewCourseFeedback'], 'if the check fails, nothing is imported');
  assert.equal(broken.said[broken.said.length - 1].cls, 'bad');
});

/* ---------------- AP15: the release split ---------------- */

function loadStates() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(read('CoreStates.gs'), ctx, { filename: 'CoreStates.gs' });
  return ctx;
}

test('AP15: the release split follows the status rules a release itself uses', () => {
  const ctx = loadStates();
  assert.equal(ctx.releaseAudienceFor_('CHECKED'), 'studentAndAdvisor');
  assert.equal(ctx.releaseAudienceFor_('RETURNED'), 'studentOnly');
  assert.equal(ctx.releaseAudienceFor_('NO_CONTACT'), 'notSent');
  ['SUBMITTED', 'REVISED', 'RELEASED', 'STUDENT_ONLY', 'RESOLVED', 'DRAFT', ''].forEach(status => {
    assert.equal(ctx.releaseAudienceFor_(status), '', status + ' is not part of a release');
  });
  /* The same answer, worked out the long way from the transition table and the visibility table. */
  assert.equal(ctx.commentVisibility_(ctx.nextCommentStatus_('CHECKED', 'release')).advisor, true);
  assert.equal(ctx.commentVisibility_(ctx.nextCommentStatus_('RETURNED', 'releaseDay')).advisor, false);
  assert.equal(ctx.commentVisibility_(ctx.nextCommentStatus_('RETURNED', 'releaseDay')).student, true);

  assert.deepEqual(plain(ctx.releaseSplit_(['CHECKED', 'CHECKED', 'RETURNED', 'NO_CONTACT', 'SUBMITTED', 'RELEASED'])),
    { studentAndAdvisor: 2, studentOnly: 1, notSent: 1 });
  assert.deepEqual(plain(ctx.releaseSplit_(null)), { studentAndAdvisor: 0, studentOnly: 0, notSent: 0 });
  assert.ok(read('CourseFeedback.gs').includes(
    'releaseSplit: releaseSplit_(comments.filter(function(c) { return !c.Released_At; }).map(function(c) { return c.Status; })),'),
    'the Release page is sent the split for comments not yet released');
});

function releaseContext(server, confirmAnswer, dirtyFields) {
  const script = pageScript('ReviewRelease.html');
  const said = [];
  const dialogs = [];
  const toasts = [];
  const elements = {};
  let reloads = 0;
  const ctx = {
    Promise: Promise,
    DIRTY_FIELDS: dirtyFields || {},
    LAST_DATA: {
      releaseSplit: { studentAndAdvisor: 12, studentOnly: 2, notSent: 1 },
      comments: [{ id: 'FB-1', student: 'Student One', course: 'ANTH 101 A', instructors: 'Prof One / Prof Two' }]
    },
    call: server.call,
    say: (text, cls) => { said.push({ text, cls }); },
    uwToast: (msg, opts) => { toasts.push({ msg, opts }); },
    uwSetBtnBusy: () => {},
    uwConfirm: (opts) => { dialogs.push(opts); return Promise.resolve(confirmAnswer); },
    load: () => { reloads++; },
    document: { getElementById: (id) => { elements[id] = elements[id] || { value: '', disabled: false }; return elements[id]; } }
  };
  vm.createContext(ctx);
  vm.runInContext([
    extractFn(script, '  function releaseSplitLines(split) {'),
    extractFn(script, '  function releaseConfirm(label, split) {'),
    extractFn(script, '  function findComment(id) {'),
    extractFn(script, '  function returnConfirm(comment) {'),
    extractFn(script, '  function unsavedSynthesisIds() {'),
    extractFn(script, '  function saveUnsavedSyntheses() {'),
    extractFn(script, '  function returnCommentAfterConfirm(id, btn) {'),
    'var rr = { onclick: null };',
    extractBlock(script, '      if (rr) rr.onclick = function () {', '\n      };\n')
  ].join('\n'), ctx);
  return { ctx, said, dialogs, toasts, elements, reloads: () => reloads };
}

test('AP15: the release bar and the confirmation spell out who receives what', () => {
  const page = releaseContext(fakeServer({}), true);
  assert.deepEqual(plain(page.ctx.releaseSplitLines({ studentAndAdvisor: 12, studentOnly: 2, notSent: 1 })), [
    '12 checked: sent to the student and the advisor.',
    '2 returned and still unrevised: sent to the student only, with your note.',
    '1 marked "not enough contact": no comment is sent.'
  ]);
  assert.deepEqual(plain(page.ctx.releaseSplitLines({ studentAndAdvisor: 3, studentOnly: 0, notSent: 0 })),
    ['3 checked: sent to the student and the advisor.'], 'a group with nothing in it is left out');
  assert.deepEqual(plain(page.ctx.releaseSplitLines(null)), []);

  const dialog = page.ctx.releaseConfirm('Winter 2027', { studentAndAdvisor: 12, studentOnly: 2, notSent: 1 });
  assert.equal(dialog.title, 'Release Winter 2027 Course Feedback');
  assert.match(dialog.message, /12 checked: sent to the student and the advisor\.\n2 returned and still unrevised: sent to the student only/);
  assert.match(dialog.message, /An advisor is emailed only about comments the advisor can see\./);

  const script = pageScript('ReviewRelease.html');
  assert.ok(script.includes("releaseSplitLines(d.releaseSplit).join(' ');"), 'the bar shows the split');
  assert.ok(script.includes('uwConfirm(releaseConfirm(label, LAST_DATA && LAST_DATA.releaseSplit)).then(function (ok) {'), 'the confirmation shows it too');
  assert.ok(read('Styles.html').includes('.uw-dialog p { white-space: pre-line;'), 'line breaks in a dialog are kept');
});

/* ---------------- AP11: return to the instructor, and synthesis before release ---------------- */

test('AP11: returning a comment asks first, names the instructor, and needs a reason', async () => {
  const none = fakeServer({});
  const noReason = releaseContext(none, true);
  assert.equal(await noReason.ctx.returnCommentAfterConfirm('FB-1', {}), false);
  assert.equal(noReason.dialogs.length, 0, 'a missing reason is caught before any dialog');
  assert.deepEqual(none.names(), []);

  const cancelledServer = fakeServer({ returnComment: '2027-03-25' });
  const cancelled = releaseContext(cancelledServer, false);
  cancelled.elements['r_FB-1'] = { value: 'About the person, not the work.' };
  assert.equal(await cancelled.ctx.returnCommentAfterConfirm('FB-1', {}), false);
  assert.deepEqual(cancelledServer.names(), [], 'Cancel or Escape emails no one');
  assert.match(cancelled.dialogs[0].message, /about Student One in ANTH 101 A to Prof One \/ Prof Two\?/);
  assert.equal(cancelled.dialogs[0].okText, 'Return and Email');

  const okServer = fakeServer({ returnComment: '2027-03-25' });
  const returned = releaseContext(okServer, true);
  returned.elements['r_FB-1'] = { value: 'About the person, not the work.' };
  returned.elements['n_FB-1'] = { value: 'Note for the student' };
  assert.equal(await returned.ctx.returnCommentAfterConfirm('FB-1', {}), true);
  assert.deepEqual(plain(okServer.calls), [{ fn: 'returnComment', args: ['FB-1', 'About the person, not the work.', 'Note for the student'] }]);
});

test('AP11: "Release records" saves unsaved synthesis text first, and stops if a save fails', async () => {
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const dirty = () => ({ s_REC1: true, s_REC2: true, s_LOCKED: true, r_FB1: true });

  const okServer = fakeServer({ saveSynthesis: true, releaseRecords: 3 });
  const page = releaseContext(okServer, true, dirty());
  page.elements.yr = { value: 'SPR2026–WIN2027' };
  page.elements.s_REC1 = { value: 'Typed, not saved', disabled: false };
  page.elements.s_REC2 = { value: 'Also typed', disabled: false };
  page.elements.s_LOCKED = { value: 'Already released', disabled: true };
  assert.deepEqual(plain(page.ctx.unsavedSynthesisIds()), ['REC1', 'REC2'], 'only synthesis boxes that can still be edited');
  page.ctx.rr.onclick.call({});
  await settle();
  assert.match(page.dialogs[0].message, /Synthesis text you have typed but not saved is saved first\./);
  assert.deepEqual(plain(okServer.calls), [
    { fn: 'saveSynthesis', args: ['REC1', 'Typed, not saved'] },
    { fn: 'saveSynthesis', args: ['REC2', 'Also typed'] },
    { fn: 'releaseRecords', args: ['SPR2026–WIN2027'] }
  ], 'both are saved before the release');
  assert.equal(page.ctx.DIRTY_FIELDS.s_REC1, undefined, 'a saved box is no longer marked unsaved');

  const failingServer = fakeServer({ saveSynthesis: new Error('Sheet is busy'), releaseRecords: 3 });
  const failing = releaseContext(failingServer, true, dirty());
  failing.elements.yr = { value: 'SPR2026–WIN2027' };
  failing.ctx.rr.onclick.call({});
  await settle();
  assert.ok(!failingServer.names().includes('releaseRecords'), 'a failed save stops the release, which would lock the text');
  assert.match(failing.said[failing.said.length - 1].text, /No records were released, because a synthesis could not be saved: Sheet is busy/);
  assert.equal(failing.toasts[failing.toasts.length - 1].opts.type, 'bad');
  assert.equal(failing.ctx.DIRTY_FIELDS.s_REC1, true, 'the unsaved text stays marked unsaved');

  const cancelledServer = fakeServer({ saveSynthesis: true, releaseRecords: 3 });
  const cancelled = releaseContext(cancelledServer, false, dirty());
  cancelled.elements.yr = { value: 'SPR2026–WIN2027' };
  cancelled.ctx.rr.onclick.call({});
  await settle();
  assert.deepEqual(cancelledServer.names(), [], 'Cancel saves nothing and releases nothing');

  const cleanServer = fakeServer({ releaseRecords: 3 });
  const clean = releaseContext(cleanServer, true, {});
  clean.elements.yr = { value: 'SPR2026–WIN2027' };
  clean.ctx.rr.onclick.call({});
  await settle();
  assert.deepEqual(cleanServer.names(), ['releaseRecords']);
  assert.ok(!/saved first/.test(clean.dialogs[0].message), 'nothing unsaved, so nothing extra is said');
});
