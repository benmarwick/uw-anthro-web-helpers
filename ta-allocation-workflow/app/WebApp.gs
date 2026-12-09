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
 *   ?view=gpa-todos        Forwards to the Advising To-Dos page in the Graduate Review app (Wave AP7)
 *   ?view=ta-eval-sandbox&token=...  Safe-Mode 3-stage TA Evaluation Sandbox (Instructor, TA, or GPC)
 */

function renderTaAuthGateHtml_(heading, bodyHtml, title, accentType) {
  const isWarn = accentType === 'warn';
  const borderCol = isWarn ? '#E6D3A3' : '#F5C2C2';
  const bgCol = isWarn ? '#FFF8EB' : '#FDF0F0';
  const titleCol = isWarn ? '#7C5200' : '#991B1B';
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
    '<header><div class="ey">UW Anthropology &middot; TA Allocation &amp; ASE Policy</div><h1>' + heading + '</h1></header>' +
    '<main><div class="box"><h2>' + heading + '</h2>' + bodyHtml +
    '<div class="actions">' +
    '<a class="btn" href="https://accounts.google.com/AccountChooser" target="_top" rel="noopener">Switch Google Account</a>' +
    '<a class="btn sec" href="https://accounts.google.com/Logout" target="_top" rel="noopener">Sign Out</a>' +
    '</div></div></main></body></html>'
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
  const params = (e && e.parameter) || {};
  const view = String(params.view || 'ase-doc').toLowerCase().trim();
  const email = getActiveUserEmail_();
  const settings = getSettings_();
  const gpcEmail = String(settings.GPC_EMAIL || CONFIG.GPC_EMAIL || 'bmarwick@uw.edu');
  const advEmail = String(settings.ADVISOR_EMAIL || CONFIG.ADVISOR_EMAIL || 'agp-advisor@uw.edu');

  if (!email || !/@uw\.edu$/i.test(email)) {
    return renderTaAuthGateHtml_(
      'UW Google Account Required',
      '<p>Please sign in with your <strong>@uw.edu</strong> Google account to open the UW Anthropology TA Allocation &amp; ASE Policy portal.</p>' +
      '<div class="callout"><strong>Tip:</strong> If your browser defaults to a personal Gmail account, click <strong>Switch Google Account</strong> below or open this link in a Private/Incognito window and sign in with <code>netid@uw.edu</code>.</div>',
      'Sign In Required — UW Anthropology',
      'warn'
    );
  }

  const adminViews = ['launch', 'curation', 'workbench', 'student-profile', 'selftest'];
  if (adminViews.indexOf(view) !== -1 && !isAdminEmail_(email)) {
    return renderTaAuthGateHtml_(
      'Restricted Coordinator View',
      '<p>Signed in as <strong>' + email + '</strong> &middot; <a href="https://accounts.google.com/Logout" target="_top" rel="noopener">Sign out</a>. This view is limited to the Graduate Program Coordinator and Graduate Program Advisor.</p>' +
      '<div class="callout">If you need access or signed in with a different UW alias, switch accounts below or contact <a href="mailto:' + advEmail + '">' + advEmail + '</a>.</div>',
      'Access Restricted — UW Anthropology',
      'err'
    );
  }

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
    'ta-eval-sandbox':      { file: 'TaEvalSandboxPage',     title: 'TA Evaluation (Safe Mode Sandbox) — UW Anthropology' },
    'selftest':        { file: 'SelfTestPage',       title: 'UW Anthropology — Live Round-Trip Test Runner' }
  };

  const target = routeMap[view] || routeMap['ase-doc'];
  const tpl = HtmlService.createTemplateFromFile(target.file);
  tpl.viewerEmail = email;
  tpl.isAdmin = isAdminEmail_(email);
  tpl.cycleId = cycleId;
  tpl.activeCycleId = activeCycle;
  tpl.appBaseUrl = String(settings.APP_URL || CONFIG.APP_URL || '');
  tpl.gradReviewBaseUrl = String(settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL || '');
  tpl.gpcEmail = gpcEmail;
  tpl.advisorEmail = advEmail;
  tpl.token = String((e && e.parameter && e.parameter.token) || '').trim();
  tpl.targetEmail = String(params.email || '');
  tpl.initialSection = String(params.section || '').trim();
  tpl.initialTab = String(params.tab || '').trim();

  return tpl.evaluate()
    .setTitle(target.title)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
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
    '/* Suite Navigation Bar */' +
    '.uw-suite-bar{background:#331F5C;color:#E8E3D3;font-size:12px;border-bottom:1px solid rgba(255,255,255,.14)}' +
    '.uw-suite-inner{max-width:1380px;margin:0 auto;padding:6px 20px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}' +
    '.uw-suite-nav{display:flex;align-items:center;gap:4px;flex-wrap:wrap}' +
    '.uw-suite-nav a{color:#E8E3D3;text-decoration:none;padding:4px 9px;border-radius:3px;font-weight:600;border-bottom:2px solid transparent;transition:background .15s,color .15s}' +
    '.uw-suite-nav a:hover{background:rgba(255,255,255,.12);color:#fff}' +
    '.uw-suite-nav a.is-active{color:#fff;border-bottom-color:#B7A57A;background:rgba(255,255,255,.1)}' +
    '.uw-suite-sep{color:rgba(255,255,255,.32);margin:0 2px;user-select:none}' +
    '.uw-suite-right{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
    '.uw-adv-toggle{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.28);border-radius:3px;padding:3px 9px;font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit}' +
    '.uw-adv-toggle:hover{background:rgba(255,255,255,.22)}' +
    '.uw-adv-toggle[aria-pressed="true"]{background:#85754D;border-color:#B7A57A;color:#fff}' +
    '.uw-adv-dot{width:7px;height:7px;border-radius:2px;background:rgba(255,255,255,.45);display:inline-block}' +
    '.uw-adv-toggle[aria-pressed="true"] .uw-adv-dot{background:#FFF8EB}' +
    '.uw-acct-chip{color:#E8E3D3;font-size:11.5px}' +
    '.uw-acct-chip a{color:#fff;text-decoration:underline;margin-left:5px}' +
    '/* Routine vs. Advanced Visibility */' +
    'body:not(.uw-advanced-on) .uw-adv-only{display:none !important}' +
    '.uw-adv-banner{display:none;background:#F8F6F0;border-bottom:1px solid #E6D3A3;color:#7C5200;font-size:12px;padding:6px 20px}' +
    'body.uw-advanced-on .uw-adv-banner{display:block}' +
    '.uw-adv-banner-inner{max-width:1380px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}' +
    '.uw-adv-banner button{background:#fff;border:1px solid #C8B482;color:#7C5200;border-radius:3px;padding:2px 9px;font-size:11.5px;font-weight:600;cursor:pointer}' +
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
    '.uw-toast{background:#fff;color:#1F2933;border:1px solid #DCD8E6;border-left:4px solid #4B2E83;border-radius:4px;padding:11px 14px;box-shadow:0 8px 24px rgba(15,23,42,.16);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:8px}' +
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
    '@media(max-width:720px){.uw-suite-inner{padding:6px 12px}.uw-stepper li{min-width:100%}}' +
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
        'if(!document.getElementById("uwDialogBackdrop")){var b=document.createElement("div");b.id="uwDialogBackdrop";b.setAttribute("role","dialog");b.setAttribute("aria-modal","true");b.innerHTML=\'<div class="uw-dialog"><h3 id="uwDlgTitle"></h3><p id="uwDlgBody"></p><div id="uwDlgInputWrap" style="display:none"><textarea id="uwDlgInput" rows="3"></textarea></div><div class="uw-dialog-btns" id="uwDlgBtns"></div></div>\';document.body.appendChild(b);}' +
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
        'var head=document.createElement("div");head.className="uw-toast-head";' +
        'var txt=document.createElement("div");txt.textContent=String(msg||"");' +
        'var cls=document.createElement("button");cls.type="button";cls.className="uw-toast-close";cls.setAttribute("aria-label","Dismiss notification");cls.innerHTML="&times;";cls.onclick=function(){el.remove();};' +
        'head.appendChild(txt);head.appendChild(cls);el.appendChild(head);' +
        'if(opts.actions&&opts.actions.length){var bar=document.createElement("div");bar.className="uw-toast-actions";opts.actions.forEach(function(a){var node;if(a.href){node=document.createElement("a");node.href=a.href;if(a.newTab){node.target="_blank";node.rel="noopener";}else{node.target="_top";}node.textContent=a.label;}else{node=document.createElement("button");node.type="button";node.textContent=a.label;node.onclick=function(){if(a.onClick)a.onClick();el.remove();};}bar.appendChild(node);});el.appendChild(bar);}' +
        'stack.appendChild(el);' +
        'var ms=opts.duration!=null?opts.duration:(opts.type==="bad"||(opts.actions&&opts.actions.length)?0:5500);' +
        'if(ms>0)setTimeout(function(){if(el.parentNode)el.remove();},ms);' +
        'return el;' +
      '};' +
      'function openDialog(opts){' +
        'ensureShell();return new Promise(function(resolve){' +
          'var bd=document.getElementById("uwDialogBackdrop");' +
          'document.getElementById("uwDlgTitle").textContent=opts.title||"Confirm Action";' +
          'document.getElementById("uwDlgBody").textContent=opts.message||"";' +
          'var iw=document.getElementById("uwDlgInputWrap");var inp=document.getElementById("uwDlgInput");' +
          'if(opts.mode==="prompt"){iw.style.display="block";inp.value=opts.defaultValue||"";inp.placeholder=opts.placeholder||"";}else{iw.style.display="none";}' +
          'var btns=document.getElementById("uwDlgBtns");btns.innerHTML="";' +
          'function close(val){bd.classList.remove("open");document.removeEventListener("keydown",onKey);resolve(val);}' +
          'function onKey(ev){if(ev.key==="Escape")close(opts.mode==="prompt"?null:false);}' +
          'document.addEventListener("keydown",onKey);' +
          'if(opts.mode!=="alert"){' +
            'var c=document.createElement("button");c.type="button";c.className="uw-btn-sec";c.textContent=opts.cancelText||"Cancel";c.onclick=function(){close(opts.mode==="prompt"?null:false);};btns.appendChild(c);' +
          '}' +
          'var ok=document.createElement("button");ok.type="button";ok.className=opts.danger?"uw-btn-bad":"uw-btn-pri";ok.textContent=opts.okText||(opts.mode==="alert"?"OK":"Confirm");' +
          'ok.onclick=function(){close(opts.mode==="prompt"?inp.value:true);};btns.appendChild(ok);' +
          'bd.classList.add("open");(opts.mode==="prompt"?inp:ok).focus();' +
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
      'window.uwHumanStatus=function(code){' +
        'var map={NOT_STARTED:"Not started",PROPOSED:"Proposed (draft)",READY_TO_NOTIFY:"Ready to send notice",OFFER_SENT:"Offer sent — awaiting TA",CHANGE_PENDING:"Change pending",CHANGE_SENT:"Updated notice sent",ACCEPTED:"Accepted by TA",DECLINED:"Declined",ACTIVE:"Active",COMPLETED:"Completed",NOT_SENT:"Not submitted yet",SENT:"Invite sent",SUBMITTED:"Submitted",TA_REVIEW_PENDING:"Awaiting TA countersign",INSTRUCTOR_DRAFT:"Instructor draft",NEEDS_REVIEW:"Needs GPC verification",AUTO_PARSED:"Auto-parsed — verify",VERIFIED:"Verified"};' +
        'var k=String(code||"").trim().toUpperCase();return map[k]||String(code||"");' +
      '};' +
      'function initTooltips(){' +
        'ensureShell();var tip=document.getElementById("uwGlobalTooltip");var activeEl=null;' +
        'function position(rect,cx,cy){' +
          'var tw=tip.offsetWidth||240,th=tip.offsetHeight||48,vw=window.innerWidth,vh=window.innerHeight;' +
          'var x=(cx!=null?cx+14:(rect.left+rect.width/2-tw/2));' +
          'var y=(cy!=null?cy+16:(rect.bottom+8));' +
          'if(x+tw>vw-10)x=vw-tw-10;if(x<10)x=10;' +
          'if(y+th>vh-10)y=(cy!=null?cy-th-14:rect.top-th-8);if(y<10)y=10;' +
          'tip.style.left=x+"px";tip.style.top=y+"px";' +
        '}' +
        'function show(el,ev){' +
          'var txt=el.getAttribute("data-tip");if(!txt)return;' +
          'activeEl=el;tip.textContent=txt;tip.classList.add("visible");' +
          'el.setAttribute("aria-describedby","uwGlobalTooltip");' +
          'position(el.getBoundingClientRect(),ev&&ev.clientX,ev&&ev.clientY);' +
        '}' +
        'function hide(){if(activeEl){activeEl.removeAttribute("aria-describedby");activeEl=null;}tip.classList.remove("visible");}' +
        'document.addEventListener("mouseover",function(ev){var el=ev.target&&ev.target.closest?ev.target.closest("[data-tip]"):null;if(el)show(el,ev);});' +
        'document.addEventListener("mousemove",function(ev){if(activeEl&&tip.classList.contains("visible"))position(activeEl.getBoundingClientRect(),ev.clientX,ev.clientY);});' +
        'document.addEventListener("mouseout",function(ev){if(activeEl&&(!ev.relatedTarget||!activeEl.contains(ev.relatedTarget)))hide();});' +
        'document.addEventListener("focusin",function(ev){var el=ev.target&&ev.target.closest?ev.target.closest("[data-tip]"):null;if(el)show(el,null);});' +
        'document.addEventListener("focusout",function(){hide();});' +
        'document.addEventListener("keydown",function(ev){if(ev.key==="Escape")hide();});' +
      '}' +
      'function boot(){' +
        'initTooltips();' +
        'var saved="0";try{saved=sessionStorage.getItem(ADV_KEY)||"0";}catch(e){}' +
        'window.uwSetAdvancedMode(saved==="1");' +
      '}' +
      'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();' +
    '})();' +
  '</script>';
}

