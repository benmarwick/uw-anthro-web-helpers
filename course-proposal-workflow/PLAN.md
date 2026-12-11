# Course Proposal & Change Review Workflow — Architecture & Build Plan (UW Anthropology)

## 1. Purpose & Repository Placement

- **Folder:** `course-proposal-workflow/` (standalone top-level folder alongside `curriculum-forcast-public-page/` and `grad-students/`).
- **Isolation:** Uses its own Google Sheet, Drive archive folder, Apps Script project (`app/.clasp.json`), Node test suite (`app/tests/`), and `README.md`. Completely separate from `grad-students/` FERPA student records and deployments.
- **Shared Visual & UX Craft:** Reuses the proven UW Anthropology design language (Husky Purple `#4B2E83` / Gold `#85754D` web chrome, distinct teal-slate `#1F4E5F` workflow accent and `[Anthro Curriculum]` email subject prefix so faculty never confuse course proposals with TA or Graduate Review emails, zero AI at runtime, `@uw.edu` sign-in verification, server-side autosave, discreet remaining-character counters, auto-growing textareas, relative timestamps, gentle missing-field focus, offline/online notice, and subtle Privacy Policy + "Report an issue" footer).

---

## 2. Roles, Permissions & Routing

All role emails live in the spreadsheet's **`Settings`** tab so they can be updated each academic year without editing code:

| Role | Settings Key(s) | Access & Capabilities |
|---|---|---|
| **Instructor (Submitter)** | Any signed-in `@uw.edu` user | Create drafts, upload draft syllabus, submit proposals, view **My Proposals** tracker with live status, respond to revision requests, view field-by-field diffs if a coordinator edited their submission, print/save PDF copy. |
| **Sub-Discipline Curriculum Coordinator** (`ARCHY`, `BIO A`, `ANTH`) | `COORD_ARCHY_EMAIL`, `COORD_BIOA_EMAIL`, `COORD_ANTH_EMAIL` (1 coordinator per prefix) | View **Coordinator Queue** scoped to their own sub-discipline; inspect submission & syllabus; **Return to Instructor for Revisions** (with required note); **Edit Proposal Directly** (preserves full version snapshot & field-by-field diff); **Approve & Forward to Curriculum Chair** (auto-notifies Chair & CCs instructor with highlighted diff if edited); send manual reminder. |
| **Curriculum Committee Chair & Admins** | `CHAIR_EMAIL`, `CHAIR_NAME`, `ADDITIONAL_ADMIN_EMAILS` | View **Committee Queue** across all 3 sub-disciplines (`ARCHY`, `BIO A`, `ANTH`) with status/prefix filters; **Edit**, **Return for Revisions** (to instructor or coordinator), **Advance to Faculty Vote**, **Mark Submitted to UW Curriculum Office (Kuali CM)**, **Mark Approved / Withdrawn**, record committee meeting notes, toggle **Safe Mode**, use 1-click **"Copy for UW Kuali CM"** and **Print / Save PDF**, manage `Settings`, and send manual reminders. |

---

## 3. Workflow State Machine

```mermaid
flowchart TD
    D["DRAFT\n(Instructor autosaved)"] -->|Instructor submits| SR["SUBDISCIPLINE_REVIEW\n(Routed by prefix: ARCHY / BIO A / ANTH)"]
    SR -->|Coordinator returns| RR["REVISIONS_REQUESTED\n(Returned with feedback note)"]
    RR -->|Instructor revises & resubmits| SR
    SR -->|Coordinator approves\n(optionally after direct edit + diff)| CR["CHAIR_REVIEW\n(With Curriculum Committee Chair)"]
    CR -->|Chair returns| RR
    CR -->|Chair sends to faculty vote| FV["FACULTY_VOTE\n(Departmental vote)"]
    FV -->|Post-vote revisions needed| RR
    FV -->|Faculty approve -> Chair submits to Kuali| UW["SUBMITTED_TO_UWCO\n(UW Curriculum Office / Kuali CM)"]
    CR -->|Minor change -> Direct to Kuali| UW
    UW -->|UWCO feedback| RR
    UW -->|UWCO approves| AP["APPROVED\n(Archived)"]
    SR -.->|Instructor or Chair withdraws| WD["WITHDRAWN"]
    CR -.-> WD
```

