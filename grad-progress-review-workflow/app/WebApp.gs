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

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.f) return page_('FeedbackForm', 'Grad Student Course Feedback', { token: String(p.f), notMine: p.nmc === '1' });
    if (p.t) return page_('Index', 'Grad Student Annual Review / Check-In', { token: String(p.t) });
    const view = String(p.view || 'student');
    if (view === 'roster') return page_('RosterPage', 'Grad Student Course Feedback: Roster', { quarter: String(p.q || '') });
    if (view === 'release') return page_('ReviewRelease', 'Grad Student Course Feedback: Review and Release', { quarter: String(p.q || activeCourseFeedbackQuarter_() || '') });
    if (view === 'program') return page_('Program', 'Grad Student Annual Review: Program Stage', {});
    if (view === 'gpa-todos') {
      const eUser = activeEmail_();
      if (!isAdmin_(eUser) && !isGpc_(eUser)) {
        return message_('Access denied: the GPA Meeting To-Do List is restricted to the Graduate Student Administrator and Graduate Program Coordinator.');
      }
      return page_('GpaTodosPage', 'GPA Meeting To-Do List', { viewerEmail: eUser });
    }
    if (['student', 'advisor', 'coordinator'].indexOf(view) !== -1) {
      const homeTitle = view === 'coordinator' ? 'Grad Student Annual Review: Subfield Summary' : 'Grad Student Course Feedback (Read-Only)';
      return page_('Home', homeTitle, { view: view });
    }
    return message_('Page not found.');
  } catch (err) {
    logError_('WebApp.doGet', err.message, {});
    return message_('Something went wrong opening this page. Please try again, or reply to the email you received.');
  }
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
  t.dataJson = JSON.stringify(enriched).replace(/</g, '\\u003c');
  t.viewerEmail = viewer;
  t.appUrl = enriched.appUrl;
  t.taAppUrl = enriched.taAppUrl;
  return t.evaluate().setTitle(title + ' · UW Anthropology').addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function message_(text) {
  const t = HtmlService.createTemplateFromFile('Message');
  var cfg = C_();
  var viewer = '';
  try { viewer = activeEmail_(); } catch (err) { viewer = ''; }
  t.text = text;
  t.viewerEmail = viewer;
  t.adminEmail = cfg.ADMIN_EMAIL || 'agp-advisor@uw.edu';
  t.gpcEmail = cfg.GPC_EMAIL || 'bmarwick@uw.edu';
  return t.evaluate().setTitle('UW Anthropology').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* Uniform UW Anthropology Admin Suite Navigation Bar across Graduate Review admin hubs.
   Call via <?!= renderGprAdminNav_('roster', viewerEmail) ?>. */
function renderGprAdminNav_(activeView, viewerEmail) {
  var cfg = C_();
  var gprBase = cfg.APP_URL || '';
  var taBase = (typeof ADV_TA_APP_BASE_URL_ !== 'undefined' && ADV_TA_APP_BASE_URL_)
    ? ADV_TA_APP_BASE_URL_
    : 'https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec';
  var taLinks = [
    { id: 'launch',          label: 'Launch',          href: taBase + '?view=launch',          tip: 'Annual (A1-A7) and quarterly (Q1-Q5) coordinator task checklist (TA Allocation)' },
    { id: 'workbench',       label: 'Workbench',       href: taBase + '?view=workbench',       tip: 'Review TA applications, edit assignments, and send offers (TA Allocation)' },
    { id: 'curation',        label: 'ASE Curation',    href: taBase + '?view=curation',        tip: 'Approve faculty course updates and publish the official ASE Document' },
    { id: 'student-profile', label: 'Students',        href: taBase + '?view=student-profile', tip: 'Searchable graduate student directory and unified advising/TA profiles' },
    { id: 'gpa-todos',       label: 'GPA To-Dos',      href: gprBase + '?view=gpa-todos',      tip: 'Cross-student GPA advising meeting notes and action items' }
  ];
  var gprLinks = [
    { id: 'roster',          label: 'CF Roster',       href: gprBase + '?view=roster',         tip: 'Quarterly Course Feedback roster import, emails, and launch' },
    { id: 'release',         label: 'CF Release',      href: gprBase + '?view=release',        tip: 'Review and release quarterly Course Feedback comments and records' },
    { id: 'program',         label: 'Annual Program',  href: gprBase + '?view=program',        tip: 'PhD Annual Review calibration, final ratings, letters, and alerts' }
  ];
  function mk(it) {
    var cls = it.id === activeView ? ' class="is-active" aria-current="page"' : '';
    return '<a href="' + it.href + '" target="_top"' + cls + ' data-tip="' + it.tip + '">' + it.label + '</a>';
  }
  return '<div class="uw-suite-bar" role="navigation" aria-label="UW Anthropology Workflow Suite">' +
    '<div class="uw-suite-inner">' +
      '<div class="uw-suite-nav">' +
        taLinks.map(mk).join('') +
        '<span class="uw-suite-sep" aria-hidden="true">|</span>' +
        gprLinks.map(mk).join('') +
      '</div>' +
      '<div class="uw-suite-right">' +
        '<button type="button" id="uwAdvancedToggle" class="uw-adv-toggle" aria-pressed="false" onclick="uwToggleAdvancedMode()" data-tip="Toggle between Routine day-to-day view and Advanced admin tools (date overrides, CSV uploads, email templates, escalations)"><span class="uw-adv-dot" aria-hidden="true"></span><span class="uw-adv-lbl">Advanced</span></button>' +
        '<span class="uw-acct-chip">' + (viewerEmail ? 'Signed in as <strong>' + viewerEmail + '</strong> &middot;' : '') + '<a href="https://accounts.google.com/Logout" target="_top" rel="noopener">Sign out</a></span>' +
      '</div>' +
    '</div>' +
  '</div>' +
  '<div class="uw-adv-banner"><div class="uw-adv-banner-inner"><span><strong>Advanced view active</strong> — showing setup overrides, CSV fallbacks, templates, and exceptional controls.</span><button type="button" onclick="uwSetAdvancedMode(false)">Return to Routine View</button></div></div>';
}

/* <?!= include_('Styles') ?> in the page templates. */
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/* CV upload: google.script.run allows a <form> only as the sole argument, so the token travels in
   a hidden input inside the form (legacy two-argument calls are also accepted for tests).
   PDF only, at most 10 MB. */
function uploadCv(formOrToken, legacyForm) {
  const isFormOnly = formOrToken && typeof formOrToken === 'object';
  const form = isFormOnly ? formOrToken : legacyForm;
  const token = isFormOnly ? formOrToken.token : formOrToken;
  const x = reviewByToken_(token);
  if (x.error) throw new Error(x.error);
  if (x.access.stage !== 'student') throw new Error('Only the student can upload a CV.');
  const blob = form && form.cv;
  if (!blob || typeof blob.getBytes !== 'function') throw new Error('Choose a PDF file.');
  if (blob.getContentType() !== 'application/pdf') throw new Error('The CV must be a PDF.');
  if (blob.getBytes().length > C_().PDF.MAX_FILE_SIZE_MB * 1024 * 1024) throw new Error('The CV must be 10 MB or smaller.');
  const file = DriveApp.getFolderById(C_().ARCHIVE_FOLDER_ID).createFile(blob.setName('CV_' + x.review.Review_ID + '.pdf'));
  /* The folder is restricted, so share the CV with the advisors, who see a link to it (as PdfEngine.gs shares the PDF). */
  splitList_(x.review.Advisor_Emails).forEach(function(a) {
    try { file.addViewer(a); } catch (err) { logWarn_('WebApp.uploadCv', 'Could not share the CV with an advisor', { reviewId: x.review.Review_ID, error: err.message }); }
  });
  updateRow_(C_().SHEETS.REVIEWS, x.review._row, { CV_File_ID: file.getId(), Updated_At: nowIso_() });
  return true;
}
