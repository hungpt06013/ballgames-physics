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

  // 2. Rating rebalance check: Dihfish vs Bot Khó P4 from user screenshot (no clearances)
  var rtRes = await page.evaluate(function () {
    var d = __api.rate(
      { goals: 2, saves: 2, blocks: 8, shots: 2, touches: 36, own: 2 }, 1, 1,
      { mins: 3, total: 13, against: 6, n: 4, on: 24, oppOn: 48, pOn: 2, pOppOn: 24, terr: 0.53, oppG: 1.5 }
    );
    var p2 = __api.rate(
      { goals: 3, saves: 1, blocks: 9, shots: 22, touches: 48, own: 1 }, 1, 1,
      { mins: 3, total: 13, against: 6, n: 4, on: 24, oppOn: 48, pOn: 22, pOppOn: 24, terr: 0.53, oppG: 1.5 }
    );
    var p3 = __api.rate(
      { goals: 0, saves: 3, blocks: 10, shots: 27, touches: 58, own: 1 }, -1, -1,
      { mins: 3, total: 13, against: 7, n: 4, on: 48, oppOn: 24, pOn: 27, pOppOn: 12, terr: 0.47, oppG: 2.5 }
    );
    var p4 = __api.rate(
      { goals: 3, saves: 4, blocks: 9, shots: 21, touches: 52, own: 1 }, -1, -1,
      { mins: 3, total: 13, against: 7, n: 4, on: 48, oppOn: 24, pOn: 21, pOppOn: 12, terr: 0.47, oppG: 2.5 }
    );
    return { d: d, p2: p2, p3: p3, p4: p4 };
  });
  assert.ok(rtRes.p4 > rtRes.d + 0.5, 'P4 should clearly outrate Dihfish: ' + JSON.stringify(rtRes));
  console.log('ok   rebalanced ratings: Dihfish ' + rtRes.d + ', P2 ' + rtRes.p2 + ', P3 ' + rtRes.p3 + ', P4 ' + rtRes.p4);

  // 3. Play a real 1-point match & verify 🧹 Phá bóng is completely removed from #resultStats & fullvid UI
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

  var uiCheck = await page.evaluate(function () {
    var hs = Array.prototype.slice.call(document.querySelectorAll('#resultStats .pstats .ph'));
    var trows = Array.prototype.slice.call(document.querySelectorAll('#resultStats .trow')).map(function (e) { return e.textContent; });
    return {
      hasClearCol: hs.some(function (h) { return h.title === 'Phá bóng' || h.textContent === '🧹'; }),
      hasClearRow: trows.some(function (t) { return t.indexOf('Phá bóng') >= 0; }),
      hasClearBtn: !!document.getElementById('fvClearBtn')
    };
  });
  assert.strictEqual(uiCheck.hasClearCol, false, 'statsTable must NOT include 🧹 Phá bóng column');
  assert.strictEqual(uiCheck.hasClearRow, false, 'teamPanel must NOT include Phá bóng row');
  assert.strictEqual(uiCheck.hasClearBtn, false, '#fvClearBtn must NOT exist');
  console.log('ok   statsTable, teamPanel, and #fvClearBtn have zero clearance remnants');

  // 4. Verify source removed all clearance tracking & admin clear labels, while keeping fvShownT
  var gameSrc = fs.readFileSync(path.resolve(__dirname, '../www/game.js'), 'utf8');
  assert.ok(gameSrc.indexOf("statAdd(f.by, 'clears')") < 0, 'clearance statAdd removed');
  assert.ok(gameSrc.indexOf("fullRecEvent('clear'") < 0, 'clearance fullRecEvent removed');
  assert.ok(gameSrc.indexOf("not_clear:") < 0 && gameSrc.indexOf("missed_clear:") < 0, 'admin clear labels removed');
  assert.ok(gameSrc.indexOf('fv.t / fv.dur) * fv.displayDur') >= 0, 'fvShownT scales proportionally');
  console.log('ok   all clearance stats/events/admin hooks removed and fvShownT verified');

  assert.strictEqual(errs.length, 0, 'no page errors: ' + errs.join('; '));
  await browser.close();
  console.log('v495.cjs: ALL PASS');
})().catch(function (e) { console.error(e); process.exit(1); });
