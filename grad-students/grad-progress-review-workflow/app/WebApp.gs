/* ============================================================
   WebApp.gs: page routing. Every server function the pages call checks the signed-in user itself,
   so routing never grants access on its own.
     ?t=TOKEN            annual review / check-in stage (Index.html)
     ?f=TOKEN[&nmc=1]    instructor's course feedback page (FeedbackForm.html)
     ?view=roster[&q=]   Roster page (administrator, GPC)
     ?view=release[&q=]  Review and release (GPC, alternate)
     ?view=program       Program stage and calibration (GPC, alternate)
     ?view=student | advisor | coordinator   course feedback for the signed-in reader (Home.html)
   ============================================================ */

var GPR_REQUEST_TIMING_ = null;

function doGet(e) {
  const requestStartedAt = Date.now();
  GPR_REQUEST_TIMING_ = { showTiming: false, requestStartedAt: requestStartedAt };
  const p = (e && e.parameter) || {};
  try {
    var baseUrl = (C_() && C_().APP_URL) || '';
    if (p.f) return page_('FeedbackForm', 'Grad Student Course Feedback', { token: String(p.f), notMine: p.nmc === '1', pageUrl: baseUrl ? baseUrl + '?f=' + encodeURIComponent(String(p.f)) : '' });
    if (p.t) return page_('Index', 'Grad Student Annual Review / Check-In', { token: String(p.t), pageUrl: baseUrl ? baseUrl + '?t=' + encodeURIComponent(String(p.t)) : '' });
    const eUser = activeEmail_();
    GPR_REQUEST_TIMING_ = { showTiming: String(p.timing || '') === '1' && gprIsStaff_(eUser), requestStartedAt: requestStartedAt };
    // Wave AQ7: the bare app address sends staff to their own hub. Everyone else gets the student page.
    const view = String(p.view || '') || gprStaffHubView_(eUser) || 'student';
    // Wave AQ6: a link from TA Allocation carries the person's Advanced choice (adv=1 or adv=0).
    if (p.adv != null) uwShellAdvancedFromLink_(eUser, p.adv, gprIsStaff_(eUser));
    // Wave AQ4: each staff page is gated here with the same rule its own data uses.
    if (view === 'roster') {
      if (!isAdmin_(eUser) && !isGpc_(eUser)) return roleGate_('roster', eUser);
      return page_('RosterPage', 'Roster', { quarter: String(p.q || '') });
    }
    if (view === 'release') {
      if (!canOpenReleasePage_(eUser)) return roleGate_('release', eUser);
      return page_('ReviewRelease', 'Release', { quarter: String(p.q || activeCourseFeedbackQuarter_() || ''), tab: gprReleaseTabParam_(p) });
    }
    if (view === 'program') {
      if (!canOpenProgramPage_(eUser)) return roleGate_('program', eUser);
      return page_('Program', 'Annual Review', { reviewId: gprReviewIdParam_(p) });
    }
    if (view === 'gpa-todos') {
      if (!isAdmin_(eUser) && !isGpc_(eUser)) return roleGate_('gpa-todos', eUser);
      return page_('GpaTodosPage', 'Advising To-Dos', { viewerEmail: eUser, studentFilter: gprStudentFilterParam_(p) });
    }
    if (['student', 'advisor', 'faculty', 'instructor', 'coordinator'].indexOf(view) !== -1) {
      const previewAllowed = view !== 'coordinator';
      const previewInfo = previewAllowed ? gprResolveStaffPreviewAs_(p.as, eUser, view) : { active: false, effectiveEmail: eUser, previewBy: '' };
      const homeTitle = view === 'coordinator'
        ? 'Grad Student Annual Review: Subfield Summary'
        : ((view === 'faculty' || view === 'instructor') ? 'Faculty Hub · Open Items & Advisees' : 'Grad Student Course Feedback (Read-Only)');
      let nextFeedbackExpectation = '';
      if (view === 'student' || view === 'advisor' || view === 'faculty' || view === 'instructor') {
        try {
          const sd = gprStatusDates_(todayIso_());
          if (sd && sd.activeQuarterLabel && sd.feedbackRelease) {
            const relM = String(sd.feedbackRelease).match(/^(\d{4})-(\d{2})-(\d{2})$/);
            const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
            const relLabel = relM ? (months[Number(relM[2]) - 1] + ' ' + Number(relM[3]) + ', ' + relM[1]) : sd.feedbackRelease;
            nextFeedbackExpectation = sd.activeQuarterLabel + ' course feedback is expected to be released around ' + relLabel + '.';
          }
        } catch (e) {}
      }
      return page_('Home', homeTitle, {
        view: view,
        viewerEmail: previewInfo.active ? previewInfo.effectiveEmail : eUser,
        previewAsEmail: previewInfo.active ? previewInfo.effectiveEmail : '',
        isStaffPreview: previewInfo.active,
        previewedBy: previewInfo.active ? previewInfo.previewBy : '',
        pageUrl: baseUrl ? baseUrl + '?view=' + encodeURIComponent(view) + (previewInfo.active ? ('&as=' + encodeURIComponent(previewInfo.effectiveEmail)) : '') : '',
        nextFeedbackExpectation: nextFeedbackExpectation
      });
    }
    return message_('Page not found.');
  } catch (err) {
    logError_('WebApp.doGet', err.message, {});
    return message_('Something went wrong opening this page. Please try again, or reply to the email you received.');
  }
}

/* Wave BI Part 1: Staff-only read-only "Preview As" resolver (?as=<email>) for GPC & GPA. */
function gprResolveStaffPreviewAs_(rawAs, callerEmail, viewName) {
  const caller = String(callerEmail || '').trim().toLowerCase();
  const target = String(rawAs || '').trim().toLowerCase();
  if (!caller || !target || target === caller) {
    return { active: false, effectiveEmail: caller, previewBy: '' };
  }
  if (!/^[a-z0-9._%+-]+@uw\.edu$/i.test(target)) {
    return { active: false, effectiveEmail: caller, previewBy: '' };
  }
  const staffOk = typeof gprIsStaff_ === 'function' ? gprIsStaff_(caller) : (isGpc_(caller) || isAdmin_(caller));
  if (!staffOk) {
    return { active: false, effectiveEmail: caller, previewBy: '' };
  }
  if (viewName) {
    try {
      if (typeof auditLog_ === 'function') auditLog_('STAFF_PREVIEW_AS', 'UserView', target, { previewedBy: caller, view: String(viewName) });
      else if (typeof logInfo_ === 'function') logInfo_('STAFF_PREVIEW_AS', 'Staff read-only preview', { previewedBy: caller, target: target, view: String(viewName) });
    } catch (_) {}
  }
  return { active: true, effectiveEmail: target, previewBy: caller };
}

/* Wave AS Part 3: the "student" part of an Advising To-Dos address, which limits the page to one
   student. Only text shaped like an email address reaches the page; anything else is ignored. */
function gprStudentFilterParam_(params) {
  const raw = String((params && params.student) || '').trim().toLowerCase();
  if (!raw || raw.length > 120) return '';
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(raw) ? raw : '';
}

/* Wave AS Part 4: optional section tab parameter for Release (?view=release&tab=records). */
function gprReleaseTabParam_(params) {
  const raw = String((params && params.tab) || '').trim().toLowerCase();
  return ['comments', 'missing', 'followups', 'records'].indexOf(raw) !== -1 ? raw : '';
}

/* Wave AZ-2: optional review parameter for Annual Review (?view=program&review=<Review_ID>)
   so clicking a student row in A7 opens and scrolls directly to that student's full review. */
function gprReviewIdParam_(params) {
  const raw = String((params && params.review) || '').trim();
  if (!raw || raw.length > 64) return '';
  return /^[A-Za-z0-9._-]+$/.test(raw) ? raw : '';
}

