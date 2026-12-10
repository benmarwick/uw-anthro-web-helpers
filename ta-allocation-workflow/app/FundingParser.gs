/**
 * Phase 3 + Wave B (Q6): Guaranteed Funding Offer Letter OCR Parser,
 * Multi-Year Funding Ledger, Legacy Batch Importer & Hard Coverage Guardrail
 *
 * Uses Drive API v3 OCR (same pattern as OEA PDF parsing, zero AI) to inspect
 * uploaded and legacy funding offer letters, extract multi-year schedules into
 * `Student_Funding_Ledger`, flag discrepancies for GPC verification, and
 * enforce hard per-quarter coverage checks across Applications, verified
 * Ledger obligations, and funded Incoming_Students.
 */

/**
 * Pure helper (Wave U1): detect inclusive Autumn-to-Spring spans such as
 * "(Autumn – Spring)", "Autumn - Spring", "Autumn — Spring",
 * "Autumn through Spring", "Fall to Spring", "Autumn 2026 – Spring 2027",
 * or "AUT – SPR", which represent all three academic-year quarters (AU, WI, SP).
 */
function hasAutumnToSpringSpan_(text) {
  const s = String(text || '');
  return /\b(?:autumn|fall|aut)\.?(?:,?\s*'?(?:20\d{2}|\d{2}))?(?:\s*[-–—−]\s*|\s+(?:through|thru|to)\s+)(?:spring|spr)\.?(?:,?\s*'?(?:20\d{2}|\d{2}))?\b/i.test(s);
}

function parseFundingOfferText_(rawText, cycleId, selfFunded) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  const sf = selfFunded || { AU: false, WI: false, SP: false };
  if (!text) {
    return {
      parsedQuarters: { AU: false, WI: false, SP: false },
      yearMatched: false,
      fundingCueFound: false,
      status: 'NEEDS_REVIEW',
      snippet: 'No readable text extracted from funding letter.'
    };
  }

  // Extract cycle start/end years (e.g., "2027-28" -> 2027, 2028)
  const ym = String(cycleId || '2027-28').match(/(\d{4})\D+(\d{2,4})/);
  const startYear = ym ? parseInt(ym[1], 10) : 2027;
  const endYearShort = ym ? String(ym[2]).slice(-2) : '28';
  const endYearFull = ym ? (String(ym[2]).length === 2 ? parseInt(String(startYear).slice(0, 2) + ym[2], 10) : parseInt(ym[2], 10)) : (startYear + 1);

  // Check explicit academic year match OR multi-year range covering startYear
  let yearMatched = new RegExp(startYear + '\\s*[-–/]\\s*(?:' + endYearFull + '|' + endYearShort + ')\\b').test(text) ||
    new RegExp('\\b' + startYear + '\\b').test(text);
  if (!yearMatched) {
    const rangeRe = /\b(20\d{2})\s*(?:[-–]|through|to)\s*(20\d{2})\b/gi;
    let rm;
    while ((rm = rangeRe.exec(text)) !== null) {
      const y1 = parseInt(rm[1], 10);
      const y2 = parseInt(rm[2], 10);
      if (startYear >= y1 && startYear <= y2) {
        yearMatched = true;
        break;
      }
    }
  }

  const fundingCueFound = /\b(guaranteed\s+funding|teaching\s+assistant(?:ship)?|academic\s+student\s+employee|\bTA\b|\bASE\b|funding\s+(?:package|commitment|offer|support)|quarters?\s+of\s+(?:TA|funding|support))\b/i.test(text);

  const fullYearCue = /\b(three\s*\(?3\)?\s*quarters|3\s*quarters|9[-\s]?month|academic\s+year|all\s+three\s+quarters|autumn,?\s+winter,?\s+(?:and|&)\s+spring)\b/i.test(text) ||
    hasAutumnToSpringSpan_(text);
  const parsed = {
    AU: fullYearCue || /\b(autumn|fall|aut\s*\d{2})\b/i.test(text),
    WI: fullYearCue || /\b(winter|win\s*\d{2})\b/i.test(text),
    SP: fullYearCue || /\b(spring|spr\s*\d{2})\b/i.test(text)
  };

  // Extract short contextual snippet around funding/quarter mention for GPC review
  const cueMatch = text.match(/.{0,70}(?:guaranteed|teaching assistant|funding|three quarters|academic year|autumn|winter|spring).{0,130}/i);
  const snippet = (cueMatch ? cueMatch[0] : text.slice(0, 200)).trim();

  const anyParsed = parsed.AU || parsed.WI || parsed.SP;
  let status = 'NEEDS_REVIEW';
  if (fundingCueFound && anyParsed) {
    const exactMatch = (parsed.AU === Boolean(sf.AU)) &&
      (parsed.WI === Boolean(sf.WI)) &&
      (parsed.SP === Boolean(sf.SP));
    status = (exactMatch && yearMatched) ? 'AUTO_MATCHED' : 'MISMATCH';
  }

  return {
    parsedQuarters: parsed,
    yearMatched: yearMatched,
    fundingCueFound: fundingCueFound,
    status: status,
    snippet: snippet
  };
}

function ocrDriveFileText_(fileId) {
  const blob = DriveApp.getFileById(fileId).getBlob();
  let tempDoc = null;
  try {
    if (typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.create === 'function') {
      tempDoc = Drive.Files.create({ name: 'Temp_TA_OCR_' + Date.now(), mimeType: MimeType.GOOGLE_DOCS }, blob);
    } else if (typeof Drive !== 'undefined' && Drive.Files && typeof Drive.Files.insert === 'function') {
      tempDoc = Drive.Files.insert({ title: 'Temp_TA_OCR_' + Date.now(), mimeType: MimeType.GOOGLE_DOCS }, blob, { ocr: true });
    } else {
      throw new Error('Drive Advanced Service is not enabled.');
    }
    const doc = DocumentApp.openById(tempDoc.id);
    return doc.getBody().getText();
  } finally {
    if (tempDoc && tempDoc.id) {
      if (typeof uwScrubAndTrashTempDoc_ === 'function') uwScrubAndTrashTempDoc_(tempDoc.id);
      else { try { DriveApp.getFileById(tempDoc.id).setTrashed(true); } catch (e) {} }
    }
  }
}

