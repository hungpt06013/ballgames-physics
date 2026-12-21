/* Ballgames Physics – automatic cross-device sync using a shared code (v4.8).
 * Any devices configured with the same sync code connect automatically over PeerJS (WebRTC),
 * discover a hub-and-client topology (zero accounts, zero extra server), and automatically
 * sync all bgp_* progression data whenever anything changes on any device.
 * Pure enough to run in Node tests with an injected storage and transport. */
(function () {
  'use strict';
  var PREFIX = 'bgp-sync-', ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', CODE_LEN = 6;
  var CODE_KEY = 'bgp_syncCode', META_KEY = 'bgp_syncMeta';
  var SYNC_KEYS = [
    'bgp_meta', 'bgp_prefs', 'bgp_history', 'bgp_customs',
    'bgp_customMeta', 'bgp_customView', 'bgp_derbies',
    'bgp_trainingBest', 'bgp_trainingCfg'
  ];
  var SYNC_KEY_SET = {};
  SYNC_KEYS.forEach(function (k) { SYNC_KEY_SET[k] = 1; });

  var CHUNK_SIZE = 32000; // safe per-message size for WebRTC SCTP across browsers
  var PUSH_DEBOUNCE = 150;
  var PING_EVERY = 15000;
  var PONG_TIMEOUT = 40000;

  function isSyncKey(k) { return SYNC_KEY_SET[k] === 1; }
  function isInternalKey(k) { return k === CODE_KEY || k === META_KEY; }
  function cleanCode(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }
  function validCode(s) { return cleanCode(s).length >= 4; }
  function newCode(randFn) {
    var r = randFn || Math.random, s = '';
    for (var i = 0; i < CODE_LEN; i++) s += ALPHA[Math.floor(r() * ALPHA.length)];
    return s;
  }
  function newDevId(randFn) {
    var r = randFn || Math.random;
    return 'd' + Date.now().toString(36) + Math.floor(r() * 1679616).toString(36);
  }
  function fnv1a(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(36) + ':' + s.length;
  }
  function newer(a, b) {
    var ats = a && +a.ts || 0, bts = b && +b.ts || 0;
    if (ats !== bts) return ats > bts;
    var ad = a && a.dev ? String(a.dev) : '', bd = b && b.dev ? String(b.dev) : '';
    return ad > bd;
  }

  // ---------- Default PeerJS transport ----------
  function defaultTransport(code, h, getIce, preferClient, netOpts) {
    netOpts = netOpts || {};
    var hubId = PREFIX + code + '-0';
    var state = { closed: false, role: '', peer: null, conns: {}, hostConn: null, triedClient: false, triedHub: false, reconnSigT: null };

    function cleanupPeer() {
      if (state.reconnSigT) { clearTimeout(state.reconnSigT); state.reconnSigT = null; }
      var p = state.peer;
      state.peer = null;
      if (p) { try { p.destroy(); } catch (e) { /* gone */ } }
    }
    function scheduleSigReconnect(peer) {
      if (state.closed || state.peer !== peer || state.reconnSigT) return;
      state.reconnSigT = setTimeout(function () {
        state.reconnSigT = null;
        try { if (!state.closed && state.peer === peer && peer.disconnected && !peer.destroyed) peer.reconnect(); } catch (x) { /* later */ }
      }, 2000);
    }
    function closeAll() {
      state.closed = true;
      for (var id in state.conns) {
        var c = state.conns[id];
        delete state.conns[id];
        try { c.close(); } catch (e) { /* gone */ }
      }
      if (state.hostConn) {
        var hc = state.hostConn;
        state.hostConn = null;
        try { hc.close(); } catch (e) { /* gone */ }
      }
      cleanupPeer();
    }
    function watchIce(c, onFail) {
      var discTimer = null, fired = false;
      function failOnce() {
        if (fired || state.closed) return;
        fired = true;
        if (discTimer) { clearTimeout(discTimer); discTimer = null; }
        onFail();
      }
      function handleState(st) {
        if (state.closed || fired) return;
        if (st === 'failed') { failOnce(); return; }
        if (st === 'disconnected') {
          if (!discTimer) discTimer = setTimeout(function () { discTimer = null; failOnce(); }, 5000);
        } else if (st === 'connected' || st === 'completed') {
          if (discTimer) { clearTimeout(discTimer); discTimer = null; }
        }
      }
      try {
        if (c && typeof c.on === 'function') {
          c.on('iceStateChanged', handleState);
        }
        var pc = c && c.peerConnection;
        if (pc && typeof pc.addEventListener === 'function') {
          pc.addEventListener('iceconnectionstatechange', function () { handleState(pc.iceConnectionState); });
        }
      } catch (e) { /* ignore */ }
    }
    function applyRelayPolicy(opts) {
      if (!netOpts.forceRelay || !opts || !opts.hasTurn || !opts.config) return opts;
      return {
        debug: opts.debug || 0,
        hasTurn: true,
        config: {
          iceServers: opts.config.iceServers.slice(),
          iceCandidatePoolSize: opts.config.iceCandidatePoolSize || 4,
          iceTransportPolicy: 'relay'
        }
      };
    }
    function openClient(opts, allowHubFallback) {
      if (state.closed) return;
      state.role = 'client';
      var peerOpts = applyRelayPolicy(opts);
      var peer = state.peer = new window.Peer(peerOpts);
      var opened = false;
      var tm = setTimeout(function () {
        if (!state.closed && !opened) { closeAll(); h.closed('timeout'); }
      }, 12000);
      peer.on('open', function () {
        if (state.closed) return;
        var c = state.hostConn = peer.connect(hubId, { label: 's', reliable: true, serialization: 'json' });
        watchIce(c, function () {
          if (!state.closed && state.hostConn === c) {
            clearTimeout(tm);
            closeAll();
            h.closed('ice-failed');
          }
        });
        c.on('open', function () {
          if (state.closed || opened) return;
          opened = true; clearTimeout(tm);
          h.ready('client');
          h.peerJoin('hub');
        });
        c.on('data', function (d) { if (!state.closed && state.hostConn === c) h.message('hub', d); });
        c.on('close', function () {
          clearTimeout(tm);
          if (!state.closed && state.hostConn === c) {
            state.hostConn = null;
            if (opened) h.peerLeave('hub');
            closeAll(); h.closed('closed');
          }
        });
        c.on('error', function () {
          clearTimeout(tm);
          if (!state.closed && state.hostConn === c) {
            state.hostConn = null;
            if (opened) h.peerLeave('hub');
            closeAll(); h.closed('error');
          }
        });
      });
      peer.on('error', function (e) {
        if (state.closed) return;
        clearTimeout(tm);
        var type = e && e.type || 'error';
        if (type === 'peer-unavailable') {
          if (allowHubFallback && !state.triedHub) {
            state.triedHub = true;
            cleanupPeer();
            openHubWithOpts(opts);
            return;
          }
          closeAll(); h.closed('nohub'); return;
        }
        if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
          if (opened) { scheduleSigReconnect(peer); return; } // direct WebRTC stays alive
        }
        if (!opened) { closeAll(); h.closed(type); }
      });
      peer.on('disconnected', function () {
        scheduleSigReconnect(peer);
      });
    }
    function openHubWithOpts(opts) {
      if (state.closed) return;
      state.role = 'hub';
      var peerOpts = applyRelayPolicy(opts);
      var peer = state.peer = new window.Peer(hubId, peerOpts);
      var opened = false;
      var tm = setTimeout(function () {
        if (!state.closed && !opened) { closeAll(); h.closed('timeout'); }
      }, 12000);
      peer.on('open', function () {
        if (state.closed) return;
        opened = true; clearTimeout(tm);
        h.ready('hub');
      });
      peer.on('connection', function (c) {
        if (state.closed) return;
        var id = c.peer;
        if (state.conns[id]) { try { state.conns[id].close(); } catch (e) { /* replace */ } }
        state.conns[id] = c;
        var joined = false;
        var markJoin = function () {
          if (state.closed || joined || state.conns[id] !== c) return;
          joined = true;
          h.peerJoin(id);
        };
        var drop = function () {
          if (state.conns[id] !== c) return;
          delete state.conns[id];
          if (joined) h.peerLeave(id);
        };
        watchIce(c, drop);
        c.on('open', markJoin);
        c.on('data', function (d) { if (!state.closed && state.conns[id] === c) h.message(id, d); });
        c.on('close', drop);
        c.on('error', drop);
        if (c.open) markJoin();
      });
      peer.on('error', function (e) {
        if (state.closed) return;
        clearTimeout(tm);
        var type = e && e.type || 'error';
        if (type === 'unavailable-id' && !state.triedClient) {
          state.triedClient = true;
          cleanupPeer();
          openClient(opts, false);
          return;
        }
        if (opened && (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed')) {
          scheduleSigReconnect(peer);
          return;
        }
        if (!opened) { closeAll(); h.closed(type); }
      });
      peer.on('disconnected', function () {
        scheduleSigReconnect(peer);
      });
    }
    function start() {
      if (state.closed) return;
      getIce(function (opts) {
        if (state.closed) return;
        if (typeof h.meta === 'function') h.meta({ hasTurn: !!(opts && opts.hasTurn), relay: !!(netOpts.forceRelay && opts && opts.hasTurn) });
        if (preferClient) { state.triedClient = true; openClient(opts, true); }
        else { state.triedHub = true; openHubWithOpts(opts); }
      }, !!netOpts.forceFresh);
    }

    start();

    return {
      send: function (id, msg) {
        if (state.closed) return false;
        var c = state.role === 'hub' ? state.conns[id] : (id === 'hub' ? state.hostConn : null);
        try { if (c && c.open) { c.send(msg); return true; } } catch (e) { /* closing */ }
        return false;
      },
      peerIds: function () {
        if (state.role === 'hub') return Object.keys(state.conns).filter(function (id) { return state.conns[id] && state.conns[id].open; });
        return state.hostConn && state.hostConn.open ? ['hub'] : [];
      },
      isAlive: function () {
        if (state.closed) return false;
        if (!state.peer) return true; // still fetching ICE servers
        return !state.peer.destroyed && !state.peer.disconnected && !!state.peer.open;
      },
      reconnectSignal: function () {
        try {
          if (!state.closed && state.peer && !state.peer.destroyed && state.peer.disconnected) state.peer.reconnect();
        } catch (e) { /* ignore */ }
      },
      close: closeAll
    };
  }

  // ---------- Controller factory (can run headless in Node tests) ----------
  function createSync(opts) {
    opts = opts || {};
    var store = opts.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    var nowFn = opts.now || Date.now;
    var randFn = opts.random || Math.random;
    var getIce = opts.getIce || function (cb, forceFresh) {
      if (typeof window !== 'undefined' && window.BGOnline && typeof window.BGOnline.fetchIceServers === 'function') {
        window.BGOnline.fetchIceServers(cb, forceFresh);
      } else {
        cb({ debug: 0, hasTurn: false });
      }
    };
    var openTransport = opts.transport || function (code, h, preferClient, netOpts) { return defaultTransport(code, h, getIce, preferClient, netOpts); };
    var canUseNetwork = opts.available || function () {
      return typeof window !== 'undefined' && window.BGOnline && typeof window.BGOnline.available === 'function'
        ? window.BGOnline.available()
        : false;
    };

    var code = '';
    var meta = { dev: '', vers: {} };
    var lastHash = {};
    var booted = false;
    var conn = null;
    var role = '';
    var status = 'off'; // 'off' | 'connecting' | 'waiting' | 'connected' | 'offline' | 'reconnect'
    var peers = {}; // peerId -> { lastSeen, count }
    var peerCounts = {}; // peerId -> number of devices behind that link (for hub/client display)
    var lastSyncAt = 0;
    var chunkBuf = {}; // peerId:msgId -> { n, got, parts }
    var chunkSeq = 0;
    var dirty = {};
    var pushTimer = null;
    var reconnTimer = null;
    var reconnTries = 0;
    var lastErr = '';
    var hasTurn = false;
    var usingRelay = false;
    var preferClientNext = false;
    var preferRelayNext = false;
    var forceFreshNext = false;
    var lastRole = '';
    var pingTimer = null;
    var listeners = { onApply: opts.onApply || null, onStatus: opts.onStatus || null };
    var mutedWrite = false;

    function loadMeta() {
      var raw = null;
      try { raw = store ? store.getItem(META_KEY) : null; } catch (e) { raw = null; }
      var parsed = null;
      try { parsed = raw ? JSON.parse(raw) : null; } catch (e) { parsed = null; }
      if (!parsed || typeof parsed !== 'object') parsed = {};
      if (!parsed.dev || typeof parsed.dev !== 'string') parsed.dev = newDevId(randFn);
      if (!parsed.vers || typeof parsed.vers !== 'object') parsed.vers = {};
      meta = parsed;
      try { code = store ? cleanCode(store.getItem(CODE_KEY) || '') : ''; } catch (e) { code = ''; }
      if (code && !validCode(code)) code = '';
      // snapshot hashes of existing synced keys (never treats initial load as an edit)
      SYNC_KEYS.forEach(function (k) {
        var v = readRaw(k);
        lastHash[k] = v === null ? null : fnv1a(v);
      });
    }
    function saveMeta() {
      if (!store) return;
      try { store.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* storage unavailable */ }
    }
    function readRaw(k) {
      if (!store) return null;
      try { return store.getItem(k); } catch (e) { return null; }
    }
    function writeRaw(k, raw) {
      if (!store) return;
      mutedWrite = true;
      try {
        if (raw === null || raw === undefined) store.removeItem(k);
        else store.setItem(k, raw);
        lastHash[k] = raw === null || raw === undefined ? null : fnv1a(raw);
      } catch (e) { /* storage unavailable */ }
      mutedWrite = false;
    }

    function totalDevices() {
      if (status === 'off' || !conn) return code ? 1 : 0;
      var ids = conn.peerIds();
      if (!ids.length) return 1;
      var sum = 1;
      ids.forEach(function (id) { sum += peerCounts[id] || 1; });
      return sum;
    }
    function emitStatus() {
      if (typeof listeners.onStatus === 'function') listeners.onStatus(getInfo());
    }
    function getInfo() {
      var nPeers = conn ? conn.peerIds().length : 0;
      return {
        enabled: !!code,
        code: code,
        role: role,
        status: status,
        peers: nPeers,
        devices: totalDevices(),
        lastSyncAt: lastSyncAt,
        lastErr: lastErr,
        hasTurn: hasTurn,
        relay: usingRelay,
        tries: reconnTries,
        dev: meta.dev
      };
    }

    // ---------- Chunked send / receive ----------
    function sendRaw(peerId, obj) {
      if (!conn) return false;
      var txt;
      try { txt = JSON.stringify(obj); } catch (e) { return false; }
      if (txt.length <= CHUNK_SIZE) return conn.send(peerId, obj);
      var id = meta.dev.slice(-5) + (++chunkSeq).toString(36);
      var n = Math.ceil(txt.length / CHUNK_SIZE);
      var ok = true;
      for (var i = 0; i < n; i++) {
        if (!conn.send(peerId, { t: 'chunk', c: code, id: id, i: i, n: n, d: txt.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE) })) ok = false;
      }
      return ok;
    }
    function broadcastCount() {
      if (role !== 'hub' || !conn) return;
      var ids = conn.peerIds();
      var total = 1 + ids.length;
      ids.forEach(function (id) {
        sendRaw(id, { t: 'count', c: code, n: total - 1 });
      });
    }

    function versDigest() {
      var out = {};
      SYNC_KEYS.forEach(function (k) {
        var v = meta.vers[k];
        if (v && v.ts > 0) out[k] = { ts: v.ts, dev: v.dev || '' };
      });
      return out;
    }
    function packItem(k) {
      var v = meta.vers[k];
      return { r: readRaw(k), ts: v && v.ts || 0, dev: v && v.dev || '' };
    }
    function applyItems(items, fromPeer) {
      if (!items || typeof items !== 'object') return [];
      var applied = {}, changedKeys = [];
      Object.keys(items).forEach(function (k) {
        if (!isSyncKey(k)) return;
        var entry = items[k];
        if (!entry || typeof entry !== 'object') return;
        var rv = { ts: +entry.ts || 0, dev: String(entry.dev || '') };
        if (rv.ts <= 0) return;
        var lv = meta.vers[k] || { ts: 0, dev: '' };
        if (!newer(rv, lv)) return;
        var raw = entry.r === null || entry.r === undefined ? null : String(entry.r);
        // validate JSON before storing (reject malformed payloads)
        if (raw !== null) {
          try { JSON.parse(raw); } catch (e) { return; }
        }
        var oldRaw = readRaw(k);
        writeRaw(k, raw);
        meta.vers[k] = rv;
        applied[k] = { r: raw, ts: rv.ts, dev: rv.dev };
        if (oldRaw !== raw) changedKeys.push(k);
      });
      if (Object.keys(applied).length) {
        saveMeta();
        lastSyncAt = nowFn();
        // hub fans accepted changes out to all other connected devices
        if (role === 'hub' && conn) {
          var ids = conn.peerIds();
          ids.forEach(function (id) {
            if (id !== fromPeer) sendRaw(id, { t: 'put', c: code, items: applied });
          });
        }
        if (changedKeys.length && typeof listeners.onApply === 'function') {
          listeners.onApply(changedKeys, getInfo());
        }
        emitStatus();
      }
      return changedKeys;
    }

    function sendHello(peerId) {
      sendRaw(peerId, { t: 'hello', c: code, dev: meta.dev, vers: versDigest() });
    }

    function handleMessage(peerId, msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.c !== code) return; // ignore mismatched sync codes
      if (!peers[peerId]) peers[peerId] = { lastSeen: nowFn(), gotReply: false };
      peers[peerId].lastSeen = nowFn();
      if (msg.t === 'hello' || msg.t === 'sync' || msg.t === 'put' || msg.t === 'pong') peers[peerId].gotReply = true;

      if (msg.t === 'chunk') {
        var cid = peerId + ':' + msg.id;
        var n = +msg.n || 0, idx = +msg.i || 0;
        if (n <= 0 || n > 400 || idx < 0 || idx >= n || typeof msg.d !== 'string') return;
        var b = chunkBuf[cid] || (chunkBuf[cid] = { n: n, got: 0, parts: new Array(n), at: nowFn() });
        if (b.n !== n) return;
        if (b.parts[idx] === undefined) { b.parts[idx] = msg.d; b.got++; }
        if (b.got === b.n) {
          delete chunkBuf[cid];
          var joined;
          try { joined = JSON.parse(b.parts.join('')); } catch (e) { return; }
          handleMessage(peerId, joined);
        }
        return;
      }

      if (msg.t === 'ping') { sendRaw(peerId, { t: 'pong', c: code }); return; }
      if (msg.t === 'pong') return;
      if (msg.t === 'count') {
        if (role === 'client') { peerCounts[peerId] = Math.max(1, +msg.n || 1); emitStatus(); }
        return;
      }

      if (msg.t === 'hello') {
        var rVers = msg.vers && typeof msg.vers === 'object' ? msg.vers : {};
        var want = [], send = {};
        SYNC_KEYS.forEach(function (k) {
          var rv = rVers[k] || null;
          var lv = meta.vers[k] || null;
          if (rv && rv.ts > 0 && (!lv || !lv.ts || newer(rv, lv))) want.push(k);
          else if (lv && lv.ts > 0 && (!rv || !rv.ts || newer(lv, rv))) send[k] = packItem(k);
        });
        if (want.length || Object.keys(send).length) {
          sendRaw(peerId, { t: 'sync', c: code, want: want, items: send });
        }
        return;
      }

      if (msg.t === 'sync') {
        if (msg.items) applyItems(msg.items, peerId);
        if (Array.isArray(msg.want) && msg.want.length) {
          var out = {};
          msg.want.forEach(function (k) {
            if (isSyncKey(k) && meta.vers[k] && meta.vers[k].ts > 0) out[k] = packItem(k);
          });
          if (Object.keys(out).length) sendRaw(peerId, { t: 'put', c: code, items: out });
        }
        return;
      }

      if (msg.t === 'put') {
        applyItems(msg.items, peerId);
      }
    }

    function clearTimers() {
      if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
      if (reconnTimer) { clearTimeout(reconnTimer); reconnTimer = null; }
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    }
    function stopConn() {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      if (reconnTimer) { clearTimeout(reconnTimer); reconnTimer = null; }
      chunkBuf = {};
      peers = {};
      peerCounts = {};
      var c = conn;
      conn = null;
      role = '';
      if (c) { try { c.close(); } catch (e) { /* gone */ } }
    }
    function scheduleReconnect(quick) {
      if (!code || reconnTimer) return;
      status = 'reconnect';
      emitStatus();
      var base = quick ? 350 : Math.min(12000, 1000 * Math.pow(1.4, Math.min(reconnTries, 6)));
      reconnTries++;
      var delay = Math.round(base + randFn() * (quick ? 350 : 1200));
      reconnTimer = setTimeout(function () {
        reconnTimer = null;
        if (code && !conn) connect();
      }, delay);
    }
    function startPing() {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(function () {
        if (!conn) return;
        var t = nowFn();
        // clear stale incomplete chunks
        for (var cid in chunkBuf) if (t - chunkBuf[cid].at > 30000) delete chunkBuf[cid];
        conn.peerIds().forEach(function (id) {
          var p = peers[id];
          if (p && t - p.lastSeen > PONG_TIMEOUT) {
            if (role === 'client') {
              lastErr = 'timeout';
              stopConn();
              scheduleReconnect(true);
              return;
            }
            delete peers[id];
            delete peerCounts[id];
          }
          sendRaw(id, { t: 'ping', c: code });
        });
      }, PING_EVERY);
    }

    function connect() {
      if (!code) { stopConn(); status = 'off'; emitStatus(); return; }
      if (!canUseNetwork()) { stopConn(); status = 'offline'; emitStatus(); return; }
      stopConn();
      status = 'connecting';
      emitStatus();
      var curCode = code;
      var prefC = preferClientNext;
      var netOpts = { forceFresh: forceFreshNext, forceRelay: preferRelayNext };
      preferClientNext = false;
      forceFreshNext = false;
      conn = openTransport(curCode, {
        meta: function (m) {
          if (code !== curCode || !m) return;
          hasTurn = !!m.hasTurn;
          usingRelay = !!m.relay;
          emitStatus();
        },
        ready: function (r) {
          if (code !== curCode) return;
          role = r; lastRole = r;
          reconnTries = 0;
          lastErr = '';
          status = r === 'hub' ? (conn && conn.peerIds().length ? 'connected' : 'waiting') : 'connecting';
          startPing();
          emitStatus();
        },
        peerJoin: function (peerId) {
          if (code !== curCode) return;
          var pr = peers[peerId] = { lastSeen: nowFn(), gotReply: false };
          peerCounts[peerId] = 1;
          lastErr = '';
          preferRelayNext = false;
          status = 'connected';
          broadcastCount();
          sendHello(peerId);
          flushDirty();
          // Safety retry in case the first DataChannel message drops right as WebRTC opens
          setTimeout(function () {
            if (code === curCode && conn && peers[peerId] === pr && !pr.gotReply) sendHello(peerId);
          }, 1200);
          emitStatus();
        },
        peerLeave: function (peerId) {
          if (code !== curCode) return;
          delete peers[peerId];
          delete peerCounts[peerId];
          if (role === 'hub') {
            broadcastCount();
            status = conn && conn.peerIds().length ? 'connected' : 'waiting';
            emitStatus();
          }
        },
        message: function (peerId, msg) {
          if (code !== curCode) return;
          handleMessage(peerId, msg);
        },
        closed: function (why) {
          if (code !== curCode) return;
          lastErr = why || 'closed';
          if (why === 'ice-failed' || why === 'timeout') {
            forceFreshNext = true;
            preferRelayNext = !preferRelayNext;
            if (lastRole === 'client' || prefC) preferClientNext = true;
          }
          stopConn();
          scheduleReconnect(why === 'nohub' || why === 'ice-failed');
        }
      }, prefC, netOpts);
    }

    function flushDirty() {
      if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
      var keys = Object.keys(dirty);
      if (!keys.length) return;
      if (!conn) return;
      var ids = conn.peerIds();
      if (!ids.length) return;
      var items = {};
      keys.forEach(function (k) {
        if (isSyncKey(k) && meta.vers[k] && meta.vers[k].ts > 0) items[k] = packItem(k);
        delete dirty[k];
      });
      if (!Object.keys(items).length) return;
      ids.forEach(function (id) { sendRaw(id, { t: 'put', c: code, items: items }); });
      lastSyncAt = nowFn();
      emitStatus();
    }
    function schedulePush() {
      if (!code || !conn || !conn.peerIds().length) return;
      if (pushTimer) clearTimeout(pushTimer);
      pushTimer = setTimeout(flushDirty, PUSH_DEBOUNCE);
    }

    function markChanged(k, force) {
      if (mutedWrite || !isSyncKey(k)) return;
      var raw = readRaw(k);
      var h = raw === null ? null : fnv1a(raw);
      if (!force && lastHash[k] === h) return;
      lastHash[k] = h;
      if (!booted && !force) return;
      var prev = meta.vers[k] && meta.vers[k].ts || 0;
      var ts = Math.max(nowFn(), prev + 1);
      meta.vers[k] = { ts: ts, dev: meta.dev };
      saveMeta();
      dirty[k] = 1;
      schedulePush();
    }

    function stampAllLocal() {
      var tsBase = nowFn();
      var any = false;
      SYNC_KEYS.forEach(function (k) {
        var raw = readRaw(k);
        var h = raw === null ? null : fnv1a(raw);
        lastHash[k] = h;
        if (raw !== null) {
          var prev = meta.vers[k] && meta.vers[k].ts || 0;
          meta.vers[k] = { ts: Math.max(tsBase, prev + 1), dev: meta.dev };
          dirty[k] = 1;
          any = true;
        }
      });
      saveMeta();
      return any;
    }

    function enable(newCodeVal, mode) {
      var c = cleanCode(newCodeVal);
      if (!validCode(c)) return false;
      stopConn();
      clearTimers();
      dirty = {};
      code = c;
      if (store) { try { store.setItem(CODE_KEY, code); } catch (e) { /* storage unavailable */ } }
      if (mode === 'local' || mode === 'create') {
        preferClientNext = false;
        stampAllLocal();
      } else {
        // preferRemote: try joining an existing hub first, and reset local timestamps so remote fills this device
        preferClientNext = true;
        meta.vers = {};
        SYNC_KEYS.forEach(function (k) {
          var raw = readRaw(k);
          lastHash[k] = raw === null ? null : fnv1a(raw);
        });
        saveMeta();
      }
      lastErr = '';
      preferRelayNext = false;
      forceFreshNext = false;
      lastRole = '';
      booted = true;
      reconnTries = 0;
      connect();
      return true;
    }

    function disable() {
      stopConn();
      clearTimers();
      dirty = {};
      code = '';
      status = 'off';
      lastErr = '';
      preferClientNext = false;
      preferRelayNext = false;
      forceFreshNext = false;
      lastRole = '';
      hasTurn = false;
      usingRelay = false;
      if (store) { try { store.removeItem(CODE_KEY); } catch (e) { /* storage unavailable */ } }
      emitStatus();
    }

    function pushAllNow() {
      if (!code) return false;
      stampAllLocal();
      if (!conn) { connect(); return true; }
      var ids = conn.peerIds();
      if (!ids.length) {
        // trigger fresh reconnect check if currently waiting alone
        return true;
      }
      flushDirty();
      return true;
    }

    function syncNow() {
      if (!code) return 'off';
      // Ensure local non-empty keys without a timestamp can still be pulled by an empty peer
      var touched = false;
      SYNC_KEYS.forEach(function (k) {
        var raw = readRaw(k);
        if (raw !== null && (!meta.vers[k] || !meta.vers[k].ts)) {
          meta.vers[k] = { ts: 1, dev: meta.dev };
          touched = true;
        }
      });
      if (touched) saveMeta();
      if (!conn || (typeof conn.isAlive === 'function' && !conn.isAlive())) {
        reconnTries = 0; lastErr = ''; forceFreshNext = true; connect(); return 'reconnect';
      }
      var ids = conn.peerIds();
      if (!ids.length) {
        if (role === 'hub' && status === 'waiting') {
          if (typeof conn.reconnectSignal === 'function') conn.reconnectSignal();
          return 'waiting';
        }
        reconnTries = 0; lastErr = ''; forceFreshNext = true; preferClientNext = lastRole === 'client'; connect();
        return 'reconnect';
      }
      ids.forEach(function (id) { sendHello(id); });
      flushDirty();
      return 'sent';
    }

    function ready() {
      if (booted) return;
      booted = true;
      // refresh baseline hashes after game startup migrations finish
      SYNC_KEYS.forEach(function (k) {
        var raw = readRaw(k);
        lastHash[k] = raw === null ? null : fnv1a(raw);
      });
      if (code) connect();
    }

    function kick() {
      if (!code) return;
      if (!conn || status === 'offline' || status === 'reconnect' || (typeof conn.isAlive === 'function' && !conn.isAlive())) {
        reconnTries = 0;
        if (lastRole === 'client') preferClientNext = true;
        connect();
      } else {
        if (typeof conn.reconnectSignal === 'function') conn.reconnectSignal();
        conn.peerIds().forEach(function (id) { sendRaw(id, { t: 'ping', c: code }); });
      }
    }

    function onLocalReplace(keys) {
      if (mutedWrite) return;
      var list = Array.isArray(keys) && keys.length ? keys : SYNC_KEYS;
      list.forEach(function (k) { markChanged(k, true); });
    }

    loadMeta();

    return {
      SYNC_KEYS: SYNC_KEYS, CODE_KEY: CODE_KEY, META_KEY: META_KEY,
      isSyncKey: isSyncKey, isInternalKey: isInternalKey,
      cleanCode: cleanCode, validCode: validCode, newCode: newCode,
      enable: enable, disable: disable, ready: ready, kick: kick,
      notify: function (k) { markChanged(k, false); },
      notifyShort: function (shortKey) { markChanged('bgp_' + shortKey, false); },
      onLocalReplace: onLocalReplace,
      pushAllNow: pushAllNow, syncNow: syncNow,
      info: getInfo, code: function () { return code; },
      onApply: function (fn) { listeners.onApply = fn; },
      onStatus: function (fn) { listeners.onStatus = fn; },
      destroy: function () { stopConn(); clearTimers(); }
    };
  }

  var singleton = createSync();
  singleton.create = createSync;
  if (typeof window !== 'undefined') window.BGSync = singleton;
  if (typeof module !== 'undefined' && module.exports) module.exports = singleton;
})();
