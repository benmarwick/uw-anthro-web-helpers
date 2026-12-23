/**
 * Main function to run all schedule checks.
 * Triggered via the custom menu in Google Sheets.
 */
function runScheduleChecks() {
  requireDirectRun_();
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // The forAdmin tabs: one per prefix on the Settings tab.
  const sheetNames = settings_().prefixes.map(function(p) { return adminTabName_(p.prefix); });
  
  const sections = [];
  // Dismissed: the planner's dismissal of a think-about-it row, if one applies (course-planner/PLAN.md, step 6, "Sixth Part").
  let report = [["Type of Issue", "Quarter & Year", "Courses Involved", "Details", "Dismissed"]];

  // Rooms come from the planning sheets (the forAdmin tabs stop at column S); see planningRooms_.
  let rooms = {};
  try { rooms = planningRooms_(ss); } catch (e) { Logger.log("Rooms not read: " + e.message); }
  const exemptRooms = settings_().exemptRooms || [];
  
  // ==========================================
  // 1. EXTRACT AND STANDARDIZE DATA FROM TABS
  // ==========================================
  sheetNames.forEach(sheetName => {
    let sheet = ss.getSheetByName(sheetName);
    
    // If the tab doesn't exist, skip it and move to the next one to avoid errors
    if (!sheet) {
      Logger.log("Could not find tab: " + sheetName);
      return; 
    }
    
    let data = sheet.getDataRange().getValues();
    if (data.length < 2) return;
    
    let headers = data[0].map(h => String(h).toLowerCase().trim());
    
    // Dynamically find columns to handle inconsistencies across the 3 sheets
    let colIdx = {
      quarter: headers.findIndex(h => h.includes("qua")), // Matches "Quarter" or "Qua"
      year: headers.findIndex(h => h === "year"),
      prefix: headers.findIndex(h => h === "prefix"),
      course: headers.findIndex(h => h.includes("course")), // Matches "Course" or "Course #"
      mon: headers.findIndex(h => h === "mon"),
      tue: headers.findIndex(h => h === "tue"),
      wed: headers.findIndex(h => h === "wed"),
      thu: headers.findIndex(h => h === "thu"),
      fri: headers.findIndex(h => h === "fri"),
      start: headers.findIndex(h => h.includes("time start")),
      end: headers.findIndex(h => h.includes("time end")),
      joint: headers.findIndex(h => h.includes("joint")),
      enrollment: headers.findIndex(h => h.includes("enroll")),
      section: headers.findIndex(h => h === "section"),
      instructor: headers.findIndex(h => h.includes("instructor"))
    };

    for (let i = 1; i < data.length; i++) {
      let row = data[i];
      let prefix = String(row[colIdx.prefix] == null ? "" : row[colIdx.prefix]).replace(/\s+/g, " ").trim();
      let quarter = String(row[colIdx.quarter] == null ? "" : row[colIdx.quarter]).trim().toUpperCase();
      let year = String(row[colIdx.year] == null ? "" : row[colIdx.year]).trim();
      let courseNum = parseInt(row[colIdx.course], 10);
      
      // Skip empty rows or rows without a valid course number/start time
      if (!prefix || isNaN(courseNum) || !row[colIdx.start]) continue; 

      const found = rooms[roomKey_(quarter, year, prefix, courseNum, colIdx.section > -1 ? row[colIdx.section] : "")] || { room: "", requested: false };
      const room = found.room;
      sections.push({
        id: sheetName + "!" + (i + 1),
        quarter: quarter,
        year: year,
        prefix: prefix,
        number: courseNum,
        fullName: `${prefix} ${courseNum}`,
        // The section letter, so a dismissal in the planner, which names each course by quarter, year, prefix, number
        // and section, finds its row here (noteOf in Rules.gs).
        section: colIdx.section > -1 ? String(row[colIdx.section] == null ? "" : row[colIdx.section]).trim() : "",
        days: [row[colIdx.mon], row[colIdx.tue], row[colIdx.wed], row[colIdx.thu], row[colIdx.fri]].map(function(d) { return d == null ? "" : String(d); }),
        start: getMinutesFromMidnight_(row[colIdx.start]),
        end: getMinutesFromMidnight_(row[colIdx.end]),
        joint: colIdx.joint > -1 ? String(row[colIdx.joint] || "") : "",
        seats: colIdx.enrollment > -1 ? seatCount_(row[colIdx.enrollment]) : null,
        room: room,
        rooms: parseRooms_(room).map(function(r) { return r.building + " " + r.room; }),
        roomRequested: found.requested,
        instructor: colIdx.instructor > -1 ? String(row[colIdx.instructor] == null ? "" : row[colIdx.instructor]) : "",
        exempt: isExemptRoom_(room, exemptRooms),
        ref: { tab: sheetName, rowNum: i + 1 }
      });
    }
  });

  // ==========================================
  // 2. RUN THE CHECKS (Rules.gs): block schedule and day patterns (P1, P2), overlaps (O1, O2), the 12% hour limit (P3).
  // The engine also checks O3 to O5, which only the course planner will show (Ben, 13 December 2026); see CONFLICT_REPORT_RULES_.
  // ==========================================
  // Ref_GenEd's catalog titles pair undergraduate and graduate courses taught together, such as ARCHY 450 and 550.
  const dismissed = typeof plannerDismissalMarks_ === 'function' ? plannerDismissalMarks_(ss) : function() { return ''; };
  const byId = {};
  sections.forEach(function(c) { byId[c.id] = c; });
  rules_().scheduleChecks(sections, { options: refTabRows_(ss, "Ref_Options"), genEdRows: refTabRows_(ss, "Ref_GenEd") }).forEach(function(r) {
    if (CONFLICT_REPORT_RULES_.indexOf(r.rule) !== -1) report.push([rules_().ruleInfo(r.rule).name, r.quarter, r.subject, r.detail, dismissed(r, byId)]);
  });

  // ==========================================
  // 3. PRINT REPORT TO SPREADSHEET
  // ==========================================
  let reportSheet = ss.getSheetByName("Conflict Report");
  
  // If the sheet doesn't exist, create it
  if (!reportSheet) {
    reportSheet = ss.insertSheet("Conflict Report");
  }

  reportSheet.clear(); // Clear old data
  
  if (report.length > 1) {
    const safeReport = typeof cfSanitizeCell_ === 'function'
      ? report.map(function(r) { return r.map(cfSanitizeCell_); })
      : report;
    reportSheet.getRange(1, 1, safeReport.length, safeReport[0].length).setValues(safeReport);
    
    // Formatting to make it pretty
    reportSheet.getRange("A1:E1").setFontWeight("bold").setBackground("#d9d9d9");
    reportSheet.autoResizeColumns(1, 5);
  } else {
    reportSheet.getRange("A1").setValue("Great news! No conflicts found.");
  }
}

