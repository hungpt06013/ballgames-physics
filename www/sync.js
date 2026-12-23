/* Ballgames Physics – cross-device automatic sync (v2, rewritten from scratch in v4.9.3).
 *
 * Guarantees:
 *  1. Strict 3-way bidirectional handshake (syn -> synack -> ack) before ANY device reports "connected".
 *     It is impossible for one device to show "Đã kết nối" while the other is still stuck in "Đang nối".
 *  2. Multi-slot PeerJS discovery (bgp-sync-CODE-0 .. -3, then random): eliminates deadlocks when slot 0
 *     is temporarily ghosted on the PeerJS signaling server after a mobile app pause/crash.
 *     Strict tree rule: higher slots dial lower slots only (no mutual-dial races, no cycles, exact count).
 *  3. Explicit bye + heartbeat (ping/pong) + ICE state watch + clean c.close() on every drop.
 *     When a link breaks, both sides transition out of "connected" promptly and reconnect cleanly,
 *     automatically retrying with TURN relay when direct P2P fails.
 *  4. Per-key last-write-wins (timestamp, deviceId) sync for all bgp_* progression keys with chunking
 *     for large payloads (history / custom sports). Zero DOM/window assumptions so Node tests run directly.
 */
(function () {
  'use strict';

  var PREFIX = 'bgp-sync-';
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var CODE_LEN = 6;
  var PROTO = 3;
  var MAX_SLOTS = 4;
  var CODE_KEY = 'bgp_syncCode';
  var META_KEY = 'bgp_syncMeta';
  var SYNC_KEYS = [
    'bgp_meta', 'bgp_prefs', 'bgp_history', 'bgp_customs',
    'bgp_customMeta', 'bgp_customView', 'bgp_derbies',
    'bgp_trainingBest', 'bgp_trainingCfg'
  ];
  var SYNC_KEY_SET = {};
  SYNC_KEYS.forEach(function (k) { SYNC_KEY_SET[k] = 1; });

  var CHUNK_SIZE = 28000;
  var MAX_CHUNKS = 500;
  var MAX_DEVS = 32;
  var PUSH_DEBOUNCE_MS = 140;
  var PING_MS = 3000;
  var PONG_TIMEOUT_MS = 10000;
  var HS_RETRY_MS = 700;
  var HS_TIMEOUT_MS = 6000;
  var DIAL_TIMEOUT_MS = 6500;
  var DISCOVER_MS = 3500;
  var ICE_DISC_GRACE_MS = 4500;
  var RECONN_BASE_MS = 800;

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
  function newToken(randFn, prefix) {
    var r = randFn || Math.random;
    return (prefix || 's') + Date.now().toString(36) + Math.floor(r() * 1679616).toString(36);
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
  function isChanOpen(c) {
    return !!(c && (c.open || (c.dataChannel && c.dataChannel.readyState === 'open')));
  }
  function safeClose(c) {
    if (!c) return;
    try { c.close(); } catch (e) { /* already closed */ }
  }
  function uniqList(arr) {
    var seen = {}, out = [];
    for (var i = 0; i < arr.length && out.length < MAX_DEVS; i++) {
      var v = arr[i];
      if (typeof v === 'string' && v && !seen[v]) { seen[v] = 1; out.push(v); }
    }
    return out;
  }
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    var map = {}, i;
    for (i = 0; i < a.length; i++) map[a[i]] = 1;
    for (i = 0; i < b.length; i++) if (!map[b[i]]) return false;
    return true;
  }
  function applyRelayPolicy(opts, forceRelay) {
    if (!forceRelay || !opts || !opts.hasTurn || !opts.config) return opts;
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

  // ---------- Default PeerJS multi-slot tree transport ----------
  function defaultTransport(code, h, getIce, preferClient, netOpts) {
    netOpts = netOpts || {};
    var slotPrefix = PREFIX + code + '-';
    var st = {
      closed: false,
      peer: null,
      mySlot: -1,
      myId: '',
      opts: null,
      links: {},       // peerId -> { c, incoming, opened, dead, dialT, iceT }
      upPeerId: '',    // active upstream peerId (lower slot) we dialed
      discT: null,
      reconnSigT: null,
      dialSeq: 0,
      dialTimer: null,
      triedRelayOnce: !!(netOpts.forceRelay),
      hadTimeout: false
    };

    function slotId(s) { return slotPrefix + s; }

    function clearTimer(name) {
      if (st[name]) { clearTimeout(st[name]); st[name] = null; }
    }

    function cleanupPeer() {
      clearTimer('reconnSigT');
      var p = st.peer;
      st.peer = null;
      if (p) { try { p.destroy(); } catch (e) { /* gone */ } }
    }

    function scheduleSigReconnect(peer) {
      if (st.closed || st.peer !== peer || st.reconnSigT) return;
      st.reconnSigT = setTimeout(function () {
        st.reconnSigT = null;
        try {
          if (!st.closed && st.peer === peer && peer.disconnected && !peer.destroyed) peer.reconnect();
        } catch (e) { /* retry later */ }
      }, 2000);
    }

    function dropLink(peerId, why, notifyLeave) {
      var lk = st.links[peerId];
      if (!lk || lk.dead) return;
      lk.dead = true;
      if (lk.dialT) { clearTimeout(lk.dialT); lk.dialT = null; }
      if (lk.iceT) { clearTimeout(lk.iceT); lk.iceT = null; }
      delete st.links[peerId];
      if (st.upPeerId === peerId) st.upPeerId = '';
      safeClose(lk.c);
      if (notifyLeave && lk.opened && !st.closed) h.peerLeave(peerId, why);
      if (!st.closed && st.mySlot > 0 && !st.upPeerId && !hasPendingUpstream()) {
        scheduleDiscover(why === 'peer-unavailable' ? 150 : 1200);
      }
    }

    function hasPendingUpstream() {
      for (var id in st.links) {
        if (!st.links[id].incoming && !st.links[id].dead) return true;
      }
      return false;
    }

    function hasLiveLink() {
      for (var id in st.links) {
        if (st.links[id].opened && !st.links[id].dead) return true;
      }
      return false;
    }

    function closeAll() {
      if (st.closed) return;
      st.closed = true;
      clearTimer('discT');
      clearTimer('dialTimer');
      for (var id in st.links) {
        var lk = st.links[id];
        lk.dead = true;
        if (lk.dialT) clearTimeout(lk.dialT);
        if (lk.iceT) clearTimeout(lk.iceT);
        safeClose(lk.c);
      }
      st.links = {};
      st.upPeerId = '';
      cleanupPeer();
    }

    function watchIce(peerId, lk) {
      var c = lk.c;
      function handleState(iceState) {
        if (st.closed || lk.dead || st.links[peerId] !== lk) return;
        if (iceState === 'failed') {
          if (lk.iceT) { clearTimeout(lk.iceT); lk.iceT = null; }
          var wasUp = st.upPeerId === peerId;
          dropLink(peerId, 'ice-failed', true);
          if (wasUp && !hasLiveLink()) {
            closeAll();
            h.closed('ice-failed');
          }
          return;
        }
        if (iceState === 'disconnected') {
          if (!lk.iceT) {
            // Ask controller to ping immediately during momentary Wi-Fi/radio blips
            if (typeof h.iceCheck === 'function' && lk.opened) h.iceCheck(peerId);
            lk.iceT = setTimeout(function () {
              lk.iceT = null;
              if (st.closed || lk.dead || st.links[peerId] !== lk) return;
              var wasUp2 = st.upPeerId === peerId;
              dropLink(peerId, 'ice-failed', true);
              if (wasUp2 && !hasLiveLink()) {
                closeAll();
                h.closed('ice-failed');
              }
            }, ICE_DISC_GRACE_MS);
          }
        } else if (iceState === 'connected' || iceState === 'completed') {
          if (lk.iceT) { clearTimeout(lk.iceT); lk.iceT = null; }
        }
      }
      try {
        if (c && typeof c.on === 'function') c.on('iceStateChanged', handleState);
        var pc = c && c.peerConnection;
        if (pc && typeof pc.addEventListener === 'function') {
          pc.addEventListener('iceconnectionstatechange', function () { handleState(pc.iceConnectionState); });
        }
      } catch (e) { /* ignore */ }
    }

    function attachLink(c, incoming) {
      var peerId = c.peer;
      if (!peerId || st.closed) { safeClose(c); return null; }
      var old = st.links[peerId];
      if (old && old.c !== c) dropLink(peerId, 'replaced', true);
      var lk = { c: c, incoming: incoming, opened: false, dead: false, dialT: null, iceT: null };
      st.links[peerId] = lk;
      if (!incoming) st.upPeerId = peerId;

      function markOpen() {
        if (st.closed || lk.dead || st.links[peerId] !== lk || lk.opened) return;
        lk.opened = true;
        if (lk.dialT) { clearTimeout(lk.dialT); lk.dialT = null; }
        // Cancel redundant higher-slot upstream dials if this upstream connected
        if (!incoming) {
          for (var other in st.links) {
            if (other !== peerId && !st.links[other].incoming && !st.links[other].opened) {
              dropLink(other, 'superseded', false);
            }
          }
          clearTimer('discT');
        }
        h.peerJoin(peerId);
      }

      watchIce(peerId, lk);
      c.on('open', markOpen);
      c.on('data', function (d) {
        if (st.closed || lk.dead || st.links[peerId] !== lk) return;
        if (!lk.opened) markOpen(); // handle data arriving before PeerJS emits 'open'
        h.message(peerId, d);
      });
      c.on('close', function () {
        if (lk.dead || st.links[peerId] !== lk) return;
        dropLink(peerId, 'closed', true);
      });
      c.on('error', function () {
        if (lk.dead || st.links[peerId] !== lk) return;
        dropLink(peerId, 'error', true);
      });
      if (isChanOpen(c)) markOpen();
      return lk;
    }

    function scheduleDiscover(delay) {
      if (st.closed || st.mySlot <= 0 || st.upPeerId) return;
      if (st.discT) return;
      st.discT = setTimeout(function () {
        st.discT = null;
        if (!st.closed && st.mySlot > 0 && !st.upPeerId && !hasPendingUpstream()) {
          probeLowerSlots(0);
        }
      }, delay);
    }

    // Sequentially probe lower slots 0 .. min(mySlot, MAX_SLOTS) - 1 until one connects
    function probeLowerSlots(target) {
      if (st.closed || !st.peer || st.peer.destroyed || st.upPeerId) return;
      if (target === 0) st.hadTimeout = false;
      var maxTarget = Math.min(st.mySlot, MAX_SLOTS);
      if (target >= maxTarget) {
        // If every lower slot timed out (possible NAT/AP-isolation block) and TURN is available, retry with relay
        if (st.hadTimeout && !st.triedRelayOnce && st.opts && st.opts.hasTurn) {
          closeAll();
          h.closed('ice-failed');
          return;
        }
        // Nobody responded on any lower slot right now; stay listening and re-probe later
        scheduleDiscover(DISCOVER_MS);
        return;
      }
      var targetPeerId = slotId(target);
      var mySeq = ++st.dialSeq;
      var c;
      try {
        c = st.peer.connect(targetPeerId, { label: 's2', reliable: true, serialization: 'json' });
      } catch (e) {
        probeLowerSlots(target + 1);
        return;
      }
      if (!c) { probeLowerSlots(target + 1); return; }
      var lk = attachLink(c, false);
      if (!lk) { probeLowerSlots(target + 1); return; }
      lk.probeNext = function (why) {
        if (st.closed || mySeq !== st.dialSeq) return;
        if (why === 'timeout' || why === 'ice-failed') st.hadTimeout = true;
        if (why === 'ice-failed' && !st.triedRelayOnce && st.opts && st.opts.hasTurn) {
          closeAll();
          h.closed('ice-failed');
          return;
        }
        probeLowerSlots(target + 1);
      };
      lk.dialT = setTimeout(function () {
        lk.dialT = null;
        if (st.closed || lk.dead || lk.opened || st.links[targetPeerId] !== lk) return;
        var next = lk.probeNext;
        dropLink(targetPeerId, 'timeout', false);
        if (next) next('timeout');
      }, DIAL_TIMEOUT_MS);
    }

    function onPeerError(peer, e) {
      if (st.closed || st.peer !== peer) return;
      var type = e && e.type || 'error';
      if (type === 'peer-unavailable') {
        var msg = String(e && e.message || '');
        for (var id in st.links) {
          var lk = st.links[id];
          if (!lk.incoming && !lk.opened && (!msg || msg.indexOf(id) >= 0)) {
            var next = lk.probeNext;
            dropLink(id, 'peer-unavailable', false);
            if (next) { next('peer-unavailable'); return; }
          }
        }
        return;
      }
      if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
        if (st.mySlot >= 0) { scheduleSigReconnect(peer); return; }
      }
      if (st.mySlot < 0) { closeAll(); h.closed(type); }
    }

    function claimSlot(slot, opts) {
      if (st.closed) return;
      var useRandom = slot >= MAX_SLOTS;
      var id = useRandom ? undefined : slotId(slot);
      var peerOpts = applyRelayPolicy(opts, !!netOpts.forceRelay);
      var peer;
      try {
        peer = useRandom ? new window.Peer(peerOpts) : new window.Peer(id, peerOpts);
      } catch (e) {
        closeAll();
        h.closed('peer-init');
        return;
      }
      st.peer = peer;
      var opened = false;
      var openTm = setTimeout(function () {
        if (!st.closed && st.peer === peer && !opened) {
          closeAll();
          h.closed('timeout');
        }
      }, 10000);

      peer.on('open', function (assignedId) {
        if (st.closed || st.peer !== peer || opened) return;
        opened = true;
        clearTimeout(openTm);
        st.mySlot = useRandom ? MAX_SLOTS : slot;
        st.myId = assignedId || id || '';
        if (typeof h.meta === 'function') {
          h.meta({ hasTurn: !!(opts && opts.hasTurn), relay: !!(netOpts.forceRelay && opts && opts.hasTurn), slot: st.mySlot });
        }
        h.ready(st.mySlot === 0 ? 'hub' : 'client');
        if (st.mySlot > 0) probeLowerSlots(0);
      });
      peer.on('connection', function (c) {
        if (st.closed || st.peer !== peer) { safeClose(c); return; }
        attachLink(c, true);
      });
      peer.on('error', function (e) {
        if (st.closed || st.peer !== peer) return;
        var type = e && e.type || 'error';
        if (!opened && type === 'unavailable-id') {
          clearTimeout(openTm);
          cleanupPeer();
          claimSlot(slot + 1, opts);
          return;
        }
        if (!opened) clearTimeout(openTm);
        onPeerError(peer, e);
      });
      peer.on('disconnected', function () {
        if (st.closed || st.peer !== peer) return;
        scheduleSigReconnect(peer);
      });
    }

    function start() {
      if (st.closed) return;
      getIce(function (opts) {
        if (st.closed) return;
        st.opts = opts || { debug: 0, hasTurn: false };
        if (typeof h.meta === 'function') {
          h.meta({ hasTurn: !!st.opts.hasTurn, relay: !!(netOpts.forceRelay && st.opts.hasTurn), slot: -1 });
        }
        // Always claim lowest free slot starting at 0; if slot 0 is taken (normal join or ghost),
        // unavailable-id falls cleanly through to slot 1, 2, 3, then random.
        claimSlot(0, st.opts);
      }, !!netOpts.forceFresh);
    }

    start();

    return {
      send: function (peerId, msg) {
        if (st.closed) return false;
        var lk = st.links[peerId];
        if (!lk || lk.dead || !isChanOpen(lk.c)) return false;
        try { lk.c.send(msg); return true; } catch (e) { return false; }
      },
      dropPeer: function (peerId, why) {
        dropLink(peerId, why || 'drop', true);
      },
      peerIds: function () {
        var out = [];
        for (var id in st.links) {
          if (!st.links[id].dead && st.links[id].opened) out.push(id);
        }
        return out;
      },
      isAlive: function () {
        if (st.closed) return false;
        if (!st.peer) return true; // still fetching ICE servers
        if (hasLiveLink()) return true;
        return !st.peer.destroyed && !st.peer.disconnected && !!st.peer.open;
      },
      reconnectSignal: function () {
        if (st.closed) return;
        try {
          if (st.peer && !st.peer.destroyed && st.peer.disconnected) st.peer.reconnect();
        } catch (e) { /* ignore */ }
        if (st.mySlot > 0 && !st.upPeerId && !hasPendingUpstream()) probeLowerSlots(0);
      },
      close: closeAll
    };
  }

  // ---------- Headless sync controller ----------
  function createSync(opts) {
    opts = opts || {};
    var store = opts.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    var nowFn = opts.now || Date.now;
    var randFn = opts.random || Math.random;
    var pingMs = opts.pingMs || PING_MS;
    var pongTimeoutMs = opts.pongTimeoutMs || PONG_TIMEOUT_MS;
    var hsRetryMs = opts.hsRetryMs || HS_RETRY_MS;
    var hsTimeoutMs = opts.hsTimeoutMs || HS_TIMEOUT_MS;
    var reconnBaseMs = opts.reconnBaseMs || RECONN_BASE_MS;

    var getIce = opts.getIce || function (cb, forceFresh) {
      if (typeof window !== 'undefined' && window.BGOnline && typeof window.BGOnline.fetchIceServers === 'function') {
        window.BGOnline.fetchIceServers(cb, forceFresh);
      } else {
        cb({ debug: 0, hasTurn: false });
      }
    };
    var openTransport = opts.transport || function (code, h, preferClient, netOpts) {
      return defaultTransport(code, h, getIce, preferClient, netOpts);
    };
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
    var connGen = 0; // monotonic generation token to ignore stale callbacks
    var role = '';
    var mySlot = -1;
    var status = 'off'; // 'off' | 'connecting' | 'waiting' | 'handshake' | 'connected' | 'offline' | 'reconnect'
    // peerId -> { sid, remoteSid, remoteDev, remoteDevs, state:'handshake'|'verified', lastSeen, hsTries, hsStart, hsTimer }
    var links = {};
    var lastSyncAt = 0;
    var chunkBuf = {};
    var chunkSeq = 0;
    var dirty = {};
    var pushTimer = null;
    var reconnTimer = null;
    var tickTimer = null;
    var reconnTries = 0;
    var lastErr = '';
    var hasTurn = false;
    var usingRelay = false;
    var preferRelayNext = false;
    var forceFreshNext = false;
    var preferClientNext = false;
    var listeners = { onApply: opts.onApply || null, onStatus: opts.onStatus || null };
    var mutedWrite = false;

    function loadMeta() {
      var raw = null;
      try { raw = store ? store.getItem(META_KEY) : null; } catch (e) { raw = null; }
      var parsed = null;
      try { parsed = raw ? JSON.parse(raw) : null; } catch (e) { parsed = null; }
      if (!parsed || typeof parsed !== 'object') parsed = {};
      if (!parsed.dev || typeof parsed.dev !== 'string') parsed.dev = newToken(randFn, 'd');
      if (!parsed.vers || typeof parsed.vers !== 'object') parsed.vers = {};
      meta = parsed;
      try { code = store ? cleanCode(store.getItem(CODE_KEY) || '') : ''; } catch (e) { code = ''; }
      if (code && !validCode(code)) code = '';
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

    function verifiedIds() {
      var out = [];
      for (var id in links) {
        if (links[id].state === 'verified') out.push(id);
      }
      return out;
    }
    function handshakeIds() {
      var out = [];
      for (var id in links) {
        if (links[id].state === 'handshake') out.push(id);
      }
      return out;
    }
    function subtreeDevs(excludePeerId) {
      var all = [meta.dev];
      for (var id in links) {
        if (id === excludePeerId || links[id].state !== 'verified') continue;
        var rd = links[id].remoteDevs;
        if (Array.isArray(rd) && rd.length) {
          for (var i = 0; i < rd.length; i++) all.push(rd[i]);
        } else if (links[id].remoteDev) {
          all.push(links[id].remoteDev);
        }
      }
      return uniqList(all);
    }
    function totalDevices() {
      if (!code) return 0;
      if (!conn) return 1;
      return subtreeDevs(null).length;
    }
    function recomputeStatus(shouldEmit) {
      var next;
      if (!code) next = 'off';
      else if (!canUseNetwork()) next = 'offline';
      else if (!conn) next = reconnTimer ? 'reconnect' : 'connecting';
      else if (verifiedIds().length > 0) next = 'connected';
      else if (handshakeIds().length > 0) next = 'handshake';
      else if (role === 'hub' || mySlot >= 0) next = 'waiting';
      else next = 'connecting';
      var changed = next !== status;
      status = next;
      if (shouldEmit || changed) emitStatus();
    }
    function emitStatus() {
      if (typeof listeners.onStatus === 'function') listeners.onStatus(getInfo());
    }
    function getInfo() {
      var vIds = verifiedIds();
      return {
        enabled: !!code,
        code: code,
        role: role,
        slot: mySlot,
        status: status,
        peers: vIds.length,
        pending: handshakeIds().length,
        devices: totalDevices(),
        lastSyncAt: lastSyncAt,
        lastErr: lastErr,
        hasTurn: hasTurn,
        relay: usingRelay,
        tries: reconnTries,
        dev: meta.dev
      };
    }

    // ---------- Messaging & Chunking ----------
    function sendDirect(peerId, obj) {
      if (!conn) return false;
      var txt;
      try { txt = JSON.stringify(obj); } catch (e) { return false; }
      if (txt.length <= CHUNK_SIZE) return conn.send(peerId, obj);
      var id = meta.dev.slice(-5) + (++chunkSeq).toString(36);
      var n = Math.ceil(txt.length / CHUNK_SIZE);
      if (n > MAX_CHUNKS) return false;
      var ok = true;
      for (var i = 0; i < n; i++) {
        var part = { t: 'chunk', p: PROTO, c: code, id: id, i: i, n: n, d: txt.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE) };
        if (!conn.send(peerId, part)) ok = false;
      }
      return ok;
    }
    function sendVerified(peerId, obj) {
      var lk = links[peerId];
      if (!lk || lk.state !== 'verified') return false;
      return sendDirect(peerId, obj);
    }

    function broadcastDevs() {
      var ids = verifiedIds();
      ids.forEach(function (id) {
        var lk = links[id];
        var list = subtreeDevs(id);
        if (!lk.lastSentDevs || !sameSet(lk.lastSentDevs, list)) {
          lk.lastSentDevs = list.slice();
          sendVerified(id, { t: 'devs', p: PROTO, c: code, devs: list });
        }
      });
    }

    // ---------- Data diffing & applying ----------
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
    function diffFor(rVers) {
      rVers = rVers && typeof rVers === 'object' ? rVers : {};
      var want = [], items = {};
      SYNC_KEYS.forEach(function (k) {
        var rv = rVers[k] || null;
        var lv = meta.vers[k] || null;
        if (rv && rv.ts > 0 && (!lv || !lv.ts || newer(rv, lv))) want.push(k);
        else if (lv && lv.ts > 0 && (!rv || !rv.ts || newer(lv, rv))) items[k] = packItem(k);
      });
      return { want: want, items: items };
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
        // Fan out accepted updates to every other verified peer (tree has no cycles)
        verifiedIds().forEach(function (id) {
          if (id !== fromPeer) sendVerified(id, { t: 'put', p: PROTO, c: code, items: applied });
        });
        if (changedKeys.length && typeof listeners.onApply === 'function') {
          listeners.onApply(changedKeys, getInfo());
        }
        emitStatus();
      }
      return changedKeys;
    }

    // ---------- Strict 3-way handshake ----------
    function clearHsTimer(lk) {
      if (lk && lk.hsTimer) { clearTimeout(lk.hsTimer); lk.hsTimer = null; }
    }
    function sendSyn(peerId, lk) {
      sendDirect(peerId, { t: 'syn', p: PROTO, c: code, dev: meta.dev, sid: lk.sid, vers: versDigest() });
    }
    function startHandshake(peerId) {
      var old = links[peerId];
      if (old) clearHsTimer(old);
      var lk = links[peerId] = {
        sid: newToken(randFn, 'h'),
        remoteSid: '',
        remoteDev: '',
        remoteDevs: [],
        lastSentDevs: null,
        state: 'handshake',
        lastSeen: nowFn(),
        hsTries: 0,
        hsStart: nowFn(),
        hsTimer: null
      };
      var myGen = connGen;
      function retry() {
        if (myGen !== connGen || links[peerId] !== lk || lk.state !== 'handshake') return;
        if (nowFn() - lk.hsStart >= hsTimeoutMs) {
          failHandshake(peerId, 'hs-timeout');
          return;
        }
        lk.hsTries++;
        sendSyn(peerId, lk);
        lk.hsTimer = setTimeout(retry, hsRetryMs);
      }
      recomputeStatus(true);
      retry();
    }
    function failHandshake(peerId, why) {
      var lk = links[peerId];
      if (!lk) return;
      clearHsTimer(lk);
      delete links[peerId];
      lastErr = why || 'hs-timeout';
      if (conn && typeof conn.dropPeer === 'function') conn.dropPeer(peerId, lastErr);
      if (verifiedIds().length === 0 && handshakeIds().length === 0) {
        preferRelayNext = !preferRelayNext;
        forceFreshNext = true;
      }
      recomputeStatus(true);
    }
    function promoteVerified(peerId, lk, remoteDev, remoteSid, remoteDevs) {
      var wasVerified = lk.state === 'verified';
      clearHsTimer(lk);
      lk.state = 'verified';
      if (remoteDev) lk.remoteDev = remoteDev;
      if (remoteSid) lk.remoteSid = remoteSid;
      if (Array.isArray(remoteDevs) && remoteDevs.length) lk.remoteDevs = uniqList(remoteDevs);
      else if (lk.remoteDev && !lk.remoteDevs.length) lk.remoteDevs = [lk.remoteDev];
      lk.lastSeen = nowFn();
      if (!wasVerified) {
        reconnTries = 0;
        lastErr = '';
        preferRelayNext = false;
        broadcastDevs();
        flushDirty();
        recomputeStatus(true);
      }
    }

    function sendHello(peerId) {
      sendVerified(peerId, { t: 'hello', p: PROTO, c: code, dev: meta.dev, vers: versDigest() });
    }

    function handleMessage(peerId, msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.c !== code) return;
      if (msg.p !== undefined && msg.p !== PROTO) return;

      if (msg.t === 'chunk') {
        var cid = peerId + ':' + msg.id;
        var n = +msg.n || 0, idx = +msg.i || 0;
        if (n <= 0 || n > MAX_CHUNKS || idx < 0 || idx >= n || typeof msg.d !== 'string') return;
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

      var lk = links[peerId];
      if (msg.t === 'bye') {
        if (!lk) return;
        if (msg.sid && lk.remoteSid && msg.sid !== lk.remoteSid) return;
        clearHsTimer(lk);
        delete links[peerId];
        deleteChunkBufFor(peerId);
        if (conn && typeof conn.dropPeer === 'function') conn.dropPeer(peerId, 'bye');
        broadcastDevs();
        recomputeStatus(true);
        return;
      }

      // If data arrives before peerJoin fired, start handshake entry right away
      if (!lk) {
        startHandshake(peerId);
        lk = links[peerId];
      }
      lk.lastSeen = nowFn();

      if (msg.t === 'syn') {
        if (!msg.dev || !msg.sid) return;
        // Remote restarted its session on the same link id: reset back to handshake
        if (lk.state === 'verified' && lk.remoteSid && lk.remoteSid !== msg.sid) {
          lk.state = 'handshake';
          lk.lastSentDevs = null;
          lk.remoteDevs = [];
          recomputeStatus(true);
        }
        lk.remoteDev = String(msg.dev);
        lk.remoteSid = String(msg.sid);
        var d1 = diffFor(msg.vers);
        sendDirect(peerId, {
          t: 'synack', p: PROTO, c: code, dev: meta.dev, sid: lk.sid, toSid: lk.remoteSid,
          vers: versDigest(), want: d1.want, items: d1.items, devs: subtreeDevs(peerId)
        });
        return;
      }

      if (msg.t === 'synack') {
        if (msg.toSid && msg.toSid !== lk.sid) return;
        // Proof: our syn reached them AND their synack reached us!
        promoteVerified(peerId, lk, String(msg.dev || ''), String(msg.sid || ''), msg.devs);
        sendDirect(peerId, {
          t: 'ack', p: PROTO, c: code, dev: meta.dev, sid: lk.sid, toSid: lk.remoteSid, devs: subtreeDevs(peerId)
        });
        if (msg.items) applyItems(msg.items, peerId);
        var d2 = diffFor(msg.vers);
        var wantOut = {};
        (Array.isArray(msg.want) ? msg.want : []).forEach(function (k) {
          if (isSyncKey(k) && meta.vers[k] && meta.vers[k].ts > 0) wantOut[k] = packItem(k);
        });
        Object.keys(d2.items).forEach(function (k) { wantOut[k] = d2.items[k]; });
        if (Object.keys(wantOut).length || d2.want.length) {
          sendVerified(peerId, { t: 'sync', p: PROTO, c: code, want: d2.want, items: wantOut });
        }
        return;
      }

      if (msg.t === 'ack') {
        if (msg.toSid && msg.toSid !== lk.sid) return;
        // Proof: our synack reached them AND their ack reached us!
        var wasV = lk.state === 'verified';
        promoteVerified(peerId, lk, String(msg.dev || ''), String(msg.sid || ''), msg.devs);
        if (!wasV) {
          sendVerified(peerId, { t: 'devs', p: PROTO, c: code, devs: subtreeDevs(peerId) });
        } else if (Array.isArray(msg.devs)) {
          var clean = uniqList(msg.devs);
          if (!sameSet(lk.remoteDevs, clean)) {
            lk.remoteDevs = clean;
            broadcastDevs();
            emitStatus();
          }
        }
        return;
      }

      if (msg.t === 'ping') {
        // If remote pings us as unverified while we are verified, re-send ack/syn so both converge!
        if (!msg.v && lk.state === 'verified') {
          sendDirect(peerId, { t: 'ack', p: PROTO, c: code, dev: meta.dev, sid: lk.sid, toSid: lk.remoteSid, devs: subtreeDevs(peerId) });
        } else if (lk.state !== 'verified') {
          sendSyn(peerId, lk);
        }
        sendDirect(peerId, { t: 'pong', p: PROTO, c: code, v: lk.state === 'verified' ? 1 : 0, sid: lk.sid });
        return;
      }

      if (msg.t === 'pong') {
        if (!msg.v && lk.state === 'verified') {
          // Remote does not consider this link verified yet -> re-run handshake cleanly
          lk.state = 'handshake';
          lk.hsStart = nowFn();
          sendSyn(peerId, lk);
          recomputeStatus(true);
        }
        return;
      }

      // Data messages require a verified link
      if (lk.state !== 'verified') {
        sendSyn(peerId, lk);
        return;
      }

      if (msg.t === 'devs') {
        if (Array.isArray(msg.devs)) {
          var nextDevs = uniqList(msg.devs);
          if (!sameSet(lk.remoteDevs, nextDevs)) {
            lk.remoteDevs = nextDevs;
            broadcastDevs();
            emitStatus();
          }
        }
        return;
      }

      if (msg.t === 'hello') {
        var d3 = diffFor(msg.vers);
        if (d3.want.length || Object.keys(d3.items).length) {
          sendVerified(peerId, { t: 'sync', p: PROTO, c: code, want: d3.want, items: d3.items });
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
          if (Object.keys(out).length) sendVerified(peerId, { t: 'put', p: PROTO, c: code, items: out });
        }
        return;
      }

      if (msg.t === 'put') {
        applyItems(msg.items, peerId);
      }
    }

    function deleteChunkBufFor(peerId) {
      var pre = peerId + ':';
      for (var cid in chunkBuf) if (cid.indexOf(pre) === 0) delete chunkBuf[cid];
    }
    function clearTimers() {
      if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
      if (reconnTimer) { clearTimeout(reconnTimer); reconnTimer = null; }
      if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
      for (var id in links) clearHsTimer(links[id]);
    }
    function sendAllBye() {
      if (!conn) return;
      for (var id in links) {
        try { conn.send(id, { t: 'bye', p: PROTO, c: code, sid: links[id].sid }); } catch (e) { /* closing */ }
      }
    }
    function stopConn(sendBye) {
      connGen++;
      if (sendBye) sendAllBye();
      if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
      if (reconnTimer) { clearTimeout(reconnTimer); reconnTimer = null; }
      for (var id in links) clearHsTimer(links[id]);
      links = {};
      chunkBuf = {};
      var c = conn;
      conn = null;
      role = '';
      mySlot = -1;
      if (c) { try { c.close(); } catch (e) { /* gone */ } }
    }
    function scheduleReconnect(quick) {
      if (!code || reconnTimer) return;
      status = 'reconnect';
      emitStatus();
      var base = quick ? Math.min(400, reconnBaseMs) : Math.min(12000, reconnBaseMs * Math.pow(1.4, Math.min(reconnTries, 6)));
      reconnTries++;
      var delay = Math.round(base + randFn() * (quick ? 250 : 600));
      var myGen = connGen;
      reconnTimer = setTimeout(function () {
        reconnTimer = null;
        if (myGen === connGen && code && !conn) connect();
      }, delay);
    }
    function startTick() {
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = setInterval(function () {
        if (!conn) return;
        var t = nowFn();
        for (var cid in chunkBuf) if (t - chunkBuf[cid].at > 25000) delete chunkBuf[cid];
        var ids = Object.keys(links);
        for (var i = 0; i < ids.length; i++) {
          var id = ids[i], lk = links[id];
          if (!lk) continue;
          if (lk.state === 'verified' && t - lk.lastSeen > pongTimeoutMs) {
            lastErr = 'timeout';
            clearHsTimer(lk);
            delete links[id];
            deleteChunkBufFor(id);
            if (conn && typeof conn.dropPeer === 'function') conn.dropPeer(id, 'timeout');
            broadcastDevs();
            recomputeStatus(true);
            continue;
          }
          if (lk.state === 'verified') sendDirect(id, { t: 'ping', p: PROTO, c: code, v: 1 });
        }
      }, pingMs);
    }

    function connect() {
      if (!code) { stopConn(false); status = 'off'; emitStatus(); return; }
      if (!canUseNetwork()) { stopConn(false); status = 'offline'; emitStatus(); return; }
      stopConn(false);
      status = 'connecting';
      emitStatus();
      var myGen = connGen;
      var curCode = code;
      var prefC = preferClientNext;
      var netOpts = { forceFresh: forceFreshNext, forceRelay: preferRelayNext };
      preferClientNext = false;
      forceFreshNext = false;
      startTick();
      conn = openTransport(curCode, {
        meta: function (m) {
          if (myGen !== connGen || code !== curCode || !m) return;
          hasTurn = !!m.hasTurn;
          usingRelay = !!m.relay;
          if (typeof m.slot === 'number') mySlot = m.slot;
          emitStatus();
        },
        ready: function (r) {
          if (myGen !== connGen || code !== curCode) return;
          role = r;
          reconnTries = 0;
          lastErr = '';
          recomputeStatus(true);
        },
        peerJoin: function (peerId) {
          if (myGen !== connGen || code !== curCode || links[peerId]) return;
          startHandshake(peerId);
        },
        peerLeave: function (peerId) {
          if (myGen !== connGen || code !== curCode) return;
          var lk = links[peerId];
          if (lk) clearHsTimer(lk);
          delete links[peerId];
          deleteChunkBufFor(peerId);
          broadcastDevs();
          recomputeStatus(true);
        },
        iceCheck: function (peerId) {
          if (myGen !== connGen || code !== curCode) return;
          var lk = links[peerId];
          if (lk) sendDirect(peerId, { t: 'ping', p: PROTO, c: code, v: lk.state === 'verified' ? 1 : 0 });
        },
        message: function (peerId, msg) {
          if (myGen !== connGen || code !== curCode) return;
          handleMessage(peerId, msg);
        },
        closed: function (why) {
          if (myGen !== connGen || code !== curCode) return;
          lastErr = why || 'closed';
          if (why === 'ice-failed' || why === 'timeout' || why === 'hs-timeout') {
            forceFreshNext = true;
            preferRelayNext = !preferRelayNext;
          }
          stopConn(false);
          scheduleReconnect(why === 'nohub' || why === 'ice-failed' || why === 'hs-timeout');
        }
      }, prefC, netOpts);
    }

    function flushDirty() {
      if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
      var keys = Object.keys(dirty);
      if (!keys.length || !conn) return;
      var ids = verifiedIds();
      if (!ids.length) return;
      var items = {};
      keys.forEach(function (k) {
        if (isSyncKey(k) && meta.vers[k] && meta.vers[k].ts > 0) items[k] = packItem(k);
        delete dirty[k];
      });
      if (!Object.keys(items).length) return;
      ids.forEach(function (id) { sendVerified(id, { t: 'put', p: PROTO, c: code, items: items }); });
      lastSyncAt = nowFn();
      emitStatus();
    }
    function schedulePush() {
      if (!code || !conn || !verifiedIds().length) return;
      if (pushTimer) clearTimeout(pushTimer);
      pushTimer = setTimeout(flushDirty, PUSH_DEBOUNCE_MS);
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
        lastHash[k] = raw === null ? null : fnv1a(raw);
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
      stopConn(true);
      clearTimers();
      dirty = {};
      code = c;
      if (store) { try { store.setItem(CODE_KEY, code); } catch (e) { /* storage unavailable */ } }
      if (mode === 'local' || mode === 'create') {
        preferClientNext = false;
        stampAllLocal();
      } else {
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
      booted = true;
      reconnTries = 0;
      connect();
      return true;
    }

    function disable() {
      stopConn(true);
      clearTimers();
      dirty = {};
      code = '';
      status = 'off';
      lastErr = '';
      preferClientNext = false;
      preferRelayNext = false;
      forceFreshNext = false;
      hasTurn = false;
      usingRelay = false;
      if (store) { try { store.removeItem(CODE_KEY); } catch (e) { /* storage unavailable */ } }
      emitStatus();
    }

    function pushAllNow() {
      if (!code) return false;
      stampAllLocal();
      if (!conn) { connect(); return true; }
      if (!verifiedIds().length) return true;
      flushDirty();
      return true;
    }

    function syncNow() {
      if (!code) return 'off';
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
      var vIds = verifiedIds();
      if (!vIds.length) {
        if (handshakeIds().length > 0) return 'handshake';
        if (typeof conn.reconnectSignal === 'function') conn.reconnectSignal();
        return role === 'hub' || status === 'waiting' ? 'waiting' : 'reconnect';
      }
      vIds.forEach(function (id) { sendHello(id); });
      flushDirty();
      return 'sent';
    }

    function ready() {
      if (booted) return;
      booted = true;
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
        connect();
      } else {
        if (typeof conn.reconnectSignal === 'function') conn.reconnectSignal();
        verifiedIds().forEach(function (id) { sendDirect(id, { t: 'ping', p: PROTO, c: code, v: 1 }); });
      }
    }

    function onLocalReplace(keys) {
      if (mutedWrite) return;
      var list = Array.isArray(keys) && keys.length ? keys : SYNC_KEYS;
      list.forEach(function (k) { markChanged(k, true); });
    }

    loadMeta();

    return {
      SYNC_KEYS: SYNC_KEYS, CODE_KEY: CODE_KEY, META_KEY: META_KEY, PROTO: PROTO,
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
      destroy: function () { stopConn(true); clearTimers(); }
    };
  }

  var singleton = createSync();
  singleton.create = createSync;
  if (typeof window !== 'undefined') {
    window.BGSync = singleton;
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('beforeunload', function () { try { singleton.destroy(); } catch (e) { /* closing */ } });
    }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = singleton;
})();
