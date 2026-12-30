'use strict';
// Stress test verifying 100% no player-player phasing / tunneling across all modes, poses, scales, terrain, and constraints.
var E = require('../www/engine.js');

var failed = 0, passed = 0;
function ok(cond, msg, detail) {
  if (cond) { passed++; console.log('ok   ' + msg + (detail ? '  ' + detail : '')); }
  else { failed++; console.log('FAIL ' + msg + (detail ? '  ' + detail : '')); }
}

var SEG_LEG = [[0, 1, 9], [1, 2, 9], [2, 5, 14], [2, 6, 8], [6, 7, 8]];
var SEG_ARM = [[0, 1, 9], [1, 2, 9], [2, 5, 14], [4, 6, 9], [6, 7, 9]];

function segDistSq(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2) {
  var d1x = ax2 - ax1, d1y = ay2 - ay1, d2x = bx2 - bx1, d2y = by2 - by1;
  var rx = ax1 - bx1, ry = ay1 - by1;
  var a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
  var s, t;
  if (a <= 1e-6 && e <= 1e-6) return rx * rx + ry * ry;
  if (a <= 1e-6) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
  else {
    var c = d1x * rx + d1y * ry;
    if (e <= 1e-6) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
    else {
      var b = d1x * d2x + d1y * d2y, den = a * e - b * b;
      s = den !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
    }
  }
  var dx = ax1 + d1x * s - (bx1 + d2x * t), dy = ay1 + d1y * s - (by1 + d2y * t);
  return dx * dx + dy * dy;
}

// Compute deepest hitbox overlap across core body (0..5) and full body+limb segments.
function hitboxOverlap(A, B) {
  E.shapes(A); E.shapes(B);
  var bestCore = -1e9, bestAll = -1e9, i, j;
  for (i = 0; i < E.NS; i++) {
    for (j = 0; j < E.NS; j++) {
      var d = Math.hypot(A.sx[i] - B.sx[j], A.sy[i] - B.sy[j]);
      var pen = A.rad[i] + B.rad[j] - d;
      if (pen > bestAll) bestAll = pen;
      if (i < E.NB && j < E.NB && pen > bestCore) bestCore = pen;
    }
  }
  var sa = A.arm ? SEG_ARM : SEG_LEG, sb = B.arm ? SEG_ARM : SEG_LEG;
  for (i = 0; i < 5; i++) {
    var a1 = sa[i][0], a2 = sa[i][1], ra = sa[i][2] * A.sc;
    for (j = 0; j < 5; j++) {
      var b1 = sb[j][0], b2 = sb[j][1], rb = sb[j][2] * B.sc;
      var cd = Math.sqrt(segDistSq(A.sx[a1], A.sy[a1], A.sx[a2], A.sy[a2], B.sx[b1], B.sy[b1], B.sx[b2], B.sy[b2]));
      var cpen = ra + rb - cd;
      if (cpen > bestAll) bestAll = cpen;
      if (i < 3 && j < 3 && cpen > bestCore) bestCore = cpen;
    }
  }
  return { core: bestCore, full: bestAll };
}

function yBounds(p) {
  E.shapes(p);
  var minY = 1e9, maxY = -1e9;
  for (var i = 0; i < E.NS; i++) {
    if (p.sy[i] - p.rad[i] < minY) minY = p.sy[i] - p.rad[i];
    if (p.sy[i] + p.rad[i] > maxY) maxY = p.sy[i] + p.rad[i];
  }
  return [minY, maxY];
}

function yIntervalsOverlap(A, B, pad) {
  var ya = yBounds(A), yb = yBounds(B);
  return ya[0] < yb[1] - (pad || 0) && yb[0] < ya[1] - (pad || 0);
}

function anyNaN(w) {
  for (var i = 0; i < 4; i++) {
    var p = w.players[i];
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vx) || !Number.isFinite(p.vy) || !Number.isFinite(p.a)) return true;
  }
  for (var b = 0; b < w.balls.length; b++) {
    var bl = w.balls[b];
    if (!Number.isFinite(bl.x) || !Number.isFinite(bl.y) || !Number.isFinite(bl.vx) || !Number.isFinite(bl.vy)) return true;
  }
  return false;
}

