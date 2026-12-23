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

// In-memory hub-and-client transport simulating multi-slot rooms keyed by sync code
function makeBus(opts) {
  opts = opts || {};
  var hubs = {}; // code -> { id, h, clients: { peerId: { h, open } } }
  var seq = 0;
  function maybeDrop(from, to, msg) {
    return typeof opts.drop === 'function' ? !!opts.drop(from, to, msg) : false;
  }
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
          if (maybeDrop('hub', peerId, msg)) return true;
          var copy = JSON.parse(JSON.stringify(msg));
          setTimeout(function () { if (cl.open) cl.h.message('hub', copy); }, 0);
          return true;
        },
        dropPeer: function (peerId) {
          var cl = room.clients[peerId];
          if (!cl || !cl.open) return;
          cl.open = false;
          delete room.clients[peerId];
          setTimeout(function () { h.peerLeave(peerId); cl.h.peerLeave('hub'); }, 0);
        },
        peerIds: function () {
          return Object.keys(room.clients).filter(function (id) { return room.clients[id].open; });
        },
        isAlive: function () { return !closed; },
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
        if (maybeDrop(myId, 'hub', msg)) return true;
        var copy = JSON.parse(JSON.stringify(msg));
        setTimeout(function () { if (hubs[code] === room && entry.open) room.h.message(myId, copy); }, 0);
        return true;
      },
      dropPeer: function (peerId) {
        if (peerId !== 'hub' || !entry.open) return;
        entry.open = false;
        delete room.clients[myId];
        setTimeout(function () {
          h.peerLeave('hub');
          if (hubs[code] === room) room.h.peerLeave(myId);
        }, 0);
      },
      peerIds: function () { return entry.open ? ['hub'] : []; },
      isAlive: function () { return !closed; },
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

function makeDevice(bus, initData, clockRef, extra) {
  var st = makeStore(initData);
  var applied = [];
  var s = Sync.create(Object.assign({
    storage: st,
    transport: bus.connect,
    available: function () { return true; },
    now: function () { return clockRef.t++; },
    onApply: function (keys) { applied.push(keys); }
  }, extra || {}));
  s.ready();
  return { s: s, st: st, applied: applied };
}

