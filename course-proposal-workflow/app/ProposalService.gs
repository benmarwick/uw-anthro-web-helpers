/**
 * ProposalService.gs — Role-gated RPC handlers, Drive syllabus archival,
 * revision snapshots, coordinator/chair transitions, settings, and issue reports.
 */

function cpParseEmailList_(raw) {
  return String(raw || '')
    .split(/[;,\s]+/)
    .map(function (s) { return s.trim().toLowerCase(); })
    .filter(function (s) { return /^[a-z0-9._%+-]+@uw\.edu$/i.test(s); });
}

function cpCoordinatorForPrefix_(prefix, settings) {
  var s = settings || cpGetSettings_();
  var pre = String(prefix || '').trim().toUpperCase();
  if (pre === 'ARCHY') return { prefix: 'ARCHY', email: String(s.COORD_ARCHY_EMAIL || '').trim().toLowerCase(), name: String(s.COORD_ARCHY_NAME || 'ARCHY Curriculum Coordinator').trim() };
  if (pre === 'BIO A') return { prefix: 'BIO A', email: String(s.COORD_BIOA_EMAIL || '').trim().toLowerCase(), name: String(s.COORD_BIOA_NAME || 'BIO A Curriculum Coordinator').trim() };
  if (pre === 'ANTH') return { prefix: 'ANTH', email: String(s.COORD_ANTH_EMAIL || '').trim().toLowerCase(), name: String(s.COORD_ANTH_NAME || 'ANTH Curriculum Coordinator').trim() };
  return { prefix: pre, email: String(s.CHAIR_EMAIL || '').trim().toLowerCase(), name: String(s.CHAIR_NAME || 'Curriculum Chair').trim() };
}

function cpResolveUserRole_(email, settings) {
  var em = String(email || '').trim().toLowerCase();
  var s = settings || cpGetSettings_();
  var chairEmail = String(s.CHAIR_EMAIL || '').trim().toLowerCase();
  var extraAdmins = cpParseEmailList_(s.ADDITIONAL_ADMIN_EMAILS);
  var isChair = Boolean(em && (em === chairEmail || extraAdmins.indexOf(em) !== -1));
  var coordPrefixes = [];
  if (em && em === String(s.COORD_ARCHY_EMAIL || '').trim().toLowerCase()) coordPrefixes.push('ARCHY');
  if (em && em === String(s.COORD_BIOA_EMAIL || '').trim().toLowerCase()) coordPrefixes.push('BIO A');
  if (em && em === String(s.COORD_ANTH_EMAIL || '').trim().toLowerCase()) coordPrefixes.push('ANTH');
  return {
    email: em,
    isChair: isChair,
    isCoordinator: coordPrefixes.length > 0,
    coordPrefixes: coordPrefixes,
    isStaff: isChair || coordPrefixes.length > 0
  };
}

function cpCanViewProposal_(row, userRole) {
  if (!row || !userRole || !userRole.email) return false;
  if (userRole.isChair) return true;
  if (String(row.Submitter_Email || '').trim().toLowerCase() === userRole.email) return true;
  var pre = String(row.Course_Prefix || row.Subdiscipline || '').trim().toUpperCase();
  if (userRole.coordPrefixes.indexOf(pre) !== -1 && String(row.Status || '') !== CP_CONFIG.STATUSES.DRAFT) return true;
  return false;
}

function cpEffectiveReviewRole_(row, userRole) {
  if (!row || !userRole) return 'NONE';
  if (userRole.isChair) return 'CHAIR';
  var pre = String(row.Course_Prefix || row.Subdiscipline || '').trim().toUpperCase();
  if (userRole.coordPrefixes.indexOf(pre) !== -1 && String(row.Status || '') !== CP_CONFIG.STATUSES.DRAFT) return 'COORDINATOR';
  if (String(row.Submitter_Email || '').trim().toLowerCase() === userRole.email) return 'INSTRUCTOR';
  return 'NONE';
}

function cpNextProposalId_(existingRows) {
  var yr = new Date().getFullYear();
  var maxSeq = 0;
  var re = new RegExp('^CP-' + yr + '-(\\d+)$');
  (existingRows || []).forEach(function (r) {
    var m = String(r.Proposal_ID || '').match(re);
    if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10));
  });
  return 'CP-' + yr + '-' + String(maxSeq + 1).padStart(3, '0');
}

function cpArchiveSyllabus_(fileObj, proposalId, prefix, number, versionNum, settings, shareEmails) {
  var check = cpValidateSyllabusFile_(fileObj);
  if (!check.ok) throw new Error(check.error);
  var archiveName = cpBuildSyllabusArchiveName_(prefix, number, versionNum, check.safeBaseName);
  var folderId = String((settings && settings.ARCHIVE_FOLDER_ID) || CP_CONFIG.ARCHIVE_FOLDER_ID || '').trim();
  if (!folderId) {
    try { folderId = cpEnsureArchiveFolder_(settings); } catch (_) {}
  }
  var bytes = Utilities.base64Decode(check.base64);
  var blob = Utilities.newBlob(bytes, check.mimeType, archiveName);
  var file;
  if (folderId) {
    var parent = DriveApp.getFolderById(folderId);
    var subIt = parent.getFoldersByName(proposalId);
    var sub = subIt.hasNext() ? subIt.next() : parent.createFolder(proposalId);
    file = sub.createFile(blob);
  } else {
    file = DriveApp.createFile(blob);
  }
  try { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (_) {}
  (shareEmails || []).forEach(function (em) {
    var clean = String(em || '').trim().toLowerCase();
    if (/^[a-z0-9._%+-]+@uw\.edu$/i.test(clean)) {
      try { file.addViewer(clean); } catch (_) {}
    }
  });
  return {
    fileId: file.getId(),
    fileName: archiveName,
    fileUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(file.getId()) + '/view'
  };
}

function cpSafeJsonParse_(raw, fallback) {
  try { return raw ? JSON.parse(String(raw)) : fallback; } catch (_) { return fallback; }
}

function cpGuessNameFromEmail_(email) {
  var local = String(email || '').split('@')[0] || '';
  return local.replace(/[._-]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }).trim() || email;
}

