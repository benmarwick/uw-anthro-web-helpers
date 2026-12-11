---
editor_options:
  markdown:
    wrap: sentence
---

# Graduate Review System (UW Anthropology)

> **Part of the UW Anthropology Graduate Student Workflows suite.** See the [Master Graduate Student Workflows Guide](../README.md) for the [cross-app system map](../README.md#system-map-and-cross-app-data-flow), [Master Quick Links](../README.md#master-quick-links), [Visual and Email Identity Matrix](../README.md#visual-and-email-identity-matrix), [shared roles](../README.md#roles-across-all-three-workflows), [shared bookmarklets](../README.md#shared-bookmarklets-and-origin-approval), and [`clasp` deployment reference](../README.md#shared-maintainer-testing-and-deployment-guide).

A web app for three connected graduate advising and progress processes in the Department of Anthropology:

- the **annual review of graduate students** (Graduate School [Policy 3.7](https://grad.uw.edu/policies/3-7-academic-performance-and-progress/)), with quarterly check-ins for MA students and for students with concerns;
- **instructor feedback on graduate students in courses**, released to students each quarter and gathered into a yearly Course Feedback Record that feeds the annual review;
- **Advising Meeting Notes and to-dos** (`GPA_Meeting_Notes`, `GPA_Todo_Items`, and `Academic_Progress_Actions`), kept by the Graduate Program Advisor and Graduate Program Coordinator (GPC) natively in the Graduate Review spreadsheet and accessible through **Advising To-Dos** (`?view=gpa-todos`) so advising records remain separated from TA employment files.

**Email codes:** `CF-1` to `CF-11` for course feedback (`CF-1` is the instructor invitation), `AR-1` to `AR-14` for annual reviews and check-ins (`AR-1` is the student invitation; `AR-14` sends non-escalated interim check-in action items to the student). All texts live in [`app/CoreEmail.gs`](app/CoreEmail.gs).

## Quick Links

Shared UW links, shared roles, and companion system links (`ta-allocation-workflow` and `ta-evaluation-workflow`) live in [Master Quick Links](../README.md#master-quick-links). App-specific pages and files:

| What | Link | Who Can Open It |
|---|---|---|
| Roster | [Roster](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=roster) | Graduate Program Advisor, GPC |
| Release | [Release](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=release) | GPC, alternate |
| Annual Review | [Annual Review](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=program) | GPC, alternate |
| Advising To-Dos | [Advising To-Dos](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=gpa-todos) | Graduate Program Advisor, GPC |
| Students | [Students](https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec?view=student-profile) (searchable entry point to every student's record) | Graduate Program Advisor, GPC |
| Student course feedback view | [Your course feedback](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=student) | Each student, for their own |
| Advisor course feedback view | [Advisees' course feedback](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=advisor) | Each advisor, for their advisees |
| Subfield summary | [Subfield summary](https://script.google.com/a/macros/uw.edu/s/AKfycbz5Ux91ZrBe-V8gH3aCg6DZBIHYES4_CyhcJFtTvBGOXHAFA5tM0Iy_9kzPW-Twjwxn/exec?view=coordinator) | Subfield coordinators |
| Main spreadsheet (16 tabs) | [Main spreadsheet](https://docs.google.com/spreadsheets/d/1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q/edit) | Owner and shared editors |
| Confidential spreadsheet ("Only for the GPC") | [Confidential spreadsheet](https://docs.google.com/spreadsheets/d/1cHgReD-TfNRXBQzQw8RySnBp-KxxZYCJhd8awqIsz6Y/edit) | Owner only |
| Archive folder (review PDFs, CVs) | [Archive folder](https://drive.google.com/drive/folders/1OJjLmo2DU12-v1lh87-4X07LHvpGvfK6) | Owner only |
| Apps Script editor | [Script editor](https://script.google.com/d/1tENrIKuOq5vag5eiD6m273r1NBr83XkVYSsEimfiXzICtmn6qrPexeJl/edit) | Owner |
| Anonymous student feedback form | [Anonymous feedback form](https://forms.cloud.microsoft/r/33dZKZyZtW) (also on the [Advising page](https://anthropology.washington.edu/advising)) | UW students |

Instructor, student, and advisor form pages use personal links sent by email rather than fixed URLs.

## Status

The app is deployed and ready for use (single deployment URL that never changes). **Autumn 2026** is the first course feedback quarter (see [Course feedback calendar](#course-feedback-calendar) for default dates and `CF_Schedule` overrides); the first annual review runs in **Spring 2027**.

**Pre-launch checklist** (for a fresh install, see [Setting it up again](#setting-it-up-again)):

1. Install the [MyGrad Table Audit](../../readme.md#mygrad-table-audit-bookmarklet) and [Time Schedule Sections](../../readme.md#time-schedule-sections-bookmarklet) bookmarklets.
2. Owner approves app permissions once (including external service fetch for the department people page).
3. GPC loads `Students` via **Get MyGrad data** on the Roster page, runs **Preview Advisor Matches** -> **Apply Matched Advisor Emails** to auto-fill blank `Advisor_Emails` and `Chair_Email` cells from MyGrad, and checks `Subfield`.
4. Graduate Program Advisor reviews **Course feedback dates**, imports the quarter's roster, and saves missing instructor emails.
5. GPC runs **Graduate review -> Create Triggers** (launches MA check-ins automatically on opening day).
6. On opening day, the Graduate Program Advisor re-imports to drop withdrawals and clicks **Launch course feedback**.

## How to Use

### Who Does What

See [Roles Across All Three Workflows](../README.md#roles-across-all-three-workflows) for cross-app responsibilities. Within Graduate Review:

| Person | Where | What |
|---|---|---|
| Graduate Program Advisor | Roster, Advising To-Dos | Imports MyGrad registrations and Time Schedule sections each quarter, adds instructor emails, launches course feedback, re-sends pages, tracks Advising Meeting Notes and to-dos |
| GPC (or alternate) | Roster, Release, Annual Review, Advising To-Dos, **Graduate review** menu | Maintains `Students` and auto-populates blank advisor emails; checks and releases course feedback; builds and releases Course Feedback Records; launches annual review and MA check-ins; sets final ratings and releases letters; tracks Alerts and Advising Meeting Notes |
| Instructor | Personal page from `CF-1` email | Comments on each graduate student in their course |
| Student | Personal page from `AR-1` or `AR-10` email; [Your course feedback](#quick-links) | Writes annual report or check-in, reads course feedback, acknowledges the letter |
| Advisor | Personal page from `AR-3` email; [Advisees' course feedback](#quick-links) | Meets the student, evaluates, recommends a rating |
| Subfield coordinator | [Subfield summary](#quick-links) | Prepares the calibration meeting |

Spreadsheet menu items run as whoever clicks them (so the GPC runs email-sending menu items). Web app buttons run as the owner. Every page verifies the signed-in UW account.

### Each Quarter: Course Feedback

See [Course Feedback Calendar](#course-feedback-calendar) for default dates and overrides.

**Graduate Program Advisor, a few weeks before opening day:**

1. **Check `Students`:** On the Husky-styled (`#4B2E83` / `#85754D`) [Roster page](#quick-links) (which uses the shared compact header bar and links directly to [MyAnthGrad](../ta-allocation-workflow/README.md)), click **Get MyGrad data** to refresh statuses (`ON_LEAVE` or `LEFT`) and use **Auto-Populate Advisor Emails from MyGrad** (**Preview Advisor Matches** -> **Apply Matched Advisor Emails**) to fill blank `Advisor_Emails` and `Chair_Email` cells non-destructively from MyGrad advisor/chair records matched against `Instructors` and the department directory. Roster action buttons show cached freshness labels (`last updated N days ago`) so you can see when `Students`, registrations, and sections were last refreshed.
2. **Choose the quarter and year:** Under **Course feedback dates**, review the five dates or edit and click **Save dates** (`CF_Schedule`); click **Reset to calendar defaults** (with confirmation and Undo toast) to restore UW calendar defaults (calendar and UW holidays cover through Autumn 2031).
3. **Get MyGrad registrations:** Click **Get MyGrad registrations**, then click the **MyGrad Table Audit** bookmarklet in the MyGrad tab (`postMessage` is bound to the expected opener window, per-request nonce, and confirmation). Grades never leave MyGrad.
4. **Get Time Schedule sections:** Click **Get Time Schedule sections**, then click the **Time Schedule Sections** bookmarklet in the Time Schedule tab.
5. **Preview and Import:** Click **Preview** to inspect exclusion counts ([who is asked](#who-is-asked-about-whom)) and any `No Time Schedule match` rows, then click **Import** (creates unsent pages in a single batch rewrite). If a bookmarklet cannot message the app, switch to **Advanced** view and upload its CSV fallback under **Upload CSVs instead**.
6. **Add missing instructor emails:** Under "Instructors without an email", click **Suggest emails from the department directory** (reads the department people page), review suggestions, click **Save All Suggested Emails** to batch-save matched entries in one click (or look up remaining non-department instructors in the [UW Directory](https://directory.uw.edu/) and mark any graduate student instructor as `graduate student` with a blank email so they are never asked). Saved emails are reused in future quarters.
7. **Check before launch and preview `CF-1`:** Review the unified 5-column pre-launch table showing recipients, greetings, full course-title tooltips, and students (with direct Students profile links), and inspect or customize the `CF-1` invitation wording right in Routine (per-quarter custom subject/body persists in `PropertiesService`, survives calendar date resets, and supports Undo). To fix a wrong email already saved, edit `Instructor_Emails` in `Feedback_Requests` and `Email` in `Instructors`, then click **Refresh**.

**Graduate Program Advisor, on opening day:** Repeat steps 2 to 6 to drop withdrawals and instructor changes, then click **Launch course feedback** (enabled once every page has instructor emails and opening day has arrived).

**While pages are open:** Add an unlisted co-instructor via the **Add** box beside the page (sends `CF-1` immediately if already launched; blocks adding the GPC on courses with a recused advisee unless listed on the official Time Schedule); handle "Not my course" notices via **Re-send** (new page with the same due date, clearing tokens on `NOT_MY_COURSE`/`REISSUED` rows). Reminders (`CF-2`, `CF-3`) go out automatically. In **Advanced** mode, closed or submitted feedback pages can be reopened (`DRAFT`) with a required reason.

**Instructor:** Open the `CF-1` link while signed in to UW (shared participant header with deadline and **Switch account**), mark contact level per student, enter three ratings, one strength, one next step, and an optional follow-up flag, then sign and click **Submit Course Feedback**. Unsubmitted edits autosave **server-side** (dirty-only debounced, clearing any legacy browser storage keys on load), each completed student card shows a `Ready` badge with a **Next incomplete** jump link, submitted entries remain editable until the due date (excluding already-released comments), and reopening a used link renders a read-only receipt of the instructor's own submission.

**GPC, the week after pages close:**

1. Open [Release](#quick-links), read each comment against the four-item check, and click **Passes the check** or **Return to the instructor** (5 days to revise; the GPC never edits instructor text; cards update in place while preserving unsaved edits in other open cards). Post-release revisions (`REVISED_AFTER_RELEASE`) stay hidden from students until re-checked.
2. Click **Release this quarter's comments** (makes comments visible to students and advisors and emails students a content-free notice). In **Advanced** mode, released comments or yearly records can be un-released with a required reason (warning that sent emails cannot be recalled).
3. Under **Follow-up conversations**, log outcomes within 21 days of any flag (restricted strictly to the authorized reviewer via `canReviewStudent_()`; ticking "Raised as an interim check-in" creates an `INTERIM` review).

**GPC, spring week 2:** Run **Build Feedback Records** from **Advanced** mode on Release/Annual Review (or **Graduate review -> Build Feedback Records...**), add optional non-AI syntheses on Release (locked once released), and click **Release records**.

### Each Spring: The Annual Review

See [Annual Review Calendar](#annual-review-calendar) for timing.

1. **Before spring week 1 (GPC):** Refresh `Students` via **Get MyGrad data** on the Roster page, run **Auto-Populate Advisor Emails from MyGrad** if any blank advisor cells remain, verify `Subfield` and `Status`, and confirm `CYCLE_YEAR` in `app/Config.gs`.
2. **Spring week 1 (GPC):** Run **Launch Annual Cycle** from **Advanced** mode on Annual Review (or **Graduate review -> Launch Annual Cycle...**). Every active PhD student with an advisor receives `AR-1`; `ON_LEAVE` students get an `ON_LEAVE` row with no email; students without an advisor are skipped and logged.
3. **Student:** Submits the report via `AR-1` (prefilled with MyGrad data, last year's goals, and the Course Feedback Record; sticky 4-section jump bar with progress ticks; server autosave every minute; `%PDF-` magic-byte check and rate-limited CV upload that cleans up superseded CVs; "Only for the GPC" stays in the confidential spreadsheet and is written only after payload and cell-limit validation succeed; used link opens a read-only printable receipt). Submitting triggers `AR-3` to the advisor.
4. **Advisor:** Meets the student, completes the sectioned evaluation with inline rating definitions, and recommends a rating (any rating below Satisfactory requires benchmark, deadline, support, and consequence per Policy 3.7.2). Co-advisors share one draft; when one co-advisor submits, the other receives a confirmation notice and sees a read-only receipt on the used link.
5. **Subfield coordinators (weeks 7 and 8):** Use [Subfield summary](#quick-links) to prepare calibration (recommended ratings are exposed only for `PROGRAM_PENDING`+ stages with recusal filtering).
6. **GPC (after calibration):** Open [Annual Review](#quick-links), review flags and course feedback (lazy-loaded on card expand; `Confidential` spreadsheet opens only when `Has_GPC_Note` is true and logs `CONFIDENTIAL_READ`), set the final rating and any status action (strictly enforced on `PROGRAM_PENDING`), edit the letter, tick the five narrative checks, and click **Release the letter** (or **Return to the advisor** for 5-day revision; acting on one card preserves unsaved edits in other cards). Recusal fails closed when a `Students` row is missing and checks both live `Students` rows and snapshotted `Reviews` advisor/chair columns so mid-year edits cannot bypass recusal. For escalated rows, use **Extend**, **Skip the stage**, or **Exempt**; in **Advanced** mode, reopen `EXEMPT` or `STUDENT_ACK_PENDING` reviews with a required reason (`COMPLETED` archived PDFs stay immutable), and run **Launch Annual Cycle**, **Launch MA Check-ins**, **Run Daily Tasks**, or inspect/retry the **Dead-Letter Queue** (`Payload_JSON` redacted). Log Graduate School Alert submission dates in the **Alert tracker** (merged into Annual Review load; due 10th business day of the Alert quarter).
7. **Student (after letter):** Reads the rating-neutral acknowledgement intro, evaluation, and letter (optionally adding a written response or meeting request, or printing via the in-page **Print / Save PDF** button). The private signed PDF is built (scrubbing the scratch Doc) and shared with student, advisors, committee chair, and GPC.

**Check-ins:** A *Satisfactory with concerns* or *Unsatisfactory* rating creates an `INTERIM` review ([details](#interim-and-ma-check-ins)); non-escalated interim check-ins email `AR-14` with action items to the student. MA students receive a quarterly check-in at the end of every enrolled quarter (auto-launched on course feedback opening day, or manually via **Advanced** mode on Annual Review or **Launch MA Check-ins...**).

### Advising Meeting Notes and Advising To-Dos

Open the native [Advising To-Dos](#quick-links) page (`?view=gpa-todos`, served by `app/AdvisingService.gs` and `app/GpaTodosPage.html`) to review active advising to-dos across students (press `/` to search, mark done with smooth fade and Undo toast, print via **Print / Save PDF**), record routine or follow-up Advising Meeting Notes directly through the **+ Quick Add Meeting Note** drawer, filter by status (layout-only state remembered in `sessionStorage`, excluding search text), and perform protected Edit, Hide/Restore, **Restore this version** from revision history, Soft-Delete, or Advanced-only **Show deleted notes** recovery (GPC or original author, ≥ 5-char reason).

### What Runs by Itself

Daily trigger at 7 a.m. Pacific:

- sends review reminders every 5 days (max 2), then marks `ESCALATED` and alerts the reviewer (pauses annual-review reminders between spring finals and autumn);
- sends `CF-2` and `CF-3` on reminder dates and closes pages after the due date;
- emails follow-up notices (`CF-7` next day, `CF-8` on day 14 if still open);
- launches MA check-ins on course feedback opening day;
- reminds the GPC 5 business days before Alert deadlines and opens calibration notices;
- prunes `Logs` older than 90 days.

Missed daily tasks catch up on the next run without duplicating. Two hourly triggers retry `Dead_Letter_Queue` items and check alert thresholds (emailing `ALERT_EMAIL`), and an optional 5-minute M–F (7 AM–7 PM Pacific) trigger pre-warms the Roster cache (**Install Business-Hours Cache Pre-Warmer**). Menu items **Run Daily Tasks Now**, **Process Dead Letter Queue Now**, and **Compute Metrics** run tasks on demand (and daily tasks / DLQ retry are also available in **Advanced** mode on Annual Review).

### Changing the Text

| Text | File |
|---|---|
| Every email | [`app/CoreEmail.gs`](app/CoreEmail.gs) |
| Instructor page | [`app/FeedbackForm.html`](app/FeedbackForm.html): `scopeBox()` and `studentBlock()` |
| Annual report, advisor evaluation, check-ins, acknowledgement | [`app/Index.html`](app/Index.html): `reviewMeta()`, `scopeBox()`, `STUDENT_ANNUAL`, `STUDENT_MA`, `ADVISOR_ANNUAL`, `ADVISOR_CHECKIN`, `ACK` |
| Rating levels and review ratings | [`app/Config.gs`](app/Config.gs): `CF_LEVELS_`, `REVIEW_RATINGS_` |
| GPC checklists | [`app/ReviewRelease.html`](app/ReviewRelease.html), [`app/Program.html`](app/Program.html) (`CHECKS`) |
| Roster, Advising To-Dos, and student course feedback pages | [`app/RosterPage.html`](app/RosterPage.html), [`app/GpaTodosPage.html`](app/GpaTodosPage.html), [`app/Home.html`](app/Home.html) |

## How It Works

Graduate School Policy 3.7 sets the annual frequency; the department method is documented below.

### Course Feedback

At the end of each quarter, each instructor receives **one email with one link** listing all Anthropology graduate students in their course(s). Marking "not enough contact" takes ~30 seconds; commenting takes 3 to 4 minutes.

**Design rules:**

1. One link per instructor per quarter; multi-section and joint-listed offerings merge into one page.
2. "Not enough contact" is a one-click answer.
3. Two short prompted fields (strength and next step, 500 characters each); no grade, overall score, or open box.
4. Course work only: no grades, TA/RA work (that belongs in [TA Evaluations](../ta-evaluation-workflow/README.md)), personality, health, or personal circumstances.
5. Attributed and visible to the student.
6. Single comments are never averaged, ranked, or used alone for a decision.
7. Concerns do not wait: instructors can flag a follow-up for the current quarter.
8. Fellow students (graduate student instructors of record and quiz-section TAs) are never asked (Policy 3.7.2).
9. Comments release 1 to 2 weeks after the page closes while the course is recent.

#### Who Is Asked About Whom

The roster joins MyGrad registrations to Time Schedule sections (quarter, curriculum, course number, section). Excluded registrations are listed with reasons:

| Case | Rule |
|---|---|
| Courses in `ANTH`, `ARCHY`, `BIO A` | Included (`CF_CURRICULA_PHASE1`; `CF_ALL_DEPARTMENTS` includes all departments) |
| Registered under another department's side of a joint listing (e.g., `LING 203 A`) | Excluded while phase-1 curricula apply |
| Graduate student instructor or quiz-section TA | Excluded (CEC appointment verified by the Graduate Program Advisor; quiz sections match to lecture) |
| Individual / research credits (`600`, `601`, `700`, `800`, `801`) | Excluded (covered in advisor annual review) |
| Student not in `Students`, on leave, left, or withdrew (`W` grade) | Excluded |
| Instructor is the student's advisor | Asked, with one-click "Covered in my annual review" |
| Co-taught course | One shared page with 30-minute editing lock; any co-instructor can submit |
| GPC teaches the course | Asked normally; recusal applies only when checking/releasing the GPC's own advisees |

#### The Instructor Page, Follow-Up Flags, GPC Check, and Course Feedback Record

- **Instructor page:** Shows name, program, subfield, year in program, candidacy status, course, quarter, contact choice, three stage-relative ratings (*Below expectations at this stage*, *Approaching*, *Meeting*, *Beyond*, *Not observed*) for written work, discussion/presentation, and literature/theory/methods, one strength, one next step, optional follow-up flag, and signature. The Graduate Program Advisor and GPC can view pages read-only.
- **Follow-up flags:** Content-free email goes to GPC (or alternate) and advisor next day (`CF-7`), reminder at day 14 (`CF-8`), conversation expected within 21 days; outcome ("Discussed", "Support arranged", or "Raised as an interim check-in") becomes visible to the student once recorded.
- **GPC check and release:** Checks each comment against four criteria (person-focused, outside course work, unclear, or hedged/faint praise). Unrevised returned comments release **to the student only** with a GPC note and stay out of advisor, calibration, and PDF views until resolved.
- **Course Feedback Record (Spring week 2):** Compiles spring, autumn, and winter feedback into coverage line, unaveraged ratings grid, verbatim attributed comments, combined next-steps list, follow-up outcomes, and optional 2 to 4 sentence non-AI GPC synthesis. Records with fewer than two comments note that the record is too thin to show patterns.

| Who | What they see of course feedback |
|---|---|
| Student | Quarterly comments at release; yearly record in app and UW-shared PDF |
| Advisor(s) | Quarterly comments at release; yearly record in advisor annual review stage |
| Committee chair | Record appended to annual review PDF |
| Subfield coordinators & calibration | Coverage line, ratings grid, follow-up flags (no free text unless GPC opens it) |
| GPC (alternate for recused students) | Everything, through the web app |
| Instructors | Only what they wrote, until page closes |
| Fellow students | Nothing |

#### Course Feedback Calendar

By default, pages open Monday of finals week and close on a Friday at least 10 days after the grade deadline (Tuesday 5 p.m. after finals). Reminders go out Wednesday after grades are due and ~3 days before closing (no escalation; missing entries read "no feedback received"). Comments release 1 to 2 weeks after closing. Summer is off unless enabled in `CF_QUARTERS_ON`.

Edit any quarter's five dates under **Course feedback dates** on the Roster page (persisted in `CF_Schedule`, updating launch checks, reminders, and open pages) or click **Reset to calendar defaults**:

| Quarter | Page opens (default) | Reminders (default) | Due (default) | Released (default) |
|---|---|---|---|---|
| Autumn 2026 | Mon 14 Dec | 23 Dec and 5 Jan 2027 | Fri 8 Jan 2027 | Fri 15 Jan 2027 |
| Winter 2027 | Mon 15 Mar | 24 and 30 Mar | Fri 2 Apr | Fri 9 Apr (with yearly records) |
| Spring 2027 | Mon 7 Jun | 16 and 22 Jun | Fri 25 Jun | Fri 9 Jul |

### Annual Review

Each spring, PhD students move through five steps: (1) student self-report, (2) student-advisor meeting and advisor evaluation with three-level rating, (3) subfield calibration and GPC final rating, (4) formal letter in the app, and (5) student acknowledgement and signed PDF distribution.

**Core principles:** The student reports first; **a person decides, the system documents** (ratings never auto-trigger Alerts); nothing is hidden from the student; GPC recusal routes advisees and committee-chair students to the alternate reviewer; developmental fields (career check-in, mentoring map, skills self-assessment) stay separate from evaluation ratings.

#### Interim and MA Check-Ins

A *Satisfactory with concerns* or *Unsatisfactory* rating creates an `INTERIM` review (due in 3 months and quarterly until resolved if a milestone is missed or UW grade average is below 3.0 per Policy 3.7.2; otherwise 3 or 6 months). **MA (Archaeological Heritage)** students complete a short quarterly check-in instead of an annual review; only check-ins raising a concern route to the GPC.

#### Ratings, Flags, Letter, and Confidential Channel

| Rating | Meaning | Automatic action | Human decision |
|---|---|---|---|
| Satisfactory | Meeting expectations | None | None |
| Satisfactory with concerns | On track overall, specific issues | Benchmark fields required; interim check-in created | GPC may record an internal Academic Notification |
| Unsatisfactory | Not meeting expectations | Benchmark fields required; interim check-in created; GPC alerted | GPC and faculty decide whether to recommend a Policy 3.7 Academic Alert |

- **Flags (advisory only):** Year 8+ PhD / Year 5+ MA (Graduate School time limit), overdue milestone, no committee chair, UW grade average below 3.0, third consecutive *with concerns*, no advisor meeting this year. Expected time-to-degree flag stays off (`EXPECTED_TTD_YEARS: null`) until faculty set one.
- **Letter contents:** Accomplishments, upcoming milestones, advice and goals, milestone determinations and action items, concern benchmarks/deadlines/support/consequences (Policy 3.7.2), and rights/resources ([Ombud](https://www.washington.edu/ombud/), [Policy 3.8](https://grad.uw.edu/policies/3-8-academic-grievance-procedure/), [Graduate Student Affairs](https://grad.uw.edu/graduate-student-affairs/), [Counseling Center](https://www.washington.edu/counseling/), [DRS](https://depts.washington.edu/uwdrs/), [Husky HelpLine](https://wellbeing.uw.edu/unit/husky-helpline/), GSR). Separate Alert letter due 10th business day of Alert quarter.
- **Confidential channel:** Students can use the [anonymous feedback form](https://forms.cloud.microsoft/r/33dZKZyZtW), the "Only for the GPC" box (separate spreadsheet, never shown to advisors or PDFs), or the [Office of the Ombud](https://www.washington.edu/ombud/).

#### Annual Review Calendar

Spring (`CYCLE_YEAR` in `app/Config.gs`): launch week 1; Course Feedback Record end of week 2; student report end of week 4; advisor evaluation end of week 6; calibration weeks 7 and 8; letters week 9; acknowledgement 14 days after release.

### Why It Is Designed This Way

The design follows Graduate School Policy 3.7, the [Provost and Graduate School PhD Taskforce report](https://facstaff.grad.uw.edu/ph-d-taskforce/taskforce-report/) (2026), practice in other programs, and research on feedback, assessment, and doctoral persistence. Most of that research comes from other settings, and few specific features have been tested directly (see the final bullet).

- **Graduate School policy.** [Policy 3.7](https://grad.uw.edu/policies/3-7-academic-performance-and-progress/) requires annual reviews, documented expectations, performance benchmarks and timetables for concerns, quarterly review for students missing milestones or in short programs, and excludes fellow students. The Taskforce report calls for written milestone determinations, action items, compacts, career check-ins, time-to-degree expectations, and program metrics.
- **Other programs.** Several UW departments (Philosophy, History, German Studies, Architecture) and anthropology programs elsewhere collect quarterly instructor feedback, usually shared verbatim and attributed; none combined one page per instructor, one-click "not enough contact", stage-relative ratings with one strength and next step, a yearly record with synthesis, and in-quarter follow-up flags.
- **Comments about the work, with a next step.** Feedback improves performance on average, though over a third of interventions worsened performance when focusing on the self rather than the task ([Kluger & DeNisi 1996](https://doi.org/10.1037/0033-2909.119.2.254)). Information-rich feedback showed larger effects than rewards or punishment (d = 0.99 vs. 0.24; [Wisniewski, Zierer & Hattie 2020](https://doi.org/10.3389/fpsyg.2019.03087)). Positive feedback raised intrinsic motivation ([Deci, Koestner & Ryan 1999](https://doi.org/10.1037/0033-2909.125.6.627)), whereas sandwiching criticism in praise did not improve performance ([Parkes et al. 2013](https://doi.org/10.1007/s10459-012-9377-9)).
- **No grades beside the comments.** Detailed comments helped most without grades alongside them ([Lipnevich & Smith 2009](https://doi.org/10.1037/a0017841); [Kuepper-Tetzel & Gardner 2021](https://doi.org/10.1177/1475725721999958)).
- **The GPC reads every comment.** Evaluative language often varies by gender and race, especially person-focused wording and doubt raisers ([Madera et al. 2019](https://doi.org/10.1007/s10869-018-9541-1); [Ross et al. 2017](https://doi.org/10.1371/journal.pone.0181659); [Rojek et al. 2019](https://doi.org/10.1007/s11606-019-04889-9)). Implicit-bias interventions rarely changed behavior ([Forscher et al. 2019](https://doi.org/10.1037/pspa0000160)), so the four-question check is procedural.
- **Stage-relative ratings & programmatic assessment.** Anchors tied to developing independence improved assessor agreement ([Crossley et al. 2011](https://doi.org/10.1111/j.1365-2923.2010.03913.x)). Single ratings are noisy ([van der Vleuten et al. 2012](https://doi.org/10.3109/0142159x.2012.652239)) and small gaps can compound ([Teherani et al. 2018](https://doi.org/10.1097/ACM.0000000000002323)), so comments are pooled and never averaged or ranked.
- **Written expectations, self-report, separation of development, follow-ups, calibration, and wellbeing.** Supported by [Ehrenberg et al. 2007](https://doi.org/10.3102/0162373707301707), [Main 2014](https://doi.org/10.1353/rhe.2014.0019), [Harkin et al. 2016](https://doi.org/10.1037/bul0000025), [Davis et al. 2006](https://doi.org/10.1001/jama.296.9.1094), [Jawahar & Williams 1997](https://doi.org/10.1111/j.1744-6570.1997.tb01487.x), [Boswell & Boudreau 2002](https://doi.org/10.1023/A:1012872907525), [Vanderford et al. 2018](https://doi.org/10.12688/f1000research.15610.1), [Manathunga 2005](https://doi.org/10.1080/1356251042000337963), [Lepp et al. 2016](https://doi.org/10.1177/2158244016659116), [Bettinger & Baker 2014](https://doi.org/10.3102/0162373713500523), [Oreopoulos & Petronijevic 2019](https://doi.org/10.3386/w26059), [Roch et al. 2012](https://doi.org/10.1111/j.2044-8325.2011.02045.x), [Cook et al. 2009](https://doi.org/10.1007/s11606-008-0842-3), [O'Connell et al. 2016](https://doi.org/10.1080/02602938.2015.1008398), [Satinsky et al. 2021](https://doi.org/10.1038/s41598-021-93687-7), [Hazell et al. 2020](https://doi.org/10.1186/s13643-020-01443-1), [Levecque et al. 2017](https://doi.org/10.1016/j.respol.2017.02.008), and [Mackie & Bates 2019](https://doi.org/10.1080/07294360.2018.1556620).
- **Where the evidence is thin.** None of these specific doctoral-program features has been experimentally validated together; the design is informed by this evidence, not proven by it.

## Explore the Interactive Demo (No Login Required)

Instead of static screenshots, explore live interactive versions of every Graduate Review page built directly from the real `.html` templates with 100% synthetic data (`@demo.example.edu` personas, zero real student records, no UW login required):

- **[Full Interactive Demo Tour](https://benmarwick.github.io/uw-anthro-web-helpers/)** *(auto-synced on every push to `main`)*
- **Staff Hubs:** [Roster](https://benmarwick.github.io/uw-anthro-web-helpers/roster.html) · [Course Feedback Release](https://benmarwick.github.io/uw-anthro-web-helpers/release.html) · [Annual Review Program](https://benmarwick.github.io/uw-anthro-web-helpers/annual-review-program.html) · [Advising To-Dos](https://benmarwick.github.io/uw-anthro-web-helpers/gpa-todos.html)
- **Faculty & Student Views:** [Instructor Course Feedback Form](https://benmarwick.github.io/uw-anthro-web-helpers/course-feedback-form.html) · [Faculty Hub & Advisees](https://benmarwick.github.io/uw-anthro-web-helpers/faculty-hub.html) · [Student Annual Review](https://benmarwick.github.io/uw-anthro-web-helpers/annual-review-student.html) · [Student Course Feedback](https://benmarwick.github.io/uw-anthro-web-helpers/student-course-feedback.html)

See the [Visual and Email Identity Matrix](../README.md#visual-and-email-identity-matrix) for the color coding separating these pages from TA workflows.

## For Maintainers

See the [Shared Maintainer, Testing, and Deployment Guide](../README.md#shared-maintainer-testing-and-deployment-guide) for `clasp` deployment commands, deployment IDs, shared infrastructure, and cross-app parity with [`ta-allocation-workflow`](../ta-allocation-workflow/README.md) and [`ta-evaluation-workflow`](../ta-evaluation-workflow/README.md). `.claspignore` excludes `tests/`. If a change adds an OAuth scope in `appsscript.json`, the owner must run any function once in the [script editor](#quick-links) to approve it.

### Files and Tests

| Path | What It Is |
|---|---|
| [`app/`](app) | Apps Script project (**36 pushed files**: `25 .gs` including `Core*.gs` pure logic and `AdvisingService.gs`, `10 .html` including 7 views and 3 shared partials, plus `appsscript.json` with `Sheets` v4 enabled) |
| [`app/tests/`](app/tests) | **246 Node tests across 20 suites**: `run.js` (31 pure-rule tests) plus 19 `*.test.js` suites (215 tests covering `fix-a` through `fix-f`, `audit-fixes`, `cf-audit-and-schedule`, `cf-editable-email`, and `wave-ap` through `wave-ax`) |
| [`app/tests/screenshots/build.js`](app/tests/screenshots/build.js) | Generates sample HTML pages for screenshots |

Run all 20 Graduate Review test suites from repo root (see [Running All Local Tests](../README.md#shared-maintainer-testing-and-deployment-guide) for the full 83-suite command):

```bash
node grad-students/grad-progress-review-workflow/app/tests/run.js
node --test "grad-students/grad-progress-review-workflow/app/tests/*.test.js"
```

### Architecture, Performance, States, and Email Privacy Rules

- **Pages (7 views + 3 shared partials):** `Index.html` (annual review, check-ins, advisor stage, acknowledgement, used-link receipts), `Home.html` (student/advisor course feedback views with next-quarter expected dates, subfield summary), `FeedbackForm.html` (instructor course feedback with dirty-only server autosave and used-link receipts), `RosterPage.html` (Husky-styled Roster, advisor auto-populate, unified pre-launch table, Routine `CF-1` custom wording, inline `#uw-bootstrap`), `ReviewRelease.html` (Release with lazy follow-ups/records tabs and Advanced un-release), `Program.html` (Annual Review with merged Alert tracker, lazy course feedback, Advanced reopen/ops/DLQ), `GpaTodosPage.html` (Advising To-Dos, lazy hidden/history accordions, quick-add composer), plus `Common.html`, `Message.html`, and `Styles.html`.
- **Performance & Security:** Uses Sheets API v4 `batchGet` with column pruning (`Students!A:T`, `Reviews!A:N`), `DATA_VERSION`-keyed write-through gzipped `CacheService` snapshots, `?timing=1` staff timing readouts, local admin/advisor configuration (`ADMIN_EMAIL`, `ADDITIONAL_ADMIN_EMAILS`, optional `ADVISOR_NAME` decoupled from external TA Allocation settings), fail-closed recusal checks, universal `sanitizeSheetCell_()` formula-injection neutralization, `XFrameOptionsMode.DEFAULT`, `\u2028`/`\u2029` escaping in embedded JSON, and `LockService` across all mutating endpoints and triggers.
- **Course feedback states:** `Feedback_Requests.Status` (`NOT_STARTED -> SENT -> DRAFT -> SUBMITTED -> CLOSED`; `NOT_MY_COURSE`, `REISSUED`); `Course_Feedback.Status` (`NO_CONTACT`, `SUBMITTED -> CHECKED -> RELEASED`, `RETURNED -> REVISED`, `STUDENT_ONLY -> RELEASED/RESOLVED`, `REVISED_AFTER_RELEASE`); `Followups` (`OPEN -> CONTACTED -> CLOSED`).
- **Annual review states:** `ANNUAL`: `NOT_STARTED -> STUDENT_PENDING -> ADVISOR_PENDING -> PROGRAM_PENDING -> STUDENT_ACK_PENDING -> PDF_GENERATING -> COMPLETED`. PhD `INTERIM`: `ADVISOR_PENDING -> COMPLETED` (or `PROGRAM_PENDING`). MA `INTERIM`: `STUDENT_PENDING -> ADVISOR_PENDING -> COMPLETED` (or `PROGRAM_PENDING`). Pending stages move to `ESCALATED` after due date and 2 reminders.
- **Email privacy rules:** Course feedback emails never name a student or include comments, ratings, or flags. Annual review and check-in emails never put student names in subjects and never include ratings, comments, flags, or concern status.

### Setting It Up Again

1. Under the new owner's UW Google account, create the **main spreadsheet** (with bound Apps Script project), an unshared **confidential spreadsheet**, and an **archive Drive folder**. Put the script ID in `app/.clasp.json`.
2. Configure [`app/Config.gs`](app/Config.gs): `SPREADSHEET_ID`, `CONFIDENTIAL_SPREADSHEET_ID`, `ARCHIVE_FOLDER_ID`, `APP_URL`, `ADMIN_EMAIL`, `GPC_EMAIL`, `GPC_NAME`, `ALTERNATE_EMAIL`, `ALERT_EMAIL`, `SUBFIELD_COORDINATORS`, `SURVEY_URL`, `DEPARTMENT_DIRECTORY_URL`, `CYCLE_YEAR`, and `CF_QUARTERS_ON`. (Repository is public; IDs alone grant no access.)
3. Push and deploy using the canonical `clasp` steps in [Shared Maintainer, Testing, and Deployment Guide](../README.md#shared-maintainer-testing-and-deployment-guide), paste the `/exec` URL into `APP_URL`, push again, and open the URL once as owner to approve permissions.
4. Reload the spreadsheet and run **Graduate review -> Initialize** (creates all **16 main tabs** safely: 13 data tabs including `GPA_Meeting_Notes`, `GPA_Todo_Items`, and `Academic_Progress_Actions`, plus `Logs`, `Audit_Log`, and `Dead_Letter_Queue`, alongside the separate `Confidential` spreadsheet).
5. Install the bookmarklets ([Shared Bookmarklets and Origin Approval](../README.md#shared-bookmarklets-and-origin-approval)), run **Get MyGrad data** on the Roster page, run **Auto-Populate Advisor Emails from MyGrad** to fill blank advisor/chair emails, and verify manual `Students` columns (`Subfield`, `GSR_Email`, `Alternate_Reviewer`, `Status`).
6. Once real data are loaded (no test rows), run **Graduate review -> Create Triggers** as owner. For sample testing, always use a separate copy of the project and spreadsheets with your own email addresses.

## Privacy Notice

*Last reviewed: December 10, 2026. This notice covers the Anthropology Graduate Review System (annual review of graduate students, instructor course feedback, and Advising Meeting Notes and to-dos). See [Shared Privacy, Security, UX, and Performance Baseline](../README.md#shared-privacy-security-ux-and-performance-baseline) for UW Workspace controls.*

**What the system keeps:**

- *For each graduate student:* annual review reports and check-ins, advisor evaluations, program ratings, letters, status actions, acknowledgements, written responses, uploaded CVs, attributed instructor course feedback, and Advising Meeting Notes and to-dos (`GPA_Meeting_Notes`, `GPA_Todo_Items`, and `Academic_Progress_Actions`, separated from TA Allocation Academic Student Employee (ASE) employment records).
- *From MyGrad:* UW email, name, program, entry quarter, UW grade average, leave dates, committee flags, UW degrees, candidacy date, ANTH 800 credits, and the year's courses with grades (used only to pre-fill the student's own annual report; course feedback collects no grades).
- *For each instructor:* name, UW email, and CEC appointment type (faculty vs. graduate student).
- *Logs:* `Audit_Log` and `Logs` entries for imports, launches, submissions, releases, advising edits, and sent emails.

**Why and legal basis:** To conduct graduate progress reviews, course feedback, and academic advising under Graduate School Policy 3.7. Records are FERPA education records classified *Confidential* by UW; every non-sole-possession note (including follow-up flags, returned comments, and Advising Meeting Notes) is open to the student on request ([UW Registrar FERPA](https://registrar.washington.edu/staff-faculty/ferpa/)). Course feedback covers course work only, not TA/RA work (covered in [TA Evaluations](../ta-evaluation-workflow/README.md)).

**Who sees what:**

- **Students** see their own reports, check-ins, advisor evaluations, final ratings, letters, and released course feedback (with follow-up outcomes). Internal GPC notes (follow-up notes, return reasons, calibration notes, rating-difference reasons) are not displayed in the app but remain available on FERPA request.
- **Advisors** see their advisees' reviews and released course feedback. **Committee chairs** receive the final review PDF.
- **Instructors** see only their own course page (shared among co-instructors), with minimal student metadata (program, subfield, year, candidacy). Unsubmitted instructor drafts in `FeedbackForm.html` autosave server-side inside UW Google Workspace (never in browser `localStorage`; any legacy browser draft keys are cleared automatically on load).
- **GPC (or alternate for recused students)** sees all comments, reviews, and advising logs. **Subfield coordinators** see calibration summaries without free text unless opened by the GPC.
- **"Only for the GPC"** self-report notes stay in the separate owner-only `Confidential` spreadsheet and never appear to advisors or in PDFs.
- **Fellow students** see nothing.

**Storage and cross-app access:** Records live in UW Google Workspace under the GPC's UW account; review PDFs are shared by link only with the student, advisors, committee chair, and reviewer. The Graduate Program Advisor (`agp-advisor@uw.edu`) runs Roster, manages Advising To-Dos, and can view instructor pages. The companion [TA Allocation System](../ta-allocation-workflow/README.md) (restricted to the GPC, Graduate Program Advisor, and authorized department staff) reads non-confidential `Students`, `Reviews`, `Course_Feedback`, and `Feedback_Records` tabs and reads/writes `GPA_Meeting_Notes`, `GPA_Todo_Items`, and `Academic_Progress_Actions` for Students profiles; it **never** opens or reads the `Confidential` spreadsheet.

**Your rights, email, retention, and no AI:** Under FERPA you may inspect records within 45 days ([WAC 478-140-022](https://app.leg.wa.gov/WAC/default.aspx?cite=478-140)) and request amendments ([WAC 478-140](https://app.leg.wa.gov/WAC/default.aspx?cite=478-140)). Emails never contain reviews, ratings, comments, or letters. System logs prune after 90 days; review records are retained until deleted by the department (likely UW Student Folders series, 6 years after degree or last activity). **No AI** runs anywhere in the system.

**Questions:** Contact the Graduate Program Coordinator or the Graduate Program Advisor (`agp-advisor@uw.edu`) in the Department of Anthropology.
