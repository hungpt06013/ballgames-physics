// v4.3.2: the giant ball's goal a little higher (480 - the player asked for 475-485; 455 in v4.3.1); the background
// music stops whenever the match is paused or the game is out of sight (another tab / app, the home screen, the
// screen turned off - the Android app tells the page itself), and goes on once that is over.
const { chromium } = require('playwright');
const path = require('path');
const E = require('../www/engine.js');
(async () => {
  let fails = 0, n = 0;
  const check = (name, ok, info) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? '  ' + info : '')); };

  console.log('--- the giant ball\'s goal ---');
  {
    const A = E.buildArena('giant', E.DEFAULT_SETTINGS, {}), front = E.GROUND - A.goalTop;
    check('480 high: the crossbar 475-485 above the pitch (it was 455)', A.goalH === 480 && front >= 475 && front <= 485, 'front ' + front + ', back ' + (front + 20));
    check('...on the screen, the ball no bigger than before, the goal deeper than the ball', A.goalTop - 20 - 7 > 0 && A.P.ballR === 62 && A.goalD >= 2 * A.P.ballR + 70, 'top ' + A.goalTop + ' R ' + A.P.ballR);
    // a player's highest point at the top of a press from standing (real physics): a ball touching the crossbar is
    // still one he gets to
    const topOf = p => { let t = 1e9; for (let j = 0; j < E.NS; j++) t = Math.min(t, p.sy[j] - E.RAD[j] * p.sc); return E.GROUND - t; };
    const reach = [];
    for (let seed = 1; seed <= 4; seed++) for (const wait of [130, 200, 270]) {
      const w = E.createWorld('giant', null, seed, {}); w.events = null;
      const away = () => w.balls.forEach(b => { b.x = b.prevX = 800; b.y = b.prevY = -3000; b.vx = b.vy = 0; });
      for (let i = 0; i < wait; i++) { away(); E.stepPlayers(w, [false, false, false, false]); }
      let hi = 0;
      for (let i = 0; i < 150; i++) { away(); E.stepPlayers(w, [i < 12, false, false, false]); hi = Math.max(hi, topOf(w.players[0])); }
      reach.push(hi);
    }
    reach.sort((a, b) => a - b);
    const mid = reach[reach.length >> 1], under = A.goalH - 3.5 - 2 * A.P.ballR;
    check('...a ball touching the crossbar: an ordinary jump still gets to it', mid > under + 40, 'jump reaches ' + (mid | 0) + ', the ball\'s bottom ' + (under | 0));
    const B = E.buildArena('giant', Object.assign({}, E.DEFAULT_SETTINGS, { beginner: true }), {});
    const w = E.createWorld('giant', null, 3, { movingGoal: true }); let top = 1e9;
    for (let i = 0; i < 120 * 8; i++) { E.step(w, false, false); top = Math.min(top, w.arena.goalTop); }
    check('...beginner mode (576) and a moving crossbar keep it on the screen', B.goalH === 576 && B.goalTop - 27 >= 0 && top - 27 >= 0, 'beginner top ' + B.goalTop + ', moving top ' + top.toFixed(0));
  }

  console.log('--- the background music ---');
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 900, height: 420 }, hasTouch: true, isMobile: true })).newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('PE ' + String(e.stack || e)));
  await page.goto('file://' + path.resolve(__dirname, '../www/index.html'));
  await page.waitForTimeout(400);
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('bgp_prefs') || '{}'); p.hlAsked = true; p.askDress = false; localStorage.setItem('bgp_prefs', JSON.stringify(p)); });
  await page.reload(); await page.waitForTimeout(400);
  await page.tap('[data-act="skipTutorial"]:visible').catch(() => {});
  const ev = (f, a) => page.evaluate(f, a);
  // the notes of the music, counted (every drum hit / note of the music goes to the music's bus)
  await ev(() => {
    const S = BGAudio; S.init(); window.__notes = 0;
    for (const k of ['synth', 'tone', 'noise']) { const f = S[k]; S[k] = function () { if (arguments[6] && arguments[6] === S.mus) window.__notes++; return f.apply(this, arguments); }; }
    // the page out of sight / back, as the browser says it
    window.__hide = h => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
  // how the music is over the next `ms`: notes played, the music's level, the audio context
  async function listen(ms) {
    await ev(() => { window.__notes = 0; });
    await page.waitForTimeout(ms || 700);
    return ev(() => ({ notes: __notes, gain: +BGAudio.mus.gain.value.toFixed(3), ac: BGAudio.ac.state, holds: Object.keys(BGAudio.holds).join(), state: __game.state }));
  }
  const playing = r => r.notes > 3 && r.gain > 0.1 && r.ac === 'running';
  const silent = r => r.notes === 0 && r.gain < 0.01;
  // out of sight: the whole audio context asleep - not a sound (its levels stand still where they were), no note made
  const asleep = r => r.notes === 0 && r.ac === 'suspended';
  const start = () => ev(() => __api.startMatch({ mode: 'bot', level: 'normal', fmt: 't90', maps: ['soccer'], mods: false, items: false, weather: false }));

  let r = await listen();
  check('the menu: the music plays', playing(r), JSON.stringify(r));
  await start(); await page.waitForTimeout(300);
  r = await listen();
  check('a match: the music plays', playing(r) && r.state !== 'paused', JSON.stringify(r));

  // ⏸ (the button on the screen), then ▶ TIẾP TỤC
  await page.tap('#pauseBtn');
  r = await ev(() => ({ held: BGAudio.held(), at: BGAudio.bar + ':' + BGAudio.step }));
  const r1 = await listen(), at = await ev(() => BGAudio.bar + ':' + BGAudio.step);
  check('⏸ the match paused: the music stops at once, no note while paused', r.held && silent(r1) && r1.state === 'paused', JSON.stringify(r1));
  check('...it stays where it stopped (to go on from there)', r.at === at, r.at + ' -> ' + at);
  check('...only the music: the sound itself stays awake (a tap is heard)', r1.ac === 'running', r1.ac);
  await page.tap('[data-act="resume"]:visible');
  r = await listen();
  check('▶ resumed: the music goes on', playing(r) && r.holds === '' && r.state !== 'paused', JSON.stringify(r));
  // Esc, then ☰ Menu: the menu's music again
  await page.keyboard.press('Escape');
  r = await listen(500);
  check('Esc pauses: no music', silent(r) && r.state === 'paused', JSON.stringify(r));
  await page.tap('[data-act="toMenu"]:visible');
  r = await listen();
  check('☰ Menu from the pause: the menu\'s music plays', playing(r) && r.state === 'menu' && (await ev(() => BGAudio.style)) === 'menu', JSON.stringify(r));
  // ↻ Chơi lại from the pause
  await start(); await page.waitForTimeout(300);
  await page.tap('#pauseBtn'); await page.waitForTimeout(200);
  await page.tap('[data-act="restart"]:visible');
  r = await listen();
  check('↻ Chơi lại from the pause: the music plays in the new match', playing(r) && r.state !== 'paused', JSON.stringify(r));

  // out of sight during a match (another tab / app, the home screen, the screen off)
  await ev(() => __hide(true)); await page.waitForTimeout(150);
  r = await listen();
  check('out of sight in a match: the match pauses, every sound asleep (the audio context suspended), no music', asleep(r) && r.state === 'paused' && /pause/.test(r.holds) && /hidden/.test(r.holds), JSON.stringify(r));
  await ev(() => __hide(false)); await page.waitForTimeout(150);
  r = await listen();
  check('...back: the sound wakes, but no music while the match is still paused', silent(r) && r.ac === 'running' && r.state === 'paused' && r.holds === 'pause', JSON.stringify(r));
  await page.tap('[data-act="resume"]:visible');
  r = await listen();
  check('...▶ resumed: the music goes on', playing(r), JSON.stringify(r));

  // out of sight in the menu
  await ev(() => __api.toMenu()); await page.waitForTimeout(300);
  await ev(() => __hide(true)); await page.waitForTimeout(150);
  r = await listen();
  check('out of sight in the menu: no music, the sound asleep', asleep(r) && r.holds === 'hidden', JSON.stringify(r));
  await ev(() => __hide(false)); await page.waitForTimeout(150);
  r = await listen();
  check('...back to the menu: the music goes on by itself (nothing to resume there)', playing(r) && r.holds === '', JSON.stringify(r));
  // the page left and come back to (pagehide / pageshow: back / forward cache)
  await ev(() => window.dispatchEvent(new Event('pagehide'))); await page.waitForTimeout(150);
  r = await listen(500);
  check('the page left (pagehide): no music, the sound asleep', asleep(r), JSON.stringify(r));
  await ev(() => window.dispatchEvent(new Event('pageshow'))); await page.waitForTimeout(150);
  r = await listen();
  check('...back (pageshow): the music plays', playing(r), JSON.stringify(r));

  // the Android app: MainActivity.onPause / onResume call window.__appPause / __appResume (also where the WebView
  // does not tell the page it is hidden)
  await start(); await page.waitForTimeout(300);
  await ev(() => window.__appPause()); await page.waitForTimeout(150);
  r = await listen();
  check('Android: the app sent to the background / the screen off - the match pauses, no sound at all', asleep(r) && r.state === 'paused', JSON.stringify(r));
  await ev(() => { __hide(true); window.__appResume(); }); await page.waitForTimeout(150);
  r = await listen(400);
  check('...the app back but the page still hidden: still asleep', asleep(r) && /hidden/.test(r.holds), JSON.stringify(r));
  await ev(() => __hide(false)); await page.waitForTimeout(150);
  r = await listen();
  check('...shown again: the sound wakes, the music waits for ▶', r.ac === 'running' && silent(r) && r.holds === 'pause', JSON.stringify(r));
  await page.tap('[data-act="resume"]:visible');
  r = await listen();
  check('...▶ resumed: the music goes on', playing(r), JSON.stringify(r));
  await ev(() => __api.toMenu()); await page.waitForTimeout(300);
  await ev(() => window.__appPause()); await page.waitForTimeout(150);
  r = await listen(500);
  check('Android, in the menu: no sound in the background', asleep(r), JSON.stringify(r));
  await ev(() => window.__appResume()); await page.waitForTimeout(150);
  r = await listen();
  check('...back: the menu\'s music plays', playing(r), JSON.stringify(r));

  // a browser that does not let the sound sleep: the music still stops (no note, its level down to nothing)
  await ev(() => { const ac = BGAudio.ac; ac.__suspend = ac.suspend; ac.suspend = () => Promise.reject(new Error('no')); });
  await ev(() => __hide(true)); await page.waitForTimeout(250);
  r = await listen();
  check('out of sight where the sound cannot be put to sleep: the music stops all the same', silent(r) && r.ac === 'running', JSON.stringify(r));
  await ev(() => { __hide(false); const ac = BGAudio.ac; ac.suspend = ac.__suspend; }); await page.waitForTimeout(150);
  r = await listen();
  check('...back: the music plays', playing(r), JSON.stringify(r));

  // a match paused by somebody else (the host of an online match): the guest's state is 'paused' too
  await start(); await page.waitForTimeout(300);
  await ev(() => { __game.prev = __game.state; __game.state = 'paused'; });
  r = await listen();
  check('a match paused by the host of an online match: no music', silent(r), JSON.stringify(r));
  await ev(() => { __game.state = __game.prev; });
  r = await listen();
  check('...going on again: the music plays', playing(r), JSON.stringify(r));

  // the music setting off: nothing turns it back on
  await ev(() => __api.toMenu()); await page.waitForTimeout(300);
  await page.tap('[data-act="settings"]'); await page.waitForTimeout(200);
  await page.tap('#tgMusic'); await page.waitForTimeout(200);
  await page.tap('[data-act="back"]:visible');
  r = await listen();
  check('music off in the settings: silent', silent(r), JSON.stringify(r));
  await start(); await page.waitForTimeout(300);
  await page.tap('#pauseBtn'); await page.waitForTimeout(200);
  await page.tap('[data-act="resume"]:visible');
  await ev(() => { __hide(true); __hide(false); });
  r = await listen();
  check('...pausing / resuming, out of sight and back: still silent', silent(r) && r.ac === 'running', JSON.stringify(r));
  await ev(() => __api.toMenu()); await page.waitForTimeout(300);
  await page.tap('[data-act="settings"]'); await page.waitForTimeout(200);
  await page.tap('#tgMusic'); await page.waitForTimeout(200);
  await page.tap('[data-act="back"]:visible');
  r = await listen();
  check('music on again: it plays', playing(r), JSON.stringify(r));

  check('no page errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' of ' + n + ' failed' : 'all ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})();
