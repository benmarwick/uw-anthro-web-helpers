---
editor_options:
  markdown:
    wrap: 72
---

# TA Evaluation System (UW Anthropology, ASE Evaluations)

> **Part of the UW Anthropology Graduate Student Workflows suite.** See
> the [Master Graduate Student Workflows
> Guide](../README.md) for the cross-app system map,
> visual and email identity matrix, shared roles, and `clasp` deployment
> reference.

A multi-step Teaching Assistant / Academic Student Employee (ASE)
evaluation, response, digital signature, and PDF archiving system for
the **University of Washington Department of Anthropology**, built
inside UW Google Workspace.

The app digitizes the department's paper [Academic Student Employee
(ASE) Evaluation
Form](examples/Academic%20Student%20Employee%20%28ASE%29%20Evaluation%20Form.pdf):
instructors rate an ASE's 30 job duties, the ASE reviews the feedback,
writes a self-evaluation, and uploads a time sheet, the instructor gives
a final sign-off, and the system archives a signed UW-branded PDF in
Drive and emails it to the instructor, the TA, and `agp-advisor@uw.edu`.

## Links

- **Master spreadsheet:**
  <https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit>
- **Web app (deployment):**
  <https://script.google.com/a/macros/uw.edu/s/AKfycbxjtb3CKSgW2YnCkNa_Zk6EZVxs8Ddk38JWuTUu6puNs6BTcA6dnmD42dzKQYR4LXD2/exec>
- **Apps Script project:**
  <https://script.google.com/home/projects/1_PrgQr69MHSwukvT4HNUIdcA03iaYlBtogtrDWvjA8F2lojDMZHX2NTu>
- **Companion MyAnthGrad page (task Q5):** [TA Allocation Q5
  (TA Evaluations)](../ta-allocation-workflow/README.md) (pushes
  assignments, launches/reminds rows, edits `Settings` deadlines, and
  syncs signed PDFs)
