// v4.3.1: the giant ball's goal a little lower (455 high, 700 in v4.3); a moving crossbar comes down to a little above
// the players' heads and goes up a little above the goal, never higher than a jump still gets to; objects that bounce
// players; the ball's shape (square, triangle, ...); share codes for one's own sports (and in the history, also after
// the sport is deleted); the editor's bot preview shows the power-ups as a match does; a ↺ on every object setting; a
// goal an object made has its own words ("ĐỒ VẬT GHI!" - not "SÚT XA SIÊU PHẨM!" for a ball nobody had kicked).
const { chromium } = require('playwright');
const path = require('path');
const E = require('../www/engine.js');
(async () => {
  let fails = 0, n = 0;
  const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };

  console.log('--- the giant ball\'s goal ---');
  {
    const A = E.buildArena('giant', E.DEFAULT_SETTINGS, {});
    // the red line the player drew on a screenshot: about 485 above the pitch at the goals (v4.3.2: a little higher -
    // 475-485 the player said: 480 - test/v432.cjs)
    check('480 high (v4.3.2; 455 in v4.3.1): the crossbar 475-485 above the pitch', A.goalH === 480 && E.GROUND - A.goalTop >= 475 && E.GROUND - A.goalTop <= 485,
      'front ' + (E.GROUND - A.goalTop) + ', back ' + (E.GROUND - A.goalTop + 20));
    check('...the ball still at most a quarter of it, the goal deeper than the ball', A.P.ballR === 62 && A.goalD >= 2 * A.P.ballR + 70, 'R ' + A.P.ballR + ' depth ' + A.goalD);
  }

  console.log('--- a moving crossbar ---');
  // a player's highest point standing (swaying) and at the top of a press (jump + kick) from standing, measured
  const topOf = p => { let t = 1e9; for (let j = 0; j < E.NS; j++) t = Math.min(t, p.sy[j] - E.RAD[j] * p.sc); return E.GROUND - t; };
  function measure(id, mods) {
    let stand = 0, reach = [];
    for (let seed = 1; seed <= 4; seed++) for (const wait of [130, 200, 270]) {
      const w = E.createWorld(id, null, seed, mods); w.events = null;
      const away = () => w.balls.forEach(b => { b.x = b.prevX = 800; b.y = b.prevY = -3000; b.vx = b.vy = 0; });
      for (let i = 0; i < wait; i++) { away(); E.stepPlayers(w, [false, false, false, false]); stand = Math.max(stand, topOf(w.players[0])); }
      let hi = 0;
      for (let i = 0; i < 150; i++) { away(); E.stepPlayers(w, [i < 12, false, false, false]); hi = Math.max(hi, topOf(w.players[0])); }
      reach.push(hi);
    }
    reach.sort((a, b) => a - b);
    return { stand, reach: reach[reach.length >> 1] }; // (the middle one: an ordinary jump)
  }
  const rows = [];
  let allLow = true, allHigh = true, allReach = true, allRise = true;
  for (const id of E.MAPS.filter(m => m.type === 'goal').map(m => m.id)) for (const mod of ['', 'giant', 'tiny', 'lowGrav']) for (const beg of [false, true]) {
    const mods = { movingGoal: true }; if (mod) mods[mod] = true;
    const s = Object.assign({}, E.DEFAULT_SETTINGS, { beginner: beg });
    const w = E.createWorld(id, s, 3, mods); w.events = null;
    let lo = 1e9, hi = 0;
    for (let i = 0; i < 120 * 12; i++) { E.stepPlayers(w, [false, false, false, false]); const h = E.GROUND - w.arena.goalTop; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const A = w.arena, R = A.P.ballR, m = beg ? { stand: 0, reach: 0 } : measure(id, mod ? { [mod]: true } : {});
    // lowest: a little above a player's head (the crossbar 7 thick: 15-40 px between them), and the ball still fits
    const gap = lo - 7 - m.stand;
    if (!beg && (gap < 15 || gap > 40) && lo > 2 * R + 41) allLow = false;
    if (lo < 2 * R + 39) allLow = false;
    // highest: a little above the goal (at most 8 %), and a ball under it is one an ordinary jump gets to
    if (hi > A.goalH * 1.08 + 1 || hi < A.goalH - 1 || hi > E.GOAL_MAX) allHigh = false;
    if (!beg && hi > A.goalH + 1 && m.reach < hi - 7 - 2 * R) allReach = false;
    if (!beg && !mod && hi < A.goalH * 1.05) allRise = false;
    rows.push(`${id.padEnd(6)} ${(mod || '-').padEnd(7)} beg ${beg ? 'Y' : 'N'}  goal ${A.goalH | 0}  rides ${lo | 0}-${hi | 0}` + (beg ? '' : `  head ${m.stand | 0}  jump reaches ${m.reach | 0}  ball under the top ${(hi - 7 - 2 * R) | 0}-${(hi - 7) | 0}`));
  }
  console.log(rows.join('\n'));
  check('lowest: a little above a standing player\'s head (15-40 px between), never too low for the ball', allLow, '');
  check('highest: never lower than the goal, at most 8 % above it, on the screen', allHigh, '');
  check('...rising above the goal only as far as an ordinary jump still gets to a ball under the crossbar', allReach, '');
  check('...ordinary players: it does go up a little above the goal (5-8 %)', allRise, '');
  {
    // a player standing in the goal mouth when the crossbar is at its lowest: under it, not knocked over by it
    const w = E.createWorld('giant', null, 5, { movingGoal: true }); w.events = null;
    const A = w.arena, p = w.players[0];
    w.time = (1.5 * Math.PI) / 1.1 - 1; // the lowest is a second away
    p.x = A.goalD - 30; p.vx = 0;
    let under = true, upright = true, minGap = 1e9;
    for (let i = 0; i < 240; i++) {
      w.balls.forEach(b => { b.x = b.prevX = 800; b.y = b.prevY = -3000; b.vx = b.vy = 0; });
      E.stepPlayers(w, [false, false, false, false]);
      const g = (E.GROUND - A.goalTop - 7) - topOf(p); minGap = Math.min(minGap, g);
      if (g < 0) under = false; if (Math.abs(p.a) > 0.6) upright = false;
    }
    check('a player standing in the goal mouth at the lowest: still under the crossbar, still standing', under && upright, 'smallest gap ' + minGap.toFixed(1) + ' px');
  }

  console.log('--- objects that bounce players ---');
  {
    const top = E.GROUND - 300;
    const trial = (pb, pe, dropH) => {
      const m = E.normMap({ id: 'c_pb', name: 'pb', base: 'soccer', objs: [{ k: 'bar', x: 800, y: top + 12, len: 500, r: 12, ang: 0, pl: true, pb, pe, mir: false }] });
      const w = E.createWorld(m, null, 4, {}); w.events = null;
      const p = w.players[0];
      w.players.forEach((q, i) => { if (i) q.active = false; });
      p.x = 800; p.y = top - 95 - dropH; p.vx = 0; p.vy = 0; p.a = 0; p.w = 0;
      let impact = 0, rebound = 0, hit = false, later = 0;
      for (let i = 0; i < 240; i++) {
        w.balls.forEach(b => { b.x = b.prevX = 200; b.y = b.prevY = -3000; b.vx = b.vy = 0; });
        const vy0 = p.vy;
        E.stepPlayers(w, [false, false, false, false]);
        if (!hit && vy0 > 50 && p.vy < vy0 - 50) { hit = true; impact = vy0; }
        if (hit && i < 200) rebound = Math.max(rebound, -p.vy);
        if (i > 120) later = Math.max(later, Math.abs(p.vy));
      }
      return { impact: Math.round(impact), rebound: Math.round(rebound), later: Math.round(later) };
    };
    const off = trial(false, 0.9, 300), on = trial(true, 0.9, 300), half = trial(true, 0.5, 300), big = trial(true, 1.5, 1200), still = trial(true, 1.5, 2);
    check('🤸 a player falling onto an object: off - lands (no bounce); on - bounced back up, as much as its player bounce', off.rebound < 60 && on.rebound > 0.7 * on.impact && half.rebound > 0.3 * half.impact && half.rebound < on.rebound,
      JSON.stringify({ off, half, on }));
    check('...above 1 never faster than 1500 px/s; standing / lying on it: no bounce', big.rebound <= 1500 && big.later <= 2200 && still.rebound < 60 && still.later < 60, JSON.stringify({ big, still }));
    const d = E.normMap({ id: 'cq', objs: [{ k: 'bar' }, { k: 'round', pb: true, pe: 1.2 }, { k: 'bar', pb: 'yes', pe: 9 }] }).def.objs;
    check('...off unless switched on (older sports: off), its amount 0-1.5', d[0].pb === false && d[0].pe === 0.9 && d[1].pb === true && d[1].pe === 1.2 && d[2].pb === false && d[2].pe === 1.5, JSON.stringify(d.map(o => [o.pb, o.pe])));
    const A = E.buildArena(E.normMap({ id: 'cq', objs: [{ k: 'bar', pb: true, pe: 1, pl: false }, { k: 'bar', pb: true, pe: 1 }] }), E.DEFAULT_SETTINGS, {});
    check('...only for an object that stops players (🧍 Chặn cả người)', A.objs.filter(q => q.o.pl === false).every(q => q.s.pe === 0) && A.objs.filter(q => q.o.pl).every(q => q.s.pe === 1), JSON.stringify(A.objs.map(q => q.s.pe)));
  }

  console.log('--- the ball\'s shape ---');
  {
    const SH = ['square', 'triangle', 'pentagon', 'hexagon', 'star'];
    check('a custom sport\'s ball is round unless it says otherwise; the game\'s own sports: round', E.normMap({ id: 'cq' }).def.shape === 'round' && E.normMap({ id: 'cq', shape: 'blob' }).def.shape === 'round' &&
      E.MAPS.every(m => E.buildArena(m.id, E.DEFAULT_SETTINGS, {}).P.shapeN === 0), '');
    const rows = [];
    let flat = true, tumbles = true, same = true;
    for (const shape of SH) {
      const m = E.normMap({ id: 'c_s', name: 's', base: 'soccer', shape });
      const w = E.createWorld(m, null, 4, {}); w.events = null; w.players.forEach(p => p.active = false); E.resetRound(w, 0);
      const b = w.ball, P = w.arena.P, apo = P.shapeRc * Math.cos(Math.PI / P.shapeN);
      // as much ball as a round one: the same area
      const area = P.shapeN / 2 * P.shapeRc * P.shapeRc * Math.sin(2 * Math.PI / P.shapeN);
      if (Math.abs(area - Math.PI * P.ballR * P.ballR) > 1) same = false;
      let worstOff = 0, worstT = 0;
      for (const ang of [0.2, 0.6, 1.1]) for (const vx of [0, 300]) {
        b.x = b.prevX = 800; b.y = b.prevY = E.GROUND - 300; b.vx = vx; b.vy = 0; b.ang = ang; b.spin = 0;
        const tr = [];
        for (let i = 0; i < 120 * 5; i++) { E.stepPlayers(w, [0, 0, 0, 0]); tr.push([b.x, b.y, b.ang]); }
        const L = tr[tr.length - 1]; let k = tr.length - 1;
        while (k > 0 && Math.abs(tr[k][0] - L[0]) < 1 && Math.abs(tr[k][1] - L[1]) < 1 && Math.abs(tr[k][2] - L[2]) < 0.02) k--;
        worstT = Math.max(worstT, k / 120); worstOff = Math.max(worstOff, Math.abs(E.GROUND - b.y - apo));
      }
      if (worstOff > 1 || worstT > 3.5) flat = false;
      // pushed along the ground: it tips over its corners (turns), and stops much sooner than a round ball
      b.x = b.prevX = 400; b.vx = 700; b.vy = 0; b.spin = 0;
      let turned = 0; const a0 = b.ang;
      for (let i = 0; i < 240; i++) { E.stepPlayers(w, [0, 0, 0, 0]); turned = Math.max(turned, Math.abs(b.ang - a0)); }
      if (turned < 1 || b.x - 400 > 450) tumbles = false;
      rows.push(shape + ': lies flat ' + worstOff.toFixed(2) + ' px off, still after ' + worstT.toFixed(2) + ' s, pushed: turned ' + turned.toFixed(1) + ' rad, went ' + Math.round(b.x - 400));
    }
    console.log('     ' + rows.join('\n     '));
    check('a ball with corners is as much ball as a round one (the same area)', same, '');
    check('...dropped any way up it comes to lie still on a side (within 3,5 s)', flat, '');
    check('...pushed along the ground it tips over its corners and stops soon', tumbles, '');
    let ok = true, goals = 0;
    for (const base of ['soccer', 'basket', 'volley']) for (const shape of SH) {
      const w = E.createWorld(E.normMap({ id: 'c_' + shape, name: 's', base, shape, objs: [{ k: 'bar', x: 500, y: 500, len: 200, r: 10, ang: 20 }] }), null, 2, {});
      const a = new E.Bot(0, 'normal', 1), b = new E.Bot(1, 'normal', 2);
      for (let t = 0; t < 120 * 20; t++) {
        const s = E.step(w, a.update(w), b.update(w));
        if (s >= 0) { goals++; E.resetRound(w, 1 - s); a.reset(); b.reset(); }
        if (!w.balls.every(q => isFinite(q.x) && isFinite(q.y) && isFinite(q.spin))) { ok = false; break; }
      }
    }
    check('...bots play with every shape (goal, hoop, net, with an object): nothing breaks, points are scored', ok && goals > 10, goals + ' points in 15 matches of 20 s');
    const d = E.normMap({ id: 'cq', shape: 'triangle', ball: 'plain' }).def;
    check('...its shape goes with its share code', E.readCode(E.shareCode(d)).shape === 'triangle', '');
  }

  console.log('--- share codes ---');
  {
    const def = E.normMap({ id: 'c_share', name: 'Thử Đá ⚡ <b>', icon: '🐉', base: 'basket', type: 'goal', goalH: 400, ballR: 30, solo: true, balls: 2, pScale: 1.2, ball: 'plain', ballCol: '#123456',
      lift: 31 / (180 / Math.PI), crowd: false, dark: true, skyDeco: 'stars', items: ['kick', 'magnet'], itemDur: 2, itemEvery: 0.55, music: 'moon',
      objs: [{ k: 'bar', x: 500, y: 500, len: 300, r: 10, ang: 17, mv: 'updown', amp: 100, col: '#ff0000', pb: true, pe: 1.15 }, { k: 'round', x: 800, y: 300, r: 40, e: 1.4, mir: false, pl: false, mv: 'spin', spd: 2.5 }] }).def;
    const code = E.shareCode(def), back = E.readCode(code);
    const strip = d => { const c = JSON.parse(JSON.stringify(d)); delete c.id; return JSON.stringify(c); };
    check('a sport -> a code -> the same sport (every value, its objects; only the id is the new owner\'s)', back && strip(back) === strip(def) && back.id === 'c_custom', code.length + ' characters');
    check('...every base sport and every way of scoring', E.MAPS.every(m => E.CUSTOM_TYPES.every(t => { const d = E.normMap({ id: 'cx', base: m.id, type: t, name: 'X ' + m.id }).def; return strip(E.readCode(E.shareCode(d))) === strip(d); })), '');
    const MAX = Object.assign({}, def, { objs: new Array(E.MAX_OBJS).fill(0).map((_, i) => ({ k: i % 2 ? 'round' : 'bar', x: 100 + i * 37.5, y: 200 + i * 11.25, len: 123.4, ang: -45.5, mv: 'leftright', amp: 210, spd: 1.75, col: '#abcdef' })) });
    const big = E.shareCode(MAX);
    check('...a sport with all 12 objects too, and the code stays short enough to send in a message', strip(E.readCode(big)) === strip(E.normMap(MAX).def) && big.length < 2000 && code.length < 700, big.length + ' characters');
    check('...words, spaces, line breaks around and inside it don\'t matter', strip(E.readCode('Mã môn nè:\n  ' + code.slice(0, 50) + ' \n' + code.slice(50) + '\nchơi thử nha')) === strip(def), '');
    const bad = [code.slice(0, -1), code.slice(0, 60), code.replace(/\.(.)/, (m, c) => '.' + (c === 'W' ? 'X' : 'W')), code.slice(0, 30) + code.slice(31), '', 'BGP1..000000', 'hello', 'BGP1.' + Buffer.from('{"a":1}').toString('base64url'), null];
    check('a code cut short, mistyped or made up is turned down (nothing made from it)', bad.every(c => E.readCode(c) === null), bad.map(c => E.readCode(c) === null ? '.' : 'X').join(''));
    // a code made today still makes the same sport after an update changes the game's sport it started from
    const mine = E.normMap({ id: 'cy', base: 'giant', name: 'Của tôi' }).def, c2 = E.shareCode(mine), g = E.MAP_BY_ID.giant, h0 = g.goalH;
    g.goalH = 333; const later = E.readCode(c2); g.goalH = h0;
    check('...the code has every value: an update changing the game\'s sports doesn\'t change a sport made from a code', later.goalH === mine.goalH, later.goalH + ' / ' + mine.goalH);
  }

  console.log('--- in the game ---');
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }).catch(() => chromium.launch());
  const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PE ' + String(e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') errs.push('CE ' + m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(500);
  const ev = (f, a) => page.evaluate(f, a);
  await page.tap('[data-act="skipTutorial"]:visible');
  await ev(() => { BGMeta.D.edTour = 1; });
  await page.tap('#customBtn'); await page.waitForTimeout(200);

  // --- one sport of one's own, and a copy of it ---
  await page.tap('#cuNew'); await page.waitForTimeout(200);
  await page.tap('.cuBases .btn >> text=Bóng khổng lồ'); await page.waitForTimeout(400);
  await page.fill('#edFields input.name', 'Khổng lồ tí hon'); await page.waitForTimeout(100);
  await ev(() => { document.querySelector('[data-sec="people"]').click(); });
  let r = await ev(() => { const row = Array.from(document.querySelectorAll('#edFields .ef')).find(e => /Cỡ người/.test(e.textContent)); const inp = row.querySelector('input[type=range]'); inp.value = 0.7; inp.dispatchEvent(new Event('input')); return BGEditor._state().def.pScale; });
  await page.tap('#edSave'); await page.waitForTimeout(200);

  // --- the bot preview: power-ups as in a match ---
  await page.tap('#edLive'); await page.waitForTimeout(600);
  r = await ev(() => {
    const pv = BGEditor._preview(), w = pv.w, cv = document.createElement('canvas');
    cv.width = 800; cv.height = 450;
    const c = cv.getContext('2d'), shot = fx => { BGEditor._drawScene(c, 800, 450, w, 1, null, fx); return c.getImageData(0, 0, 800, 450).data; };
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n; };
    const keep = JSON.stringify(w.fx), none = { trails: [[], []], note: '', noteT: 0 };
    Object.assign(w.fx, { kick: [0, 0], shield: [0, 0], freeze: [0, 0], big: [0, 0, 0, 0], magnetT: 0, magnetId: -1 });
    w.balls[0].x = 800; w.balls[0].y = 400; w.balls[0].lastTeam = 0;
    const base = shot(none), out = {};
    w.fx.freeze[1] = 2; out.freeze = diff(base, shot(none)); w.fx.freeze[1] = 0;
    w.fx.shield[0] = 5; out.shield = diff(base, shot(none)); w.fx.shield[0] = 0;
    w.fx.magnetT = 4; w.fx.magnetId = 0; out.magnet = diff(base, shot(none)); w.fx.magnetT = 0; w.fx.magnetId = -1;
    w.fx.big[0] = 5; out.big = diff(base, shot(none)); w.fx.big[0] = 0;
    const tr = { trails: [[500, 300, 560, 320, 620, 340, 680, 360, 740, 380, 800, 400], []], note: '', noteT: 0 };
    const plain = shot(tr); w.fx.kick[0] = 5; out.fire = diff(plain, shot(tr)); w.fx.kick[0] = 0;
    out.note = diff(base, shot({ trails: [[], []], note: '❄️ Đỏ: Đóng băng!', noteT: 1 }));
    // the side icons need the live state; a still picture (not live) shows nothing of it
    w.fx.freeze[1] = 2; out.icons = diff(shot({ trails: [[], []], note: '', noteT: 0 }), (() => { BGEditor._drawScene(c, 800, 450, w, 1, null, null); return c.getImageData(0, 0, 800, 450).data; })()); w.fx.freeze[1] = 0;
    Object.assign(w.fx, JSON.parse(keep));
    // a power-up picked up while the bots play: written over the pitch
    w.events.push({ t: 'pickup', type: 'freeze', id: 2, x: 0, y: 0 });
    return out;
  });
  await page.waitForTimeout(150);
  const note = await ev(() => BGEditor._preview().fx.note);
  check('🤖 Xem bot đá thử: ❄️ the frozen side in ice, 🛡️ the shield, 🧲 the magnet, 🍄 a big player, 🔥 the fire trail, who picked up what, the side\'s icons - as in a match',
    Object.values(r).every(v => v > 40) && /Xanh: Đóng băng/.test(note), JSON.stringify(r) + ' ' + note);
  await page.tap('#edLive'); await page.waitForTimeout(100);

  // the ball's shape in ⚽ Bóng, drawn on the picture
  r = await ev(() => {
    document.querySelector('[data-sec="ball"]').click();
    const row = Array.from(document.querySelectorAll('#edFields .ef')).find(e => e.querySelector('.efLab') && e.querySelector('.efLab').textContent === 'Hình dạng quả bóng');
    const opts = row ? Array.from(row.querySelectorAll('.efSeg button')).map(b => b.textContent) : [];
    const w = BGEditor._preview().w, cv = document.createElement('canvas'); cv.width = 800; cv.height = 450;
    const c = cv.getContext('2d'), shot = () => { BGEditor._drawScene(c, 800, 450, w, 1, null, null); return c.getImageData(0, 0, 800, 450).data; };
    w.balls[0].x = 800; w.balls[0].y = 500; w.balls[0].ang = 0.4;
    const before = shot();
    row.querySelectorAll('.efSeg button')[1].click(); // 🟥 square
    const s = BGEditor._state().def.shape, w2 = BGEditor._preview().w; w2.balls[0].x = 800; w2.balls[0].y = 500; w2.balls[0].ang = 0.4;
    const P = w2.arena.P; BGEditor._drawScene(c, 800, 450, w2, 1, null, null); const after = c.getImageData(0, 0, 800, 450).data;
    let n = 0; for (let i = 0; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 30) n++;
    row.querySelector('.efReset').click(); // ↺ back to round
    return { opts, s, sides: P.shapeN, n, back: BGEditor._state().def.shape };
  });
  check('⚽ Bóng → "Hình dạng quả bóng": ⚪ Tròn · 🟥 Vuông · 🔺 Tam giác · ⬟ Ngũ giác · ⬢ Lục giác · ⭐ Ngôi sao, the picture\'s ball takes it, ↺ back to round',
    r.opts.length === 6 && /Vuông/.test(r.opts[1]) && /Ngôi sao/.test(r.opts[5]) && r.s === 'square' && r.sides === 4 && r.n > 60 && r.back === 'round', JSON.stringify(r));

  // --- 🧱 objects: a ↺ on every setting (as in the other sections) ---
  const objRow = (label, v) => ev(([label, v]) => {
    const row = Array.from(document.querySelectorAll('#edFields .ef')).find(e => e.querySelector('.efLab') && e.querySelector('.efLab').textContent === label);
    if (v !== undefined) { const inp = row.querySelector('input[type=range]'); inp.value = v; inp.dispatchEvent(new Event('input')); }
    return row;
  }, [label, v]);
  const resetRow = label => ev(label => {
    const row = Array.from(document.querySelectorAll('#edFields .ef')).find(e => (e.querySelector('.efLab') && e.querySelector('.efLab').textContent === label) || (e.querySelector('.efToggle') && e.querySelector('.efToggle').textContent.indexOf(label) === 0));
    row.querySelector('.efReset').click();
  }, label);
  const obj0 = () => ev(() => { const o = BGEditor._state().def.objs[0]; return { x: o.x, e: o.e, mir: o.mir, r: o.r, col: o.col }; });
  await ev(() => document.querySelector('[data-sec="objs"]').click());
  await ev(() => document.querySelectorAll('.efAdd .chip')[4].click()); // 🍄 a bouncy mushroom
  r = await ev(() => {
    const rows = Array.from(document.querySelectorAll('#edFields .ef'));
    return { rows: rows.length, resets: rows.filter(e => e.querySelector('.efReset')).length, all: !!Array.from(document.querySelectorAll('#edFields .btn')).find(b => /Cả đồ vật này/.test(b.textContent)) };
  });
  check('🧱 Đồ vật: every setting of the object has its ↺ (the on / off ones too), and "↺ Cả đồ vật này về như cũ"', r.rows >= 8 && r.resets === r.rows && r.all, JSON.stringify(r));
  const added = await obj0();
  // 🤸 players bounce: a switch, and its amount once it is on
  const pbRows = () => ev(() => Array.from(document.querySelectorAll('#edFields .ef')).map(e => (e.querySelector('.efLab') || e.querySelector('.efToggle') || {}).textContent || '').filter(t => /nảy của người|chạm vào thì nảy/.test(t)));
  const pb0 = await pbRows();
  await ev(() => Array.from(document.querySelectorAll('#edFields .efToggle')).find(b => /chạm vào thì nảy/.test(b.textContent)).click());
  const pb1 = await pbRows();
  await objRow('Độ nảy của người', 1.2);
  const pbv = await ev(() => { const o = BGEditor._state().def.objs[0], q = BGEditor._preview().w.arena.objs.find(x => x.o === BGEditor._preview().w.arena.map.objs[0]); return { pb: o.pb, pe: o.pe, seg: q && q.s.pe }; });
  await ev(() => Array.from(document.querySelectorAll('#edFields .efToggle')).find(b => /Chặn cả người/.test(b.textContent)).click());
  const pb2 = await pbRows();
  await ev(() => Array.from(document.querySelectorAll('#edFields .btn')).find(b => /Cả đồ vật này/.test(b.textContent)).click());
  check('🤸 "Người chạm vào thì nảy": a switch (off at first); on - "Độ nảy của người" (0-1,5) under it, the picture\'s object bounces players; gone when players go through it',
    pb0.length === 1 && pb1.length === 2 && pbv.pb === true && pbv.pe === 1.2 && pbv.seg === 1.2 && pb2.length === 0, JSON.stringify({ pb0, pb1, pbv, pb2 }));
  await objRow('Độ nảy', 0.5); await objRow('Vị trí ngang', 900);
  await ev(() => Array.from(document.querySelectorAll('#edFields .efToggle')).find(b => /Đối xứng/.test(b.textContent)).click());
  await resetRow('Độ nảy');
  const a1 = await obj0();
  await resetRow('🪞 Đối xứng');
  const a2 = await obj0();
  check('...↺ puts that one setting back as it was put on the pitch (the others stay)', a1.e === added.e && a1.x === 900 && a1.mir === false && a2.mir === added.mir && a2.x === 900, JSON.stringify([added, a1, a2]));
  await objRow('Bán kính', 70);
  await ev(() => Array.from(document.querySelectorAll('#edFields .btn')).find(b => /Cả đồ vật này/.test(b.textContent)).click());
  const a3 = await obj0();
  check('...↺ Cả đồ vật này về như cũ: all of it', JSON.stringify(a3) === JSON.stringify(added), JSON.stringify(a3));
  await objRow('Độ nảy', 0.9); await objRow('Vị trí ngang', 300);
  await page.tap('#edSave'); await page.waitForTimeout(150);
  await page.tap('#edBack'); await page.waitForTimeout(200);
  await page.tap('.cuCard:first-child'); await page.waitForTimeout(300);
  await ev(() => { document.querySelector('[data-sec="objs"]').click(); document.querySelector('.efObjs .chip').click(); });
  await objRow('Độ nảy', 0.2); await objRow('Vị trí ngang', 1000);
  await resetRow('Vị trí ngang');
  const b1 = await obj0();
  await ev(() => Array.from(document.querySelectorAll('#edFields .btn')).find(b => /Cả đồ vật này/.test(b.textContent)).click());
  const b2 = await obj0();
  const clean = await ev(() => !/•/.test(document.getElementById('edTitle').textContent));
  check('...an object saved before: ↺ puts it back as saved (not as first put on the pitch); nothing left to save', b1.x === 300 && b1.e === 0.2 && b2.e === 0.9 && b2.x === 300 && clean, JSON.stringify([b1, b2, clean]));
  r = await ev(() => { document.querySelector('[data-sec="field"]').click(); return Array.from(document.querySelectorAll('#edFields .ef')).filter(e => e.querySelector('.efToggle')).map(e => !!e.querySelector('.efReset')); });
  check('...the on / off settings of the other sections have their ↺ too (🏟️ Sân: khán giả, ban đêm)', r.length === 2 && r.every(Boolean), JSON.stringify(r));
  await page.tap('#edBack'); await page.waitForTimeout(200);
  await page.tap('.cuActs .chip >> text=Nhân bản'); await page.waitForTimeout(200);
  r = await ev(() => BGEditor._list().map(d => d.name));
  check('two sports of one\'s own (one copied)', r.join() === 'Khổng lồ tí hon,Khổng lồ tí hon (2)', JSON.stringify(r));

  // --- share codes ---
  await page.tap('.cuCard:first-child .cuActs .chip >> text=Mã'); await page.waitForTimeout(200);
  r = await ev(() => ({ title: document.getElementById('dlgTitle').textContent, code: document.getElementById('cuCodeText').value, def: BGEditor._list()[0] }));
  const code = r.code;
  check('🔗 Mã: the sport\'s code, the same sport when read', /Mã môn/.test(r.title) && /^BGP1\./.test(code) && JSON.stringify(Object.assign(E.readCode(code), { id: r.def.id })) === JSON.stringify(r.def), code.length + ' characters');
  await ev(() => Array.from(document.querySelectorAll('#dlgBody .btn')).find(b => /Chép mã/.test(b.textContent)).click()); await page.waitForTimeout(300);
  r = await ev(() => document.getElementById('toast').textContent);
  check('...📋 Chép mã copies it (or says how)', /chép/i.test(r), r);
  await ev(() => document.querySelector('#dlgBtns .btn').click()); await page.waitForTimeout(150);

  // on another device: nothing of one's own yet; the code typed in
  await ev(() => { localStorage.removeItem('bgp_customs'); });
  await page.reload(); await page.waitForTimeout(500);
  await ev(() => { const s = document.querySelector('[data-act="skipTutorial"]'); if (s && s.offsetParent) s.click(); BGMeta.D.edTour = 1; });
  await page.waitForTimeout(200);
  await page.tap('#customBtn'); await page.waitForTimeout(200);
  check('another device (nothing of one\'s own): 📥 Nhập mã next to ➕ Tạo môn mới', await ev(() => BGEditor._list().length === 0 && !!document.getElementById('cuImport')), '');
  const importIt = async text => {
    await page.tap('#cuImport'); await page.waitForTimeout(150);
    await page.fill('#cuImportText', text); await page.tap('#cuImportGo'); await page.waitForTimeout(200);
    const o = await ev(() => ({ open: !document.getElementById('dialog').classList.contains('hidden'), err: (document.querySelector('#dlgBody .cuErr') || {}).textContent || '', list: BGEditor._list().map(d => d.name), toast: document.getElementById('toast').textContent }));
    if (o.open) await ev(() => document.querySelector('#dlgBtns .btn').click());
    await page.waitForTimeout(100);
    return o;
  };
  r = await importIt(code.slice(0, code.length - 8));
  check('...a code cut short: says so, adds nothing', r.err && /không đúng/.test(r.err) && r.list.length === 0, JSON.stringify(r));
  r = await importIt('Mã nè: ' + code + ' chơi thử nhé');
  const got = await ev(() => BGEditor._list()[0]);
  check('...the whole code (words around it): the same sport, in the list, a new id of its own', !r.open && r.list.join() === 'Khổng lồ tí hon' && /Đã thêm/.test(r.toast) && JSON.stringify(Object.assign({}, got, { id: 'x' })) === JSON.stringify(Object.assign(E.readCode(code), { id: 'x' })),
    JSON.stringify(r));
  r = await ev(id => {
    document.querySelector('#customs [data-act="back"]').click();
    document.querySelector('[data-act="setup"][data-mode="2p"]').click();
    const box = Array.from(document.querySelectorAll('#sportChecks label')).find(l => /Khổng lồ tí hon/.test(l.textContent));
    const out = { there: !!box, marked: box && /✏️/.test(box.textContent) };
    __api.startMatch({ mode: 'bot', fmt: 'p2', maps: [id], mods: false, items: false, weather: false });
    __api.step(1 / 60, 20);
    out.map = __game.world.arena.map.id === id; out.goal = __game.world.arena.goalH; out.sc = __game.world.players[0].sc;
    __api.toMenu();
    return out;
  }, got.id);
  check('...in the sports of the match setup (✏️), played with (its own player size too)', r.there && r.marked && r.map && r.goal === 480 && Math.abs(r.sc - 0.7) < 1e-9, JSON.stringify(r));
  await ev(() => document.getElementById('customBtn').click()); await page.waitForTimeout(200);
  r = await importIt(code);
  check('...the same code again: "you have it already", not added twice', r.open && /đã có môn này/.test(r.err) && r.list.length === 1, JSON.stringify(r));
  // someone else's sport, a little different, with the same name: added too
  const otherDef = Object.assign(E.readCode(code), { ballR: 40 });
  r = await importIt(E.shareCode(otherDef));
  check('...another sport (with the same name): added too', r.list.length === 2 && !r.open, JSON.stringify(r));

  // --- the history: a custom sport's code as it was in the match (also after it is deleted) ---
  const hid = await ev(() => BGEditor.ids()[0]);
  r = await ev(id => {
    __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p1', maps: [id], mods: false, items: false, weather: false });
    for (let i = 0; i < 60 * 240 && __game.state !== 'over' && __game.state !== 'vote'; i++) __api.step(1 / 60);
    return { st: __game.state };
  }, hid);
  // (the record is written once the highlight question, asked the first time, is answered)
  for (let i = 0; i < 5; i++) { await page.waitForTimeout(300); await ev(() => { if (!document.getElementById('dialog').classList.contains('hidden')) document.querySelector('#dlgBtns .btn:last-child').click(); }); }
  r = Object.assign(r, await ev(id => { const rec = BGHL.history()[0]; return { info: rec && rec.mapInfo && rec.mapInfo[id], def: BGEditor._list()[0] }; }, hid));
  const histCode = r.info && r.info.code;
  check('a match of a custom sport: the history keeps its share code (as it was in the match)', (r.st === 'over' || r.st === 'vote') && /^BGP1\./.test(histCode || '') &&
    JSON.stringify(Object.assign(E.readCode(histCode), { id: 'x' })) === JSON.stringify(Object.assign({}, r.def, { id: 'x' })), r.st + ' ' + (histCode || '').length + ' characters');
  await ev(() => __api.toMenu()); await page.waitForTimeout(200);
  await ev(() => document.getElementById('customBtn').click()); await page.waitForTimeout(200);
  await page.tap('.cuCard:first-child .cuActs .chip >> text=Xoá'); await page.waitForTimeout(150);
  await ev(() => document.querySelector('#dlgBtns .btn.red').click()); await page.waitForTimeout(200);
  r = await ev(id => {
    const gone = !BGP.MAP_BY_ID[id];
    document.querySelector('#customs [data-act="back"]').click();
    document.querySelector('[data-act="history"]').click();
    const chip = Array.from(document.querySelectorAll('#hList .hcard')[0].querySelectorAll('.hacts .chip')).find(b => /Mã/.test(b.textContent));
    const label = chip && chip.textContent;
    if (chip) chip.click();
    const code = document.getElementById('cuCodeText') && document.getElementById('cuCodeText').value;
    const title = document.getElementById('dlgTitle').textContent;
    return { gone, label, code, title, n: BGEditor._list().length };
  }, hid);
  check('...the sport deleted: in 📜 Lịch sử the match has 🔗 Mã, which shows its code', r.gone && /🔗 Mã/.test(r.label || '') && r.code === histCode && /Mã môn/.test(r.title), JSON.stringify(Object.assign({}, r, { code: (r.code || '').length })));
  await ev(() => document.getElementById('cuCodeAdd').click()); await page.waitForTimeout(150);
  r = await ev(() => ({ n: BGEditor._list().length, names: BGEditor._list().map(d => d.name), toast: document.getElementById('toast').textContent }));
  const back = await ev(() => BGEditor._list()[BGEditor._list().length - 1]);
  check('...📥 Thêm vào môn của tôi: the sport is back (the very same sport, a new id)', r.n === 2 && /Đã thêm/.test(r.toast) &&
    JSON.stringify(Object.assign({}, back, { id: 'x' })) === JSON.stringify(Object.assign(E.readCode(histCode), { id: 'x' })), JSON.stringify(r));
  await ev(() => Array.from(document.querySelectorAll('#hList .hcard')[0].querySelectorAll('.hacts .chip')).find(b => /Mã/.test(b.textContent)).click());
  await ev(() => document.getElementById('cuCodeAdd').click()); await page.waitForTimeout(150);
  r = await ev(() => ({ n: BGEditor._list().length, toast: document.getElementById('toast').textContent }));
  check('...again: "you have it already", not added twice', r.n === 2 && /đã có môn này/.test(r.toast), JSON.stringify(r));
  await ev(() => document.querySelector('#history [data-act="back"]').click()); await page.waitForTimeout(150);

  // --- goals the objects of a custom sport made ---
  await ev(() => __api.toMenu()); await page.waitForTimeout(200);
  r = await ev(() => {
    const out = {};
    const run = (key, objs, place) => {
      BGP.registerMap({ id: 'c_objg', name: 'Đồ vật', base: 'soccer', objs });
      __api.startMatch({ mode: '2p', slots2: ['p', 'p'], fmt: 'p9', maps: ['c_objg'], mods: false, items: false, weather: false });
      for (let i = 0; i < 200 && __game.state !== 'play'; i++) __api.step(1 / 60);
      const w = __game.world, b = w.ball;
      place(w, b);
      for (let i = 0; i < 60 * 8 && __game.state === 'play'; i++) { w.players.forEach((p, k) => { p.x = 650 + k * 100; p.vx = 0; }); __api.step(1 / 60); }
      out[key] = { state: __game.state, scorer: __game.scorer, word: __game.word, sub: __game.sub, log: (__game.goalsLog || []).slice(-1).map(g => g.sub)[0] };
      __api.toMenu();
    };
    const kicked = (w, b, x) => { b.lastTeam = 0; b.lastBy[0] = 0; b.lastPid = 0; b.touchT[0] = w.time; b.lastKind = 'kick'; b.lastX = x; };
    // a moving wall pushes in a ball nobody touched (the last touch's place was then the edge of the pitch: "far")
    run('nobody', [{ k: 'bar', x: 1180, y: 700, len: 140, r: 14, ang: 90, mv: 'leftright', amp: 150, spd: 1, mir: false }],
      (w, b) => { b.x = b.prevX = 1340; b.y = b.prevY = 756; b.vx = b.vy = 0; });
    // kicked from far away, then a slope sends it in
    run('slope', [{ k: 'bar', x: 1300, y: 560, len: 200, r: 10, ang: -35, mir: false }],
      (w, b) => { b.x = b.prevX = 1260; b.y = b.prevY = 300; b.vx = 40; b.vy = 0; kicked(w, b, 300); });
    // the same far shot, nothing in its way: still a long shot
    run('far', [], (w, b) => { b.x = b.prevX = 1350; b.y = b.prevY = 600; b.vx = 900; b.vy = -100; kicked(w, b, 300); });
    BGP.unregisterMap('c_objg');
    return out;
  });
  check('a goal an object made has its own words ("ĐỒ VẬT GHI!", not "SÚT XA SIÊU PHẨM" / "CHỚP NHOÁNG"): pushed in by a moving wall nobody touched - "Không ai chạm bóng – đồ vật tự đưa vào!"',
    r.nobody.state === 'scored' && r.nobody.scorer === 0 && r.nobody.word === 'ĐỒ VẬT GHI!' && /đồ vật tự đưa vào/.test(r.nobody.sub) && !/SÚT XA|CHỚP/.test(r.nobody.sub) && r.nobody.log === r.nobody.sub, JSON.stringify(r.nobody));
  check('...kicked from far then sent in off an object: "ĐỒ VẬT GHI!" - "Bóng dội đồ vật vào lưới!"', r.slope.state === 'scored' && r.slope.word === 'ĐỒ VẬT GHI!' && /dội đồ vật vào lưới/.test(r.slope.sub), JSON.stringify(r.slope));
  check('...a far shot nothing touched on the way: still "VÀOOO!" - "SÚT XA SIÊU PHẨM!"', r.far.state === 'scored' && r.far.word === 'VÀOOO!' && /SÚT XA/.test(r.far.sub), JSON.stringify(r.far));

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
