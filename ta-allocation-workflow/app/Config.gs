/**
 * TA Allocation & ASE Policy System — Central Configuration & Sheet Schemas
 * UW Department of Anthropology
 *
 * Distinct visual identity: Warm Ochre / Slate Gold (#8A5A00 / #FFF8EB),
 * separating this app clearly from Purple (TA Evaluation), Forest Green
 * (Course Feedback), and Deep Navy / Teal (Graduate Annual Review).
 */

const CONFIG = {
  APP_TITLE: 'UW Anthropology — TA Allocation & ASE Policy',
  ACTIVE_CYCLE_ID: '2027-28',

  // Core Spreadsheet, Web App & Drive IDs (overridable via the Settings tab)
  MASTER_SPREADSHEET_ID: '1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw',
  APP_URL: 'https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec',
  PART1_DOC_ID: '',          // Linked Google Doc containing ASE Document Part I
  ARCHIVE_FOLDER_ID: '',     // Drive folder for exported ASE Docs, PDFs, uploads, timesheets
  ADVISING_ARCHIVE_FOLDER_ID: '', // Dedicated restricted Drive folder for confidential GPA advising note attachments (Wave AW Part 2)

  // External Connected Resources (live UW Anthropology IDs)
  FORECAST_SPREADSHEET_ID: '1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0',
  FORECAST_SHEET_NAME: 'TA needs',
  TA_EVAL_SPREADSHEET_ID: '1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc',
  TA_EVAL_SHEET_NAME: 'TA_Evaluations',
  TA_EVAL_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec',
  GRAD_REVIEW_SPREADSHEET_ID: '1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q',
  GRAD_REVIEW_STUDENTS_SHEET: 'Students',
  GRAD_REVIEW_WEB_APP_URL: 'https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec',
  GRAD_REVIEW_README_URL: 'https://github.com/benmarwick/uw-anthro-web-helpers/tree/main/grad-progress-review-workflow',
  MYGRAD_STUDENT_LIST_URL: 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14',
  DEPARTMENT_DIRECTORY_URL: 'https://anthropology.washington.edu/people',
  LEGACY_RESPONSES_SPREADSHEET_ID: '1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw',
  MASTER_TIMESHEET_ID: '1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc',

  // Automated Weekly TA Timesheet Reminders (editable from ?view=launch)
  TIMESHEET_REMINDER_ENABLED: 'TRUE',
  TIMESHEET_REMINDER_DAY: 'FRIDAY',
  TIMESHEET_REMINDER_HOUR: '9',

  // Global Dry-Run / Safe-Mode Lock (TRUE redirects all email to GPC_EMAIL, strips CC, skips Drive sharing, blocks Eval pushes)
  SAFE_MODE_EMAIL_ONLY: 'FALSE',
  CYCLE_SCHEDULES_JSON: '',
  EXCLUDED_COURSE_FILL_JSON: '',

  // Reference URLs included in assignment emails & web UI
  WORKING_TOGETHER_GUIDE_URL: 'https://docs.google.com/document/d/125QsnrvzL8rYAgptmEsJAETYDHPsbe9zmoZEFIfo7dw/edit?tab=t.0#heading=h.m4jl7znax0o8',
  UAW_CONTRACT_URL: 'https://hr.uw.edu/labor/unions/uaw/contract',
  MID_QUARTER_FORM_URL: 'https://docs.google.com/forms/d/1TXlCeGKFrGUNbM5pS0gxIkfYyuIgfnHQ8L_Uz3JFK-Y/edit',
  TEACHING_UW_URL: 'https://teaching.washington.edu/',

  // Department Contacts & Role Access
  GPC_NAME: 'Ben Marwick',
  GPC_EMAIL: 'bmarwick@uw.edu',
  ADVISOR_NAME: '',
  ADVISOR_EMAIL: 'agp-advisor@uw.edu',
  DESK_EMAIL: 'anthinfo@uw.edu',
  ADMIN_EMAILS: ['bmarwick@uw.edu', 'agp-advisor@uw.edu'],

  // Visual, Email & Policy Identity
  THEME_PRIMARY: '#8A5A00',
  THEME_ACCENT: '#B7791F',
  THEME_BG_TINT: '#FFF8EB',
  EMAIL_SENDER_NAME: 'Ben Marwick, Graduate Program Coordinator (UW Anthropology)',
  EMAIL_PREFIX_ALLOC: '[TA Allocation]',
  EMAIL_PREFIX_POLICY: '[ASE Policy]',
  PRIVACY_POLICY_URL: 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/ta-allocation-workflow/README.md#privacy-policy',

  // Sheet Tab Names
  TABS: {
    SETTINGS: 'Settings',
    CYCLES: 'Cycles',
    COURSES: 'Courses',
    CRITERIA_CATALOG: 'Criteria_Catalog',
    COURSE_CRITERIA_MAP: 'Course_Criteria_Map',
    FACULTY_REQUESTS: 'Faculty_Change_Requests',
    CYCLE_SNAPSHOTS: 'Cycle_Snapshots',
    ASE_VERSIONS: 'ASE_Versions',
    STUDENT_TA_HISTORY: 'Student_TA_History',
    INCOMING_STUDENTS: 'Incoming_Students',
    STUDENT_FUNDING_LEDGER: 'Student_Funding_Ledger',
    STUDENT_TRANSCRIPT_PREFILL: 'Student_Transcript_Prefill',
    APPLICATIONS: 'Applications',
    APPLICATION_ELIGIBILITY: 'Application_Eligibility',
    RANKED_APPLICANTS: 'Ranked_Applicants',
    ALLOCATION_SUMMARY: 'Allocation_Summary',
    ASSIGNMENTS: 'Assignments',
    OFFERS_HISTORY: 'Offers_History',
    ANNUAL_OFFERS: 'Annual_Offers',
    JOB_DESCRIPTIONS: 'Job_Descriptions',
    MID_QUARTER_CHECKINS: 'Mid_Quarter_CheckIns',
    TA_EVALUATIONS_SAFEMODE: 'TA_Evaluations_SafeMode',
    ACADEMIC_PROGRESS_ACTIONS: 'Academic_Progress_Actions',
    GPA_MEETING_NOTES: 'GPA_Meeting_Notes',
    GPA_TODO_ITEMS: 'GPA_Todo_Items',
    ASSIGNMENT_DECISION_LOG: 'Assignment_Decision_Log',
    AUDIT_LOG: 'Audit_Log',
    EMAIL_LOG: 'Email_Log'
  },

  SUBFIELDS: ['ANTH', 'ARCHY', 'BIO A'],

  FIELD_MATCH_MAP: {
    ARCHY: 'Archaeology PhD',
    ANTH: 'Sociocultural PhD',
    BIOA: 'Biological Anthropology PhD'
  },

  SUBDISCIPLINE_ORDER: {
    'Archaeology PhD': 1,
    'Biological Anthropology PhD': 2,
    'Sociocultural PhD': 3
  },

  CREDENTIAL_STRENGTH: {
    SATISFIES: 2,
    RELEVANT: 1,
    NONE: 0
  }
};

/**
 * Exact 30-item TA Job Description duty checklist matching
 * ta-evaluation-workflow/Config.gs so start-of-quarter job descriptions
 * and end-of-quarter TA evaluations share identical duty keys.
 */
const DUTY_LIST_ = [
  'Attend lectures',
  'Conduct quiz section meetings',
  'Facilitate discussions',
  'Prepare lectures for quiz sections',
  'Prepare review materials for quiz sections',
  'Hold extra review sessions for exams',
  'Obtain room for review sessions',
  'Request or acquire necessary equipment',
  'Hold regular office hours',
  'Tutor students',
  'Manage and respond to course-related e-mail',
  'Prepare webpage for course materials',
  'Maintain (update) webpage for course materials',
  'Develop and maintain electronic bulletin boards, discussion sites, etc.',
  'Prepare test questions',
  'Proctor exams',
  'Score exams',
  'Maintain grading records',
  'Maintain records on individual students\' assignment completion',
  'Calculate quarter grades',
  'Request student assessments for course',
  'Coordinate with OEA for course evaluations',
  'Prepare lecture materials',
  'Present lectures',
  'Prepare overheads',
  'Prepare handout materials',
  'Review literature',
  'Place course materials on library reserve',
  'Attend instructor/TA meetings',
  'Act as liaison/mediator between student and professor'
];

/**
 * Default UW ASE contract start dates (9-month academic quarters: Sep 16, Dec 16, Mar 16).
 */
const DEFAULT_CONTRACT_START_ = {
  AU: '16 Sep',
  WI: '16 Dec',
  SP: '16 Mar'
};

/**
 * UW Registrar quarter end dates (last day of finals; summer full-term end).
 * Mirrors ta-evaluation-workflow/Config.gs (Autumn 2025 through Summer 2033).
 */
const QUARTER_END_DATES_ = {
  'Autumn 2025': '2025-12-12', 'Winter 2026': '2026-03-20', 'Spring 2026': '2026-06-12', 'Summer 2026': '2026-08-21',
  'Autumn 2026': '2026-12-18', 'Winter 2027': '2027-03-19', 'Spring 2027': '2027-06-11', 'Summer 2027': '2027-08-20',
  'Autumn 2027': '2027-12-17', 'Winter 2028': '2028-03-17', 'Spring 2028': '2028-06-09', 'Summer 2028': '2028-08-18',
  'Autumn 2028': '2028-12-15', 'Winter 2029': '2029-03-16', 'Spring 2029': '2029-06-08', 'Summer 2029': '2029-08-17',
  'Autumn 2029': '2029-12-14', 'Winter 2030': '2030-03-22', 'Spring 2030': '2030-06-14', 'Summer 2030': '2030-08-23',
  'Autumn 2030': '2030-12-13', 'Winter 2031': '2031-03-21', 'Spring 2031': '2031-06-13', 'Summer 2031': '2031-08-22',
  'Autumn 2031': '2031-12-12', 'Winter 2032': '2032-03-19', 'Spring 2032': '2032-06-11', 'Summer 2032': '2032-08-20',
  'Autumn 2032': '2032-12-17', 'Winter 2033': '2033-03-18', 'Spring 2033': '2033-06-10', 'Summer 2033': '2033-08-19'
};

