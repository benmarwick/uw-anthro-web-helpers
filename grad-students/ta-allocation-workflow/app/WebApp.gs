/**
 * Web App Router (doGet) — Full Phases 1–4 Routing
 *
 * Views:
 *   ?view=launch           Launch & Status Dashboard (GPC / Admin only)
 *   ?view=ase-doc          (default) Read-only ASE Doc + Version History (any @uw.edu)
 *   ?view=faculty-update   Annual Faculty Course Update Portal (any @uw.edu)
 *   ?view=curation         GPC Curation Console & Forecast Coverage (GPC / Admin only)
 *   ?view=apply            Graduate Student TA Application Portal (any @uw.edu)
 *   ?view=workbench        GPC Allocation Workbench & Live Analytics (GPC / Admin only)
 *   ?view=student-profile  Unified Per-Student TA Record (GPC / Admin only)
 *   ?view=offer&token=...  TA Offer Confirm / Decline (named TA or GPC)
 *   ?view=job-description&token=...  30-item Digital TA Job Description (Instructor, TA, or GPC)
 *   ?view=mid-quarter-checkin[&token=...]  Mid-Quarter TA Check-In Form (any @uw.edu)
 *   ?view=gpa-todos        Forwards to the Advising To-Dos page in the Graduate Review app (Wave AP7)
 *   ?view=ta-eval-sandbox&token=...  Safe-Mode 3-stage TA Evaluation Sandbox (Instructor, TA, or GPC)
 */

function renderTaAuthGateHtml_(heading, bodyHtml, title, accentType, opts) {
  const o = opts || {};
  const isWarn = accentType === 'warn';
  const borderCol = isWarn ? '#E6D3A3' : '#F5C2C2';
  const bgCol = isWarn ? '#FFF8EB' : '#FDF0F0';
  const titleCol = isWarn ? '#7C5200' : '#991B1B';
  const switchUrl = 'https://accounts.google.com/AccountChooser' +
    (o.pageUrl ? ('?continue=' + encodeURIComponent(o.pageUrl)) : '');
  const gpcEmail = String(o.gpcEmail || '').trim();
  const advEmail = String(o.advisorEmail || '').trim();
  const contactHtml = (gpcEmail || advEmail)
    ? '<p style="margin:12px 0 0;font-size:13px;color:#5F6368">Need help? Contact ' +
      (gpcEmail ? ('the Graduate Program Coordinator (<a href="mailto:' + uwShellEsc_(gpcEmail) + '">' + uwShellEsc_(gpcEmail) + '</a>)') : '') +
      (gpcEmail && advEmail ? ' or ' : '') +
      (advEmail ? ('the Graduate Program Advisor (<a href="mailto:' + uwShellEsc_(advEmail.split(/[,;\s]+/)[0]) + '">' + uwShellEsc_(advEmail.split(/[,;\s]+/)[0]) + '</a>)') : '') +
      '.</p>'
    : '';
  const htmlOut = HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#F8F8FA;color:#1F2933;line-height:1.5}' +
    'header{background:#4B2E83;color:#fff;padding:16px 24px;border-bottom:4px solid #85754D}' +
    'header .ey{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#E8E3D3;margin-bottom:2px}' +
    'header h1{margin:0;font-size:19px;font-weight:700}' +
    'main{max-width:620px;margin:36px auto;padding:0 16px}' +
    '.box{background:#fff;border:1px solid ' + borderCol + ';border-left:5px solid ' + titleCol + ';border-radius:6px;padding:20px 24px;box-shadow:0 2px 8px rgba(31,41,51,.06)}' +
    '.box h2{margin:0 0 10px;font-size:18px;color:' + titleCol + '}' +
    '.box .callout{background:' + bgCol + ';border:1px solid ' + borderCol + ';border-radius:4px;padding:10px 12px;margin:12px 0;font-size:13.5px}' +
    '.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}' +
    'a.btn{display:inline-flex;align-items:center;padding:8px 14px;border-radius:4px;font-size:13.5px;font-weight:600;text-decoration:none;border:1px solid #4B2E83;background:#4B2E83;color:#fff}' +
    'a.btn.sec{background:#fff;color:#4B2E83}</style></head><body>' +
    '<header><div class="ey">UW Anthropology &middot; TA Allocation</div><h1>' + heading + '</h1></header>' +
    '<main><div class="box"><h2>' + heading + '</h2>' + bodyHtml +
    '<div class="actions">' +
    '<a class="btn" href="' + uwShellEsc_(switchUrl) + '" target="_top" rel="noopener">Switch Google Account</a>' +
    '<a class="btn sec" href="https://accounts.google.com/Logout" target="_top" rel="noopener">Sign Out</a>' +
    '</div>' + contactHtml + '</div></main></body></html>'
  ).setTitle(title);
  if (HtmlService && HtmlService.XFrameOptionsMode && typeof htmlOut.setXFrameOptionsMode === 'function') {
    htmlOut.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  }
  return htmlOut;
}

/**
 * Wave AP7: The Advising To-Dos page lives only in the Graduate Review app. An old TA Allocation
 * link (?view=gpa-todos) shows this short notice with a button to the page. The script also tries
 * to go there by itself; a browser may block that inside the Apps Script frame, so the button is
 * what can be relied on.
 */
function renderAdvisingTodosMovedHtml_(targetUrl) {
  const safeUrl = String(targetUrl || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const htmlOut = HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#F8F8FA;color:#1F2933;line-height:1.5}' +
    'header{background:#4B2E83;color:#fff;padding:16px 24px;border-bottom:4px solid #85754D}' +
    'header h1{margin:0;font-size:19px;font-weight:700}' +
    'main{max-width:620px;margin:36px auto;padding:0 16px}' +
    '.box{background:#fff;border:1px solid #D9D4E3;border-left:5px solid #4B2E83;border-radius:6px;padding:20px 24px}' +
    'a.btn{display:inline-flex;margin-top:8px;padding:8px 14px;border-radius:4px;font-size:13.5px;font-weight:600;text-decoration:none;background:#4B2E83;color:#fff}</style></head><body>' +
    '<header><h1>Advising To-Dos has moved</h1></header>' +
    '<main><div class="box"><p>The Advising To-Dos and meeting notes page is now part of the Graduate Review app. Your notes and to-do items are unchanged.</p>' +
    '<a class="btn" id="movedLink" target="_top" href="' + safeUrl + '">Open Advising To-Dos</a></div></main>' +
    '<script>try{window.top.location.href=document.getElementById("movedLink").href;}catch(e){}</script>' +
    '</body></html>'
  ).setTitle('Advising To-Dos has moved — UW Anthropology');
  if (HtmlService && HtmlService.XFrameOptionsMode && typeof htmlOut.setXFrameOptionsMode === 'function') {
    htmlOut.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  }
  return htmlOut;
}