function page_(file, title, data) {
  const t = HtmlService.createTemplateFromFile(file);
  var cfg = C_();
  var viewer = '';
  try { viewer = activeEmail_(); } catch (err) { viewer = ''; }
  var enriched = Object.assign({}, data || {});
  if (!enriched.viewerEmail && viewer) enriched.viewerEmail = viewer;
  enriched.appUrl = cfg.APP_URL || '';
  enriched.taAppUrl = (typeof ADV_TA_APP_BASE_URL_ !== 'undefined' && ADV_TA_APP_BASE_URL_)
    ? ADV_TA_APP_BASE_URL_
    : (typeof ROSTER_TA_ALLOC_WEB_APP_URL_ !== 'undefined' ? ROSTER_TA_ALLOC_WEB_APP_URL_ : '');
  // Wave AX Part 1: Only compute staff nav hidden links/milestones on staff pages (skips TA SS opens on participant views).
  var isStaffTemplate = ['RosterPage', 'ReviewRelease', 'Program', 'GpaTodosPage'].indexOf(file) !== -1;
  if (isStaffTemplate && viewer && typeof gprIsStaff_ === 'function' && gprIsStaff_(viewer)) {
    try { enriched.hiddenLinkIds = gprHiddenLinkIds_(viewer); } catch (e) { enriched.hiddenLinkIds = []; }
    try { enriched.dismissedMilestones = gprReadDismissedMilestones_(viewer); } catch (e) { enriched.dismissedMilestones = []; }
    try {
      if (typeof isGpc_ === 'function' && isGpc_(viewer)) enriched.viewerGreetingName = String(cfg.GPC_NAME || '').trim();
      else if (typeof isAdmin_ === 'function' && isAdmin_(viewer)) enriched.viewerGreetingName = String(cfg.ADVISOR_NAME || '').trim();
      else enriched.viewerGreetingName = '';
    } catch (e) { enriched.viewerGreetingName = ''; }
  }
  t.dataJson = JSON.stringify(enriched)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  t.viewerEmail = viewer;
  t.appUrl = enriched.appUrl;
  t.pageUrl = enriched.pageUrl || enriched.appUrl || '';
  t.taAppUrl = enriched.taAppUrl;
  t.showTiming = Boolean(enriched.showTiming || (isStaffTemplate && GPR_REQUEST_TIMING_ && GPR_REQUEST_TIMING_.showTiming));
  t.requestStartedAt = Number(enriched.requestStartedAt || (GPR_REQUEST_TIMING_ && GPR_REQUEST_TIMING_.requestStartedAt) || Date.now());
  // Wave AX Part 3: Inline CacheService bootstrap on RosterPage hit (0 RPCs, 0 sheet reads on warm load!).
  t.bootstrapJson = '';
  if (file === 'RosterPage' && typeof gprGetCompressedSnapshot_ === 'function' && typeof gprRosterSnapshotKey_ === 'function') {
    try {
      const qInit = /^(AUT|WIN|SPR|SUM)\d{4}$/.test(String(enriched.quarter || ''))
        ? String(enriched.quarter)
        : (typeof activeCourseFeedbackQuarter_ === 'function' ? activeCourseFeedbackQuarter_() : '');
      if (qInit) {
        const t0 = Date.now();
        const snap = gprGetCompressedSnapshot_(gprRosterSnapshotKey_(qInit));
        if (snap && typeof snap === 'object') {
          const elapsed = Date.now() - t0;
          snap.viewerEmail = viewer;
          snap.fromCache = true;
          snap.timing = {
            totalMs: elapsed,
            marks: [{ label: 'CacheService inline bootstrap hit (v' + gprGetDataVersion_() + ')', ms: elapsed }],
            reads: [],
            opens: [],
            cacheHit: true
          };
          t.bootstrapJson = JSON.stringify(snap)
            .replace(/</g, '\\u003c')
            .replace(/>/g, '\\u003e')
            .replace(/&/g, '\\u0026')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
        }
      }
    } catch (_) {
      t.bootstrapJson = '';
    }
  }
  return t.evaluate().setTitle(title + ' · UW Anthropology').addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* Wave AX Part 2: staff-only load-timing readout for Graduate Review admin pages (?timing=1). */
function getGprLoadTimingScript_(showTiming, pageBuildMs) {
  if (!showTiming) return '';
  return '<script id="uwLoadTimingScript">' +
    'window.UW_PAGE_BUILD_MS=' + Number(pageBuildMs || 0) + ';' +
    'window.uwShowLoadTiming=' + gprLoadTimingPanel_.toString() + ';' +
  '</script>';
}

function gprLoadTimingPanel_(report, askedAt, arrivedAt, drawnAt) {
  var timing = report || { totalMs: 0, marks: [], reads: [] };
  var lines = [];
  var ms = function (value) { return String(Math.round(Number(value) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' ms'; };
  var row = function (label, value, extra) {
    var padded = (label + '                                                              ').slice(0, 62);
    return '  ' + padded + ('          ' + ms(value)).slice(-10) + (extra ? '   ' + extra : '');
  };
  lines.push('LOAD TIMING (staff readout, shown because the address has timing=1)');
  lines.push(row('Server builds the page', window.UW_PAGE_BUILD_MS));
  var pageStartedAt = (window.performance && window.performance.timeOrigin) || askedAt;
  lines.push(row('Browser loads the page, up to asking for data', askedAt - pageStartedAt));
  lines.push(row('Waiting for data (round trip)', arrivedAt - askedAt));
  lines.push(row('  of which server work', timing.totalMs));
  lines.push(row('Browser draws the page', drawnAt - arrivedAt));
  lines.push('SERVER STEPS, IN ORDER');
  (timing.marks || []).forEach(function (mark) { lines.push(row(mark.label, mark.ms)); });
  var markedMs = (timing.marks || []).reduce(function (sum, mark) { return sum + mark.ms; }, 0);
  lines.push(row('Everything after the last step', timing.totalMs - markedMs));
  lines.push('TAB READS, SLOWEST FIRST (already counted in the steps above)');
  var reads = (timing.reads || []).slice().sort(function (a, b) { return b.ms - a.ms; });
  reads.forEach(function (read) { lines.push(row(read.tab, read.ms, read.rows + ' rows' + (read.reused ? '   (reused, not read again)' : ''))); });
  var readMs = reads.reduce(function (sum, read) { return sum + read.ms; }, 0);
  lines.push(row('All ' + reads.length + ' tab reads together', readMs));
  var sentKb = 0;
  try { sentKb = Math.round(JSON.stringify(window.UW_LAST_LOAD_DATA || {}).length / 1024); } catch (e) {}
  lines.push('DATA SENT TO THE BROWSER: about ' + sentKb + ' KB');
  var panel = document.getElementById('uwLoadTimingPanel');
  if (!panel) {
    panel = document.createElement('pre');
    panel.id = 'uwLoadTimingPanel';
    panel.style.cssText = 'margin:0;padding:10px 20px;background:#FFFBEA;color:#1F1F1F;border-bottom:2px solid #85754D;font:12px/1.35 Consolas,Menlo,monospace;white-space:pre;overflow:auto';
    var bar = document.querySelector('.uw-status-strip') || document.querySelector('.uw-suite-bar');
    if (bar && bar.parentNode) bar.parentNode.insertBefore(panel, bar.nextSibling);
    else document.body.insertBefore(panel, document.body.firstChild);
  }
  panel.textContent = lines.join('\n');
}

function message_(text) {
  const t = HtmlService.createTemplateFromFile('Message');
  var cfg = C_();
  var viewer = '';
  try { viewer = activeEmail_(); } catch (err) { viewer = ''; }
  t.text = text;
  t.viewerEmail = viewer;
  t.pageUrl = cfg.APP_URL || '';
  t.adminEmail = cfg.ADMIN_EMAIL || 'agp-advisor@uw.edu';
  t.gpcEmail = cfg.GPC_EMAIL || 'bmarwick@uw.edu';
  t.openItems = viewer ? getGprParticipantOpenItems_(viewer) : [];
  return t.evaluate().setTitle('Message — UW Anthropology').addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* Wave AQ4: who each staff page is for, in words. */
var GPR_STAFF_PAGES_ = {
  'roster': { name: 'Roster', roles: 'the Graduate Program Advisor and the Graduate Program Coordinator' },
  'release': { name: 'Release', roles: 'the Graduate Program Coordinator, or the alternate reviewer for students the coordinator advises' },
  'program': { name: 'Annual Review', roles: 'the Graduate Program Coordinator, or the alternate reviewer for students the coordinator advises' },
  'gpa-todos': { name: 'Advising To-Dos', roles: 'the Graduate Program Advisor and the Graduate Program Coordinator' }
};

/* Staff of this app: an administrator, the coordinator or the alternate reviewer. */
function gprIsStaff_(email) {
  return !!email && (isAdmin_(email) || isGpc_(email) || isAlternate_(email));
}

/* The same rule releasePageData uses: the coordinator, the alternate, or the reviewer of at least one student. */
function canOpenReleasePage_(email) {
  if (!email) return false;
  if (isGpc_(email) || isAlternate_(email)) return true;
  return reviewableStudents_(email).length > 0;
}

/* The rule behind programViewData, without its year filter: the coordinator, the alternate, or the
   reviewer of at least one student or saved review. Nobody who can use the page today is kept out. */
function canOpenProgramPage_(email) {
  if (!email) return false;
  if (isGpc_(email) || isAlternate_(email)) return true;
  if (reviewableStudents_(email).length > 0) return true;
  var S = C_().SHEETS;
  var students = {};
  readTable_(S.STUDENTS).forEach(function(s) { students[normEmail_(s.Email)] = s; });
  return readTable_(S.REVIEWS).some(function(r) {
    var s = students[normEmail_(r.Student_Email)];
    return !!s && canReviewStudent_(email, s, r);
  });
}

/* Wave AQ7: the page staff land on from the bare app address. Empty for everyone else. */
function gprStaffHubView_(email) {
  if (!email) return '';
  if (isAdmin_(email) || isGpc_(email)) return 'roster';
  if (isAlternate_(email)) return 'release';
  return '';
}

/* Wave AQ4: the "not available to your role" page, shared with TA Allocation. */
function roleGate_(view, viewerEmail) {
  var cfg = C_();
  var page = GPR_STAFF_PAGES_[view] || { name: 'This page', roles: 'program staff' };
  var appUrl = cfg.APP_URL || '';
  var html = uwShellRoleGateHtml_({
    appName: 'Graduate Review',
    pageName: page.name,
    viewerEmail: viewerEmail,
    allowedRoles: page.roles,
    contacts: [
      { role: 'Graduate Program Coordinator', email: parseAdminEmailList_(cfg.GPC_EMAIL)[0] || '' },
      { role: 'Graduate Program Advisor', email: parseAdminEmailList_(cfg.ADMIN_EMAIL)[0] || '' }
    ],
    pageUrl: appUrl ? appUrl + '?view=' + encodeURIComponent(view) : '',
    homeUrl: appUrl ? appUrl + '?view=student' : '',
    homeLabel: 'Open my course feedback page'
  });
  return HtmlService.createHtmlOutput(html).setTitle(page.name + ' is not available to your role · UW Anthropology')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* Wave AQ6: called by the Advanced switch in the top banner. Remembers the choice for this person. */
function uwSaveAdvancedPreference(on) {
  var email = activeEmail_();
  if (!gprIsStaff_(email)) throw new Error('Only staff can change the Advanced view.');
  return uwShellWriteAdvanced_(email, on === true);
}

/* Wave AV Part 2: per-person dismissed quiet milestones in ScriptProperties (zero tab reads). */
function gprReadDismissedMilestones_(email) {
  var norm = normEmail_(email);
  if (!norm || typeof PropertiesService === 'undefined' || !PropertiesService.getScriptProperties) return [];
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('UW_MILESTONES_' + norm);
    var arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(function (k) { return String(k || '').trim(); }).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function gprWriteDismissedMilestone_(email, key) {
  var norm = normEmail_(email);
  var cleanKey = String(key || '').trim().slice(0, 120);
  if (!norm || !cleanKey) return [];
  var cur = gprReadDismissedMilestones_(norm);
  if (cur.indexOf(cleanKey) === -1) cur.push(cleanKey);
  var trimmed = cur.slice(-60);
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
      PropertiesService.getScriptProperties().setProperty('UW_MILESTONES_' + norm, JSON.stringify(trimmed));
    }
  } catch (e) {}
  return trimmed;
}

function uwDismissMilestone(key) {
  var email = activeEmail_();
  if (!gprIsStaff_(email)) throw new Error('Only staff can dismiss milestones.');
  return gprWriteDismissedMilestone_(email, key);
}

/* Wave AQ7: on a page that students, advisors or instructors use, staff get one link back to their hub.
   Call via <?!= renderGprStaffBack_(viewerEmail) ?> as the first thing in the body. */
function renderGprStaffBack_(viewerEmail) {
  var hubView = gprStaffHubView_(viewerEmail);
  if (!hubView) return '';
  return uwShellStaffBackHtml_((C_().APP_URL || '') + '?view=' + hubView, GPR_STAFF_PAGES_[hubView].name);
}

/* Wave AX Part 1: Unified cached reader for TA Allocation Settings (GPC_EMAIL, ADVISOR_EMAIL,
   ADMIN_EMAILS) so advisor and staff lookups share a single 30-min ScriptCache entry. */
function syncedTaSettingsEmailsSafe_() {
  var cacheKey = 'ta_staff_emails_v2';
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      var cached = CacheService.getScriptCache().get(cacheKey);
      if (cached) return JSON.parse(cached);
    }
  } catch (e) {}
  try {
    var taSsId = (typeof ROSTER_TA_ALLOC_SPREADSHEET_ID_ !== 'undefined' && ROSTER_TA_ALLOC_SPREADSHEET_ID_) || '';
    if (!taSsId) return null;
    var sh = SpreadsheetApp.openById(taSsId).getSheetByName('Settings');
    if (!sh || sh.getLastRow() < 2) return null;
    var vals = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
    var wanted = ['GPC_EMAIL', 'ADVISOR_EMAIL', 'ADMIN_EMAILS'];
    var staffList = [];
    var advisorList = [];
    for (var i = 1; i < vals.length; i++) {
      var k = String(vals[i][0] || '').trim();
      if (wanted.indexOf(k) !== -1) {
        var parsed = parseAdminEmailList_(vals[i][1]);
        staffList = staffList.concat(parsed);
        if (k === 'ADVISOR_EMAIL') advisorList = advisorList.concat(parsed);
      }
    }
    if (!staffList.length) return null;
    var result = { staffEmails: staffList, advisorEmails: advisorList };
    try { CacheService.getScriptCache().put(cacheKey, JSON.stringify(result), 1800); } catch (e) {}
    return result;
  } catch (e) {
    return null;
  }
}

/* The addresses TA Allocation treats as staff (its GPC_EMAIL, ADVISOR_EMAIL and ADMIN_EMAILS settings),
   read from its Settings sheet and kept in ScriptCache. Returns null when they cannot be read. */
function syncedTaStaffEmailsSafe_() {
  var res = syncedTaSettingsEmailsSafe_();
  return (res && Array.isArray(res.staffEmails) && res.staffEmails.length) ? res.staffEmails : null;
}

/* Wave AQ4: the banner links this person cannot use. The answer is kept for five minutes, because
   working it out for someone who is not the coordinator reads the Students and Reviews sheets. */
function gprHiddenLinkIds_(email) {
  if (!email) return [];
  var cacheKey = 'gpr_hidden_links_v1_' + email;
  try {
    var cached = CacheService.getScriptCache().get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}
  var hidden = [];
  if (!isAdmin_(email) && !isGpc_(email)) {
    hidden.push('roster');
    hidden.push('gpa-todos');
  }
  if (!canOpenReleasePage_(email)) hidden.push('release');
  if (!canOpenProgramPage_(email)) hidden.push('program');
  var taStaff = syncedTaStaffEmailsSafe_();
  if (taStaff && taStaff.indexOf(email) === -1) {
    hidden = hidden.concat(['launch', 'workbench', 'curation', 'student-profile']);
  }
  try { CacheService.getScriptCache().put(cacheKey, JSON.stringify(hidden), 300); } catch (e) {}
  return hidden;
}

function gprStatusDatesCacheKey_(todayIso) {
  return 'gpr_strip_dates_v1_' + todayIso;
}

/* Called when the coordinator saves or resets course feedback dates, so the strip shows the new date at once. */
function gprClearStatusDatesCache_() {
  try {
    if (typeof clearCfScheduleOverridesCache_ === 'function') clearCfScheduleOverridesCache_();
  } catch (e) {}
  try {
    var cache = CacheService.getScriptCache();
    var k = gprStatusDatesCacheKey_(uwShellTodayIso_());
    if (cache && typeof cache.remove === 'function') cache.remove(k);
    else if (cache && typeof cache.put === 'function') cache.put(k, '', 1);
  } catch (e) {}
}

/* Wave AQ2: the dates behind the status strip: when course feedback opens and is due, and the dates
   someone must act by (course feedback due for this quarter and the next; the annual review due dates).
   Kept for five minutes so a page does not re-read the schedule sheet. Dates are kept, not wording,
   because "in 3 days" changes at midnight. */
function gprStatusDates_(todayIso) {
  var cacheKey = gprStatusDatesCacheKey_(todayIso);
  try {
    var cached = CacheService.getScriptCache().get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (e) {}
  var dates = { feedbackOpens: '', feedbackDue: '', feedbackRelease: '', activeQuarterLabel: '', deadlines: [] };
  var offsets = C_().CF_RELEASE_OFFSET_DAYS;
  var overrides = cfScheduleOverrides_();
  var quarterCodes = Object.keys(QUARTER_CALENDAR_).sort(function (a, b) {
    return QUARTER_CALENDAR_[a][0] < QUARTER_CALENDAR_[b][0] ? -1 : 1;
  });
  var activeQuarter = courseFeedbackQuarterForDate_(todayIso, offsets, overrides);
  var activeIndex = quarterCodes.indexOf(activeQuarter);
  if (activeIndex !== -1) {
    var activeWindow = courseFeedbackWindow_(activeQuarter, offsets, overrides);
    dates.feedbackOpens = activeWindow.opens;
    dates.feedbackDue = activeWindow.due;
    dates.feedbackRelease = activeWindow.release || '';
    dates.activeQuarterLabel = quarterLabel_(activeQuarter);
    dates.deadlines.push({ label: 'Course feedback due (' + quarterLabel_(activeQuarter) + ')', dateIso: activeWindow.due });
    var nextQuarter = quarterCodes[activeIndex + 1];
    if (nextQuarter) {
      var nextWindow = courseFeedbackWindow_(nextQuarter, offsets, overrides);
      dates.deadlines.push({ label: 'Course feedback due (' + quarterLabel_(nextQuarter) + ')', dateIso: nextWindow.due });
    }
  }
  var thisYear = Number(todayIso.slice(0, 4));
  [thisYear, thisYear + 1].forEach(function (year) {
    var annual;
    try { annual = annualCycleDates_(year); } catch (err) { return; }
    dates.deadlines.push({ label: 'Annual review: student reports due', dateIso: annual.studentDue });
    dates.deadlines.push({ label: 'Annual review: advisor reviews due', dateIso: annual.advisorDue });
    dates.deadlines.push({ label: 'Annual review: letters due', dateIso: annual.lettersRelease });
  });
  try { CacheService.getScriptCache().put(cacheKey, JSON.stringify(dates), 300); } catch (e) {}
  return dates;
}

/* Wave AQ2: the facts for the status strip on a Graduate Review page. If the dates cannot be worked
   out, the strip shows the quarter and week alone, so the banner is always drawn. */
function gprStatusStripModel_() {
  var todayIso = uwShellTodayIso_();
  var calendar = typeof QUARTER_CALENDAR_ !== 'undefined' ? QUARTER_CALENDAR_ : {};
  var status = { quarterText: uwShellQuarterWeek_(calendar, todayIso).text };
  try {
    var dates = gprStatusDates_(todayIso);
    var feedbackIsOpen = !!dates.feedbackOpens && dates.feedbackOpens <= todayIso && todayIso <= dates.feedbackDue;
    status.flags = feedbackIsOpen ? ['Course feedback open'] : [];
    status.deadlineText = uwShellNearestDeadlineText_(dates.deadlines, todayIso);
  } catch (err) {}
  return status;
}

/* === UW SHARED SHELL: START ===
   The top banner and the status labels. This block is identical in TA Allocation (WebApp.gs)
   and Graduate Review (WebApp.gs). The Wave AQ tests in both apps fail if the two copies differ,
   so change both together. */

/** Escapes text for use inside HTML. */
function uwShellEsc_(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The three labelled link groups of the top banner, in display order. */
function uwShellGroups_(taBase, gprBase, cycleParam) {
  var yearPart = cycleParam || '';
  return [
    {
      label: 'TA Allocation',
      links: [
        { id: 'launch', app: 'ta', label: 'MyAnthGrad', href: taBase + '?view=launch' + yearPart, tip: 'Annual and quarterly task list for the coordinator' },
        { id: 'workbench', app: 'ta', label: 'Workbench', href: taBase + '?view=workbench' + yearPart, tip: 'Review TA applications, edit assignments and send offers' },
        { id: 'curation', app: 'ta', label: 'ASE Editor', href: taBase + '?view=curation' + yearPart, tip: 'ASE Document Editor: approve faculty course updates and publish the ASE Document' }
      ]
    },
    {
      label: 'Students & Advising',
      links: [
        { id: 'student-profile', app: 'ta', label: 'Students', href: taBase + '?view=student-profile', tip: 'Find a graduate student and open their record' },
        { id: 'gpa-todos', app: 'gr', label: 'Advising To-Dos', href: gprBase + '?view=gpa-todos', tip: 'Advising meeting notes and to-do items across all students' }
      ]
    },
    {
      label: 'Graduate Review',
      links: [
        { id: 'roster', app: 'gr', label: 'Roster', href: gprBase + '?view=roster', tip: 'Course feedback: import the quarter roster and send invitations' },
        { id: 'release', app: 'gr', label: 'Release', href: gprBase + '?view=release', tip: 'Course feedback: check comments and release them' },
        { id: 'program', app: 'gr', label: 'Annual Review', href: gprBase + '?view=program', tip: 'PhD Annual Review: program stage, final ratings and letters' }
      ]
    }
  ];
}

/** Styles for the top banner. They travel with the banner so both apps draw it the same way. */
function uwShellBarCss_() {
  return '' +
    '.uw-suite-bar{background:#331F5C;color:#E8E3D3;font:12px/1.4 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;border-bottom:1px solid rgba(255,255,255,.14)}' +
    /* Full width with a fixed left padding: the first link starts at the same place on every page,
       whatever the page's own content width and whether or not the page has a scrollbar. */
    '.uw-suite-inner{box-sizing:border-box;width:100%;max-width:none;margin:0;padding:6px 20px;display:flex;align-items:flex-end;justify-content:space-between;gap:8px 18px;flex-wrap:wrap}' +
    '.uw-suite-groups{display:flex;align-items:flex-end;gap:6px 22px;flex-wrap:wrap}' +
    '.uw-suite-group{display:flex;flex-direction:column;gap:1px}' +
    '.uw-suite-group-label{font-size:9.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#B7A57A;padding-left:9px;white-space:nowrap}' +
    '.uw-suite-links{display:flex;align-items:center;gap:2px;flex-wrap:wrap}' +
    '.uw-suite-links a{color:#E8E3D3;text-decoration:none;padding:4px 9px;border-radius:3px;font-weight:600;border-bottom:2px solid transparent;white-space:nowrap}' +
    '.uw-suite-links a:hover,.uw-suite-links a:focus{background:rgba(255,255,255,.12);color:#fff}' +
    '.uw-suite-links a.is-active{color:#fff;border-bottom-color:#B7A57A;background:rgba(255,255,255,.1)}' +
    '.uw-suite-right{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-bottom:2px}' +
    '.uw-adv-toggle{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.28);border-radius:3px;padding:3px 9px;font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit;margin:0}' +
    '.uw-adv-toggle:hover{background:rgba(255,255,255,.22)}' +
    '.uw-adv-toggle[aria-pressed="true"]{background:#85754D;border-color:#B7A57A;color:#fff}' +
    '.uw-adv-dot{width:7px;height:7px;border-radius:2px;background:rgba(255,255,255,.45);display:inline-block}' +
    '.uw-adv-toggle[aria-pressed="true"] .uw-adv-dot{background:#FFF8EB}' +
    '.uw-acct-chip{display:inline-flex;align-items:center;gap:8px;color:#E8E3D3;font-size:11.5px;border:1px solid rgba(255,255,255,.22);border-radius:3px;padding:3px 9px}' +
    '.uw-acct-chip strong{color:#fff;font-weight:600}' +
    '.uw-acct-chip a{color:#fff;text-decoration:underline}' +
    '.uw-status-strip{background:#F5F2F9;color:#331F5C;border-bottom:1px solid #DCD8E6;font:12px/1.4 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}' +
    '.uw-status-inner{box-sizing:border-box;width:100%;margin:0;padding:4px 20px 4px 29px;display:flex;align-items:center;gap:4px 24px;flex-wrap:wrap}' +
    '.uw-status-item strong{font-weight:600}' +
    '.uw-status-flag{display:inline-block;background:#FFF8EB;border:1px solid #E6D3A3;color:#7C5200;border-radius:3px;padding:0 6px;font-weight:600;margin-left:6px}' +
    '.uw-page-hdr{background:#4B2E83;color:#fff;padding:8px 20px;border-bottom:3px solid #85754D;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}' +
    '.uw-page-hdr-inner{box-sizing:border-box;width:100%;max-width:none;margin:0;display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;min-height:32px}' +
    '.uw-page-hdr-left{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;min-width:0}' +
    '.uw-page-hdr h1{margin:0;font-size:18px;font-weight:700;line-height:1.25;color:#fff;display:inline-flex;align-items:center;gap:8px;white-space:nowrap}' +
    '.uw-page-hdr-pill{display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:3px;font-size:12px;font-weight:600;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.3);color:#fff;white-space:nowrap}' +
    '.uw-page-hdr-sub{font-size:12px;line-height:1.35;color:#E8E3D3;margin:0}' +
    '.uw-page-hdr-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
    '.uw-page-hdr-btn,a.uw-page-hdr-btn,button.uw-page-hdr-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;padding:0 11px;margin:0;font-size:12px;font-weight:600;line-height:1;font-family:inherit;color:#fff;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.34);border-radius:4px;text-decoration:none;cursor:pointer;white-space:nowrap}' +
    '.uw-page-hdr-btn:hover:not(:disabled),a.uw-page-hdr-btn:hover,button.uw-page-hdr-btn:hover:not(:disabled){background:rgba(255,255,255,.24);border-color:rgba(255,255,255,.55);color:#fff}' +
    '.uw-page-hdr-btn.is-primary{background:#fff;color:#331F5C;border-color:#B7A57A}' +
    '.uw-page-hdr-btn.is-primary:hover:not(:disabled){background:#F5F2F9;color:#331F5C}' +
    '.uw-page-hdr-btn.is-warn{background:#FFF8EB;color:#7C5200;border-color:#E6D3A3;font-weight:700}' +
    '.uw-page-hdr .cycle-switcher,.uw-page-hdr .cycle-switcher-bar{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;margin:0;padding:0;background:transparent;border:none}' +
    '.uw-page-hdr .cycle-switcher-lbl{font-size:12px;font-weight:600;color:#E8E3D3;text-transform:none;letter-spacing:0}' +
    '.uw-page-hdr .cycle-switcher-btns{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}' +
    '.uw-page-hdr .cycle-btn,.uw-page-hdr .year-btn{box-sizing:border-box;display:inline-flex;align-items:center;height:28px;padding:0 10px;margin:0;font-size:12px;font-weight:600;line-height:1;border-radius:4px;background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.3);cursor:pointer;white-space:nowrap}' +
    '.uw-page-hdr .cycle-btn:hover,.uw-page-hdr .year-btn:hover{background:rgba(255,255,255,.22);border-color:rgba(255,255,255,.55)}' +
    '.uw-page-hdr .cycle-btn.active,.uw-page-hdr .year-btn.active{background:#fff;color:#331F5C;border-color:#B7A57A;font-weight:700}' +
    '.uw-page-hdr select{box-sizing:border-box;height:28px;padding:0 8px;font-size:12px;line-height:1;background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.3);border-radius:4px;width:auto}' +
    '.uw-page-hdr select option{background:#fff;color:#1F2933}' +
    '.uw-page-hdr-status{font-size:12px;color:#F3EFE4;font-weight:600}' +
    '.uw-page-hdr-status.bad{color:#FECACA}' +
    '.uw-page-hdr-status.ok{color:#D1FAE5}' +
    '@media(max-width:720px){.uw-suite-inner{padding:6px 12px}.uw-status-inner{padding:4px 12px}.uw-page-hdr{padding:8px 12px}}' +
    '@media print{.uw-suite-bar,.uw-status-strip,#uwStaffBack{display:none !important}}';
}

/**
 * The top banner: three labelled link groups, the Advanced switch and one account chip.
 * model: { thisApp ('ta' or 'gr'), taBase, gprBase, cycleParam, activeView, viewerEmail, pageUrl,
 *          advancedOn, hiddenLinkIds, status (see uwShellStatusStripHtml_) }
 * A link in hiddenLinkIds is left out, and a group with no links left is left out too.
 * A link to the other app carries adv=1 or adv=0, so the Advanced view follows the person across.
 */
function uwShellBarHtml_(model) {
  var groups = uwShellGroups_(model.taBase || '', model.gprBase || '', model.cycleParam || '');
  var hiddenLinkIds = model.hiddenLinkIds || [];
  var advancedOn = model.advancedOn === true;
  var advancedFlag = '&adv=' + (advancedOn ? '1' : '0');
  var groupsHtml = groups.map(function (group) {
    var shownLinks = group.links.filter(function (link) {
      return hiddenLinkIds.indexOf(link.id) === -1;
    });
    if (!shownLinks.length) return '';
    var linksHtml = shownLinks.map(function (link) {
      var activeAttrs = link.id === model.activeView ? ' class="is-active" aria-current="page"' : '';
      var goesToOtherApp = !!model.thisApp && link.app !== model.thisApp;
      var href = link.href + (goesToOtherApp ? advancedFlag : '');
      var otherAppAttr = goesToOtherApp ? ' data-other-app="1"' : '';
      return '<a href="' + uwShellEsc_(href) + '" target="_top"' + activeAttrs + otherAppAttr + ' data-tip="' + uwShellEsc_(link.tip) + '">' + uwShellEsc_(link.label) + '</a>';
    }).join('');
    return '<div class="uw-suite-group">' +
      '<span class="uw-suite-group-label">' + uwShellEsc_(group.label) + '</span>' +
      '<div class="uw-suite-links">' + linksHtml + '</div>' +
    '</div>';
  }).join('');

  var switchUrl = 'https://accounts.google.com/AccountChooser';
  if (model.pageUrl) switchUrl += '?continue=' + encodeURIComponent(model.pageUrl);
  var whoHtml = model.viewerEmail ? '<strong>' + uwShellEsc_(model.viewerEmail) + '</strong>' : '<span>Not signed in</span>';
  var accountHtml = '<span class="uw-acct-chip" id="uwAccountChip">' + whoHtml +
    '<a href="' + uwShellEsc_(switchUrl) + '" target="_top" rel="noopener" data-tip="Choose a different Google account, then come back to this page">Switch account</a>' +
    '<a href="https://accounts.google.com/Logout" target="_top" rel="noopener" data-tip="Sign out of Google in this browser">Sign out</a>' +
  '</span>';

  var advancedHtml = model.hideAdvancedToggle ? '' : (
    '<button type="button" id="uwAdvancedToggle" class="uw-adv-toggle" aria-pressed="' + (advancedOn ? 'true' : 'false') + '" onclick="uwShellToggleAdvanced()"' +
    ' data-tip="Routine shows what day-to-day work needs. Advanced adds setup tools, overrides and diagnostics. Your choice is remembered.">' +
    '<span class="uw-adv-dot" aria-hidden="true"></span><span class="uw-adv-lbl">' + (advancedOn ? 'Advanced: On' : 'Advanced') + '</span></button>'
  );

  return '<style id="uwSuiteBarStyle">' + uwShellBarCss_() + '</style>' +
    '<script id="uwSuiteBarScript">' + uwShellBarScript_(advancedOn) + '</script>' +
    '<div class="uw-suite-bar" role="navigation" aria-label="UW Anthropology graduate program pages">' +
      '<div class="uw-suite-inner">' +
        '<div class="uw-suite-groups">' + groupsHtml + '</div>' +
        '<div class="uw-suite-right">' + advancedHtml + accountHtml + '</div>' +
      '</div>' +
    '</div>' +
    uwShellStatusStripHtml_(model.status);
}

/** Today's date in Seattle, as yyyy-mm-dd. */
function uwShellTodayIso_() {
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    try {
      return Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
    } catch (err) {}
  }
  return new Date().toISOString().slice(0, 10);
}

/** Whole days from one yyyy-mm-dd date to another. */
function uwShellDaysBetween_(fromIso, toIso) {
  var fromMs = Date.parse(String(fromIso).slice(0, 10) + 'T00:00:00Z');
  var toMs = Date.parse(String(toIso).slice(0, 10) + 'T00:00:00Z');
  return Math.round((toMs - fromMs) / 86400000);
}

/**
 * Where a date falls in the UW calendar, in words.
 * calendar: { AUT2026: [first day of classes, last day of classes, last day of finals], ... }
 * Week 1 is the calendar week (from Monday) that holds the first day of classes, as on Launch.
 * Returns { quarterCode, text }, for example "Autumn 2026 · week 10 of 11".
 */
function uwShellQuarterWeek_(calendar, todayIso) {
  var names = { WIN: 'Winter', SPR: 'Spring', SUM: 'Summer', AUT: 'Autumn' };
  var today = String(todayIso || '').slice(0, 10);
  var table = calendar || {};
  var codes = Object.keys(table).filter(function (code) {
    return /^(WIN|SPR|SUM|AUT)\d{4}$/.test(code) && table[code] && table[code].length >= 3;
  }).sort(function (a, b) {
    return table[a][0] < table[b][0] ? -1 : (table[a][0] > table[b][0] ? 1 : 0);
  });
  if (!today || !codes.length) return { quarterCode: '', text: '' };
  for (var i = 0; i < codes.length; i++) {
    var code = codes[i];
    var firstDay = table[code][0];
    var lastClassDay = table[code][1];
    var lastFinalsDay = table[code][2];
    var label = names[code.slice(0, 3)] + ' ' + code.slice(3);
    if (today < firstDay) return { quarterCode: '', text: 'Break before ' + label };
    if (today > lastFinalsDay) continue;
    if (today > lastClassDay) return { quarterCode: code, text: label + ' \u00b7 finals week' };
    var firstDayOfWeek = new Date(firstDay + 'T00:00:00Z').getUTCDay();
    var daysSinceMonday = (firstDayOfWeek + 6) % 7;
    var weekNumber = Math.floor((uwShellDaysBetween_(firstDay, today) + daysSinceMonday) / 7) + 1;
    var totalWeeks = Math.floor((uwShellDaysBetween_(firstDay, lastClassDay) + daysSinceMonday) / 7) + 1;
    return { quarterCode: code, text: label + ' \u00b7 week ' + weekNumber + ' of ' + totalWeeks };
  }
  return { quarterCode: '', text: '' };
}

/**
 * The nearest deadline that has not passed, in words.
 * deadlines: [{ label, dateIso }]. Returns '' when there is none.
 * For example "TA applications close · 15 January 2027 (in 12 days)".
 */
function uwShellNearestDeadlineText_(deadlines, todayIso) {
  var today = String(todayIso || '').slice(0, 10);
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var upcoming = (deadlines || []).filter(function (deadline) {
    return deadline && deadline.label && /^\d{4}-\d{2}-\d{2}/.test(String(deadline.dateIso || '')) && String(deadline.dateIso).slice(0, 10) >= today;
  }).sort(function (a, b) {
    return String(a.dateIso) < String(b.dateIso) ? -1 : (String(a.dateIso) > String(b.dateIso) ? 1 : 0);
  });
  if (!today || !upcoming.length) return '';
  var nearest = upcoming[0];
  var dateIso = String(nearest.dateIso).slice(0, 10);
  var daysLeft = uwShellDaysBetween_(today, dateIso);
  var daysText = daysLeft === 0 ? 'today' : (daysLeft === 1 ? 'tomorrow' : 'in ' + daysLeft + ' days');
  var dateText = Number(dateIso.slice(8, 10)) + ' ' + months[Number(dateIso.slice(5, 7)) - 1] + ' ' + dateIso.slice(0, 4);
  return nearest.label + ' \u00b7 ' + dateText + ' (' + daysText + ')';
}

/**
 * The status strip under the banner. Every part is optional, and nothing is drawn when all are empty.
 * status: { quarterText, flags: [text], yearText, modeText, modeIsSafe, deadlineText }
 */
function uwShellStatusStripHtml_(status) {
  var parts = status || {};
  var items = [];
  var flagsHtml = (parts.flags || []).filter(Boolean).map(function (flag) {
    return '<span class="uw-status-flag">' + uwShellEsc_(flag) + '</span>';
  }).join('');
  if (parts.quarterText || flagsHtml) {
    items.push('<span class="uw-status-item" id="uwStatusQuarter"><strong>' + uwShellEsc_(parts.quarterText || '') + '</strong>' + flagsHtml + '</span>');
  }
  if (parts.yearText) {
    var modeHtml = '';
    if (parts.modeText) {
      modeHtml = parts.modeIsSafe
        ? '<span class="uw-status-flag">' + uwShellEsc_(parts.modeText) + '</span>'
        : ' \u00b7 ' + uwShellEsc_(parts.modeText);
    }
    items.push('<span class="uw-status-item" id="uwStatusYear">' + uwShellEsc_(parts.yearText) + modeHtml + '</span>');
  }
  if (parts.deadlineText) {
    items.push('<span class="uw-status-item" id="uwStatusDeadline">Next deadline: <strong>' + uwShellEsc_(parts.deadlineText) + '</strong></span>');
  }
  if (!items.length) return '';
  return '<div class="uw-status-strip" role="status" aria-label="Where we are in the year">' +
    '<div class="uw-status-inner">' + items.join('') + '</div>' +
  '</div>';
}

/**
 * Browser code that travels with the banner. It hands the remembered Advanced choice to the page
 * (the page's own start-up code reads it from sessionStorage), and when the switch is clicked it
 * changes the view, updates the links to the other app, and asks the server to remember the choice.
 * uwShellReplaceStatusStrip(html) swaps in a fresh status strip, for a page that changes academic
 * year without reloading. Anything that is not text is ignored, so a failed refresh keeps the strip.
 */
function uwShellBarScript_(advancedOn) {
  return '(function(){' +
    'try{sessionStorage.setItem("uw_anthro_advanced_mode",' + (advancedOn ? '"1"' : '"0"') + ');}catch(e){}' +
    'window.uwShellToggleAdvanced=function(){' +
      'var on=!document.body.classList.contains("uw-advanced-on");' +
      'if(window.uwSetAdvancedMode)window.uwSetAdvancedMode(on);' +
      'var links=document.querySelectorAll(".uw-suite-links a[data-other-app]");' +
      'for(var i=0;i<links.length;i++){' +
        'links[i].setAttribute("href",links[i].getAttribute("href").replace(/([?&]adv=)[01]/,"$1"+(on?"1":"0")));' +
      '}' +
      'try{' +
        'google.script.run.withFailureHandler(function(){' +
          'if(window.uwToast)window.uwToast("The Advanced view is "+(on?"on":"off")+" for now, but the choice could not be saved for next time.",{type:"warn"});' +
        '}).uwSaveAdvancedPreference(on);' +
      '}catch(e){}' +
    '};' +
    'window.uwYearName=function(yearId){' +
      'var text=String(yearId||"");' +
      'if(/-DRYRUN$/i.test(text))return text.replace(/-DRYRUN$/i,"")+" (test)";' +
      'return text;' +
    '};' +
    'window.uwAdvNote=function(text){' +
      'return document.body.classList.contains("uw-advanced-on")?(" "+text):"";' +
    '};' +
    'window.uwShellReplaceStatusStrip=function(html){' +
      'if(typeof html!=="string")return;' +
      'var old=document.querySelector(".uw-status-strip");' +
      'var holder=document.createElement("div");' +
      'holder.innerHTML=html;' +
      'var fresh=holder.firstElementChild;' +
      'var bar=document.querySelector(".uw-suite-bar");' +
      'if(old&&fresh){old.parentNode.replaceChild(fresh,old);}' +
      'else if(old){old.parentNode.removeChild(old);}' +
      'else if(fresh&&bar&&bar.parentNode){bar.parentNode.insertBefore(fresh,bar.nextSibling);}' +
    '};' +
    'window.uwShellSyncCycleLinks=function(cycleId){' +
      'var cid=String(cycleId||"").trim();if(!cid)return;' +
      'var enc=encodeURIComponent(cid);' +
      'var links=document.querySelectorAll(".uw-suite-links a[href]");' +
      'for(var i=0;i<links.length;i++){' +
        'var href=links[i].getAttribute("href")||"";' +
        'if(/[?&]cycle=/.test(href)){links[i].setAttribute("href",href.replace(/([?&]cycle=)[^&#]*/,"$1"+enc));}' +
      '}' +
    '};' +
  '})();';
}

/** The name under which one person's Advanced choice is stored. */
function uwShellAdvancedKey_(email) {
  return 'UW_ADVANCED_' + String(email || '').trim().toLowerCase();
}

/** True when this person last left the Advanced view on. */
function uwShellReadAdvanced_(email) {
  if (!email) return false;
  try {
    return PropertiesService.getScriptProperties().getProperty(uwShellAdvancedKey_(email)) === '1';
  } catch (err) {
    return false;
  }
}

/** Stores this person's Advanced choice. The apps run as their owner, so the address is the key. */
function uwShellWriteAdvanced_(email, on) {
  if (!email) return false;
  var store = PropertiesService.getScriptProperties();
  var key = uwShellAdvancedKey_(email);
  if (on === true) {
    store.setProperty(key, '1');
  } else {
    store.deleteProperty(key);
  }
  return on === true;
}

/**
 * Applies adv=1 or adv=0 from a link that came from the other app. Only staff can set it.
 * Returns the Advanced choice now in force for this person.
 */
function uwShellAdvancedFromLink_(email, linkValue, isStaff) {
  var value = String(linkValue == null ? '' : linkValue).trim();
  var stored = uwShellReadAdvanced_(email);
  if (!isStaff || (value !== '1' && value !== '0')) return stored;
  var wanted = value === '1';
  if (wanted !== stored) uwShellWriteAdvanced_(email, wanted);
  return wanted;
}

/**
 * A whole page that says "this page is not available to your role": which account is signed in,
 * who can use the page, who to contact, and buttons to switch account or go somewhere useful.
 * model: { appName, pageName, viewerEmail, allowedRoles, contacts: [{ role, email }], pageUrl, homeUrl, homeLabel }
 */
function uwShellRoleGateHtml_(model) {
  var switchUrl = 'https://accounts.google.com/AccountChooser';
  if (model.pageUrl) switchUrl += '?continue=' + encodeURIComponent(model.pageUrl);
  var contactsHtml = (model.contacts || []).filter(function (contact) {
    return contact && contact.email;
  }).map(function (contact) {
    return '<li>' + uwShellEsc_(contact.role) + ': <a href="mailto:' + uwShellEsc_(contact.email) + '">' + uwShellEsc_(contact.email) + '</a></li>';
  }).join('');
  var whoHtml = model.viewerEmail
    ? 'You are signed in as <strong>' + uwShellEsc_(model.viewerEmail) + '</strong>.'
    : 'You are not signed in with a UW account.';
  var homeHtml = model.homeUrl
    ? '<a class="btn sec" href="' + uwShellEsc_(model.homeUrl) + '" target="_top">' + uwShellEsc_(model.homeLabel || 'Go to my page') + '</a>'
    : '';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#F8F8FA;color:#1F2933;line-height:1.5}' +
    'header{background:#4B2E83;color:#fff;padding:16px 24px;border-bottom:4px solid #85754D}' +
    'header .ey{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#E8E3D3;margin-bottom:2px}' +
    'header h1{margin:0;font-size:19px;font-weight:700}' +
    'main{max-width:620px;margin:36px auto;padding:0 16px}' +
    '.box{background:#fff;border:1px solid #D9D4E3;border-left:5px solid #4B2E83;border-radius:6px;padding:20px 24px}' +
    '.box h2{margin:0 0 10px;font-size:18px;color:#331F5C}' +
    '.box ul{margin:6px 0 0;padding-left:20px}' +
    '.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}' +
    'a.btn{display:inline-flex;align-items:center;padding:8px 14px;border-radius:4px;font-size:13.5px;font-weight:600;text-decoration:none;border:1px solid #4B2E83;background:#4B2E83;color:#fff}' +
    'a.btn.sec{background:#fff;color:#4B2E83}</style></head><body>' +
    '<header><div class="ey">UW Anthropology &middot; ' + uwShellEsc_(model.appName) + '</div><h1>' + uwShellEsc_(model.pageName) + '</h1></header>' +
    '<main><div class="box" id="uwRoleGate">' +
      '<h2>This page is not available to your role</h2>' +
      '<p>' + whoHtml + ' ' + uwShellEsc_(model.pageName) + ' is for ' + uwShellEsc_(model.allowedRoles) + '.</p>' +
      (contactsHtml ? '<p style="margin-bottom:0">If you think you should have access, or you used a different UW account, contact:</p><ul>' + contactsHtml + '</ul>' : '') +
      '<div class="actions">' +
        '<a class="btn" href="' + uwShellEsc_(switchUrl) + '" target="_top" rel="noopener">Switch account</a>' +
        homeHtml +
        '<a class="btn sec" href="https://accounts.google.com/Logout" target="_top" rel="noopener">Sign out</a>' +
      '</div>' +
    '</div></main></body></html>';
}

/** A slim strip for a participant page, shown only to staff: one link back to their own hub. */
function uwShellStaffBackHtml_(hubUrl, hubLabel) {
  if (!hubUrl) return '';
  return '<div id="uwStaffBack" style="background:#331F5C;color:#E8E3D3;font:12px/1.4 system-ui,-apple-system,BlinkMacSystemFont,&quot;Segoe UI&quot;,Roboto,sans-serif;padding:6px 20px">' +
    'You are signed in as staff. This is the page a student, TA or instructor sees. ' +
    '<a href="' + uwShellEsc_(hubUrl) + '" target="_top" style="color:#fff;font-weight:600;text-decoration:underline">&larr; Back to ' + uwShellEsc_(hubLabel) + '</a>' +
  '</div>';
}

/**
 * The words for an academic year id. A test year (an id ending in -DRYRUN) reads "2027-28 (test)".
 * The browser copy is window.uwYearName in uwShellBarScript_.
 */
function uwShellYearName_(yearId) {
  const text = String(yearId || '');
  if (/-DRYRUN$/i.test(text)) return text.replace(/-DRYRUN$/i, '') + ' (test)';
  return text;
}

/** One plain label for each status code, used by every page in both apps. */
function uwShellStatusLabels_() {
  return {
    NOT_STARTED: 'Not started',
    PROPOSED: 'Proposed (draft)',
    READY_TO_NOTIFY: 'Ready to send notice',
    OFFER_SENT: 'Offer sent — awaiting TA',
    CHANGE_PENDING: 'Change pending',
    CHANGE_SENT: 'Updated notice sent',
    ACCEPTED: 'Accepted by TA',
    DECLINED: 'Declined',
    ACTIVE: 'Active',
    COMPLETED: 'Completed',
    NOT_SENT: 'Not submitted yet',
    SENT: 'Invited',
    DRAFT: 'Draft saved',
    SUBMITTED: 'Submitted',
    TA_REVIEW_PENDING: 'Awaiting TA countersign',
    INSTRUCTOR_DRAFT: 'Instructor draft',
    NEEDS_REVIEW: 'Needs coordinator verification',
    AUTO_PARSED: 'Auto-parsed — verify',
    VERIFIED: 'Verified',
    GPC_VERIFIED: 'Verified by coordinator',
    INVITED: 'Invited',
    REVIEWED: 'Reviewed',
    INSTRUCTOR_PENDING: 'Awaiting instructor',
    AWAITING_TA_ACCEPT: 'Awaiting TA confirmation',
    REJECTED: 'Rejected',
    EXEMPT: 'Exempt',
    APPROVED: 'Approved',
    CONFIRMED: 'Confirmed',
    SUPERSEDED: 'Superseded',
    PROF_EVAL_PENDING: 'Awaiting instructor evaluation',
    TA_RESPONSE_PENDING: 'Awaiting TA response',
    PROF_SIGN_PENDING: 'Awaiting instructor sign-off',
    CHECKED: 'Passed check',
    RETURNED: 'Returned for revision',
    REVISED: 'Revised — re-check',
    RELEASED: 'Released',
    STUDENT_ONLY: 'Student only (unrevised)',
    RESOLVED: 'Resolved',
    REVISED_AFTER_RELEASE: 'Revised after release',
    NO_CONTACT: 'Not enough contact',
    CLOSED: 'Closed',
    STUDENT_PENDING: 'Awaiting student',
    ADVISOR_PENDING: 'Awaiting advisor',
    PROGRAM_PENDING: 'Ready for program decision',
    STUDENT_ACK_PENDING: 'Awaiting student sign-off',
    PDF_GENERATING: 'Generating PDF',
    ESCALATED: 'Overdue / escalated',
    ON_LEAVE: 'On leave',
    ACTIVE_UW: 'Has a UW NetID',
    PENDING_NETID: 'Waiting for a UW NetID',
    PENDING: 'Pending',
    ANNUAL: 'Annual Review',
    INTERIM: 'Check-In',
    PHD: 'PhD',
    MA: 'MA'
  };
}

/** Browser code for uwHumanStatus(code), built from the one label map above. */
function uwShellHumanStatusJs_() {
  return 'function uwHumanStatus(code){' +
    'var map=' + JSON.stringify(uwShellStatusLabels_()) + ';' +
    'var k=String(code||"").trim().toUpperCase();' +
    'return map[k]||String(code||"");' +
  '}' +
  'window.uwHumanStatus=uwHumanStatus;';
}

/**
 * Wave BA: Subtle Privacy Policy + frictionless "Report an issue" footer & modal.
 * Shared byte-identically between TA Allocation and Graduate Review.
 */
function uwShellFooterCss_() {
  return '' +
    '.uw-site-footer{margin:32px auto 18px;padding:12px 18px 8px;border-top:1px solid #E5E7EB;text-align:center;font:12px/1.55 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#5F6368;display:flex;align-items:center;justify-content:center;gap:6px 10px;flex-wrap:wrap}' +
    '.uw-site-footer a,.uw-issue-link{color:#4B2E83;text-decoration:underline;background:none;border:none;padding:0;margin:0;font:inherit;font-weight:600;cursor:pointer}' +
    '.uw-site-footer a:hover,.uw-issue-link:hover{color:#331F5C}' +
    '.uw-site-footer .uw-ftr-dot{color:#B7A57A}' +
    '.uw-issue-backdrop{position:fixed;inset:0;background:rgba(31,41,51,.52);z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}' +
    '.uw-issue-backdrop[hidden]{display:none !important}' +
    '.uw-issue-dialog{background:#fff;border:1px solid #D9D4E3;border-top:4px solid #4B2E83;border-radius:8px;max-width:480px;width:100%;padding:20px 22px;box-shadow:0 14px 36px rgba(31,41,51,.22);color:#1F2933;text-align:left}' +
    '.uw-issue-dialog h3{margin:0 0 6px;font-size:16.5px;color:#331F5C}' +
    '.uw-issue-dialog .uw-issue-sub{margin:0 0 12px;font-size:13px;color:#5F6368;line-height:1.45}' +
    '.uw-issue-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}' +
    '.uw-issue-chip{padding:5px 10px;border-radius:4px;border:1px solid #D9D4E3;background:#F8F8FA;color:#1F2933;font:12.5px/1.3 inherit;font-weight:600;cursor:pointer;margin:0}' +
    '.uw-issue-chip:hover{border-color:#4B2E83;background:#F5F2F9}' +
    '.uw-issue-chip.is-picked{background:#4B2E83;border-color:#4B2E83;color:#fff}' +
    '.uw-issue-dialog label{display:block;font-size:12.5px;font-weight:600;color:#1F2933;margin:0 0 5px}' +
    '.uw-issue-dialog textarea{width:100%;box-sizing:border-box;min-height:84px;padding:8px 10px;border:1px solid #CBD5E1;border-radius:4px;font:13.5px/1.45 inherit;color:#1F2933;resize:vertical}' +
    '.uw-issue-privacy{margin:8px 0 14px;font-size:11.5px;color:#5F6368;background:#F8F8FA;border:1px solid #E5E7EB;border-radius:4px;padding:7px 9px;line-height:1.4}' +
    '.uw-issue-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}' +
    '.uw-issue-btn{padding:7px 14px;border-radius:4px;font:13px/1.2 inherit;font-weight:600;cursor:pointer;border:1px solid #CBD5E1;background:#fff;color:#1F2933;text-decoration:none;display:inline-flex;align-items:center}' +
    '.uw-issue-btn.primary{background:#4B2E83;border-color:#4B2E83;color:#fff}' +
    '.uw-issue-btn.primary:hover:not(:disabled){background:#331F5C}' +
    '.uw-issue-btn:disabled{opacity:.6;cursor:default}' +
    '.uw-issue-status{margin-top:10px;font-size:13px;line-height:1.45;padding:9px 11px;border-radius:4px;display:none}' +
    '.uw-issue-status.ok{display:block;background:#EDF6F0;border:1px solid #C2DFCE;color:#1B5E38}' +
    '.uw-issue-status.bad{display:block;background:#FFF8EB;border:1px solid #E6D3A3;color:#7C5200}' +
    '@media print{.uw-site-footer,.uw-issue-backdrop{display:none !important}}';
}

function uwShellFooterHtml_(model) {
  var m = model || {};
  var appName = String(m.appName || 'UW Anthropology').trim();
  var pageName = String(m.pageName || '').trim();
  var privacyUrl = String(m.privacyUrl || '').trim();
  var privacyLabel = String(m.privacyLabel || 'Privacy Policy').trim();
  var gpcEmail = String(m.gpcEmail || 'bmarwick@uw.edu').trim();
  var gpcName = String(m.gpcName || 'the Graduate Program Coordinator').trim();
  var cycleLabel = String(m.cycleLabel || '').trim();
  var cfgJson = JSON.stringify({
    appName: appName,
    pageName: pageName,
    gpcEmail: gpcEmail,
    gpcName: gpcName,
    cycleLabel: cycleLabel
  }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  var privacyHtml = privacyUrl
    ? '<a href="' + uwShellEsc_(privacyUrl) + '" target="_blank" rel="noopener noreferrer">' + uwShellEsc_(privacyLabel) + '</a>'
    : '<span>' + uwShellEsc_(privacyLabel) + '</span>';
  var chips = [
    "Button didn't work",
    "Page didn't load",
    'Info looks wrong',
    'Confusing wording',
    'Something else'
  ];
  var chipsHtml = chips.map(function (c, i) {
    return '<button type="button" class="uw-issue-chip' + (i === 0 ? ' is-picked' : '') + '" data-uw-issue-cat="' + uwShellEsc_(c) + '">' + uwShellEsc_(c) + '</button>';
  }).join('');
  return '<style id="uwSiteFooterStyle">' + uwShellFooterCss_() + '</style>' +
    '<footer class="uw-site-footer uw-no-print" id="uwSiteFooter" role="contentinfo">' +
      '<span>Private to UW Google Workspace &middot; No AI used</span>' +
      '<span class="uw-ftr-dot" aria-hidden="true">&middot;</span>' +
      privacyHtml +
      '<span class="uw-ftr-dot" aria-hidden="true">&middot;</span>' +
      '<button type="button" class="uw-issue-link" id="uwOpenIssueBtn">Something not working? Report an issue</button>' +
    '</footer>' +
    '<div id="uwIssueBackdrop" class="uw-issue-backdrop uw-no-print" role="dialog" aria-modal="true" aria-labelledby="uwIssueTitle" hidden>' +
      '<div class="uw-issue-dialog">' +
        '<h3 id="uwIssueTitle">Report a problem</h3>' +
        '<p class="uw-issue-sub">Tell ' + uwShellEsc_(gpcName) + ' what went wrong. Your current page will stay open and nothing you typed will be lost.</p>' +
        '<div class="uw-issue-chips" id="uwIssueChips" role="group" aria-label="Type of problem">' + chipsHtml + '</div>' +
        '<label for="uwIssueNote">What happened? <span style="font-weight:400;color:#5F6368">(optional)</span></label>' +
        '<textarea id="uwIssueNote" maxlength="1500" placeholder="Tell us briefly what you clicked or what looked wrong..."></textarea>' +
        '<div class="uw-issue-privacy">Sends a short note to the Graduate Program Coordinator (' + uwShellEsc_(gpcEmail) + ') with the page name and time. Please do not paste grades, confidential notes, or other students\' names.</div>' +
        '<div class="uw-issue-actions">' +
          '<button type="button" class="uw-issue-btn" id="uwIssueCancelBtn">Cancel</button>' +
          '<button type="button" class="uw-issue-btn primary" id="uwIssueSendBtn">Send report</button>' +
        '</div>' +
        '<div id="uwIssueStatus" class="uw-issue-status" role="status" aria-live="polite"></div>' +
      '</div>' +
    '</div>' +
    '<script id="uwSiteFooterScript">(function(){' +
      'var CFG=' + cfgJson + ';' +
      'var lastErr="";' +
      'function scrubErr(s){return String(s||"").replace(/([?&](?:token|email)=)[^&#\\s]+/gi,"$1[redacted]").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/g,"[email]").slice(0,280);}' +
      'window.addEventListener("error",function(ev){try{var m=(ev&&ev.message)||"";var ln=(ev&&ev.lineno)?(" (line "+ev.lineno+")"):"";if(m)lastErr=scrubErr(m+ln);}catch(e){}});' +
      'window.addEventListener("unhandledrejection",function(ev){try{var r=ev&&ev.reason;var m=(r&&r.message)?r.message:String(r||"");if(m)lastErr=scrubErr("Promise: "+m);}catch(e){}});' +
      'var picked="Button didn\'t work";' +
      'var prevFocus=null;' +
      'function getEl(id){return document.getElementById(id);}' +
      'function selectCat(cat){picked=String(cat||"Something else");var wrap=getEl("uwIssueChips");if(!wrap)return;Array.prototype.forEach.call(wrap.querySelectorAll(".uw-issue-chip"),function(b){b.classList.toggle("is-picked",b.getAttribute("data-uw-issue-cat")===picked);});}' +
      'function buildMailto(cat,note){var subj="[Issue Report — "+CFG.appName+"] "+cat;var body="Page: "+(CFG.pageName||document.title||"Unknown")+(CFG.cycleLabel?("\\nPeriod: "+CFG.cycleLabel):"")+"\\nCategory: "+cat+"\\n\\nWhat happened:\\n"+(note||"(no note added)")+(lastErr?("\\n\\nLast browser error: "+lastErr):"");return "mailto:"+encodeURIComponent(CFG.gpcEmail||"bmarwick@uw.edu")+"?subject="+encodeURIComponent(subj)+"&body="+encodeURIComponent(body);}' +
      'function openModal(opts){var bd=getEl("uwIssueBackdrop");if(!bd)return;prevFocus=document.activeElement;var st=getEl("uwIssueStatus");if(st){st.className="uw-issue-status";st.textContent="";}var sb=getEl("uwIssueSendBtn");if(sb){sb.disabled=false;sb.textContent="Send report";}if(opts&&opts.category)selectCat(opts.category);if(opts&&opts.note){var ta=getEl("uwIssueNote");if(ta&&!ta.value)ta.value=String(opts.note).slice(0,1500);}bd.hidden=false;var noteEl=getEl("uwIssueNote");if(noteEl)try{noteEl.focus();}catch(e){}}' +
      'function closeModal(){var bd=getEl("uwIssueBackdrop");if(!bd||bd.hidden)return;bd.hidden=true;if(prevFocus&&typeof prevFocus.focus==="function"){try{prevFocus.focus();}catch(e){}}}' +
      'window.uwOpenIssueReport=openModal;' +
      'function sendReport(){var sb=getEl("uwIssueSendBtn");var st=getEl("uwIssueStatus");var ta=getEl("uwIssueNote");var note=ta?String(ta.value||"").trim():"";var mode=(document.body&&document.body.classList.contains("uw-advanced-on"))?"Advanced":"Routine";var payload={appName:CFG.appName,pageName:CFG.pageName||document.title||"",cycleLabel:CFG.cycleLabel||"",mode:mode,category:picked,message:note,lastClientError:lastErr,userAgent:String(navigator.userAgent||"").slice(0,160)};if(sb){sb.disabled=true;sb.textContent="Sending...";}if(st){st.className="uw-issue-status";st.textContent="";}function showFallback(errMsg){if(sb){sb.disabled=false;sb.textContent="Send report";}if(st){st.className="uw-issue-status bad";st.innerHTML="";var p=document.createElement("span");p.textContent=(errMsg?errMsg+" ":"Could not send right now. ")+"You can email "+CFG.gpcName+" directly instead: ";var a=document.createElement("a");a.href=buildMailto(picked,note);a.textContent="Open email draft";a.style.cssText="color:#4B2E83;font-weight:700;text-decoration:underline";st.appendChild(p);st.appendChild(a);}}if(typeof google==="undefined"||!google.script||!google.script.run){showFallback("Not connected to the server.");return;}try{google.script.run.withSuccessHandler(function(res){if(res&&res.ok){if(ta)ta.value="";if(sb){sb.disabled=false;sb.textContent="Send another";}if(st){st.className="uw-issue-status ok";st.textContent="Thank you — your note was sent to "+(res.sentTo||CFG.gpcName)+". You can close this box and keep working.";}}else{showFallback((res&&res.error)||"");}}).withFailureHandler(function(err){showFallback((err&&err.message)||"");}).submitIssueReport(payload);}catch(e){showFallback((e&&e.message)||"");}}' +
      'document.addEventListener("click",function(ev){var t=ev.target;if(!t)return;if(t.id==="uwOpenIssueBtn"||(t.closest&&t.closest("#uwOpenIssueBtn"))){ev.preventDefault();openModal();return;}if(t.id==="uwIssueCancelBtn"||t.id==="uwIssueBackdrop"){closeModal();return;}if(t.id==="uwIssueSendBtn"){sendReport();return;}var chip=t.closest?t.closest(".uw-issue-chip"):null;if(chip&&chip.getAttribute("data-uw-issue-cat")){selectCat(chip.getAttribute("data-uw-issue-cat"));}});' +
      'document.addEventListener("keydown",function(ev){if(ev.key==="Escape"){var bd=getEl("uwIssueBackdrop");if(bd&&!bd.hidden){ev.preventDefault();closeModal();}}});' +
    '})();</script>';
}

/**
 * Wave BB Part 2: Lightweight, zero-extra-read in-app "How to do this ?" plain-English help drawer
 * for MyAnthGrad, Roster, and Release. Byte-identical across TA Allocation and Graduate Review.
 */
function uwShellHelpDrawerHtml_(focusPage) {
  var pageKey = String(focusPage || 'launch').trim().toLowerCase();
  var guides = [
    { id: 'A1', kind: 'Annual', title: 'A1 · Check advisors and committees', when: 'Once each year in early winter.', steps: ['Open MyAnthGrad and click row A1.', 'Review students marked as missing an advisor or supervisory committee.', 'Click a student name to open their record on Students.', 'Use the MyGrad links on that record to check or update official listings, or send a Policy 3.7 notice.'], done: 'Zero active students appear with an unexpected missing advisor or committee.' },
    { id: 'A2', kind: 'Annual', title: 'A2 · Set up a new academic year and update the student list', when: 'Once each year in winter before inviting faculty updates, and whenever refreshing continuing students.', steps: ['Open MyAnthGrad and pick the academic year at the top of the page.', 'Click row A2 to check key dates (faculty review, student apps, contract starts).', 'Click Update Students (MyGrad) — or open Roster and click Update Students (MyGrad) — then click the MyGrad Table Audit bookmarklet when MyGrad finishes loading.', 'Click Sync MyGrad IDs to connect direct student and transcript links.', 'Open the Funding Ledger Queue if any funding letters wait for verification.'], done: 'The student list freshness date says today and zero funding letters wait for review.' },
    { id: 'A3', kind: 'Annual', title: 'A3 · Ask faculty for course updates', when: 'Late winter before publishing the yearly ASE Document.', steps: ['Open MyAnthGrad and click row A3.', 'Click Copy Announcement to copy the ready-to-send email for faculty.', 'Paste the email into your email program and send it to department faculty.', 'After the deadline, check the response count on row A3.'], done: 'Every planned TA course has a faculty response or confirmation.' },
    { id: 'A4', kind: 'Annual', title: 'A4 · Edit and publish the ASE Document', when: 'Right after faculty finish task A3.', steps: ['Open MyAnthGrad, click row A4, and click Open ASE Document Editor.', 'Review each proposed faculty change and click Approve, Modify, or Reject.', 'Check the Curriculum Forecast panel at the top to make sure every planned TA course is listed.', 'Click Publish Official ASE Document to save the final copy and PDF.'], done: 'A green confirmation card shows the new published version number.' },
    { id: 'A5', kind: 'Annual', title: 'A5 · Collect TA applications and verify funding letters', when: 'Early spring after publishing the ASE Document.', steps: ['Make sure the new academic year is set as the live year at the top of MyAnthGrad.', 'Click row A5 and click Copy Announcement, then send it to graduate students.', 'After the deadline, unfold row A5 to review submitted applications and funding letters.', 'Run the funding letter reader and verify any flagged letters in the verification queue.'], done: 'Every submitted guaranteed funding letter is marked verified.' },
    { id: 'A6', kind: 'Annual', title: 'A6 · Rank applicants, assign TAs, and send annual offers', when: 'Spring after task A5 finishes.', steps: ['Open the Workbench Applications tab and click Assign and Rank Applicants to Courses. Check the preview, then save it.', 'Review Course Fill & Ranked Pool and Assignments.', 'Edit any course or TA row as needed and click Save (look for the green confirmation toast).', 'Click Send Annual Offers on Workbench, review each student row, and send.'], done: 'Every guaranteed-funding student has an accepted or resolved offer and all needed slots are assigned.' },
    { id: 'A7', kind: 'Annual', title: 'A7 · Run the Annual Review of graduate students', when: 'Spring quarter each year.', steps: ['Open MyAnthGrad and unfold row A7 to see every student\'s review status.', 'Click any student row (or open Annual Review in the top bar) to read advisor drafts and feedback.', 'Complete the five pre-release checks on each review card and click Save.', 'Click Release the letter to email the finalized review letter to the student and advisor.'], done: 'Every active student\'s annual review is marked Completed.' },
    { id: 'Q1', kind: 'Quarterly', title: 'Q1 · Send quarterly course notices and timesheets', when: '2 to 4 weeks before each quarter begins.', steps: ['Open MyAnthGrad and unfold row Q1 to check this quarter\'s TA assignments.', 'Open Workbench, filter to the quarter, and click Update from Time Schedule if meeting times or instructors are blank.', 'Check the ready rows and click Send Course Notices (each TA automatically receives a private weekly timesheet copy).'], done: 'Every TA for the quarter shows Accepted (or Offer Sent waiting on reply).' },
    { id: 'Q2', kind: 'Quarterly', title: 'Q2 · Complete start-of-quarter TA Job Descriptions', when: 'Right after TAs accept their quarterly course assignment, before classes start.', steps: ['Once a TA accepts in Q1, the instructor automatically receives a personal link to the 30-item Job Description form.', 'Open Workbench → Job Descriptions to see which forms are still waiting on the instructor or TA.', 'Click JD Invite on any row if an instructor or TA needs a fresh link.'], done: 'Every TA for the quarter shows Completed with a signed PDF archived.' },
    { id: 'Q3', kind: 'Quarterly', title: 'Q3 · Run the Mid-Quarter TA Check-In', when: 'Around Week 5 of Autumn, Winter, and Spring.', steps: ['Open MyAnthGrad and click row Q3.', 'Review or edit the invite wording, then click Send Mid-Quarter Check-In Invites.', 'Open Workbench → Mid-Quarter Check-Ins to read responses and follow up with any TA who requested a check-in.'], done: 'Responses are reviewed and any requested follow-ups are noted.' },
    { id: 'Q4', kind: 'Quarterly', title: 'Q4 · Collect and release instructor course feedback', when: 'Roster setup in Week 1–2; feedback collection late quarter; release after grades.', steps: ['Open Roster in the top bar and select the current quarter.', 'Click Update Students (MyGrad) once per quarter, then Get MyGrad Registrations and Get Time Schedule Sections (clicking the matching bookmarklet in each tab).', 'Click Preview (read-only check), then Import to save the course pages (nothing is emailed yet).', 'Fill any missing instructor emails, check the table under Check before launch, and click Launch course feedback.', 'After instructors submit, open Release in the top bar, check each comment (✓ Passes the check or Return to the instructor), and click Release this quarter\'s comments.'], done: 'All submitted course feedback comments for the quarter are checked and marked Released.' },
    { id: 'Q5', kind: 'Quarterly', title: 'Q5 · Run end-of-quarter TA Evaluations', when: 'Final weeks of Autumn, Winter, and Spring.', steps: ['Open MyAnthGrad and unfold row Q5 to see this quarter\'s TA evaluations.', 'Click Push Confirmed Assignments to send this quarter\'s TAs into the TA Evaluation system.', 'Check the quarter end date and stage deadlines if needed, then click Launch Pending Evaluations.', 'After instructors and TAs sign, click Sync Signed PDFs Back to attach PDFs to student records.'], done: 'All TA evaluations for the quarter show Completed with signed PDFs synced.' }
  ];
  var focusIds = pageKey === 'roster' ? ['Q4', 'A2'] : (pageKey === 'release' ? ['Q4', 'A7'] : []);
  var sorted = guides.slice().sort(function (a, b) {
    var af = focusIds.indexOf(a.id) !== -1 ? 0 : 1;
    var bf = focusIds.indexOf(b.id) !== -1 ? 0 : 1;
    if (af !== bf) return af - bf;
    return 0;
  });
  var cardsHtml = sorted.map(function (g) {
    var isFocus = focusIds.indexOf(g.id) !== -1;
    var hay = (g.id + ' ' + g.kind + ' ' + g.title + ' ' + g.when + ' ' + g.steps.join(' ') + ' ' + g.done).toLowerCase();
    return '<details class="uw-help-item' + (isFocus ? ' is-focus' : '') + '" data-uw-help-hay="' + uwShellEsc_(hay) + '"' + (isFocus ? ' open' : '') + '>' +
      '<summary>' +
        '<span class="uw-help-badge ' + (g.kind === 'Quarterly' ? 'qtr' : 'ann') + '">' + uwShellEsc_(g.kind) + '</span>' +
        '<span class="uw-help-title">' + uwShellEsc_(g.title) + '</span>' +
        (isFocus ? '<span class="uw-help-here">For this page</span>' : '') +
      '</summary>' +
      '<div class="uw-help-body">' +
        '<p class="uw-help-when"><strong>When:</strong> ' + uwShellEsc_(g.when) + '</p>' +
        '<ol class="uw-help-steps">' + g.steps.map(function (s) { return '<li>' + uwShellEsc_(s) + '</li>'; }).join('') + '</ol>' +
        '<p class="uw-help-done"><strong>You are done when:</strong> ' + uwShellEsc_(g.done) + '</p>' +
      '</div>' +
    '</details>';
  }).join('');

  return '<style id="uwHelpDrawerCss">' +
    '.uw-help-backdrop{position:fixed;inset:0;z-index:99992;background:rgba(17,24,39,.42);display:flex;justify-content:flex-end}' +
    '.uw-help-backdrop[hidden]{display:none}' +
    '.uw-help-panel{width:100%;max-width:520px;height:100%;background:#fff;box-shadow:-12px 0 32px rgba(15,23,42,.22);display:flex;flex-direction:column;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1F2933}' +
    '.uw-help-hdr{background:#4B2E83;color:#fff;padding:14px 18px;border-bottom:3px solid #85754D;display:flex;align-items:center;justify-content:space-between;gap:10px}' +
    '.uw-help-hdr h2{margin:0;font-size:17px;font-weight:700;color:#fff}' +
    '.uw-help-hdr p{margin:2px 0 0;font-size:12px;color:rgba(255,255,255,.86)}' +
    '.uw-help-close{background:rgba(255,255,255,.16);color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:4px;padding:5px 11px;font-size:12.5px;font-weight:600;cursor:pointer;margin:0}' +
    '.uw-help-close:hover{background:rgba(255,255,255,.28)}' +
    '.uw-help-tools{padding:12px 18px 10px;border-bottom:1px solid #E5E7EB;background:#F8F8FA}' +
    '.uw-help-search{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #C9C3D8;border-radius:4px;font:inherit;font-size:13.5px;background:#fff;color:#1F2933}' +
    '.uw-help-list{flex:1;overflow-y:auto;padding:12px 18px 24px}' +
    '.uw-help-item{border:1px solid #DCD8E6;border-radius:6px;background:#fff;margin-bottom:9px}' +
    '.uw-help-item.is-focus{border-left:4px solid #4B2E83;background:#FCFBFD}' +
    '.uw-help-item summary{cursor:pointer;padding:10px 12px;font-size:13.5px;font-weight:600;color:#1F2933;display:flex;align-items:center;gap:7px;flex-wrap:wrap;list-style:none}' +
    '.uw-help-item summary::-webkit-details-marker{display:none}' +
    '.uw-help-item summary::before{content:"▸";color:#4B2E83;font-size:12px;margin-right:2px}' +
    '.uw-help-item[open] summary::before{content:"▾"}' +
    '.uw-help-badge{display:inline-block;padding:1px 6px;border-radius:3px;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}' +
    '.uw-help-badge.ann{background:#F5F2F9;color:#4B2E83;border:1px solid #D4CBE4}' +
    '.uw-help-badge.qtr{background:#EDF6F0;color:#1B5E38;border:1px solid #C2DFCE}' +
    '.uw-help-here{margin-left:auto;font-size:11px;font-weight:600;color:#4B2E83;background:#F5F2F9;padding:1px 6px;border-radius:3px}' +
    '.uw-help-body{padding:2px 14px 12px 26px;font-size:13px;line-height:1.5;border-top:1px solid #F0EDF6}' +
    '.uw-help-when{margin:8px 0 6px;color:#374151}' +
    '.uw-help-steps{margin:6px 0 8px;padding-left:18px}' +
    '.uw-help-steps li{margin:4px 0}' +
    '.uw-help-done{margin:6px 0 0;color:#1B5E38;background:#F3FAF5;border-left:3px solid #1B5E38;padding:6px 9px;border-radius:3px;font-size:12.5px}' +
    '@media print{.uw-help-backdrop{display:none !important}}' +
  '</style>' +
  '<div id="uwHelpBackdrop" class="uw-help-backdrop uw-no-print" role="dialog" aria-modal="true" aria-labelledby="uwHelpTitle" hidden>' +
    '<div class="uw-help-panel">' +
      '<div class="uw-help-hdr">' +
        '<div><h2 id="uwHelpTitle">How to do this (Plain-English Guide)</h2><p>Step-by-step instructions for every annual and quarterly task.</p></div>' +
        '<button type="button" class="uw-help-close" id="uwHelpCloseBtn" aria-label="Close help guide">Close</button>' +
      '</div>' +
      '<div class="uw-help-tools">' +
        '<input type="search" id="uwHelpSearch" class="uw-help-search" placeholder="Search tasks (e.g., MyGrad, feedback, timesheet, offer, annual)..." aria-label="Search how-to guides">' +
      '</div>' +
      '<div class="uw-help-list" id="uwHelpList">' + cardsHtml + '</div>' +
    '</div>' +
  '</div>' +
  '<script id="uwHelpDrawerScript">(function(){' +
    'var prevEl=null;' +
    'function el(id){return document.getElementById(id);}' +
    'function openHelp(){var bd=el("uwHelpBackdrop");if(!bd)return;prevEl=document.activeElement;bd.hidden=false;var s=el("uwHelpSearch");if(s){s.value="";filterHelp("");try{s.focus();}catch(e){}}}' +
    'function closeHelp(){var bd=el("uwHelpBackdrop");if(!bd||bd.hidden)return;bd.hidden=true;if(prevEl&&typeof prevEl.focus==="function"){try{prevEl.focus();}catch(e){}}}' +
    'function filterHelp(q){var term=String(q||"").trim().toLowerCase();var list=el("uwHelpList");if(!list)return;Array.prototype.forEach.call(list.querySelectorAll(".uw-help-item"),function(d){var hay=d.getAttribute("data-uw-help-hay")||"";var ok=!term||hay.indexOf(term)!==-1;d.style.display=ok?"":"none";if(term&&ok)d.open=true;});}' +
    'window.uwOpenHowToDrawer=openHelp;' +
    'document.addEventListener("click",function(ev){var t=ev.target;if(!t)return;if(t.id==="uwHelpCloseBtn"||t.id==="uwHelpBackdrop"){closeHelp();}});' +
    'document.addEventListener("input",function(ev){if(ev.target&&ev.target.id==="uwHelpSearch")filterHelp(ev.target.value);});' +
    'document.addEventListener("keydown",function(ev){if(ev.key==="Escape"){var bd=el("uwHelpBackdrop");if(bd&&!bd.hidden){ev.preventDefault();closeHelp();}}});' +
  '})();</script>';
}

/* === UW SHARED SHELL: END === */

/* The top banner for a Graduate Review admin page.
   Call via <?!= renderGprAdminNav_('roster', viewerEmail) ?>. */
function renderGprAdminNav_(activeView, viewerEmail) {
  var cfg = C_();
  var gprBase = cfg.APP_URL || '';
  var taBase = (typeof ADV_TA_APP_BASE_URL_ !== 'undefined' && ADV_TA_APP_BASE_URL_)
    ? ADV_TA_APP_BASE_URL_
    : 'https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec';
  return uwShellBarHtml_({
    thisApp: 'gr',
    hiddenLinkIds: gprHiddenLinkIds_(normEmail_(viewerEmail)),
    advancedOn: uwShellReadAdvanced_(viewerEmail),
    // Wave AQ2: quarter and week, a flag while course feedback is open, and the nearest deadline.
    // Graduate Review has no academic-year view or Safe Mode.
    status: gprStatusStripModel_(),
    taBase: taBase,
    gprBase: gprBase,
    cycleParam: '',
    activeView: activeView,
    viewerEmail: viewerEmail,
    pageUrl: gprBase + '?view=' + encodeURIComponent(activeView)
  });
}

/* <?!= include_('Styles') ?> in the page templates. */
function include_(name) {
  var content = HtmlService.createHtmlOutputFromFile(name).getContent();
  // Wave AQ5: the status labels come from the one map shared with TA Allocation.
  if (name === 'Common') content += '<script id="uwStatusLabelsScript">' + uwShellHumanStatusJs_() + '</script>';
  return content;
}

/* CV upload: google.script.run allows a <form> only as the sole argument, so the token travels in
   a hidden input inside the form (legacy two-argument calls are also accepted for tests).
   PDF only, at most 10 MB. */
function uploadCv(formOrToken, legacyForm) {
  const isFormOnly = formOrToken && typeof formOrToken === 'object';
  const form = isFormOnly ? formOrToken : legacyForm;
  const token = isFormOnly ? formOrToken.token : formOrToken;
  const x0 = reviewByToken_(token);
  if (x0.error) throw new Error(x0.error);
  if (x0.access.receipt || x0.access.stage !== 'student') throw new Error('Only the student can upload a CV.');
  // Wave AW Part 3: Rate limit CV uploads per user.
  if (typeof checkRateLimit_ === 'function') {
    const rl = checkRateLimit_(x0.access.email, 'upload_cv', 20);
    if (!rl.allowed) throw new Error('Too many CV uploads in the past hour. Please wait a few minutes.');
  }
  const blob = form && form.cv;
  if (!blob || typeof blob.getBytes !== 'function') throw new Error('Choose a PDF file.');
  if (blob.getContentType() !== 'application/pdf') throw new Error('The CV must be a PDF.');
  const bytes = blob.getBytes();
  if (bytes.length > C_().PDF.MAX_FILE_SIZE_MB * 1024 * 1024) throw new Error('The CV must be 10 MB or smaller.');
  // Wave AW Part 3: Verify %PDF- magic bytes (0x25 0x50 0x44 0x46 0x2D).
  if (bytes.length < 5 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2D) {
    throw new Error('The uploaded file is not a valid PDF document.');
  }
  const runUpload = function() {
    const x = reviewByToken_(token);
    if (x.error) throw new Error(x.error);
    if (x.access.receipt || x.access.stage !== 'student') throw new Error('Only the student can upload a CV.');
    const prevCvId = String((x.review && x.review.CV_File_ID) || '').trim();
    const file = DriveApp.getFolderById(C_().ARCHIVE_FOLDER_ID).createFile(blob.setName('CV_' + x.review.Review_ID + '.pdf'));
    if (typeof gprSetDriveFilePrivate_ === 'function') gprSetDriveFilePrivate_(file);
    /* The folder is restricted, so share the CV with the advisors, who see a link to it (as PdfEngine.gs shares the PDF). */
    splitList_(x.review.Advisor_Emails).forEach(function(a) {
      try { file.addViewer(a); } catch (err) { logWarn_('WebApp.uploadCv', 'Could not share the CV with an advisor', { reviewId: x.review.Review_ID, error: err.message }); }
    });
    updateRow_(C_().SHEETS.REVIEWS, x.review._row, { CV_File_ID: file.getId(), Updated_At: nowIso_() });
    // Wave AW Part 3: Unshare & trash superseded CV so stale CVs are not left accessible.
    if (prevCvId && prevCvId !== file.getId()) {
      try {
        const oldFile = DriveApp.getFileById(prevCvId);
        if (typeof gprSetDriveFilePrivate_ === 'function') gprSetDriveFilePrivate_(oldFile);
        oldFile.setTrashed(true);
      } catch (_) {}
    }
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: C_().ACTIONS.MANUAL_OVERRIDE, evaluationId: x.review.Review_ID, details: { action: 'uploadCv', replacedPrevious: Boolean(prevCvId) }, actorEmail: x.access.email });
    }
    return true;
  };
  return typeof withGprScriptLock_ === 'function' ? withGprScriptLock_(runUpload, [C_().SHEETS.REVIEWS]) : runUpload();
}

/* Wave AU Part 2: Participant open items & unified wrong-account / invalid-link error builder.
   Called ONLY on error screens or Message.html (zero extra reads on normal loads). */
function getGprParticipantOpenItems_(viewerEmail) {
  var em = normEmail_(viewerEmail);
  if (!em) return [];
  var cfg = C_();
  var base = String(cfg.APP_URL || '').trim();
  if (!base) return [];
  var items = [];
  var S = cfg.SHEETS || {};

  // 1. Open Annual Reviews & Check-Ins for this student or advisor
  try {
    var reviews = readTable_(S.REVIEWS) || [];
    reviews.forEach(function(r) {
      if (!r || !r.Secure_Token) return;
      if (isExpired_(r.Token_Expiry)) return;
      var st = String(r.Status || '').trim().toUpperCase();
      var isStu = normEmail_(r.Student_Email) === em;
      var isAdv = splitList_(r.Advisor_Emails).indexOf(em) !== -1;
      var returnedOpen = st === 'PROGRAM_PENDING' && r.Advisor_Return_Until && daysBetween_(todayIso_(), r.Advisor_Return_Until) >= 0;
      var cycLbl = r.Type === 'ANNUAL' ? String(r.Cycle || '') : (quarterLabel_(r.Cycle) || String(r.Cycle || ''));
      if (isStu && (st === 'STUDENT_PENDING' || st === 'STUDENT_ACK_PENDING')) {
        items.push({
          label: (r.Type === 'ANNUAL' ? 'Annual Review' : (r.Program === 'MA' ? 'MA Check-In' : 'Interim Check-In')) +
            (st === 'STUDENT_ACK_PENDING' ? ' — Letter Acknowledgement' : ' — Student Report'),
          detail: cycLbl + (r.Due_Date ? (' · Due ' + dateShort_(r.Due_Date)) : ''),
          href: base + '?t=' + encodeURIComponent(String(r.Secure_Token).trim())
        });
      } else if (isAdv && (st === 'ADVISOR_PENDING' || returnedOpen)) {
        items.push({
          label: (r.Type === 'ANNUAL' ? 'Advisor Annual Review' : 'Advisor Check-In') + ' (' + String(r.Student_Email || '') + ')',
          detail: cycLbl + (r.Due_Date ? (' · Due ' + dateShort_(r.Due_Date)) : ''),
          href: base + '?t=' + encodeURIComponent(String(r.Secure_Token).trim())
        });
      }
    });
  } catch (e) {}

  // 2. Open Course Feedback instructor pages
  try {
    var reqs = readTable_(S.REQUESTS) || [];
    reqs.forEach(function(r) {
      if (!r || !r.Secure_Token) return;
      if (isExpired_(r.Token_Expiry)) return;
      if (splitList_(r.Instructor_Emails).indexOf(em) === -1) return;
      if (typeof pageClosed_ === 'function' && pageClosed_(r)) return;
      if (['SENT', 'DRAFT'].indexOf(String(r.Status || '').toUpperCase()) !== -1) {
        items.push({
          label: 'Course Feedback: ' + String(r.Offering || 'Course'),
          detail: (quarterLabel_(r.Quarter) || String(r.Quarter || '')) + (r.Due_Date ? (' · Due ' + dateShort_(r.Due_Date)) : ''),
          href: base + '?f=' + encodeURIComponent(String(r.Secure_Token).trim())
        });
      }
    });
  } catch (e) {}

  return items;
}

function buildGprAccessError_(opts) {
  var o = opts || {};
  var cfg = C_();
  var base = String(cfg.APP_URL || '').trim();
  var viewer = o.viewerEmail !== undefined ? normEmail_(o.viewerEmail) : activeEmail_();
  var kind = String(o.kind || '').trim();
  var tok = String(o.token || '').trim();
  var pageUrl = o.pageUrl || (base ? (kind === 'feedback' && tok ? base + '?f=' + encodeURIComponent(tok) : (kind === 'review' && tok ? base + '?t=' + encodeURIComponent(tok) : base)) : '');
  var switchUrl = 'https://accounts.google.com/AccountChooser' + (pageUrl ? ('?continue=' + encodeURIComponent(pageUrl)) : '');
  var gpcEmail = parseAdminEmailList_(cfg.GPC_EMAIL)[0] || '';
  var advisorEmail = parseAdminEmailList_(cfg.ADMIN_EMAIL)[0] || '';
  var expectedMasked = o.expectedEmail ? maskUwEmail_(o.expectedEmail) : '';
  var title = o.title || (o.code === 'not_signed_in'
    ? 'UW Google Account Required'
    : (o.code === 'wrong_account'
        ? 'This link belongs to a different UW account'
        : (o.code === 'expired_link' ? 'This link has expired' : 'Cannot open this link')));
  return {
    code: o.code || 'invalid_link',
    title: title,
    message: o.message || 'This link is not valid for your account or has been replaced.',
    expectedRole: String(o.expectedRole || ''),
    expectedMasked: expectedMasked,
    viewerEmail: viewer,
    switchUrl: switchUrl,
    signOutUrl: 'https://accounts.google.com/Logout',
    gpcEmail: gpcEmail,
    advisorEmail: advisorEmail,
    openItems: viewer ? getGprParticipantOpenItems_(viewer) : []
  };
}

function getGprAccessErrorContext(kind, token) {
  var k = String(kind || '').trim().toLowerCase();
  var tok = String(token || '').trim();
  if (k === 'review') {
    var x = reviewByToken_(tok);
    if (x && x.errorContext) return x.errorContext;
    return buildGprAccessError_({ code: 'invalid_link', kind: 'review', token: tok, message: (x && x.error) || 'This link is not valid.' });
  }
  if (k === 'feedback') {
    var a = loadRequestForInstructor_(tok);
    if (a && a.errorContext) return a.errorContext;
    return buildGprAccessError_({ code: 'invalid_link', kind: 'feedback', token: tok, message: (a && a.error) || 'This link is not valid.' });
  }
  return buildGprAccessError_({ code: 'invalid_link', kind: k, token: tok });
}

/* Wave BE: Consistent, warm, anti-surveillance privacy & human-support components
   for Graduate Review student pages (zero extra spreadsheet reads). */
var GPR_STUDENT_TRUST_SPECS_ = {
  student: {
    whoCanSee: 'Only you, your faculty advisor, and department graduate advising staff (GPC / GPA) see your released Course Feedback.',
    whoCannotSee: 'Other students never see your feedback. Course Feedback never appears on your UW transcript, never affects course grades, and is never shared with TA evaluators.',
    purpose: 'Course Feedback exists to recognize what you are doing well and share 1–2 concrete suggestions to support your scholarly growth.'
  },
  annual: {
    whoCanSee: 'Each section below shows an explicit visibility badge before you type — so you always know whether it goes to your advisor, stays off the PDF, or goes only to the GPC.',
    whoCannotSee: 'Your advisor NEVER sees your "GPC only" note, and it is never printed in the PDF. Other students never see your review, and it is completely separate from TA employment evaluations.',
    purpose: 'Graduate timelines shift for fieldwork, health, family, and funding — that is normal. This review helps your advisor and the department line up real support behind your goals.'
  },
  ma: {
    whoCanSee: 'Your quarterly check-in goes to your advisor and the GPC; your "GPC only" note stays hidden from your advisor.',
    whoCannotSee: 'Other students never see your check-in, and your advisor never sees your optional GPC-only note.',
    purpose: 'This brief check-in is a supportive touchpoint to celebrate progress, talk through goals, and remove roadblocks early.'
  }
};

function renderGprStudentTrustHtml_(pageKey) {
  var key = String(pageKey || '').toLowerCase().trim();
  var spec = GPR_STUDENT_TRUST_SPECS_[key];
  if (!spec) return '';
  return '<style>' +
    '.uw-stu-trust{background:#F3FAF6;border:1px solid #C6E3D3;border-left:4px solid #1B5E38;border-radius:6px;padding:10px 14px;margin:10px 0 14px;font-size:13px;line-height:1.5;color:#1F2933}' +
    '.uw-stu-trust-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-weight:700;color:#1B5E38}' +
    '.uw-stu-trust-pills{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}' +
    '.uw-stu-trust-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:#fff;border:1px solid #C6E3D3;font-size:11.5px;font-weight:600;color:#1B5E38}' +
    '.uw-stu-trust details{margin-top:6px}' +
    '.uw-stu-trust summary{cursor:pointer;font-size:12.5px;font-weight:600;color:#1B5E38;list-style:none}' +
    '.uw-stu-trust summary::-webkit-details-marker{display:none}' +
    '.uw-stu-trust ul{margin:6px 0 2px;padding-left:18px;font-size:12.5px;color:#2D3748}' +
    '.uw-stu-trust li{margin:4px 0}' +
    '.uw-stu-support{background:#FAF8FD;border:1px solid #DDD6EC;border-left:4px solid #4B2E83;border-radius:6px;padding:12px 15px;margin:16px 0 4px;font-size:13px;line-height:1.55;color:#1F2933}' +
    '.uw-stu-support summary{cursor:pointer;font-weight:700;color:#331F5C;font-size:13.5px}' +
    '.uw-stu-support-body{margin-top:8px;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px 16px}' +
    '.uw-stu-support-col h4{margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:0.03em;color:#4B2E83}' +
    '.uw-stu-support-col p,.uw-stu-support-col li{margin:3px 0;font-size:12.5px;color:#374151}' +
    '.uw-stu-support-col ul{margin:4px 0 0;padding-left:16px}' +
    '.uw-stu-support a{color:#4B2E83;font-weight:600;text-decoration:underline}' +
    '@media print{.uw-stu-trust,.uw-stu-support{display:none !important}}' +
    '</style>' +
    '<section class="uw-stu-trust no-print" aria-label="Privacy and how this page supports you">' +
      '<div class="uw-stu-trust-head"><span>&#128274; Your privacy &amp; how this page supports you</span></div>' +
      '<p style="margin:4px 0 0;font-size:12.5px;color:#2D3748">' + uwShellEsc_(spec.purpose) + '</p>' +
      '<div class="uw-stu-trust-pills">' +
        '<span class="uw-stu-trust-pill">&#10003; No AI scores or reads your writing</span>' +
        '<span class="uw-stu-trust-pill">&#10003; No activity or reading-time tracking</span>' +
        '<span class="uw-stu-trust-pill">&#10003; Saved drafts stay private until you submit</span>' +
      '</div>' +
      '<details>' +
        '<summary>See exactly who can &amp; cannot see what you enter &#9662;</summary>' +
        '<ul>' +
          '<li><strong>Who can see this:</strong> ' + uwShellEsc_(spec.whoCanSee) + '</li>' +
          '<li><strong>Who cannot see this:</strong> ' + uwShellEsc_(spec.whoCannotSee) + '</li>' +
          '<li><strong>No hidden surveillance:</strong> We do not track mouse movement, time spent on pages, when you open emails, or unsubmitted drafts.</li>' +
        '</ul>' +
      '</details>' +
    '</section>';
}

function renderGprStudentSupportHtml_() {
  var cfg = C_();
  var gpcEmail = (typeof parseAdminEmailList_ === 'function' ? parseAdminEmailList_(cfg.GPC_EMAIL)[0] : '') || String(cfg.GPC_EMAIL || 'bmarwick@uw.edu').trim();
  var gpcName = String(cfg.GPC_NAME || 'the Graduate Program Coordinator').trim();
  var advisorEmail = (typeof parseAdminEmailList_ === 'function' ? parseAdminEmailList_(cfg.ADMIN_EMAIL)[0] : '') || String(cfg.ADMIN_EMAIL || 'agp-advisor@uw.edu').trim();
  return '<details class="uw-stu-support no-print">' +
    '<summary>Need support, extra time, or want to talk to a real person?</summary>' +
    '<div class="uw-stu-support-body">' +
      '<div class="uw-stu-support-col">' +
        '<h4>People in Anthropology who are here to help</h4>' +
        '<p>Need a few extra days, have a question, or want to talk through your year? Asking for time or a private conversation is always okay.</p>' +
        '<ul>' +
          '<li><strong>Graduate Program Advisor:</strong> <a href="mailto:' + uwShellEsc_(advisorEmail) + '">' + uwShellEsc_(advisorEmail) + '</a></li>' +
          '<li><strong>Graduate Program Coordinator (' + uwShellEsc_(gpcName) + '):</strong> <a href="mailto:' + uwShellEsc_(gpcEmail) + '">' + uwShellEsc_(gpcEmail) + '</a></li>' +
        '</ul>' +
      '</div>' +
      '<div class="uw-stu-support-col">' +
        '<h4>Independent &amp; confidential UW support</h4>' +
        '<ul>' +
          '<li><strong>UW Office of the Ombud:</strong> <a href="https://www.washington.edu/ombud/" target="_blank" rel="noopener noreferrer">Confidential, neutral support &#8599;</a></li>' +
          '<li><strong>UW Counseling &amp; LiveWell:</strong> <a href="https://wellbeing.uw.edu/" target="_blank" rel="noopener noreferrer">Student Mental Health &amp; Well-Being &#8599;</a></li>' +
          '<li><strong>UW Graduate School Student Affairs:</strong> <a href="https://grad.uw.edu/equity-inclusion-and-diversity/office-of-graduate-student-equity-excellence/" target="_blank" rel="noopener noreferrer">Graduate Student Support &#8599;</a></li>' +
        '</ul>' +
      '</div>' +
    '</div>' +
  '</details>';
}

/* Wave BA: Subtle Privacy Notice + frictionless "Report an issue" footer for every Graduate Review page. */
function renderGprFooter_(viewName, viewerEmail) {
  var cfg = C_();
  var canonicalPrivacy = 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/README.md#privacy-policy';
  var rawPrivacy = String(cfg.PRIVACY_URL || canonicalPrivacy).trim();
  var privacyUrl = /uw-anthro-web-helpers\/blob\/main\/(?:grad-students\/)?(?:ta-allocation-workflow|grad-progress-review-workflow|ta-evaluation-workflow)\/README\.md#privacy-(?:policy|notice)/i.test(rawPrivacy)
    ? canonicalPrivacy
    : rawPrivacy;
  var gpcEmail = (typeof parseAdminEmailList_ === 'function' ? parseAdminEmailList_(cfg.GPC_EMAIL)[0] : '') || String(cfg.GPC_EMAIL || 'bmarwick@uw.edu').trim();
  var gpcName = String(cfg.GPC_NAME || 'the Graduate Program Coordinator').trim();
  var labels = {
    roster: 'Roster',
    release: 'Release',
    program: 'Annual Review',
    'gpa-todos': 'Advising To-Dos',
    student: 'Your Course Feedback',
    advisor: "Advisees' Course Feedback",
    coordinator: 'Subfield Summary',
    feedback: 'Course Feedback Form',
    review: 'Annual Review Form',
    message: 'Graduate Review'
  };
  var vKey = String(viewName || '').toLowerCase().trim();
  return uwShellFooterHtml_({
    appName: 'Graduate Review',
    pageName: labels[vKey] || vKey || 'Graduate Review',
    privacyUrl: privacyUrl,
    privacyLabel: 'Privacy Policy',
    gpcEmail: gpcEmail,
    gpcName: gpcName,
    cycleLabel: cfg.CYCLE_YEAR ? String(cfg.CYCLE_YEAR) : '',
    viewerEmail: viewerEmail || ''
  });
}

/* Wave BA: Frictionless issue/error reporting endpoint for any signed-in @uw.edu user. */
function submitIssueReport(payload) {
  var reporter = typeof activeEmail_ === 'function' ? String(activeEmail_() || '').trim().toLowerCase() : '';
  if (!reporter || !/@uw\.edu$/i.test(reporter)) {
    return { ok: false, error: 'Please sign in with your @uw.edu account to report an issue.' };
  }

  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      var cache = CacheService.getScriptCache();
      var rk = 'UW_GR_ISSUE_RL_' + reporter.replace(/[^a-z0-9]/g, '_');
      var cur = Number(cache.get(rk) || 0);
      if (cur >= 5) {
        return { ok: false, error: 'You have sent several reports recently. Please wait a little while or email the Graduate Program Coordinator directly.' };
      }
      cache.put(rk, String(cur + 1), 3600);
    }
  } catch (_) {}

  var p = (payload && typeof payload === 'object') ? payload : {};
  var scrub = function (s, maxLen) {
    return String(s == null ? '' : s)
      .replace(/([?&](?:token|email|t|f)=)[^&#\s]+/gi, '$1[redacted]')
      .replace(/[\r\n]+/g, '\n')
      .trim()
      .slice(0, maxLen || 300);
  };
  var category = scrub(p.category || 'Something else', 80) || 'Something else';
  var message = scrub(p.message || '', 1500);
  var pageName = scrub(p.pageName || 'Graduate Review', 120);
  var cycleLabel = scrub(p.cycleLabel || '', 60);
  var mode = String(p.mode || '').toLowerCase() === 'advanced' ? 'Advanced' : 'Routine';
  var lastErr = scrub(p.lastClientError || '', 280).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');
  var ua = scrub(p.userAgent || '', 160);

  var cfg = C_();
  var gpcEmail = (typeof parseAdminEmailList_ === 'function' ? parseAdminEmailList_(cfg.GPC_EMAIL)[0] : '') || String(cfg.GPC_EMAIL || 'bmarwick@uw.edu').trim();
  var gpcName = String(cfg.GPC_NAME || 'the Graduate Program Coordinator').trim();
  var whenStr = (typeof Utilities !== 'undefined' && Utilities.formatDate)
    ? Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd h:mm a z')
    : new Date().toISOString();

  try {
    if (typeof logWarn_ === 'function') {
      logWarn_('WebApp.submitIssueReport', category + ' on ' + pageName, {
        reporter: reporter, mode: mode, message: message.slice(0, 300), lastClientError: lastErr
      });
    }
    if (typeof logEvent_ === 'function') {
      logEvent_(reporter, 'ISSUE_REPORT', pageName, '', category + (message ? (': ' + message.slice(0, 200)) : ''));
    }
  } catch (_) {}

  var subject = '[Issue Report — Graduate Review] ' + category + ' (' + pageName + ')';
  var plainBody = [
    'Issue report from the UW Anthropology Graduate Review app:',
    '',
    'Reported by: ' + reporter,
    'Page: ' + pageName + (cycleLabel ? (' (' + cycleLabel + ')') : ''),
    'View mode: ' + mode,
    'Category: ' + category,
    'Time: ' + whenStr,
    '',
    'What happened:',
    message || '(No additional note entered.)',
    lastErr ? ('\nLast browser error: ' + lastErr) : '',
    ua ? ('\nBrowser: ' + ua) : ''
  ].filter(function (x) { return x !== ''; }).join('\n');

  var htmlBody = '<div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;color:#1F2933;line-height:1.5;border-top:3px solid #1E5631;padding-top:12px">' +
    '<p style="margin:0 0 10px"><strong>Issue report from UW Anthropology Graduate Review</strong></p>' +
    '<table style="border-collapse:collapse;font-size:13.5px;margin-bottom:12px">' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Reported by</strong></td><td>' + uwShellEsc_(reporter) + '</td></tr>' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Page</strong></td><td>' + uwShellEsc_(pageName + (cycleLabel ? (' (' + cycleLabel + ')') : '')) + '</td></tr>' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>View mode</strong></td><td>' + uwShellEsc_(mode) + '</td></tr>' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Category</strong></td><td>' + uwShellEsc_(category) + '</td></tr>' +
      '<tr><td style="padding:3px 12px 3px 0;color:#5F6368"><strong>Time</strong></td><td>' + uwShellEsc_(whenStr) + '</td></tr>' +
    '</table>' +
    '<div style="background:#F8F8FA;border:1px solid #E5E7EB;border-radius:4px;padding:10px 12px;margin-bottom:10px;white-space:pre-wrap">' + uwShellEsc_(message || '(No additional note entered.)') + '</div>' +
    (lastErr ? '<p style="font-size:12px;color:#5F6368;margin:4px 0"><strong>Last browser error:</strong> ' + uwShellEsc_(lastErr) + '</p>' : '') +
    (ua ? '<p style="font-size:12px;color:#5F6368;margin:4px 0"><strong>Browser:</strong> ' + uwShellEsc_(ua) + '</p>' : '') +
    '<p style="font-size:12px;color:#5F6368;margin-top:12px">Reply directly to this email to respond to ' + uwShellEsc_(reporter) + '.</p>' +
  '</div>';

  try {
    if (typeof GmailApp !== 'undefined' && GmailApp.sendEmail) {
      GmailApp.sendEmail(gpcEmail, subject, plainBody, {
        htmlBody: htmlBody,
        replyTo: reporter,
        name: 'UW Anthropology Issue Reporter'
      });
    } else if (typeof MailApp !== 'undefined' && MailApp.sendEmail) {
      MailApp.sendEmail({ to: gpcEmail, subject: subject, body: plainBody, htmlBody: htmlBody, replyTo: reporter });
    }
  } catch (mailErr) {
    return { ok: false, error: 'Could not send email right now.' };
  }

  return { ok: true, sentTo: gpcName, sentToEmail: gpcEmail };
}

/* ============================================================
   Wave BB Part 2: Unified Faculty "My Open Items" Hub
   Aggregates only the signed-in faculty member's own pending items across:
   Course Feedback, Annual Reviews / MA Check-Ins, TA Job Descriptions,
   TA Evaluations, and Annual Faculty Course Updates.
   ============================================================ */
function gprFmtHumanDate_(raw) {
  var s = String(raw == null ? '' : raw).trim();
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s;
  var mo = parseInt(m[2], 10), dy = parseInt(m[3], 10);
  var abbr = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) ? (abbr[mo - 1] + ' ' + dy + ', ' + m[1]) : s;
}