function quarterKey_(term) {
  const m = String(term || '').trim().match(/^(autumn|aut|au|fall|fa|winter|win|wi|spring|spr|sp|summer|sum|su)\.?\s*'?\s*(\d{4}|\d{2})$/i);
  if (!m) return null;
  const q = m[1].toLowerCase();
  const name = /^(au|fa)/.test(q) ? 'Autumn' : /^wi/.test(q) ? 'Winter' : /^sp/.test(q) ? 'Spring' : 'Summer';
  return name + ' ' + (m[2].length === 2 ? '20' + m[2] : m[2]);
}

function quarterEndIso_(term) {
  const key = quarterKey_(term);
  return (key && QUARTER_END_DATES_[key]) || null;
}

function quarterEndDate_(term) {
  const iso = quarterEndIso_(term);
  if (!iso) return null;
  const p = iso.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2], 20, 0, 0));
}

/**
 * Complete Master Spreadsheet schema for all 22 tabs.
 */
const SHEET_SCHEMAS_ = {
  Settings: ['Setting_Key', 'Value', 'Description'],
  Cycles: [
    'Cycle_ID', 'Status', 'Quarter_AU', 'Quarter_WI', 'Quarter_SP',
    'Contract_Start_AU', 'Contract_Start_WI', 'Contract_Start_SP',
    'Faculty_Review_Open', 'Faculty_Review_Due',
    'App_Open_Date', 'App_Due_Date', 'Offers_Target_Date',
    'Published_Version', 'Published_At', 'Published_Doc_URL', 'Published_PDF_URL',
    'Eval_Launch_AU', 'Eval_Launch_WI', 'Eval_Launch_SP'
  ],
  Courses: [
    'Course_Code', 'Subfield', 'Title', 'Quarters_Offered', 'Summer_Only',
    'Job_Description', 'Raw_Course_Eligibility', 'Other_Criteria',
    'Lead_Instructors', 'Active', 'Cycle_ID', 'Updated_At', 'Updated_By'
  ],
  Criteria_Catalog: [
    'Criterion_ID', 'Subfield', 'Sort_Order', 'Alt_Group_ID', 'Alt_Order',
    'Prompt_Text', 'Rendered_Label', 'Active', 'Updated_At', 'Updated_By',
    'Match_Rule_JSON'
  ],
  Course_Criteria_Map: [
    'Criterion_ID', 'Course_Code', 'Strength'
  ],
  Faculty_Change_Requests: [
    'Request_ID', 'Cycle_ID', 'Submitted_At', 'Instructor_Email', 'Instructor_Name',
    'Request_Type', 'Course_Code', 'Subfield', 'Proposed_Title', 'Proposed_Quarters',
    'Proposed_Job_Description', 'Proposed_Eligibility', 'Proposed_Other_Criteria',
    'Change_Rationale', 'Review_Status', 'Reviewed_By', 'Reviewed_At', 'GPC_Notes'
  ],
  Cycle_Snapshots: [
    'Snapshot_ID', 'Cycle_ID', 'Version_Label', 'Published_At', 'Published_By',
    'Course_Count', 'Criteria_Count', 'Snapshot_JSON', 'Export_Doc_ID', 'Export_PDF_ID'
  ],
  ASE_Versions: [
    'Version_ID', 'Cycle_ID', 'Timestamp', 'Actor_Email', 'Entity_Type',
    'Entity_ID', 'Change_Type', 'Change_Note', 'Diff_Summary',
    'Before_JSON', 'After_JSON'
  ],
  Student_TA_History: [
    'History_ID', 'Student_Email', 'Student_Name', 'Program', 'Subfield',
    'Quarter', 'Course_Code', 'Sections', 'Section_Types',
    'Time_Schedule_Raw_Name', 'CEC_Rank', 'Match_Confidence', 'Source', 'Verified'
  ],
  Incoming_Students: [
    'Incoming_ID', 'Cycle_ID', 'Email_Or_Pending_ID', 'First_Name', 'Last_Name',
    'Preferred_First', 'Program', 'Subfield', 'Entry_Quarter', 'NetID_Status',
    'Funded_AU', 'Funded_WI', 'Funded_SP', 'Notes',
    'Merged_To_GradReview_At', 'Updated_At', 'Updated_By', 'MyGrad_ID'
  ],
  Student_Funding_Ledger: [
    'Ledger_ID', 'Student_Email', 'Student_Name', 'Cycle_ID',
    'Funded_AU', 'Funded_WI', 'Funded_SP', 'Funding_Type', 'Total_Years_In_Letter',
    'Source_Type', 'Archive_File_ID', 'Original_Legacy_File_ID', 'Parsed_Excerpt',
    'Verification_Status', 'Exception_Note', 'Verified_By', 'Verified_At'
  ],
  Student_Transcript_Prefill: [
    'Student_Email', 'Criterion_ID', 'Prefill_Mode', 'Evidence_Text', 'Synced_At', 'MyGrad_ID'
  ],
  Applications: [
    'Application_ID', 'Cycle_ID', 'Status', 'Submitted_At', 'Updated_At',
    'Student_Email', 'First_Name', 'Last_Name', 'Program', 'Subfield',
    'Seniority', 'Academic_Alert', 'Teaching_UW_Status',
    'Avail_AU', 'Avail_WI', 'Avail_SP',
    'Self_Funded_AU', 'Self_Funded_WI', 'Self_Funded_SP',
    'Funding_Letter_File_ID', 'Funding_Letter_Parsed_Quarters', 'Funding_Letter_Snippet',
    'Funding_Verification_Status', 'Verified_Funded_AU', 'Verified_Funded_WI', 'Verified_Funded_SP',
    'Funding_Exception_Note',
    'Prior_TA_Count', 'Prior_TA_Courses_JSON', 'Additional_Details',
    'OEA_File_IDs', 'OEA_Mean_ACM', 'OEA_Evals_JSON', 'CV_File_ID', 'Transcript_File_ID'
  ],
  Application_Eligibility: [
    'Application_ID', 'Cycle_ID', 'Student_Email', 'Criterion_ID',
    'Subfield', 'Rendered_Label'
  ],
  Ranked_Applicants: [
    'Cycle_ID', 'Quarter', 'Course', 'TAs_Needed', 'Rank', 'Appointment_Status',
    'Assignment_Type', 'Applicant_Name', 'Email', 'Program',
    'Credential_Strength', 'Guaranteed_Funding', 'C_Rank_Group',
    'Seniority', 'TA_Quarters_History', 'Readiness_D1', 'ACM_Score_D2',
    'CV_Status_D3', 'Transcript_Status_D4', 'Eligibility_Reasons'
  ],
  Allocation_Summary: [
    'Section', 'Metric', 'Value', 'Details'
  ],
  Assignments: [
    'Assignment_ID', 'Cycle_ID', 'Quarter', 'Course_Code', 'Slot_Index',
    'Meeting_Schedule', 'Instructor_Name', 'Instructor_Email',
    'TA_Name', 'TA_Email', 'TA_Program',
    'Guaranteed_Funding_Quarter', 'Credential_Strength', 'Assignment_Source',
    'Contract_Start_Date', 'Assignment_Status', 'Offer_Token',
    'Timesheet_File_ID', 'Timesheet_URL',
    'Job_Desc_Status', 'Job_Desc_Token', 'Job_Desc_PDF_URL',
    'Eval_ID', 'Eval_Status', 'Eval_Timesheet_Uploaded', 'Eval_PDF_URL',
    'Last_Email_Type', 'Last_Email_Sent_At', 'GPC_Notes', 'Updated_At', 'Updated_By', 'Is_First_TA'
  ],
  Offers_History: [
    'Offer_ID', 'Assignment_ID', 'Cycle_ID', 'Quarter', 'Course_Code',
    'Student_Email', 'Student_Name', 'Instructor_Email',
    'Offer_Type', 'Offered_At', 'Offered_By',
    'Response_Status', 'Responded_At', 'Student_Note', 'GPC_Notes', 'Decline_Reason'
  ],
  Annual_Offers: [
    'Annual_Offer_ID', 'Cycle_ID', 'Student_Email', 'Student_Name',
    'Offered_Quarters', 'Guaranteed_Funding_Quarters', 'Offer_Status',
    'Offer_Token', 'Sent_At', 'Sent_By', 'Responded_At',
    'Decline_Reason', 'Student_Note', 'GPC_Notes', 'Updated_At', 'Is_First_TA'
  ],
  Job_Descriptions: [
    'Job_Desc_ID', 'Assignment_ID', 'Cycle_ID', 'Quarter', 'Course_Code',
    'Instructor_Email', 'TA_Email', 'Status', 'Token',
    'Duties_JSON', 'Weekly_Hours', 'Meeting_Cadence',
    'Expectations_Text', 'Feedback_Plan_Text',
    'Instructor_Signed_At', 'TA_Signed_At', 'TA_Notes',
    'PDF_File_ID', 'PDF_URL'
  ],
  TA_Evaluations_SafeMode: [
    'Evaluation_ID', 'Cycle_ID', 'Source_Assignment_ID', 'Course_Code', 'Term',
    'Prof_Name', 'Prof_Email', 'TA_Name', 'TA_Email', 'Status',
    'Created_Date', 'Completed_Date', 'Last_Action_Date', 'Reminder_Count',
    'Secure_Token', 'Token_Expiry', 'Data_Payload',
    'Final_PDF_Link', 'Final_PDF_File_ID', 'Job_Desc_PDF_URL', 'Timesheet_URL', 'Payload_Version'
  ],
  Audit_Log: [
    'Timestamp', 'Actor_Email', 'Action', 'Entity_Type', 'Entity_ID', 'Old_Value', 'New_Value', 'Details'
  ],
  Mid_Quarter_CheckIns: [
    'CheckIn_ID', 'Assignment_ID', 'Cycle_ID', 'Quarter', 'Course_Code',
    'TA_Email', 'TA_Name', 'Instructor_Name', 'Status', 'Token',
    'Invited_At', 'Submitted_At', 'Going_Well', 'Could_Be_Improved',
    'Timesheet_File_ID', 'Timesheet_URL', 'Timesheet_Source',
    'GPC_Reviewed_By', 'GPC_Reviewed_At', 'GPC_Notes', 'Wants_GPC_CheckIn'
  ],
  Academic_Progress_Actions: [
    'Action_ID', 'Student_Email', 'Student_Name', 'Stage', 'Status_State',
    'Effective_Date', 'Resolution_Deadline', 'Quarter', 'Policy_Basis',
    'Conditions_For_Resolution', 'Email_Subject', 'Email_To', 'Email_CC',
    'Email_Sender', 'Email_Full_Text', 'Email_Sent_At', 'Grad_School_Notified_At',
    'Decision_Rationale', 'Recorded_By', 'Recorded_At', 'Resolution_Note', 'Resolved_At'
  ],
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
  Assignment_Decision_Log: [
    'Decision_ID', 'Cycle_ID', 'Quarter', 'Course_Code', 'Student_Email',
    'Student_Name', 'Action_Type', 'Previous_State', 'New_State', 'Slot_Index',
    'Reason_Note', 'Actor_Email', 'Recorded_At', 'Version_Number'
  ],
  Email_Log: [
    'Timestamp', 'Template_Code', 'To_Email', 'CC_Email', 'Subject',
    'Cycle_ID', 'Entity_ID', 'Status', 'Error_Message'
  ]
};