- **Revision History & Diffs (`Revisions` tab):** Every submission, coordinator direct edit, Chair edit, and instructor resubmission appends an immutable snapshot (`Version_Num`, `Actor_Email`, `Actor_Role`, `Timestamp`, `Summary_Note`, `Changed_Fields_JSON`, `Payload_JSON`, `Syllabus_File_ID`). Whenever a coordinator edits a proposal directly and approves/forwards it to the Chair, the email to the Chair (CC'd to the instructor) and the in-app detail view highlight every changed field cleanly (`Before → After`).
- **Gentle Reminders (`Automation.gs`):** Optional daily time-driven trigger checks configurable `Settings` thresholds (e.g., `REMIND_COORD_DAYS = 7`, `REMIND_INSTRUCTOR_DAYS = 14`, `REMIND_CHAIR_DAYS = 14`, `MAX_REMINDERS = 3`) and sends polite reminders — plus manual **Send Reminder** buttons right in the Coordinator and Chair queues.
- **Safe Mode:** When `SAFE_MODE = TRUE` in `Settings` (or toggled in the Chair Queue header), all outgoing emails redirect exclusively to the Chair/test address with a `[SAFE MODE]` banner so you can run full end-to-end tests without emailing faculty.

---

## 4. Exact 1-to-1 Mapping of All 31 Questions — With Linked UW Resources & Instructor Guidance

Extracted directly from `New Course_Course Change_Joint-list Application for the UW Anthropology Department.html` and enriched from all **47 linked UW policy, Registrar, UCGE, Teaching@UW, and CAS resources** inside the [UW Anthropology Department Syllabus Template](https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0).

**UX Presentation Rule:** Every question displays its concise **2–3 sentence guidance** and direct **official UW links** in a calm, muted inline helper block (high scannability, zero clutter), paired with live Kuali CM guardrails (discreet character countdown counters, `&` detector, credit-hours calculator, and required opening-line helper) so instructors catch common UW Curriculum Office rejections *before* submitting.

---

### Step 1 — Proposal Type, Coordination & Course Identity

1. **Application Type** *(required radio: `New course application`, `Course change application`, `Joint list with course in another program`, `Distance Learning for an existing course (summer quarter only)`)*
   - **Links:** [UW Curriculum Office Guidance](https://registrar.washington.edu/curriculum/) · [UWCO Approval Process](https://registrar.washington.edu/curriculum/approval-process/) · [UW Parallel 400–500 Courses](https://registrar.washington.edu/curriculum/400-500-parallel-courses/)
   - **Instructor Guidance:** Choose the action that matches the exact Kuali CM workflow needed: brand-new courses normally follow teaching the topic once as a special-topics course, while substantive changes to credits, title, prerequisites, or Gen Ed designations use *Course change*. If you are proposing a paired 400/500-level course taught together, submit a separate application for each number with distinct syllabi showing elevated graduate rigor, research depth, and objectives for the 500-level version. Distance Learning (`DL`) approval in Anthropology is restricted to summer-quarter offerings of existing courses.

2. **Sub-disciplinary Coordination** *(required radio: `Yes` / `This is not a new course or course change application`)*
   - **Links:** [Anthropology Undergraduate Programs & Options](https://anthropology.washington.edu/undergraduate-programs) · [Department Contacts](https://anthropology.washington.edu/contact)
   - **Instructor Guidance:** Before submitting a new course or substantive course change, share your draft syllabus with voting faculty in your sub-discipline (`ARCHY`, `BIO A`, or `ANTH`) to confirm curricular fit, avoid unnecessary overlap, and align with sub-disciplinary learning goals. The departmental Curriculum Committee only advances submissions that have already been discussed with and supported by sub-discipline colleagues. Submitting this form will automatically notify your sub-discipline curriculum coordinator for formal review before it moves to the Committee Chair.

3. **Course Prefix** *(required select: `ARCHY`, `BIO A`, `ANTH` — drives automatic coordinator routing)*
   - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/)
   - **Instructor Guidance:** Select the official UW Anthropology subject prefix (`ARCHY`, `BIO A`, or `ANTH`) under which the course will be listed in the Time Schedule and Course Catalog. Your selection automatically routes this submission to the matching sub-discipline curriculum coordinator for review before it goes to the Curriculum Committee Chair. For joint-listed courses anchored in another UW department, choose the Anthropology prefix you are proposing to attach and name the partner department's course code in *Curricular Relationships*.

4. **Course Number** *(required text, e.g. `201`)*
   - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/) · [UW Parallel 400–500 Courses](https://registrar.washington.edu/curriculum/400-500-parallel-courses/)
   - **Instructor Guidance:** Use a 3-digit number matching the intended academic level: 100–299 for lower-division undergraduate, 300–499 for upper-division undergraduate, and 500+ for graduate-only courses. Check the [UW Course Catalog](https://www.washington.edu/students/crscat/) first to ensure the number is not currently active or recently retired in your prefix. For paired 400/500 courses, propose matching or clearly linked numbers and verify that the 500-level syllabus specifies distinct graduate-level work.

5. **Course Title** *(required text, **max 120 chars** with live counter + inline `&` guard)*
   - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/) · [UW Curriculum Office Guidance](https://registrar.washington.edu/curriculum/)
   - **Instructor Guidance:** Write the exact full title that will appear in the UW Course Catalog and at the top of your syllabus, keeping it within Kuali CM's 120-character limit. Spell out `"and"` instead of using `"&"` (UW Curriculum Office rejects ampersands in titles), and avoid student-class labels like *"Senior"* or *"Introductory"* unless substantively required. Clear, discipline-standard phrasing helps both undergraduates searching MyPlan and outside institutions reading transcripts.

6. **Abbreviated Transcript Title** *(required text, **max 20 chars** with live counter + ALL CAPS & space check)*
   - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/) · [UW Curriculum Office Guidance](https://registrar.washington.edu/curriculum/)
   - **Instructor Guidance:** Enter the short ALL-CAPS title (maximum 20 characters including spaces, e.g., `PRIN BIOLOGCL ANTH`) that prints directly on students' official UW transcripts. It must include spaces between words, must remain understandable to external employers and graduate schools, and may only use words or abbreviations derived directly from your full course title above. Do not introduce new words or acronyms that do not appear in the long title.

7. **First Effective Quarter/Year** *(required text, e.g. `Autumn 2027`)*
   - **Links:** [UWCO Application Deadlines](https://registrar.washington.edu/curriculum/application-deadlines/) · [UWCO Approval Process](https://registrar.washington.edu/curriculum/approval-process/)
   - **Instructor Guidance:** Creating or changing a course typically takes **several months** because it moves through sub-discipline review, the monthly Anthropology Curriculum Committee, a department faculty vote, the College of Arts & Sciences committee, and finally the UW Curriculum Office (UWCO). To take effect in a given quarter, your proposal must reach the central UWCO node by that quarter's priority cutoff (often 1–2 quarters ahead of registration). Check the [UWCO Application Deadlines](https://registrar.washington.edu/curriculum/application-deadlines/) page and pick a realistic target quarter.

---

### Step 2 — Catalog Description, Requirements & Options

8. **Description for Course Catalog** *(required textarea, **max 450 chars** with live counter)*
   - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/) · [Teaching@UW: Creating Your Syllabus](https://teaching.washington.edu/course-design/creating-your-syllabus/)
   - **Instructor Guidance:** Write a concise, student-facing summary (maximum 450 characters for Kuali CM) describing the core topics, methods, and scope of the course in present tense. Focus on durable catalog content rather than quarter-specific logistics, instructor names, or temporary readings, and ensure this exact text matches the opening catalog description on your uploaded syllabus. Browse existing `ANTH`, `ARCHY`, and `BIO A` entries in the [UW Course Catalog](https://www.washington.edu/students/crscat/) for tone and length models.

9. **Recommended Preparation** *(optional textarea, **max 250 chars** with live counter)*
   - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/)
   - **Instructor Guidance:** List any helpful prior courses, skills, or background knowledge (maximum 250 characters) that will help students succeed without acting as a hard registration block. Leave this blank if no prior preparation is recommended; unlike formal prerequisites, recommended preparation is advisory only and will not prevent students from registering in MyPlan. Make sure whatever you list here matches the *Recommended Preparation* line on your syllabus.

10. **Course Prerequisites** *(required textarea, **max 300 chars** with live counter)*
    - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/) · [UW Curriculum Office Guidance](https://registrar.washington.edu/curriculum/)
    - **Instructor Guidance:** List exact UW course prefixes and numbers (and any minimum grade or `"either ... or ..."` logic) required before a student can enroll, or write `"None"` if the course is open without prerequisites (maximum 300 characters). Formal prerequisites are enforced automatically by UW's registration system, so avoid unnecessary barriers that could restrict majors, minors, or transfer students. Verify that this field matches the *Prerequisites* line on your uploaded syllabus verbatim.

11. **Corequisites** *(required textarea)*
    - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/)
    - **Instructor Guidance:** List any separate UW course codes (comma-separated) that a student is strictly required to register for during the *exact same quarter* as this course, or write `"None"` if there are none. Do not list a lab or quiz section that is already part of this single course number—corequisites apply only to separate, co-required course numbers.

12. **General Education Requirements** *(required checkboxes, choose 1–2 or `None`; mutually exclusive with `None`)*
    - **Links:** [UW Areas of Inquiry & Gen Ed Overview](https://www.washington.edu/uaa/advising/degree-overview/general-education/) · [UCGE General Education Course Guidelines](https://www.washington.edu/faculty/general-education-course-guidelines/)
    - **Instructor Guidance:** Select any General Education designations you are requesting (`A&H`, `SSc`, `NSc`, `DIV`, `RSN`, `W`, `C`), or select `None` (especially for 500-level graduate courses). Per UW policy, a course may receive **at most two Areas of Inquiry** (`A&H`, `SSc`, `NSc`), and **at least 50% of the course content** must directly engage each requested Area of Inquiry with explicit visibility in your syllabus and Learning Objectives. Because `A&H`, `SSc`, `NSc`, `RSN`, and `C` are reviewed at the University level by UCGE, check the [UCGE Guidelines](https://www.washington.edu/faculty/general-education-course-guidelines/) carefully before requesting a designation.

13. **Anthropology Options** *(required checkboxes: `MAGH`, `HEB`, `AG`, `ASc`, `IA`, or `Not relevant to any option`)*
    - **Links:** [UW Anthropology Undergraduate Programs & Options](https://anthropology.washington.edu/undergraduate-programs) · [Department Contacts](https://anthropology.washington.edu/contact)
    - **Instructor Guidance:** Indicate which UW Anthropology undergraduate degree option(s) this course should count toward (one is typical for undergraduate courses, two are welcome; select *Not relevant to any option* for graduate or general-only courses). You must consult and obtain approval from the relevant option coordinator before selecting an option here so degree audits stay accurate. Be sure the selected option(s) also appear on the corresponding line in your uploaded syllabus.

14. **Anticipated Student Type** *(required checkboxes: `Undergraduate Majors/Minors`, `Undergraduate Non-Majors`, `Non-Matriculated Students`, `Graduate Students`, `Professional Students`)*
    - **Links:** [UW Curriculum Office Guidance](https://registrar.washington.edu/curriculum/)
    - **Instructor Guidance:** Check all student populations expected to enroll in this course (for example, an open 200-level Gen Ed course typically serves both *Undergraduate Majors/Minors* and *Undergraduate Non-Majors*, whereas a 500-level seminar serves *Graduate Students*). Your selections should align with your course number level, prerequisites, and requested General Education designations so College and UWCO reviewers see a coherent target audience.

15. **Anticipated Enrollment** *(required number/text)*
    - **Links:** [UW Anthropology Curriculum Forecast](https://anthropology.washington.edu/curriculum-forecast)
    - **Instructor Guidance:** Provide a realistic per-offering enrollment estimate (e.g., `25`, `45`, or `120`) based on classroom format, pedagogy, TA support, and past special-topics enrollment if previously taught. This helps the Curriculum Committee and department staff evaluate classroom sizing, writing/grading load, and potential TA allocation needs.

---

### Step 3 — Rationale & Curricular Fit

16. **Justification for New Course or Course Change** *(required textarea)*
    - **Links:** [UWCO Approval Process](https://registrar.washington.edu/curriculum/approval-process/) · [UW Anthropology Curriculum Forecast](https://anthropology.washington.edu/curriculum-forecast)
    - **Instructor Guidance:** Explain clearly *why* this course is being created or changed, what gap it fills in the sub-discipline and department curriculum, and whether it supports a broader curricular initiative or degree option. For course changes, summarize the exact changes being proposed and why they improve student learning; if you previously piloted the class as a special-topics course, note enrollment and student reception. If this proposal has accompanying add/drop/change proposals (Question 18), list their exact course codes here.

17. **General Education Designation Justification** *(conditional textarea — highlights & prompts whenever any Gen Ed designation other than `None` is selected)*
    - **Links:** [UCGE General Education Course Guidelines](https://www.washington.edu/faculty/general-education-course-guidelines/) · [UW Areas of Inquiry & Gen Ed Overview](https://www.washington.edu/uaa/advising/degree-overview/general-education/)
    - **Instructor Guidance:** For **each** General Education designation checked in Question 12, write a substantive paragraph demonstrating how readings, assignments, and learning objectives satisfy UW's specific UCGE criteria (leave blank if `None`). For Areas of Inquiry (`A&H`, `SSc`, `NSc`), explicitly document that **at least 50% of course content** engages that Area's methodologies, contributions, and limitations, and point to the matching Learning Objective(s) and graded assignments on your syllabus. Weak or generic justifications are the single most common reason UCGE returns proposals for revision.

18. **Accompaniments** *(required radio: `Yes` / `No`)*
    - **Links:** [UWCO Approval Process](https://registrar.washington.edu/curriculum/approval-process/) · [UW Parallel 400–500 Courses](https://registrar.washington.edu/curriculum/400-500-parallel-courses/)
    - **Instructor Guidance:** Select `Yes` if this submission must be processed together with another course add, drop, change, or paired 400/500 application so UWCO routes them as a coordinated package. If `Yes`, ensure the accompanying course codes are explicitly named in your Justification (Question 16) and that their effective quarters match.

19. **Curricular Relationships** *(optional textarea)*
    - **Links:** [UW Course Catalog](https://www.washington.edu/students/crscat/) · [UW Parallel 400–500 Courses](https://registrar.washington.edu/curriculum/400-500-parallel-courses/)
    - **Instructor Guidance:** Identify any courses offered jointly or in parallel with this course (including 400/500 pairs), any overlapping or equivalent courses in other UW departments, and any potentially affected units (optional if none). Proactively naming overlapping units—and noting any consultation you have already done with them—prevents surprises during College and UWCO cross-campus review.

---

### Step 4 — Credits, Activities, Weekly Hours & Evaluation

20. **Credit Type** *(required radio: `Fixed`, `Range`, `Multiple`)*
    - **Links:** [UW Academic Credit Policy](https://www.washington.edu/students/reg/credit.html)
    - **Instructor Guidance:** Select `Fixed` for standard single-credit-value courses (e.g., `5` credits), `Range` for variable credit spans (e.g., `1–5` credits for independent study/fieldwork), or `Multiple` when students choose from discrete values (e.g., `3 or 5` credits). Most lecture, seminar, and lab courses use `Fixed` credits; if you choose `Range` or `Multiple`, UWCO requires a clear explanation of how student work scales with credit count in Question 22.

21. **Credit Number** *(required text, e.g. `3`, `5`, `3 or 5`, `2-8`)*
    - **Links:** [UW Academic Credit Policy](https://www.washington.edu/students/reg/credit.html)
    - **Instructor Guidance:** Enter the credit value(s) matching your Credit Type and uploaded syllabus (e.g., `5` for Fixed, `3 or 5` for Multiple, `2-8` for Range). Under [UW Academic Credit Policy](https://www.washington.edu/students/reg/credit.html), **1 quarter credit equals 3 total hours of student effort per week** across a 10-week quarter (30 total hours per credit). Double-check that your weekly hours in Question 24 add up to `3 × credits`.

22. **Multiple, Range, or 0 Credit Comment** *(conditional textarea — highlights when `Range` or `Multiple` is chosen)*
    - **Links:** [UW Academic Credit Policy](https://www.washington.edu/students/reg/credit.html)
    - **Instructor Guidance:** Leave blank for `Fixed`-credit courses. For `Multiple`, `Range`, or `0`-credit courses, spell out concrete differences in instructional time, readings, and graded deliverables at each credit level (for example, what additional assignments or 6 hours/week of work earn 5 credits versus 3 credits). Ensure this credit-scaling breakdown also appears clearly in your uploaded syllabus.

23. **Repeatable for Credit** *(required radio: `No` / `Yes`)*
    - **Links:** [UW Grading System & Repeating Courses](https://www.washington.edu/students/gencat/front/Grading_Sys.html)
    - **Instructor Guidance:** Select `No` for standard courses whose content stays consistent from quarter to quarter, and `Yes` only when topics, fieldwork, or projects genuinely change each offering (such as special topics, labs, or practicums). If selecting `Yes`, note the maximum repeatable credits in your Justification or Additional Information so Kuali CM can be configured accurately.

24. **Instructional and Additional Hours** *(required 7-row `0`–`15` numeric selector: `Lecture`, `Quiz section`, `Seminar`, `Lab`, `Studio`, `Other`, `Non-instructional hours` + live **Total Hours vs. Credits Calculator**)*
    - **Links:** [UW Academic Credit Policy](https://www.washington.edu/students/reg/credit.html)
    - **Instructor Guidance:** Enter weekly hours (`0` if not applicable) across all seven activity rows so they match your syllabus identically. Per [UW Academic Credit Policy](https://www.washington.edu/students/reg/credit.html), total weekly hours should equal **3 × credits** in a 10-week quarter—typically 1 hour in-class + 2 hours non-instructional per credit (e.g., 5 credits = 5 lecture/quiz + 10 non-instructional = 15 hrs/week), or for **laboratory work**, 2 lab hours + 1 prep hour per credit. The built-in calculator below will flag any mismatch before you submit.

25. **Additional Information (Activities and Hours)** *(optional textarea)*
    - **Links:** [UW Academic Credit Policy](https://www.washington.edu/students/reg/credit.html) · [UW Final Examination Guidelines](https://www.washington.edu/students/reg/examguide.html)
    - **Instructor Guidance:** Use this optional box if the course runs for fewer than 10 weeks (e.g., Summer A-term or B-term, where weekly hours scale up to preserve 30 total hours per credit), involves fieldwork/excursions, or includes `"Other"` instructional hours in Question 24. Explaining compressed schedules or non-standard contact hours here prevents follow-up queries from College and UWCO reviewers.

26. **Evaluation Details** *(required textarea, **max 1,000 chars** with live counter)*
    - **Links:** [UW Registrar Syllabus Policies & Guidelines](https://registrar.washington.edu/staff-faculty/syllabus/) · [Teaching@UW: Creating Your Syllabus](https://teaching.washington.edu/course-design/creating-your-syllabus/) · [UW Final Examination Guidelines](https://www.washington.edu/students/reg/examguide.html)
    - **Instructor Guidance:** List every graded activity—assignment name, format (exam, paper, lab, presentation, participation), and exact percentage weight—making sure percentages **sum to exactly 100%** and match your syllabus identically (maximum 1,000 characters). Under UW guidelines, **if Participation exceeds 10% of the final grade, your syllabus must include an explicit participation grading rubric** (an adaptable 4-level rubric is included in the Department Syllabus Template). Avoid overweighting attendance, remember that peer grading may not replace instructor grading, and note that any extra credit must be equally available to all students outside political/social expression or off-hours travel.

27. **Delivery Mode** *(required checkboxes: `In person (required for courses taught in the academic year)`, `Distance Learning (DL, available for summer only)`)*
    - **Links:** [UW Curriculum Office Guidance](https://registrar.washington.edu/curriculum/) · [UW Privacy Office Online Conferencing Guidance](https://privacy.uw.edu/policies/online-conferencing/)
    - **Instructor Guidance:** Select `In person` for all academic-year (Autumn, Winter, Spring) courses; select `Distance Learning (DL)` only for 100% online courses taught during Summer quarter. If proposing a `DL` course, confirm your syllabus explains synchronous vs. asynchronous weekly engagement, technology requirements, and FERPA-compliant recording/conferencing practices (Canvas/Zoom/Panopto).

28. **Grading System** *(required radio: `Standard Grading System`, `Permanent CR/NC grading only`)*
    - **Links:** [UW Grading System](https://www.washington.edu/students/gencat/front/Grading_Sys.html) · [UW Registrar Incomplete Grade Policy](https://registrar.washington.edu/grades/incomplete-grade-policy/) · [Student Governance Policy Ch. 110](https://policy.uw.edu/directory/sgp/sgp-110-grades-honors-and-scholarship/#0)
    - **Instructor Guidance:** Most courses use the **Standard Grading System** (`4.0` down to `0.7` in `0.1` increments, plus `0.0`); make sure any undergraduate percentage-to-grade table in your syllabus extends all the way down to **0.7** (never stop at 1.0, as 0.7 is the lowest passing grade and grades 0.1–0.6 auto-convert to 0.0). Choose **Permanent CR/NC grading only** solely when the course is never numerically graded (competence consistent with ≥0.7 awards `CR` without affecting GPA). Note that students may still independently elect S/NS on standard-graded courses, though S/NS credits cannot satisfy major or Gen Ed requirements.

---

### Step 5 — Learning Objectives, Required Policies & Syllabus Upload

29. **Learning Objectives** *(required textarea, **max 2,000 chars** with live counter + 1-click required-prefix helper)*
    - **Links:** [Teaching@UW: Creating Your Syllabus](https://teaching.washington.edu/course-design/creating-your-syllabus/) · [UCGE General Education Course Guidelines](https://www.washington.edu/faculty/general-education-course-guidelines/)
    - **Instructor Guidance:** Paste your learning objectives directly from your syllabus (maximum 2,000 characters), beginning verbatim with: `"By the end of this course, students will demonstrate the ability to:"`. Include **4–6 specific, measurable objectives** using observable action verbs (e.g., *analyze, evaluate, design, compare, synthesize*—avoid vague verbs like *"understand"* or *"appreciate"*). If requesting a General Education Area of Inquiry (`A&H`, `SSc`, `NSc`), explicitly connect at least one learning objective to that Area's inquiry methods so UCGE reviewers can verify alignment immediately.

30. **Religious Accommodations Acknowledgement** *(required checkbox)*
    - **Links:** [UW Religious Accommodations Policy](https://registrar.washington.edu/staff-faculty/religious-accommodations-policy/) · [Religious Accommodations Request Form](https://registrar.washington.edu/students/religious-accommodations-request/)
    - **Instructor Guidance:** Washington state law (`RCW 28B.137.010`) and the UW Curriculum Office require every syllabus to include UW's **verbatim, unedited** Religious Accommodations paragraph with links to the policy and the 2-week student request form. This exact text is already built into the [UW Anthropology Syllabus Template](https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0)—**do not amend or delete any wording**, as modifying it automatically delays UWCO approval.

31. **Upload Course Syllabus** *(required `.pdf`, `.docx`, or `.doc` up to 10 MB, verified by extension + magic bytes, saved privately in Drive as `<Prefix>_<Number>_v<N>_<OriginalName>`)*
    - **Links:** [UW Anthropology Syllabus Template](https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0) · [UW Registrar Syllabus Guidelines](https://registrar.washington.edu/curriculum/syllabus-guidelines/) · [CAS Syllabus Template (PDF)](https://admin.artsci.washington.edu/sites/default/files/inline-files/Syllabus%20Template%20CAS.pdf) · [Teaching@UW: Making Your Syllabus Accessible (ADA Title II)](https://teaching.washington.edu/inclusive-accessible/making-course-materials-accessible/syllabus/) · [UW Medical Excuse Notes FAQs](https://registrar.washington.edu/staff-faculty/syllabus/medical-notes-faqs/) · [Teaching@UW: AI Course Policies](https://teaching.washington.edu/course-design/ai/ai-course-policies/) · [UW DRS](https://www.washington.edu/drs/) · [UW Civil Rights Compliance](https://www.washington.edu/civilrights/)
    - **Instructor Guidance:** Build your syllabus from the [UW Anthropology Syllabus Template](https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0), delete the top instructions section and all `[INSTRUCTOR: ...]` brackets, and verify that your title, credits, weekly hours, grading weights (summing to 100%, scale down to `0.7`), weekly 10-week + Finals schedule, verbatim Religious Accommodations statement, **no-medical-notes policy** (UW prohibits requiring or accepting medical documentation for absences), explicit generative AI policy, and ADA Title II accessibility structure (Heading 1/2/3 styles, descriptive link text, labeled table headers) are intact. For **course change applications**, highlight newly added text in **yellow** (or attach a concise summary of removals) so reviewers can spot changes quickly. Upload a clean Word (`.docx`, recommended for ADA accessibility) or PDF file—the app will automatically include your course prefix, number, and version in the archived filename.

---

## 5. Pages & User Experience (`app/`)

| View (`?view=...`) | Audience | Key Features |
|---|---|---|
| `?view=apply` *(default for instructors)* | Any `@uw.edu` user | 5-step guided Course Proposal form with live UW Kuali validation (character counters, `&` guard, 20-char abbreviated title check, credit-hour calculator, required Learning Objectives prefix), server-side draft autosave, syllabus upload, Dept Syllabus Template link, and clean confirmation receipt. Also loads existing proposals when opened via `?view=apply&id=<Proposal_ID>` for drafts or revision resubmissions (showing coordinator/chair feedback banner at top). |
| `?view=my-proposals` | Any `@uw.edu` user | **"My Proposals"** tracker showing all drafts, active proposals, revision requests, revision diffs, and final outcomes for the signed-in instructor, with 1-click **Resume Draft**, **Revise & Resubmit**, **View Diff**, and **Print / Save PDF**. |
| `?view=review&id=<Proposal_ID>` | Sub-Discipline Coordinator (matching prefix), Curriculum Chair, Admins, and the Submitting Instructor (read-only) | Unified proposal review workspace: structured summary of all 31 fields, syllabus download/view link, **Revision History & Field Diff** panel, inline **Edit Proposal** mode (for Coordinator/Chair), **Return for Revisions** (requires constructive note), **Approve & Forward to Chair** (Coordinator), **Advance to Faculty Vote / Submitted to UWCO / Approved / Withdrawn** (Chair), **Copy for UW Kuali CM** (structured plain-text block formatted for quick Kuali paste), and **Print / Save PDF**. |
| `?view=queue` *(default for Coordinators & Chair)* | Sub-Discipline Coordinators (own prefix) & Curriculum Chair/Admins (all prefixes) | Clean dashboard with status KPI strip (*Needs Sub-Discipline Review*, *Waiting on Instructor*, *With Curriculum Chair*, *Faculty Vote*, *At UWCO*, *Approved*), prefix & status filter chips, search, 1-click **Open Review**, **Send Reminder**, **Safe Mode** banner/toggle (Chair), and inline **Settings** drawer (Chair-only: coordinator emails, Chair email, reminder intervals, template links). |

---

## 6. Spreadsheet Schema (6 Tabs)

1. **`Settings`**: Key/value pairs (`APP_URL`, `ARCHIVE_FOLDER_ID`, `CHAIR_EMAIL`, `CHAIR_NAME`, `COORD_ARCHY_EMAIL`, `COORD_ARCHY_NAME`, `COORD_BIOA_EMAIL`, `COORD_BIOA_NAME`, `COORD_ANTH_EMAIL`, `COORD_ANTH_NAME`, `ADDITIONAL_ADMIN_EMAILS`, `SYLLABUS_TEMPLATE_URL`, `SAFE_MODE`, `REMIND_COORD_DAYS`, `REMIND_INSTRUCTOR_DAYS`, `REMIND_CHAIR_DAYS`, `MAX_REMINDERS`, `PRIVACY_URL`).
2. **`Proposals`**: One row per proposal (`Proposal_ID` e.g. `CP-2027-001`, `Status`, `Current_Version`, `Subdiscipline`, `Course_Prefix`, `Course_Number`, `Course_Title`, `Application_Type`, `Effective_Quarter`, `Submitter_Email`, `Submitter_Name`, `Assigned_Coordinator_Email`, `Created_At`, `Submitted_At`, `Updated_At`, `Last_Action_By`, `Last_Action_Note`, `Coordinator_Approved_At`, `Chair_Decision_At`, `UWCO_Submitted_At`, `Latest_Syllabus_File_ID`, `Latest_Syllabus_Name`, `Latest_Syllabus_Url`, `Reminder_Count`, `Last_Reminded_At`, `Payload_JSON`).
3. **`Revisions`**: Immutable append-only version history (`Revision_ID`, `Proposal_ID`, `Version_Num`, `Timestamp`, `Actor_Email`, `Actor_Role`, `Action`, `Comment`, `Changed_Fields_JSON`, `Payload_JSON`, `Syllabus_File_ID`, `Syllabus_Name`).
4. **`Email_Log`**: Outgoing email record (`Timestamp`, `Proposal_ID`, `Event`, `Recipient`, `CC`, `Subject`, `Safe_Mode`, `Status`, `Error`).
5. **`Audit_Log`**: Immutable security & governance log (`Timestamp`, `Actor_Email`, `Action`, `Proposal_ID`, `Before_Status`, `After_Status`, `Details_JSON`).
6. **`Logs`**: Operational errors/warnings (auto-pruned after 90 days).

---

## 7. Security, Privacy & Testing Standards

- **Auth & Access Control:** Deploy as `Execute as: Me`, `Access: UW domain only`. Every `doGet` and server RPC verifies `Session.getActiveUser().getEmail()` ends in `@uw.edu`. Sub-discipline coordinators can only read/act on proposals matching their prefix; instructors can only read/edit their own proposals (and only edit while `DRAFT` or `REVISIONS_REQUESTED`); Chair-only actions (`Settings`, `Safe Mode`, Chair decisions) enforce `assertChair_()`.
- **Concurrency & Safety:** `LockService.getScriptLock()` around all state transitions; `sanitizeSheetCell_()` against formula injection; `safeHref_()` URL allowlist; magic-byte + extension validation on syllabus uploads (rejecting `.html`/`.js`/`.exe`/`.svg` and macro-enabled files); private Drive permissions (`PRIVATE`/`NONE`, shared strictly with submitter, assigned coordinator, and Chair).
- **Zero-Leak Interactive Demo:** Add a synthetic-data demo builder (`course-proposal-workflow/scripts/build-demo.js`) generating interactive pages for Instructor Application, My Proposals, Coordinator Review (with live field diff), and Chair Committee Queue — zero real UW names/emails/IDs.
- **Automated Verification (`app/tests/`):** Local Node.js unit & integration tests covering:
  1. All 31 field validations (character limits, `&` guard, 20-char abbrev title, hours calculator, Learning Objectives prefix, conditional fields).
  2. Full state machine transitions & role-based access enforcement (instructor vs ARCHY/BIO A/ANTH coordinator isolation vs Chair).
  3. Coordinator direct-edit diff engine & revision history preservation.
  4. Email rendering, Safe Mode redirection, and reminder eligibility rules.
  5. Combined Apps Script V8 global scope compilation & inline HTML/JS syntax + headless Chrome visual verification across desktop and mobile (`390px`).

---

## 8. Phased Build Roadmap

- **Phase 1 — Core Backend & Schema (`Config.gs`, `SheetAdmin.gs`, `ProposalCore.gs`, `ProposalService.gs`, `EmailService.gs`, `Automation.gs`, `WebApp.gs`, `appsscript.json`):** Spreadsheet initializer (`Curriculum Proposals` sheet menu), all 31-field validation & diff logic, Drive syllabus upload/versioning, state machine, email notifications with Safe Mode, daily reminder trigger, and `doGet` router.
- **Phase 2 — Guided UI Pages (`ApplyPage.html`, `MyProposalsPage.html`, `ReviewPage.html`, `QueuePage.html`):** Shared UW Husky/Teal shell, 5-step proposal form with Kuali validators & hours calculator, My Proposals tracker, Coordinator/Chair review & inline edit + diff view, Kuali CM copy export, Print/Save PDF, and Queue dashboard + Chair Settings drawer.
- **Phase 3 — Tests, Zero-Leak Demo, Chrome Inspection & Setup Docs (`app/tests/`, `scripts/build-demo.js`, `README.md`):** Automated Node test suite, headless Chrome desktop + mobile verification, zero-leak interactive demo, and step-by-step setup/deployment runbook (`clasp` setup, sheet creation, Settings setup, trigger setup).
- **Phase 4 — Live Setup & Deployment (With Your New Sheet/Script ID):** Wire your new Google Sheet ID, Drive Archive Folder ID, and `.clasp.json`, push & deploy live, run a Safe Mode end-to-end test, and update root `readme.md`.
