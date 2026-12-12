/**
 * build-demo.js — Builds a 100% offline, zero-leak interactive demo of the
 * UW Anthropology Course Proposal & Change Review Workflow directly from the
 * real production HTML templates and WebApp.gs helpers.
 *
 * Run: node course-proposal-workflow/scripts/build-demo.js [--out <dir>]
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const wfRoot = path.resolve(__dirname, '..');
const appDir = path.join(wfRoot, 'app');

function evalGsHelpers() {
  const ctx = {
    SpreadsheetApp: {}, DriveApp: {}, GmailApp: {}, Session: {}, LockService: {},
    HtmlService: {}, ScriptApp: {}, PropertiesService: {}, Utilities: {}, CacheService: {}
  };
  vm.createContext(ctx);
  ['Config.gs', 'SheetAdmin.gs', 'ProposalCore.gs', 'EmailService.gs', 'ProposalService.gs', 'AiHelperService.gs', 'WebApp.gs'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(appDir, f), 'utf8'), ctx, { filename: f });
  });
  return ctx;
}

function renderTemplate(tplSrc, vars) {
  let code = 'var __out = [];\n';
  let idx = 0;
  const re = /<\?(!?=)?([\s\S]*?)\?>/g;
  let m;
  while ((m = re.exec(tplSrc)) !== null) {
    const lit = tplSrc.slice(idx, m.index);
    if (lit) code += '__out.push(' + JSON.stringify(lit) + ');\n';
    const mode = m[1] || '';
    const body = m[2];
    if (mode === '!=') code += '__out.push(String((' + body.trim() + ') == null ? "" : (' + body.trim() + ')));\n';
    else if (mode === '=') code += '__out.push(__esc(' + body.trim() + '));\n';
    else code += body + '\n';
    idx = m.index + m[0].length;
  }
  const tail = tplSrc.slice(idx);
  if (tail) code += '__out.push(' + JSON.stringify(tail) + ');\n';
  code += 'return __out.join("");';
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const keys = Object.keys(vars);
  const fn = new Function('__esc', ...keys, code);
  return fn(esc, ...keys.map(k => vars[k]));
}

function buildSyntheticFixtures(ctx) {
  const samplePayload = ctx.cpNormalizePayload_({
    applicationType: 'New course application',
    subdisciplineCoord: 'Yes',
    coursePrefix: 'ARCHY',
    courseNumber: '312',
    courseTitle: 'Computational Archaeology and Spatial Analysis',
    abbrevTitle: 'COMP ARCH SPATIAL',
    effectiveQuarter: 'Autumn 2027',
    catalogDescription: 'Introduces quantitative spatial analysis, GIS mapping, and reproducible computational workflows for investigating archaeological landscapes and material culture.',
    recommendedPrep: 'ARCHY 205 or introductory statistics',
    prerequisites: 'None',
    corequisites: 'None',
    genEd: ['Social Sciences (SSc)', 'Reasoning (RSN)'],
    anthroOptions: ['Archaeological Sciences (ASc)'],
    studentTypes: ['Undergraduate Majors/Minors', 'Undergraduate Non-Majors'],
    anticipatedEnrollment: '35',
    justification: 'Fills a key quantitative methods gap in Archaeological Sciences. Piloted twice as ARCHY 369 with 34 and 38 students and strong course evaluations.',
    genEdJustification: 'Over 65% of weekly readings, labs, and assessments train students in social science spatial theory (SSc) alongside reproducible statistical modeling and spatial autocorrelation tests (RSN).',
    accompaniments: 'No',
    curricularRelationships: 'Complements GEOG 360 with an anthropological and heritage-science focus; consulted Geography undergraduate advisor.',
    creditType: 'Fixed',
    creditNumber: '5',
    creditComment: '',
    repeatable: 'No',
    hours: { lecture: 3, quiz: 0, seminar: 0, lab: 2, studio: 0, other: 0, nonInstructional: 10 },
    additionalHoursInfo: '',
    evaluationDetails: 'Weekly reproducible lab notebooks (35%), Midterm spatial critique (20%), Independent landscape analysis project (35%), Structured lab peer-review participation with rubric (10%).',
    deliveryMode: ['In person (required for courses taught in the academic year)'],
    gradingSystem: 'Standard Grading System',
    learningObjectives: 'By the end of this course, students will demonstrate the ability to:\n- Formulate testable archaeological research questions using spatial data.\n- Apply GIS and statistical reasoning (RSN) to evaluate site distributions and social landscapes (SSc).\n- Produce reproducible analytical scripts and clear visual maps.\n- Critically assess ethical and heritage stewardship issues in archaeological data.',
    religiousAck: true,
    syllabusFileName: 'ARCHY_312_v2_syllabus.docx'
  });

  const sampleRow = {
    Proposal_ID: 'CP-2027-001',
    Status: 'CHAIR_REVIEW',
    Status_Label: 'With Curriculum Chair',
    Current_Version: 2,
    Course_Prefix: 'ARCHY',
    Course_Number: '312',
    Course_Title: samplePayload.courseTitle,
    Application_Type: samplePayload.applicationType,
    Effective_Quarter: samplePayload.effectiveQuarter,
    Submitter_Name: 'Prof. Elena Kim',
    Submitter_Email: 'elena.kim@demo.example.edu',
    Assigned_Coordinator_Email: 'marcus.lee@demo.example.edu',
    Created_At: '2026-11-12T18:00:00Z',
    Submitted_At: '2026-11-14T20:15:00Z',
    Updated_At: '2026-12-08T19:30:00Z',
    Last_Action_By: 'marcus.lee@demo.example.edu',
    Last_Action_Note: 'Strong syllabus and clear RSN/SSc alignment. Tightened catalog description to 176 characters and approved for Curriculum Chair.',
    Latest_Syllabus_File_ID: 'demo-file-1',
    Latest_Syllabus_Name: 'ARCHY_312_v2_syllabus.docx',
    Latest_Syllabus_Url: '#demo-syllabus'
  };

  const proposalsList = [
    sampleRow,
    {
      Proposal_ID: 'CP-2027-002', Status: 'SUBDISCIPLINE_REVIEW', Status_Label: 'Sub-Discipline Review', Current_Version: 1,
      Course_Prefix: 'BIO A', Course_Number: '345', Course_Title: 'Human Evolutionary Immunology and Health',
      Application_Type: 'New course application', Effective_Quarter: 'Winter 2028',
      Submitter_Name: 'Dr. Samira Patel', Submitter_Email: 'samira.patel@demo.example.edu',
      Assigned_Coordinator_Email: 'david.osei@demo.example.edu',
      Submitted_At: '2026-12-05T17:10:00Z', Updated_At: '2026-12-05T17:10:00Z',
      Last_Action_By: 'samira.patel@demo.example.edu', Last_Action_Note: 'Initial instructor submission.',
      Latest_Syllabus_Name: 'BIOA_345_v1_syllabus.docx', Latest_Syllabus_Url: '#demo-syllabus', canEdit: false
    },
    {
      Proposal_ID: 'CP-2027-003', Status: 'REVISIONS_REQUESTED', Status_Label: 'Revisions Requested', Current_Version: 1,
      Course_Prefix: 'ANTH', Course_Number: '275', Course_Title: 'Urban Food Systems and Community Ecology',
      Application_Type: 'Course change application', Effective_Quarter: 'Autumn 2027',
      Submitter_Name: 'Prof. Elena Kim', Submitter_Email: 'elena.kim@demo.example.edu',
      Assigned_Coordinator_Email: 'nadia.cho@demo.example.edu',
      Submitted_At: '2026-11-28T21:00:00Z', Updated_At: '2026-12-04T18:20:00Z',
      Last_Action_By: 'nadia.cho@demo.example.edu', Last_Action_Note: 'Please add the explicit participation rubric to the syllabus (participation is 15%) and highlight added syllabus text in yellow.',
      Latest_Syllabus_Name: 'ANTH_275_v1_syllabus.pdf', Latest_Syllabus_Url: '#demo-syllabus', canEdit: true
    }
  ];

  const revisions = [
    {
      Revision_ID: 'CP-2027-001-v2', Version_Num: 2, Timestamp: '2026-12-08T19:30:00Z',
      Actor_Email: 'marcus.lee@demo.example.edu', Actor_Role: 'COORDINATOR', Action: 'APPROVE_TO_CHAIR',
      Comment: sampleRow.Last_Action_Note,
      diffs: [
        { key: 'courseTitle', label: 'Course Title', before: 'Computational Archaeology & Spatial Analysis', after: 'Computational Archaeology and Spatial Analysis' },
        { key: 'abbrevTitle', label: 'Abbreviated Transcript Title', before: 'COMP ARCHY SPATIAL', after: 'COMP ARCH SPATIAL' }
      ],
      Syllabus_Name: 'ARCHY_312_v2_syllabus.docx', Syllabus_Url: '#demo-syllabus'
    },
    {
      Revision_ID: 'CP-2027-001-v1', Version_Num: 1, Timestamp: '2026-11-14T20:15:00Z',
      Actor_Email: 'elena.kim@demo.example.edu', Actor_Role: 'INSTRUCTOR', Action: 'SUBMIT',
      Comment: 'Initial instructor submission.', diffs: [],
      Syllabus_Name: 'ARCHY_312_v1_syllabus.docx', Syllabus_Url: '#demo-syllabus'
    }
  ];

  return {
    formMeta: {
      viewerEmail: 'elena.kim@demo.example.edu',
      viewerName: 'Prof. Elena Kim',
      role: { email: 'elena.kim@demo.example.edu', isChair: false, isCoordinator: false, coordPrefixes: [], isStaff: false },
      safeMode: true,
      aiEnabled: true,
      appUrl: '',
      syllabusTemplateUrl: 'https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0',
      chairName: 'Dr. Alex Rivera',
      chairEmail: 'alex.rivera@demo.example.edu',
      coordinators: {
        ARCHY: { prefix: 'ARCHY', name: 'Dr. Marcus Lee (ARCHY Coordinator)', email: 'marcus.lee@demo.example.edu' },
        'BIO A': { prefix: 'BIO A', name: 'Dr. David Osei (BIO A Coordinator)', email: 'david.osei@demo.example.edu' },
        ANTH: { prefix: 'ANTH', name: 'Dr. Nadia Cho (ANTH Coordinator)', email: 'nadia.cho@demo.example.edu' }
      },
      existingProposal: null,
      payload: samplePayload,
      recentRevisions: []
    },
    myProposals: {
      viewerEmail: 'elena.kim@demo.example.edu',
      role: { isChair: false, isStaff: false, coordPrefixes: [] },
      safeMode: true,
      aiEnabled: true,
      appUrl: '',
      proposals: proposalsList.filter(p => p.Submitter_Email === 'elena.kim@demo.example.edu')
    },
    reviewData: {
      viewerEmail: 'alex.rivera@demo.example.edu',
      role: { isChair: true, isCoordinator: false, coordPrefixes: [], isStaff: true },
      effectiveRole: 'CHAIR',
      allowedActions: ['CHAIR_EDIT', 'RETURN_FOR_REVISIONS', 'ADVANCE_FACULTY_VOTE', 'MARK_SUBMITTED_UWCO', 'MARK_APPROVED', 'MARK_WITHDRAWN'],
      safeMode: true,
      aiEnabled: true,
      appUrl: '',
      chairName: 'Dr. Alex Rivera',
      chairEmail: 'alex.rivera@demo.example.edu',
      coordinator: { prefix: 'ARCHY', name: 'Dr. Marcus Lee', email: 'marcus.lee@demo.example.edu' },
      proposal: sampleRow,
      payload: samplePayload,
      hoursSummary: ctx.cpComputeHoursSummary_(samplePayload.hours, samplePayload.creditType, samplePayload.creditNumber),
      kualiSummary: ctx.cpFormatKualiSummary_(sampleRow, samplePayload),
      revisions: revisions
    },
    queueData: {
      viewerEmail: 'alex.rivera@demo.example.edu',
      role: { isChair: true, isCoordinator: false, coordPrefixes: [], isStaff: true },
      safeMode: true,
      aiEnabled: true,
      appUrl: '',
      counts: { total: 3, subdisciplineReview: 1, revisionsRequested: 1, chairReview: 1, facultyVote: 0, submittedUwco: 0, approved: 0 },
      proposals: proposalsList,
      settings: {
        CHAIR_NAME: 'Dr. Alex Rivera', CHAIR_EMAIL: 'alex.rivera@demo.example.edu',
        COORD_ARCHY_NAME: 'Dr. Marcus Lee', COORD_ARCHY_EMAIL: 'marcus.lee@demo.example.edu',
        COORD_BIOA_NAME: 'Dr. David Osei', COORD_BIOA_EMAIL: 'david.osei@demo.example.edu',
        COORD_ANTH_NAME: 'Dr. Nadia Cho', COORD_ANTH_EMAIL: 'nadia.cho@demo.example.edu',
        REMIND_COORD_DAYS: '7',
        REMIND_INSTRUCTOR_DAYS: '14', REMIND_CHAIR_DAYS: '14', ADDITIONAL_ADMIN_EMAILS: '',
        SYLLABUS_TEMPLATE_URL: 'https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0'
      }
    }
  };
}

function demoBarHtml(active) {
  const links = [
    ['index.html', 'Demo Home'],
    ['apply.html', 'Instructor Application (31 Qs)'],
    ['my-proposals.html', 'My Proposals Tracker'],
    ['review.html', 'Coordinator / Chair Review & Diff'],
    ['queue.html', 'Committee Queue & Settings']
  ];
  return '<div style="background:#1A122B;color:#F5E6C4;padding:7px 14px;font-size:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;border-bottom:2px solid #85754D" class="no-print">' +
    '<strong style="background:#85754D;color:#1A122B;padding:2px 7px;border-radius:3px">DEMO MODE · Synthetic Data Only</strong>' +
    links.map(([h, l]) => '<a href="' + h + '" style="color:' + (h === active ? '#1A122B' : '#E8E3F5') + ';background:' + (h === active ? '#F5E6C4' : 'rgba(255,255,255,0.1)') + ';padding:3px 9px;border-radius:3px;text-decoration:none;font-weight:600">' + l + '</a>').join('') +
  '</div>';
}

function shimScript(fixtures) {
  return '<script>' +
    'window.__DEMO_DATA__=' + JSON.stringify(fixtures).replace(/</g, '\\u003c') + ';' +
    'window.google={script:{run:new Proxy({},{get:function(_,prop){' +
      'var _ok=function(){},_fail=function(){};' +
      'var runner={withSuccessHandler:function(f){_ok=f;return proxy;},withFailureHandler:function(f){_fail=f;return proxy;}};' +
      'var proxy=new Proxy(runner,{get:function(t,fn){' +
        'if(fn in t)return t[fn];' +
        'return function(arg){setTimeout(function(){' +
          'var D=window.__DEMO_DATA__;' +
          'if(fn==="getProposalFormData")return _ok(D.formMeta);' +
          'if(fn==="getMyProposalsData")return _ok(D.myProposals);' +
          'if(fn==="getReviewProposalData")return _ok(D.reviewData);' +
          'if(fn==="getQueueData")return _ok(D.queueData);' +
          'if(fn==="saveProposalDraft")return _ok({ok:true,proposalId:"CP-2027-001",status:"DRAFT",savedAt:new Date().toISOString(),syllabus:{fileName:"ARCHY_312_v2_syllabus.docx",fileUrl:"#demo-syllabus"}});' +
          'if(fn==="deleteProposalDraft")return _ok({ok:true,proposalId:arg||"CP-2027-001"});' +
          'if(fn==="submitProposal")return _ok({ok:true,proposalId:"CP-2027-004",status:"SUBDISCIPLINE_REVIEW",statusLabel:"Sub-Discipline Review",version:1,coordinatorName:"Dr. Marcus Lee",coordinatorEmail:"marcus.lee@demo.example.edu",reviewUrl:"review.html",safeMode:true,emailSent:true,warnings:[]});' +
          'if(fn==="reviewProposalAction")return _ok({ok:true,proposalId:"CP-2027-001",status:(arg&&arg.action==="RETURN_FOR_REVISIONS"?"REVISIONS_REQUESTED":"FACULTY_VOTE"),statusLabel:"Demo Updated",version:3,diffs:[]});' +
          'if(fn==="sendManualProposalReminder")return _ok({ok:true,sent:true,safeMode:true,recipient:"demo@demo.example.edu"});' +
          'if(fn==="saveCourseProposalSettings"||fn==="toggleCourseProposalSafeMode")return _ok({ok:true,safeMode:true,settings:D.queueData.settings});' +
          'if(fn==="suggestCourseProposalField"){var t=arg&&arg.target;if(t==="abbrevTitle")return _ok({ok:true,source:"gemini",candidates:["COMP ARCH SPATIAL","COMPUTAT ARCH","COMP ARCH ANAL"]});if(t==="genEd")return _ok({ok:true,source:"gemini",genEd:["Social Sciences (SSc)","Reasoning (RSN)"],rationale:"Demo AI match: combines archaeological social analysis (SSc) with quantitative GIS/statistical reasoning (RSN)."});if(t==="anthroOptions")return _ok({ok:true,source:"gemini",options:["Archaeological Sciences (ASc)"],rationale:"Demo AI match: focuses on GIS, spatial analysis, and computational archaeological methods."});return _ok({ok:true,source:"gemini",draft:"ARCHY 312 requests Social Sciences (SSc) and Reasoning (RSN) designations. More than 50% of course readings, weekly labs, and graded projects apply statistical and GIS reasoning (RSN) to examine archaeological social landscapes and material culture (SSc), specifically through [name 2-3 syllabus assignments]."});}' +
          'if(fn==="submitCourseProposalIssueReport")return _ok({ok:true});' +
          '_ok({ok:true});' +
        '},40);};' +
      '}});' +
      'if(prop==="withSuccessHandler")return runner.withSuccessHandler;' +
      'if(prop==="withFailureHandler")return runner.withFailureHandler;' +
      'return proxy[prop];' +
    '}})}};' +
  '</script>';
}

function buildDemo(outDirArg) {
  const outDir = outDirArg || path.join(wfRoot, 'demo-site');
  fs.mkdirSync(outDir, { recursive: true });
  const ctx = evalGsHelpers();
  const fixtures = buildSyntheticFixtures(ctx);

  const pages = [
    { file: 'ApplyPage.html', out: 'apply.html', view: 'apply', proposalId: '', email: 'elena.kim@demo.example.edu', isStaff: true },
    { file: 'MyProposalsPage.html', out: 'my-proposals.html', view: 'my-proposals', proposalId: '', email: 'elena.kim@demo.example.edu', isStaff: true },
    { file: 'ReviewPage.html', out: 'review.html', view: 'review', proposalId: 'CP-2027-001', email: 'alex.rivera@demo.example.edu', isStaff: true },
    { file: 'QueuePage.html', out: 'queue.html', view: 'queue', proposalId: '', email: 'alex.rivera@demo.example.edu', isStaff: true }
  ];

  pages.forEach(pg => {
    const raw = fs.readFileSync(path.join(appDir, pg.file), 'utf8');
    let html = renderTemplate(raw, {
      getCpSharedStyles_: ctx.getCpSharedStyles_,
      getCpSharedScript_: ctx.getCpSharedScript_,
      renderCpNavHtml_: ctx.renderCpNavHtml_,
      renderCpFooterHtml_: ctx.renderCpFooterHtml_,
      viewName: pg.view,
      proposalId: pg.proposalId,
      viewerEmail: pg.email,
      isStaff: pg.isStaff,
      isChair: pg.isStaff,
      appBaseUrl: '',
      chairEmail: 'alex.rivera@demo.example.edu',
      chairName: 'Dr. Alex Rivera',
      syllabusTemplateUrl: 'https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0',
      privacyUrl: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/course-proposal-workflow/README.md#privacy-and-access'
    });
    // Rewrite internal view links to local demo files
    html = html
      .replace(/href="\?view=apply([^"]*)"/g, 'href="apply.html"')
      .replace(/href="\?view=my-proposals([^"]*)"/g, 'href="my-proposals.html"')
      .replace(/href="\?view=review([^"]*)"/g, 'href="review.html"')
      .replace(/href="\?view=queue([^"]*)"/g, 'href="queue.html"')
      .replace(/<base target="_top">/i, '')
      .replace(/<\/head>/i, shimScript(fixtures) + '\n</head>')
      .replace(/<body([^>]*)>/i, '<body$1>\n' + demoBarHtml(pg.out));
    fs.writeFileSync(path.join(outDir, pg.out), html, 'utf8');
  });

  const indexHtml = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>UW Anthropology Course Proposal Workflow — Interactive Demo</title>' + ctx.getCpSharedStyles_() + '</head><body>' +
    demoBarHtml('index.html') +
    '<header class="cp-hero"><div class="cp-hero-inner"><div><div class="eyebrow">Zero-Leak Interactive Demo</div><h1>UW Anthropology Course Proposal &amp; Change Review Workflow</h1><p>Explore all four views built directly from the live app templates with 100% synthetic data.</p></div></div></header>' +
    '<main><div class="grid2">' +
      '<div class="card"><h2>1. Instructor Application (31 Questions)</h2><p>Guided 5-step UW Kuali CM form with live character counters, &amp; guard, credit-to-hours calculator, policy guidance, and syllabus upload.</p><a class="btn" href="apply.html">Open Instructor Application &rarr;</a></div>' +
      '<div class="card"><h2>2. My Proposals Tracker</h2><p>Instructors track drafts, revision requests, committee review progress, and coordinator edits in one place.</p><a class="btn" href="my-proposals.html">Open My Proposals &rarr;</a></div>' +
      '<div class="card"><h2>3. Coordinator &amp; Chair Review + Diff</h2><p>Inspect all 31 fields, view highlighted coordinator edits (Before &rarr; After), edit directly, return for revisions, advance to faculty vote/UWCO, or copy for Kuali CM.</p><a class="btn" href="review.html">Open Review Workspace &rarr;</a></div>' +
      '<div class="card"><h2>4. Committee Queue &amp; Settings</h2><p>Sub-discipline coordinators see their own prefix queue; the Curriculum Chair sees all ARCHY/BIO A/ANTH proposals plus Safe Mode and routing settings.</p><a class="btn" href="queue.html">Open Review Queue &rarr;</a></div>' +
    '</div></main></body></html>';
  fs.writeFileSync(path.join(outDir, 'index.html'), indexHtml, 'utf8');
  return { outDir, count: pages.length + 1 };
}

if (require.main === module) {
  const idx = process.argv.indexOf('--out');
  const outArg = idx !== -1 && process.argv[idx + 1] ? path.resolve(process.argv[idx + 1]) : null;
  const res = buildDemo(outArg);
  console.log('Built ' + res.count + ' zero-leak Course Proposal demo pages in: ' + res.outDir);
}

module.exports = { buildDemo };
