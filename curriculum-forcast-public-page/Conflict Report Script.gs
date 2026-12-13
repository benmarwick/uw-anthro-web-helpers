/**
 * Main function to run all schedule checks.
 * Triggered via the custom menu in Google Sheets.
 */
function runScheduleChecks() {
  requireDirectRun_();
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // The forAdmin tabs: one per prefix on the Settings tab.
  const sheetNames = settings_().prefixes.map(function(p) { return adminTabName_(p.prefix); });
  
  let allCourses =[];
  let report = [["Type of Issue", "Quarter & Year", "Courses Involved", "Details"]];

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
      section: headers.findIndex(h => h === "section")
    };

    for (let i = 1; i < data.length; i++) {
      let row = data[i];
      let prefix = String(row[colIdx.prefix] == null ? "" : row[colIdx.prefix]).replace(/\s+/g, " ").trim();
      let quarter = String(row[colIdx.quarter] == null ? "" : row[colIdx.quarter]).trim().toUpperCase();
      let year = String(row[colIdx.year] == null ? "" : row[colIdx.year]).trim();
      let courseNum = parseInt(row[colIdx.course], 10);
      
      // Skip empty rows or rows without a valid course number/start time
      if (!prefix || isNaN(courseNum) || !row[colIdx.start]) continue; 

      allCourses.push({
        department: prefix,
        courseNum: courseNum,
        level: Math.floor(courseNum / 100) * 100, // e.g., 203 becomes 200
        quarterYear: quarter + " " + year,
        days: [row[colIdx.mon], row[colIdx.tue], row[colIdx.wed], row[colIdx.thu], row[colIdx.fri]],
        startTime: getMinutesFromMidnight_(row[colIdx.start]),
        endTime: getMinutesFromMidnight_(row[colIdx.end]),
        fullName: `${prefix} ${courseNum}`,
        joint: colIdx.joint > -1 ? String(row[colIdx.joint] || "") : "",
        seats: colIdx.enrollment > -1 ? seatCount_(row[colIdx.enrollment]) : null,
        room: rooms[roomKey_(quarter, year, prefix, courseNum, colIdx.section > -1 ? row[colIdx.section] : "")] || ""
      });
      const added = allCourses[allCourses.length - 1];
      added.exempt = isExemptRoom_(added.room, exemptRooms);
    }
  });

  // ==========================================
  // 2. RUN UW BLOCK SCHEDULING CHECKS
  // ==========================================
  allCourses.forEach(c => {
    // Sections in non-general-assignment rooms are exempt from the block schedule and day patterns.
    if (c.exempt) return;
    if (c.startTime !== null && c.endTime !== null) {
      let duration = c.endTime - c.startTime;
      
      // Policy applies to classes starting BEFORE 2:30 PM (870 minutes from midnight)
      if (c.startTime < 870) {
        let timeStr = formatMinutes_(c.startTime);

        let isValid = true;
        let expectedStarts =[];

        // 50-minute class rules
        if (duration >= 45 && duration <= 55) {
          expectedStarts =["8:30", "9:30", "10:30", "11:30", "12:30", "13:30"];
          if (!expectedStarts.includes(timeStr)) isValid = false;
        } 
        // 80-minute class rules (T/Th usually)
        else if (duration >= 75 && duration <= 85) {
          expectedStarts =["8:30", "10:00", "11:30", "13:00"];
          if (!expectedStarts.includes(timeStr)) isValid = false;
        }
        // 110-minute class rules
        else if (duration >= 105 && duration <= 115) {
          expectedStarts = ["8:30", "10:30", "12:30", "13:30"];
          if (!expectedStarts.includes(timeStr)) isValid = false;
        }
        // 170-minute class rules
        else if (duration >= 165 && duration <= 175) {
          expectedStarts = ["8:30", "11:30"];
          if (!expectedStarts.includes(timeStr)) isValid = false;
        }

        if (!isValid) {
          report.push(["Block Policy Violation", c.quarterYear, c.fullName, `Duration: ${duration}m starts at ${timeStr}. Expected: ${expectedStarts.join(", ")}`]);
        }

        const pattern = dayPatternProblem_(c.days, c.seats);
        if (pattern) report.push(["Day Pattern Violation", c.quarterYear, c.fullName, pattern]);
      }
    }
  });

  // ==========================================
  // 3. RUN OVERLAP CHECKS (200-level & 300/400-level)
  // ==========================================
  
  // Group courses by Quarter/Year to avoid checking AU against SP
  let coursesByQuarter = {};
  allCourses.forEach(c => {
    if (!coursesByQuarter[c.quarterYear]) coursesByQuarter[c.quarterYear] = [];
    coursesByQuarter[c.quarterYear].push(c);
  });

  for (let quarter in coursesByQuarter) {
    let qCourses = coursesByQuarter[quarter];

    // Compare every course against every other course in the same quarter
    for (let i = 0; i < qCourses.length; i++) {
      for (let j = i + 1; j < qCourses.length; j++) {
        let c1 = qCourses[i];
        let c2 = qCourses[j];

        // Sections of one course, and joint/withered partners, meet together on purpose
        if (meetTogether_(c1, c2)) continue;

        // Check if they overlap in days AND times
        if (daysOverlap_(c1.days, c2.days) && timesOverlap_(c1.startTime, c1.endTime, c2.startTime, c2.endTime)) {
          
          // Overlap Rule 1: 200-level across ANY department
          if (c1.level === 200 && c2.level === 200 && c1.department !== c2.department) {
             report.push(["200-Level Conflict", quarter, `${c1.fullName} & ${c2.fullName}`, "Scheduled at the same time/days"]);
          }

          // Overlap Rule 2: 300 & 400 level classes
          if ((c1.level === 300 || c1.level === 400) && (c2.level === 300 || c2.level === 400)) {
             report.push(["Upper-Level Overlap", quarter, `${c1.fullName} & ${c2.fullName}`, "Potential student schedule conflict"]);
          }
        }
      }
    }
  }

  // ==========================================
  // 3b. RUN THE 12% PER-HOUR DISTRIBUTION CHECK
  // ==========================================
  for (let quarter in coursesByQuarter) {
    hourDistributionProblems_(coursesByQuarter[quarter].filter(function(c) { return !c.exempt; })).forEach(function(p) {
      report.push(["Hour Distribution Over Cap", quarter, p.courses, p.detail]);
    });
  }

  // ==========================================
  // 4. PRINT REPORT TO SPREADSHEET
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
    reportSheet.getRange("A1:D1").setFontWeight("bold").setBackground("#d9d9d9");
    reportSheet.autoResizeColumns(1, 4);
  } else {
    reportSheet.getRange("A1").setValue("Great news! No conflicts found.");
  }
}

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