function snapshot(w) {
  return JSON.stringify({
    pl: w.players.map(function (p) { return [p.x, p.y, p.vx, p.vy, p.a, p.w, p.sc, p.crouch]; }),
    bl: w.balls.map(function (b) { return [b.x, b.y, b.vx, b.vy, b.ang]; })
  });
}

// Run a configured stress scenario checking penetration, same-elevation horizontal crossing, and NaN.
function runScenario(name, mapId, opts) {
  opts = opts || {};
  var w = E.createWorld(mapId, opts.settings || null, opts.seed || 1, opts.mods || {});
  if (opts.setup) opts.setup(w);
  var steps = opts.steps || 180;
  var maxCore = -1e9, maxNormCore = -1e9, maxFull = -1e9, crossSameY = 0, sustainedDeep = 0, curDeep = 0, nan = false;
  var prevSign = {}, hadContact = false;
  for (var i = 0; i < 4; i++) {
    if (!w.players[i].active) continue;
    for (var j = i + 1; j < 4; j++) {
      if (!w.players[j].active) continue;
      prevSign[i + '-' + j] = Math.sign(w.players[i].x - w.players[j].x);
    }
  }
  var initialSettling = opts.initialSettling || 0;
  for (var s = 0; s < steps; s++) {
    if (opts.preStep) opts.preStep(s, w);
    var inp = opts.input ? opts.input(s, w) : [false, false, false, false];
    E.stepPlayers(w, inp);
    if (anyNaN(w)) { nan = true; break; }
    if (opts.keepBallAway) {
      for (var bi = 0; bi < w.balls.length; bi++) { w.balls[bi].x = 800; w.balls[bi].y = 80; w.balls[bi].vx = 0; w.balls[bi].vy = 0; }
    }
    var frameDeep = false;
    for (i = 0; i < 4; i++) {
      if (!w.players[i].active) continue;
      for (j = i + 1; j < 4; j++) {
        if (!w.players[j].active) continue;
        var A = w.players[i], B = w.players[j], k = i + '-' + j;
        if (s >= initialSettling) {
          var ov = hitboxOverlap(A, B);
          var minSc = Math.min(A.sc, B.sc);
          if (ov.full > -4) hadContact = true;
          if (ov.core > maxCore) maxCore = ov.core;
          if (ov.core / minSc > maxNormCore) maxNormCore = ov.core / minSc;
          if (ov.full > maxFull) maxFull = ov.full;
          if (ov.core > 14 * minSc) frameDeep = true;
        }
        var sig = Math.sign(A.x - B.x);
        if (s >= initialSettling && prevSign[k] && sig && sig !== prevSign[k]) {
          // Only allowed if one clearly passed over top / under bottom rather than phasing at overlapping body heights
          var midSc = (A.sc + B.sc) * 0.5;
          if (Math.abs(A.y - B.y) < 48 * midSc && yIntervalsOverlap(A, B, 12 * Math.min(A.sc, B.sc))) crossSameY++;
        }
        if (sig) prevSign[k] = sig;
      }
    }
    curDeep = frameDeep ? curDeep + 1 : 0;
    if (curDeep > sustainedDeep) sustainedDeep = curDeep;
  }
  var coreLim = opts.maxPenLim || 14;
  var normLim = opts.maxNormLim || 14;
  var needTouch = opts.requireContact !== false;
  ok(!nan && (!needTouch || hadContact) && crossSameY === 0 && sustainedDeep <= (opts.maxSustained || 3) && maxCore <= coreLim && maxNormCore <= normLim,
    name,
    'cross=' + crossSameY + ' core=' + maxCore.toFixed(2) + ' norm=' + maxNormCore.toFixed(2) + ' full=' + maxFull.toFixed(2) + ' sust=' + sustainedDeep + ' touch=' + hadContact);
}

