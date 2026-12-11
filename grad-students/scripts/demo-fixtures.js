'use strict';

/**
 * 100% synthetic, zero-FERPA fixtures for the Wave BF Public Interactive Demo.
 *
 * HARD RULES (verified automatically by wave_bf.test.js):
 * - ZERO real student or faculty names.
 * - ZERO real UW emails (all demo personas use @demo.example.edu).
 * - ZERO real Google Spreadsheet IDs, Drive file IDs, or Apps Script deployment IDs.
 */

const DEMO_URLS = {
  taBase: 'demo-ta.html',
  grBase: 'demo-gr.html',
  evalBase: 'ta-eval-student.html',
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
    profileUrl: 'student-profile.html',
    mygradStudentUrl: '#demo-mygrad'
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
    profileUrl: 'student-profile.html',
    mygradStudentUrl: '#demo-mygrad'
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
    profileUrl: 'student-profile.html',
    mygradStudentUrl: '#demo-mygrad'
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
    profileUrl: 'student-profile.html',
    mygradStudentUrl: '#demo-mygrad'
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
    profileUrl: 'student-profile.html',
    mygradStudentUrl: '#demo-mygrad'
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
    profileUrl: 'student-profile.html',
    mygradStudentUrl: '#demo-mygrad'
  }
];

