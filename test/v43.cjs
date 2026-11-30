// v4.3: ⏮ / ⏭ buttons in the highlights (a tap no longer skips); the giant ball's taller goal; "😐 Bình thường" in the
// lists of variants / power-ups / weather; 2 vs 2 team-mates in the same shirt and shorts; custom sports (the editor,
// its guided tour, playing one - 1 player a side, objects, 2 balls -, its highlights and history after it is deleted,
// a test match and back to the editor). Getting up from 60-90°: test/fallflip.cjs.
const { chromium } = require('playwright');
const path = require('path');
const E = require('../www/engine.js');
(async () => {
  let fails = 0, n = 0;
  const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };

  console.log('--- engine ---');
  {
    const A = E.buildArena('giant', E.DEFAULT_SETTINGS, {}), S = E.buildArena('soccer', E.DEFAULT_SETTINGS, {});
    const ratio = A.goalH / (2 * A.P.ballR), sr = S.goalH / (2 * S.P.ballR);
    // (v4.3.2: 480 high - 455 in v4.3.1, 700 in v4.3 - test/v432.cjs)
    check('the giant ball\'s goal: 480 high (v4.3.2), crossbar on the screen (3.9 balls high; the ordinary goal 6.9)', A.goalH === 480 && A.goalTop - 20 > 0 && ratio > 3.5, A.goalH + ' top ' + A.goalTop + ' ratio ' + ratio.toFixed(2) + ' / ' + sr.toFixed(2));
    const B = E.buildArena('giant', Object.assign({}, E.DEFAULT_SETTINGS, { beginner: true }), {});
    check('...beginner mode (bigger goals) still keeps its crossbar on the screen', B.goalTop - 20 >= 0 && B.goalH === 576, 'top ' + B.goalTop);
    const w = E.createWorld('giant', null, 3, { movingGoal: true });
    let hi = 1e9; for (let i = 0; i < 120 * 8; i++) { E.step(w, false, false); hi = Math.min(hi, w.arena.goalTop); }
    check('...a moving crossbar too', hi - 20 >= 0, 'highest ' + hi.toFixed(0));
  }
  {
    const wait = itemNormal => { const w = E.createWorld('soccer', Object.assign({}, E.DEFAULT_SETTINGS, { powerups: true, itemNormal }), 5, {}); return w.itemT; };
    check('power-ups: "Bình thường" not ticked - the first comes at once (not after 5-8 s)', wait(false) < 1.3 && wait(true) >= 5, wait(false).toFixed(2) + ' / ' + wait(true).toFixed(2));
  }
  {
    const def = { id: 'c_v43', name: 'Thử', base: 'basket', type: 'goal', goalH: 400, ballR: 30, solo: true, balls: 2, pScale: 1.2, ball: 'plain', ballCol: '#123456',
      objs: [{ k: 'bar', x: 500, y: 500, len: 300, r: 10, ang: 0, mv: 'updown', amp: 100 }, { k: 'round', x: 800, y: 300, r: 40, e: 1.4, mir: false, pl: false }], items: ['kick'], itemDur: 2 };
    const m = E.normMap(def);
    check('a custom sport\'s definition is checked: kept as is when right, and the same when checked again', JSON.stringify(E.normMap(m.def).def) === JSON.stringify(m.def) && m.def.goalH === 400 && m.def.base === 'basket', '');
    const bad = E.normMap({ id: '<x>', name: '<b>' + 'x'.repeat(50), base: 'nope', type: 'what', goalH: 1e9, ballR: -5, objs: new Array(40).fill({ x: 'a', y: NaN, e: 99 }), deco: 'lava', sky0: 'red' });
    check('...a broken one becomes a playable sport (every value brought into range)', bad.def.id === 'c_custom' && bad.def.name.length <= 24 && !/[<>]/.test(bad.def.name) && bad.def.goalH === E.GOAL_MAX && bad.def.ballR === 10 &&
      bad.def.objs.length === E.MAX_OBJS && bad.def.objs[0].e === 1.6 && bad.def.deco === 'grass' && /^#/.test(bad.def.sky0), JSON.stringify({ id: bad.def.id, n: bad.def.name, h: bad.def.goalH, o: bad.def.objs.length }));
    const w = E.createWorld(m, Object.assign({}, E.DEFAULT_SETTINGS, { allowSolo: true }), 3, {});
    check('...1 player a side (2-player modes), always 2 balls, the players\' size, its objects (one mirrored)', !w.players[1].active && !w.players[3].active && w.players[0].active && w.balls.length === 2 &&
      Math.abs(w.players[0].sc - 1.2) < 1e-9 && w.arena.objs.length === 3, w.arena.objs.length + ' objects');
    const w4 = E.createWorld(m, E.DEFAULT_SETTINGS, 3, {});
    check('...4-player modes always have 4 players', w4.players.every(p => p.active), '');
    // a moving object moves; a bouncy one sends the ball off faster than it came; players go through one that lets them
    const y0 = w.arena.objs[0].s.y1; for (let i = 0; i < 90; i++) E.stepPlayers(w, [false, false, false, false]);
    check('...a moving object moves (up and down)', Math.abs(w.arena.objs[0].s.y1 - y0) > 30, (w.arena.objs[0].s.y1 - y0).toFixed(0));
    const wb = E.createWorld(m, E.DEFAULT_SETTINGS, 3, {});
    wb.balls.length = 1; wb.ball = wb.balls[0];
    const b = wb.ball; b.x = 800; b.y = 300 - 40 - 30 - 60; b.vx = 0; b.vy = 600;
    let up = 0; for (let i = 0; i < 40; i++) { E.stepPlayers(wb, [false, false, false, false]); up = Math.min(up, b.vy); }
    check('...a bouncy mushroom (bounce 1.4) sends the ball back up faster than it came', up < -650, 'up ' + up.toFixed(0));
    check('...the sport\'s own power-ups and how long they last', JSON.stringify(w.arena.itemList) === '["kick"]' && w.arena.itemDur === 2, '');
    const sc = []; const wp = E.createWorld(m, null, 9, {}); const b0 = new E.Bot(0, 'easy', 1), b1 = new E.Bot(1, 'easy', 2);
    for (let i = 0; i < 120 * 40; i++) { const r = E.step(wp, b0.update(wp), b1.update(wp)); if (r >= 0) { sc.push(r); E.resetRound(wp, 1 - r); } }
    check('...bots play it (and score)', sc.length > 0 && wp.players.every(p => isFinite(p.x)), sc.length + ' points in 40 s');
  }

  {
    // online: a guest makes the round's world from the definition the host sends (as JSON), and with the same presses
    // both play exactly the same steps, moving objects and all
    const N = require('../www/net.js');
    const def = { id: 'c_net', base: 'soccer', type: 'goal', balls: 2, objs: [{ k: 'bar', x: 520, y: 520, len: 260, r: 10, mv: 'spin', spd: 1.4 }, { k: 'round', x: 800, y: 500, r: 30, e: 1.3, mv: 'leftright', amp: 200, mir: false }] };
    E.registerMap(def);
    const host = E.createWorld('c_net', E.DEFAULT_SETTINGS, 21, {});
    const sent = JSON.parse(JSON.stringify({ map: 'c_net', def: E.MAP_BY_ID.c_net.def }));
    const guest = N.decode(E.createWorld(E.normMap(sent.def), E.DEFAULT_SETTINGS, 1, {}), N.encode(host));
    const b0 = new E.Bot(0, 'normal', 3), b1 = new E.Bot(1, 'normal', 4);
    let same = true;
    for (let i = 0; i < 120 * 20; i++) {
      const p0 = b0.update(host), p1 = b1.update(host);
      E.step(host, p0, p1); E.step(guest, p0, p1);
      if (i % 60 === 0 && N.hash(N.encode(host)) !== N.hash(N.encode(guest))) { same = false; break; }
    }
    check('online: the guest plays a custom sport from its definition, bit for bit like the host (20 s, moving objects)', same, N.hash(N.encode(host)) + ' / ' + N.hash(N.encode(guest)));
    E.unregisterMap('c_net');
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
  async function playOut(maxSec) {
    for (let t = 0; t < maxSec; t += 10) {
      const st = await ev(() => { for (let i = 0; i < 600; i++) { if (__game.state === 'over' || __game.state === 'vote') break; __api.step(1 / 60); } return __game.state; });
      if (st === 'over' || st === 'vote') return st;
    }
    return ev(() => __game.state);
  }
  const closeDialog = () => ev(() => { if (!document.getElementById('dialog').classList.contains('hidden')) document.querySelector('#dlgBtns .btn:last-child').click(); });

  // --- "😐 Bình thường" ---
  await page.tap('[data-act="setup"][data-mode="bot"]'); await page.waitForTimeout(200);
  let r = await ev(() => ['modChecks', 'itemChecks'].map(id => document.getElementById(id).querySelector('label').textContent));
  check('the match setup: "😐 Bình thường" first in the variants and the power-ups', r.every(t => /Bình thường/.test(t)), JSON.stringify(r));
  r = await ev(() => {
    const out = {};
    const go = (modList, n) => { let none = 0; for (let k = 0; k < n; k++) { __api.startMatch({ mode: 'bot', fmt: 'p9', maps: ['soccer'], mods: true, modList, items: false, weather: false }); if (!__game.modName) none++; } return none; };
    out.normal = go(['normal', 'giant', 'tiny', 'bouncy'], 40); out.never = go(['giant', 'tiny', 'bouncy'], 40);
    __api.startMatch({ mode: 'bot', fmt: 'p9', maps: ['soccer'], mods: false, items: true, itemList: ['kick', 'shield'], weather: true, wxList: ['fog', 'quake'] });
    out.wait = __game.world.arena.itemWait; out.calm = __game.wx.calm; out.timers = Object.values(__game.wx.timer);
    __api.startMatch({ mode: 'bot', fmt: 'p9', maps: ['soccer'], mods: false, items: true, itemList: ['normal', 'kick'], weather: true, wxList: ['normal', 'fog'] });
    out.wait2 = __game.world.arena.itemWait; out.calm2 = __game.wx.calm; out.list2 = __game.wx.list;
    __api.toMenu();
    return out;
  });
  check('variants: "Bình thường" ticked - some rounds without one (as before); not ticked - a variant every round', r.normal >= 6 && r.never === 0, 'rounds without: ' + r.normal + '/40 vs ' + r.never + '/40');
  check('power-ups and weather: "Bình thường" not ticked - power-ups one after another, phenomena without calm in between', r.wait === 0.15 && r.calm === false && r.timers.every(t => t <= 1.2) && r.wait2 === 1 && r.calm2 === true && JSON.stringify(r.list2) === '["fog"]', JSON.stringify(r));

  // --- 2 vs 2 team colours from the players screen ---
  await page.waitForTimeout(200);
  r = await ev(() => {
    BGMeta.D.teamCols = [0, 2];
    document.querySelector('[data-act="profiles"]').click();
    document.querySelector('#profMode [data-v="4"]').click(); document.querySelector('#profFour [data-v="team4"]').click();
    document.querySelector('#profTabs [data-tab="shirt"]').click();
    const hint = document.getElementById('profColorHint').textContent, taken = Array.from(document.querySelectorAll('#profColors button.taken')).map(b => b.dataset.who);
    document.querySelector('#profColors button:nth-child(5)').click(); // the left team (P1 selected) takes purple
    const a = BGMeta.D.teamCols.slice();
    document.querySelector('#profColors button:nth-child(3)').click(); // ...then the blue of the right team: they swap
    const b = BGMeta.D.teamCols.slice();
    return { hint, taken, a, b };
  });
  check('players screen, 2 vs 2: one colour per team (the other team\'s marked ▶), choosing it swaps the teams', /đội trái/.test(r.hint) && r.taken.join() === '▶' && r.a.join() === '4,2' && r.b.join() === '2,4', JSON.stringify(r));
  await ev(() => { BGMeta.D.teamCols = [0, 2]; document.querySelector('#profDone').click(); });

  // --- custom sports: the editor ---
  await page.waitForTimeout(200);
  await page.tap('#customBtn'); await page.waitForTimeout(200);
  check('🛠️ TỰ TẠO MÔN opens the list of one\'s own sports (empty at first)', await ev(() => !document.getElementById('customs').classList.contains('hidden') && /Chưa có môn/.test(document.getElementById('cuList').textContent)), '');
  await page.tap('#cuNew'); await page.waitForTimeout(200);
  await page.tap('.cuBases .btn >> text=Bóng khổng lồ'); await page.waitForTimeout(600);
  r = await ev(() => ({ editor: !document.getElementById('editor').classList.contains('hidden'), tour: !document.getElementById('tour').classList.contains('hidden'), text: document.getElementById('tourText').textContent, base: BGEditor._state().def.base }));
  check('a new sport from the giant ball: the editor opens with the guided tour (first time)', r.editor && r.tour && /Trang tự tạo môn/.test(r.text) && r.base === 'giant', JSON.stringify(r));
  const steps = [];
  for (let i = 0; i < 12 && await ev(() => !document.getElementById('tour').classList.contains('hidden')); i++) {
    steps.push(await ev(() => { const h = document.getElementById('tourHole').getBoundingClientRect(), b = document.getElementById('tourBox').getBoundingClientRect(); return { w: Math.round(h.width), inView: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight }; }));
    await page.tap('#tourNext'); await page.waitForTimeout(260);
  }
  check('...9 steps, each lighting up the part it explains, the bubble always on the screen', steps.length === 9 && steps.slice(1).every(s => s.w > 20) && steps.every(s => s.inView), JSON.stringify(steps));
  check('...not shown again (❓ Hướng dẫn shows it again)', await ev(() => BGMeta.D.edTour === 1), '');
  r = await ev(() => {
    const fields = {};
    ['gen', 'field', 'goal', 'ball', 'people', 'objs', 'items'].forEach(s => {
      document.querySelector('[data-sec="' + s + '"]').click();
      fields[s] = { rows: document.querySelectorAll('#edFields .ef').length, hints: document.querySelectorAll('#edFields .efHint').length, about: document.getElementById('edAbout').textContent.slice(0, 12) };
    });
    return fields;
  });
  check('7 sections, every setting with a line saying what it does (ⓘ), a few words on the section under the picture', Object.values(r).every(x => x.hints >= Math.min(1, x.rows) && x.about.length > 5) && r.ball.rows >= 10 && r.people.rows >= 7 && r.field.rows >= 8,
    JSON.stringify(r));
  // edit: name, the goal, the ball, 1 a side, objects
  await page.tap('[data-sec="gen"]'); await page.waitForTimeout(100);
  await page.fill('#edFields input.name', 'Khổng lồ nảy');
  r = await ev(() => {
    const set = (sec, label, v) => {
      document.querySelector('[data-sec="' + sec + '"]').click();
      const row = Array.from(document.querySelectorAll('#edFields .ef')).find(e => e.querySelector('.efLab') && e.querySelector('.efLab').textContent === label);
      const inp = row.querySelector('input[type=range]'); inp.value = v; inp.dispatchEvent(new Event('input'));
      return row.querySelector('.efVal').textContent;
    };
    const out = {};
    out.goal = set('goal', 'Chiều cao khung thành', 420);
    out.size = set('ball', 'Cỡ bóng (bán kính)', 50);
    document.querySelector('[data-sec="people"]').click();
    Array.from(document.querySelectorAll('#edFields .efSeg button')).find(b => /1 người/.test(b.textContent)).click();
    document.querySelector('[data-sec="objs"]').click();
    document.querySelectorAll('.efAdd .chip')[0].click(); // a bar
    document.querySelectorAll('.efAdd .chip')[4].click(); // a bouncy mushroom
    const s = BGEditor._state();
    out.def = { name: s.def.name, goalH: s.def.goalH, ballR: s.def.ballR, solo: s.def.solo, objs: s.def.objs.length, sel: s.sel };
    out.dirty = !document.getElementById('edSave').disabled && /•/.test(document.getElementById('edTitle').textContent);
    return out;
  });
  {
    // a slider dragged sends many changes one after another: every one counts (a sport setting, an object's setting)
    const q = await ev(() => {
      const slide = (label, vals) => { const row = Array.from(document.querySelectorAll('#edFields .ef')).find(e => e.querySelector('.efLab') && e.querySelector('.efLab').textContent === label);
        const inp = row.querySelector('input[type=range]'); vals.forEach(v => { inp.value = v; inp.dispatchEvent(new Event('input')); }); };
      slide('Vị trí ngang', [700, 710, 720, 730]);
      const ox = BGEditor._state().def.objs[1].x;
      document.querySelector('[data-sec="ball"]').click();
      slide('Độ nảy', [0.5, 0.6, 0.7, 0.8]);
      const e = BGEditor._state().def.ballE;
      slide('Cỡ bóng (bán kính)', [52, 51, 50]);
      document.querySelector('[data-sec="objs"]').click();
      return { ox, e };
    });
    check('dragging a slider: every step of it counts (the sport\'s and an object\'s)', q.ox === 730 && q.e === 0.8, JSON.stringify(q));
  }
  check('editing: name, goal height, ball size, 1 player a side, two objects (the new one selected); not saved yet (•)', r.def.name === 'Khổng lồ nảy' && r.def.goalH === 420 && r.def.ballR === 50 && r.def.solo === true && r.def.objs === 2 && r.def.sel === 1 && r.dirty, JSON.stringify(r));
  // drag the bar on the picture
  r = await ev(() => { const s = BGEditor._state(); return { x: s.def.objs[0].x, y: s.def.objs[0].y }; });
  {
    const box = await page.locator('#edCv').boundingBox();
    const fit = await ev(() => { const cv = document.getElementById('edCv'); return { k: cv.clientWidth / 1600 }; });
    const sx = box.x + r.x * fit.k, sy = box.y + r.y * fit.k;
    await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 60, sy - 30, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(150);
    const r2 = await ev(() => { const s = BGEditor._state(); return { x: s.def.objs[0].x, y: s.def.objs[0].y, sel: s.sel }; });
    check('dragging an object on the picture moves it (and selects it)', r2.x > r.x + 30 && r2.y < r.y - 10 && r2.sel === 0, JSON.stringify([r, r2]));
  }
  // leaving unsaved: asked; save
  await page.tap('#edBack'); await page.waitForTimeout(150);
  r = await ev(() => ({ open: !document.getElementById('dialog').classList.contains('hidden'), title: document.getElementById('dlgTitle').textContent }));
  check('leaving with changes not saved: asked whether to save', r.open && /Lưu thay đổi/.test(r.title), JSON.stringify(r));
  await ev(() => document.querySelector('#dlgBtns .btn.green').click()); await page.waitForTimeout(200);
  r = await ev(() => ({ list: BGEditor._list().map(d => d.name), cards: document.querySelectorAll('#cuList .cuCard').length, id: BGEditor.ids()[0], kept: JSON.parse(localStorage.getItem('bgp_customs')).length }));
  check('...saved: in the list (a card with its picture) and kept on the device', r.list.join() === 'Khổng lồ nảy' && r.cards === 1 && r.kept === 1, JSON.stringify(r));
  const cid = r.id;
  r = await ev(cid => {
    document.querySelector('#customs [data-act="back"]').click();
    document.querySelector('[data-act="setup"][data-mode="2p"]').click();
    const box = Array.from(document.querySelectorAll('#sportChecks label')).find(l => /Khổng lồ nảy/.test(l.textContent));
    return { there: !!box, on: box && box.querySelector('input').checked, marked: box && /✏️/.test(box.textContent), maps: JSON.parse(localStorage.getItem('bgp_prefs')).maps.indexOf(cid) >= 0 };
  }, cid);
  check('...in the sports of the match setup, marked ✏️ and ticked', r.there && r.on && r.marked && r.maps, JSON.stringify(r));
  // play it: 2 players (one a side), first to 2
  r = await ev(cid => {
    __api.startMatch({ mode: '2p', slots2: ['b', 'b'], levels2: ['hard', 'hard'], fmt: 'p2', maps: [cid], mods: false, items: false, weather: false });
    __api.step(1 / 60, 30);
    const w = __game.world;
    return { map: w.arena.map.id, active: w.players.map(p => p.active), objs: w.arena.objs.length, goalH: w.arena.goalH, R: w.arena.P.ballR };
  }, cid);
  check('a match of it: 1 player a side, its objects, its goal and ball', r.map === cid && r.active.join() === 'true,false,true,false' && r.objs === 4 && r.goalH === 420 && r.R === 50, JSON.stringify(r));
  let st = await playOut(600);
  await page.waitForTimeout(300); await closeDialog(); await page.waitForTimeout(300);
  r = await ev(() => ({ st: __game.state, clips: __game.lastHL ? __game.lastHL.clips.map(c => ({ map: c.map, def: !!c.def && c.def.name })) : [], rec: BGHL.history()[0].mapInfo }));
  check('...played to the end; its highlights keep the sport (to show it even after it is changed or deleted)', st === 'over' && r.clips.length > 0 && r.clips.every(c => c.def === 'Khổng lồ nảy') && r.rec && r.rec[cid].name === 'Khổng lồ nảy', JSON.stringify(r).slice(0, 300));
  // delete it, then watch the highlight from the history
  await ev(() => __api.toMenu()); await page.waitForTimeout(200);
  await page.tap('#customBtn'); await page.waitForTimeout(200);
  await page.tap('.cuActs .chip >> text=Xoá'); await page.waitForTimeout(150);
  await ev(() => document.querySelector('#dlgBtns .btn.red').click()); await page.waitForTimeout(200);
  r = await ev(cid => ({ list: BGEditor.ids().length, maps: JSON.parse(localStorage.getItem('bgp_prefs')).maps.indexOf(cid), reg: !!BGP.MAP_BY_ID[cid] }), cid);
  check('deleting it: gone from the list, from the ticked sports, from the game', r.list === 0 && r.maps < 0 && !r.reg, JSON.stringify(r));
  r = await ev(() => {
    document.querySelector('#customs [data-act="back"]').click();
    document.querySelector('[data-act="history"]').click();
    const meta = document.querySelector('#hList .hcard .hmain').textContent;
    return { meta: meta.slice(0, 160) };
  });
  check('...the history still shows its icon', /🎈/.test(r.meta), r.meta);
  r = await ev(() => { document.querySelector('#hList .hcard .hacts .chip').click(); return new Promise(res => setTimeout(() => res({ st: __game.state, map: __game.world && __game.world.arena.map.name, objs: __game.world && __game.world.arena.objs.length }), 600)); });
  check('...and its highlight still plays it (the sport kept with the clips)', r.st === 'highlight' && r.map === 'Khổng lồ nảy' && r.objs === 4, JSON.stringify(r));

  // --- the highlight's ⏮ / ⏭ ---
  r = await ev(() => ({ nav: !document.getElementById('hlNav').classList.contains('hidden'), n: __game.hlp.hl.clips.length, ci: __game.hlp.ci, prev: hlPrevBtn.textContent, next: hlNextBtn.textContent }));
  check('highlights: ⏮ / ⏭ buttons in the bottom bar (on the first clip ⏮ starts it again)', r.nav && r.ci === 0 && /Xem lại/.test(r.prev) && /(Pha sau|Kết thúc)/.test(r.next), JSON.stringify(r));
  const nClips = r.n;
  await page.tap('#touch', { position: { x: 420, y: 200 } }); await page.waitForTimeout(700);
  check('...a tap on the pitch does not skip any more', await ev(() => __game.state === 'highlight' && __game.hlp.ci === 0), '');
  if (nClips > 1) {
    await page.tap('#hlNextBtn'); await page.waitForTimeout(800);
    const a = await ev(() => __game.hlp.ci);
    await page.tap('#hlPrevBtn'); await page.waitForTimeout(800);
    const b = await ev(() => __game.hlp.ci);
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(800);
    const c = await ev(() => __game.hlp.ci);
    check('...⏭ goes to the next clip, ⏮ back to the one before, → on a keyboard too', a === 1 && b === 0 && c === 1, [a, b, c].join());
  } else check('...(one clip only: ⏭ ends it)', true, '');
  await ev(() => { for (let i = 0; i < 20 && __game.state === 'highlight'; i++) document.getElementById('hlClose').click(); });
  await page.waitForTimeout(500);

  // --- a test match from the editor, and back ---
  r = await ev(() => {
    document.querySelector('#history [data-act="back"]').click();
    document.getElementById('customBtn').click();
    return true;
  });
  await page.tap('#cuNew'); await page.waitForTimeout(200);
  await page.tap('.cuBases .btn >> text=Bóng rổ'); await page.waitForTimeout(500);
  check('second time: no tour', await ev(() => document.getElementById('tour').classList.contains('hidden')), '');
  await page.tap('#edTest'); await page.waitForTimeout(300);
  r = await ev(() => ({ st: __game.state, test: __game.cfg.test, map: __game.world.arena.map.custom, mode: __game.mode }));
  check('▶ Chơi thử: a match against the bot on the sport as it is (not saved yet)', r.test && r.map && r.mode === 'bot', JSON.stringify(r));
  st = await playOut(400);
  await page.waitForTimeout(300); await closeDialog(); await page.waitForTimeout(200);
  r = await ev(() => Array.from(document.querySelectorAll('#overTools .btn')).map(b => b.textContent));
  check('...the end screen has 🛠️ Sửa tiếp', r.some(t => /Sửa tiếp/.test(t)), JSON.stringify(r));
  await ev(() => Array.from(document.querySelectorAll('#overTools .btn')).find(b => /Sửa tiếp/.test(b.textContent)).click());
  await page.waitForTimeout(300);
  r = await ev(() => ({ editor: !document.getElementById('editor').classList.contains('hidden'), base: BGEditor._state() && BGEditor._state().def.base, st: __game.state }));
  check('...which goes back to the editor, with the sport as it was', r.editor && r.base === 'basket' && r.st === 'menu', JSON.stringify(r));
  await page.tap('#edHelp'); await page.waitForTimeout(200);
  check('❓ Hướng dẫn shows the tour again', await ev(() => !document.getElementById('tour').classList.contains('hidden')), '');
  await page.tap('#tourSkip');
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
