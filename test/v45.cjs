// v4.5: volleyball served lower, the first touch on your own side bumps the ball up higher; every round starts
// mirror-symmetric; custom sports with many objects no longer lag (same results, faster); favourite matches; derbies;
// a score effect for every ball skin; your own sounds (recorded or uploaded, cut to a time limit).
const { chromium } = require('playwright');
const path = require('path');
const crypto = require('crypto');
const E = require('../www/engine.js');
(async () => {
  let fails = 0, n = 0;
  const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
  const W = E.W, S = E.DEFAULT_SETTINGS;

  console.log('--- volleyball ---');
  {
    const w = E.createWorld('volley', S, 3, {});
    E.resetRound(w, 0);
    const b = w.balls[0];
    check('the serve starts lower (ball 400 px above the ground, was 735)', b.y === 380 && E.GROUND - b.y === 400 && E.MAP_BY_ID.volley.serveY === 380, 'y ' + b.y);
    check('...a custom volleyball sport can set it from 220 to 760 px above the ground', E.LIMITS.serveY[0] === 20 && E.LIMITS.serveY[1] === 560);
    // the ball dropped on a standing player's head, touched last by an opponent (it came over the net) or a team-mate
    const drop = (map, pid, lastTeam) => {
      const w = E.createWorld(map, S, 3, {}); w.events = [];
      E.resetRound(w, 0);
      const p = w.players[pid], b = w.balls[0];
      for (let i = 0; i < 60; i++) { b.x = b.prevX = 800; b.y = b.prevY = -2000; b.vx = b.vy = 0; E.stepPlayers(w, [false, false, false, false]); }
      b.x = b.prevX = p.x + (p.team ? -6 : 6); b.y = b.prevY = p.y - 320; b.vx = 0; b.vy = 250;
      b.lastTeam = lastTeam; b.lastPid = lastTeam === p.team ? pid ^ 1 : (pid + 2) % 4;
      for (let i = 0; i < 240; i++) { E.stepPlayers(w, [false, false, false, false]); if (b.lastPid === pid) return b.vy; }
      return NaN;
    };
    for (const pid of [0, 2]) {
      const t = pid >> 1, opp = drop('volley', pid, 1 - t), mate = drop('volley', pid, t);
      check('first touch on your own side after the ball came over: bounces up 1.2x as fast (' + (t ? 'right' : 'left') + ')',
        opp < 0 && mate < 0 && Math.abs(opp / mate - 1.2) < 0.01, 'vy ' + opp.toFixed(1) + ' vs ' + mate.toFixed(1) + ' after a team-mate');
    }
    const so = drop('soccer', 0, 1), sm = drop('soccer', 0, 0);
    check('...only in volleyball (soccer: the same bounce)', so === sm, so.toFixed(1) + ' / ' + sm.toFixed(1));
  }

  console.log('--- the start of a round: mirror-symmetric ---');
  for (const m of E.MAPS) {
    let worst = 0;
    for (const mode of ['none', 'same']) {
      const w = E.createWorld(m.id, S, 7, {}); w.events = null;
      E.resetRound(w, -1);
      for (let i = 0; i < 120 * 4; i++) {
        const pr = mode === 'same' ? (i % 90) < 14 && i > 30 : false;
        const s = E.step(w, pr, pr), b = w.balls[0];
        if (b.lastTeam >= 0 || s >= 0) break;
        for (const [a, c] of [[0, 2], [1, 3]]) {
          const p = w.players[a], q = w.players[c];
          worst = Math.max(worst, Math.abs(p.x - (W - q.x)), Math.abs(p.y - q.y), Math.abs(p.a + q.a));
        }
      }
    }
    check(m.id + ': the right side leans the mirror way of the left (nobody pressing / both pressing together)', worst < 1e-6, 'off by ' + worst.toExponential(1));
  }

  console.log('--- custom sports with many objects: same results, less work ---');
  {
    const objs = k => {
      const out = [], mv = ['none', 'updown', 'leftright', 'spin'];
      for (let i = 0; i < k; i++) out.push({ k: i % 3 === 2 ? 'round' : 'bar', x: 260 + (i % 6) * 95, y: 330 + (i % 4) * 90, len: 160 + (i % 3) * 40, r: i % 3 === 2 ? 30 : 12,
        ang: (i * 37) % 90 - 45, mv: mv[i % 4], amp: 70, spd: 0.8 + (i % 3) * 0.3, mir: i % 5 !== 4, pb: i % 4 === 1, pe: 0.9, e: 0.7 });
      return out;
    };
    // the end of 30 s of a hard bot against random presses on 12 objects (moving, spinning, mirrored), with the
    // engine before the speed-ups (the bounding boxes, the moving objects alone updated). (v4.6: soccer and basket changed
    // with the new rules - no jumps in mid-air, the ball on the floor scooped up, no inbounds; with those rules put back
    // as in v4.5 the v4.6 engine gives the v4.5 numbers exactly: soccer '6d8c0164b9:2-0', basket 'afd03217d8:0-0')
    // (v5.0.1: updated for Bot simFast lookahead optimization + player-player kick-launch collision separation)
    const GOLD = { soccer: '55773acfbc:0-0', basket: '8a65337b77:0-0', volley: '45d5b4d61a:0-0', football: 'a34d735368:0-0' };
    for (const base of Object.keys(GOLD)) {
      E.registerMap(E.normMap({ id: 'c_g' + base, base, name: 'x', objs: objs(12) }).def);
      const w = E.createWorld('c_g' + base, S, 5, {}); w.events = [];
      let r = 77; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
      const a = new E.Bot(0, 'hard', 1), score = [0, 0];
      let pr = false, t0 = Date.now();
      for (let i = 0; i < 120 * 30; i++) {
        if (i % 15 === 0) pr = rnd() < 0.4;
        const s = E.step(w, a.update(w), [pr]);
        w.events.length = 0;
        if (s >= 0) { score[s]++; E.resetRound(w, 1 - s); }
      }
      const st = JSON.stringify([w.players.map(p => [p.x, p.y, p.vx, p.vy, p.a, p.w, p.leg]), w.balls.map(b => [b.x, b.y, b.vx, b.vy, b.spin]), score]);
      const h = crypto.createHash('md5').update(st).digest('hex').slice(0, 10) + ':' + score.join('-');
      check(base + ' + 12 objects: exactly the same match as before', h === GOLD[base], h + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
    }
    const A = E.buildArena('c_gsoccer', S, {});
    check('...every wall / object has a bounding box around it (with its thickness)', A.segs.every(s => s.bx0 <= Math.min(s.x1, s.x2) - s.r && s.bx1 >= Math.max(s.x1, s.x2) + s.r &&
      s.by0 <= Math.min(s.y1, s.y2) - s.r && s.by1 >= Math.max(s.y1, s.y2) + s.r), A.segs.length + ' segments');
  }

  // ------------------------------------------------------------------ in the game
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await ctx.grantPermissions(['microphone']);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(400);
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs') || '{}'); p.hlAsked = true; p.askDress = false; p.hlMode = 'none'; p.replay = false; localStorage.setItem('bgp_prefs', JSON.stringify(p)); });
  await page.reload(); await page.waitForTimeout(400);
  await page.evaluate(() => { const b = document.querySelector('#firstRun:not(.hidden) [data-act="skipTutorial"]'); if (b) b.click(); });
  const txt = sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
  const playOne = () => page.evaluate(() => {
    __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p1', maps: ['soccer'], mods: false, items: false, weather: false });
    for (let i = 0; i < 60 * 120 && __game.state !== 'over'; i++) __api.step(1 / 60);
    return __game.state;
  });

  console.log('--- favourite matches ---');
  {
    await playOne(); await page.waitForTimeout(300);
    check('the end of a match: "☆ Thêm vào yêu thích"', (await txt('[data-act="favOver"]')) === '☆ Thêm vào yêu thích');
    await page.click('[data-act="favOver"]'); await page.waitForTimeout(200);
    check('...asks whether to keep its highlight too', /Lưu luôn highlight/.test(await txt('#dlgBody')), await txt('#dlgTitle'));
    await page.click('#dlgBtns .btn.green'); await page.waitForTimeout(800);
    const rec = await page.evaluate(() => BGHL.history()[0]);
    check('...yes: a favourite, its highlight kept and pinned (never deleted on its own)', rec.fav === true && rec.hl && rec.hl.pin === true && rec.hl.clips > 0, JSON.stringify(rec.hl));
    check('...the button now says "⭐ Trận yêu thích"', (await txt('[data-act="favOver"]')) === '⭐ Trận yêu thích');
    await playOne(); await page.waitForTimeout(300); await playOne(); await page.waitForTimeout(500);
    const k = await page.evaluate(() => [BGHL.history().length, BGHL.withHL().length, BGHL.loose().length]);
    check('2 more matches (highlights: none kept): the favourite\'s highlight is still there, not counted as a loose one', k.join() === '3,1,0', k.join());
    await page.evaluate(() => { __api.toMenu(); document.querySelector('[data-act="history"]').click(); }); await page.waitForTimeout(300);
    check('history: a star on every match, a tab "⭐ Trận yêu thích (1)"', (await page.evaluate(() => [...document.querySelectorAll('.hstar')].map(b => b.textContent).join(''))) === '☆☆⭐' &&
      (await txt('#hTabFav')) === '⭐ Trận yêu thích (1)');
    await page.click('#hTab [data-v="fav"]'); await page.waitForTimeout(200);
    check('...the tab lists the favourite alone, "📌 giữ lại"', (await page.evaluate(() => document.querySelectorAll('.hcard').length)) === 1 && /📌 giữ lại/.test(await txt('.hcard')));
    await page.click('#hTab [data-v=""]'); await page.waitForTimeout(100);
    await page.click('.hcard:nth-child(2) .hstar'); await page.waitForTimeout(200);
    check('...the star of a match without a highlight: a favourite at once', (await page.evaluate(() => BGHL.favs().length)) === 2, await txt('#toast'));
    await page.click('#hTab [data-v="fav"]'); await page.waitForTimeout(100);
    const pi = await page.evaluate(() => [...document.querySelectorAll('.hcard')].findIndex(c => c.textContent.includes('📌')));
    await page.click('.hcard:nth-child(' + (pi + 1) + ') .hstar'); await page.waitForTimeout(200);
    check('...taking the kept one off asks first', (await txt('#dlgTitle')) === 'Bỏ khỏi trận yêu thích?');
    await page.click('#dlgBtns .btn.red'); await page.waitForTimeout(500);
    const k2 = await page.evaluate(() => [BGHL.favs().length, BGHL.withHL().length]);
    check('...its highlight deleted with it (highlights: none kept)', k2.join() === '1,0', k2.join());
    await page.evaluate(() => { localStorage.removeItem('bgp_history'); __api.toMenu(); });
  }

  console.log('--- derby ---');
  {
    await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs')); p.slots2 = ['b', 'b']; p.slotLv2 = ['hard', 'easy']; p.fmtType = 'p'; p.fmtPoints = 2; p.maps = ['soccer']; localStorage.setItem('bgp_prefs', JSON.stringify(p)); });
    await page.reload(); await page.waitForTimeout(400);
    await page.click('[data-act="derby"]'); await page.waitForTimeout(200);
    await page.click('#dNew'); await page.waitForTimeout(200);
    const ins = await page.$$('#dlgBody input');
    await ins[0].fill('Kinh điển'); await ins[1].fill('Nam'); await ins[2].fill('Hùng'); await ins[3].fill('3'); await ins[4].fill('1'); await ins[5].fill('2');
    await page.click('#dlgBtns .btn.green'); await page.waitForTimeout(200);
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem('bgp_derbies')));
    check('a new derby: its name, the 2 players, their wins / draws before it', d.length === 1 && d[0].name === 'Kinh điển' && d[0].a === 'Nam' && d[0].b === 'Hùng' &&
      JSON.stringify(d[0].prior) === JSON.stringify({ a: 3, d: 1, b: 2 }), JSON.stringify(d[0]));
    await page.click('.dcard .hacts .chip'); await page.waitForTimeout(200);
    check('"▶ Đá derby": asks who plays on the left', /Nam/.test(await txt('#dlgBtns')) && /Hùng/.test(await txt('#dlgBtns')), await txt('#dlgTitle'));
    await page.click('#dlgBtns button:nth-child(2)'); await page.waitForTimeout(200);
    check('...the match setup: the derby picked, Hùng on the left, the record so far', /Hùng \(bên trái\)/.test(await txt('#derbyInfo')) && /Nam 3 – 1 – 2 Hùng/.test(await txt('#derbyInfo')), await txt('#derbyInfo'));
    check('...a row "Không có" + one button per derby', await page.evaluate(() => [...document.querySelectorAll('#rowDerby button')].map(b => b.textContent).join('|')).then(s => /Không có/.test(s) && /Kinh điển/.test(s)));
    const res = [];
    for (let k = 0; k < 2; k++) {
      if (k === 0) await page.click('[data-act="start"]'); else await page.click('#overMain');
      await page.waitForTimeout(100);
      const sc = await page.evaluate(() => { for (let i = 0; i < 60 * 300 && __game.state !== 'over'; i++) __api.step(1 / 60); return __game.score.join('-'); });
      await page.waitForTimeout(300);
      res.push([sc, await txt('#resultText'), await txt('#resultDerby')]);
    }
    const h = await page.evaluate(() => BGHL.history().map(r => [r.names.slice(0, 2).join(','), r.derby && r.derby.name]));
    check('2 matches: each saved into the derby, with the names of its players', h.length === 2 && h.every(x => x[0] === 'Hùng,Nam' && x[1] === 'Kinh điển'), JSON.stringify(h));
    const dd = await page.evaluate(() => JSON.parse(localStorage.getItem('bgp_derbies'))[0]);
    const cnt = w => dd.matches.filter(m => m.w === w).length;
    const tot = 'Nam ' + (3 + cnt('a')) + ' – ' + (1 + cnt('d')) + ' – ' + (2 + cnt('b')) + ' Hùng';
    check('...the derby keeps both matches (the score from Nam\'s side, who won, Hùng on the left)', dd.matches.length === 2 && dd.matches.every(m => m.aLeft === false &&
      m.w === (m.s[0] > m.s[1] ? 'a' : m.s[0] < m.s[1] ? 'b' : 'd')), JSON.stringify(dd.matches.map(m => [m.s.join('-'), m.w])));
    check('...the end screen shows the derby\'s record after the match', res[1][2].indexOf(tot) >= 0, res.map(x => x[0] + ' ' + x[2]).join(' / '));
    await page.evaluate(() => __api.toMenu()); await page.waitForTimeout(100);
    await page.click('[data-act="derby"]'); await page.waitForTimeout(200);
    if (!/Top 5/.test(await txt('.dcard'))) { await page.click('.dcard .hmain'); await page.waitForTimeout(200); } // (open it, if it is not open)
    const card = await page.evaluate(() => document.querySelector('.dcard').innerText);
    check('the derby card: top 5 biggest wins of each player, the list of its matches', /Top 5 trận thắng đậm nhất của Nam/.test(card) && /Top 5 trận thắng đậm nhất của Hùng/.test(card) &&
      /Các trận của derby/.test(card) && (card.match(/Hùng bên trái/g) || []).length === 2, card.replace(/\n/g, ' | ').slice(0, 160));
    // the order of the top 5: the biggest margin first, then more goals, then the newest
    const top = await page.evaluate(() => {
      const ms = [[5, 0], [3, 0], [6, 1], [2, 1], [4, 1], [9, 6], [1, 2], [3, 0], [0, 4]].map((s, i) => ({ s: s, date: 1e12 + i * 1000, w: s[0] > s[1] ? 'a' : s[0] < s[1] ? 'b' : 'd' }));
      const d = { id: 'T', a: 'Nam', b: 'Hùng', matches: ms }, f = side => __api.derbyTop(d, side).map(m => m.s.join('-') + '@' + (m.date - 1e12) / 1000).join(' ');
      return [f('a'), f('b')];
    });
    check('...top 5: the biggest win first (then more goals, then the newest)', top[0] === '6-1@2 5-0@0 9-6@5 4-1@4 3-0@7' && top[1] === '0-4@8 1-2@6', top.join(' | '));
    await page.evaluate(() => { localStorage.removeItem('bgp_history'); localStorage.removeItem('bgp_derbies'); });
  }

  console.log('--- score effects of the ball skins ---');
  {
    await page.reload(); await page.waitForTimeout(400);
    const want = { smiley: 'smiley', tennis: 'tennis', watermelon: 'watermelon:gone', orange: 'orange:gone', rainbow: 'rainbow', eight: 'eight', donut: 'donut',
      snow: 'snow:snow', fire: 'fire:char', eye: 'eye:googly', planet: 'planet', disco: 'disco', gold: 'gold:gold' };
    const got = {};
    for (const sk of Object.keys(want)) {
      got[sk] = await page.evaluate(sk => {
        BGMeta.D.ball = sk;
        __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
        for (let i = 0; i < 60 * 120 && __game.state !== 'scored'; i++) __api.step(1 / 60);
        const f = __game.skinFx; if (!f) return 'none';
        const losers = f.pl.filter(x => x), kind = f.kind + (losers.length ? ':' + losers[0] : '');
        for (let i = 0; i < 60; i++) __api.step(1 / 60);
        __api.render(0);
        return kind + '|' + __game.parts.length;
      }, sk);
    }
    const bad = Object.keys(want).filter(k => got[k].split('|')[0] !== want[k] || !(+got[k].split('|')[1] > 0));
    check('every skin: its own effect when a goal is scored (the losers: seeds, juice, snowmen, charred, googly eyes, gilded)', !bad.length, bad.map(k => k + '=' + got[k]).join(' ') || Object.keys(got).length + ' skins');
    const snow = await page.evaluate(() => { BGMeta.D.ball = 'snow'; __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 120 && __game.state !== 'scored'; i++) __api.step(1 / 60); return __game.skinFx.pl.filter(x => x === 'snow').length; });
    check('...snow: 1 or 2 of the losers turn into snowmen', snow >= 1 && snow <= 2, snow + ' snowmen');
    const off = await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('bgp_prefs')); p.skinFx = false; localStorage.setItem('bgp_prefs', JSON.stringify(p));
      return true;
    });
    await page.reload(); await page.waitForTimeout(400);
    const offR = await page.evaluate(() => { BGMeta.D.ball = 'gold'; __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: ['soccer'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 120 && __game.state !== 'scored'; i++) __api.step(1 / 60); return [__game.state, __game.skinFx ? 'fx' : 'none'].join(' '); });
    check('...switched off in the settings: no effect', off && offR === 'scored none', offR);
    await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs')); p.skinFx = true; localStorage.setItem('bgp_prefs', JSON.stringify(p)); BGMeta.D.ball = 'classic'; __api.toMenu(); });
    check('...on by default', await page.evaluate(() => !!document.getElementById('tgSkinFx')));
  }

  console.log('--- your own sounds ---');
  {
    await page.reload(); await page.waitForTimeout(500);
    await page.click('[data-act="settings"]'); await page.waitForTimeout(300);
    // (v4.6.1: one row - the sound picked from a list - instead of a row for each)
    const pickOwn = name => page.evaluate(n => { const s = document.querySelector('#ownSounds select'); s.value = n; s.dispatchEvent(new Event('change')); }, name);
    check('settings: one row, the sound picked from a list of them all (kick, goal, whistle...)', (await page.evaluate(() => document.querySelectorAll('#ownSounds .own').length === 1 &&
      document.querySelectorAll('#ownSounds select option').length === 10 && document.querySelector('#ownSounds select').value === 'kick')));
    await page.click('#ownSounds .recb'); // 🎙️ record the kick (stops by itself at its limit)
    await page.waitForTimeout(3200);
    const kick = await page.evaluate(() => BGAudio.custom.kick ? BGAudio.custom.kick.dur : 0);
    check('recorded from the microphone: kept, cut to its limit (kick: 1.5 s)', kick > 0.05 && kick <= 1.5 + 1e-3, kick.toFixed(2) + ' s · ' + await txt('#toast'));
    // a 6 s file uploaded for the goal's cheer (limit 4 s)
    const fs = require('fs'), os = require('os'), wav = path.join(os.tmpdir(), 'bgp_v45_' + process.pid + '.wav');
    { const sr = 22050, len = sr * 6, buf = Buffer.alloc(44 + len * 2);
      buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
      buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
      for (let i = 0; i < len; i++) buf.writeInt16LE(i < sr / 2 ? 0 : Math.round(12000 * Math.sin(2 * Math.PI * 440 * i / sr)), 44 + i * 2);
      fs.writeFileSync(wav, buf); }
    await pickOwn('cheer');
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#ownSounds .upb')]);
    await fc.setFiles(wav); await page.waitForTimeout(1200); fs.unlinkSync(wav);
    const cheer = await page.evaluate(() => { const b = BGAudio.custom.cheer; if (!b) return null; const d = b.data; let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); return [b.dur, pk, Math.abs(d[0])]; });
    check('uploaded (6 s, the silence first): the silence cut, cut to its limit (goal: 4 s), made louder', cheer && Math.abs(cheer[0] - 4) < 0.01 && cheer[1] > 0.85 && cheer[2] < 0.2,
      cheer && cheer.map(x => x.toFixed(2)).join(' / '));
    await page.reload(); await page.waitForTimeout(800);
    const kept = await page.evaluate(() => BGAudio.ownReady.then(c => Object.keys(c).sort().join(',')));
    check('...both kept after a restart', kept === 'cheer,kick', kept);
    const en = await page.evaluate(async () => {
      const r = async () => { const b = await BGAudio.render([{ t: 0.1, fn: 'cheer', args: [] }], 5); const d = b.getChannelData(0); let e = 0; for (let i = 0; i < d.length; i++) e += d[i] * d[i]; return [e, d.length / b.sampleRate]; };
      const a = await r(), c = BGAudio.custom.cheer; delete BGAudio.custom.cheer; const s = await r(); BGAudio.custom.cheer = c; return [a, s];
    });
    check('...used in the highlight videos\' sound too (a different sound from the game\'s own)', Math.abs(en[0][0] - en[1][0]) > 1, en.map(x => x[0].toFixed(0)).join(' vs '));
    await page.click('[data-act="settings"]'); await page.waitForTimeout(300);
    const tags = await page.evaluate(() => [...document.querySelectorAll('#ownSounds .ownsum .tag')].map(t => t.textContent).join(' | '));
    check('...the line under it lists them (a tap picks one)', /Sút/.test(tags) && /cổ vũ/.test(tags), tags);
    await page.evaluate(() => [...document.querySelectorAll('#ownSounds .ownsum .tag')].find(t => /cổ vũ/.test(t.textContent)).click());
    await page.click('#ownSounds .rsb'); await page.waitForTimeout(300);
    check('"↺ Mặc định": the game\'s own sound back', (await page.evaluate(() => Object.keys(BGAudio.custom).join(','))) === 'kick');
  }
  check('no page errors', !errs.length, errs.slice(0, 3).join(' || '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