function parseFundingLettersBatch(cycleId) {
  assertAdmin_();
  const targetCycle = cycleId || getSettings_().ACTIVE_CYCLE_ID;
  const appTab = getTab_(CONFIG.TABS.APPLICATIONS);
  const headers = SHEET_SCHEMAS_.Applications;
  const rows = readTabObjects_(CONFIG.TABS.APPLICATIONS).filter(function (r) {
    return String(r.Cycle_ID) === String(targetCycle);
  });

  let processed = 0;
  let matched = 0;
  let flagged = 0;

  rows.forEach(function (r) {
    const sf = {
      AU: String(r.Self_Funded_AU || '').toUpperCase() === 'YES',
      WI: String(r.Self_Funded_WI || '').toUpperCase() === 'YES',
      SP: String(r.Self_Funded_SP || '').toUpperCase() === 'YES'
    };
    const anySelf = sf.AU || sf.WI || sf.SP;
    const fileId = String(r.Funding_Letter_File_ID || '').trim();
    if (!anySelf && !fileId) return;

    let status = 'MISSING_LETTER';
    let parsedStr = '';
    let snippet = 'Applicant indicated guaranteed funding but did not upload an offer letter.';

    if (fileId) {
      try {
        const text = ocrDriveFileText_(fileId);
        const res = parseFundingOfferText_(text, targetCycle, sf);
        status = res.status;
        parsedStr = ['AU', 'WI', 'SP'].filter(function (q) { return res.parsedQuarters[q]; }).join(', ');
        snippet = res.snippet;
      } catch (e) {
        status = 'NEEDS_REVIEW';
        snippet = 'OCR error: ' + e.message;
      }
    }

    // Do not overwrite manual GPC_VERIFIED status
    const curStatus = String(r.Funding_Verification_Status || '').trim();
    const finalStatus = curStatus === 'GPC_VERIFIED' ? 'GPC_VERIFIED' : status;

    appTab.getRange(r._rowNumber, headers.indexOf('Funding_Letter_Parsed_Quarters') + 1).setValue(parsedStr);
    appTab.getRange(r._rowNumber, headers.indexOf('Funding_Letter_Snippet') + 1).setValue(snippet);
    appTab.getRange(r._rowNumber, headers.indexOf('Funding_Verification_Status') + 1).setValue(finalStatus);

    // Pre-populate verified quarters automatically when AUTO_MATCHED and not yet set
    if (finalStatus === 'AUTO_MATCHED' && !String(r.Verified_Funded_AU || r.Verified_Funded_WI || r.Verified_Funded_SP || '').trim()) {
      appTab.getRange(r._rowNumber, headers.indexOf('Verified_Funded_AU') + 1).setValue(sf.AU ? 'YES' : 'NO');
      appTab.getRange(r._rowNumber, headers.indexOf('Verified_Funded_WI') + 1).setValue(sf.WI ? 'YES' : 'NO');
      appTab.getRange(r._rowNumber, headers.indexOf('Verified_Funded_SP') + 1).setValue(sf.SP ? 'YES' : 'NO');
    }

    processed++;
    if (finalStatus === 'AUTO_MATCHED' || finalStatus === 'GPC_VERIFIED') matched++;
    else flagged++;
  });

  logAudit_('PARSE_FUNDING_LETTERS', 'Cycle', targetCycle, '', processed + ' parsed', { matched: matched, flagged: flagged });
  return { processed: processed, matched: matched, flagged: flagged };
}

function verifyStudentFunding(payload) {
  const actor = assertAdmin_();
  payload = payload || {};
  const appId = String(payload.applicationId || '').trim();
  // Wave AS item 3: the Workbench now calls this, so a missing id gets a plain answer.
  if (!appId) throw new Error('No application was named. Reload the page and try again.');
  const appTab = getTab_(CONFIG.TABS.APPLICATIONS);
  const headers = SHEET_SCHEMAS_.Applications;
  const rows = readTabObjects_(CONFIG.TABS.APPLICATIONS);
  const row = rows.find(function (r) { return String(r.Application_ID) === appId; });
  if (!row) throw new Error('Application not found. Reload the page to see the current list.');

  appTab.getRange(row._rowNumber, headers.indexOf('Funding_Verification_Status') + 1).setValue('GPC_VERIFIED');
  appTab.getRange(row._rowNumber, headers.indexOf('Verified_Funded_AU') + 1).setValue(payload.au ? 'YES' : 'NO');
  appTab.getRange(row._rowNumber, headers.indexOf('Verified_Funded_WI') + 1).setValue(payload.wi ? 'YES' : 'NO');
  appTab.getRange(row._rowNumber, headers.indexOf('Verified_Funded_SP') + 1).setValue(payload.sp ? 'YES' : 'NO');
  appTab.getRange(row._rowNumber, headers.indexOf('Funding_Exception_Note') + 1).setValue(String(payload.exceptionNote || '').trim());

  logAudit_('VERIFY_FUNDING', 'Application', appId, row.Funding_Verification_Status, 'GPC_VERIFIED', {
    au: Boolean(payload.au), wi: Boolean(payload.wi), sp: Boolean(payload.sp), actor: actor
  });
  return { success: true, applicationId: appId };
}

function effectiveFundedFlags_(app) {
  const verifiedStatus = String(app.Funding_Verification_Status || '').toUpperCase();
  const hasVerified = verifiedStatus === 'GPC_VERIFIED' ||
    String(app.Verified_Funded_AU || app.Verified_Funded_WI || app.Verified_Funded_SP || '').trim() !== '';
  return {
    AU: String(hasVerified ? app.Verified_Funded_AU : app.Self_Funded_AU || '').toUpperCase() === 'YES',
    WI: String(hasVerified ? app.Verified_Funded_WI : app.Self_Funded_WI || '').toUpperCase() === 'YES',
    SP: String(hasVerified ? app.Verified_Funded_SP : app.Self_Funded_SP || '').toUpperCase() === 'YES',
    verified: verifiedStatus === 'GPC_VERIFIED' || verifiedStatus === 'AUTO_MATCHED'
  };
}

/**
 * Extract one or more Google Drive File IDs from a legacy Google Form upload cell.
 */
function extractDriveIdsFromUrlCell_(urlCell) {
  if (!urlCell || typeof urlCell !== 'string') return [];
  const seen = {};
  const ids = [];
  urlCell.split(/[\s,]+/).forEach(function (part) {
    const p = part.trim();
    if (!p) return;
    const idMatch = p.match(/[?&]id=([-\w]{20,})/) || p.match(/^id=([-\w]{20,})/) || p.match(/\/d\/([-\w]{20,})/);
    const fid = idMatch ? idMatch[1] : null;
    if (fid && !seen[fid]) {
      seen[fid] = true;
      ids.push(fid);
    }
  });
  return ids;
}

function normalizeAcademicCycleId_(startYear) {
  const y = parseInt(startYear, 10);
  if (isNaN(y) || y < 2000 || y > 2099) return '';
  return y + '-' + String(y + 1).slice(-2);
}