function cpProposalUrl_(settings, view, id) {
  var base = String((settings && settings.APP_URL) || CP_CONFIG.APP_URL || '').trim().replace(/\/+$/, '');
  var qs = '?view=' + encodeURIComponent(view) + (id ? ('&id=' + encodeURIComponent(id)) : '');
  return base ? (base + qs) : qs;
}

function getProposalFormData(proposalId) {
  var email = cpAssertUwUser_();
  var settings = cpGetSettings_();
  var role = cpResolveUserRole_(email, settings);
  var existing = null;
  var payload = null;
  var revisions = [];

  if (proposalId) {
    var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
    var row = rows.find(function (r) { return String(r.Proposal_ID || '').trim() === String(proposalId).trim(); });
    if (!row) throw new Error('Proposal "' + proposalId + '" was not found.');
    if (!cpCanViewProposal_(row, role)) throw new Error('You do not have permission to open this proposal.');
    var isOwner = String(row.Submitter_Email || '').trim().toLowerCase() === email;
    if (!isOwner && !role.isChair) {
      throw new Error('Only the submitting instructor can edit their draft or revision in the application form.');
    }
    if (row.Status !== CP_CONFIG.STATUSES.DRAFT && row.Status !== CP_CONFIG.STATUSES.REVISIONS_REQUESTED) {
      throw new Error('This proposal is currently in "' + (CP_CONFIG.STATUS_LABELS[row.Status] || row.Status) + '" and cannot be edited here. Open the review view to inspect its status.');
    }
    existing = row;
    payload = cpNormalizePayload_(cpSafeJsonParse_(row.Payload_JSON, {}));
    revisions = cpReadTabObjects_(CP_CONFIG.TABS.REVISIONS)
      .filter(function (rv) { return String(rv.Proposal_ID || '').trim() === row.Proposal_ID; })
      .sort(function (a, b) { return Number(b.Version_Num || 0) - Number(a.Version_Num || 0); })
      .slice(0, 5);
  }

  return {
    viewerEmail: email,
    viewerName: cpGuessNameFromEmail_(email),
    role: role,
    safeMode: cpIsSafeMode_(settings),
    aiEnabled: Boolean(typeof cpGetGeminiApiKey_ === 'function' && cpGetGeminiApiKey_()),
    appUrl: settings.APP_URL || '',
    syllabusTemplateUrl: settings.SYLLABUS_TEMPLATE_URL || CP_CONFIG.DEFAULT_SETTINGS.SYLLABUS_TEMPLATE_URL,
    chairName: settings.CHAIR_NAME || 'Curriculum Committee Chair',
    chairEmail: settings.CHAIR_EMAIL || 'bmarwick@uw.edu',
    coordinators: {
      ARCHY: cpCoordinatorForPrefix_('ARCHY', settings),
      'BIO A': cpCoordinatorForPrefix_('BIO A', settings),
      ANTH: cpCoordinatorForPrefix_('ANTH', settings)
    },
    existingProposal: existing ? {
      Proposal_ID: existing.Proposal_ID,
      Status: existing.Status,
      Status_Label: CP_CONFIG.STATUS_LABELS[existing.Status] || existing.Status,
      Current_Version: Number(existing.Current_Version || 1),
      Last_Action_By: existing.Last_Action_By || '',
      Last_Action_Note: existing.Last_Action_Note || '',
      Latest_Syllabus_File_ID: existing.Latest_Syllabus_File_ID || '',
      Latest_Syllabus_Name: existing.Latest_Syllabus_Name || '',
      Latest_Syllabus_Url: existing.Latest_Syllabus_Url || '',
      Updated_At: existing.Updated_At || ''
    } : null,
    payload: payload,
    recentRevisions: revisions
  };
}

function saveProposalDraft(rawReq) {
  var email = cpAssertUwUser_();
  var req = rawReq || {};
  return cpWithLock_(function () {
    var settings = cpGetSettings_();
    var role = cpResolveUserRole_(email, settings);
    var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
    var existing = req.proposalId
      ? rows.find(function (r) { return String(r.Proposal_ID || '').trim() === String(req.proposalId).trim(); })
      : null;

    if (existing) {
      var isOwner = String(existing.Submitter_Email || '').trim().toLowerCase() === email;
      if (!isOwner && !role.isChair) throw new Error('You cannot modify another instructor\'s draft.');
      if (existing.Status !== CP_CONFIG.STATUSES.DRAFT && existing.Status !== CP_CONFIG.STATUSES.REVISIONS_REQUESTED) {
        throw new Error('This proposal has already been submitted and cannot be overwritten as a draft.');
      }
    }

    var check = cpValidateProposal_(req.payload || {}, { isDraft: true, hasSyllabus: Boolean(req.syllabusFile || (existing && existing.Latest_Syllabus_File_ID)) });
    if (!check.ok) {
      throw new Error(check.errors.map(function (e) { return e.message; }).join(' '));
    }

    var p = check.normalized;
    var now = new Date().toISOString();
    var proposalId = existing ? existing.Proposal_ID : cpNextProposalId_(rows);
    var versionNum = existing ? Number(existing.Current_Version || 1) : 1;
    var coord = cpCoordinatorForPrefix_(p.coursePrefix, settings);

    var sylId = existing ? String(existing.Latest_Syllabus_File_ID || '') : '';
    var sylName = existing ? String(existing.Latest_Syllabus_Name || '') : '';
    var sylUrl = existing ? String(existing.Latest_Syllabus_Url || '') : '';
    if (req.syllabusFile && req.syllabusFile.data) {
      var archived = cpArchiveSyllabus_(
        req.syllabusFile, proposalId, p.coursePrefix, p.courseNumber, versionNum, settings,
        [email, coord.email, settings.CHAIR_EMAIL]
      );
      sylId = archived.fileId;
      sylName = archived.fileName;
      sylUrl = archived.fileUrl;
      p.syllabusFileName = sylName;
    } else if (sylName) {
      p.syllabusFileName = sylName;
    }

    var record = {
      Proposal_ID: proposalId,
      Status: existing ? existing.Status : CP_CONFIG.STATUSES.DRAFT,
      Current_Version: versionNum,
      Subdiscipline: p.coursePrefix,
      Course_Prefix: p.coursePrefix,
      Course_Number: p.courseNumber,
      Course_Title: p.courseTitle,
      Application_Type: p.applicationType,
      Effective_Quarter: p.effectiveQuarter,
      Submitter_Email: existing ? existing.Submitter_Email : email,
      Submitter_Name: existing ? existing.Submitter_Name : (cpStr_(req.submitterName) || cpGuessNameFromEmail_(email)),
      Assigned_Coordinator_Email: coord.email,
      Created_At: existing ? existing.Created_At : now,
      Submitted_At: existing ? existing.Submitted_At : '',
      Updated_At: now,
      Last_Action_By: email,
      Last_Action_Note: existing ? existing.Last_Action_Note : 'Draft saved',
      Latest_Syllabus_File_ID: sylId,
      Latest_Syllabus_Name: sylName,
      Latest_Syllabus_Url: sylUrl,
      Payload_JSON: JSON.stringify(p)
    };

    if (existing) {
      cpUpdateTabRowByKey_(CP_CONFIG.TABS.PROPOSALS, 'Proposal_ID', proposalId, record);
    } else {
      cpAppendTabObject_(CP_CONFIG.TABS.PROPOSALS, record);
    }

    return {
      ok: true,
      proposalId: proposalId,
      status: record.Status,
      savedAt: now,
      syllabus: { fileId: sylId, fileName: sylName, fileUrl: sylUrl }
    };
  });
}