var SS_CACHE_ = null;
var SETTINGS_CACHE_ = null;
var HEADERS_SYNCED_ = {};

function getMasterSpreadsheet_() {
  if (SS_CACHE_) return SS_CACHE_;
  if (CONFIG.MASTER_SPREADSHEET_ID) {
    SS_CACHE_ = SpreadsheetApp.openById(CONFIG.MASTER_SPREADSHEET_ID);
  } else {
    SS_CACHE_ = SpreadsheetApp.getActiveSpreadsheet();
  }
  if (!SS_CACHE_) {
    throw new Error('Master spreadsheet not found. Bind this script to the spreadsheet or set MASTER_SPREADSHEET_ID.');
  }
  return SS_CACHE_;
}

function getTab_(tabName) {
  // Wave AQ9: whoever asks for a tab's sheet may write to it, so a copy kept for a page load is dropped.
  if (UW_LOAD_READS_) delete UW_LOAD_READS_.kept[tabName];
  if (tabName === CONFIG.TABS.SETTINGS) invalidateSettingsCache_();
  else if (tabName === CONFIG.TABS.CYCLES) invalidateCyclesCache_();
  const ss = getMasterSpreadsheet_();
  let sh = ss.getSheetByName(tabName);
  const headers = SHEET_SCHEMAS_[tabName];
  if (!sh) {
    sh = ss.insertSheet(tabName);
    if (headers) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#FDECC8');
      sh.setFrozenRows(1);
    }
    HEADERS_SYNCED_[tabName] = true;
    if (typeof uwInvalidateSheetTitlesCache_ === 'function') {
      try { uwInvalidateSheetTitlesCache_(ss.getId()); } catch (_) {}
    }
  } else if (headers && !HEADERS_SYNCED_[tabName]) {
    const lastCol = sh.getLastColumn();
    if (lastCol < 1) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#FDECC8');
      sh.setFrozenRows(1);
    } else {
      const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); });
      const missing = headers.filter(function (h) { return existing.indexOf(h) === -1; });
      if (missing.length) {
        sh.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#FDECC8');
      }
    }
    HEADERS_SYNCED_[tabName] = true;
  }
  return sh;
}

const UW_TA_SETTINGS_CACHE_KEY_ = 'UW_TA_SETTINGS_V1';
const UW_TA_CYCLES_CACHE_KEY_ = 'UW_TA_CYCLES_V1';
const UW_TA_SMALL_TAB_TTL_SEC_ = 1800;

function uwScriptCacheSafe_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      return CacheService.getScriptCache();
    }
  } catch (_) {}
  return null;
}

function uwCacheRemoveSafe_(key) {
  const cache = uwScriptCacheSafe_();
  if (!cache || !key) return;
  try {
    if (typeof cache.remove === 'function') cache.remove(key);
    else if (typeof cache.put === 'function') cache.put(key, '', 1);
  } catch (_) {}
}

function invalidateSettingsCache_() {
  SETTINGS_CACHE_ = null;
  if (UW_LOAD_READS_) delete UW_LOAD_READS_.kept[CONFIG.TABS.SETTINGS];
  uwCacheRemoveSafe_(UW_TA_SETTINGS_CACHE_KEY_);
}

function invalidateCyclesCache_() {
  if (UW_LOAD_READS_) delete UW_LOAD_READS_.kept[CONFIG.TABS.CYCLES];
  uwCacheRemoveSafe_(UW_TA_CYCLES_CACHE_KEY_);
}

function upsertSetting_(key, value, description) {
  const sh = getTab_(CONFIG.TABS.SETTINGS);
  const k = String(key || '').trim();
  if (!k) return;
  const v = value !== undefined && value !== null ? String(value).trim() : '';
  const lastRow = sh.getLastRow();
  let matched = false;
  if (lastRow > 1) {
    const rows = sh.getRange(2, 1, lastRow - 1, 3).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === k) {
        sh.getRange(i + 2, 2).setValue(v);
        if (description !== undefined && !String(rows[i][2] || '').trim()) {
          sh.getRange(i + 2, 3).setValue(String(description));
        }
        matched = true;
      }
    }
  }
  if (!matched) {
    sh.appendRow([k, v, description !== undefined ? String(description) : '']);
  }
  invalidateSettingsCache_();
  if (typeof uwBumpDataVersion_ === 'function') uwBumpDataVersion_();
}

function getSettings_() {
  if (SETTINGS_CACHE_) return SETTINGS_CACHE_;
  const out = Object.assign({}, CONFIG);
  const cache = uwScriptCacheSafe_();
  if (cache) {
    try {
      const rawCached = cache.get(UW_TA_SETTINGS_CACHE_KEY_);
      if (rawCached) {
        const parsed = JSON.parse(rawCached);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.keys(parsed).forEach(function (k) {
            if (out[k] !== undefined) out[k] = parsed[k];
          });
          SETTINGS_CACHE_ = out;
          return out;
        }
      }
    } catch (_) {}
  }
  const overrides = {};
  let readOk = false;
  try {
    const preloadedSettings = UW_LOAD_READS_ && UW_LOAD_READS_.kept ? UW_LOAD_READS_.kept[CONFIG.TABS.SETTINGS] : null;
    if (Array.isArray(preloadedSettings)) {
      preloadedSettings.forEach(function (row) {
        const k = String((row && (row.Setting_Key || row.Key)) || '').trim();
        const v = String((row && row.Value) !== undefined && (row && row.Value) !== null ? row.Value : '').trim();
        if (k && v !== '' && out[k] !== undefined) {
          const val = k === 'ADMIN_EMAILS' ? v.split(',').map(function (e) { return e.trim().toLowerCase(); }).filter(Boolean) : v;
          out[k] = val;
          overrides[k] = val;
        }
      });
      readOk = true;
    } else {
      const sh = getMasterSpreadsheet_().getSheetByName(CONFIG.TABS.SETTINGS);
      if (sh && sh.getLastRow() > 1) {
        const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
        rows.forEach(function (r) {
          const k = String(r[0] || '').trim();
          const v = String(r[1] || '').trim();
          if (k && v !== '' && out[k] !== undefined) {
            const val = k === 'ADMIN_EMAILS' ? v.split(',').map(function (e) { return e.trim().toLowerCase(); }).filter(Boolean) : v;
            out[k] = val;
            overrides[k] = val;
          }
        });
      }
      readOk = true;
    }
  } catch (e) {
    // Fall back to CONFIG defaults
  }
  if (readOk && cache) {
    try {
      const serialized = JSON.stringify(overrides);
      if (serialized.length < 95000) cache.put(UW_TA_SETTINGS_CACHE_KEY_, serialized, UW_TA_SMALL_TAB_TTL_SEC_);
    } catch (_) {}
  }
  SETTINGS_CACHE_ = out;
  return out;
}

function getAppUrl_() {
  const s = getSettings_();
  return String(s.APP_URL || CONFIG.APP_URL || '').replace(/\/+$/, '');
}

function getActiveUserEmail_() {
  return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
}

function parseUwEmailList_(raw) {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(/[,;\r\n]+/);
  const seen = {};
  const out = [];
  arr.forEach(function (item) {
    const em = String(item || '').trim().toLowerCase();
    if (!em || seen[em]) return;
    seen[em] = true;
    out.push(em);
  });
  return out;
}

function primaryAdvisorEmail_(settingsOverride) {
  const settings = settingsOverride || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  const list = parseUwEmailList_((settings && settings.ADVISOR_EMAIL) || (typeof CONFIG !== 'undefined' && CONFIG.ADVISOR_EMAIL) || '');
  return list.length ? list[0] : '';
}

function isAdminEmail_(email, settingsOverride) {
  const settings = settingsOverride || getSettings_();
  const em = String(email || '').trim().toLowerCase();
  if (!em) return false;
  const gpcList = parseUwEmailList_(settings.GPC_EMAIL);
  if (gpcList.indexOf(em) !== -1) return true;
  const advList = parseUwEmailList_(settings.ADVISOR_EMAIL);
  if (advList.indexOf(em) !== -1) return true;
  const admins = parseUwEmailList_(settings.ADMIN_EMAILS);
  return admins.indexOf(em) !== -1;
}

/**
 * Pure helper (Wave AA5/AA6 + AM5): returns true ONLY when email matches the
 * Graduate Program Advisor (any email in ADVISOR_EMAIL, supporting both role alias
 * such as agp-advisor@uw.edu and the GPA's personal UW NetID) or GPC_EMAIL.
 * General ADMIN_EMAILS remain excluded from GPA advising logs.
 */
function isGpaOrGpcEmail_(email, settingsOverride) {
  const settings = settingsOverride || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  const em = String(email || '').trim().toLowerCase();
  if (!em) return false;
  const gpcList = parseUwEmailList_((settings && settings.GPC_EMAIL) || CONFIG.GPC_EMAIL);
  if (gpcList.indexOf(em) !== -1) return true;
  const advList = parseUwEmailList_((settings && settings.ADVISOR_EMAIL) || CONFIG.ADVISOR_EMAIL);
  return advList.indexOf(em) !== -1;
}

/**
 * Pure helper (Wave AP7): returns true ONLY when email is a Graduate Program
 * Coordinator (any email in GPC_EMAIL). The Graduate Program Advisor and
 * general ADMIN_EMAILS are excluded.
 */
function isGpcEmail_(email, settingsOverride) {
  const settings = settingsOverride || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  const em = String(email || '').trim().toLowerCase();
  if (!em) return false;
  const gpcList = parseUwEmailList_((settings && settings.GPC_EMAIL) || CONFIG.GPC_EMAIL);
  return gpcList.indexOf(em) !== -1;
}

/**
 * Pure helper (Wave AP8): who may read what a TA wrote in a Mid-Quarter Check-In.
 * TAs are told: "Only the Graduate Program Coordinator and the Graduate Program
 * Advisor see your responses." General ADMIN_EMAILS are therefore excluded.
 */
function canReadMidQuarterResponses_(email, settingsOverride) {
  return Boolean(isGpaOrGpcEmail_(email, settingsOverride));
}

/**
 * Pure helper (Wave AP8): copies of Mid_Quarter_CheckIns rows with the TA's answers,
 * and the reviewer's notes about them, blanked out. Status, dates and timesheet
 * links are kept so other administrators can still track completion.
 */
