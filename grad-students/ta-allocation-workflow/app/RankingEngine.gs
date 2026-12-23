/**
 * Phase 3 (+ Wave C1): Refactored ASE Part I Ranking Engine & Live Workbench Analytics
 *
 * Implements UW Anthropology ASE Appointment Policy Part I Sections C, D,
 * and Pass 1B (funded-student displacement), using structured `Criterion_ID`
 * -> `Course_Criteria_Map` lookups (eliminating all regex parsing, single-column
 * reads, and hardcoded academic-year headers).
 *
 * Wave C1 upgrades:
 * - Dense tie-ranks (1, 2, 2, 3) via `areApplicantsTied_()`
 * - Preserves Pass 1B `Displaced (Funded Student Accommodation)` on waitlisted victims
 * - Flags quarter-unavailable waitlisted candidates explicitly
 * - Quarter normalization across forecast, ranked applicants, and assignments
 * - Complete live `Allocation_Summary` analytics (Applicant Pool, Seniority Pool,
 *   TA History 0..5/6+ distribution, Seniority Placement for Appointed TAs,
 *   TA Requests by Prefix x Quarter, Guaranteed Placement Grid, Waitlist Depth,
 *   First-Time TAs Cross-Tab, and D.3/D.4 Missing Docs)
 */

