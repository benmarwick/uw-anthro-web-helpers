# Course Proposal & Change Review Workflow (UW Anthropology)

A standalone Google Apps Script web app inside UW Google Workspace that replaces the static Google Form for UW Anthropology **New Course**, **Course Change**, **Joint-List**, and **Summer Distance Learning** applications with a guided multi-stage review workflow:

1. **Instructor submits** a 5-step guided application covering all 31 UW Kuali CM & Anthropology fields, with built-in UW policy guidance, direct links to UW Registrar / UCGE / Teaching@UW resources and the [Department Syllabus Template](https://docs.google.com/document/d/1ATOLepe42aqrdBXvVSd7aZia_hoi8vPBcM_3NuRtttU/edit?tab=t.0), live character counters, `&`-in-title guard, `1 credit = 3 hrs/week` calculator, and versioned private Drive syllabus upload.
2. **Sub-Discipline Curriculum Coordinator** (`ARCHY`, `BIO A`, or `ANTH`, configured in `Settings`) is notified automatically and reviews the submission in their sub-discipline queue — returning it to the instructor for changes, editing fields directly (recording an immutable revision snapshot + highlighted `Before → After` diff and notifying the instructor), or approving and forwarding it to the **Chair of the Curriculum Committee** (CC'ing the instructor).
3. **Curriculum Committee Chair** reviews proposals across all three sub-disciplines in the Committee Queue, advances approved proposals through **Department Faculty Vote** → **Submitted to UW Curriculum Office (Kuali CM)** → **Approved**, copies formatted fields via 1-click **"Copy for UW Kuali CM"**, and manages coordinator emails, reminder intervals, and **Safe Mode** directly in the web app.

See [PLAN.md](PLAN.md) for the complete architecture, field-by-field UW policy mapping, and state machine diagram.

---

## Workflow Stages

```mermaid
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

---

## Pages (`?view=...`)

| View | Audience | Purpose |
|---|---|---|
| `?view=apply` | Any `@uw.edu` instructor | 5-step guided course application (all 31 fields, live Kuali CM checks, server-side draft save, syllabus upload, revision resubmission) |
| `?view=my-proposals` | Any `@uw.edu` instructor | Live status tracker for own drafts, active proposals, revision requests, and coordinator edit diffs |
| `?view=review&id=<Proposal_ID>` | Submitter (read-only), matching Prefix Coordinator, Chair/Admins | Full 31-field review workspace, syllabus download, inline editing, revision history + `Before → After` diffs, workflow actions, 1-click **Copy for UW Kuali CM**, and **Print / Save PDF** |
| `?view=queue` | Coordinators (own prefix) & Chair/Admins (all prefixes) | Filterable review queue, status KPIs, manual reminder buttons, Safe Mode toggle, and Chair `Settings` drawer |

---

## First-Time Live Setup (Phase 4)

1. **Create storage in your UW Google account:**
   - Create a new Google Sheet (e.g., `UW Anthropology Course Proposals`) and copy its Spreadsheet ID.
   - Create a private Google Drive folder (e.g., `Course_Proposals_Archive`) and copy its Folder ID.
2. **Create & link the Apps Script project (`clasp`):**
   ```bash
   cd course-proposal-workflow/app
   npx @google/clasp create --type standalone --title "UW Anthro Course Proposal Workflow"
   ```
   Set `SPREADSHEET_ID` and `ARCHIVE_FOLDER_ID` in `app/Config.gs` (or Script Properties).
3. **Push & deploy as a UW-domain web app:**
   ```bash
   cd course-proposal-workflow/app
   npx @google/clasp push --force
   npx @google/clasp deploy --description "Initial deployment (Safe Mode ON)"
   ```
   Copy the resulting `/exec` URL into `Settings.APP_URL` (and `Config.gs`).
4. **Initialize tabs & configure coordinators:**
   - Open your Google Sheet and run **Anthro Curriculum → Initialize / Repair Tabs** (creates `Settings`, `Proposals`, `Revisions`, `Email_Log`, `Audit_Log`, `Logs`).
   - Open `?view=queue` as Chair, expand **Curriculum Settings & Coordinator Routing**, enter the `ARCHY`, `BIO A`, and `ANTH` coordinator `@uw.edu` emails, and run an end-to-end test with **Safe Mode ON** (all emails redirect only to `CHAIR_EMAIL`).
   - When verified, click **Turn Safe Mode OFF (Go Live)** and optionally run **Anthro Curriculum → Create Daily Reminder Trigger (9 AM)** in the sheet menu.

---

## Local Tests & Zero-Leak Interactive Demo

Run the local Node.js verification suite from the repository root:

```bash
node course-proposal-workflow/app/tests/course_proposal.test.js
```

Build the 100% offline zero-leak interactive demo (synthetic `@demo.example.edu` personas, zero UW login required):

```bash
node course-proposal-workflow/scripts/build-demo.js
```

Then open `course-proposal-workflow/demo-site/index.html` in any browser.

---

## Privacy and Access

- **UW Google Workspace only:** All proposal records, revision snapshots, uploaded syllabi, logs, and emails stay exclusively inside University of Washington Google Workspace under the Curriculum Chair's UW account. **Zero AI** runs anywhere in the app.
- **Role-based access control:** Deployed with **Execute as: Me** and **Access: UW domain only**. Every page and RPC verifies a signed-in `@uw.edu` account. Instructors can view/edit only their own proposals; sub-discipline coordinators (`ARCHY`, `BIO A`, `ANTH`) can view/act only on proposals matching their prefix; Chair-only settings, Safe Mode, and final committee transitions require Chair/Admin authorization. Uploaded syllabi are stored privately (`PRIVATE`/`NONE`) and shared only with the submitting instructor, assigned coordinator, and Curriculum Chair.
- **Audit & retention:** Every submission, edit, status change, reminder, and settings change is recorded in `Audit_Log` and `Revisions`. Operational `Logs` auto-prune after 90 days.
- **Contact:** Questions or access requests should go to the Chair of the UW Anthropology Curriculum Committee (`bmarwick@uw.edu`).
