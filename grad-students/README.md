# UW Anthropology Graduate Student Workflows (Master Guide)

Three connected Google Apps Script web apps run the University of Washington Department of Anthropology graduate student review and Teaching Assistant (TA) workflows inside UW Google Workspace:

1.  [**TA Allocation and Academic Student Employee (ASE) Policy System**](../ta-allocation-workflow/README.md): Annual ASE Document editing and publishing, graduate TA applications, guaranteed funding verification, ranking, Annual TA Offers and Quarterly Course Notices, private weekly timesheets, digital TA Job Descriptions, mid-quarter TA check-ins, and the searchable [Students](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=student-profile) directory (`?view=student-profile`) for Graduate Program Advisor and Graduate Program Coordinator (GPC) advising meetings.
2.  [**TA Evaluation System**](../ta-evaluation-workflow/README.md): End-of-quarter 3-stage paid Academic Student Employee (ASE) job evaluations (instructor evaluation, TA response with time sheet upload, instructor sign-off) and archived signed PDFs.
3.  [**Graduate Review System**](../grad-progress-review-workflow/README.md): Quarterly Graduate Student Course Feedback, PhD Annual Reviews, MA Quarterly Check-Ins, PhD Interim Check-Ins under Graduate School [Policy 3.7](https://grad.uw.edu/policies/3-7-academic-performance-and-progress/), and the native [Advising To-Dos](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=gpa-todos) page.

Each workflow keeps its own app-specific runbook, screenshots, data schema, and privacy notice at its original repository folder path (so live Privacy Policy links in sent emails stay stable). This master guide is the single source of truth for cross-app architecture, quick links, visual and email identities, roles, shared bookmarklet approval, baseline privacy and security controls, local test commands, and `clasp` deployments.

------------------------------------------------------------------------

## System Map and Cross-App Data Flow

``` mermaid
flowchart LR
    MyGrad["MyGrad Current Student List\n(via MyGrad Table Audit bookmarklet)"]
    TS["UW Time Schedule & CEC\n(via Time Schedule Sections bookmarklet)"]
    Forecast["Anthropology Curriculum Forecast\n(TA needs tab)"]

    GradRev["Graduate Review System\n(grad-progress-review-workflow)"]
    TAAlloc["TA Allocation & ASE System\n(ta-allocation-workflow)"]
    TAEval["TA Evaluation System\n(ta-evaluation-workflow)"]
    Conf["Confidential Spreadsheet\n(Owner only; never read by other apps)"]

    MyGrad --> GradRev
    MyGrad --> TAAlloc
    TS --> GradRev
    TS --> TAAlloc
    Forecast --> TAAlloc

    GradRev <-->|"Students roster + non-confidential Reviews,\nCourse_Feedback, Feedback_Records;\nAdvising tabs (GPA_Meeting_Notes, GPA_Todo_Items,\nAcademic_Progress_Actions)"| TAAlloc
    GradRev -.->|"Only for the GPC"| Conf
    TAAlloc <-->|"Q5 pushes assignments, launches/reminds,\nedits Settings deadlines, syncs signed PDFs;\nWorkbench reads full evaluations"| TAEval
```

### Annual and Quarterly Cadence

The MyAnthGrad page organizes operations into a 12-task coordinator table split into Annual (`A1` to `A7`) and Quarterly (`Q1` to `Q5`) tracks:

| When | Graduate Review System | TA Allocation System | TA Evaluation System |
|----|----|----|----|
| **Winter / Early Spring** | Maintain `Students` roster (including MyGrad Advisor Auto-Populate) | Annual tasks `A1` to `A5`: Advisor & Committee Audit (`A1`), prepare academic year and sync rosters (`A2`), Faculty Course Review (`A3`), Forecast check and ASE Document publish (`A4`), Student Applications and Funding Verification (`A5`) | Inactive |
| **Spring** | Annual Review (PhD, weeks 1 to 9), Course Feedback Record (week 2), Spring Course Feedback and MA Check-Ins | Annual tasks `A6` to `A7`: rank applicants, edit assignments on Workbench, send Annual TA Offers (`A6`), and track Annual Graduate Review (`A7`); switch the live academic year via the guarded confirmation dialog when ready | End-of-Spring TA evaluations |
| **Start of Each Quarter** | Refresh `Students` status (`ACTIVE`, `ON_LEAVE`, `LEFT`) | Quarterly tasks `Q1` to `Q2`: send Quarterly Course Notices (creating private weekly timesheets, `Q1`), and complete 30-item digital TA Job Descriptions (`Q2`) | Inactive |
| **Mid-Quarter (Week 5)** | Follow up on open course feedback flags and track Advising To-Dos (`?view=gpa-todos`) | Quarterly task `Q3`: Mid-Quarter TA Check-In; task `Q5`: automated weekly TA timesheet reminders | Inactive |
| **End of Each Quarter** | Quarterly Course Feedback (opens Monday of finals week) and MA Check-Ins | Quarterly task `Q4`: open Graduate Review Roster and Course Feedback; task `Q5`: push confirmed TAs to TA Evaluations, adjust deadlines if needed, launch or remind, and sync signed PDFs back | 3-stage ASE evaluation (due 14 / 7 / 0 days before finals end by default); signed PDF emailed to instructor, TA, and `agp-advisor@uw.edu` |

### Cross-App Data Boundaries

- **TA Allocation to TA Evaluation (`1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc`):** MyAnthGrad task `Q5` pushes confirmed quarterly TA rows into `TA_Evaluations`, launches pending invites, sends reminders, edits quarter end dates and stage offsets in the `Settings` tab (blocked in Safe Mode and test academic years), and syncs statuses, timesheet flags, and PDF links back. Workbench and Students read evaluation text from `TA_Evaluations` (read-only in Safe Mode).
- **Academic Advising Separation (`1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q`):** Academic advising records (`GPA_Meeting_Notes`, `GPA_Todo_Items`, and `Academic_Progress_Actions`) live in the Graduate Review Master Spreadsheet rather than in TA Allocation ASE employment tabs. Graduate Review mounts `?view=gpa-todos` natively (`AdvisingService.gs`, `GpaTodosPage.html`), while Students profiles in TA Allocation read and write those advising tabs directly in Graduate Review (with idempotent one-time migration from legacy TA Allocation rows).
- **TA Allocation to Graduate Review (`Students` and Review Tabs):** TA Allocation reads `Students` (for roster sync and application pre-fill) and non-confidential `Reviews`, `Course_Feedback`, and `Feedback_Records` (for GPC-only views on Students profiles). It **never** opens or reads the separate `Confidential` spreadsheet (`1cHgReD-TfNRXBQzQw8RySnBp-KxxZYCJhd8awqIsz6Y`).
- **Graduate Review vs. TA Evaluation:** Course Feedback covers academic work in courses taken for credit; TA Evaluations cover paid ASE job performance. Neither mixes into the other.

------------------------------------------------------------------------

## Master Quick Links

| System | Main Web App Hub(s) | Master Spreadsheet | Apps Script Project | Pushed Files / Live Version | Workflow README |
|----|----|----|----|----|----|
| **TA Allocation & ASE Policy** | [MyAnthGrad](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=launch) · [Workbench](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=workbench) · [ASE Document Editor](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=curation) · [Students](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=student-profile) | [TA Allocation Master (28 tabs)](https://docs.google.com/spreadsheets/d/1oc2V4RaFXLW3nQeVHmoWV15XpdQgKd147yG9DqCB2Vw/edit) | [Script Editor](https://script.google.com/d/1t4ZVkuxO3V6HrS3iMQwB0Hv7kugLQPZMIBdnS7i-ICkXDmq8fRL-aC7g/edit) | 36 files (23 `.gs`, 12 `.html`, `appsscript.json`) · `@70` | [ta-allocation-workflow/README.md](../ta-allocation-workflow/README.md) |
| **TA Evaluation System** | [Web App](https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec) (personal links) | [TA Evaluation Master (5 tabs)](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit) | [Script Editor](https://script.google.com/home/projects/1_PrgQr69MHSwukvT4HNUIdcA03iaYlBtogtrDWvjA8F2lojDMZHX2NTu) | 16 files (12 `.gs`, 3 `.html`, `appsscript.json`) · `@21` | [ta-evaluation-workflow/README.md](../ta-evaluation-workflow/README.md) |
| **Graduate Review System** | [Roster](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=roster) · [Release](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=release) · [Annual Review](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=program) · [Advising To-Dos](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=gpa-todos) | [Grad Review Master (16 main tabs)](https://docs.google.com/spreadsheets/d/1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q/edit) · [Confidential (Owner only)](https://docs.google.com/spreadsheets/d/1cHgReD-TfNRXBQzQw8RySnBp-KxxZYCJhd8awqIsz6Y/edit) | [Script Editor](https://script.google.com/d/1tENrIKuOq5vag5eiD6m273r1NBr83XkVYSsEimfiXzICtmn6qrPexeJl/edit) | 36 files (25 `.gs`, 10 `.html`, `appsscript.json`) · `@53` | [grad-progress-review-workflow/README.md](../grad-progress-review-workflow/README.md) |

### Shared External UW Resources

- **MyGrad Anthropology Student List:** [MyGrad Current Student List](https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14) (requires department staff access and UW VPN off campus)
- **UW Time Schedule and CEC:** [Time Schedule](https://www.washington.edu/students/timeschd/) · [Course Evaluation Catalog](https://www.washington.edu/cec/) · [Academic Calendar Summaries](https://www.washington.edu/students/reg/begendcal.html)
- **Directories:** [UW Directory](https://directory.uw.edu/) · [UW Anthropology People](https://anthropology.washington.edu/people)
- **Policies:** [UW Executive Order 28](https://policy.uw.edu/directory/po/executive-orders/eo-28-graduate-student-service-appointments/) · [Graduate School Policy 3.7](https://grad.uw.edu/policies/3-7-academic-performance-and-progress/) · [Graduate School Policy 5.1](https://grad.uw.edu/policies/5-1-departmental-responsibilities-regarding-instruction-by-tas/) · [UAW Local 4121 ASE Contract](https://hr.uw.edu/labor/academic-and-student-unions/uaw-ase/ase-contract)

------------------------------------------------------------------------

## Visual and Email Identity Matrix

Faculty and graduate students receive emails from all three systems during the same weeks of each quarter. Each workflow uses a distinct sender name, subject prefix, color banner, and two-column form scope box so recipients can tell employment tasks apart from academic progress reviews at a glance:

| Workflow | System | Sender Display Name | Subject Prefix | Accent / Banner Color |
|----|----|----|----|----|
| **TA Allocation & ASE Policy** | `ta-allocation-workflow` | `<GPC_NAME>, Graduate Program Coordinator (UW Anthropology)` | `[TA Allocation]` or `[ASE Policy]` | Warm ochre (`#8A5A00`) email top rule; Husky purple (`#4B2E83`) / gold (`#85754D`) sans-serif web pages |
| **TA / ASE Employment Evaluation** | `ta-evaluation-workflow` | `<GPC_NAME>, Graduate Program Coordinator (UW Anthropology)` (configured via `Settings.GPC_NAME`) | `[TA Evaluation]` | Minimalist plain-prose email with warm-ochre (`#8A5A00`) top rule and inline link; UW Purple (`#4B2E83`) web forms |
| **Graduate Student Course Feedback** | `grad-progress-review-workflow` | `UW Anthropology: Grad Student Course Feedback` | `[Grad Student Course Feedback]` | Forest green (`#1E5631`) on instructor/student feedback views; Husky purple (`#4B2E83`) / gold (`#85754D`) on Roster and Advising To-Dos staff hubs |
| **Graduate Student Annual Review** | `grad-progress-review-workflow` | `UW Anthropology: Grad Student Annual Review` | `[Grad Student Annual Review]` | Deep navy (`#1B365D`) |
| **Graduate Student Progress Check-In** | `grad-progress-review-workflow` | `UW Anthropology: Grad Student Progress Check-In` | `[Grad Student MA Check-In]` or `[Grad Student Interim Check-In]` | Deep teal (`#14535B`) |

------------------------------------------------------------------------

## Roles Across All Three Workflows

| Role | Primary Responsibilities |
|----|----|
| **Graduate Program Coordinator (GPC)** (`bmarwick@uw.edu`) | Owns the three Apps Script projects, spreadsheets, Drive archive folders, and triggers. Runs TA allocation, guarded live-academic-year switching, mid-quarter check-ins, TA evaluation launches and deadlines (`ADMIN_EMAIL` trigger handoff supported), course feedback checks and releases, Annual Review decisions, Advising Meeting Notes, and Policy 3.7 alerts. |
| **Graduate Program Advisor** (`agp-advisor@uw.edu`) | Has full coordinator-level access in TA Allocation and `?view=gpa-todos` in Graduate Review; runs the Graduate Review Roster (including MyGrad advisor email auto-populate and batch instructor saves); receives copies of signed TA Job Description PDFs and completed TA Evaluation PDFs; acts as custodian of ASE personnel files. |
| **Alternate Reviewer** (default: Department Chair) | Steps in for the GPC in the Graduate Review System for the GPC's own advisees, co-advisees, and committee-chair students (checked against both live `Students` and snapshotted `Reviews` records). |
| **Faculty Instructors & Advisors** | Update Part II TA courses annually; complete start-of-quarter TA Job Descriptions; complete end-of-quarter TA evaluations (purple); submit quarterly Graduate Student Course Feedback (forest green); evaluate advisees in annual reviews and check-ins (navy and teal). |
| **Graduate Students & TAs** | Submit annual TA applications, respond to annual and quarterly TA offers, co-sign Job Descriptions, log weekly timesheets, submit mid-quarter check-ins, respond to TA evaluations, read released course feedback, and submit annual reports or MA check-ins. |

------------------------------------------------------------------------

## Shared Bookmarklets and Origin Approval

Both `grad-progress-review-workflow` and `ta-allocation-workflow` pull live UW data through two browser bookmarklets maintained in the root [readme.md](../readme.md):

- [**MyGrad Table Audit Bookmarklet**](../readme.md#mygrad-table-audit-bookmarklet): Sends student list data, milestones, MyGrad IDs, and course enrollments from MyGrad back to the app tab that opened MyGrad. The bridge waits until the MyGrad grid finishes rendering before announcing readiness so zero-student startup races do not occur. Grades never leave MyGrad for course feedback or TA eligibility pre-fill.
- [**Time Schedule Sections Bookmarklet**](../readme.md#time-schedule-sections-bookmarklet): Sends Time Schedule sections and CEC instructor appointment types back to Roster or Workbench.
- [**How to install a bookmarklet**](../readme.md#how-to-install-a-bookmarklet): One-time browser bookmark setup.

### First-Time Apps Script Origin Approval

The first time the MyGrad bookmarklet receives a request from an Apps Script web app, it displays that app's exact `https://...-script.googleusercontent.com` address and sends nothing until you click **OK**:

- Click **OK** only when you opened the MyGrad tab from a button inside Graduate Review's Roster page or TA Allocation's MyAnthGrad page.
- Each browser remembers approved origins per department app. If a deployment address ever changes, click **Cancel** on an unexpected prompt, or clear stored approvals in the MyGrad browser console with `localStorage.removeItem('uw-review-app-origin')`.
- If a bookmarklet cannot message the opener tab, both bookmarklets offer a CSV download fallback that you can upload directly on the Roster page or Workbench.

------------------------------------------------------------------------

## Shared Privacy, Security, and Infrastructure Baseline

All three systems share the same UW data protection architecture (each app's own `README.md` retains its legally specific `## Privacy Policy` or `## Privacy notice` section referenced by live email footers):

- **UW Google Workspace only:** All sheets, Docs, Drive PDFs, and emails stay inside University of Washington Google Workspace under the GPC's UW account.
- **Zero AI at runtime:** None of the three Apps Script apps calls an AI model or sends student data to external AI services.
- **FERPA confidentiality:** Graduate student evaluations, course feedback, reviews, advising logs, applications, and funding records are FERPA-protected education records classified *Confidential* by UW.
- **Access control and locking:** Web apps deploy with **Execute as: Me** and **Access: UW domain only**. Every page and server call verifies `Session.getActiveUser().getEmail()` against the authorized role or the named participant on that row, rejects empty or mismatched tokens without disclosing other users' emails, and wraps concurrent sheet mutations in `LockService.getScriptLock()`.
- **Shared reliability pattern:** All three systems use structured logging (`Logs`), append-only audit trails (`Audit_Log`), automatic 90-day log pruning, and (for TA Evaluations and Graduate Review) dead-letter queues (`Dead_Letter_Queue`) plus hourly alerting.

------------------------------------------------------------------------

## Shared Maintainer, Testing, and Deployment Guide

### Prerequisites

Install [Node.js](https://nodejs.org) and [clasp](https://developers.google.com/apps-script/guides/clasp) (`npm install -g @google/clasp`), sign in with `clasp login` under the owner's UW Google account, and enable the Apps Script API at <https://script.google.com/home/usersettings>.

### Running All Local Tests (46 Suites, 555 Tests)

Run all 37 TA Allocation suites and all 9 Graduate Review suites from the repository root before deploying:

``` bash
for f in ta-allocation-workflow/app/tests/*.test.js; do node "$f"; done
node grad-progress-review-workflow/app/tests/run.js
node --test "grad-progress-review-workflow/app/tests/*.test.js"
```

### Deploying Updates with `clasp`

Always update the existing canonical deployment ID in-place so the `/exec` URL never changes and links already sent in emails keep working (never push test files; `.claspignore` excludes `tests/**` in TA Allocation and Graduate Review):

| Workflow | Working Directory | Pushed Files | Live Version | Canonical Deployment ID (`-i`) | Command |
|----|----|----|----|----|----|
| **TA Allocation** | `ta-allocation-workflow/app` | 36 (`23 .gs`, `12 .html`, `appsscript.json`) | `@70` | `AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp` | `clasp push --force && clasp deploy -i AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp --description "Release note"` |
| **TA Evaluation** | `ta-evaluation-workflow` | 16 (`12 .gs`, `3 .html`, `appsscript.json`) | `@21` | `AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2` | `clasp push --force && clasp deploy -i AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2 --description "Release note"` |
| **Graduate Review** | `grad-progress-review-workflow/app` | 36 (`25 .gs`, `10 .html`, `appsscript.json`) | `@53` | `AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn` | `clasp push --force && clasp deploy -i AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn --description "Release note"` |

### Cross-App Parity Rules (Tested Automatically)

- **Combined 60-file V8 global scope:** All 23 TA Allocation `.gs`, 25 Graduate Review `.gs`, and 12 TA Evaluation `.gs` files must compile cleanly in combined Apps Script V8 global scope with zero symbol collisions (checked by `wave_ah.test.js` and `wave_ai.test.js`).
- **30-item `DUTY_LIST_`:** Identical between `ta-allocation-workflow/app/Config.gs` and `ta-evaluation-workflow/Config.gs` (checked by `critical_workflows.test.js`).
- **22-column `Students` schema:** Shared between `grad-progress-review-workflow/app/Config.gs` and `ta-allocation-workflow/app/LaunchService.gs` (checked by `wave_i.test.js`).
- **Shared academic advising schemas:** `GPA_Meeting_Notes` (16 columns), `GPA_Todo_Items` (11 columns), and `Academic_Progress_Actions` (22 columns) stay aligned between `grad-progress-review-workflow/app/Config.gs` and `ta-allocation-workflow/app/Config.gs` (checked by `wave_ah.test.js`).
- **TA Evaluation `Settings` deadline keys:** Quarter end dates and `STEP_DAYS_BEFORE_END.*` keys written by task `Q5` of `ta-allocation-workflow` match `ta-evaluation-workflow/Config.gs` (checked by `ta_eval_deadlines.test.js`).
- **Never commit student data:** Keep exported student CSVs and PDFs untracked in `.gitignore`.
