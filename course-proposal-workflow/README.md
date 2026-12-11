# Course Proposal & Change Review Workflow (UW Anthropology)

A standalone Google Apps Script web app inside UW Google Workspace that replaces the static Google Form for UW Anthropology **New Course**, **Course Change**, **Joint-List**, and **Summer Distance Learning** applications with a guided multi-stage review workflow:

1.  **Instructor submits** a 5-step guided application covering all 31 UW Kuali CM & Anthropology fields, with built-in UW policy guidance, direct links to UW Registrar / UCGE / [Teaching\@UW](mailto:Teaching@UW){.email} resources and the [Department Syllabus Template](https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0), live character counters, `&`-in-title guard, `1 credit = 3 hrs/week` calculator, and versioned private Drive syllabus upload.
2.  **Sub-Discipline Curriculum Coordinator** (`ARCHY`, `BIO A`, or `ANTH`, configured in `Settings`) is notified automatically and reviews the submission in their sub-discipline queue — returning it to the instructor for changes, editing fields directly (recording an immutable revision snapshot + highlighted `Before → After` diff and notifying the instructor), or approving and forwarding it to the **Chair of the Curriculum Committee** (CC'ing the instructor).
3.  **Curriculum Committee Chair** reviews proposals across all three sub-disciplines in the Committee Queue, advances approved proposals through **Department Faculty Vote** → **Submitted to UW Curriculum Office (Kuali CM)** → **Approved**, copies formatted fields via 1-click **"Copy for UW Kuali CM"**, and manages coordinator emails, reminder intervals, and **Safe Mode** directly in the web app.

See [PLAN.md](PLAN.md) for the complete architecture, field-by-field UW policy mapping, and state machine diagram.

------------------------------------------------------------------------

## Workflow Stages

``` mermaid
flowchart LR
    D["DRAFT"] --> SR["SUBDISCIPLINE_REVIEW\n(ARCHY / BIO A / ANTH Coordinator)"]
    SR -->|Return| RR["REVISIONS_REQUESTED\n(Instructor revises)"]
    RR -->|Resubmit| SR
    SR -->|Approve\n(optional direct edit + diff)| CR["CHAIR_REVIEW\n(Curriculum Chair)"]
    CR -->|Return| RR
    CR --> FV["FACULTY_VOTE"]
    FV --> UW["SUBMITTED_TO_UWCO\n(Kuali CM)"]
    CR -.-> UW
    UW --> AP["APPROVED"]
```

------------------------------------------------------------------------

## Pages (`?view=...`)

| View | Audience | Purpose |
|------------------------|------------------------|------------------------|
| `?view=apply` | Any `@uw.edu` instructor | 5-step guided course application (all 31 fields, live Kuali CM checks, server-side draft save, syllabus upload, revision resubmission) |
| `?view=my-proposals` | Any `@uw.edu` instructor | Live status tracker for own drafts, active proposals, revision requests, and coordinator edit diffs |
| `?view=review&id=<Proposal_ID>` | Submitter (read-only), matching Prefix Coordinator, Chair/Admins | Full 31-field review workspace, syllabus download, inline editing, revision history + `Before → After` diffs, workflow actions, 1-click **Copy for UW Kuali CM**, and **Print / Save PDF** |
| `?view=queue` | Coordinators (own prefix) & Chair/Admins (all prefixes) | Filterable review queue, status KPIs, manual reminder buttons, Safe Mode toggle, and Chair `Settings` drawer |

------------------------------------------------------------------------

## Live Deployment & Resources (UW Google Workspace)

| Resource | Link |
|------------------------------------|------------------------------------|
| **Instructor Application Form (`?view=apply`)** | <https://script.google.com/a/macros/uw.edu/s/AKfycbyMszlmslQgj391DdMk8IcxFLshbcJ9iCxKS-oTbnIywIqMeBahrqYMtptHpUiQDEqX/exec?view=apply> |
| **My Proposals Tracker (`?view=my-proposals`)** | <https://script.google.com/a/macros/uw.edu/s/AKfycbyMszlmslQgj391DdMk8IcxFLshbcJ9iCxKS-oTbnIywIqMeBahrqYMtptHpUiQDEqX/exec?view=my-proposals> |
| **Coordinator / Chair Review Queue (`?view=queue`)** | <https://script.google.com/a/macros/uw.edu/s/AKfycbyMszlmslQgj391DdMk8IcxFLshbcJ9iCxKS-oTbnIywIqMeBahrqYMtptHpUiQDEqX/exec?view=queue> |
| **Master Google Sheet (6 tabs)** | <https://docs.google.com/spreadsheets/d/1Zk0QcjZVRd75Htd4n_pUxq6XLCbQJlZJ6tQfVW3I5N8/edit> |
| **Apps Script Project** | <https://script.google.com/d/1Ng_FLWI0naQe0JJlRUxfvcaoPvlUbUDIa3M7ZbzAZvXagfNaPFRW_fNv/edit> |

### One-Time Activation & Coordinator Setup

1.  **Authorize & initialize tabs + Drive folder (once):** Open the [Master Google Sheet](https://docs.google.com/spreadsheets/d/1Zk0QcjZVRd75Htd4n_pUxq6XLCbQJlZJ6tQfVW3I5N8/edit) and click **Anthro Curriculum → Initialize / Repair Tabs** (or run `cpInitializeSpreadsheet` once in the Apps Script editor). This approves OAuth scopes, creates all 6 tabs (`Settings`, `Proposals`, `Revisions`, `Email_Log`, `Audit_Log`, `Logs`), removes empty `Sheet1`, and auto-creates a private Drive folder (`UW Anthro Course Proposal Syllabi (Private)`) saving its ID into `Settings`.
2.  **Add sub-discipline coordinator names & emails:** Open the [Review Queue (`?view=queue`)](https://script.google.com/a/macros/uw.edu/s/AKfycbyMszlmslQgj391DdMk8IcxFLshbcJ9iCxKS-oTbnIywIqMeBahrqYMtptHpUiQDEqX/exec?view=queue) as Chair, expand **Curriculum Settings & Coordinator Routing**, and enter each coordinator's **Name** and `@uw.edu` **Email** for `ARCHY`, `BIO A`, and `ANTH`. The coordinator's name is immediately shown to instructors on the form before they submit.
3.  **(Optional) Enable the Gemini 2.5 Flash-Lite drafting helper:** Get a free Google AI Studio API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey), then open the Master Google Sheet and click **Anthro Curriculum → Set / Update Gemini API Key (Private)** to save it into private Apps Script `Script Properties` (never stored in the sheet or GitHub). Instant built-in helpers for Q6, Q13, and Q17 always work even without a key.
4.  **Test in Safe Mode, then Go Live:** Safe Mode starts **ON** (all emails redirect only to `CHAIR_EMAIL`). Run a test submission, then click **Turn Safe Mode OFF (Go Live)** in Settings and optionally run **Anthro Curriculum → Create Daily Reminder Trigger (9 AM)** in the sheet menu.

### Redeploying Code Updates

``` bash
cd course-proposal-workflow/app
npx @google/clasp push --force
npx @google/clasp deploy -i AKfycbyMszlmslQgj391DdMk8IcxFLshbcJ9iCxKS-oTbnIywIqMeBahrqYMtptHpUiQDEqX -d "Update description"
```

------------------------------------------------------------------------

## Local Tests & Zero-Leak Interactive Demo

Run the local Node.js verification suite from the repository root:

``` bash
node course-proposal-workflow/app/tests/course_proposal.test.js
```

Build the 100% offline zero-leak interactive demo (synthetic `@demo.example.edu` personas, zero UW login required):

``` bash
node course-proposal-workflow/scripts/build-demo.js
```

Then open `course-proposal-workflow/demo-site/index.html` in any browser.

------------------------------------------------------------------------

## Privacy and Access

- **UW Google Workspace & Optional AI Helper:** All proposal records, revision snapshots, uploaded syllabi, logs, and emails stay inside University of Washington Google Workspace under the Curriculum Chair's UW account. Course proposals contain **zero student/FERPA records** (only proposed course catalog text). When an optional `GEMINI_API_KEY` is configured in private Apps Script `Script Properties`, clicking **Suggest with AI** sends only the course title, prefix/number, catalog description, and selected General Education labels to Gemini 2.5 Flash-Lite to draft suggestions for Q6, Q13, or Q17 (no user emails or student data are ever sent). Instant rule-based suggestions work locally with zero external calls.
- **Role-based access control:** Deployed with **Execute as: Me** and **Access: UW domain only**. Every page and RPC verifies a signed-in `@uw.edu` account. Instructors can view/edit only their own proposals; sub-discipline coordinators (`ARCHY`, `BIO A`, `ANTH`) can view/act only on proposals matching their prefix; Chair-only settings, Safe Mode, and final committee transitions require Chair/Admin authorization. Uploaded syllabi are stored privately (`PRIVATE`/`NONE`) and shared only with the submitting instructor, assigned coordinator, and Curriculum Chair.
- **Audit & retention:** Every submission, edit, status change, reminder, and settings change is recorded in `Audit_Log` and `Revisions`. Operational `Logs` auto-prune after 90 days.
- **Contact:** Questions or access requests should go to the Chair of the UW Anthropology Curriculum Committee (`bmarwick@uw.edu`).