function parseAcademicStartYearHint_(hint) {
  const s = String(hint || '').trim();
  if (!s) return null;
  const cyc = s.match(/\b(20\d{2})\s*[-–/]\s*(?:20)?(\d{2})\b/);
  if (cyc) return parseInt(cyc[1], 10);
  const qm = s.match(/\b(AUTUMN|AUT|AU|FALL|FA|WINTER|WTR|WIN|WI|SPRING|SPR|SP|SUMMER|SUM|SU)\.?\s*'?\s*(20\d{2}|\d{2})\b/i);
  if (qm) {
    const q = qm[1].toUpperCase();
    const y = qm[2].length === 2 ? parseInt('20' + qm[2], 10) : parseInt(qm[2], 10);
    // Winter and Spring quarters belong to the academic year that started the prior Autumn
    if (/^(WI|WT|SP)/.test(q)) return y - 1;
    return y;
  }
  const ym = s.match(/\b(20\d{2})\b/);
  return ym ? parseInt(ym[1], 10) : null;
}

function detectFundingType_(text) {
  const s = String(text || '');
  const hasTa = /\b(teaching\s+assistant(?:ship)?|academic\s+student\s+employee|TA|ASE)\b/i.test(s);
  const hasFellow = /\b(fellowship|top\s+scholar|GO-MAP|graduate\s+school\s+fund|fellow)\b/i.test(s);
  const hasRa = /\b(research\s+assistant(?:ship)?|RA)\b/i.test(s);
  const count = (hasTa ? 1 : 0) + (hasFellow ? 1 : 0) + (hasRa ? 1 : 0);
  if (count > 1) return 'MIXED';
  if (hasTa) return 'TA';
  if (hasFellow) return 'FELLOWSHIP';
  if (hasRa) return 'RA';
  return 'UNKNOWN';
}

function parseQuartersFromWindow_(winText, defaultFullYear) {
  const s = String(winText || '');
  const fullYearCue = /\b(three\s*\(?3\)?\s*quarters|3\s*quarters|9[-\s]?month|academic\s+year|all\s+three\s+quarters|full\s+(?:academic\s+)?year|autumn,?\s+winter,?\s+(?:and|&)\s+spring)\b/i.test(s) ||
    hasAutumnToSpringSpan_(s);
  if (fullYearCue) return { au: true, wi: true, sp: true, explicit: true };
  const au = /\b(autumn|fall|aut\s*\d{2})\b/i.test(s);
  const wi = /\b(winter|wtr\s*\d{2}|win\s*\d{2})\b/i.test(s);
  const sp = /\b(spring|spr\s*\d{2})\b/i.test(s);
  if (au || wi || sp) return { au: au, wi: wi, sp: sp, explicit: true };
  if (defaultFullYear) return { au: true, wi: true, sp: true, explicit: false };
  return { au: false, wi: false, sp: false, explicit: false };
}

/**
 * Pure deterministic multi-year funding offer letter parser (zero AI).
 * Extracts academic-year x quarter commitments (2025-26, 2026-27, 2027-28, ...)
 * from multi-year recruitment/admission letters and single-year letters.
 */
function parseMultiYearFundingLetter_(rawText, entryQuarterHint) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return {
      entries: [],
      totalYears: 0,
      overallFundingType: 'UNKNOWN',
      status: 'NEEDS_REVIEW',
      excerpt: 'No readable text extracted from funding letter.',
      caveats: ['Empty OCR text']
    };
  }

  const WORD_NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, nine: 9, twelve: 12, fifteen: 15, eighteen: 18 };
  function parseCountWord(tok) {
    const k = String(tok || '').toLowerCase().trim();
    if (/^\d+$/.test(k)) return parseInt(k, 10);
    return WORD_NUMS[k] || 0;
  }

  const overallFundingType = detectFundingType_(text);
  const fundingCueFound = /\b(guaranteed\s+funding|teaching\s+assistant(?:ship)?|academic\s+student\s+employee|\bTA\b|\bASE\b|fellowship|research\s+assistant|funding\s+(?:package|commitment|offer|support)|quarters?\s+of\s+(?:TA|funding|support)|years?\s+of\s+(?:guaranteed\s+)?(?:funding|support))\b/i.test(text);

  const caveats = [];
  if (/\b(deferral|deferred|leave\s+of\s+absence|on\s+leave)\b/i.test(text)) caveats.push('Mentions leave or deferral');
  if (/\b(contingent|subject\s+to\s+satisfactory|availability\s+of\s+funds)\b/i.test(text)) caveats.push('Contingent on satisfactory progress/funds');
  if (/\bup\s+to\s+\d+\s+quarters?\b/i.test(text)) caveats.push('Mentions "up to N quarters" cap');
  if (overallFundingType === 'MIXED') caveats.push('Mixed funding types (TA / Fellowship / RA)');

  const cueMatch = text.match(/.{0,80}(?:guaranteed|funding\s+(?:package|offer|commitment|support)|teaching\s+assistant|years?\s+of|quarters?\s+of|academic\s+year|20\d{2}\s*[-–/]\s*(?:20)?\d{2}).{0,150}/i);
  const excerpt = (cueMatch ? cueMatch[0] : text.slice(0, 230)).trim();

  const byCycle = {};
  function upsertCycle(startYear, au, wi, sp, fType, confidence) {
    const cid = normalizeAcademicCycleId_(startYear);
    if (!cid) return;
    if (!byCycle[cid]) {
      byCycle[cid] = {
        cycleId: cid,
        startYear: startYear,
        au: Boolean(au),
        wi: Boolean(wi),
        sp: Boolean(sp),
        fundingType: fType || overallFundingType,
        confidence: confidence || 'HIGH'
      };
    } else {
      byCycle[cid].au = byCycle[cid].au || Boolean(au);
      byCycle[cid].wi = byCycle[cid].wi || Boolean(wi);
      byCycle[cid].sp = byCycle[cid].sp || Boolean(sp);
      if (fType && fType !== 'UNKNOWN' && byCycle[cid].fundingType === 'UNKNOWN') {
        byCycle[cid].fundingType = fType;
      }
    }
  }

  // 1. Academic-year range: e.g. "2025-26 through 2028-29" or "2025-2026 to 2028-2029"
  const ayRangeRe = /\b(20\d{2})\s*[-–/]\s*(?:20)?(\d{2})\s*(?:through|to|-|–)\s*(20\d{2})\s*[-–/]\s*(?:20)?(\d{2})\b/gi;
  let m;
  while ((m = ayRangeRe.exec(text)) !== null) {
    const y1 = parseInt(m[1], 10);
    const y2 = parseInt(m[3], 10);
    if (y2 >= y1 && (y2 - y1) <= 7) {
      const win = text.slice(Math.max(0, m.index - 80), Math.min(text.length, m.index + m[0].length + 120));
      const qs = parseQuartersFromWindow_(win, true);
      const localType = detectFundingType_(win);
      for (let y = y1; y <= y2; y++) {
        upsertCycle(y, qs.au, qs.wi, qs.sp, localType !== 'UNKNOWN' ? localType : overallFundingType, 'HIGH');
      }
    }
  }

  // 2. Calendar-year multi-year span: e.g. "2025 through 2029", "2025-2029", "2025 to 2029"
  const calSpanRe = /\b(20\d{2})\s*(?:through|to|-|–)\s*(20\d{2})\b/gi;
  while ((m = calSpanRe.exec(text)) !== null) {
    const y1 = parseInt(m[1], 10);
    const y2 = parseInt(m[2], 10);
    if (y2 - y1 >= 2 && y2 - y1 <= 7) {
      const win = text.slice(Math.max(0, m.index - 80), Math.min(text.length, m.index + m[0].length + 120));
      const qs = parseQuartersFromWindow_(win, true);
      const localType = detectFundingType_(win);
      for (let y = y1; y < y2; y++) {
        upsertCycle(y, qs.au, qs.wi, qs.sp, localType !== 'UNKNOWN' ? localType : overallFundingType, 'HIGH');
      }
    }
  }

  // 3. Individual academic years: e.g. "2026-27", "2027-2028"
  const singleAyRe = /\b(20\d{2})\s*[-–/]\s*(20\d{2}|\d{2})\b/g;
  const explicitStartYears = [];
  while ((m = singleAyRe.exec(text)) !== null) {
    const y1 = parseInt(m[1], 10);
    const y2Raw = m[2].length === 2 ? parseInt(String(y1).slice(0, 2) + m[2], 10) : parseInt(m[2], 10);
    if (y2Raw === y1 + 1) {
      explicitStartYears.push(y1);
      const win = text.slice(Math.max(0, m.index - 90), Math.min(text.length, m.index + m[0].length + 120));
      const qs = parseQuartersFromWindow_(win, true);
      const localType = detectFundingType_(win);
      upsertCycle(y1, qs.au, qs.wi, qs.sp, localType !== 'UNKNOWN' ? localType : overallFundingType, qs.explicit ? 'HIGH' : 'REVIEW');
    }
  }

  const entryStartYear = parseAcademicStartYearHint_(entryQuarterHint);

  // Wave AC4: Resolve explicit funding/matriculation start anchor early so pre-start
  // administrative dates (visit day, reply deadline, degree conferral) never create phantom prior cycles.
  const startAnchorMatch = text.match(
    /\b(?:beginning|starting|commencing|effective|entering(?:\s+in)?|admitted(?:\s+(?:for|to|in))?)\s+(?:in\s+)?(?:the\s+)?(?:(?:academic\s+year|AY)\s+)?(?:(autumn|fall|aut|winter|wtr|win|spring|spr)\.?\s*(?:quarter\s+)?)?(20\d{2})(?:\s*[-–/]\s*(?:20)?\d{2})?(?:\s+academic\s+year)?\b/i
  );
  let explicitAnchorStartYear = null;
  if (startAnchorMatch) {
    const anchorQ = String(startAnchorMatch[1] || '').toUpperCase();
    const anchorYr = parseInt(startAnchorMatch[2], 10);
    explicitAnchorStartYear = /^(WI|WT|SP)/.test(anchorQ) ? (anchorYr - 1) : anchorYr;
  }
  const floorStartYear = entryStartYear || explicitAnchorStartYear;

  // 4. Quarter-specific mentions with years: e.g. "Autumn 2027 and Winter 2028" or "AUT27, WIN28"
  // Wave AC4: Skip pre-enrollment administrative mentions (visit day, reply deadline, degree conferral)
  // within the same sentence (+-60 chars) unless a funding cue appears there, and enforce floorStartYear.
  const qYearRe = /\b(autumn|fall|aut|winter|wtr|win|spring|spr)\.?\s*(?:quarter\s+)?'?(20\d{2}|\d{2})\b/gi;
  const adminQuarterCueRe = /\b(visit|respond\s+by|reply\s+by|accept\s+by|decision|deadline|conferred|graduation|transcript|application|dated)\b/i;
  const localFundCueRe = /\b(funding|funded|TA|teaching\s+assistant(?:ship)?|fellowship|RA|research\s+assistant(?:ship)?|support|appointment|quarters?\s+of)\b/i;
  const qHitsByCycle = {};
  while ((m = qYearRe.exec(text)) !== null) {
    const leftRaw = text.slice(Math.max(0, m.index - 60), m.index);
    const rightRaw = text.slice(m.index + m[0].length, Math.min(text.length, m.index + m[0].length + 60));
    const leftSentence = leftRaw.replace(/^[\s\S]*[.!?\n]/, '');
    const rightSentence = rightRaw.replace(/[.!?\n][\s\S]*$/, '');
    const ctxWin = leftSentence + m[0] + rightSentence;
    if (adminQuarterCueRe.test(ctxWin) && !localFundCueRe.test(ctxWin)) {
      continue;
    }
    const qTok = m[1].toUpperCase();
    const yr = m[2].length === 2 ? parseInt('20' + m[2], 10) : parseInt(m[2], 10);
    const isAu = /^(AU|FA)/.test(qTok);
    const isWi = /^(WI|WT)/.test(qTok);
    const isSp = /^SP/.test(qTok);
    const startYear = isAu ? yr : (yr - 1);
    if (floorStartYear && startYear < floorStartYear) continue;
    const cid = normalizeAcademicCycleId_(startYear);
    if (!cid) continue;
    if (!qHitsByCycle[cid]) qHitsByCycle[cid] = { startYear: startYear, au: false, wi: false, sp: false };
    if (isAu) qHitsByCycle[cid].au = true;
    if (isWi) qHitsByCycle[cid].wi = true;
    if (isSp) qHitsByCycle[cid].sp = true;
  }
  // 4b. Explicit Autumn-to-Spring spans with years: e.g. "Autumn 2026 – Spring 2027"
  const auSpSpanRe = /\b(?:autumn|fall|aut)\.?,?\s*'?(20\d{2}|\d{2})(?:\s*[-–—−]\s*|\s+(?:through|thru|to)\s+)(?:spring|spr)\.?,?\s*'?(20\d{2}|\d{2})\b/gi;
  while ((m = auSpSpanRe.exec(text)) !== null) {
    const y1 = m[1].length === 2 ? parseInt('20' + m[1], 10) : parseInt(m[1], 10);
    const y2 = m[2].length === 2 ? parseInt('20' + m[2], 10) : parseInt(m[2], 10);
    if (y2 === y1 + 1) {
      if (floorStartYear && y1 < floorStartYear) continue;
      const cid = normalizeAcademicCycleId_(y1);
      if (cid) {
        if (!qHitsByCycle[cid]) qHitsByCycle[cid] = { startYear: y1, au: false, wi: false, sp: false };
        qHitsByCycle[cid].au = true;
        qHitsByCycle[cid].wi = true;
        qHitsByCycle[cid].sp = true;
        if (byCycle[cid]) {
          upsertCycle(y1, true, true, true, overallFundingType, 'HIGH');
        }
      }
    }
  }
  Object.keys(qHitsByCycle).forEach(function (cid) {
    const h = qHitsByCycle[cid];
    if (floorStartYear && h.startYear < floorStartYear) return;
    if (!byCycle[cid]) {
      upsertCycle(h.startYear, h.au, h.wi, h.sp, overallFundingType, 'HIGH');
    }
  });

  // 5. Duration phrases: "four (4) years of funding", "5 years of guaranteed support", "12 quarters"
  let anchorStartYear = explicitAnchorStartYear;
  if (!anchorStartYear && explicitStartYears.length) {
    const validExplicit = entryStartYear
      ? explicitStartYears.filter(function (y) { return y >= entryStartYear; })
      : explicitStartYears;
    if (validExplicit.length) anchorStartYear = Math.min.apply(null, validExplicit);
  }
  if (!anchorStartYear) {
    const qStarts = Object.keys(qHitsByCycle)
      .map(function (k) { return qHitsByCycle[k].startYear; })
      .filter(function (y) { return !entryStartYear || y >= entryStartYear; });
    if (qStarts.length) anchorStartYear = Math.min.apply(null, qStarts);
  }
  // Matriculation Floor Guard: never anchor funding earlier than known entryStartYear
  if (!anchorStartYear || (entryStartYear && anchorStartYear < entryStartYear)) {
    anchorStartYear = entryStartYear || anchorStartYear;
  }

  let declaredYears = 0;
  let declaredQuarters = 0;
  const durYearsRe = /\b(one|two|three|four|five|six|\d)\s*(?:\(\s*\d\s*\)\s*)?(?:academic\s+)?years?\s+of\s+(?:guaranteed\s+)?(?:(?:teaching|research)\s+assistant(?:ship)?\s+)?(?:funding|support|TA|ASE|RA|fellowship|financial\s+support|teaching\s+assistant(?:ship)?|research\s+assistant(?:ship)?)/i;
  const firstNYearsRe = /\b(?:first|initial)\s+(one|two|three|four|five|six|\d)\s+(?:academic\s+)?years?\b/i;
  const yrsRangeRe = /\byears?\s+1\s*(?:-|–|through|to)\s*(\d)\b/i;
  const durQtrsRe = /\b(three|four|five|six|nine|twelve|fifteen|eighteen|\d{1,2})\s*(?:\(\s*\d{1,2}\s*\)\s*)?quarters?\s+of\s+(?:guaranteed\s+)?(?:(?:teaching|research)\s+assistant(?:ship)?\s+)?(?:funding|support|TA|ASE|RA|fellowship|financial\s+support|teaching\s+assistant(?:ship)?|research\s+assistant(?:ship)?)/i;

  const ym1 = text.match(durYearsRe) || text.match(firstNYearsRe);
  const ym2 = text.match(yrsRangeRe);
  const qm1 = text.match(durQtrsRe);
  if (ym1) declaredYears = parseCountWord(ym1[1]);
  else if (ym2) declaredYears = parseInt(ym2[1], 10);
  if (qm1) declaredQuarters = parseCountWord(qm1[1]);

  if (anchorStartYear && (declaredYears >= 1 || declaredQuarters >= 1)) {
    const totalQ = declaredQuarters > 0 ? declaredQuarters : (declaredYears * 3);
    const nYears = Math.min(7, Math.ceil(totalQ / 3));
    let remQ = totalQ;
    for (let i = 0; i < nYears; i++) {
      const qThisYear = Math.min(3, remQ);
      remQ -= qThisYear;
      upsertCycle(anchorStartYear + i, qThisYear >= 1, qThisYear >= 2, qThisYear >= 3, overallFundingType, 'HIGH');
    }
  }

  // Matriculation Floor Guard: drop any spurious pre-matriculation cycle rows
  if (entryStartYear) {
    Object.keys(byCycle).forEach(function (cid) {
      if (byCycle[cid] && byCycle[cid].startYear < entryStartYear) {
        delete byCycle[cid];
      }
    });
  }

  // 6. Apply year-index funding-type overrides (e.g. "Year 1: Fellowship; Years 2-4: TA")
  const sortedEntries = Object.keys(byCycle).sort().map(function (k) { return byCycle[k]; });
  if (sortedEntries.length >= 2 && overallFundingType === 'MIXED') {
    const y1Match = text.match(/\b(?:year\s*1|first\s+year)\b[^.;]{0,70}/i);
    if (y1Match) {
      const t1 = detectFundingType_(y1Match[0]);
      if (t1 !== 'UNKNOWN' && t1 !== 'MIXED') sortedEntries[0].fundingType = t1;
    }
    const yLaterMatch = text.match(/\byears?\s*(\d)\s*(?:-|–|through|to)\s*(\d)\b[^.;]{0,70}/i);
    if (yLaterMatch) {
      const fromIdx = parseInt(yLaterMatch[1], 10) - 1;
      const toIdx = parseInt(yLaterMatch[2], 10) - 1;
      const tLater = detectFundingType_(yLaterMatch[0]);
      if (tLater !== 'UNKNOWN' && tLater !== 'MIXED') {
        for (let idx = Math.max(0, fromIdx); idx <= Math.min(sortedEntries.length - 1, toIdx); idx++) {
          sortedEntries[idx].fundingType = tLater;
        }
      }
    }
  }

  const entries = sortedEntries.map(function (e) {
    return {
      cycleId: e.cycleId,
      au: e.au,
      wi: e.wi,
      sp: e.sp,
      fundingType: e.fundingType,
      confidence: (overallFundingType === 'MIXED' || caveats.length > 0) ? 'REVIEW' : e.confidence
    };
  });

  const needsReview = !fundingCueFound || entries.length === 0 || overallFundingType === 'MIXED' ||
    caveats.length > 0 || entries.some(function (e) { return e.confidence !== 'HIGH'; });

  return {
    entries: entries,
    totalYears: declaredYears || entries.length,
    overallFundingType: overallFundingType,
    status: needsReview ? 'NEEDS_REVIEW' : 'AUTO_PARSED',
    excerpt: excerpt,
    caveats: caveats
  };
}

