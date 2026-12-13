# Handoff: curriculum forecast checks and the course planner

Written at the end of a Claude session on 12 December 2026 so the work can continue in Claude Code on another machine. Read this file first, then this folder's `README.md`. Delete this file once its checklist is done and the planner has its own folder and plan.

Ben is the department's only scheduler. ANTH, ARCHY and BIO A plan independently, on a two-year cycle.

## Where things stand

| What | State |
| --- | --- |
| Repeat reminders (blue and purple highlights on column E; Data Check "Also planned…" rows) | Merged to `main` in PR #10 |
| Conflict Report and the Learning Spaces Policy (110-minute classes at 1:30, Day Pattern Violation, Hour Distribution Over Cap) | Merged to `main` in PR #11 |
| Classes in non-general-assignment rooms exempt from those checks | On branch `planner-handoff`, with this file, in a new PR |
| Live forecast and template Apps Script projects | Not known to be pushed. This session could not run `clasp` or reach Google |

### Checklist

- [ ] Merge the `planner-handoff` PR.
- [ ] `clasp push` this folder to the live forecast project (script ID `17bpseHvSyMrxPUXpaum4eUBS2DK6Z24e2bc7DIS-vPEK2Q3NqcdQTHvb`) and the template (`12ykqEKiXTk1nImURrisDVhwfTGQwRdUOcNSEnw8MKUsO7aUaCTeHKCtJ`). See "Notes for Maintainers" in the README; scripts are `.js` in a clasp clone.
- [ ] In the live forecast: **Admin Tools → Apply entry rules to planning sheets** (adds the highlights), then **Run Schedule Validation** and **Run Data Check**.
- [ ] Fix or confirm **ANTH 203, Winter 2028**: planned M/W with 300 seats. Two-day classes with 250+ seats must meet T/Th unless the room is not general-assignment.
- [ ] Decide on an exemption list for the repeat reminders. Purple marks every course taught in consecutive years, which includes most core courses.
- [ ] Decide whether other non-general-assignment rooms belong on the exempt list (setup form → Advanced): Burke Museum classrooms (`BRK`), LSB 401, RAI 230.
- [ ] Ask the Time Schedule Office (times@uw.edu) to confirm the policy details below, which date from 2017.

## What changed in the code

| File | Change |
| --- | --- |
| `PlanningRules.gs` | Blue (consecutive quarter) and purple (consecutive academic year) conditional formats on column E, reading neighbouring year tabs with `INDIRECT`. Column E help text and heading note explain them. Helpers: `yearTabName_`, `otherTabCount_`, `repeatQuarterFormula_`, `repeatYearFormula_` |
| `DataCheck.gs` | `checkRepeats_`: two Check types, one line per course per quarter |
| `Conflict Report Script.gs` | 110-minute classes may start at 1:30. `dayPatternProblem_`, `hourDistributionProblems_`, `seatCount_`. Room exemption: `roomKey_`, `planningRooms_` (reads rooms from the planning sheets), `parseRooms_`, `isExemptRoom_` |
| `Settings.gs`, `Setup.gs`, `SetupForm.html` | `exemptRooms`: Settings block `[Non-general-assignment rooms]`, default `DEN 313, DEN 403, DEN 410`. A Settings tab without the block gets the default |
| `tests/run.js`, `README.md` | Tests and documentation for all of the above |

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

Background research (scheduling tools, user reviews, interactive-scheduling research, accessibility, design for reluctant users) is in Ben's Claude doc "Designing a joyful course planner: research review" (https://claude.ai/artifact/PXBdNMZZAbSbveVftZvynJ, private to Ben).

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

1. **Rulebook:** list every scheduling rule Ben uses, with its level and reason. Known so far: lower-division prerequisites offered before the upper-division courses that need them; upper-division courses not overlapping; 200-level courses across sub-disciplines not overlapping; the two-year rotation; the Learning Spaces Policy rules; repeats.
2. **Rule engine:** one module of pure functions, each taking the whole plan and returning `{ level, rule, message, fixes }`, shared by the forecast checks and the planner. Port the existing rules into it with their tests.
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