function withholdMidQuarterResponseText_(checkInRows) {
  return (checkInRows || []).map(function (row) {
    const out = Object.assign({}, row, {
      Going_Well: '',
      Could_Be_Improved: '',
      GPC_Notes: ''
    });
    if (row && Object.prototype.hasOwnProperty.call(row, 'Wants_GPC_CheckIn')) {
      out.Wants_GPC_CheckIn = '';
    }
    return out;
  });
}

/**
 * Pure helper (Wave AA4): evaluate append-only Academic_Progress_Actions rows
 * per student in chronological order. ALERT, FINAL_ALERT, and DROP block TA
 * eligibility (`blocksTaEligibility: true`); NOTIFICATION and RESOLVED leave
 * the student TA-eligible (`blocksTaEligibility: false`).
 */
function getActivePolicy37BlockingAlerts_(actionsRows) {
  const stageLabels = {
    NOTIFICATION: 'Academic Notification',
    ALERT: 'Academic Alert',
    FINAL_ALERT: 'Final Academic Alert',
    DROP: 'Academic Drop',
    RESOLVED: 'Return to Satisfactory Progress'
  };
  const byEmail = {};
  (actionsRows || []).forEach(function (r, idx) {
    if (!r || typeof r !== 'object') return;
    const em = String(r.Student_Email || r.studentEmail || '').trim().toLowerCase();
    if (!em) return;
    if (!byEmail[em]) byEmail[em] = [];
    byEmail[em].push({ row: r, idx: idx });
  });

  const out = {};
  Object.keys(byEmail).forEach(function (em) {
    const list = byEmail[em].sort(function (a, b) {
      const ka = String(a.row.Recorded_At || a.row.Effective_Date || '').trim();
      const kb = String(b.row.Recorded_At || b.row.Effective_Date || '').trim();
      const cmp = ka.localeCompare(kb);
      return cmp !== 0 ? cmp : (a.idx - b.idx);
    });
    const latest = list[list.length - 1].row;
    const rawStage = String(latest.Stage || '').trim().toUpperCase();
    const rawState = String(latest.Status_State || '').trim().toUpperCase();
    const isResolved = rawStage === 'RESOLVED' || rawState === 'RESOLVED';
    const stage = isResolved ? 'RESOLVED' : rawStage;
    const blocksTaEligibility = !isResolved && (stage === 'ALERT' || stage === 'FINAL_ALERT' || stage === 'DROP');
    out[em] = {
      stage: stage,
      stageLabel: stageLabels[stage] || stage || '',
      effectiveDate: String(latest.Effective_Date || '').trim(),
      resolutionDeadline: String(latest.Resolution_Deadline || '').trim(),
      quarter: String(latest.Quarter || '').trim(),
      actionId: String(latest.Action_ID || '').trim(),
      blocksTaEligibility: blocksTaEligibility
    };
  });
  return out;
}

function assertAdmin_() {
  const email = getActiveUserEmail_();
  if (!isAdminEmail_(email)) {
    throw new Error('Access denied: this action requires GPC or Graduate Student Administrator permissions.');
  }
  return email;
}

/**
 * Wave AW Part 1 (SEC-01): Strict GPC-only authorization gate for sensitive
 * role-configuration, Safe Mode, and live-cycle promotion operations.
 */
function assertGpc_(settingsOverride) {
  const email = getActiveUserEmail_();
  const s = settingsOverride || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  if (!isGpcEmail_(email, s)) {
    const gpcEmail = String((s && s.GPC_EMAIL) || CONFIG.GPC_EMAIL || 'GPC_EMAIL').trim();
    throw new Error('Access denied: only the Graduate Program Coordinator (' + gpcEmail + ') may perform this action.');
  }
  return email;
}

/**
 * Wave AW Part 1 (SEC-04): Strict URL allowlist helper preventing javascript:/data: XSS.
 * Returns normalized URL if valid, or '' if disallowed.
 */