/* The rows of a reference tab (Ref_Options, Ref_GenEd) below its headings; [] when the tab is missing. */
function refTabRows_(ss, name) {
  const sh = ss.getSheetByName(name);
  return sh ? sh.getDataRange().getValues().slice(1) : [];
}

/* The rules the Conflict Report lists; the other rules wait for the planner. Each row is named as the planner names
   its rule (ruleInfo in Rules.gs; Ben, 14 December 2026). Until then the report said "Block Policy Violation" (P1),
   "Day Pattern Violation" (P2), "Hour Distribution Over Cap" (P3), "200-Level Conflict" (O1) and "Upper-Level Overlap" (O2). */
const CONFLICT_REPORT_RULES_ = ['P1', 'P2', 'P3', 'O1', 'O2'];

// ==========================================
// HELPER FUNCTIONS
// ==========================================

/**
 * Converts a Google Sheets time (Date object) into total minutes from midnight.
 * Makes it much easier to do greater-than/less-than math on times.
 */
function getMinutesFromMidnight_(dateObj) {
  if (!dateObj) return null;
  // If it's a string, attempt basic parsing (fallback)
  if (typeof dateObj === 'string') return null; 
  // A time in a cell not formatted as a time reads as a fraction of a day (0.5625 is 1:30 PM).
  if (typeof dateObj === 'number') return dateObj > 0 && dateObj < 1 ? Math.round(dateObj * 1440) : null;
  if (typeof dateObj.getHours !== 'function') return null;
  
  return (dateObj.getHours() * 60) + dateObj.getMinutes();
}


/* Key for matching a forAdmin row to its planning-sheet row: quarter|year|prefix|number|section. */
function roomKey_(quarter, year, prefix, num, section) {
  const n = parseInt(num, 10);
  if (isNaN(n)) return "";
  return [String(quarter == null ? "" : quarter).trim().toUpperCase(), String(year == null ? "" : year).trim().replace(/\.0$/, ""),
          String(prefix == null ? "" : prefix).replace(/\s+/g, " ").trim().toUpperCase(), n,
          String(section == null ? "" : section).trim().toUpperCase()].join("|");
}

/**
 * Rooms by roomKey_, read from each planning sheet's tab for each Dashboard year: the first column from U on whose
 * heading mentions "room" (such as "Assigned Room" or "Room Assigned", but not a request, attribute or final-exam
 * column), or, when that cell is blank, the first column whose heading mentions both "room" and "request" (so a
 * requested DEN 403 counts before the room is assigned). Each value is { room, requested }; requested is true when the
 * room comes from the request column. Rows without a room are left out.
 */
function planningRooms_(ss) {
  const src = planningSources_(ss);
  const map = {};
  src.sheets.forEach(function(s) {
    let file;
    try { file = SpreadsheetApp.openById(s.id); } catch (e) { return; }
    src.years.forEach(function(year) {
      const tab = file.getSheetByName(year);
      if (!tab || tab.getLastRow() < 2) return;
      const vals = tab.getRange(1, 1, Math.min(tab.getLastRow(), 200), Math.max(PLAN_WIDTH_ + 1, tab.getLastColumn())).getDisplayValues();
      if (!hasReadersColumn_(vals[0])) { Logger.log(noReadersColumnMessage_(s.label, year) + ' Rooms not read.'); return; }
      const cols = roomColumns_(vals[0]);
      for (let i = 1; i < vals.length; i++) {
        const v = vals[i];
        const key = roomKey_(v[1], v[2], v[3], v[4], v[5]);
        const found = rowRoom_(v, cols);
        if (key && found) map[key] = found;
      }
    });
  });
  return map;
}

