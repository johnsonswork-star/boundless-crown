/* Boundless Crown sound effects. Clips are local CC0 files. See AUDIO_LICENSES.md.
   The AudioContext is created only after the first tap or touch. */
(function () {
  'use strict';
  var KEY = 'bc:muted';
  var FILES = {
    coinDrop: 'audio/coin-drop.m4a',
    coinPickup: 'audio/coin-pickup.m4a',
    hit: 'audio/hit.m4a',
    death: 'audio/death.m4a',
    night: 'audio/nightfall.m4a',
    moon: 'audio/bloodmoon.m4a',
    zone: 'audio/zone.m4a',
    uiConfirm: 'audio/ui-confirm.m4a',
    uiCancel: 'audio/ui-cancel.m4a'
  };
  var GAIN = {
    coinDrop: 0.85,
    coinPickup: 0.8,
    hit: 0.7,
    death: 0.75,
    night: 0.7,
    moon: 0.85,
    zone: 0.9,
    uiConfirm: 1.15,
    uiCancel: 1.25
  };
  var GAP = {
    coinDrop: 0.09,
    coinPickup: 0.08,
    hit: 0.09,
    death: 0.14,
    night: 0.5,
    moon: 0.5,
    zone: 0.28,
    uiConfirm: 0.05,
    uiCancel: 0.05
  };
  var muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}
  var ctx = null;
  var unlocked = false;
  var primed = false;
  var loading = false;
  var buffers = {};
  var last = {};
  var active = [];
  var pending = [];

  function syncButton() {
    var btn = document.getElementById('btnMute');
    if (!btn) return;
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  function stopAll() {
    var i, src;
    for (i = 0; i < active.length; i++) {
      src = active[i];
      try { src.stop(0); } catch (e) {}
    }
    active = [];
  }

  function start(id) {
    var buf = buffers[id];
    if (muted || !ctx || !buf) return;
    if (ctx.state === 'suspended') {
      try {
        var resumed = ctx.resume();
        if (resumed && resumed.catch) resumed.catch(function () {});
      } catch (e) {}
    }
    var now = ctx.currentTime || 0;
    var gap = GAP[id] == null ? 0.08 : GAP[id];
    if (last[id] != null && now - last[id] < gap) return;
    last[id] = now;
    try {
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var g = ctx.createGain();
      g.gain.value = GAIN[id] == null ? 0.6 : GAIN[id];
      src.connect(g);
      g.connect(ctx.destination);
      src.onended = function () {
        var at = active.indexOf(src);
        if (at >= 0) active.splice(at, 1);
      };
      active.push(src);
      src.start(0);
    } catch (e) {}
  }

  function flush() {
    var q = pending;
    pending = [];
    var i;
    for (i = 0; i < q.length; i++) start(q[i]);
  }

  function loadAll() {
    if (loading || !ctx) return;
    loading = true;
    var ids = Object.keys(FILES);
    var left = ids.length;
    function done() {
      left--;
      if (left <= 0) flush();
    }
    ids.forEach(function (id) {
      fetch(FILES[id]).then(function (r) {
        if (!r.ok) throw new Error('audio');
        return r.arrayBuffer();
      }).then(function (ab) {
        return ctx.decodeAudioData(ab.slice(0));
      }).then(function (buf) {
        buffers[id] = buf;
      }).catch(function () {}).then(done);
    });
  }

  function unlock() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!unlocked) {
      unlocked = true;
      try { ctx = new AC(); } catch (e) { ctx = null; return; }
    }
    if (!ctx) return;
    try {
      var resumed = ctx.resume();
      if (resumed && resumed.catch) resumed.catch(function () {});
    } catch (e) {}
    if (!primed) {
      primed = true;
      try {
        var silent = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
        var src = ctx.createBufferSource();
        var g = ctx.createGain();
        src.buffer = silent;
        g.gain.value = 0;
        src.connect(g);
        g.connect(ctx.destination);
        src.start(0);
      } catch (e) {}
    }
    loadAll();
  }

  function play(id) {
    if (muted || !FILES[id]) return;
    if (!unlocked || !ctx) return;
    if (!buffers[id]) {
      if (pending.length < 8) pending.push(id);
      return;
    }
    start(id);
  }

  function setMuted(v) {
    muted = !!v;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) {}
    if (muted) {
      pending = [];
      stopAll();
    }
    syncButton();
  }

  function onGesture() { unlock(); }

  document.addEventListener('pointerdown', onGesture, true);
  document.addEventListener('touchstart', onGesture, true);
  document.addEventListener('click', onGesture, true);

  var btn = document.getElementById('btnMute');
  if (btn) {
    btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      unlock();
      var next = !muted;
      setMuted(next);
      if (!next) play('uiConfirm');
    });
  }
  syncButton();

  window.BCSfx = {
    play: play,
    unlock: unlock,
    setMuted: setMuted,
    toggle: function () { setMuted(!muted); },
    get muted() { return muted; },
    get unlocked() { return unlocked; },
    get ready() { return Object.keys(buffers).length; }
  };
})();