/**
 * Copy a legacy Drive file into ARCHIVE_FOLDER_ID/Funding_Letters so retiring
 * the old Google Form folder never breaks ledger links.
 */
function archiveLegacyFundingFile_(legacyFileId, netId) {
  const settings = getSettings_();
  const srcFile = DriveApp.getFileById(legacyFileId);
  if (!settings.ARCHIVE_FOLDER_ID) return legacyFileId;
  const root = DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID);
  const subIter = root.getFoldersByName('Funding_Letters');
  const folder = subIter.hasNext() ? subIter.next() : root.createFolder('Funding_Letters');
  const safeName = 'LEGACY_' + String(netId || 'student').replace(/[^a-zA-Z0-9._-]/g, '_') + '_' + legacyFileId.slice(0, 8) + '_' + srcFile.getName().replace(/[^a-zA-Z0-9._-]/g, '_');
  const copied = srcFile.makeCopy(safeName, folder);
  return copied.getId();
}

function readGradReviewEntryQuarterMap_() {
  const map = {};
  try {
    const settings = getSettings_();
    const ss = SpreadsheetApp.openById(settings.GRAD_REVIEW_SPREADSHEET_ID);
    const sh = ss.getSheetByName(settings.GRAD_REVIEW_STUDENTS_SHEET);
    if (sh && sh.getLastRow() >= 2) {
      const data = sh.getDataRange().getValues();
      const headers = data[0].map(function (h) { return String(h || '').trim(); });
      const emIdx = headers.indexOf('Email');
      const eqIdx = headers.indexOf('Entry_Quarter');
      if (emIdx !== -1 && eqIdx !== -1) {
        for (let i = 1; i < data.length; i++) {
          const em = String(data[i][emIdx] || '').trim().toLowerCase();
          const eq = String(data[i][eqIdx] || '').trim();
          if (em && eq) map[em] = eq;
        }
      }
    }
  } catch (e) {}
  // Fallback to Incoming_Students Entry_Quarter for students not yet in Graduate Review Students
  try {
    const incTab = (typeof CONFIG !== 'undefined' && CONFIG.TABS && CONFIG.TABS.INCOMING_STUDENTS) || 'Incoming_Students';
    const incRows = readTabObjects_(incTab);
    incRows.forEach(function (r) {
      const em = String(r.Email_Or_Pending_ID || r.Student_Email || r.Email || '').trim().toLowerCase();
      const eq = String(r.Entry_Quarter || '').trim();
      if (em && eq && !map[em]) map[em] = eq;
    });
  } catch (e) {}
  return map;
}

