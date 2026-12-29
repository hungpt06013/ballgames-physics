/* Pure Node test for Sân tập (Training Ground v4.7.2) – no external dependencies */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var root = path.resolve(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');

// 1. HTML structure & button placement (only Cứu thua drill, settings bar & hide/show button)
var iHist = html.indexOf('data-act="history"');
var iTrain = html.indexOf('data-act="training"');
var iDerby = html.indexOf('data-act="derby"');
assert(iHist > 0 && iTrain > iHist && iDerby > iTrain,
  'Training button must between History and Derby');
assert(html.indexOf('🏋<small>Sân tập</small>') > 0, 'Training button label');
assert(html.indexOf('id="training"') > 0, 'Training overlay exists');
var trainBlock = html.slice(html.indexOf('id="training"'), html.indexOf('id="vote"'));
assert(trainBlock.indexOf('stickyBar') > 0, 'Training overlay must have stickyBar');
['trainHud', 'trainHeader', 'trainRetry', 'trainCfgTog', 'trainGraphTog', 'trainHelp', 'trainSaveBar', 'tsRandPos', 'tsRandSpd', 'tsRandAng',
  'tsBallXMin', 'tsBallXMax', 'tsBallYMin', 'tsBallYMax', 'tsSpdMin', 'tsSpdMax', 'tsAngMin', 'tsAngMax',
  'tsBallX', 'tsBallY', 'tsSpd', 'tsAng', 'tsLeanDir', 'tsLeanDeg', 'tsCrouchOn', 'tsCrouchT',
  'tsOppCnt', 'tsOppBot', 'tsOppX', 'tsOppX2', 'tsOppSc'].forEach(function (id) {
  assert(html.indexOf('id="' + id + '"') > 0, 'Missing element #' + id);
});
assert(html.indexOf('id="trainRetry"') < html.indexOf('id="trainCfgTog"') &&
  html.indexOf('id="trainCfgTog"') < html.indexOf('id="trainGraphTog"'),
  'trainTop order must be Retry -> CfgTog -> GraphTog');
['trainFreeBar', 'trainCallBall', 'trainGoalTog', 'trainSubSeg'].forEach(function (id) {
  assert(html.indexOf('id="' + id + '"') < 0, 'Removed element still present: #' + id);
});
console.log('ok   HTML structure & v4.7.2 controls');

// 2. Engine normal match & initial leanOnce determinism check
var E = require(path.join(root, 'www/engine.js'));
var wNorm = E.createWorld('soccer', E.DEFAULT_SETTINGS, 42, {});
assert.strictEqual(wNorm.players[0].leanOnce, null, 'Normal match has no leanOnce');
wNorm.ball.x = wNorm.ball.prevX = 40;
wNorm.ball.y = wNorm.ball.prevY = E.GROUND - 100;
wNorm.ball.vx = -400; wNorm.ball.vy = 0;
assert.strictEqual(E.stepPlayers(wNorm, [false, false, false, false]), 1, 'Normal soccer goal must still score');

// Test leanOnce applies ONLY to first lean, then returns to normal ~16 deg sway
[-1, 1].forEach(function (dir) {
  var w = E.createWorld('soccer', E.DEFAULT_SETTINGS, 7, {});
  var p = w.players[0];
  p.x = 225; p.y = E.GROUND - E.COM_H; p.a = 0; p.w = 0;
  p.phase = (dir < 0 ? Math.PI : 0) - w.time * 2.1;
  p.leanOnce = { t0: w.time, dir: dir, amp: (35 / 1.42) * Math.PI / 180 };
  E.shapes(p);
  var h1 = 0, h2 = 0, h3 = 0;
  for (var i = 0; i < 600; i++) {
    E.stepPlayers(w, [false, false, false, false]);
    var aDeg = p.a * 180 / Math.PI;
    if (w.time < 1.55) h1 = Math.max(h1, aDeg * dir);
    else if (w.time < 3.05) h2 = Math.max(h2, -aDeg * dir);
    else if (w.time < 4.55) h3 = Math.max(h3, aDeg * dir);
  }
  assert(h1 > 32 && h1 < 39, 'First lean should reach ~35 deg in chosen dir (' + dir + '), got ' + h1.toFixed(1));
  assert(h2 > 13 && h2 < 19, 'Second half-cycle must return to normal ~16 deg, got ' + h2.toFixed(1));
  assert(h3 > 13 && h3 < 19, 'Third half-cycle must stay at normal ~16 deg, got ' + h3.toFixed(1));
  assert.strictEqual(p.leanOnce, null, 'leanOnce clears after first half-cycle');
});
console.log('ok   Engine leanOnce applies once then keeps normal sway');

// 3. Full game.js Training Ground flow in a lightweight mock DOM
function makeEl(id) {
  var classes = new Set();
  var listeners = {};
  var el = {
    id: id || '',
    tagName: 'DIV',
    value: '0',
    textContent: '',
    innerHTML: '',
    style: {},
    dataset: {},
    children: [],
    firstChild: { textContent: '' },
    classList: {
      add: function () { for (var i = 0; i < arguments.length; i++) classes.add(arguments[i]); },
      remove: function () { for (var i = 0; i < arguments.length; i++) classes.delete(arguments[i]); },
      toggle: function (c, force) {
        if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); }
        else if (force) classes.add(c); else classes.delete(c);
      },
      contains: function (c) { return classes.has(c); }
    },
    addEventListener: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    dispatchEvent: function (ev) {
      if (!ev.target) ev.target = el;
      (listeners[ev.type] || []).forEach(function (fn) { fn.call(el, ev); });
    },
    appendChild: function (c) { this.children.push(c); return c; },
    querySelector: function (sel) {
      if (sel === '.trainBtns') { var d = makeEl(); el._btns = d; return d; }
      return makeEl();
    },
    querySelectorAll: function () { return []; },
    closest: function (sel) {
      if (sel === '[data-ld]' && el.dataset.ld !== undefined) return el;
      if (sel === '[data-oc]' && el.dataset.oc !== undefined) return el;
      return null;
    },
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 400 }; },
    getContext: function () {
      var noop = function () {};
      return { save: noop, restore: noop, scale: noop, translate: noop, rotate: noop, setTransform: noop, beginPath: noop, closePath: noop,
        moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, fill: noop, stroke: noop, fillRect: noop, strokeRect: noop,
        fillText: noop, strokeText: noop, setLineDash: noop, clearRect: noop,
        createLinearGradient: function () { return { addColorStop: noop }; },
        measureText: function () { return { width: 10 }; } };
    },
    blur: function () {},
    focus: function () {},
    setAttribute: function () {}
  };
  return el;
}

