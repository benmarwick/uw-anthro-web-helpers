/* ============================================================
   AdvisingService.gs (Wave AH2): Native Academic Advising service in
   grad-progress-review-workflow for GPA_Meeting_Notes, GPA_Todo_Items,
   and Academic_Progress_Actions. Strictly restricted to ADMIN_EMAIL (GPA)
   and GPC_EMAIL (GPC) via assertAdminOrGpc_(), with LockService protection
   on every write mutation.
   ============================================================ */

const ADV_TA_APP_BASE_URL_ = 'https://script.google.com/a/macros/uw.edu/s/AKfycbwKZW48s8OqYh0rdrCTe8EoPtHNiaRSir3RiJhn5n0voSCDiatkVEqMrkg_gQyqUTJp/exec';
const ADV_MYGRAD_LIST_URL_ = 'https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentlist?orgid=14';
const ADV_TODO_STATUSES_ = ['Not started', 'In progress', 'Completed'];

function advStr_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  return String(v).trim();
}

function advIsoDate_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/);
  if (m) return m[1];
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

/**
 * Wave AW Part 1 (SEC-05): Strict URL allowlist for advising attachments and links.
 */
function advSafeUrl_(url, opts) {
  const s = String(url == null ? '' : url).trim();
  if (!s || /[\u0000-\u001f\u007f\s"'<>]/.test(s)) return '';
  const o = opts || {};
  if (o.googleDocsOnly) {
    return /^https:\/\/(docs|drive)\.google\.com\/[^\s"'<>]+$/i.test(s) ? s : '';
  }
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : '';
}

function advSafeDriveId_(id) {
  const s = advStr_(id);
  return /^[A-Za-z0-9_-]{10,120}$/.test(s) ? s : '';
}

function advIsIgnoredNaTodo_(text) {
  const s = String(text == null ? '' : text).trim();
  return !s || /^(n\/?a|n\.a\.?|none)$/i.test(s);
}

function advNormalizeTodoStatus_(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'archived' || s === 'archive') return 'Archived';
  if (s === 'completed' || s === 'complete' || s === 'done') return 'Completed';
  if (s === 'in progress' || s === 'in_progress') return 'In progress';
  return 'Not started';
}

function advNormalizeRecordStatus_(raw) {
  const s = advStr_(raw).toUpperCase();
  if (s === 'HIDDEN') return 'HIDDEN';
  if (s === 'DELETED') return 'DELETED';
  return 'ACTIVE';
}

function advNormalizeVersion_(raw) {
  const n = parseInt(raw, 10);
  return (!isNaN(n) && n >= 1) ? n : 1;
}

function advParseRevisionHistory_(rawJson) {
  if (!rawJson) return [];
  let parsed = rawJson;
  if (typeof rawJson === 'string') {
    const trimmed = rawJson.trim();
    if (!trimmed) return [];
    try { parsed = JSON.parse(trimmed); } catch (e) { return []; }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(function (item) {
    return item && typeof item === 'object';
  }).map(function (item) {
    return {
      version: advNormalizeVersion_(item.version),
      action: advStr_(item.action).toUpperCase() || 'EDIT',
      previousText: advStr_(item.previousText),
      previousDate: advIsoDate_(item.previousDate),
      previousStatus: advNormalizeRecordStatus_(item.previousStatus),
      reason: advStr_(item.reason),
      actor: advStr_(item.actor).toLowerCase(),
      timestamp: advStr_(item.timestamp)
    };
  });
}

function advParseAttachments_(noteRow) {
  if (!noteRow || typeof noteRow !== 'object') return [];
  const rawJson = noteRow.Attachments_JSON;
  let parsed = null;
  if (Array.isArray(rawJson)) {
    parsed = rawJson;
  } else if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const arr = JSON.parse(rawJson);
      if (Array.isArray(arr)) parsed = arr;
    } catch (e) {}
  }
  if (Array.isArray(parsed) && parsed.length) {
    return parsed.map(function (a) {
      if (!a || typeof a !== 'object') return null;
      const fid = advSafeDriveId_(a.fileId || a.Attachment_File_ID);
      const rawUrl = advStr_(a.url || a.Attachment_URL);
      const safeUrl = advSafeUrl_(rawUrl, { googleDocsOnly: true }) || (fid ? ('https://drive.google.com/file/d/' + fid + '/view') : '');
      const fname = advStr_(a.fileName || a.Attachment_File_Name) || 'Document';
      if (!fid && !safeUrl) return null;
      return { fileId: fid, fileName: fname, url: safeUrl, uploadedAt: advStr_(a.uploadedAt), uploadedBy: advStr_(a.uploadedBy) };
    }).filter(Boolean);
  }
  const singleId = advSafeDriveId_(noteRow.Attachment_File_ID);
  const singleUrl = advSafeUrl_(noteRow.Attachment_URL, { googleDocsOnly: true }) || (singleId ? ('https://drive.google.com/file/d/' + singleId + '/view') : '');
  const singleName = advStr_(noteRow.Attachment_File_Name);
  if (singleId || singleUrl) {
    return [{ fileId: singleId, fileName: singleName || 'Document', url: singleUrl, uploadedAt: advStr_(noteRow.Updated_At || noteRow.Created_At), uploadedBy: advStr_(noteRow.Created_By) }];
  }
  return [];
}

function advValidateMutation_(action, payload, noteRow, actorEmail, cfg) {
  const act = advStr_(action).toUpperCase();
  const p = (payload && typeof payload === 'object') ? payload : {};
  const row = (noteRow && typeof noteRow === 'object') ? noteRow : null;
  if (!row || !advStr_(row.Note_ID)) throw new Error('Meeting note not found.');
  const currentStatus = advNormalizeRecordStatus_(row.Record_Status);
  const actor = advStr_(actorEmail).toLowerCase();
  const reason = advStr_(p.reason);
  const confirmText = advStr_(p.confirmText).toUpperCase();
  const gpcEmail = advStr_((cfg && cfg.GPC_EMAIL) || (typeof C_ === 'function' ? C_().GPC_EMAIL : '')).toLowerCase();
  const noteAuthor = advStr_(row.Created_By).toLowerCase();

  if (act === 'EDIT') {
    if (currentStatus === 'DELETED') throw new Error('Cannot edit a deleted meeting note.');
    const noteText = advStr_(p.noteText);
    if (!noteText) throw new Error('Meeting note text cannot be empty.');
    if (reason.length < 8) throw new Error('Please provide a reason for editing this note (at least 8 characters).');
    const rawDate = advStr_(p.meetingDate);
    let cleanDate = advIsoDate_(row.Meeting_Date);
    if (rawDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) throw new Error('Meeting date must be a valid YYYY-MM-DD calendar date.');
      cleanDate = rawDate;
    }
    return { ok: true, action: 'EDIT', noteText: noteText, meetingDate: cleanDate, reason: reason };
  }
  if (act === 'HIDE') {
    if (currentStatus === 'DELETED') throw new Error('Cannot hide a deleted meeting note.');
    if (reason.length < 8) throw new Error('Please provide a reason for hiding this note (at least 8 characters).');
    if (confirmText !== 'HIDE') throw new Error('Type HIDE to confirm hiding this meeting note.');
    return { ok: true, action: 'HIDE', reason: reason, archiveLinkedTodos: Boolean(p.archiveLinkedTodos) };
  }
  if (act === 'UNHIDE') {
    if (currentStatus === 'DELETED') throw new Error('Cannot unhide a deleted meeting note.');
    if (reason.length < 5) throw new Error('Please provide a reason for restoring this hidden note (at least 5 characters).');
    return { ok: true, action: 'UNHIDE', reason: reason };
  }
  if (act === 'DELETE') {
    if (currentStatus === 'DELETED') throw new Error('This meeting note is already deleted.');
    const isGpc = Boolean(gpcEmail && actor === gpcEmail);
    const isAuthor = Boolean(noteAuthor && actor === noteAuthor);
    if (!isGpc && !isAuthor) {
      throw new Error('Only the Graduate Program Coordinator (GPC) or the original note author (' + (noteAuthor || 'unknown') + ') may delete a meeting note.');
    }
    if (reason.length < 8) throw new Error('Please provide a reason for deleting this note (at least 8 characters).');
    if (p.confirmChecked !== true) throw new Error('You must check the confirmation box before deleting a meeting note.');
    if (confirmText !== 'DELETE') throw new Error('Type DELETE to confirm removing this meeting note.');
    return { ok: true, action: 'DELETE', reason: reason, archiveLinkedTodos: Boolean(p.archiveLinkedTodos) };
  }
  if (act === 'RESTORE_DELETED') {
    if (currentStatus !== 'DELETED') throw new Error('Only deleted meeting notes can be restored from deleted.');
    const isGpc = Boolean(gpcEmail && actor === gpcEmail);
    const isAuthor = Boolean(noteAuthor && actor === noteAuthor);
    if (!isGpc && !isAuthor) {
      throw new Error('Only the Graduate Program Coordinator or the original note author (' + (noteAuthor || 'unknown') + ') may restore a deleted meeting note.');
    }
    if (reason.length < 5) throw new Error('Please provide a brief reason for restoring this note (at least 5 characters).');
    return { ok: true, action: 'RESTORE_DELETED', reason: reason };
  }
  throw new Error('Unsupported advising note action: ' + act);
}

