# TA Allocation and ASE Policy System (UW Anthropology)

A Google Apps Script web app inside UW Google Workspace that unites the UW Department of Anthropology Teaching Assistant (TA) lifecycle: the Academic Student Employee (ASE) Appointment Document with version control, annual faculty course updates, graduate student TA applications with transcript and prior-year pre-fill, multi-year guaranteed funding letter OCR verification, ASE Part I Section C/D ranking and live-analytics manual editing, assignment emails with auto-created private timesheets, automated weekly timesheet reminders, digital 30-item TA Job Description forms, unified per-student offer and feedback tracking, and a linked bridge to the [TA Evaluation System](../ta-evaluation-workflow/README.md).

## Start Here: Control Hub and Quick Links

Three primary hubs run the entire annual and quarterly workflow:

1.  [**GPC Launch Control Center (`?view=launch`)**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch): Set the GPC name and email, schedule cycle dates, refresh the student roster, add newly admitted students, launch MyGrad transcript pre-fill, run legacy funding imports, manage weekly timesheet reminders, and monitor end-to-end workflow progress.
2.  [**GPC Allocation Workbench (`?view=workbench`)**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench): Review guaranteed funding coverage, inspect the Allocation Summary, expand Course Fill Rate rows to view full ranked pools, make manual TA swaps with persistent `GPC_Notes`, and send assignment emails with auto-created private timesheets.
3.  [**Master Spreadsheet (22 Tabs)**](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit): Single source of truth for policy, applications, funding ledger, rankings, assignments, offers, and audit logs. Use the **TA Allocation & ASE** spreadsheet menu for initialization, OCR batches, ranking, dry-run testing, and publishing.

### Single Source of Truth for the ASE Appointment Document (Part I and Part II)

- **Part I (`Departmental Policies and Procedures for Academic Student Employee (ASE) Appointments`):** The single source of truth is the linked Google Doc referenced by `Settings.PART1_DOC_ID` in the Master Spreadsheet and pinned on Launch under **Pinned Master Resources -\> ASE Document Part I**. Editing that Google Doc updates the live `?view=ase-doc` portal right away and flows into the next published official snapshot, so future GPCs update Part I directly in Google Docs without editing code.
- **Part II (`Course-Specific Job Descriptions and Eligibility Criteria`):** The single source of truth is the Master Spreadsheet (`Courses`, `Criteria_Catalog`, and `Course_Criteria_Map` tabs), maintained each cycle through `?view=faculty-update` and `?view=curation`.

### All Portal Views and Connected Resources