var els = {};
function getEl(id) { if (!els[id]) els[id] = makeEl(id); return els[id]; }
var storage = {};
var docListeners = {};
var ctx = {
  window: null,
  addEventListener: function () {},
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 1,
  Option: function (t, v) { var e = makeEl(); e.textContent = t; e.value = v; return e; },
  document: {
    getElementById: getEl,
    querySelector: function () { return makeEl(); },
    querySelectorAll: function () { return []; },
    createElement: function (tag) { var e = makeEl(); e.tagName = tag.toUpperCase(); return e; },
    addEventListener: function (ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); },
    documentElement: { dataset: {}, style: {} },
    hidden: false
  },
  localStorage: {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
    setItem: function (k, v) { storage[k] = String(v); },
    removeItem: function (k) { delete storage[k]; }
  },
  navigator: { userAgent: 'node' },
  location: { href: 'http://localhost/' },
  performance: { now: function () { return Date.now(); } },
  requestAnimationFrame: function () { return 1; },
  setTimeout: function () { return 1; },
  clearTimeout: function () {},
  setInterval: function () { return 1; },
  clearInterval: function () {},
  matchMedia: function () { return { matches: false, addEventListener: function () {} }; },
  BGP: E,
  BGAudio: new Proxy({ musicOn: false, sfxOn: false, quiet: true, ownReady: { then: function () {} }, customMusicFor: function () { return ''; } }, {
    get: function (t, k) { return k in t ? t[k] : function () {}; }
  }),
  BGDraw: new Proxy({ INK: '#1b2430', TAU: Math.PI * 2, FONT: 'sans-serif', skinnable: function () { return false; } }, {
    get: function (t, k) { return k in t ? t[k] : function () {}; }
  }),
  BGHL: { RATE: 30, history: function () { return JSON.parse(storage.bgp_history || '[]'); },
    saveMatch: function (r) { var h = JSON.parse(storage.bgp_history || '[]'); h.push(r); storage.bgp_history = JSON.stringify(h); },
    clearAll: function () {}, get: function () { return null; } },
  BGNet: null,
  BGOnline: null,
  BGEditor: null,
  BGMP4: null,
  console: console,
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, Number: Number, String: String, Boolean: Boolean,
  Float64Array: Float64Array, Int8Array: Int8Array, Uint8Array: Uint8Array, RegExp: RegExp, Error: Error,
  isNaN: isNaN, isFinite: isFinite, parseInt: parseInt, parseFloat: parseFloat, encodeURIComponent: encodeURIComponent, decodeURIComponent: decodeURIComponent
};
ctx.window = ctx;
ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'www/meta.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'www/game.js'), 'utf8'), ctx);

var G = ctx.__game, api = ctx.__api;
var envVer = (fs.readFileSync(path.join(root, 'android/version.env'), 'utf8').match(/VERSION_NAME=(\S+)/) || [])[1];
assert.strictEqual(api.version, envVer, 'GAME_VERSION must match android/version.env (' + envVer + ')');

