# Plan: a # Readers Column and a Reader Needs Tab

Written 12 December 2026 for Ben's approval, and built the same evening on branch `readers-column` (code and tests only; nothing live has changed). Where the build differs from the first draft, this file now says what was built. Delete this file when the work is done, as was done with `setup-form-plan.md`.

## What Ben Asked For

- A **# Readers** column right after **# TAs** in every planning tab where it is relevant.
- Reader counts moved out of the # TAs cells, where they are typed as text such as `1 reader`, into the new column.
- Readers shown on a new **Reader needs** tab instead of the readers list now at TA needs R2.

Ben's answers on 12 December 2026:

| Question | Answer |
|----------|--------|
| Where reader counts are now | Text in the # TAs cell (`1 reader`, `2 readers`) |
| Which tabs get the column | 2026-27 and later, in all three planning sheets, and the planning template |
| Reader needs tab | Next academic year, like TA needs, with totals by quarter and prefix |
| Backup | Copy each planning sheet before changing it |

This reverses one decision from earlier the same evening: # TAs goes back to whole numbers only, and readers typed there become a Fix in Data Check.

## What Was Checked

- **Tabs in scope.** Each of the three planning sheets has 2026-27 and 2027-28 tabs and no later tab. Older tabs keep their layouts, which vary by year.
- **Reader values.** Data Check found `1 reader` in # TAs for ANTH 228 (AU 2026) and ANTH 483 (AU 2026, AU 2027). The CSV export used for checking blanks text in mostly numeric columns, so the full list comes from the migration's dry run (step 1 below), which reads the cells directly.
- **The overlap checker tab** in each planning sheet (and the template) builds its grid with one `LET` formula in A5 that reads the year tab chosen in B1 through `INDIRECT` with fixed letters: B, D, E, H, I, days M to Q, times R and S. Inserting a column does not update text inside `INDIRECT`, so the checker would read the wrong columns. Because B1 can also choose an old tab that keeps the old layout, the formula has to find columns by their headings instead of letters.
- **Code that finds columns by heading** and so survives the insertion: the web page (`Code.gs`), the Conflict Report's main checks, the TA allocation app (it reads TA needs by heading and does not use readers), the student tab (columns A to I) and TA needs (A to K).
- **Code that uses fixed positions** and must change: `DataCheck.gs` (reads 19 columns; `v[11]` to `v[18]`), `PlanningRules.gs` (rules and highlights on L to S; `countInvalid_` reads 19 columns), `Setup.gs` (`ADMIN_HEADINGS_`, `PLANNING_HEADING_WORDS_`, the 19-column heading check), and `planningRooms_` in the Conflict Report (room columns from T, `i >= 19`).
- **Backups need no new permission.** Set up already makes spreadsheets with `SpreadsheetApp.create`; a backup can be a new spreadsheet with each in-scope tab copied in. A Drive copy (`makeCopy`) would add the Drive scope and make Ben approve the script again.

## The New Layout

| Column | Now | After |
|--------|-----|-------|
| A to J | Sort to Joint/Withered | unchanged |
| K | # TAs | # TAs (whole numbers only) |
| L | Enrollment | **# Readers** (whole numbers) |
| M | Mon | Enrollment |
| N to R | Tue to Fri, Time start | Mon to Fri |
| S | Time end | Time start |
| T onward | Rooms and other staff columns | Time end, then rooms from U |

## Code Changes

All in `curriculum-forcast-public-page/`, on one branch, with tests.

