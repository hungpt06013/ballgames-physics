// v4.4: basketball played with the hands - the button swings both arms up from the hips over the head (held up: a
// block), a basket thrown from beyond the centre line is worth 2, a ball out behind a backboard is thrown in by the
// other side after a second, a dunk, the net stretched by the ball; custom sports pick the leg or the arms.
const { chromium } = require('playwright');
const path = require('path');
const E = require('../www/engine.js');
const N = require('../www/net.js');
(async () => {
  let fails = 0, n = 0;
  const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
  const W = E.W, S = E.DEFAULT_SETTINGS;

  console.log('--- the arms ---');
  {
    const A = E.buildArena('basket', S, {});
    check('basketball: the arms, the far line at the centre (800 from each basket)', A.P.arm === true && A.farX === 800 && A.farX === W / 2, 'arm ' + A.P.arm + ' farX ' + A.farX);
    const others = E.MAPS.filter(m => m.id !== 'basket').map(m => E.buildArena(m.id, S, {}));
    check('every other sport: the leg, no far line', others.every(B => !B.P.arm && !B.farX), others.filter(B => B.P.arm || B.farX).map(B => B.map.id).join(',') || '8 sports');
    const w = E.createWorld('basket', S, 3, {}), s = E.createWorld('soccer', S, 3, {});
    const p = w.players[0], q = s.players[0];
    check('...the players: arm limbs (sizes of the arm), resting in front of the chest', w.players.every(x => x.arm) && !s.players.some(x => x.arm) &&
      Math.abs(p.rad[E.NB] - E.ARM[0][1] * p.sc) < 1e-9 && Math.abs(p.rad[E.NB + 1] - E.ARM[1][1] * p.sc) < 1e-9 && Math.abs(p.leg - E.ARM_REST) < 1e-9 &&
      Math.abs(q.leg - E.LEG_REST) < 1e-9, 'rest ' + p.leg.toFixed(2) + ' (soccer ' + q.leg.toFixed(2) + ')');
    // a press: the arms go up over the head; let go: back to the rest
    const away = () => w.balls.forEach(b => { b.x = b.prevX = 800; b.y = b.prevY = -3000; b.vx = b.vy = 0; });
    for (let i = 0; i < 120; i++) { away(); E.stepPlayers(w, [false, false, false, false]); }
    let hi = -9;
    for (let i = 0; i < 40; i++) { away(); E.stepPlayers(w, [true, false, false, false]); hi = Math.max(hi, p.leg); }
    for (let i = 0; i < 160; i++) { away(); E.stepPlayers(w, [false, false, false, false]); }
    check('...pressed: the arms swing up over the head; let go: back to the rest', hi > E.ARM_UP - 0.2 && Math.abs(p.leg - E.ARM_REST) < 0.2, 'up to ' + hi.toFixed(2) + ' (ARM_UP ' + E.ARM_UP + '), then ' + p.leg.toFixed(2));
    const c = E.copyWorld(E.emptyWorld(), w);
    check('...a copy of the world (the bots\' look-ahead) keeps the arms and their sizes', c.players.every((x, i) => x.arm && x.rad[E.NB + 1] === w.players[i].rad[E.NB + 1]));
  }

  // random presses: the touches, the throws, the baskets
  const play = (id, secs, seed) => {
    const w = E.createWorld(id, S, seed, {});
    let r = seed; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pr = [false, false, false, false], out = { kinds: {}, fast: 0, maxV: 0, baskets: 0, two: 0, twoOk: 0, oneOk: 0, inb: 0, inbOk: 0, nan: 0 };
    for (let i = 0; i < 120 * secs; i++) {
      if (i % 12 === 0) for (let k = 0; k < 4; k++) pr[k] = rnd() < 0.35;
      const s = E.stepPlayers(w, pr);
      for (const e of w.events) {
        out.kinds[e.t] = (out.kinds[e.t] || 0) + 1;
        // a throw: the hands alone touched the ball this step (a body / head knocked into it after the hands can
        // still make it faster, as before), no power-up
        if (e.t === 'hand' && !e.boost && w.events.every(x => x.t === 'hand' || !/^(body|head|kick)$/.test(x.t))) {
          const b = w.balls[0], v = Math.hypot(b.vx, b.vy); out.maxV = Math.max(out.maxV, v); if (v > 1450 * 1.03 + 40) out.fast++;
        }
        if (e.t === 'inbound') {
          out.inb++;
          const b = w.balls[0], A = w.arena;
          if (Math.abs(b.y - (E.GROUND - 430)) < 1 && b.x > A.boardX && b.x < W - A.boardX && b.vx === 0 && b.vy === 0) out.inbOk++;
        }
      }
      w.events.length = 0;
      if (s >= 0) {
        const b = w.balls[w.scoreBall], far = b.lastTeam === s && (s === 1 ? b.lastX : W - b.lastX) >= 800;
        out.baskets++;
        if (w.scorePts === 2) { out.two++; if (far) out.twoOk++; } else if (w.scorePts === 1 && !far) out.oneOk++;
        E.resetRound(w, 1 - s);
      }
      for (const b of w.balls) if (!isFinite(b.x) || !isFinite(b.y)) out.nan++;
    }
    return out;
  };
  console.log('--- touches, throws, baskets (random presses, 2 x 10 minutes) ---');
  {
    const a = play('basket', 600, 11), b = play('basket', 600, 29), so = play('soccer', 300, 11);
    const kinds = Object.assign({}, a.kinds); for (const k in b.kinds) kinds[k] = (kinds[k] || 0) + b.kinds[k];
    check('basketball: the hands touch the ball, never a kick', (kinds.hand || 0) > 100 && !kinds.kick, JSON.stringify(kinds));
    check('...a throw is never faster than 1450 px/s (the far backboard no longer sends it back into one\'s own basket)', a.fast + b.fast === 0, 'fastest after a hand ' + Math.max(a.maxV, b.maxV).toFixed(0));
    check('soccer: still the leg (no hands)', !so.kinds.hand && (so.kinds.kick || 0) > 50, JSON.stringify(so.kinds));
    const bk = a.baskets + b.baskets, two = a.two + b.two;
    check('baskets: 2 points exactly when the scoring side threw it from its own half, 1 otherwise', a.twoOk + b.twoOk === two && a.oneOk + b.oneOk === bk - two && two > 0 && two < bk,
      bk + ' baskets, ' + two + ' worth 2');
    check('inbounds happen, each one dropped still at 430 up, inside the court', a.inb + b.inb > 5 && a.inbOk + b.inbOk === a.inb + b.inb, (a.inb + b.inb) + ' inbounds');
    check('no ball lost (NaN)', a.nan + b.nan === 0);
  }

  console.log('--- the far line (2 points) ---');
  {
    const A = E.buildArena('basket', S, {});
    const fs = (team, x, last) => E.farShot(A, { lastTeam: last === undefined ? team : last, lastX: x }, team);
    // the right side (1) scores in the left basket: its own half is x >= 800; the left side (0) mirrored
    check('right side: from x 900 / 800 → 2, from 790 / 300 → 1', fs(1, 900) && fs(1, 800) && !fs(1, 790) && !fs(1, 300));
    check('left side: from x 700 / 800 → 2, from 810 / 1300 → 1', fs(0, 700) && fs(0, 800) && !fs(0, 810) && !fs(0, 1300));
    check('...only when the scoring side touched it last (an own basket is never 2)', !fs(1, 1200, 0) && !fs(0, 300, 1));
    const M = E.buildArena('soccer', S, {});
    check('...no far line in other sports', !E.farShot(M, { lastTeam: 1, lastX: 1500 }, 1));
  }

  console.log('--- inbound ---');
  {
    const run = (side, last) => {
      const w = E.createWorld('basket', S, 5, {}), A = w.arena, b = w.balls[0];
      w.events = [];
      const x = side < 0 ? A.boardX - 45 : W - A.boardX + 45;
      E.resetRound(w, 0);
      b.x = b.prevX = x; b.y = b.prevY = E.GROUND - A.P.ballR - 1; b.vx = b.vy = 0; b.lastTeam = last;
      let t = 0, ev = null;
      for (let i = 0; i < 300 && !ev; i++) { E.stepPlayers(w, [false, false, false, false]); t += E.DT; ev = w.events.find(e => e.t === 'inbound'); w.events.length = 0; }
      if (!ev) return { ok: false };
      const team = w.players.filter(p => p.team === ev.team), best = team.reduce((m, p) => (Math.abs(p.x - (side < 0 ? 0 : W)) < Math.abs(m.x - (side < 0 ? 0 : W)) ? p : m));
      return { ok: true, t, team: ev.team, nearest: ev.id === best.id, y: b.y, x: b.x, px: best.x + best.f * 45, A };
    };
    const r1 = run(-1, 1), r2 = run(1, 0), r3 = run(-1, -1), r4 = run(1, -1), r5 = run(-1, 0);
    check('behind the left board, blue touched it last: red throws it in after 1 s', r1.ok && r1.team === 0 && r1.t > E.INBOUND_T && r1.t < E.INBOUND_T + 0.05, r1.ok ? 'after ' + r1.t.toFixed(2) + ' s' : 'no inbound');
    check('...dropped 430 up, in front of red\'s player nearest that end', r1.ok && r1.nearest && Math.abs(r1.y - (E.GROUND - 430)) < 1 && Math.abs(r1.x - Math.max(r1.A.boardX + 60 + r1.A.P.ballR, r1.px)) < 1);
    check('behind the right board, red last: blue gets it', r2.ok && r2.team === 1 && r2.nearest);
    check('nobody touched it: the side defending that end (left: red, right: blue)', r3.ok && r3.team === 0 && r4.ok && r4.team === 1);
    check('red touched it last behind its own board: blue gets it', r5.ok && r5.team === 1);
  }

  console.log('--- the dunk ---');
  {
    const w = E.createWorld('basket', S, 2, {}), A = w.arena;
    w.time = 10;
    const ball = (o) => Object.assign({ lastTeam: 1, lastKind: 'hand', lastX: 230, lastY: A.rimY - 20, touchT: [0, 9.7] }, o);
    check('the hand put it in from over the rim a moment ago: a dunk', E.isDunk(w, ball({}), 1));
    check('...the left side at the right basket too', E.isDunk(w, ball({ lastTeam: 0, lastX: W - 230, touchT: [9.7, 0] }), 0));
    check('...not with the head, nor long ago (> 0.8 s), nor from under the rim, nor from far out', !E.isDunk(w, ball({ lastKind: 'head' }), 1) &&
      !E.isDunk(w, ball({ touchT: [0, 9.1] }), 1) && !E.isDunk(w, ball({ lastY: A.rimY + 60 }), 1) && !E.isDunk(w, ball({ lastX: 600 }), 1));
    const s = E.createWorld('soccer', S, 2, {}); s.time = 10;
    check('...never in other sports', !E.isDunk(s, ball({}), 1));
  }

  console.log('--- custom sports: leg or arms ---');
  {
    const bk = E.normMap({ id: 'c_t1', base: 'basket' }).def, sc = E.normMap({ id: 'c_t2', base: 'soccer' }).def;
    check('a new sport from basketball swings the arms, from soccer the leg', bk.limb === 'arm' && sc.limb === 'leg');
    const armSoc = E.normMap({ id: 'c_t3', base: 'soccer', limb: 'arm' }).def, back = E.readCode(E.shareCode(armSoc));
    check('...soccer with the arms: kept through a share code', back && back.limb === 'arm', back && back.limb);
    const legBk = E.readCode(E.shareCode(E.normMap({ id: 'c_t4', base: 'basket', limb: 'leg' }).def));
    check('...basketball with the leg: kept too', legBk && legBk.limb === 'leg');
    check('...a sport saved before v4.4 (no limb) keeps the leg it was played with', E.normMap({ id: 'c_t5', base: 'basket', v: 1 }).def.limb === 'leg');
    E.registerMap(Object.assign({}, armSoc, { id: 'c_t3' }));
    const w = E.createWorld('c_t3', S, 1, {});
    check('...and the match plays it: soccer pitch, arms', w.arena.type === 'goal' && w.players.every(p => p.arm));
    E.unregisterMap('c_t3');
  }

  console.log('--- online ---');
  {
    const w = E.createWorld('basket', S, 4, {});
    for (let i = 0; i < 600; i++) E.stepPlayers(w, [i % 50 < 9, i % 70 < 12, i % 40 < 8, i % 90 < 10]);
    w.scorePts = 2; w.balls[0].lastKind = 'hand'; w.balls[0].lastY = 123.25;
    const d = E.createWorld('basket', S, 4, {}); N.decode(d, N.encode(w));
    check('the state sent online keeps the 2 points, the hand and where it was touched', N.VERSION === 7 && d.scorePts === 2 && d.balls[0].lastKind === 'hand' && d.balls[0].lastY === 123.25 &&
      d.players.every((p, i) => p.leg === w.players[i].leg && p.arm));
  }

  console.log('--- in the game ---');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PE ' + String(e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(400);
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs') || '{}'); p.hlAsked = true; p.askDress = false; localStorage.setItem('bgp_prefs', JSON.stringify(p)); });
  await page.reload(); await page.waitForTimeout(400);
  await page.evaluate(() => { const b = document.querySelector('[data-act="skipTutorial"]'); if (b && b.offsetParent) b.click(); });
  // a ball dropped through the left ring (the right side's basket), last touched as given
  const basket = (o) => page.evaluate((o) => {
    document.querySelectorAll('.overlay').forEach(x => x.classList.add('hidden'));
    __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['normal', 'normal'], level: 'normal', fmt: 'p21', maps: ['basket'], mods: false, items: false, weather: false });
    __game.frozen = true;
    let k = 0; while (__game.state !== 'play' && k++ < 400) __api.step(1 / 60);
    const w = __game.world, A = w.arena, b = w.balls[0];
    for (const p of w.players) { p.x = p.team === 0 ? 900 : 1300; }
    b.x = b.prevX = (A.boardX + A.rimFront) / 2; b.y = b.prevY = A.rimY - A.P.ballR - 25; b.vx = 0; b.vy = 150; b.over = -1;
    b.lastTeam = o.team; b.lastBy = [o.team === 0 ? 0 : -1, o.team === 1 ? 2 : -1]; b.lastPid = o.team === 0 ? 0 : 2;
    w.time = Math.max(w.time, 3); b.objT = -1; // (touched a while ago: not "nobody touched it")
    b.lastKind = o.kind; b.lastX = o.x; b.lastY = o.y === undefined ? 300 : o.y; b.touchT = [w.time - o.ago, w.time - o.ago];
    const before = __game.score.slice();
    for (k = 0; k < 120 && __game.state === 'play'; k++) __api.step(1 / 120);
    __api.render(1 / 60);
    return { st: __game.state, word: __game.word, sub: __game.sub, before, score: __game.score.slice(), shake: __game.shake, pts: __game.pts };
  }, o);
  {
    const r = await basket({ team: 1, kind: 'hand', x: 1000, ago: 1.5 });
    check('thrown from beyond the centre line: "VÀO RỔ! +2", 2 points on the board', r.st === 'scored' && r.word === 'VÀO RỔ! +2' && r.score[1] - r.before[1] === 2 && r.pts === 2 && /2 điểm/.test(r.sub), JSON.stringify(r));
    const r2 = await basket({ team: 1, kind: 'hand', x: 600, ago: 1.5 });
    check('...from inside the half: "VÀO RỔ!", 1 point', r2.st === 'scored' && r2.word === 'VÀO RỔ!' && r2.score[1] - r2.before[1] === 1, r2.word + ' ' + r2.score);
    const r3 = await basket({ team: 1, kind: 'hand', x: 240, y: 0, ago: 0.15 });
    check('...put in by the hand from over the rim: "ÚP RỔ!", the screen shakes harder', r3.st === 'scored' && r3.word === 'ÚP RỔ!' && r3.score[1] - r3.before[1] === 1 && r3.shake > 1.5, r3.word + ' shake ' + r3.shake);
    const r4 = await basket({ team: 0, kind: 'hand', x: 1000, ago: 1 });
    check('...the defending side dropped it in: "VÀO RỔ NHÀ!" (not "PHẢN LƯỚI"), 1 point for the other side', r4.st === 'scored' && r4.word === 'VÀO RỔ NHÀ!' && r4.score[1] - r4.before[1] === 1, r4.word);
  }
  {
    // a ball lying behind the board: no "dropped at the centre in 3 s" countdown, thrown in after a second
    const r = await page.evaluate(() => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['normal', 'normal'], level: 'normal', fmt: 'p21', maps: ['basket'], mods: false, items: false, weather: false });
      __game.frozen = true;
      let k = 0; while (__game.state !== 'play' && k++ < 400) __api.step(1 / 60);
      const w = __game.world, A = w.arena, b = w.balls[0];
      const put = () => { b.x = b.prevX = A.boardX - 45; b.y = b.prevY = 780 - A.P.ballR - 1; b.vx = b.vy = 0; };
      put(); b.lastTeam = 1;
      let warn = 0, t = 0;
      for (k = 0; k < 54; k++) { __api.step(1 / 60); t += 1 / 60; if (__game.redropSec) warn++; }
      const outT = b.outT;
      for (k = 0; k < 20; k++) __api.step(1 / 60);
      return { warn, outT, y: b.y, note: __game.noteT > 0 ? __game.note : '' };
    });
    check('basketball, ball behind the board: no countdown to the centre, a note "phát bóng" and the ball back in after a second', r.warn === 0 && r.outT > 0.8 && /phát bóng/.test(r.note) && r.y < 780 - 300, JSON.stringify(r));
    const s = await page.evaluate(() => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['normal', 'normal'], level: 'normal', fmt: 'p21', maps: ['soccer'], mods: false, items: false, weather: false });
      __game.frozen = true;
      let k = 0; while (__game.state !== 'play' && k++ < 400) __api.step(1 / 60);
      const w = __game.world, A = w.arena, b = w.balls[0];
      let warn = 0;
      for (k = 0; k < 60; k++) { b.x = b.prevX = 40; b.y = b.prevY = A.goalTop - A.P.ballR - 2; b.vx = b.vy = 0; __api.step(1 / 60); if (__game.redropSec) warn++; }
      return { warn };
    });
    check('...soccer, ball on top of the goal: the countdown is still there', s.warn > 0, JSON.stringify(s));
  }
  {
    // the editor: a new sport from basketball, its people section
    const r = await page.evaluate(async () => {
      __api.toMenu();
      BGEditor.open();
      await new Promise(f => setTimeout(f, 200));
      document.getElementById('cuNew').click();
      await new Promise(f => setTimeout(f, 300));
      [...document.querySelectorAll('.cuBases .btn')].find(x => x.textContent.indexOf('🏀') >= 0).click();
      await new Promise(f => setTimeout(f, 500));
      if (BGEditor.tourOn()) BGEditor.tourClose();
      document.querySelector('#edTabs [data-sec="people"]').click();
      await new Promise(f => setTimeout(f, 200));
      const row = () => [...document.querySelectorAll('#edFields > *')].find(x => x.textContent.indexOf('Bấm nút thì vung') >= 0);
      const on = () => { const b = row().querySelector('.efSeg button.on'); return b ? b.textContent : ''; };
      const first = row() ? on() : null, opts = row() ? [...row().querySelectorAll('.efSeg button')].map(b => b.textContent) : [];
      [...row().querySelectorAll('.efSeg button')].find(b => b.textContent.indexOf('Chân') >= 0).click();
      await new Promise(f => setTimeout(f, 100));
      const second = on(), limb = BGEditor._state().def.limb;
      return { first, opts, second, limb };
    });
    check('editor (🏃 Người): "Bấm nút thì vung" 🦵 Chân / ✋ Tay, a sport from basketball starts on ✋ Tay', r.opts.length === 2 && /Tay/.test(r.first), JSON.stringify(r));
    check('...🦵 Chân picked: the sport swings the leg', /Chân/.test(r.second) && r.limb === 'leg', r.limb);
  }
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
