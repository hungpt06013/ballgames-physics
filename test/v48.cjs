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

  // Seed a training best record before first load to verify the persistence bug fix
  await page.addInitScript(function () {
    if (!sessionStorage.getItem('seeded_v48')) {
      sessionStorage.setItem('seeded_v48', '1');
      localStorage.setItem('bgp_trainingBest', JSON.stringify({ goalline: 7 }));
      localStorage.setItem('bgp_meta', JSON.stringify({ tutorialSkipped: true, coins: 123 }));
    }
  });

  await page.goto(fileUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);

  // 1. Version matches android/version.env (4.8)
  var vn = (fs.readFileSync(path.resolve(__dirname, '../android/version.env'), 'utf8').match(/VERSION_NAME=(\S+)/) || [])[1];
  var verText = await page.textContent('#menuVer');
  assert.strictEqual(verText, 'v' + vn, 'menuVer matches android/version.env');
  assert.strictEqual(await page.evaluate(function () { return window.__api.version; }), vn);
  console.log('ok   menu version shows v' + vn);

  // 2. Training best record persists (fixed store -> load bug)
  await page.click('[data-act="training"]');
  await page.waitForTimeout(150);
  var bestTxt = await page.textContent('#trainList');
  assert.ok(bestTxt.indexOf('7') >= 0, 'training best record 7 should be displayed, got: ' + bestTxt);
  var storedBest = await page.evaluate(function () { return JSON.parse(localStorage.getItem('bgp_trainingBest')); });
  assert.strictEqual(storedBest.goalline, 7, 'bgp_trainingBest must not be wiped on load');
  await page.click('#training [data-act="back"]');
  console.log('ok   training best persists across load (bgp_trainingBest.goalline = 7)');

  // 3. Settings -> Sync dialog -> Create code
  await page.click('[data-act="settings"]');
  await page.waitForTimeout(150);
  assert.ok(await page.isVisible('#syncOpenBtn'), 'syncOpenBtn visible in settings');
  assert.strictEqual(await page.isVisible('#syncBtn'), false, 'menu sync chip hidden when off');
  await page.click('#syncOpenBtn');
  await page.waitForTimeout(150);

  // Short code rejected cleanly
  await page.fill('.syncInRow input', 'AB');
  await page.click('.syncInRow button');
  var errTxt = await page.textContent('#dlgBody .cuErr');
  assert.ok(errTxt.indexOf('4') >= 0, 'short code error shown: ' + errTxt);
  console.log('ok   invalid short sync code rejected cleanly');

  // Create a new code
  await page.click('#dlgBody .cuCodeBox > .btn.green');
  await page.waitForTimeout(200);
  var code = (await page.textContent('#dlgBody .syncCode')).trim();
  assert.ok(/^[A-HJ-NP-Z2-9]{6}$/.test(code), 'valid 6-char sync code created: ' + code);
  var statusAfter = await page.textContent('#syncStatusTxt');
  assert.ok(statusAfter.indexOf(code) >= 0, 'settings status shows code');
  await page.click('#dlgBtns .btn');
  await page.click('#settings [data-act="back"]');
  await page.waitForTimeout(150);
  assert.ok(await page.isVisible('#syncBtn'), 'menu sync chip visible when enabled');
  console.log('ok   create sync code ' + code + ' updates settings & menu chip');

  // 4. Reload keeps sync code active
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  assert.strictEqual(await page.evaluate(function () { return window.BGSync.code(); }), code, 'sync code survives reload');
  assert.ok(await page.isVisible('#syncBtn'), 'menu sync chip stays visible after reload');
  console.log('ok   sync code survives page reload');

  // 5. Disable sync cleanly
  await page.click('#syncBtn');
  await page.waitForTimeout(150);
  await page.click('#dlgBody .btn.red');
  await page.waitForTimeout(150);
  assert.strictEqual(await page.evaluate(function () { return window.BGSync.code(); }), '', 'sync disabled');
  await page.click('#dlgBtns .btn');
  await page.waitForTimeout(100);
  assert.strictEqual(await page.isVisible('#syncBtn'), false, 'menu sync chip hidden after disabling');
  console.log('ok   disabling sync cleans up UI and storage');

  assert.strictEqual(errs.length, 0, 'no page errors: ' + errs.join('; '));
  console.log('ok   no page errors');
  await browser.close();
  console.log('v48.cjs: ALL PASS');
})().catch(function (e) { console.error(e); process.exit(1); });
