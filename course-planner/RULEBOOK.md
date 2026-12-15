# Course Planner Rulebook

Written on 12 December 2026 for step 1 of the build order in `curriculum-forcast-public-page/HANDOFF.md`. It lists every scheduling rule that the repository already checks, the rules named in the handoff that nothing checks yet, and a **proposed** level for each. Ben decided the levels on 12 December 2026; the "Ben's decision" column records each decision, and the questions at the end record the answers.

The planner shows each rule by a plain name, chosen by Ben on 14 December 2026, and links the name to the rule's source. The Conflict Report uses the same names for its five rules, and Data Check for S2, S3, L1 and L2. The names and links are in `ruleInfo` in `curriculum-forcast-public-page/Rules.gs` and in `PLAN.md`, "Links and Rule Names"; this rulebook keeps the codes.

Levels, as the handoff defines them:

- **Must-fix** (red): blocks "Ready to submit" but never blocks saving a draft.
- **Think-about-it** (amber): shown with a reason; dismissable, and the dismissal and its reason are remembered.
- **Entry** (no colour): a value the planner's inputs cannot produce, such as a start time of 25:00. In the planner these become constraints on the controls (dropdowns, time pickers) instead of messages. They are listed last because the planner mostly removes them.

"Where now" names the code that checks the rule today: **CR** is the Conflict Report (`curriculum-forcast-public-page/Conflict Report Script.gs`), **DC** is Data Check (`DataCheck.gs`), **ER** is the entry rules and highlights on the planning sheets (`PlanningRules.gs`), and **TSV** is the Planning Flags view of the Time Schedule Viz bookmarklet (`bookmarklet-time-schedule-viz-generic.js`, documented in the repository `readme.md`). Since step 2 of the build plan, CR and DC run their checks through the rule engine, **RE** (`curriculum-forcast-public-page/Rules.gs`), which the planner will also use. "RE only" marks a rule the engine checks but no report lists yet.

## UW Learning Spaces Policy

