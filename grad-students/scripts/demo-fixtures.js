'use strict';

/**
 * 100% synthetic, zero-FERPA fixtures for the Wave BF Public Interactive Demo.
 *
 * Uses exact live server payload shapes across TA Allocation, Graduate Review,
 * and TA Evaluation so every widget, KPI, SVG progress bar, link, and button
 * renders identically to production while remaining 100% disconnected from UW data.
 *
 * HARD RULES (verified automatically by wave_bf.test.js):
 * - ZERO real student or faculty names.
 * - ZERO real UW emails (all demo personas use @demo.example.edu).
 * - ZERO real Google Spreadsheet IDs, Drive file IDs, or Apps Script deployment IDs.
 */

const DEMO_HOST = 'https://demo.uw-anthro.local';
const DEMO_SHEET_URL = 'https://docs.google.com/spreadsheets/d/DEMO_SHEET_ONLY/edit';
const DEMO_DOC_URL = 'https://docs.google.com/document/d/DEMO_DOC_ONLY/edit';
const DEMO_PDF_URL = 'https://drive.google.com/file/d/DEMO_PDF_ONLY/view';
const DEMO_MYGRAD_URL = 'https://webappssecure.grad.uw.edu/DEMO_MYGRAD_ONLY';

const DEMO_URLS = {
  taBase: DEMO_HOST + '/ta',
  grBase: DEMO_HOST + '/gr',
  evalBase: DEMO_HOST + '/ta-eval-student.html',
  privacyUrl: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/README.md#shared-privacy-security-ux-and-performance-baseline'
};

const DEMO_STAFF = {
  gpcName: 'Dr. Alex Rivera',
  gpcEmail: 'gpc@demo.example.edu',
  advisorName: 'Sam Taylor',
  advisorEmail: 'grad-advisor@demo.example.edu'
};

const DEMO_STUDENTS = [
  {
    email: 'maya.lin@demo.example.edu',
    netId: 'maya.lin',
    name: 'Maya Lin',
    preferredFirst: 'Maya',
    program: 'PhD',
    subfield: 'Archaeology',
    entryQuarter: 'AUT24',
    entryQuarterLabel: 'Autumn 2024',
    status: 'ACTIVE',
    statusGroup: 'active',
    advisorDisplay: 'Prof. Elena Kim',
    openTodoCount: 1,
    missingAdvisorOrComm: false,
    preCandidacyPhd: false,
    guaranteedFundingActive: true,
    profileUrl: DEMO_HOST + '/student-profile.html',
    mygradStudentUrl: DEMO_MYGRAD_URL
  },
  {
    email: 'devon.brooks@demo.example.edu',
    netId: 'devon.brooks',
    name: 'Devon Brooks',
    preferredFirst: 'Devon',
    program: 'PhD',
    subfield: 'Sociocultural',
    entryQuarter: 'AUT25',
    entryQuarterLabel: 'Autumn 2025',
    status: 'ACTIVE',
    statusGroup: 'active',
    advisorDisplay: '',
    openTodoCount: 1,
    missingAdvisorOrComm: true,
    preCandidacyPhd: true,
    guaranteedFundingActive: true,
    profileUrl: DEMO_HOST + '/student-profile.html',
    mygradStudentUrl: DEMO_MYGRAD_URL
  },
  {
    email: 'jordan.chen@demo.example.edu',
    netId: 'jordan.chen',
    name: 'Jordan Chen',
    preferredFirst: 'Jordan',
    program: 'PhD',
    subfield: 'Biological Anthropology',
    entryQuarter: 'AUT23',
    entryQuarterLabel: 'Autumn 2023',
    status: 'ACTIVE',
    statusGroup: 'active',
    advisorDisplay: 'Prof. Marcus Lee',
    openTodoCount: 0,
    missingAdvisorOrComm: true,
    preCandidacyPhd: true,
    guaranteedFundingActive: false,
    profileUrl: DEMO_HOST + '/student-profile.html',
    mygradStudentUrl: DEMO_MYGRAD_URL
  },
  {
    email: 'priya.nair@demo.example.edu',
    netId: 'priya.nair',
    name: 'Priya Nair',
    preferredFirst: 'Priya',
    program: 'PhD',
    subfield: 'Sociocultural',
    entryQuarter: 'AUT22',
    entryQuarterLabel: 'Autumn 2022',
    status: 'ACTIVE',
    statusGroup: 'active',
    advisorDisplay: 'Prof. Samira Patel',
    openTodoCount: 0,
    missingAdvisorOrComm: false,
    preCandidacyPhd: false,
    guaranteedFundingActive: true,
    profileUrl: DEMO_HOST + '/student-profile.html',
    mygradStudentUrl: DEMO_MYGRAD_URL
  },
  {
    email: 'tomas.herrera@demo.example.edu',
    netId: 'tomas.herrera',
    name: 'Tomas Herrera',
    preferredFirst: 'Tomas',
    program: 'MA',
    subfield: 'Archaeology',
    entryQuarter: 'AUT26',
    entryQuarterLabel: 'Autumn 2026',
    status: 'ACTIVE',
    statusGroup: 'active',
    advisorDisplay: 'Prof. Elena Kim',
    openTodoCount: 0,
    missingAdvisorOrComm: false,
    preCandidacyPhd: false,
    guaranteedFundingActive: false,
    profileUrl: DEMO_HOST + '/student-profile.html',
    mygradStudentUrl: DEMO_MYGRAD_URL
  },
  {
    email: 'amina.okafor@demo.example.edu',
    netId: 'amina.okafor',
    name: 'Amina Okafor',
    preferredFirst: 'Amina',
    program: 'PhD',
    subfield: 'Biological Anthropology',
    entryQuarter: 'AUT23',
    entryQuarterLabel: 'Autumn 2023',
    status: 'ON_LEAVE',
    statusGroup: 'on_leave',
    leaveEnds: 'SPR27',
    advisorDisplay: 'Prof. David Osei',
    openTodoCount: 0,
    missingAdvisorOrComm: false,
    preCandidacyPhd: true,
    guaranteedFundingActive: false,
    profileUrl: DEMO_HOST + '/student-profile.html',
    mygradStudentUrl: DEMO_MYGRAD_URL
  }
];

function makeDemoBulletSvg(done, total, opts) {
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
  const fill = (opts && opts.fill) || (pct >= 100 ? '#1B5E38' : '#4B2E83');
  const barW = Math.round((pct / 100) * 140);
  return '<svg class="metric-svg" width="144" height="12" viewBox="0 0 144 12" role="img" aria-label="' + pct + '% complete">' +
    '<rect x="1" y="2" width="142" height="8" rx="3" fill="#ECEAF2" stroke="#D5D0E0" stroke-width="0.8"/>' +
    (barW > 0 ? '<rect x="2" y="3" width="' + barW + '" height="6" rx="2" fill="' + fill + '"/>' : '') +
    '</svg>';
}