function safeHref_(url, opts) {
  const s = String(url == null ? '' : url).trim();
  if (!s || /[\u0000-\u001f\u007f\s"'<>]/.test(s)) return '';
  const o = opts || {};
  if (o.googleDocsOnly) {
    return /^https:\/\/(docs|drive)\.google\.com\/[^\s"'<>]+$/i.test(s) ? s : '';
  }
  if (o.allowMailto && /^mailto:[^\s"'<>]+$/i.test(s)) return s;
  if (o.allowHttp && /^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : '';
}

function assertUwUser_() {
  const email = getActiveUserEmail_();
  if (!email || !/@uw\.edu$/i.test(email)) {
    throw new Error('Please sign in with your @uw.edu Google account to access this page.');
  }
  return email;
}

/* ---- Load timing (Wave AQ9) ----
   A data function that wants to know where its time goes calls uwTimingStart_() first. From then on
   every tab read in the same request is timed, and uwTimingMark_(label) records the time since the
   previous mark. uwTimingReport_() returns the numbers, which the page shows to staff on request. */
var UW_TIMING_ = null;

function uwTimingStart_() {
  const now = Date.now();
  UW_TIMING_ = { startedAt: now, lastMarkAt: now, marks: [], reads: [], opens: [] };
}

function uwTimingMark_(label) {
  if (!UW_TIMING_) return;
  const now = Date.now();
  UW_TIMING_.marks.push({ label: label, ms: now - UW_TIMING_.lastMarkAt });
  UW_TIMING_.lastMarkAt = now;
}

function uwTimingReport_() {
  if (!UW_TIMING_) return null;
  return {
    totalMs: Date.now() - UW_TIMING_.startedAt,
    marks: UW_TIMING_.marks,
    reads: UW_TIMING_.reads,
    opens: UW_TIMING_.opens
  };
}

/* ---- Reads while a page loads (Wave AQ9) ----
   Launch and Workbench each read about twenty tabs to draw themselves, and the live timings showed
   that the cost is the number of calls to the spreadsheet, not the size of the tabs. While one of
   those two data functions is running (between uwLoadReadsStart_ and uwLoadReadsStop_):
     - a tab is read with one call for its whole data range, and its headers are checked from the
       first row of that read, instead of separate calls for the header row, the size and the data;
     - Settings and Cycles, which a load asks for several times, are read once and then handed out
       as copies. A copy is dropped as soon as anything asks for that tab's sheet (see getTab_), so
       a write is always followed by a fresh read;
     - another spreadsheet that is opened twice is opened once.
   Outside a page load nothing changes: every other caller of readTabObjects_ reads as before. */
var UW_LOAD_READS_ = null;
var UW_LOAD_READS_DEPTH_ = 0;

function uwLoadReadsStart_() {
  if (UW_LOAD_READS_DEPTH_ <= 0 || !UW_LOAD_READS_) {
    UW_LOAD_READS_ = { kept: {}, spreadsheets: {}, externalTabs: {}, externalRaw: {}, sheetTitles: {}, sheetIds: {} };
    UW_LOAD_READS_DEPTH_ = 0;
  }
  UW_LOAD_READS_DEPTH_++;
}

function uwGetExternalRawTabCache_(spreadsheetId, tabName) {
  if (!UW_LOAD_READS_ || !UW_LOAD_READS_.externalRaw) return null;
  const key = uwExternalTabCacheKey_(spreadsheetId, tabName);
  const hit = UW_LOAD_READS_.externalRaw[key];
  return Array.isArray(hit) ? hit : null;
}

function uwGetExternalSheetId_(spreadsheetId, tabName) {
  const id = String(spreadsheetId || '').trim();
  const tab = String(tabName || '').trim();
  if (!id || !tab) return null;
  if (UW_LOAD_READS_ && UW_LOAD_READS_.sheetIds && UW_LOAD_READS_.sheetIds[id] &&
      Object.prototype.hasOwnProperty.call(UW_LOAD_READS_.sheetIds[id], tab)) {
    return UW_LOAD_READS_.sheetIds[id][tab];
  }
  uwGetSheetTitlesForBatch_(id);
  if (UW_LOAD_READS_ && UW_LOAD_READS_.sheetIds && UW_LOAD_READS_.sheetIds[id] &&
      Object.prototype.hasOwnProperty.call(UW_LOAD_READS_.sheetIds[id], tab)) {
    return UW_LOAD_READS_.sheetIds[id][tab];
  }
  return null;
}

const UW_TA_SHEET_TITLES_PREFIX_ = 'UW_TA_SHEET_TITLES_V2_';
const UW_TA_SHEET_TITLES_TTL_SEC_ = 3600;

function uwQuoteA1Tab_(tabName) {
  return "'" + String(tabName || '').replace(/'/g, "''") + "'";
}

function uwFormatA1Range_(tabName, colRange) {
  const base = uwQuoteA1Tab_(tabName);
  const col = String(colRange || '').trim();
  return col ? (base + '!' + col) : base;
}

function uwInvalidateSheetTitlesCache_(ssId) {
  const id = String(ssId || '').trim();
  if (!id) return;
  if (UW_LOAD_READS_ && UW_LOAD_READS_.sheetTitles) delete UW_LOAD_READS_.sheetTitles[id];
  if (UW_LOAD_READS_ && UW_LOAD_READS_.sheetIds) delete UW_LOAD_READS_.sheetIds[id];
  uwCacheRemoveSafe_(UW_TA_SHEET_TITLES_PREFIX_ + id);
}

function uwGetSheetTitlesForBatch_(ssId) {
  const id = String(ssId || '').trim();
  if (!id) return null;
  if (UW_LOAD_READS_ && UW_LOAD_READS_.sheetTitles && Array.isArray(UW_LOAD_READS_.sheetTitles[id])) {
    return UW_LOAD_READS_.sheetTitles[id];
  }
  const cacheKey = UW_TA_SHEET_TITLES_PREFIX_ + id;
  const cache = uwScriptCacheSafe_();
  if (cache) {
    try {
      const raw = cache.get(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.titles) && parsed.titles.length) {
          if (UW_LOAD_READS_) {
            if (UW_LOAD_READS_.sheetTitles) UW_LOAD_READS_.sheetTitles[id] = parsed.titles;
            if (UW_LOAD_READS_.sheetIds && parsed.byTitle) UW_LOAD_READS_.sheetIds[id] = parsed.byTitle;
          }
          return parsed.titles;
        }
      }
    } catch (_) {}
  }
  if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets || typeof Sheets.Spreadsheets.get !== 'function') {
    return null;
  }
  try {
    const meta = Sheets.Spreadsheets.get(id, { fields: 'sheets.properties(sheetId,title)' });
    const titles = [];
    const byTitle = {};
    (meta && Array.isArray(meta.sheets) ? meta.sheets : []).forEach(function (s) {
      if (s && s.properties && s.properties.title) {
        const t = String(s.properties.title);
        titles.push(t);
        if (s.properties.sheetId !== undefined) byTitle[t] = s.properties.sheetId;
      }
    });
    if (titles.length) {
      if (UW_LOAD_READS_) {
        if (UW_LOAD_READS_.sheetTitles) UW_LOAD_READS_.sheetTitles[id] = titles;
        if (UW_LOAD_READS_.sheetIds) UW_LOAD_READS_.sheetIds[id] = byTitle;
      }
      if (cache) {
        try {
          const ser = JSON.stringify({ titles: titles, byTitle: byTitle });
          if (ser.length < 95000) cache.put(cacheKey, ser, UW_TA_SHEET_TITLES_TTL_SEC_);
        } catch (_) {}
      }
    }
    return titles;
  } catch (_) {
    return null;
  }
}

/**
 * Wave AX Part 2: Batch-preload multiple tabs from Master (ssId omitted) or an external
 * spreadsheet using Sheets API v4 `batchGet` in ONE HTTP call.
 *
 * - Intersects against cached sheet titles so optional/uncreated tabs never trigger HTTP 400.
 * - Uses UNFORMATTED_VALUE + FORMATTED_STRING and normalizes short trailing rows to '' via tabDataToObjects_.
 * - Validates Master tabs against SHEET_SCHEMAS_ so any tab missing a schema column transparently
 *   falls back to getTab_() to append the new header.
 * - Guards with `typeof Sheets !== 'undefined'` so Node.js tests and fallback paths stay green.
 */
function uwLoadReadsPreload_(ssId, tabSpecs, opts) {
  if (!UW_LOAD_READS_ || !Array.isArray(tabSpecs) || !tabSpecs.length) {
    return { ok: false, loaded: [], reason: 'not_active_or_empty' };
  }
  if (typeof Sheets === 'undefined' || !Sheets || !Sheets.Spreadsheets || !Sheets.Spreadsheets.Values ||
      typeof Sheets.Spreadsheets.Values.batchGet !== 'function') {
    return { ok: false, loaded: [], reason: 'no_sheets_api' };
  }
  const o = opts || {};
  const masterId = String(CONFIG.MASTER_SPREADSHEET_ID || (SS_CACHE_ && typeof SS_CACHE_.getId === 'function' ? SS_CACHE_.getId() : '') || '').trim();
  const targetSsId = String(ssId || masterId || '').trim();
  if (!targetSsId) return { ok: false, loaded: [], reason: 'no_spreadsheet_id' };
  const isMaster = !ssId || (masterId && targetSsId === masterId);

  const cyclesTabName = (CONFIG && CONFIG.TABS && CONFIG.TABS.CYCLES) || 'Cycles';
  const cache = uwScriptCacheSafe_();

  const seenTabs = {};
  const specs = [];
  tabSpecs.forEach(function (item) {
    const tab = (item && typeof item === 'object') ? String(item.tab || '').trim() : String(item || '').trim();
    const colRange = (item && typeof item === 'object' && item.range) ? String(item.range).trim() : '';
    if (!tab || seenTabs[tab]) return;
    seenTabs[tab] = true;
    if (isMaster) {
      if (UW_LOAD_READS_.kept[tab]) return;
      if (tab === cyclesTabName && cache) {
        try {
          const rawCyc = cache.get(UW_TA_CYCLES_CACHE_KEY_);
          if (rawCyc) {
            const parsedCyc = JSON.parse(rawCyc);
            if (Array.isArray(parsedCyc)) {
              UW_LOAD_READS_.kept[tab] = parsedCyc;
              return;
            }
          }
        } catch (_) {}
      }
    } else {
      if (UW_LOAD_READS_.externalTabs && UW_LOAD_READS_.externalTabs[uwExternalTabCacheKey_(targetSsId, tab)]) return;
    }
    specs.push({ tab: tab, range: colRange });
  });
  if (!specs.length) return { ok: true, loaded: [], skippedAll: true };

  const existingTitles = uwGetSheetTitlesForBatch_(targetSsId);
  let presentSpecs = specs;
  const missingTabs = [];
  if (Array.isArray(existingTitles)) {
    const titleSet = {};
    existingTitles.forEach(function (t) { titleSet[t] = true; });
    presentSpecs = [];
    specs.forEach(function (sp) {
      if (titleSet[sp.tab]) presentSpecs.push(sp);
      else missingTabs.push(sp.tab);
    });
    if (!isMaster) {
      missingTabs.forEach(function (mt) {
        uwSetExternalTabCache_(targetSsId, mt, []);
      });
    }
  }
  if (!presentSpecs.length) return { ok: true, loaded: [], missing: missingTabs };

  const a1Ranges = presentSpecs.map(function (sp) { return uwFormatA1Range_(sp.tab, sp.range); });
  const startedAt = Date.now();
  let resp;
  try {
    resp = Sheets.Spreadsheets.Values.batchGet(targetSsId, {
      ranges: a1Ranges,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING'
    });
  } catch (err) {
    uwInvalidateSheetTitlesCache_(targetSsId);
    return { ok: false, loaded: [], error: err && err.message ? err.message : String(err) };
  }

  const valueRanges = (resp && Array.isArray(resp.valueRanges)) ? resp.valueRanges : [];
  const loaded = [];
  let totalRows = 0;

  for (let i = 0; i < presentSpecs.length; i++) {
    const sp = presentSpecs[i];
    const vr = valueRanges[i] || {};
    const values = Array.isArray(vr.values) ? vr.values : [];
    if (!values.length) {
      if (!isMaster) {
        uwSetExternalTabCache_(targetSsId, sp.tab, []);
        if (UW_LOAD_READS_.externalRaw) UW_LOAD_READS_.externalRaw[uwExternalTabCacheKey_(targetSsId, sp.tab)] = [];
        loaded.push(sp.tab);
      }
      continue;
    }
    const headers = values[0].map(function (h) { return String(h || '').trim(); });
    if (isMaster) {
      const expectedHeaders = SHEET_SCHEMAS_[sp.tab] || [];
      const hasEveryColumn = expectedHeaders.every(function (h) { return headers.indexOf(h) !== -1; });
      if (!hasEveryColumn) continue;
      HEADERS_SYNCED_[sp.tab] = true;
      const rows = values.length < 2 ? [] : tabDataToObjects_(values);
      UW_LOAD_READS_.kept[sp.tab] = rows;
      totalRows += rows.length;
      loaded.push(sp.tab);
      if (sp.tab === cyclesTabName && cache) {
        try {
          const ser = JSON.stringify(rows);
          if (ser.length < 95000) cache.put(UW_TA_CYCLES_CACHE_KEY_, ser, UW_TA_SMALL_TAB_TTL_SEC_);
        } catch (_) {}
      }
    } else {
      const rows = values.length < 2 ? [] : tabDataToObjects_(values);
      uwSetExternalTabCache_(targetSsId, sp.tab, rows);
      if (UW_LOAD_READS_.externalRaw) UW_LOAD_READS_.externalRaw[uwExternalTabCacheKey_(targetSsId, sp.tab)] = values;
      totalRows += rows.length;
      loaded.push(sp.tab);
    }
  }

  if (UW_TIMING_) {
    const label = String(o.label || (isMaster ? 'Master batchGet' : 'External batchGet'));
    UW_TIMING_.reads.push({
      tab: label + ' (' + presentSpecs.length + ' tabs)',
      ms: Date.now() - startedAt,
      rows: totalRows,
      reused: false,
      batched: true
    });
  }

  return { ok: true, loaded: loaded, missing: missingTabs, ms: Date.now() - startedAt };
}

function uwLoadReadsStop_() {
  if (UW_LOAD_READS_DEPTH_ > 0) UW_LOAD_READS_DEPTH_--;
  if (UW_LOAD_READS_DEPTH_ <= 0) {
    UW_LOAD_READS_DEPTH_ = 0;
    UW_LOAD_READS_ = null;
  }
}

function uwExternalTabCacheKey_(spreadsheetId, tabName) {
  return String(spreadsheetId || '').trim() + '::' + String(tabName || '').trim();
}

function uwGetExternalTabCache_(spreadsheetId, tabName) {
  if (!UW_LOAD_READS_ || !UW_LOAD_READS_.externalTabs) return null;
  const key = uwExternalTabCacheKey_(spreadsheetId, tabName);
  const hit = UW_LOAD_READS_.externalTabs[key];
  return Array.isArray(hit) ? copyTabRows_(hit) : null;
}

function uwSetExternalTabCache_(spreadsheetId, tabName, rows) {
  if (!UW_LOAD_READS_ || !UW_LOAD_READS_.externalTabs || !Array.isArray(rows)) return;
  const key = uwExternalTabCacheKey_(spreadsheetId, tabName);
  UW_LOAD_READS_.externalTabs[key] = copyTabRows_(rows);
}

function uwClearExternalTabCache_(spreadsheetId, tabName) {
  if (!UW_LOAD_READS_ || !UW_LOAD_READS_.externalTabs) return;
  if (tabName !== undefined && tabName !== null) {
    delete UW_LOAD_READS_.externalTabs[uwExternalTabCacheKey_(spreadsheetId, tabName)];
    return;
  }
  const prefix = String(spreadsheetId || '').trim() + '::';
  Object.keys(UW_LOAD_READS_.externalTabs).forEach(function (k) {
    if (k.indexOf(prefix) === 0) delete UW_LOAD_READS_.externalTabs[k];
  });
}

/** The tabs a page load may read once and reuse: the two small configuration tabs. */
function uwLoadKeptTabs_() {
  return [CONFIG.TABS.SETTINGS, CONFIG.TABS.CYCLES];
}

/** A separate copy of each row, so one reader cannot change what the next reader gets. */
function copyTabRows_(rows) {
  return rows.map(function (row) {
    return Object.assign({}, row);
  });
}

function readTabObjects_(tabName) {
  const startedAt = Date.now();
  const keptRows = UW_LOAD_READS_ ? UW_LOAD_READS_.kept[tabName] : null;
  if (keptRows) {
    const copied = copyTabRows_(keptRows);
    if (UW_TIMING_) UW_TIMING_.reads.push({ tab: tabName, ms: Date.now() - startedAt, rows: copied.length, reused: true });
    return copied;
  }
  const cyclesTabName = (typeof CONFIG !== 'undefined' && CONFIG && CONFIG.TABS && CONFIG.TABS.CYCLES) || 'Cycles';
  const cache = (tabName === cyclesTabName && typeof uwScriptCacheSafe_ === 'function') ? uwScriptCacheSafe_() : null;
  if (cache) {
    try {
      const rawCycles = cache.get(UW_TA_CYCLES_CACHE_KEY_);
      if (rawCycles) {
        const parsedCycles = JSON.parse(rawCycles);
        if (Array.isArray(parsedCycles)) {
          if (UW_LOAD_READS_) UW_LOAD_READS_.kept[tabName] = parsedCycles;
          const out = copyTabRows_(parsedCycles);
          if (UW_TIMING_) UW_TIMING_.reads.push({ tab: tabName, ms: Date.now() - startedAt, rows: out.length, reused: true });
          return out;
        }
      }
    } catch (_) {}
  }
  const rows = UW_LOAD_READS_ ? readTabObjectsForLoad_(tabName) : readTabObjectsUntimed_(tabName);
  if (cache) {
    try {
      const serialized = JSON.stringify(rows);
      if (serialized.length < 95000) cache.put(UW_TA_CYCLES_CACHE_KEY_, serialized, UW_TA_SMALL_TAB_TTL_SEC_);
    } catch (_) {}
  }
  if (UW_TIMING_) UW_TIMING_.reads.push({ tab: tabName, ms: Date.now() - startedAt, rows: rows.length, reused: false });
  return rows;
}

/** One tab for a page load: the quick read when it is possible, the ordinary read when it is not. */
function readTabObjectsForLoad_(tabName) {
  let rows = null;
  try {
    rows = readTabObjectsQuick_(tabName);
  } catch (err) {
    rows = null;
  }
  if (rows === null) rows = readTabObjectsUntimed_(tabName);
  if (UW_LOAD_READS_ && uwLoadKeptTabs_().indexOf(tabName) !== -1) {
    UW_LOAD_READS_.kept[tabName] = rows;
    return copyTabRows_(rows);
  }
  return rows;
}

/**
 * Reads a tab with one call for its whole data range. Returns null when the ordinary reader has to
 * do the work instead: the tab does not exist yet, a column the schema expects is missing (the
 * ordinary reader adds it), or the sheet cannot give its data range.
 */
function readTabObjectsQuick_(tabName) {
  const sheet = getMasterSpreadsheet_().getSheetByName(tabName);
  if (!sheet || typeof sheet.getDataRange !== 'function') return null;
  const data = sheet.getDataRange().getValues();
  if (!data || !data.length) return null;
  const headers = data[0].map(function (h) { return String(h || '').trim(); });
  const expectedHeaders = SHEET_SCHEMAS_[tabName] || [];
  const hasEveryColumn = expectedHeaders.every(function (h) { return headers.indexOf(h) !== -1; });
  if (!hasEveryColumn) return null;
  HEADERS_SYNCED_[tabName] = true;
  if (data.length < 2) return [];
  return tabDataToObjects_(data);
}

/**
 * Opens another spreadsheet (Graduate Review, TA Evaluations, the course forecast). During a page
 * load the same spreadsheet is opened once and reused, and each opening is timed for the readout.
 */
function uwOpenSpreadsheet_(spreadsheetId, label) {
  const id = String(spreadsheetId || '');
  if (UW_LOAD_READS_ && UW_LOAD_READS_.spreadsheets[id]) {
    if (UW_TIMING_) UW_TIMING_.opens.push({ label: label || 'Spreadsheet', ms: 0, reused: true });
    return UW_LOAD_READS_.spreadsheets[id];
  }
  const startedAt = Date.now();
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  if (UW_TIMING_) UW_TIMING_.opens.push({ label: label || 'Spreadsheet', ms: Date.now() - startedAt, reused: false });
  if (UW_LOAD_READS_ && spreadsheet) UW_LOAD_READS_.spreadsheets[id] = spreadsheet;
  return spreadsheet;
}

function readTabObjectsUntimed_(tabName) {
  const sh = getTab_(tabName);
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  const data = sh.getRange(1, 1, lastRow, lastCol).getValues();
  return tabDataToObjects_(data);
}

/** Turns a tab's cells (header row first) into one object per row that has a value. */
function tabDataToObjects_(data) {
  const headers = data[0].map(function (h) { return String(h || '').trim(); });
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const line = Array.isArray(data[i]) ? data[i] : [];
    const obj = { _rowNumber: i + 1 };
    let hasValue = false;
    headers.forEach(function (h, c) {
      if (!h) return;
      const rawCell = c < line.length ? line[c] : '';
      const cell = (rawCell === undefined || rawCell === null) ? '' : rawCell;
      obj[h] = cell instanceof Date ? cell.toISOString() : cell;
      if (cell !== '') hasValue = true;
    });
    if (hasValue) rows.push(obj);
  }
  return rows;
}

/**
 * Wave AW Part 3 (SEC-18): Neutralizes spreadsheet formula injection by prefixing a single quote
 * to any string starting with optional whitespace/tab/CR followed by =, +, -, or @.
 * Numbers, booleans, Dates, and plain strings are returned unchanged.
 */
function sanitizeSheetCell_(v) {
  if (typeof v !== 'string') return v;
  if (/^[\s\t\r]*[=+\-@]/.test(v)) return "'" + v;
  return v;
}

/**
 * Wave AW Part 3: Explicitly locks a newly created Drive file to PRIVATE/NONE
 * instead of relying solely on parent folder ACL inheritance.
 */
function uwSetDriveFilePrivate_(file) {
  try {
    if (file && typeof file.setSharing === 'function' && typeof DriveApp !== 'undefined' && DriveApp.Access && DriveApp.Permission) {
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    }
  } catch (_) {}
}

/**
 * Wave AW Part 3: Clears a temporary FERPA Google Doc's text before trashing/removing it
 * so sensitive text does not linger in deployer Drive Trash for 30 days.
 */
function uwScrubAndTrashTempDoc_(docId) {
  if (!docId) return;
  try {
    if (typeof DocumentApp !== 'undefined' && typeof DocumentApp.openById === 'function') {
      const d = DocumentApp.openById(docId);
      d.getBody().clear();
      d.saveAndClose();
    }
  } catch (_) {}
  try {
    if (typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.remove === 'function') {
      Drive.Files.remove(docId);
      return;
    }
  } catch (_) {}
  try {
    if (typeof DriveApp !== 'undefined' && typeof DriveApp.getFileById === 'function') {
      DriveApp.getFileById(docId).setTrashed(true);
    }
  } catch (_) {}
}

function appendTabObject_(tabName, obj) {
  const sh = getTab_(tabName);
  let headers = SHEET_SCHEMAS_[tabName] || [];
  try {
    const lastCol = typeof sh.getLastColumn === 'function' ? sh.getLastColumn() : 0;
    if (lastCol >= 1 && typeof sh.getRange === 'function') {
      const liveHeaders = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
        return String(h || '').trim();
      });
      if (liveHeaders.some(function (h) { return Boolean(h); })) {
        headers = liveHeaders;
      }
    }
  } catch (_) {
    headers = SHEET_SCHEMAS_[tabName] || [];
  }
  const row = headers.map(function (h) {
    const raw = (h && obj[h] !== undefined && obj[h] !== null) ? obj[h] : '';
    return sanitizeSheetCell_(raw);
  });
  sh.appendRow(row);
  if (tabName === CONFIG.TABS.SETTINGS) invalidateSettingsCache_();
  else if (tabName === CONFIG.TABS.CYCLES) invalidateCyclesCache_();
  if (typeof uwBumpDataVersion_ === 'function') uwBumpDataVersion_();
  return sh.getLastRow();
}

function logAudit_(action, entityType, entityId, oldVal, newVal, details) {
  appendTabObject_(CONFIG.TABS.AUDIT_LOG, {
    Timestamp: new Date().toISOString(),
    Actor_Email: getActiveUserEmail_() || 'system',
    Action: action,
    Entity_Type: entityType || '',
    Entity_ID: entityId || '',
    Old_Value: oldVal !== undefined ? String(oldVal) : '',
    New_Value: newVal !== undefined ? String(newVal) : '',
    Details: details ? JSON.stringify(details) : ''
  });
}

function writeCellByHeader_(sheet, rowNum, colName, value) {
  if (!sheet || !rowNum || !colName) return false;
  const target = String(colName).trim();
  if (!target) return false;
  const lastCol = typeof sheet.getLastColumn === 'function' ? sheet.getLastColumn() : 0;
  if (lastCol < 1 || typeof sheet.getRange !== 'function') return false;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  const colIdx = headers.indexOf(target);
  if (colIdx === -1) return false;
  sheet.getRange(rowNum, colIdx + 1).setValue(sanitizeSheetCell_(value));
  if (typeof uwBumpDataVersion_ === 'function') uwBumpDataVersion_();
  return true;
}

/* ---- Write-through DATA_VERSION & Gzipped CacheService Snapshots (Wave AX Part 3) ---- */
const UW_TA_DATA_VER_KEY_ = 'UW_TA_DATA_VER_V1';
const UW_TA_SNAPSHOT_TTL_SEC_ = 300; // 5 minutes (keeps external read-only sheets fresh; Refresh bypasses)
const UW_TA_SNAPSHOT_CHUNK_CHARS_ = 88000; // safely below GAS CacheService 100 KB per-key limit
var UW_TA_DATA_VER_MEM_ = null;

function uwScriptPropsSafe_() {
  try {
    if (typeof PropertiesService !== 'undefined' && PropertiesService && typeof PropertiesService.getScriptProperties === 'function') {
      return PropertiesService.getScriptProperties();
    }
  } catch (_) {}
  return null;
}

function uwGetDataVersion_() {
  if (UW_TA_DATA_VER_MEM_) return UW_TA_DATA_VER_MEM_;
  const cache = uwScriptCacheSafe_();
  if (cache) {
    try {
      const c = cache.get(UW_TA_DATA_VER_KEY_);
      if (c && /^\d+$/.test(String(c))) {
        UW_TA_DATA_VER_MEM_ = String(c);
        return UW_TA_DATA_VER_MEM_;
      }
    } catch (_) {}
  }
  const props = uwScriptPropsSafe_();
  let ver = '1';
  if (props) {
    try {
      const p = props.getProperty(UW_TA_DATA_VER_KEY_);
      if (p && /^\d+$/.test(String(p))) ver = String(p);
    } catch (_) {}
  }
  UW_TA_DATA_VER_MEM_ = ver;
  if (cache) {
    try { cache.put(UW_TA_DATA_VER_KEY_, ver, 21600); } catch (_) {}
  }
  return ver;
}

function uwBumpDataVersion_() {
  const cur = parseInt(uwGetDataVersion_(), 10) || 1;
  const next = String(cur + 1);
  UW_TA_DATA_VER_MEM_ = next;
  const props = uwScriptPropsSafe_();
  if (props) {
    try { props.setProperty(UW_TA_DATA_VER_KEY_, next); } catch (_) {}
  }
  const cache = uwScriptCacheSafe_();
  if (cache) {
    try { cache.put(UW_TA_DATA_VER_KEY_, next, 21600); } catch (_) {}
  }
  return next;
}

function uwViewerCacheTier_(email, settings) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  if (typeof isGpcEmail_ === 'function' && isGpcEmail_(email, s)) return 'gpc';
  if (typeof isGpaOrGpcEmail_ === 'function' && isGpaOrGpcEmail_(email, s)) return 'gpa';
  return 'admin';
}

