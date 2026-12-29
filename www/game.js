/* Ballgames Physics – game flow, input, HUD, menus, replays, tutorial. */
(function () {
  'use strict';
  var E = window.BGP, Snd = window.BGAudio, Meta = window.BGMeta, D = window.BGDraw, HL = window.BGHL;
  var W = E.W, GROUND = E.GROUND, DT = E.DT, COM_H = E.COM_H, INK = D.INK, TAU = D.TAU;
  var DEF_TEAM = [
    { main: '#ef5b5b', dark: '#c63e44', name: 'ĐỎ' },
    { main: '#3fb4ea', dark: '#2387bd', name: 'XANH' }
  ];
  var LEVEL_NAMES = { easy: 'DỄ', normal: 'THƯỜNG', hard: 'KHÓ', hardLite: 'KHÓ' };
  var LEVEL_COINS = { easy: 10, normal: 20, hard: 40 };
  var SCORE_WORDS = { goal: 'VÀOOO!', hoop: 'VÀO RỔ!', posts: 'QUA CỘT!', volley: 'ĂN ĐIỂM!', bomb: 'BÙM!' };
  var FLASH_WORDS = { goal: 'VÀO! ✔', hoop: 'VÀO RỔ! ✔', posts: 'QUA CỘT! ✔', volley: 'CHẠM SÂN!', bomb: 'BÙM!' };
  var NO_SCORER = '#aab4bf';
  var TOOL_SCREENS = ['menu', 'setup', 'settings', 'help', 'shop', 'profiles', 'stats', 'history', 'derby', 'training', 'pause', 'over', 'vote', 'firstRun', 'online', 'customs', 'editor'];
  var ED = window.BGEditor; // the custom sports (editor.js): made, kept and edited there
  var Sync = window.BGSync; // automatic cross-device sync (sync.js)
  // weather & disasters: how often each comes (seconds, counted while nothing else is going on) and how long it lasts
  var WX = {
    fog: { name: 'Sương mù', icon: '🌫️', every: [5, 10], dur: 6 },
    rain: { name: 'Mưa', icon: '🌧️', every: [8, 15], dur: 12 }, // (v4.6: the pitch gets slippery, the ball rolls on)
    quake: { name: 'Động đất', icon: '🏚️', every: [8, 15], dur: 10 },
    lightning: { name: 'Sấm sét', icon: '⚡', every: [8, 15], dur: 1.4 },
    tornado: { name: 'Lốc xoáy', icon: '🌪️', every: [8, 15], dur: 6 }
  };
  var WX_IDS = Object.keys(WX), MOD_IDS = Object.keys(E.MODS), ITEM_IDS = Object.keys(E.ITEMS);
  // v4.3: every one of these lists also has "😐 Bình thường" - the ordinary times with nothing special: ticked, rounds
  // without a variant, waits between power-ups, calm between the weather's phenomena come as before; not ticked, there
  // is always something (a variant every round, power-ups one after another, one phenomenon after another)
  var NORMAL = 'normal', NORMAL_INFO = { icon: '😐', name: 'Bình thường' };
  function hasNormal(list) { return !list || list.indexOf(NORMAL) >= 0; }
  var WARN_TIME = 0.8, ZAP_TIME = 5;

  // ---------- storage ----------
  var load = Meta.load, store = Meta.store;
  var ALL_MAPS = E.MAPS.map(function (m) { return m.id; });
  // every sport that can be ticked: the 8 of the game, then the custom ones (v4.3)
  function allMapIds() { return ALL_MAPS.concat(ED ? ED.ids() : []); }
  // a sport's icon / name, also of a custom one deleted since (a highlight or the history keeps what it was)
  function mapInfo(id, def) { var m = E.MAP_BY_ID[id]; return m ? m : (def ? { icon: def.icon, name: def.name } : { icon: '✏️', name: 'Môn tự tạo' }); }
  var settings = Object.assign({}, E.DEFAULT_SETTINGS, load('settings', {}));
  var prefs = {};
  function normalizePrefs(raw) {
    var p = Object.assign({ level: 'hard', fmtType: 'p', fmtPoints: 5, fmtMinutes: 2, bombTime: 12,
      mods: true, modList: [NORMAL].concat(MOD_IDS), items: true, itemList: [NORMAL].concat(ITEM_IDS), weather: false, wxList: [NORMAL].concat(WX_IDS), beginner: false,
      slots: ['h', 'h', 'h', 'h'], slotLv: null, slots2: ['h', 'h'], slotLv2: null, replay: true, music: true, sound: true, maps: ALL_MAPS.slice(),
      hlAsked: false, hlMode: 'all', hlKeep: 30, side: 'L', askDress: true, skinFx: true }, raw || {});
    // older versions stored the format as 'p5' / 't120'
    if (typeof p.target === 'number' && !p.fmt) p.fmt = 'p' + p.target;
    if (typeof p.fmt === 'string') {
      if (p.fmt[0] === 't') { p.fmtType = 't'; p.fmtMinutes = (+p.fmt.slice(1) || 120) / 60; }
      else { p.fmtType = 'p'; p.fmtPoints = +p.fmt.slice(1) || 5; }
    }
    delete p.fmt; delete p.target;
    // (lists saved before v4.3 had no "Bình thường": it is ticked, as the game played then)
    if (!p.normalV) { [p.modList, p.itemList, p.wxList].forEach(function (l) { if (Array.isArray(l) && l.indexOf(NORMAL) < 0) l.unshift(NORMAL); }); p.normalV = 1; }
    // (v4.6: rain is new - ticked for everybody once, like the weather they already had)
    if (!p.rainV) { if (Array.isArray(p.wxList) && p.wxList.indexOf('rain') < 0) p.wxList.push('rain'); p.rainV = 1; }
    p.modList = keepKnown(p.modList, [NORMAL].concat(MOD_IDS)); p.itemList = keepKnown(p.itemList, [NORMAL].concat(ITEM_IDS)); p.wxList = keepKnown(p.wxList, [NORMAL].concat(WX_IDS));
    // prefs.maps: the sports ticked in the match setup (sports removed in later versions are dropped)
    p.maps = (p.maps || []).filter(function (id) { return E.MAP_BY_ID[id]; });
    if (!p.maps.length) p.maps = ALL_MAPS.slice();
    if (!E.LEVELS[p.level]) p.level = 'hard';
    p.slots = (p.slots || []).slice(); p.slotLv = (p.slotLv || []).slice(); fixSlots(p.slots, p.slotLv, 4, p.level);
    p.slots2 = (p.slots2 || []).slice(); p.slotLv2 = (p.slotLv2 || []).slice(); fixSlots(p.slots2, p.slotLv2, 2, p.level);
    if (['all', 'last', 'none'].indexOf(p.hlMode) < 0) p.hlMode = 'all';
    p.hlKeep = Math.max(1, Math.min(100, Math.round(+p.hlKeep) || 30));
    delete p.sport; delete p.knownMaps;
    return p;
  }
  function keepKnown(list, ids) { list = (list || []).filter(function (k) { return ids.indexOf(k) >= 0; }); return list.length ? list : ids.slice(); }
  // who plays each slot ('h' a person, 'b' a bot) and each bot's own level; older versions had one level for all bots
  function okLevel(l) { return l === 'easy' || l === 'normal' || l === 'hard'; }
  function fixSlots(sl, lv, n, fallbackLv) {
    for (var i = 0; i < n; i++) { sl[i] = sl[i] === 'b' ? 'b' : 'h'; lv[i] = okLevel(lv[i]) ? lv[i] : (okLevel(fallbackLv) ? fallbackLv : 'normal'); }
    sl.length = lv.length = n;
  }
  prefs = normalizePrefs(load('prefs', {}));
  function savePrefs() { store('prefs', prefs); }
  savePrefs();

  // ---------- light / dark ----------
  // prefs.theme: 'light' or 'dark' once chosen; until then it follows the phone
  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function isDark() { return prefs.theme ? prefs.theme === 'dark' : !!(darkQuery && darkQuery.matches); }
  function applyTheme() {
    var dark = isDark();
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#1b2430' : '#5cc04f';
    var tb = document.getElementById('themeBtn');
    if (tb) tb.textContent = dark ? '☀️' : '🌙';
    var tg = document.getElementById('tgDark');
    if (tg) tg.classList.toggle('on', dark);
  }
  function toggleTheme() { prefs.theme = isDark() ? 'light' : 'dark'; savePrefs(); applyTheme(); }
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);
  applyTheme();
  Snd.musicOn = prefs.music; Snd.sfxOn = prefs.sound;

  // ---------- game state ----------
  var G = {
    state: 'menu', prev: 'play', mode: 'bot', me: 0, cfg: null, score: [0, 0], world: null, bot: null, bots: [null, null, null, null],
    demo: true, demoCtl: null, demoNext: 0, queue: [], qi: 0, timer: 0, fade: 0, fadeDir: 0, scorer: -1, credit: -1,
    shake: 0, acc: 0, trails: [[], []], parts: [], armT: [0, 0, 0, 0], pressed: [false, false, false, false], round: 0,
    note: '', noteT: 0, botMs: 0, botWin: 0, perfUpd: 0, perfRen: 0, excite: 0, crowdMood: null, clock: 0, golden: false, roundT: 0,
    word: '', sub: '', hold: [0, 0, 0, 0], tut: null, earned: 0,
    replay: null, modName: '', wx: null, noPoint: '', wxv: { fog: 0, bolt: null, warn: null, zap: 0, bombGone: false }, rwxv: null, screenFlash: 0
  };
  // a side's colour: in a match (and its highlights) the colour its person wears - red / blue otherwise, and for the
  // two teams of 2 vs 2 / the sides of 4 players
  function teamCol(t) { var s = G.looks && G.looks.side; return !G.demo && s && s[t] ? s[t] : DEF_TEAM[t]; }
  function is4(mode) { return mode === 'ffa' || mode === 'team4'; }
  function soloish(mode) { return mode === 'bot' || mode === 'tutorial' || mode === 'training'; }
  function slotTeam(i) { return i < 2 ? 0 : 1; }
  // a player's own colour (his button, his score with 4 players): the shirt he wears - in 2 vs 2 too, where only the
  // shorts and the goals are the team's
  function slotColor(i) {
    if (is4(G.mode) && !G.demo && G.looks && G.looks.four && G.looks.p[i]) return G.looks.p[i].col;
    return G.mode === 'ffa' ? pCol(i) : teamCol(slotTeam(i));
  }
  function nameOf(i) {
    if (G.netNames) return G.netNames[i] || ('P' + (i + 1));
    if (G.derbyNames && !G.demo && i < 2) return G.derbyNames[i]; // (v4.5: a derby match)
    return Meta.profile(i).name || ('P' + (i + 1));
  }
  // a player's own jersey colour (4 players each on his own): in an online match the one he chose on his device
  function pCol(i) {
    if (!G.demo && G.looks && G.looks.ffa && G.looks.p[i]) return G.looks.p[i].col;
    return G.netColors && G.netColors[i] ? G.netColors[i] : Meta.color(i);
  }
  // ---------- shirt colours: nobody wears the same colour as anyone else ----------
  // (when the colour someone wants is taken: the classic ones first, then the rest)
  var COLOR_ORDER = [0, 2, 3, 1, 4, 6, 5, 7, 9, 8, 10, 11, 12, 13, 14, 15];
  // wants[k] = { c: the colour he picked, bot: true for a bot } -> the colour each one wears: the people first (in
  // order), then the bots; one whose colour is taken by someone before him gets the first free one
  function distinctColors(wants) {
    var used = {}, out = [];
    [false, true].forEach(function (bots) {
      wants.forEach(function (w, k) {
        if (!w || !!w.bot !== bots) return;
        var c = Meta.COLORS[w.c] ? w.c : COLOR_ORDER[k];
        if (used[c]) c = COLOR_ORDER.filter(function (x) { return !used[x]; })[0];
        used[c] = 1; out[k] = c;
      });
    });
    return out;
  }
  // 2 vs 2: the two teams' colours (indexes into Meta.COLORS) - both players of a team wear the same shirt and shorts,
  // never the same as the other team (the right team takes the next free colour if both were the same)
  function teamColors() {
    var t = Meta.D.teamCols, a = t[0], b = t[1];
    if (a === b) b = COLOR_ORDER.filter(function (x) { return x !== a; })[0];
    return [a, b];
  }
  // the colours the people of the slots `sl` ('h' / 'b') will wear (the setup screen shows them as in the match;
  // 2 vs 2: their team's colour)
  function slotsColors(sl, mode) {
    if (mode === 'team4') { var tc = teamColors(); return sl.map(function (x, k) { return Meta.COLORS[tc[slotTeam(k)]]; }); }
    return distinctColors(sl.map(function (x, k) { return x === 'h' ? { c: Meta.profile(k).color } : { c: Meta.profile('bot').color, bot: true }; }))
      .map(function (c) { return Meta.COLORS[c]; });
  }
  // a 2 vs 2 team's name ("ĐỎ"): the colour it wears in that match (older highlights / history: red / blue)
  function teamName(t, r) {
    var n = r ? r.teamNames : (G.looks && G.looks.teamNames);
    return n && n[t] ? n[t] : DEF_TEAM[t].name;
  }
  function slotLabel(i) { var n = nameOf(i); return n === 'P' + (i + 1) ? n : 'P' + (i + 1) + ' · ' + n; }

  // ---------- canvas ----------
  var canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
  var view = { s: 1, ox: 0, oy: 0, cw: 1, ch: 1, dpr: 1 };
  // while a highlight video is recorded the canvas is drawn 1280 pixels wide, whatever the screen
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = window.innerWidth, ch = window.innerHeight;
    if (G.exporting) dpr = EXPORT_W / cw;
    canvas.width = 2 * Math.round(cw * dpr / 2); canvas.height = 2 * Math.round(ch * dpr / 2);
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    var s = Math.min(cw / W, ch / E.H);
    view = { s: s, ox: (cw - W * s) / 2, oy: (ch - E.H * s) / 2, cw: cw, ch: ch, dpr: dpr };
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- input ----------
  var keys = {}, pointers = {};
  var P1K = { KeyA: 1, KeyS: 1, KeyD: 1, KeyW: 1, KeyQ: 1, KeyE: 1, KeyZ: 1, KeyX: 1, KeyC: 1, KeyF: 1, KeyG: 1, ShiftLeft: 1, ControlLeft: 1, Space: 1 };
  var P2K = { KeyJ: 1, KeyK: 1, KeyL: 1, KeyI: 1, KeyO: 1, KeyP: 1, KeyM: 1, KeyN: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Enter: 1, NumpadEnter: 1, ShiftRight: 1, ControlRight: 1, Numpad0: 1, Slash: 1, Period: 1 };
  var K4 = [
    { KeyQ: 1, KeyW: 1, KeyE: 1, KeyA: 1, KeyS: 1, KeyD: 1, KeyZ: 1, KeyX: 1, KeyC: 1, ShiftLeft: 1, ControlLeft: 1 },
    { KeyR: 1, KeyT: 1, KeyY: 1, KeyF: 1, KeyG: 1, KeyH: 1, KeyV: 1, KeyB: 1, Space: 1 },
    { KeyU: 1, KeyI: 1, KeyO: 1, KeyJ: 1, KeyK: 1, KeyL: 1, KeyN: 1, KeyM: 1, Comma: 1 },
    { ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Enter: 1, NumpadEnter: 1, ShiftRight: 1, ControlRight: 1, KeyP: 1, Slash: 1, Period: 1, Numpad0: 1, Numpad1: 1, Numpad2: 1, Numpad3: 1 }
  ];
  function isBotSlot(i) { return !!G.bots[i]; }
  function keySlot(code) {
    if (code === 'Escape') return -1;
    if (G.net && G.net.match) return G.net.slot;
    if (soloish(G.mode)) return 0;
    if (is4(G.mode)) { for (var i = 0; i < 4; i++) if (K4[i][code]) return redirect(i); return -1; }
    return P1K[code] ? redirect2(0) : (P2K[code] ? redirect2(1) : -1);
  }
  // 2 players: a side played by a bot hands its key and its half of the screen to the person on the other side
  function redirect2(s) { if (!G.bots[s]) return s; return G.bots[1 - s] ? -1 : 1 - s; }
  // a quadrant that belongs to a bot is handed to the human on the same side
  function redirect(i) {
    if (!isBotSlot(i)) return i;
    var o = i ^ 1;
    return isBotSlot(o) ? -1 : o;
  }
  function pointSlot(x, y) {
    if (G.net && G.net.match) return G.net.slot;
    if (soloish(G.mode)) return 0;
    var right = x >= window.innerWidth / 2;
    if (!is4(G.mode)) return redirect2(right ? 1 : 0);
    return redirect((right ? 2 : 0) + (y < window.innerHeight / 2 ? 1 : 0));
  }
  var latch = [false, false, false, false];
  function clearInput() { keys = {}; pointers = {}; trainDrag = null; for (var i = 0; i < 4; i++) { latch[i] = false; G.hold[i] = 0; } }
  window.addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (trTour) { if (e.code === 'Escape') closeTrainTour(); return; }
    if (dlg) { if (e.code === 'Escape' && dlg.cancel !== undefined) dlg.close(dlg.cancel); return; }
    if (G.state === 'fullvid') {
      if (e.code === 'Escape') closeFullVideo();
      else if (e.code === 'Space') { e.preventDefault(); fvTogglePlay(); }
      else if (e.code === 'ArrowLeft') fvSeekRel(-5);
      else if (e.code === 'ArrowRight') fvSeekRel(5);
      return;
    }
    if (G.state === 'highlight') {
      // ← previous clip, → / Space / Enter next clip (v4.3: other keys no longer skip)
      if (e.code === 'Escape') closeHighlight();
      else if (!e.repeat && !G.hlp.exporting) {
        if (e.code === 'ArrowLeft' || e.code === 'PageUp') hlPrev();
        else if (e.code === 'ArrowRight' || e.code === 'PageDown' || e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') hlNext();
        else if (e.code === 'KeyR') hlAgain(); // (v4.6)
      }
      return;
    }
    if (e.code === 'Escape') { if (G.state === 'paused') resume(); else pauseGame(); return; }
    var slot = keySlot(e.code);
    if (inGame() && slot >= 0) e.preventDefault();
    if (!e.repeat && slot >= 0) latch[slot] = true;
    keys[e.code] = true; Snd.init();
    if (G.state === 'replay' && slot >= 0) skipReplay();
  });
  window.addEventListener('keyup', function (e) { delete keys[e.code]; });
  window.addEventListener('blur', function () { keys = {}; pointers = {}; });
  var touch = document.getElementById('touch'), trainDrag = null;
  touch.addEventListener('pointerdown', function (e) {
    e.preventDefault(); Snd.init();
    if (G.state === 'replay') { skipReplay(); return; }
    if (G.state === 'highlight' || G.state === 'fullvid') return; // (v4.3: the ⏮ / ⏭ buttons go to another clip, a tap on the pitch does nothing)
    if (G.mode === 'training' && G.train && !G.train.graphHidden && G.world && G.state === 'play' && !trTour) {
      var hit = trainPick(e.clientX, e.clientY);
      if (hit) {
        trainDrag = { kind: hit, pid: e.pointerId };
        if (touch.setPointerCapture) try { touch.setPointerCapture(e.pointerId); } catch (err) {}
        trainDragMove(e.clientX, e.clientY);
        return;
      }
    }
    var slot = pointSlot(e.clientX, e.clientY);
    if (slot < 0) return;
    pointers[e.pointerId] = slot; latch[slot] = true;
  });
  touch.addEventListener('pointermove', function (e) {
    if (trainDrag && e.pointerId === trainDrag.pid) { e.preventDefault(); trainDragMove(e.clientX, e.clientY); }
  });
  function release(e) {
    if (trainDrag && e.pointerId === trainDrag.pid) {
      if (trainDrag.kind === 'ball' && G.world && G.train) launchTrainBall(G.world);
      trainDrag = null;
      return;
    }
    delete pointers[e.pointerId];
  }
  touch.addEventListener('pointerup', release);
  touch.addEventListener('pointercancel', release);
  touch.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  function inGame() { return G.state === 'play' || G.state === 'intro' || G.state === 'scored' || G.state === 'replay'; }
  // a tap shorter than one physics step still registers (latch) and lasts at least `tapLen`
  function humanPress(slot, w) {
    if (latch[slot]) { latch[slot] = false; G.hold[slot] = w.time + (settings.tapLen || 0); return true; }
    if (w.time < G.hold[slot]) return true;
    var k;
    for (k in keys) if (keySlot(k) === slot) return true;
    for (k in pointers) if (pointers[k] === slot) return true;
    return false;
  }

  // ---------- screens ----------
  function $(id) { return document.getElementById(id); }
  function show(id) {
    TOOL_SCREENS.forEach(function (k) { $(k).classList.toggle('hidden', k !== id); });
    var playing = id === null && G.state !== 'menu';
    $('pauseBtn').classList.toggle('hidden', !playing || G.state === 'replay' || G.state === 'highlight' || G.state === 'fullvid');
    $('hlClose').classList.toggle('hidden', !(id === null && ((G.state === 'highlight' && !(G.hlp && G.hlp.exporting)) || G.state === 'fullvid')));
    $('hlSpdBtn').classList.toggle('hidden', !(id === null && G.state === 'highlight' && !(G.hlp && G.hlp.exporting)));
    $('hlNav').classList.toggle('hidden', !(id === null && G.state === 'highlight' && !(G.hlp && G.hlp.exporting)));
    $('fvControls').classList.toggle('hidden', !(id === null && G.state === 'fullvid'));
    $('fvAdmin').classList.toggle('hidden', !(id === null && G.state === 'fullvid' && isAdmin()));
    $('fvPrev').classList.toggle('hidden', !isAdmin());
    $('fvNext').classList.toggle('hidden', !isAdmin());
    $('adminBtn').classList.toggle('hidden', id !== 'menu');
    $('coach').classList.toggle('hidden', !(G.mode === 'tutorial' && id === null && G.state !== 'menu'));
    $('trainHud').classList.toggle('hidden', !(G.mode === 'training' && id === null && G.state !== 'menu'));
    G.screen = id;
    if (id && id !== 'editor' && typeof flushPendingSync === 'function') flushPendingSync();
  }
  function refreshMenu() {
    $('menuCoins').textContent = '🪙 ' + Meta.coins();
    $('soundBtn').firstChild.textContent = prefs.sound ? '🔊' : '🔇';
  }
  function segSelect(segId, value) {
    Array.prototype.forEach.call($(segId).children, function (b) { b.classList.toggle('on', b.dataset.v === String(value)); });
  }

  // --- match setup ---
  var setupMode = 'bot';
  function openSetup(mode) {
    setupMode = mode; G.setupFrom = null;
    $('setupTitle').textContent = { '2p': '👥 2 người', bot: '🤖 Đấu với bot', ffa: '🙋 4 người · điểm riêng', team4: '🤝 2 vs 2' }[mode];
    $('rowSlots').classList.toggle('hidden', !(is4(mode) || mode === '2p'));
    refreshSetup();
    show('setup');
  }
  function refreshSetup() {
    var two = setupMode === '2p';
    $('rowLevel').classList.toggle('hidden', setupMode !== 'bot'); // (2 / 4 players: each bot has its own level, on its chip)
    $('rowSide').classList.toggle('hidden', setupMode !== 'bot');
    segSelect('sideSeg', prefs.side);
    segSelect('lvlSeg', prefs.level); segSelect('fmtType', prefs.fmtType);
    var fv = $('fmtValue'), pts = prefs.fmtType === 'p';
    fv.min = pts ? 1 : 0.5; fv.max = pts ? 9999 : 60; fv.step = pts ? 1 : 0.5;
    if (document.activeElement !== fv) fv.value = pts ? prefs.fmtPoints : prefs.fmtMinutes;
    $('fmtUnit').textContent = pts ? 'điểm thì thắng' : 'phút';
    $('rowBomb').classList.toggle('hidden', !prefs.maps.some(function (id) { return E.MAP_BY_ID[id] && E.MAP_BY_ID[id].type === 'bomb'; }));
    if (document.activeElement !== $('bombTime')) $('bombTime').value = prefs.bombTime;
    var sb = $('slotBtns'), sl = two ? prefs.slots2 : prefs.slots, lv = two ? prefs.slotLv2 : prefs.slotLv, dn = two ? derbyNamesFor(setupCfg('2p')) : null;
    sb.innerHTML = '';
    for (var i = 0; i < sl.length; i++) (function (i) {
      var b = document.createElement('button'); b.className = 'chip' + (sl[i] === 'h' ? ' on' : '');
      var nm = dn ? dn[i] : nameOf(i), tag = 'P' + (i + 1);
      b.textContent = sl[i] === 'h' ? '🙋 ' + (nm === tag ? nm : tag + ' ' + nm) : '🤖 ' + tag + ' Bot ' + LEVEL_LABEL[lv[i]];
      b.style.boxShadow = 'inset 0 -6px 0 ' + slotsColors(sl, setupMode)[i].main; // (the shirt he will wear)
      b.addEventListener('click', function () {
        // person -> bot Dễ -> Thường -> Khó -> person (all of them may be bots: a match to watch)
        if (sl[i] === 'h') { sl[i] = 'b'; lv[i] = 'easy'; }
        else if (lv[i] === 'easy') lv[i] = 'normal';
        else if (lv[i] === 'normal') lv[i] = 'hard';
        else sl[i] = 'h';
        savePrefs(); Snd.click(); refreshSetup();
      });
      sb.appendChild(b);
    })(i);
    var ids = allMapIds(), info = {};
    ids.forEach(function (id) { var m = E.MAP_BY_ID[id]; info[id] = { icon: m.icon, name: m.name + (m.custom ? ' ✏️' : '') }; });
    buildChecks($('sportChecks'), 'sportBox', ids, info, prefs.maps);
    var all = prefs.maps.length === ids.length;
    $('sportAll').textContent = all ? 'Chỉ bóng đá' : 'Chọn tất cả';
    // each option has its own list of things to tick, shown while the option is on
    [['tgMods', 'modChecks', prefs.mods, MOD_IDS, E.MODS, prefs.modList],
      ['tgItems', 'itemChecks', prefs.items, ITEM_IDS, E.ITEMS, prefs.itemList],
      ['tgWeather', 'wxChecks', prefs.weather, WX_IDS, WX, prefs.wxList]].forEach(function (o) {
      $(o[0]).classList.toggle('on', o[2]);
      $(o[1]).classList.toggle('hidden', !o[2]);
      if (o[2]) buildChecks($(o[1]), 'optBox', [NORMAL].concat(o[3]), Object.assign({ normal: NORMAL_INFO }, o[4]), o[5]);
    });
    $('tgBeginner').classList.toggle('on', prefs.beginner);
    refreshDerbyRow();
  }
  // checkbox list over `ids` (labels from info[id].icon/name) that edits `list` in place; at least one stays ticked
  function buildChecks(box, cls, ids, info, list) {
    box.innerHTML = '';
    ids.forEach(function (id) {
      var on = list.indexOf(id) >= 0;
      var lab = document.createElement('label'); lab.className = cls + (on ? ' on' : '');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = on;
      cb.addEventListener('change', function () {
        var i = list.indexOf(id);
        if (cb.checked && i < 0) list.push(id);
        else if (!cb.checked && i >= 0) {
          if (list.length > 1) list.splice(i, 1);
          else { cb.checked = true; Snd.beep(false); return; }
        }
        savePrefs(); Snd.click(); refreshSetup();
      });
      var txt = document.createElement('span'); txt.textContent = info[id].icon + ' ' + info[id].name;
      lab.appendChild(cb); lab.appendChild(txt);
      box.appendChild(lab);
    });
  }
  function clampNum(v, lo, hi, step) { v = Math.round(+v / step) * step; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; }
  function readFormat(commit) {
    var fv = $('fmtValue'), v = parseFloat(String(fv.value).replace(',', '.'));
    if (!isFinite(v)) { if (commit) refreshSetup(); return; }
    if (prefs.fmtType === 'p') prefs.fmtPoints = clampNum(v, 1, 9999, 1); else prefs.fmtMinutes = clampNum(v, 0.5, 60, 0.5);
    savePrefs();
    if (commit) fv.value = prefs.fmtType === 'p' ? prefs.fmtPoints : prefs.fmtMinutes;
  }
  function readBomb(commit) {
    var bv = $('bombTime'), v = parseFloat(bv.value);
    if (!isFinite(v)) { if (commit) bv.value = prefs.bombTime; return; }
    prefs.bombTime = clampNum(v, 3, 60, 1); savePrefs();
    if (commit) bv.value = prefs.bombTime;
  }
  $('fmtValue').addEventListener('input', function () { readFormat(false); });
  $('fmtValue').addEventListener('change', function () { readFormat(true); });
  $('bombTime').addEventListener('input', function () { readBomb(false); });
  $('bombTime').addEventListener('change', function () { readBomb(true); });
  $('fmtType').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; prefs.fmtType = b.dataset.v; savePrefs(); Snd.click(); refreshSetup(); });
  $('sideSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; prefs.side = b.dataset.v; savePrefs(); Snd.click(); refreshSetup(); });
  $('lvlSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; prefs.level = b.dataset.v; savePrefs(); Snd.click(); refreshSetup(); });
  $('tgMods').addEventListener('click', function () { prefs.mods = !prefs.mods; savePrefs(); Snd.click(); refreshSetup(); });
  $('tgItems').addEventListener('click', function () { prefs.items = !prefs.items; savePrefs(); Snd.click(); refreshSetup(); });
  $('tgWeather').addEventListener('click', function () { prefs.weather = !prefs.weather; savePrefs(); Snd.click(); refreshSetup(); });
  $('tgBeginner').addEventListener('click', function () { prefs.beginner = !prefs.beginner; savePrefs(); Snd.click(); refreshSetup(); });
  $('sportAll').addEventListener('click', function () {
    prefs.maps = prefs.maps.length === allMapIds().length ? ['soccer'] : allMapIds();
    savePrefs(); Snd.click(); refreshSetup();
  });

  // --- settings ---
  var SLIDERS = [
    { key: 'jump', label: 'Lực nhảy', min: 0.6, max: 1.5, step: 0.05, fmt: 'x' },
    { key: 'kick', label: 'Lực sút', min: 0.6, max: 1.6, step: 0.05, fmt: 'x' },
    { key: 'gravity', label: 'Trọng lực', min: 0.4, max: 1.6, step: 0.05, fmt: 'x' },
    { key: 'bounce', label: 'Độ nảy bóng', min: 0.4, max: 1.4, step: 0.05, fmt: 'x' },
    { key: 'ballSize', label: 'Cỡ bóng', min: 0.7, max: 1.6, step: 0.05, fmt: 'x' },
    { key: 'speed', label: 'Tốc độ game', min: 0.6, max: 1.4, step: 0.05, fmt: 'x' },
    { key: 'jumpDelay', label: 'Độ trễ nhảy (sút trước khi bật)', min: 0, max: 0.12, step: 0.01, fmt: 's' },
    { key: 'tapLen', label: 'Độ dài tối thiểu 1 lần chạm', min: 0, max: 0.2, step: 0.01, fmt: 's' }
  ];
  function buildSettings() {
    var box = $('sliders'); box.innerHTML = '';
    SLIDERS.forEach(function (d) {
      var wrap = document.createElement('div'); wrap.className = 'slider';
      var lab = document.createElement('label');
      var name = document.createElement('span'); name.textContent = d.label;
      var val = document.createElement('span');
      lab.appendChild(name); lab.appendChild(val);
      var inp = document.createElement('input');
      inp.type = 'range'; inp.min = d.min; inp.max = d.max; inp.step = d.step; inp.value = settings[d.key];
      var upd = function () {
        settings[d.key] = +inp.value;
        val.textContent = d.fmt === 'x' ? '×' + (+inp.value).toFixed(2) : Math.round(+inp.value * 1000) + ' ms';
        store('settings', settings);
      };
      inp.addEventListener('input', upd); upd();
      wrap.appendChild(lab); wrap.appendChild(inp); box.appendChild(wrap);
    });
    $('tgReplay').classList.toggle('on', prefs.replay);
    $('tgMusic').classList.toggle('on', prefs.music);
    $('tgSfx').classList.toggle('on', prefs.sound);
    $('tgDark').classList.toggle('on', isDark());
    $('tgAskDress').classList.toggle('on', prefs.askDress);
    $('tgSkinFx').classList.toggle('on', prefs.skinFx !== false);
    buildMusic();
    buildOwnSounds();
    buildHLSettings();
  }
  $('tgReplay').addEventListener('click', function () { prefs.replay = !prefs.replay; savePrefs(); buildSettings(); });
  $('tgMusic').addEventListener('click', function () { prefs.music = !prefs.music; Snd.init(); Snd.setMusic(prefs.music); savePrefs(); buildSettings(); });
  $('tgDark').addEventListener('click', function () { toggleTheme(); Snd.click(); });
  $('tgAskDress').addEventListener('click', function () { prefs.askDress = !prefs.askDress; savePrefs(); Snd.click(); buildSettings(); });
  $('tgSkinFx').addEventListener('click', function () { prefs.skinFx = prefs.skinFx === false; savePrefs(); Snd.click(); buildSettings(); });
  $('soundBtn').addEventListener('click', function () { prefs.sound = !prefs.sound; Snd.sfxOn = prefs.sound; savePrefs(); Snd.init(); Snd.click(); refreshMenu(); });
  $('themeBtn').addEventListener('click', function () { toggleTheme(); Snd.init(); Snd.click(); });
  $('tgSfx').addEventListener('click', function () { prefs.sound = !prefs.sound; Snd.sfxOn = prefs.sound; savePrefs(); buildSettings(); refreshMenu(); });

  // ---------- (v4.5) sounds of one's own (⚙️ Cài đặt): recorded with the microphone or uploaded ----------
  // each one cut to its time (the silence around it cut off), kept on this device only, played in matches, highlights
  // and highlight videos instead of the game's own
  var OWN_SOUNDS = [['kick', '⚽ Sút / chạm bóng'], ['cheer', '🥅 Vào khung thành (cổ vũ)'], ['whistle', '📯 Tiếng còi'], ['jump', '🦘 Nhảy'],
    ['bounce', '🏐 Bóng nảy'], ['post', '🔔 Trúng cột / xà'], ['slap', '✋ Đập bóng (bóng rổ)'], ['swish', '🏀 Bóng lọt lưới rổ'],
    ['explode', '💣 Bom nổ'], ['buzzer', '⏰ Còi hết giờ']];
  var ownRec = null; // the recording under way: { name, ctl, t }
  function secs(x) { return (Math.round(x * 10) / 10).toFixed(1).replace('.', ',') + ' giây'; }
  // (v4.6.1) one row, not one per sound (the settings scrolled on and on): pick the sound, then its buttons; a line
  // under it lists the sounds already your own (a tap picks one)
  var ownSel = 'kick';
  function buildOwnSounds() {
    var box = $('ownSounds');
    if (!box) return;
    box.innerHTML = '';
    if (ownRec) ownSel = ownRec.name;
    var name = ownSel, lim = Snd.OWN[name][0], mine = Snd.custom[name], busy = !!ownRec, me = ownRec && ownRec.name === name;
    var row = el('div', 'own pick'), lab = el('div', 'oname'), sel = el('select', 'chip');
    sel.setAttribute('aria-label', 'Chọn tiếng'); sel.disabled = busy;
    OWN_SOUNDS.forEach(function (o) { var op = el('option', '', o[1] + (Snd.custom[o[0]] ? ' · 🎙️' : '')); op.value = o[0]; sel.appendChild(op); });
    sel.value = name;
    sel.addEventListener('change', function () { ownSel = sel.value; Snd.click(); buildOwnSounds(); });
    lab.appendChild(sel);
    lab.appendChild(el('small', '', (mine ? '🎙️ Của bạn · ' + secs(mine.dur) : 'Mặc định') + ' · tối đa ' + secs(lim)));
    row.appendChild(lab);
    function btn(txt, cls, fn, off) {
      var b = el('button', 'chip' + (cls ? ' ' + cls : ''), txt); b.disabled = !!off;
      b.addEventListener('click', function () { fn(b); });
      row.appendChild(b);
      return b;
    }
    btn('▶', 'pv', function () { Snd.preview(name); }, busy).setAttribute('aria-label', 'Nghe thử');
    if (me) btn('⏹ Dừng · ' + secs(Math.max(0, lim + 1 - ownRec.t)), 'rec', function () { ownRec.ctl.stop(); });
    else btn('🎙️ Ghi âm', 'recb', function () { ownRecord(name); }, busy);
    btn('📁 Tải lên', 'upb', function () { ownUpload(name); }, busy);
    if (mine) btn('↺', 'rsb', function () { Snd.click(); Snd.ownDel(name).catch(function () {}); buildOwnSounds(); toast('Đã dùng lại tiếng mặc định'); }, busy).setAttribute('aria-label', 'Dùng lại tiếng mặc định');
    box.appendChild(row);
    var own = OWN_SOUNDS.filter(function (o) { return Snd.custom[o[0]]; }), sum = el('div', 'ownsum');
    if (!own.length) sum.textContent = 'Đang dùng tiếng của game cho mọi tiếng';
    else {
      sum.appendChild(document.createTextNode('🎙️ Tiếng của bạn: '));
      own.forEach(function (o) {
        var t = el('button', 'tag' + (o[0] === name ? ' on' : ''), o[1]);
        t.addEventListener('click', function () { if (ownRec) return; ownSel = o[0]; Snd.click(); buildOwnSounds(); });
        sum.appendChild(t);
      });
    }
    box.appendChild(sum);
  }
  // keep a prepared sound (from the microphone or a file)
  function ownKeep(name, buf, from) {
    var snd = buf ? Snd.ownPrepare(buf, Snd.OWN[name][0]) : null;
    if (!snd) { toast('⚠️ Không nghe thấy gì – thử lại nhé'); buildOwnSounds(); return; }
    Snd.ownSet(name, snd).catch(function () { toast('⚠️ Không lưu được trên máy này (chỉ dùng tới khi tắt game)'); });
    buildOwnSounds();
    Snd.preview(name);
    toast('🎙️ Đã lưu tiếng ' + from + ' (' + secs(snd.dur) + (snd.cut ? ', đã cắt bớt cho vừa ' + secs(Snd.OWN[name][0]) : '') + ')');
  }
  // the microphone: a little longer than the sound may be (the silence before it is cut off), stopped by ⏹ or then
  function ownRecord(name) {
    if (ownRec) return;
    Snd.init();
    var lim = Snd.OWN[name][0];
    ownRec = { name: name, t: 0, ctl: null };
    var shown = -1;
    ownRec.ctl = Snd.record(lim + 1, function (t) {
      if (!ownRec) return;
      ownRec.t = t;
      var k = Math.floor(t * 5);
      if (k !== shown) { shown = k; buildOwnSounds(); }
    });
    buildOwnSounds();
    toast('🎙️ Đang ghi âm… (tối đa ' + secs(lim) + ')');
    ownRec.ctl.done.then(function (buf) { ownRec = null; ownKeep(name, buf, 'ghi âm'); }, function (e) {
      ownRec = null; buildOwnSounds();
      toast(e && e.name === 'NotAllowedError' ? '⚠️ Chưa được phép dùng micro' : '⚠️ Không ghi âm được trên máy này');
    });
  }
  function ownUpload(name) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'audio/*';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 25 * 1048576) { toast('⚠️ Tệp quá lớn (tối đa 25 MB)'); return; }
      var fr = new FileReader();
      fr.onload = function () {
        Snd.decode(fr.result).then(function (buf) { ownKeep(name, buf, 'tải lên'); }, function () { toast('⚠️ Không đọc được tệp âm thanh này'); });
      };
      fr.onerror = function () { toast('⚠️ Không đọc được tệp'); };
      fr.readAsArrayBuffer(f);
    });
    inp.click();
  }
  Snd.ownReady.then(function () { if (G.screen === 'settings') { buildMusic(); buildOwnSounds(); } });

  // ---------- (v4.6) background music (⚙️ Cài đặt): for each sport the game's music of its kind (by default), another of
  // the game's four, music of one's own (an uploaded file, looped) or none; a change is for that sport only or for all ----------
  var MUSIC_STYLES = [['sport', '🏟️ Sân vận động'], ['beach', '🏖️ Bãi biển'], ['space', '🚀 Không gian'], ['arena', '⚔️ Đấu trường']];
  if (!prefs.musicFor || typeof prefs.musicFor !== 'object') prefs.musicFor = {};
  // what Snd.setStyle gets for a sport: the choice made for it, else the sport itself (the music of its kind)
  // (def: the sport's definition where this device may not have it - a custom sport of the host of an online match)
  function musicFor(id, def) {
    var c = prefs.musicFor[id];
    if (c && /^own:/.test(c) && !Snd.tracks[c.slice(4)]) c = null; // (its file is gone)
    if (c) return c;
    var m = E.MAP_BY_ID[id] || def;
    return (m && m.music) || id;
  }
  function styleName(st) { for (var i = 0; i < MUSIC_STYLES.length; i++) if (MUSIC_STYLES[i][0] === st) return MUSIC_STYLES[i][1]; return st; }
  function musicLabel(c, id) {
    if (!c) return styleName(Snd.defaultStyle((E.MAP_BY_ID[id] && E.MAP_BY_ID[id].music) || id)) + ' (mặc định)';
    if (c === 'off') return '🔇 Tắt nhạc';
    if (/^style:/.test(c)) return styleName(c.slice(6));
    var tr = Snd.tracks[c.slice(4)];
    return tr ? '🎵 ' + tr.title + ' · ' + fmtClock(tr.dur) : styleName('sport');
  }
  // (v4.6.1) one row, not one per sport (the settings scrolled on and on): pick the sport, then its music; a line under
  // it says which sports play something else than their own music (a tap picks one)
  var musicSel = 'soccer';
  function musicNow(id) { var c = prefs.musicFor[id] || ''; return /^own:/.test(c) && !Snd.tracks[c.slice(4)] ? '' : c; }
  function buildMusic() {
    var box = $('musicList');
    if (!box) return;
    box.innerHTML = '';
    var ids = allMapIds(), tracks = Object.keys(Snd.tracks);
    if (ids.indexOf(musicSel) < 0) musicSel = ids[0];
    var id = musicSel, m = mapInfo(id), c = musicNow(id), row = el('div', 'own pick');
    var sp = el('select', 'chip sport');
    sp.setAttribute('aria-label', 'Chọn môn');
    ids.forEach(function (x) { var mi = mapInfo(x), o = el('option', '', mi.icon + ' ' + mi.name + (musicNow(x) ? ' · ✎' : '')); o.value = x; sp.appendChild(o); });
    sp.value = id;
    sp.addEventListener('change', function () { musicSel = sp.value; Snd.click(); buildMusic(); });
    row.appendChild(sp);
    var sel = el('select', 'chip music');
    sel.setAttribute('aria-label', 'Nhạc nền ' + m.name);
    var opt = function (v, txt) { var o = el('option', '', txt); o.value = v; sel.appendChild(o); };
    opt('', 'Mặc định: ' + styleName(Snd.defaultStyle((E.MAP_BY_ID[id] && E.MAP_BY_ID[id].music) || id)));
    MUSIC_STYLES.forEach(function (s) { opt('style:' + s[0], s[1]); });
    tracks.forEach(function (t) { opt('own:' + t, '🎵 ' + Snd.tracks[t].title + ' · ' + fmtClock(Snd.tracks[t].dur)); });
    opt('new', '📁 Tải nhạc của bạn lên…');
    opt('off', '🔇 Tắt nhạc');
    sel.value = c;
    sel.addEventListener('change', function () {
      var v = sel.value;
      sel.value = c; // (shown again as it is until the change is made)
      if (v === 'new') musicUpload(id); else musicChoose(id, v);
    });
    row.appendChild(sel);
    var pv = el('button', 'chip pv', '▶'); pv.setAttribute('aria-label', 'Nghe thử nhạc nền ' + m.name);
    pv.addEventListener('click', function () { musicPreview(musicFor(id)); });
    row.appendChild(pv);
    if (c) {
      var rs = el('button', 'chip rsb', '↺'); rs.setAttribute('aria-label', 'Dùng lại nhạc mặc định cho ' + m.name);
      rs.addEventListener('click', function () { Snd.click(); delete prefs.musicFor[id]; musicSaved(); toast('Đã dùng lại nhạc mặc định cho ' + m.name); });
      row.appendChild(rs);
    }
    box.appendChild(row);
    // the sports with other music: all the same - one line; none - said so
    var ch = ids.filter(function (x) { return musicNow(x); }), sum = el('div', 'ownsum');
    if (!ch.length) sum.textContent = 'Môn nào cũng đang dùng nhạc mặc định của nó';
    else if (ch.length === ids.length && ch.every(function (x) { return musicNow(x) === musicNow(ids[0]); })) sum.textContent = 'Mọi môn: ' + musicLabel(musicNow(ids[0]), ids[0]);
    else {
      sum.appendChild(document.createTextNode('✎ Đã đổi: '));
      ch.forEach(function (x) {
        var mi = mapInfo(x), t = el('button', 'tag' + (x === id ? ' on' : ''), mi.icon + ' ' + musicLabel(musicNow(x), x));
        t.title = mi.name;
        t.addEventListener('click', function () { musicSel = x; Snd.click(); buildMusic(); });
        sum.appendChild(t);
      });
    }
    box.appendChild(sum);
  }
  // a choice made for sport `id` (v: '' for the default): for that sport only, or for every sport?
  function musicChoose(id, v) {
    var m = mapInfo(id), what = v ? musicLabel(v, id) : 'nhạc mặc định của từng môn';
    return dialog('🎵 Đổi nhạc nền', 'Dùng ' + what + ' cho:', [['Chỉ môn này (' + m.icon + ' ' + m.name + ')', 'one', 'green'], ['Cho mọi môn', 'all', 'green'], ['Huỷ', null]], null).then(function (k) {
      if (!k) { buildMusic(); return false; }
      (k === 'all' ? allMapIds() : [id]).forEach(function (x) { if (v) prefs.musicFor[x] = v; else delete prefs.musicFor[x]; });
      musicSaved();
      if (v && v !== 'off') musicPreview(musicFor(id));
      toast('🎵 Đã đổi nhạc nền ' + (k === 'all' ? 'cho mọi môn' : 'cho ' + m.name));
      return true;
    });
  }
  // saved; files no sport uses any more are deleted
  function musicSaved() {
    savePrefs();
    var used = {};
    for (var k in prefs.musicFor) { var c = prefs.musicFor[k]; if (/^own:/.test(c)) used[c.slice(4)] = true; }
    Object.keys(Snd.tracks).forEach(function (t) { if (!used[t]) Snd.musicDel(t); });
    if (G.screen === 'settings') buildMusic();
  }
  function musicUpload(id) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'audio/*';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > Snd.MUSIC_MAX_MB * 1048576) { toast('⚠️ Tệp quá lớn (tối đa ' + Snd.MUSIC_MAX_MB + ' MB)'); return; }
      toast('⏳ Đang đọc tệp nhạc…');
      Snd.musicAdd(f).then(function (t) {
        return musicChoose(id, 'own:' + t).then(function (ok) { if (!ok) musicSaved(); }); // (not used after all: not kept)
      }, function (e) {
        var why = e && e.message;
        toast(why === 'long' ? '⚠️ Bản nhạc dài quá (tối đa 3 phút)' : (why === 'big' ? '⚠️ Tệp quá lớn (tối đa ' + Snd.MUSIC_MAX_MB + ' MB)' : '⚠️ Không đọc được tệp nhạc này'));
      });
    });
    inp.click();
  }
  // ▶: about 10 seconds of a sport's music in the settings (even with the music turned off), then the menu's again
  var musicPv = null;
  function musicPreview(x) {
    Snd.init();
    musicPreviewEnd();
    musicPv = { t: setTimeout(musicPreviewEnd, 10000), was: Snd.musicOn };
    if (!Snd.musicOn) Snd.setMusic(true);
    Snd.setStyle(x);
  }
  function musicPreviewEnd() {
    if (!musicPv) return;
    clearTimeout(musicPv.t);
    var was = musicPv.was; musicPv = null;
    if (G.state === 'menu') Snd.setStyle('menu');
    if (!was) Snd.setMusic(false);
  }
  // --- shop ---
  var shopTab = 'hat', shopSlot = 0;
  function buildShop() {
    $('shopCoins').textContent = '🪙 ' + Meta.coins();
    var tabs = $('shopTabs'); tabs.innerHTML = '';
    Meta.SHOP_TABS.forEach(function (t) {
      var b = document.createElement('button'); b.className = 'chip' + (t.id === shopTab ? ' on' : ''); b.textContent = t.name;
      b.addEventListener('click', function () { shopTab = t.id; Snd.click(); buildShop(); });
      tabs.appendChild(b);
    });
    // (v4.6.1) from the outfits of a derby: for one of its two players, the ball too (each has his own there)
    var dby = derbyKey(shopSlot);
    $('shopFor').classList.toggle('hidden', shopTab === 'ball' && !dby);
    var ss = $('shopSlot'); ss.innerHTML = '';
    (dby ? ['da', 'db'] : [0, 1, 2, 3, 'bot']).forEach(function (i) {
      var b = document.createElement('button'); b.textContent = keyName(i); b.className = i === shopSlot ? 'on' : '';
      b.addEventListener('click', function () { shopSlot = i; Snd.click(); buildShop(); });
      ss.appendChild(b);
    });
    var grid = $('shopGrid'); grid.innerHTML = '';
    Meta.SHOP[shopTab].forEach(function (it) {
      var owned = Meta.owns(shopTab, it.id);
      var eq = shopTab === 'ball' ? ballOf(shopSlot) === it.id : prof(shopSlot)[shopTab] === it.id;
      var card = document.createElement('div');
      card.className = 'card' + (eq ? ' eq' : (owned ? ' owned' : (Meta.coins() < it.price ? ' locked' : '')));
      card.innerHTML = '<div class="ic">' + it.icon + '</div><div>' + it.name + '</div><div class="price">' +
        (eq ? '✔ Đang dùng' : (owned ? 'Đã có · bấm để dùng' : '🪙 ' + it.price)) + '</div>';
      card.addEventListener('click', function () {
        if (!owned) {
          if (!Meta.buy(shopTab, it.id)) { Snd.beep(false); card.animate && card.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], 200); return; }
          Snd.coin();
        } else Snd.click();
        dressEquip(shopTab, it.id, shopSlot);
        buildShop(); refreshMenu();
      });
      grid.appendChild(card);
    });
  }

  // --- player profiles: how each player looks in a match ---
  // "2 người": P1 and P2, each a whole side (two bodies in the side's kit, the name beside the score);
  // "4 người": P1-P4, one body each with the name tag over the head, in the 2 vs 2 kits or each in his own colour.
  // Every card is a small tall picture of the match look; tap one to dress that player.
  var profSlot = 0, profPlayers = 2, profFour = 'team4', profTab = 'hat', previewP = null;
  // (v4.7) choosing the ball: the cards show it as each sport's ball in turn (pvBall: which one now)
  var PV_BALLS = ['soccer', 'basket', 'football', 'volley', 'beach', 'bomb'], pvBall = 0, pvBallT = 0;
  // (v4.6.1) the two players of a derby (profPlayers 'derby'): keys 'da' / 'db', their outfits and balls kept in the
  // derby itself (profDerby), not in the P1 / P2 profiles
  var profDerby = null;
  function derbyKey(k) { return k === 'da' || k === 'db'; }
  function prof(k) { return derbyKey(k) ? derbyLook(profDerby, k.charAt(1)) : Meta.profile(k); }
  function ballOf(k) { return derbyKey(k) ? prof(k).ball : Meta.D.ball; }
  function keyName(k) { return k === 'bot' ? '🤖 Bot' : (derbyKey(k) ? profDerby[k.charAt(1)] : nameOf(k)); }
  function dressEquip(cat, id, k) {
    if (!derbyKey(k)) return Meta.equip(cat, id, k);
    if (!Meta.owns(cat, id)) return false;
    prof(k)[cat] = id; saveDerbies(); return true;
  }
  // the players screen for the two of a derby (from: where its ✔ Xong goes back to - 'derby', 'setup' or a mode to
  // start a match of)
  function openDerbyDress(d, from) {
    profDerby = d; profPlayers = 'derby'; profSlot = 0; G.profFrom = 'derby'; G.dressThen = null;
    if (from !== 'derby') G.dressThen = from;
    buildProfiles(); show('profiles');
  }
  // the cards of the players screen: 2 players, 4 players, the player and the bot ('bot'), or a derby's two
  function profCount() { return profPlayers === 4 ? 4 : 2; }
  function profKey(i) { return profPlayers === 'derby' ? (i ? 'db' : 'da') : (profPlayers === 'bot' && i === 1 ? 'bot' : i); }
  // what each card's person wears there (nobody in the same colour as anyone else, as in the match)
  function profTeam4() { return profPlayers === 4 && profFour === 'team4'; }
  function profColors() {
    if (profTeam4()) { var tc = teamColors(); return [0, 1, 2, 3].map(function (k) { return Meta.COLORS[tc[slotTeam(k)]]; }); }
    var n = profCount(), wants = [];
    for (var k = 0; k < n; k++) wants.push({ c: prof(profKey(k)).color, bot: profKey(k) === 'bot' });
    return distinctColors(wants).map(function (c) { return Meta.COLORS[c]; });
  }
  function buildProfiles() {
    if (profSlot >= profCount()) profSlot = 0;
    if (profPlayers === 'derby' && (!profDerby || derbies.indexOf(profDerby) < 0)) profPlayers = 2; // (the derby is gone)
    var dby = profPlayers === 'derby';
    segSelect('profMode', profPlayers); segSelect('profFour', profFour);
    $('profMode').classList.toggle('hidden', dby);
    $('profFour').classList.toggle('hidden', profPlayers !== 4);
    $('profTitle').textContent = dby ? '🏆 ' + profDerby.name + ' · Trang phục & bóng' : '👤 Người chơi · Trang phục';
    var box = $('profCards'); box.innerHTML = ''; box.classList.toggle('four', profPlayers === 4);
    $('profDone').textContent = G.dressThen && G.dressThen !== 'setup' ? '▶ Vào trận' : '✔ Xong';
    for (var i = 0; i < profCount(); i++) (function (i) {
      var key = profKey(i), bot = key === 'bot', dk = derbyKey(key);
      var card = document.createElement('div'); card.className = 'pcard' + (i === profSlot ? ' on' : '');
      var cv = document.createElement('canvas'); cv.width = 240; cv.height = 360; cv.id = 'profCv' + i;
      var inp = document.createElement('input'); inp.className = 'name'; inp.maxLength = 10; inp.autocomplete = 'off';
      inp.value = bot || dk ? keyName(key) : Meta.profile(i).name; inp.setAttribute('aria-label', bot ? 'Bot' : (dk ? 'Người chơi ' + key.charAt(1).toUpperCase() : 'Tên P' + (i + 1)));
      if (bot) { inp.readOnly = true; inp.title = 'Bot được gọi theo độ khó (🤖 Bot Dễ / Thường / Khó)'; }
      if (dk) { inp.readOnly = true; inp.title = 'Đổi tên ở ✏️ Sửa của derby'; }
      inp.addEventListener('focus', function () { if (profSlot !== i) { profSlot = i; buildDress(); markCards(); } });
      inp.addEventListener('input', function () {
        if (bot || dk) return;
        var v = inp.value.replace(/[<>]/g, '').slice(0, 10);
        Meta.profile(i).name = v || ('P' + (i + 1)); Meta.save();
        drawCard(i); $('profFor').textContent = dressTitle();
      });
      card.addEventListener('click', function (e) { if (e.target === inp || profSlot === i) return; profSlot = i; Snd.click(); if (profTab === 'ball' && !dk) profTab = 'hat'; buildDress(); markCards(); drawCards(); });
      card.appendChild(cv); card.appendChild(inp); box.appendChild(card);
      drawCard(i);
    })(i);
    buildDress();
  }
  function markCards() { Array.prototype.forEach.call($('profCards').children, function (c, k) { c.classList.toggle('on', k === profSlot); }); }
  var DRESS_TAB = { hat: 'Mũ', hair: 'Tóc', shirt: 'Áo', ball: 'Bóng' };
  function dressTitle() {
    var key = profKey(profSlot);
    if (derbyKey(key)) return profTab === 'ball' ? '⚽ Bóng của ' + keyName(key) + ' · trận derby đổi bóng mỗi ván (ván 1: bóng của người bên trái)' : DRESS_TAB[profTab] + ' của ' + keyName(key);
    return profTab === 'ball' ? '⚽ Bóng dùng chung cho mọi người chơi' : DRESS_TAB[profTab] + ' của ' + (key === 'bot' ? '🤖 Bot' : slotLabel(profSlot));
  }
  function dressOn(cat, id) { var k = profKey(profSlot); return cat === 'ball' ? ballOf(k) === id : prof(k)[cat] === id; }
  // the chosen kind (hat, hair, shirt: of the chosen player; the ball: everybody's): what he has, and a way to the shop
  function buildDress() {
    var key = profKey(profSlot), pr = prof(key), cat = profTab, ball = cat === 'ball';
    Array.prototype.forEach.call($('profTabs').children, function (b) { b.classList.toggle('on', b.dataset.tab === cat); });
    $('profFor').textContent = dressTitle();
    $('profCards').classList.toggle('shared', ball && !derbyKey(key));
    // the shirt colour, in every mode: a colour someone else on this screen wears is marked with his number, and
    // choosing it swaps the two (nobody wears the same colour as anyone else)
    $('profColorBox').classList.toggle('hidden', cat !== 'shirt');
    var sw = $('profColors'), cols = profColors(), mine = cols[profSlot], t4 = profTeam4(), myTeam = slotTeam(profSlot);
    // 2 vs 2: the colour is the team's (both players of a team in the same shirt and shorts)
    $('profColorHint').textContent = t4 ? 'Màu áo đội ' + (myTeam === 0 ? 'trái (P1 + P2)' : 'phải (P3 + P4)') + ' – cả đội cùng màu áo và quần, 2 đội khác màu (chọn màu đội kia đang mặc thì hai đội đổi cho nhau)'
      : 'Màu áo – mỗi người một màu (chọn màu người khác đang mặc thì hai người đổi cho nhau)';
    sw.innerHTML = '';
    Meta.COLORS.forEach(function (c, ci) {
      var b = document.createElement('button'), who = -1;
      if (t4) { if (cols[myTeam === 0 ? 2 : 0] === c) who = myTeam === 0 ? 2 : 0; }
      else for (var k = 0; k < profCount(); k++) if (k !== profSlot && cols[k] === c) who = k;
      b.style.background = c.main; b.title = c.name + (who >= 0 ? ' – ' + (t4 ? 'đội ' + (who < 2 ? 'trái' : 'phải') : keyName(profKey(who))) + ' đang mặc' : '');
      b.className = c === mine ? 'on' : (who >= 0 ? 'taken' : '');
      if (who >= 0) { b.dataset.who = t4 ? (who < 2 ? '◀' : '▶') : (profKey(who) === 'bot' ? '🤖' : (derbyKey(profKey(who)) ? profKey(who).charAt(1).toUpperCase() : 'P' + (who + 1))); b.style.color = lum(c.main) > 0.55 ? INK : '#ffffff'; }
      b.addEventListener('click', function () {
        if (c === mine) return;
        var old = Meta.COLORS.indexOf(mine);
        if (t4) {
          var tc = Meta.D.teamCols;
          if (who >= 0) tc[1 - myTeam] = old; // (the other team takes this team's colour)
          tc[myTeam] = ci;
        } else {
          if (who >= 0) prof(profKey(who)).color = old; // (the other one takes this one's colour)
          pr.color = ci;
        }
        if (derbyKey(key)) saveDerbies(); else Meta.save();
        Snd.click(); buildProfiles();
      });
      sw.appendChild(b);
    });
    var grid = $('profGrid'), left = 0; grid.innerHTML = '';
    Meta.SHOP[cat].forEach(function (it) {
      if (!Meta.owns(cat, it.id)) { left++; return; }
      var on = dressOn(cat, it.id), card = document.createElement('div');
      card.className = 'card' + (on ? ' eq' : ' owned'); card.dataset.id = it.id;
      card.innerHTML = '<div class="ic">' + it.icon + '</div><div>' + it.name + '</div>' + (on ? '<div class="price">✔ Đang dùng</div>' : '');
      card.addEventListener('click', function () { dressEquip(cat, it.id, key); Snd.click(); buildDress(); drawCards(); });
      grid.appendChild(card);
    });
    if (left) {
      var more = document.createElement('div'); more.className = 'card more';
      more.innerHTML = '<div class="ic">🛒</div><div>Mua thêm</div><div class="price">còn ' + left + ' món</div>';
      more.addEventListener('click', function () { Snd.click(); openShop(); });
      grid.appendChild(more);
    }
  }
  function drawCards() { for (var k = 0; k < profCount(); k++) drawCard(k); }
  // the shop from the player screen opens on the kind being chosen, for the player being dressed
  function openShop() { shopTab = profTab; shopSlot = profKey(profSlot); G.shopFrom = 'profiles'; buildShop(); show('shop'); }
  $('profTabs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.dataset.tab === profTab) return;
    profTab = b.dataset.tab; Snd.click(); buildDress(); drawCards();
  });
  $('profMode').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; profPlayers = b.dataset.v === 'bot' ? 'bot' : +b.dataset.v; Snd.click(); buildProfiles(); });
  $('profFour').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; profFour = b.dataset.v; Snd.click(); buildProfiles(); });
  // one card: grass, the player's body (or the side's two bodies) as in a match, and his name as the match shows it
  // a player card: the small name over the player's head as the match shows it, with a pointer in his colour
  function cardName(c, name, x, top, col, fs) {
    var ty = Math.max(fs, top - 16), py = ty + fs * 0.6;
    c.beginPath(); c.moveTo(x - 7, py); c.lineTo(x + 7, py); c.lineTo(x, py + 9); c.closePath();
    c.fillStyle = col.main; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
    D.textOutlined(c, name, x, ty, fs, '#ffffff', INK);
  }
  function drawCard(i) {
    var cv = $('profCv' + i);
    if (!cv) return;
    var key = profKey(i), c = cv.getContext('2d'), Wc = cv.width, Hc = cv.height, gy = Hc - 64, pr = prof(key), name = keyName(key === 'bot' || derbyKey(key) ? key : i);
    if (!previewP) previewP = E.createWorld('soccer', null, 1).players;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, Wc, Hc);
    c.fillStyle = '#4fae48'; c.fillRect(0, gy, Wc, Hc - gy); c.fillStyle = '#3f9a39'; c.fillRect(0, gy, Wc, 6);
    var two = profPlayers !== 4, side = two ? i : slotTeam(i), face = side === 0 ? 1 : -1;
    var col = profColors()[i], shorts = null; // (2 vs 2: the whole team in its colour, shorts too)
    var bodies = two ? [{ id: side * 2, x: Wc / 2 - face * 50, role: 1 }, { id: side * 2 + 1, x: Wc / 2 + face * 34, role: 0 }] : [{ id: i, x: Wc / 2, role: 0 }];
    var sc = two ? 1.05 : 1.3, fs = two ? 26 : 22;
    bodies.forEach(function (b, k) {
      var p = previewP[k];
      p.x = b.x; p.y = gy - COM_H * sc; p.a = 0; p.f = face; p.leg = -0.12; E.setScale(p, sc); p.id = b.id;
      c.fillStyle = 'rgba(0,0,0,0.16)'; c.beginPath(); c.ellipse(b.x, gy + 2, 30 * sc, 7, 0, 0, TAU); c.fill();
      D.player(c, p, { col: { main: col.main, dark: col.dark }, shorts: shorts, hat: pr.hat, hair: pr.hair, shirt: pr.shirt, num: two ? b.role + 1 : i + 1, face: 'happy',
        hairCol: b.id % 2 ? '#5b3a1f' : INK, armT: 0.6, mapId: 'soccer' });
    });
    // choosing the ball: the same ball at everybody's feet (v4.7: each sport's ball in turn, in the skin)
    if (profTab === 'ball') {
      var bt = PV_BALLS[pvBall], oval = bt === 'football', br = (two ? 21 : 26) * (bt === 'beach' ? 1.2 : (oval ? 0.85 : 1)), bx = Wc / 2 + face * (two ? 84 : 66);
      c.fillStyle = 'rgba(0,0,0,0.16)'; c.beginPath(); c.ellipse(bx, gy + 2, br * (oval ? 1.4 : 1), 5, 0, 0, TAU); c.fill();
      D.ball(c, { x: bx, y: gy - br * (oval ? 0.92 : 1), ang: oval ? 0 : 0.3 }, bt, br, { skin: ballOf(key), t: 0, fuse: -1 });
    }
    c.font = '900 ' + fs + 'px ' + D.FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    if (two) {
      // the top of the screen in a match: his score pill with the name beside it (toward the middle)
      var pw = 56, ph = 44, px = side === 0 ? Wc - 14 - pw : 14, py = 14;
      D.rrect(c, px, py, pw, ph, 12); c.fillStyle = col.main; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      D.textOutlined(c, '0', px + pw / 2, py + ph / 2 + 2, 30, '#ffffff', INK);
      var nx = side === 0 ? px - 8 : px + pw + 8, room = side === 0 ? nx - 6 : Wc - nx - 6, nfs = fs;
      c.font = '900 ' + nfs + 'px ' + D.FONT;
      var tw = c.measureText(name).width;
      if (tw > room) { nfs *= Math.max(0.55, room / tw); tw = tw * nfs / fs; }
      D.textOutlined(c, name, side === 0 ? nx - tw / 2 : nx + tw / 2, py + ph / 2 + 1, nfs, '#ffffff', INK);
      D.textOutlined(c, derbyKey(key) ? 'Người ' + key.charAt(1).toUpperCase() : (side === 0 ? 'Bên trái' : 'Bên phải'), Wc / 2, Hc - 30, 20, '#ffffff', INK);
    } else {
      // the small name over his head, as in the match
      cardName(c, name, Wc / 2, gy - COM_H * sc - 118 * sc, col, 27);
      // where his button is in a match: a corner of the screen (P1 bottom left, P2 top left, P3 bottom right, P4 top
      // right), named under him and pointed at by an arrow in that corner of the card
      var left = i < 2, bottom = i % 2 === 0, k = CORNERS[i];
      D.textOutlined(c, k, Wc / 2, Hc - 30, 19, '#ffffff', INK);
      c.save();
      c.translate(left ? 24 : Wc - 24, bottom ? Hc - 24 : 24); c.rotate(Math.atan2(bottom ? 1 : -1, left ? -1 : 1));
      c.beginPath(); c.moveTo(-15, -5); c.lineTo(1, -5); c.lineTo(1, -12); c.lineTo(17, 0); c.lineTo(1, 12); c.lineTo(1, 5); c.lineTo(-15, 5); c.closePath();
      c.fillStyle = col.main; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      c.restore();
    }
  }
  var CORNERS = ['Góc dưới trái', 'Góc trên trái', 'Góc dưới phải', 'Góc trên phải'];

  // --- stats ---
  function buildStats() {
    var s = Meta.stats(), rows = [];
    function wl(l) { return s.botWins[l] + ' thắng · ' + s.botLosses[l] + ' thua' + (s.botDraws && s.botDraws[l] ? ' · ' + s.botDraws[l] + ' hoà' : ''); }
    var fav = '', best = 0;
    for (var k in s.goalsBySport) if (s.goalsBySport[k] > best) { best = s.goalsBySport[k]; fav = mapInfo(k).icon + ' ' + mapInfo(k).name; }
    rows.push(['🎮 Trận đã chơi', s.played]);
    rows.push(['🤖 Đấu bot Dễ', wl('easy')]);
    rows.push(['🤖 Đấu bot Thường', wl('normal')]);
    rows.push(['🤖 Đấu bot Khó', wl('hard')]);
    rows.push(['🔥 Chuỗi thắng bot Khó dài nhất', s.bestStreak]);
    rows.push(['⚽ Tổng bàn thắng', s.goals]);
    rows.push(['❤️ Môn ghi nhiều nhất', fav ? fav + ' (' + best + ')' : '—']);
    rows.push(['⚡ Bàn thắng nhanh nhất', s.fastest ? s.fastest.toFixed(1) + ' giây' : '—']);
    rows.push(['🪙 Xu đã kiếm', s.coinsEarned]);
    $('statList').innerHTML = rows.map(function (r) { return '<div class="stat"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('');
  }

  // --- global click actions ---
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    Snd.init(); Snd.click();
    switch (b.dataset.act) {
      case 'setup': openSetup(b.dataset.mode); break;
      case 'start': readFormat(true); readBomb(true); if (G.netRules) netRulesDone(); else askDressThenStart(setupMode); break;
      case 'back': backFromScreen(); break;
      case 'settings': buildSettings(); show('settings'); break;
      case 'defaults':
        settings = Object.assign({}, E.DEFAULT_SETTINGS);
        store('settings', settings); buildSettings(); break;
      case 'help': show('help'); break;
      case 'shop': if (G.screen === 'profiles') openShop(); else { G.shopFrom = G.screen; if (derbyKey(shopSlot)) shopSlot = 0; buildShop(); show('shop'); } break;
      case 'profiles': G.dressThen = null; G.profFrom = G.screen; if (profPlayers === 'derby') profPlayers = 2; buildProfiles(); show('profiles'); break;
      case 'stats': buildStats(); show('stats'); break;
      case 'history': buildHistory(); show('history'); break;
      case 'training': buildTraining(); show('training'); break;
      case 'derby': buildDerbies(); show('derby'); break;
      case 'hlWatch': if (G.lastHL) playHighlight(G.lastHL, 'over'); break;
      case 'fullWatch': if (G.lastFull) playFullMatch(G.lastFull, 'over'); break;
      case 'hlExport': if (G.lastHL) exportHighlight(G.lastHL, 'over'); break;
      case 'favOver': if (G.lastRec) toggleFav(G.lastRec, G.lastHL, function () { b.textContent = favLabel(G.lastRec); }); break;
      case 'resetStats': Meta.resetStats(); buildStats(); break;
      case 'tutorial': startTutorial(); break;
      case 'skipTutorial': Meta.D.tutorialSkipped = true; Meta.save(); show('menu'); break;
      case 'sound': prefs.sound = !prefs.sound; Snd.sfxOn = prefs.sound; savePrefs(); refreshMenu(); break;
      case 'resume': resume(); break;
      case 'restart': restart(); break;
      case 'toMenu': toMenu(); break;
      case 'online': openOnline(); break;
      case 'custom': if (ED) ED.open(); break;
      case 'editBack': if (ED) { ED.restore(); netClose(); G.state = 'menu'; resetBots(); G.mode = '2p'; G.hlm = null; G.hlw = null; G.ps = null; startDemo(); ED.backFromTest(); G.fade = 1; G.fadeDir = -1; } break;
      case 'netRoom': netBackToRoom(); break;
      case 'netLeave': netClose(); toMenu(); break;
    }
  });
  $('pauseBtn').addEventListener('click', function () { pauseGame(); });
  function backFromScreen() {
    if (G.screen === 'editor' && ED) { ED.back(); return; }
    if (G.screen === 'shop' && G.shopFrom === 'profiles') { buildProfiles(); show('profiles'); return; }
    if (G.screen === 'shop' && G.shopFrom === 'online') { G.shopFrom = null; netLookChanged(); openOnline(); return; }
    if (G.screen === 'setup' && G.netRules) { netRulesDone(); return; }
    if (G.screen === 'profiles' && G.profFrom === 'online') { G.profFrom = null; netLookChanged(); openOnline(); return; }
    // (v4.6.1) a derby's outfits: back to the derbies (or to the match setup / on into the match, below)
    if (G.screen === 'profiles' && G.profFrom === 'derby' && !G.dressThen) { G.profFrom = null; profPlayers = 2; buildDerbies(); show('derby'); return; }
    if (G.screen === 'profiles' && G.profFrom === 'derby' && G.dressThen === 'setup') { G.profFrom = null; G.dressThen = null; profPlayers = 2; refreshSetup(); show('setup'); return; }
    if (G.screen === 'online' && G.net) { netAskLeave(); return; }
    // names / outfits changed on the way into a match: on to the match
    if (G.screen === 'profiles' && G.dressThen) { var m = G.dressThen; G.dressThen = null; G.profFrom = null; if (profPlayers === 'derby') profPlayers = 2; show(null); startMatch(setupCfg(m)); return; }
    if (G.screen === 'setup' && G.setupFrom === 'derby') { G.setupFrom = null; buildDerbies(); show('derby'); return; }
    refreshMenu(); show('menu');
  }

  // ---------- flow ----------
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function makeQueue(first, avoid) {
    var q = shuffle(((G.cfg && G.cfg.maps) || prefs.maps).filter(function (id) { return !!E.MAP_BY_ID[id]; }));
    if (!q.length) q = ['soccer']; // (a custom sport deleted since)
    if (first && q.indexOf('soccer') > 0) { q.splice(q.indexOf('soccer'), 1); q.unshift('soccer'); }
    if (avoid && q.length > 1 && q[0] === avoid) q.push(q.shift());
    return q;
  }
  // colour of the scoring structure on one side (0 = left, the target of the right-hand side).
  // 4-player solo: it shows who would get the point (grey while nobody of that side has touched the ball).
  function targetColor(side) {
    var team = side === 0 ? 1 : 0;
    if (!G.demo && G.looks && G.looks.ffa && G.world) {
      var who = G.world.ball.lastBy[team];
      return who >= 0 ? G.looks.p[who].col.main : NO_SCORER;
    }
    return teamCol(team).main;
  }
  function matchSettings() {
    var cfg = G.cfg || {};
    return Object.assign({}, settings, { beginner: !!cfg.beginner, powerups: !!cfg.items, itemList: cfg.itemList, itemNormal: hasNormal(cfg.itemList), bombTime: cfg.bombTime,
      allowSolo: cfg.mode === '2p' || cfg.mode === 'bot' }); // (a custom sport with 1 player a side: only where one button plays a whole side)
  }
  // a random modifier for the round, from the ones ticked in the setup that suit this sport
  // (😐 Bình thường ticked: 45% of the rounds without one, as before; not ticked: a variant every round)
  function pickMods(id) {
    if (!G.cfg || !G.cfg.mods || (hasNormal(G.cfg.modList) && Math.random() > 0.55)) return {};
    var list = E.modsFor(id).filter(function (k) { return !G.cfg.modList || G.cfg.modList.indexOf(k) >= 0; }), m = {};
    if (!list.length) return m;
    m[list[Math.floor(Math.random() * list.length)]] = true;
    return m;
  }
  function newWorld(id, serve, swapRoles, mods) {
    var w = E.createWorld(id, G.demo ? settings : matchSettings(), (Math.random() * 4294967295) >>> 0, mods || {});
    if (swapRoles) for (var i = 0; i < 4; i++) w.players[i].role = 1 - w.players[i].role;
    E.resetRound(w, serve);
    w.events.length = 0;
    return w;
  }
  function startDemo() {
    G.demo = true; G.mode = '2p'; G.cfg = null; G.wx = null; G.rwxv = null;
    G.wxv = { fog: 0, bolt: null, warn: null, zap: 0, bombGone: false };
    var id = ALL_MAPS[Math.floor(Math.random() * ALL_MAPS.length)];
    G.world = newWorld(id, -1); G.crowdSeed = G.world.seed; G.trails = [[], []];
    G.demoCtl = [demoController(0), demoController(1)]; G.demoNext = 0;
    Snd.quiet = true; Snd.setStyle('menu'); Snd.setCrowd(false);
  }
  function resetBots() {
    G.bot = null; G.bots = [null, null, null, null]; G.botLv = [null, null, null, null];
  }
  function newBot(team, level, slot) {
    var b = new E.Bot(team, level, (Math.random() * 4294967295) >>> 0, slot);
    if (G.cfg && G.cfg.beginner) b.extraMistake = 0.2;
    return b;
  }
  function fmtString() {
    return prefs.fmtType === 't' ? 't' + Math.round(clampNum(prefs.fmtMinutes, 0.5, 60, 0.5) * 60) : 'p' + clampNum(prefs.fmtPoints, 1, 9999, 1);
  }
  // cfg: { mode, level, fmt ('p5' = first to 5, 't120' = 120 s), maps, mods, modList, items, itemList, weather, wxList, bombTime, beginner, slots }
  // Start pressed in the match setup: a match with people in it first asks whether to change the players' names /
  // outfits (unless "don't ask again" was ticked - it can be switched back on in Settings)
  function askDressThenStart(mode) {
    var people = mode === 'bot' || (mode === '2p' ? prefs.slots2 : prefs.slots).indexOf('h') >= 0;
    if (!prefs.askDress || !people) { show(null); startMatch(setupCfg(mode)); return; }
    var body = document.createElement('div'), p = document.createElement('p');
    p.textContent = 'Đổi tên hoặc trang phục cho người chơi trước khi đá không?';
    var lab = document.createElement('label'); lab.className = 'dlgCheck';
    var cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'dlgNoAsk';
    var txt = document.createElement('span'); txt.textContent = 'Không hỏi lại (bật lại trong ⚙️ Cài đặt)';
    lab.appendChild(cb); lab.appendChild(txt); body.appendChild(p); body.appendChild(lab);
    dialog('👤 Tên & trang phục', body, [['👤 Đổi', 'dress'], ['▶ Đá luôn', 'play', 'green']], 'stay').then(function (v) {
      if (cb.checked) { prefs.askDress = false; savePrefs(); }
      if (v === 'dress' && mode === '2p' && setupDerby && derbyById(setupDerby.id)) openDerbyDress(derbyById(setupDerby.id), mode); // (v4.6.1)
      else if (v === 'dress') {
        G.profFrom = null; G.dressThen = mode; profPlayers = is4(mode) ? 4 : (mode === 'bot' ? 'bot' : 2); if (is4(mode)) profFour = mode;
        buildProfiles(); show('profiles');
      } else if (v === 'play') { show(null); startMatch(setupCfg(mode)); }
    });
  }
  function startMatch(cfg) {
    Snd.init();
    musicPreviewEnd(); // (v4.6: a sport's music being tried out in the settings)
    // (a caller giving one level for all bots and no level per slot: every bot at that level)
    var one = cfg && cfg.level && !cfg.levels && !cfg.levels2 ? [cfg.level, cfg.level, cfg.level, cfg.level] : null;
    if (one) cfg = Object.assign({ levels: one, levels2: one.slice(0, 2) }, cfg);
    cfg = Object.assign({ level: prefs.level, fmt: fmtString(), maps: prefs.maps.slice(), mods: prefs.mods, modList: prefs.modList.slice(),
      items: prefs.items, itemList: prefs.itemList.slice(), weather: prefs.weather, wxList: prefs.wxList.slice(), bombTime: prefs.bombTime,
      beginner: prefs.beginner, slots: prefs.slots.slice(), levels: prefs.slotLv.slice(), slots2: prefs.slots2.slice(), levels2: prefs.slotLv2.slice(),
      side: prefs.side }, cfg);
    G.cfg = cfg; G.mode = cfg.mode; G.demo = false; G.derbyNames = cfg.mode === '2p' ? derbyNamesFor(cfg) : null; G.round = 0; G.earned = 0; G.golden = false; // (v4.5: a derby's two names; v4.6: the rest of this line had slipped into that comment - a new match counted its rounds on from the last one)
    G.matchT = 0; G.goalsLog = []; G.playedMaps = []; G.hlm = { clips: [], singles: [], misses: [] }; G.lastHL = null; G.lastFull = null; G.ps = newStats(); G.ts = newTeamStats();
    G.fullRec = (cfg.mode !== 'training' && cfg.mode !== 'tutorial') ? { rounds: [], cur: null, events: [], framesTotal: 0, dur: 0, evSeq: 0 } : null;
    G.score = is4(cfg.mode) ? [0, 0, 0, 0] : [0, 0];
    G.target = cfg.fmt[0] === 'p' ? +cfg.fmt.slice(1) : 0;
    G.clock = cfg.fmt[0] === 't' ? +cfg.fmt.slice(1) : 0;
    resetBots();
    // against the bot the player picks his side: G.me = 0 left (red), 1 right (blue)
    G.me = cfg.mode === 'bot' && cfg.side === 'R' ? 1 : 0;
    if (cfg.mode === 'bot') G.bot = newBot(1 - G.me, cfg.level, -1);
    // each bot's level (G.botLv[slot], or [side] with 2 players), for its name
    var lvOf = function (list, i) { return list && okLevel(list[i]) ? list[i] : cfg.level; };
    if (is4(cfg.mode)) for (var i = 0; i < 4; i++) if (cfg.slots[i] === 'b') { G.botLv[i] = lvOf(cfg.levels, i); G.bots[i] = newBot(slotTeam(i), G.botLv[i], i); }
    if (cfg.mode === '2p') for (i = 0; i < 2; i++) if ((cfg.slots2 || [])[i] === 'b') { G.botLv[i] = lvOf(cfg.levels2, i); G.bots[i] = newBot(i, G.botLv[i], -1); }
    G.looks = matchLooks(); G.hlSettings = matchSettings();
    if (G.net && G.net.host) netAnnounce();
    G.queue = makeQueue(true); G.qi = 0;
    clearInput();
    Snd.quiet = false;
    G.crowdSeed = (Math.random() * 4294967295) >>> 0;
    startRound(-1);
    G.fade = 1; G.fadeDir = -1;
    show(null);
    if (!Meta.D.trTour) setTimeout(function () { if (G.mode === 'training' && G.state === 'play' && !trTour) startTrainTour(); }, 350);
  }
  // the ball of a round of a derby match: the two players' balls in turn, the left one's first
  function derbyBall(looks, round) { return looks.balls[(Math.max(1, round) - 1) % 2]; }
  function restart() {
    if (G.mode === 'tutorial') { startTutorial(); return; }
    if (G.mode === 'training') { startTraining(); return; }
    if (G.net && G.net.host) { netStartMatch(); return; } // (online: the room as it is now, bots for those who left)
    startMatch(G.cfg);
  }
  function startRound(serve) {
    G.round++; G.skinFx = null;
    if (G.looks && G.looks.balls) G.looks.ball = derbyBall(G.looks, G.round); // (v4.6.1: a derby's two balls in turn)
    var id = G.queue[G.qi], mods = (G.mode === 'tutorial' || G.mode === 'training') ? {} : pickMods(id);
    G.world = newWorld(id, serve, is4(G.mode) && G.round % 2 === 0, mods);
    var mk = Object.keys(mods)[0];
    G.modName = mk && E.MODS[mk] ? E.MODS[mk].icon + ' ' + E.MODS[mk].name : '';
    if (G.ts && SHOT_TYPES[G.world.arena.type]) G.ts.shotRounds++; // (shots and clearances only where there is a goal to shoot at)
    G.roundMods = mods; G.clipDone = false; G.missDrop = null; G.hlw = G.hlm ? newWatch() : null; G.psT = [-9, -9, -9, -9]; G.pressT = [-9, -9, -9, -9];
    G.cf = G.hlw ? new CfLog() : null;
    if (G.playedMaps && G.playedMaps.indexOf(id) < 0) G.playedMaps.push(id);
    if (G.bot) G.bot.reset();
    G.bots.forEach(function (b) { if (b) b.reset(); });
    G.state = 'intro'; G.timer = 1.6; G.trails = [[], []]; G.scorer = -1; G.credit = -1; G.acc = 0; G.roundT = 0; G.flash = null;
    G.noPoint = ''; G.screenFlash = 0;
    G.wx = G.cfg && G.cfg.weather && G.mode !== 'tutorial' && G.mode !== 'training' ? newWeather(G.cfg.wxList) : null;
    G.wxv = { fog: 0, bolt: null, warn: null, zap: 0, bombGone: false };
    // a tap's minimum hold is measured in world time, which restarts with every round
    for (var i = 0; i < 4; i++) { G.hold[i] = 0; latch[i] = false; }
    G.rec = new Recorder();
    fullRecStartRound(id, mods);
    Snd.setStyle(musicFor(id)); Snd.setCrowd(!!E.MAP_BY_ID[id].crowd); // (v4.6: the music chosen for it)
    G.view = null;
    if (G.net && G.net.host && G.net.sess) netRound(id, mods);
  }
  function nextRound() {
    var last = G.queue[G.qi];
    if (!G.noPoint) G.qi++; // a round stopped without a point is played again in the same sport
    if (G.qi >= G.queue.length) { G.queue = makeQueue(false, last); G.qi = 0; }
    startRound(G.scorer >= 0 ? 1 - G.scorer : -1);
    G.fadeDir = -1;
  }

  // ---------- scoring ----------
  var OBJ_IN = { goal: ' vào lưới', hoop: ' vào rổ', posts: ' bay qua cột', volley: '' };
  function commentary(w, team) {
    var A = w.arena, b = w.balls[w.scoreBall] || w.ball, word = SCORE_WORDS[A.type], sub = '';
    if (A.type === 'bomb') { return { word: word, sub: 'Bom nổ bên sân ' + (team === 0 ? 'phải' : 'trái') + '!' }; }
    // (v4.3.1) the ball went in off an object of a custom sport after anybody's last touch, or nobody touched it at
    // all: no shot of anybody's ("SÚT XA SIÊU PHẨM!" was called for a ball pushed in by a moving bar nobody had kicked:
    // the last touch's place was then the edge of the pitch)
    var last = Math.max(b.touchT[0], b.touchT[1]);
    if (b.objT > last) return { word: 'ĐỒ VẬT GHI!', sub: last < 0 ? 'Không ai chạm bóng – đồ vật tự đưa vào! 🧱' : 'Bóng dội đồ vật' + OBJ_IN[A.type] + '! 🧱' };
    if (b.lastTeam < 0) return { word: word, sub: '' };
    var own = b.lastTeam !== team;
    if (own && A.type === 'hoop') return { word: 'VÀO RỔ NHÀ!', sub: 'Ôi không, đưa bóng vào rổ nhà!' };
    if (own && A.type !== 'volley') return { word: 'PHẢN LƯỚI!', sub: 'Ôi không, đưa bóng vào lưới nhà!' };
    var goalX = team === 0 ? W : 0, far = Math.abs(goalX - b.lastX) > 900;
    // (v4.4) basketball: a dunk, a basket from the far half worth 2 points
    if (E.isDunk(w, b, team)) return { word: 'ÚP RỔ!', sub: '💥 Úp rổ cực mạnh!', dunk: true };
    if (w.scorePts > 1) word = SCORE_WORDS[A.type] + ' +' + w.scorePts;
    if (E.isBicycle(b, team)) sub = 'XE ĐẠP CHỔNG NGƯỢC! 🚲';
    else if (b.lastKind === 'head') sub = A.type === 'hoop' ? 'Đánh đầu vào rổ! 🗣️' : 'ĐÁNH ĐẦU! 🗣️';
    else if (w.scorePts > 1) sub = (far ? 'Ném từ xa tít' : 'Ném từ sân nhà') + ' – ' + w.scorePts + ' điểm! 🎯';
    else if (w.fx.kick[team] > 0) sub = A.type === 'hoop' && w.arena.P.arm ? 'SIÊU NÉM LỬA! 🔥' : 'SIÊU SÚT LỬA! 🔥';
    else if (far && A.type !== 'volley') sub = A.type === 'hoop' ? 'Ném xa từ giữa sân! 🎯' : 'SÚT XA SIÊU PHẨM! 🚀';
    else if (G.roundT < 4) sub = 'CHỚP NHOÁNG! ⚡';
    return { word: word, sub: sub };
  }
  function onScore(team) {
    if (G.demo) { if (G.demoNext <= 0) G.demoNext = 1.3; return; }
    var w = G.world, b = w.balls[w.scoreBall] || w.ball, col = teamCol(team), pts = w.scorePts || 1;
    G.scorer = team; G.credit = w.credit; G.noteT = 0; G.goalBall = w.scoreBall; G.pts = pts;
    if (G.wx) G.wx.zap = null;
    var com = commentary(w, team);
    G.word = com.word; G.sub = com.sub;
    if (G.mode === 'tutorial' || G.mode === 'training') return;
    hlScored(team);
    var human = !soloish(G.mode) || team === G.me;
    G.scoreBefore = G.score.slice();
    if (G.mode === 'ffa') {
      if (G.credit >= 0) { G.score[G.credit] += pts; col = pCol(G.credit); }
    } else if (G.mode === 'team4') {
      for (var i = 0; i < 4; i++) if (slotTeam(i) === team) G.score[i] += pts;
    } else G.score[team] += pts;
    if (human) {
      var st = Meta.stats();
      st.goals++; st.goalsBySport[w.arena.map.id] = (st.goalsBySport[w.arena.map.id] || 0) + 1;
      if (!st.fastest || G.roundT < st.fastest) st.fastest = G.roundT;
      Meta.save();
      if (soloish(G.mode)) { G.earned += 2; }
    }
    G.state = 'scored'; G.timer = 1.9; G.shake = com.dunk ? 1.7 : 1; G.excite = 1;
    G.crowdMood = team === 0 ? { left: 'celebrate', right: 'sad', t: 2.4 } : { left: 'sad', right: 'celebrate', t: 2.4 };
    G.rec.mark(w, team);
    var A0 = w.arena.type;
    if (b.lastTeam >= 0 && b.lastTeam !== team && A0 !== 'volley' && A0 !== 'bomb') statAdd(b.lastPid, 'own'); else statAdd(G.credit, 'goals');
    if (G.goalsLog) G.goalsLog.push({ t: Math.round(G.matchT), team: team, credit: G.credit, map: w.arena.map.id, who: scorerName(team, G.credit), sub: com.sub || com.word });
    fullRecEvent('goal', { by: G.credit, team: team, bi: w.scoreBall || 0, x: Math.round(b.x), y: Math.round(b.y), score: G.score.slice() });
    confetti(b.x, b.y, team, col);
    skinFxStart(w, b, team, G.credit); // (v4.5)
    Snd.whistle(); Snd.cheer();
    try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) { /* not supported */ }
  }
  function uniqueLeader() {
    var s = G.score, best = -1, who = -1, tie = false;
    var idx = G.mode === 'team4' ? [0, 2] : (G.mode === 'ffa' ? [0, 1, 2, 3] : [0, 1]);
    idx.forEach(function (i) { if (s[i] > best) { best = s[i]; who = i; tie = false; } else if (s[i] === best) tie = true; });
    return tie ? -1 : who;
  }
  function matchWinner() {
    if (G.target) { for (var i = 0; i < G.score.length; i++) if (G.score[i] >= G.target) return i; return -1; }
    if (G.clock > 0) return -1;
    return uniqueLeader();
  }
  // draw = the time ran out level and the players voted to stop there
  function endMatch(draw) {
    G.state = 'over';
    Snd.setCrowd(false);
    var w = draw ? -1 : matchWinner(), txt, color = '', html, st = Meta.stats(), reward = G.earned, mode = G.mode;
    var people = voters().length; // (bots only: a match to watch)
    if (people) { st.played++; st.byMode[mode] = (st.byMode[mode] || 0) + 1; }
    html = scoreHtml();
    if (mode === 'ffa') {
      if (!draw) { txt = slotName(w) + ' THẮNG! 🏆'; color = textCol(pCol(w)); }
      reward += 5;
    } else if (mode === 'team4') {
      if (!draw) { var t = w < 2 ? 0 : 1; txt = 'ĐỘI ' + teamName(t).toUpperCase() + ' THẮNG! 🏆'; color = textCol(teamCol(t)); }
      reward += 5;
    } else if (mode === '2p') {
      if (!draw) { txt = slotName(w) + ' THẮNG! 🏆'; color = textCol(teamCol(w)); }
      reward += 5;
    } else {
      var lvl = G.cfg.level, won = w === G.me;
      if (draw) { st.botDraws[lvl] = (st.botDraws[lvl] || 0) + 1; reward += 5; if (lvl === 'hard') st.streak = 0; }
      else if (won) { st.botWins[lvl]++; reward += LEVEL_COINS[lvl]; if (lvl === 'hard') { st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); } }
      else { st.botLosses[lvl]++; reward += 3; if (lvl === 'hard') st.streak = 0; }
      if (!draw) { color = textCol(teamCol(w)); txt = won ? 'BẠN THẮNG! 🏆' : 'BOT THẮNG! 🤖'; }
    }
    if (draw) txt = 'HOÀ! 🤝';
    if (!people) reward = 0;
    Meta.save();
    Meta.addCoins(reward);
    $('resultText').textContent = txt;
    $('resultText').style.color = color;
    $('resultScore').innerHTML = html;
    $('resultReward').textContent = reward > 0 ? '+' + reward + ' 🪙' : '';
    if (reward > 0) Snd.coin();
    // (the highlight first: a shot still in the air, near misses still waiting, are counted before the tables)
    var clips = finishHighlights(), ms = matchStats(w, draw), ts = teamStats(), pbox = $('resultStats');
    pbox.innerHTML = '';
    if (ts) pbox.appendChild(teamPanel(ts, mode, null));
    if (ms) pbox.appendChild(statsTable(ms, mode));
    // the match goes into the history, with its highlight (kept or not as the player chose)
    var rec = matchRecord(w, draw);
    if (ED && ED.played && !G.cfg.test) ED.played(rec.maps); // (v4.6.1: the custom sports' match counts)
    if (ms) { rec.ps = ms.list; rec.mvp = ms.mvp; }
    // (v4.5) a derby match: its result goes into the derby, whose tally shows under the score
    var dby = derbyAdd(rec, w, draw), dstr = dby ? derbyStreak(dby) : '';
    $('resultDerby').innerHTML = dby ? '🏆 ' + esc(dby.name) + ': ' + derbyTally(dby) + (dstr ? '<br>' + esc(dstr) : '') : '';
    if (ts) rec.ts = ts;
    var hl = clips ? { match: { id: rec.id, date: rec.date, mode: mode, fmt: G.cfg.fmt, settings: G.hlSettings, looks: G.looks, names: sideNames(),
      mvp: ms ? { n: ms.list[ms.mvp].n, r: ms.list[ms.mvp].r } : null }, clips: clips } : null;
    var full = finishFullRec({ id: rec.id, date: rec.date, mode: mode, fmt: G.cfg.fmt, settings: G.hlSettings, looks: G.looks, names: sideNames(),
      score: rec.score.slice(), maps: rec.maps.slice(), dur: rec.dur, golden: !!G.golden,
      mvp: ms ? { n: ms.list[ms.mvp].n, r: ms.list[ms.mvp].r } : null });
    G.lastHL = hl; G.lastFull = full; G.lastRec = rec;
    var tools = [['☰ Menu', 'toMenu'], [favLabel(rec), 'favOver']];
    if (G.cfg.test) tools.unshift(['🛠️ Sửa tiếp', 'editBack']); // (a test match from the editor)
    if (full) tools.push(['🎬 Xem cả trận', 'fullWatch']);
    if (hl) tools.push(['🎬 Highlight', 'hlWatch'], ['⬇️ Tải HL', 'hlExport']);
    setOverButtons([['↻ CHƠI LẠI', 'restart']], tools);
    if (G.net && G.net.host) { tools.splice(1, 0, ['🌐 Về phòng', 'netRoom']); setOverButtons([['↻ CHƠI LẠI', 'restart']], tools); netOver(txt, color, ms); }
    show('over');
    (prefs.hlAsked || (!hl && !full) ? Promise.resolve() : askPolicy()).then(function () {
      return HL.addMatch(rec, hl, { mode: prefs.hlMode, keep: prefs.hlKeep }, full);
    });
  }
  function matchRecord(winner, draw) {
    var mode = G.mode, fmt = G.cfg.fmt || '';
    var matchDur = Math.round(G.matchT || 0);
    if (fmt[0] === 't' && !G.golden) {
      var cfgDur = +fmt.slice(1) || 0;
      if (cfgDur > 0 && matchDur >= cfgDur - 1) matchDur = cfgDur;
    }
    var r = {
      id: 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), date: Date.now(), mode: mode, fmt: fmt,
      maps: (G.playedMaps || []).slice(), score: G.score.slice(), names: [0, 1, 2, 3].map(nameOf), bots: G.bots.map(Boolean),
      winner: draw ? -1 : winner, draw: !!draw, dur: matchDur, goals: G.goalsLog || [], hl: null
    };
    if (G.golden) r.golden = true;
    // what everybody wore (the history shows the match in its own colours)
    if (G.looks) { r.side = G.looks.side.map(function (c) { return { main: c.main, dark: c.dark }; }); r.cols = G.looks.p.map(function (x) { return { main: x.col.main, dark: x.col.dark }; }); }
    if (mode === 'team4' && G.looks && G.looks.teamNames) r.teamNames = G.looks.teamNames.slice();
    // custom sports: their icon and name (shown even after the sport is deleted) and (v4.3.1) their share code, as
    // they were in this match: the sport can be had again from the history, even after it is changed or deleted
    r.maps.forEach(function (id) { var m = E.MAP_BY_ID[id]; if (m && m.custom) { r.mapInfo = r.mapInfo || {}; r.mapInfo[id] = { icon: m.icon, name: m.name, code: E.shareCode(m.def) }; } });
    if (G.cfg.test) r.test = true;
    if (mode === 'bot') r.level = G.cfg.level;
    else if (G.bots.some(Boolean)) {
      r.levels = G.botLv.slice();
      var lvs = r.levels.filter(Boolean);
      if (lvs.every(function (l) { return l === lvs[0]; })) r.level = lvs[0]; // (one level for all its bots)
    }
    if (mode === 'bot') { r.result = draw ? 'draw' : (winner === G.me ? 'win' : 'loss'); r.me = G.me; }
    return r;
  }
  // white or yellow kits are unreadable as text on the white result card
  function lum(hex) { var n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }
  function textCol(col) {
    if (isDark()) return lum(col.main) > 0.3 ? col.main : 'var(--text)';
    return lum(col.main) < 0.72 ? col.main : (lum(col.dark) < 0.62 ? col.dark : 'var(--text)');
  }
  function scoreSpan(col, txt) { return '<span style="color:' + textCol(col) + '">' + txt + '</span>'; }
  function setOverButtons(main, tools) {
    var m = $('overMain'); m.textContent = main[0][0]; m.dataset.act = main[0][1];
    var t = $('overTools'); t.innerHTML = '';
    tools.forEach(function (x) { var b = document.createElement('button'); b.className = 'btn'; b.textContent = x[0]; b.dataset.act = x[1]; t.appendChild(b); });
  }
  function pauseGame() {
    if (trTour) closeTrainTour();
    if (netGuest()) { netAskLeave(); return; } // (a guest can't stop everybody's match: he can leave it)
    if (!inGame() || G.state === 'replay') return;
    G.prev = G.state; G.state = 'paused'; clearInput();
    Snd.hold('pause', true); // (v4.3.2) no music while the match stands still - see update()
    if (netHosting()) G.net.sess.stop();
    $('pauseEdit').classList.toggle('hidden', !(G.cfg && G.cfg.test));
    show('pause');
  }
  function resume() {
    if (G.state !== 'paused') return;
    G.state = G.prev; G.acc = 0; clearInput(); Snd.hold('pause', false);
    if (netHosting() && G.state === 'play') G.net.sess.go(netRate());
    show(null);
  }
  function toMenu() {
    if (G.cfg && G.cfg.test && ED) ED.restore(); // (after a test match: the saved version of the sport is the one played again)
    netClose();
    G.state = 'menu'; resetBots(); G.mode = '2p'; G.hlm = null; G.hlw = null; G.ps = null; G.derbyNames = null; G.skinFx = null; G.train = null;
    startDemo(); refreshMenu(); show('menu');
    G.fade = 1; G.fadeDir = -1;
  }
  // out of sight (another tab / app, the home screen, the screen off): the match pauses (audio.js puts the sound to sleep)
  function outOfSight() { if (netGuest()) clearInput(); else pauseGame(); }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) outOfSight();
    else if (Sync) Sync.kick();
  });
  window.addEventListener('online', function () { if (Sync) Sync.kick(); });
  // the Android app sent to the background / brought back (MainActivity.onPause / onResume) - also where the WebView
  // does not tell the page it is hidden
  window.__appPause = function () { Snd.setAway('app', true); outOfSight(); };
  window.__appResume = function () { Snd.setAway('app', false); if (Sync) Sync.kick(); if (Date.now() - updAt > 6 * 3600e3) checkUpdate(true); }; // (v4.6.1: a long while in the background - a new version since?)
  // Android back button (called from the native wrapper); returns true when handled
  window.__back = function () {
    if (dlg) { if (dlg.cancel !== undefined) dlg.close(dlg.cancel); return true; }
    if (G.state === 'fullvid') { closeFullVideo(); return true; }
    if (G.state === 'highlight') { closeHighlight(); return true; }
    if (G.state === 'vote') return true;
    if (inGame()) { if (G.state === 'replay') skipReplay(); else pauseGame(); return true; }
    if (G.state === 'paused') { resume(); return true; }
    if (G.state === 'over') { toMenu(); return true; }
    // (changing names / outfits on the way into a match: back goes back to the match setup, not into the match)
    if (G.screen === 'profiles' && G.dressThen) { G.dressThen = null; G.profFrom = null; if (profPlayers === 'derby') profPlayers = 2; refreshSetup(); show('setup'); return true; }
    if (ED && ED.tourOn()) { ED.tourClose(); return true; }
    if (G.screen && G.screen !== 'menu') { backFromScreen(); return true; }
    return false;
  };

  // ---------- online ----------
  // G.net: the room this device is in (null when not online).
  //  host:  { host: true, room (BGOnline.Host), code, mode, slots: [{ who: 'host' | a guest's id | '', bot: '' | level }] x4,
  //           me / people[id]: { name, hat, hair, shirt, color, ping }, match (a match is on), sess (BGNet.HostSession),
  //           slot (this device's button) }
  //  guest: { host: false, room (BGOnline.Guest), code, view (the room as the host sent it), match, sess
  //           (BGNet.GuestSession), slot }
  // In a match the host plays the real match (scores, weather, highlights); while a round is played every device shows
  // its prediction (see net.js); between rounds the guests see the host's picture.
  var NET_STATUS_MS = 100, NET_MIRROR_MS = 1000 / 30, NET_LOBBY_PING_MS = 700;
  var NET_STATES = ['intro', 'play', 'scored', 'replay', 'paused'];
  function netHosting() { return !!(G.net && G.net.host && G.net.match && G.net.sess); }
  function netGuest() { return !!(G.net && !G.net.host && G.net.match && G.net.sess); }
  function netSlots(mode) { return mode === '2p' ? 2 : 4; }
  function netRate() { return (settings.speed || 1) * (G.world && G.world.arena.timeScale || 1); }
  function netEdited() { if (netHosting()) G.net.sess.edited(); }
  function cleanName(x) { return String(x == null ? '' : x).replace(/[<>]/g, '').slice(0, 10).trim(); }
  function cleanText(x) { return String(x == null ? '' : x).slice(0, 80); }
  function myLook() { var p = Meta.profile(0); return { name: cleanName(p.name) || 'P1', hat: p.hat, hair: p.hair, shirt: p.shirt, color: p.color }; }
  // what a guest says he looks like: only things that exist
  function cleanLook(l) {
    l = l && typeof l === 'object' ? l : {};
    var ok = function (cat, id, d) { return typeof id === 'string' && Meta.find(cat, id) ? id : d; };
    var c = Math.floor(+l.color);
    return { name: cleanName(l.name) || 'Khách', hat: ok('hat', l.hat, 'none'), hair: ok('hair', l.hair, 'default'), shirt: ok('shirt', l.shirt, 'plain'),
      color: c >= 0 && c < Meta.COLORS.length ? c : 0, ping: 0 };
  }
  function netRulesText() {
    var maps = prefs.maps.map(function (id) { return E.MAP_BY_ID[id] ? E.MAP_BY_ID[id].icon : ''; }).join('');
    return 'Luật: ' + fmtFormat(fmtString()) + ' · ' + maps + (prefs.mods ? ' · 🎲 biến thể' : '') + (prefs.items ? ' · 🎁 vật phẩm' : '') +
      (prefs.weather ? ' · ⛈️ thời tiết' : '') + (prefs.beginner ? ' · 🐣 người mới' : '');
  }

  // --- the online screen: make a room, join one, the room ---
  function openOnline() {
    if (!window.BGOnline || !window.BGNet || !BGOnline.available()) {
      dialog('🌐 Chơi online', 'Máy này chưa chơi online được (trình duyệt cần hỗ trợ WebRTC). Hãy cập nhật trình duyệt / ứng dụng.', [['OK', 'ok']], 'ok');
      return;
    }
    $('onName').textContent = myLook().name;
    netShowRoom();
    show('online');
  }
  $('onCreate').addEventListener('click', function () { Snd.init(); Snd.click(); if (!G.net) netCreate(); });
  $('onJoin').addEventListener('click', function () { Snd.init(); Snd.click(); if (!G.net) netJoin($('onCode').value); });
  $('onCode').addEventListener('input', function () { var v = BGOnline.cleanCode($('onCode').value); if (v !== $('onCode').value) $('onCode').value = v; $('onMsg').textContent = ''; });
  $('onCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (!G.net) netJoin($('onCode').value); } });
  $('onLeave').addEventListener('click', function () { Snd.click(); netAskLeave(); });
  $('onCopy').addEventListener('click', function () {
    Snd.click();
    var code = G.net && G.net.code;
    if (!code) return;
    try { navigator.clipboard.writeText(code).then(function () { toast('Đã chép mã phòng ' + code); }, function () { toast('Mã phòng: ' + code); }); } catch (e) { toast('Mã phòng: ' + code); }
  });
  $('onMode').addEventListener('click', function (e) {
    var b = e.target.closest('button'), n = G.net;
    if (!b || !n || !n.host || n.match) return;
    Snd.click(); netSetMode(b.dataset.v);
  });
  $('onRulesBtn').addEventListener('click', function () {
    var n = G.net; if (!n || !n.host) return;
    Snd.click(); G.netRules = true; openSetup(n.mode);
    $('rowSlots').classList.add('hidden'); $('setupTitle').textContent = '⚙️ Luật trận online';
    document.querySelector('#setup [data-act="start"]').textContent = '✔ Xong';
  });
  $('onGo').addEventListener('click', function () { var n = G.net; if (!n || !n.host || !n.code) return; Snd.init(); Snd.click(); netStartMatch(); });
  function netRulesDone() {
    G.netRules = false;
    document.querySelector('#setup [data-act="start"]').textContent = '▶ BẮT ĐẦU';
    if (G.net && G.net.host) netBroadcastRoom();
    openOnline();
  }
  // the room on screen: the host's from its own data, a guest's from what the host sent
  function netShowRoom() {
    var n = G.net;
    $('onStart').classList.toggle('hidden', !!n);
    $('onRoom').classList.toggle('hidden', !n);
    if (!n) return;
    var v = n.host ? netHostView(null) : n.view;
    $('onRoomCode').textContent = n.code || '·····';
    $('onStatus').textContent = n.status || '';
    $('onRulesBtn').classList.toggle('hidden', !n.host);
    $('onGo').classList.toggle('hidden', !n.host);
    $('onGo').disabled = !n.code;
    $('onMode').classList.toggle('locked', !n.host);
    var box = $('onSlots'); box.innerHTML = '';
    if (!v) { $('onHint').textContent = 'Đang vào phòng…'; $('onRules').textContent = ''; return; }
    segSelect('onMode', v.mode);
    var ns = netSlots(v.mode), four = ns === 4;
    box.classList.toggle('four', four);
    for (var i = 0; i < ns; i++) (function (i) {
      var tcol = v.mode === 'team4' && v.tc ? Meta.COLORS[v.tc[slotTeam(i)]] : null;
      var s = v.slots[i] || {}, card = document.createElement('div'), col = four ? (v.mode === 'ffa' ? null : tcol || DEF_TEAM[slotTeam(i)]) : DEF_TEAM[i];
      card.className = 'onSlot' + (s.kind === 'open' ? ' open' : '') + (s.mine ? ' mine' : '');
      var where = four ? 'P' + (i + 1) + ' · ' + (v.mode === 'ffa' ? 'mỗi người 1 đội' : 'đội ' + (tcol ? tcol.name.toLowerCase() : (i < 2 ? 'đỏ' : 'xanh'))) : (i === 0 ? '◀ bên trái (đỏ)' : 'bên phải (xanh) ▶');
      var who = s.kind === 'open' ? '⏳ Đang chờ người vào…' : (s.kind === 'bot' ? '🤖 Bot ' + (LEVEL_LABEL[s.bot] || '') : (s.kind === 'host' ? '👑 ' : '🙋 ') + s.name + (s.mine ? ' (bạn)' : ''));
      var what = s.kind === 'host' ? 'chủ phòng' : (s.kind === 'guest' ? (s.ping ? 'ping ' + s.ping + ' ms' : 'đã vào') :
        (n.host ? 'chạm để đổi: trống → bot Dễ → Thường → Khó' : (s.kind === 'open' ? 'chạm để vào chỗ này' : 'bot đá chỗ này')));
      [['where', where], ['who', who], ['what', what]].forEach(function (x) { var e = document.createElement('div'); e.className = x[0]; e.textContent = x[1]; card.appendChild(e); });
      if (tcol) card.style.borderLeftColor = tcol.main; // (2 vs 2: the team's colour)
      else if (s.color >= 0 && Meta.COLORS[s.color] && s.kind !== 'bot' && s.kind !== 'open') card.style.borderLeftColor = Meta.COLORS[s.color].main;
      else if (col) card.style.borderLeftColor = col.main;
      card.addEventListener('click', function () {
        if (n.host) { if (s.kind === 'open' || s.kind === 'bot') { Snd.click(); netCycleBot(i); } }
        else if (s.kind === 'open') { Snd.click(); n.room.send({ t: 'want', slot: i }, true); }
      });
      box.appendChild(card);
    })(i);
    $('onHint').textContent = n.host ? (n.code ? 'Gửi mã phòng cho bạn bè để họ vào. Chỗ còn trống khi bắt đầu sẽ do bot đá.' : 'Đang mở phòng…') :
      (v.playing ? 'Trận đang đá – chờ chút nhé.' : 'Chờ chủ phòng bắt đầu…');
    $('onRules').textContent = v.rules || '';
  }
  // the room as a guest (forId) or the host (null) sees it
  function netHostView(forId) {
    var n = G.net, slots = [];
    for (var i = 0; i < 4; i++) {
      var s = n.slots[i], p = s.who === 'host' ? n.me : (s.who ? n.people[s.who] : null);
      slots.push({ kind: s.who === 'host' ? 'host' : (s.who ? 'guest' : (s.bot ? 'bot' : 'open')), name: p ? p.name : '', bot: s.bot || '', color: p ? p.color : -1,
        ping: p && s.who !== 'host' ? p.ping || 0 : 0, mine: forId ? s.who === forId : s.who === 'host' });
    }
    return { mode: n.mode, slots: slots, rules: netRulesText(), playing: !!n.match, tc: teamColors() };
  }
  function netBroadcastRoom() {
    var n = G.net;
    if (!n || !n.host) return;
    for (var id in n.people) n.room.send(id, { t: 'room', code: n.code, v: netHostView(id) }, true);
    if (G.screen === 'online') netShowRoom();
  }
  function netSetMode(mode) {
    var n = G.net, ns = netSlots(mode), who = [];
    n.slots.forEach(function (s) { if (s.who) who.push(s.who); });
    if (who.length > ns) { toast('Phòng đang có ' + who.length + ' người – chế độ này chỉ ' + ns + ' người'); return; }
    n.mode = mode; prefs.onlineMode = mode; savePrefs();
    for (var i = 0; i < 4; i++) { n.slots[i].who = who[i] || ''; if (who[i]) n.slots[i].bot = ''; }
    netBroadcastRoom();
  }
  function netCycleBot(i) { var s = G.net.slots[i]; s.bot = { '': 'easy', easy: 'normal', normal: 'hard', hard: '' }[s.bot || '']; netBroadcastRoom(); }
  function netFreeSlot() { var n = G.net, ns = netSlots(n.mode); for (var i = 0; i < ns; i++) if (!n.slots[i].who) return i; return -1; }
  function netSlotOf(id) { var n = G.net; for (var i = 0; i < 4; i++) if (n.slots[i].who === id) return i; return -1; }

  // --- the host ---
  function netCreate() {
    var mode = ['2p', 'ffa', 'team4'].indexOf(prefs.onlineMode) >= 0 ? prefs.onlineMode : '2p';
    var n = G.net = { host: true, code: '', mode: mode, slots: [], people: {}, me: myLook(), status: 'Đang mở phòng…', match: false, sess: null, slot: 0 };
    for (var i = 0; i < 4; i++) n.slots.push({ who: i === 0 ? 'host' : '', bot: '' });
    n.room = new BGOnline.Host({
      ready: function (code) { if (G.net !== n) return; n.code = code; n.status = 'Phòng đã mở'; netShowRoom(); },
      join: function () { /* (he says who he is first: 'hello') */ },
      message: function (id, m) { if (G.net === n) netHostMessage(id, m); },
      leave: function (id) { if (G.net === n) netHostLeave(id); },
      error: function (type) { if (G.net === n) netFail('Không mở được phòng (' + type + '). Kiểm tra mạng rồi thử lại.'); }
    });
    netShowRoom();
  }
  function netFail(msg) {
    var n = G.net;
    G.net = null; G.netNames = null; G.netColors = null; G.view = null;
    try { if (n && n.room) n.room.close(); } catch (e) { /* gone */ }
    if (G.state !== 'menu') toMenu();
    openOnline();
    $('onMsg').textContent = msg;
  }
  function netHostMessage(id, m) {
    var n = G.net;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') {
      if (m.v !== BGNet.VERSION) { n.room.send(id, { t: 'nope', why: 'version' }, true); return; }
      if (n.match) { n.room.send(id, { t: 'nope', why: 'busy' }, true); return; }
      var free = netFreeSlot();
      if (free < 0) { n.room.send(id, { t: 'nope', why: 'full' }, true); return; }
      n.people[id] = cleanLook(m.look);
      n.slots[free].who = id; n.slots[free].bot = '';
      toast('🙋 ' + n.people[id].name + ' đã vào phòng'); Snd.coin();
      netBroadcastRoom();
      return;
    }
    var p = n.people[id];
    if (!p) return;
    if (m.t === 'want') {
      var k = Math.floor(+m.slot);
      if (!n.match && k >= 0 && k < netSlots(n.mode) && !n.slots[k].who) {
        n.slots.forEach(function (s) { if (s.who === id) s.who = ''; });
        n.slots[k].who = id; n.slots[k].bot = '';
        netBroadcastRoom();
      }
    } else if (m.t === 'ping') { p.ping = Math.max(0, Math.min(9999, Math.round(+m.ms) || 0)); netBroadcastRoom(); }
    else if (m.t === 'look') { var l = cleanLook(m.look); l.ping = p.ping; n.people[id] = l; netBroadcastRoom(); }
    else if (m.t === 'bye') n.room.drop(id);
    else if (n.sess) n.sess.onMessage(id, m);
    else if (m.t === 'pi') n.room.send(id, { t: 'po', i: m.i, T: 0, k: 1, r: -1, p: 0 }, false);
  }
  function netHostLeave(id) {
    var n = G.net, p = n.people[id];
    if (!p) return;
    delete n.people[id];
    for (var i = 0; i < 4; i++) if (n.slots[i].who === id) {
      n.slots[i].who = '';
      if (n.match && n.sess && i < n.sess.ns) {
        // a bot plays on in his place
        var ns = n.sess.ns;
        n.slots[i].bot = 'normal'; G.botLv[i] = 'normal'; G.bots[i] = newBot(ns === 2 ? i : slotTeam(i), 'normal', ns === 2 ? -1 : i);
        G.note = '👋 ' + p.name + ' đã rời phòng · bot đá thay'; G.noteT = 2.6;
      }
    }
    if (n.sess) n.sess.removePeer(id);
    toast('👋 ' + p.name + ' đã rời phòng');
    netBroadcastRoom();
  }
  // ▶ BẮT ĐẦU in the room: a match for the people in it, bots in the other places
  function netStartMatch() {
    var n = G.net, ns = netSlots(n.mode), slots = [], levels = [];
    n.me = myLook();
    for (var i = 0; i < 4; i++) { var s = n.slots[i]; slots.push(i < ns && s.who ? 'h' : 'b'); levels.push(s.bot || 'normal'); }
    n.slot = netSlotOf('host');
    var cfg = { mode: n.mode, online: true };
    if (ns === 2) { cfg.slots2 = slots.slice(0, 2); cfg.levels2 = levels.slice(0, 2); } else { cfg.slots = slots; cfg.levels = levels; }
    G.netNames = n.slots.map(function (x) { return x.who === 'host' ? n.me.name : (x.who && n.people[x.who] ? n.people[x.who].name : ''); });
    G.netColors = n.slots.map(function (x, k) { var p = x.who === 'host' ? n.me : n.people[x.who]; return Meta.COLORS[p ? p.color : k] || Meta.COLORS[k]; });
    show(null);
    startMatch(cfg);
  }
  // (from startMatch) a match starts: its session, and every guest learns his button, the names and the looks
  function netAnnounce() {
    var n = G.net, ns = netSlots(G.mode), id;
    n.match = true; n.statusT = 0; n.mirrorT = 0; n.lastSt = ''; n.viewW = E.emptyWorld();
    n.sess = new BGNet.HostSession(ns, n.slot, function (pid, m, rel) { n.room.send(pid, m, rel); });
    for (id in n.people) { var k = netSlotOf(id); n.sess.addPeer(id, k < ns ? k : -1); }
    for (id in n.people) n.room.send(id, { t: 'start', ns: ns, you: netSlotOf(id), mode: G.mode, fmt: G.cfg.fmt, level: G.cfg.level, target: G.target, clock: G.clock,
      score: G.score, looks: G.looks, names: G.netNames, colors: G.netColors, bots: G.bots.map(Boolean), botLv: G.botLv }, true);
    netBroadcastRoom();
  }
  function netLooks() {
    var n = G.net, four = is4(G.mode), people = [];
    for (var k = 0; k < (four ? 4 : 2); k++) {
      var s = n.slots[k], p = s.who === 'host' ? n.me : (s.who ? n.people[s.who] : null);
      people.push(p && !G.bots[k] ? { look: p } : { bot: true });
    }
    var L = looksFor(people, four);
    G.netColors = L.p.map(function (x) { return x.col; }); // (what everybody wears, sent to the guests too)
    return L;
  }
  // (from startRound) a new round for everybody
  function netRound(id, mods) {
    var n = G.net;
    var m = E.MAP_BY_ID[id], info = { map: id, mods: mods, settings: matchSettings(), rate: netRate(), modName: G.modName, looks: G.looks };
    if (m && m.custom) info.def = m.def; // (a custom sport: the guests play it from its definition)
    n.sess.round(G.round, G.world, info);
    n.statusT = 0;
  }
  // a frame of a round being played: the real match goes on as far as everybody's buttons are known; this device
  // shows its prediction of the present
  function netHostPlay(dt) {
    var n = G.net, s = n.sess;
    s.rate = netRate();
    G.netPress = n.slot >= 0 ? humanPress(n.slot, G.world) : false;
    s.frame(dt, G.netPress, netHostStep);
    if (G.state === 'play' && s.world === G.world) {
      G.view = s.view(dt, n.viewW);
      var ev = s.pred.takeEvents();
      for (var i = 0; i < ev.length; i++) eventFx(ev[i]);
      pushTrails(G.view);
    } else G.view = null;
  }
  // one real step: the bots choose (on the real match), then the step with everybody's official presses
  function netHostStep(k) {
    var w = G.world, s = G.net.sess;
    for (var i = 0; i < s.ns; i++) if (G.bots[i]) s.botPress(i, updateBot(G.bots[i], w), k);
    physicsStep(w, s.inputs(k), false, true);
    return G.state !== 'play';
  }
  // every frame while in a room
  function netTick() {
    var n = G.net, now = performance.now();
    if (n.host) {
      if (!n.match || !n.sess) return;
      var st = G.state;
      if (NET_STATES.indexOf(st) < 0) return;
      if (st !== n.lastSt || now - n.statusT >= NET_STATUS_MS) { n.statusT = now; n.lastSt = st; netSendStatus(st); }
      // between rounds (the intro, after a point, the replay): the picture
      if ((st === 'intro' || st === 'scored' || st === 'replay') && G.world && now - n.mirrorT >= NET_MIRROR_MS) {
        n.mirrorT = now;
        n.sess.each({ t: 'mf', r: G.round, d: BGNet.toText(BGNet.encode(G.world)) }, false);
      }
    } else if (!n.match && n.room && n.room.ok && now - (n.pingT || 0) >= NET_LOBBY_PING_MS) {
      n.pingT = now; n.pingN = (n.pingN || 0) + 1; n.pings = n.pings || {}; n.pings[n.pingN] = now;
      n.room.send({ t: 'pi', i: n.pingN }, false);
    }
  }
  function netSendStatus(st) {
    var n = G.net, wv = G.wxv || {};
    if (G.note !== n.lastNote) { n.lastNote = G.note; n.noteId = (n.noteId || 0) + 1; }
    n.sess.each({ t: 'st', s: st, sc: G.score, cl: Math.round(G.clock * 10) / 10, gd: G.golden ? 1 : 0, rd: G.round, mn: G.modName || '',
      scr: G.scorer, cr: G.credit, gb: G.goalBall | 0, w: G.word || '', sb: G.sub || '', np: G.noPoint ? 1 : 0, ni: n.noteId || 0, nt: G.note || '', nT: G.noteT || 0,
      wx: { f: wv.fog || 0, b: wv.bolt ? [wv.bolt.x, wv.bolt.y, wv.bolt.age] : 0, w: wv.warn ? [wv.warn.x, wv.warn.t] : 0, z: wv.zap || 0, zb: wv.zapBall | 0, bg: wv.bombGone ? 1 : 0 },
      bt: G.bots.map(Boolean), bl: G.botLv }, false);
  }
  // (from endMatch) the result for the guests
  function netOver(txt, color, ms) {
    var n = G.net;
    if (!n.sess) return;
    n.sess.stop();
    n.sess.each({ t: 'over', txt: txt || '', col: color || '', sc: G.score,
      ms: ms ? { mvp: ms.mvp, list: ms.list.map(function (x) { return { n: x.n, g: x.g, s: x.s, sh: x.sh, t: x.t, o: x.o, r: x.r }; }) } : null }, true);
  }
  // 🌐 Về phòng: from the result back to the room (everybody)
  function netBackToRoom() {
    var n = G.net;
    if (!n) { toMenu(); return; }
    if (n.host) for (var id in n.people) n.room.send(id, { t: 'lobby' }, true);
    netLobbyScreen();
    netBroadcastRoom();
  }
  function netLobbyScreen() {
    if (G.net) { G.net.match = false; G.net.sess = null; }
    G.state = 'menu'; resetBots(); G.mode = '2p'; G.hlm = null; G.hlw = null; G.ps = null; G.view = null; G.netNames = null; G.netColors = null;
    startDemo(); refreshMenu(); openOnline();
    G.fade = 1; G.fadeDir = -1;
  }
  // leaving the room (and the match): the others are told
  function netClose() {
    var n = G.net;
    if (!n) return;
    G.net = null; G.netNames = null; G.netColors = null; G.view = null;
    try {
      if (n.host) { for (var id in n.people) n.room.send(id, { t: 'bye' }, true); }
      else n.room.send({ t: 'bye' }, true);
    } catch (e) { /* gone */ }
    setTimeout(function () { try { n.room.close(); } catch (e) { /* gone */ } }, 300);
  }
  function netAskLeave() {
    var n = G.net;
    if (!n) { toMenu(); return; }
    var txt = n.host ? (n.match ? 'Trận online sẽ dừng với mọi người.' : 'Phòng sẽ đóng lại với mọi người.') : (n.match ? 'Bạn sẽ rời trận này (bot đá thay bạn).' : 'Bạn sẽ rời phòng này.');
    dialog('🌐 Rời phòng?', txt, [['Ở lại', 'stay'], ['🚪 Rời phòng', 'leave', 'red']], 'stay').then(function (v) { if (v === 'leave') { netClose(); toMenu(); } });
  }
  // my name / outfit changed (in the player screen, from the room)
  function netLookChanged() {
    var n = G.net;
    if (!n) return;
    if (n.host) { n.me = myLook(); netBroadcastRoom(); } else n.room.send({ t: 'look', look: myLook() }, true);
  }

  // --- a guest ---
  function netJoin(code) {
    code = BGOnline.cleanCode(code);
    if (code.length !== BGOnline.CODE_LEN) { $('onMsg').textContent = 'Mã phòng gồm ' + BGOnline.CODE_LEN + ' ký tự (chữ và số).'; return; }
    var n = G.net = { host: false, code: code, view: null, status: 'Đang vào phòng ' + code + '…', match: false, sess: null, slot: -1 };
    n.room = new BGOnline.Guest(code, {
      open: function () { if (G.net !== n) return; n.status = 'Đã vào phòng'; n.room.send({ t: 'hello', v: BGNet.VERSION, look: myLook() }, true); netShowRoom(); },
      message: function (m) { if (G.net === n) netGuestMessage(m); },
      close: function (why) { if (G.net === n) netGuestClosed(why); }
    });
    netShowRoom();
  }
  function netGuestClosed(why) {
    var n = G.net;
    G.net = null; G.netNames = null; G.netColors = null; G.view = null;
    var msg = n.nope || (why === 'nohost' ? 'Không có phòng ' + n.code + ' – kiểm tra lại mã phòng.' :
      (why === 'timeout' ? 'Không kết nối được tới phòng ' + n.code + '. Kiểm tra mạng rồi thử lại.' : 'Mất kết nối với chủ phòng (hoặc chủ phòng đã đóng phòng).'));
    var wasIn = n.match || !!n.view;
    if (G.state !== 'menu') toMenu();
    openOnline();
    $('onMsg').textContent = msg;
    if (wasIn) dialog('🌐 Chơi online', msg, [['OK', 'ok']], 'ok');
  }
  function netGuestMessage(m) {
    var n = G.net, now = performance.now();
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'room':
        if (m.v && typeof m.v === 'object' && Array.isArray(m.v.slots)) {
          var tc = Array.isArray(m.v.tc) ? m.v.tc.slice(0, 2).map(function (c) { c = Math.floor(+c); return Meta.COLORS[c] ? c : -1; }) : [];
          n.view = { mode: ['2p', 'ffa', 'team4'].indexOf(m.v.mode) >= 0 ? m.v.mode : '2p', rules: cleanText(m.v.rules), playing: !!m.v.playing,
            tc: tc.length === 2 && tc[0] >= 0 && tc[1] >= 0 ? tc : [0, 2],
            slots: m.v.slots.slice(0, 4).map(function (x) { x = x || {}; return { kind: ['host', 'guest', 'bot', 'open'].indexOf(x.kind) >= 0 ? x.kind : 'open',
              name: cleanName(x.name), bot: okLevel(x.bot) ? x.bot : '', ping: Math.round(+x.ping) || 0, color: Math.floor(+x.color), mine: !!x.mine }; }) };
          if (typeof m.code === 'string') n.code = BGOnline.cleanCode(m.code);
          if (G.screen === 'online') netShowRoom();
        }
        break;
      case 'nope':
        n.nope = m.why === 'full' ? 'Phòng đã đủ người.' : (m.why === 'busy' ? 'Phòng đang đá – chờ trận xong rồi vào lại nhé.' : 'Game của bạn khác phiên bản với chủ phòng – hãy cập nhật game.');
        n.room.close();
        break;
      case 'bye': n.room.close(); break;
      case 'start': netGuestStart(m); break;
      case 'st': if (netGuest()) netGuestStatus(m); break;
      case 'mf':
        if (netGuest() && m.r === n.sess.r && n.mirW && typeof m.d === 'string') {
          try { BGNet.decode(n.mirW, BGNet.fromText(m.d)); n.mirOk = true; } catch (e) { /* a broken message */ }
        }
        break;
      case 'over': if (netGuest()) netGuestOver(m); break;
      case 'lobby': netLobbyScreen(); break;
      case 'po':
        if (m.r === -1 || !n.sess) {
          var t0 = n.pings && n.pings[m.i];
          if (t0) { delete n.pings[m.i]; n.room.send({ t: 'ping', ms: Math.round(now - t0) }, false); }
          break;
        }
        n.sess.onMessage(m, now);
        break;
      default:
        if (!n.sess) break;
        try { n.sess.onMessage(m, now); } catch (e) { break; } // (a broken message)
        if (m.t === 'round' && n.sess.r === m.r && n.sess.base) netGuestRound(m);
    }
  }
  function netMakeWorld(info) {
    var map = info && info.def && typeof info.def === 'object' ? E.normMap(info.def) : (info && E.MAP_BY_ID[info.map] && !E.MAP_BY_ID[info.map].custom ? info.map : 'soccer');
    var w = E.createWorld(map, info && info.settings ? info.settings : null, 1, info && info.mods && typeof info.mods === 'object' ? info.mods : {});
    w.events = null;
    return w;
  }
  function netGuestStart(m) {
    var n = G.net, ns = m.ns === 2 ? 2 : 4, you = Math.floor(+m.you);
    n.match = true; n.slot = you >= 0 && you < ns ? you : -1; n.mirOk = false; n.dispOk = false; n.noteId = -1; n.mirW = null; n.dispW = null;
    n.sess = new BGNet.GuestSession(ns, n.slot, function (msg, rel) { n.room.send(msg, rel); }, netMakeWorld);
    n.viewW = E.emptyWorld();
    G.mode = ['2p', 'ffa', 'team4'].indexOf(m.mode) >= 0 ? m.mode : '2p';
    G.cfg = { mode: G.mode, fmt: /^[pt]\d+$/.test(m.fmt) ? m.fmt : 'p5', level: okLevel(m.level) ? m.level : 'normal', maps: [], online: true };
    G.demo = false; G.round = 0; G.earned = 0; G.golden = false; G.matchT = 0; G.roundT = 0;
    G.score = Array.isArray(m.score) ? m.score.slice(0, 4).map(Number) : (is4(G.mode) ? [0, 0, 0, 0] : [0, 0]);
    G.target = +m.target || 0; G.clock = +m.clock || 0;
    G.netNames = (Array.isArray(m.names) ? m.names : []).slice(0, 4).map(cleanName);
    G.netColors = [0, 1, 2, 3].map(function (k) { var c = Array.isArray(m.colors) ? m.colors[k] : null; return c && /^#[0-9a-f]{6}$/i.test(c.main) && /^#[0-9a-f]{6}$/i.test(c.dark) ? { main: c.main, dark: c.dark } : Meta.COLORS[k]; });
    resetBots();
    (Array.isArray(m.bots) ? m.bots : []).slice(0, 4).forEach(function (b, i) { if (b) { G.bots[i] = { reset: function () {} }; G.botLv[i] = okLevel((m.botLv || [])[i]) ? m.botLv[i] : 'normal'; } });
    G.looks = netCleanLooks(m.looks);
    G.hlm = null; G.hlw = null; G.ps = null; G.rec = null; G.cf = null; G.lastHL = null; G.replay = null;
    G.state = 'intro'; G.view = null; G.trails = [[], []]; G.flash = null; G.noPoint = ''; G.scorer = -1; G.credit = -1; G.note = ''; G.noteT = 0;
    G.wxv = { fog: 0, bolt: null, warn: null, zap: 0, bombGone: false };
    clearInput(); Snd.quiet = false;
    show(null);
    G.fade = 1; G.fadeDir = -1;
  }
  function netCleanLooks(L) {
    var out = [], ok = function (cat, id, d) { return typeof id === 'string' && Meta.find(cat, id) ? id : d; };
    var hex = function (c, d) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : d; };
    for (var i = 0; i < 4; i++) {
      var x = L && Array.isArray(L.p) && L.p[i] ? L.p[i] : {}, tc = DEF_TEAM[slotTeam(i)];
      var col = { main: hex(x.col && x.col.main, tc.main), dark: hex(x.col && x.col.dark, tc.dark) };
      out.push({ hat: ok('hat', x.hat, 'none'), hair: ok('hair', x.hair, 'default'), shirt: ok('shirt', x.shirt, 'plain'), col: col,
        mark: { main: hex(x.mark && x.mark.main, col.main), dark: hex(x.mark && x.mark.dark, col.dark) }, label: cleanName(x.label),
        shorts: typeof x.shorts === 'string' ? hex(x.shorts, null) : null, name: typeof x.name === 'string' ? x.name.replace(/[<>]/g, '').slice(0, 16) : undefined });
    }
    // (a host of an older version sends no side colours: red / blue)
    var side = [0, 1].map(function (t) { var y = L && Array.isArray(L.side) && L.side[t] || {}, d = DEF_TEAM[t]; return { main: hex(y.main, d.main), dark: hex(y.dark, d.dark) }; });
    var res = { four: is4(G.mode), ffa: G.mode === 'ffa', p: out, ball: L && typeof L.ball === 'string' && Meta.find('ball', L.ball) ? L.ball : 'classic', side: side };
    if (L && Array.isArray(L.teamNames)) res.teamNames = L.teamNames.slice(0, 2).map(function (x, t) { return String(x == null ? '' : x).replace(/[<>]/g, '').slice(0, 16).trim().toUpperCase() || DEF_TEAM[t].name; });
    return res;
  }
  function netGuestRound(m) {
    var n = G.net, info = m.info || {};
    if (info.looks) G.looks = netCleanLooks(info.looks);
    n.mirW = netMakeWorld(info); n.dispW = netMakeWorld(info); n.mirOk = false; n.dispOk = false;
    try { BGNet.decode(n.mirW, BGNet.fromText(m.d)); n.mirOk = true; } catch (e) { /* a broken message */ }
    if (n.mirOk) {
      E.copyWorld(n.dispW, n.mirW); n.dispOk = true;
      for (var i = 0; i < 4; i++) if (n.dispW.players[i].active) E.shapes(n.dispW.players[i]);
    }
    G.world = n.dispOk ? n.dispW : n.sess.base; G.view = null; G.round = m.r;
    G.modName = cleanText(info.modName); G.trails = [[], []]; G.roundT = 0;
    G.wxv = { fog: 0, bolt: null, warn: null, zap: 0, bombGone: false };
    var mm = n.mirW.arena.map;
    Snd.setStyle(musicFor(mm.id, mm)); Snd.setCrowd(!!mm.crowd);
    G.fade = 1; G.fadeDir = -1;
  }
  function netGuestStatus(m) {
    var n = G.net, prev = G.state, s = m.s;
    if (NET_STATES.indexOf(s) < 0) return;
    G.state = s;
    if (Array.isArray(m.sc)) G.score = m.sc.slice(0, 4).map(Number);
    G.clock = +m.cl || 0; G.golden = !!m.gd; G.modName = cleanText(m.mn);
    G.scorer = m.scr === 0 || m.scr === 1 ? m.scr : -1; G.credit = Math.floor(+m.cr); G.goalBall = m.gb === 1 ? 1 : 0;
    G.word = cleanText(m.w); G.sub = cleanText(m.sb); G.noPoint = m.np ? 'x' : '';
    if (m.ni !== n.noteId) { n.noteId = m.ni; G.note = cleanText(m.nt); G.noteT = Math.min(5, +m.nT || 0); }
    var wx = m.wx || {}, bolt = Array.isArray(wx.b) ? { x: +wx.b[0], y: +wx.b[1], age: +wx.b[2] } : null;
    if (bolt && (!G.wxv.bolt || bolt.age < G.wxv.bolt.age)) { Snd.thunder(); G.screenFlash = 0.7; G.shake = Math.max(G.shake, 0.6); sparks(bolt.x, bolt.y, 16, '#fff6a0'); }
    G.wxv = { fog: +wx.f || 0, bolt: bolt, warn: Array.isArray(wx.w) ? { x: +wx.w[0], t: +wx.w[1] } : null, zap: +wx.z || 0, zapBall: wx.zb === 1 ? 1 : 0, bombGone: !!wx.bg };
    if (Array.isArray(m.bt)) m.bt.slice(0, 4).forEach(function (b, i) { if (b && !G.bots[i]) { G.bots[i] = { reset: function () {} }; G.botLv[i] = okLevel((m.bl || [])[i]) ? m.bl[i] : 'normal'; } });
    if (prev === s) return;
    if (s === 'play' && prev === 'intro') Snd.whistle();
    if (s === 'scored' && prev === 'play') {
      Snd.whistle();
      if (G.scorer >= 0) {
        Snd.cheer(); G.shake = 1; G.excite = 1;
        var b = G.world && (G.world.balls[G.goalBall] || G.world.ball);
        if (b) { confetti(b.x, b.y, G.scorer, G.mode === 'ffa' && G.credit >= 0 ? pCol(G.credit) : null); skinFxStart(G.world, b, G.scorer, G.credit); }
      }
    }
    if (s === 'paused') toast('⏸ Chủ phòng đang tạm dừng');
  }
  // a guest's frame in a match: his button, then the prediction while a round is played, otherwise the host's picture
  function netGuestUpdate(dt) {
    var n = G.net, s = n.sess, now = performance.now();
    var press = G.netPress = n.slot >= 0 && G.state === 'play' && G.world ? humanPress(n.slot, G.world) : false;
    s.frame(dt, now, press);
    if (G.state === 'paused' || G.state === 'over') return; // (the picture stands still)
    if (s.playing && G.state === 'intro') G.state = 'play';
    if (G.state === 'play' && s.playing && s.base && n.viewW) {
      G.view = s.view(dt, n.viewW); G.world = G.view;
      var ev = s.pred.takeEvents();
      for (var i = 0; i < ev.length; i++) eventFx(ev[i]);
      if (n.dispW) { E.copyWorld(n.dispW, G.view); n.dispOk = true; } // (after a point the picture moves on from here)
      G.roundT += dt; G.matchT += dt;
      redropTick();
    } else if (n.mirOk && n.dispW) {
      netFollow(dt);
      G.world = n.dispW; G.view = null;
    }
    if (G.world) pushTrails(G.world);
  }
  // between rounds: the picture follows the host's (about 30 a second) smoothly
  function netFollow(dt) {
    var n = G.net, a = n.dispW, b = n.mirW, k = Math.min(1, dt * 16), i;
    if (!n.dispOk) { E.copyWorld(a, b); n.dispOk = true; for (i = 0; i < 4; i++) if (a.players[i].active) E.shapes(a.players[i]); return; }
    var old = [], nb = a.balls.length;
    a.players.forEach(function (p) { old.push(p.x, p.y, p.a, p.leg); });
    a.balls.forEach(function (q) { old.push(q.x, q.y); });
    E.copyWorld(a, b);
    for (i = 0; i < 4; i++) {
      var p = a.players[i], o = i * 4, dx = p.x - old[o], dy = p.y - old[o + 1];
      if (dx * dx + dy * dy < 250 * 250) {
        var da = p.a - old[o + 2];
        while (da > Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        p.x = old[o] + dx * k; p.y = old[o + 1] + dy * k; p.a = old[o + 2] + da * k; p.leg = old[o + 3] + (p.leg - old[o + 3]) * k;
      }
      if (p.active) E.shapes(p);
    }
    if (a.balls.length === nb) for (i = 0; i < nb; i++) {
      var q = a.balls[i], j = 16 + i * 2, bx = q.x - old[j], by = q.y - old[j + 1];
      if (bx * bx + by * by < 250 * 250) { q.x = old[j] + bx * k; q.y = old[j + 1] + by * k; }
    }
  }
  function netGuestOver(m) {
    G.state = 'over'; G.view = null;
    Snd.setCrowd(false); Snd.whistle();
    if (Array.isArray(m.sc)) G.score = m.sc.slice(0, 4).map(Number);
    $('resultText').textContent = cleanText(m.txt);
    $('resultText').style.color = typeof m.col === 'string' && /^#[0-9a-f]{6}$/i.test(m.col) ? m.col : '';
    $('resultScore').innerHTML = scoreHtml(); $('resultDerby').textContent = '';
    var st = Meta.stats(); st.played++; st.byMode.online = (st.byMode.online || 0) + 1; Meta.save();
    Meta.addCoins(5); Snd.coin();
    $('resultReward').textContent = '+5 🪙';
    var box = $('resultStats'); box.innerHTML = '';
    if (m.ms && Array.isArray(m.ms.list) && m.ms.list.length) {
      var list = m.ms.list.slice(0, 4).map(function (x) { x = x || {}; return { n: cleanName(x.n) || '?', g: x.g | 0, s: x.s | 0, sh: x.sh | 0, t: x.t | 0, o: x.o | 0, r: +x.r || 0 }; });
      var mvp = Math.floor(+m.ms.mvp);
      box.appendChild(statsTable({ list: list, mvp: mvp >= 0 && mvp < list.length ? mvp : 0 }, G.mode));
    }
    setOverButtons([['⏳ Chờ chủ phòng chơi lại…', 'noop']], [['🚪 Rời phòng', 'netLeave']]);
    show('over');
  }

  // ---------- tutorial ----------
  var TUT = [
    { text: '① Chạm màn hình (hoặc bấm phím) để NHẢY', small: 'Cầu thủ nhảy theo hướng đang nghiêng' },
    { text: '② Bóng ở trước chân — chạm để SÚT!', small: 'Chân vung trước rồi mới bật nhảy' },
    { text: '③ GIỮ nút khi đang bay để XOAY NGƯỜI', small: 'Xoay thật mạnh — sút xe đạp chổng ngược!' }
  ];
  function startTutorial() {
    Snd.init();
    G.cfg = { mode: 'tutorial', level: 'easy', fmt: 'p99', maps: ['soccer'], mods: false, items: false, beginner: false, slots: ['h', 'h', 'h', 'h'] };
    G.mode = 'tutorial'; G.me = 0; G.demo = false; G.round = 0; G.score = [0, 0]; G.target = 0; G.clock = 0; G.earned = 0;
    G.hlm = null; G.matchT = 0; G.ps = null;
    resetBots();
    G.looks = matchLooks();
    G.queue = ['soccer']; G.qi = 0;
    clearInput(); Snd.quiet = false;
    startRound(-1);
    var w = G.world;
    for (var i = 0; i < 4; i++) w.players[i].active = i === 1;
    E.resetRound(w, 0);
    w.ball.x = w.ball.prevX = 1300; w.ball.y = w.ball.prevY = GROUND - 30;
    G.state = 'play'; G.tut = { step: 0, t: 0, ok: 0 };
    setCoach();
    G.fade = 1; G.fadeDir = -1;
    show(null);
    if (!Meta.D.trTour) setTimeout(function () { if (G.mode === 'training' && G.state === 'play' && !trTour) startTrainTour(); }, 350);
  }
  function setCoach() {
    var s = TUT[G.tut.step];
    $('coach').innerHTML = s ? s.text + '<small>' + s.small + '</small>' : '🎉 HOÀN THÀNH!';
  }
  function tutorialTick(dt, w) {
    var t = G.tut, p = w.players[1];
    t.t += dt;
    w.ball.outT = 0; w.ball.stillT = 0; // no automatic re-drop while learning
    if (t.ok > 0) { t.ok -= dt; if (t.ok <= 0) advanceTutorial(w); return; }
    if (t.step === 0 && w.events.some(function (e) { return e.t === 'jump' && e.id === 1; })) passStep();
    else if (t.step === 1) {
      var b = w.ball;
      if (t.place && p.cT < 0.05 && p.gT < 0.05) { t.place = false; placeTutorialBall(w); }
      else if (!t.place && Math.abs(b.x - p.x) > 400 && b.y > GROUND - 60 && Math.abs(b.vx) < 30) t.place = true;
      if (w.events.some(function (e) { return e.t === 'kick' && e.id === 1 && e.v > 300; })) passStep();
    } else if (t.step === 2 && p.cT > 0.1 && Math.abs(p.a) > 2.2) passStep();
  }
  function passStep() { G.tut.ok = 0.9; Snd.star(G.tut.step); G.note = '✔ Tốt lắm!'; G.noteT = 0.9; }
  function placeTutorialBall(w) {
    var p = w.players[1], b = w.ball;
    b.x = b.prevX = Math.max(260, Math.min(W - 260, p.x + p.f * 95)); b.y = b.prevY = GROUND - w.arena.P.ballR; b.vx = b.vy = 0; b.spin = 0;
    G.trails = [[], []];
  }
  function advanceTutorial(w) {
    G.tut.step++;
    if (G.tut.step === 1) G.tut.place = true;
    if (G.tut.step >= TUT.length) {
      var first = !Meta.D.tutorialDone;
      Meta.D.tutorialDone = true; Meta.save();
      if (first) Meta.addCoins(30);
      G.state = 'over'; $('coach').classList.add('hidden');
      $('resultText').textContent = '🎓 ĐÃ HỌC XONG!'; $('resultText').style.color = '#3f9a3b';
      $('resultScore').textContent = 'Giờ thử đấu với bot hoặc rủ bạn bè nhé!'; $('resultDerby').textContent = '';
      $('resultReward').textContent = first ? '+30 🪙' : '';
      $('resultStats').innerHTML = '';
      setOverButtons([['☰ VỀ MENU', 'toMenu']], [['↻ Học lại', 'restart']]);
      show('over');
      return;
    }
    setCoach();
  }

  // ---------- Sân tập (Training Ground) ----------
  var TRAIN_DRILLS = [
    { id: 'goalline', icon: '🧤', title: 'Cứu thua trên vạch vôi', map: 'soccer',
      desc: 'Cản phá bóng bắn về khung thành rồi phản công ghi bàn vào lưới đối phương! Tuỳ chỉnh bóng, người bên kia và độ nghiêng đầu ván.',
      tip: 'Cản phá bóng rồi đưa bóng vào lưới đối phương!',
      btns: [{ id: 'goalline', label: '▶ Tập ngay' }] }
  ];
  var DEF_TRAIN_CFG = {
    randPos: true, randSpd: true, randAng: true,
    ballXMin: 850, ballXMax: 1300, ballYMin: 140, ballYMax: 460,
    ballSpdMin: 850, ballSpdMax: 1250, ballAngMin: 5, ballAngMax: 30,
    ballX: 1100, ballY: 380, ballSpd: 950, ballAng: 15,
    leanDir: 1, leanDeg: 15, crouchOn: false, crouchT: 3.0,
    oppCnt: 0, oppBot: false, oppX: 1325, oppX2: 1050, oppSc: 1.0,
    cfgHidden: false, graphHidden: false
  };
  var trainBest = load('trainingBest', {});
  function saveTrainBest() { store('trainingBest', trainBest); }
  function clampVal(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function normRange(a, b, lo, hi) {
    a = clampVal(a, lo, hi); b = clampVal(b, lo, hi);
    return a <= b ? [a, b] : [b, a];
  }
  function loadTrainCfg() {
    var c = Object.assign({}, DEF_TRAIN_CFG, load('trainingCfg', {}));
    c.randPos = !!c.randPos; c.randSpd = !!c.randSpd; c.randAng = !!c.randAng;
    var rx = normRange(+c.ballXMin || 850, +c.ballXMax || 1300, 400, 1450);
    c.ballXMin = rx[0]; c.ballXMax = rx[1];
    var ry = normRange(+c.ballYMin || 140, +c.ballYMax || 460, 60, 650);
    c.ballYMin = ry[0]; c.ballYMax = ry[1];
    var rs = normRange(+c.ballSpdMin || 850, +c.ballSpdMax || 1250, 300, 1500);
    c.ballSpdMin = rs[0]; c.ballSpdMax = rs[1];
    var ra = normRange(c.ballAngMin === undefined ? 5 : +c.ballAngMin, c.ballAngMax === undefined ? 30 : +c.ballAngMax, -45, 60);
    c.ballAngMin = ra[0]; c.ballAngMax = ra[1];
    c.ballX = clampVal(+c.ballX || 1100, 400, 1450);
    c.ballY = clampVal(+c.ballY || 380, 60, 650);
    c.ballSpd = clampVal(+c.ballSpd || 950, 300, 1500);
    c.ballAng = clampVal(c.ballAng === undefined ? 15 : +c.ballAng, -45, 60);
    c.leanDir = c.leanDir === -1 ? -1 : 1;
    c.leanDeg = clampVal(c.leanDeg === undefined ? 15 : +c.leanDeg, 0, 45);
    c.crouchOn = !!c.crouchOn;
    c.crouchT = Math.round(clampVal(c.crouchT === undefined ? 3.0 : +c.crouchT, 0, 15) * 2) / 2;
    c.oppCnt = c.oppCnt === 1 || c.oppCnt === 2 ? c.oppCnt : 0;
    c.oppBot = !!c.oppBot;
    c.oppX = clampVal(+c.oppX || 1325, 750, 1450);
    c.oppX2 = clampVal(+c.oppX2 || 1050, 750, 1450);
    c.oppSc = Math.round(clampVal(+c.oppSc || 1.0, 0.6, 1.6) * 10) / 10;
    c.cfgHidden = !!c.cfgHidden; c.graphHidden = !!c.graphHidden;
    return c;
  }
  function saveTrainCfg() {
    var tr = G.train; if (!tr) return;
    var out = {};
    for (var k in DEF_TRAIN_CFG) out[k] = tr[k];
    store('trainingCfg', out);
  }
  function buildTraining() {
    var box = $('trainList'); box.innerHTML = '';
    TRAIN_DRILLS.forEach(function (d) {
      var card = document.createElement('div'); card.className = 'trainCard';
      var bestTxt = '🏆 Kỷ lục: ' + (trainBest[d.id] || 0);
      card.innerHTML = '<div class="trainHead"><span>' + d.icon + ' ' + d.title + '</span><span class="trainBest">' + bestTxt + '</span></div>' +
        '<div class="trainDesc">' + d.desc + '</div><div class="trainBtns"></div>';
      var btns = card.querySelector('.trainBtns');
      d.btns.forEach(function (b) {
        var btn = document.createElement('button');
        btn.className = 'btn green';
        btn.textContent = b.label;
        btn.addEventListener('click', function () { Snd.init(); Snd.click(); startTraining(); });
        btns.appendChild(btn);
      });
      box.appendChild(card);
    });
  }
  function syncTrainBot() {
    var tr = G.train;
    if (!tr || G.mode !== 'training' || tr.oppCnt <= 0 || !tr.oppBot) { G.bot = null; return; }
    if (!G.bot) G.bot = newBot(1, 'normal', -1);
  }
  function startTraining() {
    Snd.init();
    musicPreviewEnd();
    var mapId = 'soccer';
    var cfg = loadTrainCfg();
    G.cfg = { mode: 'training', level: 'normal', fmt: 'p99', maps: [mapId], mods: false, items: false, beginner: false, slots: ['h', 'h', 'h', 'h'] };
    G.mode = 'training'; G.me = 0; G.demo = false; G.round = 0; G.score = [0, 0]; G.target = 0; G.clock = 0; G.earned = 0;
    G.hlm = null; G.hlw = null; G.rec = null; G.cf = null; G.matchT = 0; G.ps = null; G.ts = null; G.derbyNames = null;
    G.train = Object.assign({}, cfg, {
      drill: 'goalline', streak: 0, score: 0, attempts: 0,
      phase: 'active', repT: 0, waitT: 0, touched: false, saved: false, touchT: 0
    });
    resetBots();
    G.looks = matchLooks();
    G.queue = [mapId]; G.qi = 0;
    clearInput(); Snd.quiet = false;
    startRound(-1);
    G.state = 'play'; G.timer = 0;
    syncTrainBot();
    setupTrainRep(G.world);
    updateTrainHud();
    G.fade = 1; G.fadeDir = -1;
    show(null);
    if (!Meta.D.trTour) setTimeout(function () { if (G.mode === 'training' && G.state === 'play' && !trTour) startTrainTour(); }, 350);
  }
  function resetPlayerTrain(p, x, f, sc) {
    var s = sc || 1;
    p.baseSc = s; E.setScale(p, s);
    p.active = true; p.x = x; p.y = GROUND - COM_H * p.sc; p.vx = 0; p.vy = 0; p.a = 0; p.w = 0; p.f = f;
    p.leg = p.arm ? E.ARM_REST : E.LEG_REST; p.legW = 0; p.prev = p.press = false;
    p.gT = p.cT = 0; p.jumpCd = 0; p.jumpT = 0; p.jumpKeep = 0; p.popT = 0; p.downT = 0; p.riseT = 0; p.upHop = false; p.air = false; p.slide = 0;
    p.idleT = 0; p.crouch = 0; p.holdT = 0; p.leanOnce = null; p.tireT = null;
    E.shapes(p);
  }
  function hidePlayerTrain(p, i) {
    p.active = false; p.leanOnce = null; p.x = -2000 - i * 300; p.y = GROUND - COM_H;
  }
  function applyTrainOpponents(w) {
    var tr = G.train; if (!tr || !w) return;
    var p2 = w.players[2], p3 = w.players[3];
    if (tr.oppCnt >= 1) {
      if (!p2.active) { resetPlayerTrain(p2, tr.oppX, -1, tr.oppSc); p2.phase = Math.PI - w.time * 2.1; }
      else {
        var oldS2 = p2.sc; p2.baseSc = tr.oppSc; E.setScale(p2, tr.oppSc);
        p2.y -= COM_H * (p2.sc - oldS2);
        if (tr.repT < 0.25 || p2.vx === 0) p2.x = tr.oppX;
        E.shapes(p2);
      }
    } else hidePlayerTrain(p2, 2);
    if (tr.oppCnt >= 2) {
      if (!p3.active) { resetPlayerTrain(p3, tr.oppX2, -1, tr.oppSc); p3.phase = -w.time * 2.1; }
      else {
        var oldS3 = p3.sc; p3.baseSc = tr.oppSc; E.setScale(p3, tr.oppSc);
        p3.y -= COM_H * (p3.sc - oldS3);
        if (tr.repT < 0.25 || p3.vx === 0) p3.x = tr.oppX2;
        E.shapes(p3);
      }
    } else hidePlayerTrain(p3, 3);
    p2.tireT = p3.tireT = tr.crouchOn ? tr.crouchT : -1;
    syncTrainBot();
  }
  function setupTrainRep(w) {
    var tr = G.train; if (!tr || !w) return;
    tr.phase = 'active'; tr.repT = 0; tr.waitT = 0; tr.touched = false; tr.saved = false; tr.touchT = 0;
    G.hold[0] = 0; latch[0] = false;
    var p = w.players[0], b = w.ball, A = w.arena;
    resetPlayerTrain(p, 225, 1, 1);
    p.phase = (tr.leanDir < 0 ? Math.PI : 0) - w.time * 2.1;
    p.leanOnce = { t0: w.time, dir: tr.leanDir, amp: (tr.leanDeg / 1.42) * Math.PI / 180 };
    hidePlayerTrain(w.players[1], 1);
    if (tr.oppCnt >= 1) { resetPlayerTrain(w.players[2], tr.oppX, -1, tr.oppSc); w.players[2].phase = Math.PI - w.time * 2.1; w.players[2].tireT = tr.crouchOn ? tr.crouchT : -1; }
    else hidePlayerTrain(w.players[2], 2);
    if (tr.oppCnt >= 2) { resetPlayerTrain(w.players[3], tr.oppX2, -1, tr.oppSc); w.players[3].phase = -w.time * 2.1; w.players[3].tireT = tr.crouchOn ? tr.crouchT : -1; }
    else hidePlayerTrain(w.players[3], 3);
    syncTrainBot();
    if (G.bot) G.bot.reset();
    G.trails = [[], []];
    b.outT = 0; b.stillT = 0; b.over = -1; b.lastBy[0] = b.lastBy[1] = -1; b.touchT[0] = b.touchT[1] = -1;
    b.lastTeam = -1; b.lastPid = -1; b.lastKind = ''; b.lastAir = false; b.objT = -1; b.touchGround = false;

    var bx = tr.randPos ? (tr.ballXMin + E.rand(w) * (tr.ballXMax - tr.ballXMin)) : tr.ballX;
    var byH = tr.randPos ? (tr.ballYMin + E.rand(w) * (tr.ballYMax - tr.ballYMin)) : tr.ballY;
    var by = Math.max(80, Math.min(GROUND - A.P.ballR, GROUND - byH));
    b.x = b.prevX = bx; b.y = b.prevY = by;
    launchTrainBall(w);
  }
  function launchTrainBall(w) {
    var tr = G.train; if (!tr || !w) return;
    var b = w.ball;
    var spd = tr.randSpd ? (tr.ballSpdMin + E.rand(w) * (tr.ballSpdMax - tr.ballSpdMin)) : tr.ballSpd;
    var ang = tr.randAng ? (tr.ballAngMin + E.rand(w) * (tr.ballAngMax - tr.ballAngMin)) : tr.ballAng;
    var rad = ang * Math.PI / 180;
    b.vx = -spd * Math.cos(rad);
    b.vy = -spd * Math.sin(rad);
    b.spin = (tr.randPos || tr.randSpd || tr.randAng) ? (E.rand(w) - 0.5) * 24 : 0;
  }
  function trainPick(cx, cy) {
    var w = G.world, tr = G.train; if (!w || !tr) return '';
    var wx = (cx - view.ox) / view.s, wy = (cy - view.oy) / view.s, b = w.ball, R = w.arena.P.ballR;
    if (Math.hypot(wx - b.x, wy - b.y) <= Math.max(52, R + 28)) return 'ball';
    if (tr.oppCnt >= 1) {
      var p2 = w.players[2];
      if (p2.active && Math.abs(wx - p2.x) <= 55 * p2.sc && wy >= p2.y - 95 * p2.sc && wy <= GROUND + 25) return 'opp1';
    }
    if (tr.oppCnt >= 2) {
      var p3 = w.players[3];
      if (p3.active && Math.abs(wx - p3.x) <= 55 * p3.sc && wy >= p3.y - 95 * p3.sc && wy <= GROUND + 25) return 'opp2';
    }
    return '';
  }
  function trainDragMove(cx, cy) {
    var tr = G.train, w = G.world; if (!tr || !w || !trainDrag) return;
    var wx = (cx - view.ox) / view.s, wy = (cy - view.oy) / view.s;
    if (trainDrag.kind === 'ball') {
      tr.randPos = false;
      tr.ballX = clampVal(Math.round(wx / 20) * 20, 400, 1450);
      tr.ballY = clampVal(Math.round((GROUND - wy) / 20) * 20, 60, 650);
      var b = w.ball;
      b.x = b.prevX = tr.ballX; b.y = b.prevY = Math.max(80, Math.min(GROUND - w.arena.P.ballR, GROUND - tr.ballY));
      b.vx = 0; b.vy = 0; b.spin = 0;
      G.trails = [[], []];
    } else if (trainDrag.kind === 'opp1') {
      tr.oppX = clampVal(Math.round(wx / 25) * 25, 750, 1450);
      applyTrainOpponents(w);
    } else if (trainDrag.kind === 'opp2') {
      tr.oppX2 = clampVal(Math.round(wx / 25) * 25, 750, 1450);
      applyTrainOpponents(w);
    }
    saveTrainCfg(); updateTrainHud();
  }
  function trainResult(ok, msg) {
    var tr = G.train; if (!tr || tr.phase === 'done') return;
    tr.phase = 'done'; tr.waitT = 1.05; tr.attempts++;
    if (ok === true) {
      tr.streak++; tr.score++;
      if (tr.streak > (trainBest.goalline || 0)) { trainBest.goalline = tr.streak; saveTrainBest(); }
      Snd.star(Math.min(2, tr.streak - 1));
    } else if (ok === false) {
      tr.streak = 0;
      Snd.click();
    }
    G.note = msg; G.noteT = 1.05;
    updateTrainHud();
  }
  function trainingTick(dt, w, sc) {
    var tr = G.train; if (!tr || !w) return;
    var b = w.ball;
    if (tr.phase === 'done') {
      tr.waitT -= dt;
      if (tr.waitT <= 0) { setupTrainRep(w); updateTrainHud(); }
      return;
    }
    tr.repT += dt;
    if (b.touchT[0] >= 0 && !tr.touched) { tr.touched = true; tr.touchT = tr.repT; }
    if (tr.touched && !tr.saved && sc !== 1 && (b.x > 210 || (b.vx > 80 && b.x > 165))) {
      tr.saved = true;
      G.note = '🧤 Đã bảo vệ! Ghi lưới bên kia!'; G.noteT = 1.4;
      updateTrainHud();
    }
    if (sc === 1) trainResult(false, '✖ Lọt lưới!');
    else if (sc === 0) {
      if (tr.touched) trainResult(true, '🧤 CỨU THUA & GHI BÀN! +1');
      else trainResult(null, '↻ Chưa cản phá bóng — thử pha mới!');
    } else if (b.outT > 2.5) {
      trainResult(null, '↻ Bóng kẹt nóc khung — thử pha mới!');
    } else if (!tr.touched && tr.repT > 4.5 && b.x > 400 && Math.hypot(b.vx, b.vy) < 40) {
      trainResult(null, '↻ Bóng ra ngoài — thử pha mới!');
    }
  }
  function updateTrainHud() {
    var tr = G.train; if (!tr) return;
    var best = trainBest.goalline || 0;
    $('trainStat').textContent = '🔥 Chuỗi: ' + tr.streak + ' · Điểm: ' + tr.score;
    $('trainBestPill').textContent = '🏆 Kỷ lục: ' + best;
    $('trainBestPill').classList.remove('hidden');
    $('trainTip').textContent = tr.saved
      ? '🔥 Đã cản phá! Hãy đưa bóng vào lưới bên phải!'
      : 'Cản phá bóng rồi đưa bóng vào lưới đối phương!';
    var tog = $('trainCfgTog');
    tog.textContent = tr.cfgHidden ? '⚙️ Hiện cài đặt' : '⚙️ Ẩn cài đặt';
    tog.classList.toggle('on', !tr.cfgHidden);
    var gtog = $('trainGraphTog');
    gtog.textContent = tr.graphHidden ? '📐 Hiện graph' : '📐 Ẩn graph';
    gtog.classList.toggle('on', !tr.graphHidden);
    $('trainSaveBar').classList.toggle('hidden', tr.cfgHidden);
    $('tsRandPos').classList.toggle('on', tr.randPos);
    $('tsRandSpd').classList.toggle('on', tr.randSpd);
    $('tsRandAng').classList.toggle('on', tr.randAng);
    $('tsBallXRangeRow').classList.toggle('hidden', !tr.randPos);
    $('tsBallYRangeRow').classList.toggle('hidden', !tr.randPos);
    $('tsBallXRow').classList.toggle('hidden', tr.randPos);
    $('tsBallYRow').classList.toggle('hidden', tr.randPos);
    $('tsSpdRangeRow').classList.toggle('hidden', !tr.randSpd);
    $('tsSpdRow').classList.toggle('hidden', tr.randSpd);
    $('tsAngRangeRow').classList.toggle('hidden', !tr.randAng);
    $('tsAngRow').classList.toggle('hidden', tr.randAng);
    $('tsBallXMin').value = tr.ballXMin; $('tsBallXMax').value = tr.ballXMax;
    $('tsBallXRv').textContent = tr.ballXMin + '–' + tr.ballXMax;
    $('tsBallYMin').value = tr.ballYMin; $('tsBallYMax').value = tr.ballYMax;
    $('tsBallYRv').textContent = tr.ballYMin + '–' + tr.ballYMax;
    $('tsSpdMin').value = tr.ballSpdMin; $('tsSpdMax').value = tr.ballSpdMax;
    $('tsSpdRv').textContent = tr.ballSpdMin + '–' + tr.ballSpdMax;
    $('tsAngMin').value = tr.ballAngMin; $('tsAngMax').value = tr.ballAngMax;
    $('tsAngRv').textContent = tr.ballAngMin + '–' + tr.ballAngMax + '°';
    $('tsBallX').value = tr.ballX; $('tsBallXv').textContent = tr.ballX;
    $('tsBallY').value = tr.ballY; $('tsBallYv').textContent = tr.ballY;
    $('tsSpd').value = tr.ballSpd; $('tsSpdv').textContent = tr.ballSpd;
    $('tsAng').value = tr.ballAng; $('tsAngv').textContent = tr.ballAng + '°';
    Array.prototype.forEach.call($('tsLeanDir').children, function (b) { b.classList.toggle('on', +b.dataset.ld === tr.leanDir); });
    $('tsLeanDeg').value = tr.leanDeg; $('tsLeanDegv').textContent = tr.leanDeg + '°';
    var cb = $('tsCrouchOn');
    cb.classList.toggle('on', tr.crouchOn);
    cb.textContent = tr.crouchOn ? '🪑 Có ngồi' : '🪑 Không ngồi';
    cb.classList.toggle('hidden', tr.oppCnt === 0);
    $('tsCrouchTRow').classList.toggle('hidden', tr.oppCnt === 0 || !tr.crouchOn);
    $('tsCrouchT').value = tr.crouchT; $('tsCrouchTv').textContent = tr.crouchT.toFixed(1) + 's';
    Array.prototype.forEach.call($('tsOppCnt').children, function (b) { b.classList.toggle('on', +b.dataset.oc === tr.oppCnt); });
    var botBtn = $('tsOppBot');
    botBtn.classList.toggle('on', tr.oppBot);
    botBtn.textContent = tr.oppBot ? '🤖 Bot đá' : '🧍 Đứng yên';
    botBtn.classList.toggle('hidden', tr.oppCnt === 0);
    $('tsOppXRow').classList.toggle('hidden', tr.oppCnt === 0);
    $('tsOppXLbl').textContent = tr.oppCnt === 2 ? 'Vị trí 1' : 'Vị trí';
    $('tsOppX2Row').classList.toggle('hidden', tr.oppCnt < 2);
    $('tsOppScRow').classList.toggle('hidden', tr.oppCnt === 0);
    $('tsOppX').value = tr.oppX; $('tsOppXv').textContent = tr.oppX;
    $('tsOppX2').value = tr.oppX2; $('tsOppX2v').textContent = tr.oppX2;
    $('tsOppSc').value = tr.oppSc; $('tsOppScv').textContent = tr.oppSc.toFixed(1) + 'x';
  }
  $('trainHelp').addEventListener('click', function () {
    Snd.init(); Snd.click(); this.blur();
    if (G.mode === 'training') startTrainTour();
  });
  $('trainCfgTog').addEventListener('click', function () {
    Snd.init(); Snd.click(); this.blur();
    if (!G.train) return;
    G.train.cfgHidden = !G.train.cfgHidden;
    saveTrainCfg(); updateTrainHud();
  });
  $('trainGraphTog').addEventListener('click', function () {
    Snd.init(); Snd.click(); this.blur();
    if (!G.train) return;
    G.train.graphHidden = !G.train.graphHidden;
    saveTrainCfg(); updateTrainHud();
  });
  $('trainRetry').addEventListener('click', function () {
    Snd.init(); Snd.click(); this.blur();
    if (!G.train || !G.world) return;
    G.note = ''; G.noteT = 0;
    setupTrainRep(G.world); updateTrainHud();
  });
  [['tsRandPos', 'randPos'], ['tsRandSpd', 'randSpd'], ['tsRandAng', 'randAng']].forEach(function (pair) {
    $(pair[0]).addEventListener('click', function () {
      Snd.init(); Snd.click(); this.blur();
      if (!G.train) return;
      G.train[pair[1]] = !G.train[pair[1]];
      saveTrainCfg(); updateTrainHud();
    });
  });
  $('tsLeanDir').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ld]'); if (!b || !G.train) return;
    Snd.init(); Snd.click(); b.blur();
    G.train.leanDir = +b.dataset.ld;
    saveTrainCfg();
    if (G.world) setupTrainRep(G.world);
    updateTrainHud();
  });
  $('tsCrouchOn').addEventListener('click', function () {
    Snd.init(); Snd.click(); this.blur();
    if (!G.train) return;
    G.train.crouchOn = !G.train.crouchOn;
    if (G.world) G.world.players[2].tireT = G.world.players[3].tireT = G.train.crouchOn ? G.train.crouchT : -1;
    saveTrainCfg(); updateTrainHud();
  });
  $('tsOppCnt').addEventListener('click', function (e) {
    var b = e.target.closest('[data-oc]'); if (!b || !G.train) return;
    Snd.init(); Snd.click(); b.blur();
    G.train.oppCnt = +b.dataset.oc;
    saveTrainCfg();
    if (G.world) applyTrainOpponents(G.world);
    updateTrainHud();
  });
  $('tsOppBot').addEventListener('click', function () {
    Snd.init(); Snd.click(); this.blur();
    if (!G.train) return;
    G.train.oppBot = !G.train.oppBot;
    saveTrainCfg();
    syncTrainBot();
    updateTrainHud();
  });
  [
    ['tsBallXMin', 'ballXMin', 'ballXMax', true], ['tsBallXMax', 'ballXMin', 'ballXMax', false],
    ['tsBallYMin', 'ballYMin', 'ballYMax', true], ['tsBallYMax', 'ballYMin', 'ballYMax', false],
    ['tsSpdMin', 'ballSpdMin', 'ballSpdMax', true], ['tsSpdMax', 'ballSpdMin', 'ballSpdMax', false],
    ['tsAngMin', 'ballAngMin', 'ballAngMax', true], ['tsAngMax', 'ballAngMin', 'ballAngMax', false]
  ].forEach(function (rc) {
    var el = $(rc[0]);
    el.addEventListener('input', function () {
      if (!G.train) return;
      var v = +el.value;
      if (rc[3]) { G.train[rc[1]] = v; if (v > G.train[rc[2]]) G.train[rc[2]] = v; }
      else { G.train[rc[2]] = v; if (v < G.train[rc[1]]) G.train[rc[1]] = v; }
      saveTrainCfg(); updateTrainHud();
    });
    el.addEventListener('change', function () { el.blur(); });
  });
  [
    ['tsBallX', 'ballX', 'tsBallXv', '', 'randPos'],
    ['tsBallY', 'ballY', 'tsBallYv', '', 'randPos'],
    ['tsSpd', 'ballSpd', 'tsSpdv', '', 'randSpd'],
    ['tsAng', 'ballAng', 'tsAngv', '°', 'randAng'],
    ['tsLeanDeg', 'leanDeg', 'tsLeanDegv', '°', null],
    ['tsCrouchT', 'crouchT', 'tsCrouchTv', 's', null],
    ['tsOppX', 'oppX', 'tsOppXv', '', null],
    ['tsOppX2', 'oppX2', 'tsOppX2v', '', null],
    ['tsOppSc', 'oppSc', 'tsOppScv', 'x', null]
  ].forEach(function (cfg) {
    var el = $(cfg[0]);
    el.addEventListener('input', function () {
      if (!G.train) return;
      var val = +el.value;
      if (cfg[1] === 'oppSc') val = Math.round(val * 10) / 10;
      G.train[cfg[1]] = val;
      if (cfg[4]) G.train[cfg[4]] = false;
      if (cfg[1] === 'oppX' || cfg[1] === 'oppX2' || cfg[1] === 'oppSc' || cfg[1] === 'crouchT') applyTrainOpponents(G.world);
      saveTrainCfg(); updateTrainHud();
    });
    el.addEventListener('change', function () { el.blur(); });
  });

  // ---------- Sân tập guided tour (first time & ❓) ----------
  var TR_TOUR = [
    { el: '#trainHeader', text: '🏋 Chào mừng đến <b>Sân tập cứu thua</b>! Cản phá bảo vệ khung thành nhà rồi đưa bóng vào lưới đối phương mới được tính +1 điểm.' },
    { el: '#trainSaveBar', text: '🎲 Chọn <b>Random</b> theo khoảng (từ – đến) cho vị trí, lực, góc bắn, hoặc tắt đi để chỉnh cố định từng thông số.' },
    { el: '#c', text: '🎯 Khi bật <b>Graph</b>, sân hiện <b>lưới toạ độ X/Y</b> cùng vùng bóng & người: bạn có thể <b>kéo trực tiếp trái bóng hoặc người bên kia</b> trên sân!' },
    { el: '#tsLeanDir', text: '🧍 Chọn hướng nghiêng đầu ván (<b>Trái / Phải</b>) và <b>Độ nghiêng đầu</b> (chỉ áp dụng đúng 1 lần đầu sau reset, các lần sau giữ như cũ).' },
    { el: '#tsOppCnt', text: '🛡️ Đặt thêm <b>0 / 1 / 2 người bên kia</b>, chỉnh vị trí, kích cỡ và chọn đứng yên hay 🤖 Bot đá.' },
    { el: '#trainGraphTog', text: '⚙️ Bấm <b>Ẩn cài đặt</b> để ẩn bảng thông số, bấm <b>Ẩn graph</b> để ẩn lưới toạ độ, hoặc bấm <b>❓</b> để xem lại hướng dẫn!' }
  ];
  var trTour = null;
  function startTrainTour() {
    if (G.train && (G.train.cfgHidden || G.train.graphHidden)) {
      G.train.cfgHidden = false; G.train.graphHidden = false;
      saveTrainCfg(); updateTrainHud();
    }
    trTour = { i: 0 }; $('tour').classList.remove('hidden'); showTrainTourStep();
  }
  function closeTrainTour() {
    if (!trTour) return;
    trTour = null; $('tour').classList.add('hidden');
    Meta.D.trTour = 1; Meta.save();
  }
  function showTrainTourStep() {
    var s = TR_TOUR[trTour.i], hole = $('tourHole'), box = $('tourBox');
    $('tourText').innerHTML = s.text;
    $('tourStep').textContent = (trTour.i + 1) + '/' + TR_TOUR.length;
    $('tourNext').textContent = trTour.i + 1 < TR_TOUR.length ? 'Tiếp ›' : 'Xong ✔';
    $('tourBack').disabled = trTour.i === 0;
    var t = s.el ? document.querySelector(s.el) : null, vw = window.innerWidth, vh = window.innerHeight;
    var r = t ? t.getBoundingClientRect() : null;
    if (r && r.width > 0) {
      var p = 6;
      hole.style.display = 'block';
      hole.style.left = (r.left - p) + 'px'; hole.style.top = (r.top - p) + 'px'; hole.style.width = (r.width + 2 * p) + 'px'; hole.style.height = (r.height + 2 * p) + 'px';
    } else {
      hole.style.display = 'block'; hole.style.left = (vw / 2) + 'px'; hole.style.top = (vh / 2) + 'px'; hole.style.width = '0px'; hole.style.height = '0px';
    }
    box.style.left = '0px'; box.style.top = '0px';
    var bw = box.offsetWidth, bh = box.offsetHeight, x, y;
    if (!r || r.width <= 0) { x = (vw - bw) / 2; y = (vh - bh) / 2; }
    else if (vh - r.bottom > bh + 16) { x = r.left + r.width / 2 - bw / 2; y = r.bottom + 12; }
    else if (r.top > bh + 16) { x = r.left + r.width / 2 - bw / 2; y = r.top - bh - 12; }
    else if (r.left > bw + 16) { x = r.left - bw - 12; y = r.top + r.height / 2 - bh / 2; }
    else if (vw - r.right > bw + 16) { x = r.right + 12; y = r.top + r.height / 2 - bh / 2; }
    else { x = (vw - bw) / 2; y = vh - bh - 12; }
    box.style.left = Math.max(8, Math.min(vw - bw - 8, x)) + 'px'; box.style.top = Math.max(8, Math.min(vh - bh - 8, y)) + 'px';
  }
  $('tourNext').addEventListener('click', function () { if (!trTour) return; Snd.click(); if (++trTour.i >= TR_TOUR.length) closeTrainTour(); else showTrainTourStep(); });
  $('tourBack').addEventListener('click', function () { if (!trTour) return; Snd.click(); if (trTour.i > 0) { trTour.i--; showTrainTourStep(); } });
  $('tourSkip').addEventListener('click', function () { if (!trTour) return; Snd.click(); closeTrainTour(); });
  window.addEventListener('resize', function () { if (trTour) showTrainTourStep(); });

  function demoController(team) {
    var until = 0, seen = -1, delay = 0.15;
    return function (w) {
      var b = w.ball, close = false;
      for (var i = 0; i < 4; i++) {
        var p = w.players[i]; if (p.team !== team) continue;
        var dx = (b.x - p.x) * p.f;
        if (dx > -30 && dx < 160 && b.y > GROUND - 340) close = true;
      }
      if (close && seen < 0) seen = w.time;
      if (!close) seen = -1;
      if (seen >= 0 && w.time - seen > delay && w.time > until + 0.3) {
        until = w.time + 0.1 + Math.random() * 0.25; delay = 0.08 + Math.random() * 0.25;
      }
      if (!close && w.time > until + 1.2 && Math.random() < 0.005) until = w.time + 0.15;
      return w.time < until;
    };
  }

  // ---------- replay recording ----------
  // Every recorded physics step keeps what is needed to redraw it exactly: players, balls, the falling item,
  // every power-up timer (fire, shield, freeze, big, magnet), the bomb fuse and all the weather.
  // Highlights keep the same frames (see highlights.js, which must use the same layout).
  var FS = 90, RB = Math.round(16 / DT), REPLAY_LEAD = 5, REPLAY_SLOW = 0.4;
  // Next to the frames: the match clock of each frame (clk) and the engine events of each step (evs: [frame, event]),
  // so a highlight shows the time left and plays the sounds.
  var SOUND_EVENTS = { kick: 1, hand: 1, swish: 1, inbound: 1, head: 1, body: 1, bounce: 1, wall: 1, post: 1, shield: 1, jump: 1, explode: 1, pickup: 1, respawn: 1, thunder: 1, rumble: 1, whoosh: 1 };
  function Recorder() { this.buf = new Float32Array(RB * FS); this.clk = new Float32Array(RB); this.evs = []; this.n = 0; this.goal = -1; this.shotT = -1; this.lead = 0; }
  Recorder.prototype.push = function (w) {
    var f = this.buf, o = (this.n % RB) * FS, i, p, b, fx = w.fx, hz = w.hz, it = w.item, v = G.wxv;
    f[o++] = w.time;
    for (i = 0; i < 4; i++) {
      p = w.players[i];
      f[o++] = p.x; f[o++] = p.y; f[o++] = p.a; f[o++] = p.leg; f[o++] = (p.press ? 1 : 0) + (p.crouch > 0 ? 4 + 2 * Math.round(p.crouch * 20) : 0); f[o++] = p.sc; f[o++] = p.cT; f[o++] = hz.stun[i];
    }
    for (i = 0; i < 2; i++) {
      b = w.balls[i] || w.balls[0];
      f[o++] = b.x; f[o++] = b.y; f[o++] = b.ang; f[o++] = b.vx; f[o++] = b.vy; f[o++] = b.lastTeam;
    }
    f[o++] = it.on ? (it.landed ? 2 : 1) : 0; f[o++] = it.x; f[o++] = it.y; f[o++] = ITEM_IDS.indexOf(it.type);
    f[o++] = w.arena.goalTop || 0;
    f[o++] = fx.kick[0]; f[o++] = fx.kick[1]; f[o++] = fx.shield[0]; f[o++] = fx.shield[1]; f[o++] = fx.freeze[0]; f[o++] = fx.freeze[1];
    for (i = 0; i < 4; i++) f[o++] = fx.big[i];
    f[o++] = fx.magnetT; f[o++] = fx.magnetId;
    f[o++] = w.bombT;
    f[o++] = hz.quakeT; f[o++] = hz.quakeDur; f[o++] = hz.torT; f[o++] = hz.torDur; f[o++] = hz.torX;
    for (i = 0; i < 3; i++) { var c = hz.craters[i]; f[o++] = c ? c.x : 0; f[o++] = c ? c.r : 0; f[o++] = c ? c.d : 0; f[o++] = c ? c.t : 0; }
    f[o++] = v.fog; f[o++] = v.bolt ? v.bolt.x : 0; f[o++] = v.bolt ? v.bolt.y : 0; f[o++] = v.bolt ? v.bolt.age : -1;
    f[o++] = v.warn ? v.warn.x : -1; f[o++] = v.zap; f[o++] = v.zapBall === undefined ? -1 : v.zapBall;
    f[o++] = (v.bombGone ? 1 : 0) + 2 * Math.round(E.rainLevel(hz) * 10); // (v4.6: + 2 x tenths of rain)
    f[o++] = w.ball.lastBy[0]; f[o++] = w.ball.lastBy[1];
    this.clk[this.n % RB] = G.clock;
    for (i = 0; i < w.events.length; i++) {
      var e = w.events[i];
      if (SOUND_EVENTS[e.t]) this.evs.push([this.n, e.t, Math.round(e.v || 0), e.boost ? 1 : 0, Math.round(e.x || 0), Math.round(e.y || 0), e.type || '']);
    }
    if (this.evs.length > 4000) this.evs = this.evs.filter(function (x) { return x[0] > this.n - RB; }, this);
    this.n++;
  };
  Recorder.prototype.apply = function (w, k) { applyFrame(w, this.buf, (k % RB) * FS, 0); };
  // puts one recorded frame (array f, starting at offset o) into world w: used by the replay and the highlights
  // (t0: the world time of a highlight clip's start - its frames count from there; 0 for the replay's frames)
  function applyFrame(w, f, o, t0) {
    var i, p, b, fx = w.fx, hz = w.hz, it = w.item;
    w.time = (t0 || 0) + f[o++]; // (where a custom sport's moving objects are)
    for (i = 0; i < 4; i++) {
      p = w.players[i];
      p.x = f[o++]; p.y = f[o++]; p.a = f[o++]; p.leg = f[o++];
      var pv = Math.round(f[o++]); p.press = pv % 2 === 1; // (button down: 1; highlights of v3.3-3.5 add 2 for a drowsy player)
      p.crouch = pv >= 4 ? Math.floor((pv - 4) / 2) / 20 : 0; // (v4.6: 4 + 2 x twentieths down on bent knees)
      var sc = f[o++]; if (p.sc !== sc) E.setScale(p, sc);
      p.cT = f[o++]; hz.stun[i] = f[o++];
      E.shapes(p);
    }
    for (i = 0; i < 2; i++) {
      b = w.balls[i];
      if (!b) { o += 6; continue; }
      b.x = f[o++]; b.y = f[o++]; b.ang = f[o++]; b.vx = f[o++]; b.vy = f[o++]; b.lastTeam = f[o++];
    }
    var ion = f[o++]; it.on = ion > 0; it.landed = ion > 1; it.x = f[o++]; it.y = f[o++]; it.type = ITEM_IDS[f[o++]] || '';
    var gt = f[o++]; if (w.arena.goalTop) w.arena.goalTop = gt;
    fx.kick[0] = f[o++]; fx.kick[1] = f[o++]; fx.shield[0] = f[o++]; fx.shield[1] = f[o++]; fx.freeze[0] = f[o++]; fx.freeze[1] = f[o++];
    for (i = 0; i < 4; i++) fx.big[i] = f[o++];
    fx.magnetT = f[o++]; fx.magnetId = f[o++];
    w.bombT = f[o++];
    hz.quakeT = f[o++]; hz.quakeDur = f[o++]; hz.torT = f[o++]; hz.torDur = f[o++]; hz.torX = f[o++];
    hz.craters.length = 0;
    for (i = 0; i < 3; i++) { var cx = f[o++], cr = f[o++], cd = f[o++], ct = f[o++]; if (ct > 0) hz.craters.push({ x: cx, r: cr, d: cd, t: ct }); }
    var v = G.rwxv || (G.rwxv = {});
    v.fog = f[o++];
    var bx = f[o++], by = f[o++], ba = f[o++];
    v.bolt = ba >= 0 ? { x: bx, y: by, age: ba } : null;
    var wxX = f[o++]; v.warn = wxX >= 0 ? { x: wxX } : null;
    v.zap = f[o++]; v.zapBall = f[o++];
    var bgv = Math.round(f[o++]); v.bombGone = bgv % 2 === 1; v.rain = Math.floor(bgv / 2) / 10;
    w.ball.lastBy[0] = f[o++]; w.ball.lastBy[1] = f[o++];
  }
  // remember the goal frame and the moment the scoring side last touched the ball (for an own goal that is
  // the shot that hit the other side); with no such touch, the last touch by anybody
  Recorder.prototype.mark = function (w, team) {
    var b = w.balls[w.scoreBall] || w.ball;
    this.goal = this.n; this.lead = 0;
    this.shotT = b.touchT[team] >= 0 ? b.touchT[team] : Math.max(b.touchT[0], b.touchT[1]);
  };
  Recorder.prototype.timeAt = function (k) { return this.buf[(k % RB) * FS]; };
  // newest recorded frame at or before world time t (but not older than the buffer)
  Recorder.prototype.frameAt = function (t, from, to) {
    for (var k = to; k > from; k--) if (this.timeAt(k) <= t) return k;
    return from;
  };
  // recorded frames shown again for the last point (also kept as its highlight clip)
  function replayWindow() {
    var rec = G.rec, goal = rec.goal - 1, oldest = Math.max(rec.n - RB + 1, 0);
    var to = Math.min(rec.n - 1, goal + Math.round(0.8 / DT));
    var shot = rec.shotT >= 0 ? rec.frameAt(rec.shotT, oldest, goal) : goal;
    var from = rec.frameAt(rec.timeAt(shot) - (rec.lead || REPLAY_LEAD), oldest, shot);
    if (to - from < 60) return null;
    // real speed for the build-up; once the slow motion starts (just before the shot, or at most 2.5 s before
    // the ball goes in when the shot travelled for a long time) it stays slow until the end of the replay
    var slowFrom = Math.max(shot - Math.round(0.35 / DT), goal - Math.round(2.5 / DT));
    return { from: from, to: to, goal: goal, shot: shot, slowFrom: slowFrom };
  }
  function startReplay() {
    var r = replayWindow();
    if (!r) return false;
    G.replay = { k: r.from, from: r.from, to: r.to, goal: r.goal, acc: 0, speed: 1, slowFrom: r.slowFrom, slowTo: r.to };
    G.state = 'replay'; G.trails = [[], []]; G.flash = null; G.skinFx = null; G.crowdMood = null; G.excite = 0; // (v4.5: the players as they were again)
    show(null);
    return true;
  }
  // in the replay, the moment the ball goes in gets a burst around the ball and a small label
  function goalFlash() {
    var w = G.world, b = w.balls[G.goalBall] || w.ball;
    var col = G.noPoint ? ZAP_COL : (G.mode === 'ffa' && G.credit >= 0 ? pCol(G.credit) : teamCol(G.scorer));
    if (!G.noPoint) {
      G.crowdMood = G.scorer === 0 ? { left: 'celebrate', right: 'sad', t: 2.4 } : { left: 'sad', right: 'celebrate', t: 2.4 };
      G.excite = Math.max(G.excite, 1);
      skinFxStart(w, b, G.scorer, G.credit);
    } else {
      G.excite = Math.max(G.excite, 0.6);
    }
    burst(b.x, b.y, G.noPoint ? '⚡ SÉT!' : (FLASH_WORDS[w.arena.type] || 'VÀO!'), col, w.arena.P.ballR);
  }
  // rings, sparks and a short label around the ball (the moment of a goal or a save in a replay or highlight)
  function burst(x, y, txt, col, R) {
    G.flash = { x: x, y: y, t: 0, txt: txt, col: col };
    for (var i = 0; i < 3; i++) addPart(x, y, 0, 0, 0.6 + i * 0.3, i === 1 ? col.main : '#ffffff', R + 4, 0, 'ring');
    sparks(x, y, 14, '#ffd23f');
    sfx('star', 0);
  }
  function skipReplay() { if (G.state === 'replay' && !netGuest()) endReplay(); }
  function endReplay() {
    G.replay = null; G.state = 'scored'; G.timer = 0; G.flash = null;
    if (matchWinner() >= 0) endMatch(); else { G.fadeDir = 1; show(null); }
  }

  // ---------- weather & disasters ----------
  function rnd(a, b) { return a + Math.random() * (b - a); }
  // calm: "😐 Bình thường" ticked - the usual waits between phenomena; otherwise the next one comes almost at once
  var WX_NO_CALM = [0.4, 1.2];
  function wxWait(wx, id) { var e = wx.calm ? WX[id].every : WX_NO_CALM; return rnd(e[0], e[1]); }
  function newWeather(list) {
    var ids = list.filter(function (id) { return !!WX[id]; });
    var wx = { list: ids, calm: hasNormal(list), timer: {}, active: {}, warn: null, bolt: null, zap: null, fog: 0, bombGone: false, strikeK: -1, strikeT: -1, rumbleT: 0 };
    ids.forEach(function (id) { wx.timer[id] = wxWait(wx, id); });
    return wx;
  }
  function anyWeather(wx) { for (var k in wx.active) return true; return !!wx.warn; }
  // a phenomenon is due: 90% it comes alone and every countdown restarts, so they don't pile up;
  // 9% one more comes with it, 0.9% two more, 0.1% all four at once
  function triggerWeather(w, first) {
    var wx = G.wx, r = Math.random(), extra = r < 0.9 ? 0 : (r < 0.99 ? 1 : (r < 0.999 ? 2 : 3));
    var others = shuffle(wx.list.filter(function (id) { return id !== first; }));
    var set = [first].concat(others.slice(0, extra)), names = [];
    set.forEach(function (id) { startPhenomenon(w, id); names.push(WX[id].icon + ' ' + WX[id].name.toUpperCase()); });
    wx.list.forEach(function (id) { wx.timer[id] = wxWait(wx, id); });
    G.note = names.join(' + ') + '!'; G.noteT = 1.6;
  }
  function startPhenomenon(w, id) {
    var wx = G.wx;
    wx.active[id] = WX[id].dur;
    netEdited();
    if (id === 'quake') { E.startQuake(w, WX.quake.dur); Snd.rumble(); wx.rumbleT = 1.4; w.events.push({ t: 'rumble' }); }
    else if (id === 'rain') E.startRain(w, WX.rain.dur);
    else if (id === 'tornado') { E.startTornado(w, Math.floor(Math.random() * 4) * W / 4 + W / 8, WX.tornado.dur); Snd.whoosh(); w.events.push({ t: 'whoosh' }); }
    else if (id === 'lightning') {
      // aimed at the ball or a player now and then, otherwise anywhere; it hits whatever is there when it comes down
      var r = Math.random(), x;
      if (r < 0.15) x = w.ball.x;
      else if (r < 0.4) { var act = w.players.filter(function (p) { return p.active; }); x = act[Math.floor(Math.random() * act.length)].x; }
      else x = 80 + Math.random() * (W - 160);
      wx.warn = { x: Math.max(40, Math.min(W - 40, x)), t: WARN_TIME };
    }
  }
  function doStrike(w, x) {
    var wx = G.wx, hit = E.strike(w, x), i;
    netEdited();
    wx.bolt = { x: hit.x, y: hit.y, age: 0 };
    wx.strikeK = G.rec ? G.rec.n : -1; wx.strikeT = w.time;
    G.screenFlash = 0.7; G.shake = Math.max(G.shake, 0.6);
    Snd.thunder(); w.events.push({ t: 'thunder' }); // (for the highlights)
    sparks(hit.x, hit.y, 16, '#fff6a0');
    if (hit.kind === 'ground') {
      for (i = 0; i < 18; i++) addPart(x + (Math.random() - 0.5) * 90, GROUND - 4, (Math.random() - 0.5) * 500, -200 - Math.random() * 500, 0.7 + Math.random() * 0.4, w.arena.map.ground2, 5 + Math.random() * 7, 1500, 'dust');
    } else if (hit.kind === 'player') {
      G.note = '⚡ ' + whoName(hit.id) + ' bị sét đánh!'; G.noteT = 1.5;
    } else if (w.arena.type === 'bomb') {
      // the bomb goes off at once and nobody scores
      var b = w.balls[hit.id];
      Snd.explode(); explosion(b.x, b.y); G.shake = 1.4; w.events.push({ t: 'explode', x: b.x, y: b.y });
      w.bombT = 1e9; wx.bombGone = true; G.goalBall = hit.id;
      noPointEnd('bomb');
    } else {
      wx.zap = { t: ZAP_TIME, bi: hit.id };
      G.note = '⚡ Sét đánh trúng bóng! ' + ZAP_TIME + ' giây nữa dừng ván'; G.noteT = 2;
    }
  }
  // a round stopped by lightning: nobody scores, the strike is shown again and the same sport is played again
  function noPointEnd(reason) {
    if (G.state !== 'play') return;
    var wx = G.wx;
    if (wx.zap) G.goalBall = wx.zap.bi;
    G.scorer = -1; G.credit = -1; G.noPoint = reason; G.noteT = 0;
    hlScored(-1);
    G.word = reason === 'bomb' ? '💥 SÉT ĐÁNH TRÚNG BOM!' : '⚡ BÓNG BỊ SÉT ĐÁNH!';
    G.sub = 'Không ai được điểm';
    wx.zap = null;
    G.state = 'scored'; G.timer = 1.9; G.excite = 0.6;
    if (G.rec && wx.strikeK >= 0) { G.rec.goal = wx.strikeK + 1; G.rec.shotT = wx.strikeT; G.rec.lead = 2; }
    fullRecEvent('zap', { by: -1, team: -1, bi: G.goalBall || 0 });
    Snd.whistle();
  }
  // every physics step: running phenomena wear off, a bolt comes down, the next phenomenon is scheduled
  function weatherStep(w) {
    var wx = G.wx, v = G.wxv, k;
    if (!wx) return;
    for (k in wx.active) { wx.active[k] -= DT; if (wx.active[k] <= 0) delete wx.active[k]; }
    if (wx.warn) { wx.warn.t -= DT; if (wx.warn.t <= 0) { var x = wx.warn.x; wx.warn = null; doStrike(w, x); } }
    if (wx.bolt) { wx.bolt.age += DT; if (wx.bolt.age > 0.35) wx.bolt = null; }
    var f = wx.active.fog || 0;
    wx.fog = f > 0 ? Math.max(0, Math.min(1, WX.fog.dur - f, f)) : 0; // 1 s in, 1 s out
    if (wx.zap && G.state === 'play') { wx.zap.t -= DT; if (wx.zap.t <= 0) noPointEnd('zap'); }
    v.fog = wx.fog; v.bolt = wx.bolt; v.warn = wx.warn; v.zap = wx.zap ? wx.zap.t : 0; v.zapBall = wx.zap ? wx.zap.bi : -1; v.bombGone = wx.bombGone;
    if (G.state !== 'play' || anyWeather(wx)) return;
    // the countdowns only run while nothing is going on
    for (var i = 0; i < wx.list.length; i++) {
      var id = wx.list[i];
      wx.timer[id] -= DT;
      if (wx.timer[id] <= 0) { triggerWeather(w, id); break; }
    }
  }
  // every frame: shaking, flying dirt, smoke from burnt players, tornado debris
  function weatherFrame(dt) {
    var w = G.world, hz = w && w.hz, i;
    if (!hz) return;
    if (G.screenFlash > 0) G.screenFlash = Math.max(0, G.screenFlash - dt * 2.5);
    var q = E.quakeLevel(hz), col = w.arena.map.ground2, soil = ['#8a6340', '#6e4d30', '#a07a52', col];
    if (q > 0) {
      G.shake = Math.max(G.shake, 0.35 * q);
      for (i = 0; i < 3; i++) if (Math.random() < q) addPart(Math.random() * W, GROUND - 2, (Math.random() - 0.5) * 120, -250 - Math.random() * 450, 0.7 + Math.random() * 0.3, soil[i], 4 + Math.random() * 6, 1400, 'dust');
      if (G.wx && !playback()) { G.wx.rumbleT -= dt; if (G.wx.rumbleT <= 0) { G.wx.rumbleT = 1.4; Snd.rumble(); } }
    }
    for (i = 0; i < 4; i++) {
      var p = w.players[i];
      if (p.active && hz.stun[i] > 0 && Math.random() < 0.5) addPart(p.x + (Math.random() - 0.5) * 30, p.y - 60 * p.sc, (Math.random() - 0.5) * 30, -70 - Math.random() * 60, 0.9, 'rgba(60,60,60,0.55)', 7 + Math.random() * 7, -30, 'smoke');
    }
    if (hz.torT > 0 && Math.random() < 0.7) {
      var a = Math.random() * TAU, rr = 40 + Math.random() * E.TOR_R;
      addPart(hz.torX + Math.cos(a) * rr * 0.6, GROUND - 40 - Math.random() * 450, -Math.sin(a) * 500, -150 - Math.random() * 200, 0.6, Math.random() < 0.5 ? '#8a8f99' : col, 3 + Math.random() * 4, 0, 'dust');
    }
  }

  // ---------- highlights: saves and clips ----------
  // A save: a real shot (the ball going at least SAVE_PACE, any direction - a lob dropping in counts -, shot at least
  // SAVE_GAP seconds before) would score for one side within SAVE_LOOK seconds on its own (a lob that would still
  // bounce once before rolling in counts too), then a player of the other
  // side turns it away, SAVE_CONFIRM seconds later it is still not going in, and
  //  - that player did something: he pressed his button at most SAVE_ACTIVE seconds before the touch (a kick, a
  //    header, or the ball meeting his body as his jump starts), or he is in the air after his own jump or dive
  //    (button pressed at most SAVE_JUMP seconds before - not just knocked up); a ball bouncing off someone standing
  //    there doing nothing, or off a shield, is no save,
  //  - it happened in his own half,
  //  - what he did kept it out: played again without his presses since the shot (in the air, also the jump that took
  //    him up there), the ball goes in (CfLog.goesInWithout).
  // A scramble in front of goal (the ball crawling between players touching it all the time) has no saves.
  // Saves by the same side less than SAVE_CHAIN seconds apart make one bigger save, which is always kept; of the
  // single saves the most dangerous third is kept. Every point, and every round stopped by lightning, is kept too.
  var SAVE_LOOK = 1.6, SAVE_CONFIRM = 0.25, SAVE_CHAIN = 3, SAVE_ACTIVE = 0.35, SAVE_JUMP = 1.5, SAVE_PACE = 400, SAVE_GAP = 0.15, CLIP_PRE = 3, CLIP_POST = 1.5;
  var ZAP_COL = { main: '#ffd23f', dark: '#c4a612' };
  // The last CF_KEEP seconds of the round: every step's buttons, and a copy of the world every CF_EVERY steps, so a
  // possible save can be played again as if the saver had not pressed (goesInWithout).
  // (played on CF_MORE s past the touch, with exactly the physics of the match - the cheaper physics the bots plan
  // with sometimes told a borderline shot differently, and costs about the same here: ~4 ms on a computer)
  var CF_KEEP = 2.6, CF_EVERY = 4, CF_N = Math.round(CF_KEEP / DT), CF_MORE = 1.2;
  var cfWorld = null;
  function CfLog() { this.n = 0; this.t = new Float64Array(CF_N); this.m = new Uint8Array(CF_N); this.snaps = []; this.pool = []; }
  // (called just before each physics step, with the buttons of that step)
  CfLog.prototype.push = function (w, pr) {
    var k = this.n % CF_N, m = 0;
    for (var i = 0; i < 4; i++) if (pr[i]) m |= 1 << i;
    this.t[k] = w.time; this.m[k] = m;
    if (this.n % CF_EVERY === 0) {
      var s = this.pool.pop() || { w: E.emptyWorld() };
      E.copyWorld(s.w, w); s.n = this.n;
      this.snaps.push(s);
      while (this.snaps.length && this.snaps[0].n < this.n - CF_N + CF_EVERY) this.pool.push(this.snaps.shift());
    }
    this.n++;
  };
  // A defender `by` turned the ball away with a touch at time `at`: played again from just before the press that did
  // it - him (and, with one button per side, his team-mate) not pressing from then on, everybody else pressing as
  // they did until that touch and nothing after - would the ball `bi` have gone in for `att`? (When the last seconds
  // are not all there, it is taken as a save.)
  // (v4.6.3) Not only his last press: every press of his since `from` (the shot; for a touch in the air, the last
  // SAVE_JUMP s - the jump that took him up there) is taken away, each from its start. A keeper who jumped at the shot
  // and pressed again in the air to kick it away was still up there in the replay without that last press, the ball
  // hit him anyway, and his save was lost (video 3).
  CfLog.prototype.goesInWithout = function (w, by, def, att, bi, at, from) {
    var oldest = Math.max(0, this.n - CF_N + 1), kt = -1, k, n = this.t, m = this.m, i;
    for (k = this.n - 1; k >= oldest; k--) if (n[k % CF_N] + DT <= at + 1e-6) { kt = k; break; }
    if (kt < 0) return true;
    var off = 0;
    for (i = 0; i < 4; i++) if (i === by || (!is4(G.mode) && w.players[i].team === def)) off |= 1 << i;
    var bit = 1 << by, k1 = kt;
    while (k1 >= oldest && !(m[k1 % CF_N] & bit)) k1--;
    if (k1 < oldest) return true; // (no press of his in the log)
    var k0 = k1;
    while (k0 - 1 >= oldest && (m[(k0 - 1) % CF_N] & bit)) k0--;
    if (from !== undefined) for (k = k0 - 1; k >= oldest && n[k % CF_N] >= from - 1e-6; k--) {
      if (!(m[k % CF_N] & bit)) continue;
      k0 = k;
      while (k0 - 1 >= oldest && (m[(k0 - 1) % CF_N] & bit)) k0--;
      k = k0;
    }
    var snap = null;
    for (i = this.snaps.length - 1; i >= 0; i--) if (this.snaps[i].n <= k0) { snap = this.snaps[i]; break; }
    if (!snap) return true;
    var A = w.arena, keep = A.moveGoal ? [A.goalTop, A.segs[0].y1, A.segs[0].y2, A.segs[1].y1, A.segs[1].y2] : null;
    var sim = E.copyWorld(cfWorld || (cfWorld = E.emptyWorld()), snap.w), pr = [false, false, false, false], went = false;
    sim.events = null;
    for (i = 0; i < 4; i++) if (sim.players[i].active) E.shapes(sim.players[i]);
    // (exactly CF_MORE s: the time adds up 1/120 at a time and can fall a hair short of it - one step more had a
    // ball rolling in 1.2 s + 1 step after the touch counted)
    var end = at + CF_MORE - 1e-6;
    for (k = snap.n; sim.time < end; k++) {
      var mk = k < this.n && sim.time < at - 1e-6 ? m[k % CF_N] : 0;
      for (i = 0; i < 4; i++) pr[i] = !!(mk & (1 << i)) && !((off & (1 << i)) && k >= k0);
      var sc = E.stepPlayers(sim, pr);
      if (sc >= 0) { went = sc === att && sim.scoreBall === bi; break; }
    }
    if (keep) { A.goalTop = keep[0]; A.segs[0].y1 = keep[1]; A.segs[0].y2 = keep[2]; A.segs[1].y1 = keep[3]; A.segs[1].y2 = keep[4]; E.boxSeg(A.segs[0]); E.boxSeg(A.segs[1]); }
    if (G.dbg) G.dbg.push({ r: went ? 'cf-in' : 'cf-out', t: at, round: G.round, by: by });
    return went;
  };
  function newWatch() { return { tick: 0, threat: [null, null], cand: [], group: null, flight: [null, null], miss: [], lastT: [-1, -1], act: [null, null],
    sf: [null, null], futNow: [-1, -1], futPrev: [-1, -1], preVx: [0, 0], blocks: [], ended: [null, null], mlog: [], saved: [] }; }
  // he did something when he touched it at t: pressed his button just before (whatever part of him the ball met: a
  // kick, a header, or his body as the jump starts), or he is in the air after his own jump or dive
  function activeTouch(b, pid, t) { return G.pressT[pid] >= t - SAVE_ACTIVE || (b.lastAir && G.pressT[pid] >= t - SAVE_JUMP); }
  // every step: who touches the ball. A defender doing something while the ball is going in is remembered (he may
  // deflect it and a later touch of his, doing nothing, is the one that finally stops it); anyone but a waiting
  // save's player touching it means that save stands, whatever happens next
  function watchTouches(w, S, bi, b) {
    var team = b.lastTeam, pid = b.lastPid, tt = team >= 0 ? b.touchT[team] : -1;
    if (team < 0 || tt <= S.lastT[bi]) return;
    S.lastT[bi] = tt;
    // whether he had done something by the moment of this touch (a press a step after the ball has bounced off
    // him standing there does not make it his doing)
    var on = activeTouch(b, pid, tt), th = S.threat[bi];
    S.act[bi] = { t: tt, pid: pid, on: on };
    if (th && team === 1 - th.att && on) { th.act = pid; th.actX = b.x; th.actT = tt; th.actAir = b.lastAir; }
    // the attackers touched it again: a new shot - a deflection of the one before does not make stopping this one his
    if (th && team === th.att) th.act = undefined;
    S.cand.forEach(function (c) { if (c.bi === bi && pid !== c.by && tt > c.t) c.other = true; });
    // (v4.6.3) after a near miss: the other side touched that ball, then the shooters won it back (a goal after that
    // is a new chance - the near miss before it still shows)
    S.mlog.forEach(function (m) { if (m.bi === bi && tt > m.at + 1e-6) { if (team !== m.team) m.def = true; else if (m.def) m.won = true; } });
  }
  function watchSaves(w) {
    var S = G.hlw, A = w.arena, ev = w.events, i;
    if (A.type === 'bomb') return;
    // near misses follow the ball's real flight, every step; a shot hitting the frame (post, bar, rim, board) makes
    // a better one
    for (i = 0; i < ev.length; i++) if (ev[i].t === 'post') S.flight.forEach(function (f) { if (f) f.post = true; });
    for (i = 0; i < w.balls.length && i < 2; i++) { followFlight(w, S, i, w.balls[i]); watchTouches(w, S, i, w.balls[i]); }
    for (i = S.miss.length - 1; i >= 0; i--) if (w.time >= S.miss[i].at + CLIP_POST) fileMiss(S.miss.splice(i, 1)[0]);
    // (every step: looking only every other step let a touch right on a limit - the gap after the shot, the ball
    // turned away for one step - go either way)
    for (var bi = 0; bi < w.balls.length && bi < 2; bi++) {
      var b = w.balls[bi], th = S.threat[bi], fut = E.ballFuture(A, b, SAVE_LOOK);
      S.futPrev[bi] = S.futNow[bi]; S.futNow[bi] = fut ? fut.team : -1; // (the shots: going in, before / after a touch)
      // the danger is over - no longer going in, or now going in at the OTHER end (a big clearance up an empty
      // pitch): was it saved?
      if (th && (!fut || fut.team !== th.att)) { S.threat[bi] = null; endThreat(w, S, bi, b, th); th = null; }
      if (!fut) continue;
      var att = fut.team, back = null;
      // going in again right after a defender's touch: if nobody else touched the ball since (or only the same
      // player again), that touch saved nothing; if someone else did (a team-mate heading it back, an attacker
      // shooting again) it is a new danger and the save before it stands
      S.cand = S.cand.filter(function (c) {
        if (c.bi !== bi || c.att !== att) return true;
        var last = Math.max(b.touchT[0], b.touchT[1]);
        // (the attackers' own touch counts even when he touched it again in the same step - only the last toucher of
        // a step is seen as such)
        if (c.other || wonBack(c) || (last > c.t + 1e-6 && !(b.lastTeam === c.def && b.lastPid === c.by))) { addSave(c); return false; }
        back = c.th; return false;
      });
      if (!th && back) th = S.threat[bi] = back;
      if (!th) th = S.threat[bi] = { att: att, since: w.time, shot: b.touchT[att], danger: 0 };
      th.seen = w.time; th.danger = Math.max(th.danger, 1 - fut.t / SAVE_LOOK);
      th.pace = Math.max(th.pace || 0, Math.sqrt(b.vx * b.vx + b.vy * b.vy));
      if (b.touchT[att] > th.shot) th.shot = b.touchT[att];
    }
    for (i = S.cand.length - 1; i >= 0; i--) if (w.time - S.cand[i].t >= SAVE_CONFIRM - 1e-9) addSave(S.cand.splice(i, 1)[0]); // (0.425 - 0.175 is 0.2499999...)
    if (S.group && w.time - S.group.last > SAVE_CHAIN) closeGroup(true);
  }

  // a danger is over: if a defender turned it away (and did something, in his own half, after a real shot) it is a
  // save waiting SAVE_CONFIRM seconds to be sure the ball is not going in after all
  function endThreat(w, S, bi, b, th) {
    var def = 1 - th.att, t = b.touchT[def], by = b.lastTeam === def ? b.lastPid : -1;
    if (by < 0 || t < Math.max(th.since, th.seen - 0.1)) return; // not turned away by a defender
    var shot = th.shot >= th.since - 3 ? th.shot : th.since, x = b.lastX, who = by, wx = x;
    var dtShot = t - shot;
    if (dtShot < BLOCK_GAP) { why('scramble', bi, by, x); return; } // touched by both sides in an instant scramble: nothing
    // not a save, but he (the one it hit) stopped a ball going in, in his own half: a block (if it stays out), unless
    // the ball was hardly moving at all
    var block = function (r) {
      why(r, bi, who, wx);
      if ((def === 0 ? wx <= W / 2 : wx >= W / 2) && (th.pace || 0) >= BLOCK_PACE) S.cand.push({ kind: 'block', bi: bi, att: th.att, def: def, t: t, by: who, shot: shot, th: th });
    };
    if (dtShot < SAVE_GAP) { block('close-block'); return; } // point-blank block (too close after the shot for a full save)
    // the ball was hardly moving (not in basketball: a soft ball dropping into the ring is a real danger too)
    if ((th.pace || 0) < SAVE_PACE && w.arena.type !== 'hoop') { block('slow'); return; }
    // he did something (activeTouch); or a defender did something to it earlier in this danger and it ends here
    // (his deflection, then the ball dies against him or a team-mate): the save is his
    var ta = S.act[bi], active = ta && ta.t === t && ta.pid === by ? ta.on : activeTouch(b, by, t), at = t;
    if (!active && th.act !== undefined && th.actT > b.touchT[th.att]) { by = th.act; x = th.actX; at = th.actT; active = true; }
    if (!active) { block('standing'); return; } // it hit him standing there
    if (def === 0 ? x > W / 2 : x < W / 2) { block('their half'); return; } // not in his own half
    // what he did has to be what kept it out: played again without his presses (all of them since the shot; in the
    // air, also the jump that took him up - clamped so we don't strip unrelated presses long before the shot)
    var air = at === t ? b.lastAir : th.actAir, from = air ? Math.max(shot - 0.5, at - SAVE_JUMP) : Math.max(shot, at - SAVE_JUMP);
    if (G.cf && !G.cf.goesInWithout(w, by, def, th.att, bi, at, from)) { block('anyway'); return; }
    why('save?', bi, by, x);
    S.cand.push({ bi: bi, att: th.att, def: def, t: t, by: by, shot: shot, danger: th.danger, th: th });
  }

  // A near miss: a shot (the shooting side's touch sends the ball off at MISS_SPEED or more) whose REAL flight -
  // followed step by step, from the last touch until the next touch (by anyone) or MISS_LOOK seconds - comes very
  // close to counting without going in: within MISS_NEAR ball radii, measured where a small change would have made it
  // count (E.scoreGap): just over the bar where it crosses the goal line, off the crossbar, stopping on the line, on
  // the rim, under the bar of the posts or off a post. A ball dropping onto the roof of the goal, or coming up under
  // the ring, is nowhere near. (Not a guess of the flight at the first moment of the kick: a kick pushes the ball for
  // several steps, and only the real flight counts.) The moment it is closest is the moment shown. How good a miss it
  // was: how close, hitting the frame, a long shot, a shot in the air, the power. The best fifth of a match's misses
  // go into its highlight.
  // (v4.6.3, from the player's videos) A shot hitting the frame of the goal it is going for (frameHit: the bar over the
  // goal mouth - its front corner too -, the top of a post of the posts) while still on its way there is always a near miss,
  // the nearest there is (gap 0): the closeness alone missed a shot off the front corner of the bar dropping onto the
  // line (only a 3 px band of that corner was measured, and not once the ball came back off it - video 4). It stays a
  // near miss when a player touched the ball in the same step or just before it hit the frame (MISS_WOOD s: the
  // keeper's head and the bar together - video 1), unless that touch was a save. Under the bar a ball creeping
  // toward the line (slower than 100) is measured too: a ball stopping on the line is a near miss.
  var MISS_LOOK = 2, MISS_SPEED = 450, MISS_SHARE = 0.2, MISS_NEAR = { goal: 1.9, hoop: 1.5, posts: 1.5 }, MISS_FROM = 0.1, MISS_CUT = 0.15, MISS_WOOD = 0.04;
  function followFlight(w, S, bi, b) {
    var A = w.arena, f = S.flight[bi], last = Math.max(b.touchT[0], b.touchT[1]);
    if (!MISS_NEAR[A.type]) return;
    // (in basketball the closeness sees the rim: one coming up under it is no miss; the first touch of the frame is
    // the moment shown)
    var wood = A.type !== 'hoop', hit = function (g) { return (w.events.length > 0 && frameHit(w, b, g.team, true)) || frameTouch(A, b, g.team); };
    if (wood && f && f.tw > 0 && !f.wood && hit(f)) { f.gap = 0; f.at = w.time; f.wood = f.post = true; }
    // a flight ended by a touch an instant ago, the ball hitting that frame now: the keeper's head, then the bar
    var e = S.ended[bi];
    if (e && w.time - e.end > MISS_WOOD + 1e-9) e = S.ended[bi] = null;
    if (wood && e && e.tw > 0 && hit(e)) { S.ended[bi] = null; e.gap = 0; e.at = w.time; e.wood = e.post = true; addMiss(S, e, A); }
    if (f && last > f.shot) { endFlight(w, S, bi, last); f = null; } // touched again: that flight is over
    if (!f) {
      if (b.lastTeam < 0 || last < 0 || w.time - last > 0.03) return; // a flight starts right at a touch
      f = S.flight[bi] = { bi: bi, team: b.lastTeam, by: b.lastPid, shot: last, x0: b.x, air: b.lastAir, sp: 0, gap: Infinity, at: 0, post: false, tw: 0 };
    }
    var age = w.time - f.shot;
    if (age <= 0.15) f.sp = Math.max(f.sp, Math.sqrt(b.vx * b.vx + b.vy * b.vy)); // its pace once the kick is done
    if (age > MISS_LOOK) { endFlight(w, S, bi); return; }
    var toward = f.team === 1 ? -b.vx : b.vx;
    f.tw = toward; // (for the next step: the frame hit sends it back)
    var g = age >= MISS_FROM && (A.type === 'hoop' || toward > 100 || (A.type === 'goal' && toward >= 0 && b.y > A.goalTop + 4)) ? E.scoreGap(A, b, f.team) : Infinity;
    if (g < f.gap) { f.gap = g; f.at = w.time; }
  }
  // a flight is over (touched again at time `touch`, or long enough): it was a near miss if it came close enough -
  // and was not stopped right there (a ball blocked on the line or under the ring was not missed, it was stopped);
  // one that hit the frame was missed, whoever touched it then
  function endFlight(w, S, bi, touch) {
    var f = S.flight[bi], A = w.arena, R = A.P.ballR;
    S.flight[bi] = null;
    if (!f) return;
    if (touch !== undefined && !f.wood) S.ended[bi] = Object.assign(f, { end: w.time });
    if (f.sp < MISS_SPEED || !(f.gap <= MISS_NEAR[A.type] * R)) return;
    if (touch !== undefined && touch - f.at < MISS_CUT && !f.wood) { if (G.dbg) G.dbg.push({ r: 'miss-x', t: f.shot, round: G.round, by: f.by, gap: +(f.gap / R).toFixed(2), at: +f.at.toFixed(2) }); return; }
    S.ended[bi] = null;
    addMiss(S, f, A);
  }
  function addMiss(S, f, A) {
    var R = A.P.ballR;
    if (f.sp < MISS_SPEED) return;
    if (G.dbg) G.dbg.push({ r: 'miss?', t: f.shot, round: G.round, by: f.by, gap: +(f.gap / R).toFixed(2), at: +f.at.toFixed(2), wood: f.wood ? 1 : undefined });
    var m = { bi: f.bi, team: f.team, by: f.by, shot: f.shot, at: f.at, close: 1 - f.gap / (MISS_NEAR[A.type] * R),
      far: Math.abs((f.team === 0 ? W : 0) - f.x0) > 700, air: f.air, sp: f.sp, post: f.post };
    S.miss.push(m); S.mlog.push(m);
    fullRecEvent('miss_cand', { by: f.by, team: f.team, bi: f.bi, t: f.at, gap: +(f.gap / R).toFixed(2), post: !!f.post, wood: !!f.wood });
  }
  function fileMiss(m) {
    // (v4.6.3) the same moment was a save (the keeper's fingertips put it onto the bar): the save is what it was
    var S = G.hlw;
    if (S && S.saved.some(function (s) { return s.bi === m.bi && Math.abs(s.t - m.at) <= 0.1 + 1e-6; })) { if (G.dbg) G.dbg.push({ r: 'miss-s', t: m.at, round: G.round, by: m.by }); return; }
    if (G.dbg) G.dbg.push({ r: 'miss', t: m.at, round: G.round, by: m.by });
    fullRecEvent('miss', { by: m.by, team: m.team, bi: m.bi, t: m.at, post: !!m.post });
    if (G.ts && m.by >= 0) { G.ts.miss[m.by]++; m.counted = true; }
    var rec = G.rec, r = recRange();
    var beauty = m.close + (m.post ? 0.25 : 0) + (m.far ? 0.2 : 0) + (m.air ? 0.15 : 0) + 0.2 * Math.min(1, m.sp / 1800);
    var from = rec.frameAt(Math.max(m.shot, m.at - 3) - CLIP_PRE, r.oldest, r.newest);
    var clip = makeClip(from, rec.frameAt(m.at + CLIP_POST, from, r.newest), [{ t: m.at, kind: 'miss', bi: m.bi, by: m.by, team: m.team, beauty: beauty }],
      [[Math.max(m.shot - 0.35, m.at - 1.2), m.at + 0.6]], {});
    if (clip) fileClip(clip);
    if (G.state === 'play' && !G.demo) G.crowdMood = m.team === 0 ? { left: 'shock', right: 'relief', t: 1.8 } : { left: 'relief', right: 'shock', t: 1.8 };
  }
  // a finished save or miss clip goes into its list. One that took in a save counts as a save: two saves or more
  // are always kept, of the single ones the most dangerous third; of the misses the best fifth.
  function fileClip(clip) {
    var saves = clip.marks.filter(function (m) { return m.kind === 'save'; }), misses = clip.marks.filter(function (m) { return m.kind === 'miss'; });
    var list = saves.length ? saves : misses, by = [];
    list.forEach(function (m) { if (by.indexOf(m.by) < 0) by.push(m.by); });
    clip.by = by; clip.name = playerNames(by); clip.team = list[list.length - 1].team;
    if (saves.length) {
      clip.kind = 'save'; clip.n = saves.length;
      clip.mixed = saves.some(function (m) { return m.team !== saves[0].team; }); // saves by both sides
      clip.danger = saves.reduce(function (a, m) { return a + (m.danger || 0.5); }, 0);
      (clip.n > 1 ? G.hlm.clips : G.hlm.singles).push(clip);
    } else {
      clip.kind = 'miss'; clip.n = misses.length;
      clip.beauty = Math.max.apply(null, misses.map(function (m) { return m.beauty || 0; }));
      G.hlm.misses.push(clip);
    }
  }
  // (for the tests: why a touch that turned a shot away was taken as a save or not)
  function why(r, bi, by, x) { if (G.dbg) G.dbg.push({ r: r, t: G.world.time, round: G.round, bi: bi, by: by, x: Math.round(x), kind: G.world.balls[bi].lastKind, air: G.world.balls[bi].lastAir }); }
  function addSave(s) {
    if (s.kind === 'block') { addBlock(s); return; }
    if (G.dbg) G.dbg.push({ r: 'save', t: s.t, round: G.round, by: s.by });
    fullRecEvent('save', { by: s.by, team: s.def, bi: s.bi, t: s.t });
    var S = G.hlw, g = S.group;
    S.saved.push({ bi: s.bi, t: s.t });
    statAdd(s.by, 'saves');
    // (v4.4) basketball: a block is called out as it happens
    if (G.world && G.world.arena.P.arm && G.state === 'play' && !G.demo && s.by >= 0) { G.note = '✋ ' + whoName(s.by) + ' CHẶN BÓNG!'; G.noteT = 1.4; }
    if (G.state === 'play' && !G.demo) G.crowdMood = s.def === 0 ? { left: 'applaud', right: 'idle', t: 1.8 } : { left: 'idle', right: 'applaud', t: 1.8 };
    if (g && g.def === s.def && s.t - g.last <= SAVE_CHAIN) { g.saves.push(s); g.last = s.t; return; }
    closeGroup(true);
    S.group = { def: s.def, saves: [s], last: s.t };
  }
  // a block (no clip of its own: the shot was stopped by him being there)
  function addBlock(s) {
    if (G.dbg) G.dbg.push({ r: 'block', t: s.t, round: G.round, by: s.by });
    fullRecEvent('block', { by: s.by, team: s.def, bi: s.bi, t: s.t });
    statAdd(s.by, 'blocks'); G.hlw.blocks.push(s);
  }
  // a run of saves is over: from 3 s before the first shot to 1.5 s after the last save, slowed around each save
  function closeGroup(keep) {
    var S = G.hlw, g = S && S.group;
    if (!g) return;
    S.group = null;
    if (!keep || !G.hlm) return;
    var rec = G.rec, r = recRange(), first = g.saves[0], last = g.saves[g.saves.length - 1];
    var from = rec.frameAt(Math.max(first.shot, first.t - 3) - CLIP_PRE, r.oldest, r.newest);
    var clip = makeClip(from, rec.frameAt(last.t + CLIP_POST, from, r.newest),
      g.saves.map(function (s) { return { t: s.t, kind: 'save', bi: s.bi, by: s.by, team: s.def, danger: s.danger }; }),
      g.saves.map(function (s) { return [Math.max(Math.max(s.shot, s.t - 3) - 0.35, s.t - 1), s.t + 0.6]; }), {});
    if (clip) fileClip(clip);
    if (G.state === 'play' && !G.demo) G.crowdMood = last.def === 0 ? { left: 'relief', right: 'shock', t: 1.8 } : { left: 'shock', right: 'relief', t: 1.8 }; // it may have taken in an earlier clip it overlapped
  }
  function recRange() { var n = G.rec.n; return { oldest: Math.max(n - RB + 1, 0), newest: n - 1 }; }
  function clipLen(c) { return c.frames.length / FS / HL.RATE; }
  // recorded frames [from, to] as a clip; marks and slow-motion spans are given in world time.
  // Earlier clips of this round that reach into it (a save, then the counter-attack goal) are merged into it,
  // so the same moment never shows up twice in a highlight.
  function makeClip(from, to, marks, slow, meta) {
    var rec = G.rec, oldest = recRange().oldest;
    if (to - from < 60) return null;
    [G.hlm.clips, G.hlm.singles, G.hlm.misses].forEach(function (list) {
      for (var i = list.length - 1; i >= 0; i--) {
        var c = list[i];
        if (c.round !== G.round || c.t + clipLen(c) < rec.timeAt(from) - 0.3) continue;
        list.splice(i, 1);
        c.marks.forEach(function (m) { marks.push(Object.assign({}, m, { t: c.t + m.t })); });
        c.slow.forEach(function (q) { slow.push([c.t + q[0], c.t + q[1]]); });
        if (c.t < rec.timeAt(from)) from = rec.frameAt(c.t, oldest, from);
      }
    });
    marks.sort(function (a, b) { return a.t - b.t; });
    var base = rec.timeAt(from);
    marks = marks.filter(function (m) { return m.t >= base; }); // (a merged clip older than the recording keeps what is left)
    var rel = function (t) { return Math.round((t - base) * 1000) / 1000; };
    // the sounds of these frames, and the match clock at each kept frame (time mode)
    var sounds = rec.evs.filter(function (e) { return e[0] >= from && e[0] <= to; }).map(function (e) {
      return [Math.round((e[0] - from) * DT * 1000) / 1000].concat(e.slice(1));
    });
    var clk = null;
    if (G.cfg && G.cfg.fmt[0] === 't') { clk = []; for (var k = from; k <= to; k += HL.STEP) clk.push(Math.round(rec.clk[k % RB] * 10) / 10); }
    return Object.assign({
      frames: HL.encode(rec.buf, RB, from, to), map: G.world.arena.map.id, def: G.world.arena.map.custom ? G.world.arena.map.def : undefined, mods: G.roundMods || {}, swap: is4(G.mode) && G.round % 2 === 0,
      arm: G.world.arena.P.arm ? 1 : undefined, // (v4.4: the players swing their arms; a clip kept before has legs)
      round: G.round, t: base, sounds: sounds, clk: clk, sc0: G.score.slice(), sc: G.score.slice(),
      marks: marks.map(function (m) { return { t: rel(m.t), kind: m.kind, bi: m.bi, by: m.by, team: m.team, danger: m.danger, beauty: m.beauty }; }),
      slow: slow.map(function (q) { return [rel(q[0]), rel(q[1])]; })
    }, meta);
  }
  // the point just scored (or the round stopped by lightning), the same stretch as its replay
  function captureGoalClip() {
    if (!G.hlm || G.clipDone || !G.rec || G.rec.goal <= 0) return;
    G.clipDone = true;
    var r = replayWindow(), rec = G.rec;
    if (!r) return;
    var kind = G.noPoint ? 'zap' : 'goal';
    var clip = makeClip(r.from, r.to, [{ t: rec.timeAt(r.goal), kind: kind, bi: G.goalBall || 0 }], [[rec.timeAt(r.slowFrom), rec.timeAt(r.to) + 1]], {
      kind: kind, team: G.scorer, credit: G.credit, word: G.word, sub: G.sub, score: G.score.slice(), sc0: G.noPoint ? G.score.slice() : (G.scoreBefore || G.score).slice(),
      name: G.noPoint ? '' : scorerName(G.scorer, G.credit) });
    // a goal never shows "SUÝT VÀO!" for the side that scored it: that near miss (off the bar, rolling on the line...)
    // was the same attack, and it went in (v4.6.3: not one after which the other side had the ball and the scorers
    // won it back - hlScored)
    var drop = G.missDrop || [];
    if (clip && kind === 'goal') clip.marks = clip.marks.filter(function (m) {
      return !(m.kind === 'miss' && m.team === G.scorer && drop.some(function (t) { return Math.abs(t - (clip.t + m.t)) < 0.01; }));
    });
    if (clip) G.hlm.clips.push(clip);
  }
  // a point was scored (team) or the round was stopped (-1): saves are settled and the round's watching ends
  function hlScored(team) {
    var S = G.hlw;
    if (!S) return;
    var sb = G.world.scoreBall;
    // touches still waiting to be sure: one on the ball that just went in for the same side saved nothing - unless
    // the scorers had to win that ball back first (the keeper parried it, a rebound or a new shot went in: the first
    // shot was saved). A touch before the OTHER side scored, or on the other ball (two balls), kept its ball out.
    S.cand.forEach(function (c) { if (c.att !== team || c.bi !== sb || wonBack(c)) addSave(c); });
    S.cand = []; S.threat = [null, null];
    endShots(S, team, sb);
    // a flight still going: the scorers' one on the ball that went in went in (no miss); any other one is over now,
    // and may have been a near miss (v4.6.3: off the bar, flying back untouched all the way into the other goal - the
    // moon, the giant ball - it was dropped with the point)
    for (var fi = 0; fi < 2; fi++) if (S.flight[fi] && !(S.flight[fi].team === team && fi === sb)) endFlight(G.world, S, fi);
    S.flight = [null, null]; S.ended = [null, null];
    // a 'near miss' of the side that has just scored was the start of this point (it went in in the end): not a miss -
    // unless the other side had that ball in between and the scorers won it back (v4.6.3: the bar, the keeper clears
    // it, a goal from a new attack: the near miss was a chance of its own)
    var same = function (m) { return m.team === team && m.bi === sb && !m.won; };
    S.miss.forEach(function (m) { if (!same(m)) fileMiss(m); });
    S.miss = [];
    // (v4.6.3) one of them already filed - the ball went in after all, a while later (off the bar, down, back up and
    // in) - is taken back: from the match's stats, and from the highlight (its mark goes out of the clip it is in)
    var drop = S.mlog.filter(same);
    drop.forEach(function (m) { if (m.counted) { m.counted = false; if (G.ts && m.by >= 0) G.ts.miss[m.by]--; } });
    G.missDrop = drop.map(function (m) { return m.at; });
    if (G.hlm && drop.length) unfileMisses(team, G.missDrop);
    // the same side conceded soon after its saves: a save after which the scorers never touched that ball again (it
    // went in off him, or off his side) saved nothing at all. One they had to win the ball back after (a header over
    // the bar, then the rebound knocked in) was a real save: it stays, and the goal's clip shows it (video 4).
    var g = S.group;
    if (g && team >= 0 && g.def === 1 - team && G.world.time - g.last < SAVE_CHAIN) g.saves = g.saves.filter(function (s) {
      if (s.bi !== sb || wonBack(s)) return true;
      statAdd(s.by, 'saves', -1); if (G.dbg) G.dbg.push({ r: 'save-x', t: G.world.time, round: G.round, by: s.by });
      return false;
    });
    if (g) closeGroup(g.saves.length > 0);
    // the same for blocks: one after which the ball went in (within 3 s) untouched by the scorers stopped nothing
    if (team >= 0) S.blocks.forEach(function (s) {
      if (s.def !== 1 - team || s.bi !== sb || G.world.time - s.t >= SAVE_CHAIN || wonBack(s)) return;
      statAdd(s.by, 'blocks', -1); if (G.dbg) G.dbg.push({ r: 'block-x', t: G.world.time, round: G.round, by: s.by });
    });
    G.hlw = null;
  }
  // (v4.6.3) the near-miss marks of `team` at the times `at` taken out of this round's clips: a clip left with nothing
  // goes, one still holding a save or another near miss is filed again as what it is now
  function unfileMisses(team, at) {
    [G.hlm.clips, G.hlm.singles, G.hlm.misses].forEach(function (list) {
      for (var i = list.length - 1; i >= 0; i--) {
        var c = list[i];
        if (c.round !== G.round) continue;
        var keep = c.marks.filter(function (k) { return !(k.kind === 'miss' && k.team === team && at.some(function (t) { return Math.abs(t - (c.t + k.t)) < 0.01; })); });
        if (keep.length === c.marks.length) continue;
        list.splice(i, 1);
        c.marks = keep;
        if (keep.some(function (k) { return k.kind === 'save' || k.kind === 'miss'; })) fileClip(c);
      }
    });
  }
  // the attackers touched the saved ball again after the save (a rebound, a new shot)
  function wonBack(s) { var b = G.world.balls[s.bi]; return !!b && b.touchT[1 - s.def] > s.t + 1e-6; }
  function finishHighlights() {
    if (G.hlw) {
      // (v4.6) the match ending while a save / block was still waiting to be sure: one that already stands (someone
      // else touched the ball since, or the attackers won it back) counts; it used to be lost if the time ran out
      // in those last 0.25 s
      G.hlw.cand.forEach(function (c) { if (c.other || wonBack(c)) addSave(c); });
      G.hlw.cand = [];
      endShots(G.hlw, -1, -1);
      endFlight(G.world, G.hlw, 0); endFlight(G.world, G.hlw, 1);
      G.hlw.miss.forEach(function (m) { fileMiss(m); });
      closeGroup(true); G.hlw = null;
    }
    var H = G.hlm;
    G.hlm = null;
    if (!H) return null;
    var singles = H.singles.slice().sort(function (a, b) { return b.danger - a.danger; });
    var misses = H.misses.slice().sort(function (a, b) { return b.beauty - a.beauty; }); // best miss first
    var clips = H.clips.concat(singles.slice(0, singles.length ? Math.max(1, Math.round(singles.length / 3)) : 0),
      misses.slice(0, Math.ceil(misses.length * MISS_SHARE)));
    clips.sort(function (a, b) { return a.round - b.round || a.t - b.t; });
    return clips.length ? clips : null;
  }
  function scorerName(team, credit) {
    if (G.mode === 'ffa') return credit >= 0 ? slotName(credit) : '';
    if (G.mode === 'team4') return sideNames()[team];
    if (soloish(G.mode)) return team === G.me ? nameOf(0) : botLabel();
    return slotName(team);
  }
  function playerNames(by) {
    var out = [];
    by.forEach(function (id) { var n = id >= 0 ? whoName(id) : '🛡️'; if (out.indexOf(n) < 0) out.push(n); });
    return out.join(' + ');
  }

  // ---------- the sides' stats of a match: possession, territory, shots, near misses, clearances ----------
  // Counted on every physics step of play (not while a point is celebrated or replayed), for each ball (two balls:
  // both). Per body; shown per side (2 players / vs bot / 2 vs 2) or per player (4 alone).
  //  - possession: the ball belongs to whoever touched it last (before the first touch of a round, to nobody)
  //  - territory: the ball in the half of the pitch a side attacks
  //  - shots (goals, hoops, posts): a touch starts a flight, followed until the next touch (the same player touching
  //    again less than SHOT_GAP s after his last touch, nobody else in between, is the same flight: a dribble, a ball
  //    held against him), SHOT_LOOK s after his last touch, the ball resting on the ground, or a point. It is a shot
  //    ON TARGET if it went in for his side, or - from outside the third of the pitch at his own end - the ball on its
  //    own would have gone in at any moment of it (as the saves see it: within SAVE_LOOK s); OFF TARGET if not, from
  //    outside his own third too, kicked at SHOT_SPEED or more (its pace in the first
  //    0.15 s after a touch of his) and coming within shotNear of counting while heading for the goal (E.scoreGap,
  //    as the near misses measure it, from 0.1 s after his last touch); OFF THE WOODWORK too if it hit the frame of
  //    the goal it attacks (frameHit: the bar over the goal mouth, the ring or the board, a post) and did not go in.
  //    Into his own goal: no shot.
  //  - near misses: the near misses the highlight finds (fileMiss), all of them
  //  - clearances (goals, hoops, posts): a flight from a touch in the third of the pitch at his own end that did not go
  //    in, the ball not going into his own goal just before that touch (that is a save / block or nothing), kicked
  //    at CLEAR_SPEED or more, and taken CLEAR_DIST px or more further from his own end before the flight is over
  //    (even all the way to the other goal: from there that is a clearance, not a shot)
  // (players' blocks: with the saves - endThreat)
  var SHOT_SPEED = 450, SHOT_GAP = 0.5, SHOT_LOOK = 2.5, CLEAR_SPEED = 500, CLEAR_DIST = 400, CLEAR_ZONE = W / 3, CLEAR_OPP_T = 2.0, BLOCK_PACE = 150, BLOCK_GAP = 0.06;
  var SHOT_TYPES = { goal: 1, hoop: 1, posts: 1 };
  // how close (px, as E.scoreGap measures) a hard kick at the goal has to come to be a shot off target: three
  // quarters of the goal's height over the bar, a ring's width off the ring, three quarters of the bar's height
  function shotNear(A) {
    return A.type === 'goal' ? 0.75 * (GROUND - A.goalTop) : A.type === 'hoop' ? A.rimFront - A.boardX : A.type === 'posts' ? 0.75 * (GROUND - A.barY) : 0;
  }
  function newTeamStats() { var z = function () { return [0, 0, 0, 0]; }; return { poss: z(), terr: [0, 0], on: z(), off: z(), wood: z(), miss: z(), clear: z(), shotRounds: 0 }; }
  function statsStep(w) {
    var T = G.ts, S = G.hlw, A = w.arena, shots = !!(S && SHOT_TYPES[A.type]);
    for (var bi = 0; bi < w.balls.length && bi < 2; bi++) {
      var b = w.balls[bi];
      if (b.lastPid >= 0 && b.lastPid < 4) T.poss[b.lastPid] += DT;
      if (b.x > W / 2) T.terr[0] += DT; else if (b.x < W / 2) T.terr[1] += DT;
      if (shots) followShot(w, S, bi, b);
      if (S) S.preVx[bi] = b.vx;
    }
  }
  // this step, did ball b hit the frame of the goal team D attacks: the bar over the goal mouth (not the roof of the
  // goal behind it), the ring or the board (not the pole or the arm under it), a post (`bar`: near its top, where the
  // bar is - a near miss; a kick low into the post is nowhere near)
  function frameHit(w, b, D, bar) {
    var A = w.arena, R = A.P.ballR, ev = w.events;
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.t !== 'post' || (D === 0 ? e.x < W / 2 : e.x > W / 2) || Math.hypot(e.x - b.x, e.y - b.y) > R + 14) continue;
      var h = hitPoint(A, b, e), x = D === 0 ? W - h.x : h.x; // (from the end of the goal it attacks)
      if (A.type === 'goal' ? Math.abs(x - A.goalD) <= 24 : A.type === 'hoop' ? x >= A.boardX - 3 && h.y <= A.rimY + 50 : A.type === 'posts' && (!bar || h.y <= A.barY + R)) return true;
    }
    return false;
  }
  // (v4.6.3) where on the frame the ball met it: the event's point is the frame's point nearest to where the step took
  // the ball (into it), and a fast ball goes on past the touch within the step (dropping onto the top of a post at 900,
  // 7 px further down it - no longer at its top). The touch: the gap from where the ball was at the start of the step,
  // closing at the speed it hit with.
  function hitPoint(A, b, e) {
    var s = null, best = 1, q = [0, 0];
    A.segs.forEach(function (g) { segPoint(g, e.x, e.y, q); var d = Math.hypot(q[0] - e.x, q[1] - e.y); if (d < best) { best = d; s = g; } });
    if (!s || !(e.v > 0)) return e;
    segPoint(s, b.prevX, b.prevY, q);
    var u = Math.max(0, Math.min(1, (Math.hypot(b.prevX - q[0], b.prevY - q[1]) - A.P.ballR - s.r) / (e.v * DT)));
    return { x: q[0] + u * (e.x - q[0]), y: q[1] + u * (e.y - q[1]) };
  }
  // (v4.6.3) the ball touching that frame by the geometry alone - a graze too soft to bounce off it with a sound (the
  // engine's event needs 150 into it: one skimming the top of the bar went unseen), or one a fast ball clips half
  // way through a step: its centre at most a hair (1 px) further from the frame than touching, at the end of the step
  // or half way through it, where the frame counts (as frameHit)
  function frameTouch(A, b, D) {
    var R = A.P.ballR, segs = A.segs, q = [0, 0];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (s.obj || (D === 0 ? Math.max(s.x1, s.x2) < W / 2 : Math.min(s.x1, s.x2) > W / 2)) continue;
      for (var k = 0; k < 2; k++) {
        var px = k ? (b.prevX + b.x) / 2 : b.x, py = k ? (b.prevY + b.y) / 2 : b.y;
        segPoint(s, px, py, q);
        if (Math.hypot(px - q[0], py - q[1]) > R + s.r + 1) continue;
        var x = D === 0 ? W - q[0] : q[0];
        if (A.type === 'goal' ? Math.abs(x - A.goalD) <= 24 : A.type === 'posts' && q[1] <= A.barY + R) return true;
      }
    }
    return false;
  }
  function segPoint(s, px, py, out) {
    var dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy, t = l2 > 0 ? ((px - s.x1) * dx + (py - s.y1) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    out[0] = s.x1 + dx * t; out[1] = s.y1 + dy * t;
  }
  function followShot(w, S, bi, b) {
    var A = w.arena, f = S.sf[bi], last = Math.max(b.touchT[0], b.touchT[1]);
    if (f && last > f.last + 1e-9) {
      // touched again: the same player again soon - the same flight goes on; anybody else, or later - it is over
      if (b.lastPid === f.by && b.touchT[1 - f.team] <= f.last + 1e-9 && last - f.last < SHOT_GAP) f.last = last;
      else { endShot(S, f, -1); f = S.sf[bi] = null; }
    }
    if (!f) {
      if (b.lastTeam < 0 || b.lastPid < 0 || last < 0 || w.time - last > 0.03) return; // (a flight starts right at a touch)
      var oppT = b.touchT[1 - b.lastTeam], inVx = S.preVx[bi];
      var towardOwn = (b.lastTeam === 0 ? -inVx : inVx) > 50 || S.futPrev[bi] === 1 - b.lastTeam;
      var underAtt = oppT >= 0 && last - oppT <= CLEAR_OPP_T && towardOwn;
      f = S.sf[bi] = { bi: bi, team: b.lastTeam, by: b.lastPid, last: last, x0: b.x, danger: S.futPrev[bi] === 1 - b.lastTeam, underAtt: underAtt, sp: 0, on: false, gap: Infinity, post: false, far: 0, maxX: b.lastTeam === 0 ? b.x : W - b.x };
    }
    var D = f.team, age = w.time - f.last, sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (age <= 0.15) f.sp = Math.max(f.sp, sp);
    if (S.futNow[bi] === D) f.on = true;
    if (frameHit(w, b, D)) f.post = true;
    if (age >= MISS_FROM && (A.type === 'hoop' || (D === 1 ? -b.vx : b.vx) > 100)) f.gap = Math.min(f.gap, E.scoreGap(A, b, D));
    f.far = Math.max(f.far, (D === 0 ? b.x - f.x0 : f.x0 - b.x));
    f.maxX = Math.max(f.maxX, D === 0 ? b.x : W - b.x);
    if (age > SHOT_LOOK || (b.touchGround && sp < 20)) { endShot(S, f, -1); S.sf[bi] = null; }
  }
  // a flight is over (goal: the side the ball just scored for, or -1)
  function endShot(S, f, goal) {
    var T = G.ts, A = G.world.arena, D = f.team;
    if (!T || goal === 1 - D) return; // (into his own goal: no shot, no clearance)
    // (from the third of the pitch at his own end a kick is a clearance, not a shot - unless it went in)
    var x0 = D === 0 ? f.x0 : W - f.x0, deep = x0 <= CLEAR_ZONE;
    var on = goal === D || (f.on && !deep), off = !on && !deep && f.sp >= SHOT_SPEED && f.gap <= shotNear(A);
    if (G.dbg) G.dbg.push({ r: on ? 'shot-on' : (off ? 'shot-off' : 'flight'), t: f.last, round: G.round, by: f.by, wood: f.post && goal !== D });
    if (on) { T.on[f.by]++; statAdd(f.by, 'shots'); } // (the players' table: shots on target)
    else if (off) T.off[f.by]++;
    if ((on || off) && f.post && goal !== D) T.wood[f.by]++;
    // clearance: from own third, while under attack (opponent touched <= 2s ago toward our goal), kicked hard across halfway
    if (goal !== D && deep && f.underAtt && f.sp >= CLEAR_SPEED && f.far >= CLEAR_DIST && f.maxX > W / 2) {
      T.clear[f.by]++; statAdd(f.by, 'clears');
      if (G.dbg) G.dbg.push({ r: 'clear', t: f.last, round: G.round, by: f.by });
      fullRecEvent('clear', { by: f.by, team: D, bi: f.bi, t: f.last });
    }
  }
  // every flight is over (a point for `team` with ball `sb`, or the round / match ends: -1)
  function endShots(S, team, sb) {
    for (var bi = 0; bi < 2; bi++) if (S.sf[bi]) { endShot(S, S.sf[bi], bi === sb ? team : -1); S.sf[bi] = null; }
  }
  // the sides' stats as shown: per side (2 players, vs bot, 2 vs 2) or per player (4 alone); possession and
  // territory as shares of the time (territory not with 4 alone: two rivals attack the same goal there)
  function teamStats() {
    var T = G.ts;
    if (!T) return null;
    var ffa = G.mode === 'ffa', n = ffa ? 4 : 2, out = [], pt = 0, tt = T.terr[0] + T.terr[1], k;
    for (k = 0; k < n; k++) out.push({ poss: 0, terr: null, shots: 0, on: 0, wood: 0, miss: 0, clear: 0 });
    for (var id = 0; id < 4; id++) {
      var o = out[ffa ? id : slotTeam(id)];
      o.poss += T.poss[id]; pt += T.poss[id];
      o.shots += T.on[id] + T.off[id]; o.on += T.on[id]; o.wood += T.wood[id]; o.miss += T.miss[id]; o.clear += T.clear[id];
    }
    var poss = shares(out.map(function (o) { return o.poss; }));
    out.forEach(function (o, k) { o.poss = poss[k]; });
    if (!ffa) { var terr = shares(T.terr); out[0].terr = terr[0]; out[1].terr = terr[1]; }
    return { list: out, shots: T.shotRounds > 0, timed: pt > 0 };
  }
  // whole percentages that add up to 100 (largest remainders); all 0 when there was nothing to share
  function shares(v) {
    var sum = v.reduce(function (a, x) { return a + x; }, 0);
    if (!(sum > 0)) return v.map(function () { return 0; });
    var raw = v.map(function (x) { return 100 * x / sum; }), out = raw.map(Math.floor), left = 100 - out.reduce(function (a, x) { return a + x; }, 0);
    raw.map(function (x, i) { return [x - Math.floor(x), i]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, left).forEach(function (q) { out[q[1]]++; });
    return out;
  }

  // ---------- player stats of a match, rating and MVP ----------
  // "player" = a person: each side in 2-player and bot matches (one button moves both bodies), each slot with 4 players
  function personOf(id) { return is4(G.mode) ? id : slotTeam(id); }
  // (a bot by its level; two bots of the same level with 4 players also by their slot)
  function personName(i) {
    if (!is4(G.mode)) return G.mode === 'bot' ? (i === G.me ? nameOf(0) : botLabel()) : slotName(i);
    return G.bots[i] ? botLabel(i) + (G.bots.filter(Boolean).length > 1 ? ' · P' + (i + 1) : '') : nameOf(i);
  }
  function newStats() {
    var out = [];
    for (var i = 0; i < (is4(G.mode) ? 4 : 2); i++) out.push({ goals: 0, saves: 0, blocks: 0, clears: 0, shots: 0, touches: 0, own: 0 });
    return out;
  }
  function statAdd(id, key, n) { if (G.ps && id >= 0 && id < 4) G.ps[personOf(id)][key] += n || 1; }
  // touches: kicks, headers and body hits; a player keeping the ball against him counts once
  function countTouches(w) {
    for (var i = 0; i < w.events.length; i++) {
      var e = w.events[i];
      if ((e.t !== 'kick' && e.t !== 'head' && e.t !== 'body') || !(e.id >= 0)) continue;
      if (w.time - G.psT[e.id] > 0.25) statAdd(e.id, 'touches');
      G.psT[e.id] = w.time;
    }
  }
  // 6.0 for an ordinary match. The result and the score margin weigh most (losing 1–6 ends far under 6),
  // then goals, saves, shots on target and touches; own goals cost a lot. Range 3.0–10.0.
  // (v4.6) the rating no longer adds up what a player did (a long match gave everybody 9-10): it weighs
  // - what he did per minute of the match (goals, saves, blocks, shots), levelling off for a very busy one;
  // - his share of the match: of all its goals, and of the goals he could have stopped (saved / saved + let in);
  // - own goals, per minute and as a share of all the goals;
  // - the result and how clear it was: the margin against all the goals of the match (17-6 is a heavy defeat).
  // - (v4.6.1) how his side played the match: its shots on target against the other side's, and the time the ball
  //   was in the other side's half - a side that pinned the other back and shot 36 times to 15 played well even if a
  //   couple of own goals lost it the match by one (it was rated 5.4 against the winner's 7.0, now 6.7 against 6.3);
  //   own goals and a narrow defeat cost less than they did.
  // - (v4.6.2) his goals against the goals of the players he played against (on average): 11 goals to the bot's 4 is
  //   worth a lot more than "a share of the match"; a pile of shots counts for less (they are only shots - the goals
  //   say what came of them), the ball in the other half for a little more. A side winning 11-7 with 11 goals was
  //   rated 6.7 against the bot's 6.8 (the bot had shot 83 times on target to 37 and scored 4): now 7.6 against 6.1,
  //   while losing 5-6 with the same goals as the winner having dominated stays above the winner.
  // m: { mins: match length, total: all the goals of the match, against: the goals his side let in, n: players rated,
  //      on / oppOn: shots on target of his side / of the other side (4 alone: his / the others' on average),
  //      terr: share of the time the ball was in the other side's half (0-1; null: 4 alone),
  //      oppG: goals scored by the players he played against, on average (no own goals; none given: from against) }
  // (ratings already in the history keep the number they were given)
  function rate(st, result, margin, m) {
    var mins = Math.max(1, m.mins), T = Math.max(4, m.total), n2 = m.n / 2;
    var g = st.goals || 0, s = st.saves || 0, b = st.blocks || 0, c = st.clears || 0, sh = st.shots || 0, o = st.own || 0;
    var per = 0.85 * Math.tanh((g + 0.55 * s + 0.25 * b + 0.15 * c + 0.06 * sh) / mins * n2 / 1.7);
    var share = 0.85 * (g * n2 - 0.45 * m.total) / T;
    var og = m.oppG !== undefined && m.oppG !== null ? m.oppG : Math.max(0, (m.against - o) / n2);
    var edge = 1.45 * (g - og) / Math.max(4, g + og);
    var stop = s + 0.4 * b + 0.2 * c, keep = 1.75 * (stop / Math.max(1, stop + m.against / n2) - 0.3);
    var saveBonus = 0.3 * Math.tanh((s / mins) * n2 / 1.5);
    var own = o * (0.7 / mins + 0.7 * n2 / T);
    var res = (result > 0 ? 0.32 : 0) + 1.05 * Math.max(-1, Math.min(1, margin / T));
    var on = m.on || 0, opp = m.oppOn || 0;
    var pOn = m.pOn !== undefined && m.pOn !== null ? m.pOn : on / n2;
    var pOpp = m.pOppOn !== undefined && m.pOppOn !== null ? m.pOppOn : opp / n2;
    var shotDom = n2 > 1
      ? 0.7 * (pOn - pOpp) / Math.max(8, pOn + pOpp)
      : 0.55 * (on - opp) / Math.max(12, on + opp);
    var dom = shotDom + (m.terr === null || m.terr === undefined ? 0 : 1.35 * (m.terr - 0.5));
    var d = per + share + edge + keep + saveBonus - own + res + dom - 0.68;
    var r = d >= 0 ? 6 + 4 * Math.tanh(d / 3.9) : 6 + 3 * Math.tanh(d / 4.1);
    return Math.round(Math.max(3, Math.min(10, r)) * 10) / 10;
  }
  // the match as rate() looks at it, for player (slot) i
  function rateMatch(i) {
    var s = G.score, tot, against;
    if (G.mode === 'ffa') { tot = s[0] + s[1] + s[2] + s[3]; against = tot - s[i]; }
    else if (G.mode === 'team4') { tot = s[0] + s[2]; against = slotTeam(i) === 0 ? s[2] : s[0]; }
    else { tot = s[0] + s[1]; against = s[1 - i]; }
    // (v4.6.1) how his side played: shots on target against the other side's, the ball in the other half
    var T = G.ts, on = 0, opp = 0, terr = null, id, og = 0, k = 0;
    // (v4.6.2) the goals of the players he played against, on average
    for (id = 0; id < G.ps.length; id++) {
      if (G.mode === 'team4' ? slotTeam(id) === slotTeam(i) : id === i) continue;
      og += G.ps[id].goals; k++;
    }
    og = k ? og / k : 0;
    if (T) {
      if (G.mode === 'ffa') { for (id = 0; id < 4; id++) if (id === i) on += T.on[id]; else opp += T.on[id] / 3; }
      else {
        var me = G.mode === 'team4' ? slotTeam(i) : i, tt = T.terr[0] + T.terr[1];
        for (id = 0; id < 4; id++) if (slotTeam(id) === me) on += T.on[id]; else opp += T.on[id];
        if (tt > 0) terr = T.terr[me] / tt;
      }
    }
    var pOn = null, pOppOn = null;
    if (T && G.mode === 'team4') { pOn = T.on[i]; pOppOn = opp / 2; }
    return { mins: (G.matchT || 0) / 60, total: tot, against: against, n: G.ps.length, on: on, oppOn: opp, pOn: pOn, pOppOn: pOppOn, terr: terr, oppG: og };
  }
  // own (side's) score minus the opponent's; with 4 separate players, minus the best of the others
  function marginOf(i) {
    var s = G.score;
    if (G.mode === 'ffa') { var best = -1e9; for (var j = 0; j < 4; j++) if (j !== i) best = Math.max(best, s[j]); return s[i] - best; }
    if (G.mode === 'team4') return slotTeam(i) === 0 ? s[0] - s[2] : s[2] - s[0];
    return i === 0 ? s[0] - s[1] : s[1] - s[0];
  }
  // winner: as matchWinner() gives it (side, or slot with 4 players)
  function matchStats(winner, draw) {
    if (!G.ps) return null;
    var list = G.ps.map(function (st, i) {
      var won = G.mode === 'team4' ? slotTeam(i) === slotTeam(winner) : i === winner;
      return { n: personName(i), g: st.goals, s: st.saves, b: st.blocks, c: st.clears || 0, sh: st.shots, t: st.touches, o: st.own, r: rate(st, draw ? 0 : (won ? 1 : -1), marginOf(i), rateMatch(i)), win: !draw && won };
    });
    var mvp = 0;
    list.forEach(function (x, i) {
      var m = list[mvp];
      if (x.r > m.r || (x.r === m.r && (x.g > m.g || (x.g === m.g && (x.s > m.s || (x.s === m.s && x.win && !m.win)))))) mvp = i;
    });
    return { list: list, mvp: mvp };
  }
  function fmtRating(r) { return r.toFixed(1).replace('.', ','); }
  // the sides' stats (end of match screen and history): possession and territory as bars in the sides' colours, then
  // shots (on target), off the woodwork, near misses, clearances; with 4 alone, a column per player
  // (r: a match of the history, in its own colours and names)
  function teamPanel(ts, mode, r) {
    var L = ts.list, n = L.length, four = n > 2, box = el('div', 'tstats' + (four ? ' four' : ''));
    var side = function (k) {
      if (four) return rowCol(mode, k, r);
      if (mode === 'team4') return r ? (r.side ? r.side[k] : DEF_TEAM[k]) : teamCol(k);
      return r ? (r.side ? r.side[k] : DEF_TEAM[k]) : teamCol(k);
    };
    var names = r ? histNames(r, n) : (four ? [0, 1, 2, 3].map(shortName) : sideNames());
    box.appendChild(el('div', 'th', '📊 Thống kê trận'));
    // two sides: rows of  value | what | value, possession and territory as bars; four players: one grid, a column each
    var grid = four ? el('div', 'tgrid') : null;
    var cell = function (parent, cls, txt, c) { var e = el('span', cls, txt); if (c) e.style.color = textCol(c); parent.appendChild(e); return e; };
    if (four) { cell(grid, 'tl', ''); names.forEach(function (nm, k) { cell(grid, 'tv tn', nm, side(k)); }); }
    else { var head = el('div', 'trow names'); cell(head, 'tv', names[0], side(0)); cell(head, 'tl', ''); cell(head, 'tv', names[1], side(1)); box.appendChild(head); }
    var row = function (label, f) {
      if (four) { cell(grid, 'tl', label); for (var k = 0; k < 4; k++) cell(grid, 'tv', f(L[k])); return; }
      var e = el('div', 'trow'); cell(e, 'tv', f(L[0])); cell(e, 'tl', label); cell(e, 'tv', f(L[1])); box.appendChild(e);
    };
    var bar = function (label, key) {
      if (!ts.timed || L.some(function (o) { return o[key] === null; })) return;
      if (four) { row(label, function (o) { return o[key] + '%'; }); return; }
      box.appendChild(el('div', 'tlab', label));
      var b = el('div', 'tbar');
      [0, 1].forEach(function (k) {
        var seg = el('span', 'tseg', L[k][key] + '%'), c = side(k);
        seg.style.flexGrow = Math.max(L[k][key], 12); seg.style.background = c.main; seg.style.color = lum(c.main) > 0.62 ? INK : '#ffffff';
        b.appendChild(seg);
      });
      box.appendChild(b);
    };
    bar('Kiểm soát bóng', 'poss');
    bar('Bóng ở phần sân đối phương', 'terr');
    if (ts.shots) {
      row('Sút (trúng đích)', function (o) { return o.shots + ' (' + o.on + ')'; });
      row('Trúng cột / xà', function (o) { return String(o.wood); });
      row('Suýt vào', function (o) { return String(o.miss); });
      row('Phá bóng', function (o) { return String(o.clear); });
    }
    if (grid) box.appendChild(grid);
    return box;
  }
  // a player in a narrow column (4 alone): a bot by its place ("🤖 P2"), his colour tells the rest
  function shortName(i) { return G.bots[i] ? '🤖 P' + (i + 1) : nameOf(i); }
  // the names of a history match's sides (or players with 4 alone)
  function histNames(r, n) {
    if (n > 2) return [0, 1, 2, 3].map(function (i) { return r.bots && r.bots[i] ? '🤖 P' + (i + 1) : histName(r, i); });
    if (r.mode === 'team4') return [histSide(r, 0), histSide(r, 2)];
    if (r.mode === 'bot') { var bot = histBot(r); return r.me ? [bot, (r.names || [])[0]] : [(r.names || [])[0], bot]; }
    return [histName(r, 0), histName(r, 1)];
  }
  // the table of a match's player stats (end of match screen and history)
  // (r: a match of the history, with the colours it was played in)
  function statsTable(ms, mode, r) {
    var box = el('div', 'pstats'), own = ms.list.some(function (x) { return x.o > 0; });
    var cols = [['⚽', 'g', 'Bàn thắng'], ['🧤', 's', 'Cứu thua'], ['🛑', 'b', 'Chặn bóng'], ['🧹', 'c', 'Phá bóng'], ['🎯', 'sh', 'Sút trúng đích'], ['👟', 't', 'Chạm bóng']];
    if (own) cols.push(['😬', 'o', 'Phản lưới']);
    cols.push(['⭐', 'r', 'Điểm (rating)']);
    box.style.gridTemplateColumns = 'minmax(0, 1fr) repeat(' + cols.length + ', auto)';
    box.appendChild(el('span', 'ph', ''));
    cols.forEach(function (c) { var h = el('span', 'ph', c[0]); h.title = c[2]; box.appendChild(h); });
    ms.list.forEach(function (x, i) {
      var mvp = i === ms.mvp, nm = el('span', 'pn' + (mvp ? ' mvp' : ''), (mvp ? '🏅 ' : '') + x.n);
      nm.style.color = textCol(rowCol(mode, i, r));
      box.appendChild(nm);
      cols.forEach(function (c) { box.appendChild(el('span', 'pv' + (mvp ? ' mvp' : '') + (c[1] === 'r' ? ' pr' : ''), c[1] === 'r' ? fmtRating(x.r) : String(x[c[1]] || 0))); });
    });
    var foot = el('div', 'pmvp', '🏅 MVP: ' + ms.list[ms.mvp].n + ' · ⭐ ' + fmtRating(ms.list[ms.mvp].r));
    var wrap = el('div', 'pwrap'); wrap.appendChild(box); wrap.appendChild(foot);
    return wrap;
  }

  // ---------- highlight player ----------
  var HL_SPEEDS = [1, 0.5, 0.2, 0.1];
  function fmtSpd(s) { return String(s).replace('.', ',') + '×'; }
  function hlSpdRefresh() {
    var h = G.hlp, b = $('hlSpdBtn');
    if (h && b) b.textContent = fmtSpd(HL_SPEEDS[h.spdIdx || 0]);
  }
  // from: 'over' (just after the match) or 'history'; exporting: a video of it is being recorded
  function playHighlight(hl, from, exporting) {
    G.hlp = { hl: hl, from: from, exporting: !!exporting, ci: -1, k: 0, n: 0, speed: 1, spdIdx: 0, hold: 0, c: null, f: new Float32Array(FS),
      back: { world: G.world, looks: G.looks }, elapsed: 0, total: hlDuration(hl) };
    G.looks = hl.match.looks; G.demo = false; G.shake = 0; G.excite = 0; G.crowdMood = null; G.noteT = 0;
    G.hlp.quiet = Snd.quiet; Snd.quiet = false; // the menu behind the history keeps the effects quiet; a highlight is heard
    Snd.setCrowd(false);
    G.state = 'highlight';
    loadClip(0);
    hlSpdRefresh();
    G.fade = 1; G.fadeDir = -1;
    show(null);
    if (!Meta.D.trTour) setTimeout(function () { if (G.mode === 'training' && G.state === 'play' && !trTour) startTrainTour(); }, 350);
  }
  // the crowd of the stands during a clip (for a video: written down as on / off times)
  function hlCrowd(on) {
    if (G.silent) { if (G.audioLog) G.audioLog.push({ t: G.audioClock, crowd: !!on }); return; }
    Snd.setCrowd(on);
  }
  function loadClip(ci) {
    var h = G.hlp, c = h.hl.clips[ci], w = E.createWorld(c.def ? E.normMap(c.def) : c.map, h.hl.match.settings, 1, c.mods || {});
    if (c.swap) for (var i = 0; i < 4; i++) w.players[i].role = 1 - w.players[i].role;
    if (!c.arm) for (i = 0; i < 4; i++) w.players[i].arm = false; // (kept before v4.4: the leg's angle was recorded)
    var uSpd = h.exporting ? 1 : HL_SPEEDS[h.spdIdx || 0];
    h.ci = ci; h.c = c; h.k = 0; h.n = c.frames.length / FS; h.speed = inSlow(c, 0) ? Math.min(uSpd, REPLAY_SLOW) : uSpd; h.hold = 0; h.si = 0;
    G.world = w; G.trails = [[], []]; G.flash = null; G.rwxv = null; G.parts.length = 0; G.skinFx = null; G.crowdMood = null; G.excite = 0;
    var lk = h.hl.match.looks; // (v4.6.1) a derby: the ball of that clip's round
    if (lk && Array.isArray(lk.balls) && c.round) G.looks = Object.assign({}, lk, { ball: derbyBall(lk, c.round) });
    HL.frameAt(c.frames, 0, h.f); applyFrame(w, h.f, 0, c.t);
    hlCrowd(!!w.arena.map.crowd);
    hlNavRefresh();
  }
  // the ⏮ / ⏭ buttons: the first clip goes back to its own start, the last one's ⏭ ends the highlight; (v4.6) the
  // clips in between have a third one, ↺ Xem lại, to watch that clip again
  function hlNavRefresh() {
    var h = G.hlp;
    if (!h || h.bg) return;
    var last = h.ci + 1 >= h.hl.clips.length;
    $('hlPrevBtn').textContent = h.ci > 0 ? '⏮ Pha trước' : '⏮ Xem lại';
    $('hlNextBtn').textContent = last ? 'Kết thúc ⏹' : 'Pha sau ⏭';
    $('hlAgainBtn').classList.toggle('hidden', !(h.ci > 0 && !last));
  }
  function inSlow(c, t) { for (var i = 0; i < c.slow.length; i++) if (t >= c.slow[i][0] && t <= c.slow[i][1]) return true; return false; }
  // seconds the whole highlight takes to play (for the export's progress)
  function hlDuration(hl) {
    var total = 0;
    hl.clips.forEach(function (c) {
      var len = c.frames.length / FS / HL.RATE;
      for (var t = 0; t < len; t += 0.05) total += inSlow(c, t) ? 0.05 / REPLAY_SLOW : 0.05;
      total += 1.1; // pause at the end and fades
    });
    return total;
  }
  function highlightStep(dt) {
    var h = G.hlp, c = h.c, t0 = h.k / HL.RATE;
    var uSpd = h.exporting ? 1 : HL_SPEEDS[h.spdIdx || 0];
    var wantSpd = inSlow(c, t0) ? Math.min(uSpd, REPLAY_SLOW) : uSpd;
    h.elapsed += dt;
    h.speed += (wantSpd - h.speed) * Math.min(1, dt * 8);
    h.k = Math.min(h.n - 1, h.k + dt * h.speed * HL.RATE);
    HL.frameAt(c.frames, h.k, h.f); applyFrame(G.world, h.f, 0, c.t);
    var t1 = h.k / HL.RATE, snd = c.sounds || [];
    // the sounds of the match (with their sparks and dust) as the clip reaches them
    for (; h.si < snd.length && snd[h.si][0] <= t1; h.si++) {
      var e = snd[h.si];
      eventFx({ t: e[1], v: e[2], boost: !!e[3], x: e[4], y: e[5], type: e[6] });
    }
    c.marks.forEach(function (m) { if (t0 < m.t && t1 >= m.t) hlFlash(m); });
    for (var bi = 0; bi < G.world.balls.length && bi < 2; bi++) { var tr = G.trails[bi]; tr.push(G.world.balls[bi].x, G.world.balls[bi].y); if (tr.length > 20) tr.splice(0, 2); }
    if (h.k >= h.n - 1) { h.hold += dt; if (h.hold > 0.5) hlNext(); }
    if (h.exporting && !h.bg) exportProgress(h.elapsed / h.total);
  }
  function hlFlash(m) {
    var w = G.world, c = G.hlp.c, b = w.balls[m.bi] || w.ball, col, txt;
    if (m.kind === 'save') {
      // each save in the colours of whoever made it (highlights kept by v2.5 only know the clip's first saver)
      var by = m.by !== undefined ? m.by : (c.by ? c.by[0] : -1), team = m.team !== undefined ? m.team : c.team;
      txt = w.arena.P.arm ? '✋ CHẶN BÓNG!' : '🧤 CỨU THUA!'; col = by >= 0 ? G.looks.p[by].col : teamCol(team);
      G.crowdMood = team === 0 ? { left: 'applaud', right: 'idle', t: 1.8 } : { left: 'idle', right: 'applaud', t: 1.8 };
    }
    else if (m.kind === 'zap') { txt = '⚡ SÉT!'; col = ZAP_COL; G.excite = Math.max(G.excite, 0.6); }
    else if (m.kind === 'miss') {
      txt = '😱 SUÝT VÀO!'; col = m.by >= 0 ? G.looks.p[m.by].col : teamCol(m.team);
      G.crowdMood = m.team === 0 ? { left: 'shock', right: 'relief', t: 1.8 } : { left: 'relief', right: 'shock', t: 1.8 };
    }
    else {
      txt = FLASH_WORDS[w.arena.type] || 'VÀO!'; col = G.looks.ffa && c.credit >= 0 ? G.looks.p[c.credit].col : teamCol(c.team);
      sfx('whistle'); sfx('cheer'); // as when it went in
      G.crowdMood = c.team === 0 ? { left: 'celebrate', right: 'sad', t: 2.4 } : { left: 'sad', right: 'celebrate', t: 2.4 };
      G.excite = Math.max(G.excite, 1);
      skinFxStart(w, b, c.team, c.credit); // (v4.5: the ball's own effect too)
    }
    burst(b.x, b.y, txt, col, w.arena.P.ballR);
  }
  function hlNext() { if (G.state === 'highlight' && !G.fadeDir) { G.hlp.go = null; G.fadeDir = 1; } }
  // ⏮: the clip before (the first one starts again)
  function hlPrev() { if (G.state === 'highlight' && !G.fadeDir) { G.hlp.go = Math.max(0, G.hlp.ci - 1); G.fadeDir = 1; } }
  // ↺ (v4.6): this clip again from its start
  function hlAgain() { if (G.state === 'highlight' && !G.fadeDir) { G.hlp.go = G.hlp.ci; G.fadeDir = 1; } }
  // called when the screen has faded out
  function hlAdvance() {
    var h = G.hlp, to = h.go != null ? h.go : h.ci + 1;
    h.go = null;
    if (to < h.hl.clips.length) { loadClip(to); G.fadeDir = -1; }
    else endHighlight();
  }
  function endHighlight() {
    var h = G.hlp;
    if (!h) return;
    hlCrowd(false);
    if (h.bg) { G.hlp = null; G.state = 'done'; return; } // a video made in the background: nothing on screen to restore
    Snd.quiet = h.quiet;
    G.hlp = null; G.flash = null; G.rwxv = null; G.parts.length = 0; G.trails = [[], []]; G.fadeBlack = true;
    if (h.from === 'over') { G.world = h.back.world; G.looks = h.back.looks; G.demo = false; G.state = 'over'; show('over'); }
    else { G.state = 'menu'; startDemo(); buildHistory(); show('history'); }
    G.fade = 1; G.fadeDir = -1;
    if (h.onEnd) h.onEnd();
  }
  // ✖ / back: a highlight being filmed for a video (phones without WebCodecs) stops the video too
  function closeHighlight() {
    if (G.hlp && G.hlp.exporting && G.exportJob) G.exportJob.cancel(); else endHighlight();
  }

  // the score at second t of a clip (the point counts once the ball is in), or null for highlights older than v2.9.4
  function hlScoreAt(c, t) {
    var gm = c.kind === 'goal' ? goalMark(c) : null;
    if (c.sc0 && !(gm && t >= gm.t)) return c.sc0;
    return c.sc || c.score || null;
  }
  // "Chạm 5", or the time left of the match ("⭐ BÀN VÀNG" once it has run out)
  function hlInfoAt(c, t) {
    var fmt = G.hlp.hl.match.fmt;
    if (!fmt) return '';
    if (fmt[0] === 'p') return 'Chạm ' + fmt.slice(1);
    if (!c.clk || !c.clk.length) return '';
    var left = c.clk[Math.max(0, Math.min(c.clk.length - 1, Math.round(t * HL.RATE)))];
    return left <= 0 ? '⭐ BÀN VÀNG' : '⏱ ' + fmtClock(left);
  }
  // the small scoreboard in the top bar: coloured scores (the sport between two sides) and the time / target,
  // each side's name over its score (ny = the names' row, 0 for highlights older than v3); all of it fits in `room`
  function drawHlScoreboard(c, u, cx, y, cl, t, ny, room) {
    var mode = G.hlp.hl.match.mode, names = ny ? G.hlp.hl.match.names : null, sc = hlScoreAt(cl, t), info = hlInfoAt(cl, t), pills = [], i;
    if (sc) {
      if (mode === 'ffa') for (i = 0; i < 4; i++) pills.push({ col: G.looks.p[i].col, v: sc[i], n: names && names[i] });
      else pills = [{ col: teamCol(0), v: sc[0], n: names && names[0] }, { col: teamCol(1), v: mode === 'team4' ? sc[2] : sc[1], n: names && names[1] }];
    }
    var ph = 6 * u, pw = (pills.length > 2 ? 6.5 : 8) * u, gap = u, fs = 3.4 * u, nfs = 2.8 * u, icon = pills.length === 2 ? mapInfo(cl.map, cl.def).icon : '';
    var iconW = icon ? 5 * u : 0, infoW = info ? textW(info, fs) + 2 * u : 0;
    // a name wider than its score widens its slot; too wide altogether, the names shrink (to 60 %)
    var nw = pills.map(function (p) { return p.n ? textW(p.n, nfs) + 1.5 * u : 0; });
    var fixed = pills.length * gap + iconW + infoW, slots = function () { return pills.reduce(function (a, p, k) { return a + Math.max(pw, nw[k]); }, 0); };
    if (room && fixed + slots() > room) {
      var sum = nw.reduce(function (a, b) { return a + b; }, 0), k2 = Math.max(0.6, Math.min(1, (room - fixed - pills.length * pw * 0.3) / Math.max(1, sum)));
      nfs *= k2; nw = nw.map(function (x) { return x * k2; });
    }
    var x = cx - (fixed + slots()) / 2;
    pills.forEach(function (p, k) {
      if (k === 1 && icon) { c.fillStyle = '#ffffff'; D.emoji(c, icon, x + iconW / 2 - gap / 2, y, 4 * u); x += iconW; }
      var sw = Math.max(pw, nw[k]), px = x + (sw - pw) / 2;
      if (p.n) barText(c, p.n, x + sw / 2, ny, nfs, onBlack(p.col), 'center', sw);
      D.rrect(c, px, y - ph / 2, pw, ph, 1.6 * u); c.fillStyle = p.col.main; c.fill(); c.lineWidth = Math.max(2, 0.45 * u); c.strokeStyle = '#000000'; c.stroke();
      D.textOutlined(c, String(p.v), px + pw / 2, y + 0.2 * u, 4.3 * u, '#ffffff', INK);
      x += sw + gap;
    });
    if (info) barText(c, info, x + u, y, fs, info.indexOf('⭐') === 0 ? '#ffd23f' : '#ffffff', 'left');
  }
  // the top bar of a highlight is a little taller than a replay's: the names over the score
  var HL_TOP = 13, HL_ROW = 7.6, HL_SCORE = 9.4, HL_NAMES = 4.5;
  function drawHighlightHUD(c, u, cx) {
    var v = view, h = G.hlp, cl = h.c, pad = 3 * u, named = !!(h.hl.match.names && h.hl.match.names.length);
    replayBars(c, u, HL_TOP * u);
    var ty = HL_ROW * u, by = v.ch - barTextY(u);
    // top bar: the names and the score, the time left (or the target) at this moment (the ✖ button sits at its right
    // end). (v4.7, the player's wish: no more "🎬 HIGHLIGHT 3/12" counting the clips at its left, nor the match's MVP at
    // its right - in the app and in the videos)
    var right = v.cw - pad - (h.exporting ? 0 : Math.max(30, 8 * u) + 2 * u), side = Math.max(pad, v.cw - right) + 2 * u;
    drawHlScoreboard(c, u, cx, named ? HL_SCORE * u : ty, cl, h.k / HL.RATE, named ? HL_NAMES * u : 0, v.cw - 2 * side);
    // bottom bar: speed toggle button (1× / 0,5× / 0,2× / 0,1×), slow motion, the moment itself while it flashes
    // ("CỨU THUA!", "VÀO!" - v4.6: no more line saying what the clip is under it), and the ⏮ / ↺ / ⏭ buttons at its right end
    // (a video shows the game's name there)
    var nav = $('hlNav'), sb = $('hlSpdBtn'), tw = h.exporting ? barText(c, 'BALLGAMES PHYSICS', v.cw - pad, by, 3.2 * u, '#ffffff', 'right') : (nav.offsetWidth || 40 * u) + u;
    var leftPad = h.exporting ? pad : pad + (sb && sb.offsetWidth ? sb.offsetWidth : 11 * u) + 1.5 * u;
    if (h.speed < 0.7) barText(c, SLOW_TXT, leftPad, by, 3.4 * u, '#ffd23f', 'left');
    barMiddle(c, u, by, '', v.cw - 2 * (Math.max(textW(SLOW_TXT, 3.4 * u) + leftPad, tw + pad)) - 4 * u);
  }

  // ---------- time up with the score level: draw, or golden goal? ----------
  // every human player votes; the golden goal is played when at least as many want it as want the draw
  function voters() {
    if (G.mode === 'bot') return [0];
    if (G.mode === '2p') return [0, 1].filter(function (i) { return !G.bots[i]; });
    return [0, 1, 2, 3].filter(function (i) { return !G.bots[i]; });
  }
  function voterCol(id) { return G.mode === 'ffa' ? pCol(id) : teamCol(G.mode === '2p' ? id : (G.mode === 'bot' ? G.me : slotTeam(id))); }
  function scoreHtml() {
    if (G.mode === 'ffa') return [0, 1, 2, 3].map(function (i) { return scoreSpan(pCol(i), esc(shortName(i)) + ': ' + G.score[i]); }).join(' · ');
    if (G.mode === 'team4') { var sn = sideNames(); return scoreSpan(teamCol(0), esc(sn[0]) + ' ' + G.score[0]) + ' – ' + scoreSpan(teamCol(1), G.score[2] + ' ' + esc(sn[1])); }
    if (G.mode === '2p') return scoreSpan(teamCol(0), G.score[0]) + ' – ' + scoreSpan(teamCol(1), G.score[1]);
    return scoreSpan(teamCol(0), G.score[0]) + ' – ' + scoreSpan(teamCol(1), G.score[1]);
  }
  function startVote() {
    var ids = voters(), box = $('voteRows');
    if (!ids.length) { // bots only: nobody to ask, straight on to the golden goal
      G.golden = true; G.note = '⭐ BÀN VÀNG! Ai ghi trước thắng'; G.noteT = 2.4; Snd.whistle();
      return;
    }
    G.state = 'vote'; G.votes = {}; G.voteDone = false; clearInput();
    box.innerHTML = '';
    $('voteScore').innerHTML = scoreHtml();
    $('voteHint').textContent = ids.length > 1
      ? 'Mỗi người chọn: hoà luôn, hay đá tiếp bàn thắng vàng (ai ghi trước thắng)? Nếu số người chọn bàn vàng nhiều hơn hoặc bằng số người chọn hoà thì đá tiếp.'
      : 'Bạn muốn hoà luôn, hay đá tiếp bàn thắng vàng (ai ghi trước thắng)?';
    ids.forEach(function (id) {
      var row = document.createElement('div'); row.className = 'voteRow';
      if (ids.length > 1) {
        var nm = document.createElement('span'); nm.className = 'voteName'; nm.textContent = nameOf(id); nm.style.color = textCol(voterCol(id));
        row.appendChild(nm);
      }
      [['draw', '🤝 Hoà'], ['gold', '⭐ Bàn vàng']].forEach(function (o) {
        var b = document.createElement('button'); b.className = 'btn voteBtn'; b.textContent = o[1]; b.dataset.v = o[0];
        b.addEventListener('click', function () {
          if (G.voteDone) return;
          G.votes[id] = o[0]; Snd.click();
          Array.prototype.forEach.call(row.querySelectorAll('.voteBtn'), function (x) { x.classList.toggle('on', x.dataset.v === o[0]); });
          checkVote();
        });
        row.appendChild(b);
      });
      box.appendChild(row);
    });
    $('voteTally').textContent = '';
    show('vote');
  }
  function checkVote() {
    var ids = voters(), gold = 0, draw = 0;
    ids.forEach(function (id) { if (G.votes[id] === 'gold') gold++; else if (G.votes[id] === 'draw') draw++; });
    var left = ids.length - gold - draw;
    if (ids.length > 1) $('voteTally').textContent = '⭐ Bàn vàng: ' + gold + ' · 🤝 Hoà: ' + draw + (left ? ' · còn ' + left + ' người chưa chọn' : '');
    if (left) return;
    G.voteDone = true;
    setTimeout(function () {
      if (G.state !== 'vote') return;
      if (gold >= draw) {
        G.golden = true; G.state = 'play'; show(null);
        G.note = '⭐ BÀN VÀNG! Ai ghi trước thắng'; G.noteT = 2.4; Snd.whistle();
      } else endMatch(true);
    }, ids.length > 1 ? 900 : 150);
  }

  // ---------- dialogs & small messages ----------
  var dlg = null;
  function esc(t) { return String(t).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  // buttons: [[label, value, class]]; the back button (or Esc) answers `cancel`, or does nothing when it is undefined
  function dialog(title, body, buttons, cancel) {
    return new Promise(function (res) {
      $('dlgTitle').textContent = title;
      var bd = $('dlgBody'), bt = $('dlgBtns');
      bd.innerHTML = ''; bt.innerHTML = '';
      if (typeof body === 'string') { var p = document.createElement('p'); p.textContent = body; bd.appendChild(p); }
      else if (body) bd.appendChild(body);
      function close(v) { $('dialog').classList.add('hidden'); dlg = null; res(v); }
      buttons.forEach(function (x) {
        var e = document.createElement('button'); e.className = 'btn ' + (x[2] || ''); e.textContent = x[0];
        e.addEventListener('click', function () { Snd.click(); close(x[1]); });
        bt.appendChild(e);
      });
      dlg = { close: close, cancel: cancel };
      $('dialog').classList.remove('hidden');
    });
  }
  var toastT = 0;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.add('hidden'); }, 4000);
  }
  // sizes: KB below 1 MB, then MB with one decimal (Vietnamese decimal comma)
  function fmtMB(b) { if (!b) return '0 KB'; return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB'; }

  // ---------- (v4.6.1) updates of the Android app ----------
  // When the app opens (or comes back after hours in the background) it asks GitHub for the newest release; one newer
  // than this APK is offered: "🆕 Có bản cập nhật mới!" (on the menu, once per opening) and a 🆕 button on the menu
  // all along. ⬇️ Cập nhật downloads the APK inside the app (the phone's download manager, with its notification) and
  // hands it to Android's installer, which puts it over the game (signed with the same key: everything is kept). If
  // the app cannot download it itself, the browser does. The web version (always the newest) asks nothing.
  // the game's version (kept equal to VERSION_NAME of android/version.env - a test checks it), shown on the menu; the
  // app shows the version of its APK
  var GAME_VERSION = '4.9.6';
  var UPD_API = 'https://api.github.com/repos/hungpt06013/ballgames-physics/releases/latest', UPD_APK = 'BallgamesPhysics.apk';
  var UPD_URL = 'https://github.com/hungpt06013/ballgames-physics/releases/download/';
  var upd = null, updRun = null, updAt = 0, updAsked = false; // (upd: the newer release { v, url, size, cur }; updRun: its download going on)
  function appVersion() { try { var N = window.BGNative; return N && typeof N.appVersion === 'function' ? String(N.appVersion() || '') : ''; } catch (e) { return ''; } }
  function verParts(v) { return String(v || '').replace(/^v/i, '').split('.').map(function (x) { return parseInt(x, 10) || 0; }); }
  function verNewer(a, b) {
    var x = verParts(a), y = verParts(b);
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  }
  // resolves to the newer release, false (this is the newest) or null (no answer: offline, ...); ask: offer it at once
  function checkUpdate(ask) {
    var cur = appVersion();
    if (!cur || typeof fetch !== 'function') return Promise.resolve(null);
    updAt = Date.now();
    return fetch(UPD_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (rel) {
      if (!rel || !rel.tag_name || rel.draft || rel.prerelease) return null;
      var a = (rel.assets || []).filter(function (x) { return x && x.name === UPD_APK && (!x.state || x.state === 'uploaded') && String(x.browser_download_url || '').indexOf(UPD_URL) === 0; })[0];
      if (!verNewer(rel.tag_name, cur)) { upd = null; refreshUpdBtn(); return false; }
      if (!a) return null; // (released a moment ago: its APK is still on its way up)
      upd = { v: String(rel.tag_name).replace(/^v/i, '').replace(/[^0-9A-Za-z.\-]/g, ''), url: a.browser_download_url, size: +a.size || 0, cur: cur };
      refreshUpdBtn();
      if (ask && !updAsked && G.screen === 'menu' && !dlg) askUpdate();
      return upd;
    }).catch(function () { return null; });
  }
  function refreshUpdBtn() {
    var b = $('updBtn'), app = appVersion(), v = app || GAME_VERSION;
    b.classList.toggle('hidden', !upd);
    if (upd) { b.textContent = '🆕 Cập nhật'; b.title = 'Đã có bản ' + upd.v; }
    $('menuVer').textContent = 'v' + v;
    $('menuVer').title = 'Phiên bản ' + v + (upd ? ' · đã có bản ' + upd.v : '');
    $('verTxt').textContent = 'Bạn đang dùng bản ' + v + (upd ? ' · đã có bản ' + upd.v : '');
    $('updCheck').classList.toggle('hidden', !app); // (the web version is always the newest)
  }
  function askUpdate() {
    if (!upd) return;
    updAsked = true;
    var body = el('div');
    body.appendChild(el('p', '', 'Đã có Ballgames Physics ' + upd.v + ' – bạn đang dùng bản ' + upd.cur + '.'));
    body.appendChild(el('p', 'hint', 'Trình duyệt sẽ mở link tải bản mới để bạn cài đè lên bản cũ (giữ nguyên mọi thứ: xu, đồ đã mua, lịch sử, derby, môn tự tạo…).' + (upd.size ? ' · ' + fmtMB(upd.size) : '')));
    dialog('🆕 Có bản cập nhật mới!', body, [['Để sau', false], ['🌐 Tải bản mới', true, 'green']], false).then(function (ok) { if (ok) startUpdate(); });
  }
  // (v4.9: opens the release APK in the system browser - avoids REQUEST_INSTALL_PACKAGES Play Protect flags)
  function startUpdate() {
    if (!upd) return;
    var N = window.BGNative, ok = false;
    try { ok = !!(N && typeof N.openUrl === 'function' && N.openUrl(upd.url)); } catch (e) { ok = false; }
    if (!ok) { try { ok = !!window.open(upd.url, '_blank'); } catch (e) { ok = false; } }
    toast(ok ? '⬇️ Đang mở trình duyệt tải bản ' + upd.v + ' – tải xong bấm vào để cài' : '⚠️ Chưa mở được trình duyệt – thử lại sau nhé');
  }
  $('updBtn').addEventListener('click', function () { Snd.click(); askUpdate(); });
  $('updCheck').addEventListener('click', function () {
    Snd.click();
    if (upd) { askUpdate(); return; }
    toast('🔄 Đang kiểm tra…');
    checkUpdate(false).then(function (r) {
      if (r) askUpdate();
      else toast(r === false ? '✔ Bạn đang dùng bản mới nhất (' + appVersion() + ')' : '⚠️ Chưa kiểm tra được – cần có mạng');
    });
  });
  refreshUpdBtn();

  // ---------- keeping highlights: the choice asked once, changeable in the settings ----------
  var POLICY = [['all', '💾 Lưu tất cả'], ['last', '🔢 Chỉ lưu'], ['none', '🚫 Không lưu']], policyN = 0;
  function policyBox(onChange) {
    var box = document.createElement('div'), name = 'policy' + (++policyN), cur = { mode: prefs.hlMode, keep: prefs.hlKeep }, radios = {}, num;
    box.className = 'policy';
    function changed() { if (onChange) onChange({ mode: cur.mode, keep: cur.keep }); }
    POLICY.forEach(function (o) {
      var lab = document.createElement('label'); lab.className = 'radio';
      var r = document.createElement('input'); r.type = 'radio'; r.name = name; r.value = o[0];
      radios[o[0]] = r;
      lab.appendChild(r); lab.appendChild(document.createTextNode(o[1]));
      r.addEventListener('change', function () { if (r.checked) { cur.mode = o[0]; changed(); } });
      if (o[0] === 'last') {
        num = document.createElement('input'); num.type = 'number'; num.className = 'num'; num.min = 1; num.max = 100; num.step = 1; num.inputMode = 'numeric';
        lab.appendChild(document.createTextNode(' ')); lab.appendChild(num); lab.appendChild(document.createTextNode(' trận gần nhất'));
        num.addEventListener('change', function () {
          var v = parseFloat(num.value);
          if (!isFinite(v)) { num.value = cur.keep; return; }
          cur.keep = clampNum(v, 1, 100, 1); num.value = cur.keep;
          if (!r.checked) { r.checked = true; cur.mode = 'last'; }
          changed();
        });
      }
      box.appendChild(lab);
    });
    function set(p) { cur.mode = p.mode; cur.keep = p.keep; for (var k in radios) radios[k].checked = k === p.mode; num.value = p.keep; }
    set(cur);
    return { el: box, get: function () { return { mode: cur.mode, keep: cur.keep }; }, set: set };
  }
  function askPolicy() {
    var pb = policyBox(null), body = document.createElement('div'), note = document.createElement('p');
    body.appendChild(pb.el);
    note.className = 'hint';
    note.textContent = 'Bạn có thể đổi lựa chọn này bất cứ lúc nào trong ⚙️ Cài đặt.' + (HL.isApp ? '' : ' Trên bản web, highlight được lưu trong trình duyệt này.');
    body.appendChild(note);
    return dialog('Lưu highlight các trận đấu? (mỗi trận khoảng 0,05–0,2 MB)', body, [['✔ Xong', 1, 'green']]).then(function () {
      var p = pb.get();
      prefs.hlMode = p.mode; prefs.hlKeep = p.keep; prefs.hlAsked = true; savePrefs();
    });
  }
  var setPolicy = null;
  function buildHLSettings() {
    var host = $('hlPolicy');
    host.innerHTML = '';
    setPolicy = policyBox(applyPolicy);
    host.appendChild(setPolicy.el);
    refreshUsage();
  }
  function refreshUsage() {
    var u = HL.usage();
    $('hlUsage').textContent = 'Highlight đang dùng: ' + fmtMB(u.bytes) + ' (' + u.count + ' trận)';
    $('hlClearAll').disabled = !u.count && !HL.history().length;
  }
  // a new choice in the settings: highlights it would delete are confirmed first
  function applyPolicy(p) {
    var list = HL.loose(), drop = p.mode === 'none' ? list : (p.mode === 'last' ? list.slice(p.keep) : []); // (favourites' pinned ones stay)
    function commit() {
      prefs.hlMode = p.mode; prefs.hlKeep = p.keep; prefs.hlAsked = true; savePrefs();
      return HL.enforce(p.mode === 'none' ? 0 : (p.mode === 'last' ? p.keep : Infinity)).then(refreshUsage);
    }
    if (!drop.length) { commit(); return; }
    var mb = fmtMB(drop.reduce(function (a, r) { return a + r.hl.bytes; }, 0));
    var msg = p.mode === 'none' ? 'Highlight của tất cả ' + drop.length + ' trận đã lưu (' + mb + ') sẽ bị xoá.'
      : 'Highlight của ' + drop.length + ' trận cũ nhất (' + mb + ') sẽ bị xoá, chỉ giữ ' + p.keep + ' trận gần nhất.';
    dialog('Xoá bớt highlight?', msg + ' Lịch sử trận đấu vẫn được giữ.', [['Huỷ', false], ['🗑️ Xoá', true, 'red']], false).then(function (ok) {
      if (ok) commit(); else setPolicy.set({ mode: prefs.hlMode, keep: prefs.hlKeep });
    });
  }
  $('hlClearAll').addEventListener('click', function () {
    var u = HL.usage(), body = document.createElement('div'), p = document.createElement('p'), lab = document.createElement('label'), cb = document.createElement('input');
    p.textContent = (u.count ? 'Highlight của ' + u.count + ' trận (' + fmtMB(u.bytes) + ') sẽ bị xoá.' : 'Không còn highlight nào được lưu.') + ' Video đã tải về máy không bị ảnh hưởng.';
    lab.className = 'radio'; cb.type = 'checkbox';
    lab.appendChild(cb); lab.appendChild(document.createTextNode('Xoá luôn lịch sử trận đấu'));
    body.appendChild(p); body.appendChild(lab);
    // (v4.5) the favourite matches can stay, with their highlights
    var nf = HL.favs().length, lab2 = document.createElement('label'), cb2 = document.createElement('input');
    lab2.className = 'radio'; cb2.type = 'checkbox'; cb2.checked = true;
    lab2.appendChild(cb2); lab2.appendChild(document.createTextNode('Giữ lại ' + nf + ' trận yêu thích ⭐ (cả highlight)'));
    if (nf) body.appendChild(lab2);
    dialog('🗑️ Xoá tất cả highlight?', body, [['Huỷ', false], ['🗑️ Xoá', true, 'red']], false).then(function (ok) {
      var keep = nf > 0 && cb2.checked;
      if (ok && (u.count || cb.checked)) HL.clearAll(cb.checked, keep).then(function () {
        refreshUsage(); toast((cb.checked ? 'Đã xoá highlight và lịch sử trận đấu' : 'Đã xoá tất cả highlight') + (keep ? ' (trừ trận yêu thích ⭐)' : ''));
      });
    });
  });

  // ---------- device save code (v4.7.8): export & import all bgp_* data ----------
  function fmtSaveSummary(s) {
    return '🪙 ' + s.coins + ' xu · 📜 ' + s.matches + ' trận · 🛠️ ' + s.customs + ' môn tự tạo · 🏆 ' + s.derbies + ' derby' + (s.trainBest ? ' · 🏋 Kỷ lục ' + s.trainBest : '');
  }
  function copySaveText(t, box) {
    var ok = function () { toast('✅ Đã chép mã thiết bị'); };
    var byHand = function () {
      try { box.focus(); box.select(); box.setSelectionRange(0, t.length); if (document.execCommand('copy')) { ok(); return; } } catch (e) { /* not allowed */ }
      toast('Giữ ngón tay vào ô mã để chép');
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, byHand); else byHand(); } catch (e) { byHand(); }
  }
  function downloadSaveTxt(code) {
    var d = new Date(), pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    var fname = 'ballgames-save-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.txt';
    var N = window.BGNative;
    if (N && typeof N.saveTextFile === 'function') {
      var where = '';
      try { where = String(N.saveTextFile(fname, code) || ''); } catch (e) { where = ''; }
      if (where) toast('💾 Đã lưu: ' + where);
      else toast('❌ Không lưu được file – hãy bấm 📋 Chép mã');
      return;
    }
    var blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    var isNative = !!(N && typeof N.appVersion === 'function' && N.appVersion());
    if (isNative) {
      if (navigator.share && typeof File === 'function') {
        try {
          var file = new File([blob], fname, { type: 'text/plain' });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], title: 'Ballgames Physics – Dữ liệu (' + fname + ')' }).catch(function () { /* closed */ });
            return;
          }
        } catch (e) { /* fall through */ }
      }
      toast('⚠️ Hãy cập nhật app mới nhất để lưu file .txt, hoặc bấm 📋 Chép mã');
      return;
    }
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    toast('💾 Đã tải file ' + fname);
  }
  $('saveExportBtn').addEventListener('click', function () {
    Snd.click();
    var body = document.createElement('div'); body.className = 'cuCodeBox';
    var p = document.createElement('p');
    var box = document.createElement('textarea'); box.className = 'cuCode'; box.id = 'saveCodeOut'; box.readOnly = true; box.rows = 4; box.spellcheck = false;
    box.addEventListener('focus', function () { try { box.select(); } catch (e) { /* old browsers */ } });
    var lab = document.createElement('label'); lab.className = 'radio';
    var cb = document.createElement('input'); cb.type = 'checkbox';
    lab.appendChild(cb); lab.appendChild(document.createTextNode('Bỏ lịch sử trận đấu (cho mã ngắn gọn ~100 ký tự)'));
    var acts = document.createElement('div'); acts.className = 'cuActs';
    var dl = document.createElement('button'); dl.className = 'btn blue'; dl.id = 'saveExportTxt'; dl.textContent = '💾 Tải file .txt';
    dl.addEventListener('click', function () { Snd.click(); if (box.value) downloadSaveTxt(box.value); });
    acts.appendChild(dl);
    var cp = document.createElement('button'); cp.className = 'btn green'; cp.textContent = '📋 Chép mã';
    cp.addEventListener('click', function () { Snd.click(); copySaveText(box.value, box); });
    acts.appendChild(cp);
    var sh = null;
    if (navigator.share) {
      sh = document.createElement('button'); sh.className = 'btn'; sh.textContent = '📤 Gửi';
      sh.addEventListener('click', function () { Snd.click(); try { navigator.share({ title: 'Ballgames Physics – Mã dữ liệu', text: box.value }).catch(function () { /* closed */ }); } catch (e) { copySaveText(box.value, box); } });
      acts.appendChild(sh);
    }
    var hint = document.createElement('p'); hint.className = 'hint';
    function refreshCode() {
      var skipH = cb.checked;
      Meta.encodeSave(null, { skipHistory: skipH }).then(function (code) {
        var s = Meta.summarizeSave(Meta.exportStorage(null, { skipHistory: skipH }).d);
        p.textContent = 'Trong mã có: ' + fmtSaveSummary(s) + '.';
        box.value = code;
        hint.innerHTML = 'Độ dài mã: <b>' + code.length + ' ký tự</b>.<br>📧 <b>Cách chuyển sang máy khác:</b> Bấm <b>💾 Tải file .txt</b> → mở <b>Gmail</b> tự gửi file đó cho chính mình → sang máy kia mở Gmail tải file .txt về → vào <b>⚙️ Cài đặt → 📥 Nhập mã → 📂 Chọn file .txt</b>.';
      });
    }
    cb.addEventListener('change', function () { Snd.click(); refreshCode(); });
    body.appendChild(p); body.appendChild(box);
    if (HL.history().length) body.appendChild(lab);
    body.appendChild(acts); body.appendChild(hint);
    refreshCode();
    dialog('📤 Mã dữ liệu thiết bị', body, [['Đóng', null]], null);
  });
  $('saveImportBtn').addEventListener('click', function () {
    Snd.click();
    var body = document.createElement('div'); body.className = 'cuCodeBox';
    var p = document.createElement('p'); p.textContent = 'Chọn file .txt đã tải về từ Gmail hoặc dán mã thiết bị cũ vào đây:';
    var fileIn = document.createElement('input'); fileIn.type = 'file'; fileIn.accept = '.txt,text/plain'; fileIn.className = 'hidden';
    var box = document.createElement('textarea'); box.className = 'cuCode'; box.id = 'saveCodeIn'; box.rows = 4; box.spellcheck = false; box.placeholder = 'B1z…';
    var info = document.createElement('p'); info.className = 'hint'; info.textContent = '💡 Mở Gmail trên máy này, tải file .txt bạn đã gửi về rồi bấm 📂 Chọn file .txt. ⚠️ Dữ liệu hiện tại trên máy này sẽ được thay bằng dữ liệu trong mã.';
    var err = document.createElement('div'); err.className = 'cuErr';
    var acts = document.createElement('div'); acts.className = 'cuActs';
    var pick = document.createElement('button'); pick.className = 'btn blue'; pick.id = 'saveImportFile'; pick.textContent = '📂 Chọn file .txt';
    pick.addEventListener('click', function () { Snd.click(); fileIn.click(); });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0]; fileIn.value = '';
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        box.value = String(rd.result || '').trim();
        err.textContent = '';
        box.dispatchEvent(new Event('input'));
        toast('📄 Đã đọc file ' + f.name);
      };
      rd.onerror = function () { err.textContent = 'Không đọc được file này – hãy thử chọn lại hoặc dán mã trực tiếp.'; };
      rd.readAsText(f);
    });
    var go = document.createElement('button'); go.className = 'btn green'; go.id = 'saveImportGo'; go.textContent = '📥 Khôi phục & Tải lại';
    var seq = 0;
    box.addEventListener('input', function () {
      err.textContent = '';
      var curSeq = ++seq, val = box.value.trim();
      if (!val) { info.textContent = '💡 Mở Gmail trên máy này, tải file .txt bạn đã gửi về rồi bấm 📂 Chọn file .txt. ⚠️ Dữ liệu hiện tại trên máy này sẽ được thay bằng dữ liệu trong mã.'; return; }
      Meta.decodeSave(val).then(function (d) {
        if (curSeq !== seq) return;
        if (d) info.textContent = '✔ Mã hợp lệ (' + fmtSaveSummary(Meta.summarizeSave(d)) + '). Bấm 📥 Khôi phục & Tải lại để chép sang máy này.';
        else info.textContent = '⚠️ Dữ liệu hiện tại trên máy này sẽ được thay bằng dữ liệu trong mã.';
      });
    });
    go.addEventListener('click', function () {
      Snd.click();
      var val = box.value.trim();
      if (!val) { err.textContent = 'Hãy chọn file .txt hoặc dán mã vào ô trên trước nhé.'; return; }
      Meta.decodeSave(val).then(function (d) {
        if (!d) { err.textContent = 'Mã không đúng hoặc bị thiếu – hãy kiểm tra lại file .txt hoặc chép đầy đủ cả mã (từ B1 tới hết).'; return; }
        Meta.applySave(d);
        var cls = document.querySelector('#dlgBtns .btn'); if (cls) cls.click();
        toast('✅ Đã chép dữ liệu sang máy này! Đang tải lại…');
        setTimeout(function () { try { location.reload(); } catch (e) { /* test env */ } }, 500);
      });
    });
    acts.appendChild(pick); acts.appendChild(go);
    body.appendChild(p); body.appendChild(fileIn); body.appendChild(box); body.appendChild(info); body.appendChild(err); body.appendChild(acts);
    dialog('📥 Nhập mã thiết bị', body, [['Huỷ', null]], null);
    setTimeout(function () { try { box.focus(); } catch (e) { /* no keyboard */ } }, 60);
  });

  // ---------- (v4.9.3) automatic cross-device sync (rewritten 2-way handshake + multi-slot discovery) ----------
  var pendingSyncKeys = {}, syncDialogUi = null;
  function fmtSyncStatus(info) {
    if (!info || !info.enabled) return '⚪ Chưa bật đồng bộ';
    var netTag = info.hasTurn ? (info.relay ? ' · TURN' : ' · P2P/TURN') : ' · STUN';
    if (info.status === 'connected') return '🟢 Đã kết nối (' + info.devices + ' máy)' + netTag;
    if (info.status === 'handshake') return '🟡 Đang xác nhận kết nối 2 chiều…' + netTag;
    if (info.status === 'waiting') return '🟡 Đang chờ máy kia cùng mã…' + netTag;
    if (info.status === 'connecting') return '🟡 Đang tìm & nối tới máy kia…' + (info.relay ? ' (qua TURN)' : '');
    if (info.status === 'reconnect') {
      var errMap = {
        timeout: 'hết thời gian chờ',
        'hs-timeout': 'chưa hoàn tất xác nhận 2 chiều',
        'ice-failed': 'mạng chặn kết nối (đang chuyển qua TURN)',
        nohub: 'không thấy máy cùng mã đang mở game',
        network: 'mất mạng tới máy chủ đồng bộ',
        'server-error': 'máy chủ đồng bộ tạm lỗi',
        'socket-error': 'lỗi kết nối máy chủ đồng bộ',
        closed: 'kết nối vừa bị đóng'
      };
      var reason = info.lastErr && errMap[info.lastErr] ? ' – ' + errMap[info.lastErr] : (info.lastErr ? ' – ' + info.lastErr : '');
      return '🟠 Đang kết nối lại' + (info.tries ? ' (lần ' + info.tries + ')' : '') + reason + '…';
    }
    if (info.status === 'offline') return '🔴 Thiết bị chưa hỗ trợ kết nối online';
    return '⚪ Chưa kết nối';
  }
  function updateSyncUI(info) {
    var st = $('syncStatusTxt'), nowBtn = $('syncNowBtn'), chip = $('syncBtn');
    var label = fmtSyncStatus(info);
    if (st) st.textContent = label + (info && info.enabled ? ' · Mã: ' + info.code : '');
    if (nowBtn) nowBtn.classList.toggle('hidden', !(info && info.enabled));
    if (chip) {
      chip.classList.toggle('hidden', !(info && info.enabled));
      chip.classList.toggle('ok', !!(info && info.status === 'connected'));
      chip.classList.toggle('wait', !!(info && info.enabled && info.status !== 'connected'));
      chip.textContent = info && info.status === 'connected' ? '🔄 ' + info.devices : '🔄';
      chip.title = label + (info && info.enabled ? ' · Mã ' + info.code : '');
    }
    if (syncDialogUi) syncDialogUi.refresh(info);
  }
  function applySyncedKeys(keys) {
    if (!keys || !keys.length) return;
    var has = {}; keys.forEach(function (k) { has[k] = 1; });
    if (has.bgp_customs || has.bgp_customMeta || has.bgp_customView) {
      if (ED && typeof ED.reload === 'function') ED.reload(G.screen === 'customs');
    }
    if (has.bgp_meta) Meta.reload();
    if (has.bgp_prefs || has.bgp_customs) {
      var nextP = normalizePrefs(load('prefs', {}));
      Object.keys(prefs).forEach(function (k) { delete prefs[k]; });
      Object.keys(nextP).forEach(function (k) { prefs[k] = nextP[k]; });
      Snd.musicOn = prefs.music; Snd.sfxOn = prefs.sound;
      applyTheme();
    }
    if (has.bgp_history && typeof HL.reload === 'function') HL.reload();
    if (has.bgp_derbies) {
      try { var nd = JSON.parse(localStorage.getItem(DKEY)); derbies = Array.isArray(nd) ? nd : []; } catch (e) { derbies = []; }
    }
    if (has.bgp_trainingBest) {
      var tb = load('trainingBest', {});
      trainBest = tb && typeof tb === 'object' ? tb : {};
    }
    if (has.bgp_trainingCfg && G.train) {
      var nextTc = loadTrainCfg();
      Object.keys(DEF_TRAIN_CFG).forEach(function (k) { G.train[k] = nextTc[k]; });
    }
    refreshMenu();
    if (G.screen === 'setup') refreshSetup();
    else if (G.screen === 'settings') buildSettings();
    else if (G.screen === 'shop') buildShop();
    else if (G.screen === 'profiles') buildProfiles();
    else if (G.screen === 'stats') buildStats();
    else if (G.screen === 'history') buildHistory();
    else if (G.screen === 'derby') buildDerbies();
    else if (G.screen === 'training') buildTraining();
    else if (G.screen === 'online' && !G.net && $('onName')) $('onName').textContent = myLook().name;
  }
  function canApplySyncNow() {
    return G.screen && G.screen !== 'editor' && (G.state === 'menu' || G.state === 'over');
  }
  function flushPendingSync() {
    var keys = Object.keys(pendingSyncKeys);
    if (!keys.length || !canApplySyncNow()) return;
    pendingSyncKeys = {};
    applySyncedKeys(keys);
  }
  function onSyncApply(keys) {
    if (!keys || !keys.length) return;
    if (canApplySyncNow()) {
      applySyncedKeys(keys);
      toast('🔄 Đã tự động đồng bộ từ thiết bị khác');
    } else {
      keys.forEach(function (k) { pendingSyncKeys[k] = 1; });
      toast('🔄 Đã nhận dữ liệu mới – sẽ cập nhật khi về menu');
    }
  }
  function showSyncNowToast(res) {
    if (res === 'waiting') toast('🟡 Đang chờ máy kia mở game cùng mã…');
    else if (res === 'handshake') toast('🟡 Đang xác nhận kết nối 2 chiều với máy kia…');
    else if (res === 'reconnect') toast('🔄 Đang tìm lại máy kia (kèm TURN)…');
    else if (res === 'sent') toast('🔄 Đã gửi yêu cầu đồng bộ tới máy kia');
    else toast('⚠️ Chưa bật đồng bộ');
  }
  function openSyncDialog() {
    if (!Sync) return;
    var body = el('div', 'cuCodeBox');
    var st = el('p', 'syncStatus');
    var codeBox = el('div', 'syncCode hidden');
    var actsActive = el('div', 'cuActs hidden');
    var cpBtn = el('button', 'btn green', '📋 Chép mã');
    var shBtn = navigator.share ? el('button', 'btn', '📤 Gửi') : null;
    var syncBtn = el('button', 'btn blue', '🔄 Đồng bộ ngay');
    var pushBtn = el('button', 'btn', '📤 Đẩy máy này');
    var offBtn = el('button', 'btn red', '⏹ Tắt');
    actsActive.appendChild(cpBtn);
    if (shBtn) actsActive.appendChild(shBtn);
    actsActive.appendChild(syncBtn); actsActive.appendChild(pushBtn); actsActive.appendChild(offBtn);

    var joinHint = el('p', 'hint', 'Tất cả thiết bị nhập chung 1 mã sẽ tự động xác nhận kết nối 2 chiều và đồng bộ ngay khi bạn có thay đổi (xu, đồ đã mua, trang phục, lịch sử, môn tự tạo, derby, sân tập).');
    var inRow = el('div', 'syncInRow');
    var inp = el('input', 'name'); inp.maxLength = 12; inp.autocomplete = 'off'; inp.autocapitalize = 'characters'; inp.spellcheck = false; inp.placeholder = 'Nhập mã dùng chung…';
    var joinBtn = el('button', 'btn blue', '🔗 Kết nối');
    inRow.appendChild(inp); inRow.appendChild(joinBtn);
    var keepLab = el('label', 'radio');
    var keepCb = el('input'); keepCb.type = 'checkbox';
    keepLab.appendChild(keepCb); keepLab.appendChild(document.createTextNode(' Giữ dữ liệu trên máy này thay thế các máy khác khi nối lần đầu'));
    var makeBtn = el('button', 'btn green', '➕ Tạo mã đồng bộ mới');
    var err = el('div', 'cuErr');
    var tip = el('p', 'hint', '💡 Hai máy chỉ hiện "🟢 Đã kết nối" sau khi bắt tay 2 chiều thành công, nên không còn tình trạng 1 máy báo đã kết nối còn máy kia vẫn đang nối.');

    function refresh(info) {
      info = info || Sync.info();
      st.textContent = fmtSyncStatus(info);
      codeBox.classList.toggle('hidden', !info.enabled);
      actsActive.classList.toggle('hidden', !info.enabled);
      if (info.enabled) {
        codeBox.textContent = info.code;
        if (!inp.value) inp.placeholder = 'Đổi mã khác…';
      } else {
        inp.placeholder = 'Nhập mã dùng chung…';
      }
    }
    cpBtn.addEventListener('click', function () {
      Snd.click();
      var c = Sync.code(); if (!c) return;
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c).then(function () { toast('✅ Đã chép mã đồng bộ: ' + c); }, function () { toast('Mã đồng bộ: ' + c); }); else toast('Mã đồng bộ: ' + c); } catch (e) { toast('Mã đồng bộ: ' + c); }
    });
    if (shBtn) shBtn.addEventListener('click', function () {
      Snd.click();
      var c = Sync.code(); if (!c) return;
      try { navigator.share({ title: 'Ballgames Physics – Mã đồng bộ', text: 'Mã đồng bộ Ballgames Physics: ' + c }).catch(function () { /* closed */ }); } catch (e) { toast('Mã đồng bộ: ' + c); }
    });
    syncBtn.addEventListener('click', function () { Snd.click(); showSyncNowToast(Sync.syncNow()); });
    pushBtn.addEventListener('click', function () { Snd.click(); Sync.pushAllNow(); toast('📤 Đã gửi dữ liệu máy này sang các thiết bị cùng mã'); });
    offBtn.addEventListener('click', function () { Snd.click(); Sync.disable(); err.textContent = ''; toast('⏹ Đã tắt đồng bộ tự động'); });
    joinBtn.addEventListener('click', function () {
      Snd.click();
      var c = Sync.cleanCode(inp.value);
      if (!Sync.validCode(c)) { err.textContent = 'Mã cần ít nhất 4 ký tự chữ hoặc số (VD: K7M9P2).'; return; }
      err.textContent = '';
      inp.value = '';
      Sync.enable(c, keepCb.checked ? 'local' : 'join');
      toast('🔗 Đã bật đồng bộ mã ' + c);
    });
    makeBtn.addEventListener('click', function () {
      Snd.click();
      var c = Sync.newCode();
      err.textContent = '';
      inp.value = '';
      Sync.enable(c, 'create');
      toast('✅ Đã tạo mã đồng bộ: ' + c);
    });
    body.appendChild(st); body.appendChild(codeBox); body.appendChild(actsActive);
    body.appendChild(joinHint); body.appendChild(inRow); body.appendChild(keepLab);
    body.appendChild(makeBtn); body.appendChild(err); body.appendChild(tip);
    syncDialogUi = { refresh: refresh };
    refresh(Sync.info());
    dialog('🔄 Đồng bộ tự động nhiều thiết bị', body, [['Đóng', null]], null).then(function () { syncDialogUi = null; });
  }
  $('syncOpenBtn').addEventListener('click', function () { Snd.click(); openSyncDialog(); });
  $('syncBtn').addEventListener('click', function () { Snd.click(); openSyncDialog(); });
  $('syncNowBtn').addEventListener('click', function () { Snd.click(); if (Sync) showSyncNowToast(Sync.syncNow()); });
  if (Sync) { Sync.onStatus(updateSyncUI); Sync.onApply(onSyncApply); updateSyncUI(Sync.info()); }

  // ---------- match history ----------
  var hf = { tab: '', mode: '', level: '', result: '', sport: '', sort: 'new', derby: '' }, hSel = null, hOpen = {};
  var MODE_LABEL = { '2p': '👥 2 người', bot: '🤖 Đấu bot', ffa: '🙋 4 người', team4: '🤝 2 vs 2' };
  var LEVEL_LABEL = { easy: 'Dễ', normal: 'Thường', hard: 'Khó' };
  function two(n) { return ('0' + n).slice(-2); }
  function fmtDate(ms) { var d = new Date(ms); return two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()); }
  function fmtDur(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + two(s % 60); }
  function fmtFormat(f) { return f[0] === 'p' ? '🎯 Chạm ' + f.slice(1) : '⏱ ' + String(+f.slice(1) / 60).replace('.', ',') + ' phút'; }
  function margin(r) {
    var s = r.score;
    if (r.mode === 'ffa') { var t = s.slice().sort(function (a, b) { return b - a; }); return t[0] - t[1]; }
    return Math.abs(r.mode === 'team4' ? s[0] - s[2] : s[0] - s[1]);
  }
  function filtered() {
    var list = HL.history().filter(function (r) {
      if (hf.tab === 'fav' && !r.fav) return false;
      // (v4.6.1) the derby matches: all of them, one derby's, or one derby's won by one of the two / drawn
      if (hf.tab === 'derby') {
        if (!r.derby) return false;
        var dk = hf.derby.split('|');
        if (dk[0] && r.derby.id !== dk[0]) return false;
        if (dk[1] && r.derby.w !== dk[1]) return false;
        return !hf.sport || (r.maps || []).indexOf(hf.sport) >= 0;
      }
      if (hf.mode && r.mode !== hf.mode) return false;
      if (hf.level && r.level !== hf.level && !(r.levels && r.levels.indexOf(hf.level) >= 0)) return false;
      if (hf.result === 'draw' ? !r.draw : (hf.result && r.result !== hf.result)) return false;
      return !hf.sport || (r.maps || []).indexOf(hf.sport) >= 0;
    });
    if (hf.sort === 'old') list.reverse();
    else if (hf.sort === 'margin') list.sort(function (a, b) { return margin(b) - margin(a) || b.date - a.date; });
    return list;
  }
  function hasHL(r) { return !!(r.hl && !r.hl.gone); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
  // the names a history card shows: a bot by its level (as in the match)
  function histBot(r, i) { var lv = r.levels && r.levels[i] ? r.levels[i] : r.level; return '🤖 Bot' + (lv ? ' ' + LEVEL_LABEL[lv] : ''); }
  function histName(r, i) { return r.bots && r.bots[i] && !(r.derby && i < 2) ? histBot(r, i) : (r.names || [])[i] || ''; } // (a derby: its players' names, as in the match)
  function histSide(r, a) { var x = histName(r, a), y = histName(r, a + 1); return x === y && r.bots && r.bots[a] ? x + ' ×2' : x + '+' + y; }
  // the colour of row i of a stats table: the player's own shirt with 4 players, his side's with 2 (r: a match of the
  // history, in its own colours - older ones red / blue)
  function rowCol(mode, i, r) {
    if (r) return is4(mode) ? (r.cols ? r.cols[i] : (mode === 'ffa' ? Meta.color(i) : DEF_TEAM[slotTeam(i)])) : (r.side ? r.side[i] : DEF_TEAM[i]);
    return is4(mode) ? (G.looks ? G.looks.p[i].col : pCol(i)) : teamCol(i);
  }
  function scoreLine(r) {
    var n = r.names || [], s = r.score, X = '</span>';
    var R = r.side ? '<span style="color:' + textCol(r.side[0]) + '">' : '<span class="r">', B = r.side ? '<span style="color:' + textCol(r.side[1]) + '">' : '<span class="b">';
    if (r.mode === 'ffa') return n.map(function (nm, i) { return (r.winner === i ? '<b>' : '') + esc(histName(r, i)) + ' ' + s[i] + (r.winner === i ? '</b>' : ''); }).join(' · ');
    if (r.mode === 'team4') return R + esc(histSide(r, 0)) + ' ' + s[0] + X + ' – ' + B + s[2] + ' ' + esc(histSide(r, 2)) + X;
    var left = histName(r, 0), right = histName(r, 1);
    if (r.mode === 'bot') { var bot = histBot(r); left = r.me ? bot : n[0]; right = r.me ? n[0] : bot; }
    return R + esc(left) + ' ' + s[0] + X + ' – ' + B + s[1] + ' ' + esc(right) + X;
  }
  function resultTag(r) {
    if (r.draw) return ['🤝 Hoà', 'draw'];
    if (r.mode === 'bot') return r.result === 'win' ? ['🏆 Thắng', 'win'] : ['Thua', 'loss'];
    var tn = r.mode === 'team4' ? teamName(r.winner < 2 ? 0 : 1, r) : '';
    return ['🏆 ' + (r.mode === 'team4' ? 'Đội ' + tn.charAt(0) + tn.slice(1).toLowerCase() : histName(r, r.winner)), 'win'];
  }
  function buildHistory() {
    fillSportFilter();
    segSelect('hTab', hf.tab); segSelect('hfMode', hf.mode); segSelect('hfLevel', hf.level); segSelect('hfResult', hf.result);
    $('hTabFav').textContent = '⭐ Trận yêu thích (' + HL.favs().length + ')';
    var dRecs = HL.history().filter(function (r) { return !!r.derby; }), inDerby = hf.tab === 'derby';
    $('hTabDerby').textContent = '🏆 Trận derby (' + dRecs.length + ')';
    // (v4.6.1) the derby tab: the 2-player matches of the derbies (mode, bot level and result against the bot do not
    // apply there), with a choice of one derby and of who won it
    ['hfMode', 'hfLevel', 'hfResult'].forEach(function (id) { $(id).classList.toggle('hidden', inDerby); });
    fillDerbyFilter(dRecs);
    $('hfDerby').classList.toggle('hidden', !inDerby || !dRecs.length);
    $('hfSport').value = hf.sport; $('hfSort').value = hf.sort;
    var list = filtered(), all = HL.history(), box = $('hList');
    box.innerHTML = '';
    $('hCount').textContent = list.length === all.length ? all.length + ' trận' : list.length + ' / ' + all.length + ' trận';
    $('hSelect').textContent = hSel ? '✖ Thôi chọn' : '☑️ Chọn nhiều';
    $('hSelect').classList.toggle('on', !!hSel);
    var pick = list.filter(hasHL);
    if (hSel) for (var id in hSel) if (!pick.some(function (r) { return r.id === id; })) delete hSel[id]; // filtered out or gone
    var chosen = pick.filter(function (r) { return hSel && hSel[r.id]; });
    $('hSelAll').classList.toggle('hidden', !hSel);
    $('hSelAll').textContent = chosen.length && chosen.length === pick.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả';
    $('hDelSel').classList.toggle('hidden', !hSel);
    $('hDelSel').disabled = !chosen.length;
    $('hDelSel').textContent = '🗑️ Xoá highlight đã chọn (' + chosen.length + ' trận · ' + fmtMB(chosen.reduce(function (a, r) { return a + r.hl.bytes; }, 0)) + ')';
    if (!list.length) box.appendChild(el('div', 'empty', hf.tab === 'fav' && !HL.favs().length ? 'Chưa có trận yêu thích nào. Bấm ☆ ở một trận để thêm vào đây.' :
      hf.tab === 'derby' && !dRecs.length ? 'Chưa có trận derby nào. Tạo một derby ở 🏆 Derby rồi chọn nó khi thiết lập trận 👥 2 người.' : (all.length ? 'Không có trận nào khớp bộ lọc.' : 'Chưa có trận nào. Đấu xong một trận là trận đó hiện ở đây.')));
    list.forEach(function (r) { box.appendChild(historyCard(r)); });
  }
  function historyCard(r) {
    var card = el('div', 'hcard'), has = hasHL(r), tag = resultTag(r);
    if (hSel && has) {
      var cb = el('input'); cb.type = 'checkbox'; cb.className = 'hpick'; cb.checked = !!hSel[r.id];
      cb.addEventListener('change', function () { if (cb.checked) hSel[r.id] = true; else delete hSel[r.id]; buildHistory(); });
      card.appendChild(cb);
    }
    // (v4.5) ⭐ a favourite match
    var star = el('button', 'hstar' + (r.fav ? ' on' : ''), r.fav ? '⭐' : '☆');
    star.title = r.fav ? 'Bỏ khỏi trận yêu thích' : 'Thêm vào trận yêu thích';
    star.addEventListener('click', function (e) { e.stopPropagation(); toggleFav(r, null, buildHistory); });
    card.appendChild(star);
    var main = el('div', 'hmain');
    main.appendChild(el('div', 'hmeta', fmtDate(r.date) + ' · ' + (MODE_LABEL[r.mode] || r.mode) + (r.level ? ' ' + LEVEL_LABEL[r.level] : '') + ' · ' + fmtFormat(r.fmt) +
      (r.derby ? ' · 🏆 ' + r.derby.name : '')));
    var sl = el('div', 'hscore'); sl.innerHTML = scoreLine(r) + ' <span class="htag ' + tag[1] + '">' + esc(tag[0]) + '</span>';
    main.appendChild(sl);
    var icons = (r.maps || []).map(function (m) { return mapInfo(m, r.mapInfo && r.mapInfo[m]).icon; }).join('');
    main.appendChild(el('div', 'hmeta', icons + ' · ⏱ ' + fmtDur(r.dur) + ' · ' + (r.goals || []).length + ' điểm · ' +
      (has ? '🎬 ' + r.hl.clips + ' pha · ' + fmtMB(r.hl.bytes) + (r.hl.pin ? ' · 📌 giữ lại' : '') : (r.hl ? 'không còn highlight' : 'không lưu highlight')) +
      (r.ps ? ' · 🏅 MVP ' + r.ps[r.mvp].n : '')));
    if (hOpen[r.id]) {
      if (r.ts) main.appendChild(teamPanel(r.ts, r.mode, r));
      if (r.ps) main.appendChild(statsTable({ list: r.ps, mvp: r.mvp }, r.mode, r));
      var gl = el('div', 'hgoals');
      (r.goals || []).forEach(function (g) {
        var line = el('div', '', fmtDur(g.t) + '  ' + mapInfo(g.map, r.mapInfo && r.mapInfo[g.map]).icon + ' ' + (g.who || '') + (g.sub ? ' — ' + g.sub : ''));
        line.style.color = textCol(r.mode === 'ffa' && g.credit >= 0 ? (r.cols ? r.cols[g.credit] : Meta.color(g.credit)) : (r.side ? r.side[g.team] : DEF_TEAM[g.team]));
        gl.appendChild(line);
      });
      if (!(r.goals || []).length) gl.appendChild(el('div', '', 'Không có bàn thắng.'));
      main.appendChild(gl);
    }
    main.addEventListener('click', function () { if (hOpen[r.id]) delete hOpen[r.id]; else hOpen[r.id] = true; Snd.click(); buildHistory(); });
    card.appendChild(main);
    // (v4.3.1) a custom sport of the match: 🔗 its code as it was then (a match from before v4.3.1: the sport as it is
    // now, while it is still there)
    var codes = [];
    (r.maps || []).forEach(function (id) {
      var info = r.mapInfo && r.mapInfo[id], now = E.MAP_BY_ID[id], code = info && info.code ? info.code : (now && now.custom ? E.shareCode(now.def) : '');
      if (code && ED) codes.push(['🔗 Mã ' + (info || now).icon + ((r.maps.length > 1 ? ' ' + (info || now).name : '')), function () { ED.showCode(E.readCode(code), true); }]);
    });
    var hasFull = !!(r.full && !r.full.gone);
    if ((has || hasFull || codes.length) && !hSel) {
      var acts = el('div', 'hacts');
      (hasFull ? [['🎬 Cả trận', function () { openFull(r); }]] : [])
        .concat(has ? [['🎬 Xem HL', function () { openHL(r, false); }], ['⬇️ Tải', function () { openHL(r, true); }], ['🗑️ ' + fmtMB(r.hl.bytes), function () { deleteHL([r]); }]] : [])
        .concat(codes).forEach(function (a) {
        var b = el('button', 'chip', a[0]);
        b.addEventListener('click', function (e) { e.stopPropagation(); Snd.click(); a[1](); });
        acts.appendChild(b);
      });
      card.appendChild(acts);
    }
    return card;
  }
  // ---------- (v4.5) derbies: the running rivalry of two named players (2 players only) ----------
  // { id, name, a, b: the two names, prior: { a, d, b } matches won by A / drawn / won by B before the derby was made,
  //   matches: [{ id: the history's id, date, s: [A's score, B's score], w: 'a' | 'd' | 'b', aLeft, fmt, maps, icons }] }
  var DKEY = 'bgp_derbies', setupDerby = null; // (the derby picked in the match setup: { id, aLeft })
  var derbies = (function () { try { var d = JSON.parse(localStorage.getItem(DKEY)); return Array.isArray(d) ? d : []; } catch (e) { return []; } })();
  function saveDerbies() {
    try {
      localStorage.setItem(DKEY, JSON.stringify(derbies));
      if (Sync) Sync.notify(DKEY);
    } catch (e) { /* storage unavailable */ }
  }
  function derbyById(id) { for (var i = 0; i < derbies.length; i++) if (derbies[i].id === id) return derbies[i]; return null; }
  // (v4.6.1) what one of the two (side 'a' / 'b') wears in the derby's matches, and his ball: d.look = { a: { hat, hair,
  // shirt, color, ball }, b }; a derby made before this starts from the P1 / P2 profiles and the ball in use
  function derbyLook(d, side) {
    if (!d.look) d.look = {};
    var L = d.look[side], p = Meta.profile(side === 'a' ? 0 : 1);
    if (!L || typeof L !== 'object') L = d.look[side] = { hat: p.hat, hair: p.hair, shirt: p.shirt, color: p.color, ball: Meta.D.ball };
    ['hat', 'hair', 'shirt', 'ball'].forEach(function (k) { if (!Meta.find(k, L[k])) L[k] = Meta.SHOP[k][0].id; });
    if (!Meta.COLORS[L.color]) L.color = p.color;
    return L;
  }
  // the two looks of a derby match, left side first (or null: not a derby match)
  function derbyLooksFor(c) {
    var d = c && c.derby ? derbyById(c.derby.id) : null;
    return d ? (c.derby.aLeft ? [derbyLook(d, 'a'), derbyLook(d, 'b')] : [derbyLook(d, 'b'), derbyLook(d, 'a')]) : null;
  }
  function derbyTotals(d) {
    var t = { a: d.prior.a, d: d.prior.d, b: d.prior.b };
    d.matches.forEach(function (m) { t[m.w]++; });
    t.n = t.a + t.d + t.b;
    return t;
  }
  function derbyTally(d) { var t = derbyTotals(d); return esc(d.a) + ' <b>' + t.a + ' – ' + t.d + ' – ' + t.b + '</b> ' + esc(d.b); }
  function derbyWho(d, w) { return w === 'd' ? 'Hoà' : (w === 'a' ? d.a : d.b); }
  // the run the latest matches make: "Nam thắng 3 trận liền" (none: '')
  function derbyStreak(d) {
    var m = d.matches, n = 0, w = m.length ? m[m.length - 1].w : '';
    for (var i = m.length - 1; i >= 0 && m[i].w === w; i--) n++;
    if (n < 2) return '';
    return w === 'd' ? '🤝 ' + n + ' trận hoà liền' : '🔥 ' + derbyWho(d, w) + ' thắng ' + n + ' trận liền';
  }
  // the 5 biggest wins of one of them (side 'a' / 'b'): the widest margin first, then the most scored, then the newest
  function derbyTop(d, side) {
    var k = side === 'a' ? 0 : 1;
    return d.matches.filter(function (m) { return m.w === side; }).sort(function (x, y) {
      return (y.s[k] - y.s[1 - k]) - (x.s[k] - x.s[1 - k]) || y.s[k] - x.s[k] || y.date - x.date;
    }).slice(0, 5);
  }
  function derbyScore(d, m, side) {
    var k = side === 'b' ? 1 : 0; // (the winner's score first)
    return m.s[k] + ' – ' + m.s[1 - k];
  }
  // a finished 2-player match of the derby picked in the setup goes into it (a match stopped half way never gets here)
  function derbyAdd(rec, winner, draw) {
    var c = G.cfg && G.cfg.derby, d = c && G.mode === '2p' ? derbyById(c.id) : null;
    if (!d) return null;
    var a = c.aLeft ? 0 : 1, s = [G.score[a], G.score[1 - a]];
    var m = { id: rec.id, date: rec.date, s: s, w: draw ? 'd' : (winner === a ? 'a' : 'b'), aLeft: !!c.aLeft, fmt: rec.fmt, maps: rec.maps.slice(),
      icons: rec.maps.map(function (id) { return mapInfo(id, rec.mapInfo && rec.mapInfo[id]).icon; }).join('') };
    d.matches.push(m); saveDerbies();
    rec.derby = { id: d.id, name: d.name, w: m.w };
    return d;
  }
  // the form to make a derby or change one (d: the one to change); resolves to the derby, or null
  function derbyForm(d, draft) {
    var v = draft || (d ? { name: d.name, a: d.a, b: d.b, pa: d.prior.a, pd: d.prior.d, pb: d.prior.b } : { name: '', a: '', b: '', pa: 0, pd: 0, pb: 0 });
    var body = el('div', 'dform'), inp = {};
    function field(k, label, type, max) {
      var lab = el('label', 'dfield'), sp = el('span', '', label), x = el('input', type === 'number' ? 'num' : 'name');
      x.type = type; x.value = v[k];
      if (type === 'number') { x.min = 0; x.max = 999; x.step = 1; x.inputMode = 'numeric'; } else { x.maxLength = max; x.autocomplete = 'off'; }
      lab.appendChild(sp); lab.appendChild(x); inp[k] = x;
      return lab;
    }
    body.appendChild(field('name', 'Tên derby', 'text', 30));
    var two = el('div', 'dtwo');
    two.appendChild(field('a', 'Người chơi A', 'text', 16)); two.appendChild(el('b', 'dvs', 'vs')); two.appendChild(field('b', 'Người chơi B', 'text', 16));
    body.appendChild(two);
    body.appendChild(el('p', 'hint', 'Thành tích trước derby (số trận):'));
    var pr = el('div', 'dprior');
    var fa = field('pa', 'A thắng', 'number'), fd = field('pd', 'Hoà', 'number'), fb = field('pb', 'B thắng', 'number');
    pr.appendChild(fa); pr.appendChild(fd); pr.appendChild(fb);
    body.appendChild(pr);
    function names() {
      fa.firstChild.textContent = (inp.a.value.trim() || 'A') + ' thắng';
      fb.firstChild.textContent = (inp.b.value.trim() || 'B') + ' thắng';
      inp.name.placeholder = (inp.a.value.trim() || 'A') + ' vs ' + (inp.b.value.trim() || 'B');
    }
    inp.a.addEventListener('input', names); inp.b.addEventListener('input', names); names();
    return dialog(d ? '✏️ Sửa derby' : '🏆 Tạo derby mới', body, [['Huỷ', false], ['✔ Lưu', true, 'green']], false).then(function (ok) {
      if (!ok) return null;
      var num = function (x) { return clampNum(parseFloat(x.value) || 0, 0, 999, 1); };
      var nv = { name: inp.name.value.trim(), a: inp.a.value.trim(), b: inp.b.value.trim(), pa: num(inp.pa), pd: num(inp.pd), pb: num(inp.pb) };
      if (!nv.a || !nv.b || nv.a.toLowerCase() === nv.b.toLowerCase()) {
        toast('⚠️ Cần tên của 2 người chơi (khác nhau)');
        return derbyForm(d, nv);
      }
      var x = d || { id: 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), matches: [], created: Date.now() };
      x.name = (nv.name || nv.a + ' vs ' + nv.b).replace(/[<>]/g, ''); x.a = nv.a.replace(/[<>]/g, ''); x.b = nv.b.replace(/[<>]/g, '');
      x.prior = { a: nv.pa, d: nv.pd, b: nv.pb };
      if (!d) { derbies.push(x); derbyLook(x, 'a'); derbyLook(x, 'b'); }
      saveDerbies();
      return x;
    });
  }
  // the derbies screen: each one with its tally; open, its matches and the 5 biggest wins of each of them
  var dOpen = {};
  function buildDerbies() {
    var box = $('dList');
    box.innerHTML = '';
    if (!derbies.length) box.appendChild(el('div', 'empty', 'Chưa có derby nào. Tạo một derby cho 2 người hay đấu với nhau, rồi chọn nó khi thiết lập trận 👥 2 người.'));
    derbies.slice().reverse().forEach(function (d) { box.appendChild(derbyCard(d)); });
  }
  function derbyCard(d) {
    var card = el('div', 'hcard dcard'), main = el('div', 'hmain'), t = derbyTotals(d);
    main.appendChild(el('div', 'dname', '🏆 ' + d.name));
    var tl = el('div', 'hscore'); tl.innerHTML = derbyTally(d); main.appendChild(tl);
    var last = d.matches.slice(-5).map(function (m) { return derbyWho(d, m.w); });
    main.appendChild(el('div', 'hmeta', t.n + ' trận (thắng – hoà – thắng)' + (t.n !== d.matches.length ? ' · gồm ' + (t.n - d.matches.length) + ' trận trước derby' : '') +
      (last.length ? ' · gần nhất: ' + last.join(', ') : '') + (derbyStreak(d) ? ' · ' + derbyStreak(d) : '')));
    var bi = function (side) { var it = Meta.find('ball', derbyLook(d, side).ball); return it ? it.icon : '⚽'; };
    main.appendChild(el('div', 'hmeta dballs', '⚽ Bóng: ' + d.a + ' ' + bi('a') + ' · ' + d.b + ' ' + bi('b') + ' (trận derby đổi bóng mỗi ván)'));
    if (dOpen[d.id]) {
      ['a', 'b'].forEach(function (side) {
        var top = derbyTop(d, side), sec = el('div', 'dsec');
        sec.appendChild(el('div', 'dsub', '💥 Top 5 trận thắng đậm nhất của ' + (side === 'a' ? d.a : d.b)));
        if (!top.length) sec.appendChild(el('div', 'hmeta', 'Chưa có trận thắng nào trong derby.'));
        top.forEach(function (m, i) { sec.appendChild(el('div', 'dline', (i + 1) + '. ' + derbyScore(d, m, side) + '   ' + (m.icons || '') + '   ' + fmtDate(m.date))); });
        main.appendChild(sec);
      });
      var all = el('div', 'dsec');
      all.appendChild(el('div', 'dsub', '📋 Các trận của derby'));
      if (!d.matches.length) all.appendChild(el('div', 'hmeta', 'Chưa đá trận nào.'));
      d.matches.slice().reverse().forEach(function (m) {
        all.appendChild(el('div', 'dline', fmtDate(m.date) + '   ' + d.a + ' ' + m.s[0] + ' – ' + m.s[1] + ' ' + d.b + '   ' + (m.icons || '') +
          '   ' + (m.w === 'd' ? '🤝' : '🏆 ' + derbyWho(d, m.w)) + '   ' + (m.aLeft ? '(' + d.a + ' bên trái)' : '(' + d.b + ' bên trái)')));
      });
      main.appendChild(all);
    }
    main.addEventListener('click', function () { if (dOpen[d.id]) delete dOpen[d.id]; else dOpen[d.id] = true; Snd.click(); buildDerbies(); });
    card.appendChild(main);
    var acts = el('div', 'hacts');
    [['▶ Đá derby', function () { openSetup('2p'); G.setupFrom = 'derby'; pickDerby(d); }],
      ['👕 Trang phục & bóng', function () { openDerbyDress(d, 'derby'); }],
      ['✏️ Sửa', function () { derbyForm(d).then(function () { buildDerbies(); show('derby'); }); }],
      ['🗑️ Xoá', function () {
        dialog('🗑️ Xoá derby "' + d.name + '"?', 'Thành tích của derby sẽ mất. Các trận vẫn còn trong lịch sử trận đấu.', [['Huỷ', false], ['🗑️ Xoá', true, 'red']], false).then(function (ok) {
          if (!ok) return;
          derbies.splice(derbies.indexOf(d), 1); saveDerbies();
          if (setupDerby && setupDerby.id === d.id) setupDerby = null;
          buildDerbies(); toast('Đã xoá derby');
        });
      }]].forEach(function (a) {
      var b = el('button', 'chip', a[0]);
      b.addEventListener('click', function (e) { e.stopPropagation(); Snd.click(); a[1](); });
      acts.appendChild(b);
    });
    card.appendChild(acts);
    return card;
  }
  $('dNew').addEventListener('click', function () { derbyForm(null).then(function (d) { if (d) { dOpen[d.id] = true; toast('🏆 Đã tạo derby ' + d.name); } buildDerbies(); show('derby'); }); });
  // the match setup (2 players): which derby the match is in, and who of the two plays on the left
  function pickDerby(d) {
    if (!d) { setupDerby = null; refreshSetup(); return; }
    var body = el('div'), p = el('p', '', d.a + ' vs ' + d.b + ' — ai chơi bên trái (P1)?');
    body.appendChild(p);
    dialog('🏆 ' + d.name, body, [['◀ ' + d.a, 'a', 'green'], ['◀ ' + d.b, 'b', 'green'], ['Huỷ', null]], null).then(function (v) {
      if (v) setupDerby = { id: d.id, aLeft: v === 'a' };
      show('setup'); refreshSetup();
    });
  }
  function refreshDerbyRow() {
    var row = $('rowDerby'), seg = $('derbySeg'), info = $('derbyInfo');
    row.classList.toggle('hidden', setupMode !== '2p');
    info.classList.toggle('hidden', setupMode !== '2p');
    if (setupMode !== '2p') return;
    if (setupDerby && !derbyById(setupDerby.id)) setupDerby = null;
    seg.innerHTML = '';
    var none = el('button', setupDerby ? '' : 'on', 'Không có');
    none.addEventListener('click', function () { Snd.click(); pickDerby(null); });
    seg.appendChild(none);
    derbies.forEach(function (d) {
      var b = el('button', setupDerby && setupDerby.id === d.id ? 'on' : '', '🏆 ' + d.name);
      b.addEventListener('click', function () { Snd.click(); pickDerby(d); });
      seg.appendChild(b);
    });
    var add = el('button', '', '➕ Tạo derby');
    add.addEventListener('click', function () { Snd.click(); derbyForm(null).then(function (d) { show('setup'); if (d) pickDerby(d); else refreshSetup(); }); });
    seg.appendChild(add);
    info.innerHTML = '';
    if (setupDerby) {
      var d = derbyById(setupDerby.id), L = setupDerby.aLeft ? d.a : d.b, R = setupDerby.aLeft ? d.b : d.a;
      info.appendChild(el('span', '', '◀ ' + L + ' (bên trái)  vs  ' + R + ' (bên phải) ▶ · '));
      var sw = el('button', 'chip', '⇄ Đổi bên');
      sw.addEventListener('click', function () { Snd.click(); setupDerby.aLeft = !setupDerby.aLeft; refreshSetup(); });
      info.appendChild(sw);
      var t = el('span'); t.innerHTML = ' · ' + derbyTally(d) + ' · ';
      info.appendChild(t);
      var dr = el('button', 'chip', '👕 Trang phục & bóng');
      dr.addEventListener('click', function () { Snd.click(); openDerbyDress(d, 'setup'); });
      info.appendChild(dr);
    }
  }
  // the names of the two sides in a derby match (or null)
  function derbyNamesFor(c) {
    var d = c && c.derby ? derbyById(c.derby.id) : null;
    return d ? (c.derby.aLeft ? [d.a, d.b] : [d.b, d.a]) : null;
  }
  function setupCfg(mode) {
    return { mode: mode, derby: mode === '2p' && setupDerby && derbyById(setupDerby.id) ? { id: setupDerby.id, aLeft: setupDerby.aLeft } : null };
  }
  // ---------- (v4.5) favourite matches ----------
  function favLabel(r) { return r.fav ? '⭐ Trận yêu thích' : '☆ Thêm vào yêu thích'; }
  function policyKeep() { return prefs.hlMode === 'none' ? 0 : (prefs.hlMode === 'last' ? prefs.hlKeep : Infinity); }
  // r: a match of the history (or the one just played); hl: its highlight still in memory (the end of the match), so it
  // can be kept even when highlights are not kept; done: called when it changed
  function toggleFav(r, hl, done) {
    done = done || function () {};
    if (r.fav) {
      var pinned = r.hl && r.hl.pin && !r.hl.gone;
      (pinned ? dialog('Bỏ khỏi trận yêu thích?', 'Highlight của trận này sẽ được giữ như các trận khác (theo ⚙️ Cài đặt) và có thể bị xoá.',
        [['Huỷ', false], ['☆ Bỏ yêu thích', true, 'red']], false) : Promise.resolve(true)).then(function (ok) {
        if (!ok) return;
        HL.setFav(r, false);
        HL.enforce(policyKeep()).then(done);
        done(); toast('Đã bỏ khỏi trận yêu thích');
      });
      return;
    }
    HL.setFav(r, true); done();
    var can = hasHL(r) || !!(hl && hl.clips && hl.clips.length);
    if (!can) { toast('⭐ Đã thêm vào trận yêu thích' + (r.hl ? ' (trận này không còn highlight)' : '')); return; }
    dialog('⭐ Đã thêm vào trận yêu thích', 'Lưu luôn highlight của trận này? Highlight trận yêu thích được giữ lại, không bị xoá tự động.',
      [['Không', false], ['💾 Lưu highlight', true, 'green']], false).then(function (ok) {
      if (!ok) return;
      HL.keepHL(r, hl).then(function () { toast('💾 Đã lưu highlight trận yêu thích'); done(); }, function () { toast('⚠️ Không lưu được highlight (bộ nhớ đầy?)'); });
    });
  }
  function openHL(r, video) {
    HL.load(r.id).then(function (hl) {
      if (G.screen !== 'history') return;
      if (video) exportHighlight(hl, 'history'); else playHighlight(hl, 'history');
    }, function () {
      toast('⚠️ Không mở được highlight của trận này');
      HL.dropHL(r).then(buildHistory);
    });
  }
  function openFull(r) {
    HL.loadFull(r.id).then(function (full) {
      if (G.screen !== 'history') return;
      playFullMatch(full, 'history');
    }, function (e) {
      var msg = e && e.message === 'missing'
        ? 'ℹ️ Video cả trận này nằm trên máy đã đá (chưa đồng bộ file video sang máy này)'
        : '⚠️ Không mở được video cả trận (' + (e && e.message || 'lỗi đọc file') + ')';
      toast(msg);
    });
  }

  // ---------- (v4.9) Admin mode (pure ES5 salted SHA-256) ----------
  var ADMIN_SALT = '8aedfd3a52f08c20';
  var ADMIN_HASH = 'd4e9340c94eb5f2ad0bd76b5e1b41d66ce77e2d9f761dd03456601d4fa2b69b5';
  var GH_REPO = 'hungpt06013/ballgames-physics';
  var GH_TOKEN_KEY = 'bgp_ghToken', ADM_TESTS_KEY = 'bgp_adminTests';
  var adminUnlocked = false;
  function isAdmin() { return adminUnlocked; }
  function refreshAdminBtn() {
    var b = $('adminBtn');
    if (!b) return;
    b.classList.toggle('on', adminUnlocked);
    b.textContent = adminUnlocked ? '🛡️ Admin ✓' : '🛡️ Admin';
  }
  // pure ES5 SHA-256 so password check works offline and on file:// WebView
  function sha256(str) {
    function ror(n, b) { return (n >>> b) | (n << (32 - b)); }
    var bytes = unescape(encodeURIComponent(str)), words = [], i, j, l = bytes.length * 8;
    for (i = 0; i < bytes.length; i++) words[i >> 2] |= (bytes.charCodeAt(i) & 255) << (24 - (i % 4) * 8);
    words[l >> 5] |= 0x80 << (24 - l % 32);
    words[((l + 64 >> 9) << 4) + 15] = l;
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var W = new Array(64);
    for (i = 0; i < words.length; i += 16) {
      for (j = 0; j < 16; j++) W[j] = words[i + j] | 0;
      for (j = 16; j < 64; j++) {
        var s0 = ror(W[j - 15], 7) ^ ror(W[j - 15], 18) ^ (W[j - 15] >>> 3);
        var s1 = ror(W[j - 2], 17) ^ ror(W[j - 2], 19) ^ (W[j - 2] >>> 10);
        W[j] = (W[j - 16] + s0 + W[j - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (j = 0; j < 64; j++) {
        var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[j] + W[j]) | 0;
        var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = '';
    for (i = 0; i < 8; i++) out += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
    return out;
  }
  function getGhToken() { try { return localStorage.getItem(GH_TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setGhToken(t) { try { if (t) localStorage.setItem(GH_TOKEN_KEY, t.trim()); else localStorage.removeItem(GH_TOKEN_KEY); } catch (e) {} }
  function loadAdminTests() { try { var a = JSON.parse(localStorage.getItem(ADM_TESTS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saveAdminTests(a) { try { localStorage.setItem(ADM_TESTS_KEY, JSON.stringify(a.slice(-50))); } catch (e) {} }
  function exportTextFile(name, text) {
    var N = window.BGNative;
    try {
      if (N && typeof N.saveTextFile === 'function') {
        var p = N.saveTextFile(name, text);
        if (p) { toast('✅ Đã lưu ' + p); return true; }
      }
    } catch (e) {}
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast('✅ Đã tải file ' + name);
      return true;
    } catch (e) { toast('⚠️ Không xuất được file'); return false; }
  }
  function openAdminDialog() {
    if (!adminUnlocked) {
      var body = el('div');
      body.appendChild(el('p', 'hint', 'Nhập mật khẩu quản trị để bật chế độ Admin (đánh giá cứu thua / chặn bóng / phá bóng / suýt vào trong video cả trận & gửi lên GitHub).'));
      var inp = document.createElement('input'); inp.type = 'password'; inp.className = 'name'; inp.placeholder = 'Mật khẩu Admin…'; inp.autocomplete = 'off';
      body.appendChild(inp);
      var err = el('div', 'cuErr'); body.appendChild(err);
      dialog('🛡️ Đăng nhập Admin', body, [['Huỷ', false], ['Mở khoá', true, 'green']], false).then(function (ok) {
        if (!ok) return;
        if (sha256(ADMIN_SALT + ':' + inp.value) === ADMIN_HASH) {
          adminUnlocked = true; refreshAdminBtn(); toast('🟢 Đã bật chế độ Admin!');
        } else {
          toast('❌ Sai mật khẩu Admin');
        }
      });
      setTimeout(function () { inp.focus(); }, 60);
      return;
    }
    var b2 = el('div');
    b2.appendChild(el('p', '', '🟢 Chế độ Admin đang bật. Mở video cả trận (sau trận hoặc trong Lịch sử) để đánh dấu chỗ máy xét sai cứu thua / chặn bóng / phá bóng / suýt vào.'));
    var box = el('div', 'admBox');
    var lbl = el('label', 'admLbl', '🔑 GitHub Token (tuỳ chọn – lưu riêng trên máy này, không đồng bộ):');
    var tk = document.createElement('input'); tk.type = 'password'; tk.className = 'name'; tk.value = getGhToken(); tk.placeholder = 'github_pat_... (quyền Contents: Read & Write)';
    var hint = el('p', 'hint', 'Có token thì bấm "Hoàn tất & Gửi" sẽ tự commit thẳng vào thư mục test/ trên GitHub. Chưa có token vẫn lưu cục bộ và xuất file JSON được.');
    box.appendChild(lbl); box.appendChild(tk); box.appendChild(hint); b2.appendChild(box);
    var saved = loadAdminTests();
    b2.appendChild(el('p', 'hint', '📦 Số báo cáo đã lưu trên máy: ' + saved.length));
    var acts = [['Đóng', 'close'], ['💾 Xuất JSON', 'exp'], ['🔒 Đăng xuất', 'out', 'red'], ['💾 Lưu Token', 'save', 'green']];
    dialog('🛡️ Quản trị Admin', b2, acts, 'close').then(function (act) {
      if (act === 'save') { setGhToken(tk.value); toast(tk.value.trim() ? '✅ Đã lưu GitHub Token trên máy này' : 'Đã xoá GitHub Token'); }
      else if (act === 'out') { adminUnlocked = false; refreshAdminBtn(); toast('🔒 Đã thoát chế độ Admin'); }
      else if (act === 'exp') {
        var all = loadAdminTests();
        if (!all.length) { toast('Chưa có báo cáo nào'); return; }
        exportTextFile('bgp-admin-tests-' + Date.now() + '.json', JSON.stringify(all, null, 2));
      }
    });
  }
  $('adminBtn').addEventListener('click', function () { Snd.click(); openAdminDialog(); });
  refreshAdminBtn();

  // ---------- (v4.9) Full-match recording & playback + Admin test feedback ----------
  var FULL_PAGE = 300, FULL_MAX_FRAMES = 27000; // 30 fps x 15 min max
  function fullRecStartRound(mapId, mods) {
    var fr = G.fullRec;
    if (!fr || G.demo) return;
    fullRecCloseRound();
    var m = E.MAP_BY_ID[mapId];
    fr.cur = {
      round: G.round, map: mapId, def: m && m.custom ? m.def : undefined, mods: Object.assign({}, mods || {}),
      swap: is4(G.mode) && G.round % 2 === 0, arm: G.world && G.world.arena.P.arm ? 1 : undefined,
      sc0: G.score.slice(), tStart: G.matchT, t0: -1, pages: [], curPage: null, curLen: 0, sounds: [], clk: [], count: 0
    };
  }
  function fullRecCloseRound(fr) {
    fr = fr || G.fullRec;
    if (!fr || !fr.cur) return;
    var r = fr.cur; fr.cur = null;
    if (r.count < 5) return;
    var arr = new Int16Array(r.count * FS), o = 0;
    for (var i = 0; i < r.pages.length; i++) {
      var pg = r.pages[i], len = (i === r.pages.length - 1 ? r.curLen : FULL_PAGE) * FS;
      arr.set(pg.subarray(0, len), o); o += len;
    }
    delete r.pages; delete r.curPage; delete r.curLen;
    r.frames = arr;
    r.dur = r.count / HL.RATE;
    fr.rounds.push(r);
  }
  function fullRecPush(w) {
    var fr = G.fullRec;
    if (!fr || !fr.cur || fr.framesTotal >= FULL_MAX_FRAMES) return;
    var r = fr.cur;
    if (r.t0 < 0) r.t0 = w.time;
    if (!r.curPage || r.curLen >= FULL_PAGE) {
      r.curPage = new Int16Array(FULL_PAGE * FS);
      r.pages.push(r.curPage);
      r.curLen = 0;
    }
    var srcIdx = ((G.rec.n - 1) % RB) * FS;
    HL.encodeOne(G.rec.buf, srcIdx, r.t0, r.curPage, r.curLen * FS);
    r.curLen++; r.count++; fr.framesTotal++;
    if (G.cfg && G.cfg.fmt[0] === 't') r.clk.push(Math.round(G.clock * 10) / 10);
    var tRel = Math.round((r.count - 1) / HL.RATE * 1000) / 1000;
    for (var i = 0; i < w.events.length; i++) {
      var e = w.events[i];
      if (SOUND_EVENTS[e.t]) r.sounds.push([tRel, e.t, Math.round(e.v || 0), e.boost ? 1 : 0, Math.round(e.x || 0), Math.round(e.y || 0), e.type || '']);
    }
  }
  function fullRecEvent(kind, info) {
    var fr = G.fullRec;
    if (!fr || !fr.cur || G.demo) return;
    var r = fr.cur, t = info.t !== undefined ? info.t : (G.world ? G.world.time : 0);
    var relT = r.t0 >= 0 ? Math.max(0, t - r.t0) : Math.max(0, r.count / HL.RATE);
    fr.events.push(Object.assign({
      id: ++fr.evSeq, kind: kind, round: G.round, map: r.map, t: Math.round(relT * 1000) / 1000,
      matchT: Math.round((r.tStart + relT) * 1000) / 1000
    }, info));
  }
  function finishFullRec(matchMeta) {
    var fr = G.fullRec;
    if (!fr) return null;
    fullRecCloseRound(fr);
    G.fullRec = null;
    if (!fr.rounds.length) return null;
    var offset = 0;
    fr.rounds.forEach(function (r) { r.offset = Math.round(offset * 1000) / 1000; offset += r.dur; });
    fr.events.forEach(function (e) {
      for (var i = 0; i < fr.rounds.length; i++) {
        if (fr.rounds[i].round === e.round) { e.vTime = Math.round((fr.rounds[i].offset + Math.min(fr.rounds[i].dur, Math.max(0, e.t))) * 1000) / 1000; break; }
      }
      if (e.vTime === undefined) e.vTime = e.matchT || 0;
    });
    return { match: matchMeta, rounds: fr.rounds, events: fr.events, dur: Math.round(offset * 1000) / 1000 };
  }

  // ---- Full-match video player & Admin labeling ----
  var FV_SPEEDS = [1, 0.5, 0.2, 0.1];
  // Tighter auto slow-motion windows than highlights (highlight: save [-1.0,+0.6], miss [-1.2,+0.6])
  var FV_SLOW_WIN = { save: [0.5, 0.25], block: [0.45, 0.25], clear: [0.4, 0.25], miss: [0.55, 0.25] };
  var FV_EV_WIN = 0.16; // (v4.9.4) only match nearby event within +-0.16s so edit buttons don't crowd adjacent events
  function fvDisplayDur(full) {
    var m = (full && full.match) || {}, fDur = (full && full.dur) || 0;
    var fmt = m.fmt || '';
    var rec = m.id ? HL.byId(m.id) : null;
    var recDur = typeof m.dur === 'number' && m.dur > 0 ? m.dur : (rec && rec.dur > 0 ? rec.dur : 0);
    if (fmt[0] === 't') {
      var cfgDur = +fmt.slice(1) || 0;
      var isGolden = m.golden !== undefined
        ? !!m.golden
        : !!(rec && (rec.golden || (rec.goals && rec.goals.some(function (g) { return g.t > cfgDur + 0.5; })) || rec.dur > cfgDur + 1));
      if (!isGolden && cfgDur > 0 && fDur >= cfgDur - 1) return cfgDur;
      if (isGolden && recDur > 0) return Math.max(cfgDur, Math.min(fDur || recDur, recDur));
    }
    if (recDur > 0 && fDur >= recDur - 1) return recDur;
    return fDur;
  }
  function fvShownT(fv) {
    if (!fv) return 0;
    if (!(fv.dur > 0) || !(fv.displayDur > 0)) return fv.t;
    return Math.min(fv.displayDur, (fv.t / fv.dur) * fv.displayDur);
  }
  function fvInSlow(events, roundNo, localT) {
    if (!events) return false;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i], win = FV_SLOW_WIN[ev.kind];
      if (win && ev.round === roundNo && localT >= ev.t - win[0] && localT <= ev.t + win[1]) return true;
    }
    return false;
  }
  function fvFlash(ev) {
    var w = G.world;
    if (!w || !ev) return;
    var b = (w.balls && w.balls[ev.bi]) || w.ball;
    if (!b) return;
    var team = ev.team >= 0 ? ev.team : 0;
    var lk = G.looks && G.looks.p;
    var pColOf = function (by) { return by >= 0 && lk && lk[by] ? lk[by].col : teamCol(team); };
    var col, txt;
    if (ev.kind === 'save') {
      txt = w.arena.P.arm ? '✋ CHẶN BÓNG!' : '🧤 CỨU THUA!';
      col = pColOf(ev.by);
      G.crowdMood = team === 0 ? { left: 'applaud', right: 'idle', t: 1.8 } : { left: 'idle', right: 'applaud', t: 1.8 };
    } else if (ev.kind === 'block') {
      txt = '🛑 CHẶN BÓNG!';
      col = pColOf(ev.by);
      G.crowdMood = team === 0 ? { left: 'applaud', right: 'idle', t: 1.5 } : { left: 'idle', right: 'applaud', t: 1.5 };
    } else if (ev.kind === 'clear') {
      txt = '🧹 PHÁ BÓNG!';
      col = pColOf(ev.by);
      G.crowdMood = team === 0 ? { left: 'applaud', right: 'idle', t: 1.4 } : { left: 'idle', right: 'applaud', t: 1.4 };
    } else if (ev.kind === 'miss') {
      txt = '😱 SUÝT VÀO!';
      col = pColOf(ev.by);
      G.crowdMood = team === 0 ? { left: 'shock', right: 'relief', t: 1.8 } : { left: 'relief', right: 'shock', t: 1.8 };
    } else if (ev.kind === 'zap') {
      txt = '⚡ SÉT!';
      col = ZAP_COL;
      G.excite = Math.max(G.excite, 0.6);
    } else if (ev.kind === 'goal') {
      txt = FLASH_WORDS[w.arena.type] || 'VÀO!';
      col = G.looks && G.looks.ffa && ev.by >= 0 && lk && lk[ev.by] ? lk[ev.by].col : teamCol(team);
      sfx('whistle'); sfx('cheer');
      G.crowdMood = team === 0 ? { left: 'celebrate', right: 'sad', t: 2.4 } : { left: 'sad', right: 'celebrate', t: 2.4 };
      G.excite = Math.max(G.excite, 1);
      skinFxStart(w, b, team, ev.by !== undefined ? ev.by : -1);
    } else return;
    burst(b.x, b.y, txt, col, w.arena.P.ballR);
  }
  function fvRoundAt(full, vTime) {
    var r = full.rounds[0];
    for (var i = 0; i < full.rounds.length; i++) {
      if (vTime >= full.rounds[i].offset) r = full.rounds[i];
      else break;
    }
    return r;
  }
  function fvLabelFor(kind, verdict) {
    if (verdict) {
      return {
        save_ok: '✅ Cứu thua đúng', not_save: '❌ Không phải cứu thua', missed_save: '➕ Cứu thua bị sót',
        block_ok: '✅ Chặn bóng đúng', not_block: '❌ Không phải chặn bóng', missed_block: '➕ Chặn bóng bị sót',
        clear_ok: '✅ Phá bóng đúng', not_clear: '❌ Không phải phá bóng', missed_clear: '➕ Phá bóng bị sót',
        miss_ok: '✅ Suýt vào đúng', not_miss: '❌ Không phải suýt vào', missed_miss: '➕ Suýt vào bị sót'
      }[verdict] || verdict;
    }
    return { goal: '⚽ Bàn thắng', save: '🧤 Cứu thua', block: '🛑 Chặn bóng', clear: '🧹 Phá bóng', miss: '😱 Suýt vào', miss_cand: '❔ Gần xà/cột (bỏ qua)', zap: '⚡ Sét' }[kind] || kind;
  }
  function playFullMatch(full, from) {
    if (!full || !full.rounds || !full.rounds.length) { toast('Không có video cả trận'); return; }
    var dur = full.dur || 0, displayDur = fvDisplayDur(full);
    G.fv = {
      full: full, from: from, back: { world: G.world, looks: G.looks }, quiet: Snd.quiet,
      t: 0, dur: dur, displayDur: displayDur, paused: false, spdIdx: 0, curSpd: FV_SPEEDS[0], inSlow: false, rIdx: -1, w: null, f: new Float32Array(FS),
      si: 0, evFired: {}, labels: {}, notes: {}, added: [], curEv: null
    };
    G.looks = (full.match && full.match.looks) || G.looks;
    G.demo = false; G.shake = 0; G.excite = 0; G.crowdMood = null; G.noteT = 0;
    Snd.quiet = false; Snd.setCrowd(false);
    G.state = 'fullvid'; G.fadeBlack = true;
    fvLoadRound(0, 0, true);
    fvBuildPins();
    fvSyncUI();
    G.fade = 1; G.fadeDir = -1;
    show(null);
  }
  function fvLoadRound(idx, localT, resetSnd) {
    var fv = G.fv, r = fv.full.rounds[idx];
    if (!r || !r.frames || r.frames.length < FS) return;
    if (!r.count) r.count = Math.floor(r.frames.length / FS);
    var switched = fv.rIdx !== idx;
    if (switched) {
      fv.rIdx = idx;
      var w = E.createWorld(r.def ? E.normMap(r.def) : r.map, (fv.full.match && fv.full.match.settings) || null, 1, r.mods || {});
      if (r.swap) for (var i = 0; i < 4; i++) w.players[i].role = 1 - w.players[i].role;
      if (!r.arm) for (i = 0; i < 4; i++) w.players[i].arm = false;
      fv.w = w; G.world = w; G.trails = [[], []]; G.flash = null; G.rwxv = null; G.parts.length = 0; G.skinFx = null; G.crowdMood = null; G.excite = 0;
      var lk = fv.full.match && fv.full.match.looks;
      if (lk && Array.isArray(lk.balls) && r.round) G.looks = Object.assign({}, lk, { ball: derbyBall(lk, r.round) });
      Snd.setCrowd(!!w.arena.map.crowd);
    }
    if (switched || resetSnd) {
      fv.si = 0;
      var snd = r.sounds || [];
      while (fv.si < snd.length && snd[fv.si][0] < localT) fv.si++;
    }
    var k = Math.max(0, Math.min(r.count - 1, localT * HL.RATE));
    HL.frameAt(r.frames, k, fv.f);
    applyFrame(fv.w, fv.f, 0, r.t0 || 0);
  }
  function fvBuildPins() {
    var fv = G.fv, box = $('fvPins');
    if (!fv || !box) return;
    box.innerHTML = '';
    if (!isAdmin()) return;
    var dur = Math.max(0.1, fv.dur);
    var allEv = fv.full.events.concat(fv.added);
    allEv.forEach(function (ev) {
      var lbl = fv.labels[ev.id];
      var pin = document.createElement('i');
      pin.style.left = Math.max(0, Math.min(100, (ev.vTime / dur) * 100)) + '%';
      pin.style.background = lbl ? '#c77dff' : (ev.kind === 'goal' ? '#4ade80' : (ev.kind === 'save' ? '#38bdf8' : (ev.kind === 'miss' ? '#fb923c' : (ev.kind === 'block' ? '#fde047' : (ev.kind === 'clear' ? '#2dd4bf' : '#94a3b8')))));
      box.appendChild(pin);
    });
  }
  function fvNearestEv() {
    var fv = G.fv;
    if (!fv) return null;
    var best = null, bestD = FV_EV_WIN;
    var all = fv.full.events.concat(fv.added);
    for (var i = 0; i < all.length; i++) {
      var ev = all[i];
      if (ev.kind === 'goal' || ev.kind === 'zap') continue;
      var d = Math.abs(ev.vTime - fv.t);
      if (d <= bestD) { bestD = d; best = ev; }
    }
    return best;
  }
  function fvSyncUI() {
    var fv = G.fv;
    if (!fv) return;
    var shownT = fvShownT(fv);
    $('fvPlay').textContent = fv.paused ? '▶' : '⏸';
    $('fvSpd').textContent = fmtSpd(FV_SPEEDS[fv.spdIdx]);
    $('fvTime').textContent = fmtDur(shownT) + ' / ' + fmtDur(fv.displayDur);
    $('fvSeek').value = fv.dur > 0 ? Math.round((fv.t / fv.dur) * 1000) : 0;
    $('fvPrev').classList.toggle('hidden', !isAdmin());
    $('fvNext').classList.toggle('hidden', !isAdmin());
    if (isAdmin()) {
      var ev = fvNearestEv();
      fv.curEv = ev;
      var info = $('fvEvInfo'), sBtn = $('fvSaveBtn'), bBtn = $('fvBlockBtn'), cBtn = $('fvClearBtn'), mBtn = $('fvMissBtn');
      if (ev) {
        var lbl = fv.labels[ev.id];
        info.textContent = lbl
          ? fvLabelFor(ev.kind, lbl) + ' (' + fmtDur(ev.vTime) + ')'
          : 'Admin: ' + fmtDur(shownT) + ' · ' + Object.keys(fv.labels).length + ' chỉnh sửa';
        sBtn.textContent = lbl === 'not_save' ? '↩ Bỏ sai cứu thua' : (ev.kind === 'save' ? '❌ Ko phải cứu thua' : (ev.kind === 'missed_save' ? '↩ Bỏ cứu thua thêm' : '➕ Cứu thua bị sót'));
        bBtn.textContent = lbl === 'not_block' ? '↩ Bỏ sai chặn bóng' : (ev.kind === 'block' ? '❌ Ko phải chặn bóng' : (ev.kind === 'missed_block' ? '↩ Bỏ chặn bóng thêm' : '➕ Chặn bóng bị sót'));
        cBtn.textContent = lbl === 'not_clear' ? '↩ Bỏ sai phá bóng' : (ev.kind === 'clear' ? '❌ Ko phải phá bóng' : (ev.kind === 'missed_clear' ? '↩ Bỏ phá bóng thêm' : '➕ Phá bóng bị sót'));
        mBtn.textContent = lbl === 'not_miss' ? '↩ Bỏ sai suýt vào' : ((ev.kind === 'miss' || ev.kind === 'miss_cand') ? '❌ Ko phải suýt vào' : (ev.kind === 'missed_miss' ? '↩ Bỏ suýt vào thêm' : '➕ Suýt vào bị sót'));
      } else {
        info.textContent = 'Admin: ' + fmtDur(shownT) + ' · ' + Object.keys(fv.labels).length + ' chỉnh sửa';
        sBtn.textContent = '➕ Cứu thua bị sót';
        bBtn.textContent = '➕ Chặn bóng bị sót';
        cBtn.textContent = '➕ Phá bóng bị sót';
        mBtn.textContent = '➕ Suýt vào bị sót';
      }
    }
  }
  function fvTogglePlay() { if (!G.fv) return; G.fv.paused = !G.fv.paused; fvSyncUI(); }
  function fvSeekTo(t) {
    var fv = G.fv; if (!fv) return;
    fv.t = Math.max(0, Math.min(fv.dur, t));
    var r = fvRoundAt(fv.full, fv.t), idx = fv.full.rounds.indexOf(r);
    fv.evFired = {};
    fv.inSlow = fvInSlow(fv.full.events, r.round, fv.t - r.offset);
    var uSpd = FV_SPEEDS[fv.spdIdx];
    fv.curSpd = fv.inSlow ? Math.min(uSpd, REPLAY_SLOW) : uSpd;
    G.flash = null; G.parts.length = 0; G.skinFx = null; G.crowdMood = null; G.excite = 0;
    fvLoadRound(idx, fv.t - r.offset, true);
    G.trails = [[], []];
    fvSyncUI();
  }
  function fvSeekRel(dt) { if (G.fv) fvSeekTo(G.fv.t + dt); }
  function fvJumpEv(dir) {
    var fv = G.fv; if (!fv || !isAdmin()) return;
    var list = fv.full.events.concat(fv.added).sort(function (a, b) { return a.vTime - b.vTime; });
    if (!list.length) return;
    var target = null;
    if (dir > 0) { for (var i = 0; i < list.length; i++) if (list[i].vTime > fv.t + 0.35) { target = list[i]; break; } }
    else { for (var j = list.length - 1; j >= 0; j--) if (list[j].vTime < fv.t - 0.35) { target = list[j]; break; } }
    if (target) fvSeekTo(Math.max(0, target.vTime - 0.6));
  }
  function fvToggleLabel(kind) {
    var fv = G.fv; if (!fv || !isAdmin()) return;
    var ev = fvNearestEv();
    var matchOrig = ev && ((kind === 'save' && ev.kind === 'save') || (kind === 'block' && ev.kind === 'block') || (kind === 'clear' && ev.kind === 'clear') || (kind === 'miss' && (ev.kind === 'miss' || ev.kind === 'miss_cand')));
    var matchAdded = ev && ((kind === 'save' && ev.kind === 'missed_save') || (kind === 'block' && ev.kind === 'missed_block') || (kind === 'clear' && ev.kind === 'missed_clear') || (kind === 'miss' && ev.kind === 'missed_miss'));
    if (matchOrig) {
      var bad = 'not_' + kind, ok = kind + '_ok';
      if (fv.labels[ev.id] === bad) fv.labels[ev.id] = ok;
      else if (fv.labels[ev.id] === ok) delete fv.labels[ev.id];
      else fv.labels[ev.id] = bad;
    } else if (matchAdded) {
      delete fv.labels[ev.id];
      fv.added = fv.added.filter(function (a) { return a.id !== ev.id; });
    } else {
      var r = fvRoundAt(fv.full, fv.t), id = 'adm_' + Date.now() + '_' + fv.added.length;
      var newEv = { id: id, kind: 'missed_' + kind, round: r.round, map: r.map, t: Math.round((fv.t - r.offset) * 1000) / 1000, matchT: fv.t, vTime: fv.t, by: -1, team: -1 };
      fv.added.push(newEv);
      fv.labels[id] = newEv.kind;
    }
    fvBuildPins(); fvSyncUI();
    toast('✅ Đã cập nhật nhãn đánh giá');
  }
  function fvEditNote() {
    var fv = G.fv; if (!fv || !isAdmin()) return;
    var ev = fvNearestEv();
    if (!ev) { toast('Hãy tua tới gần sự kiện (hoặc thêm sự kiện trước) rồi ghi chú'); return; }
    var body = el('div'), inp = document.createElement('input');
    inp.className = 'name'; inp.maxLength = 120; inp.value = fv.notes[ev.id] || ''; inp.placeholder = 'Mô tả ngắn lỗi máy xét sai…';
    body.appendChild(el('p', 'hint', fvLabelFor(ev.kind, fv.labels[ev.id]) + ' @ ' + fmtDur(ev.vTime)));
    body.appendChild(inp);
    dialog('📝 Ghi chú Admin', body, [['Huỷ', false], ['Lưu', true, 'green']], false).then(function (ok) {
      if (ok) { fv.notes[ev.id] = inp.value.trim(); toast('Đã lưu ghi chú'); }
    });
  }
  function fvExtractWindow(full, ev) {
    var r = null;
    for (var i = 0; i < full.rounds.length; i++) if (full.rounds[i].round === ev.round) { r = full.rounds[i]; break; }
    if (!r) return null;
    var f0 = Math.max(0, Math.floor((ev.t - 2) * HL.RATE));
    var f1 = Math.min(r.count - 1, Math.ceil((ev.t + 1) * HL.RATE));
    var frames = [];
    for (var k = f0; k <= f1; k += 2) { // 15 fps compact eval slice
      var o = k * FS;
      frames.push([
        r.frames[o], r.frames[o + 33], r.frames[o + 34], r.frames[o + 36], r.frames[o + 37],
        r.frames[o + 1], r.frames[o + 2], r.frames[o + 9], r.frames[o + 10],
        r.frames[o + 17], r.frames[o + 18], r.frames[o + 25], r.frames[o + 26]
      ]);
    }
    return { map: r.map, mods: r.mods, tStart: f0 / HL.RATE, frames15fps: frames };
  }
  function fvSubmitAdmin() {
    var fv = G.fv; if (!fv || !isAdmin()) return;
    var keys = Object.keys(fv.labels);
    if (!keys.length) { toast('Bạn chưa đánh dấu chỉnh sửa nào'); return; }
    fv.paused = true; fvSyncUI();
    var allMap = {};
    fv.full.events.concat(fv.added).forEach(function (e) { allMap[e.id] = e; });
    var corrections = keys.map(function (id) {
      var ev = allMap[id] || { id: id, kind: 'unknown', round: 1, t: 0, vTime: 0, map: '' };
      return {
        label: fv.labels[id], engineKind: ev.kind, round: ev.round, map: ev.map, t: ev.t, matchT: ev.vTime,
        by: ev.by, team: ev.team, note: fv.notes[id] || '', sample: fvExtractWindow(fv.full, ev)
      };
    });
    var report = {
      schema: 'bgp-eval-v1', gameVersion: GAME_VERSION, createdAt: new Date().toISOString(),
      matchId: fv.full.match.id, mode: fv.full.match.mode, maps: fv.full.match.maps, score: fv.full.match.score,
      dur: fv.dur, corrections: corrections
    };
    var stamp = report.createdAt.replace(/[^0-9]/g, '').slice(0, 14);
    var fname = 'feedback_' + stamp + '_' + report.matchId + '.json';
    var jsonTxt = JSON.stringify(report, null, 2);
    var all = loadAdminTests(); all.push(report); saveAdminTests(all);
    var tk = getGhToken();
    var body = el('div');
    body.appendChild(el('p', '', 'Đã ghi nhận ' + corrections.length + ' chỉnh sửa/bổ sung.'));
    body.appendChild(el('p', 'hint', tk ? 'Bấm "Gửi lên GitHub" để commit thẳng vào test/' + fname + '.' : 'Chưa cấu hình GitHub Token trong Admin. Bạn vẫn lưu được file JSON (hoặc cấu hình Token để tự upload).'));
    var btns = [['Đóng', 'close'], ['💾 Tải JSON', 'save']];
    if (tk) btns.push(['☁️ Gửi lên GitHub', 'gh', 'green']);
    dialog('☁️ Hoàn tất đánh giá Admin', body, btns, 'close').then(function (act) {
      if (act === 'save') exportTextFile(fname, jsonTxt);
      else if (act === 'gh') {
        var b64 = btoa(unescape(encodeURIComponent(jsonTxt)));
        fetch('https://api.github.com/repos/' + GH_REPO + '/contents/test/' + fname, {
          method: 'PUT',
          headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'test: admin feedback ' + fname, content: b64 })
        }).then(function (r) {
          if (r.ok) toast('✅ Đã gửi thẳng lên GitHub: test/' + fname);
          else { toast('⚠️ GitHub lỗi ' + r.status + ' – đã lưu JSON cục bộ'); exportTextFile(fname, jsonTxt); }
        }).catch(function () { toast('⚠️ Lỗi mạng – đã lưu JSON cục bộ'); exportTextFile(fname, jsonTxt); });
      }
    });
  }
  function fullVidStep(dt) {
    var fv = G.fv; if (!fv) return;
    if (!fv.paused) {
      var t0 = fv.t;
      var r0 = fvRoundAt(fv.full, t0), prevIdx = fv.full.rounds.indexOf(r0), prevLocalT = t0 - r0.offset;
      var uSpd = FV_SPEEDS[fv.spdIdx];
      var slowNow = fvInSlow(fv.full.events, r0.round, prevLocalT);
      var wantSpd = slowNow ? Math.min(uSpd, REPLAY_SLOW) : uSpd;
      if (typeof fv.curSpd !== 'number') fv.curSpd = wantSpd;
      fv.curSpd += (wantSpd - fv.curSpd) * Math.min(1, dt * 10);
      fv.t = Math.min(fv.dur, fv.t + dt * fv.curSpd);
      var r = fvRoundAt(fv.full, fv.t), idx = fv.full.rounds.indexOf(r);
      var localT = fv.t - r.offset;
      fv.inSlow = fvInSlow(fv.full.events, r.round, localT);
      fvLoadRound(idx, localT, false);
      var snd = r.sounds || [];
      for (; fv.si < snd.length && snd[fv.si][0] <= localT; fv.si++) {
        var e = snd[fv.si];
        eventFx({ t: e[1], v: e[2], boost: !!e[3], x: e[4], y: e[5], type: e[6] });
      }
      var evs = fv.full.events || [], loT = idx === prevIdx ? prevLocalT - 0.001 : 0;
      for (var ei = 0; ei < evs.length; ei++) {
        var ev = evs[ei];
        if (ev.kind === 'miss_cand' || ev.round !== r.round || fv.evFired[ev.id]) continue;
        if (ev.t >= loT && ev.t <= localT) {
          fv.evFired[ev.id] = 1;
          fvFlash(ev);
        }
      }
      for (var bi = 0; bi < G.world.balls.length && bi < 2; bi++) { var tr = G.trails[bi]; tr.push(G.world.balls[bi].x, G.world.balls[bi].y); if (tr.length > 20) tr.splice(0, 2); }
      if (fv.t >= fv.dur && t0 < fv.dur) fv.paused = true;
      fvSyncUI();
    }
  }
  function drawFullVidHUD(c, u, cx) {
    var fv = G.fv, v = view, pad = 3 * u; if (!fv) return;
    replayBars(c, u, HL_TOP * u);
    var m = fv.full.match, r = fv.full.rounds[fv.rIdx] || fv.full.rounds[0];
    var sc = r && r.sc0 ? r.sc0 : (m.score || [0, 0]);
    var slowOn = fv.inSlow || fv.curSpd < 0.7 && FV_SPEEDS[fv.spdIdx] >= 0.7;
    var leftW = slowOn ? barText(c, SLOW_TXT, pad, HL_ROW * u, 3.3 * u, '#ffd23f', 'left') + pad + 2 * u : pad;
    var rightW = Math.max(30, 8 * u) + pad + 2 * u;
    var room = v.cw - 2 * Math.max(leftW, rightW);
    var fl = G.flash;
    if (fl && fl.t < 1.7) {
      barText(c, fl.txt, cx, HL_ROW * u, 4.5 * u * (0.7 + 0.3 * easeBack(Math.min(1, fl.t / 0.25))), onBlack(fl.col), 'center', room);
    } else {
      var title = '🎬 CẢ TRẬN · ' + fmtDur(fvShownT(fv)) + ' / ' + fmtDur(fv.displayDur) + ' · Ván ' + (r ? r.round : 1) + ' (' + sc.slice(0, is4(m.mode) ? 4 : 2).join('-') + ')';
      barText(c, title, cx, HL_ROW * u, 3.6 * u, '#ffffff', 'center', room);
    }
  }
  function closeFullVideo() {
    var fv = G.fv; if (!fv) return;
    Snd.setCrowd(false); Snd.quiet = fv.quiet;
    G.fv = null; G.flash = null; G.rwxv = null; G.parts.length = 0; G.trails = [[], []]; G.fadeBlack = true;
    if (fv.from === 'over') { G.world = fv.back.world; G.looks = fv.back.looks; G.demo = false; G.state = 'over'; show('over'); }
    else { G.state = 'menu'; startDemo(); buildHistory(); show('history'); }
    G.fade = 1; G.fadeDir = -1;
  }
  $('fvPlay').addEventListener('click', function () { Snd.click(); fvTogglePlay(); });
  $('fvPrev').addEventListener('click', function () { Snd.click(); fvJumpEv(-1); });
  $('fvNext').addEventListener('click', function () { Snd.click(); fvJumpEv(1); });
  $('fvSpd').addEventListener('click', function () {
    Snd.click();
    if (!G.fv) return;
    G.fv.spdIdx = (G.fv.spdIdx + 1) % FV_SPEEDS.length;
    var uSpd = FV_SPEEDS[G.fv.spdIdx];
    G.fv.curSpd = G.fv.inSlow ? Math.min(uSpd, REPLAY_SLOW) : uSpd;
    fvSyncUI();
  });
  $('fvSeek').addEventListener('input', function () { if (G.fv) fvSeekTo((+$('fvSeek').value / 1000) * G.fv.dur); });
  $('fvSaveBtn').addEventListener('click', function () { Snd.click(); fvToggleLabel('save'); });
  $('fvBlockBtn').addEventListener('click', function () { Snd.click(); fvToggleLabel('block'); });
  $('fvClearBtn').addEventListener('click', function () { Snd.click(); fvToggleLabel('clear'); });
  $('fvMissBtn').addEventListener('click', function () { Snd.click(); fvToggleLabel('miss'); });
  $('fvNoteBtn').addEventListener('click', function () { Snd.click(); fvEditNote(); });
  $('fvDoneBtn').addEventListener('click', function () { Snd.click(); fvSubmitAdmin(); });
  function deleteHL(list) {
    var mb = fmtMB(list.reduce(function (a, r) { return a + r.hl.bytes; }, 0));
    var msg = (list.length > 1 ? 'Highlight của ' + list.length + ' trận (' + mb + ') sẽ bị xoá.' : 'Highlight của trận này (' + mb + ') sẽ bị xoá.') +
      ' Trận đấu vẫn còn trong lịch sử. Video đã tải về máy không bị ảnh hưởng.';
    dialog('🗑️ Xoá highlight?', msg, [['Huỷ', false], ['🗑️ Xoá', true, 'red']], false).then(function (ok) {
      if (!ok) return;
      Promise.all(list.map(HL.dropHL)).then(function () { if (hSel) hSel = {}; buildHistory(); toast('Đã xoá highlight (' + mb + ')'); });
    });
  }
  // the sports of the history's filter: the game's 8, then the custom ones there are now
  // (v4.6.1) the derby choice of the history's derby tab: every derby with matches in the history (its name as it is
  // now, or as the matches have it when the derby has been deleted), and under one that still exists, each of the
  // two players' wins and the draws
  function fillDerbyFilter(recs) {
    var sel = $('hfDerby'), seen = {}, order = [];
    recs.forEach(function (r) {
      var k = r.derby.id, x = seen[k];
      if (!x) { x = seen[k] = { id: k, name: r.derby.name, n: 0, w: { a: 0, d: 0, b: 0 } }; order.push(x); }
      x.n++; if (x.w[r.derby.w] !== undefined) x.w[r.derby.w]++;
    });
    sel.innerHTML = '';
    sel.appendChild(new Option('🏆 Mọi derby (' + recs.length + ')', ''));
    order.forEach(function (x) {
      var d = derbyById(x.id);
      sel.appendChild(new Option('🏆 ' + (d ? d.name : x.name) + ' (' + x.n + ')', x.id));
      if (d) [['a', d.a + ' thắng'], ['b', d.b + ' thắng'], ['d', '🤝 Hoà']].forEach(function (o) {
        if (x.w[o[0]]) sel.appendChild(new Option('\u00a0\u00a0\u00a0· ' + o[1] + ' (' + x.w[o[0]] + ')', x.id + '|' + o[0]));
      });
    });
    if (hf.derby && !Array.prototype.some.call(sel.options, function (o) { return o.value === hf.derby; })) hf.derby = '';
    sel.value = hf.derby;
  }
  function fillSportFilter() {
    var sp = $('hfSport');
    sp.innerHTML = '';
    sp.appendChild(new Option('Mọi môn', ''));
    E.MAPS.forEach(function (m) { sp.appendChild(new Option(m.icon + ' ' + m.name, m.id)); });
    if (ED) ED.ids().forEach(function (id) { var m = E.MAP_BY_ID[id]; sp.appendChild(new Option(m.icon + ' ' + m.name + ' ✏️', id)); });
    if (hf.sport && !E.MAP_BY_ID[hf.sport]) hf.sport = '';
  }
  (function () {
    var sp = $('hfSport');
    fillSportFilter();
    [['hTab', 'tab'], ['hfMode', 'mode'], ['hfLevel', 'level'], ['hfResult', 'result']].forEach(function (o) {
      $(o[0]).addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; hf[o[1]] = b.dataset.v; Snd.click(); buildHistory(); });
    });
    sp.addEventListener('change', function () { hf.sport = sp.value; buildHistory(); });
    $('hfDerby').addEventListener('change', function () { hf.derby = $('hfDerby').value; buildHistory(); });
    $('hfSort').addEventListener('change', function () { hf.sort = $('hfSort').value; buildHistory(); });
    $('hSelect').addEventListener('click', function () { hSel = hSel ? null : {}; Snd.click(); buildHistory(); });
    $('hSelAll').addEventListener('click', function () {
      var pick = filtered().filter(hasHL), allOn = pick.every(function (r) { return hSel[r.id]; });
      hSel = {};
      if (!allOn) pick.forEach(function (r) { hSel[r.id] = true; });
      Snd.click(); buildHistory();
    });
    $('hDelSel').addEventListener('click', function () {
      var list = filtered().filter(function (r) { return hasHL(r) && hSel && hSel[r.id]; });
      if (list.length) deleteHL(list);
    });
  })();

  // ---------- highlight video (MP4) ----------
  // The video is made frame by frame instead of being filmed off the screen: every frame is drawn exactly 1/30 s of
  // highlight after the previous one and handed to the phone's video encoder (WebCodecs: H.264, or VP9 when there is
  // no H.264), then written into an MP4 file (mp4.js). However slow the phone, the video plays smoothly.
  // It is made in the background, on a canvas of its own (VideoScene): the game goes on meanwhile.
  // Without WebCodecs it falls back to filming the screen while the highlight plays (MediaRecorder; MP4 if it can).
  var EXPORT_W = 1280, VIDEO_FPS = 30;
  // the first of these the phone's encoder takes: Full HD first (H.264 High, Main, Baseline; then VP9), else 720p,
  // with a generous bit rate so the lines and the text stay sharp
  var VIDEO_SETUPS = [
    [1920, 1080, 6000000, [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.420028', 'avc'], ['vp09.00.40.08', 'vp9']]],
    [1280, 720, 4000000, [['avc1.64001f', 'avc'], ['avc1.4d001f', 'avc'], ['avc1.42001f', 'avc'], ['vp09.00.31.08', 'vp9']]]];
  function pickEncoder() {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined' || !window.BGMP4) return Promise.resolve(null);
    var list = [];
    VIDEO_SETUPS.forEach(function (s) { s[3].forEach(function (c) { list.push({ codec: c[0], kind: c[1], width: s[0], height: s[1], bitrate: s[2] }); }); });
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve(null);
      var c = list[i++], cfg = { codec: c.codec, width: c.width, height: c.height, bitrate: c.bitrate, framerate: VIDEO_FPS };
      if (c.kind === 'avc') cfg.avc = { format: 'avc' };
      return VideoEncoder.isConfigSupported(cfg).then(function (r) { return r.supported ? { cfg: cfg, kind: c.kind } : next(); }, next);
    }
    return next();
  }
  function recorderMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported || !canvas.captureStream) return '';
    var l = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < l.length; i++) if (MediaRecorder.isTypeSupported(l[i])) return l[i];
    return '';
  }
  function stamp(ms) { var d = new Date(ms); return d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()); }
  function blobBytes(b) {
    if (b.arrayBuffer) return b.arrayBuffer().then(function (x) { return new Uint8Array(x); });
    return new Promise(function (res) { var r = new FileReader(); r.onload = function () { res(new Uint8Array(r.result)); }; r.readAsArrayBuffer(b); });
  }
  // browser: collect the pieces and download them as one file
  function blobSink(name, type) {
    var parts = [];
    return {
      push: function (b) { parts.push(b); },
      abort: function () { parts = []; },
      done: function () {
        var url = URL.createObjectURL(new Blob(parts, { type: type })), a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        return Promise.resolve(name);
      }
    };
  }
  // app: hand the pieces to Android (at most 384 KB at a time), which writes them into Movies/Ballgames
  function nativeSink(N, name, publicDir, type) {
    var where = N.videoBegin(name, !!publicDir, type), q = Promise.resolve(), ok = true;
    if (!where) return null;
    return {
      push: function (b) {
        var o = 0;
        function piece() {
          if (o >= b.size || !ok) return null;
          var part = b.slice(o, o + 393216); o += 393216;
          return blobBytes(part).then(function (u8) { if (!N.videoChunk(HL.toB64(u8))) ok = false; return piece(); });
        }
        q = q.then(piece);
      },
      abort: function () { q = q.then(function () { N.videoAbort(); }); },
      done: function () { return q.then(function () { if (!ok) { N.videoAbort(); return ''; } return N.videoEnd() ? where : ''; }); }
    };
  }
  // Android 9 and older ask for the storage permission; without it the video goes to the app's own folder
  function storageAllowed(N) {
    if (!N.needsStoragePermission || !N.needsStoragePermission()) return Promise.resolve(true);
    return new Promise(function (res) {
      window.__perm = function (ok) { window.__perm = null; res(!!ok); };
      N.requestStoragePermission();
    });
  }
  function exportFailed(msg) { dialog('Không tạo được video', msg, [['OK', 1, 'green']], 1); }
  function exportHighlight(hl, from) {
    var N = window.BGNative && typeof window.BGNative.videoBegin === 'function' ? window.BGNative : null;
    if (G.exportJob) { toast('Đang tạo một video khác, đợi xong nhé'); return; }
    G.exportJob = { cancel: function () { } }; // taken: one video at a time
    pickEncoder().then(function (enc) {
      var mime = enc ? 'video/mp4' : recorderMime();
      if (!mime) { G.exportJob = null; exportFailed('Trình duyệt / điện thoại này chưa hỗ trợ tạo video từ game.'); return; }
      var name = 'ballgames-highlight-' + stamp(hl.match.date) + (mime.indexOf('mp4') >= 0 ? '.mp4' : '.webm'), type = mime.split(';')[0];
      return (N ? storageAllowed(N) : Promise.resolve(true)).then(function (pub) {
        var sink = N ? nativeSink(N, name, pub, type) : blobSink(name, type);
        if (!sink) { G.exportJob = null; exportFailed('Không mở được thư mục để lưu video.'); return; }
        $('exportBar').classList.remove('hidden'); exportProgress(0);
        if (enc) { encodeInBackground(hl, enc, sink); toast('⬇️ Đang tạo video, bạn cứ chơi tiếp nhé'); }
        else { G.exporting = true; resize(); filmScreen(hl, from, mime, sink); }
      });
    });
  }
  function exportDone(sink, cancelled, failed) {
    if (G.exporting) { G.exporting = false; resize(); }
    G.exportJob = null;
    $('exportBar').classList.add('hidden');
    if (cancelled || failed) { sink.abort(); toast(cancelled ? 'Đã huỷ tạo video' : '⚠️ Không tạo được video'); return; }
    sink.done().then(function (where) { toast(where ? '✅ Đã lưu video: ' + where : '⚠️ Không lưu được video'); });
  }
  // The video's own canvas, view and copy of everything the highlight player draws from. To draw a frame the game's
  // state is swapped for the video's, the frame is drawn, and the game's state comes back (all within one go).
  var SCENE_KEYS = ['state', 'hlp', 'world', 'parts', 'skinFx', 'flash', 'trails', 'rwxv', 'looks', 'demo', 'fade', 'fadeDir', 'fadeBlack',
    'shake', 'excite', 'noteT', 'note', 'armT', 'screenFlash', 'silent', 'audioLog', 'audioClock'];
  function VideoScene(w, h) {
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    var s = Math.min(w / W, h / E.H);
    this.view = { s: s, ox: (w - W * s) / 2, oy: (h - E.H * s) / 2, cw: w, ch: h, dpr: 1 };
    this.clock = 0;
    this.g = { state: 'done', hlp: null, world: null, parts: [], skinFx: null, flash: null, trails: [[], []], rwxv: null, looks: null, demo: false, fade: 0,
      fadeDir: 0, fadeBlack: false, shake: 0, excite: 0, noteT: 0, note: '', armT: [0, 0, 0, 0], screenFlash: 0, silent: true, audioLog: [], audioClock: 0 };
  }
  VideoScene.prototype.run = function (fn) {
    var live = {}, i, k, lv = view, lc = ctx, lk = clock;
    for (i = 0; i < SCENE_KEYS.length; i++) { k = SCENE_KEYS[i]; live[k] = G[k]; G[k] = this.g[k]; }
    view = this.view; ctx = this.ctx; clock = this.clock;
    try { return fn(); } finally {
      for (i = 0; i < SCENE_KEYS.length; i++) { k = SCENE_KEYS[i]; this.g[k] = G[k]; G[k] = live[k]; }
      this.clock = clock; view = lv; ctx = lc; clock = lk;
    }
  };
  // the highlight player started inside a scene (no screens)
  function sceneHighlight(hl) {
    G.hlp = { hl: hl, from: 'video', exporting: true, bg: true, ci: -1, k: 0, n: 0, speed: 1, hold: 0, c: null, f: new Float32Array(FS),
      back: null, elapsed: 0, total: hlDuration(hl) };
    G.looks = hl.match.looks; G.demo = false; G.state = 'highlight';
    loadClip(0);
    G.fade = 1; G.fadeDir = -1;
  }
  // next slice of work soon, without the long waits browsers give timers of pages in the background
  var slicePort = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null, sliceQ = [];
  if (slicePort) slicePort.port1.onmessage = function () { var f = sliceQ.shift(); if (f) f(); };
  function soon(f) { if (slicePort) { sliceQ.push(f); slicePort.port2.postMessage(0); } else setTimeout(f, 0); }
  // frame by frame in the background, in short slices between the game's own frames (shorter while a match is on)
  function encodeInBackground(hl, pick, sink) {
    var chunks = [], desc = null, failed = null, cancelled = false, n = 0, dt = 1 / VIDEO_FPS, encoder, finished = false;
    var scene = new VideoScene(pick.cfg.width, pick.cfg.height);
    try {
      encoder = new VideoEncoder({
        output: function (chunk, meta) {
          var d = meta && meta.decoderConfig && meta.decoderConfig.description;
          if (d && !desc) desc = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d);
          var data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
          chunks.push({ data: data, key: chunk.type === 'key' });
        },
        error: function (e) { failed = e || new Error('encoder'); }
      });
      encoder.configure(pick.cfg);
    } catch (e) { exportDone(sink, false, true); return; }
    G.exportJob = { cancel: function () { cancelled = true; } };
    scene.run(function () { sceneHighlight(hl); });
    var total = Math.max(1, Math.ceil(scene.g.hlp.total * VIDEO_FPS));
    function slice() {
      var t0 = performance.now(), budget = inGame() ? 6 : 25;
      while (!finished && !cancelled && !failed && performance.now() - t0 < budget && encoder.encodeQueueSize < 6) {
        var drawn = scene.run(function () { G.audioClock = n / VIDEO_FPS; update(dt); if (!G.hlp) return false; render(dt); return true; });
        if (!drawn) { finished = true; break; } // the last clip is over
        var vf = new VideoFrame(scene.canvas, { timestamp: Math.round(n * 1e6 / VIDEO_FPS), duration: Math.round(1e6 / VIDEO_FPS) });
        encoder.encode(vf, { keyFrame: n % (VIDEO_FPS * 2) === 0 });
        vf.close(); n++;
      }
      exportProgress(Math.min(0.97, n / total));
      if (!finished && !cancelled && !failed) {
        if (encoder.encodeQueueSize >= 6) setTimeout(slice, 4); else soon(slice); // let the encoder catch up
        return;
      }
      if (cancelled || failed) { try { encoder.close(); } catch (e) { /* already closed */ } exportDone(sink, cancelled, true); return; }
      encoder.flush().then(function () {
        encoder.close();
        if (!chunks.length || (pick.kind === 'avc' && !desc)) throw new Error('no video');
        var mux = new BGMP4.Muxer({ width: pick.cfg.width, height: pick.cfg.height, fps: VIDEO_FPS, codec: pick.kind, description: desc });
        chunks.forEach(function (c) { mux.add(c.data, c.key); });
        chunks = null;
        exportProgress(0.98);
        // the sounds written down while the frames were drawn become the video's sound track
        return soundtrack(scene.g.audioLog, n / VIDEO_FPS).then(function (a) {
          if (a) { mux.setAudio(a); a.frames.forEach(function (f) { mux.addAudio(f.data, f.n); }); }
          sink.push(new Blob(mux.parts(), { type: 'video/mp4' }));
          exportDone(sink, false, false);
        });
      }).catch(function () { exportDone(sink, false, true); });
    }
    slice();
  }
  // ---------- the video's sound ----------
  // The game's own sound effects are played into an offline audio context at the times written down (audio.js render),
  // then encoded: AAC where the phone has it, Opus otherwise. Without either the video is saved without sound.
  var AUDIO_RATE = 48000, AUDIO_BPS = 128000, AUDIO_CODECS = [['mp4a.40.2', 'aac'], ['opus', 'opus']];
  function pickAudio() {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return Promise.resolve(null);
    var i = 0;
    function next() {
      if (i >= AUDIO_CODECS.length) return Promise.resolve(null);
      var c = AUDIO_CODECS[i++], cfg = { codec: c[0], sampleRate: AUDIO_RATE, numberOfChannels: 2, bitrate: AUDIO_BPS };
      if (c[1] === 'aac') cfg.aac = { format: 'aac' };
      return AudioEncoder.isConfigSupported(cfg).then(function (r) { return r.supported ? { cfg: cfg, kind: c[1] } : next(); }, next);
    }
    return next();
  }
  // resolves to { codec, sampleRate, channels, description, bitrate, frames: [{ data, n }] }, or null (no sound)
  function soundtrack(log, seconds) {
    return pickAudio().then(function (pick) {
      if (!pick || !log || !log.length) return null;
      return Snd.render(log, seconds).then(function (buf) {
        if (!buf) return null;
        return new Promise(function (res, rej) {
          var frames = [], desc = null, per = pick.kind === 'aac' ? 1024 : 960;
          var enc = new AudioEncoder({
            output: function (chunk, meta) {
              var d = meta && meta.decoderConfig && meta.decoderConfig.description;
              if (d && !desc) desc = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d);
              var data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
              frames.push({ data: data, n: chunk.duration ? Math.round(chunk.duration * AUDIO_RATE / 1e6) : per });
            },
            error: rej
          });
          enc.configure(pick.cfg);
          var L = buf.getChannelData(0), R = buf.getChannelData(1), step = 4800;
          for (var o = 0; o < buf.length; o += step) {
            var k = Math.min(step, buf.length - o), planar = new Float32Array(k * 2);
            planar.set(L.subarray(o, o + k), 0); planar.set(R.subarray(o, o + k), k);
            var ad = new AudioData({ format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(o / AUDIO_RATE * 1e6), data: planar });
            enc.encode(ad); ad.close();
          }
          enc.flush().then(function () {
            enc.close();
            if (!frames.length || (pick.kind === 'aac' && !desc)) { res(null); return; }
            res({ codec: pick.kind, sampleRate: AUDIO_RATE, channels: 2, description: desc, bitrate: AUDIO_BPS, frames: frames });
          }, rej);
        });
      });
    }).catch(function () { return null; }); // no sound rather than no video
  }
  // the old way, for phones without WebCodecs: film the screen while the highlight plays at normal speed
  function filmScreen(hl, from, mime, sink) {
    var stream = canvas.captureStream(VIDEO_FPS), rec, cancelled = false;
    try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3000000 }); } catch (e) { rec = null; }
    if (!rec) { stream.getTracks().forEach(function (t) { t.stop(); }); exportDone(sink, false, true); return; }
    rec.ondataavailable = function (e) { if (e.data && e.data.size) sink.push(e.data); };
    rec.onstop = function () { stream.getTracks().forEach(function (t) { t.stop(); }); exportDone(sink, cancelled, false); };
    G.exportJob = { cancel: function () { cancelled = true; endHighlight(); } };
    playHighlight(hl, from, true);
    G.hlp.onEnd = function () { if (rec.state !== 'inactive') rec.stop(); };
    rec.start(1000);
  }
  function exportProgress(f) { $('exportPct').textContent = Math.max(0, Math.min(99, Math.floor(f * 100))) + '%'; }
  $('exportCancel').addEventListener('click', function () { if (G.exportJob) G.exportJob.cancel(); });
  $('hlClose').addEventListener('click', function () { Snd.click(); if (G.state === 'fullvid') closeFullVideo(); else closeHighlight(); });
  $('hlSpdBtn').addEventListener('click', function () {
    Snd.click();
    var h = G.hlp;
    if (!h || h.exporting) return;
    h.spdIdx = ((h.spdIdx || 0) + 1) % HL_SPEEDS.length;
    var uSpd = HL_SPEEDS[h.spdIdx];
    h.speed = inSlow(h.c, h.k / HL.RATE) ? Math.min(uSpd, REPLAY_SLOW) : uSpd;
    hlSpdRefresh();
  });
  $('hlPrevBtn').addEventListener('click', function () { Snd.click(); hlPrev(); });
  $('hlAgainBtn').addEventListener('click', function () { Snd.click(); hlAgain(); });
  $('hlNextBtn').addEventListener('click', function () { Snd.click(); hlNext(); });

  // ---------- simulation ----------
  function updateBot(b, w) { var t0 = performance.now(); var r = b.update(w); G.botMs += performance.now() - t0; return r; }
  function runPhysics(dt) {
    var w = G.world; if (!w) return;
    G.acc += dt * settings.speed * (w.arena.timeScale || 1);
    var n = 0, pr = G.pressed;
    while (G.acc >= DT && n < 10) {
      G.acc -= DT; n++;
      var celebrate = G.state === 'scored' && !G.demo;
      if (G.demo) { pr[0] = pr[1] = G.demoCtl[0](w); pr[2] = pr[3] = G.demoCtl[1](w); }
      else if (is4(G.mode)) { for (var k = 0; k < 4; k++) pr[k] = G.bots[k] ? updateBot(G.bots[k], w) : humanPress(k, w); }
      else if (G.mode === '2p') {
        var lp = G.bots[0] ? updateBot(G.bots[0], w) : humanPress(0, w), rp = G.bots[1] ? updateBot(G.bots[1], w) : humanPress(1, w);
        pr[0] = pr[1] = lp; pr[2] = pr[3] = rp;
      } else {
        var r = humanPress(0, w), bl = G.bot ? updateBot(G.bot, w) : false;
        if (G.me) { pr[0] = pr[1] = bl; pr[2] = pr[3] = r; } else { pr[0] = pr[1] = r; pr[2] = pr[3] = bl; }
      }
      if (celebrate) for (k = 0; k < 4; k++) pr[k] = w.players[k].team === G.scorer ? ((w.time * 1.5 + k * 0.37) % 1) < 0.12 : false;
      physicsStep(w, pr, celebrate, false);
      if (G.state !== 'play' && G.state !== 'scored' && !G.demo) break;
    }
    if (n >= 10) G.acc = 0;
  }
  // one physics step of the match with these presses, and everything that follows from it (sounds, weather, the
  // recording, saves, the score). quiet: an online host's real match - its sounds and ball trails come from what
  // is shown (the prediction), not from here.
  function physicsStep(w, pr, celebrate, quiet) {
    var k;
    if (G.cf && G.hlw && G.state === 'play' && !celebrate) G.cf.push(w, pr); // (to replay the last seconds without a save's press)
    var sc = E.stepPlayers(w, pr);
    // when each player last did something (saves): a press that counts - not one that only woke him, nor a button
    // held down past its time
    if (!celebrate && G.hlw) for (k = 0; k < 4; k++) if (w.players[k].press) G.pressT[k] = w.time;
    handleEvents(w, quiet);
    if (!G.demo) weatherStep(w);
    if (G.mode === 'tutorial') tutorialTick(DT, w);
    else if (G.mode === 'training') trainingTick(DT, w, sc);
    if (!G.demo && G.rec && (G.state === 'play' || G.state === 'scored')) {
      G.rec.push(w);
      if (G.fullRec && G.fullRec.cur && ((G.rec.n - 1) % HL.STEP === 0)) fullRecPush(w);
    }
    if (G.hlw && G.state === 'play') watchSaves(w);
    if (G.ts && G.state === 'play') statsStep(w);
    if (G.ps && G.state === 'play') countTouches(w);
    if (!quiet) pushTrails(w);
    w.events.length = 0;
    if (sc >= 0 && (G.state === 'play' || G.demo) && G.mode !== 'tutorial' && G.mode !== 'training') onScore(sc);
  }
  function pushTrails(w) {
    for (var bi = 0; bi < w.balls.length && bi < 2; bi++) {
      var tr = G.trails[bi]; tr.push(w.balls[bi].x, w.balls[bi].y);
      if (tr.length > 20) tr.splice(0, 2);
    }
  }

  // the screen has gone fully white: what comes next depends on the state the fade was started from
  function fadedOut() {
    if (netGuest()) { G.fadeDir = -1; return; }
    if (G.state === 'scored' || G.state === 'replay') nextRound();
    else if (G.state === 'highlight') hlAdvance();
    else G.fadeDir = -1; // nothing to switch to: the picture just comes back
  }
  function update(dt) {
    // Fades stand still while the game is paused. Pausing (X button, Android back, leaving the app) during the fade
    // after a point used to let it reach white while paused, so the next round never started: a white screen.
    if (G.state !== 'paused') {
      if (G.fadeDir) {
        G.fade += G.fadeDir * dt / 0.3;
        if (G.fade <= 0) { G.fade = 0; G.fadeDir = 0; G.fadeBlack = false; }
        else if (G.fade >= 1) { G.fade = 1; G.fadeDir = 0; fadedOut(); }
      } else if (G.fade >= 1) fadedOut(); // never stay on a white screen
    }
    // the music gets busier in the last 10 seconds of a timed match and during a golden goal
    Snd.setHype((G.state === 'play' || G.state === 'scored') && !G.demo && (G.golden || (G.clock > 0 && G.clock <= 10)));
    // (v4.3.2) the music stops while the match is paused (here, or by the host of an online match) and goes on after
    // it, however the pause ends (on with the match, back to the menu, ...)
    Snd.hold('pause', G.state === 'paused');
    G.shake = Math.max(0, G.shake - dt * 2.5);
    G.excite = Math.max(0, G.excite - dt * 0.45);
    if (G.crowdMood) { G.crowdMood.t -= dt; if (G.crowdMood.t <= 0) G.crowdMood = null; }
    if (G.noteT > 0) G.noteT -= dt;
    if (G.state === 'play' || G.state === 'scored' || playback()) weatherFrame(dt);
    updateParticles(dt);
    skinFxTick(dt);
    if (G.net) netTick();
    if (netGuest()) { netGuestUpdate(dt); return; }
    switch (G.state) {
      case 'menu':
        runPhysics(dt);
        if (G.demoNext > 0) { G.demoNext -= dt; if (G.demoNext <= 0) { startDemo(); G.fade = 1; G.fadeDir = -1; } }
        return;
      case 'intro':
        G.timer -= dt;
        if (G.timer <= 0) { G.state = 'play'; Snd.whistle(); if (netHosting()) G.net.sess.go(netRate()); }
        return;
      case 'scored':
        G.timer -= dt;
        runPhysics(dt * 0.35);
        if (G.timer <= 0 && !G.fadeDir && G.fade === 0 && G.state === 'scored') {
          captureGoalClip();
          if (prefs.replay && G.rec && G.rec.goal > 0 && startReplay()) return;
          if (matchWinner() >= 0) endMatch(); else G.fadeDir = 1;
        }
        return;
      case 'highlight':
        highlightStep(dt);
        return;
      case 'fullvid':
        fullVidStep(dt);
        return;
      case 'replay':
        var rp = G.replay, want = rp.k >= rp.slowFrom && rp.k <= rp.slowTo ? REPLAY_SLOW : 1;
        rp.speed += (want - rp.speed) * Math.min(1, dt * 8);
        rp.acc += dt * rp.speed / DT;
        var k0 = rp.k;
        while (rp.acc >= 1 && rp.k < rp.to) { rp.acc -= 1; rp.k++; }
        G.rec.apply(G.world, rp.k);
        if (k0 < rp.goal && rp.k >= rp.goal) goalFlash();
        for (var bi = 0; bi < G.world.balls.length && bi < 2; bi++) { var tr = G.trails[bi]; tr.push(G.world.balls[bi].x, G.world.balls[bi].y); if (tr.length > 20) tr.splice(0, 2); }
        if (rp.k >= rp.to && !G.fadeDir) endReplay();
        return;
      case 'play':
        if (trTour || (trainDrag && trainDrag.kind === 'ball')) return;
        G.roundT += dt; G.matchT += dt;
        if (G.clock > 0) {
          var before = G.clock;
          G.clock = Math.max(0, G.clock - dt);
          if (before > 10 && G.clock <= 10) { G.note = '⏱ 10 giây cuối!'; G.noteT = 1.4; }
          if (G.clock <= 5 && Math.ceil(G.clock) !== Math.ceil(before)) Snd.beep(false);
          if (G.clock === 0 && before > 0) {
            Snd.buzzer();
            if (uniqueLeader() >= 0) { endMatch(); return; }
            if (G.net) { G.golden = true; G.note = '⭐ BÀN VÀNG – ai ghi trước thì thắng!'; G.noteT = 2.4; } // (online: no vote, golden goal)
            else { startVote(); return; }
          }
        }
        if (G.state !== 'play') return;
        if (netHosting()) netHostPlay(dt); else runPhysics(dt);
        redropTick();
        // on slow phones fall back to cheaper planners instead of dropping frames
        G.botWin += dt;
        if (G.botWin >= 1) {
          if (G.botMs > 220) {
            var all = [G.bot].concat(G.bots);
            all.forEach(function (b) { if (b && b.level === 'hard') b.setLevel('hardLite'); else if (b && b.level === 'hardLite' && G.botMs > 400) b.setLevel('normal'); });
          }
          G.botMs = 0; G.botWin = 0;
        }
    }
  }

  // ---------- (v4.5) the score effects of the ball skins (⚙️ Cài đặt, on by default) ----------
  // A point scored with a skinned ball (in the sports with a football, where the skin shows) sets off the skin's own
  // effect, live and again when the highlight is played (not in the quick replay): things raining down or floating up,
  // and the side that conceded blown up, charred, gilded, turned into snowmen...
  // G.skinFx = { kind, t, x, y: where the ball went in, pl: what each player has become ('' | 'gone' | 'char' | 'gold' |
  //   'snow' | 'googly' | 'wood'), plT: since when, rain: how long things rain down, acc, boom }
  // (v4.7) every sport's ball shows the skin, and sets off its effect, as the football does
  var FX_RAIN = { tennis: [2.2, 26], donut: [2.2, 20], snow: [3, 55], planet: [2.6, 14] };
  var BALLOON_COLS = ['#ffd23f', '#ffd23f', '#ffd23f', '#ff8fb1', '#7fd3ff', '#9be37b', '#ffb02e'];
  var RAINBOW = ['#ff4d4d', '#ff9f1c', '#ffe14f', '#5ad65a', '#4fb3ff', '#7d5cff', '#e45cff'];
  var FX_BOUNCY = { tennis: 0.62, donut: 0.35, ball8: 0.55, seed: 0.25, chunk: 0.2, coin: 0.4, shard: 0.3, chip: 0.35 };
  var BALL_ICON = { soccer: '⚽', basket: '🏀', football: '🏈', volley: '🏐', beach: '🎈', bomb: '💣' };
  function ballSkin(w) {
    var m = w && w.arena.map;
    if (!m || !D.skinnable(m.ball)) return ''; // (v4.7: every sport's ball, a custom sport's one-colour ball aside)
    var sk = !G.demo && G.looks ? G.looks.ball : Meta.D.ball;
    return sk && sk !== 'classic' ? sk : '';
  }
  // the players of the side that conceded (4 players each on his own: everybody but the scorer)
  function losersOf(w, team, credit) {
    var out = [];
    for (var i = 0; i < 4; i++) { var p = w.players[i]; if (p.active && (G.mode === 'ffa' ? i !== credit : p.team !== team)) out.push(i); }
    return out;
  }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  // one player bursts into pieces of a kind ('seed': watermelon, 'drop': orange juice, 'coin': gold, 'shard': glass)
  var SHARD_COLS = ['rgba(214,243,255,0.85)', 'rgba(178,228,250,0.8)', 'rgba(236,250,255,0.9)', 'rgba(150,212,240,0.8)'];
  function burstPlayer(p, kind) {
    var x = p.x, y = p.y - 20 * p.sc, i, a, sp;
    G.skinFx.pl[p.id] = 'gone';
    var n = kind === 'seed' ? 34 : (kind === 'drop' ? 46 : (kind === 'shard' ? 44 : 30));
    for (i = 0; i < n; i++) {
      a = rnd(-Math.PI, 0) + rnd(-0.4, 0.4); sp = rnd(250, 950);
      var col = kind === 'drop' ? pick(['#ffa31a', '#ffb733', '#ffc94d', '#ff9100']) : (kind === 'coin' ? '#f4c430' : (kind === 'shard' ? pick(SHARD_COLS) : '#1b1b1b'));
      addPart(x + rnd(-14, 14), y + rnd(-40, 40), Math.cos(a) * sp, Math.sin(a) * sp, rnd(1.6, 2.6), col, kind === 'drop' ? rnd(6, 12) : (kind === 'shard' ? rnd(7, 15) : rnd(7, 11)), 1500, kind);
      if (kind === 'shard') G.parts[G.parts.length - 1].n = i % 3; // (three shapes of a piece of glass)
    }
    if (kind === 'seed') for (i = 0; i < 10; i++) { a = rnd(-Math.PI, 0); sp = rnd(200, 700); addPart(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(1.4, 2.2), pick(['#ff4f5e', '#ff6b78', '#e8384a']), rnd(10, 16), 1500, 'chunk'); }
    if (kind === 'drop') addPart(x, GROUND - 2, 0, 0, 2.6, 'rgba(255,163,26,0.75)', 80 * p.sc, 0, 'puddle');
    if (kind === 'coin') for (i = 0; i < 16; i++) { a = rnd(0, TAU); sp = rnd(80, 400); addPart(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.5, 1), '#fff3a0', rnd(10, 18), 0, 'shine'); }
    if (kind === 'shard') for (i = 0; i < 14; i++) { a = rnd(0, TAU); sp = rnd(60, 380); addPart(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.4, 0.9), '#ffffff', rnd(9, 16), 0, 'shine'); }
    for (i = 0; i < 12; i++) { a = rnd(0, TAU); addPart(x, y, Math.cos(a) * rnd(60, 220), Math.sin(a) * rnd(60, 220), rnd(0.5, 0.9), 'rgba(255,255,255,0.7)', rnd(10, 18), 0, 'smoke'); }
    if (kind !== 'shard') sfx('explode');
  }
  function skinFxStart(w, b, team, credit) {
    G.skinFx = null;
    if (prefs.skinFx === false || G.demo || !w || !b) return;
    var kind = ballSkin(w); if (!kind) return;
    var fx = G.skinFx = { kind: kind, t: 0, x: Math.max(40, Math.min(W - 40, b.x)), y: Math.min(b.y, GROUND - 20), pl: ['', '', '', ''], plT: [0, 0, 0, 0],
      rain: FX_RAIN[kind] ? FX_RAIN[kind][0] : 0, acc: 0, boom: false };
    var los = losersOf(w, team, credit), i, a;
    switch (kind) {
      case 'smiley':
        for (i = 0; i < 28; i++) addPart(rnd(40, W - 40), GROUND + rnd(30, 330), rnd(-25, 25), -rnd(150, 260), rnd(3.2, 4.4), pick(BALLOON_COLS), rnd(22, 32), -25, 'balloon');
        break;
      case 'watermelon': los.forEach(function (i) { burstPlayer(w.players[i], 'seed'); }); break;
      case 'orange': los.forEach(function (i) { burstPlayer(w.players[i], 'drop'); }); break;
      case 'rainbow':
        for (i = 0; i < 46; i++) { a = rnd(0, TAU); var sp = rnd(60, 420); addPart(fx.x, fx.y, Math.cos(a) * sp, Math.sin(a) * sp - 60, rnd(0.8, 1.7), RAINBOW[i % 7], rnd(10, 22), 120, 'shine'); }
        for (i = 0; i < 7; i++) addPart(fx.x, fx.y, 0, 0, 0.5 + i * 0.12, RAINBOW[i], 12 + i * 5, 0, 'ring');
        sfx('star', 1);
        break;
      case 'eight': // the break shot: the 15 balls fly out from where the ball went in
        for (i = 1; i <= 15; i++) { a = -Math.PI / 2 + rnd(-1.2, 1.2); addPart(fx.x, fx.y - 10, Math.cos(a) * rnd(300, 900), Math.sin(a) * rnd(300, 900), rnd(2.2, 3), '#fff', 15, 1400, 'ball8'); G.parts[G.parts.length - 1].n = i; }
        sfx('post');
        break;
      case 'snow':
        los.slice(0, Math.random() < 0.5 ? 1 : 2).forEach(function (i) {
          fx.pl[i] = 'snow';
          var p = w.players[i];
          for (var k = 0; k < 16; k++) { var q = rnd(0, TAU); addPart(p.x, GROUND - 90 * p.sc, Math.cos(q) * rnd(60, 260), Math.sin(q) * rnd(60, 260), rnd(0.5, 1), '#ffffff', rnd(12, 22), 0, 'smoke'); }
        });
        sfx('freeze');
        break;
      case 'fire':
        los.forEach(function (i) {
          fx.pl[i] = 'char';
          var p = w.players[i];
          for (var k = 0; k < 14; k++) addPart(p.x + rnd(-20, 20), p.y + rnd(-60, 20), rnd(-40, 40), -rnd(80, 220), rnd(0.6, 1.3), pick(['#ff7a1a', '#ffb02e', '#e8463c']), rnd(6, 11), -200, 'spark');
        });
        sfx('explode');
        break;
      case 'eye':
        los.forEach(function (i) { fx.pl[i] = 'googly'; });
        sfx('boing', 900);
        break;
      case 'gold':
        los.forEach(function (i) { fx.pl[i] = 'gold'; });
        sfx('coin');
        break;
      case 'glass': // (v4.7) the side that conceded shatters into pieces of glass
        los.forEach(function (i) { burstPlayer(w.players[i], 'shard'); });
        sfx('shatter');
        break;
      case 'wood': // (v4.7) ... or is turned to wood, in a puff of sawdust and chips
        los.forEach(function (i) {
          fx.pl[i] = 'wood';
          var p = w.players[i], y = p.y - 20 * p.sc;
          for (var k = 0; k < 14; k++) { var q = rnd(0, TAU); addPart(p.x, y, Math.cos(q) * rnd(60, 240), Math.sin(q) * rnd(60, 240), rnd(0.5, 1), 'rgba(226,196,150,0.75)', rnd(10, 18), 0, 'smoke'); }
          for (k = 0; k < 12; k++) { q = rnd(-Math.PI, 0); var sp = rnd(200, 650); addPart(p.x + rnd(-12, 12), y + rnd(-30, 30), Math.cos(q) * sp, Math.sin(q) * sp, rnd(1.4, 2.2), pick(['#c98d55', '#a86b34', '#ddb07c']), rnd(6, 10), 1500, 'chip'); }
        });
        sfx('knock');
        break;
      case 'disco': G.excite = Math.max(G.excite, 1.6); sfx('cheer'); break;
    }
  }
  // each frame: things raining down, the gilded players bursting, the disco crowd kept going
  function skinFxTick(dt) {
    var fx = G.skinFx, w = G.world;
    if (!fx) return;
    fx.t += dt;
    if (fx.rain > fx.t && FX_RAIN[fx.kind]) {
      fx.acc += dt * FX_RAIN[fx.kind][1];
      while (fx.acc >= 1) {
        fx.acc--;
        if (fx.kind === 'tennis') addPart(rnd(0, W), -rnd(20, 120), rnd(-80, 80), rnd(100, 400), 3, '#d7f238', rnd(11, 15), 1300, 'tennis');
        else if (fx.kind === 'donut') addPart(rnd(0, W), -rnd(20, 120), rnd(-60, 60), rnd(80, 300), 3, pick(['#ff8fc7', '#f6e7d8', '#6b3e26', '#ffb3d9']), rnd(16, 22), 1200, 'donut');
        else if (fx.kind === 'snow') addPart(rnd(-100, W + 100), -rnd(10, 60), rnd(-30, 30), rnd(110, 210), 5, '#fff', rnd(5, 11), 0, 'flake');
        else if (fx.kind === 'planet') { var v = rnd(700, 1000); addPart(rnd(300, W + 500), -rnd(0, 250), -v * 0.75, v * 0.55, 1.6, '#fff', rnd(5.5, 8.5), 0, 'streak'); }
      }
    }
    if (fx.kind === 'gold' && !fx.boom && fx.t > 0.85 && w) {
      fx.boom = true;
      for (var i = 0; i < 4; i++) if (fx.pl[i] === 'gold') burstPlayer(w.players[i], 'coin');
      sfx('coin');
    }
    if (fx.kind === 'disco' && fx.t < 3.2) G.excite = Math.max(G.excite, 1.4);
    if (fx.t > 8) G.skinFx = null;
  }
  // behind the players: the disco lights, the eyes in the sky
  function skinFxBack(c, x0, x1, w) {
    var fx = G.skinFx;
    if (!fx) return;
    var k = Math.min(1, fx.t * 3) * Math.max(0, Math.min(1, (4.5 - fx.t) * 1.5));
    if (k <= 0) return;
    if (fx.kind === 'disco') D.disco(c, x0, x1, clock, k, !!w.arena.map.crowd);
    else if (fx.kind === 'eye') { var b = w.balls[0]; D.skyEyes(c, x0, x1, clock, b ? b.x : fx.x, b ? b.y : fx.y, k); }
    else if (fx.kind === 'planet') D.night(c, x0, x1, k);
  }
  // ---------- particles & events ----------
  function addPart(x, y, vx, vy, life, col, size, g, kind) {
    if (G.parts.length > 560) return;
    G.parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, col: col, size: size, g: g, kind: kind, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 14 });
  }
  function confetti(x, y, team, col) {
    col = col || teamCol(team);
    var cols = [col.main, '#ffffff', '#ffd23f', col.dark];
    x = Math.max(80, Math.min(W - 80, x)); y = Math.min(y, GROUND - 40);
    for (var i = 0; i < 90; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 400 + Math.random() * 700;
      addPart(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 1.6 + Math.random() * 0.8, cols[i % 4], 7 + Math.random() * 7, 900, 'conf');
    }
  }
  function sparks(x, y, n, col) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, sp = 200 + Math.random() * 350;
      addPart(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.22 + Math.random() * 0.12, col || '#ffffff', 4 + Math.random() * 3, 0, 'spark');
    }
  }
  function dust(x, y, n) {
    var col = G.world ? G.world.arena.map.ground2 : '#999';
    for (var i = 0; i < n; i++) addPart(x + (Math.random() - 0.5) * 30, y - 4, (Math.random() - 0.5) * 220, -Math.random() * 160, 0.35 + Math.random() * 0.2, col, 6 + Math.random() * 6, 600, 'dust');
  }
  function explosion(x, y) {
    for (var i = 0; i < 70; i++) {
      var a = Math.random() * TAU, sp = 200 + Math.random() * 900;
      addPart(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 200, 0.6 + Math.random() * 0.6, ['#ffb02e', '#e8463c', '#fff6a0', '#5a5a5a'][i % 4], 10 + Math.random() * 14, 500, 'dust');
    }
  }
  function updateParticles(dt) {
    var ps = G.parts;
    for (var i = ps.length - 1; i >= 0; i--) {
      var p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.kind === 'conf') { p.vx *= 1 - 1.5 * dt; if (p.vy > 220) p.vy = 220; }
      // (v4.5: the things of the score effects) bouncing on the ground, landing, floating
      var bo = FX_BOUNCY[p.kind];
      if (bo !== undefined && p.y + p.size * 0.8 > GROUND && p.vy > 0) { p.y = GROUND - p.size * 0.8; p.vy = p.vy > 120 ? -p.vy * bo : 0; p.vx *= 0.75; p.vr *= 0.6; if (!p.vy) p.g = 0; }
      if (p.kind === 'drop' && p.y > GROUND - 2) p.life = 0;
      if (p.kind === 'flake') p.x += Math.sin(p.rot * 0.8) * 30 * dt;
      if (p.kind === 'balloon') p.vx += Math.sin(p.rot * 0.5) * 20 * dt;
      if (p.y > GROUND + 40) p.y = GROUND + 40;
    }
  }
  // a sound effect: played, or written down with its time when a video's soundtrack is being made (G.audioLog)
  function sfx(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (G.silent) { if (G.audioLog) G.audioLog.push({ t: G.audioClock, fn: fn, args: args }); return; }
    Snd[fn].apply(Snd, args);
  }
  // sound and particles of one engine event (in the match, and again when a highlight is played)
  function eventFx(e) {
    switch (e.t) {
      case 'kick': case 'head':
        sfx('kick', e.v, e.boost); sparks(e.x, e.y, Math.min(9, 2 + (e.v / 250) | 0), e.boost ? '#ffb02e' : null);
        if (e.v > 1100) { G.shake = Math.max(G.shake, 0.3); G.excite = Math.max(G.excite, 0.35); }
        break;
      case 'hand': // (v4.4: basketball - a slap of the hands)
        sfx('slap', e.v, e.boost); sparks(e.x, e.y, Math.min(9, 2 + (e.v / 250) | 0), e.boost ? '#ffb02e' : null);
        if (e.v > 1100) { G.shake = Math.max(G.shake, 0.3); G.excite = Math.max(G.excite, 0.35); }
        break;
      case 'swish': sfx('swish', e.v); break; // the ball through the net
      case 'inbound': sfx('whistle'); sparks(e.x, e.y, 8); break; // (v4.4-v4.5 only: highlights kept from then still play it)
      case 'body': sfx('bounce', e.v * 0.6); break;
      case 'bounce': sfx('bounce', e.v); if (e.v > 380) dust(e.x, e.y, 4); break;
      case 'wall': sfx('bounce', e.v * 0.8); break;
      case 'post': sfx('post'); sparks(e.x, e.y, 4); break;
      case 'obj': if (e.e >= 1) { sfx('boing', e.v); sparks(e.x, e.y, 6, '#ffd23f'); } else { sfx('bounce', e.v); sparks(e.x, e.y, 3); } break;
      case 'shield': sfx('shield'); sparks(e.x, e.y, 6, '#7fe3ff'); break;
      case 'jump': sfx('jump'); dust(e.x, e.y, 3); break;
      case 'explode': sfx('explode'); explosion(e.x, e.y); G.shake = 1.4; break;
      case 'pickup': sfx(e.type === 'freeze' ? 'freeze' : 'pickup'); sparks(e.x, e.y, 12, '#ffd23f'); break;
      case 'respawn': sparks(e.x, e.y, 8); break;
      // written down by the weather (its sounds are played where it happens): heard again in highlights
      case 'thunder': sfx('thunder'); break;
      case 'rumble': sfx('rumble'); break;
      case 'whoosh': sfx('whoosh'); break;
    }
  }
  function handleEvents(w, quiet) {
    var ev = w.events;
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (!quiet) eventFx(e);
      if (e.t === 'pickup' && !G.demo) { var info = E.ITEMS[e.type]; G.note = info.icon + ' ' + whoName(e.id) + ': ' + info.name + '!'; G.noteT = 1.4; }
      if (e.t === 'respawn' && !G.demo && G.state === 'play') { G.note = 'TUNG BÓNG!'; G.noteT = 1.2; sfx('whistle'); }
      if (e.t === 'inbound' && !G.demo && G.state === 'play') { G.note = '🏀 Bóng ra ngoài · ' + (e.id >= 0 ? whoName(e.id) : (e.team ? 'bên phải' : 'bên trái')) + ' phát bóng'; G.noteT = 1.4; }
    }
  }
  // the names over the score of a highlight: one per side (one per player with 4 players free for all);
  // a bot is named by its level ("🤖 Bot Khó")
  // (i: the bot's slot - its side with 2 players - for its own level; none: the bot of a match against the bot)
  function botLabel(i) { var lv = i >= 0 && G.botLv && G.botLv[i] ? G.botLv[i] : G.cfg.level; return '🤖 Bot ' + (LEVEL_LABEL[lv] || ''); }
  function slotName(i) { return G.bots[i] && !(G.derbyNames && i < 2) ? botLabel(i) : nameOf(i); }
  function sideNames() {
    if (G.mode === 'ffa') return [0, 1, 2, 3].map(slotName);
    if (G.mode === 'team4') return [[0, 1], [2, 3]].map(function (p) {
      var a = slotName(p[0]), b = slotName(p[1]);
      return a === b && G.bots[p[0]] ? a + ' ×2' : a + ' + ' + b;
    });
    if (G.mode === 'bot') return G.me ? [botLabel(), nameOf(0)] : [nameOf(0), botLabel()];
    return [slotName(0), slotName(1)];
  }
  function whoName(id) {
    if (is4(G.mode)) return slotName(id);
    var team = slotTeam(id);
    if (soloish(G.mode)) return team === G.me ? nameOf(0) : botLabel();
    return slotName(team);
  }

  // ---------- drawing ----------
  // what each player of a match looks like, taken when it starts and kept with its highlights
  function matchLooks() {
    if (G.net && G.net.host) return netLooks();
    var four = is4(G.mode), people = [], k, dl = G.mode === '2p' ? derbyLooksFor(G.cfg) : null;
    if (four) for (k = 0; k < 4; k++) people.push(G.bots[k] ? { bot: true } : { p: k });
    else if (dl) for (k = 0; k < 2; k++) people.push({ look: dl[k] }); // (v4.6.1: a derby's two in their own outfits)
    else if (G.mode === '2p') for (k = 0; k < 2; k++) people.push(G.bots[k] ? { bot: true } : { p: k });
    else for (k = 0; k < 2; k++) people.push(k === G.me ? { p: 0 } : { bot: true });
    var res = looksFor(people, four);
    // (v4.6.1) and each with his own ball: the match takes them in turn, a round each (round 1: the left one's)
    if (dl) { res.balls = [dl[0].ball, dl[1].ball]; res.ball = res.balls[0]; }
    return res;
  }
  // the looks of a match from who plays where: people[k] (k: the slot with 4 players, the side with 2) =
  // { p: profile } | { look: what an online player sent } | { bot: true }. Everybody in his own colour (a side's two
  // bodies are one person); in 2 vs 2 the team's shorts tell the teams apart
  function looksFor(people, four) {
    var prof = people.map(function (x) { return x.look || Meta.profile(x.bot ? 'bot' : x.p); });
    var cols = distinctColors(prof.map(function (pr, k) { return { c: pr.color, bot: !!people[k].bot }; })).map(function (c) { return Meta.COLORS[c]; });
    var out = [], copy = function (c) { return { main: c.main, dark: c.dark }; };
    for (var i = 0; i < 4; i++) {
      var k = four ? i : slotTeam(i), pr = prof[k], col = cols[k];
      var L = { hat: pr.hat, hair: pr.hair, shirt: pr.shirt, col: copy(col), mark: copy(col), label: four ? slotName(i) : '',
        name: four ? slotName(i) : sideNames()[slotTeam(i)] }; // (the small name over him in the match)
      out.push(L);
    }
    var res = { four: four, ffa: G.mode === 'ffa', p: out, ball: Meta.D.ball, side: (four ? DEF_TEAM : cols).map(copy) };
    if (G.mode === 'team4') {
      // 2 vs 2 (v4.3): both players of a team in the team's colour - shirt and shorts - and the two teams apart
      var tc = teamColors().map(function (c) { return Meta.COLORS[c]; });
      out.forEach(function (L, i) { L.col = copy(tc[slotTeam(i)]); L.mark = copy(tc[slotTeam(i)]); });
      res.side = tc.map(copy);
      res.teamNames = tc.map(function (c) { return c.name.toUpperCase(); });
    }
    return res;
  }
  var DEMO_LOOK = { hat: 'none', hair: 'default', shirt: 'plain' };
  // the side cheering right now (scored, replay or highlight after the ball went in), or -1
  function goalMark(c) { for (var i = 0; i < c.marks.length; i++) if (c.marks[i].kind === 'goal') return c.marks[i]; return c.marks[0]; }
  function celebrating() {
    if (G.state === 'scored' || (G.state === 'replay' && G.replay && G.replay.k > G.rec.goal)) return G.scorer;
    var h = G.hlp;
    if (G.state === 'highlight' && h && h.c.kind === 'goal' && h.k / HL.RATE >= goalMark(h.c).t) return h.c.team;
    return -1;
  }
  function lookFor(i, p, w) {
    var m = w.arena.map, L = !G.demo && G.looks ? G.looks.p[i] : null, prof = L || DEMO_LOOK, col = L ? L.col : teamCol(p.team);
    var face = 'normal', frozen = w.fx.freeze[p.team] > 0, burnt = w.hz.stun[i] > 0, cheer = celebrating();
    if (burnt) { face = 'dizzy'; col = { main: '#3c3c3c', dark: '#202020' }; }
    else if (frozen) face = 'cold';
    else if (cheer >= 0) face = p.team === cheer ? 'happy' : 'sad';
    else if (Math.abs(p.a) > 1.4 && p.cT < 0.1) face = 'dizzy';
    else if (p.press) face = 'effort';
    var lk = { col: col, shorts: !burnt && L ? L.shorts : null, hat: prof.hat, hair: prof.hair, shirt: prof.shirt, num: L && G.looks.four ? i + 1 : p.role + 1, face: face, frozen: frozen,
      burnt: burnt, hairCol: burnt ? INK : (p.id % 2 ? '#5b3a1f' : INK), armT: G.armT[i], mapId: m.id, gear: m.gear || 'none' };
    // (v4.5) what the score effect of the ball has made of him
    var sf = G.skinFx ? G.skinFx.pl[i] : '';
    if (sf === 'char') { lk.burnt = true; lk.face = 'dizzy'; lk.col = { main: '#2b2b2b', dark: '#161616' }; lk.shorts = null; lk.hairCol = INK; }
    else if (sf === 'gold') { lk.gold = true; lk.goldT = G.skinFx.t; lk.shorts = null; lk.face = 'dizzy'; }
    else if (sf === 'wood') { lk.wood = true; lk.shorts = null; lk.face = 'dizzy'; lk.hairCol = '#6b3d16'; } // (v4.7)
    else if (sf === 'snow') { lk.snowman = true; lk.snowT = G.skinFx.t; }
    else if (sf === 'googly') lk.googly = clock;
    return lk;
  }
  // replay or highlight: recorded frames are being shown
  function playback() { return G.state === 'replay' || G.state === 'highlight' || G.state === 'fullvid'; }
  // weather shown on screen: live, or as recorded while a replay runs
  function wxView() { return playback() && G.rwxv ? G.rwxv : G.wxv; }
  function drawWorld(c, w, dt) {
    var A = w.arena, m = A.map, i, p;
    for (i = 0; i < 4; i++) G.armT[i] += ((w.players[i].press ? 1 : 0) - G.armT[i]) * Math.min(1, dt * 16);
    var wv = wxView();
    D.structures(c, A, 'back', targetColor);
    if (A.objs.length) { E.placeObjs(A, w.time); D.objects(c, A, clock); } // (a custom sport's objects, where they are now)
    D.shields(c, w, clock);
    D.craters(c, w.hz, clock);
    D.tornado(c, w.hz, clock);
    D.lightningWarn(c, wv.warn, clock);
    c.fillStyle = 'rgba(0,0,0,0.16)';
    var floorY = GROUND;
    for (i = 0; i < 4; i++) {
      p = w.players[i];
      if (!p.active || (G.skinFx && G.skinFx.pl[i] === 'gone')) continue;
      var hgt = Math.max(0, floorY - (p.y + COM_H * p.sc)), sk = Math.max(0.3, 1 - hgt / 500) * p.sc;
      c.beginPath(); c.ellipse(p.x, floorY + 3, 32 * sk, 7 * sk, 0, 0, TAU); c.fill();
    }
    var R = A.P.ballR;
    for (i = 0; i < w.balls.length; i++) {
      if (wv.bombGone) break;
      var b = w.balls[i], bh = Math.max(0, GROUND - b.y - R), bk = Math.max(0.25, 1 - bh / 600);
      c.beginPath(); c.ellipse(b.x, GROUND + 3, R * 1.1 * bk, R * 0.3 * bk, 0, 0, TAU); c.fill();
    }
    D.item(c, w.item, clock);
    D.magnet(c, w); // (magnet: faint pull lines from the ball to its holder)
    for (i = 0; i < 4; i++) if (w.players[i].active && !(G.skinFx && G.skinFx.pl[i] === 'gone')) D.player(c, w.players[i], lookFor(i, w.players[i], w));
    for (i = 0; i < w.balls.length; i++) {
      if (wv.bombGone) break;
      var skin = !G.demo && G.looks ? G.looks.ball : Meta.D.ball;
      var bb = w.balls[i], skinned = D.skinnable(m.ball), fire = w.fx.kick[bb.lastTeam] > 0 || (skin === 'fire' && skinned);
      D.trail(c, G.trails[i] || [], R, fire);
      D.ball(c, bb, m.ball, R, { skin: skinned ? skin : 'classic', fuse: A.type === 'bomb' ? w.bombT : -1, t: clock, col: m.ballCol, shape: A.P.shape, rc: A.P.shapeRc,
        zap: wv.zapBall === i ? wv.zap : 0 });
    }
    D.structures(c, A, 'front', targetColor, w.balls, w.time);
    D.bolt(c, wv.bolt);
    drawRedropSpots(c, w);
    D.bigMarks(c, w);
  }

  // ---------- HUD ----------
  function drawButton(c, col, label, x, y, r, down, ix, iy) {
    c.save(); c.translate(x, y);
    var k = down ? 0.92 : 1;
    D.circle(c, 0, 0, r * k); c.fillStyle = down ? col.dark : col.main; c.fill();
    c.lineWidth = Math.max(3, r * 0.07); c.strokeStyle = INK; c.stroke();
    D.circle(c, 0, 0, r * 0.72 * k); c.lineWidth = Math.max(2, r * 0.05); c.strokeStyle = 'rgba(255,255,255,0.45)'; c.stroke();
    D.textOutlined(c, label, ix * r * 0.14, iy * r * 0.12, r * (label.length > 1 ? 0.48 : 0.62), '#ffffff', col.dark);
    c.restore();
  }
  function scorePill(c, x, y, w, h, u, col, value, tag) {
    D.rrect(c, x, y, w, h, 3 * u); c.fillStyle = col.main; c.fill(); c.lineWidth = Math.max(2.5, u * 0.6); c.strokeStyle = INK; c.stroke();
    var s = String(value), len = s.length;
    if (tag) {
      var fs = (len >= 4 ? 4.9 : len === 3 ? 5.8 : 7) * u;
      D.textOutlined(c, tag, x + w * 0.28, y + h / 2 + u * 0.3, 3.4 * u, '#ffffff', INK);
      D.textOutlined(c, s, x + w * 0.68, y + h / 2 + u * 0.4, fs, '#ffffff', INK);
    } else {
      var fs2 = (len >= 4 ? 5.8 : len === 3 ? 6.8 : 8) * u;
      D.textOutlined(c, s, x + w / 2, y + h / 2 + u * 0.4, fs2, '#ffffff', INK);
    }
  }
  function tag(c, x, y, txt, col, fs) {
    var tw = c.measureText(txt).width, pw = tw + fs * 0.9, ph = fs * 1.4;
    D.rrect(c, x - pw / 2, y - ph / 2, pw, ph, ph / 2);
    c.fillStyle = col.main; c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
    c.lineWidth = Math.max(2, fs * 0.16); c.strokeStyle = col.dark; c.strokeText(txt, x, y + 1);
    c.fillStyle = '#ffffff'; c.fillText(txt, x, y + 1);
  }
  function hudTop(u) { return Math.max(8, u * 2); }
  function edgeY(x, u) {
    if (playback()) return barH(u) + 4; // under the replay's black bar
    var half = is4(G.mode) ? 38 * u : 22 * u + (G.mode === 'tutorial' || G.mode === 'training' ? 0 : Math.max(sideW[0], sideW[1]) + 2 * u); // (the scoreboard, with the names)
    return Math.abs(x - view.cw / 2) < half ? hudTop(u) + 11 * u + 7 * u : 3;
  }
  // over each player a small name (everybody wears his own colour, so the name is all that is needed), with a small
  // pointer in his colour; one above the top of the screen gets an arrow in his colour, his name and how high he is.
  // Small, but never under 14 px so it reads well on a phone (up to 20 px on a big screen)
  function drawPlayerMarks(c, u, w) {
    var v = view, hidden = playback() ? barH(u) : 4, fs = Math.round(Math.max(14, Math.min(20, 3.2 * u)));
    for (var i = 0; i < 4; i++) {
      var p = w.players[i];
      if (!p.active || (G.skinFx && G.skinFx.pl[i] === 'gone')) continue; // (v4.7: burst into pieces - no name over nobody)
      var L = G.looks && G.looks.p[i], col = L ? L.mark : teamCol(p.team);
      var name = G.mode === 'tutorial' || G.mode === 'training' || !L ? '' : (L.name !== undefined ? L.name : L.label); // (highlights of older versions: the 4-player labels)
      var top = 1e9, low = -1e9;
      for (var j = 0; j < E.NS; j++) { top = Math.min(top, p.sy[j] - p.rad[j]); low = Math.max(low, p.sy[j] + p.rad[j]); }
      var sx = v.ox + p.x * v.s, sy = v.oy + top * v.s;
      if (sy < hidden) {
        sx = Math.max(18, Math.min(v.cw - 18, sx));
        var ah = 14, ey = edgeY(sx, u), y = ey + ah + 3;
        c.beginPath(); c.moveTo(sx, ey); c.lineTo(sx - ah * 0.75, ey + ah); c.lineTo(sx + ah * 0.75, ey + ah); c.closePath();
        c.fillStyle = col.main; c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
        if (name) { D.textOutlined(c, name, sx, y + fs * 0.55, fs, '#ffffff', INK); y += fs * 1.15; }
        heightLabel(c, u, sx, y, E.GROUND - low);
      } else if (name) {
        // (above his hat, if he wears one - not on the American football pitch, where everybody wears a helmet)
        if (L.hat && L.hat !== 'none' && w.arena.map.gear !== 'helmet') sy -= 26 * p.sc * v.s;
        var ty = Math.max(fs * 0.7, sy - 8 - fs * 0.55), py = ty + fs * 0.6;
        c.beginPath(); c.moveTo(sx - 5, py); c.lineTo(sx + 5, py); c.lineTo(sx, py + 6); c.closePath();
        c.fillStyle = col.main; c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke();
        D.textOutlined(c, name, sx, ty, fs, '#ffffff', INK);
      }
    }
  }
  // balls above the top of the screen (or hidden under the replay bar) get an arrow and a dot
  function drawBallArrows(c, u, A, w) {
    var v = view, hidden = playback() ? barH(u) : 0;
    if (wxView().bombGone) return;
    for (var bi = 0; bi < w.balls.length; bi++) {
      var b = w.balls[bi], R = A.P.ballR, sy = v.oy + (b.y + R) * v.s;
      if (sy < hidden) {
        var sx = Math.max(20, Math.min(v.cw - 20, v.ox + b.x * v.s)), by0 = edgeY(sx, u) + 3;
        c.fillStyle = INK; c.beginPath(); c.moveTo(sx, by0); c.lineTo(sx - 9, by0 + 14); c.lineTo(sx + 9, by0 + 14); c.closePath(); c.fill();
        D.circle(c, sx, by0 + 26, 9); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
        heightLabel(c, u, sx, by0 + 37, E.GROUND - (b.y + R)); // (the bottom of the ball above the ground)
      }
    }
  }
  // a small "7,4m" under an arrow: how high above the ground (100 px = 1 m: a player is about 1.75 m tall); small,
  // but never under 14 px so it reads well on a phone (up to 21 px on a big screen)
  function heightM(px) { var m = Math.max(0, px) / 100; return (m < 10 ? m.toFixed(1).replace('.', ',') : String(Math.round(m))) + 'm'; }
  function heightLabel(c, u, x, top, px) {
    var fs = Math.round(Math.max(14, Math.min(21, 3.1 * u)));
    c.font = '900 ' + fs + 'px ' + D.FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    D.textOutlined(c, heightM(px), x, top + fs * 0.6, fs, '#ffffff', INK);
  }
  // ---------- re-drop warning ----------
  // a ball out of play (3 s) or lying still untouched (15 s) is dropped again in the middle: the last 3 seconds
  // are announced with a countdown, a beep each second and a dashed ring where it will come down
  var REDROP_WARN = 3;
  function redrops() {
    var w = G.world, out = [];
    if (!w || G.demo || G.mode === 'tutorial' || G.mode === 'training' || G.state !== 'play') return out;
    for (var i = 0; i < w.balls.length; i++) {
      var b = w.balls[i], left = Infinity;
      // a ball just flying over a goal for a moment is no warning (v4.6: basketball too again - no more inbounds)
      if (b.outT > 0.25) left = Math.min(left, E.OUT_TIME - b.outT);
      if (b.stillT > 0) left = Math.min(left, E.STILL_TIME - b.stillT);
      if (left <= REDROP_WARN && left > 0) out.push({ left: left, x: W / 2 + (w.balls.length > 1 ? (i === 0 ? -1 : 1) * E.twoBallGap(w.arena) : 0) });
    }
    return out;
  }
  function redropTick() {
    var r = redrops(), sec = r.length ? Math.ceil(Math.min.apply(null, r.map(function (x) { return x.left; }))) : 0;
    if (sec && sec !== G.redropSec) Snd.beep(false);
    G.redropSec = sec;
  }
  function drawRedropSpots(c, w) {
    var r = redrops();
    if (!r.length) return;
    var R = w.arena.P.ballR, pulse = 0.5 + 0.5 * Math.sin(clock * 8);
    r.forEach(function (d) {
      c.save(); c.globalAlpha = 0.6 + 0.4 * pulse;
      c.setLineDash([10, 8]); c.lineWidth = 5; c.strokeStyle = '#ffffff';
      D.circle(c, d.x, 150, R + 6); c.stroke();
      c.setLineDash([]); c.lineWidth = 2; c.strokeStyle = INK; D.circle(c, d.x, 150, R + 10); c.stroke();
      c.restore();
      D.textOutlined(c, String(Math.ceil(d.left)), d.x, 152, R * 1.1, '#ffd23f', INK);
    });
  }
  function drawRedropWarning(c, u, cx) {
    var r = redrops();
    if (!r.length) return;
    var sec = Math.ceil(Math.min.apply(null, r.map(function (x) { return x.left; })));
    D.textOutlined(c, '⚠️ Bóng sẽ được phát lại ở giữa sân sau ' + sec + ' giây', cx, view.ch * 0.24, 4.4 * u, '#ffd23f', INK);
  }
  function easeBack(t) { var s = 1.7; t -= 1; return t * t * ((s + 1) * t + s) + 1; }
  function fmtClock(s) { s = Math.ceil(s); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function banner(c, u, cx, y, title, sub, sc) {
    c.save(); c.translate(cx, y); c.scale(sc, sc);
    c.font = '900 ' + 7 * u + 'px ' + D.FONT;
    var tw = c.measureText(title).width + 10 * u;
    D.rrect(c, -tw / 2, -8 * u, tw, 16 * u, 4 * u); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = Math.max(3, u * 0.8); c.strokeStyle = INK; c.stroke();
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(title, 0, u * 0.5);
    if (sub) D.textOutlined(c, sub, 0, 13 * u, 4.2 * u, '#ffffff', INK);
    c.restore();
  }
  var sideW = [0, 0];
  function drawHUD(c, A, w) {
    var v = view, u = Math.min(v.ch / 100, v.cw / 178);
    if (G.state === 'menu' || !A) return;
    var cx = v.cw / 2, top = hudTop(u), bh = 11 * u, i;
    if (G.state === 'replay') { drawReplayHUD(c, u, cx); drawPlayerMarks(c, u, w); drawBallArrows(c, u, A, w); return; }
    if (G.state === 'highlight') { drawHighlightHUD(c, u, cx); drawPlayerMarks(c, u, w); drawBallArrows(c, u, A, w); return; }
    if (G.state === 'fullvid') { drawFullVidHUD(c, u, cx); drawPlayerMarks(c, u, w); drawBallArrows(c, u, A, w); return; }
    // scoreboard
    if (G.mode === 'tutorial' || G.mode === 'training') {
      // the coach / training bar takes the place of the scoreboard
    } else if (is4(G.mode)) {
      var maxS4 = Math.max(G.score[0], G.score[1], G.score[2], G.score[3]);
      var pw = (maxS4 >= 1000 ? 21 : maxS4 >= 100 ? 18 : 15) * u, gap = 1.5 * u;
      for (i = 0; i < 4; i++) {
        var px = i < 2 ? cx - 4 * u - (2 - i) * pw - (1 - i) * gap : cx + 4 * u + (i - 2) * (pw + gap);
        scorePill(c, px, top, pw, bh, u, slotColor(i), G.score[i], 'P' + (i + 1));
      }
    } else {
      var maxS2 = Math.max(G.score[0], G.score[1]);
      var pw2 = (maxS2 >= 1000 ? 23 : maxS2 >= 100 ? 19 : 15) * u;
      scorePill(c, cx - 3 * u - pw2, top, pw2, bh, u, teamCol(0), G.score[0]);
      scorePill(c, cx + 3 * u, top, pw2, bh, u, teamCol(1), G.score[1]);
      // who plays: the names beside the scores (a bot by its level)
      var names = sideNames(), room = cx - (11 * u + pw2);
      sideW[0] = barText(c, names[0], cx - (4.5 * u + pw2), top + bh / 2, 3.8 * u, '#ffffff', 'right', room);
      sideW[1] = barText(c, names[1], cx + (4.5 * u + pw2), top + bh / 2, 3.8 * u, '#ffffff', 'left', room);
    }
    if (G.mode !== 'tutorial' && G.mode !== 'training') {
      D.textOutlined(c, A.map.icon, cx, top + bh / 2, 5 * u, '#ffffff', 'rgba(0,0,0,0)');
      var info = G.target ? 'Chạm ' + G.target : (G.golden ? '⭐ BÀN VÀNG' : '⏱ ' + fmtClock(G.clock));
      var wxIcons = '';
      if (G.wx) for (var wk in G.wx.active) wxIcons += WX[wk].icon;
      var line2 = (G.mode === 'ffa' ? 'Điểm riêng · ' : G.mode === 'team4' ? '2 vs 2 · ' : '') + info + (G.modName ? ' · ' + G.modName : '') + (wxIcons ? ' · ' + wxIcons : '');
      D.textOutlined(c, line2, cx, top + bh + 3.6 * u, (G.clock > 0 && G.clock <= 10 ? 4.4 : 3.4) * u, G.clock > 0 && G.clock <= 10 ? '#ffd23f' : '#ffffff', INK);
      // active power-ups per side
      for (var t = 0; t < 2; t++) {
        var icons = D.powerIcons(w, t);
        if (icons) { c.fillStyle = INK; D.emoji(c, icons, cx + (t === 0 ? -1 : 1) * (is4(G.mode) ? 26 * u : 24 * u + sideW[t]), top + bh / 2, 4.6 * u); }
      }
    }
    // buttons sit in the corners, partly off-screen like the original
    var pad = Math.max(10, 3 * u);
    c.globalAlpha = 0.92;
    if (G.net && G.net.match) {
      // online: one button per device (anywhere on the screen), drawn on its own side
      var ms = G.net.slot, r1 = Math.max(34, 12.5 * u);
      if (ms >= 0) {
        var right = is4(G.mode) ? ms >= 2 : ms === 1, top4 = is4(G.mode) && ms % 2 === 1, bx1 = right ? v.cw - r1 * 0.82 : r1 * 0.82, by1 = top4 ? r1 * 0.82 : v.ch - r1 * 0.82;
        drawButton(c, slotColor(is4(G.mode) ? ms : ms * 2), is4(G.mode) ? 'P' + (ms + 1) : String(G.score[ms]), bx1, by1, r1, !!G.netPress, right ? -1 : 1, top4 ? 1 : -1);
      }
    } else if (is4(G.mode)) {
      var r4 = Math.max(30, 10.5 * u), o = r4 * 0.8;
      var lab = function (i) { return G.bots[i] ? '🤖' : 'P' + (i + 1); };
      drawButton(c, slotColor(0), lab(0), o, v.ch - o, r4, G.pressed[0], 1, -1);
      drawButton(c, slotColor(1), lab(1), o, o, r4, G.pressed[1], 1, 1);
      drawButton(c, slotColor(2), lab(2), v.cw - o, v.ch - o, r4, G.pressed[2], -1, -1);
      drawButton(c, slotColor(3), lab(3), v.cw - o, o, r4, G.pressed[3], -1, 1);
    } else {
      var r = Math.max(34, 12.5 * u);
      var me = G.mode === 'bot' ? G.me : 0, mx = me ? v.cw - r * 0.82 : r * 0.82; // (the player's button on his side)
      if (!(G.mode === '2p' && G.bots[me])) drawButton(c, teamCol(me), G.mode === 'tutorial' || G.mode === 'training' ? '●' : String(G.score[me]), mx, v.ch - r * 0.82, r, G.pressed[me * 2], me ? -1 : 1, -1);
      if (G.mode === '2p' && !G.bots[1]) drawButton(c, teamCol(1), String(G.score[1]), v.cw - r * 0.82, v.ch - r * 0.82, r, G.pressed[2], -1, -1);
    }
    c.globalAlpha = 1;
    // a side played by a bot: its box (BOT KHÓ...) in its corner
    var botBox = function (bt, lv) {
      var bx = bt ? v.cw - pad - 23 * u : pad, by = v.ch - pad - 9 * u;
      D.rrect(c, bx, by, 23 * u, 9 * u, 3 * u); c.fillStyle = G.pressed[bt * 2] ? teamCol(bt).dark : teamCol(bt).main; c.fill();
      c.lineWidth = Math.max(2.5, u * 0.6); c.strokeStyle = INK; c.stroke();
      D.textOutlined(c, 'BOT ' + LEVEL_NAMES[lv], bx + 11.5 * u, by + 4.7 * u, 3.6 * u, '#ffffff', INK);
    };
    if (G.mode === 'bot' && G.bot) botBox(1 - G.me, G.cfg.level);
    if (G.mode === '2p') for (var bs = 0; bs < 2; bs++) if (G.bots[bs]) botBox(bs, G.botLv[bs]);
    drawPlayerMarks(c, u, w);
    drawBallArrows(c, u, A, w);
    // banners
    if (G.state === 'intro') {
      var ti = Math.min(1, (1.6 - G.timer) / 0.35), sc = easeBack(ti);
      var title = A.map.icon + ' ' + A.map.name.toUpperCase();
      var subTxt = G.modName ? 'Biến thể: ' + G.modName : 'Ván ' + G.round;
      if (!G.modName && A.P.arm) subTxt += ' · ✋ Bấm: vung tay' + (A.farX > 0 ? ' · ném từ sân nhà +2' : ''); // (v4.4)
      var lb = G.looks && G.looks.balls; // (v4.6.1) a derby: whose ball this round is played with (where a ball shows its skin)
      if (lb && lb[0] !== lb[1] && D.skinnable(A.map.ball) && G.derbyNames) subTxt += ' · ' + (BALL_ICON[A.map.ball] || '⚽') + ' Bóng của ' + G.derbyNames[(Math.max(1, G.round) - 1) % 2];
      banner(c, u, cx, v.ch * 0.36, title, subTxt, sc);
    } else if (G.state === 'scored' && (G.scorer >= 0 || G.noPoint)) {
      var t2 = Math.min(1, (1.9 - G.timer) / 0.4), s2 = easeBack(t2);
      var wcol = G.noPoint ? '#ffd23f' : (G.mode === 'ffa' && G.credit >= 0 ? pCol(G.credit).main : teamCol(G.scorer).main);
      var sub = G.sub;
      if (G.noPoint) { /* nobody scores */ }
      else if (G.mode === 'ffa') sub = (G.credit >= 0 ? nameOf(G.credit) + ' +' + (G.pts || 1) : 'Không ai được điểm') + (G.sub ? ' · ' + G.sub : '');
      else if (G.mode === 'team4') sub = (G.scorer === 0 ? nameOf(0) + ' + ' + nameOf(1) : nameOf(2) + ' + ' + nameOf(3)) + ' +' + (G.pts || 1) + (G.sub ? ' · ' + G.sub : '');
      c.save(); c.translate(cx, v.ch * 0.38); c.scale(s2, s2); c.rotate(-0.06);
      D.textOutlined(c, G.word, 0, 0, 16 * u, wcol, '#ffffff');
      if (sub) D.textOutlined(c, sub, 0, 12 * u, 5.2 * u, '#ffffff', INK);
      c.restore();
    }
    drawRedropWarning(c, u, cx);
    if (G.noteT > 0 && G.note && G.state !== 'intro') {
      var s3 = easeBack(Math.min(1, (1.4 - G.noteT) / 0.3));
      c.save(); c.translate(cx, v.ch * (G.state === 'scored' || G.mode === 'tutorial' || G.mode === 'training' ? 0.62 : 0.3)); c.scale(Math.max(0, s3), Math.max(0, s3));
      D.textOutlined(c, G.note, 0, 0, 7 * u, '#ffd23f', INK);
      c.restore();
    }
  }
  // The black film bars of a replay or highlight. All their text is written inside the bars, so nothing covers the
  // pitch: the holes of the film run along the outer edge, the text in the rest of the bar.
  var SLOW_TXT = '🐢 QUAY CHẬM';
  function barH(u) { return 10 * u; }
  function barTextY(u) { return 6.1 * u; } // middle of the text band of the top bar (the bottom bar mirrors it)
  // the black film bars (`top` = the top one's height, the bottom one's by default)
  function replayBars(c, u, top) {
    var v = view, bar = barH(u), hole = 1.4 * u;
    c.fillStyle = 'rgba(0,0,0,0.82)'; c.fillRect(0, 0, v.cw, top || bar); c.fillRect(0, v.ch - bar, v.cw, bar);
    c.fillStyle = 'rgba(255,255,255,0.8)';
    for (var x = 10; x < v.cw; x += 26) { c.fillRect(x, 0.7 * u, 12, hole); c.fillRect(x, v.ch - 0.7 * u - hole, 12, hole); }
    return bar;
  }
  function textW(txt, fs) { ctx.font = '900 ' + fs + 'px ' + D.FONT; return ctx.measureText(txt).width; }
  // text in a bar, aligned left / right / center at x; shrunk to fit `room` when given; returns its width
  function barText(c, txt, x, y, fs, fill, align, room) {
    if (!txt) return 0;
    var w = textW(txt, fs);
    if (room && w > room) { fs *= Math.max(0.55, room / w); w = textW(txt, fs); }
    D.textOutlined(c, txt, align === 'left' ? x + w / 2 : (align === 'right' ? x - w / 2 : x), y, fs, fill, '#000000');
    return w;
  }
  // a team colour that reads on the black bar
  function onBlack(col) { return lum(col.main) > 0.25 ? col.main : '#ffffff'; }
  // middle of the bottom bar: the moment's word ("VÀO! ✔", "CỨU THUA!"…) while it flashes, otherwise the commentary
  function barMiddle(c, u, y, text, room) {
    var fl = G.flash;
    if (fl && fl.t < 1.7) barText(c, fl.txt, view.cw / 2, y, 4.4 * u * (0.7 + 0.3 * easeBack(Math.min(1, fl.t / 0.25))), onBlack(fl.col), 'center', room);
    else if (text) barText(c, text, view.cw / 2, y, 4 * u, '#ffffff', 'center', room);
  }
  function drawReplayHUD(c, u, cx) {
    var v = view, pad = 3 * u;
    replayBars(c, u);
    var ty = barTextY(u), by = v.ch - ty;
    barText(c, '🎬 PHÁT LẠI', pad, ty, 3.8 * u, '#ff5050', 'left');
    if (G.replay && G.replay.speed < 0.7) barText(c, SLOW_TXT, pad, by, 3.4 * u, '#ffd23f', 'left');
    var tw = netGuest() ? 0 : barText(c, 'Chạm để bỏ qua ⏭', v.cw - pad, by, 3.2 * u, '#ffffff', 'right'); // (only the host can skip it)
    barMiddle(c, u, by, G.noPoint ? G.word : (G.sub || G.word), v.cw - 2 * (Math.max(textW(SLOW_TXT, 3.4 * u), tw) + pad) - 4 * u);
  }

  // Coordinate graph wrapping the training pitch when settings are open
  function drawTrainGraph(c, w) {
    var tr = G.train; if (!tr) return;
    c.save();
    // Minor & major grid lines in world coordinates (x: 0..1600, height above GROUND: 0..700)
    c.lineWidth = 1;
    for (var gx = 0; gx <= W; gx += 100) {
      var majX = gx % 200 === 0;
      c.strokeStyle = majX ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.10)';
      c.beginPath(); c.moveTo(gx, 60); c.lineTo(gx, GROUND); c.stroke();
      if (majX) D.textOutlined(c, String(gx), gx, GROUND + 18, 17, '#ffffff', INK);
    }
    for (var hy = 100; hy <= 700; hy += 100) {
      var gy = GROUND - hy;
      c.strokeStyle = hy % 200 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)';
      c.beginPath(); c.moveTo(0, gy); c.lineTo(W, gy); c.stroke();
      D.textOutlined(c, String(hy), 34, gy, 16, '#ffd23f', INK);
    }
    // Random ball spawn zone box
    if (tr.randPos) {
      var rx = tr.ballXMin, rw = Math.max(8, tr.ballXMax - tr.ballXMin);
      var ry = GROUND - tr.ballYMax, rh = Math.max(8, tr.ballYMax - tr.ballYMin);
      c.fillStyle = 'rgba(255,210,63,0.12)';
      c.fillRect(rx, ry, rw, rh);
      c.setLineDash([10, 6]); c.lineWidth = 3; c.strokeStyle = '#ffd23f';
      c.strokeRect(rx, ry, rw, rh);
      c.setLineDash([]);
      D.textOutlined(c, '🎲 Vùng bóng (' + tr.ballXMin + '–' + tr.ballXMax + ', ' + tr.ballYMin + '–' + tr.ballYMax + ')', rx + rw / 2, ry - 14, 17, '#ffd23f', INK);
    }
    // Live ball coordinate badge & drag ring
    var b = w.ball, bh = Math.round(GROUND - b.y), bx = Math.round(b.x);
    c.setLineDash([6, 4]); c.lineWidth = 2.5; c.strokeStyle = '#ffffff';
    c.beginPath(); c.arc(b.x, b.y, w.arena.P.ballR + 10, 0, TAU); c.stroke();
    c.setLineDash([]);
    D.textOutlined(c, '⚽ (' + bx + ', ' + bh + ')', b.x, b.y - w.arena.P.ballR - 22, 18, '#ffffff', INK);
    // Live opponent coordinate badges
    for (var oi = 2; oi <= 3; oi++) {
      var op = w.players[oi];
      if (!op.active) continue;
      D.textOutlined(c, '🛡️ x=' + Math.round(op.x), op.x, op.y - 96 * op.sc, 17, '#7fe3ff', INK);
    }
    c.restore();
  }

  // ---------- render ----------
  var lastT = 0, clock = 0;
  function render(dt) {
    var v = view, c = ctx, w = G.view || G.world, A = w ? w.arena : null, m = A ? A.map : E.MAPS[0];
    clock += dt;
    c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    var gy = v.oy + GROUND * v.s;
    var grad = c.createLinearGradient(0, 0, 0, gy);
    grad.addColorStop(0, m.sky[0]); grad.addColorStop(1, m.sky[1]);
    c.fillStyle = grad; c.fillRect(0, 0, v.cw, v.ch);
    var shx = 0, shy = 0;
    if (G.shake > 0) { shx = (Math.random() - 0.5) * 16 * G.shake; shy = (Math.random() - 0.5) * 10 * G.shake; }
    c.setTransform(v.dpr * v.s, 0, 0, v.dpr * v.s, v.dpr * (v.ox + shx), v.dpr * (v.oy + shy));
    var x0 = -v.ox / v.s - 30, x1 = (v.cw - v.ox) / v.s + 30, bottom = (v.ch - v.oy) / v.s + 30;
    var crowdOpts = w ? { seed: G.crowdSeed || 0, cols: [(w.p && w.p[0] && w.p[0].col) || '#ef5b5b', (w.p && w.p[1] && w.p[1].col) || '#3fb4ea'] } : null;
    D.background(c, m, x0, x1, bottom, clock, G.excite, G.crowdMood, crowdOpts);
    if (w && G.skinFx) skinFxBack(c, x0, x1, w);
    if (isDark()) { var top = -v.oy / v.s - 30; c.fillStyle = 'rgba(6, 12, 32, 0.38)'; c.fillRect(x0, top, x1 - x0, bottom - top); }
    // (v4.6) rain: live from the world, in a replay or highlight from its frames
    var rk = !w || G.demo ? 0 : (playback() ? (G.rwxv && G.rwxv.rain) || 0 : E.rainLevel(w.hz));
    Snd.setRain(G.state === 'play' || G.state === 'scored' || G.state === 'intro' || playback() ? rk : 0);
    if (w) {
      drawWorld(c, w, dt);
      if (G.mode === 'training' && G.train && !G.train.graphHidden) drawTrainGraph(c, w);
      if (rk > 0) D.rainSplash(c, rk, x0, x1, GROUND, clock);
      for (var i = 0; i < G.parts.length; i++) {
        var q = G.parts[i], k = q.life / q.max;
        c.globalAlpha = Math.min(1, k * 2);
        c.fillStyle = q.col;
        if (q.kind === 'ring') { c.strokeStyle = q.col; c.lineWidth = 3 + 7 * k; D.circle(c, q.x, q.y, q.size + (1 - k) * 110); c.stroke(); }
        else if (q.kind === 'conf') { c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2); c.restore(); }
        else if (q.kind === 'smoke') { D.circle(c, q.x, q.y, q.size * (1.8 - k)); c.fill(); }
        else if (q.kind === 'spark' || q.kind === 'dust') { D.circle(c, q.x, q.y, q.size * (q.kind === 'spark' ? k : 1)); c.fill(); }
        else D.fxPart(c, q, k, clock); // (v4.5: the score effects)
      }
      c.globalAlpha = 1;
      if (G.flash && playback()) G.flash.t += dt; // its word is written in the bottom bar, the rings stay around the ball
    }
    c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    if (w && !G.demo) {
      var wv = wxView();
      D.rain(c, rk, v.cw, v.ch, clock);
      D.fog(c, wv.fog, v.cw, v.ch, clock);
      var sf = playback() ? (wv.bolt ? 0.6 * Math.max(0, 1 - wv.bolt.age / 0.35) : 0) : G.screenFlash;
      if (sf > 0) { c.fillStyle = 'rgba(255,255,240,' + Math.min(0.85, sf) + ')'; c.fillRect(0, 0, v.cw, v.ch); }
    }
    drawHUD(c, A, w);
    // the game fades through white; a highlight (and the way back from it) through black, like a video
    if (G.fade > 0) { c.fillStyle = (G.state === 'highlight' || G.fadeBlack ? 'rgba(8,10,14,' : 'rgba(255,255,255,') + G.fade + ')'; c.fillRect(0, 0, v.cw, v.ch); }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
    lastT = now;
    var t0 = performance.now();
    if (!G.frozen) update(dt); // (frozen: the tests look at one moment)
    // (v4.7) the players screen, choosing the ball: the next sport's ball on the cards every 1.3 s
    if (G.screen === 'profiles' && profTab === 'ball' && (pvBallT += dt) > 1.3) { pvBallT = 0; pvBall = (pvBall + 1) % PV_BALLS.length; drawCards(); }
    var t1 = performance.now();
    render(dt);
    var t2 = performance.now();
    G.perfUpd += (t1 - t0 - G.perfUpd) * 0.05; G.perfRen += (t2 - t1 - G.perfRen) * 0.05;
  }

  // the custom sports' screens: what they need from here
  if (ED) ED.init({ show: show, dialog: dialog, toast: toast, isDark: isDark, prefs: prefs, savePrefs: savePrefs, refreshMenu: refreshMenu,
    startTest: function (id) { show(null); startMatch({ mode: 'bot', level: 'normal', fmt: 't90', maps: [id], mods: false, items: true, itemList: [NORMAL].concat(ITEM_IDS), weather: false, side: 'L', test: true }); },
    // a custom sport deleted: off the ticked sports (soccer if none is left)
    removed: function (id) { var i = prefs.maps.indexOf(id); if (i >= 0) prefs.maps.splice(i, 1); if (!prefs.maps.length) prefs.maps = ['soccer']; savePrefs(); },
    // (v4.6.1) how many matches of the history a custom sport was played in (its count from before v4.6.1)
    playsOf: function (id) { return HL.history().filter(function (r) { return !r.test && r.maps && r.maps.indexOf(id) >= 0; }).length; },
    added: function (id) { if (prefs.maps.indexOf(id) < 0) { prefs.maps.push(id); savePrefs(); } } });
  refreshMenu();
  startDemo();
  show('menu');
  if (!Meta.D.tutorialDone && !Meta.D.tutorialSkipped) show('firstRun');
  if (Sync) Sync.ready(); // (v4.8: begin automatic cross-device sync if a shared code is set)
  setTimeout(function () { checkUpdate(true); }, 1200); // (v4.6.1: the Android app - a newer version released?)
  requestAnimationFrame(frame);
  window.__game = G;
  // for the automated tests: step the game without waiting for the screen
  window.__api = { startMatch: startMatch, startTutorial: startTutorial, startTraining: startTraining, toMenu: toMenu, endMatch: endMatch, onScore: onScore,
    step: function (dt, n) { for (var i = 0; i < (n || 1); i++) update(dt); },
    render: function (dt) { render(dt); }, // (for the tests: one picture, at once)
    derbyTop: function (d, side) { return derbyTop(d, side); }, // (for the tests: a derby's top 5 wins of one player)
    rate: function (st, result, margin, m) { return rate(st, result, margin, m); }, // (for the tests: v4.6 ratings)
    rateMatch: function (i) { return rateMatch(i); },
    version: GAME_VERSION, checkUpdate: function (ask) { return checkUpdate(ask); }, // (v4.6.1)
    // the score and the time / target the highlight shows right now
    hlInfo: function () { var h = G.hlp; return h ? { score: hlScoreAt(h.c, h.k / HL.RATE), info: hlInfoAt(h.c, h.k / HL.RATE), t: h.k / HL.RATE } : null; },
    weather: { trigger: triggerWeather, start: startPhenomenon, strike: doStrike } };
})();
