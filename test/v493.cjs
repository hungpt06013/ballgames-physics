'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var { chromium } = require('playwright');

var fileUrl = 'file:///' + path.resolve(__dirname, '../www/index.html').replace(/\\/g, '/');

(async function () {
  var browser = await chromium.launch({ headless: true });
  var ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  var page = await ctx.newPage();
  var errs = [];
  page.on('pageerror', function (e) { errs.push(e.message || String(e)); });

  await page.addInitScript(function () {
    localStorage.setItem('bgp_meta', JSON.stringify({ tutorialSkipped: true, coins: 100 }));
  });

  await page.goto(fileUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);

  // 1. Version matches android/version.env (4.9.3)
  var vn = (fs.readFileSync(path.resolve(__dirname, '../android/version.env'), 'utf8').match(/VERSION_NAME=(\S+)/) || [])[1];
  assert.strictEqual(await page.textContent('#menuVer'), 'v' + vn, 'menuVer matches android/version.env');
  assert.strictEqual(await page.evaluate(function () { return window.__api.version; }), vn);
  console.log('ok   version is v' + vn);

  // 2. Play a real 1-point match until over screen so #overTools gets real hlWatch / fullWatch buttons
  await page.evaluate(function () {
    __api.startMatch({ mode: 'bot', level: 'hard', fmt: 'p1', maps: ['soccer'], mods: false, items: false, weather: false });
    for (var i = 0; i < 60 * 120 && __game.state !== 'over'; i++) {
      if (__game.state === 'replay') __game.replay.k = __game.replay.to;
      __api.step(1 / 60);
    }
    // Dismiss first-time highlight policy dialog if shown
    var dlgBtn = document.querySelector('#dlgBtns .btn');
    if (dlgBtn && !document.getElementById('dialog').classList.contains('hidden')) dlgBtn.click();
  });
  await page.waitForTimeout(200);
  var overState = await page.evaluate(function () {
    return {
      st: __game.state,
      hasHL: !!document.querySelector('#overTools [data-act="hlWatch"]'),
      hasFull: !!document.querySelector('#overTools [data-act="fullWatch"]')
    };
  });
  assert.strictEqual(overState.st, 'over', 'match ended cleanly');
  assert.strictEqual(overState.hasHL, true, 'real highlight button present');
  assert.strictEqual(overState.hasFull, true, 'real full-match video button present');
  console.log('ok   real match ended with hlWatch & fullWatch buttons');

  // Inject synthetic deterministic clips into G.lastHL / G.lastFull for exact timing verification
  await page.evaluate(function () {
    var HL = window.BGHL, FS = HL.FS;
    var nFrames = 180; // 6 s at 30 fps
    var frames = new Int16Array(nFrames * FS);
    for (var f = 0; f < nFrames; f++) {
      var o = f * FS;
      frames[o] = Math.round(f / 30 * 1000);
      frames[o + 1] = 400 * 2; frames[o + 2] = 680 * 2;
      frames[o + 9] = 500 * 2; frames[o + 10] = 680 * 2;
      frames[o + 17] = 1200 * 2; frames[o + 18] = 680 * 2;
      frames[o + 25] = 1100 * 2; frames[o + 26] = 680 * 2;
      frames[o + 33] = Math.round((800 + f * 3) * 2); frames[o + 34] = 500 * 2;
    }
    var hl = {
      match: { id: 't1', date: Date.now(), mode: 'bot', maps: ['soccer'], score: [1, 0], fmt: 'p1', names: ['P1', 'Bot'], looks: __game.looks },
      clips: [{ frames: frames, map: 'soccer', round: 1, t: 0, sounds: [], sc0: [0, 0], sc: [1, 0], kind: 'goal', team: 0, credit: 0,
        marks: [{ t: 2.0, kind: 'save', bi: 0, by: 0, team: 0 }, { t: 4.0, kind: 'goal', bi: 0, by: 0, team: 0 }],
        slow: [[1.0, 2.6], [3.5, 5.5]] }]
    };
    var full = {
      match: hl.match,
      dur: 6.0,
      rounds: [{ round: 1, map: 'soccer', mods: {}, sc0: [0, 0], offset: 0, dur: 6.0, count: nFrames, t0: 0, sounds: [], frames: frames }],
      events: [
        { id: 1, kind: 'save', round: 1, map: 'soccer', t: 2.0, vTime: 2.0, bi: 0, by: 0, team: 0 },
        { id: 2, kind: 'block', round: 1, map: 'soccer', t: 3.5, vTime: 3.5, bi: 0, by: 2, team: 1 },
        { id: 3, kind: 'miss', round: 1, map: 'soccer', t: 5.0, vTime: 5.0, bi: 0, by: 0, team: 0 }
      ]
    };
    __game.lastHL = hl;
    __game.lastFull = full;
  });

  // 3. Test highlight speed toggle (#hlSpdBtn) without restarting clip
  await page.click('#overTools [data-act="hlWatch"]');
  await page.waitForTimeout(150);
  var hlCheck = await page.evaluate(function () {
    var b = document.getElementById('hlSpdBtn');
    __game.fade = 0; __game.fadeDir = 0;
    __api.step(1 / 60, 20);
    var k0 = __game.hlp.k, ci0 = __game.hlp.ci, seq = [b.textContent];
    for (var i = 0; i < 4; i++) {
      b.click();
      seq.push(b.textContent);
    }
    return {
      visible: !b.classList.contains('hidden'),
      seq: seq,
      samePos: __game.hlp.k >= k0 && __game.hlp.ci === ci0,
      navCount: document.querySelectorAll('#hlNav button').length
    };
  });
  assert.strictEqual(hlCheck.visible, true, '#hlSpdBtn must be visible in highlight');
  assert.deepStrictEqual(hlCheck.seq, ['1×', '0,5×', '0,2×', '0,1×', '1×'], 'highlight speed cycle');
  assert.strictEqual(hlCheck.samePos, true, 'changing highlight speed must not restart video');
  console.log('ok   highlight #hlSpdBtn cycles 1×/0,5×/0,2×/0,1× without restart');
  await page.click('#hlClose');
  await page.waitForTimeout(150);

  // 4. Test full-match video effects (save, block, miss), tight slow-mo, speed button, and no raw bottom-left label
  await page.click('#overTools [data-act="fullWatch"]');
  await page.waitForTimeout(150);

  var fvCheck = await page.evaluate(function () {
    __game.fade = 0; __game.fadeDir = 0;
    var fv = __game.fv, spdBtn = document.getElementById('fvSpd');
    var seq = [spdBtn.textContent];
    __api.step(1 / 60, 15);
    var tBefore = fv.t;
    spdBtn.click(); seq.push(spdBtn.textContent);
    var tAfter = fv.t;
    spdBtn.click(); seq.push(spdBtn.textContent);
    spdBtn.click(); seq.push(spdBtn.textContent);
    spdBtn.click(); seq.push(spdBtn.textContent);

    // Check tight slow-motion: at t = 1.15s (0.85s before save at 2.0s), NOT slow yet (highlight starts at -1.0s!)
    fv.t = 1.15; fv.curSpd = 1; fv.inSlow = false; fv.evFired = {};
    __api.step(1 / 60, 1);
    var slowAtFar = fv.inSlow;

    // At t = 1.60s (0.40s before save at 2.0s), MUST be in slow-motion
    fv.t = 1.60; fv.curSpd = 1; fv.inSlow = false;
    __api.step(1 / 60, 1);
    var slowAtNearSave = fv.inSlow;

    // Cross save at 2.0s -> flash '🧤 CỨU THUA!' + rings/sparks
    fv.t = 1.96; fv.curSpd = 1; fv.evFired = {}; __game.flash = null; __game.parts.length = 0;
    __api.step(1 / 60, 10);
    var saveFlash = __game.flash ? __game.flash.txt : '';
    var saveParts = __game.parts.length;

    // Cross block at 3.5s -> flash '🛑 CHẶN BÓNG!' + tight slow-mo + rings/sparks
    fv.t = 3.15; fv.inSlow = false; fv.curSpd = 1; fv.evFired = {};
    __api.step(1 / 60, 1);
    var slowNearBlock = fv.inSlow;
    fv.t = 3.46; fv.curSpd = 1; __game.flash = null; __game.parts.length = 0;
    __api.step(1 / 60, 10);
    var blockFlash = __game.flash ? __game.flash.txt : '';
    var blockParts = __game.parts.length;

    // Cross miss at 5.0s -> flash '😱 SUÝT VÀO!' + tight slow-mo + rings/sparks
    fv.t = 4.20; fv.inSlow = false; fv.curSpd = 1;
    __api.step(1 / 60, 1);
    var slowFarMiss = fv.inSlow;
    fv.t = 4.96; fv.curSpd = 1; __game.flash = null; __game.parts.length = 0;
    __api.step(1 / 60, 10);
    var missFlash = __game.flash ? __game.flash.txt : '';
    var missParts = __game.parts.length;

    // Verify speed 0,1× stays slow and does not reset video
    fv.t = 0.5; fv.inSlow = false;
    spdBtn.click(); spdBtn.click(); spdBtn.click(); // 0,1×
    var tPre = fv.t;
    __api.step(1 / 60, 10);
    var tDelta = fv.t - tPre;

    // Verify no raw event text in #fvEvInfo
    var evInfoTxt = document.getElementById('fvEvInfo').textContent;

    // Verify canvas renders cleanly in fullvid with active flash
    __game.flash = { x: 800, y: 400, t: 0.2, txt: '🛑 CHẶN BÓNG!', col: { main: '#38bdf8', dark: '#0369a1' } };
    __api.render(1 / 60);

    return {
      seq: seq,
      noRestart: tAfter === tBefore,
      slowAtFar: slowAtFar,
      slowAtNearSave: slowAtNearSave,
      saveFlash: saveFlash,
      saveParts: saveParts,
      slowNearBlock: slowNearBlock,
      blockFlash: blockFlash,
      blockParts: blockParts,
      slowFarMiss: slowFarMiss,
      missFlash: missFlash,
      missParts: missParts,
      tDeltaAt01: tDelta,
      evInfoTxt: evInfoTxt
    };
  });

  assert.deepStrictEqual(fvCheck.seq, ['1×', '0,5×', '0,2×', '0,1×', '1×'], 'fullvid speed cycle');
  assert.strictEqual(fvCheck.noRestart, true, 'changing fullvid speed must not reset video time');
  assert.strictEqual(fvCheck.slowAtFar, false, 'fullvid should NOT slow down at -0.85s before save');
  assert.strictEqual(fvCheck.slowAtNearSave, true, 'fullvid SHOULD slow down at -0.40s before save');
  assert.strictEqual(fvCheck.saveFlash, '🧤 CỨU THUA!', 'save effect flash');
  assert.ok(fvCheck.saveParts > 5, 'save effect particles spawned');
  assert.strictEqual(fvCheck.slowNearBlock, true, 'fullvid SHOULD slow down near block');
  assert.strictEqual(fvCheck.blockFlash, '🛑 CHẶN BÓNG!', 'block effect flash');
  assert.ok(fvCheck.blockParts > 5, 'block effect particles spawned');
  assert.strictEqual(fvCheck.slowFarMiss, false, 'fullvid should NOT slow down at -0.80s before miss');
  assert.strictEqual(fvCheck.missFlash, '😱 SUÝT VÀO!', 'miss effect flash');
  assert.ok(fvCheck.missParts > 5, 'miss effect particles spawned');
  assert.ok(fvCheck.tDeltaAt01 > 0 && fvCheck.tDeltaAt01 < 0.05, '0,1× advances slowly: ' + fvCheck.tDeltaAt01);
  assert.ok(!/Cứu thua|Chặn bóng|Suýt vào/.test(fvCheck.evInfoTxt), 'bottom-left must not show raw event name: ' + fvCheck.evInfoTxt);
  console.log('ok   full-match video save/block/miss effects, tight slow-mo, speed controls & clean HUD verified');

  assert.strictEqual(errs.length, 0, 'no page errors: ' + errs.join('; '));
  await browser.close();
  console.log('v493.cjs: ALL PASS');
})().catch(function (e) { console.error(e); process.exit(1); });