// 1. 1v1 High-speed head-on ground crash (positioned within contact range so ground friction doesn't brake early)
runScenario('1v1 high-speed head-on ground crash', 'soccer', {
  mods: { solo: true },
  setup: function (w) {
    w.players[1].active = w.players[3].active = false;
    w.players[0].x = 770; w.players[0].vx = 1100;
    w.players[2].x = 830; w.players[2].vx = -1100;
  },
  keepBallAway: true, maxPenLim: 10, maxNormLim: 10
});

// 2. 1v1 Mid-air direct head-on crash
runScenario('1v1 mid-air head-on crash', 'soccer', {
  setup: function (w) {
    w.players[1].active = w.players[3].active = false;
    w.players[0].x = 620; w.players[0].y = E.GROUND - E.COM_H - 120; w.players[0].vx = 950; w.players[0].vy = -250;
    w.players[2].x = 980; w.players[2].y = E.GROUND - E.COM_H - 120; w.players[2].vx = -950; w.players[2].vy = -250;
  },
  input: function (s) { return [s > 8 && s < 28, false, s > 8 && s < 28, false]; },
  keepBallAway: true, maxPenLim: 10, maxNormLim: 10
});

// 3. 2v2 Teammates high-speed head-on
runScenario('2v2 teammates high-speed head-on', 'soccer', {
  setup: function (w) {
    w.players[2].active = w.players[3].active = false;
    w.players[0].x = 772; w.players[0].vx = 1000;
    w.players[1].x = 828; w.players[1].vx = -1000;
  },
  keepBallAway: true, maxPenLim: 10, maxNormLim: 10
});

// 4. 2v2 High-speed teammates mid-air crash & stacked landing
runScenario('2v2 teammates vertical drop + mid-air crash', 'soccer', {
  setup: function (w) {
    w.players[2].active = w.players[3].active = false;
    w.players[0].x = 790; w.players[0].y = E.GROUND - E.COM_H;
    w.players[1].x = 800; w.players[1].y = E.GROUND - E.COM_H - 210; w.players[1].vy = 450;
  },
  keepBallAway: true, maxPenLim: 12, maxNormLim: 12
});

// 5. 4-player all-in center crush (symmetric left/right teams slamming center)
runScenario('4-player center crush', 'soccer', {
  setup: function (w) {
    w.players[0].x = 660; w.players[0].y = E.GROUND - E.COM_H - 40; w.players[0].vx = 900;
    w.players[1].x = 740; w.players[1].y = E.GROUND - E.COM_H - 40; w.players[1].vx = 950;
    w.players[2].x = 940; w.players[2].y = E.GROUND - E.COM_H - 40; w.players[2].vx = -900;
    w.players[3].x = 860; w.players[3].y = E.GROUND - E.COM_H - 40; w.players[3].vx = -950;
  },
  input: function (s) { return [s % 30 < 6, s % 25 < 5, s % 30 < 6, s % 25 < 5]; },
  keepBallAway: true, maxPenLim: 12, maxNormLim: 12
});

// 6. 4-player wall / corner crush (all pinned against left wall under continuous horizontal drive)
runScenario('4-player corner crush against left wall', 'soccer', {
  setup: function (w) {
    w.players[0].x = 45;
    w.players[1].x = 115;
    w.players[2].x = 185;
    w.players[3].x = 255;
  },
  preStep: function (s, w) {
    if (s < 45) { w.players[1].vx = -700; w.players[2].vx = -800; w.players[3].vx = -900; }
  },
  input: function (s) { return [s % 40 < 8, s % 35 < 8, s % 30 < 8, s % 25 < 8]; },
  keepBallAway: true, maxPenLim: 14, maxNormLim: 14
});

