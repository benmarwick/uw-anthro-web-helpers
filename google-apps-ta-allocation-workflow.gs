/**
 * TA Application Allocation Workflow & Evaluation Parser
 * Implements ASE Appointment Document Guidelines for the Anthropology Department
 *
 * Ranking logic follows Part I, Sections C and D:
 *
 *   PRE-SORT — Credential Strength (C.1 quality distinction):
 *     "satisfies requirements of" > "relevant to requirements of"
 *     Applied before all C.2–C.5 criteria in the open pool sort.
 *
 *   SECTION C (Automatic - applied in strict order after credential strength):
 *     C.2 - Guaranteed funding students rank above non-guaranteed students
 *     C.3 - Within each C.2 tier: students with ≤5 TA/RA quarters have
 *            priority over those with ≥6
 *     C.4 - Within the ≤5 group: seniority applied
 *     C.5 - Within the ≥6 group: seniority applied
 *
 *   SECTION D (Additional - applied only to break ties within the same C-rank):
 *     D.1 - Evidence of readiness (Teaching@UW attendance)
 *     D.2 - Teaching excellence (mean ACM score from OEA evaluations)
 *     D.3 - Academic merit from CV (flagged for manual review)
 *     D.4 - Unofficial transcripts (flagged for manual review)
 *
 *   Final tiebreaker: application timestamp (earlier = higher priority)
 *
 *   PASS 1B — Displacement of open-pool applicants (ASE Part I, Sections I.A & I.B):
 *     After standard Pass 1, any funded student still unplaced is given a
 *     second attempt. For each such student, the script scans courses in their
 *     quarter where they are eligible and at least one slot is held by an
 *     open-pool applicant whom the funded student outranks under the full
 *     C→D sort. The lowest-ranked open-pool applicant in the best available
 *     course is displaced, and the funded student takes their slot.
 *     Displaced applicants are flagged in the output as "Displaced (Funded Student Accommodation)".
 */

// --- CONFIGURATION ---
let CONFIG = {
  FORM_SHEET_NAME: "Form Responses 1",
  FORECAST_SPREADSHEET_ID: "1KTLT-PZzRjaZYCOdWGMEfAcZwEjby1mhXWoJMnUF8E0",
  FORECAST_SHEET_NAME: "TA needs",
  OUTPUT_SHEET_NAME: "Ranked_Applicants",
  UNLISTED_COURSES: "",
  QUARTER_FUNDING_MAP: {
    "AU": "Do you have guaranteed funding for AUT26?",
    "WI": "Do you have guaranteed funding for WIN27?",
    "SP": "Do you have guaranteed funding for SPR27?"
  },
  FIELD_MATCH_MAP: {
    "ARCHY": "Archaeology PhD",
    "ANTH":  "Sociocultural PhD",
    "BIOA":  "Biological Anthropology PhD"
  },
  SUBDISCIPLINE_ORDER: {
    "Archaeology PhD":             1,
    "Biological Anthropology PhD": 2,
    "Sociocultural PhD":           3
  },
  CREDENTIAL_STRENGTH: {
    SATISFIES: 2,
    RELEVANT:  1,
    NONE:      0
  }
};


// --- CUSTOM MENU ---
function onOpen() {
  SpreadsheetApp.getUi().createMenu('TA Allocation')
    .addItem('1. Extract Evaluation Scores', 'processEvaluationsColumn')
    .addItem('2. Run Ranking Workflow', 'mainWorkflow')
    .addSeparator()
    .addItem('⚙️ Initialize Settings Tab', 'createSettingsTab')
    .addToUi();
}


function createSettingsTab() {
  const db = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = db.getSheetByName("Settings");
  if (!sheet) {
    sheet = db.insertSheet("Settings", 0); // Insert at the front
    const defaultSettings = [
      ["Setting Key", "Value", "Description"],
      ["FORM_SHEET_NAME", "Form Responses 1", "Tab name where form responses land"],
      ["FORECAST_SPREADSHEET_ID", CONFIG.FORECAST_SPREADSHEET_ID, "ID of the Forecast spreadsheet"],
      ["FORECAST_SHEET_NAME", "TA needs", "Tab name for forecast data"],
      ["OUTPUT_SHEET_NAME", "Ranked_Applicants", "Tab name for final ranking output"],
      ["UNLISTED_COURSES", "", "Optional comma-separated courses omitted from the form (e.g. ANTH 399, ARCHY 490)"],
      ["QUARTER_FUNDING_MAP_AU", CONFIG.QUARTER_FUNDING_MAP["AU"], "Exact column header for Autumn funding"],
      ["QUARTER_FUNDING_MAP_WI", CONFIG.QUARTER_FUNDING_MAP["WI"], "Exact column header for Winter funding"],
      ["QUARTER_FUNDING_MAP_SP", CONFIG.QUARTER_FUNDING_MAP["SP"], "Exact column header for Spring funding"]
    ];
    sheet.getRange(1, 1, defaultSettings.length, 3).setValues(defaultSettings);
    sheet.getRange(1, 1, 1, 3).setFontWeight("bold").setBackground("#d9ead3");
    sheet.autoResizeColumns(1, 3);
  }
  SpreadsheetApp.getUi().alert("Settings tab generated! You can now safely update script variables there without touching the code.");
}

function loadSettings() {
  const db = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = db.getSheetByName("Settings");
  if (!sheet) return; // Fallback to hardcoded CONFIG if tab doesn't exist
  
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const key = (data[i][0] || "").toString().trim();
    const rawVal = data[i][1];
    if (!key || rawVal === null || rawVal === undefined) continue;
    const value = rawVal.toString().trim();
    if (value === "") continue; // Skip blank cells so CONFIG defaults are never overwritten
    
    if (key.startsWith("QUARTER_FUNDING_MAP_")) {
      const q = key.split("_").pop();
      CONFIG.QUARTER_FUNDING_MAP[q] = value;
    } else if (CONFIG[key] !== undefined) {
      CONFIG[key] = value;
    }
  }
}

function preFlightCheck() {
  const db = SpreadsheetApp.getActiveSpreadsheet();
  const formSheet = db.getSheetByName(CONFIG.FORM_SHEET_NAME);
  if (!formSheet) return { valid: false, error: `Missing Form tab: "${CONFIG.FORM_SHEET_NAME}". Check your Settings tab.` };

  let forecastDb;
  try {
    forecastDb = SpreadsheetApp.openById(CONFIG.FORECAST_SPREADSHEET_ID);
  } catch(e) {
    return { valid: false, error: `Cannot open Forecast spreadsheet. Ensure the ID in Settings is correct and you have access.` };
  }
  
  const forecastSheet = forecastDb.getSheetByName(CONFIG.FORECAST_SHEET_NAME);
  if (!forecastSheet) return { valid: false, error: `Missing Forecast tab: "${CONFIG.FORECAST_SHEET_NAME}" in the target spreadsheet.` };

  // Check required Form columns (including AU, WI, and SP funding headers)
  const formHeaders = formSheet.getRange(1, 1, 1, formSheet.getLastColumn()).getValues()[0].map(h => h.toString().trim());
  const requiredForm = [
    "Email Address",
    "Timestamp",
    CONFIG.QUARTER_FUNDING_MAP["AU"],
    CONFIG.QUARTER_FUNDING_MAP["WI"],
    CONFIG.QUARTER_FUNDING_MAP["SP"],
    "Which program are you in?"
  ];
  const missingForm = requiredForm.filter(h => !formHeaders.includes(h));
  if (missingForm.length > 0) return { valid: false, error: `Missing critical columns in Form Responses: ${missingForm.join(" | ")}` };

  // Check required Forecast columns
  const fcHeaders = forecastSheet.getRange(1, 1, 1, forecastSheet.getLastColumn()).getValues()[0].map(h => h.toString().trim());
  const requiredFc = ["Quarter", "Year", "Prefix", "Course #", "# TAs"];
  const missingFc = requiredFc.filter(h => !fcHeaders.includes(h));
  if (missingFc.length > 0) return { valid: false, error: `Missing critical columns in Forecast sheet: ${missingFc.join(" | ")}` };

  return { valid: true };
}

// ==========================================
// FEATURE 1: EVALUATION PROCESSING
// ==========================================

function processEvaluationsColumn() {
  loadSettings(); // Respect Settings tab overrides (e.g. FORM_SHEET_NAME)
  const ui    = SpreadsheetApp.getUi();
  const db    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = db.getSheetByName(CONFIG.FORM_SHEET_NAME);

  if (!sheet) {
    ui.alert("Error", "Could not find the Form Responses sheet. Check Settings.", ui.ButtonSet.OK);
    return;
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const headers      = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const evalColIndex = headers.findIndex(
    h => h.toString().includes("Upload your OEA/Faculty Evaluations")
  ) + 1;

  if (evalColIndex === 0) {
    ui.alert("Error", "Could not find the evaluations column header.", ui.ButtonSet.OK);
    return;
  }

  const urlData      = sheet.getRange(2, evalColIndex, lastRow - 1, 1).getValues();
  const outputValues = [];

  for (let i = 0; i < urlData.length; i++) {
    const url = urlData[i][0];
    let outputText = "";

    if (url && typeof url === 'string' && url.trim() !== "") {
      const fileIds = extractDriveIdsFromUrls(url);
      if (fileIds.length > 0) {
        const allParsedEvals = [];
        const fileErrors = [];
        fileIds.forEach(fileId => {
          try {
            const parsedEvals = parseEvaluationsPDF(fileId);
            allParsedEvals.push(...parsedEvals);
          } catch (error) {
            fileErrors.push(error.message);
          }
        });

        if (allParsedEvals.length > 0) {
          let sum = 0, validCount = 0;
          allParsedEvals.forEach(e => {
            if (e.adjustedMedian !== null && !isNaN(e.adjustedMedian)) {
              sum += e.adjustedMedian;
              validCount++;
            }
          });
          if (validCount > 0) {
            const mean = parseFloat((sum / validCount).toFixed(2)).toString();
            outputText = `Mean ACM ${mean} from ${validCount} evaluations`;
            if (fileErrors.length > 0) {
              outputText += ` (${fileErrors.length} file error(s))`;
            }
          } else {
            outputText = "No ACM scores found in document";
          }
        } else if (fileErrors.length > 0) {
          outputText = "Error parsing file: " + fileErrors.join("; ");
        } else {
          outputText = "No evaluations parsed (explanatory document?)";
        }
      } else {
        outputText = "Invalid Google Drive URL";
      }
    } else {
      outputText = "No URL provided";
    }
    outputValues.push([outputText]);
  }

  // Locate existing "Evaluation Summary (Auto)" column dynamically or append a new column
  const existingSummaryIdx = headers.findIndex(
    h => h.toString().trim() === "Evaluation Summary (Auto)"
  );
  const targetColIndex = existingSummaryIdx !== -1
    ? existingSummaryIdx + 1
    : sheet.getLastColumn() + 1;
  sheet.getRange(1, targetColIndex).setValue("Evaluation Summary (Auto)");
  sheet.getRange(2, targetColIndex, outputValues.length, 1).setValues(outputValues);
  
  ui.alert("Success", 'Evaluation extraction complete. Check the "Evaluation Summary (Auto)" column.', ui.ButtonSet.OK);
}

function parseEvaluationsPDF(pdfFileId) {
  const pdfBlob = DriveApp.getFileById(pdfFileId).getBlob();
  let tempDocFile = null;
  try {
    if (typeof Drive !== "undefined" && Drive.Files && typeof Drive.Files.create === "function") {
      // Drive API v3 uses 'name'
      tempDocFile = Drive.Files.create(
        { name: "Temp_OCR_Document", mimeType: MimeType.GOOGLE_DOCS },
        pdfBlob
      );
    } else if (typeof Drive !== "undefined" && Drive.Files && typeof Drive.Files.insert === "function") {
      // Drive API v2 uses 'title' and { ocr: true }
      tempDocFile = Drive.Files.insert(
        { title: "Temp_OCR_Document", mimeType: MimeType.GOOGLE_DOCS },
        pdfBlob,
        { ocr: true }
      );
    } else {
      throw new Error("Drive Advanced Service is not enabled.");
    }
    const tempDoc  = DocumentApp.openById(tempDocFile.id);
    const fullText = tempDoc.getBody().getText();
    return extractDataFromText(fullText);
  } finally {
    if (tempDocFile && tempDocFile.id) {
      try {
        DriveApp.getFileById(tempDocFile.id).setTrashed(true);
      } catch (cleanupErr) {
        // Avoid masking original error if cleanup fails
      }
    }
  }
}

function extractDataFromText(text) {
  const results = [];
  const chunks  = text.split(/Term:/i);
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk.includes("Overall Summative Rating")) continue;
    let evalData      = { adjustedMedian: null };
    const medianMatch = chunk.match(/(\d\.\d)[\s\n]+(\d\.\d)[\s\n]*\(0=lowest;\s*5=highest\)/i);
    if (medianMatch) evalData.adjustedMedian = parseFloat(medianMatch[2]);
    results.push(evalData);
  }
  return results;
}