/**
 * Resumable, idempotent batch OCR importer for legacy funding offer letters
 * from the old TA Application response sheet (`1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw`).
 * Enforces a 4.5-minute time budget per run inside Apps Script's 6-minute cap.
 */
function importLegacyFundingLettersBatch(legacySheetId, options) {
  const actor = assertAdmin_();
  const opts = options || {};
  const startMs = Date.now();
  const budgetMs = Number(opts.budgetMs || 270000); // 4.5 min safe cap
  const settings = getSettings_();
  const sheetId = String(legacySheetId || settings.LEGACY_RESPONSES_SPREADSHEET_ID || '1AciklpugU7b5dmF8QMEo0oQBhXkEVpzGwO5oWJQ8qlw').trim();
  const sheetName = String(opts.sheetName || 'Form Responses 1');

  const legacySs = SpreadsheetApp.openById(sheetId);
  const legacySh = legacySs.getSheetByName(sheetName);
  if (!legacySh || legacySh.getLastRow() < 2) {
    throw new Error('Legacy response tab "' + sheetName + '" is empty or not found in spreadsheet ' + sheetId);
  }

  const data = legacySh.getDataRange().getValues();
  const headers = data[0].map(function (h) { return String(h || '').trim(); });
  const emailIdx = headers.findIndex(function (h) { return /email/i.test(h); });
  const firstIdx = headers.findIndex(function (h) { return /first\s*name/i.test(h); });
  const lastIdx = headers.findIndex(function (h) { return /last\s*name/i.test(h); });
  const tsIdx = headers.findIndex(function (h) { return /timestamp/i.test(h); });
  const fundColIdx = opts.fundingColumnName
    ? headers.indexOf(opts.fundingColumnName)
    : headers.findIndex(function (h) { return /funding.*letter|offer.*letter|upload.*funding|letter.*funding|guaranteed.*funding.*(upload|letter|document)/i.test(h); });
  const legacyAuIdx = headers.findIndex(function (h) { return /guaranteed funding.*aut/i.test(h); });
  const legacyWiIdx = headers.findIndex(function (h) { return /guaranteed funding.*win/i.test(h); });
  const legacySpIdx = headers.findIndex(function (h) { return /guaranteed funding.*spr/i.test(h); });

  if (emailIdx === -1) throw new Error('Could not find an Email column in legacy sheet.');
  if (fundColIdx === -1) throw new Error('Could not find a funding offer letter upload column in legacy sheet.');

  // Deduplicate by normalized student email, keeping latest timestamp
  const latestByEmail = {};
  for (let i = 1; i < data.length; i++) {
    const email = String(data[i][emailIdx] || '').trim().toLowerCase();
    if (!email) continue;
    const fileIds = extractDriveIdsFromUrlCell_(String(data[i][fundColIdx] || ''));
    if (!fileIds.length) continue;
    const ts = tsIdx !== -1 && data[i][tsIdx] ? new Date(data[i][tsIdx]).getTime() : i;
    const prev = latestByEmail[email];
    if (!prev || ts >= prev.ts) {
      const name = ((firstIdx !== -1 ? String(data[i][firstIdx] || '') : '') + ' ' +
        (lastIdx !== -1 ? String(data[i][lastIdx] || '') : '')).trim() || email;
      latestByEmail[email] = {
        email: email,
        name: name,
        ts: ts,
        fileIds: fileIds,
        legacySelf: {
          AU: legacyAuIdx !== -1 && String(data[i][legacyAuIdx] || '').toUpperCase() === 'YES',
          WI: legacyWiIdx !== -1 && String(data[i][legacyWiIdx] || '').toUpperCase() === 'YES',
          SP: legacySpIdx !== -1 && String(data[i][legacySpIdx] || '').toUpperCase() === 'YES'
        }
      };
    }
  }

  // Idempotency check against already-imported Original_Legacy_File_ID values
  const existingLedger = readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER);
  const importedFileIds = {};
  existingLedger.forEach(function (r) {
    const fid = String(r.Original_Legacy_File_ID || '').trim();
    if (fid) importedFileIds[fid] = true;
  });

  const entryQuarterMap = readGradReviewEntryQuarterMap_();
  const activeCycle = settings.ACTIVE_CYCLE_ID || CONFIG.ACTIVE_CYCLE_ID;
  const students = Object.keys(latestByEmail).sort().map(function (k) { return latestByEmail[k]; });

  let processed = 0;
  let rowsCreated = 0;
  let skippedAlreadyImported = 0;
  let autoParsed = 0;
  let needsReview = 0;
  let remaining = 0;
  const errors = [];

  for (let sIdx = 0; sIdx < students.length; sIdx++) {
    const st = students[sIdx];
    const primaryFileId = st.fileIds[0];
    if (!opts.forceReparse && importedFileIds[primaryFileId]) {
      skippedAlreadyImported++;
      continue;
    }
    if (Date.now() - startMs >= budgetMs) {
      remaining = students.length - sIdx;
      break;
    }

    const netId = st.email.split('@')[0];
    let archiveFileId = '';
    try {
      archiveFileId = archiveLegacyFundingFile_(primaryFileId, netId);
      const texts = st.fileIds.map(function (fid, idx) {
        return ocrDriveFileText_(idx === 0 ? archiveFileId : fid);
      });
      const parsed = parseMultiYearFundingLetter_(texts.join('\n\n'), entryQuarterMap[st.email] || '');
      const entries = parsed.entries.length ? parsed.entries : [{
        cycleId: activeCycle,
        au: st.legacySelf.AU,
        wi: st.legacySelf.WI,
        sp: st.legacySelf.SP,
        fundingType: parsed.overallFundingType,
        confidence: 'REVIEW'
      }];

      entries.forEach(function (ent) {
        let verStatus = parsed.status;
        let excerpt = parsed.excerpt;
        // Cross-check 2026-27 parsed quarters against legacy Form self-report
        if (ent.cycleId === '2026-27' && (st.legacySelf.AU || st.legacySelf.WI || st.legacySelf.SP)) {
          const same = (ent.au === st.legacySelf.AU) && (ent.wi === st.legacySelf.WI) && (ent.sp === st.legacySelf.SP);
          if (!same) {
            verStatus = 'NEEDS_REVIEW';
            excerpt = '[Mismatch vs legacy 2026-27 self-report] ' + excerpt;
          }
        }
        appendTabObject_(CONFIG.TABS.STUDENT_FUNDING_LEDGER, {
          Ledger_ID: 'LED-' + ent.cycleId + '-' + netId + '-' + Math.floor(100 + Math.random() * 900),
          Student_Email: st.email,
          Student_Name: st.name,
          Cycle_ID: ent.cycleId,
          Funded_AU: ent.au ? 'YES' : 'NO',
          Funded_WI: ent.wi ? 'YES' : 'NO',
          Funded_SP: ent.sp ? 'YES' : 'NO',
          Funding_Type: ent.fundingType || 'UNKNOWN',
          Total_Years_In_Letter: parsed.totalYears || entries.length,
          Source_Type: 'LEGACY_FORM_OCR',
          Archive_File_ID: archiveFileId,
          Original_Legacy_File_ID: primaryFileId,
          Parsed_Excerpt: excerpt,
          Verification_Status: verStatus,
          Exception_Note: parsed.caveats.join('; '),
          Verified_By: '',
          Verified_At: ''
        });
        rowsCreated++;
        if (verStatus === 'AUTO_PARSED') autoParsed++;
        else needsReview++;
      });
      importedFileIds[primaryFileId] = true;
    } catch (err) {
      errors.push({ email: st.email, fileId: primaryFileId, error: err.message });
      appendTabObject_(CONFIG.TABS.STUDENT_FUNDING_LEDGER, {
        Ledger_ID: 'LED-' + activeCycle + '-' + netId + '-ERR',
        Student_Email: st.email,
        Student_Name: st.name,
        Cycle_ID: activeCycle,
        Funded_AU: st.legacySelf.AU ? 'YES' : 'NO',
        Funded_WI: st.legacySelf.WI ? 'YES' : 'NO',
        Funded_SP: st.legacySelf.SP ? 'YES' : 'NO',
        Funding_Type: 'UNKNOWN',
        Total_Years_In_Letter: '',
        Source_Type: 'LEGACY_FORM_OCR',
        Archive_File_ID: archiveFileId,
        Original_Legacy_File_ID: primaryFileId,
        Parsed_Excerpt: 'OCR/Access error: ' + err.message,
        Verification_Status: 'NEEDS_REVIEW',
        Exception_Note: '',
        Verified_By: '',
        Verified_At: ''
      });
      rowsCreated++;
      needsReview++;
      importedFileIds[primaryFileId] = true;
    }
    processed++;
  }

  logAudit_('IMPORT_LEGACY_FUNDING_LETTERS', 'Student_Funding_Ledger', sheetId, '', processed + ' students / ' + rowsCreated + ' rows', {
    skippedAlreadyImported: skippedAlreadyImported,
    remaining: remaining,
    autoParsed: autoParsed,
    needsReview: needsReview,
    errors: errors.length,
    actor: actor
  });

  return {
    processed: processed,
    rowsCreated: rowsCreated,
    skippedAlreadyImported: skippedAlreadyImported,
    remaining: remaining,
    autoParsed: autoParsed,
    needsReview: needsReview,
    errors: errors
  };
}