function normCodeKey_(code) {
  return String(code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function normalizeQuarterKey_(q) {
  const s = String(q || '').trim().toUpperCase();
  if (!s) return '';
  if (/^(AUT|AU|FA)/.test(s)) return 'AU';
  if (/^(WIN|WI|WT)/.test(s)) return 'WI';
  if (/^(SPR|SP)/.test(s)) return 'SP';
  if (/^(SUM|SU)/.test(s)) return 'SU';
  return s.slice(0, 2);
}

/**
 * Wave P12: Derives canonical UW 3-letter + 2-digit-year quarter codes and
 * expected calendar years from a cycle ID (e.g. '2026-27' or '2026-27-DRYRUN').
 */
function deriveCanonicalCycleQuarters_(cycleId) {
  const cid = (cycleId && typeof cycleId === 'object')
    ? String(cycleId.Cycle_ID || cycleId.cycleId || '').trim()
    : String(cycleId || '').trim();
  const m = cid.match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  const startYr = Number(m[1]);
  const endYr = startYr + 1;
  const auYy = String(startYr).slice(-2);
  const nextYy = String(endYr).slice(-2);
  return {
    AU: 'AUT' + auYy,
    WI: 'WIN' + nextYy,
    SP: 'SPR' + nextYy,
    SU: 'SUM' + nextYy,
    years: { AU: startYr, WI: endYr, SP: endYr, SU: endYr }
  };
}

function extractQuarterCalendarYear_(rawQuarter) {
  const s = String(rawQuarter || '').trim();
  if (!s) return null;
  const m4 = s.match(/(?:^|\D)(20\d{2})(?:\D|$)/);
  if (m4) return Number(m4[1]);
  const m2 = s.match(/^(?:AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(\d{2})$/i);
  if (m2) return 2000 + Number(m2[1]);
  return null;
}

/**
 * Wave P12: Always formats quarter labels as canonical 3-letter UW code + 2-digit
 * year (e.g., AUT26, WIN27, SPR27, SUM27, AUT27, WIN28, SPR28).
 * Converts SP27 / SP 2027 / Spring 2027 -> SPR27; never emits SP27, AU26, or WI27.
 */
function formatCanonicalQuarterCode_(rawQuarter, cycle) {
  const raw = String(rawQuarter || '').trim();
  const qk = normalizeQuarterKey_(raw);
  const prefMap = { AU: 'AUT', WI: 'WIN', SP: 'SPR', SU: 'SUM' };
  const pref = prefMap[qk];
  if (!pref) return raw;

  let yr = extractQuarterCalendarYear_(raw);
  if (!yr && cycle) {
    const canon = deriveCanonicalCycleQuarters_(cycle);
    if (canon && canon.years[qk]) yr = canon.years[qk];
  }
  if (!yr && cycle && typeof cycle === 'object') {
    const fallbackField = qk === 'AU' ? cycle.Quarter_AU : (qk === 'WI' ? cycle.Quarter_WI : (qk === 'SP' ? cycle.Quarter_SP : cycle.Quarter_SU));
    yr = extractQuarterCalendarYear_(fallbackField);
  }
  return yr ? (pref + String(yr).slice(-2)) : pref;
}

/**
 * Wave P12: Returns false when rawQuarter specifies a calendar year that does
 * not belong to the target cycle's academic year (e.g., SPR28 in 2026-27).
 */
function quarterBelongsToCycle_(rawQuarter, cycle) {
  const canon = deriveCanonicalCycleQuarters_(cycle);
  if (!canon) return true;
  const qk = normalizeQuarterKey_(rawQuarter);
  const yr = extractQuarterCalendarYear_(rawQuarter);
  if (!yr || !qk) return true;
  const expectedYr = canon.years[qk];
  if (!expectedYr) return true;
  return yr === expectedYr;
}

function courseQuarterMatchKey_(courseCode, quarter) {
  return normCodeKey_(courseCode) + '|' + normalizeQuarterKey_(quarter);
}

/**
 * Wave AI3: Normalizes an email cell (trimming whitespace and extracting
 * `<user@domain>` if wrapped in a display name) for canonical identity checks.
 */
function normalizeRankedEmailKey_(email) {
  const s = String(email || '').trim();
  if (!s) return '';
  const angle = s.match(/<([^<>\s]+@[^<>\s]+)>/);
  const candidate = angle ? angle[1] : s;
  const cleaned = candidate.trim().toLowerCase();
  return cleaned.indexOf('@') !== -1 ? cleaned : '';
}

/**
 * Wave AI3: Normalizes a student name to a canonical lowercase key, folding
 * "Last, First" into "first last" and collapsing punctuation/whitespace so
 * legacy and live rows for the same student match reliably even when Email is blank.
 */
function normalizeRankedStudentNameKey_(name) {
  let s = String(name || '').trim();
  if (!s) return '';
  if (s.indexOf(',') !== -1) {
    const parts = s.split(',').map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length >= 2) {
      s = parts.slice(1).join(' ') + ' ' + parts[0];
    }
  }
  return s.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Wave AI3: Deterministically deduplicates Ranked_Applicants rows within each
 * (Course, Quarter) by canonical student identity (normalized email AND normalized
 * student name fallback). Keeps the highest-priority row (active assignment >
 * Appoint > non-empty email > lower numeric Rank > stronger credential) and merges
 * non-empty metadata fields from duplicate rows so no detail is lost.
 */
function dedupeRankedApplicantsByCourseQuarter_(rankedRows, assignments) {
  const rows = Array.isArray(rankedRows) ? rankedRows : [];
  if (!rows.length) return [];

  const activeStatuses = {
    PROPOSED: 1, READY_TO_NOTIFY: 1, OFFER_SENT: 1,
    CHANGE_PENDING: 1, CHANGE_SENT: 1, ACCEPTED: 1, ACTIVE: 1, COMPLETED: 1
  };
  const activeByCourseQEmail = {};
  const activeByCourseQName = {};
  (Array.isArray(assignments) ? assignments : []).forEach(function (a) {
    if (!a) return;
    const st = String(a.Assignment_Status || 'PROPOSED').trim().toUpperCase();
    if (!activeStatuses[st]) return;
    const ck = courseQuarterMatchKey_(a.Course_Code || a.Course, a.Quarter);
    const em = normalizeRankedEmailKey_(a.TA_Email || a.Email);
    const nk = normalizeRankedStudentNameKey_(a.TA_Name || a.Applicant_Name);
    if (em) activeByCourseQEmail[ck + '|' + em] = a;
    if (nk) activeByCourseQName[ck + '|' + nk] = a;
  });

  function credWeight(val) {
    const s = String(val || '').trim().toLowerCase();
    if (s === 'prior ta history') return 40;
    if (s === 'satisfies') return 30;
    if (s === 'relevant to') return 20;
    if (s.indexOf('open eligibility') !== -1) return 10;
    if (s.indexOf('manual') !== -1) return 5;
    return s ? 2 : 0;
  }

  function rowPriorityScore(r, ck) {
    let score = 0;
    const em = normalizeRankedEmailKey_(r.Email);
    const nk = normalizeRankedStudentNameKey_(r.Applicant_Name);
    if ((em && activeByCourseQEmail[ck + '|' + em]) || (nk && activeByCourseQName[ck + '|' + nk])) {
      score += 1000;
    }
    const appt = String(r.Appointment_Status || '').trim().toLowerCase();
    if (/^appoint/.test(appt)) score += 500;
    else if (appt) score += 20;
    if (em) score += 100;
    const rankNum = Number(r.Rank);
    if (isFinite(rankNum) && rankNum > 0) {
      score += Math.max(0, 60 - Math.min(60, rankNum));
    }
    score += credWeight(r.Credential_Strength);
    const metaFields = [
      'Applicant_Name', 'Email', 'Program', 'Credential_Strength', 'Guaranteed_Funding',
      'C_Rank_Group', 'Seniority', 'TA_Quarters_History', 'Readiness_D1', 'ACM_Score_D2',
      'CV_Status_D3', 'Transcript_Status_D4', 'Eligibility_Reasons', 'Assignment_Type'
    ];
    metaFields.forEach(function (f) {
      if (r[f] !== undefined && r[f] !== null && String(r[f]).trim() !== '') score += 1;
    });
    return score;
  }

  const courseOrder = [];
  const rowsByCourseQ = {};
  rows.forEach(function (r, idx) {
    if (!r || typeof r !== 'object') return;
    const ck = courseQuarterMatchKey_(r.Course || r.Course_Code, r.Quarter);
    if (!rowsByCourseQ[ck]) {
      rowsByCourseQ[ck] = [];
      courseOrder.push(ck);
    }
    rowsByCourseQ[ck].push({ row: r, idx: idx });
  });

  const out = [];
  courseOrder.forEach(function (ck) {
    const items = rowsByCourseQ[ck];
    const clusters = [];
    const emailToCluster = {};
    const nameToCluster = {};

    items.forEach(function (item) {
      const r = item.row;
      const em = normalizeRankedEmailKey_(r.Email);
      const nk = normalizeRankedStudentNameKey_(r.Applicant_Name);
      const cByEm = em ? emailToCluster[em] : undefined;
      const cByName = nk ? nameToCluster[nk] : undefined;
      let targetIdx = cByEm !== undefined ? cByEm : cByName;

      if (cByEm !== undefined && cByName !== undefined && cByEm !== cByName) {
        // Merge the two clusters into the earlier cluster index
        const keepIdx = Math.min(cByEm, cByName);
        const dropIdx = Math.max(cByEm, cByName);
        clusters[keepIdx] = clusters[keepIdx].concat(clusters[dropIdx]);
        clusters[dropIdx] = null;
        Object.keys(emailToCluster).forEach(function (k) {
          if (emailToCluster[k] === dropIdx) emailToCluster[k] = keepIdx;
        });
        Object.keys(nameToCluster).forEach(function (k) {
          if (nameToCluster[k] === dropIdx) nameToCluster[k] = keepIdx;
        });
        targetIdx = keepIdx;
      }

      if (targetIdx === undefined) {
        targetIdx = clusters.length;
        clusters.push([]);
      }
      clusters[targetIdx].push(item);
      if (em) emailToCluster[em] = targetIdx;
      if (nk) nameToCluster[nk] = targetIdx;
    });

    const dedupedForCourse = [];
    clusters.forEach(function (cluster) {
      if (!cluster || !cluster.length) return;
      if (cluster.length === 1) {
        dedupedForCourse.push({ row: cluster[0].row, firstIdx: cluster[0].idx });
        return;
      }

      const rankedCluster = cluster.slice().sort(function (a, b) {
        const diff = rowPriorityScore(b.row, ck) - rowPriorityScore(a.row, ck);
        if (diff !== 0) return diff;
        return a.idx - b.idx;
      });
      const merged = Object.assign({}, rankedCluster[0].row);
      const seenReasons = [];
      rankedCluster.forEach(function (entry) {
        const src = entry.row;
        Object.keys(src).forEach(function (k) {
          if (k === '_rowNumber') return;
          const cur = merged[k];
          const cand = src[k];
          const curEmpty = (cur === undefined || cur === null || String(cur).trim() === '');
          const candFilled = (cand !== undefined && cand !== null && String(cand).trim() !== '');
          if (curEmpty && candFilled) {
            merged[k] = cand;
          }
        });
        // Preserve canonical positive rank (smallest positive rank) if winner had blank rank
        const mRank = Number(merged.Rank);
        const sRank = Number(src.Rank);
        if ((!isFinite(mRank) || mRank <= 0) && isFinite(sRank) && sRank > 0) {
          merged.Rank = sRank;
        }
        // Preserve Yes funding if any duplicate row carried guaranteed funding
        if (String(src.Guaranteed_Funding || '').trim().toLowerCase() === 'yes') {
          merged.Guaranteed_Funding = 'Yes';
        }
        String(src.Eligibility_Reasons || '').split(/\s*\|\s*/).forEach(function (part) {
          const clean = String(part || '').trim();
          if (clean && seenReasons.indexOf(clean) === -1) seenReasons.push(clean);
        });
      });
      if (seenReasons.length) {
        merged.Eligibility_Reasons = seenReasons.join(' | ');
      }
      const firstIdx = Math.min.apply(null, cluster.map(function (c) { return c.idx; }));
      dedupedForCourse.push({ row: merged, firstIdx: firstIdx });
    });

    dedupedForCourse.sort(function (a, b) { return a.firstIdx - b.firstIdx; });
    dedupedForCourse.forEach(function (d) { out.push(d.row); });
  });

  return out;
}

function expandCourseCodeKeys_(code) {
  const s = String(code || '').trim();
  const keys = [];
  const base = normCodeKey_(s);
  if (base) keys.push(base);
  const m = s.match(/^(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?)\s*\/\s*(\d{3}[A-Z]?)$/i);
  if (m) {
    const p = m[1].replace(/\s+/g, '').toUpperCase();
    keys.push(p + m[2].toUpperCase());
    keys.push(p + m[3].toUpperCase());
  }
  return Array.from(new Set(keys));
}

function isInDepartmentProgram_(program) {
  const p = String(program || '').toLowerCase();
  return p.indexOf('anthropology') !== -1 ||
    p.indexOf('archaeology') !== -1 ||
    p.indexOf('sociocultural') !== -1;
}

function seniorityScoreFromText_(seniority) {
  const s = String(seniority || '');
  if (/PhD Candidate/i.test(s)) return 3;
  if (/Obtained UW MA|MA in Anthropology/i.test(s)) return 2;
  return 1;
}

function canonicalSeniorityLabel_(seniority) {
  const score = seniorityScoreFromText_(seniority);
  if (score === 3) return 'PhD Candidate';
  if (score === 2) return 'Obtained UW MA';
  return 'Pre-comprehensive';
}

function coursePrefixDisplay_(courseCode, prefixKey) {
  const raw = String(prefixKey || '').replace(/\s+/g, '').toUpperCase();
  if (raw === 'BIOA') return 'BIO A';
  if (raw === 'ANTH' || raw === 'ARCHY') return raw;
  const s = String(courseCode || '').trim().toUpperCase();
  if (/^BIO\s*A/.test(s)) return 'BIO A';
  if (/^ARCHY/.test(s)) return 'ARCHY';
  if (/^ANTH/.test(s)) return 'ANTH';
  return (s.split(/\s+/)[0] || 'OTHER');
}

/**
 * Build structured eligibilityMap { NORM_CODE: { strength, strengthLabel, reasons } }
 * directly from selected Criterion_IDs + Course_Criteria_Map + prior TA courses.
 * Zero regex over checkbox prose!
 */
function buildStructuredEligibilityMap_(selectedCriterionIds, mapRows, priorTaCourses, unlistedCourseKeys) {
  const map = {};
  function upsert(normKey, strength, label, reason) {
    if (!normKey) return;
    if (!map[normKey]) {
      map[normKey] = { strength: strength, strengthLabel: label, reasons: [] };
    } else if (strength > map[normKey].strength) {
      map[normKey].strength = strength;
      map[normKey].strengthLabel = label;
    }
    if (reason && map[normKey].reasons.indexOf(reason) === -1) {
      map[normKey].reasons.push(reason);
    }
  }

  // 1. Prior TA History grants top SATISFIES strength (2) for those courses
  (priorTaCourses || []).forEach(function (courseCode) {
    expandCourseCodeKeys_(courseCode).forEach(function (k) {
      upsert(k, CONFIG.CREDENTIAL_STRENGTH.SATISFIES, 'Prior TA History', 'Prior TA History: ' + courseCode);
    });
  });

  // 2. Selected Criterion_IDs mapped explicitly through Course_Criteria_Map
  const selectedSet = new Set((selectedCriterionIds || []).map(function (id) { return String(id || '').trim(); }));
  (mapRows || []).forEach(function (m) {
    const cid = String(m.Criterion_ID || '').trim();
    if (!selectedSet.has(cid)) return;
    const isSat = String(m.Strength || '').toUpperCase().trim() === 'SATISFIES';
    const strength = isSat ? CONFIG.CREDENTIAL_STRENGTH.SATISFIES : CONFIG.CREDENTIAL_STRENGTH.RELEVANT;
    const label = isSat ? 'Satisfies' : 'Relevant To';
    expandCourseCodeKeys_(m.Course_Code).forEach(function (k) {
      upsert(k, strength, label, cid + ' (' + label + ' ' + m.Course_Code + ')');
    });
  });

  // 3. Forecast courses with no ASE Document criteria grant open baseline eligibility
  (unlistedCourseKeys || []).forEach(function (k) {
    expandCourseCodeKeys_(k).forEach(function (ek) {
      if (!map[ek]) {
        map[ek] = {
          strength: CONFIG.CREDENTIAL_STRENGTH.NONE,
          strengthLabel: 'Open Eligibility (No ASE Criteria)',
          reasons: ['No ASE Document criteria specified: open to any eligible student']
        };
      }
    });
  });

  return map;
}

/**
 * Wave F1 (F12): Returns normalized keys for every forecasted TA course that
 * has zero active `Course_Criteria_Map` rows so every eligible applicant gets
 * open baseline eligibility (`Open Eligibility (No ASE Criteria)`).
 */
function findUnlistedForecastCourseKeys_(forecast, mapRows, catalogRows) {
  let activeCritIds = null;
  if (Array.isArray(catalogRows) && catalogRows.length) {
    activeCritIds = new Set();
    catalogRows.forEach(function (c) {
      if (c && String(c.Active).toUpperCase() !== 'FALSE' && c.Criterion_ID) {
        activeCritIds.add(String(c.Criterion_ID).trim());
      }
    });
  }

  const mappedCourseKeys = new Set();
  (mapRows || []).forEach(function (m) {
    if (!m || !m.Course_Code) return;
    if (activeCritIds && m.Criterion_ID && !activeCritIds.has(String(m.Criterion_ID).trim())) return;
    expandCourseCodeKeys_(m.Course_Code).forEach(function (k) { mappedCourseKeys.add(k); });
  });

  const unlisted = new Set();
  (forecast || []).forEach(function (c) {
    if (!c || !(Number(c.tasNeeded || 0) > 0)) return;
    const keys = expandCourseCodeKeys_(c.displayCode || c.normalizedCode || '');
    const norm = c.normalizedCode || normCodeKey_(c.displayCode || '');
    if (norm && keys.indexOf(norm) === -1) keys.push(norm);
    const hasMapping = keys.some(function (k) { return mappedCourseKeys.has(k); });
    if (!hasMapping) {
      keys.forEach(function (k) { unlisted.add(k); });
    }
  });
  return Array.from(unlisted);
}

/**
 * Policy-only comparator (steps 0..7, ignoring submission timestamp) used both
 * by compareApplicantsForCourse_() and dense tie-rank detection.
 */
function comparePolicyCriteria_(a, b, courseKey, quarterKey) {
  // 0. Department Status (Anthropology students before external UW students)
  const inA = isInDepartmentProgram_(a.program) ? 1 : 0;
  const inB = isInDepartmentProgram_(b.program) ? 1 : 0;
  if (inA !== inB) return inB - inA;

  // 1. Credential Strength (Satisfies / Prior TA = 2 > Relevant To = 1 > None = 0)
  const csA = (a.eligibilityMap[courseKey] && a.eligibilityMap[courseKey].strength) || 0;
  const csB = (b.eligibilityMap[courseKey] && b.eligibilityMap[courseKey].strength) || 0;
  if (csA !== csB) return csB - csA;

  // 2. Section C.2: Guaranteed Funding
  const gfA = a.guaranteedFunding && a.guaranteedFunding[quarterKey] ? 1 : 0;
  const gfB = b.guaranteedFunding && b.guaranteedFunding[quarterKey] ? 1 : 0;
  if (gfA !== gfB) return gfB - gfA;

  // 3. Section C.3: <= 5 prior TA quarters before 6+ quarters
  const u5A = a.taCount <= 5 ? 1 : 0;
  const u5B = b.taCount <= 5 ? 1 : 0;
  if (u5A !== u5B) return u5B - u5A;

  // 4. Section C.4 / C.5: Seniority
  if (a.seniorityScore !== b.seniorityScore) return b.seniorityScore - a.seniorityScore;

  // 5. Section D.1: Teaching@UW readiness
  const rA = a.isReady ? 1 : 0;
  const rB = b.isReady ? 1 : 0;
  if (rA !== rB) return rB - rA;

  // 6. Section D.2: OEA Mean ACM score (higher is better; null sinks)
  const aNull = (a.acmScore === null || a.acmScore === undefined || a.acmScore === '');
  const bNull = (b.acmScore === null || b.acmScore === undefined || b.acmScore === '');
  if (aNull !== bNull) return aNull ? 1 : -1;
  if (!aNull && !bNull && Number(a.acmScore) !== Number(b.acmScore)) {
    return Number(b.acmScore) - Number(a.acmScore);
  }

  // 7. Section D.3 / D.4: CV & Transcript submitted
  const cvA = a.cvSubmitted ? 1 : 0;
  const cvB = b.cvSubmitted ? 1 : 0;
  if (cvA !== cvB) return cvB - cvA;
  const trA = a.transcriptSubmitted ? 1 : 0;
  const trB = b.transcriptSubmitted ? 1 : 0;
  if (trA !== trB) return trB - trA;

  return 0;
}

/**
 * True when two applicants are tied on every ASE Part I policy criterion
 * (sections B, C, and D.1-D.4), ignoring submission timestamp.
 */
function areApplicantsTied_(a, b, courseKey, quarterKey) {
  if (!a || !b) return false;
  return comparePolicyCriteria_(a, b, courseKey, quarterKey) === 0;
}

function compareApplicantsForCourse_(a, b, courseKey, quarterKey) {
  const policyDiff = comparePolicyCriteria_(a, b, courseKey, quarterKey);
  if (policyDiff !== 0) return policyDiff;
  // 8. Final tiebreaker: earlier submission timestamp
  return (a.timestampMs || 0) - (b.timestampMs || 0);
}

/**
 * Exact preference-weighted maximum-cardinality bipartite matching for Pass 1A
 * guaranteed-funding students in a single quarter.
 *
 * Uses Successive Shortest Augmenting Path (Bellman-Ford on integer weights),
 * inserting funded students in strict `fundedPool` priority order
 * (`<=5` TA quarters -> seniority -> submission timestamp). This guarantees:
 * 1. Maximum number of funded students placed in the quarter (never leaving a
 *    funded student unplaced when reassigning earlier funded students frees a slot).
 * 2. Lexicographic `fundedPool` priority when a genuine bottleneck prevents
 *    placing all funded students.
 * 3. Globally optimal placement quality across matched students: maximizes
 *    total Field Matches first, then total Credential Strength, then prefers
 *    giving higher-quality slots to higher-priority funded students on ties.
 *
 * Returns an array `studentMatch` of length `fundedPool.length` where
 * `studentMatch[i]` is the assigned index into `qCourses` (or `-1` if unplaced).
 */
function matchFundedStudentsToQuarterCourses_(fundedPool, qCourses) {
  const nS = Array.isArray(fundedPool) ? fundedPool.length : 0;
  const nC = Array.isArray(qCourses) ? qCourses.length : 0;
  const studentMatch = new Array(nS).fill(-1);
  if (!nS || !nC) return studentMatch;

  const T = nS + nC;
  const totalNodes = T + 1;
  const courseCap = qCourses.map(function (c) { return Math.max(0, Number(c.tasNeeded || 0)); });
  const courseUsed = new Array(nC).fill(0);
  const courseHolders = qCourses.map(function () { return []; });

  // Exact integer tier weights so lower-tier tiebreakers can never outweigh higher tiers:
  //   prioTie in [0, 5*nS], sum across nS students <= 5*nS*(nS+1)/2 <= 5*nS^2 < strWeight
  //   str in [0, 2], sum of (str*strWeight + prioTie) across nS students < fmWeight
  const prioCap = nS * nS * 5;
  const strWeight = prioCap + 1;
  const fmWeight = (nS * 2 + 1) * strWeight;
  const fieldMap = (typeof CONFIG !== 'undefined' && CONFIG && CONFIG.FIELD_MATCH_MAP) ? CONFIG.FIELD_MATCH_MAP : {};

  function edgeWeight(sIdx, cIdx) {
    const s = fundedPool[sIdx];
    const c = qCourses[cIdx];
    const el = s && s.eligibilityMap && s.eligibilityMap[c.normalizedCode];
    if (!el) return null;
    const fm = fieldMap[c.prefixKey] === s.program ? 1 : 0;
    const str = Math.max(0, Math.min(2, Number(el.strength || 0)));
    const prioTie = (nS - sIdx) * (fm * 3 + str);
    return fm * fmWeight + str * strWeight + prioTie;
  }

  for (let sStart = 0; sStart < nS; sStart++) {
    const dist = new Array(totalNodes).fill(-Infinity);
    const prevNode = new Array(totalNodes).fill(-1);
    dist[sStart] = 0;

    // Residual directed edges for augmenting from unmatched sStart to sink T
    const edges = [];
    for (let u = 0; u <= sStart; u++) {
      if (u < sStart && studentMatch[u] === -1) continue;
      for (let c = 0; c < nC; c++) {
        if (studentMatch[u] === c) continue;
        const w = edgeWeight(u, c);
        if (w !== null) edges.push([u, nS + c, w]);
      }
    }
    for (let c = 0; c < nC; c++) {
      const holders = courseHolders[c];
      for (let k = 0; k < holders.length; k++) {
        const u = holders[k];
        edges.push([nS + c, u, -edgeWeight(u, c)]);
      }
      if (courseUsed[c] < courseCap[c]) {
        edges.push([nS + c, T, 0]);
      }
    }

    for (let iter = 0; iter < totalNodes - 1; iter++) {
      let updated = false;
      for (let e = 0; e < edges.length; e++) {
        const u = edges[e][0];
        const v = edges[e][1];
        const w = edges[e][2];
        if (dist[u] !== -Infinity && dist[u] + w > dist[v]) {
          dist[v] = dist[u] + w;
          prevNode[v] = u;
          updated = true;
        }
      }
      if (!updated) break;
    }

    if (dist[T] === -Infinity) continue;

    // Reconstruct simple augmenting path from sStart to T
    const pathNodes = [];
    const seen = new Set();
    let cur = T;
    while (cur !== -1 && !seen.has(cur)) {
      seen.add(cur);
      pathNodes.push(cur);
      cur = prevNode[cur];
    }
    if (pathNodes[pathNodes.length - 1] !== sStart) continue;
    pathNodes.reverse();

    // Collect forward (student -> course) assignments along path, detach old matches, then attach new ones
    const assignmentsToApply = [];
    for (let i = 0; i < pathNodes.length - 1; i++) {
      const a = pathNodes[i];
      const b = pathNodes[i + 1];
      if (a < nS && b >= nS && b < T) {
        assignmentsToApply.push({ sIdx: a, cIdx: b - nS });
      }
    }
    assignmentsToApply.forEach(function (step) {
      const oldC = studentMatch[step.sIdx];
      if (oldC !== -1) {
        const idx = courseHolders[oldC].indexOf(step.sIdx);
        if (idx !== -1) courseHolders[oldC].splice(idx, 1);
        courseUsed[oldC]--;
      }
    });
    assignmentsToApply.forEach(function (step) {
      studentMatch[step.sIdx] = step.cIdx;
      courseHolders[step.cIdx].push(step.sIdx);
      courseUsed[step.cIdx]++;
    });
  }

  return studentMatch;
}

/**
 * Pure helper: what a ranking run must keep. Reads this academic year's Assignments rows and the
 * decision history and returns the `constraints` argument of runAllocationAlgorithm_.
 * The latest decision for a student in a course and quarter is the one that counts.
 */
function buildRankingConstraints_(assignmentRows, decisionRows) {
  const inactive = { DECLINED: true, CANCELLED: true, CANCELED: true };
  const held = [];
  const occupied = {};
  (assignmentRows || []).forEach(function (r) {
    if (!r) return;
    const quarterKey = normalizeQuarterKey_(r.Quarter);
    const courseKey = normCodeKey_(r.Course_Code);
    if (!quarterKey || !courseKey) return;
    const key = quarterKey + '|' + courseKey;
    if (!occupied[key]) occupied[key] = {};
    // A declined slot stays taken: the coordinator chooses the replacement on the Workbench.
    occupied[key][Number(r.Slot_Index || 1)] = true;
    if (inactive[String(r.Assignment_Status || '').trim().toUpperCase()]) return;
    const email = normalizeRankedEmailKey_(r.TA_Email);
    const nameKey = normalizeRankedStudentNameKey_(r.TA_Name);
    if (!email && !nameKey) return;
    held.push({ quarterKey: quarterKey, courseKey: courseKey, email: email, nameKey: nameKey, source: String(r.Assignment_Source || '').trim() });
  });

  const latest = {};
  (decisionRows || []).forEach(function (r) {
    if (!r) return;
    const key = [normalizeQuarterKey_(r.Quarter), normCodeKey_(r.Course_Code), normalizeRankedEmailKey_(r.Student_Email)].join('|');
    const prev = latest[key];
    const byVersion = prev ? Number(r.Version_Number || 0) - Number(prev.Version_Number || 0) : 1;
    if (byVersion > 0 || (byVersion === 0 && String(r.Recorded_At || '') >= String(prev.Recorded_At || ''))) latest[key] = r;
  });
  const decisions = {};
  Object.keys(latest).forEach(function (key) {
    const action = String(latest[key].Action_Type || '').trim().toUpperCase();
    if (action === 'MOVE_TO_WAITLIST') decisions[key] = 'WAITLIST';
    else if (action === 'REMOVE_FROM_COURSE') decisions[key] = 'REMOVED';
  });
  return { held: held, occupied: occupied, decisions: decisions, latestDecisionRows: latest };
}

/**
 * Core deterministic allocation algorithm (Pass 1A Bipartite Funded Matching -> Open Pool -> Pass 1B Displacement).
 * Pure function: takes prepared applicants[] and forecast[] and returns
 * { rankedResults, proposedAssignments, displacements, warnings }.
 *
 * Optional third argument `constraints` (from buildRankingConstraints_) keeps earlier work on a
 * second run: slots already on Assignments stay as they are, a student who already has a slot in a
 * quarter is not placed again that quarter, and coordinator decisions (moved to the waitlist,
 * removed from the course) are followed. Without it the result is the same as before.
 */
function runAllocationAlgorithm_(applicants, forecast, constraints) {
  const cons = constraints || {};
  const heldRows = Array.isArray(cons.held) ? cons.held : [];
  const occupiedSlots = cons.occupied || {};
  const decisions = cons.decisions || {};
  const hasConstraints = heldRows.length > 0 || Object.keys(occupiedSlots).length > 0 || Object.keys(decisions).length > 0;

  // Wave AI3: Deduplicate forecast entries by (normalizedCode, quarterKey) so
  // multi-section rows for the same course+quarter never emit duplicate ranked rows.
  const forecastByKey = {};
  const activeForecast = [];
  (forecast || []).filter(function (c) { return c && Number(c.tasNeeded) > 0; }).forEach(function (c) {
    const qk = normalizeQuarterKey_(c.quarterKey || c.quarterLabel);
    const nc = c.normalizedCode || normCodeKey_(c.displayCode || c.course);
    if (!nc || !qk) return;
    const key = nc + '|' + qk;
    if (!forecastByKey[key]) {
      const copy = Object.assign({}, c, { normalizedCode: nc, quarterKey: qk, tasNeeded: Number(c.tasNeeded) });
      forecastByKey[key] = copy;
      activeForecast.push(copy);
    } else {
      forecastByKey[key].tasNeeded += Number(c.tasNeeded);
    }
  });

  // Wave AI3: Deduplicate eligible applicants by canonical emailLower and
  // normalized name key so duplicate Applications rows cannot rank a student twice.
  const rawEligibleApps = (applicants || []).filter(function (a) { return a && a.isEligible; });
  const appClusters = [];
  const appEmailToIdx = {};
  const appNameToIdx = {};
  rawEligibleApps.forEach(function (a) {
    const em = normalizeRankedEmailKey_(a.emailLower || a.email);
    const nk = normalizeRankedStudentNameKey_(a.name);
    let idx = em && appEmailToIdx[em] !== undefined ? appEmailToIdx[em] : undefined;
    if (idx === undefined && nk && appNameToIdx[nk] !== undefined) idx = appNameToIdx[nk];
    if (idx === undefined) {
      idx = appClusters.length;
      const copy = Object.assign({}, a, {
        emailLower: em || String(a.emailLower || a.email || '').trim().toLowerCase(),
        eligibilityMap: Object.assign({}, a.eligibilityMap || {})
      });
      appClusters.push(copy);
    } else {
      const existing = appClusters[idx];
      const preferIncoming = (Number(a.timestampMs || 0) > Number(existing.timestampMs || 0)) ||
        (!normalizeRankedEmailKey_(existing.email) && Boolean(em));
      const base = preferIncoming ? Object.assign({}, a) : Object.assign({}, existing);
      const other = preferIncoming ? existing : a;
      if (!base.email && other.email) base.email = other.email;
      base.emailLower = normalizeRankedEmailKey_(base.emailLower || base.email) || other.emailLower || '';
      if (!base.name && other.name) base.name = other.name;
      if (!base.program && other.program) base.program = other.program;
      // Merge eligibilityMap keeping the highest credential strength per course
      const mergedElig = Object.assign({}, other.eligibilityMap || {});
      Object.keys(base.eligibilityMap || {}).forEach(function (ck) {
        const bEl = base.eligibilityMap[ck];
        const oEl = mergedElig[ck];
        if (!oEl || (bEl && bEl.strength >= oEl.strength)) {
          const reasons = [];
          ((bEl && bEl.reasons) || []).concat((oEl && oEl.reasons) || []).forEach(function (rs) {
            if (rs && reasons.indexOf(rs) === -1) reasons.push(rs);
          });
          mergedElig[ck] = Object.assign({}, bEl, { reasons: reasons });
        }
      });
      base.eligibilityMap = mergedElig;
      appClusters[idx] = base;
    }
    if (em) appEmailToIdx[em] = idx;
    if (nk) appNameToIdx[nk] = idx;
  });
  const eligibleApps = appClusters;

  const rankedResults = [];
  const proposedAssignments = [];
  const displacements = [];
  const warnings = [];

  // Group forecast by normalized quarter key
  const quarters = Array.from(new Set(activeForecast.map(function (c) {
    return normalizeQuarterKey_(c.quarterKey || c.quarterLabel);
  }))).filter(Boolean);

  quarters.forEach(function (qKey) {
    const qCourses = activeForecast.filter(function (c) {
      return normalizeQuarterKey_(c.quarterKey || c.quarterLabel) === qKey;
    });
    const placedInQuarter = new Set(); // emailLower
    const courseSlots = {};            // courseKey -> [ { applicant, assignmentType, isFundedSlot } ]
    const displacedKeys = new Set();   // qKey|courseKey|emailLower

    qCourses.forEach(function (c) { courseSlots[c.normalizedCode] = []; });

    // Slots already on Assignments use up places, and their students are taken for this quarter.
    const heldInQuarter = heldRows.filter(function (h) { return h.quarterKey === qKey; });
    const heldFor = function (a) {
      const nameKey = normalizeRankedStudentNameKey_(a.name);
      return heldInQuarter.filter(function (h) {
        return h.email ? h.email === a.emailLower : Boolean(h.nameKey && h.nameKey === nameKey);
      });
    };
    const takenSlots = function (c) { return occupiedSlots[qKey + '|' + c.normalizedCode] || {}; };
    const openPlaces = {};
    qCourses.forEach(function (c) {
      openPlaces[c.normalizedCode] = Math.max(0, c.tasNeeded - Object.keys(takenSlots(c)).length);
    });
    const withoutCourses = function (a, blockedStates) {
      const elig = {};
      Object.keys(a.eligibilityMap || {}).forEach(function (ck) {
        if (blockedStates.indexOf(decisions[[qKey, ck, a.emailLower].join('|')]) === -1) elig[ck] = a.eligibilityMap[ck];
      });
      return Object.assign({}, a, { eligibilityMap: elig });
    };
    // listedApps appear in the ranked pool; placeableApps may also be given a slot.
    const listedApps = hasConstraints
      ? eligibleApps.map(function (a) { return withoutCourses(a, ['REMOVED']); })
      : eligibleApps;
    const placeableApps = hasConstraints
      ? eligibleApps.filter(function (a) { return !heldFor(a).length; })
          .map(function (a) { return withoutCourses(a, ['REMOVED', 'WAITLIST']); })
      : eligibleApps;

    // --- PASS 1A: Place Guaranteed-Funding Students via preference-weighted max-cardinality bipartite matching ---
    const fundedPool = placeableApps.filter(function (a) {
      return a.guaranteedFunding && a.guaranteedFunding[qKey] && (!a.available || a.available[qKey] !== false);
    }).sort(function (a, b) {
      if ((a.taCount <= 5) !== (b.taCount <= 5)) return (a.taCount <= 5) ? -1 : 1;
      if (a.seniorityScore !== b.seniorityScore) return b.seniorityScore - a.seniorityScore;
      return (a.timestampMs || 0) - (b.timestampMs || 0);
    });

    const fundedMatches = matchFundedStudentsToQuarterCourses_(fundedPool, qCourses.map(function (c) {
      return Object.assign({}, c, { tasNeeded: openPlaces[c.normalizedCode] });
    }));
    fundedPool.forEach(function (student, idx) {
      const cIdx = fundedMatches[idx];
      if (cIdx === undefined || cIdx < 0 || !qCourses[cIdx]) return;
      const chosen = qCourses[cIdx];
      const isFieldMatch = CONFIG.FIELD_MATCH_MAP[chosen.prefixKey] === student.program;
      courseSlots[chosen.normalizedCode].push({
        applicant: student,
        assignmentType: isFieldMatch ? 'Guaranteed (Field Match)' : 'Guaranteed (Fallback)',
        isFundedSlot: true
      });
      placedInQuarter.add(student.emailLower);
    });

    // --- OPEN POOL: Fill remaining slots per course ---
    qCourses.forEach(function (c) {
      const openCandidates = placeableApps.filter(function (a) {
        return !placedInQuarter.has(a.emailLower) &&
          (!a.available || a.available[qKey] !== false) &&
          Boolean(a.eligibilityMap[c.normalizedCode]);
      }).sort(function (a, b) {
        return compareApplicantsForCourse_(a, b, c.normalizedCode, qKey);
      });

      for (let i = 0; i < openCandidates.length && courseSlots[c.normalizedCode].length < openPlaces[c.normalizedCode]; i++) {
        courseSlots[c.normalizedCode].push({
          applicant: openCandidates[i],
          assignmentType: 'Open Pool',
          isFundedSlot: false
        });
        placedInQuarter.add(openCandidates[i].emailLower);
      }
    });

    // --- PASS 1B: Displacement for any still-unplaced funded student ---
    fundedPool.filter(function (s) { return !placedInQuarter.has(s.emailLower); }).forEach(function (student) {
      let bestChoice = null;
      qCourses.forEach(function (c) {
        if (!student.eligibilityMap[c.normalizedCode]) return;
        const openHolders = courseSlots[c.normalizedCode].filter(function (sl) { return !sl.isFundedSlot; });
        if (!openHolders.length) return;
        // Lowest-ranked open holder
        openHolders.sort(function (x, y) {
          return compareApplicantsForCourse_(y.applicant, x.applicant, c.normalizedCode, qKey);
        });
        const victim = openHolders[0];
        if (compareApplicantsForCourse_(student, victim.applicant, c.normalizedCode, qKey) < 0) {
          const isFieldMatch = CONFIG.FIELD_MATCH_MAP[c.prefixKey] === student.program;
          const score = (isFieldMatch ? 10 : 0) + student.eligibilityMap[c.normalizedCode].strength;
          if (!bestChoice || score > bestChoice.score) {
            bestChoice = { course: c, victim: victim, isFieldMatch: isFieldMatch, score: score };
          }
        }
      });

      if (bestChoice) {
        const slots = courseSlots[bestChoice.course.normalizedCode];
        const idx = slots.indexOf(bestChoice.victim);
        if (idx !== -1) {
          slots.splice(idx, 1);
          placedInQuarter.delete(bestChoice.victim.applicant.emailLower);
          displacedKeys.add([qKey, bestChoice.course.normalizedCode, bestChoice.victim.applicant.emailLower].join('|'));
          slots.push({
            applicant: student,
            assignmentType: bestChoice.isFieldMatch ? 'Guaranteed – Displacement (Field Match)' : 'Guaranteed – Displacement (Fallback)',
            isFundedSlot: true
          });
          placedInQuarter.add(student.emailLower);
          displacements.push({
            quarter: bestChoice.course.quarterLabel,
            course: bestChoice.course.displayCode,
            fundedStudent: student.name,
            fundedEmail: student.email,
            fundedProgram: student.program,
            displacedStudent: bestChoice.victim.applicant.name,
            displacedEmail: bestChoice.victim.applicant.email,
            displacedProgram: bestChoice.victim.applicant.program,
            isFieldMatch: bestChoice.isFieldMatch,
            credStrength: student.eligibilityMap[bestChoice.course.normalizedCode].strengthLabel,
            policyBasis: 'ASE Part I, Sections I.A & I.B'
          });
        }
      } else {
        warnings.push({
          type: 'UNPLACED_FUNDED_STUDENT',
          quarter: qKey,
          email: student.email,
          studentName: student.name,
          message: student.name + ' has guaranteed funding for ' + qKey + ' but could not be placed.'
        });
      }
    });

    // --- Emit dense-ranked rows & proposedAssignments for this quarter ---
    qCourses.forEach(function (c) {
      const appointed = courseSlots[c.normalizedCode].slice();
      if (heldInQuarter.length) {
        listedApps.forEach(function (a) {
          const held = heldFor(a).find(function (h) { return h.courseKey === c.normalizedCode; });
          if (held && a.eligibilityMap[c.normalizedCode]) {
            appointed.push({ applicant: a, assignmentType: held.source || 'Already Assigned', isHeld: true });
          }
        });
      }
      const appointedEmails = new Set(appointed.map(function (x) { return x.applicant.emailLower; }));

      // Appointed rows first (sorted by policy comparator), then eligible waitlisted applicants
      const sortedAppointed = appointed.slice().sort(function (x, y) {
        return compareApplicantsForCourse_(x.applicant, y.applicant, c.normalizedCode, qKey);
      });
      const waitlisted = listedApps.filter(function (a) {
        return !appointedEmails.has(a.emailLower) && Boolean(a.eligibilityMap[c.normalizedCode]);
      }).sort(function (a, b) {
        const avA = (!a.available || a.available[qKey] !== false) ? 1 : 0;
        const avB = (!b.available || b.available[qKey] !== false) ? 1 : 0;
        if (avA !== avB) return avB - avA;
        return compareApplicantsForCourse_(a, b, c.normalizedCode, qKey);
      });

      let currentRank = 0;
      let prevApplicant = null;

      function nextDenseRank(appObj) {
        if (!prevApplicant) {
          currentRank = 1;
        } else if (!areApplicantsTied_(prevApplicant, appObj, c.normalizedCode, qKey)) {
          currentRank += 1;
        }
        prevApplicant = appObj;
        return currentRank;
      }

      const taken = takenSlots(c);
      let nextSlot = 0;
      sortedAppointed.forEach(function (slot) {
        const a = slot.applicant;
        const elig = a.eligibilityMap[c.normalizedCode];
        rankedResults.push({
          Quarter: c.quarterLabel,
          Course: c.displayCode,
          TAs_Needed: c.tasNeeded,
          Rank: nextDenseRank(a),
          Appointment_Status: 'Appoint',
          Assignment_Type: slot.assignmentType,
          Applicant_Name: a.name,
          Email: a.email,
          Program: a.program,
          Credential_Strength: elig.strengthLabel,
          Guaranteed_Funding: a.guaranteedFunding && a.guaranteedFunding[qKey] ? 'Yes' : 'No',
          C_Rank_Group: a.taCount <= 5 ? 'A (<=5 quarters)' : 'B (6+ quarters)',
          Seniority: a.seniorityText,
          TA_Quarters_History: a.taCount,
          Readiness_D1: a.isReady ? 'Yes' : 'No',
          ACM_Score_D2: a.acmScore !== null && a.acmScore !== undefined ? a.acmScore : '',
          CV_Status_D3: a.cvSubmitted ? 'Submitted' : 'Missing',
          Transcript_Status_D4: a.transcriptSubmitted ? 'Submitted' : 'Missing',
          Eligibility_Reasons: elig.reasons.join(' | ')
        });

        if (slot.isHeld) return;
        do { nextSlot++; } while (taken[nextSlot]);
        proposedAssignments.push({
          Quarter: c.quarterLabel,
          Course_Code: c.displayCode,
          Slot_Index: nextSlot,
          TA_Name: a.name,
          TA_Email: a.email,
          TA_Program: a.program,
          Guaranteed_Funding_Quarter: a.guaranteedFunding && a.guaranteedFunding[qKey] ? 'Yes' : 'No',
          Credential_Strength: elig.strengthLabel,
          Assignment_Source: slot.assignmentType,
          Assignment_Status: 'PROPOSED'
        });
      });

      waitlisted.forEach(function (a) {
        const elig = a.eligibilityMap[c.normalizedCode];
        const isDisplaced = displacedKeys.has([qKey, c.normalizedCode, a.emailLower].join('|'));
        const isUnavailable = Boolean(a.available && a.available[qKey] === false);
        const isManualWaitlist = decisions[[qKey, c.normalizedCode, a.emailLower].join('|')] === 'WAITLIST';
        const assignmentType = isDisplaced
          ? 'Displaced (Funded Student Accommodation)'
          : isManualWaitlist
          ? 'Waitlist (Manual Override)'
          : (isUnavailable ? 'Waitlist (Unavailable This Quarter)' : 'Waitlist');

        rankedResults.push({
          Quarter: c.quarterLabel,
          Course: c.displayCode,
          TAs_Needed: c.tasNeeded,
          Rank: nextDenseRank(a),
          Appointment_Status: 'Waitlist',
          Assignment_Type: assignmentType,
          Applicant_Name: a.name,
          Email: a.email,
          Program: a.program,
          Credential_Strength: elig.strengthLabel,
          Guaranteed_Funding: a.guaranteedFunding && a.guaranteedFunding[qKey] ? 'Yes' : 'No',
          C_Rank_Group: a.taCount <= 5 ? 'A (<=5 quarters)' : 'B (6+ quarters)',
          Seniority: a.seniorityText,
          TA_Quarters_History: a.taCount,
          Readiness_D1: a.isReady ? 'Yes' : 'No',
          ACM_Score_D2: a.acmScore !== null && a.acmScore !== undefined ? a.acmScore : '',
          CV_Status_D3: a.cvSubmitted ? 'Submitted' : 'Missing',
          Transcript_Status_D4: a.transcriptSubmitted ? 'Submitted' : 'Missing',
          Eligibility_Reasons: elig.reasons.join(' | ')
        });
      });
    });
  });

  return { rankedResults: rankedResults, proposedAssignments: proposedAssignments, displacements: displacements, warnings: warnings };
}

/**
 * Wave K5: Derives canonical forecast demand entries (`{ quarterKey, quarterLabel,
 * prefixKey, displayCode, normalizedCode, title, tasNeeded }`) from Ranked_Applicants
 * and non-declined Assignments whenever live Curriculum Forecast lacks rows for
 * the target cycle year (e.g., 2026-27-DRYRUN once live Forecast moves to 2027-28).
 */
function deriveForecastFromRankedAndAssignments_(rankedApplicants, assignments, cycle) {
  const ranked = Array.isArray(rankedApplicants) ? rankedApplicants : [];
  const asgs = Array.isArray(assignments) ? assignments : [];
  const cyc = cycle || {};
  const canon = deriveCanonicalCycleQuarters_(cyc);
  const cycleQuarterLabels = {
    AU: canon ? canon.AU : formatCanonicalQuarterCode_(cyc.Quarter_AU || 'AU', cyc),
    WI: canon ? canon.WI : formatCanonicalQuarterCode_(cyc.Quarter_WI || 'WI', cyc),
    SP: canon ? canon.SP : formatCanonicalQuarterCode_(cyc.Quarter_SP || 'SP', cyc),
    SU: canon ? canon.SU : formatCanonicalQuarterCode_(cyc.Quarter_SU || 'SU', cyc)
  };
  const qWeight = { AU: 1, WI: 2, SP: 3, SU: 4 };
  const byKey = {};

  ranked.forEach(function (r) {
    if (!r) return;
    const displayCode = String(r.Course || r.Course_Code || '').trim();
    const normCode = normCodeKey_(displayCode);
    if (!normCode) return;
    const qRaw = String(r.Quarter || '').trim();
    if (!quarterBelongsToCycle_(qRaw, cyc)) return;
    const qk = normalizeQuarterKey_(qRaw) || qRaw.slice(0, 2).toUpperCase();
    const qCanon = formatCanonicalQuarterCode_(qRaw || cycleQuarterLabels[qk] || qk, cyc);
    const ck = courseQuarterMatchKey_(displayCode, qCanon || qk);
    if (!byKey[ck]) {
      byKey[ck] = {
        quarterKey: qk,
        quarterLabel: qCanon || cycleQuarterLabels[qk] || qk,
        displayCode: displayCode,
        normalizedCode: normCode,
        title: String(r.Title || r.title || '').trim(),
        maxNeeded: 0,
        appointCount: 0,
        slotCount: 0,
        maxSlotIndex: 0,
        fromRanked: true
      };
    }
    const entry = byKey[ck];
    const needed = Number(r.TAs_Needed || 0);
    if (needed > entry.maxNeeded) entry.maxNeeded = needed;
    if (/^appoint/i.test(String(r.Appointment_Status || '').trim())) entry.appointCount++;
    if (!entry.title && (r.Title || r.title)) entry.title = String(r.Title || r.title).trim();
  });

  asgs.forEach(function (a) {
    if (!a) return;
    const st = String(a.Assignment_Status || 'PROPOSED').trim().toUpperCase();
    if (st === 'DECLINED') return;
    const displayCode = String(a.Course_Code || '').trim();
    const normCode = normCodeKey_(displayCode);
    if (!normCode) return;
    const qRaw = String(a.Quarter || '').trim();
    if (!quarterBelongsToCycle_(qRaw, cyc)) return;
    const qk = normalizeQuarterKey_(qRaw) || qRaw.slice(0, 2).toUpperCase();
    const qCanon = formatCanonicalQuarterCode_(qRaw || cycleQuarterLabels[qk] || qk, cyc);
    const ck = courseQuarterMatchKey_(displayCode, qCanon || qk);
    if (!byKey[ck]) {
      byKey[ck] = {
        quarterKey: qk,
        quarterLabel: qCanon || cycleQuarterLabels[qk] || qk,
        displayCode: displayCode,
        normalizedCode: normCode,
        title: '',
        maxNeeded: 0,
        appointCount: 0,
        slotCount: 0,
        maxSlotIndex: 0,
        fromRanked: false
      };
    }
    const entry = byKey[ck];
    entry.slotCount++;
    const sIdx = Number(a.Slot_Index || 0);
    if (sIdx > entry.maxSlotIndex) entry.maxSlotIndex = sIdx;
  });

  return Object.keys(byKey).map(function (ck) {
    const e = byKey[ck];
    const tasNeeded = e.fromRanked
      ? (e.maxNeeded > 0 ? e.maxNeeded : (e.appointCount > 0 ? e.appointCount : 1))
      : Math.max(1, e.maxSlotIndex, e.slotCount);
    const prefDisp = coursePrefixDisplay_(e.displayCode, '');
    return {
      quarterKey: e.quarterKey,
      quarterLabel: formatCanonicalQuarterCode_(e.quarterLabel || cycleQuarterLabels[e.quarterKey] || e.quarterKey, cyc),
      prefixKey: prefDisp.replace(/\s+/g, '').toUpperCase(),
      displayCode: e.displayCode,
      normalizedCode: e.normalizedCode,
      title: e.title || '',
      tasNeeded: tasNeeded
    };
  }).sort(function (a, b) {
    const qw = (qWeight[a.quarterKey] || 9) - (qWeight[b.quarterKey] || 9);
    if (qw !== 0) return qw;
    return String(a.displayCode).localeCompare(String(b.displayCode), undefined, { numeric: true });
  });
}

/**
 * Computes live Workbench Analytics (all legacy Allocation_Summary views PLUS
 * Guaranteed-Funding Guardrail, Offer Funnel, Annual Workload Balance,
 * Match Quality / Override Impact, and Course Continuity vs. First-Time TAs).
 *
 * 5th argument `rankedApplicants` is optional (defaults to []) for full
 * backward compatibility with 4-argument callers.
 */
function computeWorkbenchAnalytics_(applications, assignments, forecast, cycle, rankedApplicants) {
  const apps = applications || [];
  const asgs = (assignments || []).filter(function (a) {
    return a && quarterBelongsToCycle_(a.Quarter, cycle);
  });
  const fc = (forecast || []).filter(function (c) {
    return c && quarterBelongsToCycle_(c.quarterLabel || c.quarter || c.quarterKey, cycle);
  });
  const ranked = (rankedApplicants || []).filter(function (r) {
    return r && quarterBelongsToCycle_(r.Quarter, cycle);
  });
  const coverage = computeGuaranteedFundingCoverage_(apps, asgs, cycle);

  // Pre-index applicants & funding flags so assignment-level student tooltip lists resolve full names and stars
  const appByEmail = {};
  const fundedFlagsByEmail = {};
  const studentMetaByEmail = {};
  apps.forEach(function (app) {
    const em = String(app.Student_Email || '').trim().toLowerCase();
    if (!em) return;
    appByEmail[em] = app;
    const name = (String(app.First_Name || '') + ' ' + String(app.Last_Name || '')).trim() || em;
    const fundedFlags = typeof effectiveFundedFlags_ === 'function'
      ? effectiveFundedFlags_(app)
      : {
          AU: String(app.Self_Funded_AU || '').toUpperCase() === 'YES',
          WI: String(app.Self_Funded_WI || '').toUpperCase() === 'YES',
          SP: String(app.Self_Funded_SP || '').toUpperCase() === 'YES',
          verified: false
        };
    fundedFlagsByEmail[em] = fundedFlags;
    studentMetaByEmail[em] = {
      name: name,
      email: em,
      funded: Boolean(fundedFlags.AU || fundedFlags.WI || fundedFlags.SP)
    };
  });

  function asgStudentRef(a) {
    const em = String((a && a.TA_Email) || '').trim().toLowerCase();
    const base = studentMetaByEmail[em];
    const funded = Boolean(
      (base && base.funded) ||
      String((a && a.Guaranteed_Funding_Quarter) || '').toLowerCase() === 'yes'
    );
    return {
      name: (base && base.name) || String((a && a.TA_Name) || em).trim() || em,
      email: em,
      funded: funded,
      course: String((a && a.Course_Code) || '').trim(),
      quarter: String((a && a.Quarter) || '').trim()
    };
  }

  const activeStatuses = ['PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT', 'CHANGE_PENDING', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE', 'COMPLETED'];
  const funnel = { PROPOSED: 0, READY_TO_NOTIFY: 0, OFFER_SENT: 0, CHANGE_SENT: 0, ACCEPTED: 0, DECLINED: 0, ACTIVE: 0, COMPLETED: 0 };
  const matchQuality = { priorTaHistory: 0, satisfies: 0, relevantTo: 0, manualOverride: 0, other: 0 };
  const matchQualityStudents = { priorTaHistory: [], satisfies: [], relevantTo: [], manualOverride: [], other: [] };
  const studentQuarters = {};      // email -> Set(normalized quarterKey)
  const studentQuarterLabels = {}; // email -> Set(display quarter)
  const doubleBookings = [];
  const studentQCourse = {};       // email|quarterKey -> { quarterLabel, courses: [] }
  const studentActiveByQ = {};     // email|quarterKey -> [assignment]
  const activeAssignmentsByEmail = {}; // email -> [{ course, quarter, status }]
  const byCourseLevel = {};
  const filledByCourseQ = {};      // courseQuarterMatchKey_(course, q) -> count
  const filledByPrefixQ = {};      // prefix|quarterKey -> count

  asgs.forEach(function (a) {
    const st = String(a.Assignment_Status || 'PROPOSED').toUpperCase().trim();
    if (funnel[st] !== undefined) funnel[st]++;

    if (activeStatuses.indexOf(st) === -1) return;
    const em = String(a.TA_Email || '').trim().toLowerCase();
    const qRaw = String(a.Quarter || '').trim();
    const qk = normalizeQuarterKey_(qRaw) || qRaw;
    const course = String(a.Course_Code || '').trim();
    const prefix = coursePrefixDisplay_(course, '');
    const sRef = asgStudentRef(a);

    if (em) {
      if (!studentQuarters[em]) studentQuarters[em] = new Set();
      studentQuarters[em].add(qk);
      if (!studentQuarterLabels[em]) studentQuarterLabels[em] = new Set();
      studentQuarterLabels[em].add(qRaw || qk);

      const eqKey = em + '|' + qk;
      if (!studentQCourse[eqKey]) studentQCourse[eqKey] = { quarterLabel: qRaw || qk, courses: [] };
      studentQCourse[eqKey].courses.push(course);
      if (!studentActiveByQ[eqKey]) studentActiveByQ[eqKey] = [];
      studentActiveByQ[eqKey].push(a);

      if (!activeAssignmentsByEmail[em]) activeAssignmentsByEmail[em] = [];
      activeAssignmentsByEmail[em].push({ course: course, quarter: qRaw || qk, status: st });
    }

    const cs = String(a.Credential_Strength || '');
    const src = String(a.Assignment_Source || '');
    if (/Manual Override/i.test(src)) {
      matchQuality.manualOverride++;
      matchQualityStudents.manualOverride.push(sRef);
    } else if (cs === 'Prior TA History') {
      matchQuality.priorTaHistory++;
      matchQualityStudents.priorTaHistory.push(sRef);
    } else if (cs === 'Satisfies') {
      matchQuality.satisfies++;
      matchQualityStudents.satisfies.push(sRef);
    } else if (cs === 'Relevant To') {
      matchQuality.relevantTo++;
      matchQualityStudents.relevantTo.push(sRef);
    } else {
      matchQuality.other++;
      matchQualityStudents.other.push(sRef);
    }

    const lm = course.match(/\s*(\d)\d{2}/);
    const lvl = lm ? (lm[1] + '00-level') : 'Other';
    if (!byCourseLevel[lvl]) {
      byCourseLevel[lvl] = {
        guaranteed: 0,
        nonGuaranteed: 0,
        total: 0,
        guaranteedStudents: [],
        nonGuaranteedStudents: [],
        allStudents: []
      };
    }
    if (String(a.Guaranteed_Funding_Quarter || '').toLowerCase() === 'yes') {
      byCourseLevel[lvl].guaranteed++;
      byCourseLevel[lvl].guaranteedStudents.push(sRef);
    } else {
      byCourseLevel[lvl].nonGuaranteed++;
      byCourseLevel[lvl].nonGuaranteedStudents.push(sRef);
    }
    byCourseLevel[lvl].total++;
    byCourseLevel[lvl].allStudents.push(sRef);

    const hasTaAssigned = Boolean(String(a.TA_Email || '').trim() || String(a.TA_Name || '').trim());
    if (hasTaAssigned) {
      const ck = courseQuarterMatchKey_(course, qRaw);
      filledByCourseQ[ck] = (filledByCourseQ[ck] || 0) + 1;
      const pqk = prefix + '|' + qk;
      filledByPrefixQ[pqk] = (filledByPrefixQ[pqk] || 0) + 1;
    }
  });

  Object.keys(studentQCourse).forEach(function (eqKey) {
    if (studentQCourse[eqKey].courses.length > 1) {
      const parts = eqKey.split('|');
      doubleBookings.push({
        studentEmail: parts[0],
        quarter: studentQCourse[eqKey].quarterLabel,
        quarterKey: parts[1],
        courses: studentQCourse[eqKey].courses
      });
    }
  });

  // --- Applicant Pool Statistics (legacy Sec 1-3) + Workload Balance + First-Time TAs + Missing Docs ---
  const workloadCounts = { 0: 0, 1: 0, 2: 0, '3+': 0 };
  const workloadBalanceStudents = { 0: [], 1: [], 2: [], '3+': [] };
  const firstTimeTAs = [];
  const firstTimeCrossTab = [];
  const missingDocsD34 = [];
  const poolByProgMap = {};
  const seniorityTiers = ['PhD Candidate', 'Obtained UW MA', 'Pre-comprehensive'];
  const seniorityPoolMap = {};
  seniorityTiers.forEach(function (tier) {
    seniorityPoolMap[tier] = { seniority: tier, total: 0, byProgram: {}, students: [] };
  });
  const taHistCounts = { '0': 0, '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6+': 0 };
  const taHistStudents = { '0': [], '1': [], '2': [], '3': [], '4': [], '5': [], '6+': [] };
  const guaranteedPlacementGrid = [];
  const totalAllStudents = [];
  const totalEligibleStudents = [];
  const totalIneligibleStudents = [];
  const totalAssignedStudents = [];
  const seenAssignedGlobal = {};
  const seenAssignedByProg = {};

  apps.forEach(function (app) {
    const em = String(app.Student_Email || '').trim().toLowerCase();
    const name = (String(app.First_Name || '') + ' ' + String(app.Last_Name || '')).trim() || em;
    const prog = String(app.Program || 'Unspecified').trim() || 'Unspecified';
    const isIneligible = String(app.Academic_Alert || '').toUpperCase().indexOf('YES') !== -1;
    const sen = canonicalSeniorityLabel_(app.Seniority);
    const taCount = Number(app.Prior_TA_Count || 0);
    const fundedFlags = fundedFlagsByEmail[em] || { AU: false, WI: false, SP: false, verified: false };
    const hasAnyFunding = Boolean(fundedFlags.AU || fundedFlags.WI || fundedFlags.SP);
    const stuRef = { name: name, email: em, funded: hasAnyFunding };

    // 1. Applicant pool by program
    if (!poolByProgMap[prog]) {
      poolByProgMap[prog] = {
        program: prog,
        total: 0,
        eligible: 0,
        assigned: 0,
        ineligible: 0,
        allStudents: [],
        eligibleStudents: [],
        assignedStudents: [],
        ineligibleStudents: []
      };
      seenAssignedByProg[prog] = {};
    }
    poolByProgMap[prog].total++;
    poolByProgMap[prog].allStudents.push(stuRef);
    totalAllStudents.push(stuRef);
    if (isIneligible) {
      poolByProgMap[prog].ineligible++;
      poolByProgMap[prog].ineligibleStudents.push(stuRef);
      totalIneligibleStudents.push(stuRef);
    } else {
      poolByProgMap[prog].eligible++;
      poolByProgMap[prog].eligibleStudents.push(stuRef);
      totalEligibleStudents.push(stuRef);
    }
    const stuActiveAsgs = em ? (activeAssignmentsByEmail[em] || []) : [];
    if (stuActiveAsgs.length > 0) {
      const courseParts = stuActiveAsgs.map(function (x) {
        return [x.course, x.quarter].filter(Boolean).join(' ');
      }).filter(Boolean);
      const assignedLabel = name + (courseParts.length ? (' (' + courseParts.join(', ') + ')') : '');
      if (!seenAssignedByProg[prog][em]) {
        seenAssignedByProg[prog][em] = true;
        poolByProgMap[prog].assigned++;
        poolByProgMap[prog].assignedStudents.push(assignedLabel);
      }
      if (!seenAssignedGlobal[em]) {
        seenAssignedGlobal[em] = true;
        totalAssignedStudents.push(assignedLabel);
      }
    }

    // 2. Seniority pool x program
    seniorityPoolMap[sen].total++;
    seniorityPoolMap[sen].byProgram[prog] = (seniorityPoolMap[sen].byProgram[prog] || 0) + 1;
    seniorityPoolMap[sen].students.push(stuRef);

    // 3. Prior TA history distribution (0..5, 6+)
    const bucketKey = taCount >= 6 ? '6+' : String(Math.max(0, Math.floor(taCount)));
    if (taHistCounts[bucketKey] !== undefined) {
      taHistCounts[bucketKey]++;
      taHistStudents[bucketKey].push(stuRef);
    }

    // 4. Workload balance & First-Time TAs
    const n = studentQuarters[em] ? studentQuarters[em].size : 0;
    const wlKey = n >= 3 ? '3+' : n;
    workloadCounts[wlKey]++;
    workloadBalanceStudents[wlKey].push(stuRef);

    if (n > 0 && taCount === 0) {
      firstTimeTAs.push({
        email: em,
        name: name,
        program: prog,
        guaranteedFunding: hasAnyFunding,
        quartersAssigned: Array.from(studentQuarterLabels[em] || [])
      });
      firstTimeCrossTab.push({
        email: em,
        name: name,
        program: prog,
        guaranteedFunding: hasAnyFunding,
        quarters: {
          AU: (studentActiveByQ[em + '|AU'] || []).map(function (x) { return x.Course_Code; }),
          WI: (studentActiveByQ[em + '|WI'] || []).map(function (x) { return x.Course_Code; }),
          SP: (studentActiveByQ[em + '|SP'] || []).map(function (x) { return x.Course_Code; })
        },
        totalQuarters: n
      });
    }

    // 5. Missing D.3 CV only (D.4 transcripts are accessed directly via MyGrad)
    const missingCv = !String(app.CV_File_ID || '').trim();
    if (missingCv) {
      missingDocsD34.push({
        email: em,
        name: name,
        program: prog,
        missingCv: true,
        missingTranscript: false,
        missingBoth: false
      });
    }

    // 6. Guaranteed Funding Placement Grid
    if (hasAnyFunding && !isIneligible) {
      const qCells = {};
      ['AU', 'WI', 'SP'].forEach(function (qk) {
        const isFundedQ = Boolean(fundedFlags[qk]);
        const hits = studentActiveByQ[em + '|' + qk] || [];
        let cellStatus = 'NONE';
        if (!isFundedQ) {
          cellStatus = hits.length ? 'OPEN_PLACED' : 'NONE';
        } else if (hits.length === 0) {
          cellStatus = app.Funding_Exception_Note ? 'EXEMPT' : 'UNPLACED';
        } else {
          const src = String(hits[0].Assignment_Source || '');
          if (/Manual Override/i.test(src)) cellStatus = 'Manual Override';
          else if (/Displacement/i.test(src)) cellStatus = 'Displacement [D]';
          else if (/Fallback/i.test(src)) cellStatus = 'Fallback';
          else if (/Field Match/i.test(src)) cellStatus = 'Field Match';
          else cellStatus = String(hits[0].Credential_Strength || 'Placed');
        }
        qCells[qk] = {
          funded: isFundedQ,
          status: cellStatus,
          courses: hits.map(function (h) { return h.Course_Code; })
        };
      });
      guaranteedPlacementGrid.push({
        studentEmail: em,
        studentName: name,
        program: prog,
        verified: Boolean(fundedFlags.verified),
        quarters: qCells
      });
    }
  });

  const applicantPoolRows = Object.keys(poolByProgMap).map(function (k) { return poolByProgMap[k]; })
    .sort(function (a, b) { return b.total - a.total || a.program.localeCompare(b.program); });
  const applicantPoolByProgram = {
    rows: applicantPoolRows,
    totals: {
      total: apps.length,
      eligible: applicantPoolRows.reduce(function (s, r) { return s + r.eligible; }, 0),
      assigned: totalAssignedStudents.length,
      ineligible: applicantPoolRows.reduce(function (s, r) { return s + r.ineligible; }, 0),
      allStudents: totalAllStudents,
      eligibleStudents: totalEligibleStudents,
      assignedStudents: totalAssignedStudents,
      ineligibleStudents: totalIneligibleStudents
    }
  };

  const programNames = applicantPoolRows.map(function (r) { return r.program; });
  const seniorityPool = {
    programs: programNames,
    rows: seniorityTiers.map(function (t) { return seniorityPoolMap[t]; }),
    total: apps.length
  };

  const taHistoryKeys = ['0', '1', '2', '3', '4', '5', '6+'];
  const taHistoryBuckets = taHistoryKeys.map(function (k) {
    const cnt = taHistCounts[k] || 0;
    return {
      label: k,
      count: cnt,
      pct: apps.length ? Math.round((cnt / apps.length) * 1000) / 10 : 0,
      group: k === '6+' ? 'B (6+)' : 'A (<=5)',
      students: taHistStudents[k] || []
    };
  });
  const taHistoryDist = {
    buckets: taHistoryBuckets,
    underOrEqual5: taHistoryBuckets.slice(0, 6).reduce(function (s, b) { return s + b.count; }, 0),
    sixPlus: taHistCounts['6+'] || 0,
    total: apps.length
  };

  // --- Seniority Placement Summary for Appointed TAs (legacy Sec 9) ---
  const appointedBySen = { 'PhD Candidate': 0, 'Obtained UW MA': 0, 'Pre-comprehensive': 0 };
  const appointedStudentsBySen = { 'PhD Candidate': [], 'Obtained UW MA': [], 'Pre-comprehensive': [] };
  let totalAppointed = 0;
  asgs.forEach(function (a) {
    const st = String(a.Assignment_Status || 'PROPOSED').toUpperCase().trim();
    if (activeStatuses.indexOf(st) === -1) return;
    const em = String(a.TA_Email || '').trim().toLowerCase();
    if (!em) return;
    const app = appByEmail[em];
    const sen = canonicalSeniorityLabel_(app ? app.Seniority : (a.Seniority || ''));
    appointedBySen[sen] = (appointedBySen[sen] || 0) + 1;
    appointedStudentsBySen[sen].push(asgStudentRef(a));
    totalAppointed++;
  });
  const seniorityAppointed = {
    totalAppointed: totalAppointed,
    rows: seniorityTiers.map(function (tier) {
      const cnt = appointedBySen[tier] || 0;
      const poolCnt = seniorityPoolMap[tier].total || 0;
      return {
        seniority: tier,
        appointed: cnt,
        pct: totalAppointed ? Math.round((cnt / totalAppointed) * 1000) / 10 : 0,
        poolCount: poolCnt,
        poolPct: apps.length ? Math.round((poolCnt / apps.length) * 1000) / 10 : 0,
        appointedStudents: appointedStudentsBySen[tier] || [],
        poolStudents: seniorityPoolMap[tier].students || []
      };
    })
  };

  // --- Index deduplicated rankedApplicants by course+quarter for courseFill & waitlistDepth ---
  const dedupedRanked = dedupeRankedApplicantsByCourseQuarter_(ranked, asgs);
  const rankedByCourseQ = {};
  dedupedRanked.forEach(function (r) {
    const ck = courseQuarterMatchKey_(r.Course, r.Quarter);
    if (!rankedByCourseQ[ck]) rankedByCourseQ[ck] = [];
    rankedByCourseQ[ck].push(r);
  });

  // Track actively assigned student identities per course+quarter so waitlisted counts
  // stay aligned with live Assignments immediately after manual promotion/edits.
  const activeAssignedIdentitiesByCourseQ = {};
  asgs.forEach(function (a) {
    const st = String(a.Assignment_Status || 'PROPOSED').trim().toUpperCase();
    if (activeStatuses.indexOf(st) === -1) return;
    const ck = courseQuarterMatchKey_(a.Course_Code, a.Quarter);
    if (!activeAssignedIdentitiesByCourseQ[ck]) {
      activeAssignedIdentitiesByCourseQ[ck] = { emails: {}, names: {} };
    }
    const em = normalizeRankedEmailKey_(a.TA_Email);
    const nk = normalizeRankedStudentNameKey_(a.TA_Name);
    if (em) activeAssignedIdentitiesByCourseQ[ck].emails[em] = true;
    if (nk) activeAssignedIdentitiesByCourseQ[ck].names[nk] = true;
  });

  function isCandidateWaitlistedInCourse_(r, ck) {
    const activeIds = activeAssignedIdentitiesByCourseQ[ck];
    if (activeIds) {
      const em = normalizeRankedEmailKey_(r.Email);
      const nk = normalizeRankedStudentNameKey_(r.Applicant_Name);
      if ((em && activeIds.emails[em]) || (nk && activeIds.names[nk])) {
        return false;
      }
    }
    return String(r.Appointment_Status || '').trim().toLowerCase() === 'waitlist';
  }

  // --- Course Fill Rate & Waitlist Depth (legacy Sec 4 & 7, Wave K5 fallback, Wave R6 dedup) ---
  const activeFcByKey = {};
  const activeFc = [];
  fc.filter(function (c) { return Number(c.tasNeeded) > 0; }).forEach(function (c) {
    const qLabel = c.quarterLabel || c.quarter || c.quarterKey || '';
    const ck = courseQuarterMatchKey_(c.displayCode, qLabel);
    if (!activeFcByKey[ck]) {
      const copy = Object.assign({}, c, { tasNeeded: Number(c.tasNeeded) });
      activeFcByKey[ck] = copy;
      activeFc.push(copy);
    } else {
      activeFcByKey[ck].tasNeeded += Number(c.tasNeeded);
      if (!activeFcByKey[ck].title && (c.title || c.Title)) {
        activeFcByKey[ck].title = String(c.title || c.Title).trim();
      }
    }
  });
  if (dedupedRanked.length || asgs.length) {
    const derivedFc = deriveForecastFromRankedAndAssignments_(dedupedRanked, asgs, cycle);
    derivedFc.forEach(function (dc) {
      const ck = courseQuarterMatchKey_(dc.displayCode, dc.quarterLabel || dc.quarterKey);
      if (!activeFcByKey[ck]) {
        activeFcByKey[ck] = dc;
        activeFc.push(dc);
      }
    });
  }
  const courseFill = activeFc.map(function (c) {
    const qLabelRaw = c.quarterLabel || c.quarter || '';
    const qk = normalizeQuarterKey_(c.quarterKey || qLabelRaw);
    const qLabel = formatCanonicalQuarterCode_(qLabelRaw || qk, cycle) || qLabelRaw || qk;
    const ck = courseQuarterMatchKey_(c.displayCode, qLabel || qk);
    const filled = filledByCourseQ[ck] || 0;
    const needed = Number(c.tasNeeded);
    const rRows = rankedByCourseQ[ck] || [];
    const eligible = rRows.length;
    const waitlisted = rRows.filter(function (r) {
      return isCandidateWaitlistedInCourse_(r, ck);
    }).length;
    return {
      course: c.displayCode,
      title: String(c.title || c.Title || '').trim(),
      normalizedCode: c.normalizedCode || normCodeKey_(c.displayCode),
      prefix: coursePrefixDisplay_(c.displayCode, c.prefixKey),
      quarter: qLabel || qk,
      quarterKey: qk,
      slotsNeeded: needed,
      filled: filled,
      gap: needed - filled,
      eligible: eligible,
      waitlisted: waitlisted,
      zeroBuffer: eligible > 0 && eligible <= needed
    };
  });

  const waitlistDepth = courseFill.map(function (cf) {
    const ck = courseQuarterMatchKey_(cf.course, cf.quarter);
    const wRows = (rankedByCourseQ[ck] || []).filter(function (r) {
      return isCandidateWaitlistedInCourse_(r, ck);
    });
    return {
      course: cf.course,
      quarter: cf.quarter,
      quarterKey: cf.quarterKey,
      slotsNeeded: cf.slotsNeeded,
      filled: cf.filled,
      gap: cf.gap,
      eligible: cf.eligible,
      waitlisted: wRows.length,
      priorTaWaitlist: wRows.filter(function (r) { return String(r.Credential_Strength) === 'Prior TA History'; }).length,
      satisfiesWaitlist: wRows.filter(function (r) { return String(r.Credential_Strength) === 'Satisfies'; }).length,
      relevantWaitlist: wRows.filter(function (r) { return String(r.Credential_Strength) === 'Relevant To'; }).length,
      zeroBuffer: cf.eligible <= cf.slotsNeeded
    };
  });

  // --- TA Requests by Prefix and Quarter (legacy Sec 10) ---
  const defaultPrefixes = ['ANTH', 'ARCHY', 'BIO A'];
  const extraPrefixes = Array.from(new Set(courseFill.map(function (cf) { return cf.prefix; })))
    .filter(function (p) { return defaultPrefixes.indexOf(p) === -1; });
  const prefixes = defaultPrefixes.concat(extraPrefixes);

  const qOrder = ['AU', 'WI', 'SP'];
  const canonCycleQ = deriveCanonicalCycleQuarters_(cycle);
  const qLabelByKey = {
    AU: (canonCycleQ && canonCycleQ.AU) || formatCanonicalQuarterCode_((cycle && cycle.Quarter_AU) || 'AUT', cycle),
    WI: (canonCycleQ && canonCycleQ.WI) || formatCanonicalQuarterCode_((cycle && cycle.Quarter_WI) || 'WIN', cycle),
    SP: (canonCycleQ && canonCycleQ.SP) || formatCanonicalQuarterCode_((cycle && cycle.Quarter_SP) || 'SPR', cycle)
  };
  courseFill.forEach(function (cf) {
    if (cf.quarterKey && qOrder.indexOf(cf.quarterKey) === -1) qOrder.push(cf.quarterKey);
    if (cf.quarterKey && cf.quarter && !qLabelByKey[cf.quarterKey]) qLabelByKey[cf.quarterKey] = cf.quarter;
  });

  const matrix = {};
  const prefixTotals = {};
  const quarterTotals = {};
  qOrder.forEach(function (qk) { quarterTotals[qk] = { requested: 0, filled: 0, gap: 0, courses: [] }; });
  let grandRequested = 0;
  let grandFilled = 0;
  const grandCourses = [];

  prefixes.forEach(function (pref) {
    matrix[pref] = {};
    prefixTotals[pref] = { requested: 0, filled: 0, gap: 0, courses: [] };
    qOrder.forEach(function (qk) {
      const cellItems = courseFill.filter(function (cf) { return cf.prefix === pref && cf.quarterKey === qk; });
      const cellCourses = cellItems.map(function (cf) {
        return {
          code: cf.course,
          title: cf.title || '',
          filled: cf.filled,
          requested: cf.slotsNeeded,
          quarter: cf.quarter
        };
      });
      const req = cellItems.reduce(function (s, cf) { return s + cf.slotsNeeded; }, 0);
      const fil = filledByPrefixQ[pref + '|' + qk] || 0;
      const gap = req - fil;
      matrix[pref][qk] = { requested: req, filled: fil, gap: gap, courses: cellCourses };
      prefixTotals[pref].requested += req;
      prefixTotals[pref].filled += fil;
      prefixTotals[pref].gap += gap;
      prefixTotals[pref].courses = prefixTotals[pref].courses.concat(cellCourses);
      quarterTotals[qk].requested += req;
      quarterTotals[qk].filled += fil;
      quarterTotals[qk].gap += gap;
      quarterTotals[qk].courses = quarterTotals[qk].courses.concat(cellCourses);
      grandRequested += req;
      grandFilled += fil;
      cellCourses.forEach(function (cc) { grandCourses.push(cc); });
    });
  });

  const requestsByPrefixQuarter = {
    prefixes: prefixes,
    quarters: qOrder.map(function (qk) { return { key: qk, label: qLabelByKey[qk] || qk }; }),
    matrix: matrix,
    prefixTotals: prefixTotals,
    quarterTotals: quarterTotals,
    grandTotal: { requested: grandRequested, filled: grandFilled, gap: grandRequested - grandFilled, courses: grandCourses }
  };

  const guaranteedAccommodationHints = computeGuaranteedAccommodationHints_(
    guaranteedPlacementGrid,
    asgs,
    courseFill,
    cycle
  );

  return {
    guaranteedCoverage: coverage,
    funnel: funnel,
    matchQuality: matchQuality,
    matchQualityStudents: matchQualityStudents,
    workloadBalance: workloadCounts,
    workloadBalanceStudents: workloadBalanceStudents,
    doubleBookings: doubleBookings,
    firstTimeTAs: firstTimeTAs,
    firstTimeCrossTab: firstTimeCrossTab,
    byCourseLevel: byCourseLevel,
    courseFill: courseFill,
    applicantPoolByProgram: applicantPoolByProgram,
    seniorityPool: seniorityPool,
    taHistoryDist: taHistoryDist,
    seniorityAppointed: seniorityAppointed,
    requestsByPrefixQuarter: requestsByPrefixQuarter,
    guaranteedPlacementGrid: guaranteedPlacementGrid,
    guaranteedAccommodationHints: guaranteedAccommodationHints,
    waitlistDepth: waitlistDepth,
    missingDocsD34: missingDocsD34,
    missingTranscriptCount: 0
  };
}

/**
 * Pure helper: identifies guaranteed-funding student-quarters that are either
 * UNPLACED or placed in a cross-field Fallback, and surfaces same-prefix
 * unfilled or non-funded Open Pool slots for GPC / instructor consultation
 * under ASE Part I, General Provisions #1/#2 (preserving automatic C.1 > C.2).
 */
function computeGuaranteedAccommodationHints_(guaranteedPlacementGrid, assignments, courseFill, cycle) {
  const grid = Array.isArray(guaranteedPlacementGrid) ? guaranteedPlacementGrid : [];
  const asgs = Array.isArray(assignments) ? assignments : [];
  const cfList = Array.isArray(courseFill) ? courseFill : [];
  if (!grid.length) return [];

  const activeStatuses = {
    PROPOSED: 1, READY_TO_NOTIFY: 1, OFFER_SENT: 1,
    CHANGE_PENDING: 1, CHANGE_SENT: 1, ACCEPTED: 1, ACTIVE: 1, COMPLETED: 1
  };
  const statusWeight = {
    PROPOSED: 1, READY_TO_NOTIFY: 2, OFFER_SENT: 3, CHANGE_PENDING: 3,
    CHANGE_SENT: 4, ACCEPTED: 5, ACTIVE: 6, COMPLETED: 7
  };

  // Reverse map CONFIG.FIELD_MATCH_MAP -> display prefix ('ARCHY', 'ANTH', 'BIO A')
  const fieldMap = (typeof CONFIG !== 'undefined' && CONFIG && CONFIG.FIELD_MATCH_MAP) ? CONFIG.FIELD_MATCH_MAP : {};
  const progToPrefix = {};
  Object.keys(fieldMap).forEach(function (prefKey) {
    const prog = String(fieldMap[prefKey] || '').trim().toLowerCase();
    if (prog) progToPrefix[prog] = coursePrefixDisplay_('', prefKey);
  });

  function resolveHomePrefix(program) {
    const p = String(program || '').trim().toLowerCase();
    if (!p) return '';
    if (progToPrefix[p]) return progToPrefix[p];
    if (p.indexOf('bio') !== -1) return 'BIO A';
    if (p.indexOf('arch') !== -1) return 'ARCHY';
    if (p.indexOf('socio') !== -1) return 'ANTH';
    return '';
  }

  // Index active assignments by courseQuarterMatchKey_
  const activeAsgsByCourseQ = {};
  asgs.forEach(function (a) {
    if (!a) return;
    const st = String(a.Assignment_Status || 'PROPOSED').trim().toUpperCase();
    if (!activeStatuses[st]) return;
    const ck = courseQuarterMatchKey_(a.Course_Code, a.Quarter);
    if (!activeAsgsByCourseQ[ck]) activeAsgsByCourseQ[ck] = [];
    activeAsgsByCourseQ[ck].push(a);
  });

  const canonQ = deriveCanonicalCycleQuarters_(cycle);
  const qLabels = {
    AU: (canonQ && canonQ.AU) || formatCanonicalQuarterCode_((cycle && cycle.Quarter_AU) || 'AUT', cycle),
    WI: (canonQ && canonQ.WI) || formatCanonicalQuarterCode_((cycle && cycle.Quarter_WI) || 'WIN', cycle),
    SP: (canonQ && canonQ.SP) || formatCanonicalQuarterCode_((cycle && cycle.Quarter_SP) || 'SPR', cycle)
  };
  const qOrder = { AU: 1, WI: 2, SP: 3 };
  const hints = [];

  grid.forEach(function (g) {
    if (!g || !g.quarters) return;
    const homePrefix = resolveHomePrefix(g.program);
    const stuEmail = String(g.studentEmail || '').trim().toLowerCase();

    ['AU', 'WI', 'SP'].forEach(function (qk) {
      const cell = g.quarters[qk];
      if (!cell || !cell.funded) return;
      const stStr = String(cell.status || '');
      const isUnplaced = stStr === 'UNPLACED';
      const isFallback = /Fallback/i.test(stStr);
      if (!isUnplaced && !isFallback) return;

      const qLabel = qLabels[qk] || qk;
      const suggestions = [];

      if (homePrefix) {
        const samePrefixCourses = cfList.filter(function (cf) {
          return cf && cf.quarterKey === qk && cf.prefix === homePrefix && Number(cf.slotsNeeded || 0) > 0;
        });

        samePrefixCourses.forEach(function (cf) {
          const ck = courseQuarterMatchKey_(cf.course, cf.quarter || qLabel);
          const courseAsgs = activeAsgsByCourseQ[ck] || [];
          const alreadyHere = courseAsgs.some(function (a) {
            return String(a.TA_Email || '').trim().toLowerCase() === stuEmail;
          });
          if (alreadyHere) return;

          const usedSlots = {};
          courseAsgs.forEach(function (a) {
            const si = Number(a.Slot_Index || 0);
            if (si > 0) usedSlots[si] = true;
          });

          // 1. Unfilled same-prefix slot (if any)
          const needed = Number(cf.slotsNeeded || 0);
          if (courseAsgs.length < needed) {
            let openSlotIdx = 1;
            while (usedSlots[openSlotIdx] && openSlotIdx <= needed) openSlotIdx++;
            suggestions.push({
              courseCode: cf.course,
              courseTitle: cf.title || '',
              quarter: cf.quarter || qLabel,
              quarterKey: qk,
              slotIndex: openSlotIdx,
              isOpenSlot: true,
              currentHolderName: '',
              currentHolderEmail: '',
              currentHolderStatus: '',
              currentHolderSource: ''
            });
          }

          // 2. Active non-funded Open Pool holders in same-prefix course
          courseAsgs.forEach(function (a) {
            if (String(a.Guaranteed_Funding_Quarter || '').trim().toLowerCase() === 'yes') return;
            suggestions.push({
              courseCode: cf.course,
              courseTitle: cf.title || '',
              quarter: cf.quarter || qLabel,
              quarterKey: qk,
              slotIndex: Math.max(1, Number(a.Slot_Index || 1)),
              isOpenSlot: false,
              currentHolderName: String(a.TA_Name || a.TA_Email || '').trim(),
              currentHolderEmail: String(a.TA_Email || '').trim().toLowerCase(),
              currentHolderStatus: String(a.Assignment_Status || 'PROPOSED').trim().toUpperCase(),
              currentHolderSource: String(a.Assignment_Source || 'Open Pool').trim()
            });
          });
        });

        suggestions.sort(function (a, b) {
          if (a.isOpenSlot !== b.isOpenSlot) return a.isOpenSlot ? -1 : 1;
          const swA = statusWeight[a.currentHolderStatus] || 99;
          const swB = statusWeight[b.currentHolderStatus] || 99;
          if (swA !== swB) return swA - swB;
          const cc = String(a.courseCode || '').localeCompare(String(b.courseCode || ''), undefined, { numeric: true });
          if (cc !== 0) return cc;
          return (a.slotIndex || 1) - (b.slotIndex || 1);
        });
      }

      hints.push({
        kind: isUnplaced ? 'UNPLACED' : 'CROSS_FIELD_FALLBACK',
        studentName: g.studentName || stuEmail,
        studentEmail: stuEmail,
        program: g.program || '',
        homePrefix: homePrefix,
        quarterKey: qk,
        quarterLabel: qLabel,
        currentStatus: stStr,
        currentCourses: Array.isArray(cell.courses) ? cell.courses.slice() : [],
        policyRef: isUnplaced ? 'ASE Part I, General Provisions #1' : 'ASE Part I, General Provisions #1/#2',
        suggestions: suggestions
      });
    });
  });

  hints.sort(function (a, b) {
    if (a.kind !== b.kind) return a.kind === 'UNPLACED' ? -1 : 1;
    const qDiff = (qOrder[a.quarterKey] || 9) - (qOrder[b.quarterKey] || 9);
    if (qDiff !== 0) return qDiff;
    return String(a.studentName || '').localeCompare(String(b.studentName || ''));
  });

  return hints;
}

/**
 * Pure helper (Wave AA4): apply active UW Policy 3.7 blocking alerts
 * (`ALERT`, `FINAL_ALERT`, `DROP`) to Applications rows so those students
 * are marked ineligible across TA ranking and Workbench analytics, while
 * informal `NOTIFICATION` and `RESOLVED` students remain eligible.
 */
function applyPolicy37EligibilityToApplications_(applications, policy37Alerts) {
  const alerts = policy37Alerts || {};
  return (applications || []).map(function (app) {
    if (!app || typeof app !== 'object') return app;
    const em = String(app.Student_Email || app.email || '').trim().toLowerCase();
    const hit = em ? alerts[em] : null;
    if (hit && hit.blocksTaEligibility) {
      const label = String(hit.stageLabel || hit.stage || 'Academic Alert').trim();
      return Object.assign({}, app, {
        Academic_Alert: 'YES (Policy 3.7 ' + label + ')',
        Policy37_Stage: String(hit.stage || '').trim().toUpperCase()
      });
    }
    return app;
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normCodeKey_,
    normalizeQuarterKey_,
    deriveCanonicalCycleQuarters_,
    formatCanonicalQuarterCode_,
    quarterBelongsToCycle_,
    courseQuarterMatchKey_,
    normalizeRankedEmailKey_,
    normalizeRankedStudentNameKey_,
    dedupeRankedApplicantsByCourseQuarter_,
    expandCourseCodeKeys_,
    isInDepartmentProgram_,
    seniorityScoreFromText_,
    canonicalSeniorityLabel_,
    coursePrefixDisplay_,
    buildStructuredEligibilityMap_,
    findUnlistedForecastCourseKeys_,
    comparePolicyCriteria_,
    areApplicantsTied_,
    compareApplicantsForCourse_,
    matchFundedStudentsToQuarterCourses_,
    runAllocationAlgorithm_,
    buildRankingConstraints_,
    deriveForecastFromRankedAndAssignments_,
    computeWorkbenchAnalytics_,
    computeGuaranteedAccommodationHints_,
    applyPolicy37EligibilityToApplications_
  };
}