Source: the [Learning Spaces Policy](https://registrar.washington.edu/classrooms/learning-spaces-policy/), as summarised in the handoff. All three rules apply to meetings that start before 2:30 PM in general-assignment rooms. Sections in rooms on the Settings list `[Non-general-assignment rooms]` are exempt. Ben decided on 12 December 2026 that the registrar's page is enough and the Time Schedule Office need not confirm these details (question 14).

| \# | Rule | Definition as implemented | Where now | Proposed level | Ben's decision |
|----|----|----|----|----|----|
| P1 | Standard start times | 50 min: 8:30, 9:30, 10:30, 11:30, 12:30, 1:30. 80 min: 8:30, 10:00, 11:30, 1:00. 110 min: 8:30, 10:30, 12:30, 1:30. 170 min: 8:30, 11:30. Lengths within 5 minutes count; other lengths are not checked. | CR "Block Policy Violation" | Must-fix | Must-fix |
| P2 | Day patterns | Three meetings: M/W/F. Two meetings: M/W, M/F, W/F or T/Th; with 250 or more seats, T/Th only. One or four meetings: any days. Seats come from the Enrollment column (a split such as 30/15 is added). | CR "Day Pattern Violation" | Must-fix | Must-fix |
| P3 | Hour distribution | No hour of the week has more than 12% of the unit's weekly instructional hours (at least 50 hours assumed, rounded up). Passing time counts with the meeting before it; sections that meet together count once, as do an undergraduate and a graduate course with one catalog title (see O1). | CR "Hour Distribution Over Cap" | Think-about-it (it depends on every other course, so no single card can be blamed) | Think-about-it, counted for the whole department (question 3) |

The Conflict Report checks only the Admin year (Dashboard B25). The 2026-27 report of 12 December 2026 had 15 P1 rows and no P2 or P3 rows. Four of the 15 are in rooms not on the exempt list but possibly not general-assignment (Burke 007, RAI 230, LSB 401); see question 7.

## Overlaps Within a Quarter

| \# | Rule | Definition as implemented | Where now | Proposed level | Ben's decision |
|----|----|----|----|----|----|
| O1 | 200-level courses across sub-disciplines | Two 200-level courses with different prefixes meet on a shared day at overlapping times. Sections of one course and joint or withered partners are not compared, and neither are two courses that a "No wither/Joint b/w" note in column J names, nor an undergraduate and a graduate course of one prefix with one title in the UW catalog, such as ARCHY 450 and ARCHY 550 (Ben, 14 December 2026). O2 to O5 skip the same pairs. Ben, 14 December 2026, of such a note: "those courses can start at the same time". | CR "200-Level Conflict" | Think-about-it | Think-about-it |
| O2 | Upper-division courses at the same time | CR: any two 300- or 400-level courses overlap. TSV: a course overlaps at least two others. The thresholds differ (see question 2). | CR "Upper-Level Overlap" (same-option definition, from step 2); TSV (old definition) | Think-about-it | Think-about-it, for any two 300- or 400-level courses that overlap and are both Core or Reqd courses of the same major option (questions 2 and 10) |
| O3 | Large courses at the same time | Two courses whose size (larger of enrolled and limit) reaches a set size meet at overlapping times. | RE only; TSV (from the Time Schedule, not the plan) | Think-about-it | Think-about-it, at 100 seats or more (question 11) |
| O4 | Room double-booked | Two sections in the same room at overlapping times. | RE only (the assigned room, else the requested room). The handoff lists it as must-fix. | Must-fix | Must-fix when both rooms are assigned; think-about-it when either section has only requested the room (question 15) |
| O5 | Instructor double-booked | One instructor in two sections at overlapping times. | RE only; not in the handoff (see question 4) | Must-fix | Must-fix, comparing surnames; overlapping sections whose instructor is TBA or blank give no result (questions 4 and 12) |

## Sequence and Rotation Across Quarters and Years

| \# | Rule | Definition as implemented | Where now | Proposed level | Ben's decision |
|----|----|----|----|----|----|
| S1 | Prerequisite offered before | A prerequisite named in the catalog had no section in the three Autumn, Winter or Spring quarters before the course. TSV reads past Time Schedules; the planner would read the plan itself. "One 200-level ARCHY course" is met by any 200-level ARCHY course; a part that offers another department's course is never flagged (Ben, 13 December 2026). | TSV "Prerequisite not offered"; RE only (step 3, the plan and the Time Schedule history) | Think-about-it | Think-about-it |
| S2 | Repeat in consecutive quarters | The course is also planned the quarter before or after (Spring to the next Autumn counts). | ER blue highlight; DC "Also planned the quarter before or after" | Think-about-it | Think-about-it |
| S3 | Repeat in consecutive academic years | The course is also planned in any quarter of the year before or after. Ben chose on 12 December 2026 to keep this on every course, with no exemption list. | ER purple highlight; DC "Also planned the academic year before or after" | Think-about-it | Think-about-it |
| S4 | Rotation overdue | The course has a regular cycle (offered in at least three of the last eight years, gaps within a year of each other) and a full expected year has passed without it. | TSV "Rotation overdue"; RE only (step 3) | Think-about-it | Think-about-it |
| S5 | Not offered for three years | A catalog course (below 500 level) not offered in Autumn, Winter or Spring for about three years. | TSV "Not offered"; RE only (step 3) | Think-about-it | Think-about-it |
| S6 | Two-year cycle | Courses planned two years earlier but not in this plan. Not a rule in the handoff design: the planner shows them as ghost cards to copy. | Nothing; the handoff measured 12 to 21% of courses in this pattern | Not a rule (ghost cards) | Not a rule (ghost cards) |

## Linked Courses

| \# | Rule | Definition as implemented | Where now | Proposed level | Ben's decision |
|----|----|----|----|----|----|
| L1 | Linked course planned | A joint or withered course named in column J is not planned in the same quarter. | DC "Linked course not planned in this quarter" | Think-about-it | Think-about-it |
| L2 | Linked course at the same time | The linked course starts at a different time. A cell with "No wither/Joint b/w", such as "No wither/Joint b/w ARCHY 481 & 469", gives no L2, because Ben said on 14 December 2026 that "those courses can start at the same time"; L1 still reads it. | DC "Linked course starts at a different time" | Must-fix (joint and withered courses meet together by definition) | Must-fix |

## Curriculum Coverage

Ben added these two rules on 12 December 2026 (question 6). Nothing in the repository checks them yet.

| \# | Rule | Definition | Where now | Proposed level | Ben's decision |
|----|----|----|----|----|----|
| C1 | Option requirements offered | Every Core course of a major option is planned at least once in the academic year. The list is the Core column of the forecast's `Ref_Options` tab, which `Scraper.gs` reads from the option pages published by UW; "choose one" (Reqd) and elective (Aprvd) courses do not count (question 9). | RE only | Think-about-it | Think-about-it |
| C2 | Gen Ed coverage | Every Gen Ed code on the Settings tab (now NSc, SSc, A&H and DIV) that appears on any of the department's courses has at least one planned course in every Autumn, Winter and Spring quarter. | RE only | Think-about-it | Think-about-it; designations read from each course's UW catalog entry, as `Ref_GenEd` records it; Writing (W) does not count (questions 8 and 13) |

## Data Entry

In the planner most of these cannot happen, because cards come from the catalog and times from a picker. The rest become prompts on the card. Ben accepted every proposed treatment below on 12 December 2026.

| \# | Rule | Where now | Proposed treatment in the planner |
|----|----|----|----|
| E1 | Quarter AU, WI or SP; year matches the quarter | DC Fix; ER refused | Set by the grid column |
| E2 | Prefix is one of the department's, no extra spaces | DC Fix; ER refused | Set by the card |
| E3 | Course number three digits, or a placeholder such as `2xx` (Check) | DC; ER refused | Cards from the catalog; a "new course" card takes a placeholder |
| E4 | Course number in the UW catalog | DC Check | A "new course" card instead of a typed number |
| E5 | Same quarter, course and section only once | DC Fix; ER orange | Sections are numbered by the planner |
| E6 | Title and instructor present (TBA allowed) | DC Check; ER red, yellow | Amber on the card until filled |
| E7 | Credits a number, a range or CR/NC | DC Check; ER warning | Dropdown |
| E8 | \# TAs a whole number, or readers (`1 reader`) | DC Fix; ER refused | Two number fields, TAs and readers (see question 5) |
| E9 | Enrollment a number or a split such as 30/15 | DC Check; ER warning | Number fields |
| E10 | Days X or Q; times between 7:00 AM and 10:00 PM, end after start; days and times together | DC Fix; ER refused and red | Set by placing the card; `TBD` is an unplaced card |
| E11 | Joint or withered entry names a course with its prefix | DC Check; ER warning | Picked from a list of courses |

## Questions for Ben

Ben answered every question on 12 December 2026.

1.  Are the proposed levels right? P1, P2, O4, O5 and L2 are proposed as must-fix; the rest are think-about-it. **Answer:** yes, every proposed level is kept.
2.  Which threshold should O2 use: any two upper-division courses (Conflict Report) or a course that overlaps at least two others (Time Schedule Viz)? Should it count only courses in the same major option? **Answer:** any two 300- or 400-level courses that overlap, counted only when both are in the same major option. The course-to-option list comes from the department's major requirements published by UW; neither the Conflict Report nor Time Schedule Viz uses major options today.
3.  Should P3 be checked per sub-discipline (prefix) or for the department as a whole? The code now counts all prefixes on the Settings tab together. **Answer:** the department as a whole, as the code does now.
4.  Is O5 (instructor double-booked) wanted? The planning sheets record instructors by surname, so the check would compare names. **Answer:** yes, as must-fix, comparing surnames.
5.  Should readers become their own field in the planner, as the planning template's "\# Readers" column already is? **Answer:** yes; the card has two number fields, TAs and readers.
6.  Which rules are missing? Candidates not found in the code: a faculty member's teaching load per quarter, courses a major option requires in the same year, and Gen Ed coverage each quarter. **Answer:** add option requirements (C1) and Gen Ed coverage (C2); leave teaching load out.
7.  Answered 12 December 2026: Burke classrooms (`BRK`), RAI 230 and LSB 401 join the exempt-room list, which removes four 2026-27 block flags (ANTH 417, BIO A 455, BIO A 459, BIO A 559).
8.  Where should C2 read each course's Gen Ed designations? **Answer:** from each course's UW catalog entry.
9.  Which courses count as required for C1? **Answer:** Core courses only. The scraper sorts each option's courses into Core, Reqd ("Choose one", "Select from") and Aprvd (approved electives). Ben confirmed the lists on 13 December 2026: a list students choose from (the ASc and IA core lists, MAGH's ANTH 215 or ANTH 302) counts as Reqd, so each option's only Core course is BIO A 201.
10. Which courses count as being in a major option for O2? **Answer:** Core and Reqd.
11. At what size does O3 flag two overlapping courses? **Answer:** 100 seats or more, the larger of enrolled and limit.
12. How does O5 treat a TBA or blank instructor? **Answer:** overlapping sections without a named instructor get an amber (think-about-it) note; named clashes stay red. **Changed 13 December 2026:** no result when neither section names an instructor, so only a named person teaching two overlapping sections is flagged.
13. Does Writing (W) count as a Gen Ed area for C2? **Answer:** no; only the codes on the Settings tab.
14. Should the Time Schedule Office confirm the Learning Spaces details, which date from 2017? **Answer:** no; the registrar's page is enough.
15. Answered 13 December 2026: O4 is must-fix when both rooms are assigned, and think-about-it when either section has only requested the room (no room assigned yet).
16. Answered 13 December 2026: O3, O4, O5, C1 and C2 appear in the course planner only, when it is built; the Conflict Report changes only through O2's new definition.