function deleteProposalDraft(proposalId) {
  var email = cpAssertUwUser_();
  var pid = String(proposalId || '').trim();
  if (!pid) throw new Error('Missing Proposal ID.');
  return cpWithLock_(function () {
    var settings = cpGetSettings_();
    var role = cpResolveUserRole_(email, settings);
    var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
    var row = rows.find(function (r) { return String(r.Proposal_ID || '').trim() === pid; });
    if (!row) throw new Error('Draft "' + pid + '" was not found.');

    var isOwner = String(row.Submitter_Email || '').trim().toLowerCase() === email;
    if (!isOwner && !role.isChair) {
      throw new Error('You can only delete your own drafts.');
    }
    if (String(row.Status || '') !== CP_CONFIG.STATUSES.DRAFT) {
      throw new Error('Only unsubmitted drafts can be deleted. Submitted proposals can be withdrawn from the Review page.');
    }

    var fileId = String(row.Latest_Syllabus_File_ID || '').trim();
    if (fileId && typeof DriveApp !== 'undefined' && DriveApp.getFileById) {
      try { DriveApp.getFileById(fileId).setTrashed(true); } catch (_) {}
    }

    cpDeleteTabRowsByKey_(CP_CONFIG.TABS.PROPOSALS, 'Proposal_ID', pid);
    cpDeleteTabRowsByKey_(CP_CONFIG.TABS.REVISIONS, 'Proposal_ID', pid);
    cpAudit_(email, 'DRAFT_DELETED', pid, CP_CONFIG.STATUSES.DRAFT, 'DELETED', {
      prefix: row.Course_Prefix || '',
      number: row.Course_Number || '',
      title: row.Course_Title || ''
    });
    return { ok: true, proposalId: pid };
  });
}

