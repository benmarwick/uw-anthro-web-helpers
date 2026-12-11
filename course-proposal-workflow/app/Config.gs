/**
 * Config.gs — Configuration, spreadsheet schemas, workflow states, and
 * canonical 31-field curriculum metadata for UW Anthropology Course Proposals.
 */

var CP_CONFIG = {
  SPREADSHEET_ID: '1Zk0QcjZVRd75Htd4n_pUxq6XLCbQJlZJ6tQfVW3I5N8', // Container-bound Course Proposals Google Sheet
  APP_URL: 'https://script.google.com/a/macros/uw.edu/s/AKfycbyMszlmslQgj391DdMk8IcxFLshbcJ9iCxKS-oTbnIywIqMeBahrqYMtptHpUiQDEqX/exec',
  ARCHIVE_FOLDER_ID: '', // Auto-created private Drive folder on first initialize/upload (or override in Settings tab)

  TABS: {
    SETTINGS: 'Settings',
    PROPOSALS: 'Proposals',
    REVISIONS: 'Revisions',
    EMAIL_LOG: 'Email_Log',
    AUDIT_LOG: 'Audit_Log',
    LOGS: 'Logs'
  },

  PREFIXES: ['ARCHY', 'BIO A', 'ANTH'],

  STATUSES: {
    DRAFT: 'DRAFT',
    SUBDISCIPLINE_REVIEW: 'SUBDISCIPLINE_REVIEW',
    REVISIONS_REQUESTED: 'REVISIONS_REQUESTED',
    CHAIR_REVIEW: 'CHAIR_REVIEW',
    FACULTY_VOTE: 'FACULTY_VOTE',
    SUBMITTED_TO_UWCO: 'SUBMITTED_TO_UWCO',
    APPROVED: 'APPROVED',
    WITHDRAWN: 'WITHDRAWN'
  },

  STATUS_LABELS: {
    DRAFT: 'Draft (Not Submitted)',
    SUBDISCIPLINE_REVIEW: 'Sub-Discipline Review',
    REVISIONS_REQUESTED: 'Revisions Requested',
    CHAIR_REVIEW: 'With Curriculum Chair',
    FACULTY_VOTE: 'Department Faculty Vote',
    SUBMITTED_TO_UWCO: 'Submitted to UW Curriculum Office',
    APPROVED: 'Approved',
    WITHDRAWN: 'Withdrawn'
  },

  DEFAULT_SETTINGS: {
    APP_URL: 'https://script.google.com/a/macros/uw.edu/s/AKfycbyMszlmslQgj391DdMk8IcxFLshbcJ9iCxKS-oTbnIywIqMeBahrqYMtptHpUiQDEqX/exec',
    ARCHIVE_FOLDER_ID: '',
    CHAIR_EMAIL: 'bmarwick@uw.edu',
    CHAIR_NAME: 'Ben Marwick',
    COORD_ARCHY_EMAIL: 'bmarwick@uw.edu',
    COORD_ARCHY_NAME: 'Archaeology Curriculum Coordinator',
    COORD_BIOA_EMAIL: 'bmarwick@uw.edu',
    COORD_BIOA_NAME: 'Biological Anthropology Curriculum Coordinator',
    COORD_ANTH_EMAIL: 'bmarwick@uw.edu',
    COORD_ANTH_NAME: 'Sociocultural Anthropology Curriculum Coordinator',
    ADDITIONAL_ADMIN_EMAILS: '',
    SYLLABUS_TEMPLATE_URL: 'https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0',
    PRIVACY_URL: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/course-proposal-workflow/README.md#privacy-and-access',
    SAFE_MODE: 'TRUE',
    REMIND_COORD_DAYS: '7',
    REMIND_INSTRUCTOR_DAYS: '14',
    REMIND_CHAIR_DAYS: '14',
    MAX_REMINDERS: '3',
    LOG_RETENTION_DAYS: '90'
  },

  LEARNING_OBJ_PREFIX: 'By the end of this course, students will demonstrate the ability to:',

  HOURS_ROWS: [
    { key: 'lecture', label: 'Lecture', instructional: true },
    { key: 'quiz', label: 'Quiz section', instructional: true },
    { key: 'seminar', label: 'Seminar', instructional: true },
    { key: 'lab', label: 'Lab', instructional: true },
    { key: 'studio', label: 'Studio', instructional: true },
    { key: 'other', label: 'Other', instructional: true },
    { key: 'nonInstructional', label: 'Non-instructional hours (e.g. homework)', instructional: false }
  ],

  OPTIONS: {
    applicationType: [
      'New course application',
      'Course change application',
      'Joint list with course in another program',
      'Distance Learning for an existing course (summer quarter only)'
    ],
    subdisciplineCoord: [
      'Yes',
      'This is not a new course or course change application'
    ],
    coursePrefix: ['ARCHY', 'BIO A', 'ANTH'],
    genEd: [
      'Arts & Humanities (A&H)',
      'Social Sciences (SSc)',
      'Natural Sciences (NSc)',
      'Writing (W)',
      'Reasoning (RSN)',
      'Diversity (DIV)',
      'English Composition (C)',
      'None'
    ],
    areasOfInquiry: [
      'Arts & Humanities (A&H)',
      'Social Sciences (SSc)',
      'Natural Sciences (NSc)'
    ],
    anthroOptions: [
      'Medical Anthropology and Global Health (MAGH)',
      'Human Evolutionary Biology (HEB)',
      'Anthropology of Globalization (AG)',
      'Archaeological Sciences (ASc)',
      'Indigenous Archaeology (IA)',
      'Not relevant to any option'
    ],
    studentTypes: [
      'Undergraduate Majors/Minors',
      'Undergraduate Non-Majors',
      'Non-Matriculated Students',
      'Graduate Students',
      'Professional Students'
    ],
    accompaniments: ['Yes', 'No'],
    creditType: ['Fixed', 'Range', 'Multiple'],
    repeatable: ['No', 'Yes'],
    deliveryMode: [
      'In person (required for courses taught in the academic year)',
      'Distance Learning (DL, available for summer only)'
    ],
    gradingSystem: [
      'Standard Grading System',
      'Permanent CR/NC grading only'
    ]
  },

  MAX_LENGTHS: {
    courseTitle: 120,
    abbrevTitle: 20,
    catalogDescription: 450,
    recommendedPrep: 250,
    prerequisites: 300,
    corequisites: 300,
    justification: 4000,
    genEdJustification: 4000,
    curricularRelationships: 2000,
    creditComment: 1500,
    additionalHoursInfo: 1500,
    evaluationDetails: 1000,
    learningObjectives: 2000
  },

  FIELD_LABELS: {
    applicationType: 'Application Type',
    subdisciplineCoord: 'Sub-Disciplinary Coordination',
    coursePrefix: 'Course Prefix',
    courseNumber: 'Course Number',
    courseTitle: 'Course Title',
    abbrevTitle: 'Abbreviated Transcript Title',
    effectiveQuarter: 'First Effective Quarter/Year',
    catalogDescription: 'Description for Course Catalog',
    recommendedPrep: 'Recommended Preparation',
    prerequisites: 'Course Prerequisites',
    corequisites: 'Corequisites',
    genEd: 'General Education Requirements',
    anthroOptions: 'Anthropology Options',
    studentTypes: 'Anticipated Student Type',
    anticipatedEnrollment: 'Anticipated Enrollment',
    justification: 'Justification for New Course or Course Change',
    genEdJustification: 'General Education Designation Justification',
    accompaniments: 'Accompaniments',
    curricularRelationships: 'Curricular Relationships',
    creditType: 'Credit Type',
    creditNumber: 'Credit Number',
    creditComment: 'Multiple, Range, or 0 Credit Comment',
    repeatable: 'Repeatable for Credit',
    hours: 'Instructional and Additional Hours',
    additionalHoursInfo: 'Additional Information (Activities and Hours)',
    evaluationDetails: 'Evaluation Details',
    deliveryMode: 'Delivery Mode',
    gradingSystem: 'Grading System',
    learningObjectives: 'Learning Objectives',
    religiousAck: 'Religious Accommodations Acknowledgement',
    syllabusFileName: 'Course Syllabus'
  }
};