function advWithLock_(fn) {
  if (typeof LockService === 'undefined' || !LockService || typeof LockService.getScriptLock !== 'function') {
    return fn();
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function advEnsureSheetHeaders_(sheetName) {
  const sheet = getSheetCached_(sheetName);
  const want = (typeof SCHEMA_ !== 'undefined' && SCHEMA_[sheetName]) ? SCHEMA_[sheetName] : [];
  const lastCol = sheet.getLastColumn();
  const have = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  const missing = want.filter(function (h) { return have.indexOf(h) === -1; });
  if (missing.length) {
    sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]);
    if (typeof sheet.setFrozenRows === 'function') sheet.setFrozenRows(1);
    if (typeof HEADERS_CACHE_ !== 'undefined' && HEADERS_CACHE_) delete HEADERS_CACHE_[sheetName];
  }
  return sheet;
}

function advReadTableSafe_(sheetName) {
  try {
    // Wave AX Part 1: Read-only path must never run advEnsureSheetHeaders_ or auto-create missing tabs.
    if (typeof getSpreadsheet_ === 'function' && typeof SHEET_CACHE_ !== 'undefined') {
      if (!SHEET_CACHE_[sheetName] && !getSpreadsheet_().getSheetByName(sheetName)) return [];
    }
    return readTable_(sheetName) || [];
  } catch (e) {
    return [];
  }
}

