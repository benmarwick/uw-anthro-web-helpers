# TA Allocation and ASE Policy System (UW Anthropology)

A Google Apps Script web app inside UW Google Workspace that runs the UW Department of Anthropology Teaching Assistant (TA) workflow from start to finish: updating and publishing the [ASE Appointment Document](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc), collecting annual [faculty course updates](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update), gathering [graduate TA applications](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply), verifying guaranteed funding letters, ranking and editing assignments on the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench), creating private [weekly TA timesheets](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312), collecting signed 30-item TA Job Descriptions, running [mid-quarter TA check-ins](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin), and syncing with the [TA Evaluation System](../ta-evaluation-workflow/README.md) and [Graduate Review System](../grad-progress-review-workflow/README.md).

## Start Here: Main Hubs and Quick Links

Three hubs run the entire annual and quarterly workflow:

1.  [**Launch Control Center**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch): Manage coordinator identity and portal access, save cycle dates, sync rosters from [MyGrad](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14), add newly admitted students, verify funding letters, send [mid-quarter check-in](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) invites, manage weekly timesheet reminders, and track all 8 workflow steps.
2.  [**Allocation Workbench**](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench): Check guaranteed funding coverage, review the Allocation Summary charts, expand Course Fill rows to assign from the ranked pool, edit assignments with persistent GPC notes, send offer emails, track Job Descriptions, and review [Mid-Quarter Check-In responses](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench#checkins).
3.  [**Master Spreadsheet (23 Tabs)**](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit): Stores all policy rules, applications, funding ledger records, rankings, assignments, job descriptions, mid-quarter check-ins, and logs. Open the **TA Allocation & ASE** spreadsheet menu for setup, OCR batches, ranking, dry-run testing, and publishing.

### Where the ASE Document Lives

- **Part I (Department Policies):** Stored in the linked Google Doc pinned on the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) under **Pinned Master Resources** (`Settings.PART1_DOC_ID` in the [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit)). Edits in that Google Doc appear right away on the [ASE Document](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc) page and flow into the next published snapshot.
- **Part II (Course Descriptions and Eligibility Criteria):** Stored in the [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit) (`Courses`, `Criteria_Catalog`, and `Course_Criteria_Map`) and updated each year through [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update) and the [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation).

### All Portal Pages and Connected Resources

