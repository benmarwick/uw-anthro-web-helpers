/**
 * The planner grid's view (course-planner/PLAN.md, step 4, "The screen" and "What a tap does"): what the page shows
 * and what a tap does, as pure functions that the page and the tests share. Like planRules_, everything is inside one
 * function, which the page receives as JSON text (Planner.gs) and calls with the engine: planView_(planRules_()). It
 * uses no Apps Script service and no page document, and changes none of its arguments.
 *
 * A card is a section of the focus sheet's plan-year tab. The view writes nothing to a sheet; the page saves each change
 * through Planner.gs (step 6). History is a list of steps, each { label, changes: [{ id, before, after }] },
 * { label, added: card } or { label, removed: card, index }, so Undo and Redo apply a step backwards or forwards.
 */
function planView_(E) {
  const QUARTERS = ['AU', 'WI', 'SP'];
  const QUARTER_NAMES = { AU: 'Autumn', WI: 'Winter', SP: 'Spring' };
  const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  /* The shapes offered for a course with no length or days (PLAN.md): 50 minutes three times a week, 80 twice, 110
     twice and 170 once. */
  const SHAPES = [{ length: 50, meetings: 3 }, { length: 80, meetings: 2 }, { length: 110, meetings: 2 }, { length: 170, meetings: 1 }];
  /* Short names for the markers on a lit slot (question 5): the clash a move there would make. O2 names its options
     (markerText). */
  const MARKER_NAMES = { O1: 'another 200-level course', O4: 'room in use', O5: 'instructor busy', L2: 'linked course apart' };
  /* Ref_Options flags, strongest first: a course that is Core and Reqd in one option counts as Core there. */
  const ROLES = ['Core', 'Reqd', 'Aprvd'];

  function compareText(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function copy(o) {
    const out = {};
    Object.keys(o).forEach(function(k) { out[k] = Array.isArray(o[k]) ? o[k].slice() : o[k]; });
    return out;
  }
  function count(n, what) { return n + ' ' + what; }

  /* 8:30 AM, 1:30 PM. */
  function timeLabel(m) {
    const h = Math.floor(m / 60);
    return ((h % 12) || 12) + ':' + String(m % 60).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
  }

  /* The plan year's three terms: AU in its first calendar year, WI and SP in the second. [] when the year is unknown. */
  function terms(plan) {
    if (!plan || plan.y0 == null) return [];
    return QUARTERS.map(function(q) {
      const year = String(q === 'AU' ? plan.y0 : plan.y0 + 1);
      return { quarter: q, year: year, term: q + ' ' + year, label: QUARTER_NAMES[q] + ' ' + year };
    });
  }

  /* A card's level, for its colour: 100 to 400 from the number's first digit (2xx counts as 200), 500 for 500 and
     above (graduate courses share the grey), 0 when the number starts with no digit from 1 to 9. */
  function level(c) {
    const m = String(c.number == null ? '' : c.number).match(/^\s*([1-9])/);
    return m ? Math.min(Number(m[1]), 5) * 100 : 0;
  }

  /* True when a card can be drawn: days marked X, and a start before its end. */
  function isPlaced(c) {
    return E.meetingDays(c.days).length > 0 && c.start != null && c.end != null && c.end > c.start;
  }

  /* Why a card is in the tray, in a few words. */
  function trayReason(c) {
    const days = E.meetingDays(c.days).length > 0;
    if (!days && c.start == null) return 'No days or times yet.';
    if (!days) return 'No days yet.';
    if (c.start == null) return 'No start time yet.';
    if (c.end == null) return 'No end time yet.';
    return 'Its end time is not after its start time.';
  }

  /* The focus sheet's plan-year cards. */
  function mine(plan, c) { return c.sheet === plan.focus && c.tab === plan.year; }

  /**
   * The cards of quarter q: grid (placed), tray (waiting for a time) and noMeeting (independent study and practicum
   * rows, which never meet: E.arranged). other has, for the whole year, rows whose quarter is not AU, WI or SP, with
   * the reason, so that no row goes missing from the page.
   */
  function sortCards(plan, sections, q) {
    const out = { grid: [], tray: [], noMeeting: [], other: [] };
    sections.forEach(function(c) {
      if (!mine(plan, c)) return;
      if (QUARTERS.indexOf(c.quarter) === -1) {
        out.other.push({ card: c, reason: c.quarter ? 'Its quarter, ' + c.quarter + ', is not AU, WI or SP.' : 'It has no quarter.' });
        return;
      }
      if (c.quarter !== q) return;
      if (E.arranged(c)) out.noMeeting.push(c);
      else if (isPlaced(c)) out.grid.push(c);
      else out.tray.push(c);
    });
    const byName = function(a, b) { return compareText(a.fullName + ' ' + a.section, b.fullName + ' ' + b.section) || compareText(a.id, b.id); };
    out.tray.sort(byName);
    out.noMeeting.sort(byName);
    out.grid.sort(function(a, b) { return a.start - b.start || byName(a, b); });
    return out;
  }

  /**
   * The other sheets' 200-level sections of quarter q in the plan year that have days and times (PLAN.md, step 7). The
   * page draws them as read-only bars in a strip at the right of each day column, beside the focus sheet's cards, since
   * O1 notes 200-level courses of different sub-disciplines that meet at the same time. The level is O1's (E.levelOf). A
   * row that never meets (E.arranged) has no days, so isPlaced leaves it out. Sorted by start, then by name.
   */
  function outlines(plan, sections, q) {
    return sections.filter(function(c) {
      return c.sheet !== plan.focus && c.tab === plan.year && c.quarter === q && E.levelOf(c.number) === 200 && isPlaced(c);
    }).sort(function(a, b) {
      return a.start - b.start || compareText(a.fullName + ' ' + a.section, b.fullName + ' ' + b.section) || compareText(a.id, b.id);
    });
  }

  /* The width of one lane of the outline strip, in px: room for a name written sideways (PLAN.md, step 7, "Ben's
     choice"). */
  const STRIP_LANE = 20;

  /* The width of the hour-load meter at the left of each day column, in px (PLAN.md, step 7): 2 px of margin, a 6 px
     bar and 2 px between it and the cards. */
  const METER_LANE = 10;

  /* The strip at the right of each day column, Monday to Friday, in px, from boxes(outlines): none on a day with no
     outline, else 4 px of margin and one lane for each outline at the day's busiest time (24 px for one, 44 for two at
     once, 64 for three). Ben chose on 20 December 2026 to widen the strip so every name fits, and to leave it out on a
     day with nothing in it. */
  function strips(outlineBoxes) {
    const most = [0, 0, 0, 0, 0];
    (outlineBoxes || []).forEach(function(b) { most[b.day] = Math.max(most[b.day], b.lanes); });
    return most.map(function(n) { return n ? 4 + STRIP_LANE * n : 0; });
  }

  /* The grid's time range in minutes: 8:00 AM to 6:00 PM, widened by whole half hours to fit every card. */
  function range(cards) {
    let from = 480, to = 1080;
    cards.forEach(function(c) {
      from = Math.min(from, Math.floor(c.start / 30) * 30);
      to = Math.max(to, Math.ceil(c.end / 30) * 30);
    });
    return { from: Math.max(0, from), to: Math.min(1440, to) };
  }

  /**
   * One box for each day a card meets, with its lane: cards that overlap on a day sit side by side, each 1/lanes of
   * the column wide. A cluster is a run of boxes that overlap, directly or through others; every box in a cluster has
   * the cluster's number of lanes, and takes the first lane free at its start.
   */
  function boxes(cards) {
    const out = [];
    [0, 1, 2, 3, 4].forEach(function(day) {
      const list = cards.filter(function(c) { return E.meetingDays(c.days).indexOf(day) !== -1; })
        .sort(function(a, b) { return a.start - b.start || b.end - a.end || compareText(a.id, b.id); });
      let cluster = [], ends = [], clusterEnd = -1;
      const close = function() {
        cluster.forEach(function(b) { b.lanes = ends.length; out.push(b); });
        cluster = []; ends = []; clusterEnd = -1;
      };
      list.forEach(function(c) {
        if (cluster.length && c.start >= clusterEnd) close();
        let lane = -1;
        for (let i = 0; i < ends.length && lane === -1; i++) if (ends[i] <= c.start) lane = i;
        if (lane === -1) { lane = ends.length; ends.push(c.end); } else ends[lane] = c.end;
        cluster.push({ id: c.id, day: day, start: c.start, end: c.end, lane: lane, lanes: 0 });
        clusterEnd = Math.max(clusterEnd, c.end);
      });
      close();
    });
    return out;
  }

  /* The days a card takes when nothing else says: its own days when it has as many as it meets and P2 allows them (an
     exempt room, a start from 2:30, or a pattern the policy names; card optional); else T/Th for two meetings with 250
     or more seats, M/W for two, M/W/F for three, Monday for one, and Mon to Thu or Mon to Fri for four or five (as
     placements does). */
  function defaultPattern(shape, card) {
    const seats = card && card.seats != null ? card.seats : null;
    const allowed = !card || card.exempt || (card.start != null && card.start >= 870) ||
      !E.dayPatternProblem([0, 1, 2, 3, 4].map(function(i) { return shape.days.indexOf(i) !== -1 ? 'X' : ''; }), seats);
    if (shape.days.length === shape.meetings && allowed) return shape.days.slice();
    if (shape.meetings === 2 && seats !== null && seats >= 250) return [1, 3];
    return { 1: [0], 2: [0, 2], 3: [0, 2, 4], 4: [0, 1, 2, 3], 5: [0, 1, 2, 3, 4] }[shape.meetings];
  }

  /**
   * The days a card goes to when a grid cell on day (0 Mon to 4 Fri) is tapped (PLAN.md, "What a tap does"). chosen
   * (the days picked with the panel's day-pattern buttons; the card's own days until one is pressed) wins when it has
   * the day. Otherwise two meetings go to M/W from Mon or Wed, T/Th from Tue or Thu, and W/F from Fri; three meetings
   * to M/W/F; one meeting to the day tapped; four or five meetings keep their days (defaultPattern). Null when the card
   * would then not meet on that day: the grid draws no cell there.
   */
  function tapPattern(shape, day, chosen) {
    let days;
    if (chosen && chosen.length === shape.meetings && chosen.indexOf(day) !== -1) days = chosen.slice();
    else if (shape.meetings === 1) days = [day];
    else if (shape.meetings === 2) days = day === 1 || day === 3 ? [1, 3] : day === 4 ? [2, 4] : [0, 2];
    else if (shape.meetings === 3) days = [0, 2, 4];
    else days = defaultPattern(shape);
    return days.indexOf(day) !== -1 ? days : null;
  }

  function daysKey(list) { return list.join(','); }

  /**
   * The grid cells for a held card, from its placements (E.placements): one for each day and start where a tap would
   * move it, within the grid's range span. state is lit (a tap moves the card to placement), dim (a tap only says
   * why: placement.reason) or here (where the card is now). The panel's Move to list has every placement, including
   * those outside the range.
   */
  function cells(card, places, chosen, span) {
    const shape = E.shapeOf(card);
    if (!shape) return [];
    const index = {};
    places.forEach(function(p) { index[daysKey(E.meetingDays(p.days)) + '@' + p.start] = p; });
    const own = daysKey(E.meetingDays(card.days));
    const out = [];
    [0, 1, 2, 3, 4].forEach(function(day) {
      const days = tapPattern(shape, day, chosen);
      if (!days) return;
      for (let start = span.from; start < span.to; start += 30) {
        const p = index[daysKey(days) + '@' + start];
        if (!p) continue;
        const here = daysKey(days) === own && start === card.start;
        out.push({ day: day, start: start, state: here ? 'here' : p.lit ? 'lit' : 'dim', placement: p });
      }
    });
    return out;
  }

  /* The day-pattern buttons for a card meeting one to three times: every set of days placements tries, in its order,
     with how many lit starts each has. A card meeting four or five times keeps its days, so it has none. */
  function patterns(shape, places) {
    if (!shape || shape.meetings > 3) return [];
    const order = [], lit = {};
    places.forEach(function(p) {
      const k = daysKey(E.meetingDays(p.days));
      if (!(k in lit)) { order.push(E.meetingDays(p.days)); lit[k] = 0; }
      if (p.lit) lit[k]++;
    });
    return order.map(function(list) { return { days: list, label: E.dayName(list), lit: lit[daysKey(list)] }; });
  }

  /* The panel's Move to list: the lit placements on the chosen days, in start order, leaving out where the card is. */
  function moveTo(card, places, chosen) {
    const want = daysKey(chosen), own = daysKey(E.meetingDays(card.days));
    return places.filter(function(p) {
      return p.lit && daysKey(E.meetingDays(p.days)) === want && !(want === own && p.start === card.start);
    });
  }

  /* The markers on a placement as short names, each rule once: "room in use, instructor busy". O2 names the options
     (its result's value): "another required course in ASCI". */
  function markerText(p) {
    const seen = {}, order = [], options = [];
    (p.markers || []).forEach(function(r) {
      if (r.rule === 'O2') String(r.value || '').split(',').forEach(function(o) { o = o.trim(); if (o && options.indexOf(o) === -1) options.push(o); });
      if (seen[r.rule]) return;
      seen[r.rule] = true;
      order.push(r.rule);
    });
    return order.map(function(rule) {
      if (rule === 'O2') return 'another required course in ' + (options.length ? options.join(', ') : 'an option');
      return MARKER_NAMES[rule] || rule;
    }).join(', ');
  }

  /* "M/W/F 10:30 AM to 11:20 AM". */
  function slotLabel(days, start, end) {
    return E.dayName(E.meetingDays(days)) + ' ' + timeLabel(start) + (end != null ? ' to ' + timeLabel(end) : '');
  }

  // ---------- Typed times and dragging (PLAN.md, step 6, "Fourth Part") ----------

  /* The words for weekdays a typed time may start with, longest first, so "th" is read as Thursday before "t" as
     Tuesday: the UW Time Schedule's letters (M, T, W, Th, F), Tu, and the three-letter names. */
  const DAY_WORDS = [['thurs', 3], ['thur', 3], ['tues', 1], ['thu', 3], ['tue', 1], ['mon', 0], ['wed', 2], ['fri', 4],
    ['th', 3], ['tu', 1], ['m', 0], ['t', 1], ['w', 2], ['f', 4]];

  /**
   * A typed day and time, read forgivingly: "TTh 10:30", "T/Th 10.30", "tu th 1030", "10:30" (no days), "1:30-2:50".
   * Without AM or PM, 7:00 to 12:59 is morning or noon and 1:00 to 6:59 afternoon, as the UW Time Schedule writes times
   * (and Time Schedule Viz reads them); from 13:00 on, a 24-hour time. An end time without AM or PM is the first such
   * time after the start; when only the end has AM or PM ("700-920P"), the start is the latest time with its digits
   * before the end. Returns { days: [0..4] or null, start, end (or null), bare (the start had no AM or PM and no end
   * fixed it) }, or { error: 'empty' | 'days' | 'time' | 'order' }.
   */
  function readTime(text) {
    const s = String(text == null ? '' : text).toLowerCase().replace(/([ap])\.\s?m\.?/g, '$1m').trim();
    if (!s) return { error: 'empty' };
    const at = s.search(/\d/);
    if (at === -1) return { error: 'time' };
    const dayText = s.slice(0, at).replace(/[\s\/,&+]+/g, '');
    let days = null;
    if (dayText) {
      days = [];
      for (let i = 0; i < dayText.length;) {
        const w = DAY_WORDS.filter(function(x) { return dayText.indexOf(x[0], i) === i; })[0];
        if (!w) return { error: 'days' };
        if (days.indexOf(w[1]) === -1) days.push(w[1]);
        i += w[0].length;
      }
      days.sort(function(a, b) { return a - b; });
    }
    const m = s.slice(at).match(/^(\d{1,2})(?:[:.\s]?(\d{2}))?\s*(am|pm|a|p)?\s*(?:(?:-|\u2013|to)\s*(\d{1,2})(?:[:.\s]?(\d{2}))?\s*(am|pm|a|p)?)?$/);
    if (!m) return { error: 'time' };
    const sh = Number(m[1]), sm = m[2] == null ? 0 : Number(m[2]), ss = m[3] ? m[3].charAt(0) : '';
    const hasEnd = m[4] != null, eh = hasEnd ? Number(m[4]) : 0, em = m[5] == null ? 0 : Number(m[5]), es = m[6] ? m[6].charAt(0) : '';
    if (sh > 23 || sm > 59 || eh > 23 || em > 59) return { error: 'time' };
    // With AM or PM: the hour must be 1 to 12.
    function marked(h, min, suffix) {
      if (h < 1 || h > 12) return null;
      return (h % 12) * 60 + min + (suffix === 'p' ? 720 : 0);
    }
    let start = null, end = null, bare = false;
    if (ss) { start = marked(sh, sm, ss); if (start == null) return { error: 'time' }; }
    if (hasEnd && es) { end = marked(eh, em, es); if (end == null) return { error: 'time' }; }
    else if (hasEnd && eh >= 13) end = eh * 60 + em;
    if (start == null) {
      if (sh >= 13 || sh === 0) start = sh * 60 + sm;
      else if (end != null) { const morning = (sh % 12) * 60 + sm; start = morning + 720 < end ? morning + 720 : morning; }
      else { start = (sh >= 1 && sh <= 6 ? sh + 12 : sh) * 60 + sm; bare = true; }
    }
    if (hasEnd && end == null) { end = (eh % 12) * 60 + em; while (end <= start) end += 720; }
    if (end != null && end <= start) return { error: 'order' };
    return { days: days, start: start, end: end, bare: bare };
  }

  function timesText(n) { return n === 1 ? 'once a week' : n === 2 ? 'twice a week' : n + ' times a week'; }

  /**
   * What a typed day and time does for card, a section with a length and days: places are its placements
   * (E.placements) and chosen the days picked with the panel's buttons, used when no days are typed. Returns
   * { state: 'lit', placement } to move it, { state: 'dim', placement, message } (the reason, as for a tap),
   * { state: 'here', placement, message } when it is there already, or { state: 'error', message }.
   */
  function typedPlace(card, places, chosen, text) {
    const who = card.fullName + (card.section ? ' ' + card.section : '');
    const example = ', such as TTh 10:30, or a time alone, such as 1:30.';
    const t = readTime(text);
    if (t.error === 'empty') return { state: 'error', message: 'Type a day and time' + example };
    if (t.error === 'days') return { state: 'error', message: 'The days could not be read: write them as M, T, W, Th and F' + example };
    if (t.error === 'order') return { state: 'error', message: 'The end time comes before the start.' };
    if (t.error) return { state: 'error', message: 'The time could not be read: write it as 10:30, 10.30 or 1030, with the days first' + example };
    const shape = E.shapeOf(card);
    if (!shape) return { state: 'error', message: who + ' has no length or days yet: choose how it meets first.' };
    if (t.end != null && t.end - t.start !== shape.length) {
      return { state: 'error', message: who + ' meets for ' + shape.length + ' minutes, so a ' + timeLabel(t.start) + ' start ends at ' + timeLabel(t.start + shape.length) + '.' };
    }
    if (t.days && t.days.length !== shape.meetings && shape.meetings <= 3) {
      const sample = shape.days.length === shape.meetings ? shape.days : defaultPattern(shape, card);
      return { state: 'error', message: who + ' meets ' + timesText(shape.meetings) + ', so type ' + (shape.meetings === 1 ? 'one day' : shape.meetings + ' days') +
        ', such as ' + E.dayName(sample) + ' ' + timeLabel(t.start) + '.' };
    }
    const days = t.days || (chosen && chosen.length === shape.meetings ? chosen : shape.days);
    const key = daysKey(days);
    const p = (places || []).filter(function(x) { return daysKey(E.meetingDays(x.days)) === key && x.start === t.start; })[0];
    if (!p) {
      if (shape.meetings > 3 && key !== daysKey(shape.days)) {
        return { state: 'error', message: who + ' meets ' + timesText(shape.meetings) + ', so it keeps its days (' + E.dayName(shape.days) + ').' };
      }
      if (t.bare && t.start >= 420 && t.start < 480) {
        const pm = t.start + 720;
        return { state: 'error', message: timeLabel(t.start) + ' is before the first start the planner offers, 8:00 AM. For an evening class, type ' +
          timeLabel(pm) + ' or ' + Math.floor(t.start / 60) + String(t.start % 60).padStart(2, '0') + 'P.' };
      }
      return { state: 'error', message: 'The planner offers starts on the hour and the half hour, from 8:00 AM, ending by 10:00 PM, so ' + who +
        ' cannot start at ' + timeLabel(t.start) + '.' };
    }
    if (key === daysKey(E.meetingDays(card.days)) && p.start === card.start) {
      return { state: 'here', placement: p, message: who + ' already meets ' + slotLabel(p.days, p.start, p.end) + '.' };
    }
    if (!p.lit) return { state: 'dim', placement: p, message: slotLabel(p.days, p.start) + ' is not allowed. ' + p.reason };
    return { state: 'lit', placement: p };
  }

  /* The day and start under the pointer while a card is dragged. cols: each day column's box on the screen, Mon to
     Fri ({ left, right, top }); span: the grid's range. The card's top is dy px above the pointer; at 2 px a minute,
     its start is rounded to the nearest half hour. Null when the pointer is over no column. */
  function dropAt(cols, span, x, y, dy) {
    for (let day = 0; day < cols.length; day++) {
      const c = cols[day];
      if (!c || x < c.left || x >= c.right) continue;
      return { day: day, start: span.from + Math.round((y - (dy || 0) - c.top) / 2 / 30) * 30 };
    }
    return null;
  }

  // ---------- History ----------

  function byId(sections) {
    const map = {};
    sections.forEach(function(c) { map[c.id] = c; });
    return map;
  }
  function pick(c, fields) {
    const o = {};
    fields.forEach(function(k) { o[k] = c[k] === undefined ? null : Array.isArray(c[k]) ? c[k].slice() : c[k]; });
    return o;
  }

  /* A step that moves cards, from a placement's or a fix's moves ([{ id, days, start, end }]). */
  function moveStep(sections, moves, label) {
    const map = byId(sections);
    return { label: label, changes: moves.filter(function(m) { return map[m.id]; }).map(function(m) {
      return { id: m.id, before: pick(map[m.id], ['days', 'start', 'end']), after: { days: m.days.slice(), start: m.start, end: m.end } };
    }) };
  }

  /* A step that gives a card a length and a number of meetings (one of SHAPES). */
  function shapeStep(c, shape, label) {
    return { label: label, changes: [{ id: c.id, before: pick(c, ['length', 'meetings']), after: { length: shape.length, meetings: shape.meetings } }] };
  }

  /* A step that adds a card (a new course, or a removed card put back). */
  function addStep(card, label) { return { label: label, added: copy(card) }; }

  /* A step made of several steps (Use all's adds), which Undo and Redo take as one: applied in order, taken back in
     reverse. Its parts are plain steps. */
  function groupStep(steps, label) { return { label: label, steps: steps.slice() }; }

  /* A step's plain steps: a group's parts, or the step alone. */
  function stepParts(step) { return step.steps ? step.steps : [step]; }

  /* A step that removes a card from the plan (Ben, 13 December 2026: removing must be obvious). Undo puts it back in
     the same place in the list. Its partners stay; L1 then says what they name is not planned. */
  function removeStep(sections, id, label) {
    let index = -1;
    sections.forEach(function(c, i) { if (c.id === id) index = i; });
    return index === -1 ? null : { label: label, removed: copy(sections[index]), index: index };
  }

  /* A step that sends a placed card back to the tray: no meeting days or times, keeping its length and number of
     meetings so it can be placed again. A Q (quiz-section day) stays, as in a move. */
  function trayStep(c, label) {
    const shape = E.shapeOf(c), on = E.meetingDays(c.days);
    return { label: label, changes: [{ id: c.id, before: pick(c, ['days', 'start', 'end', 'length', 'meetings']),
      after: { days: [0, 1, 2, 3, 4].map(function(i) { return on.indexOf(i) !== -1 ? '' : String((c.days || [])[i] == null ? '' : c.days[i]).trim(); }),
        start: null, end: null, length: shape ? shape.length : null, meetings: shape ? shape.meetings : null } }] };
  }

  /* The cards removed in this session and not put back, from the history: each card as it was when last removed, in
     the order first removed. */
  function removedCards(history, sections) {
    const here = byId(sections), last = {}, order = [];
    history.past.forEach(function(g) {
      stepParts(g).forEach(function(s) {
        if (!s.removed) return;
        if (!(s.removed.id in last)) order.push(s.removed.id);
        last[s.removed.id] = s.removed;
      });
    });
    return order.filter(function(id) { return !here[id]; }).map(function(id) { return copy(last[id]); });
  }

  /* The sections with a step applied (side 'after') or taken back ('before'). */
  function applyStep(sections, step, side) {
    if (step.steps) {
      const parts = side === 'after' ? step.steps : step.steps.slice().reverse();
      return parts.reduce(function(now, s) { return applyStep(now, s, side); }, sections);
    }
    if (step.added) {
      return side === 'after' ? sections.concat([copy(step.added)]) : sections.filter(function(c) { return c.id !== step.added.id; });
    }
    if (step.removed) {
      if (side === 'after') return sections.filter(function(c) { return c.id !== step.removed.id; });
      const out = sections.slice();
      out.splice(Math.min(step.index, out.length), 0, copy(step.removed));
      return out;
    }
    const patch = {};
    step.changes.forEach(function(ch) { patch[ch.id] = ch[side]; });
    return sections.map(function(c) { return patch[c.id] ? Object.assign({}, c, copy(patch[c.id])) : c; });
  }

  /* History is { past: [step], future: [step] }. record adds a step and clears Redo; undo and redo return
     { history, sections, step }, or null when there is nothing to undo or redo. */
  function record(history, step) { return { past: history.past.concat([step]), future: [] }; }
  function undo(history, sections) {
    if (!history.past.length) return null;
    const step = history.past[history.past.length - 1];
    return { history: { past: history.past.slice(0, -1), future: [step].concat(history.future) }, sections: applyStep(sections, step, 'before'), step: step };
  }
  function redo(history, sections) {
    if (!history.future.length) return null;
    const step = history.future[0];
    return { history: { past: history.past.concat([step]), future: history.future.slice(1) }, sections: applyStep(sections, step, 'after'), step: step };
  }

  /* The cards a step moved on sheets the grid does not draw, as "ANTH 469 A (ANTH sheet)": the status line names them. */
  function offSheet(plan, sections, step) {
    const map = byId(sections);
    return (step.changes || []).map(function(ch) { return map[ch.id]; }).filter(function(c) { return c && c.sheet !== plan.focus; })
      .map(function(c) { return c.fullName + (c.section ? ' ' + c.section : '') + ' (' + c.sheet + ' sheet)'; });
  }

  // ---------- Rules panel and status line ----------

  /* The schedule checks (P1 to P3, O1 to O5) and linked-course checks (L1, L2) on the sections of every sheet in term
     (one of terms(plan)). */
  function termChecks(plan, sections, term) {
    const inTerm = termSections(sections, term);
    const s = plan.settings || {};
    // S1 looks at the three quarters before, so it reads every row of the plan. The courses it could not check are listed
    // once for the year (yearSequence).
    const s1 = E.sequenceChecks(sections, s).filter(function(r) { return r.rule === 'S1' && r.quarter === term.term && !/\|not checked$/.test(r.key); });
    return E.scheduleChecks(inTerm, s).concat(E.linkedCourses(inTerm, s.prefixes || []), s1);
  }

  /* The sections of every sheet in a term (one of terms(plan)), which the rules check. */
  function termSections(sections, term) {
    return sections.filter(function(c) { return c.quarter === term.quarter && String(c.year) === term.year; });
  }

  /**
   * The hour-load meter (PLAN.md, step 7): P3's count for a term, from every sheet's sections as termChecks reads them.
   * { totalHours, cap, hours }, hours being the 50 hours of the week, Monday 8:30 AM first (termHourLoad in Rules.gs).
   * An hour is over exactly when termChecks has a P3 note for it.
   */
  function hourMeter(plan, sections, term) {
    return E.termHourLoad(termSections(sections, term), plan.settings || {});
  }

  /**
   * The words for one hour of the meter (h, one of hourMeter's hours; meter, its result), for the details box: { head,
   * lines }, each line [class name or null, text]. focusCard: whether a card of the focus sheet meets in the hour, which
   * is when the Rules list shows the hour's P3 note.
   */
  function hourText(meter, h, focus, focusCard) {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const lines = [[null, tenths(h.hours) + ' class ' + (h.hours === 1 ? 'hour' : 'hours') + ' of the quarter\u2019s ' + tenths(meter.totalHours) +
      ' weekly class hours. The limit is ' + meter.cap + ' an hour: 12% of the weekly hours, with at least 50 assumed.']];
    if (h.over) lines.push(['think-text', 'Over the limit (rule P3).' + (focusCard ? '' : ' No ' + focus + ' card meets in this hour, so the Rules list has no note for it.')]);
    lines.push([null, h.courses ? 'Classes: ' + h.courses + '.' : 'No class meets in this hour.']);
    lines.push(['muted', 'Counted as rule P3 counts: the classes of every sheet, each with the 10 minutes of passing time after it, sections that meet together once, and none in rooms the policy exempts.']);
    return { head: days[h.day] + ', ' + timeLabel(h.start) + ' to ' + timeLabel(h.start + 60), lines: lines };
  }

  /* 2.5 for 2.5, 2 for 2.0, 18.8 for 18.83: hours to one decimal place, as rule P3's notes give them. */
  function tenths(x) { return String(Math.round(x * 10) / 10); }

  /**
   * The rule results for a term (one of terms(plan)): termChecks, keeping those that name a card of the focus sheet and
   * those that name no card (such as "O2 not checked"). Must-fix first, then by rule.
   */
  function results(plan, sections, term) {
    const ids = {};
    sections.forEach(function(c) { if (mine(plan, c)) ids[c.id] = true; });
    return termChecks(plan, sections, term)
      .filter(function(r) { return !r.sections.length || r.sections.some(function(id) { return ids[id]; }); })
      .sort(function(a, b) { return (a.level === 'must' ? 0 : 1) - (b.level === 'must' ? 0 : 1) || compareText(a.rule, b.rule) || compareText(a.message, b.message); });
  }

  /**
   * Dismissed notes (PLAN.md, step 6, "Sixth Part"): the results list split by the dismissals records ([{ note,
   * fingerprint, at, ... }], from getPlannerData and the page's own dismissals). open: the results no dismissal applies
   * to, in their order; dismissed: [{ result, note, record }] for the others (dismissalOf in Rules.gs); notes: by
   * result key, { note, before }, before being the newest dismissal of a note that came back, or null. A dismissal with
   * the name and fingerprint of a note in the list belongs to that note, so it is never another note's before: two
   * sections with one name and letter give two notes with one name, and the page offers to end a before.
   */
  function splitNotes(list, sections, records) {
    const byId = {};
    sections.forEach(function(c) { byId[c.id] = c; });
    const all = records || [];
    const trim = function(x) { return String(x == null ? '' : x).trim(); };
    const shown = {};
    const found = list.map(function(r) {
      const d = E.dismissalOf(r, byId, all);
      shown[trim(d.note.name) + '\n' + trim(d.note.fingerprint)] = true;
      return d;
    });
    const older = all.filter(function(x) { return x && !shown[trim(x.note) + '\n' + trim(x.fingerprint)]; });
    const out = { open: [], dismissed: [], notes: {} };
    list.forEach(function(r, i) {
      const d = found[i];
      out.notes[r.key] = { note: d.note, before: d.record ? null : E.dismissalOf(r, byId, older).before };
      if (d.record) out.dismissed.push({ result: r, note: d.note, record: d.record });
      else out.open.push(r);
    });
    return out;
  }

  /**
   * The dismissals in force that no note uses (Ben, 19 December 2026): records that splits (splitNotes of every quarter,
   * of C1, and of S4 and S5) neither applies to a note nor gives a note as its before. Such a dismissal was made for the courses as
   * they were then, and applies again if they return, so the page offers to end it. Only those of the focus sheet (or
   * of no sheet, as C1) count, and only those of term (one of terms(plan)), or of no quarter the plan has (C1, S4 and S5
   * name their year), which show in every quarter. The planner shows no C2 note, so it makes no C2 dismissal. A note the focus
   * sheet's list leaves out uses a dismissal too: a P3 note of an hour that had cards of two sheets names only the other
   * sheet's cards once the focus sheet's card leaves that hour, and its dismissal still applies on that sheet's page.
   * So when any record is left, the term's checks of every sheet (termChecks; sections: all the plan's) are split as
   * well. That split covers the quarters' splits in term, which only save the work when every dismissal is in use;
   * C1's split and that of S4 and S5 are needed.
   */
  function waitingDismissals(plan, sections, records, splits, term) {
    const used = {};
    const use = function(s) {
      (s.dismissed || []).forEach(function(x) { if (x && x.record) used[x.record.id] = true; });
      Object.keys(s.notes || {}).forEach(function(k) { const b = s.notes[k] && s.notes[k].before; if (b) used[b.id] = true; });
    };
    (splits || []).forEach(use);
    const trim = function(x) { return String(x == null ? '' : x).trim(); };
    const known = terms(plan).map(function(t) { return t.term; });
    const left = (records || []).filter(function(d) {
      if (!d || used[d.id]) return false;
      const sheets = trim(d.sheets).split(',').map(trim).filter(String);
      if (sheets.length && sheets.indexOf(plan.focus) === -1) return false;
      const q = trim(d.quarter);
      return q === term.term || known.indexOf(q) === -1;
    });
    if (!left.length) return left;
    const all = sections || [];
    use(splitNotes(termChecks(plan, all, term), all, records));
    return left.filter(function(d) { return !used[d.id]; });
  }

  /* Whether access lets its person dismiss, or bring back, a note: noteOf's department and sheets, or a dismissal's
     rule and sheets ("ANTH, ARCHY"). The same rule as plannerMayDismiss_ in Planner.gs. */
  function mayDismiss(access, department, sheets) {
    if (!access || !access.editor) return false;
    if (department) return !!access.isScriptUser;
    const list = Array.isArray(sheets) ? sheets : String(sheets || '').split(',').map(function(x) { return x.trim(); }).filter(String);
    return list.some(function(x) { return (access.sheets || []).indexOf(x) !== -1; });
  }

  /* For each card, how many results name it, by level: the badge on the card. */
  function badges(list) {
    const out = {};
    list.forEach(function(r) {
      r.sections.forEach(function(id) {
        const b = out[id] = out[id] || { must: 0, think: 0 };
        b[r.level === 'must' ? 'must' : 'think']++;
      });
    });
    return out;
  }

  /* Counts for a quarter's status: must-fix and think-about-it results, and cards waiting in the tray. */
  function counts(list, sorted) {
    const must = list.filter(function(r) { return r.level === 'must'; }).length;
    return { must: must, think: list.length - must, waiting: sorted.tray.length };
  }

  /**
   * The status line: { text, good }. q: counts for the quarter shown (term); year: the same summed over the three
   * quarters, with the year's rows that have no quarter the grid shows counted as waiting. Green (good) once every
   * section of the quarter is placed and no must-fix rule is broken (principle 10); think-about-it results do not stop it.
   */
  function status(plan, term, q, year) {
    const look = q.think ? ' ' + count(q.think, 'to look at') + '.' : '';
    if (!year.must && !year.waiting) {
      return { text: 'Every ' + plan.focus + ' section in ' + plan.year + ' is placed, and nothing must be fixed.' + look, good: true };
    }
    if (!q.must && !q.waiting) {
      return { text: 'Every ' + plan.focus + ' section in ' + term.label + ' is placed, and nothing must be fixed.' + look, good: true };
    }
    const parts = [];
    if (q.must) parts.push(count(q.must, 'to fix'));
    if (q.think) parts.push(count(q.think, 'to look at'));
    if (q.waiting) parts.push(count(q.waiting, 'waiting for a time'));
    return { text: term.label + ': ' + parts.join(', ') + '.', good: false };
  }

  // ---------- Ready to submit (PLAN.md, step 6, "Sixth Part"; Ben, 17 and 19 December 2026) ----------

  /* "a", "a and b", "a, b and c". */
  function listText(parts) {
    return parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  }

  /**
   * What keeps the focus sheet's plan year from being marked ready: { must, waiting, text }. must: the must-fix results
   * of the three quarters, as the status line counts them (results); waiting: the cards waiting for a time, with the
   * year's rows whose quarter is not AU, WI or SP. text names them by quarter ("1 to fix in Autumn 2027 and 1 waiting
   * for a time in Winter 2028"), or is '' when nothing blocks. The page's button and the server's check both use this.
   * byTerm: what the page has already worked out for each term ({ t, sorted, counts }, in terms order), so it does not
   * run the rules twice; a dismissal changes only think-about-it counts, which this does not read.
   */
  function readyBlockers(plan, sections, byTerm) {
    const parts = [];
    let must = 0, waiting = 0, other = 0;
    const list = byTerm || terms(plan).map(function(t) {
      const sorted = sortCards(plan, sections, t.quarter);
      return { t: t, sorted: sorted, counts: counts(results(plan, sections, t), sorted) };
    });
    list.forEach(function(a, i) {
      const n = a.counts, t = a.t;
      if (n.must) parts.push(count(n.must, 'to fix') + ' in ' + t.label);
      if (n.waiting) parts.push(count(n.waiting, 'waiting for a time') + ' in ' + t.label);
      must += n.must;
      waiting += n.waiting;
      if (i === 0) other = a.sorted.other.length;
    });
    if (other) parts.push(count(other, other === 1 ? 'row' : 'rows') + ' with a quarter other than AU, WI or SP');
    return { must: must, waiting: waiting + other, text: listText(parts) };
  }

  /* The focus sheet's plan-year rows as a Ready mark keeps them: { course name (E.noteCourseName): [digests, sorted] },
     with the names in order, so the same rows give the same text whatever their order on the tab. Two rows may share a
     name. Sections without a digest (PlanModel.gs gives one to the focus sheet's plan-year rows only) are left out. */
  function readyDigests(plan, sections) {
    const by = {};
    sections.forEach(function(c) {
      if (!mine(plan, c) || typeof c.digest !== 'string') return;
      const name = E.noteCourseName(c);
      (by[name] = by[name] || []).push(c.digest);
    });
    const out = {};
    Object.keys(by).sort().forEach(function(k) { out[k] = by[k].sort(); });
    return out;
  }

  /* The courses whose rows differ between two readyDigests: [{ name, kind }], kind added, removed or changed, by name. */
  function readyChanges(before, now) {
    const names = Object.keys(before || {}).concat(Object.keys(now || {}).filter(function(k) { return !(before && k in before); })).sort();
    const out = [];
    names.forEach(function(name) {
      const a = (before && before[name]) || [], b = (now && now[name]) || [];
      if (a.join() === b.join()) return;
      out.push({ name: name, kind: !a.length ? 'added' : !b.length ? 'removed' : 'changed' });
    });
    return out;
  }

  /* A course name ("AU 2027 ARCHY 205 A") as the Planner changes tab writes the course: no year, since the tab gives it
     ("AU ARCHY 205 A"); and a Course cell from that tab written the same way, for comparing the two. */
  function readyLogKey(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().toUpperCase().replace(/^(\S+) \d{4} /, '$1 ');
  }

  /* The focus sheet's plan-year rows as the page last read or saved them, in readyDigests' form: { course name: [texts,
     sorted] }, each text the cells the page can change (days, start, end, instructor, TAs, readers, enrollment and room
     request). rows: the page's copies of the rows (S.originals); one the planner has cleared (present false) is left out.
     readyChanges of two of these gives the courses changed in the page between them. */
  function readySnapshot(plan, rows) {
    const t = function(x) { return String(x == null ? '' : x).trim(); };
    const by = {};
    (rows || []).forEach(function(c) {
      if (!c || c.present === false || !mine(plan, c)) return;
      const days = [0, 1, 2, 3, 4].map(function(i) { return t(c.days && c.days[i]).toUpperCase() === 'X' ? 'X' : '-'; }).join('');
      const name = E.noteCourseName(c);
      (by[name] = by[name] || []).push(JSON.stringify([days, t(c.start), t(c.end), t(c.instructor), t(c.tas), t(c.readers), t(c.enrollment), t(c.roomRequest)]));
    });
    const out = {};
    Object.keys(by).sort().forEach(function(k) { out[k] = by[k].sort(); });
    return out;
  }

  /* "Changed since marked ready" as the page shows it: server, the list the page loaded with ({ name, kind, who }:
     plannerReady_ in Planner.gs), and local, the courses changed in the page since then ({ name, kind, mine }: mine when
     this person saved the change; else the save found the row changed in the sheet). A course in both keeps the server's
     kind, unless the page removed it (removed) or added it back (changed); one the server lists as added and the page
     has removed again is left out, since the mark's copy did not have it either. me joins who for a change of mine;
     sheet says that a change did not come through the planner, as an empty who does in the server's list. */
  function readyMerge(server, local, me) {
    const by = {}, names = [];
    (server || []).forEach(function(x) {
      if (!by[x.name]) names.push(x.name);
      by[x.name] = { name: x.name, kind: x.kind, who: (x.who || []).slice(), sheet: !(x.who && x.who.length) };
    });
    (local || []).forEach(function(x) {
      let y = by[x.name];
      if (!y) {
        names.push(x.name);
        y = by[x.name] = { name: x.name, kind: x.kind, who: [], sheet: false };
      } else if (y.kind === 'added' && x.kind === 'removed') {
        y.gone = true;
        return;
      } else if (x.kind === 'removed') y.kind = 'removed';
      else if (y.kind === 'removed' && x.kind === 'added') y.kind = 'changed';
      if (!x.mine) y.sheet = true;
      else if (me && y.who.indexOf(me) === -1) y.who.push(me);
    });
    return names.sort().filter(function(n) { return !by[n].gone; }).map(function(n) {
      const y = by[n];
      return { name: y.name, kind: y.kind, who: y.who, sheet: y.sheet && !!y.who.length };
    });
  }

  /* One line of "Changed since marked ready": "AU 2027 ARCHY 205 A: changed by ed@uw.edu", or "... in the sheet" when no
     change through the planner names the course after the mark, or "... in the sheet and by ed@uw.edu" (readyMerge). */
  function readyItemText(x) {
    const who = x.who && x.who.length ? x.who : [];
    return x.name + ': ' + x.kind + (!who.length ? ' in the sheet' : (x.sheet ? ' in the sheet and' : '') + ' by ' + listText(who));
  }

  // ---------- Major options (Ben, 13 December 2026: feedback on the undergraduate options) ----------

  function truthy(v) { return v === true || String(v == null ? '' : v).trim().toUpperCase() === 'TRUE'; }
  let optionMemo = { rows: null, index: {}, order: [] };

  /* Ref_Options rows ([Course ID, Option, Core, Reqd, Aprvd]) as { index: { course key: [{ option, role }] }, order:
     [option] }: one role for each course and option, the strongest of its flags (ROLES), and the options in the order
     the tab first names them. Kept for the rows last read; callers copy what they return. */
  function optionRoles(plan) {
    const rows = (plan && plan.settings && plan.settings.options) || [];
    if (optionMemo.rows === rows) return optionMemo;
    const index = {}, order = [];
    rows.forEach(function(r) {
      const option = String(r[1] == null ? '' : r[1]).trim();
      if (!r[0] || !option) return;
      if (order.indexOf(option) === -1) order.push(option);
      const role = truthy(r[2]) ? 'Core' : truthy(r[3]) ? 'Reqd' : truthy(r[4]) ? 'Aprvd' : '';
      if (!role) return;
      const list = index[E.courseKey(r[0])] = index[E.courseKey(r[0])] || [];
      const had = list.filter(function(x) { return x.option === option; })[0];
      if (!had) list.push({ option: option, role: role });
      else if (ROLES.indexOf(role) < ROLES.indexOf(had.role)) had.role = role;
    });
    optionMemo = { rows: rows, index: index, order: order };
    return optionMemo;
  }

  /* The course keys a card counts as: its own, and those its Joint/Withered cell names. */
  function cardKeys(c) {
    const own = E.courseKey(c.fullName);
    return [own].concat(Object.keys(E.jointCourseKeys(c.joint)).filter(function(k) { return k !== own; }));
  }

  /* A card's roles in the major options, through its own course or a joint one: [{ option, role }], the strongest
     role for each option, in the options' order. */
  function cardOptions(plan, c) {
    const roles = optionRoles(plan), best = {};
    cardKeys(c).forEach(function(k) {
      (roles.index[k] || []).forEach(function(x) {
        if (!best[x.option] || ROLES.indexOf(x.role) < ROLES.indexOf(best[x.option])) best[x.option] = x.role;
      });
    });
    return roles.order.filter(function(o) { return best[o]; }).map(function(o) { return { option: o, role: best[o] }; });
  }

  /* The short tag on a card for the options where it is Core or Reqd: "Reqd ASCI, IA", "Core ASCI · Reqd IA";
     '' when it is neither in any option (Aprvd shows only in the details). */
  function optionTag(plan, c) {
    const by = { Core: [], Reqd: [] };
    cardOptions(plan, c).forEach(function(x) { if (by[x.role]) by[x.role].push(x.option); });
    return ['Core', 'Reqd'].filter(function(r) { return by[r].length; }).map(function(r) { return r + ' ' + by[r].join(', '); }).join(' · ');
  }

  /* A course key as the planning sheets write it: "BIOA 201" -> "BIO A 201" when BIO A is one of the prefixes. */
  function keyName(plan, key) {
    const parts = key.split(' ');
    const pre = ((plan.settings && plan.settings.prefixes) || []).map(function(p) { return String(p.prefix || p); })
      .filter(function(p) { return p.replace(/\s+/g, '').toUpperCase() === parts[0]; })[0];
    return (pre || parts[0]) + (parts[1] ? ' ' + parts[1] : '');
  }

  /**
   * For each major option, what the term offers on every sheet: required (the Core and Reqd courses planned in the
   * term, with or without a time, each once, in name order) and approved (how many Aprvd courses). A joint course
   * counts through either of its numbers. [] when the Ref_Options tab names no option.
   */
  function optionSummary(plan, sections, term) {
    const roles = optionRoles(plan);
    const found = {};
    roles.order.forEach(function(o) { found[o] = { required: {}, approved: {} }; });
    sections.forEach(function(c) {
      if (c.quarter !== term.quarter || String(c.year) !== term.year) return;
      cardKeys(c).forEach(function(k) {
        (roles.index[k] || []).forEach(function(x) { found[x.option][x.role === 'Aprvd' ? 'approved' : 'required'][k] = true; });
      });
    });
    return roles.order.map(function(o) {
      return { option: o, required: Object.keys(found[o].required).map(function(k) { return keyName(plan, k); }).sort(), approved: Object.keys(found[o].approved).length };
    });
  }

  /* C1 for the plan year (every Core course of an option planned at least once), on every sheet's plan-year rows as
     the planner now has them: { text, option, result } for each result, or one saying it was not checked (option '').
     The engine names a course by its key ("BIOA 201"); the text here names it as the sheets do. option lets the page
     link the option's page; result is the engine's, for dismissing it (splitNotes). */
  function coreCoverage(plan, sections) {
    return E.coverageChecks(sections.filter(function(c) { return c.tab === plan.year; }), plan.settings || {})
      .filter(function(r) { return r.rule === 'C1'; })
      .map(function(r) {
        return { text: r.value && r.message.indexOf(r.value + ',') === 0 ? keyName(plan, r.value) + r.message.slice(r.value.length) : r.message,
          option: r.option || '', result: r };
      });
  }

  /**
   * S4 and S5 for the plan year, for the focus sheet's prefix (PLAN.md, "S1, S4 and S5 in the planner"): { S4, S5 (the
   * engine's results), unchecked (sentences: which of S1, S4 and S5 could not be checked, for the focus sheet) }.
   */
  function yearSequence(plan, sections) {
    const s = plan.settings || {}, out = { S4: [], S5: [], unchecked: [] };
    E.sequenceChecks(sections, Object.assign({}, s, { prefixes: [plan.focus] })).forEach(function(r) {
      if (r.rule === 'S1') return;
      if (/\|not checked$/.test(r.key)) out.unchecked.push(r.message); else out[r.rule].push(r);
    });
    const ids = {};
    sections.forEach(function(c) { if (mine(plan, c)) ids[c.id] = true; });
    const s1 = E.sequenceChecks(sections, s).filter(function(r) {
      return r.rule === 'S1' && /\|not checked$/.test(r.key) && r.sections.some(function(id) { return ids[id]; });
    }).map(function(r) { return r.subject + ' (' + r.quarter + ')'; });
    if (s1.length) out.unchecked.push('Prerequisites could not be checked for ' + s1.join(', ') + ', because some of the quarters before are in no planning tab and have not been read from the Time Schedule.');
    return out;
  }

  // ---------- Card details on hover (Ben, 13 December 2026) ----------

  /**
   * What the details box shows for card c: { name, title, now (where the planner has it), sheet (where the planning
   * sheet has it, when the planner has moved it; else ''), options (cardOptions), source, rows (the sheet row's filled
   * cells, [[heading, text]]), catalog (catalogLines), history (courseHistory), changes (changeLines) }. sections: the page's cards. original:
   * the row as the planning sheet has it (the page's S.originals: present false once the planner has cleared it), or
   * null for a card added in the planner whose row is not written yet. The row number is the original's, since Put back
   * can write a row elsewhere and a new card has none.
   */
  function details(plan, c, original, sections) {
    const where = function(x) {
      if (isPlaced(x)) return slotLabel(x.days, x.start, x.end);
      const why = trayReason(x).replace(/\.$/, '');
      return why.charAt(0).toLowerCase() + why.slice(1);
    };
    const same = function(a, b) { return daysKey(E.meetingDays(a.days)) === daysKey(E.meetingDays(b.days)) && a.start === b.start && a.end === b.end; };
    const onSheet = !!original && original.present !== false;
    return {
      name: c.fullName + (c.section ? ' ' + c.section : ''), title: c.title || 'No title',
      now: where(c), sheet: onSheet && !same(original, c) ? where(original) : '',
      options: cardOptions(plan, c),
      source: onSheet ? 'Row ' + original.row + ' of the ' + original.tab + ' tab, ' + original.sheet + ' planning sheet'
        : original ? 'Removed from the planning sheet; the planner is writing its row again' : 'Added in the planner; not on the planning sheet',
      rows: ((onSheet && original.sheetRow) || []).map(function(r) { return [String(r[0]), String(r[1])]; }),
      catalog: catalogLines(plan, sections || plan.sections || [], c),
      history: courseHistory(plan, c),
      changes: changeLines(plan, c)
    };
  }

  /**
   * The changes requested for card c's course, any section and year, from the planning sheets' change tabs (plan.changes,
   * which the page adds from getPlannerChanges after the plan: { changes, error }, or nothing until it answers), as lines of text under a heading line: the newest quarter first and, in a quarter, the row lowest on
   * its tab. At most four are shown, a long request is cut, and a last line counts the rest. "324/524" is both courses.
   * [] when there are none. Until they are read, or when they could not be, one line says so.
   */
  function changeLines(plan, c) {
    const key = E.courseKey(c.prefix + ' ' + String(c.number == null ? '' : c.number).trim());
    const quarters = { WIN: 'WI', WI: 'WI', SPR: 'SP', SP: 'SP', SUM: 'SU', SU: 'SU', AUT: 'AU', AU: 'AU' }, order = ['WI', 'SP', 'SU', 'AU'];
    if (!/ \d{3}$/.test(key)) return [];
    if (!plan.changes) return ['Reading the requested changes\u2026'];
    if (plan.changes.error) return [plan.changes.error];
    const found = plan.changes.changes.map(function(r, i) {
      const q = quarters[r[0].toUpperCase()] || r[0];
      return { r: r, q: q, i: i, at: (Number(r[1]) || 0) * 4 + order.indexOf(q) };
    }).filter(function(x) {
      return (x.r[3].match(/\d+/g) || []).some(function(n) { return E.courseKey(x.r[2] + ' ' + n) === key; });
    }).sort(function(a, b) { return b.at - a.at || b.i - a.i; });
    if (!found.length) return [];
    const shown = found.slice(0, 4), more = found.length - shown.length;
    return ['Changes requested for ' + c.prefix + ' ' + key.split(' ')[1] + ':'].concat(shown.map(function(x) {
      const text = x.r[5].length > 160 ? x.r[5].slice(0, 160).replace(/\s+\S*$/, '') + '\u2026' : x.r[5];
      return [x.q, x.r[1], x.r[4].toUpperCase()].filter(String).join(' ') + ': ' + text + (x.r[6] ? ' (done ' + x.r[6] + ')' : ' (no date done)');
    }), more ? [count(more, 'earlier ' + (more === 1 ? 'request' : 'requests')) + ' not shown.'] : []);
  }

  /**
   * What the UW catalog (Ref_GenEd) says about card c's course, as lines of text: its Gen Ed areas, its prerequisite as
   * the catalog words it, and the catalog courses it counts toward (countsToward in Rules.gs). Those planned in the plan
   * year on any sheet come first, with their quarters. [] when the course is not in the catalog.
   */
  function catalogLines(plan, sections, c) {
    const key = E.courseKey(c.prefix + ' ' + String(c.number == null ? '' : c.number).trim());
    const rows = ((plan.settings && plan.settings.genEdRows) || []).filter(function(r) { return r[0]; });
    const row = rows.filter(function(r) { return E.courseKey(r[0]) === key; })[0];
    if (!row || !/ \d{3}$/.test(key)) return [];
    const lines = ['Gen Ed: ' + (String(row[1] == null ? '' : row[1]).trim() || 'none') + '.', 'Prerequisite: ' + (E.prerequisiteText(row[3]) || 'none in the catalog') + '.'];
    const when = {};
    sections.forEach(function(s) {
      if (s.tab !== plan.year) return;
      [E.courseKey(s.prefix + ' ' + s.number)].concat(Object.keys(E.jointCourseKeys(s.joint))).forEach(function(k) { (when[k] = when[k] || {})[s.quarter] = true; });
    });
    const groups = { named: { planned: [], other: [] }, level: { planned: [], other: [] } }, seen = {};
    rows.forEach(function(r) {
      const k = E.courseKey(r[0]), how = k === key || seen[k] ? '' : E.countsToward(key, E.prerequisiteText(r[3]));
      seen[k] = true;
      if (!how) return;
      const name = String(r[0]).replace(/\s+/g, ' ').trim(), qs = ['AU', 'WI', 'SP'].filter(function(q) { return when[k] && when[k][q]; });
      if (qs.length) groups[how].planned.push(name + ' (' + qs.join(', ') + ')'); else groups[how].other.push(name);
    });
    const inPlan = 'in the ' + plan.year + ' plan', named = groups.named, level = groups.level;
    const absent = function(n) { return n === 1 ? ', which is not ' + inPlan : ', none of them ' + inPlan; };
    if (named.planned.length) {
      lines.push('Counts toward the prerequisite of ' + listText(named.planned) + ' ' + inPlan + '.' + (named.other.length ? ' Not in the plan: ' + listText(named.other) + '.' : ''));
    } else if (named.other.length) lines.push('Counts toward the prerequisite of ' + listText(named.other) + absent(named.other.length) + '.');
    // A level phrase covers many courses, so those not in the plan are only counted.
    const any = 'Any ' + key.split(' ')[1].charAt(0) + '00-level ' + c.prefix + ' course counts toward the prerequisite of ', others = count(level.other.length, level.other.length === 1 ? 'course' : 'courses');
    if (level.planned.length) lines.push(any + listText(level.planned) + ' ' + inPlan + (level.other.length ? ', and of ' + others + ' not in it' : '') + '.');
    else if (level.other.length) lines.push(any + others + absent(level.other.length) + '.');
    return lines;
  }

  /**
   * The enrollment history of card c's course, every lecture section together, from the Time Schedule history
   * (planHistory_ in PlanModel.gs), or null when its number is not three digits or no quarter was read for its prefix:
   * { head, points, max, lines }. points: each Autumn, Winter and Spring quarter from the first read to the last,
   * { term, state: 'offered', 'none' or 'unread', enrolled, limit, text }; max: the highest count or limit, for the
   * chart's scale; both are empty (0) when the course had no students. lines: the same in words. Offered means that its
   * lecture sections had students, as in offerings (Rules.gs).
   */
  function courseHistory(plan, c) {
    const number = String(c.number == null ? '' : c.number).trim();
    const h = (plan && plan.settings && plan.settings.history) || {};
    if (!/^\d{3}$/.test(number)) return null;
    const key = E.courseKey(c.prefix + ' ' + number), prefix = key.split(' ')[0];
    // A quarter as a number, three to an academic year: Autumn 2025, Winter 2026 and Spring 2026 follow each other.
    const at = function(q) {
      const m = String(q).match(/^(AUT|WIN|SPR)(\d{4})$/);
      return m ? (Number(m[2]) - (m[1] === 'AUT' ? 0 : 1)) * 3 + { AUT: 0, WIN: 1, SPR: 2 }[m[1]] : null;
    };
    const names = ['AU', 'WI', 'SP'];
    const term = function(n) { return names[n % 3] + ' ' + (Math.floor(n / 3) + (n % 3 ? 1 : 0)); };
    const read = {}, had = {};
    (h.reads || []).forEach(function(r) { const n = at(r[0]); if (n !== null && String(r[1]).replace(/\s+/g, '').toUpperCase() === prefix) read[n] = true; });
    (h.rows || []).forEach(function(r) { const n = at(r[0]); if (n !== null && Number(r[3]) > 0 && E.courseKey(r[1]) === key) had[n] = r; });
    const when = Object.keys(read).map(Number);
    if (!when.length) return null;
    const first = Math.min.apply(null, when), last = Math.max.apply(null, when);
    const students = function(p) {
      return count(p.enrolled, p.enrolled === 1 ? 'student' : 'students') + (p.limit ? ' (limit ' + p.limit + ')' : '') + (p.sections > 1 ? ' in ' + p.sections + ' lecture sections' : '');
    };
    const points = [];
    for (let n = first; n <= last; n++) {
      const r = read[n] && had[n];
      const p = { n: n, term: term(n), state: r ? 'offered' : read[n] ? 'none' : 'unread', sections: r ? Number(r[2]) : 0, enrolled: r ? Number(r[3]) : 0, limit: r ? Number(r[4]) || 0 : 0 };
      p.text = p.term + ': ' + (r ? students(p) : read[n] ? 'not offered' : 'not read');
      points.push(p);
    }
    const on = points.filter(function(p) { return p.state === 'offered'; }), unread = points.filter(function(p) { return p.state === 'unread'; }).length;
    const span = term(first) + ' to ' + term(last), lines = [];
    if (!on.length) lines.push('Not offered from ' + span + '.');
    else {
      const recent = on[on.length - 1], most = on.reduce(function(a, b) { return b.enrolled >= a.enrolled ? b : a; });
      lines.push('Last offered in ' + recent.term + ': ' + students(recent) + '.' + (most !== recent ? ' Highest: ' + most.enrolled + ' in ' + most.term + '.' : ''));
      // A year counts when the course ran in it or all three of its quarters were read.
      const years = {};
      points.forEach(function(p) { const y = years[Math.floor(p.n / 3)] = years[Math.floor(p.n / 3)] || { read: 0, on: false }; if (p.state !== 'unread') y.read++; if (p.state === 'offered') y.on = true; });
      const all = Object.keys(years).map(function(y) { return years[y]; }).filter(function(y) { return y.on || y.read === 3; });
      const by = names.map(function(q, i) { return [on.filter(function(p) { return p.n % 3 === i; }).length, q]; }).filter(function(x) { return x[0]; });
      lines.push('Offered in ' + all.filter(function(y) { return y.on; }).length + ' of ' + count(all.length, all.length === 1 ? 'academic year' : 'academic years') + ': ' + listText(by.map(function(x) { return x[1] + ' ' + (x[0] === 1 ? 'once' : x[0] === 2 ? 'twice' : x[0] + ' times'); })) + '.');
    }
    if (unread) lines.push(count(unread, unread === 1 ? 'quarter has' : 'quarters have') + ' not been read from the Time Schedule.');
    return {
      head: 'Students in ' + c.fullName + ', ' + span, points: on.length ? points : [], lines: lines,
      max: on.reduce(function(m, p) { return Math.max(m, p.enrolled, p.limit); }, 0)
    };
  }

  // ---------- Links to the UW course catalog (Ben, 14 December 2026) ----------

  /* The Settings prefix a course key's prefix stands for ("BIOA" -> "BIO A"), or ''. */
  function settingsPrefix(plan, keyPrefix) {
    return ((plan && plan.settings && plan.settings.prefixes) || []).map(function(p) { return String(p && p.prefix !== undefined ? p.prefix : p || '').trim(); })
      .filter(function(p) { return p && p.replace(/\s+/g, '').toUpperCase() === keyPrefix; })[0] || '';
  }

  /* A course's entry in the UW catalog: its prefix's catalog page on the Settings tab (plan.links.catalog), with any
     #part dropped, then an anchor of the prefix in lower case without spaces and the number ("#bioa201"), as the
     catalog pages mark each course. '' when the course is not on Ref_GenEd (which lists every course on those pages),
     its prefix has no https page, or the number is not three digits. */
  function courseUrl(plan, prefix, number) {
    const key = E.courseKey(prefix + ' ' + number), parts = key.split(' ');
    if (!/^\d{3}$/.test(parts[1] || '')) return '';
    const pre = settingsPrefix(plan, parts[0]);
    const pages = (plan && plan.links && plan.links.catalog) || {};
    const page = pre && Object.prototype.hasOwnProperty.call(pages, pre) ? String(pages[pre]).split('#')[0] : '';
    if (!/^https:\/\/[^\s"'<>]+$/.test(page)) return '';
    const listed = ((plan.settings && plan.settings.genEdRows) || []).some(function(r) { return E.courseKey(r[0]) === key; });
    return listed ? page + '#' + parts[0].toLowerCase() + parts[1] : '';
  }

  /* A course name in text: a Settings prefix, then a three-digit number, as prefixCoursePattern_ (Settings.gs) matches
     them. A new pattern on each call, since a global pattern keeps its place between calls; null with no prefixes. */
  function coursePattern(plan) {
    const alts = ((plan && plan.settings && plan.settings.prefixes) || []).map(function(p) {
      return String(p && p.prefix !== undefined ? p.prefix : p || '').trim();
    }).filter(Boolean).map(function(p) {
      return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s?');
    });
    return alts.length ? new RegExp('\\b(' + alts.join('|') + ')\\s*(\\d{3})(?!\\d)\\b', 'gi') : null;
  }

  /* The catalog entry for a card's course name ("ARCHY 109"), or '': the whole name must be a prefix and a number, so a
     placeholder (2xx) or a pair of numbers (469/569) has none. */
  function catalogUrl(plan, name) {
    const re = coursePattern(plan), text = String(name == null ? '' : name).trim();
    const m = re && re.exec(text);
    return m && m.index === 0 && m[0].length === text.length ? courseUrl(plan, m[1], m[2]) : '';
  }

  /* Text cut into parts, [{ text, url }], with each course name that has a catalog entry as its own part, written as
     the text has it, so the parts join back into the text. A name followed by a slash ("ARCHY 469/569") stays text. */
  function courseParts(plan, text) {
    const s = String(text == null ? '' : text), re = coursePattern(plan), out = [];
    let at = 0, m;
    while (re && (m = re.exec(s))) {
      const end = m.index + m[0].length;
      const url = s.charAt(end) === '/' ? '' : courseUrl(plan, m[1], m[2]);
      if (!url) continue;
      if (m.index > at) out.push({ text: s.slice(at, m.index), url: '' });
      out.push({ text: m[0], url: url });
      at = end;
    }
    if (at < s.length) out.push({ text: s.slice(at), url: '' });
    return out;
  }

  // ---------- New course ----------

  /**
   * Catalog courses for the focus sheet's prefix from Ref_GenEd (course ID in column A, title in column E) whose
   * number, course ID or title has the query, in number order: { list (at most limit), total }.
   */
  function catalog(plan, query, limit) {
    const want = E.courseKey(plan.focus + ' 100').split(' ')[0];
    const q = String(query == null ? '' : query).trim().toLowerCase().replace(/\s+/g, ' ');
    const seen = {}, out = [];
    ((plan.settings && plan.settings.genEdRows) || []).forEach(function(row) {
      const id = String(row[0] == null ? '' : row[0]).replace(/\s+/g, ' ').trim();
      const parts = E.courseKey(id).split(' ');
      if (parts[0] !== want || !/^\d{3}$/.test(parts[1] || '') || seen[parts[1]]) return;
      const title = String(row[4] == null ? '' : row[4]).trim();
      if (q && (id + ' ' + title).toLowerCase().indexOf(q) === -1) return;
      seen[parts[1]] = true;
      out.push({ fullName: plan.focus + ' ' + parts[1], number: parts[1], title: title });
    });
    out.sort(function(a, b) { return compareText(a.number, b.number); });
    return { list: out.slice(0, limit || 12), total: out.length };
  }

  /**
   * A new card for a catalog course in quarter q (PLAN.md, "What a tap does"): section A, or the first letter the
   * course does not use in that quarter; instructor TBA; no time, with TBD for its start (tbd), as its new row on the
   * planning sheet has it (savePlannerRow); and the length and days of the latest planning tab that had the course
   * with a time, which from names ("AU 2026"), else no shape (the page then offers SHAPES). Its new row has no room, so
   * a blank room request when the plan's rows on that tab have the Room Request column (PlanModel.gs), and no assigned
   * room.
   * n makes the id unique within the session.
   */
  function newCard(plan, sections, course, q, n) {
    const key = E.courseKey(course.fullName);
    const order = { AU: 0, WI: 1, SP: 2 };
    const term = terms(plan).filter(function(t) { return t.quarter === q; })[0];
    const last = sections.filter(function(c) { return E.courseKey(c.fullName) === key && isPlaced(c); })
      .sort(function(a, b) { return (b.y0 - a.y0) || ((order[b.quarter] || 0) - (order[a.quarter] || 0)) || compareText(a.id, b.id); })[0];
    const used = {};
    sections.forEach(function(c) {
      if (c.quarter === q && String(c.year) === term.year && E.courseKey(c.fullName) === key) used[String(c.section || '').trim().toUpperCase()] = true;
    });
    let letter = 'A';
    while (used[letter] && letter < 'Z') letter = String.fromCharCode(letter.charCodeAt(0) + 1);
    const on = last ? E.meetingDays(last.days) : [];
    const asks = sections.some(function(c) { return c.sheet === plan.focus && c.tab === plan.year && typeof c.roomRequest === 'string'; });
    const card = {
      id: 'new|' + plan.focus + '|' + plan.year + '|' + n, sheet: plan.focus, tab: plan.year, row: null,
      quarter: q, year: term.year, y0: plan.y0, prefix: plan.focus, number: course.number, section: letter,
      fullName: course.fullName, label: [q, course.fullName, letter].join(' '), title: course.title, instructor: 'TBA',
      credits: '', tas: '', readers: '', enrollment: '', seats: null,
      days: [0, 1, 2, 3, 4].map(function(i) { return on.indexOf(i) !== -1 ? 'X' : ''; }),
      start: null, end: null, tbd: [true, false], joint: '', room: '', rooms: [], roomRequested: false, exempt: false,
      length: last ? last.end - last.start : null, meetings: last ? on.length : null,
      added: true, from: last ? last.quarter + ' ' + last.year : '', assignedRoom: ''
    };
    if (asks) card.roomRequest = '';
    return card;
  }

  // ---------- Ghost cards (PLAN.md, step 7) ----------

  /* An older tab's term for quarter q: AU in the tab's first calendar year, WI and SP in its second ("2025-26": AU 2025). */
  function tabTerm(tab, q) {
    const y0 = Number(String(tab).slice(0, 4));
    return q + ' ' + (q === 'AU' ? y0 : y0 + 1);
  }

  /**
   * The ghost list for quarter q (PLAN.md, step 7; Ben, 20 December 2026). older: getPlannerGhosts' reply ({ tab,
   * ghosts }). A ghost is a row of the focus sheet's older tab in quarter q whose course the focus sheet's plan-year cards
   * do not have in q now (sections, so a course added in the planner takes its ghost away and Undo brings it back). Rows
   * of another prefix are left out. Each ghost: { id, quarter, number, fullName, section, name, days, start, end, timed,
   * slot (its old days and times, or ''), term ('AU 2025'), title and inCatalog (Ref_GenEd), elsewhere (the labels of the
   * plan year's other quarters that have the course), moved (one of those is a quarter the older tab did not have the
   * course in; Use all leaves it out) }, in course number and section order.
   */
  function ghosts(plan, sections, older, q) {
    const rows = (older && older.ghosts) || [];
    const term = terms(plan).filter(function(t) { return t.quarter === q; })[0];
    if (!term || !rows.length) return [];
    const want = E.courseKey(plan.focus + ' 100').split(' ')[0];
    const has = {};
    sections.forEach(function(c) {
      if (c.sheet !== plan.focus || c.tab !== plan.year) return;
      const k = E.courseKey(c.fullName);
      (has[k] = has[k] || {})[c.quarter] = true;
    });
    const keyOf = function(g) { return E.courseKey(String(g.prefix == null ? '' : g.prefix).replace(/\s+/g, ' ').trim() + ' ' + g.number); };
    const had = {};
    rows.forEach(function(g) { const k = keyOf(g); (had[k] = had[k] || {})[g.quarter] = true; });
    const titles = {};
    ((plan.settings && plan.settings.genEdRows) || []).forEach(function(r) {
      const k = E.courseKey(String(r[0] == null ? '' : r[0]).replace(/\s+/g, ' ').trim());
      if (!(k in titles)) titles[k] = String(r[4] == null ? '' : r[4]).trim();
    });
    const out = [];
    rows.forEach(function(g, i) {
      const key = keyOf(g);
      if (g.quarter !== q || key.split(' ')[0] !== want || (has[key] && has[key][q])) return;
      // google.script.run drops fields whose value is null, such as a start with no time.
      const start = typeof g.start === 'number' ? g.start : null, end = typeof g.end === 'number' ? g.end : null;
      const days = (g.days || []).slice(0, 5);
      const timed = E.meetingDays(days).length > 0 && start !== null && end !== null && end > start;
      const section = String(g.section == null ? '' : g.section);
      const fullName = plan.focus + ' ' + g.number;
      const others = terms(plan).filter(function(t) { return has[key] && has[key][t.quarter]; });
      out.push({
        id: 'ghost|' + plan.focus + '|' + older.tab + '|' + i, quarter: q, number: g.number, fullName: fullName, section: section,
        name: fullName + (section ? ' ' + section : ''), days: days, start: start, end: end, timed: timed,
        slot: timed ? slotLabel(days, start, end) : '', term: tabTerm(older.tab, q),
        title: titles[key] || '', inCatalog: key in titles,
        elsewhere: others.map(function(t) { return t.label; }),
        moved: others.some(function(t) { return !had[key][t.quarter]; }),
        order: i
      });
    });
    out.sort(function(a, b) { return compareText(a.number, b.number) || compareText(a.section, b.section) || a.order - b.order; });
    return out;
  }

  /**
   * The card Use this makes from a ghost (PLAN.md, step 7): a new card as New course makes it (newCard: section A or the
   * first free letter, instructor TBA, the title from Ref_GenEd), with the ghost's own days and length when it has a time,
   * and no shape when it has none, whatever a later tab had. Nothing else comes from the older row.
   */
  function ghostCard(plan, sections, ghost, n) {
    const card = newCard(plan, sections, { fullName: ghost.fullName, number: ghost.number, title: ghost.title }, ghost.quarter, n);
    const on = ghost.timed ? E.meetingDays(ghost.days) : [];
    card.days = [0, 1, 2, 3, 4].map(function(i) { return on.indexOf(i) !== -1 ? 'X' : ''; });
    card.length = ghost.timed ? ghost.end - ghost.start : null;
    card.meetings = ghost.timed ? on.length : null;
    card.from = ghost.timed ? ghost.term : '';
    return card;
  }

  /**
   * Use all (PLAN.md, step 7; Ben, 21 and 23 December 2026): a card for each ghost of quarter q that Use this can add
   * (its course is on Ref_GenEd), in the list's order, except a course the plan year has in a quarter the older tab did
   * not have it in (moved). So the quarters can be pressed in any order with the same result. Each card is
   * made by ghostCard against the sections and the cards made before it, so two sections of one course get A and B. A
   * card goes to its ghost's old days and times when E.placements lights that placement for it (no P1, P2 or Q-mark
   * block) and the placement changes no other card: a partner that would move with it must already be at that time.
   * Otherwise it waits in the tray: with its ghost's days and length when the old time is not lit or would move a
   * partner (a start off the half hour or before 8:00 AM is never offered), or with no shape when the ghost had no
   * time. next() gives each card's id number. Returns null when no ghost qualifies, else { step (a group
   * of add steps), placed, tray, untimed (the cards' names) }.
   */
  function useAll(plan, sections, older, q, next) {
    const list = ghosts(plan, sections, older, q);
    const take = list.filter(function(g) { return g.inCatalog && !g.moved; });
    if (!take.length) return null;
    const term = terms(plan).filter(function(t) { return t.quarter === q; })[0];
    // Only whether a placement is lit matters here; markers (O1, O2, O4, O5, L2) never dim one.
    const settings = Object.assign({}, plan.settings || {}, { markers: false });
    const steps = [], placed = [], tray = [], untimed = [];
    const cellsOf = function(d) { return [0, 1, 2, 3, 4].map(function(i) { return String(d && d[i] != null ? d[i] : '').trim().toUpperCase(); }).join(); };
    let now = sections.slice();
    take.forEach(function(g) {
      const card = ghostCard(plan, now, g, next());
      const nm = card.fullName + (card.section ? ' ' + card.section : '');
      if (!g.timed) untimed.push(nm);
      else {
        const want = E.meetingDays(g.days).join();
        const p = E.placements(card, now, settings).filter(function(x) {
          return x.lit && x.start === g.start && x.end === g.end && E.meetingDays(x.days).join() === want;
        })[0];
        // The placement's other moves are the partners that move with the card; each must stay as it is.
        const at = p && p.moves.length > 1 ? byId(now) : {};
        const still = function(m) { const c = at[m.id]; return !!c && cellsOf(c.days) === cellsOf(m.days) && c.start === m.start && c.end === m.end; };
        const own = p && p.moves[0].id === card.id && p.moves.slice(1).every(still) ? p.moves[0] : null;
        if (own) {
          card.days = own.days.slice();
          card.start = own.start;
          card.end = own.end;
          placed.push(nm);
        } else tray.push(nm);
      }
      steps.push(addStep(card, 'add ' + nm + ' to ' + term.label));
      now = now.concat([card]);
    });
    return { step: groupStep(steps, 'add the courses of ' + older.tab + ' to ' + term.label + ' (Use all)'), placed: placed, tray: tray, untimed: untimed };
  }

  return {
    SHAPES: SHAPES, DAY_NAMES: DAY_NAMES,
    timeLabel: timeLabel, terms: terms, level: level, isPlaced: isPlaced, trayReason: trayReason, sortCards: sortCards, outlines: outlines,
    METER_LANE: METER_LANE, STRIP_LANE: STRIP_LANE, strips: strips, range: range, boxes: boxes, defaultPattern: defaultPattern, tapPattern: tapPattern, cells: cells, patterns: patterns,
    moveTo: moveTo, markerText: markerText, slotLabel: slotLabel, readTime: readTime, typedPlace: typedPlace, dropAt: dropAt,
    moveStep: moveStep, shapeStep: shapeStep, addStep: addStep, groupStep: groupStep, stepParts: stepParts, removeStep: removeStep, trayStep: trayStep, removedCards: removedCards,
    applyStep: applyStep, record: record, undo: undo, redo: redo,
    offSheet: offSheet, hourMeter: hourMeter, hourText: hourText, tenths: tenths, results: results, splitNotes: splitNotes, waitingDismissals: waitingDismissals, mayDismiss: mayDismiss, badges: badges, counts: counts, status: status,
    readyBlockers: readyBlockers, readyDigests: readyDigests, readyChanges: readyChanges, readyLogKey: readyLogKey, readySnapshot: readySnapshot,
    readyMerge: readyMerge, readyItemText: readyItemText,
    cardOptions: cardOptions, optionTag: optionTag, optionSummary: optionSummary, coreCoverage: coreCoverage, yearSequence: yearSequence, keyName: keyName, details: details, catalogLines: catalogLines, courseHistory: courseHistory, changeLines: changeLines,
    catalog: catalog, newCard: newCard, coursePattern: coursePattern, catalogUrl: catalogUrl, courseParts: courseParts,
    ghosts: ghosts, ghostCard: ghostCard, useAll: useAll
  };
}