/**
 * Return the GPC Verification Queue for Student_Funding_Ledger rows.
 */
function getFundingLedgerQueue(cycleId) {
  assertAdmin_();
  const all = readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER);
  const filtered = cycleId
    ? all.filter(function (r) { return String(r.Cycle_ID) === String(cycleId); })
    : all;

  const priority = { NEEDS_REVIEW: 1, AUTO_PARSED: 2, GPC_VERIFIED: 3, EXEMPT: 4 };
  const rows = filtered.map(function (r) {
    const fid = String(r.Archive_File_ID || r.Original_Legacy_File_ID || '').trim();
    return Object.assign({}, r, {
      fileUrl: fid ? ('https://drive.google.com/file/d/' + fid + '/view') : ''
    });
  }).sort(function (a, b) {
    const pa = priority[String(a.Verification_Status || '').toUpperCase()] || 5;
    const pb = priority[String(b.Verification_Status || '').toUpperCase()] || 5;
    if (pa !== pb) return pa - pb;
    return String(a.Student_Email || '').localeCompare(String(b.Student_Email || ''));
  });

  const summary = {
    total: rows.length,
    verified: rows.filter(function (r) { return String(r.Verification_Status).toUpperCase() === 'GPC_VERIFIED'; }).length,
    needsReview: rows.filter(function (r) { return String(r.Verification_Status).toUpperCase() === 'NEEDS_REVIEW'; }).length,
    autoParsed: rows.filter(function (r) { return String(r.Verification_Status).toUpperCase() === 'AUTO_PARSED'; }).length,
    exempt: rows.filter(function (r) { return String(r.Verification_Status).toUpperCase() === 'EXEMPT'; }).length
  };
  return { rows: rows, summary: summary };
}

