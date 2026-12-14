# Course Planner: Design Brief and Build Plan

Started on 12 December 2026. This file is the planner's design brief and build plan. The rules themselves, with their levels, are in [`RULEBOOK.md`](RULEBOOK.md). The research behind the design is Ben's Claude doc [Designing a joyful course planner: research review](https://claude.ai/artifact/PXBdNMZZAbSbveVftZvynJ), copied whole into [Research Review](#research-review) at the end of this file on 13 December 2026. Ben made the decisions in the brief on 12 and 13 December 2026; where the brief and the review differ, the brief records the later decision. Steps 1 and 2 are done and step 3 has one of its three pull requests merged. Ben answered step 4's questions on 13 December 2026, and step 4's page check and its second part (the plan) ran on the live project the same evening (step 4, "Results" and "Second part"). The grid, step 4's third part, was built that night and pushed at 21:19. Ben's first comments on it were built that night and pushed at 11:22 on 14 December 2026 (step 4, "Fourth part"); his rule for "No wither/Joint b/w" notes was pushed at 11:49 the same day ("Fifth part"). His next comments (a spinner, shorter card details and catalog pairs) were pushed at 12:27, and the catalog update that turns the pairs on ran at 12:45 ("Sixth part"). Step 6's first part, saving # TAs and # Readers from the planner, was pushed at 13:24 and tried on one live row (step 6, "Results of the push and the test save"). Its second part, saving moves to the planning sheets as they are made, was pushed at 14:42 and tried on ARCHY 450 A and its partner ARCHY 550 A (step 6, "Results of the push and the test move").

**Links** (UW sign-in required):

- Planner page, which runs the newest pushed code and opens only for people who can edit the script: <https://script.google.com/a/macros/uw.edu/s/AKfycbzJsAToVYwdXRDXThLgRHwBAdOKhmoe0WDd76H-Ne8/dev?page=planner&prefix=ARCHY>. Change `prefix=ARCHY` to `ANTH` or `BIOA` (BIO A), or add `&year=2026-27`, for another sheet or year. Add `&check=1` for the page check.
- Live forecast Apps Script project: <https://script.google.com/d/17bpseHvSyMrxPUXpaum4eUBS2DK6Z24e2bc7DIS-vPEK2Q3NqcdQTHvb/edit>
- Forecast spreadsheet: <https://docs.google.com/spreadsheets/d/1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0/edit>

## Design Brief

### Purpose

Ben is the department's only scheduler. ANTH, ARCHY and BIO A each plan their own courses on a two-year cycle, in three planning sheets. The planner replaces typing rows into those sheets with placing course cards on a week grid. Every move is checked at once against the rulebook. The planning sheets stay the record: the planner writes to them, so the curriculum forecast and the public page keep working unchanged.

### Principles

From the research review:

1.  **The plan is the picture.** Courses are cards on a week grid; there is no separate data-entry screen.
2.  **Show where a card can go before it lands.** While a card is held, the allowed start times light up and the rest dim. A dim slot says why in one line.
3.  **Feedback within a second, in plain words,** for example "ANTH 203 has 300 seats, so a two-day class must meet Tue/Thu."
4.  **Undo instead of "Are you sure?"** Every move can be undone, through the whole session, and saving is automatic.
5.  **Must-fix and think-about-it look different.** Must-fix is red and blocks only "Ready to submit"; a draft always saves. Think-about-it is amber and can be dismissed with a reason the planner remembers.
6.  **Suggest fixes.** Each problem offers one to three nearby fixes that change as little as possible, such as "Move to Tue/Thu 10:30".
7.  **Never require dragging** (WCAG 2.2 success criterion 2.5.7). Tap a card and then a slot, choose from a "Move to" menu of allowed times, or type a time such as "TTh 10:30".
8.  **Large targets, stable layout, nothing hidden.** No modal dialogs, flyout menus, hidden gestures or layout that rearranges itself. Every action is a labelled button.
9.  **Calm.** A quiet status line gives the count of problems. Nothing pops up unless asked.
10. **The work going well is the reward.** When every section is placed and no must-fix rule is broken, the status line turns green and says so.

### Screen

One screen per quarter: a week grid, a tray of courses waiting to be placed, and a rules panel. A year view shows all three quarters.

- **Cards** show course, title, instructor and seats, all in type of at least 16 px (Ben, 13 December 2026), coloured by course level, with a badge counting that card's problems.
- **Card details** open when the pointer rests on a card or a key moves the focus to it (Ben, 13 December 2026, after first using the grid; the brief had them open only on request): enrollment history, when the course was last offered and its usual cycle, prerequisites in both directions, Gen Ed and major options, and change-tracker notes.
- **Other sub-disciplines.** Each sub-discipline moves only its own cards. The other sub-disciplines' 200-level courses show as read-only outlines labelled by prefix. While a 200-level card is held, slots that would overlap one show a small marker (rule O1).
- **Joint and withered partners move together.** When a partner is on another sub-discipline's sheet, it moves too if the person may change both sheets (see "Who Can Change the Plan" below); otherwise L2 (must-fix) shows on both cards until the partner's editor moves it (Ben, 13 December 2026).
- **Two years back as a drafting guide.** The plan from two years earlier shows as faint ghost cards in their old slots. "Use this" copies one, editable before it lands; "Use all" copies them all in one step that can be undone. A switch shows last year's plan instead. Nothing is copied automatically. Across 2023-24 to 2027-28, 12 to 21% of each year's courses were planned two years earlier but not the year before (handoff, "Two-year cycle").

### Core Loop

1.  Pick up a card by dragging it or tapping it once.
2.  The allowed start times light up; the rest dim.
3.  Drop or tap a slot. The card snaps into place and the planning sheet saves.
4.  The status line updates within a second, for example "2 things to look at".
5.  Each problem reads as one sentence with one to three fix buttons.
6.  Undo is always on screen.

### AI

Both uses are in the first version. AI explains a rule result in plain words when asked, and turns a typed request such as "move ANTH 301 to mornings" into a preview to accept. The rule engine is deterministic and tested; AI never checks a rule or changes the plan by itself.

The planner sends no instructor names to the AI service. Instructors go out as "Instructor A", "Instructor B" and so on, and the planner puts the names back in the reply. Course numbers, titles, times, rooms, seats and rule results may be sent. The service is chosen at the start of step 9.

### What to Avoid

From user reviews of other scheduling tools: slowness, interfaces that need training, many clicks and tabs, small or hidden controls, errors that block saving, copying a whole term forward, edits that must happen elsewhere, manual refresh, and rigid permissions.

### Student-Clash Shading

An optional layer shades each hour by how many students would likely face a clash if the held card were placed there. A clash is counted from DawgPath co-enrollment: the students who took both courses in the same quarter, as Time Schedule Viz shows with DawgPath connected. DawgPath needs a NetID session, so a bookmarklet passes the data in (step 3). It is in the first version.

### Later

**"Try ideas" mode**, experiments on a copy of the plan that touch the sheet only when accepted, waits until after the first version. So does an AI summary of the year's changes for the chair or the Time Schedule Office (Ben, 13 December 2026).

### Look and Feel

Ben chose the staff apps' style on 13 December 2026 (step 4, question 1). The values below are the build's proposal for that style, to be checked in the step 4 trial. The planner takes the colours and header of the department's staff apps (MyAnthGrad, Workbench, TA evaluation and the Graduate Review staff pages) and the sizes in this brief. Apps Script projects cannot share files, so the values are copied into `PlannerPage.html`.

- **Colours**, as `grad-students/ta-allocation-workflow/app/LaunchPage.html` defines them: purple `#4B2E83`, dark purple `#331F5C`, gold `#85754D`, soft gold `#B7A57A`, tint `#F5F2F9`, page `#F8F8FA`, border `#DCD8E6`, text `#1F2933` and muted text `#5F6368`.
- **Header**: the staff apps' purple bar with a gold line under it (`.uw-page-hdr` in `grad-students/ta-allocation-workflow/app/WebApp.gs`, from line 1214). It shows the planner's name, the prefix and year, and the quarter buttons.
- **Problem colours**, used for nothing else: must-fix red `#991B1B`; think-about-it amber, text `#7C5200` on `#FFF8EB` with a `#E6D3A3` border; all-clear green `#1B5E38`. The staff apps use the same values.
- **Course levels** colour each card's left edge and light fill with the department's other theme colours, so that no level looks like a problem: 100 gold `#85754D`, 200 purple `#4B2E83`, 300 navy `#1B365D`, 400 teal `#14535B`, 500 grey `#5F6368`. The forecast's schedule page uses orange `#d95f02` for 200 and pink `#e7298a` for 400, which are too close to amber and red. The build checks these five with a colour-difference validator: 100-level gold sits near amber `#7C5200`, and purple, navy and teal are three dark neighbours, so some may change.
- **Type**: the system font, as in the staff apps. All four card fields and every button are at least 16 px (question 6). The staff apps' 13.5 px text and 12 px buttons are smaller than the brief allows.
- **Components**: labelled buttons and fixed panels. The staff apps' pop-up dialogs (course proposals) and rows of tabs (Workbench) are left out: principle 8 and "What to Avoid" rule them out. Hover tooltips were left out too, until Ben asked for card details on hover on 13 December 2026 (step 4, "Fourth part").

### Promises from the Review

The review's two feature tables promised five things that no build step covered. Ben placed them on 13 December 2026 (step 4, questions 4 and 8).

| Promise in the review | Where it goes |
|----|----|
| Joint and withered partners move together | Step 4 in the browser, step 6 in the sheets; see "Other sub-disciplines" above for a partner on another sheet |
| Everything in the planning sheet is editable in the planner: instructor, seats, TAs, readers, room request, and adding or removing a section | Step 6 |
| An hour-load meter: each hour's share of the weekly class hours (rule P3) on the edge of the grid | Step 7, beside student-clash shading |
| Forgiving typed times: "10:30", "10.30" and "1030" alike | Step 6, with typed times |
| An AI summary of the year's changes for the chair or the Time Schedule Office | After the first version ("Later") |

## Architecture

Ben chose on 12 December 2026 to build the engine and the planner in the forecast's Apps Script project (`curriculum-forcast-public-page/`), where the `Ref_GenEd` and `Ref_Options` tabs already are.

### Files

| File | Contents |
|----|----|
| `Rules.gs` | The rule engine: every rule inside one function, `planRules_`, with no Apps Script calls |
| `PlanModel.gs` | Builds the plan the planner page reads, from the planning sheets, `Ref_Options`, `Ref_GenEd` and the Settings tab (step 4) |
| `Planner.gs` | The functions the planner page calls: read the plan, write a move, dismiss a note, mark a year ready |
| `PlannerPage.html` | The planner page, served by `doGet` in `Code.gs` at `?page=planner`, as `?page=schedule` serves the schedule page now |
| `PlannerView.gs` | The grid's view (step 4): what the page draws and what a tap does, as pure functions inside one function, `planView_`, sent to the page like the engine |
| `PlannerCheck.html` | The step 4 page check, at `?page=planner&check=1` |
| `tests/run.js` | Tests for every rule, the plan model and the write-back |

`tests/run.js` already loads every `.gs` file into one Node sandbox and refuses a function defined twice, so `Rules.gs` is tested the same way as the current scripts.

### Where the Rules Run

In both places. The page runs the rules on every move, so feedback needs no round trip to the server. The server runs them for the Conflict Report and Data Check. It does not run them before a save: a plan may break the rules while it is a draft, so a result could not stop a save (step 6, "Second Part"). The brief of 12 December 2026 said the server would run them again before every save; step 6's second part was built without that on 14 December 2026, and Ben has not yet confirmed the change. One copy of the code serves both: every rule and helper is inside one function, `planRules_`, and `doGet` writes its source into the page (`Function.prototype.toString`, which the V8 runtime supports). Tables such as the allowed start times are therefore written inside `planRules_` instead of as top-level constants. `Rules.gs` uses no Apps Script service and nothing from another file. A test evaluates the source of `planRules_` in an empty context and checks that it gives the same results as on the server. Step 4 confirms that this way of sending the code works in a deployed page.

### The Plan the Engine Reads

One object for a year, built on the server and sent to the page: every section of every prefix in the three quarters, plus the years before and after for the sequence rules (S1 to S5) and the ghost cards. A section is plain JSON, so it can travel to the page: quarter, year, prefix, number, section letter, title, instructor, credits, TAs, readers, enrollment and limit, days, start and end times in minutes after midnight, room, linked courses, and its sheet and row. Until the planner exists, the Conflict Report and Data Check each build sections from the sheets they already read (the forAdmin tabs for the Admin year, and the planning sheets for every Dashboard year), so their output does not change; `PlanModel.gs` brings these together for the planner. Option and Gen Ed lists come from `Ref_Options` and `Ref_GenEd`. Columns are found through `PLAN_COLS_` in `Settings.gs`, the column map the readers-column work added.

### Rule Results

Each rule takes sections (and settings where it needs them) and returns results. A result is `{ key, level, rule, quarter, subject, message, detail, value, sections, fixes }`; `subject`, `detail` and `value` are the text the Conflict Report and Data Check have always shown, so their rows stay the same. The Data Check writes every result as a Check row whatever its level, so L2, a must-fix rule in the planner, stays a Check row there. `key` identifies the result across runs, so a dismissal can find it again: the rule number plus what the result is about, such as the sections for O2, the option and course for C1, the quarter and Gen Ed code for C2, or the hour for P3. `level` is `must` or `think`, `rule` the rulebook number (P1, O4 and so on), `message` one plain sentence, `sections` the cards it concerns (possibly none), and `fixes` up to three proposed moves, each a change the planner can preview and apply.

### Who Can Change the Plan

The forecast web app runs as its owner and is open to anyone with a UW NetID (`appsscript.json`: `executeAs` `USER_DEPLOYING`, `access` `DOMAIN`). Any visitor can call a public server function from the browser console. `requireDirectRun_` in `Settings.gs` therefore refuses every change made from a web page. The planner must change sheets from a web page, so its write functions need their own check.

Anyone with a UW account may view the planner; the deployment's UW-only access already limits it to them. Two kinds of people may change courses through it: the account the script runs as (Ben), on every planning sheet, and the people on the Settings tab's `[Planner editors]` list, each on the sheets listed for them (All, or a blank, means every sheet). Ben chose this on 13 December 2026. The planning sheets are shared by a link open to all of UW, so their sharing lists cannot say who should edit through the planner, and the planner does not read them. A visitor sees the sheets they may not change read-only. Every function that changes a sheet reads the signed-in email (`Session.getActiveUser().getEmail()`, as `requireDirectRun_` does) and refuses unless the list allows that email on that sheet. The check runs on the server for every call, whatever the page shows. Set up keeps the list, which its form does not show. The script runs as Ben, so every change made through the planner shows as Ben's in a sheet's version history; step 6 is proposed to record the editor's email with each change. Step 4, the first deployed planner page, confirms that the signed-in email reaches the script for a visitor other than the owner.

### Writing to the Planning Sheets

Each move is saved as it is made: the moved card's row and the rows of the partners that moved with it, on one or more planning sheets, in one save under `LockService`. Before writing any row, the planner checks that every row still has the course, days and times it last read. If someone has edited a row directly in the meantime, nothing is written; the card takes the row's days and times, and the planner says so. It does not overwrite.

### Dismissals and "Ready to Submit"

Both are kept on a **Planner notes** tab in the forecast spreadsheet, which Set up creates if it is missing.

- **A dismissed think-about-it note** is one row: rule, the sections it concerns, the reason, who and when. The note stays dismissed while those sections keep the days, times and rooms they had; a move that changes them brings it back. A note about no section (C1, C2, P3, S4, S5) stays dismissed until its plan year ends.
- **"Ready to submit"** works only when no must-fix rule is broken. It records the prefix, year, who and when, and the planner and forecast show the year as ready. Nothing is sent to anyone. A change after that keeps the record and shows "changed since marked ready", with who made the change.

## Build Plan

The steps follow the handoff's build order, with AI added as step 9. Step 1, the rulebook, is done. Step 2 is done: the readers migration ran on the live sheets before its switch-over, as planned. Step 3 has its first pull request merged.

### Step 2: Rule Engine

Done on 13 December 2026. PR #19 was pushed to the live project and the switch-over found the Conflict Report and Data Check rows unchanged; PR #20 went live the same day (handoff checklist).

Step 2 is two pull requests. The first moves the existing checks into `Rules.gs` without changing any output; the second applies the new definitions and adds the new rules.

**First pull request (no change in output):**

-   **Extract.** P1, P2, O1, O2 and P3 come out of `runScheduleChecks` in `Conflict Report Script.gs`, with their helpers. L1, L2, S2 and S3 come from `checkPartners_` and `checkRepeats_` in `DataCheck.gs`. Both files keep reading their sheets as before and pass sections to the engine.
-   **Prove it.** `tests/fixtures/rule-engine-golden.json` contains generated plans and the rows the old code made from them; the tests check that the new code makes the same rows in the same order. The live switch-over below repeats the comparison on real data.

**Switch-over on the live sheets**, after the readers migration: save the Conflict Report and Data Check output, push the first pull request's code, run both again and check that the rows are the same. The handoff's last counts (Conflict Report 11 Block Policy Violation, 164 Upper-Level Overlap and 6 200-Level Conflict rows; Data Check 7 to fix and 433 to check) date from before the migration.

**Second pull request:**

1.  **Check the option data.** O2 and C1 depend on the Core and Reqd columns of the live `Ref_Options` tab, which `Scraper.gs` fills by finding heading phrases on each option page; a course under no recognised heading counts as Aprvd. Read the tab and have Ben confirm each option's Core and Reqd lists before building on them. When the tab is empty or an option has no Core courses, the engine reports that instead of returning no results. Ben confirmed the lists on 13 December 2026. A list students choose from counts as Reqd: the ASc core list (20 courses), the IA core list (12) and MAGH's ANTH 215 or ANTH 302. Each option's only Core course is then BIO A 201. The default heading phrases in `Settings.gs` give these lists on the option pages as published on 13 December; the live Settings tab needs the same phrases.
2.  **New definitions.** Apply the rulebook's decided definitions where they differ from the current code. O2 counts only Core and Reqd courses of the same major option, in the planner and the Conflict Report alike, so the Conflict Report's 164 Upper-Level Overlap rows will fall. The pull request lists the rows that remain.
3.  **New rules:** O3 (100 seats or more), O4, O5, C1 and C2. The Conflict Report lists only O2's new definition; the other new rules are in the engine and its tests until the planner shows them (Ben, 13 December 2026). S1, S4 and S5 need offering history and prerequisites, so they are added in step 3.
4.  **Tests** for every rule: one passing and one failing plan each, and the edge cases in the rulebook (exempt rooms, sections that meet together, TBA instructors, split enrollments such as 30/15).

Done when the tests pass, the live output matches at the switch-over, and the diff shows no change to `Code.gs` or the HTML pages.

### Step 3: Course Facts Store

The first pull request below is merged (PR #22, 13 December 2026). The second (Time Schedule history) and third (DawgPath co-enrollment) are not started; Ben chose on 13 December 2026 to build step 4 first.

The data each card shows, and the data some rules need: enrollment history, offering history (last offered and usual cycle), prerequisites, Gen Ed, options and DawgPath co-enrollment. Gen Ed, options and prerequisites refresh monthly with the forecast's existing trigger. The recent Time Schedule quarters and DawgPath need a NetID session and refresh whenever Ben runs the bookmarklets, so the rules that use them are only as current as his last run; the planner shows the date of that run.

- **Enrollment and offering history** (for each course and quarter: lecture sections, students enrolled and limit, for at least eight years) comes from the UW Time Schedule pages, as Time Schedule Viz reads them. Older quarters' pages are public; the recent ones need a NetID (see below), so for those a bookmarklet passes the data to the Apps Script project, as `bookmarklet-time-schedule-sections.js` already does with `postMessage`.
- **Prerequisites** (for S1 and the card details) are parsed from the "Prerequisite:" text in the catalog descriptions that `Scraper.gs` saves in the Description column of `Ref_GenEd`.
- **Co-enrollment** for student-clash shading comes from DawgPath, passed in the same way.
- **New rules** that need this data: S1 (prerequisite offered before) takes the prerequisites from the store and the earlier quarters from the plan itself, as the rulebook says. S4 (rotation overdue) and S5 (not offered for three years) read offering history from the store.

**What was checked on 13 December 2026.** `parseCatalogPage_` from `Scraper.gs` was run on the public catalog pages for ANTH, ARCHY and BIO A. It found 310 courses, 80 of them with "Prerequisite:" text in the Description column. The live `Ref_GenEd` tab was not read; the monthly update fills it with the same code from the same pages. Time Schedule Viz's way of reading a prerequisite checks 24 of the 80 (19 below the 500 level). It skips a part of a prerequisite that names a level ("one 200-level ARCHY course", in 30 of the 80 texts), a course of another department ("LING 203", in 20) or another way in ("permission of instructor", in 14); some texts do more than one of these.

The Time Schedule department pages were fetched on the same day from Ben's computer without signing in. The AUT2018, AUT2019, SPR2021, WIN2025, SPR2025 and SUM2025 pages loaded (HTTP 200, 16 to 36 KB). AUT2025, WIN2026, SPR2026 and AUT2026 returned a Shibboleth sign-in page. The sections bookmarklet's `parseSections` read the AUT2019 ANTH page: 60 sections, 27 of them lecture sections, in 26 courses, each with enrolled and limit. Whether Google's servers (`UrlFetchApp`) get the same public pages was not checked.

**Three pull requests**, each stacked on the one before:

1.  **Rules and prerequisites.** `Rules.gs` gets the prerequisite reader and S1, S4 and S5, which read offering history in the shape below, and `Scraper.gs` saves each course's title. No NetID data is needed: the tests use the 80 catalog texts and generated histories, and check the prerequisite reader, S4 and S5 against Time Schedule Viz's own code.
2.  **Time Schedule history.** Apps Script reads the public quarters itself with `UrlFetchApp`, as `Scraper.gs` reads the catalog: from a menu, and then on the monthly trigger, one page at a time (eight years of Autumn, Winter and Spring for three prefixes is 72 pages). A bookmarklet cannot load a `.gs` file, so the Apps Script copy of the bookmarklet's `parseSections` is tested against the original on the same saved pages. Only the quarters behind the sign-in (from AUT2025 on, as of 13 December 2026) need the bookmarklet: a dialog opened from the forecast spreadsheet's menu opens a Time Schedule tab, waits for the bookmarklet, and saves what it sends to the store. The dialog runs inside the spreadsheet as the person who opened it, so `requireDirectRun_` lets anyone who can run the spreadsheet's menus (its editors) save, and refuses every call from the web app; nothing on the web app writes or returns the store. The bookmarklet's parser was checked on Autumn 2026 pages; saved public pages from older quarters become test fixtures. Ben then runs the menu and the dialog once on the live spreadsheet, and two checks follow: the counts for one quarter against the Time Schedule page, and, for a year that has both a planning tab and a Time Schedule, the two lists of courses against each other. A course the Time Schedule lists every year but the planning sheets never do would otherwise look overdue to S4.
3.  **DawgPath co-enrollment**, read the same way from DawgPath's course pages (`/api/v1/courses/details/`, field `concurrent_courses`, kept from 1%, as Time Schedule Viz reads it).

**The store**, two tabs in the forecast spreadsheet:

-   **Course history**: Quarter (such as `AUT2025`), Course ID, Lecture sections, Enrolled, Limit. One row for each course in each Autumn, Winter and Spring quarter in which it had a lecture section (a one-letter section ID, as Time Schedule Viz counts them). Summer is left out, as in Time Schedule Viz. No instructor names are kept: the card details in the brief do not show them.
-   **History reads**: Quarter, Prefix, Read on, Courses. One row for each quarter and prefix read, so the rules can tell a course that was not offered from a quarter that was never read.
-   A **Co-enrollment** tab follows in the third pull request. DawgPath data is for UW NetID holders only. The planner is open only to UW accounts, and Ben confirmed on 13 December 2026 that it may show DawgPath data to anyone who can open it.

**What counts as offered.** For a year whose planning tab for the course's prefix was read (Dashboard B4, B5 or B8), the plan: a row with one of our prefixes and a three-digit number (`330/3xx` does not count), its joint keys included, as C1 counts them. For an earlier year, the history: a course is offered in a quarter when its lecture sections had students enrolled, as in Time Schedule Viz. A quarter covered by neither is unknown.

**The rules**, with Time Schedule Viz's definitions where the rulebook sentence is shorter. All three are think-about-it.

-   **S1.** For each planned course, in every year with a planning tab, that has a catalog prerequisite: the prerequisite is split into parts at ";" and "and", and the courses within a part are alternatives. A part is checked only when every course in it has one of our prefixes and it names no other way in, by Time Schedule Viz's word list ("permission of instructor", "graduate standing" and others). Unlike Time Schedule Viz, S1 reads "one 200-level ARCHY course" (or "any 200 level ARCHY course") as an alternative met by any 200-level ARCHY course, and the same for ANTH; that brings the checked prerequisites from 24 to 48 of the 80. A part that offers another department's course ("either BIO A 201 or BIOL 180") is never flagged, since that department may offer it. 500-level courses are checked too. A part fails when none of its courses is offered in the three Autumn, Winter or Spring quarters before the course. When any of those quarters is unknown, S1 says "not checked" for that course.
-   **S4.** Time Schedule Viz's rotation calendar, with the plan's Spring quarter in place of its selected quarter: the eight academic years ending with the plan year, and the courses below the 500 level other than numbers ending in 99 and Honors courses (by their catalog titles). A course has a cycle when it was offered in at least three of those years and the gaps between them differ by at most one year; it is expected in the last year offered plus the longest gap. It is overdue when that year is the plan year or earlier and it is not in the plan year.
-   **S5.** Time Schedule Viz's "Not offered" flag, with the same Spring quarter and courses: a course of the rotation calendar that is in the catalog (a Course ID in `Ref_GenEd`), whose last Autumn, Winter or Spring offering was in Winter three years before that Spring or earlier, or that was not offered in the eight years. For the 2027-28 plan, that is Winter 2025 or earlier. A course can get both S4 and S5, as in Time Schedule Viz.
-   **Titles.** `Ref_GenEd` had no title column, so the first pull request adds a Title column after Description; the forecast reads columns A to D by position, so the extra column changes nothing it shows. The planner's cards can show the title too. The column fills at the next `runFullUpdate` after the push; until then S4 and S5 do not leave out ANTH 466, ANTH 491, ARCHY 466 and BIO A 466.
-   S4 and S5 say "not checked" while any Autumn, Winter or Spring quarter of the eight years is unknown.

**Questions for Ben.** The first pull request does not wait for the answers. Ben answered all four on 13 December 2026: (1) check "one 200-level ARCHY course", met by any 200-level ARCHY course offered in the three quarters before; (2) "either BIO A 201 or BIOL 180" is met when BIO A 201 is offered and gives no flag when it is not, which is what leaving the part out already does; (3) keep checking 500-level courses; (4) keep counting S4 and S5 from the end of the plan year.

1.  Should S1 check a part such as "one 200-level ARCHY course" (any 200-level ARCHY course offered in the three quarters before), or skip it as Time Schedule Viz does?
2.  When a part offers a course of another department as an alternative ("either BIO A 201 or BIOL 180"), should S1 count the part as met when our course is offered, or skip the part as Time Schedule Viz does?
3.  S1 has no level limit in the rulebook, so it also checks 500-level courses (ANTH 566 needs ANTH 565). Keep that?
4.  S4 and S5 count from the end of the plan year (Spring 2028 for the 2027-28 plan), so S5 warns that leaving a course out of the plan makes three years without it. A course last offered in Winter 2025 therefore gets S5 in December 2026, when its last offering was under two years ago. Keep counting from the end of the plan year, or count from today?

Done when the tests pass, Ben's first history read matches the Time Schedule for one quarter, and no page-safe function returns the store.

### Step 4: Clickable Prototype

`PlannerPage.html` on the step 2 engine, with the real 2027-28 ARCHY plan. Moves are kept in the browser only; nothing is written to the sheet. Ben tries it for 20 minutes on three tasks: place a new course, fix a block-schedule problem, undo a mistake. Findings go into this file before step 5, and step 5 builds on the same page.

Ben answered the questions at the end of this section on 13 December 2026, and the section follows his answers. The rest is the build design, open to change after the trial.

**Where it runs.** The live forecast project, opened only at its `/dev` address, which runs the newest pushed code; the published deployment stays at version 43. Pushes come from `main` after each pull request is merged, as before. The spreadsheet's menus also run the newest pushed code, so after each push the Conflict Report and Data Check run again and their rows are compared with the saved ones, as at the step 2 switch-over. The editor check reads the Settings tab and needs no new permission. If a later part of step 4 adds a permission to `appsscript.json`, the monthly trigger fails with "Authorization is required" until Ben runs a function from the script editor once ([authorization guide](https://developers.google.com/apps-script/guides/services/authorization), [scopes guide](https://developers.google.com/apps-script/concepts/scopes)); he does that in the same sitting as the push.

**First, a check on a deployed page.** Before any grid is drawn, a bare `PlannerPage.html` tests the two things the architecture leaves to step 4.

1.  **The engine reaches the page.** `doGet` serves `?page=planner`, writes the source of `planRules_` into the page, and the page runs `scheduleChecks` on a few made-up sections and shows the results. Google removes `//` comments from a page's scripts when it serves them and does not skip template literals (handoff, "The student page"), so the comment-stripping test in `tests/run.js` is extended to `PlannerPage.html` and to the engine source as the page receives it. The page also receives the engine a second way, as JSON text with every "/" escaped, which comment stripping cannot cut. The page compares the length of the engine as served with the length as written, and names the way to keep: the engine written into the page if both ways give the server's results and Google served it unchanged; the text copy if Google changed the written one, even harmlessly, because a later edit to the engine could then break it; whichever way works if only one does; and, if neither does, the rules run on the server instead.
2.  **The signed-in email reaches the script.** The `/dev` address cannot test this. Google opens it only for people who can edit the script, and does not say whether it runs as the owner, as the published page does ([web apps guide](https://developers.google.com/apps-script/guides/web)). The test therefore runs on a second web-app deployment of the same project, at its own address, running as Ben with UW access like the published one (question 9). Ben adds a colleague who cannot edit the script to the `[Planner editors]` list for one sheet, shares the address only with them, and archives the deployment after the test; the published deployment stays at version 43. The page shows the email the script sees (`Session.getActiveUser().getEmail()`) and the sheets the list lets that email change, so the test covers the list as well as the email. Google's [Session reference](https://developers.google.com/apps-script/reference/base/session) says the email is "generally" available when the owner and the visitor are in the same Workspace domain, which UW is. `requireDirectRun_` in `Settings.gs` cannot settle it: it refuses a blank email and a different one alike. `getPlannerData` returns no plan in this check.

**Results, 13 December 2026.** `main` at 99ab766 was pushed to the live project at 19:38 and checked by cloning again. The first push failed: Apps Script names a file without its extension, so `Planner.gs` and `Planner.html` were both "Planner". The page became `PlannerPage.html` (PR #27), and the tests now refuse such a pair. Schedule Validation and Data Check, run on the old code just before the push and on the new code after it, gave the same rows: the Conflict Report CSV is byte-identical (24 rows: 11 Block Policy Violation, 6 200-Level Conflict, 7 Upper-Level Overlap), and the Data Check CSV differs only in its timestamp (7 to fix, 433 to check). Ben's browser opened `/dev?page=planner`.

1.  **The engine reaches the page: yes, both ways.** Each gave the server's 5 results (P1, P2, O1, O4, O5). Google served the written engine with every `//` and `/* */` comment removed: 45,404 characters written, 35,762 served, and the two are identical once spaces and line breaks are ignored. Text a scriptlet prints into a script is therefore stripped like the rest of the script. `new Function` runs in the page. Under the rule above, the planner keeps **the engine sent as text**.
2.  **The signed-in email: open for anyone but Ben.** Signed in as Ben, the page named his address, said it is the account the script runs as, and listed all three sheets (ANTH, BIO A, ARCHY); the server took 664 ms. Ben chose to skip the colleague for now, so the second deployment was not made, and whether a visitor's email reaches the script is still unknown. Until it is known, only Ben can be counted on to change courses through the planner; viewing does not depend on it.

**Who can open it.** Any UW account, through the deployment's UW-only access. `getPlannerData`, the one server function step 4 adds to `Planner.gs`, returns the plan to every visitor with the sheets that visitor may change, and the page shows the other sheets read-only. Every function that changes a sheet refuses anyone the `[Planner editors]` list does not allow on it. That brings the editor check forward from step 5.

**What the page loads.** `PlanModel.gs` builds the plan described in "The Plan the Engine Reads", from the sheets and years `planningSources_` already finds (Dashboard B4, B5 and B8), with columns through `PLAN_COLS_` and rooms read as `planningRooms_` reads them:

-   2027-28 for all three prefixes. Only ARCHY cards move. The ANTH and BIO A sections are loaded for the rules and not drawn: O1 compares 200-level courses across prefixes, O4 and O5 compare rooms and instructors across the department, and P3 counts the whole department. Their outlines arrive in step 7.
-   The tabs for the years before and after 2027-28 (2026-27 and 2028-29), where they exist with # Readers in column L, for S2 and S3 (repeats). The plan year is the latest Dashboard year unless the address asks for another Dashboard year.
-   `Ref_Options` and `Ref_GenEd`, for O2, C1, C2 and the cards' titles. S1, S4 and S5 say "not checked" until step 3's history exists.

**Two new engine functions**, inside `planRules_` so that the page and the server share them:

-   **`placements(section, plan, settings)`** lists every day pattern and start time the section could take in its quarter. Each is marked lit or dim. P1 and P2 alone dim a placement, and a dim one gives the one-line reason from the rule that blocks it. A lit placement that would break O1, O4, O5 or L2 gets a small marker naming the clash (question 5). The card keeps its meeting length and number of meetings. Start times are every 30 minutes from 8:00 AM while the class ends by 10:00 PM, the latest time the planning sheets accept. Before 2:30 PM in a general-assignment room, P1 narrows the starts for the four lengths it covers (50, 80, 110 and 170 minutes), and the day patterns are P2's for that number of meetings. From 2:30 PM, or in an exempt room, any days are allowed and the card keeps its own unless a day-pattern button changes it. When `PlanModel.gs` first runs, it counts the 2027-28 ARCHY sections that P1 and P2 do not cover, so the trial knows how many cards light every slot.
-   **`suggestFixes(result, plan, settings)`** offers up to three moves for a must-fix result about one or two cards. It tries each card's placements, keeps those that clear the result and add no must-fix result, and orders them by the smallest change: same days and nearest start first, then other day patterns. The review counts about 120 sections a year, few enough to try every placement. A test times both functions on a plan the size of 2027-28; the target is 100 ms a move, inside the brief's one second.

**The screen.**

-   **Header**: "Course planner · ARCHY · 2027-28", the three quarter buttons, and Undo and Redo, which step back and forward through every move of the session.
-   **Status line** under the header: for example "3 to fix, 5 to look at", or in green "Every ARCHY section fits the rules" once every section is placed and no must-fix rule is broken (principle 10). Tapping a dim slot puts that slot's reason here.
-   **Tray** on the left: the quarter's ARCHY sections with no days or times, and a "New course" button. Independent study and practicum rows, with (IS) or (PR) in the title and no days or times, never meet; they sit below the tray in a folded "No meeting time" list (Ben, 13 December 2026).
-   **Week grid** in the middle: Monday to Friday, with 30-minute rows from 8:00 AM to 6:00 PM and later rows when a section meets later. Cards fill their meeting times; two sections at the same time sit side by side.
-   **Panel** on the right: with no card picked up, the quarter's rule results, must-fix first, each one sentence with its fix buttons; with a card picked up, its "Move to" list of lit placements as buttons and a row of day-pattern buttons. The "Move to" list is part of the panel, so the page has no flyout menu (principle 8).
-   Card details, ghost cards, outlines and dismissals wait for steps 6 to 8. The brief's year view is proposed for step 5.

**What a tap does.**

-   Tapping a card picks it up: it gets a heavy outline, its lit slots show on the grid, and the panel lists them. Tapping it again, or pressing Escape, puts it down.
-   Tapping a lit slot moves the card there. A two-meeting card tapped on Monday or Wednesday goes to M/W, on Tuesday or Thursday to T/Th, and on Friday to W/F; the panel's day-pattern buttons give M/F and the rest. A three-meeting card goes to M/W/F, and a one-meeting card to the day tapped. A card that meets four or five times keeps its days and moves only in time.
-   Tapping a dim slot does not move the card; the status line says why.
-   A lit slot with a marker can be tapped; the card moves and the clash appears in the panel as that rule's result.
-   A card with a joint or withered partner moves with it, in the browser like every other move, by the rule in "Other sub-disciplines" (question 4). Ben can edit all three sheets, so his partners always move.
-   A fix button applies its move. Every move, fix and new card is one step for Undo.
-   "New course" lists ARCHY's catalog courses from `Ref_GenEd` in the tray, searchable by number or title. Choosing one makes an unplaced card with instructor TBA, and the length and days of the last planning tab that had the course. A course never planned offers buttons for 50 minutes three times a week, 80 minutes twice, 110 minutes twice and 170 minutes once.
-   Dragging and typed times come in step 6, as planned.

**The three tasks.** The Conflict Report checks only the Admin year (2026-27), so nobody has counted P1 results in 2027-28 ARCHY. The page counts them first. If there are none, the prototype opens with one ARCHY section moved to a start outside the block schedule, chosen with Ben.

**Tests**, in `tests/run.js`, on made-up plans, since the repository keeps instructor names out (handoff, "Notes for the next session"):

-   A 50-minute card in a general-assignment room lights only the six standard starts before 2:30 PM; a 300-seat two-meeting card lights only T/Th; a card in DEN 403 lights every start.
-   Every fix offered clears its result and adds no must-fix result.
-   `placements` and `suggestFixes` give the same results from the engine source in an empty context, and meet the time target.
-   `PlanModel.gs` builds, from fixture rows, the same sections the Conflict Report and Data Check build from the same rows.
-   The comment-stripping test covers `PlannerPage.html`.

**Second part, built and pushed 13 December 2026.** `placements` and `suggestFixes` are in `Rules.gs`, and `PlanModel.gs` builds the plan, which `getPlannerData` now returns to every visitor with the sheet and year asked for in the address (`&prefix=ARCHY`, `&year=2027-28`). The page check gained a card with the plan's counts for one sheet (sections placed and not, P1, P2, cards that light every slot) and the rules run on the whole plan in the page, with the time they took. Nothing is drawn yet.

-   **Speed.** On a made-up year of 360 sections, one move (a card's placements and the fixes for one result) takes about 20 ms in Node on Ben's Mac, and about 26 ms with every room exempt, so every slot lights and is checked. The target is 100 ms; the page reports the time on the real plan in the browser.
-   **The same sections.** On the golden fixture, `PlanModel.gs` builds the Conflict Report's 198 sections and Data Check's 270 with the same fields, and the rules give the same results from both. Where the two readers differ, the planner reads quarters and prefixes as the Conflict Report does, keeps course numbers as text as Data Check does (ARCHY 2xx, where the Conflict Report has ARCHY 2), takes the year from the tab, keeps rows without a time or a number for the tray, and reads each row's own room. The list is at the top of `PlanModel.gs`.
-   **A Conflict Report fix on the way.** An Enrollment cell that Sheets turned into a date used to count as more than 2,000 seats (the digits of the date's text, year included), which could give a false P2 row for 250 or more seats. It now counts no seats. The live Data Check of 13 December listed no such cell, so the live report should not change.
-   **Random test plans.** The first random-plan test made nearly every section exempt, with 25 seats and TBA as instructor (the low bits of the random-number formula repeat). With a better generator it checks 687 fixes against the rules run again on the whole term. The first test did find one bug, two partners that clash with each other after a move; the better generator rarely makes that case, so a hand-written test now covers it.

**Results of the second push, 13 December 2026.** `main` at 3640422 (PRs #28 and #29) was pushed to the live project at 20:25 and checked by cloning again: 16 files, none different from `main`, the manifest unchanged. Schedule Validation and Data Check on the old code (20:25) and the new code (20:26) gave the same rows: the Conflict Report CSV is byte-identical (24 rows, as before) and the Data Check CSV differs only in its timestamp (7 to fix, 433 to check). `/dev?page=planner&prefix=ARCHY`, opened as Ben:

-   Both engine copies again gave the server's results, and the page again said to keep the text copy (44,333 characters served, 57,815 written).
-   2027-28 ARCHY has 52 sections: 31 with days and times, and 21 without (seven course numbers in each quarter, among them 299, 499, 600 and 710). P1: 7. P2: 0. Cards that light every slot: 8. The rules in the page found 14 must-fix and 7 think-about-it results for ARCHY in 2027-28, in 4 ms.
-   The plan has 323 sections (ANTH, ARCHY and BIO A, 2026-27 and 2027-28; no sheet has 2028-29 rows yet) and is about 250 KB as JSON.
-   In the browser, the slots for one of the 31 placed cards took a median of 1.5 ms (slowest 6.8 ms), and the fixes for one of the 14 must-fix results a median of 1.6 ms (slowest 3.6 ms). The target is 100 ms.
-   **The server is slow:** 6.9 s and 8.0 s for two calls. After the next push (below), the reply says where the time goes.
-   **`google.script.run` drops fields whose value is null.** 105 sections arrived without a `start`, and 11 without `seats`. On this plan the rules gave the same results either way, but a row with days and no start time would make P3 differ between the page and the server. The page now puts the nulls back, with a test that fails without the repair. The page's move times now count only the cards that meet (the first run counted all 52).

**Third push, 13 December 2026.** `main` at 50fa755 (PR #30) was pushed at 20:31 and checked by cloning again (16 files, none different). The Conflict Report CSV is byte-identical to the 20:26 one, and the Data Check CSV differs only in its timestamp. The page showed the same counts and results as before, and timed only the 31 cards that meet: slots a median of 2 ms (slowest 6 ms), fixes a median of 2 ms (slowest 4 ms). Three calls to `getPlannerData` took 6,424, 6,182 and 4,788 ms:

| Part | Call 1 | Call 2 | Call 3 |
| --- | --- | --- | --- |
| Planning sheets (3 files, 2026-27 to 2028-29 tabs) | 4,189 | 4,249 | 3,797 |
| `Ref_Options` and `Ref_GenEd` | 952 | 1,096 | 490 |
| Counts (`planSummary_`, with `placements` for 52 cards) | 57 | 81 | 95 |
| The rest (the editor check, the Dashboard and Settings tabs) | 1,226 | 756 | 406 |

Reading the planning sheets takes most of the time. Each file is opened, each of three tab names looked up, and each tab found read twice (values and shown values). The Sheets API advanced service is already enabled (`cfBatchReadTabs_` in `Code.gs` uses it), so one `batchGet` per file, for shown values and one for unformatted values, could replace those calls without a new permission. That is untried; the API leaves out empty cells at the end of a row (handoff, "The student page"), so rows would need padding.

**Third part: the grid, built and pushed 13 December 2026.** After the third push Ben chose to build the grid before speeding up the sheet reads, accepting a load of 5 to 6 seconds for the trial; to list (IS) and (PR) rows apart from the tray; and to open the planner on ARCHY for everyone until the trial is done. `?page=planner` now serves the grid, and `?page=planner&check=1` the page check (`PlannerCheck.html`, formerly `PlannerPage.html`). The page receives the engine and the grid's view (`PlannerView.gs`) as JSON text, the way the page check chose. Everything above under "The screen" and "What a tap does" is built, with these choices made during the build, each open to change after the trial:

-   **Days for a tap.** The card's own days count as chosen until a day-pattern button is pressed, so a W/F card tapped on Wednesday stays W/F where the rule above would give M/W. Its own days count only where P2 allows them (an exempt room, a start from 2:30, or a pattern the policy names); otherwise the rule above applies, with T/Th for a two-meeting card of 250 or more seats. A grid cell is drawn only on a day the card would then meet: a three-meeting card has no cells on Tuesday or Thursday, because a tap there would put it on M/W/F.
-   **The held card** stays on the grid under the cells, so it never hides a slot; tapping its own cell, tapping it where no cell covers it, the panel's "Put down" button and Escape all put it down.
-   **Partners.** A partner keeps its own length. It takes the card's new days when it met on the card's days or had none; otherwise it keeps its own days and moves only in time. L2 compares start times only, so this keeps L2 clear without changing a partner's length or days.
-   **No meeting time.** The engine's `arranged` marks a row with no days, no times and "(IS" or "(PR" in its title. The plan's counts list these apart: `sections` is `placed` plus `unplaced` plus `noMeeting`. On the live plan it matched 7 of the 21 rows without days or times in 2027-28 ARCHY, not all 21 as this section had predicted from their titles. The Autumn titles have "(IS)" or "(PR)"; the Winter and Spring titles of the same seven courses (ARCHY 299, 466, 490 B, 499, 600, 601 and 710) do not, such as "Honors Thesis" and "Internship (Ind Study)". The page check showed 31 with days and times, 14 without and 7 that never meet. Ben chose on 13 December 2026 to leave these rows as they are, so Winter and Spring each show 7 waiting for a time and their status line cannot turn green.
-   **Rows the grid cannot show.** A row whose quarter is not AU, WI or SP is listed under the tray with its row and the reason, so no row goes missing.
-   **Status line.** For the quarter shown: "Autumn 2027: 1 to fix, 1 to look at, 1 waiting for a time." It turns green once the quarter has nothing waiting and no must-fix result, and says so for the whole year when all three quarters do. Below it, a second line says what the last tap did: the move, a dim slot's reason, a partner moved on a sheet the grid does not draw, or a clash the move made.
-   **Speed.** On a made-up year of 324 sections, the rule work for one redraw (the three quarters' results, a held card's placements and cells) took about 6 ms in Node on Ben's Mac. The fixes cost about 4.5 ms for each must-fix result shown; that plan had 27 to 74 must-fix results a quarter, against 14 for the whole of 2027-28 ARCHY. The page keeps each result's fixes until the next change.
-   **Level colours.** Two checks disagree. By CIEDE2000 ([Sharma, Wu and Dalal 2005](https://doi.org/10.1002/col.20070); the test reproduces five rows of the paper's companion test data), the closest pairs of the solid edge colours are purple 200 and navy 300 at 13.4, gold 100 and the think-about-it amber at 15.3, and teal 400 and grey 500 at 17.2; every other pair is at least 19.8 apart (navy 300 and teal 400). The test requires at least 10, a floor the build set after seeing these values, and it compares the edge colours, not the light fills. The dataviz skill's palette validator, which measures in OKLab and is made for chart series, fails the same five: navy 300 and teal 400 are 9.6 apart where it asks for 15 for full colour vision, purple 200 and navy 300 are 6.8 apart for deuteranopia where it aims for 8, and gold, navy, teal and grey are greyer than it allows for chart marks. Each card's course number also gives its level, so colour is never the only cue. The colours are unchanged for the trial; whether to change purple, navy or teal is Ben's call once he has seen them.
-   **Tests.** `tests/run.js` checks the view functions, every grid cell of eight card shapes (a lit cell lands on a lit placement with the card on the day tapped; a dim cell is a dim placement), and the page itself in a small fake document: drawing, taps on dim and lit cells, Undo and Redo, a fix, a partner on the ANTH sheet, a shape for a card that has none, New course, a viewer, and the focus after each. A test fails if the page script uses `innerHTML` or similar, so sheet text reaches the page only as text. The comment-stripping model now removes `/* */` comments too, and the page runs the same after it.

**Results of the grid push, 13 December 2026.** `main` at 2585bff (PR #32) was pushed to the live project at 21:19 and checked by cloning again: 18 files, none different from `main`. Schedule Validation and Data Check on the old code (21:18) and the new code (21:19) gave the same rows: the Conflict Report CSV is byte-identical and the Data Check CSV differs only in its timestamp. `/dev?page=planner&prefix=ARCHY`, opened in a tab of Ben's Chrome, drew the Autumn grid (22 boxes, one for each day a card meets), with an empty tray and 7 rows under "No meeting time". The quarter buttons showed 5, 4 and 5 to fix, and the panels 5, 0 and 2 to look at; the page check counts the same 14 must-fix and 7 think-about-it results for the year. The page check (`&check=1`) still works; its server read took 5,712 ms, 4,183 ms of it for the planning sheets. Two cards that share a day are each half as wide, and their titles are cut off ("Archaeol", "Zooarcha"). This session did not check the lit and dim cells while a card is held, a marker's fit in a cell, scrolling, the focus ring or the live `Ref_GenEd` Title column; Ben had the grid open in his own tab. Whether purple and navy edges can be told apart is still Ben's call.

**Fourth part: Ben's first comments, 13 December 2026, merged as PR #33 and pushed on 14 December 2026.** After seeing the grid, Ben asked for three things:

-   **Feedback on the undergraduate major options.** Each card shows its Core or Reqd roles from `Ref_Options` in an outlined tag beside its course number, such as "Reqd ASCI"; Aprvd shows only in the details. While a card is held, a lit slot where it would meet another Core or Reqd course of one of its options carries an amber marker, "another required course in ASCI": `placements` now adds O2 to the markers when the settings have the `Ref_Options` rows. Below the rules, the panel lists each option's Core and Reqd courses planned in the quarter on every sheet, with a count of its Aprvd ones, and then C1 for the year: each Core course not planned. These lines add no results, so the counts and the status line are unchanged.
-   **Card details on hover.** Resting the pointer on a card for 0.3 seconds, or moving the focus to it with a key, opens a box beside it, so a pointer passing over the grid opens nothing. It shows where the planner has the card and, after a move, where the sheet still has it; the card's roles in the options; and every filled cell of its planning-sheet row with the column's heading (`sheetRow`, sent only for the focus sheet's plan-year rows). The box closes a moment after the pointer leaves the card, unless the pointer moves into the box; on Escape; on scrolling; and on any redraw, such as picking the card up. A focus the page sets itself (after a tap, Escape, a move or Undo) opens nothing. The planning sheets are already shared by a link open to all of UW ("Who Can Change the Plan"), so the box shows only what anyone at UW with that link can read in the sheet. Cell comment threads are not shown: the planner reads only the cells' values. The brief had left hover tooltips out (principle 8); Ben's request reverses that for card details.
-   **An enrollment sparkline, later.** The planning sheets' Enrollment column holds seat limits, not the number of students enrolled. Ben chose on 13 December 2026 to build the options feedback, the details and removal first, and then step 3's Time Schedule history store, which the sparkline needs. Until then the details say "Enrollment history: not read yet."
-   **Removing a course.** A held card's panel has Put down, Back to the tray (for a placed card: no days or times, keeping its length and number of meetings) and Remove from the plan. Removal asks no question (principle 4); the note says the planning sheet is unchanged, and the focus moves to Undo. Removed cards are listed under the tray in every quarter, each with Put back. A joint or withered partner stays where it is, and the note names it, such as "Its partner ANTH 486 A (ANTH sheet) stays in the plan." Writing a removal to the planning sheet is step 6, with the rest of the editing.
-   **Tests and speed.** `tests/run.js` checks the option roles, tags and summary, C1's wording, the details, the remove, put-back and tray steps, the sheet row, the O2 markers, and the page in its fake document (hover and its delay, keyboard focus, Escape, Remove with a partner, Undo, Redo, Put back, Back to the tray, a viewer), before and after comment stripping. The fake document now fires focus and blur as a browser does, and keeps timers until a test runs them. The code was broken in 32 ways, one at a time: a test failed for 30. The other two change nothing alone; together they put Aprvd in the tag, which a test catches. On a made-up year of 360 sections with every room exempt, the median of five moves took 28 to 31 ms without option data and 36 to 40 ms with every 300- and 400-level course in two options (five runs in Node on Ben's Mac).

**Results of the trial-feedback push, 14 December 2026.** `main` at 4d88207 (PR #33) was pushed to the live project at 11:22 and checked by cloning again: 18 files, none different from `main`. Schedule Validation and Data Check on the old code (11:22) and the new code (11:23) gave the same rows: the Conflict Report CSV is byte-identical and the Data Check CSV differs only in its timestamp. In a background tab of Ben's Chrome, with events sent by a script, `/dev?page=planner&prefix=ARCHY` showed 13 option tags on the Autumn cards and the options block: a line for each of five options, such as "INDG: 4 Core or Reqd (ARCHY 320, ARCHY 345, ARCHY 469, BIO A 201); 4 Aprvd.", then "Every Core course of every option is planned in 2027-28." The details box for ARCHY 469 A gave its time, "Reqd in INDG, Aprvd in ASCI" and the 18 filled cells of row 9 of the 2027-28 tab. One of them is headed "Column A", because that column of the sheet has no heading, and times appear as the sheet shows them ("12:30:00 PM"). Remove took the card off the grid (22 boxes became 21, and Autumn went from 5 to 4 to fix) and listed it under the tray; Put back restored it.

Not checked in a browser: the focus after Remove (the frame in a background tab takes no focus, even from a direct `focus()` call); the 0.3-second delay and where the box sits near the window's edges and over the sticky panel (Chrome slows timers in hidden tabs, and the card was below the visible part of the frame); a real pointer moving into the box, Escape and scrolling; Back to the tray, Undo and Redo; how the tags wrap in half-width cards; whether the O2 marker fits in a cell; a viewer account; and the load time.

The live cells explain some of what the panel shows. The Remove note for ARCHY 469 A named ARCHY 550 A as its partner because 550 A's Joint/Withered cell reads "ARCHY 469 A". The same cell gives the 550 A card the tag "Reqd INDG", since ARCHY 550 is not in `Ref_Options`. ARCHY 450 A and ARCHY 550 A share a title, days, times, room and instructor, but neither cell names the other (450 A's reads "ARCHY 570 A"), so the Autumn panel shows O4 and O5 for the pair. Whether these cells are right is for the planning sheet's editors to say.

**Fifth part: "No wither/Joint b/w" notes, 14 December 2026, merged as PR #34 and pushed the same day.** In the live sheets, 12 sections have one of five Joint/Withered notes of the form "No wither/Joint b/w ARCHY 481 & 469", each written on both rows of the pair. The engine read "b/w ARCHY 481" as a course "WARCHY 481" and ignored the bare "469", while L2 read ARCHY 481 and asked ARCHY 469 A to start when ARCHY 481 A does. Ben's rule (14 December 2026): when a cell says "No wither/Joint b/w", "those courses can start at the same time". In `Rules.gs`, for such a cell (any case and spacing):

-   **O1 to O5 do not compare the courses it names.** That two such courses may overlap is Ben's sentence; that O4 (one room) and O5 (one instructor) are skipped too is this branch's reading of it. A number without a prefix takes the prefix before it, or else the row's own.
-   **L2 does not ask them to start together.** This is also a reading of "can": a start time that differs is allowed. L1 still reads the cell, as before.
-   **`jointCourseKeys` gives no partner,** so the courses do not move together in the planner, share option tags or count for each other in C1. The "WARCHY 481" misreading had the same effect, so nothing changes here.

The Conflict Report and Data Check use the same engine. Run on the live plan data of 14 December, the old and new engines differ by two L2 results: ARCHY 469 A against ARCHY 481 in Autumn 2027 and ARCHY 491 A against ARCHY 485 in Spring 2028. The planner's counts should become 4, 4 and 4 to fix. In the Data Check, "433 to check" should become 431 and the count of "Linked course starts at a different time" 2, with the rows for AU ARCHY 469 A and SP ARCHY 491 A gone. No Conflict Report row pairs two courses of one note, so that report should stay byte-identical. `tests/run.js` checks the note in the overlap rules, L1, L2, the joint reader and the planner's partners; the change was broken in 12 ways, one at a time, and a test failed for each.

**Results of the push, 14 December 2026.** `main` at 471c93f (PR #34) was pushed to the live project at 11:49 and checked by cloning again: 18 files, none different from `main`. Schedule Validation and Data Check on the old code (11:48) and the new code (11:49) changed as predicted. The Conflict Report CSV is byte-identical. Besides its timestamp, the Data Check CSV now says "431 to check" (433 before) and counts 2 rows for "Linked course starts at a different time" (4 before); the rows for AU ARCHY 469 A and SP ARCHY 491 A are gone, and no other row changed. At `/dev?page=planner&prefix=ARCHY` the quarter buttons show 4, 4 and 4 to fix, and the Autumn panel no longer has the L2 result for ARCHY 469 A.

The engine also reads two other kinds of Joint/Withered note in the live sheets as joint or withered partners, though their wording suggests otherwise: "concurrent reg with BIO A 487" (BIO A 489, Spring 2027 and 2028) and "BIO A 101; share TA" (BIO A 348, Winter 2028). The overlap rules therefore skip those pairs, and L2 asks them to start at the same time. "372 A corequisite with 373 A" names no course the engine can read. These wait for Ben's rule.

**Sixth part: Ben's comments of 14 December 2026, merged as PR #36 and pushed the same day.**

-   **A spinner while the plan loads.** A ring turns beside "Loading the plan…" until the server answers, the server refuses, or the page cannot start. It stays still for a person whose system asks for less motion (`prefers-reduced-motion`), and screen readers read the status text, not the ring.
-   **Shorter card details.** Ben: "we don't need to see days/times there". The box no longer has the "In the planner" line or "Enrollment history: not read yet.", and its sheet row leaves out what the heading and the grid already give: column A (the sort key, which showed as "Column A"), the course (quarter to section, and the title), the five day columns and the start and end times. "The planning sheet still has…" stays for a moved card, since nothing else shows it. The enrollment line comes back with the sparkline.
-   **Catalog pairs.** Ben: ARCHY 450 and ARCHY 550 "have the same course title, so they are the same course and can be taught at the same time. 450 is for undergrads, and 550 is for grads." The [UW catalog](https://www.washington.edu/students/crscat/archeo.html) is "the single source of truth for course numbers and titles". On 14 December the ANTH, ARCHY and BIO A catalog pages listed 310 courses, with 23 titles shared by two or more. Sixteen are one prefix's undergraduate and graduate pair, such as ARCHY 450 and 550 ("Cultural Resource Management in Practice"). The other seven are not: sequences at one level (BIO A 388 and 389, BIO A 521 and 522, ANTH 566 and 567), titles under several prefixes (the 499s, the 600s, ANTH 236 and ARCHY 236), and ANTH 500 with BIO A 502. The engine therefore pairs two courses with one prefix, one catalog title (any case and spacing), and one number below 500 and one at 500 or above; on the 310 titles it makes exactly the sixteen pairs. A pair meets together as two sections of one course do: O1 to O5 do not compare them and P3 counts them once. Neither moves with the other, and L1 and L2, which read only column J, do not apply. The titles come from the Title column of `Ref_GenEd`, which `Scraper.gs` has written since PR #22. The live tab had four columns on 14 December, so the rule paired nothing until `runFullUpdate` ran by hand from the script editor at 12:45 that day ("Results of the push and the catalog update"). The live project also has the monthly trigger that Set up installs for the 1st of each month; it had not yet run. The Conflict Report now passes `Ref_GenEd` to the engine. Nothing flags a pair placed at different times; reading "the same course" as permission to meet together, and not as a duty to, is my reading of Ben's comment. Two pairs have different catalog titles and stay with column J: ARCHY 312 ("Looting and Loss: Middle Eastern Archaeology") and 512 ("Looting and Loss"), and ARCHY 320 ("Archaeology of the Northwest Coast") and 530 ("Prehistory of the Northwest Coast"). In the live plan each pair meets at one time in Winter or Autumn 2027, and ARCHY 312 A and ARCHY 320 A name their partner in column J.
-   **Expected effect.** Run on the live plan data of 14 December, with titles from the three catalog pages read that day by `parseCatalogPage_`: before the catalog update, no result changes. After it, the planner's must-fix counts go from 4, 4 and 4 to 2, 4 and 3. O4 and O5 for ARCHY 450 and 550 in Autumn 2027 and O5 for ARCHY 313 and 513 in Spring 2028 go, and so does O5 for ANTH 324 and 524 in Autumn 2026, outside the planner's year. No O1, O2 or P3 result changes, so the Conflict Report should stay the same, provided the update leaves `Ref_Options` as it was (it rewrites both tabs; both are exported before it). Two Autumn 2027 results stay, since they come from column J: L2 for ARCHY 550 A, whose cell names ARCHY 469 A, and L1 for ARCHY 450 A, whose cell names ARCHY 570 A, which is not planned that quarter. In Autumn 2026 the two sections name each other.
-   **Tests and speed.** `tests/run.js` checks the pairs in the overlap rules, P3, the planner's markers and partners, the cases that must not pair, the Conflict Report's call, the spinner on every answer, and the shorter details. The change was broken in 22 ways, one at a time, and a test failed for each. On the made-up year of 324 sections with the 310 titled catalog rows, one redraw's rule work, with fixes for every must-fix result, took 1.8% longer in total over 27 redraws (median ratio 1.025, range 0.93 to 1.08; Node on Ben's Mac).
-   **Editing other fields.** Ben asked whether the planner can edit fields such as # TAs. That is step 6, the first change that writes to the planning sheets. On 14 December Ben chose to build it next, before the history store, starting with # TAs and # Readers.

**Results of the push and the catalog update, 14 December 2026.** `main` at 1579eb3 (PR #36) was pushed to the live project at 12:27 and checked by cloning again: 18 files, none different from `main`. Schedule Validation and Data Check on the old code (12:26) and the new code (12:27) gave the same rows: the Conflict Report CSV is byte-identical and the Data Check CSV differs only in its timestamp (7 to fix, 431 to check). At `/dev?page=planner&prefix=ARCHY` the spinner turned beside "Loading the plan…" and was hidden when the plan came, about 8 seconds later; the quarter buttons showed 4, 4 and 4 to fix; and the details box for ARCHY 450 A had no days, times, "In the planner" line or enrollment line. It was opened by events sent by a script in a background tab, so a real pointer was not tested.

With Ben's go-ahead, this session then exported `Ref_GenEd` (310 rows, four columns) and `Ref_Options` (242 rows) and ran `runFullUpdate` from the script editor at 12:45. It took 7 seconds, logged "Found 310 course blocks" and ended without error. `Ref_Options` came back byte-identical. `Ref_GenEd` gained the Title column; its columns A to D are unchanged, and all 310 titles equal those that `parseCatalogPage_` read from the catalog pages that morning. The project's one trigger is the monthly time-based `runFullUpdate`, which had not yet run. After the update the Conflict Report CSV is byte-identical and the Data Check CSV differs only in its timestamp. The planner shows 2, 4 and 3 to fix, and still 5, 0 and 2 to look at. The engine at 1579eb3 on the plan data read after the update, compared with the engine at e25a8d7 on the data read that morning, gives exactly the four predicted results fewer, over all sheets and terms, and none new; the sections are the same apart from their shorter sheet rows. The L1 result for ARCHY 450 A (its cell names ARCHY 570 A) and the L2 result for ARCHY 550 A (its cell names ARCHY 469 A) remain, since they come from column J.

Done when the tests pass, the deployed-page check passes, Ben has done the three tasks, and his findings are in this file.

**Questions for Ben.** Ben answered all nine on 13 December 2026: (1) the staff apps' purple and gold; (2) step 4 now, and step 3's other two pull requests after it; (3) the live project at its `/dev` address; (4) a partner on another sheet moves when the person can edit both sheets, and otherwise L2 shows on both cards; (5) P1 and P2 dim a slot, with markers for O1, O4, O5 and L2; (6) all four card fields at 16 px or more; (7) the tray lists unplaced sections and "New course"; (8) editing every field and forgiving typed times go in step 6 and the hour-load meter in step 7, while the AI summary of changes waits until after the first version; (9) a second web-app deployment for the non-owner email check. Ben added a tenth answer the same day, after the planning sheets turned out to be shared by a link open to all of UW: any UW account may view the planner, and only the people on a list on the Settings tab may change it (see "Who Can Change the Plan"). In each question below, the first option was the proposed one.

1.  **Look and feel**: the staff apps' purple and gold ("Look and Feel" above), the forecast student page's style (Encode Sans and Open Sans on white), or the course-proposal app's teal?
2.  **Order**: build step 4 now and step 3's history and DawgPath pull requests after it, or finish step 3 first? Step 4 needs only the engine.
3.  **Where the prototype runs**: the live forecast project, opened only at its `/dev` address, which runs the newest pushed code while the published page (version 43) stays as it is; or a new copy of the forecast and the three planning sheets? The test copies of 12 December are in the Drive trash.
4.  **A joint or withered partner in another sub-discipline's sheet**: moving the card moves the partner when the person can edit both sheets, and otherwise L2 shows on both cards until the partner's editor moves it; or partners in another sheet never move?
5.  **What dims a slot**: P1 and P2, as the review's core loop says, with small markers on lit slots for O1, O4, O5 and L2; or every must-fix rule (P1, P2, O4, O5, L2)?
6.  **Card size**: course, title, instructor and seats all at 16 px or more, so a 50-minute card is four lines tall and the grid scrolls; or course and instructor at 16 px with title and seats smaller? The brief says "16 points", which is about 21 px in CSS.
7.  **The tray**: sections with no days or times, plus "New course" for the catalog; or also every catalog course not planned this year?
8.  **The review's other promises** ("Promises from the Review"): which belong in the first version, and in which step?
9.  **Where the non-owner email check runs.** Ben chose the first option on 13 December 2026. A second web-app deployment of the same project at its own address, running as Ben with UW access like the published one, shared only with a colleague who cannot edit the script and archived after the test; the published deployment stays at version 43 ([deployments guide](https://developers.google.com/apps-script/concepts/deployments): "You can have multiple active versioned deployments at once"). Or a colleague added as a script editor and tested at `/dev`, which shows only what `/dev` does. Or the check deferred to step 5, with the editor check tried only on Ben's own account until then.

### Step 6: Editing, First Part (# TAs and # Readers)

Ben asked on 14 December 2026 whether the planner can edit fields such as # TAs, and chose the same day to build step 6 next, before step 3's history store, starting with # TAs and # Readers. Merged as PR #38 and pushed the same day.

-   **The page.** A picked-up card's panel has two text fields, # TAs and # Readers, and a "Save to the planning sheet" button; Enter in a field also saves. The page sends only the fields that changed and refuses anything but a blank or a whole number. A save writes the planning sheet at once, while moves and removals stay in the page, and Undo does not change a saved number back; the panel says both. The button is disabled until the server answers. After a save, the card, its details and any copy of it kept for Undo or Put back have the new numbers. What is typed survives a redraw while the card is held, and goes when the card is put down. A card added in the planner has no sheet row, so its panel has no fields.
-   **The server.** `savePlannerFields` in `Planner.gs`:
    1.  checks the signed-in email with `plannerAccess_` on every call and refuses a sheet that email may not change ("Who Can Change the Plan");
    2.  accepts only a planning sheet's label (never an ID), a tab named for one of the Dashboard's years, a row number of 2 or more, the fields `tas` and `readers`, and a blank or a whole number of up to three digits; it refuses a row past the end of the tab, or one with no prefix, number or title, which `PlanModel.gs` does not read as a course;
    3.  holding the script lock (`LockService`, waiting up to 10 seconds), reads the row again and writes only if its quarter, prefix, number, section, # TAs and # Readers are still what the page read ("Writing to the Planning Sheets"). Row numbers change when rows are added or deleted, so this check is what stops a write to the wrong course. If the row now has another course, nothing is written and the page asks for a reload, which loses the moves the planner has not saved. If only the numbers differ, nothing is written, the reply has the sheet's numbers, and the page takes them and keeps what was typed, so Save can try again without a reload;
    4.  writes numbers, which the sheets' entry rules for columns K and L accept (`PlanningRules.gs`: blank or a whole number of 0 or more), and writes both cells in one call when both change;
    5.  records each change on a **Planner changes** tab of the forecast spreadsheet, made at the first save: when, the editor's email, sheet, tab, row, course, field, old value and new value. The script runs as Ben, so a planning sheet's version history shows every planner change as his; this tab says who made it. A course text that would start a formula is written as text;
    6.  answers in plain sentences, and sends Google's error text only to the executions log.
-   **Unchanged.** `appsscript.json`: the manifest already has the spreadsheets scope, and the reference pages for [LockService](https://developers.google.com/apps-script/reference/lock/lock-service) and [Lock](https://developers.google.com/apps-script/reference/lock/lock) list no authorization scope. Moves, removals and new courses still save nothing.
-   **Tests.** `tests/run.js` checks the owner's and an editor's saves, the cells written and the log rows, 26 refusals (among them a row past the end and a row with no course), 6 conflicts (4 with another course in the row, 2 with other numbers), the lock (taken, busy, released after a refusal), a failed write and a failed log; and in the page the request, Enter, a second save while one is on its way, a save, both kinds of conflict, a failure, typing kept through a redraw, the copies kept for Undo, and a new card, before and after comment stripping. The new code was broken in 35 ways, one at a time, and a test failed for each.
-   **No false conflicts on the live data.** In the plan data read from the live sheets on 14 December 2026, the six cells the server compares, read as `plannerRowFacts_` reads them, equal the fields the page sends for all 52 ARCHY 2027-28 rows.
-   **Before it goes live.** # TAs and # Readers feed the forecast's TA needs and Reader needs tabs, which the TA allocation app reads, so a save changes what that app sees. The first save makes the Planner changes tab, with editors' emails, in the live forecast spreadsheet. The non-owner email check (step 4, question 9) has not run, so no one has yet seen the email of a visitor other than Ben reach the script; `/dev` opens only for people who can edit the script in any case, and after a push each of them can save for real. No browser has shown the new fields yet. The push needs Ben's go-ahead. A live check needs a row Ben names: save a number, check the cell, the Planner changes row and both reports, then save the old number back.

**Results of the push and the test save, 14 December 2026.** `main` at 4fe126a (PRs #37 and #38) was pushed to the live project at 13:24 and checked by cloning again: 18 files, none different from `main`; the tests pass on that commit. Schedule Validation and Data Check on the old code (13:23) and the new code (13:24) gave the same rows: the Conflict Report CSV is byte-identical, the Data Check CSV differs only in its timestamp (7 to fix, 431 to check), and the TA needs and Reader needs CSVs are byte-identical. Ben chose the test row: the most recent ARCHY 208, which is ARCHY 208 A in Spring 2028, row 42 of the ARCHY sheet's 2027-28 tab, with # TAs 1. Through the planner at `/dev`, with events sent by a script in a background tab, this session picked up the card, set # TAs to 0 and saved at 13:25:39. The page said "Saved to the ARCHY planning sheet: ARCHY 208 A now has 0 TAs."; a fresh `getPlannerData` read gave # TAs 0; the Planner changes tab appeared with one row (the time, Ben's email, ARCHY, 2027-28, 42, SP ARCHY 208 A, # TAs, 1, 0); and TA needs showed ARCHY 208 A with 0, its total going from 36 TAs to 35 (Spring from 11 to 10, ARCHY from 9 to 8). At 13:26:40 the same steps set it back to 1, and the log gained a second row (0 to 1). At 13:27 the Conflict Report, TA needs and Reader needs CSVs were byte-identical to the 13:23 ones, and the Data Check CSV differed only in its timestamp. The Planner changes tab keeps both rows. Not checked: a real pointer and keyboard on the new fields, and the non-owner email check.

### Step 6: Editing, Second Part (Moves Saved to the Sheet)

Ben chose on 14 December 2026 to save moves to the planning sheets as they are made ("autosave to the sheet"), with no Save button for moves. The same day he explained a Q in a day cell: "Q is for quiz section, these are always 50 min, and usually taught by a teaching assistent, not the instructor of record". Built on branch `planner-autosave-moves` (PR #40) and pushed at 14:42 the same day.

-   **What is saved.** Every change to a card's meeting days, start or end: a move, a fix, Back to the tray, and Undo or Redo of any of these. Removals, courses added in the planner and a length chosen in the panel stay in the page, as before, and the notes say so. A card added in the planner has no row, so when it moves, the note says that where it meets is not saved. When a change empties a card's times (Back to the tray, or Undo of its first placing), a time cell that had TBD when the planner read the sheet (the plan's new `tbd` field, `PlanModel.gs`) gets TBD again, and any other gets a blank.
-   **The page.** It keeps each row as the planning sheet has it. After every change, the cards whose days (X or not) or times differ from their rows go to the server in one save, at most 40 rows. While a save is on its way, later changes wait for the next one, so an Undo made during a save is saved after it. A line under the status line says "Saving to the planning sheet…", how many courses wait, or the server's sentence, such as "Saved to the ARCHY planning sheet: ARCHY 205 A now meets M/W/F 10:30 AM to 11:20 AM." Leaving the page while a save is on its way or waiting is meant to make the browser ask first. When the server refuses, the cards go back to what the sheet has, Undo and Redo forget the moves of those cards, and the note says why. When the page's row numbers are out of date, or no answer comes, the page puts down a picked-up card, stops changing and saving anything, and asks for a reload. A busy lock is tried again after 3 seconds, three times at most. A # TAs and # Readers save and a save of moves wait for each other.
-   **Q, a quiz-section day.** The planner still reads only X as a meeting day. A move or Back to the tray leaves a Q where it is. A slot that would put the class on its own Q day is dim, because a planning sheet has one cell for each day; its reason reads "ARCHY 208 has its quiz section (Q) on Friday on the planning sheet, so its class cannot meet then too." No fix suggests such a move, since fixes use lit slots only. Other text in a day cell is treated the same way. The live plan data read on 14 December 2026 had 13 Q cells and no other marks among 1,615 day cells of 323 sections; 7 are on 2027-28 tabs, among them ARCHY 205 A (Autumn, Thursday) and ARCHY 208 A (Spring, Friday).
-   **The server.** `savePlannerMoves` in `Planner.gs`:
    1.  checks the signed-in email on every call, and every row before writing any: the sheet's label, the editor's access to it, a tab named for a Dashboard year, a row of 2 or more, five day cells, and times that are blank, TBD (the end only beside a TBD start) or from 7:00 AM to 10:00 PM with the end after the start, as the planning sheets' entry rules allow (`PlanningRules.gs`). A row with days and no times is allowed, as on the sheets, so Undo can put such a row back;
    2.  under the script lock, reads every row again and writes only if each still names the same course and has the days (X or not) and times the page expects. Another course in a row means rows were added or deleted, so the page must reload. Other days or times come back to the page, which shows them;
    3.  changes a day cell only between X and blank, so a Q is never changed. It refuses a row that needs X where the cell has Q or other text, a row with a formula in a cell it would change, and a time cell with text other than TBD. A time cell is written only when its minutes change, so a TBD cell stays TBD unless the row gets a time;
    4.  writes the days, then the start, then the end, because the end's entry rule compares it with the start. Times go in as fractions of a day, with a time format on a cell that had none;
    5.  reads the rows back. If any differs from what was asked (TBD included), or a write fails, it puts every changed cell back and says that nothing was saved. If a cell cannot be put back, the reply names the row and what it should have, and the page asks for a reload;
    6.  records each written row on the Planner changes tab as "Days and times", with the old and new values in words, such as "M/W/F 9:00 AM to 9:50 AM" and "no days, start TBD, end TBD".
-   **Unchanged.** `appsscript.json`. `savePlannerFields` now shares the log code and the reload sentence with `savePlannerMoves`. The rules are not run on the server before a save ("Where the Rules Run").
-   **Tests and speed.** `tests/run.js` checks the Q rule in placements, partners, fixes and the tray; on the server, saves on one and two sheets, the cells written and their order, the Q, TBD, a missing time format, a lowercase x, the log rows, 22 refusals, 3 course conflicts, 3 days-or-times conflicts, a formula, a time typed as text, a busy lock, a read-back that differs, a failed write, a cell that cannot be put back, a failure while reading and a failed log, days with no times, TBD put back by an Undo, a TBD cell left as it is, and TBD that reads back as other text; in the plan, the TBD marks; and in the page, before and after comment stripping, a move, an Undo during a save, a conflict, partners, the TA Save waiting, the tray, a busy lock, a new card, 41 moves in two saves, a reload needed (with a card held, then a fix button), an Undo the server refuses, a failure, no answer, a Q, and the Undo of a TBD row's first placing. The new code was broken in 68 ways, one at a time, and a test failed for each. On the made-up year, a move's placements took 23.2 to 24.1 ms on this branch and 23.5 ms on `main` (three runs each, Node on Ben's Mac).
-   **Rows the entry rules refuse.** In the live plan data read on 14 December 2026, two rows had times the entry rules refuse: ANTH 458 A in Autumn 2026 ended at 1:20 AM, and ANTH 213 in Spring 2028 started at 11:30 PM. Data Check's time rule in `DataCheck.gs` marks such times for fixing. A move of such a row saves, but its Undo would write those times back, so the server refuses it and the card stays where it was saved, with a note that says why. Ben corrected both rows the same afternoon. A read through `/dev` at 14:32 found ANTH 458 A at M/W 11:30 AM to 1:20 PM and ANTH 213 at W/F 11:30 AM to 1:20 PM, and none of the plan's 323 sections with a time outside 7:00 AM to 10:00 PM or an end at or before its start.
-   **Before it goes live.** Nothing here has run on Google's servers. Not yet seen there: that a time written as a fraction of a day reads back as the same minutes (if it does not, the read-back check puts the cells back and every save is refused); that the browser asks before leaving, since the page runs inside Apps Script's frame; and a real pointer and keyboard. The non-owner email check (step 4, question 9) has still not run. After a push, everyone who can open `/dev` saves moves for real. The push needs Ben's go-ahead, and a live check needs a row Ben names: move it, check the cells, the Planner changes row, the Conflict Report and Data Check, then Undo and check the row is as it was.

**Results of the push and the test move, 14 December 2026.** `main` at 03d6658 (PR #40) was pushed to the live project at 14:42 and checked by cloning again: 18 files, none different from `main`; the tests pass on that commit. Schedule Validation and Data Check on the old code (14:42) and the new code (14:43) gave the same rows. The Conflict Report, TA needs, Reader needs and Planner changes CSVs are byte-identical, and the Data Check CSV differs only in its timestamp (3 to fix, 429 to check, after Ben's fixes to the sheets that afternoon). On `/dev` the plan loaded with no error: 323 sections, each with the new `tbd` field (7 with TBD in the start, none in the end). The test row was ARCHY 450 A in Autumn 2027 (row 6 of the ARCHY sheet's 2027-28 tab), whose partner is ARCHY 550 A (row 11); both met T/Th 1:30 PM to 4:20 PM. Through the planner at `/dev`, with events sent by a script in a background tab, this session moved ARCHY 450 A to T/Th 4:30 PM to 7:20 PM at 14:47:09. Four seconds later the page said "Saved to the ARCHY planning sheet: ARCHY 450 A now meets T/Th 4:30 PM to 7:20 PM; ARCHY 550 A now meets T/Th 4:30 PM to 7:20 PM.", and a fresh `getPlannerData` read gave both rows at that time. The script's CSV download then closed the planner tab, and Undo's history with it, so at 14:48:22 a new tab moved ARCHY 450 A back to T/Th 1:30 PM; a fresh read matched the first one. In that tab the move was made again at 14:48:50 and undone with the Undo button at 14:48:56. Both saved, and a fresh read at 14:49:07 matched the first read again. The Planner changes tab gained eight "Days and times" rows, one for each row of the four saves. At 14:49 the Conflict Report, TA needs and Reader needs CSVs were byte-identical to the 14:43 ones, and the Data Check CSV differed only in its timestamp. Now seen on Google's servers: times written as fractions of a day read back as the same minutes (the server's read-back check passed on every save), partners saved in one call, the Undo button's save, and the log rows. Not checked: the time cells as the sheet displays them (the reads give minutes), the browser's question before leaving, a real pointer and keyboard, and the non-owner email check.

### Steps 5 to 10

5.  Read-only grid and rules panel on real data; the editor check arrives in step 4. The brief's year view is proposed for this step.
6.  Editing (drag, tap-tap, "Move to", forgiving typed times), every planning-sheet field (instructor, seats, TAs, readers, room request; adding and removing a section), partners moving together, undo, autosave to the sheet, dismissals and "Ready to submit". Section ids are row positions until now; dismissals need ids that survive added and moved rows.
7.  Ghost cards, the other sub-disciplines' 200-level outlines, the hour-load meter and student-clash shading.
8.  Card details: the enrollment sparkline, once step 3's history store exists, and the notes on each planning sheet's "course change tracker" tab. Details on hover, with the sheet row and the options, came in step 4 ("Fourth part").
9.  AI explanations and typed requests, after the AI service is chosen.
10. Retire the column E highlights and Data Check once the planner covers what they check.

Each step gets its own detailed section here before it starts.

## Research Review

Copied on 13 December 2026 from Ben's Claude doc [Designing a joyful course planner: research review](https://claude.ai/artifact/PXBdNMZZAbSbveVftZvynJ), dated 12 December 2026 and prepared for Ben for UW Anthropology curriculum planning, at the doc's revision 13. The text is unchanged apart from three things: its title and date line are left out, its headings are one level lower, and they are in title case. Where the Design Brief above differs, the brief records Ben's later decision: a dim slot explains itself without hovering, student-clash shading comes from DawgPath co-enrollment, and "Try ideas" mode waits until after the first version.

### The Short Version

Build the planner around direct manipulation: the weekly grid is the plan, every move is checked instantly by a fixed rule engine, every move can be undone, and every warning explains itself in one plain sentence with a suggested fix. Use AI only to explain and suggest, never to check the rules or to decide the plan.

Ten principles follow from the research below:

1. **The plan is the picture.** Courses are cards on a week grid. There is no separate data-entry screen to keep in sync.
2. **Show where a card can go before it lands.** While a card is held, the allowed start times light up and the rest dim.
3. **Feedback within a second, in plain words.** For example: "ANTH 203 has 300 seats, so a two-day class must meet Tue/Thu."
4. **Undo instead of "Are you sure?"** Every move is reversible, with a long history, and saving is automatic.
5. **Must-fix and think-about-it look different.** Hard rules are few, red and named. Soft rules are amber and can be dismissed with a reason.
6. **Suggest, don't just scold.** Each problem offers one to three nearby fixes that change as little as possible.
7. **Never require dragging.** Tap a card, then tap a slot, or choose from a "Move to" menu. This is also a WCAG 2.2 requirement.
8. **Large targets, stable layout, nothing hidden.** No flyout menus, no gestures to discover, no layout that rearranges itself.
9. **Calm, not noisy.** A quiet status line carries the count of problems. Nothing pops up unless the user asks.
10. **Joy comes from the work going well.** The best moment is "All 41 sections fit the rules". Animation and flourish come after that is solid.

### What Exists Today

The best commercial and open-source tools already check rules live and suggest better times, but all are built for registrar offices, and none is available to a single UW department. UW Seattle departments enter their schedule in [Time Schedule Construction](https://www.washington.edu/students/reg/depttools/tsconstr), a form-based system of record with no planning help.

| Tool | Built for | What it does well | Why it doesn't fit us |
|---|---|---|---|
| [Coursedog](https://coursedog.com/products/academic-course-scheduling-software) | Registrars at 400+ campuses | Validates rules as sections are edited; a ["Show Best Times for Students"](https://coursedog.freshdesk.com/support/solutions/articles/48001265031-leveraging-course-demand-projections-in-academic-scheduling) heatmap shades times by how likely they are to clash for students | Campus-wide purchase tied to the student system |
| CourseLeaf Section Scheduler | Registrar teams | Rule-based checks for instructor, room and time clashes; keeps linked and cross-listed sections together ([review](https://gitnux.org/best/academic-scheduling-software/)) | Campus-wide purchase; built on CourseLeaf's own catalog data |
| [UniTime](https://help.unitime.org/course-timetabling) | Central timetabling offices (Purdue and others) | Open source; an interactive solver suggests alternatives that move at most two other classes | Expert interface with many screens and tables; needs a server and a central data model |
| Time Schedule Construction | Every UW department | The official record | Forms only: no grid, no rules, no history |

The lesson to copy is the behaviour, not the product: live rule checks, student-clash shading on the grid, and small suggested fixes.

### What Users of the Leading Tools Praise and Complain About

Users praise live rule checks, a visual grid, seeing several terms at once and having everything in one place. They complain about slowness, learning curves that need formal training, too many clicks and screens, small or hidden controls, and "term roll" copying that brings forward the wrong year and leaves clutter to delete. Published reviews are few (Coursedog has 4 on G2, Series25 about 12), so university training guides and FAQs fill in the picture.

**Best features, and where they are in our plan:**

| Feature | Seen in | In our plan |
|---|---|---|
| Rules checked instantly, with the conflict named | [Coursedog](https://coursedog.com/products/academic-course-scheduling-software) ("instantly validating our rules, and showing the conflicts"); a rule-violation banner in its section builder ([Providence College guide](https://registrar.providence.edu/wp-content/uploads/sites/100/2024/09/Coursedog-Training-Guide.pdf)) | Live rules panel and status line |
| Drag sections onto a time grid | CourseLeaf's Snapper ([UC Davis](https://registrar.ucdavis.edu/node/4401)) | The core loop |
| Several terms side by side | CourseLeaf's Framer shows three terms or a full year ([University of Nebraska Omaha](https://unomaha.edu/registrar/faculty-and-staff/clss/clss-faq.php)) | Year view of all three quarters, plus the two-years-ago guide |
| Copy a past section and edit it before it is saved | CourseLeaf's Framer export arrow ([UNO](https://unomaha.edu/registrar/faculty-and-staff/clss/clss-faq.php)) | "Use this" on a ghost card |
| A heat map of how busy each hour is | CourseLeaf's Visualize ([UNO](https://unomaha.edu/registrar/faculty-and-staff/clss/clss-faq.php)); Coursedog's student-clash map | Hour-load meter and student-clash shading |
| Seeing in real time what is scheduled; all the information in one place | Ad Astra reviews ([Capterra](https://www.capterra.com/p/126017/Astra-Scheduling/reviews/)); Coursedog's linked modules ([G2](https://g2.com/products/coursedog/reviews)) | One screen; card details on demand |
| Cross-listed sections handled as one | [CourseLeaf](https://www.courseleaf.com/articles/essential-academic-scheduling-software-features/) | Joint and withered partners move together |
| A vendor that listens | 25Live and Coursedog reviews | Changes go straight into this repository |

**Worst features, and how our plan avoids them:**

| Complaint | Seen in | How we avoid it |
|---|---|---|
| Slow: "up to 5 minutes" to schedule one event; slow to load | Ad Astra ([Capterra](https://www.capterra.com/p/126017/Astra-Scheduling/reviews/)); Series25 ([G2 summary](https://www.g2.com/products/series25/reviews)) | Rules run in the browser; every move answers within a second |
| Learning curve; training required before access | 25Live ([Capterra](https://www.capterra.ca/software/126015/series25)); 90-minute mandatory CourseLeaf training ([Utah](https://registrar.utah.edu/_pdf/clss-town-hall-presentation.pdf)); training before access ([Miami](https://registrar.miami.edu/_assets/pdf/clss-user-guide.pdf)) | No training: one screen, three tasks, tested with you first |
| Too many clicks, tabs and sites | Workday: five clicks to reach course listings, 13 steps to plan ([Student Life](https://www.studlife.com/forum/2025/03/25/workday-is-bland-basic-and-unappealing)); 25Live: "a lot of tabs", switching between sites | Everything on one screen; any move in one or two actions |
| Intimidating; a button "small and easy to miss" | Ad Astra ([Capterra](https://www.capterra.com/p/126017/Astra-Scheduling/reviews/)) | Large labelled buttons; nothing hidden |
| Hidden information: available rooms not shown after picking a time | Ad Astra ([Capterra](https://www.capterra.com/p/126017/Astra-Scheduling/reviews/)) | Allowed slots light up while a card is held |
| Errors that block saving; checks saved for a Validate step | CourseLeaf ([UNO](https://unomaha.edu/registrar/faculty-and-staff/clss/clss-faq.php)) | Drafts always save; must-fix rules only stop "Ready to submit" |
| Term roll copies last year's like term, leaving sections to delete and some fields lost | [Samford](https://www.samford.edu/departments/files/Registrar/Schedule-Rolling-Process.pdf); [Colorado](https://www.colorado.edu/registrar/media/1864); Coursedog rollover can't preview all section data first ([help](https://coursedog.freshdesk.com/support/solutions/articles/48001202634-rollover-basics)) | Nothing is copied automatically; the two-years-ago plan is a ghost to accept card by card |
| Some edits must be made in another system | CourseLeaf: "features that cannot be edited in this interface" ([UNO](https://unomaha.edu/registrar/faculty-and-staff/clss/clss-faq.php)) | Everything in the planning sheet is editable in the planner |
| Screens that need a manual refresh | UniTime's Assigned Classes list ([UniTime](https://sites.google.com/unitime.org/help48/assigned-classes)) | Live updates everywhere |
| Rigid permissions | 25Live allows one security group per person ([Capterra](https://www.capterra.ca/software/126015/series25)) | Each sub-discipline edits its own courses and sees the others read-only |

### What Research Says About Interactive Scheduling

Twenty years of timetabling research agrees on one pattern: a person makes the decisions, and the software keeps every rule visible, proposes small fixes, and explains its reasons in terms of named rules.

- **Small changes beat new solutions.** Purdue has used UniTime university-wide since January 2007, for about 9,000 classes in 570 rooms ([Müller, Murray and Schluttenhofer](https://icaps07-satellite.icaps-conference.org/demos/1/mms.pdf)). Its "minimal perturbation" approach finds a new timetable that stays as close as possible to the old one ([Müller, Rudová and Barták 2005](https://www.academia.edu/92114614/Minimal_Perturbation_Problem_in_Course_Timetabling)). When a class must move, it suggests options that disturb at most two other classes ([UniTime docs](https://help.unitime.org/course-timetabling)), and keeps a history of changes that can be undone ([system demonstration](https://www.academia.edu/110318693/System_Demonstration_of_Interactive_Course_Timetabling)).
- **Help should be invited, not imposed.** The classic principles of mixed-initiative interfaces say an assistant should weigh the cost of interrupting, ask when unsure, and be easy to call up and dismiss ([Horvitz, CHI 1999](https://dl.acm.org/doi/pdf/10.1145/302979.303030)).
- **Keep must-fix rules few and explain each one by name.** In a 2026 study of 18 people, experts leaned on hard rules such as regulations, budgets and deadlines. They valued a quick list of broken hard rules as a sanity check and ignored star ratings. A broken hard rule hurt satisfaction more than a missed preference ([U-Define](https://arxiv.org/pdf/2605.02765)). The authors advise using hard rules sparingly and explaining violations rule by rule.
- **People ask "why not?"** The question users actually pose is contrastive: why this time rather than that one ([Lerouge et al. 2024](https://onlinelibrary.wiley.com/doi/10.1111/itor.13594)). Trustworthy answers come from the rule checker itself, such as the smallest set of rules that blocks a choice, rather than from free-written text ([Why Not? certificates](https://arxiv.org/pdf/2603.00469)). Production solvers now expose this: [Timefold](https://timefold.ai/blog/timefold-solver-1-4-brings-explainable-score) breaks a schedule's score into each rule and the items that break it, for display in a user interface.
- **Students pay for clashes.** Courses stacked into the same hours force students to postpone required classes. Utah found most classes fall between 9 a.m. and 2 p.m., especially on Tuesdays and Thursdays ([University of Utah](https://academic-affairs.utah.edu/?p=20257)).

### Designing for People Who Don't Like Computers

Reluctant users fail less when every action is visible, immediate and reversible, and when the software takes the blame for problems instead of leaving them feeling it is their fault. The best-measured group is older adults, and the findings carry over to anyone anxious about software.

**What goes wrong.** In Nielsen Norman Group's testing, users 65 and over succeeded on 55% of tasks against 75% for younger users, and were 43% slower. 45% were uncomfortable exploring, they blamed themselves 90% of the time, and they were almost twice as likely to give up ([NN/g](https://www.nngroup.com/articles/usability-seniors-improvements/)).

**What helps:**

- **Direct manipulation.** Show the objects themselves and change them with rapid, small, reversible actions whose effect is visible at once ([Shneiderman 1997](https://www.cs.umd.edu/~ben/papers/Shneiderman1997Direct.pdf)). Because mistakes are easy to reverse, users feel less anxious.
- **Undo, not warnings.** People learn to click past warnings by habit, so the reliable protection is undo ([Raskin](https://alistapart.com/article/neveruseawarning)). It must be deep, covering many steps, or people stop trusting it ([Designed for Use](https://www.oreilly.com/library/view/designed-for-use/9781680501902/f_0180.xhtml)).
- **Large, still targets.** Use big buttons with space between them, avoid pull-down and flyout menus, and never rearrange the layout. Many reluctant users keep written step lists that break when a screen changes ([NN/g](https://www.nngroup.com/articles/usability-seniors-improvements/)).
- **Forgiving input and plain errors.** Accept "10:30", "10.30" and "1030" alike. State the problem simply and make the fix one click.
- **Calm.** Ask for the least attention possible, inform without alarming, and keep routine status at the edge of the screen ([Calm Technology principles](https://calmtech.com/test)).
- **Earned delight.** Animation and witty copy give only surface delight. Deep delight comes when the tool is useful, reliable and easy, and only then are flourishes worth adding ([NN/g, theory of user delight](https://www.nngroup.com/articles/theory-user-delight/)).

### Drag and Drop Done Well

Dragging is the most natural way to move a course on a grid, but it must never be the only way: WCAG 2.2 success criterion 2.5.7 (level AA) requires a simple one-click alternative for every drag ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/dragging.html)). GitHub's accessibility team calls drag and drop a "high-risk pattern" for this reason ([GitHub](https://github.blog/engineering/user-experience/exploring-the-challenges-in-creating-an-accessible-sortable-list-drag-and-drop/)).

**Feedback while dragging.** People need two signals: that the item is picked up, and a preview of what happens if they let go. Drop targets can pull the card in like a magnet, so it need not be placed precisely ([NN/g](https://www.nngroup.com/articles/drag-drop/)). Each target should show whether it is valid or invalid as the card passes over it ([Palantir design guidelines](https://www.palantir.com/docs/foundry/cross-app-interactivity/design-guidelines/)).

**Alternatives that also suit reluctant users:**

- **Tap, then tap.** Tap a card to pick it up, then tap a highlighted slot. W3C cites a task board that does this with a pop-up menu ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/dragging.html)).
- **A "Move to" menu on every card.** Atlassian puts an action menu on each draggable item listing every possible move ([Atlassian](https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines/)). For us, it would list only the start times the rules allow.
- **Type it.** W3C accepts a text box as an alternative to dragging, for example "TTh 10:30".

### Where AI Helps and Where It Doesn't

Current research treats language models as assistants that explain and suggest inside a system where a solver or rule checker guarantees correctness, not as solvers themselves. A 2025 evaluation of LLMs on a standard university timetabling benchmark concluded they work best as assistants in a human-in-the-loop system ([IAJIT manuscript](https://www.ejmanager.com/mnstemps/259/259-1756264260-REV.pdf)). Work on other scheduling problems frames them the same way, as explainable co-pilots for hybrid human and solver systems ([Sharma and Kunkel 2025](https://arxiv.org/pdf/2511.11612)).

The pattern that works splits the job. In [TRACE-cs](https://arxiv.org/abs/2409.03671v2), a course-scheduling system, logic encodes the rules and produces explanations that are provably correct. The language model only reads the user's question and rewrites the logical answer in plain English.

| Good uses for us | Uses to avoid |
|---|---|
| Turn a rule violation into one friendly sentence | Deciding whether a rule is broken |
| Answer "why can't ARCHY 469 go on Friday?" from the rule engine's result | Moving cards without the user seeing and accepting it |
| Read a request like "move 203 to Tue/Thu mornings" and show it as a preview to accept or reject | Generating the whole year's plan unseen |
| Summarise the year's changes for the chair or the Time Schedule Office | Anything that must be exactly right, such as room exemptions or block times |

For "find me a slot" suggestions, a real solver is the right tool. Google's CP-SAT solver has repeatedly won gold medals in the MiniZinc constraint programming challenge ([Wikipedia](https://en.wikipedia.org/wiki/OR-Tools)), and it can now run inside a web browser ([or-tools-wasm](https://feedbagel.com/post/show-hn-solving-complex-optimization-problems-with-google-or-tools-in-browser)). A department-sized problem of about 120 sections a year is small enough for simple search inside the rule engine, so a solver can wait.

### What This Means for Our Planner

The planner should be one screen: a week grid for the chosen quarter, a tray of courses waiting to be placed, and a quiet rules panel, with the planning sheet saved automatically behind it.

**The core loop, for every move:**

1. Pick up a card by dragging it, or by tapping it once.
2. The start times allowed by the block schedule and day patterns light up; the rest dim. Hovering a dim slot says why, in one line.
3. Drop or tap the slot. The card snaps into place and the planning sheet saves.
4. Within a second the status line updates, for example "2 things to look at".
5. Each item reads as one sentence with one to three fix buttons, such as "Move to Tue/Thu 10:30".
6. Undo is always on screen and steps back through the whole session.

**Design decisions:**

- **Cards** show course, title, instructor and seats in at least 16-point type, coloured by course level. A small badge shows the count of problems on that card.
- **Two levels only.** Must-fix rules, such as the block schedule, day patterns and room double-booking, are red and named. Everything else, such as repeats, upper-division overlaps and prerequisite order, is amber and can be marked "OK, intended" with a short reason the app remembers.
- **Student-clash shading.** As in Coursedog, an optional layer shades each hour by how many likely student clashes it would cause, from the department's own overlap rules.
- **Details on demand.** Opening a card shows the enrollment history chart, when it was last offered and its usual cycle, prerequisites in both directions, and its change-tracker notes. Nothing opens by itself.
- **No modal dialogs, no hidden gestures, no moving layout.** Every action is a labelled button large enough to hit easily.
- **A practice copy.** A "Try ideas" mode works on a copy of the plan, so experiments never touch the real sheet until accepted.
- **Celebrate completion, quietly.** When every section is placed and no must-fix rule is broken, the status line turns green and says so. That is the moment worth a small animation.

**Across sub-disciplines and years:**

- **Each sub-discipline plans its own courses.** ANTH, ARCHY and BIO A each move only their own cards.
- **The other sub-disciplines' 200-level courses show on the same grid** as read-only outlines labelled by prefix, because they are required for the major. In the 2027-28 plans there are 21 such offerings (ANTH 10, ARCHY 6, BIO A 5), about seven a quarter, so the overlay stays light. While a 200-level card is held, slots that would overlap another sub-discipline's 200-level course carry a small marker, and placing it there raises an amber "major requirement overlap" note, the same rule as the Conflict Report's 200-level check.
- **The plan from two years ago is a drafting guide.** When drafting a new year, the plan from two years earlier (2025-26 when drafting 2027-28) shows as faint ghost cards in their old slots. "Use this" copies one into the draft, editable before it lands; "Use all" copies them all in one step that can be undone. Nothing is copied automatically.
- **Why two years back, with last year one switch away.** Across the five plans from 2023-24 to 2027-28, about 62% of each year's courses had also been planned two years earlier, and about 61% the year before. About one course in five (12 to 21%) appeared two years earlier but not the year before. Those are the courses that a usual "copy last year" would miss. A switch shows last year's plan as the ghost instead.

**To test with you before building far:** a clickable prototype with the 2027-28 ARCHY plan, tried for 20 minutes on three real tasks: place a new course, fix a block-schedule problem, and undo a mistake.

### Sources

Scheduling tools and timetabling research

- [Coursedog: academic scheduling](https://coursedog.com/products/academic-course-scheduling-software) and [help article on student-clash heatmaps](https://coursedog.freshdesk.com/support/solutions/articles/48001265031-leveraging-course-demand-projections-in-academic-scheduling)
- [CourseLeaf Section Scheduler, third-party review](https://gitnux.org/best/academic-scheduling-software/)
- [UniTime: course timetabling](https://help.unitime.org/course-timetabling) and [suggestions screen](https://help.unitime.org/suggestions)
- [Müller, Murray and Schluttenhofer: University course timetabling and student sectioning system (ICAPS 2007)](https://icaps07-satellite.icaps-conference.org/demos/1/mms.pdf)
- [Müller, Rudová and Barták: Minimal perturbation problem in course timetabling (2005)](https://www.academia.edu/92114614/Minimal_Perturbation_Problem_in_Course_Timetabling)
- [System demonstration of interactive course timetabling](https://www.academia.edu/110318693/System_Demonstration_of_Interactive_Course_Timetabling)
- [UW Time Schedule Construction](https://www.washington.edu/students/reg/depttools/tsconstr)
- [University of Utah: hidden costs of a stacked schedule](https://academic-affairs.utah.edu/?p=20257)

Interaction design and accessibility

- [Horvitz: Principles of mixed-initiative user interfaces (CHI 1999)](https://dl.acm.org/doi/pdf/10.1145/302979.303030)
- [Shneiderman: Direct manipulation for comprehensible, predictable and controllable user interfaces (1997)](https://www.cs.umd.edu/~ben/papers/Shneiderman1997Direct.pdf)
- [NN/g: usability for seniors](https://www.nngroup.com/articles/usability-seniors-improvements/)
- [NN/g: drag and drop](https://www.nngroup.com/articles/drag-drop/)
- [NN/g: a theory of user delight](https://www.nngroup.com/articles/theory-user-delight/)
- [Raskin: Never use a warning when you mean undo](https://alistapart.com/article/neveruseawarning)
- [Designed for Use: let users undo their actions](https://www.oreilly.com/library/view/designed-for-use/9781680501902/f_0180.xhtml)
- [Calm Technology principles](https://calmtech.com/test)
- [W3C: Understanding SC 2.5.7 Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging.html)
- [Atlassian: accessible alternatives to drag and drop](https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines/)
- [GitHub: challenges in an accessible sortable list](https://github.blog/engineering/user-experience/exploring-the-challenges-in-creating-an-accessible-sortable-list-drag-and-drop/)
- [Palantir: drag and drop design guidelines](https://www.palantir.com/docs/foundry/cross-app-interactivity/design-guidelines/)

AI, solvers and explanations

- [U-Define: user workflows for hard and soft constraints in LLM-based planning (2026)](https://arxiv.org/pdf/2605.02765)
- [Evaluating the efficacy of LLMs as autonomous solvers for university course timetabling (IAJIT manuscript, 2025)](https://www.ejmanager.com/mnstemps/259/259-1756264260-REV.pdf)
- [Sharma and Kunkel: LLMs for workload mapping and scheduling (2025)](https://arxiv.org/pdf/2511.11612)
- [TRACE-cs: explainable course scheduling using LLMs and logic](https://arxiv.org/abs/2409.03671v2)
- [Lerouge et al.: user-centred contrastive explanations for workforce scheduling](https://onlinelibrary.wiley.com/doi/10.1111/itor.13594)
- [Why Not? Solver-grounded certificates for explainable mission planning](https://arxiv.org/pdf/2603.00469)
- [Timefold Solver: explainable score](https://timefold.ai/blog/timefold-solver-1-4-brings-explainable-score)
- [OR-Tools (Wikipedia)](https://en.wikipedia.org/wiki/OR-Tools) and [or-tools-wasm](https://feedbagel.com/post/show-hn-solving-complex-optimization-problems-with-google-or-tools-in-browser)

User reviews and university guides

- [Capterra: Ad Astra reviews](https://www.capterra.com/p/126017/Astra-Scheduling/reviews/)
- [Capterra Canada: Series25 reviews](https://www.capterra.ca/software/126015/series25) and [G2: Series25 reviews](https://www.g2.com/products/series25/reviews)
- [G2: Coursedog reviews](https://g2.com/products/coursedog/reviews)
- [Providence College: Coursedog training guide](https://registrar.providence.edu/wp-content/uploads/sites/100/2024/09/Coursedog-Training-Guide.pdf)
- [Coursedog help: rollover basics](https://coursedog.freshdesk.com/support/solutions/articles/48001202634-rollover-basics)
- [CourseLeaf: five essential features most scheduling systems get wrong](https://www.courseleaf.com/articles/essential-academic-scheduling-software-features/)
- [UC Davis: CLSS](https://registrar.ucdavis.edu/node/4401)
- [University of Nebraska Omaha: CLSS FAQ](https://unomaha.edu/registrar/faculty-and-staff/clss/clss-faq.php)
- [University of Utah: CLSS town hall](https://registrar.utah.edu/_pdf/clss-town-hall-presentation.pdf)
- [University of Miami: CLSS user guide](https://registrar.miami.edu/_assets/pdf/clss-user-guide.pdf)
- [University of Colorado: new term class roll notes](https://www.colorado.edu/registrar/media/1864)
- [Samford University: schedule rolling process](https://www.samford.edu/departments/files/Registrar/Schedule-Rolling-Process.pdf)
- [Student Life (WashU): Workday is bland, basic, and unappealing](https://www.studlife.com/forum/2025/03/25/workday-is-bland-basic-and-unappealing)
- [UniTime: Assigned Classes](https://sites.google.com/unitime.org/help48/assigned-classes)
- Planning sheets for ANTH, ARCHY and BIO A, 2023-24 to 2027-28 (two-year cycle figures)
