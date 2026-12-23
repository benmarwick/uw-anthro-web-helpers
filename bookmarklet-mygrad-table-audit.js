javascript:(function(){
'use strict';

/* Under Node (the app's tests), export the bridge's origin rule and
   TA eligibility evaluator and stop before touching the page. */
if(typeof module !== 'undefined' && module.exports){
    module.exports = {
        bridgeDecision: bridgeDecision,
        parseTranscriptCourse: parseTranscriptCourse,
        isPassingTranscriptGrade: isPassingTranscriptGrade,
        evaluateTranscriptEligibilityRules: evaluateTranscriptEligibilityRules,
        defaultTaEligibilityRules: defaultTaEligibilityRules,
        extractMyGradIdRows: extractMyGradIdRows,
        resolveActiveCommitteeFlag: resolveActiveCommitteeFlag,
        normalizeMyGradEnrollmentStatus: normalizeMyGradEnrollmentStatus,
        studentFields: studentFields
    };
    return;
}

/* ============================================================
   MYGRAD DEPARTMENT VIEW - TABLE AUDIT
   ------------------------------------------------------------
   Five milestone columns are added to the Current Student List:

     Anthropology MA    an Anthropology MA on record
     Committee          the committee the programme requires: a
                        doctoral committee, or for a master's
                        student a master's committee
     Candidacy Granted  doctoral exam result, with the date
     ANTH 800 Credits   dissertation credits on the transcript,
                        shown against the 27-credit requirement
     Graduated          a completed degree on record

   Plus the pre-existing years-in-program colouring, the
   no-advisor warning, and a 🚩 for master's students with no
   committee of any kind.

   Every cell links to the MyGrad page it was derived from, and
   hovering shows the evidence. Cells are links, so the table can
   be consulted and the source opened side by side.

   WHERE EACH SIGNAL COMES FROM
     MA, Committee   the Kendo data model, already on the page,
                     so they are correct immediately
     Candidacy       the doctoral exam requests page
     ANTH 800        the transcript
     Graduated       the master's requests page, plus the data
                     model as a cross-check

   Only Candidacy and ANTH 800 Credits and Graduated need network
   requests, and they are filled in when you press "Fetch
   milestones", so loading the page causes no traffic. A full pass
   over 19 students is 57 requests and takes a little over a
   minute. Results are held in the tab's session storage, so
   paging and sorting never refetch.

   THREE STATES, NOT TWO
   ✓ yes   – no   ? the request was made and failed
   A ? never means "no". It means the answer is unknown and the
   cell needs a retry. An expired MyGrad session returns HTTP 200
   carrying the sign-in page, so without an explicit check a dead
   session would quietly fill the table with negatives.

   WHY THE COLUMNS ARE INJECTED CELLS
   This grid's Kendo build has no column API: insertColumn is
   undefined on the instance and on kendo.ui.Grid.prototype, and
   pushing onto options.columns then calling refresh() adds
   nothing. So one header cell and one cell per row are appended
   and rebuilt on every dataBound.

   WHY THE REQUESTS PAGE IS FETCHED ONE AT A TIME
   The classic ASP app keeps the student being viewed in server
   session state, and threshold.aspx sets it before redirecting.
   Overlapping requests overwrite each other and the browser is
   handed a different student's page under the right URL. Measured
   here, 9 of 19 pages named the wrong student at concurrency 4.
   The transcript and master's pages take the student straight
   from the query string and were stable at concurrency 4, so they
   are fetched in parallel. Every page is additionally checked
   against the student it was asked for, which turns a silently
   wrong answer into a visible failure.

   No AI is used. Nothing leaves the browser unless you press "Send
   to the app" (when the graduate review app opened this tab) or
   download a CSV. The app bridge below sends only to the app tab
   that opened this tab, from the exact Apps Script origin you
   approved, after it asked for the data. It sends no grades for
   course feedback.
   ============================================================ */

const url = new URLSearchParams(location.search);
const ORG = url.get('orgid') || '14';

const DET = 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail';
const REQ = 'https://webappssecure.grad.uw.edu/mgp-dept/stu';

const CACHE_KEY = 'uw-milestones-v2';   /* bump to invalidate */
const CONCURRENCY = 4;
const DISSERTATION_CREDITS = 27;        /* ANTH 800 requirement */

/* An en-dash is the complement of the check, matching the header
   legend ("✓ yes   – no   ? failed"). "?" remains the unknown state,
   and "…" the not-yet-fetched one. */
const YES = '✓', NO = '–', FAILED = '?', PENDING = '…';

const CLS = { [YES]:'uwy', [NO]:'uwn', [FAILED]:'uwf', [PENDING]:'uwp' };
const TIP = { [YES]:'yes', [NO]:'no', [FAILED]:'fetch failed', [PENDING]:'not fetched yet' };

/* ---------- source pages, used for the cell links ---------- */

const mastersUrl    = id => `${REQ}/stu-detail-masters-sum.asp?id=${id}`;
const requestsUrl   = id => `${REQ}/request/threshold.aspx?id=${id}&ORG=${ORG}` +
                                   `&REDIRECT=../list_student_requests.aspx?id=${id}`;
const transcriptUrl = id => `${DET}/home/transcript?id=${id}`;
const committeeUrl  = id => `${DET}/committee/index?id=${id}`;
const detailUrl     = id => `${DET}/home/studentdetail?id=${id}`;

/* ---------- helpers ---------- */

const $id = s => document.getElementById(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function grid(){
    return (window.$ && $('#grid').length) ? $('#grid').data('kendoGrid') : null;
}
async function gridReady(){
    for(let i = 0; i < 40; i++){
        const g = grid();
        if(g && g.dataSource && g.dataSource.data().length) return g;
        if(i < 39) await sleep(250);
    }
    return grid();
}
function norm(s){
    return String(s == null ? '' : s).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}
function esc(s){
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

if(location.pathname.indexOf('/mgp-dept.stu.detail/home/studentlist') === -1){
    alert('This bookmarklet only works on the Current Student List page.');
    return;
}

/* ============================================================
   SIGNAL RULES
   ------------------------------------------------------------
   All matching runs over whitespace-collapsed text, never over
   raw HTML. On the transcript "ANTH 800" occupies two separate
   table cells, so the literal does not occur in the markup and
   only appears once the text is normalised.

   ma       grid field UWDegrees, matching
            "MASTER OF ARTS (ANTHROPOLOGY" and its track variants
            such as "(ANTHROPOLOGY: BIOLOGICAL)". Deliberately
            rejects "MASTER OF ARTS (MUSEOLOGY)". UWDegrees lists
            UW degrees only; an MA earned elsewhere sits in
            PrevInst and is not counted.
   comm     grid field HasDocComm, except for a student in a
            master's programme, where HasMastersComm is used
            instead, so the column reports the committee their
            programme actually requires. The committee page is not
            used: its member table is absent from the served HTML,
            and "Doctoral Supervisory Committee" also occurs in
            the Add Committee dialog, so matching that page
            produces false positives. Verified against a rendered
            page both ways.
   cand     the literal "Candidacy Granted" in the requests page
            result cell, with the exam date from the adjacent
            date cell. Not derivable from the grid:
            FinalExamRequests is null for 4 of the 6 students here
            who have Candidacy Granted.
   credits  sum of the Credits cell over every ANTH 800 row of the
            transcript. Grades seen are 4.0, 3.0, CR and X; all
            credits are counted, per "any ANTH 800 counts".
   grad     depends on the degree level, because MyGrad records
            the two differently. For a master's student, the
            literal "Degree Granted" in the status column of the
            master's requests page. For a doctoral or pre-doctoral
            student, the literal "Dept Conveyed Exam Passed" in
            the status column of the doctoral exam requests page,
            which is what the department records once the final
            defence has been passed and conveyed.
   ============================================================ */

const RE_MA_ANTH     = /MASTER OF ARTS \(ANTHROPOLOGY/i;
const RE_CANDIDACY   = /Candidacy\s+Granted/i;
const RE_ANTH800_CRS = /ANTH[\s ]*800/i;
const RE_DEG_GRANTED = /Degree Granted/i;

/* "Dept Conveyed Exam Passed" arrives as a single status cell, so
   both halves are required; a stray mention of either word
   elsewhere on the page cannot set the flag. */
function isFinalPassed(status){
    return /Dept\s+Conveyed/i.test(status) && /Exam\s+Passed/i.test(status);
}

/* ---------- page fetch with a student-identity check ---------- */

const RE_LOGIN = /UW NetID sign-in|Stale Request/i;

async function pageText(u){
    const res = await fetch(u, {credentials:'same-origin'});
    const html = await res.text();
    if(RE_LOGIN.test(html)) return {login:true, status:res.status, text:''};
    if(!res.ok) return {login:false, status:res.status, text:'', error:'HTTP ' + res.status};
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const clone = doc.body.cloneNode(true);
    clone.querySelectorAll('script,style,noscript').forEach(n => n.remove());
    return {login:false, status:res.status, text:norm(clone.textContent), error:null, doc};
}

function nameParts(gridName){
    const n = norm(gridName);
    const i = n.indexOf(',');
    if(i < 0) return {last:n, first:n};
    return {last:n.slice(0, i).trim(), first:n.slice(i + 1).trim().split(/\s+/)[0]};
}

function extractPreferredFirst(preferredRaw, legalRaw){
    const pref = norm(preferredRaw);
    if(pref){
        const ci = pref.indexOf(',');
        const given = ci >= 0 ? pref.slice(ci + 1).trim() : pref;
        const tok = given.split(/\s+/)[0] || '';
        if(tok) return tok;
    }
    return nameParts(legalRaw).first;
}

function nameMatches(page, gridName){
    if(!page) return false;
    const p = String(page == null ? '' : page).toLowerCase();
    const n = nameParts(gridName);
    return p.indexOf(n.last.toLowerCase()) !== -1 &&
           p.indexOf(n.first.toLowerCase()) !== -1;
}

/* Verifies by matching the name in the page heading. Pages that
   legitimately show no student name are accepted only when they
   also carry their own explicit "nothing here" wording, so a
   blank heading can never pass as a match. */
async function fetchVerified(url, nameRe, gridName, opts){
    opts = opts || {};
    const allowBlankWith = opts.allowBlankWith;
    let last = null;
    for(let t = 0; t < (opts.tries || 3); t++){
        const r = await pageText(url);
        if(r.login) return {login:true};
        last = r;
        if(!r.error){
            const m = r.text.match(nameRe);
            const page = m ? m[1] : '';
            const blankOk = !norm(page) && allowBlankWith && allowBlankWith.test(r.text);
            if(nameMatches(page, gridName) || blankOk) return r;
        }
        if(t + 1 < (opts.tries || 3)) await sleep(400);
    }
    return {error: last && last.error
        ? last.error
        : 'page did not belong to the requested student'};
}

/* ============================================================
   SIGNALS FROM THE DATA MODEL (no network)
   ============================================================ */

function fromModel(d){
    const degLevel = norm(d.DegLevel);
    const uwDeg = String(d.UWDegrees == null ? '' : d.UWDegrees);
    const isMasters = degLevel === "Master's";

    /* The committee column reports the committee type the student's
       programme actually calls for, not always the doctoral one. A
       master's student is shown their master's committee; everyone
       else, including pre-doctoral students, is shown their
       doctoral committee. A pre-doctoral student holding only a
       leftover master's committee correctly reads as having no
       committee yet. */
    const commLabel = isMasters ? "Master's committee" : 'Doctoral supervisory committee';
    const docCommStatus = extractDocCommStatus(d);
    const docCommFlag = (d.HasDocComm == null && !docCommStatus)
        ? null
        : resolveActiveCommitteeFlag(d.HasDocComm, docCommStatus);
    const mastersCommStatus = stripHtmlField(d.MastersCommStatus || d.mastersCommStatus || d.CommitteeStatus || d.committeeStatus || '');
    const mastersCommFlag = (d.HasMastersComm == null && !mastersCommStatus)
        ? null
        : resolveActiveCommitteeFlag(d.HasMastersComm, mastersCommStatus);
    const commVal = isMasters ? mastersCommFlag : docCommFlag;
    const commStatusNote = isMasters ? mastersCommStatus : docCommStatus;

    const anyComm = docCommFlag === 'Yes' || mastersCommFlag === 'Yes';

    /* A master's student with no committee of any kind. */
    const mastersNoComm = isMasters && !anyComm;

    const hasAnthMA = RE_MA_ANTH.test(uwDeg);

    return {
        ma: hasAnthMA ? YES : NO,
        maTip: hasAnthMA
            ? 'Anthropology MA on record:\n' + norm(uwDeg.replace(/<BR\s*\/?>/gi, '\n'))
            : (norm(uwDeg)
                ? 'No Anthropology MA. Degrees on record:\n' + norm(uwDeg.replace(/<BR\s*\/?>/gi, '\n'))
                : 'No UW degrees on record'),
        comm: commVal == null ? FAILED : (commVal === 'Yes' ? YES : NO),
        commTip: commLabel + ' on record: ' +
                 (commVal == null
                    ? 'not reported'
                    : (commVal + (commStatusNote && commVal === 'No' ? (' (' + commStatusNote + ')') : ''))),
        degLevel: degLevel,
        isMasters: isMasters,
        mastersNoComm: mastersNoComm
    };
}

/* ============================================================
   SIGNALS FROM PAGES
   ============================================================ */

const RE_MASTERS_NAME = /Master's Requests for\s*(.{0,50}?)\s*(?:Registration Waiver|There are no)/;
const RE_NO_MASTERS   = /no master's requests for this student/i;
const RE_REQ_NAME     = /Doctoral Exam Requests:\s*([^|]{1,60}?)\s*\|/;
const RE_NO_REQUESTS  = /no current requests/i;
const RE_TR_NAME      = /Transcripts for\s*(.+?)\s+Last Enrolled/i;

async function mastersSignal(d){
    const r = await fetchVerified(mastersUrl(d.SystemKey), RE_MASTERS_NAME, d.StudentName,
                                  {tries:3, allowBlankWith:RE_NO_MASTERS});
    if(r.login) return {login:true};
    if(r.error) return {grad:FAILED, error:r.error};

    const granted = RE_DEG_GRANTED.test(r.text);
    const date = (r.text.match(/Degree Granted\s*([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{4})/i) || [])[1] || null;
    const none = RE_NO_MASTERS.test(r.text);
    return {
        grad: granted ? YES : NO,
        gradSource: 'masters',
        gradTip: granted
            ? 'Degree Granted on the master\'s request' + (date ? ' on ' + date : '')
            : (none ? 'No master\'s requests on record' : 'No degree granted on the master\'s request page'),
        gradDate: date,
        error: null
    };
}

async function requestsSignal(d){
    const r = await fetchVerified(requestsUrl(d.SystemKey), RE_REQ_NAME, d.StudentName, {tries:4});
    if(r.login) return {login:true};
    if(r.error) return {candidacy:FAILED, grad:FAILED, error:r.error};

    /* The declared headers do not line up with the body cells. The
       rows actually read:
         0 action ("View Info")   1 status   2 name
         3 exam date and time     4 degree   5 date submitted
         6 petition               7 enroll status

       Only the row's own direct td children are read. A descendant
       query also collects cells from any nested table, which shifts
       every index and can pull a stray column label into the status
       position, where it would be mistaken for a value. */
    let cand = NO, candDate = null, candTip;
    let finalPassed = NO, finalDate = null;
    const candRows = [];
    if(r.doc){
        Array.prototype.slice.call(r.doc.querySelectorAll('table')).forEach(t => {
            const head = Array.prototype.slice.call(t.children)
                .flatMap(sec => Array.prototype.slice.call(sec.querySelectorAll('th')))
                .map(x => norm(x.textContent)).join('|');
            if(head.indexOf('Exam Date') === -1) return;
            Array.prototype.slice.call(t.querySelectorAll('tr')).forEach(tr => {
                const cells = Array.prototype.slice.call(tr.children)
                    .filter(c => c.tagName === 'TD')
                    .map(td => norm(td.textContent));
                if(cells.length < 4) return;
                if(RE_CANDIDACY.test(cells[1])) candRows.push(cells);
                if(isFinalPassed(cells[1])) { finalPassed = YES; finalDate = cells[3]; }
            });
        });
        if(candRows.length){
            /* most recent grant wins */
            candRows.sort((a, b) => parseDate(b[3]) - parseDate(a[3]));
            cand = YES;
            candDate = candRows[0][3];
            candTip = 'Candidacy granted' + (candDate ? ' at the exam of ' + candDate : '') +
                      (candRows.length > 1 ? ' (' + candRows.length + ' granted exams on file)' : '');
        }
    }
    if(!candRows.length){
        candTip = RE_NO_REQUESTS.test(r.text)
            ? 'No current requests: general exam not yet taken'
            : 'Requests on file, but no Candidacy Granted result';
    }

    return {
        candidacy: cand,
        candDate: candDate,
        candTip: candTip,
        grad: finalPassed,
        gradSource: 'requests',
        gradDate: finalDate,
        gradTip: finalPassed === YES
            ? 'Final defence passed and conveyed' + (finalDate ? ', exam of ' + finalDate : '')
            : 'No "Dept Conveyed / Exam Passed" on the doctoral exam requests page',
        error: null
    };
}

function parseDate(s){
    const m = String(s == null ? '' : s).match(/([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})/);
    return m ? new Date(+m[3], +m[1] - 1, +m[2]).getTime() : 0;
}

async function transcriptSignal(d){
    const r = await fetchVerified(transcriptUrl(d.SystemKey), RE_TR_NAME, d.StudentName, {tries:3});
    if(r.login) return {login:true};
    if(r.error) return {credits:null, error:r.error};

    const rows = [];
    Array.prototype.slice.call(r.doc.querySelectorAll('table')).forEach(t => {
        const head = Array.prototype.slice.call(t.querySelectorAll('thead th'))
            .map(x => norm(x.textContent)).join('|');
        if(head.indexOf('Course Title') === -1) return;
        Array.prototype.slice.call(t.querySelectorAll('tbody tr')).forEach(tr => {
            const c = Array.prototype.slice.call(tr.children)
                .filter(x => x.tagName === 'TD')
                .map(td => norm(td.textContent));
            if(c.length >= 4 && RE_ANTH800_CRS.test(c[0])) rows.push(c);
        });
    });

    const credits = rows.reduce((sum, c) => {
        const v = parseFloat(c[2]);
        return isNaN(v) ? sum : sum + v;
    }, 0);
    const grades = Array.from(new Set(rows.map(c => c[3])));

    return {
        credits: credits,
        nRows: rows.length,
        grades: grades,
        creditsTip: rows.length
            ? credits + ' credits across ' + rows.length + ' ANTH 800 entr' +
              (rows.length === 1 ? 'y' : 'ies') +
              ' (grades: ' + grades.join(', ') + '). Requirement is ' +
              DISSERTATION_CREDITS + ' credits.'
            : 'No ANTH 800 on the transcript',
        error: null
    };
}

/* ============================================================
   STATE + CACHE
   ============================================================ */

let results = {};
let fetching = false;
let cancelled = false;

function loadCache(){
    try{
        const raw = sessionStorage.getItem(CACHE_KEY);
        if(raw) results = JSON.parse(raw) || {};
    }catch(e){ results = {}; }
}
function saveCache(){
    try{ sessionStorage.setItem(CACHE_KEY, JSON.stringify(results)); }catch(e){}
}

/* ============================================================
   FETCH LOOP
   ============================================================ */

async function pool(items, n, fn){
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(Array.from({length:n}, async () => {
        while(i < items.length){
            if(cancelled) return;
            const k = i++;
            out[k] = await fn(items[k]);
        }
    }));
    return out;
}

async function fetchAll(g, force){
    if(fetching) return;
    const data = Array.prototype.slice.call(g.dataSource.data());
    const todo = data.filter(d => force || !results[d.SystemKey]);
    if(todo.length === 0){
        setProgress('All students already fetched');
        return;
    }

    fetching = true;
    cancelled = false;

    /* Reset prior per-phase error map on todo rows so a clean retry clears stale errors */
    todo.forEach(d => {
        if(results[d.SystemKey]){
            results[d.SystemKey]._errors = {};
        }
    });

    const record = (id, patch, phase) => {
        const prev = results[id] || {};
        const next = Object.assign({}, prev, patch);
        if(phase){
            const errs = Object.assign({}, prev._errors || {});
            errs[phase] = patch.error || null;
            next._errors = errs;
            const activeErrs = Object.keys(errs).map(k => errs[k]).filter(Boolean);
            next.error = activeErrs.length ? activeErrs.join('; ') : null;
        }
        results[id] = next;
    };
    const step = label => done => {
        setProgress(label + ' ' + done + ' / ' + todo.length);
        /* A rendering fault must not abort the run. */
        try{ formatRows(); }catch(e){ console.warn('[uw-audit] render failed', e); }
        saveCache();
    };

    /* Phase 1: transcripts, in parallel. This app takes the student
       from the query string and was stable at concurrency 4. */
    let done = 0;
    await pool(todo, CONCURRENCY, async d => {
        const id = d.SystemKey;
        try{
            const tr = await transcriptSignal(d);
            if(tr.login){ cancelled = true; record(id, {credits:null, error:'session expired'}, 'transcript'); }
            else record(id, tr.error ? {credits:null, error:tr.error} : tr, 'transcript');
        }catch(e){
            record(id, {credits:null, error:e.message}, 'transcript');
        }
        done++;
        step('Transcripts')(done);
    });

    /* Phase 1b: master's requests, only for students actually in a
       master's programme. Everyone else's graduation comes from the
       doctoral exam requests page in phase 2. */
    const mastersTodo = cancelled ? [] : todo.filter(d => fromModel(d).isMasters);
    if(mastersTodo.length){
        done = 0;
        await pool(mastersTodo, CONCURRENCY, async d => {
            const id = d.SystemKey;
            try{
                const ms = await mastersSignal(d);
                if(ms.login){ cancelled = true; record(id, {grad:FAILED, error:'session expired'}, 'masters'); }
                else record(id, ms.error ? {grad:FAILED, error:ms.error} : ms, 'masters');
            }catch(e){
                record(id, {grad:FAILED, error:e.message}, 'masters');
            }
            done++;
            step('Master\'s')(done);
        });
    }

    /* Phase 2: requests, one student at a time. See the header.
       For Master's students, never overwrite grad/gradSource/gradDate/gradTip from Phase 1b. */
    if(!cancelled){
        done = 0;
        for(const d of todo){
            const id = d.SystemKey;
            const isMasters = fromModel(d).isMasters;
            try{
                const r = await requestsSignal(d);
                if(r.login){
                    cancelled = true;
                    const patch = {candidacy:FAILED, error:'session expired'};
                    if(!isMasters) patch.grad = FAILED;
                    record(id, patch, 'requests');
                } else if(r.error){
                    const patch = {candidacy:FAILED, error:r.error};
                    if(!isMasters) patch.grad = FAILED;
                    record(id, patch, 'requests');
                } else {
                    const patch = isMasters
                        ? {candidacy:r.candidacy, candDate:r.candDate, candTip:r.candTip, error:null}
                        : r;
                    record(id, patch, 'requests');
                }
            }catch(e){
                const patch = {candidacy:FAILED, error:e.message};
                if(!isMasters) patch.grad = FAILED;
                record(id, patch, 'requests');
            }
            done++;
            step('Requests')(done);
            await sleep(60);
        }
    }

    fetching = false;
    formatRows();
    saveCache();

    if(cancelled){
        setProgress('Stopped: a page returned the NetID sign-in screen. Sign in again and re-run.');
    }else{
        const failed = data.filter(d => results[d.SystemKey] && results[d.SystemKey].error).length;
        setProgress(failed ? 'Done. ' + failed + ' student(s) failed — press Refresh to retry.' : 'Done.');
    }
}

/* ============================================================
   COLUMN DEFINITIONS
   ============================================================ */

/* Links take the whole data item, not just the id, because a
   column can be sourced from different pages for different degree
   levels. Graduated is read from the master's requests page for a
   master's student and from the doctoral exam requests page for
   everyone else, so its link has to follow the same split. Pointing
   every row at one page would send a PhD student to the master's
   page, which does not carry the value shown. */
const COLS = [
    {key:'ma',   label:'Anthropology MA',  width:104, link:d => mastersUrl(d.SystemKey)},
    {key:'comm', label:'Committee',        width:96,  link:d => committeeUrl(d.SystemKey)},
    {key:'cand', label:'Candidacy Granted',width:112, link:d => requestsUrl(d.SystemKey)},
    {key:'cred', label:'ANTH 800 Credits', width:112, link:d => transcriptUrl(d.SystemKey)},
    {key:'grad', label:'Graduated',        width:96,
     link:d => fromModel(d).isMasters ? mastersUrl(d.SystemKey) : requestsUrl(d.SystemKey)}
];

/* ============================================================
   INJECTED COLUMNS
   ============================================================ */

/* Base columns hidden to make room for the milestone columns. They
   are hidden with the grid's own hideColumn rather than deleted, so
   the page's own behaviour and column state are left intact. */
const HIDE_COLUMNS = ['StudentNbr', 'EmailUCS', 'CurrentCredits'];

function hideBaseColumns(g){
    HIDE_COLUMNS.forEach(f => {
        if(g.columns.some(c => c.field === f && !c.hidden)) g.hideColumn(f);
    });
}

/* The milestone columns sit immediately after Name, on the left, so
   they are in view without scrolling and the identifying columns
   stay first. Inserting shifts Kendo's internal cell indices, which
   is why the cells are added from inside the dataBound handler and
   rebuilt on every render. */
function addHeader(){
    const ths = document.querySelectorAll('#grid thead th');
    if(!ths.length) return;
    const first = ths[0];
    const parent = first.parentNode;
    if(!parent) return;
    for(const e of document.querySelectorAll('#grid .uw-milestone-th')) e.remove();

    let anchor = first;
    COLS.forEach(c => {
        const th = document.createElement('th');
        th.className = 'uw-milestone-th';
        th.style.width = c.width + 'px';
        th.style.minWidth = c.width + 'px';
        th.innerHTML = '<span class="uw-flag-label">' + esc(c.label) + '</span>';
        anchor.after(th);
        anchor = th;
    });
}

function glyphCell(d, m, model, k){
    /* MA and Committee are always known: they come from the data
       model, so they never wait on a fetch. */
    let v, tip;
    if(k === 'ma')        { v = model.ma;   tip = model.maTip; }
    else if(k === 'comm') { v = model.comm; tip = model.commTip; }
    else if(k === 'cand') {
        v = (m && m.candidacy !== undefined) ? m.candidacy : PENDING;
        tip = (m && m.candidacy !== undefined && (m.candTip || m.error)) || 'Not fetched yet';
    }
    else {
        v = (m && m.grad !== undefined) ? m.grad : PENDING;
        tip = (m && m.grad !== undefined && (m.gradTip || m.error)) || 'Not fetched yet';
    }
    const link = COLS.find(c => c.key === k).link(d);
    return '<a class="uw-flag ' + (CLS[v] || 'uwp') + '" href="' + esc(link) +
           '" target="_blank" rel="noopener" title="' + esc(tip) + '">' + v + '</a>';
}

function creditsCell(d, m){
    const link = COLS[3].link(d);
    if(!m || m.credits == null){
        const g = m && m.error ? FAILED : PENDING;
        return '<a class="uw-flag ' + (CLS[g] || 'uwp') + '" href="' + esc(link) +
               '" target="_blank" rel="noopener" title="' +
               esc(m && m.error ? m.error : 'Not fetched yet') + '">' + g + '</a>';
    }
    const done = m.credits >= DISSERTATION_CREDITS;
    const some = m.credits > 0;
    const cls = done ? 'uwcd' : (some ? 'uwcs' : 'uwc0');
    return '<a class="uw-credits ' + cls + '" href="' + esc(link) +
           '" target="_blank" rel="noopener" title="' + esc(m.creditsTip) + '">' +
           m.credits + '<span class="uw-of"> / ' + DISSERTATION_CREDITS + '</span></a>';
}

/* One body cell per column, inserted after the name cell so the
   body cell count and order match the header. */
function addCells(row, d){
    row.find('td.uw-milestone-td').remove();
    const model = fromModel(d);
    const m = results[d.SystemKey];

    const first = row.find('td').get(0);
    if(!first) return;
    let anchor = first;
    COLS.forEach(c => {
        const td = document.createElement('td');
        td.className = 'uw-milestone-td';
        td.style.width = c.width + 'px';
        td.style.minWidth = c.width + 'px';
        td.innerHTML = c.key === 'cred'
            ? creditsCell(d, m)
            : glyphCell(d, m, model, c.key);
        anchor.after(td);
        anchor = td;
    });
}

/* ============================================================
   ROW FORMATTING
   ============================================================ */

const currentYear = new Date().getFullYear();

function yearsAgo(d){
    const y = d.GradAdmitYr ? parseInt(d.GradAdmitYr, 10) : NaN;
    return isNaN(y) ? null : currentYear - y;
}
function hasNoAdvisor(d){
    const a = d.AdvisorChair;
    return a == null || norm(String(a)).length === 0;
}

function matchesFilter(d, filter){
    if(!filter || filter === 'all') return true;
    const yrs = yearsAgo(d);
    const noAdv = hasNoAdvisor(d);
    const model = fromModel(d);
    const m = results[d.SystemKey];
    const cand = (m && m.candidacy !== undefined) ? m.candidacy : PENDING;
    const cred = (m && m.credits !== undefined) ? m.credits : null;
    const grad = (m && m.grad !== undefined) ? m.grad : PENDING;

    if(filter === '6')      return yrs !== null && yrs >= 6;
    if(filter === '8')      return yrs !== null && yrs >= 8;
    if(filter === '10')     return yrs !== null && yrs >= 10;
    if(filter === 'noadv')  return noAdv;
    if(filter === 'noma')   return model.ma !== YES;
    if(filter === 'nocomm') return model.comm !== YES;
    if(filter === 'nocand') return cand === NO;
    if(filter === 'nocred') return cred != null && cred < DISSERTATION_CREDITS;
    if(filter === 'nograd') return grad === NO;
    if(filter === 'macomm') return model.mastersNoComm;
    return true;
}

/* Stable reference, so grid.unbind can actually detach it. */
function formatRows(){
    const g = grid();
    if(!g) return;
    const filter = localStorage.getItem('uw-filter') || 'all';

    addHeader();

    g.tbody.find('tr').each(function(){
        const row = $(this);
        const d = g.dataItem(row);
        if(!d) return;

        row.removeClass('ten-year-red');
        row.show();
        row.find('.uw-extra, .no-advisor-warn, .ten-year-warn, .ma-no-comm-warn').remove();

        const yrs = yearsAgo(d);
        const noAdv = hasNoAdvisor(d);
        const model = fromModel(d);

        if(!matchesFilter(d, filter)) { row.hide(); return; }

        let bg = '';
        let isTen = false;
        if(yrs !== null){
            if(yrs <= 5)      bg = 'rgba(40,167,69,0.2)';
            else if(yrs <= 7) bg = 'rgba(255,193,7,0.2)';
            else if(yrs <= 9) bg = 'rgba(220,53,69,0.2)';
            else { bg = '#FF0000'; isTen = true; }
        }
        row.css('background-color', bg || '');
        if(isTen) row.addClass('ten-year-red');

        const nameCell = row.find('td').eq(0);
        if(yrs !== null){
            nameCell.append('<span class="uw-extra" title="Years in program: ' + yrs + '"> (' + yrs + 'y)</span>');
        }
        if(noAdv){
            nameCell.append('<span class="no-advisor-warn" title="No advisor assigned"> ⚠️</span>');
        }
        if(model.mastersNoComm){
            nameCell.append('<span class="ma-no-comm-warn" title="Master\'s student with no committee on record"> 🚩</span>');
        }
        if(yrs !== null && yrs >= 8 && noAdv){
            nameCell.append('<span class="ten-year-warn" title="≥8 years AND no advisor"> 🚨🚨</span>');
        }else if(yrs !== null && yrs >= 10){
            nameCell.append('<span class="ten-year-warn" title="≥10 years"> 🚨</span>');
        }

        addCells(row, d);
    });

    updateCounts(g);
}

/* ============================================================
   CONTROL PANEL
   ============================================================ */

const FILTERS = [
    {f:'all',    label:'All'},
    {f:'6',      label:'≥ 6 years'},
    {f:'8',      label:'≥ 8 years'},
    {f:'10',     label:'≥ 10 years'},
    {f:'noadv',  label:'No advisor'},
    {f:'noma',   label:'No Anthropology MA'},
    {f:'nocomm', label:'No committee'},
    {f:'nocand', label:'No candidacy yet'},
    {f:'nocred', label:'ANTH 800 under ' + DISSERTATION_CREDITS},
    {f:'nograd', label:'Not graduated'},
    {f:'macomm', label:"MA, no committee 🚩"}
];

function injectStyle(){
    if($id('uw-audit-style')) return;
    const style = document.createElement('style');
    style.id = 'uw-audit-style';
    style.textContent = `
      tr.ten-year-red, tr.ten-year-red * {
        color:#FFFFFF !important;
        -webkit-text-fill-color:#FFFFFF !important;
      }
      #uw-controls {
        position:fixed; top:45px; right:20px; z-index:9999;
        background:#4b2e83; color:#ffffff; border:2px solid #2c1b4f;
        border-radius:8px; padding:7px 9px; font-family:sans-serif;
        max-width:min(62vw, 860px); box-shadow:0 4px 10px rgba(0,0,0,0.4);
        display:flex; flex-wrap:wrap; gap:5px; align-items:center;
      }
      #uw-controls.collapsed { flex-wrap:nowrap; }
      #uw-controls.collapsed .uw-body { display:none; }
      #uw-controls .title {
        font-weight:bold; font-size:12px; white-space:nowrap;
        cursor:pointer; user-select:none; padding:0 2px;
      }
      #uw-controls .hint { font-size:10px; opacity:0.75; font-weight:normal; }
      #uw-controls .sep {
        border-left:1px solid rgba(255,255,255,0.35);
        margin:0 3px; align-self:stretch;
      }
      #uw-controls button {
        margin:0; padding:4px 7px; border:1px solid transparent;
        border-radius:4px; background:#ffffff; color:#4b2e83;
        font-weight:bold; cursor:pointer; font-size:11px;
        transition:all 0.15s ease; white-space:nowrap;
      }
      #uw-controls button:hover { background:#e6e0f5; }
      #uw-controls button.active {
        background:#2c1b4f; color:#ffffff; border:1px solid #b7a5df;
        box-shadow:inset 0 2px 4px rgba(0,0,0,0.3);
      }
      #uw-controls .progress {
        font-size:11px; white-space:nowrap; line-height:1.3;
        min-height:14px; margin:0; padding:0 2px;
        background:transparent; color:#ffffff;
      }

      /* The injected columns. Each cell is a link to the page it
         came from. Glyphs and the number carry the meaning, colour
         only reinforces it. */
      .uw-milestone-th, .uw-milestone-td {
        text-align:center; white-space:nowrap;
        background-color:rgba(75,46,131,0.06);
        border-left:1px solid rgba(75,46,131,0.35);
        /* The table uses auto layout, so without padding the long
           header labels run straight into one another. */
        padding-left:7px; padding-right:7px;
      }
      .uw-milestone-th { font-size:10px; color:#4b2e83; vertical-align:middle; }
      .uw-milestone-td { padding-top:2px; padding-bottom:2px; }
      .uw-flag {
        display:block; text-align:center;
        font-weight:bold; font-size:15px; line-height:1.4; cursor:help;
      }
      .uw-flag.uwy { color:#1a7f37; }
      .uw-flag.uwn { color:#6a737d; }
      .uw-flag.uwf { color:#b26a00; }
      .uw-flag.uwp { color:#959da5; }
      tr.ten-year-red .uw-flag.uwy { color:#b7f5c9; }
      tr.ten-year-red .uw-flag.uwn { color:#e6e6e6; }
      tr.ten-year-red .uw-flag.uwf { color:#ffd8a8; }
      tr.ten-year-red .uw-flag.uwp { color:#d0d7de; }
      .uw-credits { font-weight:bold; font-size:14px; cursor:help; }
      .uw-credits .uw-of { font-weight:normal; font-size:10px; opacity:0.75; }
      .uw-credits.uwcd { color:#1a7f37; }
      .uw-credits.uwcs { color:#b26a00; }
      .uw-credits.uwc0 { color:#959da5; }
      tr.ten-year-red .uw-credits.uwcd { color:#b7f5c9; }
      tr.ten-year-red .uw-credits.uwcs { color:#ffd8a8; }
      tr.ten-year-red .uw-credits.uwc0 { color:#d0d7de; }
      .ma-no-comm-warn { cursor:help; }
    `;
    document.head.appendChild(style);
}

function buildPanel(){
    let panel = $id('uw-controls');
    if(!panel){
        panel = document.createElement('div');
        panel.id = 'uw-controls';
        panel.innerHTML =
            '<div class="title" id="uw-toggle">Audit <span class="hint">click to collapse</span></div>' +
            '<div class="uw-body">' +
              '<div class="title">Filter</div>' +
              FILTERS.map(x => '<button data-filter="' + x.f + '" data-label="' + esc(x.label) + '">' + esc(x.label) + '</button>').join('') +
              '<div class="sep"></div>' +
              '<div class="title">Milestones</div>' +
              '<button id="uw-fetch">Fetch milestones</button>' +
              '<div class="progress" id="uw-progress"></div>' +
            '</div>';

        document.body.appendChild(panel);
    }

    panel.querySelectorAll('button[data-filter]').forEach(btn => {
        btn.onclick = () => {
            localStorage.setItem('uw-filter', btn.dataset.filter);
            formatRows();
        };
    });

    const toggleEl = $id('uw-toggle');
    if(toggleEl){
        toggleEl.onclick = () => {
            const now = panel.classList.toggle('collapsed');
            $('#uw-toggle .hint').text(now ? 'click to expand' : 'click to collapse');
        };
    }

    const fetchEl = $id('uw-fetch');
    if(fetchEl){
        fetchEl.onclick = () => {
            const g = grid();
            if(g) fetchAll(g, true);
        };
    }
}

function setProgress(text){
    const p = $id('uw-progress');
    if(p) p.textContent = text;
}

function updateCounts(g){
    const data = Array.prototype.slice.call(g.dataSource.data());
    const c = {};
    FILTERS.forEach(x => { c[x.f] = 0; });

    data.forEach(d => {
        FILTERS.forEach(x => {
            if(matchesFilter(d, x.f)) c[x.f]++;
        });
    });

    const active = localStorage.getItem('uw-filter') || 'all';
    $id('uw-controls').querySelectorAll('button[data-filter]').forEach(btn => {
        const f = btn.dataset.filter;
        btn.textContent = btn.dataset.label + ' (n = ' + (c[f] || 0) + ')';
        btn.classList.toggle('active', f === active);
    });
}


/* ============================================================
   APP BRIDGE 

   When the graduate review app opens this tab, the bookmarklet
   tells the app it is ready, waits for the app's request, reads
   every student's transcript with the identity check above, and
   sends the result back with postMessage.

   WHO IT ANSWERS (review item 25)
   Every Apps Script web app, anyone's, is served from some
   https://n-<hash>-0lu-script.googleusercontent.com origin, so that
   pattern alone does not identify this app. A request is answered
   only when all of these hold:
     - it comes from the window that opened this tab (window.opener)
     - its origin is an Apps Script origin
     - its origin is exactly the one approved before; the first time
       (or if the origin ever changes), you are asked to confirm the
       exact origin, and an approval is remembered in this browser's
       storage for the MyGrad site under APPROVED_ORIGIN_KEY
   The <hash> is not known before the app is deployed, so it is not
   written into this file. A secret in the URL would not help: this
   file is public, and a page that opens MyGrad can choose its own.
   To forget an approval, run in the MyGrad tab's console:
     localStorage.removeItem('uw-review-app-origin')

   Two requests:
     registrations: the target quarter's courses for every student.
       No grades are sent; a withdrawal (W, W3...) is sent as
       withdrawn:true so the import can drop it.
     prefill: Current Student List fields, candidacy and ANTH 800
       credits, and the year's courses with titles and grades for
       the annual review's coursework field.
   Without an opener tab, the same data can be downloaded as CSV.
   ============================================================ */

const APPROVED_ORIGIN_KEY = 'uw-review-app-origin';
const APPROVED_ORIGINS_KEY = 'uw-approved-app-origins';

/* Decides what to do with a request: 'allow', 'ask' (show the origin
   and let the user confirm) or 'reject'. Accepts either a legacy single
   origin string or an array of approved origins. A function declaration,
   so the Node export at the top of the file can reach it. */
function bridgeDecision(origin, source, opener, approved){
    const appsScriptOrigin = /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/;
    if(!opener || source !== opener) return 'reject';
    if(!appsScriptOrigin.test(origin)) return 'reject';
    if(Array.isArray(approved)){
        return approved.indexOf(origin) !== -1 ? 'allow' : 'ask';
    }
    if(approved && origin === approved) return 'allow';
    return 'ask';
}

function approvedOrigins(){
    const list = [];
    try{
        const rawArr = localStorage.getItem(APPROVED_ORIGINS_KEY);
        if(rawArr){
            const parsed = JSON.parse(rawArr);
            if(Array.isArray(parsed)){
                parsed.forEach(o => {
                    if(typeof o === 'string' && o && list.indexOf(o) === -1) list.push(o);
                });
            }
        }
        const legacy = localStorage.getItem(APPROVED_ORIGIN_KEY);
        if(legacy && list.indexOf(legacy) === -1) list.push(legacy);
    }catch(e){}
    return list;
}
function rememberOrigin(origin){
    if(!origin) return;
    try{
        const list = approvedOrigins();
        if(list.indexOf(origin) === -1) list.push(origin);
        localStorage.setItem(APPROVED_ORIGINS_KEY, JSON.stringify(list));
        /* Keep the legacy single-origin key populated on first approval for backward compatibility. */
        if(!localStorage.getItem(APPROVED_ORIGIN_KEY)){
            localStorage.setItem(APPROVED_ORIGIN_KEY, origin);
        }
    }catch(e){}
}

/* Shows the exact origin and asks before any student data is sent. */
function confirmOrigin(origin, approved){
    const prevList = Array.isArray(approved) ? approved.filter(Boolean) : (approved ? [approved] : []);
    const changed = prevList.length > 0 && prevList.indexOf(origin) === -1;
    const intro = changed
        ? 'WARNING: this request comes from a different Apps Script page than the one approved before.\n\n' +
          'Approved before:\n' + prevList.join('\n') + '\n\nThis request:\n' + origin + '\n\n' +
          'This is expected only if you are authorizing another department app (such as TA Allocation) or a new deployment.'
        : 'An Apps Script page is asking for student transcript data. It is served from:\n\n' + origin;
    return confirm(intro + '\n\n' +
        'Click OK only if you opened this tab with a button on a UW Anthropology app\'s Roster or Launch page. ' +
        'OK adds this address to your approved list so you will not be asked again. Cancel sends nothing.');
}

/* ---------- TA Allocation in-browser transcript rule evaluator (zero raw grades exported) ---------- */

function defaultTaEligibilityRules(){
    return [
        { criterionId: 'CRIT-ANTH-01A', rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['ANTH 503'], minCount: 1 } },
        { criterionId: 'CRIT-ANTH-06',  rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['ANTH 565'], minCount: 1 } },
        { criterionId: 'CRIT-ANTH-08',  rule: { kind: 'ALL_OF', prefillMode: 'AUTO_CHECK', courses: ['ANTH 565', 'ANTH 566', 'ANTH 567'] } },
        { criterionId: 'CRIT-ARCHY-01A', rule: { kind: 'PREFIX_LEVEL', prefillMode: 'AUTO_CHECK', prefixes: ['ARCHY'], minLevel: 100, maxLevel: 599, excludeNumbers: [499, 600, 700, 800], minCount: 1 } },
        { criterionId: 'CRIT-ARCHY-01B', rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['ARCHY 101'], minCount: 1 } },
        { criterionId: 'CRIT-ARCHY-02A', rule: { kind: 'PREFIX_LEVEL', prefillMode: 'AUTO_CHECK', prefixes: ['ARCHY'], minLevel: 400, maxLevel: 599, excludeNumbers: [499, 600, 700, 800], minCount: 1 } },
        { criterionId: 'CRIT-ARCHY-06A', rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['ARCHY 535'], minCount: 1, minGrade: 3.8 } },
        { criterionId: 'CRIT-ARCHY-07A', rule: { kind: 'ANY_OF', prefillMode: 'SUGGEST_CONFIRM', courses: ['ARCHY 372', 'ARCHY 373'], minCount: 1, minGrade: 3.8 } },
        { criterionId: 'CRIT-ARCHY-08A', rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['ARCHY 484'], minCount: 1 } },
        { criterionId: 'CRIT-ARCHY-09',  rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['ARCHY 485', 'ARCHY 491'], minCount: 1 } },
        { criterionId: 'CRIT-ARCHY-10',  rule: { kind: 'ALL_OF', prefillMode: 'AUTO_CHECK', courses: ['ARCHY 482', 'ARCHY 486'] } },
        { criterionId: 'CRIT-ARCHY-11',  rule: { kind: 'ALL_OF', prefillMode: 'AUTO_CHECK', courses: ['ARCHY 483', 'ARCHY 488'] } },
        { criterionId: 'CRIT-BIOA-02',   rule: { kind: 'ANY_OF', prefillMode: 'SUGGEST_CONFIRM', courses: ['BIOST 511'], minCount: 1 } },
        { criterionId: 'CRIT-BIOA-03A',  rule: { kind: 'ANY_RULE', prefillMode: 'AUTO_CHECK', rules: [
            { kind: 'ANY_OF', courses: ['BIO A 502'], minCount: 1 },
            { kind: 'PREFIX_LEVEL', prefixes: ['BIO A'], minLevel: 400, maxLevel: 599, excludeNumbers: [499, 600, 700, 800], minCount: 2 }
        ] } },
        { criterionId: 'CRIT-BIOA-04',   rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['BIO A 413', 'BIO A 420', 'BIO A 450', 'BIO A 470', 'BIO A 473', 'BIO A 476', 'BIO A 482', 'BIO A 483', 'BIO A 523', 'BIO A 569'], minCount: 2 } },
        { criterionId: 'CRIT-BIOA-06',   rule: { kind: 'PREFIX_LEVEL', prefillMode: 'AUTO_CHECK', prefixes: ['BIO A'], minLevel: 100, maxLevel: 599, excludeNumbers: [499, 600, 700, 800], minCount: 1 } },
        { criterionId: 'CRIT-BIOA-07',   rule: { kind: 'PREFIX_LEVEL', prefillMode: 'AUTO_CHECK', prefixes: ['BIO A'], minLevel: 100, maxLevel: 599, excludeNumbers: [499, 600, 700, 800], minCount: 1 } },
        { criterionId: 'CRIT-BIOA-09',   rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['BIO A 473'], minCount: 1 } },
        { criterionId: 'CRIT-BIOA-10',   rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['BIO A 521', 'BIO A 522'], minCount: 1 } },
        { criterionId: 'CRIT-BIOA-11',   rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['BIO A 455'], minCount: 1 } },
        { criterionId: 'CRIT-BIOA-12A',  rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['BIO A 459', 'BIO A 559'], minCount: 1, minGrade: 3.5 } },
        { criterionId: 'CRIT-BIOA-13',   rule: { kind: 'ANY_OF', prefillMode: 'AUTO_CHECK', courses: ['BIO A 487'], minCount: 1 } }
    ];
}