/**
 * Verify (or create/update) a row in Student_Funding_Ledger as GPC_VERIFIED / EXEMPT.
 */
function verifyFundingLedgerRow(payload) {
  const actor = assertAdmin_();
  const p = payload || {};
  const tab = getTab_(CONFIG.TABS.STUDENT_FUNDING_LEDGER);
  const headers = SHEET_SCHEMAS_.Student_Funding_Ledger;
  const rows = readTabObjects_(CONFIG.TABS.STUDENT_FUNDING_LEDGER);
  const now = new Date().toISOString();
  const status = String(p.verificationStatus || 'GPC_VERIFIED').toUpperCase().trim();
  const ledgerId = String(p.ledgerId || '').trim();

  let row = ledgerId ? rows.find(function (r) { return String(r.Ledger_ID) === ledgerId; }) : null;
  if (!row && p.studentEmail && p.cycleId) {
    const targetEm = String(p.studentEmail).trim().toLowerCase();
    row = rows.find(function (r) {
      return String(r.Student_Email || '').trim().toLowerCase() === targetEm &&
        String(r.Cycle_ID) === String(p.cycleId);
    });
  }

  if (row) {
    const previous = {
      ledgerId: row.Ledger_ID,
      au: String(row.Funded_AU || '').toUpperCase() === 'YES',
      wi: String(row.Funded_WI || '').toUpperCase() === 'YES',
      sp: String(row.Funded_SP || '').toUpperCase() === 'YES',
      fundingType: String(row.Funding_Type || 'TA').toUpperCase().trim(),
      verificationStatus: String(row.Verification_Status || 'NEEDS_REVIEW').toUpperCase().trim(),
      exceptionNote: String(row.Exception_Note || '').trim()
    };
    const updates = {
      Funded_AU: p.au ? 'YES' : 'NO',
      Funded_WI: p.wi ? 'YES' : 'NO',
      Funded_SP: p.sp ? 'YES' : 'NO',
      Funding_Type: String(p.fundingType || row.Funding_Type || 'TA').toUpperCase().trim(),
      Verification_Status: status,
      Exception_Note: String(p.exceptionNote !== undefined ? p.exceptionNote : (row.Exception_Note || '')).trim(),
      Verified_By: actor,
      Verified_At: now
    };
    Object.keys(updates).forEach(function (col) {
      const idx = headers.indexOf(col);
      if (idx !== -1) tab.getRange(row._rowNumber, idx + 1).setValue(updates[col]);
    });
    logAudit_('VERIFY_FUNDING_LEDGER', 'Student_Funding_Ledger', row.Ledger_ID, row.Verification_Status, status, updates);
    return { success: true, ledgerId: row.Ledger_ID, status: status, previous: previous };
  }

  const email = String(p.studentEmail || '').trim().toLowerCase();
  const cycleId = String(p.cycleId || getSettings_().ACTIVE_CYCLE_ID).trim();
  if (!email) throw new Error('ledgerId or studentEmail is required.');
  const newId = 'LED-' + cycleId + '-' + email.split('@')[0] + '-' + Math.floor(100 + Math.random() * 900);
  appendTabObject_(CONFIG.TABS.STUDENT_FUNDING_LEDGER, {
    Ledger_ID: newId,
    Student_Email: email,
    Student_Name: String(p.studentName || email).trim(),
    Cycle_ID: cycleId,
    Funded_AU: p.au ? 'YES' : 'NO',
    Funded_WI: p.wi ? 'YES' : 'NO',
    Funded_SP: p.sp ? 'YES' : 'NO',
    Funding_Type: String(p.fundingType || 'TA').toUpperCase().trim(),
    Total_Years_In_Letter: p.totalYears || '',
    Source_Type: String(p.sourceType || 'GPC_MANUAL'),
    Archive_File_ID: String(p.archiveFileId || ''),
    Original_Legacy_File_ID: '',
    Parsed_Excerpt: String(p.parsedExcerpt || ''),
    Verification_Status: status,
    Exception_Note: String(p.exceptionNote || '').trim(),
    Verified_By: actor,
    Verified_At: now
  });
  logAudit_('CREATE_FUNDING_LEDGER', 'Student_Funding_Ledger', newId, '', status, { email: email, cycleId: cycleId });
  return { success: true, ledgerId: newId, status: status };
}

/**
 * Hard Guaranteed-Funding Coverage Guardrail:
 * Checks EVERY funded student for EVERY funded quarter (AU, WI, SP) against
 * active assignments (excluding DECLINED and REASSIGNED).
 * Also unions GPC_VERIFIED `Student_Funding_Ledger` rows and funded
 * `Incoming_Students` rows for the active cycle when provided so funded
 * students who have not yet submitted an application trigger an alert instead
 * of silently passing as `allCovered: true`.
 */