function advArchiveOpenTodosForNote_(noteId, nowIso) {
  const S = C_().SHEETS;
  advEnsureSheetHeaders_(S.GPA_TODO_ITEMS);
  invalidateTable_(S.GPA_TODO_ITEMS);
  const rows = readTable_(S.GPA_TODO_ITEMS) || [];
  let count = 0;
  rows.forEach(function (t) {
    if (!t || advStr_(t.Note_ID) !== noteId) return;
    const st = advNormalizeTodoStatus_(t.Status);
    if (st === 'Completed' || st === 'Archived') return;
    updateRow_(S.GPA_TODO_ITEMS, t._row, { Status: 'Archived', Updated_At: nowIso });
    count++;
  });
  return count;
}

function advBuildTodosAndNotes_(todoRows, noteRows, studentsRows, taAppBaseUrl) {
  const taBase = String(taAppBaseUrl || ADV_TA_APP_BASE_URL_).replace(/\/+$/, '');
  const stuMap = {};
  const studentsList = [];
  (studentsRows || []).forEach(function (s) {
    if (!s || typeof s !== 'object') return;
    const em = advStr_(s.Email || s.Student_Email).toLowerCase();
    if (!em) return;
    const name = advStr_(s.Name || s.Student_Name) || em;
    const status = advStr_(s.Status).toUpperCase();
    const mgId = advStr_(s.MyGrad_ID || s.StudentID || s.SystemKey);
    const mgUrl = mgId ? ('https://webappssecure.grad.uw.edu/mgp-dept.stu.detail/home/studentdetail?id=' + encodeURIComponent(mgId)) : '';
    stuMap[em] = { email: em, name: name, status: status, program: advStr_(s.Program), mygradStudentUrl: mgUrl };
    studentsList.push({ email: em, name: name, program: advStr_(s.Program), status: status || 'ACTIVE' });
  });
  studentsList.sort(function (a, b) { return a.name.localeCompare(b.name); });

  const noteById = {};
  (noteRows || []).forEach(function (n) {
    if (!n || typeof n !== 'object') return;
    const nid = advStr_(n.Note_ID);
    if (nid) noteById[nid] = n;
  });

  let notStarted = 0;
  let inProgress = 0;
  let completed = 0;
  let naIgnoredCount = 0;
  const todoCountsByNote = {};
  const todos = [];

  (todoRows || []).forEach(function (t) {
    if (!t || typeof t !== 'object') return;
    const nid = advStr_(t.Note_ID);
    if (nid && !todoCountsByNote[nid]) todoCountsByNote[nid] = { open: 0, completed: 0, na: 0 };
    const taskText = advStr_(t.Task_Text);
    if (advIsIgnoredNaTodo_(taskText)) {
      naIgnoredCount++;
      if (nid) todoCountsByNote[nid].na++;
      return;
    }
    const status = advNormalizeTodoStatus_(t.Status);
    if (status === 'Archived') return;
    if (nid) {
      if (status === 'Completed') todoCountsByNote[nid].completed++;
      else todoCountsByNote[nid].open++;
    }

    const em = advStr_(t.Student_Email).toLowerCase();
    const parent = noteById[nid] || {};
    if (status === 'Completed') completed++;
    else if (status === 'In progress') inProgress++;
    else notStarted++;

    const noteText = advStr_(parent.Note_Text);
    const notePreview = noteText.length > 180 ? (noteText.slice(0, 177) + '...') : noteText;
    const stu = stuMap[em] || {};
    todos.push({
      todoId: advStr_(t.Todo_ID),
      noteId: nid,
      studentEmail: em,
      studentName: advStr_(t.Student_Name || parent.Student_Name || stu.name) || em,
      studentStatus: stu.status || '',
      taskText: taskText,
      dueDate: advIsoDate_(t.Due_Date),
      status: status,
      meetingDate: advIsoDate_(parent.Meeting_Date),
      noteText: noteText,
      notePreview: notePreview,
      profileUrl: taBase + '?view=student-profile&email=' + encodeURIComponent(em),
      mygradStudentUrl: stu.mygradStudentUrl || '',
      createdBy: advStr_(t.Created_By),
      createdAt: advStr_(t.Created_At),
      completedAt: advStr_(t.Completed_At),
      updatedAt: advStr_(t.Updated_At)
    });
  });

  const statusOrder = { 'In progress': 0, 'Not started': 1, 'Completed': 2 };
  todos.sort(function (a, b) {
    const sa = statusOrder[a.status] !== undefined ? statusOrder[a.status] : 1;
    const sb = statusOrder[b.status] !== undefined ? statusOrder[b.status] : 1;
    if (sa !== sb) return sa - sb;
    const mCmp = (b.meetingDate || b.createdAt || '').localeCompare(a.meetingDate || a.createdAt || '');
    if (mCmp !== 0) return mCmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });

  const buildNoteObj = function (n, recordStatusVal) {
    const nid = advStr_(n.Note_ID);
    const em = advStr_(n.Student_Email).toLowerCase();
    const noteText = advStr_(n.Note_Text);
    const notePreview = noteText.length > 180 ? (noteText.slice(0, 177) + '...') : noteText;
    const stu = stuMap[em] || {};
    const tc = (nid && todoCountsByNote[nid]) || { open: 0, completed: 0, na: 0 };
    return {
      noteId: nid,
      studentEmail: em,
      studentName: advStr_(n.Student_Name || stu.name) || em,
      studentStatus: stu.status || '',
      meetingDate: advIsoDate_(n.Meeting_Date),
      noteText: noteText,
      notePreview: notePreview,
      createdBy: advStr_(n.Created_By),
      createdAt: advStr_(n.Created_At),
      updatedAt: advStr_(n.Updated_At),
      updatedBy: advStr_(n.Updated_By),
      recordStatus: recordStatusVal,
      version: advNormalizeVersion_(n.Version),
      revisionHistory: advParseRevisionHistory_(n.Revision_History_JSON),
      profileUrl: taBase + '?view=student-profile&email=' + encodeURIComponent(em),
      mygradStudentUrl: stu.mygradStudentUrl || '',
      attachments: advParseAttachments_(n),
      activeTodoCount: tc.open,
      completedTodoCount: tc.completed,
      naTodoCount: tc.na,
      totalTodoCount: tc.open + tc.completed + tc.na
    };
  };
  const sortNewest = function (a, b) {
    const cmp = (b.meetingDate || b.createdAt || '').localeCompare(a.meetingDate || a.createdAt || '');
    if (cmp !== 0) return cmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  };

  const recentNotes = (noteRows || []).filter(function (n) {
    return n && typeof n === 'object' && advNormalizeRecordStatus_(n.Record_Status) === 'ACTIVE' && Boolean(advStr_(n.Note_ID) || advStr_(n.Note_Text));
  }).map(function (n) { return buildNoteObj(n, 'ACTIVE'); }).sort(sortNewest);

  const hiddenNotes = (noteRows || []).filter(function (n) {
    return n && typeof n === 'object' && advNormalizeRecordStatus_(n.Record_Status) === 'HIDDEN' && Boolean(advStr_(n.Note_ID) || advStr_(n.Note_Text));
  }).map(function (n) { return buildNoteObj(n, 'HIDDEN'); }).sort(sortNewest);

  const deletedNotes = (noteRows || []).filter(function (n) {
    return n && typeof n === 'object' && advNormalizeRecordStatus_(n.Record_Status) === 'DELETED' && Boolean(advStr_(n.Note_ID) || advStr_(n.Note_Text));
  }).map(function (n) { return buildNoteObj(n, 'DELETED'); }).sort(sortNewest);

  return {
    todos: todos,
    counts: { notStarted: notStarted, inProgress: inProgress, completed: completed, total: todos.length },
    naIgnoredCount: naIgnoredCount,
    totalNotesCount: recentNotes.length,
    recentNotes: recentNotes,
    hiddenNotes: hiddenNotes,
    deletedNotes: deletedNotes,
    studentsList: studentsList
  };
}

