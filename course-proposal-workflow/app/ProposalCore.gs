/**
 * ProposalCore.gs — Pure domain logic for UW Anthropology Course Proposals:
 *   - All 31-field validation (Kuali CM rules, character limits, & guard, 20-char abbrev title,
 *     Gen Ed max-2 AoI rule, credit-to-hours math, Learning Objectives opening line)
 *   - Coordinator/Chair direct-edit field-by-field diff engine
 *   - Strict role & state-machine transition rules
 *   - Syllabus file magic-byte / extension validation & archive filename builder
 *   - 1-click "Copy for UW Kuali CM" plain-text formatter
 *
 * Pure JS (zero Apps Script service calls) for fast local Node.js unit testing.
 */

function cpStr_(v) {
  return String(v == null ? '' : v).trim();
}

function cpNormArr_(v) {
  if (!Array.isArray(v)) return [];
  return v.map(function (x) { return cpStr_(x); }).filter(Boolean);
}

function cpParseCreditBounds_(creditType, creditNumber) {
  var raw = cpStr_(creditNumber);
  if (!raw) return null;
  var nums = (raw.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(function (n) { return !isNaN(n) && n >= 0; });
  if (!nums.length) return null;
  var minC = Math.min.apply(null, nums);
  var maxC = Math.max.apply(null, nums);
  return { min: minC, max: maxC, isSingle: minC === maxC };
}

function cpComputeHoursSummary_(hoursObj, creditType, creditNumber) {
  var h = (hoursObj && typeof hoursObj === 'object') ? hoursObj : {};
  var instructional = 0;
  var nonInstructional = 0;
  var breakdown = [];
  (CP_CONFIG.HOURS_ROWS || []).forEach(function (row) {
    var n = parseInt(h[row.key], 10);
    if (isNaN(n) || n < 0) n = 0;
    if (n > 40) n = 40;
    if (row.instructional) instructional += n;
    else nonInstructional += n;
    if (n > 0) breakdown.push(row.label + ': ' + n + ' hr/wk');
  });
  var total = instructional + nonInstructional;
  var bounds = cpParseCreditBounds_(creditType, creditNumber);
  var expectedMin = bounds ? Math.round(bounds.min * 3 * 10) / 10 : null;
  var expectedMax = bounds ? Math.round(bounds.max * 3 * 10) / 10 : null;
  var matches = null;
  var note = '';
  if (bounds) {
    if (bounds.isSingle) {
      matches = total === expectedMin;
      note = matches
        ? ('Matches UW Academic Credit Policy (' + bounds.min + ' credit' + (bounds.min === 1 ? '' : 's') + ' × 3 = ' + expectedMin + ' hrs/week).')
        : ('UW policy expects ' + expectedMin + ' total hrs/week for ' + bounds.min + ' credit' + (bounds.min === 1 ? '' : 's') + ' (currently ' + total + ' hrs/week).');
    } else {
      matches = total >= expectedMin && total <= expectedMax;
      note = matches
        ? ('Within UW policy range (' + expectedMin + '–' + expectedMax + ' hrs/week for ' + bounds.min + '–' + bounds.max + ' credits).')
        : ('UW policy expects ' + expectedMin + '–' + expectedMax + ' hrs/week for ' + bounds.min + '–' + bounds.max + ' credits (currently ' + total + ' hrs/week).');
    }
  }
  return {
    instructional: instructional,
    nonInstructional: nonInstructional,
    total: total,
    expectedMin: expectedMin,
    expectedMax: expectedMax,
    matches: matches,
    note: note,
    breakdown: breakdown
  };
}

function cpExtractEvalPercentSum_(text) {
  var s = cpStr_(text);
  if (!s) return null;
  var matches = s.match(/\b(\d{1,3}(?:\.\d+)?)\s*%/g);
  if (!matches || !matches.length) return null;
  var sum = 0;
  matches.forEach(function (m) {
    var v = parseFloat(m.replace('%', ''));
    if (!isNaN(v)) sum += v;
  });
  return Math.round(sum * 10) / 10;
}

function cpNormalizePayload_(raw) {
  var p = (raw && typeof raw === 'object') ? raw : {};
  var hoursIn = (p.hours && typeof p.hours === 'object') ? p.hours : {};
  var hours = {};
  (CP_CONFIG.HOURS_ROWS || []).forEach(function (row) {
    var n = parseInt(hoursIn[row.key], 10);
    hours[row.key] = (isNaN(n) || n < 0) ? 0 : Math.min(40, n);
  });
  return {
    applicationType: cpStr_(p.applicationType),
    subdisciplineCoord: cpStr_(p.subdisciplineCoord),
    coursePrefix: cpStr_(p.coursePrefix).toUpperCase(),
    courseNumber: cpStr_(p.courseNumber),
    courseTitle: cpStr_(p.courseTitle),
    abbrevTitle: cpStr_(p.abbrevTitle).toUpperCase(),
    effectiveQuarter: cpStr_(p.effectiveQuarter),
    catalogDescription: cpStr_(p.catalogDescription),
    recommendedPrep: cpStr_(p.recommendedPrep),
    prerequisites: cpStr_(p.prerequisites),
    corequisites: cpStr_(p.corequisites),
    genEd: cpNormArr_(p.genEd),
    anthroOptions: cpNormArr_(p.anthroOptions),
    studentTypes: cpNormArr_(p.studentTypes),
    anticipatedEnrollment: cpStr_(p.anticipatedEnrollment),
    justification: cpStr_(p.justification),
    genEdJustification: cpStr_(p.genEdJustification),
    accompaniments: cpStr_(p.accompaniments),
    curricularRelationships: cpStr_(p.curricularRelationships),
    creditType: cpStr_(p.creditType),
    creditNumber: cpStr_(p.creditNumber),
    creditComment: cpStr_(p.creditComment),
    repeatable: cpStr_(p.repeatable),
    hours: hours,
    additionalHoursInfo: cpStr_(p.additionalHoursInfo),
    evaluationDetails: cpStr_(p.evaluationDetails),
    deliveryMode: cpNormArr_(p.deliveryMode),
    gradingSystem: cpStr_(p.gradingSystem),
    learningObjectives: cpStr_(p.learningObjectives),
    religiousAck: Boolean(p.religiousAck),
    syllabusFileName: cpStr_(p.syllabusFileName)
  };
}

/**
 * Validates a proposal payload.
 * opts.isDraft = true relaxes required-field errors while preserving length/format rules.
 * opts.hasSyllabus = true when an existing or newly attached syllabus file is present.
 */
function cpValidateProposal_(rawPayload, opts) {
  var o = opts || {};
  var isDraft = Boolean(o.isDraft);
  var p = cpNormalizePayload_(rawPayload);
  var errors = [];
  var warnings = [];

  function addErr(field, msg) { errors.push({ field: field, message: msg }); }
  function addWarn(field, msg) { warnings.push({ field: field, message: msg }); }

  // Max length checks apply to BOTH drafts and submissions
  Object.keys(CP_CONFIG.MAX_LENGTHS).forEach(function (k) {
    var lim = CP_CONFIG.MAX_LENGTHS[k];
    var val = cpStr_(p[k]);
    if (val.length > lim) {
      addErr(k, (CP_CONFIG.FIELD_LABELS[k] || k) + ' exceeds the ' + lim + '-character limit (' + val.length + '/' + lim + ').');
    }
  });

  // Prefix check (if provided)
  if (p.coursePrefix && CP_CONFIG.PREFIXES.indexOf(p.coursePrefix) === -1) {
    addErr('coursePrefix', 'Course prefix must be ARCHY, BIO A, or ANTH.');
  }
  // Course title '&' rule
  if (p.courseTitle && p.courseTitle.indexOf('&') !== -1) {
    addErr('courseTitle', 'Do not use "&" in the Course Title — spell out "and" (UW Kuali CM requirement).');
  }
  // Abbreviated title space check (when multi-word long title)
  if (p.abbrevTitle && p.courseTitle && /\s/.test(p.courseTitle) && p.abbrevTitle.indexOf(' ') === -1 && p.abbrevTitle.length > 8) {
    addWarn('abbrevTitle', 'Abbreviated Transcript Title should include spaces between words (e.g., PRIN BIOLOGCL ANTH).');
  }

  // Gen Ed rules: None is mutually exclusive; max 2 Areas of Inquiry
  if (p.genEd.indexOf('None') !== -1 && p.genEd.length > 1) {
    addErr('genEd', 'Do not combine "None" with other General Education designations.');
  }
  var aoiSelected = p.genEd.filter(function (g) { return CP_CONFIG.OPTIONS.areasOfInquiry.indexOf(g) !== -1; });
  if (aoiSelected.length > 2) {
    addErr('genEd', 'A UW course may receive at most two Areas of Inquiry designations (A&H, SSc, NSc).');
  }

  if (isDraft) {
    return { ok: errors.length === 0, errors: errors, warnings: warnings, normalized: p };
  }

  // Full submission validation across all 31 questions
  if (!p.applicationType) addErr('applicationType', 'Select an application type.');
  if (!p.subdisciplineCoord) addErr('subdisciplineCoord', 'Confirm sub-disciplinary coordination.');
  if (!p.coursePrefix) addErr('coursePrefix', 'Select a course prefix (ARCHY, BIO A, or ANTH).');
  if (!p.courseNumber || !/^\d{3}[A-Z]?$/i.test(p.courseNumber)) addErr('courseNumber', 'Enter a valid 3-digit course number (e.g., 201).');
  if (!p.courseTitle) addErr('courseTitle', 'Enter a course title.');
  if (!p.abbrevTitle) addErr('abbrevTitle', 'Enter an abbreviated transcript title (max 20 characters).');
  if (!p.effectiveQuarter) addErr('effectiveQuarter', 'Enter the first effective quarter and year (e.g., Autumn 2027).');
  if (!p.catalogDescription) addErr('catalogDescription', 'Enter a Description for the Course Catalog (max 450 characters).');
  if (!p.prerequisites) addErr('prerequisites', 'Enter course prerequisites (or write "None").');
  if (!p.corequisites) addErr('corequisites', 'Enter corequisites (or write "None").');
  if (!p.genEd.length) addErr('genEd', 'Select at least one General Education option (or "None").');
  if (!p.anthroOptions.length) addErr('anthroOptions', 'Select at least one Anthropology Option (or "Not relevant to any option").');
  if (!p.studentTypes.length) addErr('studentTypes', 'Select at least one anticipated student type.');
  if (!p.anticipatedEnrollment) addErr('anticipatedEnrollment', 'Enter anticipated enrollment.');
  if (!p.justification) addErr('justification', 'Provide a justification for this new course or course change.');

  var wantsGenEd = p.genEd.some(function (g) { return g !== 'None'; });
  if (wantsGenEd && !p.genEdJustification) {
    addErr('genEdJustification', 'Provide a General Education Designation Justification for the requirement(s) selected in Step 2.');
  }

  if (!p.accompaniments) addErr('accompaniments', 'Indicate whether this proposal has accompanying proposals.');
  if (!p.creditType) addErr('creditType', 'Select a credit type (Fixed, Range, or Multiple).');
  if (!p.creditNumber) addErr('creditNumber', 'Enter the credit number.');
  if ((p.creditType === 'Range' || p.creditType === 'Multiple') && !p.creditComment) {
    addErr('creditComment', 'Explain how student effort scales across credits for Range or Multiple credit courses.');
  }
  if (!p.repeatable) addErr('repeatable', 'Indicate whether this course is repeatable for credit.');

  var hrs = cpComputeHoursSummary_(p.hours, p.creditType, p.creditNumber);
  if (hrs.total <= 0) {
    addErr('hours', 'Enter weekly instructional and non-instructional hours (must total greater than 0).');
  } else if (hrs.matches === false) {
    addWarn('hours', hrs.note);
  }

  if (!p.evaluationDetails) {
    addErr('evaluationDetails', 'Enter evaluation details with assignment names/types and exact grade percentages.');
  } else {
    var pctSum = cpExtractEvalPercentSum_(p.evaluationDetails);
    if (pctSum !== null && Math.abs(pctSum - 100) > 0.5) {
      addWarn('evaluationDetails', 'Grade percentages in Evaluation Details sum to ' + pctSum + '% (expected 100%).');
    }
  }

  if (!p.deliveryMode.length) addErr('deliveryMode', 'Select a delivery mode.');
  if (!p.gradingSystem) addErr('gradingSystem', 'Select a grading system.');
  if (!p.learningObjectives) {
    addErr('learningObjectives', 'Enter course learning objectives (max 2,000 characters).');
  } else if (p.learningObjectives.toLowerCase().indexOf(CP_CONFIG.LEARNING_OBJ_PREFIX.toLowerCase()) !== 0) {
    addErr('learningObjectives', 'Learning Objectives must begin with: "' + CP_CONFIG.LEARNING_OBJ_PREFIX + '"');
  }

  if (!p.religiousAck) {
    addErr('religiousAck', 'Confirm the Washington state Religious Accommodations acknowledgement.');
  }
  if (!o.hasSyllabus && !p.syllabusFileName) {
    addErr('syllabusFile', 'Upload your course syllabus (.pdf, .docx, or .doc).');
  }

  return { ok: errors.length === 0, errors: errors, warnings: warnings, normalized: p, hoursSummary: hrs };
}

function cpFormatFieldValForDiff_(key, val) {
  if (key === 'hours' && val && typeof val === 'object') {
    var parts = [];
    (CP_CONFIG.HOURS_ROWS || []).forEach(function (row) {
      var n = parseInt(val[row.key], 10) || 0;
      if (n > 0) parts.push(row.label + ': ' + n);
    });
    return parts.length ? parts.join(', ') : '0 hrs/wk';
  }
  if (Array.isArray(val)) return val.join(', ');
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return cpStr_(val);
}

function cpDiffPayloads_(beforeRaw, afterRaw) {
  var a = cpNormalizePayload_(beforeRaw);
  var b = cpNormalizePayload_(afterRaw);
  var diffs = [];
  Object.keys(CP_CONFIG.FIELD_LABELS).forEach(function (k) {
    var va = cpFormatFieldValForDiff_(k, a[k]);
    var vb = cpFormatFieldValForDiff_(k, b[k]);
    if (va !== vb) {
      diffs.push({
        key: k,
        label: CP_CONFIG.FIELD_LABELS[k] || k,
        before: va || '(blank)',
        after: vb || '(blank)'
      });
    }
  });
  return diffs;
}

function cpAllowedActions_(status, role) {
  var S = CP_CONFIG.STATUSES;
  var r = String(role || '').toUpperCase();
  if (r === 'COORDINATOR') {
    if (status === S.SUBDISCIPLINE_REVIEW) {
      return ['COORDINATOR_EDIT', 'RETURN_FOR_REVISIONS', 'APPROVE_TO_CHAIR'];
    }
    return [];
  }
  if (r === 'CHAIR') {
    if (status === S.SUBDISCIPLINE_REVIEW) {
      return ['CHAIR_EDIT', 'RETURN_FOR_REVISIONS', 'APPROVE_TO_CHAIR', 'ADVANCE_FACULTY_VOTE', 'MARK_SUBMITTED_UWCO', 'MARK_WITHDRAWN'];
    }
    if (status === S.CHAIR_REVIEW) {
      return ['CHAIR_EDIT', 'RETURN_FOR_REVISIONS', 'ADVANCE_FACULTY_VOTE', 'MARK_SUBMITTED_UWCO', 'MARK_APPROVED', 'MARK_WITHDRAWN'];
    }
    if (status === S.FACULTY_VOTE) {
      return ['CHAIR_EDIT', 'RETURN_FOR_REVISIONS', 'MARK_SUBMITTED_UWCO', 'MARK_APPROVED', 'MARK_WITHDRAWN'];
    }
    if (status === S.SUBMITTED_TO_UWCO) {
      return ['RETURN_FOR_REVISIONS', 'MARK_APPROVED', 'MARK_WITHDRAWN'];
    }
    if (status === S.REVISIONS_REQUESTED) {
      return ['CHAIR_EDIT', 'MARK_WITHDRAWN'];
    }
    return [];
  }
  if (r === 'INSTRUCTOR') {
    if (status === S.DRAFT || status === S.REVISIONS_REQUESTED) {
      return ['EDIT_AND_RESUBMIT', 'MARK_WITHDRAWN'];
    }
    if (status === S.SUBDISCIPLINE_REVIEW || status === S.CHAIR_REVIEW) {
      return ['MARK_WITHDRAWN'];
    }
  }
  return [];
}

function cpValidateSyllabusFile_(fileObj) {
  if (!fileObj || !fileObj.name || !fileObj.data) {
    return { ok: false, error: 'Please select a syllabus file to upload.' };
  }
  var name = cpStr_(fileObj.name);
  var dot = name.lastIndexOf('.');
  var ext = dot !== -1 ? name.slice(dot + 1).toLowerCase() : '';
  var allowed = { pdf: true, docx: true, doc: true };
  if (!allowed[ext]) {
    return { ok: false, error: 'Unsupported syllabus file type (.' + (ext || 'unknown') + '). Please upload a .docx, .pdf, or .doc file.' };
  }
  var b64 = String(fileObj.data || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  var approxBytes = Math.floor(b64.length * 0.75);
  if (approxBytes <= 0) return { ok: false, error: 'Uploaded syllabus file is empty.' };
  if (approxBytes > 10 * 1024 * 1024) {
    return { ok: false, error: 'Syllabus file exceeds the 10 MB limit. Please compress images or upload a smaller file.' };
  }
  // Magic-byte prefix check on base64 start
  if (ext === 'pdf' && b64.indexOf('JVBERi0') !== 0) {
    return { ok: false, error: 'This file has a .pdf extension but does not appear to be a valid PDF document.' };
  }
  if (ext === 'docx' && b64.indexOf('UEsDB') !== 0) {
    return { ok: false, error: 'This file has a .docx extension but does not appear to be a valid Word (.docx) document.' };
  }
  var mime = ext === 'pdf'
    ? 'application/pdf'
    : (ext === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/msword');
  return { ok: true, ext: ext, mimeType: mime, base64: b64, safeBaseName: name.replace(/[^A-Za-z0-9._-]+/g, '_') };
}

function cpBuildSyllabusArchiveName_(prefix, number, versionNum, safeBaseName) {
  var pre = cpStr_(prefix).replace(/\s+/g, '') || 'COURSE';
  var num = cpStr_(number).replace(/\s+/g, '') || '000';
  var v = Number(versionNum || 1);
  var clean = cpStr_(safeBaseName).replace(/[^A-Za-z0-9._-]+/g, '_') || ('syllabus.pdf');
  return pre + '_' + num + '_v' + v + '_' + clean;
}

function cpFormatKualiSummary_(proposalRow, rawPayload) {
  var p = cpNormalizePayload_(rawPayload);
  var hrs = cpComputeHoursSummary_(p.hours, p.creditType, p.creditNumber);
  var lines = [
    '=== UW KUALI CM COURSE APPLICATION SUMMARY ===',
    'Proposal ID: ' + cpStr_(proposalRow && proposalRow.Proposal_ID),
    'Status: ' + (CP_CONFIG.STATUS_LABELS[proposalRow && proposalRow.Status] || cpStr_(proposalRow && proposalRow.Status)),
    'Application Type: ' + p.applicationType,
    'Course Code: ' + p.coursePrefix + ' ' + p.courseNumber,
    'Course Long Title: ' + p.courseTitle,
    'Abbreviated Transcript Title (<=20): ' + p.abbrevTitle,
    'First Effective Quarter/Year: ' + p.effectiveQuarter,
    'Submitter: ' + cpStr_(proposalRow && proposalRow.Submitter_Name) + ' (' + cpStr_(proposalRow && proposalRow.Submitter_Email) + ')',
    '',
    '--- CATALOG & REQUIREMENTS ---',
    'Catalog Description: ' + p.catalogDescription,
    'Prerequisites: ' + (p.prerequisites || 'None'),
    'Corequisites: ' + (p.corequisites || 'None'),
    'Recommended Preparation: ' + (p.recommendedPrep || 'None'),
    'General Education: ' + (p.genEd.join(', ') || 'None'),
    'Anthropology Options: ' + (p.anthroOptions.join(', ') || 'None'),
    'Anticipated Student Type: ' + p.studentTypes.join(', '),
    'Anticipated Enrollment: ' + p.anticipatedEnrollment,
    '',
    '--- RATIONALE ---',
    'Justification: ' + p.justification
  ];
  if (p.genEdJustification) lines.push('General Education Justification: ' + p.genEdJustification);
  lines.push('Accompaniments: ' + p.accompaniments);
  if (p.curricularRelationships) lines.push('Curricular Relationships: ' + p.curricularRelationships);
  lines.push('');
  lines.push('--- CREDITS, HOURS & EVALUATION ---');
  lines.push('Credits: ' + p.creditType + ' — ' + p.creditNumber + (p.repeatable === 'Yes' ? ' (Repeatable)' : ' (Not repeatable)'));
  if (p.creditComment) lines.push('Variable Credit Comment: ' + p.creditComment);
  lines.push('Weekly Hours (' + hrs.total + ' total = ' + hrs.instructional + ' instructional + ' + hrs.nonInstructional + ' non-instructional): ' + (hrs.breakdown.join('; ') || 'None'));
  if (p.additionalHoursInfo) lines.push('Additional Hours Info: ' + p.additionalHoursInfo);
  lines.push('Delivery Mode: ' + p.deliveryMode.join(', '));
  lines.push('Grading System: ' + p.gradingSystem);
  lines.push('Evaluation Details: ' + p.evaluationDetails);
  lines.push('');
  lines.push('--- LEARNING OBJECTIVES ---');
  lines.push(p.learningObjectives);
  lines.push('');
  lines.push('Religious Accommodations Confirmed: ' + (p.religiousAck ? 'Yes' : 'No'));
  lines.push('Latest Syllabus: ' + (cpStr_(proposalRow && proposalRow.Latest_Syllabus_Name) || p.syllabusFileName || '(none)') +
    (cpStr_(proposalRow && proposalRow.Latest_Syllabus_Url) ? (' — ' + proposalRow.Latest_Syllabus_Url) : ''));
  return lines.join('\n');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cpNormalizePayload_: cpNormalizePayload_,
    cpComputeHoursSummary_: cpComputeHoursSummary_,
    cpExtractEvalPercentSum_: cpExtractEvalPercentSum_,
    cpValidateProposal_: cpValidateProposal_,
    cpDiffPayloads_: cpDiffPayloads_,
    cpAllowedActions_: cpAllowedActions_,
    cpValidateSyllabusFile_: cpValidateSyllabusFile_,
    cpBuildSyllabusArchiveName_: cpBuildSyllabusArchiveName_,
    cpFormatKualiSummary_: cpFormatKualiSummary_
  };
}