function extractDriveIdFromUrl(url) {
  const idMatch = url.match(/id=([-\w]{25,})/);
  if (idMatch) return idMatch[1];
  const dMatch = url.match(/\/d\/([-\w]{25,})/);
  if (dMatch) return dMatch[1];
  return null;
}

function extractDriveIdsFromUrls(urlCell) {
  if (!urlCell || typeof urlCell !== "string") return [];
  const seen = new Set();
  const ids  = [];
  urlCell.split(/[\s,]+/).forEach(part => {
    const id = extractDriveIdFromUrl(part.trim());
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  });
  return ids;
}


// ==========================================
// FEATURE 2: RANKING WORKFLOW
// ==========================================

function mainWorkflow() {
  const ui = SpreadsheetApp.getUi();
  
  loadSettings(); // Pull dynamic data from the Settings tab
  
  const validation = preFlightCheck(); // Validate all sheets/columns exist
  if (!validation.valid) {
    ui.alert("Error", validation.error, ui.ButtonSet.OK);
    return;
  }

  try {
    const db = SpreadsheetApp.getActiveSpreadsheet();
    const applicantsSheet = db.getSheetByName(CONFIG.FORM_SHEET_NAME);
    
    const forecastDb    = SpreadsheetApp.openById(CONFIG.FORECAST_SPREADSHEET_ID);
    const forecastSheet = forecastDb.getSheetByName(CONFIG.FORECAST_SHEET_NAME);
    if (!forecastSheet) throw new Error(`Could not find the '${CONFIG.FORECAST_SHEET_NAME}' tab in the forecast workbook.`);

    const rawApplicants = fetchSheetData(applicantsSheet);
    const rawForecast   = fetchSheetData(forecastSheet);

    const forecast = parseForecast(rawForecast);
    
    // Determine genuinely unlisted courses from the linked Google Form schema (when available)
    // plus any explicit UNLISTED_COURSES configured in Settings. Never treat an unchecked listed
    // course as universally eligible solely because 0 applicants selected it.
    const activeForecast   = forecast.filter(c => c.tasNeeded > 0);
    const formListedSet    = extractListedCoursesFromForm(applicantsSheet);
    const explicitUnlisted = new Set(parseCourseListText(CONFIG.UNLISTED_COURSES || ""));
    const unlistedSet      = new Set(explicitUnlisted);
    if (formListedSet !== null) {
      activeForecast.forEach(c => {
        if (!formListedSet.has(c.normalizedCode)) unlistedSet.add(c.normalizedCode);
      });
    }
    const unlistedCourses = Array.from(unlistedSet);

    const applicants = parseApplicants(rawApplicants, applicantsSheet, unlistedCourses);

    const { rankedResults, warnings, displacements } = allocateApplicants(applicants, forecast);

    // Flag active forecast courses with 0 eligible applicants when Form schema was unavailable
    if (formListedSet === null) {
      const responseListedSet = extractAllListedCourses(rawApplicants);
      activeForecast.forEach(c => {
        if (!responseListedSet.has(c.normalizedCode) && !unlistedSet.has(c.normalizedCode)) {
          warnings.push({
            type:    "ZERO_ELIGIBLE_COURSE",
            quarter: c.quarter,
            course:  `${c.prefix} ${c.courseNum}`,
            message: `No applicants matched criteria for ${c.prefix} ${c.courseNum} (${c.quarter} ${c.year}). If this course was omitted from the Google Form, add it to UNLISTED_COURSES in Settings.`
          });
        }
      });
    }

    writeResultsToSheet(db, rankedResults);
    writeSummarySheet(db, rankedResults, warnings, displacements, applicants, forecast);

    ui.alert(
      'Success',
      'Applicant ranking complete. Check the "Ranked_Applicants" and "Allocation_Summary" sheets.',
      ui.ButtonSet.OK
    );
  } catch (error) {
    ui.alert('Error', error.message, ui.ButtonSet.OK);
  }
}


function fetchSheetData(sheet) {
  if (!sheet) throw new Error("A required sheet was not found. Please check sheet names.");
  const data    = sheet.getDataRange().getValues();
  const headers = data.shift();
  return data.map(row => {
    let obj = {};
    headers.forEach((header, i) => { obj[header.toString().trim()] = row[i]; });
    return obj;
  });
}

function normalizeCourseCode(prefix, number) {
  if (!prefix || !number) return "";
  return (prefix.toString() + number.toString()).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function extractPrefix(normalizedCode) {
  const match = normalizedCode.match(/^(ARCHY|BIOA|ANTH)/i);
  return match ? match[1].toUpperCase() : null;
}

function readEvalSummaries(sheet) {
  const headers       = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const emailColIndex = headers.findIndex(h => h.toString().toLowerCase().includes("email"));
  const evalColIndex  = headers.findIndex(h => h.toString().includes("Evaluation Summary (Auto)"));
  if (emailColIndex === -1 || evalColIndex === -1) return {};
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return {};
  const emailData = sheet.getRange(2, emailColIndex + 1, lastRow - 1, 1).getValues();
  const evalData  = sheet.getRange(2, evalColIndex  + 1, lastRow - 1, 1).getValues();
  const map = {};
  for (let i = 0; i < emailData.length; i++) {
    const email   = (emailData[i][0] || "").toString().trim().toLowerCase();
    const evalStr = (evalData[i][0]  || "").toString().trim();
    if (!email) continue;
    const match = evalStr.match(/Mean ACM\s+([\d.]+)/i);
    map[email] = match ? parseFloat(match[1]) : null;
  }
  return map;
}

function readManualReviewFlags(sheet) {
  const headers            = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const emailColIndex      = headers.findIndex(h => h.toString().toLowerCase().includes("email"));
  const cvColIndex         = headers.findIndex(h => /cv|curriculum vitae|resume/i.test(h.toString()));
  const transcriptColIndex = headers.findIndex(h => /transcript/i.test(h.toString()));
  if (emailColIndex === -1) return {};
  const lastRow        = sheet.getLastRow();
  if (lastRow < 2) return {};
  const numRows        = lastRow - 1;
  const emailData      = sheet.getRange(2, emailColIndex + 1, numRows, 1).getValues();
  const cvData         = cvColIndex         !== -1 ? sheet.getRange(2, cvColIndex         + 1, numRows, 1).getValues() : null;
  const transcriptData = transcriptColIndex !== -1 ? sheet.getRange(2, transcriptColIndex + 1, numRows, 1).getValues() : null;
  const map = {};
for (let i = 0; i < emailData.length; i++) {
    const email = (emailData[i][0] || "").toString().trim().toLowerCase();
    if (!email) continue;
    map[email] = {
      cvSubmitted:         cvData         ? !!(cvData[i][0]         || "").toString().trim() : null,
      cvUrl:               cvData         ? (cvData[i][0]           || "").toString().trim() : null,
      transcriptSubmitted: transcriptData ? !!(transcriptData[i][0] || "").toString().trim() : null,
      transcriptUrl:       transcriptData ? (transcriptData[i][0]   || "").toString().trim() : null
    };
  }
  return map;
}

function parseCourseListText(courseListStr) {
  const codes = [];
  let currentPrefix = null;
  const parts = (courseListStr || "").split(/,|(?:\s+and\s+)|(?:\s+or\s+)|&/i);
  parts.forEach(rawPart => {
    const part = rawPart.trim();
    if (!part) return;
    const fullMatch = part.match(/(ANTH|ARCHY|BIO\s*A)\s*(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)*)/i);
    if (fullMatch) {
      currentPrefix = fullMatch[1];
      fullMatch[2].split('/').forEach(num => {
        const code = normalizeCourseCode(currentPrefix, num.trim());
        if (code) codes.push(code);
      });
      return;
    }
    if (currentPrefix) {
      const numMatch = part.match(/^(\d{3}[A-Z]?(?:\s*\/\s*\d{3}[A-Z]?)*)\b/i);
      if (numMatch) {
        numMatch[1].split('/').forEach(num => {
          const code = normalizeCourseCode(currentPrefix, num.trim());
          if (code) codes.push(code);
        });
      }
    }
  });
  return codes;
}

function extractCoursesFromCriteriaString(criteriaStr) {
  const codes = [];
  const clauseRegex = /\((satisfies requirements of|relevant to requirements of)\s+([^)]+)\)/gi;
  let m;
  while ((m = clauseRegex.exec((criteriaStr || "").toString())) !== null) {
    parseCourseListText(m[2]).forEach(code => codes.push(code));
  }
  return codes;
}

function extractListedCoursesFromForm(sheet) {
  try {
    if (typeof FormApp === "undefined" || !sheet) return null;
    const formUrl = (typeof sheet.getFormUrl === "function" && sheet.getFormUrl()) ||
      (sheet.getParent && typeof sheet.getParent().getFormUrl === "function" && sheet.getParent().getFormUrl()) ||
      null;
    if (!formUrl) return null;
    const form = FormApp.openByUrl(formUrl);
    const items = form.getItems();
    const listed = new Set();
    let foundCriteriaItem = false;
    items.forEach(item => {
      const title = (item.getTitle() || "").toString();
      if (!title.includes("Choose *ALL* criteria") && !title.toLowerCase().includes("eligible to ta")) return;
      if (item.getType() === FormApp.ItemType.CHECKBOX) {
        foundCriteriaItem = true;
        item.asCheckboxItem().getChoices().forEach(choice => {
          extractCoursesFromCriteriaString(choice.getValue()).forEach(code => listed.add(code));
        });
      }
    });
    return foundCriteriaItem ? listed : null;
  } catch (e) {
    return null;
  }
}

function extractAllListedCourses(rawApplicants) {
  const listed = new Set();
  rawApplicants.forEach(row => {
    const criteriaStr = (row["Choose *ALL* criteria that you meet to make you eligible to TA for as many courses as possible, then add any additional details in the next question"] || "").toString();
    extractCoursesFromCriteriaString(criteriaStr).forEach(code => listed.add(code));
  });
  return listed;
}

// ==========================================
// CREDENTIAL STRENGTH PARSING
// ==========================================

function parseEligibilityMap(criteriaStr, taCols) {
  const map = {};

  function upsert(normCode, strength, strengthLabel, reason) {
    if (!normCode) return;
    if (!map[normCode]) {
      map[normCode] = { strength, strengthLabel, reasons: [] };
    } else if (strength > map[normCode].strength) {
      map[normCode].strength      = strength;
      map[normCode].strengthLabel = strengthLabel;
    }
    if (reason && !map[normCode].reasons.includes(reason)) {
      map[normCode].reasons.push(reason);
    }
  }

  (taCols || []).forEach(taStr => {
    const str = (taStr || "").toString().trim().toUpperCase();
    if (!str || str === "N/A" || str === "NA") return;
    parseCourseListText(str).forEach(code => {
      upsert(
        code,
        CONFIG.CREDENTIAL_STRENGTH.SATISFIES,
        "Prior TA History",
        `Prior TA History: ${str}`
      );
    });
  });

  /* Single-pass sequential parse so reasonText never swallows earlier checkbox items */
  const text = (criteriaStr || "").toString();
  const clauseRegex = /\((satisfies requirements of|relevant to requirements of)\s+([^)]+)\)/gi;
  let lastIndex = 0;
  let m;
  while ((m = clauseRegex.exec(text)) !== null) {
    const rawReason = text.slice(lastIndex, m.index);
    lastIndex = clauseRegex.lastIndex;

    const reasonText    = rawReason.replace(/^[\s,;]+|[\s,;]+$/g, '').replace(/^(or[\s,]+)+/i, '');
    const kindLower     = m[1].toLowerCase();
    const isSatisfies   = kindLower.startsWith("satisfies");
    const strength      = isSatisfies ? CONFIG.CREDENTIAL_STRENGTH.SATISFIES : CONFIG.CREDENTIAL_STRENGTH.RELEVANT;
    const strengthLabel = isSatisfies ? "Satisfies" : "Relevant To";
    const fullStatement = `${reasonText} (${m[1]} ${m[2]})`;

    parseCourseListText(m[2]).forEach(code => {
      upsert(code, strength, strengthLabel, fullStatement);
    });
  }

  return map;
}

function getCredentialStrength(applicant, normalizedCode) {
  const entry = applicant.eligibilityMap[normalizedCode];
  return entry ? entry.strength : CONFIG.CREDENTIAL_STRENGTH.NONE;
}