function getGpaTodosPageData() {
  if (typeof gprTimingStart_ === 'function') gprTimingStart_();
  const markStep = typeof gprTimingMark_ === 'function' ? gprTimingMark_ : function() {};
  const actor = assertAdminOrGpc_();
  const S = C_().SHEETS;
  if (typeof batchReadTables_ === 'function') {
    const batchSpec = {};
    batchSpec[S.STUDENTS] = 'A:T';
    batchSpec[S.GPA_MEETING_NOTES] = '';
    batchSpec[S.GPA_TODO_ITEMS] = '';
    batchReadTables_(batchSpec);
  }
  markStep('Batch preload');
  const todoRows = advReadTableSafe_(S.GPA_TODO_ITEMS);
  const noteRows = advReadTableSafe_(S.GPA_MEETING_NOTES);
  let stuRows = [];
  try { stuRows = readTable_(S.STUDENTS) || []; } catch (e) {}
  const list = advBuildTodosAndNotes_(todoRows, noteRows, stuRows, ADV_TA_APP_BASE_URL_);
  const ssId = advStr_(C_().SPREADSHEET_ID);
  const sheetUrl = ssId ? ('https://docs.google.com/spreadsheets/d/' + ssId + '/edit') : '';

  return {
    viewerEmail: actor,
    appUrl: advStr_(C_().APP_URL),
    taLaunchUrl: ADV_TA_APP_BASE_URL_ + '?view=launch',
    taStudentDirectoryUrl: ADV_TA_APP_BASE_URL_ + '?view=student-profile',
    taProfileBaseUrl: ADV_TA_APP_BASE_URL_ + '?view=student-profile&email=',
    todos: list.todos,
    counts: list.counts,
    naIgnoredCount: list.naIgnoredCount,
    totalNotesCount: list.totalNotesCount,
    recentNotes: list.recentNotes,
    hiddenNotes: list.hiddenNotes,
    deletedNotes: list.deletedNotes,
    studentsList: list.studentsList,
    sheetUrl: sheetUrl,
    mygradListUrl: ADV_MYGRAD_LIST_URL_,
    timing: typeof gprTimingReport_ === 'function' ? gprTimingReport_() : null
  };
}

