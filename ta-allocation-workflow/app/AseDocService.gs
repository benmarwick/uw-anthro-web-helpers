/**
 * ASE Document Data Service
 *
 * Builds the live, searchable Part I + Part II ASE Document payload and
 * renders standardized subfield eligibility criteria dynamically from
 * `Criteria_Catalog` + `Course_Criteria_Map`.
 */

function lowestCourseNumber_(courseCodes) {
  let minNum = 9999;
  (courseCodes || []).forEach(function (code) {
    const matches = String(code || '').match(/\d{3}/g) || [];
    matches.forEach(function (m) {
      const n = parseInt(m, 10);
      if (!isNaN(n) && n < minNum) minNum = n;
    });
  });
  return minNum;
}

function renderCriterionLabel_(promptText, satisfiesCodes, relevantCodes) {
  const clauses = [];
  if (satisfiesCodes && satisfiesCodes.length) {
    clauses.push('satisfies requirements of ' + satisfiesCodes.join(', '));
  }
  if (relevantCodes && relevantCodes.length) {
    clauses.push('relevant to requirements of ' + relevantCodes.join(', '));
  }
  const suffix = clauses.length ? ' (' + clauses.join(', ') + ')' : '';
  const prompt = String(promptText || '').trim();
  if (/,\s*or$/i.test(prompt)) {
    return prompt.replace(/,\s*or$/i, '') + suffix + ', or';
  }
  return prompt + suffix;
}

function buildCriteriaBySubfield_(catalogRows, mapRows) {
  const satMap = {};
  const relMap = {};
  (mapRows || []).forEach(function (m) {
    const cid = String(m.Criterion_ID || '').trim();
    const code = String(m.Course_Code || '').trim();
    const strength = String(m.Strength || '').trim().toUpperCase();
    if (!cid || !code) return;
    if (strength === 'SATISFIES') {
      if (!satMap[cid]) satMap[cid] = [];
      if (satMap[cid].indexOf(code) === -1) satMap[cid].push(code);
    } else if (strength === 'RELEVANT') {
      if (!relMap[cid]) relMap[cid] = [];
      if (relMap[cid].indexOf(code) === -1) relMap[cid].push(code);
    }
  });

  const grouped = { ANTH: [], ARCHY: [], 'BIO A': [] };
  (catalogRows || []).forEach(function (row) {
    if (String(row.Active).toUpperCase() === 'FALSE') return;
    const sub = String(row.Subfield || '').trim();
    if (!grouped[sub]) grouped[sub] = [];
    const cid = String(row.Criterion_ID || '').trim();
    const sat = satMap[cid] || [];
    const rel = relMap[cid] || [];
    grouped[sub].push({
      criterionId: cid,
      subfield: sub,
      altGroupId: String(row.Alt_Group_ID || '').trim(),
      altOrder: Number(row.Alt_Order) || 0,
      promptText: String(row.Prompt_Text || '').trim(),
      satisfies: sat,
      relevant: rel,
      lowestCourseNum: lowestCourseNumber_(sat),
      renderedLabel: renderCriterionLabel_(row.Prompt_Text, sat, rel)
    });
  });

  Object.keys(grouped).forEach(function (sub) {
    grouped[sub].sort(function (a, b) {
      if (a.lowestCourseNum !== b.lowestCourseNum) return a.lowestCourseNum - b.lowestCourseNum;
      const gA = a.altGroupId || a.criterionId;
      const gB = b.altGroupId || b.criterionId;
      if (gA !== gB) return gA.localeCompare(gB);
      if (a.altOrder !== b.altOrder) return a.altOrder - b.altOrder;
      return a.criterionId.localeCompare(b.criterionId);
    });
  });

  return grouped;
}

/**
 * Normalizes an ASE Part I section reference (e.g., 'C.3', 'ASE C.3', 'Section D.2',
 * 'Pass 1B', 'I.B', 'A.4') into a stable HTML anchor ID such as 'ase-sec-c3'.
 */
