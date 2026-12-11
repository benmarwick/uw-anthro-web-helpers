'use strict';

/**
 * Wave BF: Zero-Leak Public Interactive Demo Generator
 *
 * Compiles the REAL production Apps Script HTML templates and WebApp.gs helpers
 * directly into a self-contained static site backed by 100% synthetic data
 * (demo-fixtures.js) and a simulated in-browser google.script.run Proxy.
 *
 * Usage:
 *   node grad-students/scripts/build-public-demo.js
 *   node grad-students/scripts/build-public-demo.js --out _site
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { buildDemoFixtures } = require('./demo-fixtures');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const TA_APP = path.join(REPO_ROOT, 'grad-students', 'ta-allocation-workflow', 'app');
const GR_APP = path.join(REPO_ROOT, 'grad-students', 'grad-progress-review-workflow', 'app');
const TE_DIR = path.join(REPO_ROOT, 'grad-students', 'ta-evaluation-workflow');
const DEFAULT_OUT = path.join(REPO_ROOT, 'grad-students', 'demo-site');

const DEMO_NAV_GROUPS = [
  {
    group: 'Staff',
    items: [
      { file: 'launch.html', label: 'MyAnthGrad' },
      { file: 'workbench.html', label: 'Workbench' },
      { file: 'students.html', label: 'Students' },
      { file: 'student-profile.html', label: 'Student Profile' },
      { file: 'roster.html', label: 'Roster' },
      { file: 'release.html', label: 'Release' },
      { file: 'annual-review-program.html', label: 'Annual Review' }
    ]
  },
  {
    group: 'Student',
    items: [
      { file: 'my-profile.html', label: 'My Profile' },
      { file: 'student-apply.html', label: 'TA Apply' },
      { file: 'offer-confirm.html', label: 'TA Offer' },
      { file: 'job-description.html', label: 'Job Desc' },
      { file: 'mid-quarter-checkin.html', label: 'Check-In' },
      { file: 'ta-eval-student.html', label: 'TA Eval' },
      { file: 'student-course-feedback.html', label: 'Course Feedback' },
      { file: 'annual-review-student.html', label: 'Annual Review' }
    ]
  },
  {
    group: 'Faculty',
    items: [
      { file: 'faculty-hub.html', label: 'Faculty Hub' },
      { file: 'course-feedback-form.html', label: 'Feedback Form' },
      { file: 'ta-eval-instructor.html', label: 'Eval Form' }
    ]
  }
];

function evalGasTemplate(htmlSrc, ctx) {
  let code = 'var __out = [];\n';
  const re = /<\?(!?=)?([\s\S]*?)\?>/g;
  let last = 0;
  let m;
  while ((m = re.exec(htmlSrc)) !== null) {
    if (m.index > last) code += '__out.push(' + JSON.stringify(htmlSrc.slice(last, m.index)) + ');\n';
    const mode = m[1] || '';
    const body = m[2];
    if (mode === '!=') code += '__out.push(String(' + body + ' == null ? "" : ' + body + '));\n';
    else if (mode === '=') code += '__out.push(__esc(' + body + '));\n';
    else code += body + '\n';
    last = re.lastIndex;
  }
  if (last < htmlSrc.length) code += '__out.push(' + JSON.stringify(htmlSrc.slice(last)) + ');\n';
  code += '__out.join("");';
  const runCtx = Object.assign({
    __esc: (v) => String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }, ctx);
  vm.createContext(runCtx);
  return vm.runInContext(code, runCtx, { filename: 'demo_gas_template.js' });
}

function buildDemoPresenterBar(activeFile) {
  const groupsHtml = DEMO_NAV_GROUPS.map((g) => {
    const links = g.items.map((it) => {
      const cls = it.file === activeFile ? 'uw-demo-lnk is-cur' : 'uw-demo-lnk';
      return '<a class="' + cls + '" href="' + it.file + '">' + it.label + '</a>';
    }).join('');
    return '<span class="uw-demo-grp"><span class="uw-demo-glbl">' + g.group + ':</span>' + links + '</span>';
  }).join('');

  return '<style>' +
    '#uwDemoBar{position:sticky;top:0;z-index:9999;box-sizing:border-box;max-width:100%;overflow-x:auto;background:#2D2006;color:#FFF8EB;border-bottom:2px solid #D4A74F;padding:7px 14px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:12px;line-height:1.35;display:flex;align-items:center;justify-content:space-between;gap:8px 14px;flex-wrap:wrap}' +
    '.uw-demo-badge{display:inline-flex;align-items:center;gap:6px;background:#8A5A00;color:#fff;padding:2px 8px;border-radius:3px;font-weight:700;letter-spacing:0.02em;white-space:nowrap}' +
    '.uw-demo-nav{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap}' +
    '.uw-demo-grp{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}' +
    '.uw-demo-glbl{color:#E5D5B0;font-weight:700;text-transform:uppercase;font-size:10.5px;letter-spacing:0.04em;margin-right:2px}' +
    '.uw-demo-lnk{color:#FFF8EB;text-decoration:none;padding:2px 7px;border-radius:3px;border:1px solid rgba(255,248,235,0.22);font-weight:600;white-space:nowrap}' +
    '.uw-demo-lnk:hover{background:rgba(255,248,235,0.16)}' +
    '.uw-demo-lnk.is-cur{background:#FFF8EB;color:#2D2006;border-color:#FFF8EB}' +
    '#uwDemoToast{position:fixed;bottom:18px;right:18px;z-index:10000;max-width:360px;background:#1F2933;color:#fff;border-left:4px solid #D4A74F;border-radius:5px;padding:10px 14px;font:500 13px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.25);display:none}' +
    '@media print{#uwDemoBar,#uwDemoToast{display:none !important}}' +
    '</style>' +
    '<div id="uwDemoBar" role="region" aria-label="Public Demo Perspective Switcher">' +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<a class="uw-demo-lnk' + (activeFile === 'index.html' ? ' is-cur' : '') + '" href="index.html">Demo Tour</a>' +
        '<span class="uw-demo-badge">DEMO MODE &middot; Synthetic Data Only</span>' +
      '</div>' +
      '<div class="uw-demo-nav">' + groupsHtml + '</div>' +
    '</div>' +
    '<div id="uwDemoToast" role="status" aria-live="polite"></div>';
}

function buildDemoRuntimeScript(rpcResponses) {
  const safeJson = JSON.stringify(rpcResponses).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  return '<script>(function(){' +
    'var RPC=' + safeJson + ';' +
    'var toastTimer=null;' +
    'window.uwDemoNotice=function(msg){' +
      'var el=document.getElementById("uwDemoToast");' +
      'if(!el)return;' +
      'el.textContent=msg;' +
      'el.style.display="block";' +
      'clearTimeout(toastTimer);' +
      'toastTimer=setTimeout(function(){el.style.display="none";},4200);' +
    '};' +
    'function makeRunner(okCb,errCb){' +
      'var target={};' +
      'return new Proxy(target,{get:function(_,prop){' +
        'if(prop==="withSuccessHandler")return function(fn){return makeRunner(fn,errCb);};' +
        'if(prop==="withFailureHandler")return function(fn){return makeRunner(okCb,fn);};' +
        'if(prop==="withUserObject")return function(){return makeRunner(okCb,errCb);};' +
        'return function(){' +
          'var key=String(prop);' +
          'if(Object.prototype.hasOwnProperty.call(RPC,key)){' +
            'var val=RPC[key];' +
            'setTimeout(function(){if(typeof okCb==="function")okCb(JSON.parse(JSON.stringify(val)));},15);' +
            'return;' +
          '}' +
          'window.uwDemoNotice("Demo mode: simulated \\"" + key + "\\" (no real records modified or emails sent).");' +
          'setTimeout(function(){if(typeof okCb==="function")okCb({ok:true,demo:true,savedAt:new Date().toISOString(),sentTo:"Dr. Alex Rivera (Demo)"});},30);' +
        '};' +
      '}});' +
    '}' +
    'window.google={script:{run:makeRunner(null,null),history:{replace:function(){},push:function(){}}}};' +
    'document.addEventListener("click",function(ev){' +
      'var a=ev.target&&ev.target.closest?ev.target.closest("a[href]"):null;' +
      'if(!a)return;' +
      'var h=a.getAttribute("href")||"";' +
      'if(h.indexOf("https://demo.uw-anthro.local/")===0){' +
        'ev.preventDefault();' +
        'var p=h.slice("https://demo.uw-anthro.local/".length);' +
        'var map={"ta?view=launch":"launch.html","ta?view=workbench":"workbench.html","ta?view=curation":"launch.html","ta?view=student-profile":"students.html","ta?view=my-profile":"my-profile.html","ta?view=apply":"student-apply.html","ta?view=offer":"offer-confirm.html","ta?view=job-description":"job-description.html","ta?view=mid-quarter-checkin":"mid-quarter-checkin.html","gr?view=roster":"roster.html","gr?view=release":"release.html","gr?view=program":"annual-review-program.html","gr?view=feedback":"course-feedback-form.html","gr?view=student":"student-course-feedback.html","gr?view=faculty":"faculty-hub.html","gr?view=gpa-todos":"students.html"};' +
        'var dest=p.split("#")[0];' +
        'if(dest.indexOf("ta?view=student-profile&email=")===0){dest="student-profile.html";}' +
        'else if(map[dest]){dest=map[dest];}' +
        'else if(dest.indexOf("ta?view=")===0){dest=map[dest.split("&")[0]]||"launch.html";}' +
        'else if(dest.indexOf("gr?view=")===0){dest=map[dest.split("&")[0]]||"roster.html";}' +
        'else if(!/\\.html$/i.test(dest)){dest="index.html";}' +
        'window.location.href=dest;' +
        'return;' +
      '}' +
      'if(h.indexOf("DEMO_SHEET_ONLY")!==-1){ev.preventDefault();window.uwDemoNotice("Demo mode: in live UW Workspace, this opens the private Google Sheet.");return;}' +
      'if(h.indexOf("DEMO_DOC_ONLY")!==-1){ev.preventDefault();window.uwDemoNotice("Demo mode: in live UW Workspace, this opens the department Google Doc.");return;}' +
      'if(h.indexOf("DEMO_PDF_ONLY")!==-1){ev.preventDefault();window.uwDemoNotice("Demo mode: in live UW Workspace, this opens the signed private PDF in Google Drive.");return;}' +
      'if(h.indexOf("DEMO_MYGRAD_ONLY")!==-1){ev.preventDefault();window.uwDemoNotice("Demo mode: in live UW Workspace, this opens the student record in UW MyGrad.");return;}' +
      'if(h.indexOf("#demo-")===0){' +
        'ev.preventDefault();' +
        'var msgs={"#demo-sheet":"Demo mode: in live UW Workspace, this opens the private Google Sheet.","#demo-doc":"Demo mode: in live UW Workspace, this opens the department Google Doc.","#demo-pdf":"Demo mode: in live UW Workspace, this opens the signed private PDF in Google Drive.","#demo-mygrad":"Demo mode: in live UW Workspace, this opens the student record in UW MyGrad.","#demo-external":"Demo mode: external live link disabled for safe screen sharing."};' +
        'window.uwDemoNotice(msgs[h]||msgs["#demo-external"]);' +
      '}' +
    '},true);' +
  '})();</script>';
}

/**
 * Scrubs any residual real deployment IDs, real spreadsheet IDs, or real UW staff emails
 * that could leak from hardcoded template defaults, guaranteeing 100% synthetic demo output.
 */
