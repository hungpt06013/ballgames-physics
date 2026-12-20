/* Ballgames Physics – progression data: player profiles, coins & shop, stats. */
(function () {
  'use strict';
  function load(k, d) { try { var v = localStorage.getItem('bgp_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) {
    try {
      if (v === undefined) localStorage.removeItem('bgp_' + k);
      else localStorage.setItem('bgp_' + k, JSON.stringify(v));
      if (typeof window !== 'undefined' && window.BGSync) window.BGSync.notifyShort(k);
    } catch (e) { /* storage unavailable */ }
  }

  // shirt colours a player (or the bot) can pick: 16, no two alike - every pair at least 26 apart in CIEDE2000
  // (about 20 is already 'clearly different'); the first 10 keep their places (saved profiles keep their colour), red
  // and blue are the classic sides. In a match nobody wears the same colour as anyone else (game.js: personColors).
  var COLORS = [
    { main: '#ef5b5b', dark: '#c63e44', name: 'Đỏ' }, { main: '#f29a3f', dark: '#c87923', name: 'Cam' },
    { main: '#3fb4ea', dark: '#2387bd', name: 'Xanh dương' }, { main: '#6ade5f', dark: '#4ab843', name: 'Xanh lá' },
    { main: '#8b70f4', dark: '#6651c9', name: 'Tím' }, { main: '#ffa9e7', dark: '#d688c1', name: 'Hồng' },
    { main: '#fee526', dark: '#d6c100', name: 'Vàng' }, { main: '#009f8b', dark: '#007c6a', name: 'Ngọc' },
    { main: '#2b2b2b', dark: '#3c3c3c', name: 'Đen' }, { main: '#ffffff', dark: '#dadada', name: 'Trắng' },
    { main: '#3222a1', dark: '#4c35b7', name: 'Xanh đậm' }, { main: '#8a5123', dark: '#653408', name: 'Nâu' },
    { main: '#910042', dark: '#690026', name: 'Đỏ đô' }, { main: '#8d8a15', dark: '#6a6900', name: 'Xanh rêu' },
    { main: '#8a888c', dark: '#69676b', name: 'Xám' }, { main: '#13631f', dark: '#004303', name: 'Xanh lá đậm' }
  ];

  var SHOP = {
    hat: [
      { id: 'none', name: 'Không đội', price: 0, icon: '🚫' },
      { id: 'cap', name: 'Mũ lưỡi trai', price: 50, icon: '🧢' },
      { id: 'party', name: 'Mũ tiệc', price: 80, icon: '🥳' },
      { id: 'headphones', name: 'Tai nghe', price: 100, icon: '🎧' },
      { id: 'chef', name: 'Mũ đầu bếp', price: 120, icon: '🧑‍🍳' },
      { id: 'cowboy', name: 'Mũ cao bồi', price: 150, icon: '🤠' },
      { id: 'santa', name: 'Mũ Noel', price: 150, icon: '🎅' },
      { id: 'viking', name: 'Mũ Viking', price: 200, icon: '🪓' },
      { id: 'halo', name: 'Vòng thiên thần', price: 250, icon: '😇' },
      { id: 'crown', name: 'Vương miện', price: 300, icon: '👑' },
      { id: 'beanie', name: 'Mũ len', price: 60, icon: '🧶' },
      { id: 'helmet', name: 'Mũ bảo hiểm', price: 90, icon: '⛑️' },
      { id: 'bunny', name: 'Tai thỏ', price: 110, icon: '🐰' },
      { id: 'wizard', name: 'Mũ phù thủy', price: 160, icon: '🧙' },
      { id: 'pirate', name: 'Mũ hải tặc', price: 180, icon: '🏴‍☠️' },
      { id: 'grad', name: 'Mũ tốt nghiệp', price: 200, icon: '🎓' },
      { id: 'horns', name: 'Sừng quỷ', price: 220, icon: '😈' },
      { id: 'tophat', name: 'Mũ ảo thuật', price: 260, icon: '🎩' }
    ],
    hair: [
      { id: 'default', name: 'Tóc ngắn', price: 0, icon: '💇' },
      { id: 'bald', name: 'Đầu trọc', price: 40, icon: '🥚' },
      { id: 'long', name: 'Tóc dài', price: 60, icon: '👱' },
      { id: 'afro', name: 'Tóc xù', price: 60, icon: '🦁' },
      { id: 'spiky', name: 'Tóc dựng', price: 70, icon: '⚡' },
      { id: 'pony', name: 'Tóc buộc', price: 70, icon: '🎀' },
      { id: 'mohawk', name: 'Tóc mào gà', price: 80, icon: '🐓' },
      { id: 'curly', name: 'Tóc xoăn', price: 70, icon: '🌀' },
      { id: 'pigtails', name: 'Tóc hai bím', price: 80, icon: '👧' },
      { id: 'bangs', name: 'Tóc mái dài', price: 80, icon: '💁' },
      { id: 'bun', name: 'Tóc búi', price: 90, icon: '🍡' },
      { id: 'rainbow', name: 'Tóc 7 màu', price: 150, icon: '🌈' }
    ],
    shirt: [
      { id: 'plain', name: 'Áo trơn', price: 0, icon: '👕' },
      { id: 'number', name: 'Áo có số', price: 40, icon: '🔢' },
      { id: 'stripes', name: 'Sọc dọc', price: 60, icon: '🦓' },
      { id: 'hoops', name: 'Sọc ngang', price: 60, icon: '🐝' },
      { id: 'stars', name: 'Áo ngôi sao', price: 120, icon: '⭐' },
      { id: 'flame', name: 'Áo lửa', price: 150, icon: '🔥' },
      { id: 'checker', name: 'Áo caro', price: 80, icon: '🏁' },
      { id: 'cow', name: 'Áo bò sữa', price: 90, icon: '🐄' },
      { id: 'heart', name: 'Áo trái tim', price: 100, icon: '❤️' },
      { id: 'bolt', name: 'Áo sấm sét', price: 130, icon: '🌩️' },
      { id: 'galaxy', name: 'Áo thiên hà', price: 180, icon: '🌌' },
      { id: 'diamond', name: 'Áo kim cương', price: 250, icon: '💎' }
    ],
    ball: [
      { id: 'classic', name: 'Bóng cổ điển', price: 0, icon: '⚽' },
      { id: 'smiley', name: 'Mặt cười', price: 80, icon: '😀' },
      { id: 'watermelon', name: 'Dưa hấu', price: 100, icon: '🍉' },
      { id: 'rainbow', name: 'Cầu vồng', price: 120, icon: '🌈' },
      { id: 'fire', name: 'Bóng lửa', price: 150, icon: '☄️' },
      { id: 'planet', name: 'Hành tinh', price: 200, icon: '🪐' },
      { id: 'gold', name: 'Bóng vàng', price: 400, icon: '🥇' },
      { id: 'tennis', name: 'Bóng tennis', price: 80, icon: '🎾' },
      { id: 'orange', name: 'Quả cam', price: 100, icon: '🍊' },
      { id: 'eight', name: 'Bi-a số 8', price: 120, icon: '🎱' },
      { id: 'donut', name: 'Bánh donut', price: 130, icon: '🍩' },
      { id: 'snow', name: 'Bóng tuyết', price: 140, icon: '❄️' },
      { id: 'eye', name: 'Con mắt', price: 160, icon: '👁️' },
      { id: 'disco', name: 'Bóng disco', price: 250, icon: '🪩' },
      { id: 'wood', name: 'Bóng gỗ', price: 110, icon: '🪵' },
      { id: 'glass', name: 'Bóng thủy tinh', price: 180, icon: '🔮' }
    ]
  };
  Object.keys(SHOP).forEach(function (k) { var free = SHOP[k][0]; SHOP[k] = [free].concat(SHOP[k].slice(1).sort(function (a, b) { return a.price - b.price; })); });
  var SHOP_TABS = [{ id: 'hat', name: 'Mũ' }, { id: 'hair', name: 'Tóc' }, { id: 'shirt', name: 'Áo' }, { id: 'ball', name: 'Bóng' }];

  // (P1 red and P2 blue, the classic sides; P3 green, P4 orange)
  var DEFAULT_COLOR = [0, 2, 3, 1];
  function defaultProfile(i) { return { name: 'P' + (i + 1), color: DEFAULT_COLOR[i], hat: 'none', hair: 'default', shirt: 'plain' }; }
  // what the bots wear (every bot; a bot whose colour someone else already wears gets another one)
  function defaultBot() { return { color: 2, hat: 'none', hair: 'default', shirt: 'number' }; }
  function defaultStats() {
    return { played: 0, byMode: {}, botWins: { easy: 0, normal: 0, hard: 0 }, botLosses: { easy: 0, normal: 0, hard: 0 }, botDraws: { easy: 0, normal: 0, hard: 0 },
      goals: 0, goalsBySport: {}, fastest: 0, streak: 0, bestStreak: 0, coinsEarned: 0 };
  }

  function normalizeMeta(src) {
    var d = src && typeof src === 'object' ? src : {};
    d.coins = d.coins || 0;
    d.owned = d.owned || {};
    SHOP_TABS.forEach(function (t) { d.owned[t.id] = d.owned[t.id] || {}; d.owned[t.id][SHOP[t.id][0].id] = 1; });
    d.profiles = d.profiles || [];
    // profiles saved before v4.1 that still have the old colours (P1 red, P2 orange, P3 blue, P4 green, never changed)
    // get the new ones, so P2 keeps the blue he always wore with 2 players
    if (!d.colorsV && d.profiles.length === 4 && d.profiles.every(function (p, k) { return p && p.color === k; })) d.profiles.forEach(function (p, k) { p.color = DEFAULT_COLOR[k]; });
    d.colorsV = 2;
    for (var i = 0; i < 4; i++) d.profiles[i] = Object.assign(defaultProfile(i), d.profiles[i] || {});
    d.bot = Object.assign(defaultBot(), d.bot || {});
    if (!(d.bot.color >= 0 && d.bot.color < COLORS.length)) d.bot.color = 2;
    d.profiles.forEach(function (p, k) { if (!(p.color >= 0 && p.color < COLORS.length)) p.color = DEFAULT_COLOR[k]; });
    d.ball = d.ball || 'classic';
    // 2 vs 2 (v4.3): each team's colour - both players of a team in the same shirt and shorts, the two teams apart
    // (left team red, right team blue unless changed)
    if (!Array.isArray(d.teamCols)) d.teamCols = [0, 2];
    d.teamCols = [0, 1].map(function (t) { var c = Math.floor(+d.teamCols[t]); return c >= 0 && c < COLORS.length ? c : [0, 2][t]; });
    d.stats = Object.assign(defaultStats(), d.stats || {});
    // data of removed features (challenges, tournament) from older versions
    delete d.stars; delete d.best; delete d.tourney; delete d.stats.cups;
    return d;
  }

  var D = normalizeMeta(load('meta', null) || {});
  function reload() {
    var fresh = normalizeMeta(load('meta', null) || {});
    Object.keys(D).forEach(function (k) { delete D[k]; });
    Object.keys(fresh).forEach(function (k) { D[k] = fresh[k]; });
    return D;
  }

  function persist() { save('meta', D); }

  function find(cat, id) {
    var list = SHOP[cat] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // ---------- device save code (v4.7.8+): compact export & import of all bgp_* localStorage data ----------
  var SAVE_TAG = 'BGPS1', COMPACT_TAG = 'B1';
  var KEY_SHORT = {
    bgp_meta: 'M', bgp_prefs: 'P', bgp_history: 'H', bgp_customs: 'C',
    bgp_customMeta: 'm', bgp_customView: 'V', bgp_derbies: 'D',
    bgp_trainingBest: 'T', bgp_trainingCfg: 't'
  };
  var SHORT_KEY = {};
  Object.keys(KEY_SHORT).forEach(function (k) { SHORT_KEY[KEY_SHORT[k]] = k; });
  var FIELD_DICT = [
    'id', 'name', 'mode', 'sport', 'scores', 'players', 'stats', 'goals', 'saves', 'blocks',
    'shots', 'touches', 'ownGoals', 'rating', 'time', 'color', 'hat', 'hair', 'shirt', 'ball',
    'bot', 'team', 'look', 'side', 'cols', 'dur', 'plays', 'made', 'edited', 'objs',
    'type', 'icon', 'save', 'streak', 'coins', 'owned', 'profiles', 'teamCols', 'colorsV',
    'played', 'byMode', 'botWins', 'botLosses', 'botDraws', 'goalsBySport', 'fastest',
    'bestStreak', 'coinsEarned', 'tutorialDone', 'tutorialSkipped', 'trTour', 'edTour',
    'music', 'sfx', 'dark', 'replay', 'delay', 'size', 'skinFx', 'askDress'
  ];
  var FIELD_TO_T = {}, T_TO_FIELD = {};
  FIELD_DICT.forEach(function (f, i) {
    var tok = '~' + String.fromCharCode(i < 26 ? 65 + i : (i < 52 ? 97 + i - 26 : 48 + i - 52));
    FIELD_TO_T[f] = tok; T_TO_FIELD[tok] = f;
  });
  function mapKeysDeep(val, dict) {
    if (Array.isArray(val)) return val.map(function (x) { return mapKeysDeep(x, dict); });
    if (val && typeof val === 'object') {
      var out = {};
      Object.keys(val).forEach(function (k) { out[dict[k] || k] = mapKeysDeep(val[k], dict); });
      return out;
    }
    return val;
  }
  function packMeta(m) {
    if (!m || typeof m !== 'object') return m;
    var o = JSON.parse(JSON.stringify(m));
    if (o.colorsV === 2) delete o.colorsV;
    if (!o.coins) delete o.coins;
    if (o.ball === 'classic') delete o.ball;
    if (Array.isArray(o.teamCols) && o.teamCols[0] === 0 && o.teamCols[1] === 2) delete o.teamCols;
    if (o.owned && typeof o.owned === 'object') {
      var packedOwned = {};
      SHOP_TABS.forEach(function (t) {
        var cat = o.owned[t.id];
        if (!cat) return;
        var mask = 0, extra = [];
        SHOP[t.id].forEach(function (it, idx) { if (cat[it.id] && idx < 30) mask |= (1 << idx); });
        Object.keys(cat).forEach(function (id) { if (cat[id] && !find(t.id, id)) extra.push(id); });
        if (mask !== 1 || extra.length) packedOwned[t.id] = extra.length ? [mask, extra] : mask;
      });
      if (Object.keys(packedOwned).length) o.owned = packedOwned; else delete o.owned;
    }
    if (Array.isArray(o.profiles)) {
      o.profiles = o.profiles.map(function (p, i) {
        var def = defaultProfile(i), r = {};
        Object.keys(p || {}).forEach(function (k) { if (p[k] !== def[k]) r[k] = p[k]; });
        return r;
      });
      if (o.profiles.every(function (r) { return !Object.keys(r).length; })) delete o.profiles;
    }
    if (o.bot && typeof o.bot === 'object') {
      var defB = defaultBot(), rb = {};
      Object.keys(o.bot).forEach(function (k) { if (o.bot[k] !== defB[k]) rb[k] = o.bot[k]; });
      if (Object.keys(rb).length) o.bot = rb; else delete o.bot;
    }
    if (o.stats && typeof o.stats === 'object') {
      var rs = {};
      Object.keys(o.stats).forEach(function (k) {
        var v = o.stats[k];
        if (typeof v === 'number' && v === 0) return;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          var sub = {};
          Object.keys(v).forEach(function (sk) { if (v[sk]) sub[sk] = v[sk]; });
          if (!Object.keys(sub).length) return;
          v = sub;
        }
        rs[k] = v;
      });
      if (Object.keys(rs).length) o.stats = rs; else delete o.stats;
    }
    return o;
  }
  function unpackMeta(m) {
    if (!m || typeof m !== 'object') return m;
    var o = JSON.parse(JSON.stringify(m));
    o.coins = o.coins || 0;
    o.ball = o.ball || 'classic';
    o.colorsV = o.colorsV || 2;
    o.teamCols = Array.isArray(o.teamCols) ? o.teamCols : [0, 2];
    var owned = {};
    SHOP_TABS.forEach(function (t) {
      owned[t.id] = {};
      owned[t.id][SHOP[t.id][0].id] = 1;
      var src = o.owned && o.owned[t.id];
      if (typeof src === 'number' || Array.isArray(src)) {
        var mask = Array.isArray(src) ? src[0] : src;
        SHOP[t.id].forEach(function (it, idx) { if (idx < 30 && (mask & (1 << idx))) owned[t.id][it.id] = 1; });
        if (Array.isArray(src) && Array.isArray(src[1])) src[1].forEach(function (id) { owned[t.id][id] = 1; });
      } else if (src && typeof src === 'object') {
        Object.keys(src).forEach(function (id) { if (src[id]) owned[t.id][id] = 1; });
      }
    });
    o.owned = owned;
    var profs = [];
    for (var i = 0; i < 4; i++) profs[i] = Object.assign(defaultProfile(i), (o.profiles && o.profiles[i]) || {});
    o.profiles = profs;
    o.bot = Object.assign(defaultBot(), o.bot || {});
    var st = defaultStats();
    if (o.stats && typeof o.stats === 'object') {
      Object.keys(o.stats).forEach(function (k) {
        if (st[k] && typeof st[k] === 'object' && o.stats[k] && typeof o.stats[k] === 'object') {
          st[k] = Object.assign(st[k], o.stats[k]);
        } else {
          st[k] = o.stats[k];
        }
      });
    }
    o.stats = st;
    return o;
  }
  function toUtf8(str) {
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(str);
    var bin = unescape(encodeURIComponent(str)), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function fromUtf8(bytes) {
    if (typeof TextDecoder === 'function') return new TextDecoder().decode(bytes);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }
  function toB64Url(bytes) {
    var bin = '', i;
    for (i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64Url(str) {
    var b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function fnv1a(s, len) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    var r = h.toString(36);
    while (r.length < len) r = '0' + r;
    return r.slice(-len);
  }
  function pipeStream(bytes, stream) {
    var w = stream.writable.getWriter();
    w.write(bytes); w.close();
    return new Response(stream.readable).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }
  function isSyncInternal(k) { return k === 'bgp_syncCode' || k === 'bgp_syncMeta'; }
  function exportStorage(store, opts) {
    var st = store || (typeof localStorage !== 'undefined' ? localStorage : null);
    var skipHist = !!(opts && opts.skipHistory);
    var d = {};
    if (st) {
      for (var i = 0; i < st.length; i++) {
        var k = st.key(i);
        if (!k || k.indexOf('bgp_') !== 0 || isSyncInternal(k)) continue;
        if (skipHist && k === 'bgp_history') continue;
        var raw = st.getItem(k);
        if (raw === null) continue;
        try { d[k] = JSON.parse(raw); } catch (e) { d[k] = { __raw: raw }; }
      }
    }
    return { v: 1, d: d };
  }
  function compactPayload(d) {
    var out = {};
    Object.keys(d).forEach(function (k) {
      var val = k === 'bgp_meta' ? packMeta(d[k]) : d[k];
      out[KEY_SHORT[k] || k] = mapKeysDeep(val, FIELD_TO_T);
    });
    return out;
  }
  function expandPayload(obj) {
    var out = {};
    Object.keys(obj).forEach(function (k) {
      var fullKey = SHORT_KEY[k] || k;
      var val = mapKeysDeep(obj[k], T_TO_FIELD);
      out[fullKey] = fullKey === 'bgp_meta' ? unpackMeta(val) : val;
    });
    return out;
  }
  function encodeSave(store, opts) {
    var raw = exportStorage(store, opts).d;
    var bytes = toUtf8(JSON.stringify(compactPayload(raw)));
    var canZip = typeof CompressionStream === 'function' && typeof Response === 'function';
    var p = canZip
      ? pipeStream(bytes, new CompressionStream('deflate-raw')).then(function (z) { return { m: 'z', b: z }; }, function () { return { m: 'j', b: bytes }; })
      : Promise.resolve({ m: 'j', b: bytes });
    return p.then(function (res) {
      var body = COMPACT_TAG + res.m + toB64Url(res.b);
      return body + '.' + fnv1a(body, 4);
    });
  }
  function decodeSave(code) {
    var clean = String(code || '').replace(/\s+/g, '');
    var m1 = /^B1([zj])([A-Za-z0-9_+/-]+=*)\.([0-9a-z]{4})$/i.exec(clean);
    var m0 = !m1 && /^BGPS1\.([zj])\.([A-Za-z0-9_+/-]+=*)\.([0-9a-z]{6})$/i.exec(clean);
    if (!m1 && !m0) return Promise.resolve(null);
    var isNew = !!m1, mode = (m1 ? m1[1] : m0[1]).toLowerCase(), b64 = m1 ? m1[2] : m0[2], sum = (m1 ? m1[3] : m0[3]).toLowerCase();
    var body = isNew ? (COMPACT_TAG + mode + b64) : (SAVE_TAG + '.' + mode + '.' + b64);
    if (fnv1a(body, isNew ? 4 : 6) !== sum) return Promise.resolve(null);
    var rawBytes;
    try { rawBytes = fromB64Url(b64); } catch (e) { return Promise.resolve(null); }
    var p = mode === 'z'
      ? (typeof DecompressionStream === 'function' && typeof Response === 'function'
          ? pipeStream(rawBytes, new DecompressionStream('deflate-raw'))
          : Promise.reject(new Error('unsupported')))
      : Promise.resolve(rawBytes);
    return p.then(function (bytes) {
      var obj = JSON.parse(fromUtf8(bytes));
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
      if (isNew) return expandPayload(obj);
      if (obj.v !== 1 || !obj.d || typeof obj.d !== 'object' || Array.isArray(obj.d)) return null;
      return obj.d;
    }).catch(function () { return null; });
  }
  function summarizeSave(d) {
    var meta = d && d.bgp_meta ? d.bgp_meta : {};
    var hist = d && Array.isArray(d.bgp_history) ? d.bgp_history : [];
    var cust = d && Array.isArray(d.bgp_customs) ? d.bgp_customs : [];
    var derb = d && Array.isArray(d.bgp_derbies) ? d.bgp_derbies : [];
    var tr = d && d.bgp_trainingBest ? d.bgp_trainingBest : {};
    return {
      coins: meta.coins || 0,
      matches: hist.length,
      customs: cust.length,
      derbies: derb.length,
      trainBest: tr.save || 0
    };
  }
  function applySave(d, store) {
    var st = store || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st || !d || typeof d !== 'object') return false;
    var oldKeys = [], i, touched = [];
    for (i = 0; i < st.length; i++) {
      var k = st.key(i);
      if (k && k.indexOf('bgp_') === 0 && !isSyncInternal(k)) oldKeys.push(k);
    }
    for (i = 0; i < oldKeys.length; i++) { st.removeItem(oldKeys[i]); touched.push(oldKeys[i]); }
    Object.keys(d).forEach(function (key) {
      if (key.indexOf('bgp_') !== 0 || isSyncInternal(key)) return;
      var val = d[key];
      st.setItem(key, val && typeof val === 'object' && typeof val.__raw === 'string' && Object.keys(val).length === 1 ? val.__raw : JSON.stringify(val));
      if (touched.indexOf(key) < 0) touched.push(key);
    });
    if (!store && typeof window !== 'undefined' && window.BGSync && typeof window.BGSync.onLocalReplace === 'function') {
      window.BGSync.onLocalReplace(touched);
    }
    return true;
  }

  var api = {
    D: D, COLORS: COLORS, SHOP: SHOP, SHOP_TABS: SHOP_TABS,
    save: persist, load: load, store: save, find: find, reload: reload,
    coins: function () { return D.coins; },
    addCoins: function (n) { if (n > 0) { D.coins += n; D.stats.coinsEarned += n; persist(); } return D.coins; },
    owns: function (cat, id) { return !!(D.owned[cat] && D.owned[cat][id]); },
    buy: function (cat, id) {
      var it = find(cat, id);
      if (!it || this.owns(cat, id) || D.coins < it.price) return false;
      D.coins -= it.price; D.owned[cat][id] = 1; persist(); return true;
    },
    // slot: 0-3 (a player) or 'bot'
    equip: function (cat, id, slot) {
      if (!this.owns(cat, id)) return false;
      if (cat === 'ball') D.ball = id; else this.profile(slot)[cat] = id;
      persist(); return true;
    },
    profile: function (i) { return i === 'bot' ? D.bot : D.profiles[i]; },
    color: function (i) { return COLORS[this.profile(i).color] || COLORS[0]; },
    stats: function () { return D.stats; },
    resetStats: function () { D.stats = defaultStats(); persist(); },
    exportStorage: exportStorage, encodeSave: encodeSave, decodeSave: decodeSave,
    summarizeSave: summarizeSave, applySave: applySave
  };
  if (typeof window !== 'undefined') window.BGMeta = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
