'use strict';
var assert = require('assert');
var Sync = require('../www/sync.js');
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

// In-memory hub-and-client transport simulating PeerJS rooms keyed by sync code
function makeBus() {
  var hubs = {}; // code -> { id, h, clients: { peerId: { h, open } } }
  var seq = 0;
  function connect(code, h) {
    var closed = false;
    var room = hubs[code];
    if (!room) {
      room = hubs[code] = { id: 'hub', h: h, clients: {} };
      setTimeout(function () { if (!closed) h.ready('hub'); }, 0);
      return {
        send: function (peerId, msg) {
          var cl = room.clients[peerId];
          if (closed || !cl || !cl.open) return false;
          var copy = JSON.parse(JSON.stringify(msg));
          setTimeout(function () { if (cl.open) cl.h.message('hub', copy); }, 0);
          return true;
        },
        peerIds: function () {
          return Object.keys(room.clients).filter(function (id) { return room.clients[id].open; });
        },
        close: function () {
          if (closed) return;
          closed = true;
          if (hubs[code] === room) delete hubs[code];
          Object.keys(room.clients).forEach(function (id) {
            var cl = room.clients[id];
            if (cl.open) {
              cl.open = false;
              setTimeout(function () { cl.h.peerLeave('hub'); cl.h.closed('closed'); }, 0);
            }
          });
        }
      };
    }
    var myId = 'c' + (++seq);
    var entry = { h: h, open: true };
    room.clients[myId] = entry;
    setTimeout(function () {
      if (closed || !entry.open) return;
      h.ready('client');
      h.peerJoin('hub');
      room.h.peerJoin(myId);
    }, 0);
    return {
      send: function (peerId, msg) {
        if (closed || !entry.open || peerId !== 'hub') return false;
        var copy = JSON.parse(JSON.stringify(msg));
        setTimeout(function () { if (hubs[code] === room) room.h.message(myId, copy); }, 0);
        return true;
      },
      peerIds: function () { return entry.open ? ['hub'] : []; },
      close: function () {
        if (closed) return;
        closed = true;
        entry.open = false;
        delete room.clients[myId];
        setTimeout(function () { if (hubs[code] === room) room.h.peerLeave(myId); }, 0);
      }
    };
  }
  return { connect: connect, hubs: hubs };
}

function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function makeDevice(bus, initData, clockRef) {
  var st = makeStore(initData);
  var applied = [];
  var s = Sync.create({
    storage: st,
    transport: bus.connect,
    available: function () { return true; },
    now: function () { return clockRef.t++; },
    onApply: function (keys) { applied.push(keys); }
  });
  s.ready();
  return { s: s, st: st, applied: applied };
}