function uwViewSnapshotKey_(viewName, cycleId, tier, versionOverride) {
  const ver = versionOverride || uwGetDataVersion_();
  const cleanView = String(viewName || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const cleanCycle = String(cycleId || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanTier = String(tier || 'admin').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return 'uw_v' + ver + '_' + cleanView + '_' + cleanCycle + '_' + cleanTier;
}

function uwPutCompressedSnapshot_(cacheKey, obj, ttlSec) {
  const cache = uwScriptCacheSafe_();
  if (!cache || !cacheKey || obj === undefined) return false;
  const ttl = Number(ttlSec) > 0 ? Number(ttlSec) : UW_TA_SNAPSHOT_TTL_SEC_;
  try {
    const json = JSON.stringify(obj);
    let payload = json;
    let gzipped = false;
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.gzip === 'function' &&
        typeof Utilities.newBlob === 'function' && typeof Utilities.base64Encode === 'function') {
      const gzBytes = Utilities.gzip(Utilities.newBlob(json, 'application/json')).getBytes();
      payload = Utilities.base64Encode(gzBytes);
      gzipped = true;
    }
    const chunks = [];
    for (let i = 0; i < payload.length; i += UW_TA_SNAPSHOT_CHUNK_CHARS_) {
      chunks.push(payload.slice(i, i + UW_TA_SNAPSHOT_CHUNK_CHARS_));
    }
    if (!chunks.length || chunks.length > 15) return false;
    const entries = {};
    entries[cacheKey] = JSON.stringify({ c: chunks.length, g: gzipped ? 1 : 0, ts: Date.now() });
    for (let i = 0; i < chunks.length; i++) {
      entries[cacheKey + '_' + i] = chunks[i];
    }
    if (typeof cache.putAll === 'function') {
      cache.putAll(entries, ttl);
    } else {
      Object.keys(entries).forEach(function (k) { cache.put(k, entries[k], ttl); });
    }
    return true;
  } catch (_) {
    return false;
  }
}

function uwGetCompressedSnapshot_(cacheKey) {
  const cache = uwScriptCacheSafe_();
  if (!cache || !cacheKey) return null;
  try {
    const rawMeta = cache.get(cacheKey);
    if (!rawMeta) return null;
    const meta = JSON.parse(rawMeta);
    const count = Number(meta && meta.c);
    if (!count || count < 1 || count > 15) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(cacheKey + '_' + i);
    let parts = [];
    if (count === 1) {
      const single = cache.get(keys[0]);
      if (single === null || single === undefined) return null;
      parts = [single];
    } else if (typeof cache.getAll === 'function') {
      const all = cache.getAll(keys) || {};
      for (let i = 0; i < count; i++) {
        if (all[keys[i]] === undefined || all[keys[i]] === null) return null;
        parts.push(all[keys[i]]);
      }
    } else {
      for (let i = 0; i < count; i++) {
        const chunk = cache.get(keys[i]);
        if (chunk === null || chunk === undefined) return null;
        parts.push(chunk);
      }
    }
    const joined = parts.join('');
    let jsonStr = joined;
    if (meta.g) {
      if (typeof Utilities === 'undefined' || !Utilities || typeof Utilities.ungzip !== 'function' ||
          typeof Utilities.base64Decode !== 'function' || typeof Utilities.newBlob !== 'function') {
        return null;
      }
      const bytes = Utilities.base64Decode(joined);
      jsonStr = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString('UTF-8');
    }
    return JSON.parse(jsonStr);
  } catch (_) {
    return null;
  }
}

function uwGetViewSnapshot_(viewName, cycleId, viewerEmail, settings) {
  const startedAt = Date.now();
  const tier = uwViewerCacheTier_(viewerEmail, settings);
  const ver = uwGetDataVersion_();
  const key = uwViewSnapshotKey_(viewName, cycleId, tier, ver);
  const snap = uwGetCompressedSnapshot_(key);
  if (!snap || typeof snap !== 'object') return null;
  const elapsed = Date.now() - startedAt;
  snap.viewerEmail = String(viewerEmail || snap.viewerEmail || '').trim().toLowerCase();
  snap.fromCache = true;
  snap.cacheVersion = ver;
  snap.loadTiming = {
    totalMs: elapsed,
    marks: [{ label: 'CacheService snapshot hit (v' + ver + ', ' + tier + ')', ms: elapsed }],
    reads: [],
    opens: [],
    cacheHit: true
  };
  return snap;
}

function uwPutViewSnapshot_(viewName, cycleId, viewerEmail, settings, payload, ttlSec) {
  if (!payload || typeof payload !== 'object') return false;
  const tier = uwViewerCacheTier_(viewerEmail, settings);
  const key = uwViewSnapshotKey_(viewName, cycleId, tier);
  const copy = Object.assign({}, payload);
  delete copy.loadTiming;
  delete copy.fromCache;
  return uwPutCompressedSnapshot_(key, copy, ttlSec);
}

/**
 * Pure helper (Wave AX Part 3): returns true Monday–Friday between 07:00 and 18:59 America/Los_Angeles.
 */
function uwIsPacificBusinessHours_(nowDate) {
  const d = (nowDate && typeof nowDate.getTime === 'function' && !isNaN(nowDate.getTime())) ? nowDate : new Date();
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
    const dow = Utilities.formatDate(d, 'America/Los_Angeles', 'u'); // 1=Mon..7=Sun
    const hr = parseInt(Utilities.formatDate(d, 'America/Los_Angeles', 'H'), 10);
    return Number(dow) >= 1 && Number(dow) <= 5 && hr >= 7 && hr < 19;
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', weekday: 'short', hour: '2-digit', hour12: false
  }).formatToParts(d);
  let wd = '';
  let hr = -1;
  parts.forEach(function (p) {
    if (p.type === 'weekday') wd = p.value;
    if (p.type === 'hour') hr = parseInt(p.value, 10);
  });
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(wd) !== -1 && hr >= 7 && hr < 19;
}