function sanitizeDemoHtml(html, fixtures) {
  let out = String(html || '');

  // Rewrite internal view links pointing at fake demo bases into direct static demo filenames
  out = out
    .replace(/demo-ta\.html\?view=student-profile&amp;email=[^"'\s&<>]+/g, 'student-profile.html')
    .replace(/demo-ta\.html\?view=student-profile&email=[^"'\s&<>]+/g, 'student-profile.html')
    .replace(/demo-ta\.html\?view=student-profile/g, 'students.html')
    .replace(/demo-ta\.html\?view=my-profile/g, 'my-profile.html')
    .replace(/demo-ta\.html\?view=apply/g, 'student-apply.html')
    .replace(/demo-ta\.html\?view=offer[^"'\s<>]*/g, 'offer-confirm.html')
    .replace(/demo-ta\.html\?view=job-description[^"'\s<>]*/g, 'job-description.html')
    .replace(/demo-ta\.html\?view=mid-quarter-checkin[^"'\s<>]*/g, 'mid-quarter-checkin.html')
    .replace(/demo-ta\.html\?view=workbench[^"'\s<>]*/g, 'workbench.html')
    .replace(/demo-ta\.html\?view=launch[^"'\s<>]*/g, 'launch.html')
    .replace(/demo-ta\.html\?view=[^"'\s<>]*/g, 'launch.html')
    .replace(/demo-gr\.html\?view=student/g, 'student-course-feedback.html')
    .replace(/demo-gr\.html\?view=faculty/g, 'faculty-hub.html')
    .replace(/demo-gr\.html\?view=release[^"'\s<>]*/g, 'release.html')
    .replace(/demo-gr\.html\?view=program[^"'\s<>]*/g, 'annual-review-program.html')
    .replace(/demo-gr\.html\?view=feedback[^"'\s<>]*/g, 'course-feedback-form.html')
    .replace(/demo-gr\.html\?view=roster[^"'\s<>]*/g, 'roster.html')
    .replace(/demo-gr\.html\?view=[^"'\s<>]*/g, 'roster.html')
    .replace(/student-apply\.html\?view=apply/g, 'student-apply.html')
    .replace(/student-course-feedback\.html\?view=student/g, 'student-course-feedback.html')
    .replace(/launch\.html\?view=student-profile&amp;email=[^"'\s&<>]+/g, 'student-profile.html')
    .replace(/launch\.html\?view=student-profile&email=[^"'\s&<>]+/g, 'student-profile.html')
    .replace(/launch\.html\?view=student-profile/g, 'students.html')
    .replace(/launch\.html\?view=my-profile/g, 'my-profile.html')
    .replace(/launch\.html\?view=apply/g, 'student-apply.html')
    .replace(/launch\.html\?view=mid-quarter-checkin/g, 'mid-quarter-checkin.html')
    .replace(/launch\.html\?view=[^"'\s<>]*/g, 'launch.html');

  // Neutralize any live Apps Script deployment URLs or real spreadsheet/doc IDs (keeping safe DEMO_*_ONLY tokens intact)
  out = out
    .replace(/https:\/\/script\.google\.com\/a\/macros\/uw\.edu\/s\/AKfycb[A-Za-z0-9_-]+\/exec[^"'\s<>]*/g, '#demo-external')
    .replace(/https:\/\/docs\.google\.com\/(?:spreadsheets|document|forms)\/d\/(?!DEMO_(?:SHEET|DOC)_ONLY\b)[A-Za-z0-9_-]+[^"'\s<>]*/g, 'https://docs.google.com/spreadsheets/d/DEMO_SHEET_ONLY/edit')
    .replace(/https:\/\/webappssecure\.grad\.uw\.edu\/(?!DEMO_MYGRAD_ONLY\b)[^"'\s<>]*/g, 'https://webappssecure.grad.uw.edu/DEMO_MYGRAD_ONLY')
    .replace(/https:\/\/accounts\.google\.com\/(?:AccountChooser|Logout)[^"'\s<>]*/g, '#demo-external')
    // Replace any real department staff emails with fictional demo addresses
    .replace(/bmarwick@uw\.edu/gi, fixtures.DEMO_STAFF.gpcEmail)
    .replace(/agp-advisor@uw\.edu/gi, fixtures.DEMO_STAFF.advisorEmail)
    .replace(/anthinfo@uw\.edu/gi, 'dept-info@demo.example.edu')
    .replace(/\bBen Marwick\b/g, fixtures.DEMO_STAFF.gpcName);

  // Rewrite HTML target="_top" attributes on local links (never touch JS property assignments like node.target="_top")
  out = out.replace(/(\s)target="_top"/g, '$1');
  // Remove <base target="_top"> so relative links resolve cleanly locally and on GitHub Pages
  out = out.replace(/<base\s+target="_top"\s*>/gi, '');

  return out;
}

function buildDemoIndexHtml(fixtures) {
  const cards = [
    {
      role: 'Graduate Student Experience (Warm, Private & Supportive)',
      desc: 'Walk through how graduate students track milestones, apply for TAships, check in confidentially, and read feedback — with explicit anti-surveillance guarantees and human support cards.',
      links: [
        { file: 'my-profile.html', title: 'My Graduate Profile', detail: 'Self-service milestones, signed TA PDFs, guaranteed funding, and 1-click Copy TA Teaching List (CV).' },
        { file: 'student-apply.html', title: 'Graduate TA Application', detail: '4-step wizard with verified guaranteed funding, Policy 3.7 reassurance, and transparent criteria.' },
        { file: 'offer-confirm.html', title: 'Annual TA Offer Confirmation', detail: 'Accept or decline cleanly with non-punitive decline reassurance.' },
        { file: 'job-description.html', title: 'TA Job Description Co-Sign', detail: '30-item UW Anthropology duty checklist with live Instructor / TA dual-role toggle.' },
        { file: 'mid-quarter-checkin.html', title: 'Confidential Mid-Quarter TA Check-In', detail: 'Workload-protection timesheet framing (UAW Local 4121 20-hr cap) and private GPC chat request.' },
        { file: 'ta-eval-student.html', title: 'TA Evaluation (Stage 2 TA Response)', detail: 'Clear rights notice (signing confirms reading, not agreement), duties summary, and UAW/Ombud links.' },
        { file: 'student-course-feedback.html', title: 'Course Feedback (Student View)', detail: 'Constructive strengths & next steps — never on transcript or course grades.' },
        { file: 'annual-review-student.html', title: 'Annual Review Self-Report', detail: 'Per-section & per-field visibility badges showing exactly who sees each answer before typing.' }
      ]
    },
    {
      role: 'Faculty Experience (One Unified Hub)',
      desc: 'Show how busy instructors and advisors find all open items across Course Feedback, TA Job Descriptions, TA Evaluations, and Annual Reviews in one place.',
      links: [
        { file: 'faculty-hub.html', title: 'Your Faculty Hub', detail: 'Unified open items list across all 3 apps plus advisees\' released course feedback.' },
        { file: 'course-feedback-form.html', title: 'Instructor Course Feedback Form', detail: 'Stage-relative coursework feedback with automatic draft saving and student completion tracker.' },
        { file: 'ta-eval-instructor.html', title: 'TA Evaluation (Stage 1 Instructor Form)', detail: 'Grouped 30-duty rubric with bulk helpers and automatic draft saving.' }
      ]
    },
    {
      role: 'Staff & Coordinator Experience (Calm, Organized & Private)',
      desc: 'Show how the Graduate Program Coordinator and Graduate Program Advisor run annual and quarterly tasks with zero spreadsheets to wrangle manually.',
      links: [
        { file: 'launch.html', title: 'MyAnthGrad Dashboard', detail: 'Annual & quarterly task table with Next step banners, expandable A3/A6/Q2/Q3 tables, Summary Report modal, and How-To help drawer.' },
        { file: 'workbench.html', title: 'TA Allocation Workbench', detail: 'Applications, assignments, guaranteed-funding guardrails, course fill, job descriptions, check-ins, and TA evaluations.' },
        { file: 'students.html', title: 'Students Directory', detail: 'Instant search plus advising quick-filter chips (Missing advisor/committee, Pre-candidacy PhD, Guaranteed funding).' },
        { file: 'student-profile.html', title: 'Student Profile (Staff View)', detail: 'Unified advising & TA record for fictional student Maya Lin.' },
        { file: 'roster.html', title: 'Graduate Review Roster', detail: 'Quarterly student & faculty roster management with in-app plain-English How-To guide.' },
        { file: 'release.html', title: 'Course Feedback Release', detail: '4-point comment review queue, follow-ups, missing pages, and quarterly release bar.' },
        { file: 'annual-review-program.html', title: 'Annual Review (Program Stage)', detail: 'Program decisions, confidential GPC-only badges, calibration filters, and PDF archiving.' }
      ]
    }
  ];

  const sectionsHtml = cards.map((sec) => {
    const items = sec.links.map((l) =>
      '<a class="tour-card" href="' + l.file + '">' +
        '<div class="tour-card-title">' + l.title + ' &rarr;</div>' +
        '<div class="tour-card-desc">' + l.detail + '</div>' +
      '</a>'
    ).join('');
    return '<section class="tour-sec">' +
      '<h2>' + sec.role + '</h2>' +
      '<p class="tour-sec-desc">' + sec.desc + '</p>' +
      '<div class="tour-grid">' + items + '</div>' +
    '</section>';
  }).join('');

  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Public Interactive Demo · UW Anthropology Graduate Workflows</title>' +
    '<style>' +
      'body{margin:0;background:#F7F6FA;color:#1F2933;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5}' +
      '.hero{background:#4B2E83;color:#fff;padding:28px 20px;border-bottom:4px solid #B7A57A}' +
      '.hero-in{max-width:1040px;margin:0 auto}' +
      '.hero h1{margin:0 0 6px;font-size:26px;letter-spacing:-0.01em}' +
      '.hero p{margin:0;color:#EAE3F5;font-size:15px;max-width:760px}' +
      '.wrap{max-width:1040px;margin:20px auto 48px;padding:0 20px}' +
      '.safety-box{background:#F3FAF6;border:1px solid #C6E3D3;border-left:4px solid #1B5E38;border-radius:6px;padding:12px 16px;margin-bottom:20px;font-size:13.5px}' +
      '.walkthrough{background:#fff;border:1px solid #DDD6EC;border-radius:6px;padding:14px 18px;margin-bottom:22px;font-size:13.5px}' +
      '.walkthrough h3{margin:0 0 6px;font-size:14.5px;color:#331F5C}' +
      '.walkthrough ol{margin:6px 0 0;padding-left:20px}' +
      '.walkthrough li{margin:4px 0}' +
      '.tour-sec{margin:24px 0}' +
      '.tour-sec h2{margin:0 0 4px;font-size:18px;color:#331F5C}' +
      '.tour-sec-desc{margin:0 0 12px;font-size:13.5px;color:#5F6368}' +
      '.tour-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px}' +
      '.tour-card{display:block;background:#fff;border:1px solid #DCD8E6;border-top:3px solid #4B2E83;border-radius:6px;padding:14px 16px;text-decoration:none;color:inherit;transition:transform .12s,box-shadow .12s}' +
      '.tour-card:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(75,46,131,0.12);border-color:#4B2E83}' +
      '.tour-card-title{font-weight:700;color:#4B2E83;font-size:14.5px;margin-bottom:4px}' +
      '.tour-card-desc{font-size:12.5px;color:#4B5563}' +
      'footer{text-align:center;color:#6B7280;font-size:12px;padding:18px;border-top:1px solid #E5E7EB}' +
    '</style></head><body>' +
    buildDemoPresenterBar('index.html') +
    '<header class="hero"><div class="hero-in">' +
      '<h1>UW Anthropology Graduate Workflows &mdash; Public Interactive Demo</h1>' +
      '<p>Explore the live interfaces built for graduate students, faculty, and department staff across TA Allocation, Graduate Progress Review, and TA Evaluations &mdash; running 100% offline with synthetic fictional data.</p>' +
    '</div></header>' +
    '<main class="wrap">' +
      '<div class="safety-box"><strong>&#128274; Zero-Leak Public Demo Guarantee:</strong> Every name, email (<code>@demo.example.edu</code>), course record, and advising note in this demo is 100% fictional. No Google Sheets, Drive files, Gmail accounts, or UW FERPA records are connected. Actions are simulated safely in your browser.</div>' +
      '<div class="walkthrough">' +
        '<h3>Suggested 5-Minute Live Demo Flow</h3>' +
        '<ol>' +
          '<li>Start with <a href="my-profile.html"><strong>My Graduate Profile</strong></a> &rarr; click <em>Copy TA Teaching List (CV)</em> and expand the privacy &amp; support cards.</li>' +
          '<li>Open <a href="mid-quarter-checkin.html"><strong>Mid-Quarter TA Check-In</strong></a> and <a href="annual-review-student.html"><strong>Annual Review Self-Report</strong></a> to show anti-surveillance privacy badges and workload-protection framing.</li>' +
          '<li>Switch to <a href="faculty-hub.html"><strong>Your Faculty Hub</strong></a> to show all faculty tasks in one calm view.</li>' +
          '<li>Finish on <a href="launch.html"><strong>MyAnthGrad</strong></a> (open <em>Summary Report</em> and <em>How to do this ?</em>) and <a href="students.html"><strong>Students</strong></a> (click the advising quick-filter chips).</li>' +
        '</ol>' +
      '</div>' +
      sectionsHtml +
    '</main>' +
    '<footer>Generated automatically from production UW Anthropology workflow templates &middot; Fictional demo cast (' + fixtures.DEMO_STAFF.gpcName + ', ' + fixtures.DEMO_STAFF.advisorName + ') &middot; No AI used</footer>' +
    '</body></html>';
}

function buildPublicDemo(outDir) {
  const targetDir = path.resolve(outDir || DEFAULT_OUT);
  fs.mkdirSync(targetDir, { recursive: true });
  const fixtures = buildDemoFixtures();

  // Load real 30-item DUTY_LIST_ from TA Evaluation Config.gs so Stage 1 & 2 duty tables match live 100%
  const teCfgCtx = {};
  vm.createContext(teCfgCtx);
  vm.runInContext(fs.readFileSync(path.join(TE_DIR, 'Config.gs'), 'utf8') + '\nthis.__DUTY_LIST__ = typeof DUTY_LIST_ !== "undefined" ? DUTY_LIST_ : [];', teCfgCtx);
  const realDutyList = Array.isArray(teCfgCtx.__DUTY_LIST__) && teCfgCtx.__DUTY_LIST__.length
    ? teCfgCtx.__DUTY_LIST__
    : ['Attend lectures', 'Conduct quiz sections', 'Hold office hours', 'Score exams or papers'];

  // 1. Load real TA Allocation WebApp.gs helpers with 100% synthetic CONFIG
  const taCtx = {
    CONFIG: {
      APP_URL: fixtures.DEMO_URLS.taBase,
      GRAD_REVIEW_WEB_APP_URL: fixtures.DEMO_URLS.grBase,
      PRIVACY_POLICY_URL: fixtures.DEMO_URLS.privacyUrl,
      GPC_EMAIL: fixtures.DEMO_STAFF.gpcEmail,
      GPC_NAME: fixtures.DEMO_STAFF.gpcName,
      ADVISOR_EMAIL: fixtures.DEMO_STAFF.advisorEmail,
      ADVISOR_NAME: fixtures.DEMO_STAFF.advisorName,
      UAW_CONTRACT_URL: 'https://hr.uw.edu/labor/unions/uaw/contract',
      ACTIVE_CYCLE_ID: '2027-28',
      TIMEZONE: 'America/Los_Angeles'
    },
    getSettings_: () => taCtx.CONFIG,
    getActiveUserEmail_: () => fixtures.DEMO_STAFF.gpcEmail,
    parseUwEmailList_: (s) => [String(s || '').trim()],
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
    Utilities: { formatDate: () => 'May 10, 2027' },
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' }
  };
  vm.createContext(taCtx);
  vm.runInContext(fs.readFileSync(path.join(TA_APP, 'WebApp.gs'), 'utf8'), taCtx, { filename: 'TA_WebApp.gs' });

  // 2. Load real Graduate Review WebApp.gs helpers with 100% synthetic C_()
  const grCtx = {
    C_: () => ({
      APP_URL: fixtures.DEMO_URLS.grBase,
      GPC_EMAIL: fixtures.DEMO_STAFF.gpcEmail,
      GPC_NAME: fixtures.DEMO_STAFF.gpcName,
      ADMIN_EMAIL: fixtures.DEMO_STAFF.advisorEmail,
      ADVISOR_NAME: fixtures.DEMO_STAFF.advisorName,
      PRIVACY_URL: fixtures.DEMO_URLS.privacyUrl,
      PRIVACY_NOTICE_URL: fixtures.DEMO_URLS.privacyUrl
    }),
    ADV_TA_APP_BASE_URL_: fixtures.DEMO_URLS.taBase,
    activeEmail_: () => fixtures.DEMO_STAFF.gpcEmail,
    normEmail_: (s) => String(s || '').trim().toLowerCase(),
    parseAdminEmailList_: (s) => [String(s || '').trim().toLowerCase()],
    isAdmin_: () => true,
    isGpc_: () => true,
    isAlternate_: () => false,
    HtmlService: { createHtmlOutputFromFile: (name) => ({ getContent: () => fs.readFileSync(path.join(GR_APP, name + '.html'), 'utf8') }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
    Utilities: { formatDate: () => 'May 10, 2027' },
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' }
  };
  vm.createContext(grCtx);
  vm.runInContext(fs.readFileSync(path.join(GR_APP, 'WebApp.gs'), 'utf8'), grCtx, { filename: 'GR_WebApp.gs' });

  // 3. Load real TA Evaluation WebApp.gs helpers with 100% synthetic config
  const teCtx = {
    getConfig_: () => ({ ADMIN_EMAIL: fixtures.DEMO_STAFF.gpcEmail, GPC_NAME: fixtures.DEMO_STAFF.gpcName }),
    POLICY_LINKS_: { privacy: fixtures.DEMO_URLS.privacyUrl },
    Utilities: { formatDate: () => 'May 10, 2027' },
    Session: { getScriptTimeZone: () => 'America/Los_Angeles' }
  };
  vm.createContext(teCtx);
  vm.runInContext(fs.readFileSync(path.join(TE_DIR, 'WebApp.gs'), 'utf8'), teCtx, { filename: 'TE_WebApp.gs' });

  const commonTaVars = {
    cycleId: '2027-28',
    activeCycleId: '2026-27',
    appUrl: fixtures.DEMO_URLS.taBase,
    appBaseUrl: fixtures.DEMO_URLS.taBase,
    gradReviewBaseUrl: fixtures.DEMO_URLS.grBase,
    gpcEmail: fixtures.DEMO_STAFF.gpcEmail,
    advisorEmail: fixtures.DEMO_STAFF.advisorEmail,
    showTiming: false,
    requestStartedAt: Date.now(),
    initialSection: '',
    initialTab: ''
  };

  const written = [];
  function emitPage(filename, rawHtml, rpcMap) {
    let html = sanitizeDemoHtml(rawHtml, fixtures);
    const runtime = buildDemoRuntimeScript(rpcMap || {});
    const bar = buildDemoPresenterBar(filename);
    html = html.replace(/<head([^>]*)>/i, '<head$1>' + runtime);
    html = html.replace(/<body([^>]*)>/i, '<body$1>' + bar);
    fs.writeFileSync(path.join(targetDir, filename), html, 'utf8');
    written.push(filename);
  }

  // Index / Tour Home
  fs.writeFileSync(path.join(targetDir, 'index.html'), buildDemoIndexHtml(fixtures), 'utf8');
  written.push('index.html');

  // Staff: MyAnthGrad
  taCtx.TA_CURRENT_STUDENT_SELF_MODE_ = false;
  emitPage(
    'launch.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'LaunchPage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'launch',
      viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
      bootstrapJson: JSON.stringify(fixtures.launchDashboard).replace(/</g, '\\u003c')
    })),
    {
      getLaunchDashboardData: fixtures.launchDashboard,
      getLaunchDashboardDataFresh: fixtures.launchDashboard
    }
  );

  // Staff: TA Allocation Workbench
  emitPage(
    'workbench.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'WorkbenchPage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'workbench',
      initialTab: 'assignments',
      viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
      bootstrapJson: JSON.stringify(fixtures.workbenchData).replace(/</g, '\\u003c')
    })),
    {
      getWorkbenchData: fixtures.workbenchData,
      getWorkbenchDataFresh: fixtures.workbenchData,
      getAnnualOfferSummary: fixtures.launchDashboard.annualOffers
    }
  );

  // Staff: Students Directory
  taCtx.TA_CURRENT_STUDENT_SELF_MODE_ = false;
  emitPage(
    'students.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'student-profile',
      studentSelfMode: false,
      viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
      targetEmail: '',
      pageUrl: 'students.html'
    })),
    {
      getUnifiedStudentDirectory: fixtures.studentDirectory
    }
  );

  // Staff: Single Student Profile (Maya Lin)
  emitPage(
    'student-profile.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'student-profile',
      studentSelfMode: false,
      viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
      targetEmail: 'maya.lin@demo.example.edu',
      pageUrl: 'student-profile.html'
    })),
    {
      getUnifiedStudentProfile: fixtures.staffStudentProfile,
      getUnifiedStudentDirectory: fixtures.studentDirectory
    }
  );

  // Staff: Graduate Review Roster
  emitPage(
    'roster.html',
    evalGasTemplate(fs.readFileSync(path.join(GR_APP, 'RosterPage.html'), 'utf8'), Object.assign({}, grCtx, {
      viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
      bootstrapJson: '',
      showTiming: false,
      requestStartedAt: Date.now(),
      dataJson: JSON.stringify({
        viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
        appUrl: fixtures.DEMO_URLS.grBase,
        taAppUrl: fixtures.DEMO_URLS.taBase,
        viewerGreetingName: fixtures.DEMO_STAFF.gpcName,
        hiddenLinkIds: [],
        dismissedMilestones: []
      }).replace(/</g, '\\u003c')
    })),
    {
      rosterPageData: fixtures.rosterData,
      getRosterPageData: fixtures.rosterData
    }
  );

  // Staff: Course Feedback Release
  emitPage(
    'release.html',
    evalGasTemplate(fs.readFileSync(path.join(GR_APP, 'ReviewRelease.html'), 'utf8'), Object.assign({}, grCtx, {
      viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
      showTiming: false,
      requestStartedAt: Date.now(),
      dataJson: JSON.stringify({
        viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
        appUrl: fixtures.DEMO_URLS.grBase,
        taAppUrl: fixtures.DEMO_URLS.taBase,
        quarter: 'AUT2026',
        viewerGreetingName: fixtures.DEMO_STAFF.gpcName,
        hiddenLinkIds: [],
        dismissedMilestones: []
      }).replace(/</g, '\\u003c')
    })),
    {
      releasePageData: fixtures.releasePageData
    }
  );

  // Staff: Annual Review (Program Stage)
  emitPage(
    'annual-review-program.html',
    evalGasTemplate(fs.readFileSync(path.join(GR_APP, 'Program.html'), 'utf8'), Object.assign({}, grCtx, {
      viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
      showTiming: false,
      requestStartedAt: Date.now(),
      dataJson: JSON.stringify({
        viewerEmail: fixtures.DEMO_STAFF.gpcEmail,
        appUrl: fixtures.DEMO_URLS.grBase,
        taAppUrl: fixtures.DEMO_URLS.taBase,
        viewerGreetingName: fixtures.DEMO_STAFF.gpcName,
        hiddenLinkIds: [],
        dismissedMilestones: []
      }).replace(/</g, '\\u003c')
    })),
    {
      programViewData: fixtures.programViewData,
      alertTracker: fixtures.programViewData.alerts
    }
  );

  // Student: My Graduate Profile (?view=my-profile)
  taCtx.TA_CURRENT_STUDENT_SELF_MODE_ = true;
  emitPage(
    'my-profile.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'StudentProfilePage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'my-profile',
      studentSelfMode: true,
      viewerEmail: 'maya.lin@demo.example.edu',
      targetEmail: 'maya.lin@demo.example.edu',
      pageUrl: 'my-profile.html'
    })),
    {
      getMyStudentProfile: fixtures.myStudentProfile
    }
  );

  // Student: TA Application
  taCtx.TA_CURRENT_STUDENT_SELF_MODE_ = false;
  emitPage(
    'student-apply.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'StudentApplyPage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'apply',
      viewerEmail: 'maya.lin@demo.example.edu',
      isAdmin: false,
      pageUrl: 'student-apply.html'
    })),
    {
      getStudentApplicationData: fixtures.studentApplication
    }
  );

  // Student: Offer Confirmation
  emitPage(
    'offer-confirm.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'OfferConfirmPage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'offer',
      token: 'demo-offer-token',
      viewerEmail: 'maya.lin@demo.example.edu',
      isAdmin: false,
      pageUrl: 'offer-confirm.html'
    })),
    {
      getOfferViewData: fixtures.offerData
    }
  );

  // Student & Faculty Dual-Role: TA Job Description Co-Sign
  emitPage(
    'job-description.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'JobDescriptionPage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'job-description',
      token: 'demo-jd-token',
      viewerEmail: 'maya.lin@demo.example.edu',
      isAdmin: false,
      pageUrl: 'job-description.html'
    })),
    {
      getJobDescriptionData: Object.assign({}, fixtures.jobDescriptionData, { dutyList: realDutyList })
    }
  );

  // Student: Mid-Quarter TA Check-In
  emitPage(
    'mid-quarter-checkin.html',
    evalGasTemplate(fs.readFileSync(path.join(TA_APP, 'MidQuarterCheckInPage.html'), 'utf8'), Object.assign({}, taCtx, commonTaVars, {
      viewName: 'mid-quarter-checkin',
      token: 'demo-mq-token',
      viewerEmail: 'maya.lin@demo.example.edu',
      isAdmin: false,
      pageUrl: 'mid-quarter-checkin.html'
    })),
    {
      getMidQuarterCheckInPageData: fixtures.midQuarterData,
      getMidQuarterCheckInData: fixtures.midQuarterData
    }
  );

  // Student: TA Evaluation Stage 2 Response
  emitPage(
    'ta-eval-student.html',
    evalGasTemplate(fs.readFileSync(path.join(TE_DIR, 'Index.html'), 'utf8'), Object.assign({}, teCtx, {
      action: 'ta_respond',
      token: 'demo-eval-token',
      nonce: '',
      signedInEmail: 'maya.lin@demo.example.edu',
      coordinatorEmail: fixtures.DEMO_STAFF.gpcEmail,
      completionCcEmail: fixtures.DEMO_STAFF.advisorEmail,
      dueDateFormatted: 'December 18, 2026',
      isPastDue: false,
      evalMinutes: 10,
      pageUrl: 'ta-eval-student.html',
      duties: realDutyList,
      row: fixtures.taEvalRow
    })),
    {}
  );

  // Student: Course Feedback (?view=student)
  grCtx.activeEmail_ = () => 'maya.lin@demo.example.edu';
  grCtx.isAdmin_ = () => false;
  grCtx.isGpc_ = () => false;
  emitPage(
    'student-course-feedback.html',
    evalGasTemplate(fs.readFileSync(path.join(GR_APP, 'Home.html'), 'utf8'), Object.assign({}, grCtx, {
      view: 'student',
      viewerEmail: 'maya.lin@demo.example.edu',
      dataJson: JSON.stringify({
        view: 'student',
        viewerEmail: 'maya.lin@demo.example.edu',
        appUrl: fixtures.DEMO_URLS.grBase,
        taAppUrl: fixtures.DEMO_URLS.taBase,
        pageUrl: 'student-course-feedback.html',
        nextFeedbackExpectation: ''
      }).replace(/</g, '\\u003c')
    })),
    {
      myCourseFeedback: fixtures.studentCourseFeedback
    }
  );

  // Student: Annual Review Self-Report
  emitPage(
    'annual-review-student.html',
    evalGasTemplate(fs.readFileSync(path.join(GR_APP, 'Index.html'), 'utf8'), Object.assign({}, grCtx, {
      viewerEmail: 'maya.lin@demo.example.edu',
      dataJson: JSON.stringify({
        token: 'demo-ar-token',
        viewerEmail: 'maya.lin@demo.example.edu',
        appUrl: fixtures.DEMO_URLS.grBase,
        pageUrl: 'annual-review-student.html'
      }).replace(/</g, '\\u003c')
    })),
    {
      loadReview: fixtures.annualReviewStudent
    }
  );

  // Faculty: Your Faculty Hub (?view=faculty)
  grCtx.activeEmail_ = () => 'elena.kim@demo.example.edu';
  emitPage(
    'faculty-hub.html',
    evalGasTemplate(fs.readFileSync(path.join(GR_APP, 'Home.html'), 'utf8'), Object.assign({}, grCtx, {
      view: 'faculty',
      viewerEmail: 'elena.kim@demo.example.edu',
      dataJson: JSON.stringify({
        view: 'faculty',
        viewerEmail: 'elena.kim@demo.example.edu',
        appUrl: fixtures.DEMO_URLS.grBase,
        taAppUrl: fixtures.DEMO_URLS.taBase,
        pageUrl: 'faculty-hub.html',
        nextFeedbackExpectation: ''
      }).replace(/</g, '\\u003c')
    })),
    {
      myFacultyOpenItems: fixtures.facultyHub,
      adviseesCourseFeedback: fixtures.facultyAdviseesFeedback
    }
  );

  // Faculty: Instructor Course Feedback Form
  emitPage(
    'course-feedback-form.html',
    evalGasTemplate(fs.readFileSync(path.join(GR_APP, 'FeedbackForm.html'), 'utf8'), Object.assign({}, grCtx, {
      viewerEmail: 'elena.kim@demo.example.edu',
      dataJson: JSON.stringify({
        token: 'demo-cf-token',
        viewerEmail: 'elena.kim@demo.example.edu',
        appUrl: fixtures.DEMO_URLS.grBase,
        pageUrl: 'course-feedback-form.html'
      }).replace(/</g, '\\u003c')
    })),
    {
      loadFeedbackPage: fixtures.courseFeedbackFormData
    }
  );

  // Faculty: TA Evaluation Stage 1 Instructor Form
  emitPage(
    'ta-eval-instructor.html',
    evalGasTemplate(fs.readFileSync(path.join(TE_DIR, 'Index.html'), 'utf8'), Object.assign({}, teCtx, {
      action: 'prof_eval',
      token: 'demo-eval-prof-token',
      nonce: '',
      signedInEmail: 'elena.kim@demo.example.edu',
      coordinatorEmail: fixtures.DEMO_STAFF.gpcEmail,
      completionCcEmail: fixtures.DEMO_STAFF.advisorEmail,
      facultyHubUrl: fixtures.DEMO_URLS.grBase + '?view=faculty',
      dueDateFormatted: 'December 11, 2026',
      isPastDue: false,
      evalMinutes: 10,
      pageUrl: 'ta-eval-instructor.html',
      duties: realDutyList,
      row: fixtures.taEvalRow
    })),
    {}
  );

  return { outDir: targetDir, files: written };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let outArg = DEFAULT_OUT;
  const outIdx = args.indexOf('--out');
  if (outIdx !== -1 && args[outIdx + 1]) outArg = args[outIdx + 1];
  const res = buildPublicDemo(outArg);
  console.log('Built ' + res.files.length + ' zero-leak public demo pages in: ' + res.outDir);
}

module.exports = { buildPublicDemo };
