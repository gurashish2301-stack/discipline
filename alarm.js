/* =====================================================================
   Discipline - alarm helpers (alarm.js)
   Sound, speech and vibration for the in-app alarm, plus the links that
   set a real phone alarm (iPhone Shortcuts, Android Clock).
   No calendar files are created anywhere in this app.
   To change the spoken sentence, edit speakText() in app.js ("Time for ...").
   ===================================================================== */
(function (global) {
  "use strict";

  var ctx = null;
  var primed = false;

  /* ---------- which phone is this? ---------- */
  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function isAndroid() { return /Android/i.test(navigator.userAgent || ""); }

  /* ---------- links that set a real alarm in the phone's Clock ---------- */
  // iPhone: runs a Shortcut named "Discipline Alarm" and hands it the text "HH:MM|Habit name".
  function iosUrl(time, name) {
    return "shortcuts://run-shortcut?name=Discipline%20Alarm&input=text&text=" + encodeURIComponent(time + "|" + name);
  }
  // Android: asks the Clock app to set an alarm. Experimental: Chrome may block this kind of link.
  function androidUrl(time, name) {
    var h = parseInt(time.slice(0, 2), 10), m = parseInt(time.slice(3, 5), 10);
    return "intent:#Intent;action=android.intent.action.SET_ALARM;i.android.intent.extra.alarm.HOUR=" + h +
      ";i.android.intent.extra.alarm.MINUTES=" + m +
      ";S.android.intent.extra.alarm.MESSAGE=" + encodeURIComponent(name) +
      ";B.android.intent.extra.alarm.SKIP_UI=false;end";
  }

  /* ---------- sound, speech, vibration (each one guarded: unsupported = quietly skipped) ---------- */
  function getCtx() {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      return ctx;
    } catch (e) { return null; }
  }

  // Browsers only allow sound after the person has tapped the page once. Called on the first tap.
  function prime() {
    if (primed) return;
    primed = true;
    try { var c = getCtx(); if (c && c.state === "suspended") c.resume(); } catch (e) {}
    try {
      if (global.speechSynthesis && global.SpeechSynthesisUtterance) {
        var u = new SpeechSynthesisUtterance("");
        u.volume = 0;
        global.speechSynthesis.speak(u);
      }
    } catch (e) {}
  }
  function installPrime() {
    function once() {
      prime();
      ["pointerdown", "touchend", "keydown", "click"].forEach(function (t) { document.removeEventListener(t, once, true); });
    }
    ["pointerdown", "touchend", "keydown", "click"].forEach(function (t) { document.addEventListener(t, once, true); });
  }

  function beep() {
    try {
      var c = getCtx();
      if (!c) return false;
      if (c.state === "suspended") c.resume();
      [0, 0.35, 0.7].forEach(function (offset) {
        var o = c.createOscillator(), g = c.createGain();
        o.type = "sine"; o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, c.currentTime + offset);
        g.gain.exponentialRampToValueAtTime(0.3, c.currentTime + offset + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + offset + 0.25);
        o.connect(g); g.connect(c.destination);
        o.start(c.currentTime + offset); o.stop(c.currentTime + offset + 0.3);
      });
      return true;
    } catch (e) { return false; }
  }
  function speak(text) {
    try {
      if (!global.speechSynthesis || !global.SpeechSynthesisUtterance) return false;
      try { global.speechSynthesis.cancel(); } catch (e) {}
      global.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
      return true;
    } catch (e) { return false; }
  }
  function vibrate() {
    try {
      if (typeof navigator.vibrate !== "function") return false;
      return navigator.vibrate([400, 200, 400]) !== false;
    } catch (e) { return false; }
  }
  // Everything at once. Returns what actually worked.
  function ring(text) {
    return { beep: beep(), speech: speak(text), vibrate: vibrate() };
  }

  global.Alarm = { isIOS: isIOS, isAndroid: isAndroid, iosUrl: iosUrl, androidUrl: androidUrl,
                   prime: prime, installPrime: installPrime, ring: ring, beep: beep, speak: speak, vibrate: vibrate };
})(window);
