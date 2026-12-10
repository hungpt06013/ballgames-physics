/* Pure Node test for Sân tập (Training Ground) – no external dependencies */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var root = path.resolve(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');

// 1. HTML structure & button placement
var iHist = html.indexOf('data-act="history"');
var iTrain = html.indexOf('data-act="training"');
var iDerby = html.indexOf('data-act="derby"');
assert(iHist > 0 && iTrain > iHist && iDerby > iTrain,
  'Training button must be between History and Derby');
assert(html.indexOf('🏋<small>Sân tập</small>') > 0, 'Training button label');
assert(html.indexOf('id="training"') > 0, 'Training overlay exists');
var trainBlock = html.slice(html.indexOf('id="training"'), html.indexOf('id="vote"'));
assert(trainBlock.indexOf('stickyBar') > 0, 'Training overlay must have stickyBar');
['trainHud', 'trainRetry', 'trainCallBall', 'trainGoalTog', 'tfH', 'tfAng', 'tfSpd'].forEach(function (id) {
  assert(html.indexOf('id="' + id + '"') > 0, 'Missing element #' + id);
});
console.log('ok   HTML structure & button placement');

// 2. Engine noGoal mode & normal match regression check
var E = require(path.join(root, 'www/engine.js'));
var wFree = E.createWorld('soccer', E.DEFAULT_SETTINGS, 42, { noGoal: true });
assert.strictEqual(wFree.arena.noGoal, true);
assert.strictEqual(wFree.arena.segs.length, 0);
wFree.ball.x = wFree.ball.prevX = 40;
wFree.ball.y = wFree.ball.prevY = E.GROUND - 100;
wFree.ball.vx = -400; wFree.ball.vy = 0;
var scoredFree = false;
for (var k = 0; k < 120; k++) {
  var scF = E.stepPlayers(wFree, [false, false, false, false]);
  if (scF >= 0) scoredFree = true;
  assert(!isNaN(wFree.ball.x) && !isNaN(wFree.ball.y), 'NaN in free practice');
}
assert.strictEqual(scoredFree, false, 'noGoal arena must never score');

var wNorm = E.createWorld('soccer', E.DEFAULT_SETTINGS, 42, {});
wNorm.ball.x = wNorm.ball.prevX = 40;
wNorm.ball.y = wNorm.ball.prevY = E.GROUND - 100;
wNorm.ball.vx = -400; wNorm.ball.vy = 0;
var scNorm = E.stepPlayers(wNorm, [false, false, false, false]);
assert.strictEqual(scNorm, 1, 'Normal soccer goal must still score');
console.log('ok   Engine noGoal & normal scoring');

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
    dispatchEvent: function (ev) { (listeners[ev.type] || []).forEach(function (fn) { fn(ev); }); },
    appendChild: function (c) { this.children.push(c); return c; },
    querySelector: function (sel) {
      if (sel === '.trainBtns') { var d = makeEl(); el._btns = d; return d; }
      return makeEl();
    },
    querySelectorAll: function () { return []; },
    closest: function () { return null; },
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 400 }; },
    getContext: function () {
      var noop = function () {};
      return { save: noop, restore: noop, scale: noop, translate: noop, rotate: noop, beginPath: noop, closePath: noop,
        moveTo: noop, lineTo: noop, arc: noop, fill: noop, stroke: noop, fillRect: noop, strokeRect: noop,
        fillText: noop, strokeText: noop, setLineDash: noop, clearRect: noop, measureText: function () { return { width: 10 }; } };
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
  BGDraw: { INK: '#1b2430', TAU: Math.PI * 2, FONT: 'sans-serif', skinnable: function () { return false; },
    textOutlined: function () {}, emoji: function () {}, rrect: function () {}, circle: function () {},
    powerIcons: function () { return ''; }, drawWorld: function () {}, drawCard: function () {} },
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
var drills = [
  ['goalline', ''],
  ['bicycle', ''],
  ['chip', ''],
  ['receive', ''],
  ['basket_tech', 'dunk'],
  ['basket_tech', 'two'],
  ['free', '']
];

drills.forEach(function (d) {
  api.startTraining(d[0], d[1]);
  assert.strictEqual(G.mode, 'training', 'Mode should be training for ' + d[0]);
  assert.strictEqual(G.state, 'play', 'State should be play for ' + d[0]);
  assert.strictEqual(G.hlm, null, 'No highlight recorder in training');
  assert.strictEqual(G.ps, null, 'No player stats in training');
  assert.strictEqual(G.ts, null, 'No team stats in training');
  assert(!els.trainHud.classList.contains('hidden'), 'trainHud should be visible');
  for (var s = 0; s < 120; s++) api.step(1 / 60, 1);
  assert(!isNaN(G.world.ball.x) && !isNaN(G.world.players[0].x), 'No NaN in ' + d[0]);
});

// Verify goal in goalline resets streak without recording history/stats/coins
api.startTraining('goalline', '');
G.train.streak = 3;
G.world.ball.x = G.world.ball.prevX = 40;
G.world.ball.y = G.world.ball.prevY = E.GROUND - 100;
G.world.ball.vx = -400; G.world.ball.vy = 0;
api.step(1 / 60, 2);
assert.strictEqual(G.train.streak, 0, 'Conceding in goalline resets streak');
assert.strictEqual(G.state, 'play', 'Goalline stays in play after fail');
assert.strictEqual(ctx.BGHL.history().length, 0, 'Training must not record to history');
assert.strictEqual(ctx.BGMeta.stats().played, 0, 'Training must not increment played stats');
assert.strictEqual(ctx.BGMeta.stats().goals, 0, 'Training must not increment goals stats');
assert.strictEqual(ctx.BGMeta.coins(), 0, 'Training must not award coins');

// Verify Free Practice goal toggle off
api.startTraining('free', '');
G.train.goalOn = false;
api.startTraining('free', '');
assert.strictEqual(G.world.arena.noGoal, true, 'Free practice with goalOn=false sets noGoal');
els.trainCallBall.dispatchEvent({ type: 'click' });
assert.strictEqual(G.world.ball.x, 1320, 'Call ball spawns ball at x=1320');

// Verify normal match still works after training
api.toMenu();
assert.strictEqual(G.train, null, 'toMenu clears G.train');
api.startMatch({ mode: 'bot', level: 'easy', fmt: 'p1', maps: ['soccer'], mods: false, items: false, weather: false, side: 'L' });
assert.strictEqual(G.mode, 'bot', 'Normal bot match starts cleanly after training');
console.log('ok   All Training Ground drills & data isolation');
