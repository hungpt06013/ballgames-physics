// Near-miss sweep (v4.6.3): thousands of shots at every kind of goal - soccer, moon, ice, giant ball (the bar over
// the goal mouth), american football (the posts), basketball (the ring) -, on both sides of the pitch: flat, rising,
// dipping, steep lobs, balls bouncing in front of the line, balls rolling to a stop, aimed all around the frame (under
// the bar, at its front corner from every angle, just over it, onto the roof behind it); with nobody near, with a
// keeper standing in the way, and with a keeper jumping to tip it. Each one is played by the real game, and judged
// again by an independent referee that only looks at the ball's measured path, step by step (where it crossed the
// goal line, how far over the bar, whether it touched the frame - by geometry, not by the game's own events -, where
// it stopped), from the rules in CHI_TIET.md:
//  - a near miss for sure: a shot (450 or faster) that did not go in and
//      touched the bar over the goal mouth (or the front of it, its corner) / the top of a post / came down onto the
//      ring, on its way there, before anybody else touched it (or at most 0.04 s after a touch that was no save);
//      crossed the goal line over the bar less than 1.9 ball radii (centre) above it, heading in;
//      stopped (or turned back) under the bar with less than 1.9 ball radii to go to be all over the line;
//  - surely none: it went in, or nothing of that came within 2.6 ball radii (and no frame touched).
// In between (a hair from the limits) either is fine. The game has to flag every sure one - in the stats of the
// match AND in its highlight ("SUÝT VÀO") - and none of the others; a save at that same moment (the keeper tipped it
// onto the bar) is the save instead.
//   node test/misssweep.cjs          - everything (a few minutes)
//   node test/misssweep.cjs quick    - every 3rd situation
const { chromium } = require('playwright');
const path = require('path');
const QUICK = process.argv.indexOf('quick') >= 0;
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }).catch(() => chromium.launch());
  const page = await (await browser.newContext({ viewport: { width: 800, height: 380 } })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PE ' + String(e.stack || e)));
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(500);
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs')); p.hlAsked = true; p.hlMode = 'none'; p.replay = false; p.askDress = false; localStorage.setItem('bgp_prefs', JSON.stringify(p)); });
  await page.reload(); await page.waitForTimeout(500);
  await page.evaluate(() => {
    // one situation, seen from the left goal (attacked by blue, defended by red; o.mirror: the same at the right goal
    // with red shooting): o = { map, mirror, shot: { x, y, vx, vy }, kx: a red keeper standing there (or none),
    // press: [at, dur] his button, secs }. Returns the ball's path (seen from the left goal again) and what the game said.
    window.__ms = function (o) {
      const E = BGP, G = __game, M = !!o.mirror, WW = E.W;
      const mb = i => M ? (i + 2) % 4 : i, mt = t => M ? 1 - t : t, mx = x => M ? WW - x : x;
      let seed = 0; const js = JSON.stringify(o); for (let i = 0; i < js.length; i++) seed = (seed * 31 + js.charCodeAt(i)) | 0;
      Math.random = function () { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      performance.now = () => 0;
      __api.startMatch({ mode: '2p', level: 'hard', fmt: 'p9', maps: [o.map], mods: false, modList: [], items: false, weather: false });
      __api.step(1 / 60, 110);
      G.dbg = [];
      const w = G.world, A = w.arena, P = w.players, DEF = mt(0), ATT = 1 - DEF;
      // everybody parked at the other end (out of the way), but the keeper if there is one
      const park = [1500, 1530, 1440, 1570];
      for (let i = 0; i < 4; i++) {
        const p = P[mb(i)];
        const x = i === 0 && o.kx !== undefined ? o.kx : park[i];
        p.x = mx(x); p.y = E.GROUND - E.COM_H * p.sc; p.vx = p.vy = p.a = p.w = 0; E.shapes(p);
      }
      w.balls.length = 1; w.ball = w.balls[0];
      const b = w.ball, s = o.shot;
      b.x = b.prevX = mx(s.x); b.y = b.prevY = s.y; b.vx = M ? -s.vx : s.vx; b.vy = s.vy; b.spin = 0; b.ang = 0; b.stillT = 0; b.over = -1;
      b.touchT[0] = b.touchT[1] = -1;
      const t0 = w.time, shooter = mb(2);
      b.lastTeam = ATT; b.lastBy[ATT] = shooter; b.lastPid = shooter; b.touchT[ATT] = t0; b.lastX = b.x; b.lastKind = 'kick'; b.lastAir = false;
      if (G.cf) G.cf = new G.cf.constructor();
      // (nothing of the kick-off counts: the watch of the round and the stats start again)
      Object.assign(G.hlw, { threat: [null, null], cand: [], group: null, flight: [null, null], miss: [], lastT: [-1, -1], act: [null, null], sf: [null, null],
        futNow: [-1, -1], futPrev: [-1, -1], blocks: [], ended: [null, null], mlog: [], saved: [] });
      Object.keys(G.ts).forEach(k => { if (Array.isArray(G.ts[k])) G.ts[k] = G.ts[k].map(() => 0); });
      G.ps.forEach(p => Object.keys(p).forEach(k => { p[k] = 0; })); G.pressT = [-9, -9, -9, -9];
      // every physics step of the game: the ball after it (seen from the left goal), who touched it, the frame events
      const path = [], orig = E.stepPlayers, ux = x => M ? WW - x : x;
      E.stepPlayers = function (ww, pr) {
        if (ww !== G.world) return orig.apply(this, arguments);
        const sc = orig.apply(this, arguments), bb = ww.balls[0];
        path.push([ww.time - t0, ux(bb.x), bb.y, M ? -bb.vx : bb.vx, bb.vy, bb.touchT[ATT] - t0, bb.touchT[DEF] - t0,
          (ww.events || []).filter(e => e.t === 'post').map(e => [ux(e.x), e.y]), sc < 0 ? -1 : sc === ATT ? 1 : 0]);
        return sc;
      };
      const slot = DEF;
      try {
        for (let i = 0; i < (o.secs || 3.2) * 120 && G.state === 'play'; i++) {
          const now = w.time - t0;
          if (o.press && Math.abs(now - o.press[0]) < 0.0045) G.hold[slot] = w.time + o.press[1];
          __api.step(1 / 120);
        }
      } finally { E.stepPlayers = orig; }
      const score = G.score.slice();
      if (G.state === 'scored') { for (let i = 0; i < 400 && G.state === 'scored' && !G.clipDone; i++) __api.step(1 / 60); }
      if (G.state !== 'over') __api.endMatch(true);
      // (the shooters' near misses only: a keeper's clearance flying the length of the pitch onto the other bar is one of
      // his own, nothing this referee looks at)
      const T = G.ts, hl = G.lastHL;
      const marks = []; if (hl) hl.clips.forEach(c => c.marks.forEach(m => { if (m.kind !== 'miss' || m.team === ATT) marks.push(m.kind); }));
      return { path, score: score.join('-'), goal: score[ATT] > 0 ? 1 : score[DEF] > 0 ? 0 : -1, miss: T.miss.reduce((a, v, i) => a + (P[i].team === ATT ? v : 0), 0), saves: G.ps.map(p => p.saves)[DEF],
        hlMiss: marks.filter(k => k === 'miss').length, hlSave: marks.filter(k => k === 'save').length,
        dbg: (G.dbg || []).filter(d => /miss|save|cf-|anyway|block|standing/.test(d.r)).map(d => d.r + (d.gap !== undefined ? '(' + d.gap + ')' : '') + '@' + (d.t - t0).toFixed(2)).join(' ') };
    };
  });
  const run = o => page.evaluate(o => window.__ms(o), o);
  const G0 = await page.evaluate(() => { const out = {}; ['soccer', 'moon', 'ice', 'giant', 'basket', 'football'].forEach(m => { const A = BGP.createWorld(m, null, 1).arena;
    out[m] = { type: A.type, goalD: A.goalD, goalTop: A.goalTop, rimY: A.rimY, boardX: A.boardX, rimFront: A.rimFront, barY: A.barY, postX: A.postX,
      R: A.P.ballR, g: A.P.gBall, GROUND: BGP.GROUND, W: BGP.W, segs: A.segs.filter(s => Math.max(s.x1, s.x2) < BGP.W / 2).map(s => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, r: s.r })) }; }); return out; });

  // ---------------- the referee: the ball's path only ----------------
  const NEAR = { goal: 1.9, hoop: 1.5, posts: 1.5 }, SPEED = 450, FROM = 0.1, LOOK = 2, WOOD = 0.04, SURE = 1, CLEAR = 2.6;
  const segDist = (s, x, y) => { const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L = dx * dx + dy * dy; let u = L > 0 ? ((x - s.x1) * dx + (y - s.y1) * dy) / L : 0; u = Math.max(0, Math.min(1, u));
    const px = s.x1 + u * dx, py = s.y1 + u * dy; return { d: Math.hypot(x - px, y - py), px, py }; };
  function judge(g, r) {
    const R = g.R, P = r.path, near = NEAR[g.type] * R;
    if (r.goal === 1) return { truth: 0, why: 'went in' };
    // the shot's pace (its first 0.15 s); the first touch by anybody after the kick: the step it shows on, its time
    let sp = 0;
    for (const q of P) if (q[0] <= 0.15 + 1e-9) sp = Math.max(sp, Math.hypot(q[3], q[4]));
    if (sp < SPEED - 5) return { truth: 0, why: 'slow (' + Math.round(sp) + ')' };
    const slowish = sp < SPEED + 5;
    let kT = P.findIndex(q => q[5] > 1e-6 || q[6] > -1);
    if (kT < 0) kT = Infinity;
    const tT = kT === Infinity ? Infinity : P[kT][0], touch = kT === Infinity ? Infinity : Math.max(P[kT][5] > 1e-6 ? P[kT][5] : -1, P[kT][6]);
    // (the frame: the bar over the goal mouth - the part within 24 px of the goal line -, the top of the post: within
    // one ball radius of the bar). 2: touching it for sure, 1: a hair from the limits (touching or not, in the part
    // that counts or not), 0: no
    const band = (x, y) => g.type === 'goal' ? (x >= g.goalD - 21 ? 2 : x >= g.goalD - 27 ? 1 : 0) : g.type === 'posts' ? (y <= g.barY + R - 3 ? 2 : y <= g.barY + R + 3 ? 1 : 0) : 0;
    const atFrame = (x, y) => Math.max(0, ...g.segs.map(s => { const q = segDist(s, x, y); return q.d > R + s.r + 2 ? 0 : Math.min(band(q.px, q.py), q.d > R + s.r + 0.75 ? 1 : 2); }));
    let best = Infinity, bestT = -1, wood = -1, woodEv = -1, edge = false;
    for (let k = 1; k < P.length; k++) {
      const [t, x, y, vx, vy] = P[k], [, px, py] = P[k - 1];
      if (t > LOOK + 1e-9 || (k > kT && t > tT + WOOD + 1e-9)) break;
      // heading for the goal (as it was just before; after the touch: as it was before the touch)
      const tw = -P[Math.max(0, Math.min(k, kT) - 1)][3];
      if (g.type !== 'hoop' && tw > 0) {
        // the frame by geometry (resting against it after the bounce within a hair, or half way through the step) -
        // or the game's own event there
        const fr = Math.max(atFrame(x, y), atFrame((px + x) / 2, (py + y) / 2));
        const ev = Math.max(0, ...P[k][7].filter(e => Math.hypot(e[0] - x, e[1] - y) <= R + 14).map(e => g.type === 'goal' ? (Math.abs(e[0] - g.goalD) <= 21 ? 2 : Math.abs(e[0] - g.goalD) <= 27 ? 1 : 0) : band(e[0], e[1])));
        if (wood < 0 && fr === 2) wood = t;
        if (woodEv < 0 && ev === 2) woodEv = t;
        if (fr === 1 || ev === 1) edge = true;
      }
      if (k >= kT || t < FROM - 1e-9) continue; // (how close: only the shot's own flight, from 0.1 s after the kick)
      let gap = Infinity;
      if (g.type === 'goal') {
        const top = g.goalTop + 4, d = x - g.goalD, pd = px - g.goalD;
        if (pd >= 0 && d < 0 && vx < 0) { // crossing the goal line, heading in
          const yc = py + (y - py) * pd / (pd - d);
          if (yc < top) gap = top - yc;
        } else if (y > top && d >= -R && d <= 2 * R && vx <= 0) gap = d + R; // under the bar, on its way or stopped
        // (in front of the line over the bar: heading in fast, as the rules measure it)
        else if (y <= top && d >= 0 && d <= 2 * R && -vx > 100) gap = Math.hypot(d, top - y);
        if (Math.hypot(d, y - g.goalTop) <= R + 10 && -vx > 0) gap = Math.min(gap, R);
      } else if (g.type === 'posts') {
        const top = g.barY - 4, d = x - g.postX;
        if (d >= 0 && d <= 2 * R && -vx > 100) gap = Math.hypot(d, Math.max(0, y - top));
      } else if (g.type === 'hoop') {
        if (vy > 0 && x >= g.boardX && py <= g.rimY) gap = Math.hypot(Math.max(0, x - g.rimFront), Math.max(0, g.rimY - y));
      }
      if (gap < best) { best = gap; bestT = t; }
    }
    if (wood >= 0 || woodEv >= 0) {
      if (slowish) return { truth: -1, why: 'pace at the limit' };
      return { truth: 1, why: 'frame@' + (wood >= 0 ? wood : woodEv).toFixed(2) + (wood < 0 ? ' (event only)' : woodEv < 0 ? ' (geometry only)' : '') };
    }
    // stopped right there by somebody (a touch within 0.15 s of its nearest moment): not missed, stopped
    const cut = touch - bestT < 0.15;
    if (best <= near - SURE && !cut && !slowish) return { truth: 1, why: 'gap ' + (best / R).toFixed(2) + 'R@' + bestT.toFixed(2) };
    if (edge) return { truth: -1, why: 'the frame at the limit' };
    if (best >= CLEAR * R || (cut && best > near + SURE)) return { truth: 0, why: 'gap ' + (best === Infinity ? 'none' : (best / R).toFixed(2) + 'R') + (cut ? ' (stopped)' : '') };
    return { truth: -1, why: 'gap ' + (best / R).toFixed(2) + 'R (at the limit' + (cut ? ', touched' : '') + ')' };
  }

  // ---------------- the situations ----------------
  // from (x0, y0) to (x1, y1) in T seconds (no drag)
  const arc = (g, x0, y0, x1, y1, T) => ({ x: x0, y: y0, vx: (x1 - x0) / T, vy: (y1 - y0 - 0.5 * g.g * T * T) / T });
  function shots(g) {
    const out = [], R = g.R, GR = g.GROUND - R;
    if (g.type === 'goal') {
      // crossing the goal line with the ball's centre `c` px above / below the front of the bar (the bar's centre),
      // from 150 - 1000 px out, in 0.3 - 1.3 s; flat, rising from the ground, dipping, steep lobs from high up
      const cs = [-(R + 40), -(R + 12), -(R + 4), -R, -18, -10, -4, 0, 4, 10, 18, R, R + 4, R + 8, R + 12, R + 16, R + 20, R + 26, R + 34, R + 45, R + 60, R + 90, 2 * R + 120];
      for (const dist of [150, 380, 700, 1000]) for (const T of [0.3, 0.55, 0.9, 1.3]) for (const c of cs) for (const kind of ['flat', 'rise', 'lob']) {
        const y1 = g.goalTop - c, x1 = g.goalD;
        const y0 = kind === 'flat' ? y1 : kind === 'rise' ? GR : Math.max(-300, y1 - 350 - 300 * T);
        out.push({ kind, dist, T, c, shot: arc(g, x1 + dist, y0, x1, y1, T) });
      }
      // at the front corner of the bar from every direction (the centre one radius + the bar away from it)
      for (let a = -170; a <= 170; a += 20) for (const T of [0.35, 0.8]) for (const dist of [200, 600]) {
        const rad = a * Math.PI / 180, hx = g.goalD + (R + 7) * Math.cos(rad), hy = g.goalTop - (R + 7) * Math.sin(rad);
        if (hx < g.goalD - 10) continue; // (from behind the line: not a shot at it)
        const y0 = hy - 200 + 400 * ((a + 180) % 3) / 3;
        out.push({ kind: 'corner', dist, T, c: a, shot: arc(g, hx + dist, Math.min(GR, y0), hx, hy, T) });
      }
      // steep lobs dropping at the goal line, hardly moving in any more: onto the bar, a hair over it, onto the roof
      for (const dist of [40, 70, 110]) for (const T of [0.8, 1.1, 1.4]) for (const c of [-(R + 4), 0, R, R + 6, R + 12, R + 20, R + 35]) {
        const y1 = g.goalTop - c;
        out.push({ kind: 'steep', dist, T, c, shot: arc(g, g.goalD + dist, Math.max(-300, y1 - 150), g.goalD, y1, T) });
      }
      // rolling along the ground, every pace: some stop short, some on the line, some go in
      for (const dist of [250, 500, 900]) for (let v = 450; v <= 1100; v += 25) out.push({ kind: 'roll', dist, T: 0, c: v, shot: { x: g.goalD + dist, y: GR, vx: -v, vy: 0 } });
      // bouncing in front of the line (dropping from up high at the goal mouth)
      for (const dx of [10, 30, 60, 100]) for (const T of [0.5, 0.9]) out.push({ kind: 'bounce', dist: dx, T, c: 0, shot: arc(g, g.goalD + dx + 500, GR - 260, g.goalD + dx, GR, T) });
    } else if (g.type === 'posts') {
      // at the top of the post (the bar) and just over / under it, from 200 - 900 px out
      const cs = [-(R + 30), -(R + 8), -R, -12, -4, 0, 4, 12, R, R + 8, R + 16, R + 30, R + 60];
      for (const dist of [200, 500, 900]) for (const T of [0.35, 0.7, 1.1]) for (const c of cs) for (const kind of ['flat', 'rise']) {
        const y1 = g.barY - c, x1 = g.postX;
        out.push({ kind, dist, T, c, shot: arc(g, x1 + dist, kind === 'flat' ? y1 : GR, x1, y1, T) });
      }
      for (const dist of [250, 600]) for (const T of [0.4, 0.8]) out.push({ kind: 'low', dist, T, c: 0, shot: arc(g, g.postX + dist, GR, g.postX, GR - 40, T) }); // (low into the post: no near miss)
    } else if (g.type === 'hoop') {
      // coming down onto the ring: its middle, its front, just in front of it, the board; from 250 - 900 px out
      const xm = (g.boardX + g.rimFront) / 2;
      for (const dist of [250, 500, 900]) for (const T of [0.7, 1, 1.4]) for (const dx of [-60, -30, 0, 30, 60, 75, 85, 95, 110, 130]) for (const y0 of [GR - 120, GR])
        out.push({ kind: y0 < GR ? 'jump' : 'floor', dist, T, c: dx, shot: arc(g, xm + dist, y0, xm + dx, g.rimY - R - 4, T) });
    }
    return out;
  }
  const spots = g => g.type === 'goal' ? [g.goalD + 25, g.goalD + 70] : g.type === 'posts' ? [g.postX + 60] : [g.boardX + 90];
  const stats = {}, bad = [];
  let total = 0;
  async function sweep(label, base, opts) {
    const g = G0[base.map], list = shots(g).filter((_, i) => i % ((opts && opts.sub || 1) * (QUICK ? 3 : 1)) === 0);
    const st = stats[label] = { n: 0, must: 0, none: 0, either: 0, hit: 0, missed: 0, extra: 0, hl: 0, both: 0 };
    const kxs = opts && opts.keeper ? spots(g) : [undefined];
    for (const s of list) for (const kx of kxs) for (const press of (opts && opts.press ? [null, [0, 0.25], [Math.max(0, s.T - 0.45), 0.25]] : [null])) {
      const o = Object.assign({}, base, { shot: s.shot }, kx !== undefined ? { kx } : {}, press ? { press } : {});
      const r = await run(o);
      total++; st.n++;
      const j = judge(g, r), said = r.miss;
      if (r.saves > 0 && said > 0) st.both++; // (the bar, then the keeper saves the ball dropping in: both)
      // a save the game counted at that moment is what it was (the keeper put it onto the bar)
      const truth = r.saves > 0 && j.truth === 1 ? -1 : j.truth;
      if (truth === 1) { st.must++; if (said >= 1) st.hit++; else { st.missed++; bad.push({ label, kind: 'MISSED near miss', s, kx, press, j, r: { goal: r.goal, miss: r.miss, saves: r.saves, dbg: r.dbg } }); } }
      else if (truth === 0) { st.none++; if (said > 0) { st.extra++; bad.push({ label, kind: 'EXTRA near miss', s, kx, press, j, r: { goal: r.goal, miss: r.miss, dbg: r.dbg } }); } }
      else st.either++;
      // a near miss the stats counted is in the highlight too (one per match: the best fifth is at least one)
      if (said > 0 && r.hlMiss < 1) { st.hl++; bad.push({ label, kind: 'near miss NOT IN THE HIGHLIGHT', s, kx, press, r: { miss: r.miss, hlMiss: r.hlMiss, dbg: r.dbg } }); }
    }
    console.log(label.padEnd(44) + String(st.n).padStart(5) + ' | sure ' + String(st.must).padStart(4) + ' flagged ' + String(st.hit).padStart(4) +
      ' | sure none ' + String(st.none).padStart(4) + ' | at the limit ' + String(st.either).padStart(3) +
      (st.missed ? ' | MISSED ' + st.missed : '') + (st.extra ? ' | EXTRA ' + st.extra : '') + (st.hl ? ' | NOT IN HIGHLIGHT ' + st.hl : '') + (st.both ? ' | save + near miss ' + st.both : ''));
  }
  const t1 = Date.now();
  console.log('--- nobody near ---');
  for (const m of ['soccer', 'moon', 'ice', 'giant']) {
    await sweep(m + ', left goal', { map: m }, { sub: m === 'soccer' ? 1 : 2 });
    await sweep(m + ', right goal', { map: m, mirror: true }, { sub: m === 'soccer' ? 2 : 4 });
  }
  await sweep('american football, left posts', { map: 'football' });
  await sweep('american football, right posts', { map: 'football', mirror: true }, { sub: 2 });
  await sweep('basketball, left hoop', { map: 'basket' });
  await sweep('basketball, right hoop', { map: 'basket', mirror: true }, { sub: 2 });
  console.log('--- a keeper in the way (standing, or jumping to tip it) ---');
  await sweep('soccer, keeper standing', { map: 'soccer' }, { sub: 3, keeper: true });
  await sweep('soccer, keeper jumping', { map: 'soccer' }, { sub: 6, keeper: true, press: true });
  await sweep('soccer, keeper jumping, right goal', { map: 'soccer', mirror: true }, { sub: 12, keeper: true, press: true });
  await sweep('giant, keeper jumping', { map: 'giant' }, { sub: 8, keeper: true, press: true });
  await sweep('american football, keeper jumping', { map: 'football' }, { sub: 4, keeper: true, press: true });
  console.log('\n' + total + ' situations in ' + Math.round((Date.now() - t1) / 1000) + ' s');
  console.log(errs.length ? 'PAGE ERRORS:\n' + errs.slice(0, 5).join('\n') : 'no page errors');
  if (bad.length) {
    console.log('\n' + bad.length + ' problems:');
    bad.slice(0, 40).forEach(x => console.log(JSON.stringify(x)));
  } else console.log('no problems: every sure near miss flagged (stats and highlight), no near miss where there was none');
  await browser.close();
  process.exit(bad.length || errs.length ? 1 : 0);
})();
