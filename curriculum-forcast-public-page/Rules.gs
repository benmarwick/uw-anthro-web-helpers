/**
 * The rule engine (course-planner/PLAN.md, step 2; rule numbers from course-planner/RULEBOOK.md).
 *
 * Everything is inside planRules_(), which uses no Apps Script service and nothing defined in another file. The
 * Conflict Report and Data Check call it on the server; the planner page will receive it whole, as the text of
 * planRules_, and run the same rules in the browser. Tables such as the allowed start times are therefore written
 * inside functions, not as top-level constants.
 *
 * The rules read sections, which the callers build from their sheets. A section is plain JSON, with times in minutes
 * after midnight (or null). Each caller fills the fields its rules read:
 *   scheduleChecks (Conflict Report): id, quarter, year, prefix, number, fullName, days [Mon..Fri cells], start, end,
 *     joint, seats, exempt, rooms (["DEN 403"]), roomRequested (true when the room is only requested, not assigned),
 *     instructor (the cell's text)
 *   coverageChecks: quarter, year or y0, prefix, number, joint (every planned row, with or without a time)
 *   linkedCourses and repeats (Data Check): id, quarter, y0 (first calendar year of the academic year), prefix,
 *     number (text), joint, start, label
 *   sequenceChecks (S1, S4, S5; the planner, step 3): id, quarter, year or y0, prefix, number, joint, for every row of
 *     the years with planning tabs; the Time Schedule history and Ref_GenEd rows come in its settings
 * Ids are row positions for now, so they change when rows are added; the planner needs ids that last (PLAN.md, step 6).
 * A rule result is:
 *   { key, rule, level: 'must' | 'think', quarter, subject, message, detail, value, sections: [ids], fixes: [] }
 * key names the result across runs (for dismissals); subject names the courses; message is one plain sentence;
 * detail and value are the text the Conflict Report and Data Check have always shown. Fixes come with the planner.
 * A C1 result also names its major option (option), so the planner can link the option's page.
 */