function getCredentialStrengthLabel(applicant, normalizedCode) {
  const entry = applicant.eligibilityMap[normalizedCode];
  if (!entry) return "None";
  return entry.strengthLabel;
}


// ==========================================
// APPLICANT PARSING
// ==========================================

function parseApplicants(rawApplicants, sheet, unlistedCourses) {
  const evalSummaries     = readEvalSummaries(sheet);
  const manualReviewFlags = readManualReviewFlags(sheet);

  return rawApplicants.map(row => {
    const academicAlert = row["Have you been informed in writing by your advisor or the Graduate Program Coordinator that you are on 'Academic Notification', 'Academic Alert', or 'Final Academic Alert' status?"];
    const isEligible    = !(academicAlert || "").toString().toUpperCase().includes("YES");

    const seniorityStr = row["What is your seniority, as defined by your progress through the program? (cf. ASE Part 1-A-4)"] || "";
    let seniorityScore = 1;
    if (seniorityStr.includes("PhD Candidate"))       seniorityScore = 3;
    else if (seniorityStr.includes("Obtained UW MA")) seniorityScore = 2;

    const taCols = Object.keys(row)
      .filter(k => /list your .* TA position/i.test(k))
      .map(k => row[k]);
    const taCount   = taCols.filter(t => {
      const s = (t || "").toString().trim().toUpperCase();
      return s && s !== "N/A" && s !== "NA";
    }).length;
    // ASE C.3: students with ≤5 prior TA/RA quarters have priority over those with ≥6
    const under5TAs = taCount <= 5;

    const criteriaStr    = row["Choose *ALL* criteria that you meet to make you eligible to TA for as many courses as possible, then add any additional details in the next question"] || "";
    const eligibilityMap = parseEligibilityMap(criteriaStr, taCols);

    // Inject unlisted courses to ensure baseline eligibility for accommodation
    unlistedCourses.forEach(uc => {
      if (!eligibilityMap[uc]) {
        eligibilityMap[uc] = {
          strength: CONFIG.CREDENTIAL_STRENGTH.NONE,
          strengthLabel: "None (Unlisted)",
          reasons:["Unlisted course: administrative baseline eligibility"]
        };
      }
    });

    const readiness = (row["Teaching@UW: Strategies for TAs:"] || "").toString().toUpperCase();
    const isReady   = readiness.includes("YES") || readiness.includes("INTEND TO COMPLETE");

    const email       = (row["Email Address"] || "").toString().trim().toLowerCase();
    const acmScore    = evalSummaries[email] !== undefined ? evalSummaries[email] : null;
    const reviewFlags = manualReviewFlags[email] || { cvSubmitted: null, transcriptSubmitted: null };

    return {
      timestamp:           new Date(row["Timestamp"]),
      name:                `${row["First Name:"]} ${row["Last Name:"]}`,
      email:               row["Email Address"],
      program:             row["Which program are you in?"],
      isEligible,
      guaranteedFunding: {
        "AU": (row[CONFIG.QUARTER_FUNDING_MAP["AU"]] || "").toString().toUpperCase() === "YES",
        "WI": (row[CONFIG.QUARTER_FUNDING_MAP["WI"]] || "").toString().toUpperCase() === "YES",
        "SP": (row[CONFIG.QUARTER_FUNDING_MAP["SP"]] || "").toString().toUpperCase() === "YES"
      },
      seniorityScore,
      seniorityText:       seniorityStr,
      taCount,
      under5TAs,
      eligibleCourses:     Object.keys(eligibilityMap),
      eligibilityMap,
      isReady,
      acmScore,
      cvSubmitted:         reviewFlags.cvSubmitted,
      cvUrl:               reviewFlags.cvUrl,
      transcriptSubmitted: reviewFlags.transcriptSubmitted,
      transcriptUrl:       reviewFlags.transcriptUrl
    };
  });
}

function parseForecast(rawForecast) {
  return rawForecast.map(row => {
    const rawTAs = row["# TAs"];
    const parsed = (rawTAs === "" || rawTAs === null || rawTAs === undefined) ? 0 : Number(rawTAs);
    const tasNeeded = isNaN(parsed) ? 0 : Math.max(0, parsed);
    return {
      quarter:        (row["Quarter"] || "").toString().trim(),
      year:           row["Year"],
      prefix:         (row["Prefix"] || "").toString().trim(),
      courseNum:      (row["Course #"] || "").toString().trim(),
      normalizedCode: normalizeCourseCode(row["Prefix"], row["Course #"]),
      title:          row["Title"],
      tasNeeded
    };
  }).filter(c => c.normalizedCode !== "");
}


// ==========================================
// SORT FUNCTIONS
// ==========================================

function areApplicantsTied(a, b, courseCode, quarter) {
  // 1. Department Status (General Provisions)
  if (isInDepartment(a) !== isInDepartment(b)) return false;
  // 2. Credential Strength (C.1)
  if (getCredentialStrength(a, courseCode) !== getCredentialStrength(b, courseCode)) return false;
  // 3. Guaranteed Funding (C.2)
  if (a.guaranteedFunding[quarter] !== b.guaranteedFunding[quarter]) return false;
  // 4. TA Quarters < 5 (C.3)
  if (a.under5TAs !== b.under5TAs) return false;
  // 5. Seniority (C.4 & C.5)
  if (a.seniorityScore !== b.seniorityScore) return false;
  // 6. Readiness / Teaching@UW (D.1)
  if (a.isReady !== b.isReady) return false;
  // 7. ACM Score / Evaluations (D.2)
  if (a.acmScore !== b.acmScore) return false;
  // 8. CV Submitted (D.3)
  if (a.cvSubmitted !== b.cvSubmitted) return false;
  // 9. Transcript Submitted (D.4)
  if (a.transcriptSubmitted !== b.transcriptSubmitted) return false;
  
  // If ALL of the above match, the policy considers them 100% tied
  return true; 
}

function isInDepartment(applicant) {
  const prog = (applicant.program || "").toString().toLowerCase();
  // Matches "Sociocultural PhD", "Archaeology PhD", "Biological Anthropology PhD", and MA variations
  return prog.includes("anthropology") || 
         prog.includes("archaeology") || 
         prog.includes("sociocultural");
}

/**
 * RANKING - SECTION C: Automatic Ranking Criteria for Teaching Assistantships
 * Implements ASE Part I, Section C.2 → C.3 → C.4/C.5 hierarchy.
 *
 * Splits pool into four buckets based on funding and prior TA quarters,
 * sorts each internally by seniority (progress in program), then application timestamp,
 * and concatenates them in priority order.
 */
function sortBySectionC(pool, quarter) {
  
  // RANKING - ASE Part I, Section C.4 & C.5: Apply seniority (progress in program)
  const senioritySortFn = (a, b) => {
    if (a.seniorityScore !== b.seniorityScore) return b.seniorityScore - a.seniorityScore;
    
    // Fallback sorting strictly by timestamp for those with identical rankings
    return a.timestamp.getTime() - b.timestamp.getTime();
  };

  // RANKING - ASE Part I, Section C.2: Split by Guaranteed Funding 
  // RANKING - ASE Part I, Section C.3: Split by Prior TA Quarters (≤5 quarters vs ≥6 quarters)
  const guaranteedA    = pool.filter(a =>  a.guaranteedFunding[quarter] &&  a.under5TAs);
  const guaranteedB    = pool.filter(a =>  a.guaranteedFunding[quarter] && !a.under5TAs);
  const nonGuaranteedA = pool.filter(a => !a.guaranteedFunding[quarter] &&  a.under5TAs);
  const nonGuaranteedB = pool.filter(a => !a.guaranteedFunding[quarter] && !a.under5TAs);
  [guaranteedA, guaranteedB, nonGuaranteedA, nonGuaranteedB].forEach(g => g.sort(senioritySortFn));

  guaranteedA.forEach(a    => { a._cRankGroup = "A (≤5 quarters)"; });
  guaranteedB.forEach(a    => { a._cRankGroup = "B (6+ quarters)"; });
  nonGuaranteedA.forEach(a => { a._cRankGroup = "A (≤5 quarters)"; });
  nonGuaranteedB.forEach(a => { a._cRankGroup = "B (6+ quarters)"; });

  return[...guaranteedA,...guaranteedB,...nonGuaranteedA,...nonGuaranteedB];
}

/**
 * TIE-BREAKING - SECTION D: Additional Ranking Criteria
 * Implements ASE Part I, Section D.
 * 
 * This is applied as a tiebreaker only. It preserves all C-tier ordering,
 * and only re-orders applicants who are fully tied at the Section C level.
 */
function applySectionDTiebreakers(cSortedPool, quarter) {
  const compareBoolFlag = (a, b) => {
    if (a === b) return 0;
    if (a === true)  return -1;
    if (b === true)  return  1;
    if (a === false) return -1;
    return 1;
  };
  const compareAcm = (a, b) => {
    if (a === b) return 0;
    if (a === null) return  1;
    if (b === null) return -1;
    return b - a;
  };

  return cSortedPool.slice().sort((a, b) => {
    // Preserve Section C.2 Sorting (Funding)
    const aFund = a.guaranteedFunding[quarter] ? 1 : 0;
    const bFund = b.guaranteedFunding[quarter] ? 1 : 0;
    if (aFund !== bFund) return bFund - aFund;

    // Preserve Section C.3 Sorting (TA Quarters)
    const cGroupDiff = a._cRankGroup === b._cRankGroup ? 0
      : (a._cRankGroup < b._cRankGroup ? -1 : 1);
    if (cGroupDiff !== 0) return cGroupDiff;

    // Preserve Section C.4/C.5 Sorting (Seniority)
    const cSeniorityDiff = b.seniorityScore - a.seniorityScore;
    if (cSeniorityDiff !== 0) return cSeniorityDiff;

    // TIE-BREAKING - ASE Part I, Section D.1: Evidence of readiness (e.g. Teaching@UW)
    const dReadyDiff = (b.isReady ? 1 : 0) - (a.isReady ? 1 : 0);
    if (dReadyDiff !== 0) return dReadyDiff;

    // TIE-BREAKING - ASE Part I, Section D.2: Teaching excellence (mean ACM Score)
    const dAcmDiff = compareAcm(a.acmScore, b.acmScore);
    if (dAcmDiff !== 0) return dAcmDiff;

    // TIE-BREAKING - ASE Part I, Section D.3: Academic merit (CV submitted)
    const dCvDiff = compareBoolFlag(a.cvSubmitted, b.cvSubmitted);
    if (dCvDiff !== 0) return dCvDiff;

    // TIE-BREAKING - ASE Part I, Section D.4: Unofficial transcripts submitted
    const dTranscriptDiff = compareBoolFlag(a.transcriptSubmitted, b.transcriptSubmitted);
    if (dTranscriptDiff !== 0) return dTranscriptDiff;

    // Final fallback
    return a.timestamp.getTime() - b.timestamp.getTime();
  });
}

/**
 * RANKING - Full Candidate Sort
 * Applies the entire sorting hierarchy for a candidate pool against a specific course.
 * Order: Credential strength (C.1) → Hierarchy (C.2-C.5) → Tiebreakers (D.1-D.4).
 */
function sortPoolForCourse(pool, courseCode, quarter) {
  const cSorted  = sortBySectionC(pool, quarter);
  const cdSorted = applySectionDTiebreakers(cSorted, quarter);

  cdSorted.sort((a, b) => {
    // 1. IN-DEPARTMENT CHECK: Absolute Priority (General Provisions C)
    const aInDept = isInDepartment(a) ? 1 : 0;
    const bInDept = isInDepartment(b) ? 1 : 0;
    if (aInDept !== bInDept) return bInDept - aInDept;

    // 2. CREDENTIAL STRENGTH (ASE Part I, Section C.1)
    const strengthA = getCredentialStrength(a, courseCode);
    const strengthB = getCredentialStrength(b, courseCode);
    if (strengthA !== strengthB) return strengthB - strengthA;
    
    // 3. Preserve Section C and Section D sort order
    return 0; 
  });

  return cdSorted;
}

/**
 * TIE-BREAKING (Pass 1B Displacement): 
 * Compares two applicants for a specific course and quarter using the full 
 * sort order (Credential strength → C → D). 
 * 
 * Returns negative if A ranks higher than B, positive if B ranks higher than A.
 * Scales the return magnitude so higher-level guidelines easily outrank 
 * lower-level ties during Pass 1B displacement scoring.
 */
