# Handoff: curriculum forecast checks and the course planner

Written at the end of a Claude session on 12 December 2026 so the work can continue in Claude Code on another machine, and updated by a second session the same evening. Read this file first, then this folder's `README.md`. Delete this file once its checklist is done and the planner has its own folder and plan.

Ben is the department's only scheduler. ANTH, ARCHY and BIO A plan independently, on a two-year cycle.

## Where things stand

| What | State |
| --- | --- |
| Repeat reminders (blue and purple highlights on column E; Data Check "Also planned…" rows) | Merged to `main` in PR #10; live |
| Conflict Report and the Learning Spaces Policy (110-minute classes at 1:30, Day Pattern Violation, Hour Distribution Over Cap) | Merged to `main` in PR #11; live |
| Classes in non-general-assignment rooms exempt from those checks | Merged to `main` in PR #12; live |
| Data Check, entry rules and TA needs accept `TBD`, readers and placeholder course numbers; TA needs reads the next academic year | Merged in PRs #13 and #14; live |
| Live forecast Apps Script project | Pushed from `main` at 471c93f (PR #34, "No wither/Joint b/w" notes) at 11:49 on 14 December 2026, checked by pulling again (18 files, none different). Before that: 4d88207 (PR #33, the planner's trial feedback) at 11:22 the same day, 2585bff (PR #32, the planner grid) at 21:19 on 13 December 2026, 50fa755 (PR #30) at 20:31, 3640422 (PRs #28 and #29, the planner's plan) at 20:25, and 99ab766 (PRs #22, #26 and #27) at 19:38. The web page is still deployment version 43, made from `main` at 3987942 (see "The student page" below); the planner is seen only at the `/dev` address |
| Template Apps Script project | Pushed from `main` at b7e6d06 at 14:54 on 13 December 2026, after the live checks below passed; checked by pulling into an empty folder. Not pushed since: PRs #22, #26, #27, #29, #30, #32, #33 and #34 are on the live project only |

### Checklist

- [x] Merge the `planner-handoff` PR (PR #12).
- [x] `clasp push` to the live forecast project (script ID `17bpseHvSyMrxPUXpaum4eUBS2DK6Z24e2bc7DIS-vPEK2Q3NqcdQTHvb`).
- [x] In the live forecast: **Run Schedule Validation** and **Run Data Check** (Ben, 12 December 2026; Data Check at 18:53: 33 Fix rows, 426 Check rows). Whether **Apply entry rules** was run is not confirmed; it runs again in the next item.
- [x] ANTH 203, Winter 2028 (M/W, 300 seats): **keep as planned** (Ben).
- [x] Repeat reminders: **keep purple on every consecutive-year repeat**, no exemption list (Ben).
- [x] Other rooms (Burke `BRK`, LSB 401, RAI 230): first **not added**, then, after seeing that four block flags are in them, **added** (Ben). Enter `DEN 313, DEN 403, DEN 410, BRK, RAI 230, LSB 401` in the setup form's Advanced section when running Set up below; 17 sections of 2026-27 are then exempt instead of 12, and the Conflict Report should show 11 Block Policy Violations instead of 15. UW's classroom directory had no room page for any of them: DEN 313 and LSB 401 returned empty pages, RAI 230 and BRK 101 returned server errors, while a general-assignment room such as DEN 256 has a full page. That suggests, but does not prove, that they are not general-assignment. Four of the 15 Block Policy Violations below are in these rooms (see Findings).
- [x] Merge the `data-check-tbd-readers-placeholders` PR (#13), `clasp push` it to the live project, then in the live forecast run **Forecast setup → Set up** (writes the TA needs readers list), **Apply entry rules** and **Run Data Check**. Expected Data Check: 7 Fix rows (ANTH 458 AU 2026 and ANTH 213 SP 2028 times, the `"ANTH "` prefix on ANTH 303, ANTH 369 and ANTH 307 days), 433 Check rows, and ANTH 483 (AU 2027, 1 reader) in the readers list at TA needs R4, unless the sheets change first.
- [x] After the TA needs fix (PR #14) is live: run **Set up** once more and check that TA needs shows 2027-28 again (A to K as before Set up first ran, 28 course rows) and that the readers list shows ANTH 483, AU 2027.
- [x] Then push to the template (`12ykqEKiXTk1nImURrisDVhwfTGQwRdUOcNSEnw8MKUsO7aUaCTeHKCtJ`). See "Notes for Maintainers" in the README; scripts are `.js` in a clasp clone.
- Results on 12 December 2026, read from the live sheet: Data Check 7 to fix and 433 to check; Conflict Report 11 Block Policy Violations; TA needs A to P identical to before the first Set up run (28 rows, 2027-28); readers list ANTH 483, AU 2027, 1 reader.
- [ ] Ask the Time Schedule Office (times@uw.edu) to confirm the policy details below, which date from 2017 (not done; Ben did not ask for a draft).

### The # Readers column (third session, 12 December 2026)

Ben asked for a **# Readers** column right after **# TAs** wherever it is relevant, with the reader counts moved out of "# TAs", and for readers to be listed on a new **Reader needs** tab instead of TA needs. His answers: the counts are text in "# TAs" (`1 reader`); the column goes on every tab from 2026-27 on in all three planning sheets and the planning template; Reader needs follows the next academic year, like TA needs, with totals; each planning sheet is backed up first. The plan was `readers-column-plan.md`, deleted once the migration was done; the code was merged in PRs #17 and #21 and ran on the live sheets on 13 December 2026.

Read from the live sheets (xlsx exports through Ben's browser, 12 December 2026), the dry run should move three values: ANTH 2026-27 rows 5 and 19 and ANTH 2027-28 row 22, each `1 reader`. No in-scope tab has a # Readers column of its own; BIO A 2026-27 K51 holds a single space, which counts as blank. No cell formula, highlight rule, validation rule or named range in the forecast or the planning sheets reads columns L to T by letter apart from each overlap checker's A5, which is identical in all three sheets and the template and which the migration rewrites. ARCHY's options tally reads only B and E. The rewritten A5 finds columns by heading: on every tab from 2013-14 to 2027-28 except ANTH 2015-16 to 2023-24, BIO A 2015-16 to 2023-24 and ARCHY 2014-15 to 2023-24 it picks the same columns as the old letters; on those older tabs the old letters read the wrong columns (Enrollment as Mon, for example) and the heading lookup reads the right ones. A heading it cannot find falls back to the old letter.

- [x] Ben reviews and merges the `readers-column` PR (#17).
- [x] Rehearse on copies: make a copy of the forecast and of one planning sheet, point the copy's Settings tab at the copied planning sheet, push the branch to the copy's script, run **Add # Readers column**, and check: the dry run text, the backup's contents (notes, rules and highlights copied?), the moved values, the overlap checker grid for 2026-27, 2027-28 and one older tab, the Reader needs tab and its totals, and that a year with no readers shows None rather than an error. Done on copies of the forecast, all three planning sheets and the template (12 December 2026). The dry run, backups, moved values, overlap checker grids, TA needs, Reader needs (ANTH 483, AU 2027, 1), the second run ("No columns to change") and the template run (AF to L) all came out as expected. The rehearsal found two faults, fixed on branch `readers-rehearsal-fixes`:
  - With no readers, the Reader needs totals showed #VALUE! (QUERY rejects `SUM` on a column with no numbers, an error IFNA does not catch). They now show None.
  - The forAdmin tabs keep their cell formats by position, so after the planning sheets gained column L the times landed in a column formatted as `0`. Schedule Validation then read those times as plain numbers and dropped 26 Upper-Level and 2 200-Level rows in AU 2026. Setup now adds a column after # TAs on a forAdmin tab still in the old layout (Enrollment in M), and the validation also reads a plain day fraction as a time. With the fix the copy's Conflict Report (164, 11, 6) and Data Check (7 Fix, 433 Check, 481 rows) match the live ones row for row.
- [x] Before the live run, save the Conflict Report (164 Upper-Level Overlap, 11 Block, 6 200-Level), Data Check (7 Fix, 433 Check) and TA needs A to P. Saved on 13 December 2026 at 13:41, before any push, as CSV exports of the three tabs and an xlsx export of the whole forecast; the counts were as listed.
- [x] In one sitting (after the push, Set up refuses to run, Data Check skips the tabs and the Conflict Report loses its room exemptions until the migration has run): `clasp push` to the live project, run **Admin Tools → Add # Readers column**, then **Run Schedule Validation** and **Run Data Check**. Expected: the same Conflict Report rows and TA needs A to P; Data Check with the same Fix rows; Reader needs listing ANTH 483 (AU 2027, 1). Done on 13 December 2026 with commit 17aa51a (PR #21 alone; Ben chose to push the rule engine separately, next item):
  - The dry run listed the three expected moves. The run backed up the three planning sheets, moved the values, rewrote each overlap checker's A5 and added the forAdmin columns, then stopped with "Service Spreadsheets timed out" while writing its log (`writeReadersLog_`), so the rebuild had not finished (Reader needs was empty) and the log of the first run was lost. A second run found nothing to move ("No columns to change") and rebuilt the forecast and the entry rules; its log rows are on the "Readers migration log" tab.
  - Backups made by the first run, at 13:43, in Ben's Drive: ANTH `1h0v3JPDQSZDIGJYIeiLIB0EyfjzkL36aZ7iBtM1RpCg`, BIO A `11TVgQPAQ7OoDsa1AU0PPlnFKFkIN7ISl2fjQmxW4Dd8`, ARCHY `13pvrb7swXi19FlxjrktgHHh8U9WjFaXE7b7WjOqtAl0`.
  - Results: the Conflict Report CSV is byte-identical to the saved one (164, 11, 6); Data Check differs only in its timestamp (7 Fix, 433 Check); TA needs A to Q are identical (36 TAs) and the old readers list in R to X is gone; Reader needs lists ANTH 483, AU 2027, 1 reader, with totals of 1. The forAdmin tabs have the new layout and their times still read as times.
- [x] Push to the template project and run **Add # Readers column to the planning template** in the same sitting, because "Make one for me" copies the template. Done on 13 December 2026: the column moved from AF to L (Enrollment in M, Enrollment notes in AG) and A5 was rewritten; backup `12veQK15oSWo2Ib78cPRh_62OaxKJXfhcKmzK8TuR7C4`. The template project runs `main` at 170167f.
- [x] Delete `readers-column-plan.md` when this is done.
- [x] **Rule engine switch-over** (`course-planner/PLAN.md`, step 2), only after the readers migration above: save the live Conflict Report and Data Check output, merge the `rule-engine` pull request, `clasp push` from `main`, run **Run Schedule Validation** and **Run Data Check** again, and check that every row is the same. Done on 13 December 2026: the output after the readers push (17aa51a) was saved, `main` at 170167f (PR #19 merged) was pushed, and both checks ran again. The engine was the only change between the two runs. The Conflict Report CSVs are byte-identical (164, 11, 6) and the Data Check CSVs differ only in the timestamp (7 Fix, 433 Check); the session working on the rule engine compared them independently and agreed.
- [x] **PR #20** (O2 by major option; O3, O4, O5, C1 and C2 in the engine only), pushed to the live project at 14:52 on 13 December 2026 by the session working on the rule engine, with Ben's go-ahead. Ben had first put the new phrases in Settings B29 to B31 and run `runFullUpdate`; the live `Ref_Options` tab then matched the expected one row by row (242 rows; 5 Core, 38 Reqd and 207 Aprvd flags). A run on the old code at 14:51 matched the 14:02 run. After the push the Conflict Report has 7 Upper-Level Overlap rows instead of 164, all SP 2027 and all ASCI, each one of the old rows; its 11 Block Policy Violation and 6 200-Level Conflict rows are unchanged and in the same order, and Data Check is unchanged (7 Fix, 433 Check).

- [x] **Planner page check** (`course-planner/PLAN.md`, step 4, PRs #26 and #27), pushed to the live project at 19:38 on 13 December 2026 with Ben's go-ahead. The first push was refused ("A file with this name already exists in the current project: Planner") and changed nothing, as a fresh clone showed. Schedule Validation and Data Check on the old code (19:33) and the new code (19:39) gave the same rows; the Data Check CSVs differ only in the timestamp. `/dev?page=planner`, opened as Ben, passed both engine checks and named his address; the results are in the plan. The colleague test (second deployment) was skipped for now.
- [x] **Planner, second part** (`placements`, `suggestFixes`, `PlanModel.gs`; PR #29), pushed to the live project at 20:25 on 13 December 2026 with Ben's go-ahead. The Conflict Report and Data Check gave the same rows before (20:25) and after (20:26). `/dev?page=planner&prefix=ARCHY` read the real plan; the counts and times are in the plan ("Results of the second push"). It found that `google.script.run` drops null fields.
- [x] **Planner grid** (step 4's third part, PR #32), pushed to the live project at 21:19 on 13 December 2026 with Ben's go-ahead. The Conflict Report CSV was byte-identical before (21:18) and after (21:19), and the Data Check CSV differed only in its timestamp. The grid drew at `/dev?page=planner&prefix=ARCHY`, and `&check=1` still serves the page check; results in the plan (step 4, "Results of the grid push"). Not checked by that session: the lit and dim cells while a card is held, scrolling and the focus ring.
- [x] **Planner trial feedback** (step 4's fourth part, PR #33): option tags, markers and summary; card details on hover; Remove, Put back and Back to the tray. Pushed to the live project at 11:22 on 14 December 2026 with Ben's go-ahead. The Conflict Report CSV was byte-identical before (11:22) and after (11:23), and the Data Check CSV differed only in its timestamp. In the live planner, the tags, the options block, the details box, Remove and Put back worked; what a background tab could not check is listed in the plan (step 4, "Results of the trial-feedback push").
- [x] **"No wither/Joint b/w" notes** (step 4's fifth part, PR #34): Ben's rule that the courses such a Joint/Withered note names can start at the same time. Pushed to the live project at 11:49 on 14 December 2026 with Ben's go-ahead. The Conflict Report CSV was byte-identical before (11:48) and after (11:49). Besides its timestamp, the Data Check CSV changed only as predicted: "433 to check" became 431, the count of "Linked course starts at a different time" went from 4 to 2, and the rows for AU ARCHY 469 A and SP ARCHY 491 A are gone. The planner shows 4, 4 and 4 to fix (plan, step 4, "Fifth part"). Two other kinds of note, "concurrent reg with" and "share TA", still wait for Ben's rule.
- [x] **Spinner, shorter card details and catalog pairs** (step 4's sixth part, PR #36): Ben's comments of 14 December 2026. An undergraduate and a graduate course of one prefix with one UW catalog title (ARCHY 450 and 550) meet together in the rules; the titles come from the Title column of `Ref_GenEd`. Pushed to the live project at 12:27 on 14 December 2026 with Ben's go-ahead. The Conflict Report CSV was byte-identical before (12:26) and after (12:27), the Data Check CSV differed only in its timestamp, and the planner showed 4, 4 and 4 to fix. With Ben's go-ahead, `runFullUpdate` then ran from the script editor at 12:45, after `Ref_GenEd` and `Ref_Options` were exported. `Ref_Options` came back byte-identical and `Ref_GenEd` gained its Title column. After the update the Conflict Report CSV is byte-identical, the Data Check CSV differs only in its timestamp, and the planner shows 2, 4 and 3 to fix: exactly the four predicted results are gone (plan, step 4, "Results of the push and the catalog update"). The Autumn 2027 Joint/Withered cells of ARCHY 450 A and ARCHY 550 A name ARCHY 570 A and ARCHY 469 A; Ben is to check them.
- [x] **The null fix and the server's time split** (PR #30), pushed at 20:31 with Ben's go-ahead. Reports unchanged again. The server takes 4.8 to 6.4 s, about 4 s of it reading the planning sheets (plan, "Third push").
- [x] **Editing # TAs and # Readers** (step 6's first part, PR #38): a picked-up card's panel saves its # TAs and # Readers to its planning sheet through `savePlannerFields`, which checks the editor, the row's course and the numbers the page read under the script lock, and records each change with the editor's email on a new Planner changes tab of the forecast spreadsheet. Moves still save nothing. Pushed to the live project at 13:24 on 14 December 2026 with PR #37; the Conflict Report, TA needs and Reader needs CSVs were byte-identical before (13:23) and after (13:24), and the Data Check CSV differed only in its timestamp. Ben's test row, ARCHY 208 A (SP 2028, row 42 of the ARCHY 2027-28 tab), went from 1 TA to 0 and back through the planner; the Planner changes tab has both rows, TA needs followed each change, and at 13:27 every report matched the 13:23 one again (plan, step 6, "Results of the push and the test save"). The non-owner email check has still not run.
- [x] **Saving moves** (step 6's second part, PR #40; Ben chose autosave on 14 December 2026): each change to a card's days or times, with its partners, Undo and Redo, is saved to the planning sheets through `savePlannerMoves`, which checks every row under the script lock before writing any, never changes a Q (quiz-section day), reads the cells back and puts them back if they differ, and logs each row on the Planner changes tab. Pushed to the live project at 14:42 on 14 December 2026 with Ben's go-ahead; the Conflict Report, TA needs, Reader needs and Planner changes CSVs were byte-identical before (14:42) and after (14:43), and the Data Check CSV differed only in its timestamp. The test row was ARCHY 450 A (AU 2027, row 6 of the ARCHY 2027-28 tab) with its partner ARCHY 550 A (row 11): moved from T/Th 1:30 PM to 4:30 PM and back, once by a second move and once with the Undo button. Each save changed both rows, a fresh read matched the first after each return, the Planner changes tab has eight rows, and at 14:49 every report matched the 14:43 one (plan, step 6, "Results of the push and the test move"). Not checked: the time cells as the sheet displays them, the browser's question before leaving, and the non-owner email check.
- [ ] **Saving removals and new courses** (step 6's third part, branch `planner-save-rows`; Ben chose on 14 December 2026 to clear a removed row and to add a new course below the tab's last course row): `savePlannerRow` clears a removed card's row from column B, keeping its cells in the script properties for Put back, writes them back on Put back, Undo or Redo, and writes a new course's row with TBA as the instructor. A removal can be undone only in the session that made it; after a reload, the Planner changes tab lists what the row had. Merged as PR #42, pushed at 16:35 on 14 December 2026 and tried on two courses the planner added (plan, step 6, "Results of the push and the test rows"). The test found that Put back below the tab fails, without harm, when the row it copies formats from has none for the times; the fix is on branch `planner-put-back-formats` and has not been pushed.

### The student page (13 December 2026)

While checking the web page after the migration, the student page (the course list) stayed on "Syncing course data with faculty planning sheets…". The schedule page (`?page=schedule`) worked. Two faults, both older than the migration, since version 42 and `Code.gs` did not change:

- **Google strips `//` comments from a page's scripts when it serves them, and it does not skip template literals.** The MyPlan link in `Index.html`, `` `https://myplan.uw.edu/...` ``, was cut at `//`, so the script did not parse ("Unexpected identifier 'href'") and the page never drew. A `//` inside a quoted string, such as the Gen Ed link, is served intact. The planner page check (13 December 2026) showed that Google also removes `/* */` comments, that it strips text a scriptlet prints into a script as well, and that it changes nothing else but spaces and line breaks. The link is now a quoted string, and a test fails if a template literal in any page script contains `//`.
- **The Sheets API leaves out empty cells at the end of a row.** A row of "Current and Next Academic Year" with a prefix and nothing after it had no course-number cell, and the course list failed with "Cannot read properties of undefined (reading 'trim')". The live sheet had no such row (version 42 returned 318 courses), but the test copy did, and any row where someone types only a prefix would stop the page. `getCourseData_` now reads a missing cell as empty text, with a test.

With both fixes pushed to the test copy's script, its `/dev` page drew all 318 courses with whole MyPlan links.

- [x] Ben merges the `myplan-fix` pull request (#23).
- [x] `clasp push` `main` to the live project, make version 43 of the existing web-app deployment (same address; version 42 is the fallback), and check that the student page draws the course list and the schedule page still works. Done at 14:32 on 13 December 2026 from `main` at 3987942, checked by cloning again: the student page lists 318 courses with whole MyPlan links, and the schedule page loads.
- [x] The test copies of the forecast, the three planning sheets and the template, and the rehearsal's backups of them (12 December), were moved to the Drive trash on 13 December 2026. The live backups listed above are kept.

### Findings from the second session

- **The Conflict Report checks only the Admin year** (Dashboard B25, now 2026-27), because it reads the forAdmin tabs. ANTH 203 in Winter 2028 is therefore not in it. Ben chose to keep it that way: switch B25 to check another year.
- **The Admin year's Conflict Report** (read in full from the tab, 185 rows) has 164 Upper-Level Overlap, 15 Block Policy Violation and 6 200-Level Conflict rows, and no Day Pattern or Hour Distribution rows. Ben said none of the 15 block rows is in DEN 313, 403 or 410. Four are in rooms Ben did not exempt: ANTH 417 AU 2026 (assigned "burke 007"), BIO A 455 AU 2026 (requested RAI 230), BIO A 459 and BIO A 559 SP 2027 (requested LSB 401). The other eleven have no room recorded.
- **The room exemption matches real rows.** Simulating `roomKey_` and `isExemptRoom_` on the live 2026-27 forAdmin tabs and planning sheets (read through Ben's browser session): 119 timed sections, 57 with a room found, 12 exempt (7 ARCHY in DEN 403, 5 BIO A in DEN 410, including the spelling `DEN403`). Every one of the other 62 has a matching planning row with no room recorded yet.
- **TA needs showed 2027-28** before Set up ran (all 28 rows AU 2027, WI 2028 or SP 2028), although Set up builds A2 from `AY1_sheetrange_more`, the current year (Dashboard C18, 2026-27). A2 had evidently been pointed at the next year by hand. Running Set up on 12 December reset it to 2026-27, which left the TA allocation app (cycle 2027-28) with no TA needs. Ben chose to make TA needs follow the next academic year: Set up now builds A2 and the readers list from Dashboard C19 and B23 ("Student Next AY"), the same cells on the live sheet and the template. Columns A to K are the course list, M to P the TA totals.
- **The TA allocation app** (`grad-students/ta-allocation-workflow`) reads the whole TA needs tab with `getDataRange()`, takes row 1 as headings and keeps rows with a course number and more than 0 TAs. Anything added to the tab must leave row 1 and columns A to K alone and must not repeat a row 1 heading.
- **The live planning sheets have no "# Readers" column** (only the planning template has one), so readers were typed in "# TAs".

### Decisions on data entry (second session)

| Value | Before | Now |
| --- | --- | --- |
| `TBD` start time (seven BIO A 590 and 525 sections) | Refused when typed; three Fix rows each | Allowed; one Check row, "Time is TBD"; no red highlight |
| `1 reader` in "# TAs" (ANTH 228, ANTH 483) | Refused; Fix | Allowed; listed on TA needs from R2 (title R2, headings R3, formula R4), apart from TAs |
| Placeholder course numbers such as `2xx`, `569/5xx` (ARCHY) | Refused; Fix | Allowed; one Check row; not compared with the catalog, other rows or other years |

## What changed in the code

| File | Change |
| --- | --- |
| `PlanningRules.gs` | Blue (consecutive quarter) and purple (consecutive academic year) conditional formats on column E, reading neighbouring year tabs with `INDIRECT`. Column E help text and heading note explain them. Helpers: `yearTabName_`, `otherTabCount_`, `repeatQuarterFormula_`, `repeatYearFormula_` |
| `DataCheck.gs` | `checkRepeats_`: two Check types, one line per course per quarter |
| `Conflict Report Script.gs` | 110-minute classes may start at 1:30. `dayPatternProblem_`, `hourDistributionProblems_`, `seatCount_`. Room exemption: `roomKey_`, `planningRooms_` (reads rooms from the planning sheets), `parseRooms_`, `isExemptRoom_` |
| `Settings.gs`, `Setup.gs`, `SetupForm.html` | `exemptRooms`: Settings block `[Non-general-assignment rooms]`, default `DEN 313, DEN 403, DEN 410`. A Settings tab without the block gets the default |
| `tests/run.js`, `README.md` | Tests and documentation for all of the above |
| `DataCheck.gs`, `PlanningRules.gs`, `Setup.gs` (second session) | `TBD`, readers and placeholders, as in the table above. Helpers: `isPlaceholderNumber_`, `readerCount_`, `isTbd_`, `readersFormula_`, `READERS_CELL_`, `NOT_PLACEHOLDER_` |

Run the tests with `node curriculum-forcast-public-page/tests/run.js`.

## Facts established this session

**UW Learning Spaces Policy** ([registrar page](https://registrar.washington.edu/classrooms/learning-spaces-policy/)), for meetings starting before 2:30 PM in general-assignment rooms:

| Class length | Allowed starts |
| --- | --- |
| 50 min | 8:30, 9:30, 10:30, 11:30, 12:30, 1:30 |
| 80 min | 8:30, 10:00, 11:30, 1:00 |
| 110 min | 8:30, 10:30, 12:30, 1:30 |
| 170 min | 8:30, 11:30 |

- Day patterns: three meetings M/W/F; two meetings M/W, M/F, W/F or T/Th, and T/Th only with 250+ seats; one or four meetings any days.
- Distribution: no hour of the week may hold more than 12% of a unit's weekly instructional hours (10% if tightened), at least 50 hours assumed, rounded up. The 10-minute passing time counts with the meeting before it.
- Sections in non-general-assignment rooms are exempt from blocks and distribution. Curricular joints count for the responsible unit; withers count once per unit.

**Rooms.** Anthropology's own rooms: DEN 313 (confirmed by Ben), DEN 403 (archaeology teaching lab), DEN 410 (biological anthropology lab). Denny Hall's general-assignment rooms are DEN 110, 111, 112, 113, 210, 212, 213, 256, 258, 259 and 303 ([UW classrooms](https://www.washington.edu/classroom/DEN+256)). ARC 147 is general-assignment. Burke classrooms, LSB 401 and RAI 230 appear in the sheets and are probably not general-assignment.

**Planning sheets.** Links are in `grad-students/PLAN.md` ("Sub-Discipline Planning Sheets"). All three keep the assigned room in the first column from T on whose heading mentions "room", and a room request in another column. History goes back to 2007-08 for ARCHY and 2013-14 for ANTH and BIO A, with column layouts that change from year to year. Each sheet also has a "course change tracker" tab.

**From the 2026-27 and 2027-28 plans of all three sheets:** 29 sections are in exempt rooms, no hour exceeds 12%, and the only day-pattern problem is ANTH 203 above. 2027-28 has 21 200-level offerings: ANTH 10, ARCHY 6, BIO A 5.

**Two-year cycle.** Across 2023-24 to 2027-28, about 62% of each year's courses were also planned two years earlier and about 61% the year before. 12 to 21% were planned two years earlier but not the year before, which a "copy last year" roll would miss.

## The course planner: decisions so far

Background research (scheduling tools, user reviews, interactive-scheduling research, accessibility, design for reluctant users) is in Ben's Claude doc "Designing a joyful course planner: research review" (https://claude.ai/artifact/PXBdNMZZAbSbveVftZvynJ), copied into `course-planner/PLAN.md` ("Research Review") on 13 December 2026.

- **Platform:** an Apps Script web app with UW sign-in, like the other apps in this repo. The planning sheets stay the record: the planner writes to them, so the forecast and public page keep working.
- **Screen:** a week grid for one quarter, a tray of courses waiting to be placed, a quiet rules panel. A year view shows all three quarters.
- **Core loop:** pick up a card (drag or tap) → allowed start times light up, others dim with a one-line reason → drop or tap → card snaps, sheet saves → status line updates within a second → each problem is one sentence with one to three fix buttons → undo is always visible.
- **Two levels of rule:** must-fix (red: block schedule, day patterns, room double-booking) and think-about-it (amber: repeats, upper-division overlap, prerequisite order, 200-level overlap across sub-disciplines), dismissable with a remembered reason. Drafts always save; must-fix rules only stop "Ready to submit".
- **Never require dragging** (WCAG 2.2 SC 2.5.7): tap a card then a slot, a "Move to" menu listing allowed times, or a typed time such as "TTh 10:30".
- **Across sub-disciplines:** each moves only its own cards; the other sub-disciplines' 200-level courses show as read-only outlines, and overlapping one raises an amber note.
- **Two years back as a drafting guide:** the plan from two years earlier shows as faint ghost cards; "Use this" copies one (editable first), "Use all" copies all in one undoable step; a switch shows last year instead. Nothing is copied automatically.
- **Card details on demand:** enrollment history, last offered and usual cycle, prerequisites both ways, Gen Ed and major options, change-tracker notes.
- **AI** only explains rule results in plain words and turns typed requests into previews to accept. The rule engine is deterministic and tested.
- **Avoid** (from user reviews): slowness, training-dependent interfaces, many clicks and tabs, small or hidden controls, errors that block saving, term-roll copying, edits that must happen elsewhere, manual refresh, rigid permissions.

### Parts that already exist

- Rules: this folder's Data Check, Conflict Report and entry rules; the Planning Flags in `bookmarklet-time-schedule-viz-generic.js` (prerequisite not offered the year before, upper-division courses at the same time, rotation calendar with usual cycle).
- Data: `Scraper.gs` (catalog, Gen Ed, major options); the Time Schedule Viz bookmarklet (ten years of enrollment, fill, denied requests, room fit, DawgPath); `bookmarklet-time-schedule-sections.js` (passes NetID-only pages to an Apps Script app by `postMessage`).

### Suggested build order

The current build plan, with ten steps and the design brief, is `course-planner/PLAN.md`; it replaces this list.

1. **Rulebook:** list every scheduling rule Ben uses, with its level and reason. Known so far: lower-division prerequisites offered before the upper-division courses that need them; upper-division courses not overlapping; 200-level courses across sub-disciplines not overlapping; the two-year rotation; the Learning Spaces Policy rules; repeats. Done: `course-planner/RULEBOOK.md` lists each rule with the level Ben decided on 12 December 2026, and adds two rules, major-option requirements (C1) and Gen Ed coverage (C2).
2. **Rule engine:** one module of pure functions, each taking the whole plan and returning `{ level, rule, message, fixes }`, shared by the forecast checks and the planner. Port the existing rules into it with their tests. Ben chose on 12 December 2026 to build the engine and the planner in the forecast's Apps Script project, where the `Ref_GenEd` and `Ref_Options` tabs already are; the planner becomes another page of the forecast web app. Ben also decided that the Time Schedule Office need not confirm the Learning Spaces details (rulebook question 14).
3. **Course facts store,** refreshed monthly: the data each card shows.
4. **Clickable prototype** with the 2027-28 ARCHY plan, tried with Ben for 20 minutes on three tasks: place a new course, fix a block-schedule problem, undo a mistake.
5. Read-only grid and rules panel on real data.
6. Editing (drag, tap-tap, "Move to"), undo and autosave to the sheet.
7. Ghost cards and the cross-sub-discipline overlay.
8. Card details.
9. Retire the highlights and Data Check once the planner covers them.

## Notes for the next session

- The `.xlsx` exports of the three planning sheets used for the analysis above are not in the repo, because they contain instructor names and comments. Export them again (**File → Download → Microsoft Excel**) if needed.
- Branch `repeat-course-reminders` is fully merged apart from the room-exemption commit, which is now on `planner-handoff`. Start new work from `main`.