function formatMinutes_(mins) {
  let h = Math.floor(mins / 60);
  let m = mins % 60;
  return h + ":" + String(m).padStart(2, "0");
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
 * requested DEN 403 counts before the room is assigned). Rows without a room are left out.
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
      const head = vals[0].map(function(h) { return String(h).toLowerCase(); });
      const assigned = head.findIndex(function(h, i) { return i >= PLAN_WIDTH_ && /room/.test(h) && !/request|attribute|final/.test(h); });
      const req = head.findIndex(function(h) { return /room/.test(h) && /request/.test(h); });
      for (let i = 1; i < vals.length; i++) {
        const v = vals[i];
        const key = roomKey_(v[1], v[2], v[3], v[4], v[5]);
        const room = (assigned > -1 ? String(v[assigned] || "").trim() : "") || (req > -1 ? String(v[req] || "").trim() : "");
        if (key && room) map[key] = room;
      }
    });
  });
  return map;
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

/* Seats in an Enrollment cell: 40 -> 40, "30/15" -> 45, anything else -> null. */
function seatCount_(v) {
  if (typeof v === "number") return v;
  const nums = String(v == null ? "" : v).match(/\d+/g);
  return nums ? nums.reduce(function(a, n) { return a + Number(n); }, 0) : null;
}

/**
 * UW Learning Spaces Policy day patterns, for meetings starting before 2:30 PM. Counts only X days.
 * Three meetings: Mon/Wed/Fri. Two meetings: Mon/Wed, Mon/Fri, Wed/Fri or Tue/Thu, and Tue/Thu only with
 * 250 or more seats. One or four meetings: any days. Five meetings is not named by the policy and is not flagged.
 * Returns a sentence describing the problem, or "" when the pattern is allowed.
 */
function dayPatternProblem_(days, seats) {
  const names = ["M", "T", "W", "Th", "F"];
  const on = [0, 1, 2, 3, 4].filter(function(i) { return String(days[i] == null ? "" : days[i]).trim().toUpperCase() === "X"; });
  const label = on.map(function(i) { return names[i]; }).join("/");
  const is = function(want) { return on.join(",") === want.join(","); };
  if (on.length === 3 && !is([0, 2, 4])) return "Meets " + label + ". Three meetings a week must be M/W/F.";
  if (on.length === 2) {
    if (seats !== null && seats >= 250 && !is([1, 3])) return "Meets " + label + " with " + seats + " seats. Two meetings a week with 250 or more seats must be T/Th.";
    if (!is([0, 2]) && !is([0, 4]) && !is([2, 4]) && !is([1, 3])) return "Meets " + label + ". Two meetings a week must be M/W, M/F, W/F or T/Th.";
  }
  return "";
}

/**
 * UW Learning Spaces Policy distribution: no more than 12% of a unit's weekly instructional hours in any one
 * hour of the week (8:30-9:30 and so on, each weekday separately), with at least 50 hours assumed and the limit
 * rounded up. The 10-minute passing time counts toward the meeting before it. Sections that meet together
 * (sections of one course, joint or withered partners) count once. Only X days count.
 * Returns [{ courses, detail }] for each hour over the limit. The caller leaves out sections in
 * non-general-assignment rooms, which the policy exempts.
 */
