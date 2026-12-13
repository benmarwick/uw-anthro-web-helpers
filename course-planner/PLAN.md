# Course Planner: Design Brief and Build Plan

Started on 12 December 2026. This file is the planner's design brief and build plan. The rules themselves, with their levels, are in [`RULEBOOK.md`](RULEBOOK.md). The research behind the design is in Ben's Claude doc [Designing a joyful course planner: research review](https://claude.ai/artifact/PXBdNMZZAbSbveVftZvynJ) (private to Ben). Ben made the decisions here on 12 December 2026. Step 2 can start now; its switch-over waits for the readers-column migration on the live sheets.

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

- **Cards** show course, title, instructor and seats in type of at least 16 points, coloured by course level, with a badge counting that card's problems.
- **Card details** open only on request: enrollment history, when the course was last offered and its usual cycle, prerequisites in both directions, Gen Ed and major options, and change-tracker notes.
- **Other sub-disciplines.** Each sub-discipline moves only its own cards. The other sub-disciplines' 200-level courses show as read-only outlines labelled by prefix. While a 200-level card is held, slots that would overlap one show a small marker (rule O1).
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

**"Try ideas" mode**, experiments on a copy of the plan that touch the sheet only when accepted, waits until after the first version.

## Architecture

Ben chose on 12 December 2026 to build the engine and the planner in the forecast's Apps Script project (`curriculum-forcast-public-page/`), where the `Ref_GenEd` and `Ref_Options` tabs already are.

### Files

| File | Contents |
|----|----|
| `Rules.gs` | The rule engine: every rule inside one function, `planRules_`, with no Apps Script calls |
| `PlanModel.gs` | Builds the plan the planner page reads, from the planning sheets, `Ref_Options`, `Ref_GenEd` and the Settings tab (step 4) |
| `Planner.gs` | The functions the planner page calls: read the plan, write a move, dismiss a note, mark a year ready |
| `Planner.html` | The planner page, served by `doGet` in `Code.gs` at `?page=planner`, as `?page=schedule` serves the schedule page now |
| `tests/run.js` | Tests for every rule, the plan model and the write-back |

`tests/run.js` already loads every `.gs` file into one Node sandbox and refuses a function defined twice, so `Rules.gs` is tested the same way as the current scripts.

### Where the Rules Run

In both places. The page runs the rules on every move, so feedback needs no round trip to the server. The server runs them again before every save, and for the Conflict Report and Data Check. One copy of the code serves both: every rule and helper is inside one function, `planRules_`, and `doGet` writes its source into the page (`Function.prototype.toString`, which the V8 runtime supports). Tables such as the allowed start times are therefore written inside `planRules_` instead of as top-level constants. `Rules.gs` uses no Apps Script service and nothing from another file. A test evaluates the source of `planRules_` in an empty context and checks that it gives the same results as on the server. Step 4 confirms that this way of sending the code works in a deployed page.

### The Plan the Engine Reads

One object for a year, built on the server and sent to the page: every section of every prefix in the three quarters, plus the years before and after for the sequence rules (S1 to S5) and the ghost cards. A section is plain JSON, so it can travel to the page: quarter, year, prefix, number, section letter, title, instructor, credits, TAs, readers, enrollment and limit, days, start and end times in minutes after midnight, room, linked courses, and its sheet and row. Until the planner exists, the Conflict Report and Data Check each build sections from the sheets they already read (the forAdmin tabs for the Admin year, and the planning sheets for every Dashboard year), so their output does not change; `PlanModel.gs` brings these together for the planner. Option and Gen Ed lists come from `Ref_Options` and `Ref_GenEd`. Columns are found through `PLAN_COLS_` in `Settings.gs`, the column map the readers-column work added.

### Rule Results

Each rule takes sections (and settings where it needs them) and returns results. A result is `{ key, level, rule, quarter, subject, message, detail, value, sections, fixes }`; `subject`, `detail` and `value` are the text the Conflict Report and Data Check have always shown, so their rows stay the same. The Data Check writes every result as a Check row whatever its level, so L2, a must-fix rule in the planner, stays a Check row there. `key` identifies the result across runs, so a dismissal can find it again: the rule number plus what the result is about, such as the sections for O2, the option and course for C1, the quarter and Gen Ed code for C2, or the hour for P3. `level` is `must` or `think`, `rule` the rulebook number (P1, O4 and so on), `message` one plain sentence, `sections` the cards it concerns (possibly none), and `fixes` up to three proposed moves, each a change the planner can preview and apply.

### Who Can Change the Plan

The forecast web app runs as its owner and is open to anyone with a UW NetID (`appsscript.json`: `executeAs` `USER_DEPLOYING`, `access` `DOMAIN`). Any visitor can call a public server function from the browser console. `requireDirectRun_` in `Settings.gs` therefore refuses every change made from a web page. The planner must change sheets from a web page, so its write functions need their own check.

Only editors and owners of the planning sheets may open the planner. Every planner function, reading or writing, refuses anyone else, and the page shows them a short "no access" message. An editor of one planning sheet may change only that sheet's courses and sees the others read-only. Every planner function reads the signed-in email (`Session.getActiveUser().getEmail()`, as `requireDirectRun_` does) and refuses unless that email is among the sheet's editors (`Spreadsheet.getEditors()` and `getOwner()`). The check runs on the server for every call, whatever the page shows. Step 4, the first deployed planner page, confirms that the signed-in email reaches the script for a visitor other than the owner, and that these calls work under the project's current permissions. If they need the Drive permission, Ben approves the script again.

### Writing to the Planning Sheets

Each move writes one row in one planning sheet under `LockService`. Before writing, the planner checks that the row still has the values it read. If someone has edited the sheet directly in the meantime, the planner reloads that row and says so; it does not overwrite.

### Dismissals and "Ready to Submit"

Both are kept on a **Planner notes** tab in the forecast spreadsheet, which Set up creates if it is missing.

- **A dismissed think-about-it note** is one row: rule, the sections it concerns, the reason, who and when. The note stays dismissed while those sections keep the days, times and rooms they had; a move that changes them brings it back. A note about no section (C1, C2, P3, S4, S5) stays dismissed until its plan year ends.
- **"Ready to submit"** works only when no must-fix rule is broken. It records the prefix, year, who and when, and the planner and forecast show the year as ready. Nothing is sent to anyone. A change after that keeps the record and shows "changed since marked ready", with who made the change.

## Build Plan

The steps follow the handoff's build order, with AI added as step 9. Step 1, the rulebook, is done. The readers-column code is merged (PR #17), so the rules are ported once, onto the new column positions. Its migration on the live sheets (the handoff's checklist) must run before step 2's switch-over, because the switch-over compares live output.

### Step 2: Rule Engine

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
-   A **Co-enrollment** tab follows in the third pull request. DawgPath data is for UW NetID holders only, so no page-safe function returns it until the planner's editor check exists (step 5).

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

`Planner.html` on the step 2 engine, with the real 2027-28 ARCHY plan. Moves are kept in the browser only; nothing is written to the sheet. Ben tries it for 20 minutes on three tasks: place a new course, fix a block-schedule problem, undo a mistake. Findings go into this file before step 5, and step 5 builds on the same page.

### Steps 5 to 10

5.  Read-only grid and rules panel on real data, with the editor check.
6.  Editing (drag, tap-tap, "Move to", typed times), undo, autosave to the sheet, dismissals and "Ready to submit". Section ids are row positions until now; dismissals need ids that survive added and moved rows.
7.  Ghost cards, the other sub-disciplines' 200-level outlines and student-clash shading.
8.  Card details, including the notes on each planning sheet's "course change tracker" tab.
9.  AI explanations and typed requests, after the AI service is chosen.
10. Retire the column E highlights and Data Check once the planner covers what they check.

Each step gets its own detailed section here before it starts.