function doGet(e) {
  const requestStartedAt = Date.now();
  const params = (e && e.parameter) || {};
  const email = getActiveUserEmail_();
  const requestedView = String(params.view || '').toLowerCase().trim();
  // Wave AQ7: the bare app address sends staff to Launch. Everyone else gets the ASE Document page.
  const view = requestedView || (isAdminEmail_(email) ? 'launch' : 'ase-doc');
  const settings = getSettings_();
  const gpcEmail = String(settings.GPC_EMAIL || CONFIG.GPC_EMAIL || 'bmarwick@uw.edu');
  const advEmail = String(settings.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL || 'agp-advisor@uw.edu');

  const appBase = String(settings.APP_URL || CONFIG.APP_URL || '');
  const queryParts = ['view=' + encodeURIComponent(view)];
  if (params.token) queryParts.push('token=' + encodeURIComponent(String(params.token).trim()));
  if (params.cycle) queryParts.push('cycle=' + encodeURIComponent(String(params.cycle).trim()));
  if (params.section) queryParts.push('section=' + encodeURIComponent(String(params.section).trim()));
  if (params.tab) queryParts.push('tab=' + encodeURIComponent(String(params.tab).trim()));
  if (params.email) queryParts.push('email=' + encodeURIComponent(String(params.email).trim()));
  const pageUrl = appBase ? (appBase + '?' + queryParts.join('&')) : '';

  if (!email || !/@uw\.edu$/i.test(email)) {
    return renderTaAuthGateHtml_(
      'UW Google Account Required',
      '<p>Please sign in with your <strong>@uw.edu</strong> Google account to open the UW Anthropology TA Allocation and Academic Student Employee (ASE) Policy portal.</p>' +
      '<div class="callout"><strong>Tip:</strong> If your browser defaults to a personal Gmail account, click <strong>Switch Google Account</strong> below or open this link in a Private/Incognito window and sign in with <code>netid@uw.edu</code>.</div>',
      'Sign In Required — UW Anthropology',
      'warn',
      { pageUrl: pageUrl, gpcEmail: gpcEmail, advisorEmail: advEmail }
    );
  }

  const adminViews = ['launch', 'curation', 'workbench', 'student-profile', 'selftest'];
  if (adminViews.indexOf(view) !== -1 && !isAdminEmail_(email)) {
    // Wave AQ4: one "not available to your role" page, shared with Graduate Review.
    return renderTaRoleGate_(view, email, gpcEmail, advEmail, String(settings.APP_URL || CONFIG.APP_URL || ''));
  }

  // Wave AQ6: a link from Graduate Review carries the person's Advanced choice (adv=1 or adv=0).
  if (params.adv != null) uwShellAdvancedFromLink_(email, params.adv, isAdminEmail_(email));

  // Wave AP7: the Advising To-Dos page now lives only in the Graduate Review app, which checks access itself.
  if (view === 'gpa-todos') {
    const gradReviewBase = String(settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL || '');
    return renderAdvisingTodosMovedHtml_(gradReviewBase + '?view=gpa-todos');
  }

  const activeCycle = settings.ACTIVE_CYCLE_ID;
  const requestedCycle = String((params && params.cycle) || '').trim();
  const viewerIsAdmin = isAdminEmail_(email);
  let cycleId = activeCycle;
  if ((view === 'workbench' || view === 'launch' || view === 'curation' || (view === 'apply' && viewerIsAdmin)) && requestedCycle) {
    let allCycles = [];
    try {
      allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
    } catch (err) {
      allCycles = [];
    }
    TA_REQUEST_CYCLES_ = allCycles;
    const resolved = typeof resolveExistingOrPromotedCycleId_ === 'function'
      ? resolveExistingOrPromotedCycleId_(requestedCycle, allCycles, activeCycle)
      : { cycleId: requestedCycle, promotedFromCycleId: '' };
    cycleId = resolved.cycleId || activeCycle;
  }
  const yearTitle = uwShellYearName_(cycleId);
  const routeMap = {
    'launch':          { file: 'LaunchPage',         title: 'MyAnthGrad (' + yearTitle + ') — TA Allocation' },
    'ase-doc':         { file: 'AseDocPage',         title: 'ASE Document (' + yearTitle + ') — UW Anthropology' },
    'faculty-update':  { file: 'FacultyUpdatePage',  title: 'Faculty Course Update (' + yearTitle + ') — UW Anthropology' },
    'curation':        { file: 'CurationPage',       title: 'ASE Document Editor (' + yearTitle + ') — TA Allocation' },
    'apply':           { file: 'StudentApplyPage',   title: 'TA Application (' + yearTitle + ') — UW Anthropology' },
    'workbench':       { file: 'WorkbenchPage',      title: 'Workbench (' + yearTitle + ') — TA Allocation' },
    'student-profile': { file: 'StudentProfilePage', title: 'Students — UW Anthropology' },
    'my-profile':      { file: 'StudentProfilePage', title: 'My Graduate Profile — UW Anthropology' },
    'offer':           { file: 'OfferConfirmPage',   title: 'Confirm TA Assignment — UW Anthropology' },
    'job-description':      { file: 'JobDescriptionPage',    title: 'TA Job Description — UW Anthropology' },
    'mid-quarter-checkin':  { file: 'MidQuarterCheckInPage', title: 'Mid-Quarter TA Check-In (' + yearTitle + ') — UW Anthropology' },
    'ta-eval-sandbox':      { file: 'TaEvalSandboxPage',     title: 'TA Evaluation (Safe Mode Test) — UW Anthropology' },
    'selftest':        { file: 'SelfTestPage',       title: 'Live Round-Trip Tests — TA Allocation' }
  };

  const target = routeMap[view] || routeMap['ase-doc'];
  const tpl = HtmlService.createTemplateFromFile(target.file);
  const isStudentSelfView = view === 'my-profile';
  const previewEligible = view === 'my-profile' || view === 'apply' || view === 'faculty-update';
  const previewInfo = previewEligible ? resolveStaffPreviewAs_(params.as, email, view) : { active: false, effectiveEmail: email, previewBy: '' };
  TA_CURRENT_STUDENT_SELF_MODE_ = isStudentSelfView;
  TA_CURRENT_PAGE_URL_ = pageUrl;
  tpl.viewName = view;
  tpl.studentSelfMode = isStudentSelfView;
  tpl.previewAsEmail = previewInfo.active ? previewInfo.effectiveEmail : '';
  tpl.isStaffPreview = previewInfo.active;
  tpl.viewerEmail = previewInfo.active ? previewInfo.effectiveEmail : email;
  tpl.isAdmin = (isStudentSelfView || previewInfo.active) ? false : isAdminEmail_(email);
  tpl.cycleId = cycleId;
  tpl.activeCycleId = activeCycle;
  tpl.appBaseUrl = appBase;
  tpl.appUrl = appBase;
  tpl.pageUrl = pageUrl;
  tpl.gradReviewBaseUrl = String(settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL || '');
  tpl.gpcEmail = gpcEmail;
  tpl.advisorEmail = advEmail;
  tpl.token = String((e && e.parameter && e.parameter.token) || '').trim();
  tpl.targetEmail = isStudentSelfView ? email : String(params.email || '');
  if (isStudentSelfView && previewInfo.active) tpl.targetEmail = previewInfo.effectiveEmail;
  tpl.initialSection = String(params.section || '').trim();
  tpl.initialTab = String(params.tab || '').trim();
  // Wave AQ9: staff can add &timing=1 to the address of Launch or Workbench to see where load time goes.
  tpl.showTiming = String(params.timing || '') === '1' && isAdminEmail_(email);
  tpl.requestStartedAt = requestStartedAt;
  // Wave AX Part 3: Inline CacheService bootstrap on Launch/Workbench hit (0 RPCs, 0 sheet reads on warm load!).
  tpl.bootstrapJson = '';
  if ((view === 'launch' || view === 'workbench') && viewerIsAdmin && typeof uwGetViewSnapshot_ === 'function') {
    try {
      const snap = uwGetViewSnapshot_(view, cycleId, email, settings);
      if (snap) tpl.bootstrapJson = uwSafeJsonForScript_(snap);
    } catch (_) {
      tpl.bootstrapJson = '';
    }
  }

  return tpl.evaluate()
    .setTitle(target.title)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Wave AX Part 3: Script-safe JSON serializer for inline <script type="application/json"> bootstrap payloads. */
function uwSafeJsonForScript_(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Wave BI Part 1: Staff-only read-only "Preview As" resolver (?as=<email>).
 * Only authorized GPC/Advisor staff (isAdminEmail_) can preview another @uw.edu user.
 * Non-staff callers always receive active: false and their own email.
 */
function resolveStaffPreviewAs_(rawAs, callerEmail, viewName) {
  const caller = String(callerEmail || '').trim().toLowerCase();
  const target = String(rawAs || '').trim().toLowerCase();
  if (!caller || !target || target === caller) {
    return { active: false, effectiveEmail: caller, previewBy: '' };
  }
  if (!/^[a-z0-9._%+-]+@uw\.edu$/i.test(target)) {
    return { active: false, effectiveEmail: caller, previewBy: '' };
  }
  const staffOk = typeof isAdminEmail_ === 'function' ? isAdminEmail_(caller) : false;
  if (!staffOk) {
    return { active: false, effectiveEmail: caller, previewBy: '' };
  }
  if (viewName && typeof logAudit_ === 'function') {
    try {
      logAudit_('STAFF_PREVIEW_AS', 'UserView', target, '', String(viewName), { previewedBy: caller, targetEmail: target, view: String(viewName) });
    } catch (_) {}
  }
  return { active: true, effectiveEmail: target, previewBy: caller };
}

/**
 * Wave BI Part 1: Staff-only picker directory (students + faculty) for the "Preview as Student or Faculty" modal.
 */
function getStaffPreviewDirectory() {
  const caller = assertUwUser_();
  if (!isAdminEmail_(caller)) {
    throw new Error('Only authorized Graduate Program staff can open Preview As.');
  }
  const settings = getSettings_();
  const studentsMap = {};
  const facultyMap = {};
  const addPerson = function (map, emailRaw, nameRaw, meta) {
    const em = String(emailRaw || '').trim().toLowerCase();
    if (!em || !/@uw\.edu$/i.test(em)) return;
    const nm = String(nameRaw || '').trim();
    if (!map[em]) {
      map[em] = { email: em, name: nm || em.split('@')[0], meta: String(meta || '').trim() };
    } else {
      if (nm && (!map[em].name || map[em].name === em.split('@')[0])) map[em].name = nm;
      if (meta && !map[em].meta) map[em].meta = String(meta).trim();
    }
  };
  try {
    const grData = typeof readGradReviewPublicTables_ === 'function'
      ? readGradReviewPublicTables_(settings, { includeReviews: false, includeFeedback: false, includeRecords: false })
      : null;
    const grStudents = (grData && Array.isArray(grData.students)) ? grData.students : [];
    grStudents.forEach(function (s) {
      const prog = [String(s.Program || '').trim(), String(s.Subfield || '').trim()].filter(Boolean).join(' · ');
      addPerson(studentsMap, s.Email || s.Student_Email, s.Name || s.Student_Name, prog);
      const advEmails = String(s.Advisor_Emails || '').split(/[;,]+/);
      const advNames = String(s.Advisor_Names || s.Advisor || '').split(/[;,]+/);
      advEmails.forEach(function (ae, idx) {
        addPerson(facultyMap, ae, advNames[idx] || '', 'Advisor');
      });
    });
    const grInstructors = (grData && Array.isArray(grData.instructors)) ? grData.instructors : [];
    grInstructors.forEach(function (ins) {
      addPerson(facultyMap, ins.Email || ins.Instructor_Email, ins.Name || ins.Instructor_Name, ins.Role || 'Faculty');
    });
  } catch (_) {}
  try {
    const courses = readTabObjects_(CONFIG.TABS.COURSES) || [];
    courses.forEach(function (c) {
      const raw = String(c.Lead_Instructors || c.Instructor_Email || '').trim();
      const matches = raw.match(/[A-Za-z0-9._%+-]+@uw\.edu/gi) || [];
      matches.forEach(function (m) {
        addPerson(facultyMap, m, '', String(c.Course_Code || 'Course Instructor'));
      });
    });
  } catch (_) {}
  const byName = function (a, b) {
    return String(a.name || a.email).localeCompare(String(b.name || b.email));
  };
  return {
    taAppUrl: String(settings.APP_URL || CONFIG.APP_URL || ''),
    gradReviewUrl: String(settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL || ''),
    students: Object.keys(studentsMap).map(function (k) { return studentsMap[k]; }).sort(byName),
    faculty: Object.keys(facultyMap).map(function (k) { return facultyMap[k]; }).sort(byName)
  };
}

/** The academic years doGet read for this request, if it read them. The banner reuses them. */
let TA_REQUEST_CYCLES_ = null;
var TA_CURRENT_STUDENT_SELF_MODE_ = false;
var TA_CURRENT_PAGE_URL_ = '';

/** The academic years, read once for this request. An unreadable sheet gives an empty list. */
function taRequestCycles_() {
  if (TA_REQUEST_CYCLES_) return TA_REQUEST_CYCLES_;
  let rows = [];
  try {
    rows = readTabObjects_(CONFIG.TABS.CYCLES) || [];
  } catch (err) {
    rows = [];
  }
  TA_REQUEST_CYCLES_ = rows;
  return rows;
}

/** A sheet date (a Date or text) as 'YYYY-MM-DD', or '' when it is blank or not a date. */
function taStripDateIso_(value) {
  if (typeof toIsoDateOrEmpty_ === 'function') return toIsoDateOrEmpty_(value);
  const text = String(value == null ? '' : value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

/** The saved copy of one academic year's schedule dates in Settings, which Launch uses when a date is blank. */
function taStripSavedDates_(settings, yearId) {
  if (settings && settings.CYCLE_SCHEDULES_JSON && typeof parseCycleSchedulesBackup_ === 'function') {
    return parseCycleSchedulesBackup_(settings, yearId) || {};
  }
  return {};
}

/** The dates someone must act by in one academic year: the same two due dates the Launch page shows. */
function taStripDeadlines_(yearRow, savedDates) {
  const facultyReviewDue = taStripDateIso_(yearRow.Faculty_Review_Due) || taStripDateIso_(savedDates.Faculty_Review_Due);
  const applicationsDue = taStripDateIso_(yearRow.App_Due_Date) || taStripDateIso_(savedDates.App_Due_Date);
  return [
    { label: 'Faculty review due', dateIso: facultyReviewDue },
    { label: 'TA applications due', dateIso: applicationsDue }
  ];
}

/**
 * True when today is inside the current quarter's TA evaluation window. Uses Launch's own calculation
 * and the same test as the "Eval Window" chip in Launch's header, so the two never disagree.
 */
function taStripEvaluationOpen_(yearRow, savedDates, todayIso) {
  if (typeof computeAcademicQuarterStatus_ !== 'function') return false;
  const yearAsLaunchReadsIt = Object.assign({}, yearRow, {
    Eval_Launch_AU: taStripDateIso_(yearRow.Eval_Launch_AU) || taStripDateIso_(savedDates.Eval_Launch_AU),
    Eval_Launch_WI: taStripDateIso_(yearRow.Eval_Launch_WI) || taStripDateIso_(savedDates.Eval_Launch_WI),
    Eval_Launch_SP: taStripDateIso_(yearRow.Eval_Launch_SP) || taStripDateIso_(savedDates.Eval_Launch_SP)
  });
  const quarterStatus = computeAcademicQuarterStatus_(todayIso, yearAsLaunchReadsIt);
  return !!quarterStatus.isEvalWindow;
}

/**
 * The year part of the status strip: "Academic year 2027-28", "Planning academic year 2028-29",
 * or "Test academic year 2027-28" when the year id ends in -DRYRUN.
 */
function taStripYearText_(yearId, isPlanningYear) {
  const text = String(yearId || '');
  if (!text) return '';
  if (/-DRYRUN$/i.test(text)) return 'Test academic year ' + text.replace(/-DRYRUN$/i, '');
  return (isPlanningYear ? 'Planning academic year ' : 'Academic year ') + text;
}

/**
 * Wave AQ2: the facts for the status strip under the banner on a TA Allocation page.
 * Quarter and week come from the UW calendar; the academic year and Live or Safe Mode from Settings;
 * the nearest deadline from the viewed year's dates; the evaluation flag from the same rule Launch uses.
 * The academic years are read at most once per request; knownCycles hands over rows the caller already read.
 */
function taStatusStripModel_(settings, cycleId, activeCycleId, knownCycles) {
  const liveYear = String(activeCycleId || settings.ACTIVE_CYCLE_ID || '').trim();
  const viewedYear = String(cycleId || liveYear).trim();
  const calendar = typeof UW_QUARTER_CALENDAR_ !== 'undefined' ? UW_QUARTER_CALENDAR_ : {};
  const todayIso = uwShellTodayIso_();
  const isPlanningYear = !!viewedYear && !!liveYear && viewedYear !== liveYear;
  const cycleRows = knownCycles || taRequestCycles_();
  const viewedCycleRow = cycleRows.find(function (row) {
    return String(row.Cycle_ID || '').trim() === viewedYear;
  }) || { Cycle_ID: viewedYear };
  const safeModeOn = typeof isSafeModeActive_ === 'function'
    ? isSafeModeActive_(settings, viewedCycleRow)
    : false;
  const flags = [];
  let deadlineText = '';
  try {
    const savedDates = taStripSavedDates_(settings, viewedYear);
    if (taStripEvaluationOpen_(viewedCycleRow, savedDates, todayIso)) {
      flags.push('TA evaluation window open');
    }
    deadlineText = uwShellNearestDeadlineText_(taStripDeadlines_(viewedCycleRow, savedDates), todayIso);
  } catch (err) {
    // The banner is still drawn with the quarter, year and mode.
  }
  return {
    quarterText: uwShellQuarterWeek_(calendar, todayIso).text,
    flags: flags,
    yearText: taStripYearText_(viewedYear, isPlanningYear),
    modeText: safeModeOn ? 'Safe Mode (emails go to coordinator only)' : 'Live',
    modeIsSafe: safeModeOn,
    deadlineText: deadlineText
  };
}

/**
 * Wave AQ2: the status strip as HTML for one academic year. Launch and Workbench can change year
 * without reloading, so their data carries a fresh strip and the page swaps it in.
 * Returns null if the strip cannot be built, and the page then keeps the strip it has.
 */
function taStatusStripHtmlFor_(settings, cycleId, knownCycles) {
  try {
    return uwShellStatusStripHtml_(taStatusStripModel_(settings, cycleId, settings.ACTIVE_CYCLE_ID, knownCycles));
  } catch (err) {
    return null;
  }
}

/**
 * Wave AQ9: the browser code for the load-timing readout, or nothing when it was not asked for.
 * Call at the end of a page: <?!= getTaLoadTimingScript_(showTiming, Date.now() - requestStartedAt) ?>.
 * pageBuildMs is how long the server took to build the page up to that point.
 */
function getTaLoadTimingScript_(showTiming, pageBuildMs) {
  if (!showTiming) return '';
  return '<script id="uwLoadTimingScript">' +
    'window.UW_PAGE_BUILD_MS=' + Number(pageBuildMs || 0) + ';' +
    'window.uwShowLoadTiming=' + uwLoadTimingPanel_.toString() + ';' +
  '</script>';
}

/**
 * Runs in the browser (it is sent as text by getTaLoadTimingScript_). Draws a small readout of
 * where the page's load time went. report is the data's loadTiming; the three times are
 * Date.now() readings taken when the data was asked for, when it arrived, and when the page was drawn.
 */
function uwLoadTimingPanel_(report, askedAt, arrivedAt, drawnAt) {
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
  lines.push('OTHER SPREADSHEETS OPENED (already counted in the steps above; reading them is not timed here)');
  (timing.opens || []).forEach(function (open) { lines.push(row(open.label, open.ms, open.reused ? '(reused, not opened again)' : '')); });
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

/** The page name people see for each staff-only view. */
const TA_STAFF_PAGE_NAMES_ = {
  'launch': 'MyAnthGrad',
  'curation': 'ASE Document Editor',
  'workbench': 'Workbench',
  'student-profile': 'Students',
  'selftest': 'Self-Test'
};

/**
 * Wave AQ4: the "not available to your role" page for a staff-only view of TA Allocation.
 */
function renderTaRoleGate_(view, viewerEmail, gpcEmail, advisorEmail, taBase) {
  const firstGpc = parseUwEmailList_(gpcEmail)[0] || '';
  const firstAdvisor = parseUwEmailList_(advisorEmail)[0] || '';
  const pageName = TA_STAFF_PAGE_NAMES_[view] || 'This page';
  const html = uwShellRoleGateHtml_({
    appName: 'TA Allocation',
    pageName: pageName,
    viewerEmail: viewerEmail,
    allowedRoles: 'the Graduate Program Coordinator and the Graduate Program Advisor',
    contacts: [
      { role: 'Graduate Program Coordinator', email: firstGpc },
      { role: 'Graduate Program Advisor', email: firstAdvisor }
    ],
    pageUrl: taBase ? taBase + '?view=' + encodeURIComponent(view) : '',
    homeUrl: taBase ? taBase + '?view=ase-doc' : '',
    homeLabel: 'Open the ASE Document page'
  });
  const htmlOut = HtmlService.createHtmlOutput(html).setTitle(pageName + ' is not available to your role — UW Anthropology');
  if (HtmlService.XFrameOptionsMode && typeof htmlOut.setXFrameOptionsMode === 'function') {
    htmlOut.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  }
  return htmlOut;
}

/**
 * Wave AQ6: called by the Advanced switch in the top banner. Remembers the choice for this person.
 */
function uwSaveAdvancedPreference(on) {
  const email = getActiveUserEmail_();
  if (!isAdminEmail_(email)) throw new Error('Only staff can change the Advanced view.');
  return uwShellWriteAdvanced_(email, on === true);
}

/**
 * Wave AV Part 2: per-person dismissed quiet milestones stored in ScriptProperties
 * keyed by email (zero spreadsheet tab reads).
 */
function taReadDismissedMilestones_(email) {
  const norm = String(email || '').trim().toLowerCase();
  if (!norm || typeof PropertiesService === 'undefined' || !PropertiesService.getScriptProperties) return [];
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('UW_MILESTONES_' + norm);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(function (k) { return String(k || '').trim(); }).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function taWriteDismissedMilestone_(email, key) {
  const norm = String(email || '').trim().toLowerCase();
  const cleanKey = String(key || '').trim().slice(0, 120);
  if (!norm || !cleanKey) return [];
  const cur = taReadDismissedMilestones_(norm);
  if (cur.indexOf(cleanKey) === -1) cur.push(cleanKey);
  const trimmed = cur.slice(-60);
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties) {
      PropertiesService.getScriptProperties().setProperty('UW_MILESTONES_' + norm, JSON.stringify(trimmed));
    }
  } catch (e) {}
  return trimmed;
}

function uwDismissMilestone(key) {
  const email = getActiveUserEmail_();
  if (!isAdminEmail_(email)) throw new Error('Only staff can dismiss milestones.');
  return taWriteDismissedMilestone_(email, key);
}

/**
 * Wave AQ7: on a page that students, TAs or instructors use, staff get one link back to Launch.
 * Call via <?!= renderTaStaffBack_(isAdmin) ?> as the first thing in the body.
 */
function renderTaStaffBack_(isStaff) {
  if (!isStaff) return '';
  const settings = getSettings_();
  const taBase = String(settings.APP_URL || CONFIG.APP_URL || '');
  return uwShellStaffBackHtml_(taBase + '?view=launch', 'MyAnthGrad');
}

/**
 * Shared UW Anthropology Design System CSS injected via <?!= getTaUiStyles_() ?>
 * Provides uniform suite bar, Advanced toggle, accessible tooltips, toasts,
 * modals, workflow badges, steppers, and calm unsaved-edits highlights across
 * all 13 TA Allocation HTML templates without adding extra .html files.
 */
function getTaUiStyles_() {
  return '<style id="uw-shared-ui-styles">' +
    ':root{' +
      '--uw-purple:#4B2E83;--uw-purple-dark:#331F5C;--uw-gold:#85754D;--uw-gold-soft:#B7A57A;' +
      '--uw-bg:#F8F8FA;--uw-surface:#FFFFFF;--uw-tint:#F5F2F9;--uw-gold-tint:#F8F6F0;' +
      '--uw-ink:#1F2933;--uw-muted:#5F6368;--uw-border:#DCD8E6;--rule:#DCD8E6;' +
      '--uw-ok:#1B5E38;--uw-ok-bg:#EDF6F0;--uw-ok-border:#C2DFCE;' +
      '--uw-warn:#7C5200;--uw-warn-bg:#FFF8EB;--uw-warn-border:#E6D3A3;' +
      '--uw-bad:#991B1B;--uw-bad-bg:#FDF0F0;--uw-bad-border:#F5C2C2;' +
    '}' +
    '.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}' +
    '/* Routine vs. Advanced Visibility */' +
    'body:not(.uw-advanced-on) .uw-adv-only{display:none !important}' +
    '/* Viewed vs Active Cycle Banner */' +
    '.uw-cycle-warn-bar{background:#FFF8EB;border-bottom:2px solid #E6D3A3;color:#7C5200;font-size:12.5px;padding:8px 20px}' +
    '.uw-cycle-warn-inner{max-width:1380px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}' +
    '/* Workflow Context Pills & Audience Badges */' +
    '.uw-wf-pill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:3px;font-size:11px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;vertical-align:middle}' +
    '.uw-wf-pill.ta{background:#F5F2F9;color:#4B2E83;border:1px solid #C9BBE0}' +
    '.uw-wf-pill.cf{background:#EDF6F0;color:#1E5631;border:1px solid #B7DEC4}' +
    '.uw-wf-pill.annual{background:#EEF3F9;color:#1B365D;border:1px solid #C2D4EA}' +
    '.uw-wf-pill.advising{background:#F8F6F0;color:#6E5A28;border:1px solid #D8CCA8}' +
    '.uw-help-dot{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:3px;background:#F5F2F9;color:#4B2E83;border:1px solid #C9BBE0;font-size:11px;font-weight:700;cursor:help;vertical-align:middle;margin-left:4px;line-height:1}' +
    '.uw-help-dot:focus-visible{outline:2px solid #85754D;outline-offset:1px}' +
    '/* Accessible Floating Tooltip */' +
    '#uwGlobalTooltip{position:fixed;z-index:99999;max-width:340px;background:#1F2933;color:#fff;padding:8px 11px;border-radius:4px;font-size:12px;line-height:1.45;box-shadow:0 6px 20px rgba(15,23,42,.28);pointer-events:none;opacity:0;transition:opacity .12s;border-left:3px solid #B7A57A;white-space:normal}' +
    '#uwGlobalTooltip.visible{opacity:1}' +
    '/* Unified Toast Stack */' +
    '#uwToastStack{position:fixed;right:18px;bottom:18px;z-index:99990;display:flex;flex-direction:column;gap:8px;max-width:400px;width:calc(100vw - 36px)}' +
    '.uw-toast{background:#fff;color:#1F2933;border:1px solid #DCD8E6;border-left:4px solid #4B2E83;border-radius:4px;padding:11px 14px;box-shadow:0 8px 24px rgba(15,23,42,.16);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:8px;opacity:0;transform:translateY(8px);transition:opacity 150ms ease,transform 150ms ease}' +
    '.uw-toast.is-in{opacity:1;transform:translateY(0)}' +
    '.uw-toast.is-out{opacity:0;transform:translateY(4px)}' +
    '.uw-toast.ok{border-left-color:#1B5E38;background:#EDF6F0}' +
    '.uw-toast.warn{border-left-color:#8A5A00;background:#FFF8EB}' +
    '.uw-toast.bad{border-left-color:#991B1B;background:#FDF0F0}' +
    '.uw-toast-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}' +
    '.uw-toast-close{background:none;border:none;color:#5F6368;cursor:pointer;font-size:16px;line-height:1;padding:0 2px}' +
    '.uw-toast-actions{display:flex;gap:8px;flex-wrap:wrap}' +
    '.uw-toast-actions a,.uw-toast-actions button{display:inline-flex;align-items:center;padding:4px 10px;border-radius:3px;font-size:12px;font-weight:600;text-decoration:none;background:#4B2E83;color:#fff;border:1px solid #4B2E83;cursor:pointer}' +
    '/* Unified Accessible Modal */' +
    '#uwDialogBackdrop{position:fixed;inset:0;z-index:99995;background:rgba(15,23,42,.52);display:none;align-items:center;justify-content:center;padding:16px}' +
    '#uwDialogBackdrop.open{display:flex}' +
    '.uw-dialog{background:#fff;border:1px solid #DCD8E6;border-top:4px solid #4B2E83;border-radius:6px;max-width:480px;width:100%;padding:18px 20px;box-shadow:0 16px 40px rgba(15,23,42,.24)}' +
    '.uw-dialog h3{margin:0 0 8px;font-size:16px;color:#331F5C}' +
    '.uw-dialog p{white-space:pre-line;margin:0 0 12px;font-size:13.5px;color:#1F2933;line-height:1.5}' +
    '.uw-dialog textarea,.uw-dialog input[type="text"]{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #B8B2C8;border-radius:4px;font:inherit;font-size:13.5px;margin-bottom:12px}' +
    '.uw-dialog-btns{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}' +
    '.uw-dialog-btns button{padding:7px 14px;border-radius:4px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;border:1px solid #4B2E83}' +
    '.uw-dialog-btns .uw-btn-sec{background:#fff;color:#4B2E83}' +
    '.uw-dialog-btns .uw-btn-pri{background:#4B2E83;color:#fff}' +
    '.uw-dialog-btns .uw-btn-bad{background:#991B1B;border-color:#991B1B;color:#fff}' +
    '/* Focus Now & Next-Step Cards */' +
    '.uw-focus-card{background:#fff;border:1px solid #C9BBE0;border-left:5px solid #4B2E83;border-radius:6px;padding:14px 18px;margin-bottom:14px;box-shadow:0 2px 8px rgba(75,46,131,.06)}' +
    '.uw-focus-eyebrow{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#85754D;margin-bottom:4px}' +
    '.uw-next-card{background:#EDF6F0;border:1px solid #C2DFCE;border-left:4px solid #1B5E38;border-radius:6px;padding:12px 16px;margin:12px 0;font-size:13.5px;color:#1F2933}' +
    '.uw-next-card strong{color:#1B5E38}' +
    '/* Semantic Numbered Stepper */' +
    '.uw-stepper{display:flex;list-style:none;margin:0 0 16px;padding:0;gap:8px;flex-wrap:wrap}' +
    '.uw-stepper li{flex:1;min-width:130px;display:flex;align-items:center;gap:8px;padding:8px 11px;border:1px solid #DCD8E6;border-radius:4px;background:#fff;font-size:12.5px;color:#5F6368}' +
    '.uw-stepper li .st-num{width:20px;height:20px;border-radius:3px;background:#ECE8F3;color:#4B2E83;font-weight:700;font-size:11.5px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}' +
    '.uw-stepper li[aria-current="step"]{border-color:#4B2E83;background:#F5F2F9;color:#331F5C;font-weight:700}' +
    '.uw-stepper li[aria-current="step"] .st-num{background:#4B2E83;color:#fff}' +
    '.uw-stepper li.is-done{border-color:#C2DFCE;background:#EDF6F0;color:#1B5E38}' +
    '.uw-stepper li.is-done .st-num{background:#1B5E38;color:#fff}' +
    '/* Calm Unsaved Edits Override */' +
    '.uw-dirty-soft{background:#FFF8EB !important;border-left:3px solid #85754D !important}' +
    '/* Missing tag/status utility fixes across Launch, Workbench & Profile */' +
    '.tag.warn{background:#FFF8EB;color:#7C5200;border-color:#E6D3A3}' +
    '.tag.alert{background:#FDF0F0;color:#991B1B;border-color:#F5C2C2}' +
    '.status-line.err{color:#991B1B;font-weight:600}' +
    '.status-line.busy{color:#4B2E83;font-weight:600}' +
    '/* Wave AU Part 1: Unified Participant Header, Validation, Autosave, Error Card & Mobile */' +
    '.uw-part-hdr{background:#4B2E83;color:#fff;padding:14px 20px;border-bottom:4px solid #85754D}' +
    '.uw-part-hdr-inner{max-width:980px;margin:0 auto;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}' +
    '.uw-part-eyebrow{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#E8E3D3;margin-bottom:2px}' +
    '.uw-part-hdr h1{margin:0;font-size:20px;line-height:1.25;color:#fff}' +
    '.uw-part-sub{margin:3px 0 0;font-size:12.5px;color:#E8E3D3}' +
    '.uw-part-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px}' +
    '.uw-part-chip{display:inline-flex;align-items:center;padding:2px 9px;border-radius:4px;font-size:12px;font-weight:600;background:rgba(255,255,255,.15);color:#fff;border:1px solid rgba(255,255,255,.25)}' +
    '.uw-part-chip.is-due{background:#FCF6E8;color:#5C4A22;border-color:#E6D3A3}' +
    '.uw-part-chip.is-late{background:#FDF0F0;color:#991B1B;border-color:#F5C2C2}' +
    '.uw-part-acct{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:#E8E3D3;background:rgba(255,255,255,.12);padding:5px 10px;border-radius:5px;border:1px solid rgba(255,255,255,.2)}' +
    '.uw-part-acct strong{color:#fff}' +
    '.uw-part-acct a{color:#fff;text-decoration:underline;font-weight:600}' +
    '.uw-val-err{display:block;color:#991B1B;font-size:12px;font-weight:600;margin-top:4px}' +
    '.uw-field-invalid{border-color:#991B1B !important;box-shadow:0 0 0 2px rgba(153,27,27,.14)}' +
    '.uw-autosave-stamp{font-size:12px;color:#5F6368;font-weight:600;display:inline-flex;align-items:center;gap:5px}' +
    '.uw-autosave-stamp.is-ok{color:#1B5E38}' +
    '.uw-autosave-stamp.is-warn{color:#7C5200}' +
    '.uw-autosave-stamp.is-bad{color:#991B1B}' +
    '.uw-late-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:4px;font-size:11.5px;font-weight:700;background:#FFF8EB;color:#7C5200;border:1px solid #E6D3A3}' +
    '.uw-err-card{background:#fff;border:1px solid #F5C2C2;border-left:5px solid #991B1B;border-radius:6px;padding:18px 22px;margin:16px 0}' +
    '.uw-err-card.is-warn{border-color:#E6D3A3;border-left-color:#7C5200}' +
    '.uw-err-card h2{margin:0 0 8px;font-size:18px;color:#991B1B}' +
    '.uw-err-card.is-warn h2{color:#7C5200}' +
    '.uw-err-expected{background:#FAF9FC;border:1px solid #DCD8E6;border-radius:4px;padding:9px 12px;margin:10px 0;font-size:13.5px}' +
    '.uw-err-actions{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}' +
    '.uw-err-actions a.uw-err-btn{display:inline-flex;align-items:center;padding:8px 14px;border-radius:4px;font-size:13.5px;font-weight:600;text-decoration:none;border:1px solid #4B2E83;background:#4B2E83;color:#fff}' +
    '.uw-err-actions a.uw-err-btn.sec{background:#fff;color:#4B2E83}' +
    '.uw-open-items{margin:14px 0 0;padding-top:12px;border-top:1px solid #E5E7EB}' +
    '.uw-open-items h3{margin:0 0 8px;font-size:14px;color:#331F5C}' +
    '.uw-open-items ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}' +
    '.uw-open-items li{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 10px;background:#FAF9FC;border:1px solid #DCD8E6;border-radius:4px;font-size:13px}' +
    'button.uw-help-dot{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;min-width:20px;border-radius:50%;border:1px solid #B5A8CF;background:#F5F2F9;color:#4B2E83;font-size:11px;font-weight:700;cursor:pointer;padding:0;margin-left:5px;vertical-align:middle;line-height:1}' +
    'button.uw-help-dot:hover,button.uw-help-dot:focus{background:#4B2E83;color:#fff;outline:2px solid #85754D;outline-offset:1px}' +
    '.uw-table-scroll{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}' +
    '.uw-milestone-card{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;background:#EDF6F0;border:1px solid #C2DFCE;border-left:4px solid #1B5E38;color:#1B5E38;border-radius:6px;padding:10px 14px;margin:10px 0;font-size:13.5px;line-height:1.45;transition:opacity 0.18s ease}' +
    '.uw-milestone-card.is-hiding{opacity:0}' +
    '.uw-milestone-body{flex:1 1 240px;min-width:0}' +
    '.uw-milestone-body strong{color:#154C2D}' +
    '.uw-milestone-sub{font-size:12.5px;color:#2E5940;margin-top:2px}' +
    '.uw-milestone-dismiss{background:none;border:1px solid #B5D6C3;color:#1B5E38;border-radius:4px;padding:3px 9px;font-size:12px;font-weight:600;cursor:pointer;flex-shrink:0}' +
    '.uw-milestone-dismiss:hover{background:#DCF0E3}' +
    '.uw-caught-up{background:#FAF9FC;border:1px solid #DCD8E6;border-left:4px solid #1B5E38;border-radius:6px;padding:12px 15px;font-size:13.5px;color:#1F2933;line-height:1.5}' +
    '.uw-caught-up strong{color:#1B5E38}' +
    '.uw-pacific-greet{font-size:14px;font-weight:700;color:#4B2E83;margin:0 0 6px}' +
    '/* Calm Page-Shaped Skeleton (Wave AV Part 3) */' +
    '.uw-skel-wrap{background:#fff;border:1px solid #DCD8E6;border-radius:6px;padding:18px 20px;margin:12px 0}' +
    '.uw-skel-status{font-size:13.5px;color:#4B2E83;font-weight:600;margin:0 0 14px;display:flex;align-items:center;gap:8px}' +
    '.uw-skel-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:14px}' +
    '.uw-skel-card{border:1px solid #EAE6F2;border-radius:6px;padding:12px 14px;background:#FAF9FC}' +
    '.uw-skel-bar{height:12px;border-radius:4px;background:#E8E5F0;margin:8px 0}' +
    '.uw-skel-bar.w40{width:40%}.uw-skel-bar.w60{width:60%}.uw-skel-bar.w85{width:85%}.uw-skel-bar.h18{height:18px}' +
    '.uw-skel-row{display:grid;grid-template-columns:2fr 1.2fr 0.7fr 1.5fr;gap:12px;padding:10px 0;border-top:1px solid #F0EDF5}' +
    ':focus-visible{outline:3px solid #B7A57A !important;outline-offset:2px !important}' +
    '.uw-print-meta,.uw-print-footer{display:none}' +
    '.uw-char-counter{font-size:11px;color:#7B818C;opacity:0.65;font-weight:400;text-align:right;margin:3px 0 6px;line-height:1.3;font-variant-numeric:tabular-nums;transition:color .18s ease,opacity .18s ease}' +
    '.uw-char-counter.is-focus{opacity:0.88}' +
    '.uw-char-counter.is-near{color:#8A5A00;opacity:1;font-weight:600;font-size:11.5px}' +
    '.uw-char-counter.is-low{opacity:1;font-size:12px}' +
    '.uw-char-counter.is-low span{display:inline-block;color:#991B1B;background:#FEF2F2;border:1px solid #FECACA;border-radius:4px;padding:1px 7px;font-weight:700}' +
    '.uw-cal-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:4px;font-size:11.5px;font-weight:600;color:#EAE3F5;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.28);text-decoration:none;white-space:nowrap}' +
    '.uw-cal-chip:hover{background:rgba(255,255,255,0.22);color:#fff;text-decoration:none}' +
    '#uwOfflineNotice{display:none;position:sticky;top:0;z-index:9990;padding:7px 14px;font-size:12.5px;font-weight:600;text-align:center;background:#FAF6EB;color:#6E4B0A;border-bottom:1px solid #E5D1A0}' +
    '#uwOfflineNotice.is-online{background:#EDF6F0;color:#1B5E38;border-bottom-color:#C2DFCE}' +
    '.uw-preview-banner{position:sticky;top:0;z-index:9985;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 16px;background:#2C223D;color:#F8F4EC;border-bottom:2px solid #B7A57A;font-size:12.5px;line-height:1.4}' +
    '.uw-preview-banner strong{color:#F5E6C4}' +
    '.uw-preview-banner .uw-pv-tag{display:inline-block;padding:1px 7px;border-radius:3px;background:#B7A57A;color:#1F1630;font-size:10.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;margin-right:6px}' +
    '.uw-preview-banner a.uw-pv-exit{display:inline-flex;align-items:center;padding:4px 10px;border-radius:4px;background:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.35);color:#fff;font-size:12px;font-weight:600;text-decoration:none;white-space:nowrap}' +
    '.uw-preview-banner a.uw-pv-exit:hover{background:rgba(255,255,255,0.24);text-decoration:none}' +
    '.uw-missing-pulse{box-shadow:0 0 0 3px rgba(183,165,122,0.75) !important;transition:box-shadow .3s ease}' +
    'fieldset{min-width:0;max-width:100%}' +
    '@media(max-width:720px){.uw-stepper li{min-width:100%}.uw-part-hdr{padding:12px 14px}.uw-part-hdr h1{font-size:18px}.uw-part-acct{width:100%;justify-content:flex-start}.uw-err-actions a.uw-err-btn{width:100%;justify-content:center}button.uw-help-dot{width:28px;height:28px;min-width:28px;font-size:12px}.uw-skel-row{grid-template-columns:1fr 1fr}}' +
    '@media(max-width:680px){html,body{max-width:100%;overflow-x:clip}.btn,button.btn,a.btn,.pf-btn{min-height:40px}input:not([type="checkbox"]):not([type="radio"]),select,textarea{font-size:16px}.uw-stu-trust summary,.uw-stu-support summary{min-height:36px;display:flex;align-items:center;gap:4px}}' +
    '@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto !important}.uw-spin{animation:none !important;border-style:dotted !important}.live-dot-pulse{animation:none !important}*,*::before,*::after{transition-duration:0.01ms !important}}' +
    '@media print{' +
      'body{background:#fff !important;color:#000 !important}' +
      '.uw-cycle-warn-bar,#uwStaffBack,#uwToastStack,#uwGlobalTooltip,#uwDialogBackdrop,.no-print,.uw-no-print,.hdr-actions,.hdr-links,#hdrSwitcherBox,#profileJumpBar,#profileTabBar,#cycleSwitcherBar,.tab-strip,#uwDirtyBar,#wbNextStepCard,#wbMilestonesSlot,#safeModeBanner,.filter-bar,.pf-modal-backdrop,.modal-backdrop,.uw-char-counter,.uw-cal-chip,#uwOfflineNotice,button{display:none !important}' +
      '.uw-print-meta{display:flex !important;justify-content:space-between;align-items:baseline;font-size:11px;color:#374151;border-bottom:1px solid #9CA3AF;padding:0 0 6px;margin:0 0 12px}' +
      '.uw-print-footer{display:block !important;font-size:10.5px;color:#4B5563;border-top:1px solid #9CA3AF;padding:8px 0 0;margin:18px 0 0;text-align:center}' +
      'main{max-width:100% !important;margin:0 !important;padding:0 !important}' +
      '.card,.panel,.summary-card{box-shadow:none !important;break-inside:avoid}' +
      'body:not(.uw-advanced-on) main.sp-tabbed .card[data-sp-tab]:not(.sp-tab-visible){display:block !important}' +
    '}' +
  '</style>';
}

/**
 * Wave AP16: The text shown before an ASE Document is published while something is still open.
 * Returns '' when nothing is open. This function is copied into the shared page script
 * (see getTaUiCommonScript_), so it runs in the browser. Tests call it directly.
 */
function uwAsePublishWarningText_(readiness) {
  var open = readiness || {};
  var pendingRequests = open.pendingRequests || [];
  var missingCourses = open.missingCourses || [];
  var missingCriteria = open.missingCriteria || [];
  if (!pendingRequests.length && !missingCourses.length && !missingCriteria.length) return '';

  var maxShown = 8;
  function listLines(labels) {
    var lines = labels.slice(0, maxShown).map(function (label) { return '• ' + label; });
    if (labels.length > maxShown) lines.push('• and ' + (labels.length - maxShown) + ' more');
    return lines;
  }

  var lines = [];
  if (pendingRequests.length) {
    lines.push(pendingRequests.length === 1
      ? '1 faculty course update is still waiting for your review:'
      : pendingRequests.length + ' faculty course updates are still waiting for your review:');
    lines = lines.concat(listLines(pendingRequests.map(function (request) {
      var course = request.courseCode || 'Unknown course';
      return request.requestedBy ? course + ' (from ' + request.requestedBy + ')' : course;
    })));
    lines.push('');
  }
  if (missingCourses.length) {
    lines.push('Forecast courses that need TAs but are not in Part II:');
    lines = lines.concat(listLines(missingCourses));
    lines.push('');
  }
  if (missingCriteria.length) {
    lines.push('Forecast courses with no eligibility criterion marked "satisfies":');
    lines = lines.concat(listLines(missingCriteria));
    lines.push('');
  }
  lines.push('If you publish now, the document is frozen without these. You can publish a new version later.');
  return lines.join('\n');
}

/**
 * Shared accessible tooltip, toast, modal, and Routine/Advanced session toggle JS.
 * Injected via <?!= getTaUiCommonScript_() ?>.
 */
function getTaUiCommonScript_() {
  return '<script id="uw-shared-ui-script">' +
    '(function(){' +
      'var ADV_KEY="uw_anthro_advanced_mode";' +
      'function ensureShell(){' +
        'if(!document.getElementById("uwGlobalTooltip")){var t=document.createElement("div");t.id="uwGlobalTooltip";t.setAttribute("role","tooltip");document.body.appendChild(t);}' +
        'if(!document.getElementById("uwToastStack")){var s=document.createElement("div");s.id="uwToastStack";s.setAttribute("aria-live","polite");document.body.appendChild(s);}' +
        'if(!document.getElementById("uwDialogBackdrop")){var b=document.createElement("div");b.id="uwDialogBackdrop";b.setAttribute("role","dialog");b.setAttribute("aria-modal","true");b.setAttribute("aria-labelledby","uwDlgTitle");b.setAttribute("aria-describedby","uwDlgBody");b.innerHTML=\'<div class="uw-dialog"><h3 id="uwDlgTitle"></h3><p id="uwDlgBody"></p><div id="uwDlgInputWrap" style="display:none"><textarea id="uwDlgInput" rows="3" aria-label="Additional input"></textarea></div><div class="uw-dialog-btns" id="uwDlgBtns"></div></div>\';document.body.appendChild(b);}' +
      '}' +
      'window.uwSetAdvancedMode=function(on){' +
        'var enabled=!!on;' +
        'document.body.classList.toggle("uw-advanced-on",enabled);' +
        'try{sessionStorage.setItem(ADV_KEY,enabled?"1":"0");}catch(e){}' +
        'var btn=document.getElementById("uwAdvancedToggle");' +
        'if(btn){btn.setAttribute("aria-pressed",enabled?"true":"false");var lbl=btn.querySelector(".uw-adv-lbl");if(lbl)lbl.textContent=enabled?"Advanced: On":"Advanced";}' +
      '};' +
      'window.uwToggleAdvancedMode=function(){window.uwSetAdvancedMode(!document.body.classList.contains("uw-advanced-on"));};' +
      'window.uwToast=function(msg,opts){' +
        'ensureShell();opts=opts||{};var stack=document.getElementById("uwToastStack");' +
        'var el=document.createElement("div");el.className="uw-toast "+(opts.type||"info");' +
        'var closed=false,timerId=null,startedAt=0,remaining=0,pausedHover=false,pausedFocus=false;' +
        'function dismiss(){if(closed)return;closed=true;if(timerId){clearTimeout(timerId);timerId=null;}if(window.uwPrefersReducedMotion&&window.uwPrefersReducedMotion()){if(el.parentNode)el.remove();return;}el.classList.remove("is-in");el.classList.add("is-out");setTimeout(function(){if(el.parentNode)el.remove();},150);}' +
        'var head=document.createElement("div");head.className="uw-toast-head";' +
        'var txt=document.createElement("div");txt.textContent=String(msg||"");' +
        'var cls=document.createElement("button");cls.type="button";cls.className="uw-toast-close";cls.setAttribute("aria-label","Dismiss notification");cls.innerHTML="&times;";cls.onclick=dismiss;' +
        'head.appendChild(txt);head.appendChild(cls);el.appendChild(head);' +
        'var hasUndo=false;' +
        'if(opts.actions&&opts.actions.length){var bar=document.createElement("div");bar.className="uw-toast-actions";opts.actions.forEach(function(a){if(a&&/undo/i.test(String(a.label||"")))hasUndo=true;var node;if(a.href){node=document.createElement("a");node.href=a.href;if(a.newTab){node.target="_blank";node.rel="noopener";}else{node.target="_top";}node.textContent=a.label;}else{node=document.createElement("button");node.type="button";node.textContent=a.label;node.onclick=function(){if(a.onClick)a.onClick();dismiss();};}bar.appendChild(node);});el.appendChild(bar);}' +
        'stack.appendChild(el);' +
        'if(window.uwPrefersReducedMotion&&window.uwPrefersReducedMotion()){el.classList.add("is-in");}else{setTimeout(function(){el.classList.add("is-in");},10);}' +
        'var ms=opts.duration!=null?opts.duration:(opts.undoSeconds!=null?Number(opts.undoSeconds)*1000:(opts.type==="bad"?0:(hasUndo?8000:(opts.actions&&opts.actions.length?0:5500))));' +
        'function startTimer(d){if(closed||d<=0)return;remaining=d;startedAt=Date.now();if(timerId)clearTimeout(timerId);timerId=setTimeout(dismiss,d);}' +
        'function pauseTimer(){if(timerId){clearTimeout(timerId);timerId=null;remaining=Math.max(1500,remaining-(Date.now()-startedAt));}}' +
        'function resumeTimer(){if(!pausedHover&&!pausedFocus&&remaining>0)startTimer(remaining);}' +
        'if(ms>0){' +
          'el.addEventListener("mouseenter",function(){pausedHover=true;pauseTimer();});' +
          'el.addEventListener("mouseleave",function(){pausedHover=false;resumeTimer();});' +
          'el.addEventListener("focusin",function(){pausedFocus=true;pauseTimer();});' +
          'el.addEventListener("focusout",function(){pausedFocus=false;resumeTimer();});' +
          'startTimer(ms);' +
        '}' +
        'return el;' +
      '};' +
      'function openDialog(opts){' +
        'ensureShell();return new Promise(function(resolve){' +
          'var prevFocus=document.activeElement;' +
          'var bd=document.getElementById("uwDialogBackdrop");' +
          'document.getElementById("uwDlgTitle").textContent=opts.title||"Confirm Action";' +
          'document.getElementById("uwDlgBody").textContent=opts.message||"";' +
          'var iw=document.getElementById("uwDlgInputWrap");var inp=document.getElementById("uwDlgInput");' +
          'if(opts.mode==="prompt"){iw.style.display="block";inp.value=opts.defaultValue||"";inp.placeholder=opts.placeholder||"";inp.setAttribute("aria-label",opts.title||"Input");}else{iw.style.display="none";}' +
          'var btns=document.getElementById("uwDlgBtns");btns.innerHTML="";' +
          'function close(val){bd.classList.remove("open");document.removeEventListener("keydown",onKey);if(prevFocus&&typeof prevFocus.focus==="function"){try{prevFocus.focus();}catch(e){}}resolve(val);}' +
          'function onKey(ev){' +
            'if(ev.key==="Escape"){ev.preventDefault();close(opts.mode==="prompt"?null:false);return;}' +
            'if(ev.key==="Tab"){' +
              'var f=Array.prototype.slice.call(bd.querySelectorAll("button,textarea,input,a[href]")).filter(function(el){return !el.disabled&&el.offsetParent!==null;});' +
              'if(!f.length)return;' +
              'var first=f[0],last=f[f.length-1];' +
              'if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus();}' +
              'else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus();}' +
            '}' +
          '}' +
          'document.addEventListener("keydown",onKey);' +
          'var cancelBtn=null;' +
          'if(opts.mode!=="alert"){' +
            'cancelBtn=document.createElement("button");cancelBtn.type="button";cancelBtn.className="uw-btn-sec";cancelBtn.textContent=opts.cancelText||"Cancel";cancelBtn.onclick=function(){close(opts.mode==="prompt"?null:false);};btns.appendChild(cancelBtn);' +
          '}' +
          'var ok=document.createElement("button");ok.type="button";ok.className=opts.danger?"uw-btn-bad":"uw-btn-pri";ok.textContent=opts.okText||(opts.mode==="alert"?"OK":"Confirm");' +
          'ok.onclick=function(){close(opts.mode==="prompt"?inp.value:true);};btns.appendChild(ok);' +
          'bd.classList.add("open");(opts.mode==="prompt"?inp:(opts.danger&&cancelBtn?cancelBtn:ok)).focus();' +
        '});' +
      '}' +
      'window.uwConfirm=function(opts){return openDialog(Object.assign({mode:"confirm"},typeof opts==="string"?{message:opts}:opts));};' +
      'window.uwPrompt=function(opts){return openDialog(Object.assign({mode:"prompt"},typeof opts==="string"?{message:opts}:opts));};' +
      'window.uwAlert=function(opts){return openDialog(Object.assign({mode:"alert"},typeof opts==="string"?{message:opts}:opts));};' +
      // Wave AP16: every Publish button asks the server what is still open, and needs "Publish anyway" if anything is.
      'window.uwAsePublishWarningText=' + uwAsePublishWarningText_.toString() + ';' +
      'window.uwConfirmAsePublish=function(cycleId){return new Promise(function(resolve){' +
        'google.script.run.withSuccessHandler(function(readiness){' +
          'var text=window.uwAsePublishWarningText(readiness);' +
          'if(!text){resolve(true);return;}' +
          'window.uwConfirm({title:"Publish with open items?",message:text,okText:"Publish anyway",cancelText:"Go back"}).then(resolve);' +
        '}).withFailureHandler(function(e){' +
          'window.uwToast("Nothing was published. The check for open requests and coverage gaps failed: "+(e&&e.message?e.message:e),{type:"bad"});' +
          'resolve(false);' +
        '}).getAsePublishReadiness(cycleId||null);' +
      '});};' +
      // Wave AQ5: one status-label map, shared with Graduate Review.
      uwShellHumanStatusJs_() +
      'window.uwYearName=function(id){var s=String(id||"");return /-DRYRUN$/i.test(s)?s.replace(/-DRYRUN$/i,"")+" (test)":s;};' +
      'window.uwFormatLocalTime=function(v){var d=v instanceof Date?v:(v?new Date(v):new Date());if(isNaN(d.getTime()))return "";try{return d.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",hour12:true});}catch(e){var h=d.getHours(),m=String(d.getMinutes()).padStart(2,"0");return (h%12||12)+":"+m+" "+(h>=12?"PM":"AM");}};' +
      'window.uwPrefersReducedMotion=function(){try{return !!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);}catch(e){return false;}};' +
      'window.uwScrollIntoView=function(el,opts){if(!el||typeof el.scrollIntoView!=="function")return;var o=Object.assign({block:"nearest"},opts||{});o.behavior=window.uwPrefersReducedMotion()?"auto":(o.behavior||"smooth");try{el.scrollIntoView(o);}catch(e){el.scrollIntoView();}};' +
      'window.uwScrollTo=function(opts){if(typeof window.scrollTo!=="function")return;var o=Object.assign({top:0},opts||{});o.behavior=window.uwPrefersReducedMotion()?"auto":(o.behavior||"smooth");try{window.scrollTo(o);}catch(e){window.scrollTo(0,o.top||0);}};' +
      'window.__UW_DISMISSED_MILESTONES__=' + (function () { try { return JSON.stringify(taReadDismissedMilestones_(typeof getActiveUserEmail_ === 'function' ? getActiveUserEmail_() : '')).replace(/</g, '\\u003c'); } catch (e) { return '[]'; } })() + ';' +
      'window.uwIsMilestoneDismissed=function(key){var k=String(key||"").trim();return !k||(window.__UW_DISMISSED_MILESTONES__||[]).indexOf(k)!==-1;};' +
      'window.uwDismissMilestone=function(key,btn){var k=String(key||"").trim();if(!k)return;if(!Array.isArray(window.__UW_DISMISSED_MILESTONES__))window.__UW_DISMISSED_MILESTONES__=[];if(window.__UW_DISMISSED_MILESTONES__.indexOf(k)===-1)window.__UW_DISMISSED_MILESTONES__.push(k);var card=btn&&btn.closest?btn.closest(".uw-milestone-card"):document.querySelector(".uw-milestone-card[data-milestone-key=\\""+k.replace(/"/g,"")+"\\"]");if(card){if(window.uwPrefersReducedMotion()){card.remove();}else{card.classList.add("is-hiding");setTimeout(function(){if(card&&card.parentNode)card.remove();},180);}}try{if(typeof google!=="undefined"&&google.script&&google.script.run){google.script.run.withFailureHandler(function(){}).uwDismissMilestone(k);}}catch(e){}};' +
      'window.uwMilestoneCardHtml=function(key,opts){var k=String(key||"").trim();if(!k||window.uwIsMilestoneDismissed(k))return "";var o=opts||{};var esc=function(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\'/g,"&#39;");};return "<div class=\\"uw-milestone-card\\" role=\\"status\\" data-milestone-key=\\""+esc(k)+"\\"><div class=\\"uw-milestone-body\\"><strong>&#10003; "+esc(o.title||"Milestone reached")+"</strong>"+(o.detail?("<div class=\\"uw-milestone-sub\\">"+esc(o.detail)+"</div>"):"")+"</div><button type=\\"button\\" class=\\"uw-milestone-dismiss\\" onclick=\\"uwDismissMilestone(this.closest(\'.uw-milestone-card\').dataset.milestoneKey,this)\\" aria-label=\\"Dismiss milestone\\">Dismiss</button></div>";};' +
      'window.uwPlainError=function(err,action){var raw=(err&&err.message)?String(err.message):String(err||"");var clean=raw.replace(/^Error:\\s*/i,"").trim();var act=String(action||"complete that step").trim();var plain="";if(/not authorized|permission|access denied|only staff|only the|sign in/i.test(clean)){plain="You do not have permission to "+act+". Switch to your UW staff account or ask the Graduate Program Coordinator.";}else if(/network|failed to fetch|deadline|timeout|timed out|unavailable|service error|server error|internal error|script function|too many simultaneous/i.test(clean)){plain="Could not "+act+" right now because Google did not respond in time. Please try again in a moment.";}else if(/lock|concurrent|another user|busy/i.test(clean)){plain="Could not "+act+" because another update is finishing. Please wait a few seconds and try again.";}else if(/too many|rate limit|quota/i.test(clean)){plain="Too many requests in a short time. Please wait a minute and try to "+act+" again.";}else if(clean&&clean.length<=220&&!/typeerror|referenceerror|syntaxerror|exception:|cannot read|cannot set|undefined|stack|spreadsheet|getrange|http\\s*5\\d\\d|json/i.test(clean)){plain=clean;}else{plain="Could not "+act+". Please try again, or refresh the page if it keeps happening.";}var advOn=!!(document.body&&document.body.classList.contains("uw-advanced-on"));if(advOn&&clean&&clean!==plain){return plain+" (Technical detail: "+clean.slice(0,180)+")";}return plain;};' +
      'window.uwPacificGreeting=function(rawName){var hr=12;try{hr=Number(new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",hour12:false}).format(new Date()));if(isNaN(hr))hr=new Date().getHours();}catch(e){hr=new Date().getHours();}var part=hr<12?"Good morning":(hr<17?"Good afternoon":"Good evening");var s=String(rawName||"").trim();var first="";if(s&&s.indexOf("@")===-1){if(s.indexOf(",")!==-1){s=s.split(",").slice(1).join(" ").trim();}s=s.replace(/^(?:prof(?:essor)?\\.?|dr\\.?|mr\\.?|mrs\\.?|ms\\.?|mx\\.?)\\s+/i,"").trim();first=(s.split(/\\s+/)[0]||"").replace(/^[,;:\\s]+|[,;:\\s]+$/g,"");}return first?(part+", "+first+"."):(part+".");};' +
      'window.uwParseDeadlineIso=function(raw){' +
        'var s=String(raw||"").trim();if(!s)return "";' +
        'var mIso=s.match(/\\b(20\\d{2}-\\d{2}-\\d{2})\\b/);if(mIso)return mIso[1];' +
        'var mon={jan:"01",feb:"02",mar:"03",apr:"04",may:"05",jun:"06",jul:"07",aug:"08",sep:"09",oct:"10",nov:"11",dec:"12"};' +
        'var mMd=s.match(/\\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?\\s+(\\d{1,2}),?\\s+(20\\d{2})\\b/i);' +
        'if(mMd){var mm=mon[mMd[1].slice(0,3).toLowerCase()];if(mm)return mMd[3]+"-"+mm+"-"+String(parseInt(mMd[2],10)).padStart(2,"0");}' +
        'return "";' +
      '};' +
      'window.uwDeadlineCountdown=function(isoDate){' +
        'if(!isoDate||!/^\\d{4}-\\d{2}-\\d{2}$/.test(isoDate))return null;' +
        'var todayIso="";try{todayIso=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}catch(e){todayIso=new Date().toISOString().slice(0,10);}' +
        'var p1=todayIso.split("-").map(Number),p2=isoDate.split("-").map(Number);' +
        'var diff=Math.round((Date.UTC(p2[0],p2[1]-1,p2[2])-Date.UTC(p1[0],p1[1]-1,p1[2]))/86400000);' +
        'var rel=diff===0?"today":(diff===1?"tomorrow":(diff>1?("in "+diff+" days"):(diff===-1?"yesterday":((-diff)+" days ago"))));' +
        'return {days:diff,text:rel,isPast:diff<0};' +
      '};' +
      'window.uwBuildGcalDeadlineUrl=function(isoDate,titleText){' +
        'if(!isoDate||!/^\\d{4}-\\d{2}-\\d{2}$/.test(isoDate))return "";' +
        'var p=isoDate.split("-").map(Number);' +
        'var start=isoDate.replace(/-/g,"");' +
        'var nx=new Date(Date.UTC(p[0],p[1]-1,p[2]+1));' +
        'var end=String(nx.getUTCFullYear())+String(nx.getUTCMonth()+1).padStart(2,"0")+String(nx.getUTCDate()).padStart(2,"0");' +
        'return "https://calendar.google.com/calendar/render?action=TEMPLATE&text="+encodeURIComponent(String(titleText||document.title||"UW Anthropology Deadline"))+"&dates="+start+"/"+end+"&details="+encodeURIComponent("Deadline reminder for UW Department of Anthropology.");' +
      '};' +
      'window.uwSetParticipantHeader=function(info){' +
        'if(!info)return;' +
        'var pEl=document.getElementById("uwPartPeriod");' +
        'if(pEl&&info.period!==undefined){pEl.textContent=String(info.period||"");pEl.style.display=info.period?"":"none";}' +
        'var dEl=document.getElementById("uwPartDeadline");' +
        'if(dEl&&info.deadline!==undefined){' +
          'var rawD=String(info.deadline||"").trim();' +
          'var isoD=window.uwParseDeadlineIso(info.deadlineIso||rawD);' +
          'var cd=isoD?window.uwDeadlineCountdown(isoD):null;' +
          'var dispD=rawD;' +
          'if(rawD&&cd&&!/\\b(today|tomorrow|yesterday|days? ago|in \\d+ days?)\\b/i.test(rawD)&&Math.abs(cd.days)<=180){dispD=rawD+" · "+cd.text;}' +
          'dEl.textContent=dispD;' +
          'dEl.style.display=dispD?"":"none";' +
          'var late=!!(info.isLate||(cd&&cd.isPast));' +
          'dEl.classList.toggle("is-late",late);' +
          'dEl.classList.toggle("is-due",!late&&!!dispD);' +
          'var chipsBox=dEl.parentNode;' +
          'if(chipsBox){' +
            'var oldCal=chipsBox.querySelector(".uw-cal-chip");if(oldCal)oldCal.remove();' +
            'if(isoD&&cd&&cd.days>=0&&cd.days<=180){' +
              'var calA=document.createElement("a");calA.className="uw-cal-chip";calA.target="_blank";calA.rel="noopener noreferrer";' +
              'calA.href=window.uwBuildGcalDeadlineUrl(isoD,info.calendarTitle||document.title||"UW Anthropology Deadline");' +
              'calA.setAttribute("data-tip","Save this deadline as an all-day reminder in Google Calendar.");' +
              'calA.textContent="+ Calendar";chipsBox.appendChild(calA);' +
            '}' +
          '}' +
        '}' +
        'var sEl=document.getElementById("uwPartSubtitle");' +
        'if(sEl&&info.subtitle!==undefined){sEl.textContent=String(info.subtitle||"");sEl.style.display=info.subtitle?"":"none";}' +
      '};' +
      'window.uwClearFieldErrors=function(root){' +
        'var r=root||document;' +
        'r.querySelectorAll(".uw-field-invalid").forEach(function(el){el.classList.remove("uw-field-invalid");el.removeAttribute("aria-invalid");});' +
        'r.querySelectorAll(".uw-val-err[data-uw-auto]").forEach(function(el){el.remove();});' +
      '};' +
      'window.uwShowFieldError=function(el,msgOrBox,maybeMsg){' +
        'var box=(maybeMsg!==undefined&&msgOrBox&&typeof msgOrBox==="object")?msgOrBox:null;' +
        'var msg=maybeMsg!==undefined?maybeMsg:msgOrBox;' +
        'if(box){box.textContent=String(msg||"Required");box.classList.add("show");}' +
        'if(!el)return;' +
        'el.classList.add("uw-field-invalid");el.setAttribute("aria-invalid","true");' +
        'if(!box){' +
          'var eid=(el.id||"fld")+"_uw_err";' +
          'var err=document.getElementById(eid);' +
          'if(!err){err=document.createElement("span");err.id=eid;err.className="uw-val-err";err.setAttribute("data-uw-auto","1");err.setAttribute("role","alert");if(el.parentNode)el.parentNode.insertBefore(err,el.nextSibling);}' +
          'err.textContent=String(msg||"Required");' +
          'var prev=(el.getAttribute("aria-describedby")||"").split(/\\s+/).filter(Boolean);' +
          'if(prev.indexOf(eid)===-1){prev.push(eid);el.setAttribute("aria-describedby",prev.join(" "));}' +
        '}' +
        'if(typeof el.focus==="function"){try{el.focus();}catch(e){}}' +
      '};' +
      'window.uwRenderParticipantError=function(containerId,errObj){' +
        'var box=typeof containerId==="string"?document.getElementById(containerId):containerId;' +
        'if(!box)return;' +
        'var e=errObj||{};' +
        'var esc=function(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");};' +
        'var sw=e.switchUrl||"https://accounts.google.com/AccountChooser";' +
        'var so=e.signOutUrl||"https://accounts.google.com/Logout";' +
        'var isWarn=e.code==="not_signed_in"||e.code==="wrong_account";' +
        'var expHtml=(e.expectedRole||e.expectedMasked)?("<div class=\\"uw-err-expected\\"><strong>Expected account:</strong> "+esc(e.expectedRole||"Assigned UW account")+(e.expectedMasked?(" ("+esc(e.expectedMasked)+")"):"")+(e.viewerEmail?("<br><span style=\\"color:#5F6368\\">Currently signed in as: <strong>"+esc(e.viewerEmail)+"</strong></span>"):"")+"</div>"):"";' +
        'var cParts=[];' +
        'if(e.gpcEmail)cParts.push("Graduate Program Coordinator (<a href=\\"mailto:"+esc(e.gpcEmail)+"\\">"+esc(e.gpcEmail)+"</a>)");' +
        'if(e.advisorEmail){var firstAdv=String(e.advisorEmail).split(/[,;\\s]+/)[0];if(firstAdv)cParts.push("Graduate Program Advisor (<a href=\\"mailto:"+esc(firstAdv)+"\\">"+esc(firstAdv)+"</a>)");}' +
        'var contactHtml=cParts.length?("<p style=\\"margin:10px 0 0;font-size:13px;color:#5F6368\\">Need help? Contact "+cParts.join(" or ")+", or <button type=\\"button\\" style=\\"background:none;border:none;padding:0;color:#4B2E83;font:inherit;font-weight:600;text-decoration:underline;cursor:pointer\\" onclick=\\"if(window.uwOpenIssueReport)window.uwOpenIssueReport({category:\'Page didn\\\'t load\'})\\">report a problem</button>.</p>"):"";' +
        'var items=Array.isArray(e.openItems)?e.openItems:[];' +
        'var openHtml=e.viewerEmail?("<div class=\\"uw-open-items\\"><h3>Your open items ("+esc(e.viewerEmail)+")</h3>"+(items.length?("<ul>"+items.map(function(it){return "<li><div><strong>"+esc(it.label)+"</strong>"+(it.detail?(" <span style=\\"color:#5F6368\\">&middot; "+esc(it.detail)+"</span>"):"")+"</div><a href=\\""+esc(it.href)+"\\" target=\\"_top\\" style=\\"color:#4B2E83;font-weight:600\\">Open &rarr;</a></li>";}).join("")+"</ul>"):"<p style=\\"margin:0;font-size:13px;color:#5F6368\\">No open TA Allocation items were found for this account.</p>")+"</div>"):"";' +
        'box.innerHTML="<div class=\\"uw-err-card"+(isWarn?" is-warn":"")+"\\" role=\\"alert\\">" +' +
          '"<h2>"+esc(e.title||"Cannot open this link")+"</h2>" +' +
          '"<p style=\\"margin:0 0 8px\\">"+esc(e.message||"This link is not valid for your account or has expired.")+"</p>" +' +
          'expHtml +' +
          '"<div class=\\"uw-err-actions\\"><a class=\\"uw-err-btn\\" href=\\""+esc(sw)+"\\" target=\\"_top\\" rel=\\"noopener\\">Switch Google Account</a><a class=\\"uw-err-btn sec\\" href=\\""+esc(so)+"\\" target=\\"_top\\" rel=\\"noopener\\">Sign Out</a></div>" +' +
          'contactHtml + openHtml + "</div>";' +
      '};' +
      'function initTooltips(){' +
        'ensureShell();var tip=document.getElementById("uwGlobalTooltip");var activeEl=null;var tipW=240,tipH=48;' +
        'function position(rect,cx,cy){' +
          'var tw=tipW||240,th=tipH||48,vw=window.innerWidth,vh=window.innerHeight;' +
          'var x=(cx!=null?cx+14:(rect.left+rect.width/2-tw/2));' +
          'var y=(cy!=null?cy+16:(rect.bottom+8));' +
          'if(x+tw>vw-10)x=vw-tw-10;if(x<10)x=10;' +
          'if(y+th>vh-10)y=(cy!=null?cy-th-14:rect.top-th-8);if(y<10)y=10;' +
          'tip.style.left=x+"px";tip.style.top=y+"px";' +
        '}' +
        'function show(el,ev){' +
          'var txt=el.getAttribute("data-tip");if(!txt)return;' +
          'var advTxt=el.getAttribute("data-tip-adv");' +
          'if(advTxt&&document.body.classList.contains("uw-advanced-on"))txt=txt+"\\n\\n"+advTxt;' +
          'if(activeEl&&activeEl!==el){var pr=(activeEl.getAttribute("aria-describedby")||"").split(/\\s+/).filter(function(id){return id&&id!=="uwGlobalTooltip";});if(pr.length)activeEl.setAttribute("aria-describedby",pr.join(" "));else if(activeEl.removeAttribute)activeEl.removeAttribute("aria-describedby");}' +
          'activeEl=el;tip.textContent=txt;tip.classList.add("visible");tipW=tip.offsetWidth||240;tipH=tip.offsetHeight||48;' +
          'var cur=(el.getAttribute("aria-describedby")||"").split(/\\s+/).filter(Boolean);if(cur.indexOf("uwGlobalTooltip")===-1){cur.push("uwGlobalTooltip");el.setAttribute("aria-describedby",cur.join(" "));}' +
          'position(el.getBoundingClientRect(),ev&&ev.clientX,ev&&ev.clientY);' +
        '}' +
        'function hide(){if(activeEl){var pr=(activeEl.getAttribute("aria-describedby")||"").split(/\\s+/).filter(function(id){return id&&id!=="uwGlobalTooltip";});if(pr.length)activeEl.setAttribute("aria-describedby",pr.join(" "));else if(activeEl.removeAttribute)activeEl.removeAttribute("aria-describedby");activeEl=null;}tip.classList.remove("visible");}' +
        'document.addEventListener("mouseover",function(ev){var el=ev.target&&ev.target.closest?ev.target.closest("[data-tip]"):null;if(el)show(el,ev);});' +
        'document.addEventListener("mousemove",function(ev){if(activeEl&&tip.classList.contains("visible"))position(null,ev.clientX,ev.clientY);});' +
        'document.addEventListener("mouseout",function(ev){if(activeEl&&(!ev.relatedTarget||!activeEl.contains(ev.relatedTarget)))hide();});' +
        'document.addEventListener("focusin",function(ev){var el=ev.target&&ev.target.closest?ev.target.closest("[data-tip]"):null;if(el)show(el,null);});' +
        'document.addEventListener("focusout",function(){hide();});' +
        'document.addEventListener("click",function(ev){var btn=ev.target&&ev.target.closest?ev.target.closest("button.uw-help-dot[data-tip]"):null;if(btn){ev.preventDefault();if(activeEl===btn&&tip.classList.contains("visible"))hide();else show(btn,null);}else if(activeEl&&activeEl.matches&&activeEl.matches("button.uw-help-dot")&&!activeEl.contains(ev.target)){hide();}});' +
        'document.addEventListener("keydown",function(ev){if(ev.key==="Escape")hide();});' +
      '}' +
      'window.uwSafeHref=function(u,opts){' +
        'var s=String(u==null?"":u).trim();' +
        'if(!s||/[\\u0000-\\u001f\\u007f\\s"\'<>]/.test(s))return "";' +
        'if(opts&&opts.googleDocsOnly)return /^https:\\/\\/(docs|drive)\\.google\\.com\\//i.test(s)?s:"";' +
        'if(/^https:\\/\\//i.test(s))return s;' +
        'if(opts&&opts.allowMailto&&/^mailto:/i.test(s))return s;' +
        'return "";' +
      '};' +
      'window.uwPacificPrintStamp=function(){' +
        'try{return new Date().toLocaleString("en-US",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",hour12:true,timeZone:"America/Los_Angeles"})+" PT";}' +
        'catch(e){return new Date().toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});}' +
      '};' +
      'window.uwPrintPage=function(titleText,confLabel){' +
        'var mainEl=document.querySelector("main")||document.body;' +
        'var nowStr=window.uwPacificPrintStamp();' +
        'var hdr=document.getElementById("uwPrintHeader");' +
        'if(!hdr){hdr=document.createElement("div");hdr.id="uwPrintHeader";hdr.className="uw-print-meta";mainEl.insertBefore(hdr,mainEl.firstChild);}' +
        'hdr.textContent="";var s1=document.createElement("strong");s1.textContent=String(titleText||document.title||"UW Anthropology");var s2=document.createElement("span");s2.textContent="Printed "+nowStr;hdr.appendChild(s1);hdr.appendChild(s2);' +
        'var ftr=document.getElementById("uwPrintFooter");' +
        'if(!ftr){ftr=document.createElement("div");ftr.id="uwPrintFooter";ftr.className="uw-print-footer";mainEl.appendChild(ftr);}' +
        'ftr.textContent=String(confLabel||"Confidential: FERPA")+" · UW Department of Anthropology · Printed "+nowStr;' +
        'window.print();' +
      '};' +
      'window.uwFlashCopiedBtn=function(btn,label){' +
        'if(!btn)return;' +
        'var orig=btn.getAttribute("data-uw-orig-lbl");' +
        'if(!orig){orig=btn.textContent;btn.setAttribute("data-uw-orig-lbl",orig);}' +
        'if(btn.offsetWidth>0)btn.style.minWidth=btn.offsetWidth+"px";' +
        'btn.textContent=String(label||"✓ Copied");' +
        'clearTimeout(btn._uwCopyTimer);' +
        'btn._uwCopyTimer=setTimeout(function(){btn.textContent=btn.getAttribute("data-uw-orig-lbl")||orig;btn.style.minWidth="";},2000);' +
      '};' +
      'window.uwFocusFirstMissing=function(el,count,summaryEl){' +
        'if(summaryEl&&count>0){summaryEl.textContent=(count===1?"1 item still needs an answer above.":(count+" items still need an answer above."));summaryEl.style.display="block";}' +
        'if(!el)return;' +
        'if(typeof window.uwScrollIntoView==="function")window.uwScrollIntoView(el,{block:"center"});' +
        'else if(typeof el.scrollIntoView==="function")el.scrollIntoView({behavior:"auto",block:"center"});' +
        'el.classList.add("uw-missing-pulse");' +
        'setTimeout(function(){el.classList.remove("uw-missing-pulse");},2200);' +
        'if(typeof el.focus==="function"){try{el.focus({preventScroll:true});}catch(e){try{el.focus();}catch(_){}}}' +
      '};' +
      'window.uwAutoGrowTextarea=function(el){' +
        'if(!el||el.tagName!=="TEXTAREA"||el.getAttribute("data-no-autogrow")==="1")return;' +
        'var maxH=420;el.style.height="auto";' +
        'var sh=el.scrollHeight||0;if(sh<=0)return;' +
        'if(sh>maxH){el.style.height=maxH+"px";el.style.overflowY="auto";}else{el.style.height=sh+"px";el.style.overflowY="hidden";}' +
      '};' +
      'window.uwRenderPreviewBanner=function(opts){' +
        'var o=opts||{};if(!o.email||!document.body)return;' +
        'var old=document.getElementById("uwStaffPreviewBanner");if(old)old.remove();' +
        'var bar=document.createElement("div");bar.id="uwStaffPreviewBanner";bar.className="uw-preview-banner";bar.setAttribute("role","status");' +
        'var esc=function(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\'/g,"&#39;");};' +
        'var who=o.name?(esc(o.name)+" ("+esc(o.email)+")"):esc(o.email);' +
        'var exitHref=String(o.exitUrl||"").trim();' +
        'var exitHtml=(/^https?:\\/\\//i.test(exitHref)||exitHref.charAt(0)==="?")?("<a class=\\"uw-pv-exit\\" target=\\"_top\\" href=\\""+esc(exitHref)+"\\">Exit preview</a>"):"";' +
        'bar.innerHTML="<div><span class=\\"uw-pv-tag\\">Read-Only Preview</span>Viewing as <strong>"+who+"</strong>"+(o.roleLabel?(" &middot; "+esc(o.roleLabel)):"")+" &mdash; No changes can be saved or emailed.</div>"+exitHtml;' +
        'document.body.insertBefore(bar,document.body.firstChild);' +
      '};' +
      'window.uwInitOfflineBanner=function(){' +
        'if(typeof window==="undefined"||window.__uwOfflineBound)return;' +
        'window.__uwOfflineBound=true;' +
        'function getBar(){var b=document.getElementById("uwOfflineNotice");if(!b&&document.body){b=document.createElement("div");b.id="uwOfflineNotice";b.setAttribute("role","status");b.setAttribute("aria-live","polite");document.body.insertBefore(b,document.body.firstChild);}return b;}' +
        'window.addEventListener("offline",function(){var b=getBar();if(!b)return;b.className="";b.textContent="Connection paused — your writing is safe in this browser; reconnect to submit.";b.style.display="block";});' +
        'window.addEventListener("online",function(){var b=getBar();if(!b||b.style.display==="none")return;b.className="is-online";b.textContent="✓ Back online — ready to save or submit.";setTimeout(function(){if(b)b.style.display="none";},3200);});' +
      '};' +
      'window.uwUpdateCharCounter=function(el){' +
        'if(!el||!el._uwCounterEl)return;' +
        'window.uwAutoGrowTextarea(el);' +
        'var max=parseInt(el.getAttribute("maxlength"),10);' +
        'if(!max||max<=0)return;' +
        'var len=(el.value||"").length;' +
        'var rem=Math.max(0,max-len);' +
        'var lowT=Math.min(100,Math.max(20,Math.round(max*0.05)));' +
        'var nearT=Math.min(400,Math.max(75,Math.round(max*0.15)));' +
        'var state=rem<=lowT?"low":(rem<=nearT?"near":"ok");' +
        'var c=el._uwCounterEl;' +
        'var prevState=c.getAttribute("data-state")||"";' +
        'c.setAttribute("data-state",state);' +
        'var isFocused=document.activeElement===el;' +
        'c.className="uw-char-counter"+(state==="low"?" is-low":(state==="near"?" is-near":(isFocused?" is-focus":"")));' +
        'if(state!==prevState&&(state==="near"||state==="low"))c.setAttribute("aria-live","polite");' +
        'else if(state==="ok")c.removeAttribute("aria-live");' +
        'var txt=rem===0?"0 characters left — limit reached":(rem===1?"1 character left":(rem.toLocaleString()+" characters left"));' +
        'c.textContent="";var sp=document.createElement("span");sp.textContent=txt;c.appendChild(sp);' +
      '};' +
      'window.uwInitCharCounters=function(root){' +
        'var scope=root||document;' +
        'if(!scope||!scope.querySelectorAll)return;' +
        'scope.querySelectorAll("textarea[maxlength]").forEach(function(el){' +
          'if(el.getAttribute("data-no-counter")==="1")return;' +
          'if(!el._uwCounterEl){' +
            'var c=document.createElement("div");' +
            'c.className="uw-char-counter";' +
            'el.insertAdjacentElement("afterend",c);' +
            'el._uwCounterEl=c;' +
            'el.addEventListener("input",function(){window.uwUpdateCharCounter(el);});' +
            'el.addEventListener("focus",function(){window.uwUpdateCharCounter(el);});' +
            'el.addEventListener("blur",function(){window.uwUpdateCharCounter(el);});' +
          '}' +
          'window.uwUpdateCharCounter(el);' +
        '});' +
      '};' +
      'function boot(){' +
        'initTooltips();' +
        'window.uwInitOfflineBanner();' +
        'window.uwInitCharCounters(document);' +
        'if(typeof MutationObserver==="function"&&document.body){' +
          'var ccTimer=null;' +
          'var obs=new MutationObserver(function(){if(ccTimer)return;ccTimer=setTimeout(function(){ccTimer=null;window.uwInitCharCounters(document);},60);});' +
          'obs.observe(document.body,{childList:true,subtree:true});' +
        '}' +
        'var saved="0";try{saved=sessionStorage.getItem(ADV_KEY)||"0";}catch(e){}' +
        'window.uwSetAdvancedMode(saved==="1");' +
      '}' +
      'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();' +
    '})();' +
  '</script>';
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

/**
 * The top banner for a TA Allocation admin page, followed by the notice shown when the page is
 * looking at a different academic year from the live one.
 * Call via <?!= renderTaAdminNav_('launch', viewerEmail, cycleId, activeCycleId) ?>.
 */
function renderTaAdminNav_(activeView, viewerEmail, cycleId, activeCycleId, opts) {
  const navOpts = opts || {};
  if (navOpts.studentSelfMode || (activeView === 'student-profile' && TA_CURRENT_STUDENT_SELF_MODE_)) {
    return renderTaParticipantHeader_({
      title: 'My Graduate Profile',
      subtitle: 'Your degree milestones, guaranteed funding, and TA teaching record',
      viewerEmail: viewerEmail,
      pageUrl: navOpts.pageUrl || TA_CURRENT_PAGE_URL_ || '',
      isAdmin: false
    });
  }
  const settings = getSettings_();
  const taBase = String(settings.APP_URL || CONFIG.APP_URL || '');
  const gprBase = String(settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL || '');
  const cycleParam = cycleId ? '&cycle=' + encodeURIComponent(cycleId) : '';
  const hideAdvancedToggle = Boolean(navOpts.hideAdvancedToggle) || activeView === 'curation';
  const barHtml = uwShellBarHtml_({
    thisApp: 'ta',
    // TA Allocation cannot read who may use the Graduate Review pages, so it hides none of them.
    // Graduate Review shows its own "not available to your role" page when needed.
    hiddenLinkIds: [],
    advancedOn: uwShellReadAdvanced_(viewerEmail),
    hideAdvancedToggle: hideAdvancedToggle,
    status: taStatusStripModel_(settings, cycleId, activeCycleId),
    taBase: taBase,
    gprBase: gprBase,
    cycleParam: cycleParam,
    activeView: activeView,
    viewerEmail: viewerEmail,
    pageUrl: taBase + '?view=' + encodeURIComponent(activeView) + cycleParam
  });
  const showCycleWarn = cycleId && activeCycleId && String(cycleId) !== String(activeCycleId) &&
    ['launch', 'workbench', 'curation'].indexOf(activeView) !== -1;
  const cycleWarnHtml = showCycleWarn
    ? '<div class="uw-cycle-warn-bar" id="uwCycleMismatchBar"><div class="uw-cycle-warn-inner">' +
        '<span><strong>Planning view:</strong> you are looking at academic year <strong>' + uwShellEsc_(uwShellYearName_(cycleId)) + '</strong>. Students and faculty currently see <strong>' + uwShellEsc_(uwShellYearName_(activeCycleId)) + '</strong>, the live academic year.</span>' +
        '<span><a href="' + taBase + '?view=' + activeView + '&cycle=' + encodeURIComponent(activeCycleId) + '" target="_top" style="color:#4B2E83;font-weight:700;text-decoration:underline">Go to the live academic year (' + uwShellEsc_(uwShellYearName_(activeCycleId)) + ')</a></span>' +
      '</div></div>'
    : '';
  return barHtml + cycleWarnHtml;
}

/**
 * Wave AU Part 1: One unified participant header across all 6 TA Allocation participant pages.
 * Renders staff-back bar (if staff), app name, page title, academic year/quarter, deadline chip,
 * and signed-in account with Switch account (?continue=pageUrl) and Sign out.
 * Lives outside UW SHARED SHELL so Graduate Review parity stays byte-identical.
 */
function renderTaParticipantHeader_(opts) {
  const o = opts || {};
  const staffBack = (o.isAdmin && !o.skipStaffBack) ? renderTaStaffBack_(true) : '';
  const title = uwShellEsc_(o.title || 'TA Allocation');
  const subtitle = String(o.subtitle || '').trim();
  const period = String(o.period || (o.cycleId ? ('Academic year ' + uwShellYearName_(o.cycleId)) : '')).trim();
  const deadline = String(o.deadline || '').trim();
  const viewerEmail = String(o.viewerEmail || '').trim();
  const switchUrl = 'https://accounts.google.com/AccountChooser' +
    (o.pageUrl ? ('?continue=' + encodeURIComponent(o.pageUrl)) : '');

  return staffBack +
    '<header class="uw-part-hdr">' +
      '<div class="uw-part-hdr-inner">' +
        '<div>' +
          '<div class="uw-part-eyebrow">UW Anthropology &middot; TA Allocation</div>' +
          '<h1>' + title + '</h1>' +
          '<div class="uw-part-sub" id="uwPartSubtitle"' + (subtitle ? '' : ' style="display:none"') + '>' + uwShellEsc_(subtitle) + '</div>' +
          '<div class="uw-part-meta">' +
            '<span class="uw-part-chip" id="uwPartPeriod"' + (period ? '' : ' style="display:none"') + '>' + uwShellEsc_(period) + '</span>' +
            '<span class="uw-part-chip uw-part-deadline' + (deadline ? ' is-due' : '') + '" id="uwPartDeadline"' + (deadline ? '' : ' style="display:none"') + '>' + uwShellEsc_(deadline) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="uw-part-acct">' +
          '<span>Signed in as <strong>' + uwShellEsc_(viewerEmail || 'Not signed in') + '</strong></span>' +
          '<a href="' + uwShellEsc_(switchUrl) + '" target="_top" rel="noopener">Switch account</a>' +
          '<a href="https://accounts.google.com/Logout" target="_top" rel="noopener">Sign out</a>' +
        '</div>' +
      '</div>' +
    '</header>';
}

/**
 * Wave AU Part 1: Collects open TA Allocation items for the signed-in @uw.edu user.
 * Called ONLY on wrong-account / invalid-link / empty-state error screens (zero cost on normal loads).
 */
function getParticipantOpenItems_(viewerEmail, settingsOpt) {
  const em = String(viewerEmail || '').trim().toLowerCase();
  if (!em || em.indexOf('@') === -1) return [];
  const settings = settingsOpt || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  const base = String((settings && settings.APP_URL) || (typeof CONFIG !== 'undefined' && CONFIG.APP_URL) || '').trim();
  const activeCycle = String((settings && settings.ACTIVE_CYCLE_ID) || (typeof CONFIG !== 'undefined' && CONFIG.ACTIVE_CYCLE_ID) || '').trim();
  const items = [];
  if (!base) return items;

  // 1. Draft TA application
  try {
    const apps = readTabObjects_(CONFIG.TABS.APPLICATIONS);
    const myApp = apps.find(function (a) {
      return String(a.Cycle_ID || '').trim() === activeCycle &&
        String(a.Student_Email || '').trim().toLowerCase() === em;
    });
    if (myApp && String(myApp.Status || '').toUpperCase() === 'DRAFT') {
      items.push({ label: 'Graduate TA Application (Draft)', detail: uwShellYearName_(activeCycle), href: base + '?view=apply' });
    }
  } catch (e) {}

  // 2. Pending Annual Offers
  try {
    const ann = readTabObjects_(CONFIG.TABS.ANNUAL_OFFERS);
    ann.forEach(function (o) {
      if (String(o.Cycle_ID || '').trim() !== activeCycle) return;
      if (String(o.Student_Email || '').trim().toLowerCase() !== em) return;
      const annTok = String(o.Offer_Token || o.Confirm_Token || '').trim();
      if (String(o.Offer_Status || '').toUpperCase() === 'OFFER_SENT' && annTok) {
        items.push({
          label: 'Confirm Annual TA Funding Offer',
          detail: String(o.Offered_Quarters || uwShellYearName_(activeCycle)),
          href: base + '?view=offer&token=' + encodeURIComponent(annTok)
        });
      }
    });
  } catch (e) {}

  // 3. Pending Course Offers
  try {
    const asgs = readTabObjects_(CONFIG.TABS.ASSIGNMENTS);
    asgs.forEach(function (a) {
      if (String(a.Cycle_ID || '').trim() !== activeCycle) return;
      if (String(a.TA_Email || '').trim().toLowerCase() !== em) return;
      const st = String(a.Assignment_Status || '').toUpperCase();
      const asgTok = String(a.Offer_Token || a.Confirm_Token || '').trim();
      if ((st === 'OFFER_SENT' || st === 'CHANGE_SENT') && asgTok) {
        items.push({
          label: 'Confirm TA Assignment (' + String(a.Course_Code || 'Course') + ')',
          detail: String(a.Quarter || ''),
          href: base + '?view=offer&token=' + encodeURIComponent(asgTok)
        });
      }
    });
  } catch (e) {}

  // 4. Pending Job Descriptions (as Instructor or TA)
  try {
    const jds = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS);
    jds.forEach(function (j) {
      if (String(j.Cycle_ID || '').trim() !== activeCycle) return;
      const st = String(j.Status || '').toUpperCase();
      const jdTok = String(j.Token || j.JD_Token || '').trim();
      if (st === 'COMPLETED' || !jdTok) return;
      const isInst = String(j.Instructor_Email || '').trim().toLowerCase() === em;
      const isTa = String(j.TA_Email || '').trim().toLowerCase() === em;
      if ((isInst && (st === 'INSTRUCTOR_PENDING' || st === 'INSTRUCTOR_DRAFT' || st === 'PENDING_INSTRUCTOR')) ||
          (isTa && (st === 'AWAITING_TA_ACCEPT' || st === 'TA_PENDING' || st === 'TA_REVIEW_PENDING'))) {
        items.push({
          label: 'TA Job Description (' + String(j.Course_Code || 'Course') + ')',
          detail: (isInst ? 'Instructor form' : 'TA sign-off') + (j.Quarter ? (' · ' + j.Quarter) : ''),
          href: base + '?view=job-description&token=' + encodeURIComponent(jdTok)
        });
      }
    });
  } catch (e) {}

  // 5. Open Mid-Quarter Check-Ins
  try {
    const mq = readTabObjects_(CONFIG.TABS.MID_QUARTER_CHECKINS);
    mq.forEach(function (m) {
      if (String(m.Cycle_ID || '').trim() !== activeCycle) return;
      if (String(m.TA_Email || '').trim().toLowerCase() !== em) return;
      const st = String(m.Status || '').toUpperCase();
      if ((st === 'INVITED' || st === 'DRAFT' || st === 'PENDING') && m.CheckIn_Token) {
        items.push({
          label: 'Mid-Quarter TA Check-In (' + String(m.Course_Code || 'Course') + ')',
          detail: String(m.Quarter || ''),
          href: base + '?view=mid-quarter-checkin&token=' + encodeURIComponent(String(m.CheckIn_Token).trim())
        });
      }
    });
  } catch (e) {}

  return items;
}

/**
 * Wave AU Part 1: Structured wrong-account / invalid-link payload returned to participant pages.
 */
function buildParticipantAccessError_(opts) {
  const o = opts || {};
  const settings = o.settings || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  const gpcEmail = String((settings && settings.GPC_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_EMAIL) || '').trim();
  const advisorEmail = String((settings && settings.ADVISOR_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.ADVISOR_EMAIL) || '').trim();
  const base = String((settings && settings.APP_URL) || (typeof CONFIG !== 'undefined' && CONFIG.APP_URL) || '').trim();
  const pageUrl = o.pageUrl || (base && o.view ? (base + '?view=' + encodeURIComponent(o.view) + (o.token ? ('&token=' + encodeURIComponent(o.token)) : '')) : base);
  const viewerEmail = String(o.viewerEmail || '').trim().toLowerCase();
  const expectedMasked = o.expectedEmail && typeof maskUwEmail_ === 'function'
    ? maskUwEmail_(o.expectedEmail)
    : '';
  return {
    accessError: true,
    code: String(o.code || 'invalid_link'),
    title: String(o.title || 'Cannot open this link'),
    message: String(o.message || 'This link is invalid or cannot be opened with your current account.'),
    expectedRole: String(o.expectedRole || ''),
    expectedMasked: expectedMasked,
    viewerEmail: viewerEmail,
    switchUrl: 'https://accounts.google.com/AccountChooser' + (pageUrl ? ('?continue=' + encodeURIComponent(pageUrl)) : ''),
    signOutUrl: 'https://accounts.google.com/Logout',
    gpcEmail: gpcEmail,
    advisorEmail: advisorEmail,
    openItems: viewerEmail ? getParticipantOpenItems_(viewerEmail, settings) : []
  };
}

/**
 * Wave AU Part 1: Server endpoint called ONLY when a tokenized participant page hits an
 * access-denied or invalid/expired-link error. Returns expected role + masked email,
 * Switch account link (?continue=...), coordinator contact, and the signed-in user's open items.
 */
function getParticipantAccessErrorContext(view, token) {
  const viewerEmail = getActiveUserEmail_();
  const settings = getSettings_();
  const v = String(view || '').trim().toLowerCase();
  const tok = String(token || '').trim();

  if (!viewerEmail || !/@uw\.edu$/i.test(viewerEmail)) {
    return buildParticipantAccessError_({
      code: 'not_signed_in',
      title: 'UW Google Account Required',
      message: 'Please sign in with your @uw.edu Google account to open this link.',
      expectedRole: 'A @uw.edu Google account',
      viewerEmail: viewerEmail,
      view: v,
      token: tok,
      settings: settings
    });
  }

  let expectedRole = '';
  let expectedEmail = '';
  let found = false;

  if (v === 'offer' && tok) {
    try {
      const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
        return String(r.Offer_Token || '').trim() === tok;
      });
      if (asg) {
        found = true;
        expectedRole = 'The assigned Teaching Assistant';
        expectedEmail = String(asg.TA_Email || '').trim();
      } else if (CONFIG.TABS && CONFIG.TABS.ANNUAL_OFFERS) {
        const ann = readTabObjects_(CONFIG.TABS.ANNUAL_OFFERS).find(function (r) {
          return String(r.Offer_Token || '').trim() === tok;
        });
        if (ann) {
          found = true;
          expectedRole = 'The student who received this annual TA offer';
          expectedEmail = String(ann.Student_Email || '').trim();
        }
      }
    } catch (e) {}
  } else if (v === 'job-description' && tok) {
    try {
      const asg = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (r) {
        return String(r.Job_Desc_Token || '').trim() === tok;
      });
      if (asg) {
        found = true;
        expectedRole = 'The course instructor or assigned TA';
        expectedEmail = [asg.Instructor_Email, asg.TA_Email].filter(Boolean).join(', ');
      } else {
        const jd = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS).find(function (j) {
          return String(j.Token || '').trim() === tok;
        });
        if (jd) {
          found = true;
          expectedRole = 'The course instructor or assigned TA';
          expectedEmail = [jd.Instructor_Email, jd.TA_Email].filter(Boolean).join(', ');
        }
      }
    } catch (e) {}
  } else if (v === 'mid-quarter-checkin' && tok) {
    try {
      const ci = readTabObjects_(CONFIG.TABS.MID_QUARTER_CHECKINS).find(function (r) {
        return String(r.Token || '').trim() === tok;
      });
      if (ci) {
        found = true;
        expectedRole = 'The assigned Teaching Assistant';
        expectedEmail = String(ci.TA_Email || '').trim();
      }
    } catch (e) {}
  }

  if (found) {
    return buildParticipantAccessError_({
      code: 'wrong_account',
      title: 'This link belongs to a different UW account',
      message: 'You are signed in as ' + viewerEmail + ', which is not listed on this form. Switch to the UW account that received the email.',
      expectedRole: expectedRole,
      expectedEmail: expectedEmail,
      viewerEmail: viewerEmail,
      view: v,
      token: tok,
      settings: settings
    });
  }

  return buildParticipantAccessError_({
    code: 'invalid_link',
    title: 'This link is invalid or has expired',
    message: 'We could not find an active record for this link. It may have been replaced by a newer email or typed incompletely.',
    expectedRole: '',
    expectedEmail: '',
    viewerEmail: viewerEmail,
    view: v,
    token: tok,
    settings: settings
  });
}