function updateGpaTodoStatus(todoId, newStatus) {
  const actor = assertAdminOrGpc_();
  const targetId = advStr_(todoId);
  if (!targetId) throw new Error('todoId is required.');
  const statusStr = advStr_(newStatus);
  if (ADV_TODO_STATUSES_.indexOf(statusStr) === -1) {
    throw new Error('Invalid status: ' + statusStr + '. Must be one of: ' + ADV_TODO_STATUSES_.join(', '));
  }
  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_TODO_ITEMS);
    invalidateTable_(S.GPA_TODO_ITEMS);
    const match = (readTable_(S.GPA_TODO_ITEMS) || []).find(function (r) { return advStr_(r.Todo_ID) === targetId; });
    if (!match) throw new Error('To-Do item not found: ' + targetId);
    const nowIso = nowIso_();
    const completedAt = statusStr === 'Completed' ? nowIso : '';
    updateRow_(S.GPA_TODO_ITEMS, match._row, { Status: statusStr, Completed_At: completedAt, Updated_At: nowIso });
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'UPDATE_GPA_TODO_STATUS', evaluationId: targetId, oldStatus: advStr_(match.Status), newStatus: statusStr, details: { studentEmail: advStr_(match.Student_Email) }, actorEmail: actor });
    }
    return { ok: true, todoId: targetId, status: statusStr, completedAt: completedAt };
  });
}

