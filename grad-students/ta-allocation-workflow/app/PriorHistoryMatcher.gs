/**
 * Option B: In-Apps-Script Flexible MyGrad / UW NetID Prior-TA Matcher
 *
 * Reads the MyGrad `Students` tab directly from Graduate Review System
 * (`1mdkZo7d2e2WElWzjzGFgbQUUC0dxB_1hGmGRW_QDi1Q`) inside UW Google Workspace
 * so FERPA student rosters never need to be downloaded locally.
 *
 * Matches scraped UW Time Schedule rows (`Last,First M.`) against `Students`
 * (`Email`, `Name`, `Preferred_First`, `Program`, `Subfield`) handling
 * diacritics, irregular spacing/case, middle names, preferred names,
 * multi-part/hyphenated surnames, initials, and minor typos.
 */

const SURNAME_PARTICLES_ = {
  da: 1, das: 1, de: 1, del: 1, della: 1, den: 1, der: 1, di: 1, dos: 1, du: 1,
  la: 1, le: 1, lo: 1, op: 1, st: 1, 'st.': 1, ten: 1, ter: 1, van: 1, von: 1
};

function stripAccentsJs_(str) {
  return String(str || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

function cleanNameToken_(str) {
  return stripAccentsJs_(str)
    .replace(/[\{\(][^}\)]*[\}\)]/g, ' ')
    .replace(/[^a-zA-Z0-9\s\-']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function splitSurnamePartsJs_(raw) {
  const c = cleanNameToken_(raw);
  return c ? c.split(/[\s\-]+/).filter(Boolean) : [];
}

function parsePersonNameJs_(raw) {
  const s = String(raw || '').trim();
  if (!s) return { first: [], last: [] };
  if (s.indexOf(',') !== -1) {
    const idx = s.indexOf(',');
    return {
      first: cleanNameToken_(s.slice(idx + 1)).split(' ').filter(Boolean),
      last: splitSurnamePartsJs_(s.slice(0, idx))
    };
  }
  const toks = cleanNameToken_(s).split(' ').filter(Boolean);
  if (toks.length === 1) return { first: [], last: toks };
  let splitIdx = toks.length - 1;
  while (splitIdx > 1 && SURNAME_PARTICLES_[toks[splitIdx - 1]]) splitIdx--;
  return {
    first: toks.slice(0, splitIdx),
    last: splitSurnamePartsJs_(toks.slice(splitIdx).join(' '))
  };
}

function buildStudentMatchProfile_(row) {
  const email = String(row.Email || row.email || '').trim().toLowerCase();
  const name = String(row.Name || row.Student_Name || '').trim();
  if (!email || !name) return null;
  const pref = String(row.Preferred_First || '').trim();
  const parsed = parsePersonNameJs_(name);

  const firstVariants = {};
  if (parsed.first.length) {
    firstVariants[parsed.first[0]] = 1;
    firstVariants[parsed.first.join(' ')] = 1;
  }
  const prefToks = cleanNameToken_(pref).split(' ').filter(Boolean);
  if (prefToks.length) {
    firstVariants[prefToks[0]] = 1;
    firstVariants[prefToks.join(' ')] = 1;
  }

  const surnameKeys = {};
  if (parsed.last.length) {
    surnameKeys[parsed.last.join(' ')] = 1;
    surnameKeys[parsed.last.join('')] = 1;
    const nonPart = parsed.last.filter(function (t) { return !SURNAME_PARTICLES_[t]; });
    if (nonPart.length) {
      surnameKeys[nonPart.join(' ')] = 1;
      surnameKeys[nonPart[nonPart.length - 1]] = 1;
      if (nonPart.length > 1) surnameKeys[nonPart[0]] = 1;
    }
  }

  return {
    email: email,
    name: name,
    preferredFirst: pref,
    prefToken: prefToks[0] || '',
    program: String(row.Program || '').trim(),
    subfield: String(row.Subfield || '').trim(),
    firstTokens: parsed.first,
    lastTokens: parsed.last,
    firstVariants: firstVariants,
    surnameKeys: surnameKeys
  };
}

function levenshteinRatio_(a, b) {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  const m = a.length;
  const n = b.length;
  const dp = [];
  for (let i = 0; i <= m; i++) {
    dp[i] = [i];
  }
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return 1 - dp[m][n] / Math.max(m, n);
}

function matchTimeScheduleNameToStudent_(rawInstructor, studentProfiles) {
  const parsed = parsePersonNameJs_(rawInstructor);
  if (!parsed.last.length) return { student: null, confidence: 'UNMATCHED', score: 0 };

  const candFirst = parsed.first[0] || '';
  const candFirstFull = parsed.first.join(' ');
  const candLastFull = parsed.last.join(' ');
  const candLastJoined = parsed.last.join('');
  const nonPart = parsed.last.filter(function (t) { return !SURNAME_PARTICLES_[t]; });
  const candLastKeys = [candLastFull, candLastJoined];
  if (nonPart.length) {
    candLastKeys.push(nonPart.join(' '));
    candLastKeys.push(nonPart[nonPart.length - 1]);
  }

  const exactHits = [];
  const normHits = [];
  const prefHits = [];
  const initHits = [];

  studentProfiles.forEach(function (st) {
    const fullLast = candLastFull === st.lastTokens.join(' ') || candLastJoined === st.lastTokens.join('');
    const partialLast = candLastKeys.some(function (k) { return Boolean(st.surnameKeys[k]); });
    if (!fullLast && !partialLast) return;

    const stFirst = st.firstTokens[0] || '';
    if (fullLast && candFirst && candFirst === stFirst) {
      exactHits.push(st);
    } else if (partialLast && candFirst && (candFirst === stFirst || st.firstVariants[candFirstFull])) {
      normHits.push(st);
    } else if (candFirst && st.prefToken && candFirst === st.prefToken) {
      prefHits.push(st);
    } else if (candFirst) {
      const prefixOk = (candFirst.length === 1 && stFirst.indexOf(candFirst) === 0) ||
        (stFirst && candFirst.length >= 3 && (stFirst.indexOf(candFirst) === 0 || candFirst.indexOf(stFirst) === 0)) ||
        (st.prefToken && candFirst.length === 1 && st.prefToken.indexOf(candFirst) === 0);
      if (prefixOk) initHits.push(st);
    }
  });

  if (exactHits.length === 1) return { student: exactHits[0], confidence: 'EXACT', score: 1.0 };
  if (normHits.length === 1) return { student: normHits[0], confidence: 'NORMALIZED', score: 0.95 };
  if (prefHits.length === 1) return { student: prefHits[0], confidence: 'PREFERRED_NAME', score: 0.93 };
  if (initHits.length === 1) return { student: initHits[0], confidence: 'INITIAL_OR_PREFIX', score: 0.88 };

  // Fuzzy fallback for minor spelling typos
  const candStr = (candFirst + ' ' + candLastFull).trim();
  let best = null;
  let bestScore = 0;
  studentProfiles.forEach(function (st) {
    const stStr = ((st.firstTokens[0] || '') + ' ' + st.lastTokens.join(' ')).trim();
    const sc = levenshteinRatio_(candStr, stStr);
    if (sc > bestScore) {
      bestScore = sc;
      best = st;
    }
  });
  if (best && bestScore >= 0.85) {
    return { student: best, confidence: 'FUZZY_REVIEW', score: parseFloat(bestScore.toFixed(3)) };
  }
  return { student: null, confidence: 'UNMATCHED', score: parseFloat(bestScore.toFixed(3)) };
}

/**
 * In-workspace matching entry point (Option B):
 * Reads `Students` directly from Graduate Review System (`GRAD_REVIEW_SPREADSHEET_ID`),
 * matches raw Time Schedule rows (from a Drive JSON file ID), and writes deduplicated
 * records straight to `Student_TA_History`.
 */
function extractDriveFileId_(input) {
  const s = String(input || '').trim();
  const dMatch = s.match(/\/d\/([-\w]{20,})/);
  if (dMatch) return dMatch[1];
  const idMatch = s.match(/[?&]id=([-\w]{20,})/);
  if (idMatch) return idMatch[1];
  return s;
}

function importAndMatchTimeScheduleFromDrive(driveJsonFileIdOrUrl) {
  const actor = assertAdmin_();
  const driveJsonFileId = extractDriveFileId_(driveJsonFileIdOrUrl);
  const settings = getSettings_();
  const grSs = SpreadsheetApp.openById(settings.GRAD_REVIEW_SPREADSHEET_ID);
  const stSh = grSs.getSheetByName(settings.GRAD_REVIEW_STUDENTS_SHEET);
  if (!stSh || stSh.getLastRow() < 2) throw new Error('Students sheet in Graduate Review spreadsheet is empty.');

  const stData = stSh.getDataRange().getValues();
  const stHeaders = stData.shift().map(function (h) { return String(h || '').trim(); });
  const profiles = stData.map(function (r) {
    const obj = {};
    stHeaders.forEach(function (h, i) { obj[h] = r[i]; });
    return buildStudentMatchProfile_(obj);
  }).filter(Boolean);

  const payload = JSON.parse(DriveApp.getFileById(driveJsonFileId).getBlob().getDataAsString());
  const rows = payload.rows || [];

  const dedup = {};
  rows.forEach(function (row) {
    const rawName = String(row.instructor_raw || '').trim();
    if (!rawName) return;
    const hit = matchTimeScheduleNameToStudent_(rawName, profiles);
    if (!hit.student) return;
    const q = String(row.quarter || '').trim().toUpperCase();
    const cc = String(row.course_code || '').trim().toUpperCase();
    const key = hit.student.email + '|' + q + '|' + cc;
    if (!dedup[key]) {
      dedup[key] = {
        History_ID: 'HIST-' + q + '-' + cc.replace(/\s+/g, '') + '-' + hit.student.email.split('@')[0],
        Student_Email: hit.student.email,
        Student_Name: hit.student.name,
        Program: hit.student.program,
        Subfield: hit.student.subfield,
        Quarter: q,
        Course_Code: cc,
        Sections: String(row.section || ''),
        Section_Types: String(row.section_type || ''),
        Time_Schedule_Raw_Name: rawName,
        CEC_Rank: '',
        Match_Confidence: hit.confidence,
        Source: 'UW_Time_Schedule_InApp',
        Verified: (hit.confidence === 'EXACT' || hit.confidence === 'NORMALIZED' || hit.confidence === 'PREFERRED_NAME') ? 'TRUE' : 'NEEDS_REVIEW'
      };
    } else {
      const sec = String(row.section || '');
      if (sec && dedup[key].Sections.split(', ').indexOf(sec) === -1) {
        dedup[key].Sections = (dedup[key].Sections + ', ' + sec).replace(/^, /, '');
      }
    }
  });

  const histTab = getTab_(CONFIG.TABS.STUDENT_TA_HISTORY);
  const headers = SHEET_SCHEMAS_.Student_TA_History;
  const outRows = Object.keys(dedup).sort().map(function (k) {
    return headers.map(function (h) { return dedup[k][h] !== undefined ? dedup[k][h] : ''; });
  });
  if (histTab.getLastRow() > 1) {
    histTab.getRange(2, 1, histTab.getLastRow() - 1, headers.length).clearContent();
  }
  if (outRows.length) {
    histTab.getRange(2, 1, outRows.length, headers.length).setValues(outRows);
  }

  logAudit_('IMPORT_PRIOR_TA_HISTORY', 'Student_TA_History', driveJsonFileId, '', outRows.length + ' matched', {
    studentsLoaded: profiles.length, rawRows: rows.length, actor: actor
  });
  return { studentsLoaded: profiles.length, rawRows: rows.length, matchedRecords: outRows.length };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildStudentMatchProfile_, matchTimeScheduleNameToStudent_ };
}