function hourDistributionProblems_(courses) {
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const groups = [];
  courses.forEach(function(c) {
    if (c.startTime === null || c.endTime === null || c.endTime <= c.startTime) return;
    const g = groups.find(function(g) {
      return g.startTime === c.startTime && g.endTime === c.endTime && g.days.join() === c.days.join() &&
        g.members.some(function(m) { return meetTogether_(m, c); });
    });
    if (g) g.members.push(c);
    else groups.push({ startTime: c.startTime, endTime: c.endTime, days: c.days.map(function(d) { return String(d == null ? "" : d).trim().toUpperCase(); }), members: [c] });
  });
  const slots = {};   // "Mon 10:30" -> { minutes, names }
  let total = 0;
  groups.forEach(function(g) {
    const end = g.endTime + 10;
    g.days.forEach(function(d, i) {
      if (d !== "X") return;
      total += end - g.startTime;
      for (let s = 8 * 60 + 30; s < 18 * 60 + 30; s += 60) {
        const overlap = Math.min(end, s + 60) - Math.max(g.startTime, s);
        if (overlap <= 0) continue;
        const key = dayNames[i] + " " + formatMinutes_(s);
        const slot = slots[key] = slots[key] || { minutes: 0, names: [] };
        slot.minutes += overlap;
        const name = g.members.map(function(m) { return m.fullName; }).filter(function(n, k, a) { return a.indexOf(n) === k; }).join("/");
        if (slot.names.indexOf(name) === -1) slot.names.push(name);
      }
    });
  });
  const totalHours = total / 60;
  const cap = Math.ceil(Math.max(totalHours, 50) * 0.12);
  const out = [];
  Object.keys(slots).forEach(function(key) {
    const hours = slots[key].minutes / 60;
    if (hours > cap + 1e-9) {
      out.push({ courses: slots[key].names.join(", "),
        detail: key + " hour: " + Math.round(hours * 10) / 10 + " of " + Math.round(totalHours * 10) / 10 +
          " weekly hours; the limit is " + cap + " (12%, at least 50 hours assumed). Classes in non-general-assignment rooms are not counted." });
    }
  });
  return out;
}

/**
 * Checks if two courses share at least one day (looks for "X" or "x").
 */
function daysOverlap_(days1, days2) {
  for (let i = 0; i < 5; i++) {
    let d1 = String(days1[i] == null ? "" : days1[i]).trim().toUpperCase();
    let d2 = String(days2[i] == null ? "" : days2[i]).trim().toUpperCase();
    if (d1 === "X" && d2 === "X") return true;
  }
  return false;
}

/**
 * Checks if two time windows overlap.
 */
function timesOverlap_(start1, end1, start2, end2) {
  if (start1 === null || end1 === null || start2 === null || end2 === null) return false;
  return (start1 < end2) && (end1 > start2);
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

/* Canonical course key with prefix spaces removed so "BIO A 482" and "BIOA 482" match. */
function courseKey_(s) {
  const m = String(s || "").toUpperCase().trim().match(/^([A-Z][A-Z&\s]*?)\s*(\d{3})(?!\d)/);
  return m ? m[1].replace(/\s+/g, "") + " " + m[2] : String(s || "").toUpperCase().replace(/\s+/g, " ").trim();
}

/* Course keys mentioned in a Joint/Withered cell, matched on whole prefixes (so "A 301" does not match inside "BIO A 301"). */
function jointCourseKeys_(joint) {
  const keys = {};
  const parts = String(joint || "").toUpperCase()
    .split(/\b(?:JOINTLY|JOINT|WITHERED|CROSS-?LISTED|LISTED|OFFERED|WITH|AND|OR|ALSO|SEE|SAME|AS|MEETS|SECTION|SEC)\b|\bW\/|[,;\/():+]|\s&\s/);
  const re = /([A-Z][A-Z& ]*?)\s*(\d{3})(?!\d)/g;
  parts.forEach(function(part) {
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(part)) !== null) {
      const pre = m[1].replace(/\s+/g, "");
      if (pre) keys[pre + " " + m[2]] = true;
    }
  });
  return keys;
}

/* True when two rows are meant to meet at the same time: two sections of the same course
   (ANTH 203 A and ANTH 203 B), or a joint/withered pair where either row names the other in
   its Joint/Withered column (for example ANTH 203 with LING 203). */
function meetTogether_(c1, c2) {
  const key1 = courseKey_(c1.fullName);
  const key2 = courseKey_(c2.fullName);
  if (key1 === key2) return true;
  if (c1.joint && jointCourseKeys_(c1.joint)[key2]) return true;
  if (c2.joint && jointCourseKeys_(c2.joint)[key1]) return true;
  return false;
}