function aseSectionAnchorId_(sectionCode) {
  let s = String(sectionCode || '').trim().toUpperCase();
  if (!s) return '';
  s = s.replace(/^(ASE|PART\s*I|SECTION|SEC\.?|CRITERION)\s*[-:.]?\s*/i, '').trim();
  if (/^(PASS\s*1B|1B|I\.?B)$/i.test(s)) return 'ase-sec-ib';
  s = s.replace(/^I[-.\s]+(?=[A-G]\b)/i, '');
  const m = s.match(/^([A-G])(?:\s*[.\-]\s*(\d+))?/i);
  if (m) {
    return 'ase-sec-' + m[1].toLowerCase() + (m[2] ? m[2] : '');
  }
  const slug = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug ? ('ase-sec-' + slug) : '';
}

/**
 * Detects an ASE Part I section key (e.g. 'A', 'A.4', 'B', 'C', 'C.1'..'C.5', 'D', 'D.1'..'D.4')
 * from explicit numbering or UW Anthropology Part I headings and clause phrasing.
 */
function detectPart1SectionKey_(text, contextSection) {
  const s = String(text || '').trim();
  if (!s) return '';

  // 1. Explicit section codes at the start of a heading or clause
  if (/^pass\s*1b\b|^part\s*i\.?b\b|^section\s*i\.?b\b/i.test(s)) return 'I.B';
  const explicitSub = s.match(/^(?:section\s+|criterion\s+|part\s*i[-.\s]+)?([A-G])\s*\.\s*(\d+)(?:\b|[:.)\s-])/i);
  if (explicitSub) return explicitSub[1].toUpperCase() + '.' + explicitSub[2];
  const explicitSec = s.match(/^(?:section\s+)?([A-G])\s*[.:]\s+[A-Z]/);
  if (explicitSec) return explicitSec[1].toUpperCase();

  // 2. Canonical UW Anthropology Part I major headings
  if (/^DEFINITIONS\b/i.test(s)) return 'A';
  if (/^MINIMUM ELIGIBILITY\b/i.test(s)) return 'B';
  if (/^AUTOMATIC RANKING CRITERIA FOR TEACHING ASSISTANTSHIPS\b/i.test(s)) return 'C';
  if (/^ADDITIONAL RANKING CRITERIA FOR TEACHING ASSISTANTSHIPS\b/i.test(s)) return 'D';
  if (/^SELECTION CRITERIA FOR PREDOCTORAL INSTRUCTORS\b/i.test(s)) return 'E';
  if (/^SUMMER QUARTER SELECTION CRITERIA\b/i.test(s)) return 'F';
  if (/^TEACHING EVALUATIONS\b/i.test(s)) return 'G';

  // 3. Canonical UW Anthropology Part I subclauses (handles stripped Google Doc list prefixes)
  const ctx = String(contextSection || '').toUpperCase();
  if ((!ctx || ctx === 'A') && /^Guaranteed Funding:/i.test(s)) return 'A.3';
  if ((!ctx || ctx === 'A') && /^Seniority:/i.test(s)) return 'A.4';
  if ((!ctx || ctx === 'B') && /Academic Notification or Alert/i.test(s)) return 'B.1';

  if (!ctx || ctx === 'C') {
    if (/^The student must meet the eligibility requirement\(s\) set to TA the course/i.test(s)) return 'C.1';
    if (/guaranteed support from the Department of Anthropology as part of a recruitment package/i.test(s)) return 'C.2';
    if (/not yet completed five\s*\(?5\)?\s*quarters/i.test(s)) return 'C.3';
    if (/five or fewer TAships.*progress through the program/i.test(s)) return 'C.4';
    if (/completed six\s*\(?6\)?\s*or more quarters/i.test(s)) return 'C.5';
  }

  if (!ctx || ctx === 'D') {
    if (/^Evidence of readiness to TA\b/i.test(s)) return 'D.1';
    if (/^Teaching excellence, as judged by student evaluations/i.test(s)) return 'D.2';
    if (/^Academic merit, as judged from the CV/i.test(s)) return 'D.3';
    if (/^Unofficial transcripts, as relevant to appointment to specific courses/i.test(s)) return 'D.4';
  }

  return '';
}

/**
 * Pure annotator attaching unique sectionKey and anchorId fields to Part I paragraphs.
 */