function parseTranscriptCourse(courseStr){
    const s = String(courseStr == null ? '' : courseStr).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
    if(!s) return null;
    const m = s.match(/^([A-Z][A-Z\s&]*?)\s+(\d{3})([A-Z]?)(?:\s+[A-Z0-9]+)?$/);
    if(!m) return null;
    const prefix = m[1].replace(/\s+/g, ' ').trim();
    const num = parseInt(m[2], 10);
    const suffix = m[3] || '';
    const code = prefix + ' ' + m[2] + suffix;
    return { prefix: prefix, number: num, code: code, normKey: (prefix + m[2] + suffix).replace(/[^A-Z0-9]/g, '') };
}

function isPassingTranscriptGrade(grade, minGrade, courseNumber){
    const g = String(grade == null ? '' : grade).trim().toUpperCase();
    if(!g) return false;
    if(/^W\d*$/.test(g) || /^(I|NC|NS|N|X|HW|RD|F|E|D)$/.test(g)) return false;
    const isNum = /^\d+(?:\.\d+)?$/.test(g);
    const num = isNum ? parseFloat(g) : NaN;
    if(typeof minGrade === 'number' && !isNaN(minGrade)){
        return !isNaN(num) && num >= minGrade;
    }
    if(g === 'CR' || g === 'S') return true;
    if(!isNaN(num)){
        const floor = (typeof courseNumber === 'number' && courseNumber < 400) ? 2.0 : 2.7;
        return num >= floor;
    }
    return false;
}

