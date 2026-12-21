/* Ballgames Physics – the online connection. Rooms run on PeerJS: the devices talk to each other directly (WebRTC);
 * the free PeerJS server only helps them find each other (and relays when two networks can't reach each other).
 * No account, nothing to pay. Two channels per guest: 'r' reliable and in order (the room, rounds), 'u' unordered
 * (presses, states, pings: a late one doesn't hold the others up). */
(function () {
  'use strict';
  var PREFIX = 'bgp-room-', ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', CODE_LEN = 5;
  function newCode() { var s = ''; for (var i = 0; i < CODE_LEN; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }
  function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN); }
  var TURN_WORKER_URL = 'https://bgp-turn.hungpt0604.workers.dev/';
  var FALLBACK_ICE = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];
  var iceCache = null, iceCacheAt = 0, icePending = {}, iceSeq = 0;
  var ICE_CACHE_MS = 15 * 60 * 1000;
  window.__turnCb = function (id, b64) {
    var fn = icePending[id];
    if (!fn) return;
    delete icePending[id];
    var data = null;
    try {
      var txt = b64 ? atob(b64) : '';
      data = txt ? JSON.parse(txt) : null;
    } catch (e) { data = null; }
    fn(data);
  };
  function makeIceOpts(turnList) {
    var hasTurn = Array.isArray(turnList) && turnList.length > 0;
    var servers = hasTurn ? FALLBACK_ICE.concat(turnList) : FALLBACK_ICE;
    return { debug: 0, hasTurn: hasTurn, config: { iceServers: servers, iceCandidatePoolSize: 4, iceTransportPolicy: 'all' } };
  }
  function cloneIceOpts(o) {
    return { debug: 0, hasTurn: !!o.hasTurn, config: { iceServers: o.config.iceServers.slice(), iceCandidatePoolSize: 4, iceTransportPolicy: 'all' } };
  }
  function fetchIceServers(cb, forceFresh) {
    if (window.BGP_PEER_OPTS) { cb(window.BGP_PEER_OPTS); return; }
    if (!forceFresh && iceCache && iceCache.hasTurn && Date.now() - iceCacheAt < ICE_CACHE_MS) {
      cb(cloneIceOpts(iceCache));
      return;
    }
    var fallback = makeIceOpts(null);
    var done = false;
    var finish = function (opts) {
      if (done) return;
      done = true;
      clearTimeout(t);
      if (opts && opts.hasTurn) { iceCache = opts; iceCacheAt = Date.now(); }
      cb(cloneIceOpts(opts || fallback));
    };
    var t = setTimeout(function () { finish(fallback); }, 4500);
    // On Android WebView (file://), fetch() is blocked by CORS on the TURN worker; use native Java HTTPS bridge instead.
    var N = window.BGNative;
    if (N && typeof N.fetchTurn === 'function') {
      var id = 't' + (++iceSeq);
      icePending[id] = function (data) { finish(makeIceOpts(data)); };
      try { N.fetchTurn(id); return; } catch (e) { delete icePending[id]; }
    }
    if (typeof window.fetch !== 'function') { finish(fallback); return; }
    window.fetch(TURN_WORKER_URL)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { finish(makeIceOpts(data)); })
      .catch(function () { finish(fallback); });
  } // (tests may point it at another server)
  // tests only (window.BGP_TEST_NET = { lat, jit, loss }): a slower network - each message waits lat + up to jit ms,
  // and that share of the unordered ones is lost. Never set in the game.
  function testSend(c, msg, reliable) {
    var t = window.BGP_TEST_NET;
    if (!t) { c.send(msg); return; }
    if (!reliable && Math.random() < (t.loss || 0)) return;
    var d = (t.lat || 0) + Math.random() * (t.jit || 0);
    if (reliable) { c._due = Math.max(c._due || 0, Date.now() + d); d = c._due - Date.now(); } // (in order)
    setTimeout(function () { try { if (c.open) c.send(msg); } catch (e) { /* closing */ } }, d);
  }

  // The host's side. h: { ready(code), join(id), message(id, msg), leave(id), error(type) }
  function Host(h) { this.h = h; this.conns = {}; this.tries = 0; this.closed = false; this.open(); }
  Host.prototype.open = function () {
    var self = this;
    this.code = newCode();
    fetchIceServers(function (opts) {
      if (self.closed) return;
      var peer = self.peer = new window.Peer(PREFIX + self.code, opts);
      peer.on('open', function () { if (!self.closed) self.h.ready(self.code); });
      peer.on('connection', function (c) { self.attach(c); });
      peer.on('error', function (e) {
        if (self.closed) return;
        if (e.type === 'unavailable-id' && self.tries++ < 6) { try { peer.destroy(); } catch (x) { /* gone */ } self.open(); return; }
        // the server lost: games keep going (the devices are connected directly); try to come back for new players
        if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed') return;
        if (e.type === 'peer-unavailable') return;
        self.h.error(e.type || 'error');
      });
      peer.on('disconnected', function () { if (!self.closed) setTimeout(function () { try { if (!self.closed && peer.disconnected && !peer.destroyed) peer.reconnect(); } catch (x) { /* later */ } }, 1500); });
    });
  };
  Host.prototype.attach = function (c) {
    var self = this, id = c.peer, s = this.conns[id] || (this.conns[id] = { r: null, u: null, ok: false });
    s[c.label === 'u' ? 'u' : 'r'] = c;
    var ready = function () { if (!s.ok && s.r && s.u && s.r.open && s.u.open) { s.ok = true; self.h.join(id); } };
    c.on('open', ready);
    c.on('data', function (d) { if (self.conns[id] === s) self.h.message(id, d); });
    c.on('close', function () { self.drop(id); });
    c.on('error', function () { self.drop(id); });
    ready();
  };
  Host.prototype.drop = function (id) {
    var s = this.conns[id];
    if (!s) return;
    delete this.conns[id];
    try { if (s.r) s.r.close(); if (s.u) s.u.close(); } catch (e) { /* gone */ }
    if (s.ok) this.h.leave(id);
  };
  Host.prototype.send = function (id, msg, reliable) {
    var s = this.conns[id];
    if (!s || !s.ok) return;
    var c = reliable ? s.r : s.u;
    try { if (c && c.open) testSend(c, msg, reliable); } catch (e) { /* closing */ }
  };
  Host.prototype.close = function () {
    this.closed = true;
    for (var id in this.conns) this.drop(id);
    try { this.peer.destroy(); } catch (e) { /* gone */ }
  };

  // A guest's side. h: { open(), message(msg), close(why) } - why: 'nohost' (no such room), 'timeout', 'closed', ...
  function Guest(code, h) {
    var self = this;
    this.h = h; this.ok = false; this.done = false;
    this.timer = setTimeout(function () { if (!self.ok) self.end('timeout'); }, 15000);
    fetchIceServers(function (opts) {
      if (self.done) return;
      var peer = self.peer = new window.Peer(opts);
      peer.on('open', function () {
        if (self.done) return;
        self.r = peer.connect(PREFIX + code, { label: 'r', reliable: true, serialization: 'json' });
        self.u = peer.connect(PREFIX + code, { label: 'u', reliable: false, serialization: 'json' });
        [self.r, self.u].forEach(function (c) {
          c.on('open', function () { if (!self.ok && self.r.open && self.u.open) { self.ok = true; clearTimeout(self.timer); h.open(); } });
          c.on('data', function (d) { if (!self.done) h.message(d); });
          c.on('close', function () { self.end('closed'); });
          c.on('error', function () { self.end('closed'); });
        });
      });
      peer.on('error', function (e) {
        if (e.type === 'peer-unavailable') self.end('nohost');
        else if (!self.ok) self.end(e.type || 'error');
      });
    });
  }
  Guest.prototype.end = function (why) {
    if (this.done) return;
    this.done = true; clearTimeout(this.timer);
    try { this.peer.destroy(); } catch (e) { /* gone */ }
    this.h.close(why);
  };
  Guest.prototype.send = function (msg, reliable) {
    var c = reliable ? this.r : this.u;
    try { if (c && c.open) testSend(c, msg, reliable); } catch (e) { /* closing */ }
  };
  Guest.prototype.close = function () { this.end('left'); };

  window.BGOnline = {
    Host: Host, Guest: Guest, cleanCode: cleanCode, CODE_LEN: CODE_LEN, fetchIceServers: fetchIceServers,
    available: function () { return typeof window.Peer === 'function' && typeof window.RTCPeerConnection === 'function'; }
  };
})();