var CP_SCHEMAS = {
  Settings: ['Key', 'Value', 'Description'],
  Proposals: [
    'Proposal_ID', 'Status', 'Current_Version', 'Subdiscipline',
    'Course_Prefix', 'Course_Number', 'Course_Title', 'Application_Type',
    'Effective_Quarter', 'Submitter_Email', 'Submitter_Name',
    'Assigned_Coordinator_Email', 'Created_At', 'Submitted_At', 'Updated_At',
    'Last_Action_By', 'Last_Action_Note', 'Coordinator_Approved_At',
    'Chair_Decision_At', 'UWCO_Submitted_At', 'Latest_Syllabus_File_ID',
    'Latest_Syllabus_Name', 'Latest_Syllabus_Url', 'Reminder_Count',
    'Last_Reminded_At', 'Payload_JSON'
  ],
  Revisions: [
    'Revision_ID', 'Proposal_ID', 'Version_Num', 'Timestamp',
    'Actor_Email', 'Actor_Role', 'Action', 'Comment',
    'Changed_Fields_JSON', 'Payload_JSON', 'Syllabus_File_ID', 'Syllabus_Name'
  ],
  Email_Log: [
    'Timestamp', 'Proposal_ID', 'Event', 'Recipient', 'CC',
    'Subject', 'Safe_Mode', 'Status', 'Error'
  ],
  Audit_Log: [
    'Timestamp', 'Actor_Email', 'Action', 'Proposal_ID',
    'Before_Status', 'After_Status', 'Details_JSON'
  ],
  Logs: ['Timestamp', 'Level', 'Location', 'Message', 'Details_JSON']
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CP_CONFIG: CP_CONFIG, CP_SCHEMAS: CP_SCHEMAS };
}