function submitProposal(rawReq) {
  var email = cpAssertUwUser_();
  var req = rawReq || {};
  return cpWithLock_(function () {
    var settings = cpGetSettings_();
    var role = cpResolveUserRole_(email, settings);
    var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
    var existing = req.proposalId
      ? rows.find(function (r) { return String(r.Proposal_ID || '').trim() === String(req.proposalId).trim(); })
      : null;

    if (existing) {
      var isOwner = String(existing.Submitter_Email || '').trim().toLowerCase() === email;
      if (!isOwner && !role.isChair) throw new Error('You cannot submit another instructor\'s proposal.');
      if (existing.Status !== CP_CONFIG.STATUSES.DRAFT && existing.Status !== CP_CONFIG.STATUSES.REVISIONS_REQUESTED) {
        throw new Error('This proposal is already under review (' + (CP_CONFIG.STATUS_LABELS[existing.Status] || existing.Status) + ').');
      }
    }

    var hasSyl = Boolean((req.syllabusFile && req.syllabusFile.data) || (existing && existing.Latest_Syllabus_File_ID));
    var check = cpValidateProposal_(req.payload || {}, { isDraft: false, hasSyllabus: hasSyl });
    if (!check.ok) {
      return { ok: false, errors: check.errors, warnings: check.warnings };
    }

    var p = check.normalized;
    var now = new Date().toISOString();
    var proposalId = existing ? existing.Proposal_ID : cpNextProposalId_(rows);
    var isResubmit = Boolean(existing && existing.Status === CP_CONFIG.STATUSES.REVISIONS_REQUESTED);
    var prevVersion = existing ? Number(existing.Current_Version || 0) : 0;
    var versionNum = isResubmit ? (prevVersion + 1) : Math.max(1, prevVersion);
    var beforePayload = existing ? cpSafeJsonParse_(existing.Payload_JSON, null) : null;
    var coord = cpCoordinatorForPrefix_(p.coursePrefix, settings);

    var sylId = existing ? String(existing.Latest_Syllabus_File_ID || '') : '';
    var sylName = existing ? String(existing.Latest_Syllabus_Name || '') : '';
    var sylUrl = existing ? String(existing.Latest_Syllabus_Url || '') : '';
    if (req.syllabusFile && req.syllabusFile.data) {
      var archived = cpArchiveSyllabus_(
        req.syllabusFile, proposalId, p.coursePrefix, p.courseNumber, versionNum, settings,
        [email, coord.email, settings.CHAIR_EMAIL]
      );
      sylId = archived.fileId;
      sylName = archived.fileName;
      sylUrl = archived.fileUrl;
      p.syllabusFileName = sylName;
    } else if (sylName) {
      p.syllabusFileName = sylName;
    }

    var diffs = isResubmit && beforePayload ? cpDiffPayloads_(beforePayload, p) : [];
    var submitterName = existing ? existing.Submitter_Name : (cpStr_(req.submitterName) || cpGuessNameFromEmail_(email));
    var revisionNote = cpStr_(req.revisionNote) || (isResubmit ? 'Instructor revised and resubmitted proposal.' : 'Initial instructor submission.');

    var record = {
      Proposal_ID: proposalId,
      Status: CP_CONFIG.STATUSES.SUBDISCIPLINE_REVIEW,
      Current_Version: versionNum,
      Subdiscipline: p.coursePrefix,
      Course_Prefix: p.coursePrefix,
      Course_Number: p.courseNumber,
      Course_Title: p.courseTitle,
      Application_Type: p.applicationType,
      Effective_Quarter: p.effectiveQuarter,
      Submitter_Email: existing ? existing.Submitter_Email : email,
      Submitter_Name: submitterName,
      Assigned_Coordinator_Email: coord.email,
      Created_At: existing ? existing.Created_At : now,
      Submitted_At: (existing && existing.Submitted_At) ? existing.Submitted_At : now,
      Updated_At: now,
      Last_Action_By: email,
      Last_Action_Note: revisionNote,
      Latest_Syllabus_File_ID: sylId,
      Latest_Syllabus_Name: sylName,
      Latest_Syllabus_Url: sylUrl,
      Reminder_Count: 0,
      Last_Reminded_At: '',
      Payload_JSON: JSON.stringify(p)
    };

    if (existing) {
      cpUpdateTabRowByKey_(CP_CONFIG.TABS.PROPOSALS, 'Proposal_ID', proposalId, record);
    } else {
      cpAppendTabObject_(CP_CONFIG.TABS.PROPOSALS, record);
    }

    cpAppendTabObject_(CP_CONFIG.TABS.REVISIONS, {
      Revision_ID: proposalId + '-v' + versionNum + '-' + Date.now(),
      Proposal_ID: proposalId,
      Version_Num: versionNum,
      Timestamp: now,
      Actor_Email: email,
      Actor_Role: 'INSTRUCTOR',
      Action: isResubmit ? 'RESUBMIT' : 'SUBMIT',
      Comment: revisionNote,
      Changed_Fields_JSON: JSON.stringify(diffs),
      Payload_JSON: JSON.stringify(p),
      Syllabus_File_ID: sylId,
      Syllabus_Name: sylName
    });

    cpAudit_(email, isResubmit ? 'PROPOSAL_RESUBMIT' : 'PROPOSAL_SUBMIT', proposalId, existing ? existing.Status : 'NEW', CP_CONFIG.STATUSES.SUBDISCIPLINE_REVIEW, {
      course: p.coursePrefix + ' ' + p.courseNumber,
      coordinator: coord.email,
      version: versionNum
    });

    // Notify assigned Sub-Discipline Coordinator (and CC instructor for confirmation)
    var courseLabel = p.coursePrefix + ' ' + p.courseNumber + ': ' + p.courseTitle;
    var reviewUrl = cpProposalUrl_(settings, 'review', proposalId);
    var emailRes = cpSendEmail_({
      settings: settings,
      proposalId: proposalId,
      event: isResubmit ? 'RESUBMIT_TO_COORDINATOR' : 'SUBMIT_TO_COORDINATOR',
      to: coord.email,
      cc: email,
      greeting: coord.name,
      subject: (isResubmit ? 'Revised ' : 'New ') + p.coursePrefix + ' ' + p.courseNumber + ' proposal ready for ' + p.coursePrefix + ' review',
      paragraphs: [
        submitterName + ' (' + email + ') has ' + (isResubmit ? 'revised and resubmitted' : 'submitted') + ' a ' + p.applicationType.toLowerCase() + ' for ' + courseLabel + ' (target quarter: ' + p.effectiveQuarter + ').',
        'As the ' + p.coursePrefix + ' Sub-Discipline Curriculum Coordinator, please review the proposal and syllabus. You can approve and forward it to the Curriculum Committee Chair, edit any fields directly (with full revision history), or return it to the instructor for revisions.'
      ],
      noteBox: isResubmit ? revisionNote : '',
      diffs: diffs,
      ctaLabel: 'Review ' + p.coursePrefix + ' ' + p.courseNumber + ' Proposal',
      ctaUrl: reviewUrl
    });

    return {
      ok: true,
      proposalId: proposalId,
      status: record.Status,
      statusLabel: CP_CONFIG.STATUS_LABELS[record.Status],
      version: versionNum,
      coordinatorName: coord.name,
      coordinatorEmail: coord.email,
      reviewUrl: reviewUrl,
      safeMode: cpIsSafeMode_(settings),
      emailSent: emailRes.sent,
      warnings: check.warnings
    };
  });
}

function getMyProposalsData() {
  var email = cpAssertUwUser_();
  var settings = cpGetSettings_();
  var role = cpResolveUserRole_(email, settings);
  var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS)
    .filter(function (r) { return String(r.Submitter_Email || '').trim().toLowerCase() === email; })
    .sort(function (a, b) { return String(b.Updated_At || '').localeCompare(String(a.Updated_At || '')); });
  var revRows = cpReadTabObjects_(CP_CONFIG.TABS.REVISIONS);
  var revsByProp = {};
  revRows.forEach(function (rv) {
    var pid = String(rv.Proposal_ID || '').trim();
    if (!revsByProp[pid]) revsByProp[pid] = [];
    revsByProp[pid].push(rv);
  });

  var items = rows.map(function (r) {
    var pRevs = (revsByProp[r.Proposal_ID] || []).sort(function (a, b) { return Number(b.Version_Num || 0) - Number(a.Version_Num || 0); });
    var latestDiffs = pRevs.length ? cpSafeJsonParse_(pRevs[0].Changed_Fields_JSON, []) : [];
    return {
      Proposal_ID: r.Proposal_ID,
      Status: r.Status,
      Status_Label: CP_CONFIG.STATUS_LABELS[r.Status] || r.Status,
      Current_Version: Number(r.Current_Version || 1),
      Course_Prefix: r.Course_Prefix,
      Course_Number: r.Course_Number,
      Course_Title: r.Course_Title,
      Application_Type: r.Application_Type,
      Effective_Quarter: r.Effective_Quarter,
      Assigned_Coordinator_Email: r.Assigned_Coordinator_Email,
      Updated_At: r.Updated_At,
      Submitted_At: r.Submitted_At,
      Last_Action_By: r.Last_Action_By,
      Last_Action_Note: r.Last_Action_Note,
      Latest_Syllabus_Name: r.Latest_Syllabus_Name,
      Latest_Syllabus_Url: r.Latest_Syllabus_Url,
      canEdit: r.Status === CP_CONFIG.STATUSES.DRAFT || r.Status === CP_CONFIG.STATUSES.REVISIONS_REQUESTED,
      latestDiffCount: Array.isArray(latestDiffs) ? latestDiffs.length : 0
    };
  });

  return {
    viewerEmail: email,
    role: role,
    safeMode: cpIsSafeMode_(settings),
    aiEnabled: Boolean(typeof cpGetGeminiApiKey_ === 'function' && cpGetGeminiApiKey_()),
    appUrl: settings.APP_URL || '',
    proposals: items
  };
}