function isSafeModeActive_(settings, cycleOrId) {
  const s = settings || (typeof getSettings_ === 'function' ? getSettings_() : CONFIG);
  if (String((s && s.SAFE_MODE_EMAIL_ONLY) || '').toUpperCase().trim() === 'TRUE') {
    return true;
  }
  let cycleObj = null;
  let cycleIdStr = '';
  if (cycleOrId && typeof cycleOrId === 'object') {
    cycleObj = cycleOrId;
    cycleIdStr = String(cycleOrId.Cycle_ID || '').trim();
  } else if (typeof cycleOrId === 'string' && cycleOrId.trim()) {
    cycleIdStr = cycleOrId.trim();
  } else {
    cycleIdStr = String((s && s.ACTIVE_CYCLE_ID) || CONFIG.ACTIVE_CYCLE_ID || '').trim();
  }
  if (!cycleObj && cycleIdStr && typeof readTabObjects_ === 'function' && typeof SpreadsheetApp !== 'undefined') {
    try {
      const cycs = readTabObjects_(CONFIG.TABS.CYCLES);
      cycleObj = cycs.find(function (c) { return String(c.Cycle_ID || '').trim() === cycleIdStr; }) || null;
    } catch (e) {}
  }
  if (cycleObj && String(cycleObj.Status || '').toUpperCase().trim() === 'DRY_RUN') {
    return true;
  }
  if (/-DRYRUN$/i.test(cycleIdStr)) {
    return true;
  }
  return false;
}

/**
 * Pure helper (Wave Y2): resolve a requested cycle ID against the Cycles tab,
 * automatically redirecting a stale promoted `-DRYRUN` cycle ID (no longer in
 * `allCycles`) to its live `YYYY-YY` counterpart when present in `allCycles`
 * or equal to `activeCycleId`.
 */
function resolveExistingOrPromotedCycleId_(requestedCycleId, allCycles, activeCycleId) {
  const req = String(requestedCycleId || '').trim();
  const act = String(activeCycleId || '').trim();
  const rows = Array.isArray(allCycles) ? allCycles : [];
  if (!req) {
    return { cycleId: act, promotedFromCycleId: '' };
  }
  const reqLower = req.toLowerCase();
  const exactHit = rows.find(function (r) {
    return r && String(r.Cycle_ID || '').trim().toLowerCase() === reqLower;
  });
  if (exactHit) {
    return { cycleId: String(exactHit.Cycle_ID).trim(), promotedFromCycleId: '' };
  }
  if (/-DRYRUN$/i.test(req)) {
    const liveCandidate = req.replace(/-DRYRUN$/i, '');
    const liveLower = liveCandidate.toLowerCase();
    const liveHit = rows.find(function (r) {
      return r && String(r.Cycle_ID || '').trim().toLowerCase() === liveLower;
    });
    if (liveHit) {
      return { cycleId: String(liveHit.Cycle_ID).trim(), promotedFromCycleId: req };
    }
    if (act && act.toLowerCase() === liveLower) {
      return { cycleId: act, promotedFromCycleId: req };
    }
  }
  return { cycleId: req, promotedFromCycleId: '' };
}

/**
 * Pure helper (Wave Z12): build a normalized quarter-prefix + alphanumeric
 * course-code key (`AU|ANTH203`) so AUT26, AU26, and Autumn 2026 match cleanly.
 */
function courseFillExclusionKey_(courseCode, quarter) {
  const normCourse = String(courseCode || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const rawQ = String(quarter || '').trim().toUpperCase();
  let normQ = '';
  if (typeof normalizeQuarterKey_ === 'function') {
    normQ = String(normalizeQuarterKey_(rawQ) || '').trim().toUpperCase();
  } else if (/^(AUT|AU|FA)/.test(rawQ)) {
    normQ = 'AU';
  } else if (/^(WIN|WI|WT)/.test(rawQ)) {
    normQ = 'WI';
  } else if (/^(SPR|SP)/.test(rawQ)) {
    normQ = 'SP';
  } else if (/^(SUM|SU)/.test(rawQ)) {
    normQ = 'SU';
  } else {
    normQ = rawQ.slice(0, 2);
  }
  return normQ + '|' + normCourse;
}

/**
 * Pure helper (Wave Z12): parse Settings.EXCLUDED_COURSE_FILL_JSON safely,
 * returning `{}` on empty or invalid JSON.
 */
function readExcludedCourseFillMap_(settings) {
  const raw = settings && settings.EXCLUDED_COURSE_FILL_JSON;
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
  } catch (e) {
    return {};
  }
}