function gprEmailListHas_(raw, targetLower) {
  if (!raw || !targetLower) return false;
  var parts = String(raw).toLowerCase().split(/[,;\s]+/).filter(Boolean);
  return parts.indexOf(targetLower) !== -1;
}

function buildFacultyOpenItemsPayload_(viewerEmail, src) {
  var email = String(viewerEmail || '').trim().toLowerCase();
  var s = src || {};
  var items = [];
  var appBase = String(s.appUrl || '').trim().replace(/\/+$/, '');
  var taBase = String(s.taAppUrl || '').trim().replace(/\/+$/, '');
  var taEvalBase = String(s.taEvalWebAppUrl || '').trim().replace(/\/+$/, '');
  var todayIso = String(s.todayIso || '').trim();

  var studentNames = {};
  (s.students || []).forEach(function (st) {
    var em = String((st && (st.Email || st.Student_Email)) || '').trim().toLowerCase();
    if (em) studentNames[em] = String(st.Name || st.Student_Name || em).trim();
  });

  // 1. Open Course Feedback pages
  (s.feedbackRequests || []).forEach(function (r) {
    if (!gprEmailListHas_(r && r.Instructor_Emails, email)) return;
    var st = String(r.Status || '').trim().toUpperCase();
    if (['SUBMITTED', 'CLOSED', 'CANCELLED', 'NOT_STARTED'].indexOf(st) !== -1) return;
    var tok = String(r.Secure_Token || '').trim();
    if (!tok || !appBase) return;
    var due = gprFmtHumanDate_(r.Due_Date);
    items.push({
      system: 'Course Feedback',
      badge: 'cf',
      label: 'Submit Course Feedback for ' + String(r.Offering || r.Request_Key || 'your course').trim(),
      detail: [String(r.Quarter || '').trim(), due ? ('Due ' + due) : ''].filter(Boolean).join(' · '),
      href: appBase + '?f=' + encodeURIComponent(tok)
    });
  });

  // 2. Open Annual Reviews & MA Check-Ins (advisor stage)
  (s.reviews || []).forEach(function (r) {
    if (!gprEmailListHas_(r && r.Advisor_Emails, email) && !gprEmailListHas_(r && r.Chair_Email, email)) return;
    var st = String(r.Status || '').trim().toUpperCase();
    if (st !== 'ADVISOR_PENDING') return;
    var tok = String(r.Secure_Token || '').trim();
    if (!tok || !appBase) return;
    var stuEm = String(r.Student_Email || '').trim().toLowerCase();
    var stuName = studentNames[stuEm] || stuEm || 'advisee';
    var rtype = String(r.Type || 'ANNUAL').trim().toUpperCase();
    var prog = String(r.Program || '').trim().toUpperCase();
    var isMa = rtype === 'INTERIM' && prog === 'MA';
    var due = gprFmtHumanDate_(r.Due_Date);
    items.push({
      system: 'Annual Review',
      badge: 'annual',
      label: (isMa ? 'Complete MA Check-In' : (rtype === 'INTERIM' ? 'Complete Interim Check-In' : 'Complete Annual Review')) + ' for ' + stuName,
      detail: [r.Cycle ? ('Cycle ' + String(r.Cycle).trim()) : '', due ? ('Due ' + due) : ''].filter(Boolean).join(' · '),
      href: appBase + '?t=' + encodeURIComponent(tok)
    });
  });

  // 3. Unsigned TA Job Descriptions (instructor stage)
  var asgById = {};
  (s.taAssignments || []).forEach(function (a) {
    var aid = String((a && a.Assignment_ID) || '').trim();
    if (aid) asgById[aid] = a;
  });
  (s.taJobDescriptions || []).forEach(function (jd) {
    var aid = String((jd && jd.Assignment_ID) || '').trim();
    var asg = asgById[aid] || {};
    var instrEm = String(jd.Instructor_Email || asg.Instructor_Email || '').trim().toLowerCase();
    if (!gprEmailListHas_(instrEm, email)) return;
    var st = String(jd.Status || '').trim().toUpperCase();
    if (st !== 'INSTRUCTOR_PENDING' && st !== 'DRAFT' && st !== 'SENT') return;
    var tok = String(jd.Instructor_Token || jd.Token || jd.Secure_Token || '').trim();
    if (!tok || !taBase) return;
    var code = String(jd.Course_Code || asg.Course_Code || 'TA course').trim();
    var taName = String(jd.TA_Name || asg.TA_Name || '').trim();
    var qtr = String(jd.Quarter || asg.Quarter || '').trim();
    items.push({
      system: 'TA Job Description',
      badge: 'ta',
      label: 'Complete TA Job Description for ' + code + (taName ? (' (' + taName + ')') : ''),
      detail: qtr || 'Action needed',
      href: taBase + '?view=job-description&token=' + encodeURIComponent(tok)
    });
  });

  // 4. Open TA Evaluations (prof eval or final sign-off)
  (s.taEvaluations || []).forEach(function (ev) {
    var instrEm = String((ev && (ev.Instructor_Email || ev.Prof_Email)) || '').trim().toLowerCase();
    if (!gprEmailListHas_(instrEm, email)) return;
    var st = String(ev.Status || '').trim().toUpperCase();
    if (st !== 'PROF_EVAL_PENDING' && st !== 'PROF_SIGN_PENDING') return;
    var tok = String(ev.Secure_Token || '').trim();
    if (!tok || !taEvalBase) return;
    var code = String(ev.Course_Code || 'TA course').trim();
    var taName = String(ev.TA_Name || '').trim();
    var term = String(ev.Term || '').trim();
    items.push({
      system: 'TA Evaluation',
      badge: 'ta',
      label: (st === 'PROF_SIGN_PENDING' ? 'Final sign-off on TA Evaluation for ' : 'Complete TA Evaluation for ') + code + (taName ? (' (' + taName + ')') : ''),
      detail: term || 'Action needed',
      href: taEvalBase + '?token=' + encodeURIComponent(tok)
    });
  });

  // 5. Annual Faculty Course Updates (when faculty review window is open)
  if (taBase && s.activeTaCycle) {
    var cyc = s.activeTaCycle;
    var openIso = String(cyc.Faculty_Review_Open || '').trim().slice(0, 10);
    var dueIso = String(cyc.Faculty_Review_Due || '').trim().slice(0, 10);
    var inWindow = openIso && dueIso && todayIso && todayIso >= openIso && todayIso <= dueIso;
    if (inWindow) {
      var matchesCourse = (s.taCourses || []).some(function (c) {
        return gprEmailListHas_(c && (c.Lead_Instructors || c.Instructor_Email || c.Faculty_Emails), email);
      });
      if (matchesCourse) {
        items.push({
          system: 'Course Update',
          badge: 'ta',
          label: 'Review your TA courses for ' + String(cyc.Cycle_ID || 'the upcoming academic year').trim(),
          detail: 'Due ' + gprFmtHumanDate_(dueIso),
          href: taBase + '?view=faculty-update'
        });
      }
    }
  }

  return {
    viewerEmail: email,
    openItems: items,
    taAppUrl: taBase
  };
}