function quickAddGpaMeetingNote(payload) {
  const actor = assertAdminOrGpc_();
  const p = payload || {};
  const studentEmail = advStr_(p.studentEmail).toLowerCase();
  const noteText = advStr_(p.noteText);
  if (!studentEmail) throw new Error('Please choose a student.');
  if (!/^[^\s@]+@uw\.edu$/i.test(studentEmail)) {
    throw new Error('Student email must be a valid @uw.edu address.');
  }
  if (!noteText) throw new Error('Please enter a meeting note before saving.');
  const rawMeetingDate = advStr_(p.meetingDate);
  if (rawMeetingDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawMeetingDate)) {
    throw new Error('Meeting date must be a valid YYYY-MM-DD calendar date.');
  }
  const rawTodos = Array.isArray(p.todoItems) ? p.todoItems : (Array.isArray(p.todos) ? p.todos : []);
  const nonEmptyTodos = rawTodos.map(function (item) {
    if (typeof item === 'string') return { taskText: item.trim(), dueDate: '' };
    const rawDue = advStr_(item && item.dueDate);
    if (rawDue && !/^\d{4}-\d{2}-\d{2}$/.test(rawDue)) {
      throw new Error('To-do due date must be a valid YYYY-MM-DD calendar date.');
    }
    return { taskText: advStr_(item && (item.taskText || item.text)), dueDate: rawDue };
  }).filter(function (item) { return Boolean(item.taskText); });

  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_MEETING_NOTES);
    advEnsureSheetHeaders_(S.GPA_TODO_ITEMS);
    let studentName = advStr_(p.studentName);
    if (!studentName) {
      try {
        const stu = findOne_(S.STUDENTS, 'Email', studentEmail);
        if (stu && stu.Name) studentName = advStr_(stu.Name);
      } catch (e) {}
    }
    if (!studentName) studentName = studentEmail;
    const nowIso = nowIso_();
    const meetingDate = rawMeetingDate || nowIso.slice(0, 10);
    const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
    const noteId = 'NOTE-' + meetingDate.replace(/-/g, '') + '-' + netId + '-' + Math.floor(100 + Math.random() * 900);

    appendObjects_(S.GPA_MEETING_NOTES, [{
      Note_ID: noteId,
      Student_Email: studentEmail,
      Student_Name: studentName,
      Meeting_Date: meetingDate,
      Note_Text: noteText,
      Created_By: actor,
      Created_At: nowIso,
      Updated_At: nowIso,
      Attachment_File_ID: '',
      Attachment_File_Name: '',
      Attachment_URL: '',
      Attachments_JSON: '',
      Record_Status: 'ACTIVE',
      Version: 1,
      Updated_By: actor,
      Revision_History_JSON: '[]'
    }]);

    const itemsToWrite = nonEmptyTodos.length ? nonEmptyTodos : [{ taskText: 'NA', dueDate: '' }];
    const todoObjs = itemsToWrite.map(function (item, idx) {
      return {
        Todo_ID: 'TODO-' + meetingDate.replace(/-/g, '') + '-' + netId + '-' + (idx + 1) + '-' + Math.floor(100 + Math.random() * 900),
        Note_ID: noteId,
        Student_Email: studentEmail,
        Student_Name: studentName,
        Task_Text: item.taskText,
        Due_Date: item.dueDate,
        Status: 'Not started',
        Created_By: actor,
        Created_At: nowIso,
        Completed_At: '',
        Updated_At: nowIso
      };
    });
    appendObjects_(S.GPA_TODO_ITEMS, todoObjs);
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'SAVE_GPA_MEETING_NOTE', evaluationId: noteId, details: { studentEmail: studentEmail, todoCount: nonEmptyTodos.length }, actorEmail: actor });
    }
    return { ok: true, noteId: noteId, todoIds: todoObjs.map(function (o) { return o.Todo_ID; }) };
  });
}

/* Wave AS Part 3: adds one to-do to a meeting note that already exists, so "+ Add To-Do" on a
   note row no longer has to create a second note. It takes the same payload as the TA Allocation
   function of the same name. The student is read from the note itself, never from the page, and
   the note must still be active. A "NA" placeholder row of the note is left as it is: every page
   already ignores those rows when a note has a real to-do. */
function addGpaTodoForNote(payload) {
  const actor = assertAdminOrGpc_();
  const p = payload || {};
  const noteId = advStr_(p.noteId);
  const claimedEmail = advStr_(p.studentEmail).toLowerCase();
  const taskText = advStr_(p.taskText || p.text);
  const rawDueDate = advStr_(p.dueDate);
  const dueDate = rawDueDate ? advIsoDate_(rawDueDate) : '';
  if (!noteId) throw new Error('Please choose a meeting note first.');
  if (!taskText) throw new Error('Please enter a to-do item.');
  if (advIsIgnoredNaTodo_(taskText)) throw new Error('Please describe the to-do. "NA" and "none" mean there is no to-do.');
  if (rawDueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('The due date must be a calendar date.');

  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_MEETING_NOTES);
    advEnsureSheetHeaders_(S.GPA_TODO_ITEMS);
    invalidateTable_(S.GPA_MEETING_NOTES);
    const noteRows = readTable_(S.GPA_MEETING_NOTES) || [];
    const note = noteRows.find(function (r) { return advStr_(r.Note_ID) === noteId; });
    if (!note) throw new Error('That meeting note was not found. Refresh the page and try again.');
    if (advNormalizeRecordStatus_(note.Record_Status) !== 'ACTIVE') {
      throw new Error('That meeting note is hidden or deleted, so a to-do cannot be added to it.');
    }
    const studentEmail = advStr_(note.Student_Email).toLowerCase();
    if (!studentEmail) throw new Error('That meeting note has no student, so a to-do cannot be added to it.');
    if (claimedEmail && claimedEmail !== studentEmail) {
      throw new Error('That meeting note belongs to a different student. Refresh the page and try again.');
    }
    const studentName = advStr_(note.Student_Name) || studentEmail;
    const nowIso = nowIso_();
    const netId = studentEmail.split('@')[0].replace(/[^a-z0-9_-]/gi, '');
    const todoId = 'TODO-' + nowIso.slice(0, 10).replace(/-/g, '') + '-' + netId + '-' + Math.floor(100 + Math.random() * 900);

    appendObjects_(S.GPA_TODO_ITEMS, [{
      Todo_ID: todoId,
      Note_ID: noteId,
      Student_Email: studentEmail,
      Student_Name: studentName,
      Task_Text: taskText,
      Due_Date: dueDate,
      Status: 'Not started',
      Created_By: actor,
      Created_At: nowIso,
      Completed_At: '',
      Updated_At: nowIso
    }]);
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'ADD_GPA_TODO', evaluationId: todoId, details: { studentEmail: studentEmail, noteId: noteId }, actorEmail: actor });
    }
    return { ok: true, todoId: todoId, noteId: noteId, studentEmail: studentEmail };
  });
}

