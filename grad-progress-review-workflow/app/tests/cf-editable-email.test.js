'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appDir = path.resolve(__dirname, '..');

function loadCoreEmail() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(appDir, 'CoreEmail.gs'), 'utf8'), ctx, { filename: 'CoreEmail.gs' });
  return ctx;
}

test('CF-1 editable email: default rendering unchanged and custom subject/body resolves placeholders cleanly', () => {
  const ctx = loadCoreEmail();
  const baseParams = {
    course: 'ANTH 565',
    quarter: 'Autumn 2026',
    n: 4,
    url: 'https://example.uw.edu/exec?f=tok123',
    notMineUrl: 'https://example.uw.edu/exec?f=tok123&nmc=1',
    dueLong: 'Friday, January 8, 2027',
    dueShort: 'Jan 8'
  };
  const common = {
    firstName: 'Angela',
    gpcName: 'Ben Marwick',
    privacyUrl: 'https://example.uw.edu/privacy',
    reference: 'CF-20261207-1'
  };

  const defOut = ctx.renderEmailTemplate_('CF-1', baseParams, common);
  assert.match(defOut.subject, /ANTH 565 \(Autumn 2026\)/);
  assert.match(defOut.text, /Four Anthropology graduate students took it for academic credit/);

  const tpl = ctx.defaultCf1EmailTemplate_();
  assert(tpl.subjectTemplate.includes('{{COURSE}}') && tpl.bodyTemplate.includes('{{STUDENT_COUNT_TEXT}}'));

  const customOut = ctx.renderEmailTemplate_('CF-1', Object.assign({}, baseParams, {
    customSubject: '[Course Feedback] Quick note for {{COURSE}} ({{QUARTER}}) by {{DUE_SHORT}}',
    customBody: 'Hello from Anthropology regarding {{COURSE}} ({{STUDENT_COUNT_TEXT}}).\n\nPlease reply by {{DUE_LONG}}. Wrong class? {{NOT_MINE_LINK}}.'
  }), common);

  assert.equal(customOut.subject, '[Course Feedback] Quick note for ANTH 565 (Autumn 2026) by Jan 8');
  assert.match(customOut.text, /Hello from Anthropology regarding ANTH 565 \(Four Anthropology graduate students\)\./);
  assert.match(customOut.text, /Please reply by Friday, January 8, 2027\. Wrong class\? let us know <https:\/\/example\.uw\.edu\/exec\?f=tok123&nmc=1>\./);
  assert.match(customOut.html, /Open Course Feedback for ANTH 565/);
  assert.match(customOut.html, /Dear Angela,/);
  assert.match(customOut.html, /https:\/\/example\.uw\.edu\/exec\?f=tok123/);
});

test('CF-1 editable email: RosterPage.html parses cleanly and wires editable subject/body composer into launchCourseFeedbackFromPage', () => {
  const html = fs.readFileSync(path.join(appDir, 'RosterPage.html'), 'utf8');
  assert(html.includes('id="cf1SubjectInput"'));
  assert(html.includes('id="cf1BodyInput"'));
  assert(html.includes('id="resetCf1EmailBtn"'));
  assert(html.includes('id="cf1PreviewSubject"') && html.includes('id="cf1PreviewBody"'));
  assert(html.includes("call('launchCourseFeedbackFromPage', q(), customEmail)"));
  assert(!html.includes('Students sheet: MyGrad data (course feedback &amp; annual review)'));
  const checkLaunchIdx = html.indexOf('<h2>Check before launch</h2>');
  assert(checkLaunchIdx > 0);
  assert(html.indexOf('id="studentsData"') > 0 && html.indexOf('id="studentsData"') < checkLaunchIdx);
  assert(html.indexOf('id="advisorAutoPopulateCard"') > 0 && html.indexOf('id="advisorAutoPopulateCard"') < checkLaunchIdx);
  assert(html.indexOf('id="blankAdvisorCountBadge"') > 0 && html.indexOf('id="blankAdvisorCountBadge"') < checkLaunchIdx);
  // Uniform outline button styling inside Course feedback roster (no primary button override on #import or #btnApplyAdvisorMatches)
  const rosterCardStart = html.indexOf('<h2>Course feedback roster</h2>');
  const rosterCardHtml = html.slice(rosterCardStart, checkLaunchIdx);
  assert(!/class="[^"]*\bprimary\b/.test(rosterCardHtml), 'All buttons inside Course feedback roster must share uniform outline styling');
  assert(!html.includes('id="btnApplyAdvisorMatches" class="primary"'), '#btnApplyAdvisorMatches must share uniform outline styling');
  assert(html.includes("function taLaunchMyGradSyncUrl()"));
  assert(html.includes("section=mygrad-sync#subMyGrad"));
  assert(html.includes("Sync MyGrad IDs on MyAnthGrad (MyAnthGrad task A1)"));

  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    scripts.push(m[1].replace(/<\?!=\s*[\s\S]*?\?>/g, '{}').replace(/<\?=\s*[\s\S]*?\?>/g, '""'));
  }
  new vm.Script(scripts.join('\n'), { filename: 'RosterPage.html' });

  const ffHtml = fs.readFileSync(path.join(appDir, 'FeedbackForm.html'), 'utf8');
  const stylesHtml = fs.readFileSync(path.join(appDir, 'Styles.html'), 'utf8');
  assert(stylesHtml.includes('.uw-spin') && stylesHtml.includes('@keyframes uwSpin') && stylesHtml.includes('button.primary .uw-spin'));
  assert(ffHtml.includes('function setBtnBusy(btn, busy, busyLabel)'));
  assert(ffHtml.includes('function submitBtnLabel()'));
  assert(ffHtml.includes('Update Previous Submission'));
  assert(ffHtml.includes("submitBtn.setAttribute('data-orig-label', submitBtnLabel())"));
  assert(ffHtml.includes('setBtnBusy(final ? submitBtn : saveBtn, true, busyLabel)'));
  assert(ffHtml.includes('setBtnBusy(submitBtn, false)') && ffHtml.includes('setBtnBusy(saveBtn, false)'));
  const ffScripts = [];
  let fm;
  while ((fm = re.exec(ffHtml)) !== null) {
    ffScripts.push(fm[1].replace(/<\?!=\s*[\s\S]*?\?>/g, '{}').replace(/<\?=\s*[\s\S]*?\?>/g, '""'));
  }
  new vm.Script(ffScripts.join('\n'), { filename: 'FeedbackForm.html' });
});
