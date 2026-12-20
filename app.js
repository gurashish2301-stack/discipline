/* =====================================================================
   Discipline - screens (app.js)
   Draws Today / Stats / Settings, the habit editor and the alarm card,
   and runs the in-app reminder timer.
   Data and rules live in store.js; sound/speech and alarm links in alarm.js.
   To change wording, edit the text in the render functions below.
   ===================================================================== */
(function () {
  "use strict";

  var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MOODS = [
    { v: 1, e: "\uD83D\uDE1E", label: "Very low" },
    { v: 2, e: "\uD83D\uDE41", label: "Low" },
    { v: 3, e: "\uD83D\uDE10", label: "Okay" },
    { v: 4, e: "\uD83D\uDE42", label: "Good" },
    { v: 5, e: "\uD83D\uDE04", label: "Great" }
  ];
  // Emoji shown as quick picks in the habit editor (you can also type your own)
  var EMOJI_CHOICES = ["\u2705", "\uD83D\uDCAA", "\uD83E\uDDF4", "\uD83D\uDEBF", "\uD83E\uDDD8", "\uD83D\uDCDA", "\uD83D\uDCA7", "\uD83C\uDFC3",
                       "\uD83E\uDD57", "\uD83D\uDECF\uFE0F", "\u270D\uFE0F", "\uD83E\uDDF9", "\uD83D\uDC8A", "\uD83C\uDFB8", "\uD83D\uDCB0", "\uD83D\uDE4F"];

  // REMINDER SETTINGS: how often the app checks, how late a reminder may still ring, and snooze length
  var CHECK_EVERY_MS = 20 * 1000;
  var LATE_MINUTES = 30;
  var SNOOZE_MINUTES = 10;

  var ui = {
    tab: "today",          // today | stats | settings
    view: "main",          // main | habits | edit
    manageFrom: "today",
    today: "",
    day: "",               // the day currently shown on the Today screen (today or an earlier day)
    draft: null,           // habit being edited (id null = new habit)
    error: "",
    confirmDelete: false,
    moodDraft: undefined,
    noteDraft: undefined,
    statsFilter: "all",
    pendingImport: null,   // a backup file waiting for "Replace?"
    backupMsg: "",
    soundMsg: "",
    alarm: null,           // the reminder currently on screen
    queue: [],             // reminders waiting to be shown
    snoozes: []            // {id, time, due}
  };

  var root = document.getElementById("app");
  var toastEl = document.getElementById("toast");
  var alarmEl = document.getElementById("alarm");
  var toastTimer;

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 1800);
  }
  function fmt12(t) {
    if (!t) return "";
    var p = t.split(":"), h = +p[0], m = p[1];
    return (h % 12 === 0 ? 12 : h % 12) + ":" + m + " " + (h < 12 ? "AM" : "PM");
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function fmtMin(total) { return fmt12(pad2(Math.floor(total / 60)) + ":" + pad2(total % 60)); }
  function toMin(t) { return parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10); }
  function prettyDate(key) { return Store.parseKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
  function viewedDay() {
    var d = ui.day || ui.today;
    if (!d || d > ui.today) d = ui.today;
    return d;
  }
  function isViewingToday() { return viewedDay() === ui.today; }
  function openDay(key) {
    if (!key || key > ui.today) return;
    ui.day = key;
    ui.tab = "today";
    ui.view = "main";
    ui.moodDraft = undefined;
    ui.noteDraft = undefined;
  }
  function scheduleText(h) {
    var s = h.schedule.type === "daily" ? "Every day" : h.schedule.days.map(function (d) { return DAY_NAMES[d]; }).join(", ");
    return s + (h.timesPerDay > 1 ? " \u00B7 " + h.timesPerDay + "\u00D7 a day" : "") + (h.reminders.length ? " \u00B7 \uD83D\uDD14 " + h.reminders.length : "");
  }
  function firstEmoji(s) {
    s = String(s || "").trim();
    if (!s) return "";
    try {
      if (window.Intl && Intl.Segmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s))[0].segment;
    } catch (e) {}
    return Array.from(s)[0];
  }
  function sortTimes(list) {
    return list.filter(function (t, i, a) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) && a.indexOf(t) === i; }).sort();
  }

  /* ---------- dark mode ---------- */
  function applyTheme() {
    var t = Store.getTheme();
    document.documentElement.setAttribute("data-theme", t);
    var dark = t === "dark" || (t === "auto" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0F131B" : "#1F3A5F");
  }

  /* ---------- phone alarm buttons (only the ones for this kind of phone) ---------- */
  function alarmButtons(time, name, live) {
    var out = "", d = ' data-time="' + time + '"' + (live ? ' data-live="1"' : '') + ' data-name="' + esc(name) + '"';
    if (Alarm.isIOS()) out += '<a class="btn small alarm-btn ios-alarm" href="' + esc(Alarm.iosUrl(time, name)) + '"' + d + '>Set iPhone alarm</a>';
    if (Alarm.isAndroid()) out += '<a class="btn small alarm-btn android-alarm" href="' + esc(Alarm.androidUrl(time, name)) + '"' + d + '>Set Android alarm <em>(experimental)</em></a>';
    return out;
  }

  /* ---------- Today screen ---------- */
  function habitCard(h, T, scheduled) {
    var n = h.timesPerDay, c = Math.min(Store.getCount(h.id, T), n);
    var done = c >= n;
    var st = Store.streaks(h, ui.today);
    var pct = Math.round(c / n * 100);
    var dayWord = isViewingToday() ? "today" : "this day";
    var streakText = (st.current > 0 ? "\uD83D\uDD25 " : "") + st.current + " streak \u00B7 best " + st.best;
    var cls = "card habit" + (done ? " done" : "") + (scheduled ? "" : " rest");
    var check = '<span class="check" style="--c:' + h.color + ';--p:' + pct + '%">' +
      (done ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'
            : (n > 1 ? '<b>' + c + '/' + n + '</b>' : '<span class="emoji-in">' + esc(h.emoji) + '</span>')) + '</span>';
    var body = '<span class="habit-text"><span class="habit-name"><span class="h-emoji">' + esc(h.emoji) + '</span> <span class="h-label">' + esc(h.name) + '</span></span>' +
      '<span class="habit-meta">' + esc(streakText) + (n > 1 ? " \u00B7 " + c + " of " + n + " " + dayWord : "") + '</span></span>';
    var right = "";
    if (!scheduled) right = '<span class="pill">Rest day</span>';
    else if (done) right = '<span class="pill pill-done">Done</span>';
    else if (n > 1) right = '<span class="pill">' + c + '/' + n + '</span>';
    var undoBtn = scheduled && c > 0 && !done ? '<button class="undo" data-action="undo" data-id="' + h.id + '" aria-label="Undo one check-off for ' + esc(h.name) + '">Undo</button>' : "";
    var main = scheduled
      ? '<button class="habit-main" data-action="tap" data-id="' + h.id + '" aria-label="' + esc(h.name) + ': ' + c + ' of ' + n + ' done. Tap to ' + (done ? 'undo' : 'check off') + '">' + check + body + right + '</button>'
      : '<div class="habit-main">' + check + body + right + '</div>';
    return '<article class="' + cls + '" style="--c:' + h.color + '" data-habit="' + h.id + '">' + main + undoBtn + '</article>';
  }

  function wakeCard(T) {
    var w = Store.getWake(T);
    if (w) {
      return '<section class="card block" id="wake-card"><div class="block-head"><h2>Wake-up time</h2><button class="link" data-action="wake-clear">Clear</button></div>' +
        '<div class="wake-row"><span class="wake-big" id="wake-text">' + esc(fmt12(w)) + '</span>' +
        '<label class="time-edit">Edit <input type="time" id="wake-time" value="' + w + '" aria-label="Wake-up time"></label></div></section>';
    }
    if (!isViewingToday()) {
      return '<section class="card block" id="wake-card"><div class="block-head"><h2>Wake-up time</h2></div>' +
        '<div class="wake-row"><label class="time-edit">Set <input type="time" id="wake-time" value="" aria-label="Set wake-up time"></label></div></section>';
    }
    return '<section class="card block" id="wake-card"><div class="block-head"><h2>Wake-up time</h2></div>' +
      '<div class="wake-row"><button class="btn primary" data-action="wake-now">I woke up now</button>' +
      '<label class="time-edit">or set <input type="time" id="wake-time" value="" aria-label="Set wake-up time"></label></div></section>';
  }

  function checkinCard(T) {
    var saved = Store.getCheckin(T);
    var mood = ui.moodDraft !== undefined ? ui.moodDraft : saved.mood;
    var note = ui.noteDraft !== undefined ? ui.noteDraft : saved.note;
    var moods = MOODS.map(function (m) {
      return '<button class="mood' + (mood === m.v ? " on" : "") + '" data-action="mood" data-mood="' + m.v + '" aria-label="Mood ' + m.v + ': ' + m.label + '" aria-pressed="' + (mood === m.v) + '">' + m.e + '</button>';
    }).join("");
    var isSaved = (saved.mood !== null || saved.note) && saved.mood === mood && saved.note === note;
    var dayAsk = isViewingToday() ? "How was today?" : "How was this day?";
    var notePh = isViewingToday() ? "One line about today" : "One line about this day";
    return '<section class="card block" id="checkin-card"><div class="block-head"><h2>Daily check-in</h2>' +
      (isSaved ? '<span class="saved-tag" id="checkin-saved">Saved \u2713</span>' : '') + '</div>' +
      '<p class="sub">' + dayAsk + '</p><div class="moods">' + moods + '</div>' +
      '<div class="note-row"><input type="text" id="note" maxlength="140" placeholder="' + notePh + '" value="' + esc(note) + '" aria-label="One-line note">' +
      '<button class="btn" data-action="save-note">Save</button></div></section>';
  }

  function dayNav(T) {
    var dateText = Store.parseKey(T).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
    var nextDisabled = T >= ui.today ? " disabled" : "";
    var html = '<div class="day-nav" id="day-nav">' +
      '<button type="button" class="icon-btn" data-action="prev-day" aria-label="Previous day">\u2039</button>' +
      '<div class="day-nav-date" id="today-date">' + esc(dateText) + '</div>' +
      '<button type="button" class="icon-btn" data-action="next-day" aria-label="Next day"' + nextDisabled + '>\u203A</button>' +
      '</div>';
    if (T !== ui.today) html += '<button type="button" class="link back-today" data-action="go-today">Back to today</button>';
    return html;
  }

  function renderToday() {
    var T = viewedDay(), hs = Store.habits();
    var sched = hs.filter(function (h) { return Store.isScheduled(h, T); });
    var rest = hs.filter(function (h) { return !Store.isScheduled(h, T); });
    var done = sched.filter(function (h) { return Store.isComplete(h, T); }).length;
    var pct = sched.length ? Math.round(done / sched.length * 100) : 0;
    var title = T === ui.today ? "Today" : "Earlier day";
    var progressLabel = T === ui.today ? "Today\u2019s progress" : "This day\u2019s progress";
    var emptyHabits = T === ui.today ? "No habits today" : "No habits this day";
    var restTitle = T === ui.today ? "Not scheduled today" : "Not scheduled this day";

    var html = '<header class="header header-day"><div><p class="header-kicker">Discipline</p><h1 class="header-title">' + title + '</h1></div></header>';
    html += '<main class="content">';
    html += dayNav(T);
    if (!Store.storageOK()) html += '<div class="banner" role="alert">This browser is not letting the app save. Your changes may be lost when you close it.</div>';
    html += '<section class="card summary"><div><p class="card-label">' + progressLabel + '</p><p class="summary-big" id="summary">' +
      (sched.length ? done + ' <span>of ' + sched.length + ' done</span>' : '<span>' + emptyHabits + '</span>') + '</p></div>' +
      '<div class="ring" aria-hidden="true"><svg viewBox="0 0 36 36"><circle class="ring-bg" cx="18" cy="18" r="15.9"></circle>' +
      '<circle class="ring-fg" cx="18" cy="18" r="15.9" pathLength="100" stroke-dasharray="' + pct + ' 100"></circle></svg><span id="ring-pct">' + pct + '%</span></div></section>';
    html += wakeCard(T);
    html += '<div class="section-head"><h2 class="section-title">Your habits</h2><button class="link" data-action="manage">Edit habits</button></div>';
    if (!hs.length) {
      html += '<div class="card empty"><p>No habits yet.</p><button class="btn primary" data-action="add-habit">Add your first habit</button></div>';
    } else {
      html += sched.map(function (h) { return habitCard(h, T, true); }).join("");
      if (rest.length) html += '<h3 class="rest-title">' + restTitle + '</h3>' + rest.map(function (h) { return habitCard(h, T, false); }).join("");
    }
    html += checkinCard(T);
    html += '</main>';
    return html;
  }

  /* ---------- Stats screen ---------- */
  function pctText(c) { return c.pct === null ? "\u2014" : c.pct + "%"; }
  function bar(c, color) {
    return '<span class="bar"><span class="bar-fill" style="width:' + (c.pct || 0) + '%;background:' + color + '"></span></span>';
  }

  function renderStats() {
    var T = ui.today, hs = Store.habits();
    var html = '<header class="header"><div><p class="header-kicker">Discipline</p><h1 class="header-title">Stats</h1></div></header><main class="content">';
    if (!hs.length) return html + '<div class="card empty"><p>Add a habit to see stats.</p></div></main>';

    // per-habit completion and streaks
    html += '<h2 class="section-title pad">Completion</h2><p class="fine">Counts every check-off on the days a habit is scheduled (a 2\u00D7 a day habit needs 2 each day).</p>';
    hs.forEach(function (h) {
      var c7 = Store.completion(h, T, 7), c30 = Store.completion(h, T, 30), st = Store.streaks(h, T);
      html += '<article class="card stat-habit" style="--c:' + h.color + '" data-habit="' + h.id + '">' +
        '<div class="stat-title"><span class="h-emoji">' + esc(h.emoji) + '</span> <b>' + esc(h.name) + '</b><span class="stat-streak">\uD83D\uDD25 <span class="s-cur">' + st.current + '</span> now \u00B7 best <span class="s-best">' + st.best + '</span></span></div>' +
        '<div class="stat-line"><span>7 days</span>' + bar(c7, h.color) + '<b class="p7">' + pctText(c7) + '</b></div>' +
        '<div class="stat-line"><span>30 days</span>' + bar(c30, h.color) + '<b class="p30">' + pctText(c30) + '</b></div></article>';
    });

    // heatmap
    var f = ui.statsFilter !== "all" && !Store.getHabit(ui.statsFilter) ? "all" : ui.statsFilter;
    var chips = '<button class="chip' + (f === "all" ? " on" : "") + '" data-action="filter" data-v="all">All</button>' + hs.map(function (h) {
      return '<button class="chip' + (f === h.id ? " on" : "") + '" data-action="filter" data-v="' + h.id + '">' + esc(h.emoji) + ' ' + esc(h.name) + '</button>';
    }).join("");
    var weeks = Store.heatmap(T, f);
    var head = ["M", "T", "W", "T", "F", "S", "S"].map(function (d) { return '<span class="hm-head">' + d + '</span>'; }).join("");
    var cells = weeks.map(function (row) {
      return row.map(function (c) {
        var day = +c.key.slice(8);
        if (c.future) return '<span class="hm-cell future" data-key="' + c.key + '" aria-hidden="true"></span>';
        var style = c.pct === null ? "" : ' style="--a:' + (0.18 + 0.82 * c.pct / 100).toFixed(2) + '"';
        var cls = "hm-cell" + (c.pct === null ? " none" : c.pct === 0 ? " zero" : c.pct === 100 ? " full" : " part") + (c.today ? " today" : "");
        var label = prettyDate(c.key) + ": " + (c.pct === null ? "nothing scheduled" : c.pct + "%") + ". Open this day";
        return '<button type="button" class="' + cls + '"' + style + ' data-action="open-day" data-key="' + c.key + '" data-pct="' + (c.pct === null ? "" : c.pct) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' + day + '</button>';
      }).join("");
    }).join("");
    html += '<h2 class="section-title pad">Last 5 weeks</h2><p class="fine">Tap a day to open it and edit that day.</p><section class="card block"><div class="chips scroll" id="hm-filter">' + chips + '</div>' +
      '<div class="heatmap" id="heatmap">' + head + cells + '</div>' +
      '<div class="legend"><span>Less</span><i class="hm-cell zero"></i><i class="hm-cell part" style="--a:0.5"></i><i class="hm-cell full"></i><span>All done</span></div></section>';

    // wake-up
    var w7 = Store.wakeStats(T, 7), w30 = Store.wakeStats(T, 30);
    function wakeLine(w, id, label) {
      return '<div class="kv"><span>' + label + '</span><span><b id="' + id + '-avg">' + (w.avgMinutes === null ? "\u2014" : fmtMin(w.avgMinutes)) + '</b> <small id="' + id + '-n">' + w.logged + ' of ' + w.days + ' days logged</small></span></div>';
    }
    html += '<h2 class="section-title pad">Wake-up time</h2><section class="card block">' + wakeLine(w7, "w7", "Last 7 days") + wakeLine(w30, "w30", "Last 30 days") + '</section>';

    // mood and notes
    var m7 = Store.moodStats(T, 7), m30 = Store.moodStats(T, 30), notes = Store.recentNotes(5);
    function moodLine(m, id, label) {
      return '<div class="kv"><span>' + label + '</span><span><b id="' + id + '-avg">' + (m.avg === null ? "\u2014" : m.avg.toFixed(1) + " / 5") + '</b> <small id="' + id + '-n">' + m.count + ' check-in' + (m.count === 1 ? "" : "s") + '</small></span></div>';
    }
    html += '<h2 class="section-title pad">Mood</h2><section class="card block">' + moodLine(m7, "m7", "Last 7 days") + moodLine(m30, "m30", "Last 30 days");
    if (notes.length) {
      html += '<ul class="notes" id="recent-notes">' + notes.map(function (n) {
        var mo = MOODS.filter(function (x) { return x.v === n.mood; })[0];
        return '<li><span class="note-date">' + esc(prettyDate(n.key)) + '</span> <span>' + (mo ? mo.e : "") + '</span> <span class="note-text">' + esc(n.note) + '</span></li>';
      }).join("") + '</ul>';
    } else html += '<p class="sub">No notes yet.</p>';
    return html + '</section></main>';
  }

  /* ---------- Settings screen ---------- */
  function renderSettings() {
    var n = Store.habits().length, theme = Store.getTheme();
    var html = '<header class="header"><div><p class="header-kicker">Discipline</p><h1 class="header-title">Settings</h1></div></header><main class="content">';
    html += '<section class="card block"><h2>Habits</h2><p class="sub">You have ' + n + ' habit' + (n === 1 ? '' : 's') + '.</p><button class="btn primary" data-action="manage">Manage habits</button></section>';

    html += '<section class="card block"><h2>Appearance</h2><p class="sub">Dark mode</p><div class="seg" id="theme-seg">' +
      [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(function (o) {
        return '<button type="button" class="' + (theme === o[0] ? "on" : "") + '" data-action="theme" data-v="' + o[0] + '" aria-pressed="' + (theme === o[0]) + '">' + o[1] + '</button>';
      }).join("") + '</div><p class="fine">Auto follows your phone\u2019s setting.</p></section>';

    html += '<section class="card block"><h2>Backup</h2><p class="sub">Everything is saved on this phone only. Export a backup file now and then, in case you switch phones or clear browser data.</p>' +
      '<div class="row"><button class="btn primary" data-action="export">Export backup</button><button class="btn" data-action="import-pick">Import backup</button></div>' +
      '<input type="file" id="import-file" accept=".json,application/json" hidden>';
    if (ui.backupMsg) html += '<p class="status" id="backup-msg" role="status">' + esc(ui.backupMsg) + '</p>';
    if (ui.pendingImport) {
      var s = ui.pendingImport.summary;
      html += '<div class="confirm" id="import-confirm"><p><b>Replace everything on this phone with this backup?</b></p><p class="fine">The backup has ' + s.habits + ' habit' + (s.habits === 1 ? '' : 's') + ', ' + s.checkDays + ' day' + (s.checkDays === 1 ? '' : 's') + ' of check-offs, ' + s.checkins + ' check-in' + (s.checkins === 1 ? '' : 's') + ' and ' + s.wakes + ' wake-up time' + (s.wakes === 1 ? '' : 's') + '. What is on this phone now will be overwritten.</p>' +
        '<div class="row"><button class="btn danger-btn" data-action="import-yes">Replace</button><button class="btn" data-action="import-no">Cancel</button></div></div>';
    }
    html += '</section>';

    html += '<section class="card block"><h2>Reminders</h2><p class="sub">Reminders ring inside the app while it is open. Tap once to allow sound, then check you hear it.</p>' +
      '<button class="btn" data-action="sound-test">Allow sound (test)</button>' +
      (ui.soundMsg ? '<p class="status" id="sound-msg" role="status">' + esc(ui.soundMsg) + '</p>' : '') +
      '<p class="fine">To be reminded while the app is closed, set a phone alarm for each reminder (below). Add the times when you edit a habit.</p></section>';

    var rems = Store.allReminders();
    html += '<section class="card block"><h2>Phone alarms to set</h2><p class="sub">Every reminder you added. Set these as repeating alarms in your phone\u2019s Clock app so they ring even when this app is closed.</p>';
    if (!rems.length) html += '<p class="fine" id="alarm-list-empty">No reminders yet. Add some when you edit a habit.</p>';
    else html += '<ul class="alarm-list" id="alarm-list">' + rems.map(function (r) {
      return '<li><span class="al-time">' + esc(fmt12(r.time)) + '</span><span class="al-label">' + esc(r.habit.emoji) + ' ' + esc(r.habit.name) + '</span><span class="al-btns">' + alarmButtons(r.time, r.habit.name, false) + '</span></li>';
    }).join("") + '</ul>';
    html += '</section></main>';
    return html;
  }

  /* ---------- Habit list (manage) ---------- */
  function renderManage() {
    var hs = Store.habits();
    var html = '<header class="header"><div><p class="header-kicker">Discipline</p><h1 class="header-title">Habits</h1></div><button class="btn" data-action="back">Done</button></header><main class="content">';
    if (!hs.length) html += '<div class="card empty"><p>No habits yet.</p></div>';
    html += hs.map(function (h, i) {
      return '<article class="card manage-row" style="--c:' + h.color + '" data-habit="' + h.id + '"><span class="m-emoji">' + esc(h.emoji) + '</span>' +
        '<span class="habit-text"><span class="habit-name">' + esc(h.name) + '</span><span class="habit-meta">' + esc(scheduleText(h)) + '</span></span>' +
        '<span class="m-actions"><button class="icon-btn" data-action="move" data-dir="-1" data-id="' + h.id + '" aria-label="Move ' + esc(h.name) + ' up"' + (i === 0 ? ' disabled' : '') + '>\u25B2</button>' +
        '<button class="icon-btn" data-action="move" data-dir="1" data-id="' + h.id + '" aria-label="Move ' + esc(h.name) + ' down"' + (i === hs.length - 1 ? ' disabled' : '') + '>\u25BC</button>' +
        '<button class="icon-btn" data-action="edit" data-id="' + h.id + '" aria-label="Edit ' + esc(h.name) + '">\u270E</button></span></article>';
    }).join("");
    html += '<button class="btn primary wide" data-action="add-habit">+ Add habit</button></main>';
    return html;
  }

  /* ---------- Habit editor ---------- */
  function remindersField(d) {
    var rows = d.reminders.map(function (t, i) {
      return '<div class="rem-row"><div class="rem-top"><input type="time" class="rem-time" data-i="' + i + '" value="' + t + '" aria-label="Reminder time ' + (i + 1) + '">' +
        '<button type="button" class="icon-btn" data-action="rem-remove" data-i="' + i + '" aria-label="Remove reminder ' + t + '">\u2715</button></div>' +
        '<div class="rem-alarms">' + alarmButtons(t, d.name.trim() || "Habit", true) + '</div></div>';
    }).join("");
    return '<div class="field"><span>Reminders</span><div id="rem-list">' + (rows || '<p class="fine" id="rem-empty">No reminder times yet.</p>') + '</div>' +
      '<button type="button" class="btn small" data-action="rem-add">+ Add reminder time</button>' +
      '<div class="helper" id="helper"><p class="fine"><b>Quick fill:</b> every few hours between two times (good for water).</p>' +
      '<div class="helper-row"><label>Every <input type="number" id="h-n" min="1" max="12" value="' + d.helper.n + '"> hours</label>' +
      '<label>from <input type="time" id="h-from" value="' + d.helper.from + '"></label><label>to <input type="time" id="h-to" value="' + d.helper.to + '"></label></div>' +
      '<button type="button" class="btn small" data-action="rem-fill">Fill in times</button> <span class="fine">(replaces the list above)</span></div>' +
      '<p class="fine">Reminders ring in the app while it is open. For a ring when the app is closed, use the alarm buttons' + (Alarm.isIOS() || Alarm.isAndroid() ? '' : ' (they appear on iPhone and Android)') + ', or see \u201CPhone alarms to set\u201D in Settings.</p></div>';
  }

  function renderEdit() {
    var d = ui.draft, isNew = !d.id;
    var emoji = EMOJI_CHOICES.map(function (e) {
      return '<button type="button" class="chip' + (d.emoji === e ? " on" : "") + '" data-action="d-emoji" data-v="' + e + '" aria-label="Emoji ' + e + '">' + e + '</button>';
    }).join("");
    var colors = Store.COLORS.map(function (c) {
      return '<button type="button" class="swatch' + (d.color === c ? " on" : "") + '" style="background:' + c + '" data-action="d-color" data-v="' + c + '" aria-label="Colour ' + c + '"></button>';
    }).join("");
    var days = DAY_NAMES.map(function (n, i) {
      return '<button type="button" class="chip day' + (d.days.indexOf(i) !== -1 ? " on" : "") + '" data-action="d-day" data-v="' + i + '" aria-pressed="' + (d.days.indexOf(i) !== -1) + '">' + n + '</button>';
    }).join("");
    var html = '<header class="header"><div><p class="header-kicker">Discipline</p><h1 class="header-title">' + (isNew ? "New habit" : "Edit habit") + '</h1></div><button class="btn" data-action="cancel-edit">Cancel</button></header><main class="content">';
    if (ui.error) html += '<div class="banner" role="alert" id="edit-error">' + esc(ui.error) + '</div>';
    html += '<section class="card form">' +
      '<label class="field"><span>Name</span><input type="text" id="f-name" maxlength="40" value="' + esc(d.name) + '" placeholder="e.g. Read 10 pages"></label>' +
      '<div class="field"><span>Emoji</span><div class="chips">' + emoji + '</div><input type="text" id="f-emoji" maxlength="8" value="' + esc(d.emoji) + '" aria-label="Type your own emoji" class="emoji-input"></div>' +
      '<div class="field"><span>Colour</span><div class="swatches">' + colors + '</div></div>' +
      '<div class="field"><span>Schedule</span><div class="seg"><button type="button" class="' + (d.mode === "daily" ? "on" : "") + '" data-action="d-mode" data-v="daily">Every day</button>' +
      '<button type="button" class="' + (d.mode === "weekdays" ? "on" : "") + '" data-action="d-mode" data-v="weekdays">Chosen days</button></div>' +
      (d.mode === "weekdays" ? '<div class="chips days">' + days + '</div>' : '') + '</div>' +
      '<div class="field"><span>Times per day</span><div class="stepper"><button type="button" class="icon-btn" data-action="d-times" data-v="-1" aria-label="Fewer times"' + (d.times <= 1 ? ' disabled' : '') + '>\u2212</button>' +
      '<b id="f-times">' + d.times + '</b><button type="button" class="icon-btn" data-action="d-times" data-v="1" aria-label="More times"' + (d.times >= 10 ? ' disabled' : '') + '>+</button></div></div>' +
      remindersField(d) + '</section>';
    html += '<button class="btn primary wide" data-action="save-habit">' + (isNew ? "Add habit" : "Save changes") + '</button>';
    if (!isNew) {
      html += ui.confirmDelete
        ? '<div class="card danger"><p>Delete this habit and its history? This can\u2019t be undone.</p><div class="row"><button class="btn danger-btn" data-action="delete-yes">Yes, delete</button><button class="btn" data-action="delete-no">Keep it</button></div></div>'
        : '<button class="btn danger-link wide" data-action="delete">Delete habit</button>';
    }
    return html + '</main>';
  }

  /* ---------- bottom nav ---------- */
  function renderNav() {
    function item(tab, label, svg) {
      var on = ui.tab === tab && ui.view !== "edit";
      return '<button class="nav-item' + (on ? " active" : "") + '" data-action="tab" data-tab="' + tab + '"' + (on ? ' aria-current="page"' : '') + '>' + svg + '<span>' + label + '</span></button>';
    }
    return '<nav class="nav" aria-label="Main">' +
      item("today", "Today", '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>') +
      item("stats", "Stats", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M12 20V4M19 20v-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>') +
      item("settings", "Settings", '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>') +
      '</nav>';
  }

  /* ---------- draw ---------- */
  function render() {
    var y = window.scrollY;
    var body;
    if (ui.view === "edit") body = renderEdit();
    else if (ui.view === "habits") body = renderManage();
    else if (ui.tab === "today") body = renderToday();
    else if (ui.tab === "stats") body = renderStats();
    else body = renderSettings();
    root.innerHTML = body + (ui.view === "edit" ? "" : renderNav());
    window.scrollTo(0, y);
  }

  /* ---------- editor draft ---------- */
  function newDraft(h) {
    var base = { helper: { n: 3, from: "09:00", to: "21:00" } };
    if (!h) return Object.assign(base, { id: null, name: "", emoji: "\u2705", color: Store.COLORS[0], mode: "daily", days: [], times: 1, reminders: [] });
    return Object.assign(base, { id: h.id, name: h.name, emoji: h.emoji, color: h.color, mode: h.schedule.type, days: h.schedule.days.slice(), times: h.timesPerDay, reminders: h.reminders.slice() });
  }
  function saveDraft() {
    var d = ui.draft;
    d.name = d.name.trim();
    if (!d.name) { ui.error = "Give the habit a name."; return render(); }
    if (d.mode === "weekdays" && !d.days.length) { ui.error = "Pick at least one day."; return render(); }
    var fields = { name: d.name, emoji: firstEmoji(d.emoji) || "\u2705", color: d.color,
                   schedule: { type: d.mode, days: d.mode === "weekdays" ? d.days.slice().sort() : [] }, timesPerDay: d.times,
                   reminders: sortTimes(d.reminders) };
    if (d.id) Store.updateHabit(d.id, fields); else Store.addHabit(fields);
    ui.draft = null; ui.error = ""; ui.confirmDelete = false; ui.view = "habits";
    render();
    if (!Store.storageOK()) toast("Could not save on this browser");
  }
  // "Every N hours between X and Y" -> list of times
  function fillTimes() {
    var d = ui.draft, n = parseInt(document.getElementById("h-n").value, 10);
    var from = document.getElementById("h-from").value, to = document.getElementById("h-to").value;
    d.helper = { n: n || 3, from: from || "09:00", to: to || "21:00" };
    if (!(n >= 1 && n <= 12) || !from || !to || toMin(to) < toMin(from)) { toast("Check the hours and the from / to times"); return false; }
    var out = [];
    for (var m = toMin(from); m <= toMin(to) && out.length < 24; m += n * 60) out.push(pad2(Math.floor(m / 60)) + ":" + pad2(m % 60));
    d.reminders = out;
    return true;
  }

  /* ---------- backup ---------- */
  function exportBackup() {
    try {
      var text = JSON.stringify(Store.exportData(), null, 2);
      var url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      var a = document.createElement("a");
      a.href = url; a.download = "discipline-backup-" + Store.today() + ".json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      ui.backupMsg = "Backup saved as " + a.download + ". Check your Downloads (or Files) app.";
    } catch (e) { ui.backupMsg = "Could not create the backup file."; }
  }
  function readImport(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var r = Store.inspectImport(String(fr.result));
      if (!r.ok) { ui.pendingImport = null; ui.backupMsg = r.error; }
      else { ui.pendingImport = { summary: r.summary, text: String(fr.result) }; ui.backupMsg = ""; }
      render();
    };
    fr.onerror = function () { ui.backupMsg = "Could not read that file."; render(); };
    fr.readAsText(file);
  }

  /* ---------- sound test ---------- */
  function soundTest() {
    Alarm.prime();
    var r = Alarm.ring("Time for your test reminder");
    ui.soundMsg = "Sound: " + (r.beep ? "played" : "not available") + ". Voice: " + (r.speech ? "spoken" : "not available") +
      ". Vibration: " + (r.vibrate ? "sent" : "not supported on this phone or browser (iPhone can\u2019t vibrate from web apps)") + ". If you heard nothing, turn the volume up and check silent mode.";
  }

  /* ---------- in-app alarm ---------- */
  function renderAlarm() {
    var a = ui.alarm;
    if (!a) { alarmEl.hidden = true; alarmEl.innerHTML = ""; return; }
    var h = Store.getHabit(a.id);
    if (!h) { ui.alarm = null; return renderAlarm(); }
    var T = ui.today, n = h.timesPerDay, c = Math.min(Store.getCount(h.id, T), n);
    alarmEl.innerHTML = '<div class="alarm-card" role="alertdialog" aria-modal="true" aria-labelledby="alarm-name">' +
      '<p class="alarm-kicker">\uD83D\uDD14 Reminder \u00B7 ' + esc(fmt12(a.time)) + (a.snoozed ? ' (snoozed)' : '') + '</p>' +
      '<div class="alarm-emoji" aria-hidden="true">' + esc(h.emoji) + '</div>' +
      '<h2 class="alarm-name" id="alarm-name">' + esc(h.name) + '</h2>' +
      (n > 1 ? '<p class="alarm-sub">' + c + ' of ' + n + ' done today</p>' : '<p class="alarm-sub">Not done yet today</p>') +
      '<button class="btn primary big" data-alarm="done">Done</button>' +
      '<button class="btn big" data-alarm="snooze">Snooze ' + SNOOZE_MINUTES + ' min</button>' +
      '<button class="btn big plain" data-alarm="dismiss">Dismiss</button></div>';
    alarmEl.hidden = false;
  }
  function speakText(h) { return "Time for " + h.name; }   // what the phone says out loud
  function showNextAlarm() {
    if (ui.alarm) return;
    while (ui.queue.length) {
      var next = ui.queue.shift(), h = Store.getHabit(next.id);
      if (!h || Store.isComplete(h, ui.today)) continue;
      ui.alarm = next;
      renderAlarm();
      Alarm.ring(speakText(h));
      return;
    }
    renderAlarm();
  }
  function closeAlarm() { ui.alarm = null; showNextAlarm(); render(); }
  function queueAlarm(item) {
    var dup = function (x) { return x.id === item.id && x.time === item.time; };
    if ((ui.alarm && dup(ui.alarm)) || ui.queue.some(dup)) return;
    ui.queue.push(item);
  }
  // Runs every ~20 seconds, and when the app comes back to the front.
  function checkReminders() {
    refreshDay();
    var T = Store.today(), nowMin = Store.minutesNow();
    Store.habits().forEach(function (h) {
      if (!Store.isScheduled(h, T) || Store.isComplete(h, T)) return;
      h.reminders.forEach(function (t) {
        var m = toMin(t);
        if (nowMin >= m && nowMin - m <= LATE_MINUTES && !Store.wasFired(T, h.id, t)) {
          Store.markFired(T, h.id, t);          // each reminder time rings at most once per day
          queueAlarm({ id: h.id, time: t });
        }
      });
    });
    var nowMs = now.getTime();
    ui.snoozes = ui.snoozes.filter(function (s) {
      if (s.due > nowMs) return true;
      var h = Store.getHabit(s.id);
      if (h && !Store.isComplete(h, T)) queueAlarm({ id: s.id, time: s.time, snoozed: true });
      return false;
    });
    showNextAlarm();
  }

  alarmEl.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-alarm]");
    if (!el || !ui.alarm) return;
    var a = ui.alarm, kind = el.getAttribute("data-alarm");
    if (kind === "done") { var h = Store.getHabit(a.id); if (h && !Store.isComplete(h, ui.today)) Store.tap(a.id, ui.today); }
    else if (kind === "snooze") ui.snoozes.push({ id: a.id, time: a.time, due: Date.now() + SNOOZE_MINUTES * 60000 });
    closeAlarm();
  });

  /* ---------- clicks ---------- */
  root.addEventListener("click", function (ev) {
    var live = ev.target.closest("a[data-live]");     // alarm link in the editor: use the name as typed right now
    if (live && ui.draft) {
      var nm = ui.draft.name.trim() || "Habit", tm = live.getAttribute("data-time");
      live.setAttribute("href", live.classList.contains("ios-alarm") ? Alarm.iosUrl(tm, nm) : Alarm.androidUrl(tm, nm));
      return;
    }
    var el = ev.target.closest("[data-action]");
    if (!el) return;
    var a = el.getAttribute("data-action"), id = el.getAttribute("data-id"), T = viewedDay(), d = ui.draft;
    switch (a) {
      case "tab":
        ui.tab = el.getAttribute("data-tab"); ui.view = "main";
        if (ui.tab === "today") { ui.day = ui.today; ui.moodDraft = undefined; ui.noteDraft = undefined; }
        break;
      case "prev-day": openDay(Store.addDays(T, -1)); break;
      case "next-day": if (T < ui.today) openDay(Store.addDays(T, 1)); break;
      case "go-today": openDay(ui.today); break;
      case "open-day": openDay(el.getAttribute("data-key")); break;
      case "tap": if (Store.canEditDay(T)) Store.tap(id, T); break;
      case "undo": if (Store.canEditDay(T)) Store.undo(id, T); break;
      case "wake-now": if (Store.canEditDay(T)) Store.setWake(T, Store.timeNow()); break;
      case "wake-clear": Store.clearWake(T); break;
      case "mood": {
        var v = +el.getAttribute("data-mood");
        ui.moodDraft = (ui.moodDraft !== undefined ? ui.moodDraft : Store.getCheckin(T).mood) === v ? null : v;
        var inp = document.getElementById("note");
        if (inp) ui.noteDraft = inp.value;
        if (Store.canEditDay(T)) Store.setCheckin(T, ui.moodDraft, ui.noteDraft !== undefined ? ui.noteDraft : Store.getCheckin(T).note);
        break;
      }
      case "save-note": {
        var n = document.getElementById("note");
        ui.noteDraft = n ? n.value : ui.noteDraft;
        if (Store.canEditDay(T)) Store.setCheckin(T, ui.moodDraft !== undefined ? ui.moodDraft : Store.getCheckin(T).mood, ui.noteDraft);
        toast("Check-in saved");
        break;
      }
      case "manage": ui.manageFrom = ui.tab; ui.view = "habits"; break;
      case "back": ui.view = "main"; ui.tab = ui.manageFrom || "today"; break;
      case "add-habit": ui.draft = newDraft(null); ui.error = ""; ui.confirmDelete = false; ui.view = "edit"; break;
      case "edit": ui.draft = newDraft(Store.getHabit(id)); ui.error = ""; ui.confirmDelete = false; ui.view = "edit"; break;
      case "move": Store.moveHabit(id, +el.getAttribute("data-dir")); break;
      case "cancel-edit": ui.draft = null; ui.error = ""; ui.confirmDelete = false; ui.view = "habits"; break;
      case "d-emoji": d.emoji = el.getAttribute("data-v"); break;
      case "d-color": d.color = el.getAttribute("data-v"); break;
      case "d-mode": d.mode = el.getAttribute("data-v"); break;
      case "d-day": {
        var dv = +el.getAttribute("data-v"), i = d.days.indexOf(dv);
        if (i === -1) d.days.push(dv); else d.days.splice(i, 1);
        break;
      }
      case "d-times": d.times = Math.max(1, Math.min(10, d.times + (+el.getAttribute("data-v")))); break;
      case "rem-add": d.reminders.push("09:00"); break;
      case "rem-remove": d.reminders.splice(+el.getAttribute("data-i"), 1); break;
      case "rem-fill": if (!fillTimes()) return; break;
      case "save-habit": return saveDraft();
      case "delete": ui.confirmDelete = true; break;
      case "delete-no": ui.confirmDelete = false; break;
      case "delete-yes": Store.deleteHabit(d.id); ui.draft = null; ui.confirmDelete = false; ui.view = "habits"; break;
      case "filter": ui.statsFilter = el.getAttribute("data-v"); break;
      case "theme": Store.setTheme(el.getAttribute("data-v")); applyTheme(); break;
      case "export": exportBackup(); break;
      case "import-pick": { var f = document.getElementById("import-file"); if (f) f.click(); return; }
      case "import-yes": {
        var r = Store.importData(ui.pendingImport.text);
        ui.pendingImport = null;
        ui.backupMsg = r.ok ? "Backup restored: " + r.summary.habits + " habits." : r.error;
        applyTheme();
        break;
      }
      case "import-no": ui.pendingImport = null; ui.backupMsg = "Import cancelled. Nothing was changed."; break;
      case "sound-test": soundTest(); break;
      default: return;
    }
    render();
    if (!Store.storageOK() && ["tap", "undo", "wake-now", "mood", "save-note", "move", "delete-yes", "import-yes"].indexOf(a) !== -1) toast("Could not save on this browser");
  });

  /* typing and time pickers: save without redrawing, so the keyboard stays open */
  root.addEventListener("input", function (ev) {
    var t = ev.target;
    if (t.id === "f-name" && ui.draft) ui.draft.name = t.value;
    else if (t.id === "f-emoji" && ui.draft) ui.draft.emoji = t.value;
    else if (t.id === "note") ui.noteDraft = t.value;
    else if (ui.draft && (t.id === "h-n" || t.id === "h-from" || t.id === "h-to")) {
      ui.draft.helper = { n: parseInt(document.getElementById("h-n").value, 10) || 3, from: document.getElementById("h-from").value || "09:00", to: document.getElementById("h-to").value || "21:00" };
    }
  });
  root.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.id === "wake-time") {
      var day = viewedDay();
      if (t.value) Store.setWake(day, t.value); else Store.clearWake(day);
      render();
    } else if (t.classList && t.classList.contains("rem-time") && ui.draft) {
      if (t.value) { ui.draft.reminders[+t.getAttribute("data-i")] = t.value; render(); }
    } else if (t.id === "import-file") {
      var file = t.files && t.files[0];
      if (file) readImport(file);
      t.value = "";
    }
  });

  /* ---------- start ---------- */
  function refreshDay() {
    var t = Store.today();
    if (t !== ui.today) {
      var wasOnToday = !ui.day || ui.day === ui.today;
      ui.today = t;
      if (wasOnToday || !ui.day || ui.day > t) ui.day = t;
      ui.moodDraft = undefined; ui.noteDraft = undefined;
      if (ui.view !== "edit") render();
    }
  }
  Store.init();
  applyTheme();
  if (window.matchMedia) {
    try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme); } catch (e) {}
  }
  Alarm.installPrime();
  ui.today = Store.today();
  ui.day = ui.today;
  render();
  checkReminders();
  setInterval(checkReminders, CHECK_EVERY_MS);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) checkReminders(); });

  // Register the service worker so the app works offline and can be installed.
  // Service workers only run on HTTPS (or localhost), which is why the app needs hosting.
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function (err) { console.warn("Service worker registration failed:", err); });
    });
  }
})();
