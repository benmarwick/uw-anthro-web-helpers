/**
 * Courses taken together (course-planner/PLAN.md, step 3, third pull request): for each of our catalog courses, the share
 * of its students who took another of our courses in the same quarter, from DawgPath, in the Co-enrollment tab of the
 * forecast spreadsheet. Nothing reads the tab: the planner's student-clash shading was dropped (PLAN.md, step 7).
 *
 * DawgPath needs a UW NetID, so the Course history dialog asks the Time Schedule Sections bookmarklet
 * (bookmarklet-time-schedule-sections.js), which runs in the person's own signed-in DawgPath tab. DawgPath counts the past
 * two years, so each read replaces the one before. Its data are for UW NetID holders only.
 */
const CO_TAB_ = 'Co-enrollment';
const CO_HEADINGS_ = ['Course ID', 'Taken with', 'Share', 'Read on'];
/* What Taken with says for a course with no pair, so that every course asked for has a row. */
const CO_NONE_ = 'none listed';
const CO_ABSENT_ = 'not in DawgPath';

/* What the dialog shows and asks for: { courses: ['ANTH 101'], readOn: 'yyyy-MM-dd' or '' }. */
function getCoEnrollmentState() {
  requireDirectRun_();
  return coState_(SpreadsheetApp.getActiveSpreadsheet());
}

/*
 * The bookmarklet's answer, by way of the dialog: { courses: { 'ANTH 101': { 'ANTH 215': 0.05 }, 'ANTH 599': null } },
 * where null is a course DawgPath has no page for. It must cover every course asked for. Returns { listed, state }: listed
 * is the number of courses with at least one pair saved.
 */
function saveCoEnrollment(payload) {
  requireDirectRun_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sent = payload && typeof payload === 'object' ? payload.courses : null;
  if (!sent || typeof sent !== 'object') throw new Error('The bookmark sent no list of courses.');
  const found = coRows_(sent, coState_(ss).courses, historyToday_());
  if (!found.listed) throw new Error('DawgPath listed no courses taken together, so nothing was saved.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Another change is being saved. Try again in a moment.');
  try {
    const sheet = getOrCreateSheet_(ss, CO_TAB_), before = sheet.getLastRow(), after = found.rows.length + 1;
    // Text, so that Sheets does not turn the date into a date of its own format.
    sheet.getRange(1, 4, after, 1).setNumberFormat('@');
    sheet.getRange(1, 1, after, CO_HEADINGS_.length).setValues([CO_HEADINGS_].concat(found.rows));
    sheet.getRange(1, 1, 1, CO_HEADINGS_.length).setFontWeight('bold');
    if (before > after) sheet.getRange(after + 1, 1, before - after, CO_HEADINGS_.length).clearContent();
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { listed: found.listed, state: coState_(ss) };
}

/* A course ID of one of our prefixes, such as "BIO A 201". */
function coOurs_(id) {
  const m = String(id).match(/^(.+) \d{3}$/);
  return !!m && settings_().prefixes.some(function(p) { return p.prefix === m[1]; });
}

function coState_(ss) {
  const saved = historyTabRows_(ss, CO_TAB_, CO_HEADINGS_);
  const courses = planRefRows_(ss, 'Ref_GenEd').map(function(r) { return String(r[0]); })
    .filter(function(id, i, all) { return coOurs_(id) && all.indexOf(id) === i; });
  return { courses: courses, readOn: saved.length ? String(saved[0][3]) : '' };
}

/* The store rows for the courses asked for: { rows, listed }. Pairs with other departments' courses are left out, since the
   planner shows only ours. */
function coRows_(sent, courses, today) {
  const rows = [];
  let listed = 0;
  courses.forEach(function(id) {
    const with_ = Object.prototype.hasOwnProperty.call(sent, id) ? sent[id] : undefined;
    if (with_ !== null && typeof with_ !== 'object') throw new Error('DawgPath\u2019s answer has nothing for ' + id + ', so nothing was saved.');
    if (with_ === null) { rows.push([id, CO_ABSENT_, '', today]); return; }
    const pairs = Object.keys(with_).filter(function(other) { return other !== id && coOurs_(other); }).sort();
    pairs.forEach(function(other) {
      const share = with_[other];
      if (typeof share !== 'number' || !(share > 0 && share <= 1)) throw new Error('DawgPath\u2019s share for ' + id + ' with ' + other + ' is not between 0 and 1, so nothing was saved.');
      rows.push([id, other, share, today]);
    });
    if (pairs.length) listed++; else rows.push([id, CO_NONE_, '', today]);
  });
  return { rows: rows, listed: listed };
}
