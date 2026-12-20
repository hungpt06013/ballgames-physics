/* Ballgames Physics – custom sports (v4.3): kept on the device, and their screens - the list of one's own sports and the
 * editor (a live picture of the sport, its sections, a line under every setting saying what it does, and a guided
 * tour the first time). The sports themselves are made by the engine from their definitions (engine.js: normMap). */
(function () {
  'use strict';
  var E = window.BGP, D = window.BGDraw, Meta = window.BGMeta, Snd = window.BGAudio;
  var W = E.W, H = E.H, GROUND = E.GROUND, INK = D.INK;

  // ---------- kept on the device ----------
  var KEY = 'customs', list = [];
  (function load() {
    var raw = Meta.load(KEY, []), seen = {};
    list = (Array.isArray(raw) ? raw : []).map(function (d) { return E.normMap(d).def; })
      .filter(function (d) { if (seen[d.id]) return false; seen[d.id] = 1; return true; });
    list.forEach(function (d) { E.registerMap(d); });
  })();
  function saveAll() { Meta.store(KEY, list); }
  // (v4.6.1) about each sport, kept apart from its definition (a share code is the sport alone): when it was made, when
  // last saved, how many matches it was played in. Sports from before: made - the time in their id; plays - counted
  // once from the match history
  var MKEY = 'customMeta', meta = Meta.load(MKEY, {});
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) meta = {};
  function saveMeta() { Meta.store(MKEY, meta); }
  function idTime(id) { var t = parseInt(String(id).slice(1, 9), 36); return t > 1.4e12 && t < 4.2e12 ? t : 0; }
  function info(d) {
    var x = meta[d.id];
    if (!x || typeof x !== 'object') x = meta[d.id] = { made: idTime(d.id), edited: 0, plays: null };
    if (typeof x.plays !== 'number') { x.plays = HK && HK.playsOf ? HK.playsOf(d.id) : 0; saveMeta(); }
    return x;
  }
  function stamp(id, made) {
    var now = Date.now(), x = meta[id] && typeof meta[id] === 'object' ? meta[id] : (meta[id] = { made: idTime(id), edited: 0, plays: 0 });
    if (made) { x.made = now; x.plays = 0; }
    x.edited = now; saveMeta();
  }
  function find(id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return i; return -1; }
  function newId() { return 'c' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  var HK = null; // what the game gives (game.js): show, dialog, toast, startTest, removed, added…
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
  function click() { try { Snd.click(); } catch (e) { /* no sound yet */ } }

  // ---------- drawing a sport (the editor's picture, the cards of the list) ----------
  var TEAM = [{ main: '#ef5b5b', dark: '#c63e44' }, { main: '#3fb4ea', dark: '#2387bd' }];
  function look(i, p, map, w) {
    var frozen = w.fx.freeze[p.team] > 0; // (❄️ frozen: in ice, cold face - as in a match)
    return { col: TEAM[p.team], hat: 'none', hair: 'default', shirt: 'plain', num: p.role + 1, face: frozen ? 'cold' : (p.press ? 'effort' : 'normal'), frozen: frozen,
      armT: p.press ? 1 : 0, hairCol: i % 2 ? '#5b3a1f' : INK, mapId: map.id, gear: map.gear };
  }
  // the whole pitch fitted into a canvas of cw x ch pixels; returns the fit (to turn a touch into a place on the pitch).
  // live (the bots playing it): { trails, note, noteT } - the power-ups show as in a match (v4.3.1): 🛡️ the shield over
  // the goal, ❄️ the frozen side in ice, 🔥 the ball's fire trail, 🧲 the magnet's pull, 🍄 over a big player, each
  // side's power-ups in its top corner and who picked up what
  function drawScene(c, cw, ch, w, t, sel, live) {
    var A = w.arena, m = A.map, s = Math.min(cw / W, ch / H), ox = (cw - W * s) / 2, oy = (ch - H * s) / 2, i;
    c.setTransform(1, 0, 0, 1, 0, 0);
    var g = c.createLinearGradient(0, 0, 0, oy + GROUND * s);
    g.addColorStop(0, m.sky[0]); g.addColorStop(1, m.sky[1]);
    c.fillStyle = g; c.fillRect(0, 0, cw, ch);
    c.setTransform(s, 0, 0, s, ox, oy);
    D.background(c, m, -ox / s, (cw - ox) / s, (ch - oy) / s, t, 0);
    D.structures(c, A, 'back', function (side) { return TEAM[1 - side]; });
    E.placeObjs(A, w.time);
    D.objects(c, A, t, sel);
    D.shields(c, w, t);
    c.fillStyle = 'rgba(0,0,0,0.16)';
    for (i = 0; i < 4; i++) { var p = w.players[i]; if (p.active) { c.beginPath(); c.ellipse(p.x, GROUND + 3, 32 * p.sc, 7 * p.sc, 0, 0, D.TAU); c.fill(); } }
    D.item(c, w.item, t);
    D.magnet(c, w);
    for (i = 0; i < 4; i++) if (w.players[i].active) D.player(c, w.players[i], look(i, w.players[i], m, w));
    for (i = 0; i < w.balls.length; i++) {
      var b = w.balls[i];
      if (live) D.trail(c, live.trails[i] || [], A.P.ballR, w.fx.kick[b.lastTeam] > 0);
      D.ball(c, b, m.ball, A.P.ballR, { skin: D.skinnable(m.ball) ? Meta.D.ball : 'classic', col: m.ballCol, fuse: A.type === 'bomb' ? w.bombT : -1, t: t, shape: A.P.shape, rc: A.P.shapeRc });
    }
    D.structures(c, A, 'front', function (side) { return TEAM[1 - side]; });
    D.bigMarks(c, w);
    if (live) {
      for (i = 0; i < 2; i++) { var ic = D.powerIcons(w, i); if (ic) { c.fillStyle = INK; D.emoji(c, ic, i ? W - 130 : 130, 70, 52); } }
      if (live.noteT > 0 && live.note) D.textOutlined(c, live.note, W / 2, 150, 62, '#ffd23f', INK);
    }
    return { s: s, ox: ox, oy: oy };
  }
  function previewWorld(def) {
    var w = E.createWorld(E.normMap(def), Object.assign({}, E.DEFAULT_SETTINGS, { allowSolo: true }), 7, {});
    w.events = null;
    return w;
  }
  function canvasFor(cv) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), cw = Math.max(1, Math.round(cv.clientWidth * dpr)), ch = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    return { c: cv.getContext('2d'), cw: cw, ch: ch, dpr: dpr };
  }

  // ---------- the list of one's own sports ----------
  function openList() {
    if (cur) dropWorking();
    buildList();
    HK.show('customs');
  }
  // (v4.6.1) the list: searched by name, only those made from one sport / scoring one way, sorted
  var view = Meta.load('customView', {}), find_ = '';
  if (!view || typeof view !== 'object') view = {};
  // (the order they were made in by default, as the list always was)
  var SORTS = [['old', '🕰️ Cũ nhất trước'], ['new', '🕒 Mới làm nhất'], ['edit', '✏️ Mới sửa nhất'], ['plays', '🔥 Chơi nhiều nhất'], ['name', '🔤 Tên A → Z'], ['objs', '🧱 Nhiều đồ vật nhất']];
  function plain(t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); }
  function dmy(t) { var d = new Date(t); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }
  function buildBar() {
    var bar = $('cuBar');
    if (!bar) return;
    bar.classList.toggle('hidden', list.length < 2);
    var from = $('cuFrom'), sort = $('cuSort'), q = $('cuFind');
    from.innerHTML = ''; sort.innerHTML = '';
    var opt = function (sel, v, txt, parent) { var o = el('option', '', txt); o.value = v; (parent || sel).appendChild(o); };
    opt(from, '', 'Mọi môn (' + list.length + ')');
    var gb = el('optgroup'), gt = el('optgroup'), bases = {}, types = {};
    gb.label = 'Làm từ môn'; gt.label = 'Cách ghi điểm';
    list.forEach(function (d) { bases[d.base] = (bases[d.base] || 0) + 1; types[d.type] = (types[d.type] || 0) + 1; });
    E.MAPS.forEach(function (m) { if (bases[m.id]) opt(from, 'b:' + m.id, 'Từ ' + m.icon + ' ' + m.name + ' (' + bases[m.id] + ')', gb); });
    Object.keys(TYPE_TXT).forEach(function (t) { if (types[t]) opt(from, 't:' + t, TYPE_TXT[t] + ' (' + types[t] + ')', gt); });
    from.appendChild(gb); from.appendChild(gt);
    SORTS.forEach(function (x) { opt(sort, x[0], x[1]); });
    if (!from.querySelector('option[value="' + (view.from || '') + '"]')) view.from = '';
    from.value = view.from || '';
    sort.value = view.sort || 'old';
    if (q.value !== find_) q.value = find_;
  }
  function shown() {
    var q = plain(find_.trim()), f = view.from || '', k = view.sort || 'old';
    var out = list.filter(function (d) {
      if (q && plain(d.name).indexOf(q) < 0) return false;
      if (/^b:/.test(f) && d.base !== f.slice(2)) return false;
      if (/^t:/.test(f) && d.type !== f.slice(2)) return false;
      return true;
    }).map(function (d, i) { return { d: d, i: i, x: info(d) }; });
    var by = {
      new: function (a, b) { return b.i - a.i; },
      old: function (a, b) { return a.i - b.i; },
      edit: function (a, b) { return (b.x.edited || b.x.made || 0) - (a.x.edited || a.x.made || 0) || b.i - a.i; },
      plays: function (a, b) { return b.x.plays - a.x.plays || (b.x.made || 0) - (a.x.made || 0); },
      name: function (a, b) { return plain(a.d.name).localeCompare(plain(b.d.name), 'vi') || a.i - b.i; },
      objs: function (a, b) { return b.d.objs.length - a.d.objs.length || (b.x.made || 0) - (a.x.made || 0); }
    }[k] || function () { return 0; };
    return out.sort(by);
  }
  function buildList() {
    var box = $('cuList'); box.innerHTML = '';
    buildBar();
    if (!list.length) box.appendChild(el('div', 'empty', 'Chưa có môn nào. Bấm ➕ Tạo môn mới để bắt đầu!'));
    var items = shown();
    if ($('cuCount')) $('cuCount').textContent = items.length === list.length ? '' : items.length + ' / ' + list.length + ' môn';
    if (list.length && !items.length) {
      var none = el('div', 'empty', 'Không có môn nào khớp. '), clr = el('button', 'chip', '✖ Bỏ lọc');
      clr.addEventListener('click', function () { click(); find_ = ''; view.from = ''; Meta.store('customView', view); buildList(); });
      none.appendChild(clr); box.appendChild(none);
    }
    items.forEach(function (it) {
      var d = it.d, x = it.x;
      var card = el('div', 'cuCard'), cv = el('canvas');
      cv.width = 320; cv.height = 180;
      card.appendChild(cv);
      card.appendChild(el('div', 'cuName', d.icon + ' ' + d.name));
      var m = E.MAP_BY_ID[d.id];
      card.appendChild(el('div', 'hint', TYPE_TXT[d.type] + ' · từ ' + E.MAP_BY_ID[d.base].icon + ' ' + E.MAP_BY_ID[d.base].name + (d.objs.length ? ' · ' + d.objs.length + ' đồ vật' : '')));
      card.appendChild(el('div', 'hint cuMeta', '🔥 ' + x.plays + ' trận' + (x.made ? ' · 🕒 ' + dmy(x.made) : '') + (x.edited && (!x.made || x.edited - x.made > 60000) ? ' · ✏️ ' + dmy(x.edited) : '')));
      var acts = el('div', 'cuActs');
      [['✏️ Sửa', function () { openEditor(copy(d), false); }], ['▶ Chơi thử', function () { HK.startTest(d.id); }],
        ['🔗 Mã', function () { showCode(d); }], ['📄 Nhân bản', function () { duplicate(d); }], ['🗑️ Xoá', function () { remove(d); }]].forEach(function (x) {
        var b = el('button', 'chip', x[0]); b.addEventListener('click', function (e) { e.stopPropagation(); click(); x[1](); }); acts.appendChild(b);
      });
      card.appendChild(acts);
      card.addEventListener('click', function () { click(); openEditor(copy(d), false); });
      box.appendChild(card);
      var w = previewWorld(m.def), cc = cv.getContext('2d');
      drawScene(cc, cv.width, cv.height, w, 0, null);
    });
  }
  function duplicate(d) {
    var n = copy(d); n.id = newId(); n.name = (d.name + ' (2)').slice(0, 24);
    n = E.normMap(n).def; list.push(n); saveAll(); stamp(n.id, true); E.registerMap(n); if (HK.added) HK.added(n.id);
    buildList(); HK.toast('📄 Đã nhân bản: ' + n.name);
  }
  function remove(d) {
    HK.dialog('🗑️ Xoá môn?', 'Xoá "' + d.icon + ' ' + d.name + '"? Lịch sử và highlight các trận đã đá vẫn còn.', [['Huỷ', false], ['🗑️ Xoá', true, 'red']], false).then(function (ok) {
      if (!ok) return;
      var i = find(d.id); if (i >= 0) list.splice(i, 1);
      delete meta[d.id]; saveMeta();
      saveAll(); E.unregisterMap(d.id); if (HK.removed) HK.removed(d.id);
      buildList(); HK.toast('Đã xoá ' + d.name);
    });
  }
  // a new sport: which of the game's sports it starts from
  function chooseBase(title) {
    var body = el('div'), grid = el('div', 'cuBases');
    body.appendChild(el('p', '', 'Chọn môn để bắt đầu – mọi thứ của môn đó được chép sang, rồi bạn sửa tuỳ ý.'));
    body.appendChild(grid);
    return new Promise(function (res) {
      E.MAPS.forEach(function (m) {
        var b = el('button', 'btn', m.icon + ' ' + m.name);
        b.addEventListener('click', function () { click(); res(m.id); var c = document.querySelector('#dlgBtns .btn'); if (c) c.click(); });
        grid.appendChild(b);
      });
      HK.dialog(title, body, [['Huỷ', null]], null).then(function (v) { if (v === null) res(null); });
    });
  }
  function createNew() {
    chooseBase('➕ Môn mới').then(function (base) {
      if (!base) return;
      var bm = E.MAP_BY_ID[base];
      var d = E.normMap({ id: newId(), base: base, name: 'Môn của tôi', icon: bm.icon === '⚽' ? '⭐' : bm.icon }).def;
      openEditor(d, true);
    });
  }

  // ---------- share codes (v4.3.1): a sport of one's own sent to someone as a code ----------
  function copyText(t, box) {
    var ok = function () { HK.toast('📋 Đã chép mã – dán vào tin nhắn để gửi cho bạn bè'); };
    var byHand = function () {
      try { box.focus(); box.select(); box.setSelectionRange(0, t.length); if (document.execCommand('copy')) { ok(); return; } } catch (e) { /* not allowed */ }
      HK.toast('Giữ ngón tay vào ô mã để chép');
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, byHand); else byHand(); } catch (e) { byHand(); }
  }
  // fromHistory: the code of a sport as it was in a match of the history (v4.3.1) - it can be added to one's sports again
  function showCode(d, fromHistory) {
    var code = E.shareCode(d), body = el('div', 'cuCodeBox'), box = el('textarea', 'cuCode'), acts = el('div', 'cuActs');
    body.appendChild(el('p', '', fromHistory ? 'Môn "' + d.icon + ' ' + d.name + '" đúng như lúc đá trận này (kể cả khi môn đã bị sửa hay xoá). Chép mã để gửi cho bạn bè (họ vào 🛠️ TỰ TẠO MÔN → 📥 Nhập mã), hay thêm lại vào môn của bạn.' :
      'Gửi mã này cho bạn bè: họ vào 🛠️ TỰ TẠO MÔN → 📥 Nhập mã rồi dán vào là có môn "' + d.icon + ' ' + d.name + '" giống hệt của bạn.'));
    box.id = 'cuCodeText'; box.readOnly = true; box.value = code; box.rows = 4; box.spellcheck = false;
    box.addEventListener('focus', function () { try { box.select(); } catch (e) { /* old browsers */ } });
    body.appendChild(box);
    var cp = el('button', 'btn green', '📋 Chép mã');
    cp.addEventListener('click', function () { click(); copyText(code, box); });
    acts.appendChild(cp);
    if (fromHistory) {
      var ad = el('button', 'btn blue', '📥 Thêm vào môn của tôi');
      ad.id = 'cuCodeAdd';
      ad.addEventListener('click', function () {
        click();
        var got = addSport(copy(d));
        var c = document.querySelector('#dlgBtns .btn'); if (c) c.click();
        HK.toast(got.added ? '📥 Đã thêm môn "' + got.d.icon + ' ' + got.d.name + '" – có trong 🛠️ TỰ TẠO MÔN và danh sách môn khi tạo trận (dấu ✏️)' : 'Bạn đã có môn này rồi: ' + got.d.icon + ' ' + got.d.name);
      });
      acts.appendChild(ad);
    }
    if (navigator.share) {
      var sh = el('button', 'btn blue', '📤 Gửi');
      sh.addEventListener('click', function () { click(); try { navigator.share({ title: d.name, text: code }).catch(function () { /* closed */ }); } catch (e) { copyText(code, box); } });
      acts.appendChild(sh);
    }
    body.appendChild(acts);
    body.appendChild(el('p', 'hint', 'Mã có cả tên, sân, bóng, người, đồ vật, vật phẩm của môn. Sửa môn xong thì mã cũng đổi – gửi lại mã mới.'));
    HK.dialog('🔗 Mã môn ' + d.icon + ' ' + d.name, body, [['Đóng', null]], null);
  }
  // a sport from a code added to one's own (with an id of its own), unless one has the very same sport already:
  // { added, d: the sport added / the one one has }
  function addSport(d) {
    var same = list.filter(function (x) { var a = copy(x); a.id = d.id; return JSON.stringify(a) === JSON.stringify(d); })[0];
    if (same) return { added: false, d: same };
    d.id = newId(); d = E.normMap(d).def;
    list.push(d); saveAll(); stamp(d.id, true); E.registerMap(d); if (HK.added) HK.added(d.id);
    return { added: true, d: d };
  }
  function importCode() {
    var body = el('div', 'cuCodeBox'), box = el('textarea', 'cuCode'), err = el('div', 'cuErr'), acts = el('div', 'cuActs');
    body.appendChild(el('p', '', 'Dán mã môn bạn bè gửi vào đây (mã bắt đầu bằng BGP1.):'));
    box.id = 'cuImportText'; box.rows = 4; box.spellcheck = false; box.placeholder = 'BGP1.…';
    box.addEventListener('input', function () { err.textContent = ''; });
    body.appendChild(box); body.appendChild(err);
    var go = el('button', 'btn green', '📥 Thêm môn');
    go.id = 'cuImportGo';
    go.addEventListener('click', function () {
      click();
      var d = E.readCode(box.value);
      if (!d) { err.textContent = box.value.trim() ? 'Mã không đúng hoặc bị thiếu – chép lại cả mã (từ BGP1. tới hết).' : 'Dán mã vào ô trên trước nhé.'; return; }
      var got = addSport(d);
      if (!got.added) { err.textContent = 'Bạn đã có môn này rồi: ' + got.d.icon + ' ' + got.d.name + '.'; return; }
      d = got.d;
      var c = document.querySelector('#dlgBtns .btn'); if (c) c.click();
      buildList(); HK.toast('📥 Đã thêm môn "' + d.icon + ' ' + d.name + '" – có trong danh sách môn khi tạo trận (dấu ✏️)');
    });
    acts.appendChild(go); body.appendChild(acts);
    HK.dialog('📥 Nhập mã môn', body, [['Huỷ', null]], null);
    setTimeout(function () { try { box.focus(); } catch (e) { /* no keyboard */ } }, 60);
  }

  // ---------- the editor ----------
  // cur: { def: the sport being edited, saved: its saved version (JSON) or '' for a new one, sec, sel: the object
  //        being edited (index) }
  var cur = null, pv = { w: null, live: false, bots: null, fx: { trails: [[], []], note: '', noteT: 0 }, t0: 0, fit: null, drag: null, raf: 0 };
  var TYPE_TXT = { goal: '🥅 Khung thành', hoop: '🏀 Rổ', posts: '🏈 Cột dọc', volley: '🏐 Lưới', bomb: '💣 Bom' };
  // what each section is for (shown under the picture)
  var SEC_HELP = {
    gen: '📋 Chung: tên, biểu tượng, cách ghi điểm (khung thành, rổ, cột, lưới, bom) và nhạc nền. Đổi "Cách ghi điểm" là đổi luật của môn.',
    field: '🏟️ Sân: màu trời, trang trí trời, kiểu và màu mặt sân, khán giả, ban đêm – chỉ để nhìn, không đổi lối chơi.',
    goal_goal: '🥅 Khung thành: cao, sâu bao nhiêu. Khung càng to càng dễ ghi bàn (và càng khó cứu thua).',
    goal_hoop: '🏀 Rổ: vành rổ cao bao nhiêu, rộng tới đâu, bảng rổ đặt ở đâu.',
    goal_posts: '🏈 Cột: xà ngang cao bao nhiêu, cột đặt cách mép sân bao xa.',
    goal_volley: '🏐 Lưới: lưới cao bao nhiêu, bóng giao từ độ cao nào.',
    goal_bomb: '💣 Bom: nổ bên sân ai thì người đó thua ván.',
    ball: '⚽ Bóng: hình dáng, cỡ, số quả, nặng nhẹ, nảy, rơi nhanh hay lơ lửng, lăn xa hay dừng nhanh, sút bổng bao nhiêu.',
    people: '🏃 Người: cỡ người, 1 hay 2 người mỗi bên, nhảy cao bao nhiêu, rơi nhanh hay chậm, vung chân mạnh, bám sân hay trượt.',
    objs: '🧱 Đồ vật: thêm thanh, tường, dốc, cột tròn, nấm nảy, bục lên sân; cho đứng yên, lên xuống, qua lại hay xoay tròn.',
    items: '🎁 Vật phẩm: vật phẩm nào được rơi, rơi dày hay thưa, tác dụng lâu hay ngắn (bật 🎁 Vật phẩm ở màn tạo trận thì mới có).'
  };
  var SECTIONS = [['gen', '📋 Chung'], ['field', '🏟️ Sân'], ['goal', ''], ['ball', '⚽ Bóng'], ['people', '🏃 Người'], ['objs', '🧱 Đồ vật'], ['items', '🎁 Vật phẩm']];
  function openEditor(def, isNew) {
    cur = { def: E.normMap(def).def, saved: isNew ? '' : JSON.stringify(E.normMap(def).def), sec: 'gen', sel: -1, orig: new Map() };
    cur.def.objs.forEach(keepOrig);
    pv.live = false; pv.bots = null;
    HK.show('editor');
    buildEditor();
    rebuild();
    startLoop();
    if (!Meta.D.edTour) setTimeout(function () { if (HK && cur && !tour) startTour(); }, 350);
  }
  // (v4.3.1) every object's settings as they were before this editing - as saved, or as it was put on the pitch (➕ / 📄
  // Nhân bản): its ↺ buttons put them back (cur.orig: object -> those settings)
  function keepOrig(o) { cur.orig.set(o, copy(E.normMap({ objs: [o] }).def.objs[0])); }
  function dirty() { return !cur.saved || cur.saved !== JSON.stringify(E.normMap(cur.def).def); }
  function baseDef() { return E.normMap({ id: cur.def.id, base: cur.def.base, type: cur.def.type }).def; }
  // the sport being edited, checked (every value into its range) in place: the settings on screen keep editing the
  // same objects (a slider dragged sends many changes)
  function normInPlace(d) {
    var n = E.normMap(d).def, objs = Array.isArray(d.objs) ? d.objs : [], k, i;
    for (k in n) if (k !== 'objs') d[k] = n[k];
    for (k in d) if (!(k in n)) delete d[k];
    objs.length = n.objs.length;
    for (i = 0; i < n.objs.length; i++) { if (!objs[i] || typeof objs[i] !== 'object') objs[i] = {}; Object.assign(objs[i], n.objs[i]); }
    d.objs = objs;
    return d;
  }
  // the edited sport changed: the picture is made again (and the title)
  function rebuild() {
    normInPlace(cur.def);
    var t = pv.w ? pv.w.time : 0;
    pv.w = previewWorld(cur.def); pv.w.time = t; // (moving objects go on from where they were)
    if (pv.live) startLive();
    $('edTitle').textContent = cur.def.icon + ' ' + cur.def.name + (dirty() ? ' •' : '');
    $('edSave').disabled = !dirty();
  }
  function buildEditor() {
    var tabs = $('edTabs'); tabs.innerHTML = '';
    SECTIONS.forEach(function (s) {
      var b = el('button', 'chip' + (cur.sec === s[0] ? ' on' : ''), s[0] === 'goal' ? TYPE_TXT[cur.def.type] : s[1]);
      b.dataset.sec = s[0];
      b.addEventListener('click', function () { if (cur.sec === s[0]) return; click(); cur.sec = s[0]; buildEditor(); $('edFields').scrollTop = 0; });
      tabs.appendChild(b);
    });
    $('edLive').classList.toggle('on', pv.live);
    $('edLive').textContent = pv.live ? '⏹ Dừng bot' : '🤖 Xem bot đá thử';
    $('edTip').textContent = cur.sec === 'objs' ? 'Kéo đồ vật trên hình để dời chỗ' : 'Mọi thay đổi hiện ngay trên hình';
    $('edAbout').textContent = SEC_HELP[cur.sec === 'goal' ? 'goal_' + cur.def.type : cur.sec];
    buildFields();
  }
  function changed(rebuildFields) { rebuild(); if (rebuildFields) buildFields(); }

  // --- the settings of each section ---
  // field: { k: key, t: range | seg | toggle | color | text | emoji | checks | info, label, hint, ... }
  var DEG = 180 / Math.PI;
  function px(v) { return Math.round(v) + ' px'; }
  function x2(v) { return '×' + v.toFixed(2).replace('.', ','); }
  function n2(v) { return v.toFixed(2).replace('.', ','); }
  var ICONS = ['⭐', '🔥', '🌈', '🏆', '🎯', '🚀', '👾', '🐸', '🦄', '🍕', '🍉', '⚡', '❄️', '🌋', '🏝️', '🎪', '🧲', '🪐', '🎳', '🥏', '🏓', '🏸', '🥊', '🛹',
    '🐉', '🦖', '🐙', '🍩', '🎃', '👑', '💎', '🌙', '⚽', '🏀', '🏈', '🏐', '🎈', '💣', '🧊', '🌵'];
  var PALETTE = ['#ffffff', '#e3f8fe', '#b9ecfb', '#93def9', '#3fb4ea', '#2387bd', '#3222a1', '#1d2a5c', '#070b24', '#ffd9ec', '#ffa9e7', '#f37ac1', '#ef5b5b', '#c63e44',
    '#910042', '#ffd7c2', '#f29a3f', '#fee526', '#ecc97d', '#9c6a3d', '#8d6e4f', '#8a5123', '#6ade5f', '#48a843', '#3f9a3b', '#13631f', '#009f8b', '#bfe3f5', '#8b70f4',
    '#9ba1ae', '#5a5f6b', '#2b2b2b'];
  function F() {
    var d = cur.def, t = d.type;
    var all = {
      gen: [
        { k: 'name', t: 'text', label: 'Tên môn', max: 24, hint: 'Tên hiện trong danh sách môn khi tạo trận và lúc bắt đầu mỗi ván.' },
        { k: 'icon', t: 'emoji', label: 'Biểu tượng', hint: 'Hình nhỏ đứng trước tên môn (danh sách môn, tỉ số, lịch sử).' },
        { k: 'type', t: 'seg', label: 'Cách ghi điểm', opts: E.CUSTOM_TYPES.map(function (x) { return [x, TYPE_TXT[x]]; }),
          hint: { goal: 'Đưa cả quả bóng qua vạch vôi vào khung thành bên kia.', hoop: 'Bóng phải rơi từ trên xuống qua vành rổ bên kia.', posts: 'Bóng bay qua giữa 2 cột, trên xà ngang bên kia.',
            volley: 'Bóng chạm đất bên sân nào thì bên kia được điểm. Mỗi bên ở nửa sân của mình.', bomb: 'Bom đếm ngược (số giây chỉnh ở màn tạo trận): nổ bên sân ai thì người đó thua. Không ai qua được vạch giữa.' }[t] },
        { k: 'music', t: 'seg', label: 'Nhạc nền', opts: E.MAPS.map(function (m) { return [m.id, m.icon]; }), hint: 'Nhạc của môn nào thì nghe giống môn đó (bóng đá sôi động, Mặt Trăng kiểu synth, bóng bom căng thẳng…).' },
        { t: 'base', label: 'Bắt đầu từ', hint: 'Môn gốc – nút ↺ ở mỗi dòng đưa dòng đó về như môn gốc. Bấm "Đổi môn gốc" để làm lại mọi thứ (trừ tên, biểu tượng, đồ vật) theo môn khác.' }
      ],
      field: [
        { k: 'sky0', t: 'color', label: 'Màu trời (phía trên)', hint: 'Bầu trời chuyển dần từ màu này…' },
        { k: 'sky1', t: 'color', label: 'Màu trời (sát mặt đất)', hint: '…xuống màu này ở đường chân trời.' },
        { k: 'skyDeco', t: 'seg', label: 'Trang trí bầu trời', opts: [['clouds', '☁️ Mây'], ['stars', '✨ Sao + Trái Đất'], ['beach', '🏖️ Biển + mặt trời'], ['none', '🚫 Không']], hint: 'Vẽ thêm trên trời, chỉ để nhìn (không ảnh hưởng lối chơi).' },
        { k: 'ground', t: 'color', label: 'Màu mặt sân', hint: 'Màu chính của mặt đất.' },
        { k: 'ground2', t: 'color', label: 'Màu vân sân', hint: 'Màu phụ: sọc cỏ, vân gỗ, hạt cát, bụi khi bóng nảy…' },
        { k: 'deco', t: 'seg', label: 'Kiểu mặt sân', opts: [['grass', '🌱 Cỏ sọc'], ['wood', '🪵 Sàn gỗ'], ['yard', '📏 Vạch kẻ'], ['sand', '🏖️ Cát'], ['moon', '🌑 Hố Mặt Trăng'], ['ice', '🧊 Băng'], ['dirt', '🟫 Đất'], ['plain', '⬜ Trơn']],
          hint: 'Hoa văn vẽ trên mặt sân. Độ trơn thật thì chỉnh ở 🏃 Người → Độ bám sân.' },
        { k: 'crowd', t: 'toggle', label: '👥 Khán giả', hint: 'Khán đài phía sau và tiếng hò reo.' },
        { k: 'dark', t: 'toggle', label: '🌙 Ban đêm', hint: 'Mây và khán đài tối màu hơn (như sân Mặt Trăng).' }
      ],
      goal: t === 'goal' ? [
        { k: 'goalH', t: 'range', label: 'Chiều cao khung thành', min: 150, max: E.GOAL_MAX, step: 5, fmt: px, hint: 'Từ mặt sân lên xà ngang. Bóng không bao giờ to quá nửa chiều cao này (tự thu nhỏ).' },
        { k: 'goalD', t: 'range', label: 'Độ sâu khung thành', min: 80, max: 400, step: 5, fmt: px, hint: 'Từ mép sân tới vạch vôi. Luôn sâu hơn đường kính bóng ít nhất 70 để bóng lọt hẳn vào được.' }
      ] : t === 'hoop' ? [
        { k: 'rimH', t: 'range', label: 'Độ cao vành rổ', min: 150, max: 520, step: 5, fmt: px, hint: 'Từ mặt sân lên vành rổ (cầu thủ cao khoảng 175).' },
        { k: 'rimFront', t: 'range', label: 'Vành rổ vươn ra tới', min: 200, max: 520, step: 5, fmt: px, hint: 'Mép trước của vành, tính từ mép sân. Vành luôn rộng hơn quả bóng.' },
        { k: 'boardX', t: 'range', label: 'Bảng rổ cách mép sân', min: 60, max: 260, step: 5, fmt: px, hint: 'Cầu thủ không ra được sau bảng rổ.' }
      ] : t === 'posts' ? [
        { k: 'barH', t: 'range', label: 'Độ cao xà ngang', min: 80, max: 480, step: 5, fmt: px, hint: 'Bóng phải bay qua phía trên xà này, giữa 2 cột.' },
        { k: 'postX', t: 'range', label: 'Cột cách mép sân', min: 60, max: 320, step: 5, fmt: px, hint: 'Cầu thủ không đi ra sau cột được.' }
      ] : t === 'volley' ? [
        { k: 'netH', t: 'range', label: 'Chiều cao lưới', min: 60, max: 450, step: 5, fmt: px, hint: 'Lưới ở giữa sân; mỗi bên chỉ ở nửa sân của mình.' },
        { k: 'serveY', t: 'range', label: 'Độ cao lúc giao bóng', min: GROUND - 560, max: GROUND - 20, step: 5, get: function (v) { return GROUND - v; }, set: function (v) { return GROUND - v; }, fmt: px,
          hint: 'Bóng giao từ trên cao rơi xuống: càng cao càng có nhiều thời gian chạy tới đỡ.' }
      ] : [
        { t: 'info', text: '💣 Bom đếm ngược rồi nổ: nổ bên sân ai thì người đó thua ván. Số giây trước khi nổ chỉnh ở màn tạo trận (💣 Bom nổ sau…). Vạch giữa sân không ai qua được.' }
      ],
      ball: [
        { k: 'ball', t: 'seg', label: 'Kiểu quả bóng', opts: [['soccer', '⚽ Bóng đá'], ['basket', '🏀 Bóng rổ'], ['football', '🏈 Bầu dục'], ['volley', '🏐 Bóng chuyền'], ['beach', '🎈 Bóng bãi biển'], ['bomb', '💣 Quả bom'], ['plain', '🔵 Một màu']],
          hint: 'Bóng đá đổi được kiểu trong 🛒 Cửa hàng. 🏈 Bầu dục nảy lệch, khó đoán.' },
        { k: 'ballCol', t: 'color', label: 'Màu quả bóng', show: d.ball === 'plain', hint: 'Màu của quả bóng một màu.' },
        { k: 'shape', t: 'seg', label: 'Hình dạng quả bóng', opts: [['round', '⚪ Tròn'], ['square', '🟥 Vuông'], ['triangle', '🔺 Tam giác'], ['pentagon', '⬟ Ngũ giác'], ['hexagon', '⬢ Lục giác'], ['star', '⭐ Ngôi sao']],
          hint: 'Bóng có góc nằm yên trên một cạnh, lăn lộc cộc qua từng góc rồi dừng nhanh, rơi xuống bằng góc thì nảy lệch và xoay. To bằng bóng tròn cùng cỡ (cùng diện tích).' },
        { k: 'ballR', t: 'range', label: 'Cỡ bóng (bán kính)', min: 10, max: 90, step: 1, fmt: px, hint: 'Bóng đá thường là 24, bóng khổng lồ 62. Ở môn có khung thành bóng không to quá nửa chiều cao khung.' },
        { k: 'balls', t: 'seg', label: 'Số quả bóng', opts: [[1, '1 quả'], [2, '✌️ 2 quả']], show: t !== 'bomb', hint: 'Luôn có 2 quả bóng cùng lúc (quả nào vào cũng được điểm).' },
        { k: 'ballM', t: 'range', label: 'Độ nặng', min: 0.2, max: 3, step: 0.05, fmt: n2, hint: 'Nặng: sút đi chậm hơn và hất người mạnh hơn. Nhẹ: bay vèo đi.' },
        { k: 'ballE', t: 'range', label: 'Độ nảy', min: 0, max: 0.95, step: 0.01, fmt: n2, hint: '0 = rơi xuống là nằm im, 0,95 = nảy gần như cao bằng lúc rơi.' },
        { k: 'gBall', t: 'range', label: 'Trọng lực của bóng', min: 100, max: 3500, step: 50, fmt: function (v) { return Math.round(v); }, hint: 'Thấp: bóng lơ lửng như bóng bay. Cao: rơi cái bịch. (Bóng đá 1700, bóng chuyền bãi biển 300.)' },
        { k: 'ballDrag', t: 'range', label: 'Sức cản không khí', min: 0, max: 1.5, step: 0.01, fmt: n2, hint: 'Cao: bóng bay chậm dần như quả bóng bay. 0 = không cản (như trên Mặt Trăng).' },
        { k: 'ballRoll', t: 'range', label: 'Ma sát khi lăn', min: 0, max: 3, step: 0.05, fmt: n2, hint: 'Thấp: bóng lăn mãi (như trên băng). Cao: lăn một chút là dừng.' },
        { k: 'kickE', t: 'range', label: 'Độ bật khi sút', min: 0.3, max: 0.98, step: 0.01, fmt: n2, hint: 'Cao: chân chạm là bóng bật đi rất mạnh.' },
        { k: 'lift', t: 'range', label: 'Góc sút bổng', min: 5, max: 75, step: 1, get: function (v) { return Math.round(v * DEG); }, set: function (v) { return v / DEG; }, fmt: function (v) { return Math.round(v) + '°'; },
          hint: 'Bóng nằm dưới đất mà sút thì bay lên ít nhất góc này. Lớn = bóng bổng (hợp với rổ, cột).' }
      ],
      people: [
        { k: 'pScale', t: 'range', label: 'Cỡ người', min: 0.6, max: 1.5, step: 0.05, fmt: x2, hint: 'To: cao hơn, nặng hơn, nhảy hơi yếu hơn. Nhỏ: lanh lẹ.' },
        { k: 'solo', t: 'seg', label: 'Số người mỗi bên', opts: [[false, '👥 2 người'], [true, '🧍 1 người']], hint: '1 người mỗi bên chỉ áp dụng ở 👥 2 người và 🤖 đấu bot (ở 🙋 4 người / 🤝 2 vs 2 luôn đủ 4 người).' },
        { k: 'jump', t: 'range', label: 'Lực nhảy', min: 400, max: 1800, step: 10, fmt: function (v) { return Math.round(v); }, hint: 'Nhảy cao bao nhiêu (bóng đá 1000).' },
        { k: 'g', t: 'range', label: 'Trọng lực người', min: 300, max: 3500, step: 50, fmt: function (v) { return Math.round(v); }, hint: 'Thấp: bay lâu, rơi chậm (Mặt Trăng 850). Cao: nặng nề.' },
        { k: 'limb', t: 'seg', label: 'Bấm nút thì vung', opts: [['leg', '🦵 Chân'], ['arm', '✋ Tay']], hint: 'Chân: sút như bóng đá. Tay: vung hai tay từ dưới lên qua đầu như bóng rổ – giữ nút là giơ tay chặn bóng.' },
        { k: 'legSpd', t: 'range', label: 'Tốc độ vung chân / tay', min: 6, max: 30, step: 0.5, fmt: n2, hint: 'Vung nhanh thì bóng bật đi mạnh hơn.' },
        { k: 'mu', t: 'range', label: 'Độ bám sân', min: 0.02, max: 1.2, step: 0.01, fmt: n2, hint: 'Thấp: trượt như trên băng (sân băng 0,12). Cao: đứng vững.' },
        { k: 'gear', t: 'seg', label: 'Đồ đội đầu của môn', opts: [['none', '🚫 Không'], ['band', '🎽 Băng đô'], ['cap', '🧢 Mũ lưỡi trai'], ['helmet', '🏈 Mũ bảo hiểm'], ['space', '👨‍🚀 Mũ phi hành gia']],
          hint: 'Đồ của môn: băng đô / mũ lưỡi trai chỉ hiện khi người chơi không đội mũ riêng.' }
      ],
      items: [
        { k: 'items', t: 'checks', label: 'Vật phẩm có thể rơi', opts: E.itemsFor(t).map(function (x) { return [x, E.ITEMS[x].icon + ' ' + E.ITEMS[x].name]; }),
          hint: 'Khi bật 🎁 Vật phẩm ở màn tạo trận, chỉ những thứ được tích ở đây mới rơi xuống (bỏ hết = không có vật phẩm).' },
        { k: 'itemEvery', t: 'range', label: 'Thời gian chờ giữa 2 vật phẩm', min: 0.3, max: 3, step: 0.05, fmt: x2, hint: '×1 = như thường (7–13 giây). Nhỏ hơn = rơi dày hơn, lớn hơn = thưa hơn.' },
        { k: 'itemDur', t: 'range', label: 'Thời gian tác dụng', min: 0.3, max: 3, step: 0.05, fmt: x2, hint: 'Siêu sút, khiên, nam châm, đóng băng, phóng to kéo dài bao lâu (×1 = như thường).' }
      ]
    };
    return all;
  }
  function buildFields() {
    var box = $('edFields'); box.innerHTML = '';
    if (cur.sec === 'objs') { buildObjs(box); return; }
    var fields = F()[cur.sec], bd = baseDef();
    fields.forEach(function (f) { if (f.show !== false) box.appendChild(field(f, cur.def, bd, function () { changed(f.k === 'type' || f.k === 'ball'); if (f.k === 'type') buildEditor(); })); });
    if (cur.sec !== 'gen') {
      var r = el('button', 'btn edReset', '↺ Cả mục này về như môn gốc');
      r.addEventListener('click', function () {
        click();
        fields.forEach(function (f) { if (f.k && f.k !== 'name' && f.k !== 'icon' && f.k !== 'type') cur.def[f.k] = copy(bd[f.k]); });
        changed(true);
      });
      box.appendChild(r);
    }
  }
  // one setting: its name and value, the control, a small ↺ (back to the base sport's value), and what it does (ⓘ)
  function field(f, obj, base, onChange, resetTitle) {
    var row = el('div', 'ef'), top = el('div', 'efTop'), lab = el('span', 'efLab', f.label || ''), val = el('span', 'efVal');
    top.appendChild(lab); top.appendChild(val);
    var get = function () { var v = obj[f.k]; return f.get ? f.get(v) : v; };
    var set = function (v) { obj[f.k] = f.set ? f.set(v) : v; };
    var showVal = function () { if (f.t === 'range') val.textContent = f.fmt ? f.fmt(get()) : String(get()); };
    if (f.k && base && f.t !== 'text' && f.t !== 'emoji' && f.t !== 'info' && f.k !== 'type' && base[f.k] !== undefined) {
      var rs = el('button', 'efReset', '↺');
      rs.title = resetTitle || 'Về như môn gốc';
      rs.addEventListener('click', function () { click(); obj[f.k] = copy(base[f.k]); onChange(); buildFields(); });
      top.appendChild(rs);
    }
    if (f.t !== 'toggle') row.appendChild(top);
    var ctl;
    switch (f.t) {
      case 'range':
        ctl = el('input'); ctl.type = 'range'; ctl.min = f.min; ctl.max = f.max; ctl.step = f.step; ctl.value = get();
        ctl.addEventListener('input', function () { set(+ctl.value); showVal(); onChange(); });
        break;
      case 'seg':
        ctl = el('div', 'seg efSeg');
        f.opts.forEach(function (o) {
          var b = el('button', String(get()) === String(o[0]) ? 'on' : '', o[1]);
          b.addEventListener('click', function () { if (String(get()) === String(o[0])) return; click(); set(o[0]); onChange(); buildFields(); });
          ctl.appendChild(b);
        });
        break;
      case 'toggle':
        ctl = el('button', 'chip efToggle' + (get() ? ' on' : ''), f.label + (get() ? ' · bật' : ' · tắt'));
        ctl.addEventListener('click', function () { click(); set(!get()); onChange(); buildFields(); });
        break;
      case 'text':
        ctl = el('input', 'name'); ctl.maxLength = f.max || 24; ctl.value = get(); ctl.autocomplete = 'off';
        ctl.addEventListener('input', function () { set(ctl.value.replace(/[<>]/g, '')); onChange(); });
        ctl.addEventListener('change', function () { if (!ctl.value.trim()) { set('Môn mới'); ctl.value = 'Môn mới'; onChange(); } });
        break;
      case 'emoji':
        ctl = el('div', 'efEmoji');
        ICONS.forEach(function (ic) {
          var b = el('button', get() === ic ? 'on' : '', ic);
          b.addEventListener('click', function () { click(); set(ic); onChange(); buildFields(); });
          ctl.appendChild(b);
        });
        break;
      case 'color':
        ctl = colorPicker(get(), function (v) { set(v); onChange(); }, base && base[f.k]);
        break;
      case 'checks':
        ctl = el('div', 'optList');
        f.opts.forEach(function (o) {
          var on = get().indexOf(o[0]) >= 0, lb = el('label', 'optBox' + (on ? ' on' : '')), cb = el('input');
          cb.type = 'checkbox'; cb.checked = on;
          cb.addEventListener('change', function () {
            var l = get().slice(), i = l.indexOf(o[0]);
            if (cb.checked && i < 0) l.push(o[0]); else if (!cb.checked && i >= 0) l.splice(i, 1);
            set(l); click(); onChange(); buildFields();
          });
          lb.appendChild(cb); lb.appendChild(el('span', '', o[1])); ctl.appendChild(lb);
        });
        break;
      case 'base':
        ctl = el('div', 'efBase');
        var bm = E.MAP_BY_ID[cur.def.base];
        ctl.appendChild(el('b', '', bm.icon + ' ' + bm.name));
        var cb2 = el('button', 'chip', '🔁 Đổi môn gốc…');
        cb2.addEventListener('click', function () {
          click();
          chooseBase('🔁 Làm lại theo môn khác').then(function (b) {
            if (!b) return;
            var keep = { id: cur.def.id, base: b, name: cur.def.name, icon: cur.def.icon, objs: cur.def.objs }, old = cur.def.objs;
            cur.def = E.normMap(keep).def;
            cur.def.objs.forEach(function (o, i) { var g = cur.orig.get(old[i]); if (g) cur.orig.set(o, g); else keepOrig(o); });
            changed(true); buildEditor();
          });
        });
        ctl.appendChild(cb2);
        break;
      case 'info':
        ctl = el('div', 'efInfo', f.text);
        break;
    }
    if (f.t === 'toggle' && rs) { var tr = el('div', 'efTogRow'); tr.appendChild(ctl); tr.appendChild(rs); ctl = tr; } // (an on / off one: its ↺ beside it)
    row.appendChild(ctl);
    if (f.hint) row.appendChild(el('div', 'efHint', 'ⓘ ' + f.hint));
    showVal();
    return row;
  }
  // colours: a palette, and (🎨) hue / saturation / lightness for any colour at all
  function hexToHsl(hex) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, dd = mx - mn;
    if (dd) { s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn); h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : (mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4); h *= 60; }
    return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
  }
  function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    var k = function (n) { return (n + h / 30) % 12; }, a = s * Math.min(l, 1 - l);
    var f = function (n) { var v = l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return ('0' + Math.round(v * 255).toString(16)).slice(-2); };
    return '#' + f(0) + f(8) + f(4);
  }
  function colorPicker(value, onChange, baseVal) {
    var box = el('div', 'efColor'), sw = el('div', 'swatches efSw'), now = el('button', 'efNow'), more = el('div', 'efHsl hidden');
    now.style.background = value; now.title = 'Màu đang chọn – chạm để chỉnh tuỳ ý';
    var cols = PALETTE.slice(), extra = el('div', 'swatches efSw efMore hidden');
    if (baseVal && cols.indexOf(baseVal) < 0) cols.unshift(baseVal);
    if (cols.indexOf(value) < 0) cols.unshift(value);
    var pickCol = function (c) { value = c; now.style.background = c; mark(); onChange(c); syncHsl(); };
    var mark = function () { [sw, extra].forEach(function (g) { Array.prototype.forEach.call(g.children, function (b) { b.classList.toggle('on', b.dataset.c === value); }); }); };
    cols.forEach(function (c, i) {
      var b = el('button'); b.style.background = c; b.dataset.c = c; b.title = c;
      b.addEventListener('click', function () { click(); pickCol(c); });
      (i < 15 ? sw : extra).appendChild(b);
    });
    var mb = el('button', 'efMoreBtn', '🎨'); mb.title = 'Thêm màu / chỉnh tuỳ ý';
    mb.addEventListener('click', function () { click(); var h = extra.classList.toggle('hidden'); more.classList.toggle('hidden', h); });
    sw.appendChild(mb);
    var hs = [['Màu', 0, 359], ['Độ đậm', 0, 100], ['Độ sáng', 0, 100]], inputs = [];
    hs.forEach(function (x, i) {
      var r = el('label', 'efHslRow'); r.appendChild(el('span', '', x[0]));
      var inp = el('input'); inp.type = 'range'; inp.min = x[1]; inp.max = x[2]; inp.step = 1;
      inp.addEventListener('input', function () { var v = inputs.map(function (q) { return +q.value; }); value = hslToHex(v[0], v[1], v[2]); now.style.background = value; mark(); onChange(value); });
      inputs.push(inp); r.appendChild(inp); more.appendChild(r);
    });
    var syncHsl = function () { var v = hexToHsl(value); inputs.forEach(function (q, i) { q.value = v[i]; }); };
    syncHsl(); mark();
    now.addEventListener('click', function () { click(); var h = extra.classList.toggle('hidden'); more.classList.toggle('hidden', h); });
    var row = el('div', 'efColRow'); row.appendChild(now); row.appendChild(sw);
    box.appendChild(row); box.appendChild(extra); box.appendChild(more);
    return box;
  }

  // --- objects on the pitch ---
  var OBJ_PRESETS = [
    ['➕ Thanh ngang', { k: 'bar', y: GROUND - 260, len: 240, r: 10, ang: 0, e: 0.5, col: '#8a6a4a', x: 520 }],
    ['➕ Tường đứng', { k: 'bar', y: GROUND - 110, len: 220, r: 12, ang: 90, e: 0.4, col: '#9ba1ae', x: 600 }],
    ['➕ Dốc nghiêng', { k: 'bar', y: GROUND - 60, len: 260, r: 10, ang: 22, e: 0.3, col: '#8d6e4f', x: 480 }],
    ['➕ Cột tròn', { k: 'round', y: GROUND - 330, r: 26, e: 0.6, col: '#f29a3f', x: 560 }],
    ['➕ Nấm nảy', { k: 'round', y: GROUND - 30, r: 34, e: 1.35, col: '#f37ac1', x: 640 }],
    ['➕ Bục cao', { k: 'bar', y: GROUND - 60, len: 200, r: 60, ang: 0, e: 0.3, col: '#6ade5f', x: 520 }]
  ];
  function objFields(o) {
    var bar = o.k === 'bar';
    return [
      { k: 'k', t: 'seg', label: 'Hình dạng', opts: [['bar', '▬ Thanh (dài)'], ['round', '● Tròn']], hint: 'Thanh: tường, xà, dốc, bục (dày thì thành khối bo tròn góc). Tròn: cột tròn, nấm nảy.' },
      { k: 'x', t: 'range', label: 'Vị trí ngang', min: 0, max: W, step: 5, fmt: px, hint: 'Từ mép trái sân (sân rộng 1600). Hoặc kéo nó trên hình.' },
      { k: 'y', t: 'range', label: 'Độ cao', min: 0, max: GROUND - 40, step: 5, get: function (v) { return GROUND - v; }, set: function (v) { return GROUND - v; }, fmt: px, hint: 'Tâm của nó cách mặt sân bao nhiêu (cầu thủ cao khoảng 175).' },
      { k: 'len', t: 'range', label: 'Độ dài', min: 20, max: 900, step: 5, fmt: px, show: bar, hint: 'Dài từ đầu này tới đầu kia.' },
      { k: 'r', t: 'range', label: bar ? 'Độ dày (một nửa)' : 'Bán kính', min: 4, max: 120, step: 1, fmt: px, hint: bar ? 'Dày bao nhiêu (tính từ giữa ra). Dày nhiều = khối.' : 'To bao nhiêu.' },
      { k: 'ang', t: 'range', label: 'Góc nghiêng', min: -90, max: 90, step: 1, fmt: function (v) { return Math.round(v) + '°'; }, show: bar, hint: '0° = nằm ngang, 90° = dựng đứng (tường). Bên kia sân tự nghiêng ngược lại cho đối xứng.' },
      { k: 'e', t: 'range', label: 'Độ nảy', min: 0, max: 1.6, step: 0.05, fmt: n2, hint: 'Bóng chạm vào nảy ra mạnh cỡ nào. Trên 1 = bật đi còn nhanh hơn lúc đến (như nấm nảy, có vòng trắng).' },
      { k: 'col', t: 'color', label: 'Màu', hint: 'Chỉ để nhìn.' },
      { k: 'mir', t: 'toggle', label: '🪞 Đối xứng 2 bên sân', hint: 'Có thêm 1 cái giống hệt ở nửa sân bên kia (cho công bằng). Tắt: chỉ có đúng 1 cái.' },
      { k: 'pl', t: 'toggle', label: '🧍 Chặn cả người', hint: 'Bật: người cũng va vào, đứng lên được. Tắt: chỉ bóng va vào, người đi xuyên qua (vẽ hơi mờ).' },
      { k: 'pb', t: 'toggle', label: '🤸 Người chạm vào thì nảy', show: o.pl, hint: 'Bật: người lao / rơi vào nó thì bị bật ra (như bóng), có lò xo vàng vẽ trên nó. Đứng hay nằm yên trên nó thì không nảy.' },
      { k: 'pe', t: 'range', label: 'Độ nảy của người', min: 0, max: 1.5, step: 0.05, fmt: n2, show: o.pl && o.pb,
        hint: '0 = không nảy, 1 = bật ra nhanh bằng lúc lao vào, trên 1 = còn nhanh hơn (mỗi lần nảy cao hơn, tối đa như một cú nhảy rất mạnh).' },
      { k: 'mv', t: 'seg', label: 'Chuyển động', opts: [['none', '⏸ Đứng yên'], ['updown', '↕️ Lên xuống'], ['leftright', '↔️ Qua lại'], ['spin', '🔄 Xoay tròn']], hint: 'Đồ vật tự di chuyển trong lúc đá (bóng chạm vào thì bị đẩy theo).' },
      { k: 'amp', t: 'range', label: 'Đi xa bao nhiêu', min: 0, max: 400, step: 5, fmt: px, show: o.mv === 'updown' || o.mv === 'leftright', hint: 'Từ chỗ đặt đi lên / sang mỗi phía bao xa.' },
      { k: 'spd', t: 'range', label: 'Tốc độ', min: 0.1, max: 3, step: 0.05, fmt: x2, show: o.mv !== 'none', hint: '×1 = mỗi vòng 3 giây.' }
    ];
  }
  function buildObjs(box) {
    var d = cur.def;
    box.appendChild(el('div', 'efHint', 'ⓘ Đặt thêm đồ vật lên sân: thanh ngang để bóng nảy, tường chắn, dốc, cột tròn, nấm nảy… Chạm một nút ➕ để thêm (tối đa ' + E.MAX_OBJS + '), chạm đồ vật trên hình hoặc trong danh sách để sửa, kéo trên hình để dời chỗ.'));
    var add = el('div', 'efAdd');
    OBJ_PRESETS.forEach(function (p) {
      var b = el('button', 'chip', p[0]);
      b.disabled = d.objs.length >= E.MAX_OBJS;
      b.addEventListener('click', function () {
        click();
        var o = Object.assign({ mir: true, pl: true, mv: 'none', amp: 80, spd: 1 }, copy(p[1]));
        d.objs.push(o); keepOrig(o); cur.sel = d.objs.length - 1; changed(true);
      });
      add.appendChild(b);
    });
    box.appendChild(add);
    if (!d.objs.length) { box.appendChild(el('div', 'empty', 'Chưa có đồ vật nào trên sân.')); return; }
    var chips = el('div', 'efObjs');
    d.objs.forEach(function (o, i) {
      var nm = (o.k === 'round' ? (o.e >= 1 ? '🍄 Nấm nảy' : '● Cột tròn') : (Math.abs(o.ang) > 60 ? '▮ Tường' : (o.r > 30 ? '⬛ Bục' : (Math.abs(o.ang) > 8 ? '◢ Dốc' : '▬ Thanh')))) + ' ' + (i + 1);
      var b = el('button', 'chip' + (cur.sel === i ? ' on' : ''), nm);
      b.style.boxShadow = 'inset 0 -5px 0 ' + o.col;
      b.addEventListener('click', function () { click(); cur.sel = cur.sel === i ? -1 : i; buildFields(); });
      chips.appendChild(b);
    });
    box.appendChild(chips);
    var o = d.objs[cur.sel];
    if (!o) { box.appendChild(el('div', 'efHint', 'ⓘ Chạm một đồ vật ở trên để sửa nó.')); return; }
    var head = el('div', 'efObjHead');
    head.appendChild(el('b', '', 'Đang sửa đồ vật ' + (cur.sel + 1)));
    var dup = el('button', 'chip', '📄 Nhân bản'), del = el('button', 'chip', '🗑️ Xoá');
    dup.disabled = d.objs.length >= E.MAX_OBJS;
    dup.addEventListener('click', function () { click(); var n = copy(o); n.x = Math.min(W, n.x + 60); d.objs.push(n); keepOrig(n); cur.sel = d.objs.length - 1; changed(true); });
    del.addEventListener('click', function () { click(); d.objs.splice(cur.sel, 1); cur.sel = -1; changed(true); });
    head.appendChild(dup); head.appendChild(del);
    box.appendChild(head);
    // each setting with its ↺ (back to how it was: as saved, or as it was put on the pitch), as in the other sections
    if (!cur.orig.get(o)) keepOrig(o);
    var og = cur.orig.get(o), fields = objFields(o);
    fields.forEach(function (f) { if (f.show !== false) box.appendChild(field(f, o, og, function () { changed(f.k === 'k' || f.k === 'mv'); }, 'Về như cũ')); });
    var r = el('button', 'btn edReset', '↺ Cả đồ vật này về như cũ');
    r.addEventListener('click', function () { click(); Object.assign(o, copy(og)); changed(true); });
    box.appendChild(r);
  }

  // --- the picture: drawn all the time while the editor is open (moving objects move, bots play when asked) ---
  function startLive() {
    pv.bots = [new E.Bot(0, 'easy', 11), new E.Bot(1, 'easy', 12)];
    pv.w = previewWorld(cur.def);
    pv.w.events = []; // (who picks up which power-up)
    pv.fx = { trails: [[], []], note: '', noteT: 0 };
  }
  // the bots' match in the preview: power-ups picked up are written over the pitch for a moment, as in a match
  var SIDE = ['Đỏ', 'Xanh'];
  function liveEvents(w) {
    for (var i = 0; i < w.events.length; i++) {
      var e = w.events[i], info = e.t === 'pickup' && E.ITEMS[e.type];
      if (info) { pv.fx.note = info.icon + ' ' + SIDE[w.players[e.id] ? w.players[e.id].team : 0] + ': ' + info.name + '!'; pv.fx.noteT = 1.4; }
    }
    w.events.length = 0;
  }
  function startLoop() {
    if (pv.raf) return;
    var last = 0;
    var tick = function (now) {
      if (!cur || HK_screen() !== 'editor') { pv.raf = 0; return; }
      pv.raf = requestAnimationFrame(tick);
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
      var w = pv.w;
      if (pv.live && pv.bots) {
        for (var n = Math.round(dt / E.DT); n > 0; n--) {
          var sc = E.step(w, pv.bots[0].update(w), pv.bots[1].update(w));
          liveEvents(w);
          if (sc >= 0) { E.resetRound(w, 1 - sc); pv.bots[0].reset(); pv.bots[1].reset(); pv.fx.trails = [[], []]; }
        }
        for (var bi = 0; bi < w.balls.length && bi < 2; bi++) { var tr = pv.fx.trails[bi]; tr.push(w.balls[bi].x, w.balls[bi].y); if (tr.length > 20) tr.splice(0, 2); }
        if (pv.fx.noteT > 0) pv.fx.noteT -= dt;
      } else if (!pv.drag) w.time += dt; // (moving objects keep moving)
      var cv = $('edCv'), g = canvasFor(cv);
      // (the object being edited: outlined in yellow)
      pv.fit = drawScene(g.c, g.cw, g.ch, w, now / 1000, cur.sec === 'objs' && cur.sel >= 0 ? w.arena.map.objs[cur.sel] || null : null, pv.live && pv.bots ? pv.fx : null);
      pv.fit.dpr = g.dpr;
    };
    pv.raf = requestAnimationFrame(tick);
  }
  function HK_screen() { var e = $('editor'); return e && !e.classList.contains('hidden') ? 'editor' : ''; }
  // a touch on the picture: the object under it (any section: it opens 🧱 Đồ vật on it), then dragged
  function toPitch(e) {
    var cv = $('edCv'), r = cv.getBoundingClientRect(), f = pv.fit;
    if (!f) return null;
    return { x: ((e.clientX - r.left) * f.dpr - f.ox) / f.s, y: ((e.clientY - r.top) * f.dpr - f.oy) / f.s };
  }
  function objAt(pt) {
    var A = pv.w.arena, best = -1, bd = 40, side = 0;
    for (var i = 0; i < A.objs.length; i++) {
      var s = A.objs[i].s, dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((pt.x - s.x1) * dx + (pt.y - s.y1) * dy) / l2)) : 0;
      var ex = s.x1 + dx * t - pt.x, ey = s.y1 + dy * t - pt.y, dist = Math.sqrt(ex * ex + ey * ey) - s.r;
      if (dist < bd) { bd = dist; best = A.map.objs.indexOf(A.objs[i].o); side = A.objs[i].side; }
    }
    return best >= 0 ? { i: best, side: side } : null;
  }
  function wirePicture() {
    var cv = $('edCv');
    cv.addEventListener('pointerdown', function (e) {
      if (!cur) return;
      var pt = toPitch(e); if (!pt) return;
      var hit = objAt(pt);
      if (!hit) return;
      e.preventDefault();
      if (cur.sec !== 'objs' || cur.sel !== hit.i) { cur.sec = 'objs'; cur.sel = hit.i; buildEditor(); }
      var o = cur.def.objs[hit.i];
      pv.drag = { i: hit.i, side: hit.side, dx: (hit.side ? W - o.x : o.x) - pt.x, dy: o.y - pt.y, id: e.pointerId, moved: false };
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
    });
    cv.addEventListener('pointermove', function (e) {
      var g = pv.drag; if (!g || g.id !== e.pointerId) return;
      var pt = toPitch(e), o = cur.def.objs[g.i]; if (!pt || !o) return;
      var x = Math.round(pt.x + g.dx), y = Math.round(pt.y + g.dy);
      o.x = Math.max(0, Math.min(W, g.side ? W - x : x)); o.y = Math.max(40, Math.min(GROUND, y)); g.moved = true;
      rebuild();
    });
    var up = function (e) { var g = pv.drag; if (!g || g.id !== e.pointerId) return; pv.drag = null; if (g.moved) buildFields(); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }

  // --- save, test, leave ---
  function save(quiet) {
    var d = E.normMap(cur.def).def, i = find(d.id), isNew = i < 0;
    if (isNew) list.push(d); else list[i] = d;
    saveAll(); stamp(d.id, isNew); E.registerMap(d);
    normInPlace(cur.def); cur.saved = JSON.stringify(d);
    if (isNew && HK.added) HK.added(d.id);
    rebuild();
    if (!quiet) HK.toast('💾 Đã lưu "' + d.name + '" – có trong danh sách môn khi tạo trận (dấu ✏️)');
  }
  // the working copy is let go: the saved version is the one played again (a new one never saved is forgotten)
  function dropWorking() {
    var i = find(cur.def.id);
    if (i >= 0) E.registerMap(list[i]); else E.unregisterMap(cur.def.id);
    cur = null; pv.live = false; pv.bots = null;
  }
  function leave() { dropWorking(); buildList(); HK.show('customs'); }
  function back() {
    if (tour) { closeTour(); return; }
    if (!dirty()) { leave(); return; }
    HK.dialog('💾 Lưu thay đổi?', 'Môn "' + cur.def.name + '" có thay đổi chưa lưu.', [['Ở lại', 'stay'], ['Bỏ thay đổi', 'drop', 'red'], ['💾 Lưu', 'save', 'green']], 'stay').then(function (v) {
      if (v === 'save') { save(true); leave(); } else if (v === 'drop') leave();
    });
  }
  function test() {
    // (the sport as it is now, saved or not: played under its own id; leaving the editor puts the saved one back)
    E.registerMap(cur.def);
    HK.startTest(cur.def.id);
  }

  // ---------- the guided tour (the first time, and with ❓) ----------
  var TOUR = [
    { el: null, text: '👋 <b>Trang tự tạo môn</b><br>Ở đây bạn làm môn của riêng mình: sân, khung thành / rổ, quả bóng, người, đồ vật trên sân, vật phẩm… Xem nhanh mấy bước nhé!' },
    { el: '#edCv', text: '🖼️ <b>Hình xem trước</b> – mọi thay đổi hiện ngay ở đây. Chạm vào một đồ vật trên hình để sửa nó, kéo để dời chỗ.' },
    { el: '#edLive', text: '🤖 Bấm để <b>xem 2 bot đá thử</b> ngay trên hình, xem bóng nảy, người nhảy ra sao.' },
    { el: '#edTabs', text: '📑 <b>Các mục</b>: 📋 Chung (tên, cách ghi điểm) · 🏟️ Sân (màu trời, mặt sân) · 🥅 Khung thành / rổ / cột · ⚽ Bóng · 🏃 Người · 🧱 Đồ vật · 🎁 Vật phẩm. Chạm để chuyển mục.' },
    { el: '#edFields', text: '🎚️ Mỗi dòng là <b>một thứ chỉnh được</b>. Dòng chữ nhỏ <b>ⓘ</b> bên dưới nói nó làm gì. Nút <b>↺</b> đưa dòng đó về như môn gốc.' },
    { el: '[data-sec="objs"]', text: '🧱 <b>Đồ vật</b>: thêm thanh ngang, tường, dốc, cột tròn, nấm nảy, bục… đặt chỗ nào cũng được, cho đứng yên / lên xuống / qua lại / xoay tròn.' },
    { el: '#edTest', text: '▶ <b>Chơi thử</b>: đá luôn với bot trên môn này (xong bấm 🛠️ Sửa tiếp để quay lại đây).' },
    { el: '#edSave', text: '💾 <b>Lưu</b>: môn mới sẽ có trong danh sách môn ở màn tạo trận (dấu ✏️) – chơi được ở mọi chế độ, cả online.' },
    { el: '#edHelp', text: '❓ Quên thì bấm vào đây để <b>xem lại hướng dẫn</b> này bất cứ lúc nào. Chúc bạn sáng tạo vui!' }
  ];
  var tour = null;
  function startTour() { tour = { i: 0 }; $('tour').classList.remove('hidden'); showStep(); }
  function closeTour() {
    if (!tour) return;
    tour = null; $('tour').classList.add('hidden');
    Meta.D.edTour = 1; Meta.save();
  }
  function showStep() {
    var s = TOUR[tour.i], hole = $('tourHole'), box = $('tourBox');
    $('tourText').innerHTML = s.text;
    $('tourStep').textContent = (tour.i + 1) + '/' + TOUR.length;
    $('tourNext').textContent = tour.i + 1 < TOUR.length ? 'Tiếp ›' : 'Xong ✔';
    $('tourBack').disabled = tour.i === 0;
    var t = s.el ? document.querySelector(s.el) : null, vw = window.innerWidth, vh = window.innerHeight;
    if (t && t.scrollIntoView && s.el === '[data-sec="objs"]') t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    var r = t ? t.getBoundingClientRect() : null;
    if (r && r.width > 0) {
      var p = 6;
      hole.style.display = 'block';
      hole.style.left = (r.left - p) + 'px'; hole.style.top = (r.top - p) + 'px'; hole.style.width = (r.width + 2 * p) + 'px'; hole.style.height = (r.height + 2 * p) + 'px';
    } else {
      hole.style.display = 'block'; hole.style.left = (vw / 2) + 'px'; hole.style.top = (vh / 2) + 'px'; hole.style.width = '0px'; hole.style.height = '0px';
    }
    // the bubble beside the target: below or above it, or on its left / right, wherever there is room
    box.style.left = '0px'; box.style.top = '0px';
    var bw = box.offsetWidth, bh = box.offsetHeight, x, y;
    if (!r || r.width <= 0) { x = (vw - bw) / 2; y = (vh - bh) / 2; }
    else if (vh - r.bottom > bh + 16) { x = r.left + r.width / 2 - bw / 2; y = r.bottom + 12; }
    else if (r.top > bh + 16) { x = r.left + r.width / 2 - bw / 2; y = r.top - bh - 12; }
    else if (vw - r.right > bw + 16) { x = r.right + 12; y = r.top + r.height / 2 - bh / 2; }
    else if (r.left > bw + 16) { x = r.left - bw - 12; y = r.top + r.height / 2 - bh / 2; }
    else { x = (vw - bw) / 2; y = vh - bh - 10; }
    box.style.left = Math.max(8, Math.min(vw - bw - 8, x)) + 'px'; box.style.top = Math.max(8, Math.min(vh - bh - 8, y)) + 'px';
  }
  function wireTour() {
    $('tourNext').addEventListener('click', function () { click(); if (!tour) return; if (++tour.i >= TOUR.length) closeTour(); else showStep(); });
    $('tourBack').addEventListener('click', function () { click(); if (tour && tour.i > 0) { tour.i--; showStep(); } });
    $('tourSkip').addEventListener('click', function () { click(); closeTour(); });
    window.addEventListener('resize', function () { if (tour) showStep(); });
  }

  // ---------- wiring ----------
  function init(hooks) {
    HK = hooks;
    $('cuNew').addEventListener('click', function () { click(); createNew(); });
    $('cuImport').addEventListener('click', function () { click(); importCode(); });
    $('edBack').addEventListener('click', function () { click(); back(); });
    $('edSave').addEventListener('click', function () { click(); save(false); });
    $('edTest').addEventListener('click', function () { click(); test(); });
    $('edHelp').addEventListener('click', function () { click(); startTour(); });
    $('edLive').addEventListener('click', function () {
      click(); pv.live = !pv.live;
      if (pv.live) startLive(); else { pv.bots = null; pv.w = previewWorld(cur.def); }
      buildEditor();
    });
    wirePicture(); wireTour();
    // (v4.6.1) the list's search, filter and order
    $('cuFind').addEventListener('input', function () { find_ = $('cuFind').value; buildList(); });
    $('cuFrom').addEventListener('change', function () { click(); view.from = $('cuFrom').value; Meta.store('customView', view); buildList(); });
    $('cuSort').addEventListener('change', function () { click(); view.sort = $('cuSort').value; Meta.store('customView', view); buildList(); });
  }
  window.BGEditor = {
    init: init,
    ids: function () { return list.map(function (d) { return d.id; }); },
    defs: function () { return list.slice(); },
    open: openList,
    showCode: showCode, // (the history: a custom sport's code as it was in a match)
    back: back,
    // back from a test match: the editor as it was (or the list when nothing was being edited)
    backFromTest: function () { if (cur) { HK.show('editor'); buildEditor(); rebuild(); startLoop(); } else openList(); },
    // a test match is over: the saved version of the sport being edited is the one the game plays again
    restore: function () { if (cur) { var i = find(cur.def.id); if (i >= 0) E.registerMap(list[i]); else E.unregisterMap(cur.def.id); } },
    tourOn: function () { return !!tour; },
    // (v4.6.1) a match is over (not a test): one more match for each custom sport played in it
    played: function (ids) {
      var any = false;
      (ids || []).forEach(function (id) { var i = find(id); if (i >= 0) { info(list[i]).plays++; any = true; } });
      if (any) saveMeta();
    },
    tourClose: closeTour,
    // (v4.8) reload custom sports / meta / list view after cross-device sync
    reload: function (refreshScreen) {
      var oldIds = list.map(function (d) { return d.id; });
      var raw = Meta.load(KEY, []), seen = {};
      var next = (Array.isArray(raw) ? raw : []).map(function (d) { return E.normMap(d).def; })
        .filter(function (d) { if (seen[d.id]) return false; seen[d.id] = 1; return true; });
      oldIds.forEach(function (id) { if (!seen[id]) E.unregisterMap(id); });
      list = next;
      list.forEach(function (d) { E.registerMap(d); });
      var m = Meta.load(MKEY, {});
      meta = m && typeof m === 'object' && !Array.isArray(m) ? m : {};
      var v = Meta.load('customView', {});
      view = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
      if (refreshScreen) buildList();
    },
    // (for the tests)
    _state: function () { return cur; }, _preview: function () { return pv; }, _refresh: function () { if (cur) { rebuild(); buildEditor(); } }, _list: function () { return list; }, _meta: function () { return meta; }, _drawScene: drawScene
  };
})();