// 7. Giant + Mushroom (fx.big) vs Tiny asymmetric extremes
runScenario('Giant + Mushroom (2.16x) vs Tiny (0.432x) high-speed crash', 'giant', {
  setup: function (w) {
    w.fx.big[0] = 5;
    E.setScale(w.players[0], 1.6 * 1.35);
    E.setScale(w.players[2], 0.432);
    w.players[1].active = w.players[3].active = false;
    w.players[0].x = 740; w.players[0].y = E.GROUND - E.COM_H * w.players[0].sc; w.players[0].vx = 900;
    w.players[2].x = 840; w.players[2].y = E.GROUND - E.COM_H * w.players[2].sc; w.players[2].vx = -1200;
  },
  keepBallAway: true, maxPenLim: 10, maxNormLim: 14
});

// 8. Tiny players (0.432x) supersonic collision (tests sub-stepping prevents tunneling)
runScenario('Tiny players (0.432x) 1300 px/s head-on crash', 'soccer', {
  mods: { tiny: true },
  setup: function (w) {
    w.players[1].active = w.players[3].active = false;
    w.players[0].x = 775; w.players[0].vx = 1300;
    w.players[2].x = 825; w.players[2].vx = -1300;
  },
  keepBallAway: true, maxPenLim: 8, maxNormLim: 16
});

// 9. Crouched (12s idle) + wet rain + ice slippery high-speed collision
runScenario('Crouched + Rain + Ice slippery head-on collision', 'ice', {
  setup: function (w) {
    E.startRain(w, 8);
    w.players[1].active = w.players[3].active = false;
    w.players[0].idleT = 15; w.players[0].crouch = 1;
    w.players[0].x = 720; w.players[0].vx = 850;
    w.players[2].x = 880; w.players[2].vx = -850;
  },
  keepBallAway: true, maxPenLim: 10, maxNormLim: 10
});

// 10. Basketball (arm: true) swinging arms head-on & mid-air
runScenario('Basketball arm-swing head-on & mid-air crash', 'basket', {
  setup: function (w) {
    w.players[0].x = 765; w.players[0].vx = 850;
    w.players[2].x = 835; w.players[2].vx = -850;
    w.players[1].x = 600; w.players[1].y = E.GROUND - E.COM_H - 90; w.players[1].vx = 600;
    w.players[3].x = 1000; w.players[3].y = E.GROUND - E.COM_H - 90; w.players[3].vx = -600;
  },
  input: function (s) { return [s % 20 < 10, s % 22 < 11, s % 20 < 10, s % 22 < 11]; },
  keepBallAway: true, maxPenLim: 12, maxNormLim: 12
});

// 11. Lying / getting-up players piled together (must separate cleanly AND get back upright)
(function () {
  var w = E.createWorld('soccer', null, 3);
  w.players[1].active = w.players[3].active = false;
  w.players[0].x = 760; w.players[0].y = E.GROUND - 28; w.players[0].a = 1.5; w.players[0].downT = 0.28;
  w.players[2].x = 855; w.players[2].vx = -800;
  var maxCore = -1e9, cross = 0, prevSig = Math.sign(w.players[0].x - w.players[2].x);
  for (var s = 0; s < 300; s++) {
    E.stepPlayers(w, [s > 10 && s < 25, false, false, false]);
    w.balls[0].x = 800; w.balls[0].y = 80; w.balls[0].vx = 0; w.balls[0].vy = 0;
    var ov = hitboxOverlap(w.players[0], w.players[2]);
    if (ov.core > maxCore) maxCore = ov.core;
    var sig = Math.sign(w.players[0].x - w.players[2].x);
    if (prevSig && sig && sig !== prevSig && yIntervalsOverlap(w.players[0], w.players[2], 12)) cross++;
    if (sig) prevSig = sig;
  }
  ok(cross === 0 && maxCore < 12 && Math.abs(w.players[0].a) < 0.35 && Math.abs(w.players[2].a) < 0.35,
    'Lying/getup collision separates & stands upright without phasing',
    'cross=' + cross + ' maxCore=' + maxCore.toFixed(2) + ' a0=' + w.players[0].a.toFixed(2) + ' a2=' + w.players[2].a.toFixed(2));
})();

