/* Ballgames Physics – sound effects, procedural background music and crowd ambience. */
(function () {
  'use strict';

  // Music styles - stadium music that drives the match along: tempo, root note (MIDI), scale, chords (scale degree of
  // each bar of an 8-bar section), lead / bass waves, kick and clap steps (16 a bar), stabs: off-beat chord hits,
  // arp: 16th-note arpeggios, gain: overall level
  var MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], HARM = [0, 2, 3, 5, 7, 8, 11];
  var FOUR = [0, 4, 8, 12];
  var STYLES = {
    sport: { bpm: 148, root: 62, scale: MAJOR, prog: [0, 4, 5, 3, 0, 4, 3, 4], lead: 'square', bass: 'sawtooth', kick: FOUR, clap: [4, 12], stabs: [3, 6, 10], arp: false, seed: 3, gain: 1 },
    beach: { bpm: 128, root: 65, scale: MAJOR, prog: [0, 3, 4, 3, 0, 3, 4, 4], lead: 'triangle', bass: 'triangle', kick: [0, 7, 8], clap: [4, 12], stabs: [2, 6, 10, 14], arp: false, seed: 7, gain: 1 },
    space: { bpm: 134, root: 57, scale: MINOR, prog: [0, 5, 2, 6, 0, 5, 3, 4], lead: 'sine', bass: 'sawtooth', kick: FOUR, clap: [4, 12], stabs: [], arp: true, seed: 11, gain: 1 },
    arena: { bpm: 162, root: 52, scale: HARM, prog: [0, 0, 5, 4, 0, 0, 5, 6], lead: 'sawtooth', bass: 'square', kick: [0, 6, 10], clap: [4, 12], stabs: [3, 11], arp: true, seed: 5, gain: 1 },
    menu: { bpm: 118, root: 60, scale: MAJOR, prog: [0, 4, 5, 3], lead: 'triangle', bass: 'triangle', kick: [0, 8], clap: [4, 12], stabs: [6, 14], arp: false, seed: 13, gain: 0.8 }
  };
  var STYLE_FOR_MAP = { volley: 'beach', moon: 'space', bomb: 'arena' };

  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  var S = {
    ac: null, master: null, sfx: null, mus: null, sfxOn: true, musicOn: true, quiet: false, last: {},
    init: function () {
      if (!this.ac) {
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (AC) {
            var ac = this.ac = new AC();
            this.master = ac.createGain(); this.master.gain.value = 0.8; this.master.connect(ac.destination);
            this.sfx = ac.createGain(); this.sfx.gain.value = 0.85; this.sfx.connect(this.master);
            this.mus = ac.createGain(); this.mus.gain.value = this.musLevel(); this.mus.connect(this.master);
          }
        } catch (e) { this.ac = null; }
      }
      // (out of sight the context sleeps: it wakes when the page / app is back - setAway)
      if (this.ac && this.ac.state === 'suspended' && !this.away()) this.ac.resume();
      if (this.ac && !this.timer) {
        var self = this;
        this.timer = setInterval(function () { self.tick(); }, 30);
      }
    },
    ok: function (name, gap) {
      if (!this.sfxOn || !this.ac || this.quiet) return false;
      var t = this.ac.currentTime;
      if (this.last[name] && t - this.last[name] < gap) return false;
      this.last[name] = t; return true;
    },
    tone: function (f0, f1, dur, type, vol, delay, dest) {
      var ac = this.ac, t = ac.currentTime + (delay || 0);
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.03);
    },
    noiseBuf: function () {
      if (!this.nbuf) {
        var ac = this.ac, n = ac.sampleRate * 2; this.nbuf = ac.createBuffer(1, n, ac.sampleRate);
        var d = this.nbuf.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      }
      return this.nbuf;
    },
    noise: function (dur, vol, freq, q, delay, attack, dest, when) {
      var ac = this.ac, t = when || ac.currentTime + (delay || 0);
      var s = ac.createBufferSource(); s.buffer = this.noiseBuf();
      var fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = freq; fl.Q.value = q || 1;
      var g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(fl); fl.connect(g); g.connect(dest || this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    },
    // ---- effects ----
    kick: function (v, boost) { if (!this.ok('kick', 0.05)) return; var k = Math.min(1, v / 1500); this.tone(170, 55, 0.14, 'sine', 0.25 + 0.5 * k); this.noise(0.05, 0.12 + 0.2 * k, 1800, 0.8); if (boost) this.noise(0.3, 0.25, 600, 0.7); },
    // (v4.4) basketball: the slap of a hand on the ball, the swish of the ball through the net
    slap: function (v, boost) { if (!this.ok('slap', 0.05)) return; var k = Math.min(1, v / 1500); this.noise(0.05, 0.2 + 0.25 * k, 2600, 0.9); this.tone(220, 95, 0.1, 'sine', 0.18 + 0.35 * k); if (boost) this.noise(0.3, 0.25, 600, 0.7); },
    swish: function () { if (!this.ok('swish', 0.4)) return; this.noise(0.42, 0.3, 4300, 1.4, 0, 0.05); this.noise(0.32, 0.16, 2400, 1.8, 0.06, 0.06); },
    bounce: function (v) { if (!this.ok('bounce', 0.06)) return; var k = Math.min(1, v / 1200); this.tone(125, 70, 0.09, 'sine', 0.08 + 0.3 * k); },
    post: function () { if (!this.ok('post', 0.08)) return; this.tone(1250, 1180, 0.35, 'triangle', 0.22); this.tone(1870, 1800, 0.25, 'sine', 0.08); },
    jump: function () { if (!this.ok('jump', 0.09)) return; this.tone(240, 420, 0.08, 'sine', 0.04); },
    whistle: function () { if (!this.ok('whistle', 0.3)) return; this.tone(2350, 2250, 0.16, 'square', 0.04); this.tone(2350, 2250, 0.38, 'square', 0.04, 0.2); },
    cheer: function () { if (!this.ok('cheer', 0.5)) return; this.noise(1.8, 0.3, 1100, 0.6, 0, 0.25); this.noise(1.4, 0.12, 2600, 0.9, 0.1, 0.2); },
    click: function () { if (!this.sfxOn || !this.ac) return; this.tone(700, 520, 0.05, 'square', 0.04); },
    pickup: function () { if (!this.ok('pickup', 0.2)) return; var n = [72, 76, 79, 84]; for (var i = 0; i < 4; i++) this.tone(midi(n[i]), midi(n[i]), 0.12, 'square', 0.06, i * 0.06); },
    freeze: function () { if (!this.ok('freeze', 0.3)) return; for (var i = 0; i < 6; i++) this.tone(2400 - i * 250, 2200 - i * 250, 0.1, 'sine', 0.06, i * 0.04); },
    explode: function () { if (!this.ok('explode', 0.3)) return; this.noise(1.2, 0.6, 180, 0.5, 0, 0.01); this.tone(110, 30, 0.8, 'sine', 0.6); this.noise(0.5, 0.3, 1200, 0.6); },
    shield: function () { if (!this.ok('shield', 0.1)) return; this.tone(900, 1300, 0.15, 'triangle', 0.12); },
    // a ball off a bouncy object of a custom sport
    boing: function (v) { if (!this.ok('boing', 0.08)) return; var k = Math.min(1, (v || 600) / 1200); this.tone(160, 520, 0.2, 'sine', 0.1 + 0.15 * k); this.tone(320, 900, 0.12, 'triangle', 0.04, 0.02); },
    coin: function () { if (!this.sfxOn || !this.ac) return; this.tone(midi(83), midi(83), 0.07, 'square', 0.05); this.tone(midi(88), midi(88), 0.18, 'square', 0.05, 0.07); },
    // (v4.7) the score effects of the glass ball and the wooden one: glass shattering (the crash, then its pieces
    // tinkling down), wood knocked twice (and the sawdust settling)
    shatter: function () {
      if (!this.ok('shatter', 0.3)) return;
      this.noise(0.45, 0.5, 5000, 0.7, 0, 0.003); this.noise(0.22, 0.35, 2300, 1, 0.005, 0.003);
      for (var i = 0; i < 9; i++) { var f = 2400 + Math.random() * 3600; this.tone(f, f * 0.97, 0.09 + Math.random() * 0.12, 'sine', 0.05, 0.05 + i * 0.05 + Math.random() * 0.03); }
    },
    knock: function () {
      if (!this.ok('knock', 0.3)) return;
      for (var i = 0; i < 2; i++) { this.tone(260, 150, 0.12, 'triangle', 0.35, i * 0.11); this.noise(0.06, 0.25, 1100, 2.5, i * 0.11); }
      this.noise(0.5, 0.12, 600, 0.8, 0.2, 0.08);
    },
    star: function (i) { if (!this.sfxOn || !this.ac) return; this.tone(midi(76 + i * 4), midi(76 + i * 4), 0.3, 'triangle', 0.15, i * 0.25); },
    beep: function (hi) { if (!this.ok('beep', 0.2)) return; this.tone(hi ? 1320 : 880, hi ? 1320 : 880, hi ? 0.4 : 0.12, 'square', 0.05); },
    // weather / disasters
    thunder: function () { if (!this.ok('thunder', 0.3)) return; this.noise(0.25, 0.5, 2600, 0.7, 0, 0.003); this.noise(2.2, 0.45, 140, 0.6, 0.05, 0.05); this.tone(70, 35, 1.6, 'sine', 0.35, 0.05); },
    rumble: function () { if (!this.ok('rumble', 0.8)) return; this.noise(1.6, 0.3, 90, 0.8, 0, 0.2); this.noise(1.2, 0.12, 400, 0.6, 0.2, 0.2); },
    whoosh: function () { if (!this.ok('whoosh', 1)) return; this.noise(2.2, 0.22, 700, 1.4, 0, 0.5); this.noise(2, 0.12, 1500, 2, 0.3, 0.6); },
    buzzer: function () { if (!this.ok('buzzer', 0.5)) return; this.tone(220, 210, 0.9, 'sawtooth', 0.12); this.tone(277, 270, 0.9, 'sawtooth', 0.08); },
    // ---- crowd ambience ----
    setCrowd: function (on) {
      if (!this.ac) return;
      var want = on && this.sfxOn && !this.quiet;
      if (want && !this.crowd) {
        var ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noiseBuf(); s.loop = true;
        var fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 850; fl.Q.value = 0.5;
        var g = ac.createGain(); g.gain.value = 0.0001; g.gain.setTargetAtTime(0.035, ac.currentTime, 0.6);
        s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start();
        this.crowd = { s: s, g: g };
      } else if (!want && this.crowd) {
        var c = this.crowd; this.crowd = null;
        c.g.gain.setTargetAtTime(0.0001, this.ac.currentTime, 0.2);
        setTimeout(function () { try { c.s.stop(); } catch (e) { /* already stopped */ } }, 800);
      }
    },
    // (v4.6) the hiss of the rain, as loud as the rain is heavy (0-1; 0 stops it)
    setRain: function (k) {
      if (!this.ac) return;
      var want = k > 0.01 && this.sfxOn && !this.quiet ? k : 0;
      if (want && !this.rain) {
        var ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noiseBuf(); s.loop = true;
        var fl = ac.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = 2200;
        var g = ac.createGain(); g.gain.value = 0.0001;
        s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start();
        this.rain = { s: s, g: g, k: 0 };
      }
      if (!this.rain) return;
      if (Math.abs(want - this.rain.k) > 0.02 || (!want && this.rain.k)) {
        this.rain.k = want; this.rain.g.gain.setTargetAtTime(Math.max(0.0001, 0.07 * want), this.ac.currentTime, 0.25);
      }
      if (!want) {
        var r = this.rain; this.rain = null;
        setTimeout(function () { try { r.s.stop(); } catch (e) { /* already stopped */ } }, 1200);
      }
    },
    // ---- soundtrack of a highlight video ----
    // log: [{ t, fn, args }] (sound effect fn played at t seconds) and [{ t, crowd: true / false }] (crowd noise on /
    // off); played into an offline context of `seconds`, whatever the sound settings. Resolves to an AudioBuffer
    // (48 kHz stereo), or null where offline audio is missing.
    render: function (log, seconds) {
      var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC || !log) return Promise.resolve(null);
      var rate = 48000, oac;
      try { oac = new OAC(2, Math.max(1, Math.ceil(seconds * rate)), rate); } catch (e) { return Promise.resolve(null); }
      var keep = { ac: this.ac, sfx: this.sfx, nbuf: this.nbuf, last: this.last, quiet: this.quiet, sfxOn: this.sfxOn }, now = 0;
      // the effects read the time from ac.currentTime: here it is the time of the sound being placed
      var clockAc = {
        sampleRate: rate,
        createOscillator: function () { return oac.createOscillator(); },
        createGain: function () { return oac.createGain(); },
        createBufferSource: function () { return oac.createBufferSource(); },
        createBiquadFilter: function () { return oac.createBiquadFilter(); },
        createBuffer: function (c, n, r) { return oac.createBuffer(c, n, r); }
      };
      Object.defineProperty(clockAc, 'currentTime', { get: function () { return now; } });
      var out = oac.createGain(); out.gain.value = 0.68; out.connect(oac.destination);
      this.ac = clockAc; this.sfx = out; this.nbuf = null; this.last = {}; this.quiet = false; this.sfxOn = true;
      try {
        var crowdFrom = -1;
        for (var i = 0; i <= log.length; i++) {
          var e = log[i];
          if (!e || e.crowd !== undefined) {
            var t = e ? e.t : seconds;
            if (crowdFrom >= 0 && (!e || !e.crowd)) { this.crowdSpan(oac, out, crowdFrom, t); crowdFrom = -1; }
            if (e && e.crowd && crowdFrom < 0) crowdFrom = e.t;
            continue;
          }
          now = e.t;
          if (typeof this[e.fn] === 'function') this[e.fn].apply(this, e.args || []);
        }
      } finally {
        for (var k in keep) this[k] = keep[k];
      }
      return oac.startRendering();
    },
    // the crowd noise of the stands, from t0 to t1 (fading in and out)
    crowdSpan: function (oac, dest, t0, t1) {
      if (t1 - t0 < 0.1) return;
      var s = oac.createBufferSource(); s.buffer = this.noiseBuf(); s.loop = true;
      var fl = oac.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 850; fl.Q.value = 0.5;
      var g = oac.createGain();
      g.gain.setValueAtTime(0.0001, t0); g.gain.setTargetAtTime(0.035, t0, 0.3); g.gain.setTargetAtTime(0.0001, Math.max(t0, t1 - 0.3), 0.1);
      s.connect(fl); fl.connect(g); g.connect(dest); s.start(t0); s.stop(t1 + 0.5);
    },
    // ---- music ----
    setMusic: function (on) {
      this.musicOn = on;
      if (this.mus) this.mus.gain.setTargetAtTime(this.musLevel(), this.ac.currentTime, 0.1);
      this.ownSync();
    },
    // The music on hold (v4.3.2), whatever the music setting says: holds[why] - 'pause' (the match paused), 'hidden'
    // (the page out of sight: another tab or app, the home screen, the screen turned off, the window minimised),
    // 'app' (the Android app sent to the background). While anything holds it no note is played; once nothing does
    // it goes on where it stopped.
    holds: {},
    held: function () { for (var k in this.holds) return true; return false; },
    musLevel: function () { return this.musicOn && !this.held() ? 0.16 : 0; },
    hold: function (why, on) {
      if (!this.holds[why] === !on) return;
      if (on) this.holds[why] = true; else delete this.holds[why];
      if (!this.mus) return;
      var g = this.mus.gain, t = this.ac.currentTime, v = this.musLevel();
      // into a hold: silent at once (the notes already lined up for the next moment too - without a click); out of
      // it: a short fade in
      g.cancelScheduledValues(t); g.setTargetAtTime(v, t, on ? 0.012 : 0.08);
      this.ownSync();
    },
    away: function () { return !!(this.holds.hidden || this.holds.app); },
    // The page / the app out of sight (why: 'hidden' or 'app'): the music held, and the whole audio context put to
    // sleep - no sound at all (the crowd, effects), nothing worked out for it - until it is back in sight.
    setAway: function (why, on) {
      this.hold(why, on);
      var ac = this.ac, away = this.away(), p;
      if (!ac || typeof ac.suspend !== 'function') return;
      try {
        if (away && ac.state === 'running') { this.slept = true; p = ac.suspend(); }
        else if (!away && this.slept) { this.slept = false; p = ac.resume(); } // (only a context it put to sleep)
      } catch (e) { p = null; }
      if (p && p.catch) p.catch(function () { /* resumed on the next touch / key instead (init) */ });
    },
    styles: STYLES, style: 'menu', step: 0, nextT: 0, bar: 0, hype: false,
    // x: 'menu', a sport's id (the music of its kind), or (v4.6) a choice of the settings: 'style:<one of STYLES>',
    // 'own:<track id>' (music of one's own, see below) or 'off'
    setStyle: function (x) {
      var st = x === 'menu' || x === 'off' ? x : (/^style:/.test(x) && STYLES[x.slice(6)] ? x.slice(6) :
        (/^own:/.test(x) ? (this.tracks[x.slice(4)] ? x : 'sport') : (STYLE_FOR_MAP[x] || 'sport')));
      if (st !== this.style) { this.style = st; this.step = 0; this.bar = 0; this.mel = null; }
      this.ownSync();
    },
    // the game's music a sport (or a custom sport's music setting) has when nothing else was chosen for it
    defaultStyle: function (mapId) { return STYLE_FOR_MAP[mapId] || 'sport'; },
    // the end of a timed match (or a golden goal): busier drums, the lead an octave up
    setHype: function (on) { this.hype = !!on; },
    melody: function (st) {
      // a deterministic two-bar hook from chord tones: punchy syncopated rhythm, climbing towards the end of the bar
      var seed = st.seed, out = [], rhythm = [0, 2, 3, 6, 8, 10, 11, 14];
      for (var i = 0; i < 32; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        var s16 = i % 16, hit = rhythm.indexOf(s16) >= 0 && (s16 === 0 || (seed % 6) !== 0);
        out.push(hit ? Math.min(3, (seed % 3) + (s16 >= 10 ? 1 : 0)) : -1);
      }
      return out;
    },
    // a note through a low-pass filter that closes after the attack (bass, stabs, lead)
    synth: function (f, dur, type, vol, delay, cut, dest) {
      var ac = this.ac, t = ac.currentTime + (delay || 0);
      var o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      fl.type = 'lowpass'; fl.Q.value = 4;
      fl.frequency.setValueAtTime(cut, t); fl.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.25), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(fl); fl.connect(g); g.connect(dest || this.mus); o.start(t); o.stop(t + dur + 0.03);
    },
    tick: function () {
      var ac = this.ac;
      this.ownSync();
      if (!ac || !this.musicOn || this.held() || ac.state !== 'running' || !STYLES[this.style]) { if (ac) this.nextT = ac.currentTime + 0.05; return; }
      var st = STYLES[this.style], spb = 60 / st.bpm / 4;
      if (!this.mel) this.mel = this.melody(st);
      if (this.nextT < ac.currentTime) this.nextT = ac.currentTime + 0.05;
      while (this.nextT < ac.currentTime + 0.15) {
        this.playStep(st, this.step, this.nextT, spb);
        this.nextT += spb;
        this.step = (this.step + 1) % 16;
        if (this.step === 0) this.bar = (this.bar + 1) % st.prog.length;
      }
    },
    // one 16th-note step: four-on-the-floor kick, claps on 2 and 4, driving hats, an octave-bouncing bass, off-beat
    // chord stabs, the hook (an octave up in the second half of the 8 bars, arpeggios in some styles), a clap roll
    // into every fourth bar and a crash at the top of the section
    playStep: function (st, s, t, spb) {
      var bar = this.bar, deg = st.prog[bar], sc = st.scale, dst = this.mus, dl = Math.max(0, t - this.ac.currentTime);
      var gain = st.gain, hype = this.hype, half = bar >= 4, fill = bar % 4 === 3 && s >= 12;
      function note(d, oct) { var k = ((d % 7) + 7) % 7; return st.root + sc[k] + 12 * (Math.floor(d / 7) + oct); }
      var chord = [note(deg, 0), note(deg + 2, 0), note(deg + 4, 0), note(deg + 7, 0)];
      // drums
      if (st.kick.indexOf(s) >= 0 && !(fill && s > 12)) { this.tone(160, 42, 0.18, 'sine', 0.6 * gain, dl, dst); this.noise(0.012, 0.08 * gain, 3000, 0.7, 0, 0.001, dst, t); }
      if (st.clap.indexOf(s) >= 0) { this.noise(0.13, 0.2 * gain, 1500, 0.8, 0, 0.002, dst, t); this.noise(0.08, 0.1 * gain, 3200, 1, 0, 0.002, dst, t + 0.012); }
      if (fill) this.noise(0.07, (0.08 + 0.05 * (s - 12)) * gain, 1700, 0.9, 0, 0.002, dst, t); // clap roll into the next bar
      if (s % 4 === 2) this.noise(0.09, 0.08 * gain, 7600, 0.9, 0, 0.003, dst, t); // open hat on the off-beat
      else if (s % 2 === 0 || hype || half) this.noise(0.03, (s % 2 ? 0.035 : 0.05) * gain, 9500, 1, 0, 0.002, dst, t);
      if (bar === 0 && s === 0) this.noise(1.1, 0.1 * gain, 6000, 0.5, 0, 0.004, dst, t); // crash
      // octave bass: low root on the beat, an octave up on the off-beat (16ths in the final seconds)
      if (s % 2 === 0 || hype) {
        var bn = chord[0] - (s % 4 === 0 ? 24 : 12);
        this.synth(midi(bn), spb * (hype ? 0.9 : 1.7), st.bass, (st.bass === 'triangle' ? 0.42 : 0.2) * gain, dl, st.bass === 'triangle' ? 3000 : 900, dst);
      }
      // stabs: the chord on the one, and off-beat hits
      if (s === 0 || st.stabs.indexOf(s) >= 0) {
        var len = s === 0 ? spb * 3 : spb * 0.9;
        for (var i = 0; i < 3; i++) this.synth(midi(chord[i]), len, 'sawtooth', 0.035 * gain, dl, s === 0 ? 2600 : 2000, dst);
      }
      // arpeggio: up through the chord, 16ths (second half, or always where the style has it)
      if (st.arp && (half || st.bpm < 140 || hype)) this.synth(midi(chord[s % 4] + 12 + (s % 8 >= 4 ? 12 : 0)), spb * 0.8, st.lead === 'sawtooth' ? 'square' : st.lead, 0.04 * gain, dl, 3500, dst);
      // the hook
      var m = this.mel[(bar % 2) * 16 + s];
      if (m >= 0) {
        var up = (half || hype ? 24 : 12), f = midi(chord[m] + up);
        var lv = (st.lead === 'sawtooth' ? 0.05 : (st.lead === 'square' ? 0.06 : 0.11)) * gain;
        this.synth(f, spb * 1.7, st.lead, lv, dl, 4200, dst);
        if (st.lead === 'square') this.synth(f * 1.005, spb * 1.7, 'sawtooth', lv * 0.5, dl, 3000, dst); // a little detune for width
      }
    }
  };

  // out of sight: another tab, another app, the home screen, the screen turned off, the page left (back / forward
  // cache) - and back
  function seen() { S.setAway('hidden', !!document.hidden); }
  document.addEventListener('visibilitychange', seen);
  window.addEventListener('pagehide', function () { S.setAway('hidden', true); });
  window.addEventListener('pageshow', seen);
  document.addEventListener('freeze', function () { S.setAway('hidden', true); });
  document.addEventListener('resume', seen);

  // ---- (v4.5) sounds of one's own: recorded or uploaded, played instead of the game's ----
  // name -> [how long one's own can be (s), at most how often it plays (s)]
  var OWN = { kick: [1.5, 0.05], slap: [1.5, 0.05], bounce: [1.5, 0.06], post: [1.5, 0.08], jump: [1.5, 0.09], swish: [1.5, 0.4],
    whistle: [2.5, 0.3], cheer: [4, 0.5], explode: [3, 0.3], buzzer: [3, 0.5] };
  var LOUDER = { kick: 1, slap: 1, bounce: 1 }; // (these follow how hard the hit was)
  S.OWN = OWN;
  S.custom = {}; // name -> { data: Float32Array (mono, -1..1), rate, dur }
  Object.keys(OWN).forEach(function (name) {
    var synth = S[name];
    S['def_' + name] = synth;
    S[name] = function (v) {
      var c = this.custom[name];
      if (!c) return synth.apply(this, arguments);
      if (!this.ok(name, OWN[name][1])) return;
      this.playBuf(c, LOUDER[name] ? 0.35 + 0.65 * Math.min(1, (v || 800) / 1300) : 1);
    };
  });
  // (also into the offline context of a highlight video's soundtrack: this.ac is then that one)
  S.playBuf = function (c, vol) {
    var ac = this.ac;
    if (c.bufAc !== ac) { c.buf = ac.createBuffer(1, c.data.length, c.rate); c.buf.getChannelData(0).set(c.data); c.bufAc = ac; }
    var src = ac.createBufferSource(), g = ac.createGain();
    g.gain.value = vol; src.buffer = c.buf; src.connect(g); g.connect(this.sfx); src.start(ac.currentTime);
  };
  // the settings' ▶: the sound as it is now (his own or the game's), whatever the sound setting
  S.preview = function (name) {
    this.init();
    if (!this.ac) return;
    var keep = { sfxOn: this.sfxOn, quiet: this.quiet };
    this.sfxOn = true; this.quiet = false; delete this.last[name];
    try { this[name](1100); } finally { this.sfxOn = keep.sfxOn; this.quiet = keep.quiet; }
  };
  // a recording / a decoded file -> the sound kept: one channel, the silence before and after cut off, at most `limit`
  // seconds (faded out at the end), as loud as it can be without clipping; null when there is nothing to hear
  S.ownPrepare = function (buf, limit) {
    var n = buf.length, ch = buf.numberOfChannels, rate = buf.sampleRate, mono = new Float32Array(n), i, k, d;
    for (k = 0; k < ch; k++) { d = buf.getChannelData(k); for (i = 0; i < n; i++) mono[i] += d[i] / ch; }
    var peak = 0;
    for (i = 0; i < n; i++) { var a = mono[i] < 0 ? -mono[i] : mono[i]; if (a > peak) peak = a; }
    if (peak < 0.004) return null;
    var th = Math.max(0.008, peak * 0.06), from = 0, to = n - 1;
    while (from < n && Math.abs(mono[from]) < th) from++;
    while (to > from && Math.abs(mono[to]) < th) to--;
    from = Math.max(0, from - Math.round(rate * 0.01)); to = Math.min(n - 1, to + Math.round(rate * 0.06));
    var full = to - from + 1, len = Math.min(full, Math.round(limit * rate)), out = new Float32Array(len), gain = 0.92 / peak;
    var fadeIn = Math.min(len, 48), fadeOut = Math.min(len, Math.round(rate * (len < full ? 0.08 : 0.02)));
    for (i = 0; i < len; i++) {
      var v = mono[from + i] * gain;
      if (i < fadeIn) v *= i / fadeIn;
      if (i >= len - fadeOut) v *= (len - i) / fadeOut;
      out[i] = v;
    }
    return { data: out, rate: rate, dur: len / rate, cut: len < full };
  };
  // an uploaded file (ArrayBuffer) -> AudioBuffer
  S.decode = function (ab) {
    this.init();
    var ac = this.ac;
    if (!ac) return Promise.reject(new Error('no audio'));
    return new Promise(function (res, rej) { var p = ac.decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); });
  };
  // the microphone: records until stop() or `secs`; resolves to an AudioBuffer-like recording (onTick(seconds) meanwhile)
  S.record = function (secs, onTick) {
    this.init();
    var ac = this.ac, self = this;
    if (!ac || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { done: Promise.reject(new Error('no mic')), stop: function () {} };
    var chunks = [], n = 0, stopFn = null, stopped = false;
    var done = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
      return new Promise(function (res) {
        var src = ac.createMediaStreamSource(stream), proc = ac.createScriptProcessor(4096, 1, 1), mute = ac.createGain();
        mute.gain.value = 0;
        proc.onaudioprocess = function (e) {
          if (stopped) return;
          chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); n += e.inputBuffer.length;
          if (onTick) onTick(n / ac.sampleRate);
          if (n >= secs * ac.sampleRate) stopFn();
        };
        src.connect(proc); proc.connect(mute); mute.connect(ac.destination);
        stopFn = function () {
          if (stopped) return;
          stopped = true;
          try { src.disconnect(); proc.disconnect(); mute.disconnect(); } catch (e) { /* gone already */ }
          stream.getTracks().forEach(function (t) { t.stop(); });
          var data = new Float32Array(n), o = 0;
          chunks.forEach(function (c) { data.set(c, o); o += c.length; });
          res({ length: n, numberOfChannels: 1, sampleRate: ac.sampleRate, getChannelData: function () { return data; } });
        };
        if (stopped) { stopped = false; stopFn(); }
      });
    });
    return { done: done, stop: function () { if (stopFn) stopFn(); else stopped = true; } };
  };
  // kept in this browser / app (IndexedDB): 16-bit samples
  var sdbP = null;
  function sdb() {
    if (!sdbP) sdbP = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no storage')); return; }
      var q = indexedDB.open('bgp_sounds', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('own'); };
      q.onsuccess = function () { res(q.result); };
      q.onerror = function () { rej(q.error); };
    });
    return sdbP;
  }
  function sreq(mode, fn) {
    return sdb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('own', mode), r = fn(tx.objectStore('own'));
        tx.oncomplete = function () { res(r && r.result); };
        tx.onerror = tx.onabort = function () { rej(tx.error || new Error('storage failed')); };
      });
    });
  }
  S.ownSet = function (name, snd) {
    var pcm = new Int16Array(snd.data.length);
    for (var i = 0; i < pcm.length; i++) { var v = snd.data[i]; pcm[i] = v >= 1 ? 32767 : (v <= -1 ? -32767 : Math.round(v * 32767)); }
    this.custom[name] = { data: snd.data, rate: snd.rate, dur: snd.dur };
    return sreq('readwrite', function (st) { return st.put({ name: name, rate: snd.rate, pcm: pcm.buffer }, name); });
  };
  S.ownDel = function (name) {
    delete this.custom[name];
    return sreq('readwrite', function (st) { return st.delete(name); });
  };
  S.ownLoad = function () {
    var self = this;
    return sreq('readonly', function (st) { return st.getAll(); }).then(function (list) {
      (list || []).forEach(function (x) {
        if (x && x.name === 'music' && x.id && x.bytes) { self.tracks[x.id] = { title: x.title, dur: x.dur, type: x.type, bytes: x.bytes }; return; }
        if (!x || !OWN[x.name] || !x.pcm) return;
        var pcm = new Int16Array(x.pcm), data = new Float32Array(pcm.length);
        for (var i = 0; i < pcm.length; i++) data[i] = pcm[i] / 32767;
        self.custom[x.name] = { data: data, rate: x.rate, dur: data.length / x.rate };
      });
      return self.custom;
    }, function () { return self.custom; });
  };
  // ---- (v4.6) background music of one's own: a file uploaded in the settings (at most MUSIC_MAX_S seconds and
  // MUSIC_MAX_MB MB), kept as it is (not decoded: a 3-minute song would take tens of MB), played over and over by an
  // <audio> element through the music's own volume, in the sports it was chosen for ----
  S.MUSIC_MAX_S = 180; S.MUSIC_MAX_MB = 15;
  S.tracks = {}; // id -> { title, dur, type, bytes (ArrayBuffer), url }
  var ownEl = null, ownGain = null, ownId = null, ownTry = 0;
  S.ownSync = function () {
    var ac = this.ac, st = this.style, id = /^own:/.test(st) ? st.slice(4) : null, tr = id && this.tracks[id];
    var want = !!tr && this.musicOn && !this.held() && !!ac && ac.state === 'running';
    if (want && !ownEl) {
      ownEl = new Audio(); ownEl.loop = true; ownEl.preload = 'auto';
      try { var src = ac.createMediaElementSource(ownEl); ownGain = ac.createGain(); ownGain.gain.value = 0.6; src.connect(ownGain); ownGain.connect(this.master); }
      catch (e) { ownGain = null; ownEl.volume = 0.6; } // (straight out where it can't go through the context)
    }
    if (!ownEl) return;
    if (want && ownId !== id) {
      if (!tr.url) tr.url = URL.createObjectURL(new Blob([tr.bytes], { type: tr.type || 'audio/mpeg' }));
      ownEl.src = tr.url; ownId = id; ownTry = 0;
    }
    if (want && ownEl.paused) {
      var now = Date.now();
      if (now - ownTry > 1000) { ownTry = now; var p = ownEl.play(), self = this; if (p && p.catch) p.catch(function (e) { self.ownErr = e && (e.name + ': ' + e.message); /* tried again in a second */ }); }
    } else if (!want && !ownEl.paused) { ownEl.pause(); ownTry = 0; } // (wanted again: tried at once)
  };
  S.ownMusicPlaying = function () { return !!ownEl && !ownEl.paused; }; // (for the tests)
  // how long a file plays (s), from its metadata; NaN when that can't be told
  function fileSecs(blob) {
    return new Promise(function (res) {
      var a = new Audio(), url = URL.createObjectURL(blob), done = false;
      function end(v) { if (done) return; done = true; URL.revokeObjectURL(url); a.removeAttribute('src'); res(v); }
      a.preload = 'metadata';
      a.onloadedmetadata = function () { end(isFinite(a.duration) ? a.duration : NaN); };
      a.onerror = function () { end(NaN); };
      setTimeout(function () { end(NaN); }, 8000);
      a.src = url;
    });
  }
  // file (a File) -> Promise of the new track's id; rejects with 'big', 'long' or 'bad'
  S.musicAdd = function (file) {
    var self = this;
    if (!file || file.size > this.MUSIC_MAX_MB * 1048576) return Promise.reject(new Error('big'));
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = function () { rej(new Error('bad')); };
      fr.readAsArrayBuffer(file);
    }).then(function (bytes) {
      var type = file.type || 'audio/mpeg';
      return fileSecs(new Blob([bytes], { type: type })).then(function (dur) {
        if (!(dur > 0)) {
          // no metadata the <audio> element can read: decode it once to tell (and to know it plays at all)
          return self.decode(bytes.slice(0)).then(function (buf) { return buf.duration; }, function () { throw new Error('bad'); });
        }
        return dur;
      }).then(function (dur) {
        if (dur > self.MUSIC_MAX_S + 0.5) throw new Error('long');
        var id = 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
        var title = String(file.name || 'Nhạc của bạn').replace(/\.[^.]*$/, '').slice(0, 40);
        self.tracks[id] = { title: title, dur: dur, type: type, bytes: bytes };
        return sreq('readwrite', function (st) { return st.put({ name: 'music', id: id, title: title, dur: dur, type: type, bytes: bytes }, 'music:' + id); })
          .then(function () { return id; }, function () { return id; }); // (not kept on this device: plays until the game is closed)
      });
    });
  };
  S.musicDel = function (id) {
    var tr = this.tracks[id];
    if (tr && tr.url) URL.revokeObjectURL(tr.url);
    delete this.tracks[id];
    if (ownId === id) { ownId = null; if (ownEl) { ownEl.pause(); ownEl.removeAttribute('src'); } }
    return sreq('readwrite', function (st) { return st.delete('music:' + id); }).catch(function () {});
  };
  S.ownReady = S.ownLoad();

  window.BGAudio = S;
})();
