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

  // 1. Version matches android/version.env (>= 4.9.5)
  var vn = (fs.readFileSync(path.resolve(__dirname, '../android/version.env'), 'utf8').match(/VERSION_NAME=(\S+)/) || [])[1];
  assert.ok(vn && vn >= '4.9.5', 'version.env should be >= 4.9.5');
  assert.strictEqual(await page.textContent('#menuVer'), 'v' + vn, 'menuVer matches android/version.env');
  console.log('ok   version is v' + vn);

  // 2. Rating rebalance check: Dihfish vs Bot Khó P4 from user screenshot
  var rtRes = await page.evaluate(function () {
    var d = __api.rate(
      { goals: 2, saves: 2, blocks: 8, clears: 0, shots: 2, touches: 36, own: 2 }, 1, 1,
      { mins: 3, total: 13, against: 6, n: 4, on: 24, oppOn: 48, pOn: 2, pOppOn: 24, terr: 0.53, oppG: 1.5 }
    );
    var p2 = __api.rate(
      { goals: 3, saves: 1, blocks: 9, clears: 1, shots: 22, touches: 48, own: 1 }, 1, 1,
      { mins: 3, total: 13, against: 6, n: 4, on: 24, oppOn: 48, pOn: 22, pOppOn: 24, terr: 0.53, oppG: 1.5 }
    );
    var p3 = __api.rate(
      { goals: 0, saves: 3, blocks: 10, clears: 4, shots: 27, touches: 58, own: 1 }, -1, -1,
      { mins: 3, total: 13, against: 7, n: 4, on: 48, oppOn: 24, pOn: 27, pOppOn: 12, terr: 0.47, oppG: 2.5 }
    );
    var p4 = __api.rate(
      { goals: 3, saves: 4, blocks: 9, clears: 4, shots: 21, touches: 52, own: 1 }, -1, -1,
      { mins: 3, total: 13, against: 7, n: 4, on: 48, oppOn: 24, pOn: 21, pOppOn: 12, terr: 0.47, oppG: 2.5 }
    );
    var p4NoClr = __api.rate(
      { goals: 3, saves: 4, blocks: 9, clears: 0, shots: 21, touches: 52, own: 1 }, -1, -1,
      { mins: 3, total: 13, against: 7, n: 4, on: 48, oppOn: 24, pOn: 21, pOppOn: 12, terr: 0.47, oppG: 2.5 }
    );
    return { d: d, p2: p2, p3: p3, p4: p4, p4NoClr: p4NoClr };
  });
  assert.ok(rtRes.p4 > rtRes.d + 0.5, 'P4 should clearly outrate Dihfish: ' + JSON.stringify(rtRes));
  assert.ok(rtRes.p4NoClr > rtRes.d + 0.5, 'P4 should outrate Dihfish even without clearances: ' + JSON.stringify(rtRes));
  console.log('ok   rebalanced ratings: Dihfish ' + rtRes.d + ', P2 ' + rtRes.p2 + ', P3 ' + rtRes.p3 + ', P4 ' + rtRes.p4);

  // 3. Play a real 1-point match & verify per-player 🧹 Phá bóng column exists in #resultStats
  await page.evaluate(function () {
    __api.startMatch({ mode: 'bot', level: 'hard', fmt: 'p1', maps: ['soccer'], mods: false, items: false, weather: false });
    for (var i = 0; i < 60 * 120 && __game.state !== 'over'; i++) {
      if (__game.state === 'replay') __game.replay.k = __game.replay.to;
      __api.step(1 / 60);
    }
    var dlgBtn = document.querySelector('#dlgBtns .btn');
    if (dlgBtn && !document.getElementById('dialog').classList.contains('hidden')) dlgBtn.click();
  });
  await page.waitForTimeout(150);

  var hasClearCol = await page.evaluate(function () {
    var hs = Array.prototype.slice.call(document.querySelectorAll('#resultStats .pstats .ph'));
    return hs.some(function (h) { return h.title === 'Phá bóng' && h.textContent === '🧹'; });
  });
  assert.strictEqual(hasClearCol, true, 'statsTable must include per-player 🧹 Phá bóng column');
  console.log('ok   statsTable shows per-player 🧹 Phá bóng column');

  // 4. Full-match video: clearance flash ('🧹 PHÁ BÓNG!') visible for normal users & proportional time
  await page.evaluate(function () {
    var HL = window.BGHL, FS = HL.FS;
    var dur = 6.0, nFrames = Math.round(dur * 30);
    var frames = new Int16Array(nFrames * FS);
    for (var f = 0; f < nFrames; f++) {
      var o = f * FS;
      frames[o] = Math.round(f / 30 * 1000);
      frames[o + 1] = 400 * 2; frames[o + 2] = 680 * 2;
      frames[o + 9] = 500 * 2; frames[o + 10] = 680 * 2;
      frames[o + 17] = 1200 * 2; frames[o + 18] = 680 * 2;
      frames[o + 25] = 1100 * 2; frames[o + 26] = 680 * 2;
      frames[o + 33] = 800 * 2; frames[o + 34] = 500 * 2;
    }
    __game.lastFull = {
      match: { id: 'c1', date: Date.now(), mode: 'bot', maps: ['soccer'], score: [1, 0], fmt: 'p1', names: ['P1', 'Bot'], looks: __game.looks },
      dur: dur,
      rounds: [{ round: 1, map: 'soccer', mods: {}, sc0: [0, 0], offset: 0, dur: dur, count: nFrames, t0: 0, sounds: [], frames: frames }],
      events: [{ id: 10, kind: 'clear', round: 1, map: 'soccer', t: 2.0, vTime: 2.0, bi: 0, by: 0, team: 0 }]
    };
  });
  await page.click('#overTools [data-act="fullWatch"]');
  await page.waitForTimeout(120);

  var clrCheck = await page.evaluate(function () {
    __game.fade = 0; __game.fadeDir = 0;
    var fv = __game.fv;
    fv.t = 1.96; fv.curSpd = 1; fv.evFired = {}; __game.flash = null; __game.parts.length = 0;
    __api.step(1 / 60, 10);
    return {
      flash: __game.flash ? __game.flash.txt : '',
      parts: __game.parts.length,
      hasClearBtn: !!document.getElementById('fvClearBtn'),
      clearBtnText: document.getElementById('fvClearBtn').textContent
    };
  });
  assert.strictEqual(clrCheck.flash, '🧹 PHÁ BÓNG!', 'clearance flash fires in fullvid');
  assert.ok(clrCheck.parts > 5, 'clearance spawns particle effect');
  assert.strictEqual(clrCheck.hasClearBtn, true, '#fvClearBtn exists');
  assert.ok(clrCheck.clearBtnText.indexOf('Phá bóng') >= 0, '#fvClearBtn label');
  console.log('ok   fullvid shows 🧹 PHÁ BÓNG! flash and #fvClearBtn exists for admin');

  // 5. Verify source rules: clearance requires crossing halfway (maxX > W / 2) and admin clear label handlers exist
  var gameSrc = fs.readFileSync(path.resolve(__dirname, '../www/game.js'), 'utf8');
  assert.ok(gameSrc.indexOf('f.maxX > W / 2') >= 0, 'clearance checks ball crossed into opponent half');
  assert.ok(gameSrc.indexOf("statAdd(f.by, 'clears')") >= 0, 'clearance increments per-player stat');
  assert.ok(gameSrc.indexOf("fullRecEvent('clear'") >= 0, 'clearance emits fullRecEvent');
  assert.ok(gameSrc.indexOf("not_clear: '❌ Không phải phá bóng'") >= 0, 'admin clear labels exist');
  assert.ok(gameSrc.indexOf("missed_clear: '➕ Phá bóng bị sót'") >= 0, 'admin missed_clear label exists');
  assert.ok(gameSrc.indexOf('fv.t / fv.dur) * fv.displayDur') >= 0, 'fvShownT scales proportionally');
  console.log('ok   clearance halfway rule, per-player stat, fullRecEvent, and admin clear button verified');

  assert.strictEqual(errs.length, 0, 'no page errors: ' + errs.join('; '));
  await browser.close();
  console.log('v495.cjs: ALL PASS');
})().catch(function (e) { console.error(e); process.exit(1); });
