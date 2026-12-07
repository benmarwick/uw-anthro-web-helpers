# TA Allocation and ASE Policy System (UW Anthropology)

> **Part of the UW Anthropology Graduate Student Workflows suite.** See the [Master Graduate Student Workflows Guide](../grad-students/README.md) for the cross-app system map, visual and email identity matrix, shared bookmarklet setup, and `clasp` deployment reference. Portal pages use the UW Husky Purple (`#4B2E83`) UI palette, while outgoing emails use the warm-ochre (`#8A5A00`) identity documented in that guide.

A Google Apps Script web app inside UW Google Workspace that runs the UW Department of Anthropology Teaching Assistant (TA) workflow from start to finish: updating and publishing the [ASE Appointment Document](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc), collecting annual [faculty course updates](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update), gathering [graduate TA applications](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply), verifying guaranteed funding letters, ranking and editing assignments on the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench), creating private [weekly TA timesheets](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312), collecting signed 30-item TA Job Descriptions, running [mid-quarter TA check-ins](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin), and syncing with the [TA Evaluation System](../ta-evaluation-workflow/README.md) and [Graduate Review System](../grad-progress-review-workflow/README.md).

## Start Here: Main Hubs and Quick Links

Three hubs run the entire annual and quarterly workflow:

1.  [**Launch Control Center**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch): Switch academic cycles inline in the header, track the inline 8-step workflow progress track, manage coordinator identity and portal access, save cycle dates, sync rosters from MyGrad, add newly admitted students, verify funding letters, send editable mid-quarter check-in invites, manage weekly timesheet reminders, and control end-of-quarter TA evaluations and deadlines.
2.  [**Allocation Workbench**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench): Switch academic cycles inline in the header, check guaranteed funding coverage, review Allocation Summary charts, inspect two-zone Course Fill bullet glyphs (filled/open slots plus spare bench reserve), add manual TA or course rows via the **Add TA / Course** modal, edit assignments with persistent GPC notes, send offer emails, track Job Descriptions, review [Mid-Quarter Check-In responses](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench#checkins), and read full end-of-quarter evaluations on the expandable **TA Evaluations** tab.
3.  [**Master Spreadsheet (23 Tabs)**](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit): Stores all policy rules, applications, funding ledger records, rankings, assignments, job descriptions, mid-quarter check-ins, and logs. Open the **TA Allocation & ASE** spreadsheet menu for setup, OCR batches, ranking, dry-run testing, and publishing.

### Where the ASE Document Lives

- **Part I (Department Policies):** Stored in the linked Google Doc pinned on the Launch Control Center under **Pinned Master Resources** (`Settings.PART1_DOC_ID` in the Master Spreadsheet). Edits in that Google Doc appear right away on the [ASE Document](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc) page and flow into the next published snapshot.
- **Part II (Course Descriptions and Eligibility Criteria):** Stored in the Master Spreadsheet (`Courses`, `Criteria_Catalog`, and `Course_Criteria_Map`) and updated each year through [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update) and the [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation).

### App Portals and Linked Resources

Shared UW links and companion system links live in the [Master Quick Links](../grad-students/README.md#master-quick-links) table. App-specific portals and inputs:

| Resource | Who Can Open It |
|----|----|
| [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) · [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) · [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation) | GPC, Graduate Program Advisor, authorized staff |
| [Live Self-Test Runner](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=selftest) · Unified Student TA Profile (`👤` link on Workbench) | GPC, Graduate Program Advisor, authorized staff |
| [ASE Document and Version History](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc) | Any signed-in `@uw.edu` user |
| [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update) | Faculty (`@uw.edu`) |
| [Graduate TA Application](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply) | Any signed-in `@uw.edu` student |
| [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) | Active TAs (`@uw.edu`) and GPC |
| TA Offer Confirm or Decline · Digital TA Job Description (tokenized email links) | Named TA, assigned Instructor, or GPC |
| [Master TA Timesheet Template](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312) | GPC (auto-copied per TA with TA name filled in) |
| [Anthropology Curriculum Forecast](https://docs.google.com/spreadsheets/d/1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0/edit?gid=1652963397#gid=1652963397) | Live read-only input (`TA needs`) |
| [Legacy 2026-27 TA Application Sheet](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?gid=1270289789#gid=1270289789) | One-time migration and dry-run source |
| [Original Mid-Quarter Check-In Google Form](https://docs.google.com/forms/d/1TXlCeGKFrGUNbM5pS0gxIkfYyuIgfnHQ8L_Uz3JFK-Y/edit) · [Working Together Guide](https://docs.google.com/document/d/125QsnrvzL8rYAgptmEsJAETYDHPsbe9zmoZEFIfo7dw/edit?tab=t.0#heading=h.m4jl7znax0o8) | Reference form and assignment email guide |
| [Architecture and Master Plan](PLAN.md) | Maintainers |

## The 8-Step Workflow

### Step 1: Prepare Cycle, Roster, and Pre-Fill

Open the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) at the start of each cycle:

1.  **Set Coordinator Identity and Access:** Enter the GPC name, GPC `@uw.edu` email, Graduate Program Advisor email, and any extra authorized `@uw.edu` emails (such as the Department Chair or Graduate School staff), then click **Save Identity & Access**. Every listed email gets full admin access right away, and outgoing emails update automatically.
2.  **Save Cycle Dates:** Check the [UW Academic Calendar](https://www.washington.edu/students/reg/calendar.html), enter faculty review, student application, contract start, and evaluation launch dates, and click **Save cycle dates**.
3.  **Sync Continuing Students:** Expand Step 1 and sync active students directly from MyGrad using the [MyGrad Table Audit bookmarklet](../readme.md#mygrad-table-audit-bookmarklet) (or refresh through the [Graduate Review Roster](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=roster#studentsData)).
4.  **Add Incoming Students:** Use the **Quick-Add** form or **Paste CSV** box in Step 1 to add newly admitted Autumn students and their guaranteed funding quarters (`Incoming_Students`).
5.  **Sync MyGrad IDs and Optional Eligibility Pre-Fill:** Run the 2-second **Sync MyGrad IDs** action with the [MyGrad Table Audit bookmarklet](../readme.md#mygrad-table-audit-bookmarklet) to unlock direct student and transcript links. Optionally run **Full Eligibility Pre-Fill** to match course rules inside MyGrad without storing raw grades.
6.  **Verify Legacy Funding Letters:** If migrating prior offer letters, run the resumable OCR import and confirm any `NEEDS_REVIEW` rows in the [Funding Ledger Queue](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch#fundingLedger) (or directly on each student's profile).

### Step 2: Collect Faculty Course Updates

Send instructors the [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update) link. For each course, faculty click **No Changes Needed**, **Propose Edits**, or **+ Propose a New Course**. The GPC can also confirm all remaining unchanged courses in one click using the bulk button on that page.

### Step 3: Curate Changes and Publish the ASE Document

Open the [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation):

1.  Approve or reject pending faculty proposals (approved edits log automatically to the History tab of the ASE Document).
2.  Check the live mapping against the Curriculum Forecast so courses requesting TAs have current criteria.
3.  Click **Publish Official ASE Document** (on either the Curation Console or Launch Control Center) to freeze a versioned Google Doc and PDF snapshot.

### Step 4: Collect Student Applications and Verify Funding

Share the [Graduate TA Application](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply) link with students:

- **Profile and Prior TA History:** Pre-fills student info from the Graduate Review `Students` sheet and prior TA quarters from `Student_TA_History`.
- **Course Eligibility:** Pre-checks eligible boxes from transcript matches, prior TA history, and prior applications while keeping every checkbox editable.
- **Supporting Documents:** Collects the guaranteed funding offer letter PDF (required when claiming guaranteed funding), optional OEA teaching evaluation PDFs, and a current CV. No transcript upload is required because department staff read UW transcripts directly in MyGrad ([ASE Section D.4](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc&section=D.4)).
- **Funding Review:** After the deadline, run funding OCR (including Autumn through Spring offer-letter parsing) and OEA OCR from Launch or the Master Spreadsheet menu, and verify any flagged letters in the Funding Ledger Queue.

### Step 5: Rank, Review, and Send TA Offers

Open the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) (use the inline header cycle switcher to move between academic years or a `-DRYRUN` cycle):

1.  Run **ASE Ranking** from the Master Spreadsheet menu following [ASE Part I Section C](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc&section=C) and check **Guaranteed Funding Coverage**.
2.  In **Editable Assignments**, edit instructors, assigned TAs, statuses, or GPC notes (changed cells and Save highlight in red until saved), add ad-hoc rows with the **Add TA / Course** modal, delete cancelled rows with a 5-second inline Undo button, and use **Auto-Fill Instructors** or **Sync Time Schedule** (with the [Time Schedule Sections bookmarklet](../readme.md#time-schedule-sections-bookmarklet)).
3.  In **Course Fill & Ranked Pool**, read the two-zone bullet glyph (filled purple slots vs. open gold slots on the left of the target tick, spare eligible reserve pips on the right) and click any course row to inspect ranked applicants and assign or swap a TA directly into a slot. In **Allocation Summary**, review program, seniority, prior-TA, and waitlist charts.
4.  Click **Initial Email** (`TA-1`), **Change Email** (`TA-2`), or **Batch Send Emails**. For each offer, the app copies the Master TA Timesheet Template, fills the TA's name into the sheet, grants Edit access to the TA and View access to the instructor, and emails the TA (`cc` instructor) with the timesheet link, Working Together Guide, UAW contract, and a tokenized **Confirm / Decline** link.

### Step 6: Complete Start-of-Quarter TA Job Descriptions

Once a TA accepts an offer, the app sends the instructor a direct link to the 30-item digital TA Job Description form. The instructor submits duties, weekly hours, meeting schedule, expectations, and feedback plan before the first day of class; the TA reviews and co-signs. The app archives the signed PDF in Drive and emails copies to `agp-advisor@uw.edu`, instructor, and TA. Track progress on the **Job Descriptions** tab of the Workbench.

### Step 7: Mid-Quarter TA Check-In

Around Week 5 of each quarter, open Step 7 on the Launch Control Center or the [Mid-Quarter Check-Ins tab](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench#checkins) on the Workbench. You can edit the invite subject and body template right inside Step 7 before clicking **Send Mid-Quarter Check-In Invites**.

- Each TA opens the native [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) form, answers what is going well and what could be improved, and either confirms their linked weekly Google Sheet timesheet or uploads a timesheet file.
- Responses appear right away on the Workbench **Mid-Quarter Check-Ins** tab (where the GPC can add notes and click **Mark Reviewed**) and inside Section 4 of each student's Unified Student TA Profile.

### Step 8: Weekly Timesheet Reminders and End-of-Quarter TA Evaluations

1.  **Weekly Timesheet Reminders:** Enable reminders in Step 8 of the Launch Control Center (default Friday 9:00 AM Pacific). Active TAs receive a weekly reminder with their personal timesheet link until end-of-quarter evaluations start.
2.  **Push to TA Evaluations, Edit Deadlines, and Sync Back:** Push confirmed assignments from Step 8 or the Workbench into the [TA Evaluation System](../ta-evaluation-workflow/README.md), launch or remind pending rows, and sync signed PDFs and timesheet status back. Step 8's **TA Evaluation Deadlines** panel edits the selected quarter's end date and the three stage offsets (`STEP_DAYS_BEFORE_END.prof_eval`, `.ta_respond`, `.prof_sign`) with live date previews, saving directly to the TA Evaluation `Settings` tab (blocked in Safe Mode / `-DRYRUN`). See [TA Evaluation §11](../ta-evaluation-workflow/README.md#11-configuration-settings-sheet-and-configgs) for all settings and mid-quarter deadline limits.
3.  **Review Full Evaluations and Unified Student Profiles:** Open the expandable **TA Evaluations** tab on the Workbench to read full evaluation comments, duties, and TA self-evaluations (live `TA_Evaluations` rows remain visible read-only even in Safe Mode). Click any `👤` icon on the Workbench to inspect a student's complete GPC-only record on one page across MyGrad milestones, OEA scores, funding timeline, offers, mid-quarter check-ins, TA evaluations, non-confidential [Graduate Review](../grad-progress-review-workflow/README.md) records, and 10-year prior TA history.

## Safe-Mode Dry-Run Testing

To test the entire workflow safely using historical data from the Legacy 2026-27 TA Application Sheet:

1.  Open the Master Spreadsheet and run **TA Allocation & ASE -\> Dry-Run: Import Legacy 2026-27 Form into 2026-27-DRYRUN (Safe Mode)**.
2.  While Safe Mode or a `-DRYRUN` cycle is active, four locks run automatically: all emails redirect strictly to the GPC with `cc` stripped ([EmailRenderer.gs](app/EmailRenderer.gs)), private timesheet copies skip Drive sharing notifications ([AssignmentMailer.gs](app/AssignmentMailer.gs)), TA Evaluation pushes write only to `TA_Evaluations_SafeMode` and deadline edits stay read-only ([EvaluationBridge.gs](app/EvaluationBridge.gs)), and both Launch and Workbench display a sticky **DRY-RUN SAFE MODE ACTIVE** banner.
3.  Run synthetic end-to-end checks anytime on the [Live Self-Test Runner](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=selftest).
4.  When finished, run **TA Allocation & ASE -\> Dry-Run: Clean Up 2026-27-DRYRUN Cycle & Exit Safe Mode** from the Master Spreadsheet (or promote the cycle from Step 8).

## Common Tasks and Troubleshooting

- **Handing Off to a New GPC or Adding Staff Access:** Open the Launch Control Center, update the GPC name, GPC email, Graduate Program Advisor email, or Additional Authorized Access Emails box, and click **Save Identity & Access**. No code edit is needed.
- **Verifying a `NEEDS_REVIEW` Funding Letter:** Open the letter PDF and click **Verify** directly inside the student's Unified Student TA Profile, or process rows in bulk on the Funding Ledger Queue.
- **Funded Student Declines for a Fellowship or RA:** Record the exception in `Funding_Exception_Note` (or mark the quarter `EXEMPT`), then expand the course row in **Course Fill & Ranked Pool** on the Workbench to assign the next eligible TA.
- **Incoming Student Has No `@uw.edu` Email Yet:** Add them under Step 1 on Launch with a pending ID and their funded quarters so the Workbench tracks their guaranteed funding automatically.
- **Bookmarklet Origin Approval:** See [Shared Bookmarklets and Origin Approval](../grad-students/README.md#shared-bookmarklets-and-origin-approval).

## Maintainer Reference

### Master Spreadsheet Tabs (23 Tabs)

Defined in [Config.gs](app/Config.gs) (`SHEET_SCHEMAS_`) and created by **TA Allocation & ASE -\> Initialize All Tabs & Settings**:

| Group | Tabs |
|----|----|
| **Configuration and Policy** | `Settings`, `Cycles`, `Courses`, `Criteria_Catalog`, `Course_Criteria_Map`, `Faculty_Change_Requests`, `Cycle_Snapshots`, `ASE_Versions` |
| **Student Data and Pre-Fill** | `Student_TA_History`, `Incoming_Students`, `Student_Funding_Ledger`, `Student_Transcript_Prefill` |
| **Applications and Allocation** | `Applications`, `Application_Eligibility`, `Ranked_Applicants`, `Allocation_Summary`, `Assignments` |
| **Offers, Duties, Check-Ins, and Logs** | `Offers_History`, `Job_Descriptions`, `Mid_Quarter_CheckIns`, `TA_Evaluations_SafeMode`, `Audit_Log`, `Email_Log` |

### Tests and Deployment

See the [Shared Maintainer, Testing, and Deployment Guide](../grad-students/README.md#shared-maintainer-testing-and-deployment-guide) for prerequisites and deployment IDs, and [PLAN.md](PLAN.md) for wave history. Quick local test commands from repo root:

``` bash
for f in ta-allocation-workflow/app/tests/*.test.js; do node "$f"; done
node --test "grad-progress-review-workflow/app/tests/*.js"
```

## Privacy Policy

- **Data stored:** Graduate TA applications, uploaded guaranteed funding offer letters, OEA teaching evaluations, CVs, prior TA history, offer and assignment records, private weekly TA timesheets, signed TA Job Description PDFs, and Mid-Quarter TA Check-In responses. For GPC-only Unified Student Profiles and Workbench summaries, the app also reads non-confidential records from [TA Evaluations](../ta-evaluation-workflow/README.md) and [Graduate Review](../grad-progress-review-workflow/README.md) (strictly never accessing the Graduate Review `Confidential` spreadsheet).
- **Where data live:** Inside University of Washington Google Workspace (Google Sheets, Docs, Drive, and Gmail) under the Anthropology Graduate Program Coordinator's UW account. No student data leave UW Google Workspace, and no AI runs inside the app.
- **FERPA protection:** All student records are protected under [FERPA](https://registrar.washington.edu/staff-faculty/ferpa/). Admin views (Launch Control Center, GPC Curation Console, Allocation Workbench, and Unified Student Profiles) require authorized `@uw.edu` login; tokenized offer, Job Description, and Mid-Quarter TA Check-In links verify the signed-in `@uw.edu` account against the assigned TA or instructor.
- **Contact:** Questions about records or access should go to the Anthropology Graduate Program Coordinator (`bmarwick@uw.edu`) or the Graduate Program Advisor (`agp-advisor@uw.edu`).
