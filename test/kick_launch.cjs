'use strict';
// Verifies that kicking / arm-swinging into another player never launches them sky-high or spins them wildly,
// while keeping ball kicking power intact and preventing player-player phasing.
var assert = require('assert');
var E = require('../www/engine.js');

var passed = 0, failed = 0;
function ok(cond, msg, detail) {
  if (cond) { passed++; console.log('ok   ' + msg + (detail ? '  ' + detail : '')); }
  else { failed++; console.log('FAIL ' + msg + (detail ? '  ' + detail : '')); }
}

// 1. Two close players kicking / swinging arms across many distances and lean angles (no mid-air bicycle holds)
for (var si = 0; si < 2; si++) {
  var sport = si === 0 ? 'soccer' : 'basket';
  var worstUpVy = 0, worstW = 0, minY = 9999;
  var dxs = [35, 45, 55, 65, 75, 85, 95], angs = [-0.7, -0.3, 0, 0.3, 0.7];
  for (var di = 0; di < dxs.length; di++) {
    for (var ai = 0; ai < angs.length; ai++) {
      for (var aj = 0; aj < angs.length; aj++) {
        var w = E.createWorld(sport, null, 1);
        w.players[1].active = w.players[3].active = false;
        w.players[0].x = 800 - dxs[di] / 2; w.players[0].a = angs[ai];
        w.players[2].x = 800 + dxs[di] / 2; w.players[2].a = angs[aj];
        for (var s = 0; s < 120; s++) {
          var press = (s % 24) < 3; // tap-kicks repeatedly while close
          E.stepPlayers(w, [press, false, press, false]);
          w.balls[0].x = 800; w.balls[0].y = 80; w.balls[0].vx = w.balls[0].vy = 0;
          for (var pi = 0; pi < 2; pi++) {
            var p = w.players[pi === 0 ? 0 : 2];
            if (-p.vy > worstUpVy) worstUpVy = -p.vy;
            if (Math.abs(p.w) > worstW) worstW = Math.abs(p.w);
            if (p.y < minY) minY = p.y;
          }
        }
      }
    }
  }
  ok(worstUpVy <= 1180 && worstW <= 12.2 && minY > 120,
    sport + ': close repeated kicks do not launch skyward or spin uncontrollably',
    'maxUpVy=' + worstUpVy.toFixed(1) + ' max|w|=' + worstW.toFixed(2) + ' minY=' + minY.toFixed(1));
}

// 2. Previously catastrophic overlap + simultaneous kick/jump case (dx=55, a0=0.8, dy=-40)
(function () {
  var w = E.createWorld('soccer', null, 1);
  w.players[1].active = w.players[3].active = false;
  w.players[0].x = 800 - 55 / 2; w.players[0].a = 0.8; w.players[0].y = E.GROUND - E.COM_H - 40;
  w.players[2].x = 800 + 55 / 2; w.players[2].a = 0; w.players[2].y = E.GROUND - E.COM_H;
  var worstUp = 0, worstW = 0;
  for (var s = 0; s < 30; s++) {
    E.stepPlayers(w, [s < 4, false, s < 4, false]);
    for (var k = 0; k < 2; k++) {
      var p = w.players[k === 0 ? 0 : 2];
      if (-p.vy > worstUp) worstUp = -p.vy;
      if (Math.abs(p.w) > worstW) worstW = Math.abs(p.w);
    }
  }
  ok(worstUp < 1150 && worstW < 8.5,
    'Overlapping kick-jump never triggers super-jump sky launch or spin',
    'maxUpVy=' + worstUp.toFixed(1) + ' max|w|=' + worstW.toFixed(2));
})();

// 3. Standing player kicked directly at close range does not fly into the sky, while ball kick remains strong
(function () {
  var w = E.createWorld('soccer', null, 1);
  w.players[1].active = w.players[3].active = false;
  w.players[0].x = 768; w.players[2].x = 824;
  w.players[0].leg = 0; w.players[0].legW = 16;
  var maxOppUp = 0, maxOppW = 0;
  for (var s = 0; s < 40; s++) {
    E.stepPlayers(w, [s < 10, false, false, false]);
    w.balls[0].x = 800; w.balls[0].y = 80; w.balls[0].vx = w.balls[0].vy = 0;
    if (-w.players[2].vy > maxOppUp) maxOppUp = -w.players[2].vy;
    if (Math.abs(w.players[2].w) > maxOppW) maxOppW = Math.abs(w.players[2].w);
  }
  ok(maxOppUp < 400 && maxOppW < 5.5,
    'Standing opponent bumped by kick stays grounded/natural',
    'oppUpVy=' + maxOppUp.toFixed(1) + ' opp|w|=' + maxOppW.toFixed(2));

  // Verify ball kick speed is still powerful
  var wb = E.createWorld('soccer', null, 1);
  wb.players[1].active = wb.players[3].active = false;
  wb.players[0].x = 750;
  wb.balls[0].x = 805; wb.balls[0].y = E.GROUND - 30; wb.balls[0].vx = wb.balls[0].vy = 0;
  var maxBallSpd = 0;
  for (var sb = 0; sb < 20; sb++) {
    E.stepPlayers(wb, [sb < 10, false, false, false]);
    var spd = Math.hypot(wb.balls[0].vx, wb.balls[0].vy);
    if (spd > maxBallSpd) maxBallSpd = spd;
  }
  ok(maxBallSpd > 900, 'Ball kick power remains strong (>900 px/s)', 'ballSpd=' + maxBallSpd.toFixed(1));
})();

console.log('\nPassed: ' + passed + ', Failed: ' + failed);
if (failed > 0) process.exit(1);
