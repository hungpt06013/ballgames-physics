'use strict';
// v5.0.0: collision-aware bot AI (easy / normal / hard) & ground-anchored upright pivot
var assert = require('assert');
var E = require('../www/engine.js');

var passed = 0, failed = 0;
function ok(cond, msg, detail) {
  if (cond) { passed++; console.log('ok   ' + msg + (detail ? '  ' + detail : '')); }
  else { failed++; console.log('FAIL ' + msg + (detail ? '  ' + detail : '')); }
}

// 1. Ground-anchored upright pivot: fast upright recovery from large lean angles keeps foot planted
(function () {
  var maxFg = 0;
  for (var ai = 0; ai < 6; ai++) {
    var a0 = [1.0, 1.25, 1.45, -1.0, -1.25, -1.45][ai];
    for (var wi = 0; wi < 3; wi++) {
      var w0 = [-6, -9, -12][wi] * Math.sign(a0);
      var w = E.createWorld('soccer', null, 3, {});
      w.players.forEach(function (p, i) { if (i !== 1) p.active = false; });
      var p = w.players[1];
      for (var i = 0; i < 60; i++) { w.balls[0].x = -9999; E.stepPlayers(w, [false, false, false, false]); }
      p.x = 800; p.a = a0; p.w = w0; p.vx = p.vy = 0; E.shapes(p);
      var low = -1e9; for (var j = 0; j < E.NS; j++) low = Math.max(low, p.sy[j] + p.rad[j]);
      p.y += E.GROUND - low - 0.5; E.shapes(p);
      for (var s = 0; s < 120; s++) {
        E.stepPlayers(w, [false, false, false, false]);
        w.balls[0].x = -9999;
        if (!p.upHop && s > 6 && Math.abs(p.a) < 1.0 && p.w * p.a < -1.0) {
          var fg = E.GROUND - (p.sy[0] + p.rad[0]);
          if (fg > maxFg) maxFg = fg;
        }
      }
    }
  }
  ok(maxFg < 2.5, 'Ground-anchored upright pivot keeps foot planted (<2.5px) during fast recovery', 'maxFg=' + maxFg.toFixed(2) + 'px');
})();

// 2. Collision-aware Bot AI: corner pin & center jam escape + level skill ordering
(function () {
  function runPin(level, setup) {
    var scored = [0, 0], maxClose = 0;
    for (var seed = 1; seed <= 4; seed++) {
      var w = E.createWorld('soccer', null, seed, {}); w.events = null;
      setup(w);
      var bot = new E.Bot(0, level, seed * 13);
      var opp = new E.Bot(1, 'normal', seed * 29);
      var run = 0;
      for (var s = 0; s < 120 * 20; s++) {
        var sc = E.step(w, bot.update(w), opp.update(w));
        var d = Math.min(
          Math.hypot(w.players[0].x - w.players[2].x, w.players[0].y - w.players[2].y),
          Math.hypot(w.players[0].x - w.players[3].x, w.players[0].y - w.players[3].y),
          Math.hypot(w.players[1].x - w.players[2].x, w.players[1].y - w.players[2].y),
          Math.hypot(w.players[1].x - w.players[3].x, w.players[1].y - w.players[3].y)
        );
        if (d < 55) { run += E.DT; if (run > maxClose) maxClose = run; } else run = 0;
        if (sc >= 0) { scored[sc]++; break; }
      }
    }
    return { scored: scored, maxClose: maxClose };
  }

  var hPin = runPin('hard', function (w) {
    w.players[0].x = 220; w.players[2].x = 275; w.players[1].x = 500; w.players[3].x = 555;
    w.balls[0].x = 248; w.balls[0].y = E.GROUND - 24;
  });
  var hJam = runPin('hard', function (w) {
    w.players[0].x = 755; w.players[1].x = 795; w.players[2].x = 835; w.players[3].x = 875;
    w.balls[0].x = 815; w.balls[0].y = E.GROUND - 24;
  });
  var eJam = runPin('easy', function (w) {
    w.players[0].x = 755; w.players[1].x = 795; w.players[2].x = 835; w.players[3].x = 875;
    w.balls[0].x = 815; w.balls[0].y = E.GROUND - 24;
  });
  ok(hPin.maxClose < 2.0 && hPin.scored[0] >= 2, 'Hard bot escapes corner pin and scores', JSON.stringify(hPin));
  ok(hJam.maxClose < 2.0 && hJam.scored[0] >= 3, 'Hard bot breaks center 4-player jam and dominates', JSON.stringify(hJam));
  ok(eJam.maxClose < 2.0 && hJam.scored[0] > eJam.scored[0], 'Easy bot does not stay stuck, and Hard outperforms Easy', 'hard=' + hJam.scored[0] + ' easy=' + eJam.scored[0]);
})();

// 3. Strict determinism of Bot + physics
(function () {
  function sim() {
    var w = E.createWorld('soccer', null, 42, {}); w.events = null;
    var b0 = new E.Bot(0, 'hard', 11), b1 = new E.Bot(1, 'normal', 22);
    for (var s = 0; s < 360; s++) E.step(w, b0.update(w), b1.update(w));
    return JSON.stringify([w.players.map(function (p) { return [p.x, p.y, p.a, p.vx, p.vy]; }), w.balls[0].x, w.balls[0].y]);
  }
  ok(sim() === sim(), 'Bot AI + collision physics are bit-exact deterministic');
})();

console.log('\nPassed: ' + passed + ', Failed: ' + failed);
if (failed > 0) process.exit(1);