// 12. Custom map with custom pScale & blocking (pl: true) vs non-blocking (pl: false) walls
(function () {
  var mapBlk = E.normMap({
    id: 'c_col_blk', base: 'soccer', name: 'WallBlk', pScale: 1.4,
    objs: [{ k: 'bar', x: 800, y: E.GROUND - 120, len: 240, r: 16, ang: 90, mir: false, pl: true }]
  });
  var w1 = E.createWorld(mapBlk, null, 5);
  w1.players[1].active = w1.players[3].active = false;
  w1.players[0].x = 760; w1.players[0].vx = 1000;
  for (var s = 0; s < 60; s++) {
    if (s < 30) w1.players[0].vx = 900;
    E.stepPlayers(w1, [false, false, false, false]);
  }
  var blockedOk = w1.players[0].x < 800;

  var mapPass = E.normMap({
    id: 'c_col_pass', base: 'soccer', name: 'WallPass', pScale: 0.7,
    objs: [{ k: 'bar', x: 800, y: E.GROUND - 120, len: 240, r: 16, ang: 90, mir: false, pl: false }]
  });
  var w2 = E.createWorld(mapPass, null, 5);
  w2.players[1].active = w2.players[3].active = false;
  w2.players[0].x = 760; w2.players[0].vx = 1000;
  w2.players[2].x = 890; w2.players[2].vx = -900;
  var crossPass = 0, maxC2 = -1e9, pSig = Math.sign(w2.players[0].x - w2.players[2].x);
  var passedWall = false;
  for (s = 0; s < 90; s++) {
    if (s < 12) { w2.players[0].vx = 700; }
    E.stepPlayers(w2, [false, false, false, false]);
    w2.balls[0].x = 800; w2.balls[0].y = 80; w2.balls[0].vx = 0; w2.balls[0].vy = 0;
    if (w2.players[0].x > 800) passedWall = true;
    var ov2 = hitboxOverlap(w2.players[0], w2.players[2]);
    if (ov2.core > maxC2) maxC2 = ov2.core;
    var s2 = Math.sign(w2.players[0].x - w2.players[2].x);
    if (pSig && s2 && s2 !== pSig && yIntervalsOverlap(w2.players[0], w2.players[2], 8)) crossPass++;
    if (s2) pSig = s2;
  }
  ok(blockedOk && passedWall && crossPass === 0 && maxC2 < 10,
    'Custom map pl=true blocks, pl=false lets pass while player-player still blocks',
    'blocked=' + blockedOk + ' passedWall=' + passedWall + ' cross=' + crossPass + ' maxCore=' + maxC2.toFixed(2));
})();

// 13. Fair symmetric round starts (v4.5): mirrored inputs keep exact player-player symmetry
(function () {
  var w = E.createWorld('soccer', null, 42);
  var maxAsym = 0;
  for (var s = 0; s < 240; s++) {
    var pr = s % 45 < 10;
    E.stepPlayers(w, [pr, !pr && s % 30 < 8, pr, !pr && s % 30 < 8]);
    w.balls[0].x = 800; w.balls[0].y = 80; w.balls[0].vx = 0; w.balls[0].vy = 0;
    var d02 = Math.abs(w.players[0].x + w.players[2].x - E.W);
    var d13 = Math.abs(w.players[1].x + w.players[3].x - E.W);
    var a02 = Math.abs(w.players[0].a + w.players[2].a);
    maxAsym = Math.max(maxAsym, d02, d13, a02);
  }
  ok(maxAsym < 1e-6, 'Fair v4.5 symmetric starts & collisions stay bit-exact mirrored', 'maxAsym=' + maxAsym);
})();

// 14. Strict determinism across multi-player chaos
(function () {
  var run = function () {
    var w = E.createWorld('soccer', null, 99);
    for (var s = 0; s < 600; s++) {
      E.stepPlayers(w, [(s % 19) < 5, (s % 23) < 7, (s % 17) < 4, (s % 29) < 9]);
    }
    return snapshot(w);
  };
  var a = run(), b = run();
  ok(a === b, 'Strict determinism: identical inputs produce bit-identical state');
})();

