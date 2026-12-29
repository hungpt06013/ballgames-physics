// v4.6: basketball - a ball out behind a backboard is dropped at the centre after 3 s again (no inbounds), a ball on
// the floor is easy to scoop up; nobody jumps in mid-air; soccer - a player who stands still too long sinks onto bent
// knees (a press stands him straight up and jumps exactly as before), the hard bot shoots over such players; rain
// (slippery pitch, the ball rolls on); ratings by the length of the match; the round counter starts again at every
// match; highlights after the match without the bottom caption, with "↺ Xem lại" on the middle clips; background
// music for each sport (the game's, one's own file, or none), for one sport or all.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const E = require('../www/engine.js');
const N = require('../www/net.js');
(async () => {
  let fails = 0, n = 0;
  const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + info : '')); };
  const W = E.W, S = E.DEFAULT_SETTINGS, G0 = E.GROUND;
  const none = [false, false, false, false];
  const away = w => { for (const b of w.balls) { b.x = b.prevX = W / 2; b.y = b.prevY = -3000; b.vx = b.vy = 0; } };

  console.log('--- basketball: a ball on the floor ---');
  {
    // the ball lying still in front of a standing player, at different distances: one press lifts it (v4.5: only
    // when it lay right at his feet, 20 px)
    let lifted = 0, tries = 0;
    const res = [];
    for (const pid of [0, 2]) for (const dx of [20]) {
      const w = E.createWorld('basket', S, 3, {}); w.events = [];
      E.resetRound(w, -1);
      const p = w.players[pid], b = w.balls[0], R = w.arena.P.ballR;
      for (let i = 0; i < 90; i++) { away(w); E.stepPlayers(w, none); }
      b.x = b.prevX = p.x + p.f * dx; b.y = b.prevY = G0 - R; b.vx = b.vy = 0; b.spin = 0;
      let top = G0;
      for (let i = 0; i < 120; i++) { const pr = none.slice(); pr[pid] = i < 12; E.stepPlayers(w, pr); top = Math.min(top, b.y); }
      tries++; if (G0 - top > 150) lifted++;
      res.push(dx + ':' + Math.round(G0 - top));
    }
    check('one press scoops a ball in real contact (20 px in front) up off the floor (> 150 px), both sides (no phantom 45-70 px reach)', lifted === tries, res.join(' '));
  }

  console.log('--- no jumps in mid-air ---');
  {
    const w = E.createWorld('soccer', S, 3, {}); w.events = [];
    E.resetRound(w, -1);
    const p = w.players[1];
    for (let i = 0; i < 60; i++) { away(w); E.stepPlayers(w, none); }
    // thrown up high: pressing all the way up and down jumps only once he is back on the ground
    p.vy = -900; p.cT = p.gT = 1;
    let jumpY = null, landed = false;
    for (let i = 0; i < 240 && jumpY === null; i++) {
      away(w); w.events.length = 0;
      const pr = none.slice(); pr[1] = (i % 20) < 3; // (a press every 1/6 s)
      E.stepPlayers(w, pr);
      if (p.cT < 0.07) landed = true;
      if (w.events.some(e => e.t === 'jump' && e.id === 1)) jumpY = p.y;
    }
    check('a player in the air pressing again and again: no jump before he is back on the ground', landed && jumpY !== null && jumpY > 600, 'jumped at y ' + (jumpY && jumpY.toFixed(0)));
  }

  console.log('--- soccer: tired from standing still ---');
  {
    check('the constants: after 12 s without a press, down over 3 s, 44 px', E.IDLE_T === 12 && E.IDLE_SINK === 3 && E.CROUCH_D === 44);
    const mk = map => { const w = E.createWorld(map, S, 3, {}); w.events = []; E.resetRound(w, -1); return w; };
    // standing still: sinks after 12 s, all the way down at 15 s; head about 1/4 lower; the feet stay on the ground
    const w = mk('soccer'), p = w.players[0];
    const head = () => G0 - (p.sy[E.NB - 1] - p.rad[E.NB - 1]);
    let h0 = 0, c11 = -1, c135 = -1, c16 = -1, h16 = 0, feet = 0;
    for (let i = 1; i <= 120 * 16; i++) {
      away(w); E.stepPlayers(w, none);
      const t = i / 120;
      if (i === 120 * 2) h0 = head();
      if (i === 120 * 11) c11 = p.crouch;
      if (i === 120 * 13.5) c135 = p.crouch;
      if (i === 120 * 16) { c16 = p.crouch; h16 = head(); }
      if (t > 12) feet = Math.max(feet, Math.abs(p.sy[0] + p.rad[0] - G0));
    }
    check('no change in the first 12 s, half way down at 13.5 s, all the way at 15 s', c11 === 0 && Math.abs(c135 - 0.5) < 0.01 && c16 === 1, c11 + ' / ' + c135.toFixed(2) + ' / ' + c16);
    check('...the head about a quarter lower', h16 < h0 * 0.8 && h16 > h0 * 0.7, Math.round(h0) + ' -> ' + Math.round(h16) + ' px');
    check('...the planted foot stays on the ground', feet < 2, 'off by ' + feet.toFixed(2));
    // the lean and sway are the same as a fresh player's (the body only - the shapes - is lower)
    const A = mk('soccer'), B = mk('soccer');
    let swayDiff = 0;
    for (let i = 0; i < 120 * 18; i++) {
      B.players.forEach(q => { q.idleT = 0; });
      away(A); away(B); E.stepPlayers(A, none); E.stepPlayers(B, none);
      A.players.forEach((q, k) => { const r = B.players[k]; swayDiff = Math.max(swayDiff, Math.abs(q.x - r.x), Math.abs(q.y - r.y), Math.abs(q.a - r.a)); });
    }
    check('...leaning and swaying exactly as a fresh player', swayDiff === 0, swayDiff.toExponential(1));
    // one press: stands straight up and jumps exactly as a fresh player would (with the ball in play too)
    let worst = 0, cases = 0;
    for (let at = 12.5; at < 18.4; at += 0.37) {
      const T = mk('soccer'), F = mk('soccer');
      for (let i = 0; i < 120 * 20; i++) {
        F.players.forEach(q => { q.idleT = 0; });
        const t = i / 120, pr = t >= at && t < at + 0.1;
        E.stepPlayers(T, [pr, pr, pr, pr]); E.stepPlayers(F, [pr, pr, pr, pr]);
        if (t >= at) T.players.forEach((q, k) => { const r = F.players[k]; worst = Math.max(worst, Math.hypot(q.x - r.x, q.y - r.y)); });
        if (t >= at) worst = Math.max(worst, Math.hypot(T.balls[0].x - F.balls[0].x, T.balls[0].y - F.balls[0].y));
      }
      cases++;
    }
    check('a press stands him up: the jump (and the ball) exactly as a fresh player\'s, ' + cases + ' press times', worst === 0, 'off by ' + worst.toExponential(1));
    // the same high shot at the goal, saved with one press: tired or fresh, the same save
    const shotRun = (fresh, who, shot, tp) => {
      const w = mk('soccer');
      for (let i = 0; i < 120 * 16; i++) { w.players.forEach(q => { if (fresh || q.id !== who) q.idleT = 0; }); E.stepPlayers(w, none); }
      const b = w.balls[0]; b.x = b.prevX = shot[0]; b.y = b.prevY = shot[1]; b.vx = shot[2]; b.vy = shot[3]; b.spin = 0;
      let res = 'none', touch = -1;
      for (let i = 0; i < 360; i++) {
        const t = i / 120, pr = none.slice(); pr[who] = t >= tp && t < tp + 0.1;
        w.players.forEach(q => { if (fresh || q.id !== who) q.idleT = 0; });
        w.events.length = 0;
        const s = E.stepPlayers(w, pr);
        if (touch < 0 && w.events.some(e => e.id === who && (e.t === 'head' || e.t === 'body' || e.t === 'kick'))) touch = t;
        if (s >= 0) { res = s === 0 ? 'goal' : 'own'; break; }
        if (b.vx < 0) { res = 'saved'; break; }
      }
      return { res, x: b.x, y: b.y, touch };
    };
    let need = 0, same = 0;
    const bad = [];
    for (const vy of [-700, -620, -540, -460]) for (const vx of [750, 900, 1050]) for (const who of [2, 3]) for (let k = 0; k < 16; k++) {
      const tp = k * 0.05, shot = [720, 560, vx, vy];
      const f = shotRun(true, who, shot, tp);
      if (f.res !== 'saved' || shotRun(true, who, shot, 99).res === 'saved') continue; // (only saves that need the jump)
      const nop = shotRun(false, who, shot, 99);
      if (nop.touch >= 0 && nop.touch <= tp + 0.02) continue; // (the ball reached him before he pressed: he was down)
      need++;
      const t = shotRun(false, who, shot, tp);
      if (t.res === f.res && Math.hypot(t.x - f.x, t.y - f.y) < 1e-6) same++; else bad.push(vx + '/' + vy + '/' + who + '@' + tp.toFixed(2));
    }
    check('the same high shot, one press in time: saved exactly the same way down on bent knees as fresh', need > 30 && same === need, same + ' of ' + need + (bad.length ? ' bad ' + bad.slice(0, 4).join(' ') : ''));
    // only in the ordinary soccer
    let other = 0;
    for (const m of ['basket', 'football', 'volley', 'moon', 'ice', 'giant', 'bomb']) {
      const w = mk(m);
      for (let i = 0; i < 120 * 16; i++) { away(w); E.stepPlayers(w, none); }
      other = Math.max(other, ...w.players.map(q => q.crouch));
    }
    check('...only in soccer (not in the other sports, the Moon, the ice or the giant ball)', other === 0 && E.MAP_BY_ID.soccer.tire === true);
    // copied for the bots, sent online
    for (let i = 0; i < 120 * 14; i++) E.stepPlayers(w, none);
    const sent = E.createWorld('soccer', S, 3, {}); N.decode(sent, N.encode(w));
    check('online: the state sent keeps how long each has stood still and how far down he is', sent.players.every((q, k) => q.idleT === w.players[k].idleT && q.crouch === w.players[k].crouch) && N.VERSION >= 9, 'version ' + N.VERSION);
  }

  console.log('--- the hard bot against players standing still ---');
  {
    const times = [];
    for (let seed = 1; seed <= 8; seed++) {
      const w = E.createWorld('soccer', S, seed, {}); w.events = null;
      E.resetRound(w, -1);
      const bot = new E.Bot(0, 'hard', seed * 7);
      let t = 0, got = 99;
      for (let i = 0; i < 120 * 60; i++) { const s = E.step(w, bot.update(w), false); t += E.DT; if (s >= 0) { got = t; break; } }
      times.push(got);
    }
    const late = times.filter(t => t > 5).sort((a, b) => a - b), med = late[Math.floor(late.length / 2)];
    check('scores within about 35 s (half the time under ~27 s) - it used to take up to 80 s', late.every(t => t < 35) && med < 27, times.map(t => t.toFixed(1)).join(' '));
  }

  console.log('--- rain ---');
  {
    const roll = (map, rain) => {
      const w = E.createWorld(map, S, 3, {}); E.resetRound(w, -1); w.events = [];
      if (rain) E.startRain(w, 30);
      for (let i = 0; i < 150; i++) E.stepPlayers(w, none);
      w.players.forEach(p => { p.active = false; });
      const b = w.balls[0], R = w.arena.P.ballR;
      b.x = b.prevX = 300; b.y = b.prevY = G0 - R; b.vx = 500; b.vy = 0; b.spin = 500 / R;
      for (let i = 0; i < 120 * 3; i++) E.stepPlayers(w, none);
      return b.x - 300;
    };
    const d = roll('soccer', false), r = roll('soccer', true);
    check('a ball rolling on the ground goes much farther in the rain', r > d * 1.4, Math.round(d) + ' -> ' + Math.round(r) + ' px in 3 s');
    // the pitch is slippery: bots playing, how long players slide along after landing (in the dry: never)
    const slideT = rain => {
      let t = 0;
      for (let seed = 1; seed <= 2; seed++) {
        const w = E.createWorld('soccer', S, seed, {}); E.resetRound(w, -1); w.events = null;
        const b0 = new E.Bot(0, 'hard', seed * 3), b1 = new E.Bot(1, 'hard', seed * 5);
        for (let i = 0; i < 120 * 20; i++) {
          if (rain && w.hz.rainT < 5) E.startRain(w, 60);
          if (E.step(w, b0.update(w), b1.update(w)) >= 0) E.resetRound(w, 0);
          w.players.forEach(p => { if (Math.abs(p.slide) > 30) t += E.DT; });
        }
      }
      return t;
    };
    const sd = slideT(false), sr = slideT(true);
    check('the pitch is slippery: players slide along after landing (bots, 40 s with 4 players: never in the dry)', sd === 0 && sr > 20, 'dry ' + sd.toFixed(1) + ' s, rain ' + sr.toFixed(1) + ' s');
    const w = E.createWorld('soccer', S, 3, {}); E.resetRound(w, -1);
    E.startRain(w, 12);
    const lv = [];
    for (let i = 1; i <= 120 * 13; i++) { E.stepPlayers(w, none); if (i % 60 === 0) lv.push(E.rainLevel(w.hz)); }
    // (every half second)
    check('it sets in over 1 s, stops over 1.5 s at the end of its 12 s', lv[0] > 0.45 && lv[0] < 0.55 && lv[1] > 0.999 && lv[2] === 1 && lv[20] === 1 && Math.abs(lv[21] - 2 / 3) < 0.01 && Math.abs(lv[22] - 1 / 3) < 0.01 && lv[23] < 1e-9 && lv[24] === 0, lv.map(x => x.toFixed(2)).join(' '));
    E.startRain(w, 12);
    for (let i = 0; i < 300; i++) E.stepPlayers(w, none);
    const sent = E.createWorld('soccer', S, 3, {}); N.decode(sent, N.encode(w));
    const cp = E.copyWorld(E.emptyWorld(), w);
    check('online: the rain is sent with the state (and copied for the bots)', cp.hz.rainT === w.hz.rainT && cp.hz.rainDur === 12 && sent.hz.rainT === w.hz.rainT && sent.hz.rainDur === 12);
    E.resetRound(w, 0);
    check('...and stops at the start of a round', E.rainLevel(w.hz) === 0);
  }

  console.log('--- in the game ---');
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(400);
  // (prefs as a player of v4.5 left them: no rain in the weather list)
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs') || '{}'); p.hlAsked = true; p.askDress = false; p.hlMode = 'all'; p.replay = false; p.wxList = ['normal', 'fog', 'quake', 'lightning', 'tornado']; delete p.rainV; localStorage.setItem('bgp_prefs', JSON.stringify(p)); });
  await page.reload(); await page.waitForTimeout(400);
  await page.evaluate(() => { const b = document.querySelector('#firstRun:not(.hidden) [data-act="skipTutorial"]'); if (b) b.click(); });

  {
    const r = await page.evaluate(() => {
      const out = {};
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 40; i++) __api.step(1 / 60);
      out.r1 = __game.round; __game.earned = 50;
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
      out.earned = __game.earned; out.golden = __game.golden;
      for (let i = 0; i < 60; i++) __api.step(1 / 60);
      out.r2 = __game.round;
      __api.toMenu();
      return out;
    });
    check('the round counter starts at 1 again in a new match (and the coins earned / golden goal of the last one go)', r.r1 > 1 && r.r2 === 1 && r.earned === 0 && r.golden === false, JSON.stringify(r));
  }
  {
    await page.evaluate(() => document.querySelector('[data-act="setup"][data-mode="2p"]').click()); await page.waitForTimeout(200);
    await page.evaluate(() => { if (!document.getElementById('tgWeather').classList.contains('on')) document.getElementById('tgWeather').click(); }); await page.waitForTimeout(100);
    const r = await page.evaluate(() => ({ list: JSON.parse(localStorage.getItem('bgp_prefs')).wxList, chip: [...document.querySelectorAll('#wxChecks label.on')].some(e => /Mưa/.test(e.textContent)) }));
    await page.evaluate(() => document.getElementById('tgWeather').click());
    await page.evaluate(() => __api.toMenu());
    check('rain is in the weather list (ticked once for players who had their own list)', r.list.indexOf('rain') >= 0 && r.chip, JSON.stringify(r.list));
  }
  {
    const r = await page.evaluate(() => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: true, wxList: ['rain'] });
      for (let i = 0; i < 120; i++) __api.step(1 / 60);
      __api.weather.start(__game.world, 'rain');
      for (let i = 0; i < 120; i++) __api.step(1 / 60);
      __api.render(1 / 60);
      const lvl = BGP.rainLevel(__game.world.hz), snd = !!BGAudio.rain;
      __api.toMenu();
      return { lvl, rainT: __game.world ? __game.world.hz.rainT : -1, snd };
    });
    check('a rain shower in a match: the pitch wet (level 1), its hiss playing', r.lvl === 1 && r.snd, JSON.stringify(r));
  }
  {
    // the ratings: by the length of the match
    const r = await page.evaluate(() => {
      // (v4.6.1: with the shots on target of both sides and the territory)
      const rt = (g, s, b, sh, o, res, mg, mins, total, against, n, on, oppOn, terr, oppG) => __api.rate({ goals: g, saves: s, blocks: b, shots: sh, touches: 30, own: o }, res, mg, { mins, total, against, n, on, oppOn, terr, oppG });
      return {
        user: [4, 8, 15].map(m => rt(4, 3, 0, 10, 2, -1, -11, m, 23, 17, 2, 10, 26, 0.38)),
        user4: rt(4, 3, 0, 10, 2, -1, -11, 8, 23, 17, 4, 20, 50, 0.38),
        winner: rt(9, 4, 1, 14, 0, 1, 9, 2, 11, 1, 2, 14, 4, 0.66),
        close: [rt(4, 3, 1, 8, 0, 1, 1, 3, 9, 4, 2, 8, 7, 0.52), rt(3, 3, 1, 7, 0, -1, -1, 3, 9, 5, 2, 7, 8, 0.48)],
        draw: rt(3, 4, 1, 9, 0, 0, 0, 5, 6, 3, 2, 9, 9, 0.5),
        long: [rt(5, 4, 2, 15, 1, 1, 2, 3, 12, 5, 2, 15, 12, 0.55), rt(25, 20, 10, 75, 5, 1, 10, 15, 60, 25, 2, 75, 60, 0.55)],
        // the user's match (v4.6.1): P1 won 6-5 (2 of the 6 the bot's own goals) - 4 goals, 0 saves, 25 blocks, 15 shots,
        // 1 own goal; the hard bot: 4 goals, 4 saves, 8 blocks, 36 shots, 2 own goals, the ball 83% of the time in P1's half
        dom: [2.5, 3, 4].map(m => [rt(4, 0, 25, 15, 1, 1, 1, m, 11, 5, 2, 15, 36, 0.17), rt(4, 4, 8, 36, 2, -1, -1, m, 11, 6, 2, 36, 15, 0.83)]),
        neutral: rt(4, 3, 1, 8, 0, 1, 1, 3, 9, 4, 2),
        // the user's match (v4.6.2): P1 won 11-7 (3 of the 7 his own goals) - 11 goals, 5 saves, 33 blocks, 37 shots on
        // target; the normal bot: 4 goals, 6 saves, 18 blocks, 83 shots on target, the ball 66% of the time in P1's half
        // (it was 6.7 for P1 against the bot's 6.8: the bot's pile of shots outweighed 11 goals to 4)
        goals: [3, 5, 8, 12].map(m => [rt(11, 5, 33, 37, 3, 1, 4, m, 18, 7, 2, 37, 83, 0.34, 4), rt(4, 6, 18, 83, 0, -1, -4, m, 18, 11, 2, 83, 37, 0.66, 11)])
      };
    });
    check('losing 6-17 with 4 goals, 3 saves and 2 own goals: 4.0-5.0 however long the match', r.user.every(x => x >= 4 && x <= 5) && r.user4 >= 4 && r.user4 <= 5, r.user.join(' / ') + ' (2 vs 2: ' + r.user4 + ')');
    check('...a clear 10-1 winner who scored 9: 8.5-9.5; a close match: about 6 (5.5-7); a draw: about 6', r.winner >= 8.5 && r.winner <= 9.5 && r.close[0] >= 5.5 && r.close[0] <= 7.2 && r.close[1] >= 5.3 && r.close[1] <= 6.5 && Math.abs(r.draw - 6.2) < 0.5, r.winner + ' / ' + r.close.join(', ') + ' / ' + r.draw);
    check('...the same match played five times as long (five times everything): about the same rating', Math.abs(r.long[0] - r.long[1]) < 0.6, r.long.join(' vs '));
    check('...losing 5-6 having dominated (36 shots on target to 15, 83% in their half): at least 6.5 and above the winner (who is still 6 or more)',
      r.dom.every(([p1, bot]) => bot >= 6.5 && bot > p1 && p1 >= 6), r.dom.map(x => 'P1 ' + x[0] + ' / bot ' + x[1]).join(' · '));
    check('...without the shots and territory (no such stats): still a rating', r.neutral >= 5.5 && r.neutral <= 7.5, String(r.neutral));
    check('...winning 11-7 with 11 goals to the bot\'s 4, the bot shooting 83 times on target to 37 (v4.6.2): 7.3 or more, at least 1 above the bot',
      r.goals.every(([p1, bot]) => p1 >= 7.3 && p1 - bot >= 1), r.goals.map(x => 'P1 ' + x[0] + ' / bot ' + x[1]).join(' · '));
  }
  {
    // a match ends: ratings shown (from the match's length), the highlights: no bottom caption, ↺ Xem lại in the middle
    const r = await page.evaluate(() => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p4', maps: ['soccer'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 600 && __game.state !== 'over'; i++) __api.step(1 / 60);
      const txt = document.querySelector('#resultStats') ? document.querySelector('#resultStats').textContent : '';
      const ts = __game.ts, m0 = __api.rateMatch(0), m1 = __api.rateMatch(1), tt = ts.terr[0] + ts.terr[1];
      const fed = m0.on === ts.on[0] + ts.on[1] && m0.oppOn === ts.on[2] + ts.on[3] && m1.on === m0.oppOn && m1.oppOn === m0.on &&
        Math.abs(m0.terr - ts.terr[0] / tt) < 1e-9 && Math.abs(m0.terr + m1.terr - 1) < 1e-9 &&
        m0.oppG === __game.ps[1].goals && m1.oppG === __game.ps[0].goals; // (v4.6.2: the other side's goals)
      return { over: __game.state === 'over', nan: /NaN/.test(txt), ratings: (txt.match(/\d,\d/g) || []).slice(0, 4), fed, m0: JSON.stringify(m0) };
    });
    check('end of the match: the ratings shown (no NaN)', r.over && !r.nan && r.ratings.length >= 2, r.ratings.join(' '));
    check('...the rating is given both sides\' shots on target and the territory (v4.6.1), and the other side\'s goals (v4.6.2)', r.fed, r.m0);
    await page.click('#overTools [data-act="hlWatch"]'); await page.waitForTimeout(200);
    const navs = [];
    for (let k = 0; k < 12; k++) {
      const s = await page.evaluate(() => ({ ci: __game.hlp ? __game.hlp.ci : -1, n: __game.hlp ? __game.hlp.hl.clips.length : 0, st: __game.state,
        btns: [...document.querySelectorAll('#hlNav button')].filter(b => !b.classList.contains('hidden')).map(b => b.id) }));
      if (s.st !== 'highlight') break;
      navs.push(s);
      if (s.ci === s.n - 1) break;
      await page.click('#hlNextBtn'); await page.evaluate(() => __api.step(1 / 60, 40));
    }
    const first = navs[0], last = navs[navs.length - 1], mid = navs.filter(s => s.ci > 0 && s.ci < s.n - 1);
    check('highlights: the middle clips have 3 buttons (◀ previous, ↺ Xem lại, next ▶), the first and last as before',
      navs.length >= 3 && mid.length >= 1 && mid.every(s => s.btns.length === 3 && s.btns.indexOf('hlAgainBtn') === 1) && first.btns.indexOf('hlAgainBtn') < 0 && last.btns.indexOf('hlAgainBtn') < 0,
      navs.map(s => (s.ci + 1) + '/' + s.n + ':' + s.btns.join(',')).join(' | '));
    // back to a middle clip: ↺ Xem lại plays it again from the start
    await page.click('#hlPrevBtn'); await page.evaluate(() => __api.step(1 / 60, 40));
    const again = await page.evaluate(() => {
      const ci = __game.hlp.ci;
      __api.step(1 / 60, 90);
      const k0 = __game.hlp.k;
      document.getElementById('hlAgainBtn').click();
      __api.step(1 / 60, 40);
      return { ci, ci2: __game.hlp.ci, k0, k1: __game.hlp.k };
    });
    check('...↺ Xem lại plays the same clip again from its start', again.ci2 === again.ci && again.k1 < again.k0, JSON.stringify(again));
    // no caption in the bottom bar: no text with the scorer's name and the kind of goal
    const texts = await page.evaluate(() => {
      const seen = [], orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t) { seen.push(String(t)); return orig.apply(this, arguments); };
      for (let i = 0; i < 30; i++) { __api.step(1 / 60); __api.render(1 / 60); }
      CanvasRenderingContext2D.prototype.fillText = orig;
      return seen;
    });
    const cap = texts.filter(t => /·/.test(t) && !/MVP/.test(t));
    // (v4.7, the player's wish: the top bar no longer shows the MVP nor the clip counter either)
    check('...no caption under the picture (name · kind of goal); v4.7: no MVP, no clip counter in the top bar', !cap.length && !texts.some(t => /MVP|HIGHLIGHT \d/.test(t)) && texts.length > 0,
      cap.concat(texts.filter(t => /MVP|HIGHLIGHT \d/.test(t))).slice(0, 3).join(' | '));
    await page.evaluate(() => __api.toMenu());
  }
  {
    // standing still in a match: down on bent knees, kept in the highlights
    const r = await page.evaluate(() => {
      __api.startMatch({ mode: 'bot', level: 'hard', fmt: 'p2', maps: ['soccer'], mods: false, items: false, weather: false });
      let maxC = 0, lastR = -1;
      // (every round: he has not pressed for 11 s - a quick goal of the bot must not end it before he is all the way down)
      for (let i = 0; i < 60 * 180 && __game.state !== 'over'; i++) {
        if (__game.state === 'play' && __game.round !== lastR) { lastR = __game.round; __game.world.players.forEach(p => { if (p.team === __game.me) p.idleT = 11; }); }
        __api.step(1 / 60); maxC = Math.max(maxC, ...__game.world.players.map(p => p.crouch));
      }
      return { over: __game.state === 'over', maxC };
    });
    await page.click('#overTools [data-act="hlWatch"]'); await page.waitForTimeout(200);
    const h = await page.evaluate(() => {
      let maxC = 0;
      for (let i = 0; i < 60 * 12 && __game.state === 'highlight'; i++) { __api.step(1 / 60); maxC = Math.max(maxC, ...__game.world.players.map(p => p.crouch || 0)); }
      __api.render(1 / 60);
      return maxC;
    });
    check('a player who never presses sinks down in the match, and the highlight shows him so', r.over && r.maxC === 1 && h > 0.5, 'match ' + r.maxC + ', highlight ' + h);
    await page.evaluate(() => __api.toMenu());
  }

  console.log('--- background music ---');
  {
    const wav = (secs, file) => {
      const rate = 8000, nS = Math.round(secs * rate), buf = Buffer.alloc(44 + nS * 2);
      buf.write('RIFF', 0); buf.writeUInt32LE(36 + nS * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12); buf.writeUInt32LE(16, 16);
      buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
      buf.write('data', 36); buf.writeUInt32LE(nS * 2, 40);
      for (let i = 0; i < nS; i++) buf.writeInt16LE(Math.round(9000 * Math.sin(i * 2 * Math.PI * 330 / rate)), 44 + i * 2);
      const p = path.join(os.tmpdir(), file); fs.writeFileSync(p, buf); return p;
    };
    const short = wav(6, 'bgp_song.wav'), long = wav(200, 'bgp_long_song.wav');
    await page.evaluate(() => document.querySelector('[data-act="settings"], #settingsBtn') && document.querySelector('[data-act="settings"], #settingsBtn').click());
    await page.waitForTimeout(200);
    // (v4.6.1: one row - the sport picked from a list, then its music - instead of a row for each sport)
    const rows = await page.evaluate(() => ({ rows: document.querySelectorAll('#musicList .own').length, sports: document.querySelectorAll('#musicList select.sport option').length, all: BGP.MAPS.length,
      music: document.querySelector('#musicList select.music option:checked').textContent, sum: document.querySelector('#musicList .ownsum').textContent }));
    check('⚙️ Cài đặt › 🎵 Nhạc nền: one row, every sport in its list, the default music named; nothing changed yet', rows.rows === 1 && rows.sports >= rows.all && /Mặc định/.test(rows.music) && /mặc định/.test(rows.sum), JSON.stringify(rows));
    const sum = () => page.evaluate(() => document.querySelector('#musicList .ownsum').textContent);
    const pick = id => page.evaluate(id => { const s = document.querySelector('#musicList select.sport'); s.value = id; s.dispatchEvent(new Event('change')); }, id);
    const choose = async (sport, value, answer) => {
      await pick(sport);
      await page.evaluate(value => { const s = document.querySelector('#musicList select.music'); s.value = value; s.dispatchEvent(new Event('change')); }, value);
      await page.waitForTimeout(100);
      const q = await page.evaluate(() => ({ open: !document.getElementById('dialog').classList.contains('hidden'), btns: [...document.querySelectorAll('#dlgBtns button')].map(b => b.textContent) }));
      if (answer !== undefined) await page.evaluate(i => document.querySelectorAll('#dlgBtns button')[i].click(), answer);
      await page.waitForTimeout(100);
      return q;
    };
    const mf = () => page.evaluate(() => JSON.parse(localStorage.getItem('bgp_prefs')).musicFor || {});
    const si = 'soccer', bi = 'basket';
    const q = await choose(si, 'style:space', 0);
    let m = await mf();
    check('a change asks: "Chỉ môn này" or "Cho mọi môn"', q.open && /Chỉ môn này/.test(q.btns[0]) && /Cho mọi môn/.test(q.btns[1]), q.btns.join(' | '));
    check('...only this sport: soccer gets the space music, the others keep theirs', m.soccer === 'style:space' && Object.keys(m).length === 1, JSON.stringify(m));
    let sm = await sum();
    check('...the line under the row lists it', /Đã đổi/.test(sm) && /Không gian/.test(sm), sm);
    await choose(bi, 'off', 1);
    m = await mf();
    sm = await sum();
    check('...for every sport: all of them without music ("Mọi môn: 🔇 Tắt nhạc")', Object.keys(m).length >= 8 && Object.values(m).every(v => v === 'off') && /Mọi môn: 🔇/.test(sm), Object.keys(m).length + ' sports · ' + sm);
    await pick(si); await page.click('#musicList .rsb');
    m = await mf();
    check('↺ Mặc định: that sport back to its own music', !('soccer' in m) && m.basket === 'off');
    const style = await page.evaluate(() => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p9', maps: ['basket'], mods: false, items: false, weather: false });
      __api.step(1 / 60, 5); const a = BGAudio.style;
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
      __api.step(1 / 60, 5); const b = BGAudio.style;
      __api.toMenu(); return [a, b];
    });
    check('...in a match: basketball silent, soccer with its usual music', style[0] === 'off' && style[1] === 'sport', style.join(' / '));
    await page.evaluate(() => document.querySelector('[data-act="settings"], #settingsBtn') && document.querySelector('[data-act="settings"], #settingsBtn').click());
    await page.waitForTimeout(200);
    // music of one's own
    let [fc] = await Promise.all([page.waitForEvent('filechooser'), choose(si, 'new')]);
    await fc.setFiles(short);
    await page.waitForFunction(() => !document.getElementById('dialog').classList.contains('hidden'), null, { timeout: 10000 });
    await page.evaluate(() => document.querySelectorAll('#dlgBtns button')[0].click());
    await page.waitForTimeout(200);
    m = await mf();
    const tr = await page.evaluate(() => Object.keys(BGAudio.tracks).map(k => ({ id: k, t: BGAudio.tracks[k].title, d: BGAudio.tracks[k].dur })));
    check('📁 Tải nhạc của bạn lên…: kept and chosen for soccer only', tr.length === 1 && m.soccer === 'own:' + tr[0].id && Math.abs(tr[0].d - 6) < 0.2 && tr[0].t === 'bgp_song' && m.basket === 'off', JSON.stringify(tr) + ' ' + m.soccer);
    const play = await page.evaluate(async () => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
      __api.step(1 / 60, 5);
      await new Promise(r => setTimeout(r, 600));
      const on = BGAudio.ownMusicPlaying(), st = BGAudio.style;
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p9', maps: ['basket'], mods: false, items: false, weather: false });
      __api.step(1 / 60, 5);
      await new Promise(r => setTimeout(r, 200));
      const off = BGAudio.ownMusicPlaying();
      __api.toMenu();
      return { on, st, off };
    });
    check('...a soccer match plays it (over and over), a basketball match does not', play.on && /^own:/.test(play.st) && !play.off, JSON.stringify(play));
    await page.reload(); await page.waitForTimeout(600);
    const kept = await page.evaluate(() => ({ n: Object.keys(BGAudio.tracks).length, soccer: JSON.parse(localStorage.getItem('bgp_prefs')).musicFor.soccer }));
    check('...still there after the game is closed and opened again', kept.n === 1 && /^own:/.test(kept.soccer), JSON.stringify(kept));
    await page.evaluate(() => document.querySelector('[data-act="settings"], #settingsBtn') && document.querySelector('[data-act="settings"], #settingsBtn').click());
    await page.waitForTimeout(200);
    [fc] = await Promise.all([page.waitForEvent('filechooser'), choose(bi, 'new')]);
    await fc.setFiles(long);
    await page.waitForTimeout(1500);
    const lg = await page.evaluate(() => ({ toast: document.getElementById('toast').textContent, n: Object.keys(BGAudio.tracks).length, dlg: !document.getElementById('dialog').classList.contains('hidden') }));
    check('...longer than 3 minutes: refused', /dài quá/.test(lg.toast) && lg.n === 1 && !lg.dlg, JSON.stringify(lg));
    await choose(si, 'style:arena', 0);
    const gone = await page.evaluate(() => Object.keys(BGAudio.tracks).length);
    check('...no sport plays it any more: the file is deleted', gone === 0);
  }

  console.log('--- v4.6.1: buttons pinned at the bottom, the online screen, the custom sports\' list ---');
  {
    await page.setViewportSize({ width: 844, height: 390 });
    const made = () => page.evaluate(() => {
      const t0 = Date.UTC(2026, 10, 1), id = k => 'c' + (t0 + k * 86400000).toString(36) + 'a1';
      const defs = [['Đá bóng vui', 'soccer', 0], ['Rổ thần tốc', 'basket', 1], ['Bóng đá Sao Hoả', 'moon', 2], ['Zic zắc', 'soccer', 3], ['Ác mộng bom', 'bomb', 4]]
        .map(([name, base, k]) => BGP.normMap({ id: id(k), base, name, objs: k === 3 ? [{ k: 'bar', x: 500, y: 500 }, { k: 'bar', x: 900, y: 400 }] : [] }).def);
      localStorage.setItem('bgp_customs', JSON.stringify(defs));
      localStorage.removeItem('bgp_customMeta'); localStorage.removeItem('bgp_customView');
      const hist = [];
      for (let i = 0; i < 4; i++) hist.push({ id: 'm' + i, date: Date.now(), mode: '2p', maps: [defs[1].id], score: [1, 0] });
      hist.push({ id: 'mx', date: Date.now(), mode: '2p', maps: [defs[4].id, 'soccer'], score: [1, 0] });
      hist.push({ id: 'mt', date: Date.now(), mode: 'bot', maps: [defs[0].id], score: [1, 0], test: true });
      localStorage.setItem('bgp_history', JSON.stringify(hist));
    });
    // every screen of the menu: its buttons in a bar pinned at the bottom of the panel, there however far it is scrolled
    const bars = [];
    for (const [sc, sel] of [['setup', '[data-act="setup"][data-mode="bot"]'], ['online', '[data-act="online"]'], ['customs', '[data-act="custom"]'], ['settings', '[data-act="settings"]'],
      ['shop', '[data-act="shop"]'], ['profiles', '[data-act="profiles"]'], ['stats', '[data-act="stats"]'], ['history', '[data-act="history"]'], ['derby', '[data-act="derby"]'], ['help', '[data-act="help"]']]) {
      await page.evaluate(sel => document.querySelector('#menu ' + sel).click(), sel); await page.waitForTimeout(250);
      bars.push(await page.evaluate(sc => {
        const ov = document.getElementById(sc), panel = ov.querySelector('.panel'), bar = [...ov.querySelectorAll('.tools.stickyBar')].find(x => x.getClientRects().length);
        if (!bar) return sc + ': none';
        const at = () => Math.abs(bar.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom) < 8;
        const top = at(); panel.scrollTop = panel.scrollHeight / 2; const mid = at(); panel.scrollTop = 0;
        return sc + ': ' + (top && mid ? 'pinned' : 'loose') + ' (' + [...bar.querySelectorAll('button')].map(b => b.textContent.trim()).join(' · ') + ')';
      }, sc));
      await page.evaluate(sc => document.querySelector('#' + sc + ' .stickyBar [data-act="back"]').click(), sc); await page.waitForTimeout(200);
    }
    check('every screen of the menu: its buttons pinned at the bottom (Quay lại, BẮT ĐẦU, Nhập mã, Tạo môn mới, Xong...)', bars.every(x => /pinned/.test(x)), bars.join(' | '));
    check('...the online screen: ← Quay lại on the left of a smaller ➕ Tạo phòng; it goes back to the menu', /online: pinned \(← Quay lại · ➕ Tạo phòng\)/.test(bars.join('|')) &&
      await page.evaluate(() => !document.getElementById('onCreate').classList.contains('big') && !document.getElementById('menu').classList.contains('hidden')));
    // the custom sports: searched, filtered, sorted, how many matches each was played in (5 sports, a made-up history)
    await made(); await page.reload(); await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('#menu [data-act="custom"]').click()); await page.waitForTimeout(300);
    const names = () => page.evaluate(() => [...document.querySelectorAll('#cuList .cuName')].map(e => e.textContent.replace(/^\S+ /, '')).join(', '));
    const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.tagName === 'INPUT' ? 'input' : 'change')); }, [id, v]);
    const df = await names();
    await set('cuSort', 'new'); const nw = await names();
    await set('cuSort', 'plays'); const pl = await names(), cnt = await page.evaluate(() => document.querySelector('#cuList .cuMeta').textContent);
    await set('cuSort', 'name'); const nm = await names();
    check('custom sports: in the order made by default (as ever); 🕒 newest first; 🔥 most played (counted from the history, not the test matches); A → Z',
      df === 'Đá bóng vui, Rổ thần tốc, Bóng đá Sao Hoả, Zic zắc, Ác mộng bom' && nw === 'Ác mộng bom, Zic zắc, Bóng đá Sao Hoả, Rổ thần tốc, Đá bóng vui' && /^Rổ thần tốc, Ác mộng bom/.test(pl) && /4 trận/.test(cnt) &&
      nm === 'Ác mộng bom, Bóng đá Sao Hoả, Đá bóng vui, Rổ thần tốc, Zic zắc', df + ' / ' + nw + ' / ' + pl + ' (' + cnt + ') / ' + nm);
    await set('cuFind', 'bong'); const fb = await names(), fc = await page.evaluate(() => document.getElementById('cuCount').textContent);
    await set('cuFind', ''); await set('cuFrom', 'b:soccer'); const fs1 = await names();
    await set('cuFrom', 't:bomb'); const ft = await names();
    check('...search by name (without the accents too: "bong" finds "Bóng", "bóng"); only those made from ⚽; only those with 💣',
      fb === 'Bóng đá Sao Hoả, Đá bóng vui' && fc === '2 / 5 môn' && fs1 === 'Đá bóng vui, Zic zắc' && ft === 'Ác mộng bom', fb + ' (' + fc + ') / ' + fs1 + ' / ' + ft);
    await set('cuFind', 'xyz');
    const none = await page.evaluate(() => { const e = document.querySelector('#cuList .empty'); const t = e && e.textContent; e.querySelector('button').click(); return t; });
    check('...nothing matches: said so, "✖ Bỏ lọc" shows them all again', /Không có môn nào khớp/.test(none) && (await names()).split(', ').length === 5, none);
    const id3 = await page.evaluate(() => BGEditor._list()[3].id);
    await page.evaluate(id => { __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p1', maps: [id], mods: false, items: false, weather: false }); for (let i = 0; i < 60 * 300 && __game.state !== 'over'; i++) __api.step(1 / 60); }, id3);
    const after = await page.evaluate(id => BGEditor._meta()[id].plays, id3);
    await page.reload(); await page.waitForTimeout(500);
    const kept = await page.evaluate(id => [BGEditor._meta()[id].plays, JSON.parse(localStorage.getItem('bgp_customView')).sort], id3);
    check('...a match played on one: its count goes up; the count and the order chosen kept after a restart', after === 1 && kept[0] === 1 && kept[1] === 'name', after + ' / ' + kept.join(', '));
  }

  console.log('--- v4.6.1: the derby matches in the history; each derby player\'s own outfit and ball ---');
  {
    await page.evaluate(() => {
      ['bgp_history', 'bgp_derbies', 'bgp_customs', 'bgp_customMeta', 'bgp_customView'].forEach(k => localStorage.removeItem(k));
      const p = JSON.parse(localStorage.getItem('bgp_prefs')); p.slots2 = ['b', 'b']; p.slotLv2 = ['hard', 'hard']; p.fmtType = 'p'; p.fmtPoints = 3; p.maps = ['soccer'];
      p.hlMode = 'all'; p.askDress = false; p.replay = false; p.weather = false; localStorage.setItem('bgp_prefs', JSON.stringify(p));
      const D = BGMeta.D; D.owned.ball.watermelon = 1; D.owned.ball.fire = 1; D.owned.hat.crown = 1; D.owned.hat.cowboy = 1; D.ball = 'classic';
      D.profiles[0].hat = 'none'; D.profiles[1].hat = 'none'; BGMeta.save();
    });
    await page.reload(); await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('#menu [data-act="derby"]').click()); await page.waitForTimeout(200);
    await page.click('#dNew'); await page.waitForTimeout(200);
    const ins = await page.$$('#dlgBody input');
    await ins[0].fill('Kinh điển'); await ins[1].fill('Nam'); await ins[2].fill('Hùng');
    await page.click('#dlgBtns .btn.green'); await page.waitForTimeout(200);
    const d0 = await page.evaluate(() => JSON.parse(localStorage.getItem('bgp_derbies'))[0]);
    check('a new derby: each of its two players has his own outfit and ball (taken from P1 / P2 and the ball in use)', d0.look && d0.look.a && d0.look.b && d0.look.a.ball === 'classic' &&
      d0.look.a.hat === 'none' && typeof d0.look.b.color === 'number', JSON.stringify(d0.look));
    // the derby card: "👕 Trang phục & bóng" opens the players screen for the two of the derby
    await page.evaluate(() => [...document.querySelectorAll('.dcard .hacts .chip')].find(b => /Trang phục/.test(b.textContent)).click()); await page.waitForTimeout(200);
    const scr = await page.evaluate(() => ({ title: document.getElementById('profTitle').textContent, modeHidden: document.getElementById('profMode').classList.contains('hidden'),
      names: [...document.querySelectorAll('#profCards input')].map(i => i.value + (i.readOnly ? '(ro)' : '')).join(','), vis: !document.getElementById('profiles').classList.contains('hidden') }));
    check('...the players screen for the derby: its name, its two players (names changed in ✏️ Sửa), no 2 / 4 players choice', scr.vis && /Kinh điển/.test(scr.title) && scr.modeHidden &&
      scr.names === 'Nam(ro),Hùng(ro)', JSON.stringify(scr));
    const tab = t => page.evaluate(t => document.querySelector('#profTabs [data-tab="' + t + '"]').click(), t);
    const pickItem = id => page.evaluate(id => document.querySelector('#profGrid .card[data-id="' + id + '"]').click(), id);
    await tab('ball'); await pickItem('watermelon');
    const ttlA = await page.evaluate(() => document.getElementById('profFor').textContent);
    await tab('hat'); await pickItem('crown');
    await page.evaluate(() => document.querySelectorAll('#profCards .pcard')[1].click()); await page.waitForTimeout(100);
    await tab('ball');
    const ballTabKept = await page.evaluate(() => document.querySelector('#profTabs .on').dataset.tab);
    await pickItem('fire'); await tab('hat'); await pickItem('cowboy');
    await tab('shirt');
    const dA = await page.evaluate(() => JSON.parse(localStorage.getItem('bgp_derbies'))[0].look);
    await page.evaluate(c => document.querySelectorAll('#profColors button')[c].click(), dA.a.color); await page.waitForTimeout(100);
    const d1 = await page.evaluate(() => ({ look: JSON.parse(localStorage.getItem('bgp_derbies'))[0].look, ball: BGMeta.D.ball, h0: BGMeta.D.profiles[0].hat, h1: BGMeta.D.profiles[1].hat }));
    check('...each one dressed on his own: Nam 👑 + 🍉 ball, Hùng 🤠 + 🔥 ball (the ball is his own here, not everybody\'s)', d1.look.a.hat === 'crown' && d1.look.a.ball === 'watermelon' &&
      d1.look.b.hat === 'cowboy' && d1.look.b.ball === 'fire' && /Bóng của Nam/.test(ttlA) && ballTabKept === 'ball', JSON.stringify(d1.look) + ' · ' + ttlA);
    check('...Hùng taking Nam\'s colour swaps the two; the P1 / P2 profiles and the ball of other matches unchanged', d1.look.b.color === dA.a.color && d1.look.a.color === dA.b.color &&
      d1.ball === 'classic' && d1.h0 === 'none' && d1.h1 === 'none', JSON.stringify(d1));
    // the shop from there: for the derby's players
    await page.evaluate(() => document.querySelector('#profiles .stickyBar [data-act="shop"]').click()); await page.waitForTimeout(200);
    const shop = await page.evaluate(() => [...document.querySelectorAll('#shopSlot button')].map(b => b.textContent).join(','));
    await page.evaluate(() => document.querySelector('#shop .stickyBar [data-act="back"]').click()); await page.waitForTimeout(200);
    check('...the shop from there dresses the derby\'s two (Nam / Hùng), back to their screen', shop === 'Nam,Hùng' && await page.evaluate(() => !document.getElementById('profiles').classList.contains('hidden')), shop);
    await page.click('#profDone'); await page.waitForTimeout(200);
    const back = await page.evaluate(() => ({ derby: !document.getElementById('derby').classList.contains('hidden'), card: document.querySelector('.dcard').innerText }));
    check('...✔ Xong: back to the derbies; the card shows the two balls', back.derby && /Nam 🍉/.test(back.card) && back.card.indexOf('Hùng ' + await page.evaluate(() => BGMeta.find('ball', 'fire').icon)) >= 0, back.card.replace(/\n/g, ' | ').slice(0, 200));
    // the players screen from the menu: the P1 / P2 profiles again
    await page.evaluate(() => document.querySelector('#derby .stickyBar [data-act="back"]').click()); await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('#menu [data-act="profiles"]').click()); await page.waitForTimeout(200);
    const norm = await page.evaluate(() => ({ title: document.getElementById('profTitle').textContent, mode: document.getElementById('profMode').classList.contains('hidden'),
      names: [...document.querySelectorAll('#profCards input')].map(i => i.value).join(',') }));
    check('...the players screen from the menu: P1 / P2 again', !norm.mode && /Người chơi/.test(norm.title) && norm.names === await page.evaluate(() => BGMeta.D.profiles[0].name + ',' + BGMeta.D.profiles[1].name), JSON.stringify(norm));
    await page.evaluate(() => document.querySelector('#profiles .stickyBar [data-act="back"]').click()); await page.waitForTimeout(200);

    // a derby match: each in his own outfit, the two balls in turn - round 1 the left one's
    const play = (aLeft, maps) => page.evaluate(([aLeft, maps]) => {
      const id = JSON.parse(localStorage.getItem('bgp_derbies'))[0].id, rounds = [];
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p3', maps: maps, mods: false, items: false, weather: false, derby: { id: id, aLeft: aLeft } });
      const L = __game.looks, out = { hats: L.p.map(p => p.hat).join(','), balls: (L.balls || []).join(',') };
      for (let i = 0; i < 60 * 400 && __game.state !== 'over'; i++) { if (__game.state === 'intro' && rounds[rounds.length - 1] !== __game.round + ':' + __game.looks.ball) rounds.push(__game.round + ':' + __game.looks.ball); __api.step(1 / 60); }
      out.rounds = rounds; out.over = __game.state === 'over';
      return out;
    }, [aLeft, maps]);
    const m1 = await play(true, ['soccer']);
    const alt = r => r.every(x => { const [k, b] = x.split(':'); return b === (+k % 2 ? 'watermelon' : 'fire'); });
    check('a derby match (Nam on the left): Nam 👑 on the left, Hùng 🤠 on the right; the balls 🍉 / 🔥 a round each, Nam\'s first', m1.over && m1.hats === 'crown,crown,cowboy,cowboy' &&
      m1.balls === 'watermelon,fire' && m1.rounds.length >= 3 && alt(m1.rounds), JSON.stringify(m1));
    const intro = await page.evaluate(() => { __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p3', maps: ['soccer'], mods: false, items: false, weather: false,
      derby: { id: JSON.parse(localStorage.getItem('bgp_derbies'))[0].id, aLeft: false } }); __api.step(1 / 60, 10);
      const said = []; const ctx = document.getElementById('c').getContext('2d'), f = ctx.fillText; ctx.fillText = function (t) { said.push(String(t)); return f.apply(this, arguments); };
      __api.render(1 / 60); ctx.fillText = f; const r = [__game.looks.ball, said.filter(t => /Bóng của/.test(t)).join('|')]; __api.toMenu(); return r; });
    check('...Hùng on the left: his 🔥 ball first; the round\'s banner says whose ball it is', intro[0] === 'fire' && /Bóng của Hùng/.test(intro[1]), intro.join(' · '));
    // the highlights: each clip with the ball of its own round
    await page.evaluate(() => __api.toMenu());
    const m2 = await play(true, ['soccer']);
    await page.waitForTimeout(300);
    await page.click('#overTools [data-act="hlWatch"]'); await page.waitForTimeout(200);
    const clips = [];
    for (let k = 0; k < 14; k++) {
      const s = await page.evaluate(() => __game.state === 'highlight' ? { ci: __game.hlp.ci, n: __game.hlp.hl.clips.length, r: __game.hlp.c.round, b: __game.looks.ball } : null);
      if (!s) break;
      clips.push(s);
      if (s.ci === s.n - 1) break;
      await page.click('#hlNextBtn'); await page.evaluate(() => __api.step(1 / 60, 40));
    }
    const rb = clips.map(c => c.r + ':' + c.b);
    check('...its highlights: every clip with the ball of the round it is from', m2.over && clips.length >= 2 && alt(rb) && new Set(clips.map(c => c.b)).size === 2, rb.join(' '));
    await page.evaluate(() => { if (__game.state === 'highlight') document.getElementById('hlClose') && document.getElementById('hlClose').click(); __api.toMenu(); });
    await page.waitForTimeout(200);
    // a match outside the derby: the profiles and the one ball as ever
    const plain = await page.evaluate(() => { __api.startMatch({ mode: '2p', slots2: ['h', 'h'], fmt: 'p3', maps: ['soccer'], mods: false, items: false, weather: false });
      const r = [__game.looks.ball, __game.looks.balls === undefined, __game.looks.p[0].hat]; __api.toMenu(); return r; });
    check('...a match outside the derby: the P1 / P2 outfits and the ball of the shop, as ever', plain[0] === 'classic' && plain[1] && plain[2] === 'none', plain.join(','));
    // one more 2-player match outside it in the history (finished)
    await page.evaluate(() => { __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p1', maps: ['soccer'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 300 && __game.state !== 'over'; i++) __api.step(1 / 60); __api.toMenu(); });

    // the history: a 🏆 tab of the derby matches, one derby or who won it
    await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('#menu [data-act="history"]').click()); await page.waitForTimeout(300);
    const all = await page.evaluate(() => document.querySelectorAll('#hList .hcard').length);
    await page.evaluate(() => document.querySelector('#hTab [data-v="derby"]').click()); await page.waitForTimeout(200);
    const dt = await page.evaluate(() => ({ n: document.querySelectorAll('#hList .hcard').length, tab: document.getElementById('hTabDerby').textContent,
      hid: ['hfMode', 'hfLevel', 'hfResult'].every(id => document.getElementById(id).classList.contains('hidden')), sel: !document.getElementById('hfDerby').classList.contains('hidden'),
      opts: [...document.getElementById('hfDerby').options].map(o => o.value + '=' + o.textContent.trim()), cards: [...document.querySelectorAll('#hList .hcard')].every(c => /🏆 Kinh điển/.test(c.textContent)) }));
    check('history: a "🏆 Trận derby (2)" tab - only the derby matches (the other match not there); mode / bot / result hidden, a derby choice instead',
      all === 3 && dt.n === 2 && /Trận derby \(2\)/.test(dt.tab) && dt.hid && dt.sel && dt.cards && /Mọi derby \(2\)/.test(dt.opts[0]) && /Kinh điển \(2\)/.test(dt.opts[1]), JSON.stringify(dt));
    const recs = await page.evaluate(() => BGHL.history().filter(r => r.derby).map(r => r.derby.w));
    const pickD = v => page.evaluate(v => { const e = document.getElementById('hfDerby'); e.value = v; e.dispatchEvent(new Event('change')); return document.querySelectorAll('#hList .hcard').length; }, v);
    const did = await page.evaluate(() => JSON.parse(localStorage.getItem('bgp_derbies'))[0].id);
    const want = w => recs.filter(x => x === w).length;
    const wa = want('a') ? await pickD(did + '|a') : 0, wb = want('b') ? await pickD(did + '|b') : 0, wd = want('d') ? await pickD(did + '|d') : 0; // (only the choices there)
    const opt = await page.evaluate(() => [...document.getElementById('hfDerby').options].map(o => o.textContent.trim()).join(' / '));
    check('...one derby\'s matches won by Nam / by Hùng / drawn', wa === want('a') && wb === want('b') && wd === want('d') && wa + wb + wd === 2 && (want('a') ? /Nam thắng \(/.test(opt) : true) && (want('b') ? /Hùng thắng \(/.test(opt) : true), recs.join(',') + ' → ' + [wa, wb, wd].join(',') + ' · ' + opt);
    await pickD('');
    await page.evaluate(() => document.querySelector('#hTab [data-v=""]').click()); await page.waitForTimeout(200);
    const back2 = await page.evaluate(() => ({ n: document.querySelectorAll('#hList .hcard').length, shown: !document.getElementById('hfMode').classList.contains('hidden'), sel: document.getElementById('hfDerby').classList.contains('hidden') }));
    check('...📜 Tất cả trận: all 3 again, the usual filters back', back2.n === 3 && back2.shown && back2.sel, JSON.stringify(back2));
    await page.evaluate(() => document.querySelector('#history .stickyBar [data-act="back"]').click()); await page.waitForTimeout(200);
    // the match setup: the derby picked, its outfits from there and back
    await page.evaluate(() => document.querySelector('#menu [data-act="setup"][data-mode="2p"]').click());
    await page.waitForTimeout(200);
    const onSetup = await page.evaluate(() => !document.getElementById('setup').classList.contains('hidden'));
    if (onSetup) {
      await page.evaluate(() => [...document.querySelectorAll('#derbySeg button')].find(b => /Kinh điển/.test(b.textContent)).click()); await page.waitForTimeout(200);
      await page.click('#dlgBtns button:nth-child(1)'); await page.waitForTimeout(200);
      await page.evaluate(() => [...document.querySelectorAll('#derbyInfo .chip')].find(b => /Trang phục/.test(b.textContent)).click()); await page.waitForTimeout(200);
      const p = await page.evaluate(() => ({ prof: !document.getElementById('profiles').classList.contains('hidden'), title: document.getElementById('profTitle').textContent, done: document.getElementById('profDone').textContent }));
      await page.click('#profDone'); await page.waitForTimeout(200);
      const s2 = await page.evaluate(() => ({ setup: !document.getElementById('setup').classList.contains('hidden'), info: document.getElementById('derbyInfo').textContent }));
      check('the match setup with the derby picked: "👕 Trang phục & bóng" there, ✔ Xong back to the setup (the derby still picked)', p.prof && /Kinh điển/.test(p.title) && /Xong/.test(p.done) &&
        s2.setup && /Nam \(bên trái\)/.test(s2.info), JSON.stringify(p) + ' · ' + JSON.stringify(s2));
      await page.evaluate(() => document.querySelector('#setup .stickyBar [data-act="back"]').click()); await page.waitForTimeout(200);
    } else check('the match setup opens from the menu', false);
  }

  console.log('--- v4.6.1: the version on the menu; "🆕 Có bản cập nhật mới" in the Android app ---');
  {
    const vn = (fs.readFileSync(path.resolve(__dirname, '../android/version.env'), 'utf8').match(/VERSION_NAME=(\S+)/) || [])[1];
    const web = await page.evaluate(() => ({ menu: document.getElementById('menuVer').textContent, v: __api.version, upd: document.getElementById('updBtn').classList.contains('hidden'),
      check: document.getElementById('updCheck').classList.contains('hidden'), txt: document.getElementById('verTxt').textContent }));
    check('the menu shows the game\'s version (the same as the APK\'s, android/version.env); the web version asks for no update', web.v === vn && web.menu === 'v' + vn && web.upd && web.check &&
      web.txt.indexOf(vn) >= 0, JSON.stringify(web) + ' · ' + vn);
    // the app: a stand-in for its native part (BGNative) and for GitHub's answer
    const actx = await browser.newContext({ viewport: { width: 960, height: 540 } });
    await actx.addInitScript(() => {
      const c = JSON.parse(localStorage.getItem('__stub') || '{}');
      const m = JSON.parse(localStorage.getItem('bgp_meta') || '{}'); m.tutorialSkipped = true; localStorage.setItem('bgp_meta', JSON.stringify(m)); // (no first-run screen)
      window.__log = { started: null, installed: false, opened: null };
      window.BGNative = {
        appVersion: () => c.ver || '4.6.0',
        updateStart: (url, name) => { if (c.noDl) return false; window.__log.started = [url, name]; window.__n = 0; return true; },
        updateStatus: () => (++window.__n < 4 ? 'run:' + window.__n * 1000000 + ':4000000' : 'ok:4000000:4000000'),
        updateInstall: () => { window.__log.installed = true; return true; },
        openUrl: u => { window.__log.opened = u; return true; }
      };
    });
    let rel = null, asked = 0;
    await actx.route('https://api.github.com/**', r => { asked++; return rel ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rel) }) : r.abort(); });
    const apk = v => ({ name: 'BallgamesPhysics.apk', state: 'uploaded', size: 4000000, browser_download_url: 'https://github.com/hungpt06013/ballgames-physics/releases/download/v' + v + '/BallgamesPhysics.apk' });
    const ap = await actx.newPage(), aerrs = [];
    ap.on('pageerror', e => aerrs.push(String(e.stack || e)));
    const open = async stub => {
      await ap.evaluate(s => { localStorage.setItem('__stub', JSON.stringify(s)); }, stub || {});
      await ap.reload(); await ap.waitForTimeout(1900);
      return ap.evaluate(() => ({ dlg: document.getElementById('dialog').classList.contains('hidden') ? '' : document.getElementById('dlgTitle').textContent + ' | ' + document.getElementById('dlgBody').textContent,
        btns: [...document.querySelectorAll('#dlgBtns button')].map(b => b.textContent).join(','), upd: document.getElementById('updBtn').classList.contains('hidden') ? '' : document.getElementById('updBtn').textContent,
        menu: document.getElementById('menuVer').textContent }));
    };
    await ap.goto('file://' + path.resolve(__dirname, '../www/index.html')); await ap.waitForTimeout(300);
    rel = { tag_name: 'v4.7', draft: false, prerelease: false, assets: [apk('4.7')] };
    const a1 = await open();
    check('the app 4.6.0 opened, 4.7 released: "🆕 Có bản cập nhật mới!" (4.7, 4.6.0, everything kept), Để sau / ⬇️ Cập nhật; 🆕 on the menu; v4.6.0 there',
      /Có bản cập nhật mới/.test(a1.dlg) && /4\.7/.test(a1.dlg) && /4\.6\.0/.test(a1.dlg) && /giữ nguyên/.test(a1.dlg) && a1.btns === 'Để sau,⬇️ Cập nhật' && a1.upd === '🆕 Cập nhật' && a1.menu === 'v4.6.0', JSON.stringify(a1));
    await ap.click('#dlgBtns .btn.green'); await ap.waitForTimeout(150);
    const prog = await ap.evaluate(() => ({ t: document.getElementById('dlgTitle').textContent, started: window.__log.started }));
    await ap.waitForTimeout(1800);
    const fin = await ap.evaluate(() => ({ installed: window.__log.installed, closed: document.getElementById('dialog').classList.contains('hidden'), toast: document.getElementById('toast').textContent }));
    check('...⬇️ Cập nhật: the APK of 4.7 downloaded in the app (a bar while it comes), then handed to the installer', /Đang tải bản 4\.7/.test(prog.t) && prog.started &&
      prog.started[0] === apk('4.7').browser_download_url && prog.started[1] === 'BallgamesPhysics-4.7.apk' && fin.installed && fin.closed && /cài bản mới/.test(fin.toast), JSON.stringify(prog) + ' ' + JSON.stringify(fin));
    const a2 = await open();
    await ap.click('#dlgBtns button:nth-child(1)'); await ap.waitForTimeout(150);
    const later = await ap.evaluate(() => document.getElementById('dialog').classList.contains('hidden'));
    await ap.evaluate(() => document.getElementById('updBtn').click()); await ap.waitForTimeout(150); // (it pulses: never "stable" for a real click)
    const again = await ap.evaluate(() => document.getElementById('dlgTitle').textContent);
    await ap.click('#dlgBtns button:nth-child(1)'); await ap.waitForTimeout(100);
    check('...Để sau: gone, the 🆕 button on the menu offers it again', /cập nhật/.test(a2.dlg) && later && /Có bản cập nhật mới/.test(again), again);
    const a3 = await open({ noDl: true });
    await ap.click('#dlgBtns .btn.green'); await ap.waitForTimeout(150);
    const br = await ap.evaluate(() => [window.__log.opened, document.getElementById('toast').textContent]);
    check('...an app that cannot download it itself: the browser downloads it', br[0] === apk('4.7').browser_download_url && /Trình duyệt/.test(br[1]), br.join(' · '));
    const a4 = await open({ ver: '4.7' });
    check('the app already 4.7: nothing asked, no 🆕', !a4.dlg && !a4.upd && a4.menu === 'v4.7', JSON.stringify(a4));
    await ap.evaluate(() => { document.querySelector('#menu [data-act="settings"]').click(); }); await ap.waitForTimeout(150);
    await ap.click('#updCheck'); await ap.waitForTimeout(600);
    const t4 = await ap.evaluate(() => document.getElementById('toast').textContent);
    check('...⚙️ Cài đặt → 🔄 Kiểm tra cập nhật: "you have the newest"', /mới nhất \(4\.7\)/.test(t4), t4);
    await ap.evaluate(() => document.querySelector('#settings .stickyBar [data-act="back"]').click());
    rel = { tag_name: 'v4.10.0', assets: [apk('4.10.0')] };
    const a5 = await open({ ver: '4.9.2' });
    rel = { tag_name: 'v4.8', assets: [] };
    const a6 = await open();
    rel = null;
    const a7 = await open();
    check('...4.10.0 is newer than 4.9.2 (by numbers, not letters); a release whose APK is not up yet, or no Internet: nothing asked', /4\.10\.0/.test(a5.dlg) && !a6.dlg && !a6.upd && !a7.dlg && !a7.upd && asked >= 6,
      [a5.dlg.slice(0, 40), a6.dlg, a7.dlg, asked].join(' · '));
    check('...no page errors in the app', !aerrs.length, aerrs.slice(0, 2).join(' || '));
    await actx.close();
  }

  check('no page errors', !errs.length, errs.slice(0, 3).join(' || '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