| Resource | Who Can Open It |
|----|----|
| [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) | GPC, Graduate Program Advisor, authorized staff |
| [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) | GPC, Graduate Program Advisor, authorized staff |
| [Master Spreadsheet (23 Tabs)](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit) | GPC, Graduate Program Advisor |
| [ASE Document and Version History](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc) | Any signed-in `@uw.edu` user |
| [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update) | Faculty (`@uw.edu`) |
| [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation) | GPC, Graduate Program Advisor, authorized staff |
| [Graduate TA Application](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply) | Any signed-in `@uw.edu` student |
| [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) | Active TAs (`@uw.edu`) and GPC |
| Unified Student TA Profile (opened from any `👤` link on the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench)) | GPC, Graduate Program Advisor, authorized staff |
| TA Offer Confirm or Decline (tokenized link emailed to each TA) | Named TA or GPC |
| Digital TA Job Description (tokenized link emailed to instructor and TA) | Assigned Instructor, TA, or GPC |
| [Live Self-Test Runner](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=selftest) | GPC, Graduate Program Advisor, authorized staff |
| [Apps Script Project](https://script.google.com/d/1t4ZVkuxO3V6HrS3iMQwB0Hv7kugLQPZMIBdnS7i-ICkXDmq8fRL-aC7g/edit) | Script Owner (GPC) |
| [Master TA Timesheet Template](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312) | GPC (auto-copied per TA with TA name filled in) |
| [Anthropology Curriculum Forecast](https://docs.google.com/spreadsheets/d/1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0/edit?gid=1652963397#gid=1652963397) | Live read-only input (`TA needs`) |
| [TA Evaluation System](../ta-evaluation-workflow/README.md) ([Web App](https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec), [Sheet](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit)) | Instructors, TAs, GPC, Graduate Program Advisor |
| [Graduate Review System](../grad-progress-review-workflow/README.md) ([Roster](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=roster#studentsData), [Students Sheet](https://docs.google.com/spreadsheets/d/1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q/edit)) | GPC, Graduate Program Advisor |
| [MyGrad Current Student List](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14) | GPC, Graduate Program Advisor |
| [Legacy 2026-27 TA Application Sheet](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?gid=1270289789#gid=1270289789) | One-time migration and dry-run source |
| [Original Mid-Quarter Check-In Google Form](https://docs.google.com/forms/d/1TXlCeGKFrGUNbM5pS0gxIkfYyuIgfnHQ8L_Uz3JFK-Y/edit) | Reference source for the in-app [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) |
| [Working Together for Student Success Guide](https://docs.google.com/document/d/125QsnrvzL8rYAgptmEsJAETYDHPsbe9zmoZEFIfo7dw/edit?tab=t.0#heading=h.m4jl7znax0o8) | Linked in assignment emails |
| [UW / UAW Local 4121 Contract](https://hr.uw.edu/labor/unions/uaw/contract) | Linked in assignment emails and the [ASE Document](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc) |
| [UW Academic Calendar](https://www.washington.edu/students/reg/calendar.html) | Linked in the cycle dates panel on [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) |
| [Architecture and Master Plan](PLAN.md) | Maintainers |

## Who Does What

| Role | Pages Used | Main Tasks |
|----|----|----|
| **Graduate Program Coordinator (GPC)** | [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch), [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation), [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench), [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit) | Sets dates and access, publishes the [ASE Document](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc), verifies funding letters, ranks and sends offers, reviews [Mid-Quarter Check-Ins](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench#checkins), and pushes TAs to [TA Evaluations](https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec). |
| **Graduate Program Advisor** (`agp-advisor@uw.edu`) | [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch), [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench), [Graduate Review Roster](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=roster#studentsData) | Has full GPC-level portal access; refreshes continuing students from [MyGrad](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14), adds incoming admits, and receives copies of signed TA Job Description PDFs. |
| **Faculty Instructors** | [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update), Job Description email link, [TA Evaluation System](https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec) | Confirms or edits Part II courses once a year, completes the 30-item Job Description before classes start, and completes end-of-quarter TA evaluations. |
| **Graduate Students and TAs** | [Graduate TA Application](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply), Offer email link, Job Description email link, [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) | Submits annual TA applications, accepts or declines offers, co-signs Job Descriptions, logs weekly hours on their private timesheet, and submits mid-quarter check-ins. |

## The 8-Step Workflow

### Step 1: Prepare Cycle, Roster, and Pre-Fill

Open the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) at the start of each cycle:

1.  **Set Coordinator Identity and Access:** Enter the GPC name, GPC `@uw.edu` email, Graduate Program Advisor email, and any extra authorized `@uw.edu` emails (such as the Department Chair or Graduate School staff), then click **Save Identity & Access**. Every listed email gets full admin access right away, and outgoing emails update automatically.
2.  **Save Cycle Dates:** Check the [UW Academic Calendar](https://www.washington.edu/students/reg/calendar.html), enter faculty review, student application, contract start, and evaluation launch dates, and click **Save cycle dates**.
3.  **Sync Continuing Students:** Expand Step 1 on the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) and sync active students directly from [MyGrad](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14) using the [MyGrad Table Audit bookmarklet](../README.md#mygrad-table-audit-bookmarklet) (or refresh through the [Graduate Review Roster](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=roster#studentsData)).
4.  **Add Incoming Students:** Use the **Quick-Add** form or **Paste CSV** box in Step 1 to add newly admitted Autumn students and their guaranteed funding quarters (`Incoming_Students` in the [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit)).
5.  **Sync MyGrad IDs and Optional Eligibility Pre-Fill:** Run the 2-second MyGrad ID sync with the [MyGrad Table Audit bookmarklet](../README.md#mygrad-table-audit-bookmarklet) to unlock direct student and transcript links. Optionally run **Full Eligibility Pre-Fill** to match course rules inside [MyGrad](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14) without storing raw grades.
6.  **Verify Legacy Funding Letters:** If migrating prior offer letters from the [Legacy 2026-27 TA Application Sheet](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?gid=1270289789#gid=1270289789), run the resumable OCR import and confirm any `NEEDS_REVIEW` rows in the [Funding Ledger Queue](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch#fundingLedger) (or directly on each student's profile).

### Step 2: Collect Faculty Course Updates

Send instructors the [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update) link. For each course, faculty click **No Changes Needed**, click **Propose Edits**, or click **+ Propose a New Course**. The GPC can also confirm all remaining unchanged courses in one click using the bulk button on [Faculty Course Update](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=faculty-update).

### Step 3: Curate Changes and Publish the ASE Document

Open the [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation):

1.  Approve or reject pending faculty proposals (approved edits log automatically to the History tab of the [ASE Document](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc)).
2.  Check the live mapping against the [Anthropology Curriculum Forecast](https://docs.google.com/spreadsheets/d/1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0/edit?gid=1652963397#gid=1652963397) so courses requesting TAs have current criteria.
3.  Click **Publish Official ASE Document** (on either the [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation) or the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch)) to freeze a versioned Google Doc and PDF snapshot.

### Step 4: Collect Student Applications and Verify Funding

Share the [Graduate TA Application](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=apply) link with students:

- **Profile and Prior TA History:** Pre-fills student info from the [Graduate Review Students Sheet](https://docs.google.com/spreadsheets/d/1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q/edit) and prior TA quarters from `Student_TA_History`.
- **Course Eligibility:** Pre-checks eligible boxes from transcript matches, prior TA history, and prior applications while keeping every checkbox editable.
- **Supporting Documents:** Collects the guaranteed funding offer letter PDF (required when claiming guaranteed funding), optional OEA teaching evaluation PDFs, and a current CV. No transcript upload is required because department staff read UW transcripts directly in [MyGrad](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14) ([ASE Section D.4](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc&section=D.4)).
- **Funding Review:** After the deadline, run funding OCR and OEA OCR from the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) or [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit), and verify any flagged letters in the [Funding Ledger Queue](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch#fundingLedger).

### Step 5: Rank, Review, and Send TA Offers

Open the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) (you can switch between the current academic year and next academic year at the top):

1.  Run **ASE Ranking** (from the [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit) menu) following [ASE Part I Section C](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=ase-doc&section=C) and check the **Guaranteed Funding Coverage** bar at the top of the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench).
2.  In **Editable Assignments**, edit instructors, assigned TAs, statuses, or GPC notes (changed cells and Save highlight in red until saved), delete cancelled rows with a 5-second inline Undo button, and use **Auto-Fill Instructors** or **Sync Time Schedule** (with the [Time Schedule Sections bookmarklet](../README.md#time-schedule-sections-bookmarklet)).
3.  In **Course Fill & Ranked Pool**, click any course row to inspect ranked applicants and assign or swap a TA directly into a slot. In **Allocation Summary**, review program, seniority, prior-TA, and waitlist charts.
4.  Click **Initial Email** (`TA-1`), **Change Email** (`TA-2`), or **Batch Send Emails**. For each offer, the app copies the [Master TA Timesheet Template](https://docs.google.com/spreadsheets/d/1UiPLvl3cb1R06zwCwvEN5-X1hbDYcWuc/edit?gid=1070026312#gid=1070026312), fills the TA's name into the sheet, grants Edit access to the TA and View access to the instructor, and emails the TA (`cc` instructor) with the timesheet link, [Working Together for Student Success Guide](https://docs.google.com/document/d/125QsnrvzL8rYAgptmEsJAETYDHPsbe9zmoZEFIfo7dw/edit?tab=t.0#heading=h.m4jl7znax0o8), [UW / UAW Local 4121 Contract](https://hr.uw.edu/labor/unions/uaw/contract), and a tokenized **Confirm / Decline** link.

### Step 6: Complete Start-of-Quarter TA Job Descriptions

Once a TA accepts an offer, the app sends the instructor a direct link to the 30-item digital TA Job Description form. The instructor submits duties, weekly hours, meeting schedule, expectations, and feedback plan before the first day of class; the TA reviews and co-signs. The app archives the signed PDF in Drive and emails copies to the Graduate Program Advisor (`agp-advisor@uw.edu`), instructor, and TA. Track progress on the **Job Descriptions** tab of the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench).

### Step 7: Mid-Quarter TA Check-In

Around Week 5 of each quarter, open Step 7 on the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) or the [Mid-Quarter Check-Ins tab](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench#checkins) on the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) and click **Send Mid-Quarter Check-In Invites**.

- Each TA opens the native [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) form (built from the [Original Mid-Quarter Check-In Google Form](https://docs.google.com/forms/d/1TXlCeGKFrGUNbM5pS0gxIkfYyuIgfnHQ8L_Uz3JFK-Y/edit) with the GPC name filled automatically from Settings), answers what is going well and what could be improved, and either confirms their linked weekly Google Sheet timesheet or uploads a timesheet file.
- Responses appear right away in the [Mid-Quarter Check-Ins tab](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench#checkins) (where the GPC can add notes and click **Mark Reviewed**) and inside Section 4 of each student's Unified Student TA Profile.

### Step 8: Weekly Timesheet Reminders and End-of-Quarter TA Evaluations

1.  **Weekly Timesheet Reminders:** Enable reminders in Step 8 of the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) (default Friday 9:00 AM Pacific). Active TAs receive a weekly reminder with their personal timesheet link until end-of-quarter evaluations start.
2.  **Push to TA Evaluations, Edit Deadlines, and Sync Back:** At the end of the quarter, push confirmed assignments from the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) or [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) into the [TA Evaluation System Sheet](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit), then sync signed evaluation PDFs and timesheet status back. Step 8's **TA Evaluation Deadlines** bar lets you adjust the selected quarter's end date and the three stage offsets (`STEP_DAYS_BEFORE_END.prof_eval`, `.ta_respond`, `.prof_sign`) with live due-date previews; saving writes directly to the `Settings` tab of the [TA Evaluation System Sheet](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit) (blocked in Safe Mode / `-DRYRUN`), and launches and reminders from both apps read those same values.
3.  **Review Unified Student Profiles:** Click any `👤` icon on the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) to inspect a student's complete GPC-only record on one page: direct links to [MyGrad](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14) (student page, transcript, committees, exam requests), degree milestones with overdue red flags, OEA Adjusted Combined Median trend chart, multi-year guaranteed funding timeline and inline `NEEDS_REVIEW` verification, offers history, [Mid-Quarter Check-Ins](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin), [TA Evaluation System](../ta-evaluation-workflow/README.md) PDFs, non-confidential [Graduate Review System](../grad-progress-review-workflow/README.md) reviews, and 10-year prior TA history.

## Safe-Mode Dry-Run Testing

To test the entire workflow safely using historical data from the [Legacy 2026-27 TA Application Sheet](https://docs.google.com/spreadsheets/d/1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw/edit?gid=1270289789#gid=1270289789):

1.  Open the [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit) and run **TA Allocation & ASE -\> Dry-Run: Import Legacy 2026-27 Form into 2026-27-DRYRUN (Safe Mode)**.
2.  While Safe Mode or a `-DRYRUN` cycle is active, four locks run automatically: all emails redirect strictly to the GPC with `cc` stripped ([EmailRenderer.gs](app/EmailRenderer.gs)), private timesheet copies skip Drive sharing notifications ([AssignmentMailer.gs](app/AssignmentMailer.gs)), TA Evaluation pushes write only to the isolated `TA_Evaluations_SafeMode` sandbox ([EvaluationBridge.gs](app/EvaluationBridge.gs)), and both the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) and [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) display a sticky **DRY-RUN SAFE MODE ACTIVE** banner.
3.  Run synthetic end-to-end checks anytime on the [Live Self-Test Runner](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=selftest).
4.  When finished, run **TA Allocation & ASE -\> Dry-Run: Clean Up 2026-27-DRYRUN Cycle & Exit Safe Mode** from the [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit).

## Common Tasks and Troubleshooting

- **Handing Off to a New GPC or Adding Staff Access:** Open the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch), update the GPC name, GPC email, Graduate Program Advisor email, or Additional Authorized Access Emails box, and click **Save Identity & Access**. No code edit is needed.
- **Verifying a `NEEDS_REVIEW` Funding Letter:** Open the letter PDF and click **Verify** directly inside the student's Unified Student TA Profile, or process rows in bulk on the [Funding Ledger Queue](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch#fundingLedger).
- **Funded Student Declines for a Fellowship or RA:** Record the exception in `Funding_Exception_Note` (or mark the quarter `EXEMPT`), then expand the course row in **Course Fill & Ranked Pool** on the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) to assign the next eligible TA.
- **Incoming Student Has No `@uw.edu` Email Yet:** Add them under Step 1 on the [Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) with a pending ID and their funded quarters so the [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) tracks their guaranteed funding automatically.
- **Bookmarklet Asks for Origin Approval:** Confirm the UW Apps Script origin once per department app when running the [MyGrad Table Audit bookmarklet](../README.md#mygrad-table-audit-bookmarklet) or [Time Schedule Sections bookmarklet](../README.md#time-schedule-sections-bookmarklet).

## Maintainer and Deployment Guide

### Master Spreadsheet Tabs (23 Tabs)

Defined in [Config.gs](app/Config.gs) (`SHEET_SCHEMAS_`) and auto-created in the [Master Spreadsheet](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit):

| Group | Tabs |
|----|----|
| **Configuration and Policy** | `Settings`, `Cycles`, `Courses`, `Criteria_Catalog`, `Course_Criteria_Map`, `Faculty_Change_Requests`, `Cycle_Snapshots`, `ASE_Versions` |
| **Student Data and Pre-Fill** | `Student_TA_History`, `Incoming_Students`, `Student_Funding_Ledger`, `Student_Transcript_Prefill` |
| **Applications and Allocation** | `Applications`, `Application_Eligibility`, `Ranked_Applicants`, `Allocation_Summary`, `Assignments` |
| **Offers, Duties, Check-Ins, and Logs** | `Offers_History`, `Job_Descriptions`, `Mid_Quarter_CheckIns`, `TA_Evaluations_SafeMode`, `Audit_Log`, `Email_Log` |

### Running Local Tests

``` bash
for f in ta-allocation-workflow/app/tests/*.test.js; do node "$f"; done
node --test "grad-progress-review-workflow/app/tests/fix-e.test.js"
```

### Deploying Updates with `clasp`

Always update the existing deployment ID in the [Apps Script Project](https://script.google.com/d/1t4ZVkuxO3V6HrS3iMQwB0Hv7kugLQPZMIBdnS7i-ICkXDmq8fRL-aC7g/edit) so the web app URL in [Config.gs](app/Config.gs) never changes:

``` bash
cd ta-allocation-workflow/app
clasp push --force
clasp deploy -i AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp -d "Describe release"
```

Keep student CSV exports untracked in `.gitignore` and never commit student records to GitHub. See [PLAN.md](PLAN.md) for full architecture notes and change history.

## Visual and Email Identity

Web pages use UW Husky purple (`#4B2E83`) and gold (`#85754D`) with sans-serif typography. Outgoing emails use plain personal prose under a `#8A5A00` top rule, `[TA Allocation]` or `[ASE Policy]` subject prefixes, and sender display name `<GPC_NAME>, Graduate Program Coordinator (UW Anthropology)` so recipients clearly distinguish them from [TA Evaluation System](../ta-evaluation-workflow/README.md) and [Graduate Review System](../grad-progress-review-workflow/README.md) emails.

## Privacy Policy

- **Data stored:** Graduate TA applications, uploaded guaranteed funding offer letters, OEA teaching evaluations, CVs, prior TA history, offer and assignment records, private weekly TA timesheets, signed TA Job Description PDFs, and [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) responses.
- **Where data live:** Inside University of Washington Google Workspace (Google Sheets, Docs, Drive, and Gmail) under the Anthropology Graduate Program Coordinator's UW account. No student data leave UW Google Workspace, and no AI runs inside the app.
- **FERPA protection:** All student records are protected under [FERPA](https://registrar.washington.edu/staff-faculty/ferpa/). Admin views ([Launch Control Center](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch), [GPC Curation Console](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation), [Allocation Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench), and Unified Student Profiles) require authorized `@uw.edu` login; tokenized offer, Job Description, and [Mid-Quarter TA Check-In](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=mid-quarter-checkin) links verify the signed-in `@uw.edu` account against the assigned TA or instructor.
- **Contact:** Questions about records or access should go to the Anthropology Graduate Program Coordinator (`bmarwick@uw.edu`) or the Graduate Program Advisor (`agp-advisor@uw.edu`).