// 15. Training Ground custom opponent scales & positions (no phasing when training goalkeeper rushes opponent)
runScenario('Training Ground custom opponent scale (1.5x) & crouched pose', 'soccer', {
  setup: function (w) {
    w.players[1].active = w.players[3].active = false;
    E.setScale(w.players[0], 1.0);
    E.setScale(w.players[2], 1.5);
    w.players[0].x = 760; w.players[0].vx = 900;
    w.players[2].x = 860; w.players[2].y = E.GROUND - E.COM_H * 1.5; w.players[2].idleT = 15; w.players[2].crouch = 1;
  },
  preStep: function (s, w) { if (s < 15) w.players[0].vx = 850; },
  input: function (s) { return [s % 25 < 8, false, false, false]; },
  keepBallAway: true, maxPenLim: 12, maxNormLim: 12
});

// 16. Multi-sport high-intensity random press sweep (no horizontal same-elevation crossings or sustained deep overlaps)
(function () {
  var totalCross = 0, worstSust = 0, worstCore = -1e9;
  var sports = [
    ['soccer', {}], ['basket', {}], ['volley', {}], ['moon', {}],
    ['ice', {}], ['giant', { giant: true }], ['soccer', { tiny: true }], ['bomb', {}]
  ];
  for (var si = 0; si < sports.length; si++) {
    var sp = sports[si][0], md = sports[si][1];
    var w = E.createWorld(sp, null, si + 10, md);
    var seed = (si + 1) * 977;
    var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    var hold = [0, 0, 0, 0], prevSig = {}, curSust = 0;
    for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) prevSig[i + '-' + j] = Math.sign(w.players[i].x - w.players[j].x);
    for (var s = 0; s < 1200; s++) {
      for (i = 0; i < 4; i++) {
        if (hold[i] <= 0 && rnd() < 0.08) hold[i] = 1 + ((rnd() * 35) | 0);
      }
      var inp = [0, 1, 2, 3].map(function (idx) { return hold[idx]-- > 0; });
      E.stepPlayers(w, inp);
      if (w.events.some(function (e) { return e.type === 'score'; })) {
        E.resetRound(w, 0);
        for (i = 0; i < 4; i++) for (j = i + 1; j < 4; j++) prevSig[i + '-' + j] = Math.sign(w.players[i].x - w.players[j].x);
        curSust = 0; continue;
      }
      var deepThis = false;
      for (i = 0; i < 4; i++) {
        for (j = i + 1; j < 4; j++) {
          var A = w.players[i], B = w.players[j], k = i + '-' + j;
          var ov = hitboxOverlap(A, B), msc = Math.min(A.sc, B.sc);
          if (ov.core > worstCore) worstCore = ov.core;
          if (ov.core > 16 * msc) deepThis = true;
          var sig = Math.sign(A.x - B.x);
          // Count a crossing only at body-height level (ignoring clean jumps 100+ px over another player's head)
          var midSc = (A.sc + B.sc) * 0.5;
          if (prevSig[k] && sig && sig !== prevSig[k] && ov.core > -4 * msc && Math.abs(A.y - B.y) < 55 * midSc && yIntervalsOverlap(A, B, 10 * msc)) totalCross++;
          if (sig) prevSig[k] = sig;
        }
      }
      curSust = deepThis ? curSust + 1 : 0;
      if (curSust > worstSust) worstSust = curSust;
    }
  }
  ok(totalCross === 0 && worstSust <= 12,
    'Multi-sport 8-match chaos sweep: zero same-Y crossings and no sustained deep lock (>0.1s)',
    'cross=' + totalCross + ' worstSust=' + worstSust + ' worstCore=' + worstCore.toFixed(2));
})();