function editGpaMeetingNote(payload) {
  const actor = assertAdminOrGpc_();
  const p = payload || {};
  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_MEETING_NOTES);
    invalidateTable_(S.GPA_MEETING_NOTES);
    const match = (readTable_(S.GPA_MEETING_NOTES) || []).find(function (r) { return advStr_(r.Note_ID) === advStr_(p.noteId); });
    const valid = advValidateMutation_('EDIT', p, match, actor, C_());
    const nowIso = nowIso_();
    const prevVer = advNormalizeVersion_(match.Version);
    const nextVer = prevVer + 1;
    const prevStatus = advNormalizeRecordStatus_(match.Record_Status);
    const hist = advParseRevisionHistory_(match.Revision_History_JSON);
    hist.push({ version: prevVer, action: 'EDIT', previousText: advStr_(match.Note_Text), previousDate: advIsoDate_(match.Meeting_Date), previousStatus: prevStatus, reason: valid.reason, actor: actor, timestamp: nowIso });
    updateRow_(S.GPA_MEETING_NOTES, match._row, {
      Note_Text: valid.noteText, Meeting_Date: valid.meetingDate, Version: nextVer, Updated_At: nowIso, Updated_By: actor, Record_Status: prevStatus, Revision_History_JSON: JSON.stringify(hist)
    });
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'EDIT_GPA_NOTE', evaluationId: match.Note_ID, oldStatus: 'v' + prevVer, newStatus: 'v' + nextVer, details: { reason: valid.reason }, actorEmail: actor });
    }
    return { ok: true, noteId: match.Note_ID, version: nextVer, recordStatus: prevStatus };
  });
}

function hideGpaMeetingNote(payload) {
  const actor = assertAdminOrGpc_();
  const p = payload || {};
  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_MEETING_NOTES);
    invalidateTable_(S.GPA_MEETING_NOTES);
    const match = (readTable_(S.GPA_MEETING_NOTES) || []).find(function (r) { return advStr_(r.Note_ID) === advStr_(p.noteId); });
    const valid = advValidateMutation_('HIDE', p, match, actor, C_());
    const nowIso = nowIso_();
    const prevVer = advNormalizeVersion_(match.Version);
    const nextVer = prevVer + 1;
    const prevStatus = advNormalizeRecordStatus_(match.Record_Status);
    const hist = advParseRevisionHistory_(match.Revision_History_JSON);
    hist.push({ version: prevVer, action: 'HIDE', previousText: advStr_(match.Note_Text), previousDate: advIsoDate_(match.Meeting_Date), previousStatus: prevStatus, reason: valid.reason, actor: actor, timestamp: nowIso });
    updateRow_(S.GPA_MEETING_NOTES, match._row, {
      Record_Status: 'HIDDEN', Version: nextVer, Updated_At: nowIso, Updated_By: actor, Revision_History_JSON: JSON.stringify(hist)
    });
    const archivedTodoCount = valid.archiveLinkedTodos ? advArchiveOpenTodosForNote_(match.Note_ID, nowIso) : 0;
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'HIDE_GPA_NOTE', evaluationId: match.Note_ID, oldStatus: prevStatus, newStatus: 'HIDDEN', details: { reason: valid.reason, archivedTodoCount: archivedTodoCount }, actorEmail: actor });
    }
    return { ok: true, noteId: match.Note_ID, version: nextVer, recordStatus: 'HIDDEN', archivedTodoCount: archivedTodoCount };
  });
}

