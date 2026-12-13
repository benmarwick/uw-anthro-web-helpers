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
 * Ids are row positions for now, so they change when rows are added; the planner needs ids that last (PLAN.md, step 6).
 * A rule result is:
 *   { key, rule, level: 'must' | 'think', quarter, subject, message, detail, value, sections: [ids], fixes: [] }
 * key names the result across runs (for dismissals); subject names the courses; message is one plain sentence;
 * detail and value are the text the Conflict Report and Data Check have always shown. Fixes come with the planner.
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

  /* Canonical course key with prefix spaces removed so "BIO A 482" and "BIOA 482" match. */
  function courseKey(s) {
    const m = String(s || '').toUpperCase().trim().match(/^([A-Z][A-Z&\s]*?)\s*(\d{3})(?!\d)/);
    return m ? m[1].replace(/\s+/g, '') + ' ' + m[2] : String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  }

  /* Course keys mentioned in a Joint/Withered cell, matched on whole prefixes (so "A 301" does not match inside "BIO A 301"). */
  function jointCourseKeys(joint) {
    const keys = {};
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

  /* True when two sections are meant to meet at the same time: two sections of the same course (ANTH 203 A and
     ANTH 203 B), or a joint/withered pair where either names the other in its Joint/Withered cell. */
  function meetTogether(c1, c2) {
    const key1 = courseKey(c1.fullName), key2 = courseKey(c2.fullName);
    if (key1 === key2) return true;
    if (c1.joint && jointCourseKeys(c1.joint)[key2]) return true;
    if (c2.joint && jointCourseKeys(c2.joint)[key1]) return true;
    return false;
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
   * sections in non-general-assignment rooms, which the policy exempts.
   */
  function hourDistribution(courses) {
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const groups = [];
    courses.forEach(function(c) {
      if (c.start === null || c.end === null || c.end <= c.start) return;
      const g = groups.filter(function(g) {
        return g.start === c.start && g.end === c.end && g.days.join() === c.days.join() &&
          g.members.some(function(m) { return meetTogether(m, c); });
      })[0];
      if (g) g.members.push(c);
      else groups.push({ start: c.start, end: c.end, days: c.days.map(function(d) { return String(d == null ? '' : d).trim().toUpperCase(); }), members: [c] });
    });
    const slots = {};   // "Mon 10:30" -> { minutes, names }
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
    const totalHours = total / 60;
    const cap = Math.ceil(Math.max(totalHours, 50) * 0.12);
    const out = [];
    Object.keys(slots).forEach(function(key) {
      const hours = slots[key].minutes / 60;
      if (hours > cap + 1e-9) {
        out.push({ slot: key, ids: slots[key].ids, courses: slots[key].names.join(', '), hours: hours, totalHours: totalHours, cap: cap,
          detail: key + ' hour: ' + Math.round(hours * 10) / 10 + ' of ' + Math.round(totalHours * 10) / 10 +
            ' weekly hours; the limit is ' + cap + ' (12%, at least 50 hours assumed). Classes in non-general-assignment rooms are not counted.' });
      }
    });
    return out;
  }

  // ---------- Results ----------

  function result(rule, level, quarter, subject, message, detail, value, sections, keyExtra) {
    const ids = sections.map(function(c) { return c.id; });
    return { key: [rule].concat(ids.slice().sort()).concat(keyExtra ? [keyExtra] : []).join('|'), rule: rule, level: level, quarter: quarter,
      subject: subject, message: message, detail: detail, value: value, sections: ids, fixes: [] };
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
    const unnamed = ['tba', 'tbd', 'tbn', 'staff', 'to be announced', 'none'];
    return String(cell == null ? '' : cell).split(/[\/,;&+]|\band\b/i)
      .map(function(n) { return n.replace(/\./g, '').replace(/\s+/g, ' ').trim().toLowerCase(); })
      .filter(function(n, i, all) { return n && unnamed.indexOf(n) === -1 && all.indexOf(n) === i; });
  }

  /**
   * The Conflict Report's checks, and the planner's checks on one term at a time, in this order: for each section P1
   * then P2; then for each term, every pair that meets at the same time, O1 to O5; then P3 for each term.
   * settings: { options: Ref_Options rows }. Sections that meet together (sections of one course, joint or withered
   * partners) are never compared with each other. Rooms are sections' `rooms` (["DEN 403"]); instructors their
   * `instructor` cell.
   */
  function scheduleChecks(sections, settings) {
    const out = [];
    const options = optionIndex(settings && settings.options);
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
          const c1 = q[i], c2 = q[j];
          if (meetTogether(c1, c2)) continue;
          if (!(daysOverlap(c1.days, c2.days) && timesOverlap(c1.start, c1.end, c2.start, c2.end))) continue;
          const l1 = levelOf(c1.number), l2 = levelOf(c2.number);
          const pair = c1.fullName + ' & ' + c2.fullName;
          const both = c1.fullName + ' and ' + c2.fullName;
          // O1: 200-level courses in different sub-disciplines.
          if (l1 === 200 && l2 === 200 && c1.prefix !== c2.prefix) {
            out.push(result('O1', 'think', t.term, pair, both + ' meet at the same time, and both are 200-level courses in different sub-disciplines.',
              'Scheduled at the same time/days', '', [c1, c2], ''));
          }
          // O2: upper-division courses that are both Core or Reqd courses of one major option.
          if (options && (l1 === 300 || l1 === 400) && (l2 === 300 || l2 === 400)) {
            const shared = sharedOptions(options, c1, c2);
            if (shared.length) {
              const named = shared.join(', ') + (shared.length > 1 ? ' options' : ' option');
              out.push(result('O2', 'think', t.term, pair, both + ' meet at the same time, and both are required in the ' + named + '.',
                'Potential student schedule conflict: both are Core or Reqd in the ' + named, shared.join(', '), [c1, c2], ''));
            }
          }
          // O3: large courses (100 seats or more each).
          if (c1.seats != null && c2.seats != null && c1.seats >= 100 && c2.seats >= 100) {
            out.push(result('O3', 'think', t.term, pair, both + ' meet at the same time, and each has 100 or more seats.',
              'Both have 100 or more seats (' + c1.seats + ' and ' + c2.seats + ')', '', [c1, c2], ''));
          }
          // O4: the same room. Must-fix when both rooms are assigned; think-about-it when either is only requested.
          const rooms = (c1.rooms || []).filter(function(r) { return (c2.rooms || []).indexOf(r) !== -1; });
          if (rooms.length) {
            const asked = [c1, c2].filter(function(c) { return c.roomRequested; });
            const where = rooms.join(' and ');
            if (!asked.length) {
              out.push(result('O4', 'must', t.term, pair, both + ' are both in ' + where + ' at the same time.',
                'Same room: ' + rooms.join(', '), rooms.join(', '), [c1, c2], ''));
            } else {
              out.push(result('O4', 'think', t.term, pair, asked.length === 2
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
            out.push(result('O5', 'must', t.term, pair, both + ' have the same instructor, ' + who + ', at the same time.',
              'Same instructor: ' + who, who, [c1, c2], ''));
          }
        }
      }
    });
    terms.forEach(function(t) {
      hourDistribution(t.sections.filter(function(c) { return !c.exempt; })).forEach(function(p) {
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
        out.push(coverage('C1', 'C1|' + option + '|no core', 'The ' + option + ' option has no Core courses in the Ref_Options tab, so its requirements were not checked.',
          'Not checked: no Core courses listed', option, ''));
        return;
      }
      order.forEach(function(y0) {
        core[option].forEach(function(k) {
          if (!years[y0].all[k]) {
            out.push(coverage('C1', 'C1|' + yearName(y0) + '|' + option + '|' + k, k + ', a Core course of the ' + option + ' option, is not planned in ' + yearName(y0) + '.',
              'Core course of the ' + option + ' option not planned this year', k, yearName(y0)));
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
   * the same quarter of the same year (L1) and start at the same time (L2). Sections need quarter, y0, prefix,
   * number, joint, start and label.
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
      const year = c.quarter === 'AU' ? c.y0 : c.y0 + 1;
      let m;
      pat.lastIndex = 0;
      while ((m = pat.exec(jt)) !== null) {
        const partner = compact[m[1].replace(/\s+/g, '').toUpperCase()] + ' ' + m[2];
        if (partner === self) continue;
        const hits = index[c.quarter + '|' + partner];
        if (!hits) {
          out.push(result('L1', 'think', c.quarter + ' ' + year, c.label, c.label + ' names ' + partner + ' as a linked course, but ' + partner + ' is not planned in the same quarter.',
            'Linked course not planned in this quarter', partner, [c], partner));
        } else if (c.start !== null) {
          const partnerStarts = hits.map(function(h) { return h.start; }).filter(function(s) { return s !== null; });
          if (partnerStarts.length && partnerStarts.indexOf(c.start) === -1) {
            out.push(result('L2', 'must', c.quarter + ' ' + year, c.label, c.label + ' starts at ' + clock(c.start) + ', but its linked course ' + partner + ' starts at ' + partnerStarts.map(clock).join(' or ') + '.',
              'Linked course starts at a different time', partner, [c], partner));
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
          'Also planned the quarter before or after', near.join(', '), [f.c], term));
      }
      const years = uniq(offered[f.k].filter(function(o) { return Math.abs(o.y0 - f.y0) === 1; }).map(function(o) { return yearName(o.y0); }));
      if (years.length) {
        out.push(result('S3', 'think', term, f.c.label, f.k + ' is planned in ' + yearName(f.y0) + ' and also in ' + years.join(' and ') + '.',
          'Also planned the academic year before or after', years.join(', '), [f.c], term));
      }
    });
    return out;
  }

  return {
    scheduleChecks: scheduleChecks, coverageChecks: coverageChecks, linkedCourses: linkedCourses, repeats: repeats,
    optionIndex: optionIndex, instructorNames: instructorNames,
    blockSchedule: blockSchedule, dayPattern: dayPattern, dayPatternProblem: dayPatternProblem, hourDistribution: hourDistribution,
    meetTogether: meetTogether, courseKey: courseKey, jointCourseKeys: jointCourseKeys, daysOverlap: daysOverlap, timesOverlap: timesOverlap,
    formatMinutes: formatMinutes, clock: clock, levelOf: levelOf
  };
}

/* The engine, made once per server run. */
let rulesCache_ = null;
function rules_() { return rulesCache_ || (rulesCache_ = planRules_()); }