function getReviewProposalData(proposalId) {
  var email = cpAssertUwUser_();
  var settings = cpGetSettings_();
  var role = cpResolveUserRole_(email, settings);
  var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
  var row = rows.find(function (r) { return String(r.Proposal_ID || '').trim() === String(proposalId || '').trim(); });
  if (!row) throw new Error('Proposal "' + proposalId + '" was not found.');
  if (!cpCanViewProposal_(row, role)) {
    throw new Error('You do not have permission to view this proposal. Only the submitting instructor, the assigned sub-discipline coordinator, and the Curriculum Committee Chair can access it.');
  }

  var effRole = cpEffectiveReviewRole_(row, role);
  var payload = cpNormalizePayload_(cpSafeJsonParse_(row.Payload_JSON, {}));
  var revisions = cpReadTabObjects_(CP_CONFIG.TABS.REVISIONS)
    .filter(function (rv) { return String(rv.Proposal_ID || '').trim() === row.Proposal_ID; })
    .sort(function (a, b) { return Number(b.Version_Num || 0) - Number(a.Version_Num || 0); })
    .map(function (rv) {
      return {
        Revision_ID: rv.Revision_ID,
        Version_Num: Number(rv.Version_Num || 1),
        Timestamp: rv.Timestamp,
        Actor_Email: rv.Actor_Email,
        Actor_Role: rv.Actor_Role,
        Action: rv.Action,
        Comment: rv.Comment,
        diffs: cpSafeJsonParse_(rv.Changed_Fields_JSON, []),
        Syllabus_Name: rv.Syllabus_Name || '',
        Syllabus_Url: rv.Syllabus_File_ID ? ('https://drive.google.com/file/d/' + encodeURIComponent(rv.Syllabus_File_ID) + '/view') : ''
      };
    });

  return {
    viewerEmail: email,
    role: role,
    effectiveRole: effRole,
    allowedActions: cpAllowedActions_(row.Status, effRole),
    safeMode: cpIsSafeMode_(settings),
    appUrl: settings.APP_URL || '',
    chairName: settings.CHAIR_NAME || 'Curriculum Chair',
    chairEmail: settings.CHAIR_EMAIL || '',
    coordinator: cpCoordinatorForPrefix_(row.Course_Prefix, settings),
    proposal: {
      Proposal_ID: row.Proposal_ID,
      Status: row.Status,
      Status_Label: CP_CONFIG.STATUS_LABELS[row.Status] || row.Status,
      Current_Version: Number(row.Current_Version || 1),
      Course_Prefix: row.Course_Prefix,
      Course_Number: row.Course_Number,
      Course_Title: row.Course_Title,
      Application_Type: row.Application_Type,
      Effective_Quarter: row.Effective_Quarter,
      Submitter_Email: row.Submitter_Email,
      Submitter_Name: row.Submitter_Name,
      Assigned_Coordinator_Email: row.Assigned_Coordinator_Email,
      Created_At: row.Created_At,
      Submitted_At: row.Submitted_At,
      Updated_At: row.Updated_At,
      Last_Action_By: row.Last_Action_By,
      Last_Action_Note: row.Last_Action_Note,
      Latest_Syllabus_File_ID: row.Latest_Syllabus_File_ID,
      Latest_Syllabus_Name: row.Latest_Syllabus_Name,
      Latest_Syllabus_Url: row.Latest_Syllabus_Url
    },
    payload: payload,
    hoursSummary: cpComputeHoursSummary_(payload.hours, payload.creditType, payload.creditNumber),
    kualiSummary: cpFormatKualiSummary_(row, payload),
    revisions: revisions
  };
}