function annotatePart1Paragraphs_(paragraphs) {
  let currentMajor = '';
  const usedAnchors = {};
  return (paragraphs || []).map(function (p) {
    const item = typeof p === 'string' ? { heading: 'NORMAL', text: p } : Object.assign({}, p);
    const key = detectPart1SectionKey_(item.text, currentMajor);
    if (key && /^[A-G]$/.test(key)) currentMajor = key;
    else if (key && /^([A-G])\./.test(key)) currentMajor = key.charAt(0);

    let anchorId = key ? aseSectionAnchorId_(key) : '';
    if (anchorId && usedAnchors[anchorId]) {
      anchorId = '';
    } else if (anchorId) {
      usedAnchors[anchorId] = true;
    }
    item.sectionKey = anchorId ? key : '';
    item.anchorId = anchorId;
    return item;
  });
}

const ASE_PART1_CACHE_PREFIX_ = 'UW_ASE_PART1_V1_';
const ASE_PART1_CACHE_TTL_SEC_ = 900;

function readPart1DocText_(docId) {
  if (!docId) return { linked: false, url: '', paragraphs: [] };
  const cleanId = String(docId).trim();
  let cache = null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      cache = CacheService.getScriptCache();
    }
  } catch (_) { cache = null; }
  const cacheKey = ASE_PART1_CACHE_PREFIX_ + cleanId;
  if (cache) {
    try {
      const raw = cache.get(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.linked === true && Array.isArray(parsed.paragraphs)) {
          return parsed;
        }
      }
    } catch (_) {}
  }
  try {
    const doc = DocumentApp.openById(cleanId);
    const body = doc.getBody();
    const rawParagraphs = [];
    for (let i = 0; i < body.getNumChildren(); i++) {
      const child = body.getChild(i);
      const t = child.getType();
      if (t === DocumentApp.ElementType.PARAGRAPH) {
        const p = child.asParagraph();
        const text = p.getText().trim();
        if (text) {
          rawParagraphs.push({
            heading: String(p.getHeading()),
            text: text
          });
        }
      } else if (t === DocumentApp.ElementType.LIST_ITEM) {
        const li = child.asListItem();
        const text = li.getText().trim();
        if (text) {
          rawParagraphs.push({
            heading: 'LIST_ITEM',
            text: text
          });
        }
      }
    }
    const result = { linked: true, url: doc.getUrl(), paragraphs: annotatePart1Paragraphs_(rawParagraphs) };
    if (cache) {
      try {
        const serialized = JSON.stringify(result);
        if (serialized.length < 95000) cache.put(cacheKey, serialized, ASE_PART1_CACHE_TTL_SEC_);
      } catch (_) {}
    }
    return result;
  } catch (e) {
    return { linked: false, url: '', error: e.message, paragraphs: [] };
  }
}

/**
 * Wave AX Part 1: Lightweight ASE Part II data builder for callers that only need
 * courses, criteriaBySubfield, catalogRows, and links (StudentApp & FacultyUpdate)
 * without opening the Part I Google Doc via DocumentApp.openById or reading Cycle_Snapshots.
 */
