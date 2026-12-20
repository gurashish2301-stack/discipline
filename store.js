/* =====================================================================
   Discipline - data layer (store.js)
   Everything the app remembers lives here, saved on this phone only
   (localStorage). No network. Exposes one global: Store.

   PERSONAL DAY: 5:00 AM to 5:00 AM Atlantic time (America/Halifax).
   From 12:00 AM through 4:59 AM, dateKey() / today() still return the
   previous calendar date. Saved keys stay "YYYY-MM-DD"; the storage
   format is unchanged.

   SAVED SHAPE (schemaVersion 1), also used by export / import:
   {
     app: "discipline", schemaVersion: 1,
     seeded: true,                     // the starter habits were already added once
     habits: [ { id, name, emoji, color,
                 schedule: { type: "daily" | "weekdays", days: [0..6] },  // 0 = Sunday
                 timesPerDay: 1,       // check-offs needed per day
                 reminders: ["HH:MM"], // stored now, screen comes in part 2
                 createdAt: "YYYY-MM-DD" } ],   // list order = display order
     checks:   { "YYYY-MM-DD": { <habitId>: <count done that day> } },
     checkins: { "YYYY-MM-DD": { mood: 1..5 | null, note: "text" } },
     wake:     { "YYYY-MM-DD": "HH:MM" },
     settings: { theme: "auto" | "light" | "dark" },
     fired:    { "YYYY-MM-DD": { "<habitId>|HH:MM": 1 } }  // reminders already rung (not exported)
   }
   To change the starter habits, edit seedHabits() below.
   To change the colour choices, edit COLORS.
   ===================================================================== */