function reviewProposalAction(rawReq) {
  var email = cpAssertUwUser_();
  var req = rawReq || {};
  return cpWithLock_(function () {
    var settings = cpGetSettings_();
    var role = cpResolveUserRole_(email, settings);
    var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
    var row = rows.find(function (r) { return String(r.Proposal_ID || '').trim() === String(req.proposalId || '').trim(); });
    if (!row) throw new Error('Proposal not found.');

    var effRole = cpEffectiveReviewRole_(row, role);
    var action = String(req.action || '').trim().toUpperCase();
    var allowed = cpAllowedActions_(row.Status, effRole);
    if (allowed.indexOf(action) === -1) {
      throw new Error('Action "' + action + '" is not permitted for your role (' + effRole + ') in status "' + row.Status + '".');
    }

    var note = cpStr_(req.note);
    if (action === 'RETURN_FOR_REVISIONS' && !note) {
      throw new Error('Please include constructive feedback explaining what revisions are needed before returning the proposal.');
    }

    var beforeStatus = row.Status;
    var beforePayload = cpNormalizePayload_(cpSafeJsonParse_(row.Payload_JSON, {}));
    var afterPayload = beforePayload;
    var diffs = [];
    var newVersion = Number(row.Current_Version || 1);

    if (req.editedPayload && (action === 'COORDINATOR_EDIT' || action === 'CHAIR_EDIT' || action === 'APPROVE_TO_CHAIR')) {
      var vCheck = cpValidateProposal_(req.editedPayload, { isDraft: false, hasSyllabus: Boolean(row.Latest_Syllabus_File_ID) });
      if (!vCheck.ok) {
        return { ok: false, errors: vCheck.errors, warnings: vCheck.warnings };
      }
      afterPayload = vCheck.normalized;
      if (!afterPayload.syllabusFileName && row.Latest_Syllabus_Name) {
        afterPayload.syllabusFileName = row.Latest_Syllabus_Name;
      }
      diffs = cpDiffPayloads_(beforePayload, afterPayload);
      if (diffs.length > 0) newVersion++;
    }

    var S = CP_CONFIG.STATUSES;
    var nextStatus = beforeStatus;
    if (action === 'RETURN_FOR_REVISIONS') nextStatus = S.REVISIONS_REQUESTED;
    else if (action === 'APPROVE_TO_CHAIR') nextStatus = S.CHAIR_REVIEW;
    else if (action === 'ADVANCE_FACULTY_VOTE') nextStatus = S.FACULTY_VOTE;
    else if (action === 'MARK_SUBMITTED_UWCO') nextStatus = S.SUBMITTED_TO_UWCO;
    else if (action === 'MARK_APPROVED') nextStatus = S.APPROVED;
    else if (action === 'MARK_WITHDRAWN') nextStatus = S.WITHDRAWN;

    var now = new Date().toISOString();
    var coord = cpCoordinatorForPrefix_(afterPayload.coursePrefix || row.Course_Prefix, settings);
    var updates = {
      Status: nextStatus,
      Current_Version: newVersion,
      Subdiscipline: afterPayload.coursePrefix,
      Course_Prefix: afterPayload.coursePrefix,
      Course_Number: afterPayload.courseNumber,
      Course_Title: afterPayload.courseTitle,
      Effective_Quarter: afterPayload.effectiveQuarter,
      Assigned_Coordinator_Email: coord.email,
      Updated_At: now,
      Last_Action_By: email,
      Last_Action_Note: note || (diffs.length ? ('Updated ' + diffs.length + ' field(s).') : (CP_CONFIG.STATUS_LABELS[nextStatus] || action)),
      Payload_JSON: JSON.stringify(afterPayload)
    };
    if (nextStatus !== beforeStatus) {
      updates.Reminder_Count = 0;
      updates.Last_Reminded_At = '';
    }
    if (action === 'APPROVE_TO_CHAIR') updates.Coordinator_Approved_At = now;
    if (action === 'MARK_SUBMITTED_UWCO') updates.UWCO_Submitted_At = now;
    if (action === 'MARK_APPROVED' || action === 'ADVANCE_FACULTY_VOTE') updates.Chair_Decision_At = now;

    cpUpdateTabRowByKey_(CP_CONFIG.TABS.PROPOSALS, 'Proposal_ID', row.Proposal_ID, updates);

    cpAppendTabObject_(CP_CONFIG.TABS.REVISIONS, {
      Revision_ID: row.Proposal_ID + '-v' + newVersion + '-' + Date.now(),
      Proposal_ID: row.Proposal_ID,
      Version_Num: newVersion,
      Timestamp: now,
      Actor_Email: email,
      Actor_Role: effRole,
      Action: action,
      Comment: updates.Last_Action_Note,
      Changed_Fields_JSON: JSON.stringify(diffs),
      Payload_JSON: JSON.stringify(afterPayload),
      Syllabus_File_ID: row.Latest_Syllabus_File_ID || '',
      Syllabus_Name: row.Latest_Syllabus_Name || ''
    });

    cpAudit_(email, action, row.Proposal_ID, beforeStatus, nextStatus, {
      actorRole: effRole,
      diffCount: diffs.length,
      note: note
    });

    // Email routing per transition
    var courseLabel = afterPayload.coursePrefix + ' ' + afterPayload.courseNumber + ': ' + afterPayload.courseTitle;
    var reviewUrl = cpProposalUrl_(settings, 'review', row.Proposal_ID);
    var editUrl = cpProposalUrl_(settings, 'apply', row.Proposal_ID);
    var chairEmail = String(settings.CHAIR_EMAIL || '').trim();
    var chairName = String(settings.CHAIR_NAME || 'Curriculum Chair').trim();

    if (action === 'RETURN_FOR_REVISIONS') {
      cpSendEmail_({
        settings: settings,
        proposalId: row.Proposal_ID,
        event: 'RETURN_FOR_REVISIONS',
        to: row.Submitter_Email,
        cc: effRole === 'CHAIR' ? coord.email : '',
        greeting: row.Submitter_Name || cpGuessNameFromEmail_(row.Submitter_Email),
        subject: 'Revisions requested for ' + afterPayload.coursePrefix + ' ' + afterPayload.courseNumber,
        paragraphs: [
          'Your ' + afterPayload.applicationType.toLowerCase() + ' for ' + courseLabel + ' has been reviewed and returned with feedback so you can update it and resubmit.',
          'Open the link below to edit your pre-filled application and upload an updated syllabus if needed.'
        ],
        noteBox: note,
        ctaLabel: 'Revise & Resubmit ' + afterPayload.coursePrefix + ' ' + afterPayload.courseNumber,
        ctaUrl: editUrl
      });
    } else if (action === 'APPROVE_TO_CHAIR') {
      // Collect any prior coordinator edits made in this cycle so Chair & Instructor see the full diff
      var allRevs = cpReadTabObjects_(CP_CONFIG.TABS.REVISIONS)
        .filter(function (rv) { return String(rv.Proposal_ID || '').trim() === row.Proposal_ID && rv.Actor_Role === 'COORDINATOR'; });
      var combinedDiffs = diffs.slice();
      if (!combinedDiffs.length && allRevs.length) {
        var lastEdit = allRevs.slice().reverse().find(function (rv) { return rv.Action === 'COORDINATOR_EDIT'; });
        if (lastEdit) combinedDiffs = cpSafeJsonParse_(lastEdit.Changed_Fields_JSON, []);
      }
      cpSendEmail_({
        settings: settings,
        proposalId: row.Proposal_ID,
        event: 'APPROVE_TO_CHAIR',
        to: chairEmail,
        cc: row.Submitter_Email,
        greeting: chairName,
        subject: afterPayload.coursePrefix + ' ' + afterPayload.courseNumber + ' approved by ' + afterPayload.coursePrefix + ' Coordinator — ready for Committee Chair',
        paragraphs: [
          'The ' + afterPayload.coursePrefix + ' Sub-Discipline Curriculum Coordinator (' + email + ') has reviewed and approved the proposal for ' + courseLabel + ' (submitted by ' + row.Submitter_Name + ').',
          combinedDiffs.length
            ? 'The coordinator made ' + combinedDiffs.length + ' direct edit(s) summarized below; the submitting instructor is CC\'d for transparency.'
            : 'No direct edits were made by the coordinator; the submitting instructor is CC\'d for their records.'
        ],
        noteBox: note,
        diffs: combinedDiffs,
        ctaLabel: 'Open Proposal in Committee Queue',
        ctaUrl: reviewUrl
      });
    } else if (action === 'COORDINATOR_EDIT' && diffs.length) {
      cpSendEmail_({
        settings: settings,
        proposalId: row.Proposal_ID,
        event: 'COORDINATOR_EDIT_NOTICE',
        to: row.Submitter_Email,
        greeting: row.Submitter_Name || cpGuessNameFromEmail_(row.Submitter_Email),
        subject: 'Coordinator updated ' + afterPayload.coursePrefix + ' ' + afterPayload.courseNumber + ' during sub-discipline review',
        paragraphs: [
          'Your ' + afterPayload.coursePrefix + ' Sub-Discipline Curriculum Coordinator (' + email + ') saved ' + diffs.length + ' edit(s) to your proposal for ' + courseLabel + '. The full revision history is preserved and shown below.'
        ],
        noteBox: note,
        diffs: diffs,
        ctaLabel: 'View Updated Proposal & Revision History',
        ctaUrl: reviewUrl
      });
    } else if (action === 'ADVANCE_FACULTY_VOTE' || action === 'MARK_SUBMITTED_UWCO' || action === 'MARK_APPROVED') {
      var stageMsg = action === 'ADVANCE_FACULTY_VOTE'
        ? 'has been approved by the Anthropology Curriculum Committee and scheduled for an Anthropology faculty vote.'
        : (action === 'MARK_SUBMITTED_UWCO'
          ? 'has passed departmental review and been submitted to the UW Curriculum Office (Kuali CM).'
          : 'has been officially approved and archived.');
      cpSendEmail_({
        settings: settings,
        proposalId: row.Proposal_ID,
        event: action,
        to: row.Submitter_Email,
        cc: coord.email,
        greeting: row.Submitter_Name || cpGuessNameFromEmail_(row.Submitter_Email),
        subject: 'Status update for ' + afterPayload.coursePrefix + ' ' + afterPayload.courseNumber + ': ' + (CP_CONFIG.STATUS_LABELS[nextStatus] || nextStatus),
        paragraphs: [
          'Good news — your course proposal for ' + courseLabel + ' ' + stageMsg
        ],
        noteBox: note,
        ctaLabel: 'View Proposal Status',
        ctaUrl: reviewUrl
      });
    }

    return {
      ok: true,
      proposalId: row.Proposal_ID,
      status: nextStatus,
      statusLabel: CP_CONFIG.STATUS_LABELS[nextStatus] || nextStatus,
      version: newVersion,
      diffs: diffs
    };
  });
}

