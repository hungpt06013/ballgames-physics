// v4.6.3: the moments of the player's four highlight videos that showed no "CỨU THUA" / "SUÝT VÀO", rebuilt in the
// real game from the ball positions measured frame by frame
//  1) video 3, 3-5 s: the keeper jumps as the shot comes, presses again in the air and kicks it away. Played again
//     without only that last press he was still up there, the ball hit him anyway, and the save was lost
//  2) video 4, 1-3 s: a shot off the front corner of the crossbar dropping onto the line: no near miss
//  3) video 1, 32 s: the ball meeting a player's head and the bar together: no near miss
//  4) a near miss (off the bar), the keeper clears, the shooters win it back and score: the near miss shows in the
//     goal's clip; off the bar and straight back in: it does not
//  5) a ball rolling to a stop on the line: a near miss
//  and the rule that stays: a shot straight at a keeper standing there, kicked away, is no save
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }).catch(() => chromium.launch());
  const page = await (await browser.newContext({ viewport: { width: 800, height: 380 } })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PE ' + String(e.stack || e)));
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(500);
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs')); p.hlAsked = true; p.hlMode = 'all'; p.replay = false; p.askDress = false; localStorage.setItem('bgp_prefs', JSON.stringify(p)); });
  await page.reload(); await page.waitForTimeout(500);
  await page.evaluate(() => {
    // every scene starts from the same random numbers (the players' sway...)
    const seeded = seed => { let s = seed; Math.random = function () { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    // red (team 0, players 0 and 1) attacks the right goal, blue (team 2, 3) keeps it. o = {
    //   pl: [[x, up, vx, vy]] for the 4 players, ball: [x, y, vx, vy] shot by red's player 1 now,
    //   press: [[from, to], [from, to]...] blue's button (s after the shot), steps (1/120 s),
    //   inject: [[at, team, x, y, vx, vy]] (s after the shot: someone of that side touches the ball like that) }
    // returns the counts, the game's reasons (dbg) and, played through, the highlight's flashes
    window.__v463 = function (o) {
      const E = BGP, G = __game;
      seeded(o.seed || 463);
      __api.startMatch({ mode: '2p', fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
      __api.step(1 / 60, 110);
      const w = G.world, P = w.players, b = w.ball;
      P.forEach((p, i) => { const q = o.pl[i]; p.x = q[0]; p.y = E.GROUND - E.COM_H * p.sc - (q[1] || 0); p.vx = q[2] || 0; p.vy = q[3] || 0; p.a = p.w = 0; E.shapes(p); });
      b.x = b.prevX = o.ball[0]; b.y = b.prevY = o.ball[1]; b.vx = o.ball[2]; b.vy = o.ball[3]; b.spin = 0;
      b.touchT[0] = b.touchT[1] = -1; b.lastTeam = 0; b.lastBy[0] = 1; b.lastPid = 1; b.touchT[0] = w.time; b.lastX = b.x; b.lastKind = 'kick'; b.lastAir = false;
      if (G.cf) G.cf = new G.cf.constructor(); // (what-if replays start from this set-up)
      G.dbg = [];
      const t0 = w.time, inj = (o.inject || []).slice();
      for (let i = 0; i < (o.steps || 300) && G.state === 'play'; i++) {
        const now = w.time - t0;
        G.hold[1] = (o.press || []).some(q => now >= q[0] - 1e-9 && now < q[1] - 1e-9) ? w.time + 1 : 0;
        while (inj.length && now >= inj[0][0] - 1e-9) {
          const q = inj.shift(), pid = q[1] === 0 ? 1 : 2;
          b.x = b.prevX = q[2]; b.y = b.prevY = q[3]; b.vx = q[4]; b.vy = q[5];
          b.lastTeam = q[1]; b.lastBy[q[1]] = pid; b.lastPid = pid; b.touchT[q[1]] = w.time; b.lastKind = 'kick'; b.lastX = b.x; b.lastAir = false;
        }
        __api.step(1 / 120);
      }
      // (2 players: G.ps per side - blue is 1; the near misses per body)
      const res = { score: G.score.join('-'), saves: G.ps[1].saves, blocks: G.ps[1].blocks, misses: G.ts ? G.ts.miss.reduce((a, x) => a + x, 0) : -1,
        dbg: G.dbg.filter(d => d.r !== 'touch').map(d => d.r + (d.gap !== undefined ? '(' + d.gap + ')' : '') + '@' + (d.t - t0).toFixed(2)).join(' ') };
      G.dbg = null;
      // the match ends (a point goes on through its celebration first), the highlight is played through
      if (G.state !== 'play') { for (let i = 0; i < 1200 && G.state !== 'over' && G.state !== 'play'; i++) __api.step(1 / 60); }
      if (G.state !== 'over') { G.score = [9, 0]; __api.endMatch(); }
      const hl = G.lastHL;
      res.clips = hl ? hl.clips.map(c => c.kind + '[' + c.marks.map(m => m.kind).join('+') + ']').join(' ') : '';
      res.flash = [];
      if (hl) {
        document.querySelector('[data-act="hlWatch"]').click();
        let last = null;
        for (let i = 0; i < 60 * 90 && G.state === 'highlight'; i++) { __api.step(1 / 60); if (G.flash && G.flash !== last) { last = G.flash; res.flash.push(last.txt); } }
      }
      return res;
    };
  });
  const scene = o => page.evaluate(o => window.__v463(o), o);
  let fails = 0;
  const check = (name, ok, info) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
  const has = (r, word) => r.flash.some(f => f.indexOf(word) >= 0);
  const away = [[200], [400], [1570], [650]]; // (blue's keeper deep in his goal, everybody else far from the ball)

  console.log('--- 1) video 3: the keeper jumps, presses again in the air and kicks it away ---');
  // the shot of video 3: from (863, 693) at 1590 px/s, rising (-750), just under the bar at the goal line; the keeper
  // stands 85 px inside his goal
  const v3 = { ball: [863, 693, 1590, -750], pl: [[200], [400], [1520], [650]], steps: 240 };
  let r = await scene(Object.assign({}, v3, { press: [] }));
  check('nobody there to stop it: it goes in', r.score === '1-0', JSON.stringify(r));
  for (const [jump, kick] of [[[0.05, 0.15], 0.2], [[0.05, 0.15], 0.25], [[0.05, 0.15], 0.3], [[0.1, 0.2], 0.25], [[0.1, 0.2], 0.3]]) {
    r = await scene(Object.assign({}, v3, { press: [jump, [kick, kick + 0.25]] }));
    check('jump at ' + jump[0] + ' s, kick in the air at ' + kick + ' s: a save, "CỨU THUA!" in the highlight',
      r.score === '0-0' && r.saves === 1 && /cf-in/.test(r.dbg) && has(r, 'CỨU THUA'), JSON.stringify(r));
  }
  r = await scene(Object.assign({}, v3, { press: [[0.05, 0.35]] }));
  check('one long press (the jump and the kick together): a save, as before', r.score === '0-0' && r.saves === 1, JSON.stringify(r));

  console.log('--- the rule that stays: a ball straight at a keeper standing there, kicked away, is no save ---');
  // a low shot along the ground straight at his feet: standing there he stops it anyway
  const low = { ball: [1000, 755, 1300, 0], pl: [[200], [400], [1380], [650]], steps: 240 };
  r = await scene(Object.assign({}, low, { press: [] }));
  check('he stands still: it hits him, no save', r.score === '0-0' && r.saves === 0, JSON.stringify(r));
  let anyway = 0, wrong = [];
  for (const at of [0.1, 0.15, 0.2, 0.25]) {
    r = await scene(Object.assign({}, low, { press: [[at, at + 0.3]] }));
    if (r.saves === 0 && /anyway/.test(r.dbg)) anyway++; else if (r.saves) wrong.push(at + ': ' + JSON.stringify(r));
  }
  check('he kicks it away: no save (it would have hit him anyway) - ' + anyway + ' of 4', wrong.length === 0 && anyway >= 1, wrong.join(' | '));

  console.log('--- 2) video 4: off the front corner of the crossbar, dropping onto the line ---');
  // the ball at (1276, 504) going 1840 px/s at the bar's front corner (1435, 450)
  for (const vy of [-560, -520]) {
    r = await scene({ ball: [1276, 504, 1840, vy], pl: away, steps: 330 });
    check('off the corner (vy ' + vy + '): a near miss, "SUÝT VÀO!" in the highlight', r.score === '0-0' && r.misses === 1 && /miss\?\(0\)/.test(r.dbg) && has(r, 'SUÝT VÀO'), JSON.stringify(r));
  }
  // the keeper clears it off the line 0.3 s later: still a near miss
  r = await scene({ ball: [1276, 504, 1840, -520], pl: away, steps: 330, inject: [[0.38, 1, 1405, 720, -900, -700]] });
  check('...and the keeper clears it off the line after: still a near miss', r.score === '0-0' && r.misses === 1 && has(r, 'SUÝT VÀO'), JSON.stringify(r));

  console.log('--- 3) video 1: the ball meets a player\'s head and the bar together ---');
  // blue's keeper up in the air at the bar (thrown up, not his jump: no save), the long shot of video 1 hits his head
  // and the bar's front corner within a few steps
  let both = 0, bad = [];
  for (const [kx, up, vy] of [[1445, 120, -120], [1445, 120, -60], [1455, 120, -60], [1435, 120, 0], [1425, 120, -120]]) {
    r = await scene({ ball: [1288, 475, 1830, vy], pl: [[200], [400], [kx, up], [650]], steps: 300 });
    if (r.score === '0-0' && r.misses === 1 && /miss\?\(0\)/.test(r.dbg) && has(r, 'SUÝT VÀO')) both++; else bad.push(JSON.stringify(r));
  }
  check('head and bar together: a near miss each time (' + both + ' of 5)', both === 5, bad.slice(0, 2).join(' | '));

  console.log('--- 4) a near miss, then a goal of the same side ---');
  // off the corner, the keeper clears it (0.4 s), red wins it back and scores (1.2 s): two chances, both shown
  r = await scene({ ball: [1276, 504, 1840, -520], pl: away, steps: 420, inject: [[0.4, 1, 1405, 700, -1100, -600], [1.2, 0, 1000, 600, 1500, -150]] });
  check('bar, keeper clears, won back, goal: the goal\'s clip shows "SUÝT VÀO!" then "VÀO"', r.score === '1-0' && /goal\[miss\+goal\]/.test(r.clips) && has(r, 'SUÝT VÀO'), JSON.stringify(r));
  // off the corner and red knocks the rebound straight in, blue never touching it: one attack, no near miss shown
  r = await scene({ ball: [1276, 504, 1840, -520], pl: away, steps: 420, inject: [[0.6, 0, 1300, 650, 1500, -100]] });
  check('bar, then the rebound knocked in (blue never touched it): no "SUÝT VÀO!"', r.score === '1-0' && !/miss/.test(r.clips) && !has(r, 'SUÝT VÀO'), JSON.stringify(r));

  console.log('--- 5) a ball rolling to a stop on the line ---');
  // dropped just in front of the line, creeping forward: it stops on the line (not over it)
  r = await scene({ ball: [1390, 520, 22, 450], pl: away, steps: 330 });
  // (still creeping when the 2 s look ends: filed at the end of the match)
  check('stops on the line: a near miss', r.score === '0-0' && /miss\?\(1\.\d+\)/.test(r.dbg) && /miss\[miss\]/.test(r.clips) && has(r, 'SUÝT VÀO'), JSON.stringify(r));
  r = await scene({ ball: [1330, 520, 22, 450], pl: away, steps: 330 });
  check('stops well short of the line: no near miss', r.score === '0-0' && !/miss/.test(r.dbg + r.clips), JSON.stringify(r));

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'all passed');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
