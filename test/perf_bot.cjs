'use strict';
// Benchmark: 1,000 ticks in 2v2 with 4 Bots (easy / normal / hard) and a custom map with 12 moving objects,
// verifying bot lookahead optimization keeps frame times fast and deterministic without lag.
var assert = require('assert');
var E = require('../www/engine.js');

function runBench(mapOrId, level, ticks) {
  var w = E.createWorld(mapOrId, null, 1);
  w.events = null;
  var bots = [0, 1, 2, 3].map(function (i) { return new E.Bot(i < 2 ? 0 : 1, level, 10 + i, i); });
  var t0 = Date.now();
  for (var s = 0; s < ticks; s++) {
    var inp = bots.map(function (b) { return b.update(w); });
    if (E.stepPlayers(w, inp) >= 0) E.resetRound(w, 0);
  }
  var ms = Date.now() - t0;
  return { ms: ms, usPerTick: (ms * 1000 / ticks), world: w };
}

var easy = runBench('soccer', 'easy', 1000);
var norm = runBench('soccer', 'normal', 1000);
var hard = runBench('soccer', 'hard', 1000);
var hard2 = runBench('soccer', 'hard', 1000);

var objs = [];
for (var i = 0; i < 12; i++) {
  objs.push({ k: 'bar', x: 250 + (i % 6) * 100, y: 250 + Math.floor(i / 6) * 180, len: 120, r: 12, ang: 20, mir: true, pl: true, mv: 'updown', amp: 40, spd: 1 });
}
var custom12 = E.normMap({ id: 'c_bench12', base: 'soccer', name: 'Bench12', objs: objs });
var customHard = runBench(custom12, 'hard', 1000);

console.log('Benchmark 1000 ticks (4 Bots 2v2):');
console.log('  soccer easy   :', easy.ms, 'ms (' + easy.usPerTick.toFixed(0) + ' us/tick)');
console.log('  soccer normal :', norm.ms, 'ms (' + norm.usPerTick.toFixed(0) + ' us/tick)');
console.log('  soccer hard   :', hard.ms, 'ms (' + hard.usPerTick.toFixed(0) + ' us/tick)');
console.log('  custom12 hard :', customHard.ms, 'ms (' + customHard.usPerTick.toFixed(0) + ' us/tick)');

// Game time for 1000 ticks at 120 Hz is 8333 ms; 4 Hard bots must stay well below real-time
assert.ok(easy.ms < 2500, '4 Easy bots 1000 ticks < 2500 ms (got ' + easy.ms + ' ms)');
assert.ok(norm.ms < 4000, '4 Normal bots 1000 ticks < 4000 ms (got ' + norm.ms + ' ms)');
assert.ok(hard.ms < 6000, '4 Hard bots 1000 ticks < 6000 ms (got ' + hard.ms + ' ms)');
assert.ok(customHard.ms < 12000, '4 Hard bots on custom12 1000 ticks < 12000 ms (got ' + customHard.ms + ' ms)');

// Determinism check across two identical 4-Hard-Bot runs
var snap = function (w) {
  return JSON.stringify([w.players.map(function (p) { return [p.x, p.y, p.vx, p.vy, p.a, p.w]; }), w.balls.map(function (b) { return [b.x, b.y, b.vx, b.vy]; })]);
};
assert.strictEqual(snap(hard.world), snap(hard2.world), '4 Hard bots must be bit-exact deterministic');
console.log('ok   All bot performance benchmarks and determinism checks passed');