function gprReadExternalRowsSafe_(ssId, tabName) {
  if (!ssId || !tabName) return [];
  try {
    if (typeof Sheets !== 'undefined' && Sheets.Spreadsheets && Sheets.Spreadsheets.Values) {
      var resp = Sheets.Spreadsheets.Values.get(ssId, "'" + tabName.replace(/'/g, "''") + "'!A1:ZZ");
      var vals = (resp && resp.values) || [];
      if (vals.length < 2) return [];
      var hdr = vals[0].map(function (h) { return String(h || '').trim(); });
      return vals.slice(1).map(function (r) {
        var obj = {};
        hdr.forEach(function (h, i) { if (h) obj[h] = r[i] == null ? '' : r[i]; });
        return obj;
      });
    }
    var ss = SpreadsheetApp.openById(ssId);
    var sh = ss.getSheetByName(tabName);
    if (!sh || sh.getLastRow() < 2) return [];
    var data = sh.getDataRange().getValues();
    var hRow = data.shift().map(function (h) { return String(h || '').trim(); });
    return data.map(function (r) {
      var obj = {};
      hRow.forEach(function (h, i) { if (h) obj[h] = r[i] == null ? '' : r[i]; });
      return obj;
    });
  } catch (e) {
    return [];
  }
}

function myFacultyOpenItems(previewAsEmail) {
  var callerEmail = activeEmail_();
  if (!callerEmail || !/@uw\.edu$/i.test(callerEmail)) throw new Error('Sign in with your @uw.edu account.');
  var preview = previewAsEmail ? gprResolveStaffPreviewAs_(previewAsEmail, callerEmail, 'faculty') : { active: false, effectiveEmail: callerEmail, previewBy: '' };
  var email = preview.active ? preview.effectiveEmail : callerEmail;
  var cfg = C_();
  var S = cfg.SHEETS;
  var taBase = (typeof ADV_TA_APP_BASE_URL_ !== 'undefined' && ADV_TA_APP_BASE_URL_)
    ? ADV_TA_APP_BASE_URL_
    : (typeof ROSTER_TA_ALLOC_WEB_APP_URL_ !== 'undefined' ? ROSTER_TA_ALLOC_WEB_APP_URL_ : '');
  var taSsId = (typeof ROSTER_TA_ALLOC_SPREADSHEET_ID_ !== 'undefined' && ROSTER_TA_ALLOC_SPREADSHEET_ID_) || '';

  var students = [];
  var feedbackRequests = [];
  var reviews = [];
  try { students = readTable_(S.STUDENTS) || []; } catch (_) {}
  try { feedbackRequests = readTable_(S.REQUESTS) || []; } catch (_) {}
  try { reviews = readTable_(S.REVIEWS) || []; } catch (_) {}

  var taAssignments = [];
  var taJobDescriptions = [];
  var taCourses = [];
  var activeTaCycle = null;
  var taEvaluations = [];
  var taEvalWebAppUrl = '';

  if (taSsId) {
    try {
      var taSettingsRows = gprReadExternalRowsSafe_(taSsId, 'Settings');
      var taSettings = {};
      taSettingsRows.forEach(function (r) {
        var k = String(r.Key || r.Setting || '').trim();
        if (k) taSettings[k] = String(r.Value || '').trim();
      });
      var activeCid = taSettings.ACTIVE_CYCLE_ID || '';
      taJobDescriptions = gprReadExternalRowsSafe_(taSsId, 'Job_Descriptions');
      taAssignments = gprReadExternalRowsSafe_(taSsId, 'Assignments');
      var cycles = gprReadExternalRowsSafe_(taSsId, 'Cycles');
      activeTaCycle = cycles.find(function (c) { return activeCid && String(c.Cycle_ID || '').trim() === activeCid; }) ||
        cycles.find(function (c) { return String(c.Status || '').trim().toUpperCase() === 'ACTIVE'; }) || null;
      if (activeTaCycle) {
        taCourses = gprReadExternalRowsSafe_(taSsId, 'Courses');
      }
      var taEvalSsId = taSettings.TA_EVAL_SPREADSHEET_ID || '';
      var taEvalTab = taSettings.TA_EVAL_SHEET_NAME || 'TA_Evaluations';
      taEvalWebAppUrl = taSettings.TA_EVAL_WEB_APP_URL || '';
      if (taEvalSsId && taEvalWebAppUrl) {
        taEvaluations = gprReadExternalRowsSafe_(taEvalSsId, taEvalTab);
      }
    } catch (_) {}
  }

  var out = buildFacultyOpenItemsPayload_(email, {
    appUrl: cfg.APP_URL || '',
    taAppUrl: taBase,
    taEvalWebAppUrl: taEvalWebAppUrl,
    todayIso: typeof todayIso_ === 'function' ? todayIso_() : new Date().toISOString().slice(0, 10),
    students: students,
    feedbackRequests: feedbackRequests,
    reviews: reviews,
    taAssignments: taAssignments,
    taJobDescriptions: taJobDescriptions,
    taEvaluations: taEvaluations,
    activeTaCycle: activeTaCycle,
    taCourses: taCourses
  });
  if (preview.active && out && Array.isArray(out.openItems)) {
    out.isStaffPreview = true;
    out.previewedBy = callerEmail;
    out.openItems = out.openItems.map(function (it) {
      var href = String((it && it.href) || '');
      if (href && /^https:\/\//i.test(href)) {
        if (href.indexOf('view=faculty-update') !== -1) href += '&as=' + encodeURIComponent(email);
        else if (href.indexOf('preview=1') === -1) href += (href.indexOf('?') === -1 ? '?' : '&') + 'preview=1';
      }
      return Object.assign({}, it, { href: href });
    });
  }
  return out;
}