1. **One column map.** A constant that names each planning column's position (`COL_.readers = 11`, and so on), used by Data Check, the entry rules and Set up, so the next change is made in one place.
2. **`DataCheck.gs`**: read 20 columns; enrollment, days and times move one place right; # TAs accepts whole numbers only (`1 reader` becomes a Fix: "Readers go in # Readers (column L)"); new check that # Readers is a whole number.
3. **`PlanningRules.gs`**: rules and header notes for K (whole number), L (# Readers, whole number), M (enrollment), N to R (days), S and T (times); the highlight ranges move with them; `countInvalid_` reads 20 columns.
4. **`Setup.gs`**: `ADMIN_HEADINGS_` gains `# Readers` after `# TAs` (forAdmin row 1 becomes B to U); `PLANNING_HEADING_WORDS_` gains L = "reader" and shifts the rest; **Check** reads 20 columns and says "columns A to T are in order". The readers list writer (`readersFormula_`, R2 to X on TA needs) is removed, and Set up clears R2:X once.
5. **Reader needs tab** (`Setup.gs`): Set up creates the tab if it is missing and writes it on every run.
   - A1 to H1 headings: Quarter, Year, Prefix, Course #, Section, Title, Instructor, # Readers.
   - A2: one `QUERY(IMPORTRANGE(...))` per planning sheet, stacked, over the next year's tab columns A to L (`Dashboard!B5 & "!A1:L200"`; Dashboard C19 stops at K), quarters from `Dashboard!B23`, rows with # Readers above 0. # Readers is numeric, so the plain `QUERY` works.
   - Totals in J to S, each a title in row 1 and a `QUERY` of A2:H in row 2: by quarter (J:K), by prefix (M:N), and by prefix and quarter (P onward, one column per quarter).
6. **`Conflict Report Script.gs`**: `planningRooms_` looks for room columns from U (`i >= 20`).
7. **Layout guard.** Data Check, Apply entry rules, Set up's Check and `planningRooms_` refuse a tab in scope whose L1 does not mention "reader", with a message pointing to the migration. Otherwise entry rules meant for column M would land on the wrong column of a tab that has not been migrated.
8. **Docs and tests**: README column table, entry-rule table, line 148 (the template's far-right # Readers column), the "Set up rewrites" table; `HANDOFF.md`; rulebook E8 and question 5; tests for every index, the Reader needs formula, the guard, and the forAdmin heading fixture.

`Code.gs` and the HTML pages should not change, so the web page needs no new deployment; this will be confirmed in the diff.

## The One-Time Migration

A new owner-only menu item, **Admin Tools → Add # Readers column**, with a dry run first. It works through each planning sheet on the Settings tab:

1. **Dry run** (changes nothing): lists each tab in scope (from `getSheets()`, named 2026-27 or later), whether it is already migrated (L1 mentions "reader"), every # TAs cell that is not a whole number and what would happen to it, and whether the overlap checker's A5 formula matches the expected one.
2. **Backup**: a new spreadsheet "ANTH course planning backup 2026-12-DD" with each in-scope tab and the overlap checker copied in with `copyTo` (values, formulas and formatting; whether notes and validation come along is checked in the rehearsal). Comment threads are not copied; version history keeps them. The backup has a new file ID, so it is a record to restore from by hand, and version history remains the full rollback.
3. **Insert**: `insertColumnAfter(11)` on each tab not yet migrated; L1 = "# Readers".
4. **Move values**: a # TAs cell that is exactly `N reader` or `N readers` (any case) becomes blank, and L gets N. Anything else that is not a whole number (for example `Reader` with no number, or `1 TA + 1 reader`) is left alone and listed for Ben.
5. **Overlap checker**: in A5, each `INDIRECT(sheet & "M:M")` becomes `colOf("^mon")`, where `colOf` finds the first row 1 heading in the chosen tab that matches the pattern and returns that column through the same `INDIRECT(sheet & "X:X")` form. The rest of the formula is unchanged, so it works on old and new layouts. The live A5 formulas in all three planning sheets are identical to the template's (checked from xlsx exports). A heading that matches nothing falls back to the old letter.
6. **Rebuild**: rewrites forAdmin row 1, builds Reader needs, clears TA needs R2:X and the forecast cache (all through `applySettings`), then applies the entry rules. If a run stops partway, a second run finds nothing to move and offers the rebuild alone.
7. **Log**: one line per changed cell (sheet, tab, row, old # TAs, new # Readers) on a "Readers migration log" tab, and the list of values left for Ben.

Re-running it skips migrated tabs, so it is safe to run twice. The planning template already has a # Readers column at the far right; the migration moves that column to L instead of adding a second one.

## Order and Checks

1. Build the branch; tests pass; Ben reviews the PR.
2. **Before:** save the Conflict Report (164 Upper-Level Overlap, 11 Block, 6 200-Level), Data Check (7 to fix, 433 to check), TA needs A to P, the student tab and the forAdmin values.
3. Rehearse on a copy: run the migration on one backup copy and check it.
4. Merge, `clasp push` to the live project, run the dry run, then the migration, then **Run Schedule Validation** and **Run Data Check**.
5. **After:** the Conflict Report rows and TA needs A to P are identical; forAdmin and the student tab are identical apart from the new column; 17 sections are exempt; Reader needs lists ANTH 483 (AU 2027, 1); Data Check has the same Fix rows, and the `1 reader` cells now read as # Readers = 1; the overlap checker draws the same grid as before for 2026-27 and 2027-28, and for one older tab.
6. Push the template project and migrate the planning template in the same sitting, because "Make one for me" copies that template.

## Rollback

Delete column L on each migrated tab (version history also has the pre-migration state), put the logged `N reader` values back into # TAs, and push `6a13198` to the live project.

## Open Points for Ben

- The overlap checker formula in the live sheets is assumed to match the template's; the dry run confirms this before anything changes.
- Values left alone by step 4 need Ben's decision, one by one, from the log.
