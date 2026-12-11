/* ============================================================
   Config.gs: settings for the graduate review system (annual review and course feedback).
   Fill in the IDs and emails before running "Initialize". The rules are described in the README (How it works).
   ============================================================ */
const CONFIG = {
  /* ---- Set these when installing ---- */
  SPREADSHEET_ID: '1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q',  // the main spreadsheet (Reviews, Students, course feedback tabs, logs)
  CONFIDENTIAL_SPREADSHEET_ID: '1cHgReD-TfNRXBQzQw8RySnBp-KxxZYCJhd8awqIsz6Y',  // a separate spreadsheet shared with no person
  ARCHIVE_FOLDER_ID: '1OJjLmo2DU12-v1lh87-4X07LHvpGvfK6',  // Drive folder for PDFs and CV uploads, owned by the owner account
  APP_URL: 'https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec',  // the web app deployment
  ADMIN_EMAIL: 'agp-advisor@uw.edu',  // Graduate Student Administrator: runs menus and the Roster page; gets "not my course" notices
  ADDITIONAL_ADMIN_EMAILS: '',        // optional comma-separated local UW admin emails (also configurable via ScriptProperties GPR_ADMIN_EMAILS)
  GPC_EMAIL: 'bmarwick@uw.edu',     // Graduate Program Coordinator; also owns the script, the spreadsheets and the triggers
  GPC_NAME: 'Ben Marwick',          // signs every email
  ADVISOR_NAME: '',                 // optional: Graduate Program Advisor name for Pacific greeting on Roster
  ALTERNATE_EMAIL: 'csaulter@uw.edu',  // alternate reviewer for the GPC's advisees (default: department chair)
  ALERT_EMAIL: 'bmarwick@uw.edu',   // who maintains the system: receives system alerts (failed emails, trigger health, quotas)
  SUBFIELD_COORDINATORS: {},        // { 'Archaeology': 'x@uw.edu', 'Sociocultural': ..., 'Biological': ..., 'MA': ... }
  PRIVACY_URL: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/grad-students/grad-progress-review-workflow/README.md#privacy-notice',
  SURVEY_URL: '',                   // the anonymous post-cycle survey
  DEPARTMENT_DIRECTORY_URL: 'https://anthropology.washington.edu/people', // public people page; the Roster page suggests instructor emails from it ('' turns this off)

  /* ---- Annual review ---- */
  CYCLE_YEAR: 2027,
  MAX_REMINDERS: 2,
  REMINDER_INTERVAL_DAYS: 5,
  TOKEN_TTL_DAYS: 45,
  ADVISOR_RETURN_DAYS: 5,
  EXPECTED_TTD_YEARS: null,         // switched off until the faculty set it
  GS_LIMIT_YEARS: { PHD: 10, MA: 6 },
  GS_LIMIT_FLAG_FROM_YEAR: { PHD: 8, MA: 5 },
  SUMMER_REGISTRATION_REQUIRED: false,  // Anthropology does not require summer registration

  /* ---- Course feedback ---- */
  CF_CURRICULA_PHASE1: ['ANTH', 'ARCHY', 'BIO A'],
  CF_ALL_DEPARTMENTS: false,        // true asks instructors in every department
  CF_RELEASE_OFFSET_DAYS: { SPR: 14 },   // otherwise 7 days after the page closes
  /* Optional code-level date overrides by quarter; normally set per quarter on the Roster page (saved in CF_Schedule). */
  CF_WINDOW_OVERRIDES: {},
  CF_RETURN_DAYS: 5,
  CF_LOCK_MINUTES: 30,
  CF_QUARTERS_ON: { AUT2026: true, WIN2027: true, SPR2027: true, SUM2027: false },  // first use Autumn 2026 (set 18 Nov 2026); summer off by default

  /* ---- Sheets ---- */
  SHEETS: {
    STUDENTS: 'Students', REVIEWS: 'Reviews', INSTRUCTORS: 'Instructors', ENROLLMENTS: 'Enrollments',
    REQUESTS: 'Feedback_Requests', COMMENTS: 'Course_Feedback', FOLLOWUPS: 'Followups', RECORDS: 'Feedback_Records',
    SCHEDULE: 'CF_Schedule', METRICS: 'Metrics', CONFIDENTIAL: 'Confidential',
    GPA_MEETING_NOTES: 'GPA_Meeting_Notes', GPA_TODO_ITEMS: 'GPA_Todo_Items',
    ACADEMIC_PROGRESS_ACTIONS: 'Academic_Progress_Actions'
  },
  AUDIT_LOG_SHEET_NAME: 'Audit_Log',
  LOGS_SHEET_NAME: 'Logs',
  DEAD_LETTER_SHEET_NAME: 'Dead_Letter_Queue',

  ACTIONS: {
    LAUNCH: 'LAUNCH', STAGE_SUBMIT: 'STAGE_SUBMIT', DRAFT_SAVED: 'DRAFT_SAVED', REMINDER_SENT: 'REMINDER_SENT',
    ESCALATED: 'ESCALATED', ESCALATION_RESOLVED: 'ESCALATION_RESOLVED', ADVISOR_RETURNED: 'ADVISOR_RETURNED',
    STATUS_ACTION_RECORDED: 'STATUS_ACTION_RECORDED', INTERIM_CREATED: 'INTERIM_CREATED', PDF_GENERATED: 'PDF_GENERATED',
    PDF_FAILED: 'PDF_FAILED', TOKEN_REGENERATED: 'TOKEN_REGENERATED', ROSTER_IMPORTED: 'ROSTER_IMPORTED',
    CF_LAUNCHED: 'CF_LAUNCHED', CF_SUBMITTED: 'CF_SUBMITTED', CF_NOT_MY_COURSE: 'CF_NOT_MY_COURSE', CF_RETURNED: 'CF_RETURNED',
    CF_CHECKED: 'CF_CHECKED', CF_RELEASED: 'CF_RELEASED', FOLLOWUP_OPENED: 'FOLLOWUP_OPENED', FOLLOWUP_CLOSED: 'FOLLOWUP_CLOSED',
    RECORD_RELEASED: 'RECORD_RELEASED', CONFIDENTIAL_READ: 'CONFIDENTIAL_READ', MANUAL_OVERRIDE: 'MANUAL_OVERRIDE'
  },
  PAYLOAD_VERSION: 1,
  LOG_LEVEL: 'INFO',
  LOG_RETENTION_DAYS: 90,
  DEAD_LETTER_MAX_RETRIES: 3,
  DEAD_LETTER_BASE_DELAY_MS: 60000,
  ALERT_THRESHOLDS: { PDF_FAILURES_PER_HOUR: 5, EMAIL_FAILURES_PER_HOUR: 10, TRIGGER_FAILURES_PER_DAY: 3, QUOTA_USAGE_PCT: 80 },
  SECURITY: { RATE_LIMIT_WINDOW_MS: 3600000, RATE_LIMIT_MAX_REQUESTS: 60, SANITIZE_MAX_LENGTH: 10000 },
  PDF: { MAX_RETRIES: 3, BASE_RETRY_DELAY_MS: 5000, MAX_FILE_SIZE_MB: 10 }
};