/**
 * Wave BE: Consistent, warm, anti-surveillance privacy & human-support components
 * rendered on student-facing TA Allocation pages (zero extra spreadsheet reads).
 */
const TA_STUDENT_TRUST_SPECS_ = {
  apply: {
    whoCanSee: 'Only the Graduate Program Coordinator and the Graduate Program Advisor read your application to coordinate TA assignments.',
    whoCannotSee: 'Other students never see your application, and course instructors do not see your uploaded funding letters, transcripts, or personal notes.',
    purpose: 'TA placements are made transparently by people using the published ASE Document criteria — never by AI — with guaranteed funding prioritized first.'
  },
  offer: {
    whoCanSee: 'Only the Graduate Program Coordinator and the Graduate Program Advisor see your response and any note you include.',
    whoCannotSee: 'Other students never see your offer or your reason for declining. Declining for a fellowship, fieldwork, leave, or personal circumstances is completely normal and never held against you.',
    purpose: 'This page confirms your TA appointment cleanly and links your contract dates and weekly timesheet so you can plan your year with confidence.'
  },
  'job-description': {
    whoCanSee: 'Your course instructor, you, the Graduate Program Coordinator, and the Graduate Program Advisor see the signed Job Description PDF.',
    whoCannotSee: 'Other students and outside faculty do not see your Job Description. This agreement is separate from your academic progress review.',
    purpose: 'This shared agreement exists to protect your UAW Local 4121 workload boundary (20 hours/week average; 220 hours/quarter cap). If duties drift later, you can tell us privately anytime.'
  },
  'mid-quarter-checkin': {
    whoCanSee: 'Only the Graduate Program Coordinator and the Graduate Program Advisor read your check-in responses.',
    whoCannotSee: 'Your course instructor NEVER sees what you write here unless you explicitly ask us to follow up with them on your behalf.',
    purpose: 'We check in at mid-quarter to support your teaching and protect your UAW Local 4121 20-hour/week cap — never to micromanage or grade you.'
  },
  'my-profile': {
    whoCanSee: 'Only you, your faculty advisor (for academic milestones), and department graduate advising staff see your record.',
    whoCannotSee: 'Other students never see your profile, and your personal advising notes are never shared with TA instructors.',
    purpose: 'This page is built for you — to save you paperwork, keep your milestones and signed TA PDFs in one place, and celebrate what you have already accomplished.'
  }
};

