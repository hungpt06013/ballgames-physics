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
    for (const pid of [0, 2]) for (const dx of [20, 45, 60, 70]) {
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
    check('one press scoops a ball lying 20-70 px in front up off the floor (> 150 px), both sides', lifted === tries, res.join(' '));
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
    check('online: the state sent keeps how long each has stood still and how far down he is', sent.players.every((q, k) => q.idleT === w.players[k].idleT && q.crouch === w.players[k].crouch) && N.VERSION === 9, 'version ' + N.VERSION);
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
    check('scores within about 30 s (half the time under ~20 s) - it used to take up to 80 s', late.every(t => t < 35) && med < 25, times.map(t => t.toFixed(1)).join(' '));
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
      const rt = (g, s, b, sh, o, res, mg, mins, total, against, n, on, oppOn, terr) => __api.rate({ goals: g, saves: s, blocks: b, shots: sh, touches: 30, own: o }, res, mg, { mins, total, against, n, on, oppOn, terr });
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
        neutral: rt(4, 3, 1, 8, 0, 1, 1, 3, 9, 4, 2)
      };
    });
    check('losing 6-17 with 4 goals, 3 saves and 2 own goals: 4.0-5.0 however long the match', r.user.every(x => x >= 4 && x <= 5) && r.user4 >= 4 && r.user4 <= 5, r.user.join(' / ') + ' (2 vs 2: ' + r.user4 + ')');
    check('...a clear 10-1 winner who scored 9: 8.5-9.5; a close match: about 6 (5.5-7); a draw: about 6', r.winner >= 8.5 && r.winner <= 9.5 && r.close[0] >= 5.5 && r.close[0] <= 7.2 && r.close[1] >= 5.3 && r.close[1] <= 6.5 && Math.abs(r.draw - 6.2) < 0.5, r.winner + ' / ' + r.close.join(', ') + ' / ' + r.draw);
    check('...the same match played five times as long (five times everything): about the same rating', Math.abs(r.long[0] - r.long[1]) < 0.6, r.long.join(' vs '));
    check('...losing 5-6 having dominated (36 shots on target to 15, 83% in their half): at least 6.5 and above the winner (who is still 6 or more)',
      r.dom.every(([p1, bot]) => bot >= 6.5 && bot > p1 && p1 >= 6), r.dom.map(x => 'P1 ' + x[0] + ' / bot ' + x[1]).join(' · '));
    check('...without the shots and territory (no such stats): still a rating', r.neutral >= 5.5 && r.neutral <= 7.5, String(r.neutral));
  }
  {
    // a match ends: ratings shown (from the match's length), the highlights: no bottom caption, ↺ Xem lại in the middle
    const r = await page.evaluate(() => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p4', maps: ['soccer'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 600 && __game.state !== 'over'; i++) __api.step(1 / 60);
      const txt = document.querySelector('#resultStats') ? document.querySelector('#resultStats').textContent : '';
      const ts = __game.ts, m0 = __api.rateMatch(0), m1 = __api.rateMatch(1), tt = ts.terr[0] + ts.terr[1];
      const fed = m0.on === ts.on[0] + ts.on[1] && m0.oppOn === ts.on[2] + ts.on[3] && m1.on === m0.oppOn && m1.oppOn === m0.on &&
        Math.abs(m0.terr - ts.terr[0] / tt) < 1e-9 && Math.abs(m0.terr + m1.terr - 1) < 1e-9;
      return { over: __game.state === 'over', nan: /NaN/.test(txt), ratings: (txt.match(/\d,\d/g) || []).slice(0, 4), fed, m0: JSON.stringify(m0) };
    });
    check('end of the match: the ratings shown (no NaN)', r.over && !r.nan && r.ratings.length >= 2, r.ratings.join(' '));
    check('...the rating is given both sides\' shots on target and the territory (v4.6.1)', r.fed, r.m0);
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
    check('...no caption under the picture (name · kind of goal; the MVP stays in the top bar)', !cap.length && texts.some(t => /MVP/.test(t)), cap.slice(0, 3).join(' | '));
    await page.evaluate(() => __api.toMenu());
  }
  {
    // standing still in a match: down on bent knees, kept in the highlights
    const r = await page.evaluate(() => {
      __api.startMatch({ mode: 'bot', level: 'hard', fmt: 'p1', maps: ['soccer'], mods: false, items: false, weather: false });
      let maxC = 0, k = 0;
      while (__game.state !== 'play' && k++ < 400) __api.step(1 / 60);
      __game.world.players.forEach(p => { if (p.team === __game.me) p.idleT = 11; }); // (he has not pressed for 11 s)
      for (let i = 0; i < 60 * 120 && __game.state !== 'over'; i++) { __api.step(1 / 60); maxC = Math.max(maxC, ...__game.world.players.map(p => p.crouch)); }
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

  check('no page errors', !errs.length, errs.slice(0, 3).join(' || '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