(function (global) {
  "use strict";

  var KEY = "discipline.data";
  var SCHEMA_VERSION = 1;
  var COLORS = ["#1F3A5F", "#E07A3F", "#2E8B57", "#7B4FBF", "#D64D6B", "#0E8FA6", "#B58900", "#5B6770"];
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  var DAY_TZ = "America/Halifax";   // Atlantic time
  var DAY_START_HOUR = 5;           // personal day starts at 5:00 AM Atlantic

  var state = null;
  var storageOK = true;
  var lastError = "";

  /* ---------- small helpers ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function keyFromYMD(y, m, d) { return y + "-" + pad(m) + "-" + pad(d); }
  // Calendar arithmetic on YYYY-MM-DD keys. Does not apply the 5 AM rule.
  function addDays(k, n) {
    var p = String(k).split("-");
    var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
    return keyFromYMD(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  function parseKey(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function weekday(k) { return parseKey(k).getDay(); }

  // Year, month, day, hour and minute in Atlantic time.
  function atlanticParts(d) {
    d = d || new Date();
    try {
      var fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: DAY_TZ, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      });
      var parts = {};
      fmt.formatToParts(d).forEach(function (p) { if (p.type !== "literal") parts[p.type] = p.value; });
      var hour = parseInt(parts.hour, 10);
      if (hour === 24) hour = 0;
      return { year: +parts.year, month: +parts.month, day: +parts.day, hour: hour, minute: +parts.minute };
    } catch (e) {
      return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() };
    }
  }
  // Personal day key: before 5:00 AM Atlantic, this is the previous calendar date.
  function dateKey(d) {
    var p = atlanticParts(d);
    var key = keyFromYMD(p.year, p.month, p.day);
    return p.hour < DAY_START_HOUR ? addDays(key, -1) : key;
  }
  function today() { return dateKey(); }
  function timeNow() {
    var p = atlanticParts();
    return pad(p.hour) + ":" + pad(p.minute);
  }
  function minutesNow() {
    var p = atlanticParts();
    return p.hour * 60 + p.minute;
  }
  // Today and any earlier day can be edited. Future days cannot.
  function canEditDay(key) { return typeof key === "string" && DATE_RE.test(key) && key <= today(); }
  function newId() {
    try { if (global.crypto && crypto.randomUUID) return "h" + crypto.randomUUID().replace(/-/g, "").slice(0, 12); } catch (e) {}
    return "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function clampInt(v, lo, hi, dflt) {
    v = parseInt(v, 10);
    if (isNaN(v)) return dflt;
    return Math.max(lo, Math.min(hi, v));
  }

  /* ---------- starter habits (first run only) ---------- */
  function seedHabits(today) {
    function h(name, emoji, color, times) {
      return { id: newId(), name: name, emoji: emoji, color: color, schedule: { type: "daily", days: [] },
               timesPerDay: times, reminders: [], createdAt: today };
    }
    return [
      h("1 push-up", "\uD83D\uDCAA", COLORS[1], 1),
      h("Skincare", "\uD83E\uDDF4", COLORS[4], 2),
      h("Shower", "\uD83D\uDEBF", COLORS[5], 1),
      h("Stretching", "\uD83E\uDDD8", COLORS[2], 1)
    ];
  }

  function emptyData() {
    return { app: "discipline", schemaVersion: SCHEMA_VERSION, seeded: false,
             habits: [], checks: {}, checkins: {}, wake: {}, settings: { theme: "auto" }, fired: {} };
  }

  /* ---------- upgrade older saves to the current shape ---------- */
  function migrate(raw) {
    if (!raw || typeof raw !== "object") return raw;
    var v = raw.schemaVersion || 1;
    // Future versions: add steps here, e.g. if (v < 2) { ...change raw...; v = 2; }
    raw.schemaVersion = SCHEMA_VERSION;
    return raw;
  }

  /* ---------- make any data safe and well-formed (used on load and import) ---------- */
  function normalize(d) {
    var out = emptyData();
    if (!d || typeof d !== "object") return out;
    out.seeded = !!d.seeded;
    var seen = {};
    (Array.isArray(d.habits) ? d.habits : []).forEach(function (h) {
      if (!h || typeof h !== "object") return;
      var id = typeof h.id === "string" && h.id && !seen[h.id] ? h.id : newId();
      seen[id] = true;
      var sched = h.schedule && typeof h.schedule === "object" ? h.schedule : {};
      var days = (Array.isArray(sched.days) ? sched.days : []).map(function (x) { return parseInt(x, 10); })
        .filter(function (x, i, a) { return x >= 0 && x <= 6 && a.indexOf(x) === i; }).sort();
      var type = sched.type === "weekdays" && days.length ? "weekdays" : "daily";
      out.habits.push({
        id: id,
        name: (typeof h.name === "string" && h.name.trim() ? h.name.trim() : "Habit").slice(0, 40),
        emoji: (typeof h.emoji === "string" && h.emoji ? h.emoji : "\u2705").slice(0, 8),
        color: typeof h.color === "string" && /^#[0-9a-fA-F]{6}$/.test(h.color) ? h.color : COLORS[0],
        schedule: { type: type, days: type === "weekdays" ? days : [] },
        timesPerDay: clampInt(h.timesPerDay, 1, 20, 1),
        reminders: (Array.isArray(h.reminders) ? h.reminders : []).filter(function (t) { return typeof t === "string" && TIME_RE.test(t); }),
        createdAt: typeof h.createdAt === "string" && DATE_RE.test(h.createdAt) ? h.createdAt : dateKey()
      });
    });
    if (d.checks && typeof d.checks === "object") {
      Object.keys(d.checks).forEach(function (k) {
        if (!DATE_RE.test(k) || !d.checks[k] || typeof d.checks[k] !== "object") return;
        Object.keys(d.checks[k]).forEach(function (hid) {
          var n = clampInt(d.checks[k][hid], 0, 99, 0);
          if (n > 0) { out.checks[k] = out.checks[k] || {}; out.checks[k][hid] = n; }
        });
      });
    }
    if (d.checkins && typeof d.checkins === "object") {
      Object.keys(d.checkins).forEach(function (k) {
        var c = d.checkins[k];
        if (!DATE_RE.test(k) || !c || typeof c !== "object") return;
        var mood = c.mood === null || c.mood === undefined ? null : clampInt(c.mood, 1, 5, null);
        var note = typeof c.note === "string" ? c.note.slice(0, 280) : "";
        if (mood !== null || note) out.checkins[k] = { mood: mood, note: note };
      });
    }
    if (d.wake && typeof d.wake === "object") {
      Object.keys(d.wake).forEach(function (k) {
        if (DATE_RE.test(k) && typeof d.wake[k] === "string" && TIME_RE.test(d.wake[k])) out.wake[k] = d.wake[k];
      });
    }
    var th = d.settings && typeof d.settings === "object" ? d.settings.theme : "auto";
    out.settings = { theme: th === "light" || th === "dark" ? th : "auto" };
    if (d.fired && typeof d.fired === "object") {
      Object.keys(d.fired).forEach(function (k) {
        if (!DATE_RE.test(k) || !d.fired[k] || typeof d.fired[k] !== "object") return;
        Object.keys(d.fired[k]).forEach(function (f) { out.fired[k] = out.fired[k] || {}; out.fired[k][f] = 1; });
      });
    }
    return out;
  }

  /* ---------- saving and loading (always wrapped in try/catch) ---------- */
  function save() {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(state));
      storageOK = true;
      return true;
    } catch (e) {
      storageOK = false;
      lastError = String(e && e.message || e);
      return false;
    }
  }

  function init() {
    var raw = null;
    try { raw = global.localStorage.getItem(KEY); } catch (e) { storageOK = false; lastError = String(e && e.message || e); }
    if (raw) {
      try {
        state = normalize(migrate(JSON.parse(raw)));
      } catch (e) {
        // Damaged save: keep a copy under another key, then start fresh.
        try { global.localStorage.setItem(KEY + ".damaged", raw); } catch (e2) {}
        state = emptyData();
      }
    } else {
      state = emptyData();
    }
    if (!state.seeded) {            // starter habits: first run only
      state.habits = state.habits.concat(seedHabits(dateKey()));
      state.seeded = true;
      save();
    }
    return state;
  }

  /* ---------- habits ---------- */
  function habits() { return state.habits; }
  function getHabit(id) { for (var i = 0; i < state.habits.length; i++) if (state.habits[i].id === id) return state.habits[i]; return null; }

  function clean(f, base) {
    var tmp = normalize({ habits: [Object.assign({}, base || {}, f)] });
    return tmp.habits[0];
  }
  function addHabit(f) {
    var h = clean(Object.assign({ id: newId(), createdAt: dateKey() }, f));
    state.habits.push(h);
    save();
    return h;
  }
  function updateHabit(id, f) {
    var cur = getHabit(id);
    if (!cur) return null;
    var next = clean(Object.assign({}, cur, f, { id: id, createdAt: cur.createdAt }));
    Object.assign(cur, next);
    save();
    return cur;
  }
  function deleteHabit(id) {
    state.habits = state.habits.filter(function (h) { return h.id !== id; });
    Object.keys(state.checks).forEach(function (k) {
      delete state.checks[k][id];
      if (!Object.keys(state.checks[k]).length) delete state.checks[k];
    });
    save();
  }
  function moveHabit(id, dir) {            // dir: -1 up, +1 down
    var i = state.habits.findIndex(function (h) { return h.id === id; });
    var j = i + dir;
    if (i < 0 || j < 0 || j >= state.habits.length) return false;
    var t = state.habits[i]; state.habits[i] = state.habits[j]; state.habits[j] = t;
    save();
    return true;
  }

  /* ---------- schedule, check-offs, streaks ---------- */
  function isScheduled(h, key) {
    return h.schedule.type === "daily" || h.schedule.days.indexOf(weekday(key)) !== -1;
  }
  function getCount(id, key, checks) {
    var day = (checks || state.checks)[key];
    return day && day[id] ? day[id] : 0;
  }
  function setCount(id, key, n) {
    var h = getHabit(id);
    if (!h) return 0;
    if (!canEditDay(key)) return getCount(id, key);
    n = Math.max(0, Math.min(h.timesPerDay, n));
    if (n > 0) { state.checks[key] = state.checks[key] || {}; state.checks[key][id] = n; }
    else if (state.checks[key]) { delete state.checks[key][id]; if (!Object.keys(state.checks[key]).length) delete state.checks[key]; }
    save();
    return n;
  }
  function isComplete(h, key, checks) { return getCount(h.id, key, checks) >= h.timesPerDay; }
  // One tap: +1 until the habit is complete; tapping a completed habit undoes one.
  function tap(id, key) {
    var h = getHabit(id); if (!h) return 0;
    var c = getCount(id, key);
    return setCount(id, key, c >= h.timesPerDay ? c - 1 : c + 1);
  }
  function undo(id, key) { return setCount(id, key, getCount(id, key) - 1); }

  // A day counts only when ALL check-offs are done. Days not on the schedule are skipped
  // (they neither add to nor break the streak). Today does not break the streak while it is unfinished.
  function habitStart(h, todayKey, checks) {   // first day this habit counts (created, or earliest check-off)
    var start = h.createdAt;
    Object.keys(checks).forEach(function (k) { if (checks[k][h.id] && k < start) start = k; });
    return start > todayKey ? todayKey : start;
  }
  function streaks(h, todayKey, checks) {
    checks = checks || state.checks;
    var start = habitStart(h, todayKey, checks);
    var run = 0, best = 0, k = start;
    while (k <= todayKey) {
      if (isScheduled(h, k)) {
        if (isComplete(h, k, checks)) { run++; if (run > best) best = run; }
        else if (k < todayKey) run = 0;
      }
      k = addDays(k, 1);
    }
    return { current: run, best: best };
  }

  /* ---------- wake-up log (one entry per day) ---------- */
  function getWake(key) { return state.wake[key] || ""; }
  function setWake(key, time) {
    if (!canEditDay(key) || !TIME_RE.test(time)) return false;
    state.wake[key] = time; save(); return true;
  }
  function clearWake(key) {
    if (!canEditDay(key)) return;
    delete state.wake[key]; save();
  }

  /* ---------- daily check-in ---------- */
  function getCheckin(key) { return state.checkins[key] || { mood: null, note: "" }; }
  function setCheckin(key, mood, note) {
    if (!canEditDay(key)) return;
    mood = mood === null || mood === undefined ? null : clampInt(mood, 1, 5, null);
    note = String(note || "").trim().slice(0, 280);
    if (mood === null && !note) delete state.checkins[key];
    else state.checkins[key] = { mood: mood, note: note };
    save();
  }

  /* ---------- stats ---------- */
  // Completion counts every check-off: a 2x-a-day habit needs 2 each scheduled day.
  // Only scheduled days count, and only days from when the habit started.
  function dayRatio(h, key, start, checks) {
    if (key < start || !isScheduled(h, key)) return null;
    return { done: Math.min(getCount(h.id, key, checks), h.timesPerDay), need: h.timesPerDay };
  }
  function completion(h, todayKey, days, checks) {
    checks = checks || state.checks;
    var start = habitStart(h, todayKey, checks), done = 0, need = 0, sched = 0;
    for (var i = 0; i < days; i++) {
      var r = dayRatio(h, addDays(todayKey, -i), start, checks);
      if (r) { done += r.done; need += r.need; sched++; }
    }
    return { done: done, need: need, days: sched, pct: need ? Math.round(done / need * 100) : null };
  }
  // 5 weeks (Mon..Sun rows) ending with the current week. filterId = one habit, or "all".
  function heatmap(todayKey, filterId, checks) {
    checks = checks || state.checks;
    var hs = filterId && filterId !== "all" ? state.habits.filter(function (h) { return h.id === filterId; }) : state.habits;
    var starts = hs.map(function (h) { return habitStart(h, todayKey, checks); });
    var offset = (weekday(todayKey) + 6) % 7;
    var first = addDays(todayKey, -offset - 28), weeks = [];
    for (var w = 0; w < 5; w++) {
      var row = [];
      for (var d = 0; d < 7; d++) {
        var key = addDays(first, w * 7 + d);
        if (key > todayKey) { row.push({ key: key, future: true, pct: null }); continue; }
        var done = 0, need = 0;
        hs.forEach(function (h, i) { var r = dayRatio(h, key, starts[i], checks); if (r) { done += r.done; need += r.need; } });
        row.push({ key: key, future: false, today: key === todayKey, pct: need ? Math.round(done / need * 100) : null });
      }
      weeks.push(row);
    }
    return weeks;
  }
  function wakeStats(todayKey, days) {
    var sum = 0, n = 0;
    for (var i = 0; i < days; i++) {
      var t = state.wake[addDays(todayKey, -i)];
      if (t) { sum += parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3), 10); n++; }
    }
    return { avgMinutes: n ? Math.round(sum / n) : null, logged: n, days: days };
  }
  function moodStats(todayKey, days) {
    var sum = 0, n = 0;
    for (var i = 0; i < days; i++) {
      var c = state.checkins[addDays(todayKey, -i)];
      if (c && c.mood) { sum += c.mood; n++; }
    }
    return { avg: n ? Math.round(sum / n * 10) / 10 : null, count: n };
  }
  function recentNotes(limit) {
    return Object.keys(state.checkins).filter(function (k) { return state.checkins[k].note; }).sort().reverse().slice(0, limit)
      .map(function (k) { return { key: k, mood: state.checkins[k].mood, note: state.checkins[k].note }; });
  }

  /* ---------- theme ---------- */
  function getTheme() { var t = state.settings.theme; return t === "light" || t === "dark" ? t : "auto"; }
  function setTheme(t) { state.settings.theme = t === "light" || t === "dark" ? t : "auto"; save(); }

  /* ---------- reminders: which ones already rang today ---------- */
  function wasFired(key, id, time) { return !!(state.fired[key] && state.fired[key][id + "|" + time]); }
  function markFired(key, id, time) {
    state.fired[key] = state.fired[key] || {};
    state.fired[key][id + "|" + time] = 1;
    var cutoff = addDays(key, -3);
    Object.keys(state.fired).forEach(function (k) { if (k < cutoff) delete state.fired[k]; });
    save();
  }
  function allReminders() {      // every reminder as {time, habit}, sorted by time
    var out = [];
    state.habits.forEach(function (h) { h.reminders.forEach(function (t) { out.push({ time: t, habit: h }); }); });
    return out.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
  }

  /* ---------- export / import ---------- */
  function exportData() {
    return { app: "discipline", schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(),
             seeded: true, habits: state.habits, checks: state.checks, checkins: state.checkins,
             wake: state.wake, settings: state.settings };
  }
  // Check a backup WITHOUT changing anything. Returns {ok, error, summary, data}.
  function inspectImport(obj) {
    if (typeof obj === "string") { try { obj = JSON.parse(obj); } catch (e) { return { ok: false, error: "That file is not valid JSON." }; } }
    if (!obj || typeof obj !== "object" || obj.app !== "discipline") return { ok: false, error: "That file is not a Discipline backup." };
    if ((obj.schemaVersion || 1) > SCHEMA_VERSION) return { ok: false, error: "That backup is from a newer version of the app." };
    if (!Array.isArray(obj.habits)) return { ok: false, error: "That backup has no habits list." };
    var data = normalize(migrate(JSON.parse(JSON.stringify(obj))));
    data.seeded = true;
    return { ok: true, data: data, exportedAt: obj.exportedAt || "",
             summary: { habits: data.habits.length, checkDays: Object.keys(data.checks).length,
                        checkins: Object.keys(data.checkins).length, wakes: Object.keys(data.wake).length } };
  }
  function importData(obj) {
    var r = inspectImport(obj);
    if (!r.ok) return r;
    state = r.data;
    save();
    return { ok: true, summary: r.summary };
  }

  global.Store = {
    COLORS: COLORS, SCHEMA_VERSION: SCHEMA_VERSION,
    init: init, today: today, dateKey: dateKey, parseKey: parseKey, addDays: addDays, timeNow: timeNow,
    minutesNow: minutesNow, canEditDay: canEditDay, DAY_TZ: DAY_TZ, DAY_START_HOUR: DAY_START_HOUR,
    habits: habits, getHabit: getHabit, addHabit: addHabit, updateHabit: updateHabit, deleteHabit: deleteHabit, moveHabit: moveHabit,
    isScheduled: isScheduled, getCount: getCount, isComplete: isComplete, tap: tap, undo: undo, streaks: streaks,
    getWake: getWake, setWake: setWake, clearWake: clearWake, getCheckin: getCheckin, setCheckin: setCheckin,
    exportData: exportData, importData: importData, inspectImport: inspectImport, normalize: normalize,
    completion: completion, heatmap: heatmap, wakeStats: wakeStats, moodStats: moodStats, recentNotes: recentNotes,
    getTheme: getTheme, setTheme: setTheme, wasFired: wasFired, markFired: markFired, allReminders: allReminders,
    storageOK: function () { return storageOK; }, lastError: function () { return lastError; }
  };
})(window);