function renderTaStudentTrustHtml_(pageKey) {
  const key = String(pageKey || '').toLowerCase().trim();
  const spec = TA_STUDENT_TRUST_SPECS_[key];
  if (!spec) return '';
  return '<style>' +
    '.uw-stu-trust{background:#F3FAF6;border:1px solid #C6E3D3;border-left:4px solid #1B5E38;border-radius:6px;padding:10px 14px;margin:0 0 14px;font-size:13px;line-height:1.5;color:#1F2933}' +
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
    '<section class="uw-stu-trust uw-no-print" aria-label="Privacy and how this page works">' +
      '<div class="uw-stu-trust-head"><span>&#128274; Your privacy &amp; how this page supports you</span></div>' +
      '<p style="margin:4px 0 0;font-size:12.5px;color:#2D3748">' + uwShellEsc_(spec.purpose) + '</p>' +
      '<div class="uw-stu-trust-pills">' +
        '<span class="uw-stu-trust-pill">&#10003; No AI scores or reads your work</span>' +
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

function renderTaStudentSupportHtml_(pageKey) {
  const settings = typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const gpcEmail = (typeof parseUwEmailList_ === 'function' ? parseUwEmailList_(settings.GPC_EMAIL || (typeof CONFIG !== 'undefined' ? CONFIG.GPC_EMAIL : ''))[0] : '') ||
    String((settings && settings.GPC_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_EMAIL) || 'bmarwick@uw.edu').trim();
  const gpcName = String((settings && settings.GPC_NAME) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_NAME) || 'the Graduate Program Coordinator').trim();
  const advisorEmail = (typeof parseUwEmailList_ === 'function' ? parseUwEmailList_(settings.ADVISOR_EMAIL || (typeof CONFIG !== 'undefined' ? CONFIG.ADVISOR_EMAIL : ''))[0] : '') ||
    String((settings && settings.ADVISOR_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.ADVISOR_EMAIL) || 'agp-advisor@uw.edu').trim();
  const uawContractUrl = String((settings && settings.UAW_CONTRACT_URL) || (typeof CONFIG !== 'undefined' && CONFIG.UAW_CONTRACT_URL) || 'https://hr.uw.edu/labor/unions/uaw/contract').trim();
  const key = String(pageKey || '').toLowerCase().trim();
  const showWellness = key === 'my-profile' || key === 'mid-quarter-checkin';
  return '<details class="uw-stu-support uw-no-print">' +
    '<summary>Need support, extra time, or want to talk to a real person?</summary>' +
    '<div class="uw-stu-support-body">' +
      '<div class="uw-stu-support-col">' +
        '<h4>People in Anthropology who are here to help</h4>' +
        '<p>Questions, workload concerns, or need a few extra days? Asking for time or a private conversation is always okay.</p>' +
        '<ul>' +
          '<li><strong>Graduate Program Advisor:</strong> <a href="mailto:' + uwShellEsc_(advisorEmail) + '">' + uwShellEsc_(advisorEmail) + '</a></li>' +
          '<li><strong>Graduate Program Coordinator (' + uwShellEsc_(gpcName) + '):</strong> <a href="mailto:' + uwShellEsc_(gpcEmail) + '">' + uwShellEsc_(gpcEmail) + '</a></li>' +
        '</ul>' +
      '</div>' +
      '<div class="uw-stu-support-col">' +
        '<h4>Independent &amp; confidential UW support</h4>' +
        '<ul>' +
          '<li><strong>UAW Local 4121 (ASE Union):</strong> <a href="https://www.uaw4121.org/" target="_blank" rel="noopener noreferrer">uaw4121.org &#8599;</a> &middot; <a href="' + uwShellEsc_(uawContractUrl) + '" target="_blank" rel="noopener noreferrer">UW/UAW Contract &#8599;</a></li>' +
          '<li><strong>UW Office of the Ombud:</strong> <a href="https://www.washington.edu/ombud/" target="_blank" rel="noopener noreferrer">Confidential, neutral support &#8599;</a></li>' +
          (showWellness ? '<li><strong>UW Counseling &amp; Wellness:</strong> <a href="https://wellbeing.uw.edu/" target="_blank" rel="noopener noreferrer">UW LiveWell &amp; Counseling &#8599;</a></li>' : '') +
        '</ul>' +
      '</div>' +
    '</div>' +
  '</details>';
}