function computeGuaranteedFundingCoverage_(applications, assignments, cycle, ledgerRows, incomingRows) {
  const activeCycleId = String((cycle && cycle.Cycle_ID) || '').trim();
  const qMap = {
    AU: (cycle && cycle.Quarter_AU) || 'AUT27',
    WI: (cycle && cycle.Quarter_WI) || 'WIN28',
    SP: (cycle && cycle.Quarter_SP) || 'SPR28'
  };

  function normQ(q) {
    const s = String(q || '').toUpperCase().trim();
    if (/^AU/.test(s)) return 'AU';
    if (/^WI/.test(s)) return 'WI';
    if (/^SP/.test(s)) return 'SP';
    return s;
  }

  const activeStatuses = ['PROPOSED', 'READY_TO_NOTIFY', 'OFFER_SENT', 'CHANGE_PENDING', 'CHANGE_SENT', 'ACCEPTED', 'ACTIVE', 'COMPLETED'];
  const assignByEmailQ = {};
  const declinedByEmailQ = {};

  (assignments || []).forEach(function (asg) {
    const em = String(asg.TA_Email || '').trim().toLowerCase();
    if (!em) return;
    const qk = normQ(asg.Quarter);
    const key = em + '|' + qk;
    const st = String(asg.Assignment_Status || 'PROPOSED').toUpperCase().trim();
    if (activeStatuses.indexOf(st) !== -1) {
      if (!assignByEmailQ[key]) assignByEmailQ[key] = [];
      assignByEmailQ[key].push(asg);
    } else if (st === 'DECLINED') {
      if (!declinedByEmailQ[key]) declinedByEmailQ[key] = [];
      declinedByEmailQ[key].push(asg);
    }
  });

  // Index GPC_VERIFIED ledger rows for this cycle by normalized student email
  const verifiedLedgerByEmail = {};
  (ledgerRows || []).forEach(function (lr) {
    if (activeCycleId && String(lr.Cycle_ID || '').trim() !== activeCycleId) return;
    const st = String(lr.Verification_Status || '').toUpperCase().trim();
    if (st !== 'GPC_VERIFIED') return;
    const em = String(lr.Student_Email || '').trim().toLowerCase();
    if (em) verifiedLedgerByEmail[em] = lr;
  });

  const obligations = [];
  const uncoveredItems = [];
  const doubleBookedItems = [];
  const missingApplicationItems = [];
  const seenStudentEmails = {};
  let coveredCount = 0;

  function pushObligation(studentEmail, studentName, program, qk, verified, verStatus, exceptionNote, missingAppState) {
    const key = studentEmail + '|' + qk;
    const hits = assignByEmailQ[key] || [];
    const decl = declinedByEmailQ[key] || [];
    let state = missingAppState || 'UNASSIGNED';
    if (hits.length === 1) {
      state = 'COVERED';
      coveredCount++;
    } else if (hits.length > 1) {
      state = 'DOUBLE_BOOKED';
      coveredCount++;
    } else if (exceptionNote) {
      state = 'EXEMPT';
      coveredCount++;
    } else if (decl.length > 0 && !missingAppState) {
      state = 'DECLINED_NEEDS_REPLACEMENT';
    }

    const item = {
      studentEmail: studentEmail,
      studentName: studentName,
      program: program,
      quarterKey: qk,
      quarterLabel: qMap[qk],
      fundingVerified: verified,
      verificationStatus: verStatus,
      state: state,
      assignedCourses: hits.map(function (h) { return h.Course_Code; }),
      exceptionNote: exceptionNote
    };
    obligations.push(item);
    if (state === 'UNASSIGNED' || state === 'DECLINED_NEEDS_REPLACEMENT' || state === 'MISSING_APPLICATION' || state === 'INCOMING_NOT_APPLIED') {
      uncoveredItems.push(item);
    }
    if (state === 'MISSING_APPLICATION' || state === 'INCOMING_NOT_APPLIED') {
      missingApplicationItems.push(item);
    }
    if (state === 'DOUBLE_BOOKED') doubleBookedItems.push(item);
  }

  (applications || []).forEach(function (app) {
    const em = String(app.Student_Email || '').trim().toLowerCase();
    if (em) seenStudentEmails[em] = true;
    if (String(app.Academic_Alert || '').toUpperCase().indexOf('YES') !== -1) return;
    const name = (String(app.First_Name || '') + ' ' + String(app.Last_Name || '')).trim() || em;
    let flags = effectiveFundedFlags_(app);
    let verStatus = app.Funding_Verification_Status || 'UNVERIFIED';
    let exceptionNote = String(app.Funding_Exception_Note || '').trim();

    // If application has no verified flags yet, consult verified ledger row for this cycle
    const lr = verifiedLedgerByEmail[em];
    if (lr && !flags.verified) {
      const fType = String(lr.Funding_Type || 'TA').toUpperCase().trim();
      if (fType !== 'FELLOWSHIP' && fType !== 'RA') {
        flags = {
          AU: String(lr.Funded_AU || '').toUpperCase() === 'YES',
          WI: String(lr.Funded_WI || '').toUpperCase() === 'YES',
          SP: String(lr.Funded_SP || '').toUpperCase() === 'YES',
          verified: true
        };
        verStatus = 'GPC_VERIFIED';
        if (!exceptionNote && lr.Exception_Note) exceptionNote = String(lr.Exception_Note).trim();
      }
    }

    ['AU', 'WI', 'SP'].forEach(function (qk) {
      if (!flags[qk]) return;
      pushObligation(em, name, app.Program || '', qk, flags.verified, verStatus, exceptionNote, null);
    });
  });

  // Union 1: GPC_VERIFIED Student_Funding_Ledger rows with no submitted application yet
  Object.keys(verifiedLedgerByEmail).forEach(function (em) {
    if (seenStudentEmails[em]) return;
    const lr = verifiedLedgerByEmail[em];
    const fType = String(lr.Funding_Type || 'TA').toUpperCase().trim();
    // Fellowship-only or RA-only guarantees do not require a departmental TA slot
    if (fType === 'FELLOWSHIP' || fType === 'RA') return;
    seenStudentEmails[em] = true;
    const name = String(lr.Student_Name || em).trim();
    const exceptionNote = String(lr.Exception_Note || '').trim();
    ['AU', 'WI', 'SP'].forEach(function (qk) {
      if (String(lr['Funded_' + qk] || '').toUpperCase() !== 'YES') return;
      pushObligation(em, name, '', qk, true, 'GPC_VERIFIED', exceptionNote, 'MISSING_APPLICATION');
    });
  });

  // Union 2: Funded Incoming_Students rows with no submitted application or ledger entry yet
  (incomingRows || []).forEach(function (inc) {
    if (activeCycleId && String(inc.Cycle_ID || '').trim() && String(inc.Cycle_ID || '').trim() !== activeCycleId) return;
    const em = String(inc.Email_Or_Pending_ID || '').trim().toLowerCase();
    if (!em || seenStudentEmails[em]) return;
    const name = (String(inc.First_Name || '') + ' ' + String(inc.Last_Name || '')).trim() || em;
    ['AU', 'WI', 'SP'].forEach(function (qk) {
      if (String(inc['Funded_' + qk] || '').toUpperCase() !== 'YES') return;
      pushObligation(em, name, inc.Program || '', qk, true, 'INCOMING_ADMIT', '', 'INCOMING_NOT_APPLIED');
    });
  });

  return {
    totalObligations: obligations.length,
    coveredCount: coveredCount,
    uncoveredCount: uncoveredItems.length,
    doubleBookedCount: doubleBookedItems.length,
    missingApplicationCount: missingApplicationItems.length,
    allCovered: uncoveredItems.length === 0 && doubleBookedItems.length === 0,
    obligations: obligations,
    uncoveredItems: uncoveredItems,
    doubleBookedItems: doubleBookedItems,
    missingApplicationItems: missingApplicationItems
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    hasAutumnToSpringSpan_,
    parseFundingOfferText_,
    parseMultiYearFundingLetter_,
    extractDriveIdsFromUrlCell_,
    parseAcademicStartYearHint_,
    effectiveFundedFlags_,
    verifyStudentFunding,
    computeGuaranteedFundingCoverage_
  };
}