function getQueueData() {
  var email = cpAssertUwUser_();
  var settings = cpGetSettings_();
  var role = cpResolveUserRole_(email, settings);
  if (!role.isStaff) {
    throw new Error('Only Sub-Discipline Curriculum Coordinators and the Curriculum Committee Chair can open the Review Queue.');
  }
  var allRows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS)
    .filter(function (r) { return r.Status !== CP_CONFIG.STATUSES.DRAFT; });
  var visible = role.isChair
    ? allRows
    : allRows.filter(function (r) {
        return role.coordPrefixes.indexOf(String(r.Course_Prefix || r.Subdiscipline || '').trim().toUpperCase()) !== -1;
      });
  visible.sort(function (a, b) { return String(b.Updated_At || '').localeCompare(String(a.Updated_At || '')); });

  var counts = {
    total: visible.length,
    subdisciplineReview: 0,
    revisionsRequested: 0,
    chairReview: 0,
    facultyVote: 0,
    submittedUwco: 0,
    approved: 0
  };
  var items = visible.map(function (r) {
    if (r.Status === CP_CONFIG.STATUSES.SUBDISCIPLINE_REVIEW) counts.subdisciplineReview++;
    else if (r.Status === CP_CONFIG.STATUSES.REVISIONS_REQUESTED) counts.revisionsRequested++;
    else if (r.Status === CP_CONFIG.STATUSES.CHAIR_REVIEW) counts.chairReview++;
    else if (r.Status === CP_CONFIG.STATUSES.FACULTY_VOTE) counts.facultyVote++;
    else if (r.Status === CP_CONFIG.STATUSES.SUBMITTED_TO_UWCO) counts.submittedUwco++;
    else if (r.Status === CP_CONFIG.STATUSES.APPROVED) counts.approved++;
    return {
      Proposal_ID: r.Proposal_ID,
      Status: r.Status,
      Status_Label: CP_CONFIG.STATUS_LABELS[r.Status] || r.Status,
      Current_Version: Number(r.Current_Version || 1),
      Course_Prefix: r.Course_Prefix,
      Course_Number: r.Course_Number,
      Course_Title: r.Course_Title,
      Application_Type: r.Application_Type,
      Effective_Quarter: r.Effective_Quarter,
      Submitter_Name: r.Submitter_Name,
      Submitter_Email: r.Submitter_Email,
      Assigned_Coordinator_Email: r.Assigned_Coordinator_Email,
      Submitted_At: r.Submitted_At,
      Updated_At: r.Updated_At,
      Last_Action_By: r.Last_Action_By,
      Last_Action_Note: r.Last_Action_Note,
      Latest_Syllabus_Name: r.Latest_Syllabus_Name,
      Latest_Syllabus_Url: r.Latest_Syllabus_Url,
      Reminder_Count: Number(r.Reminder_Count || 0)
    };
  });

  return {
    viewerEmail: email,
    role: role,
    safeMode: cpIsSafeMode_(settings),
    aiEnabled: Boolean(typeof cpGetGeminiApiKey_ === 'function' && cpGetGeminiApiKey_()),
    appUrl: settings.APP_URL || '',
    counts: counts,
    proposals: items,
    settings: role.isChair ? settings : null
  };
}

