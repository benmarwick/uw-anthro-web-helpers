/**
 * Wave D + Wave E: 5-Source Instructor Email Directory, Forecast Metadata &
 * Time Schedule Auto-Fill Service
 *
 * - Resolves instructor UW emails (@uw.edu and @washington.edu) across 5 UW
 *   sources in priority order:
 *     1. Graduate Review `Instructors` tab
 *     2. Linked `TA_Evaluations` (`Prof_Name`, `Prof_Email`)
 *     3. Graduate Review `Enrollments` (`Instructor_Names`, `Instructor_Emails`)
 *     4. Graduate Review `Students` (for graduate-student / predoc instructors)
 *     5. Cached UW Anthropology People directory HTML (`/people`, `/people/faculty`,
 *        `/people/affiliate-faculty`, `/people/emeritus-faculty`)
 * - Extracts instructor names, titles, and meeting schedules from Curriculum
 *   Forecast (`TA needs` tab) with fallback to `Courses.Lead_Instructors`, or
 *   pasted UW Time Schedule JSON.
 * - Populates missing `Instructor_Name`, `Instructor_Email`, and `Meeting_Schedule`
 *   cells on `Assignments` without overwriting manual GPC edits (unless requested).
 */

const PEOPLE_DIR_ENTITIES_ = {
  nbsp: ' ', amp: '&', apos: "'", quot: '"', lt: '<', gt: '>',
  ndash: '-', mdash: '-', lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"',
  Agrave: 'A', Aacute: 'A', Acirc: 'A', Atilde: 'A', Auml: 'A', Aring: 'A',
  Ccedil: 'C', Egrave: 'E', Eacute: 'E', Ecirc: 'E', Euml: 'E',
  Igrave: 'I', Iacute: 'I', Icirc: 'I', Iuml: 'I', Ntilde: 'N',
  Ograve: 'O', Oacute: 'O', Ocirc: 'O', Otilde: 'O', Ouml: 'O',
  Ugrave: 'U', Uacute: 'U', Ucirc: 'U', Uuml: 'U',
  agrave: 'a', aacute: 'a', acirc: 'a', atilde: 'a', auml: 'a', aring: 'a',
  ccedil: 'c', egrave: 'e', eacute: 'e', ecirc: 'e', euml: 'e',
  igrave: 'i', iacute: 'i', icirc: 'i', iuml: 'i', ntilde: 'n',
  ograve: 'o', oacute: 'o', ocirc: 'o', otilde: 'o', ouml: 'o',
  ugrave: 'u', uacute: 'u', ucirc: 'u', uuml: 'u', yuml: 'y'
};