/**
 * Wave BA: Subtle Privacy Policy + frictionless "Report an issue" footer for every TA Allocation page.
 * Zero extra spreadsheet reads on page load (uses cached getSettings_()).
 */
function renderTaFooter_(viewName, cycleId, viewerEmail) {
  const settings = typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const canonicalPrivacyUrl = 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/README.md#privacy-policy';
  const rawPrivacyUrl = String((settings && settings.PRIVACY_POLICY_URL) || (typeof CONFIG !== 'undefined' && CONFIG.PRIVACY_POLICY_URL) || canonicalPrivacyUrl).trim();
  const privacyUrl = /uw-anthro-web-helpers\/blob\/main\/(?:grad-students\/)?(?:ta-allocation-workflow|grad-progress-review-workflow|ta-evaluation-workflow)\/README\.md#privacy-(?:policy|notice)/i.test(rawPrivacyUrl)
    ? canonicalPrivacyUrl
    : rawPrivacyUrl;
  const gpcEmail = (typeof parseUwEmailList_ === 'function' ? parseUwEmailList_(settings.GPC_EMAIL || (typeof CONFIG !== 'undefined' ? CONFIG.GPC_EMAIL : ''))[0] : '') ||
    String((settings && settings.GPC_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_EMAIL) || 'bmarwick@uw.edu').trim();
  const gpcName = String((settings && settings.GPC_NAME) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_NAME) || 'the Graduate Program Coordinator').trim();
  const viewLabels = {
    'launch': 'MyAnthGrad',
    'workbench': 'Workbench',
    'curation': 'ASE Document Editor',
    'student-profile': 'Students',
    'my-profile': 'My Graduate Profile',
    'ase-doc': 'ASE Document',
    'faculty-update': 'Faculty Course Update',
    'apply': 'Graduate TA Application',
    'offer': 'TA Offer Confirmation',
    'job-description': 'TA Job Description',
    'mid-quarter-checkin': 'Mid-Quarter TA Check-In',
    'ta-eval-sandbox': 'TA Evaluation (Safe Mode)',
    'selftest': 'Live Self-Test'
  };
  const vKey = String(viewName || '').toLowerCase().trim();
  return uwShellFooterHtml_({
    appName: 'TA Allocation',
    pageName: viewLabels[vKey] || vKey || 'TA Allocation',
    privacyUrl: privacyUrl,
    privacyLabel: 'Privacy Policy',
    gpcEmail: gpcEmail,
    gpcName: gpcName,
    cycleLabel: cycleId ? uwShellYearName_(cycleId) : '',
    viewerEmail: viewerEmail || ''
  });
}