/* A planning tab's room columns, from its headings (row 1): assigned, the first column from U whose heading mentions
   "room" but not a request, attribute or final exam; requested, the first whose heading mentions "room" and "request".
   -1 for a column the tab does not have. The planner (PlanModel.gs) reads rooms with these too. */
function roomColumns_(headings) {
  const head = (headings || []).map(function(h) { return String(h).toLowerCase(); });
  return {
    assigned: head.findIndex(function(h, i) { return i >= PLAN_WIDTH_ && /room/.test(h) && !/request|attribute|final/.test(h); }),
    requested: head.findIndex(function(h) { return /room/.test(h) && /request/.test(h); })
  };
}

/* A row's room, from its shown values: the assigned room, else the requested one ({ room, requested: true }); null
   when neither is given. */
function rowRoom_(v, cols) {
  const given = cols.assigned > -1 ? String(v[cols.assigned] || "").trim() : "";
  const asked = cols.requested > -1 ? String(v[cols.requested] || "").trim() : "";
  return given || asked ? { room: given || asked, requested: !given } : null;
}

/* A room cell as [{ building, room }]: "Denny 403" -> DEN 403, "BRK 7" -> BRK 7 (leading zeros dropped), "SWS 032/LOW 201" -> two rooms. */
function parseRooms_(text) {
  const t = String(text == null ? "" : text).toUpperCase().replace(/\bDENNY\b/g, "DEN").replace(/\bBURKE\b/g, "BRK");
  const out = [];
  const re = /\b([A-Z]{2,5})\s*(M?\d{1,4}[A-Z]?)\b/g;
  let m;
  while ((m = re.exec(t)) !== null) out.push({ building: m[1], room: m[2].replace(/^(M?)0+(?=\d)/, "$1") });
  return out;
}

/**
 * True when every room named in the cell is on the exempt list (Settings: non-general-assignment rooms).
 * A list entry with a building code alone covers the whole building, and also a cell that names the building
 * without a room number ("Burke classroom"). Blank or unrecognised cells are not exempt.
 */
function isExemptRoom_(text, list) {
  if (!text || !list || !list.length) return false;
  const rooms = {}, buildings = {};
  list.forEach(function(e) {
    const p = parseRooms_(e);
    if (p.length) p.forEach(function(r) { rooms[r.building + " " + r.room] = true; });
    else { const b = String(e).trim().toUpperCase().replace(/^BURKE$/, "BRK").replace(/^DENNY$/, "DEN"); if (/^[A-Z]{2,5}$/.test(b)) buildings[b] = true; }
  });
  const found = parseRooms_(text);
  if (!found.length) {
    const words = String(text).toUpperCase().replace(/\bBURKE\b/g, "BRK").replace(/\bDENNY\b/g, "DEN").split(/[^A-Z]+/);
    return words.some(function(w) { return buildings[w]; });
  }
  return found.every(function(r) { return rooms[r.building + " " + r.room] || buildings[r.building]; });
}

/* Seats in an Enrollment cell: 40 -> 40, "30/15" -> 45, anything else -> null. A date (Sheets turns a split such as
   3/15 into one) is null: its text ("Sun Mar 15 2026 00:00:00 GMT-0700") would add up to 2741 seats. Data Check lists
   such cells. */
function seatCount_(v) {
  if (typeof v === "number") return v;
  if (v && typeof v.getTime === "function") return null;
  const nums = String(v == null ? "" : v).match(/\d+/g);
  return nums ? nums.reduce(function(a, n) { return a + Number(n); }, 0) : null;
}





/**
 * Adds a custom menu to Google Sheets when you open the file.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Admin Tools')
    .addItem('Run Schedule Validation', 'runScheduleChecks')
    .addItem('Run Data Check', 'runDataCheck')
    .addItem('Apply entry rules to planning sheets', 'applyPlanningRulesFromMenu')
    .addSeparator()
    .addItem('Course history', 'openHistoryDialog')
    .addSeparator()
    .addItem('Add # Readers column', 'addReadersColumnFromMenu')
    .addItem('Add # Readers column to the planning template', 'addReadersColumnToTemplateFromMenu')
    .addToUi();
  SpreadsheetApp.getUi()
    .createMenu('Forecast setup')
    .addItem('Set up or change settings', 'openSetupForm')
    .addSeparator()
    .addItem('Clear public page cache', 'clearForecastCache')
    .addItem('Install Business-Hours Cache Pre-Warmer (5 min)', 'installForecastPrewarmTrigger')
    .addItem('Remove Business-Hours Cache Pre-Warmer', 'removeForecastPrewarmTrigger')
    .addToUi();
}