// Simulated PeerJS server with optional ghosted slot-0 ID to test defaultTransport directly
async function testDefaultTransportMultiSlot() {
  var origPeer = global.Peer;
  var origWin = global.window;
  var registry = {}; // id -> fakePeer
  var ghosts = {};   // id -> true (occupied, never answers)

  function FakeConn(fromId, toId) {
    var ev = {};
    this.peer = toId;
    this.open = false;
    this._ev = ev;
    this._from = fromId;
  }
  FakeConn.prototype.on = function (k, fn) { (this._ev[k] = this._ev[k] || []).push(fn); };
  FakeConn.prototype.emit = function (k, v) { (this._ev[k] || []).slice().forEach(function (f) { f(v); }); };
  FakeConn.prototype.send = function (msg) {
    var self = this;
    if (!self.open || !self._pair || !self._pair.open) return;
    var copy = JSON.parse(JSON.stringify(msg));
    setTimeout(function () { if (self._pair.open) self._pair.emit('data', copy); }, 2);
  };
  FakeConn.prototype.close = function () {
    if (!this.open && this._closed) return;
    this._closed = true;
    this.open = false;
    this.emit('close');
    if (this._pair && !this._pair._closed) {
      this._pair._closed = true;
      this._pair.open = false;
      var p = this._pair;
      setTimeout(function () { p.emit('close'); }, 2);
    }
  };

  function FakePeer(id, opts) {
    if (typeof id === 'object') { opts = id; id = undefined; }
    var self = this;
    this._ev = {};
    this.open = false;
    this.disconnected = false;
    this.destroyed = false;
    this.id = id || ('rnd-' + Math.random().toString(36).slice(2, 8));
    setTimeout(function () {
      if (self.destroyed) return;
      if (ghosts[self.id] || registry[self.id]) {
        self.emit('error', { type: 'unavailable-id' });
        return;
      }
      registry[self.id] = self;
      self.open = true;
      self.emit('open', self.id);
    }, 5);
  }
  FakePeer.prototype.on = function (k, fn) { (this._ev[k] = this._ev[k] || []).push(fn); };
  FakePeer.prototype.emit = function (k, v) { (this._ev[k] = this._ev[k] || []).slice().forEach(function (f) { f(v); }); };
  FakePeer.prototype.connect = function (toId) {
    var self = this;
    var c1 = new FakeConn(self.id, toId);
    if (ghosts[toId]) return c1; // silently stalls (ghost peer)
    var target = registry[toId];
    if (!target) {
      setTimeout(function () {
        if (!self.destroyed) self.emit('error', { type: 'peer-unavailable', message: 'Could not connect to peer ' + toId });
      }, 5);
      return c1;
    }
    var c2 = new FakeConn(toId, self.id);
    c1._pair = c2; c2._pair = c1;
    setTimeout(function () {
      if (self.destroyed || target.destroyed || c1._closed || c2._closed) return;
      c1.open = true; c2.open = true;
      target.emit('connection', c2);
      c1.emit('open');
      c2.emit('open');
    }, 10);
    return c1;
  };
  FakePeer.prototype.reconnect = function () { this.disconnected = false; };
  FakePeer.prototype.destroy = function () {
    this.destroyed = true;
    this.open = false;
    if (registry[this.id] === this) delete registry[this.id];
  };

  global.window = {
    Peer: FakePeer,
    RTCPeerConnection: function () {},
    BGOnline: {
      available: function () { return true; },
      fetchIceServers: function (cb) { cb({ debug: 0, hasTurn: false }); }
    }
  };

  try {
    var code = 'GHOST1';
    ghosts['bgp-sync-' + code + '-0'] = true; // slot 0 is ghosted!
    var clk = { t: 5000000 };
    var stA = makeStore({ bgp_meta: JSON.stringify({ coins: 88 }) });
    var stB = makeStore({});
    var A = Sync.create({ storage: stA, now: function () { return clk.t++; } });
    var B = Sync.create({ storage: stB, now: function () { return clk.t++; } });
    A.ready(); B.ready();
    A.enable(code, 'create');
    await wait(60);
    assert.strictEqual(A.info().slot, 1, 'A should bypass ghost slot 0 and take slot 1');
    B.enable(code, 'join');
    await wait(60);
    assert.strictEqual(B.info().slot, 2, 'B should take slot 2');
    // B will probe slot 0 (timeout 6.5s) then slot 1 (connects to A!)
    await wait(6850);
    assert.strictEqual(A.info().status, 'connected', 'A connected via slot 1 despite ghost slot 0');
    assert.strictEqual(B.info().status, 'connected', 'B connected via slot 2 despite ghost slot 0');
    assert.strictEqual(A.info().devices, 2, 'A counts 2 devices');
    assert.strictEqual(B.info().devices, 2, 'B counts 2 devices');
    assert.strictEqual(JSON.parse(stB.getItem('bgp_meta')).coins, 88, 'B synced coins from A despite ghost slot 0');
    A.destroy(); B.destroy();
  } finally {
    global.Peer = origPeer;
    global.window = origWin;
  }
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

  // 2. Device A creates code with full data; Device B (empty) joins -> 3-way handshake -> both connected & synced
  var A = makeDevice(bus, {
    bgp_meta: JSON.stringify({ coins: 350, ball: 'gold', profiles: [{ name: 'Minh', color: 0 }] }),
    bgp_prefs: JSON.stringify({ music: false, sound: true, theme: 'dark' }),
    bgp_history: JSON.stringify([{ id: 'h1', score: [5, 2] }]),
    bgp_customs: JSON.stringify([{ id: 'c1', name: 'Sân Bay' }]),
    bgp_derbies: JSON.stringify([{ id: 'd1', name: 'Derby Nhà' }]),
    bgp_trainingBest: JSON.stringify({ goalline: 9 }),
    bgp_trainingCfg: JSON.stringify({ ballX: 1200 }),
    unrelated: 'keep'
  }, clock);
  assert.strictEqual(A.s.enable(code, 'create'), true);
  await wait(40);
  assert.strictEqual(A.s.info().role, 'hub');
  assert.strictEqual(A.s.info().status, 'waiting');

  var B = makeDevice(bus, { unrelated: 'stayB' }, clock);
  assert.strictEqual(B.s.enable(code, 'join'), true);
  await wait(100);
  assert.strictEqual(B.s.info().role, 'client');
  assert.strictEqual(A.s.info().status, 'connected', 'A verified connected');
  assert.strictEqual(B.s.info().status, 'connected', 'B verified connected');
  assert.strictEqual(B.s.info().devices, 2);
  assert.strictEqual(A.s.info().devices, 2);
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_meta')).coins, 350, 'B got coins from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_meta')).ball, 'gold', 'B got ball from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_prefs')).theme, 'dark', 'B got prefs from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_history')).length, 1, 'B got history from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_customs'))[0].name, 'Sân Bay', 'B got customs from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_derbies'))[0].name, 'Derby Nhà', 'B got derbies from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_trainingBest')).goalline, 9, 'B got trainingBest from A');
  assert.strictEqual(JSON.parse(B.st.getItem('bgp_trainingCfg')).ballX, 1200, 'B got trainingCfg from A');
  assert.strictEqual(B.st.getItem('unrelated'), 'stayB', 'unrelated key untouched');

  // 3. Third device C joins -> devs broadcast = 3; changes on B propagate to A and C
  var C = makeDevice(bus, {}, clock);
  C.s.enable(code, 'join');
  await wait(100);
  assert.strictEqual(A.s.info().devices, 3, 'A sees 3 devices');
  assert.strictEqual(B.s.info().devices, 3, 'B sees 3 devices');
  assert.strictEqual(C.s.info().devices, 3, 'C sees 3 devices');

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

  // 5. Large payload (> 28 KB bgp_history) is chunked and reassembled accurately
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

  // 6. Deletion propagates
  B.st.setItem('bgp_customs', '[]');
  B.s.notify('bgp_customs');
  await wait(260);
  assert.strictEqual(A.st.getItem('bgp_customs'), '[]', 'A received deletion');
  assert.strictEqual(C.st.getItem('bgp_customs'), '[]', 'C received deletion');

  // 7. Device with a DIFFERENT code is completely isolated
  var otherCode = code === 'XXXXXX' ? 'YYYYYY' : 'XXXXXX';
  var D = makeDevice(bus, { bgp_meta: JSON.stringify({ coins: 9999 }) }, clock);
  D.s.enable(otherCode, 'create');
  await wait(100);
  assert.strictEqual(JSON.parse(A.st.getItem('bgp_meta')).coins, 500, 'A unaffected by different code');
  assert.strictEqual(JSON.parse(D.st.getItem('bgp_meta')).coins, 9999, 'D unaffected by A/B/C');

  // 8. Manual .txt export/import excludes sync internal keys and preserves sync link
  var exp = Meta.exportStorage(A.st).d;
  assert.strictEqual(exp.bgp_syncCode, undefined, 'exportStorage excludes bgp_syncCode');
  assert.strictEqual(exp.bgp_syncMeta, undefined, 'exportStorage excludes bgp_syncMeta');
  var restored = Object.assign({}, exp, { bgp_meta: { coins: 777 } });
  Meta.applySave(restored, A.st);
  assert.strictEqual(A.st.getItem('bgp_syncCode'), code, 'applySave preserves bgp_syncCode');
  assert.ok(A.st.getItem('bgp_syncMeta'), 'applySave preserves bgp_syncMeta');
  assert.strictEqual(JSON.parse(A.st.getItem('bgp_meta')).coins, 777);

  // 9. Hub disconnects -> explicit bye -> clients reconnect automatically and promote a new hub
  A.s.disable();
  await wait(3200);
  assert.strictEqual(B.s.info().status, 'connected', 'B reconnected without A');
  assert.strictEqual(C.s.info().status, 'connected', 'C reconnected without A');
  assert.ok(B.s.info().devices === 2 && C.s.info().devices === 2, 'B and C see 2 devices after failover (got ' + B.s.info().devices + ', ' + C.s.info().devices + ')');
  B.st.setItem('bgp_derbies', JSON.stringify([{ id: 'd2', name: 'Derby Mới' }]));
  B.s.notify('bgp_derbies');
  await wait(260);
  assert.strictEqual(JSON.parse(C.st.getItem('bgp_derbies'))[0].name, 'Derby Mới', 'C synced with B after hub failover');

  // 10. Asymmetric one-way drop: CANNOT show connected on either side while handshake is blocked!
  var dropBus = makeBus({
    drop: function (from, to, msg) {
      if (msg.t === 'synack' || msg.t === 'ack') return true; // block reverse confirmation
      return false;
    }
  });
  var X = makeDevice(dropBus, {}, clock, { hsRetryMs: 80, hsTimeoutMs: 400 });
  var Y = makeDevice(dropBus, {}, clock, { hsRetryMs: 80, hsTimeoutMs: 400 });
  X.s.enable('ONEWAY', 'create');
  await wait(30);
  Y.s.enable('ONEWAY', 'join');
  await wait(160);
  assert.notStrictEqual(X.s.info().status, 'connected', 'X must NOT report connected without 2-way handshake');
  assert.notStrictEqual(Y.s.info().status, 'connected', 'Y must NOT report connected without 2-way handshake');
  assert.strictEqual(X.s.info().status, 'handshake', 'X stays in handshake state');
  assert.strictEqual(Y.s.info().status, 'handshake', 'Y stays in handshake state');
  await wait(400);
  assert.notStrictEqual(X.s.info().status, 'connected', 'X drops failed handshake cleanly');
  assert.notStrictEqual(Y.s.info().status, 'connected', 'Y drops failed handshake cleanly');

  // 11. Real-time pong mismatch (one side thinks verified, other doesn't) converges automatically
  var oneAckDropped = true;
  var healBus = makeBus({
    drop: function (from, to, msg) {
      if (oneAckDropped && msg.t === 'ack' && to === 'hub') { oneAckDropped = false; return true; }
      if (oneAckDropped === false && msg.t === 'synack' && to !== 'hub') return false;
      return false;
    }
  });
  var P = makeDevice(healBus, {}, clock, { hsRetryMs: 80, hsTimeoutMs: 1200, pingMs: 100, pongTimeoutMs: 1000 });
  var Q = makeDevice(healBus, {}, clock, { hsRetryMs: 80, hsTimeoutMs: 1200, pingMs: 100, pongTimeoutMs: 1000 });
  P.s.enable('HEAL01', 'create');
  await wait(30);
  Q.s.enable('HEAL01', 'join');
  await wait(250);
  assert.strictEqual(P.s.info().status, 'connected', 'P converged to connected');
  assert.strictEqual(Q.s.info().status, 'connected', 'Q converged to connected');

  // 12. Real defaultTransport multi-slot discovery when slot 0 is ghosted on PeerJS
  await testDefaultTransportMultiSlot();

  // Cleanup
  A.s.destroy(); B.s.destroy(); C.s.destroy(); D.s.destroy();
  X.s.destroy(); Y.s.destroy(); P.s.destroy(); Q.s.destroy();
  console.log('sync.cjs: ALL PASS (3-way handshake, one-way block guard, self-heal, ghost slot-0 bypass, bigHistory=' + bigRaw.length + ' bytes, hub failover ok)');
}

run().catch(function (e) { console.error(e); process.exit(1); });