// 17. Ground-adjacent tilted/lying straddle-drop sweep (matches sequential screenshots & lying getup drop)
(function () {
  var worstCoreM = -1e9, worstCoreO = -1e9, badM = 0, badO = 0, failGetup = 0, nanSeen = false;
  var runDrop = function (mates, angA, downT, legA, dx0, angB, vyB) {
    var w = E.createWorld('soccer', null, 1);
    w.players[1].active = w.players[3].active = false;
    var A = w.players[0], B = mates ? w.players[1] : w.players[2];
    B.active = true;
    A.x = 700; A.y = E.GROUND - E.COM_H; A.a = angA; A.downT = downT; A.leg = legA; A.vx = 0; A.vy = 0;
    B.x = 700 + dx0; B.y = E.GROUND - 225; B.a = angB; B.vy = vyB; B.leg = 1.4; B.vx = 0;
    E.stepPlayers(w, [false, false, false, false]);
    var c0 = hitboxOverlap(A, B).core;
    if (c0 > 2) return null;
    var maxC = c0;
    for (var s = 0; s < 240; s++) {
      w.balls[0].x = 200; w.balls[0].y = 80; w.balls[0].vx = 0; w.balls[0].vy = 0;
      E.stepPlayers(w, [false, false, false, false]);
      if (anyNaN(w)) nanSeen = true;
      var ov = hitboxOverlap(A, B);
      if (ov.core > maxC) maxC = ov.core;
    }
    if (Math.abs(A.a) > 0.65 || Math.abs(B.a) > 0.65) failGetup++;
    return maxC;
  };
  var angAs = [-1.5, -0.9, -0.35, 0], downTs = [0, 0.28], legAs = [0, 1.4];
  var dx0s = [-25, -12, 0, 12, 25], angBs = [-0.45, 0, 0.45], vyBs = [400, 650];
  for (var ai = 0; ai < angAs.length; ai++) for (var di = 0; di < downTs.length; di++)
    for (var li = 0; li < legAs.length; li++) for (var xi = 0; xi < dx0s.length; xi++)
      for (var bi = 0; bi < angBs.length; bi++) for (var vi = 0; vi < vyBs.length; vi++) {
        var rM = runDrop(true, angAs[ai], downTs[di], legAs[li], dx0s[xi], angBs[bi], vyBs[vi]);
        if (rM !== null) { if (rM > worstCoreM) worstCoreM = rM; if (rM > 12) badM++; }
        var rO = runDrop(false, angAs[ai], downTs[di], legAs[li], dx0s[xi], angBs[bi], vyBs[vi]);
        if (rO !== null) { if (rO > worstCoreO) worstCoreO = rO; if (rO > 12) badO++; }
      }
  ok(!nanSeen && badM === 0 && badO === 0 && failGetup === 0,
    'Ground-level tilted/lying straddle-drop sweep (mates + opps, 960 drops): zero deep overlap and clean getup',
    'worstM=' + worstCoreM.toFixed(2) + ' worstO=' + worstCoreO.toFixed(2) + ' failGetup=' + failGetup);
})();