/* Header row for every sheet this system writes. ensureSchema_() adds missing columns. */
const SCHEMA_ = {
  Students: ['Email', 'Name', 'Preferred_First', 'Program', 'Subfield', 'Entry_Quarter', 'Advisor_Emails', 'Chair_Email',
             'GSR_Email', 'Alternate_Reviewer', 'Status', 'GPA', 'Leave_Ends', 'Has_Advisor', 'Has_Doc_Comm', 'Has_Masters_Comm',
             'Has_Reading_Comm', 'UW_Degrees', 'Candidacy_Date', 'ANTH800_Credits', 'Courses_JSON', 'Updated_At'],
  Reviews: ['Review_ID', 'Cycle', 'Type', 'Program', 'Student_Email', 'Advisor_Emails', 'Chair_Email', 'Status', 'Escalated_From',
            'Skipped_Stage', 'Due_Date', 'Stage_Started', 'Reminder_Count', 'Last_Reminder', 'Secure_Token', 'Token_Expiry',
            'Student_Payload', 'Advisor_Payload', 'Program_Payload', 'Response_Payload', 'Development_Payload', 'CV_File_ID',
            'Final_PDF_ID', 'PDF_Error', 'Parent_Review_ID', 'Advisor_Return_Until', 'Interim_Due', 'Alert_Quarter', 'Alert_Sent_Date',
            'Created_At', 'Updated_At', 'Payload_Version', 'Prior_Tokens_JSON', 'Has_GPC_Note', 'Has_Calibration_Notes'],
  Instructors: ['TS_Name', 'Email', 'Appointment', 'Appointment_Source', 'Checked_By', 'Checked_At'],
  Enrollments: ['Quarter', 'Student_Email', 'Curric', 'Course_Number', 'Section', 'SLN', 'Section_Type', 'Joint_Group',
                'Instructor_Names', 'Instructor_Emails', 'Exclusion_Reason', 'Source', 'Request_Key', 'Advisee_Of', 'Imported_At'],
  Feedback_Requests: ['Request_ID', 'Request_Key', 'Quarter', 'Offering', 'Instructor_Names', 'Instructor_Emails', 'Status',
                      'Secure_Token', 'Token_Expiry', 'Due_Date', 'Reminder_Count', 'Lock_Owner', 'Lock_Until', 'Minutes_Bucket',
                      'Signature', 'Submitted_By', 'Submitted_At', 'Not_Mine_By', 'Not_Mine_Suggested', 'Created_At', 'Sent_At'],
  Course_Feedback: ['Feedback_ID', 'Request_ID', 'Quarter', 'Student_Email', 'Course', 'Instructor_Names', 'Contact',
                    'Rating_Written', 'Rating_Discussion', 'Rating_Literature', 'Strength', 'Next_Step', 'Followup_Flag',
                    'Followup_Note', 'Status', 'Submitted_By', 'Submitted_At', 'Returned_Reason', 'Return_Until', 'GPC_Note',
                    'Released_At'],
  Followups: ['Followup_ID', 'Feedback_ID', 'Student_Email', 'Quarter', 'Opened_At', 'Handled_By', 'Contact_Date', 'Outcome',
              'Interim_Review_ID', 'Status', 'Alert_Sent_At', 'Reminder_Sent_At'],
  Feedback_Records: ['Record_ID', 'Student_Email', 'Feedback_Year', 'Coverage', 'GPC_Synthesis', 'Released_At', 'Released_By',
                     'PDF_File_ID', 'PDF_Error'],
  CF_Schedule: ['Quarter', 'Opens', 'Reminder_1', 'Reminder_2', 'Due', 'Release', 'Updated_By', 'Updated_At'],
  Metrics: ['Metric', 'Group', 'Value', 'Computed_At'],
  Confidential: ['Review_ID', 'Author_Role', 'Field', 'Text', 'Timestamp'],
  GPA_Meeting_Notes: [
    'Note_ID', 'Student_Email', 'Student_Name', 'Meeting_Date', 'Note_Text',
    'Created_By', 'Created_At', 'Updated_At',
    'Attachment_File_ID', 'Attachment_File_Name', 'Attachment_URL', 'Attachments_JSON',
    'Record_Status', 'Version', 'Updated_By', 'Revision_History_JSON'
  ],
  GPA_Todo_Items: [
    'Todo_ID', 'Note_ID', 'Student_Email', 'Student_Name', 'Task_Text',
    'Due_Date', 'Status', 'Created_By', 'Created_At', 'Completed_At', 'Updated_At'
  ],
  Academic_Progress_Actions: [
    'Action_ID', 'Student_Email', 'Student_Name', 'Stage', 'Status_State',
    'Effective_Date', 'Resolution_Deadline', 'Quarter', 'Policy_Basis',
    'Conditions_For_Resolution', 'Email_Subject', 'Email_To', 'Email_CC',
    'Email_Sender', 'Email_Full_Text', 'Email_Sent_At', 'Grad_School_Notified_At',
    'Decision_Rationale', 'Recorded_By', 'Recorded_At', 'Resolution_Note', 'Resolved_At'
  ]
};

/* The rating scale for course feedback and the annual review rating. */
const CF_LEVELS_ = ["Below what I'd expect at this stage", 'Approaching', 'Meeting', 'Beyond', 'Not observed'];
const REVIEW_RATINGS_ = ['Satisfactory', 'Satisfactory with concerns', 'Unsatisfactory'];

function getConfig_() { return CONFIG; }
function C_() { return CONFIG; }