function buildDemoFixtures(helpers) {
  const h = helpers || {};
  const bullet = typeof h.buildMetricBulletSvg_ === 'function'
    ? (done, total) => h.buildMetricBulletSvg_(done, total, { label: done + ' / ' + total })
    : (done, total) => makeDemoBulletSvg(done, total);

  const launchTasks = [
    { key: 'advisorCommitteeAudit', step: 1, cadenceCode: 'A1', label: 'Advisor & Committee Audit', cadence: 'annual', description: 'Checks active and on-leave students in MyGrad so everyone has a faculty advisor and every post-MA PhD student has an active doctoral committee.', done: 36, total: 38, pct: 95, detail: '36 / 38 compliant', activityState: 'in_progress', view: 'launch', bulletSvg: bullet(36, 38) },
    { key: 'prepareCycle', step: 2, cadenceCode: 'A2', label: 'Prepare Roster, Dates & Funding Ledger', cadence: 'annual', description: 'Confirm academic year dates, refresh the student roster, sync MyGrad IDs, and check earlier funding letters before opening faculty and student pages.', done: 4, total: 4, pct: 100, detail: 'Roster, dates & funding ledger ready', activityState: 'completed', completed: true, view: 'launch', bulletSvg: bullet(4, 4) },
    { key: 'facultyReview', step: 3, cadenceCode: 'A3', label: 'Collect Faculty Course Updates', cadence: 'annual', description: 'Instructors check their Part II course descriptions and TA criteria on the Faculty Course Update page, then confirm no changes or propose edits.', done: 2, total: 3, pending: 1, pct: 67, detail: '2 of 3 courses updated', activityState: 'in_progress', view: 'curation', bulletSvg: bullet(2, 3) },
    { key: 'forecastCoverage', step: 4, cadenceCode: 'A4', label: 'Publish ASE Document (Part II Courses)', cadence: 'annual', description: 'Check the Curriculum Forecast against Part II courses in the ASE Document Editor, then publish the official ASE Document for students and faculty.', done: 18, total: 18, pct: 100, detail: 'v2.1 published (18 courses)', activityState: 'completed', completed: true, view: 'curation', bulletSvg: bullet(18, 18) },
    { key: 'applicationsAndFunding', step: 5, cadenceCode: 'A5', label: 'Collect Student TA Applications & Verify Funding', cadence: 'annual', description: 'Students submit TA applications, availability, CVs, and funding offer letters. Funding letters are checked against the multi-year funding ledger.', done: 24, total: 24, pct: 100, detail: '24 applications submitted · 14 verified funded', activityState: 'completed', completed: true, view: 'workbench', bulletSvg: bullet(24, 24) },
    { key: 'rankAndSendOffers', step: 6, cadenceCode: 'A6', label: 'Rank Applicants & Send Annual TA Offers', cadence: 'annual', description: 'Rank applicants by ASE Part I rules, check guaranteed funding on the Workbench, and send annual TA appointment offers (course notices go out later in Q1).', done: 3, total: 4, pct: 75, detail: '3 of 4 annual offers accepted', activityState: 'in_progress', view: 'workbench', bulletSvg: bullet(3, 4) },
    { key: 'annualGradReview', step: 7, cadenceCode: 'A7', label: 'Annual Reviews', cadence: 'annual', description: 'Runs each Spring in the Graduate Review app: students submit self-reports, advisors review, the GPC adds the program decision, and signed PDFs are archived.', done: 32, total: 38, pct: 84, detail: '32 / 38 finalized', activityState: 'in_progress', view: 'program', bulletSvg: bullet(32, 38) },
    { key: 'quarterlyCourseNotices', step: 8, cadenceCode: 'Q1', label: 'Send Quarterly TA Course Assignments', cadence: 'quarterly', description: 'Before each quarter starts, send course notice emails from the Workbench telling each TA and instructor their course, schedule, and weekly timesheet link.', done: 19, total: 19, pct: 100, detail: '19 / 19 quarterly assignments sent', activityState: 'completed', completed: true, view: 'workbench', bulletSvg: bullet(19, 19) },
    { key: 'jobDescriptions', step: 9, cadenceCode: 'Q2', label: 'Start-of-Quarter TA Job Descriptions', cadence: 'quarterly', description: 'After a TA accepts, the instructor gets a link to the TA Job Description form to finish before classes start. The TA countersigns and both receive a PDF.', done: 2, total: 3, pct: 67, detail: '2 of 3 signed', activityState: 'in_progress', view: 'workbench', bulletSvg: bullet(2, 3), outstanding: { heading: 'Job descriptions not signed', totalCount: 1, moreCount: 0, rows: [{ who: 'Devon Brooks', studentEmail: 'devon.brooks@demo.example.edu', what: 'AUT 2027 ANTH 101: waiting for the TA to sign', when: 'last email Oct 20', quarter: 'AUT 2027' }] } },
    { key: 'midQuarterCheckIn', step: 10, cadenceCode: 'Q3', label: 'Mid-Quarter TA Check-In', cadence: 'quarterly', description: 'Invite active TAs mid-quarter to share how the course is going, flag any support needs, and confirm their weekly timesheet. Responses stay private with the GPC.', done: 2, total: 3, pct: 67, detail: '2 of 3 submitted', activityState: 'in_progress', view: 'workbench', bulletSvg: bullet(2, 3), breakdown: { pendingByQuarter: { ALL: 1, 'AUT 2027': 1 } }, outstanding: { heading: 'Mid-quarter check-ins not answered', totalCount: 1, moreCount: 0, rows: [{ who: 'Devon Brooks', studentEmail: 'devon.brooks@demo.example.edu', what: 'AUT 2027 ANTH 101: invited, no answer yet', when: 'invited Oct 28', quarter: 'AUT 2027' }] } },
    { key: 'courseFeedback', step: 11, cadenceCode: 'Q4', label: 'Quarterly Course Feedback', cadence: 'quarterly', description: 'Runs each quarter in the Graduate Review app: import course enrollments, collect instructor feedback on graduate students, and release comments to students.', done: 51, total: 56, pct: 91, detail: '51 / 56 released', activityState: 'in_progress', view: 'release', bulletSvg: bullet(51, 56) },
    { key: 'evaluationsAndTimesheets', step: 12, cadenceCode: 'Q5', label: 'End-of-Quarter TA Evaluations', cadence: 'quarterly', description: 'Push confirmed TA assignments to the TA Evaluation app at the end of each quarter, then sync signed evaluations and archived timesheets back here.', done: 16, total: 19, pct: 84, detail: '16 / 19 completed', activityState: 'in_progress', view: 'workbench', bulletSvg: bullet(16, 19) }
  ];

  const launchDashboard = {
    appUrl: DEMO_URLS.taBase,
    studentApplyUrl: DEMO_HOST + '/student-apply.html',
    aseDocUrl: DEMO_DOC_URL,
    myGradUrl: DEMO_MYGRAD_URL,
    cycle: {
      Cycle_ID: '2027-28',
      Status: 'PLANNING',
      Quarter_AU: 'AUT 2027',
      Quarter_WI: 'WIN 2028',
      Quarter_SP: 'SPR 2028',
      Published_Version: 'v2.1',
      Faculty_Open_Date: '2027-01-20',
      Faculty_Due_Date: '2027-02-15',
      App_Open_Date: '2027-03-15',
      App_Due_Date: '2027-04-15',
      Contract_Start_AU: '2027-09-16',
      Contract_Start_WI: '2027-12-16',
      Contract_Start_SP: '2028-03-16'
    },
    cycleSwitcher: {
      currentAcademicYear: { cycleId: '2026-27', label: '2026-27 (Current Academic Year)', quartersLabel: 'AU26–SP27' },
      nextAcademicYear: { cycleId: '2027-28', label: '2027-28 (Next Academic Year)', quartersLabel: 'AU27–SP28' },
      cycles: [
        { cycleId: '2026-27', quartersLabel: 'AU26–SP27' },
        { cycleId: '2027-28', quartersLabel: 'AU27–SP28' }
      ]
    },
    activePortalCycleId: '2026-27',
    isDryRunCycle: false,
    safeModeEmailOnly: false,
    viewerEmail: DEMO_STAFF.gpcEmail,
    isGpc: true,
    gpc: {
      name: DEMO_STAFF.gpcName,
      email: DEMO_STAFF.gpcEmail,
      advisorName: DEMO_STAFF.advisorName,
      advisorEmail: DEMO_STAFF.advisorEmail,
      additionalAdmins: []
    },
    cycles: [
      { Cycle_ID: '2026-27', Status: 'ACTIVE' },
      { Cycle_ID: '2027-28', Status: 'PLANNING' }
    ],
    roster: {
      gradReviewActiveCount: 38,
      incomingPendingCount: 4
    },
    applicationsSummary: {
      submittedCount: 24,
      draftCount: 2
    },
    advisorAudit: {
      totalAudited: 38,
      flaggedCount: 2,
      compliantCount: 36,
      lastAuditQuarter: 'AUT27',
      flagged: [
        { name: 'Devon Brooks', email: 'devon.brooks@demo.example.edu', gaps: ['Faculty Advisor / Chair not registered on MyGrad'] },
        { name: 'Jordan Chen', email: 'jordan.chen@demo.example.edu', gaps: ['Active Doctoral Supervisory Committee not registered on MyGrad (Post-MA PhD)'] }
      ],
      resolved: []
    },
    gradReviewSummary: {
      annualReview: { total: 38, finalizedCount: 32 },
      courseFeedback: { total: 56, releasedCount: 51 }
    },
    facultyCourseRows: [
      { courseCode: 'ANTH 101', courseTitle: 'Exploring Sociocultural Diversity', leadInstructor: 'Prof. Samira Patel', status: 'NOT_RESPONDED', updatedAt: '' },
      { courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', leadInstructor: 'Prof. Elena Kim', status: 'CONFIRMED', updatedAt: '2027-02-10' },
      { courseCode: 'BIO A 201', courseTitle: 'Principles of Biological Anthropology', leadInstructor: 'Prof. Marcus Lee', status: 'EDITS_PROPOSED', updatedAt: '2027-02-12' }
    ],
    annualOffers: {
      total: 4,
      sent: 4,
      accepted: 3,
      declined: 0,
      pending: 1,
      candidates: [
        { studentName: 'Maya Lin', studentEmail: 'maya.lin@demo.example.edu', offeredQuarters: ['AUT 2027', 'WIN 2028', 'SPR 2028'], guaranteedQuarters: ['AUT', 'WIN', 'SPR'], offerStatus: 'ACCEPTED', sentAt: '2027-05-01', respondedAt: '2027-05-03' },
        { studentName: 'Priya Nair', studentEmail: 'priya.nair@demo.example.edu', offeredQuarters: ['AUT 2027', 'WIN 2028', 'SPR 2028'], guaranteedQuarters: ['AUT', 'WIN', 'SPR'], offerStatus: 'ACCEPTED', sentAt: '2027-05-01', respondedAt: '2027-05-02' },
        { studentName: 'Devon Brooks', studentEmail: 'devon.brooks@demo.example.edu', offeredQuarters: ['AUT 2027', 'WIN 2028'], guaranteedQuarters: ['AUT', 'WIN'], offerStatus: 'OFFER_SENT', sentAt: '2027-05-02', respondedAt: '' },
        { studentName: 'Jordan Chen', studentEmail: 'jordan.chen@demo.example.edu', offeredQuarters: ['AUT 2027'], guaranteedQuarters: [], offerStatus: 'ACCEPTED', sentAt: '2027-05-02', respondedAt: '2027-05-04' }
      ]
    },
    jobDescriptionRows: [
      { assignmentId: 'DEMO-A1', taName: 'Maya Lin', taEmail: 'maya.lin@demo.example.edu', courseCode: 'ARCHY 205', quarter: 'AUT 2027', instructorName: 'Prof. Elena Kim', jdStatus: 'COMPLETED', pdfUrl: DEMO_PDF_URL },
      { assignmentId: 'DEMO-A2', taName: 'Devon Brooks', taEmail: 'devon.brooks@demo.example.edu', courseCode: 'ANTH 101', quarter: 'AUT 2027', instructorName: 'Prof. Samira Patel', jdStatus: 'TA_REVIEW_PENDING', pdfUrl: '' },
      { assignmentId: 'DEMO-A3', taName: 'Jordan Chen', taEmail: 'jordan.chen@demo.example.edu', courseCode: 'BIO A 201', quarter: 'AUT 2027', instructorName: 'Prof. Marcus Lee', jdStatus: 'COMPLETED', pdfUrl: DEMO_PDF_URL }
    ],
    midQuarterCheckInTable: {
      allowed: true,
      totalActive: 3,
      rows: [
        { assignmentId: 'DEMO-A1', taName: 'Maya Lin', taEmail: 'maya.lin@demo.example.edu', courseCode: 'ARCHY 205', quarter: 'AUT 2027', instructorName: 'Prof. Elena Kim', status: 'SUBMITTED', wantsChat: true, timesheetConfirmed: true, submittedAt: '2027-11-04', invitedAt: '2027-10-28' },
        { assignmentId: 'DEMO-A2', taName: 'Devon Brooks', taEmail: 'devon.brooks@demo.example.edu', courseCode: 'ANTH 101', quarter: 'AUT 2027', instructorName: 'Prof. Samira Patel', status: 'INVITED', wantsChat: false, timesheetConfirmed: false, submittedAt: '', invitedAt: '2027-10-28' },
        { assignmentId: 'DEMO-A3', taName: 'Jordan Chen', taEmail: 'jordan.chen@demo.example.edu', courseCode: 'BIO A 201', quarter: 'AUT 2027', instructorName: 'Prof. Marcus Lee', status: 'SUBMITTED', wantsChat: false, timesheetConfirmed: true, submittedAt: '2027-11-05', invitedAt: '2027-10-28' }
      ]
    },
    metrics: {
      totalCourses: 18,
      confirmedCourses: 16,
      fundedTotal: 14,
      fundedVerified: 14,
      totalApps: 24,
      totalSlots: 22,
      staffedSlots: 22,
      tasks: launchTasks
    },
    freshness: {
      dashboardLoadedAt: '2027-05-10T18:30:00Z',
      cycleDatesSavedLabel: 'saved May 8, 2027',
      midQuarterCheckInLabel: 'updated Nov 5, 2027'
    },
    gradReviewLinks: {
      rosterUrl: DEMO_HOST + '/roster.html',
      releaseUrl: DEMO_HOST + '/roster.html',
      programUrl: DEMO_HOST + '/annual-review-student.html'
    },
    resourceLinks: {
      masterSpreadsheetUrl: DEMO_SHEET_URL,
      part1DocUrl: DEMO_DOC_URL,
      masterTimesheetUrl: DEMO_SHEET_URL,
      forecastUrl: DEMO_SHEET_URL,
      taEvalSheetUrl: DEMO_SHEET_URL,
      taEvalWebAppUrl: DEMO_HOST + '/ta-eval-student.html',
      gradReviewSheetUrl: DEMO_SHEET_URL,
      gradReviewRosterUrl: DEMO_HOST + '/roster.html',
      gpaTodosUrl: DEMO_HOST + '/students.html',
      uawContractUrl: 'https://hr.uw.edu/labor/unions/uaw/contract',
      workingTogetherUrl: DEMO_DOC_URL,
      academicCalendarUrl: 'https://www.washington.edu/students/reg/begendcal.html'
    }
  };

  const studentDirectory = {
    students: DEMO_STUDENTS,
    counts: {
      total: DEMO_STUDENTS.length,
      active: DEMO_STUDENTS.filter((s) => s.statusGroup === 'active').length,
      onLeave: DEMO_STUDENTS.filter((s) => s.statusGroup === 'on_leave').length,
      inactive: 0,
      withOpenTodos: DEMO_STUDENTS.filter((s) => s.openTodoCount > 0).length,
      openTodos: DEMO_STUDENTS.reduce((acc, s) => acc + (s.openTodoCount || 0), 0),
      missingAdvisorOrComm: DEMO_STUDENTS.filter((s) => s.missingAdvisorOrComm).length,
      preCandidacyPhd: DEMO_STUDENTS.filter((s) => s.preCandidacyPhd).length,
      guaranteedFundingActive: DEMO_STUDENTS.filter((s) => s.guaranteedFundingActive).length
    },
    appUrl: DEMO_URLS.taBase,
    gpaTodosUrl: DEMO_HOST + '/students.html',
    launchUrl: DEMO_HOST + '/launch.html'
  };

  const myStudentProfile = {
    studentSelfMode: true,
    foundRecord: true,
    studentEmail: 'maya.lin@demo.example.edu',
    studentName: 'Maya Lin',
    preferredFirst: 'Maya',
    program: 'PhD',
    subfield: 'Archaeology',
    entryQuarter: 'Autumn 2024',
    status: 'Active',
    advisorNames: 'Prof. Elena Kim',
    chairName: 'Prof. Elena Kim',
    milestones: {
      hasAnthroMa: true,
      uwDegrees: 'MA Anthropology (Spring 2026)',
      hasDocCommittee: true,
      candidacyGranted: true,
      candidacyDate: '2026-06-05',
      anth800Credits: 24,
      graduated: false,
      mygradSyncedAt: '2027-05-09'
    },
    openActions: [
      { label: 'Confirm Annual TA Funding Offer', detail: 'Autumn, Winter, Spring (2027-28)', href: DEMO_HOST + '/offer-confirm.html' },
      { label: 'Submit Mid-Quarter TA Check-In (ARCHY 205)', detail: 'Autumn 2027', href: DEMO_HOST + '/mid-quarter-checkin.html' },
      { label: 'Respond to your TA Evaluation (ARCHY 205)', detail: 'Autumn 2026', href: DEMO_HOST + '/ta-eval-student.html' },
      { label: 'Read your released Course Feedback', detail: '2 released entries', href: DEMO_HOST + '/student-course-feedback.html' }
    ],
    taEvaluations: [
      { evaluationId: 'DEMO-EVAL-101', quarter: 'Spring 2026', courseCode: 'ANTH 101', courseTitle: 'Exploring Sociocultural Diversity', instructorName: 'Prof. Samira Patel', status: 'COMPLETED', pdfUrl: DEMO_PDF_URL },
      { evaluationId: 'DEMO-EVAL-098', quarter: 'Winter 2026', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', instructorName: 'Prof. Elena Kim', status: 'COMPLETED', pdfUrl: DEMO_PDF_URL }
    ],
    fundingLedger: [
      { cycleId: '2026-27', quarters: 'Autumn, Winter, Spring', verified: true },
      { cycleId: '2027-28', quarters: 'Autumn, Winter, Spring', verified: true }
    ],
    assignments: [
      { cycleId: '2027-28', quarter: 'Autumn 2027', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', instructorName: 'Prof. Elena Kim', status: 'ACCEPTED', timesheetUrl: DEMO_SHEET_URL, jdStatus: 'COMPLETED', jdPdfUrl: DEMO_PDF_URL }
    ],
    priorHistory: [
      { quarter: 'Spring 2026', courseCode: 'ANTH 101', courseTitle: 'Exploring Sociocultural Diversity', instructorName: 'Prof. Samira Patel' },
      { quarter: 'Winter 2026', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', instructorName: 'Prof. Elena Kim' }
    ],
    courseFeedback: [
      { quarter: 'Autumn 2026', courseCode: 'ARCHY 501', instructorName: 'Prof. Elena Kim', status: 'RELEASED', releasedAt: '2027-01-15' }
    ],
    annualReviews: [
      { cycleYear: '2026', reviewType: 'ANNUAL', status: 'COMPLETED', completedAt: '2026-06-12', pdfUrl: DEMO_PDF_URL }
    ],
    appUrl: DEMO_URLS.taBase,
    gradReviewBaseUrl: DEMO_URLS.grBase,
    advisorEmail: DEMO_STAFF.advisorEmail,
    gpcEmail: DEMO_STAFF.gpcEmail
  };

  const staffStudentProfile = {
    studentEmail: 'maya.lin@demo.example.edu',
    studentName: 'Maya Lin',
    preferredFirst: 'Maya',
    program: 'PhD',
    seniority: 'PhD Candidate',
    oeaMeanAcm: '4.6',
    offerStats: { made: 4, accepted: 4, declined: 0, pending: 0 },
    mygradId: 'DEMO-9900101',
    mygradDetailUrl: DEMO_MYGRAD_URL,
    mygradTranscriptUrl: DEMO_MYGRAD_URL,
    mygradCommitteeUrl: DEMO_MYGRAD_URL,
    mygradRequestsUrl: DEMO_MYGRAD_URL,
    canSeeGpaAdvising: true,
    viewerEmail: DEMO_STAFF.gpcEmail,
    appUrl: DEMO_URLS.taBase,
    gradReviewBaseUrl: DEMO_URLS.grBase,
    gradRecord: {
      found: true,
      status: 'ACTIVE',
      program: 'PhD',
      subfield: 'Archaeology',
      entryQuarter: 'AUT24',
      yearsInProgram: 3,
      gpa: '3.92',
      updatedAt: '2027-05-09',
      currentCredits: 10,
      aseCreditEligibility: 'Meets 10-cr ASE minimum',
      advisorNames: ['Prof. Elena Kim'],
      chairName: 'Prof. Elena Kim',
      mygradAdvisorChair: 'Prof. Elena Kim',
      hasAdvisor: 'YES',
      hasDocComm: 'YES',
      hasMastersComm: 'YES',
      hasReadingComm: 'YES',
      uwDegrees: 'MA Anthropology (Spring 2026)',
      candidacyDate: '2026-06-05',
      anth800Credits: 24,
      milestoneFlags: []
    },
    eligibility: {
      academicAlert: 'NO',
      teachingUwStatus: 'Completed',
      cvUrl: DEMO_PDF_URL,
      transcriptUrl: DEMO_PDF_URL,
      oeaPdfUrl: DEMO_PDF_URL,
      oeaSeries: [
        { quarter: 'WIN 2026', course: 'ARCHY 205', acm: 4.5 },
        { quarter: 'SPR 2026', course: 'ANTH 101', acm: 4.7 }
      ]
    },
    fundingSummary: {
      fileUrl: DEMO_PDF_URL,
      guaranteedCount: 6,
      verifiedCount: 6
    },
    advisorAuditContext: {
      currentlyFlagged: false,
      wasFlaggedInAudit: false,
      liveGaps: [],
      auditGaps: []
    },
    policy37: {
      activeStage: '',
      blocksTaEligibility: false,
      history: []
    },
    fundingLedger: [
      { Ledger_ID: 'DEMO-FL-1', Cycle_ID: '2026-27', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES', Verification_Status: 'GPC_VERIFIED', Funding_Type: 'Admission Offer Guarantee' },
      { Ledger_ID: 'DEMO-FL-2', Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES', Verification_Status: 'GPC_VERIFIED', Funding_Type: 'Admission Offer Guarantee' }
    ],
    assignments: [
      { Assignment_ID: 'DEMO-A1', Cycle_ID: '2027-28', Quarter: 'AUT 2027', Course_Code: 'ARCHY 205', Instructor_Name: 'Prof. Elena Kim', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'COMPLETED', Eval_Status: 'NOT_STARTED', Timesheet_URL: DEMO_SHEET_URL, Job_Desc_PDF_URL: DEMO_PDF_URL }
    ],
    priorHistory: [
      { Quarter: 'SPR 2026', Course_Code: 'ANTH 101', Sections: 'AA, AB', Source: 'Verified History' },
      { Quarter: 'WIN 2026', Course_Code: 'ARCHY 205', Sections: 'AA', Source: 'Verified History' }
    ],
    taEvaluations: [
      { Evaluation_ID: 'DEMO-EVAL-101', Term: 'Spring 2026', Course_Code: 'ANTH 101', Prof_Name: 'Prof. Samira Patel', Status: 'COMPLETED', PDF_URL: DEMO_PDF_URL },
      { Evaluation_ID: 'DEMO-EVAL-098', Term: 'Winter 2026', Course_Code: 'ARCHY 205', Prof_Name: 'Prof. Elena Kim', Status: 'COMPLETED', PDF_URL: DEMO_PDF_URL }
    ],
    annualReviews: {
      summaryCounts: { total: 1, completed: 1, inProgress: 0, byRating: { Satisfactory: 1 } },
      items: [
        { cycleYear: '2026', reviewType: 'ANNUAL', status: 'COMPLETED', finalRating: 'Satisfactory', pdfUrl: DEMO_PDF_URL }
      ]
    },
    quarterlyCourseReviews: {
      items: [
        { quarter: 'AUT 2026', course: 'ARCHY 501', instructor: 'Prof. Elena Kim', status: 'RELEASED', strength: 'Thoughtful seminar synthesis and clear comparative framing.', nextStep: 'Continue expanding statistical visualizations for manuscript drafts.' }
      ],
      feedbackRecordPdfs: [
        { year: '2026–27', pdfUrl: DEMO_PDF_URL }
      ]
    },
    gpaMeetingLog: {
      notes: [
        {
          Note_ID: 'DEMO-NOTE-1',
          Meeting_Date: '2027-04-18',
          Author_Email: DEMO_STAFF.advisorEmail,
          Note_Text: 'Reviewed dissertation fieldwork timeline and confirmed Autumn 2027 TA funding alignment. Maya is on track for chapter drafting.',
          Record_Status: 'ACTIVE',
          Version: 1,
          Attachments: [],
          Todos: [
            { Todo_ID: 'DEMO-TODO-1', Task_Text: 'Confirm IRB renewal letter ahead of Summer 2027 lab season', Status: 'Open', Due_Date: '2027-05-25', Owner: DEMO_STAFF.advisorEmail }
          ]
        }
      ],
      hiddenNotes: [],
      deletedNotes: []
    },
    directoryStudents: DEMO_STUDENTS
  };

  const studentApplication = {
    cycle: {
      Cycle_ID: '2027-28',
      App_Open_Date: '2027-03-15',
      App_Due_Date: '2027-04-15',
      Offers_Target_Date: '2027-05-10',
      Quarter_AU: 'AUT 2027',
      Quarter_WI: 'WIN 2028',
      Quarter_SP: 'SPR 2028'
    },
    activePortalCycleId: '2027-28',
    studentEmail: 'maya.lin@demo.example.edu',
    studentName: 'Maya Lin',
    preferredFirst: 'Maya',
    verifiedFunding: {
      anyFunded: true,
      hasVerified: true,
      fundedAU: true,
      fundedWI: true,
      fundedSP: true,
      verifiedLabel: 'Autumn, Winter, Spring (2027-28)',
      note: 'Guaranteed 3-quarter TA funding verified on file for 2027-28.'
    },
    existingApp: {
      Application_ID: 'DEMO-APP-1',
      Cycle_ID: '2027-28',
      Status: 'DRAFT',
      First_Name: 'Maya',
      Last_Name: 'Lin',
      Program: 'Archaeology PhD',
      Seniority: 'PhD Candidate',
      Academic_Alert: 'NO',
      Teaching_UW_Status: 'YES',
      Avail_AU: 'YES',
      Avail_WI: 'YES',
      Avail_SP: 'YES',
      Self_Funded_AU: 'YES',
      Self_Funded_WI: 'YES',
      Self_Funded_SP: 'YES',
      Prior_TA_Courses_JSON: JSON.stringify([
        { quarter: 'SPR 2026', courseCode: 'ANTH 101' },
        { quarter: 'WIN 2026', courseCode: 'ARCHY 205' }
      ]),
      Updated_At: '2027-04-02T19:15:00Z'
    },
    selectedCriteriaIds: ['CRIT-ARCHY-1', 'CRIT-ARCHY-2'],
    provenanceById: {
      'CRIT-ARCHY-1': { primarySource: 'TRANSCRIPT', sources: ['TRANSCRIPT'], evidenceText: 'Matched from MyGrad: ARCHY 501 (Autumn 2024)' },
      'CRIT-ARCHY-2': { primarySource: 'PRIOR_TA', sources: ['PRIOR_TA'], evidenceText: 'TA for ARCHY 205 (Winter 2026)' }
    },
    transcriptConfirmItems: {},
    criteriaBySubfield: {
      ANTH: [
        { criterionId: 'CRIT-ANTH-1', subfield: 'ANTH', renderedLabel: 'Graduate seminar coursework in sociocultural anthropology', courses: ['ANTH 101', 'ANTH 210'] },
        { criterionId: 'CRIT-ANTH-2', subfield: 'ANTH', renderedLabel: 'Experience facilitating undergraduate seminar discussions', courses: ['ANTH 101'] }
      ],
      ARCHY: [
        { criterionId: 'CRIT-ARCHY-1', subfield: 'ARCHY', renderedLabel: 'Completed graduate archaeology core seminar (ARCHY 501 or equivalent)', courses: ['ARCHY 205', 'ARCHY 270'] },
        { criterionId: 'CRIT-ARCHY-2', subfield: 'ARCHY', renderedLabel: 'Prior experience teaching introductory archaeology lab or quiz sections', courses: ['ARCHY 205'] }
      ],
      'BIO A': [
        { criterionId: 'CRIT-BIOA-1', subfield: 'BIO A', renderedLabel: 'Background in human osteology or evolutionary anthropology', courses: ['BIO A 201'] }
      ]
    },
    appUrl: DEMO_URLS.taBase
  };

  const offerData = {
    isAnnual: true,
    offerKind: 'ANNUAL',
    offerType: 'ANNUAL',
    cycleId: '2027-28',
    studentName: 'Maya Lin',
    studentEmail: 'maya.lin@demo.example.edu',
    offeredQuarters: ['Autumn 2027', 'Winter 2028', 'Spring 2028'],
    offeredQuartersDisplay: 'Autumn 2027, Winter 2028, Spring 2028',
    guaranteedQuarters: ['Autumn 2027', 'Winter 2028', 'Spring 2028'],
    status: 'OFFER_SENT',
    responseDeadline: 'May 18, 2027',
    responseDeadlineLabel: 'May 18, 2027',
    isFirstTa: false,
    viewingAsStaff: false,
    teachingUwUrl: 'https://teaching.washington.edu/',
    launchUrl: DEMO_HOST + '/launch.html'
  };

  const midQuarterData = {
    cycleId: '2027-28',
    viewerEmail: 'maya.lin@demo.example.edu',
    gpcName: DEMO_STAFF.gpcName,
    gpcEmail: DEMO_STAFF.gpcEmail,
    isAdminPreview: false,
    viewingAsStaff: false,
    canReadResponses: true,
    deadline: { label: 'Friday, Nov 5, 2027' },
    availableAssignments: [
      {
        Assignment_ID: 'DEMO-A1',
        Course_Code: 'ARCHY 205',
        Quarter: 'AUT 2027',
        Instructor_Name: 'Prof. Elena Kim',
        Timesheet_URL: DEMO_SHEET_URL
      }
    ],
    checkInsByAssignmentId: {}
  };

  const rosterRequests = [
    {
      requestId: 'DEMO-CF-1',
      offering: 'ARCHY 501',
      course: 'ARCHY 501',
      title: 'Seminar in Archaeological Theory',
      instructors: 'Prof. Elena Kim',
      emails: 'elena.kim@demo.example.edu',
      recipients: [{ email: 'elena.kim@demo.example.edu', greeting: 'Elena' }],
      missing: [],
      students: [
        { name: 'Maya Lin', email: 'maya.lin@demo.example.edu', program: 'PhD' },
        { name: 'Tomas Herrera', email: 'tomas.herrera@demo.example.edu', program: 'MA' }
      ],
      status: 'SUBMITTED'
    },
    {
      requestId: 'DEMO-CF-2',
      offering: 'ANTH 520',
      course: 'ANTH 520',
      title: 'Qualitative Research Design',
      instructors: 'Prof. Samira Patel',
      emails: 'samira.patel@demo.example.edu',
      recipients: [{ email: 'samira.patel@demo.example.edu', greeting: 'Samira' }],
      missing: [],
      students: [
        { name: 'Devon Brooks', email: 'devon.brooks@demo.example.edu', program: 'PhD' },
        { name: 'Priya Nair', email: 'priya.nair@demo.example.edu', program: 'PhD' }
      ],
      status: 'SENT'
    },
    {
      requestId: 'DEMO-CF-3',
      offering: 'BIO A 505',
      course: 'BIO A 505',
      title: 'Evolutionary Anthropological Methods',
      instructors: 'Prof. Marcus Lee',
      emails: 'marcus.lee@demo.example.edu',
      recipients: [{ email: 'marcus.lee@demo.example.edu', greeting: 'Marcus' }],
      missing: [],
      students: [
        { name: 'Jordan Chen', email: 'jordan.chen@demo.example.edu', program: 'PhD' }
      ],
      status: 'NOT_STARTED'
    }
  ];

  const rosterData = {
    quarter: 'AUT2026',
    quarterLabel: 'Autumn 2026',
    studentCount: 38,
    blankAdvisorCount: 1,
    launchOpen: true,
    opensLong: 'Monday 7 December 2026',
    dueLong: 'Friday 18 December 2026',
    window: {
      opens: '2026-12-07',
      due: '2026-12-18',
      release: '2027-01-15',
      opensLabel: 'Dec 7, 2026',
      dueLabel: 'Dec 18, 2026',
      releaseLabel: 'Jan 15, 2027',
      isCustom: false
    },
    courseTitles: {
      'ARCHY 501': 'Seminar in Archaeological Theory',
      'ANTH 520': 'Qualitative Research Design',
      'BIO A 505': 'Evolutionary Anthropological Methods'
    },
    requests: rosterRequests,
    missingEmails: [],
    launchReview: {
      quarterLabel: 'Autumn 2026',
      dueLong: 'Friday 18 December 2026',
      courseTitles: {
        'ARCHY 501': 'Seminar in Archaeological Theory',
        'ANTH 520': 'Qualitative Research Design',
        'BIO A 505': 'Evolutionary Anthropological Methods'
      },
      allPages: rosterRequests,
      pages: rosterRequests.filter((r) => r.status === 'NOT_STARTED')
    },
    sheetLinks: {
      spreadsheet: DEMO_SHEET_URL,
      students: DEMO_SHEET_URL,
      instructors: DEMO_SHEET_URL
    },
    taLaunchUrl: DEMO_HOST + '/launch.html',
    freshness: {
      studentsSyncLabel: 'synced May 9, 2027',
      mygradLabel: 'synced Dec 8, 2026',
      timeScheduleLabel: 'synced Dec 8, 2026',
      importLabel: 'imported Dec 8, 2026',
      launchLabel: 'launched Dec 9, 2026'
    }
  };

  const feedbackRecordAut26 = {
    coverage: '2 of 2 enrolled courses reported for Autumn 2026',
    grid: [
      { course: 'ARCHY 501', quarterLabel: 'Autumn 2026', written: 'Strong for stage', discussion: 'Strong for stage', literature: 'On track for stage' },
      { course: 'ANTH 520', quarterLabel: 'Autumn 2026', written: 'Strong for stage', discussion: 'On track for stage', literature: 'Strong for stage' }
    ],
    comments: [
      {
        course: 'ARCHY 501 · Seminar in Archaeological Theory',
        quarterLabel: 'Autumn 2026',
        instructors: 'Prof. Elena Kim',
        strength: 'Strong analytical synthesis in weekly discussions and thoughtful, generous engagement with peers.',
        nextStep: 'Expand comparative regional references in the final literature review to strengthen the dissertation prospectus.'
      },
      {
        course: 'ANTH 520 · Qualitative Research Design',
        quarterLabel: 'Autumn 2026',
        instructors: 'Prof. Samira Patel',
        strength: 'Clear, ethically grounded methods proposal with realistic fieldwork milestones.',
        nextStep: 'Add a short contingency plan for archival access timing ahead of summer fieldwork.'
      }
    ],
    nextSteps: [
      { course: 'ARCHY 501', nextStep: 'Expand comparative regional references in the final literature review.' },
      { course: 'ANTH 520', nextStep: 'Add a short contingency plan for archival access timing.' }
    ]
  };

  const studentCourseFeedback = {
    records: [],
    quarters: [
      {
        quarter: 'Autumn 2026',
        record: feedbackRecordAut26
      }
    ]
  };

  const facultyHub = {
    viewerEmail: 'elena.kim@demo.example.edu',
    openItems: [
      { system: 'Course Feedback', badge: 'cf', label: 'Submit Course Feedback for ARCHY 501', detail: 'AUT 2026 · Due Dec 18, 2026', href: DEMO_HOST + '/roster.html' },
      { system: 'TA Job Description', badge: 'ta', label: 'Complete TA Job Description for ARCHY 205 (Maya Lin)', detail: 'Autumn 2027', href: DEMO_HOST + '/mid-quarter-checkin.html' },
      { system: 'TA Evaluation', badge: 'ta', label: 'Complete TA Evaluation for ARCHY 205 (Maya Lin)', detail: 'Autumn 2026', href: DEMO_HOST + '/ta-eval-instructor.html' },
      { system: 'Annual Review', badge: 'annual', label: 'Complete Annual Review for Maya Lin', detail: 'Cycle 2027 · Due May 15, 2027', href: DEMO_HOST + '/annual-review-student.html' }
    ]
  };

  const facultyAdviseesFeedback = [
    {
      name: 'Maya Lin',
      quarters: studentCourseFeedback.quarters
    }
  ];

  const annualReviewStudent = {
    stage: 'student',
    type: 'ANNUAL',
    cycleYear: '2027',
    studentName: 'Maya Lin',
    due: 'May 15, 2027',
    onFile: {
      program: 'PhD',
      subfield: 'Archaeology',
      entryQuarter: 'Autumn 2024',
      advisors: ['Prof. Elena Kim'],
      chair: 'Prof. Elena Kim'
    },
    prefill: {
      mygrad: {
        candidacyDate: '2026-06-05',
        anth800Credits: 24,
        hasDocComm: 'Yes (Active)',
        uwDegrees: 'MA Anthropology (2026)'
      },
      coursework: [
        { quarter: 'AUT 2026', course: 'ARCHY 501', title: 'Seminar in Archaeological Theory', grade: '4.0' },
        { quarter: 'WIN 2027', course: 'ANTH 800', title: 'Doctoral Dissertation', grade: 'CR' }
      ],
      lastGoals: [
        { goal: 'Complete General Exam and advance to candidacy', status: 'met', comment: 'Completed June 2026!' }
      ],
      actionItemsProgress: []
    },
    courseFeedback: feedbackRecordAut26,
    draft: {
      status: 'MyGrad advisor, committee chair, and candidacy details look accurate. No leave planned next year.',
      research: 'Completed preliminary artifact analysis for Chapter 2 and drafted a methods manuscript for submission this summer.'
    }
  };

  const taEvalRow = {
    evaluationId: 'DEMO-EVAL-2042',
    courseCode: 'ARCHY 205',
    term: 'Autumn 2026',
    profName: 'Prof. Elena Kim',
    taName: 'Maya Lin',
    dataPayload: {
      jobDescPdfUrl: DEMO_PDF_URL,
      evalBasis: 'class_visitation',
      visitationDate: '2026-11-10',
      visitationDescription: 'Observed quiz section AA and reviewed Canvas discussion prompts and grading feedback.',
      taskStatus: {
        task_attend_lectures: 'satisfactory',
        task_conduct_quiz_sections: 'satisfactory',
        task_hold_office_hours: 'satisfactory',
        task_score_exams_or_papers: 'satisfactory',
        task_maintain_grading_records: 'satisfactory',
        task_facilitate_discussions: 'satisfactory',
        task_prepare_review_materials: 'na'
      },
      strengths: 'Maya creates an inclusive, thoughtful seminar space and gives clear, constructive grading feedback.',
      feedback: 'Thank you for a wonderful quarter working together!'
    }
  };

  const workbenchData = {
    appUrl: DEMO_URLS.taBase,
    cycle: launchDashboard.cycle,
    cycleSwitcher: launchDashboard.cycleSwitcher,
    safeModeActive: false,
    isDryRunCycle: false,
    taEvalWebAppUrl: DEMO_HOST + '/ta-eval-instructor.html',
    masterLinks: {
      timesheetUrl: DEMO_SHEET_URL,
      aseDocUrl: DEMO_DOC_URL
    },
    actionTimestamps: {
      autoFillInstructorsLabel: 'updated 2 days ago',
      timeScheduleSyncLabel: 'updated 2 days ago',
      fundingOcrLabel: 'read 4 days ago',
      pushToEvalsLabel: 'pushed 1 day ago'
    },
    knownCourseOptions: [
      { code: 'ARCHY 205', title: 'Principles of Archaeology' },
      { code: 'ANTH 101', title: 'Exploring Sociocultural Diversity' },
      { code: 'BIO A 201', title: 'Principles of Biological Anthropology' }
    ],
    courses: [
      { Course_Code: 'ARCHY 205', Course_Title: 'Principles of Archaeology', Subfield: 'Archaeology' },
      { Course_Code: 'ANTH 101', Course_Title: 'Exploring Sociocultural Diversity', Subfield: 'Sociocultural' },
      { Course_Code: 'BIO A 201', Course_Title: 'Principles of Biological Anthropology', Subfield: 'Biological Anthropology' }
    ],
    studentRosterOptions: DEMO_STUDENTS.map((s) => ({ name: s.name, email: s.email })),
    assignments: [
      {
        Assignment_ID: 'ASG-DEMO-101',
        Cycle_ID: '2027-28',
        Quarter: 'AUT 2027',
        Course_Code: 'ARCHY 205',
        Section: 'AA, AB',
        Instructor_Name: 'Prof. Elena Kim',
        Instructor_Email: 'elena.kim@demo.example.edu',
        TA_Name: 'Maya Lin',
        TA_Email: 'maya.lin@demo.example.edu',
        FTE: 50,
        Assignment_Status: 'ACTIVE',
        Guaranteed_Funded: 'YES',
        Job_Desc_Status: 'COMPLETED',
        Job_Desc_PDF_URL: DEMO_PDF_URL,
        Timesheet_URL: DEMO_SHEET_URL,
        Eval_Status: 'COMPLETED',
        Eval_PDF_URL: DEMO_PDF_URL
      },
      {
        Assignment_ID: 'ASG-DEMO-102',
        Cycle_ID: '2027-28',
        Quarter: 'AUT 2027',
        Course_Code: 'ANTH 101',
        Section: 'AA, AB',
        Instructor_Name: 'Prof. Samira Patel',
        Instructor_Email: 'samira.patel@demo.example.edu',
        TA_Name: 'Devon Brooks',
        TA_Email: 'devon.brooks@demo.example.edu',
        FTE: 50,
        Assignment_Status: 'ACCEPTED',
        Guaranteed_Funded: 'YES',
        Job_Desc_Status: 'TA_REVIEW_PENDING',
        Timesheet_URL: DEMO_SHEET_URL,
        Eval_Status: 'PROF_EVAL_PENDING'
      },
      {
        Assignment_ID: 'ASG-DEMO-103',
        Cycle_ID: '2027-28',
        Quarter: 'WIN 2028',
        Course_Code: 'BIO A 201',
        Section: 'AA, AB',
        Instructor_Name: 'Prof. Marcus Lee',
        Instructor_Email: 'marcus.lee@demo.example.edu',
        TA_Name: 'Jordan Chen',
        TA_Email: 'jordan.chen@demo.example.edu',
        FTE: 50,
        Assignment_Status: 'OFFER_SENT',
        Guaranteed_Funded: 'NO',
        Job_Desc_Status: 'NOT_SENT',
        Timesheet_URL: DEMO_SHEET_URL,
        Eval_Status: 'NOT_STARTED'
      }
    ],
    applications: [
      {
        Application_ID: 'APP-DEMO-1',
        Cycle_ID: '2027-28',
        First_Name: 'Maya',
        Last_Name: 'Lin',
        Student_Name: 'Maya Lin',
        Student_Email: 'maya.lin@demo.example.edu',
        Program: 'PhD',
        Subfield: 'Archaeology',
        Application_Status: 'SUBMITTED',
        Submitted_At: '2027-04-04',
        Avail_AU: 'YES',
        Avail_WI: 'YES',
        Avail_SP: 'YES',
        Guaranteed_Funding_Claimed: 'YES',
        Funding_Verification_Status: 'GPC_VERIFIED',
        Seniority_Years: 3,
        Prior_TA_Quarters: 4
      },
      {
        Application_ID: 'APP-DEMO-2',
        Cycle_ID: '2027-28',
        First_Name: 'Devon',
        Last_Name: 'Brooks',
        Student_Name: 'Devon Brooks',
        Student_Email: 'devon.brooks@demo.example.edu',
        Program: 'PhD',
        Subfield: 'Sociocultural',
        Application_Status: 'SUBMITTED',
        Submitted_At: '2027-04-06',
        Avail_AU: 'YES',
        Avail_WI: 'YES',
        Avail_SP: 'NO',
        Guaranteed_Funding_Claimed: 'YES',
        Funding_Verification_Status: 'GPC_VERIFIED',
        Seniority_Years: 2,
        Prior_TA_Quarters: 2
      },
      {
        Application_ID: 'APP-DEMO-3',
        Cycle_ID: '2027-28',
        First_Name: 'Jordan',
        Last_Name: 'Chen',
        Student_Name: 'Jordan Chen',
        Student_Email: 'jordan.chen@demo.example.edu',
        Program: 'MA',
        Subfield: 'Biological Anthropology',
        Application_Status: 'SUBMITTED',
        Submitted_At: '2027-04-08',
        Avail_AU: 'YES',
        Avail_WI: 'YES',
        Avail_SP: 'YES',
        Guaranteed_Funding_Claimed: 'NO',
        Funding_Verification_Status: 'NOT_APPLICABLE',
        Seniority_Years: 1,
        Prior_TA_Quarters: 1
      }
    ],
    rankedApplicants: [
      { Quarter: 'AUT 2027', Course_Code: 'ARCHY 205', Rank: 1, Applicant_Name: 'Maya Lin', Email: 'maya.lin@demo.example.edu', Credential_Strength: 'Prior TA History', Guaranteed_Funded: 'YES', Appointment_Status: 'Appointed' },
      { Quarter: 'AUT 2027', Course_Code: 'ANTH 101', Rank: 1, Applicant_Name: 'Devon Brooks', Email: 'devon.brooks@demo.example.edu', Credential_Strength: 'Satisfies', Guaranteed_Funded: 'YES', Appointment_Status: 'Appointed' },
      { Quarter: 'WIN 2028', Course_Code: 'BIO A 201', Rank: 1, Applicant_Name: 'Jordan Chen', Email: 'jordan.chen@demo.example.edu', Credential_Strength: 'Satisfies', Guaranteed_Funded: 'NO', Appointment_Status: 'Offer Sent' }
    ],
    annualOffers: launchDashboard.annualOffers.candidates,
    jobDescriptionSummary: {
      counts: { total: 3, completed: 2, taPending: 1, instrPending: 0, notSent: 0 },
      rows: [
        {
          assignmentId: 'ASG-DEMO-101',
          quarter: 'AUT 2027',
          slotIndex: 1,
          courseCode: 'ARCHY 205',
          instructorName: 'Prof. Elena Kim',
          instructorEmail: 'elena.kim@demo.example.edu',
          taName: 'Maya Lin',
          taEmail: 'maya.lin@demo.example.edu',
          guaranteedFunding: true,
          jobDescStatus: 'COMPLETED',
          instructorCompleted: true,
          instructorSignedAt: '2027-09-18',
          taReviewed: true,
          taSignedAt: '2027-09-20',
          pdfUrl: DEMO_PDF_URL,
          formUrl: DEMO_HOST + '/job-description.html'
        },
        {
          assignmentId: 'ASG-DEMO-102',
          quarter: 'AUT 2027',
          slotIndex: 1,
          courseCode: 'ANTH 101',
          instructorName: 'Prof. Samira Patel',
          instructorEmail: 'samira.patel@demo.example.edu',
          taName: 'Devon Brooks',
          taEmail: 'devon.brooks@demo.example.edu',
          guaranteedFunding: true,
          jobDescStatus: 'TA_REVIEW_PENDING',
          instructorCompleted: true,
          instructorSignedAt: '2027-09-19',
          taReviewed: false,
          taSignedAt: '',
          pdfUrl: '',
          formUrl: DEMO_HOST + '/job-description.html'
        },
        {
          assignmentId: 'ASG-DEMO-103',
          quarter: 'WIN 2028',
          slotIndex: 1,
          courseCode: 'BIO A 201',
          instructorName: 'Prof. Marcus Lee',
          instructorEmail: 'marcus.lee@demo.example.edu',
          taName: 'Jordan Chen',
          taEmail: 'jordan.chen@demo.example.edu',
          guaranteedFunding: false,
          jobDescStatus: 'COMPLETED',
          instructorCompleted: true,
          instructorSignedAt: '2027-12-10',
          taReviewed: true,
          taSignedAt: '2027-12-12',
          pdfUrl: DEMO_PDF_URL,
          formUrl: DEMO_HOST + '/job-description.html'
        }
      ]
    },
    midQuarterCheckIns: launchDashboard.midQuarterCheckInTable.rows,
    taEvaluations: [
      { evaluationId: 'DEMO-EVAL-2042', term: 'AUT 2027', courseCode: 'ARCHY 205', profName: 'Prof. Elena Kim', taName: 'Maya Lin', taEmail: 'maya.lin@demo.example.edu', status: 'COMPLETED', timesheetUploaded: true, pdfUrl: DEMO_PDF_URL },
      { evaluationId: 'DEMO-EVAL-2043', term: 'AUT 2027', courseCode: 'ANTH 101', profName: 'Prof. Samira Patel', taName: 'Devon Brooks', taEmail: 'devon.brooks@demo.example.edu', status: 'PROF_EVAL_PENDING', timesheetUploaded: false }
    ],
    analytics: {
      guaranteedCoverage: {
        allCovered: true,
        totalObligations: 6,
        coveredCount: 6,
        uncoveredCount: 0,
        doubleBookedCount: 0,
        uncoveredItems: []
      },
      courseFill: [
        { quarter: 'AUT 2027', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', needed: 1, filled: 1, gap: 0, instructor: 'Prof. Elena Kim' },
        { quarter: 'AUT 2027', courseCode: 'ANTH 101', courseTitle: 'Exploring Sociocultural Diversity', needed: 1, filled: 1, gap: 0, instructor: 'Prof. Samira Patel' },
        { quarter: 'WIN 2028', courseCode: 'BIO A 201', courseTitle: 'Principles of Biological Anthropology', needed: 1, filled: 1, gap: 0, instructor: 'Prof. Marcus Lee' }
      ],
      guaranteedPlacementGrid: [
        { studentName: 'Maya Lin', studentEmail: 'maya.lin@demo.example.edu', program: 'PhD', au: 'ARCHY 205', wi: 'ARCHY 205', sp: 'ARCHY 205', covered: 3, needed: 3 },
        { studentName: 'Devon Brooks', studentEmail: 'devon.brooks@demo.example.edu', program: 'PhD', au: 'ANTH 101', wi: 'ANTH 101', sp: '—', covered: 2, needed: 2 }
      ],
      workloadBalance: { 0: 0, 1: 1, 2: 1, '3+': 1 },
      funnel: { ACTIVE: 1, ACCEPTED: 1, OFFER_SENT: 1 }
    }
  };

  const releasePageData = {
    quarter: 'AUT2026',
    quarterLabel: 'Autumn 2026',
    releaseDate: 'December 18, 2026',
    dueLong: 'December 14, 2026',
    releaseDayReached: false,
    pastDue: false,
    requestSummary: { total: 4, submitted: 3 },
    releaseSplit: { toAll: 2, studentOnly: 0 },
    comments: [
      {
        id: 'CF-DEMO-1',
        student: 'Maya Lin',
        studentEmail: 'maya.lin@demo.example.edu',
        course: 'ARCHY 502 · Lithic Analysis Seminar',
        instructor: 'Prof. Elena Kim',
        status: 'SUBMITTED',
        released: false,
        contact: 'enough',
        written: 'Strong for stage',
        discussion: 'Strong for stage',
        literature: 'Strong for stage',
        strength: 'Synthesized methodological readings with clarity and led an insightful comparative workshop on flake typology.',
        nextStep: 'Tighten the sampling justification in the final paper so readers can follow your site-selection logic immediately.',
        followup: false
      },
      {
        id: 'CF-DEMO-2',
        student: 'Devon Brooks',
        studentEmail: 'devon.brooks@demo.example.edu',
        course: 'ANTH 521 · Ethnographic Methods',
        instructor: 'Prof. Samira Patel',
        status: 'CHECKED',
        released: false,
        contact: 'enough',
        written: 'On track for stage',
        discussion: 'Strong for stage',
        literature: 'On track for stage',
        strength: 'Brought thoughtful reflexivity and generous peer feedback to weekly fieldnote workshops.',
        nextStep: 'Leave extra time before final drafts to connect interview excerpts explicitly to the core theoretical framework.',
        followup: false
      },
      {
        id: 'CF-DEMO-3',
        student: 'Jordan Chen',
        studentEmail: 'jordan.chen@demo.example.edu',
        course: 'BIO A 508 · Quantitative Human Biology',
        instructor: 'Prof. Marcus Lee',
        status: 'RELEASED',
        released: true,
        contact: 'enough',
        written: 'Strong for stage',
        discussion: 'On track for stage',
        literature: 'Strong for stage',
        strength: 'Built reproducible R notebooks for all four lab modules and helped peers troubleshoot regression diagnostics.',
        nextStep: 'Practice summarizing complex statistical results in two plain-language sentences for broader anthropology audiences.',
        followup: false
      }
    ],
    notSubmitted: [
      {
        offering: 'ANTH 560 · Seminar in Medical Anthropology',
        instructors: 'Prof. Nadia Al-Mansoor',
        emails: 'nadia.almansoor@demo.example.edu',
        studentCount: 2,
        students: ['Priya Nair', 'Samir Haddad'],
        status: 'SENT',
        invitedLong: 'December 4, 2026',
        dueLong: 'December 14, 2026',
        reminderCount: 1
      }
    ],
    followups: [
      {
        id: 'FU-DEMO-1',
        student: 'Devon Brooks',
        studentEmail: 'devon.brooks@demo.example.edu',
        course: 'ANTH 521 · Ethnographic Methods',
        note: 'Missed two workshop drafts in Weeks 6–7; would appreciate a brief check-in to make sure workload and advising support feel manageable.',
        day: 4,
        deadline: 'December 22, 2026',
        overdue: false
      }
    ],
    records: [
      {
        id: 'REC-DEMO-1',
        student: 'Maya Lin',
        studentEmail: 'maya.lin@demo.example.edu',
        year: 'SPR2026–WIN2027',
        coverage: '3 courses across Autumn 2026 and Winter 2027 · all comments checked.',
        synthesis: 'Consistent strength across seminar leadership and methodological rigor; ready to move cleanly into dissertation fieldwork.',
        released: true,
        pdfFileId: 'DEMO-PDF-ID-1',
        pdfUrl: DEMO_PDF_URL
      }
    ]
  };

  const programViewData = {
    year: '2027',
    subfields: ['Archaeology', 'Biological Anthropology', 'Sociocultural Anthropology'],
    dates: {
      launch: '2027-04-01',
      studentDue: '2027-04-20',
      advisorDue: '2027-05-05',
      lettersRelease: '2027-05-20'
    },
    reviews: [
      {
        reviewId: 'REV-DEMO-101',
        student: 'Maya Lin',
        studentEmail: 'maya.lin@demo.example.edu',
        program: 'PhD',
        subfield: 'Archaeology',
        year: 3,
        type: 'ANNUAL',
        status: 'PROGRAM_PENDING',
        recommendedRating: 'Satisfactory',
        accomplishments: 'Passed general exam, submitted methods manuscript, and completed three strong quarters as lead TA for ARCHY 205.',
        milestoneDeterminations: [{ milestone: 'General Exam', result: 'Completed on schedule' }],
        actionItems: [{ action: 'Submit NSF DDRIG proposal draft to committee', owner: 'Student & Advisor', due: '2027-09-15' }],
        developmentAreas: [],
        flags: [],
        gpcOnlyPresent: false,
        meetGpc: false,
        due: '2027-05-20',
        courseFeedback: feedbackRecordAut26
      },
      {
        reviewId: 'REV-DEMO-102',
        student: 'Devon Brooks',
        studentEmail: 'devon.brooks@demo.example.edu',
        program: 'PhD',
        subfield: 'Sociocultural Anthropology',
        year: 2,
        type: 'ANNUAL',
        status: 'ADVISOR_PENDING',
        stageStarted: '2027-04-18',
        due: '2027-05-05',
        reminderCount: 1,
        lastReminder: '2027-05-01',
        flags: [],
        developmentAreas: [],
        gpcOnlyPresent: true,
        meetGpc: true
      },
      {
        reviewId: 'REV-DEMO-103',
        student: 'Jordan Chen',
        studentEmail: 'jordan.chen@demo.example.edu',
        program: 'MA',
        subfield: 'Biological Anthropology',
        year: 1,
        type: 'ANNUAL',
        status: 'COMPLETED',
        recommendedRating: 'Satisfactory',
        finalRating: 'Satisfactory',
        accomplishments: 'Completed core quantitative coursework and joined the human adaptability lab.',
        developmentAreas: [],
        flags: [],
        pdfFileId: 'DEMO-AR-PDF-103',
        pdfUrl: DEMO_PDF_URL
      }
    ],
    alerts: []
  };

  const jobDescriptionData = {
    role: 'TA',
    canActAsInstructor: true,
    canActAsTa: true,
    isAdmin: false,
    deadline: {
      label: 'Before first day of class (Sep 29, 2027)',
      firstDayOfClass: '2027-09-29'
    },
    assignment: {
      assignmentId: 'ASG-DEMO-101',
      courseCode: 'ARCHY 205',
      quarter: 'AUT 2027',
      instructorName: 'Prof. Elena Kim',
      instructorEmail: 'elena.kim@demo.example.edu',
      taName: 'Maya Lin',
      taEmail: 'maya.lin@demo.example.edu',
      jobDescStatus: 'TA_REVIEW_PENDING'
    },
    existing: {
      Status: 'TA_REVIEW_PENDING',
      Weekly_Hours: 20,
      Meeting_Cadence: 'Weekly 30-minute check-in on Mondays at 11:00am in Denny Hall',
      Duties_JSON: JSON.stringify([
        'Attend lectures',
        'Conduct quiz sections',
        'Hold office hours',
        'Score exams or papers',
        'Maintain grading records',
        'Facilitate discussions'
      ]),
      Expectations_Text: 'Lead two weekly quiz sections, return graded lab assignments within 7 days using the shared rubric, hold 2 office hours per week, and flag workload concerns early so we stay well within the 20 hrs/wk cap.',
      Feedback_Plan_Text: 'Brief written notes after a Week 4 section visit plus a supportive end-of-quarter written evaluation discussed together.',
      Instructor_Signed_At: '2027-09-18T17:20:00Z'
    },
    priorCourseJd: {
      quarter: 'AUT 2026',
      weeklyHours: 20,
      meetingCadence: 'Weekly 30-minute check-in on Mondays at 11:00am',
      duties: ['Attend lectures', 'Conduct quiz sections', 'Hold office hours', 'Score exams or papers'],
      expectationsText: 'Lead two weekly quiz sections and return lab work within 7 days.',
      feedbackPlanText: 'Week 4 section visit notes plus end-of-quarter written evaluation.'
    }
  };

  const courseFeedbackFormData = {
    offering: 'ARCHY 502 · Lithic Analysis Seminar',
    quarter: 'AUT 2026',
    due: 'December 14, 2026',
    status: 'SENT',
    closed: false,
    viewOnly: false,
    readOnlyLock: false,
    levels: ['Developing', 'On track for stage', 'Strong for stage'],
    signature: '',
    minutes: '',
    students: [
      {
        email: 'maya.lin@demo.example.edu',
        name: 'Maya Lin',
        course: 'ARCHY 502',
        program: 'PhD',
        subfield: 'Archaeology',
        year: 3,
        candidacy: 'PhD Candidate',
        isAdvisee: true,
        editable: true,
        contact: 'enough',
        written: 'Strong for stage',
        discussion: 'Strong for stage',
        literature: 'Strong for stage',
        strength: 'Synthesized methodological readings with clarity and led an insightful comparative workshop on flake typology.',
        nextStep: 'Tighten the sampling justification in the final paper so readers can follow your site-selection logic immediately.',
        followup: false,
        followupNote: ''
      },
      {
        email: 'jordan.chen@demo.example.edu',
        name: 'Jordan Chen',
        course: 'ARCHY 502',
        program: 'MA',
        subfield: 'Biological Anthropology',
        year: 1,
        candidacy: '',
        isAdvisee: false,
        editable: true,
        contact: 'enough',
        written: 'On track for stage',
        discussion: 'On track for stage',
        literature: '',
        strength: '',
        nextStep: '',
        followup: false,
        followupNote: ''
      }
    ]
  };

  return {
    DEMO_HOST,
    DEMO_URLS,
    DEMO_STAFF,
    DEMO_STUDENTS,
    launchDashboard,
    workbenchData,
    studentDirectory,
    myStudentProfile,
    staffStudentProfile,
    studentApplication,
    offerData,
    midQuarterData,
    jobDescriptionData,
    rosterData,
    releasePageData,
    programViewData,
    courseFeedbackFormData,
    studentCourseFeedback,
    facultyHub,
    facultyAdviseesFeedback,
    annualReviewStudent,
    taEvalRow
  };
}

module.exports = { buildDemoFixtures };