// 18. Two lying / crouched players horizontally sliding into each other on ice & rain
(function () {
  var worstCore = -1e9, cross = 0, nanSeen = false;
  var surfaces = [
    { id: 'ice', rain: false },
    { id: 'soccer', rain: true }
  ];
  for (var si = 0; si < surfaces.length; si++) {
    var matesList = [true, false], poses = ['lying', 'crouch'];
    for (var mi = 0; mi < matesList.length; mi++) for (var pi = 0; pi < poses.length; pi++) {
      var w = E.createWorld(surfaces[si].id, null, 70 + si);
      if (surfaces[si].rain) { w.fx.rain = 5; w.fx.mud = 1; }
      w.players[1].active = w.players[3].active = false;
      var A = w.players[0], B = matesList[mi] ? w.players[1] : w.players[2];
      B.active = true;
      A.x = 640; B.x = 840;
      if (poses[pi] === 'lying') {
        A.y = E.GROUND - 12; A.a = 1.45; A.downT = 0.25;
        B.y = E.GROUND - 12; B.a = -1.45; B.downT = 0.25;
      } else {
        A.y = E.GROUND - E.COM_H; A.idleT = 15; A.crouch = 1;
        B.y = E.GROUND - E.COM_H; B.idleT = 15; B.crouch = 1;
      }
      A.vx = 780; B.vx = -780;
      var prevSig = Math.sign(A.x - B.x);
      for (var s = 0; s < 180; s++) {
        w.balls[0].x = 200; w.balls[0].y = 80; w.balls[0].vx = 0; w.balls[0].vy = 0;
        if (s < 10) { A.vx = 700; B.vx = -700; }
        E.stepPlayers(w, [false, false, false, false]);
        if (anyNaN(w)) nanSeen = true;
        var ov = hitboxOverlap(A, B);
        if (ov.core > worstCore) worstCore = ov.core;
        var sig = Math.sign(A.x - B.x);
        if (prevSig && sig && sig !== prevSig && yIntervalsOverlap(A, B, 6)) cross++;
        if (sig) prevSig = sig;
      }
    }
  }
  ok(!nanSeen && cross === 0 && worstCore <= 12,
    'Ice & wet-rain low lying/crouched horizontal slide collision: zero crossing & low penetration',
    'cross=' + cross + ' worstCore=' + worstCore.toFixed(2));
})();

// 19. Goal-post & corner ground-level crush with low tilted/lying players
(function () {
  var worstCore = -1e9, cross = 0, nanSeen = false;
  var w = E.createWorld('soccer', null, 55);
  var gd = w.arena.goalD;
  w.players[0].x = gd + 18; w.players[0].y = E.GROUND - 14; w.players[0].a = -1.35; w.players[0].downT = 0.2;
  w.players[1].x = gd + 125; w.players[1].y = E.GROUND - E.COM_H; w.players[1].vx = -750;
  w.players[2].x = gd + 190; w.players[2].y = E.GROUND - 160; w.players[2].vx = -750; w.players[2].vy = 450; w.players[2].a = -0.5;
  w.players[3].x = gd + 255; w.players[3].y = E.GROUND - E.COM_H; w.players[3].vx = -750;
  E.shapes(w.players[0]); E.shapes(w.players[1]); E.shapes(w.players[2]); E.shapes(w.players[3]);
  var prevSig = {};
  for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) prevSig[i + '-' + j] = Math.sign(w.players[i].x - w.players[j].x);
  for (var s = 0; s < 180; s++) {
    w.balls[0].x = 900; w.balls[0].y = 80; w.balls[0].vx = 0; w.balls[0].vy = 0;
    if (s < 25) { w.players[1].vx = -550; w.players[2].vx = -650; w.players[3].vx = -700; }
    E.stepPlayers(w, [false, false, true, true]);
    if (anyNaN(w)) nanSeen = true;
    for (i = 0; i < 4; i++) {
      var p = w.players[i];
      if (p.x < 6 || p.x > E.W - 6) nanSeen = true;
      for (j = i + 1; j < 4; j++) {
        var ov = hitboxOverlap(w.players[i], w.players[j]);
        if (ov.core > worstCore) worstCore = ov.core;
        var k = i + '-' + j, sig = Math.sign(w.players[i].x - w.players[j].x);
        if (prevSig[k] && sig && sig !== prevSig[k] && yIntervalsOverlap(w.players[i], w.players[j], 8) && Math.abs(w.players[i].y - w.players[j].y) < 55) cross++;
        if (sig) prevSig[k] = sig;
      }
    }
  }
  ok(!nanSeen && cross === 0 && worstCore <= 12,
    'Goal-post & corner ground-level low crush (4 players): zero crossing & stays in-bounds',
    'cross=' + cross + ' worstCore=' + worstCore.toFixed(2));
})();

console.log('\nPassed: ' + passed + ', Failed: ' + failed);
if (failed > 0) process.exit(1);
