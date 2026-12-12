/**
 * WebApp.gs — HTTP router, UW authentication gate, shared UW Anthropology
 * Curriculum visual chrome (Husky Purple + Teal-Slate #1F4E5F), discreet
 * character counters, auto-grow textareas, offline notice, and issue modal.
 */

function doGet(e) {
  var params = (e && e.parameter) || {};
  var email = cpGetActiveEmail_();
  var settings = cpGetSettings_();
  var appBase = String(settings.APP_URL || CP_CONFIG.APP_URL || '').trim();

  if (!email || !/^[a-z0-9._%+-]+@uw\.edu$/i.test(email)) {
    return cpRenderAuthGateHtml_(settings, appBase);
  }

  var role = cpResolveUserRole_(email, settings);
  var requestedView = String(params.view || '').toLowerCase().trim();
  var view = requestedView || (role.isStaff ? 'queue' : 'apply');
  var proposalId = String(params.id || '').trim();

  if (view === 'queue' && !role.isStaff) {
    view = 'my-proposals';
  }

  var routeMap = {
    apply: { file: 'ApplyPage', title: 'New / Changed Course Application — UW Anthropology' },
    'my-proposals': { file: 'MyProposalsPage', title: 'My Course Proposals — UW Anthropology' },
    review: { file: 'ReviewPage', title: 'Review Course Proposal — UW Anthropology' },
    queue: { file: 'QueuePage', title: 'Curriculum Review Queue — UW Anthropology' }
  };
  var target = routeMap[view] || routeMap.apply;
  var tpl = HtmlService.createTemplateFromFile(target.file);
  tpl.viewName = view;
  tpl.proposalId = proposalId;
  tpl.viewerEmail = email;
  tpl.isStaff = role.isStaff;
  tpl.isChair = role.isChair;
  tpl.coordPrefixes = role.coordPrefixes.join(', ');
  tpl.appBaseUrl = appBase;
  tpl.chairEmail = settings.CHAIR_EMAIL || 'bmarwick@uw.edu';
  tpl.chairName = settings.CHAIR_NAME || 'Curriculum Chair';
  tpl.syllabusTemplateUrl = settings.SYLLABUS_TEMPLATE_URL || CP_CONFIG.DEFAULT_SETTINGS.SYLLABUS_TEMPLATE_URL;
  tpl.privacyUrl = settings.PRIVACY_URL || CP_CONFIG.DEFAULT_SETTINGS.PRIVACY_URL;

  return tpl.evaluate()
    .setTitle(target.title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function cpRenderAuthGateHtml_(settings, appBase) {
  var chairEmail = String((settings && settings.CHAIR_EMAIL) || 'bmarwick@uw.edu');
  var swUrl = appBase ? ('https://accounts.google.com/AccountChooser?continue=' + encodeURIComponent(appBase)) : 'https://accounts.google.com/AccountChooser';
  var html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>UW Sign-In Required — Course Proposals</title>' + getCpSharedStyles_() + '</head><body>' +
    '<main style="max-width:600px;margin:40px auto;padding:0 16px"><div class="card" style="border-left:4px solid #1F4E5F">' +
    '<h1 style="margin:0 0 8px;font-size:20px;color:#1F4E5F">UW Google Account Required</h1>' +
    '<p>Please sign in with your <strong>@uw.edu</strong> Google account to submit or review UW Anthropology course proposals.</p>' +
    '<p><a class="btn" target="_top" href="' + cpHtmlEsc_(swUrl) + '">Switch Google Account</a></p>' +
    '<p class="muted" style="font-size:12.5px">Questions? Contact the Curriculum Committee Chair at <a href="mailto:' + cpHtmlEsc_(chairEmail) + '">' + cpHtmlEsc_(chairEmail) + '</a>.</p>' +
    '</div></main></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('UW Sign-In Required — Course Proposals');
}

function cpHtmlEsc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function renderCpNavHtml_(activeView, viewerEmail, isStaff, appBaseUrl) {
  var base = String(appBaseUrl || '').trim();
  function navLink(v, label) {
    var href = (base ? base : '') + '?view=' + v;
    var active = activeView === v ? ' is-active' : '';
    return '<a class="cp-nav-link' + active + '" target="_top" href="' + cpHtmlEsc_(href) + '">' + cpHtmlEsc_(label) + '</a>';
  }
  return '<nav class="cp-topbar no-print" aria-label="Course Proposal Workflow Navigation">' +
    '<div class="cp-topbar-inner">' +
      '<div class="cp-brand"><span class="cp-brand-mark">UW ANTHRO</span> <strong>Course Proposals</strong></div>' +
      '<div class="cp-nav-links">' +
        navLink('apply', 'New / Change Application') +
        navLink('my-proposals', 'My Proposals') +
        (isStaff ? navLink('queue', 'Review Queue') : '') +
      '</div>' +
      '<div class="cp-acct">' +
        '<span>' + cpHtmlEsc_(viewerEmail || '') + '</span>' +
        '<a target="_top" href="https://accounts.google.com/AccountChooser">Switch account</a>' +
      '</div>' +
    '</div>' +
  '</nav>';
}

function renderCpFooterHtml_(viewName, viewerEmail, privacyUrl, chairEmail) {
  var priv = cpSafeHref_(privacyUrl || CP_CONFIG.DEFAULT_SETTINGS.PRIVACY_URL);
  var ch = cpHtmlEsc_(chairEmail || 'bmarwick@uw.edu');
  return '<footer class="cp-footer no-print">' +
    '<div>UW Anthropology Curriculum Workflow &middot; Private to UW Google Workspace' +
    (priv ? (' &middot; <a href="' + cpHtmlEsc_(priv) + '" target="_blank" rel="noopener noreferrer">Privacy &amp; Access</a>') : '') +
    ' &middot; <button type="button" class="cp-issue-btn" onclick="cpOpenIssueModal(\'' + cpHtmlEsc_(viewName || '') + '\')">Something not working? Report an issue</button></div>' +
    '<div class="cp-footer-ai">Optional <strong>Suggest with AI</strong> links use Google Gemini (Flash) via a private department API key to draft suggestions for abbreviated titles, General Education requirements/justifications, and Anthropology options. Only the course title, prefix/number, catalog description, and Gen Ed checkboxes are sent when you click a link&mdash;never student/FERPA records or user emails. Always review AI suggestions before submitting.</div>' +
  '</footer>' +
  '<div id="cpIssueBackdrop" class="cp-modal-backdrop no-print" role="dialog" aria-modal="true" aria-labelledby="cpIssueTitle" onclick="if(event.target===this)cpCloseIssueModal()">' +
    '<div class="cp-modal">' +
      '<h3 id="cpIssueTitle" style="margin:0 0 6px;color:#1F4E5F">Report a Problem or Suggestion</h3>' +
      '<p class="muted" style="margin:0 0 10px;font-size:12.5px">Sends a short note to the Curriculum Chair (<a href="mailto:' + ch + '">' + ch + '</a>) with your UW email for reply.</p>' +
      '<label for="cpIssueCat">Topic</label>' +
      '<select id="cpIssueCat"><option>Form or button did not work</option><option>Unclear policy or guidance</option><option>Upload or email issue</option><option>Other</option></select>' +
      '<label for="cpIssueDesc" style="margin-top:8px">What happened?</label>' +
      '<textarea id="cpIssueDesc" rows="4" maxlength="1500" placeholder="Briefly describe what you were doing and what looked off..."></textarea>' +
      '<div id="cpIssueMsg" class="muted" style="margin-top:6px;font-size:12.5px"></div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">' +
        '<button type="button" class="btn secondary" onclick="cpCloseIssueModal()">Cancel</button>' +
        '<button type="button" class="btn" id="cpIssueSendBtn" onclick="cpSubmitIssueModal()">Send Note</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function getCpSharedStyles_() {
  return '<style>' +
    ':root{--cp-teal:#1F4E5F;--cp-teal-dark:#163844;--cp-teal-soft:#EEF6F8;--cp-purple:#4B2E83;--cp-gold:#85754D;--cp-gold-soft:#FAF6EB;--cp-ink:#1F2933;--cp-muted:#5C6672;--cp-border:#D6DDE2;--cp-bg:#F6F8F9;--cp-ok:#1B5E38;--cp-ok-bg:#EDF6F0;--cp-warn:#8A5A00;--cp-warn-bg:#FEF7E6;--cp-bad:#991B1B;--cp-bad-bg:#FEF2F2}' +
    '*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--cp-bg);color:var(--cp-ink);line-height:1.5;font-size:14px}' +
    'a{color:var(--cp-teal)}a:hover{color:var(--cp-teal-dark)}' +
    ':focus-visible{outline:3px solid #B7A57A;outline-offset:2px}' +
    '.cp-topbar{background:#231838;color:#fff;border-bottom:2px solid #85754D;font-size:13px}' +
    '.cp-topbar-inner{max-width:1080px;margin:0 auto;padding:8px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}' +
    '.cp-brand{display:flex;align-items:center;gap:8px;white-space:nowrap}' +
    '.cp-brand-mark{background:#85754D;color:#1D1430;font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:3px;letter-spacing:.04em}' +
    '.cp-nav-links{display:flex;gap:4px;flex-wrap:wrap}' +
    '.cp-nav-link{color:#E8E3F5;text-decoration:none;padding:5px 10px;border-radius:4px;font-weight:600;font-size:12.5px}' +
    '.cp-nav-link:hover{background:rgba(255,255,255,0.12);color:#fff}' +
    '.cp-nav-link.is-active{background:rgba(255,255,255,0.2);color:#fff;border-bottom:2px solid #B7A57A}' +
    '.cp-acct{display:flex;align-items:center;gap:10px;font-size:12px;color:#DCD6EA}' +
    '.cp-acct a{color:#F5E6C4;text-decoration:underline}' +
    '.cp-hero{background:linear-gradient(135deg,#1F4E5F 0%,#163844 100%);color:#fff;border-bottom:3px solid #B7A57A;padding:18px 16px}' +
    '.cp-hero-inner{max-width:1080px;margin:0 auto;display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap}' +
    '.cp-hero .eyebrow{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#C9E2EA;font-weight:700;margin-bottom:3px}' +
    '.cp-hero h1{margin:0;font-size:21px;font-weight:700;line-height:1.25}' +
    '.cp-hero p{margin:5px 0 0;font-size:13px;color:#E1EFF3;max-width:740px}' +
    '.cp-safe-bar{background:#FEF3C7;border-bottom:1px solid #F59E0B;color:#78350F;padding:7px 16px;text-align:center;font-size:12.5px;font-weight:600}' +
    'main{max-width:1080px;margin:18px auto 40px;padding:0 16px}' +
    '.card{background:#fff;border:1px solid var(--cp-border);border-radius:6px;padding:18px 20px;margin-bottom:16px;box-shadow:0 1px 2px rgba(15,23,42,0.04)}' +
    '.card h2{margin:0 0 8px;font-size:17px;color:var(--cp-teal)}' +
    '.card h3{margin:14px 0 6px;font-size:14.5px;color:#1F2933}' +
    '.muted{color:var(--cp-muted)}' +
    'label{display:block;font-weight:600;font-size:13.5px;color:var(--cp-ink);margin-bottom:4px}' +
    '.req{color:#B91C1C;margin-left:2px}' +
    'input[type="text"],input[type="number"],input[type="search"],input[type="email"],select,textarea{width:100%;padding:8px 10px;border:1px solid #BFC9D1;border-radius:4px;font-family:inherit;font-size:14px;color:var(--cp-ink);background:#fff}' +
    'textarea{min-height:84px;resize:vertical;line-height:1.5}' +
    'input:focus,select:focus,textarea:focus{border-color:var(--cp-teal);outline:none;box-shadow:0 0 0 3px rgba(31,78,95,0.16)}' +
    'fieldset{min-width:0;max-width:100%;border:0;margin:0;padding:0}' +
    '.q-block{padding:14px 0;border-top:1px solid #ECEFF2}.q-block:first-child{border-top:0;padding-top:0}' +
    '.q-help{margin:5px 0 8px;padding:8px 11px;background:#F7FAFB;border-left:3px solid #9CBAC4;border-radius:0 4px 4px 0;font-size:12.5px;color:#3B4A54;line-height:1.5}' +
    '.q-help .q-links{margin-top:4px;font-size:12px;font-weight:600;display:flex;flex-wrap:wrap;gap:4px 12px}.q-help .q-links a{white-space:nowrap}' +
    '.q-err{display:none;margin-top:5px;font-size:12.5px;font-weight:600;color:var(--cp-bad)}.q-err.show{display:block}' +
    '.q-warn{margin-top:6px;padding:7px 10px;border-radius:4px;background:var(--cp-warn-bg);border:1px solid #F2D391;color:var(--cp-warn);font-size:12.5px}' +
    '.q-ok{margin-top:6px;padding:7px 10px;border-radius:4px;background:var(--cp-ok-bg);border:1px solid #C2DFCE;color:var(--cp-ok);font-size:12.5px}' +
    '.opt-list{display:flex;flex-direction:column;gap:6px;margin-top:6px}' +
    '.opt-item{display:flex;align-items:flex-start;gap:8px;padding:6px 9px;border:1px solid #E2E8EE;border-radius:4px;cursor:pointer;font-weight:400;margin:0;background:#fff}' +
    '.opt-item:hover{background:#F7FAFB;border-color:#B5CAD2}' +
    '.opt-item input{margin-top:3px;width:16px;height:16px;accent-color:var(--cp-teal);flex-shrink:0}' +
    '.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}' +
    '.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}' +
    '.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 15px;border-radius:4px;border:1px solid var(--cp-teal);background:var(--cp-teal);color:#fff;font-family:inherit;font-size:13.5px;font-weight:600;cursor:pointer;text-decoration:none;white-space:nowrap}' +
    '.btn:hover:not(:disabled){background:var(--cp-teal-dark);color:#fff}' +
    '.btn:disabled{opacity:.55;cursor:not-allowed}' +
    '.btn.secondary{background:#fff;color:var(--cp-teal)}' +
    '.btn.secondary:hover:not(:disabled){background:var(--cp-teal-soft)}' +
    '.btn.gold{background:#FAF6EB;color:#6E4B0A;border-color:#C9B27C}' +
    '.btn.gold:hover:not(:disabled){background:#F3EBD6}' +
    '.btn.ok{background:var(--cp-ok);border-color:var(--cp-ok);color:#fff}' +
    '.btn.danger{background:#fff;color:var(--cp-bad);border-color:#E5B4B4}' +
    '.btn.danger:hover:not(:disabled){background:var(--cp-bad-bg)}' +
    '.btn.sm{padding:5px 10px;font-size:12.5px}' +
    '.pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:3px;font-size:11.5px;font-weight:700;background:#E8EEF2;color:#334155}' +
    '.pill.review{background:#E6F2F6;color:#1F4E5F;border:1px solid #B7D5DF}' +
    '.pill.revisions{background:#FEF7E6;color:#8A5A00;border:1px solid #F2D391}' +
    '.pill.chair{background:#F3EFFA;color:#4B2E83;border:1px solid #D4C5EE}' +
    '.pill.ok{background:#EDF6F0;color:#1B5E38;border:1px solid #C2DFCE}' +
    '.pill.bad{background:#FEF2F2;color:#991B1B;border:1px solid #FECACA}' +
    '.uw-char-counter{font-size:11px;color:#6B7280;opacity:.65;text-align:right;margin-top:3px;transition:opacity .15s}' +
    '.uw-char-counter.is-focus{opacity:.88}.uw-char-counter.is-near{opacity:1;color:#8A5A00;font-weight:600}' +
    '.uw-char-counter.is-low{opacity:1}.uw-char-counter.is-low span{display:inline-block;color:#991B1B;background:#FEF2F2;border:1px solid #FECACA;border-radius:4px;padding:1px 7px;font-weight:700}' +
    '.uw-missing-pulse{box-shadow:0 0 0 3px rgba(183,165,122,0.85) !important;transition:box-shadow .3s ease}' +
    '#uwOfflineNotice{display:none;position:sticky;top:0;z-index:9990;padding:7px 14px;font-size:12.5px;font-weight:600;text-align:center;background:#FAF6EB;color:#6E4B0A;border-bottom:1px solid #E5D1A0}' +
    '#uwOfflineNotice.is-online{background:#EDF6F0;color:#1B5E38;border-bottom-color:#C2DFCE}' +
    '#cpToastStack{position:fixed;bottom:16px;right:16px;z-index:9995;display:flex;flex-direction:column;gap:8px;max-width:360px}' +
    '.cp-toast{padding:10px 14px;border-radius:5px;background:#1F2933;color:#fff;font-size:13px;box-shadow:0 8px 22px rgba(15,23,42,.24);border-left:4px solid #B7A57A}' +
    '.cp-toast.ok{border-left-color:#34D399}.cp-toast.bad{border-left-color:#F87171}.cp-toast.warn{border-left-color:#FBBF24}' +
    '.cp-footer{max-width:1080px;margin:28px auto 18px;padding:12px 16px 0;border-top:1px solid #E2E8EE;text-align:center;font-size:12px;color:var(--cp-muted)}' +
    '.cp-footer-ai{max-width:860px;margin:6px auto 0;font-size:11px;line-height:1.45;color:#6B7280;opacity:.9}' +
    '.cp-issue-btn{background:none;border:0;padding:0;color:var(--cp-teal);font-size:12px;cursor:pointer;text-decoration:underline;font-family:inherit}' +
    '.cp-modal-backdrop{display:none;position:fixed;inset:0;z-index:9980;background:rgba(15,23,42,.52);align-items:center;justify-content:center;padding:16px}' +
    '.cp-modal-backdrop.open{display:flex}' +
    '.cp-modal{background:#fff;border-radius:8px;padding:18px 20px;max-width:520px;width:100%;max-height:86vh;overflow-y:auto;box-shadow:0 18px 40px rgba(15,23,42,.28)}' +
    '.cp-print-meta,.cp-print-footer{display:none}' +
    '@media(max-width:680px){html,body{max-width:100%;overflow-x:clip}.grid2,.grid3{grid-template-columns:1fr}.btn{min-height:40px}input:not([type="checkbox"]):not([type="radio"]),select,textarea{font-size:16px}}' +
    '@media print{body{background:#fff !important;color:#000 !important}.no-print,.uw-char-counter,#uwOfflineNotice,#cpToastStack,button{display:none !important}.cp-print-meta{display:flex !important;justify-content:space-between;font-size:11px;color:#374151;border-bottom:1px solid #9ca3af;padding-bottom:6px;margin-bottom:12px}.cp-print-footer{display:block !important;font-size:10.5px;color:#4b5563;border-top:1px solid #9ca3af;padding-top:8px;margin-top:18px;text-align:center}.card{box-shadow:none !important;break-inside:avoid}}' +
  '</style>';
}

function getCpSharedScript_() {
  return '<script>' +
    '(function(){' +
      'window.cpEsc=function(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\'/g,"&#39;");};' +
      'window.cpToast=function(msg,type){' +
        'var stack=document.getElementById("cpToastStack");' +
        'if(!stack){stack=document.createElement("div");stack.id="cpToastStack";stack.setAttribute("aria-live","polite");document.body.appendChild(stack);}' +
        'var t=document.createElement("div");t.className="cp-toast "+(type||"info");t.textContent=String(msg||"");' +
        'stack.appendChild(t);setTimeout(function(){if(t.parentNode)t.remove();},4500);' +
      '};' +
      'window.cpFlashCopiedBtn=function(btn,label){' +
        'if(!btn)return;if(!btn.getAttribute("data-orig-copy"))btn.setAttribute("data-orig-copy",btn.textContent);' +
        'if(btn.offsetWidth&&!btn.getAttribute("data-orig-minw")){btn.setAttribute("data-orig-minw",btn.style.minWidth||"");btn.style.minWidth=btn.offsetWidth+"px";}' +
        'if(btn._cpCopyTimer)clearTimeout(btn._cpCopyTimer);' +
        'btn.textContent=label||"✓ Copied";' +
        'btn._cpCopyTimer=setTimeout(function(){btn.textContent=btn.getAttribute("data-orig-copy")||"Copy";btn.style.minWidth=btn.getAttribute("data-orig-minw")||"";btn.removeAttribute("data-orig-minw");btn._cpCopyTimer=null;},2000);' +
      '};' +
      'window.cpAutoGrow=function(el){' +
        'if(!el||el.tagName!=="TEXTAREA")return;el.style.height="auto";var sh=el.scrollHeight||0;if(sh<=0)return;' +
        'if(sh>420){el.style.height="420px";el.style.overflowY="auto";}else{el.style.height=sh+"px";el.style.overflowY="hidden";}' +
      '};' +
      'window.cpUpdateCounter=function(el){' +
        'if(!el||!el._cpCounter)return;window.cpAutoGrow(el);' +
        'var max=parseInt(el.getAttribute("maxlength"),10);if(!max||max<=0)return;' +
        'var rem=Math.max(0,max-(el.value||"").length);' +
        'var lowT=Math.min(100,Math.max(5,Math.round(max*0.08)));' +
        'var nearT=Math.min(400,Math.max(15,Math.round(max*0.18)));' +
        'var st=rem<=lowT?"low":(rem<=nearT?"near":"ok");' +
        'var c=el._cpCounter;var focused=document.activeElement===el;' +
        'c.className="uw-char-counter"+(st==="low"?" is-low":(st==="near"?" is-near":(focused?" is-focus":"")));' +
        'var txt=rem===0?"0 characters left — limit reached":(rem===1?"1 character left":(rem.toLocaleString()+" characters left"));' +
        'c.textContent="";var sp=document.createElement("span");sp.textContent=txt;c.appendChild(sp);' +
      '};' +
      'window.cpInitCounters=function(root){' +
        '(root||document).querySelectorAll("textarea[maxlength],input[data-counter][maxlength]").forEach(function(el){' +
          'if(!el._cpCounter){' +
            'var c=document.createElement("div");c.className="uw-char-counter";' +
            'var tgtId=el.getAttribute("data-counter-target");var tgt=tgtId?document.getElementById(tgtId):null;' +
            'if(tgt){tgt.appendChild(c);}else{el.insertAdjacentElement("afterend",c);}' +
            'el._cpCounter=c;' +
            'el.addEventListener("input",function(){window.cpUpdateCounter(el);});' +
            'el.addEventListener("focus",function(){window.cpUpdateCounter(el);});' +
            'el.addEventListener("blur",function(){window.cpUpdateCounter(el);});' +
          '}' +
          'window.cpUpdateCounter(el);' +
        '});' +
      '};' +
      'window.cpFocusMissing=function(el){' +
        'if(!el)return;try{el.scrollIntoView({behavior:"smooth",block:"center"});}catch(e){el.scrollIntoView();}' +
        'el.classList.add("uw-missing-pulse");setTimeout(function(){el.classList.remove("uw-missing-pulse");},1800);' +
        'if(typeof el.focus==="function"){try{el.focus({preventScroll:true});}catch(e){}}' +
      '};' +
      'window.cpPacificStamp=function(){' +
        'try{return new Date().toLocaleString("en-US",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",hour12:true,timeZone:"America/Los_Angeles"})+" PT";}' +
        'catch(e){return new Date().toLocaleDateString();}' +
      '};' +
      'window.cpPrintPage=function(title){' +
        'var mainEl=document.querySelector("main")||document.body;var stamp=window.cpPacificStamp();' +
        'var h=document.getElementById("cpPrintMeta");if(!h){h=document.createElement("div");h.id="cpPrintMeta";h.className="cp-print-meta";mainEl.insertBefore(h,mainEl.firstChild);}' +
        'h.innerHTML="<strong>"+window.cpEsc(title||document.title)+"</strong><span>Printed "+window.cpEsc(stamp)+"</span>";' +
        'var f=document.getElementById("cpPrintFoot");if(!f){f=document.createElement("div");f.id="cpPrintFoot";f.className="cp-print-footer";mainEl.appendChild(f);}' +
        'f.textContent="UW Department of Anthropology · Course Proposal Workflow · Printed "+stamp;' +
        'window.print();' +
      '};' +
      'window.cpFormatDate=function(iso){' +
        'if(!iso)return "—";var d=new Date(iso);if(isNaN(d.getTime()))return String(iso).slice(0,10);' +
        'try{return d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/Los_Angeles"});}catch(e){return String(iso).slice(0,10);}' +
      '};' +
      'var _issuePage="";' +
      'window.cpOpenIssueModal=function(pg){_issuePage=pg||"";var b=document.getElementById("cpIssueBackdrop");if(b)b.classList.add("open");var ta=document.getElementById("cpIssueDesc");if(ta){ta.value="";ta.focus();}};' +
      'window.cpCloseIssueModal=function(){var b=document.getElementById("cpIssueBackdrop");if(b)b.classList.remove("open");};' +
      'window.cpSubmitIssueModal=function(){' +
        'var btn=document.getElementById("cpIssueSendBtn"),msg=document.getElementById("cpIssueMsg");' +
        'var desc=(document.getElementById("cpIssueDesc")||{}).value||"";var cat=(document.getElementById("cpIssueCat")||{}).value||"";' +
        'if(desc.trim().length<5){if(msg)msg.textContent="Please enter a short description.";return;}' +
        'if(btn)btn.disabled=true;if(msg)msg.textContent="Sending...";' +
        'google.script.run.withSuccessHandler(function(r){if(btn)btn.disabled=false;if(r&&r.ok){window.cpCloseIssueModal();window.cpToast("Thank you — your note has been sent to the Curriculum Chair.","ok");}else if(msg){msg.textContent=(r&&r.error)||"Could not send.";}})' +
        '.withFailureHandler(function(e){if(btn)btn.disabled=false;if(msg)msg.textContent=e&&e.message?e.message:String(e);})' +
        '.submitCourseProposalIssueReport({page:_issuePage,category:cat,description:desc});' +
      '};' +
      'function boot(){' +
        'window.cpInitCounters(document);' +
        'window.addEventListener("offline",function(){var b=document.getElementById("uwOfflineNotice");if(!b&&document.body){b=document.createElement("div");b.id="uwOfflineNotice";document.body.insertBefore(b,document.body.firstChild);}if(b){b.className="";b.textContent="Connection paused — your writing is safe here; reconnect to save or submit.";b.style.display="block";}});' +
        'window.addEventListener("online",function(){var b=document.getElementById("uwOfflineNotice");if(!b||b.style.display==="none")return;b.className="is-online";b.textContent="✓ Back online — ready to save or submit.";setTimeout(function(){if(b)b.style.display="none";},3200);});' +
        'document.addEventListener("keydown",function(ev){if(ev.key==="Escape")window.cpCloseIssueModal();});' +
      '}' +
      'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();' +
    '})();' +
  '</script>';
}