function buildAsePart2Data_(settingsOpt) {
  const settings = settingsOpt || getSettings_();
  const courseRows = readTabObjects_(CONFIG.TABS.COURSES).filter(function (c) {
    return String(c.Active).toUpperCase() !== 'FALSE';
  });
  const catalogRows = readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG);
  const mapRows = readTabObjects_(CONFIG.TABS.COURSE_CRITERIA_MAP);
  const criteriaBySubfield = buildCriteriaBySubfield_(catalogRows, mapRows);

  // Reverse index: courseCode -> criteria list
  const courseCriteriaIndex = {};
  Object.keys(criteriaBySubfield).forEach(function (sub) {
    criteriaBySubfield[sub].forEach(function (cr) {
      cr.satisfies.forEach(function (code) {
        if (!courseCriteriaIndex[code]) courseCriteriaIndex[code] = [];
        courseCriteriaIndex[code].push({ criterionId: cr.criterionId, strength: 'Satisfies', label: cr.renderedLabel });
      });
      cr.relevant.forEach(function (code) {
        if (!courseCriteriaIndex[code]) courseCriteriaIndex[code] = [];
        courseCriteriaIndex[code].push({ criterionId: cr.criterionId, strength: 'Relevant To', label: cr.renderedLabel });
      });
    });
  });

  const subOrder = { ANTH: 1, ARCHY: 2, 'BIO A': 3 };
  const courses = courseRows.map(function (c) {
    const code = String(c.Course_Code || '').trim();
    return {
      courseCode: code,
      subfield: String(c.Subfield || '').trim(),
      title: String(c.Title || '').trim(),
      quartersOffered: String(c.Quarters_Offered || 'Unspecified').trim(),
      summerOnly: String(c.Summer_Only || '').toUpperCase() === 'TRUE',
      jobDescription: String(c.Job_Description || '').trim(),
      rawCourseEligibility: String(c.Raw_Course_Eligibility || '').trim(),
      otherCriteria: String(c.Other_Criteria || '').trim(),
      leadInstructors: String(c.Lead_Instructors || '').trim(),
      renderedCriteria: courseCriteriaIndex[code] || []
    };
  }).sort(function (a, b) {
    const sDiff = (subOrder[a.subfield] || 99) - (subOrder[b.subfield] || 99);
    if (sDiff !== 0) return sDiff;
    return lowestCourseNumber_([a.courseCode]) - lowestCourseNumber_([b.courseCode]);
  });

  return {
    courses: courses,
    criteriaBySubfield: criteriaBySubfield,
    catalogRows: catalogRows,
    links: {
      masterTimesheetUrl: 'https://docs.google.com/spreadsheets/d/' + settings.MASTER_TIMESHEET_ID + '/edit',
      guideUrl: settings.WORKING_TOGETHER_GUIDE_URL,
      uawContractUrl: settings.UAW_CONTRACT_URL
    }
  };
}

function buildAseDocumentPayload_(cycleId) {
  const settings = getSettings_();
  const activeCycle = cycleId || settings.ACTIVE_CYCLE_ID;
  const part2 = buildAsePart2Data_(settings);

  const snapshots = readTabObjects_(CONFIG.TABS.CYCLE_SNAPSHOTS).filter(function (s) {
    return String(s.Cycle_ID) === String(activeCycle);
  });
  const latestSnap = snapshots.length ? snapshots[snapshots.length - 1] : null;

  return {
    cycleId: activeCycle,
    part1: readPart1DocText_(settings.PART1_DOC_ID),
    courses: part2.courses,
    criteriaBySubfield: part2.criteriaBySubfield,
    latestSnapshot: latestSnap ? {
      versionLabel: latestSnap.Version_Label,
      publishedAt: latestSnap.Published_At,
      docUrl: latestSnap.Export_Doc_ID ? 'https://docs.google.com/document/d/' + latestSnap.Export_Doc_ID + '/edit' : '',
      pdfUrl: latestSnap.Export_PDF_ID ? 'https://drive.google.com/file/d/' + latestSnap.Export_PDF_ID + '/view' : ''
    } : null,
    links: part2.links
  };
}

function getAseDocumentData() {
  if (typeof uwLoadReadsStart_ === 'function') uwLoadReadsStart_();
  try {
    const email = assertUwUser_();
    if (typeof uwLoadReadsPreload_ === 'function') {
      uwLoadReadsPreload_(null, [
        CONFIG.TABS.CYCLES,
        CONFIG.TABS.COURSES,
        CONFIG.TABS.CRITERIA_CATALOG,
        CONFIG.TABS.COURSE_CRITERIA_MAP,
        CONFIG.TABS.CYCLE_SNAPSHOTS,
        CONFIG.TABS.ASE_VERSIONS
      ], { label: 'Master batchGet (ASE Doc)' });
    }
    const payload = buildAseDocumentPayload_();
    payload.viewerEmail = email;
    payload.isAdmin = isAdminEmail_(email);
    return payload;
  } finally {
    if (typeof uwLoadReadsStop_ === 'function') uwLoadReadsStop_();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    lowestCourseNumber_,
    renderCriterionLabel_,
    buildCriteriaBySubfield_,
    aseSectionAnchorId_,
    detectPart1SectionKey_,
    annotatePart1Paragraphs_,
    readPart1DocText_,
    buildAsePart2Data_
  };
}
