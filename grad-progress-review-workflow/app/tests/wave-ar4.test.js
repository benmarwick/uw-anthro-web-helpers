'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appDir = path.resolve(__dirname, '..');
const readApp = (name) => fs.readFileSync(path.join(appDir, name), 'utf8');

function loadCoreEmail() {
  const ctx = { console, Date, Math, JSON, RegExp, Error, Object, Array, String, Number, Boolean };
  vm.createContext(ctx);
  vm.runInContext(readApp('CoreEmail.gs'), ctx, { filename: 'CoreEmail.gs' });
  return ctx;
}

test('AR4: participant HTML pages expand GPC and ASE, replace GPA/administrator, and use Annual Review', () => {
  const indexHtml = readApp('Index.html');
  assert.ok(indexHtml.includes('UW grade average below 3.0'), 'Index.html uses UW grade average');
  assert.ok(!indexHtml.includes('GPA below 3.0'), 'Index.html removes GPA grade abbreviation');
  assert.ok(indexHtml.includes('Graduate Program Coordinator (GPC)'), 'Index.html expands GPC');
  assert.ok(indexHtml.includes('Academic Student Employee (ASE) Employment Evaluation'), 'Index.html expands ASE');
  assert.ok(indexHtml.includes("'I would like to meet with the GPC'"), 'Index.html preserves AR-7 verbatim checkbox label');

  const feedbackHtml = readApp('FeedbackForm.html');
  assert.ok(feedbackHtml.includes('Graduate Program Coordinator (GPC) review'), 'FeedbackForm expands GPC');
  assert.ok(feedbackHtml.includes('Academic Student Employee (ASE) Employment Evaluation'), 'FeedbackForm expands ASE');
  assert.ok(!feedbackHtml.includes('as the administrator'), 'FeedbackForm removes administrator role wording');
  assert.ok(feedbackHtml.includes('as department staff'), 'FeedbackForm uses staff wording for viewOnly');

  const homeHtml = readApp('Home.html');
  assert.ok(homeHtml.includes('Graduate Program Coordinator (GPC) reads them'), 'Home.html expands GPC');
  assert.ok(homeHtml.includes('Academic Student Employee (ASE)'), 'Home.html expands ASE');
  assert.ok(homeHtml.includes('target="_top"'), 'Home.html Annual Review button opens in top frame');
  assert.ok(homeHtml.includes('Open Annual Review'), 'Home.html uses agreed page name Annual Review');
  assert.ok(!homeHtml.includes('Program Stage &amp; Calibration'), 'Home.html removes old page name');

  const commonHtml = readApp('Common.html');
  assert.ok(commonHtml.includes('Note from the Graduate Program Coordinator (GPC):'));
  assert.ok(commonHtml.includes('From the Graduate Program Coordinator (GPC):'));
});

test('AR4: CoreEmail expands TA/ASE while preserving TA/ASE regex, uses plain names, and keeps AR-7 byte-identical', () => {
  const email = loadCoreEmail();
  const baseParams = {
    course: 'ANTH 213', section: 'A', quarter: 'Autumn 2026', n: 3,
    dueShort: 'Jan 8', dueLong: 'Friday, January 8, 2027',
    gradesDueLong: 'Tuesday, December 22, 2026', gradesDuePassed: false,
    reviseByLong: 'Wednesday, January 13, 2027', deadlineShort: 'Jan 20', deadlineLong: 'Wednesday, January 20, 2027',
    url: 'https://example.test/exec?f=tok', notMineUrl: 'https://example.test/exec?f=tok&notmine=1',
    rosterUrl: 'https://example.test/exec?view=roster', pdfUrl: 'https://example.test/pdf',
    instructorName: 'Prof. Lee', suggested: 'Prof. Kim',
    studentName: 'Alex Rivera', studentFirstName: 'Alex',
    year: '2027', feedbackYear: '2026–27', subfield: 'Archaeology',
    nReady: 4, nTotal: 6, nWaiting: 2, stage: 'advisor', daysOverdue: 6,
    ackDueLong: 'Friday, June 18, 2027', returnUntilLong: 'Wednesday, June 2, 2027',
    gpcName: 'Ben Marwick', isAdvisor: false, isStudent: true, isInterim: false
  };

  // Every template referencing TA/ASE expands Academic Student Employee while keeping /TA\/ASE/i intact
  ['CF-1', 'CF-2', 'CF-3', 'CF-6', 'CF-7', 'CF-9', 'CF-10', 'AR-1', 'AR-3', 'AR-4', 'AR-6', 'AR-10', 'AR-13', 'AR-14'].forEach((id) => {
    const out = email.EMAIL_TEMPLATES_[id](baseParams);
    const body = out.body.join('\n');
    assert.match(body, /TA\/ASE \(Academic Student Employee\)/, id + ' expands ASE while preserving TA/ASE');
  });

  // CF-5 plain role, page name, and no sheet name
  const cf5 = email.EMAIL_TEMPLATES_['CF-5'](baseParams);
  assert.strictEqual(cf5.role, 'Graduate Program Advisor');
  assert.strictEqual(cf5.cta.label, 'Open Roster');
  assert.ok(!cf5.body.join('\n').includes('Instructors sheet'));

  // AR-9 plain page name and coordinator wording, preserving stage phrasing
  const ar9 = email.EMAIL_TEMPLATES_['AR-9'](baseParams);
  assert.strictEqual(ar9.cta.label, 'Open Annual Review');
  assert.ok(ar9.body[0].includes('at the advisor stage'));
  assert.ok(!ar9.subject.includes('GPC action'));
  assert.ok(!ar9.body[0].includes('Program stage'));

  // AR-12 removes Post-cycle
  const ar12 = email.EMAIL_TEMPLATES_['AR-12'](baseParams);
  assert.ok(!/post-cycle/i.test(ar12.scope));

  // AR-7 byte-identical across inputs
  const ar7a = email.EMAIL_TEMPLATES_['AR-7']({ ackDueLong: 'Friday, June 18, 2027', url: 'https://example.test/r', gpcName: 'Ben Marwick' });
  const ar7b = email.EMAIL_TEMPLATES_['AR-7']({ ackDueLong: 'Friday, June 18, 2027', url: 'https://example.test/r', gpcName: 'Ben Marwick', rating: 'Unsatisfactory' });
  assert.deepStrictEqual(ar7a, ar7b);
  assert.ok(ar7a.body[2].includes('"I would like to meet with the GPC"'));
});

test('AR4: Reviews.gs and CourseFeedback.gs expand GPC and avoid raw status codes in errors', () => {
  const reviews = readApp('Reviews.gs');
  assert.ok(reviews.includes('informal resolution with the Graduate Program Coordinator (GPC)'));

  const cf = readApp('CourseFeedback.gs');
  assert.ok(cf.includes('Only a comment the Graduate Program Coordinator (GPC) returned to you can still be revised.'));
  assert.ok(cf.includes('Only the Graduate Program Coordinator (GPC) or alternate reviewer can release course feedback.'));
  assert.ok(cf.includes('Only the Graduate Program Coordinator (GPC) or alternate reviewer can release Course Feedback Records.'));
  assert.ok(!cf.includes("this one is ' + x.c.Status + ' and cannot be."), 'resolveComment avoids raw status code');
  assert.ok(cf.includes('uwHumanStatus_'), 'resolveComment uses shared status label helper with fallback');
});