/**
 * Pure helper (Wave Z12): filter out forecast rows whose normalized key is
 * listed under Settings.EXCLUDED_COURSE_FILL_JSON[cycleId].
 */
function filterExcludedCourseFill_(forecastRows, cycleId, settings) {
  const rows = Array.isArray(forecastRows) ? forecastRows : [];
  const cid = String(cycleId || '').trim();
  if (!rows.length || !cid) return rows;
  const map = readExcludedCourseFillMap_(settings);
  const cycleExcl = map[cid];
  if (!cycleExcl || typeof cycleExcl !== 'object' || !Object.keys(cycleExcl).length) {
    return rows;
  }
  return rows.filter(function (row) {
    if (!row || typeof row !== 'object') return true;
    const code = row.displayCode || row.course || row.Course_Code || '';
    const qtr = row.quarterLabel || row.quarter || row.quarterKey || row.Quarter || '';
    const key = courseFillExclusionKey_(code, qtr);
    return !Boolean(cycleExcl[key]);
  });
}

const UW_QUARTER_CALENDAR_ = {
  WIN2026: ['2026-01-05', '2026-03-13', '2026-03-20'],
  SPR2026: ['2026-03-30', '2026-06-05', '2026-06-12'],
  SUM2026: ['2026-06-22', '2026-08-21', '2026-08-21'],
  AUT2026: ['2026-09-30', '2026-12-11', '2026-12-18'],
  WIN2027: ['2027-01-04', '2027-03-12', '2027-03-19'],
  SPR2027: ['2027-03-29', '2027-06-04', '2027-06-11'],
  SUM2027: ['2027-06-21', '2027-08-20', '2027-08-20'],
  AUT2027: ['2027-09-29', '2027-12-10', '2027-12-17'],
  WIN2028: ['2028-01-03', '2028-03-10', '2028-03-17'],
  SPR2028: ['2028-03-27', '2028-06-02', '2028-06-09'],
  SUM2028: ['2028-06-20', '2028-08-18', '2028-08-18'],
  AUT2028: ['2028-09-27', '2028-12-08', '2028-12-15'],
  WIN2029: ['2029-01-03', '2029-03-09', '2029-03-16'],
  SPR2029: ['2029-03-26', '2029-06-01', '2029-06-08']
};

const BOOKMARKLET_README_URLS_ = {
  installGuide: 'https://github.com/benmarwick/uw-anthro-web-helpers#how-to-install-a-bookmarklet',
  mygradTableAudit: 'https://github.com/benmarwick/uw-anthro-web-helpers#mygrad-table-audit-bookmarklet',
  timeScheduleSections: 'https://github.com/benmarwick/uw-anthro-web-helpers#time-schedule-sections-bookmarklet'
};

/**
 * Wave AU Part 1: Pure date, Seattle-timezone late check, calendar deadline, and email masking helpers.
 * Zero spreadsheet reads.
 */
function formatIsoDateInSeattle_(val) {
  if (!val) return '';
  if (typeof val === 'string') {
    const raw = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  }
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) {
    const m = String(val || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(d, 'America/Los_Angeles', 'yyyy-MM-dd');
    }
  } catch (e) {}
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const y = (parts.find(function (p) { return p.type === 'year'; }) || {}).value;
    const m = (parts.find(function (p) { return p.type === 'month'; }) || {}).value;
    const day = (parts.find(function (p) { return p.type === 'day'; }) || {}).value;
    if (y && m && day) return y + '-' + m + '-' + day;
  } catch (e) {}
  return d.toISOString().slice(0, 10);
}

function isSubmittedLateInSeattle_(submittedAtIso, dueDateIso) {
  const due = formatIsoDateInSeattle_(dueDateIso);
  const sub = formatIsoDateInSeattle_(submittedAtIso);
  if (!due || !sub) return false;
  return sub > due;
}

function formatShortDateLabel_(isoDate) {
  const iso = formatIsoDateInSeattle_(isoDate);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const parts = iso.split('-');
  const mi = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  return (months[mi] || parts[1]) + ' ' + day + ', ' + parts[0];
}

function addDaysToIsoDate_(isoDate, days) {
  const iso = formatIsoDateInSeattle_(isoDate);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const parts = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + Number(days || 0)));
  if (isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function normalizeCalendarQuarterKey_(quarterCode) {
  const raw = String(quarterCode || '').trim().toUpperCase();
  if (!raw) return '';
  const m4 = raw.match(/^(AUT|WIN|SPR|SUM)(\d{4})$/);
  if (m4) return m4[1] + m4[2];
  const m2 = raw.match(/^(AUT|WIN|SPR|SUM|AU|WI|SP|SU)\s*'?(\d{2,4})$/);
  if (m2) {
    const p = m2[1].slice(0, 2);
    const pref = p === 'AU' ? 'AUT' : (p === 'WI' ? 'WIN' : (p === 'SP' ? 'SPR' : 'SUM'));
    const yr = m2[2].length === 2 ? ('20' + m2[2]) : m2[2];
    return pref + yr;
  }
  const mWord = raw.match(/^(AUTUMN|FALL|WINTER|SPRING|SUMMER)\s+(\d{4})$/);
  if (mWord) {
    const pref = (mWord[1] === 'AUTUMN' || mWord[1] === 'FALL') ? 'AUT' : mWord[1].slice(0, 3);
    return pref + mWord[2];
  }
  return '';
}

function computeOfferDeadlineIso_(sentAtIso, isAnnual, contractStartIso) {
  const baseIso = formatIsoDateInSeattle_(sentAtIso);
  const startIso = formatIsoDateInSeattle_(contractStartIso);
  let targetIso = '';
  if (baseIso) {
    targetIso = addDaysToIsoDate_(baseIso, isAnnual ? 14 : 7);
    if (!isAnnual && startIso && startIso < targetIso) {
      targetIso = startIso;
    }
  } else if (startIso) {
    targetIso = startIso;
  }
  return {
    iso: targetIso,
    label: targetIso ? formatShortDateLabel_(targetIso) : ''
  };
}

function computeJdDeadlineInfo_(quarterCode, contractStartIso) {
  const calKey = normalizeCalendarQuarterKey_(quarterCode);
  const calRow = (calKey && UW_QUARTER_CALENDAR_[calKey]) || null;
  const firstDay = calRow ? String(calRow[0] || '') : '';
  const startIso = formatIsoDateInSeattle_(contractStartIso);
  const effectiveIso = firstDay || startIso;
  let label = 'Before first day of class';
  if (firstDay) {
    label = 'Before first day of class (' + formatShortDateLabel_(firstDay) + ')';
  } else if (startIso) {
    label = 'Before first day of class (contract starts ' + formatShortDateLabel_(startIso) + ')';
  }
  return {
    iso: effectiveIso,
    firstDayOfClass: firstDay,
    contractStartDate: startIso,
    label: label
  };
}

function computeMidQuarterDeadlineIso_(quarterCode) {
  const calKey = normalizeCalendarQuarterKey_(quarterCode);
  const calRow = (calKey && UW_QUARTER_CALENDAR_[calKey]) || null;
  const firstDay = calRow ? String(calRow[0] || '') : '';
  // Week 1 starts on Monday (firstDay); Friday of Week 6 is firstDay + 39 days.
  const iso = firstDay ? addDaysToIsoDate_(firstDay, 39) : '';
  return {
    iso: iso,
    label: iso ? ('End of Week 6 (' + formatShortDateLabel_(iso) + ')') : 'Mid-quarter (Weeks 5–6)'
  };
}

function maskUwEmail_(rawEmail) {
  const str = String(rawEmail || '').trim();
  if (!str) return '';
  return str.split(/[,;\r\n]+/).map(function (part) {
    const clean = String(part || '').trim().toLowerCase();
    if (!clean) return '';
    const at = clean.indexOf('@');
    if (at === -1) return clean.slice(0, 1) + '***';
    const local = clean.slice(0, at);
    const domain = clean.slice(at);
    return local.slice(0, 1) + '***' + domain;
  }).filter(Boolean).join(', ');
}

// Export hooks for Node.js unit testing (ignored in Apps Script V8 runtime)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONFIG,
    DUTY_LIST_,
    DEFAULT_CONTRACT_START_,
    QUARTER_END_DATES_,
    UW_QUARTER_CALENDAR_,
    BOOKMARKLET_README_URLS_,
    quarterKey_,
    quarterEndIso_,
    quarterEndDate_,
    SHEET_SCHEMAS_,
    isAdminEmail_,
    parseUwEmailList_,
    uwTimingStart_,
    uwTimingMark_,
    uwTimingReport_,
    uwLoadReadsStart_,
    uwLoadReadsStop_,
    uwLoadReadsPreload_,
    uwQuoteA1Tab_,
    uwFormatA1Range_,
    uwGetSheetTitlesForBatch_,
    uwInvalidateSheetTitlesCache_,
    uwGetDataVersion_,
    uwBumpDataVersion_,
    uwViewerCacheTier_,
    uwViewSnapshotKey_,
    uwPutCompressedSnapshot_,
    uwGetCompressedSnapshot_,
    uwGetViewSnapshot_,
    uwPutViewSnapshot_,
    uwIsPacificBusinessHours_,
    tabDataToObjects_,
    uwOpenSpreadsheet_,
    readTabObjects_,
    getTab_,
    isGpaOrGpcEmail_,
    isGpcEmail_,
    canReadMidQuarterResponses_,
    withholdMidQuarterResponseText_,
    getActivePolicy37BlockingAlerts_,
    isSafeModeActive_,
    writeCellByHeader_,
    sanitizeSheetCell_,
    uwSetDriveFilePrivate_,
    uwScrubAndTrashTempDoc_,
    resolveExistingOrPromotedCycleId_,
    courseFillExclusionKey_,
    readExcludedCourseFillMap_,
    filterExcludedCourseFill_,
    formatIsoDateInSeattle_,
    isSubmittedLateInSeattle_,
    formatShortDateLabel_,
    addDaysToIsoDate_,
    normalizeCalendarQuarterKey_,
    computeOfferDeadlineIso_,
    computeJdDeadlineInfo_,
    computeMidQuarterDeadlineIso_,
    maskUwEmail_
  };
}
