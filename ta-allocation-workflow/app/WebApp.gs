/**
 * Web App Router (doGet) — Full Phases 1–4 Routing
 *
 * Views:
 *   ?view=launch           GPC Launch Control Center & Status Dashboard (GPC / Admin only)
 *   ?view=ase-doc          (default) Read-only ASE Doc + Version History (any @uw.edu)
 *   ?view=faculty-update   Annual Faculty Course Update Portal (any @uw.edu)
 *   ?view=curation         GPC Curation Console & Forecast Coverage (GPC / Admin only)
 *   ?view=apply            Graduate Student TA Application Portal (any @uw.edu)
 *   ?view=workbench        GPC Allocation Workbench & Live Analytics (GPC / Admin only)
 *   ?view=student-profile  Unified Per-Student TA Record (GPC / Admin only)
 *   ?view=offer&token=...  TA Offer Confirm / Decline (named TA or GPC)
 *   ?view=job-description&token=...  30-item Digital TA Job Description (Instructor, TA, or GPC)
 *   ?view=mid-quarter-checkin[&token=...]  Mid-Quarter TA Check-In Form (any @uw.edu)
 *   ?view=gpa-todos        Cross-Student GPA Meeting To-Do List (GPA & GPC only)
 *   ?view=ta-eval-sandbox&token=...  Safe-Mode 3-stage TA Evaluation Sandbox (Instructor, TA, or GPC)
 */

function doGet(e) {
  const params = (e && e.parameter) || {};
  const view = String(params.view || 'ase-doc').toLowerCase().trim();
  const email = getActiveUserEmail_();

  if (!email || !/@uw\.edu$/i.test(email)) {
    return HtmlService.createHtmlOutput(
      '<div style="font-family:system-ui,sans-serif;max-width:600px;margin:48px auto;padding:24px;border:1px solid #e2c99b;background:#FFF8EB;border-radius:8px">' +
      '<h2 style="color:#8A5A00;margin-top:0">UW Google Account Required</h2>' +
      '<p>Please sign in with your <strong>@uw.edu</strong> Google account to open the UW Anthropology TA Allocation &amp; ASE Policy portal.</p>' +
      '</div>'
    ).setTitle('Sign In Required — UW Anthropology');
  }

  const adminViews = ['launch', 'curation', 'workbench', 'student-profile', 'selftest'];
  if (adminViews.indexOf(view) !== -1 && !isAdminEmail_(email)) {
    return HtmlService.createHtmlOutput(
      '<div style="font-family:system-ui,sans-serif;max-width:600px;margin:48px auto;padding:24px;border:1px solid #f5c6cb;background:#fff5f5;border-radius:8px">' +
      '<h2 style="color:#9b1c1c;margin-top:0">Restricted View</h2>' +
      '<p>Signed in as <strong>' + email + '</strong> · <a href="https://accounts.google.com/Logout" target="_top" rel="noopener" style="color:#4B2E83;text-decoration:underline">Sign out</a>. This view is limited to the Graduate Program Coordinator and Graduate Student Administrator.</p>' +
      '</div>'
    ).setTitle('Access Restricted');
  }

  if (view === 'gpa-todos' && !isGpaOrGpcEmail_(email)) {
    return HtmlService.createHtmlOutput(
      '<div style="font-family:system-ui,sans-serif;max-width:600px;margin:48px auto;padding:24px;border:1px solid #f5c6cb;background:#fff5f5;border-radius:8px">' +
      '<h2 style="color:#9b1c1c;margin-top:0">Restricted View</h2>' +
      '<p>Signed in as <strong>' + email + '</strong> · <a href="https://accounts.google.com/Logout" target="_top" rel="noopener" style="color:#4B2E83;text-decoration:underline">Sign out</a>. The GPA Meeting To-Do List is restricted to the Graduate Program Advisor (GPA) and Graduate Program Coordinator (GPC).</p>' +
      '</div>'
    ).setTitle('Access Restricted');
  }

  const activeCycle = getSettings_().ACTIVE_CYCLE_ID;
  const requestedCycle = String((params && params.cycle) || '').trim();
  const viewerIsAdmin = isAdminEmail_(email);
  let cycleId = activeCycle;
  if ((view === 'workbench' || view === 'launch' || (view === 'apply' && viewerIsAdmin)) && requestedCycle) {
    let allCycles = [];
    try {
      allCycles = readTabObjects_(CONFIG.TABS.CYCLES);
    } catch (err) {
      allCycles = [];
    }
    const resolved = typeof resolveExistingOrPromotedCycleId_ === 'function'
      ? resolveExistingOrPromotedCycleId_(requestedCycle, allCycles, activeCycle)
      : { cycleId: requestedCycle, promotedFromCycleId: '' };
    cycleId = resolved.cycleId || activeCycle;
  }
  const routeMap = {
    'launch':          { file: 'LaunchPage',         title: 'UW Anthropology — GPC Launch & Status Dashboard (' + cycleId + ')' },
    'ase-doc':         { file: 'AseDocPage',         title: 'UW Anthropology — ASE Policy & Criteria (' + cycleId + ')' },
    'faculty-update':  { file: 'FacultyUpdatePage',  title: 'UW Anthropology — Annual Faculty Course Update (' + cycleId + ')' },
    'curation':        { file: 'CurationPage',       title: 'UW Anthropology — GPC Curation Console (' + cycleId + ')' },
    'apply':           { file: 'StudentApplyPage',   title: 'UW Anthropology — Graduate TA Application (' + cycleId + ')' },
    'workbench':       { file: 'WorkbenchPage',      title: 'UW Anthropology — TA Allocation Workbench (' + cycleId + ')' },
    'student-profile': { file: 'StudentProfilePage', title: 'UW Anthropology — Unified Student TA Profile' },
    'offer':           { file: 'OfferConfirmPage',   title: 'UW Anthropology — Confirm TA Assignment' },
    'job-description':      { file: 'JobDescriptionPage',    title: 'UW Anthropology — TA Job Description Form' },
    'mid-quarter-checkin':  { file: 'MidQuarterCheckInPage', title: 'UW Anthropology — Mid-Quarter TA Check-In (' + cycleId + ')' },
    'gpa-todos':            { file: 'GpaTodosPage',          title: 'UW Anthropology — GPA Meeting To-Do List' },
    'ta-eval-sandbox':      { file: 'TaEvalSandboxPage',     title: 'TA Evaluation (Safe Mode Sandbox) — UW Anthropology' },
    'selftest':        { file: 'SelfTestPage',       title: 'UW Anthropology — Live Round-Trip Test Runner' }
  };

  const target = routeMap[view] || routeMap['ase-doc'];
  const tpl = HtmlService.createTemplateFromFile(target.file);
  tpl.viewerEmail = email;
  tpl.isAdmin = isAdminEmail_(email);
  tpl.cycleId = cycleId;
  tpl.token = String((e && e.parameter && e.parameter.token) || '').trim();
  tpl.targetEmail = String(params.email || '');
  tpl.initialSection = String(params.section || '').trim();
  tpl.initialTab = String(params.tab || '').trim();

  return tpl.evaluate()
    .setTitle(target.title)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}