- **Privacy policy:** [Privacy Policy](#privacy-policy)

------------------------------------------------------------------------

## Quick Start: Send Evaluations for a Quarter

> **Using the TA Allocation system?** Most quarters you do not need to
> type rows manually here. In **Q5 (TA Evaluations)** on the [MyAnthGrad
> page](../ta-allocation-workflow/README.md), you can push confirmed
> assignments straight into `TA_Evaluations`, adjust the quarter's
> deadlines, launch pending invites, send reminders, and sync signed
> PDFs back. Use the spreadsheet steps below whenever you want to launch
> or troubleshoot directly in the master sheet.

### Step 0. Confirm the Script Is Attached

1.  Open the [master
    spreadsheet](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit)
    and confirm the **TA Evaluation System** menu appears after **Help**
    (reload once if needed).
2.  If the menu is missing or the Apps Script project is empty, follow
    [§10. Setup and Deployment](#10-setup-and-deployment).

### Step 1. Prepare Evaluation Rows

For each TA in each course (a course with three TAs needs three rows),
collect the course code (`ANTH 101`), quarter (`Autumn 2026`), and the
instructor's and TA's names and UW Google sign-in addresses
(`netid@uw.edu`, verifiable in the [UW
Directory](https://directory.uw.edu)). Each form opens only for the
exact `@uw.edu` address in its row (case and extra spaces are ignored,
but aliases such as `jane.doe@uw.edu` instead of `jdoe@uw.edu` or
personal Gmail accounts will block access).

### Step 2. Enter Rows in `TA_Evaluations`

Open the **TA_Evaluations** tab (if missing or blank, choose **TA
Evaluation System \> Initialize Sheets**). Fill in columns B to G only
on the first empty rows below prior quarters:

| Column | Heading | What to type | Example |
|----|----|----|----|
| A | `Evaluation_ID` | Leave blank (Launch assigns the next number) | `EVAL-1004` |
| B | `Course_Code` | Course prefix and number | `ANTH 101` |
| C | `Term` | Quarter and year (`Autumn 2026`, `AUT 2026`, `AU26`, or `Fall 2026`) | `Autumn 2026` |
| D | `Prof_Name` | Instructor name as it appears after "Dear" | `Prof. Jane Doe` |
| E | `Prof_Email` | Instructor UW sign-in email | `jdoe@uw.edu` |
| F | `TA_Name` | TA full name | `Alex Johnson` |
| G | `TA_Email` | TA UW sign-in email | `ajohnson@uw.edu` |
| H | `Status` | Type `NOT_STARTED` only when ready to send | `NOT_STARTED` |

Leave columns I to R empty. For a first-time trial run, add one row with
`ADMIN_EMAIL` as both instructor and TA and mark only that row
`NOT_STARTED`.

### Step 3. Launch

1.  Choose **TA Evaluation System \> Launch Selected Evaluation(s)**.
2.  **Launching sends every row marked `NOT_STARTED`, not only
    highlighted cells.** Rows with other statuses are skipped.
3.  The confirmation box reports how many rows launched, lists any
    skipped rows (non-`@uw.edu` address or identical instructor/TA
    address except for an `ADMIN_EMAIL` self-test), and flags any `Term`
    missing from the `Settings` quarter-end table.
4.  Each launched row moves to `PROF_EVAL_PENDING` and sends the
    instructor a minimalist plain-prose email (`[TA Evaluation]`
    subject, warm-ochre `#8A5A00` top rule, inline personal link, due
    date, time estimate `EVAL_MINUTES`, and policy links to UW EO 28,
    Graduate School Policy 5.1, and UAW ASE Contract Article 22). The
    web forms open with a UW purple (`#4B2E83`) banner and scope box.

Due dates default to **14 / 7 / 0 days** before the quarter's last day
of finals (`MIN_STEP_DAYS = 3` for late starts; `DUE_DAYS = 14` fallback
for unknown or ended terms). Edit or extend dates anytime in the
**`Settings`** tab or task Q5 (TA Evaluations) on
MyAnthGrad; see [§9](#9-configuration-settings-sheet-and-configgs) for full
rules and mid-quarter caveats.

### Step 4. Follow Progress and Handle Problems

Automatic reminders go out every `REMINDER_INTERVAL_DAYS` (default `5`)
up to `MAX_REMINDERS` (default `2`), and a row moves to `ESCALATED` only
after reminders are exhausted **and** the step is past its due date.
Confirm triggers are active via **TA Evaluation System \> Run Health
Check** (**Triggers Healthy: Yes**; if **No**, run **Create/Refresh All
Triggers**). Do not edit columns H to R manually except as below:

- **Missing email:** Check spam, verify the address in the row, and
  inspect **View Error Logs (Last 50)** and **View Dead Letter Queue**.
- **"This evaluation link is for the instructor / TA" or sign-in
  prompt:** The person is signed in with a different Google account.
  Have them open the link in a private window with the listed `@uw.edu`
  account, or fix the address in the sheet and regenerate the token.
- **Wrong address at launch or regenerated link:** Correct the address
  if needed, choose **Regenerate Token for Evaluation**, enter
  `Evaluation_ID`, and click **Yes** when prompted to email the new link
  (or copy the full URL displayed). To keep existing emailed links valid
  while extending expiry or unlocking legacy rows, run **Unlock & Extend
  Open Evaluations**.
- **Overdue / escalated rows:** Escalation notifies `ADMIN_EMAIL` and
  records `escalatedAt` in `Data_Payload` **without closing the form**,
  so overdue instructors and TAs can still submit immediately using
  their existing link. Any legacy row previously marked
  `Status = ESCALATED` automatically reopens when the verified
  instructor/TA opens their link, when you send a reminder, when you
  save updated deadlines in MyAnthGrad task Q5, or when you run **Unlock &
  Extend Open Evaluations**.

------------------------------------------------------------------------

## 1. Lifecycle

Each row in `TA_Evaluations` moves through a strict state machine,
logged to `Audit_Log`:

| Status | Meaning / Next Action |
|----|----|
| `NOT_STARTED` | Queued; launches on next **Launch Selected Evaluation(s)** (or Q5 launch) |
| `PROF_EVAL_PENDING` | Waiting for instructor evaluation (`prof_eval`, §5) |
| `TA_RESPONSE_PENDING` | Waiting for TA self-evaluation and time sheet upload (`ta_respond`, §5) |
| `PROF_SIGN_PENDING` | Waiting for instructor final sign-off (`prof_sign`, §5) |
| `PDF_GENERATING` | Background one-off trigger building and emailing the signed PDF (§6) |
| `COMPLETED` | Signed PDF archived in Drive and emailed to instructor, TA, and `COMPLETION_CC_EMAIL` (`agp-advisor@uw.edu`); token cleared |
| `ESCALATED` | Legacy overdue status (new escalations keep `Status` open and store `escalatedAt` in `Data_Payload`; legacy `ESCALATED` rows auto-reopen on verified access, deadline save, reminder, or **Unlock & Extend Open Evaluations**) |

------------------------------------------------------------------------

## 2. Technical Stack and File Structure

- **Platform:** Google Apps Script (V8; 16 pushed files: 12 `.gs`, 3
  `.html`, `appsscript.json`), HTML Service (`Index.html`,
  `ErrorView.html`, `CompletedView.html`), Sheets (5 tabs; `Sheets` v4
  advanced service enabled), Docs (programmatic PDF builder, no
  template doc), Drive (archive folder + `Time sheets` subfolder),
  Gmail (`GmailApp`).
- **OAuth scopes (`appsscript.json`):** `spreadsheets`, `documents`,
  `drive`, `gmail.send`, `script.send_mail`
  (`https://www.googleapis.com/auth/script.send_mail`),
  `script.scriptapp`, `script.container.ui`, `userinfo.email`
  (`script.external_request` removed in least-privilege hardening).

``` text
├── Config.gs             # Defaults, pinned security settings, Settings loader/cache, quarter-end due-date logic, DUTY_LIST_
├── SheetAdmin.gs         # Sheets custom menu (16 items), schema init, launch, sample data, admin dialogs
├── Security.gs           # Access checks, rate limiting, input/cell sanitization, stage validation, sheet protection
├── AuditLog.gs           # Append-only audit trail: logEvent(), query helpers
├── Logs.gs               # Structured leveled logging + daily 90-day pruning
├── DeadLetterQueue.gs    # Token-free failed email/PDF retry queue with exponential backoff
├── Alerting.gs           # Threshold checks + HTML-escaped hourly consolidated admin alert email
├── WebApp.gs             # doGet (inline draft bootstrap, O(1) token lookup), google.script.run endpoints, state transitions
├── PdfEngine.gs          # Programmatic UW-branded PDF builder + private Drive archive + completion email
├── EmailEngine.gs        # HTML/plain-text email templates (invites, reminders, escalation, completion)
├── Timesheet.gs          # Magic-byte/OOXML macro/size validation, private Drive storage, authenticated instructor download
├── Automation.gs         # Daily 09:00 reminder, escalation, and log-pruning trigger
├── Index.html            # Single dynamic web form UI (UW purple #4B2E83, gold #B7A57A, WCAG 2.1 AA, used-link receipts)
├── ErrorView.html        # Error and wrong-account page template (masked expected email, Switch account, user's open items)
├── CompletedView.html    # Authenticated completion / PDF-in-progress page template (with Print / Save PDF & Next TA handoff)
├── appsscript.json       # Least-privilege manifest (scopes, Sheets v4, V8 runtime, America/Los_Angeles timezone)
├── tests/                # 4 local Node test suites (wave-au3, wave-av, wave-aw, wave-ax)
└── examples/             # Reference paper ASE evaluation form PDF
```

------------------------------------------------------------------------

## 3. Data Model (Google Sheets)

All five tabs are created and updated by **Initialize Sheets** and
protected by **Protect Admin Sheets**:

1.  **`TA_Evaluations` (18 columns):** `Evaluation_ID`, `Course_Code`,
    `Term`, `Prof_Name`, `Prof_Email`, `TA_Name`, `TA_Email`, `Status`,
    `Created_Date`, `Completed_Date`, `Last_Action_Date`,
    `Reminder_Count`, `Secure_Token`, `Token_Expiry`, `Data_Payload`,
    `Final_PDF_Link`, `Final_PDF_File_ID`, `Payload_Version`.
    - `Data_Payload` accumulates stage fields via deep merge:
      `evalBasis`, `visitationDate`, `visitationDescription`,
      `taskStatus` (30 duty ratings), `otherDuties`, `strengths`,
      `concerns`, `feedback`, `responses` (`context`, `self_eval`,
      `looking_ahead`), `timesheetFileId` / `timesheetFileName` /
      `timesheetOriginalName` / `timesheetUploadedAt`, and typed
      signatures with server-recorded timestamps and UW emails.
2.  **`Audit_Log`:** `Timestamp`, `Actor_Email`, `Action` (`LAUNCH`,
    `PROF_EVAL_SUBMIT`, `TA_RESPONSE_SUBMIT`, `PROF_SIGN_SUBMIT`,
    `PDF_GENERATED`, `PDF_FAILED`, `REMINDER_SENT`, `ESCALATED`,
    `TOKEN_REGENERATED`, `MANUAL_OVERRIDE`), `Evaluation_ID`,
    `Old_Status`, `New_Status`, `Details`, `Client_IP` (left blank).
3.  **`Logs`:** `Timestamp`, `Level`, `Function`, `Message`,
    `Context_JSON`, `Actor_Email`, `Evaluation_ID`, `Duration_MS`.
4.  **`Dead_Letter_Queue`:** `ID`, `Created_Timestamp`, `Action`,
    `Payload_JSON`, `Error_Message`, `Error_Stack`, `Retry_Count`,
    `Max_Retries`, `Next_Retry_Timestamp`, `Status`,
    `Last_Attempt_Timestamp`, `Last_Attempt_Error`.
5.  **`Settings`:** `Section`, `Setting`, `Value`, `Description`. Live
    overrides for all editable `Config.gs` values; see
    [§9](#9-configuration-settings-sheet-and-configgs).

------------------------------------------------------------------------

## 4. Web App, Access Checks, and Forms

### Entry Points

- **`doGet`:** `ping` (`pong`, any UW user); `health` (`ADMIN_EMAIL`
  only, read-only); personal form links (`?action=...&token=...`, stage
  decided from row `Status`, not URL `action`). Mutating GET endpoints
  (`?action=regen` and `?action=regen_pdf`) are disabled to prevent
  CSRF; use the owner-only Google Sheets menu instead. On valid form
  loads, `doGet()` uses an O(1) `CacheService` row-index lookup (with
  `TextFinder` fallback on only the `Secure_Token` column) and embeds
  `initialDraftJson` inline so the form hydrates synchronously without a
  post-load `loadDraftData` RPC.
- **Public `google.script.run` functions:** `submitForm`,
  `saveDraftData`, `loadDraftData`, `getTimesheetForSignoff`, plus
  `onOpen` and 16 admin menu items (`assertOwner_`) and 4 trigger
  handlers (`assertTriggerOrOwner_`, which accepts either the script
  owner or `ADMIN_EMAIL` in addition to verified project trigger events,
  supporting Graduate Program Coordinator (GPC) handoff). All other
  functions end in `_`.

### Server-Side Access and Integrity Checks

1.  **Pre-checks (`precheckCaller_`):** valid UUID token shape,
    signed-in UW account (`Session.getActiveUser()`), and per-account
    sliding-window rate limit in `CacheService` (default 30
    submissions/hr, 300 draft saves/hr, hashed keys).
2.  **Row authorization (`loadAuthorizedRow_` / `checkStageAccess_`):**
    matching token, open stage `Status` (legacy `ESCALATED` rows map
    back to their pending stage), valid `@uw.edu` addresses (distinct
    except for an `ADMIN_EMAIL` self-test), and signed-in account
    matching `Prof_Email` or `TA_Email`. `CompletedView.html` requires a
    verified participant or `ADMIN_EMAIL` before rendering any row
    metadata. Once a verified UW participant passes `checkStageAccess_`,
    an expired `Token_Expiry` is automatically extended in-place (capped
    at `MAX_TOKEN_AUTO_EXTENSIONS_`, preserving `Secure_Token`) and
    legacy `ESCALATED` rows self-heal. Reopening a rotated prior-stage
    link renders a read-only receipt of strictly that stage's own
    answers. If a signed-in UW user opens a wrong-account, outdated, or
    bare link, `ErrorView.html` omits `Evaluation_ID` and stranger
    stage/role hints, shows a **Switch account** link, and lists only
    the signed-in user's own open evaluations.
3.  **Field and content enforcement:** per-stage allowlist
    (`STAGE_FIELDS_`), sanitized plain text capped by
    `SECURITY.SANITIZE_MAX_LENGTH` and 45,000 total payload characters,
    universal spreadsheet formula-injection neutralization
    (`sanitizeSheetCell_()`), required fields per stage
    (`validateStageFields_`), and server-recorded signer email and
    timestamp. `saveDraftData` tracks `Last_Draft_Date` separately from
    `Last_Action_Date` so draft saves never suppress reminders or
    escalations.
4.  **Concurrency and rotation:** `LockService` script lock wraps
    re-validation and partial cell writes (`updateRow_`) so autosaves
    cannot overwrite submissions. All stage transitions (including Stage
    3 `prof_sign`) rotate the UUID token
    (`SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE`); completion clears it.

### Web Forms (`Index.html`)

Single WCAG 2.1 AA page with the shared participant header (page-first
browser tab title, deadline, signed-in account with **Switch account**),
purple `TA / ASE Employment Evaluation (Personnel File)` banner, unified
3 px gold `:focus-visible` ring, `prefers-reduced-motion` support, and
two-column scope box distinguishing TA evaluations from the Graduate
Review workflows (see the [Visual and Email Identity
Matrix](../README.md#visual-and-email-identity-matrix)).
Drafts hydrate inline from `doGet()`, autosave to the server with 1 s
debounce (12-hour saved-at timestamps), and never store text in browser
storage. On submit, instructors with additional open evaluations see
direct **Next TA evaluation** handoff links, and `CompletedView.html`
includes an in-page **Print / Save PDF** button (`@media print`).

*(The four web screenshots below were generated November 22, 2026 from
`Index.html` with invented sample data. `5-signed-pdf.png` comes from
the November 16, 2026 test run and predates the PDF's Time Sheet
section.)*

- **Stage 1, Instructor Evaluation (`prof_eval`):** Basis of evaluation,
  30-row duty matrix (`DUTY_LIST_`, with 1-step Undo on **Mark all
  Satisfactory** / **Clear all**), strengths, concerns (with inline
  `Insert "No concerns at this time."` helper), additional feedback
  (min 10 chars), and digital signature.

<details>

<summary>Screenshot: instructor evaluation form</summary>

![The instructor's evaluation form for a test TA, with the basis of
evaluation, the 30-duty rating table, comments and signature filled
in](screenshots/1-instructor-evaluation.png)

</details>

- **Stage 2, TA Response & Time Sheet (`ta_respond`):** Read-only
  instructor evaluation, three required responses (*Context*,
  *Self-evaluation*, *Looking ahead*), required time sheet upload, and
  digital signature.
  - **Time sheet rules (`Timesheet.gs`):** `.pdf`, `.png`,
    `.jpg`/`.jpeg`, `.docx`, or `.xlsx` up to 5 MB, verified server-side
    by magic bytes; `.docx` and `.xlsx` ZIP archives are further checked
    for `[Content_Types].xml` and rejected if macro payloads
    (`vbaProject.bin` or `.bin` streams) are present. Only hours worked
    up to submission day are required (or a short explanation if none).
    Saved with private Drive access (`PRIVATE`/`NONE`) to the archive
    folder's `Time sheets` subfolder as
    `Timesheet_<EvalID>_<Course>_<TA>.<ext>` (never shared in Drive;
    downloaded by the instructor at sign-off via
    `getTimesheetForSignoff`, which verifies the file resides inside the
    `Time sheets` folder).

<details>

<summary>Screenshot: TA response form</summary>

![The TA's response form, showing the instructor's evaluation read-only
above the three self-evaluation answers, the time sheet upload with its
note, and the signature](screenshots/2-ta-response.png)

</details>

- **Stage 3, Instructor Sign-Off (`prof_sign`):** Read-only evaluation
  and TA response, **Download time sheet** button, and final signature.
  Submitting moves the row to `PDF_GENERATING` and displays confirmation
  immediately.

<details>

<summary>Screenshot: instructor sign-off form</summary>

![The instructor's sign-off form, showing the evaluation and the TA's
self-evaluation read-only, the TA's time sheet with a download button,
and the final signature](screenshots/3-instructor-signoff.png)

</details>

![Confirmation page after the final sign-off: the evaluation is signed
and the PDF will be emailed to the instructor and the TA within a few
minutes](screenshots/4-signed.png)

------------------------------------------------------------------------

## 5. PDF Generation (`PdfEngine.gs`)

- **Triggering:** Final sign-off schedules a one-off trigger
  (`generatePendingPdfs`, \~1 minute later). The 10-minute dead-letter
  trigger acts as a backup. Script cache claims (`pdf_claim_<EvalID>`)
  prevent duplicate builds.
- **Build and Archive:** Creates a temporary Google Doc (trashed in
  `finally` even on failure), renders header, metadata, basis, 30-duty
  table, comments, TA self-evaluation, Time Sheet note, signatures (with
  UW account and timestamp), and 7 pt `Evaluation_ID` footer, exports
  `Evaluation_<EvalID>_<Course>_<TAName>.pdf`, checks
  `PDF.MAX_FILE_SIZE_MB`, archives to `ARCHIVE_FOLDER_ID`, and records
  `Final_PDF_Link` / `Final_PDF_File_ID` before emailing.
- **Completion and Retry:** Emails the PDF to instructor and TA with
  `COMPLETION_CC_EMAIL` (`agp-advisor@uw.edu`) copied, marks
  `COMPLETED`, and clears the token. Transient failures retry up to
  `PDF.MAX_RETRIES` with exponential backoff; persistent retryable
  failures keep status `PDF_GENERATING` while DLQ retries are queued (no
  longer reverting to `PROF_SIGN_PENDING`), alert `ADMIN_EMAIL`, and
  enqueue a `GENERATE_PDF` DLQ item. Only non-retryable or non-queued
  failures revert to `PROF_SIGN_PENDING`.

![The three pages of the signed PDF for the test evaluation: details and
duty table, comments, and the TA's self-evaluation with both signature
blocks](screenshots/5-signed-pdf.png)

------------------------------------------------------------------------

## 6. Automation, Alerts, and Health Check

- **Daily trigger (09:00, `Automation.gs`):** Runs
  `checkRemindersAndEscalations()`. Prunes `Logs` and finished
  `Dead_Letter_Queue` entries older than `LOG_RETENTION_DAYS` (90).
  Sends up to `MAX_REMINDERS` reminders spaced `REMINDER_INTERVAL_DAYS`
  apart (automatically extending expiring `Token_Expiry` cells so
  reminders never mail dead links); once reminders are exhausted and the
  step is past its due date, emails `ADMIN_EMAIL` once per stage and
  records `escalatedAt` in `Data_Payload` while keeping `Status` open so
  the form remains accessible. Re-reads each row inside `LockService`
  before updating.
- **10-minute trigger (`DeadLetterQueue.gs`):** Retries failed
  emails/PDFs with exponential backoff (`DEAD_LETTER_BASE_DELAY_MS`, up
  to `DEAD_LETTER_MAX_RETRIES`). Email DLQ items store only
  `{ evaluationId, stage }` (zero live tokens or HTML bodies stored in
  `Dead_Letter_Queue`), rebuilding fresh links from the live row on
  retry; completion PDF retries resolve `Final_PDF_File_ID` from the
  master row and verify its parent folder is `ARCHIVE_FOLDER_ID`. Clears
  `Payload_JSON` once `SUCCESS` is recorded, preserves metadata on
  `MAX_RETRIES_EXCEEDED` so `requeueDeadLetter_()` can replay failed
  jobs, alerts `ADMIN_EMAIL` on `MAX_RETRIES_EXCEEDED`, and finishes any
  waiting `PDF_GENERATING` rows.
- **Hourly trigger (`Alerting.gs`):** Checks PDF failures/hr, email
  failures/hr, trigger failures/24 hr, missing triggers
  (`checkRemindersAndEscalations`, `processDeadLetterQueue`), daily
  email quota usage, DLQ backlog (\>50 pending or \>10 max-retries), and
  stale pending evaluations (\>20 rows inactive \>14 days). Sends a
  consolidated alert email to `ADMIN_EMAIL`.
- **Health Check (`GET /?action=health` or menu item):**
  `ADMIN_EMAIL`-only JSON report summarizing evaluation counts, DLQ
  stats, trigger health, email quota, and checks (`masterSheet`,
  `auditLogSheet`, `logsSheet`, `deadLetterSheet`, `settingsSheet`,
  `templateDoc`, `archiveFolder`). `TEMPLATE_DOC_ID` is legacy and only
  health-checked.

------------------------------------------------------------------------

## 7. Security Notes

See [Shared Privacy, Security, UX, and Performance
Baseline](../README.md#shared-privacy-security-ux-and-performance-baseline)
and §4 access checks above. App-specific controls:

- **Sheet protection & pinned settings:** **Protect Admin Sheets** locks
  all five tabs to `ADMIN_EMAIL` unless
  `SECURITY.SHEET_PROTECTION_ENABLED` is `FALSE` in `Config.gs` /
  `ScriptProperties`. Security-critical keys (`ADMIN_EMAIL`, `APP_URL`,
  `ARCHIVE_FOLDER_ID`, `TEMPLATE_DOC_ID`,
  `SECURITY.SHEET_PROTECTION_ENABLED`) cannot be overridden from the
  editable `Settings` sheet. Share the spreadsheet and archive folder
  only with the owner and Graduate Program Coordinator.
- **Output escaping, sanitization & framing:** HTML templates escape via
  `<?= ?>`, PDFs are plain text (temporary scratch Docs scrubbed before
  deletion, archived PDFs set to private Drive access), alert emails
  HTML-escape all dynamic fields, spreadsheet/log/audit/DLQ writers
  neutralize formula injection (`sanitizeSheetCell_()`), and framing
  uses Google's default protection. Optional CSP nonce is toggled via
  `SECURITY.CSP_NONCE_ENABLED`.
- **Retention:** `Logs` and finished DLQ rows auto-prune after
  `LOG_RETENTION_DAYS`. Evaluation rows, `Audit_Log`, PDFs, and time
  sheets stay until deleted by the custodian after the 6-year ASE
  retention period ([Privacy Policy](#privacy-policy)).

------------------------------------------------------------------------

## 8. Sheets Menu (`SheetAdmin.gs`)

Opening the spreadsheet adds the **TA Evaluation System** menu (16
owner-only items):

- **Initialize Sheets** (creates/updates all five tabs and headers;
  appends missing default rows to `Settings` without overwriting edits)
- **Launch Selected Evaluation(s)** (launches all `NOT_STARTED` rows)
- **Send Reminders / Check Escalations Now**
- **Generate Sample Data** (appends 3 test `NOT_STARTED` rows using the
  caller's email as both instructor and TA)
- **View Audit Log (Last 50)** / **View Error Logs (Last 50)** / **View
  Dead Letter Queue**
- **Process Dead Letter Queue Now**
- **Run Health Check** / **Check Alert Thresholds**
- **Protect Admin Sheets** (protects all five tabs unless
  `SECURITY.SHEET_PROTECTION_ENABLED` is `FALSE` in `Config.gs` /
  `ScriptProperties`)
- **Regenerate Token for Evaluation** (rotates token, reopens legacy
  `ESCALATED` rows, displays the full URL, and optionally emails the
  participant)
- **Regenerate PDF for Evaluation** (owner-only replacement for the
  removed `?action=regen_pdf` GET endpoint; rebuilds and re-archives the
  signed PDF for a completed/pending evaluation)
- **Unlock & Extend Open Evaluations** (reopens any legacy `ESCALATED`
  rows and extends `Token_Expiry` in-place across all open rows while
  preserving existing emailed links)
- **Fix Corrupted Task Keys** (repairs HTML-entity-encoded `taskStatus`
  keys in `Data_Payload`)
- **Create/Refresh All Triggers** (installs daily, 10-minute, and hourly
  triggers)

------------------------------------------------------------------------

## 9. Configuration (`Settings` Sheet and `Config.gs`)

Editable schedule, reminder, logging, and display settings from
`Config.gs` appear in the **`Settings` tab** of the [master
spreadsheet](https://docs.google.com/spreadsheets/d/1hCvDujkSyjmbtH9ZOyntV6Va1c8ye7Hxt0RbSOFIxDc/edit)
(`Section`, `Setting`, `Value`, `Description`), cached via
`CacheService` (`getConfig_()`) and invalidated on edit. Five
security-critical keys (`ADMIN_EMAIL`, `APP_URL`, `ARCHIVE_FOLDER_ID`,
`TEMPLATE_DOC_ID`, and `SECURITY.SHEET_PROTECTION_ENABLED`) are
**pinned** to `Config.gs` / `ScriptProperties` (with strict UW Apps
Script URL validation on `APP_URL`) and are never overridden by the
`Settings` sheet, even though they appear there for reference. Every
other setting falls back to `Config.gs` defaults if blank or invalid.

If the `Settings` tab does not exist yet, choose **TA Evaluation System
\> Initialize Sheets** to create and populate it with all defaults.
Running **Initialize Sheets** again adds any newly introduced keys
without overwriting values you have edited.

### Changing and Extending Dates in the `Settings` Sheet

You can edit dates and schedule rules directly in the `Settings` tab
without touching Apps Script code or redeploying the web app:

- **Shift or extend a quarter's deadlines:** Edit the `YYYY-MM-DD` date
  next to a quarter under `Quarter End Dates` (for example, changing
  `Autumn 2026` from `2026-12-18` to `2026-12-23`), or add new rows at
  the bottom for future quarters (such as `Autumn 2034`).
- **Move an individual stage deadline:** Edit
  `STEP_DAYS_BEFORE_END.prof_eval` (`14`),
  `STEP_DAYS_BEFORE_END.ta_respond` (`7`), or
  `STEP_DAYS_BEFORE_END.prof_sign` (`0`). Negative numbers set the due
  date after the quarter's end (for example, `-3` puts sign-off 3 days
  after the last day of finals).
- **Adjust late starts, unknown terms, and reminders:** Edit
  `MIN_STEP_DAYS` (`3`), `DUE_DAYS` (`14`), `REMINDER_INTERVAL_DAYS`
  (`5`), `MAX_REMINDERS` (`2`), `TOKEN_TTL_DAYS` (`90`), or
  `EVAL_MINUTES` (`10`).

Every **new invitation**, **upcoming reminder**, and **daily escalation
check** immediately picks up changes saved in `Settings`. You can also
edit the selected quarter's end date and the three
`STEP_DAYS_BEFORE_END.*` offsets directly from **Q5 (TA Evaluations)**
on the companion TA Allocation [MyAnthGrad
page](../ta-allocation-workflow/README.md), which reads and writes this
same `Settings` tab.

**Notes when extending deadlines mid-quarter:**

1.  **Already-sent emails do not change retroactively.** Recipients keep
    the due date printed in emails that already went out; they see the
    new due date on their next reminder (or if you email them).
2.  **Existing links stay alive automatically.** Newly launched and
    rotated links expire at
    `max(now + TOKEN_TTL_DAYS, quarterEndDate + 60 days)` (default
    `TOKEN_TTL_DAYS = 90`). Saving deadlines from Q5 automatically
    extends `Token_Expiry` in-place on all open rows for that quarter
    (and reopens any legacy `ESCALATED` rows). If you edit `Settings`
    directly in the spreadsheet, run **TA Evaluation System \> Unlock &
    Extend Open Evaluations** (and even without running it, verified UW
    instructors/TAs who click an expired link auto-extend their expiry
    on sign-in). Step start dates are stored in
    `Data_Payload.stepStartedAt`, so extending `Token_Expiry` never
    shifts reminder counts or due dates.
3.  **Escalated rows stay open.** Automatic escalations notify
    `ADMIN_EMAIL` and stamp `Data_Payload.escalatedAt` without locking
    out the form, and any legacy `ESCALATED` rows auto-reopen on
    verified access, reminder send, Q5 deadline save, or **Unlock &
    Extend Open Evaluations**.
4.  **Reminder spacing is measured from `Last_Action_Date`, not from the
    due date.** Extending a quarter end date updates the due date in
    future emails and delays escalation, while reminders continue to
    fire every `REMINDER_INTERVAL_DAYS` (up to `MAX_REMINDERS`) unless
    you also increase `REMINDER_INTERVAL_DAYS` or `MAX_REMINDERS`.
5.  **Bootstrap and security-pinned rows stay in `Config.gs` /
    `ScriptProperties`.** `SPREADSHEET_ID`, the five `*_SHEET_NAME`
    rows, `ADMIN_EMAIL`, `APP_URL`, `ARCHIVE_FOLDER_ID`,
    `TEMPLATE_DOC_ID`, and `SECURITY.SHEET_PROTECTION_ENABLED` appear in
    `Settings` for reference only; the script reads them from
    `Config.gs` (and `ScriptProperties` for the five security-pinned
    keys) so spreadsheet edits cannot hijack admin access, links, or
    archive destinations.

### All Settings Reference

| Section | Setting | Default | Notes |
|----|----|----|----|
| Schedule & Deadlines | `STEP_DAYS_BEFORE_END.prof_eval` | `14` | Days before quarter end that instructor evaluation is due |
| Schedule & Deadlines | `STEP_DAYS_BEFORE_END.ta_respond` | `7` | Days before quarter end that TA response is due |
| Schedule & Deadlines | `STEP_DAYS_BEFORE_END.prof_sign` | `0` | Days before quarter end that sign-off is due (`0` = last day of finals; negative = days after) |
| Schedule & Deadlines | `MIN_STEP_DAYS` | `3` | Minimum days given to any step that starts late |
| Schedule & Deadlines | `DUE_DAYS` | `14` | Fallback due date (days from step start) when `Term` is unknown or already ended |
| Schedule & Deadlines | `REMINDER_INTERVAL_DAYS` | `5` | Days without action before sending a reminder |
| Schedule & Deadlines | `MAX_REMINDERS` | `2` | Automatic reminders per step before an overdue row can escalate |
| Schedule & Deadlines | `TOKEN_TTL_DAYS` | `90` | Minimum days before newly issued/extended links expire (also valid \>= 60 days past quarter end) |
| Schedule & Deadlines | `EVAL_MINUTES` | `10` | Time estimate shown in emails (minutes) |
| Quarter End Dates | `Autumn 2025` .. `Summer 2033` | `YYYY-MM-DD` | Last day of finals (summer: last day of full-term instruction); add new quarters as new rows |
| Contacts & IDs | `ADMIN_EMAIL` | `bmarwick@uw.edu` | Pinned in `Config.gs` / `ScriptProperties` (read-only in `Settings`); coordinator receiving escalations/alerts, Reply-To, and admin access |
| Contacts & IDs | `GPC_NAME` | `Ben Marwick` | Graduate Program Coordinator display name used in `EmailEngine.gs` sender display name and sign-off |
| Contacts & IDs | `COMPLETION_CC_EMAIL` | `agp-advisor@uw.edu` | Copied on final signed PDF email (comma-separated for multiple; blank or `NONE` disables CC) |
| Contacts & IDs | `APP_URL` | Web App URL | Pinned in `Config.gs` / `ScriptProperties` (strict UW Apps Script `/exec` URL regex; read-only in `Settings`) |
| Contacts & IDs | `ARCHIVE_FOLDER_ID` | Drive folder ID | Pinned in `Config.gs` / `ScriptProperties` (read-only in `Settings`); Drive folder where final PDFs and `Time sheets` are saved |
| Contacts & IDs | `TEMPLATE_DOC_ID` | Legacy doc ID | Pinned in `Config.gs` / `ScriptProperties` (read-only in `Settings`); checked for existence by Health Check only |
| Contacts & IDs | `SPREADSHEET_ID` | Master sheet ID | Read-only reference (bootstrap setting; must be changed in `Config.gs`) |
| Logging & Retries | `LOG_LEVEL` | `INFO` | Minimum log level (`DEBUG`, `INFO`, `WARN`, `ERROR`, `FATAL`) |
| Logging & Retries | `LOG_RETENTION_DAYS` | `90` | Days to keep `Logs` and finished `Dead_Letter_Queue` entries |
| Logging & Retries | `DEAD_LETTER_MAX_RETRIES` | `3` | Max retry attempts in `Dead_Letter_Queue` |
| Logging & Retries | `DEAD_LETTER_BASE_DELAY_MS` | `60000` | Initial DLQ retry delay in ms (doubles per retry) |
| Alert Thresholds | `ALERT_THRESHOLDS.PDF_FAILURES_PER_HOUR` | `5` | PDF failures/hr before HIGH alert |
| Alert Thresholds | `ALERT_THRESHOLDS.EMAIL_FAILURES_PER_HOUR` | `10` | Email failures/hr before HIGH alert |
| Alert Thresholds | `ALERT_THRESHOLDS.TRIGGER_FAILURES_PER_DAY` | `3` | Trigger failures/24 hr before HIGH alert |
| Alert Thresholds | `ALERT_THRESHOLDS.QUOTA_USAGE_PCT` | `80` | Daily email quota (%) before WARNING alert |
| Security | `SECURITY.RATE_LIMIT_WINDOW_MS` | `3600000` | Rate-limit window in ms (1 hour) |
| Security | `SECURITY.RATE_LIMIT_MAX_REQUESTS` | `30` | Max form submissions per UW account per window |
| Security | `SECURITY.SANITIZE_MAX_LENGTH` | `10000` | Max character length for sanitized text fields |
| Security | `SECURITY.TOKEN_ROTATION_ON_STAGE_CHANGE` | `TRUE` | Issue a fresh token on stage transitions |
| Security | `SECURITY.CSP_NONCE_ENABLED` | `FALSE` | Add CSP nonce attribute on inline script |
| Security | `SECURITY.SHEET_PROTECTION_ENABLED` | `TRUE` | Pinned in `Config.gs` / `ScriptProperties` (read-only in `Settings`); enables admin sheet protection in `Protect Admin Sheets` |
| PDF | `PDF.MAX_RETRIES` | `3` | Immediate retries on transient PDF errors |
| PDF | `PDF.BASE_RETRY_DELAY_MS` | `5000` | Base backoff delay in ms between immediate PDF retries |
| PDF | `PDF.MAX_FILE_SIZE_MB` | `10` | Maximum generated PDF size in MB |
| Sheet Names (Reference) | `MASTER_SHEET_NAME`, `AUDIT_LOG_SHEET_NAME`, `LOGS_SHEET_NAME`, `DEAD_LETTER_SHEET_NAME`, `SETTINGS_SHEET_NAME` | Tab names | Read-only reference (bootstrap settings; change in `Config.gs` if renaming tabs) |

------------------------------------------------------------------------

## 10. Setup and Deployment

See the [Shared Maintainer, Testing, and Deployment
Guide](../README.md#shared-maintainer-testing-and-deployment-guide)
and [Deploying Updates with
`clasp`](../README.md#deploying-updates-with-clasp) for
prerequisites, release commands (always updating the existing deployment
in-place so the `/exec` URL and already-sent email links stay valid),
and the full 83-suite local test runner. Run the 4 TA Evaluation local
test suites from repo root:

``` bash
node --test "grad-students/ta-evaluation-workflow/tests/*.test.js"
```

For a fresh spreadsheet installation:

1.  Create the master spreadsheet and archive Drive folder; open
    **Extensions \> Apps Script** from the spreadsheet so the script is
    container-bound (delete any older standalone script's triggers and
    deployment to avoid duplicate reminders).
2.  Set `SPREADSHEET_ID` in `Config.gs`, configure `.clasp.json` with
    the script ID, and push all 16 files (`12 .gs`, `3 .html`,
    `appsscript.json`; or paste them manually in the editor and delete
    default `Code.gs`).
3.  Deploy as a **Web App** with **Execute as: Me** and **Who has
    access: University of Washington accounts only**. Copy the `/exec`
    URL into `APP_URL` in `Config.gs` (or `Settings` after
    initializing).
4.  Reload the spreadsheet, approve permissions, run **Initialize
    Sheets** (creating all five tabs including `Settings`), review
    `ADMIN_EMAIL`, `GPC_NAME`, `COMPLETION_CC_EMAIL`,
    `ARCHIVE_FOLDER_ID`, and `APP_URL` in the `Settings` tab, then run
    **Create/Refresh All Triggers** and **Run Health Check**.
5.  Optional: run **Generate Sample Data** and **Launch Selected
    Evaluation(s)** for an end-to-end smoke test, then run **Protect
    Admin Sheets**.

------------------------------------------------------------------------

## Privacy Policy {#privacy-policy}

*Last updated: December 10, 2026*

This policy explains how the University of Washington (UW) Department of
Anthropology collects, uses, shares, keeps, and protects personal
information in the TA Evaluation System. It supplements the [UW Online
Privacy Statement](https://www.washington.edu/online/privacy/) and
follows the [UW Privacy Office notice
elements](https://it.uw.edu/guides/privacy/take-action/be-transparent/provide-privacy-notice/).

### Who Is Responsible

The Department of Anthropology's **Graduate Program Coordinator** is
responsible for this system and is the custodian of ASE personnel files
under [Article 22 of the UAW ASE
contract](https://hr.uw.edu/labor/academic-and-student-unions/uaw-ase/ase-contract):

> Graduate Program Advisor, Department of Anthropology, University of
> Washington: [agp-advisor\@uw.edu](mailto:agp-advisor@uw.edu)

The system runs under one UW Google account (the *system account*, set
as `ADMIN_EMAIL`), which owns the master spreadsheet and archive folder
and sends automated emails.

### What Information the System Collects

| Information | Source | Required? |
|----|----|----|
| Course, quarter, instructor name and UW email, TA name and UW email | Graduate Program Coordinator or synced from the companion [TA Allocation System](../ta-allocation-workflow/README.md) | Yes |
| Instructor evaluation: basis, 30 duty ratings, strengths, concerns, feedback | Instructor | Yes |
| Class visitation date/description and other duties | Instructor | No |
| TA response: context, self-evaluation, looking ahead | TA | Yes |
| TA time sheet (hours worked up to submission day, or short explanation if none) | TA | Yes |
| Typed signature and acknowledgment at each step | Participant | Yes |
| Signer UW account, timestamps, status history (`Audit_Log`), tokens, logs (`Logs`) | Automatic | Automatic |

The system does not collect IP addresses (`Client_IP` is left blank),
student numbers, birth dates, or SSNs. It uses no analytics, tracking
cookies, browser storage, or AI. Rate-limit counters store a 1-hour
one-way hash of the UW account. Form pages use the device's system
sans-serif typeface (`system-ui`) with zero external font requests.

### Why the Department Collects It and Legal Protections

- **Purpose:** Fulfill UW [Executive Order
  28](https://policy.uw.edu/directory/po/executive-orders/eo-28-graduate-student-service-appointments/)
  and Graduate School [Policy
  5.1](https://grad.uw.edu/policies/5-1-departmental-responsibilities-regarding-instruction-by-tas/),
  allow instructors to review hours worked at sign-off, place the signed
  evaluation in the ASE personnel file (UAW ASE contract, Article 22),
  and consider reappointment and promotion alongside other records.
  Never used for marketing or sold.
- **FERPA:** TA evaluations are education records under [34 CFR
  99.3](https://www.ecfr.gov/current/title-34/subtitle-A/part-99/subpart-A/section-99.3)
  and classified *Confidential* by UW ([UW Data
  Classifications](https://it.uw.edu/guides/privacy/reference-materials/personal-data-data-classifications-and-structures/data-classifications/)).
- **Personnel file & Public Records:** Confidential under UAW ASE
  contract Article 22, Section 5, and exempt from disclosure where
  protected by [RCW
  42.56.230(3)](https://app.leg.wa.gov/RCW/default.aspx?cite=42.56.230)
  and [RCW
  42.56.070(1)](https://app.leg.wa.gov/RCW/default.aspx?cite=42.56.070)
  (incorporating FERPA).

### Who Can See the Information

| Who | What they can see |
|----|----|
| Instructor | Their own evaluation; the TA's response and time sheet at sign-off; the signed PDF |
| TA | The instructor's evaluation (read-only); their own response; the signed PDF naming their uploaded time sheet |
| Graduate Program Coordinator, Graduate Program Advisor (`agp-advisor@uw.edu`), and system account | Master spreadsheet, `Settings` tab, archive folder, alerts/escalations, copies of each signed PDF email, and synced read/launch views inside the companion staff-only [TA Allocation System](../ta-allocation-workflow/README.md) (MyAnthGrad task Q5, Workbench **TA Evaluations** tab, and Students) |
| Other UW faculty and staff | Only with a legitimate UW-related business need (such as reappointment review) |
| Union (UAW 4121) | Only with the ASE's written consent (Article 22, Section 6) |
| Google | Processes data as UW's service provider under [UW Google core services](https://uwconnect.uw.edu/it?id=kb_article_view&sysparm_article=KB0034358) |
| Anyone else | Only with consent or as permitted/required by law (for example [34 CFR 99.31](https://www.ecfr.gov/current/title-34/subtitle-A/part-99/subpart-D/section-99.31) or court order) |

### Storage, Security, and Retention

All records live in UW Google Workspace (the master spreadsheet and
archive folder), protected by UW sign-in checks, rotating 90-day
personal links, per-stage field isolation, server-side drafts, private
Drive sharing (`PRIVATE`/`NONE`), token-free dead-letter retries, and
audit logs (§4 and §7).

| Information | Retention |
|----|----|
| Evaluations (started or finished), signed PDFs, TA time sheets, and `Audit_Log` entries | At least 6 years after ASE employment with the department ends, per UW General Records Retention Schedule series [Personnel Records for Academic Student Employees (ASE)](https://finance.uw.edu/recmgt/recordseries/personnel-records-ase); deleted manually by the custodian |
| `Logs` and finished `Dead_Letter_Queue` entries | 90 days (pruned automatically daily) |
| Rate-limit counters | 1 hour (auto-expired) |
| Copies in instructor/TA mailboxes | Up to each recipient |

### Your Rights and Reporting Concerns

- **TAs:** Right to inspect your personnel file within 3 working days
  (UAW Article 22, Section 2) and education records within 45 days ([WAC
  478-140-022](https://app.leg.wa.gov/WAC/default.aspx?cite=478-140)),
  request corrections or attach a written response (Article 22, Section
  3; [WAC
  478-140-025](https://app.leg.wa.gov/WAC/default.aspx?cite=478-140)),
  control disclosure ([WAC
  478-140-024](https://app.leg.wa.gov/WAC/default.aspx?cite=478-140)),
  and file a FERPA complaint ([WAC
  478-140-035](https://app.leg.wa.gov/WAC/default.aspx?cite=478-140);
  [UW FERPA page](https://registrar.washington.edu/students/ferpa/)). EU
  GDPR rights apply where applicable per the UW Online Privacy
  Statement.
- **Instructors:** Right to request a copy of information stored about
  you and correct your name or email address.
- **Requests & incidents:** Email
  [agp-advisor\@uw.edu](mailto:agp-advisor@uw.edu) from your UW account
  with the course, quarter, or `Evaluation_ID`. Report any suspected
  misdirected email or data breach promptly under [APS
  2.5](https://policy.uw.edu/directory/aps/section-00/aps-2-5-information-security-and-privacy-incident-reporting-and-management/)
  via [Report an Incident or Data
  Breach](https://it.uw.edu/guides/privacy/take-action/report-an-incident-or-data-breach/)
  or contact the University Privacy Officer at
  [uwprivacy\@uw.edu](mailto:uwprivacy@uw.edu).