function saveCourseProposalSettings(updates) {
  var email = cpAssertUwUser_();
  return cpWithLock_(function () {
    var settings = cpGetSettings_();
    var role = cpResolveUserRole_(email, settings);
    if (!role.isChair) throw new Error('Only the Curriculum Committee Chair can update Settings.');
    var allowedKeys = [
      'CHAIR_EMAIL', 'CHAIR_NAME',
      'COORD_ARCHY_EMAIL', 'COORD_ARCHY_NAME',
      'COORD_BIOA_EMAIL', 'COORD_BIOA_NAME',
      'COORD_ANTH_EMAIL', 'COORD_ANTH_NAME',
      'ADDITIONAL_ADMIN_EMAILS', 'SYLLABUS_TEMPLATE_URL',
      'SAFE_MODE', 'REMIND_COORD_DAYS', 'REMIND_INSTRUCTOR_DAYS',
      'REMIND_CHAIR_DAYS', 'MAX_REMINDERS'
    ];
    var clean = {};
    allowedKeys.forEach(function (k) {
      if (updates && Object.prototype.hasOwnProperty.call(updates, k)) {
        clean[k] = String(updates[k] == null ? '' : updates[k]).trim();
      }
    });
    if (clean.CHAIR_EMAIL && !/^[a-z0-9._%+-]+@uw\.edu$/i.test(clean.CHAIR_EMAIL)) {
      throw new Error('CHAIR_EMAIL must be a valid @uw.edu address.');
    }
    var saved = cpUpsertSettings_(clean);
    cpAudit_(email, 'SETTINGS_UPDATE', '', '', '', { keys: Object.keys(clean) });
    return { ok: true, settings: saved, safeMode: cpIsSafeMode_(saved) };
  });
}

function toggleCourseProposalSafeMode(enabled) {
  return saveCourseProposalSettings({ SAFE_MODE: enabled ? 'TRUE' : 'FALSE' });
}

function sendManualProposalReminder(proposalId) {
  var email = cpAssertUwUser_();
  return cpWithLock_(function () {
    var settings = cpGetSettings_();
    var role = cpResolveUserRole_(email, settings);
    if (!role.isStaff) throw new Error('Only coordinators or the Curriculum Chair can send reminders.');
    var rows = cpReadTabObjects_(CP_CONFIG.TABS.PROPOSALS);
    var row = rows.find(function (r) { return String(r.Proposal_ID || '').trim() === String(proposalId || '').trim(); });
    if (!row || !cpCanViewProposal_(row, role)) throw new Error('Proposal not found or not accessible.');

    var target = '';
    var targetName = '';
    var linkView = 'review';
    var promptMsg = '';
    var coord = cpCoordinatorForPrefix_(row.Course_Prefix, settings);

    if (row.Status === CP_CONFIG.STATUSES.SUBDISCIPLINE_REVIEW) {
      target = coord.email;
      targetName = coord.name;
      promptMsg = 'is waiting for ' + row.Course_Prefix + ' sub-discipline review.';
    } else if (row.Status === CP_CONFIG.STATUSES.REVISIONS_REQUESTED) {
      target = row.Submitter_Email;
      targetName = row.Submitter_Name || cpGuessNameFromEmail_(row.Submitter_Email);
      linkView = 'apply';
      promptMsg = 'is waiting for your revisions and resubmission.';
    } else if (row.Status === CP_CONFIG.STATUSES.CHAIR_REVIEW) {
      target = settings.CHAIR_EMAIL;
      targetName = settings.CHAIR_NAME || 'Curriculum Chair';
      promptMsg = 'is waiting for Curriculum Committee Chair review.';
    } else {
      throw new Error('Reminders apply only to proposals waiting in Sub-Discipline Review, Revisions Requested, or Chair Review.');
    }

    var res = cpSendEmail_({
      settings: settings,
      proposalId: row.Proposal_ID,
      event: 'MANUAL_REMINDER',
      to: target,
      greeting: targetName,
      subject: 'Gentle reminder: ' + row.Course_Prefix + ' ' + row.Course_Number + ' (' + row.Course_Title + ')',
      paragraphs: [
        'This is a friendly reminder that the course proposal for ' + row.Course_Prefix + ' ' + row.Course_Number + ': ' + row.Course_Title + ' ' + promptMsg
      ],
      ctaLabel: linkView === 'apply' ? 'Open & Revise Proposal' : 'Open Proposal for Review',
      ctaUrl: cpProposalUrl_(settings, linkView, row.Proposal_ID)
    });

    var now = new Date().toISOString();
    cpUpdateTabRowByKey_(CP_CONFIG.TABS.PROPOSALS, 'Proposal_ID', row.Proposal_ID, {
      Reminder_Count: Number(row.Reminder_Count || 0) + 1,
      Last_Reminded_At: now
    });
    cpAudit_(email, 'MANUAL_REMINDER', row.Proposal_ID, row.Status, row.Status, { recipient: target });
    return { ok: true, sent: res.sent, safeMode: res.safeMode, recipient: target };
  });
}

function submitCourseProposalIssueReport(payload) {
  var reporter = cpAssertUwUser_();
  var p = payload || {};
  var desc = cpStr_(p.description).slice(0, 2000);
  if (desc.length < 5) return { ok: false, error: 'Please write a short note describing what happened.' };
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      var cache = CacheService.getScriptCache();
      var rk = 'CP_ISSUE_' + reporter;
      var cnt = Number(cache.get(rk) || 0);
      if (cnt >= 5) return { ok: false, error: 'You have sent several issue reports recently. Please wait an hour or email the Curriculum Chair directly.' };
      cache.put(rk, String(cnt + 1), 3600);
    }
  } catch (_) {}

  var settings = cpGetSettings_();
  var chairEmail = String(settings.CHAIR_EMAIL || 'bmarwick@uw.edu').trim();
  cpAudit_(reporter, 'ISSUE_REPORT', '', '', '', { category: cpStr_(p.category), page: cpStr_(p.page) });
  try {
    GmailApp.sendEmail(
      chairEmail,
      '[Anthro Curriculum] Issue report from ' + reporter,
      'Reporter: ' + reporter + '\nPage: ' + cpStr_(p.page) + '\nCategory: ' + cpStr_(p.category) + '\n\n' + desc,
      { replyTo: reporter, name: 'UW Anthropology Curriculum Issue Report' }
    );
  } catch (err) {
    cpLog_('ERROR', 'submitCourseProposalIssueReport', err.message, { reporter: reporter });
  }
  return { ok: true };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cpCoordinatorForPrefix_: cpCoordinatorForPrefix_,
    cpResolveUserRole_: cpResolveUserRole_,
    cpCanViewProposal_: cpCanViewProposal_,
    cpEffectiveReviewRole_: cpEffectiveReviewRole_,
    cpNextProposalId_: cpNextProposalId_
  };
}