function compareApplicantsForCourse(a, b, courseCode, quarter) {
  // GENERAL PROVISIONS C: In-Department always outranks Out-of-Department
  const aInDept = isInDepartment(a) ? 1 : 0;
  const bInDept = isInDepartment(b) ? 1 : 0;
  if (aInDept !== bInDept) return (bInDept - aInDept) * 2000;

  // ASE Part I, Section C.1: Course Credential Eligibility Match
  const strengthA = getCredentialStrength(a, courseCode);
  const strengthB = getCredentialStrength(b, courseCode);
  if (strengthA !== strengthB) return (strengthB - strengthA) * 1000;

  // ASE Part I, Section C.2: Guaranteed Funding
  const aFund = a.guaranteedFunding[quarter] ? 1 : 0;
  const bFund = b.guaranteedFunding[quarter] ? 1 : 0;
  if (aFund !== bFund) return (bFund - aFund) * 900;

  // ASE Part I, Section C.3: Under 5 TA Quarters
  const aGroup = a.under5TAs ? 0 : 1;
  const bGroup = b.under5TAs ? 0 : 1;
  if (aGroup !== bGroup) return (aGroup - bGroup) * 800;

  // ASE Part I, Section C.4 & C.5: Seniority
  if (a.seniorityScore !== b.seniorityScore) return Math.sign(b.seniorityScore - a.seniorityScore) * 700;

  // ASE Part I, Section D.1: Readiness (Teaching@UW)
  const dReadyDiff = (b.isReady ? 1 : 0) - (a.isReady ? 1 : 0);
  if (dReadyDiff !== 0) return Math.sign(dReadyDiff) * 600;

  // ASE Part I, Section D.2: Teaching Excellence
  const compareAcm = (x, y) => {
    if (x === y) return 0;
    if (x === null) return  1;
    if (y === null) return -1;
    return Math.sign(y - x);
  };
  const dAcmDiff = compareAcm(a.acmScore, b.acmScore);
  if (dAcmDiff !== 0) return dAcmDiff * 500;

  // ASE Part I, Section D.3: CV submission
  const compareBool = (x, y) => {
    if (x === y) return 0;
    if (x === true)  return -1;
    if (y === true)  return  1;
    if (x === false) return -1;
    return 1;
  };
  const dCvDiff = compareBool(a.cvSubmitted, b.cvSubmitted);
  if (dCvDiff !== 0) return dCvDiff * 400;

  // ASE Part I, Section D.4: Transcript submission
  const dTransDiff = compareBool(a.transcriptSubmitted, b.transcriptSubmitted);
  if (dTransDiff !== 0) return dTransDiff * 300;

  // Application Timestamp
  return Math.sign(a.timestamp.getTime() - b.timestamp.getTime());
}


// ==========================================
// ALLOCATION ENGINE (TWO-PASS + DISPLACEMENT)
// ==========================================

function allocateApplicants(applicants, forecast) {
  // FILTERING - ASE Part I, Section B.1 & B.2: Minimum Eligibility Check
  // Only applicants who are making satisfactory progress (i.e. not on Academic Notification) are included.
  const eligibleApplicants = applicants.filter(a => a.isEligible);
  // Skip courses requesting 0 (or negative) TAs from allocation
  const activeForecast     = (forecast || []).filter(c => c.tasNeeded > 0);
  const results       = [];
  const warnings      = [];
  const displacements = [];

  const assignedFunded    = { "AU": {}, "WI": {}, "SP": {} };
  const fundedSlotsFilled = {};
  activeForecast.forEach(c => { fundedSlotsFilled[`${c.quarter}|${c.normalizedCode}`] = 0; });

  const displacedApplicantKeys = new Set();

  const quarters = ["AU", "WI", "SP"];

  // ── PASS 1: STANDARD GUARANTEED FUNDING ASSIGNMENT (ASE Part I, Section C.2) ────────────────────────
  quarters.forEach(quarter => {
    // FILTERING: Identify students with guaranteed funding who listed courses this quarter.
    const fundedStudents = eligibleApplicants.filter(a =>
      a.guaranteedFunding[quarter] &&
      a.eligibleCourses.some(code =>
        activeForecast.find(c => c.normalizedCode === code && c.quarter === quarter)
      )
    );

    // Scarcity-first course ordering. 
    // Unlisted courses will have a massive eligibleCount (everyone is eligible) 
    // and will therefore be processed LAST, allowing listed courses to fill first.
    const quarterCourses = activeForecast.filter(c => c.quarter === quarter).map(c => {
      const preferredProg = CONFIG.FIELD_MATCH_MAP[extractPrefix(c.normalizedCode)];
      const eligibleCount = eligibleApplicants.filter(a =>
        a.eligibleCourses.includes(c.normalizedCode)
      ).length;
      // Among funded students eligible for this course, how many are a field match?
      const fieldMatchFundedCount = fundedStudents.filter(a =>
        a.eligibleCourses.includes(c.normalizedCode) &&
        (a.program || "").includes(preferredProg)
      ).length;
      return { ...c, eligibleCount, fieldMatchFundedCount };
    }).sort((a, b) => {
      // Primary: scarcity (fewest eligible applicants first)
      if (a.eligibleCount !== b.eligibleCount) return a.eligibleCount - b.eligibleCount;
      // Secondary: courses with field-matched funded students get priority
      return b.fieldMatchFundedCount - a.fieldMatchFundedCount;
    });

    quarterCourses.forEach(course => {
      const slotKey = `${quarter}|${course.normalizedCode}`;
      const slotsAvailable = course.tasNeeded - (fundedSlotsFilled[slotKey] || 0);
      if (slotsAvailable <= 0) return;

      const preferredProgram = CONFIG.FIELD_MATCH_MAP[extractPrefix(course.normalizedCode)];

      // FILTERING: Only consider funded applicants who are eligible for this specific course.
      const candidatePool = fundedStudents.filter(a =>
        a.eligibleCourses.includes(course.normalizedCode) &&
        !assignedFunded[quarter][a.email]
      );

      const sorted = sortPoolForCourse(candidatePool, course.normalizedCode, quarter);
      sorted.sort((a, b) => {
        const aMatch = (a.program || "").includes(preferredProgram) ? 1 : 0;
        const bMatch = (b.program || "").includes(preferredProgram) ? 1 : 0;
        return bMatch - aMatch;
      });

      sorted.slice(0, slotsAvailable).forEach(student => {
        assignedFunded[quarter][student.email] = course.normalizedCode;
        fundedSlotsFilled[slotKey] = (fundedSlotsFilled[slotKey] || 0) + 1;
      });
    });
  });

  // ── PASS 1B: DISPLACEMENT OF OPEN-POOL APPLICANTS (ASE Part I, Sections I.A & I.B) ──────────────────
  quarters.forEach(quarter => {
    // Identify funded students still unplaced after Pass 1.
    const stillUnplaced = eligibleApplicants.filter(a =>
      a.guaranteedFunding[quarter] &&
      !assignedFunded[quarter][a.email]
    );

    if (stillUnplaced.length === 0) return;

    const openPoolHolders = {};
    activeForecast.filter(c => c.quarter === quarter).forEach(course => {
        const nonGuaranteedEligible = eligibleApplicants.filter(a =>
          a.eligibleCourses.includes(course.normalizedCode) &&
          !a.guaranteedFunding[quarter]
        );
        const sorted      = sortPoolForCourse(nonGuaranteedEligible, course.normalizedCode, quarter);
        const slotKey     = `${quarter}|${course.normalizedCode}`;
        const filledSlots = fundedSlotsFilled[slotKey] || 0;
        const openSlots   = Math.max(0, course.tasNeeded - filledSlots);
        openPoolHolders[course.normalizedCode] = sorted.slice(0, openSlots);
      });

    stillUnplaced.forEach(fundedStudent => {
      if (assignedFunded[quarter][fundedStudent.email]) return; 

      const displacementCandidates = [];

      activeForecast.filter(c => c.quarter === quarter).forEach(course => {
          if (!fundedStudent.eligibleCourses.includes(course.normalizedCode)) return;

          const holders = openPoolHolders[course.normalizedCode] ||[];
          if (holders.length === 0) return; 

          const weakestHolder = holders[holders.length - 1];

          // Use full tiebreaking matrix to see if funded student outranks the weakest holder
          const comparison = compareApplicantsForCourse(
            fundedStudent, weakestHolder, course.normalizedCode, quarter
          );
          if (comparison >= 0) return;

          const coursePrefix      = extractPrefix(course.normalizedCode);
          const expectedProgram   = coursePrefix ? CONFIG.FIELD_MATCH_MAP[coursePrefix] : null;
          const isFieldMatch      = expectedProgram ? (fundedStudent.program || "").includes(expectedProgram) : false;
          const credStrength      = getCredentialStrength(fundedStudent, course.normalizedCode);

          displacementCandidates.push({
            course,
            weakestHolder,
            isFieldMatch,
            credStrength,
            rankMargin: comparison
          });
        });

      if (displacementCandidates.length === 0) {
        warnings.push({
          type:    "UNPLACED_FUNDED_STUDENT",
          quarter,
          student: fundedStudent.name,
          email:   fundedStudent.email,
          program: fundedStudent.program,
          message: `${fundedStudent.name} has guaranteed funding for ${quarter} but could not be assigned to any course even after attempting displacement of open-pool applicants. Manual review required (see ASE Part I, Section I.A).`
        });
        return;
      }

      displacementCandidates.sort((a, b) => {
        if (a.isFieldMatch !== b.isFieldMatch) return b.isFieldMatch - a.isFieldMatch;
        if (a.credStrength !== b.credStrength) return b.credStrength - a.credStrength;
        return a.rankMargin - b.rankMargin;
      });

      const best           = displacementCandidates[0];
      const targetCourse   = best.course;
      const displaced      = best.weakestHolder;

      assignedFunded[quarter][fundedStudent.email] = targetCourse.normalizedCode;
      const targetSlotKey = `${quarter}|${targetCourse.normalizedCode}`;
      fundedSlotsFilled[targetSlotKey] = (fundedSlotsFilled[targetSlotKey] || 0) + 1;
      
      const holders = openPoolHolders[targetCourse.normalizedCode];
      const idx     = holders.indexOf(displaced);
      if (idx !== -1) holders.splice(idx, 1);

      const displacedKey = `${(displaced.email || "").toString().trim().toLowerCase()}|${quarter}|${targetCourse.normalizedCode}`;
      displacedApplicantKeys.add(displacedKey);

      displacements.push({
        quarter,
        course:            `${targetCourse.prefix} ${targetCourse.courseNum}`,
        fundedStudent:     fundedStudent.name,
        fundedEmail:       fundedStudent.email,
        fundedProgram:     fundedStudent.program,
        displacedStudent:  displaced.name,
        displacedEmail:    displaced.email,
        displacedProgram:  displaced.program,
        isFieldMatch:      best.isFieldMatch,
        credStrength:      getCredentialStrengthLabel(fundedStudent, targetCourse.normalizedCode),
        policyBasis:       "ASE Part I, Sections I.A & I.B"
      });
    });
  });

  // ── PASS 2: FULL RANKED OUTPUT PER COURSE ─────────────────────────────────
  activeForecast.forEach(course => {
    const quarter          = course.quarter;
    const preferredProgram = CONFIG.FIELD_MATCH_MAP[extractPrefix(course.normalizedCode)];

    // FILTERING: Generate final sorted arrays per course. Only include those who marked it as eligible.
    const pool = eligibleApplicants.filter(a =>
      a.eligibleCourses.includes(course.normalizedCode)
    );

    const fundedAssignedHere = pool.filter(a =>
      assignedFunded[quarter][a.email] === course.normalizedCode
    );
    const openPool = pool.filter(a =>
      !assignedFunded[quarter][a.email]
    );

    const fundedSorted = sortPoolForCourse(fundedAssignedHere, course.normalizedCode, quarter);
    fundedSorted.sort((a, b) => {
      const aMatch = (a.program || "").includes(preferredProgram) ? 1 : 0;
      const bMatch = (b.program || "").includes(preferredProgram) ? 1 : 0;
      return bMatch - aMatch;
    });

const openSorted = sortPoolForCourse(openPool, course.normalizedCode, quarter);

    const orderedPool =[...fundedSorted,...openSorted];

    let currentDenseRank = 1; // Tracks the visual rank (1, 2, 2, 3...)

    orderedPool.forEach((applicant, index) => {
      // If this isn't the first applicant, check if they are tied with the person above them
      if (index > 0) {
        const prevApplicant = orderedPool[index - 1];
        if (!areApplicantsTied(applicant, prevApplicant, course.normalizedCode, quarter)) {
          // They are NOT tied. Increment the rank number.
          currentDenseRank++;
        }
      }
      
      const rank = currentDenseRank; // The visual Tie-Rank (e.g., 1, 2, 2, 3)
      const actualPosition = index + 1; // The literal count in line (1, 2, 3, 4)

      const isFundedHere = assignedFunded[quarter][applicant.email] === course.normalizedCode;
      const isFieldMatch = isFundedHere && (applicant.program || "").includes(preferredProgram);

      const displacedKey = `${(applicant.email || "").toString().trim().toLowerCase()}|${quarter}|${course.normalizedCode}`;
      const wasDisplaced = displacedApplicantKeys.has(displacedKey);

      let assignmentType = "Open Pool";
      if (isFundedHere) {
        const isDisplacementAssignment = displacements.some(
          d => d.fundedEmail === applicant.email &&
               d.quarter     === quarter &&
               d.course      === `${course.prefix} ${course.courseNum}`
        );
        if (isDisplacementAssignment) {
          assignmentType = isFieldMatch
            ? "Guaranteed – Displacement (Field Match)"
            : "Guaranteed – Displacement (Fallback)";
        } else {
          assignmentType = isFieldMatch
            ? "Guaranteed (Field Match)"
            : "Guaranteed (Fallback)";
        }
      } else if (wasDisplaced) {
        assignmentType = "Displaced (Funded Student Accommodation)";
      }

      const credStrengthLabel = getCredentialStrengthLabel(applicant, course.normalizedCode);

let d3Flag = "CV column not found in form";
      if (applicant.cvSubmitted !== null) {
        d3Flag = applicant.cvSubmitted 
          ? `=HYPERLINK("${applicant.cvUrl.split(',')[0].trim()}", "CV submitted")` 
          : "⚠️ No CV submitted";
      }

      let d4Flag = "Transcript column not found in form";
      if (applicant.transcriptSubmitted !== null) {
        d4Flag = applicant.transcriptSubmitted 
          ? `=HYPERLINK("${applicant.transcriptUrl.split(',')[0].trim()}", "Transcript submitted")` 
          : "⚠️ No transcript submitted";
      }

      const entry           = applicant.eligibilityMap[course.normalizedCode];
      const matchedCriteria = entry ? entry.reasons.join("\n\n") : "";


      let courseFamiliarity = "Experienced TA (New to this Course) — Review general eval mean";
      if (applicant.taCount === 0) {
        courseFamiliarity = "First-Time TA — No past evaluations";
      } else if (credStrengthLabel === "Prior TA History") {
        courseFamiliarity = "Prior TA for this course — MUST review course-specific evals";
      }

      results.push({
        Quarter:              `${course.quarter} ${course.year}`,
        Course:               `${course.prefix} ${course.courseNum}`,
        Title:                course.title,
        TAs_Needed:           course.tasNeeded,
        Rank:                 rank,
        Applicant_Name:       applicant.name,
        Email:                applicant.email,
        Program:              applicant.program,
        Guaranteed_Funding:   applicant.guaranteedFunding[quarter] ? "Yes" : "No",
        Appointment_Status:   actualPosition <= course.tasNeeded ? "Appoint" : "Waitlist",
        Assignment_Type:      assignmentType,
        Credential_Strength:  credStrengthLabel,
        C_Rank_Group:         applicant._cRankGroup || "",
        TA_Quarters_History:  applicant.taCount,
        Seniority:            applicant.seniorityText,
        Readiness_D1:         applicant.isReady ? "Yes" : "No",
        ACM_Score_D2:         applicant.acmScore !== null ? applicant.acmScore : "No evaluations on file",
        CV_Status_D3:         d3Flag,
        Transcript_Status_D4: d4Flag,
        Matched_Criteria:     matchedCriteria,
        Course_Familiarity:   courseFamiliarity
      });
    });
  });

  return { rankedResults: results, warnings, displacements };
}