| Resource | Link | Who Can Open It |
|----|----|----|
| **GPC Launch Control Center** | [Launch (`?view=launch`)](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) | GPC, Graduate Student Administrator |
| **GPC Allocation Workbench** | [Workbench (`?view=workbench`)](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) | GPC, Graduate Student Administrator |
| **Master Spreadsheet (21 Tabs)** | [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit) | GPC, Graduate Student Administrator |
| Published ASE Document and Version History | [ASE Document (`?view=ase-doc`)](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc) | Any signed-in `@uw.edu` user |
| Faculty Annual Course Update | [Faculty Update (`?view=faculty-update`)](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update) | Faculty (`@uw.edu`) |
| GPC Curation Console | [Curation (`?view=curation`)](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation) | GPC, Graduate Student Administrator |
| Graduate TA Application | [Apply (`?view=apply`)](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply) | Any signed-in `@uw.edu` student |
| Unified Student TA Profile | `?view=student-profile&email=<netid>@uw.edu` (opened from Workbench) | GPC, Graduate Student Administrator |
| TA Offer Confirm or Decline | `?view=offer&token=...` (emailed to assigned TA) | Named TA or GPC |
| Digital TA Job Description (30-Item) | `?view=job-description&token=...` (emailed to instructor and TA) | Assigned Instructor, TA, or GPC |
| Live Round-Trip Self-Test Runner | [Self-Test (`?view=selftest`)](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=selftest) | GPC, Graduate Student Administrator |
| Apps Script Project | [Script Editor](https://script.google.com/d/1t4ZVkuxO3V6HrS3iMQwB0Hv7kugLQPZMIBdnS7i-ICkXDmq8fRL-aC7g/edit) | Script Owner (GPC) |
| Master TA Timesheet Template | [Timesheet Template](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312) | GPC (editable master; app auto-copies per TA) |
| Anthropology Curriculum Forecast (`TA needs`) | [Curriculum Forecast](https://docs.google.com/spreadsheets/d/1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0/edit?gid=1652963397#gid=1652963397) | Live read-only input |
| Linked TA Evaluation System | [TA Evaluation System](../ta-evaluation-workflow/README.md) | Instructors, TAs, GPC, Administrator |
| Linked Graduate Review System (`Students` Roster) | [Graduate Review System](../grad-progress-review-workflow/README.md) | GPC, Administrator |
| Legacy 2026-27 TA Application Sheet | [Legacy Form Responses](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?gid=1270289789#gid=1270289789) | One-time migration and dry-run source |
| Working Together for Student Success Guide | [Department Faculty/TA Guide](https://docs.google.com/document/d/125QsnrvzL8rYAgptmEsJAETYDHPsbe9zmoZEFIfo7dw/edit?tab=t.0#heading=h.m4jl7znax0o8) | Linked in every assignment email |
| UW / UAW Local 4121 Contract | [UW Labor Relations CBA](https://hr.uw.edu/labor/unions/uaw/contract) | Linked in every assignment email and ASE Doc |
| Architecture and Master Plan | [PLAN.md](PLAN.md) | Maintainers |

## Who Does What and Annual Calendar

| Role | Primary Pages | Responsibilities |
|----|----|----|
| **Graduate Program Coordinator (GPC)** | `?view=launch`, `?view=curation`, `?view=workbench`, `?view=student-profile`, Master Spreadsheet | Updates GPC settings and cycle dates; curates faculty course changes and publishes the ASE Document; verifies guaranteed funding letters; runs ranking and edits assignments; sends assignment offers; pushes confirmed quarterly TAs to TA Evaluations. |
| **Graduate Student Administrator (`agp-advisor@uw.edu`)** | `?view=launch`, `?view=workbench`, `?view=student-profile`, Graduate Review `?view=roster` | Refreshes continuing students from MyGrad; adds newly admitted students to `Incoming_Students`; receives automatic copies of signed TA Job Description PDFs; assists with offer tracking and roster checks. |
| **Faculty Instructors** | `?view=faculty-update`, `?view=job-description` | Confirm or propose updates to Part II courses once per year; complete and sign the 30-item TA Job Description form before the first day of class; complete end-of-quarter TA evaluations in the linked TA Evaluation System. |
| **Graduate Students and TAs** | `?view=apply`, `?view=offer`, `?view=job-description` | Submit annual TA applications (reviewing pre-filled TA history, transcript matches, and prior-year eligibility); accept or decline TA offers (giving a structured reason on decline); review and sign TA Job Descriptions; update their private weekly timesheet copy. |

### Lifecycle Overview

1.  **Step 0 (Annual Setup, Winter):** Configure GPC identity, cycle dates, student roster, incoming cohort, optional MyGrad transcript pre-fill, and multi-year funding ledger on `?view=launch`.
2.  **Step 1 (Winter):** Faculty confirm or propose edits to Part II courses on `?view=faculty-update`.
3.  **Step 2 (Winter/Spring):** GPC reviews diffs, checks Curriculum Forecast coverage, merges Part I Doc with Part II, and publishes the ASE Document on `?view=curation`.
4.  **Step 3 (Spring):** Graduate students submit applications on `?view=apply`.
5.  **Step 4 (Spring):** GPC runs Funding and OEA OCR, runs ASE ranking, verifies guaranteed funding coverage, inspects Allocation Summary and expanded ranked pools, and finalizes manual edits on `?view=workbench`.
6.  **Step 5 (Before Each Quarter):** GPC creates private timesheets and sends Initial (`TA-1`) or Change (`TA-2`) assignment emails; TAs confirm or decline on `?view=offer`.
7.  **Step 6 (Start of Each Quarter):** Instructor and TA complete the 30-item Job Description on `?view=job-description` (PDF emailed to `agp-advisor@uw.edu`, instructor, and TA); weekly warm timesheet reminders run automatically until TA evaluations start.
8.  **Step 7 (End of Each Quarter):** GPC pushes confirmed assignments to `TA_Evaluations`, syncs completed evaluations and timesheet status back, and reviews unified per-student history on `?view=student-profile`.

## Annual Cycle Runbook (Steps 0 to 4)

### Step 0: Configure Launch Control Center, Roster, and Pre-Fill Data

Open [**GPC Launch Control Center (`?view=launch`)**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) before each annual cycle:

1.  **Confirm GPC Name and Email:** Update `GPC_NAME` and `GPC_EMAIL` in the top card and click **Save GPC Settings**. All outgoing email headers, signatures, `replyTo` addresses, and GPC admin access update immediately without editing code.
2.  **Set Cycle Dates:** Set `Faculty_Review_Open`, `Faculty_Review_Due`, `App_Open_Date`, `App_Due_Date`, `Contract_Start_AU/WI/SP` (ISO `YYYY-MM-DD`, default Sep 16, Dec 16, Mar 16), and `Eval_Launch_AU/WI/SP` (referencing the linked [UW Academic Calendar](https://www.washington.edu/students/reg/calendar.html) right inside the card). Click **Save Dates** (or **Reset Defaults**).
3.  **Refresh Continuing Students from MyGrad:** Check the roster freshness badge showing active students and last MyGrad sync date from the Graduate Review `Students` tab. Click **Refresh Continuing Students in Graduate Review** to open `?view=roster#studentsData` and run the [MyGrad Table Audit bookmarklet](../readme.md#mygrad-table-audit-bookmarklet).
4.  **Add Newly Admitted Students (`Incoming_Students`):** Because incoming Autumn admits often do not appear on MyGrad's Current Student List during Spring applications, enter them with the **Quick-Add** form or **Paste CSV** panel on `?view=launch`. Include their name, `@uw.edu` email (or a pending placeholder ID if NetID is not active yet), program, subfield, entry quarter, and any guaranteed funding quarters (`Funded_AU/WI/SP`). Keeping incoming students in `Incoming_Students` prevents premature `notInMyGrad` warnings in Graduate Review while ensuring TA Allocation tracks their guaranteed funding obligations.
5.  **Fast 2-Second Sync MyGrad IDs and Optional Transcript Pre-Fill (Zero Grades Stored):** Open the MyGrad accordion on `?view=launch`:
    - Click **Sync MyGrad IDs (2 sec)** and click the **MyGrad Table Audit** bookmarklet (`mode: 'mygrad-ids'`). It reads `Email` and `MyGrad_ID` straight from the MyGrad grid with zero extra HTTP fetches, unlocking direct **MyGrad Student Page** and **MyGrad Transcript** links across Workbench and Student Profile.
    - Optionally click **Pre-Fill Eligibility from MyGrad Transcripts** (`mode: 'ta-eligibility'`) to evaluate deterministic course and grade-threshold rules locally inside MyGrad (for example `ARCHY 535 >= 3.8` and `BIO A 459/559 >= 3.5`) and post back only matched `Criterion_ID` values and non-grade course evidence into `Student_Transcript_Prefill`. Raw numeric grades never leave MyGrad. CSV upload fallbacks are available for both modes.
6.  **Maintain the Multi-Year Funding Ledger (`Student_Funding_Ledger`):** On first migration from the legacy Google Form (`1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw`), run **TA Allocation & ASE -\> Import Legacy Funding Offer Letters (Resumable OCR)** from the Master Spreadsheet menu (or from `?view=launch`). The importer enforces a 4.5-minute budget per run, copies readable letters into `ARCHIVE_FOLDER_ID/Funding_Letters/`, skips already-imported files on resume, and parses multi-year commitments into one row per student per cycle. Review flagged `NEEDS_REVIEW` and `AUTO_PARSED` rows in the Verification Queue and mark confirmed entries `GPC_VERIFIED`.

### Step 1: Faculty Annual Course Update (`?view=faculty-update`)

Send faculty the link to `?view=faculty-update` with the review deadline. Each instructor views their current Part II course entries and chooses one of three actions:

- **Confirm No Changes Needed**: Records a clean confirmation for the cycle.
- **Propose Edit**: Submits revised title, quarters offered, job description, eligibility criteria, or other criteria with a required rationale.
- **Submit New Course**: Proposes a new `ANTH`, `ARCHY`, or `BIO A` course for Part II.

### Step 2: Curate Changes and Publish the ASE Document (`?view=curation`)

Open `?view=curation`:

1.  **Review Pending Requests:** Approve or reject each faculty proposal. Every approved change appends an immutable before/after record to `ASE_Versions` (visible on the History tab of `?view=ase-doc` and exported in Appendix III).
2.  **Map Clean Criteria:** Verify that every active course maps cleanly to `Criteria_Catalog` rows via `Course_Criteria_Map` (`SATISFIES` or `RELEVANT`).
3.  **Check Curriculum Forecast Coverage:** Review the live check against the Anthropology Curriculum Forecast (`TA needs` tab). Confirm that zero non-Summer courses requesting TAs are missing from Part II or missing eligibility criteria.
4.  **Publish Official Snapshot:** Click **Publish Official ASE Document** (or use **TA Allocation & ASE -\> Publish Official ASE Document Snapshot**). The app merges the linked Part I Google Doc with Part II courses and Appendix III Revision Log, archives permanent Google Doc and PDF snapshots in Drive, freezes `Cycle_Snapshots`, and updates `?view=ase-doc`.

### Step 3: Graduate Student TA Applications (`?view=apply`)

Share `?view=apply` with all continuing Anthropology graduate students, incoming admits, and eligible UW graduate students (any signed-in `@uw.edu` account may apply; the ranking engine enforces the ASE Part I in-department priority rule):

- **Step 1 (Profile and Funding):** Pre-fills name, preferred first name, program, and seniority from Graduate Review `Students` (or `Incoming_Students`). If a `GPC_VERIFIED` row exists in `Student_Funding_Ledger` for the active cycle, guaranteed funding quarters pre-fill automatically and Step 4 waives re-uploading the offer letter unless funding changed.
- **Step 2 (Prior TA History):** Pre-fills prior UW Anthropology TA quarters from `Student_TA_History` as editable rows so students can add missing no-section or external TAships.
- **Step 3 (Course Eligibility):** Pre-checks eligible boxes by combining MyGrad transcript matches (`Verified from UW transcript`), `Student_TA_History` (`From Prior TA History`), and the student's prior submitted cycle (`Carried over from <prior cycle>`). Gated criteria (`CRIT-ARCHY-07A` driver's license and `CRIT-BIOA-02` pre-quarter availability) and wording-changed criteria display amber confirmation prompts instead of silent auto-checks. Every checkbox remains editable.
- **Step 4 (Uploads and Review):** Collects funding offer letter (required if newly claiming guaranteed funding with no verified ledger file), optional OEA evaluation PDFs (Section D.2), and Current CV (Section D.3). Students no longer upload an unofficial transcript PDF because UW Anthropology accesses official transcripts directly via MyGrad (linked to `?view=ase-doc&section=D.4`). Students with pre-filled criteria must tick the review confirmation box before submitting.

### Step 4: Funding OCR, Ranking, Allocation Summary, and Manual Edits (`?view=workbench`)

After the application deadline closes:

1.  From the Master Spreadsheet menu **TA Allocation & ASE**, run in order:
    - **1. Parse Uploaded Funding Offer Letters (OCR)**
    - **2. Extract OEA Evaluation ACM Scores (OCR)**
    - **3. Run ASE Ranking & Populate Assignments**
2.  Open [**GPC Allocation Workbench (`?view=workbench`)**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) and check the sticky **Guaranteed Funding Coverage Bar** at the top. It checks submitted applications, `GPC_VERIFIED` `Student_Funding_Ledger` TA rows, and funded `Incoming_Students` rows so any missing funded applicant, unassigned quarter, declined slot, or double-booking appears immediately in red.
3.  Work across the three Workbench tabs (all analytics recompute live after every edit, every course code shows its full title on hover, every SVG chart includes hover tooltips, every ASE policy citation links directly to `?view=ase-doc&section=...`, and all three tables support sorting and filtering):
    - **Assignments:** Edit TA assignments, meeting schedules, instructors, contract start dates, statuses, and auto-growing **GPC Notes**. The **Assigned TA** cell displays the student name, `⭐` guaranteed-funding marker, `Satisfies` or `Relevant To` credential tag, prior TA quarter count, and direct **Student Profile** and **MyGrad Transcript** links. Use **Auto-Fill Instructors & Emails** (resolving `@uw.edu` and `@washington.edu` addresses across 5 UW sources: Graduate Review `Instructors`, `TA_Evaluations`, Graduate Review `Enrollments`, Graduate Review `Students`, and cached UW Anthropology People pages) or **Sync Time Schedule** (paste Time Schedule JSON without overwriting manual edits). Use **Save All Edited Rows** to commit multiple edits in one batch, or select rows and click **Batch Send Emails** to preview and send assignment emails in one action. Course status uses `🟢` (staffed) and `🔴` (needs TA). Declined rows display the student's structured `Decline_Reason` and note.
    - **Course Fill & Ranked Pool:** Inspect fill rates per course and quarter. Click any Course Fill Rate row to expand its full ranked pool (`Rank` with dense tie tags, `Applicant` with `⭐` and Student Profile link, live status showing whether the candidate is assigned elsewhere that quarter, `Credential_Strength` with reasons, ASE C-group/seniority, and D.1 to D.4 links including direct **MyGrad Transcript**). Use **Assign to Slot** right inside the expanded row to assign or swap any candidate (including courses that initially had zero proposed TAs).
    - **Allocation Summary:** Inspect Tufte-style SVG visualizations and summary tables matching legacy `Allocation_Summary` (Applicant Pool by Program, Seniority Pool, Prior-TA Distribution with ASE C.3 threshold, Seniority Placement Summary for Appointed TAs, TA Requests by Prefix and Quarter, Guaranteed Funding Placement Grid, Waitlist Depth, First-Time TA Mentorship Cross-Tab, and D.3 Missing CV tracking).

## Quarterly Cycle Runbook (Steps 5 to 7)

### Step 5: Assignment Emails, Auto-Created Private Timesheets, and Offer Tracking

Before each quarter (Autumn, Winter, Spring):

1.  Verify that the sticky **Guaranteed Funding Coverage Bar** shows zero uncovered funded obligations for the target quarter (or that each exception has a documented `Funding_Exception_Note` such as `Fellowship`, `RA`, or `On Leave`).
2.  Confirm meeting days/times, instructor emails, and contract start dates in `?view=workbench`.
3.  Send **Initial (`TA-1`)** emails (or **Change (`TA-2`)** emails on reassignment). For each assignment, the app automatically:
    - Copies the master [TA Timesheet Template](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312) into `ARCHIVE_FOLDER_ID/TA_Timesheets/<Cycle>/<Quarter>/`.
    - Grants **Edit** access to the TA and **View** access to the instructor (skipped during Safe Mode).
    - Emails the TA (`cc` instructor) with the direct timesheet link, Job Description link, Working Together guide, UAW Local 4121 contract, Denny Hall desk space contact, and a tokenized **Confirm / Decline Assignment** link (`?view=offer&token=...`).
    - Records the send in `Offers_History` and `Email_Log`.
4.  **Offer Responses (`?view=offer`):**
    - Clicking **Accept Assignment** records `ACCEPTED` in `Offers_History` and `Assignments` in one click.
    - Clicking **Decline Assignment** opens a structured decline panel requiring one of five reasons (External Funding, Academic Leave/Fieldwork, Scheduling Conflict, Personal/Health, or Other, with required details for External Funding and Other). The app saves `Decline_Reason` and `Student_Note` to `Offers_History`, reopens the coverage guardrail alert if the student had guaranteed funding, and emails the GPC (prompting a `Funding_Exception_Note` update when external funding covers the quarter).

### Step 6: Start-of-Quarter TA Job Description and Weekly Timesheet Reminders

1.  **Digital 30-Item TA Job Description (`?view=job-description&token=...`):** Before the first day of class, the instructor selects applicable duties from the 30-item checklist (identical to `ta-evaluation-workflow/Config.gs`), enters weekly hours, meeting cadence, expectations, and feedback plan, and submits. The TA reviews, adds optional notes, and co-signs. The app archives the signed PDF in Drive and emails it automatically to `agp-advisor@uw.edu`, the instructor, and the TA.
2.  **Automated Weekly TA Timesheet Reminders:** On `?view=launch` (or via **TA Allocation & ASE -\> Install / Refresh Weekly TA Timesheet Reminders**), enable reminders and choose the weekday and hour (default Friday at 9:00 AM Pacific). Each week, `sendWeeklyTimesheetReminders()` sends a brief warm reminder with the TA's personal `Timesheet_URL` to every active TA whose quarter has started and whose row in `TA_Evaluations` has not moved past `NOT_STARTED` (stopping automatically once evaluations launch or the quarter ends, with a 6-day duplicate guard in `Email_Log`). Use **Preview Recipients** on `?view=launch` or the spreadsheet menu to inspect who would receive reminders without sending email.

### Step 7: End-of-Quarter Handoff to TA Evaluation System and Unified Student Profile

1.  **Push Confirmed Assignments to TA Evaluations:** At the end of the quarter, run `pushQuarterToTaEvaluations` (from `?view=workbench` or `?view=launch`) to append active quarterly rows into `TA_Evaluations` (`1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc`), skipping any rows already pushed.
2.  **Sync Evaluations and Timesheets Back:** Run **TA Allocation & ASE -\> Sync TA Evaluation Status & Timesheets Back** to pull `Eval_ID`, `Eval_Status`, `Eval_Timesheet_Uploaded`, and `Eval_PDF_URL` onto `Assignments`.
3.  **Inspect Unified Per-Student Profile (`?view=student-profile`):** Click any student name in `?view=workbench` to view their comprehensive GPC-only record on one screen: direct links to their **MyGrad Student Page** and **MyGrad Transcript** (via `MyGrad_ID`), CV/Funding Letter/OEA PDF links, degree milestone track (entry, UW Anthropology MA, committee, candidacy, ANTH 800 credits), multi-year guaranteed funding vs TA teaching timeline with compact per-quarter links (`📄` Evaluation PDF, `🕒` Timesheet, `📋` Job Description PDF), ASE Section C.3 prior-TA and OEA ACM gauges (linked directly to `?view=ase-doc&section=...`), collapsible qualified Part II courses (`Satisfies` vs `Relevant To`), multi-year funding ledger, chronological offers ledger (including `Decline_Reason` and notes), TA Evaluation System feedback and signed PDFs, non-confidential Graduate Review annual reviews and quarterly instructor course reviews (never reading the `Confidential` tab), and 10-year prior UW Anthropology TA history.

## Pre-Live Dry Run and Safe-Mode Testing

Before going live with real students and instructors, you can test the entire workflow using real historical data from the 2026-27 legacy Google Form (`1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw`) inside an isolated dry-run cycle (`2026-27-DRYRUN`):

### Four-Layer Safe-Mode Lock

Whenever `Settings.SAFE_MODE_EMAIL_ONLY` is `TRUE`, OR the active cycle has `Status = 'DRY_RUN'`, OR `Cycle_ID` ends in `-DRYRUN`, the app enforces four automatic locks:

1.  **Global Email Redirect (`EmailRenderer.gs`):** Every outgoing email from assignment mailers, job descriptions, and weekly timesheet reminders is redirected strictly to `Settings.GPC_EMAIL`, `cc` is stripped completely, and `[DRY-RUN: would send to <origTo> cc:<origCc>]` is prepended to the subject and body. No student or instructor can ever receive an accidental email.
2.  **Drive Sharing Lock (`AssignmentMailer.gs`):** Private timesheet copies skip `addEditor(TA_Email)` and `addViewer(Instructor_Email)` so Google Drive does not email sharing notifications to real users.
3.  **TA Evaluation Push Block (`EvaluationBridge.gs`):** `pushQuarterToTaEvaluations()` throws a hard error and refuses to write dry-run rows to the live `TA_Evaluations` sheet.
4.  **Visible UI Warning Banner:** Both `?view=launch` and `?view=workbench` display a sticky **DRY-RUN SAFE MODE ACTIVE** banner while safe mode is engaged.

### Running and Cleaning Up a Dry Run

1.  Open the Master Spreadsheet and choose **TA Allocation & ASE -\> Dry-Run: Import Legacy 2026-27 Form into 2026-27-DRYRUN (Safe Mode)**.
    - Locks `SAFE_MODE_EMAIL_ONLY = 'TRUE'`.
    - Creates `Cycles` row `2026-27-DRYRUN` (`Status = 'DRY_RUN'`).
    - Imports deduplicated `Form Responses 1` rows into `Applications` and `Application_Eligibility`, merges `Student_TA_History` by UW email, runs `runAllocationAlgorithm_()`, and populates `Ranked_Applicants` and `Assignments`.
2.  Open `?view=workbench` and `?view=launch` to inspect Allocation Summary charts, expanded ranked pools, manual slot swaps, and safe-mode assignment emails (all arriving strictly in the GPC inbox).
3.  To verify synthetic end-to-end flows independently, open [**Self-Test (`?view=selftest`)**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=selftest) or run **TA Allocation & ASE -\> Run Live Round-Trip Tests**.
4.  When dry-run testing is complete, choose **TA Allocation & ASE -\> Dry-Run: Clean Up 2026-27-DRYRUN Cycle & Exit Safe Mode**. This deletes only `2026-27-DRYRUN` rows across operational tabs, restores `ACTIVE_CYCLE_ID` to `2027-28`, and sets `SAFE_MODE_EMAIL_ONLY` to `FALSE` without touching live cycles or `Student_TA_History`.

## Troubleshooting and Common Scenarios

- **New GPC Takes Over:** Open `?view=launch`, update `GPC_NAME` and `GPC_EMAIL`, and click **Save GPC Settings**. Add the new GPC email to `ADMIN_EMAILS` in `Settings` (or rely on automatic `GPC_EMAIL` authorization). No code edit or redeployment is needed for email headers, signatures, or access.
- **Funded Student Declines Due to External Fellowship or RA:** The decline email alerts the GPC with the student's `Decline_Reason` and details. Open `?view=workbench` (or the Verification Queue on `?view=launch`), record the fellowship/RA in `Funding_Exception_Note` (or mark the quarter `EXEMPT` in `Student_Funding_Ledger`), and use the expanded **Course Fill & Ranked Pool** row to assign the next eligible candidate to the reopened slot.
- **Funded Student Still Unplaced After Ranking:** Click the red item in the sticky **Guaranteed Funding Coverage Bar** on `?view=workbench`. Review the student's eligible courses (including `Relevant To` or accommodation options per ASE Part I General Provisions), assign them to a slot, and document the rationale in `GPC_Notes`.
- **Incoming Admitted Student Lacks an Active `@uw.edu` Account in Spring:** Add the student to `Incoming_Students` on `?view=launch` with a pending identifier and their guaranteed funding quarters (`Funded_AU/WI/SP = YES`). The Guaranteed Funding Coverage Bar will track their obligation explicitly (`INCOMING_NOT_APPLIED`) until they activate `@uw.edu` or you assign their slot in the Workbench.
- **Legacy Funding OCR Hits Apps Script Time Limit or Fails on a Scanned PDF:** The importer stops cleanly at 4.5 minutes and reports how many students remain. Run **Import Legacy Funding Offer Letters (Resumable OCR)** again; already-imported file IDs are skipped automatically. Any unreadable or encrypted PDF is logged as `NEEDS_REVIEW` with a clickable Drive link so the GPC can inspect it and click **Verify**.
- **MyGrad Bookmarklet Prompts for Origin Approval:** The bookmarklet maintains an explicit browser allowlist (`uw-approved-app-origins`, preserving `uw-review-app-origin` for Graduate Review). Confirm the exact Apps Script origin once per department app; never approve an unrecognized origin.

## Maintainer and Deployment Guide

### Master Spreadsheet Schema (21 Tabs)

Defined in [`app/Config.gs`](app/Config.gs) (`SHEET_SCHEMAS_`) and auto-migrated by `getTab_()` and `initializeAllSheets()`:

| Group | Tabs |
|----|----|
| **Configuration and Policy** | `Settings`, `Cycles`, `Courses`, `Criteria_Catalog` (incl. `Match_Rule_JSON`), `Course_Criteria_Map`, `Faculty_Change_Requests`, `Cycle_Snapshots`, `ASE_Versions` |
| **Student Data and Pre-Fill** | `Student_TA_History`, `Incoming_Students`, `Student_Funding_Ledger`, `Student_Transcript_Prefill` |
| **Applications and Allocation** | `Applications`, `Application_Eligibility`, `Ranked_Applicants`, `Allocation_Summary`, `Assignments` |
| **Offers, Duties, and Logs** | `Offers_History` (incl. `Decline_Reason`), `Job_Descriptions`, `Audit_Log`, `Email_Log` |

### Running Local Verification Tests

All pure logic modules export hooks under `module.exports` for offline Node.js verification (zero FERPA data in tests):

``` bash
node ta-allocation-workflow/app/tests/phase1.test.js
node ta-allocation-workflow/app/tests/critical_workflows.test.js
node ta-allocation-workflow/app/tests/waves_ab.test.js
node ta-allocation-workflow/app/tests/wave_c.test.js
node ta-allocation-workflow/app/tests/wave_d.test.js
node ta-allocation-workflow/app/tests/wave_e.test.js
node --test "grad-progress-review-workflow/app/tests/fix-e.test.js"
```

### Deploying Code Updates with `clasp`

Always update the existing live deployment ID so the canonical `/exec` URL in `Config.gs` (`APP_URL`) and all bookmarked links never change:

``` bash
cd ta-allocation-workflow/app
clasp push --force
clasp deployments
clasp deploy -i <EXISTING_DEPLOYMENT_ID> -d "Describe release"
```

Keep FERPA exports (`data/Anthropology Graduate Review*.csv`, `data/seed_Student_TA_History.csv`, `data/timeschd_unmatched_review.csv`) untracked in `.gitignore` and never commit student records to GitHub.

## Visual and Email Identity

Web app pages use a toned-back UW Husky purple and gold palette (`#4B2E83` primary purple, `#85754D` gold accent, muted slate neutrals, and crisp cell fills). Outgoing emails keep the warm-ochre accent (`#8A5A00`), `[TA Allocation]` or `[ASE Policy]` subject prefixes, and sender display name `<GPC_NAME>, Graduate Program Coordinator (UW Anthropology TA Allocation)` so recipients immediately distinguish TA assignment emails from purple `[TA Evaluation]` emails, forest-green `[Grad Student Course Feedback]` emails, and navy/teal `[Grad Student Annual Review]` emails.

## Privacy Policy

- **Data stored:** The system stores graduate TA applications, uploaded guaranteed funding offer letters, OEA/faculty teaching evaluations, CVs, unofficial transcripts, prior TA history, TA offer and assignment records, private weekly TA timesheets, and signed start-of-quarter TA Job Description PDFs.
- **Where data live:** All data stay inside the University of Washington's Google Workspace (Google Sheets, Google Docs, Google Drive, and Gmail) under the Anthropology Graduate Program Coordinator's UW account. No student data are sent to third-party services, and no AI runs inside the app.
- **FERPA protection:** Student application files, funding letters, transcripts, evaluations, and appointment records are protected by the Family Educational Rights and Privacy Act ([FERPA](https://registrar.washington.edu/staff-faculty/ferpa/)). Restricted views (`?view=launch`, `?view=curation`, `?view=workbench`, `?view=student-profile`) require GPC or Graduate Student Administrator (`agp-advisor@uw.edu`) UW login; tokenized links (`?view=offer`, `?view=job-description`) verify the signed-in `@uw.edu` account against the assigned TA or instructor on that row.
- **Contact:** Questions about records or access should be directed to the Anthropology Graduate Program Coordinator (`bmarwick@uw.edu`) or the Graduate Student Administrator (`agp-advisor@uw.edu`).