async function run() {
  var bus = makeBus();
  var clock = { t: 1000000 };

  // 1. Code helpers
  var code = Sync.newCode();
  assert.ok(/^[A-HJ-NP-Z2-9]{6}$/.test(code), 'generated code readable 6 chars: ' + code);
  assert.strictEqual(Sync.cleanCode('  k7-m9 p2! '), 'K7M9P2');
  assert.strictEqual(Sync.validCode('ABC'), false);
  assert.strictEqual(Sync.validCode('ABCD'), true);

  // 2. Device A creates code with full data; Device B (empty) joins -> automatically receives everything
  var A = makeDevice(bus, {
    bgp_meta: JSON.stringify({ coins: 350, ball: 'gold', profiles: [{ name: 'Minh', color: 0 }] }),
    bgp_prefs: JSON.stringify({ music: false, sound: true, theme: 'dark' }),
    bgp_history: JSON.stringify([{ id: 'h1', score: [5, 2] }]),
    bgp_customs: JSON.stringify([{ id: 'c1', name: 'Sân Bay' }]),
    bgp_derbies: JSON.stringify([{ id: 'd1', name: 'Derby Nhà' }]),
    bgp_trainingBest: JSON.stringify({ goalline: 9 }),
    unrelated: 'keep'
  }, clock);
  assert.strictEqual(A.s.enable(code, 'create'), true);
  await wait(40);
  assert.strictEqual(A.s.info().role, 'hub');

  var B = makeDevice(bus, { unrelated: 'stayB' }, clock);
  assert.strictEqual(B.s.enable(code, 'join'), true);
  await wait(80);
  assert.strictEqual(B.s.info().role, 'client');
  assert.strictEqual(B.s.info().devices, 2);
  assert.strictEqual(A.s.info().devices, 2);
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_meta')).coins, 350, 'B got coins from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_meta')).ball, 'gold', 'B got ball from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_prefs')).theme, 'dark', 'B got prefs from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_history')).length, 1, 'B got history from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_customs'))[0].name, 'Sân Bay', 'B got customs from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_derbies'))[0].name, 'Derby Nhà', 'B got derbies from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_trainingBest')).goalline, 9, 'B got trainingBest from A');
  assert.strictEqual(B.st.getItem('unrelated'), 'stayB', 'unrelated key untouched');

  // 3. Third device C joins -> hub broadcasts live count = 3; changes on B propagate to both A and C
  var C = makeDevice(bus, {}, clock);
  C.s.enable(code, 'join');
  await wait(80);
  assert.strictEqual(A.s.info().devices, 3, 'A sees 3 devices');
  assert.strictEqual(B.s.info().devices, 3, 'B sees 3 devices');
  assert.strictEqual(C.s.info().devices, 3, 'C sees 3 devices');

  // B earns coins & buys skin -> notify -> A and C update automatically
  B.st.setItem('bgp_meta', JSON.stringify({ coins: 500, ball: 'glass', profiles: [{ name: 'Minh', color: 0 }] }));
  B.s.notify('bgp_meta');
  await wait(260);
  assert.strictEqual(JSON.parse(A.st.getItem('bgp_meta')).coins, 500, 'A got B coins');
  assert.strictEqual(JSON.parse(C.st.getItem('bgp_meta')).ball, 'glass', 'C got B ball via hub fan-out');

  // 4. Simultaneous edits to DIFFERENT keys -> both survive (per-key LWW)
  A.st.setItem('bgp_prefs', JSON.stringify({ music: true, sound: false, theme: 'light' }));
  A.s.notify('bgp_prefs');
  C.st.setItem('bgp_trainingBest', JSON.stringify({ goalline: 22 }));
  C.s.notify('bgp_trainingBest');
  await wait(260);
  assert.strictEqual(JSON.parse(A.st.getItem('bgp_trainingBest')).goalline, 22, 'A got C trainingBest');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_trainingBest')).goalline, 22, 'B got C trainingBest');
  assert.strictEqual(JSON.parse(C.st.getItem('bgp_prefs')).theme, 'light', 'C got A prefs');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_prefs')).sound, false, 'B got A sound pref');

  // 5. Large payload (> 32 KB bgp_history) is chunked and reassembled accurately
  var bigHist = [];
  for (var i = 0; i < 600; i++) {
    bigHist.push({ id: 'm' + i, date: 1700000000000 + i, note: 'Trận đấu thử nghiệm số ' + i + ' bóng đá siêu kinh điển' });
  }
  var bigRaw = JSON.stringify(bigHist);
  assert.ok(bigRaw.length > 40000, 'payload larger than chunk size: ' + bigRaw.length);
  A.st.setItem('bgp_history', bigRaw);
  A.s.notify('bgp_history');
  await wait(300);
  assert.strictEqual(B.st.getItem('bgp_history'), bigRaw, 'B received exact large chunked history');
  assert.strictEqual(C.st.getItem('bgp_history'), bigRaw, 'C received exact large chunked history');

  // 6. Deletion (removing a custom sport) propagates
  B.st.setItem('bgp_customs', '[]');
  B.s.notify('bgp_customs');
  await wait(260);
  assert.strictEqual(A.st.getItem('bgp_customs'), '[]', 'A received deletion');
  assert.strictEqual(C.st.getItem('bgp_customs'), '[]', 'C received deletion');

  // 7. Device with a DIFFERENT code is completely isolated
  var otherCode = code === 'XXXXXX' ? 'YYYYYY' : 'XXXXXX';
  var D = makeDevice(bus, { bgp_meta: JSON.stringify({ coins: 9999 }) }, clock);
  D.s.enable(otherCode, 'create');
  await wait(80);
  assert.strictEqual(JSON.parse(A.st.getItem('bgp_meta')).coins, 500, 'A unaffected by different code');
  assert.strictEqual(JSON.parse(D.st.getItem('bgp_meta')).coins, 9999, 'D unaffected by A/B/C');

  // 8. Manual .txt export/import ignores sync internal keys and preserves sync link
  var exp = Meta.exportStorage(A.st).d;
  assert.strictEqual(exp.bgp_syncCode, undefined, 'exportStorage excludes bgp_syncCode');
  assert.strictEqual(exp.bgp_syncMeta, undefined, 'exportStorage excludes bgp_syncMeta');
  var restored = Object.assign({}, exp, { bgp_meta: { coins: 777 } });
  Meta.applySave(restored, A.st);
  assert.strictEqual(A.st.getItem('bgp_syncCode'), code, 'applySave preserves bgp_syncCode');
  assert.ok(A.st.getItem('bgp_syncMeta'), 'applySave preserves bgp_syncMeta');
  assert.strictEqual(JSON.parse(A.st.getItem('bgp_meta')).coins, 777);

  // 9. Hub disconnects -> clients reconnect automatically and promote a new hub
  A.s.disable();
  await wait(3200);
  assert.ok(B.s.info().devices === 2 && C.s.info().devices === 2, 'B and C reconnected without A (got ' + B.s.info().devices + ', ' + C.s.info().devices + ')');
  B.st.setItem('bgp_derbies', JSON.stringify([{ id: 'd2', name: 'Derby Mới' }]));
  B.s.notify('bgp_derbies');
  await wait(260);
  assert.strictEqual(JSON.parse(C.st.getItem('bgp_derbies'))[0].name, 'Derby Mới', 'C synced with B after hub failover');

  // Cleanup
  A.s.destroy(); B.s.destroy(); C.s.destroy(); D.s.destroy();
  console.log('sync.cjs: ALL PASS (bigHistory=' + bigRaw.length + ' bytes, hub failover ok)');
}

run().catch(function (e) { console.error(e); process.exit(1); });