/**
 * Wave BA: Frictionless error/issue reporting endpoint for any signed-in @uw.edu user.
 * Logs a sanitized ISSUE_REPORT entry to Audit_Log and emails the GPC with Reply-To = reporter.
 */
function submitIssueReport(payload) {
  const reporter = typeof getActiveUserEmail_ === 'function' ? String(getActiveUserEmail_() || '').trim().toLowerCase() : '';
  if (!reporter || !/@uw\.edu$/i.test(reporter)) {
    return { ok: false, error: 'Please sign in with your @uw.edu account to report an issue.' };
  }

  // Per-user rate limit (5 reports / hour) via CacheService
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      const cache = CacheService.getScriptCache();
      const rk = 'UW_TA_ISSUE_RL_' + reporter.replace(/[^a-z0-9]/g, '_');
      const cur = Number(cache.get(rk) || 0);
      if (cur >= 5) {
        return { ok: false, error: 'You have sent several reports recently. Please wait a little while or email the Graduate Program Coordinator directly.' };
      }
      cache.put(rk, String(cur + 1), 3600);
    }
  } catch (_) {}

  const p = (payload && typeof payload === 'object') ? payload : {};
  const scrub = function (s, maxLen) {
    return String(s == null ? '' : s)
      .replace(/([?&](?:token|email)=)[^&#\s]+/gi, '$1[redacted]')
      .replace(/[\r\n]+/g, '\n')
      .trim()
      .slice(0, maxLen || 300);
  };
  const category = scrub(p.category || 'Something else', 80) || 'Something else';
  const message = scrub(p.message || '', 1500);
  const pageName = scrub(p.pageName || 'TA Allocation', 120);
  const cycleLabel = scrub(p.cycleLabel || '', 60);
  const mode = String(p.mode || '').toLowerCase() === 'advanced' ? 'Advanced' : 'Routine';
  const lastErr = scrub(p.lastClientError || '', 280).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');
  const ua = scrub(p.userAgent || '', 160);

  const settings = typeof getSettings_ === 'function' ? getSettings_() : (typeof CONFIG !== 'undefined' ? CONFIG : {});
  const gpcEmail = (typeof parseUwEmailList_ === 'function' ? parseUwEmailList_(settings.GPC_EMAIL || (typeof CONFIG !== 'undefined' ? CONFIG.GPC_EMAIL : ''))[0] : '') ||
    String((settings && settings.GPC_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_EMAIL) || 'bmarwick@uw.edu').trim();
  const gpcName = String((settings && settings.GPC_NAME) || (typeof CONFIG !== 'undefined' && CONFIG.GPC_NAME) || 'the Graduate Program Coordinator').trim();
  const tz = (typeof CONFIG !== 'undefined' && CONFIG.TIMEZONE) || 'America/Los_Angeles';
  const whenStr = (typeof Utilities !== 'undefined' && Utilities.formatDate)
    ? Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd h:mm a z')
    : new Date().toISOString();

  // Log sanitized audit row
  try {
    if (typeof logAudit_ === 'function') {
      const safeDetail = typeof sanitizeSheetCell_ === 'function'
        ? sanitizeSheetCell_(category + ' on ' + pageName + (message ? (': ' + message.slice(0, 240)) : ''))
        : (category + ' on ' + pageName);
      logAudit_('ISSUE_REPORT', pageName, reporter, mode, safeDetail, {
        category: category,
        cycleLabel: cycleLabel,
        lastClientError: lastErr
      });
    }
  } catch (_) {}

  // Email GPC with Reply-To = verified @uw.edu reporter
  const subject = '[Issue Report — TA Allocation] ' + category + ' (' + pageName + ')';
  const plainBody = [
    'Issue report from the UW Anthropology TA Allocation app:',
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

  const htmlBody = '<div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;color:#1F2933;line-height:1.5;border-top:3px solid #8A5A00;padding-top:12px">' +
    '<p style="margin:0 0 10px"><strong>Issue report from UW Anthropology TA Allocation</strong></p>' +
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