function buildDemoFixtures() {
  const launchDashboard = {
    appUrl: 'launch.html',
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
      { assignmentId: 'DEMO-A1', taName: 'Maya Lin', taEmail: 'maya.lin@demo.example.edu', courseCode: 'ARCHY 205', quarter: 'AUT 2027', instructorName: 'Prof. Elena Kim', jdStatus: 'COMPLETED', pdfUrl: '#demo-pdf' },
      { assignmentId: 'DEMO-A2', taName: 'Devon Brooks', taEmail: 'devon.brooks@demo.example.edu', courseCode: 'ANTH 101', quarter: 'AUT 2027', instructorName: 'Prof. Samira Patel', jdStatus: 'TA_REVIEW_PENDING', pdfUrl: '' },
      { assignmentId: 'DEMO-A3', taName: 'Jordan Chen', taEmail: 'jordan.chen@demo.example.edu', courseCode: 'BIO A 201', quarter: 'AUT 2027', instructorName: 'Prof. Marcus Lee', jdStatus: 'COMPLETED', pdfUrl: '#demo-pdf' }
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
      tasks: [
        { key: 'advisorCommitteeAudit', num: 'A1', label: 'Advisor & Committee Audit', cadence: 'annual', done: 36, total: 38, pct: 95, detail: '36 / 38 compliant', activityState: 'in_progress', view: 'launch' },
        { key: 'facultyReview', num: 'A3', label: 'Collect Faculty Course Updates', cadence: 'annual', done: 2, total: 3, pct: 67, detail: '2 of 3 courses updated', activityState: 'in_progress', view: 'curation' },
        { key: 'rankAndSendOffers', num: 'A6', label: 'Rank Applicants & Send Annual TA Offers', cadence: 'annual', done: 3, total: 4, pct: 75, detail: '3 of 4 annual offers accepted', activityState: 'in_progress', view: 'workbench' },
        { key: 'guaranteedCoverage', num: 'A6b', label: 'Guaranteed TA Funding Coverage', cadence: 'annual', done: 14, total: 14, pct: 100, detail: '14 / 14 covered', activityState: 'completed', view: 'workbench' },
        { key: 'jobDescriptions', num: 'Q2', label: 'Start-of-Quarter TA Job Descriptions', cadence: 'quarterly', done: 2, total: 3, pct: 67, detail: '2 of 3 signed', activityState: 'in_progress', view: 'workbench', outstanding: { heading: 'Job descriptions not signed', totalCount: 1, moreCount: 0, rows: [{ who: 'Devon Brooks', studentEmail: 'devon.brooks@demo.example.edu', what: 'AUT 2027 ANTH 101: waiting for the TA to sign', when: 'last email Oct 20', quarter: 'AUT 2027' }] } },
        { key: 'midQuarterCheckIn', num: 'Q3', label: 'Mid-Quarter TA Check-In', cadence: 'quarterly', done: 2, total: 3, pct: 67, detail: '2 of 3 submitted', activityState: 'in_progress', view: 'workbench', breakdown: { pendingByQuarter: { ALL: 1, 'AUT 2027': 1 } }, outstanding: { heading: 'Mid-quarter check-ins not answered', totalCount: 1, moreCount: 0, rows: [{ who: 'Devon Brooks', studentEmail: 'devon.brooks@demo.example.edu', what: 'AUT 2027 ANTH 101: invited, no answer yet', when: 'invited Oct 28', quarter: 'AUT 2027' }] } },
        { key: 'courseFeedback', num: 'Q4', label: 'Quarterly Course Feedback', cadence: 'quarterly', done: 51, total: 56, pct: 91, detail: '51 / 56 released', activityState: 'in_progress', view: 'release' },
        { key: 'evaluationsAndTimesheets', num: 'Q5', label: 'End-of-Quarter TA Evaluations', cadence: 'quarterly', done: 16, total: 19, pct: 84, detail: '16 / 19 completed', activityState: 'in_progress', view: 'workbench' },
        { key: 'annualGradReview', num: 'A7', label: 'Annual Reviews', cadence: 'annual', done: 32, total: 38, pct: 84, detail: '32 / 38 finalized', activityState: 'in_progress', view: 'program' }
      ]
    },
    freshness: {
      dashboardLoadedAt: '2027-05-10T18:30:00Z',
      cycleDatesSavedLabel: 'saved May 8, 2027',
      midQuarterCheckInLabel: 'updated Nov 5, 2027'
    },
    gradReviewLinks: {
      rosterUrl: 'roster.html',
      releaseUrl: 'roster.html',
      programUrl: 'annual-review-student.html'
    },
    resourceLinks: {
      masterSpreadsheetUrl: '#demo-sheet',
      part1DocUrl: '#demo-doc',
      masterTimesheetUrl: '#demo-sheet',
      forecastUrl: '#demo-sheet',
      taEvalSheetUrl: '#demo-sheet',
      taEvalWebAppUrl: 'ta-eval-student.html',
      gradReviewSheetUrl: '#demo-sheet',
      gradReviewRosterUrl: 'roster.html',
      gpaTodosUrl: 'students.html',
      uawContractUrl: 'https://hr.uw.edu/labor/unions/uaw/contract',
      workingTogetherUrl: '#demo-doc',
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
    appUrl: 'launch.html',
    gpaTodosUrl: 'students.html',
    launchUrl: 'launch.html'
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
      { label: 'Confirm Annual TA Funding Offer', detail: 'Autumn, Winter, Spring (2027-28)', href: 'offer-confirm.html' },
      { label: 'Submit Mid-Quarter TA Check-In (ARCHY 205)', detail: 'Autumn 2027', href: 'mid-quarter-checkin.html' },
      { label: 'Respond to your TA Evaluation (ARCHY 205)', detail: 'Autumn 2026', href: 'ta-eval-student.html' },
      { label: 'Read your released Course Feedback', detail: '2 released entries', href: 'student-course-feedback.html' }
    ],
    taEvaluations: [
      { evaluationId: 'DEMO-EVAL-101', quarter: 'Spring 2026', courseCode: 'ANTH 101', courseTitle: 'Exploring Sociocultural Diversity', instructorName: 'Prof. Samira Patel', status: 'COMPLETED', pdfUrl: '#demo-pdf' },
      { evaluationId: 'DEMO-EVAL-098', quarter: 'Winter 2026', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', instructorName: 'Prof. Elena Kim', status: 'COMPLETED', pdfUrl: '#demo-pdf' }
    ],
    fundingLedger: [
      { cycleId: '2026-27', quarters: 'Autumn, Winter, Spring', verified: true },
      { cycleId: '2027-28', quarters: 'Autumn, Winter, Spring', verified: true }
    ],
    assignments: [
      { cycleId: '2027-28', quarter: 'Autumn 2027', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', instructorName: 'Prof. Elena Kim', status: 'ACCEPTED', timesheetUrl: '#demo-sheet', jdStatus: 'COMPLETED', jdPdfUrl: '#demo-pdf' }
    ],
    priorHistory: [
      { quarter: 'Spring 2026', courseCode: 'ANTH 101', courseTitle: 'Exploring Sociocultural Diversity', instructorName: 'Prof. Samira Patel' },
      { quarter: 'Winter 2026', courseCode: 'ARCHY 205', courseTitle: 'Principles of Archaeology', instructorName: 'Prof. Elena Kim' }
    ],
    courseFeedback: [
      { quarter: 'Autumn 2026', courseCode: 'ARCHY 501', instructorName: 'Prof. Elena Kim', status: 'RELEASED', releasedAt: '2027-01-15' }
    ],
    annualReviews: [
      { cycleYear: '2026', reviewType: 'ANNUAL', status: 'COMPLETED', completedAt: '2026-06-12', pdfUrl: '#demo-pdf' }
    ],
    appUrl: 'student-apply.html',
    gradReviewBaseUrl: 'student-course-feedback.html',
    advisorEmail: DEMO_STAFF.advisorEmail,
    gpcEmail: DEMO_STAFF.gpcEmail
  };

  const staffStudentProfile = {
    studentEmail: 'maya.lin@demo.example.edu',
    studentName: 'Maya Lin',
    preferredFirst: 'Maya',
    program: 'PhD',
    subfield: 'Archaeology',
    entryQuarter: 'AUT24',
    status: 'ACTIVE',
    advisorDisplay: 'Prof. Elena Kim',
    chairDisplay: 'Prof. Elena Kim',
    canSeeGpaAdvising: true,
    viewerEmail: DEMO_STAFF.gpcEmail,
    appUrl: 'launch.html',
    gradReviewBaseUrl: 'roster.html',
    mygradStudentUrl: '#demo-mygrad',
    milestones: {
      hasAnthroMa: true,
      uwDegrees: 'MA Anthropology (Spring 2026)',
      hasDocComm: 'YES',
      hasDocCommittee: true,
      candidacyDate: '2026-06-05',
      candidacyGranted: true,
      anth800Credits: 24,
      cumulativeGpa: '3.92',
      graduated: false,
      mygradSyncedAt: '2027-05-09'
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
      { Ledger_ID: 'DEMO-FL-1', Cycle_ID: '2027-28', Funded_AU: 'YES', Funded_WI: 'YES', Funded_SP: 'YES', Verification_Status: 'GPC_VERIFIED', Funding_Type: 'Admission Offer Guarantee' }
    ],
    assignments: [
      { Assignment_ID: 'DEMO-A1', Cycle_ID: '2027-28', Quarter: 'AUT 2027', Course_Code: 'ARCHY 205', Instructor_Name: 'Prof. Elena Kim', Assignment_Status: 'ACCEPTED', Job_Desc_Status: 'COMPLETED', Eval_Status: 'NOT_STARTED', Timesheet_URL: '#demo-sheet', Job_Desc_PDF_URL: '#demo-pdf' }
    ],
    priorHistory: [
      { Quarter: 'SPR 2026', Course_Code: 'ANTH 101', Sections: 'AA, AB', Source: 'Verified History' },
      { Quarter: 'WIN 2026', Course_Code: 'ARCHY 205', Sections: 'AA', Source: 'Verified History' }
    ],
    taEvaluations: [
      { Evaluation_ID: 'DEMO-EVAL-101', Term: 'Spring 2026', Course_Code: 'ANTH 101', Prof_Name: 'Prof. Samira Patel', Status: 'COMPLETED', PDF_URL: '#demo-pdf' }
    ],
    courseFeedback: [
      { Quarter: 'Autumn 2026', Course: 'ARCHY 501', Instructor: 'Prof. Elena Kim', Status: 'RELEASED', Strength: 'Thoughtful seminar synthesis and clear comparative framing.', Growth: 'Continue expanding statistical visualizations for manuscript drafts.' }
    ],
    annualReviews: [
      { Cycle_Year: '2026', Review_Type: 'ANNUAL', Status: 'COMPLETED', Final_Rating: 'Satisfactory', PDF_URL: '#demo-pdf' }
    ],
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
    studentEmail: 'maya.lin@demo.example.edu',
    studentName: 'Maya Lin',
    preferredFirst: 'Maya',
    program: 'Archaeology PhD',
    seniority: 'PhD Candidate',
    verifiedFunding: {
      hasVerified: true,
      au: true,
      wi: true,
      sp: true,
      note: 'Guaranteed 3-quarter TA funding verified on file for 2027-28.'
    },
    existingApp: {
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
      Updated_At: '2027-04-02T19:15:00Z'
    },
    priorTaHistory: [
      { Quarter: 'Spring 2026', Course_Code: 'ANTH 101', Sections: 'AA, AB', Source: 'Verified' },
      { Quarter: 'Winter 2026', Course_Code: 'ARCHY 205', Sections: 'AA', Source: 'Verified' }
    ],
    criteriaCatalog: [
      { Criterion_ID: 'CRIT-ARCHY-1', Subfield: 'ARCHY', Label: 'Completed graduate archaeology core seminar (ARCHY 501 or equivalent)', Courses: ['ARCHY 205', 'ARCHY 270'], Prefill_Mode: 'TRANSCRIPT_MATCH', Evidence_Text: 'Matched from MyGrad: ARCHY 501 (Autumn 2024)' },
      { Criterion_ID: 'CRIT-ARCHY-2', Subfield: 'ARCHY', Label: 'Prior experience teaching introductory archaeology lab or quiz sections', Courses: ['ARCHY 205'], Prefill_Mode: 'HISTORY_MATCH', Evidence_Text: 'TA for ARCHY 205 (Winter 2026)' },
      { Criterion_ID: 'CRIT-ANTH-1', Subfield: 'ANTH', Label: 'Graduate seminar coursework in sociocultural anthropology', Courses: ['ANTH 101', 'ANTH 210'], Prefill_Mode: '', Evidence_Text: '' },
      { Criterion_ID: 'CRIT-BIOA-1', Subfield: 'BIO A', Label: 'Background in human osteology or evolutionary anthropology', Courses: ['BIO A 201'], Prefill_Mode: '', Evidence_Text: '' }
    ],
    aseDocUrl: '#demo-doc',
    appUrl: 'student-apply.html'
  };

  const offerData = {
    offerType: 'ANNUAL',
    cycleId: '2027-28',
    studentName: 'Maya Lin',
    studentEmail: 'maya.lin@demo.example.edu',
    offeredQuarters: ['Autumn 2027', 'Winter 2028', 'Spring 2028'],
    guaranteedQuarters: ['Autumn 2027', 'Winter 2028', 'Spring 2028'],
    status: 'OFFER_SENT',
    responseDeadline: 'May 18, 2027',
    isFirstTa: false,
    viewingAsStaff: false,
    teachingUwUrl: 'https://teaching.washington.edu/',
    launchUrl: 'launch.html'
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
        Timesheet_URL: '#demo-sheet'
      }
    ],
    checkInsByAssignmentId: {}
  };

  const rosterData = {
    quarter: 'AUT2026',
    cycleYear: '2026',
    activeCount: 38,
    inactiveCount: 9,
    students: DEMO_STUDENTS.map((s, idx) => ({
      studentId: '9900' + (101 + idx),
      name: s.name,
      email: s.email,
      program: s.program,
      subfield: s.subfield,
      advisorName: s.advisorDisplay || 'Not listed',
      advisorEmail: s.advisorDisplay ? 'faculty@demo.example.edu' : '',
      status: s.status === 'ON_LEAVE' ? 'On Leave' : 'Active',
      candidacyGranted: !s.preCandidacyPhd && s.program === 'PhD',
      hasDocCommittee: !s.missingAdvisorOrComm
    })),
    faculty: [
      { name: 'Prof. Elena Kim', email: 'elena.kim@demo.example.edu' },
      { name: 'Prof. Samira Patel', email: 'samira.patel@demo.example.edu' },
      { name: 'Prof. Marcus Lee', email: 'marcus.lee@demo.example.edu' },
      { name: 'Prof. David Osei', email: 'david.osei@demo.example.edu' }
    ],
    freshness: { syncedAtLabel: 'May 9, 2027' }
  };

  const studentCourseFeedback = {
    records: [],
    quarters: [
      {
        quarter: 'Autumn 2026',
        record: {
          courses: [
            {
              course: 'ARCHY 501 · Seminar in Archaeological Theory',
              instructor: 'Prof. Elena Kim',
              strength: 'Strong analytical synthesis in weekly discussions and thoughtful engagement with peers.',
              growth: 'Expand comparative regional references in the final literature review.'
            },
            {
              course: 'ANTH 520 · Qualitative Research Design',
              instructor: 'Prof. Samira Patel',
              strength: 'Clear, ethically grounded methods proposal with realistic fieldwork milestones.',
              growth: 'Add a short contingency plan for archival access timing.'
            }
          ]
        }
      }
    ]
  };

  const facultyHub = {
    viewerEmail: 'elena.kim@demo.example.edu',
    openItems: [
      { system: 'Course Feedback', badge: 'cf', label: 'Submit Course Feedback for ARCHY 501', detail: 'AUT 2026 · Due Dec 18, 2026', href: 'roster.html' },
      { system: 'TA Job Description', badge: 'ta', label: 'Complete TA Job Description for ARCHY 205 (Maya Lin)', detail: 'Autumn 2027', href: 'mid-quarter-checkin.html' },
      { system: 'TA Evaluation', badge: 'ta', label: 'Complete TA Evaluation for ARCHY 205 (Maya Lin)', detail: 'Autumn 2026', href: 'ta-eval-instructor.html' },
      { system: 'Annual Review', badge: 'annual', label: 'Complete Annual Review for Maya Lin', detail: 'Cycle 2027 · Due May 15, 2027', href: 'annual-review-student.html' }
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
    courseFeedback: studentCourseFeedback.quarters[0].record,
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
      evalBasis: 'class_visitation',
      visitationDate: '2026-11-10',
      visitationDescription: 'Observed quiz section AA and reviewed Canvas discussion prompts and grading feedback.',
      taskStatus: {
        task_attend_lectures: 'satisfactory',
        task_conduct_quiz_sections: 'satisfactory',
        task_hold_office_hours: 'satisfactory',
        task_grade_exams_and_papers: 'satisfactory'
      },
      strengths: 'Maya creates an inclusive, thoughtful seminar space and gives clear, constructive grading feedback.',
      feedback: 'Thank you for a wonderful quarter working together!'
    }
  };

  return {
    DEMO_URLS,
    DEMO_STAFF,
    DEMO_STUDENTS,
    launchDashboard,
    studentDirectory,
    myStudentProfile,
    staffStudentProfile,
    studentApplication,
    offerData,
    midQuarterData,
    rosterData,
    studentCourseFeedback,
    facultyHub,
    facultyAdviseesFeedback,
    annualReviewStudent,
    taEvalRow
  };
}

module.exports = { buildDemoFixtures };