function decodeHtmlEntitiesSimple_(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, function (_, hex) {
      const cp = parseInt(hex, 16);
      return isFinite(cp) && cp > 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, function (_, dec) {
      const cp = parseInt(dec, 10);
      return isFinite(cp) && cp > 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : '';
    })
    .replace(/&([A-Za-z]+);/g, function (m, name) {
      return Object.prototype.hasOwnProperty.call(PEOPLE_DIR_ENTITIES_, name) ? PEOPLE_DIR_ENTITIES_[name] : m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function isPlaceholderInstructorName_(name) {
  const s = String(name || '').trim().toLowerCase();
  if (!s) return true;
  return /^(tba|tbd|staff|to be announced|unassigned|none|n\/a|\?|-+|faculty|instructor)$/.test(s);
}

/**
 * Normalize a person's name from either "Last, First Middle" or "First Middle Last"
 * into comparable ASCII-folded tokens for directory matching.
 */
function normalizePersonNameKey_(rawName) {
  const cleaned = String(rawName || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:dr|prof|professor)\.?\s+/gi, '')
    .replace(/[^a-zA-Z0-9,\s\-']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!cleaned) return { raw: '', last: '', first: '', firstInitial: '', fullKey: '', lastOnlyKey: '' };

  let last = '';
  let first = '';
  if (cleaned.indexOf(',') !== -1) {
    const idx = cleaned.indexOf(',');
    last = cleaned.slice(0, idx).trim();
    first = (cleaned.slice(idx + 1).trim().split(/\s+/)[0] || '').trim();
  } else {
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      last = parts[0];
    } else {
      first = parts[0];
      last = parts.slice(1).join(' ');
    }
  }
  const primaryLast = last.split(/[\s\-]+/).filter(Boolean).pop() || last;
  return {
    raw: cleaned,
    last: last,
    primaryLast: primaryLast,
    first: first,
    firstInitial: first ? first.charAt(0) : '',
    fullKey: first ? (last + '|' + first) : last,
    lastOnlyKey: primaryLast
  };
}

function isUwEmail_(email) {
  return /^[^@\s]+@(?:uw|washington)\.edu$/i.test(String(email || '').trim());
}

/**
 * Split co-instructor strings cleanly while preserving "Last, First" commas.
 * Handles "/", ";", "&", " and ", AND comma-separated "First Last, First2 Last2".
 */
function splitInstructorNames_(raw) {
  const s = String(raw || '').trim();
  if (!s || isPlaceholderInstructorName_(s)) return [];
  const primaryParts = s.split(/\s*(?:\/|;|&|\band\b)\s*/i).map(function (p) { return p.trim(); }).filter(Boolean);
  const out = [];
  primaryParts.forEach(function (part) {
    if (part.indexOf(',') !== -1) {
      const commaChunks = part.split(',').map(function (c) { return c.trim(); }).filter(Boolean);
      // Treat as comma-separated co-instructors when every chunk has >= 2 words (e.g. "Ben Marwick, Jenna Grant")
      const allFullNames = commaChunks.length >= 2 && commaChunks.every(function (c) {
        return c.split(/\s+/).filter(Boolean).length >= 2;
      });
      if (allFullNames) {
        commaChunks.forEach(function (c) {
          if (!isPlaceholderInstructorName_(c)) out.push(c);
        });
        return;
      }
    }
    if (!isPlaceholderInstructorName_(part)) out.push(part);
  });
  return out;
}

/**
 * Pure helper: harvest structured `{ name, email, source }` records from
 * TA_Evaluations, Graduate Review Enrollments, and Graduate Review Students.
 */
function buildExtraInstructorSources_(datasets) {
  const ds = datasets || {};
  const taEvalList = [];
  const enrollList = [];
  const studentList = [];

  (ds.taEvaluations || []).forEach(function (ev) {
    const email = String(ev.Prof_Email || '').trim().toLowerCase();
    const name = String(ev.Prof_Name || '').trim();
    if (isUwEmail_(email) && name && !isPlaceholderInstructorName_(name)) {
      taEvalList.push({ name: name, email: email, source: 'TA_EVALUATIONS' });
    }
  });

  (ds.gradEnrollments || []).forEach(function (en) {
    const names = String(en.Instructor_Names || '').split(/\s*\/\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    const emails = String(en.Instructor_Emails || '').split(/\s*,\s*/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    if (names.length === 1 && emails.length === 1 && isUwEmail_(emails[0]) && !isPlaceholderInstructorName_(names[0])) {
      enrollList.push({ name: names[0], email: emails[0], source: 'GRAD_REVIEW_ENROLLMENTS' });
    } else if (names.length > 1 && names.length === emails.length) {
      for (let i = 0; i < names.length; i++) {
        if (isUwEmail_(emails[i]) && !isPlaceholderInstructorName_(names[i])) {
          enrollList.push({ name: names[i], email: emails[i], source: 'GRAD_REVIEW_ENROLLMENTS' });
        }
      }
    }
  });

  (ds.gradStudents || []).forEach(function (st) {
    const email = String(st.Email || '').trim().toLowerCase();
    const name = String(st.Name || '').trim();
    if (isUwEmail_(email) && name) {
      studentList.push({ name: name, email: email, source: 'GRAD_REVIEW_STUDENTS' });
      const pref = String(st.Preferred_First || '').trim();
      const parsed = normalizePersonNameKey_(name);
      if (pref && parsed.last) {
        studentList.push({ name: parsed.last + ', ' + pref, email: email, source: 'GRAD_REVIEW_STUDENTS' });
      }
    }
  });

  return {
    taEvalInstructors: taEvalList,
    enrollmentInstructors: enrollList,
    gradStudentInstructors: studentList,
    combined: taEvalList.concat(enrollList).concat(studentList)
  };
}

/**
 * Parse UW Anthropology public people directory HTML (`anthropology.washington.edu/people`).
 * Supports the live Drupal table (`views-field-field-last-name` + `mailto:`) and a
 * generic card/link fallback for both `@uw.edu` and `@washington.edu`.
 */
function parsePeopleDirectoryHtml_(html) {
  const src = String(html || '');
  const people = [];
  const seen = {};

  function pushPerson(name, title, email) {
    const cleanName = String(name || '').replace(/\s+/g, ' ').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanName) return;
    const key = cleanName.toLowerCase() + '|' + cleanEmail;
    if (seen[key]) return;
    seen[key] = true;
    people.push({ name: cleanName, title: String(title || '').trim(), email: cleanEmail });
  }

  // Primary: Drupal table rows (same structure as grad-progress-review-workflow/app/CoreDirectory.gs)
  const trChunks = src.split(/<tr[\s>]/i).slice(1);
  trChunks.forEach(function (row) {
    const nameCell = row.match(/views-field-field-last-name[^>]*>([\s\S]*?)<\/td>/i);
    if (!nameCell) return;
    const name = decodeHtmlEntitiesSimple_(nameCell[1]);
    const titleCell = row.match(/views-field-field-job-title[^>]*>([\s\S]*?)<\/td>/i);
    const title = titleCell ? decodeHtmlEntitiesSimple_(titleCell[1]) : '';
    const mail = row.match(/mailto:([^"'?\s>]+)/i);
    const email = mail ? String(mail[1]).trim().toLowerCase() : '';
    pushPerson(name, title, email);
  });

  // Fallback: generic HTML blocks containing a heading/name + mailto:@uw.edu or @washington.edu
  if (!people.length) {
    const mailRe = /<a[^>]+href=["']mailto:([^"'?\s>]+@(?:uw|washington)\.edu)["'][^>]*>/gi;
    let m;
    while ((m = mailRe.exec(src)) !== null) {
      const email = String(m[1]).trim().toLowerCase();
      const before = src.slice(Math.max(0, m.index - 450), m.index);
      const headingMatches = before.match(/<(?:h[1-6]|strong|span|div|a)[^>]*class=["'][^"']*(?:name|title|person)[^"']*["'][^>]*>([\s\S]*?)<\/(?:h[1-6]|strong|span|div|a)>/gi) ||
        before.match(/<(?:h[1-6]|strong)[^>]*>([\s\S]*?)<\/(?:h[1-6]|strong)>/gi);
      if (headingMatches && headingMatches.length) {
        const name = decodeHtmlEntitiesSimple_(headingMatches[headingMatches.length - 1]);
        if (name && name.length <= 80 && name.indexOf('@') === -1) {
          pushPerson(name, '', email);
        }
      }
    }
  }

  return people;
}

function lastNamesEquivalent_(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.indexOf(b + ' ') === 0 || b.indexOf(a + ' ') === 0) return true;
  if (a.indexOf(b + '-') === 0 || b.indexOf(a + '-') === 0) return true;
  const aLast = a.split(/[\s\-]+/).pop();
  const bLast = b.split(/[\s\-]+/).pop();
  return Boolean(aLast && bLast && aLast.length >= 3 && aLast === bLast);
}

function firstNamesCompatible_(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length === 1 && b.charAt(0) === a) return true;
  if (b.length === 1 && a.charAt(0) === b) return true;
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  return shorter.length >= 3 && longer.indexOf(shorter) === 0;
}

/**
 * Resolve one or more instructor names ("Marwick, Ben", "Ben Marwick / Jane Doe",
 * or "Ben Marwick, Jane Doe") across up to 5 UW sources:
 *   1. Graduate Review `Instructors`
 *   2-4. Optional `extraDirectoryRows` (`TA_Evaluations`, `Enrollments`, `Students`)
 *   5. UW Anthropology People Directory HTML
 * Accepts both `@uw.edu` and `@washington.edu`. Backward-compatible with 3 args.
 */
function matchInstructorEmail_(instructorName, gradReviewInstructors, peopleDirectory, extraDirectoryRows) {
  const raw = String(instructorName || '').trim();
  if (!raw || isPlaceholderInstructorName_(raw)) {
    return { email: '', emails: [], source: 'UNRESOLVED', matchedNames: [], unresolvedNames: [] };
  }

  const parts = splitInstructorNames_(raw);

  function prepList(arr, defaultSource) {
    return (arr || []).map(function (r) {
      const email = String(r.Email || r.email || '').trim().toLowerCase();
      const name = String(r.TS_Name || r.Name || r.name || '').trim();
      return { name: name, email: email, source: r.source || defaultSource, key: normalizePersonNameKey_(name) };
    }).filter(function (r) { return isUwEmail_(r.email) && r.key.last; });
  }

  const grList = prepList(gradReviewInstructors, 'GRAD_REVIEW');
  const extraList = prepList(extraDirectoryRows, 'EXTRA_UW_SOURCE');
  const dirList = prepList(peopleDirectory, 'PEOPLE_DIRECTORY');

  // Split extraList by source tier so TA_Evaluations > Enrollments > Students
  const taEvalTier = extraList.filter(function (x) { return x.source === 'TA_EVALUATIONS'; });
  const enrollTier = extraList.filter(function (x) { return x.source === 'GRAD_REVIEW_ENROLLMENTS'; });
  const studentTier = extraList.filter(function (x) { return x.source === 'GRAD_REVIEW_STUDENTS'; });
  const otherExtraTier = extraList.filter(function (x) {
    return x.source !== 'TA_EVALUATIONS' && x.source !== 'GRAD_REVIEW_ENROLLMENTS' && x.source !== 'GRAD_REVIEW_STUDENTS';
  });

  function uniqueByEmail(hits) {
    const map = {};
    const out = [];
    hits.forEach(function (h) {
      if (!map[h.email]) { map[h.email] = true; out.push(h); }
    });
    return out;
  }

  function matchSingle(wantedKey, candidates) {
    if (!wantedKey.last || !candidates.length) return null;
    if (wantedKey.first) {
      const exact = uniqueByEmail(candidates.filter(function (c) {
        return lastNamesEquivalent_(wantedKey.last, c.key.last) && wantedKey.first === c.key.first;
      }));
      if (exact.length === 1) return exact[0];
      const pref = uniqueByEmail(candidates.filter(function (c) {
        return lastNamesEquivalent_(wantedKey.last, c.key.last) && firstNamesCompatible_(wantedKey.first, c.key.first);
      }));
      if (pref.length === 1) return pref[0];
    } else {
      const byLast = uniqueByEmail(candidates.filter(function (c) {
        return lastNamesEquivalent_(wantedKey.last, c.key.last);
      }));
      if (byLast.length === 1) return byLast[0];
    }
    return null;
  }

  const tiers = [grList, taEvalTier, enrollTier, studentTier, otherExtraTier, dirList];
  const emails = [];
  const sources = [];
  const matchedNames = [];
  const unresolvedNames = [];

  parts.forEach(function (part) {
    if (isUwEmail_(part)) {
      const em = part.toLowerCase();
      if (emails.indexOf(em) === -1) emails.push(em);
      sources.push('DIRECT');
      matchedNames.push(part);
      return;
    }
    const wanted = normalizePersonNameKey_(part);
    let hit = null;
    for (let t = 0; t < tiers.length; t++) {
      hit = matchSingle(wanted, tiers[t]);
      if (hit) break;
    }
    if (hit) {
      if (emails.indexOf(hit.email) === -1) emails.push(hit.email);
      sources.push(hit.source);
      matchedNames.push(hit.name);
      return;
    }
    unresolvedNames.push(part);
  });

  const primarySource = sources.length
    ? (sources.indexOf('GRAD_REVIEW') !== -1 ? 'GRAD_REVIEW' : sources[0])
    : 'UNRESOLVED';

  return {
    email: emails.join(', '),
    emails: emails,
    source: primarySource,
    matchedNames: matchedNames,
    unresolvedNames: unresolvedNames
  };
}

function normScheduleQuarterShort_(q) {
  const s = String(q || '').trim().toUpperCase();
  if (/^AU|^FA/.test(s)) return 'AU';
  if (/^WI|^WT/.test(s)) return 'WI';
  if (/^SP/.test(s)) return 'SP';
  if (/^SU/.test(s)) return 'SU';
  return s.slice(0, 2);
}

function normScheduleCourseKey_(code) {
  return String(code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function formatForecastTimeVal_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    const h = val.getHours();
    const m = val.getMinutes();
    const h12 = h % 12 === 0 ? 12 : (h % 12);
    const mm = m < 10 ? ('0' + m) : String(m);
    return h12 + ':' + mm + (h >= 12 ? ' PM' : ' AM');
  }
  return String(val).trim();
}

function buildForecastScheduleString_(row) {
  const direct = String(row.Meeting_Schedule || row['Days/Time'] || row.Schedule || row.Meeting || '').trim();
  if (direct) return direct;
  const dayCols = [
    { keys: ['Mon', 'M'], code: 'M' },
    { keys: ['Tue', 'Tu', 'T'], code: 'T' },
    { keys: ['Wed', 'W'], code: 'W' },
    { keys: ['Thu', 'Th'], code: 'Th' },
    { keys: ['Fri', 'F'], code: 'F' }
  ];
  let days = '';
  dayCols.forEach(function (dc) {
    const hit = dc.keys.some(function (k) {
      const v = String(row[k] || '').trim().toLowerCase();
      return v !== '' && v !== 'false' && v !== '0' && v !== 'no';
    });
    if (hit) days += dc.code;
  });
  const start = formatForecastTimeVal_(row['Time start'] !== undefined ? row['Time start'] : row['Time Start']);
  const end = formatForecastTimeVal_(row['Time end'] !== undefined ? row['Time end'] : row['Time End']);
  const timeRange = (start && end) ? (start + '-' + end) : (start || '');
  return (days && timeRange) ? (days + ' ' + timeRange) : (days || timeRange);
}

/**
 * Pure extractor: map Curriculum Forecast `TA needs` rows into lookup tables
 * providing `instructorName`, `schedule`, `title`, and `sections` per
 * `(quarter, courseCode)`. Accepts optional 2nd arg `coursesRows` to fall back
 * to `Courses.Lead_Instructors` when Forecast `Instructor` is blank or TBA.
 */
function extractForecastMetadata_(forecastRows, coursesRows) {
  const byQuarterCourse = {};
  const byCourse = {};

  (forecastRows || []).forEach(function (r) {
    const prefix = String(r.Prefix || r.prefix || '').trim();
    const num = String(r['Course #'] || r.courseNum || '').trim();
    const normCode = normScheduleCourseKey_(prefix + num);
    if (!normCode) return;

    const qShort = normScheduleQuarterShort_(r.Quarter || r.quarter || '');
    const yr = String(r.Year || r.year || '').trim();
    const rawInstructor = String(r.Instructor || r.instructor || '').trim();
    const instructorName = isPlaceholderInstructorName_(rawInstructor) ? '' : rawInstructor;
    const schedule = buildForecastScheduleString_(r);
    const title = String(r.Title || r.title || '').trim();
    const section = String(r.Section || r.section || '').trim();

    const meta = {
      quarterKey: qShort,
      year: yr,
      courseCode: (prefix + ' ' + num).trim(),
      normCode: normCode,
      instructorName: instructorName,
      schedule: schedule,
      title: title,
      sections: section
    };

    if (qShort) {
      const k = qShort + '|' + normCode;
      if (!byQuarterCourse[k]) {
        byQuarterCourse[k] = meta;
      } else {
        if (!byQuarterCourse[k].instructorName && instructorName) byQuarterCourse[k].instructorName = instructorName;
        if (!byQuarterCourse[k].schedule && schedule) byQuarterCourse[k].schedule = schedule;
        if (!byQuarterCourse[k].title && title) byQuarterCourse[k].title = title;
      }
    }
    if (!byCourse[normCode]) {
      byCourse[normCode] = meta;
    } else {
      if (!byCourse[normCode].instructorName && instructorName) byCourse[normCode].instructorName = instructorName;
      if (!byCourse[normCode].schedule && schedule) byCourse[normCode].schedule = schedule;
    }
  });

  // Fallback: Courses.Lead_Instructors fills blank/TBA instructor names
  (coursesRows || []).forEach(function (c) {
    const code = String(c.Course_Code || c.courseCode || '').trim();
    const lead = String(c.Lead_Instructors || c.leadInstructors || '').trim();
    if (!code || !lead || isPlaceholderInstructorName_(lead)) return;
    const keys = [normScheduleCourseKey_(code)];
    const slash = code.match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
    if (slash) {
      const p = slash[1].replace(/\s+/g, '').toUpperCase();
      keys.push(p + slash[2].toUpperCase());
      keys.push(p + slash[3].toUpperCase());
    }
    keys.forEach(function (normCode) {
      if (!normCode) return;
      if (!byCourse[normCode]) {
        byCourse[normCode] = {
          quarterKey: '', year: '', courseCode: code, normCode: normCode,
          instructorName: lead, schedule: '', title: String(c.Title || '').trim(), sections: ''
        };
      } else if (!byCourse[normCode].instructorName) {
        byCourse[normCode].instructorName = lead;
      }
      Object.keys(byQuarterCourse).forEach(function (qk) {
        if (qk.slice(qk.indexOf('|') + 1) === normCode && !byQuarterCourse[qk].instructorName) {
          byQuarterCourse[qk].instructorName = lead;
        }
      });
    });
  });

  return { byQuarterCourse: byQuarterCourse, byCourse: byCourse };
}

function lookupForecastMeta_(forecastMeta, quarter, courseCode) {
  if (!forecastMeta) return null;
  const qShort = normScheduleQuarterShort_(quarter);
  const normCode = normScheduleCourseKey_(courseCode);
  if (!normCode) return null;
  if (qShort && forecastMeta.byQuarterCourse && forecastMeta.byQuarterCourse[qShort + '|' + normCode]) {
    return forecastMeta.byQuarterCourse[qShort + '|' + normCode];
  }
  // Handle slash-listed course codes like "ARCHY 235/535"
  const slashMatch = String(courseCode || '').match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
  if (slashMatch && forecastMeta.byQuarterCourse && qShort) {
    const p = slashMatch[1].replace(/\s+/g, '').toUpperCase();
    const k1 = qShort + '|' + p + slashMatch[2].toUpperCase();
    const k2 = qShort + '|' + p + slashMatch[3].toUpperCase();
    if (forecastMeta.byQuarterCourse[k1]) return forecastMeta.byQuarterCourse[k1];
    if (forecastMeta.byQuarterCourse[k2]) return forecastMeta.byQuarterCourse[k2];
  }
  return (forecastMeta.byCourse && forecastMeta.byCourse[normCode]) || null;
}

/**
 * Pure parser for pasted Time Schedule sync JSON (supports both simplified
 * `[{quarter, courseCode, instructorName, schedule, sections}]` arrays and
 * `bookmarklet-time-schedule-sections.js` payloads).
 */
function parseTimeScheduleSyncPayload_(rawJsonOrPayload) {
  let data = rawJsonOrPayload;
  if (typeof data === 'string') {
    const trimmed = data.trim();
    if (!trimmed) throw new Error('Paste a non-empty JSON array of Time Schedule rows.');
    try {
      data = JSON.parse(trimmed);
    } catch (e) {
      throw new Error('Invalid Time Schedule JSON: ' + e.message);
    }
  }
  let arr = [];
  let defaultQuarter = '';
  if (Array.isArray(data)) {
    arr = data;
  } else if (data && typeof data === 'object') {
    defaultQuarter = String(data.quarter || '').trim();
    arr = Array.isArray(data.rows) ? data.rows : (Array.isArray(data.sections) ? data.sections : []);
  }
  if (!Array.isArray(arr) || !arr.length) {
    throw new Error('Time Schedule payload contained no course rows.');
  }

  // Group by (quarterKey, normCode) so quiz sections combine cleanly onto the lecture schedule
  const grouped = {};
  arr.forEach(function (item) {
    if (!item || typeof item !== 'object') return;
    const q = String(item.quarter || item.Quarter || defaultQuarter || '').trim();
    const qShort = normScheduleQuarterShort_(q);
    const courseCode = String(item.courseCode || item.Course_Code ||
      ((item.curric || item.Prefix || '') + ' ' + (item.number || item['Course #'] || ''))).trim();
    const normCode = normScheduleCourseKey_(courseCode);
    if (!normCode) return;

    let instName = String(item.instructorName || item.Instructor_Name || item.instructor || '').trim();
    if (!instName && Array.isArray(item.instructors)) {
      instName = item.instructors.filter(function (n) { return !isPlaceholderInstructorName_(n); }).join(' / ');
    }
    if (isPlaceholderInstructorName_(instName)) instName = '';

    const sched = String(item.schedule || item.Meeting_Schedule || item.meeting || '').trim();
    const sec = String(item.sections || item.section || item.Section || '').trim();
    const secType = String(item.type || item.sectionType || '').trim().toUpperCase();
    const key = qShort + '|' + normCode;

    if (!grouped[key]) {
      grouped[key] = {
        quarter: q,
        quarterKey: qShort,
        courseCode: courseCode,
        normCode: normCode,
        instructorName: instName,
        schedule: sched,
        quizSections: []
      };
    } else {
      if (!grouped[key].instructorName && instName && secType !== 'QZ' && secType !== 'LB') {
        grouped[key].instructorName = instName;
      }
      if (!grouped[key].schedule && sched && secType !== 'QZ' && secType !== 'LB') {
        grouped[key].schedule = sched;
      }
    }
    if (sec && (secType === 'QZ' || secType === 'LB' || /^[A-Z]{2}$/.test(sec))) {
      if (grouped[key].quizSections.indexOf(sec) === -1) grouped[key].quizSections.push(sec);
    } else if (sec && item.sections) {
      if (grouped[key].quizSections.indexOf(sec) === -1) grouped[key].quizSections.push(sec);
    }
  });

  return Object.keys(grouped).map(function (k) {
    const g = grouped[k];
    let fullSchedule = g.schedule;
    if (g.quizSections.length) {
      const secNote = 'sections ' + g.quizSections.join(', ');
      if (fullSchedule && fullSchedule.toLowerCase().indexOf('section') === -1) {
        fullSchedule = fullSchedule + '; ' + secNote;
      } else if (!fullSchedule) {
        fullSchedule = secNote;
      }
    }
    return {
      quarter: g.quarter,
      quarterKey: g.quarterKey,
      courseCode: g.courseCode,
      normCode: g.normCode,
      instructorName: g.instructorName,
      schedule: fullSchedule,
      sections: g.quizSections.join(', ')
    };
  });
}

/**
 * Pure patch builder: compute safe non-destructive field updates for a single
 * `Assignments` row. Never overwrites non-empty manual edits unless
 * `options.overwriteExisting === true`.
 */
function buildSchedulePatchForAssignment_(asgRow, incomingMeta, directoryResolver, options) {
  const opts = options || {};
  const overwrite = Boolean(opts.overwriteExisting);
  const curName = String((asgRow && asgRow.Instructor_Name) || '').trim();
  const curEmail = String((asgRow && asgRow.Instructor_Email) || '').trim();
  const curSched = String((asgRow && asgRow.Meeting_Schedule) || '').trim();

  const patch = {};
  let nameFilled = false;
  let emailFilled = false;
  let scheduleFilled = false;
  let unresolvedName = '';

  const incName = incomingMeta && incomingMeta.instructorName ? String(incomingMeta.instructorName).trim() : '';
  const incSched = incomingMeta && incomingMeta.schedule ? String(incomingMeta.schedule).trim() : '';

  if (incName && (!curName || overwrite) && incName !== curName) {
    patch.Instructor_Name = incName;
    nameFilled = true;
  }
  if (incSched && (!curSched || overwrite) && incSched !== curSched) {
    patch.Meeting_Schedule = incSched;
    scheduleFilled = true;
  }

  const effectiveName = patch.Instructor_Name || curName;
  if (effectiveName && (!curEmail || overwrite) && typeof directoryResolver === 'function') {
    const resolved = directoryResolver(effectiveName);
    if (resolved && resolved.email && resolved.email !== curEmail) {
      patch.Instructor_Email = resolved.email;
      emailFilled = true;
    } else if (resolved && resolved.unresolvedNames && resolved.unresolvedNames.length) {
      unresolvedName = resolved.unresolvedNames.join(', ');
    }
  }

  return {
    changed: Object.keys(patch).length > 0,
    patch: patch,
    flags: { nameFilled: nameFilled, emailFilled: emailFilled, scheduleFilled: scheduleFilled },
    unresolvedName: unresolvedName
  };
}

/**
 * Server helper: harvest all 5 UW instructor email sources with diagnostics:
 *   1. Graduate Review `Instructors`
 *   2. Linked `TA_Evaluations` (`Prof_Name`, `Prof_Email`)
 *   3. Graduate Review `Enrollments` (`Instructor_Names`, `Instructor_Emails`)
 *   4. Graduate Review `Students` (graduate-student / predoc instructors)
 *   5. Cached UW Anthropology People directory HTML (`/people` + faculty subpages)
 */
function readSheetRowsSafe_(spreadsheetId, sheetName) {
  try {
    if (!spreadsheetId || !sheetName) return [];
    const ss = SpreadsheetApp.openById(spreadsheetId);
    const sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() < 2) return [];
    const data = sh.getDataRange().getValues();
    const headers = data.shift().map(function (h) { return String(h || '').trim(); });
    return data.map(function (r) {
      const obj = {};
      headers.forEach(function (h, i) { if (h) obj[h] = r[i]; });
      return obj;
    });
  } catch (e) {
    return [];
  }
}

function resolveInstructorDirectory_(forceRefresh) {
  const settings = getSettings_();
  const gradReviewInstructors = readSheetRowsSafe_(settings.GRAD_REVIEW_SPREADSHEET_ID, 'Instructors');
  const taEvalRows = readSheetRowsSafe_(settings.TA_EVAL_SPREADSHEET_ID, settings.TA_EVAL_SHEET_NAME || 'TA_Evaluations');
  const gradEnrollments = readSheetRowsSafe_(settings.GRAD_REVIEW_SPREADSHEET_ID, 'Enrollments');
  const gradStudents = readSheetRowsSafe_(settings.GRAD_REVIEW_SPREADSHEET_ID, settings.GRAD_REVIEW_STUDENTS_SHEET || 'Students');

  const extra = buildExtraInstructorSources_({
    taEvaluations: taEvalRows,
    gradEnrollments: gradEnrollments,
    gradStudents: gradStudents
  });

  let peopleDirectory = [];
  let directoryError = '';
  const cacheKey = 'uw_anthro_people_dir_v2';
  try {
    const cache = CacheService.getScriptCache();
    const cached = !forceRefresh ? cache.get(cacheKey) : null;
    if (cached) {
      peopleDirectory = JSON.parse(cached);
    } else if (settings.DEPARTMENT_DIRECTORY_URL) {
      const base = String(settings.DEPARTMENT_DIRECTORY_URL).replace(/\/+$/, '');
      const urls = [base, base + '/faculty', base + '/affiliate-faculty', base + '/emeritus-faculty'];
      const seen = {};
      const errs = [];
      urls.forEach(function (u) {
        try {
          const resp = UrlFetchApp.fetch(u, { muteHttpExceptions: true, followRedirects: true });
          const code = resp.getResponseCode();
          if (code === 200) {
            parsePeopleDirectoryHtml_(resp.getContentText()).forEach(function (p) {
              const key = p.name.toLowerCase() + '|' + p.email;
              if (!seen[key]) { seen[key] = true; peopleDirectory.push(p); }
            });
          } else {
            errs.push(u + ' (HTTP ' + code + ')');
          }
        } catch (fetchErr) {
          errs.push(u + ': ' + fetchErr.message);
        }
      });
      if (peopleDirectory.length) {
        cache.put(cacheKey, JSON.stringify(peopleDirectory), 21600); // 6 hours
      } else if (errs.length) {
        directoryError = 'People directory fetch failed: ' + errs[0];
      }
    }
  } catch (e) {
    directoryError = 'People directory error: ' + e.message;
  }

  return {
    gradReviewInstructors: gradReviewInstructors,
    taEvalInstructors: extra.taEvalInstructors,
    enrollmentInstructors: extra.enrollmentInstructors,
    gradStudentInstructors: extra.gradStudentInstructors,
    extraInstructors: extra.combined,
    peopleDirectory: peopleDirectory,
    sourceCounts: {
      gradReviewInstructors: gradReviewInstructors.length,
      taEvaluations: extra.taEvalInstructors.length,
      gradReviewEnrollments: extra.enrollmentInstructors.length,
      gradReviewStudents: extra.gradStudentInstructors.length,
      peopleDirectory: peopleDirectory.length
    },
    directoryError: directoryError
  };
}

/**
 * Server endpoint: fill missing `Instructor_Name`, `Instructor_Email`, and
 * `Meeting_Schedule` on active-cycle `Assignments` from Curriculum Forecast +
 * `Courses.Lead_Instructors` + 5-source UW instructor directory.
 */
function autoFillInstructorsAndSchedules(cycleId, options) {
  const actor = assertAdmin_();
  const targetCycle = String(cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  const opts = options || {};

  const forecastMeta = extractForecastMetadata_(readLiveForecastRows_(), readTabObjects_(CONFIG.TABS.COURSES));
  const dir = resolveInstructorDirectory_(Boolean(opts.forceRefreshDirectory));
  const resolver = function (name) {
    return matchInstructorEmail_(name, dir.gradReviewInstructors, dir.peopleDirectory, dir.extraInstructors);
  };

  const tab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const headers = SHEET_SCHEMAS_.Assignments;
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
    return String(a.Cycle_ID || '').trim() === targetCycle;
  });

  const now = new Date().toISOString();
  let updated = 0;
  let instructorNamesFilled = 0;
  let instructorEmailsFilled = 0;
  let schedulesFilled = 0;
  const unresolvedSet = {};

  assignments.forEach(function (a) {
    const meta = lookupForecastMeta_(forecastMeta, a.Quarter, a.Course_Code);
    const res = buildSchedulePatchForAssignment_(a, meta, resolver, opts);
    if (res.unresolvedName) unresolvedSet[res.unresolvedName] = true;
    if (!res.changed) return;

    Object.keys(res.patch).forEach(function (col) {
      const idx = headers.indexOf(col);
      if (idx !== -1) tab.getRange(a._rowNumber, idx + 1).setValue(res.patch[col]);
    });
    tab.getRange(a._rowNumber, headers.indexOf('Updated_At') + 1).setValue(now);
    tab.getRange(a._rowNumber, headers.indexOf('Updated_By') + 1).setValue(actor);

    updated++;
    if (res.flags.nameFilled) instructorNamesFilled++;
    if (res.flags.emailFilled) instructorEmailsFilled++;
    if (res.flags.scheduleFilled) schedulesFilled++;
  });

  const unresolvedInstructors = Object.keys(unresolvedSet).sort();
  logAudit_('AUTO_FILL_INSTRUCTORS', 'Cycle', targetCycle, '', updated + ' updated', {
    instructorNamesFilled: instructorNamesFilled,
    instructorEmailsFilled: instructorEmailsFilled,
    schedulesFilled: schedulesFilled,
    unresolvedCount: unresolvedInstructors.length,
    sourceCounts: dir.sourceCounts,
    directoryError: dir.directoryError,
    actor: actor
  });

  return {
    updated: updated,
    instructorNamesFilled: instructorNamesFilled,
    instructorEmailsFilled: instructorEmailsFilled,
    schedulesFilled: schedulesFilled,
    unresolvedInstructors: unresolvedInstructors,
    sourceCounts: dir.sourceCounts,
    directoryError: dir.directoryError
  };
}

/**
 * Server endpoint: sync pasted UW Time Schedule JSON rows into active-cycle
 * `Assignments` (filling `Instructor_Name`, `Instructor_Email`, and
 * `Meeting_Schedule` without overwriting manual edits unless requested).
 */
function syncTimeScheduleToAssignments(rawJsonOrPayload, cycleId, options) {
  const actor = assertAdmin_();
  const targetCycle = String(cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  const opts = options || {};

  const entries = parseTimeScheduleSyncPayload_(rawJsonOrPayload);
  const byKey = {};
  entries.forEach(function (e) {
    byKey[e.quarterKey + '|' + e.normCode] = e;
  });

  const dir = resolveInstructorDirectory_(Boolean(opts.forceRefreshDirectory));
  const resolver = function (name) {
    return matchInstructorEmail_(name, dir.gradReviewInstructors, dir.peopleDirectory, dir.extraInstructors);
  };

  const tab = getTab_(CONFIG.TABS.ASSIGNMENTS);
  const headers = SHEET_SCHEMAS_.Assignments;
  const assignments = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) {
    return String(a.Cycle_ID || '').trim() === targetCycle;
  });

  const now = new Date().toISOString();
  let updated = 0;
  const matchedCourseSet = {};
  const unresolvedSet = {};

  assignments.forEach(function (a) {
    const qShort = normScheduleQuarterShort_(a.Quarter);
    const normCode = normScheduleCourseKey_(a.Course_Code);
    let hit = byKey[qShort + '|' + normCode] || null;
    if (!hit) {
      const slash = String(a.Course_Code || '').match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
      if (slash) {
        const p = slash[1].replace(/\s+/g, '').toUpperCase();
        hit = byKey[qShort + '|' + p + slash[2].toUpperCase()] || byKey[qShort + '|' + p + slash[3].toUpperCase()] || null;
      }
    }
    if (!hit) return;
    matchedCourseSet[hit.quarterKey + '|' + hit.normCode] = true;

    const res = buildSchedulePatchForAssignment_(a, hit, resolver, opts);
    if (res.unresolvedName) unresolvedSet[res.unresolvedName] = true;
    if (!res.changed) return;

    Object.keys(res.patch).forEach(function (col) {
      const idx = headers.indexOf(col);
      if (idx !== -1) tab.getRange(a._rowNumber, idx + 1).setValue(res.patch[col]);
    });
    tab.getRange(a._rowNumber, headers.indexOf('Updated_At') + 1).setValue(now);
    tab.getRange(a._rowNumber, headers.indexOf('Updated_By') + 1).setValue(actor);
    updated++;
  });

  const matchedCourses = Object.keys(matchedCourseSet).length;
  const unmatchedCourses = entries.filter(function (e) {
    return !matchedCourseSet[e.quarterKey + '|' + e.normCode];
  }).map(function (e) { return (e.quarter || e.quarterKey) + ' ' + e.courseCode; });
  const unresolvedInstructors = Object.keys(unresolvedSet).sort();

  logAudit_('SYNC_TIME_SCHEDULE', 'Cycle', targetCycle, '', updated + ' updated', {
    matchedCourses: matchedCourses,
    unmatchedCount: unmatchedCourses.length,
    unresolvedCount: unresolvedInstructors.length,
    sourceCounts: dir.sourceCounts,
    directoryError: dir.directoryError,
    actor: actor
  });

  return {
    updated: updated,
    matchedCourses: matchedCourses,
    unmatchedCourses: unmatchedCourses,
    unresolvedInstructors: unresolvedInstructors,
    sourceCounts: dir.sourceCounts,
    directoryError: dir.directoryError
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    isUwEmail_,
    splitInstructorNames_,
    buildExtraInstructorSources_,
    normalizePersonNameKey_,
    parsePeopleDirectoryHtml_,
    matchInstructorEmail_,
    extractForecastMetadata_,
    lookupForecastMeta_,
    parseTimeScheduleSyncPayload_,
    buildSchedulePatchForAssignment_
  };
}