function planRules_() {
  // ---------- Times and names ----------

  /* 8:05, 13:30: minutes after midnight as h:mm on a 24-hour clock (the Conflict Report's form). */
  function formatMinutes(mins) {
    const h = Math.floor(mins / 60), m = mins % 60;
    return h + ':' + String(m).padStart(2, '0');
  }

  /* 1:30 for 13:30: a 12-hour clock without AM or PM, for messages. */
  function clock(mins) {
    const h = Math.floor(mins / 60) % 12 || 12;
    return h + ':' + String(mins % 60).padStart(2, '0');
  }

  /* Results of the text readers below, by their input: the planner calls them for every slot it tries. Callers only
     read the results, never change them. */
  const memo = { key: {}, joint: {}, names: {}, noWither: {}, pairRows: null, pairs: null };

  /* Canonical course key with prefix spaces removed so "BIO A 482" and "BIOA 482" match. */
  function courseKey(s) {
    const t = 'k' + String(s == null ? '' : s);
    if (memo.key.hasOwnProperty(t)) return memo.key[t];
    return (memo.key[t] = readCourseKey(s));
  }
  function readCourseKey(s) {
    const m = String(s || '').toUpperCase().trim().match(/^([A-Z][A-Z&\s]*?)\s*(\d{3})(?!\d)/);
    return m ? m[1].replace(/\s+/g, '') + ' ' + m[2] : String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  }

  /* Course keys mentioned in a Joint/Withered cell, matched on whole prefixes (so "A 301" does not match inside "BIO A 301"). */
  function jointCourseKeys(joint) {
    const t = 'k' + String(joint == null ? '' : joint);
    if (memo.joint.hasOwnProperty(t)) return memo.joint[t];
    return (memo.joint[t] = readJointCourseKeys(joint));
  }
  function readJointCourseKeys(joint) {
    const keys = {};
    if (noWitherNote(joint)) return keys;
    const parts = String(joint || '').toUpperCase()
      .split(/\b(?:JOINTLY|JOINT|WITHERED|CROSS-?LISTED|LISTED|OFFERED|WITH|AND|OR|ALSO|SEE|SAME|AS|MEETS|SECTION|SEC)\b|\bW\/|[,;\/():+]|\s&\s/);
    const re = /([A-Z][A-Z& ]*?)\s*(\d{3})(?!\d)/g;
    parts.forEach(function(part) {
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(part)) !== null) {
        const pre = m[1].replace(/\s+/g, '');
        if (pre) keys[pre + ' ' + m[2]] = true;
      }
    });
    return keys;
  }

  /* Ben, 14 December 2026: when a Joint/Withered cell says "No wither/Joint b/w", as in "No wither/Joint b/w ARCHY 481
     & 469", "those courses can start at the same time". For such a cell the overlap rules O1 to O5 do not compare the
     courses it names, and L2 does not ask them to start together; L1 still reads it. jointCourseKeys gives {} for it,
     so the courses do not move together, share option tags or count for each other in C1. */
  function noWitherNote(joint) {
    return noWitherMatch(joint) !== null;
  }
  /* The match of the note, any case and spacing; [1] is the text after "b/w". */
  function noWitherMatch(joint) {
    return String(joint == null ? '' : joint).match(/\bno\s*wither\s*\/\s*joint\s+b\s*\/\s*w\b([\s\S]*)$/i);
  }
  /* The course keys a "No wither/Joint b/w" cell names; a number without a prefix takes the prefix before it, or else
     the section's own prefix ("ARCHY 481 & 469" names ARCHY 481 and ARCHY 469). {} for any other cell. */
  function noWitherKeys(joint, prefix) {
    const t = 'k' + String(prefix == null ? '' : prefix) + '|' + String(joint == null ? '' : joint);
    if (memo.noWither.hasOwnProperty(t)) return memo.noWither[t];
    return (memo.noWither[t] = readNoWitherKeys(joint, prefix));
  }
  function readNoWitherKeys(joint, prefix) {
    const keys = {};
    const m = noWitherMatch(joint);
    if (!m) return keys;
    let pre = String(prefix == null ? '' : prefix).replace(/\s+/g, '').toUpperCase();
    m[1].toUpperCase().split(/&|\bAND\b|[,;\/+]/).forEach(function(part) {
      const k = part.trim().match(/^([A-Z][A-Z ]*?)?\s*(\d{3})(?!\d)/);
      if (!k) return;
      if (k[1]) pre = k[1].replace(/\s+/g, '');
      if (pre) keys[pre + ' ' + k[2]] = true;
    });
    return keys;
  }

  /* Ben, 14 December 2026: ARCHY 450 and ARCHY 550 have the same title in the UW catalog, the source for course
     numbers and titles, so they are one course, for undergraduates and for graduates, and can be taught at the same
     time. Two courses of one prefix whose catalog titles match (any case and spacing), one numbered below 500 and one
     at 500 or above, therefore meet together as two sections of one course do: the overlap rules and P3 treat them as
     one meeting, neither moves with the other, and L1 and L2 do not apply. rows: the Ref_GenEd rows [Course ID,
     Gen Ed, W, Description, Title]. Returns course key -> { course key: true }, {} when no row has a title. The last
     index is kept, since the planner asks for it at every slot it tries. */
  function catalogPairs(rows) {
    if (memo.pairRows === rows && memo.pairs) return memo.pairs;
    const byTitle = {};
    (rows || []).forEach(function(r) {
      const title = String(r && r[4] != null ? r[4] : '').toLowerCase().replace(/\s+/g, ' ').trim();
      const m = courseKey(r && r[0]).match(/^(\S+) (\d{3})$/);
      if (!title || !m) return;
      const t = m[1] + '|' + title;
      (byTitle[t] = byTitle[t] || []).push({ key: m[0], grad: Number(m[2]) >= 500 });
    });
    const pairs = {};
    Object.keys(byTitle).forEach(function(t) {
      byTitle[t].forEach(function(a) {
        byTitle[t].forEach(function(b) { if (a.grad !== b.grad) (pairs[a.key] = pairs[a.key] || {})[b.key] = true; });
      });
    });
    memo.pairRows = rows;
    memo.pairs = pairs;
    return pairs;
  }

  /* True when two sections are meant to meet at the same time: two sections of the same course (ANTH 203 A and
     ANTH 203 B), two courses that catalogPairs pairs (pairs: its index, or nothing), or a joint/withered pair where
     either names the other in its Joint/Withered cell. */
  function meetTogether(c1, c2, pairs) {
    const key1 = courseKey(c1.fullName), key2 = courseKey(c2.fullName);
    if (key1 === key2) return true;
    if (pairs && pairs[key1] && pairs[key1][key2] === true) return true;
    if (c1.joint && jointCourseKeys(c1.joint)[key2]) return true;
    if (c2.joint && jointCourseKeys(c2.joint)[key1]) return true;
    return false;
  }

  /* True when a "No wither/Joint b/w" cell on either section names the other's course: the two can start at the same
     time, so the overlap rules do not compare them. */
  function sameTimeAllowed(c1, c2) {
    const key1 = courseKey(c1.fullName), key2 = courseKey(c2.fullName);
    return (!!c1.joint && noWitherKeys(c1.joint, c1.prefix)[key2] === true) ||
      (!!c2.joint && noWitherKeys(c2.joint, c2.prefix)[key1] === true);
  }

  /* True when two sections share a day marked X (any case, spaces ignored). */
  function daysOverlap(days1, days2) {
    for (let i = 0; i < 5; i++) {
      const d1 = String(days1[i] == null ? '' : days1[i]).trim().toUpperCase();
      const d2 = String(days2[i] == null ? '' : days2[i]).trim().toUpperCase();
      if (d1 === 'X' && d2 === 'X') return true;
    }
    return false;
  }

  /* True when two time windows overlap; false when any time is missing. */
  function timesOverlap(start1, end1, start2, end2) {
    if (start1 === null || end1 === null || start2 === null || end2 === null) return false;
    return start1 < end2 && end1 > start2;
  }

  /* The course level: 203 -> 200; null when the number is not a number. */
  function levelOf(number) {
    const n = parseInt(number, 10);
    return isNaN(n) ? null : Math.floor(n / 100) * 100;
  }

  // ---------- UW Learning Spaces Policy (P1 to P3) ----------

  /* Allowed start times before 2:30 PM for each class length; a length within 5 minutes counts. */
  function blockStarts() {
    return [
      { min: 45, max: 55, length: 50, starts: ['8:30', '9:30', '10:30', '11:30', '12:30', '13:30'] },
      { min: 75, max: 85, length: 80, starts: ['8:30', '10:00', '11:30', '13:00'] },
      { min: 105, max: 115, length: 110, starts: ['8:30', '10:30', '12:30', '13:30'] },
      { min: 165, max: 175, length: 170, starts: ['8:30', '11:30'] }
    ];
  }

  /* True when the policy applies to the section: a general-assignment room and a start before 2:30 PM. */
  function policyApplies(c) {
    return !c.exempt && c.start !== null && c.end !== null && c.start < 870;
  }

  /* P1: a start time outside the standard blocks. */
  function blockSchedule(c) {
    if (!policyApplies(c)) return null;
    const duration = c.end - c.start;
    const timeStr = formatMinutes(c.start);
    const block = blockStarts().filter(function(b) { return duration >= b.min && duration <= b.max; })[0];
    if (!block || block.starts.indexOf(timeStr) !== -1) return null;
    const allowed = block.starts.map(function(s) { const p = s.split(':'); return clock(Number(p[0]) * 60 + Number(p[1])); });
    return result('P1', 'must', c.quarter + ' ' + c.year, c.fullName,
      c.fullName + ' starts at ' + clock(c.start) + '; ' + (block.length === 80 ? 'an ' : 'a ') + block.length + '-minute class before 2:30 must start at ' + allowed.join(', ') + '.',
      'Duration: ' + duration + 'm starts at ' + timeStr + '. Expected: ' + block.starts.join(', '), '', [c], '');
  }

  /**
   * Day patterns, for meetings starting before 2:30 PM. Counts only X days. Three meetings: Mon/Wed/Fri. Two meetings:
   * Mon/Wed, Mon/Fri, Wed/Fri or Tue/Thu, and Tue/Thu only with 250 or more seats. One or four meetings: any days.
   * Five meetings is not named by the policy and is not flagged. A sentence describing the problem, or "".
   */
  function dayPatternProblem(days, seats) {
    const names = ['M', 'T', 'W', 'Th', 'F'];
    const on = [0, 1, 2, 3, 4].filter(function(i) { return String(days[i] == null ? '' : days[i]).trim().toUpperCase() === 'X'; });
    const label = on.map(function(i) { return names[i]; }).join('/');
    const is = function(want) { return on.join(',') === want.join(','); };
    if (on.length === 3 && !is([0, 2, 4])) return 'Meets ' + label + '. Three meetings a week must be M/W/F.';
    if (on.length === 2) {
      if (seats !== null && seats >= 250 && !is([1, 3])) return 'Meets ' + label + ' with ' + seats + ' seats. Two meetings a week with 250 or more seats must be T/Th.';
      if (!is([0, 2]) && !is([0, 4]) && !is([2, 4]) && !is([1, 3])) return 'Meets ' + label + '. Two meetings a week must be M/W, M/F, W/F or T/Th.';
    }
    return '';
  }

  /* P2: a day pattern the policy does not allow. */
  function dayPattern(c) {
    if (!policyApplies(c)) return null;
    const problem = dayPatternProblem(c.days, c.seats == null ? null : c.seats);
    if (!problem) return null;
    return result('P2', 'must', c.quarter + ' ' + c.year, c.fullName, c.fullName + ': ' + problem, problem, '', [c], '');
  }

  /**
   * Hour distribution: no more than 12% of the weekly instructional hours in any one hour of the week (8:30-9:30 and
   * so on, each weekday separately), with at least 50 hours assumed and the limit rounded up. The 10-minute passing
   * time counts toward the meeting before it. Sections that meet together count once. Only X days count.
   * Returns [{ slot, courses, hours, totalHours, cap, detail }] for each hour over the limit. The caller leaves out
   * sections in non-general-assignment rooms, which the policy exempts. pairs: catalogPairs(...), or nothing.
   */
  function hourDistribution(courses, pairs) {
    const tally = hourTally(courses, pairs);
    const totalHours = tally.total / 60;
    const cap = hourCap(totalHours);
    const out = [];
    Object.keys(tally.slots).forEach(function(key) {
      const slot = tally.slots[key];
      const hours = slot.minutes / 60;
      if (hours > cap + 1e-9) {
        out.push({ slot: key, ids: slot.ids, courses: slot.names.join(', '), hours: hours, totalHours: totalHours, cap: cap,
          detail: key + ' hour: ' + Math.round(hours * 10) / 10 + ' of ' + Math.round(totalHours * 10) / 10 +
            ' weekly hours; the limit is ' + cap + ' (12%, at least 50 hours assumed). Classes in non-general-assignment rooms are not counted.' });
      }
    });
    return out;
  }

  /* P3's limit in hours for a week of totalHours class hours: 12%, at least 50 hours assumed, rounded up. */
  function hourCap(totalHours) {
    return Math.ceil(Math.max(totalHours, 50) * 0.12);
  }

  /*
   * The count P3 makes (hourDistribution), which the planner's hour-load meter shows too: the week's class minutes
   * (total) and, for each hour of the 50 that a class meets in, slots["Mon 10:30"] = { minutes, names, ids }, in the
   * order the sections first reach them.
   */
  function hourTally(courses, pairs) {
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const groups = [];
    courses.forEach(function(c) {
      if (c.start === null || c.end === null || c.end <= c.start) return;
      const g = groups.filter(function(g) {
        return g.start === c.start && g.end === c.end && g.days.join() === c.days.join() &&
          g.members.some(function(m) { return meetTogether(m, c, pairs); });
      })[0];
      if (g) g.members.push(c);
      else groups.push({ start: c.start, end: c.end, days: c.days.map(function(d) { return String(d == null ? '' : d).trim().toUpperCase(); }), members: [c] });
    });
    const slots = {};   // "Mon 10:30" -> { minutes, names, ids }
    let total = 0;
    groups.forEach(function(g) {
      const end = g.end + 10;
      g.days.forEach(function(d, i) {
        if (d !== 'X') return;
        total += end - g.start;
        for (let s = 8 * 60 + 30; s < 18 * 60 + 30; s += 60) {
          const overlap = Math.min(end, s + 60) - Math.max(g.start, s);
          if (overlap <= 0) continue;
          const key = dayNames[i] + ' ' + formatMinutes(s);
          const slot = slots[key] = slots[key] || { minutes: 0, names: [], ids: [] };
          slot.minutes += overlap;
          const name = g.members.map(function(m) { return m.fullName; }).filter(function(n, k, a) { return a.indexOf(n) === k; }).join('/');
          if (slot.names.indexOf(name) === -1) slot.names.push(name);
          g.members.forEach(function(m) { if (m.id !== undefined && slot.ids.indexOf(m.id) === -1) slot.ids.push(m.id); });
        }
      });
    });
    return { slots: slots, total: total };
  }

  /**
   * Every hour P3 reads, for the planner's hour-load meter (course-planner/PLAN.md, step 7): { totalHours, cap, hours },
   * hours being the 50 hours of the week, Monday 8:30 AM first, each { slot ("Mon 10:30"), day (0 for Monday), start
   * (minutes after midnight), hours (class hours in it, passing time included; 0 when no class meets then), ids,
   * courses, over }. over is true for exactly the hours hourDistribution returns. As for P3, the caller leaves out
   * sections in exempt rooms.
   */
  function hourLoad(courses, pairs) {
    const tally = hourTally(courses, pairs);
    const totalHours = tally.total / 60;
    const cap = hourCap(totalHours);
    const hours = [];
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].forEach(function(day, i) {
      for (let s = 8 * 60 + 30; s < 18 * 60 + 30; s += 60) {
        const slot = tally.slots[day + ' ' + formatMinutes(s)];
        const h = slot ? slot.minutes / 60 : 0;
        hours.push({ slot: day + ' ' + formatMinutes(s), day: i, start: s, hours: h, ids: slot ? slot.ids.slice() : [],
          courses: slot ? slot.names.join(', ') : '', over: h > cap + 1e-9 });
      }
    });
    return { totalHours: totalHours, cap: cap, hours: hours };
  }

  /* hourLoad for one term's sections, counted as scheduleChecks counts them for P3: sections in exempt rooms left out,
     catalog pairs from settings.genEdRows meeting together. */
  function termHourLoad(sections, settings) {
    return hourLoad(sections.filter(function(c) { return !c.exempt; }), catalogPairs(settings && settings.genEdRows));
  }

  // ---------- Results ----------

  function result(rule, level, quarter, subject, message, detail, value, sections, keyExtra) {
    const ids = sections.map(function(c) { return c.id; });
    return { key: [rule].concat(ids.slice().sort()).concat(keyExtra ? [keyExtra] : []).join('|'), rule: rule, level: level, quarter: quarter,
      subject: subject, message: message, detail: detail, value: value, sections: ids, fixes: [] };
  }

  /**
   * A rule's name, as the planner, the Conflict Report and the Data Check show it, and the page that explains it
   * (Ben, 14 December 2026; course-planner/PLAN.md, "Links and Rule Names"): { code, name, url }, or null for an
   * unknown code. url is '' where the page depends on the result: S1 links to the course's catalog entry and C1 to the
   * option's page, which come later. The registrar's #lsp6 and #lsp9 open those questions of the policy's FAQ.
   */
  function ruleInfo(code) {
    const lsp = 'https://registrar.washington.edu/classrooms/learning-spaces-policy/';
    const book = 'https://github.com/benmarwick/uw-anthro-web-helpers/blob/main/course-planner/RULEBOOK.md';
    const overlaps = book + '#overlaps-within-a-quarter', sequence = book + '#sequence-and-rotation-across-quarters-and-years',
      linked = book + '#linked-courses';
    const table = {
      P1: ['Block schedule: start times', lsp + '#lsp6'],
      P2: ['Block schedule: days', lsp + '#lsp6'],
      P3: ['12% hour limit', lsp + '#lsp9'],
      O1: ['200-level courses at the same time', overlaps],
      O2: ['Option courses at the same time', overlaps],
      O3: ['Large courses at the same time', overlaps],
      O4: ['Room booked twice', overlaps],
      O5: ['Instructor booked twice', overlaps],
      S1: ['Prerequisite not offered before', ''],
      S2: ['Also planned the quarter before or after', sequence],
      S3: ['Also planned the academic year before or after', sequence],
      S4: ['Rotation overdue', sequence],
      S5: ['Not offered for three years', sequence],
      L1: ['Linked course not planned in this quarter', linked],
      L2: ['Linked course starts at a different time', linked],
      C1: ['Option Core course not planned', ''],
      C2: ['Gen Ed coverage', 'https://advising.uw.edu/degree-overview/general-education/']
    };
    return table.hasOwnProperty(code) ? { code: code, name: table[code][0], url: table[code][1] } : null;
  }

  /* Sections grouped by term ("AU 2026"), in the order the terms first appear. */
  function byTerm(sections) {
    const order = [], map = {};
    sections.forEach(function(c) {
      const term = c.quarter + ' ' + c.year;
      if (!map[term]) { map[term] = []; order.push(term); }
      map[term].push(c);
    });
    return order.map(function(term) { return { term: term, sections: map[term] }; });
  }

  // ---------- Major options and instructors ----------

  /* TRUE in a Ref_Options cell: a real true, or the text TRUE. */
  function truthy(v) { return v === true || String(v == null ? '' : v).trim().toUpperCase() === 'TRUE'; }

  /**
   * Ref_Options rows ([Course ID, Option, Core, Reqd, Aprvd]) as { course key: { option: 'Core' | 'Reqd' } }, keeping
   * only Core and Reqd courses; null when there are none, so a rule can say it was not checked.
   */
  function optionIndex(rows) {
    const index = {};
    let any = false;
    (rows || []).forEach(function(r) {
      const course = courseKey(r[0]), option = String(r[1] == null ? '' : r[1]).trim();
      const core = truthy(r[2]), reqd = truthy(r[3]);
      if (!r[0] || !option || !(core || reqd)) return;
      any = true;
      (index[course] = index[course] || {})[option] = core ? 'Core' : 'Reqd';
    });
    return any ? index : null;
  }

  /* The options two courses share as Core or Reqd courses, in alphabetical order. */
  function sharedOptions(index, c1, c2) {
    const a = index[courseKey(c1.fullName)] || {}, b = index[courseKey(c2.fullName)] || {};
    return Object.keys(a).filter(function(o) { return b.hasOwnProperty(o); }).sort();
  }

  /* Instructors named in a cell, lower case: "Smith/Jones" -> ["smith", "jones"]. TBA, TBD, Staff and blank name no one. */
  function instructorNames(cell) {
    const t = 'k' + String(cell == null ? '' : cell);
    if (memo.names.hasOwnProperty(t)) return memo.names[t];
    return (memo.names[t] = readInstructorNames(cell));
  }
  function readInstructorNames(cell) {
    const unnamed = ['tba', 'tbd', 'tbn', 'staff', 'to be announced', 'none'];
    return String(cell == null ? '' : cell).split(/[\/,;&+]|\band\b/i)
      .map(function(n) { return n.replace(/\./g, '').replace(/\s+/g, ' ').trim().toLowerCase(); })
      .filter(function(n, i, all) { return n && unnamed.indexOf(n) === -1 && all.indexOf(n) === i; });
  }

  /**
   * O1 to O5 for two sections of one term, in that order. [] when they meet together (sections of one course or of a
   * catalog pair, joint or withered partners), when a "No wither/Joint b/w" cell names them, or when they do not
   * overlap. options: optionIndex(...) or null, which leaves out O2. pairs: catalogPairs(...), or nothing.
   */
  function pairChecks(c1, c2, term, options, pairs) {
    const out = [];
    if (!(timesOverlap(c1.start, c1.end, c2.start, c2.end) && daysOverlap(c1.days, c2.days))) return out;
    if (meetTogether(c1, c2, pairs) || sameTimeAllowed(c1, c2)) return out;
    const l1 = levelOf(c1.number), l2 = levelOf(c2.number);
    const pair = c1.fullName + ' & ' + c2.fullName;
    const both = c1.fullName + ' and ' + c2.fullName;
    // O1: 200-level courses in different sub-disciplines.
    if (l1 === 200 && l2 === 200 && c1.prefix !== c2.prefix) {
      out.push(result('O1', 'think', term, pair, both + ' meet at the same time, and both are 200-level courses in different sub-disciplines.',
        'Scheduled at the same time/days', '', [c1, c2], ''));
    }
    // O2: upper-division courses that are both Core or Reqd courses of one major option.
    if (options && (l1 === 300 || l1 === 400) && (l2 === 300 || l2 === 400)) {
      const shared = sharedOptions(options, c1, c2);
      if (shared.length) {
        const named = shared.join(', ') + (shared.length > 1 ? ' options' : ' option');
        out.push(result('O2', 'think', term, pair, both + ' meet at the same time, and both are required in the ' + named + '.',
          'Potential student schedule conflict: both are Core or Reqd in the ' + named, shared.join(', '), [c1, c2], ''));
      }
    }
    // O3: large courses (100 seats or more each).
    if (c1.seats != null && c2.seats != null && c1.seats >= 100 && c2.seats >= 100) {
      out.push(result('O3', 'think', term, pair, both + ' meet at the same time, and each has 100 or more seats.',
        'Both have 100 or more seats (' + c1.seats + ' and ' + c2.seats + ')', '', [c1, c2], ''));
    }
    // O4: the same room. Must-fix when both rooms are assigned; think-about-it when either is only requested.
    const rooms = (c1.rooms || []).filter(function(r) { return (c2.rooms || []).indexOf(r) !== -1; });
    if (rooms.length) {
      const asked = [c1, c2].filter(function(c) { return c.roomRequested; });
      const where = rooms.join(' and ');
      if (!asked.length) {
        out.push(result('O4', 'must', term, pair, both + ' are both in ' + where + ' at the same time.',
          'Same room: ' + rooms.join(', '), rooms.join(', '), [c1, c2], ''));
      } else {
        out.push(result('O4', 'think', term, pair, asked.length === 2
          ? both + ' have both requested ' + where + ' at the same time, and neither has a room assigned yet.'
          : both + ' are both in ' + where + ' at the same time, but ' + asked[0].fullName + ' has only requested it.',
          'Same room, requested: ' + rooms.join(', '), rooms.join(', '), [c1, c2], ''));
      }
    }
    // O5: the same named instructor. TBA, TBD, Staff and blank name no one, so they give nothing.
    const n1 = instructorNames(c1.instructor), n2 = instructorNames(c2.instructor);
    const people = n1.filter(function(n) { return n2.indexOf(n) !== -1; });
    if (people.length) {
      const who = people.map(function(n) { return n.replace(/\b\w/g, function(ch) { return ch.toUpperCase(); }); }).join(' and ');
      out.push(result('O5', 'must', term, pair, both + ' have the same instructor, ' + who + ', at the same time.',
        'Same instructor: ' + who, who, [c1, c2], ''));
    }
    return out;
  }

  /**
   * The Conflict Report's checks, and the planner's checks on one term at a time, in this order: for each section P1
   * then P2; then for each term, every pair that meets at the same time, O1 to O5; then P3 for each term.
   * settings: { options: Ref_Options rows, genEdRows: Ref_GenEd rows }. Sections that meet together (sections of one
   * course or of a catalog pair, joint or withered partners) are never compared with each other. Rooms are sections' `rooms` (["DEN 403"]); instructors their
   * `instructor` cell.
   */
  function scheduleChecks(sections, settings) {
    const out = [];
    const options = optionIndex(settings && settings.options);
    const pairs = catalogPairs(settings && settings.genEdRows);
    sections.forEach(function(c) {
      const p1 = blockSchedule(c), p2 = dayPattern(c);
      if (p1) out.push(p1);
      if (p2) out.push(p2);
    });
    const terms = byTerm(sections);
    if (!options && sections.length) {
      out.push({ key: 'O2|not checked', rule: 'O2', level: 'think', quarter: '', subject: '',
        message: 'Upper-division overlaps were not checked, because the Ref_Options tab lists no Core or Reqd courses.',
        detail: 'Not checked: the Ref_Options tab lists no Core or Reqd courses.', value: '', sections: [], fixes: [] });
    }
    terms.forEach(function(t) {
      const q = t.sections;
      for (let i = 0; i < q.length; i++) {
        for (let j = i + 1; j < q.length; j++) {
          pairChecks(q[i], q[j], t.term, options, pairs).forEach(function(r) { out.push(r); });
        }
      }
    });
    terms.forEach(function(t) {
      hourDistribution(t.sections.filter(function(c) { return !c.exempt; }), pairs).forEach(function(p) {
        out.push({ key: 'P3|' + t.term + '|' + p.slot, rule: 'P3', level: 'think', quarter: t.term, subject: p.courses,
          message: 'The ' + p.slot + ' hour has ' + Math.round(p.hours * 10) / 10 + ' of ' + Math.round(p.totalHours * 10) / 10 + ' weekly class hours; the limit is ' + p.cap + '.',
          detail: p.detail, value: '', sections: p.ids, fixes: [] });
      });
    });
    return out;
  }

  // ---------- Curriculum coverage (C1, C2) ----------

  /* First calendar year of the academic year a section belongs to: AU 2026 -> 2026, WI 2027 -> 2026. */
  function academicY0(c) {
    if (c.y0 != null) return Number(c.y0);
    const y = parseInt(c.year, 10);
    return c.quarter === 'AU' ? y : y - 1;
  }

  /**
   * C1: every Core course of a major option, in one of our prefixes, is planned at least once in the academic year.
   * C2: every Gen Ed code in settings.genEd that appears on one of our courses needs a planned course in every AU, WI and
   * SP quarter. planned: every course row of the year, with or without a time (quarter, year or y0, prefix, number,
   * joint). A course named in a planned row's Joint/Withered cell counts as planned. settings: { prefixes, options:
   * Ref_Options rows, genEd: codes, genEdRows: Ref_GenEd rows ([Course ID, codes]) }. Results name no section.
   */
  function coverageChecks(planned, settings) {
    const out = [];
    const ours = {};
    (settings.prefixes || []).forEach(function(p) { ours[String(p.prefix || p).replace(/\s+/g, '').toUpperCase()] = true; });
    const isOurs = function(key) { return ours[key.split(' ')[0]] === true; };
    const yearName = function(y0) { return y0 + '-' + String(y0 + 1).slice(-2); };
    const years = {}, order = [];
    planned.forEach(function(c) {
      const number = String(c.number == null ? '' : c.number).trim();
      if (!/^\d{3}$/.test(number) || ['AU', 'WI', 'SP'].indexOf(c.quarter) === -1) return;
      const y0 = academicY0(c);
      if (!years[y0]) { years[y0] = { all: {}, AU: {}, WI: {}, SP: {} }; order.push(y0); }
      const keys = [courseKey(c.prefix + ' ' + number)].concat(Object.keys(jointCourseKeys(c.joint)));
      keys.forEach(function(k) { years[y0].all[k] = true; years[y0][c.quarter][k] = true; });
    });
    const coverage = function(rule, key, message, detail, value, quarter) {
      return { key: key, rule: rule, level: 'think', quarter: quarter, subject: value, message: message, detail: detail, value: value, sections: [], fixes: [] };
    };
    // C1
    const core = {}, coreOrder = [];
    (settings.options || []).forEach(function(r) {
      const option = String(r[1] == null ? '' : r[1]).trim();
      if (!r[0] || !option) return;
      if (!core[option]) { core[option] = []; coreOrder.push(option); }
      const k = courseKey(r[0]);
      if (truthy(r[2]) && isOurs(k) && core[option].indexOf(k) === -1) core[option].push(k);
    });
    if (!coreOrder.length) {
      out.push(coverage('C1', 'C1|not checked', 'Major-option requirements were not checked, because the Ref_Options tab is empty.',
        'Not checked: the Ref_Options tab is empty.', '', ''));
    }
    coreOrder.forEach(function(option) {
      if (!core[option].length) {
        out.push(Object.assign(coverage('C1', 'C1|' + option + '|no core', 'The ' + option + ' option has no Core courses in the Ref_Options tab, so its requirements were not checked.',
          'Not checked: no Core courses listed', option, ''), { option: option }));
        return;
      }
      order.forEach(function(y0) {
        core[option].forEach(function(k) {
          if (!years[y0].all[k]) {
            out.push(Object.assign(coverage('C1', 'C1|' + yearName(y0) + '|' + option + '|' + k, k + ', a Core course of the ' + option + ' option, is not planned in ' + yearName(y0) + '.',
              'Core course of the ' + option + ' option not planned this year', k, yearName(y0)), { option: option }));
          }
        });
      });
    });
    // C2
    const codesOf = {};
    let anyGenEd = false;
    (settings.genEdRows || []).forEach(function(r) {
      if (!r[0]) return;
      anyGenEd = true;
      codesOf[courseKey(r[0])] = String(r[1] == null ? '' : r[1]).split(',').map(function(x) { return x.trim(); }).filter(String);
    });
    if (!anyGenEd) {
      out.push(coverage('C2', 'C2|not checked', 'Gen Ed coverage was not checked, because the Ref_GenEd tab is empty.', 'Not checked: the Ref_GenEd tab is empty.', '', ''));
      return out;
    }
    const codes = (settings.genEd || []).filter(function(code) {
      return Object.keys(codesOf).some(function(k) { return isOurs(k) && codesOf[k].indexOf(code) !== -1; });
    });
    order.forEach(function(y0) {
      ['AU', 'WI', 'SP'].forEach(function(q) {
        const term = q + ' ' + (q === 'AU' ? y0 : y0 + 1);
        codes.forEach(function(code) {
          const covered = Object.keys(years[y0][q]).some(function(k) { return (codesOf[k] || []).indexOf(code) !== -1; });
          if (!covered) {
            out.push(coverage('C2', 'C2|' + term + '|' + code, 'No planned course in ' + term + ' has the ' + code + ' Gen Ed designation.',
              'No ' + code + ' course this quarter', code, term));
          }
        });
      });
    });
    return out;
  }

  // ---------- Linked courses (L1, L2) ----------

  /* The prefix as written, keyed by the prefix with spaces removed (BIOA -> BIO A). */
  function prefixMap(prefixes) {
    const m = {};
    prefixes.forEach(function(p) { m[String(p.prefix || p).replace(/\s+/g, '').toUpperCase()] = String(p.prefix || p); });
    return m;
  }

  /**
   * When a section's Joint/Withered cell names a course with one of our prefixes, that course should be planned in
   * the same quarter of the same year (L1) and start at the same time (L2). A "No wither/Joint b/w" cell gives no L2
   * (noWitherNote). Sections need quarter, y0, prefix, number, joint, start and label.
   */
  function linkedCourses(sections, prefixes) {
    const out = [];
    if (!prefixes || !prefixes.length) return out;
    const pat = new RegExp('\\b(' + prefixes.map(function(p) {
      return String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
    }).join('|') + ')\\s*(\\d{3})(?!\\d)\\b', 'gi');
    const compact = prefixMap(prefixes);
    // One index per academic year, across every planning sheet, so a partner in another prefix's sheet is found.
    const byYear = {};
    sections.forEach(function(c) {
      const index = byYear[c.y0] = byYear[c.y0] || {};
      const k = c.quarter + '|' + c.prefix + ' ' + c.number;
      if (c.number) (index[k] = index[k] || []).push(c);
    });
    sections.forEach(function(c) {
      const index = byYear[c.y0];
      const self = c.prefix + ' ' + c.number;
      const jt = String(c.joint || '');
      const anyStart = noWitherNote(jt);   // no L2 for a "No wither/Joint b/w" cell; L1 still applies
      const year = c.quarter === 'AU' ? c.y0 : c.y0 + 1;
      let m;
      pat.lastIndex = 0;
      while ((m = pat.exec(jt)) !== null) {
        const partner = compact[m[1].replace(/\s+/g, '').toUpperCase()] + ' ' + m[2];
        if (partner === self) continue;
        const hits = index[c.quarter + '|' + partner];
        if (!hits) {
          out.push(result('L1', 'think', c.quarter + ' ' + year, c.label, c.label + ' names ' + partner + ' as a linked course, but ' + partner + ' is not planned in the same quarter.',
            ruleInfo('L1').name, partner, [c], partner));
        } else if (c.start !== null && !anyStart) {
          const partnerStarts = hits.map(function(h) { return h.start; }).filter(function(s) { return s !== null; });
          if (partnerStarts.length && partnerStarts.indexOf(c.start) === -1) {
            out.push(result('L2', 'must', c.quarter + ' ' + year, c.label, c.label + ' starts at ' + clock(c.start) + ', but its linked course ' + partner + ' starts at ' + partnerStarts.map(clock).join(' or ') + '.',
              ruleInfo('L2').name, partner, [c], partner));
          }
        }
      }
    });
    return out;
  }

  // ---------- Repeats (S2, S3) ----------

  /**
   * A course (prefix and three-digit number) planned in two quarters in a row (SP to the next AU counts), or in two
   * academic years in a row: one result per course per quarter however many sections it has, on its first section.
   */
  function repeats(sections) {
    const quarterNumber = { AU: 1, WI: 2, SP: 3 };
    const out = [];
    const offered = {};   // course -> [{ ord, y0, q }]
    const first = [];     // the first section of each course in each quarter
    const seen = {};
    sections.forEach(function(c) {
      const k = c.prefix && /^\d{3}$/.test(c.number) ? c.prefix + ' ' + c.number : '';
      if (!k || !quarterNumber.hasOwnProperty(c.quarter)) return;
      const ord = c.y0 * 3 + quarterNumber[c.quarter] - 1;
      (offered[k] = offered[k] || []).push({ ord: ord, y0: c.y0, q: c.quarter });
      const once = k + '|' + ord;
      if (!seen[once]) { seen[once] = true; first.push({ c: c, k: k, ord: ord, y0: c.y0 }); }
    });
    const label = function(o) { return o.q + ' ' + (o.q === 'AU' ? o.y0 : o.y0 + 1); };
    const yearName = function(y0) { return y0 + '-' + String(y0 + 1).slice(-2); };
    const uniq = function(list) { return list.filter(function(x, i) { return list.indexOf(x) === i; }); };
    first.forEach(function(f) {
      const term = label({ q: f.c.quarter, y0: f.y0 });
      const near = uniq(offered[f.k].filter(function(o) { return Math.abs(o.ord - f.ord) === 1; }).map(label));
      if (near.length) {
        out.push(result('S2', 'think', term, f.c.label, f.k + ' is planned in ' + term + ' and also in ' + near.join(' and ') + '.',
          ruleInfo('S2').name, near.join(', '), [f.c], term));
      }
      const years = uniq(offered[f.k].filter(function(o) { return Math.abs(o.y0 - f.y0) === 1; }).map(function(o) { return yearName(o.y0); }));
      if (years.length) {
        out.push(result('S3', 'think', term, f.c.label, f.k + ' is planned in ' + yearName(f.y0) + ' and also in ' + years.join(' and ') + '.',
          ruleInfo('S3').name, years.join(', '), [f.c], term));
      }
    });
    return out;
  }

  // ---------- Sequence across years (S1, S4, S5) ----------

  /* Time Schedule quarter ids: AU and calendar year 2026 -> AUT2026; planTerm turns AUT2026 back into "AU 2026". */
  function tsQuarter(q, year) { return { AU: 'AUT', WI: 'WIN', SP: 'SPR' }[q] + year; }
  function planTerm(qid) { return { AUT: 'AU', WIN: 'WI', SPR: 'SP' }[qid.slice(0, 3)] + ' ' + qid.slice(3); }

  /* Time Schedule Viz's order of quarters (flTime): WIN 2026 = 2026, SPR = 2026.25, AUT = 2026.75. */
  function quarterTime(qid) { return parseInt(qid.slice(3), 10) + { WIN: 0, SPR: 0.25, SUM: 0.5, AUT: 0.75 }[qid.slice(0, 3)]; }

  /* The academic year of a quarter, named by the calendar year of its Spring (Time Schedule Viz's rotAY): AUT2026 -> 2027. */
  function springYear(qid) { const y = parseInt(qid.slice(3), 10); return qid.slice(0, 3) === 'AUT' ? y + 1 : y; }

  /* 2027 -> "2026-27". */
  function yearLabel(a) { return (a - 1) + '-' + String(a).slice(2); }

  /* The Autumn, Winter and Spring quarters of the academic years first to last (Spring years), in order. */
  function awsQuarters(first, last) {
    const out = [];
    for (let a = first; a <= last; a++) out.push('AUT' + (a - 1), 'WIN' + a, 'SPR' + a);
    return out;
  }

  /* The n Autumn, Winter or Spring quarters before qid, earliest first. */
  function awsBefore(qid, n) {
    const a = springYear(qid);
    return awsQuarters(a - Math.ceil(n / 3) - 1, a).filter(function(q) { return quarterTime(q) < quarterTime(qid); }).slice(-n);
  }

  /* "AU 2026, WI 2027 or SP 2027". */
  function listTerms(qids, last) {
    const t = qids.map(planTerm);
    return t.length > 1 ? t.slice(0, -1).join(', ') + ' ' + last + ' ' + t[t.length - 1] : t.join('');
  }

  /* The text after "Prerequisite:" in a catalog description, up to "Offered:"; "" when there is none. */
  function prerequisiteText(description) {
    const m = String(description == null ? '' : description).match(/Prerequisite:\s*(.*?)\s*(?:Offered:|$)/i);
    return m ? m[1].replace(/\.$/, '') : '';
  }

  /* The courses a prerequisite's text names, [{ at, key }]: "ANTH/LING 203" is ANTH 203 and LING 203. */
  function namedCourses(text) {
    const re = /([A-Z][A-Z&]*(?: [A-Z]{1,2})?(?:\/[A-Z][A-Z&]*(?: [A-Z]{1,2})?)*)\s+(\d{3})\b/g, found = [];
    let m;
    while ((m = re.exec(text)) !== null) {
      const number = m[2], at = m.index;
      m[1].split('/').forEach(function(p) { found.push({ at: at, key: p.replace(/\s+/g, '').toUpperCase() + ' ' + number }); });
    }
    return found;
  }

  /**
   * How a course (key, "BIOA 201") counts toward a prerequisite's text: 'named' when the text names it, alone or as one
   * choice; 'level' when only a level phrase covers it ("one 200-level ANTH course", "a 100- 200-level ANTH course");
   * else ''. Unlike prerequisiteParts, no part is left out, since this shows a link and flags nothing.
   */
  function countsToward(key, text) {
    if (namedCourses(text).some(function(f) { return f.key === key; })) return 'named';
    const re = /(?:([1-5])00-?\s+)?([1-5])00[- ]level\s+([A-Z][A-Z&]*(?: [A-Z]{1,2})?)\s+course\b/g, k = key.split(' ');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m[3].replace(/\s+/g, '') === k[0] && (m[1] === k[1].charAt(0) || m[2] === k[1].charAt(0))) return 'level';
    }
    return '';
  }

  /**
   * The parts of a catalog prerequisite that S1 checks, each a list of alternatives (course keys, "BIOA 201"): "LING 200;
   * either LING 201 or ANTH 203" has two parts. As Time Schedule Viz reads them: parts are split at ";" and "and"; a
   * part is left out when it names another way in ("permission of instructor", "graduate standing" and others in the
   * word list below) or a course without one of our prefixes ("either BIO A 201 or BIOL 180": the other department may
   * offer its course, so S1 never flags the part). One addition (Ben, 13 December 2026): "one 200-level ARCHY course"
   * or "any 200 level ARCHY course" is the alternative "ARCHY 2xx", met by any 200-level ARCHY course.
   */
  function prerequisiteParts(text, prefixes) {
    const ours = prefixMap(prefixes || []);
    return String(text || '').split(/;|\band\b/).map(function(part) {
      const found = [];
      // Level phrases first, blanked out so that the word list below does not see "level" and "course" in them.
      part = part.replace(/\b(?:[Oo]ne|[Aa]ny|[Aa])\s+([1-5])00[- ]level\s+([A-Z][A-Z&]*(?: [A-Z]{1,2})?)\s+course\b/g, function(all, digit, prefix, at) {
        found.push({ at: at, key: prefix.replace(/\s+/g, '').toUpperCase() + ' ' + digit + 'xx' });
        return all.replace(/./g, ' ');
      });
      if (/permission|level|standing|equivalent|placement|score|major|consent|minimum|grade|concurrent|instructor|course(?!s?\s+[A-Z])/i.test(part)) return null;
      namedCourses(part).forEach(function(f) { found.push(f); });
      const keys = found.sort(function(a, b) { return a.at - b.at; }).map(function(f) { return f.key; });
      if (!keys.length || keys.some(function(k) { return !ours.hasOwnProperty(k.split(' ')[0]); })) return null;
      return keys.filter(function(k, i) { return keys.indexOf(k) === i; });
    }).filter(Boolean);
  }

  /* Whether a prerequisite alternative was offered in a quarter: a course key, or "ARCHY 2xx" for any 200-level ARCHY course. */
  function alternativeOffered(offer, key, qid) {
    const level = key.match(/^(\S+) (\d)xx$/);
    if (!level) return offer.offered(key, qid);
    return offer.keys().some(function(k) {
      const p = k.split(' ');
      return p[0] === level[1] && /^\d{3}$/.test(p[1]) && p[1].charAt(0) === level[2] && offer.offered(k, qid);
    });
  }

  /**
   * The planning tabs that were read. settings.planYears is a list of first calendar years (every prefix's sheet has
   * those tabs) or { prefix: [years] } (a sheet can lack a tab, and Data Check skips a tab it cannot read); without it,
   * the years of each prefix's planned rows. covers(prefix, y0) takes a prefix written without spaces ("BIOA");
   * years lists every year with a tab, in order.
   */
  function planTabs(planned, settings) {
    const tabs = {}, years = {};
    const add = function(p, y) { const k = String(p).replace(/\s+/g, '').toUpperCase(); (tabs[k] = tabs[k] || {})[Number(y)] = true; years[Number(y)] = true; };
    const given = settings.planYears;
    if (Array.isArray(given)) Object.keys(prefixMap(settings.prefixes || [])).forEach(function(p) { given.forEach(function(y) { add(p, y); }); });
    else if (given && typeof given === 'object') Object.keys(given).forEach(function(p) { (given[p] || []).forEach(function(y) { add(p, y); }); });
    else planned.forEach(function(c) { if (c.prefix) add(c.prefix, academicY0(c)); });
    return {
      covers: function(p, y0) { return !!(tabs[p] && tabs[p][y0]); },
      years: Object.keys(years).map(Number).sort(function(a, b) { return a - b; })
    };
  }

  /**
   * Which courses were offered in which Autumn, Winter and Spring quarters. A year with a planning tab for the course's
   * prefix (planTabs) is read from the plan: a row with a three-digit number counts, and so do the courses its
   * Joint/Withered cell names. An earlier year is read from the Time Schedule history: a course is offered in a quarter
   * when its lecture sections had students enrolled, as in Time Schedule Viz. settings.history: { rows: Course history
   * rows [Quarter, Course ID, Lecture sections, Enrolled, Limit], reads: History reads rows [Quarter, Prefix, Read on,
   * Courses] }. A quarter is known for a prefix when its planning tab was read or the history read it. Course keys and
   * prefixes are written without spaces ("BIOA 201").
   */
  function offerings(planned, settings) {
    const tabs = planTabs(planned, settings);
    const plan = {}, hist = {}, read = {}, keys = {};
    planned.forEach(function(c) {
      const number = String(c.number == null ? '' : c.number).trim();
      if (!/^\d{3}$/.test(number) || ['AU', 'WI', 'SP'].indexOf(c.quarter) === -1) return;
      const y0 = academicY0(c);
      if (!tabs.covers(String(c.prefix).replace(/\s+/g, '').toUpperCase(), y0)) return;
      const qid = tsQuarter(c.quarter, c.quarter === 'AU' ? y0 : y0 + 1);
      [courseKey(c.prefix + ' ' + number)].concat(Object.keys(jointCourseKeys(c.joint))).forEach(function(k) {
        (plan[qid] = plan[qid] || {})[k] = true;
        keys[k] = true;
      });
    });
    const history = settings.history || {};
    const qidOf = function(v) { const q = String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase(); return /^(AUT|WIN|SPR)\d{4}$/.test(q) ? q : ''; };
    (history.reads || []).forEach(function(r) {
      const q = qidOf(r[0]), p = String(r[1] == null ? '' : r[1]).replace(/\s+/g, '').toUpperCase();
      if (q && p) read[q + '|' + p] = true;
    });
    (history.rows || []).forEach(function(r) {
      const q = qidOf(r[0]), k = courseKey(r[1]);
      if (!q || !/^\S+ \d{3}$/.test(k) || !(Number(r[3]) > 0)) return;
      (hist[q] = hist[q] || {})[k] = true;
      keys[k] = true;
    });
    const planCovers = function(prefix, qid) { return tabs.covers(prefix, springYear(qid) - 1); };
    return {
      known: function(prefix, qid) { return planCovers(prefix, qid) || read[qid + '|' + prefix] === true; },
      offered: function(key, qid) { const src = planCovers(key.split(' ')[0], qid) ? plan : hist; return !!(src[qid] && src[qid][key]); },
      keys: function() { return Object.keys(keys); }
    };
  }

  /* S1, for every planned course of our prefixes in a year with a planning tab. */
  function prerequisiteChecks(planned, settings, offer, show) {
    const out = [];
    const ours = prefixMap(settings.prefixes || []);
    const text = {};
    (settings.genEdRows || []).forEach(function(r) { if (r[0]) text[courseKey(r[0])] = prerequisiteText(r[3]); });
    const tabs = planTabs(planned, settings);
    const groups = [], index = {};
    planned.forEach(function(c) {
      const number = String(c.number == null ? '' : c.number).trim();
      if (!/^\d{3}$/.test(number) || ['AU', 'WI', 'SP'].indexOf(c.quarter) === -1) return;
      const y0 = academicY0(c), k = courseKey(c.prefix + ' ' + number);
      if (!ours.hasOwnProperty(k.split(' ')[0]) || !tabs.covers(k.split(' ')[0], y0)) return;
      const qid = tsQuarter(c.quarter, c.quarter === 'AU' ? y0 : y0 + 1);
      const g = index[qid + '|' + k] || (index[qid + '|' + k] = groups[groups.push({ qid: qid, key: k, ids: [] }) - 1]);
      if (c.id !== undefined) g.ids.push(c.id);
    });
    groups.forEach(function(g) {
      const parts = prerequisiteParts(text[g.key], settings.prefixes);
      if (!parts.length) return;
      const before = awsBefore(g.qid, 3), term = planTerm(g.qid), name = show(g.key);
      const unknown = {}, gaps = [];
      parts.forEach(function(part) {
        if (part.some(function(k) { return before.some(function(q) { return offer.known(k.split(' ')[0], q) && alternativeOffered(offer, k, q); }); })) return;
        const missing = before.filter(function(q) { return part.some(function(k) { return !offer.known(k.split(' ')[0], q); }); });
        if (missing.length) missing.forEach(function(q) { unknown[q] = true; });
        else gaps.push(part.map(show).join(' or '));
      });
      if (gaps.length) {
        out.push({ key: 'S1|' + term + '|' + name, rule: 'S1', level: 'think', quarter: term, subject: name,
          message: name + ' in ' + term + ': no course offered in ' + listTerms(before, 'or') + ' meets ' + (gaps.length > 1 ? 'its prerequisites ' + gaps.join('; ') : 'its prerequisite ' + gaps[0]) + '.',
          detail: 'Prerequisite not offered in the three quarters before', value: gaps.join('; '), sections: g.ids, fixes: [] });
      } else if (Object.keys(unknown).length) {
        const qs = before.filter(function(q) { return unknown[q]; });
        out.push({ key: 'S1|' + term + '|' + name + '|not checked', rule: 'S1', level: 'think', quarter: term, subject: name,
          message: 'The prerequisite of ' + name + ' in ' + term + ' was not checked, because ' + listTerms(qs, 'and') + (qs.length > 1 ? ' are in no planning tab and have' : ' is in no planning tab and has') + ' not been read from the Time Schedule.',
          detail: 'Not checked: no plan or Time Schedule history for ' + listTerms(qs, 'and'), value: '', sections: g.ids, fixes: [] });
      }
    });
    return out;
  }

  /**
   * The rotation calendar of Time Schedule Viz (rotBuild), with the plan's Spring quarter in place of its selected
   * quarter: the eight academic years ending with the plan year (planY0, a first calendar year). Courses: the catalog
   * courses of our prefixes and every course offered in those years, below the 500 level, without numbers ending in 99
   * or "Honors" in the catalog title. Returns { a0, quarters, ready: { prefix: true|false }, courses: { key: { years,
   * quarters, max, cycle, exp, status } } }; status is 'now' (offered in the plan year), 'over' (expected by the plan
   * year or earlier, and not offered), 'later', or 'none' (no regular cycle).
   */
  function rotation(offer, settings, planY0) {
    const a0 = planY0 + 1, quarters = awsQuarters(a0 - 7, a0);
    const ours = prefixMap(settings.prefixes || []);
    const ready = {};
    Object.keys(ours).forEach(function(p) { ready[p] = quarters.every(function(q) { return offer.known(p, q); }); });
    const title = {}, keys = {};
    (settings.genEdRows || []).forEach(function(r) { if (r[0]) { const k = courseKey(r[0]); title[k] = String(r[4] == null ? '' : r[4]); keys[k] = true; } });
    offer.keys().forEach(function(k) { if (quarters.some(function(q) { return offer.offered(k, q); })) keys[k] = true; });
    const courses = {};
    Object.keys(keys).sort().forEach(function(k) {
      const p = k.split(' ')[0], n = k.split(' ')[1];
      if (!ours.hasOwnProperty(p) || !(Number(n) < 500) || /99$/.test(n) || /HONORS/i.test(title[k] || '')) return;
      const qs = quarters.filter(function(q) { return offer.offered(k, q); });
      const years = qs.map(springYear).filter(function(y, i, a) { return a.indexOf(y) === i; });
      const gaps = years.slice(1).map(function(y, i) { return y - years[i]; });
      let max = null, cycle;
      if (years.length >= 3) {
        const mx = Math.max.apply(null, gaps), mn = Math.min.apply(null, gaps);
        if (mx === 1) { max = 1; cycle = 'Every year'; }
        else if (mx - mn <= 1) { max = mx; cycle = 'Every ' + (mn === mx ? mx : mn + ' to ' + mx) + ' years'; }
        else cycle = 'Irregular';
      } else cycle = years.length === 2 ? 'Two years only' : years.length === 1 ? 'One year only' : 'Not offered in these years';
      const last = years[years.length - 1];
      let status = 'none', exp = null;
      if (max) {
        exp = last + max;
        status = last === a0 ? 'now' : exp <= a0 ? 'over' : 'later';
      }
      courses[k] = { years: years, quarters: qs, max: max, cycle: cycle, exp: exp, status: status };
    });
    return { a0: a0, quarters: quarters, ready: ready, courses: courses };
  }

  /* S4 and S5 for the plan year, from the rotation calendar. */
  function rotationChecks(rot, settings, show) {
    const out = [];
    const plan = yearLabel(rot.a0);
    const catalog = {};
    (settings.genEdRows || []).forEach(function(r) { if (r[0]) catalog[courseKey(r[0])] = true; });
    const notReady = Object.keys(rot.ready).filter(function(p) { return !rot.ready[p]; });
    if (notReady.length) {
      const names = notReady.map(show);
      const who = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
      [['S4', 'Rotation'], ['S5', 'Courses not offered for three years']].forEach(function(x) {
        out.push({ key: x[0] + '|' + plan + '|not checked', rule: x[0], level: 'think', quarter: plan, subject: who,
          message: x[1] + ' could not be checked for ' + who + ', because some Autumn, Winter or Spring quarters from ' + planTerm(rot.quarters[0]) + ' are in no planning tab and have not been read from the Time Schedule.',
          detail: 'Not checked: Time Schedule history incomplete for ' + who, value: '', sections: [], fixes: [] });
      });
    }
    Object.keys(rot.courses).forEach(function(k) {
      const c = rot.courses[k], name = show(k);
      if (!rot.ready[k.split(' ')[0]]) return;
      if (c.status === 'over') {
        out.push({ key: 'S4|' + plan + '|' + name, rule: 'S4', level: 'think', quarter: plan, subject: name,
          message: name + ' was offered in ' + c.years.map(yearLabel).join(', ').replace(/, ([^,]*)$/, ' and $1') + ' (' + c.cycle.toLowerCase() + ') and was expected by ' + yearLabel(c.exp) + ', but it is not in the ' + plan + ' plan.',
          detail: 'Rotation overdue: expected by ' + yearLabel(c.exp), value: c.cycle, sections: [], fixes: [] });
      }
      // S5: Time Schedule Viz's "Not offered", with the plan's Spring as the selected quarter.
      if (!catalog[k]) return;
      const last = c.quarters[c.quarters.length - 1];
      if (last && quarterTime(last) > rot.a0 - 3 + 0.2) return;
      out.push({ key: 'S5|' + plan + '|' + name, rule: 'S5', level: 'think', quarter: plan, subject: name,
        message: name + ' is in the catalog but ' + (last ? 'was last offered in ' + planTerm(last) : 'has not been offered since at least ' + planTerm(rot.quarters[0])) + ', and it is not in the ' + plan + ' plan.',
        detail: 'Not offered for three years', value: last ? planTerm(last) : '', sections: [], fixes: [] });
    });
    return out;
  }

  /**
   * S1, S4 and S5. planned: every course row of the years with planning tabs (id, quarter, year or y0, prefix, number,
   * joint). settings: { prefixes, planYears (as planTabs reads it), planY0 (the year S4 and S5 look
   * from; the latest plan year by default), genEdRows (Ref_GenEd rows [Course ID, Gen Ed, W, Description, Title]),
   * history ({ rows, reads }, as offerings reads them) }.
   */
  function sequenceChecks(planned, settings) {
    const offer = offerings(planned, settings);
    const names = prefixMap(settings.prefixes || []);
    /* "BIOA 201" -> "BIO A 201", "BIOA" -> "BIO A", and "ARCHY 2xx" -> "any 200-level ARCHY course". */
    const show = function(k) {
      const parts = k.split(' '), prefix = names[parts[0]] || parts[0];
      if (/^\dxx$/.test(parts[1] || '')) return 'any ' + parts[1].charAt(0) + '00-level ' + prefix + ' course';
      return prefix + (parts[1] ? ' ' + parts[1] : '');
    };
    const years = planTabs(planned, settings).years;
    const planY0 = settings.planY0 != null ? Number(settings.planY0) : years.length ? years[years.length - 1] : NaN;
    let out = prerequisiteChecks(planned, settings, offer, show);
    if (!isNaN(planY0)) out = out.concat(rotationChecks(rotation(offer, settings, planY0), settings, show));
    return out;
  }

  /* The rotation calendar for the tests and the planner's card details. */
  function rotationCalendar(planned, settings, planY0) { return rotation(offerings(planned, settings), settings, planY0); }

  // ---------- Placements and fixes (the planner, PLAN.md step 4) ----------

  /* The days marked X, as 0 (Mon) to 4 (Fri). */
  function meetingDays(days) {
    return [0, 1, 2, 3, 4].filter(function(i) { return String((days || [])[i] == null ? '' : days[i]).trim().toUpperCase() === 'X'; });
  }

  /* The days marked X as bits (Mon 1, Tue 2 ... Fri 16): two sections share a day when their masks share a bit, the same
     test as daysOverlap. */
  function dayMask(days) {
    return meetingDays(days).reduce(function(mask, i) { return mask | (1 << i); }, 0);
  }

  /* Day cells for a list of weekdays: [0, 2, 4] -> ['X', '', 'X', '', 'X']; and its name, M/W/F. */
  function dayCells(list) { return [0, 1, 2, 3, 4].map(function(i) { return list.indexOf(i) !== -1 ? 'X' : ''; }); }
  function dayName(list) { const names = ['M', 'T', 'W', 'Th', 'F']; return list.map(function(i) { return names[i]; }).join('/'); }

  /* Every set of k weekdays, in order: k = 2 gives [0, 1], [0, 2] ... [3, 4]. */
  function daySets(k) {
    const out = [];
    (function pick(from, chosen) {
      if (chosen.length === k) { out.push(chosen); return; }
      for (let i = from; i < 5; i++) pick(i + 1, chosen.concat([i]));
    })(0, []);
    return out;
  }

  /* A section's meeting length and number of meetings: from its times and days, or else from its length and meetings
     fields (an unplaced card, or a shape chosen on the page). Null when either is unknown. */
  function shapeOf(c) {
    const length = c.start != null && c.end != null && c.end > c.start ? c.end - c.start : (c.length > 0 ? c.length : null);
    const on = meetingDays(c.days);
    const meetings = on.length || (c.meetings >= 1 && c.meetings <= 5 ? c.meetings : null);
    return length && meetings ? { length: length, meetings: meetings, days: on } : null;
  }

  /* The sections of c's term (quarter and year). */
  function termOf(c, sections) {
    return sections.filter(function(o) { return o.quarter === c.quarter && String(o.year) === String(c.year); });
  }

  /* Joint and withered partners of c: other courses in its term that it names, or that name it, in Joint/Withered. */
  function partners(c, sections) {
    const key = courseKey(c.fullName), mine = c.joint ? jointCourseKeys(c.joint) : {};
    return termOf(c, sections).filter(function(o) {
      if (o.id === c.id) return false;
      const k = courseKey(o.fullName);
      if (k === key) return false;
      return mine[k] === true || (!!o.joint && jointCourseKeys(o.joint)[key] === true);
    });
  }

  /* True when the person may change a section: settings.movable lists the planning sheets they may change (all when
     absent). A section names its sheet (the planner's sections do), or else its prefix stands for it. */
  function canMove(c, settings) {
    const m = settings && settings.movable;
    return !m || m.indexOf(c.sheet != null ? c.sheet : c.prefix) !== -1;
  }

  /* The sections that move with c: c, and its partners the person may change. */
  function movingGroup(c, sections, settings) {
    return [c].concat(partners(c, sections).filter(function(p) { return canMove(p, settings); }));
  }

  /* L2 for some sections, with the fields linkedCourses reads. */
  function termLinks(list, settings) {
    const prefixes = (settings && settings.prefixes) || [];
    if (!prefixes.length) return [];
    return linkedCourses(list.map(function(o) {
      return o.y0 != null && o.label != null ? o : Object.assign({}, o, { y0: o.y0 != null ? o.y0 : academicY0(o), label: o.label != null ? o.label : o.fullName });
    }), prefixes.map(function(p) { return String(p.prefix || p); }));
  }

  /*
   * What moving c involves, worked out once: its term, the group that moves (c and the partners the person may change),
   * the term's other sections, and the sections whose L2 a move can change (the group and its partners, which include
   * every section of each course a member names).
   */
  function moveContext(c, sections, settings) {
    const term = termOf(c, sections);
    if (!term.some(function(o) { return o.id === c.id; })) term.push(c);
    const group = movingGroup(c, term, settings);
    const inGroup = {}, isNear = {};
    group.forEach(function(g) { inGroup[g.id] = true; isNear[g.id] = true; partners(g, term).forEach(function(p) { isNear[p.id] = true; }); });
    const others = term.filter(function(o) { return !inGroup[o.id]; });
    return { term: term, group: group, others: others, masks: others.map(function(o) { return dayMask(o.days); }),
      near: term.filter(function(o) { return isNear[o.id]; }) };
  }

  /*
   * The group moved: the card (the group's first) to days, start and end, and each partner to the same start. A partner
   * keeps its own length, and takes the new days when it met on the card's days or had none; otherwise it keeps its
   * own days (L2 compares start times only, so a 110-minute partner of an 80-minute card, or one on other days, can
   * exist). A Q in a day cell stays (movedDays). Returns { id: moved section }.
   */
  function moveGroup(m, days, start, end) {
    const moved = {}, own = meetingDays(m.group[0].days).join();
    m.group.forEach(function(g, i) {
      if (i === 0) { moved[g.id] = Object.assign({}, g, { days: movedDays(g.days, days), start: start, end: end }); return; }
      const length = g.start != null && g.end != null && g.end > g.start ? g.end - g.start : end - start;
      const mine = meetingDays(g.days).join();
      moved[g.id] = Object.assign({}, g, { days: !mine || mine === own ? movedDays(g.days, days) : g.days.slice(), start: start, end: start + length });
    });
    return moved;
  }

  /* A section's day cells after a move to days: X on each of those days, and on every other day the section's own
     cell, emptied if it was X. A Q stays where it is: it marks a quiz-section day, 50 minutes, usually taught by a TA
     and not at the row's times (Ben, 14 December 2026), so moving the class does not move it. */
  function movedDays(own, days) {
    return [0, 1, 2, 3, 4].map(function(i) {
      if (String(days[i] == null ? '' : days[i]).trim().toUpperCase() === 'X') return 'X';
      const was = String((own || [])[i] == null ? '' : own[i]).trim();
      return was.toUpperCase() === 'X' ? '' : was;
    });
  }

  /* A result when moving g to days would have it meet on a day whose cell has another mark, such as Q: a planning
     sheet has one cell for each day, so the planner cannot save such a move. Null otherwise. */
  function markedDay(g, days) {
    const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const marks = [0, 1, 2, 3, 4].map(function(i) { return String((g.days || [])[i] == null ? '' : g.days[i]).trim(); });
    const hit = [0, 1, 2, 3, 4].filter(function(i) {
      return marks[i] !== '' && marks[i].toUpperCase() !== 'X' && String(days[i] == null ? '' : days[i]).trim().toUpperCase() === 'X';
    });
    if (!hit.length) return null;
    const what = hit.map(function(i) { return marks[i].toUpperCase() === 'Q' ? 'its quiz section (Q) on ' + names[i] : '"' + marks[i] + '" in its ' + names[i] + ' cell'; });
    const label = g.fullName + (g.section ? ' ' + g.section : '');
    return result('Q', 'must', g.quarter + ' ' + g.year, g.fullName,
      label + ' has ' + what.join(' and ') + ' on the planning sheet, so its class cannot meet then too.', '', '', [g], '');
  }

  /* True for a row that never meets: no days, no times, and a title marked (IS) or (PR), such as "Honors Thesis (IS)"
     or "Internship (IS, CR/NC)". The planner lists these apart from the tray (Ben, 13 December 2026). */
  function arranged(c) {
    return meetingDays(c.days).length === 0 && c.start == null && c.end == null && /\((?:IS|PR)\b/i.test(String(c.title || ''));
  }

  /*
   * The results that involve the group, with the group where moved puts it ({} for where it is): P1 and P2 for each
   * member, O1 to O5 between a member and every other section of the term and between two members (O2 only when
   * options is given), and L2 for the group and its partners. Two members can clash: ARCHY 101 and BIO A 101 that each
   * name ANTH 101, but not each other, move with ANTH 101 and are not partners of each other.
   */
  function groupResults(m, moved, settings, options) {
    const out = [];
    const pairs = catalogPairs(settings && settings.genEdRows);
    const group = m.group.map(function(g) { return moved[g.id] || g; });
    group.forEach(function(g, gi) {
      const term = g.quarter + ' ' + g.year;
      const p1 = blockSchedule(g), p2 = dayPattern(g);
      if (p1) out.push(p1);
      if (p2) out.push(p2);
      const mask = dayMask(g.days);
      m.others.forEach(function(o, i) {
        // The overlap pairChecks starts with, from the day masks worked out once: most pairs stop here.
        if (!(mask & m.masks[i]) || !timesOverlap(g.start, g.end, o.start, o.end)) return;
        pairChecks(g, o, term, options, pairs).forEach(function(r) { out.push(r); });
      });
      group.slice(gi + 1).forEach(function(o) { pairChecks(g, o, term, options, pairs).forEach(function(r) { out.push(r); }); });
    });
    termLinks(m.near.map(function(o) { return moved[o.id] || o; }), settings).forEach(function(r) { if (r.rule === 'L2') out.push(r); });
    return out;
  }

  /**
   * Every day pattern and start time section c could take in its term, keeping its meeting length and number of
   * meetings: every set of that many weekdays for one to three meetings, and its own days for four or five. Starts are
   * every 30 minutes from 8:00 while the class ends by 10:00 PM. P1 and P2 alone dim a placement, with one more reason
   * that is not a rule: a member of the group would meet on a day its row marks with Q or other text (markedDay), and
   * a planning sheet has one cell for each day. A lit placement that would break O1, O2, O4, O5 or L2 gets a marker
   * for each (settings.markers === false leaves markers out; O2 needs settings.options, the Ref_Options rows).
   * c's partners that the person may change (settings.movable) move with it. plan: { sections } or the sections.
   * Returns [{ days, label, start, end, lit, reason, blocked: [result], markers: [result], moves: [{ id, days, start,
   * end }] }] (moves: the card and the partners that move with it, as suggestFixes gives them), or [] when c's length
   * or number of meetings is unknown.
   */
  function placements(c, plan, settings) {
    const sections = (plan && plan.sections) || plan || [];
    const shape = shapeOf(c);
    if (!shape) return [];
    const patterns = shape.meetings <= 3 ? daySets(shape.meetings)
      : [shape.days.length === shape.meetings ? shape.days : [0, 1, 2, 3, 4].slice(0, shape.meetings)];
    const m = moveContext(c, sections, settings);
    const keep = { O1: true, O2: true, O4: true, O5: true, L2: true };
    const marking = !(settings && settings.markers === false);
    const options = marking ? optionIndex(settings && settings.options) : null;
    // Members with a Q or other mark in a day cell, found once: most have none, and markedDay is then never called.
    const marked = {};
    m.group.forEach(function(g) {
      marked[g.id] = (g.days || []).some(function(d) { const t = String(d == null ? '' : d).trim(); return t !== '' && t.toUpperCase() !== 'X'; });
    });
    const out = [];
    patterns.forEach(function(list) {
      const days = dayCells(list);
      for (let start = 8 * 60; start + shape.length <= 22 * 60; start += 30) {
        const end = start + shape.length;
        const moved = moveGroup(m, days, start, end);
        const blocked = [];
        m.group.forEach(function(g) {
          const p1 = blockSchedule(moved[g.id]), p2 = dayPattern(moved[g.id]), q = marked[g.id] ? markedDay(g, moved[g.id].days) : null;
          if (p1) blocked.push(p1);
          if (p2) blocked.push(p2);
          if (q) blocked.push(q);
        });
        const lit = blocked.length === 0;
        const markers = lit && marking
          ? groupResults(m, moved, settings, options).filter(function(r) { return keep[r.rule]; }) : [];
        out.push({ days: days, label: dayName(list), start: start, end: end, lit: lit,
          reason: blocked.map(function(r) { return r.message; }).join(' '), blocked: blocked, markers: markers,
          moves: m.group.map(function(g) { const x = moved[g.id]; return { id: g.id, days: x.days, start: x.start, end: x.end }; }) });
      }
    });
    return out;
  }

  /**
   * Up to three moves that fix a must-fix result about one or two sections. Each card the person may change is tried
   * at each lit placement (with its partners); a move counts when the result is gone afterwards and no must-fix result
   * that was not there before has appeared. Moves that keep the card's days come first, then the nearest start.
   * Returns [{ section, label, days, start, end, message, moves: [{ id, days, start, end }] }].
   */
  function suggestFixes(res, plan, settings) {
    const sections = (plan && plan.sections) || plan || [];
    if (!res || res.level !== 'must' || !res.sections || !res.sections.length || res.sections.length > 2) return [];
    const byId = {};
    sections.forEach(function(o) { byId[o.id] = o; });
    const cards = res.sections.map(function(id) { return byId[id]; }).filter(function(c) { return c && canMove(c, settings); });
    const options = optionIndex(settings && settings.options);
    const mustKeys = function(list) {
      const k = {};
      list.forEach(function(r) { if (r.level === 'must') k[r.key] = true; });
      return k;
    };
    const found = [];
    cards.forEach(function(card, cardIndex) {
      const m = moveContext(card, sections, settings);
      const before = mustKeys(groupResults(m, {}, settings, options));
      // A result the move checks cannot give (L1, P3, or one from an older plan) would count as cleared by every move.
      if (!before[res.key]) return;
      const own = meetingDays(card.days).join(',');
      placements(card, m.term, Object.assign({}, settings, { markers: false })).forEach(function(p) {
        if (!p.lit || (p.start === card.start && p.days.join() === card.days.join())) return;
        const moved = moveGroup(m, p.days, p.start, p.end);
        const after = mustKeys(groupResults(m, moved, settings, options));
        if (after[res.key]) return;
        if (Object.keys(after).some(function(k) { return !before[k]; })) return;
        found.push({ card: card, cardIndex: cardIndex, p: p, group: m.group.map(function(g) { return moved[g.id]; }),
          rank: [meetingDays(p.days).join(',') === own ? 0 : 1, Math.abs(p.start - (card.start == null ? p.start : card.start)), p.start, cardIndex] });
      });
    });
    found.sort(function(a, b) {
      for (let i = 0; i < a.rank.length; i++) if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i];
      return 0;
    });
    return found.slice(0, 3).map(function(f) {
      return { section: f.card.id, label: f.p.label, days: f.p.days, start: f.p.start, end: f.p.end,
        message: 'Move ' + f.card.fullName + ' to ' + f.p.label + ' at ' + clock(f.p.start) + '.',
        moves: f.group.map(function(g) { return { id: g.id, days: g.days, start: g.start, end: g.end }; }) };
    });
  }

  // ---------- Dismissed notes (PLAN.md, step 6, "Sixth Part") ----------

  /* Notes about the whole department (Ben, 17 December 2026): only the script's owner dismisses them. Each is named by
     its key, which has its quarter or plan year, and has no fingerprint: it stays dismissed until its plan year ends. */
  const DEPARTMENT_NOTES = ['P3', 'C1', 'C2'];

  /* The notes that stay dismissed until their plan year ends: those, and S4 and S5, which are about a catalog course that
     is not in the plan, so there is no section to compare. The editors of that course's sheet dismiss S4 and S5. */
  const YEAR_NOTES = DEPARTMENT_NOTES.concat(['S4', 'S5']);

  /* A section as a dismissal names it: quarter, year, prefix, number and section ("AU 2027 ARCHY 450 A"), which last
     when rows are sorted, added or removed. The planner, the Conflict Report and Data Check write some of these
     differently (a number 450 or "450", a quarter "au"), so each is written one way here. */
  function noteCourseName(c) {
    const text = function(x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); };
    return [text(c.quarter).toUpperCase(), text(c.year).replace(/\.0$/, ''), text(c.prefix).toUpperCase(),
      text(c.number).replace(/\.0$/, ''), text(c.section).toUpperCase()].filter(String).join(' ');
  }

  /**
   * What a dismissal of rule result r records, and whether r can be dismissed. byId: section id -> section, for the
   * sections r names. Returns { name, fingerprint, sheets, department, why }:
   *   name: the rule and the names of its courses (noteCourseName, sorted), and for L1 the course the cell names; for a
   *     department note, its key;
   *   fingerprint: for each course, what the rule reads of it (Ben, 17 December 2026: days, times and rooms for every
   *     note, and seats for O3; also, as the rule reads them, whether each room is only requested for O4 and the
   *     linked-course cell for L1); for S1, which reads no day, time or room, the prerequisites not offered; '' for a
   *     note that lasts the year (YEAR_NOTES), which is named by its key;
   *   sheets: the planning sheets of its courses (a section's sheet; '' where the caller's sections have none); for S4 and
   *     S5, the course's prefix, which is its sheet's label;
   *   department: whether only the script's owner may dismiss it;
   *   why: '' when it can be dismissed, else a sentence saying why not.
   */
  function noteOf(r, byId) {
    const department = DEPARTMENT_NOTES.indexOf(r.rule) !== -1, allYear = YEAR_NOTES.indexOf(r.rule) !== -1;
    const courses = (r.sections || []).map(function(id) { return byId[id]; });
    const threeDigits = function(c) { return !!c && /^\d{3}$/.test(String(c.number == null ? '' : c.number).trim().replace(/\.0$/, '')); };
    const why = r.level !== 'think' ? 'Only a think-about-it note can be dismissed.'
      : /\|(not checked|no core)$/.test(r.key) ? 'A note that says something was not checked cannot be dismissed.'
      : !allYear && (!courses.length || !courses.every(threeDigits)) ? 'This note names a course without a three-digit number, so it cannot be dismissed.'
      : '';
    const sheets = [];
    courses.forEach(function(c) { if (c && c.sheet && sheets.indexOf(c.sheet) === -1) sheets.push(c.sheet); });
    sheets.sort();
    if (allYear && !department) sheets.push(String(r.subject || '').replace(/ \d{3}$/, ''));
    if (allYear) return { name: r.key, fingerprint: '', sheets: sheets, department: department, why: why };
    const named = courses.filter(Boolean).map(function(c) { return { c: c, name: noteCourseName(c) }; })
      .sort(function(a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    const clean = function(x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().toUpperCase(); };
    const minutes = function(m) { return typeof m === 'number' && isFinite(m) ? String(m) : ''; };
    const fingerprint = r.rule === 'S1' ? named.map(function(x) { return x.name; }).join(' ; ') + ' | ' + clean(r.value) : named.map(function(x) {
      const c = x.c, days = [];
      for (let i = 0; i < 5; i++) days.push(clean(c.days && c.days[i]));
      const parts = [x.name, days.join(','), minutes(c.start), minutes(c.end), (c.rooms || []).map(clean).sort().join('+')];
      if (r.rule === 'O3') parts.push(typeof c.seats === 'number' && isFinite(c.seats) ? String(c.seats) : '');
      if (r.rule === 'O4') parts.push(c.roomRequested ? 'requested' : 'assigned');
      if (r.rule === 'L1') parts.push(clean(c.joint));
      return parts.join(' | ');
    }).join(' ; ');
    const name = [r.rule].concat(named.map(function(x) { return x.name; })).concat(r.rule === 'L1' ? [String(r.value == null ? '' : r.value)] : []).join(' | ');
    return { name: name, fingerprint: fingerprint, sheets: sheets, department: false, why: why };
  }

  /* The dismissal that applies to rule result r, from records [{ note, fingerprint, at, ... }] (rows of the Planner
     notes tab not brought back): when r can be dismissed, the newest record with r's name and, unless r is a department
     note, r's fingerprint. Any such record counts, not only the newest with r's name: two rows can share a name (the
     section letter A copied onto two sections, as in the golden fixture's 2025-26 ARCHY tab), and dismissing one note
     must not bring the other back. Returns { note: noteOf(r), record (or null), before (when no record applies, the
     newest with r's name, or null) }. */
  function dismissalOf(r, byId, records) {
    const note = noteOf(r, byId);
    // The Planner notes tab is read with each cell's outer spaces trimmed, and a fingerprint ends in a space when the
    // last course has no room, so both texts are compared trimmed.
    const trim = function(x) { return String(x == null ? '' : x).trim(); };
    const newer = function(a, b) { return !b || (Number(a.at) || 0) > (Number(b.at) || 0); };
    let named = null, applies = null;
    (records || []).forEach(function(d) {
      if (!d || trim(d.note) !== trim(note.name)) return;
      if (newer(d, named)) named = d;
      if (!note.why && (note.department || trim(d.fingerprint) === trim(note.fingerprint)) && newer(d, applies)) applies = d;
    });
    return { note: note, record: applies, before: applies ? null : named };
  }

  return {
    noteOf: noteOf, dismissalOf: dismissalOf, noteCourseName: noteCourseName, departmentNotes: DEPARTMENT_NOTES.slice(), yearNotes: YEAR_NOTES.slice(),
    scheduleChecks: scheduleChecks, coverageChecks: coverageChecks, linkedCourses: linkedCourses, repeats: repeats,
    sequenceChecks: sequenceChecks, rotationCalendar: rotationCalendar, prerequisiteParts: prerequisiteParts, prerequisiteText: prerequisiteText, countsToward: countsToward,
    // Copies, so a caller cannot change the remembered results.
    optionIndex: optionIndex, instructorNames: function(cell) { return instructorNames(cell).slice(); },
    blockSchedule: blockSchedule, dayPattern: dayPattern, dayPatternProblem: dayPatternProblem, hourDistribution: hourDistribution, hourLoad: hourLoad, termHourLoad: termHourLoad,
    meetTogether: meetTogether, courseKey: courseKey, jointCourseKeys: function(joint) { return Object.assign({}, jointCourseKeys(joint)); }, daysOverlap: daysOverlap, timesOverlap: timesOverlap,
    formatMinutes: formatMinutes, clock: clock, levelOf: levelOf, ruleInfo: ruleInfo,
    partners: partners, placements: placements, suggestFixes: suggestFixes, pairChecks: pairChecks, arranged: arranged,
    meetingDays: meetingDays, shapeOf: shapeOf, dayName: dayName
  };
}

/* The engine, made once per server run. */
let rulesCache_ = null;
function rules_() { return rulesCache_ || (rulesCache_ = planRules_()); }
