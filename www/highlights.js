/* Ballgames Physics – match history and highlight storage.
 * A highlight clip is a run of recorded physics frames (the same 88-value frames the replay uses),
 * kept at 30 per second and squeezed into 16-bit integers; playback interpolates between them.
 * History lives in localStorage; highlight data in IndexedDB (browser) or in app files (Android). */
(function () {
  'use strict';

  // ---- frame layout (must match the replay recorder in game.js) ----
  var FS = 90, STEP = 4, RATE = 120 / STEP; // keep every 4th physics step: 30 frames per second
  var POS = 2, ANG = 5000, MS = 1000, ONE = 1, JUMP = 250;
  var SCALE = [], ANGLE = {}, DISCRETE = {}, PLACE = {};
  // kind: 'a' angle, 'd' discrete (nearest frame), 'p' position (nearest frame when it jumps, e.g. a re-drop)
  function add(scale, kind) {
    var j = SCALE.length;
    if (kind === 'a') ANGLE[j] = 1; else if (kind === 'd') DISCRETE[j] = 1; else if (kind === 'p') PLACE[j] = 1;
    SCALE.push(scale);
  }
  add(MS); // time since the clip start
  for (var i = 0; i < 4; i++) { add(POS, 'p'); add(POS, 'p'); add(ANG, 'a'); add(ANG); add(ONE, 'd'); add(MS); add(MS); add(MS); } // x y a leg press sc cT stun
  for (i = 0; i < 2; i++) { add(POS, 'p'); add(POS, 'p'); add(ANG, 'a'); add(4); add(4); add(ONE, 'd'); } // x y ang vx vy lastTeam
  add(ONE, 'd'); add(POS, 'p'); add(POS, 'p'); add(ONE, 'd'); // item: on, x, y, type
  add(POS); // goal top
  for (i = 0; i < 10; i++) add(MS); // fire, shield, freeze (2 each), big (4)
  add(MS); add(ONE, 'd'); // magnet time, holder
  add(100); // bomb fuse (up to a minute)
  add(MS); add(MS); add(MS); add(MS); add(POS, 'p'); // quake t/dur, tornado t/dur, tornado x
  for (i = 0; i < 3; i++) { add(POS, 'd'); add(POS, 'd'); add(POS, 'd'); add(MS); } // craters x r d t
  add(10000); add(POS, 'd'); add(POS, 'd'); add(MS); add(POS, 'd'); add(MS); add(ONE, 'd'); add(ONE, 'd'); // fog, bolt x y age, warn x, zap, zap ball, bomb gone
  add(ONE, 'd'); add(ONE, 'd'); // last player of each side to touch the first ball
  if (SCALE.length !== FS) throw new Error('highlight frame layout mismatch');
  var TAU = Math.PI * 2;
  function wrapA(a) { a = a % TAU; if (a > Math.PI) a -= TAU; else if (a <= -Math.PI) a += TAU; return a; }
  function q16(v, s) { v = Math.round(v * s); return v > 32767 ? 32767 : (v < -32767 ? -32767 : (v === v ? v : 0)); }

  // recorder ring buffer (buf, ring size, frame size) frames [from, to] -> compact clip frames
  function encode(buf, ring, from, to) {
    var n = Math.floor((to - from) / STEP) + 1, out = new Int16Array(n * FS), t0 = buf[(from % ring) * FS];
    for (var f = 0; f < n; f++) {
      var o = ((from + f * STEP) % ring) * FS, d = f * FS;
      out[d] = q16(buf[o] - t0, MS);
      for (var j = 1; j < FS; j++) out[d + j] = q16(ANGLE[j] ? wrapA(buf[o + j]) : buf[o + j], SCALE[j]);
    }
    return out;
  }
  // encode a single frame from recorder buffer into dst[dOff..dOff+FS-1]
  function encodeOne(buf, o, t0, dst, dOff) {
    dst[dOff] = q16(buf[o] - t0, MS);
    for (var j = 1; j < FS; j++) dst[dOff + j] = q16(ANGLE[j] ? wrapA(buf[o + j]) : buf[o + j], SCALE[j]);
  }
  // frame at (fractional) position k of a clip, written into `dst` (a Float32Array of FS values)
  function frameAt(frames, k, dst) {
    var n = frames.length / FS, a = Math.max(0, Math.min(n - 1, Math.floor(k))), b = Math.min(n - 1, a + 1), u = Math.max(0, Math.min(1, k - a));
    var oa = a * FS, ob = b * FS;
    for (var j = 0; j < FS; j++) {
      var va = frames[oa + j] / SCALE[j], vb = frames[ob + j] / SCALE[j];
      if (DISCRETE[j] || (PLACE[j] && Math.abs(vb - va) > JUMP)) dst[j] = u < 0.5 ? va : vb;
      else if (ANGLE[j]) dst[j] = va + wrapA(vb - va) * u;
      else dst[j] = va + (vb - va) * u;
    }
    return dst;
  }

  // frames are stored as the change from the previous frame (mostly tiny numbers, which compress far better)
  function delta(fr) {
    var out = new Int16Array(fr.length);
    for (var j = 0; j < FS && j < fr.length; j++) out[j] = fr[j];
    for (var o = FS; o < fr.length; o++) out[o] = fr[o] - fr[o - FS]; // wraps around like 16-bit integers
    return out;
  }
  function undelta(fr) { for (var o = FS; o < fr.length; o++) fr[o] = fr[o] + fr[o - FS]; return fr; }

  // ---- packing a match's highlight: header JSON + all clip frames, gzip when the platform has it ----
  function pack(hl) {
    // len: how many 16-bit values of frames the clip has (v2 kept that in n, the number of saves, which it overwrote)
    var head = { v: 3, fs: FS, match: hl.match, clips: hl.clips.map(function (c) { var m = Object.assign({}, c); delete m.frames; m.len = c.frames.length; return m; }) };
    var json = new TextEncoder().encode(JSON.stringify(head)), pad = json.length % 2;
    var total = 4 + json.length + pad, i;
    for (i = 0; i < hl.clips.length; i++) total += hl.clips[i].frames.byteLength;
    var out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, json.length, true); out.set(json, 4);
    var o = 4 + json.length + pad;
    for (i = 0; i < hl.clips.length; i++) { var fr = delta(hl.clips[i].frames); out.set(new Uint8Array(fr.buffer), o); o += fr.byteLength; }
    return gzip(out).then(function (z) {
      var res = new Uint8Array(5 + z.data.length);
      res.set([66, 71, 72, 49, z.gz ? 1 : 0]); res.set(z.data, 5); // "BGH1" + flag
      return res;
    });
  }
  function unpack(bytes) {
    if (!(bytes && bytes.length > 5 && bytes[0] === 66 && bytes[1] === 71 && bytes[2] === 72)) return Promise.reject(new Error('not a highlight'));
    var body = bytes.subarray(5);
    return (bytes[4] ? gunzip(body) : Promise.resolve(body)).then(function (raw) {
      var copy = new Uint8Array(raw.length); copy.set(raw);
      var dv = new DataView(copy.buffer), len = dv.getUint32(0, true);
      var head = JSON.parse(new TextDecoder().decode(copy.subarray(4, 4 + len)));
      if (head.fs !== FS) throw new Error('old highlight format');
      var o = 4 + len + (len % 2);
      head.clips.forEach(function (c) {
        var len = head.v >= 3 ? c.len : c.n;
        c.frames = undelta(new Int16Array(copy.buffer, o, len)); o += len * 2;
        delete c.len;
        // highlights kept by v2.5–v2.9.1: count the saves (or misses) again from the clip's moments
        if (head.v < 3) c.n = c.marks.filter(function (m) { return m.kind === (c.kind === 'miss' ? 'miss' : 'save'); }).length || 1;
      });
      return { match: head.match, clips: head.clips };
    });
  }
  // ---- packing a full match recording ("BGF1"): header JSON + round frame arrays, gzip ----
  function packFull(full) {
    var head = {
      v: 1, fs: FS, match: full.match, events: full.events || [], dur: full.dur || 0,
      rounds: full.rounds.map(function (r) { var m = Object.assign({}, r); delete m.frames; m.len = r.frames.length; return m; })
    };
    var json = new TextEncoder().encode(JSON.stringify(head)), pad = json.length % 2;
    var total = 4 + json.length + pad, i;
    for (i = 0; i < full.rounds.length; i++) total += full.rounds[i].frames.byteLength;
    var out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, json.length, true); out.set(json, 4);
    var o = 4 + json.length + pad;
    for (i = 0; i < full.rounds.length; i++) { var fr = delta(full.rounds[i].frames); out.set(new Uint8Array(fr.buffer), o); o += fr.byteLength; }
    return gzip(out).then(function (z) {
      var res = new Uint8Array(5 + z.data.length);
      res.set([66, 71, 70, 49, z.gz ? 1 : 0]); res.set(z.data, 5); // "BGF1" + flag
      return res;
    });
  }
  function unpackFull(bytes) {
    if (!(bytes && bytes.length > 5 && bytes[0] === 66 && bytes[1] === 71 && bytes[2] === 70)) return Promise.reject(new Error('not a full match'));
    var body = bytes.subarray(5);
    return (bytes[4] ? gunzip(body) : Promise.resolve(body)).then(function (raw) {
      var copy = new Uint8Array(raw.length); copy.set(raw);
      var dv = new DataView(copy.buffer), len = dv.getUint32(0, true);
      var head = JSON.parse(new TextDecoder().decode(copy.subarray(4, 4 + len)));
      if (head.fs !== FS) throw new Error('old full format');
      var o = 4 + len + (len % 2);
      head.rounds.forEach(function (r) {
        var rlen = r.len;
        r.frames = undelta(new Int16Array(copy.buffer, o, rlen)); o += rlen * 2;
        delete r.len;
      });
      return { match: head.match, rounds: head.rounds, events: head.events || [], dur: head.dur || 0 };
    });
  }
  function streamBytes(bytes, ts) {
    var s = new Blob([bytes]).stream().pipeThrough(ts);
    return new Response(s).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function canStream() { return typeof Blob !== 'undefined' && Blob.prototype && typeof Blob.prototype.stream === 'function' && typeof Response !== 'undefined'; }
  function gzip(bytes) {
    if (typeof CompressionStream === 'undefined' || !canStream()) return Promise.resolve({ gz: false, data: bytes });
    return streamBytes(bytes, new CompressionStream('gzip')).then(function (d) { return { gz: true, data: d }; }, function () { return { gz: false, data: bytes }; });
  }
  function gunzip(bytes) {
    if (typeof DecompressionStream === 'undefined' || !canStream()) return Promise.reject(new Error('no_gunzip'));
    return streamBytes(bytes, new DecompressionStream('gzip')).catch(function () { throw new Error('gunzip_fail'); });
  }

  // ---- storage of the packed highlights ----
  var native = window.BGNative && typeof window.BGNative.hlPut === 'function' ? window.BGNative : null;
  var HL_CHUNK = 196608; // 192 KB raw bytes per JNI bridge call (safe for multi-MB full-match videos on Android)
  function toB64(u8) { var s = '', CH = 0x8000; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
  function fromB64(b64) { var s = atob(b64), u8 = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; }
  function nativePut(id, bytes) {
    if (typeof native.hlPutBegin === 'function' && typeof native.hlPutChunk === 'function' && typeof native.hlPutEnd === 'function') {
      if (!native.hlPutBegin(id)) return false;
      for (var o = 0; o < bytes.length; o += HL_CHUNK) {
        if (!native.hlPutChunk(toB64(bytes.subarray(o, Math.min(bytes.length, o + HL_CHUNK))))) {
          if (typeof native.hlPutAbort === 'function') native.hlPutAbort();
          return false;
        }
      }
      return !!native.hlPutEnd();
    }
    return !!native.hlPut(id, toB64(bytes));
  }
  function nativeGet(id) {
    if (typeof native.hlGetSize === 'function' && typeof native.hlGetChunk === 'function') {
      var sz = native.hlGetSize(id);
      if (sz < 0) return null;
      var out = new Uint8Array(sz);
      for (var o = 0; o < sz; o += HL_CHUNK) {
        var b64 = native.hlGetChunk(id, o, Math.min(HL_CHUNK, sz - o));
        if (!b64) return null;
        var part = fromB64(b64);
        out.set(part, o);
      }
      return out;
    }
    var b = native.hlGet(id);
    return b ? fromB64(b) : null;
  }
  var dbP = null, memory = {}, fullMemKeys = [];
  function cacheMem(id, bytes) {
    memory[id] = bytes;
    if (id.indexOf('full_') === 0) {
      var idx = fullMemKeys.indexOf(id);
      if (idx >= 0) fullMemKeys.splice(idx, 1);
      fullMemKeys.push(id);
      while (fullMemKeys.length > 2) delete memory[fullMemKeys.shift()];
    }
  }
  function db() {
    if (!dbP) dbP = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no indexedDB')); return; }
      var q = indexedDB.open('bgp_highlights', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('hl'); };
      q.onsuccess = function () { res(q.result); };
      q.onerror = function () { rej(q.error); };
    });
    return dbP;
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('hl', mode), r = fn(tx.objectStore('hl'));
        tx.oncomplete = function () { res(r && r.result); };
        tx.onerror = tx.onabort = function () { rej(tx.error || new Error('storage failed')); };
      });
    });
  }
  var store = {
    put: function (id, bytes) {
      if (native) return Promise.resolve().then(function () {
        if (!nativePut(id, bytes)) throw new Error('storage full');
        if (id.indexOf('full_') === 0) cacheMem(id, bytes);
      });
      return idb('readwrite', function (s) { return s.put(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), id); })
        .catch(function (e) { if (e && e.name === 'QuotaExceededError') throw e; cacheMem(id, bytes); });
    },
    get: function (id) {
      if (memory[id]) return Promise.resolve(memory[id]);
      if (native) return Promise.resolve().then(function () {
        var u = nativeGet(id);
        if (!u) throw new Error('missing');
        if (id.indexOf('full_') === 0) cacheMem(id, u);
        return u;
      });
      return idb('readonly', function (s) { return s.get(id); }).then(function (v) { if (!v) throw new Error('missing'); return new Uint8Array(v); });
    },
    del: function (id) {
      delete memory[id];
      var fi = fullMemKeys.indexOf(id);
      if (fi >= 0) fullMemKeys.splice(fi, 1);
      if (native) { native.hlDel(id); return Promise.resolve(); }
      return idb('readwrite', function (s) { return s.delete(id); }).catch(function () { /* already gone */ });
    }
  };

  // ---- match history ----
  var HKEY = 'bgp_history', MAX_HISTORY = 500;
  var history = (function () { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch (e) { return []; } })();
  function saveHistory() {
    try {
      localStorage.setItem(HKEY, JSON.stringify(history));
      if (typeof window !== 'undefined' && window.BGSync) window.BGSync.notify(HKEY);
    } catch (e) { /* storage unavailable */ }
  }
  function reloadHistory() {
    try {
      var h = JSON.parse(localStorage.getItem(HKEY));
      history = Array.isArray(h) ? h : [];
    } catch (e) { history = []; }
    return history;
  }
  function byId(id) { for (var i = 0; i < history.length; i++) if (history[i].id === id) return history[i]; return null; }
  function withHL() { return history.filter(function (r) { return r.hl && !r.hl.gone; }); }
  function usage() { var b = 0, n = 0; withHL().forEach(function (r) { b += r.hl.bytes; n++; }); return { bytes: b, count: n }; }
  function dropHL(rec) {
    if (!rec) return Promise.resolve();
    var jobs = [];
    if (rec.hl && !rec.hl.gone) { rec.hl.gone = true; jobs.push(store.del(rec.id)); }
    if (rec.full && !rec.full.gone) { rec.full.gone = true; jobs.push(store.del('full_' + rec.id)); }
    if (jobs.length) saveHistory();
    return Promise.all(jobs);
  }
  // (v4.5) favourite matches (rec.fav) never leave the history when it is full; the highlight of a favourite can be
  // pinned (rec.hl.pin): kept whatever the choice of how many to keep, and never dropped to make room on the device.
  // loose(): the kept highlights that the choice applies to (not pinned), newest first
  function loose() { return withHL().filter(function (r) { return !r.hl.pin; }); }
  // the history is full: the oldest matches that are not favourites go (and their highlights with them)
  function trim() {
    for (var i = history.length - 1; i >= 0 && history.length > MAX_HISTORY; i--) {
      if (history[i].fav) continue;
      var r = history.splice(i, 1)[0];
      if (r.hl && !r.hl.gone) store.del(r.id);
      if (r.full && !r.full.gone) store.del('full_' + r.id);
    }
  }
  // keep the newest `keep` highlights (keep = Infinity: all, 0: none) - pinned ones aside
  function enforce(keep) {
    var list = loose(), jobs = [];
    for (var i = keep; i < list.length; i++) jobs.push(dropHL(list[i]));
    return Promise.all(jobs);
  }
  // store a match's highlight (packed: bytes); the device is full: room is made by dropping the oldest highlights that
  // are not pinned, then it is tried again
  function putHL(rec, bytes, n, pin) {
    var attempt = function (left) {
      return store.put(rec.id, bytes).then(function () {
        // (a pin put on while this was being stored stays)
        rec.hl = { bytes: bytes.length, clips: n }; if (pin || rec.pinWanted) rec.hl.pin = true;
        delete rec.pinWanted; saveHistory();
      }, function (e) {
        var list = loose().filter(function (r) { return r !== rec; });
        if (!left || !list.length) throw e;
        return dropHL(list[list.length - 1]).then(function () { return attempt(left - 1); });
      });
    };
    return attempt(20);
  }
  // store a finished match; `hl` = { match, clips } or null; `full` = full match recording or null; policy = { mode: 'all'|'last'|'none', keep }
  function addMatch(rec, hl, policy, full) {
    history.unshift(rec);
    trim();
    saveHistory();
    if (policy.mode === 'none') return Promise.resolve(rec);
    var pHL = (!hl || !hl.clips.length || (rec.hl && !rec.hl.gone))
      ? Promise.resolve()
      : pack(hl).then(function (bytes) { return putHL(rec, bytes, hl.clips.length, false); }).catch(function () {});
    var pFull = (!full || !full.rounds || !full.rounds.length)
      ? Promise.resolve()
      : packFull(full).then(function (bytes) {
          var tryPut = function (left) {
            return store.put('full_' + rec.id, bytes).then(function () {
              rec.full = { bytes: bytes.length, rounds: full.rounds.length, evs: (full.events || []).length };
              saveHistory();
            }, function (e) {
              var old = history.filter(function (r) { return r !== rec && r.full && !r.full.gone && !(r.hl && r.hl.pin); });
              if (!left || !old.length) throw e;
              var victim = old[old.length - 1];
              victim.full.gone = true; saveHistory();
              return store.del('full_' + victim.id).then(function () { return tryPut(left - 1); });
            });
          };
          return tryPut(10);
        }).catch(function () {});
    return Promise.all([pHL, pFull]).then(function () {
      return enforce(policy.mode === 'last' ? policy.keep : Infinity);
    }).then(function () { return rec; }, function () { return rec; });
  }
  // a favourite or not (off: its highlight, if pinned, goes back to following the choice)
  function setFav(rec, on) {
    if (on) rec.fav = true; else { delete rec.fav; delete rec.pinWanted; if (rec.hl) delete rec.hl.pin; }
    saveHistory();
  }
  // keep a favourite's highlight for good: the one already kept is pinned, or (hl: the highlight still in memory, at the
  // end of the match) it is stored now. Resolves when done; fails when it can't be stored
  function keepHL(rec, hl) {
    if (rec.hl && !rec.hl.gone) { rec.hl.pin = true; saveHistory(); return Promise.resolve(); }
    if (!hl || !hl.clips.length) return Promise.reject(new Error('no highlight'));
    rec.pinWanted = true; // (the match's own storing may be under way: it pins it too)
    return pack(hl).then(function (bytes) { return putHL(rec, bytes, hl.clips.length, true); })
      .catch(function (e) { delete rec.pinWanted; throw e; });
  }
  // alsoHistory: the matches go too; keepFav: favourites (and their highlights) stay
  function clearAll(alsoHistory, keepFav) {
    var jobs = [];
    history.forEach(function (r) {
      if (keepFav && r.fav) return;
      if (r.hl && !r.hl.gone) { jobs.push(store.del(r.id)); r.hl.gone = true; }
      if (r.full && !r.full.gone) { jobs.push(store.del('full_' + r.id)); r.full.gone = true; }
    });
    if (alsoHistory) for (var i = history.length - 1; i >= 0; i--) if (!(keepFav && history[i].fav)) history.splice(i, 1);
    saveHistory();
    return Promise.all(jobs);
  }
  function load(id) { return store.get(id).then(unpack); }
  function loadFull(id) { return store.get('full_' + id).then(unpackFull); }

  window.BGHL = {
    FS: FS, STEP: STEP, RATE: RATE, encode: encode, encodeOne: encodeOne, frameAt: frameAt, pack: pack, unpack: unpack,
    packFull: packFull, unpackFull: unpackFull,
    history: function () { return history; }, byId: byId, usage: usage, addMatch: addMatch, load: load, loadFull: loadFull,
    dropHL: dropHL, enforce: enforce, clearAll: clearAll, withHL: withHL, loose: loose, setFav: setFav, keepHL: keepHL,
    favs: function () { return history.filter(function (r) { return r.fav; }); }, save: saveHistory, reload: reloadHistory, isApp: !!native, toB64: toB64,
    _store: store
  };
})();