function unhideGpaMeetingNote(payload) {
  const actor = assertAdminOrGpc_();
  const p = payload || {};
  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_MEETING_NOTES);
    invalidateTable_(S.GPA_MEETING_NOTES);
    const match = (readTable_(S.GPA_MEETING_NOTES) || []).find(function (r) { return advStr_(r.Note_ID) === advStr_(p.noteId); });
    const valid = advValidateMutation_('UNHIDE', p, match, actor, C_());
    const nowIso = nowIso_();
    const prevVer = advNormalizeVersion_(match.Version);
    const nextVer = prevVer + 1;
    const prevStatus = advNormalizeRecordStatus_(match.Record_Status);
    const hist = advParseRevisionHistory_(match.Revision_History_JSON);
    hist.push({ version: prevVer, action: 'UNHIDE', previousText: advStr_(match.Note_Text), previousDate: advIsoDate_(match.Meeting_Date), previousStatus: prevStatus, reason: valid.reason, actor: actor, timestamp: nowIso });
    updateRow_(S.GPA_MEETING_NOTES, match._row, {
      Record_Status: 'ACTIVE', Version: nextVer, Updated_At: nowIso, Updated_By: actor, Revision_History_JSON: JSON.stringify(hist)
    });
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'UNHIDE_GPA_NOTE', evaluationId: match.Note_ID, oldStatus: prevStatus, newStatus: 'ACTIVE', details: { reason: valid.reason }, actorEmail: actor });
    }
    return { ok: true, noteId: match.Note_ID, version: nextVer, recordStatus: 'ACTIVE' };
  });
}

function softDeleteGpaMeetingNote(payload) {
  const actor = assertAdminOrGpc_();
  const p = payload || {};
  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_MEETING_NOTES);
    invalidateTable_(S.GPA_MEETING_NOTES);
    const match = (readTable_(S.GPA_MEETING_NOTES) || []).find(function (r) { return advStr_(r.Note_ID) === advStr_(p.noteId); });
    const valid = advValidateMutation_('DELETE', p, match, actor, C_());
    const nowIso = nowIso_();
    const prevVer = advNormalizeVersion_(match.Version);
    const nextVer = prevVer + 1;
    const prevStatus = advNormalizeRecordStatus_(match.Record_Status);
    const hist = advParseRevisionHistory_(match.Revision_History_JSON);
    hist.push({ version: prevVer, action: 'DELETE', previousText: advStr_(match.Note_Text), previousDate: advIsoDate_(match.Meeting_Date), previousStatus: prevStatus, reason: valid.reason, actor: actor, timestamp: nowIso });
    updateRow_(S.GPA_MEETING_NOTES, match._row, {
      Record_Status: 'DELETED', Version: nextVer, Updated_At: nowIso, Updated_By: actor, Revision_History_JSON: JSON.stringify(hist)
    });
    const archivedTodoCount = valid.archiveLinkedTodos ? advArchiveOpenTodosForNote_(match.Note_ID, nowIso) : 0;
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'SOFT_DELETE_GPA_NOTE', evaluationId: match.Note_ID, oldStatus: prevStatus, newStatus: 'DELETED', details: { reason: valid.reason, archivedTodoCount: archivedTodoCount }, actorEmail: actor });
    }
    return { ok: true, noteId: match.Note_ID, version: nextVer, recordStatus: 'DELETED', archivedTodoCount: archivedTodoCount };
  });
}

function restoreDeletedGpaMeetingNote(payload) {
  const actor = assertAdminOrGpc_();
  const p = payload || {};
  return advWithLock_(function () {
    const S = C_().SHEETS;
    advEnsureSheetHeaders_(S.GPA_MEETING_NOTES);
    invalidateTable_(S.GPA_MEETING_NOTES);
    const match = (readTable_(S.GPA_MEETING_NOTES) || []).find(function (r) { return advStr_(r.Note_ID) === advStr_(p.noteId); });
    const valid = advValidateMutation_('RESTORE_DELETED', p, match, actor, C_());
    const nowIso = nowIso_();
    const prevVer = advNormalizeVersion_(match.Version);
    const nextVer = prevVer + 1;
    const hist = advParseRevisionHistory_(match.Revision_History_JSON);
    hist.push({ version: prevVer, action: 'RESTORE_DELETED', previousText: advStr_(match.Note_Text), previousDate: advIsoDate_(match.Meeting_Date), previousStatus: 'DELETED', reason: valid.reason, actor: actor, timestamp: nowIso });
    updateRow_(S.GPA_MEETING_NOTES, match._row, {
      Record_Status: 'ACTIVE', Version: nextVer, Updated_At: nowIso, Updated_By: actor, Revision_History_JSON: JSON.stringify(hist)
    });
    if (typeof logEvent_ === 'function') {
      logEvent_({ action: 'RESTORE_DELETED_GPA_NOTE', evaluationId: match.Note_ID, oldStatus: 'DELETED', newStatus: 'ACTIVE', details: { reason: valid.reason }, actorEmail: actor });
    }
    return { ok: true, noteId: match.Note_ID, version: nextVer, recordStatus: 'ACTIVE' };
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    advParseRevisionHistory_,
    advValidateMutation_,
    advBuildTodosAndNotes_,
    getGpaTodosPageData,
    updateGpaTodoStatus,
    quickAddGpaMeetingNote,
    addGpaTodoForNote,
    editGpaMeetingNote,
    hideGpaMeetingNote,
    unhideGpaMeetingNote,
    softDeleteGpaMeetingNote,
    restoreDeletedGpaMeetingNote
  };
}
