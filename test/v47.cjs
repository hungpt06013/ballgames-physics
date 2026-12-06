// v4.7: the ball skins on every sport's ball (basketball, American football, volleyball, the bomb, the giant ball),
// each with the same score effect as on the football; two new balls: glass (the side that conceded shatters into
// pieces of glass) and wood (it is turned to wood)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  let fails = 0, n = 0;
  const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }).catch(() => chromium.launch());
  const page = await (await browser.newContext({ viewport: { width: 960, height: 460 } })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e.stack || e)));
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('bgp_prefs')); p.hlAsked = true; p.hlMode = 'all'; p.replay = false; p.askDress = false; localStorage.setItem('bgp_prefs', JSON.stringify(p));
    const D = BGMeta.D; BGMeta.SHOP.ball.forEach(it => { D.owned.ball[it.id] = 1; }); D.tutorialDone = true; BGMeta.save();
  });
  await page.reload(); await page.waitForTimeout(500);
  const SKINS = await page.evaluate(() => BGMeta.SHOP.ball.map(it => it.id).filter(id => id !== 'classic'));
  const TYPES = ['soccer', 'basket', 'football', 'volley', 'beach', 'bomb'];

  console.log('--- the shop: the glass ball and the wooden one ---');
  {
    const s = await page.evaluate(() => ['wood', 'glass'].map(id => { const it = BGMeta.find('ball', id); return it ? it.name + ' ' + it.icon + ' ' + it.price : '-'; }));
    check('🪵 Bóng gỗ (110 coins) and 🔮 Bóng thủy tinh (180 coins), 15 skins in all', s[0] === 'Bóng gỗ 🪵 110' && s[1] === 'Bóng thủy tinh 🔮 180' && SKINS.length === 15, s.join(' · '));
  }

  console.log('--- every skin on every sport\'s ball ---');
  {
    // each ball drawn alone (R 30, turned a little) and read back: how many of its pixels differ from another one
    const r = await page.evaluate(([SKINS, TYPES]) => {
      const draw = (type, skin) => {
        const cv = document.createElement('canvas'); cv.width = 120; cv.height = 120; const c = cv.getContext('2d');
        c.fillStyle = '#4fae48'; c.fillRect(0, 0, 120, 120);
        BGDraw.ball(c, { x: 60, y: 66, ang: 0.3 }, type, 30, { skin: skin, t: 0, fuse: -1, col: '#ff7a3d' });
        return c.getImageData(0, 0, 120, 120).data;
      };
      const diff = (a, b) => { let k = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) k++; return k; };
      const img = {}, out = { bad: [], same: [], sameSport: [], errors: [] };
      for (const t of TYPES) for (const s of ['classic'].concat(SKINS)) try { img[t + ':' + s] = draw(t, s); } catch (e) { out.errors.push(t + ':' + s + ' ' + e); }
      // the skin shows: each skinned ball far from the plain one of its sport
      for (const t of TYPES) for (const s of SKINS) { const d = diff(img[t + ':' + s], img[t + ':classic']); if (d < 500) out.bad.push(t + ':' + s + '=' + d); }
      // the skins tell apart on one sport's ball
      for (const t of TYPES) for (let i = 0; i < SKINS.length; i++) for (let j = i + 1; j < SKINS.length; j++) { const d = diff(img[t + ':' + SKINS[i]], img[t + ':' + SKINS[j]]); if (d < 300) out.same.push(t + ':' + SKINS[i] + '~' + SKINS[j] + '=' + d); }
      // and one skin on two sports' balls tells the sports apart (their seams, panels, wedges, laces, fuse)
      for (const s of SKINS) for (let i = 0; i < TYPES.length; i++) for (let j = i + 1; j < TYPES.length; j++) { const d = diff(img[TYPES[i] + ':' + s], img[TYPES[j] + ':' + s]); if (d < 150) out.sameSport.push(s + ':' + TYPES[i] + '~' + TYPES[j] + '=' + d); }
      // a custom sport's one-colour ball keeps its colour whatever the skin
      out.plain = diff(draw('plain', 'gold'), draw('plain', 'classic')) + diff(draw('plain', 'glass'), draw('plain', 'classic'));
      out.skinnable = TYPES.every(t => BGDraw.skinnable(t)) && !BGDraw.skinnable('plain');
      return out;
    }, [SKINS, TYPES]);
    check('every skin drawn on every sport\'s ball, without an error (' + SKINS.length + ' skins x ' + TYPES.length + ' balls)', !r.errors.length, r.errors.slice(0, 3).join(' | '));
    check('...the skin shows on each of them (far from the sport\'s own ball)', !r.bad.length, r.bad.join(' '));
    check('...on one sport\'s ball every skin looks its own', !r.same.length, r.same.slice(0, 6).join(' '));
    check('...and in one skin every sport\'s ball still looks its own (seams, panels, wedges and cap, laces, fuse)', !r.sameSport.length, r.sameSport.slice(0, 6).join(' '));
    check('...a custom sport\'s one-colour ball: no skin', r.plain === 0 && r.skinnable, 'differs by ' + r.plain + ' px');
  }

  console.log('--- the score effect on every sport ---');
  {
    const want = { smiley: '', tennis: '', watermelon: 'gone', orange: 'gone', rainbow: '', eight: '', donut: '', snow: 'snow', fire: 'char', eye: 'googly', planet: '', disco: '', gold: 'gold',
      glass: 'gone', wood: 'wood' };
    const maps = ['soccer', 'basket', 'football', 'volley', 'moon', 'ice', 'giant', 'bomb'];
    const got = await page.evaluate(([maps, SKINS]) => {
      const out = {};
      for (const map of maps) for (const sk of SKINS) {
        BGMeta.D.ball = sk;
        __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: [map], mods: false, items: false, weather: false });
        for (let i = 0; i < 60 * 240 && __game.state !== 'scored'; i++) __api.step(1 / 60);
        const f = __game.skinFx;
        if (!f) { out[map + ':' + sk] = 'none ' + __game.state; continue; }
        const st = [...new Set(f.pl.filter(x => x))].join('+');
        for (let i = 0; i < 30; i++) __api.step(1 / 60);
        __api.render(1 / 60);
        out[map + ':' + sk] = f.kind + ':' + st + ':' + __game.parts.length;
      }
      __api.toMenu(); BGMeta.D.ball = 'classic';
      return out;
    }, [maps, SKINS]);
    const bad = Object.keys(got).filter(k => { const [map, sk] = k.split(':'), [kind, st, parts] = got[k].split(':'); return kind !== sk || st !== want[sk] || !(+parts > 0); });
    check('every skin sets off its own effect on every sport (' + maps.length + ' sports x ' + SKINS.length + ' skins): balloons, seeds, juice, snowmen, charred, googly eyes, gilded, glass, wood...',
      !bad.length, bad.slice(0, 8).map(k => k + '=' + got[k]).join(' ') || Object.keys(got).length + ' points');
  }

  console.log('--- glass: the side that conceded shatters ---');
  {
    const r = await page.evaluate(() => {
      let snd = 0; const f0 = BGAudio.shatter; BGAudio.shatter = function () { snd++; return f0.apply(this, arguments); };
      BGMeta.D.ball = 'glass';
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: ['basket'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 240 && __game.state !== 'scored'; i++) __api.step(1 / 60);
      const f = __game.skinFx, gone = f.pl.filter(x => x === 'gone').length, shards = __game.parts.filter(p => p.kind === 'shard').length;
      const shine = __game.parts.filter(p => p.kind === 'shine').length;
      // the names over the players: none over the two who are gone (counted against the same moment with nobody gone)
      const names = () => { const ctx = document.getElementById('c').getContext('2d'), f0 = ctx.fillText, nm = __game.looks.p[0].name; let k = 0;
        ctx.fillText = function (t) { if (String(t) === nm || String(t) === __game.looks.p[2].name) k++; return f0.apply(this, arguments); }; __api.render(0); ctx.fillText = f0; return k; };
      const tagsGone = names(), keep = f.pl.slice(); f.pl = ['', '', '', '']; const tagsAll = names(); f.pl = keep;
      // each piece followed until it is gone: did it come down onto the ground (and lie or bounce there)?
      const G0 = BGP.GROUND, all = __game.parts.filter(p => p.kind === 'shard'), landed = new Set();
      for (let i = 0; i < 180; i++) { __api.step(1 / 60); all.forEach(p => { if (p.life > 0 && p.y >= G0 - p.size * 0.8 - 0.5) landed.add(p); }); }
      const after = __game.parts.filter(p => p.kind === 'shard').length;
      BGAudio.shatter = f0; __api.toMenu(); BGMeta.D.ball = 'classic';
      return { gone, shards, shine, landed: landed.size, after, snd, tags: tagsAll - tagsGone };
    });
    check('the two of the other side gone, burst into pieces of glass (and glints), with the sound of glass breaking', r.gone === 2 && r.shards >= 80 && r.shine >= 20 && r.snd === 1, JSON.stringify(r));
    check('...no name left floating over them', r.tags === 2, (r.tags) + ' names fewer than with nobody gone');
    check('...the pieces fall onto the ground, then fade away', r.landed >= r.shards * 0.95 && r.after === 0, r.landed + ' of ' + r.shards + ' came down, ' + r.after + ' left after 3 s');
  }

  console.log('--- wood: the side that conceded is turned to wood ---');
  {
    const r = await page.evaluate(() => {
      let snd = 0; const f0 = BGAudio.knock; BGAudio.knock = function () { snd++; return f0.apply(this, arguments); };
      BGMeta.D.ball = 'wood';
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p9', maps: ['football'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 240 && __game.state !== 'scored'; i++) __api.step(1 / 60);
      const f = __game.skinFx, wood = f.pl.filter(x => x === 'wood').length, chips = __game.parts.filter(p => p.kind === 'chip').length;
      // still wood while the point is celebrated; themselves again when the next round starts
      for (let i = 0; i < 90; i++) __api.step(1 / 60);
      const still = __game.skinFx ? __game.skinFx.pl.filter(x => x === 'wood').length : 0;
      for (let i = 0; i < 60 * 6 && __game.state !== 'play'; i++) __api.step(1 / 60);
      const next = __game.state + ':' + (__game.skinFx ? __game.skinFx.pl.filter(x => x).length : 0);
      BGAudio.knock = f0; __api.toMenu(); BGMeta.D.ball = 'classic';
      // how a player turned to wood is drawn: wooden shirt and skin, the grain over them
      const look = extra => {
        const cv = document.createElement('canvas'); cv.width = 120; cv.height = 200; const c = cv.getContext('2d'), p = BGP.createWorld('soccer', null, 1).players[0];
        p.x = 60; p.y = 130; p.a = 0; p.f = 1; p.leg = 0; BGP.setScale(p, 1);
        BGDraw.player(c, p, Object.assign({ col: { main: '#e84a4a', dark: '#a62a2a' }, hat: 'none', hair: 'default', shirt: 'plain', num: 1, face: 'normal', hairCol: '#1d1d1f', mapId: 'soccer' }, extra));
        const d = c.getImageData(0, 0, 120, 200).data, hist = {};
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const r = d[i], g = d[i + 1], b = d[i + 2]; const k = r > 140 && r - g > 90 && r - b > 90 ? 'red' : (r > 150 && g > 100 && g < 190 && b < 140 && r - b > 60 ? 'wood' : 'other'); hist[k] = (hist[k] || 0) + 1; }
        return hist;
      };
      return { wood, chips, still, next, snd, plain: look({}), wooden: look({ wood: true, face: 'dizzy', hairCol: '#6b3d16' }) };
    });
    check('the two of the other side turned to wood (in a puff of sawdust and chips), with a knock of wood', r.wood === 2 && r.chips >= 20 && r.snd === 1, JSON.stringify({ wood: r.wood, chips: r.chips, snd: r.snd }));
    check('...still wood while the point is celebrated, themselves again in the next round', r.still === 2 && r.next === 'play:0', 'still ' + r.still + ', then ' + r.next);
    check('...drawn in wood: no red shirt left, wood where it was', (r.wooden.red || 0) === 0 && (r.wooden.wood || 0) > (r.plain.red || 0) * 0.8 && (r.plain.red || 0) > 300, JSON.stringify(r.plain) + ' -> ' + JSON.stringify(r.wooden));
  }

  console.log('--- again in the highlight ---');
  {
    const r = await page.evaluate(() => {
      BGMeta.D.ball = 'glass';
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'easy'], fmt: 'p1', maps: ['volley'], mods: false, items: false, weather: false });
      for (let i = 0; i < 60 * 600 && __game.state !== 'over'; i++) __api.step(1 / 60);
      const hl = __game.lastHL; if (!hl) return { over: __game.state };
      document.querySelector('[data-act="hlWatch"]').click();
      // what its top bar says, in the app and as a video draws it
      const said = []; const ctx = document.getElementById('c').getContext('2d'), f0 = ctx.fillText;
      ctx.fillText = function (t) { said.push(String(t)); return f0.apply(this, arguments); };
      __api.step(1 / 60, 30); __api.render(1 / 60); __game.hlp.exporting = true; __api.render(1 / 60); __game.hlp.exporting = false;
      ctx.fillText = f0;
      let seen = '';
      for (let i = 0; i < 60 * 60 && __game.state === 'highlight'; i++) { __api.step(1 / 60); if (__game.skinFx && !seen) seen = __game.skinFx.kind + ':' + __game.skinFx.pl.filter(x => x).join('+'); }
      __api.toMenu(); BGMeta.D.ball = 'classic';
      return { over: 'over', seen, counter: said.filter(t => /HIGHLIGHT|\d+\/\d+/.test(t)), mvp: said.filter(t => /MVP/.test(t)), score: said.filter(t => /^\d+$/.test(t)).length, mvpOver: hl.match.mvp ? hl.match.mvp.n : '' };
    });
    check('a volleyball point with the glass ball: its effect again when the highlight shows the point', r.seen === 'glass:gone+gone', r.seen);
    check('the highlight after the match (and its video): no clip counter at the top left, no MVP - the score still there', !r.counter.length && !r.mvp.length && r.score >= 2 && !!r.mvpOver,
      JSON.stringify({ counter: r.counter, mvp: r.mvp, score: r.score }));
  }

  console.log('--- the players screen: the ball shown as each sport\'s ball in turn ---');
  {
    await page.evaluate(() => { BGMeta.D.ball = 'wood'; BGMeta.save(); document.querySelector('[data-act="profiles"]').click(); });
    await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('#profTabs [data-tab="ball"]').click());
    const pics = [];
    for (let i = 0; i < 8; i++) { pics.push(await page.evaluate(() => document.getElementById('profCv0').toDataURL())); await page.waitForTimeout(1350); }
    const kinds = new Set(pics).size;
    await page.evaluate(() => document.querySelector('#profTabs [data-tab="hat"]').click());
    const a = await page.evaluate(() => document.getElementById('profCv0').toDataURL()); await page.waitForTimeout(1500);
    const b = await page.evaluate(() => document.getElementById('profCv0').toDataURL());
    check('the ball tab: the card shows the ball as the football, basketball, American football, volleyball, beach ball, bomb in turn', kinds === 6 && pics[6] === pics[0], kinds + ' pictures in 8');
    check('...on the other tabs the cards stay still', a === b);
    await page.evaluate(() => { document.querySelector('#profiles .stickyBar [data-act="back"]').click(); BGMeta.D.ball = 'classic'; BGMeta.save(); });
  }

  console.log('--- a derby on another sport: whose ball ---');
  {
    const said = await page.evaluate(() => {
      __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p3', maps: ['basket'], mods: false, items: false, weather: false });
      __game.looks.balls = ['glass', 'wood']; __game.derbyNames = ['Nam', 'Hùng']; __game.state = 'intro'; __game.timer = 1;
      const out = []; const ctx = document.getElementById('c').getContext('2d'), f = ctx.fillText; ctx.fillText = function (t) { out.push(String(t)); return f.apply(this, arguments); };
      __api.render(1 / 60); ctx.fillText = f; __game.derbyNames = null; __api.toMenu();
      return out.filter(t => /Bóng của/.test(t)).join('|');
    });
    check('the round\'s banner says whose ball it is, with the sport\'s ball (🏀)', /🏀 Bóng của Nam/.test(said), said);
  }

  console.log('--- the sounds ---');
  {
    const r = await page.evaluate(async () => {
      const buf = await BGAudio.render([{ t: 0.1, fn: 'shatter', args: [] }, { t: 1.1, fn: 'knock', args: [] }], 2);
      if (!buf) return null;
      const L = buf.getChannelData(0), rms = (a, b) => { let s = 0; for (let i = Math.floor(a * buf.sampleRate); i < b * buf.sampleRate; i++) s += L[i] * L[i]; return Math.sqrt(s / ((b - a) * buf.sampleRate)); };
      return { glass: rms(0.1, 0.6), wood: rms(1.1, 1.5), quiet: rms(0.02, 0.09) };
    });
    check('glass breaking and wood knocked: heard (also in the highlight videos\' soundtrack)', r && r.glass > 0.01 && r.wood > 0.01 && r.quiet < 0.001, JSON.stringify(r));
  }

  check('no page errors', !errs.length, errs.slice(0, 3).join(' || '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
