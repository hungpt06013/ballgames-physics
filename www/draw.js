/* Ballgames Physics – canvas drawing: arenas, crowd, players (faces & cosmetics), balls, power-ups. */
(function () {
  'use strict';
  var E = window.BGP;
  var W = E.W, GROUND = E.GROUND, COM_H = E.COM_H;
  var HIP_Y = COM_H - E.HIP_H, SH_Y = COM_H - E.SHOULDER_H, HEAD_Y = COM_H - 158;
  var SKIN = '#f8e2c0', INK = '#1d1d1f', TAU = Math.PI * 2, BURNT_SKIN = '#4a3b31';
  var skin = SKIN; // skin colour of the player being drawn
  var FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  // ---------- helpers ----------
  function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function outlined(c, path, width, inner, color) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = INK; c.lineWidth = width; c.stroke(path);
    c.strokeStyle = color; c.lineWidth = inner; c.stroke(path);
  }
  function hash(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function textOutlined(c, txt, x, y, size, fill, stroke) {
    c.font = '900 ' + size + 'px ' + FONT;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = Math.max(3, size * 0.22); c.strokeStyle = stroke; c.strokeText(txt, x, y);
    c.fillStyle = fill; c.fillText(txt, x, y);
  }
  function emoji(c, txt, x, y, size) {
    c.font = size + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x, y);
  }
  function star(c, x, y, r) {
    c.beginPath();
    for (var k = 0; k < 10; k++) { var a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath();
  }

  // ---------- background ----------
  var CROWD_COLS = ['#ef5b5b', '#3fb4ea', '#f5a524', '#4cc36b', '#a66bea', '#f37ac1', '#f2d33a', '#ffffff', '#5a5f6b'];
  // the calm crowd is drawn once into an offscreen canvas; only a cheering crowd is animated per frame
  // (a few of them: the game's screen and the editor's picture of a custom sport draw different crowds at once)
  var crowdCache = [];
  function crowd(c, m, x0, x1, t, excite, mood, opts) {
    var top = GROUND - 205;
    var seed = (opts && opts.seed) ? (opts.seed % 100000) : 0;
    var cols = (opts && opts.cols) || ['#ef5b5b', '#3fb4ea'];
    if (excite < 0.05 && (!mood || mood.t <= 0) && typeof document !== 'undefined') {
      var k = c.getTransform ? c.getTransform().a : 1, y0 = top - 30, h = GROUND - y0;
      var key = m.id + '|' + (m.dark ? 1 : 0) + '|' + seed + '|' + cols[0] + '|' + cols[1] + '|' + Math.round(x0) + '|' + Math.round(x1) + '|' + k.toFixed(3), hit = null;
      for (var q = 0; q < crowdCache.length; q++) if (crowdCache[q].key === key) { hit = crowdCache[q]; crowdCache.splice(q, 1); break; }
      if (!hit) {
        hit = crowdCache.length >= 3 ? crowdCache.pop() : { key: '', cv: document.createElement('canvas') };
        var cv = hit.cv;
        cv.width = Math.ceil((x1 - x0) * k); cv.height = Math.ceil(h * k);
        var cc = cv.getContext('2d');
        cc.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
        cc.clearRect(x0, y0, x1 - x0, h);
        crowdDraw(cc, m, x0, x1, 0, 0, null, opts);
        hit.key = key;
      }
      crowdCache.unshift(hit);
      c.drawImage(hit.cv, x0, y0, x1 - x0, h);
      return;
    }
    crowdDraw(c, m, x0, x1, t, excite, mood, opts);
  }
  function crowdDraw(c, m, x0, x1, t, excite, mood, opts) {
    var top = GROUND - 205, i, r, mid = W / 2;
    var seed = (opts && opts.seed) ? (opts.seed % 100000) : 0;
    var teamCols = (opts && opts.cols) || ['#ef5b5b', '#3fb4ea'];
    var teamRatio = 0.75 + hash(seed + 7) * 0.15;
    c.save();
    c.globalAlpha = m.dark ? 0.35 : 0.55;
    c.fillStyle = '#c9d6dc';
    c.fillRect(x0, top, x1 - x0, GROUND - top);
    for (r = 0; r < 4; r++) {
      var y = top + 22 + r * 42;
      for (var x = Math.floor(x0 / 34) * 34 + (r % 2) * 17; x < x1; x += 34) {
        i = Math.round(x / 17) * 7 + r * 131;
        var hSeed = i + seed * 31;
        if (hash(hSeed + 19) < 0.08) continue;
        var side = x < mid ? 'left' : 'right';
        var st = (mood && mood.t > 0) ? mood[side] : 'idle';
        var hop = 0;
        if (st === 'celebrate') hop = Math.abs(Math.sin(t * (10 + hash(i) * 4) + i)) * 20;
        else if (st === 'sad') hop = -3 - Math.abs(Math.sin(t * 2 + i)) * 2;
        else if (st === 'shock') hop = Math.sin(t * 14 + i) * 2;
        else if (st === 'relief') hop = Math.max(0, Math.sin(t * (5 + hash(i) * 2) + i)) * 6;
        else if (st === 'applaud') hop = Math.max(0, Math.sin(t * (7 + hash(i) * 2) + i)) * 8;
        else hop = Math.max(0, Math.sin(t * (7 + hash(i) * 3) + i)) * (2 + excite * 16);
        c.fillStyle = hash(hSeed + 5) < teamRatio
          ? (side === 'left' ? teamCols[0] : teamCols[1])
          : CROWD_COLS[Math.floor(hash(hSeed + 11) * CROWD_COLS.length)];
        rrect(c, x - 10, y - hop + 8, 20, 26, 7); c.fill();
        var skin = hash(i + 3) < 0.5 ? '#f8e2c0' : '#d9a776';
        c.fillStyle = skin;
        circle(c, x, y - hop, 9); c.fill();
        c.strokeStyle = skin; c.lineWidth = 4;
        if (st === 'celebrate') {
          line(c, x - 9, y - hop + 12, x - 15, y - hop - 14); line(c, x + 9, y - hop + 12, x + 15, y - hop - 14);
        } else if (st === 'sad') {
          line(c, x - 9, y - hop + 12, x - 12, y - hop + 24); line(c, x + 9, y - hop + 12, x + 12, y - hop + 24);
        } else if (st === 'shock') {
          line(c, x - 9, y - hop + 12, x - 11, y - hop - 2); line(c, x + 9, y - hop + 12, x + 11, y - hop - 2);
          c.fillStyle = '#333'; circle(c, x, y - hop + 3, 2.5); c.fill();
        } else if (st === 'applaud') {
          var clap = Math.abs(Math.sin(t * 14 + i)) * 6;
          line(c, x - 9, y - hop + 12, x - 2 - clap, y - hop + 8); line(c, x + 9, y - hop + 12, x + 2 + clap, y - hop + 8);
        } else if (st === 'relief') {
          line(c, x - 9, y - hop + 12, x - 13, y - hop - 6); line(c, x + 9, y - hop + 12, x + 13, y - hop - 6);
        } else if (excite > 0.3 && hash(i + 9) < 0.5) { // arms up when the crowd goes wild
          line(c, x - 9, y - hop + 12, x - 14, y - hop - 10); line(c, x + 9, y - hop + 12, x + 14, y - hop - 10);
        }
      }
    }
    c.globalAlpha = 1;
    // advertising boards / boards in front of the stands
    c.fillStyle = m.dark ? '#2a3770' : '#eaf2f5';
    c.fillRect(x0, GROUND - 34, x1 - x0, 34);
    c.fillStyle = 'rgba(0,0,0,0.08)';
    c.fillRect(x0, GROUND - 38, x1 - x0, 5);
    c.restore();
  }

  // the sky's decoration: stars and the Earth (the Moon), the sun over the sea (the beach), clouds, or nothing - a
  // custom sport chooses it, the others go with their ground
  function skyDeco(c, m, x0, x1, t) {
    var i, sd = m.skyDeco || (m.deco === 'moon' ? 'stars' : (m.deco === 'sand' ? 'beach' : 'clouds'));
    if (sd === 'none') return;
    if (sd === 'stars') {
      c.fillStyle = '#ffffff';
      for (i = 0; i < 90; i++) {
        var sx = x0 + hash(i) * (x1 - x0), sy = -60 + hash(i + 50) * (GROUND - 80);
        c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i));
        c.fillRect(sx, sy, 3, 3);
      }
      c.globalAlpha = 1;
      circle(c, 1290, 150, 58); c.fillStyle = '#3d8fe0'; c.fill(); c.lineWidth = 5; c.strokeStyle = INK; c.stroke();
      c.fillStyle = '#5cc04f';
      c.beginPath(); c.ellipse(1272, 135, 22, 15, 0.4, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(1310, 172, 18, 11, -0.3, 0, TAU); c.fill();
      return;
    }
    if (sd === 'beach') {
      circle(c, 1340, 140, 62); c.fillStyle = '#ffd23f'; c.fill(); c.lineWidth = 5; c.strokeStyle = INK; c.stroke();
      c.fillStyle = '#39b7e3'; c.fillRect(x0, GROUND - 80, x1 - x0, 80);
      c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.beginPath();
      for (var wx = x0; wx < x1; wx += 40) { c.moveTo(wx, GROUND - 60 + Math.sin(wx * 0.05 + t * 2) * 3); c.lineTo(wx + 22, GROUND - 60 + Math.sin(wx * 0.05 + t * 2 + 1) * 3); }
      c.stroke();
    }
    c.fillStyle = m.dark ? '#2a3770' : '#ffffff';
    for (i = 0; i < 7; i++) {
      var span = (x1 - x0) + 400;
      var cx = x0 - 200 + ((hash(i + 3) * span + t * (6 + i * 2)) % span);
      var cy = 70 + hash(i + 9) * 250, s = 0.7 + hash(i + 17) * 0.7;
      c.beginPath();
      c.arc(cx, cy, 34 * s, 0, TAU); c.arc(cx + 40 * s, cy - 14 * s, 42 * s, 0, TAU);
      c.arc(cx + 86 * s, cy, 32 * s, 0, TAU); c.rect(cx, cy, 86 * s, 32 * s);
      c.fill();
    }
  }

  function ground(c, m, x0, x1, bottom) {
    var h = bottom - GROUND, i, x;
    c.fillStyle = m.ground; c.fillRect(x0, GROUND, x1 - x0, h);
    c.fillStyle = m.ground2;
    switch (m.deco) {
      case 'grass':
        for (x = Math.floor(x0 / 160) * 160; x < x1; x += 160) c.fillRect(x, GROUND, 80, h);
        break;
      case 'wood':
        c.fillRect(x0, GROUND, x1 - x0, 14);
        c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 3;
        for (i = 1; i < 6; i++) line(c, x0, GROUND + i * 30, x1, GROUND + i * 30);
        for (i = 0; i < 6; i++) for (x = Math.floor(x0 / 260) * 260 + (i % 2) * 130; x < x1; x += 260) line(c, x, GROUND + i * 30, x, GROUND + i * 30 + 30);
        break;
      case 'yard':
        c.fillStyle = 'rgba(255,255,255,0.75)';
        for (x = 160; x <= W - 160; x += 160) c.fillRect(x - 3, GROUND, 6, 26);
        break;
      case 'sand':
        for (i = 0; i < 70; i++) c.fillRect(x0 + hash(i + 70) * (x1 - x0), GROUND + 12 + hash(i + 140) * (h - 20), 6, 4);
        break;
      case 'moon':
        for (i = 0; i < 9; i++) {
          c.beginPath(); c.ellipse(x0 + hash(i + 200) * (x1 - x0), GROUND + 25 + hash(i + 220) * 70, 30 + hash(i) * 40, 9 + hash(i + 1) * 8, 0, 0, TAU); c.fill();
        }
        break;
      case 'ice':
        c.strokeStyle = 'rgba(120,170,200,0.35)'; c.lineWidth = 3;
        for (i = 0; i < 16; i++) { var ix = x0 + hash(i + 300) * (x1 - x0), iy = GROUND + 15 + hash(i + 330) * 80; line(c, ix, iy, ix + 70, iy + 8); }
        c.fillStyle = '#e06a6a'; c.fillRect(W / 2 - 4, GROUND, 8, h);
        break;
      case 'dirt':
        for (i = 0; i < 40; i++) { circle(c, x0 + hash(i + 400) * (x1 - x0), GROUND + 14 + hash(i + 440) * (h - 20), 3 + hash(i) * 5); c.fill(); }
        break;
    }
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(x0, GROUND, x1 - x0, 5);
  }

  function background(c, m, x0, x1, bottom, t, excite, crowdMood, crowdOpts) {
    skyDeco(c, m, x0, x1, t);
    if (m.crowd) crowd(c, m, x0, x1, t, excite || 0, crowdMood, crowdOpts);
    ground(c, m, x0, x1, bottom);
  }

  // ---------- arena structures ----------
  function drawGoal(c, A, side, col) {
    var D = A.goalD, top = A.goalTop;
    c.save();
    if (side === 1) { c.translate(W, 0); c.scale(-1, 1); }
    var p = new Path2D();
    p.moveTo(6, GROUND); p.lineTo(6, top - 19); p.lineTo(D, top); p.lineTo(D, GROUND);
    c.fillStyle = 'rgba(255,255,255,0.88)'; c.fill(p);
    c.save(); c.clip(p);
    c.strokeStyle = '#a8b8c4'; c.lineWidth = 2; c.beginPath();
    for (var x = 6; x < D; x += 13) { c.moveTo(x, top - 22); c.lineTo(x, GROUND); }
    for (var y = top - 22; y < GROUND; y += 13) { c.moveTo(6, y); c.lineTo(D, y); }
    c.stroke(); c.restore();
    outlined(c, p, 14, 8, col);
    // goal line: the ball has to cross it completely
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(D - 4, GROUND + 2, 8, 34);
    c.restore();
  }
  // (v4.4) the net of each hoop moves: a ball inside stretches it and pushes its strings aside, and when the ball has
  // gone through it swings for a moment (netSt: per side, the world time the ball was last inside and how deep)
  var netSt = [{ t: -9, k: 0 }, { t: -9, k: 0 }], NET_H = 64, NET_ROWS = 3;
  function netShape(A, side, balls, t) {
    var bx = A.boardX, rf = A.rimFront, ry = A.rimY, st = netSt[side], R = A.P.ballR, k = 0, i;
    if (!(t >= st.t)) { st.t = -9; st.k = 0; } // (time went back: a new round, a replay)
    for (i = 0; balls && i < balls.length; i++) {
      var b = balls[i], lx = side ? W - b.x : b.x;
      if (lx > bx && lx < rf + R * 0.3 && b.y > ry - R * 0.6 && b.y < ry + NET_H + R) {
        k = Math.max(k, Math.min(1, (b.y - (ry - R * 0.6)) / (NET_H * 0.7)) * Math.min(1, Math.abs(b.vy) / 400 + 0.3));
      }
    }
    if (k > 0) { st.t = t; st.k = Math.max(k, st.k * 0.9); }
    var age = t - st.t, wob = age >= 0 && age < 1.5 ? st.k * Math.exp(-age * 4.5) * Math.cos(age * 21) : 0;
    return { k: k, wob: wob };
  }
  function netPoint(A, side, i, n, f, sh, balls, out) {
    var bx = A.boardX, rf = A.rimFront, ry = A.rimY, R = A.P.ballR;
    var tx = bx + 10 + (rf - bx - 10) * i / n, bxx = bx + 24 + (rf - bx - 40) * i / n;
    var x = tx + (bxx - tx) * f, y = ry + NET_H * f, mid = (bx + rf) / 2;
    // stretched down and swinging (the bottom most), pushed aside by a ball
    y += f * (18 * sh.k + 10 * Math.abs(sh.wob));
    x += f * f * 9 * sh.wob * (i / n - 0.5) * 2 + f * 6 * sh.wob;
    for (var j = 0; f > 0 && balls && j < balls.length; j++) {
      var b = balls[j], lx = side ? W - b.x : b.x, dx = x - lx, dy = y - b.y, d = Math.sqrt(dx * dx + dy * dy), r = R + 5;
      if (d < r && d > 1e-6) { x += dx / d * (r - d) * 0.9; y += dy / d * (r - d) * 0.9; }
      else if (d <= 1e-6) x += x < mid ? -r : r;
    }
    out[0] = x; out[1] = y;
  }
  var npA = [0, 0], npB = [0, 0];
  function netLine(path, A, side, i0, i1, n, sh, balls) {
    for (var r = 0; r <= NET_ROWS; r++) {
      var f = r / NET_ROWS;
      netPoint(A, side, i0 + (i1 - i0) * f, n, f, sh, balls, npA);
      if (r === 0) path.moveTo(npA[0], npA[1]); else path.lineTo(npA[0], npA[1]);
    }
  }
  function drawHoop(c, A, side, layer, col, balls, t) {
    var bx = A.boardX, rf = A.rimFront, ry = A.rimY;
    c.save();
    if (side === 1) { c.translate(W, 0); c.scale(-1, 1); }
    if (layer === 'back') {
      // (v4.4) the far line: a basket from beyond it is worth 2 points (at the middle of the court: one line for both
      // hoops) - painted on the floor and standing up from it, with "+2 ▶" by it on the side a shot into this hoop
      // counts 2 from (the arrow points to the hoop)
      if (A.farX > 0) {
        var fx = Math.min(A.farX, W / 2);
        if (side === 0 || fx < W / 2 - 1) {
          c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(fx - 4, GROUND + 2, 8, 34);
          c.save(); c.globalAlpha = 0.75; c.setLineDash([14, 10]); c.lineCap = 'round';
          c.strokeStyle = INK; c.lineWidth = 8; line(c, fx, GROUND - 175, fx, GROUND);
          c.strokeStyle = '#ffffff'; c.lineWidth = 4; line(c, fx, GROUND - 175, fx, GROUND); c.restore();
        }
        c.save(); c.translate(fx + 44, GROUND - 160); if (side === 1) c.scale(-1, 1);
        rrect(c, -36, -17, 72, 34, 17); c.fillStyle = 'rgba(255,255,255,0.88)'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
        c.fillStyle = INK; c.font = '900 22px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(side === 1 ? '+2 ▶' : '◀ +2', 0, 1); c.restore();
      }
      var p = new Path2D(); p.moveTo(bx - 55, GROUND); p.lineTo(bx - 55, ry + 70); p.lineTo(bx, ry + 40);
      outlined(c, p, 15, 9, col);
      rrect(c, bx - 8, ry - 165, 16, 220, 4); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
    } else {
      var net = new Path2D(), n = 5, i, sh = netShape(A, side, balls, t || 0);
      for (i = 0; i <= n; i++) {
        netLine(net, A, side, i, i, n, sh, balls);
        if (i < n) { netLine(net, A, side, i, i + 1, n, sh, balls); netLine(net, A, side, i + 1, i, n, sh, balls); }
      }
      outlined(c, net, 5.5, 2.5, '#ffffff');
      var rim = new Path2D(); rim.moveTo(bx, ry); rim.lineTo(rf + 3, ry);
      outlined(c, rim, 13, 7, col);
    }
    c.restore();
  }
  function drawPosts(c, A, side, col) {
    var x = A.postX, by = A.barY;
    c.save();
    if (side === 1) { c.translate(W, 0); c.scale(-1, 1); }
    var p = new Path2D();
    p.moveTo(x, GROUND); p.lineTo(x, by);
    p.moveTo(x - 22, by - 330); p.lineTo(x - 22, by); p.lineTo(x + 22, by); p.lineTo(x + 22, by - 330);
    outlined(c, p, 14, 8, col);
    c.restore();
  }
  function drawNet(c, A) {
    var x = W / 2, top = A.netTop;
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x - 9, top, 18, GROUND - top);
    c.strokeStyle = 'rgba(40,40,40,0.55)'; c.lineWidth = 2; c.beginPath();
    for (var y = top; y < GROUND; y += 12) { c.moveTo(x - 9, y); c.lineTo(x + 9, y); }
    c.moveTo(x - 9, top); c.lineTo(x - 9, GROUND); c.moveTo(x + 9, top); c.lineTo(x + 9, GROUND);
    c.stroke();
    var p = new Path2D(); p.moveTo(x, GROUND); p.lineTo(x, top - 6);
    outlined(c, p, 9, 4, '#d8d8d8');
    rrect(c, x - 13, top - 6, 26, 12, 4); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
  }
  function drawMidline(c) {
    var x = W / 2;
    // cones mark the line nobody may cross
    for (var k = 0; k < 2; k++) {
      var cx = x + (k ? 26 : -26);
      c.beginPath(); c.moveTo(cx - 14, GROUND); c.lineTo(cx, GROUND - 40); c.lineTo(cx + 14, GROUND); c.closePath();
      c.fillStyle = '#f2d33a'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      c.fillStyle = '#ffffff'; c.fillRect(cx - 7, GROUND - 24, 14, 6);
    }
    c.save(); c.globalAlpha = 0.5; c.setLineDash([18, 14]); c.strokeStyle = '#ffffff'; c.lineWidth = 4;
    line(c, x, GROUND - 200, x, GROUND); c.restore();
  }
  // (balls, t: the balls and the world time - the nets of the hoops move with the ball)
  function structures(c, A, layer, colorOf, balls, t) {
    if (A.noGoal) return;
    switch (A.type) {
      case 'goal': if (layer === 'back') { drawGoal(c, A, 0, colorOf(0)); drawGoal(c, A, 1, colorOf(1)); } break;
      case 'hoop': drawHoop(c, A, 0, layer, colorOf(0), balls, t); drawHoop(c, A, 1, layer, colorOf(1), balls, t); break;
      case 'posts': if (layer === 'back') { drawPosts(c, A, 0, colorOf(0)); drawPosts(c, A, 1, colorOf(1)); } break;
      case 'volley': if (layer === 'back') drawNet(c, A); break;
      case 'bomb': if (layer === 'back') drawMidline(c); break;
    }
  }
  // the objects of a custom sport: bars (walls, slopes, platforms) and round posts in their colour; a bouncy one (it
  // sends the ball off faster than it came) has white rings; one players go through is see-through. sel: the one being
  // edited (the editor), outlined in yellow
  function shade(hex, k) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var f = function (v) { return Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); };
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }
  function objects(c, A, t, sel) {
    if (!A.objs || !A.objs.length) return;
    for (var i = 0; i < A.objs.length; i++) {
      var q = A.objs[i], s = q.s, o = q.o, r = s.r, round = o.k === 'round';
      c.save();
      if (!o.pl) c.globalAlpha = 0.72;
      c.lineCap = 'round';
      if (sel === o) { c.strokeStyle = '#ffd23f'; c.lineWidth = 2 * r + 16; line(c, s.x1, s.y1, s.x2 + 0.01, s.y2); }
      c.strokeStyle = INK; c.lineWidth = 2 * r + 7; line(c, s.x1, s.y1, s.x2 + 0.01, s.y2);
      c.strokeStyle = o.col; c.lineWidth = 2 * r; line(c, s.x1, s.y1, s.x2 + 0.01, s.y2);
      // a light edge on top
      c.strokeStyle = shade(o.col, 0.35); c.lineWidth = Math.max(2, r * 0.45);
      if (round) { c.beginPath(); c.arc(s.x1, s.y1, r * 0.62, Math.PI * 1.1, Math.PI * 1.6); c.stroke(); }
      else { var dx = s.x2 - s.x1, dy = s.y2 - s.y1, l = Math.sqrt(dx * dx + dy * dy) || 1, ox = dy / l * r * 0.45, oy = -dx / l * r * 0.45; if (oy > 0) { ox = -ox; oy = -oy; } line(c, s.x1 + ox, s.y1 + oy, s.x2 + ox + 0.01, s.y2 + oy); }
      if (o.e >= 1) { // bouncy: rings
        c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = Math.max(2, r * 0.18);
        if (round) { for (var k = 1; k <= 2; k++) { c.beginPath(); c.arc(s.x1, s.y1, r * k / 3, 0, TAU); c.stroke(); } }
        else { c.setLineDash([Math.max(4, r * 0.6), Math.max(4, r * 0.6)]); line(c, s.x1, s.y1, s.x2 + 0.01, s.y2); c.setLineDash([]); }
      }
      if (o.pb && o.pl) { // (v4.3.1) players bounce off it: a yellow zigzag spring along it
        var zx = s.x2 - s.x1, zy = s.y2 - s.y1, zl = Math.sqrt(zx * zx + zy * zy), zn = Math.max(2, Math.round(zl / 22)), za = Math.max(3, r * 0.45), k2;
        c.strokeStyle = '#ffd23f'; c.lineWidth = Math.max(2.5, r * 0.16); c.lineJoin = 'round'; c.beginPath();
        if (round || zl < 1) { for (k2 = 0; k2 <= 16; k2++) { var an = k2 / 16 * TAU, rz = r * (k2 % 2 ? 0.55 : 0.8); c.lineTo(s.x1 + Math.cos(an) * rz, s.y1 + Math.sin(an) * rz); } }
        else { var ux = zx / zl, uy = zy / zl; for (k2 = 0; k2 <= zn; k2++) { var f2 = k2 / zn, sg = k2 % 2 ? za : -za; c.lineTo(s.x1 + zx * f2 - uy * sg, s.y1 + zy * f2 + ux * sg); } }
        c.stroke();
      }
      if (o.mv !== 'none') { c.fillStyle = INK; circle(c, s.cx, s.cy, Math.min(5, r * 0.5)); c.fill(); }
      c.restore();
    }
    void t;
  }
  // power-ups on the pitch, drawn the same in a match and in the editor's bot preview (v4.3.1):
  // 🧲 magnet: faint pull lines from the ball to its holder, a magnet over him (under the players)
  function magnet(c, w) {
    if (!(w.fx.magnetT > 0) || w.fx.magnetId < 0) return;
    var mp = w.players[w.fx.magnetId];
    c.save(); c.setLineDash([10, 10]); c.strokeStyle = 'rgba(239,91,91,0.6)'; c.lineWidth = 4; line(c, mp.x, mp.y - 40, w.ball.x, w.ball.y); c.restore();
    c.fillStyle = INK; emoji(c, '🧲', mp.x, mp.y - 150 * mp.sc, 34);
  }
  // 🍄 over a player made big (over everything)
  function bigMarks(c, w) {
    for (var i = 0; i < 4; i++) {
      var p = w.players[i];
      if (p.active && w.fx.big[i] > 0) { c.fillStyle = INK; emoji(c, '🍄', p.x, p.y - 170 * p.sc, 30); }
    }
  }
  // the power-ups a side has now, as icons (🔥 🛡️ ❄️)
  function powerIcons(w, t) { return (w.fx.kick[t] > 0 ? '🔥' : '') + (w.fx.shield[t] > 0 ? '🛡️' : '') + (w.fx.freeze[t] > 0 ? '❄️' : ''); }
  function shields(c, w, t) {
    var A = w.arena;
    for (var k = 0; k < 2; k++) {
      var s = A.shield[k];
      if (!s || !(w.fx.shield[k] > 0)) continue;
      var tl = w.fx.shield[k];
      c.save();
      c.globalAlpha = tl < 1.5 && Math.floor(t * 10) % 2 ? 0.25 : 0.55;
      c.lineCap = 'round';
      c.strokeStyle = '#7fe3ff'; c.lineWidth = s.r * 2 + 10; line(c, s.x1, s.y1, s.x2, s.y2);
      c.strokeStyle = '#ffffff'; c.lineWidth = 4; line(c, s.x1, s.y1, s.x2, s.y2);
      c.restore();
    }
  }

  // ---------- players ----------
  function leg(c, x, y, ang) {
    c.save(); c.translate(x, y); c.rotate(-ang);
    var L = 64;
    c.lineCap = 'round';
    c.strokeStyle = INK; c.lineWidth = 15; line(c, 0, 0, 0, L - 2);
    c.strokeStyle = skin; c.lineWidth = 9; line(c, 0, 0, 0, L - 16);
    c.strokeStyle = '#ffffff'; line(c, 0, L - 17, 0, L - 5);
    c.fillStyle = INK; c.beginPath(); c.ellipse(5, L + 1, 12.5, 7.5, 0, 0, TAU); c.fill();
    c.restore();
  }
  // (v4.6) a leg bent at the knee: hip at (x, y), the foot where a straight leg has it - the knee goes forward
  function bentLeg(c, x, y) {
    var T = 28, S = 34, ay = HIP_Y + T + S, d = Math.max(4, ay - y);
    var a = (T * T - S * S + d * d) / (2 * d), h = Math.sqrt(Math.max(0, T * T - a * a)), kx = x + h, ky = y + a;
    var sx = kx + (x - kx) * 0.45, sy = ky + (ay - ky) * 0.45; // where the sock starts on the shin
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = INK; c.lineWidth = 15; c.beginPath(); c.moveTo(x, y); c.lineTo(kx, ky); c.lineTo(x, ay); c.stroke();
    c.strokeStyle = skin; c.lineWidth = 9; c.beginPath(); c.moveTo(x, y); c.lineTo(kx, ky); c.lineTo(sx, sy); c.stroke();
    c.strokeStyle = '#ffffff'; c.beginPath(); c.moveTo(sx, sy); c.lineTo(x, ay - 3); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.ellipse(x + 5, ay + 3, 12.5, 7.5, 0, 0, TAU); c.fill();
    c.restore();
  }
  // how far down on bent knees he is drawn (0-1): as the physics has it, but springing back up over CROUCH_UP s
  // rather than in one frame when the button is pressed
  var CROUCH_UP = 0.09;
  function crouchShown(p) {
    var v = p.crouch > 0 ? p.crouch : 0, was = p._crV || 0;
    if (v <= 0 && was <= 0) return 0;
    var now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    var dt = Math.max(0, Math.min(0.1, now - (p._crT || now)));
    if (v < was) v = Math.max(v, was - dt / CROUCH_UP);
    p._crV = v; p._crT = now;
    return v;
  }
  function arm(c, x, y, ang, col, len) {
    len = len || 44;
    c.save(); c.translate(x, y); c.rotate(-ang);
    c.lineCap = 'round';
    c.strokeStyle = INK; c.lineWidth = 13; line(c, 0, 0, 0, len);
    c.strokeStyle = skin; c.lineWidth = 7; line(c, 0, 2, 0, len);
    if (col) { c.strokeStyle = col; c.lineWidth = 8; line(c, 0, 0, 0, 11); }
    c.restore();
  }
  // (v4.4) an arm that hits the ball (basketball): as long and thick as the arm of the physics, with an open hand
  function bigArm(c, x, y, ang, col) {
    var L = 54;
    c.save(); c.translate(x, y); c.rotate(-ang);
    c.lineCap = 'round';
    c.strokeStyle = INK; c.lineWidth = 17; line(c, 0, 0, 0, L - 6);
    c.strokeStyle = skin; c.lineWidth = 10; line(c, 0, 2, 0, L - 6);
    if (col) { c.strokeStyle = col; c.lineWidth = 11; line(c, 0, 0, 0, 13); }
    circle(c, 0, L - 2, 11); c.fillStyle = skin; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    c.strokeStyle = INK; c.lineWidth = 2; // fingers
    line(c, -4, L + 3, -5, L + 8); line(c, 0, L + 5, 0, L + 10); line(c, 4, L + 3, 5, L + 8);
    c.restore();
  }
  function hairPath(c, kind, hx, hy, r, color) {
    c.fillStyle = color; c.strokeStyle = INK; c.lineWidth = 2;
    switch (kind) {
      case 'bald': return;
      case 'afro':
        circle(c, hx - 4, hy - 6, r + 9); c.fill(); return; // drawn behind the head
      case 'long':
        c.beginPath(); c.arc(hx - 1, hy - 2, r + 2, Math.PI * 0.85, Math.PI * 2.04); c.lineTo(hx - 8, hy - 4); c.lineTo(hx - r - 6, hy + 26); c.lineTo(hx - r - 2, hy + 6); c.closePath(); c.fill(); return;
      case 'spiky':
        c.beginPath(); c.moveTo(hx - r, hy - 2);
        for (var k = 0; k <= 5; k++) { var a = Math.PI * (1.0 + k * 0.2); c.lineTo(hx + Math.cos(a) * (r + 12), hy + Math.sin(a) * (r + 12)); c.lineTo(hx + Math.cos(a + 0.1) * (r - 2), hy + Math.sin(a + 0.1) * (r - 2)); }
        c.closePath(); c.fill(); return;
      case 'pony':
        c.beginPath(); c.arc(hx - 1, hy - 2, r + 1, Math.PI * 0.9, Math.PI * 2.04); c.closePath(); c.fill();
        c.beginPath(); c.ellipse(hx - r - 8, hy + 2, 7, 15, 0.4, 0, TAU); c.fill(); return;
      case 'mohawk':
        c.fillStyle = '#e8463c';
        c.beginPath(); c.moveTo(hx - 14, hy - 12);
        for (k = 0; k < 5; k++) { var px = hx - 14 + k * 7; c.lineTo(px + 3, hy - r - 14); c.lineTo(px + 7, hy - r + 2); }
        c.closePath(); c.fill(); return;
      case 'curly': // a ring of little curls over the top
        capHair(c, hx, hy, r);
        for (k = 0; k < 8; k++) { var ca = Math.PI * (0.88 + k * 0.155); circle(c, hx - 1 + Math.cos(ca) * (r + 1), hy - 2 + Math.sin(ca) * (r + 1), 6.5); c.fill(); }
        return;
      case 'pigtails': // tied up on both sides, with a ribbon each
        capHair(c, hx, hy, r);
        c.beginPath(); c.ellipse(hx - r - 7, hy - 4, 6, 13, 0.7, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(hx + r - 4, hy - r + 1, 5, 11, -0.9, 0, TAU); c.fill();
        c.fillStyle = '#f37ac1'; circle(c, hx - r - 1, hy - 10, 3.5); c.fill(); circle(c, hx + r - 9, hy - r + 6, 3.2); c.fill(); return;
      case 'bangs': // a long fringe swept over the forehead
        c.beginPath(); c.arc(hx - 1, hy - 2, r + 2, Math.PI * 0.85, Math.PI * 1.98);
        c.quadraticCurveTo(hx + r + 6, hy + 8, hx + 17, hy + 3); c.quadraticCurveTo(hx + 6, hy - 8, hx - r - 2, hy + 14); c.closePath(); c.fill(); return;
      case 'bun': // a round bun on top
        capHair(c, hx, hy, r);
        circle(c, hx - 5, hy - r - 7, 9); c.fill(); return;
      case 'rainbow': // the short cut in seven colours
        var rc = ['#ef5b5b', '#f5a524', '#f2d33a', '#4cc36b', '#3fb4ea', '#5b6ee8', '#a66bea'];
        c.save(); capHair(c, hx, hy, r, true); c.clip();
        for (k = 0; k < 7; k++) { c.fillStyle = rc[k]; c.fillRect(hx - r - 4, hy - r - 4 + k * 4, 2 * r + 8, 4.5); }
        c.restore(); return;
      default:
        capHair(c, hx, hy, r);
    }
  }
  // the short cut every style starts from (pathOnly: just its outline, e.g. to clip to)
  function capHair(c, hx, hy, r, pathOnly) {
    c.beginPath(); c.arc(hx - 1, hy - 2, r + 1, Math.PI * 0.9, Math.PI * 2.04); c.closePath();
    if (!pathOnly) c.fill();
  }
  function hat(c, kind, hx, hy, r, col) {
    c.lineWidth = 3; c.strokeStyle = INK; c.lineJoin = 'round';
    switch (kind) {
      case 'cap':
        c.beginPath(); c.arc(hx, hy - 3, r + 1, Math.PI * 1.02, Math.PI * 1.98); c.closePath();
        c.fillStyle = col.dark; c.fill(); c.stroke();
        rrect(c, hx + 8, hy - 8, 20, 6, 3); c.fill(); c.stroke(); break;
      case 'party':
        c.beginPath(); c.moveTo(hx - 13, hy - r + 4); c.lineTo(hx + 2, hy - r - 34); c.lineTo(hx + 15, hy - r + 4); c.closePath();
        c.fillStyle = '#a66bea'; c.fill(); c.stroke();
        c.fillStyle = '#f2d33a'; circle(c, hx + 2, hy - r - 36, 6); c.fill(); c.stroke(); break;
      case 'headphones':
        c.strokeStyle = INK; c.lineWidth = 7; c.beginPath(); c.arc(hx, hy, r + 3, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
        c.strokeStyle = '#ef5b5b'; c.lineWidth = 3; c.stroke();
        c.fillStyle = '#ef5b5b'; rrect(c, hx - 9, hy - 10, 14, 20, 6); c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); break;
      case 'chef':
        c.fillStyle = '#ffffff';
        rrect(c, hx - 15, hy - r - 6, 30, 14, 3); c.fill(); c.stroke();
        c.beginPath(); c.arc(hx - 9, hy - r - 14, 11, 0, TAU); c.arc(hx + 9, hy - r - 14, 11, 0, TAU); c.arc(hx, hy - r - 22, 12, 0, TAU); c.fill();
        c.stroke(); break;
      case 'cowboy':
        c.fillStyle = '#9a6332';
        c.beginPath(); c.ellipse(hx, hy - r + 4, r + 16, 6, 0, 0, TAU); c.fill(); c.stroke();
        rrect(c, hx - 12, hy - r - 18, 24, 22, 7); c.fill(); c.stroke();
        c.fillStyle = col.main; c.fillRect(hx - 12, hy - r - 2, 24, 4); break;
      case 'santa':
        c.beginPath(); c.moveTo(hx - 18, hy - r + 6); c.quadraticCurveTo(hx + 4, hy - r - 40, hx - 30, hy - r - 10); c.lineTo(hx + 18, hy - r + 6); c.closePath();
        c.fillStyle = '#e8463c'; c.fill(); c.stroke();
        c.fillStyle = '#ffffff'; rrect(c, hx - 20, hy - r + 1, 40, 9, 4); c.fill(); c.stroke();
        circle(c, hx - 30, hy - r - 10, 6); c.fill(); c.stroke(); break;
      case 'viking':
        c.beginPath(); c.arc(hx, hy - 2, r + 2, Math.PI, TAU); c.closePath(); c.fillStyle = '#9aa3ad'; c.fill(); c.stroke();
        c.fillStyle = '#f4ecd6';
        c.beginPath(); c.moveTo(hx - 16, hy - 12); c.quadraticCurveTo(hx - 30, hy - 26, hx - 22, hy - 44); c.quadraticCurveTo(hx - 20, hy - 26, hx - 8, hy - 18); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(hx + 16, hy - 12); c.quadraticCurveTo(hx + 30, hy - 26, hx + 22, hy - 44); c.quadraticCurveTo(hx + 20, hy - 26, hx + 8, hy - 18); c.closePath(); c.fill(); c.stroke(); break;
      case 'halo':
        c.strokeStyle = '#ffd23f'; c.lineWidth = 5; c.beginPath(); c.ellipse(hx, hy - r - 12, 16, 5, 0, 0, TAU); c.stroke(); break;
      case 'crown':
        c.beginPath(); c.moveTo(hx - 15, hy - r + 2); c.lineTo(hx - 15, hy - r - 14); c.lineTo(hx - 8, hy - r - 6); c.lineTo(hx, hy - r - 18);
        c.lineTo(hx + 8, hy - r - 6); c.lineTo(hx + 15, hy - r - 14); c.lineTo(hx + 15, hy - r + 2); c.closePath();
        c.fillStyle = '#ffd23f'; c.fill(); c.stroke();
        c.fillStyle = '#ef5b5b'; circle(c, hx, hy - r - 4, 3); c.fill(); break;
      case 'beanie': // knitted, in the team colour, with a folded edge and a pompom
        c.beginPath(); c.arc(hx, hy - 4, r + 1, Math.PI * 1.02, Math.PI * 1.98); c.closePath();
        c.fillStyle = col.main; c.fill(); c.stroke();
        c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2;
        for (var k = -2; k <= 2; k++) line(c, hx + k * 6, hy - 9, hx + k * 7, hy - r - 2 + Math.abs(k) * 2.5);
        c.strokeStyle = INK; c.lineWidth = 3;
        c.fillStyle = col.dark; rrect(c, hx - r - 2, hy - 11, 2 * r + 4, 8, 3); c.fill(); c.stroke();
        c.fillStyle = '#ffffff'; circle(c, hx, hy - r - 7, 6); c.fill(); c.stroke(); break;
      case 'helmet': // a yellow hard hat with a ridge and a peak
        c.beginPath(); c.arc(hx, hy - 4, r + 2, Math.PI, TAU); c.closePath();
        c.fillStyle = '#f2c230'; c.fill(); c.stroke();
        c.fillStyle = '#ffde6a'; rrect(c, hx - 3, hy - r - 6, 6, r + 2, 3); c.fill(); c.stroke();
        c.fillStyle = '#f2c230'; rrect(c, hx - r - 4, hy - 7, 2 * r + 16, 6, 3); c.fill(); c.stroke(); break;
      case 'bunny': // two long ears, pink inside
        for (k = -1; k <= 1; k += 2) {
          c.beginPath(); c.ellipse(hx + k * 8 - 2, hy - r - 16, 6.5, 18, k * 0.22, 0, TAU);
          c.fillStyle = '#ffffff'; c.fill(); c.stroke();
          c.beginPath(); c.ellipse(hx + k * 8 - 2, hy - r - 15, 3, 12, k * 0.22, 0, TAU); c.fillStyle = '#f7a8c8'; c.fill();
        }
        break;
      case 'wizard': // a tall bent cone with a star
        c.fillStyle = '#6f4bc4';
        c.beginPath(); c.ellipse(hx, hy - r + 4, r + 13, 5.5, 0, 0, TAU); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(hx - 14, hy - r + 3); c.quadraticCurveTo(hx - 4, hy - r - 26, hx - 20, hy - r - 44);
        c.quadraticCurveTo(hx + 6, hy - r - 26, hx + 14, hy - r + 3); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#ffd23f'; star(c, hx, hy - r - 12, 5.5); c.fill(); break;
      case 'pirate': // a black hat with a skull and crossbones
        c.beginPath(); c.moveTo(hx - r - 9, hy - r + 7); c.quadraticCurveTo(hx, hy - r - 36, hx + r + 9, hy - r + 7);
        c.quadraticCurveTo(hx, hy - r - 2, hx - r - 9, hy - r + 7); c.closePath();
        c.fillStyle = '#2b2b2b'; c.fill(); c.stroke();
        c.strokeStyle = '#ffffff'; c.lineWidth = 2.5; line(c, hx - 6, hy - r - 4, hx + 6, hy - r - 14); line(c, hx - 6, hy - r - 14, hx + 6, hy - r - 4);
        c.fillStyle = '#ffffff'; circle(c, hx, hy - r - 11, 4.5); c.fill(); break;
      case 'grad': // a graduation cap: a flat board and a tassel
        c.fillStyle = '#2b2b2b'; rrect(c, hx - 13, hy - r - 6, 26, 11, 3); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(hx - 25, hy - r - 7); c.lineTo(hx, hy - r - 15); c.lineTo(hx + 25, hy - r - 7); c.lineTo(hx, hy - r + 1); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = '#f2c230'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(hx, hy - r - 7); c.lineTo(hx - 16, hy - r - 3); c.lineTo(hx - 16, hy - r + 9); c.stroke();
        c.fillStyle = '#f2c230'; circle(c, hx - 16, hy - r + 10, 3); c.fill(); break;
      case 'horns': // two little red devil horns
        c.fillStyle = '#e8463c';
        for (k = -1; k <= 1; k += 2) {
          c.beginPath(); c.moveTo(hx + k * 13 - 1, hy - r + 7); c.quadraticCurveTo(hx + k * 19, hy - r - 4, hx + k * 14, hy - r - 20);
          c.quadraticCurveTo(hx + k * 8, hy - r - 6, hx + k * 2 - 1, hy - r + 3); c.closePath(); c.fill(); c.stroke();
        }
        break;
      case 'tophat': // a magician's tall black hat, with a band in the team colour
        c.fillStyle = '#2b2b2b';
        c.beginPath(); c.ellipse(hx, hy - r + 3, r + 9, 5, 0, 0, TAU); c.fill(); c.stroke();
        rrect(c, hx - 13, hy - r - 30, 26, 32, 3); c.fill(); c.stroke();
        c.fillStyle = col.main; c.fillRect(hx - 11.5, hy - r - 7, 23, 6); break;
    }
  }
  function face(c, kind, hx, hy) {
    var ex = hx + 10, ey = hy - 1, mx = hx + 11, my = hy + 9;
    c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 2.5; c.lineCap = 'round';
    switch (kind) {
      case 'happy':
        c.beginPath(); c.arc(ex, ey + 2, 4, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
        c.beginPath(); c.arc(mx - 1, my - 3, 6, Math.PI * 0.1, Math.PI * 0.9); c.closePath(); c.fill(); break;
      case 'sad':
        circle(c, ex, ey, 2.6); c.fill();
        c.beginPath(); c.arc(mx, my + 5, 5, Math.PI * 1.2, Math.PI * 1.8); c.stroke();
        c.fillStyle = '#7fd3ff'; c.beginPath(); c.ellipse(ex + 2, ey + 7, 2, 3.5, 0, 0, TAU); c.fill(); break;
      case 'dizzy':
        line(c, ex - 3, ey - 3, ex + 3, ey + 3); line(c, ex - 3, ey + 3, ex + 3, ey - 3);
        c.beginPath(); c.moveTo(mx - 5, my); c.quadraticCurveTo(mx - 2, my - 3, mx, my); c.quadraticCurveTo(mx + 2, my + 3, mx + 5, my); c.stroke(); break;
      case 'effort':
        circle(c, ex, ey, 2.6); c.fill();
        line(c, ex - 4, ey - 6, ex + 3, ey - 4);
        circle(c, mx, my, 3.4); c.fill(); break;
      case 'cold':
        circle(c, ex, ey, 2.6); c.fill();
        c.beginPath(); c.moveTo(mx - 5, my); for (var k = 0; k < 4; k++) c.lineTo(mx - 3 + k * 2.6, my + (k % 2 ? -2 : 2)); c.stroke(); break;
      default:
        circle(c, ex, ey, 2.6); c.fill();
        line(c, mx - 3, my, mx + 3, my);
    }
  }
  function shirtPattern(c, kind, col, num, x, y, w, h) {
    c.save(); rrect(c, x, y, w, h, 11); c.clip();
    switch (kind) {
      case 'stripes': c.fillStyle = 'rgba(255,255,255,0.75)'; for (var k = x + 4; k < x + w; k += 10) c.fillRect(k, y, 5, h); break;
      case 'hoops': c.fillStyle = col.dark; for (k = y + 6; k < y + h; k += 12) c.fillRect(x, k, w, 6); break;
      case 'stars': c.fillStyle = '#ffd23f'; star(c, x + w / 2, y + 18, 7); c.fill(); star(c, x + 8, y + 36, 4); c.fill(); star(c, x + w - 8, y + 42, 4); c.fill(); break;
      case 'flame':
        c.fillStyle = '#ffb02e'; c.beginPath(); c.moveTo(x, y + h);
        for (k = 0; k <= 6; k++) c.lineTo(x + k * w / 6, y + h - (k % 2 ? 26 : 12));
        c.lineTo(x + w, y + h); c.closePath(); c.fill(); break;
      case 'number': textOutlined(c, String(num), x + w / 2, y + h / 2 - 2, 22, '#ffffff', col.dark); break;
      case 'checker': // squares in the darker team colour
        c.fillStyle = col.dark;
        for (var cy = 0; cy * 8 < h; cy++) for (var cx = 0; cx * 8 < w; cx++) if ((cx + cy) % 2) c.fillRect(x + cx * 8, y + cy * 8, 8, 8);
        break;
      case 'cow': // white patches with dark spots (the team colour still shows between them)
        c.fillStyle = '#ffffff';
        c.beginPath(); c.ellipse(x + 8, y + 14, 10, 8, 0.4, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(x + w - 6, y + 34, 9, 11, -0.3, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(x + 10, y + h - 10, 9, 7, 0.2, 0, TAU); c.fill();
        c.fillStyle = INK; circle(c, x + 7, y + 14, 3); c.fill(); circle(c, x + w - 7, y + 36, 3.5); c.fill(); circle(c, x + w / 2 + 2, y + 22, 2.5); c.fill(); break;
      case 'heart': // one big heart
        var hx0 = x + w / 2, hy0 = y + 20;
        c.beginPath(); c.moveTo(hx0, hy0 + 15); c.bezierCurveTo(hx0 - 16, hy0 + 4, hx0 - 11, hy0 - 9, hx0, hy0 - 2);
        c.bezierCurveTo(hx0 + 11, hy0 - 9, hx0 + 16, hy0 + 4, hx0, hy0 + 15); c.closePath();
        c.fillStyle = '#ff5c8a'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#ffffff'; c.stroke(); break;
      case 'bolt': // a yellow lightning bolt across
        c.beginPath(); c.moveTo(x + w * 0.62, y + 2); c.lineTo(x + w * 0.2, y + h * 0.52); c.lineTo(x + w * 0.5, y + h * 0.5);
        c.lineTo(x + w * 0.3, y + h - 2); c.lineTo(x + w * 0.85, y + h * 0.4); c.lineTo(x + w * 0.55, y + h * 0.42); c.lineTo(x + w * 0.85, y + 2); c.closePath();
        c.fillStyle = '#ffd23f'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke(); break;
      case 'galaxy': // a starry swirl over the team colour
        var gg = c.createRadialGradient(x + w / 2, y + h * 0.45, 2, x + w / 2, y + h * 0.45, h * 0.6);
        gg.addColorStop(0, 'rgba(255,170,240,0.85)'); gg.addColorStop(0.35, 'rgba(110,60,200,0.75)'); gg.addColorStop(1, 'rgba(25,20,70,0.25)');
        c.fillStyle = gg; c.fillRect(x, y, w, h);
        c.fillStyle = '#ffffff';
        for (k = 0; k < 9; k++) { circle(c, x + 3 + hash(k * 3 + 1) * (w - 6), y + 4 + hash(k * 3 + 2) * (h - 8), k % 3 ? 1.2 : 2); c.fill(); }
        break;
      case 'diamond': // argyle diamonds and a gem
        c.fillStyle = col.dark;
        for (k = 0; k < 3; k++) { var dyy = y + 10 + k * 20; c.beginPath(); c.moveTo(x + w / 2, dyy - 10); c.lineTo(x + w / 2 + 9, dyy); c.lineTo(x + w / 2, dyy + 10); c.lineTo(x + w / 2 - 9, dyy); c.closePath(); c.fill(); }
        c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.2; line(c, x, y, x + w, y + h); line(c, x + w, y, x, y + h);
        c.beginPath(); c.moveTo(x + w / 2 - 7, y + 26); c.lineTo(x + w / 2 + 7, y + 26); c.lineTo(x + w / 2 + 10, y + 30); c.lineTo(x + w / 2, y + 42); c.lineTo(x + w / 2 - 10, y + 30); c.closePath();
        c.fillStyle = '#9ff0ff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke();
        c.fillStyle = '#ffffff'; c.fillRect(x + w / 2 - 4, y + 28, 3, 3); break;
      default: c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(x + w / 2 - 3, y + 11, 6, 22);
    }
    c.restore();
  }

  // look: { col:{main,dark}, hat, hair, shirt, num, face, frozen, armT, mapId, hairCol }
  function player(c, p, look) {
    var col = look.col, at = look.armT || 0, mid = look.mapId;
    // (v4.5) the score effects of the ball skins: a player turned into a snowman, or gilded
    if (look.snowman) { snowman(c, p, look); return; }
    if (look.gold) col = GOLD_COL;
    else if (look.wood) col = WOOD_COL; // (v4.7: turned to wood)
    skin = look.gold ? GOLD_SKIN : (look.wood ? WOOD_SKIN : (look.burnt ? BURNT_SKIN : SKIN));
    c.save();
    c.translate(p.x, p.y); c.rotate(p.a); c.scale(p.f * p.sc, p.sc);
    // back arm (v4.4: a player who swings the arms - basketball - has both of them where the physics has them, the
    // legs still)
    var hands = !!p.arm;
    // (v4.6) tired from standing still (soccer): down on bent knees - all of him but the feet CROUCH_D px lower
    var cd = hands ? 0 : crouchShown(p) * E.CROUCH_D;
    if (cd > 0.5) {
      bentLeg(c, -3, HIP_Y + cd);
      if (p.crouch > 0) bentLeg(c, 3, HIP_Y + cd); else leg(c, 3, HIP_Y + cd, p.leg);
      c.translate(0, cd);
      arm(c, -3, SH_Y + 6, -0.35 + at * 3.0, col.dark);
    } else {
      cd = 0;
      if (hands) bigArm(c, -3, SH_Y + 6, p.leg - 0.22, col.dark); else arm(c, -3, SH_Y + 6, -0.35 + at * 3.0, col.dark);
      leg(c, -3, HIP_Y, 0.03);
      leg(c, 3, HIP_Y, hands ? E.LEG_REST : p.leg);
    }
    // torso
    var tx = -15, ty = SH_Y - 3, tw = 30, th = HIP_Y - SH_Y + 6;
    rrect(c, tx, ty, tw, th, 11); c.fillStyle = col.main; c.fill(); c.lineWidth = 3.5; c.strokeStyle = INK; c.stroke();
    shirtPattern(c, look.shirt, col, look.num, tx, ty, tw, th);
    if (look.wood) { c.save(); rrect(c, tx, ty, tw, th, 11); c.clip(); woodGrain(c, tx, ty, tw, th); c.restore(); }
    rrect(c, -16, HIP_Y - 7, 32, 20, 6); c.fillStyle = look.shorts || col.dark; c.fill(); c.stroke(); // (2 vs 2: the team's shorts)
    // head
    // what the sport puts on the head: a helmet (American football), a headband (basketball), a cap (beach volleyball),
    // a space helmet (the Moon) - look.gear, or from the sport's id for older callers
    var gk = look.gear || (mid === 'football' ? 'helmet' : (mid === 'basket' ? 'band' : (mid === 'volley' ? 'cap' : (mid === 'moon' ? 'space' : 'none'))));
    var hx = 3, hy = HEAD_Y, r = 19, gear = gk === 'helmet';
    var hairKind = look.hair || 'default';
    if (!gear && hairKind === 'afro') hairPath(c, 'afro', hx, hy, r, look.hairCol);
    circle(c, hx, hy, r); c.fillStyle = skin; c.fill(); c.lineWidth = 3.5; c.strokeStyle = INK; c.stroke();
    if (look.wood) { c.save(); circle(c, hx, hy, r - 1.5); c.clip(); woodGrain(c, hx - r, hy - r, 2 * r, 2 * r); c.restore(); }
    if (gear) {
      c.beginPath(); c.arc(hx - 1, hy - 1, r + 3, Math.PI * 0.62, Math.PI * 2.08); c.closePath();
      c.fillStyle = col.main; c.fill(); c.lineWidth = 3.5; c.strokeStyle = INK; c.stroke();
      c.strokeStyle = '#9aa0a6'; c.lineWidth = 3; c.beginPath();
      c.moveTo(hx + 12, hy - 4); c.lineTo(hx + 25, hy - 4); c.moveTo(hx + 12, hy + 5); c.lineTo(hx + 24, hy + 5); c.moveTo(hx + 24, hy - 6); c.lineTo(hx + 24, hy + 8);
      c.stroke();
    } else {
      if (hairKind !== 'afro') hairPath(c, hairKind, hx, hy, r, look.hairCol);
      var h = look.hat && look.hat !== 'none' ? look.hat : null;
      if (!h && gk === 'band') {
        c.save(); circle(c, hx, hy, r - 1.5); c.clip();
        c.fillStyle = '#ffffff'; c.fillRect(hx - r, hy - 12, 2 * r, 9);
        c.restore();
        c.strokeStyle = INK; c.lineWidth = 2; c.strokeRect(hx - r + 1, hy - 12, 2 * r - 2, 9);
      } else if (!h && gk === 'cap') h = 'cap';
      if (h) hat(c, h, hx, hy, r, col);
    }
    face(c, look.face, hx, hy);
    if (look.googly !== undefined) googly(c, hx, hy, look.googly);
    if (look.gold) { // a shine across the gilded body
      var gs = (look.goldT || 0) * 140 % 220 - 110;
      c.save(); c.globalAlpha = 0.55; c.strokeStyle = '#fffbe0'; c.lineWidth = 7; line(c, gs - 20, HEAD_Y - 30, gs + 20, COM_H); c.restore();
    }
    if (gk === 'space') {
      circle(c, hx, hy, r + 9); c.fillStyle = 'rgba(190,225,255,0.28)'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#ffffff'; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 3; c.beginPath(); c.arc(hx, hy, r + 3, Math.PI * 1.15, Math.PI * 1.45); c.stroke();
    }
    if (hands) bigArm(c, 3, SH_Y + 6, p.leg, col.main); else arm(c, 3, SH_Y + 6, 0.3 + at * 2.75, col.main);
    if (look.frozen) {
      c.globalAlpha = 0.45; rrect(c, -28, HEAD_Y - 30, 56, COM_H - HEAD_Y + 40, 16); c.fillStyle = '#bfefff'; c.fill(); c.globalAlpha = 1;
      c.strokeStyle = '#ffffff'; c.lineWidth = 2;
      for (var k = 0; k < 4; k++) { var sx = -14 + k * 9, sy = -20 + (k % 2) * 40; line(c, sx - 5, sy, sx + 5, sy); line(c, sx, sy - 5, sx, sy + 5); }
    }
    c.restore();
    skin = SKIN;
  }

  // ---------- (v4.5) the score effects of the ball skins ----------
  var GOLD_COL = { main: '#f4c430', dark: '#b8860b' }, GOLD_SKIN = '#f7d354';
  var WOOD_COL = { main: '#c48a52', dark: '#8a5a2e' }, WOOD_SKIN = '#dcae7a';
  // (v4.7) the grain of the wood over a part of a player turned to wood (in the box x, y, w, h; clipped by the caller)
  function woodGrain(c, x, y, w, h) {
    c.strokeStyle = 'rgba(105,58,22,0.5)'; c.lineWidth = 1.6; c.lineCap = 'round';
    for (var k = 1; k < 5; k++) {
      var gy = y + h * k / 5; c.beginPath(); c.moveTo(x - 2, gy);
      c.bezierCurveTo(x + w * 0.3, gy - 4 * Math.sin(k * 1.7), x + w * 0.6, gy + 4 * Math.cos(k * 1.3), x + w + 2, gy + (k % 2 ? 2 : -2)); c.stroke();
    }
    c.fillStyle = 'rgba(105,58,22,0.55)'; c.beginPath(); c.ellipse(x + w * 0.66, y + h * 0.42, w * 0.09, h * 0.05, 0.2, 0, TAU); c.fill();
  }
  // big googly eyes over the face (t: their wobble)
  function googly(c, hx, hy, t) {
    for (var k = 0; k < 2; k++) {
      var ex = hx + 2 + k * 13, ey = hy - 4 - k, r = 8.5 - k * 1.5;
      circle(c, ex, ey, r); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
      var a = t * (9 + k * 3) + k * 2, d = r * 0.45;
      circle(c, ex + Math.cos(a) * d, ey + Math.abs(Math.sin(a)) * d, r * 0.48); c.fillStyle = INK; c.fill();
    }
  }
  // a snowman where the player stands (his shirt colour as the scarf, his number's colour as the hat)
  function snowman(c, p, look) {
    var sc = p.sc, x = p.x, y = GROUND, col = look.col, k = Math.min(1, (look.snowT || 1) * 2.5);
    c.save(); c.translate(x, y); c.scale(sc * k, sc * k);
    c.fillStyle = '#ffffff'; c.strokeStyle = INK; c.lineWidth = 3.5;
    circle(c, 0, -34, 36); c.fill(); c.stroke();
    circle(c, 0, -94, 27); c.fill(); c.stroke();
    circle(c, 0, -139, 20); c.fill(); c.stroke();
    c.fillStyle = INK; circle(c, 0, -100, 3.5); c.fill(); circle(c, 0, -84, 3.5); c.fill(); circle(c, 0, -40, 3.5); c.fill();
    var f = p.f;
    circle(c, -6 * f + 5 * f, -144, 2.6); c.fill(); circle(c, 6 * f + 5 * f, -144, 2.6); c.fill();
    c.fillStyle = '#f28c28'; c.beginPath(); c.moveTo(4 * f, -138); c.lineTo(24 * f, -135); c.lineTo(4 * f, -132); c.closePath(); c.fill();
    c.fillStyle = col.main; rrect(c, -22, -122, 44, 9, 4); c.fill(); c.lineWidth = 2.5; c.stroke();
    rrect(c, 6 * f - 4, -122, 9, 26, 3); c.fill(); c.stroke();
    c.fillStyle = INK; rrect(c, -17, -158, 34, 6, 2); c.fill(); rrect(c, -11, -182, 22, 26, 3); c.fill();
    c.strokeStyle = '#6b4a2b'; c.lineWidth = 4; line(c, -25, -98, -48, -116); line(c, 25, -98, 48, -112);
    c.restore();
  }
  // the particles of the score effects (q: { kind, x, y, size, rot, col, n }, k: life left 0..1, t: clock)
  function fxPart(c, q, k, t) {
    var r = q.size, x = q.x, y = q.y, i;
    switch (q.kind) {
      case 'balloon': // a smiley balloon on its string
        c.strokeStyle = INK; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y + r * 1.15);
        c.quadraticCurveTo(x + Math.sin(t * 3 + q.rot) * 8, y + r * 1.9, x, y + r * 2.6); c.stroke();
        c.fillStyle = q.col; c.beginPath(); c.ellipse(x, y, r, r * 1.15, 0, 0, TAU); c.fill(); c.lineWidth = 2.5; c.stroke();
        c.beginPath(); c.moveTo(x - 4, y + r * 1.12); c.lineTo(x + 4, y + r * 1.12); c.lineTo(x, y + r * 1.25); c.closePath(); c.fillStyle = q.col; c.fill(); c.stroke();
        c.fillStyle = INK; circle(c, x - r * 0.33, y - r * 0.2, r * 0.11); c.fill(); circle(c, x + r * 0.33, y - r * 0.2, r * 0.11); c.fill();
        c.lineWidth = 2.2; c.beginPath(); c.arc(x, y + r * 0.05, r * 0.5, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.ellipse(x - r * 0.45, y - r * 0.55, r * 0.16, r * 0.26, -0.5, 0, TAU); c.fill();
        break;
      case 'tennis':
        c.save(); c.translate(x, y); c.rotate(q.rot);
        circle(c, 0, 0, r); c.fillStyle = '#d7f238'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
        c.strokeStyle = '#ffffff'; c.lineWidth = r * 0.16;
        c.beginPath(); c.arc(-r * 1.15, 0, r * 0.85, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(r * 1.15, 0, r * 0.85, Math.PI - 0.9, Math.PI + 0.9); c.stroke();
        c.restore(); break;
      case 'donut':
        c.save(); c.translate(x, y); c.rotate(q.rot);
        circle(c, 0, 0, r); c.fillStyle = '#d99a54'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
        c.beginPath(); for (i = 0; i <= 12; i++) { var a = i / 12 * TAU, rr = r * (0.86 + 0.08 * Math.sin(i * 2.3)); c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
        c.closePath(); c.fillStyle = q.col; c.fill();
        circle(c, 0, 0, r * 0.32); c.fillStyle = '#d99a54'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
        var sp = ['#ffffff', '#5bc0eb', '#f9e04b', '#9bc53d'];
        c.lineWidth = 2.2; for (i = 0; i < 7; i++) { var b = i * 0.9 + 0.4, d = r * (0.5 + (i % 3) * 0.12); c.strokeStyle = sp[i % 4]; line(c, Math.cos(b) * d, Math.sin(b) * d, Math.cos(b) * d + 3, Math.sin(b) * d + 1.5); }
        c.restore(); break;
      case 'seed': // a black watermelon seed
        c.save(); c.translate(x, y); c.rotate(q.rot);
        c.fillStyle = '#1b1b1b'; c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * 0.75, 0, 0, r * 0.75); c.quadraticCurveTo(-r * 0.75, 0, 0, -r); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(-r * 0.15, -r * 0.2, r * 0.1, r * 0.28, 0.2, 0, TAU); c.fill();
        c.restore(); break;
      case 'chunk': // a piece of melon rind / flesh
        c.save(); c.translate(x, y); c.rotate(q.rot);
        c.fillStyle = q.col; c.beginPath(); c.moveTo(-r, r * 0.5); c.lineTo(r, r * 0.5); c.lineTo(0, -r); c.closePath(); c.fill();
        c.fillStyle = '#3d9a3f'; c.fillRect(-r, r * 0.5, 2 * r, r * 0.35);
        c.restore(); break;
      case 'drop': // juice
        c.fillStyle = q.col; c.beginPath(); c.ellipse(x, y, r * 0.8, r * (q.vy > 0 ? 1.25 : 0.95), 0, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.45)'; circle(c, x - r * 0.25, y - r * 0.35, r * 0.22); c.fill();
        break;
      case 'puddle':
        c.fillStyle = q.col; c.beginPath(); c.ellipse(x, y, r * Math.min(1, (1 - k) * 4 + 0.2), r * 0.2, 0, 0, TAU); c.fill();
        break;
      case 'flake': // (a pale blue edge: it shows on a light sky too)
        c.save(); c.translate(x, y); c.rotate(q.rot); c.lineCap = 'round';
        for (var pass = 0; pass < 2; pass++) {
          c.strokeStyle = pass ? '#ffffff' : 'rgba(120,160,190,0.8)'; c.lineWidth = Math.max(1.5, r * 0.2) + (pass ? 0 : 2.5);
          for (i = 0; i < 3; i++) { c.rotate(Math.PI / 3); line(c, -r, 0, r, 0); line(c, r * 0.55, 0, r * 0.8, r * 0.25); line(c, r * 0.55, 0, r * 0.8, -r * 0.25); line(c, -r * 0.55, 0, -r * 0.8, r * 0.25); line(c, -r * 0.55, 0, -r * 0.8, -r * 0.25); }
        }
        c.restore(); break;
      case 'shine': // a sparkle (a four-pointed star) in its own colour
        c.save(); c.translate(x, y); c.rotate(q.rot); var s2 = r * (0.4 + 0.6 * Math.sin(k * Math.PI));
        c.fillStyle = q.col; c.beginPath(); c.moveTo(0, -s2); c.quadraticCurveTo(0, 0, s2, 0); c.quadraticCurveTo(0, 0, 0, s2); c.quadraticCurveTo(0, 0, -s2, 0); c.quadraticCurveTo(0, 0, 0, -s2); c.fill();
        c.restore(); break;
      case 'star':
        star(c, x, y, r); c.fillStyle = q.col; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,0.8)'; c.stroke();
        break;
      case 'streak': // a falling star with its tail
        var vl = Math.sqrt(q.vx * q.vx + q.vy * q.vy) || 1, tx = -q.vx / vl * r * 14, ty = -q.vy / vl * r * 14;
        var g = c.createLinearGradient(x, y, x + tx, y + ty); g.addColorStop(0, 'rgba(255,250,210,0.95)'); g.addColorStop(1, 'rgba(255,250,210,0)');
        c.strokeStyle = g; c.lineWidth = r * 0.9; c.lineCap = 'round'; line(c, x, y, x + tx, y + ty);
        star(c, x, y, r * 1.5); c.fillStyle = '#fff6b0'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#e0a800'; c.stroke();
        break;
      case 'ball8': // a numbered pool ball
        var stripe = q.n > 8, bc = POOL_COLS[(q.n - 1) % 8];
        c.save(); c.translate(x, y); c.rotate(q.rot);
        circle(c, 0, 0, r); c.fillStyle = stripe ? '#ffffff' : bc; c.fill();
        if (stripe) { c.save(); circle(c, 0, 0, r); c.clip(); c.fillStyle = bc; c.fillRect(-r, -r * 0.5, 2 * r, r); c.restore(); }
        c.lineWidth = 2; c.strokeStyle = INK; circle(c, 0, 0, r); c.stroke();
        circle(c, 0, 0, r * 0.45); c.fillStyle = '#ffffff'; c.fill();
        c.fillStyle = INK; c.font = '900 ' + Math.round(r * 0.62) + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(q.n), 0, r * 0.04);
        c.restore(); break;
      case 'coin':
        c.save(); c.translate(x, y); c.scale(Math.abs(Math.cos(q.rot)) * 0.85 + 0.15, 1);
        circle(c, 0, 0, r); c.fillStyle = '#f4c430'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#a77a06'; c.stroke();
        circle(c, 0, 0, r * 0.62); c.stroke();
        c.restore(); break;
      case 'eye': // a small eye floating out of a player
        c.save(); c.translate(x, y);
        circle(c, 0, 0, r); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
        circle(c, Math.cos(q.rot) * r * 0.35, Math.sin(q.rot) * r * 0.35, r * 0.45); c.fillStyle = '#3f7fd9'; c.fill();
        circle(c, Math.cos(q.rot) * r * 0.35, Math.sin(q.rot) * r * 0.35, r * 0.2); c.fillStyle = INK; c.fill();
        c.restore(); break;
      case 'shard': // (v4.7) a piece of glass (three shapes), its edges catching the light as it turns
        var sh = SHARDS[(q.n | 0) % 3];
        c.save(); c.translate(x, y); c.rotate(q.rot);
        c.beginPath(); for (i = 0; i < sh.length; i += 2) c[i ? 'lineTo' : 'moveTo'](sh[i] * r, sh[i + 1] * r); c.closePath();
        c.fillStyle = q.col; c.fill(); c.lineJoin = 'round'; c.lineWidth = 1.5; c.strokeStyle = 'rgba(70,140,180,0.75)'; c.stroke();
        c.globalAlpha *= 0.4 + 0.6 * Math.abs(Math.sin(q.rot * 1.7)); c.strokeStyle = '#ffffff'; c.lineWidth = 2;
        line(c, sh[0] * r * 0.8, sh[1] * r * 0.8, sh[2] * r * 0.8, sh[3] * r * 0.8);
        c.restore(); break;
      case 'chip': // (v4.7) a chip of wood
        c.save(); c.translate(x, y); c.rotate(q.rot);
        c.fillStyle = q.col; c.beginPath(); c.moveTo(-r, -r * 0.3); c.lineTo(r * 0.8, -r * 0.42); c.lineTo(r, r * 0.25); c.lineTo(-r * 0.7, r * 0.38); c.closePath(); c.fill();
        c.lineWidth = 1.2; c.strokeStyle = '#6b3d16'; c.stroke(); line(c, -r * 0.6, 0, r * 0.6, -r * 0.08);
        c.restore(); break;
    }
  }
  var SHARDS = [[-0.7, -0.6, 1, -0.2, -0.1, 0.8], [-0.9, -0.2, 0.2, -0.8, 0.9, 0.4, -0.2, 0.6], [-0.5, -0.9, 0.6, -0.3, 0.3, 0.9, -0.6, 0.2]];
  var POOL_COLS = ['#f2c200', '#1d5fd1', '#d62f2f', '#6a2ea8', '#f2711c', '#1f9a4a', '#8a2b1d', '#1d1d1f'];
  // 🪩 disco: a mirror ball over the pitch, coloured beams sweeping over the stands (k: how strong, 0..1)
  function disco(c, x0, x1, t, k, crowd) {
    var cx = (x0 + x1) / 2, top = -40, by = 90, cols = ['#ff4fd8', '#4fd8ff', '#ffe14f', '#6dff6a', '#ff7a3d'];
    c.save(); c.globalAlpha = 0.33 * k;
    for (var i = 0; i < 5; i++) {
      var a = Math.PI / 2 + Math.sin(t * (1.3 + i * 0.27) + i * 1.7) * 1.1, len = 1100, wd = 0.11;
      c.fillStyle = cols[i];
      c.beginPath(); c.moveTo(cx, by); c.lineTo(cx + Math.cos(a - wd) * len, by + Math.sin(a - wd) * len); c.lineTo(cx + Math.cos(a + wd) * len, by + Math.sin(a + wd) * len); c.closePath(); c.fill();
    }
    if (crowd) { c.globalAlpha = 0.22 * k; for (i = 0; i < 9; i++) { var sx = x0 + ((i * 197 + t * 260 * (i % 2 ? 1 : -1)) % (x1 - x0) + (x1 - x0)) % (x1 - x0); circle(c, sx, GROUND - 120 + (i % 3) * 30, 60); c.fillStyle = cols[i % 5]; c.fill(); } }
    c.globalAlpha = Math.min(1, k * 1.5);
    c.strokeStyle = '#9aa0a6'; c.lineWidth = 3; line(c, cx, top, cx, by - 34);
    circle(c, cx, by, 34); c.fillStyle = '#c7cdd3'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    c.save(); circle(c, cx, by, 33); c.clip();
    for (var gx = -34; gx < 34; gx += 9) for (var gy = -34; gy < 34; gy += 9) {
      var h = hash(Math.round(gx * 7 + gy * 13 + Math.floor(t * 6) * 31));
      c.fillStyle = h > 0.8 ? '#ffffff' : (h > 0.55 ? cols[Math.floor(h * 50) % 5] : '#9aa3ad'); c.fillRect(cx + gx + 0.5, by + gy + 0.5, 8, 8);
    }
    c.restore(); c.restore();
  }
  // 🪐 the starfall's night: the sky darkened over the pitch (k: how dark, 0..1)
  function night(c, x0, x1, k) {
    var g = c.createLinearGradient(0, -200, 0, GROUND);
    g.addColorStop(0, 'rgba(10,16,52,' + (0.75 * k) + ')'); g.addColorStop(1, 'rgba(30,24,70,' + (0.35 * k) + ')');
    c.fillStyle = g; c.fillRect(x0, -400, x1 - x0, GROUND + 400);
  }
  // 👁️ eyes in the sky that follow the ball and blink (k: how open, 0..1)
  function skyEyes(c, x0, x1, t, bx, by, k) {
    var n = 4;
    for (var i = 0; i < n; i++) {
      var ex = x0 + (x1 - x0) * (i + 0.5) / n + Math.sin(t * 0.7 + i) * 30, ey = 120 + (i % 2) * 70, r = 46 - (i % 2) * 8;
      var blink = Math.max(0, Math.sin(t * 2.2 + i * 2.1)) > 0.985 ? 0.1 : 1, open = k * blink;
      c.save(); c.translate(ex, ey); c.scale(1, Math.max(0.06, open));
      c.beginPath(); c.ellipse(0, 0, r * 1.35, r, 0, 0, TAU); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
      var dx = bx - ex, dy = by - ey, dl = Math.sqrt(dx * dx + dy * dy) || 1, px = dx / dl * r * 0.5, py = dy / dl * r * 0.45;
      circle(c, px, py, r * 0.5); c.fillStyle = '#4a8f3c'; c.fill();
      circle(c, px, py, r * 0.24); c.fillStyle = INK; c.fill();
      circle(c, px - r * 0.12, py - r * 0.14, r * 0.08); c.fillStyle = '#ffffff'; c.fill();
      c.restore();
    }
  }

  // ---------- balls ----------
  function pentagon(c, x, y, r, rot) {
    c.beginPath();
    for (var k = 0; k < 5; k++) { var a = rot + k * TAU / 5 - Math.PI / 2; c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.closePath(); c.fill();
  }
  function soccerSkin(c, skin, R, t) {
    circle(c, 0, 0, R);
    switch (skin) {
      case 'smiley':
        c.fillStyle = '#ffd23f'; c.fill(); c.fillStyle = INK;
        circle(c, -R * 0.35, -R * 0.25, R * 0.12); c.fill(); circle(c, R * 0.35, -R * 0.25, R * 0.12); c.fill();
        c.lineWidth = 3; c.strokeStyle = INK; c.beginPath(); c.arc(0, R * 0.05, R * 0.55, Math.PI * 0.15, Math.PI * 0.85); c.stroke(); break;
      case 'watermelon':
        c.fillStyle = '#5cbf4a'; c.fill();
        c.save(); c.clip(); c.strokeStyle = '#2f7d2a'; c.lineWidth = 5;
        for (var k = -2; k <= 2; k++) { c.beginPath(); c.ellipse(k * R * 0.42, 0, R * 0.18, R * 1.1, 0, 0, TAU); c.stroke(); }
        c.restore(); break;
      case 'rainbow':
        var rc = ['#ef5b5b', '#f5a524', '#f2d33a', '#4cc36b', '#3fb4ea', '#a66bea'];
        for (k = 0; k < 6; k++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, k * TAU / 6, (k + 1) * TAU / 6); c.closePath(); c.fillStyle = rc[k]; c.fill(); }
        circle(c, 0, 0, R * 0.25); c.fillStyle = '#ffffff'; c.fill(); break;
      case 'fire':
        var g = c.createRadialGradient(0, 0, 2, 0, 0, R);
        g.addColorStop(0, '#fff6a0'); g.addColorStop(0.5, '#ffb02e'); g.addColorStop(1, '#e8463c');
        c.fillStyle = g; c.fill(); break;
      case 'planet':
        c.fillStyle = '#3d8fe0'; c.fill();
        c.save(); c.clip(); c.fillStyle = '#5cc04f';
        c.beginPath(); c.ellipse(-R * 0.3, -R * 0.2, R * 0.4, R * 0.25, 0.4, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(R * 0.35, R * 0.35, R * 0.3, R * 0.2, -0.3, 0, TAU); c.fill(); c.restore(); break;
      case 'gold':
        c.fillStyle = '#f2c230'; c.fill();
        c.save(); c.clip(); c.fillStyle = '#c4960f';
        pentagon(c, 0, 0, R * 0.36, 0);
        for (var q = 0; q < 5; q++) { var a = q * TAU / 5 - Math.PI / 2; pentagon(c, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98, R * 0.32, Math.PI / 5); }
        c.fillStyle = 'rgba(255,255,255,0.6)'; circle(c, -R * 0.35, -R * 0.4, R * 0.18); c.fill();
        c.restore(); break;
      case 'tennis':
        c.fillStyle = '#d6e84a'; c.fill();
        c.save(); c.clip(); c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(2, R * 0.12);
        c.beginPath(); c.arc(-R * 1.15, 0, R * 0.85, -1.1, 1.1); c.stroke();
        c.beginPath(); c.arc(R * 1.15, 0, R * 0.85, Math.PI - 1.1, Math.PI + 1.1); c.stroke();
        c.restore(); break;
      case 'orange':
        c.fillStyle = '#f5a524'; c.fill();
        c.save(); c.clip(); c.fillStyle = 'rgba(190,100,0,0.35)';
        for (k = 0; k < 14; k++) { circle(c, (hash(k) - 0.5) * 1.7 * R, (hash(k + 40) - 0.5) * 1.7 * R, R * 0.05); c.fill(); }
        c.fillStyle = 'rgba(255,255,255,0.45)'; circle(c, -R * 0.35, -R * 0.4, R * 0.2); c.fill();
        c.fillStyle = '#4cc36b'; c.beginPath(); c.ellipse(R * 0.18, -R * 0.72, R * 0.28, R * 0.13, -0.5, 0, TAU); c.fill();
        c.fillStyle = '#6b4a2b'; circle(c, 0, -R * 0.78, R * 0.08); c.fill();
        c.restore(); break;
      case 'eight':
        c.fillStyle = '#1f1f22'; c.fill();
        c.fillStyle = '#ffffff'; circle(c, R * 0.12, -R * 0.12, R * 0.45); c.fill();
        c.fillStyle = INK; c.font = '900 ' + Math.round(R * 0.62) + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('8', R * 0.12, -R * 0.08);
        c.fillStyle = 'rgba(255,255,255,0.3)'; circle(c, -R * 0.45, -R * 0.5, R * 0.14); c.fill(); break;
      case 'donut':
        c.fillStyle = '#e0a35c'; c.fill();
        c.save(); c.clip();
        c.beginPath();
        for (k = 0; k <= 24; k++) { var da = k * TAU / 24, dr = R * (0.8 + 0.07 * Math.sin(k * 2.7)); c[k ? 'lineTo' : 'moveTo'](Math.cos(da) * dr, Math.sin(da) * dr); }
        c.closePath(); c.fillStyle = '#f37ac1'; c.fill();
        var sc = ['#ffffff', '#ffd23f', '#3fb4ea', '#4cc36b'];
        c.lineWidth = Math.max(1.5, R * 0.07); c.lineCap = 'round';
        for (k = 0; k < 14; k++) { var sa = hash(k + 7) * TAU, sr = R * (0.4 + 0.33 * hash(k + 19)), sx = Math.cos(sa) * sr, sy = Math.sin(sa) * sr, so = hash(k + 3) * 3;
          c.strokeStyle = sc[k % 4]; line(c, sx - Math.cos(so) * R * 0.08, sy - Math.sin(so) * R * 0.08, sx + Math.cos(so) * R * 0.08, sy + Math.sin(so) * R * 0.08); }
        c.fillStyle = '#b97834'; circle(c, 0, 0, R * 0.3); c.fill(); c.fillStyle = '#8f5a24'; circle(c, 0, 0, R * 0.2); c.fill();
        c.restore(); break;
      case 'snow':
        var sg = c.createRadialGradient(-R * 0.3, -R * 0.3, 1, 0, 0, R);
        sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, '#bfe3f5'); c.fillStyle = sg; c.fill();
        c.strokeStyle = '#6fb6dc'; c.lineWidth = Math.max(1.5, R * 0.08); c.lineCap = 'round';
        for (k = 0; k < 3; k++) { var fa = k * Math.PI / 3; line(c, -Math.cos(fa) * R * 0.55, -Math.sin(fa) * R * 0.55, Math.cos(fa) * R * 0.55, Math.sin(fa) * R * 0.55); }
        for (k = 0; k < 6; k++) { var fb = k * Math.PI / 3, ex = Math.cos(fb) * R * 0.38, ey = Math.sin(fb) * R * 0.38;
          line(c, ex, ey, ex + Math.cos(fb + 0.7) * R * 0.15, ey + Math.sin(fb + 0.7) * R * 0.15); line(c, ex, ey, ex + Math.cos(fb - 0.7) * R * 0.15, ey + Math.sin(fb - 0.7) * R * 0.15); }
        break;
      case 'eye':
        c.fillStyle = '#ffffff'; c.fill();
        c.save(); c.clip(); c.strokeStyle = 'rgba(220,60,60,0.6)'; c.lineWidth = 1.2;
        for (k = 0; k < 6; k++) { var va = k * TAU / 6 + 0.4; c.beginPath(); c.moveTo(Math.cos(va) * R, Math.sin(va) * R);
          c.quadraticCurveTo(Math.cos(va + 0.3) * R * 0.75, Math.sin(va + 0.3) * R * 0.75, Math.cos(va) * R * 0.55, Math.sin(va) * R * 0.55); c.stroke(); }
        c.restore();
        c.fillStyle = '#3fa0e0'; circle(c, R * 0.15, 0, R * 0.45); c.fill();
        c.fillStyle = INK; circle(c, R * 0.2, 0, R * 0.22); c.fill();
        c.fillStyle = '#ffffff'; circle(c, R * 0.05, -R * 0.15, R * 0.09); c.fill(); break;
      case 'disco':
        c.fillStyle = '#9aa3ad'; c.fill();
        c.save(); c.clip();
        var tl = R * 0.32;
        for (var ty = -R; ty < R; ty += tl) for (var tx = -R; tx < R; tx += tl) {
          var lv = Math.floor(150 + 105 * hash(Math.round(tx * 7 + ty * 13)));
          c.fillStyle = 'rgb(' + lv + ',' + lv + ',' + Math.min(255, lv + 20) + ')'; c.fillRect(tx + 0.6, ty + 0.6, tl - 1.2, tl - 1.2);
        }
        c.fillStyle = 'rgba(255,255,255,0.85)'; star(c, -R * 0.4, -R * 0.42, R * 0.2); c.fill();
        c.restore(); break;
      case 'glass': // (v4.7) a crystal football: its patches frosted into the glass
        skinBase(c, 'glass', R);
        c.save(); circle(c, 0, 0, R); c.clip(); c.fillStyle = 'rgba(255,255,255,0.32)'; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = Math.max(1.2, R * 0.05);
        pentagon(c, 0, 0, R * 0.36, 0); c.stroke();
        for (q = 0; q < 5; q++) { a = q * TAU / 5 - Math.PI / 2; pentagon(c, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98, R * 0.32, Math.PI / 5); c.stroke(); }
        c.restore(); skinTop(c, 'glass', R); break;
      case 'wood': // (v4.7) turned from wood: its patches burnt in
        skinBase(c, 'wood', R);
        c.save(); circle(c, 0, 0, R); c.clip(); c.fillStyle = 'rgba(74,40,14,0.88)';
        pentagon(c, 0, 0, R * 0.36, 0);
        for (q = 0; q < 5; q++) { a = q * TAU / 5 - Math.PI / 2; pentagon(c, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98, R * 0.32, Math.PI / 5); }
        c.restore(); skinTop(c, 'wood', R); break;
      default:
        c.fillStyle = '#ffffff'; c.fill();
        c.save(); c.clip(); c.fillStyle = INK;
        pentagon(c, 0, 0, R * 0.36, 0);
        for (q = 0; q < 5; q++) { a = q * TAU / 5 - Math.PI / 2; pentagon(c, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98, R * 0.32, Math.PI / 5); }
        c.restore();
    }
    void t;
  }
  // ---------- (v4.7) the skins on every sport's ball ----------
  // The skin's own colours and pattern (skinBase), the sport's marks over it in the skin's colour for them (SKIN_MARK:
  // the basketball's seams, the volleyball's panels, the beach ball's wedges and cap, the American football's laces,
  // the bomb's cap and fuse) and over those what makes the skin itself (skinTop: a face, the 8, the eye...). The
  // football keeps its own drawings (soccerSkin): the gold and the crystal ones with their patches, the tennis ball
  // with its curves.
  var SKIN_MARK = { smiley: '#a87400', watermelon: '#1d4f1a', rainbow: INK, fire: '#9a2a10', planet: '#ffffff', gold: '#a77a06', tennis: '#ffffff',
    orange: '#a8560c', eight: '#d8d8d8', donut: '#8f5a24', snow: '#5aa7d0', eye: '#c94a4a', disco: INK, glass: '#ffffff', wood: '#4a2a10' };
  var RAINBOW6 = ['#ef5b5b', '#f5a524', '#f2d33a', '#4cc36b', '#3fb4ea', '#a66bea'];
  // (it fills the circle of radius R round 0, 0 and keeps its patterns in it)
  function skinBase(c, skin, R) {
    var k, g;
    circle(c, 0, 0, R);
    switch (skin) {
      case 'smiley': c.fillStyle = '#ffd23f'; c.fill(); break;
      case 'watermelon':
        c.fillStyle = '#5cbf4a'; c.fill();
        c.save(); c.clip(); c.strokeStyle = '#2f7d2a'; c.lineWidth = R * 0.21;
        for (k = -2; k <= 2; k++) { c.beginPath(); c.ellipse(k * R * 0.42, 0, R * 0.18, R * 1.1, 0, 0, TAU); c.stroke(); }
        c.restore(); break;
      case 'rainbow':
        for (k = 0; k < 6; k++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, k * TAU / 6, (k + 1) * TAU / 6); c.closePath(); c.fillStyle = RAINBOW6[k]; c.fill(); }
        circle(c, 0, 0, R * 0.25); c.fillStyle = '#ffffff'; c.fill(); break;
      case 'fire':
        g = c.createRadialGradient(0, 0, 2, 0, 0, R);
        g.addColorStop(0, '#fff6a0'); g.addColorStop(0.5, '#ffb02e'); g.addColorStop(1, '#e8463c');
        c.fillStyle = g; c.fill(); break;
      case 'planet':
        c.fillStyle = '#3d8fe0'; c.fill();
        c.save(); c.clip(); c.fillStyle = '#5cc04f';
        c.beginPath(); c.ellipse(-R * 0.3, -R * 0.2, R * 0.4, R * 0.25, 0.4, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(R * 0.35, R * 0.35, R * 0.3, R * 0.2, -0.3, 0, TAU); c.fill(); c.restore(); break;
      case 'gold': // (polished: bright in the middle, deeper gold to the edge - an orange it is not)
        g = c.createRadialGradient(-R * 0.2, -R * 0.25, R * 0.1, 0, 0, R);
        g.addColorStop(0, '#ffe680'); g.addColorStop(0.6, '#f2c230'); g.addColorStop(1, '#c9930c');
        c.fillStyle = g; c.fill(); break;
      case 'tennis': c.fillStyle = '#d6e84a'; c.fill(); break;
      case 'orange':
        c.fillStyle = '#f5a524'; c.fill();
        c.save(); c.clip(); c.fillStyle = 'rgba(190,100,0,0.35)';
        for (k = 0; k < 14; k++) { circle(c, (hash(k) - 0.5) * 1.7 * R, (hash(k + 40) - 0.5) * 1.7 * R, R * 0.05); c.fill(); }
        c.restore(); break;
      case 'eight': c.fillStyle = '#1f1f22'; c.fill(); break;
      case 'donut':
        c.fillStyle = '#e0a35c'; c.fill();
        c.save(); c.clip(); c.beginPath();
        for (k = 0; k <= 24; k++) { var da = k * TAU / 24, dr = R * (0.8 + 0.07 * Math.sin(k * 2.7)); c[k ? 'lineTo' : 'moveTo'](Math.cos(da) * dr, Math.sin(da) * dr); }
        c.closePath(); c.fillStyle = '#f37ac1'; c.fill();
        var sc = ['#ffffff', '#ffd23f', '#3fb4ea', '#4cc36b'];
        c.lineWidth = Math.max(1.5, R * 0.07); c.lineCap = 'round';
        for (k = 0; k < 14; k++) { var sa = hash(k + 7) * TAU, sr = R * (0.4 + 0.33 * hash(k + 19)), sx = Math.cos(sa) * sr, sy = Math.sin(sa) * sr, so = hash(k + 3) * 3;
          c.strokeStyle = sc[k % 4]; line(c, sx - Math.cos(so) * R * 0.08, sy - Math.sin(so) * R * 0.08, sx + Math.cos(so) * R * 0.08, sy + Math.sin(so) * R * 0.08); }
        c.restore(); break;
      case 'snow':
        g = c.createRadialGradient(-R * 0.3, -R * 0.3, 1, 0, 0, R);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#bfe3f5'); c.fillStyle = g; c.fill(); break;
      case 'eye':
        c.fillStyle = '#ffffff'; c.fill();
        c.save(); c.clip(); c.strokeStyle = 'rgba(220,60,60,0.6)'; c.lineWidth = Math.max(1.2, R * 0.05);
        for (k = 0; k < 6; k++) { var va = k * TAU / 6 + 0.4; c.beginPath(); c.moveTo(Math.cos(va) * R, Math.sin(va) * R);
          c.quadraticCurveTo(Math.cos(va + 0.3) * R * 0.75, Math.sin(va + 0.3) * R * 0.75, Math.cos(va) * R * 0.55, Math.sin(va) * R * 0.55); c.stroke(); }
        c.restore(); break;
      case 'disco':
        c.fillStyle = '#9aa3ad'; c.fill();
        c.save(); c.clip();
        var tl = R * 0.32;
        for (var ty = -R; ty < R; ty += tl) for (var tx = -R; tx < R; tx += tl) {
          var lv = Math.floor(150 + 105 * hash(Math.round(tx * 7 + ty * 13)));
          c.fillStyle = 'rgb(' + lv + ',' + lv + ',' + Math.min(255, lv + 20) + ')'; c.fillRect(tx + 0.6, ty + 0.6, tl - 1.2, tl - 1.2);
        }
        c.restore(); break;
      case 'glass': // see-through, as a marble: the pitch shows through it, darker toward the edge
        g = c.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R);
        g.addColorStop(0, 'rgba(235,250,255,0.3)'); g.addColorStop(0.65, 'rgba(160,220,245,0.42)'); g.addColorStop(1, 'rgba(60,140,185,0.8)');
        c.fillStyle = g; c.fill();
        c.save(); c.clip(); c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = R * 0.09; c.lineCap = 'round'; // (a light caught inside, low on the far side)
        c.beginPath(); c.arc(0, 0, R * 0.74, 0.35, 1.3); c.stroke();
        c.restore(); break;
      case 'wood': // the grain of the wood round a knot
        c.fillStyle = '#c98d55'; c.fill();
        c.save(); c.clip(); c.strokeStyle = 'rgba(112,62,24,0.6)'; c.lineWidth = Math.max(1.2, R * 0.06); c.lineCap = 'round';
        for (k = -3; k <= 3; k++) {
          var gy = k * R * 0.3; c.beginPath(); c.moveTo(-R * 1.1, gy);
          c.bezierCurveTo(-R * 0.4, gy - R * 0.16 * Math.sin(k + 1), R * 0.1, gy + R * 0.2 * Math.cos(k), R * 1.1, gy + R * 0.06 * k); c.stroke();
        }
        c.fillStyle = '#c98d55'; c.beginPath(); c.ellipse(R * 0.32, R * 0.12, R * 0.24, R * 0.15, 0.25, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = '#6b3d16'; c.beginPath(); c.ellipse(R * 0.32, R * 0.12, R * 0.1, R * 0.06, 0.25, 0, TAU); c.fill();
        c.restore(); break;
      default: c.fillStyle = '#ffffff'; c.fill();
    }
  }
  // what makes the skin, over the sport's marks
  function skinTop(c, skin, R) {
    var k;
    switch (skin) {
      case 'smiley':
        c.fillStyle = INK; circle(c, -R * 0.35, -R * 0.25, R * 0.12); c.fill(); circle(c, R * 0.35, -R * 0.25, R * 0.12); c.fill();
        c.lineWidth = Math.max(2, R * 0.12); c.strokeStyle = INK; c.lineCap = 'round'; c.beginPath(); c.arc(0, R * 0.05, R * 0.55, Math.PI * 0.15, Math.PI * 0.85); c.stroke(); break;
      case 'gold': c.fillStyle = 'rgba(255,255,255,0.6)'; circle(c, -R * 0.35, -R * 0.4, R * 0.18); c.fill(); break;
      case 'orange':
        c.fillStyle = 'rgba(255,255,255,0.45)'; circle(c, -R * 0.35, -R * 0.4, R * 0.2); c.fill();
        c.fillStyle = '#4cc36b'; c.beginPath(); c.ellipse(R * 0.18, -R * 0.72, R * 0.28, R * 0.13, -0.5, 0, TAU); c.fill();
        c.fillStyle = '#6b4a2b'; circle(c, 0, -R * 0.78, R * 0.08); c.fill(); break;
      case 'eight':
        c.fillStyle = '#ffffff'; circle(c, R * 0.12, -R * 0.12, R * 0.45); c.fill();
        c.fillStyle = INK; c.font = '900 ' + Math.round(R * 0.62) + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('8', R * 0.12, -R * 0.08);
        c.fillStyle = 'rgba(255,255,255,0.3)'; circle(c, -R * 0.45, -R * 0.5, R * 0.14); c.fill(); break;
      case 'donut': c.fillStyle = '#b97834'; circle(c, 0, 0, R * 0.3); c.fill(); c.fillStyle = '#8f5a24'; circle(c, 0, 0, R * 0.2); c.fill(); break;
      case 'snow':
        c.strokeStyle = '#6fb6dc'; c.lineWidth = Math.max(1.5, R * 0.08); c.lineCap = 'round';
        for (k = 0; k < 3; k++) { var fa = k * Math.PI / 3; line(c, -Math.cos(fa) * R * 0.55, -Math.sin(fa) * R * 0.55, Math.cos(fa) * R * 0.55, Math.sin(fa) * R * 0.55); }
        for (k = 0; k < 6; k++) { var fb = k * Math.PI / 3, ex = Math.cos(fb) * R * 0.38, ey = Math.sin(fb) * R * 0.38;
          line(c, ex, ey, ex + Math.cos(fb + 0.7) * R * 0.15, ey + Math.sin(fb + 0.7) * R * 0.15); line(c, ex, ey, ex + Math.cos(fb - 0.7) * R * 0.15, ey + Math.sin(fb - 0.7) * R * 0.15); }
        break;
      case 'eye':
        c.fillStyle = '#3fa0e0'; circle(c, R * 0.15, 0, R * 0.45); c.fill();
        c.fillStyle = INK; circle(c, R * 0.2, 0, R * 0.22); c.fill();
        c.fillStyle = '#ffffff'; circle(c, R * 0.05, -R * 0.15, R * 0.09); c.fill(); break;
      case 'disco': c.fillStyle = 'rgba(255,255,255,0.85)'; star(c, -R * 0.4, -R * 0.42, R * 0.2); c.fill(); break;
      case 'glass': // the shine on the glass
        c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.ellipse(-R * 0.36, -R * 0.42, R * 0.26, R * 0.12, -0.7, 0, TAU); c.fill();
        circle(c, -R * 0.02, -R * 0.66, R * 0.07); c.fill(); break;
      case 'wood': c.fillStyle = 'rgba(255,238,205,0.28)'; c.beginPath(); c.ellipse(-R * 0.38, -R * 0.44, R * 0.26, R * 0.11, -0.7, 0, TAU); c.fill(); break; // (the varnish)
    }
  }
  // the bomb's cap, fuse and spark (on its top, turning with it)
  function bombTop(c, R) {
    c.fillStyle = '#7a7a7a'; c.fillRect(-7, -R - 8, 14, 10);
    c.strokeStyle = '#b48a52'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, -R - 8); c.quadraticCurveTo(10, -R - 20, 4, -R - 26); c.stroke();
    var flick = 4 + Math.random() * 4;
    c.fillStyle = '#ffb02e'; circle(c, 4, -R - 27, flick); c.fill(); c.fillStyle = '#fff6a0'; circle(c, 4, -R - 27, flick * 0.5); c.fill();
  }
  // a round ball of a sport (basketball, volleyball, beach ball, bomb) in a skin (turned, round 0, 0; outlined after)
  function skinRound(c, type, sk, R) {
    var j, cx;
    c.save(); circle(c, 0, 0, R); c.clip();
    skinBase(c, sk, R);
    c.strokeStyle = SKIN_MARK[sk]; c.lineCap = 'round';
    if (type === 'basket') {
      c.lineWidth = Math.max(2, R * 0.09);
      line(c, -R, 0, R, 0); line(c, 0, -R, 0, R);
      c.beginPath(); c.arc(-R * 1.25, 0, R * 0.95, -0.9, 0.9); c.stroke();
      c.beginPath(); c.arc(R * 1.25, 0, R * 0.95, Math.PI - 0.9, Math.PI + 0.9); c.stroke();
    } else if (type === 'volley') { // its three panels (one lighter, one darker) and the seams between them
      for (j = 0; j < 2; j++) { c.beginPath(); c.arc(Math.cos(j * TAU / 3) * R * 1.1, Math.sin(j * TAU / 3) * R * 1.1, R * 0.95, 0, TAU); c.fillStyle = j ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.3)'; c.fill(); }
      c.lineWidth = Math.max(1.5, R * 0.07);
      for (j = 0; j < 3; j++) { c.beginPath(); c.arc(Math.cos(j * TAU / 3) * R * 1.1, Math.sin(j * TAU / 3) * R * 1.1, R * 0.95, 0, TAU); c.stroke(); }
      c.beginPath(); for (j = 0; j < 3; j++) { cx = j * TAU / 3 + Math.PI / 3; c.moveTo(0, 0); c.lineTo(Math.cos(cx) * R, Math.sin(cx) * R); } c.stroke();
    } else if (type === 'beach') { // its six wedges (every other one lighter) and the cap in the middle
      for (j = 0; j < 6; j += 2) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, j * TAU / 6, (j + 1) * TAU / 6); c.closePath(); c.fillStyle = 'rgba(255,255,255,0.26)'; c.fill(); }
      c.lineWidth = Math.max(1.5, R * 0.035); c.beginPath();
      for (j = 0; j < 6; j++) { c.moveTo(0, 0); c.lineTo(Math.cos(j * TAU / 6) * R, Math.sin(j * TAU / 6) * R); } c.stroke();
      circle(c, 0, 0, R * 0.2); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
    } else if (type === 'bomb') { c.fillStyle = 'rgba(255,255,255,0.25)'; circle(c, -R * 0.35, -R * 0.35, R * 0.25); c.fill(); } // (its shine)
    skinTop(c, sk, R);
    c.restore();
    if (type === 'bomb') bombTop(c, R);
  }
  // the American football in a skin (turned, round 0, 0): the skin stretched over the oval, the laces in its colour
  function skinOval(c, sk, R) {
    c.beginPath(); c.ellipse(0, 0, R * 1.4, R * 0.92, 0, 0, TAU);
    c.save(); c.clip();
    c.save(); c.scale(1.4, 0.92); skinBase(c, sk, R); c.restore();
    c.strokeStyle = SKIN_MARK[sk]; c.lineWidth = 3; c.lineCap = 'round';
    line(c, -R * 0.45, 0, R * 0.45, 0);
    for (var k = -2; k <= 2; k++) line(c, k * R * 0.2, -R * 0.18, k * R * 0.2, R * 0.18);
    line(c, -R * 1.05, -R * 0.42, -R * 1.05, R * 0.42); line(c, R * 1.05, -R * 0.42, R * 1.05, R * 0.42);
    c.save(); c.scale(1.4, 0.92); skinTop(c, sk, R); c.restore();
    c.restore();
    c.beginPath(); c.ellipse(0, 0, R * 1.4, R * 0.92, 0, 0, TAU); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
  }
  // extra: { skin, fuse: seconds or -1, t }
  // (v4.3.1) a custom sport's ball with corners: the shape (as the engine has it: a side at the bottom at angle 0; the
  // star: 5 tips) filled with the ball's own look, outlined
  var SHAPE_N = { square: 4, triangle: 3, pentagon: 5, hexagon: 6, star: 5 };
  var BALL_BASE = { soccer: '#ffffff', basket: '#f08a24', football: '#9a4d22', volley: '#ffffff', beach: '#ffffff', bomb: '#2b2b2b' };
  function shapePath(shape, rc) {
    var n = SHAPE_N[shape], p = new Path2D(), i, a;
    if (shape === 'star') for (i = 0; i < 10; i++) { a = -Math.PI / 2 + i * Math.PI / 5; p.lineTo(Math.cos(a) * rc * (i % 2 ? 0.5 : 1), Math.sin(a) * rc * (i % 2 ? 0.5 : 1)); }
    else { var a0 = n % 2 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / n; for (i = 0; i < n; i++) { a = a0 + i * TAU / n; p.lineTo(Math.cos(a) * rc, Math.sin(a) * rc); } }
    p.closePath();
    return p;
  }
  function shapedBall(c, b, type, R, extra) {
    var rc = extra.rc || R, path = shapePath(extra.shape, rc), inner = {}, k;
    for (k in extra) inner[k] = extra[k];
    inner.shape = null;
    c.save(); c.translate(b.x, b.y); c.rotate(b.ang);
    c.fillStyle = type === 'plain' ? (extra.col || '#ff7a3d') : (BALL_BASE[type] || '#ffffff'); c.fill(path);
    if (type !== 'bomb') { c.save(); c.clip(path); ball(c, { x: 0, y: 0, ang: 0 }, type, type === 'football' ? rc * 0.8 : rc * 1.02, inner); c.restore(); }
    c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = INK; c.stroke(path);
    c.restore();
    if (type === 'bomb') ball(c, b, 'bomb', rc * 0.5, inner); // (its fuse and spark on a small round bomb in the middle)
  }
  function ball(c, b, type, R, extra) {
    extra = extra || {};
    if (extra.shape && SHAPE_N[extra.shape]) { shapedBall(c, b, type, R, extra); return; }
    var sk = type !== 'soccer' && BALL_BASE[type] && SKIN_MARK[extra.skin] ? extra.skin : ''; // (v4.7: a skin on another sport's ball)
    c.save(); c.translate(b.x, b.y);
    if (type === 'football') {
      c.rotate(b.ang);
      if (sk) { skinOval(c, sk, R); c.restore(); return; }
      c.beginPath(); c.ellipse(0, 0, R * 1.4, R * 0.92, 0, 0, TAU);
      c.fillStyle = '#9a4d22'; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
      c.strokeStyle = '#ffffff'; c.lineWidth = 3;
      line(c, -R * 0.45, 0, R * 0.45, 0);
      for (var k = -2; k <= 2; k++) line(c, k * R * 0.2, -R * 0.18, k * R * 0.2, R * 0.18);
      line(c, -R * 1.05, -R * 0.42, -R * 1.05, R * 0.42); line(c, R * 1.05, -R * 0.42, R * 1.05, R * 0.42);
      c.restore(); return;
    }
    c.rotate(b.ang);
    circle(c, 0, 0, R);
    if (sk) skinRound(c, type, sk, R);
    else if (type === 'basket') {
      c.fillStyle = '#f08a24'; c.fill();
      c.save(); c.clip(); c.strokeStyle = INK; c.lineWidth = 2.5;
      line(c, -R, 0, R, 0); line(c, 0, -R, 0, R);
      c.beginPath(); c.arc(-R * 1.25, 0, R * 0.95, -0.9, 0.9); c.stroke();
      c.beginPath(); c.arc(R * 1.25, 0, R * 0.95, Math.PI - 0.9, Math.PI + 0.9); c.stroke();
      c.restore();
    } else if (type === 'volley') {
      c.fillStyle = '#ffffff'; c.fill();
      c.save(); c.clip();
      var cols = ['#ffd23f', '#3fb4ea', '#ffffff'];
      for (var j = 0; j < 3; j++) {
        c.fillStyle = cols[j]; c.beginPath();
        c.arc(Math.cos(j * TAU / 3) * R * 1.1, Math.sin(j * TAU / 3) * R * 1.1, R * 0.95, 0, TAU); c.fill();
      }
      c.strokeStyle = INK; c.lineWidth = 2; c.beginPath();
      for (j = 0; j < 3; j++) { c.moveTo(0, 0); c.lineTo(Math.cos(j * TAU / 3 + Math.PI / 3) * R, Math.sin(j * TAU / 3 + Math.PI / 3) * R); }
      c.stroke(); c.restore();
    } else if (type === 'beach') {
      var bc = ['#ef5b5b', '#ffffff', '#3fb4ea', '#ffffff', '#ffd23f', '#ffffff'];
      for (var s = 0; s < 6; s++) {
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, s * TAU / 6, (s + 1) * TAU / 6); c.closePath();
        c.fillStyle = bc[s]; c.fill();
      }
      circle(c, 0, 0, R * 0.2); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
      circle(c, 0, 0, R);
    } else if (type === 'bomb') {
      c.fillStyle = '#2b2b2b'; c.fill();
      c.fillStyle = 'rgba(255,255,255,0.25)'; circle(c, -R * 0.35, -R * 0.35, R * 0.25); c.fill();
      bombTop(c, R);
    } else if (type === 'plain') {
      // one colour (a custom sport), with a shine
      c.fillStyle = extra.col || '#ff7a3d'; c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)'; circle(c, -R * 0.35, -R * 0.38, R * 0.3); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = Math.max(2, R * 0.08); c.beginPath(); c.arc(0, 0, R * 0.7, 0.3, 1.6); c.stroke();
    } else soccerSkin(c, extra.skin, R, extra.t);
    circle(c, 0, 0, R); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
    c.restore();
    if (extra.zap > 0) {
      c.save(); c.translate(b.x, b.y);
      if (type === 'football') { c.beginPath(); c.ellipse(0, 0, R * 1.4, R * 0.92, b.ang, 0, TAU); } else circle(c, 0, 0, R);
      c.fillStyle = 'rgba(20,20,20,0.55)'; c.fill();
      c.lineCap = 'round';
      for (var z = 0; z < 3; z++) {
        var a0 = extra.t * 7 + z * 2.1;
        c.strokeStyle = z % 2 ? '#ffffff' : '#7fe3ff'; c.lineWidth = 3; c.beginPath();
        for (var s2 = 0; s2 < 5; s2++) { var a = a0 + s2 * 0.35, rr = R * (1.05 + 0.35 * hash(z * 7 + s2 + Math.floor(extra.t * 12))); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        c.stroke();
      }
      c.restore();
      textOutlined(c, '⚡' + Math.ceil(extra.zap), b.x, b.y - R - 26, 30, '#ffd23f', INK);
    }
    if (extra.fuse >= 0) { // (the bomb game: whatever the ball looks like)
      var urgent = extra.fuse < 3;
      textOutlined(c, String(Math.max(0, Math.ceil(extra.fuse))), b.x, b.y + 2, R * 1.05, urgent && Math.floor(extra.t * 8) % 2 ? '#ff4040' : '#ffffff', INK);
    }
  }
  function trail(c, tr, R, fire) {
    var n = tr.length / 2;
    if (n < 3) return;
    var dx = tr[tr.length - 2] - tr[0], dy = tr[tr.length - 1] - tr[1];
    if (dx * dx + dy * dy < 140 * 140) return;
    for (var i = 0; i < n - 1; i++) {
      var k = (i + 1) / n;
      c.globalAlpha = (fire ? 0.6 : 0.45) * k;
      c.fillStyle = fire ? (i % 2 ? '#ffb02e' : '#e8463c') : '#ffffff';
      circle(c, tr[i * 2], tr[i * 2 + 1], R * (0.35 + 0.55 * k)); c.fill();
    }
    c.globalAlpha = 1;
  }

  // ---------- power-ups / weather ----------
  function item(c, it, t) {
    if (!it.on) return;
    var info = E.ITEMS[it.type], bob = it.landed ? Math.sin(t * 5) * 4 : 0, x = it.x, y = it.y + bob;
    if (!info) return;
    if (!it.landed) {
      c.strokeStyle = INK; c.lineWidth = 2; line(c, x - 22, y - 40, x - 14, y - 12); line(c, x + 22, y - 40, x + 14, y - 12);
      c.beginPath(); c.arc(x, y - 40, 26, Math.PI, TAU); c.closePath(); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 3; c.stroke();
      c.fillStyle = '#ef5b5b'; c.beginPath(); c.arc(x, y - 40, 26, Math.PI * 1.33, Math.PI * 1.66); c.lineTo(x, y - 40); c.closePath(); c.fill();
    }
    if (it.landed && it.life < 2 && Math.floor(t * 10) % 2) return;
    c.globalAlpha = 0.35; circle(c, x, y, 30 + Math.sin(t * 6) * 3); c.fillStyle = '#ffd23f'; c.fill(); c.globalAlpha = 1;
    rrect(c, x - 22, y - 22, 44, 44, 10); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 3.5; c.strokeStyle = INK; c.stroke();
    c.fillStyle = INK; emoji(c, info.icon, x, y + 2, 28);
  }
  // ---------- weather / disasters ----------
  // lightning craters: a scorched hole in the ground that fills back up
  function craters(c, hz, t) {
    for (var i = 0; i < hz.craters.length; i++) {
      var cr = hz.craters[i], k = E.craterDepth(cr), x = cr.x, r = cr.r, s;
      if (k <= 0) continue;
      c.fillStyle = 'rgba(25,18,10,0.5)'; c.beginPath(); c.ellipse(x, GROUND + 4, r + 30, 10, 0, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(x - r - 8, GROUND);
      for (s = -1; s <= 1.0001; s += 0.1) c.lineTo(x + s * r, GROUND + k * (1 - s * s));
      c.lineTo(x + r + 8, GROUND); c.closePath();
      c.fillStyle = '#2b1c12'; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
      for (var e = 0; e < 7; e++) {
        var q = hash(e * 3.1 + cr.x) * 1.6 - 0.8, fl = 0.5 + 0.5 * Math.sin(t * 9 + e * 2);
        c.fillStyle = 'rgba(255,' + (110 + (fl * 80 | 0)) + ',30,' + (0.45 + 0.45 * fl) * Math.min(1, k / 20) + ')';
        circle(c, x + q * r, GROUND + k * (1 - q * q) - 5, 3 + fl * 3); c.fill();
      }
    }
  }
  // tornado: a grey funnel, thin at the ground and wide in the sky, with spinning bands
  function tornado(c, hz, t) {
    if (!(hz.torT > 0)) return;
    var vis = Math.max(0, Math.min(1, (hz.torDur - hz.torT) / 0.7, hz.torT / 0.7)), x = hz.torX, top = -140, n = 18, i, k, y, half, cx;
    var pts = [];
    for (i = 0; i <= n; i++) {
      k = i / n; y = GROUND - (GROUND - top) * k; half = 34 + (E.TOR_R * 1.35 - 34) * k * k; cx = x + Math.sin(t * 3 + k * 4) * 34 * k;
      pts.push([cx, y, half]);
    }
    c.save(); c.globalAlpha = 0.6 * vis;
    c.beginPath();
    for (i = 0; i <= n; i++) c.lineTo(pts[i][0] - pts[i][2], pts[i][1]);
    for (i = n; i >= 0; i--) c.lineTo(pts[i][0] + pts[i][2], pts[i][1]);
    c.closePath();
    var g = c.createLinearGradient(x - E.TOR_R, 0, x + E.TOR_R, 0);
    g.addColorStop(0, 'rgba(110,118,130,0.35)'); g.addColorStop(0.5, 'rgba(150,158,170,0.85)'); g.addColorStop(1, 'rgba(110,118,130,0.35)');
    c.fillStyle = g; c.fill();
    c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.75)';
    for (i = 1; i < n; i += 2) {
      var p0 = pts[i], ph = (t * 4 + i * 0.7) % TAU;
      c.beginPath(); c.ellipse(p0[0], p0[1], p0[2] * 0.95, 6 + p0[2] * 0.08, 0, ph, ph + 2.2); c.stroke();
    }
    c.restore();
  }
  // dark cloud gathering over the spot a bolt is about to hit, and a flashing mark below it
  function lightningWarn(c, warn, t) {
    if (!warn) return;
    var x = warn.x, fl = Math.floor(t * 12) % 2;
    c.fillStyle = 'rgba(60,64,78,0.92)';
    [[-60, 20, 46], [-10, 6, 58], [48, 18, 48], [10, 34, 50]].forEach(function (q) { circle(c, x + q[0], 150 + q[1], q[2]); c.fill(); });
    c.save(); c.setLineDash([12, 10]); c.lineWidth = 5; c.strokeStyle = fl ? '#ffd23f' : 'rgba(255,210,63,0.4)';
    c.beginPath(); c.ellipse(x, GROUND + 2, 44, 10, 0, 0, TAU); c.stroke(); c.restore();
  }
  function bolt(c, b) {
    if (!b) return;
    var a = Math.max(0, 1 - b.age / 0.35), x0 = b.x + (hash(b.x) - 0.5) * 120, y0 = -160, n = 9, pts = [], i;
    for (i = 0; i <= n; i++) {
      var k = i / n, jit = i === 0 || i === n ? 0 : (hash(b.x * 0.37 + i) - 0.5) * 90;
      pts.push([x0 + (b.x - x0) * k + jit, y0 + (b.y - y0) * k]);
    }
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    [[18, 'rgba(255,230,120,' + 0.45 * a + ')'], [7, 'rgba(255,255,255,' + a + ')']].forEach(function (st) {
      c.lineWidth = st[0]; c.strokeStyle = st[1]; c.beginPath();
      for (var j = 0; j <= n; j++) c.lineTo(pts[j][0], pts[j][1]);
      c.stroke();
    });
    c.restore();
  }
  // fog over the whole view (screen space): a veil plus drifting banks
  function fog(c, a, w, h, t) {
    if (!(a > 0)) return;
    c.fillStyle = 'rgba(214,221,228,' + (0.72 * a) + ')'; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 6; i++) {
      var span = w + h, x = ((hash(i + 40) * span + t * (24 + 14 * i) * (i % 2 ? 1 : -1)) % span + span) % span - h * 0.5;
      var y = h * (0.15 + 0.7 * hash(i + 60)), r = h * (0.35 + 0.2 * hash(i + 80));
      var g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(240,244,248,' + 0.7 * a + ')'); g.addColorStop(1, 'rgba(240,244,248,0)');
      c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }

  // (v4.6) rain, k 0..1: a grey sky, slanting streaks over the whole screen (w x h), t: the clock
  function rain(c, k, w, h, t) {
    if (!(k > 0)) return;
    c.fillStyle = 'rgba(40,52,70,' + (0.22 * k) + ')'; c.fillRect(0, 0, w, h);
    var n = Math.round(150 * k), len = h * 0.06, dx = len * 0.28;
    c.strokeStyle = 'rgba(215,230,255,' + (0.55 * k) + ')'; c.lineWidth = Math.max(1, h / 420); c.lineCap = 'round';
    c.beginPath();
    for (var i = 0; i < n; i++) {
      var sp = 0.9 + 0.5 * hash(i + 300), x = hash(i + 100) * (w + dx * 4) - dx * 2, y0 = hash(i + 200) * (h + len);
      var y = ((y0 + t * h * 1.6 * sp) % (h + len)) - len;
      c.moveTo(x - dx * (y / h), y); c.lineTo(x - dx * (y / h) - dx, y + len);
    }
    c.stroke();
  }
  // ...and on the ground (world coordinates, x0..x1 seen, ground at y): little splashes, the wet pitch shining
  function rainSplash(c, k, x0, x1, y, t) {
    if (!(k > 0)) return;
    c.fillStyle = 'rgba(200,220,255,' + (0.16 * k) + ')'; c.fillRect(x0, y, x1 - x0, 6);
    c.strokeStyle = 'rgba(225,238,255,' + (0.7 * k) + ')'; c.lineWidth = 2;
    var n = Math.round(26 * k);
    for (var i = 0; i < n; i++) {
      var per = 0.45 + 0.3 * hash(i + 500), ph = ((t / per + hash(i + 600)) % 1), cyc = Math.floor(t / per + hash(i + 600));
      var x = x0 + hash(i * 7 + cyc * 13 + 700) * (x1 - x0), r = 4 + 12 * ph;
      c.globalAlpha = 1 - ph;
      c.beginPath(); c.ellipse(x, y + 1, r, r * 0.28, 0, Math.PI, Math.PI * 2); c.stroke();
    }
    c.globalAlpha = 1;
  }

  window.BGDraw = {
    INK: INK, SKIN: SKIN, TAU: TAU, FONT: FONT,
    line: line, circle: circle, rrect: rrect, outlined: outlined, hash: hash, textOutlined: textOutlined, emoji: emoji, star: star,
    background: background, structures: structures, shields: shields, magnet: magnet, bigMarks: bigMarks, powerIcons: powerIcons, objects: objects, shade: shade, player: player, ball: ball, trail: trail, item: item,
    craters: craters, tornado: tornado, lightningWarn: lightningWarn, bolt: bolt, fog: fog, rain: rain, rainSplash: rainSplash,
    fxPart: fxPart, disco: disco, skyEyes: skyEyes, night: night, GOLD_COL: GOLD_COL,
    // (v4.7) a sport's ball that shows the ball skins (all but a custom sport's one-colour ball)
    skinnable: function (type) { return !!BALL_BASE[type]; }
  };
})();