function evaluateTranscriptEligibilityRules(transcriptRows, rules){
    const activeRules = (Array.isArray(rules) && rules.length) ? rules : defaultTaEligibilityRules();
    const parsedRows = (transcriptRows || []).map(r => {
        const c = parseTranscriptCourse(r && r.course);
        if(!c) return null;
        return {
            quarter: String((r && r.quarter) || '').trim(),
            code: c.code,
            normKey: c.normKey,
            prefix: c.prefix,
            number: c.number,
            grade: String((r && r.grade) || '').trim()
        };
    }).filter(Boolean);

    function normCode(s){
        return String(s || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    }

    function formatEvidence(hits, hasMinGrade){
        const parts = hits.slice(0, 3).map(h => {
            const detail = [];
            if(h.quarter) detail.push(h.quarter);
            if(hasMinGrade) detail.push('grade threshold met');
            return detail.length ? (h.code + ' (' + detail.join(', ') + ')') : h.code;
        });
        if(hits.length > 3) parts.push('+' + (hits.length - 3) + ' more');
        return parts.join(', ');
    }

    function evalRule(ruleObj){
        if(!ruleObj || !ruleObj.kind) return null;
        const kind = String(ruleObj.kind).toUpperCase();
        if(kind === 'SELF_REPORT' || kind === 'PRIOR_TA') return null;

        if(kind === 'ALL_OF'){
            const targets = (ruleObj.courses || []).map(normCode).filter(Boolean);
            if(!targets.length) return null;
            const hits = [];
            for(let i = 0; i < targets.length; i++){
                const hit = parsedRows.find(r => r.normKey === targets[i] && isPassingTranscriptGrade(r.grade, ruleObj.minGrade, r.number));
                if(!hit) return null;
                hits.push(hit);
            }
            return { matched: true, evidenceText: formatEvidence(hits, typeof ruleObj.minGrade === 'number') };
        }

        if(kind === 'ANY_OF'){
            const targets = new Set((ruleObj.courses || []).map(normCode).filter(Boolean));
            const minCount = Number(ruleObj.minCount || 1);
            const byCode = {};
            const hits = [];
            parsedRows.forEach(r => {
                if(!targets.has(r.normKey)) return;
                if(!isPassingTranscriptGrade(r.grade, ruleObj.minGrade, r.number)) return;
                if(!byCode[r.normKey]){
                    byCode[r.normKey] = r;
                    hits.push(r);
                }
            });
            if(hits.length >= minCount){
                return { matched: true, evidenceText: formatEvidence(hits, typeof ruleObj.minGrade === 'number') };
            }
            return null;
        }

        if(kind === 'PREFIX_LEVEL'){
            const prefixes = new Set((ruleObj.prefixes || []).map(p => String(p || '').replace(/\s+/g, ' ').trim().toUpperCase()));
            const minLevel = Number(ruleObj.minLevel || 100);
            const maxLevel = Number(ruleObj.maxLevel || 599);
            const excl = new Set((ruleObj.excludeNumbers || []).map(Number));
            const minCount = Number(ruleObj.minCount || 1);
            const byCode = {};
            const hits = [];
            parsedRows.forEach(r => {
                if(!prefixes.has(r.prefix)) return;
                if(r.number < minLevel || r.number > maxLevel) return;
                if(excl.has(r.number)) return;
                if(!isPassingTranscriptGrade(r.grade, ruleObj.minGrade, r.number)) return;
                if(!byCode[r.normKey]){
                    byCode[r.normKey] = r;
                    hits.push(r);
                }
            });
            if(hits.length >= minCount){
                return { matched: true, evidenceText: formatEvidence(hits, typeof ruleObj.minGrade === 'number') };
            }
            return null;
        }

        if(kind === 'ANY_RULE'){
            const subs = Array.isArray(ruleObj.rules) ? ruleObj.rules : [];
            for(let i = 0; i < subs.length; i++){
                const res = evalRule(subs[i]);
                if(res && res.matched) return res;
            }
            return null;
        }

        return null;
    }

    const matchedCriteria = [];
    activeRules.forEach(entry => {
        if(!entry) return;
        const cid = String(entry.criterionId || entry.Criterion_ID || '').trim();
        if(!cid) return;
        let ruleObj = entry.rule || entry.Match_Rule_JSON || null;
        if(typeof ruleObj === 'string'){
            try{ ruleObj = JSON.parse(ruleObj); }catch(e){ ruleObj = null; }
        }
        const res = evalRule(ruleObj);
        if(res && res.matched){
            matchedCriteria.push({
                criterionId: cid,
                prefillMode: (ruleObj && ruleObj.prefillMode) || 'AUTO_CHECK',
                evidenceText: res.evidenceText
            });
        }
    });
    return matchedCriteria;
}

const QUARTER_WORDS = {AUT:'AUTUMN', WIN:'WINTER', SPR:'SPRING', SUM:'SUMMER'};
const RE_QTR_LABEL = /\b(AUTUMN|WINTER|SPRING|SUMMER)\s+(\d{4})\b/;

function quarterCodeFromWords(label){
    const m = norm(label).toUpperCase().match(RE_QTR_LABEL);
    if(!m) return '';
    const code = Object.keys(QUARTER_WORDS).find(k => QUARTER_WORDS[k] === m[1]);
    return code + m[2];
}

/* Every course row on a student's transcript: [{quarter, course, title, grade}]. */
async function transcriptCourses(d){
    const r = await fetchVerified(transcriptUrl(d.SystemKey), RE_TR_NAME, d.StudentName, {tries:3});
    if(r.login) return {login:true};
    if(r.error) return {error:r.error};
    const rows = [];
    Array.prototype.slice.call(r.doc.querySelectorAll('table')).forEach(t => {
        const head = Array.prototype.slice.call(t.querySelectorAll('thead th')).map(x => norm(x.textContent)).join('|');
        if(head.indexOf('Course Title') === -1) return;
        let prev = t.previousElementSibling, quarter = '';
        for(let k = 0; k < 4 && prev && !quarter; k++){
            quarter = quarterCodeFromWords(prev.textContent);
            prev = prev.previousElementSibling;
        }
        Array.prototype.slice.call(t.querySelectorAll('tbody tr')).forEach(tr => {
            const c = Array.prototype.slice.call(tr.children).filter(x => x.tagName === 'TD').map(td => norm(td.textContent));
            if(c.length >= 4) rows.push({quarter, course:c[0], title:c[1], credits:c[2], grade:c[3]});
        });
    });
    return {rows};
}

function splitCourse(cell){
    const t = norm(cell).split(' ');
    if(t.length < 3) return null;
    return {curric:t.slice(0, -2).join(' ').toUpperCase(), number:t[t.length - 2], section:t[t.length - 1]};
}

/* MyGrad's grid writes quarters as AUT, WTR, SPR, SUM, and a missing year as a single digit
   (checked 18 Nov 2026). 'WTR' + '2027' -> 'WIN2027'; anything incomplete -> ''. */
function quarterFromGrid(q, y){
    const qMap = {AUT:'AUT', WTR:'WIN', WIN:'WIN', SPR:'SPR', SUM:'SUM'};
    const code = qMap[norm(q).toUpperCase()];
    const year = norm(y);
    return code && /^\d{4}$/.test(year) ? code + year : '';
}

function normalizeMyGradEnrollmentStatus(rawStatus){
    const raw = String(rawStatus == null ? '' : rawStatus).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    if(!raw) return '';
    /* Check inactive / not-enrolled phrases BEFORE on-leave because MyGrad's
       "Enrolled last quarter, not enrolled or on-leave this quarter" contains "on-leave". */
    if(/inactive|not\s+(?:enrolled|registered)|enrolled\s+last\s+quarter|discontinued|graduated|withdrawn|dropped/i.test(raw)){
        return 'INACTIVE';
    }
    if(/on[\s_-]*leave|\bleave\b/i.test(raw)){
        return 'ON_LEAVE';
    }
    if(/enrolled|active|registered/i.test(raw)){
        return 'ACTIVE';
    }
    return '';
}

function stripHtmlField(s){
    return norm(String(s == null ? '' : s)
        .replace(/<br\s*\/?>/gi, '; ')
        .replace(/<[^>]*>/g, ' '))
        .replace(/\s*;\s*(?:;\s*)*/g, '; ')
        .replace(/^;\s*|;\s*$/g, '')
        .trim();
}

function resolveActiveCommitteeFlag(rawFlag, rawStatus){
    const clean = s => String(s == null ? '' : s)
        .replace(/<br\s*\/?>/gi, '; ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const flagStr = clean(rawFlag);
    const statusStr = clean(rawStatus);
    const disbandedRe = /disband|dissolv|inactive|terminat|expired/i;
    if(disbandedRe.test(flagStr) || disbandedRe.test(statusStr)){
        return 'No';
    }
    if(/^(yes|y|true|1|active)$/i.test(flagStr)){
        return 'Yes';
    }
    return flagStr;
}

function extractDocCommStatus(d){
    if(!d || typeof d !== 'object') return '';
    const clean = s => String(s == null ? '' : s)
        .replace(/<br\s*\/?>/gi, '; ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s*;\s*(?:;\s*)*/g, '; ')
        .replace(/^;\s*|;\s*$/g, '')
        .trim();
    const raw = d.DocCommStatus || d.docCommStatus ||
        d.ActiveDocCommStatus || d.activeDocCommStatus ||
        d.CommitteeStatus || d.committeeStatus ||
        d.SupervisoryCommitteeStatus || d.supervisoryCommitteeStatus || '';
    const cleaned = clean(raw);
    if(cleaned) return cleaned;
    const flagRaw = clean(d.HasDocComm != null ? d.HasDocComm : d.hasDocComm);
    if(/disband|dissolv|inactive|terminat|expired/i.test(flagRaw)){
        return flagRaw;
    }
    return '';
}

function studentFields(d){
    const docCommStatus = extractDocCommStatus(d);
    const mastersCommStatus = stripHtmlField(d.MastersCommStatus || d.mastersCommStatus || d.CommitteeStatus || d.committeeStatus || '');
    const enrollmentStatus = norm(d.Status || d.enrollmentStatus || '');
    const status = normalizeMyGradEnrollmentStatus(enrollmentStatus);
    const lastEnrolledQtr = norm(d.LastEnrolledQtr || d.lastEnrolledQtr || '') || quarterFromGrid(d.LastQtrEnrolled, d.LastYrEnrolled);
    return {
        email: norm(d.EmailUCS).toLowerCase(),
        mygradId: norm(d.SystemKey || d.StudentID || ''),
        name: norm(d.StudentName),
        preferredFirst: extractPreferredFirst(d.StudentPreferredName, d.StudentName),
        program: norm(d.DegLevel) === "Master's" ? 'MA' : 'PHD',
        degLevel: norm(d.DegLevel),
        enrollmentStatus: enrollmentStatus,
        status: status,
        lastEnrolledQtr: lastEnrolledQtr,
        currentCredits: d.CurrentCredits == null ? '' : String(d.CurrentCredits).trim(),
        advisorChair: stripHtmlField(d.AdvisorChair),
        entryQuarter: quarterFromGrid(d.GradAdmitQtr, d.GradAdmitYr),
        gpa: d.GPA == null ? '' : String(d.GPA).trim(),
        leaveEnds: quarterFromGrid(d.LeaveEndsQtr, d.LeaveEndsYr),
        hasAdvisor: norm(d.HasAdvisor),
        hasDocComm: resolveActiveCommitteeFlag(d.HasDocComm, docCommStatus),
        docCommStatus: docCommStatus,
        hasMastersComm: resolveActiveCommitteeFlag(d.HasMastersComm, mastersCommStatus),
        hasReadingComm: norm(d.HasReadingComm),
        uwDegrees: stripHtmlField(d.UWDegrees)
    };
}

function extractMyGradIdRows(gridRows){
    const normStr = s => String(s == null ? '' : s).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    const cleanHtml = s => normStr(String(s == null ? '' : s).replace(/<br\s*\/?>/gi, '; ').replace(/<[^>]*>/g, ' '))
        .replace(/\s*;\s*(?:;\s*)*/g, '; ')
        .replace(/^;\s*|;\s*$/g, '')
        .trim();
    const qMap = { AUT: 'AUT', WTR: 'WIN', WIN: 'WIN', SPR: 'SPR', SUM: 'SUM' };
    const qFrom = (q, y) => {
        const code = qMap[normStr(q).toUpperCase()];
        const year = normStr(y);
        return code && /^\d{4}$/.test(year) ? (code + year) : '';
    };
    const seen = {};
    const out = [];
    (gridRows || []).forEach(d => {
        if(!d) return;
        const email = normStr(d.EmailUCS || d.Email || d.email).toLowerCase();
        const mygradId = normStr(d.SystemKey || d.StudentID || d.mygradId || d.MyGrad_ID);
        const fullName = normStr(d.StudentName || d.FullName || d.Name || d.name || [d.FirstName, d.LastName].filter(Boolean).join(' '));
        if(!email || !/@(?:uw|washington)\.edu$/i.test(email) || !mygradId || seen[email]) return;
        seen[email] = true;
        const rec = { email: email, mygradId: mygradId, name: fullName };
        const currentCredits = d.CurrentCredits != null ? normStr(d.CurrentCredits) : normStr(d.currentCredits);
        const degLevel = normStr(d.DegLevel || d.degLevel);
        const advisorChair = cleanHtml(d.AdvisorChair || d.advisorChair);
        const leaveEnds = qFrom(d.LeaveEndsQtr, d.LeaveEndsYr) || normStr(d.leaveEnds);
        const gpa = d.GPA != null ? normStr(d.GPA) : normStr(d.gpa);
        const entryQuarter = qFrom(d.GradAdmitQtr, d.GradAdmitYr) || normStr(d.entryQuarter);
        const uwDegrees = cleanHtml(d.UWDegrees || d.uwDegrees);
        const hasAdvisor = normStr(d.HasAdvisor || d.hasAdvisor);
        const docCommStatus = extractDocCommStatus(d);
        const hasDocComm = resolveActiveCommitteeFlag(d.HasDocComm || d.hasDocComm, docCommStatus);
        const mastersCommStatus = cleanHtml(d.MastersCommStatus || d.mastersCommStatus || d.CommitteeStatus || d.committeeStatus);
        const hasMastersComm = resolveActiveCommitteeFlag(d.HasMastersComm || d.hasMastersComm, mastersCommStatus);
        const hasReadingComm = normStr(d.HasReadingComm || d.hasReadingComm);
        const enrollmentStatus = normStr(d.Status || d.enrollmentStatus);
        const status = normalizeMyGradEnrollmentStatus(enrollmentStatus);
        const lastEnrolledQtr = normStr(d.LastEnrolledQtr || d.lastEnrolledQtr) || qFrom(d.LastQtrEnrolled, d.LastYrEnrolled);
        if(currentCredits) rec.currentCredits = currentCredits;
        if(degLevel) rec.degLevel = degLevel;
        if(advisorChair) rec.advisorChair = advisorChair;
        if(leaveEnds) rec.leaveEnds = leaveEnds;
        if(gpa) rec.gpa = gpa;
        if(entryQuarter) rec.entryQuarter = entryQuarter;
        if(uwDegrees) rec.uwDegrees = uwDegrees;
        if(hasAdvisor) rec.hasAdvisor = hasAdvisor;
        if(hasDocComm) rec.hasDocComm = hasDocComm;
        if(docCommStatus) rec.docCommStatus = docCommStatus;
        if(hasMastersComm) rec.hasMastersComm = hasMastersComm;
        if(hasReadingComm) rec.hasReadingComm = hasReadingComm;
        if(enrollmentStatus) rec.enrollmentStatus = enrollmentStatus;
        if(status) rec.status = status;
        if(lastEnrolledQtr) rec.lastEnrolledQtr = lastEnrolledQtr;
        out.push(rec);
    });
    return out;
}

/* Builds the data the app asked for. */
async function collectForApp(config, onProgress){
    cancelled = false;
    const g = grid();
    const data = Array.prototype.slice.call(g.dataSource.data());
    if(config.mode === 'mygrad-ids'){
        /* Fast 2-second ID-only sync directly from the Kendo grid with zero HTTP fetches. */
        const idStudents = extractMyGradIdRows(data);
        if(typeof onProgress === 'function') onProgress(data.length, data.length);
        return { type: 'uw-mygrad-ids', mode: 'mygrad-ids', students: idStudents, failures: [] };
    }
    const out = {type:'mygrad-data', mode:config.mode, quarter:config.quarter || '', students:[], registrations:[], rows:[], failures:[]};
    const byKey = new Map();
    let done = 0, login = false;
    await pool(data, CONCURRENCY, async d => {
        if(login) return;
        const s = studentFields(d);
        const tr = await transcriptCourses(d);
        if(tr.login){ login = true; return; }
        if(config.mode === 'ta-eligibility'){
            if(tr.error){
                out.failures.push({email:s.email, step:'transcript', error:tr.error});
            } else {
                /* Evaluate rules locally inside MyGrad so raw numeric grades never leave the browser. */
                const matchedCriteria = evaluateTranscriptEligibilityRules(tr.rows, config.rules);
                out.students.push({ email: s.email, mygradId: s.mygradId, MyGrad_ID: s.mygradId, matchedCriteria: matchedCriteria });
                matchedCriteria.forEach(m => {
                    out.rows.push({
                        Student_Email: s.email,
                        MyGrad_ID: s.mygradId,
                        Criterion_ID: m.criterionId,
                        Prefill_Mode: m.prefillMode,
                        Evidence_Text: m.evidenceText
                    });
                });
            }
            onProgress(++done, data.length);
            return;
        }
        if(tr.error){
            /* Leave courses and anth800Credits omitted (undefined) so import preserves existing saved values */
            out.failures.push({email:s.email, step:'transcript', error:tr.error});
        } else if(config.mode === 'registrations'){
            tr.rows.filter(r => r.quarter === config.quarter).forEach(r => {
                const c = splitCourse(r.course);
                if(c) out.registrations.push({quarter:r.quarter, studentEmail:s.email, curric:c.curric, number:c.number,
                                              section:c.section, withdrawn:/^W\d*$/.test(r.grade)});
            });
        } else {
            const want = config.quarters || [];
            s.courses = tr.rows.filter(r => want.indexOf(r.quarter) !== -1)
                .map(r => ({quarter:r.quarter, course:r.course, title:r.title, grade:r.grade}));
            /* Same rule as the ANTH 800 Credits column: every ANTH 800 row's credits count. */
            s.anth800Credits = tr.rows.filter(r => RE_ANTH800_CRS.test(r.course))
                .reduce((sum, r) => sum + (parseFloat(r.credits) || 0), 0);
        }
        out.students.push(s);
        byKey.set(d.SystemKey, s);
        onProgress(++done, data.length);
    });
    if(login) return {login:true};
    if(config.mode === 'prefill'){
        /* The requests page keeps the student in server session state, so it is fetched one at a time. */
        for(const d of data){
            const s = byKey.get(d.SystemKey);
            if(!s) continue;
            const rq = await requestsSignal(d);
            if(rq.login) return {login:true};
            if(rq.error){
                /* Leave candidacyDate omitted (undefined) so import preserves existing saved value */
                out.failures.push({email:s.email, step:'requests', error:rq.error});
                continue;
            }
            s.candidacyDate = rq.candidacy === YES ? (rq.candDate || 'yes') : '';
        }
    }
    return out;
}

function csvCell(v){
    const t = String(v == null ? '' : v);
    return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}

function downloadCsv(name, header, rows){
    const lines = [header.join(',')].concat(rows.map(r => header.map(h => csvCell(r[h])).join(',')));
    const blob = new Blob([lines.join('\n')], {type:'text/csv'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
}

function bridgeStatus(text){
    const p = $id('uw-bridge-status');
    if(p) p.textContent = text;
}

function buildBridgePanel(){
    let box = $id('uw-bridge');
    if(!box){
        const body = document.querySelector('#uw-controls .uw-body');
        if(!body) return;
        box = document.createElement('div');
        box.id = 'uw-bridge';
        box.innerHTML = '<div class="sep"></div><div class="title">Department apps</div>' +
            (window.opener
                ? '<div class="progress" id="uw-bridge-status">Waiting for the app\'s request…</div>'
                : '<button id="uw-csv-reg">Download registrations CSV</button><button id="uw-csv-pre">Download prefill CSV</button><button id="uw-csv-ta">Download TA eligibility CSV</button><button id="uw-csv-ids">Download MyGrad IDs CSV</button>' +
                  '<div class="progress" id="uw-bridge-status"></div>');
        body.appendChild(box);
    }
    if(!window.opener){
        const regBtn = $id('uw-csv-reg');
        if(regBtn){
            regBtn.onclick = async () => {
                const raw = prompt('Quarter to export (for example AUT2026):');
                if(raw === null) return;
                const q = raw.trim().toUpperCase();
                if(!/^(AUT|WIN|SPR|SUM)\d{4}$/.test(q)) return;
                const res = await collectForApp({mode:'registrations', quarter:q}, (n, t) => bridgeStatus('Transcripts ' + n + ' / ' + t));
                if(res.login){ bridgeStatus('Your MyGrad session has expired. Sign in again.'); return; }
                downloadCsv('mygrad-registrations-' + q + '.csv', ['quarter', 'studentEmail', 'curric', 'number', 'section', 'withdrawn'], res.registrations);
                bridgeStatus(res.registrations.length + ' registrations exported' + (res.failures.length ? '; ' + res.failures.length + ' failed' : ''));
            };
        }
        const preBtn = $id('uw-csv-pre');
        if(preBtn){
            preBtn.onclick = async () => {
                const raw = prompt('Quarters for coursework, comma separated (for example SUM2026,AUT2026,WIN2027,SPR2027):');
                if(raw === null) return;
                const qs = raw.toUpperCase().split(',').map(x => x.trim()).filter(x => /^(AUT|WIN|SPR|SUM)\d{4}$/.test(x));
                const res = await collectForApp({mode:'prefill', quarters:qs}, (n, t) => bridgeStatus('Transcripts ' + n + ' / ' + t));
                if(res.login){ bridgeStatus('Your MyGrad session has expired. Sign in again.'); return; }
                const rows = res.students.map(s => Object.assign({}, s, {MyGrad_ID: s.mygradId || '', courses: s.courses !== undefined ? JSON.stringify(s.courses) : ''}));
                downloadCsv('mygrad-prefill.csv', ['email', 'MyGrad_ID', 'name', 'preferredFirst', 'program', 'enrollmentStatus', 'status', 'lastEnrolledQtr', 'entryQuarter', 'gpa', 'leaveEnds', 'hasAdvisor',
                             'hasDocComm', 'hasMastersComm', 'hasReadingComm', 'uwDegrees', 'candidacyDate', 'anth800Credits', 'courses'], rows);
                bridgeStatus(rows.length + ' students exported' + (res.failures.length ? '; ' + res.failures.length + ' failed' : ''));
            };
        }
        const taBtn = $id('uw-csv-ta');
        if(taBtn){
            taBtn.onclick = async () => {
                const res = await collectForApp({mode:'ta-eligibility'}, (n, t) => bridgeStatus('Transcripts ' + n + ' / ' + t));
                if(res.login){ bridgeStatus('Your MyGrad session has expired. Sign in again.'); return; }
                downloadCsv('mygrad-ta-eligibility.csv', ['Student_Email', 'MyGrad_ID', 'Criterion_ID', 'Prefill_Mode', 'Evidence_Text'], res.rows || []);
                bridgeStatus((res.rows || []).length + ' eligibility matches across ' + res.students.length + ' students exported' +
                    (res.failures.length ? '; ' + res.failures.length + ' failed' : ''));
            };
        }
        const idsBtn = $id('uw-csv-ids');
        if(idsBtn){
            idsBtn.onclick = async () => {
                const res = await collectForApp({mode:'mygrad-ids'}, (n, t) => bridgeStatus('MyGrad IDs ' + n + ' / ' + t));
                const csvRows = (res.students || []).map(s => ({
                    Student_Email: s.email,
                    MyGrad_ID: s.mygradId,
                    Student_Name: s.name,
                    enrollmentStatus: s.enrollmentStatus || '',
                    status: s.status || '',
                    lastEnrolledQtr: s.lastEnrolledQtr || ''
                }));
                downloadCsv('mygrad-ids.csv', ['Student_Email', 'MyGrad_ID', 'Student_Name', 'enrollmentStatus', 'status', 'lastEnrolledQtr'], csvRows);
                bridgeStatus(csvRows.length + ' MyGrad IDs exported (zero transcripts fetched)');
            };
        }
    }
}

function startAppBridge(opts){
    const deferReady = Boolean(opts && opts.deferReady);
    buildBridgePanel();
    if(!window.opener) return;
    const state = window.__uwMygradAudit = window.__uwMygradAudit || {};
    if(state.onMessage && typeof window.removeEventListener === 'function'){
        window.removeEventListener('message', state.onMessage);
    }
    const gen = state.generation = (state.generation || 0) + 1;
    let refused = false;

    const SUPPORTED_MODES = ['registrations', 'prefill', 'ta-eligibility', 'mygrad-ids'];

    const onMessage = async e => {
        if(state.generation !== gen) return;
        if(!e.data || e.data.type !== 'mygrad-config' || state.busy || refused) return;
        const config = e.data;
        const approved = approvedOrigins();
        const decision = bridgeDecision(e.origin, e.source, window.opener, approved);
        if(decision === 'reject') return;
        if(SUPPORTED_MODES.indexOf(config.mode) === -1){
            const errText = 'Unsupported sync mode: ' + String(config.mode || '(empty)');
            bridgeStatus(errText);
            e.source.postMessage({ type: 'mygrad-error', error: errText }, e.origin);
            return;
        }
        if(decision === 'ask'){
            if(!confirmOrigin(e.origin, approved)){
                /* One refusal per tab, so a page cannot keep re-asking. */
                refused = true;
                bridgeStatus('Nothing sent: the request from ' + e.origin + ' was refused. ' +
                             'To try again, click the bookmark again in this tab.');
                return;
            }
            rememberOrigin(e.origin);
        }
        state.busy = true;
        /* Acknowledge immediately for v2 modes (preserve single-message contract for legacy registrations). */
        if(config.mode !== 'registrations'){
            e.source.postMessage({ type: 'mygrad-ack', mode: config.mode }, e.origin);
        }
        const startLabel = config.mode === 'mygrad-ids'
            ? 'Reading MyGrad IDs for the app…'
            : (config.mode === 'ta-eligibility'
                ? 'Evaluating eligibility rules locally…'
                : 'Reading transcripts for the app…');
        bridgeStatus(startLabel);
        let res;
        try {
            const progressPrefix = config.mode === 'mygrad-ids' ? 'MyGrad IDs ' : 'Transcripts ';
            res = await collectForApp(config, (n, t) => bridgeStatus(progressPrefix + n + ' / ' + t));
        } catch(err) {
            const msg = (err && err.message) ? err.message : String(err);
            e.source.postMessage({type:'mygrad-error', error:'Bookmarklet error: ' + msg}, e.origin);
            bridgeStatus('Error reading MyGrad data: ' + msg);
            return;
        } finally {
            state.busy = false;
        }
        if(res.login){
            e.source.postMessage({type:'mygrad-error', error:'MyGrad session expired. Sign in to MyGrad and click the bookmark again.'}, e.origin);
            bridgeStatus('Your MyGrad session has expired. Sign in again.');
            return;
        }
        e.source.postMessage(res, e.origin);
        const inactiveCnt = (res.students || []).filter(s => s && s.status === 'INACTIVE').length;
        const onLeaveCnt = (res.students || []).filter(s => s && s.status === 'ON_LEAVE').length;
        const statusBreakdown = inactiveCnt > 0
            ? ' (' + Math.max(0, res.students.length - inactiveCnt - onLeaveCnt) + ' active, ' + onLeaveCnt + ' on leave, ' + inactiveCnt + ' inactive)'
            : '';
        bridgeStatus('Sent to the app: ' + res.students.length + ' students' + statusBreakdown +
            (config.mode === 'registrations' ? ', ' + res.registrations.length + ' registrations' : '') +
            (config.mode === 'ta-eligibility' ? ', ' + (res.rows || []).length + ' eligibility matches (no grades sent)' : '') +
            (config.mode === 'mygrad-ids' ? ' (MyGrad IDs only, zero transcripts fetched)' : '') +
            (res.failures.length ? '; ' + res.failures.length + ' failed (listed in the app)' : '') + '. You can close this tab.');
    };

    state.onMessage = onMessage;
    window.addEventListener('message', onMessage);
    if(!deferReady){
        window.opener.postMessage({ type: 'mygrad-ready', version: 2, modes: SUPPORTED_MODES }, '*');
    }
}

/* ============================================================
   INIT
   ============================================================ */

injectStyle();
buildPanel();
loadCache();
// Register message listener immediately, but defer posting mygrad-ready until after await gridReady()
startAppBridge({ deferReady: true });

(async function init(){
    const g = await gridReady();
    if(!g){
        alert('Could not find the student table. Wait for the grid to load, then click the bookmark again.');
        return;
    }
    const state = window.__uwMygradAudit = window.__uwMygradAudit || {};
    if(state.onDataBound) g.unbind('dataBound', state.onDataBound);
    state.onDataBound = formatRows;
    g.bind('dataBound', formatRows);
    hideBaseColumns(g);
    formatRows();
    // Wave AH2: Announce mygrad-ready strictly AFTER gridReady() so opener apps never race an empty grid
    startAppBridge();

    const rows = Array.prototype.slice.call(g.dataSource.data());
    const pending = rows.filter(d => !results[d.SystemKey]).length;
    const failed = rows.filter(d => results[d.SystemKey] && results[d.SystemKey].error).length;

    if(failed)        setProgress(failed + ' student(s) failed earlier — press Refresh to retry');
    else if(pending)  setProgress(pending + ' student(s) not fetched yet');
    else               setProgress('Milestones loaded from cache');
})();

})();
