// v4.3: a player who fell to 60-90° (forward or back) and presses while getting up.
//  - a press always jumps, also during the little hop of getting up by himself (it used to do nothing there; v4.6: it
//    waits for him to land and jumps then - never in mid-air)
//  - a tap never turns him over onto his other side (the spin of getting up was carried into the jump: up to 130°)
//  - holding the button while he gets up from lying does not turn him over either (holding used to win over getting up)
//   node test/fallflip.cjs            (ENGINE=path to try another engine, e.g. the old one: it fails)
const E = require(process.env.ENGINE || '../www/engine.js');
let fails = 0, n = 0;
const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
const low = p => { let m = -1e9; for (let j = 0; j < E.NS; j++) m = Math.max(m, p.sy[j] + p.rad[j]); return m; };

// one player alone, lying at a0 (on the ground, still), the button down from tp for dur seconds
function run(id, a0, tp, dur, map) {
  const w = E.createWorld(map || 'soccer', null, 3, {});
  for (const q of w.players) q.active = false;
  const p = w.players[id]; p.active = true;
  E.resetRound(w, 0); w.events = [];
  const pr = [false, false, false, false];
  const keepBall = () => { w.balls[0].x = -9999; w.balls[0].y = 0; w.balls[0].vx = w.balls[0].vy = 0; };
  for (let i = 0; i < 120; i++) { E.stepPlayers(w, pr); keepBall(); }
  p.x = 800; p.a = a0; p.w = 0; p.vx = p.vy = 0; E.shapes(p); p.y += E.GROUND - low(p) - 0.5; E.shapes(p);
  const out = { jumpT: -1, opp: 0, landA: null, upHopPress: false, y0: p.y, rise: 0, jumpH: null, landT: -1 };
  for (let i = 0; i < 120 * 3; i++) {
    const t = i * E.DT, down = t >= tp && t < tp + dur;
    if (down && !pr[id] && p.upHop) out.upHopPress = true;
    pr[id] = down;
    const before = E.GROUND - low(p); // (how high he was when the step began)
    w.events = []; E.stepPlayers(w, pr); keepBall();
    if (out.landT < 0 && t >= tp && p.cT < 0.07) out.landT = t;
    if (out.jumpT < 0 && w.events.some(e => e.t === 'jump')) { out.jumpT = t; out.jumpH = before; }
    if (out.jumpT >= 0 && out.landA === null) {
      out.rise = Math.max(out.rise, out.y0 - p.y);
      if (Math.sign(p.a) !== Math.sign(a0)) out.opp = Math.max(out.opp, Math.abs(p.a));
      if (t - out.jumpT > 0.1 && p.cT < 0.01) out.landA = p.a;
    }
  }
  return out;
}

const ANGLES = [1.0, 1.1, 1.25, 1.4, 1.57, -1.0, -1.1, -1.25, -1.4, -1.57];
{
  // a tap at every moment of getting up (every 0.04 s for 1.2 s), both teams, fallen forward or back
  let tot = 0, late = [], flips = [], upHop = 0, upHopJumped = 0, inAir = [];
  for (const id of [1, 3]) for (const a0 of ANGLES) for (let tp = 0.02; tp < 1.2; tp += 0.04) {
    const r = run(id, a0, tp, 0.08); tot++;
    if (r.upHopPress) { upHop++; if (r.jumpT >= 0 && r.jumpT - r.landT <= 0.06 + 0.02) upHopJumped++; }
    else if (r.jumpT < 0 || r.jumpT - tp > 0.2 + 0.06 + 0.02) late.push(id + '/' + a0 + '/' + tp.toFixed(2));
    // (a press less than JUMP_GRACE s after he left the ground still jumps - getting up from 60-90° can lift him a
    // little off it first, up to about 40 px - but never more: not in mid-air)
    if (r.jumpT >= 0 && r.jumpH > 40) inAir.push(id + '/' + a0 + '/' + tp.toFixed(2) + ':' + r.jumpH.toFixed(0));
    if (r.opp > 0.9) flips.push(id + '/' + a0 + '/' + tp.toFixed(2) + ':' + r.opp.toFixed(2));
  }
  check('a tap at any moment of getting up from 57-90° (' + tot + ' taps), on the ground: he jumps at once', late.length === 0, late.length + ' late / no jump ' + late.slice(0, 4).join(' '));
  check('taps during the little hop of getting up by himself jump too, as soon as he lands (v4.6)', upHop >= 40 && upHopJumped === upHop, upHopJumped + '/' + upHop);
  check('...never a jump in mid-air (at most 40 px off the ground when it starts)', inAir.length === 0, inAir.length + ' ' + inAir.slice(0, 4).join(' '));
  check('...and a tap never turns him over onto his other side (more than 52°)', flips.length === 0, flips.length + ' ' + flips.slice(0, 4).join(' '));
}
{
  // pressed while lying and held 0.4 s: the hop that gets him up is not turned into a somersault
  let tot = 0, bad = [];
  for (const id of [1, 3]) for (const a0 of [1.3, 1.45, 1.57, 2.0, -1.3, -1.45, -1.57, -2.0]) for (const tp of [0.05, 0.15, 0.25]) {
    const r = run(id, a0, tp, 0.4); tot++;
    if (r.jumpT < 0 || r.landA === null || Math.abs(r.landA) > 0.6 || r.opp > 0.9) bad.push(id + '/' + a0 + '/' + tp + ':' + JSON.stringify({ j: r.jumpT, land: r.landA && +r.landA.toFixed(2), opp: +r.opp.toFixed(2) }));
  }
  check('pressed while lying (on his back or front) and held: he gets up and lands on his feet', bad.length === 0, (tot - bad.length) + '/' + tot + ' ' + bad.slice(0, 3).join(' '));
}
{
  // without pressing: he gets up by himself and does not swing far over to the other side
  let worst = 0;
  for (const id of [1, 3]) for (const a0 of ANGLES) {
    const w = E.createWorld('soccer', null, 3, {});
    for (const q of w.players) q.active = false;
    const p = w.players[id]; p.active = true; E.resetRound(w, 0); w.events = null;
    const pr = [false, false, false, false];
    p.x = 800; p.a = a0; p.w = 0; E.shapes(p); p.y += E.GROUND - low(p) - 0.5; E.shapes(p);
    for (let i = 0; i < 120 * 3; i++) { E.stepPlayers(w, pr); w.balls[0].x = -9999; w.balls[0].y = 0; if (Math.sign(p.a) !== Math.sign(a0)) worst = Math.max(worst, Math.abs(p.a)); }
  }
  check('not pressing: he gets up by himself, swinging at most 28° past upright', worst < 0.49, 'worst ' + (worst * 180 / Math.PI).toFixed(0) + '°');
}
console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
process.exit(fails ? 1 : 0);