// ==========================================
// OUTPUT WRITERS
// ==========================================

function writeResultsToSheet(db, results) {
  let sheet = db.getSheetByName(CONFIG.OUTPUT_SHEET_NAME);
  if (!sheet) {
    sheet = db.insertSheet(CONFIG.OUTPUT_SHEET_NAME);
  } else {
    sheet.clear();
  }

  if (results.length === 0) {
    sheet.getRange("A1").setValue("No eligible applicants found for the forecast classes.");
    return;
  }

  const headers = Object.keys(results[0]);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");

  const sanitizeCell_ = v => (typeof v === 'string' && /^[\s\t\r]*[=+\-@]/.test(v)) ? "'" + v : v;
  const data = results.map(row => headers.map(h => sanitizeCell_(row[h])));
  sheet.getRange(2, 1, data.length, headers.length).setValues(data);

  // Apply bolding to appointed applicants (matches Appointment_Status === "Appoint")
  const apptStatusIdx = headers.indexOf("Appointment_Status");

  if (apptStatusIdx !== -1 && data.length > 0) {
    const fontWeights = data.map(row => {
      const isAppointed = row[apptStatusIdx] === "Appoint";
      return new Array(headers.length).fill(isAppointed ? "bold" : "normal");
    });
    // Set font weights in bulk
    sheet.getRange(2, 1, data.length, headers.length).setFontWeights(fontWeights);
  }

  // Apply cell background highlights in a single batched setBackgrounds call
  const atCol = headers.indexOf("Assignment_Type");
  const apptCol = headers.indexOf("Appointment_Status");
  const csCol = headers.indexOf("Credential_Strength");
  const crCol = headers.indexOf("C_Rank_Group");
  const d3Col = headers.indexOf("CV_Status_D3");
  const d4Col = headers.indexOf("Transcript_Status_D4");

  const backgrounds = data.map(row => {
    const rowBg = new Array(headers.length).fill(null);

    if (atCol !== -1) {
      const val = row[atCol];
      if      (val === "Guaranteed (Field Match)")                    rowBg[atCol] = "#c6efce";
      else if (val === "Guaranteed (Fallback)")                       rowBg[atCol] = "#ffeb9c";
      else if (val === "Guaranteed – Displacement (Field Match)")     rowBg[atCol] = "#a8d08d";
      else if (val === "Guaranteed – Displacement (Fallback)")        rowBg[atCol] = "#f4b942";
      else if (val === "Displaced (Funded Student Accommodation)")    rowBg[atCol] = "#d9d2e9";
    }

    if (apptCol !== -1) {
      const val = row[apptCol];
      if      (val === "Appoint")  rowBg[apptCol] = "#c6efce";
      else if (val === "Waitlist") rowBg[apptCol] = "#f4cccc";
    }

    if (csCol !== -1) {
      const val = row[csCol];
      if      (val === "Satisfies" || val === "Prior TA History") rowBg[csCol] = "#c6efce";
      else if (val === "Relevant To")                             rowBg[csCol] = "#fff2cc";
    }

    if (crCol !== -1) {
      const val = row[crCol];
      if      (val === "A (≤5 quarters)") rowBg[crCol] = "#dae8fc";
      else if (val === "B (6+ quarters)") rowBg[crCol] = "#f8cecc";
    }

    if (d3Col !== -1 && (row[d3Col] || "").toString().startsWith("⚠️")) {
      rowBg[d3Col] = "#ffe6cc";
    }
    if (d4Col !== -1 && (row[d4Col] || "").toString().startsWith("⚠️")) {
      rowBg[d4Col] = "#ffe6cc";
    }

    return rowBg;
  });

  if (backgrounds.length > 0) {
    sheet.getRange(2, 1, backgrounds.length, headers.length).setBackgrounds(backgrounds);
  }

  sheet.autoResizeColumns(1, headers.length);
  sheet.setFrozenRows(1);
}

