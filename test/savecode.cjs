'use strict';
var assert = require('assert');
var Meta = require('../www/meta.js');

function makeStore(init) {
  var m = Object.assign({}, init || {});
  return {
    get length() { return Object.keys(m).length; },
    key: function (i) { return Object.keys(m)[i] || null; },
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem: function (k, v) { m[k] = String(v); },
    removeItem: function (k) { delete m[k]; },
    _raw: m
  };
}

async function run() {
  var src = makeStore({
    other_key: 'keep_me',
    bgp_meta: JSON.stringify({ coins: 420, ball: 'gold', profiles: [{ name: 'Tuấn Anh', color: 1 }] }),
    bgp_prefs: JSON.stringify({ music: false, sfx: true, dark: true }),
    bgp_history: JSON.stringify([{ id: 'm1', scores: [3, 1] }, { id: 'm2', scores: [2, 2] }]),
    bgp_customs: JSON.stringify([{ id: 'c1', name: 'Bóng Đá Siêu Cấp', icon: '⚡' }]),
    bgp_customMeta: JSON.stringify({ c1: { plays: 7 } }),
    bgp_customView: JSON.stringify({ sort: 'plays' }),
    bgp_derbies: JSON.stringify([{ id: 'd1', name: 'Siêu Kinh Điển' }]),
    bgp_trainingBest: JSON.stringify({ save: 12 }),
    bgp_trainingCfg: JSON.stringify({ sideCount: 2 })
  });

  var code = await Meta.encodeSave(src);
  assert.ok(/^B1[zj][A-Za-z0-9_-]+\.[0-9a-z]{4}$/.test(code), 'valid code format: ' + code.slice(0, 20));

  var shortCode = await Meta.encodeSave(src, { skipHistory: true });
  var metaOnly = makeStore({ bgp_meta: JSON.stringify({ coins: 420, ball: 'gold', owned: { hat: { none: 1, cap: 1, crown: 1 }, ball: { classic: 1, gold: 1 } } }) });
  var metaCode = await Meta.encodeSave(metaOnly);

  var decoded = await Meta.decodeSave(code);
  assert.ok(decoded, 'decoded should not be null');
  assert.strictEqual(decoded.other_key, undefined, 'non-bgp keys must not be exported');
  assert.strictEqual(decoded.bgp_meta.owned.hat.none, 1, 'default owned item restored');
  assert.strictEqual(decoded.bgp_meta.profiles.length, 4, '4 profiles restored');
  assert.strictEqual(decoded.bgp_meta.profiles[0].name, 'Tuấn Anh', 'profile name restored');

  var sum = Meta.summarizeSave(decoded);
  assert.deepStrictEqual(sum, { coins: 420, matches: 2, customs: 1, derbies: 1, trainBest: 12 });

  // Corrupted / truncated codes must fail cleanly
  assert.strictEqual(await Meta.decodeSave(code.slice(0, -1)), null, 'truncated code rejected');
  assert.strictEqual(await Meta.decodeSave(code.slice(0, -1) + (code.slice(-1) === 'a' ? 'b' : 'a')), null, 'bad checksum rejected');
  assert.strictEqual(await Meta.decodeSave('not-a-code'), null, 'garbage rejected');

  // Whitespace / newlines in pasted code must still decode
  var spaced = code.slice(0, 20) + '\n  ' + code.slice(20);
  assert.ok(await Meta.decodeSave(spaced), 'whitespace-tolerant decode');

  // Apply onto another device that had old bgp_* data and an unrelated key
  var dst = makeStore({
    other_key: 'stay_here',
    bgp_meta: JSON.stringify({ coins: 5 }),
    bgp_old_removed: JSON.stringify({ stale: true })
  });
  assert.strictEqual(Meta.applySave(decoded, dst), true);
  assert.strictEqual(dst.getItem('other_key'), 'stay_here', 'non-bgp key preserved');
  assert.strictEqual(dst.getItem('bgp_old_removed'), null, 'stale bgp_* key removed');
  assert.strictEqual(JSON.parse(dst.getItem('bgp_meta')).coins, 420);
  assert.strictEqual(JSON.parse(dst.getItem('bgp_history')).length, 2);
  assert.strictEqual(JSON.parse(dst.getItem('bgp_customs'))[0].name, 'Bóng Đá Siêu Cấp');
  assert.strictEqual(JSON.parse(dst.getItem('bgp_derbies'))[0].name, 'Siêu Kinh Điển');
  assert.strictEqual(JSON.parse(dst.getItem('bgp_trainingBest')).save, 12);

  console.log('savecode.cjs: ALL PASS (full=' + code.length + ', skipHistory=' + shortCode.length + ', metaOnly=' + metaCode.length + ')');
}

run().catch(function (e) { console.error(e); process.exit(1); });