// Check startTraining & state isolation
api.startTraining();
assert.strictEqual(G.mode, 'training');
assert.strictEqual(G.state, 'play');
assert.strictEqual(G.hlm, null);
assert.strictEqual(G.ps, null);
assert.strictEqual(G.ts, null);
assert(!els.trainHud.classList.contains('hidden'), 'trainHud should be visible');

// Save WITHOUT scoring in right goal must NOT increment score/streak
G.world.ball.touchT[0] = G.world.time;
G.world.ball.x = G.world.ball.prevX = 500;
G.world.ball.y = G.world.ball.prevY = E.GROUND - 200;
G.world.ball.vx = 100; G.world.ball.vy = -200;
api.step(1 / 60, 60);
assert.strictEqual(G.train.streak, 0, 'Clearing without scoring must NOT count as point');
assert.strictEqual(G.train.score, 0, 'Score stays 0 until scoring in opponent goal');
assert.strictEqual(G.train.saved, true, 'Saved state activates once cleared');

// Scoring in right goal AFTER defending DOES count!
G.world.ball.x = G.world.ball.prevX = E.W - 40;
G.world.ball.y = G.world.ball.prevY = E.GROUND - 100;
G.world.ball.vx = 400; G.world.ball.vy = 0;
api.step(1 / 60, 2);
assert.strictEqual(G.train.streak, 1, 'Defending then scoring increments streak');
assert.strictEqual(G.train.score, 1, 'Defending then scoring increments score');

// Scoring in right goal WITHOUT touching ball must NOT count
api.startTraining();
G.world.ball.touchT[0] = -1;
G.world.ball.x = G.world.ball.prevX = E.W - 40;
G.world.ball.y = G.world.ball.prevY = E.GROUND - 100;
G.world.ball.vx = 400; G.world.ball.vy = 0;
api.step(1 / 60, 2);
assert.strictEqual(G.train.score, 0, 'Scoring without touching/defending must not count');

// Conceding resets streak without touching history/stats/coins
G.train.streak = 3;
api.step(1 / 60, 70); // wait out rep done
G.world.ball.x = G.world.ball.prevX = 40;
G.world.ball.y = G.world.ball.prevY = E.GROUND - 100;
G.world.ball.vx = -400; G.world.ball.vy = 0;
api.step(1 / 60, 2);
assert.strictEqual(G.train.streak, 0, 'Conceding resets streak');
assert.strictEqual(ctx.BGHL.history().length, 0, 'Training must not record to history');
assert.strictEqual(ctx.BGMeta.stats().played, 0, 'Training must not increment played stats');
assert.strictEqual(ctx.BGMeta.coins(), 0, 'Training must not award coins');

// Hide/Show settings & graph buttons work independently
assert(!els.trainSaveBar.classList.contains('hidden'), 'Settings bar visible initially');
assert.strictEqual(G.train.graphHidden, false, 'Graph visible initially');
els.trainCfgTog.dispatchEvent({ type: 'click' });
assert(els.trainSaveBar.classList.contains('hidden'), 'Settings bar hidden after toggle');
assert.strictEqual(G.train.graphHidden, false, 'Hiding settings keeps graph visible');
els.trainGraphTog.dispatchEvent({ type: 'click' });
assert.strictEqual(G.train.graphHidden, true, 'Graph hidden after trainGraphTog click');
els.trainCfgTog.dispatchEvent({ type: 'click' });
els.trainGraphTog.dispatchEvent({ type: 'click' });
assert(!els.trainSaveBar.classList.contains('hidden'), 'Settings bar shown again');
assert.strictEqual(G.train.graphHidden, false, 'Graph shown again');

// Custom ball position / speed / angle (non-random)
els.tsRandPos.dispatchEvent({ type: 'click' });
els.tsRandSpd.dispatchEvent({ type: 'click' });
els.tsRandAng.dispatchEvent({ type: 'click' });
G.train.ballX = 1200; G.train.ballY = 300; G.train.ballSpd = 800; G.train.ballAng = 0;
els.trainRetry.dispatchEvent({ type: 'click' });
assert.strictEqual(G.world.ball.x, 1200, 'Manual ballX applied');
assert.strictEqual(G.world.ball.y, E.GROUND - 300, 'Manual ballY (height) applied');
assert(Math.abs(G.world.ball.vx + 800) < 1e-6 && Math.abs(G.world.ball.vy) < 1e-6, 'Manual speed & 0 deg angle applied');