function writeSummarySheet(db, results, warnings, displacements, allApplicants, forecast) {
  const SUMMARY_SHEET_NAME = "Allocation_Summary";
  let sheet = db.getSheetByName(SUMMARY_SHEET_NAME);
  if (!sheet) {
    sheet = db.insertSheet(SUMMARY_SHEET_NAME);
  } else {
    sheet.clear();
    sheet.clearNotes(); // Wipes out "ghost" comments from previous runs
  }

  const activeForecast = (forecast || []).filter(c => c.tasNeeded > 0);
  let currentRow = 1;

  sheet.getRange(currentRow, 1).setValue("GUARANTEED FUNDING PLACEMENT OVERVIEW").setFontWeight("bold").setFontSize(12);
  currentRow++;

  const quarterOrder = { "AU": 1, "WI": 2, "SP": 3, "SU": 4 };
  const quarterSet   = new Set();
  activeForecast.forEach(c => {
    const q = `${(c.quarter || "").toString().trim()} ${(c.year || "").toString().trim()}`.trim();
    if (q) quarterSet.add(q);
  });
  results.forEach(r => { if (r && r.Quarter) quarterSet.add(r.Quarter.toString().trim()); });
  const quarterCols = Array.from(quarterSet).filter(Boolean).sort((a, b) => {
    const [qA, yA] = a.split(/\s+/);
    const [qB, yB] = b.split(/\s+/);
    const yearDiff = (parseInt(yA, 10) || 0) - (parseInt(yB, 10) || 0);
    if (yearDiff !== 0) return yearDiff;
    return (quarterOrder[qA] || 99) - (quarterOrder[qB] || 99);
  });

  // Build fundedStudentMap from allApplicants first so unplaced funded students with 0 eligible courses still appear
  const fundedStudentMap = new Map();
  (allApplicants || []).forEach(a => {
    if (!a || !a.isEligible) return;
    const gf = a.guaranteedFunding || {};
    if (!gf["AU"] && !gf["WI"] && !gf["SP"]) return;
    const emailLower = (a.email || "").toString().trim().toLowerCase();
    if (!emailLower || fundedStudentMap.has(emailLower)) return;
    fundedStudentMap.set(emailLower, {
      name:              (a.name    || "").toString(),
      program:           (a.program || "").toString(),
      emailDisplay:      (a.email   || "").toString(),
      guaranteedFunding: gf
    });
  });
  results.forEach(r => {
    if ((r.Guaranteed_Funding || "").toString().toLowerCase() !== "yes") return;
    const emailLower = (r.Email || "").toString().trim().toLowerCase();
    if (!emailLower || fundedStudentMap.has(emailLower)) return;
    fundedStudentMap.set(emailLower, {
      name:              (r.Applicant_Name || "").toString(),
      program:           (r.Program        || "").toString(),
      emailDisplay:      (r.Email          || "").toString(),
      guaranteedFunding: null
    });
  });

const placementMap = new Map();
  results.forEach(r => {
    const at = (r.Assignment_Type || "").toString();
    if (!at.startsWith("Guaranteed")) return;
    const rank      = Number(r.Rank)       || 0;
    const tasNeeded = Number(r.TAs_Needed) || 1;
    if (r.Appointment_Status !== "Appoint") return; // Safely handles ties
    const emailLower = (r.Email   || "").toString().trim().toLowerCase();
    const qLabel     = (r.Quarter || "").toString().trim();
    if (!emailLower || !qLabel) return;
    const key = `${emailLower}|${qLabel}`;
    if (!placementMap.has(key)) placementMap.set(key,[]);
    placementMap.get(key).push({
      course:             (r.Course            || "").toString(),
      rank,
      tasNeeded,
      assignmentType:     at,
      credentialStrength: (r.Credential_Strength || "").toString(),
      isDisplacement:     at.includes("Displacement")
    });
  });

  const unplacedSet = new Set();
  (warnings ||[]).forEach(w => {
    if (!w || w.type !== "UNPLACED_FUNDED_STUDENT") return;
    const emailLower = (w.email   || "").toString().trim().toLowerCase();
    const qShort     = (w.quarter || "").toString().trim();
    if (!emailLower || !qShort) return;
    quarterCols.forEach(qLabel => {
      if (qLabel.startsWith(qShort + " ")) unplacedSet.add(`${emailLower}|${qLabel}`);
    });
  });

  const fundedStudents = Array.from(fundedStudentMap.entries()).map(([emailLower, info]) => ({ emailLower,...info })).sort((a, b) => {
      const subA = CONFIG.SUBDISCIPLINE_ORDER[a.program] || 99;
      const subB = CONFIG.SUBDISCIPLINE_ORDER[b.program] || 99;
      if (subA !== subB) return subA - subB;
      return (a.name || "").localeCompare(b.name || "");
    });

  const overviewHeaders =["Student Name", "Program"].concat(quarterCols);
  const numOverviewCols = overviewHeaders.length;

  sheet.getRange(currentRow, 1, 1, numOverviewCols).setValues([overviewHeaders]).setFontWeight("bold").setBackground("#d9ead3");
  currentRow++;

  const COLOR_FIELD_MATCH        = "#c6efce";
  const COLOR_FALLBACK           = "#ffeb9c";
  const COLOR_RELEVANT           = "#fff2cc";
  const COLOR_DISPLACEMENT_FIELD = "#a8d08d"; 
  const COLOR_DISPLACEMENT_OTHER = "#f4b942"; 
  const COLOR_UNPLACED           = "#f4cccc";
  const COLOR_NO_OBLIGATION      = "#f3f3f3";
  const COLOR_NONE               = null;

  if (fundedStudents.length === 0 || quarterCols.length === 0) {
    sheet.getRange(currentRow, 1).setValue("No students with guaranteed funding were detected in the results.").setFontStyle("italic");
    currentRow++;
  } else {
    const values   =[];
    const bgColors =[];
    const notes    =[];
    let lastSubdiscipline = null;

    fundedStudents.forEach(s => {
      if (s.program !== lastSubdiscipline) {
        if (lastSubdiscipline !== null) {
          values.push(new Array(numOverviewCols).fill(""));
          bgColors.push(new Array(numOverviewCols).fill("#e8e8e8"));
          notes.push(new Array(numOverviewCols).fill(""));
        }
        lastSubdiscipline = s.program;
      }

      const rowVals  =[s.name, s.program];
      const rowBg    =[COLOR_NONE, COLOR_NONE];
      const rowNotes =["", ""];

      quarterCols.forEach(qLabel => {
        const key        = `${s.emailLower}|${qLabel}`;
        const placements = placementMap.get(key) || [];
        const isUnplaced = unplacedSet.has(key);
        const qShort     = qLabel.split(/\s+/)[0];

        const hasFundingThisQuarter = (s.guaranteedFunding && s.guaranteedFunding[qShort] === true) ||
          results.some(r =>
            (r.Email   || "").toString().trim().toLowerCase() === s.emailLower &&
            (r.Quarter || "").toString().trim()               === qLabel &&
            (r.Guaranteed_Funding || "").toString().toLowerCase() === "yes"
          );

        if (placements.length > 0) {
          const cellLines = placements.map(p => {
            const dispTag = p.isDisplacement ? "[D]" : "";
            return `${p.course}${dispTag} (Rank ${p.rank} of ${p.tasNeeded})`;
          });
          rowVals.push(cellLines.join("\n"));

          const anyDisplacement = placements.some(p => p.isDisplacement);
          const allFieldMatch   = placements.every(p =>
            p.assignmentType.includes("Field Match")
          );
          const anyRelevant     = placements.some(p => p.credentialStrength === "Relevant To");
          const allRelevant     = placements.every(p => p.credentialStrength === "Relevant To");

          if (anyDisplacement && allFieldMatch && !anyRelevant) {
            rowBg.push(COLOR_DISPLACEMENT_FIELD);
          } else if (anyDisplacement) {
            rowBg.push(COLOR_DISPLACEMENT_OTHER);
          } else if (allRelevant) {
            rowBg.push(COLOR_RELEVANT);
          } else if (allFieldMatch && !anyRelevant) {
            rowBg.push(COLOR_FIELD_MATCH);
          } else {
            rowBg.push(COLOR_FALLBACK);
          }

          const noteLines = placements.map(p => {
            const dispNote = p.isDisplacement ? "[Displacement — ASE I.A/I.B]" : "";
            return `${p.course}: Rank ${p.rank} of ${p.tasNeeded} — ${p.assignmentType}${dispNote} — Credential: ${p.credentialStrength}`;
          });
          rowNotes.push(noteLines.join("\n"));

        } else if (isUnplaced) {
          rowVals.push("UNPLACED ⚠️");
          rowBg.push(COLOR_UNPLACED);
          rowNotes.push(
            "Student has guaranteed funding for this quarter but could not be assigned " +
            "to any course even after attempting displacement. Manual review required " +
            "(ASE Part I, Section I.A)."
          );
        } else if (hasFundingThisQuarter) {
          rowVals.push("—");
          rowBg.push(COLOR_NO_OBLIGATION);
          rowNotes.push(
            "Student has guaranteed funding this quarter but is currently ranked " +
            "outside the TAs_Needed range for all courses. May resolve if other " +
            "applicants decline."
          );
        } else {
          rowVals.push("");
          rowBg.push(COLOR_NO_OBLIGATION);
          rowNotes.push("");
        }
      });

      values.push(rowVals);
      bgColors.push(rowBg);
      notes.push(rowNotes);
    });

    const dataRange = sheet.getRange(currentRow, 1, values.length, numOverviewCols);
    dataRange.setValues(values);
    dataRange.setBackgrounds(bgColors);
    if (notes.some(row => row.some(n => n && n.trim() !== ""))) {
      dataRange.setNotes(notes);
    }
    sheet.getRange(currentRow, 1, values.length, 1).setFontWeight("bold");
    dataRange.setWrap(true);
    currentRow += values.length;
  }

  currentRow++;
  sheet.getRange(currentRow, 1).setValue("Legend:").setFontWeight("bold");
  const legendItems = [[COLOR_FIELD_MATCH,        "Guaranteed (Field Match) — subdiscipline and credentials match"],[COLOR_FALLBACK,           "Guaranteed (Fallback) — placed outside preferred subdiscipline or mixed credentials"],[COLOR_RELEVANT,           "Guaranteed — credential is 'Relevant To' only"],[COLOR_DISPLACEMENT_FIELD, "Guaranteed – Displacement, Field Match[D] — placed via open-pool displacement; subdiscipline matches (ASE I.A/I.B)"],[COLOR_DISPLACEMENT_OTHER, "Guaranteed – Displacement, Fallback [D] — placed via open-pool displacement; subdiscipline does not match (ASE I.A/I.B)"],[COLOR_UNPLACED,           "UNPLACED ⚠️ — could not be placed even after displacement; manual review required"],["#e8e8e8",                "Subdiscipline group divider"],[COLOR_NO_OBLIGATION,      "No funding obligation for this quarter (or ranked outside TAs_Needed range)"]
  ];
  legendItems.forEach((item, i) => {
    const legendRow = currentRow + 1 + i;
    sheet.getRange(legendRow, 1).setBackground(item[0]).setValue("  ");
    sheet.getRange(legendRow, 2).setValue(item[1]);
  });
  currentRow += 1 + legendItems.length + 2;

  sheet.getRange(currentRow, 1).setValue("GUARANTEED FUNDING ASSIGNMENTS").setFontWeight("bold").setFontSize(12);
  currentRow++;

  const summaryHeaders =[
    "Quarter", "Student Name", "Email", "Program",
    "Assigned Course", "Rank", "TAs Needed", "Assignment Type", "Credential Strength"
  ];
  sheet.getRange(currentRow, 1, 1, summaryHeaders.length).setValues([summaryHeaders]).setFontWeight("bold").setBackground("#d9d9d9");
  currentRow++;

  const guaranteedRows = results.filter(r =>
    (r.Assignment_Type || "").toString().startsWith("Guaranteed") &&
    r.Appointment_Status === "Appoint"
  );

  const seenAssignments = new Set();
  const summaryData     =[];
  guaranteedRows.forEach(r => {
    const key = `${r.Quarter}|${r.Email}|${r.Course}`;
    if (!seenAssignments.has(key)) {
      seenAssignments.add(key);
      summaryData.push([
        r.Quarter, r.Applicant_Name, r.Email, r.Program,
        r.Course, r.Rank, r.TAs_Needed, r.Assignment_Type, r.Credential_Strength
      ]);
    }
  });

  if (summaryData.length > 0) {
    sheet.getRange(currentRow, 1, summaryData.length, summaryHeaders.length).setValues(summaryData);
    summaryData.forEach((row, i) => {
      const rowRange = sheet.getRange(currentRow + i, 1, 1, summaryHeaders.length);
      const at       = (row[7] || "").toString();
      const cred     = (row[8] || "").toString();
      if      (at.includes("Displacement") && at.includes("Field Match")) rowRange.setBackground(COLOR_DISPLACEMENT_FIELD);
      else if (at.includes("Displacement"))                                rowRange.setBackground(COLOR_DISPLACEMENT_OTHER);
      else if (cred === "Relevant To")                                     rowRange.setBackground(COLOR_RELEVANT);
      else if (at.includes("Field Match"))                                 rowRange.setBackground(COLOR_FIELD_MATCH);
      else                                                                  rowRange.setBackground(COLOR_FALLBACK);
    });
    currentRow += summaryData.length;
  } else {
    sheet.getRange(currentRow, 1).setValue("No guaranteed funding assignments made.").setFontStyle("italic");
    currentRow++;
  }

  currentRow += 2;

  sheet.getRange(currentRow, 1).setValue("DISPLACEMENT LOG").setFontWeight("bold").setFontSize(12).setFontColor("#741b47");
  currentRow++;

  sheet.getRange(currentRow, 1).setValue(
      "The following open-pool applicants were displaced from a TA slot to accommodate " +
      "a student with guaranteed funding, per ASE Part I, Sections I.A and I.B. " +
      "Displaced applicants should be notified and considered for any remaining open slots."
    ).setFontStyle("italic").setWrap(true);
  sheet.setRowHeight(currentRow, 50);
  currentRow++;

  const dispHeaders =[
    "Quarter", "Course",
    "Funded Student (Placed)", "Funded Student Email", "Funded Program",
    "Displaced Applicant", "Displaced Email", "Displaced Program",
    "Field Match?", "Credential Strength", "Policy Basis"
  ];
  sheet.getRange(currentRow, 1, 1, dispHeaders.length).setValues([dispHeaders]).setFontWeight("bold").setBackground("#ead1dc");
  currentRow++;

  if (displacements.length > 0) {
    const dispData = displacements.map(d =>[
      d.quarter, d.course,
      d.fundedStudent, d.fundedEmail, d.fundedProgram,
      d.displacedStudent, d.displacedEmail, d.displacedProgram,
      d.isFieldMatch ? "Yes" : "No",
      d.credStrength,
      d.policyBasis
    ]);
    sheet.getRange(currentRow, 1, dispData.length, dispHeaders.length).setValues(dispData);
    dispData.forEach((row, i) => {
      const bg = row[8] === "Yes" ? COLOR_DISPLACEMENT_FIELD : COLOR_DISPLACEMENT_OTHER;
      sheet.getRange(currentRow + i, 1, 1, dispHeaders.length).setBackground(bg);
    });
    currentRow += dispData.length;
  } else {
    sheet.getRange(currentRow, 1).setValue("No displacements were necessary. All funded students were placed in Pass 1.").setFontStyle("italic");
    currentRow++;
  }

  currentRow += 2;

  sheet.getRange(currentRow, 1).setValue("📋 MANUAL REVIEW REQUIRED — D.3 (CV) & D.4 (TRANSCRIPTS)").setFontWeight("bold").setFontSize(12).setFontColor("#7030a0");
  currentRow++;

  sheet.getRange(currentRow, 1).setValue(
      "The following applicants are missing a CV and/or transcript submission. " +
      "Per ASE Section D.3–D.4, these must be reviewed manually before finalizing " +
      "rankings among tied applicants."
    ).setFontStyle("italic").setWrap(true);
  sheet.setRowHeight(currentRow, 40);
  currentRow++;

  const d34Headers =[
    "Quarter", "Course", "Rank", "TAs Needed", "Student Name",
    "Email", "CV Status (D.3)", "Transcript Status (D.4)", "ACM Score (D.2)"
  ];
  sheet.getRange(currentRow, 1, 1, d34Headers.length).setValues([d34Headers]).setFontWeight("bold").setBackground("#e2d0f0");
  currentRow++;

  const d34Rows = results.filter(r =>
    ((r.CV_Status_D3         || "").toString().startsWith("⚠️")) ||
    ((r.Transcript_Status_D4 || "").toString().startsWith("⚠️"))
  );

  const d34Seen = new Set();
  const d34Data =[];
  d34Rows.forEach(r => {
    const key = `${r.Quarter}|${r.Email}|${r.Course}`;
    if (!d34Seen.has(key)) {
      d34Seen.add(key);
      d34Data.push([
        r.Quarter, r.Course, r.Rank, r.TAs_Needed, r.Applicant_Name,
        r.Email, r.CV_Status_D3, r.Transcript_Status_D4, r.ACM_Score_D2
      ]);
    }
  });

  if (d34Data.length > 0) {
    sheet.getRange(currentRow, 1, d34Data.length, d34Headers.length).setValues(d34Data);
    d34Data.forEach((row, i) => {
      if ((row[6] || "").toString().startsWith("⚠️"))
        sheet.getRange(currentRow + i, 7).setBackground("#ffe6cc");
      if ((row[7] || "").toString().startsWith("⚠️"))
        sheet.getRange(currentRow + i, 8).setBackground("#ffe6cc");
    });
    currentRow += d34Data.length;
  } else {
    sheet.getRange(currentRow, 1).setValue(
        "No missing CV or transcript submissions detected " +
        "(or these columns were not found in the form)."
      ).setFontStyle("italic");
    currentRow++;
  }

  // ── APPLICANT POOL STATISTICS ────────────────────────────────────────────

  currentRow += 2;
  sheet.getRange(currentRow, 1).setValue("APPLICANT POOL STATISTICS")
    .setFontWeight("bold")
    .setFontSize(12);
  currentRow++;

  // ── SECTION 1: Applicant Pool Overview ──────────────────────────────────

  sheet.getRange(currentRow, 1).setValue("Section 1: Applicant Pool Overview")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const chart1StartRow = currentRow; // Track start of chart data

  const poolHeaders1 = ["Program", "Total Applicants", "Eligible", "Ineligible"];
  sheet.getRange(currentRow, 1, 1, poolHeaders1.length)
    .setValues([poolHeaders1])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  // Build unique applicant list from the full pre-filter pool
  const uniqueApplicants = new Map();
  results.forEach(r => {
    const email = (r.Email || "").toString().trim().toLowerCase();
    if (!email || uniqueApplicants.has(email)) return;
    uniqueApplicants.set(email, r);
  });
  // Also register applicants absent from results (ineligible OR eligible with 0 matching courses)
  (allApplicants || []).forEach(a => {
    const email = (a.email || "").toString().trim().toLowerCase();
    if (!email || uniqueApplicants.has(email)) return;
    uniqueApplicants.set(email, {
      Email:               a.email,
      Program:             a.program,
      Seniority:           a.seniorityText || "",
      TA_Quarters_History: a.taCount != null ? a.taCount : 0,
      _ineligible:         !a.isEligible
    });
  });
  const uniqueList = Array.from(uniqueApplicants.values());

  const programs =[...new Set(uniqueList.map(r =>
    (r.Program || "").toString().trim()
  ))].filter(Boolean).sort();

  programs.forEach(prog => {
    const progApplicants = uniqueList.filter(r =>
      (r.Program || "").toString().trim() === prog
    );
    const total      = progApplicants.length;
    const ineligible = progApplicants.filter(r => r._ineligible === true).length;
    const eligible   = total - ineligible;
    sheet.getRange(currentRow, 1, 1, poolHeaders1.length)
      .setValues([[prog, total, eligible, ineligible]]);
    currentRow++;
  });

  const chart1EndRow = currentRow - 1;

  // Totals row
  const totalApplicants = uniqueList.length;
  const totalIneligible = uniqueList.filter(r => r._ineligible === true).length;
  const totalEligibleCount = totalApplicants - totalIneligible;
   sheet.getRange(currentRow, 1, 1, poolHeaders1.length)
  .setValues([["Total", totalApplicants, totalEligibleCount, totalIneligible]])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  currentRow++;

  // ── SECTION 2: Seniority Distribution ───────────────────────────────────

  sheet.getRange(currentRow, 1).setValue("Section 2: Seniority Distribution")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const seniorityHeaders =["Seniority", ...programs, "Total"];
  sheet.getRange(currentRow, 1, 1, seniorityHeaders.length)
    .setValues([seniorityHeaders])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  const seniorityLevels =[
    { label: "PhD Candidate",       match: "PhD Candidate" },
    { label: "Obtained UW MA",      match: "Obtained UW MA" },
    { label: "Pre-comprehensive",   match: "" }  // catch-all
  ];

  seniorityLevels.forEach(level => {
    const rowVals =[level.label];
    let rowTotal  = 0;
    programs.forEach(prog => {
      const count = uniqueList.filter(r => {
        const sen  = (r.Seniority || "").toString();
        const progMatch = (r.Program || "").toString().trim() === prog;
        if (level.match === "") {
          // Pre-comprehensive: does not include PhD Candidate or Obtained UW MA
          return progMatch &&
            !sen.includes("PhD Candidate") &&
            !sen.includes("Obtained UW MA");
        }
        return progMatch && sen.includes(level.match);
      }).length;
      rowVals.push(count);
      rowTotal += count;
    });
    rowVals.push(rowTotal);
    sheet.getRange(currentRow, 1, 1, seniorityHeaders.length).setValues([rowVals]);
    currentRow++;
  });

  // Totals row
  const senTotalsRow = ["Total"];
  let senGrandTotal = 0;
  programs.forEach(prog => {
    const count = uniqueList.filter(r =>
      (r.Program || "").toString().trim() === prog
    ).length;
    senTotalsRow.push(count);
    senGrandTotal += count;
  });
  senTotalsRow.push(senGrandTotal);
  sheet.getRange(currentRow, 1, 1, seniorityHeaders.length)
    .setValues([senTotalsRow])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  currentRow++;

  // ── SECTION 3: TA History Distribution ──────────────────────────────────

  sheet.getRange(currentRow, 1).setValue("Section 3: TA History Distribution")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const taHistHeaders = ["Prior TA Quarters", "# Applicants", "% of Pool"];
  sheet.getRange(currentRow, 1, 1, taHistHeaders.length)
    .setValues([taHistHeaders])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  const taBuckets = [
    { label: "0",   match: r => Number(r.TA_Quarters_History) === 0 },
    { label: "1",   match: r => Number(r.TA_Quarters_History) === 1 },
    { label: "2",   match: r => Number(r.TA_Quarters_History) === 2 },
    { label: "3",   match: r => Number(r.TA_Quarters_History) === 3 },
    { label: "4",   match: r => Number(r.TA_Quarters_History) === 4 },
    { label: "5",   match: r => Number(r.TA_Quarters_History) === 5 },
    { label: "6+",  match: r => Number(r.TA_Quarters_History) >= 6 }
  ];

  const taTotal = uniqueList.length;
  taBuckets.forEach(bucket => {
    const count   = uniqueList.filter(bucket.match).length;
    const pct     = taTotal > 0 ? ((count / taTotal) * 100).toFixed(1) + "%" : "0%";
    sheet.getRange(currentRow, 1, 1, taHistHeaders.length)
      .setValues([[bucket.label, count, pct]]);
    currentRow++;
  });

  // Totals row
  sheet.getRange(currentRow, 1, 1, taHistHeaders.length)
    .setValues([["Total", taTotal, "100%"]])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  currentRow++;

  // ── SECTION 4: Course Fill Rate ──────────────────────────────────────────

  sheet.getRange(currentRow, 1).setValue("Section 4: Course Fill Rate")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const fillHeaders = ["Course", "Quarter", "Slots Needed", "Eligible Applicants", "Appoint", "Waitlist"];
  const chart2StartRow = currentRow;
  sheet.getRange(currentRow, 1, 1, fillHeaders.length)
    .setValues([fillHeaders])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  // Build a map of unique courses seeded from ALL active forecast courses (including 0-applicant courses)
  const courseMap = new Map();
  activeForecast.forEach(c => {
    const courseLabel  = `${c.prefix} ${c.courseNum}`.trim();
    const quarterLabel = `${c.quarter} ${c.year}`.trim();
    const key = `${courseLabel}|${quarterLabel}`;
    if (!courseMap.has(key)) {
      courseMap.set(key, {
        course:    courseLabel,
        quarter:   quarterLabel,
        tasNeeded: Number(c.tasNeeded) || 0,
        rows: []
      });
    }
  });
  results.forEach(r => {
    const key = `${r.Course}|${r.Quarter}`;
    if (!courseMap.has(key)) {
      courseMap.set(key, {
        course:    r.Course,
        quarter:   r.Quarter,
        tasNeeded: Number(r.TAs_Needed) || 0,
        rows: []
      });
    }
    courseMap.get(key).rows.push(r);
  });

  // Sort courses by quarter then course code
  const quarterOrder2 = { "AU": 1, "WI": 2, "SP": 3 };
  const sortedCourses = Array.from(courseMap.values()).sort((a, b) => {
    const [qA, yA] = a.quarter.split(/\s+/);
    const [qB, yB] = b.quarter.split(/\s+/);
    const yearDiff  = (parseInt(yA) || 0) - (parseInt(yB) || 0);
    if (yearDiff !== 0) return yearDiff;
    const qDiff = (quarterOrder2[qA] || 99) - (quarterOrder2[qB] || 99);
    if (qDiff !== 0) return qDiff;
    return a.course.localeCompare(b.course);
  });

  let totalSlots     = 0;
  let totalEligible  = 0;
  let totalAppoint   = 0;
  let totalWaitlist  = 0;

  sortedCourses.forEach(c => {
    const eligible  = c.rows.length;
    const appoint   = c.rows.filter(r => (r.Appointment_Status || "") === "Appoint").length;
    const waitlist  = c.rows.filter(r => (r.Appointment_Status || "") === "Waitlist").length;

    totalSlots    += c.tasNeeded;
    totalEligible += eligible;
    totalAppoint  += appoint;
    totalWaitlist += waitlist;

    const rowData = [[c.course, c.quarter, c.tasNeeded, eligible, appoint, waitlist]];
    const range   = sheet.getRange(currentRow, 1, 1, fillHeaders.length);
    range.setValues(rowData);

    // Flag courses where eligible applicants < slots needed
    if (eligible < c.tasNeeded) {
      range.setBackground("#f4cccc");
    } else if (eligible === c.tasNeeded) {
      range.setBackground("#ffeb9c");
    }

    currentRow++;
  });

    const chart2EndRow = currentRow - 1;

  // Totals row
  sheet.getRange(currentRow, 1, 1, fillHeaders.length)
    .setValues([["Total", "", totalSlots, totalEligible, totalAppoint, totalWaitlist]])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  // Legend for Section 4
  currentRow++;
  sheet.getRange(currentRow, 1).setValue("Section 4 color key:").setFontWeight("bold");
  currentRow++;
  sheet.getRange(currentRow, 1).setBackground("#f4cccc").setValue("  ");
  sheet.getRange(currentRow, 2).setValue("Eligible applicants < slots needed — understaffed risk");
  currentRow++;
  sheet.getRange(currentRow, 1).setBackground("#ffeb9c").setValue("  ");
  sheet.getRange(currentRow, 2).setValue("Eligible applicants = slots needed — no waitlist buffer");
  currentRow++;

// ── SECTION 5: Funding Allocation & Course Level Breakdown ───────────────

  currentRow++;
  sheet.getRange(currentRow, 1).setValue("Section 5: Funding Allocation Overview & Course Level Breakdown")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const fundingHeaders =["Course Level", "Guaranteed Funding", "Non-Guaranteed Funding", "Total Appointed"];
  sheet.getRange(currentRow, 1, 1, fundingHeaders.length)
    .setValues([fundingHeaders])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  const fundingStats = { "Overall Total": { guaranteed: 0, nonGuaranteed: 0, total: 0 } };
  const appointedTAs = results.filter(r => (r.Appointment_Status || "") === "Appoint");
  
  appointedTAs.forEach(r => {
    const match = (r.Course || "").match(/\s*(\d)\d{2}/);
    const level = match ? match[1] + "00-level" : "Other";
    const isGuaranteed = (r.Guaranteed_Funding || "").toString() === "Yes";

    if (!fundingStats[level]) fundingStats[level] = { guaranteed: 0, nonGuaranteed: 0, total: 0 };

    if (isGuaranteed) {
      fundingStats[level].guaranteed++;
      fundingStats["Overall Total"].guaranteed++;
    } else {
      fundingStats[level].nonGuaranteed++;
      fundingStats["Overall Total"].nonGuaranteed++;
    }
    fundingStats[level].total++;
    fundingStats["Overall Total"].total++;
  });

  const fundingRows =[];
  // Output Overall Total first
  fundingRows.push(["Overall Total", fundingStats["Overall Total"].guaranteed, fundingStats["Overall Total"].nonGuaranteed, fundingStats["Overall Total"].total]);
  
  // Output Course Levels
  Object.keys(fundingStats).filter(k => k !== "Overall Total").sort().forEach(level => {
    const stats = fundingStats[level];
    fundingRows.push([level, stats.guaranteed, stats.nonGuaranteed, stats.total]);
  });

  if (fundingRows.length > 0) {
    sheet.getRange(currentRow, 1, fundingRows.length, fundingHeaders.length).setValues(fundingRows);
    // Bold the Overall Total row
    sheet.getRange(currentRow, 1, 1, fundingHeaders.length).setFontWeight("bold");
    currentRow += fundingRows.length;
  } else {
    sheet.getRange(currentRow, 1).setValue("No appointed TAs found.");
    currentRow++;
  }
  
  // ── SECTION 6: First-Time TAs (Mentorship Cross-Tab) ───────────────────────────

  currentRow += 2;
  sheet.getRange(currentRow, 1).setValue("Section 6: First-Time TAs (Mentorship Cross-Tab)")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const firstTimeTAs = appointedTAs.filter(r => Number(r.TA_Quarters_History) === 0);
  
  // Unique first-time TAs count keyed by normalized email (not Applicant_Name)
  const ftKeyOf = r => (r.Email || "").toString().trim().toLowerCase() || (r.Applicant_Name || "").toString().trim().toLowerCase();
  const uniqueFtTAs = new Set(firstTimeTAs.map(ftKeyOf).filter(Boolean)).size;
  sheet.getRange(currentRow, 1).setValue(`Unique First-Time Appointed TAs: ${uniqueFtTAs}`).setFontStyle("italic");
  currentRow++;

  if (firstTimeTAs.length > 0) {
    // 1. Identify unique quarters to create dynamic columns
    const ftQuarters = [...new Set(firstTimeTAs.map(r => r.Quarter))].filter(Boolean).sort((a, b) => {
      const qOrder = { "AU": 1, "WI": 2, "SP": 3, "SU": 4 };
      const [qA, yA] = a.split(/\s+/);
      const [qB, yB] = b.split(/\s+/);
      const yearDiff = (parseInt(yA, 10) || 0) - (parseInt(yB, 10) || 0);
      if (yearDiff !== 0) return yearDiff;
      return (qOrder[qA] || 99) - (qOrder[qB] || 99);
    });

    const ftHeaders = ["Student Name", ...ftQuarters];
    sheet.getRange(currentRow, 1, 1, ftHeaders.length).setValues([ftHeaders]).setFontWeight("bold").setBackground("#f3f3f3");
    currentRow++;

    // 2. Group classes by normalized email -> Quarter
    const ftStudents = {};
    firstTimeTAs.forEach(r => {
      const emailKey = ftKeyOf(r);
      if (!emailKey) return;
      if (!ftStudents[emailKey]) {
        ftStudents[emailKey] = { name: r.Applicant_Name, email: r.Email, program: r.Program, classes: {} };
      }
      if (!ftStudents[emailKey].classes[r.Quarter]) {
        ftStudents[emailKey].classes[r.Quarter] = [];
      }
      ftStudents[emailKey].classes[r.Quarter].push(r.Course);
    });

    const ftRows = [];
    const ftNotes = []; // Used to apply comments/notes to cells

    // 3. Flatten the dictionary into row arrays sorted by name, then email
    Object.values(ftStudents).sort((a, b) =>
      (a.name || "").localeCompare(b.name || "") || (a.email || "").localeCompare(b.email || "")
    ).forEach(student => {
      const rowVals = [student.name];
      const rowNotes = [`Program: ${student.program}\nEmail: ${student.email}`];

      ftQuarters.forEach(q => {
        if (student.classes[q]) {
          rowVals.push(student.classes[q].join(", "));
        } else {
          rowVals.push(""); // Leave cell blank if they aren't teaching this quarter
        }
        rowNotes.push(""); // Keep notes blank for the class cells
      });

      ftRows.push(rowVals);
      ftNotes.push(rowNotes);
    });

    // 4. Write values and apply notes
    const dataRange = sheet.getRange(currentRow, 1, ftRows.length, ftHeaders.length);
    dataRange.setValues(ftRows);
    dataRange.setNotes(ftNotes);
    
    currentRow += ftRows.length;
  }
  
  // ── SECTION 7: Waitlist Depth Analysis ───────────────────────────────

  currentRow += 2;
  sheet.getRange(currentRow, 1).setValue("Section 7: Waitlist Depth Analysis")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const wlHeaders =["Course", "Quarter", "Total Waitlisted", "Prior TA History", "Satisfies", "Relevant To", "None/Unlisted"];
  sheet.getRange(currentRow, 1, 1, wlHeaders.length).setValues([wlHeaders]).setFontWeight("bold").setBackground("#f3f3f3");
  currentRow++;

  const wlMap = {};
  const waitlisted = results.filter(r => (r.Appointment_Status || "") === "Waitlist");
  waitlisted.forEach(r => {
    const key = `${r.Course}|${r.Quarter}`;
    if (!wlMap[key]) wlMap[key] = { course: r.Course, quarter: r.Quarter, total: 0, prior: 0, satisfies: 0, relevant: 0, none: 0 };
    wlMap[key].total++;
    const cred = (r.Credential_Strength || "").toString();
    if (cred === "Prior TA History") wlMap[key].prior++;
    else if (cred === "Satisfies") wlMap[key].satisfies++;
    else if (cred === "Relevant To") wlMap[key].relevant++;
    else wlMap[key].none++;
  });

  const wlRows = Object.values(wlMap).sort((a, b) => {
    // Sort chronologically (year, then AU -> WI -> SP -> SU), then by course code
    const [qA, yA] = (a.quarter || "").split(/\s+/);
    const [qB, yB] = (b.quarter || "").split(/\s+/);
    const yearDiff = (parseInt(yA, 10) || 0) - (parseInt(yB, 10) || 0);
    if (yearDiff !== 0) return yearDiff;
    const qDiff = (quarterOrder[qA] || 99) - (quarterOrder[qB] || 99);
    if (qDiff !== 0) return qDiff;
    return (a.course || "").localeCompare(b.course || "");
  }).map(w => [w.course, w.quarter, w.total, w.prior, w.satisfies, w.relevant, w.none]);

  if (wlRows.length > 0) {
    sheet.getRange(currentRow, 1, wlRows.length, wlHeaders.length).setValues(wlRows);
    currentRow += wlRows.length;
  } else {
    sheet.getRange(currentRow, 1).setValue("No applicants are currently waitlisted.");
    currentRow++;
  }

  // ── SECTION 8: Credential Strength Distribution (Appointed) ──────────

  currentRow += 2;
  sheet.getRange(currentRow, 1).setValue("Section 8: Credential Strength Distribution (Appointed TAs)")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const credHeadersAppt =["Credential Strength", "Count", "% of Appointed"];
  sheet.getRange(currentRow, 1, 1, credHeadersAppt.length).setValues([credHeadersAppt]).setFontWeight("bold").setBackground("#f3f3f3");
  currentRow++;

  const credStatsAppt = {};
  appointedTAs.forEach(r => {
    const cred = (r.Credential_Strength || "None/Unlisted").toString();
    credStatsAppt[cred] = (credStatsAppt[cred] || 0) + 1;
  });

  const apptTotal = appointedTAs.length;
  const credRowsAppt = Object.entries(credStatsAppt).sort((a, b) => b[1] - a[1]).map(([cred, count]) => {
    const pct = apptTotal > 0 ? ((count / apptTotal) * 100).toFixed(1) + "%" : "0%";
    return [cred, count, pct];
  });

  if (credRowsAppt.length > 0) {
    sheet.getRange(currentRow, 1, credRowsAppt.length, credHeadersAppt.length).setValues(credRowsAppt);
    currentRow += credRowsAppt.length;
  }

  // ── SECTION 9: Seniority Placement Summary (Appointed) ───────────────

  currentRow += 2;
  sheet.getRange(currentRow, 1).setValue("Section 9: Seniority Placement Summary (Appointed TAs)")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  const senHeadersAppt =["Seniority Level", "Count", "% of Appointed"];
  sheet.getRange(currentRow, 1, 1, senHeadersAppt.length).setValues([senHeadersAppt]).setFontWeight("bold").setBackground("#f3f3f3");
  currentRow++;

  const senStatsAppt = { "PhD Candidate": 0, "Obtained UW MA": 0, "Pre-comprehensive": 0 };
  appointedTAs.forEach(r => {
    const sen = (r.Seniority || "").toString();
    if (sen.includes("PhD Candidate")) senStatsAppt["PhD Candidate"]++;
    else if (sen.includes("Obtained UW MA")) senStatsAppt["Obtained UW MA"]++;
    else senStatsAppt["Pre-comprehensive"]++;
  });

  const senRowsAppt = Object.entries(senStatsAppt).map(([level, count]) => {
    const pct = apptTotal > 0 ? ((count / apptTotal) * 100).toFixed(1) + "%" : "0%";
    return [level, count, pct];
  });

  if (senRowsAppt.length > 0) {
    sheet.getRange(currentRow, 1, senRowsAppt.length, senHeadersAppt.length).setValues(senRowsAppt);
    currentRow += senRowsAppt.length;
  }

  // Final layout adjustments
  const maxCols = Math.max(11, numOverviewCols, summaryHeaders.length, dispHeaders.length, d34Headers.length);
  
// ── SECTION 10: TA Requests by Prefix and Quarter ────────────────────
  currentRow += 2;
  sheet.getRange(currentRow, 1).setValue("Section 10: TA Requests by Prefix and Quarter")
    .setFontWeight("bold")
    .setBackground("#d9d9d9");
  currentRow++;

  // Collect all unique prefixes and quarters from ALL active forecast courses (including 0-applicant courses)
  const prefixSet    = new Set();
  const quarterSet10 = new Set();
  activeForecast.forEach(c => {
    const prefix = extractPrefix(c.normalizedCode);
    const quarterLabel = `${c.quarter} ${c.year}`.trim();
    if (prefix) prefixSet.add(prefix);
    if (quarterLabel) quarterSet10.add(quarterLabel);
  });
  results.forEach(r => {
    const prefix = extractPrefix((r.Course || "").replace(/\s+/g, "").toUpperCase());
    if (prefix) prefixSet.add(prefix);
    if (r.Quarter) quarterSet10.add(r.Quarter.toString().trim());
  });

  const prefixes10   = [...prefixSet].sort();
  const quarters10   = [...quarterSet10].sort((a, b) => {
    const qOrd = { "AU": 1, "WI": 2, "SP": 3, "SU": 4 };
    const [qA, yA] = a.split(/\s+/);
    const [qB, yB] = b.split(/\s+/);
    const yDiff = (parseInt(yA, 10) || 0) - (parseInt(yB, 10) || 0);
    if (yDiff !== 0) return yDiff;
    return (qOrd[qA] || 99) - (qOrd[qB] || 99);
  });

  const sec10Headers = ["Prefix", ...quarters10, "Total"];
  sheet.getRange(currentRow, 1, 1, sec10Headers.length)
    .setValues([sec10Headers])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  // Build a map: prefix -> quarter -> slots needed (de-duped by course, seeded from activeForecast)
  const seenCourses10 = new Set();
  const requestMap = {};
  prefixes10.forEach(p => { requestMap[p] = {}; quarters10.forEach(q => { requestMap[p][q] = 0; }); });

  activeForecast.forEach(c => {
    const courseLabel  = `${c.prefix} ${c.courseNum}`.trim();
    const quarterLabel = `${c.quarter} ${c.year}`.trim();
    const key = `${courseLabel}|${quarterLabel}`;
    if (seenCourses10.has(key)) return;
    seenCourses10.add(key);
    const prefix = extractPrefix(c.normalizedCode);
    if (prefix && requestMap[prefix] && quarterLabel in requestMap[prefix]) {
      requestMap[prefix][quarterLabel] += Number(c.tasNeeded) || 0;
    }
  });

  results.forEach(r => {
    const key = `${r.Course}|${r.Quarter}`;
    if (seenCourses10.has(key)) return;
    seenCourses10.add(key);
    const prefix = extractPrefix((r.Course || "").replace(/\s+/g, "").toUpperCase());
    const quarter = (r.Quarter || "").toString().trim();
    if (prefix && requestMap[prefix] && quarter in requestMap[prefix]) {
      requestMap[prefix][quarter] += Number(r.TAs_Needed) || 0;
    }
  });

  const colTotals = {};
  quarters10.forEach(q => { colTotals[q] = 0; });

  prefixes10.forEach(prefix => {
    const rowVals = [prefix];
    let rowTotal  = 0;
    quarters10.forEach(q => {
      const val = requestMap[prefix][q];
      rowVals.push(val);
      rowTotal       += val;
      colTotals[q]   += val;
    });
    rowVals.push(rowTotal);
    sheet.getRange(currentRow, 1, 1, sec10Headers.length).setValues([rowVals]);
    currentRow++;
  });

  // Totals row
  const totalsRow10 = ["Total"];
  let grandTotal10  = 0;
  quarters10.forEach(q => {
    totalsRow10.push(colTotals[q]);
    grandTotal10 += colTotals[q];
  });
  totalsRow10.push(grandTotal10);
  sheet.getRange(currentRow, 1, 1, sec10Headers.length)
    .setValues([totalsRow10])
    .setFontWeight("bold")
    .setBackground("#f3f3f3");
  currentRow++;

  sheet.autoResizeColumns(1, maxCols);
  sheet.setFrozenRows(2);
}

