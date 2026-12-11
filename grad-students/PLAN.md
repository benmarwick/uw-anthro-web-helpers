------------------------------------------------------------------------

editor_options: markdown: wrap: 72 ---

# TA Allocation and ASE Policy Workflow: Master Plan

## What This App Does

This plan describes a single Google Apps Script web app for the entire Teaching Assistant (TA) lifecycle in the UW Department of Anthropology. Today, this work spans a Word document on SharePoint, two Google Forms, multiple Google Sheets, manual assignment emails, an emailed PDF job description form, and a separate end-of-quarter evaluation app.

The new app unites those steps around one master Google Spreadsheet. That spreadsheet serves as the single source of truth for Part II of the Academic Student Employee (ASE) Appointment Document (merged with a linked Google Doc for Part I), the annual faculty update cycle, graduate student TA applications, guaranteed funding letter verification, automated ranking and live-analytics manual editing, per-student offer and feedback tracking, assignment emails with auto-created personal timesheets, start-of-quarter TA job description collection, and end-of-quarter handoff to the existing TA Evaluation System.

Like [TA Evaluation System](../ta-evaluation-workflow/README.md) and [Graduate Review System](../grad-progress-review-workflow/README.md), this app runs entirely inside UW Google Workspace, verifies each user's UW login, uses no AI at runtime, and keeps FERPA-protected student records inside UW Drive.

------------------------------------------------------------------------

## Confirmed Design Decisions

These decisions are locked in for the build:

1.  **TA Evaluation System connection:** Keep [TA Evaluation System](../ta-evaluation-workflow/README.md) as a linked companion app for now. This app pushes confirmed quarterly assignments into its `TA_Evaluations` tab and syncs evaluation status, timesheets, and final PDF links back.
2.  **ASE Document Part I storage:** Keep Part I (general provisions, eligibility, and ranking policy) in a linked Google Doc. When publishing each year's ASE Document, the app merges that Google Doc with the spreadsheet-generated Part II course directory.
3.  **ASE Document version control:** Every approved edit to Part II courses, eligibility criteria, or course-to-criteria mappings is recorded in an immutable version history (`ASE_Versions`) with timestamp, editor UW email, change summary, and before/after field values. Authorized users can inspect the full revision log and side-by-side diffs inside `?view=ase-doc` (including Appendix III Revision Log on exported documents).
4.  **Curriculum Forecast badges on the student application:** Hidden on `?view=apply`. Students see all non-Summer Part II courses without forecast badges so late shifts in faculty TA requests do not confuse applicants.
5.  **External / non-Anthropology applicants:** Allow any signed-in `@uw.edu` account to open and submit `?view=apply` (keeping the ASE Part I `isInDepartment` priority rule in the ranking engine).
6.  **Teaching Assistant Job Description form:** Build a digital web form inside the app (`?view=job-description`) using the exact 30-item duty checklist already defined in [ta-evaluation-workflow/Config.gs](../ta-evaluation-workflow/Config.gs#L110-L126). Instructor and TA complete and sign it before the first day of class, and the app emails the signed PDF automatically to `agp-advisor@uw.edu`, the instructor, and the TA.
7.  **Student offer acceptance:** Assignment emails include a tokenized link to a **Confirm / Decline** page (`?view=offer&token=...`) inside the app so TAs update `Offers_History` automatically (with GPC override available in the workbench).
8.  **Unified per-student instructor feedback scope:** Pull instructor feedback into `?view=student-profile` from [TA Evaluation System](../ta-evaluation-workflow/README.md) (`TA_Evaluations` status, signed evaluation PDFs, and timesheets) and uploaded OEA evaluation ACM scores only (keep Graduate Review academic course feedback separate).
9.  **Weekly TA timesheets:** Auto-create one private Google Sheet copy per TA from the master [TA Timesheet Template](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312), share edit access with the TA and view access with the instructor, and embed that personal link in the assignment email. Keep a prominent direct link to the master template in the Admin console and `Settings` so the GPC can edit the master anytime.
10. **Prior TA history bootstrap (10-year scrape + flexible MyGrad/NetID matching):** Scrape 10 years of UW Time Schedule pages for `ANTH`, `ARCHY`, and `BIO A` to cover all current PhD students. Match names flexibly against MyGrad names and UW NetIDs (`<uwnetid>@uw.edu`) from the `Students` tab in [Graduate Review System](../grad-progress-review-workflow/README.md) (`1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q`), handling irregular spacing, capitalization, optional middle names, preferred names, and multi-part surnames, and flag any ambiguous matches for GPC review.

------------------------------------------------------------------------

## The Seven Steps at a Glance

``` text
  ONE-TIME SETUP (before first run)
  =====================================================================
  Seed Part II from 2027-28 ASE .docx + Scrape UW Time Schedule &
  legacy records to pre-populate graduate students' prior TA history

  ANNUAL CYCLE (once per academic year)
  =====================================================================
  Step 1: Faculty Update Cycle  -->  Step 2: GPC Curates & Publishes
  Instructors confirm, edit,         GPC reviews changes, maps clean
  or add Part II courses             eligibility criteria, checks TA
                                     Forecast, merges Part I Doc +
                                     Part II, publishes ASE Doc &
                                     opens Student Application Portal
                                                   |
                                                   v
  Step 3: Student Applications  -->  Step 4: Rank, Verify Funding &
  Grad students verify pre-filled    Manual Edit Workbench
  prior TA history, check subfield   App OCRs OEA PDFs & funding offer
  criteria, upload funding letter,   letters, flags funded quarters,
  OEA PDFs, CV, and transcript       runs ASE Part I C/D ranking; GPC
                                     edits with live analytics & Notes

  QUARTERLY CYCLE (Autumn, Winter, Spring)
  =====================================================================
  Step 5: Assignment Emails,    -->  Step 6: Start-of-Quarter TA Job
  Personal Timesheets & Offers       Description Form Collection
  App creates private timesheet      App collects the completed TA Job
  copy, emails TA (cc instructor),   Description form before classes
  tracks offers made & accepted      start and copies agp-advisor@uw.edu
                                                   |
                                                   v
                                     Step 7: End-of-Quarter Handoff &
                                     Unified Per-Student View
                                     App pushes active TAs to TA
                                     Evaluation System, syncs evals,
                                     instructor feedback & timesheets
```

| Step | When | Who Acts | Plain-Language Summary |
|------------------|------------------|------------------|------------------|
| **1. Faculty Update Cycle** | Annual (Winter) | Instructors, GPC | Instructors view their current Part II course entries in a guided web page and click "No changes needed", propose edits, or submit a new course. |
| **2. Curate and Publish ASE Document** | Annual (Winter/Spring) | GPC | GPC reviews diffs, maps courses to clean criteria, checks the Curriculum Forecast, merges the linked Part I Google Doc with Part II, and publishes the official ASE Document. |
| **3. Student TA Applications** | Annual (Spring) | Graduate Students | Students verify pre-filled prior TA history, check subfield eligibility (`ANTH`, `ARCHY`, `BIO A`), report funding, and upload their funding offer letter, OEA PDFs, CV, and transcript. |
| **4. Funding Checks, Ranking, and Manual Edits** | Annual + Quarterly updates | GPC | App parses funding offer letters and OEA PDFs, enforces guaranteed-funding placement checks, runs ASE Part I C/D ranking, and opens an editable workbench with live analytics and a persistent `GPC_Notes` column. |
| **5. Assignment Emails, Timesheets, and Offer Tracking** | Before each quarter (and on changes) | GPC, TA | App creates a private timesheet copy per TA, sends initial or change emails (TA + cc instructor), and tracks offers made, accepted, declined, or changed per student. |
| **6. TA Job Description Form Collection** | Start of each quarter | Instructor, TA | App collects the completed Teaching Assistant Job Description form before the first day of class, archives it in Drive, and notifies `agp-advisor@uw.edu`, instructor, and TA. |
| **7. End-of-Quarter Handoff and Unified Student View** | End of each quarter | GPC, Instructor, TA | App pushes confirmed assignments to [TA Evaluation System](../ta-evaluation-workflow/README.md) (which collects timesheets and signed evaluations) and aggregates offers, assignments, evaluations, and instructor feedback in one per-student view. |

------------------------------------------------------------------------

## Existing Resources and How Each Connects

| Resource | Link | Current Role | Role in the Unified App |
|------------------|------------------|------------------|------------------|
| **2027-28 ASE Document (Word on SharePoint)** | [2027-28 ASE Document - Copy.docx](https://uwnetid.sharepoint.com/:w:/r/sites/anthropology/_layouts/15/Doc.aspx?sourcedoc=%7B19F9404F-D866-4DB8-8965-B37A152336B5%7D&file=2027-28%20ASE%20Document%20-%20Copy.docx&action=default&mobileredirect=true&share=cQpPQPkZZti4TYlls3oVIza1EgUDNSDp6nMxZMBg_1ZXd0yLDw&wdslf=spodoclib-c) | Manually edited Word source for Part I and Part II | **One-time seed input.** Part I moves into the linked Part I Google Doc; Part II is parsed once with Python to seed `Courses`, `Criteria_Catalog`, and `Course_Criteria_Map`. |
| **Department ASE Policy Document (SharePoint)** | [ASE Appointment Policy Document](https://uwnetid.sharepoint.com/:w:/s/anthropology/IQCSL8eTPICOQpJnJDdLKhYIAddRn-8w1dv9tuAR5907A74?e=YOAAOv) | Published reference copy for faculty and students | Replaced or refreshed each year by `?view=ase-doc` plus one-click exported Google Doc, PDF, and `.docx` snapshots. |
| **Faculty Annual Course Update Form** | [Closed Google Form](https://docs.google.com/forms/d/e/1FAIpQLSewAuSJ01kEECZNpDGc_XKGE2sZKTD6-YmxVUaQ9TZnWcVoZw/closedform) | Collects instructor edits and new courses | **Replaced by `?view=faculty-update`**, which displays each course's current Part II text alongside one-click confirmation or edit controls. |
| **2026-27 Student TA Application Form** | [Legacy TA Application Google Form](https://docs.google.com/forms/d/1mxCN2SqQHeep9nvWni1c53RTk5T2PPJhL2VrZJU4_cY/edit) | Collects student applications, checkboxes, funding letter, and PDFs | **Replaced by `?view=apply`**, fed directly from `Criteria_Catalog` and pre-populated with each student's scraped prior TA history. |
| **TA Application Responses, Manual Edit, and Analytics Sheet** | [Responses (`gid=1270289789`)](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1270289789#gid=1270289789), [Manual Edit (`gid=1685914320`)](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1685914320#gid=1685914320), [Analytics / Summary (`gid=174868223`)](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=174868223#gid=174868223) | Stores responses, `Ranked_Applicants_Manual_Edit` (with Notes), and summary analytics | **Replaced by the new Master Spreadsheet and `?view=workbench`**, keeping all summary analytics live while editing and preserving a `GPC_Notes` column. Also mined once during migration for prior TA history. |
| **Existing TA Allocation Ranking Script** | [google-apps-ta-allocation-workflow.gs](../google-apps-ta-allocation-workflow.gs) and [Apps Script project](https://script.google.com/u/2/home/projects/1JbpEoRzFEPgIgiQYu_LC9fyc2_siE0_Hj3pXuzPh1PEEg4wngowhXYKC/edit) | Extracts OEA ACM scores and ranks applicants under ASE Part I C/D | **Refactored into `RankingEngine.gs`, `EvalParser.gs`, and `FundingParser.gs`** inside `ta-allocation-workflow/`. |
| **Sub-Discipline Planning Sheets** | [ANTH](https://docs.google.com/spreadsheets/d/1LEg20-MM1noo5Kq6W4MYFe4IUObB5ZveDj8uGZ75fPE/edit?gid=57332291#gid=57332291), [ARCHY](https://docs.google.com/spreadsheets/d/1qu6Dl1ua2dLnkeR-j3ek1OJWAEVATlIdSJzjpH8CoAQ/edit?gid=907170236#gid=907170236), [BIO A](https://docs.google.com/spreadsheets/d/15UlwHFfsHngtT5VXnyLs6EinHqBtWuyOphy5ZaHLmXo/edit?gid=250576250#gid=250576250) | Faculty enter course schedules and TA requests by subfield | **Kept as upstream input.** Feeds the Curriculum Forecast sheet as today. |
| **Anthropology Curriculum Forecast Sheet** | [Curriculum Forecast (`TA needs` tab)](https://docs.google.com/spreadsheets/d/1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0/edit?gid=1652963397#gid=1652963397) and [repo folder](../curriculum-forcast-public-page/) | Aggregates quarterly TA demand (`# TAs`) across subfields | **Live read-only integration.** Used in Step 2 (coverage checks), Step 4 (TA slot demand), and Step 5 (meeting schedule lookup). |
| **Teaching Assistant Job Description Form (PDF)** | [TA Job Description PDF](https://drive.google.com/file/d/1PwTglhjpdEd2gL7qGBHzn0-UEm78lW7A/view?usp=sharing) | Blank PDF filled out by instructor and TA and emailed to `agp-advisor@uw.edu` | **Collected inside the app (`?view=job-description`)**, archived in Drive, and emailed automatically to `agp-advisor@uw.edu`, instructor, and TA. |
| **Weekly TA Timesheet Master Template** | [TA Timesheet Google Sheet](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312) | Master template copied by TAs for weekly workload tracking | **Master template stays directly editable by the GPC** (pinned in Admin console and `Settings`). App auto-creates one private copy per assigned TA and links it in the assignment email. |
| **Working Together for Student Success Guide** | [Department Faculty/TA Guide](https://docs.google.com/document/d/125QsnrvzL8rYAgptmEsJAETYDHPsbe9zmoZEFIfo7dw/edit?tab=t.0#heading=h.m4jl7znax0o8) | Department best-practice guide for faculty and TAs | **Linked in every assignment email** and onboarding page. |
| **UW / UAW Local 4121 Contract** | [UW Labor Relations CBA](https://hr.uw.edu/labor/unions/uaw/contract) | Collective bargaining agreement governing ASE appointments | **Linked in every assignment email** and on `?view=ase-doc`. |
| **TA Evaluation System** | [Repo folder](../ta-evaluation-workflow/), [Web App](https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec), [Master Sheet](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit), [Apps Script project](https://script.google.com/home/projects/1_PrgQr69MHSwukvT4HNUIdcA03iaYlBtogtrDWvjA8F2lojDMZHX2NTu) | Runs end-of-quarter instructor evaluation, TA self-evaluation, timesheet upload (`Timesheet.gs`), and signed PDF archive | **Live linked bridge (Step 7).** TA Allocation pushes confirmed quarterly rows into `TA_Evaluations` and reads back evaluation status, timesheet status, and signed PDFs into the unified per-student view. |
| **Graduate Review System (`Students` Roster Read-Only)** | [Repo folder](../grad-progress-review-workflow/) and [Main Spreadsheet (`Students` tab)](https://docs.google.com/spreadsheets/d/1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q/edit) | Stores MyGrad student names, preferred first names, programs, subfields, and UW NetID emails (`@uw.edu`) | **Live read-only roster lookup** used to match scraped UW Time Schedule TA names to UW NetIDs (`@uw.edu`) and pre-fill student profile metadata. Academic course feedback stays separate from TA allocation. |
| **UW Time Schedule and Bookmarklets** | [Time Schedule](https://www.washington.edu/students/timeschd/), [CEC Index](https://www.washington.edu/cec/), [bookmarklet-time-schedule-sections.js](../bookmarklet-time-schedule-sections.js) | Official UW quarterly section schedules and instructor ranks | **Used for the initial prior-TA history scrape** across `ANTH`, `ARCHY`, and `BIO A`, and optionally to populate meeting days/times and quiz sections in Step 5. |

------------------------------------------------------------------------

## Detailed Design of Key Capabilities

### 1. Unified Per-Student View (Offers, Assignments, Feedback, and History)

Clicking any graduate student in the Admin console opens their **Unified Student Profile** (`?view=student-profile&email=...`, GPC and Administrator only), combining every record for that student on one screen:

- **Student Summary Card:** Name, UW email, program/subfield, seniority tier, total prior TA quarters (`<= 5` vs. `>= 6` badge), Academic Alert status, CV/Transcript links, and OEA mean ACM score.
- **Guaranteed Funding Verification Panel:** Self-reported funded quarters, clickable link to their uploaded funding offer letter PDF, OCR-parsed excerpt, verification status (`AUTO_MATCHED`, `NEEDS_REVIEW`, `GPC_VERIFIED`), and green/red checkmarks confirming whether every funded quarter has an active TA assignment.
- **Offer and Assignment Ledger (Chronological):** Every TA offer ever made to the student across quarters and cycles, showing:
  - Quarter, Course, Instructor, Offer Type (`Initial` or `Change`), Date Offered, Student Response (`PENDING`, `ACCEPTED`, `DECLINED`, `REASSIGNED`), Response Date, Job Description PDF link, Personal Timesheet link, and `GPC_Notes`.
  - Summary counters at the top: `Offers Made`, `Offers Accepted`, `Offers Declined`, `Quarters Completed`.
- **Instructor Feedback and Evaluations Panel:**
  - Every completed or in-progress record from [TA Evaluation System](../ta-evaluation-workflow/README.md) (`TA_Evaluations`): Term, Course, Instructor, Evaluation Status, direct link to the signed Evaluation PDF, and archived end-of-quarter Timesheet status.
  - OEA evaluation mean ACM scores and uploaded OEA PDF links from TA applications.
- **Complete Prior TA History:** Seeded from the Time Schedule scrape and updated automatically as each new quarter finishes.

### 2. Guaranteed Funding Offer Letter Parsing and Hard Coverage Checks

To make sure no student with guaranteed funding is missed in any quarter they are funded for:

1.  **Upload on Application (`?view=apply`):** When an applicant answers "Yes" to guaranteed funding for any quarter (`AUT`, `WIN`, or `SPR`), the form highlights a required **Funding Offer Letter upload** (PDF, DOCX, or image) with a tip explaining which letter to upload.
2.  **Automated OCR Parsing (`FundingParser.gs`):** Using the same Drive API OCR method already proven in `parseEvaluationsPDF` ([google-apps-ta-allocation-workflow.gs](../google-apps-ta-allocation-workflow.gs#L252-L284)), the script extracts text from each uploaded letter and searches for:
    - Matching academic years (`2027-28`, `2027-2028`, or multi-year spans covering the active cycle).
    - Quarter commitments (`Autumn`, `Winter`, `Spring`, `three quarters`, `9-month`, `academic year`).
    - Funding type phrases (`Teaching Assistant`, `TA`, `ASE`, `guaranteed funding`, `fellowship`, `RA`).
    - Student name confirmation.
3.  **Clear Verification Flags (Human-in-the-Loop):** Because funding letters differ across cohorts and external fellowships, the parser flags each applicant rather than silently overriding them:
    - `AUTO_MATCHED`: Parsed quarters match self-reported quarters.
    - `MISMATCH`: Parsed quarters differ from self-reported quarters (highlighted amber with the extracted quote shown side by side).
    - `NEEDS_REVIEW`: Letter could not be parsed cleanly (scanned image or unusual phrasing; one click opens the PDF).
    - `MISSING_LETTER`: Applicant claimed guaranteed funding without uploading a letter.
    - `GPC_VERIFIED`: GPC clicked **Verify** (and optionally edited the verified funded quarters).
4.  **Hard Placement Guardrails (During Ranking and Manual Editing):**
    - The ranking engine uses the **verified funded quarters** (falling back to self-reported only until verified, with an unverified warning banner).
    - A sticky **Guaranteed Funding Coverage Bar** sits at the top of the Manual Edit Workbench and recalculates after every edit:
      - Shows `Covered / Total Funded Student-Quarters` and lists every uncovered, declined, or double-booked funded student-quarter in red.
      - Clicking any red item jumps straight to that student and quarter, listing all courses where they are eligible (both `Satisfies` and `Relevant To` plus open slots).
      - Before sending quarterly assignment emails, the app runs a pre-send audit alerting the GPC if any verified funded student still lacks an assignment for that quarter (unless explicitly marked with a documented exception such as `On Leave`, `Fellowship`, or `RA`).

### 3. Manual Edit Workbench, Persistent Notes, and Live Analytics

The GPC works in an interactive **Allocation Workbench** (`?view=workbench`, mirrored directly to the `Assignments` tab in the spreadsheet):

- **Persistent `GPC_Notes` Column:** Mirrors `Ranked_Applicants_Manual_Edit` from the legacy workbook ([`gid=1685914320`](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1685914320#gid=1685914320)). Notes are keyed by `(Cycle_ID, Quarter, Course_Code, Student_Email)` and preserved whenever you adjust assignments or re-run ranking.
- **Live Recomputed Analytics Panel (Matching Legacy Summary Tabs + New Insights):** Every table and chart updates live as you swap TAs, record declines, or approve overrides:

| Analytics View | Source | What It Shows During Manual Editing |
|------------------------|------------------------|------------------------|
| **Guaranteed Funding Placement Grid** | Existing (`Allocation_Summary`) | Student x Quarter color-coded matrix (`Field Match`, `Fallback`, `Relevant To`, `Displacement [D]`, `UNPLACED`) with hover details. |
| **Guaranteed Funding Obligation Guardrail** | **New** | Hard count of verified funded student-quarters covered vs. uncovered, including declines that reopened a funding obligation. |
| **Course Fill Rate and Understaffing Risk** | Existing (`Allocation_Summary`) | Per course and quarter: Slots Needed, Eligible Applicants, Assigned, Waitlisted, highlighting understaffed and zero-buffer courses. |
| **Offer Funnel and Yield Tracker** | **New** | Live counts by quarter: `Proposed`, `Offer Sent`, `Accepted`, `Declined`, `Changed`, `Unfilled Slots`, and pending responses older than N days. |
| **Student Annual Workload Balance** | **New** | Distribution of students assigned `0`, `1`, `2`, or `3` quarters for the year, flagging accidental double-bookings in the same quarter and eligible unfunded students with `0` quarters. |
| **Match Quality and Override Impact** | **New** | Share of assignments that are `Field Match + Satisfies / Prior TA` vs. `Relevant To` vs. `Cross-Subfield Fallback` vs. `Manual Override`, showing the exact trade-offs of manual edits. |
| **Course Continuity vs. First-Time TAs** | Existing + **Enhanced** | Combines the First-Time TA Mentorship Cross-Tab (0 prior quarters) with a `Prior TA for This Course` continuity indicator so large intro courses are not overloaded with all first-time TAs. |
| **Applicant Pool, Seniority, and Prior-TA Distributions** | Existing (`Allocation_Summary`) | Breakdowns by program/subfield, seniority (`PhD Candidate`, `UW MA`, `Pre-comprehensive`), and prior TA quarters (`0` through `6+`, highlighting the ASE C.3 `<= 5` vs. `6+` threshold). |
| **Funding Allocation by Course Level and Waitlist Depth** | Existing (`Allocation_Summary`) | Guaranteed vs. non-guaranteed placements by 100/200/300/400-level courses, plus waitlist strength (`Prior TA`, `Satisfies`, `Relevant To`) per course. |
| **Displacement Log and D.3/D.4 Missing Docs** | Existing (`Allocation_Summary`) | Pass 1B displaced open-pool applicants and missing CV or transcript flags. |

### 4. Context-Rich, Guided User Interface for Faculty and Students

Every faculty-facing and student-facing page follows clear orientation and guidance standards:

- **Distinct Visual Identity:** Warm ochre / slate-gold header banner and `[TA Allocation]` / `[ASE Policy]` email prefixes so users never confuse this system with the purple `[TA Evaluation]` app, forest-green `[Grad Student Course Feedback]` app, or navy/teal `[Grad Student Annual Review]` app.
- **Persistent "Where You Are" Progress Stepper:**
  - **Student Application (`?view=apply`):** `1. Profile & Funding` -\> `2. Prior TA History` -\> `3. Course Eligibility` -\> `4. Uploads & Review` -\> `5. Submitted`.
  - **Faculty Annual Update (`?view=faculty-update`):** `1. Your Courses` -\> `2. Review & Confirm / Edit` -\> `3. Submitted`.
  - **Job Description (`?view=job-description`):** `1. Instructor Draft` -\> `2. TA Review` -\> `3. Archived & Sent`.
- **Context Banner on Every Page:** Displays the active academic year (`2027-28`), signed-in UW account, exact deadline, current save status (`Draft saved at 2:14 PM`), and a one-line help contact (`bmarwick@uw.edu` / `agp-advisor@uw.edu`).
- **Inline Plain-Language Tips and Examples:** Short, scannable callout boxes right next to each task (for example: how ASE C.3 counts prior quarters, which page of a funding offer letter to upload, why subfield eligibility tabs are optional so students only check subfields they want, and what `satisfies requirements of` vs. `relevant to requirements of` means).
- **Pre-Submit Checklist and Receipt:** Before final submission, the page lists any missing required fields or recommended attachments (such as a missing funding letter when "Yes" is selected), shows a clean summary of selections, and emails a copy/receipt to the user.

### 5. Assignment Emails, Auto-Created Personal Timesheets, and Status Updates

1.  **Master Timesheet Access:** The master [TA Timesheet Google Sheet](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312) ID lives in `Settings` and appears as a pinned **"Edit Master Timesheet Template"** button at the top of the Admin console so you can update it anytime.
2.  **Auto-Created Private Copy per TA:** When preparing an assignment email (or clicking **Create Timesheets for Quarter**), the app copies the master template into a Drive folder (`TA_Timesheets/<Cycle>/<Quarter>/`), names it cleanly (for example, `TA_Timesheet_WI27_ANTH377_Zdena`), grants **Edit** access to the TA and **View** access to the instructor (plus owner access to GPC/Administrator), and stores the file ID and URL on the `Assignments` row.
3.  **Initial (`TA-1`) and Change (`TA-2`) Email Templates:** Matches your exact current email structure:
    - `To: TA`, `CC: Instructor`.
    - Inserts quarter, course code, meeting days/times and sections (`TTh 3:30-5:20, no sections`), instructor name, and contract start date (`16 Dec 26`).
    - Gives the instructor the link to submit/complete the Teaching Assistant Job Description form in the app before the first day of class (copying `agp-advisor@uw.edu` and the TA) along with expectations and written feedback instructions.
    - Gives the TA the direct link to their **pre-created private timesheet copy** (no manual "Make a copy" step needed), reminding them to update it weekly and share it in weekly meetings.
    - Includes links to [Working Together for Student Success](https://docs.google.com/document/d/125QsnrvzL8rYAgptmEsJAETYDHPsbe9zmoZEFIfo7dw/edit?tab=t.0#heading=h.m4jl7znax0o8), the [UW / UAW Local 4121 Contract](https://hr.uw.edu/labor/unions/uaw/contract), and Denny Hall 4th floor loft desk space requests (`anthinfo@uw.edu`), plus the GPC signature block.
4.  **Automatic Status and Offer Tracking:** Sending records `Assignment_Status = OFFER_SENT` (or `CHANGE_SENT`), logs the email in `Offers_History` and `Email_Log`, and includes a tokenized **Confirm / Decline Assignment** link (`?view=offer&token=...`) so TAs update `Offers_History` automatically (with GPC override available in the workbench).

### 6. Initial 10-Year Time Schedule Scrape to Pre-Populate Prior TA History

Before launching the first application cycle, a one-time bootstrap script assembles each current graduate student's prior TA history:

1.  **UW Time Schedule Scrape (`ANTH`, `ARCHY`, `BIO A` across 10 years):** Using the parsing logic already proven in [bookmarklet-time-schedule-sections.js](../bookmarklet-time-schedule-sections.js) (plus your authenticated session when needed), scrape historical quarterly pages at `https://www.washington.edu/students/timeschd/<QUARTER>/` (`anthro.html`, `archy.html`, `bioanth.html`) covering the last 10 academic years (40 quarters).
2.  **Flexible MyGrad Name to UW NetID Matching:**
    - Pull MyGrad student records (`Email`, `Name`, `Preferred_First`, `Program`, `Subfield`) from the `Students` tab of [Graduate Review System](../grad-progress-review-workflow/README.md) (`1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q`) or a fresh MyGrad export.
    - Normalize both Time Schedule names (`Last,First`) and MyGrad names before matching: Unicode accent folding, case folding, collapsing multiple spaces, removing punctuation and pronouns, stripping middle names/initials, testing multi-part surnames (`van`, `de`, `del`, hyphenated last names), checking `Preferred_First`, and applying surname + first-initial fallback.
    - Cross-check against the UW Course Evaluation Catalog (`washington.edu/cec/`) graduate ranks (`Teaching Assistant`, `Pre-doctoral Associate`, `Pre-doctoral Instructor`) and merge with prior records from the legacy [TA Application Sheet](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1270289789#gid=1270289789) and [TA Evaluations Sheet](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit).
    - Output every match with a confidence tag (`EXACT`, `NORMALIZED`, `NEEDS_REVIEW`) keyed by UW NetID email (`<uwnetid>@uw.edu`), so when a student signs in to `?view=apply` with their UW Google account, their prior TA history loads automatically as editable rows (with a clear tip to add any missing no-section or out-of-department TAships).
3.  **Ongoing Self-Updating History:** After the initial seed, every completed quarter in `Assignments` appends automatically to `Student_TA_History`, so you never need to scrape the Time Schedule for prior history again.

### 7. ASE Document Version Control

Because the ASE Appointment Document is a formal departmental and union-facing policy document, the app maintains full version control:

- **Per-Edit History (`ASE_Versions`):** Every approved change to a course description, quarter offering, eligibility criterion, or `Course_Criteria_Map` link appends an immutable revision row recording `Version_ID`, `Cycle_ID`, `Timestamp`, `Actor_Email`, `Entity_Type`, `Entity_ID`, `Change_Type` (`CREATE` / `UPDATE` / `RETIRE`), `Before_JSON`, `After_JSON`, and `Change_Note`.
- **In-App History Inspector (`?view=ase-doc` History tab):** Faculty, students, and the GPC can view a chronological revision log and inspect field-by-field diffs between any two versions (and the GPC can restore a prior course entry if needed).
- **Published Snapshots and Appendix III:** Clicking **Publish Cycle** freezes `Cycle_Snapshots`, updates **Appendix III (Revision Log)** in the exported Google Doc / PDF / `.docx`, and archives the exported files in Drive with permanent version labels (`ASE_Document_2027-28_v1.0.pdf`).

------------------------------------------------------------------------

## Master Spreadsheet Structure

| Tab | Contents |
|------------------------------------|------------------------------------|
| `Settings` | Master links and IDs (Part I Google Doc ID, Master Timesheet Template ID, Curriculum Forecast ID, TA Evaluation Sheet ID, Archive Drive Folder ID, GPC and `agp-advisor@uw.edu` addresses) |
| `Cycles` | Active and past academic years (`2027-28`), review and application windows, quarter labels (`AUT27`/`WIN28`/`SPR28`), contract start dates, and published ASE Document links |
| `Courses` | All Part II courses, subfields, quarters offered, job descriptions, raw eligibility text, additional criteria, lead instructors, and active status |
| `Criteria_Catalog` | Standardized eligibility statements (`Criterion_ID`, `Subfield`, `Prompt_Text`, `Alt_Group_ID`, `Active`) |
| `Course_Criteria_Map` | Explicit mapping from each `Criterion_ID` to `Course_Code` with `Strength` (`SATISFIES` or `RELEVANT`) |
| `Faculty_Change_Requests` | Annual instructor confirmations, edit proposals, new courses, and GPC review status |
| `Cycle_Snapshots` | Frozen copy of `Courses`, `Criteria_Catalog`, and `Course_Criteria_Map` at publish time |
| `ASE_Versions` | Immutable edit log of every approved change to courses, criteria, and mappings (`Before_JSON`, `After_JSON`, `Actor_Email`, `Timestamp`, `Change_Note`) powering the in-app history inspector and Appendix III |
| `Student_TA_History` | Pre-populated (from 10-year Time Schedule scrape + flexible MyGrad/NetID matching + legacy sheets) and continuously updated record of every student's prior TA quarters and courses |
| `Applications` | Student applications, self-reported and OCR-verified guaranteed funding status, funding letter file ID/excerpt, OEA ACM score, CV/transcript links |
| `Application_Eligibility` | Structured rows linking each application to selected `Criterion_ID`s and resolved course eligibility |
| `Ranked_Applicants` | Full per-course ranked table from ASE Part I Section C/D + Pass 1B displacement |
| `Allocation_Summary` | Snapshot of summary tables (mirrored live in `?view=workbench`) |
| `Assignments` | Editable quarterly assignment workbench including `GPC_Notes`, schedule/sections, personal timesheet link, job description file/status, and synced TA Evaluation status |
| `Offers_History` | Append-only per-student ledger of every offer made, changed, accepted, or declined |
| `Audit_Log` + `Email_Log` | Immutable audit trail and outgoing email log |

------------------------------------------------------------------------

## One-Time Migration Plan for 2027-28

1.  **Seed Part I and Part II:** Move Part I of `2027-28 ASE Document - Copy.docx` into the linked Part I Google Doc; parse Part II with Python (`python-docx`) applying all finalized eligibility normalization rules (excluding Summer-only courses from the academic-year application while keeping Summer + Aut/Win/Spr courses, removing preference wording except meaning-changing cases like `BIO A 201`, standardizing verbs except attendance-only cases like `ARCHY 101`, replacing vague references with course codes, splitting `"or"` alternatives, and mapping `SATISFIES` vs. `RELEVANT` links). Review and approve the table, then import once.
2.  **Verify legacy form fields:** Inspect the legacy [2026-27 Student Application Form](https://docs.google.com/forms/d/1mxCN2SqQHeep9nvWni1c53RTk5T2PPJhL2VrZJU4_cY/edit) and closed [Faculty Update Form](https://docs.google.com/forms/d/e/1FAIpQLSewAuSJ01kEECZNpDGc_XKGE2sZKTD6-YmxVUaQ9TZnWcVoZw/closedform) so no existing question is dropped.
3.  **Run the initial prior-TA scrape:** Scrape UW Time Schedule (`ANTH`, `ARCHY`, `BIO A`) + merge with legacy sheets to populate `Student_TA_History`.
4.  **Retire legacy script bugs from [google-apps-ta-allocation-workflow.gs](../google-apps-ta-allocation-workflow.gs):** Replace single-column criteria reads (`lines 534, 636`), combined-parenthetical regex parsing (`lines 496, 575`), and hardcoded quarter headers (`AUT26`/`WIN27`/`SPR27`) with structured tab lookups.

------------------------------------------------------------------------

## Phased Build Roadmap

| Phase | Deliverable | Value Unlocked Immediately |
|------------------------|------------------------|------------------------|
| **Phase 1: Data Seed, Prior-TA Scrape, and ASE Document Hub** | Python `.docx` parser, UW Time Schedule prior-TA scrape, Master Spreadsheet setup, `clasp` project skeleton, `?view=ase-doc`, and Part I Doc + Part II merger/exporter | Single source of truth for `2027-28` ASE Document and pre-populated prior TA history are live. |
| **Phase 2: Guided Faculty Update and GPC Curation Loop** | `?view=faculty-update` (with progress stepper and tips), `?view=curation` diff queue, structured criteria mapper, Forecast coverage check, and cycle publishing | Replaces the closed faculty Google Form and removes manual Word editing permanently. |
| **Phase 3: Guided Student Application, Funding Letter Verification, and Ranking Workbench** | `?view=apply` (drafts, pre-filled TA history, subfield criteria, funding letter + PDF uploads), `FundingParser.gs`, `EvalParser.gs`, `RankingEngine.gs`, and `?view=workbench` with `GPC_Notes`, guaranteed-funding guardrails, and live analytics | Replaces the student Google Form and gives the GPC a live-analytics manual editing studio with hard funding-coverage checks. |
| **Phase 4: Assignment Emails, Auto-Timesheets, Job Description Collection, Unified Student View, and Evaluation Bridge** | Initial/Change email sender, auto-created private timesheet per TA, offer tracking (`Offers_History`), Job Description collection, `?view=student-profile`, and linked bridge to [TA Evaluation System](../ta-evaluation-workflow/README.md) | Completes the end-to-end TA lifecycle from annual policy updates through signed end-of-quarter evaluations and archived timesheets. |

------------------------------------------------------------------------

## Build Status

All design decisions are finalized. Phase 1 is underway:

1.  Parse [2027-28 ASE Document.docx](2027-28%20ASE%20Document.docx) to extract Part I, Part II courses, and normalized eligibility criteria (`Courses`, `Criteria_Catalog`, `Course_Criteria_Map`) for GPC review.
2.  Build the 10-year UW Time Schedule prior-TA history scraper with flexible MyGrad/NetID matching against `Students` (`1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q`).
3.  Scaffold the `ta-allocation-workflow/app/` Google Apps Script web app codebase (using `clasp`) and Master Spreadsheet schema.

Build Questions

1.  Can we scrape students' transcripts on MyGrad to identify what qualifying courses they have already taken and passed, and pre-fill the eligibility check-boxes?
2.  Can we save the students eligibility check-boxes and then pre-fill the next year's form for that student based on their previous application, and they can check additional boxes as they need to?
3.  Can we auto-send weekly emails to TAs to warmly remind them to fill out their timesheet, until the TA evaluation process starts?
4.  Do we have a launch web page where we can update the name of the GPC, set the dates to begin the process, have a dashboard with elegant, minimalist Ed Tufte style visualisations of the workflow status, click buttons to view the status of the process, see links to useful resources
5.  We will need to update the list of student names and their details every year as new students are admitted to the program, ensure this is an easy and obvious step in the workflow, we don't want to exclude new students
6.  Can we parse the funding offer letters previous submitted to our old form and update our new app records with the years and quarters that students have been already awarded funding?

Live Round Trip Test Questions

1.  In the workbench we need a view where we can see an **Allocation_Summary view** like we have on <https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=174868223#gid=174868223> especially **APPLICANT POOL STATISTICS, Seniority Placement Summary (Appointed TAs), TA Requests by Prefix and Quarter** These should have elegant visualisations to make them quick and easy to read
2.  In the workbench we need to see the full set of eligible and ranked applicants for each course, similar to the **Ranked_Applicants** view in <https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1776536234#gid=1776536234>, maybe this could be a 'click to expand' action for each row on the existing Course Fill Rate
3.  Can we populate the app with the data from <https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1776536234#gid=1776536234> and fill with current student's TA history, to see how it looks and works before we go live?
4.  The email design and styling is too chunky and bulky, with too many big blocks of color. streamline it so it's elegant, efficient, easy to read, very easy to understand what to do
5.  Write a detailed readme with a step by step instructions that anyone could follow to run the workflow. Inlcude links to the launch page (this should be the hub where everything can be started from and monitored), workbench (a tab of the launch page or linked to it) and spreadsheet
6.  Use red/green emoji traffic light to indicate status for each course, has/has not a TA, use a simple, elegant emoji or icon to follow students with guaranteed funding
7.  If a student is declining, ask them to give a reason, with e.g. obtained funding from elsewhere, please give details.

Wave C Questions

1.  One the workbench the colours are too much, tone them right back, adopt a UW husky palette, dial back some of the traffic light emojis on **Allocation Summary**
2.  Give tool-tips for all visualiations, tool tip of course name for course prefix and number everywhere there is a course prefix and number
3.  Can we auto-insert instructor names and emails and **Schedule & Sections**?
4.  Sort and filter on Guaranteed Funding Placement Grid, Course Fill Rate & Click-to-Expand Ranked Applicants, Editable Assignments (with Persistent GPC_Notes)
5.  The pill shades have too rounded corners, make them cell fill
6.  **GPC_Notes needs to auto-expand as we type**
7.  **Student** profile needs to show more info, like eligibility status, degree milestones, link to mygrad student page, start year in program, advisor name, show years and quarters of guaranteed funding, course evalution metrics, GPA, what else do we need to see here? some data rich elegant visusaltions, most recent CV, transcript
8.  add a link to ta-allocation-workflow in the top-level readme.md

Wave D questions

1.  in every place where the ASE doc is cited, e.g. '**ASE C.3'** or '**Section D.2',** link to the full text of that section
2.  **Unified Per-Student TA & Graduate Record** should include link to student page in mygrad, not student list, the Eligibility Status, Availability & Qualified Part II Courses should have expandable cells, not all open on first view
3.  Unified per student view Multi-Year Guaranteed Funding & TA Teaching Timeline should link to evals and timesheet for each completed TA quarter, use an icon or emoji with tooltips for this
4.  Launch control center needs some status indicator and logical structure of elements. Tell the user what stage of the process we are in currently, using the steps in the Lifecycle Overview in the readme. It must be very obvious at a glance where we are at in the process, and what needs to be done right now
5.  Launch control centre, **End-to-End Workflow Status**, fade text for stages completed in the current cycle, bold the current stage, normal weight for upcoming stages
6.  Launch control has too many uniformative visualisations. Keep only the most infromative ones. Remove details that don't give insight. Too much empty white space, compact it up, make it more data dense and information rich,
7.  Why do we fail to get many instructor emails? resolve that
8.  **Cycle Dates & Contract Starts** include link to UW academic calendar page
9.  on 'Editable Assignments (with Persistent GPC_Notes)' remove underscore, and add a batch 'email', because we will likely review each row, change the status, and then want to send the emails only after we have reviewed all the rows. Not send email one row at a time.
10. Put the 'Prior TA History' , 'Satisfies' etc closer to the student's name, not at the course name, e.g. in col 'Assigned TA',
11. Since we are getting the transcript from MyGrad, remove requirement that students upload their own. Keep links to it on Course Fill Rate & Click-to-Expand Ranked Applicants and elsewhere, but link to MyGrad Transcript page directly

Wave E questions

1.  In email template "Sharing why you are declining helps the department protect your guaranteed funding record and reassign this course promptly." do not mention 'your guaranteed funding record'
2.  email for **TA JOB DESCRIPTION — READY FOR YOUR SIGNATURE link takes me to completed PDF of** Teaching Assistant Job Description Form. I cannot review and sign. Only see the PDF
3.  I am not seeing emails to the instructor to fill out the job description form
4.  Don't show alert for ' **0 double-booked funded student-quarter(s)'**

Wave F tasks

1.  In the emails, move the action buttons to the bottom of the email, I'm worried people will miss the 'Next Steps' text
2.  still not seeing actual Teaching Assistant Job Description Form to complete when clicking buttons in the emails, only the completed PDF form
3.  In Editable Assignments (with Persistent GPC Notes), remove the indicators for what made a student eligible, let that live on 'Course Fill Rate & Click-to-Expand Ranked Applicants' only
4.  'Assign to Slot' dropdown in the table 'Course Fill Rate & Click-to-Expand Ranked Applicants' has only one item, it should have more
5.  'Applicant Pool Statistics' tool tip for all numbers in this table should show student names and guaranteed funding status, also for 'Seniority Placement Summary (Appointed TAs)' 'Appointed' column
6.  Prior Anthropology TA Quarters plot has overlap on text
7.  'TA Requests by Prefix and Quarter' tool tip should list courses for each cell
8.  Student's name anywhere should link to their 'Unified Per-Student TA & Graduate Record '
9.  'Workload Balance, Match Quality & Course Levels' tool tip for every cell should show list of student names and guaranteed funding status
10. 'Teaching Assistant Job Description Form' make the 4 text fields required for submission
11. For each row of '**End-to-End Workflow Status' column Lifecycle Step** add detailed tool tips that explain what each step does in detail, remove red cell fill from **Status Detail column**
12. For courses with no data in the ASE Document, any student is eligible
13. After 'publish ASE Document' I do not see any status change on the launch page, still seeing '**Curate & Publish ASE Document'**
14. '**Auto-Fill Instructors & Emails' seems in the wrong place in the upper right of the launch page, find a better place**

Wave G tasks

1.  **Step 0: Roster, MyGrad Sync, Legacy Funding & Reminders,** for each button include text to say 'last refreshed N days ago' , last synced N days ago' etc,
2.  **Refresh Status** button have text on it 'last refreshed N days ago'
3.  **End-to-End Workflow Status** and all other tables seems to have two overlapping tool tips for each item, simplify this
4.  Editable Assignments (with Persistent GPC Notes): don't need **Schedule & Sections** column
5.  Editable Assignments (with Persistent GPC Notes): Status column: use colours to distinguish between the different statuses, accepted - green, declined - red to match the traffic light emoji color
6.  Does Editable Assignments (with Persistent GPC Notes): Status column auto update to ACCEPTED or ACTIVE when TA clicks accept button on their email? How to change between those two automatically?
7.  Some of the rows in **End-to-End Workflow Status** are not actually tasks, but just information. This table should only have rows that are tasks central to the workflow. More every thing else, eg Guaranteed-Funding Coverage and TA Offer Acceptance Yield outside of the numbered lifecylcle column
8.  Each task step in the **End-to-End Workflow Status** **click to** expand to show the description, with links to relevant resources, buttons we need to complete that steps, and small elegant tufte-style graphics that show more details about status

Wave H tasks

1.  Emails don't need tables that repeat details in text, remove all tables. All instructors need surname prefixed with "Prof. "
2.  Emails: remove all the text before the salutation, it's repetitive and distracting
3.  Emails: can we remove the buttons completely for all emails, and have a sentence to the instructor, e.g. 'Please complete the [Teaching Assistant Job Description form](link%20to%20the%20form%20for%20the%20instructor) before the first day of class (contract starts 16 Mar 27). After you complete this a copy will be sent to Carly for review and signature'
4.  Emails: can we change "**Carly: [Formally confirm or decline your assignment by clicking here](**link%20to%20confirm/decline%20form**).** Update your [**private weekly TA timesheet**](https://docs.google.com/spreadsheets/d/1TsfeLFpbGg3HNiXf9SAps_Z8E31Ay2iF/edit?usp=drivesdk&ouid=102337699239108482617&rtpof=true&sd=true) every week of your contract and share it in your weekly meetings with the instructor so workload stays aligned with your appointment.
5.  Integrate all of Step 0: Roster, MyGrad Sync, Legacy Funding & Reminders into the the unfolded sections of each row of **End-to-End Workflow Status ,** then remove Step 0: Roster, MyGrad Sync, Legacy Funding & Reminders section
6.  **Live Health Monitors -\> Live Status Monitors**
7.  Button '**Publish Official ASE Document'** include text of last publication date
8.  Button '**Push Quarter to TA Evaluations'** what does this mean? but detailed tooltips on all buttons. include text of last push date
9.  Include last action time-date on all buttons on the Manual Edits, Funding Guardrails & Allocation Summary page
10. All buttons need detailed tool-tip, if additional steps are required on another page, like mygrad, give them in detail
11. Editable Assignments (with Persistent GPC Notes) -\> Actions : tool-tips for all buttons that describe what happens when clicked
12. Editable Assignments (with Persistent GPC Notes) -\> 'Assigned TA' cells are too full, can we remove the profile link text, replace it with an icon/emoji inline with their name?
13. Sync UW Time Schedule to Assignments ; needs more detailed instructions, where do we get that JSON array of objects from? Can we get it directly by clicking that button?
14. Sync UW Time Schedule to Assignments: an we get it directly by clicking that button?
15. **Parse Funding Letters** ; needs more user feedback, clicking does nothing, also needs 'last parsed N day ago'
16. Manual Edits, Funding Guardrails & Allocation Summary all top buttons need identifcal style
17. **Launch Control Center** button doesn't work
18. **GPC Launch Control Center** has a mix of serif and sans serif. Use only sans serif

Wave I tasks

1.  [**Refresh Continuing Students (Grad Review)**](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=roster#studentsData)is too many steps, can we shorten this process? Or give more hints and feedback to the user so they can complete the task without getting lost
2.  Step 4: Supporting Documents & Final Submission ; we want students to upload their guaranteed funding letter, if any, in every application
3.  Review & Update Course TA Eligibility (2026-27-DRYRUN); need to see the full text for each course on the first view (no click to expand)
4.  Manual Edits, Funding Guardrails & Allocation Summary : we want to see a summary of the situation with job description, like a table, rows are courses, instructor completed? TA reviewed? Link to PDF. Subtle cell fill colours to flag status

Wave J tasks

- **Unified Per-Student TA & Graduate Record** what additional information from MyGrad can we include about a student here? Currently on approved leave?

- Data from <https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1685914320#gid=1685914320> **Ranked_Applicants_Manual_Edit** are for AU26, WI27, SP27 but in the Editable Assignments (with Persistent GPC Notes), the years are diferent, and many other details are different. Triple-check that import

- Right now we are actually at the stage where we are at the end of the AU26, and we want to send the TA evals. Update the **GPC Launch Control Center** to reflect this

- At the header of **GPC Launch Control Center,** state the quarter, year, and week of the quarter

- whereever a **bookmarklet is mentioned,** link it's name to its section in the top level readme so a user who has never heard of them can quickly get it and install it

- **Sync MyGrad IDs (Fast · 2 sec) button** steps not clear, "click send mygrad IDs to app", what does this mean? click what button on what page? clarify with more detailed instructions

- Sync UW Time Schedule to Assignments: dialog show green bold for success, red for fail

- Editable Assignments (with Persistent GPC Notes): Status column, fill colour on the dropdown only, not the entire cell

Wave K tasks

1.  **End-to-End Workflow Status (Core Tasks, Steps 0–6)** Rows above NOW row should all be fully grey colour font to indication completion
2.  I click **Sync MyGrad IDs (Fast · 2 sec)** (remove **(Fast · 2 sec) and** go to MyGrad browser tab, click my [**MyGrad Table Audit**](https://github.com/benmarwick/uw-anthro-web-helpers#mygrad-table-audit-bookmarklet) and I see only "Waiting for the app's request… " same when I click on **Full Transcript Eligibility Pre-Fill** . what is wrong with those steps?
3.  Sync Continuing Roster from MyGrad (1-Click) works fine, remove (1-Click)
4.  Can we show a tiny animated icon to show the user to wait while something is happening? e.g. on page loads, table loads, data retrieval on button click?
5.  Course Fill table is empty get it from <https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?resourcekey=&gid=1776536234#gid=1776536234> Ranked_applicants
6.  Applicant Pool Statistics need column for assigned so we can see how many applicants got assigned to a position
7.  **Prior Anthropology TA Quarters** plot should be full width of the cell
8.  "Sync MyGrad IDs on Launch to enable direct link" should link to Launch page to make it easy to do this
9.  '**Unified Per-Student TA & Graduate Record '** fonts need to match other pages

Wave L tasks

1.  End-to-End Workflow Status (Core Tasks, Steps 0–6) Progress column bars should all be the same purple

2.  all Live Status Monitors should be the same colour

3.  Use red very sparingly on any page

4.  **End-to-End Workflow Status (Core Tasks, Steps 0–6) -\> delete (Core Tasks, Steps 0–6)**

5.  **Re-check Freshness & Merge** needs to give the user some feedback on click

6.  Editable Assignments (with Persistent GPC Notes) : make unsaved changes highly visible, red slow pulsing border on cells with unsaved changes

7.  **Batch Send Emails (0)** button style should match other buttons on same row

8.  click on **Full Transcript Eligibility Pre-Fill** get error on MyGrad: Error reading MyGrad data: (s \|\| "").replace is not a function

9.  On the pages seen by the TA and instructor ,show a tiny animated icon to show the user to wait while something is happening, after clicking a button, etc

10. Delete "You can also view Eliyah's [**private weekly TA timesheet**](https://docs.google.com/spreadsheets/d/14blESdTwji-Mkyh4UTi0lX7oAeaf2P9j/edit?usp=drivesdk&ouid=102337699239108482617&rtpof=true&sd=true) anytime during the quarter" from email to instructor

11. When instructor clicks on "Please complete the [**Teaching Assistant Job Description form**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=job-description&token=6f0fd661-5b60-4da2-941a-8f9c6df1e2b1) before the first day of class" they see a web page 'Completed & Signed by Both Parties

    [**Download Signed Job Description PDF →**](https://drive.google.com/file/d/1WIt56Gy4nlDfgUdhe-JazBuWFdYCZ4xo/view?usp=drivesdk)**'**

12. I want to fully test the entire **TA Evaluations** workflow in safe mode

Wave M tasks

1.  Email headers say 'TA Allocation', should say 'TA Evaluation'
2.  Delete from email 'Your private weekly timesheet link on file: [**Open Weekly TA Timesheet**](https://docs.google.com/spreadsheets/d/14blESdTwji-Mkyh4UTi0lX7oAeaf2P9j/edit?usp=drivesdk&ouid=102337699239108482617&rtpof=true&sd=true).'
3.  carefully determine if we are ready to go live on the TA Evaluation, what critical steps do we need to do first?

Wave N tasks

1.  '[**Sync TA Evaluations on Workbench →**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench)**' button** needs 'last synced N days ago'
2.  **Graduate Program Coordinator Identity :** if we change the email there, does that enable that account to access and control every aspect of the workflow and associated file?
3.  Provide more detailed instructions on the best way to go live on TA Evaluation using the app, Full Live Transition

Wave O tasks

1 **Sender:** Ben Marwick, Graduate Program Coordinator (UW Anthropology) : remove " TA Allocation"

2.  We need to be able run multiple End-to-End Workflow Status -\> Workflow Tasks concurrently. For example, I need to send out the call for applications while the TA evaluation workflow is still open with people in the middle of it. How to manage this?
3.  Editable Assignments (with Persistent GPC Notes) needs to show two years of TA assignments, e.g the current AY26-27, which we are in the middle of and doing evaluations and assignemnts, and a future AY27-28 that we are starting to recruit for. These should be grouped like AU26-WI27-SP27 and AU27-WI27-SP28, and not all in the same table. Maybe a view for 'current academic year' and 'next academic year'?
4.  get rid of the '**Where We Are Now'** box
5.  Maybe the 'now' indicator on the End-to-End Workflow Status table should be dropped, and the light text. Keep all rows same font colour, have a subtle 'in progress' indicator to show what is going on right now.
6.  check for duplicate spinners, prefer them on the button, not next to it
7.  can we do the entire TA evaluation process from the launch and workbench pages?
8.  Quarterly TA Slot Fill **shrink the graphics to take up less** vertical space (makes too much white space on the other boxes to the left), remove repeated content at the bottom of the Quarterly TA Slot Fill box
9.  Provide more detailed instructions on the best way to go live on putting out the call to grad students to submit TA applications using the app, Full Live Transition. I need a link to a form that I can email to the grad student email list, and breif instructions to them. I want to see this when I unfold '**Step 3: Collect Student Applications & Verify Funding'**

Wave P tasks

1.  In the table Editable Assignments (with Persistent GPC Notes) the borders of the little text boxes that have the names in them take up a lot of space. What are options for making the table more compact, click on the name to edit? without the text box buffer and border?
2.  We need a way to manually edit the status of all the rows in **End-to-End Workflow Status** how to toggle the 'in progress' on/off
3.  Need to see a spinner on the button '**Sync Continuing Roster from MyGrad '** while it's working through steps 1-2-3, and spinner on each numbered item there
4.  **Sync MyGrad IDs** box with steps 1-2-3 should have some colour design as the box for '**Sync Continuing Roster from MyGrad '** steps 1-2-3
5.  **Sync MyGrad IDs** also needs a spinner on the button
6.  'Review & Update Course TA Eligibility' needs a 'no changes needed' for all items, for the GPC view only
7.  what is the single source of truth for the ASE Appointment Document - PART I: Departmental Policies and Procedures for Academic Student Employee (ASE) Appointments ? the google doc? Ensure this is clear in the readme.md so a future GPC can find it to edit if they need to
8.  For '**Step 3: Collect Student Applications & Verify Funding In progress'** the '**Call for Student TA Applications (2027-28)'** should be above the three buttons in the unfold section
9.  **Go-Live Checklist: Opening the Call for Applications** should auto-update if the steps have been completed already, indicate with text "last synced N days ago'
10. When **Cycle Dates & Contract Starts** are saved
11. **End-to-End Workflow Status and Cycle Dates & Coordinator Identity** need to show the academic year that they are active for in the current view
12. Course Fill Rate & Click-to-Expand Ranked Applicants, current academic year, I see SP27 ANTH 377 and SPR28 BIO A 208. Problems: leakage from next academic year, and SP is wrong way to show spring. Diagnose and prevent from ever happening again
13. Gap column with -1 is confusing, what's a more intuitive way to show this? Add tool tips to describe
14. Editable Assignments (with Persistent GPC Notes) -\> I changed AUT26 ANTH 203 status from completed to active, clicked save, but then I shut and open the page and it shows completed. Saving is broken. Diagnose and prevent from ever happening again
15. Editable Assignments (with Persistent GPC Notes) **Actions column** needs a little delete icon or emoji to fully remove a row, if a course is cancelled or TA quits. Make the delete have an undo for 5 seconds after
16. Editable Assignments (with Persistent GPC Notes) **Actions column** all buttons should have identical styling
17. Editable Assignments (with Persistent GPC Notes) **Actions column** when any cell value has been changed on a row, change the 'save' button to bright red fill with thick pulsing border (make the pulsing border on the cell with the changed text equal thickness, much thicker than currently), black text

Wave Q tasks

1.  [**Committees ↗**](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/committee?id=2272201)goes to <https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/committee?id=2272201> but it should go to <https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/committee/index?id=2272201>
2.  'MyGrad Academic & Enrollment Record' I see stray HTML: Laada Bilaniuk, Doc Chair Apr 27 2022 \<BR/\>
3.  **Unified Per-Student TA & Graduate Record (GPC / Admin Only)**: show some red flags for overdue milestone or excess time in program, e.g. 37 / 27 ANTH 800 Credits should be all bright red and boldl; same for no advisor; if post-MA and no committee,
4.  Degree Milestones & Quantitative Progress needs a little spark chark in the empty space on the right showing OEA Adjusted Combined Median eval scores, height is score, x-position is year-quarter, gaps for quarters with no TA appointment, tool-tip tells course prefix, number, name and OEA value stating it is the . Goal is to be able to see any trends in
5.  Step 4 and 5 Resources should span full width of cell, no line breaks
6.  Save cycle dates did not save from last save. Diagnose and prevent from ever happening again
7.  When the TA opens their timesheet for the first time, put their name in the name field in the sheet
8.  Editable Assignments (with Persistent GPC Notes) : we don't need links to student transcripts here, remove those emojis
9.  Editable Assignments (with Persistent GPC Notes) : after clicking the delete, the button text should say 'undo' for five seconds before the row disappears
10. move this 'Key: 🟢 Course staffed · 🔴 Course needs TA · ⭐ Guaranteed funding · Hover any course code or chart bar for details Courses: 🟢 31 staffed · 🔴 1 open · last ranked today' down to same row as 'Editable Assignments (with Persistent GPC Notes)', keep in small, subtle and compact
11. In this table 'Multi-Year Guaranteed Funding & TA Teaching Timeline', what does it mean '★ Funded · Open', better to say 'Guaranteed Funding' in the cells
12. In 'Multi-Year Guaranteed Funding Ledger' how do we do the needed verification for "NEEDS_REVIEW"
13. I'm still seeing leaked HTML tags "Advisor: Melanie Martin, Advisor Apr 8 2026 <BR/>" on Unified Per-Student TA & Graduate Record Yesenia Navarro-Aguirre .Remove advisor name from top bar, since we already have it is already at MyGrad Academic & Enrollment Record

Wave R tasks

1.  remove all mentions of Tufte from the app
2.  on the Graduate Student Review Administration Roster update all buttons to show 'last updated N days ago' 3 Review & Update Course TA Eligibility confirm for all courses button needs a spinner
3.  No step 0, start with step 1 for current step 0
4.  Tidy this up and make the styles match : Step 4: Supporting Documents & Final Submission
5.  🔴 BIO A 206 has two rows and both red emoji, but there is a TA. Diagnose and prevent from ever happening again
6.  How can I add other emails to be able to access? Like in the 'Graduate Program Coordinator Identity' box a field for "Graduate Program Advisor" access, so I can put their email in and they can see all the pages same as the GPC. in the same box I want to add other emails, such as the chair or Graduate School staff who may need to see into our system.

Wave S tasks

1.  add a new row between steps 6 and 7 'mid-quarter check-in', use the details from this form, let the gpc name be filled by a variable, not fixed: <https://docs.google.com/forms/d/1TXlCeGKFrGUNbM5pS0gxIkfYyuIgfnHQ8L_Uz3JFK-Y/edit> and have the form as part of this app, and integrated to display the results in the Unified Per-Student TA & Graduate Record pages, and a table on the workbench page

Wave T tasks

1.  Step 7: Mid-Quarter Check-In: remove link to Legacy Google Form (Reference) ↗
2.  Step 7: Mid-Quarter Check-In: on unfold, show editable text of email that will send, similar to what we see for 'Call for Student TA Applications', to allow GPC to edit, then they can click the button to send it to everyone
3.  for the tables on Manual Edits, Funding Guardrails & Allocation Summary, if we filter the view, then trigger an action, like send emails, does the action occur only on those students in the filtered view? or all students? how to make this clear? How about update the numbers on the tabs when a filter is applied, and display a number on the button, e.g. 'Send Mid-Quarter Invites (20 students)' if there are 20 students in the table once a filter has been applied. because often we just want to apply an action to all students in one quarter, the current quarter
4.  Pinned Master Resources needs a link to the Roster app page

Wave U tasks

1.  in the offer letters, update the parser for PDFs so when we see '(Autumn – Spring)' read it as "Autumn, and Winter, and Spring"
2.  Course Fill Rate & Click-to-Expand Ranked Applicants replace needed-filled-eligible with tufte and Stephen Few -style bullet chart with detailed tool-tip that gives the numbers
3.  we need an elegent, simple, richly informative graphic like the student progress line at the top of the launch page, showing the steps of 'End-to-End Workflow Status' in a linear sequence, and subtle marker to show the current step for the current academic year and next academic year, evreything must have richly detailed tooltips with clickable links, maybe put it inline with the header 'Live Status Monitors' to keep the top of the page compact and information dense
4.  Where do we update the years? like when we need to start planning for the next academic year, where to edit that detail so it shows the update everywhere?
5.  What's the best way to add a new TA to an existing course, or add a new course and TA? Just add row to Workbench Editable Assignments (with Persistent GPC Notes) tables? Give me options and a recommendation

Wave V tasks

1.  Put the line for switching Academic Year Current Academic Year (2026-27-DRYRUN · AU26–WI27–SP27) into the header, compact and reduce the space that detail takes
2.  Implement Option C: Add a Lightweight + Add TA / Course Row Button Right Above Editable Assignments on Workbench
3.  Fully remove 'Guaranteed Funding Alert: 6 uncovered. Open Allocation Workbench to resolve.' from launch page
4.  on 'Manual Edits, Funding Guardrails & Allocation Summary ' we also want a tab that shows TA evaluations in a table, richly detailed, with expand row to see the full text of the eval, pulling from that workflow
5.  Course Fill Rate & Click-to-Expand Ranked Applicants \> fill & pool, rethink the scaling of the bullet charts, scale for each class, not the max in the whole set, full lengthshould be the number of needed TAs for that class of that row

Wave W tasks

1.  Move Current: 2026-27-DRYRUN (AU26–WI27–SP27) Next: 2027-28 (AU27–WI28–SP28) buttons up, inline with main header, e.g. 'GPC Launch Control Center '
2.  Course Fill Rate & Click-to-Expand Ranked Applicants \> fill & pool, rethink the sparkbar to show eligible pool, needed, and filled all in one viz, deeply study elegant and data-rich small viz concept from Tufte and Few to get ideas.
3.  I don't see any TA Evaluations in the table even though I know I can see some in the spreadhseet

Wave X tasks

1.  Move Signed in as [bmarwick\@uw.edu](mailto:bmarwick@uw.edu){.email} to the same row as UW ANTHROPOLOGY · TA ALLOCATION & ASE POLICY
2.  'Refresh Status · last refreshed just now' should be on the same row as 'GPC Launch Control Center' heading and AY buttons
3.  On workbench page, Editable Assignments (with Persistent GPC Notes), button '+ Add TA / Course Row' should have same styling as other buttons on that row
4.  combine key and values into one: Key: 🟢 Course staffed (31)· 🔴 Course needs TA (1)· ⭐ Guaranteed funding (25)· Hover any course code or chart bar for details
5.  Put 'Showing 40 of 40 assignment row(s)' on same row as key
6.  'Course Fill Rate & Click-to-Expand Ranked Applicants' Tie flag seems wrongly applied, carefully check it. confirm it's correct or not, and if correct, and explain why we see it so many times.
7.  Fill & Pool viz is nearly right, but 2/2 and 1/1 are the same length. They should not be: 1/1 should be half the length of 2/2. Good that we can see the bench as the full length, keep that. But each unit of the bar should be equally scaled, seems like that's not the case currently
8.  TA Evaluations -\> TA_RESPONSE_PENDING remove underscores and use sentence case for all values in Status & Dates
9.  TA Evaluations: if the evaluation is live, we want to see the due dates on the same row as the table title, and link to where we can adjust it
10. workbench page: delete Offers Sent, Double-Booked, replace with metrics on Mid-Quarter Check-Ins and TA Evaluations
11. Update email template for TA Evaluations to match the simple, elegant templates we are using for TA assignments
12. buttons for AY: Current Academic Year (2026-27-DRYRUN · AU26–WI27–SP27) Next Academic Year (2027-28 · AU27–WI28–SP28) should be on same row as very top row of text, eg UW ANTHROPOLOGY · TA ALLOCATION WORKBENCH & LIVE ANALYTICS and same on launch page
13. this banner 'DRY-RUN SAFE MODE ACTIVE (2026-27-DRYRUN): Outgoing emails redirect exclusively to [bmarwick\@uw.edu](mailto:bmarwick@uw.edu){.email} with CC stripped; Drive sharing and live TA Evaluation writes are blocked.' should include instructions on how to disable dry-run mode.
14. I tried to go live but saw this error: "Live promotion failed: Error: Target live cycle "2026-27" already has 42 assignment row(s). Pass overwriteExisting: true to replace them." how to proceed, give me detailed instructions.
15. Cycle Dates & Contract Starts, could we also put the TA evaluation dates in there, maybe read-only with tool-tip giving instructions on how to change? or better to make them editable and auto-sync same as the date fields in 'Step 8: Weekly Timesheet Reminders & TA Evaluations In progress' What's your recommendation?
16. remove the 'Quick-Add a newly admitted student' section and the 'Bulk paste incoming cohort CSV / TSV' section
17. the steps on 'End-to-End Workflow Status' Workflow Task are a mix of annual cycle and quarterly cycle tasks. Steps 1-5 are on an annual cycle, we just do them once per year, and steps 6-8 are quarterly, we do them every quarter, so three times per year. So having all these in one numbered list is confusing. Give me suggestions about how to make this more clear to the user so the page is easier to navigate and interact with

Wave Y tasks

1.  'Signed in as [bmarwick\@uw.edu](mailto:bmarwick@uw.edu){.email}' this should include a sign out text link
2.  launch page says 'READY FOR LIVE PUSH (Autumn 2026)' but workbench says dry-run still
3.  show TA evaluation due dates in Cycle Dates & Contract Starts as read-only rows with a tooltip and jump link to Step 8 (rather than duplicating editable inputs in two places).
4.  for Separating Annual Steps (1-5) from Quarterly Steps (6-8) do Option A: Two Grouped Sub-Sections Inside One Table

Wave Z tasks

1.  On the Unified Per-Student View we want a section at the bottom on 'Unsatisfactory Performance and Progress Documentation' that we can unfold to allow us to track and keep detailed records relating to <https://grad.uw.edu/policies/3-7-academic-performance-and-progress/> This has to be managed very carefully. We need to ensure we have extensive documentation and detailed decision recording and time stamps for all steps in chronological order. Make a plan where we can generate the emails for Academic Notification/Alert/Drop, record the full text of the emails in the app, record deadlines for resolution, track the status and deadlines on the top part of the page with a banner indicating the status, date to resolve, and countdown. This all needs exact word guidance from this page <https://grad.uw.edu/policies/3-7-academic-performance-and-progress/> to the GPC to ensure precise policy compliance. We need pop-ups like 'this is a potentially high-consequence action, please confirm you want to proceed.' before any emails are sent using this panel, clearly showing who will receive and who the sender is.
2.  If a student is on alert they are not eligible for a TA position, so connect the status on the unified per student view page to the TA eligibility processor.
3.  On the Unified Per-Student View we want a section 'GPA meeting log' that unfolds to show a panel where the GPA can record some notes about a meeting with the student. Include a prominant date stamp on the notes. These should be visible with most recent at the top. Make a plan for a way for the GPA to record TODO items within or near the note, then make a page that only the GPA can see that lists the TODO items recorded across all notes in all students, and a way to change their status to something like 'not started', 'in progress', 'completed', and a filter to show items with just one status. Present multiple options for doing this, and recommend the most user-friendly, simple and elegant option for someone who is a beginner computer user. We should also have the notes stored in a google sheet that is the single source version of truth in case the GPA cannot access the website.
4.  GPC Launch Control Center (2026-27) and Workbench should have a live indicator next to the page title, a subtle pulsing green traffic light emoji with a detailed tool-tip that includes instructions on how to switch to a dry run, eg. 'Live TA Evaluation System (TA_Evaluations)' 4a. Where ever we have an indicator that some workflow is live, add this same subtle pulsing green traffic light emoji with a detailed tool-tip that includes instructions on how to switch to a dry run
5.  graphic devices for Annual (A1–A5) and Quarterly (Q1–Q3) workflows need to be separate, omit connecting line between A5 and Q1 5a. tool-tips for these progress visual devices are stale, still shoe step numbers from table as it was before wave Y
6.  under 'Quarterly Operations' in the 'End-to-End Workflow Status ' table, add a row between Q2 and Q3 that is the 'instructor feedback on graduate students in courses' from here, and have it unfold with info and actions from here: <https://github.com/benmarwick/uw-anthro-web-helpers/tree/main/grad-progress-review-workflow>
7.  change 'Annual Cycle Setup' to 'Annual Cycle'
8.  under 'Annual Cycle' in the 'End-to-End Workflow Status ' table, add a row after A5 that is the 'annual review of graduate students' from here, and have it unfold with info and actions from here: <https://github.com/benmarwick/uw-anthro-web-helpers/tree/main/grad-progress-review-workflow>
9.  on the workbench -\> Editable Assignments (with Persistent GPC Notes) I see '🔴 Course needs TA (1)' but in the table I don't see any courses like this. Diagnose and prevent from ever happening again
10. on the workbench -\> Editable Assignments (with Persistent GPC Notes), when a filter is applied, the key should change to show the count in view e.g. 'Key: 🟢 Course staffed (14 in view, total of 31) 🔴 Course needs TA (0) ⭐ Guaranteed funding (25 in view, totoa of 25 )
11. on the workbench -\> Editable Assignments (with Persistent GPC Notes) the numbers in the key don't agree with the numbers in table title eg "Course Fill & Ranked Pool (12/32)" vs 'Key: 🟢 Course staffed (31)' , so they are off by one. Diagnose and prevent from ever happening again
12. in the table 'Course Fill Rate & Click-to-Expand Ranked Applicants' include a delete button following exactly the same way we have a delete button in each row of 'Editable Assignments (with Persistent GPC Notes)'
13. In 'Allocation summary' include at the bottom a table of every applicant with their status, if assigned, the full details of the assignment, if not assigned, a summary of what courses they are eligble to TA for, and where they rank for each one.

Wave AA

1.  A6: Annual Review of Graduate Students includes 'Open Student Roster & Launch' but this is for 'Q3: Instructor Feedback on Graduate Students in Courses' only, so remove it from A6
2.  all the buttons in the unfold for 'Q3: Instructor Feedback on Graduate Students in Courses In progress' need the same styling
3.  Open Read-Only Portal goes to 'page not found'
4.  For Z2, TA eligibility blocks on Academic Alert, Final Academic Alert, and Academic Drop only (allowing informal Academic Notification to remain eligible)
5.  Go on Option 1, and GPA Meeting Log + ?view=gpa-todos be accessible to both [agp-advisor\@uw.edu](mailto:agp-advisor@uw.edu){.email} and GPC_EMAIL, when the GPA clicks 'save note' and there are no TODO items, pop up a notifications "Please record any action items emerging from the meeting, or if there are none, put NA in the To-Do List below".
6.  Ignore TODO items with NA in the ?view=gpa-todos list, ensure this list has the student's name which links to their unifief view page, and a link direct to their MyGrad page also
7.  When the GPA starts typing in the Meeting Note text box, make the 'Save Note' button red and pulsing like we do on the workbench -\> Editable Assignments table, exactly the same. If they try to leave the page with unsaved note text, pop up a box that reminds them to save.
8.  on united student view page, the OEA Adjusted Combined Median (ACM) chart should show one bar per quarter (course), not combine multiple quarters into a single year bar 9 implement Z1

Wave AB tasks

1.  'Course Fill Rate & Click-to-Expand Ranked Applicants' -\> 'Assign to Slot' needs more options 'move from assignment to waitlist', and 'remove from this course', because we often manually rearrange students as we get new information that the application process does not collect.
2.  When there is a change in student status in the 'Assign to Slot' column, we need a popup to record a note giving the reason for the change, and a little note icon next to that student's row, only for that quarter, so we can easily inspect the record of decisions about their assignment.
3.  All of these decisions about student assignments need to be version controlled, so we can find when and who they were made
4.  when there is a change in the 'Assign to Slot' column, make the 'Assign' button red and pulsing like we do on the workbench -\> Editable Assignments table, exactly the same.
5.  Unified per student record: remove number before headings e.g. "1. Eligibility Status, Availability & Qualified Part II Courses",
6.  Group all TA elgibility and activity related info into one consequtive set of headings, so combine : Eligibility Status, Availability & Qualified Part II Courses , Multi-Year Guaranteed Funding Ledger, Prior 10-Year UW Anthropology TA History, Multi-Year Guaranteed Funding & TA Teaching Timeline
7.  Put GPA Meeting Log directly below 'Degree Milestones & Quantitative Progress' and before the other headings.
8.  Put the little triangle 'click to unfold' that we see on 'Availability & Notes (AU: YES · WI: YES · SP: YES)' also on GPA Meeting Log and Unsatisfactory Performance and Progress Documentation (keep this at the very bottom)
9.  Give me suggestions to ensure contents in the 'Meeting Note' box is never lost. For example, can we auto-save and give a little save status message? Can we prompt to save when the 'Meeting Note' box has some content and then loses focus? This box will be used by someone who does not like computers, so we have to make it effortless to add content without thinking about\
10. To-Do List -\> the date field, needs a header to say what this is, 'Complete task before' or something like that to nudge the user about how to use it
11. I added a meeting note to a student, but don't see anything on the 'GPA Meeting To-Do List' after refreshing. Diagnose and prevent from ever happening again
12. In this banner 'FUNDING GUARDRAIL ALERT: 8 uncovered funded student-quarter(s): Abigail Harward ⭐ (WIN27: UNASSIGNED); Jonathan Chu ⭐ (AUT26: UNASSIGNED); Leimamo Wase ⭐ (AUT26: UNASSIGNED); Leimamo Wase ⭐ (SPR27: UNASSIGNED); Zdena Porras ⭐ (WIN27: UNASSIGNED); Ben Marwick (Test) ⭐ (AUT26: UNASSIGNED); Ben Marwick (Test) ⭐ (WIN27: UNASSIGNED); Ben Marwick (Test) ⭐ (SPR27: UNASSIGNED)' I have a bunch of test subjeccts, guide me on how to remove them from the all

Wave AC tasks

1.  'Parse OEA PDFs for per-quarter bars' doesn't seem to work, if it fails, give the user a message why (e.g. 'no PDFs found')
2.  'Multi-Year Guaranteed Funding Ledger' needs instructions on how to manually edit in the spreadsheet in case there is a complex change needed, or to undo a verification click'
3.  In this row: "Active Cycle Verification: MISMATCH Quarters: AU, WI, SP · Offer Letter PDF" we need to see a link to the spreadsheet where we can manually edit the details"
4.  In case of Zdena Porras, her offer letter says the funding starts in 2022-23, but the 'Multi-Year Guaranteed Funding Ledger' shows it starting in 2021-22. Diagnose and prevent from ever happening again
5.  each GPA note needs an upload document tool, for example to archive committee signature forms. The file must be associated with a note. Ensure a file upload always has note with content.
6.  Implement layers 1, 2, and 3 for GPA notes
7.  Make a plan to add a Workflow Task to Annual Cycle 'Advisor/Committee audit' where we will have a workflow that checks all grad students (on leave or active) to see if they have a faculty advisor name registered on MyGrad, and if they are post-MA, have an active committee registered on MyGrad (no false positives from disbanded committees). For those students without, we want to send them an email like this, ready to send to grad student and faculty email lists, present the draft to the user in the page, ready to copy-paste: "Hello PhD students and faculty in the Anthropology Department,

I am writing as the Anthropology Graduate Program Coordinator as part of a routine check on our program milestones, specifically regarding PhD Chairs and Supervisory Committees.

Our departmental policies require students to have a chair and formal committee structure in place well before the General Exam to ensure consistent mentorship.

A routine review of MyGrad records indicates that several graduate students currently lack an advisor/chair and/or formal committee. These are vital to ensuring that every doctoral student has the structural support and diverse faculty mentorship required for their research.

If you are a PhD student at any stage in your program, here's what you need to do:

- Verify: Please log in to your MyGrad portal this week to ensure your Advisor is listed, and if you are past the deadline for your program to have a committee formed, ensure that your Doctoral Supervisory Committee is listed.

- Update: If your records are incomplete, please confirm with relevant faculty that they consent to serve, then email the names (and your GSR choice) to [agp-advisor\@uw.edu](mailto:agp-advisor@uw.edu){.email} so we can update your MyGrad record.

If you are a faculty advisor of a PhD student: please check with your student to confirm they have officially registered your on MyGrad as their advisor. Make it a high priority to help them form and register a committee if they are overdue.

To maintain compliance with Graduate School Policy 3.7, students who remain past these departmental milestones by the end of this quarter will be considered to be making unsatisfactory progress and will receive a formal Academic Notification in the next quarter. This is an administrative step to ensure all doctoral students are properly supported by the committee structure required by department and university policy.

Per Graduate School guidance, the GPC, GSA, and Department Chair remain available to assist students and advisors in the search for potential committee members if they are experiencing difficulties in committee formation. We want you to succeed, and we are here to help.

Thank you for your cooperation in ensuring our program records are accurate and that we are in compliance with university milestones." Make a plan for how we can integrate this workflow into the Unsatisfactory Performance and Progress Documentation log in the Unified Per-Student TA & Graduate Record 8. I did a test run, got this email '[TA Allocation] Action Needed: Complete TA Job Description — ANTH 377 (WI28)', click on the link on the email, and page says 'Error: Job Description link not found.' Diagnose and prevent from ever happening again. If instructor has already filled out the form, show that view of the completed form with message 'form completed on [date]' 9. On the Unified Per-Student TA & Graduate Record, no folding for GPA Meeting Log and Unsatisfactory Performance and Progress Documentation (UW Policy 3.7)

Wave AD tasks

1.  rename 'End-to-End Workflow Status' to 'GPC Task Table'
2.  Explain how some tasks get a ✓ mark, ensure the tool-tip describes why it does or does not, and what we need to do to get it.
3.  Remove the list of links directly below "Click any task step above (▸) to view description, resources, actions, and status breakdown graphic." because we have them all at the very bottom of the page (ensure that we do)
4.  'A5: Rank, Review & Send TA Offers' tells students only that they have a TA assignment, not the specific course and instructor. We need a new step in the Quarterly Operations, before Q1 (do not call it Q0), where students are notified of their specific course assignemnts with the course name and insrtructor name. Carefully split this workflow out of A5 so it simply informs students of their appointments for the coming year, then Q1 is a quartely step that follows up with the message telling the specific course/instructor. We currently have the email template for this in place, but it needs to be moved from an annual operation to a quarterly one. Make a plan for this modification, present options, and recommend the most efficient and simple implementation.
5.  Implement AC7 plan for Advisor & Committee Audit, but make it A1 and renumber all others, "Post-MA" should trigger on UW MA/MS on record or Year 3+ PhD

Wave AE tasks

1.  implement AD4 Option A
2.  On tool-tips for the GPC Task Table, put the tick mark detail below the basic description of the task for all tasks.
3.  A1: Advisor & Committee Audit: look on <https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=2499218> for advisor name and look on <https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/committee/index?id=954769> for committe formed/not yet
4.  Many false postives in the 'Advisor & Post-MA Doctoral Committee Audit', Diagnose and prevent from ever happening again
5.  Any communication regarding policy 3.7 should also cc [agp-advisor\@uw.edu](mailto:agp-advisor@uw.edu){.email}
6.  explain how to fix wave_d.test.js:401 from my pre-existing edit to ta-allocation-workflow/README.md.
7.  move 'Attach Document to This Note (optional — e.g. committee signature form)' up to be inline with Meeting Date
8.  put 'autosaving draft' and 'Saved automatically at 7:09 PM' directly next to and on the same line as 'Meeting Note'
9.  Now that we have the nice 'Any follow up to-do items' notice, hide the below 'Action item (type NA if none) Complete task before (optional)' unless '+ Add a To-Do' is clicked
10. How can we improve th OEA parser? we want to get all the median values from <https://drive.google.com/file/d/1l4shNDfwN2B3RhwuiJa7Gx1UpGnMHMAK/view>, but clicking the button returns "Read 1 OEA PDF(s), but no UW OEA Adjusted Combined Median (ACM) score block was recognized (the PDF may be a scanned image or non-OEA document)." Some forms have ACM, other just have median, near text 'Overall Summative Rating'. Make a plan for the parser to be more robust.
11. on Unified Per-Student TA & Graduate Record we see 'MyGrad Advisor / Chair Ben Fitzhugh, Doc Chair Oct 22 2026' but 'Committee Formation Advisor: No'. The second entry is wrong. Diagnose and prevent from ever happening again
12. Propose a plan to edit/hide/delete GPA Meeting Notes. It should not be easy, but have protections, version control, and confirmation requests.

Wave AF tasks

1.  Fix wave_d.test.js:401 (AE6) using Option 1
2.  execute the plan for AE10a, do the 4-part upgrade
3.  execute the plan for AE11, do the 3 part plan
4.  these buttons Open Review & Release Queue ↗ Open Roster & Course Feedback Setup ↗ Open Read-Only Portal ↗ should all be on one line, first button should be 'open roster' to start the process
5.  '2. Launch Pending Evaluations' button style should be same as other buttons on that panel
6.  I want to go live on 'A5: Collect Student Applications & Verify Funding' and 'Q3: Instructor Feedback on Graduate Students in Courses'. Are we ready? What's blocking? What do we need to do to ensure those workflows succeed on their first live round?
7.  On the roster page: apply the same design concepts from the Launch page to make better use of the title bar and white space generally. All courses get a tool-tip with their full title, all student names get a link to their unified view. All buttons get a spinner while the action is completing. All actions give clear confirmation message of completion or failure

Wave AG tasks

1.  Roster & Course Feedback Setup -\> 'Instructor pages this quarter' table and 'Check before launch' tables can be combined, move status and add co-instructor from 'Instructor pages this quarter' to 'Check before launch', then delete 'Instructor pages this quarter'
2.  Students.Advisor_Emails is blank for all 41 students -\> how to auto-populate these from MyGrad?
3.  GPA Meeting Log has two buttons for adding todo: '+ Add another To-Do' '+ Add a To-Do'. Diagnose and prevent from ever happening again
4.  explain in detail how to ' Switch ACTIVE_CYCLE_ID to 2027-28', can I do this on the launch page?
5.  A1: Advisor & Committee Audit -\> fix false positives, e.g. Emily Roberts flagged
6.  GPA Meeting To-Do List -\> include manage note button on the notes in this view
7.  Unified student view -\> OEA Adjusted Combined Median (ACM) box -\> include link to PDF of evals
8.  Unified student view -\> OEA evals parsing failed for Zdena Porras. Diagnose and prevent from ever happening again
9.  Degree Milestones & Quantitative Progress -\> graphic element should show 'Advisor' between entered and MA, details read from student page on MyGrad, e.g. <https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=2499218>

Wave AH tasks

1.  Exactly where is ' Setup / Repair Sheet Schema' in the the spreadsheet menu? I see nothing matching that
2.  Look at \~/.gemini/antigravity-cli/brain/7b29abfe-9481-4caf-bb01-a79e6a84ba0f/grad-workflows-audit.md and fix all the most urgent findings, including Biggest wins for people who dislike computers ; ensure visual styling stays consistent. We will proceed with using personal faculty ownership ; move GPA Meeting Notes, GPA To-Dos, and Policy 3.7 notices grad-progress-review-workflow so academic advising stays separated from paid ASE employment records
3.  build one-click auto-populate tool on ?view=roster to Auto-Populate Students.Advisor_Emails
4.  add a guarded Set as Active Cycle button inside Cycle Dates on ta-allocation-workflow/app/LaunchPage.html with a confirmation modal showing what ?view=apply will point to

Wave AI tasks

1.  Degree Milestones & Quantitative Progress -\> some overlap in text in this panel, move ANTH 800 CREDITS device beneath program progress line, OEA Adjusted Combined Median (ACM) bar chart x-axis labels on two rows to prevent overlap
2.  issue with promoting a student from waitlist to slot #1 on 'Course Fill Rate & Click-to-Expand Ranked Applicants', for WIN 27 ANTH 215, I saw this message:

Record Assignment Status Change & Reason Close Student: Kelly Van Acker Quarter & Course: WIN27 · ANTH 215 Action: Assign to Slot #1 Reason for this decision \* Recruited by BM because other eligible candidates declined Could not save decision: Error: courseCode, quarter, and taEmail are required to update candidate status. Saved to Assignment_Decision_Log with timestamp, actor, and version number. Cancel Confirm & Record Decision

Diagnose and prevent from ever happening again

3.  for WIN27 ANTH 361, the same student, Leimamo Wase, appears twice! Diagnose and prevent from ever happening again
4.  I tried to promote Zdena to slot 1 of ANTH 377, clicked 'assign' and typed a message, but the change was not visible on refresh, she is not shown as Assigned Slot #1 [PROPOSED]. The notes are recorded, but the status change is not visible in the table. Diagnose and prevent from ever happening again
5.  Unified student view, put the Open OEA PDF button on the same line as the 'Parse OEA PDFs for per-quarter bars' button
6.  Check our three readmes for stale details and make a plan to update them, ensuring no repeated content

Wave AJ tasks

1.  On the launch page I have toggled AY27-28, I click 'A5: Collect Student Applications & Verify Funding' then 'Open Student Application Form' but form date at the top says 'Teaching Assistant Application (2026-27)'. But I'm expecting it to say 'Teaching Assistant Application (2027-28)' to match the setting on the launch page
2.  'A5: Collect Student Applications & Verify Funding' buttons need same styling
3.  'Teaching Assistant Application' -\> 'Step 4: Supporting Documents & Final Submission' page needs to ask to upload offer letter with details of guaranteed funding, if relevant, and if we don't already have one for that student. If we already have one, don't show that upload box
4.  'Teaching Assistant Application' -\> 'Step 4: Supporting Documents & Final Submission' delete mention of Unofficial transcript
5.  give me detailed instructions to sign into the gsheets CLI
6.  A5: send Automatic Email Confirmation to Students After Submitting
7.  I clicked 'Set 2027-28 as Active Cycle' and then had to refresh the page to see the change. Can we get an auto-refresh here?
8.  can we get a click on the year buttons in the header, e.g "AY: Current: 2026-27 (AU26–WI27–SP27) Next: 2027-28 (AU27–WI28–SP28)" to do the same as clicking on ''Set 2027-28 as Active Cycle', is that a good idea?
9.  fix the code rough edges before launch/

Wave AK tasks

1.  Can we omit 'Seniority (ASE Part I-A-4)' from 'Step 1: Applicant Profile, Standing & Guaranteed Funding' since we can automatically get that from MyGrad? Can we do this reliably as part of the workflow?

Wave AL tasks

1.  Roster & Course Feedback Setup. -\> "Sync MyGrad snapshots from the Launch Hub if students are missing snapshots." can this text include the link that does the actual sync? Or link to the eaxt launch step where we see the sync button?

Wave AM tasks

1.  GPA Meeting To-Do List, Need to show names with mygrad status 'inactive' also
2.  filter and sort all columns on GPA Meeting To-Do List
3.  Unified Per-Student TA & Graduate Record -\> move 'switch student' to be on the same line as the student's name
4.  GPA Meeting To-Do List -\> manage button menu not visible when only one item in list
5.  Confirm that the GPA can log in and read and write the GPA Meeting To-Do List and Unified Per-Student TA & Graduate Record with their UW net id
6.  where can I view the applications coming in while this task is in progress "A5: Collect Student Applications & Verify Funding? On the workbench I want a tab to the left of "Assignments" that shows a table of applications received, one row per student, richly detailed with all info available on unfold or tool tip In progress""

Wave AN tasks

1.  A5: Collect Student Applications & Verify Funding In progress -\> 'View Incoming Applications on Workbench' button should take us directly to Applications tab on Workbench
2.  A6: Rank, Review & Send Annual TA Offers should have a button that triggers the action from ta-allocation that moves students from the Applications tab to the Assignments tab, follow the script that we already have. Make a plan for the best way to engage the filtering and ranking process to automatically assign students to courses according to the rules in the ASE document that we have encoded in the script.
3.  Unified Per-Student TA & Graduate Record -\> remove 'ACTIVE' from header banner, we already see it below in 'MyGrad Academic & Enrollment Record'
4.  Graduate Student Directory needs to show 'inactive' students
5.  GPA Meeting To-Do List -\> task status is 'completed' but still see '1 active To-Do(s)' on meeting note todo status. Diagnose and prevent from ever happening again

Wave AO tasks

1.  on ' Unified Per-Student TA & Graduate Record' put a link to the GPA student list and todo page to the right of 'switch student' , remove '← Student Directory' button from the button row
2.  there is no mygrad inactive student list. We have to go to <https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14> and then click the filter icon 'Choose Status to Display' in the 'ENROLLMENT STATUS' items, click 'Inactive' and 'Enrolled last quarter, not enrolled or on-leave this quarter', that's how we see inactive students. Make a plan to get those into our app.
3.  Implement AN2 plan
4.  whereever there is a 'mismatch' flag, have a tool-tip give the specific detail, and describe what to do to resolve it.

------------------------------------------------------------------------

## UX Improvement Plan (Waves AP to AU, agreed 2026-12-08)

Covers all three apps (TA Allocation, Graduate Review, TA Evaluation). Based on a code-reading audit of the interface pass deployed on 2026-12-08. One wave at a time: finish, run local tests, show the diff and a browser checklist, wait for go-ahead, then deploy.

Decisions that apply to every wave:

- Routine view serves both the Graduate Program Coordinator and the Graduate Program Advisor without turning on Advanced.
- Role name: "Graduate Program Advisor", always spelled out, never "GPA", "GSA" or "administrator". Grade average is written "UW grade average".
- Page names: Launch, Workbench, ASE Document Editor (bar label "ASE Editor"), Students, Advising To-Dos, Roster, Release, Annual Review. Per-student notes are "Advising Meeting Notes"; an item is a "to-do".
- People see "academic year 2027-28" ("live academic year" / "planning academic year" on staff pages). "Cycle" stays only in the spreadsheet.
- Task codes A1 to A7 and Q1 to Q5 appear only in the Launch task table. Other pages use plain names with a small "Launch task Q1" link back. TA-0 / TA-1 / TA-2 move into tooltips.
- Risky controls stay in Routine but each needs a confirmation naming the student or course and the effect, with undo or restore where the code allows.
- Admin pages first; participant pages last.

Wave AP tasks (fix defects and access in the deployed pass)

1.  DONE 2026-12-08: top bar links and "Switch to active cycle" open in the top window (`target="_top"` in `renderTaAdminNav_` and `renderGprAdminNav_`). DONE IN CODE 2026-12-08 (Part 2; tests in tests/wave_ap2.test.js; deployed 2026-12-08 as TA Allocation @58 and Graduate Review @45): the ASE editor's header link and post-publish card link, the Self-Test "Back to Launch" link, and links inside toasts now open in the top window. The sandbox page's Launch link already opens a new tab. A scan of every `<a>` tag on the 12 TA Allocation pages and the Graduate Review to-do page (including tags that span lines) finds only same-page `#` links without a target.
2.  DONE 2026-12-08: all 8 already failed before the interface pass (commit 6d90ca4). Two were Windows line-ending artefacts (fixed with tests/\_normalize-eol.js); six were stale assertions from earlier waves. No regression found; the #checkins and #evals deep links still work. Original item: Reconcile the 8 failing TA Allocation suites (wave_aj, wave_e, wave_g, wave_l, wave_p, wave_q, wave_s, wave_v). For each, decide whether the test is stale or the interface pass removed something by mistake (for example the `#checkins` and `#evals` tab deep links, and the spinner on the MyGrad sync button), and fix whichever is wrong.
3.  DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): Launch: errors never show after the first good load because `#globalBanner` gets inline `display:none` (LaunchPage.html:3887). Clear it whenever the banner is given a class.
4.  DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): TA application: "Save Draft" on a submitted application sets Status to DRAFT and drops the student from ranking (StudentAppService.gs:1778, 2865). Never demote SUBMITTED; label the button "Save changes" and show "Submitted on [date]".
5.  DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): Student profile, Policy 3.7 "Mark Resolved": Cancel ("Record Only") or Escape on the second dialog still records the resolution (StudentProfilePage.html:3606). Add a real cancel, require a note, and stop defaulting a new action to "Academic Alert".
6.  DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): Workbench: unsaved row edits are dropped when the table is filtered, sorted or reloaded, and sends use saved data (WorkbenchPage.html:3082). Keep edited values in memory across redraws; block or auto-save before any send; name the TA and course in send confirmations. Also done: only the fields a person changed are remembered and saved (so a later save cannot write back a stale instructor or status); check-in invites, annual offers, and the push of assignments to TA Evaluations wait for a save; "Save all" keeps the edit of any row the server could not save and names it; an edited row that no longer exists is dropped with a notice. Not covered, on purpose: launching evaluations and single evaluation reminders (they are built from the evaluation rows, not the assignment rows).
7.  DONE IN CODE 2026-12-08 (Part 2; tests in tests/wave_ap2.test.js; deployed 2026-12-08 as TA Allocation @58 and Graduate Review @45; the note functions in StudentProgressService.gs are kept because the student profile page uses them; `getGpaTodosPageData`, `quickAddGpaMeetingNote` and `updateGpaTodoStatus` no longer have a page that calls them and are left in place for now). Original item: Setting name typo `GRAD_REVIEW_WEBAPP_URL` (EvaluationBridge.gs:1916, StudentProgressService.gs:2646) sends profile and directory to-do buttons to the old copy. Fix, then retire the TA Allocation copy of the to-do page: carry its overdue-row highlight to the Graduate Review copy, make `?view=gpa-todos` in TA Allocation forward there, delete `ta-allocation-workflow/app/GpaTodosPage.html`.
8.  DONE IN CODE 2026-12-08 (Part 2; tests in grad-progress-review-workflow/app/tests/wave-ap.test.js; deployed 2026-12-08 as TA Allocation @58 and Graduate Review @45): Advising To-Dos (Graduate Review): "Show hidden notes" is Advanced-only although Hide promises recovery there (GpaTodosPage.html:614). Show it in Routine.
9.  DONE IN CODE 2026-12-08 (Part 2; tests in tests/wave_ap2.test.js; deployed 2026-12-08 as TA Allocation @58 and Graduate Review @45; the queue shows in Routine with only the legacy import kept Advanced; the go-live tools show in Routine while Safe Mode or a dry-run year is on, and are Advanced otherwise): Launch A5: "Open Funding Ledger Queue" and `?section=fundingledger` open an Advanced-only card (LaunchPage.html:1706, 2742). Make the queue reachable in Routine. Same for the Safe Mode banner's "Promote to Live" link.
10. DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): Launch: typed dates and identity fields are overwritten on refresh (`isDatesDirty` is set but never read). Preserve unsaved inputs, the two email drafts and the Q5 quarter picker across refreshes.
11. DONE IN CODE 2026-12-08 (Part 2; tests in grad-progress-review-workflow/app/tests/wave-ap.test.js; deployed 2026-12-08 as TA Allocation @58 and Graduate Review @45; Import asks only when it will send late invitations; a release stops if a synthesis cannot be saved): Roster: "Add co-instructor", "Re-send", "Return to the instructor" and Import (late invitations) send email with no confirmation. Add confirmations that name the recipients. Auto-save synthesis text before "Release records".
12. DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): Student profile "Graduate Review Academic Progress" card: coordinator only, with the Graduate Review recusal rule, and never for the Graduate Program Advisor or extra admins (EvaluationBridge.gs:1685; today it shows unchecked and unreleased course feedback to every admin).
13. DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): Mid-quarter check-in wording becomes "Only the Graduate Program Coordinator and Graduate Program Advisor see your responses"; extra admins lose access to response text (MidQuarterCheckInPage.html:426, 564; MidQuarterCheckInService.gs:539, 727). Launch only counts check-ins, and now blanks their text where the tab is read (LaunchService.gs).
14. DONE IN CODE 2026-12-08 (Part 1; tests in tests/wave_ap.test.js; deployed 2026-12-08 as TA Allocation @57): Staff opening a participant's personal link (offer, mid-quarter check-in with token, job description): show a "You are viewing as staff, not as [name]" banner with a link back to Launch; actions need a confirmation naming the person and are logged as done by staff.
15. DONE IN CODE 2026-12-08 (Part 2; tests in grad-progress-review-workflow/app/tests/wave-ap.test.js; deployed 2026-12-08 as TA Allocation @58 and Graduate Review @45; the split is computed on the server from the same rules that send the comments): Release: keep the rule that returned, unrevised comments go to the student only, but spell out the split in the bar and the confirmation (checked: student and advisor; returned and unrevised: student only; not enough contact: not sent).
16. DONE IN CODE 2026-12-08 (Part 2; tests in tests/wave_ap2.test.js; deployed 2026-12-08 as TA Allocation @58 and Graduate Review @45; the same check runs on all three Publish buttons: editor, Launch and the ASE Document page; the editor now publishes the year being viewed, where before it published the active year): ASE Document Editor: Publish asks for confirmation; when requests are pending or coverage gaps exist it lists them and needs "Publish anyway". Fix the Launch anchor (`#task_openApplications` matches nothing).

Wave AQ tasks (one top banner and shell)

1.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46): One banner on every admin page in both apps: three always-visible labelled groups (TA ALLOCATION: Launch, Workbench, ASE Editor; STUDENTS & ADVISING: Students, Advising To-Dos; GRADUATE REVIEW: Roster, Release, Annual Review), Advanced toggle, one account chip with Sign out and Switch account.
2.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46). TA Allocation pages show quarter and week, a "TA evaluation window open" flag (shown exactly when Launch's header shows its "Eval Window" chip), the academic year viewed with Live or Safe Mode, and the nearer of that year's "Faculty review due" and "TA applications due". Launch and Workbench can change year without reloading, so their data carries a fresh strip and the page swaps it in. Graduate Review pages show quarter and week, a "Course feedback open" flag, and the nearest of course feedback due (this quarter and the next) and the annual review due dates (student reports, advisor reviews, letters). Each app shows only its own dates; no counts. Original item: Status strip under it: quarter and week (with a flag when a feedback or evaluation window is open); academic year viewed with "Live" or "Safe Mode (emails go to coordinator only)"; the single nearest deadline with days left. No counts.
3.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46): Remove what the banner replaces: the second "Signed in as", the repeated academic year in headings, the separate Advanced banner band, page headings that are not the page name (Workbench, ASE Document Editor).
4.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46). Limit: TA Allocation pages cannot tell who may use Graduate Review pages (those roles are set in Graduate Review's code), so they hide no Graduate Review links; Graduate Review pages hide TA Allocation links using the shared Settings sheet. Original item: Hide links a person's role cannot use. Gate Roster, Release and Annual Review in Graduate Review `doGet`. One "not available to your role" page in both apps naming who to contact, with Switch Account. Add a role check to `alertTracker`.
5.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46). `SENT` now reads "Invited" in TA Allocation (was "Invite sent"). Original item: Keep the banner code identical in both apps with a parity test (same links, tooltips and wording); one shared status-label map (`uwHumanStatus`) with the same labels in both.
6.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46): Advanced is remembered per person on the server in each app and passed in links between the two apps.
7.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46). Graduate Review hub: Roster for the coordinator and administrators, Release for the alternate reviewer. Original item: Admin landing: bare app addresses send staff to Launch (TA Allocation) or a role-appropriate hub (Graduate Review) instead of a participant page; participant pages give staff a way back.
8.  DONE IN CODE 2026-12-08 (tests in ta-allocation-workflow/app/tests/wave_aq.test.js and grad-progress-review-workflow/app/tests/wave-aq.test.js; deployed 2026-12-08 as TA Allocation @59 and Graduate Review @46) (the banner is full width with a fixed 20 px left edge on every page): Seen live 2026-12-08: the banner's left edge moves between pages (about 190 px in on Launch, about 385 px on Roster). Give the banner one fixed width and alignment on every page.
9.  IN PROGRESS. Step 1 DONE 2026-12-08 (deployed as TA Allocation @60): a staff-only load-timing readout on Launch and Workbench, shown when the address ends with `&timing=1`. First readings: Launch waits about 19 s for its data (16 s on the server; 27 tab reads take 8 s, 13 of them repeats of a tab already read); Workbench about 15 s (12 s on the server; 21 tab reads take 8 s). Both pages already draw the banner and placeholders while they wait. Step 2 DEPLOYED 2026-12-08 as TA Allocation @61, and measured: NO MEASURABLE GAIN. Three loads of each page before and after: Launch server work 16.0, 18.9, 11.6 s before and 16.9, 15.4, 10.7 s after; Workbench 12.4, 8.9, 7.0 s before and 9.8, 15.9, 15.3 s after. Reusing Settings and Cycles works (the readout marks them "reused"), but the first read of each tab still takes 300 to 800 ms however few calls it makes, so the cost is per tab touched (about 20 per load), plus the other spreadsheets, plus about 3 s between the server finishing and the page receiving its data (the data is about 125 KB). Load times also swing by several seconds from one load to the next. What was built (tests in tests/wave_aq.test.js): while Launch or Workbench load, a tab is read with two calls to the spreadsheet where it took six, Settings and Cycles are read once and reused (a copy is dropped as soon as anything takes that tab's sheet to write to it), Graduate Review is opened once, and the readout also lists the other spreadsheets opened and the size of the data sent. Every other caller of `readTabObjects_` reads as before. Not done, and for the user to decide: keeping the course forecast or other spreadsheets between page loads (a page could then be a few minutes out of date), and trimming the data sent to the browser (about 3 s of each load is spent outside the server's own work). Original item: Seen live 2026-12-08: Launch and Workbench take 14 to 16 seconds or more to load. Show the banner and a page skeleton at once, then fill in; measure which server reads are slow before changing them.

Wave AR tasks (names and wording)

Delivered in four parts, each reviewed before it goes live: Part 1 Launch and ASE Document Editor; Part 2 Workbench and Students; Part 3 Graduate Review pages and Advising To-Dos; Part 4 participant pages, emails, TA Evaluation and the READMEs. Decisions for this wave: a dry-run year is called a "test academic year" (an id ending in `-DRYRUN` reads "2027-28 (test)"; the status strip reads "Test academic year 2027-28"); Routine says what to do in plain words and the exact setting, tab or column name shows only in Advanced.

Part 1 DONE 2026-12-08 (deployed as TA Allocation @62 and Graduate Review @47; tests in tests/wave_ar.test.js; 43 assertions in 23 older suites re-pointed to the new wording). Covers items 1, 3 and 5, and item 2 in part (the status codes Launch shows; INVITED, REVIEWED, INSTRUCTOR_PENDING, REJECTED and EXEMPT are not in the shared map yet because neither page shows them), on Launch, the ASE Document Editor, the banner's year wording, and the error and readiness messages those two pages show from LaunchService.gs, EvaluationBridge.gs, SheetAdmin.gs and the promote-to-live checks. The shared block gained `uwYearName` / `uwShellYearName_`, `uwAdvNote` and seven status labels, so Graduate Review deploys with it. Three ways to keep a technical name for Advanced: a `uw-adv-only` span, a `data-tip-adv` tooltip attribute (TA Allocation tooltips only so far; Graduate Review's tooltip code needs the same in Part 3), and `advNote()` for messages. Not done in Part 1: item 4 on Launch (task codes, the A. to D. tool letters and "Step 1" numbering remain side by side; Refresh, Refresh Audit and Re-check Freshness remain separate labels). Left for later parts: the announcement and audit-notice drafts, the mid-quarter email template, Safe Mode email notices, the spreadsheet menu, LegacyDryRunImporter errors other than the promote checks, the Workbench Safe Mode banner and "Other cycles", "Publish Snapshot" on the ASE Document page, and setting notes and audit-log text written to the spreadsheet.

Part 4 (participant pages, emails, TA Evaluation, READMEs and Part 1 leftovers) DONE 2026-12-09 (deployed as TA Allocation @68, Graduate Review @51 and TA Evaluation @21; tests in `ta-allocation-workflow/app/tests/wave_ar4.test.js` [6] and `grad-progress-review-workflow/app/tests/wave-ar4.test.js` [3]; 9 older wording assertions across 7 TA Allocation suites [`wave_ac`, `wave_aq`, `wave_ar`, `wave_c`, `wave_h`, `wave_j`, `wave_m`] re-pointed; all 51/51 TA Allocation suites and 31/31 + 193/193 Graduate Review tests pass). Checked in Chrome (strictly read-only, 0 app JS console errors) on all three `@HEAD` test addresses before deploying (`?view=ase-doc`, `?view=apply`, `?view=faculty-update`, `?view=mid-quarter-checkin`, `?view=launch`; `?view=student`, `?view=advisor`, `?view=roster`, `?view=release`, `?view=program`; TA Evaluation bare `/dev` error view). That browser check caught and fixed two small issues before deploying: legacy `IMPORTED` rows in `AseDocPage.html` Version History now map to "Imported" (with a sentence-case fallback for any unknown code), and `ErrorView.html` no longer double-encodes `mailto:` subjects under Apps Script URI auto-escaping. Not exercised in browser because no active rows existed for the test account: `OfferConfirmPage`, `JobDescriptionPage`, `TaEvalSandboxPage`, `FeedbackForm`, `Index.html` review stages, `Home.html` coordinator view, and `CompletedView` (all covered by local tests). What was built:

- Shared status map (`WebApp.gs` in both TA Allocation and Graduate Review, kept byte-identical): changed `NEEDS_REVIEW` to "Needs coordinator verification" and added `INVITED`, `REVIEWED`, `INSTRUCTOR_PENDING`, `AWAITING_TA_ACCEPT`, `REJECTED`, `EXEMPT`, `APPROVED`, `CONFIRMED`, and `SUPERSEDED`. Exposed `window.uwYearName` in TA Allocation's participant common script and formatted `routeMap` browser tab titles with `uwShellYearName_`.
- TA Allocation participant pages, emails and Part 1 leftovers: expanded Graduate Program Coordinator (GPC) and Academic Student Employee (ASE) at first use; replaced "GPA"/"GSA"/"cycle"/`-DRYRUN`/"TA-0"/"TA-1"/"Publish Snapshot"/old page names and raw status or column names across `StudentApplyPage.html`, `OfferConfirmPage.html`, `JobDescriptionPage.html`, `MidQuarterCheckInPage.html`, `FacultyUpdatePage.html`, `AseDocPage.html`, `TaEvalSandboxPage.html`, `EmailRenderer.gs` (Safe Mode tag `[SAFE MODE: ...]`, expanded ASE in default footer), `AssignmentMailer.gs`, `StudentAppService.gs`, `JobDescriptionService.gs`, `MidQuarterCheckInService.gs`, `TimesheetReminderService.gs`, `FacultyUpdateService.gs`, `LaunchPage.html` (Call for Applications draft and Unified Profile tooltip), `LaunchService.gs` (audit notice and Release label), `WorkbenchPage.html` (student-record tooltips) and `LegacyDryRunImporter.gs`. Aligned section numbering (`1.`–`4.` on TA Application, `1.`–`2.` on Job Description, `1.`–`3.` on TA Eval Sandbox) and added participant-friendly status labels on Offer Confirm and Mid-Quarter Check-In.
- Graduate Review participant pages and emails: expanded GPC and ASE (`TA/ASE (Academic Student Employee)` in `CoreEmail.gs`, preserving the `TA/ASE` disambiguation test and keeping `AR-7` byte-identical); replaced "GPA" grade average with "UW grade average" in `Index.html`; replaced "administrator"/"Graduate Student Administrator"/"Instructors sheet"/"Program Stage"/"Post-cycle" across `FeedbackForm.html`, `Home.html` (also adding `target="_top"` to Open Annual Review), `Common.html`, `CoreEmail.gs` (`CF-5`, `AR-9`, `AR-12`), `Reviews.gs` and `CourseFeedback.gs` (replacing raw `x.c.Status` in `resolveComment` safely).
- TA Evaluation app: expanded ASE on `Index.html`, `CompletedView.html`, `ErrorView.html` and `EmailEngine.gs` (keeping zero em dashes and all `wave_x` email invariants); replaced "Graduate Program Office"/"administrator"/bare "coordinator" with Graduate Program Advisor / Graduate Program Coordinator across HTML templates, `WebApp.gs`, `Security.gs`, `Timesheet.gs` and `Config.gs`; added `humanEvalStage_()` in `EmailEngine.gs` so escalation emails show plain stage names instead of raw status codes.
- All four READMEs (`grad-students/README.md`, `ta-allocation-workflow/README.md`, `grad-progress-review-workflow/README.md`, `ta-evaluation-workflow/README.md`): updated to agreed page names (`Launch`, `Workbench`, `ASE Document Editor`, `Students`, `Advising To-Dos`, `Advising Meeting Notes`, `Roster`, `Release`, `Annual Review`), plain roles, expanded GPC/ASE, `UW grade average`, `personal links`, and fixed stale `30`-day -\> `90`-day token TTL references in `ta-evaluation-workflow/README.md`. Preserved all `wave_c`/`d`/`e`/`p`/`x`/`af` README invariants and privacy anchors.

1.  Apply the names in "Decisions" to every title, heading, button, tooltip, error message and email footer in the three apps and the READMEs.
2.  Replace raw status codes with plain labels everywhere through the shared map (add INVITED, REVIEWED, INSTRUCTOR_PENDING, REJECTED, EXEMPT, the PROF\_ evaluation codes, NOT_SENT, READY_TO_NOTIFY); use participant wording on participant pages.
3.  Remove spreadsheet tab names, column names, setting keys, file names and function names from user-facing text (for example `SAFE_MODE_EMAIL_ONLY`, `Student_Funding_Ledger`, `Ranked_Applicants`, `Config.gs`, "Drive v3 OCR", "tokenized", "Pass 1B").
4.  One numbering scheme per page; make each tab label match its card title; one label per action (Save, Refresh, Send); one to-do status colour scheme on profiles and Advising To-Dos.
5.  Expand GPC and ASE at first use on each page.

Wave AS tasks (what to do next, and status in place)

Delivered in four parts, each reviewed before it goes live: Part 1 Launch (items 1, 2 and 7); Part 2 Workbench and ASE Document Editor (items 3 and 6); Part 3 Students and Advising To-Dos (item 4); Part 4 Graduate Review: Roster, Release, Annual Review (item 5). Decisions agreed 2026-12-08:

- The rest of Wave AR's wording is folded in: when a Wave AS part touches a page, that page's names and wording are brought up to date in the same part. Participant pages, emails, TA Evaluation and the READMEs stay as a separate wording part after Wave AS.
- A Launch task whose count is incomplete but whose later tasks have started shows a grey "Moved on: 0 of 40 confirmed" marker. It has no tick, does not count toward "x of 7 complete" and is not offered as the next step. A tick appears only when the count is complete or the task was marked complete by hand, and a hand-marked task says so.
- Who-is-outstanding lists on Launch: A3, A5, Q1 and Q2 show names to all staff; Q3 shows names to the Graduate Program Coordinator and Graduate Program Advisor only; Q4 and A7 show counts with a link to Roster or Annual Review, where the recusal rule applies.
- Each spreadsheet tab read costs 300 to 800 ms (Wave AQ item 9), so new cards and lists use data the page already loads, or load when a row is expanded.

Part 1 (Launch) DONE 2026-12-09 (deployed as TA Allocation @63; tests in tests/wave_as.test.js; only TA Allocation changed, the shared banner code is untouched). Checked in a browser on the app's test address before deploying (live year 2027-28): the A3 "Moved on" marker, the dated Focus Now reasons, the outstanding lists and their totals, the Ready tags, one filled button per task with Advanced on and off, and the three drafts. That check found and fixed two faults: Q1 read "Ready" from the A6 slot count, and an age counted 24-hour blocks so it could disagree with the date beside it (ages now count calendar days). Not exercised: the Copy Announcement buttons. What was built:

- Item 7: `computeTaskLifecycleState_` now separates "count complete" from "moved on". A2, A3, A4 and A5 no longer earn a tick because later work exists; they read "Moved on: x of y ..." (grey dashed step, grey tag, counted apart in "x/7 complete · n moved on"). A4 is complete when the ASE Document is published. A task marked complete by hand carries a "Marked complete by hand" tag. The year markers count only real ticks.
- Item 1 (Launch only): the server returns `focusTasks`, ranked: a task with an open window first (TA evaluation window, faculty review window, application window, weeks 4 to 7 of the quarter for check-ins; soonest due date first; a closed window on an unfinished task says "were due"), then unfinished tasks past a closed window (most recently due first), then other tasks in progress, then the first task not started. A closed window never ranks ahead of an open one. Complete and moved-on tasks are never offered. Focus Now shows the first two with the reason in words; with nothing to offer it says "complete" only when no task was passed unfinished. Each opened task keeps one primary button; the others are outline buttons. For A5, A6, Q4 and Q5 the choice follows where the task stands (`preferredPrimaryButtonIds`; in Safe Mode or a test academic year Q5 prefers the safe push, never the live one); for the other tasks it is the first primary button. A button hidden in the Routine view or inside a closed section is never chosen, and the choice is made again when Advanced is switched or a section is opened. The "next step" card for the other pages comes with their parts.
- Item 2: a "Who is outstanding" list in each opened task, built from rows the page load has already read (`buildLaunchOutstanding_`, at most 40 rows shown with the rest counted), following the names decision above; a date beside every age ("3 days ago (5 December 2026)", which also reaches the Workbench labels that use the same helper); a "Before this task" line with Ready / Not ready yet, read from the real condition and not from the earlier task being finished (A1: the continuing roster has students; A3: a faculty due date is set; A4: no faculty request waiting for review; A5: ASE Document published; A6: an application submitted; Q1: a planned assignment exists; Q2, Q3, Q5: at least one course notice sent in any quarter; A7 and Q4 show no tag because Launch cannot check Graduate Review), and each sentence says only what its tag checks; help text and a copy-ready announcement for A3 (to faculty), A4 (published ASE Document) and Q2 (reminder to instructors). Launch does not send these; they are copied.
- Not done in Part 1: Wave AR item 4 on Launch (one numbering scheme, one label per action) is still open; the legacy stage list (`computeLifecycleStageState_`) keeps its old rule but nothing shown reads its ticks; there is still no button to mark a task complete by hand (Wave AT item 3), so the hand-mark tag appears only for an override saved earlier.
- Found on live data after Part 1 (not changed): the Launch task table already has an "In progress" toggle (`toggleWorkflowTaskInProgress`; "Set in progress" shows in Advanced). Turning it off saves the state "idle" by hand, it does not return the task to automatic. The live year has six states saved this way (A1, A6, Q1, Q2 and Q3 "idle", Q4 "in progress"), and Q4's hand-set "in progress" at 0 of 0 is why it holds the second Focus Now place. Whether "off" should mean "automatic" is a question for Wave AT item 3.

Part 2 (Workbench and ASE Document Editor) DONE 2026-12-09 (deployed as TA Allocation @64; tests in tests/wave_as2.test.js; only TA Allocation changed, the shared banner code is untouched, so Graduate Review does not deploy with it). What was built:

- Item 6, ASE Document Editor: the list follows the academic year being viewed. Each waiting request shows the signed-in UW account that sent it, the date, and every proposed field beside the current text. A "who sent this" tag is fetched after the page has drawn and compares the account (never the typed name) with the instructors the Curriculum Forecast lists for that course, and with the graduate-student list: "Listed instructor", "Not a listed instructor for this course", "Graduate student account", or "Could not be checked". Three decisions: "Approve and apply", "Change, then apply" (the coordinator edits the proposed text first; the request keeps what was sent and the audit log records both) and "Reject" (a reason is required; the prompt says the instructor is not told automatically). The course is changed before the request is marked decided, so a failure leaves the request waiting. A request already decided cannot be decided again. "No changes needed" confirmations are listed with who gave them, and decided requests keep their history. One "next step" card: requests waiting, then coverage gaps, then never published, then approved changes since the last publication, then inviting applicants on Launch.
- Item 3, Workbench tabs: in work order (Applications, Course Fill & Ranked Pool, Assignments, Allocation Summary, Job Descriptions, Mid-Quarter Check-Ins, TA Evaluations). Any tab can be named in the address. On the first load only, the page opens on the tab with work waiting; a tab named in the address or clicked by the person is never replaced, and later reloads (after every action) do not move the person. Nothing is stored in the browser; the address-and-memory rule of the later tab-memory item still applies on top.
- Item 1, Workbench "next step" card above the tabs (`workbenchNextStep`, a pure page function over data the page already has, plus a calendar field that costs no spreadsheet read). Order: TA evaluation window open with evaluations unfinished; check-ins waiting to be read (only for staff who may read them) or, in weeks 4 to 7, TAs who have not answered; course notices ready to send; job descriptions unfinished; funding or seniority to check; applications in with nothing assigned (links to the ranking on Launch); courses still short of a TA; no applications yet (links to inviting applicants on Launch); otherwise "nothing waiting" with a link to Launch. The calendar rules apply only when today's quarter belongs to the year being viewed, and use Launch's own window definitions.
- Item 3, empty lists: the Assignments tab with nothing assigned, and a Course Fill row with no ranked applicants, say so and link to the ranking on Launch; a filter that matches nothing says only that.
- Item 3, tags on assignment rows, shown only once something has happened: "Sent 10 May 2027" or "Change sent ..." (from the offers history the load already reads, and only for the person who holds the slot now), the annual offer (asked for after the page has drawn, written into the rows in place so typing is not interrupted; this also gives the Send Annual Offers window the real status, which it never received before), the job description and the evaluation.
- Item 3, funding and seniority in place of spreadsheet instructions: an opened application row has a "Confirm funding" control (three quarter boxes that start from what was confirmed before, else what was read from the letter, else what the student reported; an optional note) calling the existing `verifyStudentFunding`, and, when the application differs from the student record, a "Seniority to use" menu calling the new `setApplicationSeniority` (one of the three levels the form saves; refuses another academic year; writes one cell; audit log keeps the old and new value). The page says that ranked lists already built change only when the ranking is run again.
- Item 3, one feedback channel: the top banner is gone. Every result is a notification at the bottom right: work in progress stays until its result replaces it, a result closes by itself (6 to 30 seconds by length, or stays when it carries a button or link), an error stays until closed.
- Wave AR wording on the Workbench, folded in: status codes shown as words through a page map (`WB_STATUS_WORDS`; the saved codes are unchanged), and the names and wording rules applied across the page's text.
- Found while viewing real data on the test address, and fixed: applications that report guaranteed funding not yet compared with the offer letter (saved status `PENDING_OCR`) now have their own words and their own next step (Read Funding Letters); the funding filter, the count above the Applications table and the next-step card now use one rule for "funding to check" and one for "confirmed"; summary tiles and prior-TA counts show 0 instead of a blank; searching a table also matches the status words shown. In the ASE Document Editor the "last published" note and the next-step card now use the publish time of the academic year being viewed (before, any year without a publish time on its own row, which on the real data was both years viewed, showed the live year's time), which also removes a second, slow call on load.
- Checked on the test address 2026-12-09, viewing only (no approve, reject, confirm, save, send or publish was clicked; those write paths are covered by local tests and are on the checklist for a person to try): Workbench for 2027-28 (opens on Applications; next-step card, empty states and Launch links, funding control in an opened row) and for 2026-27 (40 assignment rows; opens on TA Evaluations because the evaluation window is open; sent, job-description and evaluation tags on rows; status menus in words); ASE Document Editor for both years (year label, publish note per year, next-step card). Neither year has any faculty request, so the request cards, the "who sent this" tags and the three decisions were not seen on real data. Also not seen on real data: the annual-offer tag on assignment rows and the real status in the Send Annual Offers window (2026-27 has no annual offer rows; the column names read were checked against the tab's schema), the "not published yet" wording in the editor (both years have a published version), and the Safe Mode banner on a test academic year. Seen, and decided 2026-12-09: the editor's next step read "fix the coverage gap shown above" for both years, including the published, in-progress 2026-27, because the coverage check lists five courses missing from Part II, one of them a placeholder course number. A coverage gap is now the next step only before the year's document is published; after that the yellow coverage banner is the reminder. Also decided 2026-12-09: the bulk-select button stays "Select Ready to Send", and a check-in that has been looked at reads "Read" (button "Mark as Read"). Afterwards the test copy was put back to the deployed version 63.
- Not done in Part 2: the tab is not remembered between visits (a later item); the "Verify" control for the funding ledger on Launch and on the student profile is unchanged; an application that is right while the student record is out of date keeps its seniority note until the record is corrected in Graduate Review (there is no "confirmed as reported" mark).

Catch-up part (tasks left open by Waves AQ, AR and AS Parts 1 and 2) DONE 2026-12-09 (deployed as TA Allocation @65; tests in tests/wave_as_catchup.test.js and tests/wave_as2.test.js; only TA Allocation changed). Decided by the user 2026-12-09: do this small part before Part 3; "off means automatic" for the Launch toggle; keep the task codes as the one numbering scheme; try sending less data for load time.

- ASE Document Editor: a published year with nothing waiting reads "Next step: continue on Launch" and its link opens Launch for that year with no task named (before, it said "invite applicants" even mid-year).
- Launch "In progress" toggle (closes the question noted under Part 1): turning it off now returns the task to automatic, and a saved hand-set "idle" reads as automatic; nothing saved in the spreadsheet is erased except the one task's entry when its toggle is turned off. "In progress" is a button only when a person set it by hand; when the counts put a task in progress it is a plain tag with nothing to turn off. "Set in progress" stays an Advanced control. Seen on the test address for the live year 2027-28 (viewing only; the toggle itself was not clicked because it writes): A1 goes from "not started by hand" to "In progress" (33 of 39), A6 to "In progress" (applications are in), Q1, Q2 and Q3 stay not started, Q4 stays "In progress" by hand until its toggle is turned off, and Focus Now's second place goes from Q4 to A1. For 2026-27, read on the live code before the change: A1 (33 of 39), A6 (14 of 47), Q1 (16 of 41) and Q2 (0 of 15) are "not started by hand" and will follow their counts once this is live, which makes all four "In progress".
- Added while doing that, not asked for: Q1 (course notices) and Q2 (job descriptions) no longer read "In progress" only because A6 has slots to fill. They need a planned course assignment, the same distinction Part 1 made for Q1's "Ready" tag. Without this, reading saved "idle" as automatic would have shown Q1 and Q2 "In progress" at 0 of 0 with no way to turn it off. The wider `hasAssignments` test used by the "Moved on" rules is unchanged.
- Wave AR item 4 on Launch (closes "Not done in Part 1"): the task codes A1 to A7 and Q1 to Q5 are the one numbering scheme. The tool letters A. to D. are gone from tool titles; the "1.", "2.", "3." on the evaluation buttons and the "Step 1" in two messages are gone (also "1. Push Quarter" and "2. Send Evaluation Invites" on the Workbench); "Refresh Audit" and "Re-check Freshness & Merge" both read "Refresh", with tooltips saying what is read again (both already made the same call as the header's Refresh). The numbered instructions for the MyGrad bookmarklet stay, because they are a list of instructions, not a second scheme. Participant pages ("Step 1" in the TA application and job description pages) wait for the final wording part.
- Wave AQ item 9, third look, NO CODE CHANGE, AND A DECISION FOR THE USER (they chose "send less data"; it was not built because of what follows): sending less data looks unlikely to help. Five loads of each page on the test address: Launch round trip 12.2 to 20.5 s (median 15.2), of which server work 9.1 to 14.0 s, leaving 2.5 to 6.5 s (median 3.2) outside the server's own work; Workbench round trip 10.0 to 13.9 s (median 12.2), server 6.8 to 10.4 s, leaving 2.8 to 3.6 s (median 3.2). A server call that returns 39 bytes took 2.6 to 6.6 s (median about 3.8 s, six calls). So most or all of the roughly 3 s outside server work appears to be a fixed cost of every call to the server, not the 112 to 132 KB sent. The small call's own server work (an access check and one small tab read) was not timed apart, so this is strong evidence, not proof; the direct test would be to drop the two safe Workbench items (the second copy of the eligibility rows and the long MyGrad links, about 45 KB) and measure again. What the data holds, for the record: Launch 112 KB (the task list is 51 KB, spread over many fields); Workbench 132 KB (applications with their eligibility items 29 KB, a second copy of the eligibility rows 25 KB, MyGrad links for 103 students 24 KB, summary figures 26 KB). The time is in the server's work: about 20 spreadsheet tabs at 300 to 800 ms each, plus the other spreadsheets. The one option left that could shorten that is keeping the forecast and other outside spreadsheets between loads (a page could then be a few minutes out of date); not chosen so far.

Part 3, Students and Advising To-Dos (item 4), DONE 2026-12-09 (deployed as TA Allocation @66 and Graduate Review @48, both apps because Advising To-Dos is a Graduate Review page; the live code was pulled and matches the working copy). Tests in ta-allocation-workflow/app/tests/wave_as3.test.js (18) and grad-progress-review-workflow/app/tests/wave-as3.test.js (12); three older assertions re-pointed (wave_aa, wave_ab, wave_ao).

- Student profile, "needs attention" strip at the top: open and overdue to-dos, milestone flags, Policy 3.7 (stage, resolve-by day, days left, whether it blocks TA work) and the last meeting. Each item opens the tab and section where the work is. It takes the place of the separate Policy 3.7 banner and keeps what the banner showed (stage, effective day, deadline, days left, TA eligibility; its item opens the section with the form open, as the banner's button did). Staff who cannot see meeting notes get no to-do count and no last meeting (never "0"), with one sentence saying who can see them. It is drawn again after a note or a to-do changes in place.
- Student profile, to-dos: each to-do under a meeting note has a status menu (Not started, In progress, Completed; the saved values are unchanged), with the due day in words and "overdue" marked. "+ Add To-Do" there updates the note list in place instead of reloading the page. A "NA" placeholder row reads "No to-dos from this meeting." and is dropped once the note has a real to-do.
- Student profile, tabs and timeline: the open tab is kept when the page draws itself again after an action (before, it went back to the first tab), and `&tab=funding|reviews|all` in the address opens that tab. The tab is not kept across a browser refresh unless the address names it. The funding and teaching timeline has a legend for its five colours.
- Advising To-Dos, one student at a time: `?view=gpa-todos&student=<address>` limits the to-dos, the meeting notes, the hidden notes and the counts on the status buttons to that student. A bar names the student, gives the count of open to-dos and notes, links back to the profile, and has "Show all students" (which also takes the student out of the address). An address that matches nobody says so. Only text shaped like an email address reaches the page. The profile's link to the page ("This student on Advising To-Dos") carries the student. Quick Add starts on the student in view.
- Advising To-Dos, "+ Add To-Do" on a meeting note now adds the to-do to that note (a small dialog), through a new Graduate Review server function `addGpaTodoForNote` that takes the student from the note and refuses a note that is missing, hidden, deleted or of another student. Before, the button opened Quick Add and so created a second note.
- Next-step cards: Advising To-Dos (overdue first, with "Show overdue to-dos"; then not started; else nothing waiting) and the Students list (how many students have open to-dos, counts only). On a profile the strip is the next step.
- One overdue rule on both pages (an open to-do whose due day is before today), tested against the same samples.
- Wording on both pages, folded in from Wave AR: the pages are "Students", "Student Profile" and "Advising To-Dos" everywhere (headings, browser tab, links, messages); status codes on the profile are shown in words through `SP_STATUS_WORDS`, which uses the Workbench's words for every code they share (tested); "cycle" reads "academic year"; spreadsheet tab and column names moved to Advanced (`data-tip-adv`, which Graduate Review's tooltips now support, or Advanced-only text) and none was dropped; the delete-note text no longer says notes are kept in the Master Spreadsheet (they are in the Graduate Review spreadsheet).
- Checked on the test addresses 2026-12-09, viewing only (no status menu, add, save, hide, delete or verify was used): the Students list; Advising To-Dos plain, with an unknown address, and with one real student (bar, counts, notes heading and link agree; "Show all students" removed the student from the address); the add-to-do dialog opened and cancelled; profiles, one with TA history (strip and its items clicked, tabs, tab kept after a re-draw, `&tab=`, legend, no raw status code left in the coloured status cells and tags of that profile; plain cells such as offer type were not scanned), and the status words of 14 profiles read as code-and-words pairs with no names. The live data holds one meeting note and one completed to-do, so overdue and not-started states were seen in local tests only. Both test copies were put back to the deployed versions after the check, and verified, until the user approved deploying. For a person to try on live, because they ran against stand-ins only: change a to-do's status on a profile; "+ Add To-Do" on a profile; "+ Add To-Do" on a note row in Advising To-Dos.
- Not done in Part 3: the tab across a browser refresh; other pages and Advanced-only text still use some older names; due days on Advising To-Dos are still shown as dates like 2026-12-20 (the column filters match on that form).

Decided by the user 2026-12-09, after Part 3: load time is left for now (the finding above stands; it can be its own wave later); no deliberate check of the untried write actions on live (they are fixed if someone reports a problem); the timeline colours stay as they are; and four loose ends of Part 3 are fixed in a small follow-up before Part 4.

Part 3 follow-up (four loose ends), DONE 2026-12-09 (deployed as TA Allocation @67 and Graduate Review @49; the live code was pulled and matches the working copy). Tests added to tests/wave_as3.test.js (now 22) and one re-pointed in Graduate Review's tests/wave-as3.test.js.

- Tab kept on a browser refresh: when a person changes tab on a profile, the tab is written into the address (`tab=`), keeping the other parts and taking out the one-time `section`. Nothing is written on the first draw. Checked on the test address: choose Funding, refresh, Funding is still open.
- Funding tip for ledger rows: a Funding Ledger row whose letter differs (any academic year) now says to tick the quarters in that row and click Verify, and the row has the Verify control (before, only rows that "need checking" had it). The line for this academic year's application still points to Confirm funding on the Workbench.
- Honest to-do count: when the Graduate Review spreadsheet cannot be opened or its to-dos cannot be read, the Students list says the to-dos could not be read and gives no count (before, it showed 0). The fallback read of the Master Spreadsheet is no longer tried for to-dos in that case.
- Old notes on Advising To-Dos: a meeting note with no id has a button again, labelled "+ New Note with To-Do", which opens Quick Add for that student and says it saves a new note.

Part 4, Graduate Review: Roster, Release, Annual Review (items 1 and 5, plus Wave AR wording), DONE 2026-12-09 (deployed as Graduate Review @50; tests in grad-progress-review-workflow/app/tests/wave-as4.test.js [8]; 178/178 Graduate Review tests, 31/31 core acceptance tests, 42/42 TA Allocation Wave AQ parity tests, and Wave AH/AI 60-file V8 global scope guards pass; two older wording assertions re-pointed in cf-audit-and-schedule.test.js and cf-editable-email.test.js; only Graduate Review changed, `UW SHARED SHELL` untouched). Decisions agreed 2026-12-09 before building: load "who has not submitted" with Release (+2 tab reads, scoped by recusal to courses with reviewable students); auto-add a `PDF_Error` column to `Reviews` and `Feedback_Records` on write (0 extra reads) with a "Retry PDF" button; Roster and Release hand off to Launch task Q4 while Annual Review hands off to Launch task A7 (hiding role-restricted links via cached `hiddenLinkIds`); keep `UW SHARED SHELL` untouched and map `EXEMPT`, `NOT_MY_COURSE` and `REISSUED` locally; standardize buttons to Save / Refresh and collapse completed Annual Review letters inside a toggle. What was built:

- Computed, linked steppers and next-step cards on Roster (`rosterStepModel`, `rosterNextStep`), Release (`releaseStepModel`, `releaseNextStep`) and Annual Review (`programStepModel`, `programNextStep`), driven by saved state and the UW calendar. Release also accepts `?tab=comments|missing|followups|records` (`gprReleaseTabParam_`) so Roster's Step 4 and Annual Review's hand-off open Yearly Records directly.
- Persistent hand-off cards at the bottom of Roster (`Release`, `Annual Review`, `Launch task Q4`), Release (`Roster`, `Annual Review`, `Launch task Q4`) and Annual Review (`Release (Yearly Records)`, `Roster`, `Launch task A7`), hiding any link in `DATA.hiddenLinkIds` (already cached in `CacheService` during `renderGprAdminNav_`).
- "Who has not submitted" tab on Release (`notSubmittedForReviewer_` in `CourseFeedback.gs`, wired into `releasePageData`): lists unsubmitted course pages (`NOT_STARTED`, `SENT`, `DRAFT`, `NOT_MY_COURSE`) with instructors, reviewable students, due date, and reminder count, scoped strictly to courses containing at least one student in `reviewableStudents_(email)` (honoring recusal for alternate reviewers).
- Outcome detail on non-pending Annual Review cards (`programViewData` in `Reviews.gs` + `renderNonPendingOutcome` in `Program.html`): header pills for final rating, status action, GPC meeting request, and PDF status; expanded outcome block showing final rating, status action + alert quarter + alert sent date, override reason, time-limit decision, collapsed official letter `<details>`, student acknowledgement + written response + meeting request warning, and archived PDF link or honest PDF error box; waiting and escalated cards show stage-started date, due date, and reminder counts instead of blank advisor fields.
- Honest PDF failure messages & Retry PDF: `PDF_Error` added to `SCHEMA_.Reviews` and `SCHEMA_.Feedback_Records` and auto-appended on write via `ensureSheetColumns_` (`Sheets.gs`); `PdfEngine.gs`, `Reviews.gs:finishReview_` and `CourseFeedback.gs:releaseRecords` record real PDF errors and clear them on success; new `retryReviewPdf` and `retryFeedbackRecordPdf` endpoints (recusal-checked and locked) power the "Retry PDF" buttons on Annual Review and Release; Release no longer claims a PDF was generated when `PDF_File_ID` is empty, and warns after `releaseRecords` if any released record is missing its PDF.
- Wave AR wording folded into Roster, Release, Annual Review and their backing services: page titles and `<h1>` headings match banner names (`Roster`, `Release`, `Annual Review`); "Graduate Program Coordinator (GPC)" expanded on first use on all three pages; "Graduate Student Administrator" → "Graduate Program Advisor" (`Security.gs`); "GPA" → "UW grade average" (`RosterPage.html`, `Reviews.gs`); "past cycles" / "review cycle" → "past academic years" / "this academic year"; spreadsheet tab/column/config names moved into `uw-adv-only` or `data-tip-adv`; `EXEMPT`, `NOT_MY_COURSE`, `REISSUED`, `verdict` and `statusAction` mapped to plain labels locally; buttons standardized (`Refresh`, `Save`).
- Checked in Chrome on the test address 2026-12-09, viewing only (zero write actions, 0 JS console errors across all four views): Roster (`?view=roster` — heading, Autumn 2026 stepper `9 course pages` / `1 of 9 submitted`, next-step card pointing to Release, hand-off card, Routine vs Advanced hiding of tab/column names); Release (`?view=release` — heading, stepper, next-step card, `Not Yet Submitted 8` tab table with 8 live invited courses, hand-off card); Yearly Records deep link (`?view=release&tab=records` — selects Yearly Records tab and Step 4 directly); Annual Review (`?view=program` — heading, stepper clicking to filter tabs, next-step card, updated calibration wording, hand-off card to Release Yearly Records and Launch task A7). That browser check caught and fixed one visual CSS bug before deploying: hovering an active `.uw-tab.is-active` button lost contrast because `button:hover:not(:disabled)` overrode the dark purple background with pale lavender while text stayed white (`Styles.html`, regression-tested in `wave-as4.test.js`). Not seen on live data because none exist yet: yearly record cards, Annual Review cards, and Retry PDF buttons (all covered by local tests).
- Still left for Wave AR Part 4 (after Wave AS): participant pages, emails, TA Evaluation and READMEs.

Part 4 follow-up (review fixes), DONE 2026-12-09 (deployed as Graduate Review @51 alongside Wave AR Part 4). Found by reviewing @50 against the approved seven-point plan. Tests: wave-as4.test.js 19 (was 8), one more in fix-c.test.js; 193/193 and 31/31 Graduate Review pass; TA Allocation 51/51 after re-pointing one wave_af assertion ("Launch Hub" to the link id). View-only browser check on the test address confirmed Roster, Release (`Invited` column, next-step card, active-tab hover contrast fix) and Annual Review with 0 JS console errors.

- Release stepper: "Yearly Records" counts only the feedback year the chosen quarter belongs to (`recordYear` from `feedbackYearForQuarter_`), so last year's released records no longer tick this year's step. The current step no longer depends on which tab is open. "Review & Release" is ticked only when every course page is in and every comment is released.
- Release next step uses the quarter's calendar: before release day it waits on instructors (pages not submitted, returned comments not revised) and states the planned release date; on and after release day it asks for the release and says what will be sent. A comment needing the check always comes first.
- Hand-off due: Roster, Release and Annual Review show "Hand-off due" when the saved data says so (all pages sent; quarter fully released; every Annual Review archived), and the next-step card carries the link. Not claimed on Annual Review while a subfield filter is on.
- Who has not submitted: new "Invited" column. Launch and Re-send now save the day in a new `Sent_At` column of `Feedback_Requests` (added automatically; sending goes ahead without the date if the column cannot be added). Pages sent before this show "Date not saved".
- Roster stepper: steps 3 and 4 tick from saved counts (`courseFeedbackProgress_`, two more tab reads on Roster load, counts only).
- Annual Review: the stepper counts this year's Annual Reviews only (not check-ins, not students on leave or exempt); a letter awaiting sign-off shows "Letter released <date>" on the closed card; Retry PDF asks first, because a PDF that builds also completes the review and emails the student, advisor and chair.
- Note: commit 8b98045 already holds the three server files of this follow-up (Config.gs, CourseFeedback.gs, RosterImport.gs), so those three differ from live @50 until this follow-up is deployed.

1.  A computed "next step" card on every admin page (Launch, Workbench, ASE Document Editor, Students, Advising To-Dos, Roster, Release, Annual Review), driven by saved state and the calendar. Launch Focus Now uses the server's current task and open windows, not list order. One primary button per task.
2.  Launch: who-is-outstanding lists with names and dates for A3, A5, Q1 to Q4 and A7; absolute dates beside "3 days ago"; prerequisites stated on each task (A1 needs A2); help text and an announcement draft for A3, A4 and Q2.
3.  Workbench: tabs in work order (Applications, Course Fill, Assignments, Summary, Job Descriptions, Mid-Quarter Check-Ins, TA Evaluations); open on the tab with work waiting for the time of year; link to Launch ranking from empty states; sent date, annual-offer, job-description and evaluation chips on assignment rows; funding and seniority verification in place instead of spreadsheet instructions; one feedback channel.
4.  Students: a "needs attention" strip on each profile (open and overdue to-dos, milestone flags, Policy 3.7, last meeting); to-do status editable on the profile; per-student filter on Advising To-Dos with a link back; "+ Add To-Do" attaches to the existing note; keep the open tab after a reload; legend for timeline colours.
5.  Graduate Review: steppers computed from real state and linked; persistent hand-off cards Roster to Release to Annual Review and back to Launch Q4; who has not submitted, on Release; outcome detail on non-pending Annual Review cards; honest PDF failure messages.
6.  ASE Document Editor: review step shows each proposer's UW account and whether they are a listed instructor for that course (flag graduate-student accounts and unmatched people); approve, reject (reason required) or modify before applying; show "No Changes Needed" confirmations with who gave them; submitted date and all proposed fields on each card; history of decided requests.
7.  Seen live 2026-12-08: Launch shows a tick on task A3 while its count reads 0/40 (0%). A task shows a tick only when its count is complete or it was marked complete by hand, and a hand-marked task says so.

Wave AT tasks (Routine and Advanced rebalanced)

Delivered in three parts, each reviewed before it goes live (decisions agreed 2026-12-09): Part 1 TA Allocation Routine moves, confirmations, undo/restore, and hiding Advanced where unused; Part 2 TA Allocation Advanced tools (Launch 3-state task override + Manual marker, Safe Mode switch, incoming-student add/bulk-import, Workbench Decision Log and Offers History); Part 3 Graduate Review Routine moves, confirmations/undo, persisted CF-1 wording, Advising To-Dos restore, and Advanced tools (Build Feedback Records, Launch Annual Cycle, Launch MA Check-ins, Run Daily Tasks, Dead-Letter Queue, un-release/reopen).

Part 1 (TA Allocation Routine moves, confirmations/undo/restore, and hiding unused Advanced toggle) DONE 2026-12-09 (deployed as TA Allocation `@69` and Graduate Review `@52`; tests in `ta-allocation-workflow/app/tests/wave_at1.test.js` [11]; all 52/52 TA Allocation suites and 31/31 + 193/193 Graduate Review tests pass; checked read-only in Chrome on `@HEAD` with 0 app JS errors across Launch Q5, Workbench Summary Sections 5–7, ASE Document Editor Criteria Picker [45 criteria], Students Directory, Individual Student Profile, and Graduate Review Roster). What was built: - Shared shell (`ta-allocation-workflow/app/WebApp.gs` and `grad-progress-review-workflow/app/WebApp.gs`, byte-identical): added optional `hideAdvancedToggle` in `uwShellBarHtml_` (keeping `uwShellBarScript_` and `&adv=0/1` propagation intact); `renderTaAdminNav_` hides `#uwAdvancedToggle` on ASE Document Editor (`curation`) and on Students Directory (`StudentProfilePage.html` when `targetEmail` is empty), keeping it on individual Student Profile pages and all other staff pages. - TA Allocation Routine moves: Workbench Summary Sections 6 (`First-Time TAs, Waitlist Depth & Missing CV`) and 7 (`Complete Applicant Status, Assignments & Eligible Courses` / Unassigned filter) moved out of `#sumDeepDiveWrap` into Routine (keeping Section 5 in Advanced); Launch Q5 `TA Evaluation Deadlines` (`#subEvalDeadlines`) and `Weekly TA Timesheet Reminders` (`#subReminders`) moved to Routine; ASE Document Editor Criteria Catalog (`#criteriaCatalogCard`) moved to Routine with a zero-extra-read searchable Criteria Picker (`#critPicker` / `#critPickerFilter`). - Confirmations & undo/restore: - Workbench: `confirmStatusOverrideEdits` prompts via `uwConfirm` whenever a single-row or batch save changes `Assignment_Status` (non-status saves proceed immediately); assignment row delete (`deleteRowFromWorkbench`) and course-row delete (`deleteCourseFillRowFromWorkbench`) confirm via `uwConfirm` and offer post-delete Restore toasts wired to `restoreDeletedAssignmentRow` and new `restoreDeletedCourseFillRow` (restoring deleted Assignments, Ranked_Applicants, and forecast exclusion). - Launch: `verifyLedger` confirms and offers Undo (`undoVerifyLedger`, backed by `previous` returned from `verifyFundingLedgerRow`); `confirmSetActiveCycle` offers Undo (`revertActiveCycle`); `saveGpcBtn` + server `saveGpcSettings` block self-lockout and confirm via `uwConfirm`; `resetDatesBtn` confirms and offers Undo (`undoResetDates`). - Student Profile: `verifyProfileLedgerRow` confirms and offers Undo (`undoProfileLedgerVerify`); `recordPolicy37WithoutEmail` strengthens confirmation naming the student and permanent formal-record effect (append-only); Advising Meeting Notes Edit history adds `Restore this version` (`restoreGpaNoteVersion`); Advanced-only `Show deleted notes` accordion (`renderGpaDeletedNotesHtml` + `restoreDeletedGpaMeetingNote`) lets the GPC or original note author restore soft-deleted notes with a ≥ 5-character reason.

Part 2 (TA Allocation Advanced tools) DONE 2026-12-09 (deployed as TA Allocation `@70`; tests in `ta-allocation-workflow/app/tests/wave_at2.test.js` [7]; all 53/53 TA Allocation suites pass; zero extra spreadsheet tab reads; checked read-only in Chrome on `@HEAD` with 0 app JS errors across Launch Routine/Advanced [12 task override selects, Safe Mode panel, A2 Incoming Students single-add & bulk CSV importer] and Workbench Routine/Advanced [`Data Tools ▾` jump + Allocation Summary Sections 8 & 9], with `#btnJumpHistory` polished to match sibling `Data Tools` items). What was built: - Launch 3-state task override + Manual marker (`LaunchPage.html`, `LaunchService.gs`): every task row now shows an Advanced 3-state status override selector (`Auto` / `In progress` / `Complete`) wired to `setWorkflowTaskStatusOverride` with Undo toast (`previous` returned by server), and manually overridden rows display an explicit `Manual` marker (`Manual` badge on manually set `In progress`, `Marked complete by hand` on manually set `Complete`). - GPC-only Safe Mode switch (`LaunchService.gs` `setSafeModeEmailOnly`, `LaunchPage.html` `#safeModeControlPanel`): Advanced panel restricted strictly to `GPC_EMAIL` (server + client check; disabled with explanation for non-GPC admins), locked on test (`-DRYRUN`) academic years, requiring explicit danger confirmation naming the live academic year before turning Safe Mode off, with Undo toast and live status-strip refresh. - Incoming Students add & bulk CSV import UI (`LaunchPage.html` `#incomingManageBox` under A2 `#subRoster`, exporting `addIncomingStudent` and `bulkImportIncomingStudents` in `LaunchService.gs`): Advanced collapsible tool with single-student form and CSV/TSV paste or file-upload bulk import, reusing already-loaded `d.roster.incomingRows` with `uwConfirm` confirmations. - Workbench full-year Decision Log & Offers History (`StudentAppService.gs` `buildAssignmentDecisionsIndex_` `.rows` + `buildWorkbenchOffersHistoryRows_`, `WorkbenchPage.html` `#wbAdvancedHistoryWrap` Sections 8 & 9 on Allocation Summary + Advanced quick-jump in `Data Tools ▾`): searchable, quarter/action/status-filterable full-year audit views reusing already-read `Assignment_Decision_Log` and `Offers_History` tabs with zero extra reads.

Part 3 (Graduate Review Routine moves, persisted CF-1 wording, confirmations/undo, Advising To-Dos restore, and Advanced tools) DONE 2026-12-09 (deployed as Graduate Review `@53`; tests in `grad-progress-review-workflow/app/tests/wave-at3.test.js` [5]; all 31/31 + 198/198 Graduate Review tests and cross-app `wave_ah`/`wave_ai` suites pass; zero extra reads on page load; checked read-only in Chrome on `@HEAD` with 0 app JS errors across Roster, Release, Annual Review [including live read-only Dead-Letter Queue load], and Advising To-Dos — that check caught and fixed `#cf1EmailDetails` staying hidden when a quarter had 0 unsent pages so CF-1 preview & custom wording always render in Routine). What was built: - Roster Routine CF-1 preview & persisted custom invitation wording (`CourseFeedback.gs`, `RosterImport.gs`, `RosterPage.html`): moved `#cf1EmailDetails` into Routine; persisted per-quarter custom subject/body in `PropertiesService` (`saveCf1CustomWording` / `resetCf1CustomWording`, surviving `resetCourseFeedbackWindow` date resets, auto-applied on `launchCourseFeedback_`) with Undo toasts; added `uwConfirm` + Undo toast (`undoResetCfDates`) to `Reset to calendar defaults`. - Advising To-Dos version & deleted-note restore (`AdvisingService.gs`, `GpaTodosPage.html`): added `Restore this version` (`restoreGpaTodoNoteVersion`) to revision history; added `restoreDeletedGpaMeetingNote` (GPC or original author, ≥ 5-char reason) and student-scoped Advanced-only `Show deleted notes` accordion (`#gpaDeletedNotesAcc`). - Advanced un-release & reopen controls (`CoreStates.gs`, `CourseFeedback.gs`, `Reviews.gs`, `RosterPage.html`, `ReviewRelease.html`, `Program.html`): added `reopenFeedbackPage` (`CLOSED`/`SUBMITTED` → `DRAFT`), `unreleaseFeedbackComment` (`RELEASED` → `CHECKED`, `STUDENT_ONLY` → `RETURNED`, honoring recusal), `unreleaseFeedbackRecord` (yearly record back to Draft, honoring recusal), and `reopenAnnualReview` (`EXEMPT` → active, `STUDENT_ACK_PENDING` → `PROGRAM_PENDING`, keeping `COMPLETED` archived PDFs strictly immutable) — all gated in Advanced with required ≥ 5-char reason and warning that sent emails cannot be recalled. - Advanced web-app operations replacing spreadsheet-menu-only tools (`SheetAdmin.gs`, `DeadLetterQueue.gs`, `ReviewRelease.html`, `Program.html`): added `adminBuildFeedbackRecords` (on Release Yearly Records & Annual Review), `adminLaunchAnnualCycle`, `adminLaunchMaCheckins`, `adminRunDailyTasks`, and on-demand Dead-Letter Queue (`adminGetDeadLetterQueue`, `adminRequeueDeadLetter`, `adminProcessDeadLetterQueue` with `Payload_JSON` redacted), all gated in Advanced with confirmations.

Decisions agreed 2026-12-09: - Safe Mode toggle in Launch (Advanced): Graduate Program Coordinator (`GPC_EMAIL`) only, with explicit confirmation naming the live academic year when turning Safe Mode off (test `-DRYRUN` years stay locked in Safe Mode). - Graduate Review un-release & reopen (Advanced): reopen closed feedback pages; un-release comments and yearly records; reopen Exempt or Awaiting-Sign-Off reviews (keep Completed archived PDFs immutable), with required reason and warning that sent emails cannot be recalled. - Advising Meeting Notes & Policy 3.7 recovery: add Restore for soft-deleted Advising Notes (in Advanced, GPC or original author, with reason) and Restore prior version in Edit history; add Undo toasts for Funding Ledger Verify, Reset dates, Make Live Year, and Workbench deletes (`restoreDeletedAssignmentRow` + course-row restore); keep Policy 3.7 append-only (strong confirmation naming student & effect, no void/delete). - Unused Advanced toggle: hide the top-bar Advanced toggle on ASE Document Editor and on the Students Directory list (preserving the user's saved Advanced preference across links via a shared `hideAdvancedToggle` flag in `uwShellBarHtml_`), and keep it on all pages where Advanced unlocks real tools.

1.  Move into Routine what ordinary weeks need: Workbench unassigned-applicant list and missing-CV check; Roster email preview and recipients before Launch; evaluation due dates and reminder status on Launch; criteria picker on ASE Document Editor.
2.  Confirmations with undo or restore for: Workbench course-row delete (wire `restoreDeletedAssignmentRow`), assignment status override, Policy 3.7 action, Set as Active Cycle, note Edit / Hide / Delete, ledger Verify, "Reset to defaults", "Save Identity & Access" (guard against locking yourself out).
3.  Make Advanced worth turning on: task override with auto / in progress / complete and a "manual" marker; Safe Mode switch; add and bulk-import incoming students (`addIncomingStudent` has no screen); decision-log and offers history views; un-release and reopen in Graduate Review; the spreadsheet-menu-only tools (build feedback records, launch annual cycle, launch MA check-ins, run daily tasks, dead-letter queue); persist the custom invitation wording.
4.  Advanced does something on every admin page, or the toggle is hidden on pages where it has nothing to show.

Wave AU tasks (participant pages: students, TAs, faculty)

Delivered in three parts by app, each tested, browser-checked, and approved before it goes live (decisions agreed 2026-12-09): - Part 1 (**DONE IN CODE 2026-12-09**; ready for `@HEAD` Chrome check & deploy `@71`): TA Allocation participant pages (`StudentApplyPage`, `FacultyUpdatePage`, `OfferConfirmPage`, `JobDescriptionPage`, `MidQuarterCheckInPage`, `AseDocPage`, plus `WorkbenchPage`/`CurationPage` late labels and shared participant shell/error/a11y/mobile helpers; `wave_au1.test.js` 11/11 + all 54 TA Allocation suites + Graduate Review `wave-aq.test.js` 20/20 passing). Note: Wave AS6 privacy invariant preserved on `FacultyUpdatePage` (`GPC_Notes` remains coordinator-internal; rejected requests display `.pill.rej`, accurate label, dates, and plain-English next-step guidance). - Part 2: Graduate Review participant pages (`Index`, `FeedbackForm`, `Message`, `Home`, used-link receipts + co-advisor fix, sectioned advisor form + rating definitions, Course Feedback server autosave & stepper, a11y/mobile). - Part 3: TA Evaluation participant pages (`Index`, `CompletedView`, `ErrorView`, used-link receipts for Stages 1–3 + completed-view identity check, wrong-account/open-items, tooltips, autosave/validation/a11y/mobile).

Decisions agreed 2026-12-09: - Wrong-account screen: show expected role + masked UW email (e.g. `the assigned TA (j***@uw.edu)`), Switch account (`AccountChooser?continue=...`), coordinator contact, and the signed-in user's open items. - TA Allocation deadlines (calendar-derived defaults, zero extra tab reads): Offer = `Sent_At + 14 days` (annual) / `Sent_At + 7 days` (course, capped at contract start); Job Description = before first day of class (from `UW_QUARTER_CALENDAR_` + contract start); Mid-Quarter = end of Week 6 of the assignment's quarter. - Used-link receipts & co-advisors (Parts 2 & 3): keep active token rotation; store hashed prior submitted stage tokens + `submittedAt`/`submittedBy` so reopening any used link opens a read-only receipt of strictly that stage's own answers (including `"Your co-advisor [Name] submitted on [date]"`), and email the other co-advisor a short confirmation when one co-advisor submits.

1.  One participant header in all three apps: app name, page title, academic year or quarter, deadline, signed-in account with Switch account.
2.  A used link opens a read-only receipt ("You submitted this on [date]. It is now with [next person].") with the person's own answers, in Graduate Review and TA Evaluation; link replacement stays. Fix the co-advisor case (both hold the same link).
3.  One wrong-account / invalid-link page: which account is expected, Switch account, contact, the person's open items.
4.  Deadlines: shown on Offer, Job Description and Mid-Quarter pages; late TA applications and faculty updates are accepted and labelled "Submitted late on [date]" to the person and on the Workbench.
5.  Faculty Course Update: data-driven "x of y of my courses reviewed"; correct label, coordinator note and dates for rejected requests.
6.  One stepper, one validation style, one save model (server autosave with a visible saved-at time) and one "what happens next and when" pattern; tooltips on TA Evaluation; sectioned advisor form with rating definitions.
7.  Keyboard and screen-reader fixes (labels bound to inputs, focusable tooltips, dialog focus) and mobile breakpoints.

Still to verify in the live apps: whether a `GRAD_REVIEW_WEBAPP_URL` row exists in the Settings sheet; whether co-advisor and hash-anchor behaviour match the code reading; rendered layout, contrast, mobile and touch behaviour.

## Small Touches of Delight (Wave AV, agreed 2026-12-09)

Covers all three apps (TA Allocation, Graduate Review, TA Evaluation). Based on a full code audit of every page, service and email across all three apps on 2026-12-08 and 2026-12-09. Today the apps work reliably, yet every finished milestone reads like a routine log line, busy faculty hit repetitive chores, anxious students get administrative jargon or generic fallbacks ("Dear there,"), and the Graduate Program Advisor still faces jarring popups and disappearing rows. This wave brings genuine delight and joy to everyone who interacts with the apps by removing small anxieties, saving time on tedious steps, honouring real milestones, and speaking to students, TAs, faculty and staff with warmth and care. Run it after Wave AU. Where an item overlaps Waves AS to AU, it is done there and only verified here.

Decisions agreed for this wave:

- Quiet, dignified joy — never gimmicky. No confetti, sounds, mascots or new emoji; the existing ✓ is enough. Any motion lasts 200 ms or less and is switched off under `prefers-reduced-motion`.
- Nothing adds a spreadsheet tab read when a page loads (each read costs 300 to 800 ms, Wave AQ item 9). Milestones, greetings, prior-draft reuse and completion cards use data the page already loads, or run only on user action.
- No new student information is stored in the browser (`localStorage` or `sessionStorage`).
- Annual-review emails never reveal a rating or put a student's name in the subject, and AR-7 stays byte-identical (Graduate Review `CoreEmail.gs:5-7, 357`).
- Participant wording stays warm, clear and plain — the voice of a caring university department.
- Google Apps Script iframe limits are respected up front: no `document.title` tab tricks (use page-first server `setTitle()`), use `google.script.history.replace` instead of `window.history.replaceState`, pair `@media print` with an in-page Print button (`window.print()`), and keep the `UW SHARED SHELL` parity block byte-identical across TA Allocation and Graduate Review.
- Each part has tests in `tests/wave_av.test.js` (TA Allocation) and `tests/wave-av.test.js` (Graduate Review), is rendered and checked in the browser, and waits for go-ahead before it goes live.

Wave AV tasks

Part 1: fix first (trust, privacy & comfort)

1.  Warm, accurate greetings everywhere — no "Dear there,", "Dear colleague,", "Dear Student," or comma-flipped surnames (`"Dear Marwick,,"`). Introduce one shared greeting helper per app using `Preferred_First`, then parsed first name (handling `"Last, First"`), then a clean name-free `"Hello,"`. Fixes: Graduate Review `Automation.gs:50, 51, 58`, `Reviews.gs:123, 368, 370, 440, 550, 622`, `CourseFeedback.gs:810`, `EmailEngine.gs:19, 34-43`, `RosterImport.gs:361-370`, `CoreEmail.gs:533-536`; TA Allocation `AssignmentMailer.gs:14-17`, `StudentAppService.gs:1548-1549, 1618`, `StudentProgressService.gs:422, 522, 530`, `TimesheetReminderService.gs:489, 504`; TA Evaluation `EmailEngine.gs:91, 184-188, 326, 487`.
2.  Remove third-party student text from `localStorage` (zero new spreadsheet tabs needed):
    - **Student Profile (`StudentProfilePage.html:2287-2327`)** already has server autosave (`autoSaveGpaMeetingNoteDraft`, `:2399-2473`). Remove the `localStorage` fallback (`uw_gpa_note_draft_*`), keep in-flight text in memory with an inline Retry button on failure, and purge old browser keys on load.
    - **Course Feedback (`FeedbackForm.html:48-150`)** already has server draft storage (`saveFeedbackPage(token, data, false)` in `CourseFeedback.gs:368-427`). Switch it from `localStorage` (`uw_anthro_cf_draft_*`) to dirty-only debounced server autosave (respecting the `120/hr` rate limit and pausing on already-submitted/closed pages with a clear note), clear old browser copies on load, and harmonize saved-at timestamps to 12-hour `3:42 PM` across Graduate Review (`Index.html:360-365`) and TA Evaluation (`Index.html:1171`).
3.  One unified reduced-motion rule across all three apps: spinners stop and show a dotted ring (`LaunchPage.html:285`, `WorkbenchPage.html:485`, `MidQuarterCheckInPage.html:317`, `StudentApplyPage.html:142`, `TaEvalSandboxPage.html:44`, `Styles.html:73`, `RosterPage.html:315-317`, `GpaTodosPage.html:539`, TA Evaluation `Index.html:183`), the live dot stops pulsing, `ReviewRelease.html:22` (`0.25s` transition) is capped at ≤ 200 ms and paused under reduced motion, TA Evaluation's `html { scroll-behavior: smooth; }` (`Index.html:18`) resets to `auto`, and every `scrollIntoView({behavior:'smooth'})` and `window.scrollTo({behavior:'smooth'})` (\~18 call sites across all three apps) routes through one helper that jumps instead.
4.  Clean up dead code, stray waits and silent publish mismatches:
    - Remove dead red-pulse / reduced-motion unsaved-row rules overridden by calm-gold `!important` in `WorkbenchPage.html:154-162, 205-229, 486-488` and `StudentProfilePage.html:426-429, 929`, plus unused `#todoTooltip` CSS (`GpaTodosPage.html:511-525`), unused `#curationTooltip` (`CurationPage.html:114`) and dead `lnkTimesheet` (`CurationPage.html:258`).
    - Stop `CurationPage.html:270-279` from firing a redundant second `getAseDocumentData()` RPC when a year has not been published yet.
    - Fix `AseDocPage.html:422-453` to pass `STATE.cycleId` explicitly instead of `null` to publish/readiness calls so a concurrent active-year switch in another tab can never publish the wrong academic year.

Part 2: good moments deserve a beat (staff pages — Coordinator & Graduate Program Advisor)

5.  "All caught up" instead of "nothing matches". When a list is empty because the work is done, celebrate it calmly and show what comes next on the calendar: Launch when every task is complete (`LaunchPage.html:4658-4669`, keeping Wave AS's `movedOnCount` check so skipped tasks are never falsely celebrated) reads `"Everything for Autumn 2027 is done. Next: TA evaluations open [date]."`; the ASE Document Editor with no pending faculty requests (`CurationPage.html:294`) and full coverage (`CurationPage.html:285`, dropping all-caps `SATISFIES`); Advising To-Dos on an empty status tab (`GpaTodosPage.html:1064`); Release's `Needs check` tab right after the final comment is checked (`ReviewRelease.html:267`); Annual Review's `Needs decision` and `Escalated` tabs (`Program.html:279, 346`). Keep "no matches" wording only for real filter misses.
6.  Quiet milestones, computed from already-loaded data (zero extra tab reads) and shown once as a calm, dismissible green card (dismissal stored per person in `PropertiesService`, like Advanced):
    - First TA application received for a planning year on Launch (instant reassurance that the application portal is working).
    - Every course in a quarter staffed (today hidden in a tooltip, `LaunchPage.html:4331`).
    - Every annual offer answered; every job description signed.
    - Every funded student-quarter covered, replacing all-caps `"GUARANTEED FUNDING GUARDRAIL OK"` (`WorkbenchPage.html:5044`) with calm sentence case (`"✓ All 25 guaranteed-funding student-quarters are covered."`, and a graceful message when `0` obligations exist yet).
    - All comments checked on Release (coordinated cleanly with existing `#releaseBar.is-ready` at `ReviewRelease.html:395` so two green boxes never stack) and all Annual Review decisions released on `Program.html`.
7.  Publishing ends with a next-step card everywhere. Use the ASE Document Editor's `"Published vX… Next: on Launch, make this the live academic year"` card (`CurationPage.html:232-247`) after publishing from Launch (`LaunchPage.html:3274-3285`) and from the ASE Document page (`AseDocPage.html:441-445`).
8.  Reassuring pre-send safety and human bulk-send results:
    - Batch-send modals on Workbench open with a calm note: *"Nothing is sent until you click the button below."* In Safe Mode, the submit button itself reads `"Send Test Emails to Coordinator Only (N)"` so there is never a moment of doubt.
    - Bulk sends read as a human sentence naming students (not raw assignment IDs or emails) with a Retry action: `"Sent 24 assignment emails. 2 could not be sent: Sam Lee, Ana Ruiz (Retry)."` (`WorkbenchPage.html:2494-2530`).
    - In Safe Mode: `"Sent to you only, as a test (Safe Mode is on)."` instead of `"SAFE MODE: Email redirected ONLY to…"` (`WorkbenchPage.html:2744, 2773`, also replacing raw `r.jobDescStatus`).
9.  Plain-English error messages across both TA Allocation and Graduate Review. Add a tiny shared `uwPlainError(err, action)` helper so toasts and banners that currently pass raw `e.message` (`WorkbenchPage.html:2311, 2504, 2534, 2720, 2751, 2780, 3055, 5456`; `CurationPage.html:184, 199, 251, 313`; `AseDocPage.html:415, 449, 472`; `LaunchPage.html:3283`; `StudentProfilePage.html:3949, 3959`; `ReviewRelease.html:452, 477, 522`; `Program.html:341, 398, 436`; `RosterPage.html:782, 877, 1183, 1370`; `GpaTodosPage.html:943, 978, 1611`) say what did not happen and what to try next, with the technical detail tucked under Advanced.
10. Tactile closure when staff finish an edit or step:
    - Workbench's sticky unsaved-edits bar (`#uwDirtyBar`, `WorkbenchPage.html:566-569`) holds a calm green `"✓ All N rows saved"` beat for 2.5 s before collapsing instead of vanishing abruptly.
    - When an action inside an expanded Launch task (such as publishing or ranking) turns that task complete, briefly highlight the newly earned `✓` (200 ms, off under reduced motion) so the change is unmistakable.
11. Extra care for the Graduate Program Advisor (comfort for non-technical everyday use):
    - Replace the scolding popup when saving an Advising Meeting Note without to-dos (`StudentProfilePage.html`) with a calm inline 2-button choice right above Save: **`Add a to-do`** or **`No to-dos — save note as-is`** (recording `NA` automatically so she never has to remember to type `"NA"`).
    - Expand the autosave line (`StudentProfilePage.html:2458`) to `"✓ Saved automatically at 3:42 PM — safe to close or add a to-do"`.
    - Add a 1-click **"Has open to-dos (N)"** filter pill on the Student Directory (`StudentProfilePage.html:3920`), computed from already-loaded `DIRECTORY_DATA` (0 extra reads), so her advising queue is one click away.
12. A light Pacific-time greeting on Launch and Roster: `"Good morning, Ben"` in front of Focus Now using `GPC_NAME` from Settings (already loaded at `LaunchPage.html:4367`). Add an optional `ADVISOR_NAME` key in `Settings` (0 extra reads) so the Graduate Program Advisor is greeted by name too; other staff see `"Good morning."`.
13. End-of-year reflection card on Launch (shown after Spring's final quarterly task): summarizes the year's TAs placed, offers answered, job descriptions signed and evaluations finished from already-loaded `DASH.metrics` (0 extra reads), with a copy-ready thank-you note to instructors accessible to both the Coordinator and the Graduate Program Advisor.

Part 3: waiting feels shorter & movement feels smooth

14. Launch and Workbench (10 to 20 s loads): one calm page-shaped skeleton (soft grey blocks matching the task table and cards) instead of six scattered spinners (`LaunchPage.html:1096-1235`; `WorkbenchPage.html:565-934`); one honest status line, `"Gathering from four spreadsheets; this usually takes 10 to 20 seconds."`; after 25 s, `"Still working…"`. Workbench tab counts initialize to `"–"` rather than a misleading `"0"` (`WorkbenchPage.html:579-585`).
15. Toasts slide in and fade out smoothly (150 ms, off under reduced motion), pause their auto-close timer while hovered or keyboard-focused (so slower readers are never raced), and for timed Undo toasts align their lifetime cleanly with the Undo window (`WebApp.gs:557`, Graduate Review `Common.html:49-72`).
16. Pages remember where you were (layout only — zero student data stored):
    - Workbench `switchTab` (`WorkbenchPage.html:1479`) updates the browser address via `google.script.history.replace` (preserving `view`, `cycle`, `tab`) and saves the active tab in `sessionStorage` per academic year, with clear precedence: **explicit URL `?tab=` \> `sessionStorage` for the same academic year \> Wave AS time-of-year default**.
    - Remember ASE Document page tab (`AseDocPage.html:282-290`), Launch expanded task rows per academic year (`LaunchPage.html:1519-1528`), and Advising To-Dos status tab, sort order and column-filter toggle (`GpaTodosPage.html:718, 774-777`) — explicitly excluding `#todoSearch` text so student names are never written to `sessionStorage`.
17. Advising To-Dos (`GpaTodosPage.html:933-940, 970-975`): marking a to-do done fades the row out (200 ms, instant under reduced motion) and shows a `"Marked done · Undo"` toast (capturing `prevStatus` and reverting cleanly via `updateGpaTodoStatus`, which already clears `Completed_At`). Quick-add clears the form and student search and pops a toast naming the student.

Part 4: students, TAs and faculty feel seen, supported and respected (after Wave AU's shared header and receipts)

18. First-time TA welcome: snapshot an `Is_First_TA` flag on `Annual_Offers` / `Assignments` at offer creation or send time (checking both `Applications.Prior_TA_Count === 0` and zero rows in `Student_TA_History`, so `getOfferViewData` adds 0 tab reads). When true, TA-0, TA-1 and the Offer page add: `"This is your first TA appointment in Anthropology — welcome to the teaching team."` with a link to [Teaching\@UW](mailto:Teaching@UW){.email} resources (`TEACHING_UW_URL` added to `Config.gs`).
19. Offer accepted & declined (`OfferConfirmPage.html`, `AssignmentMailer.gs`):
    - **Accepted:** Heading becomes `"You're confirmed as TA for ANTH 101 in Autumn 2027"` with the instructor's name, replacing raw codes (`TA-0`, `TA-1`, `AUT27`) and dry `"saved in UW Anthropology department records"` (`:224-247`). Add two pure client-side (0-read) conveniences: **"Add contract start to Google Calendar"** (`calendar.google.com/calendar/render?...`) and **"Email Prof. [Surname]"** (`mailto:` with a polite prefilled subject).
    - **Declined:** Replace punitive crimson (`#991B1B` / `.btn.danger` at `:21-41, 281-286, 316, 371-381`) with calm slate/ochre styling. Remove all talk of `"reassigned promptly"`. When the student chooses *"Obtained funding from elsewhere"*, say `"Congratulations on your other funding, and thank you for letting us know."` Otherwise say `"Thank you for letting us know — we've updated your record and notified [Coordinator]."`
    - Send a short receipt email on both accept (including personal timesheet link & contract start date) and decline (`AssignmentMailer.gs:827-848, 903-932`), honoring Safe Mode.
20. Calmer, clearer TA Application (`StudentApplyPage.html`, `StudentAppService.gs`):
    - Step 1 greets the student by first/preferred name from already-loaded `rosterProfile` with an honest time estimate (`"Welcome, Maya — this usually takes about 10 minutes, and you can save a draft and return anytime before April 15."`) and frames prefilled data warmly (`"We've filled in what UW already has on file — please check it and add anything new."`, `:704-705, 753-755`).
    - Step 3 shows gentle live encouragement next to the checked-criteria count (client-side count of courses covered, reminding students they only need to check subfields they want).
    - Step 4 shows an inline green `"✓ On file (upload only to replace)"` badge right inside each CV/OEA/funding upload card (`:313-340`) plus live filename & size on pick so returning students never panic that their files vanished; already-submitted apps label the primary button `"Save Updates to Application"`.
    - Post-submit `"What happens next"` (`:1214-1225`) drops `GPC`, `ASE` and `TA-0`, adds an optional `"Target date for annual TA offers"` (`Offers_Target_Date`) field to cycle dates (falling back to `"in late spring"` if left blank), and shows real human-formatted dates from `Cycles` (`App_Due_Date`, `Offers_Target_Date`, and `Contract_Start_AU`).
    - Receipt email (`StudentAppService.gs:1602-1607`) replaces the semicolon run-on and raw ISO date with crisp summary lines and `EmailRenderer.gs:215-229`'s numbered `nextSteps` (also fixing the `Email_Log` column keys bug at `:1882-1893`).
21. Assignment emails (`AssignmentMailer.gs`): TA-1/TA-2 subjects and openings use full quarter names (`"Autumn 2027"`, not `"AU27"`, `:66-88`), open directly with the good news (`"You will be the TA for ANTH 101 with Prof. Kim in Autumn 2027."`), and move `"(cc Prof. X as instructor)"` out of the greeting line (`:122`). Wire a real offer response deadline into `getOfferViewData` and TA-0 (replacing the currently dead `OfferConfirmPage.html:334` fallback, coordinated with Wave AU item 4).
22. Week-aware weekly timesheet reminders (`TimesheetReminderService.gs:487-536`): use the quarter week number already derivable from `contractStartForAssignment_` (0 extra reads) for gentle, non-repetitive opening lines (Weeks 1–2 settling in, Week 5 halfway check, Weeks 9–10 finish line), use full quarter names (`"Autumn 2027"`) in the subject, and fix the greeting fallback.
23. Effortless 60-second Faculty Course Update (`FacultyUpdatePage.html`):
    - Show live `"2 of 3 of your courses reviewed"` progress, update local state optimistically on `"No Changes Needed"` (cutting the 2 s reload wait on every click), and advance the stepper to Step 3 only when all of the instructor's courses are reviewed.
    - For faculty with ≥ 2 unreviewed courses, offer a secondary **"Confirm all N remaining — no changes needed"** button so unchanged rosters finish in one click.
    - When all of their courses are reviewed, display a calm green completion card: `"✓ All 3 of your courses for 2027–28 are reviewed. Thank you — you're all set."`
24. Faster, warmer TA Job Description (`JobDescriptionService.gs`, `JobDescriptionPage.html`):
    - Add a zero-extra-read **"Load my previous [Course] draft"** button using the already-loaded `Job_Descriptions` tab (`:279`) to copy duties, hours, cadence, expectations and feedback plan from the instructor's most recent completed JD for that course (strictly excluding prior TA names/emails/signatures).
    - Add concrete example placeholders to the blank expectations and feedback textareas (`:516-518`).
    - Clarify Step 1 completion (`:434`: `"Your part is done — sent to [TA Name] to review and co-sign."`), format signature timestamps in readable Pacific time instead of raw UTC slices (`:418`), use full quarter names in emails (`:153, 449, 596`), and on dual-signing say `"You're all set for the first day of class"` (`JobDescriptionService.gs:592-605`; `JobDescriptionPage.html:402-408`) alongside the client-side Google Calendar link.
25. Supportive Mid-Quarter Check-In (`MidQuarterCheckInPage.html`, `MidQuarterCheckInService.gs`):
    - Add `"Takes ~3–5 minutes"` orientation (`:425`), server autosave (`Draft saved at 3:42 PM`) so thoughtful reflections are never lost, full quarter name in the invite subject (`:341`), and an optional checkbox: *"I'd appreciate a brief check-in from [Coordinator] about something I shared above."* Surface check-in requests clearly on Workbench and Student Profile so none are missed.
    - Thank-you screen (`:683-687`) tells the TA clearly when and how the Coordinator reads responses and follows up.
26. TA Evaluation — less fatigue for instructors, more warmth for both (`ta-evaluation-workflow`):
    - **Post-submit "Next TA evaluation" handoff:** On submit (`WebApp.gs:261-267`, never on page load), call the existing `findOpenRowsForActiveUser_()` (`:473-508`) so instructors with 2–4 TAs see direct `Open next →` links right on the thank-you screen (`Index.html:1054-1080`) and `CompletedView.html`, and when 0 remain see *"That's all of your TA evaluations for [Term] — thank you for wrapping up the quarter with your teaching team."*
    - **Stage 1 friction & safety:** 1-step in-memory **Undo** chip (`"Cleared 18 ratings · Undo"`) on `"Mark all Satisfactory"` and `"Clear all"` (`Index.html:501-502, 840-855`), plus a subtle inline `Insert "No concerns at this time."` helper when `#concerns` is empty (`:556-559`).
    - **Stage 2 psychological safety:** Add one steady line above the instructor's evaluation accordion (`Index.html:601`) framing the self-evaluation as the TA's space to share context and support needs.
    - **Personal thanks:** Add `profName` to `EVAL_META` (`Index.html:767-775`) so signed/finalised screens (`Index.html:1055-1079`, `CompletedView.html:61`) and the completion email (`EmailEngine.gs:416-434`) thank both instructor and TA by name for teaching together that quarter.
27. Graduate Progress Review — warmth on sensitive pages (`grad-progress-review-workflow`):
    - **Student self-report (`Index.html`):** Fix raw `"doctoral committee ?"` (`:458-463`) to `"not yet recorded"` with warm prefill framing; show quiet `✓` section progress on the sticky 4-section jump bar (`:507-515`); fix all three `"for [your own name]"` bugs (`:434, :577, :685`); change the final stage label (`:431`) to `"All done. Thank you."`; thank the student warmly for reflecting on their year and remind them they can reopen or print a copy before meeting their advisor.
    - **Annual review letter (`Index.html:485-492`, `stage === 'ack'`):** Add a calm, rating-neutral introductory note above `Final rating` and `Your letter` explaining that acknowledging only confirms reading, not agreement, and welcoming a written response or meeting.
    - **Faculty Course Feedback (`FeedbackForm.html:72-94, 183-201`):** Show a quiet `✓ Ready` badge on each student card header and a `"Next incomplete ↓"` jump link in the sticky bar (using the completion check already running).
    - **Emails & Home (`CoreEmail.gs`, `Home.html`):** Lead AR-8's subject with thanks while keeping it student-name-free (`CoreEmail.gs:6, 373`: e.g. `"[Grad Student Annual Review] Thank you — your 2027 annual review PDF is ready"`); on `Home.html:98, 132`, tell students and advisors when the next quarter's feedback is expected using the cached `gprStatusDates_()` / `QUARTER_CALENDAR_` schedule (0 extra tab reads).
28. Consistent, audience-appropriate sign-offs across all three apps and every announcement draft:
    - Routine/supportive student & TA mail: `"Warmly,"`
    - Faculty mail (course updates, JD invites, course feedback, TA eval invites): `"With thanks,"`
    - Formal UW Policy 3.7 notices (`ALERT`, `FINAL_ALERT`, `DROP` in `StudentProgressService.gs:520-538`, which currently inherit `"Warmly,"`!): `"Sincerely,"` (`RESOLVED` stays `"Warmly,"`)
    - Fix all remaining outliers and missing closings: `LaunchPage.html:1973, 2104`, `LaunchService.gs:811-833` (Advisor/Committee Audit), `CoreEmail.gs:210, 224, 312` (AR-3), `:382` (AR-8 student branch), `:480` (AR-12), and `ta-evaluation-workflow/EmailEngine.gs:213-217`.

Part 5: craft, accessibility & everyday polish

29. Page-first browser tab titles across all three apps (skipping favicons so there is no external asset dependency): because GAS cross-origin iframes ignore client-side `document.title`, front-load every server-side `.setTitle()` across all `HtmlOutput` returns (`ta-allocation-workflow/app/WebApp.gs:43, 71, 132-143, 165, 377`; `grad-progress-review-workflow/app/WebApp.gs:65-66, 78, 142`; `ta-evaluation-workflow/WebApp.gs:125-127, 522, 536`) with the page name first (e.g., `"Workbench (2027-28) — TA Allocation"`, `"Advising To-Dos — UW Anthropology"`, `"TA Evaluation — UW Anthropology"`) instead of `"UW Anthropology — ..."`, so open browser tabs are recognizable at a glance. Show live waiting counts (such as overdue to-dos) as a calm in-page badge rather than a dynamic tab title.
30. Print styles that actually paginate in Google Apps Script: add shared `@media print` rules (hiding `.uw-suite-bar`, `.uw-status-strip`, `#uwStaffBack` and action buttons, adding page title, printed date and `"Confidential: FERPA"` / `"Confidential: ASE Personnel Record"` footer) AND a small in-page **"Print / Save PDF"** button (`window.print()`) on Student Profile, Workbench Summary, Release, Advising To-Dos, and Annual Review / TA Evaluation receipts (since browser `Ctrl+P` on the outer `script.google.com` frame truncates multi-page iframes).
31. One visible 3 px gold `:focus-visible` keyboard focus ring on every button, link and input across all three apps (matching Graduate Review `Styles.html:74`), removing `outline: none` overrides at `WorkbenchPage.html:186`, `LaunchPage.html:841, 875`, `MidQuarterCheckInPage.html:148`, and aligning `GpaTodosPage.html:162, 195`.
32. Everyday ergonomics: `/` focuses the search input on Students Directory (`#dirSearchInput`), Student Profile quick-switch (`#hdrQuickSwitchInput`) and Advising To-Dos (ignored while typing in an input/textarea); Escape consistently closes every custom modal across all three apps; every Copy button briefly shows `"✓ Copied"` on the button itself for 2 s with `aria-live` confirmation (`LaunchPage.html:3442`, `WorkbenchPage.html:1768`).

*(Implementation notes locked in from the 2026-12-09 code audit: both `StudentProfilePage.html` and `FeedbackForm.html` already have server-side draft storage so Part 1 item 2 needs zero new spreadsheet tabs; `Launch`'s end-of-year note needs zero extra tab reads using `DASH.metrics`; `AseDocPage.html` passes `STATE.cycleId` explicitly rather than `null` for safety; and favicons are intentionally omitted in favor of page-first server tab titles.)*

------------------------------------------------------------------------

## Security Hardening (Wave AW, agreed 2026-12-09 — Parts 1–4 DEPLOYED LIVE)

Covers all four apps (TA Allocation, Graduate Review, TA Evaluation, Curriculum Forecast) plus repo-wide hygiene. Full findings table (1 Critical, 18 High, 21 Medium, 9 Low) and exact severity breakdown live in [security-audit-plan.md](file:///C:/Users/bmarwick/.gemini/antigravity-cli/brain/88c98a18-1d08-47c5-bf6f-44f11f6899ad/security-audit-plan.md) (`~/.gemini/antigravity-cli/brain/88c98a18-1d08-47c5-bf6f-44f11f6899ad/security-audit-plan.md`). Verified safe in the audit: zero real student PII/FERPA rosters or API keys/credentials in tracked files or git history.

Agreed decisions (2026-12-09): - **Curriculum Forecast iframe embedding (`SEC-06`):** Confirmed from `curriculum-forcast-public-page/README.md` that the department website links (not embeds) the web app -\> switch straight to `HtmlService.XFrameOptionsMode.DEFAULT`. - **Advising notes on GPC advisees (Part 2):** Keep visible to the GPC with an explicit disclosure note in the Advising UI. - **Repo resource IDs (Part 4, Item 11):** Keep current IDs in `Config.gs` and READMEs as-is (private repo). - **Order:** Part 1 deployed live 2026-12-10; user directed starting Wave AX next, returning to Wave AW Parts 2–4 afterward.

Delivered in four prioritized parts (each with regression tests in `tests/wave_aw.test.js` / `tests/wave-aw.test.js`, diff review, and browser smoke check before deploy).

Wave AW tasks

Part 1 (P0 — Immediate): Privilege escalation, XSS, CSRF & broken access control — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @77`, `Graduate Review @60`, `TA Evaluation @26`; 79/79 suites passing, 10/10 Chrome PASS; Curriculum Forecast hardened in git, ready for Apps Script editor sync)**

1.  Lock down privileged role configuration (`SEC-01`, `SEC-02`, `SEC-03`):
    - **TA Allocation:** Add `assertGpc_()` in `Config.gs` and enforce it on `saveGpcSettings()` (`LaunchService.gs:5190-5302`), `promoteDryRunCycleToLive()` (`LegacyDryRunImporter.gs`), and toggling `SAFE_MODE_EMAIL_ONLY`. Prevent blanking `ADVISOR_EMAIL` silently or removing the last active GPC.
    - **TA Evaluation:** Pin `ADMIN_EMAIL`, `APP_URL`, `ARCHIVE_FOLDER_ID`, and `SHEET_PROTECTION_ENABLED` in `ScriptProperties` / `Config.gs` instead of editable `Settings` rows (`Config.gs:454-477`); validate `APP_URL` strictly against `^https://script\.google\.com/a/macros/uw\.edu/s/[A-Za-z0-9_-]+/exec$`. In `executeCompletionRetry_()` (`DeadLetterQueue.gs:193-209`), look up `finalPdfFileId` from the master row and verify its parent folder is `ARCHIVE_FOLDER_ID` instead of trusting `Payload_JSON.fileId`.
    - **Graduate Review:** Decouple global `isAdmin_()` (`Security.gs:64-101`) from the external TA Allocation `Settings!ADVISOR_EMAIL` sheet (configure Graduate Review admin/GPA emails locally in `Config.gs`/`ScriptProperties`, or restrict synced advisor access strictly to `AdvisingService.gs`).
2.  Eliminate stored DOM XSS & URL-scheme injection (`SEC-04`, `SEC-05`, `SEC-06`):
    - Add a shared `safeHref_(url)` allowlist (`^https://`, and `https://(docs|drive).google.com/` for timesheets/attachments) server-side in `EvaluationBridge.gs:2857`, `EmailRenderer.gs:105`, `AdvisingService.gs:79-108`, `CoreEmail.gs:490`, and `curriculum-forcast-public-page/Settings.gs` & `Setup.gs` (making invalid `webAppUrl` a hard `'error'` at `Setup.gs:226`), plus client-side `safeHref()` before rendering any dynamic `href` across all `.html` templates.
    - Refactor all inline `onclick`/`onchange` string interpolations (`esc()` inside JS string literals) to `data-*` attributes + delegated `addEventListener` handlers in `GpaTodosPage.html:1080, 1394, 1479-1493`, `CurationPage.html:292-313` (also fix `esc()` at `:126` to escape `'`), `FacultyUpdatePage.html:528-547`, `WorkbenchPage.html:1916, 3300-3304, 4300, 4435, 4940`, `StudentProfilePage.html:2756-2833`, `LaunchPage.html`, `AseDocPage.html:348`, and `TaEvalSandboxPage.html:150, 185`.
    - Strictly validate `meetingDate` (`^\d{4}-\d{2}-\d{2}$`) and `studentEmail` (`@uw.edu`) in `AdvisingService.gs:19-27, 403-475`.
    - In `curriculum-forcast-public-page/Code.gs:8, 14`, remove `XFrameOptionsMode.ALLOWALL` unless external iframe embedding is required (if required, split the public read-only view into a separate Apps Script project with no setup/admin RPCs).
3.  Eliminate admin CSRF over GET & unauthorized views (`SEC-07`, `SEC-08`, `SEC-16`):
    - **TA Evaluation:** Remove `?action=regen` and `?action=regen_pdf` from `doGet` (`WebApp.gs:26-34, 539-635`); keep regeneration strictly in `SheetAdmin.gs` menu dialogs (or an authenticated `google.script.run` admin dialog). Require participant (`profEmail`/`taEmail`) or `ADMIN_EMAIL` check before rendering `row` metadata in `CompletedView.html` (`WebApp.gs:59-72`).
    - **TA Allocation:** Gate `submitFacultyCourseAction()` (`FacultyUpdateService.gs:90-125`) against an authoritative instructor allowlist (`Instructors` tab + exact `Lead_Instructors` email match + `isAdminEmail_`), derive `Instructor_Name` server-side from the directory/session (never client payload), replace substring NetID matching (`indexOf`, `:54`) with exact email match, and restrict `CONFIRM_NO_CHANGE` auto-confirmation to matched instructors or admins.

Part 2 (P1 — High): FERPA boundaries, recusal integrity & token state machines — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @82` [minified], `Graduate Review @64`, `TA Evaluation @29`; 57/57 TA Allocation + 20/20 Graduate Review + 4/4 TA Evaluation + 100% Curriculum Forecast tests passing; 6/6 Chrome `@HEAD` views PASS with 0 app JS errors)**

4.  Enforce Policy 3.7 & Advising confidentiality (`SEC-09`, `SEC-10`, directory leak):
    - Restrict `composePolicy37EmailPreview`, `recordPolicy37Action`, `resolvePolicy37Action` (`StudentProgressService.gs:563-776`), and full `policy37` detail in `getUnifiedStudentProfile` (`EvaluationBridge.gs:1810-1837`) to `isGpaOrGpcEmail_()` with advisor/chair recusal checks (exposing only the boolean `blocksTaEligibility` flag to general admins in Workbench).
    - Fix `StudentAppService.gs:2898` (and verify `RankingEngine.gs`) to read `Academic_Progress_Actions` via `readAdvisingTabObjects_()` so Policy 3.7 alerts actually block TA eligibility on Workbench.
    - Move confidential GPA advising attachments (`StudentProgressService.gs:965-983, 1848-1950`) out of shared `ARCHIVE_FOLDER_ID` into a dedicated, strictly permissioned `ADVISING_ARCHIVE_FOLDER_ID` (failing closed instead of falling back to deployer root Drive) and enforce `validateUploadedFile_()` extension/MIME allowlists.
    - In `getUnifiedStudentDirectory()` (`StudentProgressService.gs:2616-2657`), read `GPA_Todo_Items` and `GPA_Meeting_Notes` only when `isGpaOrGpcEmail_()` is true.
5.  Close Graduate Review recusal & FERPA gaps (`SEC-11`–`SEC-15`, `coordinatorSummary`):
    - Block `addCoInstructor()` (`RosterImport.gs:895-917`) and `reissueRequest()` from adding `GPC_EMAIL` on courses containing a recused advisee (unless listed in official Time Schedule `Instructor_Names`), and emit `Audit_Log` entries (`logEvent_`) on `addCoInstructor`, `saveInstructor`, and `saveInstructorsBatch`.
    - Set `commentVisibility_('REVISED_AFTER_RELEASE').student` to `false` (`CoreStates.gs:96`) or stage post-release revisions until re-checked by the reviewer.
    - Remove the `Advisor_Emails` bypass in `closeFollowup()` (`CourseFeedback.gs:674-696`) so only `canReviewStudent_()` can close follow-ups.
    - Harden `gpcRecusedFor_()` and `canReviewStudent_()` (`Security.gs:113-143`) to **fail closed** when a `Students` row is missing, and always pass `{ Email: studentEmail }` and `review` from every caller (`CourseFeedback.gs`, `Confidential.gs:33-39`, `PdfEngine.gs:112-178`, `Automation.gs:33-172`).
    - Clear `Secure_Token` and `Token_Expiry` on `NOT_MY_COURSE` and `REISSUED` (`CourseFeedback.gs:458-516`), and short-circuit `loadFeedbackPage()` (`:287-347`) for those statuses with zero student rows.
    - Restrict `coordinatorSummary()` `recommendedRating` (`CourseFeedback.gs:866-877`) to post-advisor stages (`PROGRAM_PENDING`+) with recusal filtering, and log `CONFIDENTIAL_READ` when `programViewData()` (`Reviews.gs:430`) returns non-empty `calibrationNotes`.
6.  Enforce strict state machines & expiry across all tokenized workflows (`SEC-17`, post-release guards):
    - **TA Allocation:** Enforce `Token_Expiry` and exact `row.Status` transitions in `submitSafeModeProfEval` (`PROF_EVAL_PENDING`), `submitSafeModeTaResponse` (`TA_RESPONSE_PENDING`), and `submitSafeModeProfFinalSign` (`PROF_SIGN_PENDING`, clearing/rotating `Secure_Token` on `COMPLETED`) (`EvaluationBridge.gs:2714-2997`); restrict `respondToTaOffer` (`AssignmentMailer.gs:765-946`) to `OFFER_SENT`/`CHANGE_SENT` unless `actingAsStaff`; reject instructor edits to `COMPLETED` Job Descriptions and require `TA_REVIEW_PENDING` for TA signoff (`JobDescriptionService.gs:369-630`).
    - **Graduate Review:** Enforce `x.r.Status === 'PROGRAM_PENDING'` in `saveProgramStage` (`Reviews.gs:467`), `!r.Released_At` in `saveSynthesis` (`CourseFeedback.gs:771`), and protect already-released comments in `saveFeedbackPage` (`CourseFeedback.gs:401-435`), adding `Audit_Log` entries.
    - **TA Evaluation:** Track `Last_Draft_Date` separately from `Last_Action_Date` in `saveDraftData` (`WebApp.gs:301`) so draft saves cannot suppress reminders/escalations, cap token auto-extension (`Security.gs:370-421`), and omit `evalId` and stage/role hints from unauthorized `ErrorView.html` (`WebApp.gs:85-90`).

Part 3 (P2 — Medium): Formula injection, file/input hardening & concurrency locks — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @83` [minified], `Graduate Review @65`, `TA Evaluation @30`; Curriculum Forecast + legacy script committed in git; 57/57 TA Allocation + 20/20 Graduate Review + 4/4 TA Evaluation + 100% Curriculum Forecast tests passing; 7/7 Chrome `@HEAD` views PASS with 0 app JS errors)**

7.  Universal spreadsheet formula-injection neutralization (`SEC-18`):
    - Add a centralized `sanitizeSheetCell_(v)` helper in each app (prefixing `'` to strings matching `/^[\s\t\r]*[=+\-@]/`) and wire it into every generic writer (`TA Allocation Config.gs:770-819`), all log/DLQ/audit appenders (`Logs.gs`, `DeadLetterQueue.gs`, `AuditLog.gs`), batch `getValues()` → `setValues()` rewrites (`RosterImport.gs:721`, `pruneOldLogs_`, `pruneDeadLetters_`), `curriculum-forcast-public-page` (`Scraper.gs:201`, `DataCheck.gs:211`, `Conflict Report Script.gs`), and `google-apps-ta-allocation-workflow.gs:1256`.
8.  Drive, upload, SSRF, `postMessage` & email hardening:
    - Explicitly call `file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE)` on all generated PDFs, CVs, and timesheets; wrap `generateJobDescriptionPdf_()` (`JobDescriptionService.gs:498-530`) in `try/finally`; permanently delete (or blank before trashing) temporary OCR and PDF scratch Docs across all 3 apps rather than leaving FERPA text in Trash for 30 days.
    - In `ta-evaluation-workflow/Timesheet.gs:17-18, 62, 119`, validate OOXML ZIP entries (`[Content_Types].xml`, reject `vbaProject.bin`/macros) or restrict to PDF/PNG/JPG, and verify `fileId` belongs to the `Time sheets` folder in `getTimesheetForSignoff`.
    - Cap `uploads.oeaFiles.length` (max 10) and add `CacheService` per-user rate limits on `saveStudentApplication` (`StudentAppService.gs:1741`) and Grad Review `uploadCv` (`WebApp.gs:756`, plus `%PDF-` magic-byte verification, `Audit_Log`, and trashing/unsharing superseded CVs).
    - Allowlist `^https://([a-z0-9-]+\.)?washington\.edu(/|$)/i` for `UrlFetchApp.fetch` in `curriculum-forcast-public-page/Setup.gs:256` & `Scraper.gs:111, 138`.
    - Bind `RosterPage.html:749-808` `postMessage` listener to `e.source === expectedWindow`, a per-request nonce, active pending flag, and explicit user confirmation before `importMyGradPrefill`.
    - Do not pass untrusted `suggested` text through `renderInline_()` (`CoreEmail.gs:175, 490`), and HTML-escape alert fields in both `Alerting.gs` files (`ta-evaluation-workflow/Alerting.gs:258-268`, `grad-progress-review-workflow/app/Alerting.gs:212-222`) plus fallback email builders (`StudentAppService.gs:1625`, `MidQuarterCheckInService.gs:443`) and `WebApp.gs:1106`.
9.  Concurrency (`LockService`) & Safe Mode defense-in-depth:
    - Wrap `dailyRun`, `launchCourseFeedback_`, `launchAnnualCycle_`, `launchMaCheckins_`, `loadFeedbackPage` lock acquisition, `checkComment`/`returnComment`/`resolveComment`/`saveSynthesis`/`saveProgramStage`/`returnToAdvisor`/`recordAlertSent`, `importMyGradPrefill`, `publishAseDocumentSnapshot`, `launchLiveTaEvaluationsFromApp`, `sendLiveTaEvaluationReminderFromApp`, `uploadCv`, and Safe-Mode eval submits in `LockService.getScriptLock()` (invalidating in-memory caches inside the lock).
    - Fix `StudentAppService.gs:1850-1857` to write updated rows before trimming only trailing rows (removing the full-tab `clearContent()` data-loss window).
    - Route `EvaluationBridge.gs:3794, 3947` through `sendFormattedTaEmail_()` and add `assertAdmin_()` at line 1 of all 19 `SheetAdmin.gs` menu wrappers.

Part 4 (P3 — Hardening): Least privilege, scopes & repo hygiene — **DEPLOYED LIVE 2026-12-10 (`Graduate Review @66`, `TA Evaluation @31`; Curriculum Forecast pinned `appsscript.json`, internal `_` helpers, trigger handler check & `rel="noopener noreferrer"` committed in git; TA Allocation unchanged on `@83`; 20/20 Graduate Review + 4/4 TA Evaluation + 100% Curriculum Forecast tests passing; 5/5 Chrome `@HEAD` views PASS with 0 app JS errors; repo resource IDs kept as-is per 2026-12-09 decision; Item 12 optional future upgrade)**

10. Minimize OAuth scopes & harden manifests: remove unused `script.external_request` from `ta-evaluation-workflow/appsscript.json`, commit a pinned least-privilege `appsscript.json` for `curriculum-forcast-public-page`, add explicit `XFrameOptionsMode.DEFAULT` on `message_()` and `roleGate_()` (`grad-progress-review-workflow/app/WebApp.gs:78, 142`), escape `\u2028`/`\u2029` in `dataJson` (`:61`), and rename unguarded internal helpers in `curriculum-forcast-public-page` with trailing `_` while tightening `requireDirectRun_(e, handlerName)`.
11. Eliminate live tokens in DLQ & clean up public docs: store only `{ evaluationId, stage }` in `ta-evaluation-workflow` `Dead_Letter_Queue` (rebuilding token links on retry instead of retaining live `Secure_Token` HTML for 90 days); add SRI `integrity` hashes and `rel="noopener noreferrer"` to `curriculum-forcast-public-page`; move hardcoded production resource IDs (including `CONFIDENTIAL_SPREADSHEET_ID` in `grad-students/README.md`) to `ScriptProperties` if the repo stays public.
12. Long-term architectural upgrade (optional): deploy the three operational web apps under a dedicated UW Anthropology role/service Google account instead of a personal faculty GPC account to isolate personal Drive/Gmail from `USER_DEPLOYING` web-app execution and resolve the structural conflict where a faculty GPC owns the `Confidential` spreadsheet.

Agreed decisions recorded above (2026-12-09).

------------------------------------------------------------------------

## Page-Load Performance Speedup (Wave AX, started 2026-12-10 — Parts 1–4 DEPLOYED LIVE)

Covers all four apps (TA Allocation, Graduate Review, TA Evaluation, Curriculum Forecast). Full bottleneck profiling, latency tables, and architecture notes live in [performance-speedup-report.md](file:///C:/Users/bmarwick/.gemini/antigravity-cli/brain/88c98a18-1d08-47c5-bf6f-44f11f6899ad/performance-speedup-report.md) (`~/.gemini/antigravity-cli/brain/88c98a18-1d08-47c5-bf6f-44f11f6899ad/performance-speedup-report.md`). Resolves the open latency problem measured in Wave AQ item 9 (`Launch` 15–19 s, `Workbench` 12–16 s, `Roster` 8–14 s, `Curriculum Forecast` 5–10 s, `TA Evaluation` 3–5 s) with a target of **\<0.5–1.5 s warm/pre-warmed** and **\~1.5–3 s cold**, while storing **zero student data in browser `localStorage`** and keeping **zero staleness after local edits**.

Delivered in four parts, each measured before and after with `?timing=1` (3 consecutive loads per page) and unit tests (`tests/wave_ax.test.js` / `tests/wave-ax.test.js`) before deploy.

Wave AX tasks

Part 1: Quick wins & zero-read `doGet()` (eliminates wasted RPCs, duplicates & blocking opens — 40–60% faster immediately) — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @78`, `Graduate Review @61`, `TA Evaluation @27`; 80/80 suites + 31/31 core acceptance tests passing; 9/9 Chrome `@HEAD` views PASS with 0 app JS errors; `?timing=1` 3×: Launch `doGet` 3,358→207–456 ms, server 17.2/13.4/10.3 s [6.5–8.0 s in 15 serial Master reads]; Workbench `doGet` 126–435 ms, server 11.9/10.8/13.4 s [7.4–9.4 s in 16 serial Master reads]; Roster \~5–8 s, Release/Annual Review \~3–5 s, TA Eval \~1–2 s)**

1.  **TA Allocation — kill duplicate opens, silent read-time writes & wasted Google Doc reads:**
    - Route `readExternalTaEvaluations_()` (`EvaluationBridge.gs:277`), `readGradReviewPublicTables_()` (`EvaluationBridge.gs:1658`), and `loadMyGradLinksForProgress_()` (`StudentProgressService.gs:2015`) through `uwOpenSpreadsheet_()` and in-request tab caches (fixes TA Eval opened 3× on Workbench / 2× on Launch, and Grad Review opened 2× on Student Profile & Directory).
    - Pass already-read tabs into `getRosterFreshnessSummary()` (`LaunchService.gs:4535-4589`), `getWorkbenchTaEvaluations_()` (`StudentAppService.gs:3370`), and `loadMyGradLinksForProgress_()`.
    - Gate `syncAssignmentLifecycleStatuses_()` (`TimesheetReminderService.gs:247-284`) to run at most once per Pacific calendar day via `CacheService`/`PropertiesService` (eliminates both duplicate `Assignments` reads and silent read-time writes).
    - Stop calling `buildAseDocumentPayload_()` (which opens the Part I Google Doc via `DocumentApp.openById()`) from `getStudentApplicationData()` (`StudentAppService.gs:1399`) and `getFacultyUpdateData()` (`FacultyUpdateService.gs:44`); cache `readPart1DocText_()` (`AseDocService.gs:179`) in `CacheService` (15-min TTL or Drive `modifiedTime`-keyed).
    - Cache `Settings` + `Cycles` in `CacheService` (invalidated on write) so `doGet()` (`WebApp.gs:78-167`) performs zero Master Spreadsheet opens; skip Grad Review `Reviews`/`Course_Feedback`/`Feedback_Records` reads on `getUnifiedStudentProfile()` when `!gradReviewAccess.allowed`, and skip `ensureSheetHeaderColumns_()` on read paths (`StudentProgressService.gs:1032`).
    - Fold `Annual_Offers` into `getWorkbenchData` (killing the automatic 2nd `loadAnnualOffers()` RPC at `WorkbenchPage.html:5524`) and return `latestSnapshot` from `getCurationQueueData` (killing the automatic 2nd `getAseDocumentData()` RPC at `CurationPage.html:520-535`).
2.  **Graduate Review — collapse multi-hop waterfalls & kill N+1 `DriveApp` / `Audit_Log` scans:**
    - Merge `rosterPageData` + `launchReviewData` (`RosterImport.gs:276, 350`, `RosterPage.html:1383, 1443`) into 1 RPC (eliminating 1 full GAS round-trip, 1 external TA SS open, and 6 duplicate tab reads; drop duplicate `pages` array and scope `courseTitles` to the selected quarter).
    - Merge `alertTracker()` into `programViewData()` (`Reviews.gs:402, 644`, `Program.html:335, 342`), and defer opening the `Confidential` spreadsheet (`Reviews.gs:430-431`) until a reviewer opens a card (using a `Has_GPC_Note` flag on `Reviews`).
    - Replace Roster's full `Audit_Log` scan (`RosterImport.gs:186`) with a tiny latest-action timestamp map in `ScriptProperties`/`CacheService` updated inside `logEvent_()`.
    - Cache `readTaAllocCoursesForTitlesSafe_()` (`RosterImport.gs:91`, 6 h), `cfScheduleOverrides_()` (`CourseFeedback.gs:36-74`, eliminating blocking Main SS read in `?view=release` `doGet()`), and GPC-recused student emails (`Security.gs:113-133`, eliminating hidden `Reviews` reads on Release & cold `doGet()`); unify `syncedAdvisorEmailsSafe_()` (`Security.gs:64`) and `syncedTaStaffEmailsSafe_()` (`WebApp.gs:163`) into one cached read and skip it on non-staff pages.
    - Replace N+1 `DriveApp.getFileById(id).getUrl()` calls (`CourseFeedback.gs:837`, `Reviews.gs:215`) with deterministic `'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view'`; remove `advEnsureSheetHeaders_()` from read-only `advReadTableSafe_()` (`AdvisingService.gs:183`), cache `headersOf_()` (`Sheets.gs:55-60`), and update `ReviewRelease.html:521-566` in place after Check/Return/Resolve instead of reloading all 6 tabs.
3.  **TA Evaluation — kill redundant post-load `loadDraftData` RPC & cache `Settings`:**
    - Embed `pickStageFields_(stage, row.dataPayload)` directly inside `doGet()` (`WebApp.gs:110-124`) as `<script id="initial-draft" type="application/json">` and hydrate synchronously, removing the automatic post-load `loadDraftData(token)` RPC (`Index.html:1190-1202`, saving 1.5–3 s + 2 full `TA_Evaluations` reads + 1 `Settings` read).
    - Back `getConfig_()` (`Config.gs:108-129`) with `CacheService` (invalidated in `invalidateConfigCache_()` and `onEdit`), and use static `CONFIG.STATUSES`/`CONFIG.ACTIONS` directly.
    - Remove the duplicate `detectDraftStage_()` lookup in `saveDraftData` (`WebApp.gs:289-297`), reuse already-read rows in `findOpenRowsForActiveUser_()` (`:473-508`, checking `row.status` before `JSON.parse`), and avoid `SpreadsheetApp.flush()` inside `doGet()` (`Security.gs:370-421`).

Part 2: Sheets API v4 `batchGet`, column pruning & O(1) lookups (cold loads drop from 12–19 s → 1.5–3 s) — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @79`, `Graduate Review @62`, `TA Evaluation @28`; 80/80 suites + 31/31 core acceptance tests passing; 100% Chrome `@HEAD` PASS with 0 app JS errors; `?timing=1` warm server work: Launch `2.19 s` [down from 10.3–17.2 s, 0 external opens], Workbench `1.35–1.57 s` [8×–10× faster, 0 external opens], Student Directory `0.87 s`, Curation `1.49 s`, Apply `1.29 s`, Roster `0.70–0.92 s`, Release `0.38–0.68 s` [\~18× faster after `gpcRecusedReviewStudentsMap_` memo], Annual Review `0.27 s`, Advising To-Dos `0.55 s`)**

4.  **Enable Sheets API v4 (`Sheets.Spreadsheets.Values.batchGet`) with zero new OAuth scopes:**
    - Add `{ "userSymbol": "Sheets", "version": "v4", "serviceId": "sheets" }` to `appsscript.json` across TA Allocation, Graduate Review, TA Evaluation, and Curriculum Forecast (`spreadsheets` scope is already authorized).
    - **TA Allocation (`Config.gs:663-768`):** Add `uwLoadReadsPreload_(ssId, tabNames)` (normalizing short trailing rows, using `UNFORMATTED_VALUE` + `FORMATTED_STRING`, intersecting against cached sheet titles so optional tabs never 400, and guarding with `typeof Sheets !== 'undefined'` for Node tests). Wire into Launch, Workbench, Student Profile, Directory, Student Apply, Curation, Faculty Update, and ASE Doc (15–23 Master reads → **1 call**, 6–8 Grad Review reads → **1 call**).
    - **Graduate Review (`Sheets.gs`):** Add `batchReadTables_(rangesMap)` with column pruning (`Students!A:T` skips col U `Courses_JSON`; `Reviews!A:N` skips cols Q–U JSON blobs when unneeded) and single-call date formatting.
    - **TA Evaluation (`WebApp.gs:328-369`):** Replace O(N) full-sheet `findRowByToken_()` scans with a `CacheService` row-index cache (`tok_<token> -> { rowNum, colMap }`) + single-row read (falling back to `createTextFinder(token)` on only the token column on miss) so load latency stays O(1) as historical rows grow.
    - Extend `?timing=1` instrumentation to Student Profile, Curation, Student Apply, and Graduate Review admin pages.

Part 3: Write-through `CacheService`, inline `doGet()` bootstrap, progressive hydration & zero-CDN Forecast (warm & morning loads drop to \<0.5–1.5 s) — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @80`, `Graduate Review @63`; Curriculum Forecast updated in git for manual Apps Script editor sync; 57/57 TA Allocation + 20/20 Graduate Review + 4/4 TA Evaluation + 100% Curriculum Forecast tests passing; 100% Chrome `@HEAD` PASS with 0 app JS errors; `?timing=1` warm inline `#uw-bootstrap` hits: Launch `0.40–0.41 s` [`Waiting: 0 ms`, 0 sheet reads], Workbench `0.51–0.88 s` [`Waiting: 0 ms`, draw `2–3 ms`, lazy secondary tabs verified], Roster `0.49–0.71 s` [`Waiting: 0 ms`, 0 sheet reads], Release `2.92 s` [lazy tabs verified], Advising To-Dos `3.36 s`)**

5.  **Zero-staleness write-through `CacheService` + inline `doGet()` bootstrap + business-hours pre-warmer:**
    - Maintain a tiny `DATA_VERSION` counter in `ScriptProperties` + `CacheService` bumped centrally by every Master/Main write helper.
    - Store gzipped (`Utilities.gzip` + base64, chunked under 90 KB) view snapshots under `v{DATA_VERSION}_{view}_{cycle}` in `CacheService.getScriptCache()` (short 2–5 min TTL for external read-only sheets with `bypassCache` on manual Refresh).
    - On cache hit inside `doGet()` (\~30 ms), embed snapshot JSON directly into `<script id="uw-bootstrap" type="application/json">` so the browser renders immediately with **0 `google.script.run` RPCs and 0 sheet reads**; on cache miss, return the skeleton shell immediately and hydrate via 1 `batchGet` RPC.
    - Add an optional lightweight 5-minute M–F (7 AM–7 PM Pacific) trigger that pre-warms Launch, Workbench, Roster, and Curriculum Forecast cache entries so even the first click of the morning hits a warm cache.
6.  **Slash payload bloat & lazy-render hidden tabs:**
    - **Workbench:** Drop redundant `applications`, `applicationEligibility`, and unfiltered `liveTaEvaluations` (`StudentAppService.gs:3438-3476`); support active-tab-first loading (shipping active tab + lightweight badge counts first, prefetching/lazy-loading secondary tabs); lazy-render the 6 hidden tabs (`WorkbenchPage.html:5513-5519`); pre-index `jobDescriptionStatusFor()` (`:3398`) and memoize `buildApplicantDirectoryRows()` (`:4497`).
    - **Launch:** Drop dead `metrics.stages` (`LaunchService.gs:4895`), stop shipping `prefillBridge.rules` (use existing `getTranscriptPrefillBridgeConfig()` at `:5825`), filter `liveTaEvaluations.rows` to the active cycle (or load on Q5 expand), move static `ADVISOR_COMMITTEE_AUDIT_NOTICE_TEXT_` to client/lazy load, and render task bullet SVGs on the client instead of shipping \~30 KB of `<svg>` strings. Cache tooltip dimensions on `show()` (`WebApp.gs:617`).
    - **Graduate Review:** Lazy-load `ReviewRelease` `followups`/`records` on tab click, `GpaTodosPage` `hiddenNotes`/`revisionHistory` on `<details>` expand (deduplicating `noteText` by `noteId`), and `Program` `courseFeedback` on card expand.
7.  **Curriculum Forecast — sub-second public & schedule dashboards (`curriculum-forcast-public-page`):**
    - Add gzipped `CacheService` (15–30 min TTL, invalidated on `writeSettingsTab_`, `applySettings`, `updateReferenceTabs_`, plus a `"Clear public page cache"` menu item) + inline bootstrap JSON in `doGet()` (`Code.gs:1-15`), falling back to 1 combined `batchGet` RPC on miss (instead of 3 executions + 5–6 live-`IMPORTRANGE` reads).
    - In `ScheduleDashboard.html:5-11, 64-84, 261`, replace the render-blocking 3.5 MB Plotly + jQuery + Select2 `<head>` stack with a \~120-line pure CSS Grid/SVG horizontal bar renderer + native multi-select (or `plotly-basic` with `defer` + `Plotly.react()`).
    - In `Index.html:6, 93-98, 112-116`, remove `window.onload` wait on Google Fonts (add `rel="preconnect"`), decode HTML entities on `bodyText` during scrape (`Scraper.gs:81-85`), remove per-row `<textarea>` allocations in `decodeThenEsc()`, and lazy-populate `.course-desc` on click. Hoist `prefixMap_(prefixes)` outside the row loop (`Code.gs:195`) and gate debug `console.log()` calls.

Part 4 (Optional): Deploy-time HTML/JS minification — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @81`; staging minifier `ta-allocation-workflow/scripts/clasp-push-minified.js` saves `281.8 KB / -21.3%` across all 12 TA Allocation HTML templates [`1,324.6 KB -> 1,042.8 KB`] while keeping repo source files untouched; 15/15 `wave_ax.test.js` passing; 5/5 Chrome `@HEAD` views PASS with 0 app JS errors)**

8.  Add a lightweight pre-`clasp push` Node build step that strips comments and excess whitespace from the 212–363 KB TA Allocation HTML templates (`WorkbenchPage.html`, `LaunchPage.html`, `StudentProfilePage.html`) in a staging directory (keeping repo source files untouched and readable), cutting HTML transfer and JS parse time by \~30–45%.

Agreed decisions (2026-12-10):

- **Business-hours pre-warmer trigger (Item 5):** Yes — add a lightweight M–F 7 AM–7 PM Pacific 5-minute trigger with install/remove helpers to keep Launch, Workbench, Roster, and Curriculum Forecast warm for instant first-click loads.
- **Schedule Dashboard chart renderer (Item 7):** Replace Plotly + jQuery + Select2 with a zero-dependency pure CSS Grid/SVG weekly schedule renderer + native multi-select (\~98% less JS, zero external CDNs).
- **Deploy-time minification (Part 4):** Yes — build the staging-folder pre-`clasp push` minifier for the large TA Allocation HTML templates (keeping repo source files clean and readable).
- **Deployment cadence:** Push and verify each part on `@HEAD`, then pause for explicit user go-ahead before each live deploy (Curriculum Forecast updated in git for manual Apps Script editor sync).

Wave AY tasks — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @84` [minified], `Graduate Review @67`; 58/58 TA Allocation + 20/20 Graduate Review tests passing; all 8 items verified read-only on `@HEAD` with 0 app JS errors)**

1.  Seems to be a mismatch between active year in the top banner, and active year in the tabbed tables on the workbench page. e.g. TA evaluations says 'there are 14 live evals for Autumn 2026" but I can't see any in the table, and the toggle at the header banner says wer are active on 2027-2028. When I switch the header button to 2026-27, I see in the TA evaluations table: "No TA evaluations yet for 2027-28. There are 14 live evaluations for Autumn 2026. To see them, choose that academic year in the switcher at the top of the page." I also see in the "all terms" filter: Autumn 2026 (shows a table I expect to see) and 'AUT26' (shows nothing, unexpectedly). You check this in the browser, has it been fixed by an earlier wave? Diagnose, explain, and, if necessary, fix.
2.  'Instructor Feedback on Graduate Students in Courses' in Q4 should show the full details for the table under 'Check before launch' on the roster. This table should show when we unfold Q4, not the current annual summary.
3.  Fully remove the three boxes at the top of the launch page: Guaranteed-Funding Coverage, TA Offer Acceptance Yield, Quarterly TA Slot Fill
4.  Fully remove the six infoboxes near the top of the workbench: 'funded covered' etc.
5.  The logic of button styles on the task table is inscrutable. Devise a simple logic (e.g. button takes you to another page - style A; button copies text - style B; button unfolds a table of data on the same page - style C), write it in our readme, and apply it exactly.
6.  A7 annual review, unfold should show detailed table of reviews, one row per student
7.  Title banner (with the words "Launch", "workbench" etc) on all pages has too much empty space, misaligned top and bottom borders of buttons, Too many different sizes of text. Propose a simpler, more elegant and informative design and apply to all pages.
8.  Remove "TA evaluations" button and "Data Tools" menu from title banner.

Wave AZ tasks — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @85` [minified], `Graduate Review @68`; 59/59 TA Allocation + 19/19 Graduate Review tests passing; all 6 items verified read-only on `@HEAD` with 0 app JS errors)**

1.  A5 unfold we want to see a table similar to workbench -\> applications, simpler version of that, keep the table of funded students, that's useful. Follow example of Q5 table of TA evals
2.  A7 unfold we want to see a table of submitted reviews, one row per student, click to view page with full review. Follow example of Q5 table of TA evals
3.  Q1 we only want to see the table of the current quarter, one row per course, simple version not the full year view here. Follow example of Q5 table of TA evals
4.  Q4 unfold table is a little crowded, overlapping text in coloumns, delete "Check Before Launch" as table title.
5.  Replace 'Launch' with 'MyAnthGrad' everywhere
6.  I made some changes to Assignments table, clicked save, but got no feedback of any kind. Give confirmation in a toast notification that the change was saved or failed, if failed, say why in a useful way.

Post-AZ Maintenance (2026-12-10) — **DEPLOYED LIVE (`TA Allocation @87` [minified], `Graduate Review @69`, `TA Evaluation @32`; 83/83 suites passing)** - Retired weekly timesheet reminders across UI, menus, config, and docs (`025e228`) while keeping private weekly TA timesheets. - Updated stale READMEs across all three workflows and root `readme.md`, moved `ta-allocation-workflow`, `grad-progress-review-workflow`, and `ta-evaluation-workflow` into `grad-students/` (keeping lightweight redirect stubs with `#privacy-policy`/`#privacy-notice` anchors at the old root paths), deleted unused legacy `google-apps-ta-allocation-workflow.gs`, moved `PLAN.md` to `grad-students/PLAN.md`, and redeployed all three apps with updated Privacy Policy URLs.

------------------------------------------------------------------------

## Wave BA tasks (DEPLOYED LIVE 2026-12-10: TA Allocation `@88` minified, Graduate Review `@70`, TA Evaluation `@33`; 84/84 test suites passing + headless Chrome visual check complete)

*Implementation summary:* - **Routine declutter:** Moved backup roster links, inactive-student filter tips, advisor-audit list copy buttons, and Roster CSV upload notes into `uw-adv-only` (`LaunchPage.html`, `RosterPage.html`). - **Student self-service profile (`?view=my-profile` + `getMyStudentProfile()`):** Mounted on `StudentProfilePage.html` (preserving the 12-template cap) with the participant header, strictly scoped to `getActiveUserEmail_()`, excluding `GPA_Meeting_Notes`, `GPA_Todo_Items`, `Academic_Progress_Actions`, `Assignment_Decision_Log`, `GPC_Notes`, `PROPOSED` drafts, unreleased feedback, and `Confidential` data; includes personal milestone welcome, trust chip, "What's open for you right now" / "All caught up", print-ready CV summary, and `mailto:agp-advisor@uw.edu` correction link. - **Subtle Privacy Policy + Report an Issue footer (all 3 apps):** Added byte-identical `uwShellFooterCss_()` and `uwShellFooterHtml_()` to `UW SHARED SHELL` in TA Allocation and Graduate Review plus matching `renderTaEvalFooter_()` in TA Evaluation across every HTML view, with a 10-second inline modal, sanitized JS error buffer, `mailto:` offline fallback, and rate-limited `submitIssueReport(payload)` emailing the GPC (`bmarwick@uw.edu`, `Reply-To` set to the verified `@uw.edu` reporter) and logging `ISSUE_REPORT` to `Audit_Log`/`Logs`. - **Expanded MyAnthGrad Pinned Links:** Surfaced all data spreadsheets (`TA Allocation`, `Graduate Review`, `TA Evaluation`, `Curriculum Forecast`, `Master TA Timesheet Template`, `ASE Document Part I`) plus `My Graduate Profile (Student View)` in Routine view. - **Plain-English `"How to ..."` guide (`grad-students/README.md`):** Added 12 jargon-free numbered guides covering `A1`–`A7` and `Q1`–`Q5`. - **Verification:** 84/84 local suites passing (60 TA Allocation including new `wave_ba.test.js`, 20 Graduate Review, 4 TA Evaluation), TA Allocation minifier `--dry-run` verified (`1356.3 KB -> 1068.3 KB`, `-21.2%`), and headless Chrome screenshots verified across `?view=my-profile`, `MyAnthGrad`, Issue Report modal, Graduate Review `RosterPage`, and TA Evaluation `CompletedView`.

Original Wave BA design checklist:

1.  **Move more functions to the Advanced view (Routine declutter):**
    - Audit Routine vs. Advanced across MyAnthGrad, Workbench, ASE Document Editor, Students, Roster, Release, Annual Review, and Advising To-Dos.
    - Move anything involving CSV copy-pasting, manual CSV uploads/fallbacks, DevTools JSON paste snippets (e.g., manual Time Schedule JSON paste in Workbench), and low-frequency data plumbing into **Advanced** mode so Routine only shows everyday point-and-click actions.
2.  **Student self-service Unified Profile (sanitized, own-record-only view):**
    - Allow signed-in `@uw.edu` graduate students to open a student-facing version of their own Unified Profile (verified strictly server-side against `Session.getActiveUser().getEmail()` — zero directory/switcher access, zero ability to pass another student's `?email=`).
    - Show the student's own non-sensitive record: MyGrad degree milestones & `ANTH 800` credit progress, guaranteed funding timeline, TA applications/offers/assignments/prior TA history, signed Job Descriptions, released Course Feedback, and completed Annual Review links.
    - **Strict server-side exclusion of sensitive/staff-only data (FERPA & separation):** Never return or serialize Advising Meeting Notes / GPA logs (`GPA_Meeting_Notes`), `GPA_Todo_Items`, internal `GPC_Notes`, staff Policy 3.7 compose/action controls, internal ranking rationales, or Graduate Review `Confidential` notes to the student payload.
    - Add dedicated server-side authorization & payload-redaction regression tests before deploy.
3.  **Tiny, subtle Privacy Policy footer on every page (all three apps):**
    - Add a uniform, understated footer (small muted text, non-intrusive, cleanly styled in `@media print`) to every staff and participant HTML page across TA Allocation, Graduate Review, and TA Evaluation.
    - Link each app's footer directly to its canonical privacy notice (`CONFIG.PRIVACY_POLICY_URL`, `C_().PRIVACY_URL`, `POLICY_LINKS_.privacy` pointing under `grad-students/<app>/README.md#privacy-policy` or `#privacy-notice`) with `target="_blank" rel="noopener noreferrer"`.
4.  **Expand the links table at the bottom of MyAnthGrad (`Pinned Master Resources`):**
    - Add direct, clearly labelled links to all spreadsheets that hold the suite's data:
      - TA Allocation Master Spreadsheet (`MASTER_SPREADSHEET_ID`)
      - Graduate Review Master Spreadsheet (`GRAD_REVIEW_SPREADSHEET_ID`)
      - TA Evaluation Master Spreadsheet (`TA_EVAL_SPREADSHEET_ID`)
      - Anthropology Curriculum Forecast (`FORECAST_SPREADSHEET_ID`)
      - Master TA Timesheet Template (`MASTER_TIMESHEET_ID`)
      - ASE Document Part I Google Doc (`PART1_DOC_ID`)
      - *(Evaluate whether to show the owner-only Graduate Review `Confidential` spreadsheet link exclusively to `GPC_EMAIL` or keep it restricted to Graduate Review docs.)*
5.  **Plain-English `"How to ..."` task guide plan for `grad-students/README.md`:**
    - Add a dedicated, step-by-step handbook section to `grad-students/README.md` with clear headings titled `"How to ..."` covering every Annual task (`A1`–`A7`) and every Quarterly task (`Q1`–`Q5`):
      - Annual: `"How to check advisors and committees (A1)"`, `"How to set up a new academic year and update the student list (A2)"`, `"How to ask faculty for course updates (A3)"`, `"How to edit and publish the ASE Document (A4)"`, `"How to collect TA applications and check funding letters (A5)"`, `"How to rank applicants, assign TAs, and send annual offers (A6)"`, `"How to run the Annual Review of graduate students (A7)"`.
      - Quarterly: `"How to send quarterly course notices and timesheets (Q1)"`, `"How to complete start-of-quarter TA Job Descriptions (Q2)"`, `"How to run the Mid-Quarter TA Check-In (Q3)"`, `"How to collect and release instructor course feedback (Q4)"`, `"How to run end-of-quarter TA Evaluations (Q5)"`.
    - Writing style rules (for readers who do not like computers):
      - Short sentences, active voice, plain everyday words — zero unexplained acronyms or technical jargon (no `RPC`, `CSV`, `JSON`, `clasp`, `token`, `tab schema`, or internal status codes).
      - Each `"How to ..."` section follows one predictable 4-part pattern: **When to do this**, **What to open**, **Step-by-step (numbered clicks)**, and **How to know you are done** (plus a 1-line "If something looks wrong" tip).
      - Keep maintainer/developer reference (`clasp`, schemas, test commands, cache architecture) cleanly separated at the bottom so non-technical staff never have to scroll past code commands.
6.  **Delight, joy, trust, and satisfaction ideas (building on Wave AV — quiet, dignified warmth, zero extra sheet reads on load):**
    - **Student self-service profile — pride, agency, and clarity:**
      - **Warm personal welcome & "Your journey so far" narrative:** Open the student's profile with a gentle, encouraging one-line milestone summary computed from already-loaded data (e.g., *"Welcome back, Maya — Year 4 PhD in Archaeology · Candidacy granted · 4 quarters taught"*), celebrating earned milestones (MA earned, candidacy granted, 27 `ANTH 800` credits completed) in calm, dignified wording rather than dry database flags.
      - **"What's open for you right now" action card at the top:** If the student has an open TA offer, unsigned Job Description, active Mid-Quarter Check-In, open Annual Review, or newly released Course Feedback, surface one calm card with direct links so they never have to dig through old emails — and when nothing needs their attention, display a reassuring *"You're all caught up — nothing needs your action right now."*
      - **One-click "Download / Print my teaching & milestone summary" (`window.print()`):** A clean, print-ready view of their TA teaching history, signed Job Descriptions, and milestones that students can actually use when preparing their CV, job-market packet, or fellowship applications (turning an administrative tool into something genuinely useful to them).
      - **"See something that looks off?" gentle correction link:** A small, friendly `mailto:` link pre-addressed to the Graduate Program Advisor (`agp-advisor@uw.edu`) with the student's name/NetID prefilled so students feel supported, not trapped, if MyGrad or a funding quarter looks out of date.
    - **Radical trust & transparency (visible safety everywhere):**
      - **"Who can see this" clarity chip on every sensitive card and form:** Pair the subtle Privacy Policy footer with plain one-line visibility cues where anxiety is highest (e.g., *"Only you, your advisor, and the Graduate Program Coordinator"*, *"Only you and the Graduate Program Coordinator — never shared with your advisor"*, *"Private to UW Google Workspace · No AI used"*), so students and faculty never have to guess who reads what.
      - **Honest "Last updated" & "Safe to close" signals:** Every synced data section (MyGrad milestones, Time Schedule, TA Evaluations) shows a plain-English freshness timestamp (*"Updated today at 9:15 AM"*) instead of stale mystery numbers, and every autosaving form confirms *"Saved at 3:42 PM — safe to close this tab"* so nobody loses sleep over lost prose.
      - **Fearless clicking for non-technical staff:** In Routine view, clearly distinguish read-only previews from write/email actions (extending the 4-category MyAnthGrad button convention consistently across Graduate Review's Roster, Release, and Annual Review), show plain-English recipient counts and sample text *before* any email goes out, and provide Undo toasts wherever reversible so staff who dislike computers never feel afraid of breaking something.
    - **Quiet moments of satisfaction & closure:**
      - **Visible progress that feels rewarding:** Replace dry status counters with calm progress bars and earned checkmarks that smoothly settle when a batch finishes (e.g., *"14 of 14 TA evaluations complete for Autumn 2026"*, *"All 28 course feedback comments checked and ready to release"*), with a clear single next step right beside it.
      - **Gratitude at real finish lines:** When an instructor submits their last course feedback or TA evaluation of the quarter, or a student completes their Annual Review, or a TA co-signs their Job Description, pause on a calm, warm thank-you card naming the course/quarter and confirming *"You're done — a copy has been emailed to you for your records"* (with zero extra clicks required).
      - **Human-readable dates, names, and durations everywhere:** Eliminate any remaining raw ISO dates (`2027-04-15`), term codes (`AUT27`), or system IDs (`ASG-0412`) from visible labels across all three apps, keeping them tucked under Advanced/tooltips only.
      - **Instant, jargon-free recovery when anything fails:** Whenever a network hiccup or Google Apps Script timeout occurs, preserve the user's unsaved form text in memory, explain in one calm sentence what did not happen (*"Your edits were not saved yet because UW Google timed out"*), and offer a single **Try again** button right in place.
7.  **Subtle, frictionless error & issue reporting for non-technical users (especially students and the Graduate Program Advisor):**
    - **Quiet, consistent placement across all three apps (staff + participant pages):**
      - Pair a small muted **"Something incorrect or not working? Report an issue"** link directly beside the subtle Privacy Policy link in the page footer (item 3).
      - Also link directly from error banners, `ErrorView.html`, and `uwPlainError()` failure toasts (*"Try again · Report this problem"*) so users never have to hunt for help when something fails.
    - **Calm 10-second inline modal (never navigates away or clears unsaved form work):**
      - Quick-pick category chips for people who prefer not to type: `Button didn't work`, `Page didn't load`, `Info looks wrong`, `Confusing wording`, `Something else`.
      - One short optional text box (*"Tell us briefly what you clicked or what looked wrong…"*), with a clear privacy note: *"Sends a short note to the Graduate Program Coordinator with the page name and time — please do not paste grades, confidential notes, or other students' names."*
      - Warm confirmation on send (*"Thank you — sent to [GPC Name]. You can close this box and keep working."*).
    - **Automatic, FERPA-safe technical context (zero extra reads on page load, zero sensitive data):**
      - Automatically captures only safe diagnostic metadata: app name, view/page name (stripping all `?token=` and `?email=` query parameters), viewed academic year/quarter, Routine vs. Advanced mode, Pacific timestamp, browser summary, and the most recent sanitized client JS error message + line number (via a tiny in-memory `window.onerror` / `unhandledrejection` listener that strips URLs/tokens/emails).
      - **Strict privacy boundary:** Never reads form fields, DOM text, student answers, tokens, or other students' names/emails; reporter email is taken strictly server-side from `Session.getActiveUser().getEmail()`.
    - **Delivery, logging, and offline fallback (`submitIssueReport` across all 3 apps):**
      - Logs a sanitized `ISSUE_REPORT` entry to the app's existing `Logs` tab (using `sanitizeSheetCell_()`, auto-pruned at 90 days — zero new spreadsheets or tabs).
      - Emails a concise plain-prose `[Issue Report — <App>]` message to the GPC (`GPC_EMAIL` / `ADMIN_EMAIL`) with `Reply-To` set to the verified `@uw.edu` reporter so the GPC can reply in one click (HTML-escaped, Safe Mode compatible).
      - **Hard-failure fallback:** If the Apps Script server call itself fails (session timeout or outage), automatically offer a one-click pre-filled `mailto:` link to the GPC so non-technical users are never stranded.
    - **Security & regression tests:** Require signed-in `@uw.edu` user, enforce per-user `CacheService` rate limit (e.g., 5 reports/hr) and payload length cap (1,500 chars), verify token/email stripping on captured URLs and JS errors, and test modal open/submit/fallback with zero extra sheet reads on load.

------------------------------------------------------------------------

## Wave BB tasks (Planned, added 2026-12-10)

Selected scope: **Option 1 (all) + Option 2 (all) + Option 3 (in-app help drawer) + Option 4 (a, b, c)**, organized into three clean, testable parts.

### Part 1 — Branch Merge, Build Fix & Wave BA Polish (Items 1-all + 4c) — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @89` minified, `Graduate Review @71`; `main` merged & pushed at `f2293f3`; 85/85 test suites passing; verified in Chrome)**

1.  **Merge `ux-improvements` → `main` (and push `main`):** Ensure every live Privacy Policy footer and email link pointing to `/blob/main/grad-students/...` resolves on GitHub immediately.
2.  **Fix Windows Node v26 minified push (`clasp-push-minified.js`):** Pass `shell: true` (or invoke `cmd.exe /c npx.cmd`) when spawning `npx.cmd` in `grad-students/ta-allocation-workflow/scripts/clasp-push-minified.js` so `node ... --push` works cleanly in one command on Windows.
3.  **Make `?view=my-profile` discoverable to students:**
    - Add a calm *"View your MyAnthGrad Profile"* link in student confirmation/receipt emails (TA application confirmation, annual/quarterly TA offer emails, signed Job Description receipts) in `EmailRenderer.gs` / `AssignmentMailer.gs` / `JobDescriptionService.gs`.
    - Add a prominent card/link to **MyAnthGrad Profile** on Graduate Review's Student Home (`Home.html` for `?view=student`) so students can jump between Course Feedback and their full profile in one click.
4.  **Finish Routine declutter & 4-category button consistency:**
    - Move remaining manual CSV copy/upload and DevTools JSON paste tools on **Workbench** (`WorkbenchPage.html`) into **Advanced** (`uw-adv-only`).
    - Apply MyAnthGrad's 4-style button grammar (Navigate `.btn-nav` / Copy `.btn-copy` / Preview `.btn-preview` / Run-Send `.btn-action`) consistently across Graduate Review's **Roster** (`RosterPage.html`), **Release** (`ReviewRelease.html`), and **Annual Review** (`Program.html`), with clear recipient counts before sending.
5.  **Human-readable dates everywhere:**
    - Format remaining visible raw ISO dates (`YYYY-MM-DD`, e.g., candidacy date, MyGrad sync date, feedback/review dates) on `StudentProfilePage.html` (both staff and `?view=my-profile`) and visible staff tables into plain English (e.g., `June 5, 2026`, `Dec 9, 2026`), keeping raw ISO strings in tooltips/Advanced only.

### Part 2 — Unified Student & Faculty Self-Service + In-App Help Drawer (Items 2-all + 3-in-app-help) — **DEPLOYED LIVE 2026-12-10 (`TA Allocation @90` minified, `Graduate Review @72`; 85/85 test suites passing; verified in Chrome)**

6.  **Richer Student Self-Service Profile (`?view=my-profile`):**
    - Extend `getMyStudentProfile()` in `EvaluationBridge.gs` to include the signed-in student's own completed signed **TA Evaluation PDFs** (reading strictly the student's own rows from TA Evaluation, never any other student's data).
    - Surface open **TA Evaluation response links**, active **Mid-Quarter Check-In** prompts, and open **Annual Review / MA Check-In** links right inside *"What's open for you right now"* (strictly preserving zero sensitive/staff data and zero extra sheet reads on staff pages).
7.  **Faculty "My Open Items" Hub ("Zero Email Hunting"):**
    - Enhance the faculty participant hub (`Home.html` in Graduate Review for `?view=advisor` / `?view=instructor`, preserving the 12-HTML-template cap in TA Allocation) with a unified **"Your open items across UW Anthropology"** card aggregating the signed-in faculty member's own pending items:
      - Annual Faculty Course Updates (`?view=faculty-update`, when open)
      - Unsigned start-of-quarter **TA Job Descriptions** (personal links for their assigned TAs)
      - Open quarterly **Course Feedback** forms
      - Open end-of-quarter **TA Evaluations** (prof eval / sign-off)
      - Open Spring **Annual Reviews / MA Check-Ins** for their advisees
    - Strictly scoped server-side to `Session.getActiveUser().getEmail()`; shows a calm *"You're all caught up — no open items right now"* card when nothing needs action.
8.  **In-App "How to do this" Help Drawer (MyAnthGrad, Roster, Release):**
    - Add a lightweight, zero-extra-read **"How to do this ?"** button/drawer in MyAnthGrad (`LaunchPage.html`), Roster (`RosterPage.html`), and Release (`ReviewRelease.html`) containing the exact plain-English numbered steps from `grad-students/README.md` (`A1`–`A7`, `Q1`–`Q5`) so non-technical staff never have to leave the portal to look up a workflow.

### Part 3 — Curriculum Forecast Sync & Authenticated Live Verification (Items 4a + 4b) — **COMPLETE (2026-12-10: Live Curriculum Forecast `@42` + Forecast Template script `12ykqEK...` both synced with `DOMAIN` access, `Sheets` v4, `CacheService` bootstrap & zero-CDN schedule renderer; live `@90`/`@72`/`@42` URLs opened in Chrome with `?timing=1`)**

9.  **Sync `curriculum-forcast-public-page` to Apps Script:**
    - Push/deploy the Wave AW/AX updates already committed in `curriculum-forcast-public-page/` (zero-CDN CSS Grid/SVG schedule dashboard, `CacheService` inline bootstrap, pinned `appsscript.json`, internal `_` helper hardening) to both the live forecast (`@42`) and forecast template Apps Script projects.
10. **Authenticated live browser smoke test & `?timing=1` performance audit:**
    - Verify the live deployed URLs (`MyAnthGrad`, `Workbench`, `Students`, `?view=my-profile`, `Roster`, `Release`, `Annual Review`, `Home` faculty hub, and `TA Evaluation`) in Chrome with zero console JS errors, record warm `?timing=1` load times, and run one real end-to-end test of the **"Report an issue"** modal confirming email delivery to `bmarwick@uw.edu` and `ISSUE_REPORT` logging.
    - Add regression tests (`wave_bb.test.js` + Graduate Review tests), run all local suites + TA Allocation staging minifier, deploy live in-place, and commit/push.

------------------------------------------------------------------------

## Wave BC tasks (DEPLOYED LIVE 2026-12-10: TA Allocation `@91` minified, Graduate Review `@73`; 86/86 test suites passing + Chrome visual check complete)

1. **Simple Q3 Mid-Quarter TA Check-In results table on MyAnthGrad (one row per student, like Q5):**
   - Reuse the `Mid_Quarter_CheckIns` rows already loaded in `LaunchService.gs`'s single `batchGet` (zero extra sheet reads) to render a compact, quarter-filtered results table right inside the `Q3` unfold on `LaunchPage.html` (above the invite editor).
   - Columns: **TA** *(linked to their Student Profile)* · **Course** · **Quarter** · **Status** (`Reviewed` / `Submitted` / `Invited` / `Not sent`) · **Chat Requested** *(subtle alert badge if they requested a check-in with the Coordinator)* · **Summary / Open** *(1-line note preview + link to Workbench `#checkins`)*.
2. **Every student name on MyAnthGrad must link to their Student Profile:**
   - Audit and wire `studentProfileLink(...)` across every single place a student name appears on `LaunchPage.html`:
     - **Every *"Who is outstanding"* table** (`buildTaskOutstandingHtml` covering `A1`, `A5`, `A6`, `A7`, `Q1`, `Q2`, `Q3`, `Q5`, carrying `studentEmail` from `LaunchService.gs` on student rows while leaving instructor-only rows unlinked).
     - **Q5 TA Evaluations unfold table** (both live evals and Safe Mode evals).
     - **A6 ASE Ranking Preview table**.
     - **A7 Annual Review unfold table** (link the student's name to their Student Profile and keep a dedicated **`Open review ↗`** link right beside it in the Review column).
     - **A1 Resolved Students list**.
     - **New Q3 Check-In Results table** (and **Q2 Job Descriptions table** below).
   - Add an automated guard in `wave_bc.test.js` asserting every student table renderer on `LaunchPage.html` links student names via `studentProfileLink(...)`.
3. **Simple Q2 Job Descriptions unfold table on MyAnthGrad (matching Q1, Q3, Q4, Q5):**
   - Add a compact one-row-per-TA table inside the `Q2` unfold on `LaunchPage.html` (zero extra sheet reads; filtered by quarter): **TA** *(profile link)* · **Course** · **Instructor** · **Status** (`Completed` / `Awaiting TA` / `Awaiting Instructor` / `Not sent`) · **Document** (`Signed PDF ↗` or Workbench link).
4. **Extend "every student name links to their profile" to Workbench & Graduate Review:**
   - Link remaining plain-text student names on **Workbench** (`WorkbenchPage.html`, e.g., TA Evaluations tab and Course Fill ranked pool) and on **Graduate Review** (`ReviewRelease.html` and `Program.html` student cards) directly to their TA Allocation Student Profile (`?view=student-profile&email=...`).

------------------------------------------------------------------------

## Wave BD tasks (DEPLOYED LIVE — 2026-12-10: TA Allocation `@92` minified, Graduate Review `@74`, TA Evaluation `@34`)

Selected scope: **Option 1 (all) + Option 2 (all) + Option 3 (all) + Option 4-1 (live smoke test & `?timing=1` check)**, verified with **87/87** local test suites (63 TA Allocation including `wave_bd.test.js`, 20 Graduate Review, 4 TA Evaluation), TA Allocation staging minifier `--dry-run`, and headless Chrome visual checks.

### Part 1 — Final MyAnthGrad Tables (`A3` & `A6`), Faculty Hub Email Links, Student CV Copy & Advising Quick-Filters (1-all + 2-all) — DONE
1. **Simple `A3` Faculty Course Updates table on MyAnthGrad:**
   - Built `buildLaunchFacultyCourseRows_()` in `LaunchService.gs` (zero extra sheet reads) and rendered `#a3FacultyCoursesTable` inside the `A3` unfold on `LaunchPage.html`: **Course** · **Lead Instructor** · **Status** (`Confirmed` / `Edits proposed` / `Not yet responded`) · **Last Updated** · **Action** (`ASE Editor ↗`).
2. **Enhanced `A6` Annual TA Offers table on MyAnthGrad:**
   - Enhanced `#annualOffersLaunchTable` inside the `A6` unfold on `LaunchPage.html` with a **Date** column (`Replied <date>` / `Sent <date>` / `—`) alongside clickable Student Profile links, offered quarters, guaranteed funding, and offer status.
3. **Link `?view=faculty` in faculty emails across all three apps:**
   - Added a calm *"You can view all your open UW Anthropology faculty items anytime on Your Faculty Hub."* link (`?view=faculty`) to faculty-facing emails in TA Allocation (`EmailRenderer.gs` + `JobDescriptionService.gs`), Graduate Review (`CoreEmail.gs` + `EmailEngine.gs` gated to `/Faculty|Instructor|Advisor/i`, leaving student emails and byte-identical `AR-7` untouched), and TA Evaluation (`EmailEngine.gs` Stage 1 & Stage 3 instructor invites).
4. **One-click "Copy TA Teaching List (CV)" on `?view=my-profile`:**
   - Added pure `formatSelfProfileCvText()` and `#btnCopySelfCv` beside Print on `StudentProfilePage.html` (self-service mode) copying deduplicated plain-text CV entries (skipping drafts/declined) with clipboard + textarea fallback and inline confirmation.
5. **Advising quick-filter chips on `Students` (`?view=student-profile`):**
   - Added `missingAdvisorOrComm`, `preCandidacyPhd`, and `guaranteedFundingActive` flags/counts in `StudentProgressService.gs` (reusing preloaded `Student_Transcript_Prefill` and adding `Student_Funding_Ledger` to the existing single Master `batchGet`) and 3 one-click filter chips on `StudentProfilePage.html`.

### Part 2 — One-Click Department / Chair Summary Report & Live Smoke Test (3-all + 4-1) — DONE
6. **One-click Department Graduate Program Summary (Print / Save PDF):**
   - Added `#btnDeptSummary` (**Summary Report**) in the MyAnthGrad header, pure `buildDeptSummaryReportHtml()`, and `#deptSummaryModal` with `@media print` 1-page formatting (`LaunchPage.html`) aggregating strictly non-individual departmental counts (zero student names, grades, evaluations, or confidential advising notes).
7. **Tests, Chrome check & live smoke test (`?view=selftest` + `?timing=1`):**
   - Added `wave_bd.test.js`, passed **87/87** local suites + minifier dry-run (saving 299.8 KB across 12 HTML templates), visually verified all 4 Wave BD views in headless Chrome, deployed live (`TA Allocation @92` minified, `Graduate Review @74`, `TA Evaluation @34`), and opened live `?view=selftest` + `?timing=1` tabs.

------------------------------------------------------------------------

## Wave BE tasks (DEPLOYED LIVE — 2026-12-10: TA Allocation `@93` minified, Graduate Review `@75`, TA Evaluation `@35`)

**Goal:** Ensure every graduate student touchpoint across all three apps (TA Allocation, Graduate Review, and TA Evaluation) feels calm, transparent, protective, and genuinely supportive — removing surveillance anxiety and fear of being judged, while making it unmistakably clear who sees what, why each step exists to support them, and where to reach real humans for help.

### Part 1 — Radical Transparency: "Who Sees This & No Surveillance" Strips on Every Student Page
1. **Consistent plain-English Privacy & Audience Strip across all 7 student pages:**
   - Extend the trust strip currently only on `?view=my-profile` (`StudentProfilePage.html`) to every student-facing page: `StudentApplyPage.html`, `OfferConfirmPage.html`, `JobDescriptionPage.html`, `MidQuarterCheckInPage.html`, `grad-progress-review-workflow/app/Home.html` (`?view=student`), `grad-progress-review-workflow/app/Index.html` (Annual Review / MA Check-In), and `ta-evaluation-workflow/Index.html` (Stage 2 TA Response).
   - Each strip answers 3 exact questions in 2–3 calm lines (with an optional expandable *"How your privacy is protected"* drawer):
     - **Who CAN see what you write here** (exact named roles for that specific page).
     - **Who CANNOT see it** (explicit boundaries, e.g., *"Your course instructor never sees your Mid-Quarter Check-In"*, *"Your advisor never sees your GPC-only note"*, *"Course Feedback never appears on your transcript or affects course grades"*).
     - **No hidden tracking & no AI:** *"No AI reads, scores, or summarizes your work. We do not track how long you spend on pages, when you open emails, or unsubmitted drafts."*
2. **Per-section visibility badges on the Annual Review & MA Check-In form (`grad-progress-review-workflow/app/Index.html`):**
   - Add a clear visual audience pill on the header of every single section card before the student types a word:
     - `You + Advisor + GPC (in review PDF)`
     - `You + Advisor only (not in PDF)` (`careerCheckin`, `mentoringMap`)
     - `GPC only · hidden from advisor (not in PDF)` (`gpcOnly`)
   - Eliminates guesswork and fear of accidentally sharing sensitive reflections with the wrong person.

### Part 2 — Reframe Compliance Moments into Care, Protection & Agency
3. **Weekly Timesheets & Mid-Quarter Check-In (`MidQuarterCheckInPage.html`, `JobDescriptionPage.html`, `TimesheetReminderService.gs`):**
   - Explicitly frame weekly hours tracking and the Job Description as **workload protection under the UAW Local 4121 contract** (20 hours/week average, 220 hours/quarter cap) — *"We check hours at mid-quarter so we can step in early if a course is asking too much of your time — never to micromanage you."*
   - On `MidQuarterCheckInPage.html`, strengthen the zero-judgment framing of requesting a private chat (*"Private, supportive conversation with the GPC/GPA — nothing is shared with your instructor without your permission"*) and show a warm receipt telling the TA who will read it and when they will follow up.
4. **TA Application & Offer Pages (`StudentApplyPage.html`, `OfferConfirmPage.html`):**
   - On `StudentApplyPage.html` Step 1, add a calm, clarifying note under the Academic Alert question so anxious students know immediately that **Academic Notification does not block TA eligibility**, why UW Policy 3.7 asks the question, and that they can message the GPC/GPA privately if unsure.
   - Explain clearly how TA matching works (*"Matched transparently by people using the published ASE Document rules — never by AI — with guaranteed funding prioritized first"*).
   - On `OfferConfirmPage.html` (both accept and decline panels), add explicit reassurance that **declining a TA offer due to fellowship, fieldwork, leave, or personal circumstances is completely normal and never held against them**.
5. **TA Evaluation Stage 2 Response (`ta-evaluation-workflow/Index.html`, `CompletedView.html`):**
   - Replace the cold HR-heavy header framing (`Employment Evaluation (Personnel File)`) with warm, clear context up front:
     - Explain prominently that **signing confirms you read the evaluation — it does NOT require you to agree with every word**.
     - Clarify that **your written response stays permanently attached** to the archived PDF, that TA evaluations are **completely separate from academic degree progress**, and that strong evaluations are saved on `My Graduate Profile` to help with CVs and fellowships.
6. **Course Feedback & Annual Review Warmth (`grad-progress-review-workflow/app/Home.html`, `Index.html`):**
   - On `?view=student` (Course Feedback), replace `"released after the GPC reads them"` (which can feel like screening) with *"Constructive coursework notes celebrating what you did well and 1–2 concrete suggestions for growth — reviewed by the GPC for fairness and clarity before release; never part of your grade or transcript."*
   - On `Index.html` (Annual Review / MA Check-In), add a brief, warm **"Before you begin"** card emphasizing that graduate paths aren't identical, timelines naturally shift for fieldwork/health/life, and the form exists so the department can align real support behind their goals. Soften interrogative prompt labels (e.g., `"If a milestone is past its expected date: what happened, and your plan"` → `"If any timeline shifted this year: context and what support would help"` while keeping all underlying data keys unchanged).

### Part 3 — Human Safety Net & Supportive Resources on Every Student Page
7. **Calm "Need support or want to talk to a real person?" strip:**
   - Add a consistent, low-visual-noise expandable support card on `StudentProfilePage.html` (`?view=my-profile`) and the high-stakes student pages (`MidQuarterCheckInPage.html`, `OfferConfirmPage.html`, `JobDescriptionPage.html`, `ta-evaluation-workflow/Index.html`, `grad-progress-review-workflow/app/Home.html`, `Index.html`):
     - **Department humans:** Graduate Program Advisor (`agp-advisor@uw.edu`) and Graduate Program Coordinator (`bmarwick@uw.edu`) — *"Need a few extra days, have a question, or want to talk something through? Asking for time or help is always okay."*
     - **Independent / confidential UW resources:**
       - **UW Office of the Ombud** (confidential, neutral, independent — `https://www.washington.edu/ombud/`)
       - **UAW Local 4121** (ASE union rights & workload support — shown on TA/ASE pages)
       - **UW Counseling Center / LiveWell / Graduate School Student Affairs** (shown on Annual Review & `My Graduate Profile`)
8. **Affirming tone on `?view=my-profile` (`StudentProfilePage.html`):**
   - Add a quiet, encouraging note in the milestones card (*"Every scholar's timeline looks a little different — this view is here to save you paperwork and celebrate what you have already accomplished"*) and keep "All caught up" warm and stress-free.

### Part 4 — Student Email Warmth & Anti-Anxiety Polish (Across All 3 Apps)
9. **Audit & soften student-facing emails** (`TimesheetReminderService.gs`, `MidQuarterCheckInService.gs`, `JobDescriptionService.gs`, `AssignmentMailer.gs`, `CoreEmail.gs`, `ta-evaluation-workflow/EmailEngine.gs`):
   - Reframe the weekly timesheet reminder around **protecting the TA's 20-hour/week limit** instead of sounding like time-clock policing.
   - Ensure every student invite/reminder clearly states: (a) how long it takes (~2–5 min), (b) who sees their response, and (c) that replying for extra time or a private chat is always welcome.
   - Preserve all hard email invariants (`AR-7` byte-for-byte parity regardless of rating; zero student names in Course Feedback emails).

### Part 5 — Verification
10. **Tests, Chrome visual inspection & live deploy:**
    - Added `wave_be.test.js` (88/88 suites passing), verified rendered student pages in headless Chrome, and deployed live (`TA Allocation @93` minified, `Graduate Review @75`, `TA Evaluation @35`).

------------------------------------------------------------------------

## Wave BF tasks (DONE — Zero-Leak Static Interactive Public Demo, 2026-12-11)

**Goal:** Enable live presentations, Zoom screen-shares, conference talks, and public tours of the entire UW Anthropology graduate workflow suite with **zero possibility of exposing any real student or faculty names, UW NetIDs, emails, spreadsheet IDs, or FERPA records** — and without risking accidental edits or emails.

### Implemented Architecture (Option A — Clean Git + Auto-Synced GitHub Pages + Instant Local Offline Build)
1. **Zero-Leak Synthetic Fixtures (`grad-students/scripts/demo-fixtures.js`):**
   - 6 fictional graduate students (*Maya Lin*, *Devon Brooks*, *Jordan Chen*, *Priya Nair*, *Tomas Herrera*, *Amina Okafor* at `@demo.example.edu`), 4 fictional faculty (*Prof. Elena Kim*, *Prof. Samira Patel*, *Prof. Marcus Lee*, *Prof. David Osei*), fictional GPC/Advisor (*Dr. Alex Rivera* & *Sam Taylor*), and fictional courses (`ARCHY 205`, `ANTH 101`, `BIO A 201`, `ARCHY 501`).
2. **Interactive Multi-Role Demo Generator (`grad-students/scripts/build-public-demo.js`):**
   - Compiles 14 interactive pages directly from the real production `.html` templates and `WebApp.gs` helpers into `grad-students/demo-site/` (gitignored) or any `--out` directory, with a persistent **DEMO MODE** presenter bar (`Staff`, `Student`, `Faculty`), an in-browser `google.script.run` Proxy shim, and safe external link neutralization.
3. **Automatic Sync via GitHub Actions & Zero-Leak Test Guard (`.github/workflows/deploy-demo.yml`, `wave_bf.test.js`):**
   - `wave_bf.test.js` rebuilds all 14 demo pages in a temp dir on every test run, verifies every inline `<script>` block compiles cleanly, and asserts **zero** live deployment IDs (`AKfycb...`), **zero** real spreadsheet IDs, and **zero** real UW emails/names.
   - `.github/workflows/deploy-demo.yml` automatically rebuilds, runs `wave_bf.test.js`, and deploys to GitHub Pages on every push to `main`.

------------------------------------------------------------------------

## Wave BG tasks (DONE & DEPLOYED — Launch Clarity, Live Stepper Fix, Complete 19-Page Demo, Mobile Student UX & Faculty Polish, 2026-12-11)

**Goal:** Make every page effortless to understand at a glance — starting with a plain-English clarity pass across MyAnthGrad (`LaunchPage.html`) and every task unfold so the next step is always unmistakable, fixing the live TA Evaluation stepper checkmark bug, expanding the zero-leak public demo to every top-bar tab, polishing student mobile views (`390×844`), and reducing friction across faculty forms.

### Part 1 — Plain-English MyAnthGrad & Task Unfold Clarity Pass (Obvious Next Step Everywhere) — `DONE & DEPLOYED` (`TA Allocation @94` minified)
1. **Audit & simplify all text on MyAnthGrad (`LaunchPage.html` + `LaunchService.gs`):** — `DONE`
   - Simplified Task Table headers (`Task (Click to Open)`, `Status`), subtitle, footer helper, Button key legend, and Pinned Links subtitle (`Direct links to every page and spreadsheet.`).
   - Shortened all 12 task descriptions in `LaunchService.gs` (each under 220 characters) and tightened dense intro paragraphs in A1, A2, A6, Q3, and Q5 unfolds (tucking advanced-only details like inactive-student MyGrad filter steps and email placeholders inside `.uw-adv-only`, preserving all Wave AR plain-wording invariants).
2. **Unmistakable "Next step" banner inside every task unfold (`A1`–`A7` & `Q1`–`Q5`):** — `DONE`
   - Added state-aware **`Next step:`** callout strip (`buildTaskNextStepHtml(t, d)`) at the top of every expanded task unfold across all 12 tasks (`A1`–`A7` and `Q1`–`Q5`), computed from already-loaded counts (zero extra sheet reads), with calm green `✓ All done:` when complete and warm ochre `Moved on:` when later tasks have started.
   - Tucked technical `Completion criterion:` & `Checkmark status:` rules into a 1-click collapsible `"How this step is marked done (✓)"` details toggle so Routine readers scan any unfold in 3 seconds.
   - Verified with `wave_bg1.test.js` (4/4), full 90-suite regression pass, staging minifier dry-run (`38` files, `-21.5%`), rebuilt public demo (`14` pages), and headless Chrome screenshot inspection.

### Part 2 — Live TA Evaluation Checkmark Bug Fix & Complete Zero-Leak Public Demo — `DONE & DEPLOYED` (`TA Evaluation @36`)
3. **Fix live `&#10003;` stepper bug in TA Evaluation (`ta-evaluation-workflow/Index.html`):** — `DONE`
   - Replaced `<?= stepNum > 1 ? '&#10003;' : '1' ?>` and `<?= stepNum > 2 ? '&#10003;' : '2' ?>` with literal Unicode `'\u2713'` so completed steps render a clean `✓` in both live Apps Script and the public demo (removed the demo-side `&amp;#10003;` workaround).
4. **Expand Public Demo (`grad-students/scripts/build-public-demo.js` & `demo-fixtures.js`) with the remaining 5 interactive views:** — `DONE`
   - Added **Workbench** (`workbench.html`), **Course Feedback Release** (`release.html`), **Annual Review Program** (`annual-review-program.html`), **TA Job Description Co-Sign** (`job-description.html`, with live dual-role Instructor/TA switcher), and **Instructor Course Feedback Form** (`course-feedback-form.html`).
   - Wired top-bar nav links (`Workbench`, `Release`, `Annual Review`, `Job Desc`, `Feedback Form`) to their real demo pages, updated `index.html` and the Demo presenter bar, verified all 19 demo pages with zero PII leaks in `wave_bf.test.js` (5/5), and visually confirmed all 5 new pages + `ta-eval-student.html` in headless Chrome.

### Part 3 — Student Mobile (`390×844`) & Accessibility Polish Across All 3 Apps — `DONE & DEPLOYED` (`@94` / `@76` / `@36`)
5. **Phone-width visual audit & responsive fixes across all 8 student pages:** — `DONE`
   - Audited all 8 student pages (`my-profile`, `student-apply`, `offer-confirm`, `job-description`, `mid-quarter-checkin`, `student-course-feedback`, `annual-review-student`, `ta-eval-student`) at true `390px` viewport width in headless Chrome.
   - Fixed `<fieldset>` horizontal blowout on Graduate Review (`Styles.html`: `min-width: 0; min-inline-size: 0; width: 100%; max-width: 100%; overflow-x: clip;`), added `min-width: 0; max-width: 100%;` on `fieldset` across TA Allocation (`WebApp.gs`) and TA Evaluation (`Index.html`), kept wide course feedback tables swipeable inside `.uw-table-scroll`, stacked hero & action buttons full-width on `my-profile` and `offer-confirm`, enforced `min-height: 40px` tap targets and `font-size: 16px` mobile inputs (preventing iOS Safari auto-zoom), and kept trust disclosure arrows inline.
   - Added `wave_bg3.test.js` (3/3 passing) and verified zero non-table horizontal overflow across all 8 pages at `390px`.

### Part 4 — Faculty Low-Friction Polish Across All 3 Apps — `DONE & DEPLOYED` (`@94` / `@76` / `@36`)
6. **Calm time estimates & "What happens next" clarity on faculty forms:** — `DONE`
   - Added upfront time estimates (`~2–5 min`, `~3–5 min`, `~3–4 min/student`, `~5–10 min`), automatic draft-save reassurance, crisp *"What happens next"* cues, and quiet post-submit links back to **Open Your Faculty Hub (`?view=faculty`)** across `FacultyUpdatePage.html`, `JobDescriptionPage.html` (Stage 1), `grad-progress-review-workflow/app/FeedbackForm.html`, and `ta-evaluation-workflow/Index.html` + `WebApp.gs` (Stage 1/3).
   - Verified with `wave_bg4.test.js` (4/4 passing).

### Part 5 — Verification & Deployment — `DONE & DEPLOYED`
7. **Tests, Desktop + Mobile Chrome Inspection & Live Deploy:** — `DONE`
   - Added `wave_bg1.test.js`, `wave_bg3.test.js`, `wave_bg4.test.js`, and expanded `wave_bf.test.js` (all 92 local test suites passing: 68 TA Allocation, 20 Graduate Review, 4 TA Evaluation) + TA Allocation staging minifier verified (`38` files, `-21.5%`).
   - Deployed all 3 apps live in-place: **TA Allocation `@94`** (minified), **Graduate Review `@76`**, and **TA Evaluation `@36`**, and synced to `ux-improvements` & `main` (triggering GitHub Pages auto-publish of all 19 demo pages).


------------------------------------------------------------------------

## Wave BH tasks (DONE & DEPLOYED — Discreet Character Counters & Subtle Micro-UX Refinements, 2026-12-11)

**Goal:** Add whisper-quiet, unobtrusive everyday polish across all 3 apps without adding clutter, extra sheet reads, or visual noise.

1. **Discreet remaining-character countdown counters on all student & faculty textareas:**
   - Added quiet right-aligned remaining-character counters (`opacity: 0.65` → `.is-focus` → warm amber `.is-near` at ≤15%/400 chars → soft red badge `.is-low` at ≤5%/100 chars; hidden on print) across TA Allocation (`StudentApplyPage`, `OfferConfirmPage`, `JobDescriptionPage`, `MidQuarterCheckInPage`, `FacultyUpdatePage`), Graduate Review (`Common.html` + `FeedbackForm.html`), and TA Evaluation (`Index.html`), verified by `char_counters.test.js` (3/3).
2. **9 Subtle Micro-UX Refinements across all 3 apps:**
   - **Auto-growing textareas** (gently expand as users type, capped at `420px`) wired inside counter updates across all 3 apps.
   - **Relative deadline countdowns** (`· today` / `· tomorrow` / `· in N days`) and **1-click `+ Calendar` chips** (Google Calendar all-day reminder links) in participant headers across TA Allocation, Graduate Review, and TA Evaluation.
   - **Quiet offline/online connection banner** (`Connection paused — your writing is safe in this browser; reconnect to submit.` → auto-dismissing `✓ Back online`) across all 3 apps.
   - **Gentle scroll-and-pulse focus** (`uwFocusFirstMissing`) guiding users smoothly to the first missing required field without harsh alerts.
   - **Post-submit `"Print / Save Copy for Your Records"` receipts** on `StudentApplyPage`, `OfferConfirmPage`, `MidQuarterCheckInPage`, Graduate Review, and TA Evaluation, plus **local Pacific timestamps (`PT`)** on print/PDF footers and the Departmental Summary modal.
   - **Width-locked copy confirmation (`uwFlashCopiedBtn`)** preventing button jitter on `"✓ Copied"` in `LaunchPage` and `StudentProfilePage`.
   - **`sessionStorage` state memory** preserving MyAnthGrad's active quarter filter (`uw_launch_q_v1`) and Students directory filter chip (`uw_students_filter_v1`) across refreshes.
3. **Verification & Live Deployment:**
   - Added `wave_bh_micro_ux.test.js` (4/4) and `char_counters.test.js` (3/3); all **94** local test suites pass (`70` TA Allocation, `20` Graduate Review, `4` TA Evaluation); rebuilt 19-page public demo; visually verified rendered pages in headless Chrome.
   - Deployed all 3 apps live in-place: **TA Allocation `@95`** (minified), **Graduate Review `@77`**, and **TA Evaluation `@37`**, and synced to `ux-improvements` & `main`.
   
------------------------------------------------------------------------

## Wave BI tasks (DONE & DEPLOYED — Read-Only "Preview As" Troubleshooting, Live Demo Links & Screenshot Cleanup, 2026-12-11)

**Goal:** Let both the Graduate Program Coordinator (GPC) and Graduate Program Advisor (GPA) safely view any student's or faculty member's live portal in read-only mode to resolve questions or complaints quickly, make the live GitHub Pages demo (`https://benmarwick.github.io/uw-anthro-web-helpers/`) easy to find everywhere, abundantly link the Master Guide to live app pages and task deep-links, and remove all 13 stale README screenshots in favor of interactive demo links.

### Part 1 — Safe Staff-Only Read-Only "Preview As" (`?as=<email>`) Across All 3 Apps
1. **Hard security, privacy & read-only guarantees:**
   - **Staff-only authorization (GPC + GPA):** Only authorized staff (`isAdminEmail_()` in TA Allocation; `isGpc_() || isAdmin_()` in Graduate Review; admin check in TA Evaluation) can activate `?as=<email>` (or `&preview=1` on tokenized views). Any non-staff caller passing `?as=` has it silently ignored.
   - **Strict read-only lock:** Every write/save/autosave/submit/delete handler rejects mutations while previewing another user (never accepts an `asEmail` write target), and client UI disables submit/save controls under a clear sticky banner: **`👁 Read-Only Preview as <Name> (<email>) — No changes can be saved or emailed. [Exit preview]`**.
   - **Privacy & recusal preserved:** Graduate Review recusal checks remain enforced; `My Graduate Profile` (`?view=my-profile&as=<student@uw.edu>`) runs through the exact same student-redaction pipeline so staff verify zero GPA advising logs or confidential fields appear.
   - **Audit trail:** Opening a `?as=<email>` preview appends a lightweight `STAFF_PREVIEW_AS` row to `Audit_Log` (actor = staff email, target = previewed email, view).
2. **Covered views:**
   - **TA Allocation (`WebApp.gs`, `StudentProgressService.gs`, `StudentAppService.gs`, `FacultyUpdateService.gs`):**
     - `My Graduate Profile` (`?view=my-profile&as=<student@uw.edu>`)
     - `TA Application` (`?view=apply&as=<student@uw.edu>`)
     - `Faculty Course Update` (`?view=faculty-update&as=<faculty@uw.edu>`)
   - **Graduate Review (`WebApp.gs`, `Home.html`):**
     - `Student Course Feedback & Reviews Home` (`?view=student&as=<student@uw.edu>`)
     - `Faculty Hub` (`?view=faculty&as=<faculty@uw.edu>`)
   - **Tokenized forms (`&preview=1`):** Read-only preview support on tokenized TA Evaluation / Graduate Review / TA Allocation links so staff can inspect without submitting or locking.
3. **Zero-clutter entry points:**
   - **Student Profile header (`?view=student-profile&email=...`):** Discreet **"👁 Preview as student ▾"** dropdown opening that student's *My Graduate Profile*, *TA Application*, or *Course Feedback Home* in a new tab.
   - **MyAnthGrad (`LaunchPage.html`):** Compact **"👁 Preview as Student or Faculty…"** modal (accessible from Pinned Links / Advanced) letting GPC/GPA pick any student or faculty email and jump straight to their read-only view.

### Part 2 — Live Demo Site (`https://benmarwick.github.io/uw-anthro-web-helpers/`)
4. **Already live & auto-synced:** Confirmed `https://benmarwick.github.io/uw-anthro-web-helpers/` is live via `.github/workflows/deploy-demo.yml` (rebuilds all 19 zero-leak pages and runs `wave_bf.test.js` on every push to `main`). Surface the URL prominently across all READMEs.

### Part 3 — Abundantly Link Master Guide ([grad-students/README.md](README.md))
5. **Direct clickable links throughout the Master Guide:**
   - Link every mentioned app view (MyAnthGrad, Workbench, Students, ASE Document, Roster, Release, Annual Review, Advising To-Dos, Faculty Hub, TA Application, My Graduate Profile) directly to its live `/exec?view=...` URL across the System Map, Cadence table, Roles table, and all 12 **"How to Do…"** annual/quarterly walkthroughs.
   - Link each of the 12 `A1`–`A7` and `Q1`–`Q5` walkthroughs directly to its deep-link unfold (`?view=launch&section=...`).
   - Add an **Interactive Demo** column in the Quick Links table pointing to the matching page on `https://benmarwick.github.io/uw-anthro-web-helpers/`.

### Part 4 — Delete All 13 Stale Screenshots & Link to Interactive Demo in All App READMEs
6. **Remove screenshots and replace with live demo links:**
   - Delete all 8 PNGs in `grad-students/grad-progress-review-workflow/screenshots/` and all 5 PNGs in `grad-students/ta-evaluation-workflow/screenshots/` (and remove both empty folders).
   - Replace screenshot sections in `grad-progress-review-workflow/README.md`, `ta-evaluation-workflow/README.md`, and `ta-allocation-workflow/README.md` (plus add a link in root `readme.md`) with **"Explore the Interactive Demo (No Login Required)"** tables linking directly to the exact matching pages on `https://benmarwick.github.io/uw-anthro-web-helpers/`.

### Part 5 — Verification & Deployment
7. **Tests, Chrome visual check, live deploy & push:**
   - Added `wave_bi_preview_as.test.js` (5/5 passing); all **95** local test suites pass (`71` TA Allocation, `20` Graduate Review, `4` TA Evaluation); rebuilt 19-page public demo; visually verified `launch.html` & `student-profile.html` in headless Chrome.
   - Deployed all 3 apps live in-place: **TA Allocation `@96`** (minified), **Graduate Review `@78`**, and **TA Evaluation `@38`**, and synced to `ux-improvements` & `main` (triggering GitHub Pages auto-rebuild).