/**
 * Renders the uniform UW Anthropology Admin Suite Navigation Bar + Advanced Banner.
 * Call via <?!= renderTaAdminNav_('launch', viewerEmail, cycleId, activeCycleId) ?>.
 */
function renderTaAdminNav_(activeView, viewerEmail, cycleId, activeCycleId) {
  const settings = getSettings_();
  const taBase = String(settings.APP_URL || CONFIG.APP_URL || '');
  const gprBase = String(settings.GRAD_REVIEW_WEB_APP_URL || CONFIG.GRAD_REVIEW_WEB_APP_URL || '');
  const cycParam = cycleId ? '&cycle=' + encodeURIComponent(cycleId) : '';
  const links = [
    { id: 'launch',          label: 'Launch',           href: taBase + '?view=launch' + cycParam,       tip: 'Annual (A1-A7) and quarterly (Q1-Q5) coordinator task checklist' },
    { id: 'workbench',       label: 'Workbench',        href: taBase + '?view=workbench' + cycParam,    tip: 'Review TA applications, edit assignments, and send offers' },
    { id: 'curation',        label: 'ASE Curation',     href: taBase + '?view=curation' + cycParam,     tip: 'Approve faculty course updates and publish the official ASE Document' },
    { id: 'student-profile', label: 'Students',         href: taBase + '?view=student-profile',         tip: 'Searchable graduate student directory and unified advising/TA profiles' },
    { id: 'gpa-todos',       label: 'GPA To-Dos',       href: gprBase + '?view=gpa-todos',              tip: 'Cross-student GPA advising meeting notes and action items (Graduate Review)' }
  ];
  const gprLinks = [
    { id: 'roster',          label: 'CF Roster',        href: gprBase + '?view=roster',                 tip: 'Quarterly Course Feedback roster import and launch (Graduate Review)' },
    { id: 'release',         label: 'CF Release',       href: gprBase + '?view=release',                tip: 'Review and release quarterly Course Feedback comments (Graduate Review)' },
    { id: 'program',         label: 'Annual Program',   href: gprBase + '?view=program',                tip: 'PhD Annual Review calibration, final ratings, and letters (Graduate Review)' }
  ];
  const linkHtml = function(it) {
    const cls = it.id === activeView ? ' class="is-active" aria-current="page"' : '';
    return '<a href="' + it.href + '" target="_top"' + cls + ' data-tip="' + it.tip + '">' + it.label + '</a>';
  };
  const showCycleWarn = cycleId && activeCycleId && String(cycleId) !== String(activeCycleId) &&
    ['launch', 'workbench', 'curation'].indexOf(activeView) !== -1;
  const cycleWarnHtml = showCycleWarn
    ? '<div class="uw-cycle-warn-bar" id="uwCycleMismatchBar"><div class="uw-cycle-warn-inner">' +
        '<span><strong>Planning view:</strong> Viewing cycle <strong>' + cycleId + '</strong>, while live student &amp; faculty portals currently serve <strong>' + activeCycleId + '</strong>.</span>' +
        '<span><a href="' + taBase + '?view=' + activeView + '&cycle=' + encodeURIComponent(activeCycleId) + '" target="_top" style="color:#4B2E83;font-weight:700;text-decoration:underline">Switch to active cycle (' + activeCycleId + ')</a></span>' +
      '</div></div>'
    : '';
  return '<div class="uw-suite-bar" role="navigation" aria-label="UW Anthropology Workflow Suite">' +
    '<div class="uw-suite-inner">' +
      '<div class="uw-suite-nav">' +
        links.map(linkHtml).join('') +
        '<span class="uw-suite-sep" aria-hidden="true">|</span>' +
        gprLinks.map(linkHtml).join('') +
      '</div>' +
      '<div class="uw-suite-right">' +
        '<button type="button" id="uwAdvancedToggle" class="uw-adv-toggle" aria-pressed="false" onclick="uwToggleAdvancedMode()" data-tip="Toggle between Routine day-to-day view and Advanced admin tools (setup, overrides, CSV fallbacks, diagnostics)"><span class="uw-adv-dot" aria-hidden="true"></span><span class="uw-adv-lbl">Advanced</span></button>' +
        '<span class="uw-acct-chip">' + (viewerEmail ? 'Signed in as <strong>' + viewerEmail + '</strong> &middot;' : '') + '<a href="https://accounts.google.com/Logout" target="_top" rel="noopener">Sign out</a></span>' +
      '</div>' +
    '</div>' +
  '</div>' +
  '<div class="uw-adv-banner"><div class="uw-adv-banner-inner"><span><strong>Advanced view active</strong> — showing setup controls, date overrides, CSV fallbacks, and diagnostics.</span><button type="button" onclick="uwSetAdvancedMode(false)">Return to Routine View</button></div></div>' +
  cycleWarnHtml;
}