// Opponents 1 and 2 with custom position, scale, and deterministic lean on reset
var b2 = makeEl(); b2.dataset.oc = '2';
els.tsOppCnt.dispatchEvent({ type: 'click', target: b2 });
G.train.oppX = 1350; G.train.oppX2 = 980; G.train.oppSc = 1.4;
els.trainRetry.dispatchEvent({ type: 'click' });
assert.strictEqual(G.world.players[2].active, true);
assert.strictEqual(G.world.players[3].active, true);
assert.strictEqual(G.world.players[2].x, 1350);
assert.strictEqual(G.world.players[3].x, 980);
assert(Math.abs(G.world.players[2].sc - 1.4) < 1e-6);
assert(Math.abs(G.world.players[3].sc - 1.4) < 1e-6);

// Opponent crouch toggle & delay
assert.strictEqual(G.train.crouchOn, false, 'Crouch off by default');
els.tsCrouchOn.dispatchEvent({ type: 'click' });
assert.strictEqual(G.train.crouchOn, true, 'Crouch toggled on');
G.train.crouchT = 0.5;
els.trainRetry.dispatchEvent({ type: 'click' });
api.step(1 / 60, 90);
assert(G.world.players[2].crouch > 0.2, 'Opponent should crouch after crouchT, got ' + G.world.players[2].crouch);

// Deterministic initial lean across consecutive resets (never random)
var bLeft = makeEl(); bLeft.dataset.ld = '-1';
els.tsLeanDir.dispatchEvent({ type: 'click', target: bLeft });
G.train.leanDeg = 28;
els.trainRetry.dispatchEvent({ type: 'click' });
api.step(1 / 60, 45);
var a1 = G.world.players[0].a;
assert(a1 < -0.2, 'Left lean direction should lean negative, got ' + a1);
els.trainRetry.dispatchEvent({ type: 'click' });
api.step(1 / 60, 45);
var a2 = G.world.players[0].a;
assert(Math.abs(a1 - a2) < 1e-9, 'Consecutive resets must lean identically (not random): ' + a1 + ' vs ' + a2);

// Range random spawning stays within configured [min, max]
G.train.randPos = true; G.train.randSpd = true; G.train.randAng = true;
G.train.ballXMin = 900; G.train.ballXMax = 1000;
G.train.ballYMin = 200; G.train.ballYMax = 300;
G.train.ballSpdMin = 700; G.train.ballSpdMax = 800;
G.train.ballAngMin = 10; G.train.ballAngMax = 20;
for (var r = 0; r < 10; r++) {
  els.trainRetry.dispatchEvent({ type: 'click' });
  var b = G.world.ball, byH = E.GROUND - b.y;
  assert(b.x >= 900 && b.x <= 1000, 'Random X out of range: ' + b.x);
  assert(byH >= 200 && byH <= 300, 'Random Y out of range: ' + byH);
  var spd = Math.hypot(b.vx, b.vy);
  assert(spd >= 699 && spd <= 801, 'Random speed out of range: ' + spd);
}

// Render with graph overlay while settings open (must not throw)
api.render(1 / 60);

// Canvas dragging ball & opponent when settings open
var bPos = G.world.ball;
els.touch.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: bPos.x * 0.8, clientY: bPos.y * 0.8, preventDefault: function () {} });
els.touch.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 1000 * 0.8, clientY: (E.GROUND - 260) * 0.8, preventDefault: function () {} });
els.touch.dispatchEvent({ type: 'pointerup', pointerId: 1 });
assert.strictEqual(G.train.randPos, false, 'Dragging ball switches off randPos');
assert.strictEqual(G.train.ballX, 1000, 'Dragging ball updates ballX');
assert.strictEqual(G.train.ballY, 260, 'Dragging ball updates ballY');

// Guided tour via #trainHelp auto-opens settings & graph, then closes on skip
G.train.cfgHidden = true; G.train.graphHidden = true;
els.trainHelp.dispatchEvent({ type: 'click' });
assert(!els.tour.classList.contains('hidden'), 'Tour opens on help click');
assert.strictEqual(G.train.cfgHidden, false, 'Tour opens settings bar');
assert.strictEqual(G.train.graphHidden, false, 'Tour opens graph');
assert(!els.trainSaveBar.classList.contains('hidden'), 'Settings bar visible during tour');
els.tourNext.dispatchEvent({ type: 'click' });
els.tourSkip.dispatchEvent({ type: 'click' });
assert(els.tour.classList.contains('hidden'), 'Tour closes on skip');
assert.strictEqual(ctx.BGMeta.D.trTour, 1, 'Tour completion saved to Meta.D.trTour');

// Normal match still works cleanly
api.toMenu();
assert.strictEqual(G.train, null, 'toMenu clears G.train');
api.startMatch({ mode: 'bot', level: 'easy', fmt: 'p1', maps: ['soccer'], mods: false, items: false, weather: false, side: 'L' });
assert.strictEqual(G.mode, 'bot', 'Normal bot match starts cleanly after training');
console.log('ok   All v4.7.2 Training Ground tests passed');
